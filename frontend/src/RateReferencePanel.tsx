import {useEffect,useRef,useState} from 'react';
type Kind='REFERENCE_ONLY'|'SYNTHETIC_TEST';
type Header={configurationId:string;mode:string;adoptionAllowed:boolean;calculationAllowed:boolean;issueAllowed:boolean;
  evidenceKind:Kind;sourceRepository:string;sourceRevision:string;standardId:string;payloadSha256:string};
type RawKey={standardId:string;rateProjectId:string;feeCode:string;feeType:string;feeRateName:string;distanceBand:string;regionCode:string;otherCondition:string};
type Catalog={header:Header;projects:{id:string;feeCode:string;leaf:boolean}[];categories:string[];rawKeys:RawKey[];cellCount:number};
type Match={sourceId:string;key:RawKey;percentage:string;ratio:string};
type Result={mode:string;adoptionAllowed:boolean;calculationAllowed:boolean;issueAllowed:boolean;status:string;requested:RawKey;exact:Match[];potentialWildcard:Match[]};
type Response={header:Header;result:Result};
const endpoint='/api/v1/standards/REF-COASTAL-BUDGET-01/rate-reference/';
const fields=['rateProjectId','feeType','feeRateName','distanceBand','regionCode','otherCondition'] as const;
type Field=typeof fields[number];
type Selected=Record<Field,string|null>;
const empty=():Selected=>({rateProjectId:null,feeType:null,feeRateName:null,distanceBand:null,regionCode:null,otherCondition:null});
const labels:Record<Field,string>={rateProjectId:'费率项目',feeType:'子目取费类别',feeRateName:'原始费率名称',distanceBand:'原始距离档',regionCode:'原始地区编码',otherCondition:'其他原始条件'};
const statuses:Record<string,string>={EXACT_REFERENCE:'唯一原始精确候选',EXACT_WITH_WILDCARD_POLICY_REQUIRED:'精确与潜在通配共存，需核定策略',AMBIGUOUS_EXACT:'多个精确候选，拒绝自动选择',WILDCARD_POLICY_REQUIRED:'仅潜在通配候选，需核定策略',NO_MATCH:'无候选（不等于零）'};
function validHeader(h:Header,kind:Kind){
  return h.configurationId==='REF-COASTAL-BUDGET-01'&&h.mode==='RATE_CANDIDATE_REFERENCE_ONLY'&&!h.adoptionAllowed&&!h.calculationAllowed&&!h.issueAllowed&&
    h.evidenceKind===kind&&h.standardId==='CN-19Water-Coastal-FL'&&/^[0-9a-f]{64}$/.test(h.payloadSha256)&&
    (kind==='REFERENCE_ONLY'?h.sourceRepository==='ripotala2024/wcp-docs'&&h.sourceRevision==='d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc':
      h.sourceRepository==='synthetic-test'&&h.sourceRevision==='rate-fixture-v1');
}
function sameKey(a:RawKey,b:RawKey){return a.standardId===b.standardId&&a.feeCode===b.feeCode&&fields.every(k=>a[k]===b[k]);}
function unique(values:string[]){return [...new Set(values)].sort();}
export function RateReferencePanel({headers,onClose}:{headers:Record<string,string>;onClose:()=>void}){
  const [kind,setKind]=useState<Kind>('REFERENCE_ONLY');
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const [selected,setSelected]=useState<Selected>(empty);
  const [result,setResult]=useState<Result|null>(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const running=useRef<AbortController|null>(null);
  useEffect(()=>()=>{running.current?.abort();running.current=null;},[]);
  async function request<T>(path:string,accept:(value:T)=>void,body?:object){
    if(running.current)return;
    const controller=new AbortController();running.current=controller;setBusy(true);setMessage('');
    try{
      const response=await fetch(endpoint+path,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,cache:'no-store',signal:controller.signal});
      const envelope=await response.json() as {data?:T;error?:{code?:string}};
      if(!response.ok||!envelope.data)throw new Error(envelope.error?.code??'HTTP_'+response.status);
      if(!controller.signal.aborted)accept(envelope.data);
    }catch(e){if(!controller.signal.aborted)setMessage('来源查询未完成：'+(e instanceof Error?e.message:'UNKNOWN')+'。不会回退到其他来源或自动补零。');}
    finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  function load(){
    setCatalog(null);setSelected(empty());setResult(null);
    void request<Catalog>(kind,v=>{
      if(!validHeader(v.header,kind)||!Number.isInteger(v.cellCount)||v.cellCount<1||v.cellCount>3000||
        !Array.isArray(v.projects)||!v.projects.length||v.projects.length>100||!Array.isArray(v.categories)||!v.categories.length||v.categories.length>100||
        !Array.isArray(v.rawKeys)||!v.rawKeys.length||v.rawKeys.length>v.cellCount||
        new Set(v.projects.map(p=>p.id)).size!==v.projects.length||new Set(v.categories).size!==v.categories.length||
        v.rawKeys.some(k=>k.standardId!==v.header.standardId||!v.projects.some(p=>p.id===k.rateProjectId&&p.feeCode===k.feeCode&&p.leaf)||
          !v.categories.includes(k.feeType)||fields.some(f=>typeof k[f]!=='string')))throw new Error('INVALID_RATE_SOURCE_SCOPE');
      setCatalog(v);
    });
  }
  function edit(field:Field,value:string|null){
    setSelected(old=>{
      const next={...old,[field]:value};
      // Upstream identity changes require all remaining raw choices to be explicit again.
      const i=fields.indexOf(field);for(let n=i+1;n<fields.length;n++)next[fields[n]]=null;
      return next;
    });
    setResult(null);setMessage('');
  }
  function options(field:Field):string[]{
    if(!catalog)return [];
    if(field==='rateProjectId')return catalog.projects.map(p=>p.id);
    if(field==='feeType')return catalog.categories;
    const relevant=catalog.rawKeys.filter(k=>k.rateProjectId===selected.rateProjectId);
    // Deliberately do not guess the matching combination: expose observed dimension
    // labels and permit diagnostics for a missing explicit combination.
    return unique(relevant.map(k=>k[field]));
  }
  function selectRaw(field:Field){
    return <label key={field}>{labels[field]} <select aria-label={labels[field]} value={selected[field]===null?'':'raw:'+selected[field]} disabled={busy||!catalog}
      onChange={e=>edit(field,e.target.value===''?null:e.target.value.slice(4))}>
      <option value="">请选择（无默认）</option>
      {options(field).map(v=><option key={v} value={'raw:'+v}>{field==='rateProjectId'?v+' · '+(catalog?.projects.find(p=>p.id===v)?.feeCode??''):(v===''?'源空值（明确选择）':v)}</option>)}
    </select></label>;
  }
  const complete=!!catalog&&fields.every(k=>selected[k]!==null);
  function match(){
    if(!catalog||!complete||running.current)return;
    const project=catalog.projects.find(p=>p.id===selected.rateProjectId);if(!project)return;
    const sent:RawKey={standardId:catalog.header.standardId,feeCode:project.feeCode,rateProjectId:selected.rateProjectId!,feeType:selected.feeType!,
      feeRateName:selected.feeRateName!,distanceBand:selected.distanceBand!,regionCode:selected.regionCode!,otherCondition:selected.otherCondition!};
    const sha=catalog.header.payloadSha256;
    setResult(null);
    void request<Response>(kind+'/match',v=>{
      const rr=v.result;
      if(!validHeader(v.header,kind)||v.header.payloadSha256!==sha||rr.mode!=='RATE_CANDIDATE_REFERENCE_ONLY'||
        rr.adoptionAllowed||rr.calculationAllowed||rr.issueAllowed||!sameKey(rr.requested,sent)||!Object.hasOwn(statuses,rr.status)||
        !Array.isArray(rr.exact)||!Array.isArray(rr.potentialWildcard)||rr.exact.length+rr.potentialWildcard.length>catalog.cellCount)
        throw new Error('RATE_REFERENCE_SCOPE_MISMATCH');
      setResult(rr);
    },{expectedPayloadSha256:sha,rateProjectId:sent.rateProjectId,feeType:sent.feeType,feeRateName:sent.feeRateName,
      distanceBand:sent.distanceBand,regionCode:sent.regionCode,otherCondition:sent.otherCondition});
  }
  function table(rows:Match[],name:string){
    return <section aria-label={name}><h4>{name}（{rows.length}）</h4>{rows.length===0?<p>无</p>:<div className="grid-scroll"><table className="cost-grid"><thead><tr><th>原始行 ID</th><th>距离档</th><th>地区</th><th>其他</th><th>原百分数</th><th>参考比例</th></tr></thead><tbody>{rows.map(v=><tr key={v.sourceId}><td>{v.sourceId}</td><td>{v.key.distanceBand||'源空值'}</td><td>{v.key.regionCode||'源空值'}</td><td>{v.key.otherCondition||'源空值'}</td><td>{v.percentage}</td><td>{v.ratio}</td></tr>)}</tbody></table></div>}</section>;
  }
  return <section className="workbench project-summary" aria-label="费率来源参考查询">
    <header className="wb-header"><div><h2>费率来源参考查询</h2><small>沿海预算 · 原始候选 · 只读</small></div><button type="button" onClick={onClose}>关闭费率参考</button></header>
    <p className="warning">仅核对获授权的原始费率单元；不把实际公里换算为档位，不选择通配优先级，不计算工程有效费率、造价或正式成果。实际来源与作者合成夹具完全隔离。</p>
    <div className="toolbar"><label>证据来源 <select aria-label="证据来源" value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as Kind);setCatalog(null);setSelected(empty());setResult(null);setMessage('');}}>
      <option value="REFERENCE_ONLY">固定真实来源（需授权导入）</option><option value="SYNTHETIC_TEST">作者合成测试（非行业值）</option></select></label>
      <button type="button" disabled={busy} onClick={load}>读取所选来源</button></div>
    {busy&&<p role="status">正在读取参考快照…</p>}
    {message&&<p role="alert" className="warning">{message}</p>}
    {catalog&&<section aria-label="原始键选择" className="summary-preview">
      <p data-testid="rate-reference-source">{catalog.header.evidenceKind} · {catalog.header.sourceRevision} · {catalog.cellCount} 条原始单元</p>
      <p>快照指纹：{catalog.header.payloadSha256}</p>
      <form className="fee-reference-form" onSubmit={e=>{e.preventDefault();match();}}>
        <fieldset disabled={busy}><legend>明确原始键（源空值也需选择）</legend>{fields.map(selectRaw)}</fieldset>
        <p>取费类别不是工程等级；无源单元的父项或其他费用不自动生成费率。</p>
        <div className="toolbar"><button disabled={!complete||busy}>查询原始候选</button><button type="button" disabled={busy} onClick={()=>{setSelected(empty());setResult(null);setMessage('');}}>清空原始键</button></div>
      </form>
      {result&&<section aria-label="费率候选诊断" data-testid="rate-reference-result">
        <p data-testid="rate-reference-status">{statuses[result.status]}</p>
        {table(result.exact,'精确原始候选')}
        {table(result.potentialWildcard,'潜在通配候选')}
        <p>以上为来源参考，不是当前工程采用费率；合法零和缺项分别显示，不自动采用。</p>
      </section>}
    </section>}
  </section>;
}
