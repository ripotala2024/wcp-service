#!/usr/bin/env bash
# CI-only disposable loopback environment. No business data, no public ingress.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
# Fail before creating any disposable resource if explicit source mode is malformed.
case "${WCP_VERIFY_PINNED_REFERENCE:-0}" in
  0) [[ -z "${WCP_AUTHORIZED_REFERENCE_DIR:-}" ]] || { echo 'WCP-REFERENCE SOURCE_MODE_INVALID' >&2; exit 1; } ;;
  1) [[ -n "${WCP_AUTHORIZED_REFERENCE_DIR:-}" && -d "$WCP_AUTHORIZED_REFERENCE_DIR" ]] || { echo 'WCP-REFERENCE AUTHORIZED_DIRECTORY_REQUIRED' >&2; exit 1; } ;;
  *) echo 'WCP-REFERENCE SOURCE_MODE_INVALID' >&2; exit 1 ;;
esac
upstream=${1:?fresh built upstream checkout required}
jar=$(find "$upstream/jeecg-boot/jeecg-module-system/jeecg-system-start/target" -maxdepth 1 -name 'jeecg-system-start-3.9.6.jar' | head -n1)
test -f "$jar"
jar=$(realpath "$jar")
work=$(mktemp -d)
pid=
mysql_id=
redis_id=
edge_started=
web_pid=
# Dispose only containers created by this process, including anonymous volumes.
# A successful cleanup is not a claim of forensic/physical data erasure.
dispose_storage() {
  local id=$1 label volumes remaining volume
  label=$(docker inspect --format '{{index .Config.Labels "wcp.disposable"}}' "$id" 2>/dev/null) || return 1
  [[ "$label" = true ]] || return 1
  volumes=$(docker inspect --format '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name}}{{end}}{{end}}' "$id" 2>/dev/null) || return 1
  docker rm -fv "$id" >/dev/null 2>&1 || return 1
  remaining=$(docker volume ls --format '{{.Name}}' 2>/dev/null) || return 1
  while IFS= read -r volume; do
    [[ -z "$volume" ]] && continue
    if grep -Fxq -- "$volume" <<< "$remaining"; then return 1; fi
  done <<< "$volumes"
  return 0
}
cleanup() {
  local original_status=$? cleanup_failed=0
  trap - EXIT
  # Keep bounded layer attribution even on a failed summary assertion.
  # No request URI, tenant, token, payload or raw upstream error log is emitted.
  if [[ "$original_status" != 0 && -n "$edge_started" ]]; then
    if [[ -f "$work/summary-access.log" ]]; then
      echo 'WCP-RUNTIME SUMMARY_EDGE_DIAGNOSTIC (metadata only)' >&2
      grep -E '^summary method=(GET|POST|PATCH) status=[0-9]{3} upstream=(-|[0-9]{3}) request_length=[0-9]+ "$web_pid" 2>/dev/null || true; wait "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$edge_started" ]]; then nginx -s quit -c "$root/backend/host/test/nginx.conf" -p "$work/" >/dev/null 2>&1 || true; fi
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  if [[ -n "$mysql_id" ]]; then dispose_storage "$mysql_id" || cleanup_failed=1; fi
  if [[ -n "$redis_id" ]]; then dispose_storage "$redis_id" || cleanup_failed=1; fi
  rm -rf "$work" || cleanup_failed=1
  if [[ "$cleanup_failed" = 1 ]]; then
    echo 'WCP-RUNTIME DISPOSABLE_STORAGE_CLEANUP FAIL (inspect isolated runner; no broad prune)' >&2
    exit 1
  fi
  if [[ -n "$mysql_id" && -n "$redis_id" ]]; then echo 'WCP-RUNTIME DISPOSABLE_STORAGE_REMOVED PASS'; fi
  exit "$original_status"
}
trap cleanup EXIT
# Fixed manifests observed in historical successful PoC CI 47206944146.
mysql_image='mysql:8.4@sha256:dda33f32f0a2dce4cdbf3ffc3ea4db2a99d8f3fa4f22ad41986995f5b9fa46e5'
redis_image='redis:7.4@sha256:6b645a37f49b0546582468706b32e71a8b7fbb5ba4583d0f9e27a8004716b738'
MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)
WCP_APP_PASSWORD=$(openssl rand -hex 24)
WCP_SIGNATURE_SECRET=$(openssl rand -hex 24)
WCP_PROBE_PASSWORD=$(openssl rand -hex 24)
if [[ "${GITHUB_ACTIONS:-}" = true ]]; then
  for v in "$MYSQL_ROOT_PASSWORD" "$WCP_APP_PASSWORD" "$WCP_SIGNATURE_SECRET" "$WCP_PROBE_PASSWORD"; do echo "::add-mask::$v"; done
