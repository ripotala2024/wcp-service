package org.jeecg.wcp.foundation.standards.application;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.MapperFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import org.jeecg.wcp.foundation.project.application.ProjectAccess;
import org.jeecg.wcp.foundation.project.application.ProjectAccess.Scope;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.standards.application.OrdinaryReferenceRunStore.Header;
import org.jeecg.wcp.foundation.standards.application.OrdinaryReferenceRunStore.Stored;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import wcp.calculation.BuildIdentity;
import wcp.calculation.OrdinaryFeeReference;
import wcp.expression.FeeExecutionPlan;
import wcp.expression.FeePlanSnapshot;
import wcp.expression.FeeRateBinding;
import wcp.expression.FeePlanSnapshot.Artifact;
import wcp.expression.FeePlanSnapshot.Pins;
import wcp.expression.OrdinaryFeeDagReference;

/**
 * Candidate host integration for the already bounded ordinary reference path.
 * Both independent kernels must agree. A saved scenario is not an adopted
 * fee selection, approved industry rule, project run, or report result.
 */
@Service
@Profile("wcp-foundation")
public class OrdinaryReferenceRunService {
    public static final String MODE="ORDINARY_REFERENCE_ARCHIVE_ONLY";
    private static final String FORMAT="WCP-ORDINARY-HOST-SCENARIO-1";
    private static final String SOURCE_FORMAT="WCP-ORDINARY-SOURCE-HOST-SCENARIO-1";
    public static final String MANUAL="EXPLICIT_SCENARIO_PERCENTAGE_ONLY",SOURCE="FIXED_SOURCE_SELECTION_ONLY";
    private static final int MAX_SOURCE_REQUEST=65536,MAX_CATALOG=2097152,MAX_PROOF=262144;
    private static final int MAX_SCENARIO=262144,MAX_INPUT=32768,MAX_PLAN=1048576,MAX_RECEIPT=2097152;
    private final ProjectAccess access;
    private final OrdinaryReferenceService ordinary;
    private final OrdinaryReferenceRunStore store;
    private final OrdinaryRateBoundReferenceService rateBound;
    private final ObjectMapper json=new ObjectMapper()
        .enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
        .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
        .enable(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
        .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
        .enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
        .enable(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY)
        .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS);

