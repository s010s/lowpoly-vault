/**
 * CAPTURE-ONLY TEMPORARY REF. Three exact new static GLBs; never catalog, release,
 * source previews, CI, or acceptance mutation. Existing workflow's runner and
 * artifact directory, stock current DesktopIdleRenderer and exact source pins.
 * This is intentionally NOT the publishable main implementation.
 * r2 selects the standard installed Chrome stable channel, with Chromium
 * sandboxing still explicitly true. Blank no-model health precedes any E read.
 */
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {readFile,realpath,stat,lstat,readlink,access,mkdir,open,mkdtemp,rm} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve,dirname,sep,join,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';

const codeRoot=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const MAP='site/capture-only-three-registered-inputs.json';
const MAP_SHA256='a18ce3850cf2a305bb50451bd6f0a1fabeee4f256525870be0012d62f32b8157';
const EXPECTED_REF='refs/heads/capture/lpv-native-111-310-740-pr527-20261227-r2';
const BROWSER_POLICY=Object.freeze({channel:'chrome',chromiumSandbox:true,headless:true,expectedInstalledExecutable:'/opt/google/chrome/chrome',preinstalledOnly:true,blankHealthBeforeModelRead:true,noFallback:true});
const GPU_FLAGS=Object.freeze(['--use-gl=angle','--use-angle=swiftshader']);
const IDSET=['waterfall-ledge','lava-channel','crucibulum'];
const FOURCC_JSON=0x4e4f534a, FOURCC_BIN=0x004e4942;
const SHA=/^[a-f0-9]{64}$/;
const safeRel=s=>typeof s==='string'&&s.length>0&&!/[\\\u0000-\u001f?#%:]/.test(s)&&!s.startsWith('/')&&s.split('/').every(p=>p&&p!=='.'&&p!=='..');
const digest=b=>createHash('sha256').update(b).digest('hex');
const gitBlob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const same=(a,b,label)=>assert.deepEqual(a,b,label);
const VERSION_BASE='0c3563a559fcb7d3bf178b8bedfbea86fbff3197';
const VERSION_TREE='32632c907f8257d696037f77d3d74ff98d077db1';
const expectedAngle={'waterfall-ledge':[42,23.3],'lava-channel':[42,40],crucibulum:[42,23.3]};
const expectedE={
 'waterfall-ledge':['b93749d8364aa9de4e5d3a2d608e7681e2578c080a74f69cd3b6420a85ff0f43',3101724,'assets/additions/waterfall-ledge/waterfall-ledge-native-two-caps-r002/model.glb'],
 'lava-channel':['c15bf85c760bed8d05f51b02a5841b598ebfd776dd65154b4638226af217af18',4916188,'assets/additions/lava-channel/lava-channel-bank-aperture-r002/model.glb'],
 'crucibulum':['a5ad626664202a0761aca9efbc3e6c9546d9b68974958caa5c93c6b77179348c',1623348,'assets/additions/crucibulum/crucibulum-attached-cup-r002/model.glb'],
};

export function parseCaptureArgs(args){
 assert(args.length===2&&args[0]==='--ids','Usage: node site/capture-model-images.mjs --ids waterfall-ledge,lava-channel,crucibulum');
 const ids=args[1].split(',');
 same([...ids].sort(),[...IDSET].sort(),'Only these exact three unique models, no other input');
 return ids;
}
export function validateMap(map){
 assert(map.review_only===true&&map.baseCommit===VERSION_BASE&&map.baseTree===VERSION_TREE&&map.repository==='s010s/lowpoly-vault'&&map.refPrefix==='refs/heads/capture/');
 same(map.candidateRef,EXPECTED_REF,'Exact r2 capture-only ref');same(map.browserPolicy,BROWSER_POLICY,'Only standard preinstalled sandboxed Chrome policy');
 same(Object.keys(map.models).sort(),[...IDSET].sort());
 for(const id of IDSET){
  const x=map.models[id],e=x.newCandidateE;
  same([e.sha256,e.bytes,e.path],expectedE[id],id+' frozen E');
  assert(safeRel(e.path)&&e.bytes<5000000&&SHA.test(e.sha256)&&/^[a-f0-9]{40}$/.test(e.gitBlob));
  same([x.capturePose.azimuth,x.capturePose.elevation],expectedAngle[id]);
  same([x.capturePose.zoom,x.capturePose.offset,x.capturePose.aspect],[1,[0,0],1]);
  assert(x.dimensionsMetresActualE.length===3&&x.dimensionsMetresActualE.every(v=>Number.isFinite(v)&&v>0));
  assert(Number.isInteger(x.expectedTriangles)&&x.expectedTriangles>0&&Number.isInteger(x.expectedPositionRows)&&x.expectedPositionRows>0&&Number.isInteger(x.expectedPrimitiveCount)&&x.expectedPrimitiveCount>0);
 }
 for(const group of [map.verifiedNonServedFilePins,map.stockModulePins,map.threeModulePins])for(const [path,pin]of Object.entries(group)){
  assert(safeRel(path)&&((SHA.test(pin.sha256||'')&&Number.isInteger(pin.bytes)&&pin.bytes>0)||/^[a-f0-9]{40}$/.test(pin.gitBlob||'')));
 }
 assert(Object.keys(map.stockModulePins).every(p=>p.startsWith('site/')&&/\.m?js$/.test(p)));
 assert(Object.keys(map.threeModulePins).every(p=>p.startsWith('node_modules/three/')&&p.endsWith('.js')));
 return map;
}
function verifyBytes(b,pin,label){
 if(pin.bytes!==undefined)assert.equal(b.length,pin.bytes,label+' length');
 if(pin.sha256)assert.equal(digest(b),pin.sha256,label+' SHA256');
 if(pin.gitBlob)assert.equal(gitBlob(b),pin.gitBlob,label+' Git blob');
}
async function fileBytes(root,rel){
 assert(safeRel(rel));
 const path=resolve(root,rel);
 assert(path.startsWith(root+sep));
 assert.equal(await realpath(path),path,'Capture input symlink or escape');
 assert((await stat(path)).isFile());
 return readFile(path);
}
async function writeExclusive(p,b){
 const fd=await open(p,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
 try{await fd.writeFile(b);}finally{await fd.close();}
}
const jsonBytes=d=>Buffer.from(JSON.stringify(d,null,2)+'\n');
function checkRef(root,map){
 assert.equal(process.env.GITHUB_ACTIONS,'true','GitHub Actions capture-only runner required');
 assert.equal(process.env.GITHUB_EVENT_NAME,'workflow_dispatch');
 assert.equal(process.env.GITHUB_REPOSITORY,map.repository);
 const ref=process.env.GITHUB_REF,head=process.env.GITHUB_SHA,run=process.env.GITHUB_RUN_ID;
 assert.equal(ref,EXPECTED_REF,'Only the authorized exact capture ref');assert(ref.startsWith(map.refPrefix));
 assert(/^[a-f0-9]{40}$/.test(head||'')&&/^\d+$/.test(run||''));
 const runGit=(...args)=>execFileSync('git',['--no-optional-locks',...args],{cwd:root,encoding:'utf8'}).trim();
 assert.equal(runGit('rev-parse','HEAD'),head);
 // Checkout is shallow: raw commit still records the real parent without
 // fetching history or reading remotes. A single capture-only commit only.
 const commit=runGit('cat-file','-p',head),header=commit.split('\n\n')[0];
 same([...header.matchAll(/^parent ([a-f0-9]{40})$/gm)].map(m=>m[1]),[map.baseCommit],'Capture ref must be one commit directly on pinned PR527');
 return {repository:map.repository,ref,head,runId:run,baseCommit:map.baseCommit,baseTree:map.baseTree};
}
export function readStaticGlb(e,c){
 assert(e.length>=28&&e.toString('ascii',0,4)==='glTF'&&e.readUInt32LE(4)===2&&e.readUInt32LE(8)===e.length);
 const jl=e.readUInt32LE(12);assert(jl>0&&jl%4===0&&e.readUInt32LE(16)===FOURCC_JSON&&20+jl+8<e.length);
 const j=JSON.parse(e.toString('utf8',20,20+jl).trim());
 const bl=e.readUInt32LE(20+jl); assert(e.readUInt32LE(24+jl)===FOURCC_BIN&&28+jl+bl===e.length);
 assert(j.asset?.version==='2.0'&&!j.animations?.length&&!j.skins?.length);
 assert(Array.isArray(j.buffers)&&j.buffers.length===1&&j.buffers[0].uri===undefined);
 assert(j.buffers[0].byteLength<=bl&&bl-j.buffers[0].byteLength<=3);
 assert(j.images?.length>0&&j.images.every(x=>x.uri===undefined&&Number.isInteger(x.bufferView)&&['image/png','image/jpeg','image/webp'].includes(x.mimeType)));
 // No externally referenced strings hidden in the source JSON. GLB contains
 // only inline bufferViews for images and one BIN. Do not use old carrier.
 const findUri=o=>{if(o&&typeof o==='object')for(const [k,v] of Object.entries(o)){assert(k!=='uri','External URI forbidden');findUri(v);}};
 findUri(j);
 let triangles=0,positionRows=0,primitives=0;
 for(const mesh of j.meshes)for(const p of mesh.primitives){
  assert((p.mode??4)===4&&!p.targets?.length&&p.attributes.POSITION!==undefined&&p.attributes.NORMAL!==undefined&&p.attributes.TEXCOORD_0!==undefined);
  const n=j.accessors[p.attributes.POSITION].count, count=p.indices===undefined?n:j.accessors[p.indices].count;
  assert(Number.isInteger(n)&&n>0&&Number.isInteger(count)&&count>0&&count%3===0);
  triangles+=count/3;positionRows+=n;primitives++;
 }
 same([triangles,positionRows,primitives],[c.expectedTriangles,c.expectedPositionRows,c.expectedPrimitiveCount],'Exact actual GLB structure');
 return {triangles,positionRows,primitives,embeddedImages:j.images.length,jsonBytes:jl,binBytes:bl,generator:j.asset.generator??null};
}
function packet(b){return {bytes:b.length,sha256:digest(b),gitBlob:gitBlob(b)};}
function pngBytes(data,size){
 assert(typeof data==='string'&&data.startsWith('data:image/png;base64,'));
 const b=Buffer.from(data.slice('data:image/png;base64,'.length),'base64');
 same(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 same(b.toString('ascii',12,16),'IHDR');
 same([b.readUInt32BE(16),b.readUInt32BE(20)],[size,size]);
 assert.equal(b[24],8,'8-bit PNG');assert.equal(b[25],6,'RGBA PNG, not opaque or indexed');
 return b;
}
const isNear=(a,b,t=1e-10)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=t;
function maxNumericDiff(a,b,label){
 if(Array.isArray(a)){assert(Array.isArray(b)&&a.length===b.length,label);return a.reduce((m,x,i)=>Math.max(m,maxNumericDiff(x,b[i],label+'.'+i)),0);}
 if(a&&typeof a==='object'){same(Object.keys(a).sort(),Object.keys(b).sort(),label+' keys');return Object.keys(a).reduce((m,k)=>Math.max(m,maxNumericDiff(a[k],b[k],label+'.'+k)),0);}
 if(typeof a==='number'){assert(Number.isFinite(a)&&Number.isFinite(b),label);return Math.abs(a-b);}
 same(a,b,label);return 0;
}
function crossProjection(a,b,expectedRows){
 assert.equal(a.length,expectedRows*3*8);assert.equal(b.length,a.length);let m=0;
 for(let i=0;i<a.length;i+=8){const x=a.readDoubleLE(i),y=b.readDoubleLE(i);assert(Number.isFinite(x)&&Number.isFinite(y));m=Math.max(m,Math.abs(x-y));}
 assert(m<=1e-10,'Independent actual projected vertices differ');
 return {maxAbsoluteNDC:m,identicalBytes:a.equals(b),rows:expectedRows};
}
function pageHTML(size,nonce){
 const html='<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style nonce="'+nonce+'">html,body{margin:0;overflow:hidden;background:transparent;}#stage{position:fixed;left:0;top:0;width:'+size+'px;height:'+size+'px;}.preview-renderer{position:fixed;inset:0;pointer-events:none}</style><body data-site-base="/"><div id="stage"></div><script type="importmap" nonce="'+nonce+'">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type="module" nonce="'+nonce+'">import {DesktopIdleRenderer} from "/site/gallery/desktop-idle-renderer.js";import * as THREE from "three";window.stockClass=DesktopIdleRenderer;window.tr=THREE;</script>';
 return html;
}
function deadline(p,ms,label){
 let id;return Promise.race([p,new Promise((_,reject)=>{id=setTimeout(()=>reject(Error(label+' timeout')),ms)})]).finally(()=>clearTimeout(id));
}
// Actual browser evaluation. Stock class methods only; no model edits,
// simulated camera or independently reconstructed image. Candidate is static.
async function evaluateRenderer({asset,size,expectedBytes,expectedRows,expectedTriangles,expectedPrimitives}){
 const T=window.tr,R=new window.stockClass(document.querySelector('#stage'),()=>{},{playIdle:false,autoTurn:false}),v=R.detail;
 const fail=(ok,msg)=>{if(!ok)throw Error(msg);};
 const equal=(a,b,msg)=>fail(JSON.stringify(a)===JSON.stringify(b),msg);
 const host=R.host,rect=host.getBoundingClientRect();
 fail(T.REVISION==='180'&&rect.width===size&&rect.height===size&&rect.left===0&&rect.top===0,'Actual viewport/THREE mismatch');
 fail(!matchMedia('(max-width:760px)').matches&&!document.hidden&&window.devicePixelRatio===1,'Non-desktop or wrong DPR');
 fail(await R.select(asset),'Actual stock select failed');
 const c=v.camera,gl=R.renderer.getContext();
 let observedGLError=null;
 const checkGL=where=>{observedGLError=gl.getError();fail(!R.lost&&!gl.isContextLost()&&observedGLError===gl.NO_ERROR,'GL error/context loss: '+where);};
 fail(v.entry.sha256===asset.sha256.glb&&v.entry.bytes===expectedBytes&&R.stats.detailStatus==='ready'&&R.stats.detailFirstFrameId===asset.id&&!v.idle&&!v.entry.idle&&!v.entry.skinned&&!R.autoTurn&&!R.hover&&!R.comparison,'Exact source/static first-frame mismatch');
 fail(R.renderer.getPixelRatio()===1&&R.detailPresentable()&&gl instanceof WebGL2RenderingContext,'Not actual drawable WebGL2 first frame');
 checkGL('selection');
 function snap(){
  c.updateMatrixWorld(true);v.model.updateMatrixWorld(true);
  return {position:c.position.toArray(),quaternion:c.quaternion.toArray(),up:c.up.toArray(),target:R.controls.target.toArray(),near:c.near,far:c.far,fov:c.fov,zoom:c.zoom,aspect:c.aspect,projection:c.projectionMatrix.toArray(),cameraWorld:c.matrixWorld.toArray(),cameraWorldInverse:c.matrixWorldInverse.toArray(),view:c.view?structuredClone(c.view):null,screenShift:v.screenShift,screenShiftY:v.screenShiftY,modelMatrix:v.model.matrixWorld.toArray(),orientation:v.orientation.quaternion.toArray(),authoredRoot:v.authoredRoot.matrixWorld.toArray(),entrySize:v.entry.size.toArray(),entryBox:[v.entry.box.min.toArray(),v.entry.box.max.toArray()],scale:v.scale};
 }
 const optical=s=>({position:s.position,quaternion:s.quaternion,up:s.up,target:s.target,near:s.near,far:s.far,fov:s.fov,zoom:s.zoom,aspect:s.aspect,cameraWorld:s.cameraWorld,cameraWorldInverse:s.cameraWorldInverse,modelMatrix:s.modelMatrix,orientation:s.orientation,authoredRoot:s.authoredRoot,entrySize:s.entrySize,entryBox:s.entryBox,scale:s.scale});
 const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
 async function canvasRecord(canvas,label){
  fail(canvas&&canvas.width===size&&canvas.height===size,label+' actual canvas dimensions');
  const pix=canvas.getContext('2d').getImageData(0,0,size,size).data;
  const hist=new Array(256).fill(0),thresholds=[1,16,64,128,240,255],masks={};
  for(const q of thresholds)masks[q]={total:0,bbox:[size,size,-1,-1]};
  for(let i=0;i<pix.length;i+=4){
   const a=pix[i+3];hist[a]++;const z=i/4,x=z%size,y=Math.floor(z/size);
   for(const q of thresholds)if(a>=q){const p=masks[q];p.total++;const b=p.bbox;b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);}
  }
  fail(hist[0]>0&&hist[255]>0&&masks[128].total>0,label+' actual alpha missing');
  checkGL(label);
  return {dataURL:canvas.toDataURL('image/png'),rgbaSha256:await sha(pix),width:size,height:size,alpha:{histogram:hist,transparentPixels:hist[0],partialPixels:pix.length/4-hist[0]-hist[255],opaquePixels:hist[255],masks}};
 }
 const initial=snap();
 fail(Math.abs(initial.screenShift-.06)<1e-9&&initial.screenShiftY===0&&Math.abs(initial.fov-38)<1e-9&&initial.zoom===1&&initial.aspect===1,'Unexpected native projection shift or optics');
 fail(initial.view?.enabled===true,'Native UI camera shift not active');
 const native=await canvasRecord(R.captureDetail({transparent:true}),'native-first-frame');
 equal(initial,snap(),'Native capture altered controls');
 v.screenShift=0;v.screenShiftY=0;R.draw();
 const centered=snap();
 equal(optical(initial),optical(centered),'Centering changed something other than projection offset');
 fail(centered.screenShift===0&&centered.screenShiftY===0&&!centered.view?.enabled,'Centered actual view still shifted');
 // Actual native and centered matrices differ in horizontal projection, not
 // camera pose. All non-offset projection elements must be bit equal.
 fail(initial.projection[8]!==centered.projection[8],'Centering had no actual horizontal projection change');
 const nonOffsetProjectionDelta=Math.max(...initial.projection.map((x,i)=>i===8?0:Math.abs(x-centered.projection[i])));
 fail(nonOffsetProjectionDelta<=1e-10,'Unexpected non-offset projection matrix delta');
 const square=await canvasRecord(R.captureDetail({transparent:true}),'centered-raw');
 equal(centered,snap(),'Centered raw capture altered optics');
 const P=new T.Vector3(), projected={left:Infinity,right:-Infinity,top:-Infinity,bottom:Infinity,zMin:Infinity,zMax:-Infinity};
 const coords=new Float64Array(expectedRows*3),parts=[];let rows=0,triangles=0;
 v.model.updateMatrixWorld(true);c.updateMatrixWorld(true);
 v.model.traverse(mesh=>{
  if(!mesh.isMesh)return;
  const g=mesh.geometry,a=g.attributes.position;fail(a&&g.attributes.normal&&g.attributes.uv,'Actual loaded P/N/UV missing');
  const n=a.count,t=(g.index?.count??n)/3;fail(Number.isInteger(t)&&t>0,'Unexpected triangle primitive');
  parts.push({name:mesh.name,positionRows:n,triangles:t,indexed:!!g.index,normalRows:g.attributes.normal.count,uvRows:g.attributes.uv.count});
  for(let i=0;i<n;i++){
   fail(rows<expectedRows,'Unexpected projected vertex rows');
   mesh.getVertexPosition(i,P).applyMatrix4(mesh.matrixWorld).project(c);
   fail([P.x,P.y,P.z].every(x=>Number.isFinite(x)&&x>=-1&&x<=1),'Projected vertex clipped/nonfinite');
   coords[3*rows]=P.x;coords[3*rows+1]=P.y;coords[3*rows+2]=P.z;rows++;
   projected.left=Math.min(projected.left,P.x);projected.right=Math.max(projected.right,P.x);projected.top=Math.max(projected.top,P.y);projected.bottom=Math.min(projected.bottom,P.y);projected.zMin=Math.min(projected.zMin,P.z);projected.zMax=Math.max(projected.zMax,P.z);
  }
  triangles+=t;
 });
 fail(rows===expectedRows&&triangles===expectedTriangles&&parts.length===expectedPrimitives,'Actual projected count or material primitive count changed');
 const project=(x,z)=>{P.set(x,.003,z).project(c);return [(P.x+1)/2,(1-P.y)/2];};
 const floorCenter=project(0,0);let rad=Math.max(v.entry.size.x,v.entry.size.z)*v.scale*.58,floorPoints;
 for(let i=0;i<9;i++){floorPoints=Array.from({length:48},(_,j)=>project(Math.cos(j/48*Math.PI*2)*rad,Math.sin(j/48*Math.PI*2)*rad));if(floorPoints.every(([x,y])=>x>.025&&x<.975&&y>.025&&y<.975))break;rad*=.88;}
 fail(floorPoints.length===48&&floorPoints.every(p=>p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)),'Actual registered floor points out of frame');
 const ray=c.position.clone().sub(R.controls.target);
 const azimuth=T.MathUtils.radToDeg(Math.atan2(ray.x,ray.z)),elevation=T.MathUtils.radToDeg(Math.asin(ray.y/ray.length()));
 fail(Math.abs(azimuth-asset.wheelSpec.azimuth)<1e-6&&Math.abs(elevation-asset.wheelSpec.elevation)<1e-6,'Measured registered camera angles changed');
 const wheelSpec={azimuth,elevation,zoom:c.zoom,offset:[0,0],aspect:1,projectedBounds:{left:projected.left,right:projected.right,top:projected.top,bottom:projected.bottom},floorCenter,floorPoints};
 const outBytes=new Uint8Array(coords.length*8),dv=new DataView(outBytes.buffer);
 for(let i=0;i<coords.length;i++)dv.setFloat64(i*8,coords[i],true);
 let projectionBinary='';for(let i=0;i<outBytes.length;i+=16384)projectionBinary+=String.fromCharCode(...outBytes.subarray(i,i+16384));
 const projectionBase64=btoa(projectionBinary),projectionSha256=await sha(outBytes);
 v.screenShift=initial.screenShift;v.screenShiftY=initial.screenShiftY;R.draw();
 const restored=snap();equal(initial,restored,'Native camera/scene not restored');
 checkGL('restored');
 const debug=gl.getExtension('WEBGL_debug_renderer_info');
 const gpu={renderer:gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),vendor:gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL??gl.VENDOR),version:gl.getParameter(gl.VERSION),shadingLanguage:gl.getParameter(gl.SHADING_LANGUAGE_VERSION),webGL2:gl instanceof WebGL2RenderingContext};
 fail(gpu.webGL2&&gpu.renderer&&gpu.version,'Actual GPU unavailable');
 // Actual project renderer lighting and materials, never assumed from source
 // defaults. Omit runtime UUIDs; preserve fields that must agree in each cold
 // resolution. Shadow viewport can legitimately have different pixel extents.
 v.scene.updateMatrixWorld(true);v.model.updateMatrixWorld(true);
 const lights=[],materials=[];
 const tex=t=>t?{width:t.image?.width??null,height:t.image?.height??null,colorSpace:t.colorSpace,wrapS:t.wrapS,wrapT:t.wrapT,magFilter:t.magFilter,minFilter:t.minFilter,flipY:t.flipY,channel:t.channel??null}:null;
 v.scene.traverse(o=>{if(!o.isLight)return;const q=o.shadow?.camera;
  lights.push({type:o.type,color:o.color?.getHexString()??null,groundColor:o.groundColor?.getHexString()??null,intensity:o.intensity,position:o.getWorldPosition(new T.Vector3()).toArray(),target:o.target?o.target.getWorldPosition(new T.Vector3()).toArray():null,castShadow:o.castShadow,shadow:o.shadow?{mapSize:o.shadow.mapSize.toArray(),bias:o.shadow.bias,normalBias:o.shadow.normalBias,radius:o.shadow.radius,camera:q?{near:q.near,far:q.far,left:q.left??null,right:q.right??null,top:q.top??null,bottom:q.bottom??null}:null}:null});
 });
 v.model.traverse(o=>{if(!o.isMesh)return;const list=Array.isArray(o.material)?o.material:[o.material];
  materials.push({mesh:o.name,materials:list.map(m=>({name:m.name,type:m.type,color:m.color?.getHexString()??null,roughness:m.roughness??null,metalness:m.metalness??null,ior:m.ior??null,opacity:m.opacity,transparent:m.transparent,side:m.side,alphaTest:m.alphaTest,depthWrite:m.depthWrite,map:tex(m.map),normalMap:tex(m.normalMap),roughnessMap:tex(m.roughnessMap),metalnessMap:tex(m.metalnessMap),emissiveMap:tex(m.emissiveMap)}))});
 });
 fail(lights.length>0&&materials.length===parts.length&&materials.every(m=>m.materials.every(x=>x.type&&typeof x.roughness==='number'&&typeof x.metalness==='number')),'Actual light/physical material reads missing');
 const lightingAndMaterial={lights,materials,renderer:{toneMapping:R.renderer.toneMapping,exposure:R.renderer.toneMappingExposure,outputColorSpace:R.renderer.outputColorSpace,shadowMapType:R.renderer.shadowMap.type,shadowMapEnabled:R.renderer.shadowMap.enabled,antialias:gl.getContextAttributes()?.antialias,alpha:gl.getContextAttributes()?.alpha}};
 const actualContext={buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],canvas:[R.renderer.domElement.width,R.renderer.domElement.height],logical:R.renderer.getSize(new T.Vector2()).toArray(),shadowViewport:v.shadowViewport.value.toArray(),dpr:R.renderer.getPixelRatio(),phoneMatches:R.phone.matches,reducedMotion:R.motion.matches,documentHidden:document.hidden,inPlace:R.inPlace,pageBackdrop:R.pageBackdrop,detailPresentationPresent:!!v.asset.detailPresentation};
 fail(!actualContext.phoneMatches&&actualContext.dpr===1&&!actualContext.documentHidden&&actualContext.buffer[0]===innerWidth&&actualContext.buffer[1]===innerHeight,'Actual desktop framebuffer mismatch');
 checkGL('actual-light-material-and-GPU');
 return {native,square,nativeCam:initial,centerCam:centered,restoredCam:restored,optics:optical(centered),wheelSpec,projectedNDC:projected,projectedRows:rows,triangles,parts,projectionSha256,projectionBase64,
  sourceSha:v.entry.sha256,sourceBytes:v.entry.bytes,firstFrameId:R.stats.detailFirstFrameId,detailStatus:R.stats.detailStatus,modelRequestCount:R.stats.requests,glError:observedGLError,contextLost:gl.isContextLost(),gpu,lightingAndMaterial,actualContext,nativeVsCenteredNonOffsetProjectionDelta:nonOffsetProjectionDelta,
  captureMode:{size,viewport:[innerWidth,innerHeight],host:[rect.left,rect.top,rect.width,rect.height],pixelRatio:R.renderer.getPixelRatio(),nativeShift:initial.screenShift,registeredShift:0,playIdle:false,autoTurn:false,three:T.REVISION},clearAlpha:R.renderer.getClearAlpha(),stats:{frames:R.stats.frames,detailPaintSerial:R.stats.detailPaintSerial}};
}

