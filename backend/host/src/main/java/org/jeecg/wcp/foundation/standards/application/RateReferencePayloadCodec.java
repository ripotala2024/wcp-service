package org.jeecg.wcp.foundation.standards.application;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.MapperFeature;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import wcp.calculation.RateCandidateReference;
import static org.jeecg.wcp.foundation.standards.application.RateReferenceCatalog.*;

/** Shared bounded V011 decoder for live and frozen original UTF-8 bytes. */
public final class RateReferencePayloadCodec {
    private RateReferencePayloadCodec(){}
    public static final int MAX_BYTES=2097152;
    private static final ObjectMapper json=new ObjectMapper()
        .enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
        .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
        .enable(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
        .enable(DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES)
        .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
        .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS);
    public static Snapshot decode(String sha,String raw,String repo,String revision,String kind){
        try{
            if(sha==null||!sha.matches("[0-9a-f]{64}")||raw==null||raw.length()>MAX_BYTES)throw unavailable();
            byte[] bytes=raw.getBytes(StandardCharsets.UTF_8);
            if(bytes.length==0||bytes.length>MAX_BYTES||!hash(bytes).equals(sha))throw unavailable();
            var data=json.readValue(raw,Payload.class);
            if(data==null||repo==null||revision==null||kind==null)throw unavailable();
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
            return new Snapshot(sha,new Payload(data.schemaVersion(),data.mode(),data.adoptionAllowed(),data.calculationAllowed(),
                data.issueAllowed(),data.evidenceKind(),data.sourceRepository(),data.sourceRevision(),data.standardId(),
                List.copyOf(data.projects()),List.copyOf(data.categories()),List.copyOf(data.cells())),raw);
        }catch(JsonProcessingException|IllegalArgumentException e){throw unavailable();}
    }
    public static Snapshot restore(byte[] bytes,String sha,String kind){
        if(bytes==null||bytes.length==0||bytes.length>MAX_BYTES)throw unavailable();
        String raw=new String(bytes,StandardCharsets.UTF_8);
        if(!java.util.Arrays.equals(bytes,raw.getBytes(StandardCharsets.UTF_8)))throw unavailable();
        if("REFERENCE_ONLY".equals(kind))return decode(sha,raw,"ripotala2024/wcp-docs",REAL_REVISION,kind);
        if("SYNTHETIC_TEST".equals(kind))return decode(sha,raw,"synthetic-test","rate-fixture-v1",kind);
        throw unavailable();
    }
    private static String hash(byte[] b){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}
        catch(Exception e){throw new IllegalStateException(e);}
    }
    private static boolean required(String s){
        return s!=null&&!s.isEmpty()&&s.length()<=128&&s.equals(s.strip())&&s.codePoints().noneMatch(Character::isISOControl);
    }
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
