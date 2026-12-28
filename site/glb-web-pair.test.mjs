import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyGlbWebPair} from './glb-web-pair.mjs';
import {fixture,pack} from './glb-web-pair-fixture.mjs';
import {verifyExplicitGlbPair} from './glb-profile-dispatch.mjs';
import {SPARSE_MORPH_V1_PROFILE,SPARSE_MORPH_V1_PINS} from './glb-roles.mjs';
const EXT='EXT_meshopt_compression';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sourceIndexBytes=6;
const verify=f=>verifyGlbWebPair(pack(f.raw),pack(f.web));
const ext=(f,i=0)=>f.web.json.bufferViews[i].extensions[EXT];
const reject=async(mutate,pattern)=>{const f=fixture();mutate(f);await assert.rejects(()=>verify(f),pattern);};
test('official decoder: all views, sparse bytes, image, negative Idle weights and index sequence',async()=>{
 const f=fixture(),r=pack(f.raw),w=pack(f.web); const v=await verifyGlbWebPair(r,w);
 assert.equal(v.ok,true);assert.equal(v.rawSha256,sha(r));assert.equal(v.webSha256,sha(w));assert.equal(v.rawBinSha256,sha(f.raw.bin));assert.equal(v.rawBytes,r.length);assert.equal(v.webBytes,w.length);
 assert.deepEqual([v.bufferViews,v.compressedViews,v.attributesViews,v.indicesViews,v.rawViews,v.accessors,v.sparseAccessors,v.images,v.animations],[7,5,4,1,2,5,1,1,1]);
});
test('raw can exceed 5 MB; only actual web bytes are budgeted',async()=>{
 const f=fixture(),big=Buffer.alloc(5_000_004);f.raw.bin.copy(big);f.raw.bin=big;f.raw.json.buffers[0].byteLength=big.length;f.web.json.buffers[1].byteLength=big.length;
 const v=await verify(f);assert(v.rawBytes>5_000_000);assert(v.webBytes<5_000_000);
 await assert.rejects(()=>verifyGlbWebPair(pack(f.raw),Buffer.alloc(5_000_001)),/web byte budget/);
});
test('fail closed: all source and semantic changes',async()=>{
 await reject(f=>{f.raw.bin[0]=1;},/view 0 decoded bytes changed/);
 await reject(f=>{f.raw.bin.writeUInt16LE(1,f.raw.json.bufferViews[1].byteOffset+2);},/view 1 decoded bytes changed/);
 await reject(f=>{f.web.bin[f.web.json.bufferViews[4].byteOffset+12]^=1;},/view 4 decoded bytes changed/);
 await reject(f=>{f.web.json.accessors[2].sparse.values.bufferView=0;},/JSON semantics changed/);
 await reject(f=>{f.web.json.animations[0].samplers[0].interpolation='STEP';},/JSON semantics changed/);
 await reject(f=>{f.web.json.materials[0].extensions.KHR_materials_specular.specularFactor=.9;},/JSON semantics changed/);
 await reject(f=>{f.web.json.bufferViews.reverse();},/view/);
});
test('fail closed: buffers, range, extension, mode, stride and size',async()=>{
 await reject(f=>{ext(f,1).mode='TRIANGLES';},/INDICES sequence/);
 await reject(f=>{ext(f).filter='OCTAHEDRAL';},/NONE filter/);
 await reject(f=>{ext(f).count=Number.MAX_SAFE_INTEGER;},/decoded length/);
 await reject(f=>{ext(f).byteStride=3;},/decoded length/);
 await reject(f=>{ext(f).byteOffset=4*f.web.bin.length;},/out of bounds/);
 await reject(f=>{ext(f).byteOffset=1;},/unaligned/);
 await reject(f=>{ext(f).byteLength=0;},/out of bounds/);
 await reject(f=>{ext(f).buffer=1;},/NONE filter/);
 await reject(f=>{ext(f).unexpected=true;},/unsupported codec fields/);
 await reject(f=>{f.web.json.bufferViews[0].byteOffset+=4;},/virtual fallback/);
 await reject(f=>{f.web.json.buffers[1].uri='fallback.bin';},/virtual fallback/);
 await reject(f=>{f.web.json.buffers[1].extensions[EXT].fallback=false;},/virtual fallback/);
 await reject(f=>{f.web.json.extensionsRequired=[];},/must declare and require/);
 await reject(f=>{f.raw.json.extensionsUsed.push(EXT);},/meshopt dependency/);
 await reject(f=>{f.raw.bin[f.raw.json.bufferViews[1].byteOffset+sourceIndexBytes]=1;},/nonzero bytes outside/);
 await reject(f=>{f.web.bin[ext(f).byteOffset+ext(f).byteLength]=1;},/nonzero bytes outside/);
 await reject(f=>{f.web.bin[ext(f).byteOffset]=0;});
});
test('fail closed: GLB framing and duplicate JSON keys',async()=>{
 const f=fixture(),r=pack(f.raw),w=pack(f.web);const bad=Buffer.from(w);bad.writeUInt32LE(bad.length-4,8);
 await assert.rejects(()=>verifyGlbWebPair(r,bad),/GLB header/);
 await assert.rejects(()=>verifyGlbWebPair(r,Buffer.concat([w,Buffer.alloc(4)])),/GLB header/);
 const duplicate=JSON.stringify(f.raw.json).replace('"buffers":[{','"buffers":[{"byteLength":0,');
 await assert.rejects(()=>verifyGlbWebPair(pack(f.raw,duplicate),w),/duplicate JSON key/);
});

