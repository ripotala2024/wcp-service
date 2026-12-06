package wcp.calculation;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;

/**
 * Bounded ordinary existing-resource replay primitives. Reference/synthetic
 * arithmetic only: never resolve source rules, infer applicability, parse
 * expressions, change composition, calculate percentage fees or publish costs.
 * The caller supplies one item's immutable baseline and complete effective
 * selection. Unsupported operations fail without returning a partial result.
 */
public final class AdjustmentReplay {
    private AdjustmentReplay() {}
    public static final int MAX_RESOURCES=300;
    public static final int MAX_CONDITIONS=32;
    public enum Role { LABOR, MATERIAL, MACHINE, BASE_SUBTOTAL, PERCENT_MATERIAL, PERCENT_MACHINE }
    public enum Operator { ADD, SUBTRACT, MULTIPLY, ADD_FROM_ORIGINAL_MULTIPLIER, DIVIDE, ASSIGN_LITERAL, ASSIGN_EVALUATED }
    public record Resource(String instanceId,Role role,String baselineConsumption,String adoptedPrice) {}
    // Only one action per resolved condition in this first arithmetic slice.
    // A source condition with multiple actions needs independent ordering evidence.
    public record Condition(String selectionId,String sourceRuleRef,int sequence,int sortNo,
                            String resourceInstanceId,Operator operator,String evaluatedValue) {}
    public record Coefficients(String selectionId,String sourceRuleRef,String quota,String labor,String material,String machine) {}
    public record ResourceState(Resource baseline,String effectiveConsumption) {}
    public record Step(String selectionId,String sourceRuleRef,int stage,String resourceInstanceId,
                       String operator,String before,String operand,String after) {}
    public record Result(List<ResourceState> resources,List<Step> steps) {}

