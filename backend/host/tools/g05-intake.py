#!/usr/bin/env python3
"""Offline evidence intake for the first ordinary coastal budget G-05 candidate.

No database mutation, calculation, upload, source release, or acceptance decision.
Default stdout contains fixed stage/reason codes and aggregate counts only.
"""
import argparse
import hashlib
import json
import os
import re
import sqlite3
import stat
import subprocess
import tempfile
from decimal import Decimal
from contextlib import closing, contextmanager
from datetime import datetime
from time import monotonic
from pathlib import Path

RULE = "CN.19Water.Coastal.JJB"
SOURCE_REV = "d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc"
PROJECT_REV = "dda42d6040839970fbf46a1a463bdfd2db36857d"
PROJECT_DIR = "逆向数据/数据解析/projects/db"
# Nonempty project snapshots in the fixed documents tree. Standard and personal databases
# live outside this directory. Other copies of these blobs do not add independent samples.
PROJECT_BLOBS = {
    "5501b6d417652ec2c675ccdad938454c7d824426": 5040128,
    "2129706da3fcf9c09938fc08e05a816010d1ac7d": 164864,
    "1e092281f83b52073daee407bc2e523b397bd5a2": 8357888,
    "042a782ccf0b1549a415a83b5d7cca996cdbdd4e": 373760,
}
SCHEMA = "WCP-G05-INTAKE-1"
ROLES = {"project_snapshot", "standard_source_manifest", "independent_expectation_evidence",
         "approval_record", "input_snapshot", "expected_metrics", "legacy_report"}
RATE_CODES = {"Aqwm", "Lssg", "Dyjye", "Cldy", "Sgfz", "Sgjtc", "Whgctc",
              "Qygl", "Lr", "ShbxZfgjj", "Sj"}
FEE_CODES = RATE_CODES | {"Qtzj", "Qtgf", "Gf", "SqJaf"}
TOTAL_FIELDS = {"effectiveBase", "effectiveMarket", "otherDirect", "management", "profit",
                "regulatory", "preTax", "vat", "specialTax", "equipment", "buildFee", "unitPrice"}
SCOPE_FIELDS = {"professional", "stage", "priceRule", "sectionId", "itemId",
                "quotaId", "feeType", "regionCondition", "distanceCondition", "reportTemplateId"}
VERSION_FIELDS = {"sourceRevision", "quotaVersion", "priceVersion", "rateVersion",
                  "ruleBundleVersion", "roundingPolicyVersion", "referenceEngineVersion", "reportTemplateVersion"}
SHA = re.compile(r"[0-9a-f]{64}\Z")
COMMIT = re.compile(r"[0-9a-f]{40}\Z")
NUMBER = re.compile(r"(?:0|[1-9][0-9]{0,63})(?:\.[0-9]{1,48})?\Z")
MAX_JSON = 4 * 1024 * 1024
MAX_FILE = 512 * 1024 * 1024
MAX_BUNDLE = 1024 * 1024 * 1024

class Blocked(Exception):
    pass

def require(ok, code):
    if not ok:
        raise Blocked(code)

def strict_fields(obj, fields, code):
    require(isinstance(obj, dict) and set(obj) == set(fields), code)

def text(value):
    return isinstance(value, str) and 0 < len(value) <= 256 and value == value.strip() and not any(ord(c) < 32 or 127 <= ord(c) <= 159 for c in value)

def decimal(value):
    require(isinstance(value, str) and NUMBER.fullmatch(value), "INVALID_DECIMAL")
    return Decimal(value)

def digest(value):
    return isinstance(value, str) and SHA.fullmatch(value) is not None

def checked_info(path, limit=MAX_FILE):
    require(not path.is_symlink(), "SYMLINK_NOT_ALLOWED")
    try:
        info = path.stat()
    except OSError:
        raise Blocked("ARTIFACT_MISSING")
    require(stat.S_ISREG(info.st_mode) and 0 < info.st_size <= limit, "ARTIFACT_SIZE_OR_TYPE")
    return info

def checked_path(path, limit=MAX_FILE):
    return checked_info(path, limit).st_size

