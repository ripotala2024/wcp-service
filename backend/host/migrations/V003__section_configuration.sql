-- MOD-01: immutable development-only configuration versions; no real standard data.
CREATE TABLE wcp_profile_version (
 id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 profile_code VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 revision_code VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 professional VARCHAR(24) NOT NULL,
 stage VARCHAR(24) NOT NULL,
 evidence_kind VARCHAR(24) NOT NULL,
 adoption_allowed BOOLEAN NOT NULL,
 calculation_allowed BOOLEAN NOT NULL,
 source_ref VARCHAR(255) NOT NULL,
 quota_version VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL,
 resource_version VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL,
 rule_version VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL,
 PRIMARY KEY (id),
 UNIQUE KEY uq_wcp_profile_version (profile_code,revision_code),
 CONSTRAINT ck_wcp_profile_dev_only CHECK (evidence_kind IN ('SYNTHETIC','REFERENCE_ONLY') AND calculation_allowed=FALSE),
 CONSTRAINT ck_wcp_profile_adoption CHECK (adoption_allowed=FALSE OR (evidence_kind='SYNTHETIC' AND quota_version IS NOT NULL AND resource_version IS NOT NULL AND rule_version IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO wcp_profile_version(id,profile_code,revision_code,professional,stage,evidence_kind,adoption_allowed,calculation_allowed,source_ref,quota_version,resource_version,rule_version) VALUES
 ('SYNTH-COASTAL-BUDGET-01','SYNTH-COASTAL-BUDGET','1','COASTAL','BUDGET','SYNTHETIC',TRUE,FALSE,'mvp-base.md section 10: SYNTH-ARITH-001','SYNTH-QUOTA-1','SYNTH-RESOURCE-1','SYNTH-RULE-1'),
 ('REF-COASTAL-BUDGET-01','CN.19Water.Coastal.JJB','0','COASTAL','BUDGET','REFERENCE_ONLY',FALSE,FALSE,'mvp-base.md section 4.1: wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc',NULL,NULL,NULL);

-- MOD-02 owns section, section-local price/rate versions and create receipts.
CREATE TABLE wcp_section (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 tenant_id INT NOT NULL,
 project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 profile_version_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 name VARCHAR(200) NOT NULL,
 professional VARCHAR(24) NOT NULL,
 stage VARCHAR(24) NOT NULL,
 input_revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 status VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
 calculation_state VARCHAR(24) NOT NULL DEFAULT 'NOT_CALCULATED',
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 PRIMARY KEY (id),
 UNIQUE KEY uq_wcp_section_scope (tenant_id,id),
 UNIQUE KEY uq_wcp_section_project (tenant_id,project_id,id),
 CONSTRAINT fk_wcp_section_project FOREIGN KEY (tenant_id,project_id) REFERENCES wcp_project(tenant_id,id),
 CONSTRAINT fk_wcp_section_profile FOREIGN KEY (profile_version_id) REFERENCES wcp_profile_version(id),
 CONSTRAINT ck_wcp_section_type CHECK (professional='COASTAL' AND stage='BUDGET')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_section_plan_version (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 plan_kind VARCHAR(8) NOT NULL,
 revision BIGINT UNSIGNED NOT NULL,
 state VARCHAR(24) NOT NULL,
 PRIMARY KEY (id),
 UNIQUE KEY uq_wcp_section_plan (tenant_id,section_id,plan_kind,revision),
 CONSTRAINT fk_wcp_plan_section FOREIGN KEY (tenant_id,section_id) REFERENCES wcp_section(tenant_id,id),
 CONSTRAINT ck_wcp_plan_kind CHECK (plan_kind IN ('PRICE','RATE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_section_create_receipt (
 tenant_id INT NOT NULL,
 project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
 command_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_name VARCHAR(200) COLLATE utf8mb4_bin NOT NULL,
 profile_version_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY (tenant_id,project_id,user_id,command_id),
 CONSTRAINT fk_wcp_section_receipt FOREIGN KEY (tenant_id,project_id,section_id) REFERENCES wcp_section(tenant_id,project_id,id),
 CONSTRAINT fk_wcp_section_receipt_profile FOREIGN KEY (profile_version_id) REFERENCES wcp_profile_version(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
