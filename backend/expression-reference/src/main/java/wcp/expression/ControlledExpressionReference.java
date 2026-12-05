package wcp.expression;

import com.alibaba.qlexpress4.CheckOptions;
import com.alibaba.qlexpress4.Express4Runner;
import com.alibaba.qlexpress4.InitOptions;
import com.alibaba.qlexpress4.QLOptions;
import com.alibaba.qlexpress4.operator.OperatorCheckStrategy;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.Map;
import java.util.Set;

/** Isolated reference adapter for the approved QLExpress route (candidate 4.1.4).
 * No HTTP, arbitrary script, object binding, implicit division or production activation. */
public final class ControlledExpressionReference {
    public static final String ENGINE="QLEXPRESS4-4.1.4-CONTROLLED-REFERENCE-1";
    public static final String MODE="EXPRESSION_REFERENCE_ONLY";
    private static final int MAX_EXPRESSION=512,MAX_TOKENS=128,MAX_DEPTH=16;
    public enum Role {AMOUNT, RATE_RATIO, SCALAR}
    public enum DivisionPolicy {EXACT_ONLY,SCALE_HALF_UP}
    public record Plan(String ruleId,String bindingVersion,String expression,Map<String,Role> expectedRoles){}
    public record Binding(Role role,String decimalText,String sourceRef){}
    public record Result(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,String engine,
                         String ruleId,String bindingVersion,String expressionSha256,Map<String,Binding> bindings,String value){}
    public record DecimalStep(String operation,String left,String right,Integer scale,String policy,String result){}
    private record Compiled(String expression,Map<String,Object> values){}
    private final Express4Runner runner=new Express4Runner(InitOptions.DEFAULT_OPTIONS);
    private final CheckOptions check=CheckOptions.builder()
        .operatorCheckStrategy(OperatorCheckStrategy.whitelist(Set.of("+","-","*")))
        .disableFunctionCalls(true).build();
    private final QLOptions options=QLOptions.builder().precise(true).cache(false).timeoutMillis(1000L).build();

    public Result evaluate(Plan plan,Map<String,Binding> bindings){
        if(plan==null||!identity(plan.ruleId())||!identity(plan.bindingVersion())||plan.expectedRoles()==null||
            bindings==null||plan.expectedRoles().size()>64||!plan.expectedRoles().keySet().equals(bindings.keySet()))throw invalid("INVALID_BINDING_PLAN");
        for(var e:plan.expectedRoles().entrySet()){
            String name=e.getKey();Binding value=bindings.get(name);
            if(name==null||!name.matches("[A-Za-z][A-Za-z0-9_]{0,63}")||e.getValue()==null||
                value==null||value.role()!=e.getValue()||!identity(value.sourceRef()))throw invalid("BINDING_ROLE_OR_SOURCE_MISMATCH");
            decimal(value.decimalText());
        }
        Compiled c=compile(plan.expression(),bindings);
        Object result;
        try{
            runner.check(c.expression(),check);
            if(!runner.getAssignVarNames(c.expression()).isEmpty()||
                !runner.getOutVarNames(c.expression()).equals(c.values().keySet()))throw invalid("ENGINE_BINDING_MISMATCH");
            result=runner.execute(c.expression(),new HashMap<>(c.values()),options).getResult();
        }catch(Exception e){throw invalid("CONTROLLED_ENGINE_REJECTED");}
        // No Number.toString(), Double, Integer or floating-point fallback.
        if(!(result instanceof BigDecimal d))throw invalid("NON_DECIMAL_ENGINE_RESULT");
        return new Result(MODE,false,false,false,ENGINE,plan.ruleId(),plan.bindingVersion(),sha(plan.expression()),Map.copyOf(bindings),bounded(d));
    }

