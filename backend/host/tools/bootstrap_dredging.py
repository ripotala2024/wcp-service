"""Audit four dredging source tables without interpreting rates, formulas or rule order."""
from collections import Counter

from bootstrap_catalog_audit import checked_rows, rows

PREFIX = "发布数据/标准规则-v0/"
LEVEL = "疏浚工况级别.csv"
SHORE = "疏浚标准岸管.csv"
PIPE = "疏浚排泥管线.csv"
VESSEL = "疏浚船机替换.csv"
REQUIRED = {
    LEVEL: ("库标识", "适用章节", "客观影响时间率"),
    SHORE: ("库标识", "定额编号", "工料机库标识", "工料机编号"),
    PIPE: ("库标识", "定额编号", "工料机库标识", "管线编号", "关联工料机编号", "未发布原因"),
    VESSEL: ("工料机库标识", "原船机编号", "替换船机编号"),
}
PATHS = frozenset(PREFIX + name for name in REQUIRED)


def audit(files, catalog):
    def catalog_rows(name):
        return (row for _, row in rows(catalog[name], name))

    chapters = {(r["库标识"], r["章节编号"]) for r in catalog_rows("定额章节.csv")}
    quotas = {(r["库标识"], r["定额编号"]) for r in catalog_rows("定额目录.csv")}
    resources = {(r["工料机库标识"], r["工料机编号"]) for r in catalog_rows("工料机.csv")}
    libraries = {r["库标识"]: r["工料机库标识"] for r in catalog_rows("定额库.csv")}
    issues, counts, links = Counter(), Counter(), Counter()
    excluded_quotas = set()
    states = {}

    def reference(key, index, group):
        if key in index:
            links[group + "Matched"] += 1
        else:
            issues[group + "Missing"] += 1

    def optional_resource(library, code, group):
        if code == "":
            links[group + "Blank"] += 1
        else:
            reference((library, code), resources, group)

    for name, columns in REQUIRED.items():
        required = (*columns, "来源ID", "发布状态")
        seen_ids, state_counts = set(), Counter()
        for row in checked_rows(files[PREFIX + name], required, "DREDGING"):
            counts[name] += 1
            state = row["发布状态"]
            state_counts[state] += 1
            library = row.get("库标识", row.get("工料机库标识"))
            source_id = (library, row["来源ID"])
            if not all(part.strip() for part in source_id) or source_id in seen_ids:
                issues[name + ":INVALID_SOURCE_ID"] += 1
            seen_ids.add(source_id)

            if name == LEVEL:
                for chapter in row["适用章节"].split(","):
                    reference((library, chapter.strip()), chapters, "levelChapter")
                links["levelRateTextRows"] += bool(row["客观影响时间率"])
                links["levelPercentageTextRows"] += "%" in row["客观影响时间率"]
            elif name == VESSEL:
                reference((library, row["原船机编号"]), resources, "originalVessel")
                reference((library, row["替换船机编号"]), resources, "replacementVessel")
            else:
                resource_library = row["工料机库标识"]
                # A shore specification may have neither a resource library nor a resource code.
                has_resource_scope = name == PIPE or resource_library != "" or row["工料机编号"] != ""
                if library not in libraries or (has_resource_scope and libraries[library] != resource_library):
                    issues[name + ":RESOURCE_LIBRARY_MISMATCH"] += 1
                if name == SHORE:
                    for code in row["定额编号"].split(","):
                        reference((library, code.strip()), quotas, "shoreQuota")
                    optional_resource(resource_library, row["工料机编号"], "shoreResource")
                else:
                    key = (library, row["定额编号"])
                    if key not in quotas and key[1] and state == "不参与计算" and row["未发布原因"].strip():
                        links["excludedPipeRowsWithMissingQuota"] += 1
                        excluded_quotas.add(key)
                    else:
                        reference(key, quotas, "pipeQuota")
                    reference((resource_library, row["管线编号"]), resources, "pipeResource")
                    optional_resource(resource_library, row["关联工料机编号"], "linkedPipeResource")

        states[name] = dict(state_counts)
        if not counts[name]:
            issues[name + ":EMPTY_TABLE"] += 1

    return {"status": "DREDGING_RELATION_BLOCKED" if issues else "DREDGING_RELATION_AUDITED",
            "records": sum(counts.values()), "recordsByFile": dict(counts),
            "sourceStatesByFile": states, "references": dict(links),
            "excludedDistinctMissingQuotas": len(excluded_quotas), "issues": dict(issues),
            "adoptionAllowed": False, "calculationAllowed": False}
