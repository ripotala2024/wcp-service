"""Authored full-size ZIP for the disposable rehearsal. No private input is read."""
import importlib.util
from itertools import chain
import json
from pathlib import Path
import tempfile

import bootstrap_concrete as concrete
import bootstrap_dredging as dredging
import bootstrap_precision as precision
import bootstrap_ship_components as ships
import bootstrap_subclasses as subclasses


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


fixture = load("scale_group25_fixture", "test-bootstrap-group25.py")
catalog_fixture = load("scale_catalog_fixture", "test-bootstrap-stage.py")
PREFIX = fixture.PREFIX
LEVEL, SHORE, PIPE, SWAP = (PREFIX + name for name in (dredging.LEVEL, dredging.SHORE, dredging.PIPE, dredging.VESSEL))
COUNTS = {precision.PROFILE: 1, precision.DEFAULTS: 3, precision.RESOURCE: 11, subclasses.PATH: 702,
          concrete.MIX: 7254, concrete.DISTANCE: 56, concrete.CHANGE: 35, ships.SHIP_PATH: 4015,
          LEVEL: 42, SHORE: 112, PIPE: 1440, SWAP: 2074}
COLUMNS = {
    **precision.HEADERS, **concrete.COLUMNS, subclasses.PATH: subclasses.FIELDS, ships.SHIP_PATH: ships.FIELDS,
    LEVEL: ("库标识", "工况级别", "定额系数", "客观影响时间率", "适用章节", "备注", "来源ID", "发布状态"),
    SHORE: ("库标识", "定额编号", "工料机库标识", "工料机编号", "调整类型", "额定岸管长度", "最小值", "最大值",
            "步进", "上限", "增加表达式", "备注", "来源ID", "发布状态", "未发布原因"),
    PIPE: ("库标识", "定额编号", "工料机库标识", "管线编号", "管线名称", "关联工料机编号", "消耗量", "备注",
           "来源ID", "发布状态", "未发布原因"),
    SWAP: ("工料机库标识", "调整类型", "原船机编号", "替换船机编号", "工况级别", "是否水下泵", "是否标准岸管",
           "备注", "来源ID", "发布状态"),
}
CORE_EXTRA_COLUMNS = {
    "定额目录.csv": ("工作内容说明", "费用类型", "子目类型", "是否显示", "排序"),
    "工料机.csv": ("子类", "毛重系数", "规格", "运输损耗率", "装卸损耗率", "采购保管费率", "是否主要材料",
               "小数位", "砂浆混凝土类型", "水胶比", "税率", "是否显示", "备注"),
    "标准消耗.csv": ("损耗率", "配合比", "土方比", "未发布原因"),
}
SYNTHETIC_WORK_DESCRIPTION = (
    "此栏是容量演练自动生成的非业务说明，仅用于扩大已映射目录行的原文载荷。"
    "读入时需要保留表头、中文、数字、逗号、引号和换行，回读时逐字节核对字段及摘要。\n"
    "同一候选重复导入时应核对已保存的原文。不同候选的说明属于各自版本，不能跨租户读取或覆盖既有行。"
    "测试数据中的编号用于检查关联，说明中的数字和标点不表示工程量、消耗量、材料价格或费用系数。\n"
    "批次包含多份独立的合成文件，工作内容说明来自测试程序，未引用实际工程、行业定额或客户数据。"
    "每行附带生成序号，方便定位合成样本的顺序。写入和读回只在一次性数据库中执行。\n"
    "数据库演练按记录数、完整字段和摘要校验结果。发生失败时应保留同一测试候选原有的禁用状态。"
    "此栏不参与取费、换算、舍入或报表计算。"
)


