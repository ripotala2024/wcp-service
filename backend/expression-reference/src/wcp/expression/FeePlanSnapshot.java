package wcp.expression;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.ControlledFeeExpression.*;
import static wcp.expression.TypedExpressionReference.*;

/**
 * Versioned, bounded, canonical reference-only archives. No ObjectInputStream,
 * Java object serialization, external expression engine source execution, or DB.
 * Digests are content identity, not signatures or authorization. The caller
 * must obtain expected pins from its own trusted immutable run record.
 */
public final class FeePlanSnapshot {
    public static final String FORMAT = "WCP-FEE-SNAPSHOT-1";
    public static final int MAX_BYTES = 8*1024*1024;
    private static final int MAX_ENCODED = 4*((MAX_BYTES+2)/3);
    private static final int MAX_FIELD = 8192;
    private FeePlanSnapshot() {}

    public record Artifact(String sha256, String base64) {
        @Override public String toString() { return "FeeSnapshotArtifact[content redacted]"; }
    }
    public record Pins(String runId,String scopeRef,String executorRevision,
                       String planSha256,String inputSha256,
                       String planArtifactSha256,String inputArtifactSha256) {}
    public record Execution(FeeExecutionPlan.Result result,Artifact receipt) {}

    public static Artifact freezePlan(Plan plan) {
        require(plan!=null,"PLAN_REQUIRED");
        checkEnvelope(plan.context(),NumericEnvelope.valueOf(plan.numericEnvelope()));
        Writer w=header("PLAN");
        Context c=plan.context();
        w.fields(plan.sha256(),plan.numericEnvelope(),c.profile(),c.sourceRevision(),c.sourceBlobSha1(),
            c.bindingReviewSha256(),c.precisionPolicyVersion());
        w.number(plan.inputs().size());
        for(ExternalSpec s:new TreeMap<>(plan.inputs()).values())
            w.fields(s.id(),s.role().name(),s.evidenceRef());
        w.number(plan.ordered().size());
        for(Definition d:plan.ordered()) {
            w.fields(d.id(),d.sourceId(),d.feeCode(),d.baseType(),d.reviewRef());
            if(d.amountPolicy() instanceof Exact) w.field("EXACT");
            else if(d.amountPolicy() instanceof Rounded a) {
                w.field("ROUND"); w.number(a.scale()); w.field(a.rounding().name());
            } else throw fail("SNAPSHOT_AMOUNT_POLICY");
            if(d.operation() instanceof Formula f) {
                w.field("FORMULA"); writeRule(w,f.rule());
            } else if(d.operation() instanceof RateOnBasis a) {
                w.fields("RATE_ON_BASIS",a.disposition().name());
                w.optional(a.ratioInputId()); writeRule(w,a.basis());
            } else if(d.operation() instanceof ChildrenSum s) {
                w.field("CHILDREN_SUM"); w.number(s.children().size());
                for(String child:s.children())w.field(child);
            } else if(d.operation() instanceof ExternalAmount a) {
                w.fields("EXTERNAL_AMOUNT",a.inputId());
            } else throw fail("SNAPSHOT_OPERATION");
        }
        return pack(w.bytes());
    }

