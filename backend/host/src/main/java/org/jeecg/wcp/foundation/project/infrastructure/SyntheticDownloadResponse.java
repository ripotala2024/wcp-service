package org.jeecg.wcp.foundation.project.infrastructure;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.jeecg.wcp.foundation.project.domain.InputChange;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/** Transport binding for existing synthetic exports; not a signature or industry approval. */
final class SyntheticDownloadResponse {
    static final String VERSION="WCP-SYNTHETIC-DOWNLOAD-1";
    static final String XLSX="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    static final String ZIP="application/zip";
    static final int MAX_XLSX=8*1024*1024,MAX_ZIP=24*1024*1024;
    private SyntheticDownloadResponse() {}
    static String sha256(byte[] bytes){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}
        catch(NoSuchAlgorithmException impossible){throw new IllegalStateException(impossible);}
    }
    static String scope(String kind,String... fields){
        var text=new StringBuilder(VERSION).append('\n').append(kind).append('\n');
        for(String field:fields){
            if(field==null||!field.matches("[0-9a-f-]{1,64}"))throw new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);
            text.append(field).append('\n');
        }
        return sha256(text.toString().getBytes(StandardCharsets.UTF_8));
    }
    // Called only after the existing service has validated and authorized the
    // complete list, generated every member and returned the complete archive.
    static String archiveScope(String kind,String project,Object raw){
        if(!(raw instanceof List<?> rows)||rows.isEmpty()||rows.size()>20)throw invalid();
        var fields=new ArrayList<String>();
        try{
            fields.add(InputChange.uuid(project));
            for(Object row:rows){
                if("SECTION_ZIP".equals(kind)){
                    if(!(row instanceof Map<?,?> m))throw invalid();
                    fields.add(InputChange.uuid(m.get("sectionId")));fields.add(InputChange.uuid(m.get("runId")));
                }else if("FROZEN_ZIP".equals(kind)){
                    fields.add(InputChange.uuid(row));
                }else throw invalid();
            }
        }catch(IllegalArgumentException ex){throw invalid();}
        return scope(kind,fields.toArray(String[]::new));
    }
    static ResponseEntity<byte[]> send(String filename,String mime,String scope,byte[] bytes){
        int limit=XLSX.equals(mime)?MAX_XLSX:MAX_ZIP;
        if(bytes.length<22||bytes.length>limit)throw new ProjectFailure(ProjectFailure.Kind.CALCULATION_LIMIT);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(mime)).contentLength(bytes.length)
            .header("Cache-Control","no-store").header("X-Content-Type-Options","nosniff")
            .header("Content-Disposition","attachment; filename=\""+filename+"\"")
            .header("X-WCP-Download-Version",VERSION).header("X-WCP-Download-Scope-Sha256",scope)
            .header("X-WCP-Download-Sha256",sha256(bytes)).body(bytes);
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
}
