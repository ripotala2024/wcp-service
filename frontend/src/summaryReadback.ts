// Readback guards for the existing synthetic summary contract. The server
// remains authoritative for permission, pricing, revision and freeze. This
// verifies returned identities and exact sums only; no client-side pricing.
import type {FreezeMember} from './summaryFreezeJournal';

export type Candidate={sectionId:string;sectionName:string;inputRevision:string;calculationState:string;availability:string;
  runId:string|null;configurationId:string;pricePlanVersionId:string|null;ratePlanVersionId:string|null;
  quotaVersion:string|null;resourceVersion:string|null;ruleVersion:string|null;engineVersion:string|null;buildId:string|null;total:string|null};
export type Candidates={projectId:string;projectName:string;mode:string;issueAllowed:boolean;sections:Candidate[]};
export type Preview={projectId:string;projectName:string;mode:string;issueAllowed:boolean;selectedCount:number;
  unselectedCount:number;selectedSectionTotal:string;members:Candidate[]};
export type BatchHeader={batchId:string;projectId:string;projectName:string;mode:string;issueAllowed:boolean;
  selectedCount:number;unselectedCount:number;selectedSectionTotal:string;scopeHash:string;frozenAt:string};
export type FrozenMember={order:number;sectionId:string;sectionName:string;runId:string;inputRevision:string;configurationId:string;
  pricePlanVersionId:string;ratePlanVersionId:string;quotaVersion:string;resourceVersion:string;ruleVersion:string;engineVersion:string;buildId:string;total:string};
