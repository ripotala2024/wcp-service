import { useEffect, useState } from 'react';
import {authorizedSectionList} from './sectionList';
import type {SectionSummary} from './sectionList';

type State={status:'loading'}|{status:'error';message:string}|{status:'ready';rows:SectionSummary[]};
const calculationNames:Record<string,string>={NOT_CALCULATED:'未计算',STALE:'结果已失效',FAILED:'计算失败',VALID:'已有计算结果',RUNNING:'计算中'};

/** Expand only the requested project; never acquire an edit lease for disclosure. */
export function ProjectSectionsDisclosure({project,tenantId,headers,disabled,onOpen}:{
  project:{id:string;name:string};tenantId:string;headers:Record<string,string>;disabled:boolean;onOpen:(sectionId:string)=>void;
}){
  const [state,setState]=useState<State>({status:'loading'});
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const run=async()=>{
      setState({status:'loading'});
      try{
        const response=await fetch('/api/v1/projects/'+project.id+'/sections',{headers,cache:'no-store',signal:controller.signal});
        if(!response.ok)throw new Error('SECTION_LIST_READ_FAILED');
        const body:unknown=await response.json();
        if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('INVALID_SECTION_LIST_SCOPE');
        const rows=authorizedSectionList((body as Record<string,unknown>).data,tenantId,project.id);
        if(!controller.signal.aborted)setState({status:'ready',rows});
      }catch(e){
        if(!controller.signal.aborted)setState({status:'error',message:e instanceof Error&&e.message==='INVALID_SECTION_LIST_SCOPE'?
          '单位工程列表范围或身份不一致，已拒绝显示。':'读取单位工程失败，请重试。'});
      }
    };
    void run();
    return()=>controller.abort();
  },[project.id,tenantId,attempt]);
  return <section id={'project-sections-'+project.id} aria-label={'单位工程列表 '+project.name} className="project-sections-disclosure">
    <header><strong>单位工程 · {project.name}</strong><button type="button" disabled={disabled||state.status==='loading'} onClick={()=>{setState({status:'loading'});setAttempt(n=>n+1);}}>重新读取单位工程</button></header>
    {state.status==='loading'&&<p role="status">正在读取已授权单位工程…</p>}
    {state.status==='error'&&<p role="alert" className="warning">{state.message}</p>}
    {state.status==='ready'&&<>
      {state.rows.length===0?<p role="status">此项目暂无已读取单位工程，请打开项目创建。</p>:<ul aria-label="已读取单位工程">
        {state.rows.map(row=><li key={row.id} data-testid="project-section-row">
          <strong>{row.name}</strong><span>{row.professional} · {row.stage} · {row.configurationId}</span>
          <span>修订 {row.inputRevision} · {calculationNames[row.calculationState]??'状态待核对'}</span>
          <button type="button" disabled={disabled} aria-label={'进入造价书 '+row.name} onClick={()=>onOpen(row.id)}>进入造价书</button>
        </li>)}
      </ul>}
      <small>{state.rows.length===100?'本次读取已达100条上限，可能仍有未显示的工程。':'已读取 '+state.rows.length+' 个单位工程。'}仅为读取时的列表摘要，进入工作台会重新授权、核对修订和编辑资格。</small>
    </>}
  </section>;
}
