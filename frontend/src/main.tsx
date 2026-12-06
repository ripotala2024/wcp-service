import { Fragment, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Workbench } from './Workbench';
import { ProjectSectionsDisclosure } from './ProjectSectionsDisclosure';
import { ProjectAssociationPanel } from './ProjectAssociationPanel';
import { BaseDataPanel } from './BaseDataPanel';
import { ProjectSummaryPanel } from './ProjectSummaryPanel';
import { RateReferencePanel } from './RateReferencePanel';
import { OrdinaryReferencePanel } from './OrdinaryReferencePanel';
import type { WorkbenchHandle } from './Workbench';
import './style.css';

type Project = { id: string; tenantId: string; name: string; stage: string; revision: string; status: string };
type Login = { token: string };
type Session = { token: string; tenant: string; userId: string };
type ProjectSort = 'server'|'name-asc'|'name-desc';
const projectNameCollator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
const searchable=(value:string)=>value.normalize('NFKC').trim().toLocaleLowerCase('zh-CN');
const stageName=(stage:string)=>stage==='BUDGET'?'预算 (BUDGET)':stage;
type Envelope<T> = { data?: T; result?: T; success?: boolean; error?: { code?: string }; code?: number };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const result: Envelope<T> = await response.json();
  if (!response.ok || result.success === false) {
    throw new Error(result.error?.code ?? ('HTTP_' + response.status));
  }
  const data = result.data ?? result.result;
  if (data == null) throw new Error('INVALID_RESPONSE');
  return data;
}

