package org.jeecg.wcp.foundation.standards.infrastructure;

import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.standards.application.ConfigurationCatalog;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcConfigurationCatalog implements ConfigurationCatalog {
    private final JdbcTemplate db;
    public JdbcConfigurationCatalog(JdbcTemplate db) { this.db=db; }
    private static final RowMapper<Configuration> ROW=(rs,n)->new Configuration(
        rs.getString("id"),rs.getString("profile_code"),rs.getString("revision_code"),
        rs.getString("professional"),rs.getString("stage"),rs.getString("evidence_kind"),
        rs.getBoolean("adoption_allowed"),rs.getBoolean("calculation_allowed"),rs.getString("source_ref"),
        rs.getString("quota_version"),rs.getString("resource_version"),rs.getString("rule_version"));
    private static final String SELECT="SELECT * FROM wcp_profile_version WHERE professional='COASTAL' AND stage='BUDGET' AND evidence_kind IN ('SYNTHETIC','REFERENCE_ONLY')";
    @Override public List<Configuration> list() { return db.query(SELECT+" ORDER BY id",ROW); }
    @Override public Optional<Configuration> find(String id) {
        return db.query(SELECT+" AND id=?",ROW,id).stream().findFirst();
    }
}
