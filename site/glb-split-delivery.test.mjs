import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fixture,pack} from './glb-web-pair-fixture.mjs';
import {checkGlbSizes} from './glb-size-gate.mjs';
import {checkReleaseGlbSizes} from './glb-release-size-gate.mjs';
import {checkGlbMaterialAsset,checkReleaseGlbMaterials,checkGitChangedGlbs} from './glb-material-gate.mjs';
import {assembleModelZip} from './client-zip.js';
import {SPARSE_MORPH_V1_PROFILE,SPARSE_MORPH_V1_PINS} from './glb-roles.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
async function create(transform){
 const root=await mkdtemp(join(tmpdir(),'lpv-split-fixture-'));
 const f=fixture(),big=Buffer.alloc(5_000_004);f.raw.bin.copy(big);f.raw.bin=big;f.raw.json.buffers[0].byteLength=big.length;f.web.json.buffers[1].byteLength=big.length;
 transform?.(f);
 const raw=pack(f.raw),web=pack(f.web),blend=Buffer.from('synthetic blend'),credits=Buffer.from('synthetic credits');
 const dir='assets/additions/synthetic/idle-r001/';
 const a={id:'synthetic',revision:'idle-r001',glb:dir+'model.glb',blend:dir+'source.blend',glb_bytes:raw.length,blend_bytes:blend.length,file_sizes:{glb:raw.length,blend:blend.length},sha256:{glb:sha(raw),blend:sha(blend),credits:sha(credits),web_glb:sha(web)},web_glb:dir+'web.glb',web_glb_bytes:web.length,web_glb_source_sha256:sha(raw),credits_bytes:credits.length,downloads:{glb:dir+'model.glb',blend:dir+'source.blend',credits:'assets/downloads/synthetic-CREDITS.txt'}};
 for(const [p,b] of [[a.glb,raw],[a.web_glb,web],[a.blend,blend],[a.downloads.credits,credits]]){await mkdir(join(root,dirname(p)),{recursive:true});await writeFile(join(root,p),b);}
 await mkdir(join(root,'assets'),{recursive:true});await writeFile(join(root,'assets/manifest.json'),JSON.stringify({assets:[a]}));
 return {root,a,raw,web,blend,credits,clean:()=>rm(root,{recursive:true,force:true})};
}
test('actual split proves lossless web cap and raw roles; no metadata-only exemption',async()=>{
 const f=await create();
 try{
  const r=await checkGlbSizes({assets:[f.a]},{root:f.root});
  assert.equal(r.models[0].path,f.a.web_glb);assert.equal(r.models[0].raw_path,f.a.glb);assert(r.models[0].pair_verified);
  assert.equal((await checkGlbMaterialAsset(f.a,{root:f.root})).ok,true);
  await assert.rejects(()=>checkGlbSizes({assets:[{...f.a,web_glb_source_sha256:'a'.repeat(64)}]},{root:f.root}));
  const bad=Buffer.from(f.web),jlen=bad.readUInt32LE(12),j=JSON.parse(bad.subarray(20,20+jlen).toString());bad[28+jlen+j.bufferViews[4].byteOffset+12]^=1;await writeFile(join(f.root,f.a.web_glb),bad);
  await assert.rejects(()=>checkGlbSizes({assets:[f.a]},{root:f.root}),/role hash/);
  const wrong={...f.a,sha256:{...f.a.sha256,web_glb:sha(bad)}};
  assert.equal((await checkGlbMaterialAsset(wrong,{root:f.root})).ok,false);
 }finally{await f.clean();}
});
test('split raw ZIP only: exact raw, editable B, published K, or fail',async()=>{
 const f=await create();
 try{
  const requests=[], files=new Map([[f.a.glb,f.raw],[f.a.blend,f.blend],[f.a.downloads.credits,f.credits]]);
  const fetchImpl=async path=>{requests.push(path);const b=files.get(path);return {ok:!!b,status:b?200:404,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};};
  const result=await assembleModelZip(f.a,{fetchImpl});assert.equal(result.filename,'synthetic.zip');
  assert.deepEqual(new Set(requests),new Set(files.keys()));assert(!requests.includes(f.a.web_glb));
  files.delete(f.a.downloads.credits);await assert.rejects(()=>assembleModelZip(f.a,{fetchImpl}),/Credits|CREDITS/);
  files.set(f.a.downloads.credits,f.credits);files.set(f.a.glb,Buffer.from(f.raw).fill(0,0,1));await assert.rejects(()=>assembleModelZip(f.a,{fetchImpl}),/SHA-256 mismatch/);
 }finally{await f.clean();}
});
test('incremental split validation checks web-only, metadata-only and downgrade',async()=>{
 const f=await create();
 try{
  const git=(...a)=>execFileSync('git',['-C',f.root,...a],{encoding:'utf8'}).trim();
  git('init','-q');git('config','user.name','Synthetic Test');git('config','user.email','test@example.invalid');git('add','.');git('commit','-qm','fixture');
  const baseline=git('rev-parse','HEAD');
  let size=await checkReleaseGlbSizes({root:f.root,baselineCommit:baseline,manifest:{assets:[f.a]}});assert.equal(size.changed_count,0);assert.equal(size.legacy_oversize.length,0);
  let mat=await checkReleaseGlbMaterials({root:f.root,baselineCommit:baseline,manifest:{assets:[f.a]}});assert.equal(mat.changed_count,0);assert.deepEqual(mat.split_verified_unchanged,['synthetic']);
  const meta={...f.a,web_glb_bytes:f.a.web_glb_bytes+4};await writeFile(join(f.root,'assets/manifest.json'),JSON.stringify({assets:[meta]}));
  assert.equal((await checkGitChangedGlbs({root:f.root,baseRef:baseline})).status,'FAIL');
  await writeFile(join(f.root,'assets/manifest.json'),JSON.stringify({assets:[f.a]}));const bad=Buffer.from(f.web);bad[bad.length-8]^=1;await writeFile(join(f.root,f.a.web_glb),bad);
  await assert.rejects(()=>checkReleaseGlbSizes({root:f.root,baselineCommit:baseline,manifest:{assets:[f.a]}}));
  assert.equal((await checkGitChangedGlbs({root:f.root,baseRef:baseline})).status,'FAIL');
  await writeFile(join(f.root,f.a.web_glb),f.web);
  const {web_glb,web_glb_bytes,web_glb_source_sha256,...legacy}=f.a;const {web_glb:_,...hashes}=legacy.sha256;legacy.sha256=hashes;
  await writeFile(join(f.root,'assets/manifest.json'),JSON.stringify({assets:[legacy]}));
  await assert.rejects(()=>checkReleaseGlbSizes({root:f.root,baselineCommit:baseline,manifest:{assets:[legacy]}}),/exceeds/);
  assert.equal((await checkGitChangedGlbs({root:f.root,baseRef:baseline})).status,'FAIL');
 }finally{await f.clean();}
});

