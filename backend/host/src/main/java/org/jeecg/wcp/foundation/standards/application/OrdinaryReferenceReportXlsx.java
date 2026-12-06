package org.jeecg.wcp.foundation.standards.application;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import wcp.calculation.RateCandidateReference.Key;
import org.jeecg.wcp.foundation.standards.application.OrdinaryReferenceRunService.Detail;

/** Frozen personal reference export only; no calculation, live lookup, official
 * template, formulas, workbook links or numeric conversion. Exact inline text. */
public final class OrdinaryReferenceReportXlsx {
    public static final String VERSION="WCP-ORDINARY-REFERENCE-XLSX-1";
    public static final String MIME="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public static final int MAX_BYTES=524288;
    private static final String XML="<?xml version=\"1.0\" encoding=\"UTF-8\"?>";
    private static final String NS="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private OrdinaryReferenceReportXlsx(){}

    public static byte[] write(Detail d){
        if(d==null||d.adoptionAllowed()||d.calculationAllowed()||d.issueAllowed()||d.replayed()
            ||d.preview().fee()==null||d.trace().fees().size()!=16)throw new IllegalArgumentException("REFERENCE_REPORT_SCOPE");
        var p=d.preview();var q=p.source().quota();var f=p.fee();var direct=p.direct();var h=d.run();
        var overview=new Sheet("运行概览","字段","冻结值");
        overview.row("声明","WCP 普通取费参考明细 — 非正式出具，不作为行业核价");
        overview.row("报表格式",VERSION);
        overview.row("运行ID",h.id());overview.row("来源类型",h.evidenceKind());overview.row("费率方式",d.rateOrigin());
        overview.row("冻结时间",h.createdAt());overview.row("执行器构建",h.executorRevision());
        overview.row("定额编号",q.id());overview.row("定额名称",q.name());overview.row("定额库",q.library());overview.row("章节",q.chapter());
        overview.row("配置",q.configurationId());overview.row("来源仓库",q.sourceRepository());overview.row("来源修订",q.sourceRevision());
        overview.row("定额源文件",q.sourceRef().file());overview.row("定额源行",q.sourceRef().sourceId());
        overview.row("定额原投影SHA256",q.payloadSha256());overview.row("定额视图SHA256",p.source().viewSha256());
        overview.row("场景SHA256",h.scenarioSha256());overview.row("规则计划SHA256",h.planSha256());overview.row("实际输入SHA256",d.inputSha256());
        overview.row("计划归档SHA256",d.planArtifactSha256());overview.row("输入归档SHA256",d.inputArtifactSha256());overview.row("回执SHA256",h.receiptSha256());
        overview.row("规则",f.rule());overview.row("单位",direct.unit());overview.row("基数",direct.basis());overview.row("工程量",direct.quantity());
        overview.row("数量倍率",direct.factor());overview.row("标准基价精确值",direct.standardBaseExact());
        overview.row("原基价伪行小计",direct.reportedBaseSubtotal());overview.row("标准基价差",direct.standardBaseDifference());
        overview.row("标准基价参考显示",direct.standardBaseReferenceDisplay());overview.row("有效基价 B",direct.effectiveBaseExact());
        overview.row("有效市场价 M",direct.effectiveMarketExact());overview.row("其他直接费",f.otherDirect());overview.row("企业管理费",f.management());
        overview.row("利润",f.profit());overview.row("社保及公积金",f.socialInsurance());overview.row("规费",f.regulatory());
        overview.row("税前",f.preTax());overview.row("增值税",f.vat());overview.row("参考合计",f.total());
        overview.row("金额精度",String.valueOf(f.steps().get(0).amountScale()));overview.row("参考舍入",f.steps().get(0).rounding());
        overview.row("行业单价","未提供 — 不推导");overview.row("正式报表","未提供 — 不可正式出具");
        overview.row("专项税及设备费","当前参考路径仅支持明确零输入，未提供独立行业输出");
        overview.row("采用允许","false");overview.row("正式计算允许","false");overview.row("出具允许","false");
        var evidence=d.sourceEvidence();
        if(evidence!=null){
            var ci=evidence.catalogIdentity();
            overview.row("费率源仓库",ci.repository());overview.row("费率源修订",ci.revision());
            overview.row("费率标准",ci.standardId());overview.row("费率组件",ci.componentVersion());
            overview.row("费率原投影SHA256",evidence.sourcePayloadSha256());overview.row("费率归档SHA256",evidence.catalogSha256());
            overview.row("选择策略",evidence.policyVersion());overview.row("选择证明SHA256",evidence.rateProofSha256());
        }

        var resources=new Sheet("资源明细","记录类型","耗量源文件","耗量源行","资源源文件","资源源行","类型源文件","类型源行",
            "资源库","资源编码","名称","单位","类型","标准耗量","标准基价","明确市场价","实际数量","基价金额","市场金额","原小计","排除原因");
        Map<String,wcp.calculation.DualPriceReference.Line> lines=new LinkedHashMap<>();
        for(var x:direct.lines())if(lines.putIfAbsent(x.sourceId(),x)!=null)throw new IllegalArgumentException("REFERENCE_REPORT_DUPLICATE_RESOURCE");
        for(var x:q.resources()){
            var line=lines.remove(x.consumptionSource().sourceId());
            if(line==null)throw new IllegalArgumentException("REFERENCE_REPORT_RESOURCE");
            resources.row("RESOURCE",x.consumptionSource().file(),x.consumptionSource().sourceId(),x.resourceSource().file(),x.resourceSource().sourceId(),
                x.typeSource().file(),x.typeSource().sourceId(),x.resourceLibrary(),x.resourceCode(),x.name(),x.unit(),line.kind().name(),
                line.consumptionPerBasis(),line.basePrice(),line.marketPrice(),line.amountQuantity(),line.baseAmount(),line.marketAmount(),x.reportedSubtotal(),null);
        }
        if(!lines.isEmpty())throw new IllegalArgumentException("REFERENCE_REPORT_RESOURCE");
        for(var x:q.excludedRows())resources.row("EXCLUDED",x.consumptionSource().file(),x.consumptionSource().sourceId(),
            x.resourceSource().file(),x.resourceSource().sourceId(),x.typeSource().file(),x.typeSource().sourceId(),
            x.resourceLibrary(),x.resourceCode(),x.name(),x.unit(),x.typeCode(),x.consumptionPerBasis(),x.basePrice(),
            null,null,null,null,x.reportedSubtotal(),x.reason());
        var fees=new Sheet("费用明细","费用代码","操作","依赖项","计取状态","原百分数","比例","基数","未舍入金额","参考金额","位数","舍入");
        for(var s:f.steps())fees.row(s.feeCode(),s.operation(),String.join(" | ",s.dependencies()),s.rateState(),s.percentage(),
            s.ratio(),s.base(),s.unrounded(),s.amount(),String.valueOf(s.amountScale()),s.rounding());

        var rates=new Sheet("费率来源","费用代码","选择类型","候选状态","审阅引用","候选SHA256","决策SHA256","源行",
            "原百分数","比例","请求标准","请求项目","请求费类","请求费率名","请求距离","请求地区","请求其他",
            "选中标准","选中项目","选中费类","选中费率名","选中距离","选中地区","选中其他");
        if(evidence!=null)for(var e:evidence.rates()){
            Key k=e.requested(),m=e.selected().key();
            rates.row(k.feeCode(),e.choice().name(),e.status().name(),e.reviewRef(),e.candidateSha256(),e.evidenceSha256(),
                e.selected().sourceId(),e.selected().percentage(),e.selected().ratio(),k.standardId(),k.rateProjectId(),k.feeType(),
                k.feeRateName(),k.distanceBand(),k.regionCode(),k.otherCondition(),m.standardId(),m.rateProjectId(),m.feeType(),
                m.feeRateName(),m.distanceBand(),m.regionCode(),m.otherCondition());
        }
        var nodes=new Sheet("节点追踪","节点ID","源定义ID","费用代码","原基数类型","审阅引用","操作","计取状态","基数","比例",
            "未舍入金额","参考金额","位数","舍入");
        var deps=new Sheet("实际依赖","节点ID","依赖ID","角色","实际值","来源引用","来源SHA256");
        var expressions=new Sheet("表达式追踪","节点ID","序号","操作","执行器","操作数1","操作数2","位数","舍入","结果");
        for(var t:d.trace().fees()){
            nodes.row(t.id(),t.sourceId(),t.feeCode(),t.baseType(),t.reviewRef(),t.operation(),t.rateDisposition(),t.basis(),t.ratio(),
                t.unrounded(),t.amount(),t.scale()==null?null:t.scale().toString(),t.rounding());
            for(var dep:t.dependencies())deps.row(t.id(),dep.id(),dep.role().name(),dep.decimal(),dep.evidenceRef(),dep.evidenceSha256());
            int i=0;
            for(var step:t.expressionSteps()){
                if(step.operands().size()>2)throw new IllegalArgumentException("REFERENCE_REPORT_EXPRESSION_OPERANDS");
                expressions.row(t.id(),Integer.toString(++i),step.operation(),step.executor(),
                    step.operands().isEmpty()?null:step.operands().get(0),step.operands().size()<2?null:step.operands().get(1),
                    step.scale()==null?null:step.scale().toString(),step.rounding(),step.result());
            }
        }
        return workbook(List.of(overview,resources,fees,rates,nodes,deps,expressions));
    }

