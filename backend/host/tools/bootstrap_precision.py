"""Group 25 precision source identities and references. Never apply digit settings."""
from collections import Counter

from bootstrap_catalog_audit import checked_rows, rows

PREFIX = "发布数据/标准规则-v0/"
PROFILE = PREFIX + "精度方案.csv"
DEFAULTS = PREFIX + "计算精度默认.csv"
RESOURCE = PREFIX + "工料机精度.csv"
HEADERS = {
    PROFILE: ("方案编号", "方案名称", "是否默认", "发布状态"),
    DEFAULTS: ("精度项编号", "名称", "编辑与计算位数", "默认位数", "显示位数", "说明", "精度方案", "发布状态"),
    RESOURCE: ("工料机库标识", "专业", "工料机类型", "单位", "工料机编号", "单价精度", "消耗量精度", "备注", "来源ID", "发布状态"),
}
PATHS = frozenset(HEADERS)
DIGITS = {DEFAULTS: ("编辑与计算位数", "默认位数", "显示位数"), RESOURCE: ("单价精度", "消耗量精度")}


def audit(files, catalog):
    """Inputs have passed the same pinned ZIP and core relationship checks."""
    if not PATHS.issubset(files):
        raise ValueError("PRECISION_MEMBER_MISSING")
    library_ids = {row["工料机库标识"] for _, row in rows(catalog["工料机库.csv"], "工料机库.csv")}
    type_keys = {(row["工料机库标识"], row["类型编号"]) for _, row in rows(catalog["工料机类型.csv"], "工料机类型.csv")}
    resource_keys = {(row["工料机库标识"], row["工料机编号"]) for _, row in rows(catalog["工料机.csv"], "工料机.csv")}
    issues = Counter()
    counts = {}
    blanks = {}
    digits = {}
    links = Counter()
    profiles = set()
    items = set()
    resource_sources = set()
    selectors = Counter()

    def identity(key, seen, label):
        if any(not value.strip() for value in key):
            issues["EMPTY_" + label] += 1
        elif key in seen:
            issues["DUPLICATE_" + label] += 1
        else:
            seen.add(key)

    def reference(key, targets, label):
        if key in targets:
            links[label] += 1
        else:
            issues["MISSING_" + label] += 1

    for path in (PROFILE, DEFAULTS, RESOURCE):
        counts[path] = 0
        blanks[path] = Counter()
        digit_text = {field: Counter() for field in DIGITS.get(path, ())}
        for row in checked_rows(files[path], HEADERS[path], "PRECISION", exact=True):
            counts[path] += 1
            blanks[path].update(field for field, text in row.items() if text == "")
            for field, formats in digit_text.items():
                text = row[field]
                if text == "":
                    formats["empty"] += 1
                elif text.isascii() and text.isdigit():
                    formats["unsignedIntegerText"] += 1
                else:
                    formats["otherText"] += 1
            if path == PROFILE:
                identity((row["方案编号"],), profiles, "PROFILE_ID")
            elif path == DEFAULTS:
                profile = row["精度方案"]
                identity((profile, row["精度项编号"]), items, "PROFILE_ITEM")
                reference((profile,), profiles, "PROFILE_REFERENCE")
            else:
                library, kind, resource = (row[field] for field in ("工料机库标识", "工料机类型", "工料机编号"))
                identity((library, row["来源ID"]), resource_sources, "LIBRARY_SOURCE")
                reference(library, library_ids, "LIBRARY_REFERENCE")
                if kind != "":
                    reference((library, kind), type_keys, "LIBRARY_TYPE_REFERENCE")
                if resource != "":
                    reference((library, resource), resource_keys, "LIBRARY_RESOURCE_REFERENCE")
                # Unit is an optional part of this source key. A row ID or resource code
                # does not disambiguate two rows declared for the same scope.
                scope = (library, row["专业"], kind, row["单位"])
                if any(not value.strip() for value in scope[:3]):
                    issues["EMPTY_RESOURCE_SCOPE"] += 1
                selectors[scope] += 1
                if selectors[scope] > 1:
                    issues["DUPLICATE_RESOURCE_SCOPE"] += 1
        if counts[path] == 0:
            issues["EMPTY_TABLE:" + path] += 1
        if digit_text:
            digits[path] = {field: dict(formats) for field, formats in digit_text.items()}

    return {
        "status": "PRECISION_RELATION_BLOCKED" if issues else "PRECISION_RELATION_PASS",
        "records": sum(counts.values()), "recordsByFile": {path.removeprefix(PREFIX): n for path, n in counts.items()},
        "issues": dict(issues), "matchedReferences": dict(links),
        "emptyFieldsByFile": {path: dict(counts_by_field) for path, counts_by_field in blanks.items()},
        "digitTextFormatsByFile": digits,
        "resourceSelectorGroupsWithMultipleRows": sum(count > 1 for count in selectors.values()),
        "scopePrecedence": "NOT_APPROVED", "roundingMode": "NOT_DECLARED_IN_SOURCE_COLUMNS",
        "projectOverrides": "NOT_VERIFIED", "adoptionAllowed": False, "calculationAllowed": False,
    }
