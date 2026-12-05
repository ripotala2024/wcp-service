package org.jeecg.wcp.foundation.standards.application;

import java.util.List;
import java.util.Optional;
import wcp.calculation.RateCandidateReference;

/** Non-adoptable reference data, explicitly separate from the engineering input ports. */
public interface RateReferenceCatalog {
    String CONFIG="REF-COASTAL-BUDGET-01";
    String STANDARD="CN-19Water-Coastal-FL";
    String REAL_REVISION="d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc";
    record RateProject(String id,String feeCode,boolean leaf){}
    record Payload(String schemaVersion,String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,
                   String evidenceKind,String sourceRepository,String sourceRevision,String standardId,
                   List<RateProject> projects,List<String> categories,List<RateCandidateReference.Cell> cells){}
    record Snapshot(String payloadSha256,Payload data,String rawPayload){
        @Override public String toString(){return "RateReferenceSnapshot[content redacted]";}
    }
    Optional<Snapshot> find(int tenant,String evidenceKind);
}
