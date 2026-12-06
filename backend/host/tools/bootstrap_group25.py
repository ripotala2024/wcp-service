"""Read-only audit of the twelve calculation-supplement sources in import group 25."""
import bootstrap_concrete as concrete
import bootstrap_dredging as dredging
import bootstrap_precision as precision
import bootstrap_subclasses as subclasses
from bootstrap_ship_components import SHIP_PATH

SECTIONS = {"concrete": concrete, "dredging": dredging, "precision": precision, "subclasses": subclasses}
PATHS = frozenset({SHIP_PATH}).union(*(section.PATHS for section in SECTIONS.values()))


def audit(files, catalog, entries, ship_report):
    expected = {e["path"]: e["records"] for e in entries if e["path"] in PATHS}
    if set(files) != PATHS or set(expected) != PATHS:
        raise ValueError("GROUP_MEMBER_MISSING")
    sections = {"shipComponents": ship_report}
    if ship_report["records"] != expected[SHIP_PATH]:
        raise ValueError("GROUP_ROW_COUNT_MISMATCH")
    for name, section in SECTIONS.items():
        report = section.audit(files, catalog)
        counts = {p.rsplit("/", 1)[-1]: expected[p] for p in section.PATHS}
        if report["recordsByFile"] != counts or report["records"] != sum(counts.values()):
            raise ValueError("GROUP_ROW_COUNT_MISMATCH")
        sections[name] = report
    blocked = any(r["issues"] for r in sections.values())
    return {"status": "GROUP25_RELATION_BLOCKED" if blocked else "GROUP25_STRUCTURE_AUDITED",
            "files": len(expected), "records": sum(expected.values()), "sections": sections,
            "databaseWritten": False, "adoptionAllowed": False, "calculationAllowed": False}
