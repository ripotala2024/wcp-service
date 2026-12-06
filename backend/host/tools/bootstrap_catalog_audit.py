"""Candidate-only relationship audit; exact source keys, no pricing conversion."""
import csv
import io
from collections import Counter

SPEC = {
    "工料机库.csv": ("工料机库标识",),
    "定额库.csv": ("库标识",),
    "定额章节.csv": ("库标识", "章节编号"),
    "定额目录.csv": ("库标识", "定额编号"),
    "工料机类型.csv": ("工料机库标识", "类型编号"),
    "工料机.csv": ("工料机库标识", "工料机编号"),
    "标准消耗.csv": ("库标识", "定额编号", "来源ID"),
}
REQUIRED = {
    "工料机库.csv": ("库名称",),
    "定额库.csv": ("库名称", "工料机库标识"),
    "定额章节.csv": ("上级章节编号", "章节名称"),
    "定额目录.csv": ("章节编号", "定额名称", "定额单位", "定额基价", "来源ID"),
    "工料机类型.csv": ("上级类型编号", "类型名称", "来源ID"),
    "工料机.csv": ("名称", "单位", "类型", "基价", "来源ID"),
    "标准消耗.csv": ("工料机库标识", "工料机编号", "消耗量", "仅计量"),
}

def checked_rows(data, fields, code, *, exact=False):
    reader = csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    header = next(reader, [])
    if len(header) != len(set(header)) or not set(fields).issubset(header) or (exact and len(header) != len(fields)):
        raise ValueError(code + "_HEADER_MISMATCH")
    for values in reader:
        if len(values) != len(header):
            raise ValueError(code + "_ROW_WIDTH")
        yield dict(zip(header, values))

def rows(data, name):
    required = SPEC[name] + REQUIRED[name] + ("发布状态",)
    return enumerate(checked_rows(data, required, "CATALOG"), 1)

def audit(files):
    """Input bytes must already have passed pinned archive validation.
    Only aggregate diagnostics leave this function; all rows remain disabled."""
    indexes = {}
    counts = {}
    issues = Counter()
    for name, fields in SPEC.items():
        index = {}
        count = 0
        for number, row in rows(files[name], name):
            count += 1
            key = tuple(row[k] for k in fields)
            if any(not k or not k.strip() for k in key):
                issues[name + ":EMPTY_KEY"] += 1
            elif key in index:
                issues[name + ":DUPLICATE_KEY"] += 1
            else:
                index[key] = row
        indexes[name] = index
        counts[name] = count

    def ref(name, row, fields, target):
        key = tuple(row[f] for f in fields)
        if key not in indexes[target]:
            issues[name + ":MISSING_" + target] += 1

    def hierarchy(name, parent_field):
        index = indexes[name]
        parents = {}
        for key, row in index.items():
            parent = row[parent_field]
            if parent:
                other = (key[0], parent)
                if other not in index:
                    issues[name + ":MISSING_PARENT"] += 1
                else:
                    parents[key] = other
        done = set()
        for key in index:
            trail = set()
            current = key
            while current in parents and current not in done:
                if current in trail:
                    issues[name + ":PARENT_CYCLE"] += 1
                    break
                trail.add(current)
                current = parents[current]
            done.update(trail)

    for row in indexes["定额库.csv"].values():
        ref("定额库.csv", row, ("工料机库标识",), "工料机库.csv")
    for row in indexes["定额章节.csv"].values():
        ref("定额章节.csv", row, ("库标识",), "定额库.csv")
    hierarchy("定额章节.csv", "上级章节编号")
    for row in indexes["定额目录.csv"].values():
        ref("定额目录.csv", row, ("库标识", "章节编号"), "定额章节.csv")
    for row in indexes["工料机类型.csv"].values():
        ref("工料机类型.csv", row, ("工料机库标识",), "工料机库.csv")
    hierarchy("工料机类型.csv", "上级类型编号")
    for row in indexes["工料机.csv"].values():
        ref("工料机.csv", row, ("工料机库标识", "类型"), "工料机类型.csv")
    for row in indexes["标准消耗.csv"].values():
        ref("标准消耗.csv", row, ("库标识", "定额编号"), "定额目录.csv")
        ref("标准消耗.csv", row, ("工料机库标识", "工料机编号"), "工料机.csv")
        lib = indexes["定额库.csv"].get((row["库标识"],))
        if lib and lib["工料机库标识"] != row["工料机库标识"]:
            issues["标准消耗.csv:RESOURCE_LIBRARY_MISMATCH"] += 1
    return {"status": "CATALOG_RELATION_BLOCKED" if issues else "CATALOG_RELATION_PASS",
            "records": counts, "issues": dict(sorted(issues.items())),
            "adoptionAllowed": False, "calculationAllowed": False}
