package wcp.calculation;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import wcp.calculation.OrdinaryFeeReference.Input;
import wcp.calculation.OrdinaryFeeReference.Rate;
import wcp.calculation.OrdinaryFeeReference.RateState;

public final class OrdinaryFeeReferenceTest {
    private static int count;
    private static void check(boolean ok){if(!ok)throw new AssertionError("ordinary fee reference assertion "+count);count++;}
    private static void reject(Runnable r){try{r.run();throw new AssertionError("expected rejection "+count);}catch(IllegalArgumentException expected){count++;}}
    private static Rate on(String code,String rate){return new Rate(code,RateState.APPLIED,rate);}
    private static Rate off(String code){return new Rate(code,RateState.NOT_COUNTED,null);}
    private static List<Rate> example(){
        // Documented controlled example, not adopted standard rates.
        return List.of(on("Aqwm","1.50"),on("Lssg","1.20"),on("Dyjye","1.27"),on("Cldy","0.22"),on("Sgfz","1.03"),
            on("Sgjtc","0.52"),off("Whgctc"),on("Qygl","6.57"),on("Lr","7"),on("ShbxZfgjj","1.60"),on("Sj","9"));
    }
    private static Input input(String b,String m,List<Rate> rates){
        return new Input(b,m,"1",2,rates,"0","0","0");
    }
    private static OrdinaryFeeReference.Step step(OrdinaryFeeReference.Result r,String code){
        return r.steps().stream().filter(s->s.feeCode().equals(code)).findFirst().orElseThrow();
    }
    private static List<Rate> replace(List<Rate> rates,Rate rate){
        return rates.stream().map(r->r.feeCode().equals(rate.feeCode())?rate:r).toList();
    }
    public static void main(String[] args){
        var original=OrdinaryFeeReference.calculate(input("100000","120000",example()));
        check(original.mode().equals(OrdinaryFeeReference.MODE)&&original.rule().equals(OrdinaryFeeReference.RULE));
        check(!original.adoptionAllowed()&&!original.calculationAllowed()&&!original.issueAllowed());
        check(step(original,"Aqwm").amount().equals("1500.00"));
        check(step(original,"Lssg").amount().equals("1200.00"));
        check(step(original,"Dyjye").amount().equals("1270.00"));
        check(step(original,"Cldy").amount().equals("220.00"));
        check(step(original,"Sgfz").amount().equals("1030.00"));
        check(step(original,"Sgjtc").amount().equals("520.00"));
        check(step(original,"Whgctc").amount().equals("0.00")&&step(original,"Whgctc").ratio()==null);
        check(original.otherDirect().equals("5740.00"));
        check(step(original,"Qtzj").dependencies().equals(OrdinaryFeeReference.OTHER));
        check(step(original,"Qygl").base().equals("105740")&&step(original,"Qygl").unrounded().equals("6947.118"));
        check(original.management().equals("6947.12"));
        check(step(original,"Lr").base().equals("112687.12")&&original.profit().equals("7888.10"));
        check(original.socialInsurance().equals("1600.00")&&original.regulatory().equals("1600.00"));
        check(original.preTax().equals("142175.22")&&original.vat().equals("12795.77")&&original.total().equals("154970.99"));
        check(step(original,"Sj").base().equals("142175.22"));
        check(original.steps().size()==16);
        check(original.steps().stream().allMatch(s->s.amountScale()==2&&s.rounding().equals("HALF_UP_REFERENCE")));
        var higher=OrdinaryFeeReference.calculate(input("100000","140000",example()));
        check(higher.otherDirect().equals(original.otherDirect())&&higher.management().equals(original.management())&&
            higher.profit().equals(original.profit())&&higher.regulatory().equals(original.regulatory()));
        check(higher.total().equals("176770.99")&&higher.vat().equals("14595.77"));
        var zero=OrdinaryFeeReference.calculate(input("100000","120000",replace(example(),on("Whgctc","0"))));
        check(zero.total().equals(original.total()));
        check(step(zero,"Whgctc").rateState().equals("APPLIED")&&step(zero,"Whgctc").ratio().equals("0"));
        check(!step(zero,"Whgctc").equals(step(original,"Whgctc")));
        var noVat=OrdinaryFeeReference.calculate(input("100000","120000",replace(example(),off("Sj"))));
        check(noVat.total().equals(noVat.preTax())&&noVat.vat().equals("0.00"));
        var noProfit=OrdinaryFeeReference.calculate(input("100000","120000",replace(example(),off("Lr"))));
        check(noProfit.profit().equals("0.00")&&!noProfit.total().equals(original.total()));
        var manual=OrdinaryFeeReference.calculate(new Input("100000","120000","1",2,example(),"0.005","0","0"));
        check(step(manual,"Qtgf").unrounded().equals("0.005")&&step(manual,"Qtgf").amount().equals("0.01"));
        check(manual.regulatory().equals("1600.01"));
        // Actual saved inner-river estimate arithmetic, effective B/M supplied.
        // Not a complete source replay or a coastal budget golden.
        var savedRates=List.of(on("Aqwm","1.5"),on("Lssg","1.13"),on("Dyjye","1.2"),on("Cldy","0.19"),
            on("Sgfz","0.97"),on("Sgjtc","1.16"),off("Whgctc"),on("Qygl","7.23"),on("Lr","7"),on("ShbxZfgjj","1.6"),on("Sj","9"));
        var saved=OrdinaryFeeReference.calculate(input("89506.439","156056.725",savedRates));
        check(step(saved,"Aqwm").amount().equals("1342.60"));
        check(step(saved,"Lssg").amount().equals("1011.42"));
        check(step(saved,"Dyjye").amount().equals("1074.08"));
        check(step(saved,"Cldy").amount().equals("170.06"));
        check(step(saved,"Sgfz").amount().equals("868.21"));
        check(step(saved,"Sgjtc").amount().equals("1038.27"));
        check(saved.otherDirect().equals("5504.64")&&saved.management().equals("6869.30")&&saved.profit().equals("7131.63"));
        check(saved.regulatory().equals("1432.10")&&saved.preTax().equals("176994.40"));
        check(saved.vat().equals("15929.50")&&saved.total().equals("192923.90"));
        check(step(saved,"SqJaf").unrounded().equals("176994.395"));
        var reversed=new ArrayList<>(example());Collections.reverse(reversed);
        check(OrdinaryFeeReference.calculate(input("100000","120000",reversed)).equals(original));
        var allOff=OrdinaryFeeReference.RATE_CODES.stream().map(OrdinaryFeeReferenceTest::off).toList();
        var rounding=OrdinaryFeeReference.calculate(input("0","0.005",allOff));
        check(rounding.preTax().equals("0.01")&&rounding.total().equals("0.01"));
        var empty=OrdinaryFeeReference.calculate(input("0","0",allOff));
        check(empty.total().equals("0.00"));
        reject(()->OrdinaryFeeReference.calculate(null));
        reject(()->OrdinaryFeeReference.calculate(input(null,"0",example())));
        reject(()->OrdinaryFeeReference.calculate(input("0","-1",example())));
        reject(()->OrdinaryFeeReference.calculate(input("0","0",List.of())));
        reject(()->OrdinaryFeeReference.calculate(new Input("1","1","1",null,example(),"0","0","0")));
        reject(()->OrdinaryFeeReference.calculate(new Input("1","1","1",9,example(),"0","0","0")));
        reject(()->OrdinaryFeeReference.calculate(new Input("1","1","2",2,example(),"0","0","0")));
        reject(()->OrdinaryFeeReference.calculate(new Input("1","1","1",2,example(),"0","1","0")));
        reject(()->OrdinaryFeeReference.calculate(new Input("1","1","1",2,example(),"0","0","1")));
        reject(()->OrdinaryFeeReference.calculate(new Input("1","1","1",2,example(),null,"0","0")));
        reject(()->OrdinaryFeeReference.calculate(input("1","1",replace(example(),on("Sj",null)))));
        reject(()->OrdinaryFeeReference.calculate(input("1","1",replace(example(),new Rate("Sj",RateState.NOT_COUNTED,"0")))));
        reject(()->OrdinaryFeeReference.calculate(input("1","1",replace(example(),new Rate("Sj",null,null)))));
        reject(()->OrdinaryFeeReference.calculate(input("1","1",replace(example(),on("Sj","1e2")))));
        var duplicates=new ArrayList<>(example());duplicates.set(10,duplicates.get(0));
        reject(()->OrdinaryFeeReference.calculate(input("1","1",duplicates)));
        var unknown=new ArrayList<>(example());unknown.set(10,on("UNKNOWN","0"));
        reject(()->OrdinaryFeeReference.calculate(input("1","1",unknown)));
        check(OrdinaryFeeReference.calculate(input("100000","120000",example())).equals(original));
        System.out.println("PASS "+count+" ordinary fee reference assertions (effective bases only, not coastal golden or industry rounding approval)");
    }
}
