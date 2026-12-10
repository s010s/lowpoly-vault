// Live desktop presentation. The original renderers also define immutable
// historical poster recipes. Keep those entry points usable for reproduction.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {assetURL} from './urls.js';
import {DetailRenderer} from './detail-renderer.js';
import {previewTurnAngle} from './hover-turntable.js';
import {mountSpecimen,inspectClips,disposeSkeletons} from './idle-playback.js';

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
// Preserve the full antenna excursion in narrow desktop detail panels. The same
// bounded screen translation is applied to the two poster layers in gallery/style.css.
export function narrowIdleShift(view,width,height){
 const shift=view.screenShift;
 if(typeof shift!=='number'||view.asset?.sha256?.glb!=='e116dc5c500d722bcdec9f9604cbb4fb85ecf92a113b044824b107d33e26bc72'||width<=0||height<=0)return shift;
 const edge=Math.max(0,Math.min(.0125,(.2625*height-.25*width)/Math.min(width,height)));
 return shift*(1-edge/.06);
}
export class DesktopIdleRenderer extends DetailRenderer {
 constructor(host,onChange,options={}){
  super(host,onChange,options);
  this.playIdle=options.playIdle===true;
  this.phone=matchMedia('(max-width:760px)');
  this.lastPlaybackTick=null;
  this.playbackInputsChanged=()=>{
   if(reduced()||this.phone.matches)this.detail.idle?.rewind();
   this.syncPlayback();this.draw();
  };
  this.phone.addEventListener('change',this.playbackInputsChanged);
  this.motion.addEventListener('change',this.playbackInputsChanged);
  document.addEventListener('visibilitychange',this.playbackInputsChanged);
 }
 async loadResource(asset,signal,priority){
  const expected=asset.sha256?.glb,sourceURL=new URL(assetURL(asset.glb)).href;
  const failure=(code,message)=>Object.assign(new Error(message),{code});
  if(!/^[a-f0-9]{64}$/.test(expected||''))throw failure('MODEL_IDENTITY_MISSING','This model has no valid expected version digest');
  if(this.cache.has(asset.id)){
   const e=this.cache.get(asset.id);this.cache.delete(asset.id);
   if(e.sha256===expected&&e.sourceURL===sourceURL){this.cache.set(asset.id,e);return e;}
   this.retiredEntries.add(e);this.releaseRetiredEntries();
  }
  if(!globalThis.crypto?.subtle)throw failure('MODEL_INTEGRITY_UNAVAILABLE','This browser cannot verify the model version');
  this.stats.requests++;
  const response=await fetch(sourceURL,{signal,priority});if(!response.ok)throw new Error('GLB '+response.status);
  const bytes=await response.arrayBuffer();if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
  let sha256;
  try{sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');}
  catch{throw failure('MODEL_INTEGRITY_UNAVAILABLE','The model version could not be verified');}
  if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
  // Reject before GLTF parsing, caching, model attachment, or first-frame ready.
  if(sha256!==expected)throw failure('MODEL_VERSION_MISMATCH','Received model bytes do not match the selected version');
  const gltf=await new GLTFLoader().parseAsync(bytes,new URL('.',new URL(assetURL(asset.glb))).href);
  if(signal?.aborted){this.disposeRoot(gltf.scene);throw new DOMException('Cancelled','AbortError');}
  const {box,idle,skinned}=inspectClips(gltf),size=box.getSize(new THREE.Vector3());
  const buffers=new Set(),textures=new Set();for(const track of idle?.tracks||[]){buffers.add(track.times.buffer);buffers.add(track.values.buffer);}gltf.scene.traverse(o=>{if(o.geometry){for(const a of [...Object.values(o.geometry.attributes),...Object.values(o.geometry.morphAttributes).flat(),o.geometry.index])if(a?.array?.buffer)buffers.add(a.array.buffer);}for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)for(const v of Object.values(m))if(v?.isTexture)textures.add(v);});const estimatedBytes=[...buffers].reduce((n,b)=>n+b.byteLength,0)+[...textures].reduce((n,t)=>n+Math.ceil((t.image?.width||0)*(t.image?.height||0)*4*4/3),0);
  const entry={root:gltf.scene,idle,skinned,box,size,sha256,sourceURL,bytes:bytes.byteLength,estimatedBytes};this.cache.set(asset.id,entry);this.stats.cacheEntries=this.cache.size;this.trim(asset.id);return entry;
 }

