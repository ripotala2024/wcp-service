"""Authored 38-file fixture for the disposable all-source MySQL rehearsal."""
import csv
import importlib.util
import io
from pathlib import Path

import bootstrap_auxiliary as auxiliary
import bootstrap_conversion as conversion
import bootstrap_fee_basis as fees
import bootstrap_fee_rates as rates
import bootstrap_group25_scale_fixture as group25_scale
import bootstrap_reference_audit as reference


def fixture(name):
    path = Path(__file__).with_name("test-bootstrap-" + name + ".py")
    spec = importlib.util.spec_from_file_location("fixture_" + name.replace("-", "_"), path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


group25 = fixture("group25")
group30 = fixture("conversion")
group35 = fixture("auxiliary")
group40 = fixture("fee-basis")
group41 = fixture("fee-rates")
group90 = fixture("reference-audit")
SCALED_GROUP_COUNTS = {"group30Audit": 32720, "group35Audit": 3116, "group40Audit": 209,
                       "group41Audit": 3009, "group90Audit": 118, "diagnosticAudit": 42}


def expand(source, path, index, changes):
    """Append variants of an authored row, preserving the CSV header and every other field."""
    reader = csv.DictReader(io.StringIO(source[path].decode("utf-8"), newline=""))
    rows = list(reader)
    template = rows[index]
    rows.extend(dict(template, **fields) for fields in changes)
    source[path] = group25.csv_bytes(reader.fieldnames, rows)


def generated_sources(*, cross_library=False, scale=False):
    """Construct local bytes. cross_library adds known-invalid rows for negative tests."""
    source = {**group25.sources(), **group30.sources(), **group35.sources(),
              **group40.sources(), **group41.sources(), **group90.sources()}
    prefix = group25.PREFIX
    for name in ("定额库.csv", "定额章节.csv", "定额目录.csv"):
        expand(source, prefix + name, 0, [{"库标识": auxiliary.DREDGING_LIBRARY}])
    group90.extend_catalog(source)

    if cross_library:
        expand(source, prefix + "定额库.csv", 0, [{"库标识": "Q2"}])
        expand(source, prefix + conversion.ACTIONS, 0,
               ({"库标识": "Q2", "动作标识": f"cross-{i}"} for i in range(6)))
        expand(source, prefix + conversion.SEGMENTS, 0, [{"库标识": "Q2", "动作ID": "cross-0"}])

    if scale:
        # Each remaining group reaches its actual group row count using authored relations.
        expand(source, prefix + conversion.ACTIONS, 0,
               ({"动作标识": f"scale-action-{i}", "来源ID": str(i)} for i in range(32715)))
        expand(source, prefix + auxiliary.RULES, 0,
               ({"来源ID": f"scale-rule-{i}"} for i in range(3113)))
        expand(source, prefix + fees.ITEMS, 0,
               ({"费用标识": f"scale-fee-{i}", "上级费用标识": "F", "来源ID": f"scale-{i}"} for i in range(201)))
        expand(source, prefix + rates.CELLS, 0,
               ({"来源ID": f"scale-rate-{i}"} for i in range(3005)))
        expand(source, reference.DIAGNOSTIC_PATH, 0, ({"键": f"scale-key-{i}"} for i in range(41)))
        expand(source, reference.COMPONENTS, 0, ({"序号": str(i)} for i in range(2, 103)))
        # extend_catalog appended the coastal processing quota and its consumption at the end.
        for path, field in ((prefix + "定额目录.csv", "定额编号"), (prefix + "标准消耗.csv", "定额编号"),
                            (reference.PROCESSING, "子目编码")):
            expand(source, path, -1, ({field: str(i)} for i in range(30400, 30415)))
        extra_catalogs = {name: list(csv.DictReader(io.StringIO(source[prefix + name].decode(), newline="")))
                          for name in group25.core.SPEC}
        # The small catalog's 'child' belongs only to its own miniature subclass fixture.
        for resource in extra_catalogs["工料机.csv"]:
            resource["子类"] = ""
        source.update(group25_scale.catalog_and_supplement_sources(extra_catalogs))
    return source


def write_archive(path, sources):
    return group25.write_archive(path, sources, roles=reference.ROLES)


def synthetic_candidate(directory):
    path = Path(directory) / "synthetic-all-sources.zip"
    raw = write_archive(path, generated_sources(scale=True))
    inspected, files = group25.pre.inspect_all_candidate(path, raw)
    report = inspected[0]
    if (len(files) != 38 or report["status"] != "PREFLIGHT_PASS" or report["records"] != 152825
            or sum(report["catalogAudit"]["records"].values()) != 97866 or report["group25Audit"]["records"] != 15745
            or any(report[key]["records"] != count for key, count in SCALED_GROUP_COUNTS.items())):
        raise ValueError("SYNTHETIC_ALL_SOURCES_FIXTURE_MISMATCH")
    return inspected, files
