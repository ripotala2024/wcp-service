/** Read-only projection of a server-frozen, current synthetic calculation.
 * Do not evaluate industry formulas, infer prices or use historical rows.
 * Every row must match the already authorized and saved section read model.
 */
export type DetailRunPin={runId:string;sectionId:string;configurationId:string;pricePlanVersionId:string;ratePlanVersionId:string;
  inputRevision:string;status:string;ruleVersion:string;engineVersion:string;direct:string|null;fee:string|null;total:string|null};
type DetailItemPin={id:string;quotaId:string;quantity:string|null;sourceRef:string;unit:string;basis:string};
type DetailResourcePin={id:string;itemId:string;unit:string;basePrice:string;adoptedPrice:string|null;resourceId:string;lineId:string;consumptionPerBasis:string;adjusted:boolean};
export type CurrentBookDetail={
  directByItem:Map<string,string>;
  resources:Map<string,{effectiveConsumption:string;actualQuantity:string;amount:string}>;
};
const runFields=['runId','sectionId','configurationId','pricePlanVersionId','ratePlanVersionId','inputRevision','status','ruleVersion','engineVersion','direct','fee','total'] as const;
function need(ok:unknown):asserts ok{if(!ok)throw new Error('CURRENT_CALCULATION_DETAIL_MISMATCH');}
function object(v:unknown):Record<string,unknown>{
  need(v!==null&&typeof v==='object'&&!Array.isArray(v));return v as Record<string,unknown>;
}
function decimal(v:unknown):v is string{
  return typeof v==='string'&&/^(?:0|[1-9][0-9]{0,127})(?:\.[0-9]{1,64})?$/.test(v);
}
// Equal decimal value without IEEE754 conversion; the returned display text
// is the exact frozen server value, not its normalized comparison key.
function key(v:string){return v.includes('.')?v.replace(/0+$/,'').replace(/\.$/,''):v;}
function equalDecimal(a:unknown,b:unknown){return decimal(a)&&decimal(b)&&key(a)===key(b);}
// Verify additive integrity of server-returned amounts without recomputing
// unit prices or using floating point. Decimal grammar bounds both integer
// digits and scale; membership bounds the number of terms.
function sumEquals(parts:string[],total:string):boolean{
  const scale=Math.max(0,...[...parts,total].map(v=>v.split('.')[1]?.length??0));
  function integral(v:string){const [whole,fraction='']=v.split('.');return BigInt(whole+fraction.padEnd(scale,'0'));}
  return parts.reduce((sum,v)=>sum+integral(v),0n)===integral(total);
}
export function readCurrentBookDetail(raw:unknown,expected:DetailRunPin,items:DetailItemPin[],resources:DetailResourcePin[]):CurrentBookDetail{
  const v=object(raw),run=object(v.run);
  need(expected.status==='SUCCESS'&&expected.configurationId==='SYNTH-COASTAL-BUDGET-01'&&decimal(expected.direct)&&decimal(expected.fee)&&decimal(expected.total));
  need(runFields.every(k=>typeof expected[k]==='string'&&expected[k]!==''&&run[k]===expected[k]));
  need(Array.isArray(v.issues)&&v.issues.length===0);
  need(Array.isArray(v.items)&&v.items.length===items.length&&items.length>0&&items.length<=100);
  need(Array.isArray(v.resources)&&v.resources.length===resources.length&&resources.length<=300);
  const itemPins=new Map(items.map(i=>[i.id,i])),resourcePins=new Map(resources.map(i=>[i.id,i]));
  need(itemPins.size===items.length&&resourcePins.size===resources.length);
  const directByItem=new Map<string,string>(),amounts:CurrentBookDetail['resources']=new Map(),byItem=new Map<string,string[]>();
  for(const rawItem of v.items){
    const row=object(rawItem);need(typeof row.itemId==='string');
    const item=itemPins.get(row.itemId);
    need(item&&!directByItem.has(row.itemId)&&row.quotaId===item.quotaId&&item.sourceRef!==''&&row.sourceRef===item.sourceRef&&
      item.unit!==''&&row.unit===item.unit&&equalDecimal(row.basis,item.basis)&&equalDecimal(row.quantity,item.quantity)&&decimal(row.direct));
    directByItem.set(row.itemId,row.direct);byItem.set(row.itemId,[]);
  }
  for(const rawResource of v.resources){
    const row=object(rawResource);need(typeof row.instanceId==='string');
    const resource=resourcePins.get(row.instanceId);
    need(resource&&!amounts.has(row.instanceId)&&itemPins.has(resource.itemId)&&row.itemId===resource.itemId&&row.unit===resource.unit&&
      row.sourceId===resource.resourceId&&row.lineId===resource.lineId&&equalDecimal(row.basePrice,resource.basePrice)&&equalDecimal(row.adoptedPrice,resource.adoptedPrice)&&
      decimal(row.consumptionPerBasis)&&(resource.adjusted||equalDecimal(row.consumptionPerBasis,resource.consumptionPerBasis))&&decimal(row.amountQuantity)&&decimal(row.amount));
    amounts.set(row.instanceId,{effectiveConsumption:row.consumptionPerBasis,actualQuantity:row.amountQuantity,amount:row.amount});
    byItem.get(resource.itemId)!.push(row.amount);
  }
  need([...directByItem].every(([id,amount])=>sumEquals(byItem.get(id)!,amount))&&sumEquals([...directByItem.values()],expected.direct));
  return {directByItem,resources:amounts};
}

