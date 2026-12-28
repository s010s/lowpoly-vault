import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash,webcrypto} from 'node:crypto';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PreviewRenderer} from '../renderer.js';
import {DesktopIdleRenderer} from '../desktop-idle-renderer.js';
import {tagDetailFailure,detailFailureReason,recordDetailFailure,clearDetailFailure} from '../detail-failure-diagnostic.js';

const attr='data-lpv-3d-failure',id='test-owner';
const element=(state='fallback',modelId=id)=>{const attributes=new Map();return {dataset:{state,modelId},attributes,getAttribute:k=>attributes.get(k)??null,setAttribute:(k,v)=>attributes.set(k,v),removeAttribute:k=>attributes.delete(k)};};
const scoped={version:2,selectionVersion:2,ownerId:id,selectedId:id,ordinary:true,current:true};
const secret='mock-private-URL-token-user-stack-not-real';
const thrown=()=>Object.freeze(Object.assign(new Error(secret),{code:'CUSTOM'}));
test('enum only, exact identity/code/stack, no raw message or uncontrolled enum',()=>{
 const stage=element(),error=thrown(),stack=error.stack;
 assert.equal(tagDetailFailure(error,'fetch-rejected'),error);
 assert.equal(error.stack,stack);assert.equal(error.code,'CUSTOM');
 assert(recordDetailFailure(stage,error,scoped));assert.equal(stage.getAttribute(attr),'v1:fetch-rejected');
 assert(!recordDetailFailure(stage,error,{...scoped,fallback:secret}));assert(!JSON.stringify([...stage.attributes]).includes(secret));
 clearDetailFailure(stage);assert.equal(stage.getAttribute(attr),null);
 assert(recordDetailFailure(stage,new Error(secret),{...scoped,fallback:secret}));assert.equal(stage.getAttribute(attr),'v1:unknown');
 assert(recordDetailFailure(stage,error,scoped));assert.equal(stage.getAttribute(attr),'v1:fetch-rejected');
 assert(!recordDetailFailure(stage,thrown(),{...scoped,fallback:'select-rejected'}));
 assert.equal(stage.getAttribute(attr),'v1:fetch-rejected');
 clearDetailFailure(stage);assert(recordDetailFailure(stage,secret,scoped));assert.equal(stage.getAttribute(attr),'v1:unknown');
});
test('only current ordinary fallback, no stale version/owner/token, static/ready or aborted transfer',()=>{
 for(const bad of [{version:1},{selectionVersion:3},{ownerId:'wrong'},{selectedId:'wrong'},{ordinary:false},{current:false}]){
  const stage=element();assert(!recordDetailFailure(stage,thrown(),{...scoped,...bad}));assert.equal(stage.getAttribute(attr),null);
 }
 for(const stage of [element('static'),element('loading'),element('ready'),element('version-error'),element('fallback','other')]){
  assert(!recordDetailFailure(stage,thrown(),scoped));assert.equal(stage.getAttribute(attr),null);
 }
 const stage=element();assert(!recordDetailFailure(stage,new DOMException('cancelled','AbortError'),scoped));
 assert.equal(stage.getAttribute(attr),null);
});

