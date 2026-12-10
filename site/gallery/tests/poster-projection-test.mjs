import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import * as THREE from 'three';
import {DesktopIdleRenderer} from '../desktop-idle-renderer.js';
import {desktopPosterX} from './poster-offset-fixture.mjs';
import {ViewTransition,interpolateView} from '../view-transition.js';
import {publishedModels,readDesktopEntry} from './geometry-fixtures.mjs';
const models=await publishedModels();
const resources=JSON.parse(await readFile(new URL('../../public/gallery/resources.json',import.meta.url),'utf8')).posters;
const sizes=[[1032,838],[694,706],[700,700],[390,640],[2048,1175]],results=[];
globalThis.matchMedia=()=>({matches:false});
let totalVertices=0,maxPixelError=0,verifiedIdlePosters=0;
for(const asset of models){
 const entry=await readDesktopEntry(asset);
 const p=Object.create(DesktopIdleRenderer.prototype);p.stats={};p.draw=()=>{};p.detail={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(38,1,.01,100),contact:new THREE.Object3D(),target:new THREE.Vector3()};p.controls={target:new THREE.Vector3(),update(){}};
 p.attach(p.detail,asset,entry);
 // Canonical square reference projection, independent of the live viewport.
 const poster=p.detail.camera.clone();p.resizeCamera({camera:poster},512,512);poster.clearViewOffset();poster.updateMatrixWorld(true);
 if(asset.idle_animation){
  const published=resources[asset.id];
  assert.equal(entry.idle?.name,asset.idle_animation.clip,asset.id+' published clip');
  assert.equal(published.source_glb_sha256,entry.sha256,asset.id+' captured GLB');
  assert.equal(published.detail,asset.galleryPosters.detail,asset.id+' published detail poster');
  // The released square Idle poster stores this marker from its actual capture camera.
  const marker=new THREE.Vector3(0,.003,0).project(poster);
  const [x,y]=published.wheelSpec.floorCenter;
  const delta=512*Math.hypot((1+marker.x)/2-x,(1-marker.y)/2-y);
  assert(delta<1e-7,asset.id+' captured poster ground-center error: '+delta+'px at 512 square');
  verifiedIdlePosters++;
 }
 p.applyState(p.singleState());p.detail.scene.updateMatrixWorld(true);let error=0,vertices=0;
 for(const [width,height] of sizes){
  p.resizeCamera(p.detail,width,height);p.detail.camera.updateMatrixWorld(true);
  const shorter=Math.min(width,height),posterX=desktopPosterX(asset,width,height),world=new THREE.Vector3(),actual=new THREE.Vector3(),canonical=new THREE.Vector3();
  p.detail.model.traverse(mesh=>{if(!mesh.isMesh)return;const points=mesh.geometry.attributes.position;for(let i=0;i<points.count;i++){
   mesh.getVertexPosition(i,world).applyMatrix4(mesh.matrixWorld);actual.copy(world).project(p.detail.camera);canonical.copy(world).project(poster);
   const actualX=(actual.x+1)*width/2,actualY=(1-actual.y)*height/2;
   const expectedX=width/2+canonical.x*shorter/2+posterX,expectedY=height/2-canonical.y*shorter/2;
   const delta=Math.hypot(actualX-expectedX,actualY-expectedY);assert(delta<1e-7,asset.id+' pixel alignment at '+width+'x'+height+': '+delta);error=Math.max(error,delta);vertices++;
  }});
 }
 totalVertices+=vertices;maxPixelError=Math.max(maxPixelError,error);results.push({id:asset.id,vertices,maxPixelError:error});p.detach(p.detail);
}
const baseline={position:[3,2,4],target:[0,1,0],zoom:1,screenShift:.06,modelPosition:[0,0,0],modelQuaternion:[0,0,0,1]};
const compare={...baseline,position:[6,3,8],target:[0,2,0],screenShift:0,modelPosition:[-1,0,0]};
assert.equal(interpolateView(baseline,compare,.5).screenShift,.03);assert.equal(interpolateView(baseline,compare,1).screenShift,0);
let state=structuredClone(baseline),time=0,frame=0;const pending=new Map();
const motion=new ViewTransition({read:()=>structuredClone(state),write:value=>{state=value;},clock:()=>time,request:fn=>{pending.set(++frame,fn);return frame;},cancel:id=>pending.delete(id)});
motion.start(compare);time=350;motion.tick(time);const shift=state.screenShift;motion.interruptInspection();state.zoom=1.7;time=700;motion.tick(time);assert.equal(state.screenShift,shift);assert.equal(state.zoom,1.7);assert.deepEqual(state.modelPosition,compare.modelPosition);
motion.start(baseline);motion.finish();assert.equal(state.screenShift,.06);
const report={status:'passed',browserVerified:false,method:'Actual GLB vertex projection compared to canonical square poster with CSS contain and published desktop poster translation; geometry-only texture placeholders; browser parser remains authoritative for texture decoding; no raster/browser claim.',models:models.length,viewports:sizes,totalVertices,maxPixelError,verifiedIdlePosters,transitionChecks:4,results};
await mkdir(new URL('./evidence/',import.meta.url),{recursive:true});await writeFile(new URL('./evidence/poster-projection-report.json',import.meta.url),JSON.stringify(report,null,2));
console.log(`PASS: ${models.length} actual GLBs × ${sizes.length} viewports, ${totalVertices} projected vertices; maximum poster handoff error ${maxPixelError}px. Projection interpolation, input interruption and reset verified.`);