def file_identity(path):
    info = checked_info(path)
    return info.st_dev, info.st_ino

def stat_identity(info):
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)

@contextmanager
def verified_reader(path, limit):
    """Bind the bytes consumed to one stable regular file, not a path re-open."""
    before = checked_info(path, limit)
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0)
    with os.fdopen(os.open(path, flags), "rb") as fd:
        opened = os.fstat(fd.fileno())
        require(stat.S_ISREG(opened.st_mode) and stat_identity(opened) == stat_identity(before),
                "ARTIFACT_CHANGED_DURING_READ")
        yield fd, before.st_size
        require(stat_identity(os.fstat(fd.fileno())) == stat_identity(before)
                and stat_identity(checked_info(path, limit)) == stat_identity(before),
                "ARTIFACT_CHANGED_DURING_READ")

def hash_file(path):
    h = hashlib.sha256()
    with verified_reader(path, MAX_FILE) as (fd, size):
        consumed = 0
        while True:
            chunk = fd.read(1024 * 1024)
            if not chunk:
                break
            consumed += len(chunk)
            require(consumed <= size, "ARTIFACT_CHANGED_DURING_READ")
            h.update(chunk)
        require(consumed == size, "ARTIFACT_CHANGED_DURING_READ")
    return h.hexdigest()

def duplicate_free(pairs):
    out = {}
    for k, v in pairs:
        require(k not in out, "DUPLICATE_JSON_KEY")
        out[k] = v
    return out

def read_json(path, expected_digest=None, mismatch_code="ARTIFACT_DIGEST_MISMATCH"):
    with verified_reader(path, MAX_JSON) as (fd, size):
        raw = fd.read(MAX_JSON + 1)
        require(len(raw) == size, "ARTIFACT_CHANGED_DURING_READ")
    if expected_digest is not None:
        require(hashlib.sha256(raw).hexdigest() == expected_digest, mismatch_code)
    try:
        return json.loads(raw.decode("utf-8"), object_pairs_hook=duplicate_free,
                          parse_constant=lambda _: (_ for _ in ()).throw(Blocked("INVALID_JSON_CONSTANT")))
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        raise Blocked("INVALID_JSON")

def scope_check(scope):
    strict_fields(scope, SCOPE_FIELDS, "INVALID_SCOPE_FIELDS")
    require(all(text(v) for v in scope.values()), "SCOPE_MISSING")
    require(scope["professional"] == "COASTAL" and scope["stage"] == "BUDGET"
            and scope["priceRule"] == RULE, "NOT_COASTAL_BUDGET")

def version_check(versions):
    strict_fields(versions, VERSION_FIELDS, "INVALID_VERSION_FIELDS")
    require(all(text(v) for v in versions.values()), "VERSION_MISSING")
    require(versions["sourceRevision"] == SOURCE_REV, "SOURCE_REVISION_MISMATCH")

