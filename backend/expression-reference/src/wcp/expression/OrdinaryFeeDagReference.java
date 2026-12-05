package wcp.expression;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

import wcp.calculation.OrdinaryFeeReference.Input;
import wcp.calculation.OrdinaryFeeReference.Rate;
import wcp.calculation.OrdinaryFeeReference.RateState;

import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.ControlledFeeExpression.*;
import static wcp.expression.TypedExpressionReference.*;

/**
 * Independently assembled ordinary fee graph using the existing reference input
 * contract. All identities below belong to an author-constructed namespace,
 * not actual source fee rows or approved rule versions.
 * No call to OrdinaryFeeReference.calculate; the existing kernel is the
 * independent comparison implementation in the probe.
 */
public final class OrdinaryFeeDagReference {
    public static final String VERSION="WCP-ORDINARY-DAG-2";
    private static final List<String> OTHER=List.of("Aqwm","Lssg","Dyjye","Cldy","Sgfz","Sgjtc","Whgctc");
    private static final List<String> RATE_CODES=List.of("Aqwm","Lssg","Dyjye","Cldy","Sgfz","Sgjtc","Whgctc","Qygl","Lr","ShbxZfgjj","Sj");
    private static final Context CONTEXT=new Context("SYNTHETIC.ORDINARY.REFERENCE",
        hash(VERSION+":author-revision").substring(0,40),hash(VERSION+":author-source").substring(0,40),
        hash(VERSION+":author-bindings"),"REFERENCE.HALF_UP.0-8.WIDE-1");

    public record Prepared(Plan plan,Map<String,ExternalValue> values) {}
    static boolean ownsContext(Context context) { return CONTEXT.equals(context); }
    private final FeeExecutionPlan engine=new FeeExecutionPlan(NumericEnvelope.ORDINARY_REFERENCE);

    public FeeExecutionPlan.Result calculate(Input input) {
        Prepared p=prepare(input);
        return engine.evaluate(p.plan(),p.plan().sha256(),p.values());
    }

    public static Prepared prepare(Input input) {
        require(input!=null && input.amountScale()!=null && input.amountScale()>=0 && input.amountScale()<=8
                && input.rates()!=null && input.rates().size()==RATE_CODES.size(),"INVALID_REFERENCE_INPUT");
        basis(input.effectiveBase());
        basis(input.effectiveMarket());
        require(small(input.rateCoefficient()).compareTo(BigDecimal.ONE)==0,"UNSUPPORTED_RATE_COEFFICIENT");
        require(small(input.specialTaxAmount()).signum()==0 && small(input.equipmentAmount()).signum()==0,
                "UNSUPPORTED_SPECIAL_OR_EQUIPMENT");
        small(input.otherRegulatoryAmount());
        Map<String,Rate> rates=new HashMap<>();
        for(Rate rate:input.rates()) {
            require(rate!=null && rate.feeCode()!=null && RATE_CODES.contains(rate.feeCode()) && rate.state()!=null
                    && rates.putIfAbsent(rate.feeCode(),rate)==null,"MISSING_DUPLICATE_OR_UNKNOWN_RATE");
            if(rate.state()==RateState.APPLIED) small(rate.percentage());
            else require(rate.percentage()==null,"NOT_COUNTED_RATE_MUST_BE_NULL");
        }
        Builder b=new Builder(input.amountScale(),rates);
        b.external("B",Role.BASE_AMOUNT,input.effectiveBase());
        b.external("M",Role.MARKET_AMOUNT,input.effectiveMarket());
        b.external("manualQtgf",Role.FEE_AMOUNT,input.otherRegulatoryAmount());

        for(String code:OTHER) b.rate(code,List.of("B"));
        b.sum("Qtzj",OTHER);
        b.rate("Qygl",List.of("B","Qtzj"));
        b.rate("Lr",List.of("B","Qtzj","Qygl"));
        b.rate("ShbxZfgjj",List.of("B"));
        b.add("Qtgf","-1",new ExternalAmount("manualQtgf"));
        b.sum("Gf",List.of("ShbxZfgjj","Qtgf"));
        b.formula("SqJaf",List.of("M","Qtzj","Qygl","Lr","Gf"));
        b.rate("Sj",List.of("SqJaf"));
        b.sum("REFERENCE_BUILD_FEE",List.of("SqJaf","Sj"));
        return new Prepared(FeeExecutionPlan.compile(CONTEXT,b.specs,b.defs,NumericEnvelope.ORDINARY_REFERENCE),Map.copyOf(b.values));
    }

    private static final class Builder {
        final AmountPolicy policy;
        final Map<String,Rate> rates;
        final List<ExternalSpec> specs=new ArrayList<>();
        final List<Definition> defs=new ArrayList<>();
        final Map<String,ExternalValue> values=new HashMap<>();
        Builder(int scale,Map<String,Rate> rates) {
            this.policy=new Rounded(scale,RoundPolicy.HALF_UP);
            this.rates=rates;
        }
        void external(String id,Role role,String decimal) {
            String evidence="author-input:"+id;
            specs.add(new ExternalSpec(id,role,evidence));
            values.put(id,new ExternalValue(role,decimal,evidence,hash(VERSION+":"+id+":"+role.name()+":"+decimal)));
        }
        String sourceId(){return Integer.toString(defs.size()+1);}
        void add(String code,String type,Operation op) {
            defs.add(new Definition(code,sourceId(),code,type,"author-review:"+code,op,policy));
        }
        CompiledRule amountExpression(String code,String type,List<String> ids) {
            String text=String.join("+",ids);
            Map<String,Slot> slots=new HashMap<>();
            for(String id:ids) {
                Role role=id.equals("B")?Role.BASE_AMOUNT:id.equals("M")?Role.MARKET_AMOUNT:Role.FEE_AMOUNT;
                slots.put(id,new Slot(id,role));
            }
            return ControlledFeeExpression.compile(new SourceRule(CONTEXT.profile(),CONTEXT.sourceBlobSha1(),
                sourceId(),code,type,hash(text)),text,slots);
        }
        void rate(String code,List<String> basisIds) {
            Rate rate=rates.get(code);
            CompiledRule base=amountExpression(code,"1",basisIds);
            if(rate.state()==RateState.APPLIED) {
                String id="rate_"+code;
                external(id,Role.RATE_RATIO,small(rate.percentage()).movePointLeft(2).toPlainString());
                add(code,"1",new RateOnBasis(base,RateDisposition.APPLIED,id));
            } else add(code,"1",new RateOnBasis(base,RateDisposition.NOT_COUNTED,null));
        }
        void sum(String code,List<String> children){add(code,"0",new ChildrenSum(children));}
        void formula(String code,List<String> ids){add(code,"0",new Formula(amountExpression(code,"0",ids)));}
    }

    private static BigDecimal basis(String value) {
        require(value!=null && value.matches("(0|[1-9][0-9]{0,63})(\\.[0-9]{1,48})?"),"INVALID_REFERENCE_BASIS");
        return new BigDecimal(value);
    }
    private static BigDecimal small(String value) {
        require(value!=null && value.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?"),"INVALID_REFERENCE_DECIMAL");
        return new BigDecimal(value);
    }
    private static String hash(String value) {
        try {return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));}
        catch(Exception e){throw new IllegalStateException(e);}
    }
    private static void require(boolean ok,String code){if(!ok)throw new IllegalArgumentException(code);}
}
