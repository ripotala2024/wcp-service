"""Read-only source relationships for standard conversion (import group 30)."""
from collections import Counter

from bootstrap_catalog_audit import checked_rows

PREFIX = "发布数据/标准规则-v0/"
CONDITIONS = "换算条件.csv"
SCOPES = "换算作用域.csv"
ACTIONS = "换算动作.csv"
SEGMENTS = "换算分段.csv"
REPLACEMENTS = "换算区间替换.csv"
HEADERS = {
    CONDITIONS: ("条件标识", "库标识", "作用范围原文", "已解析", "条件名称", "条件内容", "调整类型", "分组",
                 "附加类型", "参数名", "默认值", "增加值", "最小值", "最大值", "下限方式", "上限方式",
                 "是否默认", "原排序", "后续编码", "下拉名称", "下拉值", "来源ID", "发布状态", "未发布原因"),
    SCOPES: ("条件标识", "库标识", "定额编号", "展开方式", "发布状态", "未发布原因"),
    ACTIONS: ("动作标识", "条件标识", "条件存在", "库标识", "工料机库标识", "工料机编号", "运算符",
              "变更值", "是否加系数", "是否分段", "是否需要计算", "来源ID", "发布状态", "未发布原因"),
    SEGMENTS: ("库标识", "动作ID", "动作存在", "分段类型", "分段内容", "来源ID", "发布状态", "未发布原因"),
    REPLACEMENTS: ("替换标识", "条件标识", "条件存在", "库标识", "工料机库标识", "参数名", "最小值", "最大值",
                   "变更值", "备注", "来源ID", "发布状态", "未发布原因"),
}
PATHS = frozenset(PREFIX + name for name in HEADERS)
PUBLISHED = "可发布"
EXCLUDED = "不参与计算"
# Verified manifest of the private v0 candidate covered by the R-017 receipt.
QUARANTINE_MANIFEST_SHA256 = "cd085813744755050106162ba7381d59737e0af2d5eff2c8aa116acd49e65ec5"
EXPECTED_CROSS_LIBRARY_ACTIONS = 6


