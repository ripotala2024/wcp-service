"""Read-only audit of group 40 fee definitions and their source relationships."""
from collections import Counter

from bootstrap_catalog_audit import checked_rows

PREFIX = "发布数据/标准规则-v0/"
BASES = "计价依据.csv"
LINKS = "依据关联.csv"
CATEGORIES = "工程类别.csv"
ITEMS = "费用项.csv"
STANDARDS = "费率标准.csv"
HEADERS = {
    BASES: ("依据标识", "依据名称", "发布状态"),
    LINKS: ("依据标识", "关联类型", "关联类型说明", "关联标识", "计价阶段", "首期启用", "来源ID", "发布状态"),
    CATEGORIES: ("费率标准标识", "类别标识", "上级类别标识", "类别名称", "来源ID", "发布状态"),
    ITEMS: ("依据标识", "费用标识", "上级费用标识", "费用代号", "费用名称", "表达式", "基数类型",
            "是否计算", "是否可编辑", "重算顺序", "说明", "来源ID", "发布状态"),
}
STANDARD_HEADER = ("费率标准标识", "标准名称", "地区", "是否官方", "来源ID", "发布状态")
PATHS = frozenset(PREFIX + name for name in HEADERS)
STANDARD_PATH = PREFIX + STANDARDS
REQUIRED_PATHS = PATHS | {STANDARD_PATH}
# The fixed source's three published basis-to-standard mappings (import guide §2).
BASIS_STANDARDS = {
    "CN.19Water.InlandRiver.JJB": "CN-19Water-InlandRiver-FL",
    "CN.19Water.Coastal.JJB": "CN-19Water-Coastal-FL",
    "CN.18Water.Dredge.JJB": "CN-18Water-Dredge-FL",
}


def check_parents(rows, scope_field, id_field, parent_field, prefix, issues, *, root_values=("",)):
    """Check a source hierarchy within its owning scope, preserving literal identifiers."""
    index = {}
    for row in rows:
        key = row[scope_field], row[id_field]
        if not all(part.strip() for part in key):
            issues[prefix + "_KEY_EMPTY"] += 1
        elif key in index:
            issues[prefix + "_KEY_DUPLICATE"] += 1
        else:
            index[key] = row[parent_field]
    edges = {}
    roots = 0
    for key, parent in index.items():
        if parent in root_values:
            roots += 1
        elif (key[0], parent) in index:
            edges[key] = key[0], parent
        else:
            issues[prefix + "_PARENT_MISSING"] += 1
    done = set()
    for key in edges:
        current = key
        trail = set()
        while current in edges and current not in done:
            if current in trail:
                issues[prefix + "_PARENT_CYCLE"] += 1
                break
            trail.add(current)
            current = edges[current]
        done.update(trail)
    return len(edges), roots