// Read-only integrity/ownership gate for Playwright's actual standard Linux
// Chrome path. A runner software manifest or public report is not evidence of
// permissions on THIS job. Do not chmod/chown, repair, replace, run a wrapper,
// change AppArmor, or change any OS policy. Symlink mode 0777 is not a write
// permission on the target; verify the link's root owner, containing directory,
// every resolved component and the final real direct ELF separately.
async function attestInstalledChrome(){
 const declared=BROWSER_POLICY.expectedInstalledExecutable;
 const observed=[],secureChecked=new Set(),linkVisited=new Set();
 const answer={status:'CHECKING',declaredPath:declared,jobUid:typeof process.getuid==='function'?process.getuid():null,jobEffectiveUid:typeof process.geteuid==='function'?process.geteuid():null,jobGid:typeof process.getgid==='function'?process.getgid():null,actualChecks:observed,hostSecurityChanged:false,noPermissionModification:true};
 const mode=x=>(x.mode&0o7777).toString(8).padStart(4,'0');
 const kind=x=>x.isSymbolicLink()?'symlink':x.isDirectory()?'directory':x.isFile()?'file':'other';
 const meta=(p,x)=>({path:p,type:kind(x),uid:x.uid,gid:x.gid,mode:mode(x)});
 async function readOnlyEntry(p,x){
  if(secureChecked.has(p))return;
  const row={...meta(p,x),jobW_OK:null};observed.push(row);
  assert.equal(x.uid,0,'Official Chrome path component not root-owned: '+p);
  assert.equal(x.mode&0o022,0,'Official Chrome path component group/other writable: '+p);
  try{await access(p,constants.W_OK);}
  catch(e){
   row.jobW_OK=false;row.writeAccessResult=e.code??'UNKNOWN';
   assert(['EACCES','EPERM','EROFS'].includes(e.code),'Unable to verify actual job write permission: '+p);
   secureChecked.add(p);return;
  }
  row.jobW_OK=true;row.writeAccessResult='ALLOWED';
  throw Error('Official Chrome path component writable by actual job user: '+p);
 }
 async function walk(abs,depth=0){
  assert(isAbsolute(abs)&&depth<=16,'Invalid/looping official executable link chain');
  const parts=abs.split('/').filter(Boolean);
  let cursor='/';const rootStat=await lstat(cursor);
  assert(rootStat.isDirectory(),'Root directory unavailable');await readOnlyEntry(cursor,rootStat);
  for(let i=0;i<parts.length;i++){
   cursor=join(cursor,parts[i]);const x=await lstat(cursor);
   if(x.isSymbolicLink()){
    const row={...meta(cursor,x),symlinkModeNotPermissionOfTarget:true,jobW_OK:'NOT_APPLICABLE_LINK_MODE_VERIFY_TARGET_AND_PARENT'};observed.push(row);
    assert.equal(x.uid,0,'Official Chrome symlink not root-owned: '+cursor);
    assert(!linkVisited.has(cursor),'Repeated official symlink');linkVisited.add(cursor);
    // Never lexically discard a target's parent component or emit its raw
    // link text. Only a safe chain within the fixed official tree may proceed.
    const raw=await readlink(cursor);
    assert(typeof raw==='string'&&raw.length>0&&!/[\u0000-\u001f\u007f-\u009f]/.test(raw)&&!raw.split('/').includes('..'),'Rejected unsafe official Chrome symlink target form');
    const next=resolve(dirname(cursor),raw,...parts.slice(i+1));
    assert(isAbsolute(next)&&next.startsWith('/opt/google/chrome/'),'Rejected official Chrome symlink outside fixed installation tree');
    row.resolvedLinkWithinOfficialDirectory=true;
    return walk(next,depth+1);
   }
   const last=i===parts.length-1;
   assert(last?x.isFile():x.isDirectory(),'Unexpected official executable path component type: '+cursor);
   await readOnlyEntry(cursor,x);
   if(last)return {path:cursor,lstat:x};
  }
  throw Error('Missing actual official executable');
 }
 try{
  assert(Number.isInteger(answer.jobUid)&&answer.jobUid>0&&answer.jobEffectiveUid===answer.jobUid,'Official launch must run as real/effective non-root job user');
  const walked=await walk(declared);
  const resolvedPath=await realpath(declared);
  assert.equal(resolvedPath,walked.path,'Official executable changed during read-only path check');
  assert(resolvedPath.startsWith('/opt/google/chrome/'),'Actual executable outside official installed Chrome directory');
  const finalStat=await stat(resolvedPath);
  assert(finalStat.isFile()&&finalStat.uid===0&&(finalStat.mode&0o022)===0&&(finalStat.mode&0o111)!==0,'Official actual executable permissions/type invalid');
  assert.equal(finalStat.dev,walked.lstat.dev);assert.equal(finalStat.ino,walked.lstat.ino);
  // Standard channel directly executes Chrome ELF. Read only its fixed
  // four-byte magic via no-follow read; do not evaluate or run a wrapper or
  // guess another executable if this does not match.
  const fd=await open(resolvedPath,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
   const sameFile=await fd.stat(),magic=Buffer.alloc(4);
   assert.equal(sameFile.dev,finalStat.dev);assert.equal(sameFile.ino,finalStat.ino);assert.equal(sameFile.uid,0);assert.equal(sameFile.mode&0o022,0);
   const got=await fd.read(magic,0,4,0);assert.equal(got.bytesRead,4);
   assert.equal(magic.toString('hex'),'7f454c46','Official standard channel target is not direct ELF');
  }finally{await fd.close();}
  return {...answer,status:'ACTUAL_PREINSTALLED_CHROME_PATH_READ_ONLY_GUARD_PASS',resolvedPath,resolvedFile:{...meta(resolvedPath,finalStat),bytes:finalStat.size,elfMagic:'7f454c46',jobW_OK:false,actualExecutable:true},allComponentOwnersRoot:true,allActualFileAndDirectoriesNotGroupOrOtherWritable:true,allActualFileAndDirectoriesJobW_OKFalse:true};
 }catch(e){
  // The fixed rejection messages are safe; unexpected filesystem errors may
  // contain the untrusted attempted path, so never attach the original error.
  const reason=e.code&&e.code!=='ERR_ASSERTION'?'Official Chrome path verification filesystem error':String(e.message??'Official Chrome path verification failed').slice(0,1000);
  const stopped=Error(reason);
  stopped.installGuardSnapshot={...answer,status:'FAILED',message:reason,browserStarted:false};
  throw stopped;
 }
}

