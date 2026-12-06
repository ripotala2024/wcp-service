package wcp.expression;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import wcp.calculation.RateCandidateReference.Cell;
import wcp.calculation.RateCandidateReference.Key;
import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.FeePlanSnapshot.*;
import static wcp.expression.FeeRateBinding.*;
import static wcp.expression.ControlledFeeExpression.*;
import static wcp.expression.TypedExpressionReference.Role;
import static wcp.expression.TypedExpressionReference.RoundPolicy;

public final class RateBoundFeeRunProbe {
    private static final String REV="a".repeat(40),BLOB="b".repeat(40),DIGEST="c".repeat(64);
    private static final Context CTX=new Context("SYNTHETIC.RUN",REV,BLOB,DIGEST,"precision:reference");
    private static final CatalogIdentity CAT=new CatalogIdentity("synthetic/rates",REV,"TEST-FL","rate:v1",DIGEST);
    private static final Key K=new Key("TEST-FL","P-A","A","类别","标准","近","北","");
    private static int count;
    @FunctionalInterface interface Action{void run()throws Exception;}
    private static void ok(boolean yes){if(!yes)throw new AssertionError("RUN_CHECK_"+(count+1));count++;}
    private static void reject(Action a,String code)throws Exception{
        try{a.run();throw new AssertionError("UNEXPECTED_ACCEPT_"+code);}
        catch(IllegalArgumentException e){ok(code.equals(e.getMessage()));}
    }
    private static String hash(String s){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
        .digest(s.getBytes(StandardCharsets.UTF_8)));}catch(Exception e){throw new IllegalStateException(e);}}
    private static Plan plan(){
        var expr=ControlledFeeExpression.compile(new SourceRule(CTX.profile(),BLOB,"1","A","1",hash("Base")),
            "Base",Map.of("Base",new Slot("B",Role.BASE_AMOUNT)));
        return FeeExecutionPlan.compile(CTX,List.of(new ExternalSpec("B",Role.BASE_AMOUNT,"amount:B"),
            new ExternalSpec("r",Role.RATE_RATIO,"rate:A")),
            List.of(new Definition("a","1","A","1","review:A",new RateOnBasis(expr,RateDisposition.APPLIED,"r"),
                new Rounded(2,RoundPolicy.HALF_UP))));
    }
    private record Fixture(Path dir,LocalFeeSnapshotStore store,Artifact plan,Artifact catalog,ContextPins pins,
                           Selection selection,RateBoundFeeRun service){}
    private static Fixture fixture(Path dir)throws Exception{
        Path path=Files.createDirectory(dir,PosixFilePermissions.asFileAttribute(
            PosixFilePermissions.fromString("rwx------"))).toRealPath();
        var store=new LocalFeeSnapshotStore(path);Plan p=plan();Artifact pa=freezePlan(p);
        Artifact ca=freezeCatalog(CAT,List.of(new Cell("r1",K,"5.00")));
        store.put(pa);store.put(ca);
        var pins=new ContextPins(p.sha256(),ca.sha256(),CAT,"policy:reference","scope:test");
        var select=new Selection("r",K,"r1",Choice.UNIQUE_EXACT,"review:rate",
            candidates(ca,pins,K).candidateSha256());
        return new Fixture(path,store,pa,ca,pins,select,new RateBoundFeeRun(store));
    }
    private static Map<String,ExternalValue> inputs(String value){
        return Map.of("B",new ExternalValue(Role.BASE_AMOUNT,value,"amount:B",hash(value)));
    }
    private static long files(Path p)throws Exception{try(var stream=Files.list(p)){return stream.count();}}
    private static RateBoundFeeRun.Historical execute(Fixture f,String run,String value)throws Exception{
        return f.service().execute(run,REV,f.plan().sha256(),f.pins(),List.of(f.selection()),inputs(value));
    }
    private static String amount(RateBoundFeeRun.Historical h){return h.result().fees().get(0).amount();}
    public static void main(String[] args)throws Exception{
        if(args.length!=2)throw new IllegalArgumentException("RUN_PROBE_ARGS");
        Path dir=Path.of(args[1]);
        if(args[0].equals("--write")){
            Fixture f=fixture(dir);
            var h=execute(f,"run:disk","1000");
            // The independent process receives the externally retained locator
            // through a separate fixture file, not a directory search/latest.
            var l=h.locator();
            Files.writeString(dir.resolveSibling(dir.getFileName()+".pins"),String.join("\n",
                l.manifestSha256(),l.runId(),l.scopeRef(),l.executorRevision())+"\n",StandardCharsets.UTF_8);
            System.out.println("WCP-RATE-BOUND-RUN FIXTURE_WRITTEN");
            return;
        }
        if(args[0].equals("--reopen")){
            List<String> p=Files.readAllLines(dir.resolveSibling(dir.getFileName()+".pins"),StandardCharsets.UTF_8);
            ok(p.size()==4);
            var l=new RateBoundFeeRun.Locator(p.get(0),p.get(1),p.get(2),p.get(3));
            var service=new RateBoundFeeRun(new LocalFeeSnapshotStore(dir.toRealPath()));
            var h=service.inspect(l);
            ok(amount(h).equals("50.00"));
            ok(h.rateEvidence().get(0).selected().percentage().equals("5.00"));
            ok(service.replay(l,REV).equals(h));
            ok(!h.adoptionAllowed()&&!h.calculationAllowed()&&!h.issueAllowed());
            System.out.println("WCP-RATE-BOUND-RUN REOPEN_NEW_JVM PASS "+count+" assertions");
            return;
        }
        if(!args[0].equals("--test"))throw new IllegalArgumentException("RUN_PROBE_ARGS");
        Fixture f=fixture(dir);
        ok(files(f.dir())==2);
        var stale=new Selection("r",K,"r1",Choice.UNIQUE_EXACT,"review:rate","f".repeat(64));
        reject(()->f.service().execute("run:bad",REV,f.plan().sha256(),f.pins(),List.of(stale),inputs("1000")),
            "RATE_CANDIDATES_STALE");
        reject(()->f.service().execute("run:bad",REV,f.plan().sha256(),f.pins(),List.of(),inputs("1000")),
            "RATE_SELECTION_SET_MISMATCH");
        reject(()->f.service().execute("run:bad","latest",f.plan().sha256(),f.pins(),List.of(f.selection()),inputs("1000")),
            "RUN_IDENTITY_REQUIRED");
        var invalid=new java.util.HashMap<>(inputs("1000"));
        invalid.put("r",new ExternalValue(Role.RATE_RATIO,"0.1","rate:A",DIGEST));
        reject(()->f.service().execute("run:bad",REV,f.plan().sha256(),f.pins(),List.of(f.selection()),invalid),
            "RATE_DIRECT_VALUE_FORBIDDEN");
        ok(files(f.dir())==2);
        var a=execute(f,"run:old","1000");
        ok(files(f.dir())==6);
        ok(amount(a).equals("50.00"));
        ok(a.rateEvidence().get(0).selected().sourceId().equals("r1"));
        ok(a.rateEvidence().get(0).selected().percentage().equals("5.00"));
        ok(a.result().fees().get(0).dependencies().stream().anyMatch(x->x.id().equals("r")&&
            x.evidenceSha256().equals(a.rateEvidence().get(0).evidenceSha256())));
        ok(a.manifest().executionPins().planArtifactSha256().equals(f.plan().sha256()));
        ok(a.manifest().ratePins().catalogSha256().equals(f.catalog().sha256()));
        ok(!a.adoptionAllowed()&&!a.calculationAllowed()&&!a.issueAllowed());
        ok(f.service().inspect(a.locator()).equals(a));
        ok(f.service().replay(a.locator(),REV).equals(a));
        ok(execute(f,"run:old","1000").equals(a));
        ok(files(f.dir())==6);
        byte[] oldManifest=verifiedBytes(f.store().read(a.locator().manifestSha256()),a.locator().manifestSha256());
        var b=execute(f,"run:new","2000");
        ok(amount(b).equals("100.00"));
        ok(!b.locator().manifestSha256().equals(a.locator().manifestSha256()));
        ok(b.manifest().executionPins().planArtifactSha256().equals(a.manifest().executionPins().planArtifactSha256()));
        ok(!b.manifest().executionPins().inputSha256().equals(a.manifest().executionPins().inputSha256()));
        ok(java.util.Arrays.equals(oldManifest,verifiedBytes(f.store().read(a.locator().manifestSha256()),a.locator().manifestSha256())));
        ok(f.service().replay(a.locator(),REV).equals(a));
        var l=a.locator();
        reject(()->f.service().inspect(new RateBoundFeeRun.Locator(l.manifestSha256(),l.runId(),"scope:other",REV)),
            "RUN_LOCATOR_MISMATCH");
        reject(()->f.service().inspect(new RateBoundFeeRun.Locator(l.manifestSha256(),"run:other",l.scopeRef(),REV)),
            "RUN_LOCATOR_MISMATCH");
        reject(()->f.service().replay(l,"d".repeat(40)),"RUN_EXECUTOR_REVISION_MISMATCH");
        reject(()->f.service().inspect(new RateBoundFeeRun.Locator(f.plan().sha256(),l.runId(),l.scopeRef(),REV)),
            "SNAPSHOT_VERSION_OR_KIND");
        // New catalog with changed source rate yields a distinct closure.
        var changed=freezeCatalog(new CatalogIdentity(CAT.repository(),REV,CAT.standardId(),"rate:v2",DIGEST),
            List.of(new Cell("r1",K,"8.00")));
        f.store().put(changed);
        var cp=new ContextPins(f.pins().planSha256(),changed.sha256(),
            new CatalogIdentity(CAT.repository(),REV,CAT.standardId(),"rate:v2",DIGEST),f.pins().policyVersion(),f.pins().scopeRef());
        var cs=new Selection("r",K,"r1",Choice.UNIQUE_EXACT,"review:rate2",candidates(changed,cp,K).candidateSha256());
        var c=f.service().execute("run:rate2",REV,f.plan().sha256(),cp,List.of(cs),inputs("1000"));
        ok(amount(c).equals("80.00"));
        ok(!c.manifest().ratePins().catalogSha256().equals(a.manifest().ratePins().catalogSha256()));
        ok(f.service().inspect(a.locator()).equals(a));
        reject(()->f.service().execute("run:stale",REV,f.plan().sha256(),cp,List.of(f.selection()),inputs("1000")),
            "RATE_CANDIDATES_STALE");
        // Missing dependency cannot be silently regenerated from a live default.
        Files.delete(f.dir().resolve(a.manifest().rateProofSha256()+".wcp"));
        try{f.service().inspect(a.locator());throw new AssertionError("MISSING_DEPENDENCY_ACCEPTED");}
        catch(java.nio.file.NoSuchFileException e){ok(true);}
        System.out.println("WCP-RATE-BOUND-RUN PASS "+count+" assertions (reference CAS manifest; no production run authority)");
    }
}
