package org.jeecg.wcp.foundation.calculation.application;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.application.ProjectSummaryService;
import org.jeecg.wcp.foundation.project.domain.InputChange;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Explicit bounded scope, separate real workbooks, no recomputation or output persistence.
 * All reads join a single authorized RR snapshot. No partial archive is returned on failure. */
@Service
@Profile("wcp-foundation")
public class SyntheticBatchReportService {
    public static final int MAX_REPORTS=20;
    private static final int MAX_WORKBOOK_BYTES=8*1024*1024;
    private static final int MAX_ARCHIVE_BYTES=24*1024*1024;
    private final ProjectSummaryService summaries;
    private final CalculationService calculations;
    public SyntheticBatchReportService(ProjectSummaryService summaries,CalculationService calculations){
        this.summaries=summaries;this.calculations=calculations;
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public byte[] sections(String tenant,String project,Object raw){
        bounded(raw);
        // Validate complete project membership and current run IDs before any workbook.
        var preview=summaries.preview(tenant,project,raw);
        var entries=new ArrayList<Part>();
        for(var m:preview.members()){
            var trace=calculations.report(tenant,m.runId());
            var r=trace.run();
            if(!Objects.equals(m.sectionId(),r.sectionId())||!Objects.equals(m.runId(),r.runId())||
                !Objects.equals(m.inputRevision(),r.inputRevision())||!Objects.equals(m.configurationId(),r.configurationId())||
                !Objects.equals(m.pricePlanVersionId(),r.pricePlanVersionId())||!Objects.equals(m.ratePlanVersionId(),r.ratePlanVersionId())||
                !Objects.equals(m.quotaVersion(),r.quotaVersion())||!Objects.equals(m.resourceVersion(),r.resourceVersion())||
                !Objects.equals(m.ruleVersion(),r.ruleVersion())||!Objects.equals(m.engineVersion(),r.engineVersion())||
                !Objects.equals(m.buildId(),r.buildId())||!Objects.equals(m.total(),r.total()))throw unavailable();
            add(entries,"wcp-synthetic-"+r.runId()+".xlsx",SyntheticReportXlsx.write(trace));
        }
        return zip(entries);
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public byte[] frozenProjects(String tenant,String project,Object raw){
        var rows=bounded(raw);
        var ids=new ArrayList<String>();
        var seen=new HashSet<String>();
        for(Object value:rows){
            String id;
            try{id=InputChange.uuid(value);}catch(IllegalArgumentException ex){throw invalid();}
            if(!seen.add(id))throw invalid();
            ids.add(id);
        }
        // Read and authorize every batch; these may be historical and overlap.
        // Each workbook remains independent, never sum across batches.
        var entries=new ArrayList<Part>();
        for(String id:ids){
            var batch=summaries.frozen(tenant,project,id);
            if(!id.equals(batch.header().batchId()))throw unavailable();
            add(entries,"wcp-project-synthetic-"+id+".xlsx",SyntheticReportXlsx.writeProjectSummary(batch));
        }
        return zip(entries);
    }
    private record Part(String name,byte[] bytes) {}
    private static List<?> bounded(Object raw){
        if(!(raw instanceof List<?> rows)||rows.isEmpty())throw invalid();
        if(rows.size()>MAX_REPORTS)throw new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);
        return rows;
    }
    private static void add(List<Part> parts,String name,byte[] bytes){
        if(bytes.length>MAX_WORKBOOK_BYTES)throw limit();
        long size=bytes.length;
        for(var part:parts)size+=part.bytes().length;
        // Also bound uncompressed XLSX members, before allocating the outer ZIP.
        if(size>MAX_ARCHIVE_BYTES)throw limit();
        parts.add(new Part(String.format(Locale.ROOT,"%02d-",parts.size()+1)+name,bytes));
    }
    private static byte[] zip(List<Part> parts){
        try(var buffer=new ByteArrayOutputStream();var out=new ZipOutputStream(buffer,StandardCharsets.UTF_8)){
            // XLSX is already compressed. Avoid excessive duplicate compression.
            out.setLevel(0);
            for(var part:parts){
                var entry=new ZipEntry(part.name());entry.setTime(0);
                out.putNextEntry(entry);out.write(part.bytes());out.closeEntry();
            }
            out.finish();
            if(buffer.size()>MAX_ARCHIVE_BYTES)throw limit();
            return buffer.toByteArray();
        }catch(IOException ex){throw new UncheckedIOException(ex);}
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
    private static ProjectFailure limit(){return new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);}
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
