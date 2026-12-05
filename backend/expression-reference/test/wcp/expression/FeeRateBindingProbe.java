package wcp.expression;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import wcp.calculation.RateCandidateReference.Cell;
import wcp.calculation.RateCandidateReference.Key;
import wcp.calculation.RateCandidateReference.Status;
import wcp.expression.FeeRateBinding.Binding;
import static wcp.expression.FeeRateBinding.*;
import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.FeePlanSnapshot.*;
import static wcp.expression.ControlledFeeExpression.*;
import static wcp.expression.TypedExpressionReference.*;

public final class FeeRateBindingProbe {
    private static int count;
    private static final String REV="a".repeat(40),BLOB="b".repeat(40),DIGEST="c".repeat(64);
    private static final Context CTX=new Context("SYNTHETIC.RATE.BIND",REV,BLOB,DIGEST,"precision:reference");
    private static final CatalogIdentity CAT=new CatalogIdentity("synthetic/rates",REV,"SYNTHETIC-FL","rate:v1",DIGEST);
    private static final Rounded ROUND=new Rounded(2,RoundPolicy.HALF_UP);
    private static void ok(boolean b){if(!b)throw new AssertionError("RATE_BIND_CHECK_"+(count+1));count++;}
    private static void reject(Runnable r,String code){
        try{r.run();throw new AssertionError("UNEXPECTED_ACCEPT_"+code);}
        catch(IllegalArgumentException e){ok(code.equals(e.getMessage()));}
    }
    private static String hash(String s){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
        .digest(s.getBytes(StandardCharsets.UTF_8)));}catch(Exception e){throw new IllegalStateException(e);}}
    private static Key key(String fee,String region,String distance){return new Key(CAT.standardId(),"P-"+fee,fee,"类别一","标准",distance,region,"");}
    private static CompiledRule expression(String source,String code,String text,Map<String,Slot> slots){
        return ControlledFeeExpression.compile(new SourceRule(CTX.profile(),BLOB,source,code,"1",hash(text)),text,slots);
    }
    private static Plan plan(boolean off){
        var inputs=new ArrayList<ExternalSpec>(List.of(new ExternalSpec("B",Role.BASE_AMOUNT,"amount:B")));
        if(!off)inputs.add(new ExternalSpec("rA",Role.RATE_RATIO,"rate:A"));
        inputs.add(new ExternalSpec("rTax",Role.RATE_RATIO,"rate:Tax"));
        Definition a=new Definition("a","1","A","1","review:a",
            new RateOnBasis(expression("1","A","Base",Map.of("Base",new Slot("B",Role.BASE_AMOUNT))),
                off?RateDisposition.NOT_COUNTED:RateDisposition.APPLIED,off?null:"rA"),ROUND);
        Definition tax=new Definition("tax","2","Tax","1","review:tax",new Formula(expression("2","Tax","A*Tax",
            Map.of("A",new Slot("a",Role.FEE_AMOUNT),"Tax",new Slot("rTax",Role.RATE_RATIO)))),ROUND);
        return FeeExecutionPlan.compile(CTX,inputs,List.of(tax,a));
    }
    private static ContextPins pins(Plan p,Artifact cat){return new ContextPins(p.sha256(),cat.sha256(),CAT,"policy:reference","scope:one");}
    private static Selection select(Artifact cat,ContextPins pins,String slot,Key key,String id,Choice choice){
        return new Selection(slot,key,id,choice,"review:decision",candidates(cat,pins,key).candidateSha256());
    }
    private static String amount(FeeExecutionPlan.Result r,String id){return r.fees().stream().filter(x->x.id().equals(id)).findFirst().orElseThrow().amount();}
    public static void main(String[] args){
        Plan p=plan(false);
        Key a=key("A","北方","近"),tax=key("Tax","北方","近");
        var cells=List.of(new Cell("a1",a,"5.00"),new Cell("a2",key("A","","近"),"8"),
            new Cell("t1",tax,"9"),new Cell("unrelated",key("Other","",""),"1"));
        Artifact cat=freezeCatalog(CAT,cells);ContextPins pins=pins(p,cat);
        var reversed=new ArrayList<>(cells);Collections.reverse(reversed);
        ok(freezeCatalog(CAT,reversed).equals(cat));
        ok(restoreCatalog(cat,cat.sha256(),CAT).cells().size()==4);
        ok(candidates(cat,pins,a).status()==Status.EXACT_WITH_WILDCARD_POLICY_REQUIRED);
        ok(candidates(cat,pins,tax).status()==Status.EXACT_REFERENCE);
        var sa=select(cat,pins,"rA",a,"a1",Choice.REVIEWED_CANDIDATE);
        var st=select(cat,pins,"rTax",tax,"t1",Choice.UNIQUE_EXACT);
        Map<String,ExternalValue> amounts=Map.of("B",new ExternalValue(Role.BASE_AMOUNT,"1000","amount:B",DIGEST));
        Binding b=bind(p,cat,pins,List.of(st,sa),amounts);
        ok(!b.adoptionAllowed()&&!b.calculationAllowed()&&!b.issueAllowed());
        ok(b.rates().size()==2&&b.rates().get(0).slotId().equals("rA"));
        ok(b.rates().get(0).selected().percentage().equals("5.00"));
        ok(b.inputs().get("rA").decimal().equals("0.05"));
        ok(b.inputs().get("rA").evidenceSha256().equals(b.rates().get(0).evidenceSha256()));
        ok(bind(p,cat,pins,List.of(sa,st),amounts).equals(b));
        var result=new FeeExecutionPlan().evaluate(p,p.sha256(),b.inputs());
        ok(amount(result,"a").equals("50.00")&&amount(result,"tax").equals("4.50"));
        var input=freezeInputs(p,b.inputs());
        String inputSha=FeeExecutionPlan.inputFingerprint(p,b.inputs());
        ok(restore(p,cat,pins,b.proof(),b.proof().sha256(),input,input.sha256(),inputSha).equals(b));

        var wildcard=select(cat,pins,"rA",a,"a2",Choice.REVIEWED_CANDIDATE);
        var w=bind(p,cat,pins,List.of(wildcard,st),amounts);
        ok(amount(new FeeExecutionPlan().evaluate(p,p.sha256(),w.inputs()),"a").equals("80.00"));
        ok(!w.proof().equals(b.proof()));
        reject(()->bind(p,cat,pins,List.of(select(cat,pins,"rA",a,"a1",Choice.UNIQUE_EXACT),st),amounts),"RATE_REVIEW_REQUIRED");
        reject(()->bind(p,cat,pins,List.of(select(cat,pins,"rA",a,"unrelated",Choice.REVIEWED_CANDIDATE),st),amounts),"RATE_SELECTED_SOURCE_NOT_CANDIDATE");
        reject(()->bind(p,cat,pins,List.of(select(cat,pins,"rA",tax,"t1",Choice.REVIEWED_CANDIDATE),st),amounts),"RATE_CONSUMER_FEE_MISMATCH");
        Key absent=key("A","南方","远");
        reject(()->bind(p,cat,pins,List.of(select(cat,pins,"rA",absent,"a1",Choice.REVIEWED_CANDIDATE),st),amounts),"RATE_NO_MATCH");
        reject(()->bind(p,cat,pins,List.of(sa),amounts),"RATE_SELECTION_SET_MISMATCH");
        reject(()->bind(p,cat,pins,List.of(sa,sa),amounts),"RATE_DUPLICATE_SELECTION");
        reject(()->bind(p,cat,pins,List.of(new Selection("rA",a,"a1",Choice.REVIEWED_CANDIDATE,"",sa.candidateSha256()),st),amounts),"RATE_SELECTION_REQUIRED");
        var direct=new HashMap<>(amounts);direct.put("rA",b.inputs().get("rA"));
        reject(()->bind(p,cat,pins,List.of(sa,st),direct),"RATE_DIRECT_VALUE_FORBIDDEN");
        reject(()->bind(p,cat,pins,List.of(sa,st),Map.of()),"EXTERNAL_INPUT_SET_MISMATCH");

        var revised=new ArrayList<>(cells);revised.set(0,new Cell("a1",a,"6"));
        Artifact cat2=freezeCatalog(CAT,revised);ContextPins pins2=pins(p,cat2);
        ok(!cat2.equals(cat));
        reject(()->bind(p,cat2,pins,List.of(sa,st),amounts),"SNAPSHOT_DIGEST_MISMATCH");
        reject(()->bind(p,cat2,pins2,List.of(sa,st),amounts),"RATE_CANDIDATES_STALE");
        var otherIdentity=new CatalogIdentity(CAT.repository(),REV,CAT.standardId(),"rate:v2",DIGEST);
        reject(()->restoreCatalog(cat,cat.sha256(),otherIdentity),"RATE_CATALOG_IDENTITY_MISMATCH");
        var scope2=new ContextPins(p.sha256(),cat.sha256(),CAT,pins.policyVersion(),"scope:two");
        reject(()->bind(p,cat,scope2,List.of(sa,st),amounts),"RATE_CANDIDATES_STALE");
        var policy2=new ContextPins(p.sha256(),cat.sha256(),CAT,"policy:other",pins.scopeRef());
        reject(()->bind(p,cat,policy2,List.of(sa,st),amounts),"RATE_CANDIDATES_STALE");
        reject(()->restore(p,cat,pins,w.proof(),b.proof().sha256(),input,input.sha256(),inputSha),"SNAPSHOT_DIGEST_MISMATCH");
        reject(()->restore(p,cat,pins,w.proof(),w.proof().sha256(),input,input.sha256(),inputSha),"RATE_BINDING_IDENTITY_MISMATCH");
        byte[] altered=verifiedBytes(b.proof(),b.proof().sha256());
        boolean replaced=false;
        for(int i=0;i+5<altered.length;i++)if(altered[i]==0&&altered[i+1]==0&&altered[i+2]==0&&altered[i+3]==2&&altered[i+4]=='a'&&altered[i+5]=='1'){
            altered[i+5]='2';replaced=true;break;
        }
        ok(replaced);
        Artifact tampered=FeePlanSnapshot.pack(altered);
        reject(()->restore(p,cat,pins,tampered,tampered.sha256(),input,input.sha256(),inputSha),"RATE_BINDING_REPLAY_MISMATCH");
        var zeroCells=List.of(new Cell("a1",a,"0.00"),new Cell("t1",tax,"9"));
        Artifact zero=freezeCatalog(CAT,zeroCells);ContextPins zp=pins(p,zero);
        Binding z=bind(p,zero,zp,List.of(select(zero,zp,"rA",a,"a1",Choice.UNIQUE_EXACT),
            select(zero,zp,"rTax",tax,"t1",Choice.UNIQUE_EXACT)),amounts);
        var zr=new FeeExecutionPlan().evaluate(p,p.sha256(),z.inputs());
        ok(amount(zr,"a").equals("0.00")&&z.inputs().containsKey("rA"));
        ok(z.rates().get(0).selected().percentage().equals("0.00"));
        Plan off=plan(true);ContextPins op=pins(off,zero);
        var offTax=select(zero,op,"rTax",tax,"t1",Choice.UNIQUE_EXACT);
        Binding ob=bind(off,zero,op,List.of(offTax),amounts);
        ok(!ob.inputs().containsKey("rA")&&ob.rates().size()==1);
        var or=new FeeExecutionPlan().evaluate(off,off.sha256(),ob.inputs());
        ok(amount(or,"a").equals("0.00")&&or.fees().get(0).rateDisposition().equals("NOT_COUNTED"));
        ok(!z.proof().equals(ob.proof()));
        reject(()->bind(off,zero,op,List.of(offTax,sa),amounts),"RATE_SELECTION_SET_MISMATCH");
        reject(()->bind(off,zero,zp,List.of(offTax),amounts),"RATE_PLAN_IDENTITY_MISMATCH");

        var duplicateExact=List.of(new Cell("a1",a,"5"),new Cell("a2",a,"7"),new Cell("t1",tax,"9"));
        Artifact dup=freezeCatalog(CAT,duplicateExact);ContextPins dp=pins(p,dup);
        ok(candidates(dup,dp,a).status()==Status.AMBIGUOUS_EXACT);
        reject(()->bind(p,dup,dp,List.of(select(dup,dp,"rA",a,"a1",Choice.UNIQUE_EXACT),
            select(dup,dp,"rTax",tax,"t1",Choice.UNIQUE_EXACT)),amounts),"RATE_REVIEW_REQUIRED");
        ok(bind(p,dup,dp,List.of(select(dup,dp,"rA",a,"a2",Choice.REVIEWED_CANDIDATE),
            select(dup,dp,"rTax",tax,"t1",Choice.UNIQUE_EXACT)),amounts).inputs().get("rA").decimal().equals("0.07"));
        reject(()->freezeCatalog(CAT,List.of(cells.get(0),cells.get(0))),"DUPLICATE_OR_INVALID_RATE_SOURCE");
        reject(()->freezeCatalog(CAT,List.of(new Cell("bad",a,"1e2"))),"INVALID_REFERENCE_PERCENTAGE");
        reject(()->freezeCatalog(CAT,List.of(new Cell("bad",new Key("OTHER","P","A","T","R","","",""),"1"))),"RATE_CATALOG_STANDARD_MISMATCH");

        // Multiple fee consumers of a ratio are intentionally outside v1.
        var shared=FeeExecutionPlan.compile(CTX,List.of(new ExternalSpec("B",Role.BASE_AMOUNT,"amount:B"),
            new ExternalSpec("rA",Role.RATE_RATIO,"rate:A")),List.of(p.ordered().get(0),
            new Definition("other","3","Other","1","review:other",new RateOnBasis(expression("3","Other","Base",
                Map.of("Base",new Slot("B",Role.BASE_AMOUNT))),RateDisposition.APPLIED,"rA"),ROUND)));
        reject(()->bind(shared,cat,pins(shared,cat),List.of(),amounts),"RATE_SHARED_SLOT_UNSUPPORTED");
        System.out.println("WCP-FEE-RATE-BINDING PASS "+count+" assertions (explicit reference candidates; no industry policy or adoption)");
    }
}
