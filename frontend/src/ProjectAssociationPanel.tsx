import {useAuthorizedSections} from './useAuthorizedSections';

/** Candidate read-only association view. "文件" here means the actually
 * adopted business version reference, not an uploaded physical file. */
export function ProjectAssociationPanel({project,tenantId,headers,onClose}:{
  project:{id:string;name:string};tenantId:string;headers:Record<string,string>;onClose:()=>void;
}){
  const {state,reload}=useAuthorizedSections(project.id,tenantId,headers);
  const rows=state.status==='ready'?state.rows.flatMap(section=>[
    {section,kind:'PRICE',label:'工料机价格方案',version:section.pricePlanVersionId},
    {section,kind:'RATE',label:'施工费率方案',version:section.ratePlanVersionId}
  ]):[];
  return <section className="workbench project-summary project-associations" aria-label="项目关联文件">
    <header className="wb-header"><div><h2>关联文件</h2><small>{project.name} · 当前采用版本 · 合成研发验证</small></div><button type="button" onClick={onClose}>关闭关联文件</button></header>
    <p className="warning">仅查看工程本次实际采用的独立价格及费率版本引用。“文件”为业务关联概念，不表示已上传文件、正式地区价格或行业费率。共享、复制、切换版本、修改传播及正式出具尚未开放。</p>
    <div className="toolbar"><button type="button" disabled={state.status==='loading'} onClick={reload}>重新读取关联文件</button>
      {state.status==='ready'&&<span data-testid="association-count" aria-live="polite">已读取 {state.rows.length} 个单位工程 · {rows.length} 条关联版本</span>}
    </div>
    {state.status==='loading'&&<p role="status" className="message">正在读取项目的已授权关联版本…</p>}
    {state.status==='error'&&<p role="alert" className="warning">{state.message}</p>}
    {state.status==='ready'&&<>
      {state.rows.length===0?<p className="empty-grid" role="status">此项目暂无已读取单位工程的关联版本。</p>:<div className="grid-scroll"><table className="cost-grid" aria-label="当前关联版本">
        <thead><tr><th scope="col">单位工程</th><th scope="col">计价配置</th><th scope="col">输入修订</th><th scope="col">关联类型</th><th scope="col">实际采用版本 ID</th><th scope="col">作用域</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.section.id+':'+row.kind} data-testid="associated-plan-row" data-kind={row.kind}>
          <td>{row.section.name}</td><td>{row.section.configurationId}</td><td className="numeric">{row.section.inputRevision}</td>
          <td>{row.label}</td><td className="association-version" data-testid="associated-plan-version">{row.version}</td><td>单位工程</td>
        </tr>)}</tbody>
      </table></div>}
      <p className="message">{state.rows.length===100?'本次单位工程读取达到100条上限，可能存在未显示记录。':''}以上为读取时快照，不自动刷新或改变工程输入；历史计算与冻结报表仍使用各自原绑定版本，不将当前版本当作历史依赖。</p>
    </>}
  </section>;
}
