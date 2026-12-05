package org.jeecg.wcp.foundation.project.application;

import java.util.List;
import java.util.Optional;

/** Read projection only: no project result or report is published here. */
public interface ProjectSummaryStore {
    record ProjectInfo(String projectId,String name,String stage) {}
    record Row(String sectionId,String sectionName,String professional,String stage,
               String inputRevision,String calculationState,String configurationId,
               String priceVersionId,String rateVersionId,String runId,String runRevision,
               String runStatus,String runConfigurationId,String runPriceVersionId,String runRateVersionId,
               String quotaVersion,String resourceVersion,String ruleVersion,String engineVersion,String buildId,String total) {}
    Optional<ProjectInfo> project(int tenant,String user,String projectId);
    List<Row> sections(int tenant,String user,String projectId,int limit);
}
