package org.jeecg.wcp.foundation.project.infrastructure;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jeecg.wcp.foundation.project.application.ItemStore;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.domain.SectionItem;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcItemStore implements ItemStore {
    private final JdbcTemplate db;
    public JdbcItemStore(JdbcTemplate db) { this.db=db; }
    @Override public LockedSection lock(int tenant,String user,String sectionId) {
        var rows=db.query("""
            SELECT s.profile_version_id,s.input_revision FROM wcp_section s
            JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
            WHERE s.tenant_id=? AND g.user_id=? AND s.id=? FOR UPDATE
            """,(rs,n)->new LockedSection(rs.getString(1),rs.getString(2)),tenant,user,sectionId);
        if(rows.size()!=1) throw new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);
        return rows.get(0);
    }
    @Override public List<SectionItem> list(int tenant,String user,String sectionId) {
        var rows=listForCalculation(tenant,user,sectionId);
        // Explicitly reject legacy over-limit sections rather than hiding items.
        if(rows.size()>MAX_ITEMS) throw new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);
        return rows;
    }
    @Override public List<SectionItem> listForCalculation(int tenant,String user,String sectionId) { return listBounded(tenant,user,sectionId,MAX_ITEMS+1); }
    private List<SectionItem> listBounded(int tenant,String user,String sectionId,int limit) {
        return db.query("""
            SELECT i.* FROM wcp_section_item i JOIN wcp_section s ON s.tenant_id=i.tenant_id AND s.id=i.section_id
            JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
            WHERE i.tenant_id=? AND g.user_id=? AND i.section_id=? ORDER BY i.adopted_revision LIMIT ?
            """,(rs,n)->new SectionItem(rs.getString("id"),rs.getString("section_id"),rs.getString("profile_version_id"),
                rs.getString("quota_id"),rs.getString("adopted_revision"),rs.getBigDecimal("quantity")==null?null:
                rs.getBigDecimal("quantity").stripTrailingZeros().toPlainString()),tenant,user,sectionId,limit);
    }
    private record Receipt(String expected,String quota,String item,String result,String config) {}
    @Override public Optional<Adoption> replay(int tenant,String user,String sectionId,String command,String revision,String quota) {
        var rows=db.query("""
            SELECT r.expected_revision,r.quota_id,r.item_id,r.result_revision,i.profile_version_id
            FROM wcp_item_adopt_receipt r JOIN wcp_section_item i ON i.tenant_id=r.tenant_id AND i.section_id=r.section_id AND i.id=r.item_id
            WHERE r.tenant_id=? AND r.section_id=? AND r.user_id=? AND r.command_id=? FOR UPDATE
            """,(rs,n)->new Receipt(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5)),
            tenant,sectionId,user,command);
        if(rows.isEmpty()) return Optional.empty();
        var r=rows.get(0);
        if(!r.expected().equals(revision)||!r.quota().equals(quota)) throw new ProjectFailure(ProjectFailure.Kind.COMMAND_CONFLICT);
        return Optional.of(new Adoption(r.item(),sectionId,r.config(),r.quota(),r.result()));
    }
    @Override public Adoption adopt(int tenant,String user,String sectionId,String command,String revision,String config,String quota) {
        // ItemService already holds the authorized section row lock and has
        // checked the original command receipt. Use a current locking read,
        // not an older repeatable-read snapshot established during auth.
        var existing=db.queryForList("SELECT id FROM wcp_section_item WHERE tenant_id=? AND section_id=? ORDER BY adopted_revision LIMIT ? FOR UPDATE",
            String.class,tenant,sectionId,MAX_ITEMS);
        if(existing.size()>=MAX_ITEMS) throw new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);
        String item=UUID.randomUUID().toString(); long next=Math.addExact(Long.parseLong(revision),1);
        if(db.update("UPDATE wcp_section SET input_revision=?,calculation_state=CASE WHEN calculation_state='NOT_CALCULATED' THEN 'NOT_CALCULATED' ELSE 'STALE' END WHERE tenant_id=? AND id=? AND input_revision=?",
            next,tenant,sectionId,Long.parseLong(revision))!=1) throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        db.update("INSERT INTO wcp_section_item(id,tenant_id,section_id,profile_version_id,quota_id,adopted_revision) VALUES(?,?,?,?,?,?)",
            item,tenant,sectionId,config,quota,next);
        db.update("INSERT INTO wcp_resource_instance(id,tenant_id,section_id,item_id,profile_version_id,quota_id,line_no) SELECT UUID(),?,?,?,?,?,line_no FROM wcp_quota_consumption WHERE profile_version_id=? AND quota_id=?",
            tenant,sectionId,item,config,quota,config,quota);
        db.update("INSERT INTO wcp_item_adopt_receipt(tenant_id,section_id,user_id,command_id,expected_revision,quota_id,item_id,result_revision) VALUES(?,?,?,?,?,?,?,?)",
            tenant,sectionId,user,command,Long.parseLong(revision),quota,item,next);
        return new Adoption(item,sectionId,config,quota,Long.toString(next));
    }
}
