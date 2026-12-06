package wcp.expression;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.ControlledFeeExpression.*;
import static wcp.expression.TypedExpressionReference.*;

/** Bounded private stdin bridge: compile the reviewed graph, never calculate. */
public final class FeeGraphCompileCli {
    private static final int MAX_BYTES=1024*1024;
    private static void require(boolean ok){if(!ok)throw new IllegalArgumentException();}
    public static void main(String[] args) {
        try{
            require(args.length==0||(args.length==2&&args[0].equals("--store")));
            byte[] bytes=System.in.readNBytes(MAX_BYTES+1);
            require(bytes.length>0&&bytes.length<=MAX_BYTES);
            String text=new String(bytes,StandardCharsets.UTF_8);
            require(text.endsWith("\n"));
            String[] lines=text.substring(0,text.length()-1).split("\n",-1);
            require(lines.length>=2&&lines.length<=193);
            String[] h=lines[0].split("\t",-1);
            require(h.length==6&&h[0].equals("WCP-FEE-DAG-INPUT-1"));
            Context ctx=new Context(h[1],h[2],h[3],h[4],h[5]);
            List<ExternalSpec> inputs=new ArrayList<>();
            List<Definition> defs=new ArrayList<>();
            for(int line=1;line<lines.length;line++){
                require(lines[line].length()<=16384);
                String[] c=lines[line].split("\t",-1);
                if(c[0].equals("INPUT")){
                    require(c.length==4);
                    inputs.add(new ExternalSpec(c[1],Role.valueOf(c[2]),c[3]));
                    continue;
                }
                require(c[0].equals("NODE")&&c.length>=9);
                String id=c[1],sourceId=c[2],feeCode=c[3],baseType=c[4],review=c[5];
                AmountPolicy policy=policy(c[6]);
                Operation op=switch(c[7]){
                    case "DIRECT_FORMULA" -> new Formula(expression(ctx,c,8));
                    case "TREE_SUM" -> new ChildrenSum(List.copyOf(Arrays.asList(c).subList(8,c.length)));
                    case "MANUAL_AMOUNT" -> {
                        require(c.length==9);
                        yield new ExternalAmount(c[8]);
                    }
                    case "RATE_ON_BASIS" -> {
                        require(c.length>=14);
                        RateDisposition disposition=RateDisposition.valueOf(c[8]);
                        String ratio=c[9].equals("-")?null:c[9];
                        yield new RateOnBasis(expression(ctx,c,10),disposition,ratio);
                    }
                    default -> throw new IllegalArgumentException();
                };
                defs.add(new Definition(id,sourceId,feeCode,baseType,review,op,policy));
            }
            Plan plan=FeeExecutionPlan.compile(ctx,inputs,defs);
            if(args.length==0){
                System.out.println("WCP-FEE-GRAPH-COMPILE "+plan.ordered().size()+" "+plan.sha256());
            }else{
                var artifact=FeePlanSnapshot.freezePlan(plan);
                var store=new LocalFeeSnapshotStore(Path.of(args[1]));
                var disposition=store.put(artifact);
                // Verify actual persisted bytes and recompiled logical plan.
                FeePlanSnapshot.restorePlan(store.read(artifact.sha256()),artifact.sha256(),plan.sha256());
                System.out.println("WCP-FEE-GRAPH-SNAPSHOT "+plan.ordered().size()+" "+plan.sha256()+" "+
                    artifact.sha256()+" "+disposition.name());
            }
        }catch(Exception e){
            // Never relay source text or exception details.
            System.out.println("WCP-FEE-GRAPH-COMPILE BLOCKED");
            System.exit(1);
        }
    }
    private static AmountPolicy policy(String text){
        if(text.equals("EXACT"))return new Exact();
        require(text.matches("ROUND:[0-8]:(HALF_UP|HALF_EVEN|DOWN|UP)"));
        String[] fields=text.split(":",-1);
        return new Rounded(Integer.parseInt(fields[1]),RoundPolicy.valueOf(fields[2]));
    }
    private static CompiledRule expression(Context ctx,String[] c,int offset){
        require(c.length>=offset+3&&c[offset+2].matches("[1-9][0-9]?"));
        int n=Integer.parseInt(c[offset+2]);
        require(n<=64&&c.length==offset+3+3*n);
        byte[] bytes=Base64.getDecoder().decode(c[offset+1]);
        require(bytes.length>0&&bytes.length<=4096);
        String text=new String(bytes,StandardCharsets.UTF_8);
        Map<String,Slot> slots=new HashMap<>();
        for(int i=offset+3;i<c.length;i+=3)
            require(slots.put(c[i],new Slot(c[i+1],Role.valueOf(c[i+2])))==null);
        return ControlledFeeExpression.compile(new SourceRule(ctx.profile(),ctx.sourceBlobSha1(),
                c[2],c[3],c[4],c[offset]),text,slots);
    }
}
