"""Read-only checks for the published fee-rate sources in import group 41."""
from collections import Counter

from bootstrap_catalog_audit import checked_rows
from bootstrap_fee_basis import CATEGORIES, HEADERS as BASIS_HEADERS, PREFIX, STANDARD_HEADER, STANDARDS, check_parents

ITEMS = "费率项目.csv"
CELLS = "费率单元.csv"
CONDITIONS = "费率条件组.csv"
HEADERS = {
    STANDARDS: STANDARD_HEADER,
    ITEMS: ("费率标准标识", "项目标识", "上级项目标识", "费用代号", "项目名称", "费用类型", "是否叶子", "是否有条件",
            "是否累计", "排序", "来源ID", "发布状态"),
    CELLS: ("费率标准标识", "费率项目标识", "费用代号", "工程类别", "费率名称", "费率", "工程等级或距离", "所在地",
            "其他条件", "是否默认", "排序", "来源ID", "发布状态"),
    CONDITIONS: ("费率标准标识", "费率项目标识", "费用代号", "条件中文", "条件代号", "条件值", "条件类型", "是否默认",
                 "来源ID", "发布状态"),
}
PATHS = frozenset(PREFIX + name for name in HEADERS)
DEPENDENCIES = frozenset({PREFIX + CATEGORIES})
REQUIRED_PATHS = PATHS | DEPENDENCIES


def audit(files, catalog, entries):
    """The caller supplies verified bytes, including the group 40 category source."""
    inventory = [entry for entry in entries if entry["path"] in REQUIRED_PATHS]
    expected = {entry["path"]: entry["records"] for entry in inventory}
    if not REQUIRED_PATHS.issubset(files) or set(expected) != REQUIRED_PATHS or len(inventory) != len(expected):
        raise ValueError("GROUP41_MEMBER_MISSING")
    category_rows = list(checked_rows(files[PREFIX + CATEGORIES], BASIS_HEADERS[CATEGORIES], "FEE_RATE_CATEGORIES",
                                      exact=True))
    if len(category_rows) != expected[PREFIX + CATEGORIES]:
        raise ValueError("GROUP41_ROW_COUNT_MISMATCH")
    categories = {(row["费率标准标识"], row["类别标识"]) for row in category_rows}
    counts = dict.fromkeys(HEADERS, 0)
    issues = Counter()
    standards = set()
    references = dict.fromkeys(("itemsWithStandard", "itemParents", "cellsWithItem", "conditionsWithItem"), 0)
    observations = dict.fromkeys(("itemRoots", "standardsWithoutConditions", "cellsWithKnownCategory",
                                  "cellsWithBlankCategory", "cellsWithUnresolvedCategory", "cellsWithBlankRate",
                                  "cellsWithDifferentFeeCode", "conditionsWithDifferentFeeCode"), 0)

    def table(name):
        # All four source tables carry their respective original table's ID primary key.
        source_ids = set()
        for row in checked_rows(files[PREFIX + name], HEADERS[name], "FEE_RATE", exact=True):
            counts[name] += 1
            source_id = row["来源ID"]
            if not source_id.strip() or source_id in source_ids:
                issues[name + ":INVALID_SOURCE_ID"] += 1
            source_ids.add(source_id)
            if row["发布状态"] != "可发布":
                issues[name + ":SOURCE_STATE_MISMATCH"] += 1
            yield row
        if not counts[name]:
            issues[name + ":EMPTY_TABLE"] += 1

    for row in table(STANDARDS):
        standard = row["费率标准标识"]
        if not standard.strip() or standard in standards:
            issues["INVALID_STANDARD_ID"] += 1
        else:
            standards.add(standard)

    items = list(table(ITEMS))
    references["itemParents"], observations["itemRoots"] = check_parents(
        items, "费率标准标识", "项目标识", "上级项目标识", "RATE_ITEM", issues)
    fee_codes = {}
    for row in items:
        standard = row["费率标准标识"]
        if standard in standards:
            references["itemsWithStandard"] += 1
        else:
            issues["ITEM_STANDARD_MISSING"] += 1
        fee_codes[standard, row["项目标识"]] = row["费用代号"]

    standards_with_conditions = set()
    for name, matched, different_code, missing in (
        (CELLS, "cellsWithItem", "cellsWithDifferentFeeCode", "CELL_ITEM_MISSING"),
        (CONDITIONS, "conditionsWithItem", "conditionsWithDifferentFeeCode", "CONDITION_ITEM_MISSING"),
    ):
        for row in table(name):
            standard = row["费率标准标识"]
            item = (standard, row["费率项目标识"])
            if item not in fee_codes or not all(part.strip() for part in item):
                issues[missing] += 1
            else:
                references[matched] += 1
                observations[different_code] += row["费用代号"] != fee_codes[item]
            if name == CONDITIONS:
                standards_with_conditions.add(standard)
                continue
            # R-031 only partially establishes category semantics. GcType is
            # a separate source dimension and may describe a distance.
            category = row["工程类别"]
            if category == "":
                observations["cellsWithBlankCategory"] += 1
            elif (standard, category) in categories:
                observations["cellsWithKnownCategory"] += 1
            else:
                observations["cellsWithUnresolvedCategory"] += 1
            observations["cellsWithBlankRate"] += row["费率"] == ""

    observations["standardsWithoutConditions"] = len(standards - standards_with_conditions)
    if any(count != expected[PREFIX + name] for name, count in counts.items()):
        raise ValueError("GROUP41_ROW_COUNT_MISMATCH")
    return {"status": "GROUP41_RELATION_BLOCKED" if issues else "GROUP41_STRUCTURE_AUDITED",
            "files": len(counts), "records": sum(counts.values()), "recordsByFile": counts,
            "references": references, "observations": observations, "issues": dict(issues),
            "databaseWritten": False, "adoptionAllowed": False, "calculationAllowed": False}