def audit(files, catalog, entries):
    inventory = [entry for entry in entries if entry["path"] in REQUIRED_PATHS]
    expected = {entry["path"]: entry["records"] for entry in inventory}
    if not REQUIRED_PATHS.issubset(files) or set(expected) != REQUIRED_PATHS or len(inventory) != len(expected):
        raise ValueError("GROUP40_MEMBER_MISSING")
    issues = Counter()
    tables = {}
    for name, columns in {**HEADERS, STANDARDS: STANDARD_HEADER}.items():
        path = PREFIX + name
        rows = list(checked_rows(files[path], columns, "FEE_BASIS", exact=True))
        if len(rows) != expected[path]:
            raise ValueError("GROUP40_ROW_COUNT_MISMATCH")
        if not rows:
            issues[name + ":EMPTY_TABLE"] += 1
        if name != LINKS:
            for row in rows:
                if row["发布状态"] != "可发布":
                    issues[name + ":SOURCE_STATE_MISMATCH"] += 1
        tables[name] = rows

    def ids(name, field):
        result = set()
        for row in tables[name]:
            value = row[field]
            if not value.strip() or value in result:
                issues[name + ":INVALID_KEY"] += 1
            else:
                result.add(value)
        return result

    basis_ids = ids(BASES, "依据标识")
    standard_ids = ids(STANDARDS, "费率标准标识")
    libraries = {row["库标识"] for row in checked_rows(catalog["定额库.csv"], ("库标识",), "FEE_BASIS_CATALOG")}
    refs = dict.fromkeys(("linksWithBasis", "publishedQuotaLibraryLinks", "publishedRateStandardLinks",
                          "categoriesWithStandard", "categoryParents", "feeItemsWithBasis", "feeItemParents"), 0)
    observations = dict.fromkeys(("excludedQuotaLibraryLinks", "retainedProjectTableLinks", "retainedStageLinks",
                                  "categoryRoots", "feeItemRoots", "feeItemsWithExpression",
                                  "stageLinksWithEmptyStage", "stageLinksOutsideListedStages"), 0)
    link_types = dict.fromkeys(("1", "2", "3", "4"), 0)
    for name, scope in ((LINKS, "依据标识"), (ITEMS, "依据标识"), (CATEGORIES, "费率标准标识")):
        seen = set()
        for row in tables[name]:
            source_key = row[scope], row["来源ID"]
            if not row["来源ID"].strip() or source_key in seen:
                issues[name + ":INVALID_SOURCE_ID"] += 1
            seen.add(source_key)

    for row in tables[LINKS]:
        basis, kind, target = row["依据标识"], row["关联类型"], row["关联标识"]
        state, enabled = row["发布状态"], row["首期启用"]
        if basis in basis_ids:
            refs["linksWithBasis"] += 1
        else:
            issues["LINK_BASIS_MISSING"] += 1
        if not target.strip():
            issues["LINK_TARGET_EMPTY"] += 1
        if kind not in link_types:
            issues["LINK_TYPE_UNKNOWN"] += 1
            continue
        link_types[kind] += 1
        if kind == "1":
            if target in libraries:
                if (enabled, state) != ("1", "可发布"):
                    issues["QUOTA_LINK_SOURCE_STATE_MISMATCH"] += 1
                else:
                    refs["publishedQuotaLibraryLinks"] += 1
            elif (enabled, state) == ("0", "不参与计算"):
                observations["excludedQuotaLibraryLinks"] += 1
            else:
                issues["QUOTA_LINK_TARGET_MISSING"] += 1
        elif kind == "2":
            if (enabled, state) == ("", "保留"):
                observations["retainedProjectTableLinks"] += 1
            else:
                issues["PROJECT_TABLE_LINK_SOURCE_STATE_MISMATCH"] += 1
        elif kind == "3":
            if (enabled, state) != ("1", "可发布"):
                issues["RATE_STANDARD_LINK_SOURCE_STATE_MISMATCH"] += 1
            if target not in standard_ids:
                issues["LINK_RATE_STANDARD_MISSING"] += 1
            elif basis in BASIS_STANDARDS and target != BASIS_STANDARDS[basis]:
                issues["LINK_RATE_STANDARD_WRONG_BASIS"] += 1
            elif (enabled, state) == ("1", "可发布"):
                refs["publishedRateStandardLinks"] += 1
        else:
            # The target here is the CostType enum, not a fee-standard or quota ID.
            if state != "保留":
                issues["STAGE_LINK_SOURCE_STATE_MISMATCH"] += 1
            elif target not in ("1", "2", "3", "4"):
                issues["STAGE_LINK_ENUM_MISMATCH"] += 1
            else:
                observations["retainedStageLinks"] += 1
                # CostType is a source filter. Literal equality was observed on samples only.
                stages = {slot.strip() for slot in row["计价阶段"].split(",") if slot.strip()}
                observations["stageLinksWithEmptyStage"] += not stages
                observations["stageLinksOutsideListedStages"] += bool(stages) and target not in stages

    for row in tables[CATEGORIES]:
        if row["费率标准标识"] in standard_ids:
            refs["categoriesWithStandard"] += 1
        else:
            issues["CATEGORY_STANDARD_MISSING"] += 1
    for row in tables[ITEMS]:
        if row["依据标识"] in basis_ids:
            refs["feeItemsWithBasis"] += 1
        else:
            issues["FEE_ITEM_BASIS_MISSING"] += 1
        observations["feeItemsWithExpression"] += row["表达式"] != ""
    refs["categoryParents"], observations["categoryRoots"] = check_parents(
        tables[CATEGORIES], "费率标准标识", "类别标识", "上级类别标识", "CATEGORY", issues)
    # The P0 fee_item parent validator explicitly accepts an empty string or "0" as the root.
    refs["feeItemParents"], observations["feeItemRoots"] = check_parents(
        tables[ITEMS], "依据标识", "费用标识", "上级费用标识", "FEE_ITEM", issues, root_values=("", "0"))

    counts = {name: len(tables[name]) for name in HEADERS}
    return {"status": "GROUP40_RELATION_BLOCKED" if issues else "GROUP40_STRUCTURE_AUDITED",
            "files": len(counts), "records": sum(counts.values()), "recordsByFile": counts,
            "references": refs, "observations": observations, "linkTypes": link_types,
            "issues": dict(sorted(issues.items())), "adoptionAllowed": False,
            "calculationAllowed": False, "databaseWritten": False}
