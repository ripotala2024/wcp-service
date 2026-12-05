package org.jeecg.wcp.foundation.project.application;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.jeecg.wcp.foundation.project.domain.InputChange;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import wcp.calculation.AdjustmentReplay;

/** Read-only bridge from the fixed synthetic resource baseline to XS replay.
 * No adopted adjustment, input revision change, fee calculation or current-run publication. */
@Service
@Profile("wcp-foundation")
public class XSReferenceService {
    private final ProjectAccess access;
    private final ItemStore items;
    private final InputStore inputs;
    private static final String CONFIG="SYNTH-COASTAL-BUDGET-01", QUOTA="SYNTH-ARITH-001";
    private static final String RULE=InputChange.XS_RULE;
    private static final Map<String,String> RESOURCE=Map.of("LABOR","DEMO-LABOR","MATERIAL","DEMO-MATERIAL","MACHINE","DEMO-MACHINE");
    public XSReferenceService(ProjectAccess access,ItemStore items,InputStore inputs){
        this.access=access;this.items=items;this.inputs=inputs;
    }
    public record Factors(String quotaFactor,String laborFactor,String materialFactor,String machineFactor) {}
    public record Row(String instanceId,String kind,String resourceName,String unit,String originalConsumption,
                      String multiplier,String previewConsumption,String adoptedPrice) {}
    public record Preview(String mode,boolean issueAllowed,String sectionId,String itemId,String inputRevision,String configurationId,
                          String pricePlanVersionId,String ratePlanVersionId,String ruleVersion,Factors factors,List<Row> resources) {}
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Preview preview(String tenant,String section,String item,String expected,Factors raw){
        var scope=access.require(tenant,false);
        try{section=InputChange.uuid(section);item=InputChange.uuid(item);}catch(IllegalArgumentException ex){throw invalid();}
        if(expected==null||!expected.matches("0|[1-9][0-9]{0,17}")||raw==null)throw invalid();
        var factors=new Factors(factor(raw.quotaFactor()),factor(raw.laborFactor()),factor(raw.materialFactor()),factor(raw.machineFactor()));
        // The authorized header establishes the consistent snapshot before reading the item and its resources.
        var snapshot=inputs.read(scope.tenant(),scope.user(),section);
        if(!CONFIG.equals(snapshot.configurationId()))throw unavailable();
        if(!expected.equals(snapshot.inputRevision()))throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        final String target=item;
        var adopted=items.list(scope.tenant(),scope.user(),section).stream().filter(i->target.equals(i.id())).findFirst()
            .orElseThrow(()->new ProjectFailure(ProjectFailure.Kind.FORBIDDEN));
        if(!CONFIG.equals(adopted.configurationId())||!QUOTA.equals(adopted.quotaId()))throw unavailable();
        if(snapshot.resources().size()>AdjustmentReplay.MAX_RESOURCES)throw new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);
        var source=snapshot.resources().stream().filter(r->target.equals(r.itemId())).toList();
        if(source.size()!=3||!Set.copyOf(source.stream().map(InputStore.ResourceInput::kind).toList()).equals(RESOURCE.keySet())||
            source.stream().anyMatch(r->!RESOURCE.getOrDefault(r.kind(),"").equals(r.resourceId())))throw unavailable();
        var rows=replayRows(source,InputChange.factors(factors.quotaFactor(),factors.laborFactor(),factors.materialFactor(),factors.machineFactor()));
        return new Preview("SYNTHETIC_XS_PREVIEW_ONLY",false,section,item,expected,CONFIG,snapshot.pricePlanVersionId(),
            snapshot.ratePlanVersionId(),RULE,factors,List.copyOf(rows));
    }
    /** Pure bridge over the same frozen baseline for preview and adopted calculation. */
    public static List<Row> replayRows(List<InputStore.ResourceInput> source,InputChange.XsFactors factors){
        if(source.size()!=3||!Set.copyOf(source.stream().map(InputStore.ResourceInput::kind).toList()).equals(RESOURCE.keySet())||
            source.stream().anyMatch(r->!RESOURCE.getOrDefault(r.kind(),"").equals(r.resourceId())))throw unavailable();
        var baseline=source.stream().map(r->new AdjustmentReplay.Resource(r.id(),AdjustmentReplay.Role.valueOf(r.kind()),
            r.consumptionPerBasis(),r.adoptedPrice())).toList();
        AdjustmentReplay.Result replay;
        try{
            replay=AdjustmentReplay.replay(baseline,List.of(),new AdjustmentReplay.Coefficients("preview",RULE,
                factors.quotaFactor(),factors.laborFactor(),factors.materialFactor(),factors.machineFactor()));
        }catch(IllegalArgumentException ex){throw unavailable();}
        List<Row> rows=new ArrayList<>();
        for(int n=0;n<source.size();n++){
            var original=source.get(n);var state=replay.resources().get(n);var step=replay.steps().get(n);
            if(!original.id().equals(state.baseline().instanceId())||!original.id().equals(step.resourceInstanceId()))throw unavailable();
            rows.add(new Row(original.id(),original.kind(),original.name(),original.unit(),original.consumptionPerBasis(),
                step.operand(),state.effectiveConsumption(),original.adoptedPrice()));
        }
        return List.copyOf(rows);
    }
    private static String factor(String s){
        if(s==null||!s.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?"))throw invalid();
        return new BigDecimal(s).stripTrailingZeros().toPlainString();
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
