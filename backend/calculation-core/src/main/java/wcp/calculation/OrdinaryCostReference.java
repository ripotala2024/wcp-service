package wcp.calculation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Controlled arithmetic for a documented ordinary no-equipment path.
 * Does NOT establish applicable coastal rules, effective rates or industry precision.
 * All numeric inputs, fee states and rounding positions must be explicit. */
public final class OrdinaryCostReference {
    public static final String MODE="ORDINARY_COST_REFERENCE_ONLY";
    public static final String SCOPE="ORDINARY_B_NO_EQUIPMENT_REFERENCE";
    public static final int MAX_RESOURCES=300;
    private static final List<String> OTHER_CODES=List.of("Aqwm","Lssg","Dyjye","Cldy","Sgfz","Sgjtc","Whgctc");
    private OrdinaryCostReference(){}
    public enum Role {LABOR,MATERIAL,MACHINE,BASE_PRICE_PSEUDO_ROW}
    public enum DivisionPolicy {EXACT_ONLY,SCALE_HALF_UP}
    public enum AmountPolicy {EXACT_INTERMEDIATE,PER_STEP_HALF_UP}
    public enum RateState {ENABLED,DISABLED}
    public record Precision(DivisionPolicy divisionPolicy,Integer divisionScale,AmountPolicy resourcePolicy,
                            AmountPolicy feePolicy,int amountScale){}
    public record Resource(String instanceId,String sourceId,Role role,String originalConsumption,String effectiveConsumption,
                           String basePrice,String marketPrice,String reportedSubtotal){}
    public record RateInput(RateState state,String percentage,String coefficient,String sourceRef){}
    public record OtherFee(String code,RateInput rate){}
    public record Input(String scope,String quantity,String basis,List<Resource> resources,List<OtherFee> otherDirect,
                        RateInput management,RateInput profit,RateInput social,String otherRegulatory,RateInput tax,
                        String specialTax,Precision precision){}
    /** raw is arithmetic at this step using its explicit upstream inputs; used participates downstream. */
    public record Money(String raw,String used,String display){}
    public record ResourceLine(String instanceId,String sourceId,Role role,String originalConsumption,String effectiveConsumption,
                               String amountQuantity,String basePrice,String marketPrice,Money base,Money market,String excludedReason,
                               String reportedSubtotal){}
    public record Category(Role role,Money base,Money market){}
    public record FeeLine(String code,String calculationMode,String basis,String percentage,String ratio,String coefficient,
                          String sourceRef,Money amount){}
    public record Result(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,String scope,Precision precision,
                         String quantity,String basis,String factor,List<ResourceLine> resources,List<Category> categories,
                         Money baseDirect,Money marketDirect,List<FeeLine> fees,Money otherDirect,Money management,Money profit,
                         Money regulatory,Money preTax,Money tax,Money specialTax,Money referenceTotal){}
    private record Pair(BigDecimal raw,BigDecimal used){
        Pair add(Pair x){return new Pair(raw.add(x.raw),used.add(x.used));}
    }
    private static final Pair ZERO=new Pair(BigDecimal.ZERO,BigDecimal.ZERO);

