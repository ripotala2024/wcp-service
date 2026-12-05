package wcp.expression;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import wcp.calculation.RateCandidateReference;
import wcp.calculation.RateCandidateReference.Cell;
import wcp.calculation.RateCandidateReference.Key;
import wcp.calculation.RateCandidateReference.Match;
import wcp.calculation.RateCandidateReference.Status;

import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.FeePlanSnapshot.*;
import static wcp.expression.TypedExpressionReference.Role;

/**
 * Bounded reference-only binding of a frozen plan's rate slots to exact
 * snapshot cells. No authority to adopt rates, no wildcard priority, no
 * numeric distance interpolation. Expected identities/pins come from the
 * authorized caller, not from a claimed catalog or decision itself.
 */
public final class FeeRateBinding {
    public static final String VERSION="WCP-FEE-RATE-BINDING-1";
    private FeeRateBinding(){}

    public record CatalogIdentity(String repository,String revision,String standardId,
                                  String componentVersion,String sourcePayloadSha256){}
    public record Catalog(CatalogIdentity identity,List<Cell> cells){}
    public enum Choice {UNIQUE_EXACT, REVIEWED_CANDIDATE}
    public record Selection(String slotId,Key requested,String sourceId,Choice choice,
                            String reviewRef,String candidateSha256){}
    public record CandidateView(Status status,String candidateSha256,List<Match> exact,List<Match> potentialWildcard){}
    public record BoundRate(String slotId,Key requested,Choice choice,String reviewRef,Status status,
                            String candidateSha256,Match selected,String evidenceSha256){}
    public record Binding(String planSha256,String catalogSha256,String policyVersion,String scopeRef,
                          List<BoundRate> rates,Map<String,ExternalValue> inputs,Artifact proof,
                          boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed){}
    public record ContextPins(String planSha256,String catalogSha256,CatalogIdentity catalogIdentity,
                              String policyVersion,String scopeRef){}

    public static Artifact freezeCatalog(CatalogIdentity identity,List<Cell> cells) {
        validateIdentity(identity);
        require(cells!=null&&cells.size()<=RateCandidateReference.MAX_ROWS,"RATE_CATALOG_LIMIT");
        List<Cell> stable=new ArrayList<>(cells);
        RateCandidateReference.validateCells(stable);
        for(Cell c:stable)require(identity.standardId().equals(c.key().standardId()),"RATE_CATALOG_STANDARD_MISMATCH");
        stable.sort(Comparator.comparing(Cell::sourceId));
        Writer w=header("RATE_CATALOG");w.field(VERSION);writeIdentity(w,identity);
        w.number(stable.size());
        for(Cell c:stable){w.field(c.sourceId());writeKey(w,c.key());w.field(c.percentage());}
        return pack(w.bytes());
    }
    public static Catalog restoreCatalog(Artifact artifact,String expectedSha,CatalogIdentity expectedIdentity) {
        validateIdentity(expectedIdentity);
        Reader r=reader(verifiedBytes(artifact,expectedSha),"RATE_CATALOG");
        require(VERSION.equals(r.field()),"RATE_BINDING_VERSION");
        CatalogIdentity identity=readIdentity(r);
        require(expectedIdentity.equals(identity),"RATE_CATALOG_IDENTITY_MISMATCH");
        int n=r.count(RateCandidateReference.MAX_ROWS);
        List<Cell> cells=new ArrayList<>();
        for(int i=0;i<n;i++)cells.add(new Cell(r.field(),readKey(r),r.field()));
        r.end();
        require(freezeCatalog(identity,cells).equals(artifact),"RATE_CATALOG_NON_CANONICAL");
        return new Catalog(identity,List.copyOf(cells));
    }

    public static CandidateView candidates(Artifact catalog,ContextPins pins,Key key) {
        validatePins(pins);
        Catalog c=restoreCatalog(catalog,pins.catalogSha256(),pins.catalogIdentity());
        return candidateView(c,pins,key);
    }
    private static CandidateView candidateView(Catalog c,ContextPins pins,Key key) {
        require(key!=null&&c.identity().standardId().equals(key.standardId()),"RATE_KEY_STANDARD_MISMATCH");
        RateCandidateReference.Result result=RateCandidateReference.match(key,c.cells());
        Writer w=header("RATE_CANDIDATES");w.fields(VERSION,pins.planSha256(),pins.catalogSha256(),
            pins.policyVersion(),pins.scopeRef(),result.status().name());
        writeKey(w,key);
        writeMatches(w,result.exact());writeMatches(w,result.potentialWildcard());
        return new CandidateView(result.status(),pack(w.bytes()).sha256(),result.exact(),result.potentialWildcard());
    }

