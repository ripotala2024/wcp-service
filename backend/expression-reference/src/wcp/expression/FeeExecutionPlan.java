package wcp.expression;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.Set;
import java.util.TreeMap;

import static wcp.expression.TypedExpressionReference.*;
import static wcp.expression.ControlledFeeExpression.*;

/**
 * Isolated fee DAG reference. Explicit reviewed operations, never infer legacy
 * dispatch from a fee code, source expression, hierarchy or BaseNumType.
 * Pure in-memory execution: no activation, persistence, or industry approval.
 */
public final class FeeExecutionPlan {
    public static final String VERSION = "WCP-FEE-DAG-3";
    private static final int MAX_RULES = 64, MAX_INPUTS = 128, MAX_EDGES = 512;

    public record Context(String profile, String sourceRevision, String sourceBlobSha1,
                          String bindingReviewSha256, String precisionPolicyVersion) {}
    public record ExternalSpec(String id, Role role, String evidenceRef) {}
    public record ExternalValue(Role role, String decimal, String evidenceRef, String evidenceSha256) {}
    public sealed interface Operation permits Formula, ChildrenSum, ExternalAmount, RateOnBasis {}
    public record Formula(CompiledRule rule) implements Operation {}
    public enum RateDisposition { APPLIED, NOT_COUNTED }
    // The basis is a separately reviewed/constructed amount expression,
    // never extracted heuristically from a legacy raw formula.
    public record RateOnBasis(CompiledRule basis, RateDisposition disposition, String ratioInputId) implements Operation {}
    // Explicit *direct* fee-tree children; not arbitrary formula dependencies.
    public record ChildrenSum(List<String> children) implements Operation {}
    public record ExternalAmount(String inputId) implements Operation {}
    public sealed interface AmountPolicy permits Exact, Rounded {}
    public record Exact() implements AmountPolicy {}
    public record Rounded(int scale, RoundPolicy rounding) implements AmountPolicy {}
    public record Definition(String id, String sourceId, String feeCode, String baseType,
                             String reviewRef, Operation operation, AmountPolicy amountPolicy) {}

    public record Dependency(String id, Role role, String decimal, String evidenceRef, String evidenceSha256) {}
    public record FeeTrace(String id, String sourceId, String feeCode, String baseType, String reviewRef,
                           String operation, List<Dependency> dependencies, List<Step> expressionSteps,
                           String rateDisposition, String basis, String ratio,
                           String unrounded, String amount, Integer scale, String rounding) {}
    public record Result(String planSha256, String inputSha256, List<FeeTrace> fees,
                         boolean adoptionAllowed, boolean calculationAllowed, boolean issueAllowed) {}

    public static final class Plan {
        private final Context context;
        private final Map<String,ExternalSpec> inputs;
        private final List<Definition> ordered;
        private final Map<String,List<String>> dependencies;
        private final String sha256;
        private final NumericEnvelope envelope;

        private Plan(Context context, Map<String,ExternalSpec> inputs, List<Definition> ordered,
                     Map<String,List<String>> dependencies, String sha256, NumericEnvelope envelope) {
            this.context = context;
            this.inputs = Collections.unmodifiableMap(new TreeMap<>(inputs));
            this.ordered = List.copyOf(ordered);
            this.dependencies = Map.copyOf(dependencies);
            this.sha256 = sha256;
            this.envelope = envelope;
        }
        public Context context() { return context; }
        public Map<String,ExternalSpec> inputs() { return inputs; }
        public List<Definition> ordered() { return ordered; }
        public Map<String,List<String>> dependencies() { return dependencies; }
        public String sha256() { return sha256; }
        public String numericEnvelope() { return envelope.name(); }
    }

    private final NumericEnvelope envelope;
    private final ControlledFeeExpression engine;
    private final TypedExpressionReference arithmetic;
    public FeeExecutionPlan() { this(NumericEnvelope.DEFAULT); }
    FeeExecutionPlan(NumericEnvelope envelope) {
        this.envelope=java.util.Objects.requireNonNull(envelope);
        this.engine=new ControlledFeeExpression(envelope);
        this.arithmetic=new TypedExpressionReference(envelope);
    }

    public static Plan compile(Context context, List<ExternalSpec> declaredInputs, List<Definition> definitions) {
        return compile(context,declaredInputs,definitions,NumericEnvelope.DEFAULT);
    }

