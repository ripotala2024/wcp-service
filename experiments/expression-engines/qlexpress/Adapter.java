import com.alibaba.qlexpress4.*;
import java.math.*;
import java.util.*;
public final class Adapter implements Probe.Engine {
  private final Express4Runner runner=new Express4Runner(InitOptions.DEFAULT_OPTIONS);
  private final QLOptions options=QLOptions.builder().precise(true).cache(true).build();
  public Adapter(){
    runner.addVarArgsFunction("ROUND",params->Probe.d(params[0]).setScale(Probe.d(params[1]).intValueExact(),RoundingMode.HALF_UP));
  }
  public Object eval(String formula,Map<String,Object> values)throws Exception {
    return runner.execute(formula,new HashMap<>(values),options).getResult();
  }
}
