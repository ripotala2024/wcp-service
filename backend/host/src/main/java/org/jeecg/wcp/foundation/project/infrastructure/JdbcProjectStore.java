package org.jeecg.wcp.foundation.project.infrastructure;

import java.util.List;
import java.util.UUID;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.application.ProjectStore;
import org.jeecg.wcp.foundation.project.domain.Project;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcProjectStore implements ProjectStore {
    private final JdbcTemplate db;
    public JdbcProjectStore(JdbcTemplate db) { this.db=db; }
    private static final RowMapper<Project> PROJECT=(rs,n)->new Project(rs.getString("id"),
        rs.getString("tenant_id"),rs.getString("name"),rs.getString("stage"),
        rs.getString("revision"),rs.getString("status"));
    private static final String SCOPED="""
        SELECT p.id,p.tenant_id,p.name,p.stage,p.revision,p.status
          FROM wcp_project p JOIN wcp_project_grant g
            ON g.tenant_id=p.tenant_id AND g.project_id=p.id
         WHERE p.tenant_id=? AND g.user_id=?
        """;
    @Override public List<Project> list(int tenant,String user) {
        return db.query(SCOPED+" ORDER BY p.updated_at DESC,p.id LIMIT 100",PROJECT,tenant,user);
    }
    private record Receipt(String name,String projectId) {}
    @Override public Project create(int tenant,String user,String commandId,String name) {
        // Application service transaction owns receipt, project and grant atomically.
        // Unique command key serializes competing requests; never overwrite prior payload.
        db.update("""
            INSERT INTO wcp_project_create_receipt(tenant_id,user_id,command_id,request_name)
            VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE command_id=command_id
            """,tenant,user,commandId,name);
        Receipt receipt=db.queryForObject("""
            SELECT request_name,project_id FROM wcp_project_create_receipt
            WHERE tenant_id=? AND user_id=? AND command_id=? FOR UPDATE
            """,(rs,n)->new Receipt(rs.getString(1),rs.getString(2)),tenant,user,commandId);
        if (receipt==null) throw new IllegalStateException("missing receipt");
        if (!receipt.name().equals(name)) throw new ProjectFailure(ProjectFailure.Kind.COMMAND_CONFLICT);
        String id=receipt.projectId();
        if (id==null) {
            id=UUID.randomUUID().toString();
            db.update("INSERT INTO wcp_project(id,tenant_id,name,stage,status) VALUES(?,?,?,'BUDGET','DRAFT')",id,tenant,name);
            db.update("INSERT INTO wcp_project_grant(tenant_id,project_id,user_id) VALUES(?,?,?)",tenant,id,user);
            db.update("UPDATE wcp_project_create_receipt SET project_id=? WHERE tenant_id=? AND user_id=? AND command_id=?",
                    id,tenant,user,commandId);
        }
        List<Project> found=db.query(SCOPED+" AND p.id=? FOR UPDATE",PROJECT,tenant,user,id);
        if (found.size()!=1) throw new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);
        return found.get(0);
    }
}