    static Plan compile(Context context,List<ExternalSpec> declaredInputs,List<Definition> definitions,NumericEnvelope envelope) {
        require(envelope!=null,"NUMERIC_ENVELOPE_REQUIRED");
        require(context != null && context.profile() != null
                && context.profile().matches("[A-Za-z0-9][A-Za-z0-9_.-]{0,95}")
                && sha1(context.sourceRevision()) && sha1(context.sourceBlobSha1())
                && sha(context.bindingReviewSha256()) && ref(context.precisionPolicyVersion()), "INVALID_PLAN_CONTEXT");
        require(declaredInputs != null && declaredInputs.size() <= MAX_INPUTS
                && definitions != null && !definitions.isEmpty() && definitions.size() <= MAX_RULES, "GRAPH_BUDGET");

        Map<String,ExternalSpec> inputs = new TreeMap<>();
        Map<String,Definition> nodes = new TreeMap<>();
        Set<String> sourceIds = new HashSet<>(), feeCodes = new HashSet<>();
        for (ExternalSpec s : declaredInputs) {
            require(s != null && symbol(s.id()) && supported(s.role()) && ref(s.evidenceRef()), "INVALID_EXTERNAL_SPEC");
            require(inputs.putIfAbsent(s.id(),s) == null, "DUPLICATE_VALUE_ID");
        }
        for (Definition d : definitions) {
            require(d != null && symbol(d.id()) && sourceId(d.sourceId()) && symbol(d.feeCode())
                    && d.baseType() != null && Set.of("", "-1","0","1","6","7","8","9").contains(d.baseType())
                    && ref(d.reviewRef()) && d.operation() != null, "INVALID_RULE_IDENTITY");
            validatePolicy(d.amountPolicy());
            require(!inputs.containsKey(d.id()) && !nodes.containsKey(d.id()), "DUPLICATE_VALUE_ID");
            require(sourceIds.add(d.sourceId()) && feeCodes.add(d.feeCode()), "DUPLICATE_SOURCE_RULE");
            // A rate and a computed amount may have related names, but never
            // share a value identity. Fee tree child order is snapshotted.
            Operation op = d.operation();
            if (op instanceof ChildrenSum s) {
                require(s.children() != null && !s.children().isEmpty() && s.children().size() <= MAX_RULES, "INVALID_CHILDREN");
                for (String child : s.children()) require(symbol(child), "INVALID_CHILDREN");
                op = new ChildrenSum(List.copyOf(s.children()));
            }
            nodes.put(d.id(), new Definition(d.id(), d.sourceId(), d.feeCode(), d.baseType(),
                    d.reviewRef(), op, d.amountPolicy()));
        }

        Map<String,List<String>> deps = new TreeMap<>();
        Map<String,String> treeParent = new HashMap<>();
        Map<String,List<String>> dependents = new HashMap<>();
        Map<String,Integer> indegree = new HashMap<>();
        Set<String> usedInputs = new HashSet<>();
        int edges = 0;

        for (Definition d : nodes.values()) {
            List<String> dependencies;
            if (d.operation() instanceof Formula f) {
                dependencies = expressionDependencies(context,d,f.rule(),inputs,nodes,false);
            } else if (d.operation() instanceof RateOnBasis rate) {
                List<String> ids = new ArrayList<>(expressionDependencies(context,d,rate.basis(),inputs,nodes,true));
                require(rate.disposition() != null,"RATE_DISPOSITION_REQUIRED");
                if(rate.disposition() == RateDisposition.APPLIED) {
                    String id=rate.ratioInputId();
                    require(id != null && inputs.containsKey(id) && inputs.get(id).role() == Role.RATE_RATIO,
                            "RATE_RATIO_INPUT_REQUIRED");
                    ids.add(id);
                } else require(rate.ratioInputId() == null,"NOT_COUNTED_RATIO_FORBIDDEN");
                ids.sort(String::compareTo);
                dependencies = List.copyOf(ids);
            } else if (d.operation() instanceof ChildrenSum s) {
                Set<String> unique = new HashSet<>();
                for (String child : s.children()) {
                    require(nodes.containsKey(child), "CHILD_MUST_BE_COMPUTED_FEE");
                    require(unique.add(child), "DUPLICATE_CHILD");
                    require(treeParent.putIfAbsent(child,d.id()) == null, "MULTIPLE_FEE_TREE_PARENTS");
                }
                dependencies = s.children();
            } else if (d.operation() instanceof ExternalAmount a) {
                require(a.inputId() != null && inputs.containsKey(a.inputId())
                        && inputs.get(a.inputId()).role() == Role.FEE_AMOUNT, "MANUAL_AMOUNT_INPUT_REQUIRED");
                dependencies = List.of(a.inputId());
            } else {
                throw new IllegalArgumentException("UNSUPPORTED_OPERATION");
            }
            deps.put(d.id(),List.copyOf(dependencies));
            int degree = 0;
            for (String dep : dependencies) {
                require(!dep.equals(d.id()), "SELF_DEPENDENCY");
                require(++edges <= MAX_EDGES, "GRAPH_EDGE_BUDGET");
                dependents.computeIfAbsent(dep,k -> new ArrayList<>()).add(d.id());
                if (nodes.containsKey(dep)) degree++;
                else usedInputs.add(dep);
            }
            indegree.put(d.id(),degree);
        }
        require(usedInputs.equals(inputs.keySet()), "UNUSED_EXTERNAL_SPEC");

        // Kahn topological sort with a stable tie break, independent of the
        // caller's collection order. Not a substitute for legacy recalc policy.
        PriorityQueue<String> ready = new PriorityQueue<>();
        indegree.forEach((id,n) -> { if(n == 0) ready.add(id); });
        List<Definition> order = new ArrayList<>();
        while (!ready.isEmpty()) {
            String id = ready.remove();
            order.add(nodes.get(id));
            for (String user : dependents.getOrDefault(id,List.of())) {
                int left = indegree.compute(user,(k,n) -> n - 1);
                if(left == 0) ready.add(user);
            }
        }
        require(order.size() == nodes.size(), "DEPENDENCY_CYCLE");
        String fingerprint = planFingerprint(context,inputs,order,envelope);
        return new Plan(context,inputs,order,deps,fingerprint,envelope);
    }

