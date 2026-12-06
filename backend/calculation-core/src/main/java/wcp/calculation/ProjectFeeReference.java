package wcp.calculation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * A bounded reference arithmetic probe for the documented A/B/C/N/I example.
 * It is deliberately not an applicable budget template, project calculation
 * or expression engine. No implicit engineering adoption, reserve rate,
 * missing input, source fee code, specialist algorithm or industry rounding.
 */
public final class ProjectFeeReference {
    private ProjectFeeReference() {}
    public static final String MODE="REFERENCE_ONLY";
    public static final int MAX_SECTIONS=100,MAX_FEE_ROWS=100,MAX_DEPTH=8;
    public record SelectedSection(String sectionId,String sourceRunId,String amount) {}
    // Children are the explicitly adopted active rows. A leaf may have a
    // manual amount or an explicitly provided A-rate reference expression.
    public record FeeNode(String id,String manualAmount,String aRate,List<FeeNode> children) {}
    public record Input(List<SelectedSection> selected,List<FeeNode> bNodes,String reserveManual,
                        String reserveRate,String inflation,String interest,String special) {}
    public record Money(String exact,String display) {}
    public record FeeLine(String id,String mode,Money amount,String formula,String basis,String rate) {}
    public record Result(String mode,boolean issueAllowed,Money selectedA,Money b,Money reserve,Money inflation,
                         Money c,Money n,Money i,Money referenceTotal,List<FeeLine> bLines,String reserveMode) {}

    public static Result calculate(Input input){
        if(input==null||input.selected()==null||input.selected().isEmpty()||input.selected().size()>MAX_SECTIONS)
            throw invalid("INVALID_EXPLICIT_SCOPE");
        var sections=new HashSet<String>();var runs=new HashSet<String>();
        BigDecimal a=BigDecimal.ZERO;
        for(var row:input.selected()){
            if(row==null||!key(row.sectionId())||!key(row.sourceRunId())||
                !sections.add(row.sectionId())||!runs.add(row.sourceRunId()))throw invalid("DUPLICATE_OR_INVALID_SCOPE");
            a=a.add(amount(row.amount()));
        }
        // No empty B default: explicitly supply a selected leaf and its amount,
        // including explicit zero when appropriate.
        if(input.bNodes()==null||input.bNodes().isEmpty()||input.bNodes().size()>MAX_FEE_ROWS)
            throw invalid("MISSING_OR_LIMITED_FEE_SCOPE");
        var ids=new HashSet<String>();var lines=new ArrayList<FeeLine>();
        BigDecimal b=BigDecimal.ZERO;
        for(var node:input.bNodes())b=b.add(fee(node,a,ids,lines,1));
        // Typed reference formula only. No default 3% or general expression evaluator.
        BigDecimal reserve;String reserveMode;
        if(input.reserveRate()!=null)rate(input.reserveRate());
        if(input.reserveManual()!=null){
            reserve=amount(input.reserveManual());reserveMode="MANUAL";
        }else{
            reserve=a.add(b).multiply(rate(input.reserveRate()));reserveMode="A_PLUS_B_RATE";
        }
        BigDecimal inflation=amount(input.inflation()),n=amount(input.interest()),i=amount(input.special());
        BigDecimal c=reserve.add(inflation),total=a.add(b).add(c).add(n).add(i);
        return new Result(MODE,false,money(a),money(b),money(reserve),money(inflation),money(c),money(n),money(i),
            money(total),List.copyOf(lines),reserveMode);
    }
    private static BigDecimal fee(FeeNode node,BigDecimal a,Set<String> ids,List<FeeLine> lines,int depth){
        if(node==null||depth>MAX_DEPTH||!key(node.id())||!ids.add(node.id())||ids.size()>MAX_FEE_ROWS||
            node.children()==null||node.children().size()>MAX_FEE_ROWS)
            throw invalid("INVALID_FEE_TREE");
        // Preserve inactive manual/formula input without using it twice.
        if(node.manualAmount()!=null)amount(node.manualAmount());
        if(node.aRate()!=null)rate(node.aRate());
        BigDecimal result;
        String mode,formula=null,basis=null,ratio=null;
        if(!node.children().isEmpty()){
            mode="CHILD_SUM";result=BigDecimal.ZERO;
            for(var child:node.children())result=result.add(fee(child,a,ids,lines,depth+1));
        }else if(node.manualAmount()!=null){
            mode="MANUAL";result=amount(node.manualAmount());
        }else if(node.aRate()!=null){
            mode="A_RATE";ratio=canonical(rate(node.aRate()));basis=canonical(a);
            formula="A * rate";result=a.multiply(rate(node.aRate()));
        }else throw invalid("MISSING_ACTIVE_FEE_AMOUNT");
        lines.add(new FeeLine(node.id(),mode,money(result),formula,basis,ratio));
        return result;
    }
    private static boolean key(String s){return s!=null&&!s.isBlank()&&s.length()<=200;}
    private static BigDecimal amount(String s){
        // Bounded reference inputs only; missing is never zero.
        if(s==null||!s.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?"))throw invalid("INVALID_OR_MISSING_AMOUNT");
        return new BigDecimal(s);
    }
    private static BigDecimal rate(String s){
        BigDecimal d=amount(s);if(d.compareTo(BigDecimal.ONE)>0)throw invalid("REFERENCE_RATE_LIMIT");return d;
    }
    private static String canonical(BigDecimal d){return d.stripTrailingZeros().toPlainString();}
    private static Money money(BigDecimal d){
        // This display is the reference test's two-place HALF_UP observation.
        // Exact amounts are retained and used for further reference arithmetic.
        return new Money(canonical(d),d.setScale(2,RoundingMode.HALF_UP).toPlainString());
    }
    private static IllegalArgumentException invalid(String code){return new IllegalArgumentException(code);}
}
