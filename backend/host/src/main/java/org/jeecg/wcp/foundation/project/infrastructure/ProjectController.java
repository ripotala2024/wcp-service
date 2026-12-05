package org.jeecg.wcp.foundation.project.infrastructure;

import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jeecg.common.constant.CommonConstant;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.application.ProjectService;
import org.jeecg.wcp.foundation.project.application.ProjectSummaryService;
import org.jeecg.wcp.foundation.project.application.ProjectFeeReferenceService;
import org.jeecg.wcp.foundation.calculation.application.SyntheticBatchReportService;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("wcp-foundation")
@RequestMapping("/api/v1/projects")
public class ProjectController {
    private final ProjectService service;
    private final ProjectSummaryService summaries;
    private final ProjectFeeReferenceService fees;
    private final SyntheticBatchReportService batchReports;
    public ProjectController(ProjectService service,ProjectSummaryService summaries,ProjectFeeReferenceService fees,SyntheticBatchReportService batchReports) { this.service=service; this.summaries=summaries;this.fees=fees;this.batchReports=batchReports; }
    @PostMapping("/{projectId}/section-reports.zip")
    public ResponseEntity<byte[]> sectionReports(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("projectId") String project,@RequestBody Map<String,Object> body){
        validateRequest(token,query);
        if(!body.keySet().equals(Set.of("members")))throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return archive("wcp-section-reports-synthetic.zip",batchReports.sections(tenant,project,body.get("members")));
    }
    @PostMapping("/{projectId}/summary-reports.zip")
    public ResponseEntity<byte[]> summaryReports(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("projectId") String project,@RequestBody Map<String,Object> body){
        validateRequest(token,query);
        if(!body.keySet().equals(Set.of("batchIds")))throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return archive("wcp-frozen-summary-reports-synthetic.zip",batchReports.frozenProjects(tenant,project,body.get("batchIds")));
    }
    private static ResponseEntity<byte[]> archive(String file,byte[] bytes){
        return ResponseEntity.ok().header("Cache-Control","no-store")
            .header("Content-Disposition","attachment; filename=\""+file+"\"")
            .contentType(org.springframework.http.MediaType.parseMediaType("application/zip")).body(bytes);
    }
    @GetMapping("/{projectId}/summary-preview")
    public ResponseEntity<Map<String,Object>> summaryCandidates(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("projectId") String project) {
        validateRequest(token,query);
        return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("data",summaries.candidates(tenant,project),"requestId",UUID.randomUUID().toString()));
    }
    @PostMapping("/{projectId}/summary-preview")
    public ResponseEntity<Map<String,Object>> summaryPreview(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("projectId") String project,@RequestBody Map<String,Object> body) {
        validateRequest(token,query);
        if(!body.keySet().equals(Set.of("members")))throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("data",summaries.preview(tenant,project,body.get("members")),"requestId",UUID.randomUUID().toString()));
    }
    @PostMapping("/{projectId}/summary-batches")
    public ResponseEntity<Map<String,Object>> freezeSummary(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("projectId") String project,@RequestBody Map<String,Object> body) {
        validateRequest(token,query);
        if(!body.keySet().equals(Set.of("commandId","members"))||!(body.get("commandId") instanceof String command))
            throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("data",summaries.freeze(tenant,project,command,body.get("members")),"requestId",UUID.randomUUID().toString()));
    }
    @GetMapping("/{projectId}/summary-batches")
    public ResponseEntity<Map<String,Object>> summaryHistory(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("projectId") String project) {
        validateRequest(token,query);
        return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("data",summaries.history(tenant,project),"requestId",UUID.randomUUID().toString()));
    }
    @GetMapping("/{projectId}/summary-batches/{batchId}")
    public ResponseEntity<Map<String,Object>> frozenSummary(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("projectId") String project,@PathVariable("batchId") String batch) {
        validateRequest(token,query);
        return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("data",summaries.frozen(tenant,project,batch),"requestId",UUID.randomUUID().toString()));
    }
    @PostMapping("/{projectId}/summary-batches/{batchId}/fee-reference-preview")
    public ResponseEntity<Map<String,Object>> feeReference(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("projectId") String project,@PathVariable("batchId") String batch,@RequestBody Map<String,Object> body) {
        validateRequest(token,query);
        return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("data",fees.preview(tenant,project,batch,body),"requestId",UUID.randomUUID().toString()));
    }
    @GetMapping("/{projectId}/summary-batches/{batchId}/report.xlsx")
    public ResponseEntity<byte[]> frozenSummaryExcel(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("projectId") String project,@PathVariable("batchId") String batch) {
        validateRequest(token,query);
        var frozen=summaries.frozen(tenant,project,batch);
        return ResponseEntity.ok()
            .header("Content-Disposition","attachment; filename=\"wcp-project-synthetic-"+frozen.header().batchId()+".xlsx\"")
            .header("Cache-Control","no-store")
            .contentType(org.springframework.http.MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
            .body(org.jeecg.wcp.foundation.calculation.application.SyntheticReportXlsx.writeProjectSummary(frozen));
    }
    @GetMapping
    public Map<String,Object> list(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
                                  @RequestHeader(name="X-Access-Token",required=false) String token,
                                  @RequestParam Map<String,String> query) {
        validateRequest(token,query);
        return Map.of("data",service.list(tenant),"requestId",UUID.randomUUID().toString());
    }
    @PostMapping
    public Map<String,Object> create(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
                                    @RequestHeader(name="X-Access-Token",required=false) String token,
                                    @RequestParam Map<String,String> query,@RequestBody Map<String,Object> body) {
        validateRequest(token,query);
        if (!body.keySet().equals(Set.of("name","commandId")) || !(body.get("name") instanceof String name)
                || !(body.get("commandId") instanceof String commandId))
            throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return Map.of("data",service.create(tenant,commandId,name),"requestId",UUID.randomUUID().toString());
    }
    private void validateRequest(String token,Map<String,String> query) {
        if (token==null || token.isBlank()) throw new ProjectFailure(ProjectFailure.Kind.UNAUTHENTICATED);
        if (!query.isEmpty()) throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
    }
    @ExceptionHandler(ProjectFailure.class)
    public ResponseEntity<Map<String,Object>> failure(ProjectFailure e) {
        int status=switch(e.kind()) {
            case UNAUTHENTICATED -> 401; case FORBIDDEN -> 403;
            case INVALID_INPUT -> 400; case COMMAND_CONFLICT, REVISION_CONFLICT -> 409; case CONFIGURATION_UNAVAILABLE, CALCULATION_LIMIT -> 422;
        };
        return error(status,e.kind().name());
    }
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String,Object>> malformed() { return error(400,"INVALID_INPUT"); }
    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Map<String,Object>> unavailable() { return error(503,"PERSISTENCE_UNAVAILABLE"); }
    private ResponseEntity<Map<String,Object>> error(int status,String code) {
        return ResponseEntity.status(status).body(Map.of("error",Map.of("code",code),"requestId",UUID.randomUUID().toString()));
    }
}
