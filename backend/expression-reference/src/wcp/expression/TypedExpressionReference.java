package wcp.expression;

import com.alibaba.qlexpress4.CheckOptions;
import com.alibaba.qlexpress4.Express4Runner;
import com.alibaba.qlexpress4.InitOptions;
import com.alibaba.qlexpress4.QLOptions;
import com.alibaba.qlexpress4.operator.OperatorCheckStrategy;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Isolated OQ-16 adapter candidate. No raw formula/string execution entry point.
 * The only expressions sent to QLExpress are three hard-coded binary templates.
 * All numeric operands enter as BigDecimal bindings. Division and rounding are
 * explicit domain operations, never QLExpress defaults or a global property.
 * Not an adopted industry rule or a production expression sandbox.
 */
public final class TypedExpressionReference {
    public enum Role { BASE_AMOUNT, MARKET_AMOUNT, FEE_AMOUNT, RATE_RATIO, QUANTITY, SCALAR }
    public enum Operator { ADD, SUBTRACT, MULTIPLY }
    public enum RoundPolicy { HALF_UP, HALF_EVEN, DOWN, UP }
    public sealed interface Node permits Ref, Literal, Binary, DivideExact, DivideAtScale, Round {}
    public record Ref(String name, Role role) implements Node {}
    public record Literal(String decimal) implements Node {}
    public record Binary(Operator operator, Node left, Node right) implements Node {}
    public record DivideExact(Node left, Node right) implements Node {}
    public record DivideAtScale(Node left, Node right, int scale, RoundPolicy policy) implements Node {}
    public record Round(Node value, int scale, RoundPolicy policy) implements Node {}
    public record Binding(Role role, String decimal) {}
    public record Step(String operation, String executor, List<String> operands, Integer scale, String rounding, String result) {}
    public record Result(String value, List<Step> steps, boolean adoptionAllowed, boolean calculationAllowed, boolean issueAllowed) {}
    public static final int MAX_NODES = 128;
    private static final int MAX_DEPTH = 24;
    private static final int MAX_SCALE = 48; // explicit divide/round scale remains bounded
    /**
     * Default adapter envelope remains unchanged. The second envelope is only
     * for the independent ordinary-reference DAG, whose already accepted B/M
     * and percentage bounds may produce wider exact intermediate decimals.
     * It does not broaden the ordinary input contract or final amount precision.
     */
    enum NumericEnvelope {
        DEFAULT(64,48,112), ORDINARY_REFERENCE(96,64,160);
        final int integerDigits, fractionalDigits, precision;
        final Pattern text;
        NumericEnvelope(int integerDigits,int fractionalDigits,int precision) {
            this.integerDigits=integerDigits;this.fractionalDigits=fractionalDigits;this.precision=precision;
            text=Pattern.compile("-?(?:0|[1-9][0-9]{0,"+(integerDigits-1)+"})(?:\\.[0-9]{1,"+fractionalDigits+"})?");
        }
        BigDecimal decimal(String value) {
            require(value!=null && text.matcher(value).matches(),"DECIMAL_TEXT_REQUIRED");
            return bound(new BigDecimal(value));
        }
        BigDecimal bound(BigDecimal v) {
            require(v.precision()<=precision && v.scale()>=-integerDigits && v.scale()<=fractionalDigits
                    && (long)v.precision()-v.scale()<=integerDigits,"DECIMAL_RESULT_BUDGET");
            return v;
        }
    }
    private final NumericEnvelope envelope;
    private final Express4Runner runner = new Express4Runner(InitOptions.DEFAULT_OPTIONS);
    private final QLOptions options = QLOptions.builder().precise(true).cache(true).timeoutMillis(1000L).build();

    public TypedExpressionReference() { this(NumericEnvelope.DEFAULT); }
    TypedExpressionReference(NumericEnvelope envelope) {
        this.envelope=Objects.requireNonNull(envelope);
        CheckOptions check = CheckOptions.builder()
            .operatorCheckStrategy(OperatorCheckStrategy.whitelist(Set.of("+", "-", "*")))
            .disableFunctionCalls(true).build();
        for (Operator op : Operator.values()) {
            String template = expression(op);
            runner.check(template, check);
            require(runner.getOutVarNames(template).equals(Set.of("left", "right")), "TEMPLATE_VARIABLES");
            require(runner.getAssignVarNames(template).isEmpty(), "TEMPLATE_ASSIGNMENT");
        }
    }

    public Result evaluate(Node node, Map<String, Binding> supplied) {
        require(supplied != null && supplied.size() <= MAX_NODES, "BINDING_LIMIT");
        // Snapshot inputs, validate the whole tree and all bindings before executing.
        Map<String, Binding> bindings = Map.copyOf(supplied);
        Set<String> used = new HashSet<>();
        int[] count = {0};
        validate(node, bindings, used, count, 1);
        require(used.equals(bindings.keySet()), "EXTRA_BINDING");
        List<Step> steps = new ArrayList<>();
        BigDecimal value = eval(node, bindings, steps);
        return new Result(value.toPlainString(), List.copyOf(steps), false, false, false);
    }

