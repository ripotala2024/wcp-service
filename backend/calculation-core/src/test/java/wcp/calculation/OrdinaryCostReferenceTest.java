package wcp.calculation;

import java.util.ArrayList;
import java.util.List;
import wcp.calculation.OrdinaryCostReference.AmountPolicy;
import wcp.calculation.OrdinaryCostReference.DivisionPolicy;
import wcp.calculation.OrdinaryCostReference.Input;
import wcp.calculation.OrdinaryCostReference.OtherFee;
import wcp.calculation.OrdinaryCostReference.Precision;
import wcp.calculation.OrdinaryCostReference.RateInput;
import wcp.calculation.OrdinaryCostReference.RateState;
import wcp.calculation.OrdinaryCostReference.Resource;
import wcp.calculation.OrdinaryCostReference.Role;

/** Independent authored arithmetic; no actual coastal golden or applicable industry policy. */
public final class OrdinaryCostReferenceTest {
    private static int count;
    private static void check(boolean ok){if(!ok)throw new AssertionError("ordinary reference assertion "+count);count++;}
    private static void reject(Runnable r){try{r.run();throw new AssertionError("expected rejection "+count);}catch(IllegalArgumentException expected){count++;}}
    private static RateInput rate(String pct){return new RateInput(RateState.ENABLED,pct,"1","authored-rate");}
    private static RateInput off(){return new RateInput(RateState.DISABLED,null,null,"explicit-off");}
    private static List<OtherFee> fees(){return List.of(new OtherFee("Aqwm",rate("2.5")),new OtherFee("Lssg",rate("1.25")),
        new OtherFee("Dyjye",off()),new OtherFee("Cldy",off()),new OtherFee("Sgfz",off()),new OtherFee("Sgjtc",off()),new OtherFee("Whgctc",off()));}
    private static List<Resource> resources(String laborMarket){return List.of(
        new Resource("labor","src-l",Role.LABOR,"0.4","0.4","100",laborMarket,null),
        new Resource("material","src-m",Role.MATERIAL,"2","2","30","35",null),
        new Resource("machine","src-j",Role.MACHINE,"0.2","0.2","200","220",null),
        new Resource("subtotal","src-pseudo",Role.BASE_PRICE_PSEUDO_ROW,null,null,null,null,"140"));}
    private static final Precision STEP=new Precision(DivisionPolicy.EXACT_ONLY,null,AmountPolicy.EXACT_INTERMEDIATE,AmountPolicy.PER_STEP_HALF_UP,2);
    private static final Precision EXACT=new Precision(DivisionPolicy.EXACT_ONLY,null,AmountPolicy.EXACT_INTERMEDIATE,AmountPolicy.EXACT_INTERMEDIATE,2);
    private static Input input(List<Resource> resources,List<OtherFee> fees,RateInput management,RateInput profit,RateInput social,String manual,RateInput tax,String special,Precision p){
        return new Input(OrdinaryCostReference.SCOPE,"250","100",resources,fees,management,profit,social,manual,tax,special,p);
    }
    private static OrdinaryCostReference.Result calc(List<Resource> resources,Precision p){
        return OrdinaryCostReference.calculate(input(resources,fees(),rate("5"),rate("3"),rate("1"),"1.25",rate("9"),"2",p));
    }
    public static void main(String[] args){
        var step=calc(resources("120"),STEP);
        check(step.mode().equals(OrdinaryCostReference.MODE)&&!step.adoptionAllowed()&&!step.calculationAllowed()&&!step.issueAllowed());
        check(step.factor().equals("2.5"));
        check(step.baseDirect().used().equals("350")&&step.marketDirect().used().equals("405"));
        check(step.resources().get(0).amountQuantity().equals("1"));
        check(step.resources().get(1).base().used().equals("150")&&step.resources().get(1).market().used().equals("175"));
        check(step.resources().get(3).excludedReason().equals("BASE_PRICE_PSEUDO_ROW")&&step.resources().get(3).base()==null);
        check(step.categories().get(0).base().used().equals("100")&&step.categories().get(0).market().used().equals("120"));
        check(step.otherDirect().raw().equals("13.125")&&step.otherDirect().used().equals("13.13"));
        check(step.fees().get(1).basis().equals("350")&&step.fees().get(1).ratio().equals("0.0125")&&step.fees().get(1).amount().raw().equals("4.375"));
        check(step.management().raw().equals("18.1565")&&step.management().used().equals("18.16"));
        check(step.profit().used().equals("11.44"));check(step.regulatory().used().equals("4.75"));
        check(step.preTax().used().equals("452.48"));check(step.tax().raw().equals("40.7232")&&step.tax().used().equals("40.72"));
        check(step.specialTax().used().equals("2")&&step.referenceTotal().display().equals("495.20"));
        var exact=calc(resources("120"),EXACT);
        check(exact.otherDirect().used().equals("13.125"));
        check(exact.management().used().equals("18.15625"));check(exact.profit().used().equals("11.4384375"));
        check(exact.preTax().used().equals("452.4696875"));check(exact.tax().used().equals("40.722271875"));
        check(exact.referenceTotal().used().equals("495.191959375")&&exact.referenceTotal().display().equals("495.19"));
        var marketChanged=calc(resources("130"),STEP);
        check(marketChanged.baseDirect().equals(step.baseDirect())&&marketChanged.marketDirect().used().equals("415"));
        check(marketChanged.otherDirect().equals(step.otherDirect())&&marketChanged.management().equals(step.management())&&marketChanged.profit().equals(step.profit()));
        check(marketChanged.referenceTotal().display().equals("506.10"));
        var zero=OrdinaryCostReference.calculate(input(resources("120"),fees(),rate("0"),off(),rate("0"),"0",off(),"0",STEP));
        check(zero.management().used().equals("0")&&zero.profit().used().equals("0")&&zero.tax().used().equals("0"));
        check(zero.fees().stream().anyMatch(v->v.code().equals("Qygl")&&"0".equals(v.percentage())));
        check(zero.fees().stream().anyMatch(v->v.code().equals("Lr")&&v.calculationMode().equals("EXPLICIT_DISABLED")&&v.percentage()==null));
        // Deliberate resource rounding difference: two 0.005 line amounts.
        var tiny=List.of(new Resource("one","same-standard",Role.LABOR,"0.002","0.002","1","1",null),
            new Resource("two","same-standard",Role.LABOR,"0.002","0.002","1","1",null));
        var linePolicy=new Precision(DivisionPolicy.EXACT_ONLY,null,AmountPolicy.PER_STEP_HALF_UP,AmountPolicy.PER_STEP_HALF_UP,2);
        check(calc(tiny,EXACT).baseDirect().used().equals("0.01"));
        check(calc(tiny,linePolicy).baseDirect().used().equals("0.02"));
        // No hidden nonterminating division policy.
        var in=input(resources("120"),fees(),rate("5"),rate("3"),rate("1"),"1.25",rate("9"),"2",STEP);
        var nonterm=new Input(in.scope(),"1","3",in.resources(),in.otherDirect(),in.management(),in.profit(),in.social(),in.otherRegulatory(),in.tax(),in.specialTax(),STEP);
        reject(()->OrdinaryCostReference.calculate(nonterm));
        var explicit=new Input(nonterm.scope(),nonterm.quantity(),nonterm.basis(),nonterm.resources(),nonterm.otherDirect(),nonterm.management(),nonterm.profit(),nonterm.social(),nonterm.otherRegulatory(),nonterm.tax(),nonterm.specialTax(),
            new Precision(DivisionPolicy.SCALE_HALF_UP,4,AmountPolicy.EXACT_INTERMEDIATE,AmountPolicy.PER_STEP_HALF_UP,2));
        check(OrdinaryCostReference.calculate(explicit).factor().equals("0.3333"));
        reject(()->calc(resources("120"),null));
        reject(()->calc(resources("120"),new Precision(DivisionPolicy.SCALE_HALF_UP,null,AmountPolicy.EXACT_INTERMEDIATE,AmountPolicy.PER_STEP_HALF_UP,2)));
        reject(()->calc(resources("120"),new Precision(DivisionPolicy.EXACT_ONLY,2,AmountPolicy.EXACT_INTERMEDIATE,AmountPolicy.PER_STEP_HALF_UP,2)));
        reject(()->calc(List.of(),STEP));
        reject(()->calc(List.of(resources("120").get(3)),STEP));
        reject(()->calc(List.of(resources("120").get(0),resources("120").get(0)),STEP));
        reject(()->calc(List.of(new Resource("bad","src",Role.LABOR,"1","1","1",null,null)),STEP));
        reject(()->calc(List.of(new Resource("bad","src",Role.LABOR,"1","1",null,"1",null)),STEP));
        reject(()->calc(List.of(new Resource("bad","src",Role.LABOR,"1",null,"1","1",null)),STEP));
        reject(()->calc(List.of(new Resource("bad","src",Role.BASE_PRICE_PSEUDO_ROW,"1","1","1","1","0")),STEP));
        reject(()->OrdinaryCostReference.calculate(input(resources("120"),List.of(),rate("5"),rate("3"),rate("1"),"1.25",rate("9"),"2",STEP)));
        var duplicate=new ArrayList<>(fees());duplicate.set(6,duplicate.get(0));
        reject(()->OrdinaryCostReference.calculate(input(resources("120"),duplicate,rate("5"),rate("3"),rate("1"),"1.25",rate("9"),"2",STEP)));
        reject(()->OrdinaryCostReference.calculate(input(resources("120"),fees(),null,rate("3"),rate("1"),"1.25",rate("9"),"2",STEP)));
        reject(()->OrdinaryCostReference.calculate(input(resources("120"),fees(),new RateInput(RateState.ENABLED,"5",null,"test"),rate("3"),rate("1"),"1.25",rate("9"),"2",STEP)));
        reject(()->OrdinaryCostReference.calculate(input(resources("120"),fees(),new RateInput(RateState.DISABLED,"0",null,"test"),rate("3"),rate("1"),"1.25",rate("9"),"2",STEP)));
        reject(()->OrdinaryCostReference.calculate(input(resources("120"),fees(),rate("5"),rate("3"),rate("1"),null,rate("9"),"2",STEP)));
        reject(()->OrdinaryCostReference.calculate(input(resources("120"),fees(),rate("5"),rate("3"),rate("1"),"1.25",rate("9"),null,STEP)));
        reject(()->OrdinaryCostReference.calculate(input(resources("120"),fees(),rate("1e2"),rate("3"),rate("1"),"1.25",rate("9"),"2",STEP)));
        check(calc(resources("120"),STEP).equals(step));
        System.out.println("PASS "+count+" ordinary dual-price fee reference assertions (not industry calculation or AC-14)");
    }
}
