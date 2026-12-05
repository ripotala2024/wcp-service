package wcp.expression;

import java.util.Map;
import wcp.expression.ControlledExpressionReference.Binding;
import wcp.expression.ControlledExpressionReference.DivisionPolicy;
import wcp.expression.ControlledExpressionReference.Plan;
import wcp.expression.ControlledExpressionReference.Role;

public final class ControlledExpressionReferenceTest {
    private static int count;
    private static void check(boolean b){if(!b)throw new AssertionError("controlled reference assertion "+count);count++;}
    private static void reject(Runnable r){try{r.run();throw new AssertionError("expected rejection "+count);}catch(IllegalArgumentException expected){count++;}}
    private static Binding binding(Role role,String value){return new Binding(role,value,"authored-fixture");}
    private static Plan plan(String expression,Map<String,Role> roles){return new Plan("TEST-RULE","TEST-BINDING-1",expression,roles);}
    public static void main(String[] args){
        var engine=new ControlledExpressionReference();
        var p=plan("(base+other)*rate",Map.of("base",Role.AMOUNT,"other",Role.AMOUNT,"rate",Role.RATE_RATIO));
        var inputs=Map.of("base",binding(Role.AMOUNT,"1000000"),"other",binding(Role.AMOUNT,"50000"),"rate",binding(Role.RATE_RATIO,"0.05"));
        var result=engine.evaluate(p,inputs);
        check(result.value().equals("52500"));check(!result.adoptionAllowed()&&!result.calculationAllowed()&&!result.issueAllowed());
        check(result.expressionSha256().matches("[0-9a-f]{64}")&&result.bindings().equals(inputs)&&result.bindingVersion().equals("TEST-BINDING-1"));
        check(engine.evaluate(plan("0.1+0.2",Map.of()),Map.of()).value().equals("0.3"));
        check(engine.evaluate(plan("1.0",Map.of()),Map.of()).value().equals("1"));
        check(engine.evaluate(plan("x",Map.of("x",Role.SCALAR)),Map.of("x",binding(Role.SCALAR,"-1.005"))).value().equals("-1.005"));
        check(engine.evaluate(plan("x+x*0.1",Map.of("x",Role.AMOUNT)),Map.of("x",binding(Role.AMOUNT,"100"))).value().equals("110"));
        check(engine.evaluate(plan("9007199254740993+0.01",Map.of()),Map.of()).value().equals("9007199254740993.01"));
        check(engine.evaluate(plan("0-1.005",Map.of()),Map.of()).value().equals("-1.005"));
        check(engine.evaluate(plan("(2+3)*4-1",Map.of()),Map.of()).value().equals("19"));
        check(ControlledExpressionReference.divide("1","8",DivisionPolicy.EXACT_ONLY,null).result().equals("0.125"));
        check(ControlledExpressionReference.divide("1","3",DivisionPolicy.SCALE_HALF_UP,6).result().equals("0.333333"));
        check(ControlledExpressionReference.divide("-1","8",DivisionPolicy.SCALE_HALF_UP,2).result().equals("-0.13"));
        check(ControlledExpressionReference.round("1.005",2).result().equals("1.01"));
        check(ControlledExpressionReference.round("-1.005",2).result().equals("-1.01"));
        check(ControlledExpressionReference.round("1",2).result().equals("1.00"));
        reject(()->ControlledExpressionReference.divide("1","3",DivisionPolicy.EXACT_ONLY,null));
        reject(()->ControlledExpressionReference.divide("1","0",DivisionPolicy.SCALE_HALF_UP,2));
        reject(()->ControlledExpressionReference.divide("1","3",DivisionPolicy.EXACT_ONLY,2));
        reject(()->ControlledExpressionReference.divide("1","3",DivisionPolicy.SCALE_HALF_UP,null));
        reject(()->ControlledExpressionReference.round("1",17));
        reject(()->engine.evaluate(p,Map.of("base",binding(Role.AMOUNT,"1"),"other",binding(Role.AMOUNT,"1"),"rate",binding(Role.AMOUNT,"0.05"))));
        reject(()->engine.evaluate(p,Map.of("base",binding(Role.AMOUNT,"1"),"other",binding(Role.AMOUNT,"1"))));
        reject(()->engine.evaluate(plan("base",Map.of("base",Role.AMOUNT,"unused",Role.SCALAR)),Map.of("base",binding(Role.AMOUNT,"1"),"unused",binding(Role.SCALAR,"0"))));
        reject(()->engine.evaluate(plan("x",Map.of("x",Role.AMOUNT)),Map.of("x",binding(Role.AMOUNT,"1e3"))));
        reject(()->engine.evaluate(plan("x",Map.of("x",Role.AMOUNT)),Map.of("x",new Binding(Role.AMOUNT,"1",""))));
        for(String raw:new String[]{"1/3","1;2","x=1","RANDOM()","ROUND(1,2)","1>0?1:0","obj.value","obj.getValue()","new X()","1/*x*/+2","1//2","1\n+2",
            "1 2","2(3)","(1)(2)","()","(1","1)","1+","-1","+1","1++2","01","1.","1e2","0xFF","[1]","'1'","\"1\"","1%2","1**2",
            "(".repeat(17)+"1"+")".repeat(17),"1+".repeat(65)+"1","1".repeat(513)})
            reject(()->engine.evaluate(plan(raw,Map.of()),Map.of()));
        // Source code text cannot escape by using a reserved-looking variable name:
        // all names are rewritten to bound internal numeric variables.
        check(engine.evaluate(plan("new+true",Map.of("new",Role.SCALAR,"true",Role.SCALAR)),Map.of("new",binding(Role.SCALAR,"1"),"true",binding(Role.SCALAR,"2"))).value().equals("3"));
        for(int n=0;n<10;n++)check(engine.evaluate(p,inputs).equals(result));
        System.out.println("PASS "+count+" controlled QLExpress reference assertions (not production sandbox, applicable industry rules or AC-14)");
    }
}
