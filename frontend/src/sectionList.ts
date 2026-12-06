/** Shared validation for read-only section lists, before displaying or opening any row.
 * The server remains the authority for every read, lease and business operation. */
export type SectionSummary={
  id:string;tenantId:string;projectId:string;name:string;professional:string;stage:string;
  inputRevision:string;status:string;calculationState:string;configurationId:string;
  pricePlanVersionId:string;ratePlanVersionId:string;
};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bounded=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max;
const isId=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
export function authorizedSectionList(raw:unknown,tenantId:string,projectId:string):SectionSummary[]{
  const invalid=()=>new Error('INVALID_SECTION_LIST_SCOPE');
  if(!Array.isArray(raw)||raw.length>100||!isId(projectId))throw invalid();
  const result:SectionSummary[]=[],ids=new Set<string>();
  for(const row of raw){
    if(!row||typeof row!=='object'||Array.isArray(row))throw invalid();
    const r=row as Record<string,unknown>;
    if(!isId(r.id)||ids.has(r.id)||r.tenantId!==tenantId||r.projectId!==projectId||
      !bounded(r.name,200)||!bounded(r.professional,80)||!bounded(r.stage,80)||
      typeof r.inputRevision!=='string'||!/^(0|[1-9][0-9]{0,17})$/.test(r.inputRevision)||
      !bounded(r.status,80)||!bounded(r.calculationState,80)||!bounded(r.configurationId,80)||
      !isId(r.pricePlanVersionId)||!isId(r.ratePlanVersionId))throw invalid();
    ids.add(r.id);
    result.push({id:r.id,tenantId,projectId,name:r.name,professional:r.professional,stage:r.stage,
      inputRevision:r.inputRevision,status:r.status,calculationState:r.calculationState,configurationId:r.configurationId,
      pricePlanVersionId:r.pricePlanVersionId,ratePlanVersionId:r.ratePlanVersionId});
  }
  return result;
}