 attach(view,asset,entry){
  if(!entry.idle&&!entry.skinned)return super.attach(view,asset,entry);
  const {root,idle}=mountSpecimen(entry);
  // Let the inherited framing path acquire the new, fully independent instance.
  // Establish real cache ownership immediately after it finishes mounting.
  try{super.attach(view,asset,{...entry,root:{clone:()=>root}});}
  catch(error){idle?.dispose();if(entry.skinned)disposeSkeletons(root);throw error;}
  view.entry=entry;view.idle=idle;
  return view;
 }
 detach(view){
  view?.idle?.dispose();
  if(view?.entry?.skinned&&view.model)disposeSkeletons(view.model);
  if(view)view.idle=null;
  super.detach(view);
 }
 disposeRoot(root){disposeSkeletons(root);super.disposeRoot(root);}
 async select(asset,options){const painted=await super.select(asset,options);this.syncPlayback();return painted;}
 suspend(){super.suspend();this.syncPlayback();}
 stopHover(){super.stopHover();this.syncPlayback();}
 draw(hoverOnly=false){super.draw(hoverOnly);if(this.phone)this.syncPlayback();}
 animateHover(){
  if(!this.hover?.model||reduced())return;
  this.hover.turnStarted=performance.now();this.syncPlayback();
 }
 playbackState(){
  const active=!document.hidden&&!this.lost&&this.visible!==false&&!reduced();
  const detail=!!(active&&this.playIdle&&!this.phone?.matches&&this.detail.idle&&this.stats.detailStatus==='ready');
  const hover=!!(active&&this.hover?.host?.isConnected&&this.hover.turnStarted!=null);
  return {detail,hover};
 }
 syncPlayback(){
  const {detail,hover}=this.playbackState();
  if(!detail&&!hover){
   if(this.playbackFrame)cancelAnimationFrame(this.playbackFrame);
   this.playbackFrame=0;this.lastPlaybackTick=null;return;
  }
  if(this.playbackFrame)return;
  this.playbackFrame=requestAnimationFrame(now=>{
   this.playbackFrame=0;const state=this.playbackState();
   if(!state.detail&&!state.hover){this.lastPlaybackTick=null;return;}
   const dt=this.lastPlaybackTick==null?0:Math.max(0,(now-this.lastPlaybackTick)/1000);
   this.lastPlaybackTick=now;
   if(state.detail)this.detail.idle.advance(dt);
   if(state.hover){
    const h=this.hover,angle=previewTurnAngle((now-h.turnStarted)/1000);
    if(this.playIdle&&!this.phone.matches)h.idle?.advance(Math.min(dt,Math.max(0,(now-h.turnStarted)/1000)));
    h.model.rotation.y=angle;h.effect?.rotate(angle);this.stats.hoverAngle=angle;
   }
   this.draw(!state.detail);this.syncPlayback();
  });
 }
 resizeCamera(view,width,height){
  if(view!==this.detail||this.inPlace||this.phone?.matches)return super.resizeCamera(view,width,height);
  const shift=view.screenShift;
  try{view.screenShift=narrowIdleShift(view,width,height);return super.resizeCamera(view,width,height);}
  finally{view.screenShift=shift;}
 }
 fitProjectedGeometry(view,target,shift=0,shiftY=0){
  // The complete catalog includes very thin surfaces beyond the reviewed sample.
  // Only enlarge a frame when real vertices overflow the limiting square view.
  // The original canonical/wheel poses and all already-fitting frames are intact.
  const camera=view.camera,probe=camera.clone(),point=new THREE.Vector3();let changed=false;
  if(!view.model)return false;view.model.updateMatrixWorld(true);
  probe.aspect=1;probe.fov=38;probe.setViewOffset(1,1,shift,shiftY,1,1);probe.updateProjectionMatrix();
  for(let attempt=0;attempt<12;attempt++){
   probe.position.copy(camera.position);probe.quaternion.copy(camera.quaternion);probe.updateMatrixWorld(true);let extent=0;
   view.model.traverse(object=>{if(!object.isMesh)return;const position=object.geometry.attributes.position;for(let i=0;i<position.count;i++){object.getVertexPosition(i,point).applyMatrix4(object.matrixWorld).project(probe);extent=Math.max(extent,Math.abs(point.x),Math.abs(point.y));}});
   if(extent<=1)return changed;
   changed=true;const offset=camera.position.clone().sub(target);camera.position.copy(target).add(offset.multiplyScalar(extent+0.002));camera.lookAt(target);
  }
  return changed;
 }
 fitDetailMargin(view,policy){
  const camera=view.camera,probe=camera.clone(),point=new THREE.Vector3(),limit=1-2*policy.minimum_margin;let changed=false;
  view.model.updateMatrixWorld(true);probe.aspect=1;probe.fov=38; // Exact unchanged canonical preset, not a previous portrait viewport's widened FOV.
  probe.setViewOffset(1,1,policy.screen_shift,0,1,1);probe.updateProjectionMatrix();
  for(let attempt=0;attempt<16;attempt++){
   probe.position.copy(camera.position);probe.quaternion.copy(camera.quaternion);probe.updateMatrixWorld(true);let extent=0;
   view.model.traverse(object=>{if(!object.isMesh)return;const positions=object.geometry.attributes.position;
    for(let i=0;i<positions.count;i++){object.getVertexPosition(i,point).applyMatrix4(object.matrixWorld).project(probe);extent=Math.max(extent,Math.abs(point.x),Math.abs(point.y));}
   });
   if(extent<=limit)return changed;
   changed=true;
   const offset=camera.position.clone().sub(view.target);camera.position.copy(view.target).add(offset.multiplyScalar(extent/limit+0.002));camera.lookAt(view.target);
  }
  throw new Error('Right detail could not satisfy its reviewed safe margin');
 }
 dispose(){
  this.phone.removeEventListener('change',this.playbackInputsChanged);
  this.motion.removeEventListener('change',this.playbackInputsChanged);
  document.removeEventListener('visibilitychange',this.playbackInputsChanged);
  super.dispose();
 }
}
