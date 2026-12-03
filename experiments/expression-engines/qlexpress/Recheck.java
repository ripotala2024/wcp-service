import com.alibaba.qlexpress4.*;
import com.alibaba.qlexpress4.operator.OperatorCheckStrategy;
import java.math.*;
import java.util.*;

public final class Recheck {
  static int pass=0,fail=0;
  static void check(String name,boolean result) { if(result)pass++;else fail++;System.out.println("WCP-RECHECK "+name+" "+(result?"PASS":"FAIL")); }
  static void observe(String name,Object value){System.out.println("WCP-RECHECK OBS "+name+" "+String.valueOf(value)+" type="+(value==null?"null":value.getClass().getSimpleName()));}
  static BigDecimal bd(String s){return new BigDecimal(s);}
  static Map<String,Object> vars(String... pairs){Map<String,Object> m=new HashMap<>();for(int i=0;i<pairs.length;i+=2)m.put(pairs[i],bd(pairs[i+1]));return m;}
  interface Attempt {void run()throws Exception;}
  static void reject(String name,Attempt a){try{a.run();check(name,false);}catch(Exception e){check(name,true);System.out.println("WCP-RECHECK REJECT "+name+" "+e.getClass().getSimpleName());}}
  public static final class Example {public int value=7;public int getValue(){return value;}}
  public static void main(String[] args) {
    Express4Runner runner=new Express4Runner(InitOptions.builder().traceExpression(true).build());
    QLOptions opts=QLOptions.builder().precise(true).cache(true).traceExpression(true).timeoutMillis(1000L).build();
    Map<String,Object> input=vars("base","1000000","other","50000","rate","0.05");
    String expression="(base+other)*rate";
    var result=runner.execute(expression,input,opts);
    check("TRACE-RESULT",result.getResult() instanceof BigDecimal && ((BigDecimal)result.getResult()).compareTo(bd("52500"))==0);
    check("TRACE-NODES",!result.getExpressionTraces().isEmpty());
    if(!result.getExpressionTraces().isEmpty())System.out.println("WCP-RECHECK TRACE "+result.getExpressionTraces().get(0).toPrettyString(0).replace("\n"," | "));
    check("VARS",runner.getOutVarNames(expression).equals(Set.of("base","other","rate")));
    check("ASSIGN-PURE",runner.getAssignVarNames(expression).isEmpty());
    check("ASSIGN-RECOGNIZED",runner.getAssignVarNames("x=1").contains("x"));
    CheckOptions whitelist=CheckOptions.builder().operatorCheckStrategy(OperatorCheckStrategy.whitelist(Set.of("+","-","*","/"))).disableFunctionCalls(true).build();
    try{runner.check(expression,whitelist);check("OP-ALLOW",true);}catch(Exception e){check("OP-ALLOW",false);System.out.println("WCP-RECHECK OBS "+e);}
    reject("OP-DENY",()->runner.check("base>other",whitelist));
    reject("CALL-DENY",()->runner.check("ROUND(base,2)",whitelist));
    reject("FIELD-ISOLATION",()->runner.execute("obj.value",Map.of("obj",new Example()),opts));
    reject("METHOD-ISOLATION",()->runner.execute("obj.getValue()",Map.of("obj",new Example()),opts));
    Object branch=runner.execute("distance>threshold?high:low",vars("distance","100","threshold","100","high","1.2","low","1.0"),opts).getResult();
    check("BOUND-DECIMAL-BRANCH",branch instanceof BigDecimal && ((BigDecimal)branch).compareTo(bd("1.0"))==0);
    Object raw=runner.execute("distance>threshold?1.2:1.0",vars("distance","100","threshold","100"),opts).getResult();
    observe("RAW-CONSTANT-BRANCH",raw);
    Object quotient=runner.execute("a/b",vars("a","1","b","3"),opts).getResult();
    observe("DIVISION-1-3",quotient);
    check("DIVISION-ROUNDED",quotient instanceof BigDecimal && ((BigDecimal)quotient).setScale(2,RoundingMode.HALF_UP).compareTo(bd("0.33"))==0);
    System.out.println("WCP-RECHECK TOTAL passed="+pass+" failed="+fail);
    if(fail>0)System.exit(1);
  }
}
