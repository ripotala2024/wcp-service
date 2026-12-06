package org.jeecg.wcp.foundation.standards.infrastructure;

import java.util.Map;
import java.util.UUID;
import org.jeecg.common.constant.CommonConstant;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.standards.application.OrdinaryReferenceRunService;
import org.jeecg.wcp.foundation.standards.application.OrdinaryReferenceReportXlsx;
import org.springframework.http.MediaType;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("wcp-foundation")
@RequestMapping("/api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference-runs")
public class OrdinaryReferenceRunController {
    private final OrdinaryReferenceRunService service;
    public OrdinaryReferenceRunController(OrdinaryReferenceRunService service){this.service=service;}
    @GetMapping
    public ResponseEntity<Map<String,Object>> list(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query){
        validate(token,query);return ok(service.list(tenant));
    }
    @GetMapping("/{id}")
    public ResponseEntity<Map<String,Object>> read(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("id") String id){
        validate(token,query);return ok(service.read(tenant,id,false));
    }
    @GetMapping("/{id}/reference-report.xlsx")
    public ResponseEntity<byte[]> report(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,@PathVariable("id") String id){
        validate(token,query);
        var r=service.report(tenant,id);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(OrdinaryReferenceReportXlsx.MIME))
            .header("Cache-Control","no-store").header("X-Content-Type-Options","nosniff")
            .header("Content-Disposition","attachment; filename=\"wcp-reference-only-"+r.runId()+".xlsx\"")
            .header("X-WCP-Reference-Report-Version",OrdinaryReferenceReportXlsx.VERSION)
            .header("X-WCP-Reference-Run-Id",r.runId()).header("X-WCP-Reference-Receipt-Sha256",r.receiptSha256())
            .header("X-WCP-Reference-Report-Sha256",r.sha256()).contentLength(r.bytes().length).body(r.bytes());
    }
    @PostMapping("/create/{kind}")
    public ResponseEntity<Map<String,Object>> create(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("kind") String kind,@RequestBody String body){
        validate(token,query);return ok(service.create(tenant,kind,body));
    }
    @PostMapping("/create-source/{kind}")
    public ResponseEntity<Map<String,Object>> createSource(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("kind") String kind,@RequestBody String body){
        validate(token,query);return ok(service.createSource(tenant,kind,body));
    }
    @PostMapping("/{id}/replay")
    public ResponseEntity<Map<String,Object>> replay(@RequestHeader(name=CommonConstant.TENANT_ID,required=false) String tenant,
        @RequestHeader(name="X-Access-Token",required=false) String token,@RequestParam Map<String,String> query,
        @PathVariable("id") String id,@RequestBody(required=false) String body){
        validate(token,query);
        if(body!=null&&!body.isBlank())throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        return ok(service.read(tenant,id,true));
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
