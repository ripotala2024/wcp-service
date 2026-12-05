package org.jeecg.wcp.foundation.calculation.application;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import org.jeecg.wcp.foundation.project.application.*;
import org.jeecg.wcp.foundation.project.domain.InputChange;
import org.jeecg.wcp.foundation.standards.application.ConfigurationCatalog;
import org.jeecg.wcp.foundation.standards.application.QuotaCatalog;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import wcp.calculation.SyntheticCalculator;

@Service
@Profile("wcp-foundation")
public class CalculationService {
    private final ProjectAccess access;
    private final ItemStore items;
    private final InputStore inputs;
    private final ConfigurationCatalog configs;
    private final QuotaCatalog quotas;
    private final CalculationStore runs;
    private final SectionEditLeaseStore leases;
    public CalculationService(ProjectAccess access,ItemStore items,InputStore inputs,ConfigurationCatalog configs,QuotaCatalog quotas,CalculationStore runs,SectionEditLeaseStore leases) {
        this.access=access; this.items=items; this.inputs=inputs; this.configs=configs; this.quotas=quotas; this.runs=runs; this.leases=leases;
    }
    // Bounded synchronous run: section lock covers input capture, pure computation and atomic publication.
    // READ_COMMITTED avoids an earlier auth read establishing an old repeatable-read snapshot.
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public CalculationStore.Run calculate(String tenant,String section,String command,String expected,SectionEditLeaseStore.Proof proof) {
        var scope=access.require(tenant,true);
        section=id(section);
        if(command==null||!command.matches("[A-Za-z0-9_-]{1,80}")||expected==null||!expected.matches("0|[1-9][0-9]{0,17}")) throw invalid();
        var locked=items.lock(scope.tenant(),scope.user(),section);
        var replay=runs.replay(scope.tenant(),scope.user(),section,command,expected);
        if(replay.isPresent()) return replay.get();
        // A receipt replay is read-only; every new mutation requires the current lease.
        leases.requireCurrent(scope,section,proof);
        if(!expected.equals(locked.revision())) throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        var config=configs.find(locked.configurationId()).orElseThrow(CalculationService::unavailable);
        // calculationAllowed remains false for actual industry use. This exact synthetic route is not a release.
        if(!"SYNTH-COASTAL-BUDGET-01".equals(config.id())||!"SYNTHETIC".equals(config.evidenceKind())||
            !config.adoptionAllowed()||!"SYNTH-RULE-1".equals(config.ruleVersion())||
            !"SYNTH-QUOTA-1".equals(config.quotaVersion())||!"SYNTH-RESOURCE-1".equals(config.resourceVersion())) throw unavailable();
        var source=items.listForCalculation(scope.tenant(),scope.user(),section);
        if(source.size()>ItemStore.MAX_ITEMS) throw new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);
        var snapshot=inputs.read(scope.tenant(),scope.user(),section);
        if(!expected.equals(snapshot.inputRevision())||!config.id().equals(snapshot.configurationId())) throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        if(snapshot.resources().size()>300) throw new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);
        var grouped=new HashMap<String,List<InputStore.ResourceInput>>();
        for(var row:snapshot.resources()) grouped.computeIfAbsent(row.itemId(),key->new ArrayList<>()).add(row);
        List<SyntheticCalculator.Item> frozen=new ArrayList<>();
        for(var item:source) {
            var quota=quotas.find(config.id(),item.quotaId()).orElseThrow(CalculationService::unavailable);
            var standards=new HashMap<String,QuotaCatalog.Resource>();
            for(var row:quota.resources()) standards.put(row.lineId(),row);
            List<SyntheticCalculator.Resource> resources=new ArrayList<>();
            for(var row:grouped.getOrDefault(item.id(),List.of())) {
                var standard=standards.get(row.lineId());
                if(standard==null||!standard.resourceId().equals(row.resourceId())) throw unavailable();
                resources.add(new SyntheticCalculator.Resource(row.id(),row.resourceId(),row.lineId(),standard.sourceRef(),
                    row.unit(),row.consumptionPerBasis(),row.basePrice(),row.adoptedPrice()));
            }
            frozen.add(new SyntheticCalculator.Item(item.id(),item.quotaId(),quota.sourceRef(),quota.unit(),quota.basis(),item.quantity(),List.copyOf(resources)));
        }
        var fee=new SyntheticCalculator.Fee(snapshot.fee().feeCode(),snapshot.fee().state(),snapshot.fee().value());
        var result=SyntheticCalculator.calculate(frozen,fee);
        var run=new CalculationStore.Run(UUID.randomUUID().toString(),section,expected,config.id(),snapshot.pricePlanVersionId(),
            snapshot.ratePlanVersionId(),config.quotaVersion(),config.resourceVersion(),config.ruleVersion(),
            SyntheticCalculator.ENGINE_VERSION,wcp.calculation.BuildIdentity.ID,fee.code(),fee.state(),fee.rate(),
            result.success()?"SUCCESS":"FAILED",result.direct(),result.fee(),result.unroundedTotal(),result.total());
        return runs.persist(scope.tenant(),scope.user(),command,run,frozen,result);
    }
    @Transactional(readOnly=true)
    public List<CalculationStore.View> list(String tenant,String section) {
        var scope=access.require(tenant,false); return runs.list(scope.tenant(),scope.user(),id(section));
    }
    @Transactional(readOnly=true)
    public CalculationStore.View read(String tenant,String run) {
        var scope=access.require(tenant,false); return runs.read(scope.tenant(),scope.user(),id(run));
    }
    @Transactional(readOnly=true)
    public CalculationStore.Trace trace(String tenant,String run) {
        var scope=access.require(tenant,false); return runs.trace(scope.tenant(),scope.user(),id(run));
    }
    /** A bounded report of the current persisted synthetic run as of this DB snapshot. */
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public CalculationStore.Trace report(String tenant,String run) {
        var scope=access.require(tenant,false);
        var key=id(run);
        var view=runs.read(scope.tenant(),scope.user(),key);
        if(!view.current()||!"SUCCESS".equals(view.run().status())||
            !"SYNTH-COASTAL-BUDGET-01".equals(view.run().configurationId())) throw unavailable();
        return runs.trace(scope.tenant(),scope.user(),key);
    }
    private static String id(String s) {
        try { return InputChange.uuid(s); } catch(IllegalArgumentException e) { throw invalid(); }
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