fi
export MYSQL_ROOT_PASSWORD WCP_APP_PASSWORD WCP_SIGNATURE_SECRET WCP_PROBE_PASSWORD
export MYSQL_PASSWORD="$WCP_APP_PASSWORD"
export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"
export WCP_MYSQL_PORT=13306 WCP_REDIS_PORT=16379 WCP_HTTP_PORT=18080 WCP_UPLOAD_DIR="$work/upload"
mysql_id=$(docker run -d --name wcp-mvp-mysql --label wcp.disposable=true -p 127.0.0.1:13306:3306 -e MYSQL_ROOT_PASSWORD -e MYSQL_DATABASE=jeecg-boot -e MYSQL_USER=wcp_app -e MYSQL_PASSWORD "$mysql_image")
redis_id=$(docker run -d --name wcp-mvp-redis --label wcp.disposable=true -p 127.0.0.1:16379:6379 "$redis_image")
mysql() { docker exec -i -e MYSQL_PWD wcp-mvp-mysql mysql -uroot --batch --skip-column-names --default-character-set=utf8mb4 "$@"; }
wait_mysql() {
  # The official image starts a temporary socket-only server during initialization.
  # Require the final TCP listener and the expected application account/database.
  for i in {1..120}; do
    local ready
    if ready=$(docker exec -e MYSQL_PWD="$WCP_APP_PASSWORD" "$mysql_id" mysql --protocol=TCP -h127.0.0.1 -uwcp_app --batch --skip-column-names --connect-timeout=2 jeecg-boot -e 'SELECT 1' 2>/dev/null) && [[ "$ready" = 1 ]]; then
      return 0
    fi
    sleep 1
  done
  echo 'WCP-RUNTIME MYSQL_TCP_NOT_READY' >&2
  docker inspect --format='running={{.State.Running}} exit={{.State.ExitCode}}' "$mysql_id" >&2
  return 1
}
wait_redis() {
  for i in {1..30}; do if docker exec wcp-mvp-redis redis-cli ping 2>/dev/null | grep -qx PONG; then return; fi; sleep 1; done
  return 1
}
wait_mysql; wait_redis
mysql_version=$(mysql -e 'SELECT VERSION()')
[[ "$mysql_version" = 8.4.13 ]]
echo "WCP-RUNTIME MYSQL $mysql_version"
docker exec wcp-mvp-redis redis-cli INFO server | grep '^redis_version:'
docker inspect --format='{{.Image}}' wcp-mvp-mysql wcp-mvp-redis
mysql jeecg-boot < "$upstream/jeecg-boot/db/jeecgboot-mysql-5.7.sql"
echo 'WCP-RUNTIME HOST_SCHEMA_IMPORTED'
start() {
  bash backend/host/start-dev.sh "$jar" >"$work/host.log" 2>&1 &
  pid=$!
}
stop() {
  kill "$pid"
  wait "$pid" || status=$?
  # SIGTERM after a normal JVM graceful shutdown can return 143.
  test "${status:-0}" = 0 || test "${status:-0}" = 143
  pid=
  unset status
  echo 'WCP-RUNTIME STOPPED'
}
check() {
  local path=$1 expected_status=$2 expected_code=$3 tries=$4
  for ((i=0;i<tries;i++)); do
    actual=$(curl --max-time 12 -sS -o "$work/response.json" -w '%{http_code}' "http://127.0.0.1:$WCP_HTTP_PORT/jeecg-boot/health/$path" 2>/dev/null || true)
    if [[ "$actual" = "$expected_status" ]] && python3 - "$work/response.json" "$expected_code" <<'PY'
import json, sys
try:
    data=json.load(open(sys.argv[1]))
    assert data.get("code", data.get("status")) == sys.argv[2]
except (OSError, ValueError, AssertionError):
    sys.exit(1)
PY
    then echo "WCP-RUNTIME $path HTTP $actual $expected_code PASS"; return; fi
    if [[ -n "$pid" ]] && ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 2
  done
  echo "WCP-RUNTIME $path expected $expected_status/$expected_code actual HTTP $actual FAIL"
  # Never dump arbitrary response bodies, environment, or full upstream logs.
  if [[ "${WCP_VERIFY_PINNED_REFERENCE:-0}" = 0 ]]; then
    grep -E 'APPLICATION FAILED|Caused by:|Exception' "$work/host.log" | sed -E 's/(password|secret|token|credential)[=:][^ ,;]+/\1=[redacted]/Ig' | tail -n 12 | cut -c1-250 || true
  else
    echo 'WCP-RUNTIME HOST_DETAIL_WITHHELD (authorized reference mode)' >&2
  fi
  return 1
}
# Negative startup without WCP migration, then normal migration-before-start path.
start
check live 200 UP 100
check ready 503 MIGRATION_REQUIRED 15
stop
bash backend/host/migrate-dev.sh wcp-mvp-mysql
bash backend/host/migrate-dev.sh wcp-mvp-mysql
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_schema_migration WHERE version IN ('V001','V002','V003','V004','V005','V006','V007','V008')")" = 8
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_project")" = 0
echo 'WCP-RUNTIME MIGRATION_REPEAT_AND_EMPTY_PROJECT PASS'
mkdir -p "$work/jar" "$work/seed"
(cd "$work/jar" && jar xf "$jar" BOOT-INF)
classpath="$work/jar/BOOT-INF/classes:$work/jar/BOOT-INF/lib/*"
javac --release 17 -cp "$classpath" -d "$work/seed" backend/host/test/SeedProjects.java
java -cp "$work/seed:$classpath" SeedProjects
command -v nginx >/dev/null || (sudo apt-get update -qq && sudo apt-get install -y -qq nginx)
nginx -c "$root/backend/host/test/nginx.conf" -p "$work/"
edge_started=yes
start
check live 200 UP 100
check ready 200 UP 15
test "$(curl -fsS --max-time 10 http://127.0.0.1:18081/health/live | python3 -c 'import json,sys;print(json.load(sys.stdin)["status"])')" = UP
test "$(curl -fsS --max-time 10 http://127.0.0.1:18081/health/ready | python3 -c 'import json,sys;print(json.load(sys.stdin)["mode"])')" = SYNTHETIC_DEVELOPMENT
# Disposable fixture only: loss of the required configuration must fail readiness
# even though MySQL, Redis and the migration tables are available.
mysql jeecg-boot -e "UPDATE wcp_profile_version SET adoption_allowed=FALSE WHERE id='SYNTH-COASTAL-BUDGET-01'"
check live 200 UP 5
check ready 503 CONFIGURATION_REQUIRED 10
mysql jeecg-boot -e "UPDATE wcp_profile_version SET adoption_allowed=TRUE WHERE id='SYNTH-COASTAL-BUDGET-01'"
check ready 200 UP 15
echo 'WCP-RUNTIME REQUIRED_CONFIGURATION_RECOVERY PASS'
python3 backend/host/test/project-smoke.py
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_grant')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_create_receipt')" = 3
echo 'WCP-PROJECT PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_profile_version')" = 2
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_plan_version')" = 11
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_create_receipt')" = 3
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_plan_version WHERE state='EMPTY' AND revision=1")" = 6
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE tenant_id=91001 AND profile_version_id='SYNTH-COASTAL-BUDGET-01' AND input_revision=0")" = 1
echo 'WCP-SECTION PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_quota')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_resource')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_quota_consumption')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_item WHERE quantity IS NULL')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_item')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_item_adopt_receipt')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section WHERE tenant_id=91001 AND input_revision=6')" = 1
echo 'WCP-ITEM PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_adoption')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_resource_instance')" = 9
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_input_save_receipt')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_price_input')" = 6
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_rate_input')" = 3
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item WHERE quantity=250")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item WHERE quantity=0")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_rate_input WHERE selection_state='ENABLED' AND rate=0")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_rate_input WHERE selection_state='DISABLED' AND rate IS NULL")" = 1
echo 'WCP-INPUT PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
python3 backend/host/test/calculation-smoke.py
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_calc_run')" = 7
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run WHERE status='SUCCESS'")" = 5
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run WHERE status='FAILED' AND total_amount IS NULL")" = 2
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_calc_item')" = 21
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_calc_resource')" = 63
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_current_result')" = 1
echo 'WCP-CALC PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
# CI installs pinned test-only Playwright separately; never add it to runtime bundles.
: "${WCP_PLAYWRIGHT_MODULE:?test-only Playwright module path required}"
test -d "$WCP_PLAYWRIGHT_MODULE"
(cd frontend && exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4173 --strictPort) >"$work/web.log" 2>&1 &
web_pid=$!
for i in {1..30}; do
  if curl -fsS --max-time 2 http://127.0.0.1:4173/ >/dev/null; then break; fi
  kill -0 "$web_pid"
  sleep 1
