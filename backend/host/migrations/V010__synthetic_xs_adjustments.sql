-- Synthetic XS adoption and immutable run snapshots; no production rule activation.
CREATE TABLE wcp_item_xs_input (
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 item_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 adopted_revision BIGINT UNSIGNED NOT NULL,
 rule_version VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quota_factor DECIMAL(24,8) NOT NULL, labor_factor DECIMAL(24,8) NOT NULL,
 material_factor DECIMAL(24,8) NOT NULL, machine_factor DECIMAL(24,8) NOT NULL,
 PRIMARY KEY(tenant_id,section_id,item_id),
 CONSTRAINT fk_wcp_xs_input_item FOREIGN KEY(tenant_id,section_id,item_id) REFERENCES wcp_section_item(tenant_id,section_id,id),
 CONSTRAINT ck_wcp_xs_input CHECK(adopted_revision>0 AND rule_version='SYNTH-XS-REFERENCE-1' AND quota_factor>=0 AND labor_factor>=0 AND material_factor>=0 AND machine_factor>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_calc_xs_item (
 run_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 item_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 adopted_revision BIGINT UNSIGNED NOT NULL,
 rule_version VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quota_factor DECIMAL(24,8) NOT NULL, labor_factor DECIMAL(24,8) NOT NULL,
 material_factor DECIMAL(24,8) NOT NULL, machine_factor DECIMAL(24,8) NOT NULL,
 PRIMARY KEY(run_id,item_id),
 CONSTRAINT fk_wcp_calc_xs_item FOREIGN KEY(run_id,item_id) REFERENCES wcp_calc_item(run_id,item_id),
 CONSTRAINT ck_wcp_calc_xs_item CHECK(adopted_revision>0 AND rule_version='SYNTH-XS-REFERENCE-1' AND quota_factor>=0 AND labor_factor>=0 AND material_factor>=0 AND machine_factor>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
ALTER TABLE wcp_calc_resource ADD UNIQUE KEY uq_wcp_calc_xs_resource_scope(run_id,item_id,instance_id);
CREATE TABLE wcp_calc_xs_resource (
 run_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 item_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 instance_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 original_consumption VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 multiplier VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 effective_consumption VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(run_id,item_id,instance_id),
 CONSTRAINT fk_wcp_calc_xs_resource_item FOREIGN KEY(run_id,item_id) REFERENCES wcp_calc_xs_item(run_id,item_id),
 CONSTRAINT fk_wcp_calc_xs_resource_line FOREIGN KEY(run_id,item_id,instance_id) REFERENCES wcp_calc_resource(run_id,item_id,instance_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
