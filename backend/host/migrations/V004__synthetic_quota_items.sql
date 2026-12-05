-- MOD-01: authored synthetic fixture only, no industry release.
CREATE TABLE wcp_quota (
 profile_version_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 code VARCHAR(80) NOT NULL, name VARCHAR(200) NOT NULL, unit VARCHAR(24) NOT NULL,
 basis DECIMAL(24,8) NOT NULL, source_ref VARCHAR(255) NOT NULL,
 PRIMARY KEY(profile_version_id,id),
 UNIQUE KEY uq_wcp_quota_code(profile_version_id,code),
 CONSTRAINT fk_wcp_quota_profile FOREIGN KEY(profile_version_id) REFERENCES wcp_profile_version(id),
 CONSTRAINT ck_wcp_quota_basis CHECK(basis>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_resource (
 profile_version_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 name VARCHAR(200) NOT NULL, resource_kind VARCHAR(24) NOT NULL, unit VARCHAR(24) NOT NULL,
 base_price DECIMAL(24,8) NOT NULL, source_ref VARCHAR(255) NOT NULL,
 PRIMARY KEY(profile_version_id,id),
 CONSTRAINT fk_wcp_resource_profile FOREIGN KEY(profile_version_id) REFERENCES wcp_profile_version(id),
 CONSTRAINT ck_wcp_resource_kind CHECK(resource_kind IN ('LABOR','MATERIAL','MACHINE') AND base_price>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_quota_consumption (
 profile_version_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quota_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 line_no INT NOT NULL,
 resource_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 consumption DECIMAL(24,8) NOT NULL,
 PRIMARY KEY(profile_version_id,quota_id,line_no),
 CONSTRAINT fk_wcp_consumption_quota FOREIGN KEY(profile_version_id,quota_id) REFERENCES wcp_quota(profile_version_id,id),
 CONSTRAINT fk_wcp_consumption_resource FOREIGN KEY(profile_version_id,resource_id) REFERENCES wcp_resource(profile_version_id,id),
 CONSTRAINT ck_wcp_consumption_value CHECK(consumption>=0 AND line_no>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO wcp_quota VALUES ('SYNTH-COASTAL-BUDGET-01','SYNTH-ARITH-001','SYNTH-ARITH-001','Synthetic ordinary quota','m3',100,'mvp-base.md section 10: SYNTH-ARITH-001');
INSERT INTO wcp_resource VALUES
 ('SYNTH-COASTAL-BUDGET-01','DEMO-LABOR','Synthetic labor','LABOR','day',100,'SYNTH-ARITH-001'),
 ('SYNTH-COASTAL-BUDGET-01','DEMO-MATERIAL','Synthetic material','MATERIAL','unit',30,'SYNTH-ARITH-001'),
 ('SYNTH-COASTAL-BUDGET-01','DEMO-MACHINE','Synthetic machine','MACHINE','shift',200,'SYNTH-ARITH-001');
INSERT INTO wcp_quota_consumption VALUES
 ('SYNTH-COASTAL-BUDGET-01','SYNTH-ARITH-001',1,'DEMO-LABOR',0.4),
 ('SYNTH-COASTAL-BUDGET-01','SYNTH-ARITH-001',2,'DEMO-MATERIAL',2),
 ('SYNTH-COASTAL-BUDGET-01','SYNTH-ARITH-001',3,'DEMO-MACHINE',0.2);
-- MOD-02: independent item identity and immutable adoption baseline.
ALTER TABLE wcp_section ADD UNIQUE KEY uq_wcp_section_profile(tenant_id,id,profile_version_id);
CREATE TABLE wcp_section_item (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 profile_version_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quota_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 adopted_revision BIGINT UNSIGNED NOT NULL,
 quantity DECIMAL(24,8) NULL,
 PRIMARY KEY(id),
 UNIQUE KEY uq_wcp_item_scope(tenant_id,section_id,id),
 UNIQUE KEY uq_wcp_item_revision(tenant_id,section_id,adopted_revision),
 CONSTRAINT fk_wcp_item_section FOREIGN KEY(tenant_id,section_id,profile_version_id) REFERENCES wcp_section(tenant_id,id,profile_version_id),
 CONSTRAINT fk_wcp_item_quota FOREIGN KEY(profile_version_id,quota_id) REFERENCES wcp_quota(profile_version_id,id),
 CONSTRAINT ck_wcp_item_quantity CHECK(quantity IS NULL OR quantity>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_item_adopt_receipt (
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
 command_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 expected_revision BIGINT UNSIGNED NOT NULL,
 quota_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 item_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 result_revision BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(tenant_id,section_id,user_id,command_id),
 CONSTRAINT fk_wcp_item_receipt FOREIGN KEY(tenant_id,section_id,item_id) REFERENCES wcp_section_item(tenant_id,section_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