done
curl -fsS --max-time 2 http://127.0.0.1:4173/ >/dev/null
node backend/host/test/browser-smoke.mjs
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project')" = 4
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_grant')" = 4
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_create_receipt')" = 4
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_project WHERE tenant_id=91001 AND name='Synthetic browser project'")" = 1
echo 'WCP-BROWSER DATABASE_COUNT PASS'
node backend/host/test/workbench-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=3 AND calculation_state='VALID'")" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_calc_run')" = 9
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_current_result')" = 2
echo 'WCP-WORKBENCH DATABASE_COUNT PASS'
node backend/host/test/draft-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=7 AND calculation_state='STALE'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic browser coastal section' AND i.quantity=600")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_input_save_receipt r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section'")" = 6
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_grant')" = 4
echo 'WCP-DRAFT DATABASE_COUNT_AND_REPLAY PASS'
node backend/host/test/failed-reopen-late-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=12 AND calculation_state='VALID'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section'")" = 9
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section' AND r.input_revision=12 AND r.status='SUCCESS' AND r.total_amount='1108.80'")" = 2
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section' AND r.status='FAILED' AND r.input_revision IN (8,11) AND r.total_amount IS NULL")" = 2
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_current_result c JOIN wcp_calc_run r ON r.id=c.run_id AND r.section_id=c.section_id JOIN wcp_section s ON s.id=c.section_id WHERE s.name='Synthetic browser coastal section' AND r.input_revision=s.input_revision AND r.input_revision=12 AND r.status='SUCCESS' AND r.total_amount='1108.80'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_issue i JOIN wcp_calc_run r ON r.id=i.run_id JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section' AND r.input_revision IN (8,11) AND i.code='MISSING_PRICE'")" = 2
echo 'WCP-FAILED-REOPEN-LATE DATABASE_AND_CURRENT_POINTER PASS'
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_reference_snapshot')" = 0
node backend/host/test/reference-storage-smoke.mjs
python3 backend/host/test/reference-read-smoke.py
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_reference_snapshot WHERE tenant_id=91001 AND evidence_kind='SYNTHETIC_TEST' AND quota_code='TEST-REF-001'")" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_reference_snapshot')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_quota')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_resource')" = 3
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE profile_version_id='REF-COASTAL-BUDGET-01'")" = 0
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item WHERE quota_id='TEST-REF-001'")" = 0
echo 'WCP-REFERENCE DATABASE_ISOLATION_AND_NO_ADOPTION PASS'
python3 backend/host/test/calculation-lock-race.py
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=14 AND calculation_state='VALID'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section'")" = 12
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_current_result c JOIN wcp_calc_run r ON r.id=c.run_id AND r.section_id=c.section_id JOIN wcp_section s ON s.id=c.section_id WHERE s.name='Synthetic browser coastal section' AND r.input_revision=s.input_revision AND r.input_revision=14 AND r.status='SUCCESS' AND r.total_amount='1425.60'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run WHERE command_id='lock-stale-calc'")" = 0
echo 'WCP-LOCK-RACE DATABASE_AND_CURRENT_POINTER PASS'
python3 backend/host/test/report-smoke.py
node backend/host/test/reference-roundtrip-smoke.mjs --synthetic
# Native real-source verification is opt-in only in an authorized local
# disposable environment. Normal CI must never fetch or log source data.
if [[ "${WCP_VERIFY_PINNED_REFERENCE:-0}" = 1 ]]; then
  : "${WCP_AUTHORIZED_REFERENCE_DIR:?explicit authorized original source directory required}"
  test -d "$WCP_AUTHORIZED_REFERENCE_DIR"
  node backend/host/test/reference-roundtrip-smoke.mjs --authorized-source "$WCP_AUTHORIZED_REFERENCE_DIR"
  test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_reference_snapshot WHERE tenant_id=91001 AND evidence_kind='REFERENCE_ONLY' AND quota_code='10248'")" = 1
  test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_reference_snapshot')" = 2
  echo 'WCP-REFERENCE REAL_PINNED_STORAGE_AND_HTTP PASS (reference only)'
