#!/usr/bin/env bash
# Only for an isolated development database; a single migration operator.
set -euo pipefail
cd "$(dirname "$0")"
container=${1:?usage: MYSQL_PWD=... bash backend/host/migrate-dev.sh <mysql-container>}
: "${MYSQL_PWD:?migration credential required}"
export MYSQL_PWD
# Never apply this disposable root migration to an arbitrary existing container.
test "$(docker inspect --format '{{index .Config.Labels "wcp.disposable"}}' "$container")" = true || { echo 'refusing non-disposable container' >&2; exit 1; }
sql() { docker exec -i -e MYSQL_PWD "$container" mysql -uroot --batch --skip-column-names --default-character-set=utf8mb4 jeecg-boot "$@"; }
# Validate the host schema is installed before making WCP changes.
test "$(sql -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='sys_tenant'")" = 1
sql -e "CREATE TABLE IF NOT EXISTS wcp_schema_migration (version VARCHAR(32) PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)) ENGINE=InnoDB"
apply() {
  local version=$1 file=$2 digest existing
  digest=$(sha256sum "$file" | cut -d' ' -f1)
  [[ "$digest" =~ ^[0-9a-f]{64}$ ]]
  existing=$(sql -e "SELECT checksum FROM wcp_schema_migration WHERE version='$version'")
  if [[ -n "$existing" ]]; then
    test "$existing" = "$digest" || { echo "$version checksum mismatch; refusing migration" >&2; exit 1; }
    echo "WCP-MIGRATION $version already applied $digest"
  else
    # DDL implicitly commits. If interrupted, inspect and restore the disposable DB.
    sql < "$file"
    sql -e "INSERT INTO wcp_schema_migration(version,checksum) VALUES ('$version','$digest')"
    echo "WCP-MIGRATION $version applied $digest"
  fi
}
apply V001 migrations/V001__project.sql
sql -e "SELECT id,tenant_id,name,stage,revision,status,created_at,updated_at FROM wcp_project LIMIT 0"
apply V002 migrations/V002__project_access.sql
sql -e "SELECT tenant_id,project_id,user_id FROM wcp_project_grant LIMIT 0; SELECT tenant_id,user_id,command_id,request_name,project_id FROM wcp_project_create_receipt LIMIT 0"
apply V003 migrations/V003__section_configuration.sql
sql -e "SELECT id,profile_code,revision_code FROM wcp_profile_version LIMIT 0; SELECT id,tenant_id,project_id,profile_version_id FROM wcp_section LIMIT 0; SELECT id,tenant_id,section_id,plan_kind,revision,state FROM wcp_section_plan_version LIMIT 0; SELECT tenant_id,project_id,user_id,command_id,section_id FROM wcp_section_create_receipt LIMIT 0"
apply V004 migrations/V004__synthetic_quota_items.sql
sql -e "SELECT profile_version_id,id,basis FROM wcp_quota LIMIT 0; SELECT profile_version_id,id,base_price FROM wcp_resource LIMIT 0; SELECT profile_version_id,quota_id,line_no,consumption FROM wcp_quota_consumption LIMIT 0; SELECT tenant_id,section_id,id,quantity FROM wcp_section_item LIMIT 0; SELECT tenant_id,section_id,command_id,result_revision FROM wcp_item_adopt_receipt LIMIT 0"
apply V005 migrations/V005__section_inputs.sql
sql -e "SELECT tenant_id,section_id,price_revision,rate_revision FROM wcp_section_adoption LIMIT 0; SELECT tenant_id,section_id,item_id,id FROM wcp_resource_instance LIMIT 0; SELECT tenant_id,section_id,plan_revision,price FROM wcp_price_input LIMIT 0; SELECT tenant_id,section_id,plan_revision,rate FROM wcp_rate_input LIMIT 0; SELECT tenant_id,section_id,command_id FROM wcp_input_save_receipt LIMIT 0"
apply V006 migrations/V006__calculation_runs.sql
sql -e "SELECT id,tenant_id,section_id,input_revision FROM wcp_calc_run LIMIT 0; SELECT run_id,item_id FROM wcp_calc_item LIMIT 0; SELECT run_id,instance_id FROM wcp_calc_resource LIMIT 0; SELECT run_id,code FROM wcp_calc_issue LIMIT 0; SELECT tenant_id,section_id,run_id FROM wcp_section_current_result LIMIT 0"

apply V007 migrations/V007__reference_snapshot.sql
sql -e "SELECT tenant_id,configuration_id,quota_code,evidence_kind,payload_sha256,payload FROM wcp_reference_snapshot LIMIT 0"

apply V008 migrations/V008__section_edit_lease.sql
sql -e "SELECT tenant_id,section_id,fence,owner_user_id,client_id,lease_id,expires_at FROM wcp_section_edit_lease LIMIT 0"

apply V009 migrations/V009__project_summary_batch.sql
sql -e "SELECT id,tenant_id,project_id,scope_hash,selected_total FROM wcp_project_calc_run LIMIT 0; SELECT tenant_id,project_id,project_run_id,member_order,source_run_id,total_amount FROM wcp_project_run_member LIMIT 0"

apply V010 migrations/V010__synthetic_xs_adjustments.sql
sql -e "SELECT tenant_id,section_id,item_id,adopted_revision,rule_version FROM wcp_item_xs_input LIMIT 0; SELECT run_id,item_id,rule_version FROM wcp_calc_xs_item LIMIT 0; SELECT run_id,item_id,instance_id,original_consumption,multiplier,effective_consumption FROM wcp_calc_xs_resource LIMIT 0"

apply V011 migrations/V011__rate_reference_snapshot.sql
sql -e "SELECT tenant_id,configuration_id,evidence_kind,source_repository,source_revision,payload_sha256,payload FROM wcp_rate_reference_snapshot LIMIT 0"

apply V012 migrations/V012__ordinary_reference_run.sql
sql -e "SELECT tenant_id,user_id,id,command_id,request_sha256,scenario_sha256,plan_sha256,input_sha256,receipt_sha256 FROM wcp_ordinary_reference_run LIMIT 0"

apply V013 migrations/V013__ordinary_source_rate_run.sql
sql -e "SELECT rate_origin,rate_payload_sha256,rate_catalog_sha256,rate_proof_sha256,rate_payload_bytes,rate_catalog_bytes,rate_proof_bytes FROM wcp_ordinary_reference_run LIMIT 0"