test('actual selected-resource method: fetch/rejected HTTP/body/parse/preparation; original identity error not converted',async t=>{
 const oldFetch=globalThis.fetch,oldCrypto=Object.getOwnPropertyDescriptor(globalThis,'crypto'),originalParse=GLTFLoader.prototype.parseAsync;
 t.after(()=>{globalThis.fetch=oldFetch;GLTFLoader.prototype.parseAsync=originalParse;if(oldCrypto)Object.defineProperty(globalThis,'crypto',oldCrypto);else delete globalThis.crypto;});
 Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
 const data=new TextEncoder().encode('not a glb').buffer,hash=createHash('sha256').update(Buffer.from(data)).digest('hex');
 const identity={sourceURL:'http://invalid.invalid/fixture.glb',semanticSha:hash,key:'one',expectedSha:hash,expectedBytes:data.byteLength};
 const loader=()=>Object.assign(Object.create(DesktopIdleRenderer.prototype),{cache:new Map(),stats:{requests:0},retiredEntries:new Set(),trim:()=>{}});
 const resource=(r,ident=identity)=>r.loadResource({id},new AbortController().signal,'high',ident);
 const expect=async(fn,reason,exact)=>await assert.rejects(fn,e=>{assert.equal(detailFailureReason(e),reason);if(exact)assert.equal(e,exact);return true;});
 let err=thrown();globalThis.fetch=async()=>{throw err;};let r=loader();await expect(()=>resource(r),'fetch-rejected',err);assert.equal(r.stats.requests,1);
 globalThis.fetch=async()=>({ok:false,status:503});await expect(()=>resource(loader()),'http-non-ok');
 err=thrown();globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>{throw err;}});await expect(()=>resource(loader()),'response-body-rejected',err);
 globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>data});err=thrown();
 GLTFLoader.prototype.parseAsync=async()=>{throw err;};await expect(()=>resource(loader()),'gltf-parse-rejected',err);
 GLTFLoader.prototype.parseAsync=async()=>({animations:[],scene:{traverse(){throw err;}}});err=thrown();
 await expect(()=>resource(loader()),'resource-preparation-threw',err);
 await assert.rejects(()=>resource(loader(),{...identity,expectedSha:'0'.repeat(64)}),e=>e.code==='MODEL_VERSION_MISMATCH');
 // Cache path unchanged: no extra fetch/parsing.
 r=loader();const cached={identityKey:'one'};r.cache.set('one',cached);assert.equal(await resource(r),cached);assert.equal(r.stats.requests,0);
});

function selectFixture(fault,error){
 const r=Object.create(PreviewRenderer.prototype),effects=[];
 const method=(name)=>function(){effects.push(name);if(name===fault)throw error;};
 Object.assign(r,{token:0,stats:{stale:0,aborted:0},detail:{contact:{}},controls:{},lost:fault==='lost',
  cancelDetailFrame(){if(this.firstDetailFrame){this.firstDetailFrame.resolve(false);this.firstDetailFrame=null;}},
  cancelCamera:method('cancelCamera'),stopHover:method('stopHover'),removeReference:method('removeReference'),resetControlSession:method('resetControlSession'),detach:method('detach'),clearDetailPixels:method('clearDetailPixels'),
  resource:async function(){effects.push('resource');if(fault==='resource')throw error;if(fault==='stale')++this.token;return {};},
  attach:method('attach'),singleState:()=>({}),applyState:method('initial-view'),updateControls:method('updateControls'),wireframe:method('wireframe'),markDirty:method('markDirty'),trim:method('trim'),
  draw(){effects.push('draw');if(this.stats.detailStatus==='rendering'){if(fault==='draw'&&!this.drawFault){this.drawFault=true;throw error;}this.firstDetailFrame?.resolve(true);}},
  onError(e,c){effects.push(['error',e,c]);}});
 const asset={id,glb:'fixture.glb',sha256:{glb:'a'.repeat(64)}};
 return {r,effects,run:()=>r.select(asset,{beforeFirstFrame:method('handoff')})};
}
test('actual select preserves success, abort/stale silence and exact stage error forwarding',async()=>{
 const clean=selectFixture('none');assert.equal(await clean.run(),true);assert.equal(clean.r.stats.detailStatus,'ready');assert.equal(clean.r.controls.enabled,true);
 const stale=selectFixture('stale');assert.equal(await stale.run(),false);assert.equal(stale.r.stats.stale,1);assert(!stale.effects.some(Array.isArray));
 const abort=new DOMException('abort','AbortError'),cancel=selectFixture('resource',abort);assert.equal(await cancel.run(),false);assert.equal(cancel.r.stats.aborted,1);assert(!cancel.effects.some(Array.isArray));
 for(const [fault,reason] of [['attach','attach-threw'],['handoff','handoff-threw'],['initial-view','initial-view-threw'],['draw','first-draw-threw'],['resource','select-rejected'],['lost','context-unavailable']]){
  const e=thrown(),f=selectFixture(fault,e);
  await assert.rejects(f.run,error=>{assert.equal(detailFailureReason(error),reason);if(fault!=='lost')assert.equal(error,e);return true;});
  assert.equal(f.r.stats.detailStatus,'error');const call=f.effects.find(Array.isArray);assert.equal(call[0],'error');assert.equal(call[2].assetId,id);assert.equal(call[2].token,f.r.token);
 }
});

