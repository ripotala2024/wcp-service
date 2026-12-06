import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,unlinkSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {CAPTURES,readBaseline,pngFacts,buildManifest} from './visual-evidence.mjs';

// Author-created one-pixel PNG, not a runtime screenshot or visual evidence.
function chunk(type,data){
  const body=Buffer.concat([Buffer.from(type),data]);
  let crc=0xffffffff;
  for(const b of body){crc^=b;for(let n=0;n<8;n++)crc=(crc&1)?(0xedb88320^(crc>>>1)):(crc>>>1);}
  const len=Buffer.alloc(4),end=Buffer.alloc(4);len.writeUInt32BE(data.length);end.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([len,body,end]);
}
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1,0);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.from([0,30,40,50]))),chunk('IEND',Buffer.alloc(0))]);
const baseline=readBaseline();
const identity={candidate:'a'.repeat(40),checkout:'b'.repeat(40),base:'c'.repeat(40),event:'pull_request',runId:'123',attempt:'1',baselineBlob:baseline.blob,prototypeVersion:baseline.version};
const encode=x=>JSON.stringify(x,null,2)+'\n';
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'wcp-visual-fixture-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(const [name,s] of Object.entries(CAPTURES)){
    writeFileSync(join(dir,name+'.png'),png);
    writeFileSync(join(dir,name+'.json'),encode({schemaVersion:'WCP-SYNTHETIC-VISUAL-CAPTURE-1',identity,name,prototypeState:s.state,viewport:s.viewport,browserVersion:'141.0.fixture',checks:s.checks.map(x=>x.key),image:pngFacts(png)}));
  }
  return dir;
}
const first=Object.keys(CAPTURES)[0];
function alter(dir,change){const path=join(dir,first+'.json'),r=JSON.parse(readFileSync(path,'utf8'));change(r);writeFileSync(path,encode(r));}
test('complete mechanical manifest preserves uncovered and partial states',t=>{
  const dir=fixture(t),m=buildManifest(dir,identity);
  assert.equal(m.captures.length,Object.keys(CAPTURES).length);assert.equal(m.prototypeStates.length,baseline.states.length);
  assert.ok(m.prototypeStates.some(s=>s.status==='NOT_CAPTURED'));assert.ok(m.prototypeStates.some(s=>s.status==='CANDIDATE_PARTIAL_CAPTURE_ONLY'));
  assert.equal(m.visualAcceptance,false);assert.equal(m.prototypeComparison,'NOT_RUN');assert.equal(m.identity.candidate,identity.candidate);assert.equal(m.identity.checkout,identity.checkout);
  writeFileSync(join(dir,'visual-manifest.json'),encode(m));assert.deepEqual(buildManifest(dir,identity,true),m);
});
test('missing and unexpected files fail closed',t=>{
  const dir=fixture(t);unlinkSync(join(dir,first+'.png'));assert.throws(()=>buildManifest(dir,identity),/VISUAL_FILE_SET_MISMATCH/);
  writeFileSync(join(dir,first+'.png'),png);writeFileSync(join(dir,'other.png'),png);assert.throws(()=>buildManifest(dir,identity),/VISUAL_FILE_SET_MISMATCH/);
});
test('wrong candidate and merge checkout are independently rejected',t=>{
  const dir=fixture(t);assert.throws(()=>buildManifest(dir,{candidate:'d'.repeat(40),checkout:identity.checkout}),/VISUAL_STALE_CANDIDATE/);
  assert.throws(()=>buildManifest(dir,{candidate:identity.candidate,checkout:'d'.repeat(40)}),/VISUAL_STALE_CHECKOUT/);
  alter(dir,r=>{r.identity.attempt='2';});assert.throws(()=>buildManifest(dir,identity));
});
test('stale image digest or corrupt PNG rejected',t=>{
  const dir=fixture(t);alter(dir,r=>{r.image.sha256='0'.repeat(64);});assert.throws(()=>buildManifest(dir,identity),/VISUAL_IMAGE_MISMATCH/);
  const corrupt=Buffer.from(png);corrupt[corrupt.length-1]^=1;assert.throws(()=>pngFacts(corrupt),/PNG_CHUNK_CRC/);
  assert.throws(()=>pngFacts(png.subarray(0,png.length-12)),/PNG_INCOMPLETE/);
});
test('missing anchor metadata and ambiguous JSON cannot be accepted',t=>{
  const dir=fixture(t);alter(dir,r=>{r.checks.pop();});assert.throws(()=>buildManifest(dir,identity),/VISUAL_ANCHOR_SET/);
  const path=join(dir,first+'.json');writeFileSync(path,readFileSync(path,'utf8').replace('{','{"name":"duplicate",'));
  assert.throws(()=>buildManifest(dir,identity),/NONCANONICAL_EVIDENCE_JSON/);
});