    public static Plan restorePlan(Artifact artifact,String expectedArtifactSha256,String expectedPlanSha256) {
        require(digest(expectedPlanSha256),"SNAPSHOT_EXPECTED_PLAN_REQUIRED");
        byte[] bytes=verifiedBytes(artifact,expectedArtifactSha256);
        Reader r=reader(bytes,"PLAN");
        String claimedPlan=r.field();
        require(expectedPlanSha256.equals(claimedPlan),"SNAPSHOT_PLAN_IDENTITY");
        NumericEnvelope envelope=enumeration(NumericEnvelope.class,r.field());
        Context c=new Context(r.field(),r.field(),r.field(),r.field(),r.field());
        checkEnvelope(c,envelope);
        int n=r.count(128);
        List<ExternalSpec> inputs=new ArrayList<>();
        for(int i=0;i<n;i++)inputs.add(new ExternalSpec(r.field(),enumeration(Role.class,r.field()),r.field()));
        int m=r.count(64);
        List<Definition> defs=new ArrayList<>();
        for(int i=0;i<m;i++) {
            String id=r.field(),sourceId=r.field(),code=r.field(),baseType=r.field(),review=r.field();
            AmountPolicy policy=switch(r.field()) {
                case "EXACT" -> new Exact();
                case "ROUND" -> new Rounded(r.count(8),enumeration(RoundPolicy.class,r.field()));
                default -> throw fail("SNAPSHOT_AMOUNT_POLICY");
            };
            Operation op=switch(r.field()) {
                case "FORMULA" -> new Formula(readRule(r));
                case "RATE_ON_BASIS" -> {
                    RateDisposition state=enumeration(RateDisposition.class,r.field());
                    String ratio=r.optional();
                    yield new RateOnBasis(readRule(r),state,ratio);
                }
                case "CHILDREN_SUM" -> {
                    List<String> children=new ArrayList<>();
                    int k=r.count(64);
                    for(int j=0;j<k;j++)children.add(r.field());
                    yield new ChildrenSum(children);
                }
                case "EXTERNAL_AMOUNT" -> new ExternalAmount(r.field());
                default -> throw fail("SNAPSHOT_OPERATION");
            };
            defs.add(new Definition(id,sourceId,code,baseType,review,op,policy));
        }
        r.end();
        Plan plan=FeeExecutionPlan.compile(c,inputs,defs,envelope);
        require(plan.sha256().equals(expectedPlanSha256),"SNAPSHOT_RECOMPILED_PLAN_MISMATCH");
        require(freezePlan(plan).equals(artifact),"SNAPSHOT_NON_CANONICAL");
        return plan;
    }

    private static void writeRule(Writer w,CompiledRule rule) {
        SourceRule s=rule.source();
        w.fields(s.profile(),s.sourceBlobSha1(),s.sourceId(),s.feeCode(),s.baseType(),s.expressionSha256(),
            rule.planSha256(),rule.originalExpression());
        w.number(rule.slots().size());
        for(var entry:new TreeMap<>(rule.slots()).entrySet())
            w.fields(entry.getKey(),entry.getValue().valueId(),entry.getValue().role().name());
    }
    private static CompiledRule readRule(Reader r) {
        SourceRule source=new SourceRule(r.field(),r.field(),r.field(),r.field(),r.field(),r.field());
        String expected=r.field(),text=r.field();
        int n=r.count(64);
        Map<String,Slot> slots=new HashMap<>();
        for(int i=0;i<n;i++) {
            String name=r.field(),id=r.field();
            require(slots.putIfAbsent(name,new Slot(id,enumeration(Role.class,r.field())))==null,"SNAPSHOT_DUPLICATE_SLOT");
        }
        CompiledRule rule=ControlledFeeExpression.compile(source,text,slots);
        require(rule.planSha256().equals(expected),"SNAPSHOT_RECOMPILED_RULE_MISMATCH");
        return rule;
    }

    public static Artifact freezeInputs(Plan plan,Map<String,ExternalValue> values) {
        require(plan!=null && values!=null && values.size()<=128,"SNAPSHOT_INPUT_LIMIT");
        // Copy before validating and writing, so the encoded bytes describe
        // the same complete external value set that was fingerprinted.
        Map<String,ExternalValue> stable=new HashMap<>(values);
        String inputSha=FeeExecutionPlan.inputFingerprint(plan,stable);
        Writer w=header("INPUT");
        w.fields(plan.sha256(),inputSha);
        w.number(stable.size());
        for(var e:new TreeMap<>(stable).entrySet()) {
            ExternalValue v=e.getValue();
            w.fields(e.getKey(),v.role().name(),v.decimal(),v.evidenceRef(),v.evidenceSha256());
        }
        return pack(w.bytes());
    }
    public static Map<String,ExternalValue> restoreInputs(Plan plan,Artifact artifact,
            String expectedArtifactSha256,String expectedInputSha256) {
        require(plan!=null && digest(expectedInputSha256),"SNAPSHOT_EXPECTED_INPUT_REQUIRED");
        Reader r=reader(verifiedBytes(artifact,expectedArtifactSha256),"INPUT");
        require(plan.sha256().equals(r.field()) && expectedInputSha256.equals(r.field()),"SNAPSHOT_INPUT_IDENTITY");
        int n=r.count(128);
        Map<String,ExternalValue> values=new HashMap<>();
        for(int i=0;i<n;i++) {
            String id=r.field();
            ExternalValue v=new ExternalValue(enumeration(Role.class,r.field()),r.field(),r.field(),r.field());
            require(values.putIfAbsent(id,v)==null,"SNAPSHOT_DUPLICATE_INPUT");
        }
        r.end();
        require(FeeExecutionPlan.inputFingerprint(plan,values).equals(expectedInputSha256),"SNAPSHOT_RECOMPILED_INPUT_MISMATCH");
        require(freezeInputs(plan,values).equals(artifact),"SNAPSHOT_NON_CANONICAL");
        return Map.copyOf(values);
    }