def inventory_repository(repo):
    """Screen only pinned project blobs, from the local object store, one private copy at a time."""
    require(not os.getenv("CI") and not os.getenv("GITHUB_ACTIONS"), "PRIVATE_LOCAL_ONLY")
    env = dict(os.environ, GIT_NO_REPLACE_OBJECTS="1", GIT_NO_LAZY_FETCH="1",
               GIT_ALLOW_PROTOCOL="", GIT_TERMINAL_PROMPT="0", GIT_OPTIONAL_LOCKS="0")

    def git(args, output, code):
        try:
            return subprocess.run(["git", "-C", str(repo), *args], stdout=output, stderr=subprocess.DEVNULL,
                                  stdin=subprocess.DEVNULL, env=env, check=True, timeout=60).stdout
        except (OSError, subprocess.SubprocessError):
            raise Blocked(code) from None

    listing = git(["ls-tree", "-r", "-z", "-l", "--full-tree", PROJECT_REV, "--", PROJECT_DIR],
                  subprocess.PIPE, "PROJECT_TREE_UNAVAILABLE")
    blobs = {}
    empty = 0
    for entry in listing.split(b"\0"):
        if not entry:
            continue
        metadata, name = entry.split(b"\t", 1)
        require(not name.lower().endswith((b".db-wal", b".db-shm", b".db-journal")), "DATABASE_NOT_FROZEN")
        if not name.lower().endswith(b".db"):
            continue
        mode, kind, blob, size = metadata.split()
        require(kind == b"blob" and mode in (b"100644", b"100755"), "INVALID_PROJECT_TREE_ENTRY")
        size = int(size)
        if size == 0:
            empty += 1
            continue
        blobs[blob.decode("ascii")] = size
    require(blobs == PROJECT_BLOBS, "PROJECT_TREE_PIN_MISMATCH")

    snapshots = []
    with tempfile.TemporaryDirectory(prefix="wcp-g05-") as tmp:
        db = Path(tmp) / "snapshot.db"
        for blob, size in sorted(blobs.items()):
            file_sha = None
            try:
                with db.open("xb") as target:
                    git(["cat-file", "blob", blob], target, "PROJECT_BLOB_UNAVAILABLE")
                h = hashlib.sha1(f"blob {size}\0".encode("ascii"))
                content = hashlib.sha256()
                with verified_reader(db, size) as (fd, length):
                    require(length == size, "PROJECT_BLOB_MISMATCH")
                    for chunk in iter(lambda: fd.read(1024 * 1024), b""):
                        h.update(chunk)
                        content.update(chunk)
                require(h.hexdigest() == blob, "PROJECT_BLOB_MISMATCH")
                file_sha = content.hexdigest()
                result = inventory(db)
                require(result["fileSha256"] == file_sha, "DATABASE_CHANGED_DURING_READ")
                if result["rowsMeetingAllInventoryChecks"] is None:
                    result.update(status="BLOCKED", code="PROJECT_INVENTORY_SCHEMA_INCOMPLETE")
            except Blocked as exc:
                result = {"status": "BLOCKED", "code": str(exc), "fileSha256": file_sha,
                          "rowsMeetingAllInventoryChecks": None}
            finally:
                db.unlink(missing_ok=True)
            snapshots.append({"gitBlob": blob, **result})
    counts = [row["rowsMeetingAllInventoryChecks"] for row in snapshots
              if row.get("rowsMeetingAllInventoryChecks") is not None]
    unknown = len(blobs) - len(counts)
    return {"status": "PROJECT_INVENTORY_INCOMPLETE" if unknown else "PROJECT_INVENTORY_COMPLETE",
            "g05Status": "BLOCKED", "sourceRevision": PROJECT_REV, "emptyDatabaseEntries": empty,
            "expectedDistinctSnapshots": len(blobs),
            "inspectedSnapshots": sum(row["status"] == "INVENTORY_ONLY" for row in snapshots),
            "snapshotsWithMatchingRows": sum(n > 0 for n in counts),
            "snapshotsWithoutMatchingRows": counts.count(0), "unassessableSnapshots": unknown,
            "rowsMeetingAllInventoryChecks": sum(counts), "snapshots": snapshots}


