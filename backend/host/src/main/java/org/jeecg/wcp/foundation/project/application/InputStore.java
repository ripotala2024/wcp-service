package org.jeecg.wcp.foundation.project.application;

import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.project.domain.InputChange;

public interface InputStore {
    record ResourceInput(String id,String itemId,String lineId,String resourceId,String name,String kind,String unit,
                         String consumptionPerBasis,String basePrice,String adoptedPrice) {}
    record RateInput(String feeCode,String state,String value) {}
    record XsInput(String itemId,String adoptedRevision,String ruleVersion,InputChange.XsFactors factors) {}
    record Snapshot(String sectionId,String inputRevision,String configurationId,String pricePlanVersionId,
                    String ratePlanVersionId,List<ResourceInput> resources,RateInput fee,List<XsInput> adjustments) {}
    record Saved(String sectionId,String inputRevision,String calculationState,String pricePlanVersionId,String ratePlanVersionId) {}
    Snapshot read(int tenant,String user,String sectionId);
    Optional<Saved> replay(int tenant,String user,String sectionId,String command,String hash);
    Saved save(int tenant,String user,String sectionId,String command,String expected,String hash,List<InputChange> changes);
}
