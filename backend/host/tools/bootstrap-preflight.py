#!/usr/bin/env python3
"""Trusted-inventory ZIP preflight. No extraction, DB writes, or adoption."""
import argparse
import csv
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import zipfile
from bootstrap_catalog_audit import audit, SPEC
from bootstrap_ship_components import SHIP_PATH, audit_components
import bootstrap_auxiliary as auxiliary
import bootstrap_conversion as conversion
import bootstrap_fee_basis as fee_basis
import bootstrap_fee_rates as fee_rates
import bootstrap_group25 as group
import bootstrap_reference_audit as reference

MAX_FILE = 16 * 1024 * 1024
MAX_TOTAL = 64 * 1024 * 1024
MAX_ARCHIVE = MAX_TOTAL + 2 * 1024 * 1024
MAX_MANIFEST = 1024 * 1024
INVENTORY = Path(__file__).with_name("bootstrap-source-inventory.json")
PIN = "224a5b24c7dcf19149005175dd3a4a35d3ae8090"
REVISION = "d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc"
ROLES = {"CANDIDATE_DISABLED", "REFERENCE_ONLY", "DIAGNOSTIC_ONLY"}

def need(ok, code):
    if not ok:
        raise ValueError(code)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def git_blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()

def pairs(items):
    result = {}
    for k, v in items:
        need(k not in result, "DUPLICATE_JSON_KEY")
        result[k] = v
    return result

def invalid_constant(_):
    raise ValueError("INVALID_JSON_CONSTANT")

def decode(data):
    return json.loads(data.decode("utf-8"), object_pairs_hook=pairs, parse_constant=invalid_constant)

def canonical(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)

def trusted_inventory(raw):
    obj = decode(raw)
    need(type(obj) is dict and set(obj) == {"format", "sourceRevision", "status", "files"}
         and obj["format"] == "WCP-SOURCE-INVENTORY-1" and obj["status"] == "METADATA_ONLY"
         and re.fullmatch(r"[0-9a-f]{40}", obj["sourceRevision"]), "INVALID_INVENTORY")
    files = obj["files"]
    need(type(files) is list and 0 < len(files) <= 100, "INVALID_FILE_COUNT")
    seen = set()
    total = 0
    for f in files:
        need(type(f) is dict and set(f) == {"path", "gitBlob", "bytes", "role"}, "INVALID_FILE_ENTRY")
        s = f["path"]
        need(type(s) is str and not any(c in "\\:" or ord(c) < 32 for c in s), "INVALID_PATH")
        p = PurePosixPath(s)
        need(not p.is_absolute() and p.as_posix() == s and ".." not in p.parts
             and len(p.parts) >= 2 and p.suffix == ".csv", "INVALID_PATH")
        need(s.casefold() not in seen, "DUPLICATE_PATH")
        seen.add(s.casefold())
        need(type(f["bytes"]) is int and 0 < f["bytes"] <= MAX_FILE
             and re.fullmatch(r"[0-9a-f]{40}", f["gitBlob"]) and f["role"] in ROLES, "INVALID_FILE_ENTRY")
        total += f["bytes"]
    need(total <= MAX_TOTAL, "PACKAGE_TOO_LARGE")
    return obj

def stats(data):
    need(b"\0" not in data, "CSV_NUL")
    reader = csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    header = next(reader, None)
    need(header and all(v.strip() for v in header) and len(set(header)) == len(header), "INVALID_CSV_HEADER")
    n = 0
    states = {}
    idx = header.index("发布状态") if "发布状态" in header else None
    for row in reader:
        need(len(row) == len(header), "INVALID_CSV_ROW_WIDTH")
        n += 1
        if idx is not None:
            states[row[idx]] = states.get(row[idx], 0) + 1
    return {"records": n, "columns": len(header), "sourceStates": states}

def bounded(z, info, limit):
    need(info.file_size <= limit, "MEMBER_TOO_LARGE")
    with z.open(info) as stream:
        data = stream.read(limit + 1)
        need(len(data) == info.file_size and len(data) <= limit and not stream.read(1), "MEMBER_SIZE_MISMATCH")
    return data

