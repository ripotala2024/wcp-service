import {useEffect,useState} from 'react';
import {authorizedSectionList} from './sectionList';
import type {SectionSummary} from './sectionList';

export type SectionListState={status:'loading'}|{status:'error';message:string}|{status:'ready';rows:SectionSummary[]};

/** Only reads the one explicitly selected project; no persistence or leases. */
export function useAuthorizedSections(projectId:string,tenantId:string,headers:Record<string,string>){
  const [state,setState]=useState<SectionListState>({status:'loading'});
  const [attempt,setAttempt]=useState(0);
  const token=headers['X-Access-Token'];
  useEffect(()=>{
    const controller=new AbortController();
    const run=async()=>{
      setState({status:'loading'});
      try{
        const response=await fetch('/api/v1/projects/'+projectId+'/sections',{headers,cache:'no-store',signal:controller.signal});
        if(!response.ok)throw new Error('SECTION_LIST_READ_FAILED');
        const body:unknown=await response.json();
        if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('INVALID_SECTION_LIST_SCOPE');
        const envelope=body as Record<string,unknown>;
        if(envelope.success===false)throw new Error('SECTION_LIST_READ_FAILED');
        const rows=authorizedSectionList(envelope.data,tenantId,projectId);
        if(!controller.signal.aborted)setState({status:'ready',rows});
      }catch(e){
        if(!controller.signal.aborted)setState({status:'error',message:e instanceof Error&&e.message==='INVALID_SECTION_LIST_SCOPE'?
          '单位工程列表范围或身份不一致，已拒绝显示。':'读取单位工程失败，请重试。'});
      }
    };
    void run();
    return()=>controller.abort();
  },[projectId,tenantId,token,attempt]);
  function reload(){setState({status:'loading'});setAttempt(n=>n+1);}
  return {state,reload};
}