test('official delivery selects a role-only change and verifies separate raw, web, B and K',async()=>{
 const f=await create();
 try{
  const {checkDelivery}=await import('./ci-release-delivery.mjs');
  const {creditText}=await import('./asset-delivery.mjs');
  const a={...f.a,name:{en:'Synthetic',zh:'合成'},author:'Synthetic Test',license:'CC-BY-4.0'};
  const source={assets:[a]};
  const {web_glb,web_glb_bytes,web_glb_source_sha256,...legacy}=a;const {web_glb:ignored,...hashes}=legacy.sha256;legacy.sha256=hashes;
  const baseline={assets:[legacy]},credits=Buffer.from(creditText(a,source));
  const delivered={...a,credits_bytes:credits.length,sha256:{...a.sha256,credits:sha(credits)}};
  const wheel=Buffer.from('synthetic wheel'),detail=Buffer.from('synthetic detail'),wp='gallery/synthetic-wheel.webp',dp='gallery/synthetic-detail.webp';
  delivered.galleryPosters={wheel:wp,detail:dp};
  const resources={posters:{synthetic:delivered.galleryPosters},files:[{path:wp,bytes:wheel.length,sha256:sha(wheel)},{path:dp,bytes:detail.length,sha256:sha(detail)}]};
  const base='https://example.test/vault/',commit='1'.repeat(40);
  const page=n=>`<h1>${n}</h1><a href="${base+a.glb}">raw</a><a href="${base+a.blend}">B</a><a href="${base+a.downloads.credits}">K</a><a href="https://creativecommons.org/licenses/by/4.0/">license</a>`;
  const files=new Map([['release-build.json',JSON.stringify({source_commit:commit,models:1})],['assets/manifest.json',JSON.stringify({assets:[delivered]})],['assets/gallery.json',JSON.stringify({assets:[delivered]})],[a.glb,f.raw],[a.web_glb,f.web],[a.blend,f.blend],[a.downloads.credits,credits],[wp,wheel],[dp,detail],['models/synthetic/',page('Synthetic')],['zh-CN/models/synthetic/',page('合成')]]);
  const requests=[];const fetcher=async url=>{const p=new URL(url).pathname.slice('/vault/'.length);requests.push(p);const v=files.get(p);return new Response(v??'missing',{status:v===undefined?404:200});};
  const args={baseURL:base,expectedSha:commit,baseline,source,resources,fetcher,maxRetries:0};
  let report=await checkDelivery(args);
  assert.equal(report.passed,1);assert.equal(report.models[0].web_glb.sha256,a.sha256.web_glb);assert.equal(report.models[0].glb.sha256,a.sha256.glb);
  assert(requests.includes(a.blend)&&requests.includes(a.downloads.credits));
  const damaged=Buffer.from(f.web);damaged[0]^=1;files.set(a.web_glb,damaged);
  report=await checkDelivery(args);assert.equal(report.failed,1);assert.match(report.models[0].error,/SHA mismatch/);
  files.set(a.web_glb,f.web);files.set(a.downloads.credits,Buffer.from('wrong K content'));
  report=await checkDelivery(args);assert.equal(report.failed,1);assert.match(report.models[0].error,/SHA mismatch/);
  files.set(a.downloads.credits,credits);
  files.set('assets/gallery.json',JSON.stringify({assets:[{...delivered,downloads:{...delivered.downloads,blend:'wrong.blend'}}]}));
  report=await checkDelivery(args);assert.equal(report.failed,1);assert.match(report.models[0].error,/Blend download role differs/);
  files.set('assets/gallery.json',JSON.stringify({assets:[{...delivered,downloads:{...delivered.downloads,credits:'wrong.txt'}}]}));
  report=await checkDelivery(args);assert.equal(report.failed,1);assert.match(report.models[0].error,/Gallery credits download path differs/);
  files.set('assets/gallery.json',JSON.stringify({assets:[delivered]}));
  files.set('models/synthetic/',page('Synthetic')+`<a href="${base+a.web_glb}?download=1#fragment">web</a>`);
  report=await checkDelivery(args);assert.equal(report.failed,1);assert.match(report.models[0].error,/Web GLB must not be a download link/);
 }finally{await f.clean();}
});

