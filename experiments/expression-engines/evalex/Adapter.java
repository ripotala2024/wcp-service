import com.ezylang.evalex.Expression;
import com.ezylang.evalex.config.ExpressionConfiguration;
import java.math.*;
import java.util.*;
public final class Adapter implements Probe.Engine {
  private final ExpressionConfiguration config=ExpressionConfiguration.builder().mathContext(new MathContext(34,RoundingMode.HALF_UP)).implicitMultiplicationAllowed(false).lenientMode(false).build();
  private final Map<String,Expression> cache=new HashMap<>();
  public Object eval(String formula,Map<String,Object> values)throws Exception {
    Expression expression=cache.computeIfAbsent(formula,s->new Expression(s,config));
    return expression.copy().withValues(values).evaluate().getNumberValue();
  }
}