def inventory(db):
    checked_path(db)
    require(not any(Path(str(db) + suffix).exists() for suffix in ("-wal", "-shm", "-journal")), "DATABASE_NOT_FROZEN")
    # Explicit offline snapshot only. immutable=1 is safe here because we refuse
    # journals and the operator must provide a frozen authorized copy.
    before = hash_file(db)
    uri = db.resolve().as_uri() + "?mode=ro&immutable=1"
    try:
        with closing(sqlite3.connect(uri, uri=True)) as con:
            deadline = monotonic() + 30
            con.set_progress_handler(lambda: 1 if monotonic() > deadline else 0, 10000)
            con.execute("PRAGMA query_only=ON")
            con.execute("PRAGMA trusted_schema=OFF")
            required = {
                "PJ_ProjectSection": {"Identifier", "PriceRule", "CostType", "ProjectModel", "IsTwoAndThree",
                                      "PriceFileCode", "RateFileCode", "RegionType", "ConstDistance"},
                "PJ_TermRationFee": {"ProjectSection", "ItemID", "ItemCode", "RationFileCode", "IsDeleted"},
                "PJ_GLJFee": {"ProjectSection", "ItemID"},
                "PJ_CN19WaterCoastalJJBFeeDetail": {"ProjectSection", "ItemID"},
                "PJ_RateFile": {"Identifier", "FeeRateCode"},
                "PJ_SetRate": {"RateFileCode", "ProjectType", "FeeCode"},
                "PJ_SetDefWhere": {"RateFileCode", "RateItemCode", "FeeWhereEN", "FeeWhereVal"},
            }
            present = dict(con.execute("SELECT name,type FROM sqlite_schema WHERE type IN ('table','view')"))
            missing = 0
            for table, cols in required.items():
                if present.get(table) != "table":
                    missing += 1
                    continue
                actual = {row[1] for row in con.execute('PRAGMA table_info("' + table + '")')}
                if not cols.issubset(actual):
                    missing += 1
            # Even if some downstream tables are absent, count the actual
            # professional/stage rows when the section identity is available.
            section_cols = required["PJ_ProjectSection"]
            require(present.get("PJ_ProjectSection") == "table" and section_cols.issubset(
                {row[1] for row in con.execute('PRAGMA table_info("PJ_ProjectSection")')}), "SECTION_SCHEMA_MISSING")
            section_count = con.execute("""
                SELECT COUNT(*) FROM PJ_ProjectSection
                WHERE PriceRule=? AND CAST(CostType AS TEXT)='1' AND CAST(ProjectModel AS TEXT)='2'
                AND CAST(IsTwoAndThree AS TEXT)='0'
            """, (RULE,)).fetchone()[0]
            counts = {"coastalBudgetSections": section_count, "missingRequiredTablesOrColumns": missing,
                      "storedItemRows": None, "rowsWithResourceAndUniqueFeeDetail": None,
                      "rowsWithContextAndRateFile": None, "rowsMeetingAllInventoryChecks": None}
            if not missing:
                (counts["storedItemRows"], counts["rowsWithResourceAndUniqueFeeDetail"],
                 counts["rowsWithContextAndRateFile"], counts["rowsMeetingAllInventoryChecks"]) = con.execute("""
                    WITH sections AS (
                      SELECT Identifier,PriceFileCode,RateFileCode,RegionType,ConstDistance
                      FROM PJ_ProjectSection
                      WHERE PriceRule=? AND CAST(CostType AS TEXT)='1' AND CAST(ProjectModel AS TEXT)='2'
                        AND CAST(IsTwoAndThree AS TEXT)='0'
                    ), items AS (
                      SELECT i.ProjectSection,i.ItemID,s.PriceFileCode,s.RateFileCode,s.RegionType,s.ConstDistance
                      FROM PJ_TermRationFee i JOIN sections s ON s.Identifier=i.ProjectSection
                      WHERE CAST(i.IsDeleted AS TEXT)='0' AND TRIM(COALESCE(i.ItemCode,''))<>''
                        AND TRIM(COALESCE(i.RationFileCode,''))<>''
                    ), resource_items AS (
                      SELECT DISTINCT ProjectSection,ItemID FROM PJ_GLJFee
                      WHERE ProjectSection IN (SELECT Identifier FROM sections)
                    ), unique_fee_items AS (
                      SELECT ProjectSection,ItemID FROM PJ_CN19WaterCoastalJJBFeeDetail
                      WHERE ProjectSection IN (SELECT Identifier FROM sections)
                      GROUP BY ProjectSection,ItemID HAVING COUNT(*)=1
                    ), checks AS (
                      SELECT i.ItemID, r.ItemID IS NOT NULL AND f.ItemID IS NOT NULL AS has_links,
                             TRIM(COALESCE(i.PriceFileCode,''))<>'' AND TRIM(COALESCE(i.RateFileCode,''))<>''
                             AND TRIM(COALESCE(i.RegionType,''))<>'' AND TRIM(COALESCE(i.ConstDistance,''))<>''
                             AND EXISTS(SELECT 1 FROM PJ_RateFile rate WHERE rate.Identifier=i.RateFileCode) AS has_context
                      FROM items i
                      LEFT JOIN resource_items r ON r.ProjectSection=i.ProjectSection AND r.ItemID=i.ItemID
                      LEFT JOIN unique_fee_items f ON f.ProjectSection=i.ProjectSection AND f.ItemID=i.ItemID
                    )
                    SELECT COUNT(*),COUNT(CASE WHEN has_links THEN 1 END),COUNT(CASE WHEN has_context THEN 1 END),
                           COUNT(CASE WHEN has_links AND has_context
                                      AND TRIM(ItemID,CHAR(9,10,11,12,13,32))<>'' THEN 1 END)
                    FROM checks
                """, (RULE,)).fetchone()
    except sqlite3.Error:
        raise Blocked("LEGACY_DATABASE_READ_FAILED")
    require(not any(Path(str(db) + suffix).exists() for suffix in ("-wal", "-shm", "-journal")), "DATABASE_NOT_FROZEN")
    require(before == hash_file(db), "DATABASE_CHANGED_DURING_READ")
    return {"status": "INVENTORY_ONLY", "fileSha256": before, **counts}