    public static Binding bind(Plan plan,Artifact catalogArtifact,ContextPins pins,List<Selection> selections,
                               Map<String,ExternalValue> nonRates) {
        validatePins(pins);
        require(plan!=null&&plan.sha256().equals(pins.planSha256()),"RATE_PLAN_IDENTITY_MISMATCH");
        Catalog catalog=restoreCatalog(catalogArtifact,pins.catalogSha256(),pins.catalogIdentity());
        Map<String,String> consumers=rateConsumers(plan);
        require(selections!=null&&selections.size()<=128&&selections.size()==consumers.size(),"RATE_SELECTION_SET_MISMATCH");
        require(nonRates!=null&&nonRates.size()<=128,"NON_RATE_INPUT_LIMIT");
        Map<String,ExternalValue> values=new HashMap<>(nonRates);
        for(String id:values.keySet()) {
            ExternalSpec s=plan.inputs().get(id);
            require(s!=null&&s.role()!=Role.RATE_RATIO,"RATE_DIRECT_VALUE_FORBIDDEN");
        }
        Map<String,Selection> decisions=new TreeMap<>();
        for(Selection s:selections){
            require(s!=null&&s.slotId()!=null&&consumers.containsKey(s.slotId())
                &&s.requested()!=null&&s.choice()!=null&&text(s.sourceId())&&ref(s.reviewRef())&&digest(s.candidateSha256()),
                "RATE_SELECTION_REQUIRED");
            require(decisions.putIfAbsent(s.slotId(),s)==null,"RATE_DUPLICATE_SELECTION");
        }
        require(decisions.keySet().equals(consumers.keySet()),"RATE_SELECTION_SET_MISMATCH");
        List<BoundRate> bound=new ArrayList<>();
        for(Selection s:decisions.values()){
            ExternalSpec spec=plan.inputs().get(s.slotId());
            require(consumers.get(s.slotId()).equals(s.requested().feeCode()),"RATE_CONSUMER_FEE_MISMATCH");
            CandidateView view=candidateView(catalog,pins,s.requested());
            require(view.candidateSha256().equals(s.candidateSha256()),"RATE_CANDIDATES_STALE");
            require(view.status()!=Status.NO_MATCH,"RATE_NO_MATCH");
            if(s.choice()==Choice.UNIQUE_EXACT)require(view.status()==Status.EXACT_REFERENCE,"RATE_REVIEW_REQUIRED");
            // Reviewed choice is explicit, including exact-with-wildcard or
            // wildcard-only. Never sort/select a winner or infer default.
            Match selected=null;
            for(Match m:view.exact())if(m.sourceId().equals(s.sourceId()))selected=m;
            if(s.choice()==Choice.REVIEWED_CANDIDATE)
                for(Match m:view.potentialWildcard())if(m.sourceId().equals(s.sourceId()))selected=m;
            require(selected!=null,"RATE_SELECTED_SOURCE_NOT_CANDIDATE");
            Writer evidence=header("RATE_DECISION");evidence.fields(VERSION,pins.planSha256(),pins.catalogSha256(),
                pins.policyVersion(),pins.scopeRef(),s.slotId(),spec.evidenceRef(),s.choice().name(),s.reviewRef(),
                s.candidateSha256(),view.status().name());
            writeKey(evidence,s.requested());writeMatch(evidence,selected);
            String proofSha=pack(evidence.bytes()).sha256();
            values.put(s.slotId(),new ExternalValue(Role.RATE_RATIO,selected.ratio(),spec.evidenceRef(),proofSha));
            bound.add(new BoundRate(s.slotId(),s.requested(),s.choice(),s.reviewRef(),view.status(),
                s.candidateSha256(),selected,proofSha));
        }
        // All inputs validated by the same fingerprint as the execution engine.
        String inputSha=FeeExecutionPlan.inputFingerprint(plan,values);
        Artifact proof=proof(pins,inputSha,bound);
        return new Binding(plan.sha256(),pins.catalogSha256(),pins.policyVersion(),pins.scopeRef(),List.copyOf(bound),
            Map.copyOf(values),proof,false,false,false);
    }

    /** Recheck every decision against the complete immutable catalog and plan.
     * The caller also supplies the pinned complete engine input artifact.
     * No live rate lookup or latest-version default is used. */
    public static Binding restore(Plan plan,Artifact catalog,ContextPins pins,Artifact proofArtifact,String expectedProofSha,
                                  Artifact inputArtifact,String expectedInputArtifactSha,String expectedInputSha){
        validatePins(pins);
        require(plan!=null&&plan.sha256().equals(pins.planSha256()),"RATE_PLAN_IDENTITY_MISMATCH");
        Map<String,ExternalValue> frozen=restoreInputs(plan,inputArtifact,expectedInputArtifactSha,expectedInputSha);
        Reader r=reader(verifiedBytes(proofArtifact,expectedProofSha),"RATE_BINDINGS");
        require(VERSION.equals(r.field())&&pins.equals(readPins(r))&&expectedInputSha.equals(r.field()),"RATE_BINDING_IDENTITY_MISMATCH");
        int n=r.count(128);List<Selection> selections=new ArrayList<>();
        for(int i=0;i<n;i++){
            String id=r.field(),source=r.field();
            Choice choice;
            try{choice=Choice.valueOf(r.field());}catch(IllegalArgumentException e){throw bad("RATE_SELECTION_CHOICE");}
            String review=r.field(),candidateSha=r.field();
            Key key=readKey(r);
            // Retained result fields are checked by exact re-encoding below.
            r.field();readMatch(r);r.field();
            selections.add(new Selection(id,key,source,choice,review,candidateSha));
        }
        r.end();
        Map<String,ExternalValue> nonRates=new HashMap<>(frozen);
        nonRates.entrySet().removeIf(e->e.getValue().role()==Role.RATE_RATIO);
        Binding computed=bind(plan,catalog,pins,selections,nonRates);
        require(computed.inputs().equals(frozen)&&computed.proof().equals(proofArtifact),"RATE_BINDING_REPLAY_MISMATCH");
        return computed;
    }

