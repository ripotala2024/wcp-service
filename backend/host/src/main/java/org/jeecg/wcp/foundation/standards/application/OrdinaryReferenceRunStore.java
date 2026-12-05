package org.jeecg.wcp.foundation.standards.application;

import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.project.application.ProjectAccess.Scope;

/** Personal reference archive, never used as an engineering result port. */
public interface OrdinaryReferenceRunStore {
    record Header(String id,String commandId,String kind,String buildId,String requestSha256,String scenarioSha256,
                  String planSha256,String inputSha256,String planArtifactSha256,String inputArtifactSha256,
                  String receiptSha256,String createdAt,String rateOrigin,String ratePayloadSha256,String rateCatalogSha256,String rateProofSha256){}
    record Stored(Header header,byte[] scenario,byte[] plan,byte[] input,byte[] receipt,
                  byte[] ratePayload,byte[] rateCatalog,byte[] rateProof){}
    List<Header> list(Scope scope);
    Optional<Stored> find(Scope scope,String id);
    Optional<Stored> findCommand(Scope scope,String commandId);
    Stored insertAndRead(Scope scope,Stored candidate);
}
