"""Read-only audit of the three auxiliary quota sources in import group 35."""
from collections import Counter

from bootstrap_catalog_audit import checked_rows

PREFIX = "发布数据/标准规则-v0/"
RULES = "辅助定额.csv"
SEGMENTS = "辅助定额分段规则.csv"
SPECIAL = "疏浚特殊辅助.csv"
DREDGING_LIBRARY = "CN-18Water-Dredge-DE"
HEADERS = {
    RULES: ("库标识", "主定额编号", "主定额名称", "辅助定额编号", "辅助定额名称", "辅助定额单位",
            "参数名", "分组", "所属组", "交叉组", "参数默认值", "标准值", "步进值", "最小值",
            "最大值", "取整方式", "取整方式说明", "是否分段", "后续编码", "原排序", "来源ID",
            "发布状态", "未发布原因"),
    SEGMENTS: ("库标识", "主定额编号", "辅助定额编号", "规则类型", "规则类型说明", "折减系数或匹配值",
               "阈值", "已匹配辅助定额", "来源ID", "发布状态"),
    SPECIAL: ("库标识", "主定额编号", "主定额存在", "辅助定额编号", "辅助定额名称", "选项名", "分组",
              "备注", "来源ID", "发布状态", "未发布原因"),
}
PATHS = frozenset(PREFIX + name for name in HEADERS)


