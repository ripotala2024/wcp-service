// A bounded exception for the fixed vendor declaration graph, not a global tsconfig relaxation.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>readFileSync(resolve(root,path),'utf8');
const baseline=JSON.parse(read('tools/vendor-declarations.json'));
const compiler=JSON.parse(read('node_modules/typescript/package.json'));
const lock=createHash('sha256').update(read('package-lock.json')).digest('hex');
const tsc=resolve(root,'node_modules/typescript/bin/tsc');
function check(args=[]){
  const p=spawnSync(process.execPath,[tsc,'--noEmit','--pretty','false',...args],{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});
  if(p.error||p.signal)throw p.error??new Error('typecheck interrupted: '+p.signal);
  return {status:p.status,output:(p.stdout??'')+(p.stderr??'')};
}
function diagnosticHeaders(output){
  return output.split(/\r?\n/).filter(line=>/\berror TS\d+:/.test(line)).map(line=>
    line.replaceAll('\\','/').replaceAll(root.replaceAll('\\','/')+'/','<frontend>/')).sort();
}
const full=check();
if(full.status===0){
  process.stdout.write(full.output);
  console.log('WCP_TYPECHECK_FULL PASS');
}else{
  const observed=diagnosticHeaders(full.output);
  const expected=baseline.diagnostics;
  const exact=full.status===2&&compiler.version===baseline.typescript&&lock===baseline.lockSha256&&
    observed.length===expected.length&&observed.every((line,i)=>line===expected[i])&&
    observed.every(line=>/^node_modules\/@visactor\/[^/]+\/.*\.d\.ts\(\d+,\d+\): error TS\d+: /.test(line));
  if(!exact){
    // Keep application diagnostics ahead of the potentially long vendor
    // declaration output in CI; the exact exception policy is unchanged.
    const application=observed.filter(line=>!/^node_modules\/@visactor\/[^/]+\/.*\.d\.ts\(\d+,\d+\): error TS\d+: /.test(line));
    console.error('WCP_VENDOR_DECLARATION_BASELINE_MISMATCH: observed='+observed.length+' expected='+expected.length+' application='+application.length);
    for(const line of application)console.error(line);
    process.stderr.write(full.output);
    console.error('WCP_VENDOR_DECLARATION_BASELINE_MISMATCH: no exception applied');
    process.exit(1);
  }
  console.log('WCP_VENDOR_DECLARATION_KNOWN_ERRORS '+observed.length+' (exact lock-bound exception; not full declaration PASS)');
  const app=check(['--skipLibCheck']);
  process.stdout.write(app.output);
  if(app.status!==0)process.exit(app.status??1);
  console.log('WCP_TYPECHECK_APPLICATION PASS (strict; vendor declaration compatibility exception only)');
}