    public OrdinaryReferenceRunService(ProjectAccess access,OrdinaryReferenceService ordinary,OrdinaryReferenceRunStore store,
                                       OrdinaryRateBoundReferenceService rateBound){
        this.access=access;this.ordinary=ordinary;this.store=store;this.rateBound=rateBound;
    }
    public record Summary(String id,String evidenceKind,String executorRevision,String createdAt,String planSha256,
                          String scenarioSha256,String receiptSha256,String rateOrigin){}
    public record History(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,List<Summary> runs){}
    public record Detail(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,Summary run,
                         String inputSha256,String planArtifactSha256,String inputArtifactSha256,String rateOrigin,
                         OrdinaryReferenceService.Preview preview,FeeExecutionPlan.Result trace,boolean replayed,SourceEvidence sourceEvidence){}
    public record SourceEvidence(String sourcePayloadSha256,FeeRateBinding.CatalogIdentity catalogIdentity,String catalogSha256,
                                 String policyVersion,String rateProofSha256,List<FeeRateBinding.BoundRate> rates){}
    private record RequestIdentity(String kind,Map<String,Object> request){}
    private record Scenario(String format,String kind,Map<String,Object> request,OrdinaryReferenceService.Preview preview){}
    private record Prepared(Artifact plan,Artifact input,String planSha,String inputSha){}
    private record SourceRequestIdentity(String origin,String kind,Map<String,Object> request,String inputSha,String proofSha){}
    private record SourceScenario(String format,String kind,Map<String,Object> request,String inputSha,String proofSha,
                                  OrdinaryReferenceService.Preview preview){}
    private static Summary summary(Header h){return new Summary(h.id(),h.kind(),h.buildId(),h.createdAt(),h.planSha256(),
        h.scenarioSha256(),h.receiptSha256(),h.rateOrigin());}

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public History list(String tenant){
        var scope=access.require(tenant,false);
        return new History(MODE,false,false,false,store.list(scope).stream().map(OrdinaryReferenceRunService::summary).toList());
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Detail read(String tenant,String id,boolean replay){
        var scope=access.require(tenant,false);
        if(!uuid(id))throw invalid();
        return reopen(scope,store.find(scope,id).orElseThrow(OrdinaryReferenceRunService::forbidden),replay);
    }

    public record ReferenceReport(String runId,String receiptSha256,String sha256,byte[] bytes){}
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public ReferenceReport report(String tenant,String id){
        var scope=access.require(tenant,false);
        if(!uuid(id))throw invalid();
        var detail=reopen(scope,store.find(scope,id).orElseThrow(OrdinaryReferenceRunService::forbidden),false);
        try{
            byte[] bytes=OrdinaryReferenceReportXlsx.write(detail);
            return new ReferenceReport(id,detail.run().receiptSha256(),hash(bytes),bytes);
        }catch(IllegalArgumentException|java.io.UncheckedIOException e){throw unavailable();}
    }

    @Transactional(isolation=Isolation.REPEATABLE_READ)
    public Detail create(String tenant,String kind,String body){
        var scope=access.require(tenant,true);
        if(!Set.of("REFERENCE_ONLY","SYNTHETIC_TEST").contains(kind)||body==null||body.length()>MAX_INPUT
            ||body.getBytes(StandardCharsets.UTF_8).length>MAX_INPUT)throw invalid();
        Map<String,Object> parsed;
        try{parsed=json.readValue(body,new TypeReference<Map<String,Object>>(){});}
        catch(Exception e){throw invalid();}
        if(parsed==null||!parsed.keySet().equals(Set.of("commandId","scenario"))
            ||!(parsed.get("commandId") instanceof String command)||!command.matches("[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}")
            ||!(parsed.get("scenario") instanceof Map<?,?> raw))throw invalid();
        @SuppressWarnings("unchecked") Map<String,Object> request=(Map<String,Object>)raw;
        String requestSha=hash(encode(new RequestIdentity(kind,request),MAX_INPUT));
        var prior=store.findCommand(scope,command);
        if(prior.isPresent())return sameCommand(scope,prior.get(),requestSha);

        OrdinaryReferenceService.Preview preview=ordinary.preview(tenant,kind,request,true);
        Scenario scenario=new Scenario(FORMAT,kind,request,preview);
        byte[] scenarioBytes=encode(scenario,MAX_SCENARIO);
        String scenarioSha=hash(scenarioBytes);
        Prepared p=prepare(scenario,scenarioSha);
        String id=UUID.randomUUID().toString();
        Pins pins=new Pins(id,scopeRef(scope),BuildIdentity.ID,p.planSha(),p.inputSha(),p.plan().sha256(),p.input().sha256());
        var execution=FeePlanSnapshot.execute(p.plan(),p.input(),pins);
        compare(preview.fee(),execution.result());
        Header h=new Header(id,command,kind,BuildIdentity.ID,requestSha,scenarioSha,p.planSha(),p.inputSha(),
            p.plan().sha256(),p.input().sha256(),execution.receipt().sha256(),null,MANUAL,null,null,null);
        Stored candidate=new Stored(h,scenarioBytes,bytes(p.plan(),MAX_PLAN),bytes(p.input(),MAX_PLAN),bytes(execution.receipt(),MAX_RECEIPT),null,null,null);
        return sameCommand(scope,store.insertAndRead(scope,candidate),requestSha);
    }

    @Transactional(isolation=Isolation.REPEATABLE_READ)
    public Detail createSource(String tenant,String kind,String body){
        var scope=access.require(tenant,true);
        if(!Set.of("REFERENCE_ONLY","SYNTHETIC_TEST").contains(kind)||body==null||body.length()>MAX_SOURCE_REQUEST
            ||body.getBytes(StandardCharsets.UTF_8).length>MAX_SOURCE_REQUEST)throw invalid();
        Map<String,Object> parsed;
        try{parsed=json.readValue(body,new TypeReference<Map<String,Object>>(){});}
        catch(Exception e){throw invalid();}
        if(parsed==null||!parsed.keySet().equals(Set.of("commandId","request","expectedInputSha256","expectedRateProofSha256"))
            ||!(parsed.get("commandId") instanceof String command)||!command.matches("[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}")
            ||!(parsed.get("request") instanceof Map<?,?> raw)
            ||!(parsed.get("expectedInputSha256") instanceof String inputSha)||!digest(inputSha)
            ||!(parsed.get("expectedRateProofSha256") instanceof String proofSha)||!digest(proofSha))throw invalid();
        @SuppressWarnings("unchecked") Map<String,Object> request=(Map<String,Object>)raw;
        String requestSha=sourceRequestSha(kind,request,inputSha,proofSha);
        var prior=store.findCommand(scope,command);
        if(prior.isPresent())return sameCommand(scope,prior.get(),requestSha);
        try{
            var bound=rateBound.bindLive(tenant,scope,kind,request);
            if(!bound.inputSha().equals(inputSha)||!bound.proof().sha256().equals(proofSha))
                throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
            String id=UUID.randomUUID().toString();
            var computed=rateBound.calculate(bound,id,BuildIdentity.ID);
            var scenario=new SourceScenario(SOURCE_FORMAT,kind,request,inputSha,proofSha,computed.preview().result());
            byte[] scenarioBytes=encode(scenario,MAX_SCENARIO);
            byte[] rawPayload=bound.rawPayload().getBytes(StandardCharsets.UTF_8);
            String payloadSha=bound.pins().catalogIdentity().sourcePayloadSha256();
            if(rawPayload.length>RateReferencePayloadCodec.MAX_BYTES||!hash(rawPayload).equals(payloadSha))throw unavailable();
            Header h=new Header(id,command,kind,BuildIdentity.ID,requestSha,hash(scenarioBytes),bound.pins().planSha256(),
                bound.inputSha(),bound.plan().sha256(),bound.input().sha256(),computed.receipt().sha256(),null,
                SOURCE,payloadSha,bound.catalog().sha256(),bound.proof().sha256());
            Stored candidate=new Stored(h,scenarioBytes,bytes(bound.plan(),MAX_PLAN),bytes(bound.input(),MAX_PLAN),
                bytes(computed.receipt(),MAX_RECEIPT),rawPayload,bytes(bound.catalog(),MAX_CATALOG),bytes(bound.proof(),MAX_PROOF));
            return sameCommand(scope,store.insertAndRead(scope,candidate),requestSha);
        }catch(IllegalArgumentException e){throw invalid();}
    }
    private String sourceRequestSha(String kind,Map<String,Object> request,String inputSha,String proofSha){
        return hash(encode(new SourceRequestIdentity(SOURCE,kind,request,inputSha,proofSha),MAX_SOURCE_REQUEST));
    }

    private Detail sameCommand(Scope scope,Stored row,String requestSha){
        if(!requestSha.equals(row.header().requestSha256()))throw new ProjectFailure(ProjectFailure.Kind.COMMAND_CONFLICT);
        return reopen(scope,row,false);
    }

    private Detail reopen(Scope scope,Stored row,boolean replay){
        Header h=row.header();
        if(replay&&!BuildIdentity.ID.equals(h.buildId()))throw unavailable();
        try{
            if(row.scenario()==null||row.scenario().length>MAX_SCENARIO||!hash(row.scenario()).equals(h.scenarioSha256()))throw unavailable();
            if(SOURCE.equals(h.rateOrigin()))return reopenSource(scope,row,replay);
            if(!MANUAL.equals(h.rateOrigin())||h.ratePayloadSha256()!=null||h.rateCatalogSha256()!=null||h.rateProofSha256()!=null
                ||row.ratePayload()!=null||row.rateCatalog()!=null||row.rateProof()!=null)throw unavailable();
            Scenario scenario=json.readValue(row.scenario(),Scenario.class);
            if(!FORMAT.equals(scenario.format())||!h.kind().equals(scenario.kind())
                ||!Arrays.equals(encode(scenario,MAX_SCENARIO),row.scenario())
                ||!hash(encode(new RequestIdentity(scenario.kind(),scenario.request()),MAX_INPUT)).equals(h.requestSha256()))throw unavailable();
            var p=prepare(scenario,h.scenarioSha256());
            Artifact plan=readArtifact(row.plan(),h.planArtifactSha256(),MAX_PLAN);
            Artifact input=readArtifact(row.input(),h.inputArtifactSha256(),MAX_PLAN);
            Artifact receipt=readArtifact(row.receipt(),h.receiptSha256(),MAX_RECEIPT);
            if(!p.planSha().equals(h.planSha256())||!p.inputSha().equals(h.inputSha256())
                ||!p.plan().equals(plan)||!p.input().equals(input))throw unavailable();
            var restored=FeePlanSnapshot.restorePlan(plan,h.planArtifactSha256(),h.planSha256());
            FeePlanSnapshot.restoreInputs(restored,input,h.inputArtifactSha256(),h.inputSha256());
            Pins pins=new Pins(h.id(),scopeRef(scope),h.buildId(),h.planSha256(),h.inputSha256(),h.planArtifactSha256(),h.inputArtifactSha256());
            var historical=FeePlanSnapshot.inspect(receipt,h.receiptSha256(),pins);
            compare(scenario.preview().fee(),historical);
            if(replay){
                // Use the actual frozen source and explicit original inputs,
                // never query a current quota/rate catalog on historical replay.
                var again=OrdinaryReferenceService.evaluate(scenario.preview().source(),scenario.request(),true);
                if(!again.equals(scenario.preview()))throw unavailable();
                if(!FeePlanSnapshot.replay(plan,input,receipt,h.receiptSha256(),pins).equals(historical))throw unavailable();
            }
            return new Detail(MODE,false,false,false,summary(h),h.inputSha256(),h.planArtifactSha256(),h.inputArtifactSha256(),
                MANUAL,scenario.preview(),historical,replay,null);
        }catch(ProjectFailure e){throw unavailable();}
        catch(Exception e){throw unavailable();}
    }

    private Detail reopenSource(Scope scope,Stored row,boolean replay)throws Exception{
        Header h=row.header();
        SourceScenario s=json.readValue(row.scenario(),SourceScenario.class);
        if(!SOURCE_FORMAT.equals(s.format())||!h.kind().equals(s.kind())||!h.inputSha256().equals(s.inputSha())
            ||!h.rateProofSha256().equals(s.proofSha())||!Arrays.equals(encode(s,MAX_SCENARIO),row.scenario())
            ||!sourceRequestSha(s.kind(),s.request(),s.inputSha(),s.proofSha()).equals(h.requestSha256())
            ||s.preview()==null||s.preview().fee()==null||s.preview().fee().adoptionAllowed()
            ||s.preview().fee().calculationAllowed()||s.preview().fee().issueAllowed())throw unavailable();

        // Recover the exact V011 bytes, including all candidate rows, projects
        // and categories. Rebind the original request against that frozen
        // version, never current tenant catalog or a manufactured rate value.
        var source=RateReferencePayloadCodec.restore(row.ratePayload(),h.ratePayloadSha256(),s.kind());
        var direct=OrdinaryRateBoundReferenceService.frozenDirect(s.preview());
        var bound=rateBound.bindFrozen(scope,s.kind(),s.request(),direct,source);
        Artifact plan=readArtifact(row.plan(),h.planArtifactSha256(),MAX_PLAN);
        Artifact input=readArtifact(row.input(),h.inputArtifactSha256(),MAX_PLAN);
        Artifact receipt=readArtifact(row.receipt(),h.receiptSha256(),MAX_RECEIPT);
        Artifact catalog=readArtifact(row.rateCatalog(),h.rateCatalogSha256(),MAX_CATALOG);
        Artifact proof=readArtifact(row.rateProof(),h.rateProofSha256(),MAX_PROOF);
        if(!bound.plan().equals(plan)||!bound.input().equals(input)||!bound.catalog().equals(catalog)||!bound.proof().equals(proof)
            ||!bound.pins().planSha256().equals(h.planSha256())||!bound.inputSha().equals(h.inputSha256())
            ||!h.ratePayloadSha256().equals(bound.pins().catalogIdentity().sourcePayloadSha256()))throw unavailable();
        var restored=FeePlanSnapshot.restorePlan(plan,h.planArtifactSha256(),h.planSha256());
        FeePlanSnapshot.restoreInputs(restored,input,h.inputArtifactSha256(),h.inputSha256());
        Pins pins=new Pins(h.id(),scopeRef(scope),h.buildId(),h.planSha256(),h.inputSha256(),h.planArtifactSha256(),h.inputArtifactSha256());
        var historical=FeePlanSnapshot.inspect(receipt,h.receiptSha256(),pins);
        compare(s.preview().fee(),historical);
        // Exact selected original percentage text and status, including zero,
        // must agree with the retained independent reference result.
        for(var rate:bound.feeInput().rates()){
            var step=s.preview().fee().steps().stream().filter(x->x.feeCode().equals(rate.feeCode())).findFirst().orElseThrow();
            if(!rate.state().name().equals(step.rateState())||!Objects.equals(rate.percentage(),step.percentage()))throw unavailable();
        }
        if(replay){
            if(!OrdinaryRateBoundReferenceService.replayDirect(s.request(),direct).equals(direct))throw unavailable();
            var computed=rateBound.calculate(bound,h.id(),h.buildId());
            if(!computed.preview().result().equals(s.preview())||!computed.receipt().equals(receipt)
                ||!computed.preview().trace().equals(historical))throw unavailable();
        }
        var evidence=new SourceEvidence(h.ratePayloadSha256(),bound.pins().catalogIdentity(),h.rateCatalogSha256(),
            bound.pins().policyVersion(),h.rateProofSha256(),bound.evidence());
        return new Detail(MODE,false,false,false,summary(h),h.inputSha256(),h.planArtifactSha256(),h.inputArtifactSha256(),
            SOURCE,s.preview(),historical,replay,evidence);
    }

    private Prepared prepare(Scenario scenario,String scenarioSha){
        var p=scenario.preview();
        if(p==null||p.adoptionAllowed()||p.calculationAllowed()||p.issueAllowed()
            ||!OrdinaryReferenceService.MODE.equals(p.mode())||p.source()==null||p.direct()==null||p.fee()==null
            ||p.direct().adoptionAllowed()||p.direct().calculationAllowed()||p.direct().issueAllowed()
            ||p.fee().adoptionAllowed()||p.fee().calculationAllowed()||p.fee().issueAllowed()
            ||!OrdinaryReferenceService.validateSource(p.source().quota(),scenario.kind()).equals(p.source())
            ||!p.source().viewSha256().equals(scenario.request().get("expectedViewSha256"))
            ||!p.source().quota().payloadSha256().equals(scenario.request().get("expectedPayloadSha256")))throw unavailable();
        try{
            var original=OrdinaryFeeDagReference.prepare(OrdinaryReferenceService.feeInput(p.direct(),scenario.request()));
            // Reference graph identity is authored, not an approved real rule.
            // Its existing stable slot refs remain intact; bind actual frozen
            // source/amount/manual-rate provenance via scenario digest.
            var values=new HashMap<String,FeeExecutionPlan.ExternalValue>();
            original.values().forEach((id,v)->values.put(id,new FeeExecutionPlan.ExternalValue(v.role(),v.decimal(),v.evidenceRef(),
                hash(encode(List.of(FORMAT,scenarioSha,id,v.role().name(),v.decimal()),MAX_INPUT)))));
            return new Prepared(FeePlanSnapshot.freezePlan(original.plan()),FeePlanSnapshot.freezeInputs(original.plan(),values),
                original.plan().sha256(),FeeExecutionPlan.inputFingerprint(original.plan(),values));
        }catch(IllegalArgumentException e){throw unavailable();}
    }

    static void compare(OrdinaryFeeReference.Result expected,FeeExecutionPlan.Result observed){
        if(expected==null||observed==null||observed.adoptionAllowed()||observed.calculationAllowed()||observed.issueAllowed()
            ||expected.steps().size()!=16||observed.fees().size()!=16)throw unavailable();
        var byCode=new HashMap<String,FeeExecutionPlan.FeeTrace>();
        for(var f:observed.fees())if(byCode.putIfAbsent(f.feeCode(),f)!=null)throw unavailable();
        for(var s:expected.steps()){
            var f=byCode.get(s.feeCode());
            if(f==null||!s.amount().equals(f.amount())||!equalDecimal(s.unrounded(),f.unrounded())
                ||!equalDecimal(s.base(),f.basis())||!equalDecimal(s.ratio(),f.ratio())
                ||!Objects.equals(s.rateState(),f.rateDisposition())||!Objects.equals(s.amountScale(),f.scale())
                ||!"HALF_UP".equals(f.rounding()))throw unavailable();
            Set<String> deps=new HashSet<>();
            for(var d:f.dependencies())if(d.role()!=wcp.expression.TypedExpressionReference.Role.RATE_RATIO)deps.add(d.id());
            Set<String> want=s.feeCode().equals("Qtgf")?Set.of("manualQtgf"):new HashSet<>(s.dependencies());
            if(!want.equals(deps))throw unavailable();
        }
        if(!expected.total().equals(byCode.get("REFERENCE_BUILD_FEE").amount()))throw unavailable();
    }
    private static boolean equalDecimal(String a,String b){return a==null||b==null?a==b:new BigDecimal(a).compareTo(new BigDecimal(b))==0;}
    private byte[] encode(Object value,int limit){
        try{byte[] b=json.writeValueAsBytes(value);if(b.length<1||b.length>limit)throw invalid();return b;}
        catch(ProjectFailure e){throw e;}catch(Exception e){throw invalid();}
    }
    private static byte[] bytes(Artifact a,int limit){
        byte[] b=FeePlanSnapshot.verifiedBytes(a,a.sha256());
        if(b.length>limit)throw unavailable();return b;
    }
    private static Artifact readArtifact(byte[] b,String sha,int limit){
        if(b==null||b.length>limit)throw unavailable();return FeePlanSnapshot.fromBytes(b,sha);
    }
    static String scopeRef(Scope scope){return "tenant:"+scope.tenant()+"/user:"+hash(scope.user().getBytes(StandardCharsets.UTF_8));}
    private static String hash(byte[] b){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}
        catch(Exception e){throw new IllegalStateException(e);}
    }
    private static boolean digest(String s){return s!=null&&s.matches("[0-9a-f]{64}");}
    private static boolean uuid(String s){return s!=null&&s.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");}
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
    private static ProjectFailure forbidden(){return new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);}
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
