// Server edit qualification is separate from the origin-local journal lock.
// Keep proof in memory only; a receipt's business payload never includes it.
export type LeaseProof={leaseId:string;fence:string};
type Reply=LeaseProof&{expiresAt:string};
type Phase='none'|'checking'|'held'|'occupied'|'lost'|'unavailable';
export type ServerLeaseState={sectionId:string|null;phase:Phase;formerlyHeld:boolean};
type Held={id:string;proof:LeaseProof;deadline:number};
type Envelope<T>={data?:T;error?:{code?:string}};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
class LeaseError extends Error {}
export function createServerEditLease(headers:Record<string,string>,notify:(s:ServerLeaseState)=>void){
  const clientId=crypto.randomUUID();
  let held:Held|null=null;
  let state:ServerLeaseState={sectionId:null,phase:'none',formerlyHeld:false};
  let generation=0,disposed=false;
  let queue:Promise<unknown>=Promise.resolve();
  function publish(sectionId:string|null,phase:Phase,formerlyHeld=false){
    state={sectionId,phase,formerlyHeld};
    if(!disposed)notify(state);
  }
  function serial<T>(fn:()=>Promise<T>):Promise<T>{
    const task=queue.then(fn,fn);
    queue=task.catch(()=>{});
    return task;
  }
  async function request<T>(id:string,action:string,body:object,release=false):Promise<T>{
    const controller=new AbortController();
    const timer=window.setTimeout(()=>controller.abort(),release?3000:10000);
    try{
      const response=await fetch('/api/v1/sections/'+id+'/edit-lease/'+action,{
        method:'POST',headers,body:JSON.stringify(body),cache:'no-store',
        keepalive:release,signal:controller.signal
      });
      const result=await response.json() as Envelope<T>;
      if(!response.ok||result.data==null)throw new LeaseError(result.error?.code??'LEASE_UNAVAILABLE');
      return result.data;
    }finally{window.clearTimeout(timer);}
  }
  function checked(reply:Reply):LeaseProof{
    if(typeof reply?.leaseId!=='string'||!uuid.test(reply.leaseId)||
      typeof reply.fence!=='string'||!/^[1-9][0-9]{0,18}$/.test(reply.fence)||
      typeof reply.expiresAt!=='string'||!Number.isFinite(Date.parse(reply.expiresAt)))throw new LeaseError('INVALID_LEASE_RESPONSE');
    return {leaseId:reply.leaseId,fence:reply.fence};
  }
  async function releaseProof(old:Held){
    try{await request(old.id,'release',old.proof,true);}catch{/* Server expiry remains authoritative. */}
  }
  function failure(id:string,err:unknown,formerlyHeld:boolean){
    const code=err instanceof Error?err.message:'';
    const phase:Phase=code==='EDIT_LEASE_OCCUPIED'?'occupied':
      code==='EDIT_LEASE_LOST'||code==='FORBIDDEN'||code==='UNAUTHENTICATED'?'lost':'unavailable';
    if(phase==='occupied'||phase==='lost')held=null;
    publish(id,phase,formerlyHeld);
    return false;
  }
  async function renewHeld(old:Held,ticket:number):Promise<boolean>{
    try{
      const start=performance.now();
      const next=checked(await request<Reply>(old.id,'renew',old.proof));
      if(next.leaseId!==old.proof.leaseId||next.fence!==old.proof.fence)throw new LeaseError('INVALID_LEASE_RESPONSE');
      if(disposed||generation!==ticket)return false;
      // The server renewed for 120 s; use a conservative monotonic local budget,
      // not the client wall clock or the lifetime of an acquire replay.
      held={id:old.id,proof:next,deadline:start+110000};
      publish(old.id,'held',true);
      return true;
    }catch(err){return disposed||generation!==ticket?false:failure(old.id,err,true);}
  }
  function open(id:string):Promise<boolean>{
    return serial(async()=>{
      if(disposed)return false;
      const ticket=++generation;
      const old=held;
      const formerlyHeld=state.sectionId===id&&state.formerlyHeld;
      publish(id,'checking',formerlyHeld);
      held=null;
      if(old&&old.id!==id)await releaseProof(old);
      try{
        const proof=checked(await request<Reply>(id,'acquire',{clientId}));
        const next:Held={id,proof,deadline:0};
        if(disposed||generation!==ticket){await releaseProof(next);return false;}
        held=next;
        return await renewHeld(next,ticket);
      }catch(err){
        if(disposed||generation!==ticket)return false;
        // A transport failure on reacquire must not lose a known proof.
        if(old?.id===id)held=old;
        return failure(id,err,formerlyHeld);
      }
    });
  }
  function renew(requireConfirmation=true):Promise<boolean>{
    if(disposed||!held)return Promise.resolve(false);
    const old=held,ticket=generation;
    // A normal heartbeat need not interrupt an in-cell editor while the
    // previous proof is still conservatively valid. Reconnect, expiry, or
    // an already uncertain lease must remain fail-closed during confirmation.
    if(requireConfirmation||state.phase!=='held'||performance.now()>=old.deadline)publish(old.id,'checking',true);
    return serial(async()=>{
      if(disposed||generation!==ticket||held?.proof.leaseId!==old.proof.leaseId)return false;
      return renewHeld(old,ticket);
    });
  }
  function proof(id:string):LeaseProof|null{
    return !disposed&&state.phase==='held'&&held?.id===id&&performance.now()<held.deadline?held.proof:null;
  }
  function invalidate(id:string){
    if(state.sectionId!==id)return;
    generation++;held=null;
    publish(id,'lost',true);
  }
  function release():Promise<void>{
    const old=held;
    generation++;held=null;publish(null,'none');
    return serial(async()=>{if(old)await releaseProof(old);});
  }
  function dispose(){
    disposed=true;generation++;
    const old=held;held=null;
    if(old)void releaseProof(old);
  }
  return {open,renew,proof,invalidate,release,dispose};
}
