package org.jeecg.wcp.foundation;

import java.util.Map;
import java.util.Objects;
import org.springframework.context.annotation.Profile;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Version-neutral operational endpoints; intentionally outside /api/v1. */
@RestController
@Profile("wcp-foundation")
public final class HealthController {
    private final JdbcTemplate healthDb;
    private final RedisConnectionFactory redis;

    public HealthController(JdbcTemplate db, RedisConnectionFactory redis) {
        // A private template avoids changing timeout settings for business queries.
        this.healthDb = new JdbcTemplate(Objects.requireNonNull(db.getDataSource()));
        this.healthDb.setQueryTimeout(2);
        this.redis = redis;
    }

    @GetMapping("/health/live")
    public Map<String, String> live() {
        return Map.of("status", "UP");
    }

    @GetMapping("/health/ready")
    public ResponseEntity<Map<String, String>> ready() {
        try {
            healthDb.queryForObject("SELECT 1", Integer.class);
        } catch (RuntimeException unavailable) {
            return down("MYSQL_UNAVAILABLE");
        }
        try {
            Integer applied = healthDb.queryForObject(
                "SELECT COUNT(*) FROM wcp_schema_migration WHERE version IN ('V001','V002','V003','V004','V005','V006')", Integer.class);
            if (!Integer.valueOf(6).equals(applied)) return down("MIGRATION_REQUIRED");
            healthDb.queryForList("SELECT id, tenant_id FROM wcp_project LIMIT 0");
            healthDb.queryForList("SELECT project_id,user_id FROM wcp_project_grant LIMIT 0");
            healthDb.queryForList("SELECT command_id,project_id FROM wcp_project_create_receipt LIMIT 0");
            healthDb.queryForList("SELECT id,profile_code,revision_code FROM wcp_profile_version LIMIT 0");
            healthDb.queryForList("SELECT id,tenant_id,project_id,profile_version_id FROM wcp_section LIMIT 0");
            healthDb.queryForList("SELECT id,section_id,plan_kind,revision FROM wcp_section_plan_version LIMIT 0");
            healthDb.queryForList("SELECT command_id,section_id FROM wcp_section_create_receipt LIMIT 0");
            healthDb.queryForList("SELECT profile_version_id,id FROM wcp_quota LIMIT 0");
            healthDb.queryForList("SELECT profile_version_id,id FROM wcp_resource LIMIT 0");
            healthDb.queryForList("SELECT profile_version_id,quota_id,line_no FROM wcp_quota_consumption LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,id FROM wcp_section_item LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,command_id FROM wcp_item_adopt_receipt LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,price_revision,rate_revision FROM wcp_section_adoption LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,item_id,id FROM wcp_resource_instance LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,plan_revision,price FROM wcp_price_input LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,plan_revision,rate FROM wcp_rate_input LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,command_id FROM wcp_input_save_receipt LIMIT 0");
            healthDb.queryForList("SELECT id,tenant_id,section_id,input_revision FROM wcp_calc_run LIMIT 0");
            healthDb.queryForList("SELECT run_id,item_id FROM wcp_calc_item LIMIT 0");
            healthDb.queryForList("SELECT run_id,instance_id FROM wcp_calc_resource LIMIT 0");
            healthDb.queryForList("SELECT run_id,code FROM wcp_calc_issue LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,run_id FROM wcp_section_current_result LIMIT 0");
        } catch (RuntimeException unavailable) {
            return down("MIGRATION_REQUIRED");
        }
        try (RedisConnection connection = redis.getConnection()) {
            if (!"PONG".equals(connection.ping())) return down("REDIS_UNAVAILABLE");
        } catch (RuntimeException unavailable) {
            return down("REDIS_UNAVAILABLE");
        }
        // Dependency recovery is not the same as a completed authenticated first loop.
        return down("FOUNDATION_INCOMPLETE");
    }

    private ResponseEntity<Map<String, String>> down(String code) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(Map.of("status", "DOWN", "code", code));
    }
}
