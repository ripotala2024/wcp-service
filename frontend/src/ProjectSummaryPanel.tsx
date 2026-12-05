import { useEffect, useRef, useState } from 'react';

type Candidate={sectionId:string;sectionName:string;inputRevision:string;calculationState:string;availability:string;
  runId:string|null;configurationId:string;pricePlanVersionId:string|null;ratePlanVersionId:string|null;
  quotaVersion:string|null;resourceVersion:string|null;ruleVersion:string|null;engineVersion:string|null;buildId:string|null;total:string|null};
type Candidates={projectId:string;projectName:string;mode:string;issueAllowed:boolean;sections:Candidate[]};
type Preview={projectId:string;projectName:string;mode:string;issueAllowed:boolean;selectedCount:number;
  unselectedCount:number;selectedSectionTotal:string;members:Candidate[]};
type BatchHeader={batchId:string;projectId:string;projectName:string;mode:string;issueAllowed:boolean;
  selectedCount:number;unselectedCount:number;selectedSectionTotal:string;scopeHash:string;frozenAt:string};
type FrozenMember={order:number;sectionId:string;sectionName:string;runId:string;inputRevision:string;configurationId:string;
  pricePlanVersionId:string;ratePlanVersionId:string;quotaVersion:string;resourceVersion:string;ruleVersion:string;engineVersion:string;buildId:string;total:string};
type Frozen={header:BatchHeader;members:FrozenMember[]};
type History={projectId:string;hasMore:boolean;batches:BatchHeader[]};
type Envelope<T>={data?:T;error?:{code?:string}};
const states:Record<string,string>={READY:'可纳入',NOT_CALCULATED:'尚未核价',STALE:'结果已失效',FAILED:'核价失败',UNSUPPORTED:'当前范围未支持',INCONSISTENT:'结果待核对'};

