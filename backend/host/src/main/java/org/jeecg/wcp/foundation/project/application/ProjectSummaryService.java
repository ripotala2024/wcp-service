package org.jeecg.wcp.foundation.project.application;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.jeecg.wcp.foundation.project.domain.InputChange;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("wcp-foundation")
public class ProjectSummaryService {
    private static final int MAX_SECTIONS=100;
    private static final String MODE="SYNTHETIC_PREVIEW_ONLY";
    private static final String CONFIG="SYNTH-COASTAL-BUDGET-01";
    private final ProjectAccess access;
    private final ProjectSummaryStore store;

    private final SectionStore sections;
    private final ProjectSummaryBatchStore batches;
    public ProjectSummaryService(ProjectAccess access,ProjectSummaryStore store,SectionStore sections,ProjectSummaryBatchStore batches) {
        this.access=access; this.store=store; this.sections=sections; this.batches=batches;
    }

    public record Candidate(String sectionId,String sectionName,String inputRevision,String calculationState,
                            String availability,String runId,String configurationId,String pricePlanVersionId,
                            String ratePlanVersionId,String quotaVersion,String resourceVersion,String ruleVersion,String engineVersion,String buildId,String total) {}
    public record Candidates(String projectId,String projectName,String mode,boolean issueAllowed,List<Candidate> sections) {}
    public record Preview(String projectId,String projectName,String mode,boolean issueAllowed,int selectedCount,
                          int unselectedCount,String selectedSectionTotal,List<Candidate> members) {}

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Candidates candidates(String tenant,String project) {
        return load(access.require(tenant,false),id(project));
    }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Preview preview(String tenant,String project,Object rawMembers) {
        var scope=access.require(tenant,false);
        String projectId=id(project);
        return preview(scope,projectId,members(rawMembers));
    }

    private Preview preview(ProjectAccess.Scope scope,String projectId,LinkedHashMap<String,String> requested) {
        var snapshot=load(scope,projectId);
        Map<String,Candidate> byId=new LinkedHashMap<>();
        for(var row:snapshot.sections())byId.put(row.sectionId(),row);
        // Validate every selected scope before returning any amounts.
        for(String section:requested.keySet())if(!byId.containsKey(section))throw denied();
        List<Candidate> accepted=new ArrayList<>();
        BigDecimal total=BigDecimal.ZERO.setScale(2);
        for(var entry:requested.entrySet()){
            var row=byId.get(entry.getKey());
            if(!"READY".equals(row.availability()))throw unavailable();
            if(!entry.getValue().equals(row.runId()))throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
            total=total.add(new BigDecimal(row.total()));
            accepted.add(row);
        }
        // This sums persisted two-decimal synthetic section totals only. It is
        // not a project calculation, A/B/C/N/I rule, or a frozen report batch.
        return new Preview(projectId,snapshot.projectName(),MODE,false,accepted.size(),
            snapshot.sections().size()-accepted.size(),total.toPlainString(),List.copyOf(accepted));
    }

    /** Explicit selection only. A batch is an as-read snapshot, never a current project result.
     * Serialize command receipts under the existing authorized project/grant lock.
     */
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public ProjectSummaryBatchStore.Batch freeze(String tenant,String project,String command,Object rawMembers) {
        var scope=access.require(tenant,true);
        String projectId=id(project);
        if(command==null||!command.matches("[A-Za-z0-9_-]{1,80}"))throw invalid();
        var requested=members(rawMembers);
        String hash=scopeHash(projectId,requested);
        sections.lockAuthorizedBudgetProject(scope.tenant(),scope.user(),projectId);
        var prior=batches.findByCommand(scope.tenant(),scope.user(),projectId,command);
        if(prior.isPresent()){
            var batch=verified(prior.get());
            var stored=new LinkedHashMap<String,String>();
            for(var m:batch.members())stored.put(m.sectionId(),m.runId());
            if(!hash.equals(batch.header().scopeHash())||
                !new ArrayList<>(stored.entrySet()).equals(new ArrayList<>(requested.entrySet())))
                throw new ProjectFailure(ProjectFailure.Kind.COMMAND_CONFLICT);
            return batch;
        }
        return verified(batches.create(scope.tenant(),scope.user(),command,hash,preview(scope,projectId,requested)));
    }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public ProjectSummaryBatchStore.History history(String tenant,String project) {
        var scope=access.require(tenant,false);
        String projectId=id(project);
        store.project(scope.tenant(),scope.user(),projectId).orElseThrow(ProjectSummaryService::denied);
        var rows=batches.list(scope.tenant(),scope.user(),projectId,101);
        return new ProjectSummaryBatchStore.History(projectId,rows.size()>100,List.copyOf(rows.subList(0,Math.min(100,rows.size()))));
    }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public ProjectSummaryBatchStore.Batch frozen(String tenant,String project,String batch) {
        var scope=access.require(tenant,false);
        return verified(batches.read(scope.tenant(),scope.user(),id(project),id(batch)).orElseThrow(ProjectSummaryService::denied));
    }

