package org.jeecg.wcp.foundation.project.infrastructure;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jeecg.wcp.foundation.project.application.InputStore;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.domain.InputChange;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcInputStore implements InputStore {
    private final JdbcTemplate db;
    public JdbcInputStore(JdbcTemplate db) { this.db=db; }
    private record Header(String revision,String config,long price,long rate,String priceId,String rateId,String state) {}
    private Header header(int tenant,String user,String section,boolean lock) {
        var rows=db.query("""
            SELECT s.input_revision,s.profile_version_id,a.price_revision,a.rate_revision,p.id,r.id,s.calculation_state
            FROM wcp_section s JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
            JOIN wcp_section_adoption a ON a.tenant_id=s.tenant_id AND a.section_id=s.id
            JOIN wcp_section_plan_version p ON p.tenant_id=a.tenant_id AND p.section_id=a.section_id AND p.plan_kind='PRICE' AND p.revision=a.price_revision
            JOIN wcp_section_plan_version r ON r.tenant_id=a.tenant_id AND r.section_id=a.section_id AND r.plan_kind='RATE' AND r.revision=a.rate_revision
            WHERE s.tenant_id=? AND g.user_id=? AND s.id=?
            """+(lock?" FOR UPDATE":""),(rs,n)->new Header(rs.getString(1),rs.getString(2),rs.getLong(3),rs.getLong(4),
            rs.getString(5),rs.getString(6),rs.getString(7)),tenant,user,section);
        if(rows.size()!=1) throw new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);
        return rows.get(0);
    }
    private static String decimal(BigDecimal d) { return d==null?null:d.stripTrailingZeros().toPlainString(); }
    @Override public Snapshot read(int tenant,String user,String section) {
        Header h=header(tenant,user,section,false);
        var resources=db.query("""
            SELECT i.id,i.item_id,i.line_no,r.id,r.name,r.resource_kind,r.unit,c.consumption,r.base_price,p.price
            FROM wcp_resource_instance i JOIN wcp_quota_consumption c ON c.profile_version_id=i.profile_version_id AND c.quota_id=i.quota_id AND c.line_no=i.line_no
            JOIN wcp_resource r ON r.profile_version_id=c.profile_version_id AND r.id=c.resource_id
            JOIN wcp_section s ON s.tenant_id=i.tenant_id AND s.id=i.section_id
            JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
            LEFT JOIN wcp_price_input p ON p.tenant_id=i.tenant_id AND p.section_id=i.section_id AND p.resource_instance_id=i.id AND p.plan_revision=?
            WHERE i.tenant_id=? AND i.section_id=? AND g.user_id=? ORDER BY i.item_id,i.line_no
            """,(rs,n)->new ResourceInput(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5),rs.getString(6),
            rs.getString(7),decimal(rs.getBigDecimal(8)),decimal(rs.getBigDecimal(9)),decimal(rs.getBigDecimal(10))),h.price(),tenant,section,user);
        var fees=db.query("SELECT fee_code,selection_state,rate FROM wcp_rate_input WHERE tenant_id=? AND section_id=? AND plan_revision=? AND fee_code='FEE-DEMO'",
            (rs,n)->new RateInput(rs.getString(1),rs.getString(2),decimal(rs.getBigDecimal(3))),tenant,section,h.rate());
        var adjustments=db.query("""
            SELECT x.item_id,x.adopted_revision,x.rule_version,x.quota_factor,x.labor_factor,x.material_factor,x.machine_factor
              FROM wcp_item_xs_input x JOIN wcp_section s ON s.tenant_id=x.tenant_id AND s.id=x.section_id
              JOIN wcp_project_grant g ON g.tenant_id=s.tenant_id AND g.project_id=s.project_id
             WHERE x.tenant_id=? AND x.section_id=? AND g.user_id=? ORDER BY x.item_id LIMIT 101
            """,(rs,n)->new XsInput(rs.getString(1),rs.getString(2),rs.getString(3),
                new InputChange.XsFactors(decimal(rs.getBigDecimal(4)),decimal(rs.getBigDecimal(5)),decimal(rs.getBigDecimal(6)),decimal(rs.getBigDecimal(7)))),tenant,section,user);
        if(adjustments.size()>100)throw new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);
        return new Snapshot(section,h.revision(),h.config(),h.priceId(),h.rateId(),resources,
            fees.isEmpty()?new RateInput("FEE-DEMO","MISSING",null):fees.get(0),List.copyOf(adjustments));
    }
    private String planId(int tenant,String section,String kind,long revision) {
        return db.queryForObject("SELECT id FROM wcp_section_plan_version WHERE tenant_id=? AND section_id=? AND plan_kind=? AND revision=? FOR UPDATE",
            String.class,tenant,section,kind,revision);
    }
    private record Receipt(String hash,String revision,long price,long rate,String state) {}
    @Override public Optional<Saved> replay(int tenant,String user,String section,String command,String hash) {
        var rows=db.query("SELECT request_hash,result_revision,price_revision,rate_revision,calculation_state FROM wcp_input_save_receipt WHERE tenant_id=? AND section_id=? AND user_id=? AND command_id=? FOR UPDATE",
            (rs,n)->new Receipt(rs.getString(1),rs.getString(2),rs.getLong(3),rs.getLong(4),rs.getString(5)),tenant,section,user,command);
        if(rows.isEmpty()) return Optional.empty();
        var r=rows.get(0);
        if(!r.hash().equals(hash)) throw new ProjectFailure(ProjectFailure.Kind.COMMAND_CONFLICT);
        return Optional.of(new Saved(section,r.revision(),r.state(),planId(tenant,section,"PRICE",r.price()),planId(tenant,section,"RATE",r.rate())));
    }
    @Override public Saved save(int tenant,String user,String section,String command,String expected,String hash,List<InputChange> changes) {
        Header h=header(tenant,user,section,true);
        if(!h.revision().equals(expected)) throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        long price=h.price(),rate=h.rate(),next=Math.addExact(Long.parseLong(expected),1);
        for(var c:changes) {
            if("SET_QUANTITY".equals(c.type())) {
                var units=db.queryForList("SELECT q.unit FROM wcp_section_item i JOIN wcp_quota q ON q.profile_version_id=i.profile_version_id AND q.id=i.quota_id WHERE i.tenant_id=? AND i.section_id=? AND i.id=? FOR UPDATE",
                    String.class,tenant,section,c.target());
                if(units.size()!=1||!units.get(0).equals(c.unit())) throw invalid();
            } else if("SET_PRICE".equals(c.type())) {
                var ids=db.queryForList("SELECT id FROM wcp_resource_instance WHERE tenant_id=? AND section_id=? AND id=? FOR UPDATE",String.class,tenant,section,c.target());
                if(ids.size()!=1) throw invalid();
            } else if("SET_XS".equals(c.type())) {
                var valid=db.queryForList("""
                    SELECT id FROM wcp_section_item WHERE tenant_id=? AND section_id=? AND id=?
                    AND profile_version_id='SYNTH-COASTAL-BUDGET-01' AND quota_id='SYNTH-ARITH-001' FOR UPDATE
                    """,String.class,tenant,section,c.target());
                if(valid.size()!=1)throw invalid();
            }
        }
        if(changes.stream().anyMatch(c->"SET_PRICE".equals(c.type()))) {
            price=Math.addExact(price,1);
            db.update("INSERT INTO wcp_section_plan_version(id,tenant_id,section_id,plan_kind,revision,state) VALUES(?,?,?,'PRICE',?,'DRAFT')",
                UUID.randomUUID().toString(),tenant,section,price);
            db.update("INSERT INTO wcp_price_input(tenant_id,section_id,plan_revision,resource_instance_id,price) SELECT tenant_id,section_id,?,resource_instance_id,price FROM wcp_price_input WHERE tenant_id=? AND section_id=? AND plan_revision=?",
                price,tenant,section,h.price());
        }
        if(changes.stream().anyMatch(c->"SET_RATE".equals(c.type()))) {
            rate=Math.addExact(rate,1);
            db.update("INSERT INTO wcp_section_plan_version(id,tenant_id,section_id,plan_kind,revision,state) VALUES(?,?,?,'RATE',?,'DRAFT')",
                UUID.randomUUID().toString(),tenant,section,rate);
        }
        for(var c:changes) {
            BigDecimal value=c.value()==null?null:new BigDecimal(c.value());
            switch(c.type()) {
                case "SET_QUANTITY" -> db.update("UPDATE wcp_section_item SET quantity=? WHERE tenant_id=? AND section_id=? AND id=?",value,tenant,section,c.target());
                case "SET_PRICE" -> {
                    db.update("DELETE FROM wcp_price_input WHERE tenant_id=? AND section_id=? AND plan_revision=? AND resource_instance_id=?",tenant,section,price,c.target());
                    if(value!=null) db.update("INSERT INTO wcp_price_input(tenant_id,section_id,plan_revision,resource_instance_id,price) VALUES(?,?,?,?,?)",tenant,section,price,c.target(),value);
                }
                case "SET_RATE" -> {
                    if(!"MISSING".equals(c.unit())) db.update("INSERT INTO wcp_rate_input(tenant_id,section_id,plan_revision,fee_code,selection_state,rate) VALUES(?,?,?,?,?,?)",
                        tenant,section,rate,c.target(),c.unit(),value);
                }
                case "SET_XS" -> {
                    db.update("DELETE FROM wcp_item_xs_input WHERE tenant_id=? AND section_id=? AND item_id=?",tenant,section,c.target());
                    if(c.xs()!=null){
                        var x=c.xs();
                        db.update("""
                            INSERT INTO wcp_item_xs_input(tenant_id,section_id,item_id,adopted_revision,rule_version,
                              quota_factor,labor_factor,material_factor,machine_factor) VALUES(?,?,?,?,?,?,?,?,?)
                            """,tenant,section,c.target(),next,InputChange.XS_RULE,new BigDecimal(x.quotaFactor()),
                            new BigDecimal(x.laborFactor()),new BigDecimal(x.materialFactor()),new BigDecimal(x.machineFactor()));
                    }
                }
                default -> throw invalid();
            }
        }
        db.update("UPDATE wcp_section_adoption SET price_revision=?,rate_revision=? WHERE tenant_id=? AND section_id=?",price,rate,tenant,section);
        String state="NOT_CALCULATED".equals(h.state())?"NOT_CALCULATED":"STALE";
        if(db.update("UPDATE wcp_section SET input_revision=?,calculation_state=? WHERE tenant_id=? AND id=? AND input_revision=?",next,state,tenant,section,Long.parseLong(expected))!=1)
            throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        db.update("INSERT INTO wcp_input_save_receipt(tenant_id,section_id,user_id,command_id,request_hash,result_revision,price_revision,rate_revision,calculation_state) VALUES(?,?,?,?,?,?,?,?,?)",
            tenant,section,user,command,hash,next,price,rate,state);
        return new Saved(section,Long.toString(next),state,planId(tenant,section,"PRICE",price),planId(tenant,section,"RATE",rate));
    }
    private static ProjectFailure invalid() { return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT); }
}
