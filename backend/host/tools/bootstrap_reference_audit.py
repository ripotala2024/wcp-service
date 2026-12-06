"""Read-only checks for the two group 90 references and the separate diagnostic ledger."""
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
from pathlib import PurePosixPath

from bootstrap_catalog_audit import checked_rows

REFERENCE_PREFIX = "导入数据/钢筋含量参考/"
COMPONENTS = REFERENCE_PREFIX + "构件钢筋含量参考表.csv"
PROCESSING = REFERENCE_PREFIX + "钢筋加工定额资源对照.csv"
DIAGNOSTIC_PATH = "发布数据/标准规则-v0/未参与计算清单.csv"
REFERENCE_PATHS = frozenset((COMPONENTS, PROCESSING))
ROLES = {COMPONENTS: "REFERENCE_ONLY", PROCESSING: "REFERENCE_ONLY", DIAGNOSTIC_PATH: "DIAGNOSTIC_ONLY"}
HEADERS = {
    COMPONENTS: ("序号", "库标识", "构件名称", "类别", "规格", "非预应力钢筋量_kg_per_10m3",
                 "预应力钢筋量_kg_per_10m3", "数据类型", "来源", "发布状态"),
    PROCESSING: ("库标识", "子目编码", "定额名称", "定额单位", "定额基价", "定额分组", "工料机库标识",
                 "标准消耗行数", "关键资源", "发布状态"),
    DIAGNOSTIC_PATH: ("来源文件", "键", "原因", "上下文"),
}
COASTAL_QUOTAS = "CN-19Water-Coastal-SGJZ-DE"
COASTAL_RESOURCES = "CN-19Water-Coastal-GLJK"
COMPONENT_SOURCE = "沿海港口水工建筑工程定额附表"
PROCESSING_CODES = frozenset(str(code) for code in range(30399, 30415))
COMPONENT_IDS = frozenset(str(code) for code in range(1, 103))


def table(path, files, entries, group):
    inventory = [entry for entry in entries if entry["path"] == path]
    if path not in files or len(inventory) != 1:
        raise ValueError(group + "_MEMBER_MISSING")
    if inventory[0]["role"] != ROLES[path]:
        raise ValueError(group + "_MEMBER_ROLE_MISMATCH")
    count = 0
    for row in checked_rows(files[path], HEADERS[path], group, exact=True):
        count += 1
        yield row
    if count != inventory[0]["records"]:
        raise ValueError(group + "_ROW_COUNT_MISMATCH")


def receipt(success, blocked, counts, issues):
    return {"status": blocked if issues else success, "files": len(counts), "records": sum(counts.values()),
            "recordsByFile": {PurePosixPath(path).name: n for path, n in counts.items()},
            "issues": dict(sorted(issues.items())), "databaseWritten": False,
            "adoptionAllowed": False, "calculationAllowed": False}


def same_price(source, catalog):
    # The summary copies a decimal. Comparing its value preserves harmless display-scale differences.
    try:
        left, right = Decimal(source), Decimal(catalog)
        return left.is_finite() and right.is_finite() and left == right
    except InvalidOperation:
        return False


