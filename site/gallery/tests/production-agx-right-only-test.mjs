/** Controlled actual production scope/draw helper, not actual raster acceptance.
 * Descriptor is NULL; fixture registry is never actual activation. */
import assert from 'node:assert/strict';import test from 'node:test';import fs from 'node:fs/promises';import crypto from 'node:crypto';
import {createGalleryCatalog} from '../catalog-build.mjs';
import {PILOT_IDS,PILOT_PROFILE,PILOT_STATIC_PINS,COMPILED_PILOT_REGISTRY,pilotBindingField,makeGalleryReleaseIdentity,verifyPilotHandshake} from '../pilot-production-core.js';
import {rightPilotSourceMatches,captureOnlyInitialRequest,actualCaptureOnlyInitialRequest,pilotPairField,pairedImageIdentity,makePairedHandoff,resolveRightPilotAgxPolicy,resolveRightPilotAgx,drawWithPilotAgx,clearHiddenPairedReferenceWithPolicy} from '../production-agx-detail-profile.mjs';
const M=JSON.parse(await fs.readFile(new URL('../../../assets/manifest.json',import.meta.url),'utf8')),R=JSON.parse(await fs.readFile(new URL('../../public/gallery/resources.json',import.meta.url),'utf8'));
const G=createGalleryCatalog({...M,assets:M.assets.filter(a=>[...PILOT_IDS,'sacabambaspis'].includes(a.id))},R),stamp='c487f6c31e635741d698b252c7cd1b2570b1c45c',url='http://127.0.0.1:9463/lowpoly-vault/zh-CN/models/?model=messelornis',captureKey='f'.repeat(64),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const entries=Object.fromEntries(PILOT_IDS.map(id=>{const p=PILOT_STATIC_PINS[id];return[id,{id,key:hash('controlled-pair-fixture:'+id),revision:p.revision,raw:{path:p.rawPath,bytes:p.rawBytes,sha256:p.raw},web:{path:p.webPath,bytes:p.webBytes,sha256:p.webSha},webProfile:null,oldD:{path:p.oldD,bytes:p.oldDBytes,sha256:p.oldDSha},oldW:{path:p.oldW,bytes:p.oldWBytes,sha256:p.oldWSha},sourcePreviewPath:p.sourcePreviewPath,previewSha:p.previewSha,camera:{azimuth:42,elevation:23.3,zoom:1,aspect:1,offset:[0,0]},display:{path:'detail-live-agx-pilot-v1/'+id+'-'+p.displaySha.slice(0,16)+'.webp',sha256:p.displaySha,bytes:p.displayBytes,width:1536,height:1536,fullDecodedRGBAExact:true}}]}));
const registry={version:1,profile:PILOT_PROFILE,source_commit:stamp,source_closure_key:hash('controlled-closure-fixture'),registry_sha256:hash('controlled-registry-fixture'),entries};
const index={...G,gallery_release:makeGalleryReleaseIdentity(stamp,registry),assets:G.assets.map(a=>entries[a.id]?{...a,agxDetailDisplay:pilotBindingField(entries[a.id],registry)}:a)};
const aOf=id=>structuredClone(index.assets.find(a=>a.id===id)),browse='assets/gallery-browse-'+stamp+'.json',hand=(u=url,patch={})=>verifyPilotHandshake({url:u,compiledRelease:stamp,headRelease:stamp,preloadPath:browse,requestPath:browse,responseURL:'http://127.0.0.1:9463/lowpoly-vault/'+browse,index,registry,allowLoopback:true,...patch});
function fixture(id='messelornis'){
 const asset=aOf(id),e=entries[id],loc=new URL(url);loc.searchParams.set('model',id);const sourceURL=new URL('/lowpoly-vault/'+e.web.path,loc).href,picURL=new URL('/lowpoly-vault/'+e.display.path,loc).href;
 const image={id:'detail-poster',isConnected:true,dataset:{modelId:id,glbSha:e.raw.sha256,agxCaptureKey:e.key,agxPairState:'paired-ready',state:'ready',source:'canonical'},style:{opacity:'1',visibility:'visible'},complete:true,naturalWidth:1536,naturalHeight:1536,src:picURL,currentSrc:picURL};
 const r={toneMapping:4,toneMappingExposure:1.1,outputColorSpace:'srgb',shadowMap:{enabled:true}},view={asset,model:{},entry:{assetId:id,sha256:e.raw.sha256,webSha256:e.web.sha256,bytes:e.web.bytes,sourceURL},scene:{background:null},floor:{material:{isShadowMaterial:true}},key:{castShadow:true},contact:{visible:true}},owner={detail:view,pageBackdrop:true,inPlace:false,comparison:false,companion:null,wire:false,phone:{matches:false},token:4,renderer:r,host:{querySelector:()=>image}};
 const options={release:hand(loc.href),url:loc.href,token:4,selectionVersion:9,registry,allowLoopback:true};
 return{asset,e,image,view,owner,r,options};
}
test('actual strict shared source scope is restricted to two IDs; no descriptor activated, capture request only unique local explicit key',()=>{
 assert.equal(COMPILED_PILOT_REGISTRY,null);assert(PILOT_IDS.every(id=>rightPilotSourceMatches(aOf(id))));assert(!rightPilotSourceMatches(aOf('sacabambaspis')));
 const cap=url+'&private-detail-lighting='+PILOT_PROFILE+'&private-capture-key='+captureKey;
 assert.equal(captureOnlyInitialRequest(cap,{capture:true,key:captureKey}).id,'messelornis');assert.equal(actualCaptureOnlyInitialRequest(cap),null);
 for(const u of [cap.replace('http://127.0.0.1:9463','https://leon-made-this.work'),cap+'&model=crevasse-splay',cap+'&private-capture-key='+captureKey,cap+'&private-detail-display=x',cap.replace(captureKey,'bad'),cap.replace('messelornis','sacabambaspis')])assert.equal(captureOnlyInitialRequest(u,{capture:true,key:captureKey}),null);
});
test('current two-row registry permits only known current exact pilot, including navigation from ordinary current gallery; stale/unknown/duplicate/mobile/wire reject',()=>{
 const f=fixture();assert.equal(f.options.release.trustedRelease,true);assert(pilotPairField(f.asset,{...f.options}));
 const ordinaryURL=url.replace('messelornis','sacabambaspis');assert.deepEqual(hand(ordinaryURL).eligibleIds,PILOT_IDS);assert.equal(pilotPairField(aOf('sacabambaspis'),{...f.options,release:hand(ordinaryURL)}),null);
 for(const opt of [{isPhone:true},{wire:true},{release:hand(url,{headRelease:'0'.repeat(40)})},{url:url.replace('127.0.0.1:9463','example.org')},{release:hand(url+'&model=crevasse-splay')},{release:hand(url.replace('messelornis','unknown-id'))},{registry:null}])assert.equal(pilotPairField(f.asset,{...f.options,...opt}),null);
 for(const mutate of [a=>a.agxDetailDisplay.capture_key='0'.repeat(64),a=>a.web_glb_bytes++,a=>a.galleryPosters.detail='gallery/wrong.webp',a=>a.wheelSpec.azimuth=2]){const a=structuredClone(f.asset);mutate(a);assert.equal(pilotPairField(a,f.options),null);}
});
test('actual same-paired-image handoff continues after R4 atomic retire of same version/token; stale/wrong images cannot authorize draw',()=>{
 for(const id of PILOT_IDS){
  const f=fixture(id),q=makePairedHandoff(f.asset,f.image,f.options),policy={registry,allowLoopback:true};assert(q&&pairedImageIdentity(f.asset,f.image,f.asset.agxDetailDisplay,f.options.url));
  assert.equal(resolveRightPilotAgxPolicy(f.owner,f.view,q,policy).id,id);assert.equal(resolveRightPilotAgx(f.owner,f.view,q),null,'actual NULL registry never activates a fixture');
  f.image.style.visibility='hidden';f.image.style.opacity='0';assert.equal(resolveRightPilotAgxPolicy(f.owner,f.view,q,policy),null);
  f.image.dataset.liveRasterRetiredVersion='9';f.image.dataset.liveRasterRetiredToken='4';assert.equal(resolveRightPilotAgxPolicy(f.owner,f.view,q,policy).id,id);
  f.image.dataset.liveRasterRetiredVersion='8';assert.equal(resolveRightPilotAgxPolicy(f.owner,f.view,q,policy),null);f.image.dataset.liveRasterRetiredVersion='9';
  f.image.currentSrc='bad';assert.equal(resolveRightPilotAgxPolicy(f.owner,f.view,q,policy),null);f.image.currentSrc=f.image.src;
  f.image.isConnected=false;assert.equal(resolveRightPilotAgxPolicy(f.owner,f.view,q,policy),null);
 }
});
test('actual common right-only scope rejects comparison/hand companion/hover/phone/wire/stale renderer token/opaque floor; after comparison correct same token eligible',()=>{
 const f=fixture(),q=makePairedHandoff(f.asset,f.image,f.options),policy={registry,allowLoopback:true};
 f.image.style.visibility='hidden';f.image.style.opacity='0';f.image.dataset.liveRasterRetiredVersion='9';f.image.dataset.liveRasterRetiredToken='4';
 for(const patch of [{comparison:true},{companion:{}},{inPlace:true},{wire:true},{phone:{matches:true}},{token:5},{pageBackdrop:false}])assert.equal(resolveRightPilotAgxPolicy({...f.owner,...patch},f.view,q,policy),null);
 assert.equal(resolveRightPilotAgxPolicy(f.owner,{...f.view},q,policy),null);
 f.view.scene.background={};assert.equal(resolveRightPilotAgxPolicy(f.owner,f.view,q,policy),null);f.view.scene.background=null;
 assert(resolveRightPilotAgxPolicy(f.owner,f.view,q,policy));
 const capURL=f.options.url+'&private-detail-lighting='+PILOT_PROFILE+'&private-capture-key='+captureKey,cap={...captureOnlyInitialRequest(capURL,{capture:true,key:captureKey}),token:4,selectionVersion:9};assert(resolveRightPilotAgxPolicy(f.owner,f.view,cap,{registry:null,capture:true,key:captureKey,allowLoopback:true}));assert.equal(resolveRightPilotAgxPolicy(f.owner,f.view,cap,{registry:null,capture:false,key:captureKey,allowLoopback:true}),null);
});
test('actual draw wrapper scope only applies mode6 inside draw and finally restores4 even throw; comparison fallback remains ACES',()=>{
 const f=fixture(),q=makePairedHandoff(f.asset,f.image,f.options),profile=resolveRightPilotAgxPolicy(f.owner,f.view,q,{registry,allowLoopback:true});let receipt;
 assert.equal(drawWithPilotAgx(f.r,profile,()=>{assert.equal(f.r.toneMapping,6);return 7;},x=>{receipt=x}),7);assert.equal(f.r.toneMapping,4);assert.equal(receipt.drawToneMapping,6);assert.equal(receipt.restoredToneMapping,4);
 assert.throws(()=>drawWithPilotAgx(f.r,profile,()=>{assert.equal(f.r.toneMapping,6);throw Error('simulated draw failure')},()=>assert.fail('no successful trace on throw')));assert.equal(f.r.toneMapping,4);
 drawWithPilotAgx(f.r,null,()=>assert.equal(f.r.toneMapping,4),()=>assert.fail('unpaired draw must have no AgX trace'));
});

