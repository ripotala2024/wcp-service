package wcp.calculation;

import java.util.List;
import wcp.calculation.SyntheticCalculator.Item;
import wcp.calculation.SyntheticCalculator.Resource;
import wcp.calculation.SyntheticCalculator.Fee;

public final class SyntheticCalculatorTest {
    private static int count;
    private static void check(boolean condition) { if(!condition) throw new AssertionError("synthetic assertion "+count); count++; }
    private static Item item(String id,String qty,String material) {
        return new Item(id,"SYNTH-ARITH-001","fixture","m3","100",qty,List.of(
            new Resource(id+"-1","DEMO-LABOR","1","fixture","day","0.4","100","100"),
            new Resource(id+"-2","DEMO-MATERIAL","2","fixture","unit","2","30",material),
            new Resource(id+"-3","DEMO-MACHINE","3","fixture","shift","0.2","200","200")));
    }
    private static SyntheticCalculator.Result run(String qty,String price,String state,String rate) {
        return SyntheticCalculator.calculate(List.of(item("A",qty,price)),new Fee("FEE-DEMO",state,rate));
    }
    public static void main(String[] args) {
        var a=run("250","30","ENABLED","0.10");
        check(a.success()); check("385.00".equals(a.total())); check("350".equals(a.direct())); check("35".equals(a.fee()));
        check("2.5".equals(a.items().get(0).factor())); check("1".equals(a.items().get(0).resources().get(0).amountQuantity()));
        check("150".equals(a.items().get(0).resources().get(1).amount()));
        check("396.00".equals(run("250","32","ENABLED","0.10").total()));
        check("770.00".equals(run("500","30","ENABLED","0.10").total()));
        check("350.00".equals(run("250","30","ENABLED","0").total()));
        check("350.00".equals(run("250","30","DISABLED",null).total()));
        check(!run("250","30","MISSING",null).success());
        check(!run(null,"30","ENABLED","0.1").success());
        check(!run("0",null,"ENABLED","0.1").success());
        check("0.00".equals(run("0","0","ENABLED","0.1").total()));
        check("770.00".equals(SyntheticCalculator.calculate(List.of(item("A","250","30"),item("B","250","30")),new Fee("FEE-DEMO","ENABLED","0.1")).total()));
        check("0.00".equals(run("0.00000001","30","ENABLED","0.1").total()));
        var valid=item("A","250","30");
        var lines=new java.util.ArrayList<>(valid.resources());
        var first=lines.get(0);
        lines.set(0,new Resource(first.id(),first.sourceId(),first.lineId(),first.sourceRef(),first.unit(),null,first.basePrice(),first.price()));
        var missing= SyntheticCalculator.calculate(List.of(new Item(valid.id(),valid.quotaId(),valid.sourceRef(),valid.unit(),valid.basis(),valid.quantity(),lines)),new Fee("FEE-DEMO","ENABLED","0.1"));
        check(!missing.success()&&missing.total()==null&&missing.issues().stream().anyMatch(i->"MISSING_OR_INVALID_CONSUMPTION".equals(i.code())&&first.id().equals(i.targetId())));
        System.out.println("PASS "+count+" synthetic calculation assertions (not AC-14)");
    }
}
