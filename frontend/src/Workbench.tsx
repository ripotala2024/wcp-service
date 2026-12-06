import { XSReferencePreview } from './XSReferencePreview';
import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import { useConfirmation } from './ConfirmationDialog';
import { ProfessionalBookGrid, ProfessionalPriceGrid, ProfessionalFeeGrid } from './ProfessionalBookGrid';
import { ProfessionalBookTree } from './ProfessionalBookTree';
import {readCurrentBookDetail,checkCurrentSectionReport} from './currentBookDetail';
import {ReportWorkspace} from './ReportWorkspace';
import {isDecimalDraft,isOptionalDecimalDraft,isFractionDraft,DECIMAL_DRAFT_HINT,FRACTION_DRAFT_HINT} from './decimalDraft';
import {draftKey,readJournal,writeJournal,validXs,xsFromChange,xsEqual,xsChange,xsText} from './localDraft';
import {createJournalLease} from './journalLease';
import {createServerEditLease} from './serverEditLease';
import {authorizedSectionList} from './sectionList';
import type {SectionSummary} from './sectionList';
import {downloadScope,verifiedSyntheticDownload,saveVerifiedDownload,XLSX_MIME} from './verifiedDownload';
import type {ServerLeaseState,LeaseProof} from './serverEditLease';
import type {Change,Journal,Identity,XsFactors} from './localDraft';

type Project = { id: string; name: string };
type Section = SectionSummary;
type Config = { id: string; evidenceKind: string; adoptionAllowed: boolean };
type Quota = { id: string; name: string; unit: string; basis: string; sourceRef: string };
type Item = { id: string; quotaId: string; quantity: string | null; adoptedRevision: string };
type Resource = { id: string; itemId: string; resourceId:string; lineId:string; name: string; kind: string; unit: string; consumptionPerBasis: string; basePrice: string; adoptedPrice: string | null };
type Fee = { feeCode: string; state: string; value: string | null };
type XsInput={itemId:string;adoptedRevision:string;ruleVersion:string;factors:XsFactors};
type FrozenXs=XsInput&{resources:{instanceId:string;originalConsumption:string;multiplier:string;effectiveConsumption:string}[]};
type Inputs = { sectionId:string; configurationId:string; inputRevision: string; resources: Resource[]; fee: Fee; pricePlanVersionId: string; ratePlanVersionId: string; adjustments:XsInput[] };
type Run = { runId: string; sectionId:string; configurationId:string; pricePlanVersionId:string; ratePlanVersionId:string; inputRevision: string; status: string; total: string | null; direct: string | null; fee: string | null; ruleVersion: string; engineVersion: string };
type View = { run: Run; current: boolean; calculationState: string };
type Trace = { run: Run; items: { itemId: string; quotaId:string; unit:string; quantity: string; basis: string; factor: string; direct: string; sourceRef: string }[]; resources: { itemId:string; instanceId: string; sourceId: string; consumptionPerBasis: string; amountQuantity: string; adoptedPrice: string; amount: string; sourceRef: string }[]; issues: { code: string; targetId: string }[]; roundingPolicy: string; feeFormula: string; adjustments:FrozenXs[] };
type Draft = { quantities: Record<string,string>; prices: Record<string,string>; feeState: string; rate: string; xs:Record<string,XsFactors> };
type Pending = { kind: string; path: string; method: string; body: string };
type Envelope<T> = { data?: T; error?: { code?: string; runId?: string } };
const AUTO_SAVE_DELAY=1500;
function autoEligible(delta:Change[]) {
  return delta.length>0&&delta.length<=100&&delta.every(c=>
    c.type==='SET_XS'?(c.state==='ENABLED'?xsFromChange(c)!==null:c.state==='DISABLED'):
    c.type==='SET_RATE'?(c.state==='ENABLED'?typeof c.value==='string'&&isFractionDraft(c.value):c.value===null):
    c.value===null||(typeof c.value==='string'&&isDecimalDraft(c.value)));
}
function FrozenXsDetails({adjustments}:{adjustments:FrozenXs[]}){
  return <>{adjustments.length>0&&<section aria-label="冻结换算追溯"><h4>冻结换算追溯</h4>{adjustments.map(a=><div key={a.itemId}><p>{a.itemId} · {a.ruleVersion} · 采用修订 {a.adoptedRevision} · {xsText(a.factors)}</p>
        <table><thead><tr><th>资源实例</th><th>原耗量</th><th>倍率</th><th>有效耗量</th></tr></thead><tbody>{a.resources.map(row=><tr key={row.instanceId}><td>{row.instanceId}</td><td>{row.originalConsumption}</td><td>{row.multiplier}</td><td>{row.effectiveConsumption}</td></tr>)}</tbody></table></div>)}</section>}</>;
}
class ApiError extends Error {
  constructor(readonly status: number, code: string) { super(code); }
}

