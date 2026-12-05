package wcp.calculation;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Synthetic mechanism checks, not industry acceptance or production rules. */
public final class ExactDecimalTest {
    private static BigDecimal d(String s) { return new BigDecimal(s); }
    private static void equal(String expected, BigDecimal actual) {
        if (d(expected).compareTo(actual) != 0) {
            throw new AssertionError("expected " + expected + ", got " + actual);
        }
    }
    private static void rejects(Class<? extends RuntimeException> type, Runnable operation) {
        try { operation.run(); } catch (RuntimeException e) {
            if (type.isInstance(e)) return;
            throw e;
        }
        throw new AssertionError("expected " + type.getSimpleName());
    }
    public static void main(String[] args) {
        BigDecimal factor = ExactDecimal.quantityFactor(d("250"), d("100"));
        equal("2.5", factor);
        BigDecimal labor = ExactDecimal.resourceAmount(d("0.4"), factor, d("100"));
        BigDecimal material = ExactDecimal.resourceAmount(d("2"), factor, d("30"));
        BigDecimal machine = ExactDecimal.resourceAmount(d("0.2"), factor, d("200"));
        equal("100", labor);
        equal("150", material);
        equal("100", machine);
        BigDecimal subtotal = labor.add(material).add(machine);
        equal("350", subtotal);
        equal("385.00", subtotal.add(subtotal.multiply(d("0.10"))).setScale(2, RoundingMode.HALF_UP));
        equal("0", ExactDecimal.resourceAmount(d("0"), factor, d("30")));
        rejects(NullPointerException.class, () -> ExactDecimal.resourceAmount(null, factor, d("30")));
        rejects(IllegalArgumentException.class, () -> ExactDecimal.quantityFactor(d("1"), d("0")));
        rejects(ArithmeticException.class, () -> ExactDecimal.quantityFactor(d("1"), d("3")));
        System.out.println("PASS 10 synthetic decimal assertions (not AC-14)");
    }
}