    public static Result replay(List<Resource> baseline,List<Condition> conditions,Coefficients xs) {
        if(baseline==null||baseline.isEmpty()||baseline.size()>MAX_RESOURCES||
            conditions==null||conditions.size()>MAX_CONDITIONS) throw invalid("REPLAY_LIMIT");
        var resources=new LinkedHashMap<String,Resource>();
        var original=new LinkedHashMap<String,BigDecimal>();
        var effective=new LinkedHashMap<String,BigDecimal>();
        for(var resource:baseline){
            if(resource==null||!key(resource.instanceId())||resource.role()==null||
                resources.putIfAbsent(resource.instanceId(),resource)!=null)throw invalid("INVALID_BASELINE_IDENTITY");
            BigDecimal w=nonnegative(resource.baselineConsumption());
            if(resource.adoptedPrice()!=null)nonnegative(resource.adoptedPrice());
            original.put(resource.instanceId(),w);
            effective.put(resource.instanceId(),w);
        }

        Set<String> selectionIds=new HashSet<>(),sourceRefs=new HashSet<>();
        Set<Integer> sequence=new HashSet<>();
        var ordered=new ArrayList<Condition>();
        for(var condition:conditions){
            if(condition==null||!key(condition.selectionId())||!key(condition.sourceRuleRef())||
                !selectionIds.add(condition.selectionId())||!sourceRefs.add(condition.sourceRuleRef())||
                condition.sequence()<1||!sequence.add(condition.sequence())||
                condition.sortNo()<0||condition.operator()==null)throw invalid("INVALID_CONDITION_IDENTITY_OR_ORDER");
            var target=resources.get(condition.resourceInstanceId());
            if(target==null||!ordinary(target.role()))throw invalid("UNSUPPORTED_TARGET");
            decimal(condition.evaluatedValue());
            ordered.add(condition);
        }
        if(xs!=null){
            if(!key(xs.selectionId())||!key(xs.sourceRuleRef())||!selectionIds.add(xs.selectionId())||
                !sourceRefs.add(xs.sourceRuleRef()))throw invalid("INVALID_COEFFICIENT_IDENTITY");
            nonnegative(xs.quota());nonnegative(xs.labor());nonnegative(xs.material());nonnegative(xs.machine());
        }
        // Stage 1: positive source sortNo before unsorted selections, then
        // explicit saved sequence. Stage 4: explicit four-coefficient XS.
        ordered.sort(Comparator.comparingInt((Condition c)->c.sortNo()>0?0:1)
            .thenComparingInt(Condition::sortNo).thenComparingInt(Condition::sequence));
        var steps=new ArrayList<Step>();
        for(var c:ordered){
            String id=c.resourceInstanceId();
            BigDecimal w=original.get(id),a=effective.get(id),d=decimal(c.evaluatedValue());
            BigDecimal next=switch(c.operator()){
                case ADD -> a.add(d);
                case SUBTRACT -> a.subtract(d);
                case MULTIPLY -> a.multiply(d);
                case ADD_FROM_ORIGINAL_MULTIPLIER -> a.add(w.multiply(BigDecimal.ONE.subtract(d).abs()));
                // No unapproved rounding: zero/nonterminating division explicitly fails.
                case DIVIDE -> a.divide(d);
                case ASSIGN_LITERAL -> {
                    // Literal 0 in the analyzed source path means deletion.
                    // This composition-changing operation is deliberately unsupported.
                    if(d.signum()==0)throw invalid("RESOURCE_DELETION_UNSUPPORTED");
                    yield d;
                }
                // A bound expression evaluating to zero is not the literal-delete path.
                case ASSIGN_EVALUATED -> d;
            };
            next=bounded(next);
            effective.put(id,next);
            steps.add(new Step(c.selectionId(),c.sourceRuleRef(),1,id,c.operator().name(),canonical(a),canonical(d),canonical(next)));
        }
        if(xs!=null){
            BigDecimal q=nonnegative(xs.quota());
            for(var r:resources.values()){
                if(!ordinary(r.role()))continue;
                BigDecimal factor=switch(r.role()){
                    case LABOR -> nonnegative(xs.labor());
                    case MATERIAL -> nonnegative(xs.material());
                    case MACHINE -> nonnegative(xs.machine());
                    default -> throw invalid("UNSUPPORTED_TARGET");
                };
                BigDecimal before=effective.get(r.instanceId()),multiplier=bounded(q.multiply(factor));
                BigDecimal after=bounded(before.multiply(multiplier));
                effective.put(r.instanceId(),after);
                steps.add(new Step(xs.selectionId(),xs.sourceRuleRef(),4,r.instanceId(),"XS",canonical(before),canonical(multiplier),canonical(after)));
            }
        }
        var result=new ArrayList<ResourceState>();
        for(var r:resources.values())result.add(new ResourceState(r,canonical(effective.get(r.instanceId()))));
        return new Result(List.copyOf(result),List.copyOf(steps));
    }
    private static boolean ordinary(Role role){return role==Role.LABOR||role==Role.MATERIAL||role==Role.MACHINE;}
    private static boolean key(String s){return s!=null&&!s.isBlank()&&s.length()<=200;}
    private static BigDecimal decimal(String s){
        // Explicit temporary reference-input budget; not an industry precision policy.
        if(s==null||!s.matches("-?(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?"))throw invalid("INVALID_DECIMAL");
        return new BigDecimal(s);
    }
    private static BigDecimal nonnegative(String s){
        BigDecimal d=decimal(s);if(d.signum()<0)throw invalid("NEGATIVE_BASELINE_OR_COEFFICIENT");return d;
    }
    private static BigDecimal bounded(BigDecimal d){
        BigDecimal v=d.stripTrailingZeros();
        if(v.precision()>128||v.scale()>128||v.scale() < -128||v.toPlainString().length()>128)
            throw invalid("REPLAY_DECIMAL_LIMIT");
        return v;
    }
    private static String canonical(BigDecimal d){return bounded(d).toPlainString();}
    private static IllegalArgumentException invalid(String code){return new IllegalArgumentException(code);}
}