const main=fs.readFileSync(new URL('../main.js',import.meta.url),'utf8');
function actualShowError({pair=false}={}){
 // Execute the exact production function with minimal fake DOM/effects, not a
 // separately reimplemented policy. Existing real browser H remains untouched.
 const code=main.slice(main.indexOf('function showError('),main.indexOf('function syncMobileView()'));
 const stage=element('loading'),image={dataset:{state:'ready',...(pair?{agxCaptureKey:'mock'}:{})},style:{removeProperty(){},setProperty(){}},classList:{remove(){}},removeAttribute(){}};
 const retry={},effects=[],asset={id,sha256:{glb:'a'.repeat(64)},...(pair?{agxDetailDisplay:{}}:{})};
 const state={selected:id};const ctx={selectionVersion:2,state,pairedFailureVersion:0,selectionLoadingTimer:0,currentReady:true,integrityBlocked:false,stage,clearDetailFailure,recordDetailFailure,
  clearWorkspaceOrbiting(){},cameraStepper:{cancel(){}},mobileIntent:{cancel(){}},clearTimeout(){},cancelSelectedPoster(){},hover:{pause(){}},
  $:s=>s==='#detail'?stage:s==='#detail-poster'?image:retry,sample:[asset],pairedSessionFallbacks:new Set(),renderer:{setProductionAgxHandoff(){effects.push('pair-reset');}},
  selectPoster(){effects.push('old-D');return {ready:Promise.resolve(true)};},mobile:()=>false,hasCanonicalDetail:()=>true,
  recoverRetiredDetailRaster:()=>({retired:false}),poster:()=>'/mock.webp',location:{href:'http://localhost/'},URL,cancelGalleryZip(){effects.push('zip-cancel');},stagePoster:{clear(){}},setDownloadsDisabled:v=>effects.push(['downloads',v]),
  setStageNotice:v=>effects.push(v),syncMobileChrome(){},animatePresence:(...a)=>effects.push('retry'),reduced:()=>false};
 vm.createContext(ctx);vm.runInContext(code+'\nthis.showError=showError;',ctx);
 return {ctx,stage,image,effects};
}
test('actual showError keeps MODEL integrity version-error, ordinary fallback and paired duplicate semantics',async()=>{
 let f=actualShowError(),e=Object.assign(new Error(secret),{code:'MODEL_VERSION_MISMATCH'});
 f.ctx.showError(2,id,e,{current:true,fallback:'fetch-rejected'});assert.equal(f.stage.dataset.state,'version-error');assert.equal(f.stage.getAttribute(attr),null);
 assert.equal(f.image.dataset.state,'invalid-version');assert(f.effects.some(v=>JSON.stringify(v)==='["downloads",true]'));
 for(const code of ['MODEL_INTEGRITY_UNAVAILABLE','MODEL_IDENTITY_MISSING']){
  f=actualShowError();f.ctx.showError(2,id,Object.assign(new Error(secret),{code}),{current:true});assert.equal(f.stage.dataset.state,'version-error');assert.equal(f.stage.getAttribute(attr),null);
 }
 f=actualShowError();e=tagDetailFailure(thrown(),'gltf-parse-rejected');f.ctx.showError(2,id,e,{current:true});assert.equal(f.stage.dataset.state,'fallback');assert.equal(f.stage.getAttribute(attr),'v1:gltf-parse-rejected');assert(f.effects.includes('staticFallback'));
 f.ctx.showError(2,id,new Error(secret),{current:true,fallback:'select-rejected'});assert.equal(f.stage.getAttribute(attr),'v1:gltf-parse-rejected');
 f=actualShowError({pair:true});f.ctx.showError(2,id,e,{current:true});await Promise.resolve();assert.equal(f.stage.getAttribute(attr),'v1:gltf-parse-rejected');assert.equal(f.effects.filter(v=>v==='old-D').length,1);
 f.ctx.showError(2,id,new Error(secret),{current:true,fallback:'select-rejected'});assert.equal(f.effects.filter(v=>v==='old-D').length,1);
 f=actualShowError();f.ctx.showError(1,id,e,{current:true});assert.equal(f.stage.dataset.state,'loading');assert.equal(f.stage.getAttribute(attr),null);
 f.ctx.showError(2,'other',e,{current:true});assert.equal(f.stage.dataset.state,'loading');
 f.ctx.showError(2,id,e,{current:false});assert.equal(f.stage.dataset.state,'fallback');assert.equal(f.stage.getAttribute(attr),null);
});
test('source wiring only existing fallback, narrow live boundaries, explicit lifecycle clears',()=>{
 for(const snippet of [
  "failurePhase='module-import-rejected';","failurePhase='renderer-init-threw';","selectedRenderToken=renderer.token;const ready=await pendingSelection;",
  'context.token===renderer.token','selectedRenderToken!==null&&renderer===selectedRenderer&&renderer.token===selectedRenderToken',
  'function showEmptyWorkspace(){\n clearDetailFailure(stage);','const guardedOwner=bindPendingOwnerGuard', "clearDetailFailure(stage);stage.dataset.state='static';", "clearDetailFailure(stage);currentReady=true",
  'if(integrityFailure)clearDetailFailure(stage);','clearDetailFailure(stage);currentReady=false'
 ])assert(main.includes(snippet),snippet);
 const renderer=fs.readFileSync(new URL('../renderer.js',import.meta.url),'utf8');
 assert(renderer.includes("catch(error){throw tagDetailFailure(error,'webgl-construction-threw');}"));
 assert(renderer.includes("tagDetailFailure(new Error('WebGL context lost'),'context-lost')"));
});