    private static ProjectSummaryBatchStore.Batch verified(ProjectSummaryBatchStore.Batch batch) {
        var h=batch.header();
        var requested=new LinkedHashMap<String,String>();
        BigDecimal total=BigDecimal.ZERO.setScale(2);
        int order=0;
        for(var m:batch.members()){
            if(m.order()!=++order||requested.putIfAbsent(m.sectionId(),m.runId())!=null||
                m.total()==null||!m.total().matches("(0|[1-9][0-9]{0,124})\\.[0-9]{2}"))throw unavailable();
            total=total.add(new BigDecimal(m.total()));
        }
        if(order<1||order>MAX_SECTIONS||order!=h.selectedCount()||
            h.unselectedCount()<0||order+h.unselectedCount()>MAX_SECTIONS||
            !ProjectSummaryBatchStore.MODE.equals(h.mode())||h.issueAllowed()||
            !total.toPlainString().equals(h.selectedSectionTotal())||
            !scopeHash(h.projectId(),requested).equals(h.scopeHash()))throw unavailable();
        return batch;
    }

    private static String scopeHash(String project,Map<String,String> members) {
        var canonical=new StringBuilder("WCP-SUMMARY-SCOPE-1\n").append(project).append('\n');
        members.forEach((section,run)->canonical.append(section).append(':').append(run).append('\n'));
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(canonical.toString().getBytes(StandardCharsets.UTF_8)));}
        catch(NoSuchAlgorithmException impossible){throw new IllegalStateException(impossible);}
    }

    private Candidates load(ProjectAccess.Scope scope,String projectId) {
        var project=store.project(scope.tenant(),scope.user(),projectId).orElseThrow(ProjectSummaryService::denied);
        if(!"BUDGET".equals(project.stage()))throw unavailable();
        var rows=store.sections(scope.tenant(),scope.user(),projectId,MAX_SECTIONS+1);
        if(rows.size()>MAX_SECTIONS)throw new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);
        return new Candidates(projectId,project.name(),MODE,false,rows.stream().map(ProjectSummaryService::candidate).toList());
    }

    private static Candidate candidate(ProjectSummaryStore.Row r) {
        String reason;
        if(!"COASTAL".equals(r.professional())||!"BUDGET".equals(r.stage())||!CONFIG.equals(r.configurationId()))
            reason="UNSUPPORTED";
        else if(!"VALID".equals(r.calculationState()))
            reason=Set.of("NOT_CALCULATED","STALE","FAILED").contains(r.calculationState())?r.calculationState():"INCONSISTENT";
        else if(r.runId()==null||!"SUCCESS".equals(r.runStatus())||!r.inputRevision().equals(r.runRevision())||
            !r.configurationId().equals(r.runConfigurationId())||r.priceVersionId()==null||r.rateVersionId()==null||
            !Objects.equals(r.priceVersionId(),r.runPriceVersionId())||!Objects.equals(r.rateVersionId(),r.runRateVersionId())||
            !"SYNTH-QUOTA-1".equals(r.quotaVersion())||!"SYNTH-RESOURCE-1".equals(r.resourceVersion())||
            !org.jeecg.wcp.foundation.calculation.application.CalculationStore.supportedPair(r.ruleVersion(),r.engineVersion())||
            r.buildId()==null||!r.buildId().matches("[0-9a-f]{40}")||
            r.total()==null||!r.total().matches("(0|[1-9][0-9]{0,124})\\.[0-9]{2}"))
            reason="INCONSISTENT";
        else reason="READY";
        boolean ready="READY".equals(reason);
        return new Candidate(r.sectionId(),r.sectionName(),r.inputRevision(),r.calculationState(),reason,
            ready?r.runId():null,r.configurationId(),r.priceVersionId(),r.rateVersionId(),
            ready?r.quotaVersion():null,ready?r.resourceVersion():null,ready?r.ruleVersion():null,ready?r.engineVersion():null,ready?r.buildId():null,ready?r.total():null);
    }

    private static LinkedHashMap<String,String> members(Object raw) {
        if(!(raw instanceof List<?> list)||list.isEmpty()||list.size()>MAX_SECTIONS)throw invalid();
        var requested=new LinkedHashMap<String,String>();
        for(Object value:list){
            if(!(value instanceof Map<?,?> row)||!row.keySet().equals(Set.of("sectionId","runId"))||
                !(row.get("sectionId") instanceof String section)||!(row.get("runId") instanceof String run))throw invalid();
            if(requested.putIfAbsent(id(section),id(run))!=null)throw invalid();
        }
        return requested;
    }
    private static String id(String value) {
        try{return InputChange.uuid(value);}catch(IllegalArgumentException ex){throw invalid();}
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
    private static ProjectFailure denied(){return new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);}
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
