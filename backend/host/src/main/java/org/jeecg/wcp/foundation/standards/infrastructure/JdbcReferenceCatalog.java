package org.jeecg.wcp.foundation.standards.infrastructure;

import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.standards.application.ReferenceCatalog;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("wcp-foundation")
public class JdbcReferenceCatalog implements ReferenceCatalog {
    private final JdbcTemplate db;
    public JdbcReferenceCatalog(JdbcTemplate db) { this.db=db; }
    private static final String SCOPE="""
        FROM wcp_reference_snapshot s JOIN wcp_profile_version p ON p.id=s.configuration_id
        WHERE s.tenant_id=? AND s.configuration_id='REF-COASTAL-BUDGET-01'
          AND p.evidence_kind='REFERENCE_ONLY' AND p.adoption_allowed=FALSE AND p.calculation_allowed=FALSE
        """;
    private static final String SELECT="""
        SELECT s.quota_code,s.configuration_id,s.evidence_kind,s.payload_sha256,
        JSON_UNQUOTE(JSON_EXTRACT(s.payload,'$.quota.name')) AS quota_name,
        JSON_UNQUOTE(JSON_EXTRACT(s.payload,'$.quota.chapter')) AS chapter,
        JSON_UNQUOTE(JSON_EXTRACT(s.payload,'$.quota.library')) AS library,
        JSON_UNQUOTE(JSON_EXTRACT(s.payload,'$.quota.reportedBasePrice')) AS reported_base,
        JSON_UNQUOTE(JSON_EXTRACT(s.payload,'$.sourceRepository')) AS source_repository,
        JSON_UNQUOTE(JSON_EXTRACT(s.payload,'$.sourceRevision')) AS source_revision,
        JSON_UNQUOTE(JSON_EXTRACT(s.payload,'$.quota.sourceRef.file')) AS source_file,
        JSON_UNQUOTE(JSON_EXTRACT(s.payload,'$.quota.sourceRef.sourceId')) AS source_id
        """;
    @Override public boolean available(int tenant) {
        Integer count=db.queryForObject("SELECT COUNT(*) "+SCOPE,Integer.class,tenant);
        return count!=null&&count>0;
    }
    private List<Resource> lines(int tenant,String code,boolean excluded) {
        // Only these two constant paths are used; caller input never forms SQL.
        String path=excluded?"$.excludedRows[*]":"$.resources[*]";
        String sql="""
            SELECT j.* FROM wcp_reference_snapshot s JOIN JSON_TABLE(s.payload,'%s' COLUMNS(
            resource_library VARCHAR(80) PATH '$.resourceLibrary',
            resource_code VARCHAR(80) PATH '$.resourceCode',
            name VARCHAR(200) PATH '$.name',
            unit VARCHAR(24) PATH '$.unit',
            type_code VARCHAR(24) PATH '$.typeCode',
            type_name VARCHAR(80) PATH '$.typeName',
            consumption VARCHAR(64) PATH '$.consumptionPerBasis',
            base_price VARCHAR(64) PATH '$.basePrice',
            reason VARCHAR(80) PATH '$.reason',
            subtotal VARCHAR(64) PATH '$.reportedSubtotal',
            resource_file VARCHAR(80) PATH '$.resourceSource.file',
            resource_id VARCHAR(80) PATH '$.resourceSource.sourceId',
            consumption_file VARCHAR(80) PATH '$.consumptionSource.file',
            consumption_id VARCHAR(80) PATH '$.consumptionSource.sourceId',
            type_file VARCHAR(80) PATH '$.typeSource.file',
            type_id VARCHAR(80) PATH '$.typeSource.sourceId',
            ordinal FOR ORDINALITY
            )) j ON TRUE
            WHERE s.tenant_id=? AND s.configuration_id='REF-COASTAL-BUDGET-01' AND s.quota_code=?
            ORDER BY j.ordinal
            """.formatted(path);
        return db.query(sql,(rs,n)->new Resource(rs.getString("resource_library"),rs.getString("resource_code"),rs.getString("name"),
            rs.getString("unit"),rs.getString("type_code"),rs.getString("type_name"),rs.getString("consumption"),rs.getString("base_price"),
            rs.getString("reason"),rs.getString("subtotal"),new Source(rs.getString("resource_file"),rs.getString("resource_id")),
            new Source(rs.getString("consumption_file"),rs.getString("consumption_id")),new Source(rs.getString("type_file"),rs.getString("type_id"))),tenant,code);
    }
    private List<Detail> query(int tenant,String suffix,Object... args) {
        var rows=db.query(SELECT+SCOPE+suffix,(rs,n)->new Detail(rs.getString("quota_code"),rs.getString("quota_name"),rs.getString("chapter"),
            rs.getString("library"),"m²","100",rs.getString("reported_base"),rs.getString("configuration_id"),rs.getString("evidence_kind"),
            false,false,rs.getString("source_repository"),rs.getString("source_revision"),rs.getString("payload_sha256"),
            new Source(rs.getString("source_file"),rs.getString("source_id")),List.of(),List.of()),args);
        return rows.stream().map(q->new Detail(q.id(),q.name(),q.chapter(),q.library(),q.unit(),q.basis(),q.reportedBasePrice(),
            q.configurationId(),q.evidenceKind(),false,false,q.sourceRepository(),q.sourceRevision(),q.payloadSha256(),q.sourceRef(),
            lines(tenant,q.id(),false),lines(tenant,q.id(),true))).toList();
    }
    @Override public List<Detail> list(int tenant,String query) {
        return query(tenant," AND (LOCATE(?,s.quota_code)>0 OR LOCATE(?,JSON_UNQUOTE(JSON_EXTRACT(s.payload,'$.quota.name')))>0) ORDER BY s.quota_code LIMIT 2",tenant,query,query);
    }
    @Override public Optional<Detail> find(int tenant,String code) {
        return query(tenant," AND s.quota_code=?",tenant,code).stream().findFirst();
    }
}