    private void validate(Node node, Map<String, Binding> bindings, Set<String> used, int[] count, int depth) {
        require(node != null && depth <= MAX_DEPTH && ++count[0] <= MAX_NODES, "EXPRESSION_BUDGET");
        if (node instanceof Ref r) {
            require(r.name() != null && r.name().matches("[A-Za-z][A-Za-z0-9_]{0,63}") && r.role() != null, "REFERENCE_ID");
            Binding b = bindings.get(r.name());
            require(b != null && b.role() == r.role(), "MISSING_OR_WRONG_ROLE");
            decimal(b.decimal());
            used.add(r.name());
        } else if (node instanceof Literal literal) {
            decimal(literal.decimal());
        } else if (node instanceof Binary b) {
            require(b.operator() != null, "OPERATOR_REQUIRED");
            validate(b.left(), bindings, used, count, depth + 1);
            validate(b.right(), bindings, used, count, depth + 1);
        } else if (node instanceof DivideExact d) {
            validate(d.left(), bindings, used, count, depth + 1);
            validate(d.right(), bindings, used, count, depth + 1);
        } else if (node instanceof DivideAtScale d) {
            policy(d.scale(), d.policy());
            validate(d.left(), bindings, used, count, depth + 1);
            validate(d.right(), bindings, used, count, depth + 1);
        } else if (node instanceof Round r) {
            policy(r.scale(), r.policy());
            validate(r.value(), bindings, used, count, depth + 1);
        } else {
            throw new IllegalArgumentException("UNKNOWN_NODE");
        }
    }

    private BigDecimal eval(Node n, Map<String, Binding> b, List<Step> trace) {
        if (n instanceof Ref r) return decimal(b.get(r.name()).decimal());
        if (n instanceof Literal l) return decimal(l.decimal());
        if (n instanceof Binary x) {
            BigDecimal a = eval(x.left(), b, trace), c = eval(x.right(), b, trace);
            Object raw = runner.execute(expression(x.operator()), Map.of("left", a, "right", c), options).getResult();
            require(raw instanceof BigDecimal, "NON_DECIMAL_ENGINE_RESULT");
            BigDecimal value = bound((BigDecimal) raw);
            // Independently require exact numeric equality to the intended
            // elementary domain operation, even if the engine changes later.
            BigDecimal expected = switch (x.operator()) {
                case ADD -> a.add(c);
                case SUBTRACT -> a.subtract(c);
                case MULTIPLY -> a.multiply(c);
            };
            require(value.compareTo(expected) == 0, "ENGINE_EXACTNESS_MISMATCH");
            trace.add(new Step(x.operator().name(), "QLEXPRESS_4_1_4", List.of(a.toPlainString(), c.toPlainString()), null, "EXACT", value.toPlainString()));
            return value;
        }
        if (n instanceof DivideExact x) {
            BigDecimal a = eval(x.left(), b, trace), c = eval(x.right(), b, trace);
            require(c.signum() != 0, "DIVIDE_BY_ZERO");
            BigDecimal value;
            try { value = bound(a.divide(c)); }
            catch (ArithmeticException e) { throw new IllegalArgumentException("NON_TERMINATING_EXACT_DIVISION"); }
            trace.add(new Step("DIVIDE", "DOMAIN_DECIMAL", List.of(a.toPlainString(), c.toPlainString()), null, "EXACT", value.toPlainString()));
            return value;
        }
        if (n instanceof DivideAtScale x) {
            BigDecimal a = eval(x.left(), b, trace), c = eval(x.right(), b, trace);
            require(c.signum() != 0, "DIVIDE_BY_ZERO");
            BigDecimal value = bound(a.divide(c, x.scale(), policy(x.scale(), x.policy())));
            trace.add(new Step("DIVIDE", "DOMAIN_DECIMAL", List.of(a.toPlainString(), c.toPlainString()), x.scale(), x.policy().name(), value.toPlainString()));
            return value;
        }
        if (n instanceof Round x) {
            BigDecimal a = eval(x.value(), b, trace);
            BigDecimal value = bound(a.setScale(x.scale(), policy(x.scale(), x.policy())));
            trace.add(new Step("ROUND", "DOMAIN_DECIMAL", List.of(a.toPlainString()), x.scale(), x.policy().name(), value.toPlainString()));
            return value;
        }
        throw new IllegalArgumentException("UNKNOWN_NODE");
    }

    private static String expression(Operator op) {
        return switch (Objects.requireNonNull(op)) {
            case ADD -> "left+right";
            case SUBTRACT -> "left-right";
            case MULTIPLY -> "left*right";
        };
    }
    private BigDecimal decimal(String raw) { return envelope.decimal(raw); }
    private BigDecimal bound(BigDecimal v) { return envelope.bound(v); }
    private static RoundingMode policy(int scale, RoundPolicy p) {
        require(scale >= 0 && scale <= MAX_SCALE && p != null, "EXPLICIT_ROUND_POLICY_REQUIRED");
        return RoundingMode.valueOf(p.name());
    }
    private static void require(boolean ok, String code) {
        if (!ok) throw new IllegalArgumentException(code);
    }
}
