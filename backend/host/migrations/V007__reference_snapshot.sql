-- MOD-01: tenant-scoped immutable reference snapshots; no standard content seeded.
CREATE TABLE wcp_reference_snapshot (
 tenant_id INT NOT NULL,
 configuration_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 quota_code VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 evidence_kind VARCHAR(24) NOT NULL,
 payload_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 payload JSON NOT NULL,
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 PRIMARY KEY(tenant_id,configuration_id,quota_code),
 CONSTRAINT fk_wcp_reference_profile FOREIGN KEY(configuration_id) REFERENCES wcp_profile_version(id),
 CONSTRAINT ck_wcp_reference_scope CHECK(tenant_id>0 AND configuration_id='REF-COASTAL-BUDGET-01'),
 CONSTRAINT ck_wcp_reference_kind CHECK(
   (evidence_kind='REFERENCE_ONLY' AND quota_code='10248') OR
   (evidence_kind='SYNTHETIC_TEST' AND quota_code='TEST-REF-001')),
 CONSTRAINT ck_wcp_reference_payload CHECK(COALESCE((
   JSON_TYPE(payload)='OBJECT'
   AND JSON_CONTAINS(payload,'false','$.adoptionAllowed')=1
   AND JSON_CONTAINS(payload,'false','$.calculationAllowed')=1
   AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.quota.code'))=quota_code
   AND JSON_LENGTH(JSON_EXTRACT(payload,'$.resources'))=2
   AND JSON_LENGTH(JSON_EXTRACT(payload,'$.excludedRows'))=1
   AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.status'))='REFERENCE_ONLY'
   AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.quota.unit'))='100m²'
   AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.resources[0].typeCode'))='0'
   AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.resources[1].typeCode'))='2'
   AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.excludedRows[0].typeCode'))='3'
   AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.excludedRows[0].reason'))='BASE_PRICE_PSEUDO_ROW'
 ),FALSE))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
