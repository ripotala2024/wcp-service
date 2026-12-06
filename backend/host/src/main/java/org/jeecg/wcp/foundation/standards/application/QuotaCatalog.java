package org.jeecg.wcp.foundation.standards.application;

import java.util.List;
import java.util.Optional;

/** Immutable development standard reads by exact adopted configuration. */
public interface QuotaCatalog {
    record Resource(String lineId,String resourceId,String name,String kind,String unit,
                    String consumptionPerBasis,String basePrice,String sourceRef) {}
    record Quota(String id,String code,String name,String unit,String basis,String sourceRef,
                 String configurationId,String quotaVersion,String resourceVersion,List<Resource> resources) {}
    List<Quota> list(String config,String query);
    Optional<Quota> find(String config,String id);
}