// Actual Chrome launch evidence from Playwright's own browser CDP session,
// not a separately launched version process or a guessed executable. No
// remote-debugging port, no host security change, no alternative executable.
export function checkObservedChromeArgs(argv,expectedPath,resolvedPath=expectedPath){
 assert(Array.isArray(argv)&&argv.length>1&&argv.every(s=>typeof s==='string'&&!/[\u0000-\u001f]/.test(s)),'Actual Chrome argv required');
 assert.equal(expectedPath,BROWSER_POLICY.expectedInstalledExecutable);
 assert(resolvedPath.startsWith('/opt/google/chrome/'),'Resolved Chrome target outside official directory');
 assert([expectedPath,resolvedPath].includes(argv[0]),'Actual launched executable must match verified installed official Chrome path');
 assert(argv.includes('--enable-automation')&&GPU_FLAGS.every(x=>argv.includes(x)),'Actual standard launch flags missing');
 const forbidden=new Set(['--no-sandbox','--disable-setuid-sandbox','--disable-gpu-sandbox','--disable-seccomp-filter-sandbox','--disable-namespace-sandbox','--no-zygote','--allow-sandbox-debugging','--disable-web-security','--ignore-certificate-errors','--allow-insecure-localhost','--enable-unsafe-swiftshader','--remote-debugging-port','--load-extension','--proxy-server','--proxy-pac-url']);
 for(const arg of argv.slice(1)){
  const flag=arg.split('=')[0];
  assert(!forbidden.has(flag),'Unacceptable actual browser security/network switch');
  // Playwright's standard isolated-profile --password-store=basic switch is
  // a backend selector, not a password or credential. No other such flag.
  if(flag==='--password-store')assert.equal(arg,'--password-store=basic','Unexpected password-store backend switch');
  else assert(!/password|credential|authorization|access[_-]?token|api[_-]?key/i.test(flag),'Unexpected credential-bearing browser switch');
 }
 return {actualExecutable:argv[0],verifiedResolvedExecutable:resolvedPath,actualArguments:argv.slice(1),forbiddenSwitchesObserved:[]};
}
async function observeChromeLaunch(browser,installGuard){
 const expectedPath=installGuard.declaredPath,resolvedPath=installGuard.resolvedPath;
 assert.equal(installGuard.status,'ACTUAL_PREINSTALLED_CHROME_PATH_READ_ONLY_GUARD_PASS');
 const cdp=await browser.newBrowserCDPSession();
 try{
  const observed=await cdp.send('Browser.getBrowserCommandLine');
  const version=await cdp.send('Browser.getVersion');
  const args=checkObservedChromeArgs(observed.arguments,expectedPath,resolvedPath);
  assert(/^(?:Chrome|HeadlessChrome)\/[0-9.]+$/.test(version.product),'Not actual Chrome stable browser product');
  assert.equal(version.product.split('/')[1],browser.version(),'Actual CDP/Playwright version mismatch');
  return {status:'OBSERVED_CHROME_STANDARD_CHANNEL_LAUNCHED',channel:BROWSER_POLICY.channel,chromiumSandboxRequested:true,headless:true,preinstalledOnly:true,expectedInstalledExecutable:expectedPath,...args,product:version.product,version:browser.version(),protocolVersion:version.protocolVersion,jsVersion:version.jsVersion,noFallback:true};
 }finally{await cdp.detach();}
}
// Do not serve any source file, create any HTTP listener, or import any model
// module until this no-model about:blank browser-only health test succeeds.
// A single actual WebGL2 framebuffer clear/read establishes only that the
// sandboxed renderer is usable. It is not a model or preview verdict.
async function blankHealth(browser){
 let ctx;
 const requests=[],blocked=[],pageErrors=[],requestFailures=[],consoleErrors=[];
 try{
  ctx=await browser.newContext({viewport:{width:64,height:64},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.route('**/*',route=>{const u=new URL(route.request().url());blocked.push({protocol:u.protocol});return route.abort();});
  ctx.on('request',r=>requests.push({protocol:new URL(r.url()).protocol}));
  ctx.on('requestfailed',r=>requestFailures.push({protocol:new URL(r.url()).protocol,error:r.failure()?.errorText??'unknown'}));
  const page=await ctx.newPage();
  page.on('pageerror',e=>pageErrors.push(String(e.message).slice(0,400)));
  page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text().slice(0,400));});
  assert.equal(page.url(),'about:blank');
  const observation=await deadline(page.evaluate(()=>{
   if(location.href!=='about:blank'||document.hidden||devicePixelRatio!==1)throw Error('No-model blank context not foreground/expected');
   const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;document.body?.appendChild(canvas);
   const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
   if(!gl||!(gl instanceof WebGL2RenderingContext))throw Error('No usable sandboxed WebGL2 context on blank health');
   gl.clearColor(.25,.5,.75,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   const p=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);
   const debug=gl.getExtension('WEBGL_debug_renderer_info');
   const gpu={renderer:gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),vendor:gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL??gl.VENDOR),version:gl.getParameter(gl.VERSION),shadingLanguage:gl.getParameter(gl.SHADING_LANGUAGE_VERSION),webGL2:gl instanceof WebGL2RenderingContext};
   const observedGLError=gl.getError();if(gl.isContextLost()||observedGLError!==gl.NO_ERROR||!gpu.renderer||!gpu.version)throw Error('Blank health GPU/context/error');
   const actualPixel=[...p];if(!actualPixel.every((x,i)=>Math.abs(x-[64,128,191,255][i])<=1))throw Error('Blank health actual pixel unexpected');
   return {actualLocation:location.href,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,canvas:[canvas.width,canvas.height],buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],actualPixel,glError:observedGLError,contextLost:gl.isContextLost(),gpu,modelLoaded:false,modelPreview:false};
  }),45000,'Actual no-model about:blank health');
  assert.equal(page.url(),'about:blank');for(const list of [requests,blocked,pageErrors,requestFailures,consoleErrors])same(list,[],'Blank health performed unexpected navigation/network/error');
  assert.equal(observation.glError,0);assert.equal(observation.contextLost,false);assert.equal(observation.gpu.webGL2,true);
  return {status:'NO_MODEL_ABOUT_BLANK_WEBGL2_HEALTH_PASS',...observation,network:{requests,blocked,pageErrors,requestFailures,consoleErrors},noModelFileRead:true,noModelServed:true,noPreview:true};
 }catch(e){e.blankHealth={status:'FAILED',message:String(e.message??e).slice(0,1000),modelLoaded:false,modelPreview:false,network:{requests,blocked,pageErrors,requestFailures,consoleErrors},noModelFileRead:true,noModelServed:true};throw e;}
 finally{if(ctx)await ctx.close();}
}

