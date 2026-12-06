import {useEffect,useRef,useState} from 'react';
import type {ArchiveDetail} from './OrdinaryReferencePanel';

type Kind='REFERENCE_ONLY'|'SYNTHETIC_TEST';
type Flags={mode:string;adoptionAllowed:boolean;calculationAllowed:boolean;issueAllowed:boolean};
export type SourceScenario={expectedPayloadSha256:string;expectedViewSha256:string;quantity:string;
  marketPrices:{sourceId:string;price:string}[];amountScale:number;rateCoefficient:string;otherRegulatoryAmount:string;
  specialTaxAmount:string;equipmentAmount:string;rates:{feeCode:string;state:'APPLIED'|'NOT_COUNTED'}[]};
const fields=['rateProjectId','feeType','feeRateName','distanceBand','regionCode','otherCondition'] as const;
type RawKey=Record<typeof fields[number],string>&{standardId:string;feeCode:string};
type Catalog={header:Flags&{configurationId:string;evidenceKind:Kind;sourceRepository:string;sourceRevision:string;standardId:string;payloadSha256:string};
  projects:{id:string;feeCode:string;leaf:boolean}[];categories:string[];rawKeys:RawKey[];cellCount:number};
type Match={sourceId:string;key:RawKey;percentage:string;ratio:string};
type CandidateView={status:string;candidateSha256:string;exact:Match[];potentialWildcard:Match[]};
type CandidateRow={feeCode:string;state:'APPLIED'|'NOT_COUNTED';requested:RawKey|null;candidates:CandidateView|null};
type SourceView=Flags&{viewSha256:string;quota:{payloadSha256:string;id:string;evidenceKind:Kind}};
type Direct=Flags&{effectiveBaseExact:string;effectiveMarketExact:string;quantity:string;lines:{sourceId:string;marketPrice:string}[]};
type FeeStep={feeCode:string;rateState:string|null;percentage:string|null;base:string|null;ratio:string|null;unrounded:string;amount:string;amountScale:number;rounding:string};
type Fee=Flags&{total:string;preTax:string;vat:string;effectiveBase:string;effectiveMarket:string;steps:FeeStep[]};
type Ordinary=Flags&{source:SourceView;direct:Direct;fee:Fee|null};
type Candidates=Flags&{evidenceKind:Kind;sourcePayloadSha256:string;catalogSha256:string;planSha256:string;policyVersion:string;
  direct:Ordinary;fees:CandidateRow[]};
export type RateEvidence={slotId:string;requested:RawKey;choice:string;reviewRef:string;status:string;candidateSha256:string;selected:Match;evidenceSha256:string};
export type CatalogIdentity={repository:string;revision:string;standardId:string;componentVersion:string;sourcePayloadSha256:string};
type Trace={planSha256:string;inputSha256:string;adoptionAllowed:boolean;calculationAllowed:boolean;issueAllowed:boolean;
  fees:{feeCode:string;amount:string;dependencies:{id:string;role:string;decimal:string;evidenceRef:string;evidenceSha256:string}[]}[]};
type Bound=Flags&{evidenceKind:Kind;sourcePayloadSha256:string;catalogSha256:string;catalogIdentity:CatalogIdentity;policyVersion:string;rateProofSha256:string;
  result:Ordinary;trace:Trace;rateEvidence:RateEvidence[]};
type ArchiveCommand={commandId:string;request:object;expectedInputSha256:string;expectedRateProofSha256:string};
type Decision={sourceId:string;reviewRef:string};
const root='/api/v1/standards/REF-COASTAL-BUDGET-01/';
const MODE='ORDINARY_RATE_BOUND_REFERENCE_ONLY',POLICY='REFERENCE-EXPLICIT-V1';
const digest=(s:string)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const ref=(s:string)=>/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(s);
const decimal=/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/;
const canon=(s:string)=>s.includes('.')?s.replace(/0+$/,'').replace(/\.$/,''):s;
const flags=(v:Flags,mode:string)=>v?.mode===mode&&v.adoptionAllowed===false&&v.calculationAllowed===false&&v.issueAllowed===false;
const keyId=(k:RawKey)=>JSON.stringify([k.standardId,k.feeCode,...fields.map(f=>k[f])]);
const displayKey=(k:RawKey)=>fields.map(f=>k[f]||'源空值').join(' / ');
const statusLabels:Record<string,string>={EXACT_REFERENCE:'唯一精确候选（仍需明确选择）',
  EXACT_WITH_WILDCARD_POLICY_REQUIRED:'精确及潜在通配共存，需明确审阅依据',
  AMBIGUOUS_EXACT:'多个精确候选，需明确审阅依据',WILDCARD_POLICY_REQUIRED:'仅潜在通配候选，需明确审阅依据',NO_MATCH:'无候选，不能补零'};
