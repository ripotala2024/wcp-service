package wcp.calculation;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;

/** Raw keyed reference matching, NOT an effective-rate selector or a distance interpolation policy.
 * Empty optional dimensions mean the explicit source blank, never an inferred default.
 * Exact and potential wildcard matches are reported separately, without priority or adoption. */
public final class RateCandidateReference {
    private RateCandidateReference(){}
    public static final int MAX_ROWS=3000;
    public static final String MODE="RATE_CANDIDATE_REFERENCE_ONLY";
    public enum Status {EXACT_REFERENCE, EXACT_WITH_WILDCARD_POLICY_REQUIRED, AMBIGUOUS_EXACT, WILDCARD_POLICY_REQUIRED, NO_MATCH}
    public record Key(String standardId,String rateProjectId,String feeCode,String feeType,String feeRateName,
                      String distanceBand,String regionCode,String otherCondition){}
    public record Cell(String sourceId,Key key,String percentage){}
    public record Match(String sourceId,Key key,String percentage,String ratio){}
    public record Result(String mode,boolean adoptionAllowed,boolean calculationAllowed,boolean issueAllowed,
                         Status status,Key requested,List<Match> exact,List<Match> potentialWildcard){}

    public static Result match(Key requested,List<Cell> cells){
        validate(requested);validateCells(cells);
        var exact=new ArrayList<Match>();var wildcard=new ArrayList<Match>();
        for(Cell row:cells){
            Key k=row.key();
            BigDecimal percentage=decimal(row.percentage());
            if(!sameIdentity(requested,k))continue;
            if(requested.equals(k))exact.add(view(row,percentage));
            else if(compatible(requested.distanceBand(),k.distanceBand())&&compatible(requested.regionCode(),k.regionCode())&&
                compatible(requested.otherCondition(),k.otherCondition()))wildcard.add(view(row,percentage));
        }
        // Order-independent output; no first-row/lowest-ID selection.
        exact.sort(Comparator.comparing(Match::sourceId));wildcard.sort(Comparator.comparing(Match::sourceId));
        Status state=exact.size()>1?Status.AMBIGUOUS_EXACT:exact.size()==1?
            (wildcard.isEmpty()?Status.EXACT_REFERENCE:Status.EXACT_WITH_WILDCARD_POLICY_REQUIRED):
            (wildcard.isEmpty()?Status.NO_MATCH:Status.WILDCARD_POLICY_REQUIRED);
        return new Result(MODE,false,false,false,state,requested,List.copyOf(exact),List.copyOf(wildcard));
    }
    /** Validate a whole read-only snapshot before exposing its options. */
    public static void validateCells(List<Cell> cells){
        if(cells==null||cells.size()>MAX_ROWS)throw bad("INVALID_RATE_SCOPE");
        var ids=new HashSet<String>();
        for(Cell row:cells){
            if(row==null||!required(row.sourceId())||!ids.add(row.sourceId()))throw bad("DUPLICATE_OR_INVALID_RATE_SOURCE");
            validate(row.key());decimal(row.percentage());
        }
    }
    private static boolean sameIdentity(Key a,Key b){
        return a.standardId().equals(b.standardId())&&a.rateProjectId().equals(b.rateProjectId())&&
            a.feeCode().equals(b.feeCode())&&a.feeType().equals(b.feeType())&&a.feeRateName().equals(b.feeRateName());
    }
    private static boolean compatible(String requested,String source){return source.equals(requested)||source.isEmpty();}
    private static Match view(Cell row,BigDecimal d){
        return new Match(row.sourceId(),row.key(),row.percentage(),d.movePointLeft(2).stripTrailingZeros().toPlainString());
    }
    private static void validate(Key k){
        if(k==null||!required(k.standardId())||!required(k.rateProjectId())||!required(k.feeCode())||
            !required(k.feeType())||!required(k.feeRateName())||!dimension(k.distanceBand())||
            !dimension(k.regionCode())||!dimension(k.otherCondition()))throw bad("MISSING_OR_INVALID_RAW_RATE_KEY");
    }
    private static boolean required(String s){return dimension(s)&&!s.isEmpty();}
    private static boolean dimension(String s){return s!=null&&s.length()<=128&&s.equals(s.strip())&&s.codePoints().noneMatch(Character::isISOControl);}
    private static BigDecimal decimal(String s){
        if(s==null||!s.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?"))throw bad("INVALID_REFERENCE_PERCENTAGE");
        return new BigDecimal(s);
    }
    private static IllegalArgumentException bad(String message){return new IllegalArgumentException(message);}
}
