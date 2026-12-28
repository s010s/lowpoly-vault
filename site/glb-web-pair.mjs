import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {MAX_WEB_GLB_BYTES} from './glb-roles.mjs';

const EXT = 'EXT_meshopt_compression';
const KHR = 'KHR_meshopt_compression';
const own = (o,k) => Object.hasOwn(o,k);
const obj = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const uint = n => Number.isSafeInteger(n) && n >= 0;
const positive = n => uint(n) && n > 0;
const sha = b => createHash('sha256').update(b).digest('hex');
const check = (condition,message) => { if (!condition) throw new Error(`GLB web pair: ${message}`); };
const offsetOf = o => own(o,'byteOffset') ? o.byteOffset : 0;

function bytes(value,label) {
 if (value instanceof ArrayBuffer) return Buffer.from(new Uint8Array(value));
 if (ArrayBuffer.isView(value)) return Buffer.from(new Uint8Array(value.buffer,value.byteOffset,value.byteLength));
 throw new Error(`GLB web pair: ${label} must contain bytes`);
}
function jsonStrict(text,label) {
 const value=JSON.parse(text);
 const re=/\s*("(?:\\.|[^"\\])*"|[{}\[\]:,]|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/gy;
 let at=0;
 function token() { re.lastIndex=at; const m=re.exec(text); check(m,`${label} malformed JSON token`); at=re.lastIndex; return m[1]; }
 function peek() { let i=at; while (i<text.length && /\s/.test(text[i])) i++; return text[i]; }
 function walk(depth) {
  check(depth<=128,`${label} excessive JSON nesting`);
  const t=token();
  if(t==='{'){
   const keys=new Set();
   if(peek()==='}'){token();return;}
   while(true){const key=JSON.parse(token());check(typeof key==='string'&&!keys.has(key),`${label} duplicate JSON key`);keys.add(key);check(token()===':',`${label} JSON colon`);walk(depth+1);const x=token();if(x==='}')break;check(x===',',`${label} JSON comma`);}
  }else if(t==='['){
   if(peek()===']'){token();return;}
   while(true){walk(depth+1);const x=token();if(x===']')break;check(x===',',`${label} JSON comma`);}
  }else if(/^[-0-9]/.test(t)){check(Number.isFinite(Number(t)),`${label} nonfinite JSON number`);}
 }
 walk(0);check(text.slice(at).trim()==='',`${label} trailing JSON token`);return value;
}