def audit_reference(files, catalog, entries):
    libraries = {r["库标识"]: r["工料机库标识"] for r in checked_rows(
        catalog["定额库.csv"], ("库标识", "工料机库标识"), "GROUP90_CATALOG")}
    quota_fields = ("库标识", "定额编号", "定额名称", "定额单位", "定额基价")
    quotas = {r["定额编号"]: r for r in checked_rows(catalog["定额目录.csv"], quota_fields, "GROUP90_CATALOG")
              if r["库标识"] == COASTAL_QUOTAS and r["定额编号"] in PROCESSING_CODES}
    consumption_count = Counter()
    consumed_resources = defaultdict(set)
    fields = ("库标识", "定额编号", "工料机库标识", "工料机编号")
    for r in checked_rows(catalog["标准消耗.csv"], fields, "GROUP90_CATALOG"):
        if r["库标识"] == COASTAL_QUOTAS and r["定额编号"] in PROCESSING_CODES:
            consumption_count[r["定额编号"]] += 1
            consumed_resources[r["定额编号"]].add((r["工料机库标识"], r["工料机编号"]))

    counts = {COMPONENTS: 0, PROCESSING: 0}
    issues = Counter()
    references = dict.fromkeys(("componentLibraryRows", "processingQuotaRows", "matchingConsumptionRows",
                                "matchingKeyResourceReferences"), 0)
    observations = dict.fromkeys(("componentsWithoutName", "processingRowsWithoutKeyResources",
                                  "emptyKeyResourceListSlots"), 0)
    types = {"单值": 0, "范围": 0, "空值": 0}
    component_ids = set()
    for row in table(COMPONENTS, files, entries, "GROUP90"):
        counts[COMPONENTS] += 1
        code = row["序号"]
        if code not in COMPONENT_IDS or code in component_ids:
            issues["COMPONENT_INVALID_ID"] += 1
        component_ids.add(code)
        if row["库标识"] == COASTAL_QUOTAS and COASTAL_QUOTAS in libraries:
            references["componentLibraryRows"] += 1
        else:
            issues["COMPONENT_LIBRARY_MISMATCH"] += 1
        if row["发布状态"] != "参考数据":
            issues["COMPONENT_SOURCE_STATE_MISMATCH"] += 1
        if row["来源"] != COMPONENT_SOURCE:
            issues["COMPONENT_SOURCE_MISMATCH"] += 1
        observations["componentsWithoutName"] += not row["构件名称"].strip()
        if row["数据类型"] in types:
            types[row["数据类型"]] += 1
        else:
            issues["COMPONENT_UNKNOWN_VALUE_TYPE"] += 1

    seen = set()
    for row in table(PROCESSING, files, entries, "GROUP90"):
        counts[PROCESSING] += 1
        code, library, resources = row["子目编码"], row["库标识"], row["工料机库标识"]
        if code in seen:
            issues["PROCESSING_DUPLICATE_QUOTA"] += 1
        seen.add(code)
        if row["发布状态"] != "可发布":
            issues["PROCESSING_SOURCE_STATE_MISMATCH"] += 1
        if library != COASTAL_QUOTAS or resources != COASTAL_RESOURCES or libraries.get(library) != resources:
            issues["PROCESSING_LIBRARY_MISMATCH"] += 1
            continue
        quota = quotas.get(code)
        if quota is None:
            issues["PROCESSING_QUOTA_MISSING_OR_OUT_OF_SCOPE"] += 1
            continue
        references["processingQuotaRows"] += 1
        if (row["定额名称"] != quota["定额名称"] or row["定额单位"] != quota["定额单位"]
                or not same_price(row["定额基价"], quota["定额基价"])):
            issues["PROCESSING_CATALOG_FIELDS_MISMATCH"] += 1
        observed = consumption_count[code]
        if not observed or row["标准消耗行数"] != str(observed):
            issues["PROCESSING_CONSUMPTION_COUNT_MISMATCH"] += 1
        else:
            references["matchingConsumptionRows"] += observed
        if not row["关键资源"].strip():
            observations["processingRowsWithoutKeyResources"] += 1
            continue
        for slot in row["关键资源"].replace("，", ",").split(","):
            token = slot.strip()
            if not token:
                observations["emptyKeyResourceListSlots"] += 1
            elif (resources, token) in consumed_resources[code]:
                references["matchingKeyResourceReferences"] += 1
            else:
                issues["PROCESSING_KEY_RESOURCE_MISSING"] += 1

    if not all(counts.values()):
        issues["EMPTY_REFERENCE_TABLE"] += sum(n == 0 for n in counts.values())
    result = receipt("GROUP90_STRUCTURE_AUDITED", "GROUP90_RELATION_BLOCKED", counts, issues)
    return {**result, "references": references, "componentValueTypes": types, "observations": observations}


def audit_diagnostic(files, entries):
    # A source label identifies a file at most. Keys and context are descriptive and have no
    # declared source-row foreign key, so they never drive a row join or a calculation gate.
    aliases = defaultdict(set)
    for entry in entries:
        path = PurePosixPath(entry["path"])
        if entry["path"] != DIAGNOSTIC_PATH:
            for label in (str(path), path.name, path.stem):
                aliases[label].add(entry["path"])
    observations = dict.fromkeys(("rowsWithKey", "rowsWithContext", "rowsWithIdentifiedSourceFile",
                                  "rowsWithoutIdentifiedSourceFile"), 0)
    issues = Counter()
    count = 0
    for row in table(DIAGNOSTIC_PATH, files, entries, "DIAGNOSTIC"):
        count += 1
        label = row["来源文件"].strip()
        if not label:
            issues["DIAGNOSTIC_SOURCE_MISSING"] += 1
        if not row["原因"].strip():
            issues["DIAGNOSTIC_REASON_MISSING"] += 1
        observations["rowsWithKey"] += bool(row["键"].strip())
        observations["rowsWithContext"] += bool(row["上下文"].strip())
        if len(aliases.get(label, ())) == 1:
            observations["rowsWithIdentifiedSourceFile"] += 1
        else:
            observations["rowsWithoutIdentifiedSourceFile"] += 1
    if not count:
        issues["EMPTY_DIAGNOSTIC_TABLE"] += 1
    result = receipt("DIAGNOSTIC_STRUCTURE_AUDITED", "DIAGNOSTIC_RELATION_BLOCKED", {DIAGNOSTIC_PATH: count}, issues)
    return {**result, "observations": observations}
