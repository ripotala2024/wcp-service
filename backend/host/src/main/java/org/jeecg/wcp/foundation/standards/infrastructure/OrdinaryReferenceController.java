package org.jeecg.wcp.foundation.standards.infrastructure;

import java.util.Map;
import java.util.UUID;
import org.jeecg.common.constant.CommonConstant;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.standards.application.OrdinaryReferenceService;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("wcp-foundation")
@RequestMapping("/api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference")
public class OrdinaryReferenceController {
    private final OrdinaryReferenceService service;
    public OrdinaryReferenceController(OrdinaryReferenceService service){this.service=service;}
    @GetMapping("/{kind}")
    public ResponseEntity<Map<String,Object>> source(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("kind") String kind){
        validate(token,query);return ok(service.source(tenant,kind));
    }
    @PostMapping("/{kind}/direct-preview")
    public ResponseEntity<Map<String,Object>> direct(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("kind") String kind,@RequestBody Map<String,Object> body){
        validate(token,query);return ok(service.preview(tenant,kind,body,false));
    }
    @PostMapping("/{kind}/fee-preview")
    public ResponseEntity<Map<String,Object>> fee(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("kind") String kind,@RequestBody Map<String,Object> body){
        validate(token,query);return ok(service.preview(tenant,kind,body,true));
    }
    private static void validate(String token,Map<String,String> query){
        if(token==null||token.isBlank())throw new ProjectFailure(ProjectFailure.Kind.UNAUTHENTICATED);
        if(!query.isEmpty())throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
    }
    private static ResponseEntity<Map<String,Object>> ok(Object data){
        return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("data",data,"requestId",UUID.randomUUID().toString()));
    }
    @ExceptionHandler(ProjectFailure.class)
    public ResponseEntity<Map<String,Object>> failure(ProjectFailure e){
        int status=switch(e.kind()){
            case UNAUTHENTICATED -> 401;case FORBIDDEN -> 403;case INVALID_INPUT -> 400;
            case COMMAND_CONFLICT,REVISION_CONFLICT -> 409;case CONFIGURATION_UNAVAILABLE,CALCULATION_LIMIT -> 422;
        };
        return error(status,e.kind().name());
    }
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String,Object>> malformed(){return error(400,"INVALID_INPUT");}
    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Map<String,Object>> unavailable(){return error(503,"PERSISTENCE_UNAVAILABLE");}
    private static ResponseEntity<Map<String,Object>> error(int status,String code){
        return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",Map.of("code",code),"requestId",UUID.randomUUID().toString()));
    }
}
