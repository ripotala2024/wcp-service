-- MOD-02: explicit per-project grants; idempotent project creation receipts.
CREATE TABLE wcp_project_grant (
 tenant_id INT NOT NULL,
 project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
 PRIMARY KEY (tenant_id,project_id,user_id),
 KEY ix_wcp_project_grant_subject (tenant_id,user_id,project_id),
 CONSTRAINT fk_wcp_grant_project FOREIGN KEY (tenant_id,project_id) REFERENCES wcp_project(tenant_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE wcp_project_create_receipt (
 tenant_id INT NOT NULL,
 user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
 command_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_name VARCHAR(200) COLLATE utf8mb4_bin NOT NULL,
 project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 PRIMARY KEY (tenant_id,user_id,command_id),
 CONSTRAINT fk_wcp_receipt_project FOREIGN KEY (tenant_id,project_id) REFERENCES wcp_project(tenant_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