test('raw general-format validation rejects identical malformed source and carrier semantics',async()=>{
 const cases=[
  f=>{f.raw.json.accessors[0].count=777;f.web.json.accessors[0].count=777;},
  f=>{for(const q of [f.raw.json,f.web.json]){q.extensionsUsed.push('VENDOR_external_asset');q.extensionsRequired=[...(q.extensionsRequired??[]),'VENDOR_external_asset'];q.extensions={VENDOR_external_asset:{uri:'https://example.invalid/never-fetch'}};}}
 ];
 for(const transform of cases){const f=await create(transform);try{await assert.rejects(()=>checkGlbSizes({assets:[f.a]},{root:f.root}),/Raw GLB standard validator rejected/);}finally{await f.clean();}}
});

test('asset packaging and both catalog projections keep the raw download while exposing the separate web role',async()=>{
 const f=await create();
 try{
  const {deliverManifestAssets,assetFileAllowlist}=await import('./asset-delivery.mjs');
  const {createGalleryCatalog}=await import('./gallery/catalog-build.mjs');
  const {createCatalog}=await import('./catalog-build.mjs');
  const a={...f.a,name:{en:'Synthetic',zh:'合成'},category:'animal',collection:'prehistoric',worlds:['prehistoric'],packs:[],preview:'assets/additions/synthetic/idle-r001/preview.webp'};
  const preview=Buffer.from('synthetic preview bytes');a.sha256={...a.sha256,preview:sha(preview)};
  await writeFile(join(f.root,a.preview),preview);
  const source={assets:[a],author:'Synthetic Test'};
  assert.deepEqual(new Set(assetFileAllowlist(source)),new Set([a.glb,a.blend,a.preview,a.web_glb]));
  const out=join(f.root,'dist'),manifest=await deliverManifestAssets(source,out,{root:f.root,includeBundles:false});
  const emitted=manifest.assets[0];assert.equal(emitted.downloads.glb,a.glb);assert.equal(emitted.web_glb,a.web_glb);assert.equal(emitted.sha256.credits,sha(Buffer.from((await import('./asset-delivery.mjs')).creditText(emitted,manifest))));
  const gallery=createGalleryCatalog(manifest,{posters:{},files:[]});
  const ga=gallery.assets[0];assert.equal(ga.glb,a.glb);assert.equal(ga.web_glb,a.web_glb);assert.equal(ga.sha256.glb,a.sha256.glb);assert.equal(ga.sha256.web_glb,a.sha256.web_glb);assert.equal(ga.sha256.blend,a.sha256.blend);assert.equal(ga.downloads.glb,a.glb);
  const catalog=createCatalog(manifest);
  const first=catalog.index.initial[0];assert.equal(first.glb,a.glb);assert.equal(first.web_glb,a.web_glb);assert.equal(first.web_glb_source_sha256,a.sha256.glb);assert.equal(first.sha256.web_glb,a.sha256.web_glb);
 }finally{await f.clean();}
});


