"""Read-only checks for the three concrete source tables in import group 25."""
from collections import Counter, defaultdict

from bootstrap_catalog_audit import checked_rows, rows

PREFIX = "发布数据/标准规则-v0/"
MIX = PREFIX + "混凝土配合比.csv"
DISTANCE = PREFIX + "混凝土输送距离.csv"
CHANGE = PREFIX + "现拌改商品混凝土.csv"
COLUMNS = {
    MIX: ("工料机库标识", "定额库标识", "混凝土编号", "组成编号", "用量", "来源ID", "发布状态"),
    DISTANCE: ("工料机库标识", "工料机编号", "规格", "最小距离", "最大距离", "系数", "备注", "来源ID", "发布状态"),
    CHANGE: ("工料机库标识", "变更类型", "工料机编号", "备注", "来源ID", "发布状态"),
}
PATHS = frozenset(COLUMNS)
RESOURCE_FIELDS = {MIX: ("混凝土编号", "组成编号"), DISTANCE: ("工料机编号",), CHANGE: ("工料机编号",)}


def audit(files, catalog):
    """Caller has verified member bytes and the relationships in the core catalog."""
    if not PATHS.issubset(files):
        raise ValueError("CONCRETE_MEMBER_MISSING")
    resources = {(r["工料机库标识"], r["工料机编号"]) for _, r in rows(catalog["工料机.csv"], "工料机.csv")}
    records = Counter()
    issues = Counter()
    matched = {}
    mixes = set()
    mix_pairs = set()
    blank_quota_libraries = 0
    distance_resources = set()
    interval_coefficients = defaultdict(set)
    interval_count = Counter()
    change_types = set()
    change_resources = set()
    for path, columns in COLUMNS.items():
        name = path.removeprefix(PREFIX)
        source_keys = set()
        matched[name] = dict.fromkeys(RESOURCE_FIELDS[path], 0)
        records[name] = 0
        for row in checked_rows(files[path], columns, "CONCRETE", exact=True):
            records[name] += 1
            library = row["工料机库标识"]
            source_key = (library, row["来源ID"])
            if not all(v.strip() for v in source_key):
                issues[name + ":EMPTY_SOURCE_KEY"] += 1
            elif source_key in source_keys:
                issues[name + ":DUPLICATE_SOURCE_KEY"] += 1
            source_keys.add(source_key)
            for field in RESOURCE_FIELDS[path]:
                if (library, row[field]) in resources:
                    matched[name][field] += 1
                else:
                    issues[name + ":" + field + ":RESOURCE_REFERENCE_MISSING"] += 1
            if path == MIX:
                mixes.add((library, row["混凝土编号"]))
                mix_pairs.add((library, row["混凝土编号"], row["组成编号"]))
                blank_quota_libraries += row["定额库标识"] == ""
            elif path == DISTANCE:
                distance_resources.add((library, row["工料机编号"]))
                # The same text range can describe separate source rows with different remarks and coefficients.
                interval = (library, row["工料机编号"], row["规格"], row["最小距离"], row["最大距离"])
                interval_count[interval] += 1
                interval_coefficients[interval].add(row["系数"])
            else:
                change_types.add(row["变更类型"])
                change_resources.add((library, row["工料机编号"]))
        if not records[name]:
            issues[name + ":EMPTY_TABLE"] += 1

    return {"status": "CONCRETE_RELATION_BLOCKED" if issues else "CONCRETE_RELATION_PASS",
            "records": sum(records.values()), "recordsByFile": dict(records), "issues": dict(issues),
            "matchedResourceReferences": matched, "mixtureResources": len(mixes),
            "mixtureComponentPairs": len(mix_pairs), "mixtureBlankQuotaLibraryRows": blank_quota_libraries,
            "distanceResources": len(distance_resources), "distanceRanges": len(interval_count),
            "distanceRangesWithMultipleRows": sum(n > 1 for n in interval_count.values()),
            "distanceRangesWithMultipleCoefficientTexts": sum(len(s) > 1 for s in interval_coefficients.values()),
            "conversionResourceCount": len(change_resources), "distinctChangeTypeTexts": len(change_types),
            "adoptionAllowed": False, "calculationAllowed": False}