    // No live source/catalog/default-version lookup. Caller explicitly pins
    // the artifact hashes and the declared executor revision/scope/run identity.
    public static Execution execute(Artifact planArtifact,Artifact inputArtifact,Pins pins) {
        validatePins(pins);
        Plan plan=restorePlan(planArtifact,pins.planArtifactSha256(),pins.planSha256());
        var inputs=restoreInputs(plan,inputArtifact,pins.inputArtifactSha256(),pins.inputSha256());
        var result=new FeeExecutionPlan(NumericEnvelope.valueOf(plan.numericEnvelope())).evaluate(plan,plan.sha256(),inputs);
        return new Execution(result,receipt(pins,result));
    }

    /** Read a pinned archived trace only. This does NOT rerun the calculation. */
    public static FeeExecutionPlan.Result inspect(Artifact artifact,String expectedReceiptSha256,Pins pins) {
        validatePins(pins);
        Reader r=reader(verifiedBytes(artifact,expectedReceiptSha256),"RECEIPT");
        require(pins.equals(readPins(r)),"SNAPSHOT_RUN_IDENTITY");
        String planSha=r.field(),inputSha=r.field();
        require(planSha.equals(pins.planSha256())&&inputSha.equals(pins.inputSha256()),"SNAPSHOT_RESULT_IDENTITY");
        // This reference archive may never express adoption/calculation/issue flags.
        require(r.count(0)==0,"SNAPSHOT_FLAGS");
        int n=r.count(64);
        require(n>0,"SNAPSHOT_EMPTY_RESULT");
        List<FeeTrace> fees=new ArrayList<>();
        for(int i=0;i<n;i++) {
            String id=r.field(),sourceId=r.field(),feeCode=r.field(),baseType=r.field(),reviewRef=r.field(),op=r.field();
            List<Dependency> deps=new ArrayList<>();
            int k=r.count(128);
            for(int j=0;j<k;j++)deps.add(new Dependency(r.field(),enumeration(Role.class,r.field()),r.field(),r.field(),r.field()));
            List<Step> steps=new ArrayList<>();
            int z=r.count(128);
            for(int j=0;j<z;j++) {
                String operation=r.field(),executor=r.field();
                int o=r.count(2);
                List<String> operands=new ArrayList<>();
                for(int p=0;p<o;p++)operands.add(r.field());
                steps.add(new Step(operation,executor,List.copyOf(operands),r.optionalScale(),r.field(),r.field()));
            }
            fees.add(new FeeTrace(id,sourceId,feeCode,baseType,reviewRef,op,List.copyOf(deps),List.copyOf(steps),
                r.optional(),r.optional(),r.optional(),r.field(),r.field(),r.optionalScale(),r.field()));
        }
        r.end();
        FeeExecutionPlan.Result result=new FeeExecutionPlan.Result(planSha,inputSha,List.copyOf(fees),false,false,false);
        require(receipt(pins,result).equals(artifact),"SNAPSHOT_NON_CANONICAL");
        return result;
    }

    /** Recompile, execute and compare the entire receipt, not just the total. */
    public static FeeExecutionPlan.Result replay(Artifact plan,Artifact inputs,Artifact archivedReceipt,
            String expectedReceiptSha256,Pins pins) {
        inspect(archivedReceipt,expectedReceiptSha256,pins);
        Execution now=execute(plan,inputs,pins);
        require(now.receipt().equals(archivedReceipt),"SNAPSHOT_REPLAY_DIFFERENCE");
        return now.result();
    }

