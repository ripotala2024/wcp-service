package wcp.expression;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.FeePlanSnapshot.*;
import wcp.expression.FeeRateBinding.ContextPins;
import wcp.expression.FeeRateBinding.Selection;
import wcp.expression.FeeRateBinding.BoundRate;

/**
 * Reference-only execution entry: complete pinned dependency closure, actual
 * calculation, verified local archives, then publish the immutable manifest.
 * A manifest is identified by content hash, NOT by a mutable run-id index.
 * No activation, business writes, production authority, GC or transaction claim.
 */
public final class RateBoundFeeRun {
    public static final String VERSION="WCP-RATE-BOUND-RUN-1";
    private final LocalFeeSnapshotStore store;
    public RateBoundFeeRun(LocalFeeSnapshotStore store){this.store=Objects.requireNonNull(store);}

    public record Locator(String manifestSha256,String runId,String scopeRef,String executorRevision){}
    public record Manifest(Pins executionPins,ContextPins ratePins,String rateProofSha256,String receiptSha256){}
    public record Historical(Locator locator,Manifest manifest,List<BoundRate> rateEvidence,FeeExecutionPlan.Result result,
                             boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed){}
    private record Loaded(Manifest manifest,Artifact plan,Artifact input,Artifact receipt,
                          FeeRateBinding.Binding binding,FeeExecutionPlan.Result result){}

    /**
     * The plan and catalog must already be stored under independently pinned
     * artifact digests. Non-rate inputs cannot override rate slots. A failure
     * before publication returns no successful run locator. Unreferenced CAS
     * artifacts left by I/O failure are retained; never delete shared evidence.
     */
    public Historical execute(String runId,String executorRevision,String planArtifactSha256,ContextPins ratePins,
                              List<Selection> selections,Map<String,ExternalValue> nonRates)throws IOException{
        require(ref(runId)&&revision(executorRevision)&&digest(planArtifactSha256),"RUN_IDENTITY_REQUIRED");
        FeeRateBinding.validatePins(ratePins);
        Artifact planArtifact=store.read(planArtifactSha256);
        Plan plan=restorePlan(planArtifact,planArtifactSha256,ratePins.planSha256());
        Artifact catalog=store.read(ratePins.catalogSha256());
        var binding=FeeRateBinding.bind(plan,catalog,ratePins,selections,nonRates);
        Artifact input=freezeInputs(plan,binding.inputs());
        Pins pins=new Pins(runId,ratePins.scopeRef(),executorRevision,plan.sha256(),
            FeeExecutionPlan.inputFingerprint(plan,binding.inputs()),planArtifactSha256,input.sha256());
        Execution execution=FeePlanSnapshot.execute(planArtifact,input,pins);
        Manifest manifest=new Manifest(pins,ratePins,binding.proof().sha256(),execution.receipt().sha256());
        Artifact artifact=encode(manifest);
        Locator locator=new Locator(artifact.sha256(),runId,ratePins.scopeRef(),executorRevision);

        // No disk writes for invalid selection or failed arithmetic. After a
        // successful calculation, publish dependencies before the manifest.
        store.put(binding.proof());store.put(input);store.put(execution.receipt());
        Loaded reopened=load(manifest);
        require(reopened.result().equals(execution.result())&&reopened.binding().equals(binding),"RUN_READBACK_MISMATCH");
        store.put(artifact);
        return inspect(locator);
    }

    /** Verify actual persisted dependency closure and read the archived trace.
     * No fee arithmetic is executed. Current compatible decoder/compiler is
     * required. A different external executor revision is not a rewrite. */
    public Historical inspect(Locator locator)throws IOException{
        Manifest m=readManifest(locator);
        Loaded loaded=load(m);
        return historical(locator,loaded);
    }

