package org.jeecg.wcp.foundation.standards.application;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.TreeMap;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.MapperFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import org.jeecg.wcp.foundation.project.application.ProjectAccess;
import org.jeecg.wcp.foundation.project.application.ProjectAccess.Scope;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import wcp.calculation.BuildIdentity;
import wcp.calculation.OrdinaryFeeReference;
import wcp.calculation.RateCandidateReference;
import wcp.expression.FeeExecutionPlan;
import wcp.expression.FeePlanSnapshot;
import wcp.expression.FeeRateBinding;
import wcp.expression.OrdinaryFeeDagReference;
import wcp.expression.TypedExpressionReference.Role;

/**
 * Connect existing tenant-scoped V011 raw rates to the bounded authored
 * ordinary reference graph. No automatic effective-rate policy, real rule
 * approval, rate adoption or persisted result. Never accepts a numeric
 * override of an APPLIED source rate.
 */
@Service
@Profile("wcp-foundation")
public class OrdinaryRateBoundReferenceService {
    public static final String MODE="ORDINARY_RATE_BOUND_REFERENCE_ONLY";
    private static final String POLICY="REFERENCE-EXPLICIT-V1";
    private static final Set<String> DIRECT=Set.of("expectedPayloadSha256","expectedViewSha256","quantity","marketPrices");
    private static final Set<String> SCENARIO=Set.of("expectedPayloadSha256","expectedViewSha256","quantity","marketPrices",
        "amountScale","rateCoefficient","rates","otherRegulatoryAmount","specialTaxAmount","equipmentAmount","expectedRatePayloadSha256");
    private static final Set<String> KEY=Set.of("rateProjectId","feeType","feeRateName","distanceBand","regionCode","otherCondition");
    private static final Set<String> SELECTION=Set.of("feeCode","sourceId","choice","reviewRef","candidateSha256");
    private final ProjectAccess access;
    private final OrdinaryReferenceService ordinary;
    private final RateReferenceCatalog catalog;
    private final ObjectMapper json=new ObjectMapper().enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
        .enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
        .enable(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY);
    public OrdinaryRateBoundReferenceService(ProjectAccess access,OrdinaryReferenceService ordinary,RateReferenceCatalog catalog){
        this.access=access;this.ordinary=ordinary;this.catalog=catalog;
    }
    public record CandidateRow(String feeCode,String state,RateCandidateReference.Key requested,FeeRateBinding.CandidateView candidates){}
    public record Candidates(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,
                             String evidenceKind,String sourcePayloadSha256,FeeRateBinding.CatalogIdentity catalogIdentity,
                             String catalogSha256,String planSha256,String policyVersion,
                             OrdinaryReferenceService.Preview direct,List<CandidateRow> fees){}
    public record Preview(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,
                          String evidenceKind,String sourcePayloadSha256,FeeRateBinding.CatalogIdentity catalogIdentity,
                          String catalogSha256,String policyVersion,String rateProofSha256,
                          OrdinaryReferenceService.Preview result,FeeExecutionPlan.Result trace,List<FeeRateBinding.BoundRate> rateEvidence){}
    private record Prepared(String kind,OrdinaryReferenceService.Preview direct,OrdinaryFeeReference.Input input,
                            OrdinaryFeeDagReference.Prepared graph,Map<String,RateCandidateReference.Key> keys,
                            FeePlanSnapshot.Artifact catalogArtifact,FeeRateBinding.ContextPins pins,
                            Map<String,FeeExecutionPlan.ExternalValue> nonRates,RateReferenceCatalog.Snapshot rateSource){}

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Candidates candidates(String tenant,String kind,String body){
        Scope scope=access.require(tenant,false);
        try{
            Prepared p=prepareLive(tenant,scope,kind,parse(body));
            List<CandidateRow> rows=p.input().rates().stream().map(rate->{
                String fee=rate.feeCode();
                var key=p.keys().get(fee);
                return new CandidateRow(fee,rate.state().name(),key,key==null?null:
                    FeeRateBinding.candidates(p.catalogArtifact(),p.pins(),key));
            }).toList();
            return new Candidates(MODE,false,false,false,kind,p.pins().catalogIdentity().sourcePayloadSha256(),
                p.pins().catalogIdentity(),p.pins().catalogSha256(),p.pins().planSha256(),POLICY,p.direct(),rows);
        }catch(IllegalArgumentException e){throw invalid();}
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Preview preview(String tenant,String kind,String body){
        Scope scope=access.require(tenant,false);
        try{return calculate(bindLive(tenant,scope,kind,parse(body)),"preview:"+UUID.randomUUID(),BuildIdentity.ID).preview();}
        catch(IllegalArgumentException e){throw invalid();}
    }

    record BoundInputs(String kind,OrdinaryReferenceService.Preview direct,OrdinaryFeeReference.Input feeInput,
                       FeeRateBinding.ContextPins pins,FeePlanSnapshot.Artifact plan,FeePlanSnapshot.Artifact input,
                       FeePlanSnapshot.Artifact catalog,FeePlanSnapshot.Artifact proof,String inputSha,
                       List<FeeRateBinding.BoundRate> evidence,String rawPayload){
        @Override public String toString(){return "BoundReferenceInputs[content redacted]";}
    }
    record Computed(Preview preview,FeePlanSnapshot.Artifact receipt){}

    BoundInputs bindLive(String tenant,Scope scope,String kind,Map<String,Object> raw){
        return bindRequest(tenant,scope,kind,raw,null,null);
    }
    BoundInputs bindFrozen(Scope scope,String kind,Map<String,Object> raw,OrdinaryReferenceService.Preview frozen,
                           RateReferenceCatalog.Snapshot source){
        if(frozen==null||source==null||frozen.fee()!=null)throw unavailable();
        return bindRequest(null,scope,kind,raw,frozen,source);
    }
    private BoundInputs bindRequest(String tenant,Scope scope,String kind,Map<String,Object> raw,
                                    OrdinaryReferenceService.Preview frozen,RateReferenceCatalog.Snapshot rateSource){
        if(!raw.keySet().equals(Set.of("scenario","expectedPlanSha256","expectedCatalogSha256","selections"))
            ||!(raw.get("scenario") instanceof Map<?,?> supplied)||!(raw.get("selections") instanceof List<?> decisions))throw invalid();
        @SuppressWarnings("unchecked") Map<String,Object> scenario=(Map<String,Object>)supplied;
        Prepared p=frozen==null?prepareLive(tenant,scope,kind,scenario):prepare(scope,kind,scenario,frozen,rateSource);
        if(!digest(string(raw,"expectedPlanSha256"))||!digest(string(raw,"expectedCatalogSha256")))throw invalid();
        if(!p.pins().planSha256().equals(raw.get("expectedPlanSha256"))||!p.pins().catalogSha256().equals(raw.get("expectedCatalogSha256")))
            throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        if(decisions.size()!=p.keys().size())throw invalid();
        List<FeeRateBinding.Selection> selections=new ArrayList<>();
        Set<String> seen=new HashSet<>();
        for(Object value:decisions){
            if(!(value instanceof Map<?,?> row)||!row.keySet().equals(SELECTION))throw invalid();
            String code=string(row,"feeCode");
            var key=p.keys().get(code);
            if(key==null||!seen.add(code))throw invalid();
            String candidate=string(row,"candidateSha256");
            if(!digest(candidate))throw invalid();
            if(!FeeRateBinding.candidates(p.catalogArtifact(),p.pins(),key).candidateSha256().equals(candidate))
                throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
            selections.add(new FeeRateBinding.Selection("rate_"+code,key,string(row,"sourceId"),
                FeeRateBinding.Choice.valueOf(string(row,"choice")),string(row,"reviewRef"),candidate));
        }
        var binding=FeeRateBinding.bind(p.graph().plan(),p.catalogArtifact(),p.pins(),selections,p.nonRates());
        var selected=new HashMap<String,FeeRateBinding.BoundRate>();
        for(var rate:binding.rates())selected.put(rate.requested().feeCode(),rate);
        List<OrdinaryFeeReference.Rate> rates=p.input().rates().stream().map(rate->{
            if(rate.state()==OrdinaryFeeReference.RateState.NOT_COUNTED)return rate;
            var found=selected.get(rate.feeCode());if(found==null)throw invalid();
            return new OrdinaryFeeReference.Rate(rate.feeCode(),rate.state(),found.selected().percentage());
        }).toList();
        var input=p.input();
        var selectedInput=new OrdinaryFeeReference.Input(input.effectiveBase(),input.effectiveMarket(),
            input.rateCoefficient(),input.amountScale(),rates,input.otherRegulatoryAmount(),input.specialTaxAmount(),input.equipmentAmount());
        var plan=p.graph().plan();
        return new BoundInputs(kind,p.direct(),selectedInput,p.pins(),FeePlanSnapshot.freezePlan(plan),
            FeePlanSnapshot.freezeInputs(plan,binding.inputs()),p.catalogArtifact(),binding.proof(),
            FeeExecutionPlan.inputFingerprint(plan,binding.inputs()),binding.rates(),p.rateSource().rawPayload());
    }
    Computed calculate(BoundInputs b,String runId,String revision){
        var expected=OrdinaryFeeReference.calculate(b.feeInput());
        var execution=FeePlanSnapshot.execute(b.plan(),b.input(),new FeePlanSnapshot.Pins(runId,b.pins().scopeRef(),
            revision,b.pins().planSha256(),b.inputSha(),b.plan().sha256(),b.input().sha256()));
        OrdinaryReferenceRunService.compare(expected,execution.result());
        var result=new OrdinaryReferenceService.Preview(OrdinaryReferenceService.MODE,false,false,false,
            b.direct().source(),b.direct().direct(),expected);
        var preview=new Preview(MODE,false,false,false,b.kind(),b.pins().catalogIdentity().sourcePayloadSha256(),
            b.pins().catalogIdentity(),b.pins().catalogSha256(),POLICY,b.proof().sha256(),result,execution.result(),b.evidence());
        return new Computed(preview,execution.receipt());
    }
    static OrdinaryReferenceService.Preview frozenDirect(OrdinaryReferenceService.Preview full){
        return new OrdinaryReferenceService.Preview(full.mode(),full.adoptionAllowed(),full.calculationAllowed(),full.issueAllowed(),
            full.source(),full.direct(),null);
    }
    static OrdinaryReferenceService.Preview replayDirect(Map<String,Object> raw,OrdinaryReferenceService.Preview frozen){
        if(!(raw.get("scenario") instanceof Map<?,?> scenario))throw invalid();
        var directRequest=new HashMap<String,Object>();
        for(String key:DIRECT)directRequest.put(key,scenario.get(key));
        return OrdinaryReferenceService.evaluate(frozen.source(),directRequest,false);
    }
    private Prepared prepareLive(String tenant,Scope scope,String kind,Map<String,Object> raw){
        if(raw==null||!Set.of("REFERENCE_ONLY","SYNTHETIC_TEST").contains(kind)||!raw.keySet().equals(SCENARIO)
            ||!digest(string(raw,"expectedRatePayloadSha256")))throw invalid();
        var source=catalog.find(scope.tenant(),kind).orElseThrow(OrdinaryRateBoundReferenceService::unavailable);
        if(!source.payloadSha256().equals(raw.get("expectedRatePayloadSha256")))
            throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        var directRequest=new HashMap<String,Object>();
        for(String key:DIRECT)directRequest.put(key,raw.get(key));
        var direct=ordinary.preview(tenant,kind,directRequest,false);
        return prepare(scope,kind,raw,direct,source);
    }

    private Prepared prepare(Scope scope,String kind,Map<String,Object> raw,OrdinaryReferenceService.Preview direct,
                             RateReferenceCatalog.Snapshot rateSource){
        if(!Set.of("REFERENCE_ONLY","SYNTHETIC_TEST").contains(kind)||!raw.keySet().equals(SCENARIO)
            ||!digest(string(raw,"expectedRatePayloadSha256"))
            ||!(raw.get("rates") instanceof List<?> rows)||rows.size()!=OrdinaryFeeReference.RATE_CODES.size())throw invalid();
        if(!rateSource.payloadSha256().equals(raw.get("expectedRatePayloadSha256")))
            throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        var data=rateSource.data();
        var keys=new TreeMap<String,RateCandidateReference.Key>();
        var states=new HashMap<String,OrdinaryFeeReference.RateState>();
        for(Object value:rows){
            if(!(value instanceof Map<?,?> row))throw invalid();
            String code=string(row,"feeCode");
            if(!OrdinaryFeeReference.RATE_CODES.contains(code))throw invalid();
            var state=OrdinaryFeeReference.RateState.valueOf(string(row,"state"));
            if(states.putIfAbsent(code,state)!=null)throw invalid();
            if(state==OrdinaryFeeReference.RateState.NOT_COUNTED){
                if(!row.keySet().equals(Set.of("feeCode","state")))throw invalid();
                continue;
            }
            if(!row.keySet().equals(Set.of("feeCode","state","key"))||!(row.get("key") instanceof Map<?,?> key)
                ||!key.keySet().equals(KEY))throw invalid();
            String project=string(key,"rateProjectId"),category=string(key,"feeType");
            if(data.projects().stream().noneMatch(p->p.id().equals(project)&&p.leaf()&&p.feeCode().equals(code))
                ||!data.categories().contains(category))throw invalid();
            keys.put(code,new RateCandidateReference.Key(data.standardId(),project,code,category,string(key,"feeRateName"),
                string(key,"distanceBand"),string(key,"regionCode"),string(key,"otherCondition")));
        }
        if(!states.keySet().equals(new HashSet<>(OrdinaryFeeReference.RATE_CODES)))throw invalid();

        if(direct==null||!OrdinaryReferenceService.MODE.equals(direct.mode())||direct.adoptionAllowed()
            ||direct.calculationAllowed()||direct.issueAllowed()||direct.fee()!=null||direct.source()==null||direct.direct()==null
            ||direct.direct().adoptionAllowed()||direct.direct().calculationAllowed()||direct.direct().issueAllowed()
            ||!OrdinaryReferenceService.validateSource(direct.source().quota(),kind).equals(direct.source())
            ||!direct.source().viewSha256().equals(raw.get("expectedViewSha256"))
            ||!direct.source().quota().payloadSha256().equals(raw.get("expectedPayloadSha256")))throw unavailable();
        // Placeholders are used ONLY to build the graph's structural plan.
        // No percentage is evaluated or returned until a source row is chosen.
        List<Map<String,Object>> placeholders=new ArrayList<>();
        for(String code:OrdinaryFeeReference.RATE_CODES){
            var row=new HashMap<String,Object>();var state=states.get(code);
            row.put("feeCode",code);row.put("state",state.name());
            row.put("percentage",state==OrdinaryFeeReference.RateState.APPLIED?"0":null);placeholders.add(row);
        }
        var feeRequest=new HashMap<>(raw);feeRequest.remove("expectedRatePayloadSha256");feeRequest.put("rates",placeholders);
        var input=OrdinaryReferenceService.feeInput(direct.direct(),feeRequest);
        var graph=OrdinaryFeeDagReference.prepare(input);
        String revision="SYNTHETIC_TEST".equals(kind)?hash(("SYNTHETIC-REFERENCE-REVISION:"+data.sourceRevision()).getBytes(StandardCharsets.UTF_8)).substring(0,40):
            data.sourceRevision();
        var identity=new FeeRateBinding.CatalogIdentity(data.sourceRepository(),revision,data.standardId(),
            "V011:"+data.sourceRevision(),rateSource.payloadSha256());
        var catalogArtifact=FeeRateBinding.freezeCatalog(identity,data.cells());
        var pins=new FeeRateBinding.ContextPins(graph.plan().sha256(),catalogArtifact.sha256(),identity,POLICY,
            OrdinaryReferenceRunService.scopeRef(scope));
        String sourceSha=hash(encode(List.of("WCP-ORDINARY-RATE-SCENARIO-1",kind,raw,direct)));
        var nonRates=new HashMap<String,FeeExecutionPlan.ExternalValue>();
        graph.values().forEach((id,v)->{
            if(v.role()!=Role.RATE_RATIO)nonRates.put(id,new FeeExecutionPlan.ExternalValue(v.role(),v.decimal(),v.evidenceRef(),
                hash(encode(List.of(sourceSha,id,v.role().name(),v.decimal())))));
        });
        return new Prepared(kind,direct,input,graph,Map.copyOf(keys),catalogArtifact,pins,Map.copyOf(nonRates),rateSource);
    }
    private Map<String,Object> parse(String body){
        if(body==null||body.length()>65536||body.getBytes(StandardCharsets.UTF_8).length>65536)throw invalid();
        try{var result=json.readValue(body,new TypeReference<Map<String,Object>>(){});if(result==null)throw invalid();return result;}
        catch(Exception e){throw invalid();}
    }
    private byte[] encode(Object value){
        try{byte[] bytes=json.writeValueAsBytes(value);if(bytes.length>262144)throw invalid();return bytes;}
        catch(Exception e){throw invalid();}
    }
    private static String string(Map<?,?> row,String key){if(!(row.get(key) instanceof String s))throw invalid();return s;}
    private static boolean digest(String s){return s!=null&&s.matches("[0-9a-f]{64}");}
    private static String hash(byte[] b){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}
        catch(Exception e){throw new IllegalStateException(e);}
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
