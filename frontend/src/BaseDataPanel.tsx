import {useEffect,useState} from 'react';

type Config={
  id:string;profileCode:string;revisionCode:string;professional:'COASTAL';stage:'BUDGET';
  evidenceKind:'SYNTHETIC'|'REFERENCE_ONLY';adoptionAllowed:boolean;calculationAllowed:false;sourceRef:string;
  quotaVersion:string|null;resourceVersion:string|null;ruleVersion:string|null;
};
type State={status:'loading'}|{status:'error';message:string}|{status:'ready';rows:Config[]};
const bounded=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length>0&&value.length<=max;
function configurations(raw:unknown):Config[]{
  const invalid=()=>new Error('INVALID_CONFIGURATION_CATALOG');
  if(!Array.isArray(raw)||raw.length>100)throw invalid();
  const ids=new Set<string>(),versions=new Set<string>(),result:Config[]=[];
  for(const value of raw){
    if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
    const v=value as Record<string,unknown>;
    if(!bounded(v.id,80)||ids.has(v.id)||!bounded(v.profileCode,80)||!bounded(v.revisionCode,32)||
      v.professional!=='COASTAL'||v.stage!=='BUDGET'||(v.evidenceKind!=='SYNTHETIC'&&v.evidenceKind!=='REFERENCE_ONLY')||
      typeof v.adoptionAllowed!=='boolean'||v.calculationAllowed!==false||!bounded(v.sourceRef,255))throw invalid();
    const key=JSON.stringify([v.profileCode,v.revisionCode]);if(versions.has(key))throw invalid();
    const version=(x:unknown)=>{if(x==null)return null;if(!bounded(x,80))throw invalid();return x;};
    const quotaVersion=version(v.quotaVersion),resourceVersion=version(v.resourceVersion),ruleVersion=version(v.ruleVersion);
    if(v.adoptionAllowed&&(v.evidenceKind!=='SYNTHETIC'||!quotaVersion||!resourceVersion||!ruleVersion))throw invalid();
    ids.add(v.id);versions.add(key);
    result.push({id:v.id,profileCode:v.profileCode,revisionCode:v.revisionCode,professional:v.professional,
      stage:v.stage,evidenceKind:v.evidenceKind,adoptionAllowed:v.adoptionAllowed,calculationAllowed:false,
      sourceRef:v.sourceRef,quotaVersion,resourceVersion,ruleVersion});
  }
  return result;
}

/** Read the actual existing candidate configuration catalog; never enable it. */
export function BaseDataPanel({headers,onClose}:{headers:Record<string,string>;onClose:()=>void}){
  const [state,setState]=useState<State>({status:'loading'});
  const [attempt,setAttempt]=useState(0);
  const token=headers['X-Access-Token'],tenant=headers['X-Tenant-Id'];
  useEffect(()=>{
    const controller=new AbortController();
    const read=async()=>{
      setState({status:'loading'});
      try{
        const response=await fetch('/api/v1/standards/configurations',{headers,cache:'no-store',signal:controller.signal});
        if(!response.ok)throw new Error('CONFIGURATION_READ_FAILED');
        const body:unknown=await response.json();
        if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('INVALID_CONFIGURATION_CATALOG');
        const envelope=body as Record<string,unknown>;
        if(envelope.success===false)throw new Error('CONFIGURATION_READ_FAILED');
        const rows=configurations(envelope.data);
        if(!controller.signal.aborted)setState({status:'ready',rows});
      }catch(e){
        if(!controller.signal.aborted)setState({status:'error',message:e instanceof Error&&e.message==='INVALID_CONFIGURATION_CATALOG'?
          '计价配置目录版本或放行标记不一致，已拒绝显示。':'读取计价配置失败，请重试。'});
      }
    };
    void read();return()=>controller.abort();
  },[token,tenant,attempt]);
  return <section className="workbench project-summary base-data-panel" aria-label="基础数据中心">
    <header className="wb-header"><div><h2>基础数据中心</h2><small>计价配置 · 固定版本查询 · 只读</small></div><button type="button" onClick={onClose}>关闭基础数据中心</button></header>
    <p className="warning">仅展示当前已登记的沿海预算研发配置和来源线索。合成配置可供研发工程使用；所有行业计算均未放行。没有实际启用版本时不将参考记录当作可采用数据。</p>
    <div className="toolbar"><button type="button" disabled={state.status==='loading'} onClick={()=>{setState({status:'loading'});setAttempt(n=>n+1);}}>重新读取计价配置</button>
      {state.status==='ready'&&<span data-testid="configuration-count" aria-live="polite">已读取 {state.rows.length} 项计价配置</span>}
    </div>
    {state.status==='loading'&&<p role="status" className="message">正在读取计价配置…</p>}
    {state.status==='error'&&<p role="alert" className="warning">{state.message}</p>}
    {state.status==='ready'&&<>
      {state.rows.length===0?<p className="empty-grid" role="status">暂无已登记计价配置。</p>:<div className="grid-scroll"><table className="cost-grid" aria-label="计价配置版本目录">
        <thead><tr><th scope="col">配置 ID / 依据</th><th scope="col">数据修订</th><th scope="col">专业 / 阶段</th><th scope="col">证据类型</th><th scope="col">组件版本</th><th scope="col">采用及计算边界</th><th scope="col">来源定位</th></tr></thead>
        <tbody>{state.rows.map(row=><tr key={row.id} data-testid="configuration-row" data-config-id={row.id}>
          <td><strong>{row.id}</strong><small>{row.profileCode}</small></td><td>{row.revisionCode}</td><td>沿海 / 预算</td>
          <td>{row.evidenceKind==='SYNTHETIC'?'SYNTHETIC · 合成研发':'REFERENCE_ONLY · 来源参考'}</td>
          <td className="configuration-components"><span>定额：{row.quotaVersion??'未绑定'}</span><span>资源：{row.resourceVersion??'未绑定'}</span><span>规则：{row.ruleVersion??'未绑定'}</span></td>
          <td><span data-testid="configuration-adoption">{row.adoptionAllowed?'仅合成工程可采用':'不可采用'}</span><small data-testid="configuration-calculation">行业计算未放行</small></td>
          <td className="configuration-source">{row.sourceRef}</td>
        </tr>)}</tbody>
      </table></div>}
      <p className="message">当前仅支持配置版本查询。费率原始候选与普通定额参考可从既有只读入口核对；实际标准包导入、启用、工程类型、调整类型、行业精度及适用性规则待授权和核定，不提供虚假的导入或启用按钮。</p>
    </>}
  </section>;
}
