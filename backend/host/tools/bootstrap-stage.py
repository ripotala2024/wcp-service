#!/usr/bin/env python3
"""Atomic inert catalog staging in an isolated disposable MySQL probe only."""
import argparse
import csv
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import zipfile

from bootstrap_catalog_audit import SPEC, rows

spec = importlib.util.spec_from_file_location("bootstrap_preflight", Path(__file__).with_name("bootstrap-preflight.py"))
pre = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pre)
DB = "wcp_bootstrap_staging_probe"
PREFIX = "发布数据/标准规则-v0/"
PACKAGE = "WCP-BOOTSTRAP-CANDIDATE-1"

def literal(value):
    # No source text is ever interpreted as SQL syntax.
    data = value if isinstance(value, bytes) else value.encode("utf-8")
    return "X'" + data.hex() + "'"

def utf8(value):
    return "CONVERT(" + literal(value) + " USING utf8mb4)"

def sql_batches(out, head, values):
    batch = []
    size = 0
    for row in values:
        encoded = "(" + ",".join(row) + ")"
        pre.need(len(encoded) <= 600000, "STAGING_ROW_TOO_LARGE")
        if batch and (len(batch) >= 200 or size + len(encoded) > 600000):
            out.write(head + ",".join(batch) + ";\n")
            batch, size = [], 0
        batch.append(encoded)
        size += len(encoded)
    if batch:
        out.write(head + ",".join(batch) + ";\n")

