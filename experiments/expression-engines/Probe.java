import java.math.*;
import java.util.*;

public final class Probe {
  interface Engine { Object eval(String expression, Map<String,Object> values) throws Exception; }
  static BigDecimal d(Object o) { if(o instanceof BigDecimal b)return b; if(o instanceof Number n)return new BigDecimal(n.toString()); throw new IllegalArgumentException("Not a number: "+o); }
  static Map<String,Object> values(String... pairs) { Map<String,Object> m=new HashMap<>(); for(int i=0;i<pairs.length;i+=2)m.put(pairs[i],new BigDecimal(pairs[i+1])); return m; }
  static int passed=0, failed=0;
  static void check(Engine e, String id, String expression, Map<String,Object> inputs, String expected) {
    try { Object result=e.eval(expression,inputs); BigDecimal actual=d(result); boolean ok=actual.compareTo(new BigDecimal(expected))==0; if(ok)passed++;else failed++; System.out.printf("WCP-PROBE %s %s expected=%s actual=%s type=%s%n",id,ok?"PASS":"FAIL",expected,actual.toPlainString(),result.getClass().getSimpleName()); }
    catch(Exception ex){failed++;System.out.printf("WCP-PROBE %s FAIL exception=%s %s%n",id,ex.getClass().getSimpleName(),ex.getMessage());}
  }
  static void reject(Engine e,String id,String expression,Map<String,Object> inputs) {
    try{Object r=e.eval(expression,inputs);failed++;System.out.printf("WCP-PROBE %s FAIL unexpected=%s%n",id,r);}
    catch(Exception ex){passed++;System.out.printf("WCP-PROBE %s PASS rejected=%s%n",id,ex.getClass().getSimpleName());}
  }
  public static void main(String[] args)throws Exception {
    Engine e=new Adapter(); String engine=args[0];
    System.out.println("WCP-PROBE ENGINE "+engine+" JAVA "+System.getProperty("java.version"));
    // 17 non-empty coastal fee expressions, syntactic/arithmetic probes with fabricated bindings.
    check(e,"COAST-01","DeRg+DeCl+DeJx",values("DeRg","100","DeCl","200","DeJx","300"),"600");
    check(e,"COAST-02","Rg+Cl+Jx",values("Rg","120","Cl","230","Jx","350"),"700");
    check(e,"COAST-03","JjDezj*Qtzj",values("JjDezj","600","Qtzj","0.05"),"30");
    int n=4;for(String code:new String[]{"Aqwm","Lssg","Dyjye","Cldy","Sgfz","Sgjtc","Whgctc"})check(e,String.format("COAST-%02d",n++),"JjDezj*"+code,values("JjDezj","600",code,"0.02"),"12");
    check(e,"COAST-11","(JjDezj+Qtzj)*Qygl",values("JjDezj","600","Qtzj","30","Qygl","0.04"),"25.2");
    check(e,"COAST-12","JjDezj+Qtzj+Qygl",values("JjDezj","600","Qtzj","30","Qygl","25.2"),"655.2");
    check(e,"COAST-13","JjDezj*ShbxZfgjj",values("JjDezj","600","ShbxZfgjj","0.01"),"6");
    check(e,"COAST-14","ShbxZfgjj+Qtgf",values("ShbxZfgjj","6","Qtgf","4"),"10");
    Map<String,Object> fees=values("Dezj","700","Qtzj","30","Qygl","25.2","Lr","32.76","Gf","10","Sj","71.82","Zxsf","5","SheBeif","3");
    check(e,"COAST-15","Dezj+Qtzj+Qygl+Lr+Gf",fees,"797.96");
    check(e,"COAST-16","Dezj+Qtzj+Qygl+Lr+Gf",fees,"797.96");
    check(e,"COAST-17","Dezj+Qtzj+Qygl+Lr+Gf+Sj+Zxsf+SheBeif",fees,"877.78");
    // independent arithmetic and domain adapter probes, not standard-approval cases
    check(e,"DECIMAL-01","0.1+0.2",values(),"0.3");
    check(e,"DECIMAL-02","X+Y",values("X","9007199254740993","Y","0.01"),"9007199254740993.01");
    check(e,"ROUND-POS","ROUND(1.005,2)",values(),"1.01");
    check(e,"ROUND-NEG","ROUND(-1.005,2)",values(),"-1.01");
    check(e,"ROUND-ORDER","ROUND(0.005,2)+ROUND(0.005,2)",values(),"0.02");
    check(e,"ROUND-SUM","ROUND(0.005+0.005,2)",values(),"0.01");
    check(e,"BRANCH-LOW",engine.equals("evalex")?"IF(X>100,1.2,1.0)":"X>100?1.2:1.0",values("X","100"),"1.0");
    check(e,"BRANCH-HIGH",engine.equals("evalex")?"IF(X>100,1.2,1.0)":"X>100?1.2:1.0",values("X","100.01"),"1.2");
    check(e,"BRANCH-LAZY",engine.equals("evalex")?"IF(X==0,0,1/X)":"X==0?0:1/X",values("X","0"),"0");
    reject(e,"ERROR-MISSING","MISSING+1",values());
    reject(e,"ERROR-DIVZERO","1/0",values());
    reject(e,"ERROR-SYNTAX","1+(",values());
    // Basic WCP guard: narrow token allowlist example; not a production sandbox.
    for(String forbidden:new String[]{"X=1","RANDOM()","DT_NOW()","x.y","1;2"}) {
      boolean ok=!forbidden.matches("[0-9A-Z_+*/()?,:<>! .-]+") || forbidden.matches(".*(?:RANDOM|DT_NOW|[A-Za-z_]\\.[A-Za-z_]).*") || forbidden.matches(".*(?<![!<>=])=(?!=).*");
      if(ok)passed++;else failed++;
      System.out.println("WCP-PROBE GUARD "+(ok?"PASS":"FAIL")+" "+forbidden);
    }
    // Raw language capability observations, deliberately not safety certification.
    for(String raw:new String[]{"X=1","RANDOM()","1;2"})try{Object result=e.eval(raw,values("X","3"));System.out.println("WCP-OBS RAW "+raw+" accepted type="+(result==null?"null":result.getClass().getSimpleName()));}catch(Exception ex){System.out.println("WCP-OBS RAW "+raw+" rejected="+ex.getClass().getSimpleName());}
    Map<String,Object> input=values("JjDezj","600","Qtzj","30","Qygl","0.04");
    for(int i=0;i<2000;i++)e.eval("(JjDezj+Qtzj)*Qygl",input);
    long start=System.nanoTime(); BigDecimal checksum=BigDecimal.ZERO;
    for(int i=0;i<20000;i++)checksum=checksum.add(d(e.eval("(JjDezj+Qtzj)*Qygl",input)));
    System.out.printf("WCP-PROBE PERF 20000 elapsed_ms=%.3f checksum=%s%n",(System.nanoTime()-start)/1e6,checksum.toPlainString());
    System.out.println("WCP-PROBE TOTAL passed="+passed+" failed="+failed);
    if(failed>0)System.exit(1);
  }
}
