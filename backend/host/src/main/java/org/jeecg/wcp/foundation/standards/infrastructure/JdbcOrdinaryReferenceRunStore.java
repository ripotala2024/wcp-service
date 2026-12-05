package org.jeecg.wcp.foundation.standards.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.project.application.ProjectAccess.Scope;
import org.jeecg.wcp.foundation.standards.application.OrdinaryReferenceRunStore;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcOrdinaryReferenceRunStore implements OrdinaryReferenceRunStore {
    private static final String HEAD="id,command_id,evidence_kind,build_id,request_sha256,scenario_sha256,plan_sha256,input_sha256,"+
        "plan_artifact_sha256,input_artifact_sha256,receipt_sha256,created_at,rate_origin,rate_payload_sha256,rate_catalog_sha256,rate_proof_sha256";
    private static final String BODY=HEAD+",scenario_bytes,plan_bytes,input_bytes,receipt_bytes,rate_payload_bytes,rate_catalog_bytes,rate_proof_bytes";
    private static final String OWNER=" FROM wcp_ordinary_reference_run WHERE tenant_id=? AND user_id=?";
    private final JdbcTemplate db;
    public JdbcOrdinaryReferenceRunStore(JdbcTemplate db){this.db=db;}
    private static Header header(ResultSet r)throws SQLException{
        return new Header(r.getString(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getString(6),
            r.getString(7),r.getString(8),r.getString(9),r.getString(10),r.getString(11),r.getTimestamp(12).toInstant().toString(),r.getString(13),r.getString(14),r.getString(15),r.getString(16));
    }
    private static Stored row(ResultSet r)throws SQLException{
        return new Stored(header(r),r.getBytes(17),r.getBytes(18),r.getBytes(19),r.getBytes(20),r.getBytes(21),r.getBytes(22),r.getBytes(23));
    }
    @Override public List<Header> list(Scope scope){
        return db.query("SELECT "+HEAD+OWNER+" ORDER BY created_at DESC,id DESC LIMIT 50",
            (r,n)->header(r),scope.tenant(),scope.user());
    }
    @Override public Optional<Stored> find(Scope scope,String id){
        return db.query("SELECT "+BODY+OWNER+" AND id=?",(r,n)->row(r),scope.tenant(),scope.user(),id).stream().findFirst();
    }
    @Override public Optional<Stored> findCommand(Scope scope,String commandId){
        return db.query("SELECT "+BODY+OWNER+" AND command_id=?",(r,n)->row(r),scope.tenant(),scope.user(),commandId).stream().findFirst();
    }
    @Override public Stored insertAndRead(Scope scope,Stored candidate){
        Header h=candidate.header();
        // The unique scoped command key is the arbiter of concurrent retries.
        // A duplicate cannot replace any archived field; current locking read
        // observes the actual winner even after an earlier consistent read.
        db.update("""
            INSERT INTO wcp_ordinary_reference_run
            (id,tenant_id,user_id,command_id,evidence_kind,build_id,request_sha256,scenario_sha256,
             plan_sha256,input_sha256,plan_artifact_sha256,input_artifact_sha256,receipt_sha256,
             scenario_bytes,plan_bytes,input_bytes,receipt_bytes,rate_origin,rate_payload_sha256,rate_catalog_sha256,rate_proof_sha256,
             rate_payload_bytes,rate_catalog_bytes,rate_proof_bytes)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON DUPLICATE KEY UPDATE id=id
            """,h.id(),scope.tenant(),scope.user(),h.commandId(),h.kind(),h.buildId(),h.requestSha256(),h.scenarioSha256(),
            h.planSha256(),h.inputSha256(),h.planArtifactSha256(),h.inputArtifactSha256(),h.receiptSha256(),
            candidate.scenario(),candidate.plan(),candidate.input(),candidate.receipt(),h.rateOrigin(),h.ratePayloadSha256(),
            h.rateCatalogSha256(),h.rateProofSha256(),candidate.ratePayload(),candidate.rateCatalog(),candidate.rateProof());
        return db.query("SELECT "+BODY+OWNER+" AND command_id=? FOR UPDATE",(r,n)->row(r),
            scope.tenant(),scope.user(),h.commandId()).stream().findFirst().orElseThrow(
                ()->new IllegalStateException("REFERENCE_RUN_INSERT_NOT_VISIBLE"));
    }
}