function parse(b,label) {
 check(b.length>=28 && b.readUInt32LE(0)===0x46546c67 && b.readUInt32LE(4)===2 && b.readUInt32LE(8)===b.length,`${label} GLB header`);
 const jlen=b.readUInt32LE(12), jend=20+jlen;
 check(jlen>0 && jlen%4===0 && jend+8<=b.length && b.readUInt32LE(16)===0x4e4f534a,`${label} JSON chunk`);
 const n=b.readUInt32LE(jend);
 check(n>0 && n%4===0 && b.readUInt32LE(jend+4)===0x004e4942 && jend+8+n===b.length,`${label} single exact BIN chunk`);
 const json=jsonStrict(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b.subarray(20,jend)),label);
 check(obj(json)&&json.asset?.version==='2.0'&&Array.isArray(json.buffers)&&Array.isArray(json.bufferViews)&&json.bufferViews.length>0,`${label} GLTF structure`);
 const bin=b.subarray(jend+8), first=json.buffers[0];
 check(obj(first)&&!own(first,'uri')&&positive(first.byteLength)&&first.byteLength<=bin.length&&bin.length-first.byteLength<=3,`${label} embedded BIN size`);
 check(!bin.subarray(first.byteLength).some(x=>x!==0),`${label} nonzero BIN padding`);
 return {json,bin,limit:first.byteLength};
}
function range(offset,length,limit,label) {
 check(uint(offset)&&positive(length)&&offset<=limit&&length<=limit-offset,`${label} out of bounds`);
 return [offset,offset+length];
}
function zeroGaps(bin,spans,label,{compact=false}={}) {
 let end=0;
 for(const [lo,hi] of spans.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1])) {
  check(lo>=end,`${label} overlapping or duplicate bufferView storage`);
  if(compact){check(lo%4===0,`${label} physical view alignment`);check(lo-end<=3,`${label} noncompact physical padding`);}
  if(lo>end) check(!bin.subarray(end,lo).some(x=>x!==0),`${label} nonzero bytes outside bufferViews`);
  end=hi;
 }
 if(compact)check(bin.length-end<=3,`${label} noncompact final physical padding`);
 check(!bin.subarray(end).some(x=>x!==0),`${label} nonzero bytes outside bufferViews`);
}
function extensionList(j,key,label) {
 if(!own(j,key))return [];
 const a=j[key];check(Array.isArray(a)&&a.every(x=>typeof x==='string')&&new Set(a).size===a.length,`${label} invalid ${key}`);return a;
}
function rejectMeshopt(value,label) {
 if(Array.isArray(value)){for(const item of value)rejectMeshopt(item,label);return;}
 if(obj(value)){
  for(const [k,v] of Object.entries(value)){
   check(k!==EXT&&k!==KHR,`${label} undeclared or unsupported meshopt extension`);
   rejectMeshopt(v,label);
  }
 }else if(typeof value==='string')check(value!==EXT&&value!==KHR,`${label} meshopt dependency`);
}
function viewsAndReferences(j,label) {
 for(const k of ['accessors','images','animations'])if(own(j,k))check(Array.isArray(j[k]),`${label} ${k} array`);
 const ref=(i,l)=>check(uint(i)&&i<j.bufferViews.length,`${label} ${l} reference`);
 for(const a of j.accessors??[]){check(obj(a),`${label} accessor`);if(own(a,'bufferView'))ref(a.bufferView,'accessor');if(own(a,'sparse')){check(obj(a.sparse?.indices)&&obj(a.sparse?.values),`${label} sparse accessor`);ref(a.sparse.indices.bufferView,'sparse indices');ref(a.sparse.values.bufferView,'sparse values');}}
 for(const image of j.images??[]){check(obj(image)&&!own(image,'uri'),`${label} external or non-bufferView image`);ref(image.bufferView,'image');}
}

