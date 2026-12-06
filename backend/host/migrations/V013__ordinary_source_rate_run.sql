-- V013: complete fixed-source evidence in the same immutable personal run.
-- Existing V012 rows keep their exact manual scenario and artifact identities.
ALTER TABLE wcp_ordinary_reference_run
  ADD COLUMN rate_origin VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'EXPLICIT_SCENARIO_PERCENTAGE_ONLY',
  ADD COLUMN rate_payload_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN rate_catalog_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN rate_proof_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN rate_payload_bytes MEDIUMBLOB NULL,
  ADD COLUMN rate_catalog_bytes MEDIUMBLOB NULL,
  ADD COLUMN rate_proof_bytes MEDIUMBLOB NULL,
  ADD CONSTRAINT ck_wcp_ordinary_ref_rate_origin CHECK (
    (rate_origin='EXPLICIT_SCENARIO_PERCENTAGE_ONLY'
      AND rate_payload_sha256 IS NULL AND rate_catalog_sha256 IS NULL AND rate_proof_sha256 IS NULL
      AND rate_payload_bytes IS NULL AND rate_catalog_bytes IS NULL AND rate_proof_bytes IS NULL)
    OR (rate_origin='FIXED_SOURCE_SELECTION_ONLY'
      AND rate_payload_sha256 IS NOT NULL AND rate_catalog_sha256 IS NOT NULL AND rate_proof_sha256 IS NOT NULL
      AND rate_payload_bytes IS NOT NULL AND rate_catalog_bytes IS NOT NULL AND rate_proof_bytes IS NOT NULL
      AND OCTET_LENGTH(rate_payload_bytes) BETWEEN 1 AND 2097152
      AND OCTET_LENGTH(rate_catalog_bytes) BETWEEN 1 AND 2097152
      AND OCTET_LENGTH(rate_proof_bytes) BETWEEN 1 AND 262144)
  );