function validCatalog(c:Catalog,kind:Kind){
  const h=c.header;
  return flags(h,'RATE_CANDIDATE_REFERENCE_ONLY')&&h.configurationId==='REF-COASTAL-BUDGET-01'&&h.evidenceKind===kind&&
    h.standardId==='CN-19Water-Coastal-FL'&&digest(h.payloadSha256)&&
    (kind==='REFERENCE_ONLY'?h.sourceRepository==='ripotala2024/wcp-docs'&&h.sourceRevision==='d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc':
      h.sourceRepository==='synthetic-test'&&h.sourceRevision==='rate-fixture-v1')&&
    Array.isArray(c.projects)&&c.projects.length>0&&c.projects.length<=100&&new Set(c.projects.map(p=>p.id)).size===c.projects.length&&
    Array.isArray(c.categories)&&c.categories.length>0&&c.categories.length<=100&&Number.isInteger(c.cellCount)&&c.cellCount>0&&c.cellCount<=3000&&
    Array.isArray(c.rawKeys)&&c.rawKeys.length>0&&c.rawKeys.length<=c.cellCount&&new Set(c.rawKeys.map(keyId)).size===c.rawKeys.length&&
    c.rawKeys.every(k=>k.standardId===h.standardId&&c.projects.some(p=>p.leaf&&p.id===k.rateProjectId&&p.feeCode===k.feeCode)&&
      c.categories.includes(k.feeType)&&fields.every(f=>typeof k[f]==='string'));
}
function validDirect(v:Ordinary,scenario:SourceScenario,kind:Kind,fee:boolean){
  return flags(v,'ORDINARY_QUOTA_FEE_REFERENCE_ONLY')&&flags(v.source,'ORDINARY_QUOTA_FEE_REFERENCE_ONLY')&&
    v.source.quota.evidenceKind===kind&&v.source.quota.payloadSha256===scenario.expectedPayloadSha256&&
    v.source.viewSha256===scenario.expectedViewSha256&&flags(v.direct,'DUAL_PRICE_REFERENCE_ONLY')&&
    v.direct.quantity===canon(scenario.quantity)&&v.direct.lines.length===scenario.marketPrices.length&&
    v.direct.lines.every((r,i)=>r.sourceId===scenario.marketPrices[i].sourceId&&r.marketPrice===canon(scenario.marketPrices[i].price))&&
    (!!v.fee)===fee;
}
function rows(view:CandidateView){return [...view.exact,...view.potentialWildcard];}

/** Independent source-driven preview. Parent remounts this component on any
 * scenario or quota change; only an explicit source archive command may write a personal reference record. */
