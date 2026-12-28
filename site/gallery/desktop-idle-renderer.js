// Live desktop presentation. The original renderers also define immutable
// historical poster recipes. Keep those entry points usable for reproduction.
import * as THREE from 'three';
import {tagDetailFailure} from './detail-failure-diagnostic.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {meshoptDecoder} from '../meshopt-decoder.js';
import {assetURL} from './urls.js';
import {renderIdentity,verifyRenderBytes,identityFailure} from '../glb-render-identity.mjs';
import {DetailRenderer} from './detail-renderer.js';
import {previewTurnAngle} from './hover-turntable.js';
import {mountSpecimen,inspectClips,disposeSkeletons} from './idle-playback.js';
import {resolveRightPilotAgx,drawWithPilotAgx,removeHiddenPairedReference} from './production-agx-detail-profile.mjs';

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
// Preserve the full antenna excursion in narrow desktop detail panels. The same
// bounded screen translation is applied to the two poster layers in gallery/style.css.
export function narrowIdleShift(view,width,height){
 const shift=view.screenShift;
 if(typeof shift!=='number'||view.asset?.sha256?.glb!=='e116dc5c500d722bcdec9f9604cbb4fb85ecf92a113b044824b107d33e26bc72'||width<=0||height<=0)return shift;
 const edge=Math.max(0,Math.min(.0125,(.2625*height-.25*width)/Math.min(width,height)));
 return shift*(1-edge/.06);
}
// Presentation only: keep archived poster recipes and non-interactive callers
// unchanged. World-up yaw preserves support heights, the inspection camera,
// authored transforms and the independent GLB animation mixer.
const turnAxis=new THREE.Vector3(0,1,0),turnStep=new THREE.Quaternion();
const turnSpeed=Math.PI/36,turnDelay=900,turnRamp=650,quietMs=1600;
export class DesktopIdleRenderer extends DetailRenderer {
 constructor(host,onChange,options={}){
  super(host,onChange,options);
  this.playIdle=options.playIdle===true;
  this.productionAgxHandoff=null;this.productionAgxLastDraw=null;this.productionAgxPaintCount=0;this.productionAgxLastDetailMode=4;
  this.phone=matchMedia('(max-width:760px)');
  this.lastPlaybackTick=null;
  this.autoTurn=options.autoTurn===true;this.turnPointers=new Set();this.turnAfter=0;
  this.turnDown=e=>{this.turnPointers.add(e.pointerId);this.pauseTurn();};
  this.turnUp=e=>{if(this.turnPointers.delete(e.pointerId))this.pauseTurn();};
  this.turnKey=e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','r','R','+','-','='].includes(e.key))this.pauseTurn();};
  host.addEventListener('pointerdown',this.turnDown,{passive:true});
  for(const key of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(key,this.turnUp,true);
  host.addEventListener('keydown',this.turnKey,true);
  this.playbackInputsChanged=()=>{
   this.turnPointers.clear();this.turnAfter=performance.now()+turnDelay;
   if(reduced()||this.phone.matches)this.detail.idle?.rewind();
   this.syncPlayback();this.draw();
  };
  this.phone.addEventListener('change',this.playbackInputsChanged);
  this.motion.addEventListener('change',this.playbackInputsChanged);
  document.addEventListener('visibilitychange',this.playbackInputsChanged);
 }
 async loadResource(asset,signal,priority,identity=renderIdentity(asset,assetURL)){
  const {sourceURL,semanticSha,key}=identity;
  if(this.cache.has(key)){
   const e=this.cache.get(key);this.cache.delete(key);this.cache.set(key,e);return e;
  }
  if(!globalThis.crypto?.subtle)throw identityFailure('MODEL_INTEGRITY_UNAVAILABLE','This browser cannot verify the model version');
  this.stats.requests++;
  let failurePhase='fetch-rejected';
  try{
  const response=await fetch(sourceURL,{signal,priority});if(!response.ok)throw tagDetailFailure(new Error('GLB '+response.status),'http-non-ok');
  failurePhase='response-body-rejected';const bytes=await response.arrayBuffer();
  failurePhase='resource-rejected';const transportSha=await verifyRenderBytes(bytes,identity,signal);
  failurePhase='gltf-parse-rejected';const gltf=await new GLTFLoader().setMeshoptDecoder(meshoptDecoder).parseAsync(bytes,new URL('.',sourceURL).href);
  failurePhase='resource-preparation-threw';
  if(signal?.aborted){this.disposeRoot(gltf.scene);throw new DOMException('Cancelled','AbortError');}
  const {box,idle,skinned}=inspectClips(gltf),size=box.getSize(new THREE.Vector3());
  const buffers=new Set(),textures=new Set();for(const track of idle?.tracks||[]){buffers.add(track.times.buffer);buffers.add(track.values.buffer);}gltf.scene.traverse(o=>{if(o.geometry){for(const a of [...Object.values(o.geometry.attributes),...Object.values(o.geometry.morphAttributes).flat(),o.geometry.index])if(a?.array?.buffer)buffers.add(a.array.buffer);}for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)for(const v of Object.values(m))if(v?.isTexture)textures.add(v);});const estimatedBytes=[...buffers].reduce((n,b)=>n+b.byteLength,0)+[...textures].reduce((n,t)=>n+Math.ceil((t.image?.width||0)*(t.image?.height||0)*4*4/3),0);
  const entry={root:gltf.scene,idle,skinned,box,size,sha256:semanticSha,webSha256:transportSha,identityKey:key,assetId:asset.id,sourceURL,bytes:bytes.byteLength,estimatedBytes};const existing=this.cache.get(key);if(existing){this.retiredEntries.add(entry);this.releaseRetiredEntries();return existing;}this.cache.set(key,entry);this.stats.cacheEntries=this.cache.size;this.trim(key);return entry;
  }catch(error){throw tagDetailFailure(error,failurePhase);}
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
 async select(asset,options){
  this.turnPointers?.clear();this.productionAgxHandoff=null;
  const painted=await super.select(asset,options);
  if(painted){this.turnAfter=performance.now()+turnDelay;this.lastPlaybackTick=null;}
  this.syncPlayback();return painted;
 }
 pauseTurn(){this.turnAfter=performance.now()+quietMs;this.syncPlayback();}
 setAutoTurn(value){this.autoTurn=Boolean(value);this.turnAfter=performance.now()+turnDelay;this.syncPlayback();}
 zoom(factor){this.pauseTurn();return super.zoom(factor);}
 rotate(azimuth,elevation){this.pauseTurn();return super.rotate(azimuth,elevation);}
 reset(){this.pauseTurn();return super.reset();}
 suspend(){this.productionAgxHandoff=null;super.suspend();this.syncPlayback();}
 stopHover(){super.stopHover();this.syncPlayback();}
 draw(hoverOnly=false,animationFrame=false){
  super.draw(hoverOnly,animationFrame);if(!this.phone)return;
  if(this.stats.cameraTransition||this.referenceAnimation){
   // Both transitions clear their flags *after* their last draw. Recheck in
   // that same turn, without spinning a parallel RAF while a static asset waits.
   if(!this.transitionSync){this.transitionSync=true;queueMicrotask(()=>{this.transitionSync=false;this.syncPlayback();});}
  }else this.syncPlayback();
 }
 compare(...args){
  const result=super.compare(...args);this.syncPlayback();
  // A failed reference download may restore the single view without a draw.
  const token=this.referenceToken;
  if(result&&this.referenceReady)this.referenceReady.then(()=>{if(token===this.referenceToken)this.syncPlayback();});
  return result;
 }
 animateHover(){
  if(!this.hover?.model||reduced())return;
  this.hover.turnStarted=performance.now();this.syncPlayback();
 }
 playbackState(){
  const active=!document.hidden&&!this.lost&&this.visible!==false&&!reduced();
  const ready=active&&this.playIdle&&!this.inPlace&&!this.phone?.matches&&this.stats.detailStatus==='ready';
  const idle=!!(active&&this.playIdle&&!this.phone?.matches&&this.detail.idle&&this.stats.detailStatus==='ready');
  const eligible=!!(ready&&this.autoTurn&&this.detail.orientation&&!this.turnPointers?.size&&!this.comparison&&!this.referenceAnimation&&!this.stats.cameraTransition);
  const remaining=eligible?Math.max(0,(this.turnAfter||0)-performance.now()):0,turn=eligible&&!remaining;
  const detail=idle||turn;
  const hover=!!(active&&this.hover?.host?.isConnected&&this.hover.turnStarted!=null);
  return {detail,idle,turn,hover,remaining};
 }
 syncPlayback(){
  if(this.playbackDisposed)return;
  const {detail,hover,remaining}=this.playbackState(),wake=remaining?this.turnAfter:0;
  if(wake!==(this.turnWakeAt||0)){
   clearTimeout(this.turnTimer);this.turnWakeAt=wake;
   if(wake)this.turnTimer=setTimeout(()=>{this.turnWakeAt=0;this.syncPlayback();},Math.ceil(remaining));
  }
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
   if(state.idle)this.detail.idle.advance(dt);
   if(state.turn&&now>this.turnAfter){
    const elapsed=(now-this.turnAfter)/1000,step=Math.min(dt,.20,elapsed);
    // Integrate the rate ramp with elapsed time, not assumed frames/second.
    // Keep the normal five degrees/second at >=5 FPS. On a slower foreground
    // device, bound each *presented* yaw step to one degree continuously:
    // there must not be a 3.7-degree step just before a 750ms threshold.
    // The independent authored Idle above consumes the full real elapsed dt.
    const ramp=turnRamp/1000,integral=t=>t<ramp?t*t/(2*ramp):t-ramp/2;
    const angle=turnSpeed*(integral(elapsed)-integral(elapsed-step));
    if(angle>0)this.detail.orientation.quaternion.premultiply(turnStep.setFromAxisAngle(turnAxis,angle)).normalize();
   }
   if(state.hover){
    const h=this.hover,angle=previewTurnAngle((now-h.turnStarted)/1000);
    if(this.playIdle&&!this.phone.matches)h.idle?.advance(Math.min(dt,Math.max(0,(now-h.turnStarted)/1000)));
    h.model.rotation.y=angle;h.effect?.rotate(angle);this.stats.hoverAngle=angle;
   }
   this.draw(!state.detail,true);this.syncPlayback();
  });
 }
 onReferenceFullyHidden(companion,token,{redraw=false}={}){return removeHiddenPairedReference(this,companion,token,{redraw});}
 setProductionAgxHandoff(request){
  if(request&&!resolveRightPilotAgx(this,this.detail,request))return false;
  this.productionAgxHandoff=request;return true;
 }
 renderScenePasses(view){
  const profile=resolveRightPilotAgx(this,view,this.productionAgxHandoff);
  if(view===this.detail){this.productionAgxLastDraw=null;this.productionAgxLastDetailMode=profile?6:4;}
  return drawWithPilotAgx(this.renderer,profile,()=>super.renderScenePasses(view),receipt=>{
   this.productionAgxPaintCount++;this.productionAgxLastDraw={...receipt,paintCount:this.productionAgxPaintCount,token:this.token};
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
  this.playbackDisposed=true;clearTimeout(this.turnTimer);if(this.playbackFrame)cancelAnimationFrame(this.playbackFrame);this.playbackFrame=0;
  this.host.removeEventListener('pointerdown',this.turnDown);
  for(const key of ['pointerup','pointercancel','lostpointercapture'])window.removeEventListener(key,this.turnUp,true);
  this.host.removeEventListener('keydown',this.turnKey,true);
  this.phone.removeEventListener('change',this.playbackInputsChanged);
  this.motion.removeEventListener('change',this.playbackInputsChanged);
  document.removeEventListener('visibilitychange',this.playbackInputsChanged);
  super.dispose();
 }
}