    private static List<String> expressionDependencies(Context context,Definition d,CompiledRule c,
            Map<String,ExternalSpec> inputs,Map<String,Definition> nodes,boolean basisOnly) {
        require(c != null && c.source().profile().equals(context.profile())
                && c.source().sourceBlobSha1().equals(context.sourceBlobSha1())
                && c.source().sourceId().equals(d.sourceId()) && c.source().feeCode().equals(d.feeCode())
                && c.source().baseType().equals(d.baseType()), "FORMULA_SOURCE_MISMATCH");
        List<String> ids = new ArrayList<>();
        for(Slot s : c.slots().values()) {
            require(knownRole(s.valueId(),inputs,nodes) == s.role(),"DEPENDENCY_ROLE_MISMATCH");
            require(!basisOnly || s.role() != Role.RATE_RATIO,"BASIS_MUST_BE_AMOUNT_ONLY");
            ids.add(s.valueId());
        }
        ids.sort(String::compareTo);
        return List.copyOf(ids);
    }

    private static Role knownRole(String id, Map<String,ExternalSpec> inputs, Map<String,Definition> nodes) {
        if(inputs.containsKey(id)) return inputs.get(id).role();
        if(nodes.containsKey(id)) return Role.FEE_AMOUNT;
        throw new IllegalArgumentException("UNKNOWN_DEPENDENCY");
    }

