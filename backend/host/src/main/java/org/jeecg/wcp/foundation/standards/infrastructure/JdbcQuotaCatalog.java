package org.jeecg.wcp.foundation.standards.infrastructure;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.standards.application.QuotaCatalog;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcQuotaCatalog implements QuotaCatalog {
    private final JdbcTemplate db;
    public JdbcQuotaCatalog(JdbcTemplate db) { this.db=db; }
    private static String decimal(BigDecimal value) { return value.stripTrailingZeros().toPlainString(); }
    private static final String SELECT="""
        SELECT q.*,p.quota_version,p.resource_version FROM wcp_quota q
          JOIN wcp_profile_version p ON p.id=q.profile_version_id
         WHERE p.id=? AND p.evidence_kind='SYNTHETIC' AND p.adoption_allowed=TRUE
        """;
    private List<Resource> resources(String config,String quota) {
        return db.query("""
            SELECT c.line_no,c.consumption,r.* FROM wcp_quota_consumption c
            JOIN wcp_resource r ON r.profile_version_id=c.profile_version_id AND r.id=c.resource_id
            WHERE c.profile_version_id=? AND c.quota_id=? ORDER BY c.line_no
            """,(rs,n)->new Resource(rs.getString("line_no"),rs.getString("id"),rs.getString("name"),
                rs.getString("resource_kind"),rs.getString("unit"),decimal(rs.getBigDecimal("consumption")),
                decimal(rs.getBigDecimal("base_price")),rs.getString("source_ref")),config,quota);
    }
    private List<Quota> query(String suffix,Object... args) {
        var rows=db.query(SELECT+suffix,(rs,n)->new Quota(rs.getString("id"),rs.getString("code"),rs.getString("name"),
            rs.getString("unit"),decimal(rs.getBigDecimal("basis")),rs.getString("source_ref"),
            rs.getString("profile_version_id"),rs.getString("quota_version"),rs.getString("resource_version"),List.of()),args);
        return rows.stream().map(q->new Quota(q.id(),q.code(),q.name(),q.unit(),q.basis(),q.sourceRef(),
            q.configurationId(),q.quotaVersion(),q.resourceVersion(),resources(q.configurationId(),q.id()))).toList();
    }
    @Override public List<Quota> list(String config,String query) {
        // Literal substring search, not caller-controlled LIKE patterns.
        return query(" AND (LOCATE(?,q.code)>0 OR LOCATE(?,q.name)>0) ORDER BY q.code LIMIT 100",config,query,query);
    }
    @Override public Optional<Quota> find(String config,String id) {
        return query(" AND q.id=?",config,id).stream().findFirst();
    }
}
