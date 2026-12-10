// A cached GLB may be visible in two places. Only meshes and clip data are shared.
// Each mount owns its pose, timeline and skeleton textures.
import {AnimationMixer, Box3, Group, Vector3} from 'three';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';

export function mountSpecimen(entry) {
 const root=entry.skinned?cloneSkeleton(entry.root):entry.root.clone(true);
 if(!entry.idle)return {root,idle:null};
 const mixer=new AnimationMixer(root),action=mixer.clipAction(entry.idle);
 action.play();
 mixer.update(0);
 // The presentation offset must never become an animation target.
 const mount=new Group();mount.add(root);
 return {root:mount,idle:{
  advance(seconds){mixer.update(seconds);},
  rewind(){mixer.setTime(0);},
  dispose(){mixer.stopAllAction();mixer.uncacheRoot(root);}
 }};
}

export function inspectClips(gltf){
 const idle=gltf.animations.find(clip=>clip.name==='Idle'&&clip.duration>0&&clip.tracks.length);
 let skinned=false;gltf.scene.traverse(o=>{if(o.isSkinnedMesh)skinned=true;});
 if(!idle)return {idle:null,skinned,box:new Box3().setFromObject(gltf.scene)};
 // GLTFLoader uses the source UUID as the track target for unnamed nodes.
 // Keep that binding name when a fresh clone receives its own UUID.
 gltf.scene.traverse(o=>{if(!o.name)o.name=o.uuid;});
 // Morph envelopes can include the entire breath. Fit from posed vertices at t=0.
 // Sample on a temporary mixer and leave the cached source at its authored rest pose.
 const mixer=new AnimationMixer(gltf.scene);mixer.clipAction(idle).play();mixer.update(0);
 gltf.scene.updateMatrixWorld(true);
 const box=new Box3().makeEmpty(),point=new Vector3();
 gltf.scene.traverse(o=>{
  if(!o.isMesh)return;
  for(let i=0;i<o.geometry.attributes.position.count;i++)box.expandByPoint(o.getVertexPosition(i,point).applyMatrix4(o.matrixWorld));
 });
 mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
 return {idle,skinned,box};
}

export function disposeSkeletons(root){
 const owned=new Set();
 root.traverse(o=>{if(o.skeleton)owned.add(o.skeleton);});
 for(const skeleton of owned)skeleton.dispose();
}