def audit(files, catalog, entries, *, manifest_sha256=None, quarantined_rows=None):
    """The preflight caller supplies the digest of the manifest rebuilt from verified CSV bytes."""
    inventory = [entry for entry in entries if entry["path"] in PATHS]
    expected = {e["path"][len(PREFIX):]: e["records"] for e in inventory}
    if set(files) != PATHS or set(expected) != set(HEADERS) or len(inventory) != len(PATHS):
        raise ValueError("GROUP30_MEMBER_MISSING")
    libraries = {r["库标识"] for r in checked_rows(catalog["定额库.csv"], ("库标识",), "CONVERSION_CATALOG")}
    quotas = {(r["库标识"], r["定额编号"]) for r in checked_rows(
        catalog["定额目录.csv"], ("库标识", "定额编号"), "CONVERSION_CATALOG")}
    issues, observations = Counter(), Counter()
    matched = {"scopeQuotaRows": 0, "actionsWithPublishedCondition": 0,
               "segmentsWithPublishedAction": 0, "replacementsWithPublishedCondition": 0}
    counts = {}

    def table(name):
        count = 0
        for row in checked_rows(files[PREFIX + name], HEADERS[name], "CONVERSION", exact=True):
            count += 1
            if row["发布状态"] not in (PUBLISHED, EXCLUDED):
                issues[name + ":UNRECOGNIZED_SOURCE_STATE"] += 1
            if row["发布状态"] == EXCLUDED and not row["未发布原因"].strip():
                issues[name + ":EXCLUSION_REASON_MISSING"] += 1
            yield row
        counts[name] = count
        if count == 0:
            issues[name + ":EMPTY_TABLE"] += 1

    # Each source table identifies its conditions/actions by Identifier (the documented
    # condition:<Identifier> option key and the action primary key). Foreign references
    # must also share the quota library; numeric source IDs are never substitutes.
    def index_row(index, library_by_id, row, field, name):
        identifier = row[field]
        if not identifier.strip():
            issues[name + ":EMPTY_IDENTIFIER"] += 1
        elif identifier in library_by_id:
            issues[name + ":DUPLICATE_IDENTIFIER"] += 1
        library_by_id[identifier] = row["库标识"]
        index[(row["库标识"], identifier)] = row["发布状态"]

    conditions, condition_library = {}, {}
    for row in table(CONDITIONS):
        if row["库标识"] not in libraries:
            issues["CONDITION_LIBRARY_MISSING"] += 1
        index_row(conditions, condition_library, row, "条件标识", CONDITIONS)
        published = row["发布状态"] == PUBLISHED
        if row["已解析"] != ("1" if published else "0"):
            issues["CONDITION_RESOLUTION_FLAG_MISMATCH"] += 1
        if row["发布状态"] == EXCLUDED:
            observations["excludedConditions"] += 1

    scoped_conditions, scope_keys, methods = set(), set(), set()
    for row in table(SCOPES):
        key = (row["库标识"], row["条件标识"])
        quota = (row["库标识"], row["定额编号"])
        if conditions.get(key) != PUBLISHED or row["发布状态"] != PUBLISHED:
            issues["SCOPE_REQUIRES_PUBLISHED_CONDITION"] += 1
        if quota not in quotas:
            issues["SCOPE_QUOTA_MISSING_IN_LIBRARY"] += 1
        if not row["展开方式"].strip():
            issues["SCOPE_EXPANSION_METHOD_MISSING"] += 1
        if (*key, quota[1]) in scope_keys:
            issues["DUPLICATE_CONDITION_QUOTA_SCOPE"] += 1
        if conditions.get(key) == PUBLISHED and row["发布状态"] == PUBLISHED and quota in quotas:
            scoped_conditions.add(key)
            matched["scopeQuotaRows"] += 1
        methods.add(row["展开方式"])
        scope_keys.add((*key, quota[1]))
    missing_scopes = sum(state == PUBLISHED and key not in scoped_conditions for key, state in conditions.items())
    if missing_scopes:
        issues["PUBLISHED_CONDITION_WITHOUT_VALID_SCOPE"] = missing_scopes

    actions, action_library = {}, {}
    missing_condition_keys, valid_actions, quarantine_candidates = set(), set(), {}
    cross_library_rows = 0
    for number, row in enumerate(table(ACTIONS), 1):
        library, condition_id, action_id = row["库标识"], row["条件标识"], row["动作标识"]
        parent = (library, condition_id)
        key = (library, action_id)
        parent_state = conditions.get(parent)
        exists = condition_id in condition_library
        index_row(actions, action_library, row, "动作标识", ACTIONS)
        # The source target can denote a resource category. Its exact code is retained.
        if not row["工料机编号"].strip():
            issues["ACTION_TARGET_EMPTY"] += 1
        if not condition_id.strip():
            issues["ACTION_CONDITION_IDENTIFIER_EMPTY"] += 1
        # 条件存在 records global Identifier existence. Use the library separately for eligibility.
        if row["条件存在"] != ("1" if exists else "0"):
            issues["ACTION_CONDITION_EXISTS_FLAG_MISMATCH"] += 1
        published_action = (row["发布状态"] == PUBLISHED and row["条件存在"] == "1"
                            and all(v.strip() for v in (action_id, condition_id, row["工料机编号"])))
        if parent_state is None and exists:
            cross_library_rows += 1
            other_parent = (condition_library[condition_id], condition_id)
            if (published_action and library in libraries and other_parent[0] in libraries
                    and other_parent in scoped_conditions):
                quarantine_candidates[key] = number
        elif parent_state == PUBLISHED:
            if row["发布状态"] != PUBLISHED:
                issues["ACTION_STATE_MISMATCH"] += 1
            if published_action and parent in scoped_conditions:
                valid_actions.add(key)
                matched["actionsWithPublishedCondition"] += 1
        elif row["发布状态"] != EXCLUDED:
            issues["ACTION_REQUIRES_EXCLUSION"] += 1
        elif parent_state == EXCLUDED:
            observations["excludedActionsWithExcludedCondition"] += 1
        else:
            missing_condition_keys.add(condition_id)
            observations["excludedActionsWithMissingCondition"] += 1

    quarantined_actions = set()
    pinned = manifest_sha256 == QUARANTINE_MANIFEST_SHA256
    if (pinned and cross_library_rows == len(quarantine_candidates) == EXPECTED_CROSS_LIBRARY_ACTIONS
            and not issues[CONDITIONS + ":DUPLICATE_IDENTIFIER"] and not issues[ACTIONS + ":DUPLICATE_IDENTIFIER"]):
        quarantined_actions = set(quarantine_candidates)
    elif cross_library_rows:
        issues["ACTION_CONDITION_LIBRARY_MISMATCH"] = cross_library_rows
    elif pinned:
        issues["EXPECTED_CROSS_LIBRARY_ACTIONS_MISSING"] = 1

    segment_types = Counter()
    dependent_segments = 0
    segment_rows = set()
    for number, row in enumerate(table(SEGMENTS), 1):
        # The CSV names this column 动作ID; its value references 动作标识, not the numeric 来源ID.
        parent = (row["库标识"], row["动作ID"])
        exists = parent in actions
        if row["动作存在"] != ("1" if exists else "0"):
            issues["SEGMENT_ACTION_EXISTS_FLAG_MISMATCH"] += 1
        if actions.get(parent) != PUBLISHED or row["发布状态"] != PUBLISHED:
            issues["SEGMENT_REQUIRES_PUBLISHED_ACTION"] += 1
        elif parent in quarantined_actions:
            dependent_segments += 1
            segment_rows.add(number)
        elif parent not in valid_actions:
            issues["SEGMENT_REQUIRES_VALID_ACTION_CHAIN"] += 1
        elif row["动作存在"] == "1":
            matched["segmentsWithPublishedAction"] += 1
        if row["分段类型"] in ("4", "5"):
            segment_types[row["分段类型"]] += 1
        else:
            issues["SEGMENT_TYPE_UNKNOWN"] += 1

    for row in table(REPLACEMENTS):
        parent = (row["库标识"], row["条件标识"])
        exists = parent in conditions
        if not row["替换标识"].strip():
            issues["REPLACEMENT_IDENTIFIER_EMPTY"] += 1
        if row["条件存在"] != ("1" if exists else "0"):
            issues["REPLACEMENT_CONDITION_EXISTS_FLAG_MISMATCH"] += 1
        if conditions.get(parent) != PUBLISHED or row["发布状态"] != PUBLISHED:
            issues["REPLACEMENT_REQUIRES_PUBLISHED_CONDITION"] += 1
        else:
            matched["replacementsWithPublishedCondition"] += 1

    if counts != expected:
        raise ValueError("GROUP30_ROW_COUNT_MISMATCH")
    status = "GROUP30_STRUCTURE_AUDITED"
    if issues:
        status = "GROUP30_RELATION_BLOCKED"
    elif quarantined_actions:
        status = "GROUP30_AUDITED_WITH_QUARANTINE"
        if quarantined_rows is not None:
            # Row positions are internal to staging and never enter the aggregate receipt.
            quarantined_rows.update((PREFIX + ACTIONS, n) for n in quarantine_candidates.values())
            quarantined_rows.update((PREFIX + SEGMENTS, n) for n in segment_rows)
    return {"status": status,
            "quarantine": {"actions": len(quarantined_actions), "dependentSegments": dependent_segments},
            "files": len(counts), "records": sum(counts.values()), "recordsByFile": counts,
            "conditionsWithValidScope": len(scoped_conditions), "distinctScopeMethods": len(methods),
            "distinctMissingActionConditions": len(missing_condition_keys), "segmentTypes": dict(segment_types),
            "references": matched, "observations": dict(observations), "issues": dict(issues),
            "databaseWritten": False, "adoptionAllowed": False, "calculationAllowed": False}
