package wcp.expression;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import static wcp.expression.TypedExpressionReference.*;

/**
 * Narrow legacy amount-expression compiler. The source text is parsed locally;
 * only the closed, typed AST reaches the isolated execution adapter.
 *
 * Supported syntax is deliberately limited to ASCII identifiers, addition,
 * multiplication and parentheses. Base type is an identity field, NOT an
 * implementation of legacy BaseNumType dispatch. No role is inferred from a
 * fee code. No rounding, percentage conversion or adoption is implicit.
 */
public final class ControlledFeeExpression {
    public static final String COMPILER = "WCP-FEE-EXPRESSION-1";
    private static final int MAX_TEXT = 1024;
    private static final int MAX_DEPTH = 24;
    private static final int MAX_SYMBOLS = 64;
    private static final Set<String> BASE_TYPES = Set.of("0", "1", "6", "7", "8", "9");

    public record SourceRule(String profile, String sourceBlobSha1, String sourceId,
                             String feeCode, String baseType, String expressionSha256) {}
    public record Slot(String valueId, Role role) {}
    private enum Dimension { AMOUNT, RATIO }
    private record Typed(Node node, Dimension dimension, int depth) {}

    public static final class CompiledRule {
        private final SourceRule source;
        private final Map<String, Slot> slots;
        private final String planSha256;
        private final Node ast;
        // Exact reviewed source text is needed for bounded, local snapshot
        // re-compilation; it is not sent directly to QLExpress or logged.
        private final String originalExpression;

        private CompiledRule(SourceRule source, Map<String, Slot> slots, String planSha256, Node ast,
                             String originalExpression) {
            this.source = source;
            this.slots = Map.copyOf(slots);
            this.planSha256 = planSha256;
            this.ast = ast;
            this.originalExpression = originalExpression;
        }
        public SourceRule source() { return source; }
        public Map<String, Slot> slots() { return slots; }
        public String planSha256() { return planSha256; }
        String originalExpression() { return originalExpression; }
    }

    public record Evaluation(SourceRule source, String planSha256, String exactAmount,
                             List<Step> steps, boolean adoptionAllowed,
                             boolean calculationAllowed, boolean issueAllowed) {}
    private final TypedExpressionReference engine;
    public ControlledFeeExpression() { this(NumericEnvelope.DEFAULT); }
    ControlledFeeExpression(NumericEnvelope envelope) { engine=new TypedExpressionReference(envelope); }

    public static CompiledRule compile(SourceRule source, String rawExpression, Map<String, Slot> declarations) {
        validateSource(source);
        require(rawExpression != null && !rawExpression.isEmpty() && rawExpression.length() <= MAX_TEXT,
                "EXPRESSION_TEXT_BUDGET");
        require(sha256(rawExpression).equals(source.expressionSha256()), "SOURCE_EXPRESSION_MISMATCH");
        require(declarations != null && !declarations.isEmpty() && declarations.size() <= MAX_SYMBOLS,
                "DECLARATION_BUDGET");
        Map<String, Slot> slots = new TreeMap<>();
        Set<String> valueIds = new HashSet<>();
        for (Map.Entry<String, Slot> e : declarations.entrySet()) {
            Slot slot = e.getValue();
            require(symbol(e.getKey()) && slot != null && symbol(slot.valueId()) && slot.role() != null,
                    "INVALID_DECLARATION");
            require(dimension(slot.role()) != null, "UNSUPPORTED_SLOT_ROLE");
            require(valueIds.add(slot.valueId()), "AMBIGUOUS_SLOT_ALIAS");
            if (e.getKey().equals(source.feeCode())) {
                // A narrow nonrecursive reference policy. The same fee code
                // may be an explicitly supplied rate slot; never read its own
                // not-yet-computed fee as an amount.
                require(slot.role() == Role.RATE_RATIO, "SELF_AMOUNT_REFERENCE");
            }
            slots.put(e.getKey(), slot);
        }
        Parser parser = new Parser(rawExpression, slots);
        Typed typed = parser.sum(1);
        parser.space();
        require(parser.pos == rawExpression.length(), "UNSUPPORTED_EXPRESSION_SYNTAX");
        require(parser.used.equals(slots.keySet()), "UNUSED_DECLARATION");
        require(typed.dimension() == Dimension.AMOUNT, "AMOUNT_RESULT_REQUIRED");

        StringBuilder canonical = new StringBuilder(COMPILER).append("\nQLEXPRESS_4_1_4\n");
        canonical.append(source.profile()).append('\n').append(source.sourceBlobSha1()).append('\n')
                .append(source.sourceId()).append('\n').append(source.feeCode()).append('\n')
                .append(source.baseType()).append('\n').append(source.expressionSha256()).append('\n');
        slots.forEach((key, slot) -> canonical.append(key).append('=').append(slot.valueId())
                .append(':').append(slot.role().name()).append('\n'));
        return new CompiledRule(source, slots, sha256(canonical.toString()), typed.node(), rawExpression);
    }

