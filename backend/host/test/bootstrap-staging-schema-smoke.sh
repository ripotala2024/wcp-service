# Sourced by the disposable runtime after the existing MySQL helper is available.
# Test a proposed staging schema in its own database; no changes to runtime migrations.
(
set -euo pipefail
db=wcp_bootstrap_staging_probe
mysql -e "CREATE DATABASE $db"
mysql "$db" < backend/host/tools/bootstrap-staging-candidate.sql
mysql "$db" < backend/host/tools/bootstrap-group25-staging.sql
mysql "$db" < backend/host/tools/bootstrap-remaining-staging.sql
mysql "$db" -e "
INSERT INTO wcp_bootstrap_candidate
(tenant_id,package_code,version_code,source_revision,inventory_sha256,manifest_sha256,archive_sha256,
 expected_files,expected_bytes,expected_records)
VALUES(91001,'SYNTHETIC-BOOTSTRAP','fixture-v1',REPEAT('a',40),REPEAT('b',64),REPEAT('c',64),REPEAT('d',64),1,12,2);
INSERT INTO wcp_bootstrap_candidate_file
(tenant_id,candidate_id,source_path,source_blob,file_sha256,role,byte_count,record_count,column_count,source_states)
VALUES(91001,1,'synthetic/quota.csv',REPEAT('e',40),REPEAT('f',64),'CANDIDATE_DISABLED',12,2,1,JSON_OBJECT());"
test "$(mysql "$db" -e "SELECT CONCAT(COUNT(*),':',SUM(byte_count),':',SUM(record_count)) FROM wcp_bootstrap_candidate_file WHERE tenant_id=91001 AND candidate_id=1")" = '1:12:2'
if mysql "$db" -e "UPDATE wcp_bootstrap_candidate SET state='ACTIVE' WHERE id=1" >/dev/null 2>&1; then
  echo 'WCP-BOOTSTRAP INVALID_ACTIVATION_ACCEPTED' >&2; exit 1
fi
if mysql "$db" -e "UPDATE wcp_bootstrap_candidate_file SET tenant_id=91002 WHERE candidate_id=1" >/dev/null 2>&1; then
  echo 'WCP-BOOTSTRAP CROSS_TENANT_REFERENCE_ACCEPTED' >&2; exit 1
fi
if mysql "$db" -e "INSERT INTO wcp_bootstrap_candidate (tenant_id,package_code,version_code,source_revision,inventory_sha256,manifest_sha256,archive_sha256,expected_files,expected_bytes,expected_records) SELECT tenant_id,package_code,version_code,source_revision,inventory_sha256,REPEAT('1',64),archive_sha256,expected_files,expected_bytes,expected_records FROM wcp_bootstrap_candidate WHERE id=1" >/dev/null 2>&1; then
  echo 'WCP-BOOTSTRAP DUPLICATE_VERSION_ACCEPTED' >&2; exit 1
fi
if mysql "$db" -e "UPDATE wcp_bootstrap_candidate_file SET role='ACTIVE' WHERE candidate_id=1" >/dev/null 2>&1; then
  echo 'WCP-BOOTSTRAP INVALID_FILE_ROLE_ACCEPTED' >&2; exit 1
fi
test "$(mysql "$db" -e "SELECT CONCAT(state,':',expected_files) FROM wcp_bootstrap_candidate WHERE id=1")" = 'STAGING:1'
python3 backend/host/tools/test-bootstrap-stage.py --mysql
python3 backend/host/tools/test-bootstrap-group25-stage.py --mysql
python3 backend/host/tools/test-bootstrap-remaining-stage.py --mysql
mysql -e "DROP DATABASE $db"
echo 'WCP-BOOTSTRAP STAGING_SCHEMA_SCOPE_IDENTITY_AND_DISABLED_CONSTRAINTS PASS (synthetic; not an import or adoption test)'
)
