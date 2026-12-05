package org.jeecg.wcp.foundation.project.infrastructure;

import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jeecg.common.constant.CommonConstant;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.application.SectionService;
import org.jeecg.wcp.foundation.project.application.ItemService;
import org.jeecg.wcp.foundation.project.application.InputService;
import org.jeecg.wcp.foundation.project.application.XSReferenceService;
import org.jeecg.wcp.foundation.project.application.SectionEditLeaseService;
import org.jeecg.wcp.foundation.project.application.SectionEditLeaseStore;
import org.jeecg.wcp.foundation.calculation.application.CalculationService;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("wcp-foundation")
@RequestMapping("/api/v1")
public class SectionController {
    private final SectionService service;
    private final ItemService items;
    private final InputService inputs;
    private final CalculationService calculations;
    private final SectionEditLeaseService leases;
    private final XSReferenceService xs;
    public SectionController(SectionService service,ItemService items,InputService inputs,CalculationService calculations,SectionEditLeaseService leases,XSReferenceService xs) {
        this.service=service; this.items=items; this.inputs=inputs; this.calculations=calculations; this.leases=leases;this.xs=xs;
    }
    @PostMapping("/sections/{sectionId}/edit-lease/acquire")
    public ResponseEntity<Map<String,Object>> acquireLease(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("sectionId") String section,@RequestBody Map<String,Object> body) {
        validate(token,query);
        if(!body.keySet().equals(Set.of("clientId"))||!(body.get("clientId") instanceof String client)) throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return leaseResponse(leases.acquire(tenant,section,client));
    }
    @PostMapping("/sections/{sectionId}/edit-lease/renew")
    public ResponseEntity<Map<String,Object>> renewLease(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("sectionId") String section,@RequestBody Map<String,Object> body) {
        validate(token,query); return leaseResponse(leases.renew(tenant,section,leaseBody(body)));
    }
    @PostMapping("/sections/{sectionId}/edit-lease/release")
    public ResponseEntity<Map<String,Object>> releaseLease(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("sectionId") String section,@RequestBody Map<String,Object> body) {
        validate(token,query); return leaseResponse(Map.of("released",leases.release(tenant,section,leaseBody(body))));
    }
    private static SectionEditLeaseStore.Proof leaseBody(Map<String,Object> body) {
        if(!body.keySet().equals(Set.of("leaseId","fence"))||!(body.get("leaseId") instanceof String id)||
            !(body.get("fence") instanceof String fence)) throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return new SectionEditLeaseStore.Proof(id,fence);
    }
    private static ResponseEntity<Map<String,Object>> leaseResponse(Object value) {
        return ResponseEntity.ok().header("Cache-Control","no-store").body(response(value));
    }
    private static SectionEditLeaseStore.Proof proof(String id,String fence) {
        if(id==null&&fence==null)return null;
        if(id==null||fence==null)throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return new SectionEditLeaseStore.Proof(id,fence);
    }
    @GetMapping("/session")
    public Map<String,Object> session(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query) {
        validate(token,query);
        var scope=service.session(tenant);
        return response(Map.of("userId",scope.user(),"tenantId",Integer.toString(scope.tenant())));
    }
    @GetMapping("/standards/configurations")
    public Map<String,Object> configurations(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query) {
        validate(token,query); return response(service.configurations(tenant));
    }
    @GetMapping("/projects/{projectId}/sections")
    public Map<String,Object> list(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("projectId") String projectId) {
        validate(token,query); return response(service.list(tenant,projectId));
    }
    @PostMapping("/projects/{projectId}/sections")
    public Map<String,Object> create(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("projectId") String projectId,
        @RequestBody Map<String,Object> body) {
        validate(token,query);
        if(!body.keySet().equals(Set.of("commandId","name","configurationId")) ||
            !(body.get("commandId") instanceof String commandId) || !(body.get("name") instanceof String name) ||
            !(body.get("configurationId") instanceof String config)) throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return response(service.create(tenant,projectId,commandId,name,config));
    }
    @GetMapping("/sections/{sectionId}")
    public Map<String,Object> get(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("sectionId") String sectionId) {
        validate(token,query); return response(service.get(tenant,sectionId));
    }
    @GetMapping("/standards/{configId}/quotas")
    public Map<String,Object> quotas(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("configId") String config) {
        if(!query.isEmpty()&&!query.keySet().equals(Set.of("q"))) throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        validate(token,Map.of()); return response(items.quotas(tenant,config,query.getOrDefault("q","")));
    }
    @GetMapping("/standards/{configId}/quotas/{quotaId}")
    public Map<String,Object> quota(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("configId") String config,@PathVariable("quotaId") String quota) {
        validate(token,query); return response(items.quota(tenant,config,quota));
    }
    @GetMapping("/sections/{sectionId}/items")
    public Map<String,Object> items(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("sectionId") String section) {
        validate(token,query); return response(items.items(tenant,section));
    }
    @PostMapping("/sections/{sectionId}/items")
    public Map<String,Object> adopt(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("sectionId") String section,
        @RequestHeader(name="X-WCP-Lease-Id",required=false) String leaseId,
        @RequestHeader(name="X-WCP-Lease-Fence",required=false) String fence,@RequestBody Map<String,Object> body) {
        validate(token,query);
        if(!body.keySet().equals(Set.of("commandId","expectedRevision","quotaId"))||
            !(body.get("commandId") instanceof String command)||!(body.get("expectedRevision") instanceof String revision)||
            !(body.get("quotaId") instanceof String quota)) throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return response(items.adopt(tenant,section,command,revision,quota,proof(leaseId,fence)));
    }
    @PostMapping("/sections/{sectionId}/items/{itemId}/xs-preview")
    public ResponseEntity<Map<String,Object>> xsPreview(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("sectionId") String section,@PathVariable("itemId") String item,@RequestBody Map<String,Object> body) {
        validate(token,query);
        if(!body.keySet().equals(Set.of("expectedRevision","quotaFactor","laborFactor","materialFactor","machineFactor"))||
            !(body.get("expectedRevision") instanceof String revision)||!(body.get("quotaFactor") instanceof String quota)||
            !(body.get("laborFactor") instanceof String labor)||!(body.get("materialFactor") instanceof String material)||
            !(body.get("machineFactor") instanceof String machine))throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return ResponseEntity.ok().header("Cache-Control","no-store").body(response(xs.preview(tenant,section,item,revision,
            new XSReferenceService.Factors(quota,labor,material,machine))));
    }
    @GetMapping("/sections/{sectionId}/inputs")
    public Map<String,Object> inputs(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("sectionId") String section) {
        validate(token,query); return response(inputs.read(tenant,section));
    }
    @PatchMapping("/sections/{sectionId}/inputs")
    public Map<String,Object> save(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("sectionId") String section,
        @RequestHeader(name="X-WCP-Lease-Id",required=false) String leaseId,
        @RequestHeader(name="X-WCP-Lease-Fence",required=false) String fence,@RequestBody Map<String,Object> body) {
        validate(token,query);
        if(!body.keySet().equals(Set.of("commandId","expectedRevision","changes"))||
            !(body.get("commandId") instanceof String command)||!(body.get("expectedRevision") instanceof String revision))
            throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return response(inputs.save(tenant,section,command,revision,body.get("changes"),proof(leaseId,fence)));
    }
    @GetMapping("/sections/{sectionId}/calculations")
    public Map<String,Object> calculations(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("sectionId") String section) {
        validate(token,query); return response(calculations.list(tenant,section));
    }
    @PostMapping("/sections/{sectionId}/calculations")
    public ResponseEntity<Map<String,Object>> calculate(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("sectionId") String section,
        @RequestHeader(name="X-WCP-Lease-Id",required=false) String leaseId,
        @RequestHeader(name="X-WCP-Lease-Fence",required=false) String fence,@RequestBody Map<String,Object> body) {
        validate(token,query);
        if(!body.keySet().equals(Set.of("commandId","expectedRevision"))||
            !(body.get("commandId") instanceof String command)||!(body.get("expectedRevision") instanceof String revision))
            throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        var run=calculations.calculate(tenant,section,command,revision,proof(leaseId,fence));
        if("FAILED".equals(run.status())) return ResponseEntity.status(422).body(Map.of("error",Map.of("code","CALCULATION_FAILED","runId",run.runId()),"data",run,"requestId",UUID.randomUUID().toString()));
        return ResponseEntity.ok(response(run));
    }
    @GetMapping("/calculations/{runId}")
    public Map<String,Object> calculation(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("runId") String run) {
        validate(token,query); return response(calculations.read(tenant,run));
    }
    @GetMapping("/calculations/{runId}/trace")
    public Map<String,Object> trace(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("runId") String run) {
        validate(token,query); return response(calculations.trace(tenant,run));
    }
    @GetMapping("/calculations/{runId}/report")
    public Map<String,Object> report(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("runId") String run) {
        validate(token,query); return response(calculations.report(tenant,run));
    }
    @GetMapping("/calculations/{runId}/report.xlsx")
    public ResponseEntity<byte[]> reportExcel(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("runId") String run) {
        validate(token,query);
        var trace=calculations.report(tenant,run);
        return ResponseEntity.ok()
            .header("Content-Disposition","attachment; filename=\"wcp-synthetic-"+trace.run().runId()+".xlsx\"")
            .header("Cache-Control","no-store")
            .contentType(org.springframework.http.MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
            .body(org.jeecg.wcp.foundation.calculation.application.SyntheticReportXlsx.write(trace));
    }
    private static Map<String,Object> response(Object data) { return Map.of("data",data,"requestId",UUID.randomUUID().toString()); }
    private static void validate(String token,Map<String,String> query) {
        if(token==null||token.isBlank()) throw new ProjectFailure(ProjectFailure.Kind.UNAUTHENTICATED);
        if(!query.isEmpty()) throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
    }
    @ExceptionHandler(ProjectFailure.class)
    public ResponseEntity<Map<String,Object>> failure(ProjectFailure e) {
        int status=switch(e.kind()) {
            case UNAUTHENTICATED -> 401; case FORBIDDEN -> 403; case INVALID_INPUT -> 400;
            case COMMAND_CONFLICT, REVISION_CONFLICT -> 409; case CONFIGURATION_UNAVAILABLE, CALCULATION_LIMIT -> 422;
        };
        return error(status,e.kind().name());
    }
    @ExceptionHandler(SectionEditLeaseStore.Conflict.class)
    public ResponseEntity<Map<String,Object>> leaseConflict(SectionEditLeaseStore.Conflict e) {
        return error(409,e.reason()==SectionEditLeaseStore.Reason.OCCUPIED?"EDIT_LEASE_OCCUPIED":"EDIT_LEASE_LOST");
    }
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String,Object>> malformed() { return error(400,"INVALID_INPUT"); }
    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Map<String,Object>> unavailable() { return error(503,"PERSISTENCE_UNAVAILABLE"); }
    private static ResponseEntity<Map<String,Object>> error(int status,String code) {
        return ResponseEntity.status(status).body(Map.of("error",Map.of("code",code),"requestId",UUID.randomUUID().toString()));
    }
}
