package org.jeecg.wcpprobe;

import java.util.*;
import org.apache.shiro.SecurityUtils;
import org.jeecg.common.config.TenantContext;
import org.jeecg.common.constant.CommonConstant;
import org.jeecg.common.system.vo.LoginUser;
import org.jeecg.common.util.PasswordUtil;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;

/** Experiment-only fixture and authorization adapter. Not production code. */
@Configuration
class WcpProbeFixture {
  static final int A=91001,B=91002;
  @Bean ApplicationRunner seedWcpProbe(JdbcTemplate db){
    return args -> {
      String password=System.getenv("WCP_PROBE_PASSWORD");
      if(password==null || password.length()<16)throw new IllegalStateException("missing fixture password");
      db.update("INSERT INTO sys_tenant(id,name,status,del_flag,begin_date,end_date,create_time) VALUES(?, 'WCP synthetic A',1,0,NOW(),DATE_ADD(NOW(),INTERVAL 1 YEAR),NOW()),(?, 'WCP synthetic B',1,0,NOW(),DATE_ADD(NOW(),INTERVAL 1 YEAR),NOW())",A,B);
      user(db,"wcp_probe_a",A,password); user(db,"wcp_probe_b",B,password); user(db,"wcp_probe_hq",A,password);
      member(db,"wcp_probe_hq",B);
      permission(db,"wcp_probe_read","wcp:probe:read");
      permission(db,"wcp_probe_edit","wcp:probe:edit");
      role(db,"wcp_probe_ar",A,false);role(db,"wcp_probe_ae",A,true);role(db,"wcp_probe_br",B,false);
      assign(db,"wcp_probe_a","wcp_probe_ae",A);assign(db,"wcp_probe_b","wcp_probe_br",B);
      assign(db,"wcp_probe_hq","wcp_probe_ar",A);assign(db,"wcp_probe_hq","wcp_probe_br",B);
      db.execute("CREATE TABLE wcp_probe_project(id BIGINT PRIMARY KEY,tenant_id INT NOT NULL,amount DECIMAL(24,8) NOT NULL,UNIQUE(tenant_id,id)) ENGINE=InnoDB");
      db.execute("CREATE TABLE wcp_probe_grant(tenant_id INT NOT NULL,project_id BIGINT NOT NULL,user_id VARCHAR(64) NOT NULL,PRIMARY KEY(tenant_id,project_id,user_id),FOREIGN KEY(tenant_id,project_id) REFERENCES wcp_probe_project(tenant_id,id)) ENGINE=InnoDB");
      db.update("INSERT INTO wcp_probe_project VALUES(101,?,100),(102,?,200),(201,?,300),(202,?,400)",A,A,B,B);
      db.update("INSERT INTO wcp_probe_grant VALUES(?,101,'wcp_probe_a'),(?,201,'wcp_probe_b'),(?,101,'wcp_probe_hq'),(?,201,'wcp_probe_hq')",A,B,A,B);
      System.out.println("WCP-HOST FIXTURES_READY");
    };
  }
  void user(JdbcTemplate db,String id,int tenant,String pw){
    String salt=UUID.randomUUID().toString().replace("-","").substring(0,8);
    db.update("INSERT INTO sys_user(id,username,realname,password,salt,status,del_flag,login_tenant_id,create_time,work_no,user_identity) VALUES(?,?,?,?,?,1,0,?,NOW(),?,1)",id,id,id,PasswordUtil.encrypt(id,pw,salt),salt,tenant,id);
    member(db,id,tenant);
  }
  void member(JdbcTemplate db,String id,int tenant){db.update("INSERT INTO sys_user_tenant(id,user_id,tenant_id,status,create_time) VALUES(?,?,?,'1',NOW())",id+"_"+tenant,id,tenant);}
  void permission(JdbcTemplate db,String id,String p){
    db.update("INSERT INTO sys_permission(id,name,perms,menu_type,perms_type,is_leaf,is_route,del_flag,status,sort_no,create_time) VALUES(?,?,?,2,'1',1,0,0,'1',1,NOW())",id,id,p);
  }
  void role(JdbcTemplate db,String id,int tenant,boolean edit){
    db.update("INSERT INTO sys_role(id,role_name,role_code,tenant_id,create_time) VALUES(?,?,?,?,NOW())",id,id,id,tenant);
    db.update("INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES(?,?,?)",id+"_r",id,"wcp_probe_read");
    if(edit)db.update("INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES(?,?,?)",id+"_e",id,"wcp_probe_edit");
  }
  void assign(JdbcTemplate db,String user,String role,int tenant){
    db.update("INSERT INTO sys_user_role(id,user_id,role_id,tenant_id) VALUES(?,?,?,?)",user+"_"+role,user,role,tenant);
  }
}
@RestController
@RequestMapping("/wcp-probe")
class WcpProbeController {
  private final JdbcTemplate db;
  WcpProbeController(JdbcTemplate db){this.db=db;}
  private record Scope(String user,int tenant){}
  private Scope scope(String requested,String perm,long project){
    Object principal=SecurityUtils.getSubject().getPrincipal();
    if(!(principal instanceof LoginUser u))throw denied();
    if(requested==null||!requested.matches("[1-9][0-9]{0,8}")||!requested.equals(TenantContext.getTenant()))throw denied();
    int tenant=Integer.parseInt(requested);
    Integer membership=db.queryForObject("SELECT COUNT(*) FROM sys_user_tenant ut JOIN sys_tenant t ON t.id=ut.tenant_id WHERE ut.user_id=? AND ut.tenant_id=? AND ut.status='1' AND t.status=1 AND t.del_flag=0",Integer.class,u.getId(),tenant);
    if(membership==null||membership!=1)throw denied();
    Integer role=db.queryForObject("SELECT COUNT(*) FROM sys_user_role ur JOIN sys_role r ON r.id=ur.role_id AND r.tenant_id=ur.tenant_id JOIN sys_role_permission rp ON rp.role_id=r.id JOIN sys_permission p ON p.id=rp.permission_id WHERE ur.user_id=? AND ur.tenant_id=? AND p.perms=? AND p.del_flag=0 AND p.status='1'",Integer.class,u.getId(),tenant,perm);
    if(role==null||role<1)throw denied();
    Integer grant=db.queryForObject("SELECT COUNT(*) FROM wcp_probe_grant WHERE tenant_id=? AND project_id=? AND user_id=?",Integer.class,tenant,project,u.getId());
    if(grant==null||grant!=1)throw denied();
    return new Scope(u.getId(),tenant);
  }
  private ResponseStatusException denied(){return new ResponseStatusException(HttpStatus.FORBIDDEN,"WCP denied");}
  // Scoped to this adapter: do not let the upstream generic handler turn 403 into HTTP 200/code 500.
  // Preserve the status and avoid exposing exception details; authorization checks remain unchanged.
  @ExceptionHandler(ResponseStatusException.class)
  public ResponseEntity<Map<String,Object>> rejected(ResponseStatusException failure){
    return ResponseEntity.status(failure.getStatusCode()).body(Map.of(
        "success",false,"code",failure.getStatusCode().value(),"error","WCP_REQUEST_REJECTED"));
  }
  @GetMapping("/project/{id}")
  public Map<String,Object> read(@PathVariable("id") long id,@RequestHeader(name=CommonConstant.TENANT_ID,required=false)String tenant){
    Scope s=scope(tenant,"wcp:probe:read",id);
    String value=db.queryForObject("SELECT CAST(amount AS CHAR) FROM wcp_probe_project WHERE tenant_id=? AND id=?",String.class,s.tenant(),id);
    return Map.of("id",Long.toString(id),"tenant",s.tenant(),"amount",value);
  }
  record Edit(String tenantId,String amount){}
  @PostMapping("/project/{id}")
  @Transactional
  public Map<String,Object> write(@PathVariable("id")long id,@RequestHeader(name=CommonConstant.TENANT_ID,required=false)String tenant,@RequestBody Edit input){
    Scope s=scope(tenant,"wcp:probe:edit",id);
    if(input.tenantId()!=null&&!input.tenantId().equals(Integer.toString(s.tenant())))throw denied();
    java.math.BigDecimal amount=new java.math.BigDecimal(input.amount()).setScale(8,java.math.RoundingMode.UNNECESSARY);
    if(db.update("UPDATE wcp_probe_project SET amount=? WHERE tenant_id=? AND id=?",amount,s.tenant(),id)!=1)throw denied();
    return Map.of("ok",true);
  }
  @GetMapping("/native-permission/{id}")
  public Map<String,Object> nativePermission(@PathVariable("id")long id,@RequestHeader(name=CommonConstant.TENANT_ID,required=false)String tenant){
    scope(tenant,"wcp:probe:read",id);
    return Map.of("nativeEdit",SecurityUtils.getSubject().isPermitted("wcp:probe:edit"));
  }
}
