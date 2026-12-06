import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,realpathSync,chmodSync,readdirSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {report} from '../host/test/rate-reference-fixture.mjs';
import {payloadIdentity,prepareCatalog,nativeCatalogFreeze} from './freeze-rate-catalog.mjs';

const sha=v=>createHash('sha256').update(v).digest('hex');
test('exact V011 synthetic projection and explicit component/version identity',()=>{
  const expected=sha(JSON.stringify(report)),id=payloadIdentity(report);
  assert.deepEqual(id,{payloadSha256:expected,cellCount:7});
  const p=prepareCatalog(report,'fixture:v1',expected);
  assert.equal(p.catalogIdentity.repository,'synthetic-test');
  assert.match(p.catalogIdentity.revision,/^[0-9a-f]{40}$/);
  assert.equal(p.catalogIdentity.sourcePayloadSha256,expected);
  assert.ok(p.payload.includes('\ttest-exact\t'));
  assert.ok(p.payload.includes('\t2.50\n'));
  assert.throws(()=>prepareCatalog(report,'fixture:v1','f'.repeat(64)),/RATE_CATALOG_SOURCE_PAYLOAD_MISMATCH/);
  assert.throws(()=>prepareCatalog(report,'',expected),/RATE_CATALOG_COMPONENT_VERSION_REQUIRED/);
  const wrong=structuredClone(report);wrong.projects[1].leaf=false;
  assert.throws(()=>payloadIdentity(wrong),/INVALID_RATE_REFERENCE_CELL/);
  const stale=structuredClone(report);stale.cells[0].percentage='2.51';
  assert.throws(()=>prepareCatalog(stale,'fixture:v1',expected),/RATE_CATALOG_SOURCE_PAYLOAD_MISMATCH/);
});
test('actual Java rate catalog archive publication and idempotence',()=>{
  const cp=process.env.WCP_EXPRESSION_CLASSPATH;assert.ok(cp);
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'wcp-rate-catalog-')));chmodSync(dir,0o700);
  try{
    const expected=payloadIdentity(report).payloadSha256;
    const plan=prepareCatalog(report,'fixture:v1',expected);
    const invalid={...plan,payload:plan.payload.replace('\t2.50\n','\t1e2\n')};
    assert.throws(()=>nativeCatalogFreeze(invalid,dir,cp),/RATE_NATIVE_FREEZE_BLOCKED/);
    assert.deepEqual(readdirSync(dir),[]);
    const first=nativeCatalogFreeze(plan,dir,cp);
    assert.equal(first.archiveDisposition,'STORED');
    const path=join(dir,first.catalogSha256+'.wcp'),bytes=readFileSync(path);
    assert.equal(sha(bytes),first.catalogSha256);
    assert.equal(statSync(path).mode&0o777,0o400);
    const inode=statSync(path).ino;
    assert.deepEqual(nativeCatalogFreeze(plan,dir,cp),{...first,archiveDisposition:'ALREADY_PRESENT'});
    assert.equal(statSync(path).ino,inode);
    const second=nativeCatalogFreeze(prepareCatalog(report,'fixture:v2',expected),dir,cp);
    assert.notEqual(second.catalogSha256,first.catalogSha256);
    assert.deepEqual(readFileSync(path),bytes);
    assert.equal(readdirSync(dir).length,2);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
