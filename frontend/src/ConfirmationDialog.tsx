import { useId, useLayoutEffect, useRef, useState } from 'react';

type Request = {title:string;message:string;confirmLabel:string;onConfirm:()=>void;danger?:boolean;items?:readonly string[]};

function ConfirmationDialog({request,resolve}:{request:Request;resolve:(confirmed:boolean)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const cancel=useRef<HTMLButtonElement>(null);
  const titleId=useId(),messageId=useId();
  useLayoutEffect(()=>{
    const node=dialog.current;
    if(!node)return;
    const previous=document.activeElement;
    node.showModal();
    cancel.current?.focus();
    return()=>{
      if(node.open)node.close();
      if(previous instanceof HTMLElement&&previous.isConnected&&!previous.matches(':disabled'))previous.focus({preventScroll:true});
    };
  },[]);
  return <dialog ref={dialog} className="confirmation-dialog" aria-labelledby={titleId} aria-describedby={messageId}
    onCancel={event=>{event.preventDefault();resolve(false);}}>
    <h2 id={titleId}>{request.title}</h2>
    <p id={messageId}>{request.message}</p>
    {request.items&&<ul className="confirmation-scope" aria-label="待核对导出范围">{request.items.map((item,i)=><li key={i}>{item}</li>)}</ul>}
    <div className="confirmation-actions">
      <button type="button" ref={cancel} onClick={()=>resolve(false)}>取消</button>
      <button type="button" className={request.danger?'confirmation-danger':'confirmation-primary'} onClick={()=>resolve(true)}>{request.confirmLabel}</button>
    </div>
  </dialog>;
}

/** One pending user choice at a time. Cancel never executes the action. */
export function useConfirmation(){
  const [request,setRequest]=useState<Request|null>(null);
  const pending=useRef<Request|null>(null);
  function ask(next:Request){
    if(pending.current)return;
    pending.current=next;setRequest(next);
  }
  function resolve(confirmed:boolean){
    const current=pending.current;
    if(!current)return;
    pending.current=null;setRequest(null);
    if(confirmed)current.onConfirm();
  }
  return {ask,isOpen:request!==null,element:request?<ConfirmationDialog request={request} resolve={resolve}/>:null};
}
