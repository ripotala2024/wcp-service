package wcp.expression;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.CountDownLatch;

import static wcp.expression.FeePlanSnapshot.*;
import static wcp.expression.FeeExecutionPlan.*;
import static wcp.expression.TypedExpressionReference.Role;

public final class LocalFeeSnapshotStoreProbe {
    private static int count;
    @FunctionalInterface private interface Action{void run()throws Exception;}
    private static void ok(boolean yes){if(!yes)throw new AssertionError("STORE_CHECK_"+(count+1));count++;}
    private static void reject(Action a,String code)throws Exception{
        try{a.run();throw new AssertionError("UNEXPECTED_ACCEPT_"+code);}
        catch(IllegalArgumentException e){ok(code.equals(e.getMessage()));}
    }
    private static Path privateDir(Path p)throws Exception{
        return Files.createDirectory(p,PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------"))).toRealPath();
    }
    public static void main(String[] args)throws Exception{
        if(args.length!=1)throw new IllegalArgumentException("PROBE_ARGS");
        Path root=privateDir(Path.of(args[0]));
        Path dir=privateDir(root.resolve("archive"));
        var store=new LocalFeeSnapshotStore(dir);
        var ctx=new Context("SYNTHETIC.STORE","a".repeat(40),"b".repeat(40),"c".repeat(64),"precision:test");
        var plan=FeeExecutionPlan.compile(ctx,List.of(new ExternalSpec("x",Role.FEE_AMOUNT,"source:x")),
            List.of(new Definition("manual","1","Manual","-1","review:manual",new ExternalAmount("x"),new Exact())));
        var artifact=freezePlan(plan);
        ok(store.put(artifact)==LocalFeeSnapshotStore.Disposition.STORED);
        Path file=dir.resolve(artifact.sha256()+".wcp");
        ok(Files.getPosixFilePermissions(file).equals(PosixFilePermissions.fromString("r--------")));
        Object key=Files.readAttributes(file,java.nio.file.attribute.BasicFileAttributes.class).fileKey();
        ok(store.put(artifact)==LocalFeeSnapshotStore.Disposition.ALREADY_PRESENT);
        ok(key.equals(Files.readAttributes(file,java.nio.file.attribute.BasicFileAttributes.class).fileKey()));
        ok(new LocalFeeSnapshotStore(dir).read(artifact.sha256()).equals(artifact));
        ok(restorePlan(store.read(artifact.sha256()),artifact.sha256(),plan.sha256()).sha256().equals(plan.sha256()));
        reject(()->store.read("../outside"),"SNAPSHOT_STORE_DIGEST_REQUIRED");
        reject(()->store.put(new Artifact("d".repeat(64),artifact.base64())),"SNAPSHOT_DIGEST_MISMATCH");
        try(var files=Files.list(dir)){ok(files.count()==1);}

        // Concurrent publication of the same digest is single-winner and
        // content-idempotent; neither writer replaces the winner.
        var values=java.util.Map.of("x",new ExternalValue(Role.FEE_AMOUNT,"12.30","source:x","d".repeat(64)));
        var input=freezeInputs(plan,values);
        var pool=Executors.newFixedThreadPool(4);
        var gate=new CountDownLatch(1);
        List<java.util.concurrent.Future<LocalFeeSnapshotStore.Disposition>> futures=new ArrayList<>();
        try{
            for(int i=0;i<4;i++)futures.add(pool.submit(()->{gate.await();return new LocalFeeSnapshotStore(dir).put(input);}));
            gate.countDown();
            int stored=0,existing=0;
            for(var f:futures){if(f.get()==LocalFeeSnapshotStore.Disposition.STORED)stored++;else existing++;}
            ok(stored==1&&existing==3);
        }finally{pool.shutdownNow();}
        ok(store.read(input.sha256()).equals(input));
        try(var files=Files.list(dir)){ok(files.count()==2);}

        // A named symlink is not read or replaced.
        Path links=privateDir(root.resolve("links"));
        Path link=links.resolve(artifact.sha256()+".wcp");
        Files.createSymbolicLink(link,file);
        var linkStore=new LocalFeeSnapshotStore(links);
        reject(()->linkStore.put(artifact),"SNAPSHOT_STORE_INVALID_ARCHIVE");
        ok(Files.isSymbolicLink(link));
        try(var files=Files.list(links)){ok(files.count()==1);}
        Path dirLink=root.resolve("dirlink");
        Files.createSymbolicLink(dirLink,dir);
        reject(()->new LocalFeeSnapshotStore(dirLink),"SNAPSHOT_STORE_CANONICAL_DIRECTORY");

        // Wrong bytes under the expected name fail even if readable and private.
        Path corrupt=privateDir(root.resolve("corrupt"));
        Path bad=corrupt.resolve(artifact.sha256()+".wcp");
        Files.write(bad,new byte[]{1,2,3},StandardOpenOption.CREATE_NEW);
        Files.setPosixFilePermissions(bad,PosixFilePermissions.fromString("r--------"));
        var badStore=new LocalFeeSnapshotStore(corrupt);
        reject(()->badStore.read(artifact.sha256()),"SNAPSHOT_DIGEST_MISMATCH");
        reject(()->badStore.put(artifact),"SNAPSHOT_DIGEST_MISMATCH");
        ok(java.util.Arrays.equals(Files.readAllBytes(bad),new byte[]{1,2,3}));
        try(var files=Files.list(corrupt)){ok(files.count()==1);}

        Path shared=privateDir(root.resolve("shared"));
        Files.setPosixFilePermissions(shared,PosixFilePermissions.fromString("rwxr-x---"));
        reject(()->new LocalFeeSnapshotStore(shared),"SNAPSHOT_STORE_PRIVATE_DIRECTORY_REQUIRED");
        reject(()->new LocalFeeSnapshotStore(Path.of("relative")),"SNAPSHOT_STORE_ABSOLUTE_DIRECTORY");
        System.out.println("WCP-LOCAL-FEE-SNAPSHOT-STORE PASS "+count+" assertions (private local reference store only)");
    }
}
