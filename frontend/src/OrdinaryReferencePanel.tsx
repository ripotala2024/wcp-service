import {useEffect,useRef,useState} from 'react';
import {OrdinaryRateReferenceForm,type SourceScenario,type RateEvidence,type CatalogIdentity} from './OrdinaryRateReferenceForm';
type Kind='REFERENCE_ONLY'|'SYNTHETIC_TEST';
type Flags={mode:string;adoptionAllowed:boolean;calculationAllowed:boolean;issueAllowed:boolean};
type Source={file:string;sourceId:string};
type Resource={resourceLibrary:string;resourceCode:string;name:string;unit:string;typeCode:string;typeName:string;consumptionPerBasis:string|null;basePrice:string|null;reason:string|null;reportedSubtotal:string|null;
  resourceSource:Source;consumptionSource:Source;typeSource:Source};
type Quota={id:string;name:string;chapter:string;library:string;unit:string;basis:string;reportedBasePrice:string;configurationId:string;evidenceKind:Kind;
  adoptionAllowed:boolean;calculationAllowed:boolean;sourceRepository:string;sourceRevision:string;payloadSha256:string;sourceRef:Source;resources:Resource[];excludedRows:Resource[]};
type View=Flags&{viewSha256:string;quota:Quota};
type Direct=Flags&{unit:string;basis:string;quantity:string;factor:string;standardBaseExact:string;reportedBaseSubtotal:string;standardBaseDifference:string;
  standardBaseReferenceDisplay:string;effectiveBaseExact:string;effectiveMarketExact:string;
  lines:{sourceId:string;kind:string;consumptionPerBasis:string;basePrice:string;marketPrice:string;amountQuantity:string;baseAmount:string;marketAmount:string}[]};
type Step={feeCode:string;operation:string;dependencies:string[];base:string|null;rateState:string|null;percentage:string|null;ratio:string|null;unrounded:string;amount:string;amountScale:number;rounding:string};
type Fee=Flags&{rule:string;effectiveBase:string;effectiveMarket:string;otherDirect:string;management:string;profit:string;socialInsurance:string;regulatory:string;preTax:string;vat:string;total:string;steps:Step[]};
type Preview=Flags&{source:View;direct:Direct;fee:Fee|null};
const endpoint='/api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference/';
const archiveEndpoint='/api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference-runs';
type RateOrigin='EXPLICIT_SCENARIO_PERCENTAGE_ONLY'|'FIXED_SOURCE_SELECTION_ONLY';
const MANUAL_ORIGIN:RateOrigin='EXPLICIT_SCENARIO_PERCENTAGE_ONLY',SOURCE_ORIGIN:RateOrigin='FIXED_SOURCE_SELECTION_ONLY';
const rateOriginLabel=(origin:RateOrigin)=>origin===SOURCE_ORIGIN?'固定来源费率':'手填参考费率';
type RunSummary={id:string;evidenceKind:Kind;executorRevision:string;createdAt:string;planSha256:string;scenarioSha256:string;receiptSha256:string;rateOrigin:RateOrigin};
type TraceFee={id:string;feeCode:string;amount:string;unrounded:string;basis:string|null;ratio:string|null;rateDisposition:string|null;
  scale:number|null;rounding:string;dependencies:{id:string;role:string;decimal:string;evidenceRef:string;evidenceSha256:string}[];
  expressionSteps:{operation:string;executor:string;operands:string[];result:string}[]};
type RunTrace={planSha256:string;inputSha256:string;adoptionAllowed:boolean;calculationAllowed:boolean;issueAllowed:boolean;fees:TraceFee[]};
type SourceEvidence={sourcePayloadSha256:string;catalogIdentity:CatalogIdentity;catalogSha256:string;policyVersion:string;rateProofSha256:string;rates:RateEvidence[]};
export type ArchiveDetail=Flags&{run:RunSummary;inputSha256:string;planArtifactSha256:string;inputArtifactSha256:string;
  rateOrigin:RateOrigin;preview:Preview;trace:RunTrace;replayed:boolean;sourceEvidence:SourceEvidence|null};
