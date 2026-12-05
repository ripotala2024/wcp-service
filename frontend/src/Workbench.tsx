import { useEffect, useState } from 'react';

type Project = { id: string; name: string };
type Section = { id: string; name: string; configurationId: string; inputRevision: string; calculationState: string };
type Config = { id: string; evidenceKind: string; adoptionAllowed: boolean };
type Quota = { id: string; name: string; unit: string; basis: string; sourceRef: string };
type Item = { id: string; quotaId: string; quantity: string | null; adoptedRevision: string };
type Resource = { id: string; itemId: string; name: string; kind: string; unit: string; consumptionPerBasis: string; basePrice: string; adoptedPrice: string | null };
type Fee = { feeCode: string; state: string; value: string | null };
type Inputs = { inputRevision: string; resources: Resource[]; fee: Fee; pricePlanVersionId: string; ratePlanVersionId: string };
type Run = { runId: string; inputRevision: string; status: string; total: string | null; direct: string | null; fee: string | null; ruleVersion: string; engineVersion: string };
type View = { run: Run; current: boolean; calculationState: string };
type Trace = { run: Run; items: { itemId: string; quantity: string; basis: string; factor: string; direct: string; sourceRef: string }[]; resources: { instanceId: string; sourceId: string; consumptionPerBasis: string; amountQuantity: string; adoptedPrice: string; amount: string; sourceRef: string }[]; issues: { code: string; targetId: string }[]; roundingPolicy: string; feeFormula: string };
type Draft = { quantities: Record<string,string>; prices: Record<string,string>; feeState: string; rate: string };
type Change = { type: string; [key: string]: string | null };
type Pending = { kind: string; path: string; method: string; body: string };
type Envelope<T> = { data?: T; error?: { code?: string; runId?: string } };
class ApiError extends Error {
  constructor(readonly status: number, code: string) { super(code); }
}

