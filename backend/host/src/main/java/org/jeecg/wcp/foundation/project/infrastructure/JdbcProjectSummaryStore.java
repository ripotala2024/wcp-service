package org.jeecg.wcp.foundation.project.infrastructure;

import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.project.application.ProjectSummaryStore;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcProjectSummaryStore implements ProjectSummaryStore {
    private final JdbcTemplate db;
    public JdbcProjectSummaryStore(JdbcTemplate db) { this.db=db; }

    @Override public Optional<ProjectInfo> project(int tenant,String user,String projectId) {
        return db.query("""
            SELECT p.id,p.name,p.stage FROM wcp_project p
            JOIN wcp_project_grant g ON g.tenant_id=p.tenant_id AND g.project_id=p.id
            WHERE p.tenant_id=? AND g.user_id=? AND p.id=?
            """,(rs,n)->new ProjectInfo(rs.getString(1),rs.getString(2),rs.getString(3)),
            tenant,user,projectId).stream().findFirst();
    }

    @Override public List<Row> sections(int tenant,String user,String projectId,int limit) {
        // Do not drop an incomplete section because its adoption or current pointer is absent.
        // The single SQL read provides a consistent section snapshot in the service transaction.
        return db.query("""
            SELECT s.id AS section_id,s.name AS section_name,s.professional,s.stage,s.input_revision,
                   s.calculation_state,s.profile_version_id,p.id AS price_id,f.id AS rate_id,
                   r.id AS run_id,r.input_revision AS run_revision,r.status AS run_status,
                   r.configuration_id AS run_configuration_id,r.price_version_id AS run_price_id,
                   r.rate_version_id AS run_rate_id,r.quota_version,r.resource_version,r.rule_version,r.engine_version,r.build_id,r.total_amount
            FROM wcp_section s
            JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
            LEFT JOIN wcp_section_adoption a ON a.tenant_id=s.tenant_id AND a.section_id=s.id
            LEFT JOIN wcp_section_plan_version p ON p.tenant_id=s.tenant_id AND p.section_id=s.id AND p.plan_kind='PRICE' AND p.revision=a.price_revision
            LEFT JOIN wcp_section_plan_version f ON f.tenant_id=s.tenant_id AND f.section_id=s.id AND f.plan_kind='RATE' AND f.revision=a.rate_revision
            LEFT JOIN wcp_section_current_result c ON c.tenant_id=s.tenant_id AND c.section_id=s.id
            LEFT JOIN wcp_calc_run r ON r.tenant_id=s.tenant_id AND r.section_id=s.id AND r.id=c.run_id
            WHERE s.tenant_id=? AND g.user_id=? AND s.project_id=?
            ORDER BY s.created_at,s.id LIMIT ?
            """,(rs,n)->new Row(rs.getString("section_id"),rs.getString("section_name"),
              rs.getString("professional"),rs.getString("stage"),rs.getString("input_revision"),
              rs.getString("calculation_state"),rs.getString("profile_version_id"),rs.getString("price_id"),rs.getString("rate_id"),
              rs.getString("run_id"),rs.getString("run_revision"),rs.getString("run_status"),rs.getString("run_configuration_id"),
              rs.getString("run_price_id"),rs.getString("run_rate_id"),rs.getString("quota_version"),rs.getString("resource_version"),rs.getString("rule_version"),rs.getString("engine_version"),
              rs.getString("build_id"),rs.getString("total_amount")),tenant,user,projectId,limit);
    }
}