elif [[ "${WCP_VERIFY_PINNED_REFERENCE:-0}" = 0 && -z "${WCP_AUTHORIZED_REFERENCE_DIR:-}" ]]; then
  echo 'WCP-REFERENCE REAL_PINNED_STORAGE_AND_HTTP NOT_RUN (explicit authorized source required)'
else
  echo 'WCP-REFERENCE INVALID_REAL_SOURCE_OPT_IN' >&2; exit 1
fi
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_quota')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_resource')" = 3
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE profile_version_id='REF-COASTAL-BUDGET-01'")" = 0
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item WHERE quota_id IN ('10248','TEST-REF-001')")" = 0
echo 'WCP-REFERENCE ROUNDTRIP_NO_ADOPTION PASS'
# New regression probes run after the original final revision/pointer checks.
node backend/host/test/readback-failure-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=15 AND calculation_state='STALE'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section'")" = 13
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic browser coastal section'")" = 2
echo 'WCP-READBACK-FAILURE DATABASE_NO_DUPLICATE_WRITE PASS'
python3 backend/host/test/item-capacity-smoke.py
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section'")" = 100
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_resource_instance i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section'")" = 300
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_item_adopt_receipt i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section'")" = 100
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic capacity boundary section' AND input_revision=100 AND calculation_state='NOT_CALCULATED'")" = 1
echo 'WCP-CAPACITY DATABASE_NO_OVERFLOW_OR_DUPLICATE PASS'
node backend/host/test/autosave-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic capacity boundary section' AND input_revision=105 AND calculation_state='NOT_CALCULATED'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_input_save_receipt r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic capacity boundary section'")" = 5
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section' AND i.adopted_revision=1 AND i.quantity=15")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section' AND i.adopted_revision=2 AND i.quantity=3")" = 1
echo 'WCP-AUTOSAVE DATABASE_REVISIONS_AND_RECEIPTS PASS'
python3 backend/host/test/section-lease-smoke.py
python3 backend/host/test/project-summary-smoke.py
node backend/host/test/project-summary-smoke.mjs
docker stop wcp-mvp-mysql >/dev/null
check live 200 UP 10
check ready 503 MYSQL_UNAVAILABLE 15
docker start wcp-mvp-mysql >/dev/null
wait_mysql
check ready 200 UP 30
docker stop wcp-mvp-redis >/dev/null
check live 200 UP 10
check ready 503 REDIS_UNAVAILABLE 15
docker start wcp-mvp-redis >/dev/null
wait_redis
check ready 200 UP 30
stop
if curl -fsS --max-time 2 "http://127.0.0.1:$WCP_HTTP_PORT/jeecg-boot/health/live" >/dev/null 2>&1; then
  echo 'host still responding after stop' >&2; exit 1