    public static Result calculate(Input input){
        if(input==null||!SCOPE.equals(input.scope()))throw invalid("INVALID_REFERENCE_SCOPE");
        Precision precision=checkedPrecision(input.precision());
        BigDecimal q=decimal(input.quantity()),basis=decimal(input.basis());
        if(basis.signum()<=0)throw invalid("INVALID_BASIS");
        BigDecimal factor;
        try{
            factor=precision.divisionPolicy()==DivisionPolicy.EXACT_ONLY?q.divide(basis):
                q.divide(basis,precision.divisionScale(),RoundingMode.HALF_UP);
        }catch(ArithmeticException e){throw invalid("EXPLICIT_DIVISION_POLICY_REQUIRED");}
        bounded(factor);
        if(input.resources()==null||input.resources().isEmpty()||input.resources().size()>MAX_RESOURCES)throw invalid("RESOURCE_SCOPE_LIMIT");
        var seen=new HashSet<String>();var rows=new ArrayList<ResourceLine>();
        var baseGroups=new EnumMap<Role,Pair>(Role.class);var marketGroups=new EnumMap<Role,Pair>(Role.class);
        for(Role role:List.of(Role.LABOR,Role.MATERIAL,Role.MACHINE)){baseGroups.put(role,ZERO);marketGroups.put(role,ZERO);}
        int ordinary=0;
        for(Resource r:input.resources()){
            if(r==null||!id(r.instanceId())||!id(r.sourceId())||!seen.add(r.instanceId())||r.role()==null)throw invalid("INVALID_RESOURCE_IDENTITY");
            if(r.role()==Role.BASE_PRICE_PSEUDO_ROW){
                if(r.originalConsumption()!=null||r.effectiveConsumption()!=null||r.basePrice()!=null||r.marketPrice()!=null)throw invalid("INVALID_PSEUDO_ROW");
                rows.add(new ResourceLine(r.instanceId(),r.sourceId(),r.role(),null,null,null,null,null,null,null,
                    "BASE_PRICE_PSEUDO_ROW",canonical(decimal(r.reportedSubtotal()))));
                continue;
            }
            if(r.reportedSubtotal()!=null)throw invalid("INVALID_ORDINARY_RESOURCE");
            ordinary++;
            BigDecimal original=decimal(r.originalConsumption()),effective=decimal(r.effectiveConsumption());
            BigDecimal bp=decimal(r.basePrice()),mp=decimal(r.marketPrice()),amount=effective.multiply(factor);
            bounded(amount);
            Pair b=step(amount.multiply(bp),precision.resourcePolicy(),precision.amountScale());
            Pair m=step(amount.multiply(mp),precision.resourcePolicy(),precision.amountScale());
            baseGroups.put(r.role(),baseGroups.get(r.role()).add(b));
            marketGroups.put(r.role(),marketGroups.get(r.role()).add(m));
            rows.add(new ResourceLine(r.instanceId(),r.sourceId(),r.role(),canonical(original),canonical(effective),
                canonical(amount),canonical(bp),canonical(mp),money(b,precision),money(m,precision),null,null));
        }
        if(ordinary==0)throw invalid("NO_ORDINARY_RESOURCES");
        Pair base=ZERO,market=ZERO;var categories=new ArrayList<Category>();
        for(Role role:List.of(Role.LABOR,Role.MATERIAL,Role.MACHINE)){
            Pair b=baseGroups.get(role),m=marketGroups.get(role);base=base.add(b);market=market.add(m);
            categories.add(new Category(role,money(b,precision),money(m,precision)));
        }
        if(input.otherDirect()==null||input.otherDirect().size()!=OTHER_CODES.size())throw invalid("EXPLICIT_OTHER_DIRECT_SCOPE_REQUIRED");
        Map<String,RateInput> other=new HashMap<>();
        for(OtherFee row:input.otherDirect()){
            if(row==null||!OTHER_CODES.contains(row.code())||row.rate()==null||other.putIfAbsent(row.code(),row.rate())!=null)
                throw invalid("INVALID_OTHER_DIRECT_SCOPE");
        }
        if(!other.keySet().equals(Set.copyOf(OTHER_CODES)))throw invalid("EXPLICIT_OTHER_DIRECT_SCOPE_REQUIRED");
        var fees=new ArrayList<FeeLine>();Pair otherDirect=ZERO;
        for(String code:OTHER_CODES)otherDirect=otherDirect.add(rate(code,base.used,other.get(code),precision,fees));
        aggregate("Qtzj","SUM_EXPLICIT_CHILDREN",otherDirect,precision,fees);
        Pair management=rate("Qygl",base.used.add(otherDirect.used),input.management(),precision,fees);
        Pair profit=rate("Lr",base.used.add(otherDirect.used).add(management.used),input.profit(),precision,fees);
        Pair social=rate("ShbxZfgjj",base.used,input.social(),precision,fees);
        Pair manualReg=manual("Qtgf",input.otherRegulatory(),precision,fees);
        Pair regulatory=social.add(manualReg);
        aggregate("Gf","SUM_EXPLICIT_CHILDREN",regulatory,precision,fees);
        Pair preTax=sumUsed(market,otherDirect,management,profit,regulatory);
        aggregate("SqJaf","MARKET_PLUS_FEES",preTax,precision,fees);
        Pair tax=rate("Sj",preTax.used,input.tax(),precision,fees);
        Pair special=manual("Zxsf",input.specialTax(),precision,fees);
        Pair total=sumUsed(preTax,tax,special);
        aggregate("Jadj","PRE_TAX_PLUS_TAX_AND_SPECIAL",total,precision,fees);
        return new Result(MODE,false,false,false,input.scope(),precision,canonical(q),canonical(basis),canonical(factor),
            List.copyOf(rows),List.copyOf(categories),money(base,precision),money(market,precision),List.copyOf(fees),
            money(otherDirect,precision),money(management,precision),money(profit,precision),money(regulatory,precision),
            money(preTax,precision),money(tax,precision),money(special,precision),money(total,precision));
    }
    private static Pair rate(String code,BigDecimal basis,RateInput in,Precision p,List<FeeLine> out){
        if(in==null||in.state()==null||!id(in.sourceRef()))throw invalid("MISSING_RATE_SELECTION");
        if(in.state()==RateState.DISABLED){
            if(in.percentage()!=null||in.coefficient()!=null)throw invalid("INVALID_DISABLED_RATE");
            out.add(new FeeLine(code,"EXPLICIT_DISABLED",canonical(basis),null,null,null,in.sourceRef(),money(ZERO,p)));
            return ZERO;
        }
        BigDecimal percentage=decimal(in.percentage()),coefficient=decimal(in.coefficient()),ratio=percentage.movePointLeft(2);
        Pair amount=step(basis.multiply(ratio).multiply(coefficient),p.feePolicy(),p.amountScale());
        out.add(new FeeLine(code,"BASIS_TIMES_EXPLICIT_PERCENT_AND_COEFFICIENT",canonical(basis),in.percentage(),canonical(ratio),
            canonical(coefficient),in.sourceRef(),money(amount,p)));
        return amount;
    }
    private static Pair manual(String code,String value,Precision p,List<FeeLine> out){
        Pair amount=step(decimal(value),p.feePolicy(),p.amountScale());
        out.add(new FeeLine(code,"EXPLICIT_MANUAL_AMOUNT",null,null,null,null,null,money(amount,p)));
        return amount;
    }
    private static void aggregate(String code,String mode,Pair amount,Precision p,List<FeeLine> out){
        out.add(new FeeLine(code,mode,null,null,null,null,null,money(amount,p)));
    }
    private static Pair sumUsed(Pair... values){
        BigDecimal s=BigDecimal.ZERO;for(Pair v:values)s=s.add(v.used);
        bounded(s);return new Pair(s,s);
    }
    private static Pair step(BigDecimal d,AmountPolicy policy,int scale){
        bounded(d);
        BigDecimal used=policy==AmountPolicy.PER_STEP_HALF_UP?d.setScale(scale,RoundingMode.HALF_UP):d;
        bounded(used);return new Pair(d,used);
    }
    private static Money money(Pair p,Precision precision){
        bounded(p.raw);bounded(p.used);
        return new Money(canonical(p.raw),canonical(p.used),p.used.setScale(precision.amountScale(),RoundingMode.HALF_UP).toPlainString());
    }
    private static Precision checkedPrecision(Precision p){
        if(p==null||p.divisionPolicy()==null||p.resourcePolicy()==null||p.feePolicy()==null||p.amountScale()<0||p.amountScale()>8||
            (p.divisionPolicy()==DivisionPolicy.EXACT_ONLY?p.divisionScale()!=null:
                (p.divisionScale()==null||p.divisionScale()<0||p.divisionScale()>12)))throw invalid("EXPLICIT_PRECISION_REQUIRED");
        return p;
    }
    private static BigDecimal decimal(String s){
        if(s==null||!s.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?"))throw invalid("MISSING_OR_INVALID_DECIMAL");
        return new BigDecimal(s);
    }
    private static boolean id(String s){return s!=null&&!s.isEmpty()&&s.length()<=200&&s.equals(s.strip())&&s.codePoints().noneMatch(Character::isISOControl);}
    private static String canonical(BigDecimal d){return d.stripTrailingZeros().toPlainString();}
    private static void bounded(BigDecimal d){if(canonical(d).length()>128)throw invalid("REFERENCE_RESULT_LIMIT");}
    private static IllegalArgumentException invalid(String code){return new IllegalArgumentException(code);}
}
