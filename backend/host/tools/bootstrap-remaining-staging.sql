-- Disposable rehearsal only. The catalog and group 25 schemas are prerequisites.
CREATE TABLE wcp_bootstrap_remaining_batch (
 tenant_id INT NOT NULL,
 candidate_id BIGINT UNSIGNED NOT NULL,
 file_count INT UNSIGNED NOT NULL,
 record_count BIGINT UNSIGNED NOT NULL,
 manifest_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 state VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quarantined_actions BIGINT UNSIGNED NOT NULL,
 quarantined_segments BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(tenant_id,candidate_id),
 CONSTRAINT fk_remaining_g25 FOREIGN KEY(tenant_id,candidate_id)
   REFERENCES wcp_bootstrap_group25_batch(tenant_id,candidate_id) ON DELETE RESTRICT,
 CONSTRAINT ck_remaining_counts CHECK(file_count=19 AND record_count>0
   AND quarantined_actions+quarantined_segments<=record_count),
 CONSTRAINT ck_remaining_manifest CHECK(manifest_sha256 REGEXP '^[0-9a-f]{64}$'),
 CONSTRAINT ck_remaining_state CHECK(state='REMAINING_STAGED_DISABLED')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE wcp_bootstrap_remaining_record (
 tenant_id INT NOT NULL,
 candidate_id BIGINT UNSIGNED NOT NULL,
 source_path VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
 record_no BIGINT UNSIGNED NOT NULL,
 payload LONGBLOB NOT NULL,
 payload_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 role VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quarantined TINYINT UNSIGNED NOT NULL,
 PRIMARY KEY(tenant_id,candidate_id,source_path,record_no),
 CONSTRAINT fk_remaining_record_batch FOREIGN KEY(tenant_id,candidate_id)
   REFERENCES wcp_bootstrap_remaining_batch(tenant_id,candidate_id) ON DELETE RESTRICT,
 CONSTRAINT fk_remaining_record_file FOREIGN KEY(tenant_id,candidate_id,source_path)
   REFERENCES wcp_bootstrap_candidate_file(tenant_id,candidate_id,source_path) ON DELETE RESTRICT,
 CONSTRAINT ck_remaining_role CHECK(role IN ('CANDIDATE_DISABLED','REFERENCE_ONLY','DIAGNOSTIC_ONLY')),
 CONSTRAINT ck_remaining_quarantine CHECK(quarantined IN (0,1) AND (quarantined=0 OR role='CANDIDATE_DISABLED')),
 CONSTRAINT ck_remaining_payload CHECK(record_no>0 AND OCTET_LENGTH(payload) BETWEEN 2 AND 262144
   AND payload_sha256 REGEXP '^[0-9a-f]{64}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