test('reject physical alias, repeated source/virtual view and excess zero padding',async()=>{
 await reject(f=>{f.web.bin=Buffer.concat([f.web.bin,Buffer.alloc(4096)]);f.web.json.buffers[0].byteLength=f.web.bin.length;},/noncompact/);
 await reject(f=>{f.raw.json.bufferViews.push(structuredClone(f.raw.json.bufferViews[0]));f.web.json.bufferViews.push(structuredClone(f.web.json.bufferViews[0]));},/overlapping/);
 await reject(f=>{const orig=f.raw.json.bufferViews[0],off=f.raw.bin.length;const data=f.raw.bin.subarray(orig.byteOffset,orig.byteOffset+orig.byteLength);f.raw.bin=Buffer.concat([f.raw.bin,data]);f.raw.json.buffers[0].byteLength=f.raw.bin.length;f.web.json.buffers[1].byteLength=f.raw.bin.length;f.raw.json.bufferViews.push({...orig,byteOffset:off});const alias=structuredClone(f.web.json.bufferViews[0]);alias.byteOffset=off;f.web.json.bufferViews.push(alias);},/overlapping/);
});


test('explicit dispatch does not broaden V0, auto-detect extras, or fall back after profile failure',async()=>{
 const f=fixture(),raw=pack(f.raw),web=pack(f.web),a={id:'synthetic',glb:'assets/synthetic/model.glb',glb_bytes:raw.length,web_glb:'assets/synthetic/web.glb',web_glb_bytes:web.length,web_glb_source_sha256:sha(raw),sha256:{glb:sha(raw),web_glb:sha(web)}};
 assert((await verifyExplicitGlbPair(a,raw,web)).proof.ok);
 await assert.rejects(()=>verifyExplicitGlbPair({...a,web_glb_profile:'unknown'},raw,web),/unknown or invalid explicit profile/);
 await assert.rejects(()=>verifyExplicitGlbPair({...a,web_glb_profile:SPARSE_MORPH_V1_PROFILE},raw,web),/approved asset/);
 const p=SPARSE_MORPH_V1_PINS,exact={id:p.id,glb:'assets/sacabambaspis/model.glb',glb_bytes:p.rawBytes,web_glb:'assets/sacabambaspis/web.glb',web_glb_bytes:p.webBytes,web_glb_source_sha256:p.rawSha256,sha256:{glb:p.rawSha256,web_glb:p.webSha256},web_glb_profile:SPARSE_MORPH_V1_PROFILE};
 await assert.rejects(()=>verifyExplicitGlbPair(exact,raw,web),/approved raw byte length/);
 const missing={...exact};delete missing.web_glb_profile;
 await assert.rejects(()=>verifyExplicitGlbPair(missing,raw,web),/requires explicit profile/);
 // Fixed accepted bytes cannot be replaced by plausible data with a new metadata pin.
 await assert.rejects(()=>verifyExplicitGlbPair({...exact,sha256:{...exact.sha256,web_glb:sha(web)}},raw,web),/approved asset/);
});
