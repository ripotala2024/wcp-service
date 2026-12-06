-- D-019 candidate: one persistent fencing counter per tenant/section.
-- Release/expiry does not delete the row or reset its generation.
CREATE TABLE wcp_section_edit_lease (
 tenant_id INT NOT NULL,
 section_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 fence BIGINT NOT NULL,
 owner_user_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
 client_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 expires_at DATETIME(6) NULL,
 PRIMARY KEY (tenant_id,section_id),
 CONSTRAINT fk_wcp_edit_lease_section FOREIGN KEY (tenant_id,section_id) REFERENCES wcp_section(tenant_id,id),
 CONSTRAINT ck_wcp_edit_lease_fence CHECK (fence>=1),
 CONSTRAINT ck_wcp_edit_lease_owner CHECK (
   (owner_user_id IS NULL AND client_id IS NULL AND lease_id IS NULL AND expires_at IS NULL)
   OR (owner_user_id IS NOT NULL AND client_id IS NOT NULL AND lease_id IS NOT NULL AND expires_at IS NOT NULL)
 )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
