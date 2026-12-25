import * as THREE from 'three';
import {measuredFootContactRule} from './model-support.js';
const p=new THREE.Vector3(),axisX=new THREE.Vector3(),axisZ=new THREE.Vector3(),center=new THREE.Vector3();
const q=new THREE.Quaternion(),flat=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2),up=new THREE.Vector3(0,1,0);
function group(x,z){return (x<0?'x-':'x+')+(z<0?'z-':'z+');}
// Only apply the measured local contact as long as the true support is near
// the stage plane; an inspected, lifted foot naturally loses contact.
export function footContactOpacity(gap,ratio=1){
 if(!Number.isFinite(gap)||!Number.isFinite(ratio)||ratio<=0)return 0;
 return .95*(1-THREE.MathUtils.smoothstep(gap/ratio,.012,.028));
}
export function disposeFootContacts(view){
 if(!view?.footContacts)return;
 for(const foot of view.footContacts){view.scene.remove(foot.patch);foot.patch.geometry.dispose();foot.patch.material.dispose();}
 view.footContacts=null;
}
export function attachFootContacts(view){
 const rule=measuredFootContactRule(view.asset,view.entry);if(!rule||!view.model||!view.contact?.material?.map)return;
 // Exact-version reviewed four-foot region, not a generic minimum-bound rule.
 // Recover the actual low sole vertices from the mounted current mesh.
 const groups=new Map(Object.entries(rule.groups).map(([name,expected])=>[name,{expected,min:Infinity,points:[]}]));
 view.model.updateMatrixWorld(true);
 view.model.traverse(o=>{if(!o.isMesh||!o.visible)return;const positions=o.geometry.attributes.position;for(let i=0;i<positions.count;i++){p.fromBufferAttribute(positions,i);if(p.y>.35)continue;const g=groups.get(group(p.x,p.z));if(!g)continue;g.min=Math.min(g.min,p.y);g.points.push({mesh:o,index:i});}});
 const verified=[];
 for(const g of groups.values()){
  if(!Number.isFinite(g.min)||Math.abs(g.min-g.expected.minY)>1e-7)return;
  const distinct=new Map();let low=Infinity;
  for(const a of g.points){a.mesh.getVertexPosition(a.index,p).applyMatrix4(a.mesh.matrixWorld);low=Math.min(low,p.y);}
  for(const a of g.points){a.mesh.getVertexPosition(a.index,p).applyMatrix4(a.mesh.matrixWorld);if(p.y<low+.020*view.scale){const key=p.toArray().map(v=>Math.round(v*1e7)).join(',');if(!distinct.has(key))distinct.set(key,a);}}
  if(distinct.size!==g.expected.count)return;
  verified.push([...distinct.values()]);
 }
 view.footContacts=verified.map(points=>{
  // Same texture and thumbnail edge feather as the existing broad contact.
  const material=view.contact.material.clone();material.opacity=.95;material.depthWrite=false;material.onBeforeCompile=view.contact.material.onBeforeCompile;
  const patch=new THREE.Mesh(new THREE.PlaneGeometry(1,1),material);patch.name='reviewed-sole-contact';patch.quaternion.copy(flat);patch.visible=false;view.scene.add(patch);
  return {points,world:points.map(()=>new THREE.Vector3()),patch};
 });
 updateFootContacts(view);
}
export function updateFootContacts(view){
 if(!view?.footContacts?.length||!view.model)return;
 view.model.updateMatrixWorld(true);
 const ratio=view.model.getWorldScale(p).x/view.scale;
 for(const foot of view.footContacts){
  let minY=Infinity;center.set(0,0,0);
  for(let i=0;i<foot.points.length;i++){const a=foot.points[i],w=foot.world[i];a.mesh.getVertexPosition(a.index,w).applyMatrix4(a.mesh.matrixWorld);center.add(w);minY=Math.min(minY,w.y);}
  center.multiplyScalar(1/foot.world.length);
  const opacity=footContactOpacity(minY-view.floor.position.y,ratio);foot.patch.visible=opacity>0&&view.contact.visible;foot.patch.material.opacity=opacity;if(!foot.patch.visible)continue;
  // Footprint follows the actual posed vertices and local horizontal axes, not
  // the display camera. World-up orbit creates no size breathing. Ground plane
  // stays horizontal even if inspection tilt lifts one or more soles.
  const m=foot.points[0].mesh.matrixWorld.elements;axisX.set(m[0],0,m[2]);if(axisX.lengthSq()<1e-10)axisX.set(1,0,0);else axisX.normalize();axisZ.set(-axisX.z,0,axisX.x);
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
  for(const w of foot.world){p.copy(w).sub(center);const x=p.dot(axisX),z=p.dot(axisZ);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);}
  foot.patch.position.set(center.x,view.contact.position.y+.0005,center.z);
  foot.patch.scale.set(maxX-minX+.075*ratio,maxZ-minZ+.075*ratio,1);
  foot.patch.quaternion.copy(q.setFromAxisAngle(up,Math.atan2(-axisX.z,axisX.x))).multiply(flat);
 }
}
