package org.jeecg.wcp.foundation.project.infrastructure;

import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jeecg.common.constant.CommonConstant;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.application.SectionService;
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
    public SectionController(SectionService service) { this.service=service; }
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
    private static Map<String,Object> response(Object data) { return Map.of("data",data,"requestId",UUID.randomUUID().toString()); }
    private static void validate(String token,Map<String,String> query) {
        if(token==null||token.isBlank()) throw new ProjectFailure(ProjectFailure.Kind.UNAUTHENTICATED);
        if(!query.isEmpty()) throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
    }
    @ExceptionHandler(ProjectFailure.class)
    public ResponseEntity<Map<String,Object>> failure(ProjectFailure e) {
        int status=switch(e.kind()) {
            case UNAUTHENTICATED -> 401; case FORBIDDEN -> 403; case INVALID_INPUT -> 400;
            case COMMAND_CONFLICT -> 409; case CONFIGURATION_UNAVAILABLE -> 422;
        };
        return error(status,e.kind().name());
    }
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String,Object>> malformed() { return error(400,"INVALID_INPUT"); }
    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Map<String,Object>> unavailable() { return error(503,"PERSISTENCE_UNAVAILABLE"); }
    private static ResponseEntity<Map<String,Object>> error(int status,String code) {
        return ResponseEntity.status(status).body(Map.of("error",Map.of("code",code),"requestId",UUID.randomUUID().toString()));
    }
}
