import java.sql.*;
import java.util.UUID;
import org.jeecg.common.util.PasswordUtil;

/** Test-only command; never copied into the application jar. */
public final class SeedProjects {
    private static void update(Connection c,String sql,Object... args)throws SQLException {
        try(var p=c.prepareStatement(sql)) {
            for(int i=0;i<args.length;i++) p.setObject(i+1,args[i]);
            p.executeUpdate();
        }
    }
    private static void user(Connection c,String id,int tenant,String pw)throws SQLException {
        String salt=UUID.randomUUID().toString().replace("-","").substring(0,8);
        update(c,"INSERT INTO sys_user(id,username,realname,password,salt,status,del_flag,login_tenant_id,create_time,work_no,user_identity) VALUES(?,?,?,?,?,1,0,?,NOW(),?,1)",id,id,id,PasswordUtil.encrypt(id,pw,salt),salt,tenant,id);
        update(c,"INSERT INTO sys_user_tenant(id,user_id,tenant_id,status,create_time) VALUES(?,?,?,'1',NOW())",id+"_membership",id,tenant);
    }
    private static void role(Connection c,String id,int tenant,boolean create)throws SQLException {
        update(c,"INSERT INTO sys_role(id,role_name,role_code,tenant_id,create_time) VALUES(?,?,?,?,NOW())",id,id,id,tenant);
        update(c,"INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES(?,?,?)",id+"_read",id,"wcp_mvp_read");
        if(create) update(c,"INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES(?,?,?)",id+"_create",id,"wcp_mvp_create");
    }
    public static void main(String[] args)throws Exception {
        String password=System.getenv("WCP_PROBE_PASSWORD");
        if(password==null||password.length()<16)throw new IllegalStateException("missing synthetic fixture credential");
        try(var c=DriverManager.getConnection("jdbc:mysql://127.0.0.1:"+System.getenv("WCP_MYSQL_PORT")+"/jeecg-boot?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC","wcp_app",System.getenv("WCP_APP_PASSWORD"))) {
            c.setAutoCommit(false);
            update(c,"INSERT INTO sys_tenant(id,name,status,del_flag,begin_date,end_date,create_time) VALUES(91001,'Synthetic A',1,0,NOW(),DATE_ADD(NOW(),INTERVAL 1 YEAR),NOW()),(91002,'Synthetic B',1,0,NOW(),DATE_ADD(NOW(),INTERVAL 1 YEAR),NOW())");
            for(String id:new String[]{"wcp_mvp_a","wcp_mvp_view","wcp_mvp_other"}) user(c,id,91001,password);
            user(c,"wcp_mvp_b",91002,password);
            for(String action:new String[]{"read","create"}) update(c,"INSERT INTO sys_permission(id,name,perms,menu_type,perms_type,is_leaf,is_route,del_flag,status,sort_no,create_time) VALUES(?,?,?,2,'1',1,0,0,'1',1,NOW())","wcp_mvp_"+action,"wcp_mvp_"+action,"wcp:project:"+action);
            role(c,"wcp_mvp_role_a",91001,true); role(c,"wcp_mvp_role_b",91002,true); role(c,"wcp_mvp_role_view",91001,false);
            for(String[] a:new String[][]{{"wcp_mvp_a","wcp_mvp_role_a","91001"},{"wcp_mvp_other","wcp_mvp_role_a","91001"},{"wcp_mvp_view","wcp_mvp_role_view","91001"},{"wcp_mvp_b","wcp_mvp_role_b","91002"}})
                update(c,"INSERT INTO sys_user_role(id,user_id,role_id,tenant_id) VALUES(?,?,?,?)",a[0]+"_role",a[0],a[1],Integer.parseInt(a[2]));
            c.commit();
        }
        System.out.println("WCP-PROJECT SYNTHETIC_ACCOUNTS_CREATED");
    }
}
