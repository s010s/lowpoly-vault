/** Actual shared functions and real first-detail-frame acknowledgment with
 * controlled DOM/GPU state only. A compositor is a separate acceptance gate. */
import assert from 'node:assert/strict';import test from 'node:test';import fs from 'node:fs/promises';
import {PreviewRenderer} from '../renderer.js';
import {retireMatchingDetailRaster,resetRetiredDetailRaster,recoverRetiredDetailRaster} from '../detail-continuity.js';
const id='sacabambaspis',sha='78eb22245426be90819dfe269aba891ecaf72a84201be18e20d02452cad0daa0',src='http://127.0.0.1/lowpoly-vault/gallery/idle-v1/sacabambaspis/idle-r002/detail.webp';
function fixture(){const map=new Map(),events=[];const style={setProperty(name,value,priority=''){map.set(name,{value,priority});events.push([name,value,priority]);},removeProperty(name){const old=map.get(name)?.value;map.delete(name);events.push(['remove',name]);return old||'';},getPropertyValue(name){return map.get(name)?.value||'';},getPropertyPriority(name){return map.get(name)?.priority||'';},set visibility(v){this.setProperty('visibility',v)},get visibility(){return this.getPropertyValue('visibility')}};
 const image={isConnected:true,dataset:{modelId:id,glbSha:sha,state:'ready',source:'canonical'},style,complete:true,naturalWidth:1536,naturalHeight:1536,currentSrc:src,getAnimations:()=>[{cancel(){events.push(['cancel-css-transition']);}},{cancel(){events.push(['cancel-waapi']);}}]};
 const input={image,currentImage:image,selectionVersion:11,expectedVersion:11,ownerId:id,selectedId:id,stageId:id,drawId:id,drawToken:7,currentRenderToken:7,clearBridge:()=>events.push(['clear-actual-bridge'])};return {image,style,events,input};}
