// Cooperative, origin-local exclusive lease for a single user/tenant/project/section journal.
// Not a distributed edit lock; server authorization, revision and receipt checks remain mandatory.
export function createJournalLease() {
  let generation=0;
  let scope:string|null=null;
  let releaseHeld:(()=>void)|null=null;
  function release() {
    generation++;
    scope=null;
    const done=releaseHeld;
    releaseHeld=null;
    done?.();
  }
  function owns(key:string) {
    return scope===key&&releaseHeld!==null;
  }
  async function acquire(key:string):Promise<boolean> {
    if(owns(key))return true;
    release();
    if(!navigator.locks?.request)return false;
    const attempt=generation;
    return new Promise<boolean>(resolve=>{
      navigator.locks.request('wcp:journal-lease:'+key,{mode:'exclusive',ifAvailable:true},lock=>{
        if(!lock||attempt!==generation){resolve(false);return;}
        return new Promise<void>(done=>{
          scope=key;
          releaseHeld=done;
          resolve(true);
        });
      }).catch(()=>resolve(false));
    });
  }
  return {acquire,release,owns};
}
