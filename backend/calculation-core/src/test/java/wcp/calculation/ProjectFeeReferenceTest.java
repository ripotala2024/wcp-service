package wcp.calculation;

import java.util.ArrayList;
import java.util.List;
import wcp.calculation.ProjectFeeReference.Input;
import wcp.calculation.ProjectFeeReference.FeeNode;
import wcp.calculation.ProjectFeeReference.SelectedSection;

/** Independent controlled project reference example; not a real project golden sample. */
public final class ProjectFeeReferenceTest {
    private static int count;
    private static void check(boolean ok){if(!ok)throw new AssertionError("project reference assertion "+count);count++;}
    private static void reject(Runnable r){try{r.run();throw new AssertionError("expected rejection "+count);}catch(IllegalArgumentException expected){count++;}}
    private static FeeNode leaf(String id,String amount,String rate){return new FeeNode(id,amount,rate,List.of());}
    private static final List<SelectedSection> SECTIONS=List.of(new SelectedSection("one","run-one","192923.90"),new SelectedSection("two","run-two","100000.00"));
    private static final List<FeeNode> B=List.of(leaf("b1","10000.00",null),leaf("b2","6000.00",null),leaf("b3","4000.00",null));
    private static Input input(List<SelectedSection> sections,List<FeeNode> b,String manual,String reserve){
        return new Input(sections,b,manual,reserve,"2000.00","3000.00","10000.00");
    }
    private static ProjectFeeReference.Result calc(List<FeeNode> b,String manual,String reserve){
        return ProjectFeeReference.calculate(input(SECTIONS,b,manual,reserve));
    }
    public static void main(String[] args){
        var base=calc(B,null,"0.03");
        check(base.mode().equals("REFERENCE_ONLY")&&!base.issueAllowed());
        check(base.selectedA().display().equals("292923.90"));
        check(base.b().display().equals("20000.00"));
        check(base.reserve().exact().equals("9387.717"));
        check(base.reserve().display().equals("9387.72"));
        check(base.c().display().equals("11387.72"));
        check(base.n().display().equals("3000.00")&&base.i().display().equals("10000.00"));
        check(base.referenceTotal().exact().equals("337311.617"));
        check(base.referenceTotal().display().equals("337311.62"));
        var increased=ProjectFeeReference.calculate(input(List.of(SECTIONS.get(0),new SelectedSection("two","run-new","110000.00")),B,null,"0.03"));
        check(increased.referenceTotal().display().equals("347611.62"));
        check(increased.reserve().display().equals("9687.72"));
        check(increased.b().equals(base.b())&&increased.n().equals(base.n())&&increased.i().equals(base.i()));
        var excluded=ProjectFeeReference.calculate(input(List.of(SECTIONS.get(0)),B,null,"0.03"));
        check(excluded.selectedA().display().equals("192923.90"));
        check(excluded.reserve().display().equals("6387.72"));
        check(excluded.referenceTotal().display().equals("234311.62"));
        // Manual input (including legal zero) takes precedence; clear to restore formula.
        var manual=calc(B,"0","0.03");
        check(manual.reserveMode().equals("MANUAL")&&manual.reserve().display().equals("0.00"));
        check(calc(B,null,"0.03").equals(base));
        var manualLeaf=calc(List.of(leaf("manual","0","0.01")),null,"0.03");
        check(manualLeaf.b().display().equals("0.00")&&manualLeaf.bLines().get(0).mode().equals("MANUAL"));
        var formulaLeaf=calc(List.of(leaf("manual",null,"0.01")),null,"0.03");
        check(formulaLeaf.b().exact().equals("2929.239"));
        check(formulaLeaf.bLines().get(0).basis().equals("292923.9"));
        check(formulaLeaf.bLines().get(0).rate().equals("0.01"));
        // Parent sum excludes retained parent manual/formula inputs.
        var parent=new FeeNode("parent","90000","0.02",B);
        var tree=calc(List.of(parent),null,"0.03");
        check(tree.b().equals(base.b())&&tree.referenceTotal().equals(base.referenceTotal()));
        check(tree.bLines().size()==4&&tree.bLines().get(3).mode().equals("CHILD_SUM"));
        var restored=calc(List.of(new FeeNode("parent","90000","0.02",List.of())),null,"0.03");
        check(restored.b().display().equals("90000.00"));
        check(parent.manualAmount().equals("90000"));
        // Missing input is distinct from explicit 0, no implicit scope or rate.
        reject(()->calc(List.of(leaf("missing",null,null)),null,"0.03"));
        reject(()->calc(B,null,null));
        reject(()->calc(List.of(),null,"0.03"));
        reject(()->ProjectFeeReference.calculate(input(List.of(),B,null,"0.03")));
        reject(()->ProjectFeeReference.calculate(input(List.of(SECTIONS.get(0),SECTIONS.get(0)),B,null,"0.03")));
        reject(()->ProjectFeeReference.calculate(input(List.of(SECTIONS.get(0),new SelectedSection("two","run-one","0")),B,null,"0.03")));
        reject(()->ProjectFeeReference.calculate(new Input(SECTIONS,B,null,"0.03",null,"0","0")));
        reject(()->ProjectFeeReference.calculate(new Input(SECTIONS,B,null,"0.03","0",null,"0")));
        reject(()->ProjectFeeReference.calculate(new Input(SECTIONS,B,null,"0.03","0","0",null)));
        reject(()->calc(List.of(leaf("bad","1e3",null)),null,"0.03"));
        reject(()->calc(List.of(leaf("bad","-1",null)),null,"0.03"));
        reject(()->calc(B,null,"3"));
        reject(()->calc(List.of(leaf("same","1",null),leaf("same","2",null)),null,"0.03"));
        var cycle=new ArrayList<FeeNode>();cycle.add(new FeeNode("cycle",null,null,cycle));
        reject(()->calc(cycle,null,"0.03"));
        var tooMany=new ArrayList<FeeNode>();
        for(int k=0;k<=ProjectFeeReference.MAX_FEE_ROWS;k++)tooMany.add(leaf("leaf-"+k,"0",null));
        reject(()->calc(tooMany,null,"0.03"));
        check(calc(B,null,"0.03").equals(base));
        var zero=ProjectFeeReference.calculate(new Input(List.of(new SelectedSection("zero","run-zero","0")),List.of(leaf("b","0",null)),null,"0","0","0","0"));
        check(zero.referenceTotal().display().equals("0.00"));
        System.out.println("PASS "+count+" project fee reference assertions (not a project price or AC-14)");
    }
}
