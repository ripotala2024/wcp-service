"""Stage the remaining nineteen sources under a verified, disabled catalog and group 25 batch."""
import re
import subprocess
import tempfile

import bootstrap_group25_stage as group25

stage = group25.stage
pre = stage.pre
STATUS = "REMAINING_STAGED_DISABLED"


def checked_sources(inspected, files):
    report, entries, catalog = inspected
    pre.need(pre.all_sources_passed(report), "ALL_SOURCES_AUDIT_REQUIRED")
    roles = pre.all_source_roles()
    pre.need(len(entries) == report["files"] == len(roles) and files.keys() == roles.keys()
             and {e["path"]: e["role"] for e in entries} == roles, "ALL_SOURCES_INVENTORY_MISMATCH")
    manifest = {"format": stage.PACKAGE, "status": "CANDIDATE_DISABLED", "sourceRevision": report["sourceRevision"],
                "inventorySha256": report["inventorySha256"], "adoptionAllowed": False,
                "calculationAllowed": False, "files": entries}
    manifest_hash = pre.sha(pre.canonical(manifest).encode("utf-8"))
    pre.need(manifest_hash == report["manifestSha256"], "MANIFEST_MISMATCH")
    for entry in entries:
        data = files[entry["path"]]
        pre.need(isinstance(data, bytes) and len(data) == entry["bytes"] and pre.sha(data) == entry["sha256"]
                 and pre.git_blob(data) == entry["gitBlob"], "ALL_SOURCES_BYTES_MISMATCH")
    pre.need(set(catalog) == set(stage.SPEC)
             and all(catalog[name] == files[stage.PREFIX + name] for name in catalog), "CATALOG_BYTES_MISMATCH")

    marked = set()
    conversion = pre.conversion
    audit = conversion.audit({path: files[path] for path in conversion.PATHS}, catalog, entries,
                             manifest_sha256=manifest_hash, quarantined_rows=marked)
    pre.need(pre.canonical(audit) == pre.canonical(report["group30Audit"]), "QUARANTINE_AUDIT_MISMATCH")
    action_path, segment_path = (conversion.PREFIX + filename for filename in (conversion.ACTIONS, conversion.SEGMENTS))
    actions = sum(path == action_path for path, _ in marked)
    segments = sum(path == segment_path for path, _ in marked)
    pre.need(actions + segments == len(marked) and audit["quarantine"] == {
        "actions": actions, "dependentSegments": segments}, "QUARANTINE_COUNT_MISMATCH")

    catalog_paths = {stage.PREFIX + name for name in catalog}
    remaining = [e for e in entries if e["path"] not in catalog_paths and e["path"] not in group25.PATHS]
    coverage = {role: {"files": 0, "records": 0} for role in pre.ROLES}
    for entry in entries:
        counts = coverage[entry["role"]]
        counts["files"] += 1
        counts["records"] += entry["records"]
    pre.need(coverage == report["sourceCoverage"] and sum(v["records"] for v in coverage.values()) == report["records"],
             "ALL_SOURCES_COVERAGE_MISMATCH")
    role_counts = dict.fromkeys(pre.ROLES, 0)
    for entry in remaining:
        role_counts[entry["role"]] += entry["records"]
    for key, paths in (("group35Audit", pre.auxiliary.PATHS), ("group40Audit", pre.fee_basis.PATHS),
                       ("group41Audit", pre.fee_rates.PATHS), ("group90Audit", pre.reference.REFERENCE_PATHS),
                       ("diagnosticAudit", {pre.reference.DIAGNOSTIC_PATH})):
        counts = {e["path"].rsplit("/", 1)[-1]: e["records"] for e in remaining if e["path"] in paths}
        result = report[key]
        pre.need(result["recordsByFile"] == counts and result["files"] == len(counts)
                 and result["records"] == sum(counts.values()), "REMAINING_AUDIT_COUNT_MISMATCH")
    receipt = {"status": STATUS, "manifestSha256": manifest_hash, "fileCount": len(remaining),
               "recordCount": sum(role_counts.values()), "roleCounts": role_counts,
               "quarantinedActions": actions, "quarantinedSegments": segments,
               "adoptionAllowed": False, "calculationAllowed": False}
    return remaining, marked, receipt


