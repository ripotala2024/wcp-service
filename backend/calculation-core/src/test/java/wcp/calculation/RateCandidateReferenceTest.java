package wcp.calculation;

import java.util.ArrayList;
import java.util.List;
import wcp.calculation.RateCandidateReference.Cell;
import wcp.calculation.RateCandidateReference.Key;
import wcp.calculation.RateCandidateReference.Status;

/** Authored labels and numbers; no proprietary rates, no golden/business claims. */
public final class RateCandidateReferenceTest {
    private static int count;
    private static void check(boolean ok){if(!ok)throw new AssertionError("rate reference assertion "+count);count++;}
    private static void reject(Runnable r){try{r.run();throw new AssertionError("expected rejection "+count);}catch(IllegalArgumentException expected){count++;}}
    private static Key key(String category,String name,String distance,String region,String other){
        return new Key("TEST-STANDARD","p","FEE-DEMO",category,name,distance,region,other);
    }
    private static Cell cell(String id,Key k,String percent){return new Cell(id,k,percent);}
    public static void main(String[] args){
        var chosen=key("category-1","计","band-A","north","");
        var exact=cell("exact",chosen,"2.50");
        var generic=cell("generic",key("category-1","计","","north",""),"1.2");
        var wrongRegion=cell("wrong-region",key("category-1","计","band-A","south",""),"8");
        var wrongCategory=cell("wrong-category",key("category-2","计","band-A","north",""),"8");
        var wrongName=cell("wrong-name",key("category-1","不计","band-A","north",""),"0");
        var wrongCode=cell("wrong-code",new Key("TEST-STANDARD","p","OTHER","category-1","计","band-A","north",""),"9");
        var wrongProject=cell("wrong-project",new Key("TEST-STANDARD","p2","FEE-DEMO","category-1","计","band-A","north",""),"9");
        var wrongStandard=cell("wrong-standard",new Key("OTHER","p","FEE-DEMO","category-1","计","band-A","north",""),"9");
        var r=RateCandidateReference.match(chosen,List.of(wrongRegion,wrongCategory,wrongName,wrongCode,wrongProject,wrongStandard,exact));
        check(r.status()==Status.EXACT_REFERENCE);
        check(r.mode().equals(RateCandidateReference.MODE)&&!r.adoptionAllowed()&&!r.calculationAllowed()&&!r.issueAllowed());
        check(r.exact().size()==1&&r.potentialWildcard().isEmpty());
        check(r.exact().get(0).sourceId().equals("exact")&&r.exact().get(0).percentage().equals("2.50"));
        check(r.exact().get(0).ratio().equals("0.025"));
        var ambiguity=RateCandidateReference.match(chosen,List.of(generic,exact));
        check(ambiguity.status()==Status.EXACT_WITH_WILDCARD_POLICY_REQUIRED);
        check(ambiguity.exact().size()==1&&ambiguity.potentialWildcard().size()==1);
        check(RateCandidateReference.match(chosen,List.of(exact,generic)).equals(ambiguity));
        var fallback=RateCandidateReference.match(chosen,List.of(generic,wrongRegion));
        check(fallback.status()==Status.WILDCARD_POLICY_REQUIRED&&fallback.exact().isEmpty());
        var empty=RateCandidateReference.match(chosen,List.of(wrongRegion,wrongCategory,wrongName,wrongCode,wrongProject,wrongStandard));
        check(empty.status()==Status.NO_MATCH&&empty.exact().isEmpty()&&empty.potentialWildcard().isEmpty());
        check(RateCandidateReference.match(chosen,List.of()).status()==Status.NO_MATCH);
        var duplicate=cell("another-exact",chosen,"2.5");
        var multiple=RateCandidateReference.match(chosen,List.of(exact,duplicate,generic));
        check(multiple.status()==Status.AMBIGUOUS_EXACT&&multiple.exact().size()==2);
        check(multiple.exact().get(0).sourceId().equals("another-exact"));
        check(RateCandidateReference.match(chosen,List.of(generic,duplicate,exact)).equals(multiple));
        // Blank is literal blank, never a match against an arbitrary concrete label.
        var off=key("category-1","不计","","","");
        var zero=RateCandidateReference.match(off,List.of(cell("zero",off,"0"),wrongName));
        check(zero.status()==Status.EXACT_REFERENCE&&zero.exact().get(0).ratio().equals("0"));
        check(RateCandidateReference.match(key("category-1","计","","north",""),List.of(exact)).status()==Status.NO_MATCH);
        check(RateCandidateReference.match(key("category-1","计","99","north",""),List.of(exact)).status()==Status.NO_MATCH);
        var other=key("category-1","计","band-A","north","class-x");
        check(RateCandidateReference.match(other,List.of(exact)).status()==Status.WILDCARD_POLICY_REQUIRED);
        check(RateCandidateReference.match(chosen,List.of(cell("high",chosen,"150"))).exact().get(0).ratio().equals("1.5"));
        check(RateCandidateReference.match(chosen,List.of(cell("tiny",chosen,"0.00000001"))).exact().get(0).ratio().equals("0.0000000001"));
        reject(()->RateCandidateReference.match(null,List.of(exact)));
        reject(()->RateCandidateReference.match(chosen,null));
        reject(()->RateCandidateReference.match(chosen,List.of(exact,exact)));
        reject(()->RateCandidateReference.match(key("category-1","计",null,"north",""),List.of(exact)));
        reject(()->RateCandidateReference.match(key("category-1","计","band-A",null,""),List.of(exact)));
        reject(()->RateCandidateReference.match(key("category-1","","band-A","north",""),List.of(exact)));
        reject(()->RateCandidateReference.match(key("","计","band-A","north",""),List.of(exact)));
        reject(()->RateCandidateReference.match(key("category-1","计"," band-A","north",""),List.of(exact)));
        for(String value:new String[]{null,"","-1","1e2","1.000000001","12345678901234567","NaN"})
            reject(()->RateCandidateReference.match(chosen,List.of(cell("bad",chosen,value))));
        var over=new ArrayList<Cell>();for(int k=0;k<=RateCandidateReference.MAX_ROWS;k++)over.add(cell("source-"+k,chosen,"1"));
        reject(()->RateCandidateReference.match(chosen,over));
        check(RateCandidateReference.match(chosen,List.of(exact)).equals(RateCandidateReference.match(chosen,List.of(exact))));
        System.out.println("PASS "+count+" rate candidate reference assertions (no effective-rate adoption or industry match policy)");
    }
}