async function captureEach(browser,asset,c,assetBytes,modules,size){
 const nonce=randomBytes(18).toString('base64'),routeLog={requests:[],blocked:[],pageErrors:[],requestFailures:[],responseFailures:[],console:[]};
 const assets=new Map(modules);
 assets.set('/'+asset.glb,{mime:'model/gltf-binary',bytes:assetBytes});
 assets.set('/',{mime:'text/html; charset=utf-8',bytes:Buffer.from(pageHTML(size,nonce)),html:true});
 let server,ctx,origin;
 try{
  server=createServer((req,res)=>{
   const record=assets.get(req.url);
   if(req.method!=='GET'||req.headers.host!==new URL(origin).host||!record){
    routeLog.blocked.push({where:'loopback-server',reason:'unlisted-method-origin-path'});res.writeHead(404);res.end('Unlisted input');return;
   }
   routeLog.requests.push(req.url);
   const headers={'Content-Type':record.mime,'Content-Length':record.bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
   if(record.html)headers['Content-Security-Policy']="default-src 'none'; script-src 'self' 'nonce-"+nonce+"'; style-src 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'; frame-ancestors 'none'";
   res.writeHead(200,headers);res.end(record.bytes);
  });
  await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
  origin='http://127.0.0.1:'+server.address().port;
  // Direct384 has its own context/page/source download and actual 384 square
  // stage inside an explicitly desktop viewport. It is NOT derived by resize.
  ctx=await browser.newContext({viewport:size===1536?{width:1536,height:1536}:{width:820,height:540},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(route.request().method()==='GET'){
    if(u.origin===origin&&!u.search&&!u.hash&&u.protocol==='http:'&&assets.has(u.pathname))return route.continue();
    // Inline embedded GLB image Blob decode (same browser origin only), or
    // non-network data (the static favicon). No external model/image fetch.
    if(u.protocol==='blob:'&&u.origin===origin)return route.continue();
    if(u.protocol==='data:')return route.continue();
   }
   routeLog.blocked.push({where:'browser',protocol:u.protocol,reason:'unlisted-method-origin-path'});return route.abort();
  });
  const page=await ctx.newPage();
  page.on('pageerror',e=>routeLog.pageErrors.push(String(e.message)));
  page.on('requestfailed',r=>routeLog.requestFailures.push({protocol:new URL(r.url()).protocol,error:r.failure()?.errorText??'unknown'}));
  page.on('response',r=>{if(r.status()>=400)routeLog.responseFailures.push({status:r.status(),protocol:new URL(r.url()).protocol})});
  page.on('console',m=>{if(['error','warning'].includes(m.type()))routeLog.console.push({type:m.type(),text:m.text().slice(0,600)});});
  page.setDefaultTimeout(45000);
  const response=await page.goto(origin,{waitUntil:'load',timeout:45000});assert.equal(response?.status(),200);
  await page.waitForFunction(()=>!!window.stockClass&&!!window.tr,undefined,{timeout:45000});
  const v=await deadline(page.evaluate(evaluateRenderer,{asset,size,expectedBytes:c.newCandidateE.bytes,expectedRows:c.expectedPositionRows,expectedTriangles:c.expectedTriangles,expectedPrimitives:c.expectedPrimitiveCount}),180000,'Real stock renderer');
  // Actual restored browser viewport, separate diagnostic UI image; never raw D.
  const nativeViewportBytes=await page.screenshot({animations:'allow',omitBackground:true,type:'png',timeout:45000});
  assert(routeLog.requests.filter(p=>p==='/'+asset.glb).length===1,'Each fresh context must receive exact E once');
  for(const name of ['blocked','pageErrors','requestFailures','responseFailures'])same(routeLog[name],[],name+' during actual capture');
  same(routeLog.console.filter(m=>m.type==='error'),[],'Console errors during actual capture');
  assert.equal(v.modelRequestCount,1);assert.equal(v.glError,0);assert.equal(v.contextLost,false);assert.equal(v.gpu.webGL2,true);
  return {nativeBytes:pngBytes(v.native.dataURL,size),squareBytes:pngBytes(v.square.dataURL,size),projectionBytes:Buffer.from(v.projectionBase64,'base64'),nativeViewportBytes,
   receipt:{...v,native:{...v.native,dataURL:undefined},square:{...v.square,dataURL:undefined},projectionBase64:undefined,network:routeLog}};
 }catch(e){
  e.captureNetwork={...routeLog};throw e;
 }finally{
  try{if(ctx)await ctx.close();}finally{if(server)await new Promise(ok=>server.close(ok));}
 }
}
export async function main({root=process.cwd(),ids}){
 root=await realpath(root);assert.equal(root,codeRoot,'Helper must run from checked-out candidate root');
 const mapBytes=await fileBytes(root,MAP);assert.equal(digest(mapBytes),MAP_SHA256,'Frozen map is exact');const map=validateMap(JSON.parse(mapBytes));
 const run=checkRef(root,map);same([...ids].sort(),[...IDSET].sort());
 const qa=resolve(root,'qa');await mkdir(qa,{recursive:true});assert.equal(await realpath(qa),qa);
 const out=resolve(qa,'model-image-capture');await mkdir(out,{recursive:false,mode:0o700});assert.equal(await realpath(out),out);
 const report={scope:'CAPTURE_ONLY_THREE_FROZEN_STATIC_SOURCE_IDS__NOT_PUBLICATION_OR_VISUAL_ACCEPTANCE',review_only:true,status:'RUNNING',visual_review:'NOT_REVIEWED',published:false,run,models:[],errors:[],sandbox:{chromiumSandbox:true,channel:'chrome',headless:true,preinstalledOnly:true,noFallback:true},browserInstallGuard:{status:'NOT_STARTED',declaredPath:BROWSER_POLICY.expectedInstalledExecutable,browserStarted:false,hostSecurityChanged:false},browserLaunch:{status:'NOT_STARTED',channel:'chrome',chromiumSandboxRequested:true,expectedInstalledExecutable:BROWSER_POLICY.expectedInstalledExecutable,noFallback:true},preModelHealth:{status:'NOT_STARTED',modelLoaded:false,noModelFileRead:true,noModelServed:true},expectedArtifact:'model-image-capture-'+run.head+'-'+run.runId,inputMap:packet(mapBytes),helper:packet(await fileBytes(root,'site/capture-model-images.mjs'))};
 let browser,tmp;
 try{
  const checks={};
  for(const [p,pin] of Object.entries(map.verifiedNonServedFilePins)){const b=await fileBytes(root,p);verifyBytes(b,pin,p);checks[p]=packet(b);}
  report.fixedSourcePins=checks;
  const manifest=JSON.parse(await fileBytes(root,'assets/manifest.json')),resources=JSON.parse(await fileBytes(root,'site/public/gallery/resources.json'));
  assert(manifest.assets.length===1000&&Object.keys(resources.posters).length===1000,'Actual pinned source membership');
  const assets=[];
  for(const id of ids){
   const c=map.models[id],matches=manifest.assets.filter(a=>a.id===id);assert.equal(matches.length,1,'Stable ID ambiguity');
   const a=matches[0],poster=resources.posters[id];
   same([a.glb,a.sha256.glb,poster.source_glb_sha256],[c.frozenOldE.path,c.frozenOldE.sha256,c.frozenOldE.sha256],'Old source M/R must remain actual, not mutated');
   assert(a.detailPresentation==null,'Fixed source does not carry an active alternate detail presentation; do not inject it');
   assert(isNear(a.wheelSpec.azimuth,c.capturePose.azimuth)&&isNear(a.wheelSpec.elevation,c.capturePose.elevation)&&isNear(poster.wheelSpec.azimuth,c.capturePose.azimuth)&&isNear(poster.wheelSpec.elevation,c.capturePose.elevation));
   // No source M writes, no old P/W/D loaded or supplied to the renderer.
   // Runtime-only actual candidate fields and old camera angles, never old
   // projected bounds/floor points or a claimed new registered wheelSpec.
   const asset={id:a.id,name:a.name,category:a.category,dimensions:c.dimensionsMetresActualE,glb:c.newCandidateE.path,sha256:{glb:c.newCandidateE.sha256},wheelSpec:c.capturePose};
   // No candidate binary read or serving before the blank health.
   assets.push({id,c,asset});
  }
  const modules=new Map(),modulePins={};
  for(const [p,pin] of Object.entries({...map.stockModulePins,...map.threeModulePins})){
   const b=await fileBytes(root,p);verifyBytes(b,pin,p);modulePins[p]=packet(b);modules.set('/'+p,{mime:'text/javascript; charset=utf-8',bytes:b});
  }
  const three=JSON.parse(await fileBytes(root,'node_modules/three/package.json')).version;
  const playwright=JSON.parse(await fileBytes(root,'node_modules/playwright/package.json')).version;
  same([three,playwright],[map.versions.three,map.versions.playwright]);
  report.modules=modulePins;report.versions={node:process.version,three,playwright};
  // Use the official stable Chrome already present on the selected GitHub
  // runner; no explicit executable override or browser install/replacement.
  // Strict sandbox true remains. No AppArmor/kernel/permission changes, no
  // disabled sandbox, no external transport, no insecure fallback.
  // Browser channel compatibility and WebGL are only known after real health.
  tmp=await mkdtemp(join(tmpdir(),'lpv-static-capture-'));
  const home=join(tmp,'home'),xdg=join(tmp,'run');await mkdir(home,{mode:0o700});await mkdir(xdg,{mode:0o700});
  const {chromium}=await import('playwright');
  try{report.browserInstallGuard=await attestInstalledChrome();}catch(e){report.browserInstallGuard=e.installGuardSnapshot??{status:'FAILED',browserStarted:false,hostSecurityChanged:false};throw e;}
  assert.equal(report.browserInstallGuard.status,'ACTUAL_PREINSTALLED_CHROME_PATH_READ_ONLY_GUARD_PASS');
  report.browserLaunch={status:'LAUNCH_REQUESTED',channel:'chrome',headless:true,chromiumSandboxRequested:true,preinstalledOnly:true,expectedInstalledExecutable:report.browserInstallGuard.declaredPath,verifiedResolvedExecutable:report.browserInstallGuard.resolvedPath,noFallback:true};
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true,args:[...GPU_FLAGS],env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:home,XDG_RUNTIME_DIR:xdg,LANG:'C.UTF-8'},timeout:45000});
  report.browserLaunch=await observeChromeLaunch(browser,report.browserInstallGuard);
  report.browser=browser.version();report.sandbox.gpuFlags=[...GPU_FLAGS];
  try{report.preModelHealth=await blankHealth(browser);}catch(e){report.preModelHealth=e.blankHealth??{status:'FAILED',modelLoaded:false,noModelFileRead:true,noModelServed:true};throw e;}
  assert.equal(report.preModelHealth.status,'NO_MODEL_ABOUT_BLANK_WEBGL2_HEALTH_PASS');
  // The ONLY candidate binary reads and capture servers occur below, after
  // actual installed-browser evidence and health. No other candidate or old
  // model is ever opened or served; no previous diagnostic artifact is used.
  for(const {id,c,asset}of assets){
   const b=await fileBytes(root,c.newCandidateE.path);verifyBytes(b,c.newCandidateE,c.newCandidateE.path);
   const structure=readStaticGlb(b,c);
   const large=await captureEach(browser,asset,c,b,modules,1536);
   const direct=await captureEach(browser,asset,c,b,modules,384);
   for(const z of [large,direct]){
    const e=z.receipt.centerCam.entrySize;
    e.forEach((x,i)=>assert(Math.abs(x-c.dimensionsMetresActualE[i])<=Math.max(1e-8,c.dimensionsMetresActualE[i]*1e-6),'Actual loaded size differs signed E'));
    assert.equal(digest(z.projectionBytes),z.receipt.projectionSha256);
   }
   same(large.receipt.gpu,direct.receipt.gpu,'Same actual browser GPU/context version');
   same(report.preModelHealth.gpu,large.receipt.gpu,'Same actual sandboxed blank and model GPU');
   same(large.receipt.lightingAndMaterial,direct.receipt.lightingAndMaterial,'Same actual stock light/material/render settings');
   const cameraDelta=maxNumericDiff(large.receipt.optics,direct.receipt.optics,'Independent true optics');
   const projectionMatrixDelta=maxNumericDiff(large.receipt.centerCam.projection,direct.receipt.centerCam.projection,'Independent actual center projection');
   const floorDelta=maxNumericDiff(large.receipt.wheelSpec,direct.receipt.wheelSpec,'Independent actual wheelSpec');
   assert(cameraDelta<=1e-10&&projectionMatrixDelta<=1e-10&&floorDelta<=1e-10,'Independent true 384 camera differs from actual 1536 centered');
   const ndc=crossProjection(large.projectionBytes,direct.projectionBytes,c.expectedPositionRows);
   const dir=resolve(out,id);await mkdir(dir,{recursive:false,mode:0o700});assert.equal(await realpath(dir),dir);
   const artifacts={
    'native-first-frame-transparent.png':large.nativeBytes,
    'native-viewport.png':large.nativeViewportBytes,
    'same-source-1536.png':large.squareBytes,
    'direct-384-native-frame.png':direct.nativeBytes,
    'direct-384-native-viewport.png':direct.nativeViewportBytes,
    'direct-384.png':direct.squareBytes,
    'projected-vertices-1536.f64le':large.projectionBytes,
    'projected-vertices-direct384.f64le':direct.projectionBytes,
   };
   const pins={};
   for(const [name,b]of Object.entries(artifacts)){const p=resolve(dir,name);await writeExclusive(p,b);pins[name]=packet(b);}
   const cap={scope:'CAPTURED_NOT_REVIEWED__NOT_PUBLICATION__TRUE_REGISTERED_CAMERA_AND_RAW_ONLY',id,published:false,visual_review:'NOT_REVIEWED',run,stockTree:VERSION_BASE,stockActualTree:VERSION_TREE,stockRendererClosure:modulePins,browser:report.browser,three,browserInstallGuard:report.browserInstallGuard,browserLaunch:report.browserLaunch,preModelHealth:report.preModelHealth,
    sourceGLB:{path:c.newCandidateE.path,bytes:c.newCandidateE.bytes,sha256:c.newCandidateE.sha256,gitBlob:c.newCandidateE.gitBlob,structure},
    modelSha:c.newCandidateE.sha256,rawSHA256:pins['same-source-1536.png'].sha256,nativeSHA256:pins['native-first-frame-transparent.png'].sha256,nativeViewportSHA256:pins['native-viewport.png'].sha256,direct384SHA256:pins['direct-384.png'].sha256,directNativeViewportSHA256:pins['direct-384-native-viewport.png'].sha256,
    nativeCam:large.receipt.nativeCam,centerCam:large.receipt.centerCam,restoredCam:large.receipt.restoredCam,wheelSpec:large.receipt.wheelSpec,
    raw1536:large.receipt,direct384:{...direct.receipt,boundCanonicalRawSha256:pins['same-source-1536.png'].sha256},actualCrossResolution:{cameraDelta,projectionMatrixDelta,floorDelta,ndc,sameActualGPU:true,sameActualLightingAndMaterial:true,scope:'True independent actual renderer camera/geometry comparisons only. Alpha/RGB cross-resolution acceptance is separate; no threshold relaxed or pre-approved.'},
    artifactPins:pins,rawPNGRegistration:'actual same E DesktopIdleRenderer native after real first ready, then zero UI shift, restored native; DPR1, unencoded RGBA lossless PNG; independent direct384 new context and actual viewport. W/P/D encoding and visual independent review not done here.'};
   const rcPath=resolve(dir,'capture-receipt.json');await writeExclusive(rcPath,jsonBytes(cap));report.models.push({id,glb:c.newCandidateE.path,source_glb_sha256:c.newCandidateE.sha256,detail:id+'/same-source-1536.png',wheel:null,registeredWheelNotEncoded:true,direct384:id+'/direct-384.png',captureReceipt:id+'/capture-receipt.json',captureReceiptPin:packet(await readFile(rcPath)),artifacts:pins});
  }
  same(report.models.map(x=>x.id).sort(),[...IDSET].sort());
  report.status='CAPTURED_NOT_REVIEWED';return report;
 }catch(e){
  report.status='FAILED';report.errors.push({message:String(e.message??e).slice(0,1200),captureNetwork:e.captureNetwork??null});
  throw e;
 }finally{
  let cleanupError=null;try{try{if(browser)await browser.close();}finally{if(tmp)await rm(tmp,{recursive:true,force:true});}}catch(e){cleanupError=e;report.status='FAILED';report.errors.push({message:'Actual cleanup failed: '+String(e.message??e).slice(0,700)});}finally{await writeExclusive(resolve(out,'report.json'),jsonBytes(report));}
  if(cleanupError)throw cleanupError;
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 await main({ids:parseCaptureArgs(process.argv.slice(2))});
}