export function Workbench({ project, headers, onClose }: { project: Project; headers: Record<string,string>; onClose: () => void }) {
  const [sections,setSections]=useState<Section[]>([]);
  const [configs,setConfigs]=useState<Config[]>([]);
  const [sectionName,setSectionName]=useState('');
  const [config,setConfig]=useState('');
  const [section,setSection]=useState<Section|null>(null);
  const [items,setItems]=useState<Item[]>([]);
  const [inputs,setInputs]=useState<Inputs|null>(null);
  const [draft,setDraft]=useState<Draft|null>(null);
  const [quotas,setQuotas]=useState<Quota[]>([]);
  const [search,setSearch]=useState('');
  const [runs,setRuns]=useState<View[]>([]);
  const [trace,setTrace]=useState<Trace|null>(null);
  const [tab,setTab]=useState('book');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState<Pending|null>(null);
  const pp='/api/v1/projects/'+project.id+'/sections';
  const sp=section?'/api/v1/sections/'+section.id:'';
  async function api<T>(path:string,method='GET',body?:string):Promise<T> {
    const res=await fetch(path,{method,headers,body});
    const json=await res.json() as Envelope<T>;
    // A persisted failed calculation is a confirmed result, not a transport failure.
    if(!res.ok && !(res.status===422 && json.error?.code==='CALCULATION_FAILED' && json.data)) throw new ApiError(res.status,json.error?.code??'HTTP_'+res.status);
    if(json.data==null) throw new Error('INVALID_RESPONSE');
    return json.data;
  }
  async function guarded(fn:()=>Promise<void>) {
    setBusy(true); setMessage('');
    try { await fn(); } catch(err) {
      setMessage('未完成：'+(err instanceof Error?err.message:'UNKNOWN')+'。未确认的输入仍保留。');
    } finally { setBusy(false); }
  }
  async function projectLoad() {
    const [s,c]=await Promise.all([api<Section[]>(pp),api<Config[]>('/api/v1/standards/configurations')]);
    setSections(s); setConfigs(c); setConfig(old=>old||c.find(v=>v.adoptionAllowed)?.id||'');
  }
  useEffect(()=>{ void guarded(projectLoad); },[project.id]);
  async function load(id:string) {
    const base='/api/v1/sections/'+id;
    const [s,i,v,h]=await Promise.all([api<Section>(base),api<Item[]>(base+'/items'),api<Inputs>(base+'/inputs'),api<View[]>(base+'/calculations')]);
    if(s.inputRevision!==v.inputRevision) throw new Error('读取期间工程发生变化，请重试');
    const q=await api<Quota[]>('/api/v1/standards/'+s.configurationId+'/quotas');
    setSection(s);setItems(i);setInputs(v);setRuns(h);setQuotas(q);setTrace(null);
    setDraft({quantities:Object.fromEntries(i.map(row=>[row.id,row.quantity??''])),
      prices:Object.fromEntries(v.resources.map(row=>[row.id,row.adoptedPrice??''])),feeState:v.fee.state,rate:v.fee.value??''});
  }
  function changes():Change[] {
    if(!inputs||!draft)return [];
    const result:Change[]=[];
    for(const row of items) {
      const value=draft.quantities[row.id]??'';
      if(value!==(row.quantity??'')) result.push({type:'SET_QUANTITY',itemId:row.id,unit:quotas.find(q=>q.id===row.quotaId)?.unit??'m3',value:value||null});
    }
    for(const row of inputs.resources) {
      const value=draft.prices[row.id]??'';
      if(value!==(row.adoptedPrice??'')) result.push({type:'SET_PRICE',resourceInstanceId:row.id,value:value||null});
    }
    const rate=draft.feeState==='ENABLED'?draft.rate:null;
    if(draft.feeState!==inputs.fee.state||rate!==inputs.fee.value) result.push({type:'SET_RATE',feeCode:inputs.fee.feeCode,state:draft.feeState,value:rate});
    return result;
  }
  const dirty=changes().length>0;
  function leave(action:()=>void) {
    if((dirty||pending)&&!window.confirm('存在未确认输入或命令，确定放弃当前内存草稿？')) return;
    setPending(null); action();
  }
  async function execute(p:Pending) {
    setPending(p);
    try {
      if(p.kind==='create') {
        const created=await api<Section>(p.path,p.method,p.body);
        setPending(null);setSectionName('');await projectLoad();await load(created.id);
      } else if(p.kind==='calculate') {
        const result=await api<Run>(p.path,p.method,p.body);
        setPending(null);await load(resultSection(p.path));setMessage(result.status==='SUCCESS'?'计算完成':'计算失败，已保存诊断');
        setTrace(await api<Trace>('/api/v1/calculations/'+result.runId+'/trace'));
      } else {
        await api<unknown>(p.path,p.method,p.body);
        setPending(null);await load(resultSection(p.path));
        setMessage(p.kind==='save'?'已保存':'已套额');
      }
    } catch(err) {
      // Rejected commands are safe to edit. Network/5xx ambiguity requires exact original retry.
      if(err instanceof ApiError && err.status>=400 && err.status<500) setPending(null);
      throw err;
    }
  }
  function resultSection(path:string) { return path.split('/')[4]; }
  function command(kind:string,path:string,method:string,body:Record<string,unknown>) {
    void guarded(()=>execute({kind,path,method,body:JSON.stringify({...body,commandId:crypto.randomUUID()})}));
  }
  const blocked=busy||pending!==null;
  const editBlocked=blocked||!draft;
  const current=runs.find(v=>v.current);
  return <section className="workbench" aria-label="项目工作台">
    <header className="wb-header"><div><h2>{project.name}</h2><small>单位工程 / 沿海预算 · 合成数据</small></div><button disabled={busy} onClick={()=>leave(onClose)}>关闭工作台</button></header>
    {message&&<p role="status" className="message">{message}</p>}
    {pending&&<p className="warning">命令待确认。请重试原请求，避免重复提交。 <button disabled={busy} onClick={()=>void guarded(()=>execute(pending))}>重试原命令</button></p>}
    <div className="section-bar">
      <label>单位工程 <select value={section?.id??''} disabled={blocked} onChange={ev=>{const id=ev.target.value;leave(()=>{if(id)void guarded(()=>load(id));else{setSection(null);setDraft(null);}});}}>
        <option value="">请选择</option>{sections.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select></label>
      <form onSubmit={ev=>{ev.preventDefault();if(!dirty)command('create',pp,'POST',{name:sectionName,configurationId:config});}}>
        <label>单位工程名称 <input required value={sectionName} onChange={ev=>setSectionName(ev.target.value)} disabled={blocked||dirty}/></label>
        <label>计价配置 <select value={config} disabled={blocked||dirty} onChange={ev=>setConfig(ev.target.value)}>{configs.map(c=><option key={c.id} value={c.id} disabled={!c.adoptionAllowed}>{c.id} · {c.evidenceKind}</option>)}</select></label>
        <button disabled={blocked||dirty||!config}>创建单位工程</button>
      </form>
    </div>
    {section&&inputs&&draft&&<>
      <div className="toolbar"><strong>{section.name}</strong><span>修订 {section.inputRevision}</span><span data-testid="calc-state">{dirty?'未保存 · 结果不可作为当前':section.calculationState}</span>
        <button disabled={blocked||!dirty} onClick={()=>command('save',sp+'/inputs','PATCH',{expectedRevision:section.inputRevision,changes:changes()})}>保存输入</button>
        <button disabled={blocked||dirty} onClick={()=>command('calculate',sp+'/calculations','POST',{expectedRevision:section.inputRevision})}>执行计算</button>
        <button disabled={busy} onClick={()=>leave(()=>void guarded(()=>load(section.id)))}>从数据库重新读取</button>
      </div>
      <nav className="tabs">{[['book','造价书'],['glj','工料机单价'],['fee','施工取费'],['history','计算历史']].map(([id,label])=><button key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}>{label}</button>)}</nav>
      <div className="workspace-grid">
        <div className="sheet">
          {tab==='book'&&<><h3>造价书</h3><table><thead><tr><th>序号</th><th>定额编号</th><th>工程量</th><th>单位</th></tr></thead><tbody>{items.map((i,n)=><tr key={i.id}><td>{n+1}</td><td>{i.quotaId}</td><td><input aria-label={'工程量 '+(n+1)} inputMode="decimal" value={draft.quantities[i.id]??''} disabled={editBlocked} onChange={ev=>setDraft({...draft,quantities:{...draft.quantities,[i.id]:ev.target.value}})}/></td><td>{quotas.find(q=>q.id===i.quotaId)?.unit??'m3'}</td></tr>)}</tbody></table>{items.length===0&&<p>请从右侧定额库套用子目。</p>}</>}
          {tab==='glj'&&<><h3>工料机单价</h3><button disabled={editBlocked} onClick={()=>setDraft({...draft,prices:Object.fromEntries(inputs.resources.map(r=>[r.id,r.basePrice]))})}>采用全部标准基价</button><table><thead><tr><th>子目</th><th>资源</th><th>标准耗量</th><th>单位</th><th>标准基价</th><th>采用价格</th></tr></thead><tbody>{inputs.resources.map(r=><tr key={r.id}><td>{items.findIndex(i=>i.id===r.itemId)+1}</td><td>{r.name}</td><td>{r.consumptionPerBasis}</td><td>{r.unit}</td><td>{r.basePrice}</td><td><input aria-label={'采用价格 '+(items.findIndex(i=>i.id===r.itemId)+1)+' '+r.kind} inputMode="decimal" value={draft.prices[r.id]??''} disabled={editBlocked} onChange={ev=>setDraft({...draft,prices:{...draft.prices,[r.id]:ev.target.value}})}/></td></tr>)}</tbody></table></>}
          {tab==='fee'&&<><h3>施工取费</h3><p>FEE-DEMO（合成演示费用，比例 0—1）</p><label>计取状态 <select value={draft.feeState} disabled={editBlocked} onChange={ev=>setDraft({...draft,feeState:ev.target.value})}><option value="MISSING">缺失</option><option value="ENABLED">计取</option><option value="DISABLED">不计取</option></select></label> <label>费率 <input inputMode="decimal" value={draft.rate} disabled={editBlocked||draft.feeState!=='ENABLED'} onChange={ev=>setDraft({...draft,rate:ev.target.value})}/></label></>}
          {tab==='history'&&<><h3>计算历史</h3><table><thead><tr><th>修订</th><th>运行状态</th><th>有效性</th><th>金额</th><th>操作</th></tr></thead><tbody>{runs.map(v=><tr key={v.run.runId}><td>{v.run.inputRevision}</td><td>{v.run.status}</td><td>{v.current&&!dirty?'当前':'历史'}</td><td>{v.run.total??'—'}</td><td><button disabled={busy} onClick={()=>void guarded(async()=>setTrace(await api<Trace>('/api/v1/calculations/'+v.run.runId+'/trace')))}>查看修订 {v.run.inputRevision} 过程</button></td></tr>)}</tbody></table></>}
        </div>
        <aside className="quota-library"><h3>标准定额库</h3><form onSubmit={ev=>{ev.preventDefault();void guarded(async()=>setQuotas(await api<Quota[]>('/api/v1/standards/'+section.configurationId+'/quotas?q='+encodeURIComponent(search))));}}><label>查额 <input value={search} onChange={ev=>setSearch(ev.target.value)}/></label><button disabled={blocked}>搜索</button></form>{quotas.map(q=><article key={q.id}><strong>{q.id}</strong><p>{q.name} · {q.basis} {q.unit}</p><small>{q.sourceRef}</small><p><button disabled={blocked||dirty} onClick={()=>command('adopt',sp+'/items','POST',{quotaId:q.id,expectedRevision:section.inputRevision})}>套用定额 {q.id}</button></p></article>)}</aside>
      </div>
      <div className="result-strip"><strong>当前有效造价：</strong><output data-testid="current-total">{current&&!dirty?current.run.total:'—'}</output><span>标准 {section.configurationId} · 合成验证，不可出具</span></div>
      {trace&&<section className="trace"><h3>计算过程 · 修订 {trace.run.inputRevision}</h3><p>运行 {trace.run.runId} · {trace.run.engineVersion} · {trace.run.ruleVersion}</p><p>直接费 {trace.run.direct??'—'} / 取费 {trace.run.fee??'—'} / 合计 <output data-testid="trace-total">{trace.run.total??'—'}</output></p><p>{trace.roundingPolicy}；{trace.feeFormula}</p>
      {trace.issues.map((i,n)=><p key={n}>{i.code}：{i.targetId}</p>)}
      <table><thead><tr><th>定额来源</th><th>工程量</th><th>基数</th><th>倍率</th><th>直接费</th></tr></thead><tbody>{trace.items.map(i=><tr key={i.itemId}><td>{i.sourceRef}</td><td>{i.quantity??'—'}</td><td>{i.basis}</td><td>{i.factor??'—'}</td><td>{i.direct??'—'}</td></tr>)}</tbody></table>
      <table><thead><tr><th>资源来源</th><th>耗量</th><th>实际消耗</th><th>采用价</th><th>金额</th></tr></thead><tbody>{trace.resources.map(r=><tr key={r.instanceId}><td>{r.sourceId}</td><td>{r.consumptionPerBasis}</td><td>{r.amountQuantity??'—'}</td><td>{r.adoptedPrice??'—'}</td><td>{r.amount??'—'}</td></tr>)}</tbody></table></section>}
    </>}
  </section>;
}
