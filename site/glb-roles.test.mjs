import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveGlbRoles,MAX_WEB_GLB_BYTES,SPARSE_MORPH_V1_PROFILE,SPARSE_MORPH_V1_PINS} from './glb-roles.mjs';
import {execFileSync} from 'node:child_process';
const rawSha='a'.repeat(64),webSha='b'.repeat(64);
const base={id:'test-specimen',glb:'assets/additions/test-specimen/idle-r001/model.glb',glb_bytes:7569956,file_sizes:{glb:7569956},sha256:{glb:rawSha}};
const split={...base,web_glb:'assets/additions/test-specimen/idle-r001/web.glb',web_glb_bytes:4888656,web_glb_source_sha256:rawSha,sha256:{...base.sha256,web_glb:webSha}};
test('legacy metadata stays as it was, with identical raw and web identity',()=>{
 assert.deepEqual(resolveGlbRoles(base),{split:false,raw:{path:base.glb,bytes:base.glb_bytes,sha256:rawSha},web:{path:base.glb,bytes:base.glb_bytes,sha256:rawSha}});
 assert.equal(resolveGlbRoles({glb:'model.glb'}).web.path,'model.glb');
});
test('opt-in preserves the original raw and separately selects bounded web',()=>{
 const r=resolveGlbRoles(split);assert(r.split);assert.equal(r.raw.path,base.glb);assert.equal(r.raw.sha256,rawSha);assert.equal(r.web.path,split.web_glb);assert.equal(r.web.bytes,4888656);assert.equal(r.web.sha256,webSha);
});
test('malformed or incomplete carrier metadata fails closed, never loads raw',()=>{
 for(const a of [
  {...base,web_glb:split.web_glb},{...split,web_glb:base.glb},{...split,web_glb:'../web.glb'},
  {...split,web_glb:'elsewhere/web.glb'},{...split,web_glb_bytes:MAX_WEB_GLB_BYTES+1},
  {...split,web_glb_bytes:0},{...split,web_glb_source_sha256:webSha},
  {...split,sha256:{glb:rawSha,web_glb:rawSha}},{...split,sha256:{glb:rawSha}},
  {...split,glb_bytes:1},{...split,glb_bytes:null,file_sizes:{glb:0}}
 ]) assert.throws(()=>resolveGlbRoles(a),/Invalid GLB web role/);
});


const p=SPARSE_MORPH_V1_PINS,profileDir='assets/additions/sacabambaspis/test-profile/';
const profiled={id:p.id,glb:profileDir+'model.glb',glb_bytes:p.rawBytes,file_sizes:{glb:p.rawBytes},
  web_glb:profileDir+'web.glb',web_glb_bytes:p.webBytes,web_glb_source_sha256:p.rawSha256,
  web_glb_profile:SPARSE_MORPH_V1_PROFILE,sha256:{glb:p.rawSha256,web_glb:p.webSha256}};