def catalog_and_supplement_sources(catalog_additions=None):
    core = catalog_fixture.scale_fixture()
    extras = catalog_additions or {}
    # Some synthetic groups need specifically named catalogs. Keep the original combined
    # catalog row count by dropping the same number of generated leaf consumption rows.
    added_count = sum(len(rows) for rows in extras.values())
    if added_count:
        del core["标准消耗.csv"][-added_count:]
    ids = [row["工料机库标识"] for row in core["工料机库.csv"]]
    resources = core["工料机.csv"]
    pools = {lib: [] for lib in ids}
    for i, row in enumerate(resources):
        pools[row["工料机库标识"]].append(row["工料机编号"])
        row["子类"] = f"sub-{i % 234}"
    types = core["工料机类型.csv"]
    quota_resources = {row["库标识"]: row["工料机库标识"] for row in core["定额库.csv"]}
    chapters = core["定额章节.csv"]
    quotas = core["定额目录.csv"]
    for i, quota in enumerate(quotas):
        quota["工作内容说明"] = f'合成样本 "{i:05d}"\n' + SYNTHETIC_WORK_DESCRIPTION
    source = {}
    for name, records in core.items():
        columns = fixture.core.SPEC[name] + fixture.core.REQUIRED[name] + ("发布状态",)
        columns += CORE_EXTRA_COLUMNS.get(name, ())
        source[PREFIX + name] = fixture.csv_bytes(columns, chain(records, extras.get(name, ())))

    def rows(path):
        for i in range(COUNTS[path]):
            row = {"来源ID": f"synthetic-{i}", "发布状态": "可发布"}
            if path == precision.PROFILE:
                row.update(方案编号="profile", 方案名称="Synthetic precision", 是否默认="1")
            elif path == precision.DEFAULTS:
                row.update(精度项编号=f"setting-{i}", 精度方案="profile", 默认位数="2", 显示位数="2", 编辑与计算位数="3")
            elif path == precision.RESOURCE:
                kind = types[i]
                row.update(工料机库标识=kind["工料机库标识"], 工料机类型=kind["类型编号"],
                           专业="Synthetic", 单价精度="2", 消耗量精度="3")
            elif path == subclasses.PATH:
                lib_index, child_index = i % len(ids), i // len(ids)
                parent = f"sub-{(child_index-1)//2}" if child_index else types[lib_index]["类型编号"]
                row.update(工料机库标识=ids[lib_index], 子类编号=f"sub-{child_index}", 上级子类编号=parent,
                           上级存在="1" if child_index else "0", 子类名称=f"Synthetic subclass {i}")
            elif path == concrete.MIX:
                mix = resources[i % 1264]
                lib = mix["工料机库标识"]
                component = pools[lib][(i // 1264 + i % 1264) % len(pools[lib])]
                row.update(工料机库标识=lib, 混凝土编号=mix["工料机编号"], 组成编号=component, 用量="0.0000000000000000001")
            elif path == concrete.DISTANCE:
                interval = i // 2
                row.update(工料机库标识=ids[0], 工料机编号=pools[ids[0]][interval % 3], 规格="Synthetic",
                           最小距离=str(interval), 最大距离=str(interval + 1), 系数=f"1.0{i % 2}", 备注=f"Synthetic {i}")
            elif path == concrete.CHANGE:
                row.update(工料机库标识=resources[i]["工料机库标识"], 工料机编号=resources[i]["工料机编号"],
                           变更类型=f"fixture-change-{i % 3}")
            elif path == ships.SHIP_PATH:
                row.update(工料机库标识=resources[i]["工料机库标识"], 船机编号=resources[i]["工料机编号"],
                           船机类型="Synthetic", 船机人工="1.00", 折旧费="0.000", 基价="1.00")
            elif path == LEVEL:
                chapter = chapters[i]
                row.update(库标识=chapter["库标识"], 适用章节=chapter["章节编号"], 工况级别=f"fixture-{i}",
                           客观影响时间率="synthetic 5%", 定额系数="1.000")
            elif path in (SHORE, PIPE):
                quota = quotas[i]
                lib = quota_resources[quota["库标识"]]
                code = pools[lib][i % len(pools[lib])]
                row.update(库标识=quota["库标识"], 工料机库标识=lib, 定额编号=quota["定额编号"])
                if path == SHORE:
                    row.update(工料机编号=code, 发布状态="待拆行", 定额编号=quota["定额编号"] + "," + quotas[i + 6]["定额编号"])
                else:
                    row.update(管线编号=code, 关联工料机编号=code, 消耗量="1.000")
                    if i >= COUNTS[PIPE] - 9:
                        row.update(发布状态="不参与计算", 未发布原因="synthetic missing quota", 定额编号=f"absent-{i % 3}")
            elif path == SWAP:
                selected = resources[i]
                lib = selected["工料机库标识"]
                row.update(工料机库标识=lib, 原船机编号=selected["工料机编号"], 替换船机编号=pools[lib][i % len(pools[lib])])
            yield row

    for path, columns in COLUMNS.items():
        source[path] = fixture.csv_bytes(columns, rows(path))
    return source


def generated_sources():
    source = catalog_and_supplement_sources()
    # These 19 generated files contribute only preflight metadata. They are never business catalog rows.
    quotient, remainder = divmod(39214, 19)
    for i in range(19):
        count = quotient + (i < remainder)
        source[f"synthetic/metadata/part-{i:02d}.csv"] = (
            "row,fixture\n" + "".join(f"{n},metadata-only\n" for n in range(1, count + 1))).encode()
    return source


def synthetic_candidate(directory):
    path = Path(directory) / "synthetic-group25-scale.zip"
    source = generated_sources()
    raw = fixture.write_archive(path, source)
    del source
    inspected, supplemental = fixture.pre.inspect_group25_candidate(path, raw)
    report, entries, _ = inspected
    actual = {e["path"]: e["records"] for e in entries if e["path"] in COUNTS}
    catalog = report["catalogAudit"]
    group = report["group25Audit"]
    if (actual != COUNTS or report["files"] != 38 or report["records"] != 152825
            or report["status"] != "PREFLIGHT_PASS" or catalog["status"] != "CATALOG_RELATION_PASS"
            or sum(catalog["records"].values()) != 97866 or group["status"] != "GROUP25_STRUCTURE_AUDITED"
            or group["records"] != 15745 or set(supplemental) != set(COUNTS)):
        raise ValueError("SYNTHETIC_SCALE_FIXTURE_MISMATCH")
    return inspected, supplemental


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        inspected, _ = synthetic_candidate(directory)
        report = inspected[0]
        core_count = sum(report["catalogAudit"]["records"].values())
        group_count = report["group25Audit"]["records"]
        print(json.dumps({"files": report["files"], "records": report["records"], "coreRecords": core_count,
                          "group25Records": group_count, "mappedRecords": core_count + group_count,
                          "status": report["status"]}))
