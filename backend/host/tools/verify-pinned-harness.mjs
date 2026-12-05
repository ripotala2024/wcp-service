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
    "path": "contracts/acceptance/core-scenarios.mjs",
    "sha": "ad681fb82cdf18d3802d2854719a0f658607b74e",
    "size": 6437
  },
  {
    "path": "contracts/bug/bug-record.schema.json",
    "sha": "2ca7f1514266be253cedf3624320276aea2ff161",
    "size": 4257
  },
  {
    "path": "contracts/bug/debug-contract.mjs",
    "sha": "e8e59c2804bd209794ba02483d1c62fe3517aad6",
    "size": 22442
  },
  {
    "path": "contracts/bug/validate-bug-record.mjs",
    "sha": "c3966e476deb4fc295a7898066fc0a7d5d3ba712",
    "size": 9009
  },
  {
    "path": "contracts/evidence/evidence.schema.json",
    "sha": "1a44acc35a5a8fe187c1f01a088feb5fe102f522",
    "size": 4038
  },
  {
    "path": "contracts/evidence/validate-evidence.mjs",
    "sha": "d53aa39617a9f322f70a217d08543988f57ae237",
    "size": 9727
  },
  {
    "path": "contracts/feature/validate-feature.mjs",
    "sha": "e192be99ecb6c30ce2af56200917ebe5773697e2",
    "size": 20827
  },
  {
    "path": "contracts/lib/schema-validation.mjs",
    "sha": "50ef1c8c08223e111a1497c040d8c25620d2e1ad",
    "size": 2947
  },
  {
    "path": "contracts/review/review-contract.mjs",
    "sha": "20f1c8d6625d9f621725ae6b840b58cd34d92cb4",
    "size": 18186
  },
  {
    "path": "contracts/review/review-record.schema.json",
    "sha": "c49a3c3fa04b1b07f10d01e3da563c7a4a179d81",
    "size": 8352
  },
  {
    "path": "contracts/review/validate-review.mjs",
    "sha": "2b8f8ae1542efea56abbd08086e8f89e127beab4",
    "size": 12503
  },
  {
    "path": "contracts/verification/verify-contract.mjs",
    "sha": "aea164e9a0b0523054d35878f29b322c8ffc322b",
    "size": 8095
  },
  {
    "path": "scripts/lib/contract-digest.mjs",
    "sha": "887ce9a62ba7a0bec1e6fb268719d4d3ddbcd2db",
    "size": 486
  },
  {
    "path": "scripts/lib/contract-json.mjs",
    "sha": "4ec85805ec822761bff912b813f41618a352f81d",
    "size": 2122
  },
  {
    "path": "scripts/lib/project-storage.mjs",
    "sha": "89a0455e0ee1615d91d056a33f9de386ba1448fb",
    "size": 3312
  },
  {
    "path": "skills/dev-mvp/scripts/validate-mvp-contract.mjs",
    "sha": "f2aaa8b87732b78328b4446a2ac7e02e84c8c8d0",
    "size": 11904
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
console.log('WCP-HARNESS PINNED_VALIDATOR_BLOBS PASS (16/16; b7b1f6fb743d6cfbe3339b5046d402001e2c9663)');