fi
echo 'WCP-RUNTIME STOP_CONFIRMED PASS'
echo 'WCP-RUNTIME SYNTHETIC_FIRST_LOOP_PASS (not industry acceptance or production release)'
 "$work/summary-access.log" | tail -n 24 >&2 || true
    fi
    if [[ -f "$work/edge-error.log" ]] && grep -Eq 'client_body_temp.*Permission denied|proxy_temp.*Permission denied' "$work/edge-error.log"; then
      echo 'WCP-RUNTIME EDGE_TEMP_PERMISSION_DENIED' >&2
    fi
  fi
  if [[ -n "$web_pid" ]]; then kill "$web_pid" 2>/dev/null || true; wait "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$edge_started" ]]; then nginx -s quit -c "$root/backend/host/test/nginx.conf" -p "$work/" >/dev/null 2>&1 || true; fi
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  if [[ -n "$mysql_id" ]]; then dispose_storage "$mysql_id" || cleanup_failed=1; fi
  if [[ -n "$redis_id" ]]; then dispose_storage "$redis_id" || cleanup_failed=1; fi
  rm -rf "$work" || cleanup_failed=1
  if [[ "$cleanup_failed" = 1 ]]; then
    echo 'WCP-RUNTIME DISPOSABLE_STORAGE_CLEANUP FAIL (inspect isolated runner; no broad prune)' >&2
    exit 1
  fi
  if [[ -n "$mysql_id" && -n "$redis_id" ]]; then echo 'WCP-RUNTIME DISPOSABLE_STORAGE_REMOVED PASS'; fi
  exit "$original_status"
}
trap cleanup EXIT
# Fixed manifests observed in historical successful PoC CI 47206944146.
mysql_image='mysql:8.4@sha256:dda33f32f0a2dce4cdbf3ffc3ea4db2a99d8f3fa4f22ad41986995f5b9fa46e5'
redis_image='redis:7.4@sha256:6b645a37f49b0546582468706b32e71a8b7fbb5ba4583d0f9e27a8004716b738'
MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)
WCP_APP_PASSWORD=$(openssl rand -hex 24)
WCP_SIGNATURE_SECRET=$(openssl rand -hex 24)
WCP_PROBE_PASSWORD=$(openssl rand -hex 24)
if [[ "${GITHUB_ACTIONS:-}" = true ]]; then
  for v in "$MYSQL_ROOT_PASSWORD" "$WCP_APP_PASSWORD" "$WCP_SIGNATURE_SECRET" "$WCP_PROBE_PASSWORD"; do echo "::add-mask::$v"; done
