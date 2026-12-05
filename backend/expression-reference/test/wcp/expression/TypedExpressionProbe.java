package wcp.expression;
import java.math.BigDecimal;
import java.util.Map;
import static wcp.expression.TypedExpressionReference.*;

public final class TypedExpressionProbe {
    private static int count;
    private static final TypedExpressionReference engine = new TypedExpressionReference();
    private static Node n(String s) { return new Literal(s); }
    private static Node op(Operator op, Node l, Node r) { return new Binary(op, l, r); }
    private static void ok(boolean b) {
        if (!b) throw new AssertionError("CHECK_" + (count + 1));
        count++;
    }
    private static Result eval(Node n) { return engine.evaluate(n, Map.of()); }
    private static void eq(String value, Node node) {
        ok(new BigDecimal(value).compareTo(new BigDecimal(eval(node).value())) == 0);
    }
    private static void reject(Runnable action, String code) {
        try { action.run(); throw new AssertionError("UNEXPECTED_ACCEPT_" + code); }
        catch (IllegalArgumentException e) { ok(code.equals(e.getMessage())); }
    }
    public static void main(String[] args) {
        eq("0.3", op(Operator.ADD, n("0.1"), n("0.2")));
        eq("9007199254740993.01", op(Operator.ADD, n("9007199254740993"), n("0.01")));
        eq("-2.5", op(Operator.SUBTRACT, n("0.5"), n("3")));
        eq("0.000000000000000000000000000000000000000000000001",
            op(Operator.MULTIPLY, n("0.000000000000000000000001"), n("0.000000000000000000000001")));
        eq("0.125", new DivideExact(n("1"), n("8")));
        eq("0.33333333333333333333", new DivideAtScale(n("1"), n("3"), 20, RoundPolicy.HALF_UP));
        eq("-1.01", new Round(n("-1.005"), 2, RoundPolicy.HALF_UP));
        eq("1.00", new Round(n("1.005"), 2, RoundPolicy.HALF_EVEN));
        eq("0.02", op(Operator.ADD, new Round(n("0.005"), 2, RoundPolicy.HALF_UP),
            new Round(n("0.005"), 2, RoundPolicy.HALF_UP)));
        eq("0.01", new Round(op(Operator.ADD, n("0.005"), n("0.005")), 2, RoundPolicy.HALF_UP));
        Node fee = new Round(op(Operator.MULTIPLY,
            op(Operator.ADD, new Ref("base", Role.BASE_AMOUNT), new Ref("other", Role.FEE_AMOUNT)),
            new Ref("rate", Role.RATE_RATIO)), 2, RoundPolicy.HALF_UP);
        Map<String, Binding> bindings = Map.of("base", new Binding(Role.BASE_AMOUNT, "1000000"),
            "other", new Binding(Role.FEE_AMOUNT, "50000"), "rate", new Binding(Role.RATE_RATIO, "0.05"));
        Result r = engine.evaluate(fee, bindings);
        ok(r.value().equals("52500.00"));
        ok(!r.adoptionAllowed() && !r.calculationAllowed() && !r.issueAllowed());
        ok(r.steps().size() == 3);
        ok(r.steps().get(0).executor().equals("QLEXPRESS_4_1_4"));
        ok(r.steps().get(1).executor().equals("QLEXPRESS_4_1_4"));
        ok(r.steps().get(2).executor().equals("DOMAIN_DECIMAL") && r.steps().get(2).scale() == 2);
        ok(r.steps().get(2).rounding().equals("HALF_UP"));
        ok(engine.evaluate(fee, bindings).equals(r));
        reject(() -> eval(new DivideExact(n("1"), n("3"))), "NON_TERMINATING_EXACT_DIVISION");
        reject(() -> eval(new DivideExact(n("1"), n("0"))), "DIVIDE_BY_ZERO");
        reject(() -> eval(new DivideAtScale(n("1"), n("0"), 2, RoundPolicy.DOWN)), "DIVIDE_BY_ZERO");
        reject(() -> eval(new Round(n("1"), -1, RoundPolicy.HALF_UP)), "EXPLICIT_ROUND_POLICY_REQUIRED");
        reject(() -> eval(new Round(n("1"), 49, RoundPolicy.HALF_UP)), "EXPLICIT_ROUND_POLICY_REQUIRED");
        reject(() -> eval(new DivideAtScale(n("1"), n("3"), 2, null)), "EXPLICIT_ROUND_POLICY_REQUIRED");
        reject(() -> eval(n("1e3")), "DECIMAL_TEXT_REQUIRED");
        reject(() -> eval(n("NaN")), "DECIMAL_TEXT_REQUIRED");
        reject(() -> eval(n("1;2")), "DECIMAL_TEXT_REQUIRED");
        reject(() -> eval(n("RANDOM()")), "DECIMAL_TEXT_REQUIRED");
        reject(() -> eval(n("x=1")), "DECIMAL_TEXT_REQUIRED");
        reject(() -> eval(new Ref("obj.value", Role.SCALAR)), "REFERENCE_ID");
        reject(() -> eval(new Ref("missing", Role.BASE_AMOUNT)), "MISSING_OR_WRONG_ROLE");
        reject(() -> engine.evaluate(new Ref("x", Role.BASE_AMOUNT), Map.of("x", new Binding(Role.RATE_RATIO, "1"))), "MISSING_OR_WRONG_ROLE");
        reject(() -> engine.evaluate(n("1"), Map.of("x", new Binding(Role.SCALAR, "1"))), "EXTRA_BINDING");
        reject(() -> eval(op(Operator.MULTIPLY, n("9999999999999999999999999999999999999999"), n("9999999999999999999999999999999999999999"))), "DECIMAL_RESULT_BUDGET");
        Node deep = n("1");
        for (int i=0;i<30;i++) deep = new Round(deep, 2, RoundPolicy.HALF_UP);
        final Node overdepth = deep;
        reject(() -> eval(overdepth), "EXPRESSION_BUDGET");
        Node wide = n("1");
        for(int i=0;i<8;i++) wide = op(Operator.ADD, wide, wide);
        final Node overcount = wide;
        reject(() -> eval(overcount), "EXPRESSION_BUDGET");
        System.out.println("WCP-QLEXPRESS-TYPED-REFERENCE PASS " + count + " assertions (not industry approval, raw-language sandbox, or host integration)");
    }
}
