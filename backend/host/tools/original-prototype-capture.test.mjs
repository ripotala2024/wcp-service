import test from 'node:test';
import assert from 'node:assert/strict';
import {checkOriginal,pairStates} from './original-prototype-capture.mjs';
test('non-original bytes fail before browser execution',()=>{
  assert.throws(()=>checkOriginal(Buffer.from('not the prototype')),/ORIGINAL_LENGTH_MISMATCH/);
  assert.throws(()=>checkOriginal(Buffer.alloc(1251160)),/ORIGINAL_GIT_BLOB_MISMATCH/);
});
test('pair index preserves uncovered states, viewport and manual review',()=>{
  const states=['a','b','c'];
  const records=states.map(state=>({state,status:state==='c'?'NOT_CAPTURED':'ORIGINAL_CAPTURE_ONLY'}));
  const candidate={prototypeStates:states.map(state=>({state})),captures:[
    {name:'a-1440',prototypeState:'a',viewport:{width:1440,height:960},image:{}},
    {name:'a-1280',prototypeState:'a',viewport:{width:1280,height:900},image:{}},
    {name:'c-1440',prototypeState:'c',viewport:{width:1440,height:960},image:{}}
  ]};
  const result=pairStates(states,records,candidate);
  assert.deepEqual(result.map(x=>x.status),['PAIR_READY_FOR_HUMAN_REVIEW','NOT_PAIRED','NOT_PAIRED']);
  assert.deepEqual(result[0].candidate.map(x=>x.file),['a-1440.png']);
  assert.ok(result.every(x=>!x.visualAcceptance&&x.comparison==='NOT_REVIEWED'));
  assert.throws(()=>pairStates(states,records.slice(1),candidate),/ORIGINAL_STATE_SET_MISMATCH/);
});