fi
export MYSQL_ROOT_PASSWORD WCP_APP_PASSWORD WCP_SIGNATURE_SECRET WCP_PROBE_PASSWORD
export MYSQL_PASSWORD="$WCP_APP_PASSWORD"
export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"
export WCP_MYSQL_PORT=13306 WCP_REDIS_PORT=16379 WCP_HTTP_PORT=18080 WCP_UPLOAD_DIR="$work/upload"
mysql_id=$(docker run -d --name wcp-mvp-mysql --label wcp.disposable=true -p 127.0.0.1:13306:3306 -e MYSQL_ROOT_PASSWORD -e MYSQL_DATABASE=jeecg-boot -e MYSQL_USER=wcp_app -e MYSQL_PASSWORD "$mysql_image")
redis_id=$(docker run -d --name wcp-mvp-redis --label wcp.disposable=true -p 127.0.0.1:16379:6379 "$redis_image")
mysql() { docker exec -i -e MYSQL_PWD wcp-mvp-mysql mysql -uroot --batch --skip-column-names --default-character-set=utf8mb4 "$@"; }
wait_mysql() {
  # The official image starts a temporary socket-only server during initialization.
  # Require the final TCP listener and the expected application account/database.
  for i in {1..120}; do
    local ready
    if ready=$(docker exec -e MYSQL_PWD="$WCP_APP_PASSWORD" "$mysql_id" mysql --protocol=TCP -h127.0.0.1 -uwcp_app --batch --skip-column-names --connect-timeout=2 jeecg-boot -e 'SELECT 1' 2>/dev/null) && [[ "$ready" = 1 ]]; then
      return 0
    fi
    sleep 1
  done
  echo 'WCP-RUNTIME MYSQL_TCP_NOT_READY' >&2
  docker inspect --format='running={{.State.Running}} exit={{.State.ExitCode}}' "$mysql_id" >&2
  return 1
}
wait_redis() {
  for i in {1..30}; do if docker exec wcp-mvp-redis redis-cli ping 2>/dev/null | grep -qx PONG; then return; fi; sleep 1; done
  return 1
}
wait_mysql; wait_redis
mysql_version=$(mysql -e 'SELECT VERSION()')
[[ "$mysql_version" = 8.4.13 ]]
echo "WCP-RUNTIME MYSQL $mysql_version"
docker exec wcp-mvp-redis redis-cli INFO server | grep '^redis_version:'
docker inspect --format='{{.Image}}' wcp-mvp-mysql wcp-mvp-redis
mysql jeecg-boot < "$upstream/jeecg-boot/db/jeecgboot-mysql-5.7.sql"
echo 'WCP-RUNTIME HOST_SCHEMA_IMPORTED'
start() {
  bash backend/host/start-dev.sh "$jar" >"$work/host.log" 2>&1 &
  pid=$!
}
stop() {
  kill "$pid"
  wait "$pid" || status=$?
  # SIGTERM after a normal JVM graceful shutdown can return 143.
  test "${status:-0}" = 0 || test "${status:-0}" = 143
  pid=
  unset status
  echo 'WCP-RUNTIME STOPPED'
}
check() {
  local path=$1 expected_status=$2 expected_code=$3 tries=$4
  for ((i=0;i<tries;i++)); do
    actual=$(curl --max-time 12 -sS -o "$work/response.json" -w '%{http_code}' "http://127.0.0.1:$WCP_HTTP_PORT/jeecg-boot/health/$path" 2>/dev/null || true)
    if [[ "$actual" = "$expected_status" ]] && python3 - "$work/response.json" "$expected_code" <<'PY'
import json, sys
try:
    data=json.load(open(sys.argv[1]))
    assert data.get("code", data.get("status")) == sys.argv[2]
except (OSError, ValueError, AssertionError):
    sys.exit(1)
PY
    then echo "WCP-RUNTIME $path HTTP $actual $expected_code PASS"; return; fi
    if [[ -n "$pid" ]] && ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 2
  done
  echo "WCP-RUNTIME $path expected $expected_status/$expected_code actual HTTP $actual FAIL"
  # Never dump arbitrary response bodies, environment, or full upstream logs.
  if [[ "${WCP_VERIFY_PINNED_REFERENCE:-0}" = 0 ]]; then
    grep -E 'APPLICATION FAILED|Caused by:|Exception' "$work/host.log" | sed -E 's/(password|secret|token|credential)[=:][^ ,;]+/\1=[redacted]/Ig' | tail -n 12 | cut -c1-250 || true
  else
    echo 'WCP-RUNTIME HOST_DETAIL_WITHHELD (authorized reference mode)' >&2
  fi
  return 1
}
# Negative startup without WCP migration, then normal migration-before-start path.
start
check live 200 UP 100
check ready 503 MIGRATION_REQUIRED 15
stop
bash backend/host/migrate-dev.sh wcp-mvp-mysql
bash backend/host/migrate-dev.sh wcp-mvp-mysql
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_schema_migration WHERE version IN ('V001','V002','V003','V004','V005','V006','V007','V008')")" = 8
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_project")" = 0
echo 'WCP-RUNTIME MIGRATION_REPEAT_AND_EMPTY_PROJECT PASS'
mkdir -p "$work/jar" "$work/seed"
(cd "$work/jar" && jar xf "$jar" BOOT-INF)
classpath="$work/jar/BOOT-INF/classes:$work/jar/BOOT-INF/lib/*"
javac --release 17 -cp "$classpath" -d "$work/seed" backend/host/test/SeedProjects.java
java -cp "$work/seed:$classpath" SeedProjects
command -v nginx >/dev/null || (sudo apt-get update -qq && sudo apt-get install -y -qq nginx)
nginx -c "$root/backend/host/test/nginx.conf" -p "$work/"
edge_started=yes
start
check live 200 UP 100
check ready 200 UP 15
test "$(curl -fsS --max-time 10 http://127.0.0.1:18081/health/live | python3 -c 'import json,sys;print(json.load(sys.stdin)["status"])')" = UP
test "$(curl -fsS --max-time 10 http://127.0.0.1:18081/health/ready | python3 -c 'import json,sys;print(json.load(sys.stdin)["mode"])')" = SYNTHETIC_DEVELOPMENT
# Disposable fixture only: loss of the required configuration must fail readiness
# even though MySQL, Redis and the migration tables are available.
mysql jeecg-boot -e "UPDATE wcp_profile_version SET adoption_allowed=FALSE WHERE id='SYNTH-COASTAL-BUDGET-01'"
check live 200 UP 5
check ready 503 CONFIGURATION_REQUIRED 10
mysql jeecg-boot -e "UPDATE wcp_profile_version SET adoption_allowed=TRUE WHERE id='SYNTH-COASTAL-BUDGET-01'"
check ready 200 UP 15
echo 'WCP-RUNTIME REQUIRED_CONFIGURATION_RECOVERY PASS'
python3 backend/host/test/project-smoke.py
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_grant')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_create_receipt')" = 3
echo 'WCP-PROJECT PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_profile_version')" = 2
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_plan_version')" = 11
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_create_receipt')" = 3
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_plan_version WHERE state='EMPTY' AND revision=1")" = 6
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE tenant_id=91001 AND profile_version_id='SYNTH-COASTAL-BUDGET-01' AND input_revision=0")" = 1
echo 'WCP-SECTION PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_quota')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_resource')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_quota_consumption')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_item WHERE quantity IS NULL')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_item')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_item_adopt_receipt')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section WHERE tenant_id=91001 AND input_revision=6')" = 1
echo 'WCP-ITEM PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_adoption')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_resource_instance')" = 9
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_input_save_receipt')" = 3
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_price_input')" = 6
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_rate_input')" = 3
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item WHERE quantity=250")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item WHERE quantity=0")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_rate_input WHERE selection_state='ENABLED' AND rate=0")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_rate_input WHERE selection_state='DISABLED' AND rate IS NULL")" = 1
echo 'WCP-INPUT PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
python3 backend/host/test/calculation-smoke.py
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_calc_run')" = 7
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run WHERE status='SUCCESS'")" = 5
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run WHERE status='FAILED' AND total_amount IS NULL")" = 2
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_calc_item')" = 21
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_calc_resource')" = 63
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_current_result')" = 1
echo 'WCP-CALC PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS'
# CI installs pinned test-only Playwright separately; never add it to runtime bundles.
: "${WCP_PLAYWRIGHT_MODULE:?test-only Playwright module path required}"
test -d "$WCP_PLAYWRIGHT_MODULE"
(cd frontend && exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4173 --strictPort) >"$work/web.log" 2>&1 &
web_pid=$!
for i in {1..30}; do
  if curl -fsS --max-time 2 http://127.0.0.1:4173/ >/dev/null; then break; fi
  kill -0 "$web_pid"
  sleep 1
