-- MOD-04: immutable bounded synthetic run, frozen inputs/results and current pointer.
CREATE TABLE wcp_calc_run (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
 command_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 input_revision BIGINT UNSIGNED NOT NULL,
 configuration_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 price_version_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 rate_version_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quota_version VARCHAR(80) NOT NULL, resource_version VARCHAR(80) NOT NULL, rule_version VARCHAR(80) NOT NULL,
 engine_version VARCHAR(80) NOT NULL, build_id VARCHAR(80) NOT NULL,
 fee_code VARCHAR(80) NOT NULL, fee_state VARCHAR(16) NOT NULL, rate_value VARCHAR(128) NULL,
 status VARCHAR(16) NOT NULL, direct_amount VARCHAR(128) NULL, fee_amount VARCHAR(128) NULL,
 unrounded_total VARCHAR(128) NULL, total_amount VARCHAR(128) NULL,
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 PRIMARY KEY(id),
 UNIQUE KEY uq_wcp_calc_scope(tenant_id,section_id,id),
 UNIQUE KEY uq_wcp_calc_command(tenant_id,section_id,user_id,command_id),
 CONSTRAINT fk_wcp_calc_section FOREIGN KEY(tenant_id,section_id,configuration_id) REFERENCES wcp_section(tenant_id,id,profile_version_id),
 CONSTRAINT fk_wcp_calc_price FOREIGN KEY(price_version_id) REFERENCES wcp_section_plan_version(id),
 CONSTRAINT fk_wcp_calc_rate FOREIGN KEY(rate_version_id) REFERENCES wcp_section_plan_version(id),
 CONSTRAINT ck_wcp_calc_status CHECK((status='SUCCESS' AND total_amount IS NOT NULL AND direct_amount IS NOT NULL AND fee_amount IS NOT NULL AND unrounded_total IS NOT NULL) OR (status='FAILED' AND total_amount IS NULL AND direct_amount IS NULL AND fee_amount IS NULL AND unrounded_total IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_calc_item (
 run_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 item_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quota_id VARCHAR(80) NOT NULL, source_ref VARCHAR(255) NOT NULL, unit VARCHAR(24) NOT NULL,
 basis VARCHAR(128) NOT NULL, quantity VARCHAR(128) NULL, factor VARCHAR(128) NULL, direct_amount VARCHAR(128) NULL,
 PRIMARY KEY(run_id,item_id), CONSTRAINT fk_wcp_calc_item_run FOREIGN KEY(run_id) REFERENCES wcp_calc_run(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_calc_resource (
 run_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 item_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 instance_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 source_id VARCHAR(80) NOT NULL, line_id VARCHAR(32) NOT NULL, source_ref VARCHAR(255) NOT NULL, unit VARCHAR(24) NOT NULL,
 consumption VARCHAR(128) NULL, base_price VARCHAR(128) NULL, adopted_price VARCHAR(128) NULL,
 amount_quantity VARCHAR(128) NULL, amount VARCHAR(128) NULL,
 PRIMARY KEY(run_id,instance_id), CONSTRAINT fk_wcp_calc_resource_item FOREIGN KEY(run_id,item_id) REFERENCES wcp_calc_item(run_id,item_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_calc_issue (
 run_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 seq INT NOT NULL, code VARCHAR(80) NOT NULL, target_id VARCHAR(80) NOT NULL,
 PRIMARY KEY(run_id,seq), CONSTRAINT fk_wcp_calc_issue_run FOREIGN KEY(run_id) REFERENCES wcp_calc_run(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_section_current_result (
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 run_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(tenant_id,section_id),
 CONSTRAINT fk_wcp_current_run FOREIGN KEY(tenant_id,section_id,run_id) REFERENCES wcp_calc_run(tenant_id,section_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
