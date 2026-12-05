package org.jeecg.wcp.foundation.standards.infrastructure;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Optional;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.MapperFeature;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.standards.application.RateReferenceCatalog;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import wcp.calculation.RateCandidateReference;

@Repository
@Profile("wcp-foundation")
public class JdbcRateReferenceCatalog implements RateReferenceCatalog {
    private final JdbcTemplate db;
    private final ObjectMapper json=new ObjectMapper()
        .enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
        .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
        .enable(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
        .enable(DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES)
        .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
        .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS);
    public JdbcRateReferenceCatalog(JdbcTemplate db){this.db=db;}
    @Override public Optional<Snapshot> find(int tenant,String evidenceKind){
        var rows=db.query("""
            SELECT s.payload_sha256,s.payload,s.source_repository,s.source_revision
            FROM wcp_rate_reference_snapshot s JOIN wcp_profile_version p ON p.id=s.configuration_id
            WHERE s.tenant_id=? AND s.configuration_id='REF-COASTAL-BUDGET-01' AND s.evidence_kind=?
              AND p.evidence_kind='REFERENCE_ONLY' AND p.adoption_allowed=FALSE AND p.calculation_allowed=FALSE
              AND OCTET_LENGTH(s.payload)<=2097152 AND SHA2(s.payload,256)=s.payload_sha256
            """,(rs,n)->decode(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),evidenceKind),tenant,evidenceKind);
        if(rows.size()>1)throw unavailable();
        return rows.stream().findFirst();
    }
    private Snapshot decode(String sha,String raw,String repo,String revision,String kind){
        try{
            if(sha==null||!sha.matches("[0-9a-f]{64}"))throw unavailable();
            var data=json.readValue(raw,Payload.class);
            boolean actual="REFERENCE_ONLY".equals(kind);
            if(!"WCP-RATE-REFERENCE-1".equals(data.schemaVersion())||!RateCandidateReference.MODE.equals(data.mode())||
                data.adoptionAllowed()||data.calculationAllowed()||data.issueAllowed()||
                !kind.equals(data.evidenceKind())||!repo.equals(data.sourceRepository())||!revision.equals(data.sourceRevision())||
                !STANDARD.equals(data.standardId())||
                (actual?(!"ripotala2024/wcp-docs".equals(repo)||!REAL_REVISION.equals(revision)):
                    (!"SYNTHETIC_TEST".equals(kind)||!"synthetic-test".equals(repo)||!"rate-fixture-v1".equals(revision)))||
                data.projects()==null||data.projects().isEmpty()||data.projects().size()>100||
                data.categories()==null||data.categories().isEmpty()||data.categories().size()>100||
                data.cells()==null||data.cells().isEmpty()||data.cells().size()>RateCandidateReference.MAX_ROWS)throw unavailable();
            if(actual&&(data.projects().size()!=15||data.categories().size()!=42||data.cells().size()!=1428))throw unavailable();
            var projects=new HashMap<String,RateProject>();var categories=new HashSet<String>();
            for(var row:data.projects())if(row==null||!required(row.id())||!required(row.feeCode())||projects.putIfAbsent(row.id(),row)!=null)throw unavailable();
            for(var row:data.categories())if(!required(row)||!categories.add(row))throw unavailable();
            RateCandidateReference.validateCells(data.cells());
            for(var row:data.cells()){
                var k=row.key();var project=projects.get(k.rateProjectId());
                if(!STANDARD.equals(k.standardId())||project==null||!project.leaf()||
                    !project.feeCode().equals(k.feeCode())||!categories.contains(k.feeType()))throw unavailable();
            }
            return new Snapshot(sha,data);
        }catch(JsonProcessingException|IllegalArgumentException e){throw unavailable();}
    }
    private static boolean required(String s){
        return s!=null&&!s.isEmpty()&&s.length()<=128&&s.equals(s.strip())&&s.codePoints().noneMatch(Character::isISOControl);
    }
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
