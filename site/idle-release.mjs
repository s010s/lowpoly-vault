import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,realpath} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {parseGlbJson} from './glb-material-gate.mjs';
import {validPresentationSpec} from './gallery/wheel-presentations.js';

/** An Idle revision ships as one GLB, one editable source, and two frame-zero posters. */
export async function verifyIdleRelease(manifest,resources,{root=process.cwd()}={}){
 const selected=manifest.assets.filter(a=>a.idle_animation);
 const ids=manifest.publication?.idle_animations?.asset_ids??[];
 assert.deepEqual(selected.map(a=>a.id).sort(),[...ids].sort(),'Idle release membership differs from the selected assets');
 if(!selected.length)return 0;
 assert.equal(manifest.publication.idle_animations.clip,'Idle');
 root=await realpath(root);
 const pins=new Map(resources.files.map(f=>[f.path,f]));
 async function member(path,pin){
  const actual=await realpath(resolve(root,path));
  assert(actual===resolve(root,path)&&actual.startsWith(root+sep),'Expected a regular release member within the checkout');
  const bytes=await readFile(actual);
  assert.equal(bytes.length,pin.bytes,'Size changed: '+path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256,'Hash changed: '+path);
  return bytes;
 }
 for(const a of selected){
  assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.id)&&/^idle-r\d{3,}$/.test(a.revision));
  const dir='assets/additions/'+a.id+'/'+a.revision+'/',posters=resources.posters[a.id];
  assert.equal(a.glb,dir+'model.glb');assert.equal(a.blend,dir+'source.blend');
  assert.equal(a.idle_animation.clip,'Idle');assert.equal(a.idle_animation.posters_source_glb_sha256,a.sha256.glb);
  assert.equal(posters.source_glb_sha256,a.sha256.glb);assert(validPresentationSpec(posters.wheelSpec));
  const doc=parseGlbJson(await member(a.glb,{sha256:a.sha256.glb,bytes:a.file_sizes.glb}));
  assert.deepEqual(doc.animations.map(x=>x.name),['Idle'],a.id+' clip');
  const clip=doc.animations[0]; assert(clip.channels.length&&clip.samplers.length);
  const keys=clip.samplers.map(s=>doc.accessors[s.input]);
  assert.equal(Math.min(...keys.map(a=>a.min[0])),0);assert.equal(Math.max(...keys.map(a=>a.max[0])),a.idle_animation.duration_seconds);
  assert(a.idle_animation.duration_seconds>0);await member(a.blend,{sha256:a.sha256.blend,bytes:a.file_sizes.blend});
  for(const role of ['detail','wheel']){
   const path=posters[role];assert.equal(path,'gallery/idle-v1/'+a.id+'/'+a.revision+'/'+role+'.webp'); assert.equal(path,a.galleryPosters[role]);
   const pin=pins.get(path);assert(pin,'Missing '+role+' poster hash');const bytes=await member('site/public/'+path,pin);
   assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');
   if(role==='detail'){assert.equal(a.sha256.preview,pin.sha256);await member(a.preview,pin);}
  }
 }
 return selected.length;
}