def metric_map(document, expected, required):
    require(isinstance(document, list) and 0 < len(document) <= 2000, "METRIC_LIMIT")
    result = {}
    fields = {"kind", "objectId", "field", "value", "unit", "comparison", "precision", "rounding", "sourceLocation"} if expected else {
        "kind", "objectId", "field", "value", "unit", "comparison", "precision", "rounding"}
    for row in document:
        strict_fields(row, fields, "METRIC_FIELDS")
        for key in ("kind", "objectId", "field", "unit", "comparison", "rounding"):
            require(text(row[key]), "METRIC_IDENTITY_MISSING")
        require(type(row["precision"]) is int and 0 <= row["precision"] <= 48, "METRIC_PRECISION")
        require(row["comparison"] in ("EXACT_DECIMAL", "DISPLAY_TEXT"), "METRIC_COMPARISON")
        decimal(row["value"])
        if row["comparison"] == "DISPLAY_TEXT":
            scale = len(row["value"].partition(".")[2])
            require(scale == row["precision"], "METRIC_DISPLAY_SCALE")
        if expected:
            require(text(row["sourceLocation"]), "METRIC_EXPECTATION_SOURCE_MISSING")
        key = (row["kind"], row["objectId"], row["field"])
        require(key not in result, "DUPLICATE_METRIC")
        result[key] = row
    require(required.issubset(result), "REQUIRED_METRIC_MISSING")
    for key in required:
        if key[0] != "report":
            require(result[key]["comparison"] == "EXACT_DECIMAL", "REQUIRED_RAW_METRIC_IS_DISPLAY_ONLY")
    return result

