package wcp.expression;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static wcp.expression.ControlledFeeExpression.*;
import static wcp.expression.TypedExpressionReference.*;

/** Internal bounded stdin protocol for the offline source review tool.
 * No raw expression, source identity, value or exception detail is logged.
 * This process compiles only; it never evaluates a fee or writes business data.
 */
public final class ControlledFeeBindingCli {
    private static final int MAX_BYTES = 1024 * 1024;
    private static void require(boolean b) { if (!b) throw new IllegalArgumentException(); }

    public static void main(String[] args) {
        try {
            require(args.length == 0);
            byte[] input = System.in.readNBytes(MAX_BYTES + 1);
            require(input.length > 0 && input.length <= MAX_BYTES);
            String text = new String(input, StandardCharsets.UTF_8);
            require(text.endsWith("\n"));
            String[] lines = text.substring(0, text.length()-1).split("\n",-1);
            require(lines.length > 0 && lines.length <= 64);
            Set<String> identities = new HashSet<>();
            List<String> plans = new ArrayList<>();
            for(String line : lines) {
                require(line.length() <= 16384);
                String[] c = line.split("\t",-1);
                require(c.length >= 8 && c[7].matches("[1-9][0-9]?"));
                int n = Integer.parseInt(c[7]);
                require(n <= 64 && c.length == 8+3*n);
                SourceRule source = new SourceRule(c[0],c[1],c[2],c[3],c[4],c[5]);
                require(identities.add(c[0]+"\n"+c[1]+"\n"+c[2]));
                byte[] raw = Base64.getDecoder().decode(c[6]);
                require(raw.length <= 4096);
                String expression = new String(raw,StandardCharsets.UTF_8);
                Map<String, Slot> slots = new HashMap<>();
                for(int i=8;i<c.length;i+=3) {
                    require(slots.put(c[i],new Slot(c[i+1],Role.valueOf(c[i+2]))) == null);
                }
                plans.add(ControlledFeeExpression.compile(source,expression,slots).planSha256());
            }
            plans.sort(String::compareTo);
            String planSetSha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(String.join("\n",plans).getBytes(StandardCharsets.UTF_8)));
            System.out.println("WCP-FEE-BINDING-COMPILE "+plans.size()+" "+planSetSha);
        } catch (Exception e) {
            System.out.println("WCP-FEE-BINDING-COMPILE BLOCKED");
            System.exit(1);
        }
    }
}
