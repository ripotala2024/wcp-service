-- MOD-02 owns the project table. No industry data or test accounts.
-- Apply once on a clean WCP schema via migrate-dev.sh.
CREATE TABLE wcp_project (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    tenant_id INT NOT NULL,
    name VARCHAR(200) NOT NULL,
    stage VARCHAR(24) NOT NULL,
    revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_wcp_project_scope (tenant_id, id),
    KEY ix_wcp_project_list (tenant_id, status, updated_at, id),
    CONSTRAINT ck_wcp_project_tenant CHECK (tenant_id > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