export type Frozen={header:BatchHeader;members:FrozenMember[]};
export type History={projectId:string;hasMore:boolean;batches:BatchHeader[]};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hash=/^[0-9a-f]{64}$/;
const build=/^[0-9a-f]{40}$/;
const revision=/^(0|[1-9][0-9]{0,19})$/;
const money=/^(0|[1-9][0-9]{0,124})\.[0-9]{2}$/;
const aggregate=/^(0|[1-9][0-9]{0,126})\.[0-9]{2}$/;
const availability=new Set(['READY','NOT_CALCULATED','STALE','FAILED','UNSUPPORTED','INCONSISTENT']);
function need(condition:unknown,code='SUMMARY_READBACK_MISMATCH'):asserts condition{
  if(!condition)throw new Error(code);
}
function obj(value:unknown):Record<string,unknown>{
  need(value!==null&&typeof value==='object'&&!Array.isArray(value));return value as Record<string,unknown>;
}
function text(value:unknown,limit:number):value is string{
  return typeof value==='string'&&value.length>0&&value.length<=limit*2&&Array.from(value).length<=limit&&!/[\u0000-\u001f\u007f-\u009f]/.test(value);
}
function matches(value:unknown,pattern:RegExp):value is string{return typeof value==='string'&&pattern.test(value);}
function count(value:unknown,min:number,max:number):value is number{
  return typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=max;
}
function project(v:Record<string,unknown>,id:string,mode:string){
  need(v.projectId===id&&matches(id,uuid)&&text(v.projectName,200)&&v.mode===mode&&v.issueAllowed===false);
}
function memberBase(v:Record<string,unknown>){
  need(matches(v.sectionId,uuid)&&text(v.sectionName,200)&&matches(v.inputRevision,revision)&&text(v.configurationId,80));
}
function resultIdentity(v:Record<string,unknown>){
  need(matches(v.runId,uuid)&&matches(v.pricePlanVersionId,uuid)&&matches(v.ratePlanVersionId,uuid)&&
    text(v.quotaVersion,80)&&text(v.resourceVersion,80)&&text(v.ruleVersion,80)&&text(v.engineVersion,80)&&
    matches(v.buildId,build)&&matches(v.total,money));
}
function candidate(raw:unknown):Candidate{
  const v=obj(raw);memberBase(v);
  need(text(v.calculationState,24)&&typeof v.availability==='string'&&availability.has(v.availability));
  if(v.availability==='READY'){
    need(v.calculationState==='VALID');resultIdentity(v);
  }else{
    for(const key of ['runId','quotaVersion','resourceVersion','ruleVersion','engineVersion','buildId','total'])need(v[key]==null);
    for(const key of ['pricePlanVersionId','ratePlanVersionId'])need(v[key]==null||matches(v[key],uuid));
  }
  return v as unknown as Candidate;
}
function unique<T extends {sectionId:string}>(rows:T[]){need(new Set(rows.map(v=>v.sectionId)).size===rows.length);}
function cents(value:string){return BigInt(value.replace('.',''));}
function exactSum(values:string[],total:unknown){
  need(matches(total,aggregate));
  need(values.reduce((acc,v)=>acc+cents(v),0n)===cents(total),'SUMMARY_AMOUNT_MISMATCH');
}
function counts(v:Record<string,unknown>,length?:number){
  need(count(v.selectedCount,1,100)&&count(v.unselectedCount,0,100)&&v.selectedCount+v.unselectedCount<=100);
  if(length!==undefined)need(v.selectedCount===length);
  need(matches(v.selectedSectionTotal,aggregate));
}
export function readCandidates(raw:unknown,projectId:string):Candidates{
  const v=obj(raw);project(v,projectId,'SYNTHETIC_PREVIEW_ONLY');
  need(Array.isArray(v.sections)&&v.sections.length<=100);
  unique(v.sections.map(candidate));return v as unknown as Candidates;
}
const memberFields=['sectionId','sectionName','runId','inputRevision','configurationId','pricePlanVersionId','ratePlanVersionId','quotaVersion','resourceVersion','ruleVersion','engineVersion','buildId','total'] as const;
function sameMember(a:Candidate|FrozenMember,b:Candidate|FrozenMember){
  return memberFields.every(key=>a[key]===b[key]);
}
export function readPreview(raw:unknown,projectId:string,expected:Candidate[]):Preview{
  const v=obj(raw);project(v,projectId,'SYNTHETIC_PREVIEW_ONLY');
  need(Array.isArray(v.members)&&v.members.length===expected.length&&expected.length>0&&expected.length<=100);
  counts(v,v.members.length);const rows=v.members.map(candidate);unique(rows);
  need(rows.every((m,i)=>m.availability==='READY'&&m.calculationState==='VALID'&&sameMember(m,expected[i])));
  exactSum(rows.map(m=>m.total!),v.selectedSectionTotal);
  return v as unknown as Preview;
}
function header(raw:unknown,projectId:string):BatchHeader{
  const h=obj(raw);project(h,projectId,'SYNTHETIC_FROZEN_SCOPE');counts(h);
  need(matches(h.batchId,uuid)&&matches(h.scopeHash,hash)&&text(h.frozenAt,64));
  return h as unknown as BatchHeader;
}
export function readHistory(raw:unknown,projectId:string):History{
  const v=obj(raw);need(v.projectId===projectId&&matches(projectId,uuid)&&typeof v.hasMore==='boolean'&&Array.isArray(v.batches)&&v.batches.length<=100);
  const batches=v.batches.map(b=>header(b,projectId));need(new Set(batches.map(b=>b.batchId)).size===batches.length);
  return v as unknown as History;
}
const headerFields=['batchId','projectId','projectName','mode','issueAllowed','selectedCount','unselectedCount','selectedSectionTotal','scopeHash','frozenAt'] as const;
async function scopeDigest(projectId:string,rows:FrozenMember[]){
  const canonical='WCP-SUMMARY-SCOPE-1\n'+projectId+'\n'+rows.map(m=>m.sectionId+':'+m.runId+'\n').join('');
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function readFrozen(raw:unknown,projectId:string,expected?:{intent?:FreezeMember[];preview?:Preview;header?:BatchHeader}):Promise<Frozen>{
  const v=obj(raw),h=header(v.header,projectId);
  need(Array.isArray(v.members)&&v.members.length===h.selectedCount);
  const rows=v.members.map((raw,i)=>{const m=obj(raw);memberBase(m);resultIdentity(m);need(m.order===i+1);return m as unknown as FrozenMember;});
  unique(rows);exactSum(rows.map(m=>m.total),h.selectedSectionTotal);
  if(expected?.intent)need(rows.length===expected.intent.length&&rows.every((m,i)=>m.sectionId===expected.intent![i].sectionId&&m.runId===expected.intent![i].runId));
  if(expected?.preview){
    const p=expected.preview;need(rows.length===p.members.length&&rows.every((m,i)=>sameMember(m,p.members[i]))&&h.selectedSectionTotal===p.selectedSectionTotal);
  }
  if(expected?.header)need(headerFields.every(k=>h[k]===expected.header![k]),'SUMMARY_HISTORY_HEADER_MISMATCH');
  need(await scopeDigest(projectId,rows)===h.scopeHash,'SUMMARY_SCOPE_DIGEST_MISMATCH');
  return v as unknown as Frozen;
}
