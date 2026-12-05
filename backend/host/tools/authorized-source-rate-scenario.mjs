// Explicitly authorized local scenario for a real-source *reference* run.
// Neither this parser nor matching/replay proves an approval or G05 golden.
import {createHash} from 'node:crypto';
import {openSync,closeSync,fstatSync,lstatSync,readFileSync,realpathSync,constants} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SOURCE_REVISION} from './reference-import.mjs';

export const VERSION='WCP-AUTHORIZED-SOURCE-RATE-SCENARIO-1';
const MAX_BYTES=32768;
const REPO=fileURLToPath(new URL('../../../',import.meta.url));
const CODES=['Aqwm','Lssg','Dyjye','Cldy','Sgfz','Sgjtc','Whgctc','Qygl','Lr','ShbxZfgjj','Sj'];
const KEYS=['rateProjectId','feeType','feeRateName','distanceBand','regionCode','otherCondition'];
const decimal=/^(0|[1-9][0-9]{0,15})(\.[0-9]{1,8})?$/;
const ref=/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/;
const hex=/^[0-9a-f]{64}$/;
const sha=b=>createHash('sha256').update(b).digest('hex');
const require=(ok,code)=>{if(!ok)throw new Error(code);};
function exact(v,fields){
  return v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
}
function text(v,blank=false){return typeof v==='string'&&v.length<=128&&(blank||v.length>0)&&v===v.trim()&&!/[\u0000-\u001f\u007f-\u009f]/u.test(v);}
function sameStat(a,b){return a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;}
export function readScenario(path){
  require(typeof path==='string'&&isAbsolute(path)&&resolve(path)===path&&realpathSync(path)===path,'AUTHORIZED_SCENARIO_CANONICAL_PATH');
  const rel=relative(REPO,path);
  require(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel),'AUTHORIZED_SCENARIO_OUTSIDE_REPO');
  const before=lstatSync(path,{bigint:true});
  require(before.isFile()&&before.size>0n&&before.size<=BigInt(MAX_BYTES),'AUTHORIZED_SCENARIO_FILE_LIMIT');
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  let raw;
  try{
    const opened=fstatSync(fd,{bigint:true});
    require(opened.isFile()&&sameStat(before,opened),'AUTHORIZED_SCENARIO_FILE_CHANGED');
    // Read only the bounded expected length; a malicious growth is detected
    // by the final file identity/size check instead of unbounded allocation.
    const buffer=Buffer.alloc(Number(before.size)+1);
    let n=0;
    while(n<buffer.length){
      const count=readSyncBound(fd,buffer,n,buffer.length-n);
      if(count===0)break;n+=count;
    }
    raw=buffer.subarray(0,n);
    require(BigInt(n)===before.size&&sameStat(before,fstatSync(fd,{bigint:true})),'AUTHORIZED_SCENARIO_FILE_CHANGED');
  }finally{closeSync(fd);}
  require(sameStat(before,lstatSync(path,{bigint:true})),'AUTHORIZED_SCENARIO_FILE_CHANGED');
  const text=raw.toString('utf8');
  require(Buffer.from(text,'utf8').equals(raw),'AUTHORIZED_SCENARIO_UTF8');
  let value;
  try{value=JSON.parse(text);}catch{throw new Error('AUTHORIZED_SCENARIO_JSON');}
  // The contract uses JSON.stringify compact text, optionally followed by a
  // newline. This prevents silently discarded duplicate object properties.
  require(JSON.stringify(value)===text.trimEnd(),'AUTHORIZED_SCENARIO_CANONICAL_JSON');
  return {value,sha256:sha(raw)};
}
import {readSync} from 'node:fs';
function readSyncBound(fd,buffer,offset,length){return readSync(fd,buffer,offset,length,null);}