def validate_scope(tenant, version):
    pre.need(type(tenant) is int and 0 < tenant < 2147483648, "INVALID_TENANT")
    pre.need(isinstance(version, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,79}", version), "INVALID_VERSION")

def prepare_catalog(out, inspected, tenant, version, *, existing_only=False):
    """Start the transaction, lock the candidate and verify its exact files and records."""
    report, entries, catalog = inspected
    validate_scope(tenant, version)
    pre.need(report["catalogAudit"]["status"] == "CATALOG_RELATION_PASS" and set(catalog) == set(SPEC), "CATALOG_RELATION_BLOCKED")
    core_count = sum(report["catalogAudit"]["records"].values())
    pre.need(core_count > 0, "EMPTY_CATALOG")
    # The exact manifest, not ZIP compression or timestamp, defines content identity.
    values = [str(tenant), utf8(PACKAGE), utf8(version), utf8(report["sourceRevision"]),
              utf8(report["inventorySha256"]), utf8(report["manifestSha256"]), utf8(report["archiveSha256"]),
              str(report["files"]), str(report["bytes"]), str(report["records"])]
    cols = ("tenant_id,package_code,version_code,source_revision,inventory_sha256,manifest_sha256,"
            "archive_sha256,expected_files,expected_bytes,expected_records")
    out.write("SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION';\n"
              "CREATE TEMPORARY TABLE wcp_guard(ok INT NOT NULL CHECK(ok=1)) ENGINE=InnoDB;\n"
              "CREATE TEMPORARY TABLE wcp_expected_file LIKE wcp_bootstrap_candidate_file;\n"
              "CREATE TEMPORARY TABLE wcp_expected_record LIKE wcp_bootstrap_catalog_record;\n"
              "START TRANSACTION;\n")
    if existing_only:
        out.write("SET @cid=NULL;\nSELECT id INTO @cid FROM wcp_bootstrap_candidate WHERE "
                  f"tenant_id={tenant} AND package_code={literal(PACKAGE)} AND version_code={literal(version)} "
                  "AND state='CATALOG_STAGED_DISABLED' FOR UPDATE;\n")
    else:
        out.write("INSERT INTO wcp_bootstrap_candidate(" + cols + ") VALUES(" + ",".join(values) +
                  ") ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id);\nSET @cid=LAST_INSERT_ID();\n")
    scope = f"tenant_id={tenant} AND candidate_id=@cid"
    header = f"tenant_id={tenant} AND id=@cid"
    out.write("INSERT INTO wcp_guard SELECT IF(COUNT(*)=1,1,0) FROM wcp_bootstrap_candidate WHERE " + header +
              " AND package_code=" + utf8(PACKAGE) + " AND version_code=" + utf8(version) +
              " AND source_revision=" + utf8(report["sourceRevision"]) +
              " AND inventory_sha256=" + utf8(report["inventorySha256"]) +
              " AND manifest_sha256=" + utf8(report["manifestSha256"]) +
              f" AND expected_files={report['files']} AND expected_bytes={report['bytes']} AND expected_records={report['records']};\n")
    if not existing_only:
        out.write("SELECT state='STAGING' INTO @fresh FROM wcp_bootstrap_candidate WHERE " + header + " FOR UPDATE;\n")
        out.write("INSERT INTO wcp_guard SELECT IF(@fresh=0 OR ((SELECT COUNT(*) FROM wcp_bootstrap_candidate_file WHERE " +
                  scope + ")=0 AND (SELECT COUNT(*) FROM wcp_bootstrap_catalog_record WHERE " + scope + ")=0),1,0);\n")

    def file_rows():
        for f in entries:
            pre.need(len(f["path"]) <= 512, "STAGING_PATH_LIMIT")
            yield [str(tenant), "@cid", utf8(f["path"]), utf8(f["gitBlob"]), utf8(f["sha256"]),
                   utf8(f["role"]), str(f["bytes"]), str(f["records"]), str(f["columns"]),
                   utf8(pre.canonical(f["sourceStates"]))]

    def record_rows():
        for name, fields in SPEC.items():
            for number, row in rows(catalog[name], name):
                keys = [row[k].encode("utf-8") for k in fields]
                pre.need(all(0 < len(k) <= 256 for k in keys), "STAGING_KEY_LIMIT")
                keys += [b""] * (3 - len(keys))
                payload = pre.canonical(row).encode("utf-8")
                pre.need(len(payload) <= 262144, "STAGING_ROW_TOO_LARGE")
                yield [str(tenant), "@cid", utf8(PREFIX + name), str(number),
                       *(literal(k) for k in keys), literal(payload), utf8(pre.sha(payload))]

    sql_batches(out, "INSERT INTO wcp_expected_file VALUES ", file_rows())
    sql_batches(out, "INSERT INTO wcp_expected_record VALUES ", record_rows())
    if not existing_only:
        out.write("INSERT INTO wcp_bootstrap_candidate_file SELECT * FROM wcp_expected_file WHERE @fresh=1;\n"
                  "INSERT INTO wcp_bootstrap_catalog_record SELECT * FROM wcp_expected_record WHERE @fresh=1;\n")
    for real, expected, count, match in [
        ("wcp_bootstrap_candidate_file", "wcp_expected_file", report["files"],
         "r.source_blob=e.source_blob AND r.file_sha256=e.file_sha256 AND r.role=e.role "
         "AND r.byte_count=e.byte_count AND r.record_count=e.record_count AND r.column_count=e.column_count "
         "AND r.source_states=e.source_states"),
        ("wcp_bootstrap_catalog_record", "wcp_expected_record", core_count,
         "r.record_no=e.record_no AND r.key1=e.key1 AND r.key2=e.key2 AND r.key3=e.key3 "
         "AND r.payload_sha256=e.payload_sha256 AND r.payload=e.payload AND SHA2(r.payload,256)=r.payload_sha256"),
    ]:
        out.write(f"INSERT INTO wcp_guard SELECT IF(COUNT(*)={count},1,0) FROM {real} WHERE {scope};\n")
        out.write(f"INSERT INTO wcp_guard SELECT IF(COUNT(*)={count},1,0) FROM {expected} e JOIN {real} r "
                  "ON r.tenant_id=e.tenant_id AND r.candidate_id=e.candidate_id AND r.source_path=e.source_path "
                  + ("AND r.record_no=e.record_no " if real.endswith("_record") else "") + "WHERE " + match + ";\n")
    return core_count

def generate(out, inspected, tenant, version):
    core_count = prepare_catalog(out, inspected, tenant, version)
    header = f"tenant_id={tenant} AND id=@cid"
    report = inspected[0]
    out.write("UPDATE wcp_bootstrap_candidate SET state='CATALOG_STAGED_DISABLED' WHERE " + header + " AND @fresh=1;\n")
    out.write("INSERT INTO wcp_guard SELECT IF(COUNT(*)=1,1,0) FROM wcp_bootstrap_candidate WHERE " + header +
              " AND state='CATALOG_STAGED_DISABLED';\nCOMMIT;\n")
    out.write(f"SELECT CONCAT('CATALOG_STAGED_DISABLED:',@cid,':',{report['files']},':',{core_count});\n")
    return core_count

def disposable_mysql_command(container):
    pre.need(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}", container), "INVALID_CONTAINER")
    pre.need(bool(os.getenv("MYSQL_PWD")) and not os.getenv("DOCKER_HOST") and not os.getenv("DOCKER_CONTEXT"), "LOCAL_MIGRATION_CREDENTIAL_REQUIRED")
    context = subprocess.run(["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
                             capture_output=True, timeout=15, check=True, text=True)
    endpoint = context.stdout.strip()
    pre.need(endpoint.startswith("unix:///"), "LOCAL_DOCKER_CONTEXT_REQUIRED")
    docker = ["docker", "--host", endpoint]
    check = subprocess.run([*docker, "inspect", "--format", '{{.Id}} {{index .Config.Labels "wcp.disposable"}}', container],
                           capture_output=True, timeout=15, check=True, text=True)
    parts = check.stdout.strip().split()
    pre.need(len(parts) == 2 and re.fullmatch(r"[a-f0-9]{64}", parts[0]) and parts[1] == "true", "NON_DISPOSABLE_CONTAINER")
    return [*docker, "exec", "-i", "-e", "MYSQL_PWD", parts[0], "mysql", "-uroot",
            "--batch", "--skip-column-names", "--default-character-set=utf8mb4", DB]

def persist(container, tenant, version, inspected):
    command = disposable_mysql_command(container)
    # TemporaryFile is unlinked/private. No source payload/SQL or mysql stderr emitted.
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8") as sql:
        count = generate(sql, inspected, tenant, version)
        sql.flush()
        sql.seek(0)
        result = subprocess.run(command, stdin=sql, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=240, text=True)
    pre.need(result.returncode == 0 and re.fullmatch(r"CATALOG_STAGED_DISABLED:[1-9][0-9]*:" +
             str(inspected[0]["files"]) + ":" + str(count), result.stdout.strip()), "STAGING_NOT_CONFIRMED")
    return {"status": "CATALOG_STAGED_DISABLED", "candidateId": result.stdout.strip().split(":")[1],
            "fileMetadataCount": inspected[0]["files"], "catalogRecords": count,
            "manifestSha256": inspected[0]["manifestSha256"],
            "adoptionAllowed": False, "calculationAllowed": False}

def inspect_private_candidate(archive):
    return pre.inspect_candidate(archive, pre.private_inventory())

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("--container", required=True)
    p.add_argument("--tenant", type=int, required=True)
    p.add_argument("--version", required=True)
    p.add_argument("--authorized-local-use", action="store_true", required=True)
    a = p.parse_args()
    try:
        print(json.dumps(persist(a.container, a.tenant, a.version, inspect_private_candidate(a.archive))))
        return 0
    except (OSError, ValueError, TypeError, KeyError, csv.Error, zipfile.BadZipFile,
            subprocess.SubprocessError, RuntimeError, EOFError, NotImplementedError) as e:
        code = str(e) if re.fullmatch(r"[A-Z_]+", str(e)) else "STAGING_FAILED"
        print(json.dumps({"status": "BLOCKED", "code": code}), file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