def all_source_roles():
    candidate_paths = {"发布数据/标准规则-v0/" + name for name in SPEC}.union(
        group.PATHS, conversion.PATHS, auxiliary.PATHS, fee_basis.PATHS, fee_rates.PATHS)
    return {**dict.fromkeys(candidate_paths, "CANDIDATE_DISABLED"), **reference.ROLES}


def all_sources_passed(report):
    """Require every full-package audit before allowing the disposable all-source writer."""
    if (report.get("packageStatus") != "CANDIDATE_DISABLED" or not report.get("sourceCoverage")
            or any(report.get(flag) is not False for flag in ("databaseWritten", "adoptionAllowed", "calculationAllowed"))):
        return False
    expected = {"catalogAudit": "CATALOG_RELATION_PASS", "group25Audit": "GROUP25_STRUCTURE_AUDITED",
                "group35Audit": "GROUP35_STRUCTURE_AUDITED", "group40Audit": "GROUP40_STRUCTURE_AUDITED",
                "group41Audit": "GROUP41_STRUCTURE_AUDITED", "group90Audit": "GROUP90_STRUCTURE_AUDITED",
                "diagnosticAudit": "DIAGNOSTIC_STRUCTURE_AUDITED"}
    g30 = report.get("group30Audit", {})
    quarantine = g30.get("quarantine", {})
    if report.get("status") == "PREFLIGHT_PASS_WITH_QUARANTINE":
        if (report.get("manifestSha256") != conversion.QUARANTINE_MANIFEST_SHA256
                or quarantine.get("actions") != conversion.EXPECTED_CROSS_LIBRARY_ACTIONS):
            return False
        expected["group30Audit"] = "GROUP30_AUDITED_WITH_QUARANTINE"
    elif (report.get("status") == "PREFLIGHT_PASS" and report.get("manifestSha256") != conversion.QUARANTINE_MANIFEST_SHA256
          and quarantine == {"actions": 0, "dependentSegments": 0}):
        expected["group30Audit"] = "GROUP30_STRUCTURE_AUDITED"
    else:
        return False
    for key, status in expected.items():
        result = report.get(key, {})
        if (result.get("status") != status or (key != "group25Audit" and result.get("issues") != {})
                or (key != "catalogAudit" and result.get("databaseWritten") is not False)
                or any(result.get(flag) is not False for flag in ("adoptionAllowed", "calculationAllowed"))):
            return False
    return True


