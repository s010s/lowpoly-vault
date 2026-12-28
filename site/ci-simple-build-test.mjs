import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink,copyFile,stat,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join,dirname,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {releaseCatalogPath} from './release-catalog-path.js';
import {testsFor} from './ci-code-tests.mjs';
function makeSyntheticGlb(materials){
 let j=Buffer.from(JSON.stringify({asset:{version:'2.0'},materials}),'utf8');
 if(j.length%4)j=Buffer.concat([j,Buffer.alloc(4-(j.length%4),0x20)]);
 const b=Buffer.alloc(16),total=28+j.length+b.length,out=Buffer.alloc(total);
 out.write('glTF',0,'ascii');out.writeUInt32LE(2,4);out.writeUInt32LE(total,8);
 out.writeUInt32LE(j.length,12);out.writeUInt32LE(0x4e4f534a,16);j.copy(out,20);
 out.writeUInt32LE(b.length,20+j.length);out.writeUInt32LE(0x004e4942,24+j.length);b.copy(out,28+j.length);
 return out;
}
const originalBaseline=process.env.GLB_SIZE_BASELINE_COMMIT;
const originalMaterialBaseline=process.env.GLB_MATERIAL_BASELINE_COMMIT;
const source=process.cwd(),root=await mkdtemp(join(tmpdir(),'simple-build-'));
const put=async(path,value)=>{await mkdir(dirname(join(root,path)),{recursive:true});await writeFile(join(root,path),value);};
const validGlbA=makeSyntheticGlb([{name:'base',pbrMetallicRoughness:{metallicFactor:0.0,roughnessFactor:0.9}}]);
const validGlbB=makeSyntheticGlb([{name:'replacement',pbrMetallicRoughness:{metallicFactor:0.0,roughnessFactor:0.85}}]);
const omittedMetalGlb=makeSyntheticGlb([{name:'bad-omit',pbrMetallicRoughness:{roughnessFactor:0.9}}]);
const highMetalGlb=makeSyntheticGlb([{name:'bad-high',pbrMetallicRoughness:{metallicFactor:0.65,roughnessFactor:0.9}}]);
try{
 const original=JSON.parse(await readFile('assets/manifest.json'));const a=structuredClone(original.assets[0]);
 a.glb=`assets/${a.id}/model.glb`;a.blend=`assets/${a.id}/source.blend`;a.preview=`assets/${a.id}/preview.png`;delete a.production_release;delete a.production_posters;
 await put('assets/manifest.json',JSON.stringify({...original,publication:{},assets:[a]}));
 await put(a.glb,validGlbA);
 for(const path of [a.blend,a.preview])await put(path,'nonempty fixture; model QA is deliberately not repeated');
 const resources={posters:{[a.id]:{wheelSpec:a.wheelSpec,source_glb_sha256:a.sha256.glb,wheel:`gallery/${a.id}/wheel.png`,detail:`gallery/${a.id}/detail.png`}}};
 await put('site/public/gallery/resources.json',JSON.stringify(resources));for(const p of ['wheel','detail'])await put(`site/public/gallery/${a.id}/${p}.png`,'image fixture');
 for(const stale of ['site/public/gallery/posters/stale-old.png','site/public/wheel-presentations/stale-old.png','site/public/detail-presentations/stale-old.png'])await put(stale,'stale unused poster');
 await put('site/public/gallery/scale-reference/hand.glb','scale ref glb');
 await put('site/public/gallery/scale-reference/notice.png','scale ref image preserved');
 for(const name of ['wheel','detail'])await put(`site/gallery/${name}-presentations-index.js`,'export default {presentations:{}};');
 await put('assets/turntables/index.json','{"assets":[],"posters":[]}');
 await put('package.json','{"type":"module"}');await put('index.html','<html lang="en"><head><title>Fixture</title></head><body><div id="app"></div></body></html>');
 await put('vite.config.js',`export default {publicDir:'site/public'};`);
 for(const path of ['LICENSE','THIRD_PARTY_NOTICES.md','LICENSES/CC-BY-4.0.txt','LICENSES/MIT.txt'])await put(path,'Fixture license');
 await symlink(resolve('node_modules'),join(root,'node_modules'),'dir');
 // This is a synthetic one-model build fixture, not the actual publication
 // checkout. The real production two-ID descriptor must never be imported
 // into the synthetic root (or reset in the caller's checkout). Isolate just
 // the exact site code graph; exclude the entire public asset collection.
 const sourceCode=join(source,'site'),fixtureCode=join(root,'fixture-modules','site');
 await cp(sourceCode,fixtureCode,{recursive:true,filter:file=>{const rel=relative(sourceCode,file);return rel!=='public'&&!rel.startsWith('public/');}});
 // Native SSR reads this small registry module-relatively, just as the old
 // imported production code did. Preserve its precise data without copying
 // the public image/GLB collection.
 await mkdir(join(fixtureCode,'public/gallery'),{recursive:true});
 await copyFile(join(sourceCode,'public/gallery/resources.json'),join(fixtureCode,'public/gallery/resources.json'));
 await writeFile(join(fixtureCode,'gallery/production-agx-capture-record.mjs'),'/** Synthetic fixture only. */\nexport default null;\n');
 const {buildSimple,copyPublicMember}=await import(pathToFileURL(join(fixtureCode,'ci-build-simple.mjs')).href);

 await assert.rejects(copyPublicMember(root,join(root,'out'),'../escape'));
 await put('empty','');await assert.rejects(copyPublicMember(root,join(root,'out'),'empty'));
 assert.deepEqual(testsFor(['assets/new/model.glb','site/public/gallery/new.png']),[]);
 assert(testsFor(['site/ci-build-simple.mjs']).includes('site/ci-simple-build-test.mjs'));
 // The release byte and material gates intentionally require Git history. Give this
 // isolated fixture its own baseline rather than weakening production gates.
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
 git('init','-q');git('add','assets/manifest.json',a.glb);
 git('-c','user.name=Test','-c','user.email=test@users.noreply.github.com','commit','-qm','Fixture baseline');
 const fixtureSha=git('rev-parse','HEAD').trim();
 process.env.GLB_SIZE_BASELINE_COMMIT=fixtureSha;
 process.env.GLB_MATERIAL_BASELINE_COMMIT=fixtureSha;
 process.chdir(root);
 // Changing bytes at the same path must still be checked even when metadata is
 // unchanged. Verify the build entry point rejects over-budget and high-metallic data.
 await writeFile(a.glb,Buffer.alloc(5_000_001));
 await assert.rejects(buildSimple(),/exceeds 5000000 bytes/);
 await writeFile(a.glb,omittedMetalGlb);
 await assert.rejects(buildSimple(),/omits pbrMetallicRoughness\.metallicFactor/);
 await writeFile(a.glb,highMetalGlb);
 await assert.rejects(buildSimple(),/metallicFactor=0\.65 exceeds 0\.1/);
 await writeFile(a.glb,validGlbA);
 const result=await buildSimple();assert.equal(result.status,'PASS');assert.equal(result.models,1);
 for(const stale of ['dist/gallery/posters/stale-old.png','dist/wheel-presentations/stale-old.png','dist/detail-presentations/stale-old.png'])await assert.rejects(stat(stale),{code:'ENOENT'});
 for(const kept of [`dist/gallery/${a.id}/wheel.png`,`dist/gallery/${a.id}/detail.png`,'dist/gallery/resources.json','dist/gallery/scale-reference/hand.glb','dist/gallery/scale-reference/notice.png'])assert((await stat(kept)).size>0,`Expected kept file ${kept}`);
 assert.equal(JSON.parse(await readFile('dist/glb-byte-budget.json')).changed_count,0);
 assert.equal(JSON.parse(await readFile('dist/glb-material-gate.json')).changed_count,0);
 await writeFile(a.glb,validGlbB);
 const replacement=await buildSimple();assert.equal(replacement.status,'PASS');
 assert.equal(JSON.parse(await readFile('dist/glb-byte-budget.json')).changed_count,1);
 assert.equal(JSON.parse(await readFile('dist/glb-material-gate.json')).changed_count,1);
 assert.deepEqual(await readFile('dist/'+a.glb),validGlbB);
 const model=async()=>JSON.parse(await readFile('dist/assets/manifest.json')).assets[0];
 const stable=await model();
 // Tier 1A + Tier 2 Pages space optimization: no static .zip bundles in dist, and
 // duplicate assets/.../preview.png is deduplicated to canonical gallery detail poster.
 assert.equal(stable.downloads.bundle,undefined);
 assert.equal(stable.downloads.credits,`assets/downloads/${a.id}-CREDITS.txt`);
 assert.equal(stable.preview,`gallery/${a.id}/detail.png`);
 await assert.rejects(stat(`dist/assets/downloads/${a.id}.zip`),{code:'ENOENT'});
 await assert.rejects(stat('dist/'+a.preview),{code:'ENOENT'});
 const detailHtml=await readFile(`dist/models/${a.id}/index.html`,'utf8');
 assert(!detailHtml.includes('.zip'),'Static model page must not link removed .zip bundles');
 assert(detailHtml.includes(a.glb)&&detailHtml.includes(a.blend)&&detailHtml.includes(stable.downloads.credits)&&detailHtml.includes(stable.preview));
 const gallery=JSON.parse(await readFile('dist/assets/gallery.json'));
 assert.equal(gallery.assets[0].downloads.bundle,undefined);
 assert.equal(gallery.assets[0].preview,`gallery/${a.id}/detail.png`);
 const browsePath=releaseCatalogPath('gallery-browse',process.env.VITE_RELEASE_CATALOG_TOKEN||'');
 assert((await readFile('dist/models/index.html','utf8')).includes('data-gallery-catalog="'+browsePath+'"'));
 const browse=JSON.parse(await readFile('dist/'+browsePath));
 const spec=browse.assets[0].wheelSpec;
 assert.equal(spec.floorPoints,undefined);
 const outline=await readFile('dist/assets/gallery-hover/'+spec.hoverPointsHash+'.json');
 assert.equal(createHash('sha256').update(outline).digest('hex'),spec.hoverPointsHash);
 delete spec.hoverPointsHash;
 spec.floorPoints=JSON.parse(outline);
 assert.deepEqual(browse,gallery,'Hover restores the exact approved catalog');
 const catalogDetail=JSON.parse(await readFile(`dist/assets/catalog/details/${a.id}.json`));
 assert.equal(catalogDetail.preview,`gallery/${a.id}/detail.png`);
 await writeFile('vite.config.js','invalid JavaScript syntax !');await assert.rejects(buildSimple(),/Vite failed/);
 console.log('PASS minimal build: real Vite, catalog/routes, GLB/Blend/ZIP delivery, material/byte gates, no hash replay, unsafe/empty path rejected, data-only unit tests skipped');
}finally{if(originalBaseline===undefined)delete process.env.GLB_SIZE_BASELINE_COMMIT;else process.env.GLB_SIZE_BASELINE_COMMIT=originalBaseline;if(originalMaterialBaseline===undefined)delete process.env.GLB_MATERIAL_BASELINE_COMMIT;else process.env.GLB_MATERIAL_BASELINE_COMMIT=originalMaterialBaseline;process.chdir(source);await rm(root,{recursive:true,force:true});}
