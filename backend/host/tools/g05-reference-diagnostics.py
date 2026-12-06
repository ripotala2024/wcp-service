#!/usr/bin/env python3
"""Partial G-05 reference diagnostics, NOT a golden observation or acceptance.

Uses independently supplied G-05 expectations and a separately pinned reviewed
identity crosswalk, and reads actual retained reference responses. Never
computes missing totals, copies expected metrics into observations, emits an
official report, or changes the original G-05 compare contract.
"""
import argparse
import base64
import hashlib
import importlib.util
import json
import os
import re
import stat
import subprocess
import tempfile
from pathlib import Path

_spec = importlib.util.spec_from_file_location("g05_intake", Path(__file__).with_name("g05-intake.py"))
g = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(g)
ROOT = Path(__file__).resolve().parents[3]
SCHEMA = "WCP-G05-REFERENCE-CROSSWALK-1"
MAX_EVIDENCE = 16 * 1024 * 1024
MAX_RESPONSE = 524288
TOTAL_MAP = {
    "effectiveBase": "effectiveBase", "effectiveMarket": "effectiveMarket",
    "otherDirect": "otherDirect", "management": "management", "profit": "profit",
    "regulatory": "regulatory", "preTax": "preTax", "vat": "vat", "buildFee": "total",
}
RAW_FIELDS = {"amountQuantity", "baseAmount", "marketAmount"}
REF = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}\Z")

def need(ok, code):
    g.require(ok, code)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def parse(raw):
    try:
        return json.loads(raw.decode("utf-8"), object_pairs_hook=g.duplicate_free,
                          parse_constant=lambda _: (_ for _ in ()).throw(g.Blocked("INVALID_JSON_CONSTANT")))
    except (ValueError, UnicodeError, RecursionError):
        raise g.Blocked("INVALID_REFERENCE_JSON")

def read_bound(path, expected, limit):
    need(g.digest(expected), "INDEPENDENT_DIGEST_REQUIRED")
    with g.verified_reader(path, limit) as (fd, size):
        raw = fd.read(limit + 1)
        need(len(raw) == size, "REFERENCE_EVIDENCE_SIZE_CHANGED")
    need(sha(raw) == expected, "REFERENCE_EVIDENCE_DIGEST")
    return raw