    // A narrow syntax gate, not a second arithmetic evaluator. All source names
    // and numeric literals become internal variables bound only to BigDecimal.
    private static Compiled compile(String raw,Map<String,Binding> bindings){
        if(raw==null||raw.isBlank()||raw.length()>MAX_EXPRESSION)throw invalid("EXPRESSION_LIMIT");
        StringBuilder out=new StringBuilder();Map<String,Object> values=new HashMap<>();
        Map<String,String> translated=new HashMap<>();Set<String> used=new HashSet<>();
        int i=0,depth=0,tokens=0,constants=0;boolean operand=true;
        while(i<raw.length()){
            char c=raw.charAt(i);
            if(c==' '||c=='\t'){i++;continue;}
            if(++tokens>MAX_TOKENS)throw invalid("EXPRESSION_TOKEN_LIMIT");
            if(c=='('){
                if(!operand||++depth>MAX_DEPTH)throw invalid("EXPRESSION_SYNTAX");
                out.append(c);i++;continue;
            }
            if(c==')'){
                if(operand||depth<=0)throw invalid("EXPRESSION_SYNTAX");
                depth--;out.append(c);i++;continue;
            }
            if(c=='+'||c=='-'||c=='*'){
                if(operand)throw invalid("EXPRESSION_SYNTAX");
                out.append(c);operand=true;i++;continue;
            }
            if(!operand)throw invalid("EXPRESSION_SYNTAX");
            if(asciiLetter(c)){
                int start=i++;
                while(i<raw.length()&&(asciiLetter(raw.charAt(i))||digit(raw.charAt(i))||raw.charAt(i)=='_'))i++;
                String name=raw.substring(start,i);Binding binding=bindings.get(name);
                if(binding==null)throw invalid("UNBOUND_VARIABLE");
                used.add(name);
                String internal=translated.computeIfAbsent(name,k->"WCP_V"+translated.size());
                values.put(internal,decimal(binding.decimalText()));out.append(internal);operand=false;continue;
            }
            if(digit(c)){
                int start=i++;
                while(i<raw.length()&&digit(raw.charAt(i)))i++;
                if(i<raw.length()&&raw.charAt(i)=='.'){
                    i++;while(i<raw.length()&&digit(raw.charAt(i)))i++;
                }
                String number=raw.substring(start,i),internal="WCP_C"+constants++;
                values.put(internal,decimal(number));out.append(internal);operand=false;continue;
            }
            // Division and functions require separate explicit domain operations.
            throw invalid("FORBIDDEN_EXPRESSION_TOKEN");
        }
        if(operand||depth!=0||!used.equals(bindings.keySet()))throw invalid("EXPRESSION_SYNTAX_OR_UNUSED_BINDING");
        return new Compiled(out.toString(),Map.copyOf(values));
    }
    public static DecimalStep divide(String left,String right,DivisionPolicy policy,Integer scale){
        BigDecimal a=decimal(left),b=decimal(right);
        if(b.signum()==0||policy==null||(policy==DivisionPolicy.EXACT_ONLY?scale!=null:
            (scale==null||scale<0||scale>16)))throw invalid("EXPLICIT_DIVISION_POLICY_REQUIRED");
        BigDecimal result;
        try{result=policy==DivisionPolicy.EXACT_ONLY?a.divide(b):a.divide(b,scale,RoundingMode.HALF_UP);}
        catch(ArithmeticException e){throw invalid("NONTERMINATING_EXACT_DIVISION");}
        return new DecimalStep("DIVIDE",left,right,scale,policy.name(),bounded(result));
    }
    public static DecimalStep round(String value,int scale){
        if(scale<0||scale>16)throw invalid("EXPLICIT_ROUNDING_SCALE_REQUIRED");
        BigDecimal result=decimal(value).setScale(scale,RoundingMode.HALF_UP);
        bounded(result);
        return new DecimalStep("ROUND",value,null,scale,"HALF_UP",result.toPlainString());
    }
    private static boolean asciiLetter(char c){return c>='a'&&c<='z'||c>='A'&&c<='Z';}
    private static boolean digit(char c){return c>='0'&&c<='9';}
    private static boolean identity(String s){return s!=null&&!s.isEmpty()&&s.length()<=200&&s.equals(s.strip())&&s.codePoints().noneMatch(Character::isISOControl);}
    private static BigDecimal decimal(String value){
        if(value==null||!value.matches("-?(0|[1-9][0-9]{0,63})(\\.[0-9]{1,64})?")||value.length()>128)throw invalid("INVALID_DECIMAL_BINDING");
        return new BigDecimal(value);
    }
    private static String bounded(BigDecimal v){
        String s=v.stripTrailingZeros().toPlainString();
        if(s.length()>128)throw invalid("REFERENCE_RESULT_LIMIT");return s;
    }
    private static String sha(String value){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));}
        catch(NoSuchAlgorithmException e){throw new IllegalStateException("SHA256_UNAVAILABLE");}
    }
    private static IllegalArgumentException invalid(String code){return new IllegalArgumentException(code);}
}
