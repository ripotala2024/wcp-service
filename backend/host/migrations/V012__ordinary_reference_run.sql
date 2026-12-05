-- V012: personal, tenant-scoped reference scenario archive. Not a project
-- result, rate adoption, standard publication or current-result pointer.
CREATE TABLE wcp_ordinary_reference_run (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tenant_id INT NOT NULL,
  user_id VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  command_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  evidence_kind VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  build_id CHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  scenario_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  plan_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  input_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  plan_artifact_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  input_artifact_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  receipt_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  scenario_bytes MEDIUMBLOB NOT NULL,
  plan_bytes MEDIUMBLOB NOT NULL,
  input_bytes MEDIUMBLOB NOT NULL,
  receipt_bytes MEDIUMBLOB NOT NULL,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY(id),
  UNIQUE KEY uq_wcp_ordinary_ref_command(tenant_id,user_id,command_id),
  KEY ix_wcp_ordinary_ref_owner(tenant_id,user_id,created_at,id),
  CONSTRAINT ck_wcp_ordinary_ref_scope CHECK(tenant_id>0 AND evidence_kind IN ('REFERENCE_ONLY','SYNTHETIC_TEST')),
  CONSTRAINT ck_wcp_ordinary_ref_size CHECK(
    OCTET_LENGTH(scenario_bytes) BETWEEN 1 AND 262144
    AND OCTET_LENGTH(plan_bytes) BETWEEN 1 AND 1048576
    AND OCTET_LENGTH(input_bytes) BETWEEN 1 AND 1048576
    AND OCTET_LENGTH(receipt_bytes) BETWEEN 1 AND 2097152)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