def artifact_json(a, limit):
    g.strict_fields(a, {"sha256", "byteLength", "base64"}, "REFERENCE_ARTIFACT_FIELDS")
    need(g.digest(a["sha256"]) and type(a["byteLength"]) is int and 0 < a["byteLength"] <= limit
         and isinstance(a["base64"], str) and len(a["base64"]) == 4 * ((a["byteLength"] + 2) // 3),
         "REFERENCE_ARTIFACT_LIMIT")
    try:
        raw = base64.b64decode(a["base64"], validate=True)
    except (ValueError, TypeError):
        raise g.Blocked("REFERENCE_ARTIFACT_ENCODING")
    need(len(raw) == a["byteLength"] and base64.b64encode(raw).decode("ascii") == a["base64"]
         and sha(raw) == a["sha256"], "REFERENCE_ARTIFACT_DIGEST")
    return parse(raw)

def index(rows, field, code):
    need(isinstance(rows, list), code)
    result = {}
    for row in rows:
        need(isinstance(row, dict) and g.text(row.get(field)) and row[field] not in result, code)
        result[row[field]] = row
    return result

def same_decimal(a, b, code):
    need(g.decimal(a) == g.decimal(b), code)

def flags(v):
    return isinstance(v, dict) and all(v.get(k) is False for k in ("adoptionAllowed", "calculationAllowed", "issueAllowed"))

def crosswalk_shape(crosswalk, manifest, evidence_sha, candidate):
    g.strict_fields(crosswalk, {"schemaVersion", "inputSha256", "evidenceSha256", "candidateSha",
                               "scopeReviewRef", "mappingReviewRef", "moneyUnit", "resources", "excludedRows", "rates"},
                    "REFERENCE_CROSSWALK_FIELDS")
    need(crosswalk["schemaVersion"] == SCHEMA and crosswalk["inputSha256"] == manifest["files"]["input_snapshot"]["sha256"]
         and crosswalk["evidenceSha256"] == evidence_sha and crosswalk["candidateSha"] == candidate
         and isinstance(crosswalk["scopeReviewRef"], str) and REF.fullmatch(crosswalk["scopeReviewRef"])
         and isinstance(crosswalk["mappingReviewRef"], str) and REF.fullmatch(crosswalk["mappingReviewRef"])
         and crosswalk["moneyUnit"] == "元", "REFERENCE_CROSSWALK_IDENTITY")

def validate_inputs(inputs, manifest, crosswalk, authorized, archived, frozen):
    # The scope is deliberately narrow: existing fixed ordinary reference
    # quota, not a generic project importer or industry rule approval.
    p = archived["preview"]
    q = p["source"]["quota"]
    d = p["direct"]
    fee = p["fee"]
    rates = index(authorized["scenario"]["rates"], "feeCode", "REFERENCE_AUTHORIZED_RATE_SCOPE")
    steps = index(fee["steps"], "feeCode", "REFERENCE_FEE_SCOPE")
    need(all(flags(x) for x in (archived, p, p["source"], d, fee, archived["trace"])), "REFERENCE_FLAGS")
    need(archived["rateOrigin"] == "FIXED_SOURCE_SELECTION_ONLY" and archived["replayed"] is False
         and q["id"] == inputs["scope"]["quotaId"] == "10248"
         and q["sourceRevision"] == inputs["versions"]["sourceRevision"] == authorized["sourceRevision"]
         and authorized["authorizationRef"] == manifest["source"]["authorizationRef"]
         and crosswalk["scopeReviewRef"] == authorized["scopeReviewRef"]
         and q["payloadSha256"] == authorized["expectedQuotaPayloadSha256"]
         and archived["sourceEvidence"]["sourcePayloadSha256"] == authorized["expectedRatePayloadSha256"],
         "REFERENCE_SCOPE_OR_SOURCE_MISMATCH")
    # Version compatibility beyond the source revision remains explicitly
    # reviewed; this diagnostic never endorses G05 industry version labels.
    scenario = frozen["request"]["scenario"]
    need(inputs["unit"] == q["unit"] == d["unit"] and inputs["amountScale"] == scenario["amountScale"]
         and inputs["adjustmentSelections"] == [], "REFERENCE_INPUT_SCOPE_MISMATCH")
    for field in ("quantity", "rateCoefficient", "otherRegulatoryAmount", "specialTaxAmount", "equipmentAmount"):
        same_decimal(inputs[field], scenario[field], "REFERENCE_SCENARIO_DECIMAL_MISMATCH")
    same_decimal(inputs["basis"], q["basis"], "REFERENCE_BASIS_MISMATCH")
    same_decimal(inputs["basis"], d["basis"], "REFERENCE_BASIS_MISMATCH")
    same_decimal(inputs["quantity"], d["quantity"], "REFERENCE_QUANTITY_MISMATCH")
    resources = index(inputs["resources"], "id", "REFERENCE_RESOURCE_SCOPE")
    mapping = index(crosswalk["resources"], "id", "REFERENCE_RESOURCE_MAPPING")
    host_rows = {r["consumptionSource"]["sourceId"]: r for r in q["resources"]}
    host_lines = index(d["lines"], "sourceId", "REFERENCE_HOST_RESOURCE_SCOPE")
    need(set(resources) == set(mapping) and len(resources) == len(host_rows) == len(host_lines)
         and len({m.get("hostSourceId") for m in mapping.values()}) == len(resources)
         and set(m.get("hostSourceId") for m in mapping.values()) == set(host_rows) == set(host_lines),
         "REFERENCE_RESOURCE_MAPPING_SCOPE")
    for rid, row in resources.items():
        m = mapping[rid]
        g.strict_fields(m, {"id", "sourceRef", "hostSourceId", "hostConsumptionSource", "hostResourceSource"}, "REFERENCE_RESOURCE_MAPPING_FIELDS")
        hr, line = host_rows[m["hostSourceId"]], host_lines[m["hostSourceId"]]
        need(m["sourceRef"] == row["sourceRef"] and m["hostConsumptionSource"] == hr["consumptionSource"]
             and m["hostResourceSource"] == hr["resourceSource"] and row["role"] == line["kind"]
             and g.text(hr["unit"]), "REFERENCE_RESOURCE_IDENTITY_MISMATCH")
        same_decimal(row["consumption"], hr["consumptionPerBasis"], "REFERENCE_RESOURCE_CONSUMPTION_MISMATCH")
        same_decimal(row["consumption"], line["consumptionPerBasis"], "REFERENCE_RESOURCE_CONSUMPTION_MISMATCH")
        same_decimal(row["basePrice"], hr["basePrice"], "REFERENCE_RESOURCE_BASE_PRICE_MISMATCH")
        same_decimal(row["basePrice"], line["basePrice"], "REFERENCE_RESOURCE_BASE_PRICE_MISMATCH")
        same_decimal(row["marketPrice"], line["marketPrice"], "REFERENCE_RESOURCE_MARKET_PRICE_MISMATCH")
    excluded = index(inputs["excludedRows"], "id", "REFERENCE_EXCLUDED_SCOPE")
    excluded_mapping = index(crosswalk["excludedRows"], "id", "REFERENCE_EXCLUDED_MAPPING")
    host_excluded = {r["consumptionSource"]["sourceId"]: r for r in q["excludedRows"]}
    need(set(excluded) == set(excluded_mapping) and len(excluded) == len(host_excluded)
         and len({m.get("hostSourceId") for m in excluded_mapping.values()}) == len(excluded)
         and {m.get("hostSourceId") for m in excluded_mapping.values()} == set(host_excluded),
         "REFERENCE_EXCLUDED_MAPPING_SCOPE")
    for rid, row in excluded.items():
        m = excluded_mapping[rid]
        g.strict_fields(m, {"id", "sourceRef", "hostSourceId", "hostConsumptionSource", "hostResourceSource"}, "REFERENCE_EXCLUDED_MAPPING_FIELDS")
        hr = host_excluded[m["hostSourceId"]]
        need(m["sourceRef"] == row["sourceRef"] and m["hostConsumptionSource"] == hr["consumptionSource"]
             and m["hostResourceSource"] == hr["resourceSource"] and hr["reason"] == row["reason"] == "BASE_PRICE_PSEUDO_ROW"
             and m["hostSourceId"] not in host_lines, "REFERENCE_EXCLUDED_IDENTITY_MISMATCH")
    input_rates = index(inputs["rates"], "feeCode", "REFERENCE_RATE_INPUT_SCOPE")
    rate_mapping = index(crosswalk["rates"], "feeCode", "REFERENCE_RATE_MAPPING")
    evidence = index(archived["sourceEvidence"]["rates"], "slotId", "REFERENCE_RATE_EVIDENCE_SCOPE")
    need(set(input_rates) == set(rate_mapping) == set(rates) == g.RATE_CODES
         and set(evidence) == {"rate_" + code for code, row in input_rates.items() if row["state"] == "APPLIED"},
         "REFERENCE_RATE_MAPPING_SCOPE")
    for code, row in input_rates.items():
        m, ar, s = rate_mapping[code], rates[code], steps[code]
        g.strict_fields(m, {"feeCode", "sourceRef", "conditionEvidenceRef", "hostSourceId", "reviewRef"}, "REFERENCE_RATE_MAPPING_FIELDS")
        need(m["sourceRef"] == row["sourceRef"] and m["conditionEvidenceRef"] == row["conditionEvidenceRef"]
             and m["reviewRef"] == ar["reviewRef"] and row["state"] == ar["state"] == s["rateState"],
             "REFERENCE_RATE_STATE_OR_REVIEW_MISMATCH")
        if row["state"] == "APPLIED":
            e = evidence["rate_" + code]
            need(m["hostSourceId"] == ar["sourceId"] == e["selected"]["sourceId"] and e["reviewRef"] == m["reviewRef"]
                 and e["requested"]["feeCode"] == code, "REFERENCE_RATE_IDENTITY_MISMATCH")
            same_decimal(row["percentage"], e["selected"]["percentage"], "REFERENCE_RATE_PERCENTAGE_MISMATCH")
            same_decimal(row["percentage"], s["percentage"], "REFERENCE_RATE_PERCENTAGE_MISMATCH")
        else:
            need(m["hostSourceId"] is None and row["percentage"] is None and s["percentage"] is None,
                 "REFERENCE_NOT_COUNTED_HAS_RATE")
    return mapping, host_rows, host_lines, steps

def actual_metrics(inputs, crosswalk, archived, validated):
    """Projection of returned values only. No arithmetic or expectation access."""
    mapping, host_rows, host_lines, steps = validated
    money = crosswalk["moneyUnit"]
    out = {}
    def add(kind, identity, field, value, unit, metadata):
        g.decimal(value)
        out[kind, identity, field] = {"value": value, "unit": unit, "observedMetadata": metadata}
    for rid, m in mapping.items():
        h = m["hostSourceId"]
        line = host_lines[h]
        for field in RAW_FIELDS:
            add("resource", rid, field, line[field], host_rows[h]["unit"] if field == "amountQuantity" else money,
                {"arithmetic": "EXACT_DECIMAL_REFERENCE", "displayScale": None})
    for code in g.FEE_CODES:
        step = steps[code]
        add("fee", code, "amount", step["amount"], money, {"rounding": step["rounding"], "amountScale": step["amountScale"]})
        if code in g.RATE_CODES:
            add("fee", code, "basis", step["base"], money, {"arithmetic": "EXACT_DECIMAL_REFERENCE", "displayScale": None})
            if step["rateState"] == "APPLIED":
                add("fee", code, "percentage", step["percentage"], "%", {"arithmetic": "ORIGINAL_SOURCE_PERCENTAGE"})
    fee = archived["preview"]["fee"]
    for field, key in TOTAL_MAP.items():
        metadata = {"arithmetic": "EXACT_DECIMAL_REFERENCE"} if field in ("effectiveBase", "effectiveMarket") else {
            "rounding": "HALF_UP_REFERENCE", "amountScale": inputs["amountScale"]}
        add("total", inputs["scope"]["itemId"], field, fee[key], money, metadata)
    return out

def diagnose(manifest, inputs, expected, crosswalk, evidence_sha, candidate, authorized, archived, frozen):
    crosswalk_shape(crosswalk, manifest, evidence_sha, candidate)
    validated = validate_inputs(inputs, manifest, crosswalk, authorized, archived, frozen)
    actual = actual_metrics(inputs, crosswalk, archived, validated)
    details = []
    matches = differences = units = unsupported = 0
    for key, e in sorted(expected.items()):
        a = actual.get(key)
        if a is None:
            status = "UNSUPPORTED_REFERENCE_METRIC"
            unsupported += 1
        elif e["unit"] != a["unit"] or e["comparison"] != "EXACT_DECIMAL":
            status = "UNIT_OR_COMPARISON_NOT_COMPATIBLE"
            units += 1
        elif g.decimal(e["value"]) == g.decimal(a["value"]):
            status = "NUMERIC_MATCH_ONLY"
            matches += 1
        else:
            status = "NUMERIC_DIFFERENCE"
            differences += 1
        details.append({"kind": key[0], "objectId": key[1], "field": key[2], "status": status,
                        "expected": e, "observed": a})
    result = {"status": "REFERENCE_PARTIAL_DIAGNOSTIC_ONLY", "numericMatches": matches,
              "numericDifferences": differences, "unitOrComparisonMismatches": units,
              "unsupportedMetrics": unsupported, "expectedMetricCount": len(expected),
              "observedMetricCount": len(actual), "unmappedObservedMetrics": len(set(actual) - set(expected)),
              "industryMetadataVerified": False, "officialReportProduced": False,
              "g05Acceptance": "BLOCKED", "adoptionAllowed": False, "calculationAllowed": False, "issueAllowed": False}
    return result, details

def private_output(directory, document):
    need(directory.is_absolute() and directory.resolve() == directory and directory.is_dir() and not directory.is_symlink(),
         "REFERENCE_DETAIL_DIRECTORY")
    need(not directory.is_relative_to(ROOT), "REFERENCE_DETAIL_OUTSIDE_REPO")
    st = directory.stat()
    need(stat.S_IMODE(st.st_mode) == 0o700 and st.st_uid == os.getuid(), "REFERENCE_DETAIL_PRIVATE_DIRECTORY")
    raw = (json.dumps(document, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")
    need(len(raw) <= MAX_EVIDENCE, "REFERENCE_DETAIL_SIZE")
    digest = sha(raw)
    target = directory / (digest + ".json")
    fd, temp = tempfile.mkstemp(prefix=".g05-diagnostic-", dir=directory)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(raw)
            file.flush()
            os.fchmod(file.fileno(), 0o400)
            os.fsync(file.fileno())
        now = directory.stat()
        need((now.st_dev, now.st_ino) == (st.st_dev, st.st_ino), "REFERENCE_DETAIL_DIRECTORY_CHANGED")
        try:
            os.link(temp, target, follow_symlinks=False)
        except FileExistsError:
            pass
        need(not target.is_symlink() and stat.S_IMODE(target.stat().st_mode) == 0o400
             and target.stat().st_uid == os.getuid()
             and read_bound(target, digest, MAX_EVIDENCE) == raw, "REFERENCE_DETAIL_EXISTING_CONFLICT")
    finally:
        os.unlink(temp)
    fd = os.open(directory, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    return digest

def run(args):
    candidate = args.candidate
    need(g.COMMIT.fullmatch(candidate), "CANDIDATE_SHA_REQUIRED")
    manifest, expected, _ = g.intake(args.bundle)
    source_paths = [args.bundle / "manifest.json"] + [args.bundle / x["name"] for x in manifest["files"].values()]
    all_paths = source_paths + [args.evidence, args.crosswalk]
    need(len({g.file_identity(p) for p in all_paths}) == len(all_paths), "REFERENCE_DIAGNOSTIC_ARTIFACT_REUSE")
    # The actual pinned native Node verifier is used on the evidence bytes.
    # Both readers must verify the same independently supplied SHA256.
    proc = subprocess.run(["node", str(Path(__file__).with_name("source-reference-evidence.mjs")),
                           "verify", str(args.evidence), args.evidence_sha256, candidate],
                          capture_output=True, timeout=30, check=False)
    need(proc.returncode == 0, "REFERENCE_EVIDENCE_VERIFICATION_BLOCKED")
    outcome = parse(proc.stdout)
    need(outcome.get("status") == "REFERENCE_EVIDENCE_VALID_ONLY" and outcome.get("evidenceKind") == "REFERENCE_ONLY",
         "REFERENCE_REAL_EVIDENCE_REQUIRED")
    bundle = parse(read_bound(args.evidence, args.evidence_sha256, MAX_EVIDENCE))
    need(bundle["evidenceKind"] == "REFERENCE_ONLY" and bundle["candidateSha"] == candidate, "REFERENCE_REAL_EVIDENCE_REQUIRED")
    crosswalk = parse(read_bound(args.crosswalk, args.crosswalk_sha256, g.MAX_JSON))
    inputs = g.read_json(args.bundle / manifest["files"]["input_snapshot"]["name"], manifest["files"]["input_snapshot"]["sha256"])
    authorized = artifact_json(bundle["authorizedScenario"], 32768)
    created = artifact_json(bundle["responses"]["created"], MAX_RESPONSE)["data"]
    reopened = artifact_json(bundle["responses"]["reopened"], MAX_RESPONSE)["data"]
    frozen = artifact_json(bundle["artifacts"]["scenario"], 262144)
    # Reopened is an actual separate response already checked by Node; project
    # it again independently to avoid silently using only the creation object.
    result, rows = diagnose(manifest, inputs, expected, crosswalk, args.evidence_sha256, candidate, authorized, created, frozen)
    second, reread = diagnose(manifest, inputs, expected, crosswalk, args.evidence_sha256, candidate, authorized, reopened, frozen)
    need(result == second and rows == reread, "REFERENCE_DIAGNOSTIC_REOPEN_DIFFERENCE")
    if args.detail_dir:
        detail = {"schemaVersion": "WCP-G05-REFERENCE-DIAGNOSTIC-1", "candidateSha": candidate,
                  "evidenceSha256": args.evidence_sha256, "crosswalkSha256": args.crosswalk_sha256,
                  "inputSha256": manifest["files"]["input_snapshot"]["sha256"],
                  "expectationSha256": manifest["files"]["expected_metrics"]["sha256"], "result": result, "metrics": rows}
        result["privateDetailSha256"] = private_output(args.detail_dir, detail)
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("crosswalk", type=Path)
    parser.add_argument("--candidate", required=True)
    parser.add_argument("--evidence-sha256", required=True)
    parser.add_argument("--crosswalk-sha256", required=True)
    parser.add_argument("--detail-dir", type=Path)
    args = parser.parse_args()
    try:
        result = run(args)
        print(json.dumps(result, ensure_ascii=False))
        return 1 if result["numericDifferences"] or result["unitOrComparisonMismatches"] else 0
    except (g.Blocked, OSError, ValueError, KeyError, TypeError, AttributeError, subprocess.SubprocessError) as error:
        code = str(error) if isinstance(error, g.Blocked) and re.fullmatch(r"[A-Z_]+", str(error)) else "REFERENCE_DIAGNOSTIC_FAILED"
        print(json.dumps({"status": "BLOCKED", "code": code, "g05Acceptance": "BLOCKED"}))
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
