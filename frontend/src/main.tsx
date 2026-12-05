import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Workbench } from './Workbench';
import { ProjectSummaryPanel } from './ProjectSummaryPanel';
import { RateReferencePanel } from './RateReferencePanel';
import { OrdinaryReferencePanel } from './OrdinaryReferencePanel';
import type { WorkbenchHandle } from './Workbench';
import './style.css';

type Project = { id: string; tenantId: string; name: string; stage: string; revision: string; status: string };
type Login = { token: string };
type Session = { token: string; tenant: string; userId: string };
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
  const [selected, setSelected] = useState<Project | null>(null);
  const [summaryProject,setSummaryProject]=useState<Project|null>(null);
  const [rateReferenceOpen,setRateReferenceOpen]=useState(false);
  const [ordinaryReferenceOpen,setOrdinaryReferenceOpen]=useState(false);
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
    const rows = await request<Project[]>('/api/v1/projects', { headers: headers(s) });
    setProjects(rows);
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
      setSession(s); setPassword(''); setCaptcha(''); setCommand(crypto.randomUUID());
    } catch (e) {
      setError('登录或项目授权失败：' + (e instanceof Error ? e.message : 'UNKNOWN'));
      await refreshCaptcha();
    } finally { setBusy(false); }
  }
  async function create() {
    if (!session) return;
    setBusy(true); setError('');
    try {
      await request<Project>('/api/v1/projects', {
        method: 'POST', headers: headers(session), body: JSON.stringify({ name, commandId: command })
      });
      setName(''); setCommand(crypto.randomUUID());
      await read(session);
    } catch (e) { setError('操作未确认：' + (e instanceof Error ? e.message : 'UNKNOWN')); }
    finally { setBusy(false); }
  }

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
      <h2>项目列表</h2>
      <p>当前企业：{session.tenant} <button disabled={busy} onClick={() => {
        const clear=()=>{setSelected(null); setSummaryProject(null); setRateReferenceOpen(false); setOrdinaryReferenceOpen(false); setSession(null); setProjects([]); setName(''); setError(''); setCommand(crypto.randomUUID()); void refreshCaptcha();};
        if(selected){workbench.current?.requestSessionExit(clear);return;}
        clear();
      }}>清除本地会话</button></p>
      <p><button disabled={busy||selected!==null||summaryProject!==null||rateReferenceOpen||ordinaryReferenceOpen} onClick={()=>setRateReferenceOpen(true)}>费率来源参考查询</button> <button disabled={busy||selected!==null||summaryProject!==null||rateReferenceOpen||ordinaryReferenceOpen} onClick={()=>setOrdinaryReferenceOpen(true)}>普通定额双价格与取费参考</button></p>
      <form onSubmit={e => { e.preventDefault(); void create(); }}>
        <label>预算项目名称 <input required maxLength={200} value={name} onChange={e => {
          setName(e.target.value); setCommand(crypto.randomUUID());
        }} disabled={busy} /></label>
        <button disabled={busy}>创建项目 / 重试</button>
      </form>
      <p><button disabled={busy} onClick={async () => {
        setBusy(true); setError(''); try { await read(session); } catch { setError('读取失败'); } finally { setBusy(false); }
      }}>重新读取</button></p>
      <table><thead><tr><th>项目名称</th><th>阶段</th><th>修订</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>{projects.map(p => <tr key={p.id}><td>{p.name}</td><td>{p.stage}</td><td>{p.revision}</td><td>{p.status}</td><td><button disabled={busy || selected !== null || summaryProject!==null||rateReferenceOpen||ordinaryReferenceOpen} onClick={() => setSelected(p)}>打开项目</button> <button disabled={busy || selected!==null || summaryProject!==null||rateReferenceOpen||ordinaryReferenceOpen} onClick={()=>setSummaryProject(p)}>项目工程费汇总</button></td></tr>)}</tbody>
      </table>
      {rateReferenceOpen&&<RateReferencePanel key={session.tenant+':'+session.userId} headers={headers(session)} onClose={()=>setRateReferenceOpen(false)}/>}
      {ordinaryReferenceOpen&&<OrdinaryReferencePanel key={session.tenant+':'+session.userId} headers={headers(session)} onClose={()=>setOrdinaryReferenceOpen(false)}/>}
      {summaryProject&&<ProjectSummaryPanel key={summaryProject.id} project={summaryProject} identity={{userId:session.userId,tenantId:session.tenant}} headers={headers(session)} onClose={()=>setSummaryProject(null)}/>}
      {selected && <Workbench ref={workbench} key={selected.id} project={selected} identity={{userId:session.userId,tenantId:session.tenant}} headers={headers(session)} onClose={() => setSelected(null)} />}
    </>}
  </main>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
createRoot(root).render(<App />);