test('only actual fully hidden exact paired reference can clear cache, then main 6; normal/stale/visible/reference animation never clear',()=>{
 const f=fixture(),policy={registry,allowLoopback:true},q=makePairedHandoff(f.asset,f.image,f.options);
 Object.assign(f.image.dataset,{liveRasterRetiredVersion:'9',liveRasterRetiredToken:'4'});Object.assign(f.image.style,{visibility:'hidden',opacity:'0'});
 const c={state:{visible:false,opacity:0,glow:0},body:{visible:false},shadow:{visible:false},contact:{visible:false},glow:{visible:false},mist:{visible:false}};
 let remove=0,draw=0;Object.assign(f.owner,{companion:c,referenceToken:23,referenceAnimation:null,referenceFrame:0,productionAgxHandoff:q,removeReference(){remove++;this.companion=null;this.referenceToken++;},draw(){draw++;assert(resolveRightPilotAgxPolicy(this,this.detail,q,policy));}});
 assert.equal(resolveRightPilotAgxPolicy(f.owner,f.view,q,policy),null,'reference pass exists even hidden');
 for(const patch of [{token:5},{comparison:true},{referenceAnimation:{}},{referenceFrame:8},{referenceToken:24},{productionAgxHandoff:null}])assert.equal(clearHiddenPairedReferenceWithPolicy({...f.owner,...patch},c,23,{redraw:true},policy),false);
 for(const bad of [{...c,state:{...c.state,visible:true}},{...c,state:{...c.state,opacity:.1}},{...c,shadow:{visible:true}},{...c,glow:{visible:true}}])assert.equal(clearHiddenPairedReferenceWithPolicy({...f.owner,companion:bad},bad,23,{redraw:true},policy),false);
 assert.equal(clearHiddenPairedReferenceWithPolicy(f.owner,c,24,{redraw:true},policy),false);assert.equal(remove,0);
 assert(clearHiddenPairedReferenceWithPolicy(f.owner,c,23,{redraw:true},policy));assert.deepEqual([remove,draw],[1,1]);assert.equal(clearHiddenPairedReferenceWithPolicy(f.owner,c,23,{redraw:true},policy),false);
});
test('actual motion preference finish and normal reference RAF endpoint call scoped hook only after safe settled flags, no duplicate finish draw',async()=>{
 const src=await fs.readFile(new URL('../renderer.js',import.meta.url),'utf8');
 const methods=src.slice(src.indexOf(' animateReference(enter){'),src.indexOf(' cancelCamera(all=false){'));
 let q=[],clock=0,hooks=[],draws=0;const create=new Function('requestAnimationFrame','cancelAnimationFrame','performance','reduced','entryAt','exitAt','DURATION','return class { '+methods+' }');
 const R=create(cb=>{q.push(cb);return q.length;},()=>{}, {now:()=>clock},()=>true,()=>{throw Error('reduced only');},()=>{throw Error('reduced only');},2);
 const c={state:{opacity:1,glow:0,visible:true},height:.18,kind:'hand',absent:()=>({opacity:0,glow:0,visible:false,y:0}),settled:()=>({opacity:1,glow:0,visible:true,y:0}),apply(s){this.state=s;}};
 const r=new R();Object.assign(r,{companion:c,comparison:false,referenceToken:23,referenceFrame:0,referenceAnimation:null,stats:{},draw(){draws++;},onReferenceFullyHidden(comp,tok,o){assert.equal(comp,c);assert.equal(tok,23);assert.equal(this.referenceFrame,0);assert.equal(this.referenceAnimation,null);assert.equal(comp.state.visible,false);assert.equal(comp.state.opacity,0);hooks.push(o.redraw);}});
 r.animateReference(false);assert.equal(hooks.length,0);clock=180;q.shift()(clock);assert.deepEqual(hooks,[true]);assert.equal(draws,1);
 c.state=c.settled();r.finishReference();assert.deepEqual(hooks,[true,false]);assert.equal(draws,1,'outer onMotionChange owns normal draw');
 r.comparison=true;r.finishReference();assert.deepEqual(hooks,[true,false],'visible comparison cannot call cleanup');
});
test('actual pending descriptor registry can only authorize loopback, not actual production origin, even with valid rows',()=>{
 const pending={...registry,private_pending_rebind:true},f=fixture(),publicURL='https://leon-made-this.work/lowpoly-vault/zh-CN/models/?model=messelornis';
 assert.equal(pilotPairField(f.asset,{...f.options,registry:pending,url:publicURL}),null);
 const localResult=hand(url,{registry:pending});assert.deepEqual(localResult.eligibleIds,PILOT_IDS);
 const publicResult=hand(publicURL,{registry:pending,responseURL:'https://leon-made-this.work/lowpoly-vault/'+browse});assert(publicResult.trustedRelease);assert.deepEqual(publicResult.eligibleIds,[]);
});
