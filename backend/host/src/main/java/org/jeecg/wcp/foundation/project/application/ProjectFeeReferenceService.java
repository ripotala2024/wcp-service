package org.jeecg.wcp.foundation.project.application;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.jeecg.wcp.foundation.calculation.application.CalculationStore;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import wcp.calculation.ProjectFeeReference;

/** Reference-only project arithmetic over an authorized immutable explicit-scope batch.
 * This is not a project template, adopted fee tree or current project price. */
@Service
@Profile("wcp-foundation")
public class ProjectFeeReferenceService {
    private final ProjectSummaryService summaries;
    public static final String MODE="SYNTHETIC_FEE_REFERENCE_ONLY";
    private static final String RULE="SYNTH-PROJECT-FEE-REFERENCE-1";
    public ProjectFeeReferenceService(ProjectSummaryService summaries){this.summaries=summaries;}
    public record Preview(String mode,boolean issueAllowed,String projectId,String batchId,String scopeHash,String ruleVersion,
                          int selectedCount,int unselectedCount,ProjectFeeReference.Result result) {}
    public Preview preview(String tenant,String project,String batch,Map<String,Object> raw){
        var frozen=summaries.frozen(tenant,project,batch);
        var header=frozen.header();
        var selected=new ArrayList<ProjectFeeReference.SelectedSection>();
        for(var m:frozen.members()){
            if(!"SYNTH-COASTAL-BUDGET-01".equals(m.configurationId())||!CalculationStore.supportedPair(m.ruleVersion(),m.engineVersion())||
                !decimal(m.total()))throw new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);
            selected.add(new ProjectFeeReference.SelectedSection(m.sectionId(),m.runId(),m.total()));
        }
        if(!raw.keySet().equals(Set.of("bNodes","reserveManual","reserveRate","inflation","interest","special"))||
            !(raw.get("bNodes") instanceof List<?> rows)||rows.isEmpty()||rows.size()>ProjectFeeReference.MAX_FEE_ROWS)throw invalid();
        var ids=new HashSet<String>();
        var nodes=new ArrayList<ProjectFeeReference.FeeNode>();
        for(Object row:rows)nodes.add(node(row,1,ids));
        var input=new ProjectFeeReference.Input(List.copyOf(selected),List.copyOf(nodes),optionalAmount(raw.get("reserveManual")),
            optionalRate(raw.get("reserveRate")),amount(raw.get("inflation")),amount(raw.get("interest")),amount(raw.get("special")));
        try{
            var result=ProjectFeeReference.calculate(input);
            if(result.issueAllowed()||!ProjectFeeReference.MODE.equals(result.mode())||
                new BigDecimal(result.selectedA().exact()).compareTo(new BigDecimal(header.selectedSectionTotal()))!=0)
                throw new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);
            return new Preview(MODE,false,header.projectId(),header.batchId(),header.scopeHash(),RULE,
                header.selectedCount(),header.unselectedCount(),result);
        }catch(IllegalArgumentException ex){throw invalid();}
    }
    private static ProjectFeeReference.FeeNode node(Object raw,int depth,Set<String> ids){
        if(depth>ProjectFeeReference.MAX_DEPTH||!(raw instanceof Map<?,?> m)||
            !m.keySet().equals(Set.of("id","manualAmount","aRate","children"))||
            !(m.get("id") instanceof String id)||!id.matches("[A-Za-z0-9_-]{1,80}")||
            !ids.add(id)||ids.size()>ProjectFeeReference.MAX_FEE_ROWS||!(m.get("children") instanceof List<?> children)||
            children.size()>ProjectFeeReference.MAX_FEE_ROWS)throw invalid();
        var nodes=new ArrayList<ProjectFeeReference.FeeNode>();
        for(Object child:children)nodes.add(node(child,depth+1,ids));
        return new ProjectFeeReference.FeeNode(id,optionalAmount(m.get("manualAmount")),optionalRate(m.get("aRate")),List.copyOf(nodes));
    }
    private static boolean decimal(String s){return s!=null&&s.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?");}
    private static String amount(Object raw){
        if(!(raw instanceof String s)||!decimal(s))throw invalid();
        return s;
    }
    private static String optionalAmount(Object raw){return raw==null?null:amount(raw);}
    private static String optionalRate(Object raw){
        if(raw==null)return null;
        String value=amount(raw);if(new BigDecimal(value).compareTo(BigDecimal.ONE)>0)throw invalid();
        return value;
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
}
