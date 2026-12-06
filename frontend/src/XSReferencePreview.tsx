import {useEffect,useRef,useState} from 'react';
import type {XsFactors as Factors} from './localDraft';
type Row={instanceId:string;kind:string;resourceName:string;unit:string;originalConsumption:string;multiplier:string;previewConsumption:string;adoptedPrice:string|null};
type Result={mode:string;issueAllowed:boolean;sectionId:string;itemId:string;inputRevision:string;configurationId:string;pricePlanVersionId:string;ratePlanVersionId:string;ruleVersion:string;factors:Factors;resources:Row[]};
type Envelope={data?:Result;error?:{code?:string}};
const initial=():Factors=>({quotaFactor:'1',laborFactor:'1',materialFactor:'1',machineFactor:'1'});
const fields=[['quotaFactor','定额总系数'],['laborFactor','人工系数'],['materialFactor','材料系数'],['machineFactor','船机系数']] as const;
const decimal=/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/;
function normalized(s:string){const [a,b]=s.split('.');const fraction=b?.replace(/0+$/,'');return fraction?a+'.'+fraction:a;}
export function XSReferencePreview({sectionId,itemId,revision,priceVersion,rateVersion,resourceIds,headers,disabled,initialFactors,canAdopt,onAdopt}:{
  sectionId:string;itemId:string;revision:string;priceVersion:string;rateVersion:string;resourceIds:string[];headers:Record<string,string>;disabled:boolean;
  initialFactors?:Factors;canAdopt:boolean;onAdopt:(f:Factors)=>void
}){
  const [factors,setFactors]=useState<Factors>(()=>initialFactors??initial());
  const [result,setResult]=useState<Result|null>(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const running=useRef<AbortController|null>(null);
  useEffect(()=>()=>{running.current?.abort();running.current=null;},[]);
  const valid=fields.every(([key])=>decimal.test(factors[key]));
  async function preview(){
    if(disabled||!valid||running.current)return;
    const controller=new AbortController();running.current=controller;setBusy(true);setResult(null);setMessage('');
    try{
      const response=await fetch('/api/v1/sections/'+sectionId+'/items/'+itemId+'/xs-preview',{method:'POST',headers,cache:'no-store',
        signal:controller.signal,body:JSON.stringify({expectedRevision:revision,...factors})});
      const body=await response.json() as Envelope;
      if(!response.ok||!body.data)throw new Error(body.error?.code??'HTTP_'+response.status);
      const v=body.data;
      if(v.mode!=='SYNTHETIC_XS_PREVIEW_ONLY'||v.issueAllowed||v.configurationId!=='SYNTH-COASTAL-BUDGET-01'||
        v.ruleVersion!=='SYNTH-XS-REFERENCE-1'||v.sectionId!==sectionId||v.itemId!==itemId||v.inputRevision!==revision||
        v.pricePlanVersionId!==priceVersion||v.ratePlanVersionId!==rateVersion||
        fields.some(([key])=>v.factors[key]!==normalized(factors[key]))||
        v.resources.length!==resourceIds.length||new Set(v.resources.map(r=>r.instanceId)).size!==resourceIds.length||
        v.resources.some(r=>!resourceIds.includes(r.instanceId)))throw new Error('XS_SCOPE_MISMATCH');
      if(!controller.signal.aborted)setResult(v);
    }catch(e){if(!controller.signal.aborted)setMessage('试算失败：'+(e instanceof Error?e.message:'UNKNOWN')+'。请重新读取工程。');}
    finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  return <section aria-label="合成换算试算" data-testid="xs-reference-preview">
    <p className="warning">仅合成研发试算；可明确采用为草稿，保存后才参与合成核价。实际行业换算和特殊资源规则未启用。</p>
    <form onSubmit={e=>{e.preventDefault();void preview();}}>
      {fields.map(([key,label])=><label key={key}>{label} <input value={factors[key]} inputMode="decimal" disabled={disabled||busy} aria-invalid={!decimal.test(factors[key])}
        onChange={e=>{setFactors(old=>({...old,[key]:e.target.value}));setResult(null);setMessage('');}}/></label>)}
      <div><button disabled={disabled||busy||!valid}>试算换算耗量</button> <button type="button" disabled={busy} onClick={()=>{setFactors(initial());setResult(null);setMessage('');}}>重置试算</button></div>
    </form>
    {message&&<p role="alert">{message}</p>}
    {result&&<div data-testid="xs-reference-result"><p>读取修订 {result.inputRevision} · {result.ruleVersion}</p><div className="grid-scroll"><table className="cost-grid"><thead><tr><th>资源</th><th>原耗量</th><th>系数</th><th>试算耗量</th><th>采用价（不变）</th></tr></thead>
      <tbody>{result.resources.map(row=><tr key={row.instanceId} data-testid={'xs-row-'+row.kind}><td>{row.resourceName} · {row.unit}</td><td>{row.originalConsumption}</td><td>{row.multiplier}</td><td data-testid={'xs-value-'+row.kind}>{row.previewConsumption}</td><td>{row.adoptedPrice??'—'}</td></tr>)}</tbody></table></div>
      <button type="button" disabled={!canAdopt||disabled||busy} onClick={()=>onAdopt(result.factors)}>采用合成换算为草稿</button></div>}
  </section>;
}