export function validateScenario(data,quota,rate){
  require(exact(data,['schemaVersion','sourceRevision','authorizationRef','scopeReviewRef','expectedQuotaPayloadSha256','expectedRatePayloadSha256','scenario'])
    &&data.schemaVersion===VERSION&&data.sourceRevision===SOURCE_REVISION
    &&typeof data.authorizationRef==='string'&&ref.test(data.authorizationRef)&&typeof data.scopeReviewRef==='string'&&ref.test(data.scopeReviewRef)
    &&typeof data.expectedQuotaPayloadSha256==='string'&&hex.test(data.expectedQuotaPayloadSha256)
    &&typeof data.expectedRatePayloadSha256==='string'&&hex.test(data.expectedRatePayloadSha256),'AUTHORIZED_SCENARIO_IDENTITY');
  require(quota?.sourceRevision===SOURCE_REVISION&&rate?.sourceRevision===SOURCE_REVISION
    &&quota.quota?.code==='10248'&&rate.standardId==='CN-19Water-Coastal-FL'
    &&sha(JSON.stringify(quota))===data.expectedQuotaPayloadSha256&&sha(JSON.stringify(rate))===data.expectedRatePayloadSha256,
    'AUTHORIZED_SCENARIO_SOURCE_MISMATCH');
  const s=data.scenario;
  require(exact(s,['quantity','marketPrices','amountScale','rateCoefficient','otherRegulatoryAmount','specialTaxAmount','equipmentAmount','rates'])
    &&typeof s.quantity==='string'&&decimal.test(s.quantity)&&!/^0(?:\.0+)?$/.test(s.quantity)
    &&Number.isInteger(s.amountScale)&&s.amountScale>=0&&s.amountScale<=8
    &&typeof s.rateCoefficient==='string'&&/^1(?:\.0{1,8})?$/.test(s.rateCoefficient)
    &&typeof s.otherRegulatoryAmount==='string'&&decimal.test(s.otherRegulatoryAmount)
    &&typeof s.specialTaxAmount==='string'&&/^0(?:\.0{1,8})?$/.test(s.specialTaxAmount)
    &&typeof s.equipmentAmount==='string'&&/^0(?:\.0{1,8})?$/.test(s.equipmentAmount)
    &&Array.isArray(s.marketPrices)&&s.marketPrices.length===quota.resources.length
    &&Array.isArray(s.rates)&&s.rates.length===CODES.length,'AUTHORIZED_SCENARIO_SCOPE');
  const ids=new Set(quota.resources.map(x=>x.consumptionSource.sourceId)),seen=new Set();
  for(const p of s.marketPrices){
    require(exact(p,['sourceId','price'])&&ids.has(p.sourceId)&&!seen.has(p.sourceId)
      &&typeof p.price==='string'&&decimal.test(p.price),'AUTHORIZED_SCENARIO_MARKET_INPUT');
    seen.add(p.sourceId);
  }
  const feeIds=new Set(),selections=[],feeRates=[],manualRates=[];
  for(const f of s.rates){
    require(f&&CODES.includes(f.feeCode)&&!feeIds.has(f.feeCode),'AUTHORIZED_SCENARIO_FEE_SET');
    feeIds.add(f.feeCode);
    if(f.state==='NOT_COUNTED'){
      require(exact(f,['feeCode','state','reviewRef'])&&typeof f.reviewRef==='string'&&ref.test(f.reviewRef),'AUTHORIZED_SCENARIO_NOT_COUNTED');
      feeRates.push({feeCode:f.feeCode,state:f.state});
      manualRates.push({feeCode:f.feeCode,state:f.state,percentage:null});
      continue;
    }
    require(f.state==='APPLIED'&&exact(f,['feeCode','state','key','sourceId','choice','reviewRef'])
      &&exact(f.key,KEYS)&&KEYS.every(k=>text(f.key[k],['distanceBand','regionCode','otherCondition'].includes(k)))
      &&typeof f.reviewRef==='string'&&ref.test(f.reviewRef)&&text(f.sourceId)
      &&['UNIQUE_EXACT','REVIEWED_CANDIDATE'].includes(f.choice),'AUTHORIZED_SCENARIO_RATE_SELECTION');
    require(rate.projects.some(p=>p.id===f.key.rateProjectId&&p.leaf&&p.feeCode===f.feeCode)
      &&rate.categories.includes(f.key.feeType),'AUTHORIZED_SCENARIO_RATE_KEY');
    const cell=rate.cells.find(c=>c.sourceId===f.sourceId);
    require(cell&&cell.key.feeCode===f.feeCode&&cell.key.standardId===rate.standardId
      &&cell.key.rateProjectId===f.key.rateProjectId&&cell.key.feeType===f.key.feeType&&cell.key.feeRateName===f.key.feeRateName,
      'AUTHORIZED_SCENARIO_SOURCE_CELL');
    if(f.choice==='UNIQUE_EXACT')require(KEYS.every(k=>cell.key[k]===f.key[k]),'AUTHORIZED_SCENARIO_EXACT_KEY');
    feeRates.push({feeCode:f.feeCode,state:f.state,key:f.key});
    manualRates.push({feeCode:f.feeCode,state:f.state,percentage:cell.percentage});
    selections.push({feeCode:f.feeCode,sourceId:f.sourceId,choice:f.choice,reviewRef:f.reviewRef,
      requested:{standardId:rate.standardId,feeCode:f.feeCode,...f.key},cell});
  }
  require(selections.length>0,'AUTHORIZED_SCENARIO_NO_APPLIED_SOURCE_RATE');
  const {rates,...common}=s;
  return {common,feeRates,manualRates,selections,quotaSha:data.expectedQuotaPayloadSha256,rateSha:data.expectedRatePayloadSha256};
}
