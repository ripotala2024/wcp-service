#!/usr/bin/env python3
"""Independently read the actual reference OOXML bytes and compare every row
to the actual frozen API detail. No calculation, no official report template."""
import base64
import hashlib
import io
import json
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"
VERSION = "WCP-ORDINARY-REFERENCE-XLSX-1"
SHEETS = ["运行概览", "资源明细", "费用明细", "费率来源", "节点追踪", "实际依赖", "表达式追踪"]
LIMIT = 524288
def need(ok, code):
    if not ok:
        raise ValueError(code)
def val(x):
    return "" if x is None else str(x)
def row(*values):
    return [val(x) for x in values]
def fields(x, names):
    return [x[k] for k in names.split()]
def expected(d):
    p, h, ev = d["preview"], d["run"], d["sourceEvidence"]
    q, direct, f = p["source"]["quota"], p["direct"], p["fee"]
    need(d["replayed"] is False and not any(d[k] for k in ("adoptionAllowed","calculationAllowed","issueAllowed")), "REFERENCE_SCOPE")
    pairs = [
      ("声明","WCP 普通取费参考明细 — 非正式出具，不作为行业核价"),("报表格式",VERSION),
      ("运行ID",h["id"]),("来源类型",h["evidenceKind"]),("费率方式",d["rateOrigin"]),("冻结时间",h["createdAt"]),("执行器构建",h["executorRevision"]),
      ("定额编号",q["id"]),("定额名称",q["name"]),("定额库",q["library"]),("章节",q["chapter"]),("配置",q["configurationId"]),
      ("来源仓库",q["sourceRepository"]),("来源修订",q["sourceRevision"]),("定额源文件",q["sourceRef"]["file"]),("定额源行",q["sourceRef"]["sourceId"]),
      ("定额原投影SHA256",q["payloadSha256"]),("定额视图SHA256",p["source"]["viewSha256"]),
      ("场景SHA256",h["scenarioSha256"]),("规则计划SHA256",h["planSha256"]),("实际输入SHA256",d["inputSha256"]),
      ("计划归档SHA256",d["planArtifactSha256"]),("输入归档SHA256",d["inputArtifactSha256"]),("回执SHA256",h["receiptSha256"]),
      ("规则",f["rule"])]
    pairs += list(zip(["单位","基数","工程量","数量倍率","标准基价精确值","原基价伪行小计","标准基价差","标准基价参考显示","有效基价 B","有效市场价 M"],
        fields(direct,"unit basis quantity factor standardBaseExact reportedBaseSubtotal standardBaseDifference standardBaseReferenceDisplay effectiveBaseExact effectiveMarketExact")))
    pairs += list(zip(["其他直接费","企业管理费","利润","社保及公积金","规费","税前","增值税","参考合计"],
        fields(f,"otherDirect management profit socialInsurance regulatory preTax vat total")))
    pairs += [("金额精度",f["steps"][0]["amountScale"]),("参考舍入",f["steps"][0]["rounding"]),("行业单价","未提供 — 不推导"),
       ("正式报表","未提供 — 不可正式出具"),("专项税及设备费","当前参考路径仅支持明确零输入，未提供独立行业输出"),
       ("采用允许","false"),("正式计算允许","false"),("出具允许","false")]
    if ev:
        pairs += list(zip(["费率源仓库","费率源修订","费率标准","费率组件"],fields(ev["catalogIdentity"],"repository revision standardId componentVersion")))
        pairs += list(zip(["费率原投影SHA256","费率归档SHA256","选择策略","选择证明SHA256"],
                         fields(ev,"sourcePayloadSha256 catalogSha256 policyVersion rateProofSha256")))
    overview=[row("字段","冻结值")]+[row(*p) for p in pairs]
    resources=[row(*"记录类型 耗量源文件 耗量源行 资源源文件 资源源行 类型源文件 类型源行 资源库 资源编码 名称 单位 类型 标准耗量 标准基价 明确市场价 实际数量 基价金额 市场金额 原小计 排除原因".split())]
    lines={v["sourceId"]:v for v in direct["lines"]}
    for kind, rows in [("RESOURCE",q["resources"]),("EXCLUDED",q["excludedRows"])]:
        for r in rows:
            source=[z for k in ("consumptionSource","resourceSource","typeSource") for z in fields(r[k],"file sourceId")]
            desc=fields(r,"resourceLibrary resourceCode name unit")
            if kind=="RESOURCE":
                tail=fields(lines.pop(r["consumptionSource"]["sourceId"]),"kind consumptionPerBasis basePrice marketPrice amountQuantity baseAmount marketAmount")+[r["reportedSubtotal"],None]
            else:
                tail=fields(r,"typeCode consumptionPerBasis basePrice")+[None]*4+fields(r,"reportedSubtotal reason")
            resources.append(row(kind,*source,*desc,*tail))
    need(not lines,"REFERENCE_RESOURCE_SCOPE")
    fees=[row(*"费用代码 操作 依赖项 计取状态 原百分数 比例 基数 未舍入金额 参考金额 位数 舍入".split())]
    for s in f["steps"]:
        fees.append(row(s["feeCode"],s["operation"]," | ".join(s["dependencies"]),*fields(s,"rateState percentage ratio base unrounded amount amountScale rounding")))
    rates=[row(*"费用代码 选择类型 候选状态 审阅引用 候选SHA256 决策SHA256 源行 原百分数 比例 请求标准 请求项目 请求费类 请求费率名 请求距离 请求地区 请求其他 选中标准 选中项目 选中费类 选中费率名 选中距离 选中地区 选中其他".split())]
    keys="standardId rateProjectId feeType feeRateName distanceBand regionCode otherCondition"
    if ev:
        for e in ev["rates"]:
            rates.append(row(e["requested"]["feeCode"],*fields(e,"choice status reviewRef candidateSha256 evidenceSha256"),
                             *fields(e["selected"],"sourceId percentage ratio"),*fields(e["requested"],keys),*fields(e["selected"]["key"],keys)))
    nodes=[row(*"节点ID 源定义ID 费用代码 原基数类型 审阅引用 操作 计取状态 基数 比例 未舍入金额 参考金额 位数 舍入".split())]
    deps=[row(*"节点ID 依赖ID 角色 实际值 来源引用 来源SHA256".split())]
    expr=[row(*"节点ID 序号 操作 执行器 操作数1 操作数2 位数 舍入 结果".split())]
    for t in d["trace"]["fees"]:
        nodes.append(row(*fields(t,"id sourceId feeCode baseType reviewRef operation rateDisposition basis ratio unrounded amount scale rounding")))
        deps.extend(row(t["id"],*fields(x,"id role decimal evidenceRef evidenceSha256")) for x in t["dependencies"])
        for i,x in enumerate(t["expressionSteps"],1):
            operands=x["operands"]+[None]*(2-len(x["operands"]))
            expr.append(row(t["id"],i,x["operation"],x["executor"],*operands,*fields(x,"scale rounding result")))
    return [overview,resources,fees,rates,nodes,deps,expr]