function recover(f,patch={}){return recoverRetiredDetailRaster({image:f.image,currentImage:f.image,ownerId:id,version:11,expectedSha:sha,expectedSrc:src,...patch});}
test('ordinary and reduced-motion forced CSS cannot retain retired double shadow: actual helper makes opacity/visibility/transition important and clears bridge in same tick',async()=>{
 const css=await fs.readFile(new URL('../style.css',import.meta.url),'utf8');assert.match(css,/@media\(prefers-reduced-motion:reduce\)[\s\S]*?#detail-poster,[^\n]*transition:[^\n]*opacity 100ms[^\n]*!important/);
 for(const reduced of [false,true]){const f=fixture();f.image.style.setProperty('opacity','0.401814');assert(retireMatchingDetailRaster(f.input));for(const [k,v] of [['transition','none'],['opacity','0'],['visibility','hidden']]){assert.equal(f.style.getPropertyValue(k),v);assert.equal(f.style.getPropertyPriority(k),'important',String(reduced));}
  assert.deepEqual(f.events.slice(-6),[['cancel-css-transition'],['cancel-waapi'],['transition','none','important'],['opacity','0','important'],['visibility','hidden','important'],['clear-actual-bridge']]);const n=f.events.length;assert(retireMatchingDetailRaster(f.input));assert.equal(f.events.length,n,'same token does not retire twice');}
});
test('actual renderer successful current draw invokes atomic retirement before either of its two ready RAF boundaries',()=>{
 const oldRA=globalThis.requestAnimationFrame,oldCA=globalThis.cancelAnimationFrame,callbacks=new Map();let next=0;globalThis.requestAnimationFrame=fn=>{callbacks.set(++next,fn);return next;};globalThis.cancelAnimationFrame=k=>callbacks.delete(k);
 try{for(const reduced of [false,true]){const f=fixture(),r=Object.create(PreviewRenderer.prototype);let done=null;Object.assign(r,{token:7,detail:{asset:{id}},stats:{},comparison:false,detailPresentable:()=>true,firstDetailFrame:{token:7,id,frame:0,resolve:x=>{done=x;},onRendered:()=>{const drawn=r.firstDetailFrame;assert(retireMatchingDetailRaster({...f.input,drawId:drawn.id,drawToken:drawn.token,currentRenderToken:r.token}));}}});
  r.acknowledgeDetailFrame();assert.equal(f.style.visibility,'hidden');assert.equal(f.style.getPropertyPriority('visibility'),'important');assert(f.events.some(x=>x[0]==='clear-actual-bridge'));assert.equal(done,null);assert.equal(callbacks.size,1);
  for(const phase of [0,1]){const batch=[...callbacks.values()];callbacks.clear();for(const fn of batch)fn();assert.equal(f.style.visibility,'hidden');if(!phase)assert.equal(done,null);}
  assert.equal(done,true);assert.equal(r.stats.detailFirstFrameToken,7);assert.equal(r.stats.detailFirstFrameId,id);
  // Entering/exiting comparison continues to draw current live owner; it does
  // not reset a retired raster. No light/camera/reference operation added here.
  r.comparison=true;r.acknowledgeDetailFrame();assert.equal(f.style.visibility,'hidden');r.comparison=false;r.acknowledgeDetailFrame();assert.equal(f.style.visibility,'hidden');
 }}finally{globalThis.requestAnimationFrame=oldRA;globalThis.cancelAnimationFrame=oldCA;}
});
test('stale renderer token, stale application epoch, wrong owner/stage/current node, detached image all fail without touching any raster or bridge',()=>{
 for(const patch of [{drawToken:6},{drawToken:undefined},{selectionVersion:12},{selectedId:'other'},{stageId:'other'},{drawId:'other'},{currentImage:{}},{ownerId:'other'}]){const f=fixture();assert(!retireMatchingDetailRaster({...f.input,...patch}));assert.deepEqual(f.events,[]);assert.equal(f.image.dataset.liveRasterRetiredVersion,undefined);}
 const f=fixture();f.image.isConnected=false;assert(!retireMatchingDetailRaster(f.input));assert.deepEqual(f.events,[]);
});
test('actual renderer ignores stale, hidden or cancelled pending draw: no callback and no old raster retirement',()=>{
 for(const mode of ['stale-token','stale-owner','not-presentable','cancelled']){const f=fixture(),r=Object.create(PreviewRenderer.prototype);let resolved=null;Object.assign(r,{token:mode==='stale-token'?8:7,detail:{asset:{id:mode==='stale-owner'?'wrong':id}},stats:{},detailPresentable:()=>mode!=='not-presentable',firstDetailFrame:{token:7,id,frame:0,resolve:x=>{resolved=x;},onRendered:()=>retireMatchingDetailRaster(f.input)}});
  if(mode==='cancelled')r.cancelDetailFrame();r.acknowledgeDetailFrame();assert.deepEqual(f.events,[]);if(mode==='cancelled')assert.equal(resolved,false);}
});
test('current error recovery restores only exact same-owner decoded old D; integrity error, source/raw mismatch, stale epoch or detached node cannot resurrect',()=>{
 const good=fixture();assert(retireMatchingDetailRaster(good.input));assert.deepEqual(recover(good),{retired:true,revealed:true,stale:false});assert.equal(good.style.visibility,'visible');assert.equal(good.style.getPropertyValue('opacity'),'');assert.equal(good.style.getPropertyValue('transition'),'none');assert.equal(good.style.getPropertyPriority('transition'),'important');
 for(const patch of [{allow:false},{expectedSha:'wrong'},{expectedSrc:'https://wrong.invalid/p.webp'}]){const f=fixture();retireMatchingDetailRaster(f.input);assert.deepEqual(recover(f,patch),{retired:true,revealed:false,stale:false});assert.equal(f.style.visibility,'hidden');}
 for(const prop of ['currentSrc','naturalWidth','complete']){const f=fixture();retireMatchingDetailRaster(f.input);f.image[prop]=prop==='currentSrc'?'old-other':prop==='naturalWidth'?0:false;assert(!recover(f).revealed);assert.equal(f.style.visibility,'hidden');}
 for(const patch of [{version:12},{ownerId:'other'},{currentImage:{}}]){const f=fixture();retireMatchingDetailRaster(f.input);const n=f.events.length;assert.deepEqual(recover(f,patch),{retired:true,revealed:false,stale:true});assert.equal(f.events.length,n);assert.equal(f.style.visibility,'hidden');}
 const detached=fixture();retireMatchingDetailRaster(detached.input);detached.image.isConnected=false;assert(recover(detached).stale);assert.equal(detached.style.visibility,'hidden');
});
test('real next selection explicitly resets only prior retirement marker/important properties; unrelated pending ordinary posters untouched',()=>{
 const f=fixture();retireMatchingDetailRaster(f.input);assert(resetRetiredDetailRaster(f.image));for(const k of ['transition','opacity','visibility'])assert.equal(f.style.getPropertyValue(k),'');assert.equal(f.image.dataset.liveRasterRetiredVersion,undefined);assert.equal(f.image.dataset.liveRasterRetiredToken,undefined);
 const other=fixture();other.style.visibility='hidden';const n=other.events.length;assert(!resetRetiredDetailRaster(other.image));assert.equal(other.style.visibility,'hidden');assert.equal(other.events.length,n);
});