def audit(files, catalog, entries):
    inventory = [entry for entry in entries if entry["path"] in PATHS]
    expected = {entry["path"][len(PREFIX):]: entry["records"] for entry in inventory}
    if set(files) != PATHS or set(expected) != set(HEADERS) or len(inventory) != len(PATHS):
        raise ValueError("GROUP35_MEMBER_MISSING")
    libraries = {r["库标识"] for r in checked_rows(catalog["定额库.csv"], ("库标识",), "AUXILIARY_CATALOG")}
    quotas = {(r["库标识"], r["定额编号"]) for r in checked_rows(
        catalog["定额目录.csv"], ("库标识", "定额编号"), "AUXILIARY_CATALOG")}
    quota_codes = {code for _, code in quotas}
    issues, counts = Counter(), Counter()
    references = dict.fromkeys(("ruleHostQuotas", "ruleAuxiliaryQuotas", "segmentsWithRule", "specialAuxiliaryQuotas",
                                "specialSingleHostRows", "specialSplitHostReferences", "distinctSplitHostQuotas"), 0)
    observations = dict.fromkeys(("excludedUnmatchedSegments", "pendingSplitRows", "rulesFlaggedForSegments",
                                  "rulesWithUnverifiedRounding", "segmentsWithMultipleRuleParameters",
                                  "splitHostLeadingEmptySlots", "splitHostTrailingEmptySlots",
                                  "splitHostInteriorEmptySlots", "splitHostNonemptyMissingReferences",
                                  "splitHostReferencesInOtherLibraries"), 0)

    def table(name):
        seen = set()
        for row in checked_rows(files[PREFIX + name], HEADERS[name], "AUXILIARY", exact=True):
            counts[name] += 1
            library, source_id = row["库标识"], row["来源ID"]
            if library not in libraries:
                issues[name + ":LIBRARY_MISSING"] += 1
            if not source_id.strip() or (library, source_id) in seen:
                issues[name + ":INVALID_SOURCE_ID"] += 1
            seen.add((library, source_id))
            if not row["主定额编号"].strip() or not row["辅助定额编号"].strip():
                issues[name + ":QUOTA_CODE_EMPTY"] += 1
            yield row
        if not counts[name]:
            counts[name] = 0
            issues[name + ":EMPTY_TABLE"] += 1

    def quota_reference(library, code, counter, error):
        if (library, code) in quotas:
            references[counter] += 1
        else:
            issues[error] += 1

    rule_parameters = {}
    rounding = {"0": 0, "2": 0, "4": 0}
    for row in table(RULES):
        library, host, auxiliary = row["库标识"], row["主定额编号"], row["辅助定额编号"]
        quota_reference(library, host, "ruleHostQuotas", "RULE_HOST_QUOTA_MISSING")
        quota_reference(library, auxiliary, "ruleAuxiliaryQuotas", "RULE_AUXILIARY_QUOTA_MISSING")
        if row["发布状态"] != "可发布":
            issues["RULE_SOURCE_STATE_MISMATCH"] += 1
        parameter = row["参数名"]
        if not parameter.strip():
            issues["RULE_PARAMETER_MISSING"] += 1
        rule_parameters.setdefault((library, host, auxiliary), set()).add(parameter)
        mode = row["取整方式"]
        if mode in rounding:
            rounding[mode] += 1
        else:
            issues["RULE_ROUNDING_CODE_UNKNOWN"] += 1
        observations["rulesFlaggedForSegments"] += row["是否分段"] == "1"
    observations["rulesWithUnverifiedRounding"] = rounding["4"]

    segment_types = {"2": 0, "3": 0}
    for row in table(SEGMENTS):
        triple = (row["库标识"], row["主定额编号"], row["辅助定额编号"])
        parents = rule_parameters.get(triple)
        if row["已匹配辅助定额"] != ("1" if parents else "0"):
            issues["SEGMENT_MATCH_FLAG_MISMATCH"] += 1
        state = row["发布状态"]
        if parents:
            if state != "可发布":
                issues["SEGMENT_SOURCE_STATE_MISMATCH"] += 1
            elif row["已匹配辅助定额"] == "1":
                references["segmentsWithRule"] += 1
                observations["segmentsWithMultipleRuleParameters"] += len(parents) > 1
        elif state == "不参与计算" and row["已匹配辅助定额"] == "0":
            # This source has a status and a match flag but no exclusion-reason column.
            observations["excludedUnmatchedSegments"] += 1
        else:
            issues["SEGMENT_RULE_MISSING"] += 1
        kind = row["规则类型"]
        if kind in segment_types:
            segment_types[kind] += 1
        else:
            issues["SEGMENT_TYPE_UNKNOWN"] += 1

    split_quotas = set()
    for row in table(SPECIAL):
        library, host = row["库标识"], row["主定额编号"]
        if library != DREDGING_LIBRARY:
            issues["SPECIAL_REQUIRES_DREDGING_LIBRARY"] += 1
        quota_reference(library, row["辅助定额编号"], "specialAuxiliaryQuotas", "SPECIAL_AUXILIARY_QUOTA_MISSING")
        # The source flag describes the original, unsplit cell's quota match.
        literal_exists = (library, host) in quotas
        if row["主定额存在"] != ("1" if literal_exists else "0"):
            issues["SPECIAL_HOST_EXISTS_FLAG_MISMATCH"] += 1
        if "," in host:
            if literal_exists or row["发布状态"] != "待拆行":
                issues["SPECIAL_SPLIT_STATE_MISMATCH"] += 1
            else:
                observations["pendingSplitRows"] += 1
            # One delimiter at either boundary is allowed around a multi-code list.
            # Empty interior slots remain visible, including any repeated boundary delimiter.
            slots = [part.strip() for part in host.split(",")]
            observations["splitHostLeadingEmptySlots"] += not slots[0]
            observations["splitHostTrailingEmptySlots"] += not slots[-1]
            interior_empty = slots[1:-1].count("")
            if interior_empty:
                observations["splitHostInteriorEmptySlots"] += interior_empty
                issues["SPECIAL_SPLIT_HOST_EMPTY_MEMBER"] += interior_empty
            codes = [code for code in slots if code]
            if not codes:
                issues["SPECIAL_SPLIT_HOST_NO_MEMBERS"] += 1
            elif len(codes) == 1:
                issues["SPECIAL_SPLIT_HOST_SINGLE_MEMBER"] += 1
            for code in codes:
                key = (library, code)
                if key in quotas:
                    references["specialSplitHostReferences"] += 1
                    split_quotas.add(key)
                else:
                    issues["SPECIAL_SPLIT_HOST_QUOTA_MISSING"] += 1
                    observations["splitHostNonemptyMissingReferences"] += 1
                    observations["splitHostReferencesInOtherLibraries"] += code in quota_codes
        else:
            if row["发布状态"] != "可发布":
                issues["SPECIAL_SINGLE_STATE_MISMATCH"] += 1
            quota_reference(library, host, "specialSingleHostRows", "SPECIAL_SINGLE_HOST_QUOTA_MISSING")
    references["distinctSplitHostQuotas"] = len(split_quotas)

    if counts != expected:
        raise ValueError("GROUP35_ROW_COUNT_MISMATCH")
    return {"status": "GROUP35_RELATION_BLOCKED" if issues else "GROUP35_STRUCTURE_AUDITED",
            "files": len(counts), "records": sum(counts.values()), "recordsByFile": dict(counts),
            "references": references, "observations": observations, "roundingCodes": rounding,
            "segmentTypes": segment_types, "issues": dict(issues),
            "adoptionAllowed": False, "calculationAllowed": False, "databaseWritten": False}