def input_requirements(doc, manifest):
    strict_fields(doc, {"scope", "versions", "quantity", "unit", "basis", "resources", "excludedRows",
                        "rates", "amountScale", "rateCoefficient", "otherRegulatoryAmount",
                        "specialTaxAmount", "equipmentAmount", "adjustmentSelections"}, "INPUT_FIELDS")
    require(doc["scope"] == manifest["scope"] and doc["versions"] == manifest["versions"], "INPUT_SCOPE_VERSION_MISMATCH")
    require(decimal(doc["quantity"]) > 0 and decimal(doc["basis"]) > 0 and text(doc["unit"]), "INVALID_QUANTITY_OR_BASIS")
    require(type(doc["amountScale"]) is int and 0 <= doc["amountScale"] <= 8, "INVALID_AMOUNT_SCALE")
    require(decimal(doc["rateCoefficient"]) == 1 and decimal(doc["specialTaxAmount"]) == 0
            and decimal(doc["equipmentAmount"]) == 0 and doc["adjustmentSelections"] == [], "OUTSIDE_FIRST_ORDINARY_SCOPE")
    decimal(doc["otherRegulatoryAmount"])
    require(isinstance(doc["resources"], list) and 1 <= len(doc["resources"]) <= 300, "RESOURCE_LIMIT")
    identities = set()
    required = set()
    for row in doc["resources"]:
        strict_fields(row, {"id", "sourceRef", "role", "consumption", "basePrice", "marketPrice"}, "RESOURCE_FIELDS")
        require(text(row["id"]) and text(row["sourceRef"]) and row["id"] not in identities, "RESOURCE_IDENTITY")
        require(row["role"] in ("LABOR", "MATERIAL", "MACHINE"), "UNSUPPORTED_RESOURCE_ROLE")
        identities.add(row["id"])
        for field in ("consumption", "basePrice", "marketPrice"):
            decimal(row[field])
        for field in ("amountQuantity", "baseAmount", "marketAmount"):
            required.add(("resource", row["id"], field))
    require(isinstance(doc["excludedRows"], list) and len(doc["excludedRows"]) <= 300, "EXCLUDED_RESOURCE_LIMIT")
    for row in doc["excludedRows"]:
        strict_fields(row, {"id", "sourceRef", "reason"}, "EXCLUDED_RESOURCE_FIELDS")
        require(text(row["id"]) and text(row["sourceRef"]) and row["id"] not in identities
                and row["reason"] == "BASE_PRICE_PSEUDO_ROW", "UNSUPPORTED_EXCLUDED_RESOURCE")
        identities.add(row["id"])
    require(isinstance(doc["rates"], list) and len(doc["rates"]) == len(RATE_CODES), "RATE_SCOPE_INCOMPLETE")
    rates = set()
    for row in doc["rates"]:
        strict_fields(row, {"feeCode", "state", "percentage", "sourceRef", "conditionEvidenceRef"}, "RATE_FIELDS")
        code = row["feeCode"]
        require(isinstance(code, str) and code in RATE_CODES and code not in rates, "RATE_CODE_OR_DUPLICATE")
        require(text(row["sourceRef"]) and text(row["conditionEvidenceRef"]), "RATE_SOURCE_OR_CONDITION_MISSING")
        rates.add(code)
        require(row["state"] in ("APPLIED", "NOT_COUNTED"), "RATE_STATE_MISSING")
        if row["state"] == "APPLIED":
            decimal(row["percentage"])
            required.add(("fee", code, "percentage"))
        else:
            require(row["percentage"] is None, "NOT_COUNTED_RATE_NOT_NULL")
        required.add(("fee", code, "basis"))
    require(rates == RATE_CODES, "RATE_SCOPE_INCOMPLETE")
    # This G-05 slice needs both dimensions to be evidenced in a real applicable case.
    require(any(x["feeCode"] == "Dyjye" and x["state"] == "APPLIED" for x in doc["rates"])
            and any(x["feeCode"] in ("Qygl", "Sgjtc") and x["state"] == "APPLIED" for x in doc["rates"]),
            "REGION_AND_DISTANCE_FEE_EVIDENCE_MISSING")
    required.update(("fee", code, "amount") for code in FEE_CODES)
    required.update(("total", doc["scope"]["itemId"], field) for field in TOTAL_FIELDS)
    # At least a fixed report mapping of the central output; other report fields
    # can be provided and must also match in comparison.
    required.add(("report", doc["scope"]["reportTemplateId"], "buildFee"))
    return required