def require_exact_rows(out, scope, count, real, expected, *, compare_classification=False):
    # Both tables have the same unique (tenant, candidate, path, row number) key.
    fields = "r.payload=e.payload AND r.payload_sha256=e.payload_sha256 AND SHA2(r.payload,256)=r.payload_sha256"
    if compare_classification:
        fields += " AND r.role=e.role AND r.quarantined=e.quarantined"
    out.write(f"INSERT INTO wcp_guard SELECT IF(COUNT(*)={count},1,0) FROM {real} WHERE {scope};\n"
              f"INSERT INTO wcp_guard SELECT IF(COUNT(*)={count},1,0) FROM {expected} e JOIN {real} r"
              " ON r.tenant_id=e.tenant_id AND r.candidate_id=e.candidate_id AND r.source_path=e.source_path"
              f" AND r.record_no=e.record_no WHERE {fields};\n")


def generate(out, inspected, all_files, tenant, version):
    remaining, marked, receipt = checked_sources(inspected, all_files)
    report, entries, _ = inspected
    stage.prepare_catalog(out, inspected, tenant, version, existing_only=True)
    scope = f"tenant_id={tenant} AND candidate_id=@cid"
    manifest = stage.literal(receipt["manifestSha256"])
    supplements = [e for e in entries if e["path"] in group25.PATHS]
    supplement_count = sum(e["records"] for e in supplements)
    pre.need((len(supplements), supplement_count) == (report["group25Audit"]["files"], report["group25Audit"]["records"]),
             "GROUP25_COUNT_MISMATCH")
    out.write(f"INSERT INTO wcp_guard SELECT IF(COUNT(*)=1,1,0) FROM wcp_bootstrap_group25_batch WHERE {scope}"
              f" AND file_count={len(supplements)} AND record_count={supplement_count} AND manifest_sha256={manifest}"
              f" AND state='{group25.STATUS}';\n"
              "CREATE TEMPORARY TABLE wcp_g25_expected LIKE wcp_bootstrap_group25_record;\n")
    stage.sql_batches(out, "INSERT INTO wcp_g25_expected VALUES ", group25.source_rows(supplements, all_files, tenant))
    require_exact_rows(out, scope, supplement_count, "wcp_bootstrap_group25_record", "wcp_g25_expected")

    def remaining_rows():
        for entry in remaining:
            path = entry["path"]
            role = stage.utf8(entry["role"])
            for number, row in enumerate(group25.source_rows([entry], all_files, tenant), 1):
                yield [*row, role, "1" if (path, number) in marked else "0"]

    out.write("CREATE TEMPORARY TABLE wcp_remaining_expected LIKE wcp_bootstrap_remaining_record;\n")
    stage.sql_batches(out, "INSERT INTO wcp_remaining_expected VALUES ", remaining_rows())
    count, files = receipt["recordCount"], receipt["fileCount"]
    actions, segments = receipt["quarantinedActions"], receipt["quarantinedSegments"]
    out.write(f"""SELECT COUNT(*)=0 INTO @new_remaining FROM wcp_bootstrap_remaining_batch WHERE {scope};
INSERT INTO wcp_bootstrap_remaining_batch
 (tenant_id,candidate_id,file_count,record_count,manifest_sha256,state,quarantined_actions,quarantined_segments)
 SELECT {tenant},@cid,{files},{count},{manifest},'{STATUS}',{actions},{segments} WHERE @new_remaining=1;
INSERT INTO wcp_guard SELECT IF(COUNT(*)=1,1,0) FROM wcp_bootstrap_remaining_batch WHERE {scope}
 AND file_count={files} AND record_count={count} AND manifest_sha256={manifest} AND state='{STATUS}'
 AND quarantined_actions={actions} AND quarantined_segments={segments};
INSERT INTO wcp_guard SELECT IF(@new_remaining=0 OR COUNT(*)=0,1,0) FROM wcp_bootstrap_remaining_record WHERE {scope};
INSERT INTO wcp_bootstrap_remaining_record SELECT * FROM wcp_remaining_expected WHERE @new_remaining=1;
""")
    require_exact_rows(out, scope, count, "wcp_bootstrap_remaining_record", "wcp_remaining_expected",
                       compare_classification=True)
    out.write(f"COMMIT;\nSELECT CONCAT('{STATUS}:',@cid,':',{files},':',{count});\n")
    return receipt


def persist(container, tenant, version, inspected, all_files, *, engine_prefix=None):
    command = stage.disposable_mysql_command(container, engine_prefix=engine_prefix)
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8") as sql:
        receipt = generate(sql, inspected, all_files, tenant, version)
        sql.seek(0)
        result = subprocess.run(command, stdin=sql, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=480, text=True)
    expected = rf"{STATUS}:([1-9][0-9]*):{receipt['fileCount']}:{receipt['recordCount']}"
    match = re.fullmatch(expected, result.stdout.strip())
    pre.need(result.returncode == 0 and match, "REMAINING_STAGING_NOT_CONFIRMED")
    return dict(receipt, candidateId=match.group(1))