done
curl -fsS --max-time 2 http://127.0.0.1:4173/ >/dev/null
node backend/host/test/browser-smoke.mjs
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project')" = 4
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_grant')" = 4
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_create_receipt')" = 4
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_project WHERE tenant_id=91001 AND name='Synthetic browser project'")" = 1
echo 'WCP-BROWSER DATABASE_COUNT PASS'
node backend/host/test/workbench-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=3 AND calculation_state='VALID'")" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_calc_run')" = 9
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_section_current_result')" = 2
echo 'WCP-WORKBENCH DATABASE_COUNT PASS'
node backend/host/test/draft-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=7 AND calculation_state='STALE'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic browser coastal section' AND i.quantity=600")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_input_save_receipt r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section'")" = 6
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_project_grant')" = 4
echo 'WCP-DRAFT DATABASE_COUNT_AND_REPLAY PASS'
node backend/host/test/failed-reopen-late-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=12 AND calculation_state='VALID'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section'")" = 9
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section' AND r.input_revision=12 AND r.status='SUCCESS' AND r.total_amount='1108.80'")" = 2
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section' AND r.status='FAILED' AND r.input_revision IN (8,11) AND r.total_amount IS NULL")" = 2
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_current_result c JOIN wcp_calc_run r ON r.id=c.run_id AND r.section_id=c.section_id JOIN wcp_section s ON s.id=c.section_id WHERE s.name='Synthetic browser coastal section' AND r.input_revision=s.input_revision AND r.input_revision=12 AND r.status='SUCCESS' AND r.total_amount='1108.80'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_issue i JOIN wcp_calc_run r ON r.id=i.run_id JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section' AND r.input_revision IN (8,11) AND i.code='MISSING_PRICE'")" = 2
echo 'WCP-FAILED-REOPEN-LATE DATABASE_AND_CURRENT_POINTER PASS'
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_reference_snapshot')" = 0
node backend/host/test/reference-storage-smoke.mjs
python3 backend/host/test/reference-read-smoke.py
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_reference_snapshot WHERE tenant_id=91001 AND evidence_kind='SYNTHETIC_TEST' AND quota_code='TEST-REF-001'")" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_reference_snapshot')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_quota')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_resource')" = 3
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE profile_version_id='REF-COASTAL-BUDGET-01'")" = 0
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item WHERE quota_id='TEST-REF-001'")" = 0
echo 'WCP-REFERENCE DATABASE_ISOLATION_AND_NO_ADOPTION PASS'
python3 backend/host/test/calculation-lock-race.py
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=14 AND calculation_state='VALID'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section'")" = 12
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_current_result c JOIN wcp_calc_run r ON r.id=c.run_id AND r.section_id=c.section_id JOIN wcp_section s ON s.id=c.section_id WHERE s.name='Synthetic browser coastal section' AND r.input_revision=s.input_revision AND r.input_revision=14 AND r.status='SUCCESS' AND r.total_amount='1425.60'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run WHERE command_id='lock-stale-calc'")" = 0
echo 'WCP-LOCK-RACE DATABASE_AND_CURRENT_POINTER PASS'
python3 backend/host/test/report-smoke.py
node backend/host/test/reference-roundtrip-smoke.mjs --synthetic
# Native real-source verification is opt-in only in an authorized local
# disposable environment. Normal CI must never fetch or log source data.
if [[ "${WCP_VERIFY_PINNED_REFERENCE:-0}" = 1 ]]; then
  : "${WCP_AUTHORIZED_REFERENCE_DIR:?explicit authorized original source directory required}"
  test -d "$WCP_AUTHORIZED_REFERENCE_DIR"
  node backend/host/test/reference-roundtrip-smoke.mjs --authorized-source "$WCP_AUTHORIZED_REFERENCE_DIR"
  test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_reference_snapshot WHERE tenant_id=91001 AND evidence_kind='REFERENCE_ONLY' AND quota_code='10248'")" = 1
  test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_reference_snapshot')" = 2
  echo 'WCP-REFERENCE REAL_PINNED_STORAGE_AND_HTTP PASS (reference only)'
