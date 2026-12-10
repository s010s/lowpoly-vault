import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {verifyIdleRelease} from './idle-release.mjs';

test('the selected clip, editable download and both first-frame posters must travel together',async()=>{
 const root=await mkdtemp(join(tmpdir(),'idle-release-'));
 try{
  const put=async(path,buf)=>{const file=join(root,path);await mkdir(dirname(file),{recursive:true});await writeFile(file,buf);return {path,bytes:buf.length,sha256:createHash('sha256').update(buf).digest('hex')};};
  const id='fish',revision='idle-r001',dir='assets/additions/fish/idle-r001/',gallery='gallery/idle-v1/fish/idle-r001/';
  function model(name){
   const json=JSON.stringify({asset:{version:'2.0'},accessors:[{min:[0],max:[4]}],animations:[{name,samplers:[{input:0}],channels:[{}]}]});
   const buf=Buffer.alloc(20+Math.ceil(json.length/4)*4,0x20);
   buf.write('glTF');buf.writeUInt32LE(2,4);buf.writeUInt32LE(buf.length,8);buf.writeUInt32LE(buf.length-20,12);buf.write('JSON',16);buf.write(json,20);return buf;
  }
  const glb=await put(dir+'model.glb',model('Idle')),blend=await put(dir+'source.blend',Buffer.from('editable source fixture'));
  const raster=Buffer.from('RIFF\0\0\0\0WEBP'),detail=await put('site/public/'+gallery+'detail.webp',raster),wheel=await put('site/public/'+gallery+'wheel.webp',raster);
  await put(dir+'preview.webp',raster);const pins=[detail,wheel].map(p=>({...p,path:p.path.slice('site/public/'.length)}));
  const posters={wheel:pins[1].path,detail:pins[0].path},wheelSpec={azimuth:42,elevation:23.3,zoom:1,aspect:1,offset:[0,0],floorCenter:[.5,.5],floorPoints:[[0,0],[1,0],[.5,1]],projectedBounds:{left:-1,right:1,top:1,bottom:-1}};
  const asset={id,revision,glb:glb.path,blend:blend.path,preview:dir+'preview.webp',sha256:{glb:glb.sha256,blend:blend.sha256,preview:detail.sha256},file_sizes:{glb:glb.bytes,blend:blend.bytes},galleryPosters:posters,idle_animation:{clip:'Idle',posters_source_glb_sha256:glb.sha256,duration_seconds:4}};
  const manifest={publication:{idle_animations:{clip:'Idle',asset_ids:[id]}},assets:[asset]},resources={files:pins,posters:{fish:{...posters,source_glb_sha256:glb.sha256,wheelSpec}}};
  const verify=()=>verifyIdleRelease(manifest,resources,{root});
  assert.equal(await verify(),1);
  await put(blend.path,Buffer.alloc(blend.bytes));await assert.rejects(verify,/Hash changed/);await put(blend.path,Buffer.from('editable source fixture'));
  await put(detail.path,Buffer.alloc(raster.length));await assert.rejects(verify,/Hash changed/);await put(detail.path,raster);
  const wrong=await put(glb.path,model('Walk'));asset.sha256.glb=asset.idle_animation.posters_source_glb_sha256=resources.posters.fish.source_glb_sha256=wrong.sha256;
  await assert.rejects(verify,/fish clip/);
  manifest.publication.idle_animations.asset_ids=[];await assert.rejects(verify,/membership/);
 }finally{await rm(root,{recursive:true,force:true});}
});