def intake(directory):
    require(directory.is_dir() and not directory.is_symlink(), "AUTHORIZED_BUNDLE_DIRECTORY_REQUIRED")
    manifest = read_json(directory / "manifest.json")
    strict_fields(manifest, {"schemaVersion", "sampleId", "sampleKind", "scope", "versions", "source", "files"}, "MANIFEST_FIELDS")
    require(manifest["schemaVersion"] == SCHEMA and text(manifest["sampleId"])
            and manifest["sampleId"].startswith("G-05-") and manifest["sampleKind"] == "e2e_golden", "G05_DECLARATION_REQUIRED")
    scope_check(manifest["scope"])
    version_check(manifest["versions"])
    source = manifest["source"]
    strict_fields(source, {"authorizationRef", "approvalRef", "independentExpectationRef", "capturedAt", "referenceKind"}, "SOURCE_FIELDS")
    require(all(text(v) for v in source.values()) and source["referenceKind"] in ("LEGACY_RERUN", "INDEPENDENT_NORMATIVE_REVIEW"),
            "SOURCE_AUTHORIZATION_OR_INDEPENDENT_EVIDENCE_MISSING")
    require(re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})", source["capturedAt"]), "CAPTURE_TIME_FORMAT")
    try:
        datetime.fromisoformat(source["capturedAt"].replace("Z", "+00:00"))
    except ValueError:
        raise Blocked("CAPTURE_TIME_FORMAT")
    strict_fields(manifest["files"], ROLES, "ARTIFACT_ROLES")
    files, sizes, seen = {}, 0, set()
    source_identities = {file_identity(directory / "manifest.json")}
    for role, ref in manifest["files"].items():
        strict_fields(ref, {"name", "sha256"}, "ARTIFACT_REF_FIELDS")
        name = ref["name"]
        require(isinstance(name, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,119}", name)
                and name not in seen and name != "manifest.json" and digest(ref["sha256"]), "ARTIFACT_REF_INVALID")
        seen.add(name)
        path = directory / name
        identity = file_identity(path)
        require(identity not in source_identities, "SOURCE_ARTIFACTS_NOT_DISTINCT")
        source_identities.add(identity)
        sizes += checked_path(path)
        require(sizes <= MAX_BUNDLE, "BUNDLE_SIZE_LIMIT")
        require(hash_file(path) == ref["sha256"], "ARTIFACT_DIGEST_MISMATCH")
        files[role] = path
    inputs = read_json(files["input_snapshot"], manifest["files"]["input_snapshot"]["sha256"])
    required = input_requirements(inputs, manifest)
    expected = read_json(files["expected_metrics"], manifest["files"]["expected_metrics"]["sha256"])
    strict_fields(expected, {"scope", "versions", "inputSha256", "metrics"}, "EXPECTATION_FIELDS")
    require(expected["scope"] == manifest["scope"] and expected["versions"] == manifest["versions"]
            and expected["inputSha256"] == manifest["files"]["input_snapshot"]["sha256"], "EXPECTATION_SCOPE_VERSION_OR_INPUT_MISMATCH")
    metrics = metric_map(expected["metrics"], True, required)
    return manifest, metrics, required

