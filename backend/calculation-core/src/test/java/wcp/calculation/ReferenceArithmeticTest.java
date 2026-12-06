package wcp.calculation;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Arithmetic of the already documented reference-only example, not a standard pack or industry release. */
public final class ReferenceArithmeticTest {
    private static int count;
    private static BigDecimal d(String value) { return new BigDecimal(value); }
    private static void equal(String expected,BigDecimal actual) {
        if(d(expected).compareTo(actual)!=0) throw new AssertionError("reference assertion "+count);
        count++;
    }
    public static void main(String[] args) {
        BigDecimal labor=ExactDecimal.resourceAmount(d("0.24"),BigDecimal.ONE,d("62.47"));
        BigDecimal machine=ExactDecimal.resourceAmount(d("0.08"),BigDecimal.ONE,d("560.88"));
        equal("14.9928",labor);
        equal("44.8704",machine);
        equal("59.8632",labor.add(machine));
        equal("59.86",labor.add(machine).setScale(2,RoundingMode.HALF_UP));
        BigDecimal factor=ExactDecimal.quantityFactor(d("250"),d("100"));
        equal("2.5",factor);
        BigDecimal a=ExactDecimal.resourceAmount(d("0.24"),factor,d("62.47"));
        BigDecimal b=ExactDecimal.resourceAmount(d("0.08"),factor,d("560.88"));
        equal("37.482",a);
        equal("112.176",b);
        equal("149.658",a.add(b));
        equal("149.66",a.add(b).setScale(2,RoundingMode.HALF_UP));
        // The displayed standard base subtotal is not an additional resource and
        // cannot be used as the unrounded amount. This is not a parser/mapping test.
        equal("149.65",d("59.86").multiply(factor).setScale(2,RoundingMode.HALF_UP));
        System.out.println("PASS "+count+" reference-only arithmetic assertions (not AC-14 or industry rounding approval)");
    }
}
