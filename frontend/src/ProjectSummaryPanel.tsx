import { useEffect, useRef, useState } from 'react';

type Candidate={sectionId:string;sectionName:string;inputRevision:string;calculationState:string;availability:string;
  runId:string|null;configurationId:string;pricePlanVersionId:string|null;ratePlanVersionId:string|null;
  ruleVersion:string|null;engineVersion:string|null;buildId:string|null;total:string|null};
type Candidates={projectId:string;projectName:string;mode:string;issueAllowed:boolean;sections:Candidate[]};
type Preview={projectId:string;projectName:string;mode:string;issueAllowed:boolean;selectedCount:number;
  unselectedCount:number;selectedSectionTotal:string;members:Candidate[]};
type Envelope<T>={data?:T;error?:{code?:string}};
const states:Record<string,string>={READY:'可纳入',NOT_CALCULATED:'尚未核价',STALE:'结果已失效',FAILED:'核价失败',UNSUPPORTED:'当前范围未支持',INCONSISTENT:'结果待核对'};

export function ProjectSummaryPanel({project,headers,onClose}:{project:{id:string;name:string};headers:Record<string,string>;onClose:()=>void}){
  const [snapshot,setSnapshot]=useState<Candidates|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const running=useRef<AbortController|null>(null);
  const endpoint='/api/v1/projects/'+project.id+'/summary-preview';
  async function request<T>(controller:AbortController,body?:object):Promise<T>{
    const response=await fetch(endpoint,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,
      cache:'no-store',signal:controller.signal});
    const envelope=await response.json() as Envelope<T>;
    if(!response.ok||!envelope.data)throw new Error(envelope.error?.code??'HTTP_'+response.status);
    return envelope.data;
  }
  async function perform<T>(body:object|undefined,accept:(value:T)=>void){
    if(running.current)return;
    const controller=new AbortController();
    running.current=controller;setBusy(true);setMessage('');
    try{
      const result=await request<T>(controller,body);
      if(!controller.signal.aborted)accept(result);
    }catch(err){
      if(!controller.signal.aborted)setMessage('读取或预览失败：'+(err instanceof Error?err.message:'UNKNOWN')+'。请重新读取并核对纳入范围。');
    }finally{
      if(running.current===controller){running.current=null;setBusy(false);}
    }
  }
  function load(){
    if(running.current)return;
    setSelected([]);setPreview(null);setSnapshot(null);
    void perform<Candidates>(undefined,value=>{
      if(value.projectId!==project.id||value.mode!=='SYNTHETIC_PREVIEW_ONLY'||value.issueAllowed)throw new Error('INVALID_SUMMARY_SCOPE');
      setSnapshot(value);
    });
  }
  useEffect(()=>{
    load();
    return()=>{running.current?.abort();running.current=null;};
  },[project.id]);

  function toggle(id:string,checked:boolean){
    if(running.current)return;
    setPreview(null);setMessage('');
    setSelected(old=>checked?(old.includes(id)?old:[...old,id]):old.filter(v=>v!==id));
  }
  function calculate(){
    if(!snapshot||!selected.length||running.current)return;
    const members=snapshot.sections.filter(row=>selected.includes(row.sectionId))
      .map(row=>({sectionId:row.sectionId,runId:row.runId}));
    if(members.length!==selected.length||members.some(row=>!row.runId))return;
    setPreview(null);
    void perform<Preview>({members},value=>{
      if(value.projectId!==project.id||value.mode!=='SYNTHETIC_PREVIEW_ONLY'||value.issueAllowed||
        value.members.length!==members.length||value.members.some((row,i)=>row.sectionId!==members[i].sectionId||row.runId!==members[i].runId))
        throw new Error('INVALID_SUMMARY_SCOPE');
      setPreview(value);
    });
  }
  return <section className="workbench project-summary" aria-label="项目工程费汇总">
    <header className="wb-header"><div><h2>{project.name}</h2><small>项目级 / 第一部分工程费 · 合成预览</small></div><button onClick={onClose}>关闭项目汇总</button></header>
    <p className="warning">仅汇总明确纳入的单位工程当前有效合成结果；不包含二三部分费用、专项或完整项目总造价；互斥方案尚未建模，不可正式出具。</p>
    {message&&<p role="alert" className="warning">{message}</p>}
    <div className="toolbar"><strong>明确纳入范围</strong><button disabled={busy} onClick={load}>重新读取汇总范围</button>
      <button disabled={busy||!selected.length||!snapshot} onClick={calculate}>预览所选工程费</button>
      <span aria-live="polite">已选 {selected.length} / {snapshot?.sections.length??0} 个单位工程</span>
    </div>
    {busy&&<p role="status" className="message">正在读取工程结果…</p>}
    {snapshot&&<div className="grid-scroll summary-grid"><table className="cost-grid"><thead><tr><th>纳入</th><th>单位工程</th><th>修订</th><th>状态</th><th className="numeric">当前工程费</th></tr></thead>
      <tbody>{snapshot.sections.map(row=><tr key={row.sectionId}><td><input type="checkbox" aria-label={'纳入 '+row.sectionName} checked={selected.includes(row.sectionId)}
        disabled={busy||row.availability!=='READY'||!row.runId} onChange={e=>toggle(row.sectionId,e.target.checked)}/></td>
        <td>{row.sectionName}</td><td>{row.inputRevision}</td><td>{states[row.availability]??'不可纳入'}</td><td className="numeric">{row.total??'—'}</td></tr>)}</tbody>
    </table>{!snapshot.sections.length&&<p className="empty-grid">此项目尚无单位工程。</p>}</div>}
    {preview&&<section aria-label="所选工程费预览" className="summary-preview">
      <div className="result-strip"><strong>所选单位工程费合计：</strong><output data-testid="project-summary-total">{preview.selectedSectionTotal}</output>
      <span>纳入 {preview.selectedCount} 项，未纳入 {preview.unselectedCount} 项；仅本次读取快照</span></div>
      <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>单位工程</th><th>修订</th><th>运行 ID</th><th>规则版本</th><th className="numeric">工程费</th></tr></thead>
        <tbody>{preview.members.map(row=><tr key={row.sectionId}><td>{row.sectionName}</td><td>{row.inputRevision}</td><td>{row.runId}</td><td>{row.ruleVersion}</td><td className="numeric">{row.total}</td></tr>)}</tbody></table></div>
      <p className="message">结果只反映服务器本次读取时点；未持久化项目计算批次，不能作为正式报表或项目总额。</p>
    </section>}
  </section>;
}