    public Result evaluate(Plan plan, String expectedPlanSha256, Map<String,ExternalValue> supplied) {
        verifyPlan(plan,expectedPlanSha256);
        require(plan.envelope==envelope,"NUMERIC_ENVELOPE_MISMATCH");
        BoundInputs boundInputs = bindInputs(plan,supplied);
        Map<String,Dependency> values = new HashMap<>(boundInputs.values());

        List<FeeTrace> trace = new ArrayList<>();
        for (Definition d : plan.ordered()) {
            List<Dependency> operands = plan.dependencies().get(d.id()).stream().map(values::get).toList();
            BigDecimal raw;
            List<Step> expressionSteps = List.of();
            String kind, rateDisposition=null, basis=null, ratio=null;
            if (d.operation() instanceof Formula f) {
                Map<String,Binding> bindings = new HashMap<>();
                for (Dependency v : operands) bindings.put(v.id(),new Binding(v.role(),v.decimal()));
                Evaluation evaluated = engine.evaluate(f.rule(),f.rule().planSha256(),bindings);
                raw = decimal(evaluated.exactAmount());
                expressionSteps = evaluated.steps();
                kind = "FORMULA";
            } else if (d.operation() instanceof RateOnBasis rate) {
                Map<String,Binding> bindings = new HashMap<>();
                for(Dependency v : operands)
                    if(v.role() != Role.RATE_RATIO) bindings.put(v.id(),new Binding(v.role(),v.decimal()));
                Evaluation evaluated = engine.evaluate(rate.basis(),rate.basis().planSha256(),bindings);
                basis = evaluated.exactAmount();
                List<Step> steps = new ArrayList<>(evaluated.steps());
                rateDisposition = rate.disposition().name();
                if(rate.disposition() == RateDisposition.APPLIED) {
                    ratio = values.get(rate.ratioInputId()).decimal();
                    TypedExpressionReference.Result multiplied = arithmetic.evaluate(
                        new Binary(Operator.MULTIPLY,new Ref("basis",Role.FEE_AMOUNT),new Ref("ratio",Role.RATE_RATIO)),
                        Map.of("basis",new Binding(Role.FEE_AMOUNT,basis),"ratio",new Binding(Role.RATE_RATIO,ratio)));
                    raw = decimal(multiplied.value());
                    steps.addAll(multiplied.steps());
                } else raw = BigDecimal.ZERO;
                expressionSteps = List.copyOf(steps);
                kind = "RATE_ON_BASIS";
            } else if (d.operation() instanceof ChildrenSum) {
                raw = BigDecimal.ZERO;
                for (Dependency v : operands) raw = bound(raw.add(decimal(v.decimal())));
                kind = "CHILDREN_SUM";
            } else if (d.operation() instanceof ExternalAmount) {
                raw = decimal(operands.get(0).decimal());
                kind = "EXTERNAL_AMOUNT";
            } else throw new IllegalArgumentException("UNSUPPORTED_OPERATION");
            BigDecimal result = raw;
            Integer scale = null;
            String rounding = "EXACT";
            if (d.amountPolicy() instanceof Rounded r) {
                scale = r.scale();
                rounding = r.rounding().name();
                result = bound(raw.setScale(scale,RoundingMode.valueOf(rounding)));
            }
            if(envelope==NumericEnvelope.ORDINARY_REFERENCE)
                require(result.precision()<=80,"REFERENCE_RESULT_LIMIT");
            String value = result.toPlainString();
            FeeTrace row = new FeeTrace(d.id(),d.sourceId(),d.feeCode(),d.baseType(),d.reviewRef(),kind,
                    List.copyOf(operands),expressionSteps,rateDisposition,basis,ratio,raw.toPlainString(),value,scale,rounding);
            trace.add(row);
            values.put(d.id(),new Dependency(d.id(),Role.FEE_AMOUNT,value,"PLAN_NODE:"+d.id(),plan.sha256()));
        }
        return new Result(plan.sha256(),boundInputs.sha256(),List.copyOf(trace),false,false,false);
    }

    private record BoundInputs(Map<String,Dependency> values,String sha256) {}
    private static BoundInputs bindInputs(Plan plan, Map<String,ExternalValue> supplied) {
        require(plan!=null,"PLAN_REQUIRED");
        require(supplied != null && supplied.size() == plan.inputs().size(), "EXTERNAL_INPUT_SET_MISMATCH");
        Map<String,Dependency> values = new HashMap<>();
        StringBuilder inputFingerprint = new StringBuilder();
        frame(inputFingerprint,VERSION); frame(inputFingerprint,plan.sha256());
        for (ExternalSpec s : plan.inputs().values()) {
            ExternalValue v = supplied.get(s.id());
            require(v != null && v.role() == s.role() && s.evidenceRef().equals(v.evidenceRef())
                    && sha(v.evidenceSha256()), "EXTERNAL_INPUT_IDENTITY_MISMATCH");
            plan.envelope.decimal(v.decimal()); // all external operands checked before execution
            Dependency entry = new Dependency(s.id(),s.role(),v.decimal(),v.evidenceRef(),v.evidenceSha256());
            values.put(s.id(),entry);
            frame(inputFingerprint,s.id()); frame(inputFingerprint,s.role().name());
            frame(inputFingerprint,v.decimal()); frame(inputFingerprint,v.evidenceRef()); frame(inputFingerprint,v.evidenceSha256());
        }
        return new BoundInputs(Map.copyOf(values),hash(inputFingerprint.toString()));
    }

    // Same exact validation and fingerprint used by execution and snapshot
    // rehydration; no arithmetic execution while freezing inputs.
    public static String inputFingerprint(Plan plan, Map<String,ExternalValue> supplied) {
        return bindInputs(plan,supplied).sha256();
    }