def compare(directory, observed_path, candidate, report_path, reopened_path):
    require(isinstance(candidate, str) and COMMIT.fullmatch(candidate), "CANDIDATE_SHA_REQUIRED")
    manifest, expected, required = intake(directory)
    source_paths = [directory / "manifest.json"] + [directory / ref["name"] for ref in manifest["files"].values()]
    source_identities = {file_identity(path) for path in source_paths}
    require(len(source_identities) == len(source_paths), "SOURCE_ARTIFACTS_NOT_DISTINCT")
    # Distinct path strings are insufficient: hard links also share the same
    # physical artifact. Never accept any frozen expectation/source file as a
    # candidate observation, generated report or independent reopen.
    output_paths = [observed_path, report_path, reopened_path]
    output_identities = {file_identity(path) for path in output_paths}
    require(len(output_identities) == len(output_paths), "OBSERVED_ARTIFACTS_NOT_DISTINCT")
    require(not (source_identities & output_identities), "OBSERVATION_REUSES_SOURCE_ARTIFACT")
    observed = read_json(observed_path)
    strict_fields(observed, {"scope", "versions", "inputSha256", "candidateSha", "runId",
                             "reportSha256", "reopenedRunId", "reopenedSha256", "metrics"}, "OBSERVATION_FIELDS")
    require(observed["candidateSha"] == candidate and observed["scope"] == manifest["scope"]
            and observed["versions"] == manifest["versions"] and
            observed["inputSha256"] == manifest["files"]["input_snapshot"]["sha256"], "OBSERVATION_BINDING_MISMATCH")
    require(text(observed["runId"]) and observed["reopenedRunId"] == observed["runId"]
            and digest(observed["reportSha256"]) and digest(observed["reopenedSha256"]), "OBSERVATION_RUN_OR_REPORT_IDENTITY_MISSING")
    # Hash actual local output bytes, not just the claimed digests in JSON.
    require(hash_file(report_path) == observed["reportSha256"], "OBSERVED_REPORT_DIGEST_MISMATCH")
    reopened = read_json(reopened_path, observed["reopenedSha256"], "REOPENED_DIGEST_MISMATCH")
    strict_fields(reopened, {"scope", "versions", "inputSha256", "candidateSha", "runId", "metrics"}, "REOPENED_FIELDS")
    require(all(reopened[k] == observed[k] for k in ("scope", "versions", "inputSha256", "candidateSha", "runId")),
            "REOPENED_BINDING_MISMATCH")
    actual = metric_map(observed["metrics"], False, required)
    require(set(actual) == set(expected), "METRIC_SCOPE_MISMATCH")
    saved = {k: v for k, v in actual.items() if k[0] != "report"}
    readback = metric_map(reopened["metrics"], False, set(saved))
    require(set(readback) == set(saved), "REOPENED_METRIC_SCOPE_MISMATCH")
    reopened_differences = sum(
        any(row[f] != readback[k][f] for f in ("unit", "comparison", "precision", "rounding"))
        or (Decimal(row["value"]) != Decimal(readback[k]["value"]) if row["comparison"] == "EXACT_DECIMAL"
            else row["value"] != readback[k]["value"])
        for k, row in saved.items()
    )
    exact, display, differing, metadata = 0, 0, 0, 0
    for key, e in expected.items():
        a = actual[key]
        if any(e[f] != a[f] for f in ("unit", "comparison", "precision", "rounding")):
            metadata += 1
            continue
        if e["comparison"] == "EXACT_DECIMAL":
            if Decimal(e["value"]) == Decimal(a["value"]):
                exact += 1
            else:
                differing += 1
        elif e["value"] == a["value"]:
            display += 1
        else:
            differing += 1
    return {"status": "MECHANICAL_MATCH_ONLY" if not differing and not metadata and not reopened_differences else "DIFFERENCE",
            "metricCount": len(expected), "exactMatches": exact, "displayMatches": display,
            "valueDifferences": differing, "metadataDifferences": metadata,
            "reopenedMetricCount": len(saved), "reopenedDifferences": reopened_differences}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    scan = commands.add_parser("inventory")
    scan.add_argument("database", type=Path)
    repository = commands.add_parser("inventory-repository", help="screen the pinned offline legacy project snapshots")
    repository.add_argument("--authorized-local-use", type=Path, metavar="WCP_DOCS", required=True)
    check = commands.add_parser("check")
    check.add_argument("directory", type=Path)
    cmp = commands.add_parser("compare")
    cmp.add_argument("directory", type=Path)
    cmp.add_argument("observed", type=Path)
    cmp.add_argument("--candidate", required=True)
    cmp.add_argument("--report", type=Path, required=True)
    cmp.add_argument("--reopened", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.command == "inventory":
            result = inventory(args.database)
        elif args.command == "inventory-repository":
            result = inventory_repository(args.authorized_local_use)
        elif args.command == "check":
            _, metrics, required = intake(args.directory)
            result = {"status": "MECHANICALLY_COMPLETE_ONLY", "metricCount": len(metrics), "requiredMetricCount": len(required)}
        else:
            result = compare(args.directory, args.observed, args.candidate, args.report, args.reopened)
        result.update({"industryAcceptance": False, "calculationAllowed": False, "issueAllowed": False})
        print(json.dumps(result, ensure_ascii=False, sort_keys=True))
        return 1 if result["status"] in ("DIFFERENCE", "PROJECT_INVENTORY_INCOMPLETE") else 0
    except Blocked as e:
        code = str(e)
        print(json.dumps({"status": "BLOCKED", "code": code, "industryAcceptance": False, "calculationAllowed": False, "issueAllowed": False}))
        return 1
    except (OSError, ValueError, TypeError, KeyError, RecursionError):
        print(json.dumps({"status": "BLOCKED", "code": "INPUT_OR_IO_INVALID", "industryAcceptance": False, "calculationAllowed": False, "issueAllowed": False}))
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
