-- Isolated candidate staging schema; not yet a production migration.
-- Only evidence/staging; never joins the calculation catalog or enables adoption.
CREATE TABLE wcp_bootstrap_candidate (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
 tenant_id INT NOT NULL,
 package_code VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 version_code VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 source_revision CHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 inventory_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 manifest_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 archive_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 expected_files INT UNSIGNED NOT NULL,
 expected_bytes BIGINT UNSIGNED NOT NULL,
 expected_records BIGINT UNSIGNED NOT NULL,
 state VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'STAGING',
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 PRIMARY KEY(id),
 UNIQUE KEY uq_bootstrap_identity(tenant_id,package_code,version_code),
 UNIQUE KEY uq_bootstrap_scope(tenant_id,id),
 CONSTRAINT ck_bootstrap_tenant CHECK(tenant_id>0),
 CONSTRAINT ck_bootstrap_hashes CHECK(
   source_revision REGEXP '^[0-9a-f]{40}$' AND inventory_sha256 REGEXP '^[0-9a-f]{64}$'
   AND manifest_sha256 REGEXP '^[0-9a-f]{64}$' AND archive_sha256 REGEXP '^[0-9a-f]{64}$'),
 CONSTRAINT ck_bootstrap_capacity CHECK(expected_files BETWEEN 1 AND 100 AND expected_bytes BETWEEN 1 AND 67108864),
 CONSTRAINT ck_bootstrap_state CHECK(state IN ('STAGING','CATALOG_STAGED_DISABLED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE wcp_bootstrap_candidate_file (
 tenant_id INT NOT NULL,
 candidate_id BIGINT UNSIGNED NOT NULL,
 source_path VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
 source_blob CHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 file_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 role VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 byte_count INT UNSIGNED NOT NULL,
 record_count BIGINT UNSIGNED NOT NULL,
 column_count INT UNSIGNED NOT NULL,
 source_states JSON NOT NULL,
 PRIMARY KEY(tenant_id,candidate_id,source_path),
 CONSTRAINT fk_bootstrap_file_scope FOREIGN KEY(tenant_id,candidate_id)
   REFERENCES wcp_bootstrap_candidate(tenant_id,id) ON DELETE RESTRICT,
 CONSTRAINT ck_bootstrap_file_hashes CHECK(source_blob REGEXP '^[0-9a-f]{40}$' AND file_sha256 REGEXP '^[0-9a-f]{64}$'),
 CONSTRAINT ck_bootstrap_file_role CHECK(role IN ('CANDIDATE_DISABLED','REFERENCE_ONLY','DIAGNOSTIC_ONLY')),
 CONSTRAINT ck_bootstrap_file_capacity CHECK(byte_count BETWEEN 1 AND 16777216 AND column_count>0),
 CONSTRAINT ck_bootstrap_file_states CHECK(JSON_TYPE(source_states)='OBJECT')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seven audited catalog source tables, still inert, with exact source identity.
-- Binary keys preserve leading zeroes, case, whitespace and original UTF-8 bytes.
CREATE TABLE wcp_bootstrap_catalog_record (
 tenant_id INT NOT NULL,
 candidate_id BIGINT UNSIGNED NOT NULL,
 source_path VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
 record_no BIGINT UNSIGNED NOT NULL,
 key1 VARBINARY(256) NOT NULL,
 key2 VARBINARY(256) NOT NULL,
 key3 VARBINARY(256) NOT NULL,
 payload LONGBLOB NOT NULL,
 payload_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(tenant_id,candidate_id,source_path,record_no),
 UNIQUE KEY uq_bootstrap_record_key(tenant_id,candidate_id,source_path,key1,key2,key3),
 CONSTRAINT fk_bootstrap_record_file FOREIGN KEY(tenant_id,candidate_id,source_path)
   REFERENCES wcp_bootstrap_candidate_file(tenant_id,candidate_id,source_path) ON DELETE RESTRICT,
 CONSTRAINT ck_bootstrap_record CHECK(record_no>0 AND OCTET_LENGTH(key1)>0
   AND OCTET_LENGTH(payload) BETWEEN 2 AND 262144 AND payload_sha256 REGEXP '^[0-9a-f]{64}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