def verify(raw, d, digest):
    need(0<len(raw)<=LIMIT and hashlib.sha256(raw).hexdigest()==digest,"REFERENCE_REPORT_DIGEST")
    names=["[Content_Types].xml","_rels/.rels","xl/workbook.xml","xl/_rels/workbook.xml.rels"]+[
        f"xl/worksheets/sheet{i}.xml" for i in range(1,8)]
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        need(z.namelist()==names and all(i.file_size<=2*1024*1024 for i in z.infolist())
             and sum(i.file_size for i in z.infolist())<=8*1024*1024,"REFERENCE_REPORT_PARTS")
        def xml(name):
            data=z.read(name)
            need(b"<!DOCTYPE" not in data and b"<!ENTITY" not in data,"REFERENCE_REPORT_XML")
            return ET.fromstring(data)
        book=xml("xl/workbook.xml")
        need([x.attrib["name"] for x in book.findall(NS+"sheets/"+NS+"sheet")]==SHEETS,"REFERENCE_REPORT_SHEETS")
        for name in ("_rels/.rels","xl/_rels/workbook.xml.rels"):
            need(all(r.get("TargetMode") is None for r in xml(name).findall(REL+"Relationship")),"REFERENCE_REPORT_EXTERNAL_LINK")
        want=expected(d)
        total=0
        for i, w in enumerate(want,1):
            sh=xml(f"xl/worksheets/sheet{i}.xml")
            need(not sh.findall(".//"+NS+"f"),"REFERENCE_REPORT_FORMULA")
            actual=[]
            for n, r in enumerate(sh.findall(NS+"sheetData/"+NS+"row"),1):
                need(r.attrib["r"]==str(n),"REFERENCE_REPORT_ROW_ORDER")
                values=[]
                for j,c in enumerate(r.findall(NS+"c")):
                    need(c.attrib=={"r":chr(65+j)+str(n),"t":"inlineStr"},"REFERENCE_REPORT_CELL_TYPE")
                    values.append(c.findtext(NS+"is/"+NS+"t",default=""))
                actual.append(values)
            need(actual==w,"REFERENCE_REPORT_ROW_DIFFERENCE")
            total+=len(actual)
    return {"status":"REFERENCE_REPORT_ROWS_MATCH_ONLY","sheetCount":7,"rowCount":total,"industryAcceptance":False,"officialReportProduced":False}
def main():
    try:
        raw=sys.stdin.buffer.read(2*1024*1024+1)
        need(len(raw)<=2*1024*1024,"REFERENCE_REPORT_INPUT_LIMIT")
        payload=json.loads(raw)
        need(set(payload)=={"base64","sha256","detail"},"REFERENCE_REPORT_INPUT")
        data=base64.b64decode(payload["base64"],validate=True)
        print(json.dumps(verify(data,payload["detail"],payload["sha256"])))
        return 0
    except Exception as e:
        print(json.dumps({"status":"BLOCKED","code":str(e) if isinstance(e,ValueError) and str(e).startswith("REFERENCE_REPORT_") else "REFERENCE_REPORT_CHECK_FAILED"}))
        return 1
if __name__=="__main__":
    raise SystemExit(main())