def _inspect(archive, raw, *, ship_components, group25, group30=False, group35=False, all_sources=False):
    # raw is deployment-controlled metadata, never obtained from the uploaded archive.
    inv = trusted_inventory(raw)
    prefix = "发布数据/标准规则-v0/"
    if all_sources:
        group25 = group30 = group35 = True
        roles = all_source_roles()
        inventory_roles = {f["path"]: f["role"] for f in inv["files"]}
        need(roles.keys() == inventory_roles.keys(), "ALL_SOURCES_MEMBERS_MISMATCH")
        need(roles == inventory_roles, "ALL_SOURCES_ROLE_MISMATCH")
    with open(archive, "rb") as stream:
        need(stat.S_ISREG(os.fstat(stream.fileno()).st_mode), "INVALID_ARCHIVE")
        need(os.fstat(stream.fileno()).st_size <= MAX_ARCHIVE, "ARCHIVE_TOO_LARGE")
        payload = stream.read(MAX_ARCHIVE + 1)
    need(len(payload) <= MAX_ARCHIVE, "ARCHIVE_TOO_LARGE")
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        infos = z.infolist()
        expected = {"manifest.json"} | {"data/" + f["path"] for f in inv["files"]}
        need(len(infos) == len(expected) and {i.filename for i in infos} == expected, "ARCHIVE_MEMBERS_MISMATCH")
        for i in infos:
            mode = stat.S_IFMT(i.external_attr >> 16)
            need(i.orig_filename == i.filename and not i.is_dir() and mode in (0, stat.S_IFREG)
                 and not (i.flag_bits & 1) and i.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED),
                 "INVALID_ARCHIVE_MEMBER")
        supplied = decode(bounded(z, z.getinfo("manifest.json"), MAX_MANIFEST))
        entries = []
        catalog = {}
        supplemental = {}
        conversion_files = {}
        auxiliary_files = {}
        all_files = {}
        requested = {SHIP_PATH} if ship_components else set()
        if group25:
            requested = group.PATHS
        for f in inv["files"]:
            name = "data/" + f["path"]
            info = z.getinfo(name)
            need(info.file_size == f["bytes"], "SOURCE_SIZE_MISMATCH")
            data = bounded(z, info, f["bytes"])
            need(git_blob(data) == f["gitBlob"], "SOURCE_BLOB_MISMATCH")
            entries.append({**f, "archivePath": name, "sha256": sha(data), **stats(data)})
            if all_sources:
                all_files[f["path"]] = data
            if f["path"].startswith(prefix) and f["path"][len(prefix):] in SPEC:
                catalog[f["path"][len(prefix):]] = data
            if f["path"] in requested:
                need(f["role"] == "CANDIDATE_DISABLED",
                     "SHIP_COMPONENTS_ROLE_MISMATCH" if f["path"] == SHIP_PATH else "GROUP_MEMBER_ROLE_MISMATCH")
                supplemental[f["path"]] = data
            if group30 and f["path"] in conversion.PATHS:
                need(f["role"] == "CANDIDATE_DISABLED", "GROUP30_MEMBER_ROLE_MISMATCH")
                conversion_files[f["path"]] = data
            if group35 and f["path"] in auxiliary.PATHS:
                need(f["role"] == "CANDIDATE_DISABLED", "GROUP35_MEMBER_ROLE_MISMATCH")
                auxiliary_files[f["path"]] = data
        calculated = {"format": "WCP-BOOTSTRAP-CANDIDATE-1", "status": "CANDIDATE_DISABLED",
                      "sourceRevision": inv["sourceRevision"], "inventorySha256": sha(raw),
                      "adoptionAllowed": False, "calculationAllowed": False, "files": entries}
        need(canonical(supplied) == canonical(calculated), "MANIFEST_MISMATCH")
    report = {"status": "PREFLIGHT_PASS", "packageStatus": "CANDIDATE_DISABLED",
            "sourceRevision": inv["sourceRevision"], "archiveSha256": sha(payload),
            "inventorySha256": sha(raw), "manifestSha256": sha(canonical(calculated).encode()), "files": len(entries),
            "records": sum(x["records"] for x in entries), "bytes": sum(x["bytes"] for x in entries),
            "adoptionAllowed": False, "calculationAllowed": False, "databaseWritten": False,
            "catalogAudit": audit(catalog) if set(catalog) == set(SPEC) else {"status": "NOT_RUN"}}

    if ship_components or group25:
        need(SHIP_PATH in supplemental, "SHIP_COMPONENTS_MEMBER_MISSING")
        need(report["catalogAudit"]["status"] == "CATALOG_RELATION_PASS", "CATALOG_RELATION_BLOCKED")
        ship = audit_components(supplemental[SHIP_PATH], catalog["工料机.csv"])
        if ship_components:
            report["shipComponentsAudit"] = ship
        if ship["issues"]:
            report["status"] = "PREFLIGHT_BLOCKED"
        if group25:
            result = group.audit(supplemental, catalog, entries, ship)
            report["group25Audit"] = result
            if result["status"] == "GROUP25_RELATION_BLOCKED":
                report["status"] = "PREFLIGHT_BLOCKED"
    if group30 or group35:
        need(report["catalogAudit"]["status"] == "CATALOG_RELATION_PASS", "CATALOG_RELATION_BLOCKED")
    if group30:
        result = conversion.audit(conversion_files, catalog, entries, manifest_sha256=report["manifestSha256"])
        report["group30Audit"] = result
        if result["issues"] or result["status"] not in ("GROUP30_STRUCTURE_AUDITED", "GROUP30_AUDITED_WITH_QUARANTINE"):
            report["status"] = "PREFLIGHT_BLOCKED"
        elif result["status"] == "GROUP30_AUDITED_WITH_QUARANTINE" and report["status"] == "PREFLIGHT_PASS":
            report["status"] = "PREFLIGHT_PASS_WITH_QUARANTINE"
    if group35:
        result = auxiliary.audit(auxiliary_files, catalog, entries)
        report["group35Audit"] = result
        if result["issues"] or result["status"] != "GROUP35_STRUCTURE_AUDITED":
            report["status"] = "PREFLIGHT_BLOCKED"
    if all_sources:
        coverage = {role: {"files": 0, "records": 0} for role in ROLES}
        for entry in entries:
            counts = coverage[entry["role"]]
            counts["files"] += 1
            counts["records"] += entry["records"]
        report["sourceCoverage"] = coverage
        for key, expected, result in (
                ("group40Audit", "GROUP40_STRUCTURE_AUDITED", fee_basis.audit(all_files, catalog, entries)),
                ("group41Audit", "GROUP41_STRUCTURE_AUDITED", fee_rates.audit(all_files, catalog, entries)),
                ("group90Audit", "GROUP90_STRUCTURE_AUDITED", reference.audit_reference(all_files, catalog, entries)),
                ("diagnosticAudit", "DIAGNOSTIC_STRUCTURE_AUDITED", reference.audit_diagnostic(all_files, entries))):
            report[key] = result
            if result["issues"] or result["status"] != expected:
                report["status"] = "PREFLIGHT_BLOCKED"
    return (report, entries, catalog), (all_files if all_sources else supplemental)

