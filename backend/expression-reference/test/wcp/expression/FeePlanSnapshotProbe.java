package wcp.expression;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import wcp.calculation.OrdinaryFeeReference;
import wcp.calculation.OrdinaryFeeReference.Input;
import wcp.calculation.OrdinaryFeeReference.Rate;
import wcp.calculation.OrdinaryFeeReference.RateState;

import static wcp.expression.FeePlanSnapshot.*;
import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.TypedExpressionReference.Role;

public final class FeePlanSnapshotProbe {
    private static final String REV="a".repeat(40);
    private static int count;
    private static void ok(boolean yes){if(!yes)throw new AssertionError("SNAPSHOT_CHECK_"+(count+1));count++;}
    private static void reject(Runnable action,String code){
        try{action.run();throw new AssertionError("UNEXPECTED_ACCEPT_"+code);}
        catch(IllegalArgumentException e){ok(code.equals(e.getMessage()));}
    }
    private static String hash(byte[] b){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}
        catch(Exception e){throw new IllegalStateException(e);}
    }
    private static Artifact repack(byte[] raw){return fromBytes(raw,hash(raw));}
    private static List<Rate> rates(boolean countedZero){
        return List.of(new Rate("Aqwm",RateState.APPLIED,"1.50"),
            new Rate("Lssg",RateState.APPLIED,"1.20"),new Rate("Dyjye",RateState.APPLIED,"1.27"),
            new Rate("Cldy",RateState.APPLIED,"0.22"),new Rate("Sgfz",RateState.APPLIED,"1.03"),
            new Rate("Sgjtc",RateState.APPLIED,"0.52"),
            countedZero?new Rate("Whgctc",RateState.APPLIED,"0"):new Rate("Whgctc",RateState.NOT_COUNTED,null),
            new Rate("Qygl",RateState.APPLIED,"6.57"),new Rate("Lr",RateState.APPLIED,"7"),
            new Rate("ShbxZfgjj",RateState.APPLIED,"1.60"),new Rate("Sj",RateState.APPLIED,"9"));
    }
    private static Input input(String market,boolean countedZero){
        return new Input("100000",market,"1",2,rates(countedZero),"0","0","0");
    }
    private record Archive(Artifact plan,Artifact input,Pins pins,Execution execution){}
    private static Archive archive(Input in,String run){
        var p=OrdinaryFeeDagReference.prepare(in);
        Artifact plan=freezePlan(p.plan()),input=freezeInputs(p.plan(),p.values());
        Pins pins=new Pins(run,"reference:test-scope",REV,p.plan().sha256(),
            FeeExecutionPlan.inputFingerprint(p.plan(),p.values()),plan.sha256(),input.sha256());
        return new Archive(plan,input,pins,execute(plan,input,pins));
    }
    private static FeeTrace fee(FeeExecutionPlan.Result result,String id){
        return result.fees().stream().filter(x->x.id().equals(id)).findFirst().orElseThrow();
    }
    private static byte[] replace(byte[] raw,String from,String to){
        byte[] f=from.getBytes(StandardCharsets.UTF_8),t=to.getBytes(StandardCharsets.UTF_8);
        if(f.length!=t.length)throw new AssertionError("TEST_REPLACEMENT_LENGTH");
        outer: for(int i=0;i<=raw.length-f.length;i++){
            for(int j=0;j<f.length;j++)if(raw[i+j]!=f[j])continue outer;
            byte[] copy=raw.clone();System.arraycopy(t,0,copy,i,t.length);return copy;
        }
        throw new AssertionError("TEST_FIELD_NOT_FOUND");
    }
    private static Pins withPlan(Pins p,Artifact plan){
        return new Pins(p.runId(),p.scopeRef(),p.executorRevision(),p.planSha256(),p.inputSha256(),plan.sha256(),p.inputArtifactSha256());
    }

    public static void main(String[] args)throws Exception {
        if(args.length==2&&args[0].equals("--write")){
            writeFixture(Path.of(args[1]));return;
        }
        if(args.length==2&&args[0].equals("--reopen")){
            reopenFixture(Path.of(args[1]));return;
        }
        if(args.length!=0)throw new IllegalArgumentException("PROBE_ARGUMENTS");
        Archive a=archive(input("120000",false),"run:old");
        var p=restorePlan(a.plan(),a.pins().planArtifactSha256(),a.pins().planSha256());
        var values=restoreInputs(p,a.input(),a.pins().inputArtifactSha256(),a.pins().inputSha256());
        var result=a.execution().result();
        Artifact receipt=a.execution().receipt();
        ok(freezePlan(p).equals(a.plan()));
        ok(freezeInputs(p,values).equals(a.input()));
        ok(p.numericEnvelope().equals("ORDINARY_REFERENCE"));
        ok(result.equals(new OrdinaryFeeDagReference().calculate(input("120000",false))));
        ok(fee(result,"REFERENCE_BUILD_FEE").amount().equals("154970.99"));
        ok(result.fees().size()==16);
        ok(inspect(receipt,receipt.sha256(),a.pins()).equals(result));
        ok(replay(a.plan(),a.input(),receipt,receipt.sha256(),a.pins()).equals(result));
        ok(execute(a.plan(),a.input(),a.pins()).receipt().equals(receipt));
        ok(!result.adoptionAllowed()&&!result.calculationAllowed()&&!result.issueAllowed());
        ok(!receipt.toString().contains(receipt.base64()));
        ok(p.ordered().stream().map(Definition::id).toList().equals(result.fees().stream().map(FeeTrace::id).toList()));
        ok(FeeExecutionPlan.affectedBy(p,p.sha256(),Set.of("M")).equals(List.of("SqJaf","Sj","REFERENCE_BUILD_FEE")));
        List<ExternalSpec> specs=new ArrayList<>(p.inputs().values());Collections.reverse(specs);
        List<Definition> defs=new ArrayList<>(p.ordered());Collections.reverse(defs);
        ok(freezePlan(FeeExecutionPlan.compile(p.context(),specs,defs,TypedExpressionReference.NumericEnvelope.ORDINARY_REFERENCE)).equals(a.plan()));
        var reverse=new LinkedHashMap<String,ExternalValue>();
        var ids=new ArrayList<>(values.keySet());Collections.reverse(ids);
        ids.forEach(id->reverse.put(id,values.get(id)));
        ok(freezeInputs(p,reverse).equals(a.input()));reverse.clear();
        ok(restoreInputs(p,a.input(),a.input().sha256(),a.pins().inputSha256()).equals(values));
        try{values.clear();throw new AssertionError("MUTABLE_INPUTS");}
        catch(UnsupportedOperationException e){ok(true);}
        Archive newer=archive(input("140000",false),"run:new");
        ok(newer.plan().equals(a.plan()));
        ok(!newer.input().equals(a.input()));
        ok(!newer.execution().receipt().equals(receipt));
        ok(fee(newer.execution().result(),"REFERENCE_BUILD_FEE").amount().equals("176770.99"));
        ok(fee(replay(a.plan(),a.input(),receipt,receipt.sha256(),a.pins()),"REFERENCE_BUILD_FEE").amount().equals("154970.99"));
        Archive zero=archive(input("120000",true),"run:zero");
        ok(fee(zero.execution().result(),"REFERENCE_BUILD_FEE").amount().equals("154970.99"));
        ok(!zero.plan().equals(a.plan()));
        ok(fee(zero.execution().result(),"Whgctc").rateDisposition().equals("APPLIED"));
        ok(fee(result,"Whgctc").rateDisposition().equals("NOT_COUNTED"));
        reject(()->restorePlan(a.plan(),"f".repeat(64),p.sha256()),"SNAPSHOT_DIGEST_MISMATCH");
        reject(()->restorePlan(a.plan(),a.plan().sha256(),"f".repeat(64)),"SNAPSHOT_PLAN_IDENTITY");
        reject(()->restorePlan(a.input(),a.input().sha256(),p.sha256()),"SNAPSHOT_VERSION_OR_KIND");
        reject(()->restoreInputs(p,newer.input(),a.input().sha256(),a.pins().inputSha256()),"SNAPSHOT_DIGEST_MISMATCH");
        reject(()->restoreInputs(p,newer.input(),newer.input().sha256(),a.pins().inputSha256()),"SNAPSHOT_INPUT_IDENTITY");
        reject(()->inspect(receipt,"f".repeat(64),a.pins()),"SNAPSHOT_DIGEST_MISMATCH");
        reject(()->inspect(receipt,receipt.sha256(),newer.pins()),"SNAPSHOT_RUN_IDENTITY");
        Pins newRevision=new Pins(a.pins().runId(),a.pins().scopeRef(),"b".repeat(40),a.pins().planSha256(),
            a.pins().inputSha256(),a.pins().planArtifactSha256(),a.pins().inputArtifactSha256());
        reject(()->inspect(receipt,receipt.sha256(),newRevision),"SNAPSHOT_RUN_IDENTITY");
        reject(()->execute(a.plan(),a.input(),new Pins("run:x","scope:x","latest",p.sha256(),a.pins().inputSha256(),
            a.plan().sha256(),a.input().sha256())),"SNAPSHOT_PINS_REQUIRED");
        var incomplete=new HashMap<>(values);incomplete.remove("B");
        reject(()->freezeInputs(p,incomplete),"EXTERNAL_INPUT_SET_MISMATCH");
        var invalid=new HashMap<>(values);invalid.put("B",new ExternalValue(Role.RATE_RATIO,"1","author-input:B","c".repeat(64)));
        reject(()->freezeInputs(p,invalid),"EXTERNAL_INPUT_IDENTITY_MISMATCH");
        byte[] raw=verifiedBytes(a.plan(),a.plan().sha256());
        raw[0]=127;
        ok(freezePlan(p).equals(a.plan()));
        reject(()->restorePlan(repack(raw),hash(raw),p.sha256()),"SNAPSHOT_FIELD");
        byte[] original=verifiedBytes(a.plan(),a.plan().sha256());
        byte[] trailing=Arrays.copyOf(original,original.length+1);
        reject(()->restorePlan(repack(trailing),hash(trailing),p.sha256()),"SNAPSHOT_TRAILING_BYTES");
        byte[] truncated=Arrays.copyOf(original,original.length-1);
        reject(()->restorePlan(repack(truncated),hash(truncated),p.sha256()),"SNAPSHOT_TRUNCATED");
        byte[] unknownVersion=replace(original,"WCP-FEE-SNAPSHOT-1","WCP-FEE-SNAPSHOT-9");
        reject(()->restorePlan(repack(unknownVersion),hash(unknownVersion),p.sha256()),"SNAPSHOT_VERSION_OR_KIND");
        byte[] modifiedFormula=replace(original,"B+Qtzj","M+Qtzj");
        Artifact badFormula=repack(modifiedFormula);
        reject(()->execute(badFormula,a.input(),withPlan(a.pins(),badFormula)),"SOURCE_EXPRESSION_MISMATCH");
        byte[] wideContext=replace(original,"SYNTHETIC.ORDINARY.REFERENCE","SYNTHETIC.ORDINARY.REFERENCF");
        reject(()->restorePlan(repack(wideContext),hash(wideContext),p.sha256()),"SNAPSHOT_WIDE_CONTEXT_FORBIDDEN");
        reject(()->verifiedBytes(new Artifact(a.plan().sha256(),"!"),a.plan().sha256()),"SNAPSHOT_ENCODING");
        reject(()->verifiedBytes(new Artifact(a.plan().sha256(),"A".repeat(4*((MAX_BYTES+2)/3)+1)),a.plan().sha256()),"SNAPSHOT_SIZE");
        reject(()->fromBytes(original,"d".repeat(64)),"SNAPSHOT_DIGEST_MISMATCH");

        byte[] receiptBytes=verifiedBytes(receipt,receipt.sha256());
        byte[] changed=replace(receiptBytes,"154970.99","154970.98");
        Artifact altered=repack(changed);
        // A supplied new hash is not a signature. Inspection can only show
        // pinned archived bytes; actual replay must catch even this change.
        ok(!inspect(altered,altered.sha256(),a.pins()).equals(result));
        reject(()->replay(a.plan(),a.input(),altered,altered.sha256(),a.pins()),"SNAPSHOT_REPLAY_DIFFERENCE");
        reject(()->inspect(altered,receipt.sha256(),a.pins()),"SNAPSHOT_DIGEST_MISMATCH");
        ok(fromBytes(receiptBytes,receipt.sha256()).equals(receipt));

        // The original generic envelope stays narrow and supports exact/manual
        // nodes independently of the ordinary author namespace.
        Context ctx=new Context("SYNTHETIC.SNAPSHOT",REV,"b".repeat(40),"c".repeat(64),"precision:test");
        Plan generic=FeeExecutionPlan.compile(ctx,List.of(new ExternalSpec("x",Role.FEE_AMOUNT,"source:x")),
            List.of(new Definition("manual","1","Manual","-1","review:manual",new ExternalAmount("x"),new Exact())));
        Map<String,ExternalValue> gx=Map.of("x",new ExternalValue(Role.FEE_AMOUNT,"1.005","source:x","d".repeat(64)));
        Artifact gp=freezePlan(generic),gi=freezeInputs(generic,gx);
        Pins gpin=new Pins("run:generic","scope:generic",REV,generic.sha256(),FeeExecutionPlan.inputFingerprint(generic,gx),gp.sha256(),gi.sha256());
        Execution ge=execute(gp,gi,gpin);
        ok(ge.result().fees().get(0).amount().equals("1.005"));
        ok(ge.result().fees().get(0).scale()==null);
        ok(replay(gp,gi,ge.receipt(),ge.receipt().sha256(),gpin).equals(ge.result()));
        System.out.println("WCP-FEE-SNAPSHOT PASS "+count+" assertions (reference archive only, no production storage or approval)");
    }

    // Actual temp-files and separate JVM reopen in check.sh. The pin file is
    // an author fixture, not a substitute for independently trusted metadata.
    private static void writeFixture(Path dir)throws Exception {
        Files.createDirectory(dir);
        Archive a=archive(input("120000",false),"run:disk");
        Artifact receipt=a.execution().receipt();
        for(var e:Map.of("plan.bin",a.plan(),"inputs.bin",a.input(),"receipt.bin",receipt).entrySet())
            Files.write(dir.resolve(e.getKey()),verifiedBytes(e.getValue(),e.getValue().sha256()),StandardOpenOption.CREATE_NEW);
        Pins p=a.pins();
        Files.writeString(dir.resolve("pins.txt"),String.join("\n",p.runId(),p.scopeRef(),p.executorRevision(),
            p.planSha256(),p.inputSha256(),p.planArtifactSha256(),p.inputArtifactSha256(),receipt.sha256())+"\n",
            StandardCharsets.UTF_8,StandardOpenOption.CREATE_NEW);
        System.out.println("WCP-FEE-SNAPSHOT FIXTURE_WRITTEN");
    }
    private static void reopenFixture(Path dir)throws Exception {
        List<String> p=Files.readAllLines(dir.resolve("pins.txt"),StandardCharsets.UTF_8);
        ok(p.size()==8);
        Pins pins=new Pins(p.get(0),p.get(1),p.get(2),p.get(3),p.get(4),p.get(5),p.get(6));
        Artifact plan=fromBytes(Files.readAllBytes(dir.resolve("plan.bin")),p.get(5));
        Artifact inputs=fromBytes(Files.readAllBytes(dir.resolve("inputs.bin")),p.get(6));
        Artifact receipt=fromBytes(Files.readAllBytes(dir.resolve("receipt.bin")),p.get(7));
        FeeExecutionPlan.Result historical=inspect(receipt,p.get(7),pins);
        ok(historical.fees().size()==16);
        ok(fee(historical,"REFERENCE_BUILD_FEE").amount().equals("154970.99"));
        ok(replay(plan,inputs,receipt,p.get(7),pins).equals(historical));
        ok(!historical.adoptionAllowed()&&!historical.calculationAllowed()&&!historical.issueAllowed());
        System.out.println("WCP-FEE-SNAPSHOT REOPEN_NEW_JVM PASS "+count+" assertions");
    }
}
