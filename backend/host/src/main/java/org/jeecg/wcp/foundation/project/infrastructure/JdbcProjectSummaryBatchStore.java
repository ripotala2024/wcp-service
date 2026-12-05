package org.jeecg.wcp.foundation.project.infrastructure;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.application.ProjectSummaryBatchStore;
import org.jeecg.wcp.foundation.project.application.ProjectSummaryService;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcProjectSummaryBatchStore implements ProjectSummaryBatchStore {
    private final JdbcTemplate db;
    public JdbcProjectSummaryBatchStore(JdbcTemplate db){this.db=db;}
    private static final String SCOPED="""
        SELECT b.* FROM wcp_project_calc_run b JOIN wcp_project_grant g
         ON g.tenant_id=b.tenant_id AND g.project_id=b.project_id
        WHERE b.tenant_id=? AND g.user_id=? AND b.project_id=?
        """;
    private static final RowMapper<Header> HEADER=(rs,n)->new Header(rs.getString("id"),rs.getString("project_id"),
        rs.getString("project_name"),rs.getString("mode"),false,rs.getInt("selected_count"),rs.getInt("unselected_count"),
        rs.getString("selected_total"),rs.getString("scope_hash"),rs.getTimestamp("frozen_at").toInstant().toString());

    private Batch members(int tenant,String project,Header header){
        var rows=db.query("""
            SELECT member_order,section_id,section_name,source_run_id,input_revision,configuration_id,
                   price_version_id,rate_version_id,quota_version,resource_version,rule_version,engine_version,build_id,total_amount
            FROM wcp_project_run_member
            WHERE tenant_id=? AND project_id=? AND project_run_id=?
            ORDER BY member_order LIMIT 101
            """,(rs,n)->new Member(rs.getInt(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5),
               rs.getString(6),rs.getString(7),rs.getString(8),rs.getString(9),rs.getString(10),rs.getString(11),
               rs.getString(12),rs.getString(13),rs.getString(14)),tenant,project,header.batchId());
        return new Batch(header,List.copyOf(rows));
    }
    @Override public Optional<Batch> findByCommand(int tenant,String user,String project,String command){
        return db.query(SCOPED+" AND b.user_id=? AND b.command_id=?",HEADER,tenant,user,project,user,command)
            .stream().findFirst().map(h->members(tenant,project,h));
    }
    @Override public Optional<Batch> read(int tenant,String user,String project,String batch){
        return db.query(SCOPED+" AND b.id=?",HEADER,tenant,user,project,batch)
            .stream().findFirst().map(h->members(tenant,project,h));
    }
    @Override public List<Header> list(int tenant,String user,String project,int limit){
        return db.query(SCOPED+" ORDER BY b.frozen_at DESC,b.id DESC LIMIT ?",HEADER,tenant,user,project,limit);
    }
    @Override public Batch create(int tenant,String user,String command,String hash,ProjectSummaryService.Preview preview){
        String id=UUID.randomUUID().toString();
        db.update("""
            INSERT INTO wcp_project_calc_run(id,tenant_id,project_id,project_name,user_id,command_id,scope_hash,mode,
              selected_count,unselected_count,selected_total)
            VALUES(?,?,?,?,?,?,?,?,?,?,?)
            """,id,tenant,preview.projectId(),preview.projectName(),user,command,hash,MODE,
            preview.selectedCount(),preview.unselectedCount(),preview.selectedSectionTotal());
        int order=0;
        for(var m:preview.members())db.update("""
            INSERT INTO wcp_project_run_member(tenant_id,project_id,project_run_id,member_order,section_id,section_name,
              source_run_id,input_revision,configuration_id,price_version_id,rate_version_id,quota_version,resource_version,
              rule_version,engine_version,build_id,total_amount)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,tenant,preview.projectId(),id,++order,m.sectionId(),m.sectionName(),m.runId(),m.inputRevision(),
            m.configurationId(),m.pricePlanVersionId(),m.ratePlanVersionId(),m.quotaVersion(),m.resourceVersion(),
            m.ruleVersion(),m.engineVersion(),m.buildId(),m.total());
        return read(tenant,user,preview.projectId(),id).orElseThrow(()->new ProjectFailure(ProjectFailure.Kind.FORBIDDEN));
    }
}
