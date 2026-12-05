package wcp.calculation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;

/** Exact reference resource arithmetic with independent base and explicit market price.
 * The reported standard subtotal is evidence only, not a resource or calculation input.
 * Only ordinary resource rows are supported; unknown and special rows are rejected. */
public final class DualPriceReference {
    private DualPriceReference(){}
    public static final String MODE="DUAL_PRICE_REFERENCE_ONLY";
    public static final int MAX_RESOURCES=100;
    public enum Kind {LABOR,MATERIAL,MACHINE}
    public record Resource(String sourceId,Kind kind,String consumptionPerBasis,String basePrice,String marketPrice){}
    public record Input(String unit,String basis,String quantity,List<Resource> resources,String reportedBaseSubtotal){}
    public record Line(String sourceId,Kind kind,String consumptionPerBasis,String basePrice,String marketPrice,
                       String amountQuantity,String baseAmount,String marketAmount){}
    public record Result(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,
                         String unit,String basis,String quantity,String factor,String standardBaseExact,String reportedBaseSubtotal,
                         String standardBaseDifference,String standardBaseReferenceDisplay,
                         String effectiveBaseExact,String effectiveMarketExact,List<Line> lines){}
    public static Result calculate(Input input){
        if(input==null||!key(input.unit())||input.resources()==null||input.resources().isEmpty()||
            input.resources().size()>MAX_RESOURCES)throw bad("INVALID_REFERENCE_SCOPE");
        BigDecimal basis=decimal(input.basis()),quantity=decimal(input.quantity()),reported=decimal(input.reportedBaseSubtotal());
        BigDecimal factor;
        try{factor=ExactDecimal.quantityFactor(quantity,basis);}
        catch(ArithmeticException ex){throw bad("NON_TERMINATING_REFERENCE_FACTOR");}
        BigDecimal std=BigDecimal.ZERO,b=BigDecimal.ZERO,m=BigDecimal.ZERO;
        var lines=new ArrayList<Line>();var ids=new HashSet<String>();
        for(Resource row:input.resources()){
            if(row==null||!key(row.sourceId())||!ids.add(row.sourceId())||row.kind()==null)throw bad("INVALID_OR_DUPLICATE_RESOURCE_SOURCE");
            BigDecimal w=decimal(row.consumptionPerBasis()),bp=decimal(row.basePrice()),mp=decimal(row.marketPrice());
            BigDecimal amountQuantity=w.multiply(factor),base=amountQuantity.multiply(bp),market=amountQuantity.multiply(mp);
            std=std.add(w.multiply(bp));b=b.add(base);m=m.add(market);
            lines.add(new Line(row.sourceId(),row.kind(),canonical(w),canonical(bp),canonical(mp),canonical(amountQuantity),canonical(base),canonical(market)));
        }
        // Display solely as a two-decimal comparison with the reported reference subtotal.
        // Never replace exact input or force a particular industry rounding policy.
        return new Result(MODE,false,false,false,input.unit(),canonical(basis),canonical(quantity),canonical(factor),
            canonical(std),input.reportedBaseSubtotal(),canonical(std.subtract(reported)),
            std.setScale(2,RoundingMode.HALF_UP).toPlainString(),canonical(b),canonical(m),List.copyOf(lines));
    }
    private static boolean key(String s){return s!=null&&!s.isBlank()&&s.length()<=128&&s.equals(s.strip())&&s.codePoints().noneMatch(Character::isISOControl);}
    private static BigDecimal decimal(String s){
        if(s==null||!s.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?"))throw bad("INVALID_REFERENCE_DECIMAL");
        return new BigDecimal(s);
    }
    private static String canonical(BigDecimal v){
        String text=v.stripTrailingZeros().toPlainString();
        if(text.length()>128)throw bad("REFERENCE_RESULT_LIMIT");
        return text;
    }
    private static IllegalArgumentException bad(String code){return new IllegalArgumentException(code);}
}
