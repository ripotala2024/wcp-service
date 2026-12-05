package org.jeecg.wcp.foundation.calculation.application;

import java.util.List;
import java.util.Optional;
import wcp.calculation.SyntheticCalculator;

public interface CalculationStore {
    record Run(String runId,String sectionId,String inputRevision,String configurationId,String pricePlanVersionId,
               String ratePlanVersionId,String quotaVersion,String resourceVersion,String ruleVersion,String engineVersion,
               String buildId,String feeCode,String feeState,String rate,String status,String direct,String fee,String unroundedTotal,String total) {}
    record View(Run run,boolean current,String calculationState) {}
    record FrozenItem(String itemId,String quotaId,String sourceRef,String unit,String basis,String quantity,String factor,String direct) {}
    record FrozenResource(String itemId,String instanceId,String sourceId,String lineId,String sourceRef,String unit,
                          String consumptionPerBasis,String basePrice,String adoptedPrice,String amountQuantity,String amount) {}
    String XS_ENGINE="SYNTH-BIGDECIMAL-XS-1";
    String XS_COMPOSITE_RULE="SYNTH-RULE-XS-1";
    static boolean supportedPair(String rule,String engine){
        return ("SYNTH-RULE-1".equals(rule)&&SyntheticCalculator.ENGINE_VERSION.equals(engine))||
            (XS_COMPOSITE_RULE.equals(rule)&&XS_ENGINE.equals(engine));
    }
    record FrozenXsResource(String instanceId,String originalConsumption,String multiplier,String effectiveConsumption) {}
    record FrozenXs(String itemId,String adoptedRevision,String ruleVersion,
                    org.jeecg.wcp.foundation.project.domain.InputChange.XsFactors factors,List<FrozenXsResource> resources) {}
    record Trace(Run run,List<FrozenItem> items,List<FrozenResource> resources,List<SyntheticCalculator.Issue> issues,
                 String factorFormula,String quantityFormula,String amountFormula,String feeFormula,String totalFormula,String roundingPolicy,
                 List<FrozenXs> adjustments) {}
    Optional<Run> replay(int tenant,String user,String section,String command,String expected);
    Run persist(int tenant,String user,String command,Run run,List<SyntheticCalculator.Item> items,SyntheticCalculator.Result result,List<FrozenXs> adjustments);
    List<View> list(int tenant,String user,String sectionId);
    View read(int tenant,String user,String runId);
    Trace trace(int tenant,String user,String runId);
}
