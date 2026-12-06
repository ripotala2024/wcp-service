package org.jeecg.wcp.foundation.project.domain;

import java.math.BigDecimal;
import java.util.*;

/** Strict decimal strings and deterministic batch normalization. */
public record InputChange(String type,String target,String unit,String value,XsFactors xs) {
    public static final String XS_RULE="SYNTH-XS-REFERENCE-1";
    public record XsFactors(String quotaFactor,String laborFactor,String materialFactor,String machineFactor) {
        public String canonical(){return quotaFactor+"|"+laborFactor+"|"+materialFactor+"|"+machineFactor;}
    }
    public InputChange(String type,String target,String unit,String value){this(type,target,unit,value,null);}
    public static XsFactors factors(Object quota,Object labor,Object material,Object machine){
        return new XsFactors(requiredDecimal(quota),requiredDecimal(labor),requiredDecimal(material),requiredDecimal(machine));
    }
    private static String requiredDecimal(Object raw){
        String v=decimal(raw,false);if(v==null)throw new IllegalArgumentException("factor");return v;
    }
    public static List<InputChange> parse(Object raw) {
        if(!(raw instanceof List<?> list)||list.isEmpty()||list.size()>100) throw new IllegalArgumentException("changes");
        List<InputChange> result=new ArrayList<>();
        Set<String> seen=new HashSet<>();
        for(Object entry:list) {
            if(!(entry instanceof Map<?,?> m)||!(m.get("type") instanceof String type)) throw new IllegalArgumentException("change");
            InputChange c=switch(type) {
                case "SET_QUANTITY" -> {
                    fields(m,"type","itemId","unit","value");
                    if(!(m.get("unit") instanceof String unit)||!unit.matches("[A-Za-z0-9]{1,24}")) throw new IllegalArgumentException("unit");
                    yield new InputChange(type,uuid(m.get("itemId")),unit,decimal(m.get("value"),false));
                }
                case "SET_PRICE" -> {
                    fields(m,"type","resourceInstanceId","value");
                    yield new InputChange(type,uuid(m.get("resourceInstanceId")),"",decimal(m.get("value"),false));
                }
                case "SET_RATE" -> {
                    fields(m,"type","feeCode","state","value");
                    if(!"FEE-DEMO".equals(m.get("feeCode"))||!(m.get("state") instanceof String state)) throw new IllegalArgumentException("fee");
                    if("ENABLED".equals(state)) {
                        String value=decimal(m.get("value"),true);
                        if(value==null) throw new IllegalArgumentException("rate");
                        yield new InputChange(type,"FEE-DEMO",state,value);
                    }
                    if(!Set.of("DISABLED","MISSING").contains(state)||m.get("value")!=null) throw new IllegalArgumentException("rate state");
                    yield new InputChange(type,"FEE-DEMO",state,null);
                }
                case "SET_XS" -> {
                    fields(m,"type","itemId","state","quotaFactor","laborFactor","materialFactor","machineFactor");
                    if("ENABLED".equals(m.get("state")))
                        yield new InputChange(type,uuid(m.get("itemId")),"ENABLED",null,
                            factors(m.get("quotaFactor"),m.get("laborFactor"),m.get("materialFactor"),m.get("machineFactor")));
                    if(!"DISABLED".equals(m.get("state"))||m.get("quotaFactor")!=null||m.get("laborFactor")!=null||
                        m.get("materialFactor")!=null||m.get("machineFactor")!=null)throw new IllegalArgumentException("xs state");
                    yield new InputChange(type,uuid(m.get("itemId")),"DISABLED",null);
                }
                default -> throw new IllegalArgumentException("unsupported change");
            };
            if(!seen.add(c.type()+":"+c.target())) throw new IllegalArgumentException("duplicate change");
            result.add(c);
        }
        result.sort(Comparator.comparing(InputChange::type).thenComparing(InputChange::target));
        return List.copyOf(result);
    }
    private static void fields(Map<?,?> m,String... names) {
        if(!m.keySet().equals(Set.of(names))) throw new IllegalArgumentException("fields");
    }
    public static String uuid(Object raw) {
        if(!(raw instanceof String s)||!UUID.fromString(s).toString().equals(s)) throw new IllegalArgumentException("id");
        return s;
    }
    private static String decimal(Object raw,boolean fraction) {
        if(raw==null) return null;
        if(!(raw instanceof String s)||!s.matches("(0|[1-9][0-9]{0,15})(\\.[0-9]{1,8})?")) throw new IllegalArgumentException("decimal");
        BigDecimal d=new BigDecimal(s);
        if(fraction&&d.compareTo(BigDecimal.ONE)>0) throw new IllegalArgumentException("fraction");
        return d.stripTrailingZeros().toPlainString();
    }
}