    /** Conservative dependency impact only. Execution still reevaluates the full graph. */
    public static List<String> affectedBy(Plan plan, String expectedPlanSha256, Set<String> changed) {
        verifyPlan(plan,expectedPlanSha256);
        require(changed != null && changed.size() <= MAX_RULES+MAX_INPUTS, "INVALID_CHANGED_SET");
        Set<String> affected = new HashSet<>();
        for(String id : changed) {
            require(id != null && (plan.inputs().containsKey(id) || plan.dependencies().containsKey(id)), "UNKNOWN_CHANGED_VALUE");
            affected.add(id);
        }
        List<String> result = new ArrayList<>();
        for(Definition d : plan.ordered()) {
            if(affected.contains(d.id()) || plan.dependencies().get(d.id()).stream().anyMatch(affected::contains)) {
                affected.add(d.id());
                result.add(d.id());
            }
        }
        return List.copyOf(result);
    }

    private static String planFingerprint(Context c,Map<String,ExternalSpec> inputs,List<Definition> nodes,NumericEnvelope envelope) {
        StringBuilder s = new StringBuilder();
        for (String v : List.of(VERSION,COMPILER,"QLEXPRESS_4_1_4",envelope.name(),c.profile(),c.sourceRevision(),
                c.sourceBlobSha1(),c.bindingReviewSha256(),c.precisionPolicyVersion())) frame(s,v);
        frame(s,Integer.toString(inputs.size()));
        for (ExternalSpec i : inputs.values()) {
            frame(s,i.id()); frame(s,i.role().name()); frame(s,i.evidenceRef());
        }
        frame(s,Integer.toString(nodes.size()));
        for(Definition d : nodes) {
            for(String v : List.of(d.id(),d.sourceId(),d.feeCode(),d.baseType(),d.reviewRef())) frame(s,v);
            if(d.operation() instanceof Formula f) {
                frame(s,"FORMULA"); frame(s,f.rule().planSha256());
            } else if(d.operation() instanceof RateOnBasis r) {
                frame(s,"RATE_ON_BASIS"); frame(s,r.basis().planSha256()); frame(s,r.disposition().name());
                frame(s,r.ratioInputId()==null?"":r.ratioInputId());
            } else if(d.operation() instanceof ChildrenSum a) {
                frame(s,"CHILDREN_SUM"); frame(s,Integer.toString(a.children().size()));
                a.children().forEach(id -> frame(s,id));
            } else if(d.operation() instanceof ExternalAmount a) {
                frame(s,"EXTERNAL_AMOUNT"); frame(s,a.inputId());
            } else throw new IllegalArgumentException("UNSUPPORTED_OPERATION");
            if(d.amountPolicy() instanceof Rounded r) {
                frame(s,"ROUND"); frame(s,Integer.toString(r.scale())); frame(s,r.rounding().name());
            } else frame(s,"EXACT");
        }
        return hash(s.toString());
    }
    private static void frame(StringBuilder s,String v) { s.append(v.length()).append(':').append(v); }
    private static void verifyPlan(Plan p,String hash) {
        require(p != null && p.sha256().equals(hash),"PLAN_FINGERPRINT_MISMATCH");
    }
    private static void validatePolicy(AmountPolicy p) {
        require(p instanceof Exact || p instanceof Rounded r && r.scale() >= 0 && r.scale() <= 8
                && r.rounding() != null,"EXPLICIT_AMOUNT_POLICY_REQUIRED");
    }
    private BigDecimal decimal(String v) { return envelope.decimal(v); }
    private BigDecimal bound(BigDecimal v) { return envelope.bound(v); }
    private static boolean supported(Role r) {
        return r == Role.BASE_AMOUNT || r == Role.MARKET_AMOUNT || r == Role.RATE_RATIO || r == Role.FEE_AMOUNT;
    }
    private static boolean symbol(String s) { return s != null && s.matches("[A-Za-z][A-Za-z0-9_]{0,63}"); }
    private static boolean sourceId(String s) { return s != null && s.matches("[0-9]{1,18}"); }
    private static boolean sha(String s) { return s != null && s.matches("[0-9a-f]{64}"); }
    private static boolean sha1(String s) { return s != null && s.matches("[0-9a-f]{40}"); }
    private static boolean ref(String s) { return s != null && s.matches("[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}"); }
    private static String hash(String s) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))); }
        catch(NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
    private static void require(boolean ok,String code) { if(!ok) throw new IllegalArgumentException(code); }
}
