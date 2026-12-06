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
                "SELECT COUNT(*) FROM wcp_schema_migration WHERE version IN ('V001','V002','V003','V004','V005','V006','V007','V008','V009','V010','V011','V012','V013')", Integer.class);
            if (!Integer.valueOf(13).equals(applied)) return down("MIGRATION_REQUIRED");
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
            healthDb.queryForList("SELECT tenant_id,configuration_id,quota_code,payload_sha256,payload FROM wcp_reference_snapshot LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,fence,owner_user_id,client_id,lease_id,expires_at FROM wcp_section_edit_lease LIMIT 0");
            healthDb.queryForList("SELECT id,tenant_id,project_id,scope_hash,selected_total FROM wcp_project_calc_run LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,project_id,project_run_id,member_order,source_run_id,total_amount FROM wcp_project_run_member LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,section_id,item_id,adopted_revision,rule_version FROM wcp_item_xs_input LIMIT 0");
            healthDb.queryForList("SELECT run_id,item_id,rule_version FROM wcp_calc_xs_item LIMIT 0");
            healthDb.queryForList("SELECT run_id,item_id,instance_id,original_consumption,multiplier,effective_consumption FROM wcp_calc_xs_resource LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,configuration_id,evidence_kind,source_repository,source_revision,payload_sha256,payload FROM wcp_rate_reference_snapshot LIMIT 0");
            healthDb.queryForList("SELECT tenant_id,user_id,id,command_id,scenario_sha256,plan_artifact_sha256,input_artifact_sha256,receipt_sha256,scenario_bytes,plan_bytes,input_bytes,receipt_bytes,rate_origin,rate_payload_sha256,rate_catalog_sha256,rate_proof_sha256,rate_payload_bytes,rate_catalog_bytes,rate_proof_bytes FROM wcp_ordinary_reference_run LIMIT 0");
        } catch (RuntimeException unavailable) {
            return down("MIGRATION_REQUIRED");
        }
        try (RedisConnection connection = redis.getConnection()) {
            if (!"PONG".equals(connection.ping())) return down("REDIS_UNAVAILABLE");
        } catch (RuntimeException unavailable) {
            return down("REDIS_UNAVAILABLE");
        }
        // Only this isolated profile's synthetic first loop is eligible. Do not
        // depend on a particular user's project or a previous successful run.
        try {
            if (!syntheticConfigurationReady()) return down("CONFIGURATION_REQUIRED");
        } catch (RuntimeException unavailable) {
            return down("CONFIGURATION_REQUIRED");
        }
        return ResponseEntity.ok(Map.of("status","UP","mode","SYNTHETIC_DEVELOPMENT"));
    }

    private boolean syntheticConfigurationReady() {
        // Required version identities, supported ordinary quota and exact synthetic resource closure.
        // Actual industry calculation remains prohibited by the immutable development profile.
        Integer profiles=healthDb.queryForObject("""
            SELECT COUNT(*) FROM wcp_profile_version
            WHERE id='SYNTH-COASTAL-BUDGET-01' AND professional='COASTAL' AND stage='BUDGET'
            AND evidence_kind='SYNTHETIC' AND adoption_allowed=TRUE AND calculation_allowed=FALSE
            AND quota_version='SYNTH-QUOTA-1' AND resource_version='SYNTH-RESOURCE-1'
            AND rule_version='SYNTH-RULE-1'
            """,Integer.class);
        if (!Integer.valueOf(1).equals(profiles)) return false;
        Integer quota=healthDb.queryForObject("""
            SELECT COUNT(*) FROM wcp_quota
            WHERE profile_version_id='SYNTH-COASTAL-BUDGET-01' AND id='SYNTH-ARITH-001'
            AND unit='m3' AND basis=100
            """,Integer.class);
        if (!Integer.valueOf(1).equals(quota)) return false;
        Integer lines=healthDb.queryForObject("""
            SELECT COUNT(*) FROM wcp_quota_consumption
            WHERE profile_version_id='SYNTH-COASTAL-BUDGET-01' AND quota_id='SYNTH-ARITH-001'
            """,Integer.class);
        if (!Integer.valueOf(3).equals(lines)) return false;
        Integer resources=healthDb.queryForObject("""
            SELECT COUNT(*) FROM wcp_quota_consumption c JOIN wcp_resource r
            ON r.profile_version_id=c.profile_version_id AND r.id=c.resource_id
            WHERE c.profile_version_id='SYNTH-COASTAL-BUDGET-01' AND c.quota_id='SYNTH-ARITH-001'
            AND ((c.line_no=1 AND r.id='DEMO-LABOR' AND r.resource_kind='LABOR' AND c.consumption=0.4 AND r.base_price=100)
              OR (c.line_no=2 AND r.id='DEMO-MATERIAL' AND r.resource_kind='MATERIAL' AND c.consumption=2 AND r.base_price=30)
              OR (c.line_no=3 AND r.id='DEMO-MACHINE' AND r.resource_kind='MACHINE' AND c.consumption=0.2 AND r.base_price=200))
            """,Integer.class);
        return Integer.valueOf(3).equals(resources);
    }

    private ResponseEntity<Map<String, String>> down(String code) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(Map.of("status", "DOWN", "code", code));
    }
}
