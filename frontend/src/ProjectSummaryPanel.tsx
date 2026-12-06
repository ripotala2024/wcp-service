import { useEffect, useRef, useState } from 'react';
import {ProjectFeeReferencePreview} from './ProjectFeeReferencePreview';
import type {Identity} from './localDraft';
import {freezeKey,parseFreeze,sameFreeze,withFreezeLock} from './summaryFreezeJournal';
import type {FreezeIntent,FreezeMember} from './summaryFreezeJournal';
import {useConfirmation} from './ConfirmationDialog';
import {downloadScope,verifiedSyntheticDownload,saveVerifiedDownload,XLSX_MIME,ZIP_MIME} from './verifiedDownload';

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

export function ProjectSummaryPanel({project,identity,headers,onClose}:{project:{id:string;name:string};identity:Identity;headers:Record<string,string>;onClose:()=>void}){
  const [snapshot,setSnapshot]=useState<Candidates|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [frozen,setFrozen]=useState<Frozen|null>(null);
  const [history,setHistory]=useState<History|null>(null);
  const [selectedReports,setSelectedReports]=useState<string[]>([]);
  const key=freezeKey(identity,project.id);
  const [pending,setPending]=useState<FreezeIntent|null>(null);
  const [journalError,setJournalError]=useState(false);
  const confirmation=useConfirmation();
  const completed=useRef<FreezeIntent|null>(null);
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
    setSelected([]);setPreview(null);setSnapshot(null);setFrozen(null);setHistory(null);setSelectedReports([]);completed.current=null;
    void perform<Candidates>(undefined,value=>{
      if(value.projectId!==project.id||value.mode!=='SYNTHETIC_PREVIEW_ONLY'||value.issueAllowed)throw new Error('INVALID_SUMMARY_SCOPE');
      setSnapshot(value);
    });
  }
  function refreshJournal(){
    try{setPending(parseFreeze(localStorage.getItem(key)));setJournalError(false);}
    catch{setPending(null);setJournalError(true);}
  }
  useEffect(()=>{
    refreshJournal();load();
    const sync=(e:StorageEvent)=>{if(e.key===key||e.key===null)refreshJournal();};
    window.addEventListener('storage',sync);
    return()=>{window.removeEventListener('storage',sync);running.current?.abort();running.current=null;};
  },[key]);

  function toggle(id:string,checked:boolean){
    if(running.current)return;
    setPreview(null);setMessage('');setFrozen(null);completed.current=null;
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
  async function submitFreeze(members:FreezeMember[],retry:FreezeIntent|null,expectedTotal?:string){
    if(running.current)return;
    const controller=new AbortController();running.current=controller;setBusy(true);setMessage('');setFrozen(null);
    try{
      await withFreezeLock(key,async()=>{
        if(controller.signal.aborted)return;
        const existing=parseFreeze(localStorage.getItem(key));
        let intent:FreezeIntent;
        if(retry){
          if(!existing||!sameFreeze(existing,retry))throw new Error('FREEZE_JOURNAL_CHANGED');
          intent=existing;
        }else{
          if(existing)throw new Error('FREEZE_PENDING_RECOVERY_REQUIRED');
          intent={commandId:crypto.randomUUID(),members};
          const raw=JSON.stringify(intent);
          if(!parseFreeze(raw))throw new Error('INVALID_FREEZE_JOURNAL');
          // Durable intent first; a storage failure must not send a new command.
          localStorage.setItem(key,raw);
          const written=parseFreeze(localStorage.getItem(key));
          if(!written||!sameFreeze(written,intent))throw new Error('FREEZE_JOURNAL_CHANGED');
        }
        setPending(intent);setJournalError(false);
        const value=await request<Frozen>(controller,intent,batches);
        if(controller.signal.aborted)return;
        if(value.members.length!==intent.members.length||value.members.some((m,i)=>m.sectionId!==intent.members[i].sectionId||m.runId!==intent.members[i].runId||m.order!==i+1)||
          (expectedTotal!==undefined&&value.header.selectedSectionTotal!==expectedTotal))throw new Error('FROZEN_SCOPE_MISMATCH');
        const stored=parseFreeze(localStorage.getItem(key));
        if(!stored||!sameFreeze(stored,intent))throw new Error('FREEZE_JOURNAL_CHANGED');
        acceptFrozen(value);
        localStorage.removeItem(key);completed.current=intent;setPending(null);setHistory(null);
      });
    }catch(err){
      if(!controller.signal.aborted){
        refreshJournal();
        setMessage('冻结未确认：'+(err instanceof Error?err.message:'UNKNOWN')+'。如有待确认记录，请原样重试或核对历史；未自动创建新命令。');
      }
    }finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  function freeze(){
    if(!preview||pending||journalError||running.current)return;
    const members=preview.members.flatMap(row=>row.runId?[{sectionId:row.sectionId,runId:row.runId}]:[]);
    if(members.length!==preview.members.length)return;
    if(completed.current&&JSON.stringify(completed.current.members)===JSON.stringify(members))return;
    void submitFreeze(members,null,preview.selectedSectionTotal);
  }
  function discardJournal(){
    if(running.current)return;
    let raw:string|null;
    try{raw=localStorage.getItem(key);}catch{setMessage('本地记录不可访问；不能安全创建新冻结命令。');return;}
    if(raw===null){refreshJournal();return;}
    confirmation.ask({title:'清除待确认冻结记录？',message:'服务端可能已创建批次。请先核对历史；此操作仅清除当前浏览器的重试记录，不撤销、不删除服务器批次，也不能保证重新冻结不会产生另一个批次。',confirmLabel:'仅清除本地记录',danger:true,onConfirm:()=>{
      if(running.current)return;
      const controller=new AbortController();running.current=controller;setBusy(true);
      void withFreezeLock(key,async()=>{
        if(controller.signal.aborted)return;
        if(localStorage.getItem(key)!==raw)throw new Error('FREEZE_JOURNAL_CHANGED');
        localStorage.removeItem(key);
        setMessage('已清除本地重试记录；服务器历史批次未变更。');
      }).catch(e=>{if(!controller.signal.aborted)setMessage('未清除：'+(e instanceof Error?e.message:'UNKNOWN'));})
        .finally(()=>{if(running.current===controller){refreshJournal();running.current=null;setBusy(false);}});
    }});
  }
  function readHistory(){
    if(running.current)return;
    setHistory(null);setSelectedReports([]);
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
  type ArchiveIntent={kind:'sections'|'frozen';members:FreezeMember[];batchIds:string[];labels:string[]};
  function archiveIntent(kind:'sections'|'frozen'):ArchiveIntent|null{
    if(kind==='sections'){
      if(!preview||preview.members.length<1||preview.members.length>20||
        preview.members.some(m=>m.availability!=='READY'||!m.runId))return null;
      return {kind,members:preview.members.map(m=>({sectionId:m.sectionId,runId:m.runId!})),batchIds:[],
        labels:preview.members.map((m,i)=>(i+1)+'. '+m.sectionName+' · 修订 '+m.inputRevision+' · 运行 '+m.runId)};
    }
    if(!history||selectedReports.length<1||selectedReports.length>20||
      new Set(selectedReports).size!==selectedReports.length||selectedReports.some(id=>!history.batches.some(b=>b.batchId===id)))return null;
    return {kind,members:[],batchIds:[...selectedReports],labels:selectedReports.map((id,i)=>{
      const b=history.batches.find(row=>row.batchId===id)!;
      return (i+1)+'. 批次 '+id+' · '+b.frozenAt+' · '+b.selectedCount+' 个工程';
    })};
  }
  const archiveIntents=useRef<{sections:ArchiveIntent|null;frozen:ArchiveIntent|null}>({sections:null,frozen:null});
  archiveIntents.current={sections:archiveIntent('sections'),frozen:archiveIntent('frozen')};
  function reviewArchive(kind:'sections'|'frozen'){
    if(running.current||confirmation.isOpen)return;
    const intent=archiveIntents.current[kind];
    if(!intent)return;
    confirmation.ask({title:'核对批量报表导出范围',confirmLabel:'确认下载研发报表',
      message:kind==='sections'?'本次按下列顺序导出 '+intent.members.length+' 份单位工程计算明细。服务端将重新核对全部授权和当前有效运行；任一工程失效则整包拒绝。仅研发验证，不可正式出具。':'本次按下列选择顺序导出 '+intent.batchIds.length+' 份冻结历史报表。各批次独立输出，不重算、不合并、不重复计总。服务端将重新核对权限与批次。仅研发验证，不可正式出具。',
      items:intent.labels,onConfirm:()=>{
        if(JSON.stringify(archiveIntents.current[kind])!==JSON.stringify(intent)){
          setMessage('导出范围已变化，请重新核对。');return;
        }
        void downloadArchive(intent);
      }});
  }
  async function downloadArchive(intent:ArchiveIntent){
    if(running.current)return;
    const {kind,members,batchIds}=intent;
    const body=kind==='sections'?{members}:{batchIds};
    const controller=new AbortController();running.current=controller;setBusy(true);setMessage('');
    const path='/api/v1/projects/'+project.id+(kind==='sections'?'/section-reports.zip':'/summary-reports.zip');
    try{
      const response=await fetch(path,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',signal:controller.signal});
      if(!response.ok){
        const error=await response.json().catch(()=>null) as {error?:{code?:string}}|null;
        throw new Error(error?.error?.code??'HTTP_'+response.status);
      }
      const filename=kind==='sections'?'wcp-section-reports-synthetic.zip':'wcp-frozen-summary-reports-synthetic.zip';
      const scope=await downloadScope(kind==='sections'?'SECTION_ZIP':'FROZEN_ZIP',[project.id,...(kind==='sections'?members.flatMap(m=>[m.sectionId,m.runId]):batchIds)]);
      const blob=await verifiedSyntheticDownload(response,filename,ZIP_MIME,scope,controller.signal);
      if(!controller.signal.aborted)saveVerifiedDownload(blob,filename);
    }catch(e){if(!controller.signal.aborted){setMessage('批量下载失败：'+(e instanceof Error?e.message:'UNKNOWN')+'。未返回部分文件。请核对范围及结果版本。');if(kind==='sections'){setPreview(null);completed.current=null;}}}
    finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  async function download(){
    if(!frozen||running.current)return;
    const selected=frozen.header,id=selected.batchId,controller=new AbortController();
    running.current=controller;setBusy(true);setMessage('');
    try{
      const response=await fetch(batches+'/'+id+'/report.xlsx',{headers,cache:'no-store',signal:controller.signal});
      const filename='wcp-project-synthetic-'+id+'.xlsx';
      const scope=await downloadScope('FROZEN_XLSX',[project.id,id,selected.scopeHash]);
      const blob=await verifiedSyntheticDownload(response,filename,XLSX_MIME,scope,controller.signal);
      if(!controller.signal.aborted)saveVerifiedDownload(blob,filename);
    }catch(err){if(!controller.signal.aborted)setMessage('冻结报表导出失败：'+(err instanceof Error?err.message:'UNKNOWN'));}
    finally{if(running.current===controller){running.current=null;setBusy(false);}}
  }
  return <section className="workbench project-summary" aria-label="项目工程费汇总">
    <header className="wb-header"><div><h2>{project.name}</h2><small>项目级 / 第一部分工程费 · 合成预览</small></div><button onClick={onClose}>关闭项目汇总</button></header>
    <p className="warning">仅汇总明确纳入的单位工程当前有效合成结果；不包含二三部分费用、专项或完整项目总造价；互斥方案尚未建模，不可正式出具。</p>
    {message&&<p role="alert" className="warning">{message}</p>}
    {journalError&&<p role="alert" className="warning">本地冻结记录损坏或不可访问；新冻结已阻断。请核对历史再处理本地记录。</p>}
    {pending&&<section aria-label="待确认冻结记录" className="summary-preview">
      <h3>待确认冻结记录</h3><p>命令 {pending.commandId} · {pending.members.length} 个单位工程。重新读取或关闭页面不会丢弃；仅按原顺序及运行 ID 重试，不自动提交。</p>
      <ol>{pending.members.map(m=><li key={m.sectionId}>{snapshot?.sections.find(s=>s.sectionId===m.sectionId)?.sectionName??m.sectionId} · 运行 {m.runId}</li>)}</ol>
      <button disabled={busy} onClick={()=>void submitFreeze(pending.members,pending)}>原样重试待确认冻结</button>
    </section>}
    {(pending||journalError)&&<button disabled={busy||confirmation.isOpen} onClick={discardJournal}>处理本地冻结记录</button>}
    {confirmation.element}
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
    {snapshot&&snapshot.sections.some(row=>row.availability!=='READY')&&<p data-testid="summary-ineligible-note" className="warning" role="status">有 {snapshot.sections.filter(row=>row.availability!=='READY').length} 个单位工程尚无可纳入的有效结果，不能纳入本次汇总或当前工程报表。请返回相应工程完成核价；这不影响已授权历史冻结报表。</p>}
    {preview&&<section aria-label="所选工程费预览" className="summary-preview">
      <div className="result-strip"><strong>所选单位工程费合计：</strong><output data-testid="project-summary-total">{preview.selectedSectionTotal}</output>
      <span>纳入 {preview.selectedCount} 项，未纳入 {preview.unselectedCount} 项；仅本次读取快照</span></div>
      <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>单位工程</th><th>修订</th><th>运行 ID</th><th>规则版本</th><th className="numeric">工程费</th></tr></thead>
        <tbody>{preview.members.map(row=><tr key={row.sectionId}><td>{row.sectionName}</td><td>{row.inputRevision}</td><td>{row.runId}</td><td>{row.ruleVersion}</td><td className="numeric">{row.total}</td></tr>)}</tbody></table></div>
      <p className="message">本预览尚未持久化；如需保留历史，须明确冻结。冻结不代表正式报表或项目总额。</p>
      <div className="toolbar">
        <button disabled={busy||!!pending||journalError||(completed.current!==null&&JSON.stringify(completed.current.members)===JSON.stringify(preview.members.map(m=>({sectionId:m.sectionId,runId:m.runId}))))} onClick={freeze}>冻结所选工程费</button>
        <button disabled={busy||preview.members.length>20} onClick={()=>reviewArchive('sections')}>下载所选单位工程 Excel 包</button>
      </div>
      <p className="message">单位工程包：仅当前有效运行，每份独立 Excel，最多20份；非正式出具。{preview.members.length>20?'请缩小纳入范围后重新预览。':''}</p>
    </section>}
    {history&&<section aria-label="历史冻结批次"><h3>历史冻结批次</h3>
      {history.hasMore&&<p role="status">仅显示最近100条；历史记录未删除。</p>}
      {!history.batches.length&&<p>暂无冻结批次。</p>}
      <div className="grid-scroll"><table className="cost-grid"><thead><tr><th>选择</th><th>批次 ID</th><th>冻结时间</th><th>纳入数</th><th>所选工程费</th><th>操作</th></tr></thead>
      <tbody>{history.batches.map(b=><tr key={b.batchId}><td><input type="checkbox" aria-label={'选择报表批次 '+b.batchId}
        checked={selectedReports.includes(b.batchId)} disabled={busy||(!selectedReports.includes(b.batchId)&&selectedReports.length>=20)}
        onChange={e=>setSelectedReports(old=>e.target.checked?[...old,b.batchId]:old.filter(id=>id!==b.batchId))}/></td><td>{b.batchId}</td><td>{b.frozenAt}</td><td>{b.selectedCount}</td><td>{b.selectedSectionTotal}</td><td><button disabled={busy} onClick={()=>openBatch(b.batchId)}>查看冻结批次 {b.batchId}</button></td></tr>)}</tbody></table></div>
      <div className="toolbar"><span aria-live="polite">已选 {selectedReports.length} / 20 份历史报表</span>
        <button disabled={busy||selectedReports.length===0} onClick={()=>reviewArchive('frozen')}>下载所选冻结报表 Excel 包</button>
        <button disabled={busy||selectedReports.length===0} onClick={()=>setSelectedReports([])}>清空报表选择</button></div>
      <p className="message">历史批次分别输出，不合并、不重复计总；读取新历史时清空选择。</p>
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
      <ProjectFeeReferencePreview key={frozen.header.batchId} header={frozen.header} headers={headers} disabled={busy}/>
    </section>}
  </section>;
}