export function ProjectSummaryPanel({project,headers,onClose}:{project:{id:string;name:string};headers:Record<string,string>;onClose:()=>void}){
  const [snapshot,setSnapshot]=useState<Candidates|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [frozen,setFrozen]=useState<Frozen|null>(null);
  const [history,setHistory]=useState<History|null>(null);
  // Keep the same receipt key after an uncertain response for this exact preview.
  const freezeIntent=useRef<{key:string;commandId:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const running=useRef<AbortController|null>(null);
  const endpoint='/api/v1/projects/'+project.id+'/summary-preview';
  const batches='/api/v1/projects/'+project.id+'/summary-batches';
  async function request<T>(controller:AbortController,body?:object,path=endpoint):Promise<T>{
    const response=await fetch(path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,
      cache:'no-store',signal:controller.signal});
    const envelope=await response.json() as Envelope<T>;
    if(!response.ok||!envelope.data)throw new Error(envelope.error?.code??'HTTP_'+response.status);
    return envelope.data;
  }
  async function perform<T>(body:object|undefined,accept:(value:T)=>void,path=endpoint){
    if(running.current)return;
    const controller=new AbortController();
    running.current=controller;setBusy(true);setMessage('');
    try{
      const result=await request<T>(controller,body,path);
      if(!controller.signal.aborted)accept(result);
    }catch(err){
      if(!controller.signal.aborted)setMessage('操作失败：'+(err instanceof Error?err.message:'UNKNOWN')+'。请核对纳入范围与历史批次；同一冻结操作可重试。');
    }finally{
      if(running.current===controller){running.current=null;setBusy(false);}
    }
  }
  function load(){
    if(running.current)return;
    setSelected([]);setPreview(null);setSnapshot(null);setFrozen(null);setHistory(null);freezeIntent.current=null;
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
    setPreview(null);setMessage('');setFrozen(null);freezeIntent.current=null;
    setSelected(old=>checked?(old.includes(id)?old:[...old,id]):old.filter(v=>v!==id));
  }
  function calculate(){
    if(!snapshot||!selected.length||running.current)return;
    const members=snapshot.sections.filter(row=>selected.includes(row.sectionId))
      .map(row=>({sectionId:row.sectionId,runId:row.runId}));
    if(members.length!==selected.length||members.some(row=>!row.runId))return;
    setPreview(null);setFrozen(null);
    void perform<Preview>({members},value=>{
      if(value.projectId!==project.id||value.mode!=='SYNTHETIC_PREVIEW_ONLY'||value.issueAllowed||
        value.members.length!==members.length||value.members.some((row,i)=>row.sectionId!==members[i].sectionId||row.runId!==members[i].runId))
        throw new Error('INVALID_SUMMARY_SCOPE');
      setPreview(value);
    });
  }
  function acceptFrozen(value:Frozen,expectedId?:string){
    if(value.header.projectId!==project.id||value.header.mode!=='SYNTHETIC_FROZEN_SCOPE'||value.header.issueAllowed||
      (expectedId&&value.header.batchId!==expectedId)||value.members.length!==value.header.selectedCount)
      throw new Error('INVALID_FROZEN_SCOPE');
    setFrozen(value);
  }
  function freeze(){
    if(!preview||running.current)return;
    const members=preview.members.map(row=>({sectionId:row.sectionId,runId:row.runId}));
    const key=JSON.stringify(members);
    if(freezeIntent.current?.key!==key)freezeIntent.current={key,commandId:crypto.randomUUID()};
    const commandId=freezeIntent.current!.commandId;
    setFrozen(null);
    void perform<Frozen>({commandId,members},value=>{
      if(value.members.length!==members.length||value.members.some((m,i)=>m.sectionId!==members[i].sectionId||m.runId!==members[i].runId||m.order!==i+1)||
        value.header.selectedSectionTotal!==preview.selectedSectionTotal)throw new Error('FROZEN_SCOPE_MISMATCH');
      acceptFrozen(value);setHistory(null);
    },batches);
  }
  function readHistory(){
    if(running.current)return;
    setHistory(null);
    void perform<History>(undefined,value=>{
      if(value.projectId!==project.id||value.batches.some(b=>b.projectId!==project.id||b.issueAllowed||b.mode!=='SYNTHETIC_FROZEN_SCOPE'))
        throw new Error('INVALID_FROZEN_HISTORY');
      setHistory(value);
    },batches);
  }
  function openBatch(id:string){
    if(running.current)return;
    setFrozen(null);void perform<Frozen>(undefined,value=>acceptFrozen(value,id),batches+'/'+id);
  }
  async function download(){
    if(!frozen||running.current)return;
    const id=frozen.header.batchId,controller=new AbortController();
    running.current=controller;setBusy(true);setMessage('');
    try{
      const response=await fetch(batches+'/'+id+'/report.xlsx',{headers,cache:'no-store',signal:controller.signal});
      if(!response.ok||!response.headers.get('content-type')?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))
        throw new Error('REPORT_NOT_AVAILABLE');
      const blob=await response.blob();if(controller.signal.aborted)return;
      const url=URL.createObjectURL(blob);
      try{const a=document.createElement('a');a.href=url;a.download='wcp-project-synthetic-'+id+'.xlsx';a.click();}
      finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
    }catch(err){if(!controller.signal.aborted)setMessage('冻结报表导出失败：'+(err instanceof Error?err.message:'UNKNOWN'));}
    finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  return <section className="workbench project-summary" aria-label="项目工程费汇总">
    <header className="wb-header"><div><h2>{project.name}</h2><small>项目级 / 第一部分工程费 · 合成预览</small></div><button onClick={onClose}>关闭项目汇总</button></header>
    <p className="warning">仅汇总明确纳入的单位工程当前有效合成结果；不包含二三部分费用、专项或完整项目总造价；互斥方案尚未建模，不可正式出具。</p>
    {message&&<p role="alert" className="warning">{message}</p>}
    <div className="toolbar"><strong>明确纳入范围</strong><button disabled={busy} onClick={load}>重新读取汇总范围</button>
      <button disabled={busy||!selected.length||!snapshot} onClick={calculate}>预览所选工程费</button>
      <button disabled={busy} onClick={readHistory}>读取历史冻结批次</button>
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
      <p className="message">本预览尚未持久化；如需保留历史，须明确冻结。冻结不代表正式报表或项目总额。</p>
      <button disabled={busy} onClick={freeze}>冻结所选工程费</button>
    </section>}
    {history&&<section aria-label="历史冻结批次"><h3>历史冻结批次</h3>
      {history.hasMore&&<p role="status">仅显示最近100条；历史记录未删除。</p>}
      {!history.batches.length&&<p>暂无冻结批次。</p>}
      <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>批次 ID</th><th>冻结时间</th><th>纳入数</th><th>所选工程费</th><th>操作</th></tr></thead>
      <tbody>{history.batches.map(b=><tr key={b.batchId}><td>{b.batchId}</td><td>{b.frozenAt}</td><td>{b.selectedCount}</td><td>{b.selectedSectionTotal}</td><td><button disabled={busy} onClick={()=>openBatch(b.batchId)}>查看冻结批次 {b.batchId}</button></td></tr>)}</tbody></table></div>
    </section>}
    {frozen&&<section aria-label="冻结工程费报表" className="summary-preview" data-testid="project-frozen-preview">
      <h3>冻结工程费报表（历史快照）</h3>
      <p className="warning">仅研发验证，不可正式出具；冻结历史不随当前核价变化，不是完整项目总造价。</p>
      <p>批次 <span data-testid="project-frozen-id">{frozen.header.batchId}</span> · {frozen.header.frozenAt}</p>
      <p>项目：{frozen.header.projectName} · 范围哈希：{frozen.header.scopeHash}</p>
      <div className="result-strip"><strong>所选工程费合计：</strong><output data-testid="project-frozen-total">{frozen.header.selectedSectionTotal}</output><span>纳入 {frozen.header.selectedCount} 项，未纳入 {frozen.header.unselectedCount} 项</span></div>
      <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>序号</th><th>工程</th><th>工程 ID</th><th>运行 ID</th><th>输入修订</th><th>配置</th><th>价格</th><th>费率</th><th>定额</th><th>资源</th><th>规则</th><th>引擎</th><th>构建</th><th>工程费</th></tr></thead>
      <tbody>{frozen.members.map(m=><tr key={m.sectionId}><td>{m.order}</td><td>{m.sectionName}</td><td>{m.sectionId}</td><td>{m.runId}</td><td>{m.inputRevision}</td><td>{m.configurationId}</td><td>{m.pricePlanVersionId}</td><td>{m.ratePlanVersionId}</td><td>{m.quotaVersion}</td><td>{m.resourceVersion}</td><td>{m.ruleVersion}</td><td>{m.engineVersion}</td><td>{m.buildId}</td><td>{m.total}</td></tr>)}</tbody></table></div>
      <button disabled={busy} onClick={()=>void download()}>导出冻结 Excel</button>
    </section>}
  </section>;
}
