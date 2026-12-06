package org.jeecg.wcp.foundation.standards.infrastructure;

import java.util.Optional;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.standards.application.RateReferenceCatalog;
import org.jeecg.wcp.foundation.standards.application.RateReferencePayloadCodec;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcRateReferenceCatalog implements RateReferenceCatalog {
    private final JdbcTemplate db;
    public JdbcRateReferenceCatalog(JdbcTemplate db){this.db=db;}
    @Override public Optional<Snapshot> find(int tenant,String evidenceKind){
        var rows=db.query("""
            SELECT s.payload_sha256,s.payload,s.source_repository,s.source_revision
            FROM wcp_rate_reference_snapshot s JOIN wcp_profile_version p ON p.id=s.configuration_id
            WHERE s.tenant_id=? AND s.configuration_id='REF-COASTAL-BUDGET-01' AND s.evidence_kind=?
              AND p.evidence_kind='REFERENCE_ONLY' AND p.adoption_allowed=FALSE AND p.calculation_allowed=FALSE
              AND OCTET_LENGTH(s.payload)<=2097152 AND SHA2(s.payload,256)=s.payload_sha256
            """,(rs,n)->RateReferencePayloadCodec.decode(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),evidenceKind),tenant,evidenceKind);
        if(rows.size()>1)throw unavailable();
        return rows.stream().findFirst();
    }
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