    /** Explicitly execute again, comparing the complete archived receipt.
     * The current revision must be independently established by the caller;
     * this metadata check is not runtime attestation or a signature. */
    public Historical replay(Locator locator,String currentExecutorRevision)throws IOException{
        Manifest m=readManifest(locator);
        require(revision(currentExecutorRevision)&&currentExecutorRevision.equals(m.executionPins().executorRevision()),
            "RUN_EXECUTOR_REVISION_MISMATCH");
        Loaded loaded=load(m);
        var calculated=FeePlanSnapshot.replay(loaded.plan(),loaded.input(),loaded.receipt(),m.receiptSha256(),m.executionPins());
        require(calculated.equals(loaded.result()),"RUN_REPLAY_DIFFERENCE");
        return historical(locator,loaded);
    }
    private static Historical historical(Locator locator,Loaded loaded){
        return new Historical(locator,loaded.manifest(),loaded.binding().rates(),loaded.result(),false,false,false);
    }
    private Manifest readManifest(Locator locator)throws IOException{
        require(locator!=null&&digest(locator.manifestSha256())&&ref(locator.runId())&&ref(locator.scopeRef())
            &&revision(locator.executorRevision()),"RUN_LOCATOR_REQUIRED");
        Artifact artifact=store.read(locator.manifestSha256());
        Reader r=reader(verifiedBytes(artifact,locator.manifestSha256()),"RATE_BOUND_RUN");
        require(VERSION.equals(r.field()),"RUN_VERSION");
        Pins p=new Pins(r.field(),r.field(),r.field(),r.field(),r.field(),r.field(),r.field());
        ContextPins rates=FeeRateBinding.readPins(r);
        Manifest m=new Manifest(p,rates,r.field(),r.field());
        r.end();
        validate(m);
        require(p.runId().equals(locator.runId())&&p.scopeRef().equals(locator.scopeRef())
            &&p.executorRevision().equals(locator.executorRevision()),"RUN_LOCATOR_MISMATCH");
        require(encode(m).equals(artifact),"RUN_NON_CANONICAL");
        return m;
    }
    private Loaded load(Manifest manifest)throws IOException{
        validate(manifest);
        Pins p=manifest.executionPins();ContextPins rp=manifest.ratePins();
        Artifact plan=store.read(p.planArtifactSha256()),catalog=store.read(rp.catalogSha256());
        Artifact input=store.read(p.inputArtifactSha256()),proof=store.read(manifest.rateProofSha256());
        Artifact receipt=store.read(manifest.receiptSha256());
        Plan restored=restorePlan(plan,p.planArtifactSha256(),p.planSha256());
        var binding=FeeRateBinding.restore(restored,catalog,rp,proof,manifest.rateProofSha256(),
            input,p.inputArtifactSha256(),p.inputSha256());
        var result=FeePlanSnapshot.inspect(receipt,manifest.receiptSha256(),p);
        // Structural check only; actual amount correctness requires replay.
        List<Definition> order=restored.ordered();
        require(order.size()==result.fees().size(),"RUN_TRACE_SCOPE_MISMATCH");
        for(int i=0;i<order.size();i++){
            Definition d=order.get(i);FeeTrace f=result.fees().get(i);
            require(d.id().equals(f.id())&&d.sourceId().equals(f.sourceId())&&d.feeCode().equals(f.feeCode())
                &&d.baseType().equals(f.baseType())&&d.reviewRef().equals(f.reviewRef()),"RUN_TRACE_SCOPE_MISMATCH");
        }
        return new Loaded(manifest,plan,input,receipt,binding,result);
    }
    private static Artifact encode(Manifest m){
        validate(m);
        Pins p=m.executionPins();Writer w=header("RATE_BOUND_RUN");w.field(VERSION);
        w.fields(p.runId(),p.scopeRef(),p.executorRevision(),p.planSha256(),p.inputSha256(),p.planArtifactSha256(),p.inputArtifactSha256());
        FeeRateBinding.writePins(w,m.ratePins());w.fields(m.rateProofSha256(),m.receiptSha256());
        return pack(w.bytes());
    }
    private static void validate(Manifest m){
        require(m!=null&&m.executionPins()!=null,"RUN_MANIFEST_REQUIRED");
        Pins p=m.executionPins();
        FeeRateBinding.validatePins(m.ratePins());
        require(ref(p.runId())&&ref(p.scopeRef())&&revision(p.executorRevision())
            &&digest(p.planSha256())&&digest(p.inputSha256())&&digest(p.planArtifactSha256())&&digest(p.inputArtifactSha256())
            &&digest(m.rateProofSha256())&&digest(m.receiptSha256()),"RUN_MANIFEST_IDENTITY");
        require(p.planSha256().equals(m.ratePins().planSha256())&&p.scopeRef().equals(m.ratePins().scopeRef()),
            "RUN_DEPENDENCY_SCOPE_MISMATCH");
    }
    private static boolean ref(String s){return s!=null&&s.matches("[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}");}
    private static boolean revision(String s){return s!=null&&s.matches("[0-9a-f]{40}");}
    private static boolean digest(String s){return s!=null&&s.matches("[0-9a-f]{64}");}
    private static void require(boolean ok,String code){if(!ok)throw new IllegalArgumentException(code);}
}