function App() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [tenant, setTenant] = useState('');
  const [captcha, setCaptcha] = useState('');
  const [challenge, setChallenge] = useState('');
  const [image, setImage] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectQuery,setProjectQuery]=useState('');
  const [expandedProject,setExpandedProject]=useState<string|null>(null);
  // The inspection pane contains only an explicitly selected, already authorized list row.
  const [inspectionId,setInspectionId]=useState<string|null>(null);
  const [stageFilter,setStageFilter]=useState('');
  const [projectSort,setProjectSort]=useState<ProjectSort>('server');
  const searchInput=useRef<HTMLInputElement>(null);
  const stageOptions=[...new Set(projects.map(p=>p.stage))].sort();
  const term=searchable(projectQuery);
  const visibleProjects=projects.filter(p=>(!term||searchable(p.name).includes(term))&&(!stageFilter||p.stage===stageFilter));
  if(projectSort!=='server')visibleProjects.sort((a,b)=>(projectSort==='name-asc'?1:-1)*projectNameCollator.compare(a.name,b.name));
  const projectFiltersActive=projectQuery!==''||stageFilter!==''||projectSort!=='server';
  function resetProjectFilters(focus=false){
    setProjectQuery('');setStageFilter('');setProjectSort('server');setExpandedProject(null);setInspectionId(null);
    if(focus)searchInput.current?.focus();
  }
  const [selected, setSelected] = useState<Project | null>(null);
  const [initialSectionId,setInitialSectionId]=useState<string|null>(null);
  function openProject(p:Project,sectionId:string|null=null){
    setExpandedProject(null);setInspectionId(null);setInitialSectionId(sectionId);setSelected(p);
  }
  const [summaryProject,setSummaryProject]=useState<Project|null>(null);
  const [associatedProject,setAssociatedProject]=useState<Project|null>(null);
  const [baseDataOpen,setBaseDataOpen]=useState(false);
  const [rateReferenceOpen,setRateReferenceOpen]=useState(false);
  const [ordinaryReferenceOpen,setOrdinaryReferenceOpen]=useState(false);
  const [referenceReturnToCatalog,setReferenceReturnToCatalog]=useState(false);
  const [name, setName] = useState('');
  const [command, setCommand] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const workbench=useRef<WorkbenchHandle>(null);

  async function refreshCaptcha() {
    const key = crypto.randomUUID().replaceAll('-', '');
    setChallenge(key);
    setCaptcha('');
    setImage('');
    try {
      const data = await request<string>('/jeecg-boot/sys/randomImage/' + key);
      if (!data.startsWith('data:image/')) throw new Error('INVALID_CAPTCHA_IMAGE');
      setImage(data);
    } catch { setError('验证码加载失败，请重试。'); }
  }
  useEffect(() => { void refreshCaptcha(); }, []);

  function headers(s: { token: string; tenant: string }) {
    return { 'Content-Type': 'application/json', 'X-Access-Token': s.token, 'X-Tenant-Id': s.tenant, 'X-Version': 'v3' };
  }
  async function read(s: { token: string; tenant: string }) {
    setExpandedProject(null);setInspectionId(null);
    const rows = await request<Project[]>('/api/v1/projects', { headers: headers(s) });
    setProjects(rows);
    // Available stages come only from the authorized returned list.
    setStageFilter(old=>old&&rows.some(p=>p.stage===old)?old:'');
  }
  async function login() {
    setBusy(true); setError('');
    try {
      if (!/^[1-9][0-9]{0,8}$/.test(tenant)) throw new Error('INVALID_TENANT');
      const data = await request<Login>('/jeecg-boot/sys/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Version': 'v3' },
        body: JSON.stringify({ username, password, captcha, checkKey: challenge })
      });
      const provisional = { token: data.token, tenant };
      const identity = await request<{userId:string;tenantId:string}>('/api/v1/session',{headers:headers(provisional)});
      if(!identity.userId || identity.tenantId!==tenant) throw new Error('INVALID_SESSION_SCOPE');
      const s:Session = {...provisional,userId:identity.userId};
      // Do not persist credentials or tokens in browser storage.
      await read(s);
      resetProjectFilters();
      setSession(s); setPassword(''); setCaptcha(''); setCommand(crypto.randomUUID());
    } catch (e) {
      setError('登录或项目授权失败：' + (e instanceof Error ? e.message : 'UNKNOWN'));
      await refreshCaptcha();
    } finally { setBusy(false); }
  }
  async function create() {
    if (!session||busy||panelOpen) return;
    setBusy(true); setError('');
    try {
      await request<Project>('/api/v1/projects', {
        method: 'POST', headers: headers(session), body: JSON.stringify({ name, commandId: command })
      });
      setName(''); setCommand(crypto.randomUUID());
      await read(session);
      // Reveal the newly read project rather than silently leaving it filtered out.
      resetProjectFilters();
    } catch (e) { setError('操作未确认：' + (e instanceof Error ? e.message : 'UNKNOWN')); }
    finally { setBusy(false); }
  }

  const panelOpen=selected!==null||summaryProject!==null||associatedProject!==null||baseDataOpen||rateReferenceOpen||ordinaryReferenceOpen;
  const filterDisabled=busy||panelOpen;
  const inspectedProject=panelOpen?null:visibleProjects.find(p=>p.id===inspectionId)??null;
  const activeModule=selected||summaryProject||associatedProject?'workbench':baseDataOpen||rateReferenceOpen||ordinaryReferenceOpen?'base':'projects';
  function clearPanels(){
    setSelected(null);setInitialSectionId(null);setSummaryProject(null);setAssociatedProject(null);setBaseDataOpen(false);setRateReferenceOpen(false);setOrdinaryReferenceOpen(false);setReferenceReturnToCatalog(false);
    setExpandedProject(null);setInspectionId(null);
  }
  function navigateModule(target:'projects'|'base'){
    if(busy||activeModule===target)return;
    const open=()=>{clearPanels();if(target==='base')setBaseDataOpen(true);};
    if(selected){workbench.current?.requestNavigationExit(open);return;}
    open();
  }
  function openReference(kind:'rate'|'ordinary'){
    if(busy||(panelOpen&&!baseDataOpen))return;
    setReferenceReturnToCatalog(baseDataOpen);setBaseDataOpen(false);setExpandedProject(null);setInspectionId(null);
    if(kind==='rate')setRateReferenceOpen(true);else setOrdinaryReferenceOpen(true);
  }
  function closeReference(){setRateReferenceOpen(false);setOrdinaryReferenceOpen(false);setBaseDataOpen(referenceReturnToCatalog);setReferenceReturnToCatalog(false);}
  return <main className="app-shell">
    <h1>WCP 水运工程造价</h1>
    <p>开发验证 · 合成计价规则，不可作为实际行业造价出具</p>
    {error && <p role="alert">{error}</p>}
    {!session ? <form onSubmit={e => { e.preventDefault(); void login(); }}>
      <h2>登录</h2>
      <p><label>账号 <input required value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" /></label></p>
      <p><label>密码 <input required type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" /></label></p>
      <p><label>企业 ID <input required value={tenant} onChange={e => setTenant(e.target.value)} /></label></p>
      <p><label>验证码 <input required value={captcha} onChange={e => setCaptcha(e.target.value)} /></label>
        {image && <img alt="登录验证码" src={image} />}
        <button type="button" disabled={busy} onClick={() => void refreshCaptcha()}>刷新</button></p>
      <button disabled={busy || !image}>登录</button>
    </form> : <>
      <header className="application-nav">
        <nav aria-label="主导航">
          <button type="button" aria-current={activeModule==='projects'?'page':undefined} disabled={busy||activeModule==='projects'} onClick={()=>navigateModule('projects')}>项目管理</button>
          <button type="button" aria-current={activeModule==='workbench'?'page':undefined} disabled={busy||activeModule==='workbench'||!inspectedProject} onClick={()=>{if(inspectedProject)openProject(inspectedProject);}}>计价工作台</button>
          <button type="button" aria-current={activeModule==='base'?'page':undefined} disabled={busy||activeModule==='base'} onClick={()=>navigateModule('base')}>基础数据中心</button>
        </nav>
        <div className="application-session"><span>当前企业：{session.tenant}</span><button disabled={busy} onClick={() => {
        const clear=()=>{clearPanels(); setSession(null); setProjects([]); resetProjectFilters(); setName(''); setError(''); setCommand(crypto.randomUUID()); void refreshCaptcha();};
        if(selected){workbench.current?.requestSessionExit(clear);return;}
        clear();
      }}>清除本地会话</button></div>
      </header>
      <div className="application-scope" data-testid="application-scope">
        {activeModule==='projects'?'项目管理 / 已授权项目':activeModule==='workbench'?'计价工作台 / '+(selected?.name??summaryProject?.name??associatedProject?.name??'')+' / '+(selected?'单位工程':summaryProject?'项目报表':'关联文件'):'基础数据中心 / '+(baseDataOpen?'计价配置':rateReferenceOpen?'费率来源参考':'普通定额与取费参考')}
        {activeModule==='projects'&&<small>选择项目属性或展开单位工程后，可进入计价工作台。</small>}
      </div>
      {activeModule!=='workbench'&&<nav className="application-reference-nav" aria-label="来源参考入口">
        <button type="button" disabled={busy||rateReferenceOpen||ordinaryReferenceOpen} onClick={()=>openReference('rate')}>费率来源参考查询</button>
        <button type="button" disabled={busy||rateReferenceOpen||ordinaryReferenceOpen} onClick={()=>openReference('ordinary')}>普通定额双价格与取费参考</button>
      </nav>}
      {!panelOpen&&<section className="project-manager-page" data-testid="project-manager-page" aria-label="项目管理页面">
      <h2>项目列表</h2>
      <form onSubmit={e => { e.preventDefault(); void create(); }}>
        <label>预算项目名称 <input required maxLength={200} value={name} onChange={e => {
          setName(e.target.value); setCommand(crypto.randomUUID());
        }} disabled={busy||associatedProject!==null||baseDataOpen} /></label>
        <button disabled={busy||associatedProject!==null||baseDataOpen}>创建项目 / 重试</button>
      </form>
      <p><button disabled={busy||associatedProject!==null||baseDataOpen} onClick={async () => {
        setBusy(true); setError(''); try { await read(session); } catch { setError('读取失败'); } finally { setBusy(false); }
      }}>重新读取</button></p>
      <section aria-label="项目列表筛选及结果" className="project-list-panel">
        <div className="project-list-filters">
          <label>搜索项目名称 <input ref={searchInput} type="search" maxLength={200} value={projectQuery}
            disabled={filterDisabled} onChange={e=>{setExpandedProject(null);setInspectionId(null);setProjectQuery(e.target.value);}} /></label>
          <label>项目阶段 <select aria-label="项目阶段" value={stageFilter} disabled={filterDisabled} onChange={e=>{setExpandedProject(null);setInspectionId(null);setStageFilter(e.target.value);}}>
            <option value="">全部已读取阶段</option>{stageOptions.map(stage=><option key={stage} value={stage}>{stageName(stage)}</option>)}
          </select></label>
          <label>项目排序 <select aria-label="项目排序" value={projectSort} disabled={filterDisabled} onChange={e=>{setExpandedProject(null);setInspectionId(null);setProjectSort(e.target.value as ProjectSort);}}>
            <option value="server">原列表顺序</option><option value="name-asc">名称升序</option><option value="name-desc">名称降序</option>
          </select></label>
          <button type="button" disabled={filterDisabled||!projectFiltersActive} onClick={()=>resetProjectFilters(true)}>清除筛选</button>
          <span data-testid="project-list-count" aria-live="polite">显示 {visibleProjects.length} / {projects.length} 个项目</span>
        </div>
        <div className="project-dock-layout">
        <div className="project-dock-list"><div className="project-list-table"><table aria-label="已授权项目列表"><thead><tr>
          <th scope="col">项目名称</th><th scope="col">阶段</th><th scope="col">修订</th><th scope="col">状态</th><th scope="col">操作</th>
        </tr></thead>
          <tbody>{visibleProjects.map(p => {
            const expanded=!filterDisabled&&expandedProject===p.id;
            return <Fragment key={p.id}><tr className={inspectedProject?.id===p.id?'inspected-project-row':undefined}><td>{p.name}</td><td>{p.stage}</td><td>{p.revision}</td><td>{p.status}</td><td>
              <button type="button" aria-expanded={expanded} aria-controls={expanded?'project-sections-'+p.id:undefined}
                aria-label={(expanded?'折叠':'展开')+'单位工程 '+p.name} disabled={filterDisabled} onClick={()=>{setInspectionId(p.id);setExpandedProject(expanded?null:p.id);}}>{expanded?'折叠单位工程':'展开单位工程'}</button> <button type="button" aria-label={'查看项目属性 '+p.name} aria-pressed={inspectedProject?.id===p.id} disabled={filterDisabled} onClick={()=>setInspectionId(p.id)}>属性</button> <button disabled={filterDisabled} onClick={()=>openProject(p)}>打开项目</button> <button disabled={filterDisabled} onClick={()=>{setExpandedProject(null);setSummaryProject(p);}}>项目工程费汇总</button> <button type="button" aria-label={'关联文件 '+p.name} disabled={filterDisabled} onClick={()=>{setExpandedProject(null);setAssociatedProject(p);}}>关联文件</button>
            </td></tr>{expanded&&<tr className="project-section-expanded"><td colSpan={5}>
              <ProjectSectionsDisclosure key={session.tenant+':'+session.userId+':'+p.id} project={p} tenantId={session.tenant}
                headers={headers(session)} disabled={filterDisabled} onOpen={id=>openProject(p,id)}/>
            </td></tr>}</Fragment>;
          })}</tbody>
        </table></div>
        {visibleProjects.length===0&&<p className="empty-grid" data-testid="project-list-empty" role="status">{projects.length===0?'暂无可访问项目。可按权限创建预算项目或重新读取。':'没有找到项目，请清除筛选或新建项目。'}</p>}
        </div>
        <aside className="project-inspection" aria-label="项目属性">
          <header><strong>项目属性</strong><small>只读 · 已授权快照</small></header>
          {inspectedProject?<div data-testid="project-inspection">
            <h3>{inspectedProject.name}</h3>
            <dl><dt>计价阶段</dt><dd>{stageName(inspectedProject.stage)}</dd><dt>修订</dt><dd>{inspectedProject.revision}</dd><dt>状态</dt><dd>{inspectedProject.status}</dd><dt>所属企业</dt><dd>{session.tenant}</dd></dl>
            <p className="inspection-note">仅显示项目列表实际返回的属性。工程数量、工程费及配置须进入相应页面重新授权读取；此处不推算金额。</p>
          </div>:<p className="empty-grid" data-testid="project-inspection-empty">选择项目属性或展开单位工程，查看当前项目的已授权信息。</p>}
        </aside>
        </div>
        <small>仅筛选本次已授权并读取的项目；不查询其他企业或扩大访问范围。</small>
      </section>
      </section>}
      {baseDataOpen&&<BaseDataPanel key={session.tenant+':'+session.userId} headers={headers(session)} onClose={()=>setBaseDataOpen(false)}/>}
      {rateReferenceOpen&&<RateReferencePanel key={session.tenant+':'+session.userId} headers={headers(session)} onClose={closeReference}/>}
      {ordinaryReferenceOpen&&<OrdinaryReferencePanel key={session.tenant+':'+session.userId} headers={headers(session)} onClose={closeReference}/>}
      {associatedProject&&<ProjectAssociationPanel key={session.tenant+':'+session.userId+':'+associatedProject.id} project={associatedProject} tenantId={session.tenant} headers={headers(session)} onClose={()=>setAssociatedProject(null)}/>}
      {summaryProject&&<ProjectSummaryPanel key={summaryProject.id} project={summaryProject} identity={{userId:session.userId,tenantId:session.tenant}} headers={headers(session)} onClose={()=>setSummaryProject(null)}/>}
      {selected && <Workbench ref={workbench} key={selected.id} project={selected} initialSectionId={initialSectionId} identity={{userId:session.userId,tenantId:session.tenant}} headers={headers(session)} onClose={()=>{setSelected(null);setInitialSectionId(null);}} />}
    </>}
  </main>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
createRoot(root).render(<App />);