export function OrdinaryRateReferenceForm({headers,kind,scenario,labels,onArchived}:{headers:Record<string,string>;kind:Kind;scenario:SourceScenario;
    labels:Record<string,string>;onArchived:(v:ArchiveDetail)=>void}){
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const [selected,setSelected]=useState<Record<string,string>>({});
  const [candidates,setCandidates]=useState<Candidates|null>(null);
  const [decisions,setDecisions]=useState<Record<string,Decision>>({});
  const [result,setResult]=useState<Bound|null>(null);
  const [archiveCommand,setArchiveCommand]=useState<ArchiveCommand|null>(null);
  const [archiveNotice,setArchiveNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const running=useRef<AbortController|null>(null);
  useEffect(()=>()=>{running.current?.abort();running.current=null;},[]);
  const applied=scenario.rates.filter(r=>r.state==='APPLIED');
  function keys(fee:string){return catalog?.rawKeys.filter(k=>k.feeCode===fee)??[];}
  function chosen(fee:string){return keys(fee).find(k=>keyId(k)===selected[fee]);}
  function invalidate(){setCandidates(null);setDecisions({});setResult(null);setArchiveCommand(null);setArchiveNotice('');setError('');}
  async function request<T>(path:string,accept:(value:T)=>void,body?:object){
    if(running.current)return;
    const controller=new AbortController();running.current=controller;setBusy(true);setError('');
    try{
      const response=await fetch(root+path,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
        cache:'no-store',signal:controller.signal});
      const envelope=await response.json() as {data?:T;error?:{code?:string}};
      if(!response.ok||!envelope.data)throw new Error(envelope.error?.code??'HTTP_'+response.status);
      if(!controller.signal.aborted)accept(envelope.data);
    }catch(e){if(!controller.signal.aborted)setError('来源参考未完成：'+(e instanceof Error?e.message:'UNKNOWN')+'。不补零或回退。');}
    finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  function load(){
    setCatalog(null);setSelected({});invalidate();
    void request<Catalog>('rate-reference/'+kind,v=>{if(!validCatalog(v,kind))throw new Error('INVALID_RATE_CATALOG');setCatalog(v);});
  }
  function requestBody(){
    if(!catalog||!applied.every(r=>chosen(r.feeCode)))return null;
    return {...scenario,expectedRatePayloadSha256:catalog.header.payloadSha256,
      rates:scenario.rates.map(r=>{
        if(r.state==='NOT_COUNTED')return r;
        const k=chosen(r.feeCode)!;
        return {...r,key:Object.fromEntries(fields.map(f=>[f,k[f]]))};
      })};
  }
  function query(){
    const body=requestBody();if(!body||!catalog)return;
    invalidate();
    void request<Candidates>('ordinary-rate-reference/'+kind+'/candidates',v=>{
      if(!flags(v,MODE)||v.evidenceKind!==kind||v.sourcePayloadSha256!==catalog.header.payloadSha256||
        !digest(v.catalogSha256)||!digest(v.planSha256)||v.policyVersion!==POLICY||!validDirect(v.direct,scenario,kind,false)||
        !Array.isArray(v.fees)||v.fees.length!==scenario.rates.length||new Set(v.fees.map(f=>f.feeCode)).size!==v.fees.length)
        throw new Error('RATE_CANDIDATE_SCOPE_MISMATCH');
      for(const expected of scenario.rates){
        const f=v.fees.find(x=>x.feeCode===expected.feeCode);
        if(!f||f.state!==expected.state)throw new Error('RATE_CANDIDATE_STATE_MISMATCH');
        if(expected.state==='NOT_COUNTED'){
          if(f.requested!==null||f.candidates!==null)throw new Error('RATE_NOT_COUNTED_HAS_SOURCE');continue;
        }
        const k=chosen(expected.feeCode),c=f.candidates;
        if(!k||!f.requested||keyId(k)!==keyId(f.requested)||!c||!Object.hasOwn(statusLabels,c.status)||
          !digest(c.candidateSha256)||!Array.isArray(c.exact)||!Array.isArray(c.potentialWildcard)||
          rows(c).length>catalog.cellCount||new Set(rows(c).map(m=>m.sourceId)).size!==rows(c).length||
          rows(c).some(m=>m.key.feeCode!==f.feeCode||m.key.standardId!==catalog.header.standardId||!decimal.test(m.percentage)))
          throw new Error('RATE_CANDIDATE_IDENTITY_MISMATCH');
      }
      setCandidates(v);
    },body);
  }
  const selectedRows=candidates?.fees.filter(f=>f.state==='APPLIED')??[];
  const ready=!!candidates&&selectedRows.every(f=>!!f.candidates&&f.candidates.status!=='NO_MATCH'&&
    !!decisions[f.feeCode]&&rows(f.candidates).some(m=>m.sourceId===decisions[f.feeCode].sourceId)&&ref(decisions[f.feeCode].reviewRef));
  function editDecision(fee:string,field:keyof Decision,value:string){
    setDecisions(old=>({...old,[fee]:{...(old[fee]??{sourceId:'',reviewRef:''}),[field]:value}}));setResult(null);setArchiveCommand(null);setArchiveNotice('');setError('');
  }
  function calculate(){
    const body=requestBody();if(!body||!ready||!candidates||!catalog)return;
    const sent=selectedRows.map(f=>({feeCode:f.feeCode,sourceId:decisions[f.feeCode].sourceId,
      reviewRef:decisions[f.feeCode].reviewRef,candidateSha256:f.candidates!.candidateSha256,
      choice:f.candidates!.status==='EXACT_REFERENCE'?'UNIQUE_EXACT':'REVIEWED_CANDIDATE'}));
    const sentRequest={scenario:body,expectedPlanSha256:candidates.planSha256,expectedCatalogSha256:candidates.catalogSha256,selections:sent};
    setResult(null);setArchiveCommand(null);setArchiveNotice('');
    void request<Bound>('ordinary-rate-reference/'+kind+'/preview',v=>{
      if(!flags(v,MODE)||v.evidenceKind!==kind||v.sourcePayloadSha256!==candidates.sourcePayloadSha256||
        v.catalogSha256!==candidates.catalogSha256||v.policyVersion!==POLICY||!digest(v.rateProofSha256)||
        !validDirect(v.result,scenario,kind,true)||!v.result.fee||!flags(v.result.fee,'ORDINARY_FEE_REFERENCE_ONLY')||
        v.result.fee.effectiveBase!==v.result.direct.effectiveBaseExact||v.result.fee.effectiveMarket!==v.result.direct.effectiveMarketExact||
        v.result.fee.steps.length!==16||v.trace.planSha256!==candidates.planSha256||!digest(v.trace.inputSha256)||
        v.trace.adoptionAllowed||v.trace.calculationAllowed||v.trace.issueAllowed||v.trace.fees.length!==16||
        !v.trace.fees.some(f=>f.feeCode==='REFERENCE_BUILD_FEE'&&f.amount===v.result.fee!.total)||
        v.rateEvidence.length!==sent.length||new Set(v.rateEvidence.map(e=>e.slotId)).size!==v.rateEvidence.length)
        throw new Error('RATE_BOUND_RESULT_SCOPE_MISMATCH');
      for(const d of sent){
        const e=v.rateEvidence.find(x=>x.slotId==='rate_'+d.feeCode);
        const f=selectedRows.find(x=>x.feeCode===d.feeCode)!;
        const m=rows(f.candidates!).find(x=>x.sourceId===d.sourceId)!;
        if(!e||e.choice!==d.choice||e.reviewRef!==d.reviewRef||e.candidateSha256!==d.candidateSha256||
          keyId(e.requested)!==keyId(f.requested!)||e.selected.sourceId!==m.sourceId||keyId(e.selected.key)!==keyId(m.key)||
          e.selected.percentage!==m.percentage||e.selected.ratio!==m.ratio||!digest(e.evidenceSha256)||
          !v.result.fee.steps.some(s=>s.feeCode===d.feeCode&&s.rateState==='APPLIED'&&s.percentage===m.percentage)||
          !v.trace.fees.some(t=>t.feeCode===d.feeCode&&t.dependencies.some(dep=>dep.id===e.slotId&&dep.evidenceSha256===e.evidenceSha256)))
          throw new Error('RATE_BOUND_DECISION_MISMATCH');
      }
      if(scenario.rates.some(r=>r.state==='NOT_COUNTED'&&!v.result.fee!.steps.some(s=>s.feeCode===r.feeCode&&s.rateState==='NOT_COUNTED'&&s.percentage===null)))
        throw new Error('RATE_BOUND_NOT_COUNTED_MISMATCH');
      setResult(v);
      setArchiveCommand({commandId:crypto.randomUUID(),request:sentRequest,expectedInputSha256:v.trace.inputSha256,
        expectedRateProofSha256:v.rateProofSha256});
    },sentRequest);
  }
  function archive(){
    if(!archiveCommand||!result||running.current||busy)return;
    const expected=result,command=archiveCommand;
    setArchiveNotice('');
    void request<ArchiveDetail>('ordinary-reference-runs/create-source/'+kind,v=>{
      if(v.rateOrigin!=='FIXED_SOURCE_SELECTION_ONLY'||v.run.evidenceKind!==kind||v.replayed||!v.sourceEvidence||
        v.inputSha256!==command.expectedInputSha256||v.sourceEvidence.rateProofSha256!==command.expectedRateProofSha256||
        v.sourceEvidence.catalogSha256!==expected.catalogSha256||v.sourceEvidence.sourcePayloadSha256!==expected.sourcePayloadSha256||
        JSON.stringify(v.sourceEvidence.catalogIdentity)!==JSON.stringify(expected.catalogIdentity)||
        JSON.stringify(v.sourceEvidence.rates)!==JSON.stringify(expected.rateEvidence)||
        JSON.stringify(v.preview)!==JSON.stringify(expected.result)||JSON.stringify(v.trace)!==JSON.stringify(expected.trace))
        throw new Error('SOURCE_ARCHIVE_PREVIEW_MISMATCH');
      onArchived(v);setArchiveNotice('已留存固定来源参考记录；不会写入工程。');
    },command);
  }
  return <section className="summary-preview" aria-label="固定来源费率试算">
    <h3>固定来源费率试算</h3>
    <p>本入口仅参考计算。按费用项目选择已经观察到的原始键组合；不自动推断地区、距离或适用优先级。审阅引用是明确记录，不代表行业审批。</p>
    <button type="button" disabled={busy} onClick={load}>读取同来源费率库</button>
    {busy&&<p role="status">正在校验来源费率…</p>}{error&&<p role="alert" className="warning">{error}</p>}
    {catalog&&<div data-testid="ordinary-rate-catalog">
      <p>{catalog.header.evidenceKind} · {catalog.cellCount} 原始单元 · {catalog.header.payloadSha256}</p>
      <fieldset disabled={busy}><legend>明确每项计取的原始条件</legend>
        {applied.map(r=><label key={r.feeCode}>{labels[r.feeCode]??r.feeCode} · {r.feeCode}
          <select aria-label={'原始条件 '+r.feeCode} value={selected[r.feeCode]??''} onChange={e=>{
            setSelected(old=>({...old,[r.feeCode]:e.target.value}));invalidate();
          }}><option value="">请选择（无默认）</option>{keys(r.feeCode).map(k=><option key={keyId(k)} value={keyId(k)}>{displayKey(k)}</option>)}</select>
          {keys(r.feeCode).length===0&&<span>当前来源无该费项原始键，不能自动填零。</span>}
        </label>)}
        <button type="button" disabled={!requestBody()||busy} onClick={query}>核对全部费率候选</button>
      </fieldset>
    </div>}
    {candidates&&<div data-testid="ordinary-rate-candidates"><h4>明确选择候选及审阅依据</h4>
      <p>规则计划 {candidates.planSha256} · 费率库 {candidates.catalogSha256}</p>
      {selectedRows.map(f=><fieldset key={f.feeCode} disabled={busy}><legend>{labels[f.feeCode]??f.feeCode} · {f.feeCode}</legend>
        <p>{statusLabels[f.candidates!.status]}</p>
        <label>选中原始行 <select aria-label={'选中原始行 '+f.feeCode} value={decisions[f.feeCode]?.sourceId??''}
          onChange={e=>editDecision(f.feeCode,'sourceId',e.target.value)}>
          <option value="">请选择（无默认）</option>
          {rows(f.candidates!).map(m=><option key={m.sourceId} value={m.sourceId}>{m.sourceId} · {m.percentage}% · {displayKey(m.key)}</option>)}
        </select></label>
        <label>选择或审阅依据引用 <input aria-label={'审阅依据 '+f.feeCode} value={decisions[f.feeCode]?.reviewRef??''}
          onChange={e=>editDecision(f.feeCode,'reviewRef',e.target.value)}/></label>
      </fieldset>)}
      <button type="button" disabled={!ready||busy} onClick={calculate}>按选中来源试算</button>
    </div>}
    {result&&<section aria-label="来源费率计算结果" data-testid="ordinary-rate-bound-result">
      <h4>来源费率计算结果（参考）</h4>
      <p>税前 {result.result.fee!.preTax} · 税 {result.result.fee!.vat} · 参考合计 <output data-testid="ordinary-rate-bound-total">{result.result.fee!.total}</output></p>
      <p>费率选择证据 {result.rateProofSha256}</p>
      <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>费用项</th><th>来源行</th><th>状态</th><th>百分数</th><th>基数</th><th>未舍入</th><th>参考金额</th></tr></thead><tbody>
        {result.result.fee!.steps.map(s=>{const e=result.rateEvidence.find(x=>x.requested.feeCode===s.feeCode);return <tr key={s.feeCode}>
          <td>{labels[s.feeCode]??s.feeCode} · {s.feeCode}</td><td>{e?<details><summary>{e.selected.sourceId}</summary>
            <p>{displayKey(e.selected.key)}</p><p>{e.reviewRef} · {e.candidateSha256} · {e.evidenceSha256}</p></details>:'—'}</td>
          <td>{s.rateState??'—'}</td><td>{s.percentage??'—'}</td><td>{s.base??'—'}</td><td>{s.unrounded}</td><td>{s.amount}</td></tr>;})}
      </tbody></table></div>
      <p>来源费率留存独立保存原始目录和选择证据，不写入正式工程结果；真实行业适用性仍待核定。</p>
      <button type="button" disabled={busy||!archiveCommand} onClick={archive}>留存来源费率参考记录</button>
      {archiveNotice&&<p role="status">{archiveNotice}</p>}
    </section>}
  </section>;
}
