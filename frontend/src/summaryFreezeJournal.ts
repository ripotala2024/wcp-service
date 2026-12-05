import type {Identity} from './localDraft';

export type FreezeMember={sectionId:string;runId:string};
export type FreezeIntent={commandId:string;members:FreezeMember[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function object(x:unknown):x is Record<string,unknown>{return x!==null&&typeof x==='object'&&!Array.isArray(x);}
function keys(x:Record<string,unknown>,expected:string[]){return Object.keys(x).sort().join('|')===expected.sort().join('|');}
function member(x:unknown):x is FreezeMember{return object(x)&&keys(x,['sectionId','runId'])&&typeof x.sectionId==='string'&&uuid.test(x.sectionId)&&typeof x.runId==='string'&&uuid.test(x.runId);}
export function freezeKey(identity:Identity,project:string){
  if(!identity.userId||!identity.tenantId||!uuid.test(project))throw new Error('INVALID_FREEZE_SCOPE');
  return 'wcp:summary-freeze:v1:'+JSON.stringify([identity.userId,identity.tenantId,project]);
}
export function parseFreeze(raw:string|null):FreezeIntent|null{
  if(raw===null)return null;
  if(raw.length>20000)throw new Error('INVALID_FREEZE_JOURNAL');
  const x:unknown=JSON.parse(raw);
  if(!object(x)||!keys(x,['commandId','members'])||typeof x.commandId!=='string'||!uuid.test(x.commandId)||
    !Array.isArray(x.members)||!x.members.length||x.members.length>100||!x.members.every(member)||
    new Set(x.members.map(m=>m.sectionId)).size!==x.members.length)throw new Error('INVALID_FREEZE_JOURNAL');
  return {commandId:x.commandId,members:x.members.map(m=>({sectionId:m.sectionId,runId:m.runId}))};
}
export function sameFreeze(a:FreezeIntent,b:FreezeIntent){
  return a.commandId===b.commandId&&JSON.stringify(a.members)===JSON.stringify(b.members);
}
// Cooperative same-origin serialization only. The server still authorizes and checks the exact receipt.
export async function withFreezeLock<T>(key:string,action:()=>Promise<T>):Promise<T>{
  if(!navigator.locks?.request)throw new Error('FREEZE_LOCAL_LOCK_UNAVAILABLE');
  return navigator.locks.request(key,{mode:'exclusive',ifAvailable:true},async lock=>{
    if(!lock)throw new Error('FREEZE_LOCAL_LOCK_OCCUPIED');
    return action();
  });
}