    private static Artifact receipt(Pins pins,FeeExecutionPlan.Result result) {
        require(result!=null&&pins.planSha256().equals(result.planSha256())&&pins.inputSha256().equals(result.inputSha256())
            &&!result.adoptionAllowed()&&!result.calculationAllowed()&&!result.issueAllowed(),"SNAPSHOT_RESULT_IDENTITY");
        Writer w=header("RECEIPT");
        writePins(w,pins);
        w.fields(result.planSha256(),result.inputSha256());w.number(0);
        w.number(result.fees().size());
        for(FeeTrace f:result.fees()) {
            w.fields(f.id(),f.sourceId(),f.feeCode(),f.baseType(),f.reviewRef(),f.operation());
            w.number(f.dependencies().size());
            for(Dependency d:f.dependencies())w.fields(d.id(),d.role().name(),d.decimal(),d.evidenceRef(),d.evidenceSha256());
            w.number(f.expressionSteps().size());
            for(Step s:f.expressionSteps()) {
                w.fields(s.operation(),s.executor());w.number(s.operands().size());
                for(String o:s.operands())w.field(o);
                w.scale(s.scale());w.fields(s.rounding(),s.result());
            }
            w.optional(f.rateDisposition());w.optional(f.basis());w.optional(f.ratio());
            w.fields(f.unrounded(),f.amount());w.scale(f.scale());w.field(f.rounding());
        }
        return pack(w.bytes());
    }

    private static void validatePins(Pins p) {
        require(p!=null&&ref(p.runId())&&ref(p.scopeRef())&&p.executorRevision()!=null&&p.executorRevision().matches("[0-9a-f]{40}")
            &&digest(p.planSha256())&&digest(p.inputSha256())&&digest(p.planArtifactSha256())&&digest(p.inputArtifactSha256()),
            "SNAPSHOT_PINS_REQUIRED");
    }
    private static void writePins(Writer w,Pins p) {
        w.fields(p.runId(),p.scopeRef(),p.executorRevision(),p.planSha256(),p.inputSha256(),
            p.planArtifactSha256(),p.inputArtifactSha256());
    }
    private static Pins readPins(Reader r) {
        return new Pins(r.field(),r.field(),r.field(),r.field(),r.field(),r.field(),r.field());
    }
    private static void checkEnvelope(Context context,NumericEnvelope envelope) {
        // Wide intermediate envelope remains reserved for the exact author
        // reference context. It is not a way to import a wider industry plan.
        require(envelope==NumericEnvelope.DEFAULT||OrdinaryFeeDagReference.ownsContext(context),"SNAPSHOT_WIDE_CONTEXT_FORBIDDEN");
    }
    private static Writer header(String kind) {
        Writer w=new Writer();
        w.fields(FORMAT,kind,FeeExecutionPlan.VERSION,COMPILER,"QLEXPRESS_4_1_4");
        return w;
    }
    private static Reader reader(byte[] bytes,String kind) {
        Reader r=new Reader(bytes);
        require(FORMAT.equals(r.field())&&kind.equals(r.field())&&FeeExecutionPlan.VERSION.equals(r.field())
            &&COMPILER.equals(r.field())&&"QLEXPRESS_4_1_4".equals(r.field()),"SNAPSHOT_VERSION_OR_KIND");
        return r;
    }