elif [[ "${WCP_VERIFY_PINNED_REFERENCE:-0}" = 0 && -z "${WCP_AUTHORIZED_REFERENCE_DIR:-}" ]]; then
  echo 'WCP-REFERENCE REAL_PINNED_STORAGE_AND_HTTP NOT_RUN (explicit authorized source required)'
else
  echo 'WCP-REFERENCE INVALID_REAL_SOURCE_OPT_IN' >&2; exit 1
fi
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_quota')" = 1
test "$(mysql jeecg-boot -e 'SELECT COUNT(*) FROM wcp_resource')" = 3
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE profile_version_id='REF-COASTAL-BUDGET-01'")" = 0
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item WHERE quota_id IN ('10248','TEST-REF-001')")" = 0
echo 'WCP-REFERENCE ROUNDTRIP_NO_ADOPTION PASS'
# New regression probes run after the original final revision/pointer checks.
node backend/host/test/readback-failure-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic browser coastal section' AND input_revision=15 AND calculation_state='STALE'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_calc_run r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic browser coastal section'")" = 13
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic browser coastal section'")" = 2
echo 'WCP-READBACK-FAILURE DATABASE_NO_DUPLICATE_WRITE PASS'
python3 backend/host/test/item-capacity-smoke.py
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section'")" = 100
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_resource_instance i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section'")" = 300
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_item_adopt_receipt i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section'")" = 100
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic capacity boundary section' AND input_revision=100 AND calculation_state='NOT_CALCULATED'")" = 1
echo 'WCP-CAPACITY DATABASE_NO_OVERFLOW_OR_DUPLICATE PASS'
node backend/host/test/autosave-smoke.mjs
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section WHERE name='Synthetic capacity boundary section' AND input_revision=105 AND calculation_state='NOT_CALCULATED'")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_input_save_receipt r JOIN wcp_section s ON s.id=r.section_id WHERE s.name='Synthetic capacity boundary section'")" = 5
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section' AND i.adopted_revision=1 AND i.quantity=15")" = 1
test "$(mysql jeecg-boot -e "SELECT COUNT(*) FROM wcp_section_item i JOIN wcp_section s ON s.id=i.section_id WHERE s.name='Synthetic capacity boundary section' AND i.adopted_revision=2 AND i.quantity=3")" = 1
echo 'WCP-AUTOSAVE DATABASE_REVISIONS_AND_RECEIPTS PASS'
python3 backend/host/test/section-lease-smoke.py
python3 backend/host/test/project-summary-smoke.py
node backend/host/test/project-summary-smoke.mjs
docker stop wcp-mvp-mysql >/dev/null
check live 200 UP 10
check ready 503 MYSQL_UNAVAILABLE 15
docker start wcp-mvp-mysql >/dev/null
wait_mysql
check ready 200 UP 30
docker stop wcp-mvp-redis >/dev/null
check live 200 UP 10
check ready 503 REDIS_UNAVAILABLE 15
docker start wcp-mvp-redis >/dev/null
wait_redis
check ready 200 UP 30
stop
if curl -fsS --max-time 2 "http://127.0.0.1:$WCP_HTTP_PORT/jeecg-boot/health/live" >/dev/null 2>&1; then
  echo 'host still responding after stop' >&2; exit 1
fi
echo 'WCP-RUNTIME STOP_CONFIRMED PASS'
echo 'WCP-RUNTIME SYNTHETIC_FIRST_LOOP_PASS (not industry acceptance or production release)'
