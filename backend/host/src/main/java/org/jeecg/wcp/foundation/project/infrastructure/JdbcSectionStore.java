package org.jeecg.wcp.foundation.project.infrastructure;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.application.SectionStore;
import org.jeecg.wcp.foundation.project.domain.Section;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcSectionStore implements SectionStore {
    private final JdbcTemplate db;
    public JdbcSectionStore(JdbcTemplate db) { this.db=db; }
    private static final RowMapper<Section> ROW=(rs,n)->new Section(rs.getString("id"),rs.getString("tenant_id"),
        rs.getString("project_id"),rs.getString("name"),rs.getString("professional"),rs.getString("stage"),
        rs.getString("input_revision"),rs.getString("status"),rs.getString("calculation_state"),
        rs.getString("profile_version_id"),rs.getString("price_id"),rs.getString("rate_id"));
    // Current reads use explicit adoption pointers; creation receipts retain initial versions.
    private static final String SCOPED="""
        SELECT s.*,price.id AS price_id,rate.id AS rate_id
          FROM wcp_section s
          JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
          JOIN wcp_section_adoption a ON a.tenant_id=s.tenant_id AND a.section_id=s.id
          JOIN wcp_section_plan_version price ON price.tenant_id=s.tenant_id AND price.section_id=s.id AND price.plan_kind='PRICE' AND price.revision=a.price_revision
          JOIN wcp_section_plan_version rate ON rate.tenant_id=s.tenant_id AND rate.section_id=s.id AND rate.plan_kind='RATE' AND rate.revision=a.rate_revision
         WHERE s.tenant_id=? AND g.user_id=?
        """;
    @Override public void lockAuthorizedBudgetProject(int tenant,String user,String projectId) {
        // Lock project and explicit grant before examining receipts. All section creators use this order.
        var rows=db.queryForList("""
            SELECT p.id FROM wcp_project p JOIN wcp_project_grant g
             ON g.tenant_id=p.tenant_id AND g.project_id=p.id
            WHERE p.tenant_id=? AND g.user_id=? AND p.id=? AND p.stage='BUDGET' FOR UPDATE
            """,String.class,tenant,user,projectId);
        if(rows.size()!=1) throw new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);
    }
    private record Receipt(String name,String configurationId,String sectionId) {}
    @Override public Optional<Section> replay(int tenant,String user,String projectId,String commandId,String name,String config) {
        var rows=db.query("""
            SELECT request_name,profile_version_id,section_id FROM wcp_section_create_receipt
             WHERE tenant_id=? AND project_id=? AND user_id=? AND command_id=? FOR UPDATE
            """,(rs,n)->new Receipt(rs.getString(1),rs.getString(2),rs.getString(3)),tenant,projectId,user,commandId);
        if(rows.isEmpty()) return Optional.empty();
        var receipt=rows.get(0);
        if(!receipt.name().equals(name)||!receipt.configurationId().equals(config))
            throw new ProjectFailure(ProjectFailure.Kind.COMMAND_CONFLICT);
        // Use a locking read: the authorization lock and receipt may follow a concurrent commit.
        var original=db.query(SCOPED.replace("price.revision=a.price_revision","price.revision=1").replace("rate.revision=a.rate_revision","rate.revision=1")+" AND s.id=? FOR UPDATE",ROW,tenant,user,receipt.sectionId());
        if(original.size()!=1) throw new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);
        var s=original.get(0);
        return Optional.of(new Section(s.id(),s.tenantId(),s.projectId(),receipt.name(),"COASTAL","BUDGET","0","DRAFT",
            "NOT_CALCULATED",receipt.configurationId(),s.pricePlanVersionId(),s.ratePlanVersionId()));
    }
    @Override public Section create(int tenant,String user,String projectId,String commandId,String name,String config) {
        String id=UUID.randomUUID().toString(),price=UUID.randomUUID().toString(),rate=UUID.randomUUID().toString();
        db.update("INSERT INTO wcp_section(id,tenant_id,project_id,profile_version_id,name,professional,stage) VALUES(?,?,?,?,?,'COASTAL','BUDGET')",
            id,tenant,projectId,config,name);
        db.update("INSERT INTO wcp_section_plan_version(id,tenant_id,section_id,plan_kind,revision,state) VALUES(?,?,?,'PRICE',1,'EMPTY'),(?,?,?,'RATE',1,'EMPTY')",
            price,tenant,id,rate,tenant,id);
        db.update("INSERT INTO wcp_section_adoption(tenant_id,section_id) VALUES(?,?)",tenant,id);
        db.update("INSERT INTO wcp_section_create_receipt(tenant_id,project_id,user_id,command_id,request_name,profile_version_id,section_id) VALUES(?,?,?,?,?,?,?)",
            tenant,projectId,user,commandId,name,config,id);
        return new Section(id,Integer.toString(tenant),projectId,name,"COASTAL","BUDGET","0","DRAFT","NOT_CALCULATED",config,price,rate);
    }
    @Override public Optional<Section> find(int tenant,String user,String sectionId) {
        return db.query(SCOPED+" AND s.id=?",ROW,tenant,user,sectionId).stream().findFirst();
    }
    @Override public List<Section> list(int tenant,String user,String projectId) {
        var permitted=db.queryForObject("SELECT COUNT(*) FROM wcp_project_grant WHERE tenant_id=? AND user_id=? AND project_id=?",
            Integer.class,tenant,user,projectId);
        if(!Integer.valueOf(1).equals(permitted)) throw new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);
        return db.query(SCOPED+" AND s.project_id=? ORDER BY s.created_at,s.id LIMIT 100",ROW,tenant,user,projectId);
    }
}