export type WorkbenchHandle = {requestSessionExit:(action:()=>void)=>void;requestNavigationExit:(action:()=>void)=>void};
export function Workbench({ project, identity, headers, onClose, initialSectionId, ref }: { project: Project; identity:Identity; headers: Record<string,string>; onClose: () => void; initialSectionId?:string|null; ref?:Ref<WorkbenchHandle> }) {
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
  const [libraryMatches,setLibraryMatches]=useState<Quota[]>([]);
  const [selectedItemId,setSelectedItemId]=useState<string|null>(null);
  const [bookMode,setBookMode]=useState<'accessible'|'professional'|'tree'>('accessible');
  const [feeMode,setFeeMode]=useState<'accessible'|'professional'>('accessible');
  const [priceMode,setPriceMode]=useState<'accessible'|'professional'>('accessible');
  const [selectedResourceId,setSelectedResourceId]=useState<string|null>(null);
  const [runs,setRuns]=useState<View[]>([]);
  const [trace,setTrace]=useState<Trace|null>(null);
  // Keep current-column evidence separate from the user-selected historical trace.
  const [currentDetail,setCurrentDetail]=useState<unknown>(null);
  const [report,setReport]=useState<Trace|null>(null);
  const [tab,setTab]=useState('book');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState<Pending|null>(null);
  const [conflict,setConflict]=useState<Journal|null>(null);
  const [storageWarning,setStorageWarning]=useState(false);
  const [needsRefresh,setNeedsRefresh]=useState(false);
  const confirmation=useConfirmation();
  const [lease]=useState(createJournalLease);
  const [ownedJournalKey,setOwnedJournalKey]=useState<string|null>(null);
  useEffect(()=>()=>lease.release(),[lease]);
  const localReadOnly=section!==null&&ownedJournalKey!==key(section.id);
  const [serverState,setServerState]=useState<ServerLeaseState>({sectionId:null,phase:'none',formerlyHeld:false});
  const [serverLease]=useState(()=>createServerEditLease(headers,setServerState));
  useEffect(()=>{
    const close=()=>serverLease.dispose();
    // A restored BFCache page has already discarded its edit proof. Do not
    // revive the old in-memory authenticated workbench without a fresh login.
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)window.location.reload();};
    window.addEventListener('pagehide',close);window.addEventListener('pageshow',restore);
    return()=>{window.removeEventListener('pagehide',close);window.removeEventListener('pageshow',restore);serverLease.dispose();};
  },[serverLease]);
  const [autoEnabled,setAutoEnabled]=useState(true);
  const [autoHeld,setAutoHeld]=useState(false);
  const [online,setOnline]=useState(navigator.onLine);
  const serverHeld=section!==null&&serverState.sectionId===section.id&&serverState.phase==='held';
  const offlineDraft=section!==null&&!online&&serverState.sectionId===section.id&&serverState.formerlyHeld;
  const readOnly=localReadOnly||(section!==null&&!serverHeld&&!offlineDraft);
  // Losing a previously held server lease means another writer may publish.
  // Keep the journal, but stop treating the earlier view/report as current.
  useEffect(()=>{
    if(section&&serverState.sectionId===section.id&&serverState.formerlyHeld&&
      (serverState.phase==='lost'||serverState.phase==='unavailable')){
      setNeedsRefresh(true);setReport(null);setAutoHeld(true);
    }
  },[serverState,section?.id]);
  const [connectionEpoch,setConnectionEpoch]=useState(0);
  const [composing,setComposing]=useState(false);
  const compositionTarget=useRef<HTMLElement|null>(null);
  const running=useRef(false);
  const lastSaveAttempt=useRef(0);
  const workbenchRoot=useRef<HTMLElement>(null);
  const decimalHintId=useId(),fractionHintId=useId(),resourceDescriptionPrefix=useId();
  function draftFeedback(value:string,kind:'decimal'|'fraction'='decimal',enabled=true,contextId?:string){
    const hint=kind==='fraction'?FRACTION_DRAFT_HINT:DECIMAL_DRAFT_HINT;
    return {'data-draft-decimal':'true','aria-invalid':enabled&&!(kind==='fraction'?isFractionDraft(value):isOptionalDecimalDraft(value)),
      'aria-describedby':[contextId,kind==='fraction'?fractionHintId:decimalHintId].filter(Boolean).join(' '),title:hint};
  }
  function endComposition(target:EventTarget|null,interrupted=false){
    if(!compositionTarget.current||compositionTarget.current!==target)return;
    compositionTarget.current=null;setComposing(false);
    // An interrupted editor may have journaled a partial value. Keep it for
    // review, but do not automatically publish it as a completed edit.
    if(interrupted)setAutoHeld(true);
  }
  useEffect(()=>{
    if(!composing||!workbenchRoot.current)return;
    const root=workbenchRoot.current;
    const check=()=>{
      const target=compositionTarget.current;
      if(target&&!root.contains(target))endComposition(target,true);
    };
    const observer=new MutationObserver(check);
    observer.observe(root,{childList:true,subtree:true});check();
    return()=>observer.disconnect();
  },[composing]);
  useEffect(()=>{
    const down=()=>setOnline(false);
    const up=()=>{setOnline(true);void serverLease.renew().then(ok=>{if(ok)setConnectionEpoch(v=>v+1);});};
    window.addEventListener('offline',down);window.addEventListener('online',up);
    const timer=window.setInterval(()=>{if(navigator.onLine&&!running.current)void serverLease.renew(false);},30000);
    return()=>{window.removeEventListener('offline',down);window.removeEventListener('online',up);window.clearInterval(timer);};
  },[serverLease]);
  const pp='/api/v1/projects/'+project.id+'/sections';
  const sp=section?'/api/v1/sections/'+section.id:'';
  async function api<T>(path:string,method='GET',body?:string,proof?:LeaseProof|null):Promise<T> {
    const requestHeaders=proof?{...headers,'X-WCP-Lease-Id':proof.leaseId,'X-WCP-Lease-Fence':proof.fence}:headers;
    const res=await fetch(path,{method,headers:requestHeaders,body,cache:'no-store'});
    const json=await res.json() as Envelope<T>;
    // A persisted failed calculation is a confirmed result, not a transport failure.
    if(!res.ok && !(res.status===422 && json.error?.code==='CALCULATION_FAILED' && json.data)) throw new ApiError(res.status,json.error?.code??'HTTP_'+res.status);
    if(json.data==null) throw new Error('INVALID_RESPONSE');
    return json.data;
  }
  async function guarded(fn:()=>Promise<void>) {
    if(running.current)return;
    running.current=true;setBusy(true); setMessage('');
    try { await fn(); } catch(err) {
      setMessage('未完成：'+(err instanceof Error?err.message:'UNKNOWN')+'。未确认的输入仍保留。');
    } finally { running.current=false;setBusy(false); }
  }
  async function projectLoad() {
    const [raw,c]=await Promise.all([api<unknown>(pp),api<Config[]>('/api/v1/standards/configurations')]);
    const s=authorizedSectionList(raw,identity.tenantId,project.id);
    setSections(s);setConfigs(c);setConfig(old=>old||c.find(v=>v.adoptionAllowed)?.id||'');
    return s;
  }
  useEffect(()=>{void guarded(async()=>{
    const visible=await projectLoad();
    if(initialSectionId){
      if(!visible.some(row=>row.id===initialSectionId))throw new Error('所选单位工程已不在本次授权列表，请重新读取');
      // Reuse the existing authorization, consistency, journal and lease path.
      await load(initialSectionId);
    }
  });},[project.id,initialSectionId]);
  function key(id:string) {return draftKey(identity,project.id,id);}
  function baseDraft(i:Item[],v:Inputs):Draft {
    return {quantities:Object.fromEntries(i.map(row=>[row.id,row.quantity??''])),
      prices:Object.fromEntries(v.resources.map(row=>[row.id,row.adoptedPrice??''])),feeState:v.fee.state,rate:v.fee.value??'',
      xs:Object.fromEntries(v.adjustments.map(row=>[row.itemId,row.factors]))};
  }
  function applyChanges(base:Draft,delta:Change[]):Draft|null {
    const next:Draft={quantities:{...base.quantities},prices:{...base.prices},feeState:base.feeState,rate:base.rate,xs:{...base.xs}};
    for(const c of delta) {
      if(c.type==='SET_QUANTITY'&&c.itemId&&Object.hasOwn(next.quantities,c.itemId))next.quantities[c.itemId]=c.value??'';
      else if(c.type==='SET_PRICE'&&c.resourceInstanceId&&Object.hasOwn(next.prices,c.resourceInstanceId))next.prices[c.resourceInstanceId]=c.value??'';
      else if(c.type==='SET_RATE'&&c.feeCode==='FEE-DEMO'&&c.state){next.feeState=c.state;next.rate=c.value??'';}
      else if(c.type==='SET_XS'&&c.itemId&&Object.hasOwn(next.quantities,c.itemId)){
        const x=xsFromChange(c);
        if(x)next.xs[c.itemId]=x;else if(c.state==='DISABLED')delete next.xs[c.itemId];else return null;
      }else return null;
    }
    return next;
  }
  function localWrite(id:string,entry:Journal|null) {
    if(!lease.owns(key(id)))return false;
    try {writeJournal(key(id),entry);setStorageWarning(false);return true;}
    catch {setStorageWarning(true);return false;}
  }
  function savePending(id:string,entry:Journal):Pending {
    return {kind:'save',path:'/api/v1/sections/'+id+'/inputs',method:'PATCH',
      body:JSON.stringify({expectedRevision:entry.revision,changes:entry.changes,commandId:entry.commandId})};
  }
  async function load(id:string,confirmed:Pending|null=null) {
    const base='/api/v1/sections/'+id;
    // A failed refresh must not leave the previous current result actionable.
    if(section?.id===id){setNeedsRefresh(true);setReport(null);}
    const changed=()=>new Error('读取期间工程或计算结果发生变化，请重试');
    // Read the revision before fetching any dependent input. The final section
    // check alone cannot detect an earlier item read or a same-revision rerun.
    const authorized=await api<Section>(base);
    if(authorized.id!==id||authorized.tenantId!==identity.tenantId||authorized.projectId!==project.id)throw new Error('INVALID_SECTION_SCOPE');
    // Never acquire a server edit lease if another local tab owns the journal.
    const owned=await lease.acquire(key(id));
    setOwnedJournalKey(owned?key(id):null);
    if(owned)await serverLease.open(id);else await serverLease.release();
    // Read the snapshot after the lease attempt. A read-only client can still read.
    const s=await api<Section>(base);
    if(s.id!==id||s.tenantId!==identity.tenantId||s.projectId!==project.id)throw new Error('INVALID_SECTION_SCOPE');
    const [i,v,h,q]=await Promise.all([api<Item[]>(base+'/items'),api<Inputs>(base+'/inputs'),api<View[]>(base+'/calculations'),api<Quota[]>('/api/v1/standards/'+s.configurationId+'/quotas')]);
    if(v.sectionId!==id||v.inputRevision!==s.inputRevision||v.configurationId!==s.configurationId||
      v.pricePlanVersionId!==s.pricePlanVersionId||v.ratePlanVersionId!==s.ratePlanVersionId)throw changed();
    const itemIds=new Set(i.map(row=>row.id));
    if(itemIds.size!==i.length||v.resources.some(row=>!itemIds.has(row.itemId))||!Array.isArray(v.adjustments)||
      new Set(v.adjustments.map(row=>row.itemId)).size!==v.adjustments.length||
      v.adjustments.some(row=>!itemIds.has(row.itemId)||row.ruleVersion!=='SYNTH-XS-REFERENCE-1'||
        !/^[1-9][0-9]{0,17}$/.test(row.adoptedRevision)||BigInt(row.adoptedRevision)>BigInt(s.inputRevision)||!validXs(row.factors)))throw changed();
    const check=await api<Section>(base);
    if(check.id!==s.id||check.tenantId!==s.tenantId||check.projectId!==s.projectId||check.inputRevision!==s.inputRevision||
      check.calculationState!==s.calculationState||check.configurationId!==s.configurationId||
      check.pricePlanVersionId!==s.pricePlanVersionId||check.ratePlanVersionId!==s.ratePlanVersionId)throw changed();
    // History is bounded and runs are immutable. Compare both ordered views
    // so a new current run at the same revision/state is not mistaken for
    // the earlier current result. This is a consistency check, not a DB snapshot.
    const latest=await api<View[]>(base+'/calculations');
    const historyKey=(rows:View[])=>JSON.stringify(rows.map(({run,current,calculationState})=>[run.runId,run.inputRevision,run.status,current,calculationState]));
    if(historyKey(h)!==historyKey(latest))throw changed();
    const current=latest.filter(row=>row.current);
    if(latest.some(row=>row.run.sectionId!==id||row.calculationState!==s.calculationState)||
      current.length!==(s.calculationState==='VALID'?1:0)||
      current.some(({run})=>run.status!=='SUCCESS'||run.inputRevision!==s.inputRevision||run.configurationId!==s.configurationId||
        run.pricePlanVersionId!==s.pricePlanVersionId||run.ratePlanVersionId!==s.ratePlanVersionId))throw changed();
    // Acquire only after the real authorization and section read checks.
    // A sibling without the lease may read server state, not the shared draft.
    if(confirmed&&!owned)throw new Error('保存已确认，但本地草稿锁不可用，请重新读取');
    let entry:Journal|null=null;
    if(confirmed) {
      // A sibling tab may have changed the journal while this request was in flight.
      // Never clear a journal whose full command no longer matches the receipt.
      const actual=readJournal(key(id));
      if(actual?.commandId&&savePending(id,actual).body===confirmed.body) {
        if(!localWrite(id,null))throw new Error('保存已确认，但本地命令清理失败，请重试原命令');
      } else {
        entry=actual;
      }
    } else if(owned) {
      try {entry=readJournal(key(id));setStorageWarning(false);}
      catch {setStorageWarning(true);throw new Error('本地草稿无法读取，请保留数据并检查浏览器存储');}
    }
    const initial=baseDraft(i,v);
    const restored=entry?applyChanges(initial,entry.changes):null;
    const mismatch=entry&&(entry.revision!==s.inputRevision||!restored)?entry:null;
    setSection(s);setItems(i);setInputs(v);setRuns(h);setQuotas(q);setLibraryMatches(q);setSearch('');setSelectedItemId(old=>i.some(row=>row.id===old)?old:i[0]?.id??null);setTrace(null);setCurrentDetail(null);setReport(null);setNeedsRefresh(false);
    setConflict(mismatch);setPending(entry?.commandId?savePending(id,entry):null);
    // Reopened journals need an explicit edit/resume or original-command
    // confirmation; don't silently send a prior session's recovered draft.
    setAutoHeld(Boolean(entry));lastSaveAttempt.current=connectionEpoch;
    setDraft(entry&&!mismatch&&restored?restored:initial);
    if(entry)setMessage(mismatch?'本地草稿修订与服务器不一致，请核对后处理':'已恢复本地未同步草稿');
    return {section:s,runs:h};
  }
  function changes(next=draft):Change[] {
    if(!inputs||!next)return [];
    const result:Change[]=[];
    for(const row of items) {
      const value=next.quantities[row.id]??'';
      if(value!==(row.quantity??'')) result.push({type:'SET_QUANTITY',itemId:row.id,unit:quotas.find(q=>q.id===row.quotaId)?.unit??'m3',value:value||null});
    }
    for(const row of inputs.resources) {
      const value=next.prices[row.id]??'';
      if(value!==(row.adoptedPrice??'')) result.push({type:'SET_PRICE',resourceInstanceId:row.id,value:value||null});
    }
    const savedXs=Object.fromEntries(inputs.adjustments.map(row=>[row.itemId,row.factors]));
    for(const row of items)if(!xsEqual(next.xs[row.id],savedXs[row.id]))result.push(xsChange(row.id,next.xs[row.id]));
    const rate=next.feeState==='ENABLED'?next.rate:null;
    if(next.feeState!==inputs.fee.state||rate!==inputs.fee.value) result.push({type:'SET_RATE',feeCode:inputs.fee.feeCode,state:next.feeState,value:rate});
    return result;
  }
  const dirty=changes().length>0;
  function edit(next:Draft) {
    if(!section||readOnly||!lease.owns(key(section.id))||running.current||pending||conflict||needsRefresh)return;
    setAutoHeld(false);setDraft(next);
    const delta=changes(next);
    if(!localWrite(section.id,delta.length?{revision:section.inputRevision,changes:delta,commandId:null}:null))setMessage('本地草稿存储失败，请勿关闭页面。');
  }
  useEffect(()=>{
    if(!storageWarning||(!dirty&&!pending))return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[storageWarning,dirty,pending]);
  const volatileWork=Boolean((storageWarning&&(dirty||pending))||(pending&&pending.kind!=='save'));
  function leave(action:()=>void) {
    if(busy||running.current||confirmation.isOpen)return;
    if(volatileWork){
      confirmation.ask({title:'确认离开工作台',message:'仍有仅在内存中的未确认数据，离开可能丢失这些数据。确定离开？',confirmLabel:'确认离开',danger:true,onConfirm:action});
      return;
    }
    action();
  }
  async function relinquish(){await serverLease.release();lease.release();setOwnedJournalKey(null);}
  function closeWorkbench(action:()=>void){void guarded(async()=>{await relinquish();action();});}
  useImperativeHandle(ref,()=>({
    requestNavigationExit(action){
      if(busy||running.current){setMessage('操作进行中，请完成后再切换页面。');return;}
      leave(()=>closeWorkbench(action));
    },
    requestSessionExit(action){
      if(busy||running.current){setMessage('操作进行中，请完成后再清除本地会话。');return;}
      if(confirmation.isOpen)return;
      confirmation.ask({
        title:'确认清除本地会话',
        message:volatileWork?'仍有仅在内存中的未确认数据，退出可能丢失这些数据。本地已持久化草稿仍按账号隔离保留。确定退出？':'退出将清除本地登录会话。本地已持久化的工程草稿仍按账号隔离保留，确定退出？',
        confirmLabel:'确认退出',danger:true,onConfirm:()=>closeWorkbench(action)
      });
    }
  }));
  function reviewConflict(reapply:boolean) {
    if(!section||!inputs||!conflict||pending||readOnly)return;
    const initial=baseDraft(items,inputs);
    const next=reapply?applyChanges(initial,conflict.changes):initial;
    if(!next){setMessage('部分目标已不存在，不能重新应用，请记录本地值后放弃草稿。');return;}
    confirmation.ask({
      title:reapply?'确认重新应用草稿':'确认放弃本地草稿',
      message:reapply?'已核对服务器值与本地值？重新应用只生成未保存修改，仍须手动保存。':'确定放弃此工程的本地草稿？此操作不会修改服务器上的数据。',
      confirmLabel:reapply?'确认重新应用':'确认放弃',danger:!reapply,
      onConfirm:()=>{
        const delta=changes(next);
        if(!localWrite(section.id,delta.length?{revision:section.inputRevision,changes:delta,commandId:null}:null)){setMessage('本地草稿存储失败。');return;}
        setDraft(next);setConflict(null);setAutoHeld(reapply);setMessage(reapply?'已重新应用草稿，尚未保存':'已放弃草稿');
      }
    });
  }
  function serverValue(c:Change) {
    if(c.type==='SET_QUANTITY')return items.find(i=>i.id===c.itemId)?.quantity??'—';
    if(c.type==='SET_PRICE')return inputs?.resources.find(i=>i.id===c.resourceInstanceId)?.adoptedPrice??'—';
    if(c.type==='SET_XS')return xsText(inputs?.adjustments.find(i=>i.itemId===c.itemId)?.factors);
    return (inputs?.fee.state??'—')+' '+(inputs?.fee.value??'—');
  }
  async function reloadAfterCommitted(p:Pending,label:string) {
    // A confirmed write and a refreshed read model are separate facts.
    // Do not re-send a confirmed command, or expose an old result if GET fails.
    setNeedsRefresh(true);setPending(null);setReport(null);
    try {return await load(resultSection(p.path));}
    catch {throw new Error('服务端已确认'+label+'，但回读失败，请从数据库重新读取');}
  }
  async function execute(p:Pending) {
    if(p.kind!=='create'&&!lease.owns(key(resultSection(p.path))))throw new Error('当前标签页没有本地编辑权');
    if(p.kind==='save')lastSaveAttempt.current=connectionEpoch;
    setPending(p);
    try {
      if(p.kind!=='create'&&!navigator.onLine)throw new Error('离线，已保留原命令');
      const proof=p.kind==='create'?null:serverLease.proof(resultSection(p.path));
      // A prior command can retrieve its committed receipt without a lease;
      // new mutations are always rejected by the server unless proof is current.
      if(p.kind==='create') {
        const created=await api<Section>(p.path,p.method,p.body);
        setPending(null);setSectionName('');await projectLoad();await load(created.id);
      } else if(p.kind==='calculate') {
        const result=await api<Run>(p.path,p.method,p.body,proof);
        const refreshed=await reloadAfterCommitted(p,'计算');
        // A real older HTTP response may arrive after another editor has published.
        // Keep the refreshed current state authoritative; the returned trace is historical.
        const historical=refreshed.section.inputRevision!==result.inputRevision
          ||(result.status==='SUCCESS'&&!refreshed.runs.some(v=>v.run.runId===result.runId&&v.current))
          ||(result.status==='FAILED'&&refreshed.section.calculationState!=='FAILED');
        setMessage(historical?'历史运行已返回，当前状态已重新读取':result.status==='SUCCESS'?'计算完成':'计算失败，已保存诊断');
        const resultTrace=await api<Trace>('/api/v1/calculations/'+result.runId+'/trace');
        setTrace(resultTrace);setCurrentDetail(historical?null:resultTrace);
      } else {
        await api<unknown>(p.path,p.method,p.body,proof);
        if(p.kind==='save') {
          // Keep the original command until the committed state has been read.
          await load(resultSection(p.path),p);setMessage('已保存；已重新读取本地草稿');
        } else {
          await reloadAfterCommitted(p,'套额');setMessage('已套额');
        }
      }
    } catch(err) {
      if(p.kind!=='create'&&err instanceof ApiError&&err.message==='EDIT_LEASE_LOST'){
        serverLease.invalidate(resultSection(p.path));setAutoHeld(true);setNeedsRefresh(true);setReport(null);
        // Keep a pending save's exact command. Other rejected new commands can be recreated after refresh.
        if(p.kind!=='save')setPending(null);
        throw new Error('编辑资格已失效，请重新读取；未确认草稿仍保留');
      }
      // Rejected commands are safe to edit. Network/5xx ambiguity requires exact original retry.
      if(p.kind==='save'&&err instanceof ApiError&&['REVISION_CONFLICT','INVALID_INPUT'].includes(err.message)) {
        setAutoHeld(true);
        const body=JSON.parse(p.body) as {expectedRevision:string;changes:Change[]};
        if(localWrite(resultSection(p.path),{revision:body.expectedRevision,changes:body.changes,commandId:null})) {
          setPending(null);
          if(err.message==='REVISION_CONFLICT') {
            setNeedsRefresh(true);
            await load(resultSection(p.path));
          }
        }
      } else if(p.kind!=='save'&&err instanceof ApiError&&err.status>=400&&err.status<500){
        setPending(null);
        if((p.kind==='adopt'||p.kind==='calculate')&&err.message==='REVISION_CONFLICT'){setNeedsRefresh(true);setReport(null);}
      }
      throw err;
    }
  }
  function resultSection(path:string) { return path.split('/')[4]; }
  function command(kind:string,path:string,method:string,body:Record<string,unknown>) {
    if(running.current||pending||conflict||needsRefresh||confirmation.isOpen||compositionTarget.current||(section&&(readOnly||!lease.owns(key(section.id)))))return;
    if(kind!=='create'&&section&&!serverLease.proof(section.id)&&!(kind==='save'&&!navigator.onLine&&offlineDraft)){setMessage('编辑资格未确认，请重新读取');return;}
    const commandId=crypto.randomUUID();
    if(kind==='save'&&section) {
      const entry:Journal={revision:section.inputRevision,changes:changes(),commandId};
      if(!localWrite(section.id,entry)){setMessage('无法持久化待确认保存命令，未发送请求。');return;}
      void guarded(()=>execute(savePending(section.id,entry)));return;
    }
    void guarded(()=>execute({kind,path,method,body:JSON.stringify({...body,commandId})}));
  }
  const navigationBlocked=busy||pending!==null||conflict!==null||needsRefresh;
  const blocked=navigationBlocked||readOnly;
  const delta=changes();
  const canAuto=autoEligible(delta);
  const draftSignature=JSON.stringify(delta);
  const automaticAction=useRef<()=>void>(()=>{});
  automaticAction.current=()=>{
    if(!autoEnabled||!online||!navigator.onLine||running.current||busy||confirmation.isOpen||composing||compositionTarget.current||!section||!lease.owns(key(section.id))||!serverLease.proof(section.id)||storageWarning||needsRefresh)return;
    if(pending?.kind==='save'){
      if(connectionEpoch<=lastSaveAttempt.current)return;
      // A reconnect can retry a single original request, even when a
      // restored pending journal has an old revision. The receipt is checked
      // before CAS by the server. Do not generate a replacement command.
      try{
        const original=readJournal(key(section.id));
        const p=original?.commandId?savePending(section.id,original):null;
        if(!p||p.path!==pending.path||p.body!==pending.body){setAutoHeld(true);setMessage('本地待确认命令已变化，请重新核对。');lastSaveAttempt.current=connectionEpoch;return;}
      }catch{setStorageWarning(true);return;}
      void guarded(()=>execute(pending));return;
    }
    if(pending||conflict||autoHeld||!canAuto)return;
    try{
      const original=readJournal(key(section.id));
      if(!original||original.commandId||original.revision!==section.inputRevision||JSON.stringify(original.changes)!==draftSignature){
        setAutoHeld(true);setMessage('本地草稿已变化，自动保存暂停，请核对。');return;
      }
    }catch{setStorageWarning(true);return;}
    command('save',sp+'/inputs','PATCH',{expectedRevision:section.inputRevision,changes:delta});
  };
  const scheduleAuto=autoEnabled&&online&&serverHeld&&!readOnly&&!busy&&!storageWarning&&!needsRefresh&&!confirmation.isOpen&&!composing&&!!section&&
    (pending?.kind==='save'?connectionEpoch>lastSaveAttempt.current:!pending&&!conflict&&!autoHeld&&canAuto);
  useEffect(()=>{
    if(!scheduleAuto)return;
    let timer:number;
    function tick(){
      // A canvas overlay can still be cancelled with Escape; don't save
      // its intermediate value before the editing session actually ends.
      if(workbenchRoot.current?.querySelector('.vtable-cell-editor')){
        timer=window.setTimeout(tick,AUTO_SAVE_DELAY);return;
      }
      automaticAction.current();
    }
    timer=window.setTimeout(tick,AUTO_SAVE_DELAY);
    return()=>window.clearTimeout(timer);
  },[scheduleAuto,draftSignature,section?.id,section?.inputRevision,connectionEpoch,pending?.body]);
  const editBlocked=blocked||!draft;
  const current=runs.find(v=>v.current);
  const validCurrent=current&&!dirty&&!pending&&!conflict&&!needsRefresh?current.run:null;
  const detailScope=useMemo(()=>({items:items.map(i=>{const q=quotas.find(v=>v.id===i.quotaId);return {...i,sourceRef:q?.sourceRef??'',unit:q?.unit??'',basis:q?.basis??''};}),
    resources:(inputs?.resources??[]).map(r=>({...r,adjusted:!!inputs?.adjustments.some(a=>a.itemId===r.itemId)}))}),[items,quotas,inputs]);
  const visibleReport=useMemo(()=>{
    if(!report||!validCurrent||!inputs)return null;
    try{checkCurrentSectionReport(report,validCurrent,detailScope.items,detailScope.resources,inputs.adjustments);return report;}catch{return null;}
  },[report,validCurrent,inputs,detailScope]);
  function previewSectionReport(){
    if(!validCurrent||!inputs||navigationBlocked||!online)return;
    const pin=validCurrent,scope=detailScope,adjustments=inputs.adjustments;
    void guarded(async()=>{setReport(null);const value=await api<Trace>('/api/v1/calculations/'+pin.runId+'/report');
      checkCurrentSectionReport(value,pin,scope.items,scope.resources,adjustments);
      setReport(value);setMessage('已核对当前单位工程报表');
    });
  }
  const projectedDetail=useMemo(()=>{
    if(!validCurrent||!inputs||currentDetail===null)return null;
    try{return readCurrentBookDetail(currentDetail,validCurrent,detailScope.items,detailScope.resources);}catch{return null;}
  },[currentDetail,validCurrent,inputs,detailScope]);
  function readDetail(){
    if(!validCurrent||!inputs||navigationBlocked||!online)return;
    const pin=validCurrent,expectedItems=detailScope.items,expectedResources=detailScope.resources;
    void guarded(async()=>{
      setCurrentDetail(null);
      const raw=await api<unknown>('/api/v1/calculations/'+pin.runId+'/report');
      readCurrentBookDetail(raw,pin,expectedItems,expectedResources);
      setCurrentDetail(raw);setMessage('已读取当前计算明细');
    });
  }
  const downloadController=useRef<AbortController|null>(null);
  const reportPin=useRef<Run|null>(null);
  reportPin.current=visibleReport?.run??null;
  useEffect(()=>()=>{downloadController.current?.abort();downloadController.current=null;},[]);
  async function downloadReport(run:Run){
    const controller=new AbortController();downloadController.current=controller;
    const filename='wcp-synthetic-'+run.runId+'.xlsx';
    try{
      const scope=await downloadScope('SECTION_XLSX',[run.sectionId,run.runId,run.inputRevision]);
      const response=await fetch('/api/v1/calculations/'+run.runId+'/report.xlsx',{headers,cache:'no-store',signal:controller.signal});
      if(!response.ok)throw new Error('报表不可导出，请重新读取工程');
      const blob=await verifiedSyntheticDownload(response,filename,XLSX_MIME,scope,controller.signal);
      const current=reportPin.current;
      if(controller.signal.aborted||!current||current.runId!==run.runId||current.sectionId!==run.sectionId||current.inputRevision!==run.inputRevision)
        throw new Error('DOWNLOAD_SCOPE_CHANGED');
      saveVerifiedDownload(blob,filename);
    }finally{if(downloadController.current===controller)downloadController.current=null;}
  }
  const selectedItem=items.find(i=>i.id===selectedItemId);
  const selectedQuota=quotas.find(q=>q.id===selectedItem?.quotaId);
  const selectedResources=inputs?.resources.filter(r=>r.itemId===selectedItemId)??[];
  const selectedSavedXs=inputs?.adjustments.find(a=>a.itemId===selectedItemId);
  const selectedDraftXs=selectedItemId?draft?.xs[selectedItemId]:undefined;
  function editXs(itemId:string,factors:XsFactors|undefined){
    if(editBlocked||!draft||!section||!items.some(i=>i.id===itemId)||section.configurationId!=='SYNTH-COASTAL-BUDGET-01'||
      (factors!==undefined&&!validXs(factors)))return;
    const next={...draft,xs:{...draft.xs}};
    if(factors)next.xs[itemId]=factors;else delete next.xs[itemId];
    edit(next);
  }
  const bookRows=useMemo(()=>items.map((i,n)=>{const q=quotas.find(v=>v.id===i.quotaId);return {id:i.id,index:n+1,code:i.quotaId,name:q?.name??'—',unit:q?.unit??'—',basis:q?.basis??'—',quantity:draft?.quantities[i.id]??'',direct:projectedDetail?.directByItem.get(i.id)??'—'};}),[items,quotas,draft?.quantities,projectedDetail]);
  const priceRows=useMemo(()=>(inputs?.resources??[]).map(r=>({id:r.id,index:items.findIndex(i=>i.id===r.itemId)+1,name:r.name,kind:r.kind,unit:r.unit,consumption:r.consumptionPerBasis,basePrice:r.basePrice,price:draft?.prices[r.id]??'',effectiveConsumption:projectedDetail?.resources.get(r.id)?.effectiveConsumption??'—',actualQuantity:projectedDetail?.resources.get(r.id)?.actualQuantity??'—',currentAmount:projectedDetail?.resources.get(r.id)?.amount??'—'})),[inputs?.resources,items,draft?.prices,projectedDetail]);
  const selectedResource=priceRows.find(r=>r.id===selectedResourceId)??priceRows[0];
  function applyPriceBatch(updates:ReadonlyArray<{id:string;value:string}>){
    if(editBlocked||!section||!draft||!inputs||updates.length===0||updates.length>100)return false;
    const next={...draft,prices:{...draft.prices}};
    const ids=new Set(inputs.resources.map(r=>r.id));
    const seen=new Set<string>();
    for(const u of updates){
      if(!ids.has(u.id)||seen.has(u.id)||!isOptionalDecimalDraft(u.value))return false;
      seen.add(u.id);next.prices[u.id]=u.value;
    }
    const delta=changes(next);
    if(delta.length>100||!localWrite(section.id,delta.length?{revision:section.inputRevision,changes:delta,commandId:null}:null))return false;
    setAutoHeld(false);setDraft(next);return true;
  }
  return <section ref={workbenchRoot} className="workbench" aria-label="项目工作台"
    onCompositionStartCapture={e=>{if(e.target instanceof HTMLElement){compositionTarget.current=e.target;setComposing(true);}}}
    onCompositionEndCapture={e=>endComposition(e.target)} onBlurCapture={e=>endComposition(e.target,true)}>
    {confirmation.element}
    <span id={decimalHintId} className="sr-only">{DECIMAL_DRAFT_HINT}</span>
    <span id={fractionHintId} className="sr-only">{FRACTION_DRAFT_HINT}</span>
    <header className="wb-header"><div><h2>{project.name}</h2><small>单位工程 / 沿海预算 · 合成数据</small></div><button disabled={busy} onClick={()=>leave(()=>closeWorkbench(onClose))}>关闭工作台</button></header>
    {message&&<p role="status" className="message">{message}</p>}
    {localReadOnly&&<p role="alert" className="warning">本地编辑权不可用：其他标签页正在编辑，或浏览器不支持本地互斥。当前仅可读取；请关闭占用标签页后从数据库重新读取。</p>}
    {section&&!localReadOnly&&!serverHeld&&<p role="alert" className="warning">{!online?'离线：仅保留本地草稿，不允许提交。':serverState.phase==='occupied'?'服务端编辑权已被其他客户端占用；当前只读。':serverState.phase==='checking'?'正在核对服务端编辑权。':'服务端编辑资格未确认；当前只读，草稿仍保留。'}{online&&'请从数据库重新读取以恢复编辑。'}</p>}
    {storageWarning&&<p role="alert" className="warning">本地存储不可用，未确认修改可能仅在内存中。</p>}
    {conflict&&<section className="warning"><h3>草稿修订冲突</h3><p>本地修订 {conflict.revision}；服务器修订 {section?.inputRevision}。不会自动覆盖服务器。</p>
      <table><thead><tr><th>修改目标</th><th>服务器值</th><th>本地值</th></tr></thead><tbody>{conflict.changes.map((c,n)=><tr key={n}><td>{c.itemId??c.resourceInstanceId??c.feeCode}</td><td>{serverValue(c)}</td><td>{c.type==='SET_XS'?xsText(xsFromChange(c)??undefined):((c.state?c.state+' ':'')+(c.value??'—'))}</td></tr>)}</tbody></table>
      <button disabled={busy||!!pending||readOnly} onClick={()=>reviewConflict(true)}>核对后重新应用草稿</button> <button disabled={busy||!!pending||readOnly} onClick={()=>reviewConflict(false)}>放弃本地草稿</button></section>}
    {pending&&<p className="warning">命令待确认。请重试原请求，避免重复提交。 <button disabled={busy||localReadOnly||!online} onClick={()=>void guarded(()=>execute(pending))}>重试原命令</button></p>}
    <div className="section-bar">
      <label><input type="checkbox" aria-label="自动保存" checked={autoEnabled} disabled={busy||readOnly} onChange={e=>{setAutoEnabled(e.target.checked);if(e.target.checked&&!pending&&!conflict)setAutoHeld(false);}}/>自动保存</label>
      <label>单位工程 <select value={section?.id??''} disabled={navigationBlocked} onChange={ev=>{const id=ev.target.value;leave(()=>{if(id)void guarded(async()=>{await load(id);});else{void guarded(async()=>{await relinquish();setSection(null);setDraft(null);});}});}}>
        <option value="">请选择</option>{sections.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select></label>
      <form onSubmit={ev=>{ev.preventDefault();if(!dirty)command('create',pp,'POST',{name:sectionName,configurationId:config});}}>
        <label>单位工程名称 <input required value={sectionName} onChange={ev=>setSectionName(ev.target.value)} disabled={blocked||dirty}/></label>
        <label>计价配置 <select value={config} disabled={blocked||dirty} onChange={ev=>setConfig(ev.target.value)}>{configs.map(c=><option key={c.id} value={c.id} disabled={!c.adoptionAllowed}>{c.id} · {c.evidenceKind}</option>)}</select></label>
        <button disabled={blocked||dirty||!config}>创建单位工程</button>
      </form>
    </div>
    {section&&inputs&&draft&&<>
      <div className="toolbar"><strong>{section.name}</strong><span>修订 {section.inputRevision}</span><span data-testid="calc-state">{dirty||pending||conflict||needsRefresh?'未同步 · 结果不可作为当前':section.calculationState}</span>
        <button disabled={blocked||composing||!dirty||(!serverHeld&&!offlineDraft)} onClick={()=>command('save',sp+'/inputs','PATCH',{expectedRevision:section.inputRevision,changes:changes()})}>保存输入</button>
        <span className="autosave-state" data-testid="autosave-state" aria-live="polite">{composing?'输入法编辑中 · 暂停保存':readOnly?'只读 · 自动保存暂停':!autoEnabled?'手动保存模式':!online?'离线 · 本地保留':pending?'待确认 · 保留原命令':conflict?'修订冲突 · 自动保存暂停':storageWarning?'本地存储失败 · 自动保存暂停':needsRefresh?'等待重新读取':autoHeld?'自动保存暂停 · 可手动保存':dirty&&!canAuto?'输入未通过校验或超过100条变更 · 自动保存暂停':dirty?'待自动保存':busy?'同步中':'自动保存已开启'}</span>
        <button disabled={blocked||composing||dirty||!online||!serverHeld} onClick={()=>command('calculate',sp+'/calculations','POST',{expectedRevision:section.inputRevision})}>执行计算</button>
        <button disabled={busy||(!!pending&&pending.kind!=='save')||storageWarning&&dirty} onClick={()=>void guarded(async()=>{await load(section.id);})}>从数据库重新读取</button>
      </div>
      <nav className="tabs" aria-label="单位工程功能">{[['book','造价书'],['glj','工料机单价'],['fee','施工取费'],['report','单位工程报表'],['history','计算历史']].map(([id,label])=><button key={id} aria-pressed={tab===id} className={tab===id?'active':''} onClick={()=>setTab(id)}>{label}</button>)}</nav>
      {(tab==='book'||tab==='glj')&&<div className="calculation-readback-bar"><button type="button" disabled={navigationBlocked||!validCurrent||!online} onClick={readDetail}>读取当前计算明细</button><small data-testid="current-detail-state">{!validCurrent?'无当前有效结果，明细金额隐藏':projectedDetail?'已核对当前运行 · 金额为服务端冻结值':'当前有效运行尚未取得匹配明细；可重新读取。'} · 合成验证</small></div>}
      <div className={'workspace-grid '+(tab==='book'?'workspace-book':'workspace-full')}>
        <div className="sheet">
          {tab==='book'&&<><div className="sheet-heading"><h3>造价书</h3><span>第一部分 · 工程费用 · {items.length} 条定额</span><div className="grid-mode"><button aria-pressed={bookMode==='accessible'} onClick={()=>setBookMode('accessible')}>可访问表格</button><button aria-pressed={bookMode==='professional'} onClick={()=>setBookMode('professional')}>专业表格</button><button aria-pressed={bookMode==='tree'} onClick={()=>setBookMode('tree')}>工程树表</button></div></div>
            {bookMode==='tree'?<ProfessionalBookTree sectionId={section.id} sectionName={section.name} rows={bookRows} selectedId={selectedItemId} onSelect={setSelectedItemId} currentDirect={validCurrent?.direct??'—'}/>:bookMode==='professional'?<><ProfessionalBookGrid rows={bookRows} selectedId={selectedItemId} onSelect={setSelectedItemId} disabled={editBlocked} onQuantityChange={(id,value)=>{if(!editBlocked&&items.some(i=>i.id===id))edit({...draft,quantities:{...draft.quantities,[id]:value}});}}/><div className="professional-edit"><label>当前子目 <select aria-label="专业表格子目" value={selectedItemId??''} onChange={ev=>setSelectedItemId(ev.target.value||null)}><option value="">请选择</option>{bookRows.map(row=><option key={row.id} value={row.id}>{row.index} · {row.code}</option>)}</select></label>{selectedItem&&<label>工程量 <input aria-label="专业表格工程量" inputMode="decimal" {...draftFeedback(draft.quantities[selectedItem.id]??'')} value={draft.quantities[selectedItem.id]??''} disabled={editBlocked} onChange={ev=>edit({...draft,quantities:{...draft.quantities,[selectedItem.id]:ev.target.value}})}/></label>}<small>双击工程量或聚焦表格后按 F2 编辑；上下键选择子目，Enter 完成，Escape 撤销；也可使用下方输入框。两种方式共用草稿和保存。</small></div>{items.length===0&&<p className="empty-grid">还没有定额子目，请从右侧定额库套用。</p>}</>:<div className="grid-scroll" data-testid="book-grid"><table className="cost-grid" aria-label="造价书子目明细"><thead><tr><th scope="col" className="row-index">序号</th><th scope="col" className="quota-code">定额编号</th><th scope="col">名称</th><th scope="col">单位</th><th scope="col" className="numeric">计量基数</th><th scope="col" className="numeric">工程量</th><th scope="col" className="numeric">当前直接费</th></tr></thead><tbody>
              {items.length>0&&<><tr className="book-section-row" data-testid="book-section-heading"><th scope="row" colSpan={7}>单位工程 · {section.name}</th></tr><tr className="book-part-row" data-testid="book-part-heading"><th scope="row" colSpan={7}>第一部分 · 工程费用（只读展示层）</th></tr></>}
              {items.map((i,n)=>{const q=quotas.find(v=>v.id===i.quotaId);return <tr key={i.id} className={selectedItemId===i.id?'selected-row':''} onClick={()=>setSelectedItemId(i.id)}>
                <td><button className="row-select" aria-label={'查看子目 '+(n+1)+' 明细'} aria-pressed={selectedItemId===i.id} onClick={()=>setSelectedItemId(i.id)}>{n+1}</button></td><td className="quota-code">{i.quotaId}</td><td>{q?.name??'—'}</td><td>{q?.unit??'—'}</td><td className="numeric">{q?.basis??'—'}</td>
                <td className="numeric"><input aria-label={'工程量 '+(n+1)} inputMode="decimal" {...draftFeedback(draft.quantities[i.id]??'')} value={draft.quantities[i.id]??''} disabled={editBlocked} className={draft.quantities[i.id]!== (i.quantity??'')?'changed-value':''} onFocus={()=>setSelectedItemId(i.id)} onChange={ev=>edit({...draft,quantities:{...draft.quantities,[i.id]:ev.target.value}})}/></td><td className="numeric" data-testid={'book-current-direct-'+(n+1)}>{projectedDetail?.directByItem.get(i.id)??'—'}</td></tr>;})}
            </tbody>{items.length>0&&<tfoot><tr className="book-total-row"><th scope="row" colSpan={6}>本单位工程直接费（服务端当前有效结果）</th><td className="numeric" data-testid="book-direct-total">{validCurrent?.direct??'—'}</td></tr></tfoot>}</table>{items.length===0&&<p className="empty-grid">还没有定额子目，请从右侧定额库套用。</p>}</div>}
          </>}
          {tab==='glj'&&<><div className="sheet-heading"><h3>工料机单价</h3><span>{priceRows.length} 条资源实例</span><div className="grid-mode"><button aria-pressed={priceMode==='accessible'} onClick={()=>setPriceMode('accessible')}>可访问价格表</button><button aria-pressed={priceMode==='professional'} onClick={()=>setPriceMode('professional')}>专业价格表</button></div></div>
            <button disabled={editBlocked} onClick={()=>edit({...draft,prices:Object.fromEntries(inputs.resources.map(r=>[r.id,r.basePrice]))})}>采用全部标准基价</button>
            {priceMode==='professional'?<><ProfessionalPriceGrid rows={priceRows} selectedId={selectedResource?.id??null} onSelect={setSelectedResourceId} disabled={editBlocked}
              onPriceChange={(id,value)=>{if(!editBlocked&&inputs.resources.some(r=>r.id===id))edit({...draft,prices:{...draft.prices,[id]:value}});}} onBatchChange={applyPriceBatch}/>
              <div className="professional-edit"><label>当前资源 <select aria-label="专业表格资源" value={selectedResource?.id??''} onChange={e=>setSelectedResourceId(e.target.value)}>{priceRows.map(r=><option key={r.id} value={r.id}>{r.index} · {r.kind} · {r.name}</option>)}</select></label>
              {selectedResource&&<label>采用价格 <input aria-label="专业表格采用价格" inputMode="decimal" {...draftFeedback(draft.prices[selectedResource.id]??'')} value={draft.prices[selectedResource.id]??''} disabled={editBlocked} onChange={e=>edit({...draft,prices:{...draft.prices,[selectedResource.id]:e.target.value}})}/></label>}
              <small>双击采用价格或聚焦表格后按 F2 编辑，上下键选择资源。可在编辑器粘贴单列多行价格（空值表示缺价）；整批校验通过后写入同一草稿，按当前保存模式提交。</small></div></>:<div className="grid-scroll"><table className="cost-grid" aria-label="工料机单价明细"><thead><tr><th scope="col">子目</th><th scope="col">资源</th><th scope="col">标准耗量</th><th scope="col">单位</th><th scope="col" className="numeric">标准基价</th><th scope="col" className="numeric">采用价格</th><th scope="col">类别</th><th scope="col" className="numeric">当前有效耗量</th><th scope="col" className="numeric">当前实际耗量</th><th scope="col" className="numeric">当前合价</th></tr></thead><tbody>{inputs.resources.map(r=><tr key={r.id}><td>{items.findIndex(i=>i.id===r.itemId)+1}</td><td id={resourceDescriptionPrefix+'-'+r.id}>{r.name}</td><td className="numeric">{r.consumptionPerBasis}</td><td>{r.unit}</td><td className="numeric">{r.basePrice}</td><td className="numeric"><input aria-label={'采用价格 '+(items.findIndex(i=>i.id===r.itemId)+1)+' '+r.kind} inputMode="decimal" {...draftFeedback(draft.prices[r.id]??'','decimal',true,resourceDescriptionPrefix+'-'+r.id)} value={draft.prices[r.id]??''} disabled={editBlocked} onChange={ev=>edit({...draft,prices:{...draft.prices,[r.id]:ev.target.value}})}/></td><td>{r.kind}</td><td className="numeric" data-testid={'price-current-effective-'+r.id}>{projectedDetail?.resources.get(r.id)?.effectiveConsumption??'—'}</td><td className="numeric" data-testid={'price-current-quantity-'+r.id}>{projectedDetail?.resources.get(r.id)?.actualQuantity??'—'}</td><td className="numeric" data-testid={'price-current-amount-'+r.id}>{projectedDetail?.resources.get(r.id)?.amount??'—'}</td></tr>)}</tbody></table></div>}
            {priceRows.length===0&&<p className="empty-grid">尚无资源，请先套用定额。</p>}
            <small>按已采用的资源实例显示，不合并不同子目价格；采用价格不等同于已批准市场价，实际耗量与合价仅来自已核对的当前计算明细。</small>
          </>}
          {tab==='fee'&&<><div className="sheet-heading"><h3>施工取费</h3><span>合成演示费用 · 比例 0—1</span><div className="grid-mode"><button aria-pressed={feeMode==='accessible'} onClick={()=>setFeeMode('accessible')}>可访问取费表</button><button aria-pressed={feeMode==='professional'} onClick={()=>setFeeMode('professional')}>专业取费表</button></div></div>
            <p>FEE-DEMO（合成演示费用，不是行业费率）</p>
            <div className="fee-layout"><div className="fee-matrix">
            {feeMode==='professional'?<ProfessionalFeeGrid row={{id:inputs.fee.feeCode,index:1,name:'合成演示费用',state:draft.feeState==='ENABLED'?'计取':draft.feeState==='DISABLED'?'不计取':'缺失',value:draft.feeState==='ENABLED'?draft.rate:'',amount:validCurrent?.fee??'—',editable:draft.feeState==='ENABLED'}} disabled={editBlocked||draft.feeState!=='ENABLED'} onRateChange={value=>{if(!editBlocked&&draft.feeState==='ENABLED')edit({...draft,rate:value});}}/>:<div className="grid-scroll"><table className="cost-grid" aria-label="当前施工取费明细"><thead><tr><th scope="col">费用编号</th><th scope="col">费用名称</th><th scope="col">计取状态</th><th scope="col" className="numeric">费率（比例）</th><th scope="col" className="numeric">当前有效费用</th></tr></thead><tbody><tr><td>{inputs.fee.feeCode}</td><td>合成演示费用</td><td>{draft.feeState==='ENABLED'?'计取':draft.feeState==='DISABLED'?'不计取':'缺失'}</td><td className="numeric">{draft.feeState==='ENABLED'?(draft.rate||'—'):'—'}</td><td className="numeric">{validCurrent?.fee??'—'}</td></tr></tbody></table></div>}
            </div><section className="fee-settings" aria-label="施工取费设置"><h4>计取设置</h4><div className="professional-edit"><label>计取状态 <select aria-label="计取状态" value={draft.feeState} disabled={editBlocked} onChange={ev=>edit({...draft,feeState:ev.target.value})}><option value="MISSING">缺失</option><option value="ENABLED">计取</option><option value="DISABLED">不计取</option></select></label> <label>费率 <input inputMode="decimal" {...draftFeedback(draft.rate,'fraction',draft.feeState==='ENABLED')} value={draft.rate} disabled={editBlocked||draft.feeState!=='ENABLED'} onChange={ev=>edit({...draft,rate:ev.target.value})}/></label></div>
            {feeMode==='professional'&&<small>双击费率列或聚焦表格后按 F2 编辑，计取状态由原生下拉框控制。金额仅显示服务端当前有效结果；未计算、修改中或失效时显示 —。</small>}
            </section></div>
            <section className="fee-composition" aria-label="当前费用组成"><h4>工程总费用组成（合成研发）</h4><table className="cost-grid"><thead><tr><th scope="col">直接费</th><th scope="col">取费</th><th scope="col">工程费合计</th></tr></thead><tbody><tr><td className="numeric">{validCurrent?.direct??'—'}</td><td className="numeric" data-testid="fee-composition-fee">{validCurrent?.fee??'—'}</td><td className="numeric" data-testid="fee-composition-total">{validCurrent?.total??'—'}</td></tr></tbody></table><small>仅显示实际当前计算返回的费用组成，不代入行业费率或新增取费类别。</small></section>
          </>}
          {tab==='report'&&<section aria-label="单位工程报表"><h3>单位工程计算明细</h3><p className="warning">合成研发验证 · 不可正式出具。仅预览或导出当前已保存的有效计算结果，金额与数量以精确十进制文本保存。</p>
            <ReportWorkspace scope="单位工程级 · 计算明细" label="单位工程报表目录" entries={[
              {id:'summary',label:'计算汇总',available:!!visibleReport,status:visibleReport?'已核对当前运行':'待预览'},
              {id:'items',label:'定额明细',available:!!visibleReport,status:visibleReport?visibleReport.items.length+' 条子目':'待预览'},
              {id:'resources',label:'工料机明细',available:!!visibleReport,status:visibleReport?visibleReport.resources.length+' 条资源实例':'待预览'},
              {id:'xs',label:'冻结换算追溯',available:!!visibleReport?.adjustments.length,status:visibleReport?(visibleReport.adjustments.length+' 项已保存换算'):'待预览'}
            ]}>
              <div className="toolbar report-toolbar"><button disabled={navigationBlocked||!validCurrent||!online} onClick={previewSectionReport}>预览计算明细</button>
                <button disabled={navigationBlocked||!visibleReport||!online} onClick={()=>void guarded(async()=>{try{await downloadReport(visibleReport!.run);}catch(e){setReport(null);throw e;}})}>导出 Excel</button><small>{visibleReport?'当前运行已核对 · 可按原门禁导出':'预览与下载均以服务端当前运行核验为准'}</small></div>
              {!validCurrent?<div className="report-empty" data-testid="section-report-blocked"><strong>当前结果不可用于报表</strong><p role="status">请先保存并取得当前有效计算结果。</p><button type="button" onClick={()=>setTab('book')}>返回造价书</button></div>:!visibleReport?<div className="report-empty"><strong>尚未取得已核对的报表明细</strong><p>点击预览计算明细，核对本次运行、定额及工料机冻结数据。</p></div>:null}
              {visibleReport&&<div className="report-paper" data-testid="section-report-preview">
                <header className="report-paper-head"><span>WCP · 研发参考预览</span><h4>单位工程计算明细</h4><p>{project.name} / {section.name}</p><small>非正式出具 · 纸面样式，不代表实际分页</small></header>
                <div tabIndex={-1} data-report-target="summary" className="report-paper-block"><h5>计算汇总</h5><p className="report-identity">修订 {visibleReport.run.inputRevision} · 运行 {visibleReport.run.runId} · {visibleReport.run.ruleVersion}</p>
                  <table className="cost-grid"><thead><tr><th scope="col">直接费</th><th scope="col">取费</th><th scope="col">合计</th></tr></thead><tbody><tr><td className="numeric">{visibleReport.run.direct}</td><td className="numeric">{visibleReport.run.fee}</td><td className="numeric" data-testid="report-total">{visibleReport.run.total}</td></tr></tbody></table></div>
                <div tabIndex={-1} data-report-target="items" className="report-paper-block"><h5>定额明细</h5><div className="grid-scroll"><table className="cost-grid"><thead><tr><th scope="col">定额编号</th><th scope="col">来源</th><th scope="col">工程量</th><th scope="col">直接费</th></tr></thead><tbody>{visibleReport.items.map(i=><tr key={i.itemId}><td>{i.quotaId}</td><td>{i.sourceRef}</td><td className="numeric">{i.quantity}</td><td className="numeric">{i.direct}</td></tr>)}</tbody></table></div></div>
                <div tabIndex={-1} data-report-target="resources" className="report-paper-block"><h5>工料机明细</h5><div className="grid-scroll"><table className="cost-grid"><thead><tr><th scope="col">资源来源</th><th scope="col">采用价格</th><th scope="col">实际消耗</th><th scope="col">金额</th></tr></thead><tbody>{visibleReport.resources.map(v=><tr key={v.instanceId}><td>{v.sourceId}</td><td className="numeric">{v.adoptedPrice}</td><td className="numeric">{v.amountQuantity}</td><td className="numeric">{v.amount}</td></tr>)}</tbody></table></div></div>
                {visibleReport.adjustments.length>0&&<div tabIndex={-1} data-report-target="xs" className="report-paper-block"><FrozenXsDetails adjustments={visibleReport.adjustments}/></div>}
              </div>}
            </ReportWorkspace>
          </section>}
          {tab==='history'&&<><h3>计算历史</h3><table><thead><tr><th>修订</th><th>运行状态</th><th>有效性</th><th>金额</th><th>操作</th></tr></thead><tbody>{runs.map(v=><tr key={v.run.runId}><td>{v.run.inputRevision}</td><td>{v.run.status}</td><td>{v.current&&!dirty&&!pending&&!conflict&&!needsRefresh?'当前':'历史'}</td><td>{v.run.total??'—'}</td><td><button disabled={busy} onClick={()=>void guarded(async()=>setTrace(await api<Trace>('/api/v1/calculations/'+v.run.runId+'/trace')))}>查看修订 {v.run.inputRevision} 过程</button></td></tr>)}</tbody></table></>}
        </div>
        {tab==='book'&&<aside className="quota-library"><h3>标准定额库</h3><form onSubmit={ev=>{ev.preventDefault();void guarded(async()=>setLibraryMatches(await api<Quota[]>('/api/v1/standards/'+section.configurationId+'/quotas?q='+encodeURIComponent(search))));}}><label>查额 <input value={search} onChange={ev=>setSearch(ev.target.value)}/></label><button disabled={busy||!online}>搜索</button></form>{libraryMatches.length===0&&<p className="empty-grid">没有匹配的定额</p>}{libraryMatches.map(q=><article key={q.id}><strong>{q.id}</strong><p>{q.name} · {q.basis} {q.unit}</p><small>{q.sourceRef}</small><p><button disabled={blocked||composing||dirty||!online||!serverHeld} onClick={()=>command('adopt',sp+'/items','POST',{quotaId:q.id,expectedRevision:section.inputRevision})}>套用定额 {q.id}</button></p></article>)}</aside>}
      {tab==='book'&&<section className="item-drawer" aria-label="当前定额子目详情">
        <div className="drawer-heading"><strong>子目明细</strong><span data-testid="selected-item">{selectedItem?selectedItem.quotaId+' · '+(selectedQuota?.name??'—'):'请选择定额子目'}</span>{selectedQuota&&<small>{selectedQuota.sourceRef}</small>}</div>
        <div className="drawer-grid">
          <section className="drawer-pane"><h3>工料机</h3>{selectedItem?<div className="grid-scroll"><table className="cost-grid"><thead><tr><th>资源</th><th>单位</th><th className="numeric">标准耗量</th><th className="numeric">标准基价</th><th className="numeric">采用价格</th></tr></thead><tbody data-testid="selected-resources">{selectedResources.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.unit}</td><td className="numeric">{r.consumptionPerBasis}</td><td className="numeric">{r.basePrice}</td><td className={'numeric '+((draft.prices[r.id]??'')!==(r.adoptedPrice??'')?'changed-value':'')}>{draft.prices[r.id]||'—'}</td></tr>)}</tbody></table></div>:<p className="empty-grid">选中子目后显示工料机明细。</p>}</section>
          <section className="drawer-pane"><h3>标准换算</h3>{selectedItem&&section.configurationId==='SYNTH-COASTAL-BUDGET-01'&&!dirty&&!pending&&!conflict&&!needsRefresh&&inputs?<XSReferencePreview key={section.id+':'+selectedItem.id+':'+section.inputRevision+':'+inputs.pricePlanVersionId+':'+inputs.ratePlanVersionId}
            sectionId={section.id} itemId={selectedItem.id} revision={section.inputRevision} priceVersion={inputs.pricePlanVersionId} rateVersion={inputs.ratePlanVersionId} resourceIds={selectedResources.map(r=>r.id)} headers={headers} disabled={busy||!online}
            initialFactors={selectedSavedXs?.factors} canAdopt={!editBlocked&&!composing&&online&&serverHeld}
            onAdopt={f=>editXs(selectedItem.id,f)}/>:<p>请选择已同步的合成普通子目；实际行业换算尚未启用。</p>}</section>
          <section className="drawer-pane"><h3>调整列表</h3>
            {selectedItem?<div data-testid="xs-adoption-state"><p>合成 XS：{xsText(selectedDraftXs)}</p>
              <small>依次为定额 / 人工 / 材料 / 船机系数</small>
              <p>{xsEqual(selectedDraftXs,selectedSavedXs?.factors)?(selectedSavedXs?'已保存 · 采用修订 '+selectedSavedXs.adoptedRevision:'未采用'):'待保存 · 原有效结果已隐藏'}</p>
              {selectedDraftXs&&<button type="button" disabled={editBlocked||composing} onClick={()=>editXs(selectedItem.id,undefined)}>撤销合成换算</button>}
              {!xsEqual(selectedDraftXs,selectedSavedXs?.factors)&&<button type="button" disabled={editBlocked||composing} onClick={()=>editXs(selectedItem.id,selectedSavedXs?.factors)}>还原已保存换算</button>}
            </div>:<p>请选择子目。</p>}
            <small>仅合成研发规则；真实标准条件及其他专业调整尚未开放。</small></section>
        </div>
      </section>}
      </div>
      <div className="result-strip"><strong>当前有效造价：</strong><output data-testid="current-total">{validCurrent?.total??'—'}</output><span>直接费 {validCurrent?.direct??'—'}</span><span>取费 {validCurrent?.fee??'—'}</span><span>标准 {section.configurationId} · 合成验证，不可出具</span></div>
      {trace&&<section className="trace" aria-label="计算过程详情"><div className="trace-heading"><h3>计算过程 · 修订 {trace.run.inputRevision}</h3><button type="button" onClick={()=>setTrace(null)}>关闭计算过程</button></div><div className="trace-content" tabIndex={0} aria-label="计算过程明细"><p>运行 {trace.run.runId} · {trace.run.engineVersion} · {trace.run.ruleVersion}</p><p>直接费 {trace.run.direct??'—'} / 取费 {trace.run.fee??'—'} / 合计 <output data-testid="trace-total">{trace.run.total??'—'}</output></p><p>{trace.roundingPolicy}；{trace.feeFormula}</p>
      {trace.issues.map((i,n)=><p key={n}>{i.code}：{i.targetId}</p>)}
      <table><thead><tr><th>定额来源</th><th>工程量</th><th>基数</th><th>倍率</th><th>直接费</th></tr></thead><tbody>{trace.items.map(i=><tr key={i.itemId}><td>{i.sourceRef}</td><td>{i.quantity??'—'}</td><td>{i.basis}</td><td>{i.factor??'—'}</td><td>{i.direct??'—'}</td></tr>)}</tbody></table>
      <table><thead><tr><th>资源来源</th><th>有效耗量</th><th>实际消耗</th><th>采用价</th><th>金额</th></tr></thead><tbody>{trace.resources.map(r=><tr key={r.instanceId}><td>{r.sourceId}</td><td>{r.consumptionPerBasis}</td><td>{r.amountQuantity??'—'}</td><td>{r.adoptedPrice??'—'}</td><td>{r.amount??'—'}</td></tr>)}</tbody></table>
      <FrozenXsDetails adjustments={trace.adjustments}/>
      </div></section>}
    </>}
  </section>;
}
