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
file=migrations/V001__project.sql
digest=$(sha256sum "$file" | cut -d' ' -f1)
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]
existing=$(sql -e "SELECT checksum FROM wcp_schema_migration WHERE version='V001'")
if [[ -n "$existing" ]]; then
  test "$existing" = "$digest" || { echo 'V001 checksum mismatch; refusing migration' >&2; exit 1; }
  sql -e "SELECT id,tenant_id,name,stage,revision,status,created_at,updated_at FROM wcp_project LIMIT 0"
  echo "WCP-MIGRATION V001 already applied $digest"
else
  # MySQL DDL implicitly commits. Do not hide partial migrations with IF NOT EXISTS.
  # If interrupted after DDL but before receipt: stop, inspect, restore disposable DB.
  sql < "$file"
  sql -e "INSERT INTO wcp_schema_migration(version,checksum) VALUES ('V001','$digest')"
  echo "WCP-MIGRATION V001 applied $digest"
fi
