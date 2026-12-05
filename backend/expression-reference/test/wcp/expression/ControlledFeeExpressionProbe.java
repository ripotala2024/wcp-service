package wcp.expression;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;

import static wcp.expression.ControlledFeeExpression.*;
import static wcp.expression.TypedExpressionReference.*;

public final class ControlledFeeExpressionProbe {
    private static int count;
    private static final ControlledFeeExpression engine = new ControlledFeeExpression();
    private static final String BLOB = "1234567890abcdef1234567890abcdef12345678";
    private static String hash(String s) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }
    private static SourceRule source(String text) { return new SourceRule("SYNTHETIC.BUDGET", BLOB, "1", "FeeX", "1", hash(text)); }
    private static CompiledRule compile(String text, Map<String, Slot> slots) { return ControlledFeeExpression.compile(source(text), text, slots); }
    private static void ok(boolean b) {
        if (!b) throw new AssertionError("CHECK_" + (count + 1));
        count++;
    }
    private static void reject(Runnable r, String code) {
        try { r.run(); throw new AssertionError("UNEXPECTED_ACCEPT_" + code); }
        catch (IllegalArgumentException e) { ok(code.equals(e.getMessage())); }
    }
    private static Slot slot(String name, Role role) { return new Slot(name, role); }
    private static Binding binding(String decimal, Role role) { return new Binding(role, decimal); }
    private static void amount(String expected, Evaluation r) {
        ok(new BigDecimal(expected).compareTo(new BigDecimal(r.exactAmount())) == 0);
    }

    public static void main(String[] args) {
        Map<String, Slot> slots = Map.of(
            "Alpha", slot("basisA", Role.BASE_AMOUNT), "Beta", slot("priorB", Role.FEE_AMOUNT),
            "FeeX", slot("selectedRateX", Role.RATE_RATIO));
        Map<String, Binding> values = Map.of(
            "basisA", binding("100.125", Role.BASE_AMOUNT), "priorB", binding("2.5", Role.FEE_AMOUNT),
            "selectedRateX", binding("0.2", Role.RATE_RATIO));
        CompiledRule c = compile("Alpha+Beta*FeeX", slots);
        Evaluation r = engine.evaluate(c, c.planSha256(), values);
        amount("100.625", r);
        ok(r.steps().size() == 2);
        ok(r.steps().get(0).operation().equals("MULTIPLY"));
        ok(r.steps().get(1).operation().equals("ADD"));
        ok(r.steps().stream().allMatch(s -> s.executor().equals("QLEXPRESS_4_1_4") && s.scale() == null && s.rounding().equals("EXACT")));
        ok(!r.adoptionAllowed() && !r.calculationAllowed() && !r.issueAllowed());
        ok(r.source().equals(source("Alpha+Beta*FeeX")) && r.planSha256().equals(c.planSha256()));
        ok(engine.evaluate(c, c.planSha256(), values).equals(r));
        CompiledRule parens = compile("(Alpha+Beta)*FeeX", slots);
        amount("20.525", engine.evaluate(parens, parens.planSha256(), values));
        ok(!parens.planSha256().equals(c.planSha256()));
        CompiledRule reversed = compile("FeeX*(Alpha+Beta)", slots);
        amount("20.525", engine.evaluate(reversed, reversed.planSha256(), values));
        CompiledRule chained = compile("Alpha*FeeX*FeeX+Beta", slots);
        amount("6.505", engine.evaluate(chained, chained.planSha256(), values));
        CompiledRule space = compile(" Alpha + Beta * FeeX\t", slots);
        amount("100.625", engine.evaluate(space, space.planSha256(), values));
        ok(!space.planSha256().equals(c.planSha256())); // exact source bytes, no normalization
        LinkedHashMap<String, Slot> reordered = new LinkedHashMap<>();
        reordered.put("FeeX", slots.get("FeeX"));
        reordered.put("Beta", slots.get("Beta"));
        reordered.put("Alpha", slots.get("Alpha"));
        ok(compile("Alpha+Beta*FeeX", reordered).planSha256().equals(c.planSha256()));
        reordered.clear();
        ok(c.slots().size() == 3);
        try { c.slots().clear(); throw new AssertionError("MUTABLE_SLOTS"); }
        catch (UnsupportedOperationException e) { ok(true); }
        Map<String, Slot> changed = Map.of("Alpha", slot("basisA", Role.MARKET_AMOUNT),
            "Beta", slots.get("Beta"), "FeeX", slots.get("FeeX"));
        ok(!compile("Alpha+Beta*FeeX", changed).planSha256().equals(c.planSha256()));
        SourceRule newRow = new SourceRule(c.source().profile(), BLOB, "2", "FeeX", "1", c.source().expressionSha256());
        ok(!ControlledFeeExpression.compile(newRow, "Alpha+Beta*FeeX", slots).planSha256().equals(c.planSha256()));
        reject(() -> engine.evaluate(c, parens.planSha256(), values), "PLAN_FINGERPRINT_MISMATCH");
        reject(() -> engine.evaluate(c, c.planSha256(), Map.of("basisA", values.get("basisA"))), "BINDING_IDENTITY_MISMATCH");
        reject(() -> engine.evaluate(c, c.planSha256(), Map.of("basisA", binding("100", Role.MARKET_AMOUNT),
                "priorB", values.get("priorB"), "selectedRateX", values.get("selectedRateX"))), "BINDING_IDENTITY_MISMATCH");
        reject(() -> engine.evaluate(c, c.planSha256(), Map.of("basisA", values.get("basisA"),
                "priorB", values.get("priorB"), "unknown", values.get("selectedRateX"))), "BINDING_IDENTITY_MISMATCH");
        reject(() -> engine.evaluate(c, c.planSha256(), Map.of("basisA", values.get("basisA"),
                "priorB", values.get("priorB"), "selectedRateX", binding("NaN", Role.RATE_RATIO))), "DECIMAL_TEXT_REQUIRED");
        amount("100.125", engine.evaluate(c, c.planSha256(), Map.of("basisA", values.get("basisA"),
                "priorB", values.get("priorB"), "selectedRateX", binding("0", Role.RATE_RATIO))));
        reject(() -> ControlledFeeExpression.compile(source("Alpha+Beta*FeeX"), "Alpha+Beta+FeeX", slots), "SOURCE_EXPRESSION_MISMATCH");
        reject(() -> ControlledFeeExpression.compile(new SourceRule("P", BLOB, "1", "FeeX", "2", hash("Alpha")),
                "Alpha", Map.of("Alpha", slots.get("Alpha"))), "INVALID_SOURCE_IDENTITY");
        reject(() -> compile("Alpha+Beta*FeeX", Map.of("Alpha", slots.get("Alpha"), "Beta", slots.get("Beta"))), "MISSING_SYMBOL_DECLARATION");
        reject(() -> compile("Alpha+Beta", slots), "UNUSED_DECLARATION");
        reject(() -> compile("Alpha*Beta", Map.of("Alpha", slots.get("Alpha"), "Beta", slots.get("Beta"))), "MULTIPLY_REQUIRES_AMOUNT_AND_RATIO");
        reject(() -> compile("Alpha+FeeX", Map.of("Alpha", slots.get("Alpha"), "FeeX", slots.get("FeeX"))), "ADD_REQUIRES_AMOUNTS");
        reject(() -> compile("FeeX", Map.of("FeeX", slots.get("FeeX"))), "AMOUNT_RESULT_REQUIRED");
        reject(() -> compile("FeeX+Alpha", Map.of("Alpha", slots.get("Alpha"), "FeeX", slot("thisFee", Role.FEE_AMOUNT))), "SELF_AMOUNT_REFERENCE");
        reject(() -> compile("Alpha*Beta", Map.of("Alpha", slots.get("Alpha"), "Beta", slot("basisA", Role.RATE_RATIO))), "AMBIGUOUS_SLOT_ALIAS");
        reject(() -> compile("Alpha", Map.of("Alpha", slot("qty", Role.QUANTITY))), "UNSUPPORTED_SLOT_ROLE");
        reject(() -> compile("Alpha", Map.of("Alpha", slot("obj.x", Role.BASE_AMOUNT))), "INVALID_DECLARATION");
        Map<String, Slot> a = Map.of("Alpha", slots.get("Alpha"));
        for (String text : new String[]{"Alpha()", "Alpha.value", "Alpha=Alpha", "Alpha;Alpha",
                "Alpha-Alpha", "Alpha/Alpha", "+Alpha", "Alpha*0.2", "Alpha\n", "Alpha/**/", "(Alpha", "Alpha)", "Alpha**Alpha"}) {
            reject(() -> compile(text, a), "UNSUPPORTED_EXPRESSION_SYNTAX");
        }
        reject(() -> compile("(".repeat(25) + "Alpha" + ")".repeat(25), a), "EXPRESSION_GROUP_BUDGET");
        reject(() -> compile("Alpha+".repeat(24) + "Alpha", a), "EXPRESSION_AST_BUDGET");
        reject(() -> compile(" ".repeat(1025) + "Alpha", a), "EXPRESSION_TEXT_BUDGET");
        System.out.println("WCP-CONTROLLED-FEE-EXPRESSION PASS " + count + " assertions (synthetic binding only; no real-rule approval or host integration)");
    }
}