/** Prove actual decoded bytes, not a manifest assertion. Throws on any failure. */
export async function verifyGlbWebPair(rawBytes,webBytes) {
 check((webBytes instanceof ArrayBuffer||ArrayBuffer.isView(webBytes))&&webBytes.byteLength<=MAX_WEB_GLB_BYTES,'web byte budget exceeded or missing bytes');
 const raw=bytes(rawBytes,'raw'),web=bytes(webBytes,'web');
 const r=parse(raw,'raw'), w=parse(web,'web'), rj=r.json, wj=w.json;
 check(rj.buffers.length===1,'raw must contain only one embedded buffer');
 rejectMeshopt(rj,'raw');
 check(wj.buffers.length===2,'web must contain one embedded and one virtual buffer');
 check(isDeepStrictEqual(wj.buffers[1],{byteLength:r.limit,extensions:{[EXT]:{fallback:true}}}),'web invalid virtual fallback buffer');
 check(rj.bufferViews.length===wj.bufferViews.length,'bufferView count changed');
 viewsAndReferences(rj,'raw');viewsAndReferences(wj,'web');
 const rn=structuredClone(rj), wn=structuredClone(wj);
 for(const key of ['extensionsUsed','extensionsRequired']){
  extensionList(rj,key,'raw');const list=extensionList(wj,key,'web');
  check(list.includes(EXT)&&!list.includes(KHR),`web ${key} must declare and require ${EXT}`);
  wn[key]=list.filter(x=>x!==EXT);if(!wn[key].length&&!own(rn,key))delete wn[key];
 }
 wn.buffers=[{...wn.buffers[0],byteLength:r.limit}];
 const rawSpans=[],webSpans=[],jobs=[];
 let attributesViews=0,indicesViews=0,rawViews=0;
 for(let i=0;i<rj.bufferViews.length;i++){
  const rv=rj.bufferViews[i],wv=wj.bufferViews[i],label=`view ${i}`;
  check(obj(rv)&&obj(wv)&&rv.buffer===0&&rv.byteLength===wv.byteLength,`${label} invalid source buffer or changed byteLength`);
  const rs=range(offsetOf(rv),rv.byteLength,r.limit,`${label} raw`);rawSpans.push(rs);
  check(!own(wv,'extensions')||obj(wv.extensions),`${label} extensions object`);
  const hasExt=own(wv,'extensions')&&own(wv.extensions,EXT);
  let ws,codec=null;
  if(hasExt){
   const ext=wv.extensions[EXT];
   check(obj(ext)&&Object.keys(ext).every(k=>['buffer','byteOffset','byteLength','byteStride','count','mode','filter'].includes(k)),`${label} unsupported codec fields`);
   check(wv.buffer===1&&offsetOf(wv)===rs[0],`${label} virtual fallback offset/source mismatch`);
   range(offsetOf(wv),wv.byteLength,r.limit,`${label} virtual fallback`);
   check(ext.buffer===0&&(own(ext,'filter')?ext.filter==='NONE':true),`${label} only NONE filter is supported`);
   check(ext.mode==='ATTRIBUTES'||ext.mode==='INDICES',`${label} only ATTRIBUTES and INDICES sequence are supported`);
   check(positive(ext.count)&&positive(ext.byteStride)&&Number.isSafeInteger(ext.count*ext.byteStride)&&ext.count*ext.byteStride===rv.byteLength,`${label} invalid count/stride/decoded length`);
   if(ext.mode==='ATTRIBUTES'){
    check(ext.byteStride>=4&&ext.byteStride<=256&&ext.byteStride%4===0&&rv.target!==34963,`${label} invalid ATTRIBUTES stride/target`);attributesViews++;
   }else{
    check((ext.byteStride===2||ext.byteStride===4)&&rv.target!==34962&&!own(rv,'byteStride'),`${label} invalid INDICES stride/target`);indicesViews++;
   }
   if(own(rv,'byteStride'))check(rv.byteStride===ext.byteStride,`${label} interleaved stride changed`);
   check(uint(offsetOf(ext))&&offsetOf(ext)%4===0,`${label} unaligned compressed offset`);
   ws=range(offsetOf(ext),ext.byteLength,w.limit,`${label} compressed`);codec=ext;
   delete wn.bufferViews[i].extensions[EXT];
   if(!Object.keys(wn.bufferViews[i].extensions).length&&!own(rv,'extensions'))delete wn.bufferViews[i].extensions;
  }else{
   check(wv.buffer===0,`${label} uncompressed view must be in physical buffer`);
   ws=range(offsetOf(wv),wv.byteLength,w.limit,`${label} physical`);rawViews++;
  }
  webSpans.push(ws);jobs.push({i,rs,ws,codec});
  for(const n of [rn.bufferViews[i],wn.bufferViews[i]]){delete n.buffer;delete n.byteOffset;}
 }
 const compressedViews=attributesViews+indicesViews;
 check(compressedViews>0,'web contains no supported compressed view');
 rejectMeshopt(wn,'normalized web');
 check(isDeepStrictEqual(rn,wn),'non-layout GLTF JSON semantics changed');
 zeroGaps(r.bin,rawSpans,'raw');zeroGaps(w.bin,webSpans,'web',{compact:true});
 const {MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js');
 check(MeshoptDecoder?.supported&&typeof MeshoptDecoder.decodeGltfBuffer==='function','official meshopt decoder unavailable');
 await MeshoptDecoder.ready;
 const reconstructed=Buffer.alloc(r.bin.length);
 for(const {i,rs,ws,codec} of jobs){
  let decoded=w.bin.subarray(ws[0],ws[1]);
  if(codec){const out=Buffer.alloc(rs[1]-rs[0]);MeshoptDecoder.decodeGltfBuffer(out,codec.count,codec.byteStride,decoded,codec.mode,'NONE');decoded=out;}
  check(decoded.equals(r.bin.subarray(rs[0],rs[1])),`view ${i} decoded bytes changed`);
  decoded.copy(reconstructed,rs[0]);
 }
 check(reconstructed.equals(r.bin),'full raw BIN reconstruction changed');
 return {ok:true,rawSha256:sha(raw),webSha256:sha(web),rawBytes:raw.length,webBytes:web.length,rawBinSha256:sha(reconstructed),bufferViews:jobs.length,compressedViews,attributesViews,indicesViews,rawViews,accessors:rj.accessors?.length??0,sparseAccessors:(rj.accessors??[]).filter(a=>own(a,'sparse')).length,images:rj.images?.length??0,animations:rj.animations?.length??0};
}
