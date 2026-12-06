package wcp.calculation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/** Explicit synthetic mechanism only. No industry rules, I/O or framework dependencies. */
public final class SyntheticCalculator {
    public static final String ENGINE_VERSION="SYNTH-BIGDECIMAL-1";
    private SyntheticCalculator() {}
    public record Resource(String id,String sourceId,String lineId,String sourceRef,String unit,
                           String consumption,String basePrice,String price) {}
    public record Item(String id,String quotaId,String sourceRef,String unit,String basis,String quantity,List<Resource> resources) {}
    public record Fee(String code,String state,String rate) {}
    public record Issue(String code,String targetId) {}
    public record ResourceResult(String resourceId,String amountQuantity,String amount) {}
    public record ItemResult(String itemId,String factor,String direct,List<ResourceResult> resources) {}
    public record Result(List<Issue> issues,List<ItemResult> items,String direct,String fee,String unroundedTotal,String total) {
        public boolean success() { return issues.isEmpty(); }
    }
    private static BigDecimal d(String s) { return new BigDecimal(s); }
    private static String s(BigDecimal d) { return d.stripTrailingZeros().toPlainString(); }
    public static Result calculate(List<Item> items,Fee fee) {
        List<Issue> issues=new ArrayList<>();
        if(items.isEmpty()) issues.add(new Issue("NO_ITEMS","section"));
        if(items.size()>100) issues.add(new Issue("ITEM_LIMIT","section"));
        if(!"FEE-DEMO".equals(fee.code())||(!"ENABLED".equals(fee.state())&&!"DISABLED".equals(fee.state())))
            issues.add(new Issue("MISSING_OR_UNSUPPORTED_RATE",fee.code()));
        else if("ENABLED".equals(fee.state())&&(fee.rate()==null||d(fee.rate()).signum()<0||d(fee.rate()).compareTo(BigDecimal.ONE)>0))
            issues.add(new Issue("MISSING_OR_INVALID_RATE",fee.code()));
        else if("DISABLED".equals(fee.state())&&fee.rate()!=null)
            issues.add(new Issue("INVALID_DISABLED_RATE",fee.code()));
        for(Item item:items) {
            if(item.quantity()==null) issues.add(new Issue("MISSING_QUANTITY",item.id()));
            else if(d(item.quantity()).signum()<0) issues.add(new Issue("INVALID_QUANTITY",item.id()));
            if(!"SYNTH-ARITH-001".equals(item.quotaId())||!"m3".equals(item.unit())||item.basis()==null||d(item.basis()).compareTo(new BigDecimal("100"))!=0)
                issues.add(new Issue("UNSUPPORTED_QUOTA",item.id()));
            if(item.resources().size()!=3||!item.resources().stream().map(Resource::sourceId).sorted().toList()
                .equals(List.of("DEMO-LABOR","DEMO-MACHINE","DEMO-MATERIAL")))
                issues.add(new Issue("RESOURCE_SET_MISMATCH",item.id()));
            for(Resource resource:item.resources()) {
                if(resource.consumption()==null||d(resource.consumption()).signum()<0)
                    issues.add(new Issue("MISSING_OR_INVALID_CONSUMPTION",resource.id()));
                if(resource.price()==null) issues.add(new Issue("MISSING_PRICE",resource.id()));
                else if(d(resource.price()).signum()<0) issues.add(new Issue("INVALID_PRICE",resource.id()));
            }
        }
        if(!issues.isEmpty()) return new Result(List.copyOf(issues),List.of(),null,null,null,null);
        BigDecimal direct=BigDecimal.ZERO;
        List<ItemResult> results=new ArrayList<>();
        for(Item item:items) {
            BigDecimal factor=ExactDecimal.quantityFactor(d(item.quantity()),d(item.basis()));
            BigDecimal itemDirect=BigDecimal.ZERO;
            List<ResourceResult> lines=new ArrayList<>();
            for(Resource resource:item.resources()) {
                BigDecimal amount=ExactDecimal.resourceAmount(d(resource.consumption()),factor,d(resource.price()));
                itemDirect=itemDirect.add(amount);
                lines.add(new ResourceResult(resource.id(),s(d(resource.consumption()).multiply(factor)),s(amount)));
            }
            direct=direct.add(itemDirect);
            results.add(new ItemResult(item.id(),s(factor),s(itemDirect),List.copyOf(lines)));
        }
        BigDecimal charge="ENABLED".equals(fee.state())?direct.multiply(d(fee.rate())):BigDecimal.ZERO;
        BigDecimal total=direct.add(charge);
        return new Result(List.of(),List.copyOf(results),s(direct),s(charge),s(total),total.setScale(2,RoundingMode.HALF_UP).toPlainString());
    }
}