    public Evaluation evaluate(CompiledRule compiled, String expectedPlanSha256, Map<String, Binding> values) {
        require(compiled != null && compiled.planSha256().equals(expectedPlanSha256), "PLAN_FINGERPRINT_MISMATCH");
        require(values != null && values.size() == compiled.slots().size(), "BINDING_IDENTITY_MISMATCH");
        // Check all exact IDs and roles before passing any value to the engine.
        for (Slot slot : compiled.slots().values()) {
            Binding value = values.get(slot.valueId());
            require(value != null && value.role() == slot.role(), "BINDING_IDENTITY_MISMATCH");
        }
        Result result = engine.evaluate(compiled.ast, values);
        return new Evaluation(compiled.source(), compiled.planSha256(), result.value(), result.steps(),
                false, false, false);
    }

    private static final class Parser {
        private final String raw;
        private final Map<String, Slot> slots;
        private final Set<String> used = new HashSet<>();
        private int pos, nodes;

        private Parser(String raw, Map<String, Slot> slots) {
            this.raw = raw;
            this.slots = slots;
        }

        private Typed sum(int groups) {
            Typed left = product(groups);
            while (take('+')) {
                Typed right = product(groups);
                require(left.dimension() == Dimension.AMOUNT && right.dimension() == Dimension.AMOUNT,
                        "ADD_REQUIRES_AMOUNTS");
                left = combine(Operator.ADD, left, right, Dimension.AMOUNT);
            }
            return left;
        }

        private Typed product(int groups) {
            Typed left = primary(groups);
            while (take('*')) {
                Typed right = primary(groups);
                require(left.dimension() != right.dimension(), "MULTIPLY_REQUIRES_AMOUNT_AND_RATIO");
                left = combine(Operator.MULTIPLY, left, right, Dimension.AMOUNT);
            }
            return left;
        }

        private Typed primary(int groups) {
            require(groups <= MAX_DEPTH, "EXPRESSION_GROUP_BUDGET");
            if (take('(')) {
                Typed inside = sum(groups + 1);
                require(take(')'), "UNSUPPORTED_EXPRESSION_SYNTAX");
                return inside;
            }
            space();
            require(pos < raw.length() && letter(raw.charAt(pos)), "UNSUPPORTED_EXPRESSION_SYNTAX");
            int start = pos++;
            while (pos < raw.length() && symbolChar(raw.charAt(pos))) pos++;
            String token = raw.substring(start, pos);
            require(symbol(token), "UNSUPPORTED_EXPRESSION_SYNTAX");
            Slot slot = slots.get(token);
            require(slot != null, "MISSING_SYMBOL_DECLARATION");
            used.add(token);
            return node(new Ref(slot.valueId(), slot.role()), dimension(slot.role()), 1);
        }

        private Typed combine(Operator op, Typed left, Typed right, Dimension dim) {
            return node(new Binary(op, left.node(), right.node()), dim, Math.max(left.depth(), right.depth()) + 1);
        }

        private Typed node(Node node, Dimension dim, int depth) {
            require(++nodes <= MAX_NODES && depth <= MAX_DEPTH, "EXPRESSION_AST_BUDGET");
            return new Typed(node, dim, depth);
        }

        private void space() {
            while (pos < raw.length() && (raw.charAt(pos) == ' ' || raw.charAt(pos) == '\t')) pos++;
        }
        private boolean take(char c) {
            space();
            if (pos < raw.length() && raw.charAt(pos) == c) {
                pos++;
                return true;
            }
            return false;
        }
    }

    private static void validateSource(SourceRule s) {
        require(s != null && s.profile() != null && s.profile().matches("[A-Za-z0-9][A-Za-z0-9_.-]{0,95}")
                && s.sourceBlobSha1() != null && s.sourceBlobSha1().matches("[0-9a-f]{40}")
                && s.sourceId() != null && s.sourceId().matches("[0-9]{1,18}")
                && symbol(s.feeCode()) && s.baseType() != null && BASE_TYPES.contains(s.baseType())
                && s.expressionSha256() != null && s.expressionSha256().matches("[0-9a-f]{64}"),
                "INVALID_SOURCE_IDENTITY");
    }

    private static Dimension dimension(Role role) {
        return switch (role) {
            case BASE_AMOUNT, MARKET_AMOUNT, FEE_AMOUNT -> Dimension.AMOUNT;
            case RATE_RATIO -> Dimension.RATIO;
            default -> null;
        };
    }
    private static boolean letter(char c) { return c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z'; }
    private static boolean symbolChar(char c) { return letter(c) || c >= '0' && c <= '9' || c == '_'; }
    private static boolean symbol(String s) { return s != null && s.matches("[A-Za-z][A-Za-z0-9_]{0,63}"); }

    private static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
    private static void require(boolean ok, String code) {
        if (!ok) throw new IllegalArgumentException(code);
    }
}
