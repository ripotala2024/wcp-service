package org.jeecg.wcp.foundation.calculation.application;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.jeecg.wcp.foundation.project.application.ProjectSummaryBatchStore;

/** Bounded OOXML workbook from an authorized frozen run; never recompute values.
 * All cells are inline strings, including exact decimal text, to avoid Excel
 * rounding inputs beyond its numeric precision or interpreting source text as formulas. */
public final class SyntheticReportXlsx {
    private SyntheticReportXlsx() {}
    public static byte[] write(CalculationStore.Trace t) {
        var r=t.run();
        var sheet=new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><cols><col min=\"1\" max=\"1\" width=\"30\" customWidth=\"1\"/><col min=\"2\" max=\"11\" width=\"23\" customWidth=\"1\"/></cols><sheetData>");
        int n=1;
        row(sheet,n++,"WCP 合成单位工程计算明细","仅研发验证，不可正式出具");
        row(sheet,n++,"金额与数量为精确十进制文本","当前有效性为导出时快照，不保证日后仍有效");
        row(sheet,n++,"运行ID",r.runId());
        row(sheet,n++,"单位工程ID",r.sectionId());
        row(sheet,n++,"输入修订",r.inputRevision());
        row(sheet,n++,"配置版本",r.configurationId());
        row(sheet,n++,"价格方案版本",r.pricePlanVersionId());
        row(sheet,n++,"费率方案版本",r.ratePlanVersionId());
        row(sheet,n++,"定额版本",r.quotaVersion());
        row(sheet,n++,"资源版本",r.resourceVersion());
        row(sheet,n++,"规则版本",r.ruleVersion());
        row(sheet,n++,"引擎版本",r.engineVersion());
        row(sheet,n++,"构建版本",r.buildId());
        row(sheet,n++,"费用编码",r.feeCode(),"计取状态",r.feeState(),"费率",r.rate());
        row(sheet,n++,"直接费",r.direct(),"取费",r.fee(),"合计",r.total());
        row(sheet,n++,"舍入策略",t.roundingPolicy());
        row(sheet,n++,"子目ID","定额编号","来源","单位","基数","工程量","倍率","直接费");
        for(var i:t.items()) row(sheet,n++,i.itemId(),i.quotaId(),i.sourceRef(),i.unit(),i.basis(),i.quantity(),i.factor(),i.direct());
        row(sheet,n++,"资源实例ID","子目ID","资源来源ID","来源行ID","来源","单位",t.adjustments().isEmpty()?"标准消耗":"有效耗量","标准基价","采用价格","实际消耗","金额");
        for(var v:t.resources()) row(sheet,n++,v.instanceId(),v.itemId(),v.sourceId(),v.lineId(),v.sourceRef(),v.unit(),v.consumptionPerBasis(),v.basePrice(),v.adoptedPrice(),v.amountQuantity(),v.amount());
        if(!t.adjustments().isEmpty()){
            row(sheet,n++,"冻结换算子目ID","采用修订","换算规则","定额系数","人工系数","材料系数","船机系数");
            for(var a:t.adjustments())row(sheet,n++,a.itemId(),a.adoptedRevision(),a.ruleVersion(),
                a.factors().quotaFactor(),a.factors().laborFactor(),a.factors().materialFactor(),a.factors().machineFactor());
            row(sheet,n++,"换算子目ID","资源实例ID","原耗量","合并倍率","有效耗量");
            for(var a:t.adjustments())for(var v:a.resources())row(sheet,n++,a.itemId(),v.instanceId(),v.originalConsumption(),v.multiplier(),v.effectiveConsumption());
        }
        return workbook(sheet,"计算明细");
    }

    /** Exact frozen project scope only. No lookup of the mutable current result. */
    public static byte[] writeProjectSummary(ProjectSummaryBatchStore.Batch batch) {
        var h=batch.header();
        var sheet=new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><cols><col min=\"1\" max=\"1\" width=\"30\" customWidth=\"1\"/><col min=\"2\" max=\"14\" width=\"23\" customWidth=\"1\"/></cols><sheetData>");
        int n=1;
        row(sheet,n++,"WCP 合成项目第一部分工程费（所选范围）","仅研发验证，不可正式出具");
        row(sheet,n++,"历史冻结快照","非当前项目总造价；金额为精确十进制文本");
        row(sheet,n++,"批次ID",h.batchId());
        row(sheet,n++,"项目ID",h.projectId());
        row(sheet,n++,"项目名称",h.projectName());
        row(sheet,n++,"冻结时间",h.frozenAt());
        row(sheet,n++,"范围哈希",h.scopeHash());
        row(sheet,n++,"纳入工程数",Integer.toString(h.selectedCount()),"未纳入工程数",Integer.toString(h.unselectedCount()));
        row(sheet,n++,"所选工程费合计",h.selectedSectionTotal());
        row(sheet,n++,"序号","单位工程ID","单位工程名称","运行ID","输入修订","配置版本","价格方案版本","费率方案版本","定额版本","资源版本","规则版本","引擎版本","构建版本","工程费");
        for(var m:batch.members())row(sheet,n++,Integer.toString(m.order()),m.sectionId(),m.sectionName(),m.runId(),
            m.inputRevision(),m.configurationId(),m.pricePlanVersionId(),m.ratePlanVersionId(),m.quotaVersion(),
            m.resourceVersion(),m.ruleVersion(),m.engineVersion(),m.buildId(),m.total());
        return workbook(sheet,"项目所选工程费");
    }

    private static byte[] workbook(StringBuilder sheet,String sheetName) {
        sheet.append("</sheetData></worksheet>");
        try(var bytes=new ByteArrayOutputStream();var zip=new ZipOutputStream(bytes,StandardCharsets.UTF_8)) {
            part(zip,"[Content_Types].xml","<?xml version=\"1.0\" encoding=\"UTF-8\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/></Types>");
            part(zip,"_rels/.rels","<?xml version=\"1.0\" encoding=\"UTF-8\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
            part(zip,"xl/workbook.xml","<?xml version=\"1.0\" encoding=\"UTF-8\"?><workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheets><sheet name=\""+sheetName+"\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>");
            part(zip,"xl/_rels/workbook.xml.rels","<?xml version=\"1.0\" encoding=\"UTF-8\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/></Relationships>");
            part(zip,"xl/worksheets/sheet1.xml",sheet.toString());
            zip.finish();
            return bytes.toByteArray();
        }catch(IOException e){throw new UncheckedIOException(e);}
    }
    private static void part(ZipOutputStream zip,String name,String content)throws IOException {
        var entry=new ZipEntry(name);entry.setTime(0);zip.putNextEntry(entry);
        zip.write(content.getBytes(StandardCharsets.UTF_8));zip.closeEntry();
    }
    private static void row(StringBuilder b,int number,String... cells) {
        b.append("<row r=\"").append(number).append("\">");
        for(int c=0;c<cells.length;c++){
            b.append("<c r=\"").append((char)('A'+c)).append(number).append("\" t=\"inlineStr\"><is><t xml:space=\"preserve\">");
            xml(b,cells[c]);b.append("</t></is></c>");
        }
        b.append("</row>");
    }
    private static void xml(StringBuilder b,String value) {
        if(value==null)return;
        value.codePoints().forEach(cp->{
            switch(cp){
                case '&' -> b.append("&amp;");
                case '<' -> b.append("&lt;");
                case '>' -> b.append("&gt;");
                case 9,10,13 -> b.appendCodePoint(cp);
                default -> {if((cp>=32&&cp<=0xD7FF)||(cp>=0xE000&&cp<=0xFFFD)||(cp>=0x10000&&cp<=0x10FFFF))b.appendCodePoint(cp);else throw new IllegalArgumentException("Invalid report XML character");}
            }
        });
    }
}
