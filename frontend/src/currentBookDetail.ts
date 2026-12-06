/** Read-only projection of a server-frozen, current synthetic calculation.
 * Do not evaluate industry formulas, infer prices or use historical rows.
 * Every row must match the already authorized and saved section read model.
 */
export type DetailRunPin={runId:string;sectionId:string;configurationId:string;pricePlanVersionId:string;ratePlanVersionId:string;
  inputRevision:string;status:string;ruleVersion:string;engineVersion:string;direct:string|null;fee:string|null;total:string|null};
type DetailItemPin={id:string;quotaId:string;quantity:string|null};
type DetailResourcePin={id:string;itemId:string;unit:string;basePrice:string;adoptedPrice:string|null};
export type CurrentBookDetail={
  directByItem:Map<string,string>;
  resources:Map<string,{actualQuantity:string;amount:string}>;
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
export function readCurrentBookDetail(raw:unknown,expected:DetailRunPin,items:DetailItemPin[],resources:DetailResourcePin[]):CurrentBookDetail{
  const v=object(raw),run=object(v.run);
  need(expected.status==='SUCCESS'&&decimal(expected.direct)&&decimal(expected.fee)&&decimal(expected.total));
  need(runFields.every(k=>run[k]===expected[k]));
  need(Array.isArray(v.items)&&v.items.length===items.length&&items.length<=100);
  need(Array.isArray(v.resources)&&v.resources.length===resources.length&&resources.length<=10000);
  const itemPins=new Map(items.map(i=>[i.id,i])),resourcePins=new Map(resources.map(i=>[i.id,i]));
  need(itemPins.size===items.length&&resourcePins.size===resources.length);
  const directByItem=new Map<string,string>(),amounts:CurrentBookDetail['resources']=new Map();
  for(const rawItem of v.items){
    const row=object(rawItem);need(typeof row.itemId==='string');
    const item=itemPins.get(row.itemId);
    need(item&&!directByItem.has(row.itemId)&&row.quotaId===item.quotaId&&equalDecimal(row.quantity,item.quantity)&&decimal(row.direct));
    directByItem.set(row.itemId,row.direct);
  }
  for(const rawResource of v.resources){
    const row=object(rawResource);need(typeof row.instanceId==='string');
    const resource=resourcePins.get(row.instanceId);
    need(resource&&!amounts.has(row.instanceId)&&itemPins.has(resource.itemId)&&row.itemId===resource.itemId&&row.unit===resource.unit&&
      equalDecimal(row.basePrice,resource.basePrice)&&equalDecimal(row.adoptedPrice,resource.adoptedPrice)&&decimal(row.amountQuantity)&&decimal(row.amount));
    amounts.set(row.instanceId,{actualQuantity:row.amountQuantity,amount:row.amount});
  }
  return {directByItem,resources:amounts};
}
