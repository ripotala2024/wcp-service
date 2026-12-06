-- Apply only to the disposable bootstrap database after bootstrap-staging-candidate.sql.
CREATE TABLE wcp_bootstrap_group25_batch (
 tenant_id INT NOT NULL,
 candidate_id BIGINT UNSIGNED NOT NULL,
 file_count INT UNSIGNED NOT NULL,
 record_count BIGINT UNSIGNED NOT NULL,
 manifest_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 state VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(tenant_id,candidate_id),
 CONSTRAINT fk_g25_parent FOREIGN KEY(tenant_id,candidate_id)
   REFERENCES wcp_bootstrap_candidate(tenant_id,id) ON DELETE RESTRICT,
 CONSTRAINT ck_g25_counts CHECK(file_count=12 AND record_count>0),
 CONSTRAINT ck_g25_manifest CHECK(manifest_sha256 REGEXP '^[0-9a-f]{64}$'),
 CONSTRAINT ck_g25_state CHECK(state='GROUP25_STAGED_DISABLED')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE wcp_bootstrap_group25_record (
 tenant_id INT NOT NULL,
 candidate_id BIGINT UNSIGNED NOT NULL,
 source_path VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
 record_no BIGINT UNSIGNED NOT NULL,
 payload LONGBLOB NOT NULL,
 payload_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(tenant_id,candidate_id,source_path,record_no),
 CONSTRAINT fk_g25_record_batch FOREIGN KEY(tenant_id,candidate_id)
   REFERENCES wcp_bootstrap_group25_batch(tenant_id,candidate_id) ON DELETE RESTRICT,
 CONSTRAINT fk_g25_record_file FOREIGN KEY(tenant_id,candidate_id,source_path)
   REFERENCES wcp_bootstrap_candidate_file(tenant_id,candidate_id,source_path) ON DELETE RESTRICT,
 CONSTRAINT ck_g25_record CHECK(record_no>0 AND OCTET_LENGTH(payload) BETWEEN 2 AND 262144
   AND payload_sha256 REGEXP '^[0-9a-f]{64}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