const omitProfile=({web_glb_profile,...a})=>a;
test('approved exact profile is explicit and no legacy metadata is changed',()=>{
 assert.equal(resolveGlbRoles(profiled).profile,SPARSE_MORPH_V1_PROFILE);
 assert.equal(resolveGlbRoles(profiled).raw.bytes,p.rawBytes);
 assert.equal(resolveGlbRoles(profiled).web.bytes,p.webBytes);
 assert.equal(Object.hasOwn(resolveGlbRoles(split),'profile'),false);
 for(const a of [
  {...base,web_glb_profile:SPARSE_MORPH_V1_PROFILE},omitProfile(profiled),
  Object.assign(Object.create({web_glb_profile:SPARSE_MORPH_V1_PROFILE}),omitProfile(profiled)),
  {...profiled,web_glb_profile:null},{...profiled,web_glb_profile:undefined},{...profiled,web_glb_profile:''},
  {...profiled,web_glb_profile:'unknown'},{...split,web_glb_profile:SPARSE_MORPH_V1_PROFILE},
  {...profiled,id:'other'},{...profiled,web_glb_bytes:p.webBytes+4},
  {...profiled,glb_bytes:p.rawBytes+4,file_sizes:{glb:p.rawBytes+4}},
  {...profiled,file_sizes:{glb:p.rawBytes+4}},
  {...profiled,web_glb_source_sha256:'f'.repeat(64),sha256:{...profiled.sha256,glb:'f'.repeat(64)}},
  {...profiled,sha256:{...profiled.sha256,web_glb:'f'.repeat(64)}},
  {...profiled,web_glb_bytes:undefined}
 ])assert.throws(()=>resolveGlbRoles(a),/Invalid GLB web role/);
});
test('release checkout profile proof uses the same allowlist and rejects downgrade',()=>{
 const cases=[profiled,split,{...base,web_glb_profile:SPARSE_MORPH_V1_PROFILE},omitProfile(profiled),
  {...profiled,id:'other'},{...profiled,web_glb_profile:null},{...profiled,web_glb_profile:'another'},
  {...profiled,web_glb_bytes:p.webBytes+4},{...profiled,file_sizes:{glb:p.rawBytes+4}},
  {...profiled,sha256:{...profiled.sha256,web_glb:'f'.repeat(64)}},];
 const run=`import runpy,sys,json
sys.argv=['check','--repo','.','--head','0'*40,'--base','0'*40,'--out','/tmp/not-used']
m=runpy.run_path('scripts/lpv-release-checkout.py',run_name='test_profile')
out=[]
for a in json.load(sys.stdin):
 p=a.get('sha256',{})
 flags=('web_glb' in a,'web_glb_bytes' in a,'web_glb_source_sha256' in a,'web_glb' in p)
 try:m['prove_web_profile'](a,p,flags);out.append(True)
 except m['ProofRejected']:out.append(False)
print(json.dumps(out))`;
 assert.deepEqual(JSON.parse(execFileSync('python3',['-c',run],{encoding:'utf8',input:JSON.stringify(cases)})),[true,true,false,false,false,false,false,false,false,false]);
});


test('approved carrier identity is never accepted as raw, even without split metadata',()=>{
 const a={id:p.id,glb:profileDir+'model.glb',glb_bytes:p.webBytes,file_sizes:{glb:p.webBytes},sha256:{glb:p.webSha256}};
 const cases=[a,{...a,id:'other-specimen'},
  {...a,sha256:{glb:p.webSha256.toUpperCase()}},
  {...a,sha256:{glb:' '+p.webSha256+' '}},
  {...profiled,glb_bytes:p.webBytes,file_sizes:{glb:p.webBytes},web_glb_source_sha256:p.webSha256,sha256:{glb:p.webSha256,web_glb:'e'.repeat(64)}},
  {...split,glb_bytes:p.webBytes,file_sizes:{glb:p.webBytes},web_glb_source_sha256:p.webSha256,sha256:{glb:p.webSha256,web_glb:'e'.repeat(64)}}];
 for(const candidate of cases)assert.throws(()=>resolveGlbRoles(candidate),/approved sparse web carrier is forbidden in the raw GLB role/);
 // An unrelated legacy raw at this size and with a different digest retains old semantics.
 assert.equal(resolveGlbRoles({...a,sha256:{glb:'e'.repeat(64)}}).split,false);
 const run=`import runpy,sys,json
sys.argv=['check','--repo','.','--head','0'*40,'--base','0'*40,'--out','/tmp/not-used']
m=runpy.run_path('scripts/lpv-release-checkout.py',run_name='test_profile')
out=[]
for a in json.load(sys.stdin):
 p=a.get('sha256',{})
 flags=('web_glb' in a,'web_glb_bytes' in a,'web_glb_source_sha256' in a,'web_glb' in p)
 try:m['prove_web_profile'](a,p,flags);out.append(True)
 except m['ProofRejected']:out.append(False)
print(json.dumps(out))`;
 assert.deepEqual(JSON.parse(execFileSync('python3',['-c',run],{encoding:'utf8',input:JSON.stringify([...cases,{...a,sha256:{glb:'e'.repeat(64)}}])})),[false,false,false,false,false,false,true]);
});