type ArchiveHistory=Flags&{runs:RunSummary[]};
type ArchiveCommand={kind:Kind;commandId:string;scenario:object;preview:Preview};
const digest=(s:string)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const runId=(s:string)=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
function validSummary(s:RunSummary){
  return !!s&&runId(s.id)&&(s.evidenceKind==='REFERENCE_ONLY'||s.evidenceKind==='SYNTHETIC_TEST')&&
    (s.rateOrigin===MANUAL_ORIGIN||s.rateOrigin===SOURCE_ORIGIN)&&
    /^[0-9a-f]{40}$/.test(s.executorRevision)&&digest(s.planSha256)&&digest(s.scenarioSha256)&&digest(s.receiptSha256)&&
    typeof s.createdAt==='string'&&Number.isFinite(Date.parse(s.createdAt));
}
function validArchive(v:ArchiveDetail,id?:string,replayed=false){
  if(!v||!flags(v,'ORDINARY_REFERENCE_ARCHIVE_ONLY')||!validSummary(v.run)||(id!==undefined&&v.run.id!==id)||
    v.replayed!==replayed||v.rateOrigin!==v.run.rateOrigin||!digest(v.inputSha256)||
    !digest(v.planArtifactSha256)||!digest(v.inputArtifactSha256)||!v.preview||!v.trace)return false;
  const p=v.preview,t=v.trace;
  const common=flags(p,'ORDINARY_QUOTA_FEE_REFERENCE_ONLY')&&validView(p.source,v.run.evidenceKind)&&
    flags(p.direct,'DUAL_PRICE_REFERENCE_ONLY')&&!!p.fee&&flags(p.fee,'ORDINARY_FEE_REFERENCE_ONLY')&&
    p.fee.effectiveBase===p.direct.effectiveBaseExact&&p.fee.effectiveMarket===p.direct.effectiveMarketExact&&
    t.adoptionAllowed===false&&t.calculationAllowed===false&&t.issueAllowed===false&&
    t.planSha256===v.run.planSha256&&t.inputSha256===v.inputSha256&&Array.isArray(t.fees)&&t.fees.length===16&&
    p.fee.steps.length===16&&new Set(t.fees.map(f=>f.feeCode)).size===16&&
    p.fee.steps.every(s=>t.fees.some(f=>f.feeCode===s.feeCode&&f.amount===s.amount&&f.rateDisposition===s.rateState))&&
    t.fees.some(f=>f.feeCode==='REFERENCE_BUILD_FEE'&&f.amount===p.fee!.total);
  if(!common||!p.fee)return false;
  if(v.rateOrigin===MANUAL_ORIGIN)return v.sourceEvidence===null;
  const e=v.sourceEvidence,c=e?.catalogIdentity;
  if(v.rateOrigin!==SOURCE_ORIGIN||!e||!c||!digest(e.sourcePayloadSha256)||!digest(e.catalogSha256)||!digest(e.rateProofSha256)||
    e.policyVersion!=='REFERENCE-EXPLICIT-V1'||c.sourcePayloadSha256!==e.sourcePayloadSha256||c.standardId!=='CN-19Water-Coastal-FL'||
    !/^[0-9a-f]{40}$/.test(c.revision)||
    (v.run.evidenceKind==='REFERENCE_ONLY'?c.repository!=='ripotala2024/wcp-docs'||c.revision!=='d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc'||
      c.componentVersion!=='V011:d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc':c.repository!=='synthetic-test'||c.componentVersion!=='V011:rate-fixture-v1')||
    !Array.isArray(e.rates)||new Set(e.rates.map(r=>r.slotId)).size!==e.rates.length)return false;
  const applied=p.fee.steps.filter(s=>s.rateState==='APPLIED');
  return e.rates.length===applied.length&&e.rates.every(r=>{
    const step=applied.find(s=>s.feeCode===r.requested.feeCode),fee=t.fees.find(f=>f.feeCode===r.requested.feeCode);
    return !!step&&r.slotId==='rate_'+step.feeCode&&step.percentage===r.selected.percentage&&r.requested.feeCode===r.selected.key.feeCode&&
      r.requested.standardId===c.standardId&&r.selected.key.standardId===c.standardId&&r.selected.sourceId.length>0&&
      (r.choice==='UNIQUE_EXACT'||r.choice==='REVIEWED_CANDIDATE')&&r.status!=='NO_MATCH'&&
      /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(r.reviewRef)&&digest(r.candidateSha256)&&digest(r.evidenceSha256)&&
      !!fee&&fee.dependencies.some(d=>d.id===r.slotId&&d.role==='RATE_RATIO'&&d.decimal===r.selected.ratio&&d.evidenceSha256===r.evidenceSha256);
  });
}
const labels={Aqwm:'安全文明施工费',Lssg:'临时设施费',Dyjye:'冬雨夜间施工费',Cldy:'材料倒运费',Sgfz:'施工辅助费',Sgjtc:'施工进退场费',Whgctc:'外海工程拖船费',
  Qygl:'企业管理费',Lr:'利润',ShbxZfgjj:'社会保险及住房公积金',Sj:'增值税'} as const;
