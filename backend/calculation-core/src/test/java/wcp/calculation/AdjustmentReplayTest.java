package wcp.calculation;

import java.util.ArrayList;
import java.util.List;
import wcp.calculation.AdjustmentReplay.Coefficients;
import wcp.calculation.AdjustmentReplay.Condition;
import wcp.calculation.AdjustmentReplay.Operator;
import wcp.calculation.AdjustmentReplay.Resource;
import wcp.calculation.AdjustmentReplay.Role;

/** Fixed reference arithmetic from the approved baseline's source notes, not industry acceptance. */
public final class AdjustmentReplayTest {
    private static int count;
    private static void check(boolean ok){if(!ok)throw new AssertionError("adjustment reference assertion "+count);count++;}
    private static Resource resource(String id,Role role,String amount){return new Resource(id,role,amount,"62.47");}
    private static Condition action(String id,int sequence,int sort,Operator op,String value){
        return new Condition(id,"reference-"+id,sequence,sort,"labor",op,value);
    }
    private static Coefficients xs(String q,String labor,String material,String machine){
        return new Coefficients("xs","reference-xs",q,labor,material,machine);
    }
    private static final List<Resource> ONE=List.of(resource("labor",Role.LABOR,"10"));
    private static AdjustmentReplay.Result replay(Condition... conditions){return AdjustmentReplay.replay(ONE,List.of(conditions),null);}
    private static String amount(AdjustmentReplay.Result r){return r.resources().get(0).effectiveConsumption();}
    private static void reject(Runnable fn){
        try{fn.run();throw new AssertionError("expected rejection "+count);}
        catch(IllegalArgumentException|ArithmeticException expected){count++;}
    }
    public static void main(String[] args){
        // Reference A02/A03/A04 and R03 ordinary existing-resource arithmetic.
        check(amount(replay(action("a",1,0,Operator.MULTIPLY,"0.864"))).equals("8.64"));
        var first=action("a",1,0,Operator.MULTIPLY,"1.1");
        var second=action("b",2,0,Operator.MULTIPLY,"1.1");
        var both=replay(first,second);
        check(amount(both).equals("12.1"));
        check(both.equals(replay(second,first)));
        check(both.equals(replay(first,second)));
        check(amount(replay(action("a",1,0,Operator.ADD_FROM_ORIGINAL_MULTIPLIER,"1.1"),
                            action("b",2,0,Operator.ADD_FROM_ORIGINAL_MULTIPLIER,"1.1"))).equals("12"));
        check(amount(replay(action("a",1,0,Operator.ADD_FROM_ORIGINAL_MULTIPLIER,"0.9"))).equals("11"));
        check(amount(replay(action("a",1,0,Operator.ADD,"2"),action("b",2,0,Operator.MULTIPLY,"1.5"))).equals("18"));
        check(amount(replay(action("a",1,0,Operator.MULTIPLY,"1.5"),action("b",2,0,Operator.ADD,"2"))).equals("17"));
        // Explicit positive source sortNo precedes the unsorted selection.
        var sorted=replay(action("a",1,0,Operator.ADD,"2"),action("b",2,3,Operator.MULTIPLY,"1.5"));
        check(amount(sorted).equals("17"));check(sorted.steps().get(0).selectionId().equals("b"));
        check(amount(replay(action("a",1,8,Operator.ADD,"2"),action("b",2,3,Operator.MULTIPLY,"1.5"))).equals("17"));
        check(amount(replay(action("a",1,3,Operator.ADD,"2"),action("b",2,3,Operator.MULTIPLY,"1.5"))).equals("18"));
        check(amount(replay(action("a",1,0,Operator.SUBTRACT,"12"))).equals("-2"));
        check(amount(replay(action("a",1,0,Operator.DIVIDE,"4"))).equals("2.5"));
        check(amount(replay(action("a",1,0,Operator.ASSIGN_LITERAL,"3"))).equals("3"));
        check(amount(replay(action("a",1,0,Operator.ASSIGN_EVALUATED,"0"))).equals("0"));
        // Do not conflate a literal-delete source operation with an evaluated zero.
        reject(()->replay(action("a",1,0,Operator.ASSIGN_LITERAL,"0")));
        reject(()->replay(action("a",1,0,Operator.DIVIDE,"0")));
        reject(()->replay(action("a",1,0,Operator.DIVIDE,"3")));
        // Replace the complete effective selection, never reapply on the prior A.
        check(amount(replay(action("a",1,0,Operator.MULTIPLY,"1.2"),second)).equals("13.2"));
        check(amount(replay(second)).equals("11"));
        check(amount(replay()).equals("10"));
        check(ONE.get(0).baselineConsumption().equals("10"));
        check(both.steps().get(1).before().equals("11"));
        check(both.steps().get(1).after().equals("12.1"));
        // R05 / A08–A10: role-specific XS after ordinary condition; no price
        // changes or special percentage/base-row multiplication.
        var rows=List.of(resource("labor",Role.LABOR,"10"),
            resource("material",Role.MATERIAL,"1.05"),resource("machine",Role.MACHINE,"3.71"),
            resource("base",Role.BASE_SUBTOTAL,"1"),resource("other-material",Role.PERCENT_MATERIAL,"0.37"),
            resource("other-machine",Role.PERCENT_MACHINE,"5.56"));
        var result=AdjustmentReplay.replay(rows,List.of(action("a",1,0,Operator.MULTIPLY,"1.2")),xs("1.1","1.2","2","15"));
        check(result.resources().stream().map(AdjustmentReplay.ResourceState::effectiveConsumption).toList().equals(
            List.of("15.84","2.31","61.215","1","0.37","5.56")));
        check(result.steps().stream().map(AdjustmentReplay.Step::stage).toList().equals(List.of(1,4,4,4)));
        check(result.resources().stream().map(AdjustmentReplay.ResourceState::baseline).toList().equals(rows));
        var noCondition=AdjustmentReplay.replay(rows,List.of(),xs("1","1.2","2","15"));
        check(noCondition.resources().stream().map(AdjustmentReplay.ResourceState::effectiveConsumption).toList().equals(
            List.of("12","2.1","55.65","1","0.37","5.56")));
        check(amount(AdjustmentReplay.replay(ONE,List.of(),xs("1.1","1.2","1","1"))).equals("13.2"));
        check(amount(AdjustmentReplay.replay(ONE,List.of(action("a",1,0,Operator.MULTIPLY,"1.2")),xs("1","2","1","1"))).equals("24"));
        check(amount(AdjustmentReplay.replay(ONE,List.of(),xs("1","2","1","1"))).equals("20"));
        check(amount(AdjustmentReplay.replay(ONE,List.of(),xs("1","0","1","1"))).equals("0"));
        // Independent item instance baseline and selections, no shared mutable state.
        var another=List.of(resource("labor",Role.LABOR,"30"));
        check(amount(AdjustmentReplay.replay(another,List.of(first),null)).equals("33"));
        check(amount(replay(first)).equals("11"));
        // Fail closed for malformed/unsupported/ambiguous input; no partial output.
        reject(()->replay(first,first));
        reject(()->replay(first,action("b",1,0,Operator.ADD,"2")));
        reject(()->replay(new Condition("b","reference-a",2,0,"labor",Operator.ADD,"2"),first));
        reject(()->replay(new Condition("a","ref",1,0,"missing",Operator.ADD,"2")));
        reject(()->AdjustmentReplay.replay(rows,List.of(new Condition("a","ref",1,0,"base",Operator.MULTIPLY,"2")),null));
        reject(()->AdjustmentReplay.replay(rows,List.of(new Condition("a","ref",1,0,"other-material",Operator.MULTIPLY,"2")),null));
        reject(()->replay(action("a",1,0,Operator.ADD,"1e2")));
        reject(()->replay(action("a",1,0,Operator.ADD,null)));
        reject(()->AdjustmentReplay.replay(ONE,List.of(),xs("1",null,"1","1")));
        reject(()->AdjustmentReplay.replay(ONE,List.of(),xs("1","-1","1","1")));
        reject(()->AdjustmentReplay.replay(List.of(ONE.get(0),ONE.get(0)),List.of(),null));
        reject(()->AdjustmentReplay.replay(List.of(resource("labor",Role.LABOR,"-1")),List.of(),null));
        reject(()->AdjustmentReplay.replay(ONE,List.of(first),new Coefficients("a","ref","1","1","1","1")));
        var oversized=new ArrayList<Condition>();
        for(int i=0;i<AdjustmentReplay.MAX_CONDITIONS+1;i++)oversized.add(action("a"+i,i+1,0,Operator.ADD,"1"));
        reject(()->AdjustmentReplay.replay(ONE,oversized,null));
        var huge=new ArrayList<Condition>();
        for(int i=0;i<12;i++)huge.add(action("a"+i,i+1,0,Operator.MULTIPLY,"9999999999999999"));
        reject(()->AdjustmentReplay.replay(ONE,huge,null));
        check(amount(replay(first)).equals("11"));
        System.out.println("PASS "+count+" adjustment reference replay assertions (not industry rule activation or AC-14)");
    }
}
