/** Strict opt-in sparse profile. Old pair gate remains untouched.
 * Explicit opt-in ONE approved raw profile. Byte verification, not visual/release acceptance.
 * No automatic recognition from untrusted extras and no fallback from failure.
 */
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {MAX_WEB_GLB_BYTES} from './glb-roles.mjs';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
const EXT='EXT_meshopt_compression';
export const SPARSE_PAIR_PROFILE='lpv-morph-normal-dense-sparse-v1-0843';
export const PROFILE_RAW_SHA='78eb22245426be90819dfe269aba891ecaf72a84201be18e20d02452cad0daa0';
const PROFILE_RAW_BYTES=17880904, META='LPV_RAW_RECONSTRUCTION_RFC';
const own=(o,k)=>Object.hasOwn(o,k), obj=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const uint=n=>Number.isSafeInteger(n)&&n>=0, positive=n=>uint(n)&&n>0;
const sha=b=>createHash('sha256').update(b).digest('hex');
const check=(c,m)=>{if(!c)throw new Error('GLB sparse pair v1: '+m);};
const eq=(a,b,m)=>check(isDeepStrictEqual(a,b),m);
const offsetOf=o=>own(o,'byteOffset')?o.byteOffset:0;
const align4=n=>Math.ceil(n/4)*4;
const hex=/^[0-9a-f]{64}$/;
const bytes=(x,label)=>{check(x instanceof ArrayBuffer||ArrayBuffer.isView(x),label+' must contain bytes');return Buffer.from(x instanceof ArrayBuffer?new Uint8Array(x):new Uint8Array(x.buffer,x.byteOffset,x.byteLength));};
// Same strictly bounded JSON token walking and key duplication checks as old verifier; never trust metadata JSON strings as parsed objects.
function jsonStrict(text,label){
 const value=JSON.parse(text);
 const re=/\s*("(?:\\.|[^"\\])*"|[{}\[\]:,]|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/gy;
 let at=0;
 function token(){re.lastIndex=at;const m=re.exec(text);check(m,label+' malformed JSON token');at=re.lastIndex;return m[1];}
 function peek(){let i=at;while(i<text.length&&/\s/.test(text[i]))i++;return text[i];}
 function walk(d){check(d<=128,label+' excessive JSON nesting');const t=token();
  if(t==='{'){const keys=new Set();if(peek()==='}'){token();return;}while(true){const k=JSON.parse(token());check(typeof k==='string'&&!keys.has(k),label+' duplicate JSON key');keys.add(k);check(token()===':',label+' JSON colon');walk(d+1);const x=token();if(x==='}')break;check(x===',',label+' JSON comma');}}
  else if(t==='['){if(peek()===']'){token();return;}while(true){walk(d+1);const x=token();if(x===']')break;check(x===',',label+' JSON comma');}}
  else if(/^[-0-9]/.test(t))check(Number.isFinite(Number(t)),label+' nonfinite JSON number');
 }
 walk(0);check(text.slice(at).trim()==='',label+' trailing JSON token');return value;
}
const utf8=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
function parse(b,label){
 check(b.length>=28&&b.readUInt32LE(0)===0x46546c67&&b.readUInt32LE(4)===2&&b.readUInt32LE(8)===b.length,label+' GLB header');
 const jl=b.readUInt32LE(12),je=20+jl;check(jl>0&&jl%4===0&&je+8<=b.length&&b.readUInt32LE(16)===0x4e4f534a,label+' JSON chunk');
 const n=b.readUInt32LE(je);check(n>0&&n%4===0&&b.readUInt32LE(je+4)===0x004e4942&&je+8+n===b.length,label+' single exact BIN chunk');
 const jbytes=b.subarray(20,je),j=jsonStrict(utf8(jbytes),label);const bin=b.subarray(je+8);
 check(obj(j)&&j.asset?.version==='2.0'&&Array.isArray(j.buffers)&&Array.isArray(j.bufferViews)&&j.bufferViews.length>0&&Array.isArray(j.accessors),label+' GLTF structure');
 const first=j.buffers[0];check(obj(first)&&!own(first,'uri')&&positive(first.byteLength)&&first.byteLength<=bin.length&&bin.length-first.byteLength<=3,label+' embedded BIN size');
 check(!bin.subarray(first.byteLength).some(x=>x!==0),label+' nonzero BIN padding');
 return {j,bin,jbytes,limit:first.byteLength};
}
function range(o,n,limit,label){check(uint(o)&&positive(n)&&o<=limit&&n<=limit-o,label+' out of bounds');return [o,o+n];}
function gapsOf(bin,spans,label,{compact=false}={}){
 const gaps=[];let end=0;
 for(const [lo,hi] of spans.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
   check(lo>=end,label+' overlapping or duplicate bufferView storage');
   if(compact){check(lo%4===0,label+' physical alignment');check(lo-end<=3,label+' noncompact physical padding');}
   if(lo>end){check(!bin.subarray(end,lo).some(x=>x!==0),label+' nonzero bytes outside bufferViews');gaps.push([end,lo-end]);}
   end=hi;
 }
 if(compact)check(bin.length-end<=3,label+' noncompact final padding');
 check(!bin.subarray(end).some(x=>x!==0),label+' nonzero tail');return {gaps,tail:bin.length-end};
}
const typeSize={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const componentSize={5121:1,5123:2,5125:4,5126:4};
function idxRead(b,off,width){return width===1?b.readUInt8(off):width===2?b.readUInt16LE(off):b.readUInt32LE(off);}
function idxWrite(b,i,width,v){if(width===1)b.writeUInt8(v,i);else if(width===2)b.writeUInt16LE(v,i);else b.writeUInt32LE(v,i);}
const idxType=w=>({1:5121,2:5123,4:5125})[w],idxWidth=ct=>({5121:1,5123:2,5125:4})[ct];
function accessorBytes(doc,i,views,label){
 const a=doc.accessors[i],l=label+' accessor '+i;check(obj(a)&&positive(a.count)&&typeSize[a.type]&&componentSize[a.componentType],l+' shape');
 const sz=componentSize[a.componentType],elem=typeSize[a.type]*sz,len=a.count*elem;
 check(Number.isSafeInteger(len)&&len<=PROFILE_RAW_BYTES,l+' byte size');
 const out=Buffer.alloc(len);
 if(own(a,'bufferView')){
  const bi=a.bufferView;check(uint(bi)&&bi<views.length,l+' BV reference');
  const v=doc.bufferViews[bi],d=views[bi],off=offsetOf(a),stride=v.byteStride??elem;
  check(uint(off)&&off%sz===0&&positive(stride)&&stride>=elem&&stride%sz===0,l+' accessor alignment/stride');
  range(off,(a.count-1)*stride+elem,d.length,l+' dense array');
  for(let k=0;k<a.count;k++)d.copy(out,k*elem,off+k*stride,off+k*stride+elem);
 }else check(!own(a,'byteOffset'),l+' no base byteOffset');
 if(own(a,'sparse')){
  const s=a.sparse;check(obj(s)&&positive(s.count)&&s.count<=a.count&&obj(s.indices)&&obj(s.values),l+' sparse count/fields');
  const iv=s.indices.bufferView,vv=s.values.bufferView,width=idxWidth(s.indices.componentType);
  check(width&&uint(iv)&&iv<views.length&&uint(vv)&&vv<views.length,l+' sparse reference/width');
  const io=offsetOf(s.indices),vo=offsetOf(s.values);
  check(uint(io)&&io%width===0&&uint(vo)&&vo%sz===0,l+' sparse align');
  range(io,s.count*width,views[iv].length,l+' sparse index');range(vo,s.count*elem,views[vv].length,l+' sparse values');
  let prev=-1;
  for(let k=0;k<s.count;k++){const idx=idxRead(views[iv],io+k*width,width);check(idx>prev&&idx<a.count,l+' sparse index ascending/unique/in-range');prev=idx;views[vv].copy(out,idx*elem,vo+k*elem,vo+k*elem+elem);}
 }
 if(a.componentType===5126)for(let k=0;k<out.length;k+=4)check(Number.isFinite(out.readFloatLE(k)),l+' nonfinite float');
 return out;
}
function profileFromRaw(r){
 const j=r.j;
 eq(j.buffers,[{byteLength:r.bin.length}],'raw ordinary embedded-only buffer');
 check(!own(j,'extras')&&!own(j,'extensionsUsed')&&!own(j,'extensionsRequired')&&j.bufferViews.length===76&&j.accessors.length===59&&j.images.length===1,'raw profile structure');
 const uses=Array.from({length:j.bufferViews.length},()=>[]);
 const track=(v,o)=>{check(uint(v)&&v<uses.length,'raw invalid BV reference');uses[v].push(o);};
 const accessorRoles=Array.from({length:j.accessors.length},()=>[]);
 const role=(a,k)=>{check(uint(a)&&a<accessorRoles.length,'raw invalid accessor reference');accessorRoles[a].push(k);};
 const groups=[];
 for(let mi=0;mi<j.meshes.length;mi++)for(let pi=0;pi<j.meshes[mi].primitives.length;pi++){
  const p=j.meshes[mi].primitives[pi];
  for(const [k,a] of Object.entries(p.attributes))role(a,'base:'+k);
  if(own(p,'indices'))role(p.indices,'primitiveIndex');
  if(p.targets){const normals=[];for(const t of p.targets){for(const [k,a] of Object.entries(t))role(a,'morph:'+k);check(own(t,'NORMAL')&&own(t,'POSITION'),'morph normal/position');normals.push(t.NORMAL);}
   groups.push({mi,pi,normals});
  }
 }
 for(const an of j.animations)for(const s of an.samplers){role(s.input,'animation-input');role(s.output,'animation-output');}
 for(let i=0;i<j.accessors.length;i++){
   const a=j.accessors[i];if(own(a,'bufferView'))track(a.bufferView,{a:i,kind:accessorRoles[i].includes('primitiveIndex')?'primitiveIndex':'accessor'});
   if(own(a,'sparse')){track(a.sparse.indices.bufferView,{a:i,kind:'sparseIndex'});track(a.sparse.values.bufferView,{a:i,kind:'sparseValues'});}
 }
 for(let i=0;i<j.images.length;i++){const im=j.images[i];check(!own(im,'uri')&&im.mimeType==='image/png','raw external/unsupported image');track(im.bufferView,{kind:'image',i});}
 for(const u of uses)check(u.length===1,'raw duplicate/unmapped BV use');
 check(groups.length===2&&groups[0].normals.length===8&&groups[1].normals.length===8,'raw morph profile group count');
 const targets=new Map(),bases=new Set;
 for(let g=0;g<groups.length;g++){
   const group=groups[g];group.baseAccessor=group.normals[g===0?4:0];
   for(const ai of group.normals){
     const a=j.accessors[ai],v=j.bufferViews[a.bufferView];
     eq(accessorRoles[ai],['morph:NORMAL'],'only exclusive morph NORMAL accessor permitted');
     check(a.componentType===5126&&a.type==='VEC3'&&a.count===j.accessors[group.baseAccessor].count&&!own(a,'sparse')&&!own(a,'normalized')&&offsetOf(a)===0&&v.target===34962&&!own(v,'byteStride')&&v.byteLength===a.count*12,'raw tightly packed dense FLOAT VEC3 NORMAL only');
     check(!targets.has(a.bufferView),'raw target BV shared');targets.set(a.bufferView,ai);
   }
   group.baseView=j.accessors[group.baseAccessor].bufferView;bases.add(group.baseView);
 }
 eq([...bases],[35,52],'approved profile base BV identifiers');check(targets.size===16,'raw 16 dense target BVs');
 return {targets,bases,groups,uses};
}
function codecForRaw(j,use){
 if(use.kind==='image')return null;
 const a=j.accessors[use.a];
 if(use.kind==='primitiveIndex'||use.kind==='sparseIndex'){
  const ct=use.kind==='sparseIndex'?a.sparse.indices.componentType:a.componentType,stride=idxWidth(ct),count=use.kind==='sparseIndex'?a.sparse.count:a.count;
  return stride===2||stride===4?{mode:'INDICES',stride,count,offset:use.kind==='sparseIndex'?offsetOf(a.sparse.indices):offsetOf(a)}:null;
 }
 const count=use.kind==='sparseValues'?a.sparse.count:a.count;
 if(a.componentType!==5126||!['VEC2','VEC3'].includes(a.type))return null;
 return {mode:'ATTRIBUTES',stride:4*typeSize[a.type],count,offset:use.kind==='sparseValues'?offsetOf(a.sparse.values):offsetOf(a)};
}
function reassemble(json,bin){
 const h=Buffer.alloc(20),bh=Buffer.alloc(8);h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+json.length+bin.length,8);h.writeUInt32LE(json.length,12);h.write('JSON',16);bh.writeUInt32LE(bin.length,0);bh.write('BIN\0',4);return Buffer.concat([h,json,bh,bin]);
}
/** Caller must explicitly select profile with trusted manifest raw/web pins. Existing v0 is not called here or altered. */
export async function verifySparseMorphPairV1(rawBytes,webBytes,expected){
 check(obj(expected)&&expected.profile===SPARSE_PAIR_PROFILE,'explicit approved profile required');
 check((rawBytes instanceof ArrayBuffer||ArrayBuffer.isView(rawBytes))&&rawBytes.byteLength===PROFILE_RAW_BYTES,'approved raw byte length');
 check((webBytes instanceof ArrayBuffer||ArrayBuffer.isView(webBytes))&&webBytes.byteLength<=MAX_WEB_GLB_BYTES,'web byte budget exceeded or missing bytes');
 check(expected.rawSha256===PROFILE_RAW_SHA&&hex.test(expected.webSha256??'')&&expected.webSha256!==expected.rawSha256,'trusted approved raw/web pins required');
 const raw=bytes(rawBytes,'raw'),web=bytes(webBytes,'web');check(sha(raw)===expected.rawSha256&&sha(web)===expected.webSha256,'actual role SHA differs');
 const r=parse(raw,'raw'),w=parse(web,'web'),j=r.j,c=w.j;
 const profile=profileFromRaw(r),{targets,bases,groups,uses}=profile;
 check(c.bufferViews.length===76&&c.accessors.length===59,'web approved profile BV/accessor count');
 eq(c.buffers,[{byteLength:w.bin.length},{byteLength:r.limit,extensions:{[EXT]:{fallback:true}}}],'web embedded/virtual fallback declaration');
 eq(c.extensionsUsed,[EXT],'web only supported extension used');eq(c.extensionsRequired,[EXT],'web must require meshopt');
 check(obj(c.extras)&&Object.keys(c.extras).length===1&&obj(c.extras[META]),'versioned recovery metadata required');
 const m=c.extras[META];check(m.formatVersion===1,'recovery schema version');
 const rawSpans=[],rawViews=[];
 for(let i=0;i<j.bufferViews.length;i++){
   const v=j.bufferViews[i];check(obj(v)&&v.buffer===0&&!own(v,'extensions')&&!own(v,'byteStride'),'raw ordinary BV');
   const [a,z]=range(offsetOf(v),v.byteLength,r.limit,'raw BV '+i);check(a%4===0,'raw BV alignment');rawSpans.push([a,z]);rawViews.push(r.bin.subarray(a,z));
 }
 const rawGaps=gapsOf(r.bin,rawSpans,'raw');
 // Independently derive the complete web layout. Do not trust recovery map or metadata to determine which BV or accessor to read.
 const oldnew=new Map(),mapping=[],patchPlans=[],expectedDoc=structuredClone(j),newViews=[],decoded=[],physical=[],virtual=[];
 let nextOffset=0,attributesViews=0,indicesViews=0,rawViewCount=0;
 const direct=(i,len,what)=>{
   const v=c.bufferViews[i];check(obj(v),'missing '+what+' BV');const [a,z]=range(offsetOf(v),len,w.limit,what);check(a===align4(nextOffset),what+' physical overlap/gap/order');nextOffset=z;physical.push([a,z]);return w.bin.subarray(a,z);
 };
 check(MeshoptDecoder.supported&&typeof MeshoptDecoder.decodeGltfBuffer==='function','official meshopt decoder unavailable');await MeshoptDecoder.ready;
 for(let old=0;old<j.bufferViews.length;old++){
  if(targets.has(old)&&!bases.has(old))continue;
  const rawV=j.bufferViews[old],i=newViews.length,v=c.bufferViews[i],want=structuredClone(rawV),label='view '+i+' source '+old;
  check(obj(v),label+' missing');oldnew.set(old,i);
  let out;
  if(own(v,'extensions')){
   check(obj(v.extensions)&&Object.keys(v.extensions).length===1&&obj(v.extensions[EXT]),label+' unsupported BV extensions');
   const e=v.extensions[EXT],spec=codecForRaw(j,uses[old][0]);
   check(spec&&spec.offset===0&&spec.count*spec.stride===rawV.byteLength,label+' unsupported compressed role');
   eq(Object.keys(e).sort(),['buffer','byteOffset','byteLength','byteStride','count','filter','mode'].sort(),label+' unsupported codec fields');
   check(e.buffer===0&&e.filter==='NONE'&&e.mode===spec.mode&&e.count===spec.count&&e.byteStride===spec.stride,label+' unsupported codec mode/filter/count/stride');
   check(v.buffer===1&&offsetOf(v)===offsetOf(rawV)&&v.byteLength===rawV.byteLength,label+' virtual fallback offset/source mismatch');
   virtual.push(range(offsetOf(v),v.byteLength,r.limit,label+' virtual range'));
   const [a,z]=range(offsetOf(e),e.byteLength,w.limit,label+' compressed');check(a===align4(nextOffset),label+' physical overlap/gap/order');nextOffset=z;physical.push([a,z]);
   want.buffer=1;want.extensions={[EXT]:{buffer:0,byteOffset:a,byteLength:e.byteLength,byteStride:spec.stride,count:spec.count,mode:spec.mode,filter:'NONE'}};
   out=Buffer.alloc(rawV.byteLength);MeshoptDecoder.decodeGltfBuffer(out,spec.count,spec.stride,w.bin.subarray(a,z),spec.mode,'NONE');
   if(spec.mode==='ATTRIBUTES')attributesViews++;else indicesViews++;
  }else{
   check(v.buffer===0&&v.byteLength===rawV.byteLength,label+' ordinary BV declaration');out=direct(i,rawV.byteLength,label);want.byteOffset=offsetOf(v);rawViewCount++;
  }
  if(bases.has(old)){want.byteStride=12;check(own(want,'extensions'),label+' profile base must be compressed');}
  eq(v,want,label+' BV semantic/layout mismatch');check(out.equals(rawViews[old]),label+' actual decoded bytes differ');newViews.push(want);decoded.push(out);
 }
 // Independently calculate exact bit-level sparse differences from original dense targets, construct expected strictly ascending index payload and full original replacement triples.
 for(const g of groups){
  const base=rawViews[g.baseView],baseI=oldnew.get(g.baseView);
  for(const ai of g.normals){
   const orig=j.accessors[ai],old=orig.bufferView,rows=rawViews[old],a=expectedDoc.accessors[ai];a.bufferView=baseI;
   const indexes=[];for(let n=0;n<orig.count;n++)if(!rows.subarray(n*12,n*12+12).equals(base.subarray(n*12,n*12+12)))indexes.push(n);
   if(!indexes.length)continue;
   const max=indexes.at(-1),width=max<=255?1:max<=65535?2:4,count=indexes.length;
   const idx=Buffer.alloc(count*width),val=Buffer.alloc(count*12);
   for(let n=0;n<count;n++){idxWrite(idx,n*width,width,indexes[n]);rows.copy(val,n*12,indexes[n]*12,indexes[n]*12+12);}
   const iv=newViews.length,vv=iv+1;
   a.sparse={count,indices:{bufferView:iv,componentType:idxType(width)},values:{bufferView:vv}};
   for(const [i,data,role] of [[iv,idx,'indices'],[vv,val,'values']]){
    const label='morph NORMAL patch '+ai+' '+role,actual=direct(i,data.length,label),v={buffer:0,byteOffset:offsetOf(c.bufferViews[i]),byteLength:data.length};
    eq(c.bufferViews[i],v,label+' raw BV declaration');
    if(role==='indices'){let prev=-1;for(let n=0;n<count;n++){const z=idxRead(actual,n*width,width);check(z>prev&&z<orig.count,label+' ascending/unique/in-range');prev=z;}}
    check(actual.equals(data),label+' bitwise mismatch');newViews.push(v);decoded.push(actual);rawViewCount++;
   }
   patchPlans.push({accessor:ai,count,maxIndex:max,indexWidth:width,base:baseI,indices:iv,values:vv});
  }
 }
 check(patchPlans.length===7&&newViews.length===76,'approved patch count and no extra payloads');
 for(let ai=0;ai<j.accessors.length;ai++){
  const a=expectedDoc.accessors[ai],o=j.accessors[ai];if(targets.has(o.bufferView))continue;
  if(own(o,'bufferView'))a.bufferView=oldnew.get(o.bufferView);
  if(own(o,'sparse'))for(const k of ['indices','values'])a.sparse[k].bufferView=oldnew.get(o.sparse[k].bufferView);
 }
 for(let i=0;i<j.images.length;i++)expectedDoc.images[i].bufferView=oldnew.get(j.images[i].bufferView);
 for(let old=0;old<j.bufferViews.length;old++)mapping.push(targets.has(old)?[1,targets.get(old)]:[0,oldnew.get(old)]);
 const meta={originalByteLength:raw.length,originalJSONByteLength:r.jbytes.length,originalBINByteLength:r.bin.length,originalRawSHA256:sha(raw),originalBINSHA256:sha(r.bin),originalJSONSHA256:sha(r.jbytes),plusZeroGaps:rawGaps.gaps,plusZeroTailBytes:rawGaps.tail,rawSources:mapping,originalJSONText:utf8(r.jbytes),formatVersion:1};
 eq(m,meta,'recovery metadata/original JSON/mapping/padding/source identity mismatch');
 // Verify the actual original lexical chunk, not a reserialized or trusted declaration.
 const oldText=Buffer.from(m.originalJSONText,'utf8');check(oldText.equals(r.jbytes),'embedded original JSON chunk mismatch');eq(jsonStrict(utf8(oldText),'embedded original JSON'),j,'embedded original JSON semantic mismatch');
 expectedDoc.bufferViews=newViews;expectedDoc.buffers=[{byteLength:w.bin.length},{byteLength:r.limit,extensions:{[EXT]:{fallback:true}}}];expectedDoc.extensionsUsed=[EXT];expectedDoc.extensionsRequired=[EXT];expectedDoc.extras={[META]:meta};
 eq(c.accessors,expectedDoc.accessors,'web accessor declarations (only approved morph NORMAL sparse rerouting)');
 eq(c,expectedDoc,'non-layout GLTF JSON semantics changed or unauthorized metadata');
 gapsOf(w.bin,physical,'web',{compact:true});
 let vend=0;for(const [a,z] of virtual.slice().sort((a,b)=>a[0]-b[0])){check(a>=vend,'virtual storage overlapping/duplicate');vend=z;}
 check(align4(nextOffset)===w.bin.length,'web unexpected physical tail');
 // Independently expand every actual accessor, including original POSITION sparse and new NORMAL overrides.
 const expanded=[],accessorProof=[];
 for(let i=0;i<j.accessors.length;i++){
  const a=accessorBytes(j,i,rawViews,'source'),b=accessorBytes(c,i,decoded,'web');check(a.equals(b),'expanded accessor '+i+' actual bytes changed');
  expanded.push(b);accessorProof.push({index:i,bytes:b.length,sha256:sha(b)});
 }
 // Independently recover original raw layout from the verified on-wire recovery mapping and actual decoded data.
 const reconstructed=Buffer.alloc(r.bin.length);let prev=0;
 for(let old=0;old<m.rawSources.length;old++){
  const [kind,index]=m.rawSources[old],d=kind===0?decoded[index]:expanded[index],v=j.bufferViews[old],o=offsetOf(v);
  check(d&&d.length===v.byteLength&&o>=prev&&d.equals(rawViews[old]),'original BV '+old+' reconstruction mismatch');d.copy(reconstructed,o);prev=o+d.length;
 }
 check(reconstructed.equals(r.bin),'full original BIN reconstruction changed');
 check(reassemble(oldText,reconstructed).equals(raw),'full original GLB byte reconstruction changed');
 return {ok:true,profile:SPARSE_PAIR_PROFILE,formatVersion:1,rawSha256:sha(raw),webSha256:sha(web),rawBytes:raw.length,webBytes:web.length,rawBinSha256:sha(reconstructed),bufferViews:rawViews.length,compressedViews:attributesViews+indicesViews,attributesViews,indicesViews,rawViews:rawViewCount,accessors:j.accessors.length,sparseAccessors:j.accessors.filter(a=>own(a,'sparse')).length,webSparseAccessors:c.accessors.filter(a=>own(a,'sparse')).length,images:j.images.length,animations:j.animations.length,fullOriginalGLBBitwiseExact:true,patchPlans,accessorProof};
}
/** Standalone prototype for future opt-in gate after existing readPinnedGlbRole/resolveGlbRoles.
 * Keep legacy standard raw validator gate; this validates both actual buffers, permitting only
 * the specific informative unsupported EXT_meshopt_compression message on web, backed by strict decode above.
 */
export async function verifySparseMorphPairV1Validated(rawBytes,webBytes,expected){
 const proof=await verifySparseMorphPairV1(rawBytes,webBytes,expected);
 const {default:validator}=await import('gltf-validator');
 const validation={};
 for(const [role,b] of [['raw',rawBytes],['web',webBytes]]){
  const report=await validator.validateBytes(new Uint8Array(b),{maxIssues:1000,externalResourceFunction:()=>Promise.reject(new Error('external GLB resource forbidden'))});
  const issues=report.issues;check(!issues.numErrors&&!issues.numWarnings&&!issues.truncated,role+' Khronos validator errors/warnings/truncated');
  for(const m of issues.messages??[])if(m.code==='UNSUPPORTED_EXTENSION'){
    check(role==='web'&&m.severity===2&&m.pointer==='/extensionsUsed/0'&&typeof m.message==='string'&&m.message.includes("'EXT_meshopt_compression'"),role+' unexpected unsupported Khronos extension');
  }
  validation[role]=issues;
 }
 return {...proof,validation};
}
