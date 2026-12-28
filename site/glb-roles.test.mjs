import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveGlbRoles,MAX_WEB_GLB_BYTES} from './glb-roles.mjs';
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
