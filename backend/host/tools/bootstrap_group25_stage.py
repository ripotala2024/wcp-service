#!/usr/bin/env python3
"""Stage the twelve audited calculation-supplement source tables under an existing disabled candidate."""
import argparse
import csv
import importlib.util
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import zipfile

from bootstrap_group25 import PATHS

spec = importlib.util.spec_from_file_location("bootstrap_stage", Path(__file__).with_name("bootstrap-stage.py"))
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)
pre = stage.pre
STATUS = "GROUP25_STAGED_DISABLED"


def checked_sources(inspected, supplemental):
    report, entries, _ = inspected
    audit = report.get("group25Audit", {})
    passed = pre.all_sources_passed(report) if "sourceCoverage" in report else report["status"] == "PREFLIGHT_PASS"
    pre.need(passed and report["packageStatus"] == "CANDIDATE_DISABLED"
             and report["adoptionAllowed"] is False and report["calculationAllowed"] is False
             and audit.get("status") == "GROUP25_STRUCTURE_AUDITED" and audit.get("adoptionAllowed") is False
             and audit.get("calculationAllowed") is False, "GROUP25_AUDIT_REQUIRED")
    manifest = {"format": stage.PACKAGE, "status": report["packageStatus"], "sourceRevision": report["sourceRevision"],
                "inventorySha256": report["inventorySha256"], "adoptionAllowed": False,
                "calculationAllowed": False, "files": entries}
    pre.need(pre.sha(pre.canonical(manifest).encode("utf-8")) == report["manifestSha256"], "MANIFEST_MISMATCH")
    group = [entry for entry in entries if entry["path"] in PATHS]
    pre.need(set(supplemental) == PATHS == {e["path"] for e in group}
             and len(group) == len(PATHS) == audit.get("files"), "GROUP_MEMBER_MISSING")
    count = sum(e["records"] for e in group)
    pre.need(count > 0 and count == audit.get("records"), "GROUP_ROW_COUNT_MISMATCH")
    for entry in group:
        data = supplemental[entry["path"]]
        pre.need(entry["role"] == "CANDIDATE_DISABLED", "GROUP_MEMBER_ROLE_MISMATCH")
        pre.need(isinstance(data, bytes) and len(data) == entry["bytes"] and pre.sha(data) == entry["sha256"]
                 and pre.git_blob(data) == entry["gitBlob"], "GROUP25_SOURCE_MISMATCH")
    return group, count


def source_rows(entries, supplemental, tenant):
    for entry in entries:
        path = entry["path"]
        reader = csv.reader(io.StringIO(supplemental[path].decode("utf-8-sig"), newline=""), strict=True)
        header = next(reader, [])
        pre.need(len(header) == entry["columns"] and len(set(header)) == len(header), "INVALID_CSV_HEADER")
        count = 0
        for count, values in enumerate(reader, 1):
            pre.need(len(values) == len(header), "INVALID_CSV_ROW_WIDTH")
            payload = pre.canonical(dict(zip(header, values))).encode("utf-8")
            pre.need(2 <= len(payload) <= 262144, "STAGING_ROW_TOO_LARGE")
            yield [str(tenant), "@cid", stage.utf8(path), str(count), stage.literal(payload), stage.utf8(pre.sha(payload))]
        pre.need(count == entry["records"], "GROUP_ROW_COUNT_MISMATCH")


def generate(out, inspected, supplemental, tenant, version):
    entries, count = checked_sources(inspected, supplemental)
    stage.prepare_catalog(out, inspected, tenant, version, existing_only=True)
    # MySQL CREATE TEMPORARY TABLE does not implicitly commit this transaction.
    # The parent row lock serializes both first writes and concurrent replays for this candidate.
    out.write("CREATE TEMPORARY TABLE wcp_g25_expected LIKE wcp_bootstrap_group25_record;\n")
    stage.sql_batches(out, "INSERT INTO wcp_g25_expected VALUES ", source_rows(entries, supplemental, tenant))
    scope = f"tenant_id={tenant} AND candidate_id=@cid"
    manifest = stage.literal(inspected[0]["manifestSha256"])
    out.write(f"""SELECT COUNT(*)=0 INTO @new_group FROM wcp_bootstrap_group25_batch WHERE {scope};
INSERT INTO wcp_bootstrap_group25_batch(tenant_id,candidate_id,file_count,record_count,manifest_sha256,state)
 SELECT {tenant},@cid,{len(entries)},{count},{manifest},'{STATUS}' WHERE @new_group=1;
INSERT INTO wcp_guard SELECT IF(COUNT(*)=1,1,0) FROM wcp_bootstrap_group25_batch
 WHERE {scope} AND file_count={len(entries)} AND record_count={count} AND manifest_sha256={manifest} AND state='{STATUS}';
INSERT INTO wcp_guard SELECT IF(@new_group=0 OR COUNT(*)=0,1,0) FROM wcp_bootstrap_group25_record WHERE {scope};
INSERT INTO wcp_bootstrap_group25_record SELECT * FROM wcp_g25_expected WHERE @new_group=1;
INSERT INTO wcp_guard SELECT IF(COUNT(*)={count},1,0) FROM wcp_bootstrap_group25_record WHERE {scope};
INSERT INTO wcp_guard SELECT IF(COUNT(*)={count},1,0) FROM wcp_g25_expected e
 JOIN wcp_bootstrap_group25_record r ON r.tenant_id=e.tenant_id AND r.candidate_id=e.candidate_id
 AND r.source_path=e.source_path AND r.record_no=e.record_no
 WHERE r.payload=e.payload AND r.payload_sha256=e.payload_sha256 AND SHA2(r.payload,256)=r.payload_sha256;
COMMIT;
SELECT CONCAT('{STATUS}:',@cid,':',{len(entries)},':',{count});
""")
    return count


def persist(container, tenant, version, inspected, supplemental, *, engine_prefix=None):
    command = stage.disposable_mysql_command(container, engine_prefix=engine_prefix)
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8") as sql:
        count = generate(sql, inspected, supplemental, tenant, version)
        sql.seek(0)
        result = subprocess.run(command, stdin=sql, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=240, text=True)
    receipt = re.fullmatch(rf"{STATUS}:([1-9][0-9]*):{len(PATHS)}:{count}", result.stdout.strip())
    pre.need(result.returncode == 0 and receipt, "GROUP25_STAGING_NOT_CONFIRMED")
    return {"status": STATUS, "candidateId": receipt.group(1), "fileCount": len(PATHS), "recordCount": count,
            "manifestSha256": inspected[0]["manifestSha256"], "adoptionAllowed": False, "calculationAllowed": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--container", required=True)
    parser.add_argument("--tenant", type=int, required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--authorized-local-use", action="store_true", required=True)
    args = parser.parse_args()
    try:
        inspected, supplemental = pre.inspect_group25_candidate(args.archive, pre.private_inventory())
        result = persist(args.container, args.tenant, args.version, inspected, supplemental)
        print(json.dumps(result))
    except (OSError, ValueError, TypeError, KeyError, csv.Error, zipfile.BadZipFile,
            subprocess.SubprocessError, RuntimeError, EOFError, NotImplementedError) as exc:
        code = str(exc) if re.fullmatch(r"[A-Z_0-9]+", str(exc)) else "GROUP25_STAGING_FAILED"
        print(json.dumps({"status": "BLOCKED", "code": code}), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
