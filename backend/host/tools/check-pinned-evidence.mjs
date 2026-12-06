// Test the actual upstream evidence gate without changing retained evidence.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const repo=fileURLToPath(new URL('../../../',import.meta.url));
const candidates=[
  '9225db65b72a4dd242ccc9129c9bff45525402d9',
  'ff4ebc3040003786be4b861d1b1de76f029ce721',
  'ec84427359398e71b4a9a422c708e0fcdaed9a84',
  '661a8d35be445ebf1630337a1fa936929591bd1d',
  'b8f6858e777df5ff8ae041d80171880e6883e95b',
  '1bb874c3d9e6faa8d2ed9c4d3fb024d999c1f751',
  '9b4fa4867216bfbf6948c9a344f62e4c2c5491b7',
  '6857293df7ea2c68c8f319984082cdd1ceda394a',
  '688503a62403ba67dd3b9a0f2ed3a0b554586b1e',
  '788592f41bdde31d1eba56fe385e4b0b6289242d',
  '44543bb1794249dd8e3253332513fa7fa0b1f6be',
  '94ca6c97bb452d836efd793150993aba574cd20d',
  '0e75f6d800f71f18cc40724de424d2e72467927b',
  '70ddc8fdabf30c967d5e3d8686457ee86d3efa33',
  'd00578bd857aa195b4e27194683cd3f0910a6cbb',
  '6dc219fbd6ddb006a304ca3ec25a2dd0d61b2c65',
  '8667a5cfbd4909e54444c16ccb77d897de98d99a',
  '2ca5a66e7a40dfc3088615826baf35b533fbe843',
  'f54190b7ce4a5223fefdf70cf70ac541d2a50713',
  'a05babe5efe98fc957c07a9a89770feecb086de4',
  '8ccd1f22dfdedcab827057817f02d9e5bb86fba8',
  'f10e6847ce48de25fdd52764a79197f6ca4e83d8',
  'd7fbf6de59385644fc0c261de18f7d1bfb795c99',
  '1ad1dbcb2683eabbb562e881d95648dcf07e5cf2',
  '8ca57eda65c2c17cecca5075fb7f0cc9de52c15d',
  '07285c8915ffca5c0f90f419d689e222ff990b30',
  '457c5654e24ecdfc8588c83480a47e80da36b4b8',
  '6d04603b1bde57328f9794fd1cb73c40ed962e25',
  '09fdf95f60de9435b2593f785318cc7c97e2e7b1',
  '7adc87d33bf09d93c7f2918b0013bdfc6d8c5a77',
  'c19b20004551daca7660d7d645874a3d0d02bd16',
  '3f6904a9dc73e66a35ff7db2135e17b7663bed7c',
  '4921472c04cb9f2c230f600ac5992959721c6b19',
  '558e60bfa5a942ab8f9332101aee7405ad490898',
  '309b0596bef7566847e595f52c89fa7216826767',
  '5d1a4196e30088197dc87f7852f22fde084ae272',
  'c2661aee9abce6a36e83d0e20c19415c15e7242d'
];
const plugin=resolve(repo,'backend/host/tools/harness-pinned');
const cli=resolve(plugin,'contracts/evidence/validate-evidence.mjs');
const pinned=spawnSync(process.execPath,[resolve(repo,'backend/host/tools/verify-pinned-harness.mjs')],{encoding:'utf8',timeout:30000});
assert.equal(pinned.status,0);
process.stdout.write(pinned.stdout);
const native=await import(new URL('./harness-pinned/contracts/evidence/validate-evidence.mjs',import.meta.url));
for(const candidate of candidates){
const index=resolve(repo,`docs/architecture/wcp/evidence/verification-${candidate.slice(0,7)}.json`);
const value=JSON.parse(readFileSync(index,'utf8'));
console.log('WCP-HARNESS RETAINED_CANDIDATE '+candidate);
assert.deepEqual(native.validateEvidenceIndex(value,{candidate}),[]);
console.log('WCP-HARNESS RETAINED_EVIDENCE_RECORD_VALIDITY PASS (not handoff readiness)');
const result=spawnSync(process.execPath,[cli,'--file',index,'--candidate',candidate],{encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
assert.equal(result.signal,null);assert.equal(result.status,1);
const blocked=JSON.parse(result.stdout);
assert.equal(blocked.status,'BLOCKED');
assert.deepEqual(blocked.errors,['required verification evidence is not PASS']);
console.log('WCP-HARNESS NATIVE_EVIDENCE_HANDOFF BLOCKED (expected required non-PASS; no delivery waiver)');
const wrongCandidate='07ace623e0ee88dc558c0761e61e2a1fece556fc';
const stale=spawnSync(process.execPath,[cli,'--file',index,'--candidate',wrongCandidate],{encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
assert.equal(stale.status,1);
const staleResult=JSON.parse(stale.stdout);
assert.equal(staleResult.status,'BLOCKED');
assert.ok(staleResult.errors.some(v=>v.includes('evidence is stale for the candidate')));
console.log('WCP-HARNESS STALE_EVIDENCE_REJECTED PASS');
}
