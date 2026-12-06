"""Group 25 ship/machinery composition. Audit source identities, never select a price."""
import csv
from collections import Counter
from decimal import Decimal
import io
import re

from bootstrap_catalog_audit import rows

SHIP_PATH = "发布数据/标准规则-v0/船机台班组成.csv"
FIELDS = (
    "工料机库标识", "船机编号", "船机类型", "特殊类型", "可变费用", "不变费用", "折旧费", "大修费",
    "经常修理费", "安拆费", "辅助设施费", "管理费", "一类费用税率", "船机人工", "重油", "柴油",
    "汽油", "煤气", "煤", "电", "水", "木柴", "基价", "航修费", "配套材料费", "车船税", "计算基价",
    "来源ID", "发布状态",
)
DECIMAL_TEXT = re.compile(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)")


def compare_prices(composition, resource):
    # Compare two independent source fields; neither is an adopted or recomputed price.
    if not DECIMAL_TEXT.fullmatch(composition) or not DECIMAL_TEXT.fullmatch(resource):
        return "notComparable"
    if composition == resource:
        return "sameText"
    if Decimal(composition) == Decimal(resource):
        return "sameDecimalDifferentText"
    return "differentDecimal"


def audit_components(data, resources):
    """Both inputs come from the same verified ZIP with an already validated core catalog."""
    prices = {(r["工料机库标识"], r["工料机编号"]): r["基价"]
              for _, r in rows(resources, "工料机.csv")}
    reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    header = reader.fieldnames or []
    if len(header) != len(FIELDS) or set(header) != set(FIELDS):
        raise ValueError("SHIP_COMPONENTS_HEADER_MISMATCH")

    ship_keys = set()
    source_keys = set()
    issues = Counter()
    blanks = Counter()
    comparisons = Counter()
    records = matched = 0
    for row in reader:
        if None in row or None in row.values():
            raise ValueError("SHIP_COMPONENTS_ROW_WIDTH")
        records += 1
        blanks.update(field for field in FIELDS if row[field] == "")
        library, ship, source = row["工料机库标识"], row["船机编号"], row["来源ID"]
        for identifier, seen, label in ((ship, ship_keys, "SHIP_KEY"), (source, source_keys, "SOURCE_KEY")):
            key = (library, identifier)
            if not library.strip() or not identifier.strip():
                issues["EMPTY_" + label] += 1
            elif key in seen:
                issues["DUPLICATE_" + label] += 1
            else:
                seen.add(key)
        if (library, ship) not in prices:
            issues["RESOURCE_REFERENCE_MISSING"] += 1
        else:
            matched += 1
            comparisons[compare_prices(row["基价"], prices[library, ship])] += 1

    if not records:
        issues["EMPTY_COMPOSITION"] += 1
    ship_codes = Counter(ship for _, ship in ship_keys)
    return {
        "status": "SHIP_COMPONENTS_RELATION_BLOCKED" if issues else "SHIP_COMPONENTS_RELATION_PASS",
        "sourcePath": SHIP_PATH, "records": records, "matchedResourceRows": matched,
        "libraries": len({library for library, _ in ship_keys}),
        "distinctLibraryShipKeys": len(ship_keys), "distinctLibrarySourceKeys": len(source_keys),
        "shipCodesInMultipleLibraries": sum(count > 1 for count in ship_codes.values()),
        "blankCellsByColumn": dict(blanks), "sourceBasePriceComparison": dict(comparisons),
        "issues": dict(issues), "adoptionAllowed": False, "calculationAllowed": False,
    }