    /** Convert exact persisted bytes to an immutable artifact using an external digest pin. */
    public static Artifact fromBytes(byte[] bytes,String expectedSha256) {
        require(bytes!=null&&bytes.length>0&&bytes.length<=MAX_BYTES,"SNAPSHOT_SIZE");
        Artifact a=pack(bytes.clone());
        require(digest(expectedSha256)&&a.sha256().equals(expectedSha256),"SNAPSHOT_DIGEST_MISMATCH");
        return a;
    }
    /** Returns a defensive byte copy only after checking its independent pin. */
    public static byte[] verifiedBytes(Artifact artifact,String expectedSha256) {
        require(artifact!=null&&digest(expectedSha256)&&expectedSha256.equals(artifact.sha256()),"SNAPSHOT_DIGEST_MISMATCH");
        String encoded=artifact.base64();
        require(encoded!=null&&!encoded.isEmpty()&&encoded.length()<=MAX_ENCODED,"SNAPSHOT_SIZE");
        byte[] raw;
        try {raw=Base64.getDecoder().decode(encoded);}
        catch(IllegalArgumentException e){throw fail("SNAPSHOT_ENCODING");}
        require(raw.length>0&&raw.length<=MAX_BYTES,"SNAPSHOT_SIZE");
        require(Base64.getEncoder().encodeToString(raw).equals(encoded),"SNAPSHOT_ENCODING");
        require(hash(raw).equals(expectedSha256),"SNAPSHOT_DIGEST_MISMATCH");
        return raw;
    }
    private static Artifact pack(byte[] bytes) {
        require(bytes.length>0&&bytes.length<=MAX_BYTES,"SNAPSHOT_SIZE");
        return new Artifact(hash(bytes),Base64.getEncoder().encodeToString(bytes));
    }
    private static String hash(byte[] bytes) {
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}
        catch(Exception e){throw new IllegalStateException(e);}
    }
    private static boolean digest(String s){return s!=null&&s.matches("[0-9a-f]{64}");}
    private static boolean ref(String s){return s!=null&&s.matches("[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}");}
    private static <E extends Enum<E>> E enumeration(Class<E> kind,String name) {
        try{return Enum.valueOf(kind,name);}catch(IllegalArgumentException e){throw fail("SNAPSHOT_ENUM");}
    }
    private static void require(boolean ok,String code){if(!ok)throw fail(code);}
    private static IllegalArgumentException fail(String code){return new IllegalArgumentException(code);}

    private static final class Writer {
        final ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        final DataOutputStream out=new DataOutputStream(bytes);
        void number(int n) {
            require(bytes.size()<=MAX_BYTES-4,"SNAPSHOT_SIZE");
            try{out.writeInt(n);}catch(IOException e){throw new IllegalStateException(e);}
        }
        void field(String s) {
            require(s!=null&&s.length()<=MAX_FIELD,"SNAPSHOT_FIELD");
            byte[] b=s.getBytes(StandardCharsets.UTF_8);
            require(b.length<=MAX_FIELD&&new String(b,StandardCharsets.UTF_8).equals(s)
                &&bytes.size()<=MAX_BYTES-4-b.length,"SNAPSHOT_FIELD");
            number(b.length);
            try{out.write(b);}catch(IOException e){throw new IllegalStateException(e);}
        }
        void fields(String... s){for(String v:s)field(v);}
        void optional(String s){if(s==null)number(-1);else field(s);}
        void scale(Integer scale){number(scale==null?-1:scale);}
        byte[] bytes(){return bytes.toByteArray();}
    }

    private static final class Reader {
        final ByteArrayInputStream bytes;
        final DataInputStream in;
        Reader(byte[] b){bytes=new ByteArrayInputStream(b);in=new DataInputStream(bytes);}
        int number(){
            try{return in.readInt();}catch(IOException e){throw fail("SNAPSHOT_TRUNCATED");}
        }
        int count(int max){int n=number();require(n>=0&&n<=max,"SNAPSHOT_COUNT");return n;}
        String field(){return text(number());}
        String optional(){int n=number();return n==-1?null:text(n);}
        Integer optionalScale(){
            int n=number();require(n>=-1&&n<=48,"SNAPSHOT_SCALE");return n==-1?null:n;
        }
        String text(int n){
            require(n>=0&&n<=MAX_FIELD,"SNAPSHOT_FIELD");
            require(n<=bytes.available(),"SNAPSHOT_TRUNCATED");
            byte[] raw=new byte[n];
            try{in.readFully(raw);}catch(IOException e){throw fail("SNAPSHOT_TRUNCATED");}
            String s=new String(raw,StandardCharsets.UTF_8);
            require(Arrays.equals(s.getBytes(StandardCharsets.UTF_8),raw),"SNAPSHOT_UTF8");
            return s;
        }
        void end(){require(bytes.available()==0,"SNAPSHOT_TRAILING_BYTES");}
    }
}
