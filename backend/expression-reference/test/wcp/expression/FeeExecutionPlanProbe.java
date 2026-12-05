package wcp.expression;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.TypedExpressionReference.*;
import static wcp.expression.ControlledFeeExpression.*;

public final class FeeExecutionPlanProbe {
    private static int count;
    private static final String BLOB = "a".repeat(40), REV = "b".repeat(40), DIGEST = "c".repeat(64);
    private static final Context CTX = new Context("SYNTHETIC.DAG",REV,BLOB,DIGEST,"precision:test");
    private static final AmountPolicy R = new Rounded(2,RoundPolicy.HALF_UP);
    private static final AmountPolicy E = new Exact();
    private static final FeeExecutionPlan engine = new FeeExecutionPlan();

    private static String hash(String s) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))); }
        catch(Exception e) { throw new IllegalStateException(e); }
    }
    private static Slot slot(String id,Role r) { return new Slot(id,r); }
    private static Definition formula(String id,String source,String code,String expr,Map<String,Slot> slots,AmountPolicy p) {
        CompiledRule rule = ControlledFeeExpression.compile(new SourceRule(CTX.profile(),BLOB,source,code,"1",hash(expr)),expr,slots);
        return new Definition(id,source,code,"1","review:"+id,new Formula(rule),p);
    }
    private static Definition sum(String id,String source,String code,List<String> children) {
        return new Definition(id,source,code,"0","review:"+id,new ChildrenSum(children),R);
    }
    private static Definition manual(String id,String source,String code,String input) {
        return new Definition(id,source,code,"-1","review:"+id,new ExternalAmount(input),R);
    }
    private static ExternalSpec input(String id,Role r) { return new ExternalSpec(id,r,"evidence:"+id); }
    private static ExternalValue val(String id,Role r,String value) { return new ExternalValue(r,value,"evidence:"+id,DIGEST); }
    private static void ok(boolean b) { if(!b)throw new AssertionError("CHECK_"+(count+1)); count++; }
    private static void reject(Runnable r,String code) {
        try { r.run(); throw new AssertionError("UNEXPECTED_ACCEPT_"+code); }
        catch(IllegalArgumentException e) { ok(code.equals(e.getMessage())); }
    }
    private static Plan plan(List<ExternalSpec> i,List<Definition> d) { return FeeExecutionPlan.compile(CTX,i,d); }
    private static FeeTrace fee(FeeExecutionPlan.Result r,String id) {
        return r.fees().stream().filter(v -> v.id().equals(id)).findFirst().orElseThrow();
    }
    private static List<Definition> with(List<Definition> nodes,Definition d) {
        var copy=new ArrayList<>(nodes); copy.add(d); return copy;
    }

    public static void main(String[] args) {
        var specs=List.of(input("B",Role.BASE_AMOUNT),input("M",Role.MARKET_AMOUNT),
            input("rA",Role.RATE_RATIO),input("rG",Role.RATE_RATIO),input("rTax",Role.RATE_RATIO),input("manual",Role.FEE_AMOUNT));
        // Independent synthetic values: two 0.005 children become 0.01 each,
        // so their parent totals 0.02 rather than rounding their raw sum once.
        Definition a=formula("a","1","A","Base*A",Map.of("Base",slot("B",Role.BASE_AMOUNT),"A",slot("rA",Role.RATE_RATIO)),R);
        Definition b=formula("b","2","Bfee","Base*R",Map.of("Base",slot("B",Role.BASE_AMOUNT),"R",slot("rA",Role.RATE_RATIO)),R);
        Definition other=sum("other","3","Other",List.of("a","b"));
        Definition management=formula("management","4","Mgmt","(Base+Other)*Mgmt",Map.of(
            "Base",slot("B",Role.BASE_AMOUNT),"Other",slot("other",Role.FEE_AMOUNT),"Mgmt",slot("rG",Role.RATE_RATIO)),R);
        Definition reg=manual("reg","5","Manual","manual");
        Definition pre=formula("pre","6","Pre","Market+Other+Mgmt+Manual",Map.of(
            "Market",slot("M",Role.MARKET_AMOUNT),"Other",slot("other",Role.FEE_AMOUNT),
            "Mgmt",slot("management",Role.FEE_AMOUNT),"Manual",slot("reg",Role.FEE_AMOUNT)),R);
        Definition tax=formula("tax","7","Tax","Pre*Tax",Map.of("Pre",slot("pre",Role.FEE_AMOUNT),"Tax",slot("rTax",Role.RATE_RATIO)),R);
        Definition total=sum("total","8","Total",List.of("pre","tax"));
        List<Definition> defs=List.of(total,tax,pre,management,other,b,a,reg);
        Plan p=plan(specs,defs);
        ok(p.ordered().stream().map(Definition::id).toList().equals(List.of("a","b","other","management","reg","pre","tax","total")));
        ok(p.dependencies().get("other").equals(List.of("a","b")));
        ok(p.dependencies().get("management").equals(List.of("B","other","rG")));
        var values=Map.of("B",val("B",Role.BASE_AMOUNT,"0.5"),"M",val("M",Role.MARKET_AMOUNT,"10"),
            "rA",val("rA",Role.RATE_RATIO,"0.01"),"rG",val("rG",Role.RATE_RATIO,"0.1"),
            "rTax",val("rTax",Role.RATE_RATIO,"0.09"),"manual",val("manual",Role.FEE_AMOUNT,"0.005"));
        FeeExecutionPlan.Result result=engine.evaluate(p,p.sha256(),values);
        ok(fee(result,"a").unrounded().equals("0.005"));
        ok(fee(result,"a").amount().equals("0.01"));
        ok(fee(result,"b").amount().equals("0.01"));
        ok(fee(result,"other").amount().equals("0.02"));
        ok(fee(result,"management").unrounded().equals("0.052"));
        ok(fee(result,"management").amount().equals("0.05"));
        ok(fee(result,"reg").amount().equals("0.01"));
        ok(fee(result,"pre").amount().equals("10.08"));
        ok(fee(result,"tax").unrounded().equals("0.9072"));
        ok(fee(result,"tax").amount().equals("0.91"));
        ok(fee(result,"total").amount().equals("10.99"));
        ok(fee(result,"other").operation().equals("CHILDREN_SUM"));
        ok(fee(result,"management").expressionSteps().size()==2);
        ok(fee(result,"management").expressionSteps().stream().allMatch(s -> s.executor().equals("QLEXPRESS_4_1_4")));
        ok(fee(result,"reg").operation().equals("EXTERNAL_AMOUNT"));
        ok(fee(result,"other").dependencies().get(0).evidenceRef().equals("PLAN_NODE:a"));
        ok(fee(result,"a").dependencies().get(0).evidenceSha256().equals(DIGEST));
        ok(result.planSha256().equals(p.sha256())&&result.inputSha256().matches("[0-9a-f]{64}"));
        ok(!result.adoptionAllowed()&&!result.calculationAllowed()&&!result.issueAllowed());
        ok(engine.evaluate(p,p.sha256(),values).equals(result));

        var reversed=new ArrayList<>(defs);Collections.reverse(reversed);
        var reversedInputs=new ArrayList<>(specs);Collections.reverse(reversedInputs);
        ok(plan(reversedInputs,reversed).sha256().equals(p.sha256()));
        var changedValues=new HashMap<>(values);changedValues.put("M",val("M",Role.MARKET_AMOUNT,"20"));
        var r2=engine.evaluate(p,p.sha256(),changedValues);
        ok(!r2.inputSha256().equals(result.inputSha256()));
        ok(fee(r2,"other").equals(fee(result,"other")));
        ok(fee(r2,"management").equals(fee(result,"management")));
        ok(fee(r2,"total").amount().equals("21.89"));
        ok(FeeExecutionPlan.affectedBy(p,p.sha256(),Set.of("M")).equals(List.of("pre","tax","total")));
        ok(FeeExecutionPlan.affectedBy(p,p.sha256(),Set.of("rA")).equals(List.of("a","b","other","management","pre","tax","total")));
        ok(FeeExecutionPlan.affectedBy(p,p.sha256(),Set.of("reg")).equals(List.of("reg","pre","tax","total")));
        ok(FeeExecutionPlan.affectedBy(p,p.sha256(),Set.of()).isEmpty());
        changedValues.put("M",val("M",Role.MARKET_AMOUNT,"10.0"));
        ok(!engine.evaluate(p,p.sha256(),changedValues).inputSha256().equals(result.inputSha256()));

        // Freeze mutable caller-owned tree lists and include their order in identity.
        var childList=new ArrayList<>(List.of("a","b"));
        var modified=new ArrayList<>(defs);modified.set(modified.indexOf(other),sum("other","3","Other",childList));
        Plan frozen=plan(specs,modified);
        childList.clear(); modified.clear();
        ok(frozen.sha256().equals(p.sha256()));
        ok(engine.evaluate(frozen,frozen.sha256(),values).equals(result));
        var reorderedChildren=new ArrayList<>(defs);reorderedChildren.set(reorderedChildren.indexOf(other),sum("other","3","Other",List.of("b","a")));
        ok(!plan(specs,reorderedChildren).sha256().equals(p.sha256()));
        var changedPolicy=new ArrayList<>(defs);
        changedPolicy.set(changedPolicy.indexOf(a),new Definition(a.id(),a.sourceId(),a.feeCode(),a.baseType(),a.reviewRef(),a.operation(),E));
        ok(!plan(specs,changedPolicy).sha256().equals(p.sha256()));
        Plan exactPlan=plan(specs,changedPolicy);
        ok(fee(engine.evaluate(exactPlan,exactPlan.sha256(),values),"a").amount().equals("0.005"));

        reject(()->engine.evaluate(p,"f".repeat(64),values),"PLAN_FINGERPRINT_MISMATCH");
        reject(()->FeeExecutionPlan.affectedBy(p,p.sha256(),Set.of("missing")),"UNKNOWN_CHANGED_VALUE");
        var missing=new HashMap<>(values);missing.remove("B");
        reject(()->engine.evaluate(p,p.sha256(),missing),"EXTERNAL_INPUT_SET_MISMATCH");
        var wrongRole=new HashMap<>(values);wrongRole.put("B",val("B",Role.MARKET_AMOUNT,"1"));
        reject(()->engine.evaluate(p,p.sha256(),wrongRole),"EXTERNAL_INPUT_IDENTITY_MISMATCH");
        var wrongRef=new HashMap<>(values);wrongRef.put("B",new ExternalValue(Role.BASE_AMOUNT,"1","other",DIGEST));
        reject(()->engine.evaluate(p,p.sha256(),wrongRef),"EXTERNAL_INPUT_IDENTITY_MISMATCH");
        var wrongHash=new HashMap<>(values);wrongHash.put("B",new ExternalValue(Role.BASE_AMOUNT,"1","evidence:B","bad"));
        reject(()->engine.evaluate(p,p.sha256(),wrongHash),"EXTERNAL_INPUT_IDENTITY_MISMATCH");
        var badValue=new HashMap<>(values);badValue.put("rTax",val("rTax",Role.RATE_RATIO,"NaN"));
        reject(()->engine.evaluate(p,p.sha256(),badValue),"DECIMAL_TEXT_REQUIRED");
        reject(()->plan(specs,with(defs,a)),"DUPLICATE_VALUE_ID");
        reject(()->plan(specs,with(defs,sum("extra","1","Other2",List.of("a")))),"DUPLICATE_SOURCE_RULE");
        reject(()->plan(specs,with(defs,sum("extra","9","Extra",List.of("a")))),"MULTIPLE_FEE_TREE_PARENTS");
        reject(()->plan(specs,with(defs,sum("extra","9","Extra",List.of("extra")))),"SELF_DEPENDENCY");
        reject(()->plan(specs,with(defs,sum("extra","9","Extra",List.of("M")))),"CHILD_MUST_BE_COMPUTED_FEE");
        reject(()->plan(List.of(),List.of(sum("x","1","X",List.of("y")),sum("y","2","Y",List.of("x")))),"DEPENDENCY_CYCLE");
        reject(()->plan(List.of(),List.of(sum("x","1","X",List.of("y","y")),sum("y","2","Y",List.of("x")))),"DUPLICATE_CHILD");
        reject(()->plan(List.of(),List.of(formula("x","1","X","Val",Map.of("Val",slot("unknown",Role.FEE_AMOUNT)),R))),"UNKNOWN_DEPENDENCY");
        reject(()->plan(List.of(input("v",Role.RATE_RATIO)),List.of(formula("x","1","X","Val",Map.of("Val",slot("v",Role.BASE_AMOUNT)),R))),"DEPENDENCY_ROLE_MISMATCH");
        reject(()->plan(List.of(input("v",Role.BASE_AMOUNT)),List.of(manual("x","1","X","v"))),"MANUAL_AMOUNT_INPUT_REQUIRED");
        reject(()->plan(List.of(input("x",Role.FEE_AMOUNT)),List.of(manual("x","1","X","x"))),"DUPLICATE_VALUE_ID");
        reject(()->plan(List.of(input("v",Role.FEE_AMOUNT),input("unused",Role.BASE_AMOUNT)),List.of(manual("x","1","X","v"))),"UNUSED_EXTERNAL_SPEC");
        reject(()->plan(specs,with(defs,new Definition("bad","9","Bad","1","review:bad",a.operation(),R))),"FORMULA_SOURCE_MISMATCH");
        reject(()->plan(specs,with(defs,new Definition("bad","9","Bad","0","review:bad",new ChildrenSum(List.of("a")),null))),"EXPLICIT_AMOUNT_POLICY_REQUIRED");
        reject(()->plan(specs,with(defs,new Definition("bad","9","Bad","0","review:bad",new ChildrenSum(List.of("a")),new Rounded(9,RoundPolicy.HALF_UP)))),"EXPLICIT_AMOUNT_POLICY_REQUIRED");
        reject(()->FeeExecutionPlan.compile(new Context(CTX.profile(),REV,"d".repeat(40),DIGEST,CTX.precisionPolicyVersion()),specs,defs),"FORMULA_SOURCE_MISMATCH");
        Definition basisRule=formula("x","1","X","Base",Map.of("Base",slot("B",Role.BASE_AMOUNT)),R);
        CompiledRule basis=((Formula)basisRule.operation()).rule();
        var basisSpecs=List.of(input("B",Role.BASE_AMOUNT));
        reject(()->plan(basisSpecs,List.of(new Definition("x","1","X","1","review:x",
            new RateOnBasis(basis,RateDisposition.APPLIED,"unknown"),R))),"RATE_RATIO_INPUT_REQUIRED");
        reject(()->plan(basisSpecs,List.of(new Definition("x","1","X","1","review:x",
            new RateOnBasis(basis,RateDisposition.NOT_COUNTED,"rate"),R))),"NOT_COUNTED_RATIO_FORBIDDEN");
        reject(()->plan(basisSpecs,List.of(new Definition("x","1","X","1","review:x",
            new RateOnBasis(basis,null,null),R))),"RATE_DISPOSITION_REQUIRED");
        Definition rateBasis=formula("x","1","X","Base*X",Map.of("Base",slot("B",Role.BASE_AMOUNT),"X",slot("rate",Role.RATE_RATIO)),R);
        reject(()->plan(List.of(input("B",Role.BASE_AMOUNT),input("rate",Role.RATE_RATIO)),
            List.of(new Definition("x","1","X","1","review:x",new RateOnBasis(
                ((Formula)rateBasis.operation()).rule(),RateDisposition.APPLIED,"rate"),R))),"BASIS_MUST_BE_AMOUNT_ONLY");
        ok(p.numericEnvelope().equals("DEFAULT"));
        var tooMany=new ArrayList<Definition>();
        for(int i=0;i<65;i++)tooMany.add(a);
        reject(()->plan(specs,tooMany),"GRAPH_BUDGET");
        System.out.println("WCP-FEE-EXECUTION-PLAN PASS "+count+" assertions (synthetic DAG; not industry dispatch, adoption or host integration)");
    }
}