type Code=keyof typeof labels;
const codes=Object.keys(labels) as Code[];
type Rate={state:''|'APPLIED'|'NOT_COUNTED';percentage:string};
const emptyRates=()=>Object.fromEntries(codes.map(code=>[code,{state:'',percentage:''}])) as Record<Code,Rate>;
const decimal=/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/;
const zero=/^0(?:\.0{1,8})?$/;
const one=/^1(?:\.0{1,8})?$/;
const canon=(s:string)=>s.includes('.')?s.replace(/0+$/,'').replace(/\.$/,''):s;
const flags=(v:Flags,mode:string)=>v.mode===mode&&v.adoptionAllowed===false&&v.calculationAllowed===false&&v.issueAllowed===false;
function validView(v:View,kind:Kind){
  const q=v.quota;
  return flags(v,'ORDINARY_QUOTA_FEE_REFERENCE_ONLY')&&/^[0-9a-f]{64}$/.test(v.viewSha256)&&
    q.configurationId==='REF-COASTAL-BUDGET-01'&&q.evidenceKind===kind&&q.adoptionAllowed===false&&q.calculationAllowed===false&&
    /^[0-9a-f]{64}$/.test(q.payloadSha256)&&q.unit==='m²'&&q.basis==='100'&&decimal.test(q.reportedBasePrice)&&
    (kind==='REFERENCE_ONLY'?q.id==='10248'&&q.sourceRepository==='ripotala2024/wcp-docs'&&q.sourceRevision==='d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc':
      q.id==='TEST-REF-001'&&q.sourceRepository==='synthetic-test'&&q.sourceRevision==='fixture-v1')&&
    Array.isArray(q.resources)&&q.resources.length===2&&new Set(q.resources.map(r=>r.consumptionSource.sourceId)).size===2&&
    q.resources.every(r=>r.consumptionPerBasis!==null&&decimal.test(r.consumptionPerBasis)&&r.basePrice!==null&&decimal.test(r.basePrice))&&
    q.excludedRows.length===1&&q.excludedRows[0].reason==='BASE_PRICE_PSEUDO_ROW';
}
export function OrdinaryReferencePanel({headers,onClose}:{headers:Record<string,string>;onClose:()=>void}){
  const [kind,setKind]=useState<Kind>('REFERENCE_ONLY');
  const [source,setSource]=useState<View|null>(null);
  const [quantity,setQuantity]=useState('');
  const [prices,setPrices]=useState<Record<string,string>>({});
  const [rates,setRates]=useState(emptyRates);
  const [rateMode,setRateMode]=useState<'MANUAL'|'SOURCE'>('MANUAL');
  const [amountScale,setAmountScale]=useState('');
  const [coefficient,setCoefficient]=useState('');
  const [otherReg,setOtherReg]=useState('');
  const [special,setSpecial]=useState('');
  const [equipment,setEquipment]=useState('');
  const [result,setResult]=useState<Preview|null>(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [archiveCommand,setArchiveCommand]=useState<ArchiveCommand|null>(null);
  const [archiveNotice,setArchiveNotice]=useState('');
  const [history,setHistory]=useState<RunSummary[]|null>(null);
  const [historical,setHistorical]=useState<ArchiveDetail|null>(null);
  const running=useRef<AbortController|null>(null);
  useEffect(()=>()=>{running.current?.abort();running.current=null;},[]);
  function invalidate(){setResult(null);setArchiveCommand(null);setArchiveNotice('');setMessage('');}
  function reset(){
    setQuantity('');setPrices({});setRates(emptyRates());setAmountScale('');setCoefficient('');setOtherReg('');setSpecial('');setEquipment('');invalidate();
  }
  async function request<T>(path:string,accept:(v:T)=>void,body?:object,root=endpoint,method?:'GET'|'POST'){
    if(running.current)return;
    const controller=new AbortController();running.current=controller;setBusy(true);setMessage('');
    try{
      const response=await fetch(root+path,{headers,method:method??(body?'POST':'GET'),body:body?JSON.stringify(body):undefined,cache:'no-store',signal:controller.signal});
      const envelope=await response.json() as {data?:T;error?:{code?:string}};
      if(!response.ok||!envelope.data)throw new Error(envelope.error?.code??'HTTP_'+response.status);
      if(!controller.signal.aborted)accept(envelope.data);
    }catch(e){if(!controller.signal.aborted)setMessage('参考试算未完成：'+(e instanceof Error?e.message:'UNKNOWN')+'。不自动补值或回退来源。');}
    finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  function load(){
    setSource(null);reset();
    void request<View>(kind,v=>{if(!validView(v,kind))throw new Error('INVALID_QUOTA_SOURCE');setSource(v);});
  }
  const validDirect=!!source&&decimal.test(quantity)&&source.quota.resources.every(r=>decimal.test(prices[r.consumptionSource.sourceId]??''));
  const validFeeFields=validDirect&&/^[0-8]$/.test(amountScale)&&one.test(coefficient)&&decimal.test(otherReg)&&zero.test(special)&&zero.test(equipment)&&
    codes.every(code=>rates[code].state==='NOT_COUNTED'||rates[code].state==='APPLIED');
  const validFee=rateMode==='MANUAL'&&validFeeFields&&codes.every(code=>rates[code].state==='NOT_COUNTED'||decimal.test(rates[code].percentage));
  const sourceScenario:SourceScenario|null=source&&validFeeFields&&rateMode==='SOURCE'?{
    expectedPayloadSha256:source.quota.payloadSha256,expectedViewSha256:source.viewSha256,quantity,
    marketPrices:source.quota.resources.map(r=>({sourceId:r.consumptionSource.sourceId,price:prices[r.consumptionSource.sourceId]})),
    amountScale:Number(amountScale),rateCoefficient:coefficient,otherRegulatoryAmount:otherReg,specialTaxAmount:special,equipmentAmount:equipment,
    rates:codes.map(feeCode=>({feeCode,state:rates[feeCode].state as 'APPLIED'|'NOT_COUNTED'}))
  }:null;
  function calculate(withFee:boolean){
    if(!source||!validDirect||(withFee&&!validFee)||running.current)return;
    const q=source.quota,marketPrices=q.resources.map(r=>({sourceId:r.consumptionSource.sourceId,price:prices[r.consumptionSource.sourceId]}));
    const direct={expectedPayloadSha256:q.payloadSha256,expectedViewSha256:source.viewSha256,quantity,marketPrices};
    const feeRates=codes.map(feeCode=>({feeCode,state:rates[feeCode].state,percentage:rates[feeCode].state==='APPLIED'?rates[feeCode].percentage:null}));
    const body=withFee?{...direct,amountScale:Number(amountScale),rateCoefficient:coefficient,rates:feeRates,
      otherRegulatoryAmount:otherReg,specialTaxAmount:special,equipmentAmount:equipment}:direct;
    invalidate();
    void request<Preview>(kind+(withFee?'/fee-preview':'/direct-preview'),v=>{
      if(!flags(v,'ORDINARY_QUOTA_FEE_REFERENCE_ONLY')||!validView(v.source,kind)||
        v.source.viewSha256!==source.viewSha256||v.source.quota.payloadSha256!==q.payloadSha256||
        !flags(v.direct,'DUAL_PRICE_REFERENCE_ONLY')||v.direct.quantity!==canon(quantity)||v.direct.unit!==q.unit||v.direct.basis!==q.basis||
        v.direct.lines.length!==marketPrices.length||v.direct.lines.some((row,i)=>row.sourceId!==marketPrices[i].sourceId||row.marketPrice!==canon(marketPrices[i].price))||
        (!!v.fee)!==withFee)throw new Error('REFERENCE_RESULT_SCOPE_MISMATCH');
      if(v.fee&&(!flags(v.fee,'ORDINARY_FEE_REFERENCE_ONLY')||v.fee.rule!=='REF-ORDINARY-FEE-STEPS-1'||
        v.fee.effectiveBase!==v.direct.effectiveBaseExact||v.fee.effectiveMarket!==v.direct.effectiveMarketExact||v.fee.steps.length!==16||
        v.fee.steps.some(step=>step.amountScale!==Number(amountScale)||step.rounding!=='HALF_UP_REFERENCE')||
        feeRates.some(rate=>!v.fee!.steps.some(step=>step.feeCode===rate.feeCode&&step.rateState===rate.state&&step.percentage===rate.percentage))))
        throw new Error('REFERENCE_FEE_SCOPE_MISMATCH');
      setResult(v);
      if(withFee)setArchiveCommand({kind,commandId:crypto.randomUUID(),scenario:body,preview:v});
    },body);
  }
  function archive(){
    const command=archiveCommand;
    if(!command||busy||!result?.fee||running.current)return;
    setArchiveNotice('');
    void request<ArchiveDetail>('/create/'+command.kind,v=>{
      if(!validArchive(v)||v.rateOrigin!==MANUAL_ORIGIN||v.run.evidenceKind!==command.kind||JSON.stringify(v.preview)!==JSON.stringify(command.preview))
        throw new Error('REFERENCE_ARCHIVE_SCOPE_MISMATCH');
      setHistorical(v);setHistory(null);setArchiveNotice('已留存本次个人参考记录；不会写入工程。');
    },{commandId:command.commandId,scenario:command.scenario},archiveEndpoint);
  }
  function acceptSourceArchive(v:ArchiveDetail){
    if(!validArchive(v)||v.rateOrigin!==SOURCE_ORIGIN)throw new Error('REFERENCE_SOURCE_ARCHIVE_SCOPE_MISMATCH');
    setHistorical(v);setHistory(null);setArchiveNotice('');
  }
  function readHistory(){
    setHistory(null);setArchiveNotice('');
    void request<ArchiveHistory>('',v=>{
      if(!flags(v,'ORDINARY_REFERENCE_ARCHIVE_ONLY')||!Array.isArray(v.runs)||v.runs.length>50||
        !v.runs.every(validSummary)||new Set(v.runs.map(r=>r.id)).size!==v.runs.length)throw new Error('REFERENCE_HISTORY_SCOPE_MISMATCH');
      setHistory(v.runs);
    },undefined,archiveEndpoint);
  }
  function readRun(id:string,replay=false){
    if(!runId(id)||busy||running.current)return;
    setHistorical(null);setArchiveNotice('');
    void request<ArchiveDetail>('/'+id+(replay?'/replay':''),v=>{
      if(!validArchive(v,id,replay))throw new Error('REFERENCE_HISTORY_SCOPE_MISMATCH');
      setHistorical(v);
    },undefined,archiveEndpoint,replay?'POST':'GET');
  }
  async function downloadReferenceReport(){
    const selected=historical;
    if(!selected||busy||running.current)return;
    const controller=new AbortController();running.current=controller;setBusy(true);setMessage('');
    try{
      const id=selected.run.id,filename='wcp-reference-only-'+id+'.xlsx';
      const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const response=await fetch(archiveEndpoint+'/'+id+'/reference-report.xlsx',
        {headers,cache:'no-store',signal:controller.signal});
      const expected=response.headers.get('x-wcp-reference-report-sha256')??'';
      const length=Number(response.headers.get('content-length'));
      if(!response.ok||response.headers.get('content-type')!==mime||response.headers.get('cache-control')!=='no-store'||
        response.headers.get('x-wcp-reference-report-version')!=='WCP-ORDINARY-REFERENCE-XLSX-1'||
        response.headers.get('x-wcp-reference-run-id')!==id||response.headers.get('x-wcp-reference-receipt-sha256')!==selected.run.receiptSha256||
        response.headers.get('content-disposition')!=='attachment; filename="'+filename+'"'||!digest(expected)||
        !Number.isInteger(length)||length<1||length>524288||!response.body)throw new Error('REFERENCE_REPORT_IDENTITY_MISMATCH');
      const reader=response.body.getReader(),bytes=new Uint8Array(length);let position=0;
      try{
        for(;;){
          const part=await reader.read();if(part.done)break;
          if(position+part.value.length>length)throw new Error('REFERENCE_REPORT_SIZE_MISMATCH');
          bytes.set(part.value,position);position+=part.value.length;
        }
      }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
      if(position!==length||bytes[0]!==0x50||bytes[1]!==0x4b)throw new Error('REFERENCE_REPORT_SIZE_OR_FORMAT');
      const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
      if(actual!==expected)throw new Error('REFERENCE_REPORT_DIGEST_MISMATCH');
      if(!controller.signal.aborted){
        const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
        try{const a=document.createElement('a');a.href=url;a.download=filename;a.click();}
        finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
      }
    }catch(e){if(!controller.signal.aborted)setMessage('参考明细下载未完成：'+(e instanceof Error?e.message:'UNKNOWN')+'。未输出未校验文件。');}
    finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  const d=result?.direct,fee=result?.fee;
  return <section className="workbench project-summary" aria-label="普通定额双价格与取费参考">
    <header className="wb-header"><div><h2>普通定额双价格与取费参考</h2><small>固定来源 · 普通资源 · 不可出具</small></div><button type="button" onClick={onClose}>关闭普通取费参考</button></header>
    <p className="warning">只读参考算术，不是工程核价。基价、原始耗量和基数由授权来源读取；市场价、每项百分数、计取状态和金额位数均由本次明确输入。非1费率系数、特殊材料、扩大、非零专项税及设备费不支持。</p>
    <div className="toolbar"><label>定额证据来源 <select aria-label="定额证据来源" value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as Kind);setSource(null);reset();}}>
      <option value="REFERENCE_ONLY">固定真实来源 10248（需授权导入）</option><option value="SYNTHETIC_TEST">作者合成参考（非行业值）</option></select></label>
      <button disabled={busy} type="button" onClick={load}>读取定额参考来源</button></div>
    {busy&&<p role="status">正在读取或试算参考…</p>}{message&&<p role="alert" className="warning">{message}</p>}
    {source&&<section className="summary-preview" aria-label="原始定额参考及输入">
      <p data-testid="ordinary-reference-source">{source.quota.evidenceKind} · {source.quota.id} · {source.quota.name} · 每 {source.quota.basis}{source.quota.unit}</p>
      <p>来源：{source.quota.sourceRepository}@{source.quota.sourceRevision} · {source.quota.sourceRef.file}/{source.quota.sourceRef.sourceId}</p>
      <p>导入指纹：{source.quota.payloadSha256}</p><p>读取视图指纹：{source.viewSha256}</p>
      <fieldset disabled={busy}><legend>明确工程量与独立市场价</legend>
        <label>参考工程量（{source.quota.unit}）<input aria-label="参考工程量" value={quantity} inputMode="decimal" onChange={e=>{setQuantity(e.target.value);invalidate();}}/></label>
        <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>资源及来源</th><th>单位</th><th>标准耗量</th><th>标准基价</th><th>明确市场价</th></tr></thead><tbody>
          {source.quota.resources.map(row=>{const id=row.consumptionSource.sourceId;return <tr key={id}><td>{row.name} · {row.consumptionSource.file}/{id}</td><td>{row.unit}</td>
            <td>{row.consumptionPerBasis}</td><td>{row.basePrice}</td><td><input aria-label={'市场价 '+id} inputMode="decimal" value={prices[id]??''}
              onChange={e=>{setPrices(old=>({...old,[id]:e.target.value}));invalidate();}}/></td></tr>;})}
        </tbody></table></div>
        <p>基价伪行仅供对照，已排除：{source.quota.excludedRows[0].consumptionSource.sourceId} · {source.quota.reportedBasePrice}</p>
        <button type="button" disabled={!validDirect||busy} onClick={()=>calculate(false)}>试算基价与市场价</button>
      </fieldset>
      <fieldset disabled={busy}><legend>普通施工取费（仅明确参考场景）</legend>
        <label>参考费率来源方式 <select aria-label="参考费率来源方式" value={rateMode} onChange={e=>{
          setRateMode(e.target.value as 'MANUAL'|'SOURCE');
          setRates(old=>Object.fromEntries(codes.map(code=>[code,{state:old[code].state,percentage:''}])) as Record<Code,Rate>);
          invalidate();
        }}><option value="MANUAL">明确手填参考百分数</option><option value="SOURCE">固定费率库显式选择</option></select></label>
        <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>费用项</th><th>计取状态</th><th>{rateMode==='MANUAL'?'原百分数（不是比例）':'来源方式'}</th></tr></thead><tbody>
          {codes.map(code=><tr key={code}><td>{labels[code]} · {code}</td><td><select aria-label={'参考状态 '+code} value={rates[code].state}
            onChange={e=>{setRates(old=>({...old,[code]:{state:e.target.value as Rate['state'],percentage:''}}));invalidate();}}>
            <option value="">请选择（无默认）</option><option value="APPLIED">明确计取</option><option value="NOT_COUNTED">明确不计</option></select></td>
            <td>{rateMode==='MANUAL'?<input aria-label={'参考百分数 '+code} value={rates[code].percentage} disabled={rates[code].state!=='APPLIED'} inputMode="decimal"
              onChange={e=>{setRates(old=>({...old,[code]:{...old[code],percentage:e.target.value}}));invalidate();}}/>:rates[code].state==='APPLIED'?'明确选择原始候选':'不建立费率输入'}</td></tr>)}
        </tbody></table></div>
        <div className="fee-reference-form">
          <label>参考金额小数位（0–8）<input aria-label="参考金额小数位" value={amountScale} inputMode="numeric" onChange={e=>{setAmountScale(e.target.value);invalidate();}}/></label>
          <label>费率系数（明确输入1）<input aria-label="参考费率系数" value={coefficient} inputMode="decimal" onChange={e=>{setCoefficient(e.target.value);invalidate();}}/></label>
          <label>其他规费金额<input aria-label="其他规费金额" value={otherReg} inputMode="decimal" onChange={e=>{setOtherReg(e.target.value);invalidate();}}/></label>
          <label>专项税费（仅明确0）<input aria-label="专项税费" value={special} inputMode="decimal" onChange={e=>{setSpecial(e.target.value);invalidate();}}/></label>
          <label>设备费（仅明确0）<input aria-label="设备费" value={equipment} inputMode="decimal" onChange={e=>{setEquipment(e.target.value);invalidate();}}/></label>
        </div>
        <p>参考舍入：逐项 HALF_UP，金额位数由本次明确输入；不等于行业精度批准。</p>
        {rateMode==='MANUAL'?<button type="button" disabled={busy||!validFee} onClick={()=>calculate(true)}>试算普通施工取费</button>:
          <p>固定来源模式不接受手填费率。先明确工程量、市场价、全部计取状态及精度，然后选择原始候选。</p>}
      </fieldset>
      {sourceScenario&&<OrdinaryRateReferenceForm key={JSON.stringify([kind,sourceScenario])} headers={headers} kind={kind}
        scenario={sourceScenario} labels={labels} onArchived={acceptSourceArchive}/>}

      <button type="button" disabled={busy} onClick={reset}>清空参考输入</button>
      {d&&<section aria-label="双价格参考结果" data-testid="ordinary-direct-result">
        <h3>资源参考过程</h3><p>数量倍率 {d.factor} · 原标准精确基价 {d.standardBaseExact} · 源报基价 {d.reportedBaseSubtotal} · 差 {d.standardBaseDifference}</p>
        <p>有效基价 B：<output data-testid="ordinary-base">{d.effectiveBaseExact}</output>　市场价 M：<output data-testid="ordinary-market">{d.effectiveMarketExact}</output></p>
        <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>消耗来源ID</th><th>实际数量</th><th>基价金额</th><th>市场价金额</th></tr></thead><tbody>
          {d.lines.map(row=><tr key={row.sourceId}><td>{row.sourceId}</td><td>{row.amountQuantity}</td><td>{row.baseAmount}</td><td>{row.marketAmount}</td></tr>)}</tbody></table></div>
      </section>}
      {fee&&<section aria-label="普通施工取费逐项追踪" data-testid="ordinary-fee-result"><h3>参考取费过程</h3>
        <p>税前 {fee.preTax} · 税 {fee.vat} · 参考合计 <output data-testid="ordinary-total">{fee.total}</output></p>
        <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>费用代号</th><th>操作与依赖</th><th>基数</th><th>状态</th><th>原百分数</th><th>未舍入</th><th>参考金额</th></tr></thead><tbody>
          {fee.steps.map(step=><tr key={step.feeCode}><td>{step.feeCode}</td><td>{step.operation} · {step.dependencies.join(' + ')||'明确手填'}</td><td>{step.base??'—'}</td>
            <td>{step.rateState??'—'}</td><td>{step.percentage??'—'}</td><td>{step.unrounded}</td><td>{step.amount}</td></tr>)}</tbody></table></div>
        <p>仅参考结果。个人留存不会改变工程、采用费率、正式核价或出具。</p>
        <button type="button" disabled={busy||!archiveCommand} onClick={archive}>留存本次参考记录</button>
        {archiveNotice&&<p role="status">{archiveNotice}</p>}
      </section>}
    </section>}
    <section className="summary-preview" aria-label="个人参考运行历史">
      <h3>个人参考运行历史</h3>
      <p>仅本人及当前企业；最近50条。历史回读与实际重算分开，历史结果不会填入当前输入。</p>
      <button type="button" disabled={busy} onClick={readHistory}>读取我的参考记录</button>
      {history&&<div data-testid="ordinary-history-list">{history.length===0?<p>暂无参考记录</p>:
        <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>记录ID</th><th>来源类型</th><th>费率方式</th><th>创建时间</th><th>操作</th></tr></thead><tbody>
          {history.map(run=><tr key={run.id}><td>{run.id}</td><td>{run.evidenceKind}</td><td>{rateOriginLabel(run.rateOrigin)}</td><td>{run.createdAt}</td>
            <td><button type="button" disabled={busy} aria-label={'查看参考记录 '+run.id} onClick={()=>readRun(run.id)}>查看历史</button></td></tr>)}
        </tbody></table></div>}</div>}
      {historical&&<section aria-label="冻结参考运行" data-testid="ordinary-history-detail">
        <h4>冻结参考运行</h4>
        <p>记录 <output data-testid="ordinary-history-id">{historical.run.id}</output> · {historical.run.evidenceKind} · {historical.run.createdAt}</p>
        <p>{historical.replayed?'已按冻结原输入实际重算并核对全回执':'历史回读（未执行重算）'}</p>
        <p>来源定额 {historical.preview.source.quota.id} · {historical.preview.source.quota.sourceRepository}@{historical.preview.source.quota.sourceRevision} · <span data-testid="ordinary-history-rate-origin">{rateOriginLabel(historical.rateOrigin)}</span>，非标准采用值</p>
        <p>基价 B {historical.preview.direct.effectiveBaseExact} · 市场价 M {historical.preview.direct.effectiveMarketExact} · 冻结合计 <output data-testid="ordinary-history-total">{historical.preview.fee!.total}</output></p>
        <details><summary>固定版本和指纹</summary>
          <p>执行器 {historical.run.executorRevision}</p><p>场景 {historical.run.scenarioSha256}</p><p>规则计划 {historical.run.planSha256}</p>
          <p>实际输入 {historical.inputSha256}</p><p>规则归档 {historical.planArtifactSha256}</p><p>输入归档 {historical.inputArtifactSha256}</p><p>回执 {historical.run.receiptSha256}</p>
        </details>
        {historical.sourceEvidence&&<section aria-label="冻结费率选择证据" data-testid="ordinary-history-source-evidence">
          <h4>冻结费率选择证据</h4>
          <p>源目录指纹 {historical.sourceEvidence.sourcePayloadSha256}</p><p>费率归档 {historical.sourceEvidence.catalogSha256}</p>
          <p>选择证据 {historical.sourceEvidence.rateProofSha256} · {historical.sourceEvidence.policyVersion}</p>
          <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>费用项</th><th>原始行</th><th>百分数</th><th>选择及审阅依据</th></tr></thead><tbody>
            {historical.sourceEvidence.rates.map(r=><tr key={r.slotId}><td>{r.requested.feeCode}</td><td>{r.selected.sourceId}</td><td>{r.selected.percentage}</td>
              <td><details><summary>{r.choice} · {r.reviewRef}</summary>
                <p>请求：{r.requested.rateProjectId} · {r.requested.feeType} · {r.requested.feeRateName} · {r.requested.distanceBand||'源空值'} · {r.requested.regionCode||'源空值'} · {r.requested.otherCondition||'源空值'}</p>
                <p>候选 {r.candidateSha256} · 决策 {r.evidenceSha256}</p>
              </details></td></tr>)}
          </tbody></table></div>
        </section>}
        <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>费用代号</th><th>实际依赖及值</th><th>基数</th><th>比例</th><th>未舍入</th><th>参考金额</th></tr></thead><tbody>
          {historical.trace.fees.map(f=><tr key={f.id}><td>{f.feeCode}</td>
            <td><details><summary>{f.dependencies.map(d=>d.id+'='+d.decimal).join(' · ')||'明确输入'}</summary>
              {f.dependencies.map(d=><p key={d.id}>{d.id} · {d.role} · {d.evidenceRef} · {d.evidenceSha256}</p>)}
              {f.expressionSteps.map((s,i)=><p key={i}>{s.executor} · {s.operation} ({s.operands.join(', ')}) = {s.result}</p>)}
            </details></td><td>{f.basis??'—'}</td><td>{f.ratio??'—'}</td><td>{f.unrounded}</td><td>{f.amount}</td></tr>)}
        </tbody></table></div>
        <button type="button" disabled={busy} onClick={()=>void downloadReferenceReport()}>下载冻结参考明细（XLSX）</button>
        <button type="button" disabled={busy} onClick={()=>readRun(historical.run.id,true)}>重放冻结参考运行</button>
        <button type="button" disabled={busy} onClick={()=>setHistorical(null)}>关闭历史详情</button>
      </section>}
    </section>
  </section>;
}