test('new explicit profile survives both catalog projections, path allowlist and official identity validation',async()=>{
 const {assetFileAllowlist}=await import('./asset-delivery.mjs');
 const {createGalleryCatalog}=await import('./gallery/catalog-build.mjs');
 const {createCatalog}=await import('./catalog-build.mjs');
 const {validateGalleryModels}=await import('./gallery/catalog-source.js');
 const {checkDelivery}=await import('./ci-release-delivery.mjs');
 const p=SPARSE_MORPH_V1_PINS,dir='assets/additions/sacabambaspis/test-profile/';
 const a={id:p.id,name:{en:'Sacabambaspis',zh:'萨卡班坝鱼'},category:'animal',collection:'prehistoric',worlds:['prehistoric'],packs:[],
  glb:dir+'model.glb',blend:dir+'source.blend',preview:dir+'preview.webp',glb_bytes:p.rawBytes,blend_bytes:1,file_sizes:{glb:p.rawBytes,blend:1},
  web_glb:dir+'web.glb',web_glb_bytes:p.webBytes,web_glb_source_sha256:p.rawSha256,web_glb_profile:SPARSE_MORPH_V1_PROFILE,
  sha256:{glb:p.rawSha256,web_glb:p.webSha256,blend:'c'.repeat(64),credits:'d'.repeat(64)},credits_bytes:1,
  downloads:{glb:dir+'model.glb',blend:dir+'source.blend',credits:'assets/downloads/sacabambaspis-CREDITS.txt'}};
 const source={assets:[a]};
 assert.deepEqual(new Set(assetFileAllowlist(source)),new Set([a.glb,a.blend,a.preview,a.web_glb]));
 const gallery=createGalleryCatalog(source,{posters:{},files:[]}),shown=gallery.assets[0];
 const catalog=createCatalog(source),item=catalog.index.initial[0];
 for(const x of [shown,item]){
  assert.equal(x.web_glb_profile,SPARSE_MORPH_V1_PROFILE);assert.equal(x.glb,a.glb);assert.equal(x.web_glb,a.web_glb);assert.equal(x.downloads.glb,a.glb);
 }
 const missing={...shown};delete missing.web_glb_profile;
 assert.throws(()=>validateGalleryModels({...gallery,assets:[missing]}),/requires explicit profile/);
 assert.throws(()=>assetFileAllowlist({assets:[{...a,web_glb_profile:'unknown'}]}),/unknown or invalid explicit profile/);
 // Observe source-to-gallery official rejection before a binary download if the new role marker is lost.
 const base='https://example.test/vault/',commit='1'.repeat(40),requests=[];
 const files=new Map([['release-build.json',JSON.stringify({source_commit:commit,models:1})],
  ['assets/manifest.json',JSON.stringify(source)],['assets/gallery.json',JSON.stringify({...gallery,assets:[missing]})]]);
 const fetcher=async url=>{const path=new URL(url).pathname.slice('/vault/'.length);requests.push(path);const v=files.get(path);return new Response(v??'missing',{status:v===undefined?404:200});};
 await assert.rejects(()=>checkDelivery({baseURL:base,expectedSha:commit,source,baseline:{assets:[]},resources:{},fetcher,maxRetries:0}),/requires explicit profile/);
 assert(!requests.includes(a.glb));assert(!requests.includes(a.web_glb));
});


test('known sparse carrier cannot be a legacy raw download or bypass profile by changing stable ID',async()=>{
 const p=SPARSE_MORPH_V1_PINS;
 for(const id of [p.id,'other']){
  const a={id,glb:'assets/'+id+'/model.glb',blend:'assets/'+id+'/source.blend',glb_bytes:p.webBytes,file_sizes:{glb:p.webBytes},sha256:{glb:p.webSha256}};
  await assert.rejects(()=>checkGlbSizes({assets:[a]}),/approved sparse web carrier is forbidden in the raw GLB role/);
  await assert.rejects(()=>checkGlbMaterialAsset(a),/approved sparse web carrier is forbidden in the raw GLB role/);
  await assert.rejects(()=>assembleModelZip(a,{fetchImpl:()=>{throw Error('no fetch before rejection')}}),/approved sparse web carrier is forbidden in the raw GLB role/);
 }
});
