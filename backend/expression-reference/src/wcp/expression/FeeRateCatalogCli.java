package wcp.expression;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import wcp.calculation.RateCandidateReference;
import wcp.calculation.RateCandidateReference.Cell;
import wcp.calculation.RateCandidateReference.Key;
import static wcp.expression.FeeRateBinding.*;

/** Bounded local stdin bridge for a source projection prepared by the
 * authorized Node importer. This bridge does not itself prove the original
 * CSV source, an industry approval, or production rate adoption. */
public final class FeeRateCatalogCli {
    private static final int MAX_BYTES=4*1024*1024;
    private static void require(boolean b){if(!b)throw new IllegalArgumentException();}
    public static void main(String[] args){
        try{
            require(args.length==1);
            byte[] raw=System.in.readNBytes(MAX_BYTES+1);
            require(raw.length>0&&raw.length<=MAX_BYTES);
            String text=new String(raw,StandardCharsets.UTF_8);
            require(Arrays.equals(raw,text.getBytes(StandardCharsets.UTF_8))&&text.endsWith("\n"));
            String[] lines=text.substring(0,text.length()-1).split("\n",-1);
            require(lines.length>=2&&lines.length<=RateCandidateReference.MAX_ROWS+1);
            String[] h=lines[0].split("\t",-1);
            require(h.length==7&&h[0].equals("WCP-RATE-CATALOG-INPUT-1")
                &&h[6].matches("[1-9][0-9]{0,3}"));
            int expected=Integer.parseInt(h[6]);
            require(expected<=RateCandidateReference.MAX_ROWS&&lines.length==expected+1);
            CatalogIdentity identity=new CatalogIdentity(h[1],h[2],h[3],h[4],h[5]);
            List<Cell> cells=new ArrayList<>();
            for(int i=1;i<lines.length;i++){
                require(lines[i].length()<=2048);
                String[] c=lines[i].split("\t",-1);
                require(c.length==11&&c[0].equals("CELL"));
                cells.add(new Cell(c[1],new Key(c[2],c[3],c[4],c[5],c[6],c[7],c[8],c[9]),c[10]));
            }
            var artifact=freezeCatalog(identity,cells);
            var store=new LocalFeeSnapshotStore(Path.of(args[0]));
            var disposition=store.put(artifact);
            var actual=restoreCatalog(store.read(artifact.sha256()),artifact.sha256(),identity);
            require(actual.cells().size()==expected);
            System.out.println("WCP-RATE-CATALOG-FROZEN "+expected+" "+identity.sourcePayloadSha256()+" "+
                artifact.sha256()+" "+disposition.name());
        }catch(Exception e){
            // Do not print private paths, cells, raw data or stack traces.
            System.out.println("WCP-RATE-CATALOG-FROZEN BLOCKED");System.exit(1);
        }
    }
}
