-- MOD-02. Only development data; initial plan versions remain immutable.
CREATE TABLE wcp_section_adoption (
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 price_kind VARCHAR(8) NOT NULL DEFAULT 'PRICE',
 price_revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
 rate_kind VARCHAR(8) NOT NULL DEFAULT 'RATE',
 rate_revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
 PRIMARY KEY(tenant_id,section_id),
 CONSTRAINT ck_wcp_adoption_kind CHECK(price_kind='PRICE' AND rate_kind='RATE'),
 CONSTRAINT fk_wcp_adoption_section FOREIGN KEY(tenant_id,section_id) REFERENCES wcp_section(tenant_id,id),
 CONSTRAINT fk_wcp_adoption_price FOREIGN KEY(tenant_id,section_id,price_kind,price_revision) REFERENCES wcp_section_plan_version(tenant_id,section_id,plan_kind,revision),
 CONSTRAINT fk_wcp_adoption_rate FOREIGN KEY(tenant_id,section_id,rate_kind,rate_revision) REFERENCES wcp_section_plan_version(tenant_id,section_id,plan_kind,revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO wcp_section_adoption(tenant_id,section_id) SELECT tenant_id,id FROM wcp_section;
ALTER TABLE wcp_section_item ADD UNIQUE KEY uq_wcp_item_source(tenant_id,section_id,id,profile_version_id,quota_id);
CREATE TABLE wcp_resource_instance (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 item_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 profile_version_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quota_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 line_no INT NOT NULL,
 PRIMARY KEY(id),
 UNIQUE KEY uq_wcp_instance_scope(tenant_id,section_id,id),
 UNIQUE KEY uq_wcp_instance_line(tenant_id,section_id,item_id,line_no),
 CONSTRAINT fk_wcp_instance_item FOREIGN KEY(tenant_id,section_id,item_id,profile_version_id,quota_id) REFERENCES wcp_section_item(tenant_id,section_id,id,profile_version_id,quota_id),
 CONSTRAINT fk_wcp_instance_line FOREIGN KEY(profile_version_id,quota_id,line_no) REFERENCES wcp_quota_consumption(profile_version_id,quota_id,line_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO wcp_resource_instance(id,tenant_id,section_id,item_id,profile_version_id,quota_id,line_no)
 SELECT UUID(),i.tenant_id,i.section_id,i.id,i.profile_version_id,i.quota_id,c.line_no
 FROM wcp_section_item i JOIN wcp_quota_consumption c ON c.profile_version_id=i.profile_version_id AND c.quota_id=i.quota_id;
CREATE TABLE wcp_price_input (
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 plan_kind VARCHAR(8) NOT NULL DEFAULT 'PRICE',
 plan_revision BIGINT UNSIGNED NOT NULL,
 resource_instance_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 price DECIMAL(24,8) NOT NULL,
 PRIMARY KEY(tenant_id,section_id,plan_revision,resource_instance_id),
 CONSTRAINT ck_wcp_price_input CHECK(plan_kind='PRICE' AND price>=0),
 CONSTRAINT fk_wcp_price_plan FOREIGN KEY(tenant_id,section_id,plan_kind,plan_revision) REFERENCES wcp_section_plan_version(tenant_id,section_id,plan_kind,revision),
 CONSTRAINT fk_wcp_price_instance FOREIGN KEY(tenant_id,section_id,resource_instance_id) REFERENCES wcp_resource_instance(tenant_id,section_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_rate_input (
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 plan_kind VARCHAR(8) NOT NULL DEFAULT 'RATE',
 plan_revision BIGINT UNSIGNED NOT NULL,
 fee_code VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 selection_state VARCHAR(16) NOT NULL,
 rate DECIMAL(24,8) NULL,
 PRIMARY KEY(tenant_id,section_id,plan_revision,fee_code),
 CONSTRAINT ck_wcp_rate_input CHECK(plan_kind='RATE' AND ((selection_state='ENABLED' AND rate IS NOT NULL AND rate>=0 AND rate<=1) OR (selection_state='DISABLED' AND rate IS NULL))),
 CONSTRAINT fk_wcp_rate_plan FOREIGN KEY(tenant_id,section_id,plan_kind,plan_revision) REFERENCES wcp_section_plan_version(tenant_id,section_id,plan_kind,revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_input_save_receipt (
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
 command_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 result_revision BIGINT UNSIGNED NOT NULL,
 price_revision BIGINT UNSIGNED NOT NULL,
 rate_revision BIGINT UNSIGNED NOT NULL,
 calculation_state VARCHAR(24) NOT NULL,
 PRIMARY KEY(tenant_id,section_id,user_id,command_id),
 CONSTRAINT fk_wcp_save_section FOREIGN KEY(tenant_id,section_id) REFERENCES wcp_section(tenant_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
