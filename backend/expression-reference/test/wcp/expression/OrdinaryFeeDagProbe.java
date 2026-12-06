package wcp.expression;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.HashSet;
import java.util.stream.Collectors;

import wcp.calculation.OrdinaryFeeReference;
import wcp.calculation.OrdinaryFeeReference.Input;
import wcp.calculation.OrdinaryFeeReference.Rate;
import wcp.calculation.OrdinaryFeeReference.RateState;

import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.TypedExpressionReference.Role;

public final class OrdinaryFeeDagProbe {
    private static int count,cases;
    private static final OrdinaryFeeDagReference engine=new OrdinaryFeeDagReference();

    private static void ok(boolean b) {if(!b)throw new AssertionError("CHECK_"+(count+1)+"_CASE_"+cases);count++;}
    private static boolean eq(String a,String b) {
        return a==null||b==null?a==b:new BigDecimal(a).compareTo(new BigDecimal(b))==0;
    }
    private static Rate on(String c,String p){return new Rate(c,RateState.APPLIED,p);}
    private static Rate off(String c){return new Rate(c,RateState.NOT_COUNTED,null);}
    private static List<Rate> example() {
        // Already documented controlled arithmetic, not standard-rate adoption.
        return List.of(on("Aqwm","1.50"),on("Lssg","1.20"),on("Dyjye","1.27"),on("Cldy","0.22"),
            on("Sgfz","1.03"),on("Sgjtc","0.52"),off("Whgctc"),on("Qygl","6.57"),on("Lr","7"),on("ShbxZfgjj","1.60"),on("Sj","9"));
    }
    private static List<Rate> replace(List<Rate> rates,Rate value) {
        return rates.stream().map(r->r.feeCode().equals(value.feeCode())?value:r).toList();
    }
    private static Input input(String b,String m,int scale,List<Rate> rates,String manual) {
        return new Input(b,m,"1",scale,rates,manual,"0","0");
    }
    private static FeeTrace get(FeeExecutionPlan.Result r,String id) {
        return r.fees().stream().filter(x->x.id().equals(id)).findFirst().orElseThrow();
    }
    private static FeeExecutionPlan.Result match(Input input) {
        cases++;
        OrdinaryFeeReference.Result expected=OrdinaryFeeReference.calculate(input);
        FeeExecutionPlan.Result observed=engine.calculate(input);
        ok(expected.steps().size()==16 && observed.fees().size()==16);
        ok(!observed.adoptionAllowed()&&!observed.calculationAllowed()&&!observed.issueAllowed());
        for(OrdinaryFeeReference.Step s:expected.steps()) {
            FeeTrace t=get(observed,s.feeCode());
            ok(s.amount().equals(t.amount())); // scale and text matter
            ok(eq(s.unrounded(),t.unrounded()));
            ok(s.amountScale().equals(t.scale()) && t.rounding().equals("HALF_UP"));
            ok(java.util.Objects.equals(s.rateState(),t.rateDisposition()));
            ok(eq(s.base(),t.basis()));
            ok(eq(s.ratio(),t.ratio()));
            Set<String> deps=t.dependencies().stream().filter(d->d.role()!=Role.RATE_RATIO)
                .map(Dependency::id).collect(Collectors.toSet());
            if(s.feeCode().equals("Qtgf")) ok(deps.equals(Set.of("manualQtgf")));
            else ok(deps.equals(new HashSet<>(s.dependencies())));
            if("NOT_COUNTED".equals(t.rateDisposition()))
                ok(t.dependencies().stream().noneMatch(d->d.role()==Role.RATE_RATIO) && t.ratio()==null);
            if("APPLIED".equals(t.rateDisposition()))
                ok(t.dependencies().stream().filter(d->d.role()==Role.RATE_RATIO).count()==1
                    && t.expressionSteps().get(t.expressionSteps().size()-1).operation().equals("MULTIPLY"));
        }
        ok(expected.total().equals(get(observed,"REFERENCE_BUILD_FEE").amount()));
        return observed;
    }
    private static void reject(Input i) {
        boolean a=false,b=false;
        try{OrdinaryFeeReference.calculate(i);}catch(IllegalArgumentException e){a=true;}
        try{engine.calculate(i);}catch(IllegalArgumentException e){b=true;}
        ok(a&&b);
    }
    public static void main(String[] args) {
        Input base=input("100000","120000",2,example(),"0");
        var a=match(base);
        ok(get(a,"REFERENCE_BUILD_FEE").amount().equals("154970.99"));
        var higher=match(input("100000","140000",2,example(),"0"));
        ok(get(higher,"REFERENCE_BUILD_FEE").amount().equals("176770.99"));
        for(String code:List.of("Qtzj","Qygl","Lr","Gf"))ok(get(higher,code).equals(get(a,code)));

        var zero=match(input("100000","120000",2,replace(example(),on("Whgctc","0")),"0"));
        ok(get(zero,"REFERENCE_BUILD_FEE").amount().equals(get(a,"REFERENCE_BUILD_FEE").amount()));
        ok(!zero.planSha256().equals(a.planSha256()));
        ok(get(zero,"Whgctc").rateDisposition().equals("APPLIED")&&eq(get(zero,"Whgctc").ratio(),"0"));
        ok(get(a,"Whgctc").rateDisposition().equals("NOT_COUNTED")&&get(a,"Whgctc").ratio()==null);

        match(input("100000","120000",2,replace(example(),off("Sj")),"0"));
        match(input("100000","120000",2,replace(example(),off("Lr")),"0.005"));
        var allOff=OrdinaryFeeReference.RATE_CODES.stream().map(OrdinaryFeeDagProbe::off).toList();
        var rounding=match(input("0","0.005",2,allOff,"0"));
        ok(get(rounding,"REFERENCE_BUILD_FEE").amount().equals("0.01"));
        match(input("0","0",2,allOff,"0"));
        var allOnZero=OrdinaryFeeReference.RATE_CODES.stream().map(c->on(c,"0")).toList();
        match(input("0","0",0,allOnZero,"0"));
        // Deterministic constructed corpus across every supported scale and
        // mixed enabled/disabled rates; no actual source rates or customer values.
        for(int k=0;k<27;k++){
            List<Rate> rates=new ArrayList<>();
            for(int j=0;j<OrdinaryFeeReference.RATE_CODES.size();j++){
                String c=OrdinaryFeeReference.RATE_CODES.get(j);
                String value=BigDecimal.valueOf((k*71L+j*19L)%1700,3).toPlainString();
                rates.add((k+j)%5==0?off(c):on(c,value));
            }
            match(input(BigDecimal.valueOf(k*8231L+5,4).toPlainString(),
                BigDecimal.valueOf(k*17013L+5,3).toPlainString(),k%9,rates,
                BigDecimal.valueOf(k*3L+5,3).toPlainString()));
        }

        // Exact intermediate scale 58 and wide amount within the existing
        // ordinary result limit. The generic adapter retains its old budget.
        var narrowRate=replace(allOff,on("Aqwm","0.00000001"));
        String longFraction="1."+"1234".repeat(12);
        var fractional=match(input(longFraction,"2",8,narrowRate,"0"));
        ok(new BigDecimal(get(fractional,"Aqwm").unrounded()).scale()==58);
        var highRate=replace(allOff,on("Aqwm","9999999999999999.99999999"));
        String wideBase="1"+"0".repeat(63);
        var wide=match(input(wideBase,"0",2,highRate,"0"));
        ok(new BigDecimal(get(wide,"Aqwm").amount()).precision()>64);
        ok(new BigDecimal(get(wide,"Aqwm").amount()).precision()<=80);
        ok(get(wide,"Qygl").rateDisposition().equals("NOT_COUNTED"));
        reject(input(wideBase,"0",8,highRate,"0")); // same final precision cap
        var widePlan=OrdinaryFeeDagReference.prepare(input(wideBase,"0",2,highRate,"0"));
        ok(widePlan.plan().numericEnvelope().equals("ORDINARY_REFERENCE"));
        try {
            new FeeExecutionPlan().evaluate(widePlan.plan(),widePlan.plan().sha256(),widePlan.values());
            throw new AssertionError("DEFAULT_ENVELOPE_ACCEPTED_WIDE_PLAN");
        } catch(IllegalArgumentException e) {ok(e.getMessage().equals("NUMERIC_ENVELOPE_MISMATCH"));}
        var rev=new ArrayList<>(example());Collections.reverse(rev);
        ok(engine.calculate(input("100000","120000",2,rev,"0")).equals(a));
        PreparedCheck(base,a);
        reject(null);
        reject(input("-1","1",2,example(),"0"));
        reject(input("1","1",9,example(),"0"));
        reject(input("1","1",2,List.of(),"0"));
        reject(input("1","1",2,replace(example(),on("Sj",null)),"0"));
        reject(input("1","1",2,replace(example(),new Rate("Sj",RateState.NOT_COUNTED,"0")),"0"));
        reject(input("1","1",2,replace(example(),on("Sj","1e2")),"0"));
        reject(new Input("1","1","2",2,example(),"0","0","0"));
        reject(new Input("1","1","1",2,example(),"0","1","0"));
        reject(new Input("1","1","1",2,example(),"0","0","1"));
        var duplicates=new ArrayList<>(example());duplicates.set(10,duplicates.get(0));
        reject(input("1","1",2,duplicates,"0"));
        System.out.println("WCP-ORDINARY-DAG-DIFFERENTIAL PASS "+count+" assertions / "+cases+" cases (reference arithmetic only; no coastal golden)");
    }

    private static void PreparedCheck(Input input,FeeExecutionPlan.Result expected) {
        var p=OrdinaryFeeDagReference.prepare(input);
        ok(p.plan().sha256().equals(expected.planSha256()));
        ok(FeeExecutionPlan.affectedBy(p.plan(),p.plan().sha256(),Set.of("M")).equals(List.of("SqJaf","Sj","REFERENCE_BUILD_FEE")));
        ok(FeeExecutionPlan.affectedBy(p.plan(),p.plan().sha256(),Set.of("rate_Qygl")).equals(List.of("Qygl","Lr","SqJaf","Sj","REFERENCE_BUILD_FEE")));
        ok(!p.values().containsKey("rate_Whgctc"));
    }
}