test('exact choose await boundary: rejected select stays select-rejected; later UI throw is unknown',async()=>{
 const start=main.indexOf(" let failurePhase='unknown',selectedRenderer=null,selectedRenderToken=null;");
 const end=main.indexOf('\n}\nfunction showError',start);assert(start>=0&&end>start);
 const actual=main.slice(start,end),AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 const args=['renderer','version','selectionVersion','stage','asset','selectedPoster','id','currentReady','hover','loadingTimer','selectionLoadingTimer','clearTimeout','clearDetailFailure','showError'];
 const run=new AsyncFunction(...args,actual);
 for(const rejected of [false,true]){
  const error=thrown(),stage=element('loading'),seen=[];
  const renderer={token:0,select(){this.token++;return rejected?Promise.reject(error):Promise.resolve(true);}};
  await run(renderer,2,2,stage,{id},{},id,false,{refresh(){throw error;}},0,0,()=>{},clearDetailFailure,(...args)=>seen.push(args));
  assert.equal(seen.length,1);const [version,owner,actualError,diagnostic]=seen[0];
  assert.equal(version,2);assert.equal(owner,id);assert.equal(actualError,error);assert.equal(diagnostic.current,true);
  assert.equal(diagnostic.fallback,rejected?'select-rejected':'unknown');
  stage.dataset.state='fallback';assert(recordDetailFailure(stage,error,{...scoped,...diagnostic}));
  assert.equal(stage.getAttribute(attr),rejected?'v1:select-rejected':'v1:unknown');
 }
});
