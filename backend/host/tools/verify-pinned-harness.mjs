// Verify the exact upstream source bytes before native execution. No network,
// third-party dependencies, or user/industry data. Fail closed on modifications.
import { readFileSync, lstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const dir=fileURLToPath(new URL('./harness-pinned/',import.meta.url));
const manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
const expected=[
  {
    "path": "skills/dev-mvp/scripts/validate-mvp-contract.mjs",
    "sha": "f2aaa8b87732b78328b4446a2ac7e02e84c8c8d0",
    "size": 11904
  },
  {
    "path": "scripts/lib/contract-json.mjs",
    "sha": "4ec85805ec822761bff912b813f41618a352f81d",
    "size": 2122
  }
];
if(manifest.repository!=='ripotala2024/lingmiao-marketplace'||manifest.revision!=='b7b1f6fb743d6cfbe3339b5046d402001e2c9663'||
   JSON.stringify(manifest.files)!==JSON.stringify(expected))throw new Error('PINNED_HARNESS_MANIFEST_MISMATCH');
for(const entry of expected){
  const path=join(dir,entry.path);
  const stat=lstatSync(path);if(!stat.isFile()||stat.nlink!==1||stat.size!==entry.size)throw new Error('PINNED_HARNESS_FILE_MISMATCH');
  const bytes=readFileSync(path);
  const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  if(hash!==entry.sha)throw new Error('PINNED_HARNESS_BLOB_MISMATCH');
}
console.log('WCP-HARNESS PINNED_VALIDATOR_BLOBS PASS (2/2; b7b1f6fb743d6cfbe3339b5046d402001e2c9663)');
