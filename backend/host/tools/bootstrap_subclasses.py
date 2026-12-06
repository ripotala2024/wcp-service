"""Read-only group 25 audit of subclass hierarchies and resource memberships."""
from collections import Counter

from bootstrap_catalog_audit import checked_rows, rows

PATH = "发布数据/标准规则-v0/工料机子类.csv"
PATHS = frozenset({PATH})
FIELDS = ("工料机库标识", "子类编号", "上级子类编号", "上级存在", "子类名称", "备注", "原排序", "来源ID", "发布状态")


def count_cycles(edges):
    """Count distinct cycles once, even when other branches lead into the cycle."""
    done = set()
    count = 0
    for start in edges:
        current = start
        chain = set()
        while current in edges and current not in done:
            if current in chain:
                count += 1
                break
            chain.add(current)
            current = edges[current]
        done.update(chain)
    return count


def audit(files, catalog):
    if PATH not in files:
        raise ValueError("SUBCLASS_MEMBER_MISSING")
    libraries = {r["工料机库标识"] for _, r in rows(catalog["工料机库.csv"], "工料机库.csv")}
    types = {(r["工料机库标识"], r["类型编号"]) for _, r in rows(catalog["工料机类型.csv"], "工料机类型.csv")}
    issues = Counter()
    source_keys = set()
    parents = {}
    records = 0
    for row in checked_rows(files[PATH], FIELDS, "SUBCLASS", exact=True):
        records += 1
        library, code, source = row["工料机库标识"], row["子类编号"], row["来源ID"]
        key = (library, code)
        if library not in libraries:
            issues["LIBRARY_MISSING"] += 1
        if not library.strip() or not source.strip():
            issues["EMPTY_SOURCE_KEY"] += 1
        elif (library, source) in source_keys:
            issues["DUPLICATE_SOURCE_KEY"] += 1
        source_keys.add((library, source))
        if not library.strip() or not code.strip():
            issues["EMPTY_SUBCLASS_KEY"] += 1
        elif key in parents:
            issues["DUPLICATE_SUBCLASS_KEY"] += 1
        else:
            parents[key] = (row["上级子类编号"], row["上级存在"])
    if not records:
        issues["EMPTY_SUBCLASS_TABLE"] += 1

    edges = {}
    type_roots = Counter()
    for key, (parent_code, declared_exists) in parents.items():
        parent = (key[0], parent_code)
        is_child = parent in parents
        is_type = parent in types
        if declared_exists != ("1" if is_child else "0"):
            issues["PARENT_EXISTS_FLAG_MISMATCH"] += 1
        if is_child:
            edges[key] = parent
            if is_type:
                issues["AMBIGUOUS_PARENT"] += 1
        elif is_type:
            type_roots[parent] += 1
        else:
            issues["PARENT_NOT_SUBCLASS_OR_TYPE_IN_LIBRARY"] += 1
    cycles = count_cycles(edges)
    if cycles:
        issues["PARENT_CYCLE"] = cycles

    reference_counts = Counter()
    unmatched_keys = set()
    observed_types = set()
    observations = Counter()
    for row in checked_rows(catalog["工料机.csv"], ("工料机库标识", "工料机编号", "类型", "子类"), "SUBCLASS"):
        library, cell = row["工料机库标识"], row["子类"]
        observed_types.add((library, row["类型"]))
        if not cell:
            reference_counts["blankRows"] += 1
            continue
        tokens = cell.split(",")
        multiple = len(tokens) > 1
        reference_counts["multiValueRows" if multiple else "singleValueRows"] += 1
        for token in tokens:
            reference_counts["tokens"] += 1
            key = (library, token)
            if not token.strip():
                issues["EMPTY_RESOURCE_SUBCLASS_TOKEN"] += 1
            elif key in parents:
                reference_counts["matchedTokens"] += 1
            else:
                # Missing source membership is pending review; no substitution by type or another library.
                observations["unmatchedMultiValueTokens" if multiple else "unmatchedSingleValueTokens"] += 1
                unmatched_keys.add(key)
    return {
        "status": "SUBCLASS_RELATION_BLOCKED" if issues else "SUBCLASS_RELATION_PASS",
        "records": records, "recordsByFile": {"工料机子类.csv": records},
        "distinctLibrarySubclassKeys": len(parents),
        "distinctLibrarySourceKeys": len(source_keys), "subclassParentRows": len(edges),
        "typeRootParentRows": sum(type_roots.values()),
        "typeRootParentRowsUsedByResources": sum(n for key, n in type_roots.items() if key in observed_types),
        "resourceReferences": dict(reference_counts), "distinctUnmatchedResourceSubclassKeys": len(unmatched_keys),
        "observations": dict(observations), "issues": dict(issues),
        "adoptionAllowed": False, "calculationAllowed": False,
    }
