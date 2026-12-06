package org.jeecg.wcp.foundation.standards.application;

import java.util.List;
import java.util.Map;
import java.util.Set;
import org.jeecg.wcp.foundation.project.application.ProjectAccess;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import wcp.calculation.RateCandidateReference;

@Service
@Profile("wcp-foundation")
public class RateReferenceService {
    private final ProjectAccess access;
    private final RateReferenceCatalog catalog;
    public RateReferenceService(ProjectAccess access,RateReferenceCatalog catalog){this.access=access;this.catalog=catalog;}
    public record Header(String configurationId,String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,
                         String evidenceKind,String sourceRepository,String sourceRevision,String standardId,String payloadSha256){}
    public record Catalog(Header header,List<RateReferenceCatalog.RateProject> projects,List<String> categories,
                          List<RateCandidateReference.Key> rawKeys,int cellCount){}
    public record Candidates(Header header,RateCandidateReference.Result result){}
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Catalog list(String tenant,String kind){
        var scope=access.require(tenant,false);
        var snapshot=load(scope.tenant(),kind);
        var data=snapshot.data();
        return new Catalog(header(snapshot),data.projects(),data.categories(),data.cells().stream().map(RateCandidateReference.Cell::key).distinct().toList(),data.cells().size());
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Candidates match(String tenant,String kind,Map<String,Object> raw){
        var scope=access.require(tenant,false);
        if(!raw.keySet().equals(Set.of("expectedPayloadSha256","rateProjectId","feeType","feeRateName","distanceBand","regionCode","otherCondition")))throw invalid();
        String expected=string(raw,"expectedPayloadSha256");
        if(!expected.matches("[0-9a-f]{64}"))throw invalid();
        var snapshot=load(scope.tenant(),kind);var data=snapshot.data();
        if(!expected.equals(snapshot.payloadSha256()))throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        var project=data.projects().stream().filter(p->p.id().equals(string(raw,"rateProjectId"))).findFirst().orElseThrow(RateReferenceService::invalid);
        String category=string(raw,"feeType");
        if(!data.categories().contains(category))throw invalid();
        // Project and standard identities are read from the fixed snapshot, never supplied by the client.
        var key=new RateCandidateReference.Key(data.standardId(),project.id(),project.feeCode(),category,
            string(raw,"feeRateName"),string(raw,"distanceBand"),string(raw,"regionCode"),string(raw,"otherCondition"));
        try{return new Candidates(header(snapshot),RateCandidateReference.match(key,data.cells()));}
        catch(IllegalArgumentException ex){throw invalid();}
    }
    private RateReferenceCatalog.Snapshot load(int tenant,String kind){
        if(!Set.of("REFERENCE_ONLY","SYNTHETIC_TEST").contains(kind))throw invalid();
        return catalog.find(tenant,kind).orElseThrow(()->new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE));
    }
    private static Header header(RateReferenceCatalog.Snapshot s){
        var d=s.data();
        return new Header(RateReferenceCatalog.CONFIG,RateCandidateReference.MODE,false,false,false,d.evidenceKind(),
            d.sourceRepository(),d.sourceRevision(),d.standardId(),s.payloadSha256());
    }
    private static String string(Map<String,Object> raw,String name){
        if(!(raw.get(name) instanceof String s))throw invalid();
        return s;
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
}
