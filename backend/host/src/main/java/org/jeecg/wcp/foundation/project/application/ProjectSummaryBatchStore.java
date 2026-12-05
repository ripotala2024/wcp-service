package org.jeecg.wcp.foundation.project.application;

import java.util.List;
import java.util.Optional;

/** Append-only synthetic scope snapshot; no update/delete/current-result operation. */
public interface ProjectSummaryBatchStore {
    String MODE="SYNTHETIC_FROZEN_SCOPE";
    record Header(String batchId,String projectId,String projectName,String mode,boolean issueAllowed,
                  int selectedCount,int unselectedCount,String selectedSectionTotal,String scopeHash,String frozenAt) {}
    record Member(int order,String sectionId,String sectionName,String runId,String inputRevision,String configurationId,
                  String pricePlanVersionId,String ratePlanVersionId,String quotaVersion,String resourceVersion,
                  String ruleVersion,String engineVersion,String buildId,String total) {}
    record Batch(Header header,List<Member> members) {}
    record History(String projectId,boolean hasMore,List<Header> batches) {}
    Optional<Batch> findByCommand(int tenant,String user,String project,String command);
    Optional<Batch> read(int tenant,String user,String project,String batch);
    List<Header> list(int tenant,String user,String project,int limit);
    Batch create(int tenant,String user,String command,String scopeHash,ProjectSummaryService.Preview preview);
}
