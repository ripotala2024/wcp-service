// Development-only local journal; no credentials or complete server snapshots.
export type Change = {type:string;[key:string]:string|null};
export type Journal = {revision:string;changes:Change[];commandId:string|null};
export type Identity = {userId:string;tenantId:string};
export type XsFactors={quotaFactor:string;laborFactor:string;materialFactor:string;machineFactor:string};
export const xsKeys=['quotaFactor','laborFactor','materialFactor','machineFactor'] as const;
const xsDecimal=/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/;
export function validXs(x:unknown):x is XsFactors{
  return object(x)&&keys(x,[...xsKeys])&&xsKeys.every(k=>typeof x[k]==='string'&&xsDecimal.test(x[k] as string));
}
export function xsFromChange(c:Change):XsFactors|null{
  if(c.state!=='ENABLED')return null;
  const x={quotaFactor:c.quotaFactor,laborFactor:c.laborFactor,materialFactor:c.materialFactor,machineFactor:c.machineFactor};
  return validXs(x)?x:null;
}
export function xsEqual(a:XsFactors|undefined,b:XsFactors|undefined){
  return a===b||!!a&&!!b&&xsKeys.every(k=>a[k]===b[k]);
}
export function xsChange(itemId:string,factors:XsFactors|undefined):Change{
  return {type:'SET_XS',itemId,state:factors?'ENABLED':'DISABLED',quotaFactor:factors?.quotaFactor??null,
    laborFactor:factors?.laborFactor??null,materialFactor:factors?.materialFactor??null,machineFactor:factors?.machineFactor??null};
}
export function xsText(x:XsFactors|undefined){return x?xsKeys.map(k=>x[k]).join(' / '):'未采用';}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function object(x:unknown):x is Record<string,unknown> {return x!==null&&typeof x==='object'&&!Array.isArray(x);}
function keys(x:Record<string,unknown>,expected:string[]) {return Object.keys(x).sort().join('|')===expected.sort().join('|');}
function value(x:unknown) {return x===null||(typeof x==='string'&&x.length<=128);}
function validChange(x:unknown):x is Change {
  if(!object(x))return false;
  if(x.type==='SET_XS')return keys(x,['type','itemId','state',...xsKeys])&&typeof x.itemId==='string'&&uuid.test(x.itemId)&&
    (x.state==='ENABLED'?xsKeys.every(k=>typeof x[k]==='string'&&xsDecimal.test(x[k] as string)):
      x.state==='DISABLED'&&xsKeys.every(k=>x[k]===null));
  if(!value(x.value))return false;
  if(x.type==='SET_QUANTITY')return keys(x,['type','itemId','unit','value'])&&typeof x.itemId==='string'&&uuid.test(x.itemId)&&typeof x.unit==='string'&&/^[A-Za-z0-9]{1,24}$/.test(x.unit);
  if(x.type==='SET_PRICE')return keys(x,['type','resourceInstanceId','value'])&&typeof x.resourceInstanceId==='string'&&uuid.test(x.resourceInstanceId);
  if(x.type==='SET_RATE')return keys(x,['type','feeCode','state','value'])&&x.feeCode==='FEE-DEMO'&&typeof x.state==='string'&&['ENABLED','DISABLED','MISSING'].includes(x.state)&&(x.state==='ENABLED'||x.value===null);
  return false;
}
export function draftKey(identity:Identity,project:string,section:string) {
  if(!identity.userId||!identity.tenantId||!uuid.test(project)||!uuid.test(section))throw new Error('INVALID_DRAFT_SCOPE');
  return 'wcp:draft:v1:'+JSON.stringify([identity.userId,identity.tenantId,project,section]);
}
export function readJournal(key:string):Journal|null {
  const raw=localStorage.getItem(key);
  if(raw===null)return null;
  if(raw.length>200000)throw new Error('LOCAL_DRAFT_TOO_LARGE');
  const x:unknown=JSON.parse(raw);
  if(!object(x)||!keys(x,['revision','changes','commandId'])||typeof x.revision!=='string'||!/^(0|[1-9][0-9]{0,17})$/.test(x.revision)||
     !Array.isArray(x.changes)||x.changes.length===0||x.changes.length>1000||!x.changes.every(validChange)||
     !(x.commandId===null||(typeof x.commandId==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x.commandId))))throw new Error('INVALID_LOCAL_DRAFT');
  const targets=x.changes.map(c=>c.type+':'+(c.itemId??c.resourceInstanceId??c.feeCode));
  if(new Set(targets).size!==targets.length)throw new Error('DUPLICATE_LOCAL_DRAFT_TARGET');
  return {revision:x.revision,changes:x.changes,commandId:x.commandId as string|null};
}
export function writeJournal(key:string,entry:Journal|null) {
  if(entry===null||entry.changes.length===0){localStorage.removeItem(key);return;}
  if(!entry.changes.every(validChange)||entry.changes.length>1000)throw new Error('INVALID_LOCAL_DRAFT');
  const raw=JSON.stringify(entry);
  if(raw.length>200000)throw new Error('LOCAL_DRAFT_TOO_LARGE');
  localStorage.setItem(key,raw);
}
