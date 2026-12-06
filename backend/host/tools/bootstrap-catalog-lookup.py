#!/usr/bin/env python3
"""Verify one staged catalog row against its source in a private, read-only MySQL transaction."""
import argparse
import csv
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
import zipfile

from bootstrap_catalog_audit import SPEC, rows

spec = importlib.util.spec_from_file_location("bootstrap_stage", Path(__file__).with_name("bootstrap-stage.py"))
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)


def lookup_query(inspected, tenant, version, catalog_name, record_no):
    report, entries, catalog = inspected
    stage.validate_scope(tenant, version)
    stage.pre.need(report["catalogAudit"]["status"] == "CATALOG_RELATION_PASS", "CATALOG_RELATION_BLOCKED")
    stage.pre.need(catalog_name in SPEC, "UNKNOWN_CATALOG")
    stage.pre.need(type(record_no) is int and 0 < record_no <= report["catalogAudit"]["records"][catalog_name],
                   "UNKNOWN_SOURCE_RECORD")
    path = stage.PREFIX + catalog_name
    entry = next(e for e in entries if e["path"] == path)
    row = next(row for number, row in rows(catalog[catalog_name], catalog_name) if number == record_no)
    keys = [row[field].encode("utf-8") for field in SPEC[catalog_name]]
    keys += [b""] * (3 - len(keys))
    payload = stage.pre.canonical(row).encode("utf-8")
    # One snapshot joins the explicit candidate and file to its binary composite source key.
    # The only value the client can return is a candidate ID, even on a mismatched payload.
    text = stage.utf8
    binary = stage.literal
    return f"""START TRANSACTION READ ONLY;
SELECT c.id
  FROM wcp_bootstrap_candidate c
  JOIN wcp_bootstrap_candidate_file f ON f.tenant_id=c.tenant_id AND f.candidate_id=c.id
  JOIN wcp_bootstrap_catalog_record r ON r.tenant_id=f.tenant_id AND r.candidate_id=f.candidate_id
                                    AND r.source_path=f.source_path
 WHERE c.tenant_id={tenant} AND c.package_code={binary(stage.PACKAGE)} AND c.version_code={binary(version)}
   AND c.state='CATALOG_STAGED_DISABLED' AND c.source_revision={text(report["sourceRevision"])}
   AND c.inventory_sha256={text(report["inventorySha256"])} AND c.manifest_sha256={text(report["manifestSha256"])}
   AND c.expected_files={report["files"]} AND c.expected_bytes={report["bytes"]}
   AND c.expected_records={report["records"]} AND f.source_path={text(path)}
   AND f.source_blob={text(entry["gitBlob"])} AND f.file_sha256={text(entry["sha256"])}
   AND f.role={text(entry["role"])} AND f.record_count={entry["records"]}
   AND f.byte_count={entry["bytes"]} AND f.column_count={entry["columns"]}
   AND f.source_states=CAST({text(stage.pre.canonical(entry["sourceStates"]))} AS JSON)
   AND r.key1={binary(keys[0])} AND r.key2={binary(keys[1])} AND r.key3={binary(keys[2])}
   AND r.record_no={record_no} AND r.payload_sha256={text(stage.pre.sha(payload))} AND r.payload={binary(payload)};
COMMIT;
"""


def verify(container, tenant, version, inspected, catalog_name, record_no, *, engine_prefix=None):
    query = lookup_query(inspected, tenant, version, catalog_name, record_no)
    command = stage.disposable_mysql_command(container, engine_prefix=engine_prefix)
    result = subprocess.run(command, input=query, text=True,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=30)
    candidate_id = result.stdout.strip()
    stage.pre.need(result.returncode == 0 and re.fullmatch(r"[1-9][0-9]*", candidate_id),
                   "STAGED_RECORD_NOT_CONFIRMED")
    return {"status": "STAGED_RECORD_MATCH", "candidateId": candidate_id,
            "manifestSha256": inspected[0]["manifestSha256"], "catalog": catalog_name, "recordNo": record_no,
            "databaseWritten": False, "adoptionAllowed": False, "calculationAllowed": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--container", required=True)
    parser.add_argument("--tenant", type=int, required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--catalog", required=True, choices=tuple(SPEC))
    parser.add_argument("--record-no", required=True, type=int, help="1-based data record, excluding the CSV header")
    parser.add_argument("--authorized-local-use", action="store_true", required=True)
    args = parser.parse_args()
    try:
        inspected = stage.inspect_private_candidate(args.archive)
        print(json.dumps(verify(args.container, args.tenant, args.version, inspected, args.catalog, args.record_no)))
    except (OSError, ValueError, TypeError, KeyError, csv.Error, zipfile.BadZipFile,
            subprocess.SubprocessError, RuntimeError, EOFError, NotImplementedError) as exc:
        code = str(exc) if re.fullmatch(r"[A-Z_]+", str(exc)) else "LOOKUP_FAILED"
        print(json.dumps({"status": "BLOCKED", "code": code, "databaseWritten": False}), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
