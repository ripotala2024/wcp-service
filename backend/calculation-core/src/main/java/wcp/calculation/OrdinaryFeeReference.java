package wcp.calculation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Explicit ordinary construction fee arithmetic, reference only.
 * B and M are already established effective bases, not inferred from any quota,
 * project, rule expression, rate candidate or the previous run. No special
 * weights, enlargement, tax-policy inference or engineering-level recomputation.
 */
public final class OrdinaryFeeReference {
    private OrdinaryFeeReference(){}
    public static final String MODE="ORDINARY_FEE_REFERENCE_ONLY";
    public static final String RULE="REF-ORDINARY-FEE-STEPS-1";
    public static final List<String> OTHER=List.of("Aqwm","Lssg","Dyjye","Cldy","Sgfz","Sgjtc","Whgctc");
    public static final List<String> RATE_CODES=List.of("Aqwm","Lssg","Dyjye","Cldy","Sgfz","Sgjtc","Whgctc","Qygl","Lr","ShbxZfgjj","Sj");
    public enum RateState {APPLIED, NOT_COUNTED}
    public record Rate(String feeCode,RateState state,String percentage){}
    // Explicit zeros assert that the unverified special-tax/equipment paths do not apply.
    // No implicit adoption of a standard rate, rate coefficient, or amount precision.
    public record Input(String effectiveBase,String effectiveMarket,String rateCoefficient,
                        Integer amountScale,List<Rate> rates,String otherRegulatoryAmount,
                        String specialTaxAmount,String equipmentAmount){}
    public record Step(String feeCode,String operation,List<String> dependencies,String base,
                       String rateState,String percentage,String ratio,String unrounded,
                       String amount,Integer amountScale,String rounding){}
    public record Result(String mode,String rule,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,
                         String effectiveBase,String effectiveMarket,String otherDirect,String management,String profit,
                         String socialInsurance,String regulatory,String preTax,String vat,String total,List<Step> steps){}

    public static Result calculate(Input in){
        if(in==null||in.amountScale()==null||in.amountScale()<0||in.amountScale()>8||
            in.rates()==null||in.rates().size()!=RATE_CODES.size())throw bad("INVALID_REFERENCE_INPUT");
        BigDecimal b=basisDecimal(in.effectiveBase()),m=basisDecimal(in.effectiveMarket()),coefficient=decimal(in.rateCoefficient());
        if(coefficient.compareTo(BigDecimal.ONE)!=0)throw bad("UNSUPPORTED_RATE_COEFFICIENT");
        if(decimal(in.specialTaxAmount()).signum()!=0||decimal(in.equipmentAmount()).signum()!=0)
            throw bad("UNSUPPORTED_SPECIAL_OR_EQUIPMENT");
        BigDecimal otherReg=decimal(in.otherRegulatoryAmount());
        var rates=new HashMap<String,Rate>();
        for(Rate rate:in.rates()){
            if(rate==null||rate.feeCode()==null||!RATE_CODES.contains(rate.feeCode())||rate.state()==null||
                rates.putIfAbsent(rate.feeCode(),rate)!=null)throw bad("MISSING_DUPLICATE_OR_UNKNOWN_RATE");
            if(rate.state()==RateState.APPLIED)decimal(rate.percentage());
            else if(rate.percentage()!=null)throw bad("NOT_COUNTED_RATE_MUST_BE_NULL");
        }
        int scale=in.amountScale();
        List<Step> steps=new ArrayList<>();
        BigDecimal o=BigDecimal.ZERO;
        for(String code:OTHER)o=o.add(rateStep(steps,code,b,List.of("B"),rates,scale));
        o=sumStep(steps,"Qtzj",OTHER,o,scale);
        BigDecimal g=rateStep(steps,"Qygl",b.add(o),List.of("B","Qtzj"),rates,scale);
        BigDecimal p=rateStep(steps,"Lr",b.add(o).add(g),List.of("B","Qtzj","Qygl"),rates,scale);
        BigDecimal social=rateStep(steps,"ShbxZfgjj",b,List.of("B"),rates,scale);
        BigDecimal manual=rounded(otherReg,scale);
        steps.add(new Step("Qtgf","EXPLICIT_AMOUNT",List.of(),null,null,null,null,canonical(otherReg),manual.toPlainString(),scale,"HALF_UP_REFERENCE"));
        BigDecimal reg=sumStep(steps,"Gf",List.of("ShbxZfgjj","Qtgf"),social.add(manual),scale);
        BigDecimal pre=sumStep(steps,"SqJaf",List.of("M","Qtzj","Qygl","Lr","Gf"),m.add(o).add(g).add(p).add(reg),scale);
        BigDecimal vat=rateStep(steps,"Sj",pre,List.of("SqJaf"),rates,scale);
        BigDecimal total=sumStep(steps,"REFERENCE_BUILD_FEE",List.of("SqJaf","Sj"),pre.add(vat),scale);
        return new Result(MODE,RULE,false,false,false,canonical(b),canonical(m),o.toPlainString(),g.toPlainString(),p.toPlainString(),
            social.toPlainString(),reg.toPlainString(),pre.toPlainString(),vat.toPlainString(),total.toPlainString(),List.copyOf(steps));
    }

    private static BigDecimal rateStep(List<Step> steps,String code,BigDecimal base,List<String> dependencies,
                                       Map<String,Rate> rates,int scale){
        Rate rate=rates.get(code);
        if(rate==null)throw bad("MISSING_RATE");
        BigDecimal raw,ratio;
        if(rate.state()==RateState.NOT_COUNTED){raw=BigDecimal.ZERO;ratio=null;}
        else{ratio=decimal(rate.percentage()).movePointLeft(2);raw=base.multiply(ratio);}
        BigDecimal amount=rounded(raw,scale);
        steps.add(new Step(code,"RATE_ON_EXPLICIT_BASIS",dependencies,canonical(base),rate.state().name(),rate.percentage(),
            ratio==null?null:canonical(ratio),canonical(raw),amount.toPlainString(),scale,"HALF_UP_REFERENCE"));
        return amount;
    }
    private static BigDecimal sumStep(List<Step> steps,String code,List<String> dependencies,BigDecimal raw,int scale){
        BigDecimal amount=rounded(raw,scale);
        steps.add(new Step(code,"SUM",List.copyOf(dependencies),null,null,null,null,canonical(raw),amount.toPlainString(),scale,"HALF_UP_REFERENCE"));
        return amount;
    }
    // Derived resource totals can be wider than individual user-entered amounts.
    private static BigDecimal basisDecimal(String value){
        if(value==null||!value.matches("(0|[1-9][0-9]{0,63})(\\.[0-9]{1,48})?"))throw bad("INVALID_REFERENCE_BASIS");
        return new BigDecimal(value);
    }
    private static BigDecimal decimal(String value){
        if(value==null||!value.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?"))throw bad("INVALID_REFERENCE_DECIMAL");
        return new BigDecimal(value);
    }
    private static String canonical(BigDecimal v){return v.stripTrailingZeros().toPlainString();}
    private static BigDecimal rounded(BigDecimal v,int scale){
        BigDecimal result=v.setScale(scale,RoundingMode.HALF_UP);
        if(result.precision()>80)throw bad("REFERENCE_RESULT_LIMIT");
        return result;
    }
    private static IllegalArgumentException bad(String code){return new IllegalArgumentException(code);}
}
