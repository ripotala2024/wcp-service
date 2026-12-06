/** Bounded download verification for synthetic report bytes, not a signature. */
export const DOWNLOAD_VERSION='WCP-SYNTHETIC-DOWNLOAD-1';
export const XLSX_MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const ZIP_MIME='application/zip';
const MAX_XLSX=8*1024*1024,MAX_ZIP=24*1024*1024;
const digest=/^[0-9a-f]{64}$/;
async function sha256(bytes:Uint8Array<ArrayBuffer>){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function downloadScope(kind:'SECTION_XLSX'|'FROZEN_XLSX'|'SECTION_ZIP'|'FROZEN_ZIP',fields:string[]){
  if(!fields.length||fields.some(f=>!/^[0-9a-f-]{1,64}$/.test(f)))throw new Error('DOWNLOAD_SCOPE_INVALID');
  return sha256(new TextEncoder().encode([DOWNLOAD_VERSION,kind,...fields,''].join('\n')));
}
export async function verifiedSyntheticDownload(response:Response,filename:string,mime:string,scope:string,signal?:AbortSignal){
  const h=response.headers,expected=h.get('x-wcp-download-sha256')??'',size=h.get('content-length')??'';
  if(!response.ok||h.get('content-type')!==mime||h.get('cache-control')!=='no-store'||
    h.get('x-wcp-download-version')!==DOWNLOAD_VERSION||h.get('x-wcp-download-scope-sha256')!==scope||
    h.get('content-disposition')!=='attachment; filename="'+filename+'"'||!digest.test(expected)||
    !/^[1-9][0-9]{0,7}$/.test(size)||!response.body)throw new Error('DOWNLOAD_IDENTITY_MISMATCH');
  const length=Number(size),limit=mime===XLSX_MIME?MAX_XLSX:MAX_ZIP;
  if(length<22||length>limit)throw new Error('DOWNLOAD_SIZE_MISMATCH');
  const bytes=new Uint8Array(length),reader=response.body.getReader();let position=0;
  try{
    for(;;){
      if(signal?.aborted)throw new Error('DOWNLOAD_CANCELLED');
      const part=await reader.read();if(part.done)break;
      if(position+part.value.length>length)throw new Error('DOWNLOAD_SIZE_MISMATCH');
      bytes.set(part.value,position);position+=part.value.length;
    }
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(position!==length||bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4)throw new Error('DOWNLOAD_SIZE_OR_FORMAT');
  if(await sha256(bytes)!==expected)throw new Error('DOWNLOAD_DIGEST_MISMATCH');
  if(signal?.aborted)throw new Error('DOWNLOAD_CANCELLED');
  return new Blob([bytes],{type:mime});
}
export function saveVerifiedDownload(blob:Blob,filename:string){
  const url=URL.createObjectURL(blob);
  try{const a=document.createElement('a');a.href=url;a.download=filename;a.click();}
  finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
