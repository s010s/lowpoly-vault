import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import * as THREE from 'three';
import {DesktopIdleRenderer} from '../desktop-idle-renderer.js';
import {adjustedPoster,desktopPosterX} from './poster-offset-fixture.mjs';
import {publishedModels,readDesktopEntry} from './geometry-fixtures.mjs';
const models=await publishedModels();
const approved=JSON.parse(await readFile(new URL('../../public/gallery/approved-resources.json',import.meta.url),'utf8')).posters;
let approvedCameraChecks=0;
const sizes=[[1032,838],[694,706],[700,700],[390,640],[2048,1175]],results=[];
globalThis.matchMedia=()=>({matches:false});
for(const asset of models){
 const entry=await readDesktopEntry(asset),size=entry.size;
 const p=Object.create(DesktopIdleRenderer.prototype);p.stats={};p.draw=()=>{};p.detail={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(38,1,.01,100),contact:new THREE.Object3D(),target:new THREE.Vector3()};p.controls={target:new THREE.Vector3(),update(){}};
 p.attach(p.detail,asset,entry);
 if(Object.hasOwn(approved,asset.id)){
  const pose=p.detailPose(asset);
  const radius=size.clone().multiplyScalar(p.detail.scale).length()/2,legacyDistance=radius/Math.sin(38*Math.PI/360)*1.08;
  const azimuth=pose.azimuth*Math.PI/180,elevation=pose.elevation*Math.PI/180;
  const direction=new THREE.Vector3(Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),Math.cos(azimuth)*Math.cos(elevation));
  assert.deepEqual(p.detail.camera.position.toArray(),p.detail.target.clone().add(direction.multiplyScalar(legacyDistance)).toArray(),asset.id+' approved canonical camera must remain bit-for-bit unchanged');
  assert.equal(p.detail.fitDistance,legacyDistance,asset.id+' approved canonical distance must remain bit-for-bit unchanged');
  approvedCameraChecks++;
 }
 const scale=p.detail.model.scale.clone();p.applyState(p.singleState());let worst=0;
 // Include the interior of the CSS clamp and its wide boundary for the released antenna pose.
 const viewports=adjustedPoster(asset)?[...sizes,[1025,1000],[1050,1000]]:sizes;
 for(const [width,height] of viewports){
  p.resizeCamera(p.detail,width,height);p.detail.camera.updateMatrixWorld(true);p.detail.scene.updateMatrixWorld(true);
  const center=p.detail.target.clone().project(p.detail.camera),expected=2*desktopPosterX(asset,width,height)/width;assert(Math.abs(center.x-expected)<1e-7,asset.id+' has an incorrect horizontal baseline');assert(Math.abs(center.y)<1e-7,asset.id+' has an incorrect vertical baseline');
  const expectedPixels=-desktopPosterX(asset,width,height);assert(Math.abs(-center.x*width/2-expectedPixels)<1e-5);
  p.detail.model.traverse(mesh=>{if(!mesh.isMesh)return;const points=mesh.geometry.attributes.position,point=new THREE.Vector3();for(let i=0;i<points.count;i++){mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).project(p.detail.camera);worst=Math.max(worst,Math.abs(point.x),Math.abs(point.y));assert(Math.abs(point.x)<1&&Math.abs(point.y)<1,asset.id+' clipped at '+width+'x'+height);}});
 }
 if(adjustedPoster(asset)){
  // This revision's right antenna crossed the left edge during Idle at 3.65 s.
  // Check the rendered pose every 1/90 cycle and at the observed excursion.
  const width=694,height=706,clip=entry.idle;
  assert.equal(clip?.name,'Idle',asset.id+' corrected poster must bind its released Idle');
  assert(clip.duration>=3.65);
  p.resizeCamera(p.detail,width,height);p.detail.camera.updateMatrixWorld(true);
  const times=Array.from({length:91},(_,i)=>i*clip.duration/90).concat(3.65).sort((a,b)=>a-b);
  const point=new THREE.Vector3();let previous=0,cycleExtent=0;
  for(const t of times){
   p.detail.idle.advance(t-previous);previous=t;p.detail.model.updateMatrixWorld(true);
   p.detail.model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
     mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).project(p.detail.camera);
     const extent=Math.max(Math.abs(point.x),Math.abs(point.y));
     assert(extent<1,asset.id+' Idle clipped at '+t+'s in '+width+'x'+height);
     cycleExtent=Math.max(cycleExtent,extent);
    }
   });
  }
  p.detail.idle.rewind();worst=Math.max(worst,cycleExtent);
  // Isolate resizeCamera's desktop-panel condition at the same incoming view shift.
  for(const mode of ['phone','inPlace']){
   p.phone={matches:mode==='phone'};p.inPlace=mode==='inPlace';p.resizeCamera(p.detail,width,height);
   const x=p.detail.target.clone().project(p.detail.camera).x;
   assert(Math.abs(x*width/2+.06*Math.min(width,height))<1e-5,mode+' must keep the incoming shift');
  }
  p.phone={matches:false};p.inPlace=false;
 }
 const expectedPose=p.detailPose(asset);
 assert(p.detail.model.scale.equals(scale));assert(p.detail.orientation.quaternion.equals(new THREE.Quaternion()));assert(Math.abs(p.viewState().cameraAzimuth-expectedPose.azimuth)<1e-7);assert(Math.abs(p.viewState().cameraElevation-expectedPose.elevation)<1e-7);
 results.push({id:asset.id,worstNDC:worst,commonScale:scale.x});p.detach(p.detail);
}
await mkdir(new URL('./evidence/',import.meta.url),{recursive:true});
assert.equal(approvedCameraChecks,Object.keys(approved).length);
await writeFile(new URL('./evidence/single-framing-test-report.json',import.meta.url),JSON.stringify({status:'passed',browserVerified:false,scope:'Real geometry with geometry-only texture placeholders; browser parser remains authoritative for texture decoding',models:models.length,approvedCameraChecks,viewports:sizes,leftShift:'Published desktop poster translation, including the source-bound narrow-panel correction',results},null,2));
console.log('PASS: all '+models.length+' actual GLBs fit the left-shifted single baseline at '+sizes.length+' viewport sizes; desktop poster shift, authored scale and camera angles verified.');
