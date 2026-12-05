-- Explicit authorized reference only; not a price/rate adoption table.
-- Raw UTF-8 JSON text preserves the exact canonical payload digest across storage.
CREATE TABLE wcp_rate_reference_snapshot (
 tenant_id INT NOT NULL,
 configuration_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 evidence_kind VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 source_repository VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 source_revision VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 payload_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 payload LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 PRIMARY KEY(tenant_id,configuration_id,evidence_kind),
 CONSTRAINT fk_wcp_rate_ref_profile FOREIGN KEY(configuration_id) REFERENCES wcp_profile_version(id),
 CONSTRAINT ck_wcp_rate_ref_scope CHECK(tenant_id>0 AND configuration_id='REF-COASTAL-BUDGET-01'),
 CONSTRAINT ck_wcp_rate_ref_provenance CHECK(
    (evidence_kind='REFERENCE_ONLY' AND source_repository='ripotala2024/wcp-docs' AND source_revision='d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc') OR
    (evidence_kind='SYNTHETIC_TEST' AND source_repository='synthetic-test' AND source_revision='rate-fixture-v1')),
 CONSTRAINT ck_wcp_rate_ref_payload CHECK(
   JSON_VALID(payload)=1 AND OCTET_LENGTH(payload)<=2097152 AND COALESCE((
    JSON_UNQUOTE(JSON_EXTRACT(payload,'$.schemaVersion'))='WCP-RATE-REFERENCE-1'
    AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.mode'))='RATE_CANDIDATE_REFERENCE_ONLY'
    AND JSON_CONTAINS(payload,'false','$.adoptionAllowed')=1
    AND JSON_CONTAINS(payload,'false','$.calculationAllowed')=1
    AND JSON_CONTAINS(payload,'false','$.issueAllowed')=1
    AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.evidenceKind'))=evidence_kind
    AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.sourceRepository'))=source_repository
    AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.sourceRevision'))=source_revision
    AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.standardId'))='CN-19Water-Coastal-FL'
    AND JSON_TYPE(JSON_EXTRACT(payload,'$.projects'))='ARRAY'
    AND JSON_LENGTH(JSON_EXTRACT(payload,'$.projects')) BETWEEN 1 AND 100
    AND JSON_TYPE(JSON_EXTRACT(payload,'$.categories'))='ARRAY'
    AND JSON_LENGTH(JSON_EXTRACT(payload,'$.categories')) BETWEEN 1 AND 100
    AND JSON_TYPE(JSON_EXTRACT(payload,'$.cells'))='ARRAY'
    AND JSON_LENGTH(JSON_EXTRACT(payload,'$.cells')) BETWEEN 1 AND 3000
   ),0)=1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
