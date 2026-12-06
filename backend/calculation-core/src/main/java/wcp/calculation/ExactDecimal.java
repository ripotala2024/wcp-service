package wcp.calculation;

import java.math.BigDecimal;
import java.util.Objects;

/** Exact arithmetic primitives only; no industry precision or rounding policy. */
public final class ExactDecimal {
    private ExactDecimal() { }

    public static BigDecimal quantityFactor(BigDecimal quantity, BigDecimal basis) {
        Objects.requireNonNull(quantity, "quantity");
        Objects.requireNonNull(basis, "basis");
        if (basis.signum() <= 0) {
            throw new IllegalArgumentException("basis must be positive");
        }
        // Non-terminating division must fail until an explicit precision policy is supplied.
        return quantity.divide(basis);
    }

    public static BigDecimal resourceAmount(BigDecimal consumption, BigDecimal factor, BigDecimal price) {
        return Objects.requireNonNull(consumption, "consumption")
                .multiply(Objects.requireNonNull(factor, "factor"))
                .multiply(Objects.requireNonNull(price, "price"));
    }
}