    private static byte[] workbook(List<Sheet> sheets){
        var types=new StringBuilder(XML+"<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>");
        var book=new StringBuilder(XML+"<workbook xmlns=\""+NS+"\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><bookViews><workbookView/></bookViews><sheets>");
        var rel=new StringBuilder(XML+"<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">");
        for(int i=1;i<=sheets.size();i++){
            types.append("<Override PartName=\"/xl/worksheets/sheet").append(i).append(".xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>");
            book.append("<sheet name=\"").append(sheets.get(i-1).name).append("\" sheetId=\"").append(i).append("\" r:id=\"rId").append(i).append("\"/>");
            rel.append("<Relationship Id=\"rId").append(i).append("\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet").append(i).append(".xml\"/>");
        }
        try(var bytes=new ByteArrayOutputStream();var zip=new ZipOutputStream(bytes,StandardCharsets.UTF_8)){
            part(zip,"[Content_Types].xml",types.append("</Types>").toString());
            part(zip,"_rels/.rels",XML+"<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
            part(zip,"xl/workbook.xml",book.append("</sheets></workbook>").toString());
            part(zip,"xl/_rels/workbook.xml.rels",rel.append("</Relationships>").toString());
            for(int i=0;i<sheets.size();i++)part(zip,"xl/worksheets/sheet"+(i+1)+".xml",sheets.get(i).finish());
            zip.finish();byte[] output=bytes.toByteArray();
            if(output.length>MAX_BYTES)throw new IllegalArgumentException("REFERENCE_REPORT_LIMIT");
            return output;
        }catch(IOException e){throw new UncheckedIOException(e);}
    }
    private static void part(ZipOutputStream zip,String name,String content)throws IOException{
        var entry=new ZipEntry(name);entry.setTime(0);zip.putNextEntry(entry);
        zip.write(content.getBytes(StandardCharsets.UTF_8));zip.closeEntry();
    }
    private static final class Sheet {
        final String name;final StringBuilder xml;final int columns;int n=0;
        Sheet(String name,String... header){
            this.name=name;this.columns=header.length;
            xml=new StringBuilder(XML+"<worksheet xmlns=\""+NS+"\"><sheetViews><sheetView workbookViewId=\"0\"><pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/></sheetView></sheetViews><cols><col min=\"1\" max=\"1\" width=\"25\" customWidth=\"1\"/><col min=\"2\" max=\""+columns+"\" width=\"25\" customWidth=\"1\"/></cols><sheetData>");
            row(header);
        }
        void row(String... values){
            if(values.length!=columns||columns>26||++n>4096)throw new IllegalArgumentException("REFERENCE_REPORT_SHAPE");
            xml.append("<row r=\"").append(n).append("\">");
            for(int c=0;c<columns;c++){
                xml.append("<c r=\"").append((char)('A'+c)).append(n).append("\" t=\"inlineStr\"><is><t xml:space=\"preserve\">");
                escape(xml,values[c]);xml.append("</t></is></c>");
            }
            xml.append("</row>");
            if(xml.length()>2*1024*1024)throw new IllegalArgumentException("REFERENCE_REPORT_XML_LIMIT");
        }
        String finish(){return xml.append("</sheetData></worksheet>").toString();}
    }
    private static void escape(StringBuilder b,String text){
        if(text==null)return;
        if(text.length()>8192)throw new IllegalArgumentException("REFERENCE_REPORT_CELL_LIMIT");
        text.codePoints().forEach(cp->{
            switch(cp){
                case '&' -> b.append("&amp;");
                case '<' -> b.append("&lt;");
                case '>' -> b.append("&gt;");
                case 9,10 -> b.appendCodePoint(cp);
                case 13 -> b.append("&#13;");
                default -> {if((cp>=32&&cp<=0xD7FF)||(cp>=0xE000&&cp<=0xFFFD)||(cp>=0x10000&&cp<=0x10FFFF))b.appendCodePoint(cp);else throw new IllegalArgumentException("REFERENCE_REPORT_XML_CHARACTER");}
            }
        });
    }
}
