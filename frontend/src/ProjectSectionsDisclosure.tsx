import {useAuthorizedSections} from './useAuthorizedSections';

const calculationNames:Record<string,string>={NOT_CALCULATED:'未计算',STALE:'结果已失效',FAILED:'计算失败',VALID:'已有计算结果',RUNNING:'计算中'};

/** Expand only the requested project; never acquire an edit lease for disclosure. */
export function ProjectSectionsDisclosure({project,tenantId,headers,disabled,onOpen}:{
  project:{id:string;name:string};tenantId:string;headers:Record<string,string>;disabled:boolean;onOpen:(sectionId:string)=>void;
}){
  const {state,reload}=useAuthorizedSections(project.id,tenantId,headers);
  return <section id={'project-sections-'+project.id} aria-label={'单位工程列表 '+project.name} className="project-sections-disclosure">
    <header><strong>单位工程 · {project.name}</strong><button type="button" disabled={disabled||state.status==='loading'} onClick={reload}>重新读取单位工程</button></header>
    {state.status==='loading'&&<p role="status">正在读取已授权单位工程…</p>}
    {state.status==='error'&&<p role="alert" className="warning">{state.message}</p>}
    {state.status==='ready'&&<>
      {state.rows.length===0?<p role="status">此项目暂无已读取单位工程，请打开项目创建。</p>:<ul aria-label="已读取单位工程">
        {state.rows.map(row=><li key={row.id} data-testid="project-section-row">
          <strong>{row.name}</strong><span>{row.professional} · {row.stage} · {row.configurationId}</span>
          <span>修订 {row.inputRevision} · {Object.hasOwn(calculationNames,row.calculationState)?calculationNames[row.calculationState]:'状态待核对'}</span>
          <button type="button" disabled={disabled} aria-label={'进入造价书 '+row.name} onClick={()=>onOpen(row.id)}>进入造价书</button>
        </li>)}
      </ul>}
      <small>{state.rows.length===100?'本次读取已达100条上限，可能仍有未显示的工程。':'已读取 '+state.rows.length+' 个单位工程。'}仅为读取时的列表摘要，进入工作台会重新授权、核对修订和编辑资格。</small>
    </>}
  </section>;
}