type AdjustmentPin={itemId:string;adoptedRevision:string;ruleVersion:string;factors:{quotaFactor:string;laborFactor:string;materialFactor:string;machineFactor:string}};
const factorNames=['quotaFactor','laborFactor','materialFactor','machineFactor'] as const;

/** Validate the paper preview against the same authorized inputs as the book.
 * Frozen adjustment rows are checked for complete membership and identity.
 * Their effective consumptions must agree with the frozen resource rows.
 * This is readback integrity, not independent calculation of industry rules. */
export function checkCurrentSectionReport(raw:unknown,expected:DetailRunPin,items:DetailItemPin[],resources:DetailResourcePin[],adjustments:AdjustmentPin[]):void{
  const detail=readCurrentBookDetail(raw,expected,items,resources);
  const report=object(raw);
  need(Array.isArray(report.adjustments)&&report.adjustments.length===adjustments.length&&adjustments.length<=items.length);
  const pins=new Map(adjustments.map(a=>[a.itemId,a]));
  need(pins.size===adjustments.length&&adjustments.every(a=>items.some(i=>i.id===a.itemId)));
  const seen=new Set<string>();
  for(const rawAdjustment of report.adjustments){
    const row=object(rawAdjustment);
    need(typeof row.itemId==='string'&&!seen.has(row.itemId));
    const pin=pins.get(row.itemId);
    need(pin&&row.adoptedRevision===pin.adoptedRevision&&row.ruleVersion===pin.ruleVersion);
    const factors=object(row.factors);
    need(Object.keys(factors).length===factorNames.length&&factorNames.every(k=>equalDecimal(factors[k],pin.factors[k])));
    const source=resources.filter(r=>r.itemId===row.itemId);
    need(Array.isArray(row.resources)&&row.resources.length===source.length);
    const resourcePins=new Map(source.map(r=>[r.id,r])),matched=new Set<string>();
    for(const rawResource of row.resources){
      const line=object(rawResource);
      need(typeof line.instanceId==='string'&&!matched.has(line.instanceId));
      const resource=resourcePins.get(line.instanceId),frozen=detail.resources.get(line.instanceId);
      need(resource&&resource.adjusted&&frozen&&equalDecimal(line.originalConsumption,resource.consumptionPerBasis)&&
        decimal(line.multiplier)&&equalDecimal(line.effectiveConsumption,frozen.effectiveConsumption));
      matched.add(line.instanceId);
    }
    seen.add(row.itemId);
  }
  need(resources.every(r=>r.adjusted===pins.has(r.itemId)));
}
