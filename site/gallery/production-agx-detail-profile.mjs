/** One scope/one draw wrapper for actual private-capture and real paired right
 * detail. Only the two pinned models; no ambient tone mapping or reference pass. */
import {resolveGlbRoles} from '../glb-roles.mjs';
import {PILOT_PROFILE,PILOT_STATIC_PINS,COMPILED_PILOT_REGISTRY,isPilotId,isPilotGalleryRoute,pilotBoundRecord,fullRelease} from './pilot-production-core.js';
const own=(o,k)=>Object.hasOwn(o||{},k),HEXS=/^[a-f0-9]{64}$/;
const exactRole=(a,path,sha,bytes)=>a?.path===path&&a.sha256===sha&&a.bytes===bytes;
const exactURL=(path,url)=>new URL('/lowpoly-vault/'+path,new URL(url).origin).href;
const localURL=v=>{try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&!u.username&&!u.password?u:null;}catch{return null;}};
const sameCamera=a=>a?.azimuth===42&&a.elevation===23.3&&a.zoom===1&&a.aspect===1&&Array.isArray(a.offset)&&a.offset.length===2&&a.offset.every(x=>x===0);
const flags=()=>({capture:import.meta.env?.VITE_PILOT_CAPTURE_T0==='true',key:import.meta.env?.VITE_PILOT_CAPTURE_KEY,allowLoopback:import.meta.env?.VITE_PILOT_LOCAL_TEST==='true'});
export function rightPilotSourceMatches(a){try{const p=PILOT_STATIC_PINS[a?.id],r=resolveGlbRoles(a);return !!(isPilotId(a?.id)&&p&&!r.profile&&exactRole(r.raw,p.rawPath,p.raw,p.rawBytes)&&exactRole(r.web,p.webPath,p.webSha,p.webBytes)&&a.galleryPosters?.detail===p.oldD&&a.galleryPosters?.wheel===p.oldW&&[p.sourcePreviewPath,p.oldD].includes(a.preview)&&sameCamera(a.wheelSpec)&&!a.detailPresentation&&!a.liveDetailDisplay);}catch{return false;}}
export function captureOnlyInitialRequest(url,{capture,key}={}){
 const u=localURL(url);if(capture!==true||!HEXS.test(key||'')||!u||u.pathname!=='/lowpoly-vault/zh-CN/models/')return null;
 const q=u.searchParams,one=k=>q.getAll(k).length===1?q.get(k):null,id=one('model');
 if(!isPilotId(id)||one('private-detail-lighting')!==PILOT_PROFILE||one('private-capture-key')!==key||q.has('private-detail-display'))return null;
 return Object.freeze({kind:'capture',id,url:u.href,key});
}
export const actualCaptureOnlyInitialRequest=url=>COMPILED_PILOT_REGISTRY===null?captureOnlyInitialRequest(url,flags()):null;
export function pilotPairField(asset,{release,url,isPhone=false,wire=false,registry=COMPILED_PILOT_REGISTRY,allowLoopback=false}={}){
 if((registry?.private_pending_rebind===true&&!localURL(url))||isPhone||wire||!release?.trustedRelease||!fullRelease(release.release)||release.release!==registry?.source_commit||!release.eligibleIds?.includes(asset?.id)||!isPilotGalleryRoute(url,{allowLoopback})||!rightPilotSourceMatches(asset))return null;
 const record=pilotBoundRecord(asset,registry);return record?asset.agxDetailDisplay:null;
}
export const actualPilotPairField=(asset,ctx)=>pilotPairField(asset,{...ctx,registry:COMPILED_PILOT_REGISTRY,allowLoopback:flags().allowLoopback});
export function makeCaptureHandoff(asset,request,token,selectionVersion){
 if(request?.kind!=='capture'||request.id!==asset?.id||!rightPilotSourceMatches(asset)||!Number.isSafeInteger(token)||token<1||!Number.isSafeInteger(selectionVersion))return null;
 const expected=actualCaptureOnlyInitialRequest(request.url);
 if(!expected||expected.key!==request.key||expected.id!==request.id)return null;
 return Object.freeze({...request,token,selectionVersion});
}
function computedVisible(image){if(!image)return false;const s=globalThis.getComputedStyle?.(image);return (s?.visibility??image.style?.visibility)==='visible'&&(s?.opacity??image.style?.opacity)==='1';}
export function pairedImageIdentity(asset,image,field,url){
 const d=image?.dataset||{},path=field?.path;
 return !!(path&&image?.isConnected===true&&image.id==='detail-poster'&&d.modelId===asset.id&&d.glbSha===asset.sha256?.glb&&d.agxCaptureKey===field.capture_key&&d.agxPairState==='paired-ready'&&d.state==='ready'&&d.source==='canonical'&&image.complete&&image.naturalWidth===1536&&image.naturalHeight===1536&&image.src===exactURL(path,url)&&image.currentSrc===image.src);
}
export function makePairedHandoff(asset,image,{release,url,isPhone=false,wire=false,token,selectionVersion,registry=COMPILED_PILOT_REGISTRY,allowLoopback=false}={}){
 const f=pilotPairField(asset,{release,url,isPhone,wire,registry,allowLoopback});
 if(!f||!Number.isSafeInteger(token)||token<1||!Number.isSafeInteger(selectionVersion)||!pairedImageIdentity(asset,image,f,url)||!computedVisible(image))return null;
 return Object.freeze({kind:'paired',id:asset.id,url:String(url),token,selectionVersion,key:f.capture_key,image,release,registry});
}
export const makeActualPairedHandoff=(asset,image,ctx)=>makePairedHandoff(asset,image,{...ctx,registry:COMPILED_PILOT_REGISTRY,allowLoopback:flags().allowLoopback});
/** Real renderer rechecks identity at every right draw. After R4 first paint the
 * same authorized image is intentionally hidden; only its exact retired marker
 * for this application epoch AND renderer token is admissible, not just opacity. */