def inspect_candidate(archive, raw, *, ship_components=False, group25=False, group30=False, group35=False,
                      all_sources=False):
    inspected, _ = _inspect(archive, raw, ship_components=ship_components, group25=group25,
                            group30=group30, group35=group35, all_sources=all_sources)
    return inspected

def inspect_group25_candidate(archive, raw):
    return _inspect(archive, raw, ship_components=False, group25=True)

def inspect_all_candidate(archive, raw):
    return _inspect(archive, raw, ship_components=False, group25=True, all_sources=True)

def private_inventory():
    need(not os.getenv("CI") and not os.getenv("GITHUB_ACTIONS"), "PRIVATE_LOCAL_ONLY")
    with INVENTORY.open("rb") as stream:
        raw = stream.read(MAX_MANIFEST + 1)
    need(len(raw) <= MAX_MANIFEST and git_blob(raw) == PIN, "INVENTORY_PIN_MISMATCH")
    need(trusted_inventory(raw)["sourceRevision"] == REVISION, "INVENTORY_REVISION_MISMATCH")
    return raw

def preflight(archive, raw, *, ship_components=False, group25=False, group30=False, group35=False,
              all_sources=False):
    return inspect_candidate(archive, raw, ship_components=ship_components, group25=group25,
                             group30=group30, group35=group35, all_sources=all_sources)[0]

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("--ship-components", action="store_true", help="audit ship/machinery composition against the verified resource catalog")
    p.add_argument("--group25", action="store_true", help="audit all calculation-supplement source relationships")
    p.add_argument("--group30", action="store_true", help="audit standard conversion source relationships")
    p.add_argument("--group35", action="store_true", help="audit auxiliary quota source relationships")
    p.add_argument("--all-sources", action="store_true", help="audit all 38 sources, including reference and diagnostic tables")
    a = p.parse_args()
    try:
        report = preflight(a.archive, private_inventory(), ship_components=a.ship_components,
                           group25=a.group25, group30=a.group30, group35=a.group35, all_sources=a.all_sources)
        print(json.dumps(report, sort_keys=True))
        return 0 if report["status"] in ("PREFLIGHT_PASS", "PREFLIGHT_PASS_WITH_QUARANTINE") else 1
    except (OSError, ValueError, TypeError, KeyError, csv.Error, zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError) as e:
        code = str(e) if re.fullmatch(r"[A-Z][A-Z0-9_]*", str(e)) else "PACKAGE_CHECK_FAILED"
        print(json.dumps({"status": "BLOCKED", "code": code, "databaseWritten": False}), file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
