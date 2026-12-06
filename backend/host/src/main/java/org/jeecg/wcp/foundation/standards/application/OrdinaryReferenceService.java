package org.jeecg.wcp.foundation.standards.application;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.jeecg.wcp.foundation.project.application.ProjectAccess;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import wcp.calculation.DualPriceReference;
import wcp.calculation.OrdinaryFeeReference;

/** Only the existing authorized, fixed ordinary reference quota or authored test
 * fixture. Market prices/rates are explicit scenario values, never adopted inputs. */
@Service
@Profile("wcp-foundation")
public class OrdinaryReferenceService {
    public static final String MODE="ORDINARY_QUOTA_FEE_REFERENCE_ONLY";
    private static final String CONFIG="REF-COASTAL-BUDGET-01";
    private static final String REVISION="d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc";
    private static final Set<String> DIRECT=Set.of("expectedPayloadSha256","expectedViewSha256","quantity","marketPrices");
    private static final Set<String> FEE=Set.of("expectedPayloadSha256","expectedViewSha256","quantity","marketPrices","amountScale",
        "rateCoefficient","rates","otherRegulatoryAmount","specialTaxAmount","equipmentAmount");
    private final ProjectAccess access;
    private final ReferenceCatalog catalog;
    public OrdinaryReferenceService(ProjectAccess access,ReferenceCatalog catalog){this.access=access;this.catalog=catalog;}
    public record SourceView(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,
                             String viewSha256,ReferenceCatalog.Detail quota){}
    public record Preview(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,
                          SourceView source,DualPriceReference.Result direct,OrdinaryFeeReference.Result fee){}
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public SourceView source(String tenant,String kind){
        return load(access.require(tenant,false).tenant(),kind);
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Preview preview(String tenant,String kind,Map<String,Object> raw,boolean withFee){
        var scope=access.require(tenant,false);
        return evaluate(load(scope.tenant(),kind),raw,withFee);
    }
    static Preview evaluate(SourceView source,Map<String,Object> raw,boolean withFee){
        if(raw==null||!raw.keySet().equals(withFee?FEE:DIRECT))throw invalid();
        String payload=string(raw,"expectedPayloadSha256"),view=string(raw,"expectedViewSha256");
        if(!payload.matches("[0-9a-f]{64}")||!view.matches("[0-9a-f]{64}"))throw invalid();
        var q=source.quota();
        if(!payload.equals(q.payloadSha256())||!view.equals(source.viewSha256()))throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        if(!(raw.get("marketPrices") instanceof List<?> prices)||prices.size()!=q.resources().size())throw invalid();
        var market=new HashMap<String,String>();
        for(Object value:prices){
            if(!(value instanceof Map<?,?> row)||!row.keySet().equals(Set.of("sourceId","price")))throw invalid();
            String id=string(row,"sourceId"),price=string(row,"price");
            if(!decimal(price)||market.putIfAbsent(id,price)!=null)throw invalid();
        }
        List<DualPriceReference.Resource> lines=new ArrayList<>();
        for(var row:q.resources()){
            String id=row.consumptionSource().sourceId(),price=market.remove(id);
            if(price==null)throw invalid();
            lines.add(new DualPriceReference.Resource(id,role(row.typeCode()),row.consumptionPerBasis(),row.basePrice(),price));
        }
        if(!market.isEmpty())throw invalid();
        try{
            var direct=DualPriceReference.calculate(new DualPriceReference.Input(q.unit(),q.basis(),string(raw,"quantity"),
                List.copyOf(lines),q.reportedBasePrice()));
            OrdinaryFeeReference.Result fee=null;
            if(withFee)fee=OrdinaryFeeReference.calculate(feeInput(direct,raw));
            return new Preview(MODE,false,false,false,source,direct,fee);
        }catch(IllegalArgumentException e){throw invalid();}
    }
    static OrdinaryFeeReference.Input feeInput(DualPriceReference.Result direct,Map<String,Object> raw){
        if(!(raw.get("amountScale") instanceof Integer scale)||!(raw.get("rates") instanceof List<?> rates)||
            rates.size()!=OrdinaryFeeReference.RATE_CODES.size())throw invalid();
        List<OrdinaryFeeReference.Rate> selected=new ArrayList<>();
        for(Object value:rates){
            if(!(value instanceof Map<?,?> row)||!row.keySet().equals(Set.of("feeCode","state","percentage")))throw invalid();
            String code=string(row,"feeCode"),state=string(row,"state");
            Object amount=row.get("percentage");
            if(amount!=null&&!(amount instanceof String))throw invalid();
            selected.add(new OrdinaryFeeReference.Rate(code,OrdinaryFeeReference.RateState.valueOf(state),(String)amount));
        }
        return new OrdinaryFeeReference.Input(direct.effectiveBaseExact(),direct.effectiveMarketExact(),
            string(raw,"rateCoefficient"),scale,List.copyOf(selected),string(raw,"otherRegulatoryAmount"),
            string(raw,"specialTaxAmount"),string(raw,"equipmentAmount"));
    }
    private SourceView load(int tenant,String kind){
        boolean actual="REFERENCE_ONLY".equals(kind);
        if(!actual&&!"SYNTHETIC_TEST".equals(kind))throw invalid();
        return validateSource(catalog.find(tenant,actual?"10248":"TEST-REF-001").orElseThrow(OrdinaryReferenceService::unavailable),kind);
    }
    static SourceView validateSource(ReferenceCatalog.Detail q,String kind){
        boolean actual="REFERENCE_ONLY".equals(kind);
        if(!actual&&!"SYNTHETIC_TEST".equals(kind))throw invalid();
        if(!CONFIG.equals(q.configurationId())||!kind.equals(q.evidenceKind())||q.adoptionAllowed()||q.calculationAllowed()||
            !"m²".equals(q.unit())||!"100".equals(q.basis())||q.payloadSha256()==null||!q.payloadSha256().matches("[0-9a-f]{64}")||
            !decimal(q.reportedBasePrice())||q.resources()==null||q.resources().size()!=2||q.excludedRows()==null||q.excludedRows().size()!=1||
            !present(q.name())||!present(q.chapter())||!present(q.library())||!valid(q.sourceRef()))throw unavailable();
        if(actual?(!"ripotala2024/wcp-docs".equals(q.sourceRepository())||!REVISION.equals(q.sourceRevision())||
                !"10248".equals(q.id())||!"CN-19Water-Coastal-SGJZ-DE".equals(q.library())||
                !source(q.sourceRef(),"定额目录.csv","59922")):
            (!"synthetic-test".equals(q.sourceRepository())||!"fixture-v1".equals(q.sourceRevision())||
                !"TEST-REF-001".equals(q.id())||!"TEST-LIB".equals(q.library())||!source(q.sourceRef(),"fixture","Q1")))throw unavailable();
        var ids=new HashSet<String>();var roles=new HashSet<DualPriceReference.Kind>();
        for(var row:q.resources()){
            validateRow(row);
            if(!decimal(row.consumptionPerBasis())||!decimal(row.basePrice())||row.reason()!=null||row.reportedSubtotal()!=null||
                !ids.add(row.consumptionSource().sourceId())||!roles.add(role(row.typeCode())))throw unavailable();
        }
        if(!roles.equals(Set.of(DualPriceReference.Kind.LABOR,DualPriceReference.Kind.MACHINE)))throw unavailable();
        var excluded=q.excludedRows().get(0);validateRow(excluded);
        if(!"3".equals(excluded.typeCode())||!"BASE_PRICE_PSEUDO_ROW".equals(excluded.reason())||
            excluded.consumptionPerBasis()!=null||excluded.basePrice()!=null||!decimal(excluded.reportedSubtotal())||
            new BigDecimal(q.reportedBasePrice()).compareTo(new BigDecimal(excluded.reportedSubtotal()))!=0||
            !ids.add(excluded.consumptionSource().sourceId()))throw unavailable();
        if(actual){
            for(var row:q.resources()){
                boolean labor="0".equals(row.typeCode());
                if(!"CN-19Water-Coastal-GLJK".equals(row.resourceLibrary())||
                    !(labor?"192000010001":"192020109020").equals(row.resourceCode())||
                    !source(row.consumptionSource(),"标准消耗.csv",labor?"317669":"317670")||
                    !source(row.resourceSource(),"工料机.csv",labor?"28781":"31493")||!"工料机类型.csv".equals(row.typeSource().file()))throw unavailable();
            }
            if(!"CN-19Water-Coastal-GLJK".equals(excluded.resourceLibrary())||!"192000019999".equals(excluded.resourceCode())||
                !source(excluded.consumptionSource(),"标准消耗.csv","317671")||!source(excluded.resourceSource(),"工料机.csv","32094")||
                !"工料机类型.csv".equals(excluded.typeSource().file()))throw unavailable();
        }else{
            if(!ids.equals(Set.of("CA","CB","CC")))throw unavailable();
        }
        // The V007 import digest is retained, but MySQL JSON does not retain its
        // original byte representation. This separate view fingerprint binds all
        // projected source fields to this reference request; it is not an
        // independent cryptographic re-verification of the original CSV bytes.
        return new SourceView(MODE,false,false,false,fingerprint(q),q);
    }
    private static DualPriceReference.Kind role(String code){
        if("0".equals(code))return DualPriceReference.Kind.LABOR;
        if("2".equals(code))return DualPriceReference.Kind.MACHINE;
        throw unavailable();
    }
    private static void validateRow(ReferenceCatalog.Resource row){
        if(row==null||!present(row.resourceLibrary())||!present(row.resourceCode())||!present(row.name())||!present(row.unit())||
            !present(row.typeCode())||!present(row.typeName())||!valid(row.resourceSource())||!valid(row.consumptionSource())||!valid(row.typeSource()))throw unavailable();
    }
    private static boolean present(String value){return value!=null&&!value.isBlank()&&value.length()<=200&&!value.codePoints().anyMatch(Character::isISOControl);}
    private static boolean valid(ReferenceCatalog.Source s){return s!=null&&present(s.file())&&present(s.sourceId());}
    private static boolean source(ReferenceCatalog.Source s,String file,String id){return valid(s)&&file.equals(s.file())&&id.equals(s.sourceId());}
    private static boolean decimal(String value){return value!=null&&value.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?");}
    private static String string(Map<?,?> raw,String name){if(!(raw.get(name) instanceof String s))throw invalid();return s;}
    private static String fingerprint(ReferenceCatalog.Detail q){
        try{
            MessageDigest digest=MessageDigest.getInstance("SHA-256");
            append(digest,"WCP-QUOTA-VIEW-1",q.id(),q.name(),q.chapter(),q.library(),q.unit(),q.basis(),q.reportedBasePrice(),
                q.configurationId(),q.evidenceKind(),q.sourceRepository(),q.sourceRevision(),q.payloadSha256(),q.sourceRef().file(),q.sourceRef().sourceId());
            for(var row:q.resources())appendRow(digest,"ORDINARY",row);
            for(var row:q.excludedRows())appendRow(digest,"EXCLUDED",row);
            return HexFormat.of().formatHex(digest.digest());
        }catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
    }
    private static void appendRow(MessageDigest d,String kind,ReferenceCatalog.Resource r){
        append(d,kind,r.resourceLibrary(),r.resourceCode(),r.name(),r.unit(),r.typeCode(),r.typeName(),r.consumptionPerBasis(),r.basePrice(),
            r.reason(),r.reportedSubtotal(),r.resourceSource().file(),r.resourceSource().sourceId(),r.consumptionSource().file(),
            r.consumptionSource().sourceId(),r.typeSource().file(),r.typeSource().sourceId());
    }
    private static void append(MessageDigest digest,String... fields){
        for(String s:fields){
            if(s==null){digest.update("-1:".getBytes(StandardCharsets.UTF_8));continue;}
            byte[] bytes=s.getBytes(StandardCharsets.UTF_8);
            digest.update((bytes.length+":").getBytes(StandardCharsets.UTF_8));digest.update(bytes);
        }
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
