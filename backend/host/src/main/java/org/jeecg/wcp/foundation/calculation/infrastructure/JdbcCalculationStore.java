package org.jeecg.wcp.foundation.calculation.infrastructure;

import java.util.HashMap;
import java.math.BigDecimal;
import java.util.HashSet;
import org.jeecg.wcp.foundation.project.domain.InputChange;
import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.calculation.application.CalculationStore;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import wcp.calculation.SyntheticCalculator;

@Repository
@Profile("wcp-foundation")
public class JdbcCalculationStore implements CalculationStore {
    private final JdbcTemplate db;
    public JdbcCalculationStore(JdbcTemplate db) { this.db=db; }
    private static final RowMapper<Run> ROW=(rs,n)->new Run(rs.getString("id"),rs.getString("section_id"),rs.getString("input_revision"),
        rs.getString("configuration_id"),rs.getString("price_version_id"),rs.getString("rate_version_id"),rs.getString("quota_version"),
        rs.getString("resource_version"),rs.getString("rule_version"),rs.getString("engine_version"),rs.getString("build_id"),
        rs.getString("fee_code"),rs.getString("fee_state"),rs.getString("rate_value"),rs.getString("status"),rs.getString("direct_amount"),
        rs.getString("fee_amount"),rs.getString("unrounded_total"),rs.getString("total_amount"));
    private static final String SCOPED="""
        SELECT r.* FROM wcp_calc_run r JOIN wcp_section s ON s.tenant_id=r.tenant_id AND s.id=r.section_id
        JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
        WHERE r.tenant_id=? AND g.user_id=?
        """;
    @Override public Optional<Run> replay(int tenant,String user,String section,String command,String expected) {
        var found=db.query(SCOPED+" AND r.section_id=? AND r.user_id=? AND r.command_id=? FOR UPDATE",ROW,tenant,user,section,user,command);
        if(found.isEmpty()) return Optional.empty();
        var run=found.get(0);
        if(!expected.equals(run.inputRevision())) throw new ProjectFailure(ProjectFailure.Kind.COMMAND_CONFLICT);
        return Optional.of(run);
    }
    @Override public Run persist(int tenant,String user,String command,Run r,List<SyntheticCalculator.Item> items,SyntheticCalculator.Result result,List<FrozenXs> adjustments) {
        db.update("""
            INSERT INTO wcp_calc_run(id,tenant_id,section_id,user_id,command_id,input_revision,configuration_id,price_version_id,rate_version_id,
            quota_version,resource_version,rule_version,engine_version,build_id,fee_code,fee_state,rate_value,status,direct_amount,fee_amount,unrounded_total,total_amount)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,r.runId(),tenant,r.sectionId(),user,command,Long.parseLong(r.inputRevision()),r.configurationId(),r.pricePlanVersionId(),r.ratePlanVersionId(),
            r.quotaVersion(),r.resourceVersion(),r.ruleVersion(),r.engineVersion(),r.buildId(),r.feeCode(),r.feeState(),r.rate(),r.status(),r.direct(),r.fee(),r.unroundedTotal(),r.total());
        var itemResults=new HashMap<String,SyntheticCalculator.ItemResult>();
        var resourceResults=new HashMap<String,SyntheticCalculator.ResourceResult>();
        for(var item:result.items()) {
            itemResults.put(item.itemId(),item);
            for(var line:item.resources()) resourceResults.put(line.resourceId(),line);
        }
        for(var item:items) {
            var value=itemResults.get(item.id());
            db.update("INSERT INTO wcp_calc_item(run_id,item_id,quota_id,source_ref,unit,basis,quantity,factor,direct_amount) VALUES(?,?,?,?,?,?,?,?,?)",
                r.runId(),item.id(),item.quotaId(),item.sourceRef(),item.unit(),item.basis(),item.quantity(),value==null?null:value.factor(),value==null?null:value.direct());
            for(var line:item.resources()) {
                var amount=resourceResults.get(line.id());
                db.update("INSERT INTO wcp_calc_resource(run_id,item_id,instance_id,source_id,line_id,source_ref,unit,consumption,base_price,adopted_price,amount_quantity,amount) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                    r.runId(),item.id(),line.id(),line.sourceId(),line.lineId(),line.sourceRef(),line.unit(),line.consumption(),line.basePrice(),line.price(),
                    amount==null?null:amount.amountQuantity(),amount==null?null:amount.amount());
            }
        }
        for(var x:adjustments){
            var v=x.factors();
            db.update("""
                INSERT INTO wcp_calc_xs_item(run_id,item_id,adopted_revision,rule_version,quota_factor,labor_factor,material_factor,machine_factor)
                VALUES(?,?,?,?,?,?,?,?)
                """,r.runId(),x.itemId(),Long.parseLong(x.adoptedRevision()),x.ruleVersion(),new BigDecimal(v.quotaFactor()),
                new BigDecimal(v.laborFactor()),new BigDecimal(v.materialFactor()),new BigDecimal(v.machineFactor()));
            for(var row:x.resources())db.update("""
                INSERT INTO wcp_calc_xs_resource(run_id,item_id,instance_id,original_consumption,multiplier,effective_consumption)
                VALUES(?,?,?,?,?,?)
                """,r.runId(),x.itemId(),row.instanceId(),row.originalConsumption(),row.multiplier(),row.effectiveConsumption());
        }
        int seq=0;
        for(var issue:result.issues()) db.update("INSERT INTO wcp_calc_issue(run_id,seq,code,target_id) VALUES(?,?,?,?)",r.runId(),++seq,issue.code(),issue.targetId());
        // The locked revision and both adopted version IDs must still match at publication.
        int changed=db.update("""
            UPDATE wcp_section s JOIN wcp_section_adoption a ON a.tenant_id=s.tenant_id AND a.section_id=s.id
            JOIN wcp_section_plan_version p ON p.tenant_id=a.tenant_id AND p.section_id=a.section_id AND p.plan_kind='PRICE' AND p.revision=a.price_revision
            JOIN wcp_section_plan_version f ON f.tenant_id=a.tenant_id AND f.section_id=a.section_id AND f.plan_kind='RATE' AND f.revision=a.rate_revision
            SET s.calculation_state=? WHERE s.tenant_id=? AND s.id=? AND s.input_revision=? AND s.profile_version_id=? AND p.id=? AND f.id=?
            """,result.success()?"VALID":"FAILED",tenant,r.sectionId(),Long.parseLong(r.inputRevision()),r.configurationId(),r.pricePlanVersionId(),r.ratePlanVersionId());
        // Connector/J may report changed rows rather than matched rows for a same-state recalculation.
        if(changed!=1) {
            Integer matched=db.queryForObject("""
                SELECT COUNT(*) FROM wcp_section s JOIN wcp_section_adoption a ON a.tenant_id=s.tenant_id AND a.section_id=s.id
                JOIN wcp_section_plan_version p ON p.tenant_id=a.tenant_id AND p.section_id=a.section_id AND p.plan_kind='PRICE' AND p.revision=a.price_revision
                JOIN wcp_section_plan_version f ON f.tenant_id=a.tenant_id AND f.section_id=a.section_id AND f.plan_kind='RATE' AND f.revision=a.rate_revision
                WHERE s.tenant_id=? AND s.id=? AND s.input_revision=? AND s.profile_version_id=? AND p.id=? AND f.id=? AND s.calculation_state=?
                """,Integer.class,tenant,r.sectionId(),Long.parseLong(r.inputRevision()),r.configurationId(),r.pricePlanVersionId(),r.ratePlanVersionId(),result.success()?"VALID":"FAILED");
            if(!Integer.valueOf(1).equals(matched)) throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        }
        if(result.success()) db.update("INSERT INTO wcp_section_current_result(tenant_id,section_id,run_id) VALUES(?,?,?) ON DUPLICATE KEY UPDATE run_id=?",
            tenant,r.sectionId(),r.runId(),r.runId());
        return r;
    }
    @Override public List<View> list(int tenant,String user,String sectionId) {
        Integer allowed=db.queryForObject("""
            SELECT COUNT(*) FROM wcp_section s JOIN wcp_project_grant g
            ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
            WHERE s.tenant_id=? AND g.user_id=? AND s.id=?
            """,Integer.class,tenant,user,sectionId);
        if(!Integer.valueOf(1).equals(allowed)) throw new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);
        return db.query("""
            SELECT r.*,s.calculation_state,CASE WHEN c.run_id=r.id AND s.input_revision=r.input_revision
              AND s.calculation_state='VALID' THEN 1 ELSE 0 END AS is_current
            FROM wcp_calc_run r JOIN wcp_section s ON s.tenant_id=r.tenant_id AND s.id=r.section_id
            JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
            LEFT JOIN wcp_section_current_result c ON c.tenant_id=s.tenant_id AND c.section_id=s.id
            WHERE r.tenant_id=? AND g.user_id=? AND r.section_id=?
            ORDER BY is_current DESC,r.created_at DESC,r.id DESC LIMIT 100
            """,(rs,n)->new View(ROW.mapRow(rs,n),rs.getBoolean("is_current"),rs.getString("calculation_state")),tenant,user,sectionId);
    }
    @Override public View read(int tenant,String user,String runId) {
        var found=db.query(SCOPED+" AND r.id=?",ROW,tenant,user,runId);
        if(found.size()!=1) throw new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);
        Run r=found.get(0);
        var states=db.query("""
            SELECT s.calculation_state,CASE WHEN c.run_id=r.id AND s.input_revision=r.input_revision AND s.calculation_state='VALID' THEN 1 ELSE 0 END
            FROM wcp_calc_run r JOIN wcp_section s ON s.tenant_id=r.tenant_id AND s.id=r.section_id
            JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
            LEFT JOIN wcp_section_current_result c ON c.tenant_id=s.tenant_id AND c.section_id=s.id
            WHERE r.tenant_id=? AND g.user_id=? AND r.id=?
            """,(rs,n)->new View(r,rs.getBoolean(2),rs.getString(1)),tenant,user,runId);
        if(states.size()!=1) throw new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);
        return states.get(0);
    }
    @Override public Trace trace(int tenant,String user,String runId) {
        Run r=read(tenant,user,runId).run();
        var items=db.query("SELECT item_id,quota_id,source_ref,unit,basis,quantity,factor,direct_amount FROM wcp_calc_item WHERE run_id=? ORDER BY item_id",
            (rs,n)->new FrozenItem(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5),rs.getString(6),rs.getString(7),rs.getString(8)),runId);
        var resources=db.query("SELECT item_id,instance_id,source_id,line_id,source_ref,unit,consumption,base_price,adopted_price,amount_quantity,amount FROM wcp_calc_resource WHERE run_id=? ORDER BY item_id,line_id",
            (rs,n)->new FrozenResource(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5),rs.getString(6),rs.getString(7),rs.getString(8),rs.getString(9),rs.getString(10),rs.getString(11)),runId);
        var issues=db.query("SELECT code,target_id FROM wcp_calc_issue WHERE run_id=? ORDER BY seq",
            (rs,n)->new SyntheticCalculator.Issue(rs.getString(1),rs.getString(2)),runId);
        // Frozen XS records are read from the run, not today's adoption or standard library.
        var lines=db.query("""
            SELECT item_id,instance_id,original_consumption,multiplier,effective_consumption FROM wcp_calc_xs_resource
            WHERE run_id=? ORDER BY item_id,instance_id
            """,(rs,n)->new java.util.AbstractMap.SimpleImmutableEntry<>(rs.getString(1),
                new FrozenXsResource(rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5))),runId);
        var byItem=new HashMap<String,java.util.ArrayList<FrozenXsResource>>();
        for(var v:lines)byItem.computeIfAbsent(v.getKey(),k->new java.util.ArrayList<>()).add(v.getValue());
        var adjustments=db.query("""
            SELECT item_id,adopted_revision,rule_version,quota_factor,labor_factor,material_factor,machine_factor FROM wcp_calc_xs_item
            WHERE run_id=? ORDER BY item_id
            """,(rs,n)->new FrozenXs(rs.getString(1),rs.getString(2),rs.getString(3),
                new InputChange.XsFactors(decimal(rs.getBigDecimal(4)),decimal(rs.getBigDecimal(5)),decimal(rs.getBigDecimal(6)),decimal(rs.getBigDecimal(7))),
                List.copyOf(byItem.getOrDefault(rs.getString(1),new java.util.ArrayList<>()))),runId);
        if(!supportedSnapshot(r,resources,adjustments)||byItem.size()!=adjustments.size())
            throw new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);
        boolean xs=!adjustments.isEmpty();
        return new Trace(r,items,resources,issues,"quantity / basis","consumptionPerBasis * factor","amountQuantity * adoptedPrice",
            "ENABLED: sum(resource amounts) * rate; DISABLED: 0","direct + fee",
            r.engineVersion()+": exact intermediates, final scale 2 HALF_UP"+(xs?"; consumption is frozen effective XS consumption":""),List.copyOf(adjustments));
    }
    private static String decimal(BigDecimal d){return d.stripTrailingZeros().toPlainString();}
    private static boolean supportedSnapshot(Run r,List<FrozenResource> resources,List<FrozenXs> adjustments){
        if(!CalculationStore.supportedPair(r.ruleVersion(),r.engineVersion())||
            CalculationStore.XS_ENGINE.equals(r.engineVersion())!=(!adjustments.isEmpty()))return false;
        var ids=new HashSet<String>();
        for(var a:adjustments){
            if(!InputChange.XS_RULE.equals(a.ruleVersion())||Long.parseLong(a.adoptedRevision())>Long.parseLong(r.inputRevision())||
                a.resources().size()!=3||!ids.add(a.itemId()))return false;
            var matching=resources.stream().filter(v->a.itemId().equals(v.itemId())).toList();
            if(matching.size()!=3)return false;
            var seen=new HashSet<String>();
            for(var row:a.resources()){
                if(!seen.add(row.instanceId())||matching.stream().noneMatch(v->v.instanceId().equals(row.instanceId())&&
                    java.util.Objects.equals(v.consumptionPerBasis(),row.effectiveConsumption())))return false;
            }
        }
        return true;
    }
}
