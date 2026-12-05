package org.jeecg.wcp.foundation.project.infrastructure;

import java.util.UUID;
import org.jeecg.wcp.foundation.project.application.ItemStore;
import org.jeecg.wcp.foundation.project.application.ProjectAccess;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.application.SectionEditLeaseStore;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Profile("wcp-foundation")
@Transactional(propagation=Propagation.MANDATORY)
public class JdbcSectionEditLeaseStore implements SectionEditLeaseStore {
    // Development candidate. Both values require real reconnect/expiry verification.
    private static final int TTL_SECONDS=120;
    private final JdbcTemplate db;
    private final ItemStore items;
    public JdbcSectionEditLeaseStore(JdbcTemplate db,ItemStore items) {
        this.db=db; this.items=items;
    }
    private record Row(long fence,String owner,String client,String leaseId,String expiresAt,boolean active) {
        Lease lease() { return new Lease(leaseId,Long.toString(fence),expiresAt); }
    }
    private Row lockAndRead(ProjectAccess.Scope scope,String section) {
        // The existing authorized section lock is always acquired before lease or business rows.
        // Read DB time in a separate statement AFTER obtaining that lock.
        items.lock(scope.tenant(),scope.user(),uuid(section));
        return db.query("""
            SELECT fence,owner_user_id,client_id,lease_id,
              DATE_FORMAT(expires_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS expires_iso,
              COALESCE(expires_at>UTC_TIMESTAMP(6),FALSE) AS active
            FROM wcp_section_edit_lease WHERE tenant_id=? AND section_id=? FOR UPDATE
            """,(rs,n)->new Row(rs.getLong("fence"),rs.getString("owner_user_id"),rs.getString("client_id"),
                rs.getString("lease_id"),rs.getString("expires_iso"),rs.getBoolean("active")),
            scope.tenant(),section).stream().findFirst().orElse(null);
    }
    @Override public Lease acquire(ProjectAccess.Scope scope,String section,String clientId) {
        uuid(clientId);
        Row old=lockAndRead(scope,section);
        if(old!=null&&old.active()) {
            // A repeated acquire from the same client can recover a lost response.
            // A different tab/device, even of the same account, cannot take it over.
            if(scope.user().equals(old.owner())&&clientId.equals(old.client()))return old.lease();
            throw new Conflict(Reason.OCCUPIED);
        }
        String leaseId=UUID.randomUUID().toString();
        long next=old==null?1:Math.addExact(old.fence(),1);
        if(old==null) {
            one(db.update("""
                INSERT INTO wcp_section_edit_lease(tenant_id,section_id,fence,owner_user_id,client_id,lease_id,expires_at)
                VALUES(?,?,?,?,?,?,TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(6)))
                """,scope.tenant(),section,next,scope.user(),clientId,leaseId,TTL_SECONDS));
        } else {
            one(db.update("""
                UPDATE wcp_section_edit_lease SET fence=?,owner_user_id=?,client_id=?,lease_id=?,expires_at=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(6))
                WHERE tenant_id=? AND section_id=? AND fence=?
                """,next,scope.user(),clientId,leaseId,TTL_SECONDS,scope.tenant(),section,old.fence()));
        }
        return verified(scope,section,new Proof(leaseId,Long.toString(next))).lease();
    }
    @Override public Lease renew(ProjectAccess.Scope scope,String section,Proof proof) {
        Row row=verified(scope,section,proof);
        one(db.update("""
            UPDATE wcp_section_edit_lease SET expires_at=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(6))
            WHERE tenant_id=? AND section_id=? AND fence=? AND expires_at>UTC_TIMESTAMP(6)
            """,TTL_SECONDS,scope.tenant(),section,row.fence()));
        return verified(scope,section,proof).lease();
    }
    @Override public boolean release(ProjectAccess.Scope scope,String section,Proof proof) {
        validate(proof);
        Row row=lockAndRead(scope,section);
        if(!matches(row,scope,proof))return false;
        one(db.update("""
            UPDATE wcp_section_edit_lease SET owner_user_id=NULL,client_id=NULL,lease_id=NULL,expires_at=NULL
            WHERE tenant_id=? AND section_id=? AND fence=?
            """,scope.tenant(),section,row.fence()));
        return true;
    }
    @Override public void requireCurrent(ProjectAccess.Scope scope,String section,Proof proof) {
        if(proof==null)throw new Conflict(Reason.LOST);
        verified(scope,section,proof);
    }
    private Row verified(ProjectAccess.Scope scope,String section,Proof proof) {
        validate(proof);
        Row row=lockAndRead(scope,section);
        if(!matches(row,scope,proof))throw new Conflict(Reason.LOST);
        return row;
    }
    private static boolean matches(Row row,ProjectAccess.Scope scope,Proof proof) {
        return row!=null&&row.active()&&scope.user().equals(row.owner())&&proof.leaseId().equals(row.leaseId())
            &&proof.fence().equals(Long.toString(row.fence()));
    }
    private static void one(int changed) {
        if(changed!=1)throw new Conflict(Reason.LOST);
    }
    private static void validate(Proof proof) {
        if(proof==null)throw invalid();
        uuid(proof.leaseId());
        if(proof.fence()==null||!proof.fence().matches("[1-9][0-9]{0,18}"))throw invalid();
        try { Long.parseLong(proof.fence()); } catch(NumberFormatException ex) { throw invalid(); }
    }
    private static String uuid(String s) {
        try { if(s==null||!UUID.fromString(s).toString().equals(s))throw invalid(); return s; }
        catch(IllegalArgumentException ex) { throw invalid(); }
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
}
