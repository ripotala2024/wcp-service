package wcp.calculation;

import java.util.List;
import wcp.calculation.DualPriceReference.Input;
import wcp.calculation.DualPriceReference.Kind;
import wcp.calculation.DualPriceReference.Resource;

public final class DualPriceReferenceTest {
    private static int count;
    private static void check(boolean ok){if(!ok)throw new AssertionError("dual price reference assertion "+count);count++;}
    private static void reject(Runnable r){try{r.run();throw new AssertionError("expected rejection "+count);}catch(IllegalArgumentException expected){count++;}}
    private static Input in(String basis,String quantity,List<Resource> lines,String subtotal){return new Input("m²",basis,quantity,lines,subtotal);}
    public static void main(String[] args){
        // Fixed documented reference 10248 baseline. Explicit market prices are constructed test inputs.
        var labor=new Resource("labor",Kind.LABOR,"0.24","62.47","70");
        var machine=new Resource("machine",Kind.MACHINE,"0.08","560.88","600");
        var r=DualPriceReference.calculate(in("100","250",List.of(labor,machine),"59.86"));
        check(r.mode().equals(DualPriceReference.MODE)&&!r.adoptionAllowed()&&!r.calculationAllowed()&&!r.issueAllowed());
        check(r.factor().equals("2.5")&&r.standardBaseExact().equals("59.8632"));
        check(r.reportedBaseSubtotal().equals("59.86")&&r.standardBaseDifference().equals("0.0032")&&r.standardBaseReferenceDisplay().equals("59.86"));
        check(r.lines().get(0).amountQuantity().equals("0.6")&&r.lines().get(0).baseAmount().equals("37.482"));
        check(r.lines().get(1).amountQuantity().equals("0.2")&&r.lines().get(1).baseAmount().equals("112.176"));
        check(r.effectiveBaseExact().equals("149.658")&&r.effectiveMarketExact().equals("162"));
        check(r.lines().get(0).marketAmount().equals("42")&&r.lines().get(1).marketAmount().equals("120"));
        var changed=DualPriceReference.calculate(in("100","250",List.of(new Resource("labor",Kind.LABOR,"0.24","62.47","80"),machine),"59.86"));
        check(changed.effectiveBaseExact().equals(r.effectiveBaseExact()));
        check(changed.effectiveMarketExact().equals("168")&&changed.standardBaseExact().equals(r.standardBaseExact()));
        var difference=DualPriceReference.calculate(in("100","250",List.of(labor,machine),"59.87"));
        check(difference.standardBaseDifference().equals("-0.0068")&&difference.effectiveBaseExact().equals(r.effectiveBaseExact()));
        var zeroPrice=DualPriceReference.calculate(in("100","250",List.of(new Resource("labor",Kind.LABOR,"0.24","62.47","0"),machine),"59.86"));
        check(zeroPrice.effectiveMarketExact().equals("120")&&zeroPrice.effectiveBaseExact().equals(r.effectiveBaseExact()));
        var zeroQ=DualPriceReference.calculate(in("100","0",List.of(labor,machine),"59.86"));
        check(zeroQ.effectiveBaseExact().equals("0")&&zeroQ.effectiveMarketExact().equals("0"));
        check(zeroQ.standardBaseExact().equals(r.standardBaseExact()));
        var all=DualPriceReference.calculate(in("10","5",List.of(new Resource("material",Kind.MATERIAL,"2.5","4","8")),"10"));
        check(all.factor().equals("0.5")&&all.effectiveBaseExact().equals("5")&&all.effectiveMarketExact().equals("10"));
        reject(()->DualPriceReference.calculate(in("3","1",List.of(labor),"0")));
        reject(()->DualPriceReference.calculate(in("0","1",List.of(labor),"0")));
        reject(()->DualPriceReference.calculate(in("100",null,List.of(labor),"0")));
        reject(()->DualPriceReference.calculate(in("100","-1",List.of(labor),"0")));
        reject(()->DualPriceReference.calculate(in("100","1",List.of(),"0")));
        reject(()->DualPriceReference.calculate(in("100","1",List.of(labor,labor),"0")));
        reject(()->DualPriceReference.calculate(in("100","1",List.of(new Resource("bad",null,"1","2","3")),"0")));
        reject(()->DualPriceReference.calculate(in("100","1",List.of(new Resource("bad",Kind.LABOR,"1","2",null)),"0")));
        reject(()->DualPriceReference.calculate(in("100","1",List.of(new Resource("bad",Kind.LABOR,"1",null,"3")),"0")));
        reject(()->DualPriceReference.calculate(in("100","1",List.of(new Resource("bad",Kind.LABOR,null,"2","3")),"0")));
        reject(()->DualPriceReference.calculate(in("100","1",List.of(labor),null)));
        reject(()->DualPriceReference.calculate(in("100","1e2",List.of(labor),"0")));
        check(DualPriceReference.calculate(in("100","250",List.of(labor,machine),"59.86")).equals(r));
        System.out.println("PASS "+count+" dual price reference assertions (no industry price adoption or rounding approval)");
    }
}
