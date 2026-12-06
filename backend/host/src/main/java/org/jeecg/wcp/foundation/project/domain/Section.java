package org.jeecg.wcp.foundation.project.domain;

/** A persisted coastal budget draft, not a priced engineering result. */
public record Section(String id,String tenantId,String projectId,String name,String professional,
                      String stage,String inputRevision,String status,String calculationState,
                      String configurationId,String pricePlanVersionId,String ratePlanVersionId) {}