    /** Conservative v1: a ratio slot must belong to exactly one fee code.
     * More complex shared rates, cross-fee formulas, weights and other
     * meanings require an explicit future reviewed contract. */
    private static Map<String,String> rateConsumers(Plan plan) {
        Map<String,String> consumers=new TreeMap<>();
        for(Definition d:plan.ordered()){
            if(d.operation() instanceof RateOnBasis a&&a.disposition()==RateDisposition.APPLIED)
                consumer(consumers,a.ratioInputId(),d.feeCode());
            else if(d.operation() instanceof Formula f)
                for(var slot:f.rule().slots().values())
                    if(slot.role()==Role.RATE_RATIO)consumer(consumers,slot.valueId(),d.feeCode());
        }
        Set<String> expected=new HashSet<>();
        for(ExternalSpec s:plan.inputs().values())if(s.role()==Role.RATE_RATIO)expected.add(s.id());
        require(expected.equals(consumers.keySet()),"RATE_SLOT_CONSUMER_MISMATCH");
        return consumers;
    }
    private static void consumer(Map<String,String> consumers,String id,String feeCode){
        String before=consumers.putIfAbsent(id,feeCode);
        require(before==null||before.equals(feeCode),"RATE_SHARED_SLOT_UNSUPPORTED");
    }

    private static Artifact proof(ContextPins pins,String inputSha,List<BoundRate> rows){
        Writer w=header("RATE_BINDINGS");w.field(VERSION);writePins(w,pins);w.field(inputSha);
        w.number(rows.size());
        for(BoundRate b:rows){
            w.fields(b.slotId(),b.selected().sourceId(),b.choice().name(),b.reviewRef(),b.candidateSha256());
            writeKey(w,b.requested());w.field(b.status().name());writeMatch(w,b.selected());w.field(b.evidenceSha256());
        }
        return pack(w.bytes());
    }
    private static void writePins(Writer w,ContextPins p){
        w.fields(p.planSha256(),p.catalogSha256());writeIdentity(w,p.catalogIdentity());w.fields(p.policyVersion(),p.scopeRef());
    }
    private static ContextPins readPins(Reader r){
        return new ContextPins(r.field(),r.field(),readIdentity(r),r.field(),r.field());
    }
    private static void writeIdentity(Writer w,CatalogIdentity c){
        w.fields(c.repository(),c.revision(),c.standardId(),c.componentVersion(),c.sourcePayloadSha256());
    }
    private static CatalogIdentity readIdentity(Reader r){
        return new CatalogIdentity(r.field(),r.field(),r.field(),r.field(),r.field());
    }
    private static void writeKey(Writer w,Key k){
        w.fields(k.standardId(),k.rateProjectId(),k.feeCode(),k.feeType(),k.feeRateName(),k.distanceBand(),k.regionCode(),k.otherCondition());
    }
    private static Key readKey(Reader r){
        return new Key(r.field(),r.field(),r.field(),r.field(),r.field(),r.field(),r.field(),r.field());
    }
    private static void writeMatch(Writer w,Match m){
        w.field(m.sourceId());writeKey(w,m.key());w.fields(m.percentage(),m.ratio());
    }
    private static Match readMatch(Reader r){
        return new Match(r.field(),readKey(r),r.field(),r.field());
    }
    private static void writeMatches(Writer w,List<Match> matches){
        w.number(matches.size());for(Match m:matches)writeMatch(w,m);
    }
    private static void validatePins(ContextPins p){
        require(p!=null&&digest(p.planSha256())&&digest(p.catalogSha256())&&ref(p.policyVersion())&&ref(p.scopeRef()),
            "RATE_PINS_REQUIRED");
        validateIdentity(p.catalogIdentity());
    }
    private static void validateIdentity(CatalogIdentity c){
        require(c!=null&&ref(c.repository())&&c.revision()!=null&&c.revision().matches("[0-9a-f]{40}")
            &&text(c.standardId())&&ref(c.componentVersion())&&digest(c.sourcePayloadSha256()),"RATE_CATALOG_IDENTITY_REQUIRED");
    }
    private static boolean digest(String s){return s!=null&&s.matches("[0-9a-f]{64}");}
    private static boolean ref(String s){return s!=null&&s.matches("[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}");}
    private static boolean text(String s){return s!=null&&!s.isEmpty()&&s.length()<=128&&s.equals(s.strip())
        &&s.codePoints().noneMatch(Character::isISOControl);}
    private static void require(boolean ok,String code){if(!ok)throw bad(code);}
    private static IllegalArgumentException bad(String code){return new IllegalArgumentException(code);}
}