function resolveScoped(owner,view,request,policy={},cleanupCompanion=null){
 if(!request||!owner||!view||view!==owner.detail||owner.pageBackdrop!==true||owner.inPlace||owner.comparison||(owner.companion&&owner.companion!==cleanupCompanion)||owner.wire||owner.phone?.matches!==false||owner.token!==request.token||!view.model||!view.entry||!view.asset||!view.scene||owner.renderer?.toneMapping!==4||owner.renderer?.toneMappingExposure!==1.1||owner.renderer?.outputColorSpace!=='srgb')return null;
 const a=view.asset,v=view.entry,p=PILOT_STATIC_PINS[a.id];
 if(!p||request.id!==a.id||!rightPilotSourceMatches(a)||v.assetId!==a.id||v.sha256!==p.raw||v.webSha256!==p.webSha||v.bytes!==p.webBytes||v.sourceURL!==exactURL(p.webPath,request.url))return null;
 if(view.scene.background!==null||view.floor?.material?.isShadowMaterial!==true||!view.key?.castShadow||owner.renderer.shadowMap?.enabled!==true||!view.contact?.visible)return null;
 if(request.kind==='capture'){
  const c=policy.registry===null?captureOnlyInitialRequest(request.url,policy):null;if(!c||c.id!==a.id||c.key!==request.key)return null;
 }else if(request.kind==='paired'){
  if(request.registry!==policy.registry)return null;
  const f=pilotPairField(a,{release:request.release,url:request.url,isPhone:owner.phone.matches,wire:owner.wire,registry:policy.registry,allowLoopback:policy.allowLoopback}),image=request.image,d=image?.dataset||{};
  if(!f||f.capture_key!==request.key||owner.host?.querySelector('#detail-poster')!==image||!pairedImageIdentity(a,image,f,request.url))return null;
  const s=globalThis.getComputedStyle?.(image),retired=d.liveRasterRetiredVersion===String(request.selectionVersion)&&d.liveRasterRetiredToken===String(request.token)&&(s?.visibility??image.style?.visibility)==='hidden'&&(s?.opacity??image.style?.opacity)==='0';
  if(!computedVisible(image)&&!retired)return null;
 }else return null;
 return Object.freeze({id:a.id,profile:PILOT_PROFILE,kind:request.kind,key:request.key});
}
export function resolveRightPilotAgxPolicy(owner,view,request,policy={}){return resolveScoped(owner,view,request,policy);}
export function resolveRightPilotAgx(owner,view,request){return resolveRightPilotAgxPolicy(owner,view,request,{...flags(),registry:COMPILED_PILOT_REGISTRY});}
/** A cached hidden reference still enters a second native reference render pass.
 * Never apply AgX if that pass exists. Only the exact paired owner can dispose
 * its own already invisible reference at a genuine normal animation endpoint. */
export function clearHiddenPairedReferenceWithPolicy(owner,companion,referenceToken,{redraw=false}={},policy={}){
 if(!owner||!companion||owner.companion!==companion||owner.referenceToken!==referenceToken||owner.comparison||owner.referenceAnimation||owner.referenceFrame||companion.state?.visible!==false||companion.state.opacity!==0||companion.state.glow!==0||[companion.body,companion.shadow,companion.contact,companion.glow,companion.mist].some(part=>part?.visible!==false))return false;
 const req=owner.productionAgxHandoff;
 if(req?.kind!=='paired'||!resolveScoped(owner,owner.detail,req,policy,companion))return false;
 owner.removeReference();if(redraw)owner.draw();return true;
}
export function removeHiddenPairedReference(owner,companion,referenceToken,options){return clearHiddenPairedReferenceWithPolicy(owner,companion,referenceToken,options,{...flags(),registry:COMPILED_PILOT_REGISTRY});}
export function drawWithPilotAgx(renderer,profile,draw,applied){
 if(!profile)return draw();const before=renderer.toneMapping;
 if(before!==4||renderer.toneMappingExposure!==1.1||renderer.outputColorSpace!=='srgb')return draw();
 let value,shown;try{renderer.toneMapping=6;value=draw();shown=renderer.toneMapping;if(shown!==6)throw Error('AgX right draw changed tone mode');}finally{renderer.toneMapping=before;}
 applied?.({...profile,drawToneMapping:shown,restoredToneMapping:renderer.toneMapping,exposure:renderer.toneMappingExposure,outputColorSpace:renderer.outputColorSpace});return value;
}
