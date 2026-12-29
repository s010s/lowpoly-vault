import {clearDetailFailure,recordDetailFailure} from './detail-failure-diagnostic.js';
import {museumEditionHref} from '../museum-edition-links.js';
import {downloadModelZip} from '../client-zip.js';
import {createDetailHeadingLayout} from './detail-heading-policy.js';
import './style.css';
import './thumbnail-placeholder.css';
import {thumbnailPlaceholderMarkup,synchronizeThumbnailPlaceholders} from './thumbnail-placeholder.js';
import {mountIcons} from './icons.js';
import {createUIFeedback,shouldAnimateBoundary} from './ui-feedback.js';
import {primaryDimension,dimensionDetails,dimensionNote,comparisonText} from './model-dimensions.js';
import {models,catalog,siteRoot,assetURL,readGalleryQuery,galleryURL,emptyFacets,detailHref} from './catalog-source.js';
import {parseRoute} from '../routes.js';
import {initTheme} from '../theme.js';
import {modelShortName,galleryCategoryLabel,duplicateZhNames,disambiguatedName} from './presentation-labels.js';
import {categoryLabel,isUserFacingPack,curatedPackLabel,formatBytes,formatTrianglesCompact,setStoredLang,getStoredWireframe,setStoredWireframe} from '../shared-ui.js';
import {HoverTurntable,loadHoverPoints} from './hover-turntable.js';
import {HoverIntent,hoverRowAt,explicitSelectionPointer} from './hover-intent.js';
import {ThumbnailQueue} from './thumbnail-queue.js';
import {WheelTitle} from './wheel-title.js';
import {WheelGuides} from './wheel-guides.js';
import {createWheelContinuity} from './wheel-continuity.js';
import {createPhoneContinuity,createStagePoster,detailArtwork,wheelArtwork,retireMatchingDetailRaster,resetRetiredDetailRaster,recoverRetiredDetailRaster} from './detail-continuity.js';
import {filterItems,WheelSettler} from './state.js';
import {initialWheelPosition} from './initial-wheel-position.js';
import {validDetailPresentation,detailScreenFrame} from './detail-presentation-policy.js';
import {createMobileActivationIntent} from './mobile-activation-intent.js';
import {canonicalEntrancePlan,hasCanonicalDetail} from './canonical-entrance.js';
import {isGalleryOwnerRoute,pilotDecision,bindPendingOwnerGuard,clearSettledOwnerGuard} from './pilot-production-core.js';
import {actualCaptureOnlyInitialRequest,actualPilotPairField,makeCaptureHandoff,makeActualPairedHandoff,pairedImageIdentity} from './production-agx-detail-profile.mjs';
import {MOTION,installResizeMotionGuard,animateOneShot,animatePresence,createDiscreteCameraStepper} from '../motion-system.js';
// Importing this module prepares code and CSS without touching the SSG document.
// Bootstrap mounts only after every startup dependency has finished loading.
export async function mountGallery(){
mountIcons(document);
initTheme();
const removeResizeGuard=installResizeMotionGuard();
const $=selector=>document.querySelector(selector),all=selector=>[...document.querySelectorAll(selector)];
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile=()=>matchMedia('(max-width:760px)').matches;
const t=(en,zh)=>state.lang==='zh'?zh:en;
// A structurally valid but stale/untrusted index cannot authorize even old
// pilot metadata or file paths. Native SSR fallback is handled separately.
function pilotSelectionUnavailable(id){
 return isGalleryOwnerRoute(location.href,{allowLoopback:import.meta.env?.VITE_PILOT_LOCAL_TEST==='true'})&&pilotDecision(id,catalog.pilotRelease)==='static-only';
}
function neutralPilotName(){return t('Model unavailable','模型暂不可用');}
const zhDupes=duplicateZhNames(models);
const short=a=>disambiguatedName(a,state.lang,zhDupes);
const packLabels=Object.fromEntries((catalog.packs||[]).map(record=>[record.id,record.name]));
const worldLabels=Object.fromEntries((catalog.worlds||[]).map(record=>[record.id,record.name]));
const sample=models.map(a=>({...a,triangleBand:Number.isFinite(a.triangles)?a.triangles<=5000?'under5k':a.triangles<=10000?'5to10k':'over10k':'unknown'}));
const distinctWorlds=[...new Set(sample.flatMap(a=>a.worlds||[]))].filter(Boolean);
const initialOwnerURL=location.href,captureOnlyRequest=actualCaptureOnlyInitialRequest(initialOwnerURL);
const initial=new URL(initialOwnerURL).searchParams,queryState=readGalleryQuery(initial);
const pairedSessionFallbacks=new Set();let pairedFailureVersion=-1;
const currentPairField=asset=>!pairedSessionFallbacks.has(asset?.id)&&actualPilotPairField(asset,{release:catalog.pilotRelease,url:location.href,isPhone:mobile(),wire:getStoredWireframe()});
if(queryState.sort==='triangles')queryState.sort='triangles-asc';
const initialModels=initial.getAll('model'),initialModel=initialModels.length===1?initialModels[0]:null,savedState=history.state?.gallery?history.state:null;
const hasInitialModel=models.some(asset=>asset.id===initialModel);
const missingInitialModel=initialModel&&!hasInitialModel?initialModel:null;
const state={lang:catalog.route.lang==='zh-CN'?'zh':'en',page:catalog.route.page||0,...queryState,results:sample,selected:null,center:null,keyboard:null,mobileOpen:false,view:hasInitialModel?'detail':'collection',detailDepth:hasInitialModel?Math.max(0,savedState?.detailDepth||0):0};
function hasActiveCriteria(query=state.query,facets=state.facets){return Boolean(query.trim()||Object.values(facets).some(values=>values.length));}
function compute(query=state.query,facets=state.facets,sort=state.sort){
 const result=filterItems(sample,query,facets);
 if(sort==='name'||sort==='name-desc')result.sort((a,b)=>(sort==='name-desc'?-1:1)*short(a).localeCompare(short(b),state.lang));
 if(sort==='triangles'||sort==='triangles-asc'||sort==='triangles-desc')result.sort((a,b)=>(sort==='triangles-desc'?-1:1)*((a.triangles??Infinity)-(b.triangles??Infinity)));
 return result;
}
function pickDefaultSelection(results,preferredId=null){
 if(preferredId&&models.some(a=>a.id===preferredId))return preferredId;
 if(hasActiveCriteria()||(catalog.route.page||0)>0)return results[0]?.id||null;
 return (!(catalog.route.page||0)&&results.find(a=>a.id==='cooperoceras')?.id)||results[Math.min(results.length-1,(catalog.route.page||0)*24)]?.id||results[0]?.id||null;
}
const initialResults=compute();
const defaultSelection=hasInitialModel?initialModel:(savedState?.selected&&initialResults.some(a=>a.id===savedState.selected)?savedState.selected:pickDefaultSelection(initialResults));
state.results=initialResults;state.selected=defaultSelection;state.center=defaultSelection;state.keyboard=defaultSelection;
let renderer,selectionVersion=0,composition=false,searchTimer,resizeTimer,toastTimer;
let currentReady=false,programmaticPosition=null,selectionLoadingTimer=0,cancelSelectedPoster=null;
let collectionScroll=0,measuredPad=0,measuredHeight=-1,measuredCount=-1,jumpVisible=false,lastFilterBadgeCount=0,restoringHistory=false,collectionReturnPending=false;
let stageNoticeKind=null,compareLoadKind=null,compareError=false,mobile3DActive=false;
let zipController=null,zipVersion=0,integrityBlocked=false,filterHistoryPushed=false,focusSearchAfterReturn=false;
let orbitDragging=false,orbitStart=null,orbitReleaseTimer=0,orbitWheelTimer=0;
const cameraStepper=createDiscreteCameraStepper(()=>renderer,{reduced});
$('#auto-turn')?.addEventListener('click',()=>{if(currentReady&&renderer){renderer.setAutoTurn(!renderer.autoTurn);syncStageTools();}});
const turnMedia=matchMedia('(prefers-reduced-motion: reduce)');turnMedia.addEventListener('change',syncStageTools);
function setWorkspaceOrbiting(active){
 const ws=$('.workspace');if(!ws)return;
 if(active)ws.dataset.orbiting='true';else delete ws.dataset.orbiting;
}
function clearWorkspaceOrbiting(){
 orbitDragging=false;orbitStart=null;
 clearTimeout(orbitReleaseTimer);orbitReleaseTimer=0;
 clearTimeout(orbitWheelTimer);orbitWheelTimer=0;
 setWorkspaceOrbiting(false);
}
function cancelGalleryZip(){
 zipVersion++;zipController?.abort();zipController=null;
 const btn=$('#download-zip');
 if(btn){btn.removeAttribute('aria-busy');btn.disabled=integrityBlocked;const label=btn.querySelector('[data-en]');if(label)label.textContent=label.dataset[state.lang];}
}
const detailPosterCache=new Map(),DETAIL_POSTER_CACHE_LIMIT=16;
// A hung image never owns a waiting hover session, timer, or GLB request.
 // Completion wakes the current pointer only; leaving/scrolling cancels intent.
const thumbnails=new ThumbnailQueue({onVisibleSettled:()=>{hover.refresh();schedulePosterWarmup();}});let warmPosterTimer=0,hasBrowsed=false;
function setWheelPosition(value){collectionScroll=Math.max(0,value);if(!wheel.clientHeight)return;wheel.scrollTop=collectionScroll;programmaticPosition=wheel.scrollTop;collectionScroll=wheel.scrollTop;}
const wheel=$('#wheel'),slots=$('#slots'),stage=$('#detail'),title=$('#title'),SLOT=128;
const guides=new WheelGuides({wheel,slots,wrap:$('.wheel-wrap'),left:$('.focus-guide-left'),right:$('.focus-guide-right')});
const wheelContinuity=createWheelContinuity({wheel,slots,reduced,mobile,onFinish:()=>{renderWheel();hover.refresh();}});
const stagePoster=createStagePoster(stage,reduced,mobile);
const phoneContinuity=createPhoneContinuity({main:$('main'),collection:$('.catalog'),workspace:$('.workspace'),wheel,title,reduced,stagePoster});
title.tabIndex=-1;
const ui=createUIFeedback({t,reduced,getSelection:()=>state.selected});
const mobileInteract=$('#mobile-interact'),stageEnter3D=$('#stage-enter-3d');
const mobileIntentStatus=document.createElement('span');
mobileIntentStatus.className='sr-only';
mobileIntentStatus.setAttribute('role','status');
mobileIntentStatus.setAttribute('aria-atomic','true');
mobileInteract.after(mobileIntentStatus);
// A visual mirror only: the separate mobile live region already announces the intent.
const mobilePendingCopy=document.createElement('span');
mobilePendingCopy.setAttribute('aria-hidden','true');
function clearMobilePendingCopy(){
 const loading=$('#loading');
 if((typeof stageNoticeKind==='undefined'||!stageNoticeKind)&&mobilePendingCopy.isConnected&&typeof animatePresence==='function'){
  animatePresence(loading,false,{id:'stage-loading',exitY:2,reduced:reduced(),onHidden:()=>{if(!stageNoticeKind)mobilePendingCopy.remove();}});
 }else mobilePendingCopy.remove();
}
function showMobilePendingCopy(){
 const image=$('#detail-poster'),loading=$('#loading');
 if(stage.dataset.state!=='static'||(typeof stageNoticeKind!=='undefined'&&stageNoticeKind)||loading.textContent||!image||image.dataset.modelId!==state.selected||
  image.dataset.source!=='canonical'||image.dataset.state!=='loading'||image.style.visibility!=='hidden'||
  stagePoster.frame(state.selected))return;
 mobilePendingCopy.textContent=t('Preparing the model preview…','正在准备模型预览…');
 if(typeof loading.replaceChildren==='function')loading.replaceChildren(mobilePendingCopy);
 else loading.append(mobilePendingCopy);
 if(typeof animatePresence==='function')animatePresence(loading,true,{id:'stage-loading',enterY:3,reduced:reduced()});
}
const mobileIntent=createMobileActivationIntent({
 eligible({id,sha,src,version,image},mode){
  if(!mobile()||document.hidden||collectionReturnPending||state.view!=='detail'||!state.mobileOpen||
   !document.body.classList.contains('mobile-detail')||stage.dataset.state!=='static'||
   version!==selectionVersion||state.selected!==id||$('#detail-poster')!==image||
   !image.isConnected||image.dataset.modelId!==id||image.dataset.glbSha!==sha)return false;
  if(mode==='pending')return true;
  if(stagePoster.frame(id))return false;
  if(mode==='missing')return image.dataset.state==='error'&&image.dataset.source==='unavailable';
  const style=getComputedStyle(image),box=image.getBoundingClientRect();
  return image.dataset.source==='canonical'&&image.dataset.state==='ready'&&image.currentSrc===src&&
   image.complete&&image.naturalWidth>0&&image.naturalHeight>0&&style.visibility==='visible'&&
   Number(style.opacity)===1&&box.width>0&&box.height>0;
 },
 activate({id}){void choose(id,{push:false,preserve:false,activateMobile:true});},
 announce(status){
  const busy=status==='pending';
  mobileInteract.setAttribute('aria-busy',String(busy));
  stageEnter3D.setAttribute('aria-busy',String(busy));
  stageEnter3D.disabled=busy;
  if(busy){stageEnter3D.querySelector('[data-en]').textContent=t('Loading 3D…','正在载入 3D…');showMobilePendingCopy();}
  else{mobileInteract.removeAttribute('aria-busy');stageEnter3D.removeAttribute('aria-busy');stageEnter3D.disabled=false;stageEnter3D.querySelector('[data-en]').textContent=t('Inspect in 3D','进入 3D 查看');clearMobilePendingCopy();}
  mobileIntentStatus.textContent=busy?t('Opening 3D view…','正在打开 3D 视图…'):
   status==='unavailable'?t('Preview unavailable. Opening 3D view…','预览图暂不可用，正在直接打开 3D 视图…'):'';
 }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearWorkspaceOrbiting();cameraStepper.cancel();mobileIntent.cancel();}});
window.addEventListener('pagehide',()=>{clearWorkspaceOrbiting();cameraStepper.cancel();mobileIntent.cancel();cancelGalleryZip();});
matchMedia('(max-width:760px)').addEventListener('change',()=>{
 clearWorkspaceOrbiting();
 mobileIntent.cancel();
 syncMobileView();
 if(!state.selected)return;
 if(!mobile()){
  mobile3DActive=false;
  if(stage.dataset.state==='static')void choose(state.selected,{push:false,syncHistory:false,openMobile:false});
 }else{
  if(state.mobileOpen&&stage.dataset.state!=='static'){
   mobile3DActive=true;
   $('#detail').style.touchAction='none';
  }else{
   mobile3DActive=false;
   $('#detail').style.touchAction='pan-y';
   if(stage.dataset.state==='ready'||stage.dataset.state==='loading'){clearTimeout(selectionLoadingTimer);renderer?.suspend();clearDetailFailure(stage);stage.dataset.state='static';currentReady=false;}
  }
  syncMobileChrome();
 }
});
function disposeUI(){turnMedia.removeEventListener('change',syncStageTools);++selectionVersion;cancelPosterWarmup();removeResizeGuard();clearWorkspaceOrbiting();cameraStepper.cancel();cancelGalleryZip();mobileIntent.clear();phoneContinuity.stop();stagePoster.clear();wheelContinuity.stop();hover.clear();thumbnails.clear();clearTimeout(warmPosterTimer);clearTimeout(searchTimer);clearTimeout(toastTimer);guides.dispose();ui.dispose();}
let indexedResults,wheelPositions;
function wheelTargets(){
 if(indexedResults!==state.results){
  indexedResults=state.results;
  wheelPositions=indexedResults.map((asset,i)=>({id:asset.id,offset:i*SLOT}));
 }
 return wheelPositions;
}
const wheelTitle=new WheelTitle({read:()=>wheel.scrollTop,targets:wheelTargets,change:()=>renderWheel()});
window.addEventListener('pagehide',event=>{if(!event.persisted){cancelSelectedPoster?.();renderer?.suspend();wheelTitle.dispose();settler.dispose();disposeUI();}});
if(import.meta.hot)import.meta.hot.dispose(()=>{cancelSelectedPoster?.();renderer?.suspend();wheelTitle.dispose();settler.dispose();disposeUI();});
const urlAsset=assetURL;
function poster(asset,{wheel=false}={}){return urlAsset(asset.galleryPosters?.[wheel?'wheel':'detail']||asset.preview);}
function cacheDetailPoster(id,entry){
 detailPosterCache.set(id,entry);
 if(detailPosterCache.size<=DETAIL_POSTER_CACHE_LIMIT)return;
 const [oldId,old]=detailPosterCache.entries().next().value;
 old.image.onload=old.image.onerror=null;old.image.removeAttribute('src');detailPosterCache.delete(oldId);
}
function warmDetailPoster(asset,{priority='low'}={}){
 if(!asset||pilotSelectionUnavailable(asset.id)||currentPairField(asset)||asset.id===state.selected||!asset.galleryPosters?.detail||navigator.connection?.saveData)return;
 const existing=detailPosterCache.get(asset.id);
 if(existing){
  if(priority==='high'&&!existing.ready)existing.image.fetchPriority='high';
  detailPosterCache.delete(asset.id);detailPosterCache.set(asset.id,existing);
  return;
 }
 const image=document.createElement('img'),entry={image,ready:false};image.dataset.glbSha=asset.sha256?.glb||'';image.decoding='async';image.fetchPriority=priority;cacheDetailPoster(asset.id,entry);
 image.onload=()=>{Promise.resolve(image.decode?.()).then(()=>{if(detailPosterCache.get(asset.id)===entry)entry.ready=true;},()=>{});};
 image.onerror=()=>{if(detailPosterCache.get(asset.id)===entry)detailPosterCache.delete(asset.id);};image.src=poster(asset);
}
function schedulePosterWarmup(delay=120){
 clearTimeout(warmPosterTimer);
 if(!currentReady||!thumbnails.visibleSettled()||mobile()||document.hidden||settler.state!=='idle'||!wheel.clientHeight||navigator.connection?.saveData||['slow-2g','2g','3g'].includes(navigator.connection?.effectiveType))return;
 warmPosterTimer=setTimeout(warmDetailPosters,delay);
}
function warmDetailPosters(){
 if(!currentReady||!thumbnails.visibleSettled()||mobile()||document.hidden||settler.state!=='idle'||!wheel.clientHeight||navigator.connection?.saveData||['slow-2g','2g','3g'].includes(navigator.connection?.effectiveType))return;
 const centerIndex=wheel.scrollTop/SLOT,half=Math.ceil(wheel.clientHeight/(SLOT*2))+1;
 const start=Math.max(0,Math.floor(centerIndex-half)),end=Math.min(state.results.length-1,Math.ceil(centerIndex+half));
 const ranked=[];
 for(let i=start;i<=end;i++)ranked.push({asset:state.results[i],dist:Math.abs(i-centerIndex)});
 ranked.sort((a,b)=>a.dist-b.dist);
 const nearby=ranked.map(item=>item.asset).filter(asset=>asset.id!==state.selected&&!pilotSelectionUnavailable(asset.id)&&!currentPairField(asset)).slice(0,2);
 const nearbyIds=new Set(nearby.map(asset=>asset.id));
 for(const [id,entry] of detailPosterCache)if(!entry.ready&&!nearbyIds.has(id)){entry.image.onload=entry.image.onerror=null;entry.image.removeAttribute('src');detailPosterCache.delete(id);}
 for(const asset of nearby)warmDetailPoster(asset,{priority:'low'});
}
function cancelPosterWarmup(keepId=null){
 clearTimeout(warmPosterTimer);
 for(const [id,entry] of detailPosterCache)if(!entry.ready&&id!==keepId){entry.image.onload=entry.image.onerror=null;entry.image.removeAttribute('src');detailPosterCache.delete(id);}
}
function toast(message,{actionLabel=null,onAction=null,duration=2800}={}){
 const host=$('#toast'),msg=$('#toast-message'),btn=$('#toast-action');
 const wasVisible=host.classList.contains('visible');
 msg.textContent=message;
 if(wasVisible)animateOneShot(msg,'toast-swap',[{opacity:.4},{opacity:1}],{duration:reduced()?MOTION.reducedFade:120,easing:MOTION.easeStandard});
 if(actionLabel&&onAction){btn.textContent=actionLabel;btn.hidden=false;btn.onclick=event=>{host.classList.remove('visible');onAction(event);};}
 else{btn.hidden=true;btn.onclick=null;}
 host.classList.add('visible');clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>host.classList.remove('visible'),actionLabel?4500:duration);
}
function syncStageTools(){
 const tools=$('#stage-tools');
 const hideMobileTools=mobile()&&!mobile3DActive;
 const turn=$('#auto-turn');if(turn){turn.hidden=mobile()||reduced()||!currentReady;turn.disabled=!currentReady;turn.setAttribute('aria-pressed',String(renderer?.autoTurn!==false));}
 tools.hidden=hideMobileTools||!state.selected;
 $('#wireframe').disabled=!currentReady;
 const showReset=Boolean(currentReady&&renderer?.dirty);
 $('#reset').disabled=!showReset;
 if(typeof animatePresence==='function')animatePresence($('#reset'),showReset,{id:'stage-reset',enterY:0,exitY:0,enterScale:.92,enterDuration:150,exitDuration:110,reduced:reduced()});
 else $('#reset').hidden=!showReset;
 const metricAvailable=Boolean(currentReady&&renderer?.detail?.metric?.available);
 $('#compare').hidden=!metricAvailable;
 $('#compare').disabled=!metricAvailable;
}
function syncMobileChrome(){
 const isPhone=mobile();
 $('#mobile-interact').hidden=!isPhone||!mobile3DActive;
 $('#mobile-interact').textContent=t('Exit 3D','退出 3D');
 const showEnter=isPhone&&!mobile3DActive&&Boolean(state.selected)&&stage.dataset.state==='static';
 animatePresence(stageEnter3D,showEnter,{id:'stage-enter-3d',enterY:6,exitY:4,reduced:reduced()});
 if(showEnter&&!stageEnter3D.disabled)stageEnter3D.querySelector('[data-en]').textContent=t('Inspect in 3D','进入 3D 查看');
 const idx=state.results.findIndex(a=>a.id===state.selected);
 const stepper=$('#mobile-stepper');
 const showStepper=isPhone&&state.mobileOpen&&idx>=0&&state.results.length>1;
 stepper.hidden=!showStepper;
 if(showStepper){
  const posEl=$('#mobile-position'),nextPos=`${idx+1} / ${state.results.length}`;
  if(posEl.textContent&&posEl.textContent!==nextPos)animateOneShot(posEl,'pos-swap',[{opacity:.4},{opacity:1}],{duration:reduced()?MOTION.reducedFade:120,easing:MOTION.easeStandard});
  posEl.textContent=nextPos;
  $('#mobile-prev').disabled=idx<=0;
  $('#mobile-next').disabled=idx>=state.results.length-1;
  const prevAsset=state.results[idx-1],nextAsset=state.results[idx+1];
  const prevName=prevAsset&&(pilotSelectionUnavailable(prevAsset.id)?neutralPilotName():short(prevAsset)),nextName=nextAsset&&(pilotSelectionUnavailable(nextAsset.id)?neutralPilotName():short(nextAsset));
  $('#mobile-prev').ariaLabel=prevAsset?t(`Previous model: ${prevName}`,`上一个模型：${prevName}`):t('Previous model','上一个模型');
  $('#mobile-next').ariaLabel=nextAsset?t(`Next model: ${nextName}`,`下一个模型：${nextName}`):t('Next model','下一个模型');
 }
 syncStageTools();
}
function updateComparisonLabel(kind){
 const label=$('#comparison-label');
 label.dataset.kind=kind||'';
 if(compareError){label.dataset.state='error';label.textContent=t('Could not load scale reference. Try again.','参照加载失败，请重试。');return;}
 if(compareLoadKind){label.dataset.state='loading';label.textContent=t('Loading scale reference…','正在载入尺寸参照…');return;}
 label.dataset.state='ready';
 if(kind)label.textContent=comparisonText(kind,state.lang,sample.find(asset=>asset.id===state.selected));
}
function syncSortDisplay(){
 const select=$('#sort-select'),display=$('#sort-display');
 if(!select||!display)return;
 const active=select.selectedOptions?.[0]||[...select.children].find(o=>o.value===select.value);
 display.textContent=active?.textContent||'';
}
function renderSortOptions(){
 const select=$('#sort-select');if(!select)return;
 const current=state.sort==='triangles'?'triangles-asc':state.sort;
 select.replaceChildren();
 for(const [id,en,zh] of [
  ['curated','Curated','精选'],
  ['name','Name A–Z','名称 A–Z'],
  ['name-desc','Name Z–A','名称 Z–A'],
  ['triangles-asc','Triangles ↑','面数少到多'],
  ['triangles-desc','Triangles ↓','面数多到少'],
 ]){
  const option=document.createElement('option');
  option.value=id;option.textContent=t(en,zh);
  select.append(option);
 }
 select.value=current;
 select.ariaLabel=t('Sort models','模型排序');
 syncSortDisplay();
}
function syncLoadingCopy(){
 if(!stageNoticeKind)return;
 const messages={
  preparing:t('Preparing preview…','正在准备预览…'),
  loading3d:t('Loading 3D…','载入 3D 中…'),
  previewUnavailableLoading:t('Loading 3D…','载入 3D 中…'),
  previewUnavailableStatic:t('Tap below to inspect in 3D','点击下方进入 3D 查看'),
  previewAnd3dUnavailable:t('Preview and 3D unavailable. Please retry.','预览图与 3D 暂不可用，请重试。'),
  staticFallback:t('3D unavailable here · showing rendered preview','当前无法加载 3D，已展示渲染预览'),
  pilotReleaseUnavailable:t('The selected model version is unavailable. Refresh to try again.','当前模型版本暂不可用，请刷新后重试。'),
  integrityFailed:t('File check failed. Preview and downloads are paused to avoid corrupted files — please retry.','文件校验未通过，为避免下到损坏文件已暂停预览与下载，请重试。'),
 };
 const pill=$('#loading');
 pill.textContent=messages[stageNoticeKind]||'';
 pill.dataset.tone=['previewAnd3dUnavailable','staticFallback','integrityFailed','pilotReleaseUnavailable'].includes(stageNoticeKind)?'alert':'quiet';
}
function setStageNotice(kind){
 const prev=stageNoticeKind;
 stageNoticeKind=kind;
 const pill=$('#loading');
 if(!kind){
  if(prev){
   animatePresence(pill,false,{id:'stage-loading',exitY:2,reduced:reduced(),onHidden:()=>{if(!stageNoticeKind){pill.textContent='';delete pill.dataset.tone;}}});
  }else if(!mobilePendingCopy.isConnected){
   pill.textContent='';
   delete pill.dataset.tone;
   animatePresence(pill,false,{id:'stage-loading',immediate:true});
  }
  return;
 }
 syncLoadingCopy();
 animatePresence(pill,true,{id:'stage-loading',enterY:3,reduced:reduced()});
}
function syncMissingBanner(){
 const banner=$('#missing-banner');
 if(!banner||banner.hidden)return;
 const id=banner.dataset.missingId||'';
 $('#missing-text').textContent=t(`Couldn’t find model “${id}”. Showing a featured model instead.`,`未找到模型「${id}」，已为你展示推荐模型。`);
 $('#missing-close').ariaLabel=t('Dismiss notice','关闭提示');
}
function updateSearchClear(){
 const input=$('#search'),clearBtn=$('#search-clear');
 animatePresence(clearBtn,Boolean(input.value),{id:'search-clear',enterY:0,exitY:0,enterScale:.82,enterDuration:140,exitDuration:110,reduced:reduced()});
 clearBtn.ariaLabel=t('Clear search','清除搜索词');
}
function translate(){
 $('#gallery-github').ariaLabel=t('GitHub repository (opens in a new tab)','GitHub 代码仓库（在新标签页打开）');
 document.documentElement.lang=state.lang==='zh'?'zh-CN':'en';
 document.title=t('All models | Lowpoly Vault','全部模型 | Lowpoly Vault');
 for(const link of all('[data-gallery-route]'))link.href=new URL((state.lang==='zh'?'zh-CN/':'')+(link.dataset.galleryRoute==='home'?'':'about/'),siteRoot).href;
 all('[data-en]').forEach(el=>el.textContent=el.dataset[state.lang]);
 if(stageEnter3D.getAttribute('aria-busy')==='true'){const l=stageEnter3D.querySelector('[data-en]');if(l)l.textContent=t('Loading 3D…','正在载入 3D…');}
 if($('#download-zip').getAttribute('aria-busy')==='true'){const l=$('#download-zip').querySelector('[data-en]');if(l)l.textContent=t('Preparing ZIP…','正在打包 ZIP…');}
 $('#language').textContent=state.lang==='zh'?'EN':'中文';
 $('#language').ariaLabel=state.lang==='zh'?'Switch to English':'切换为简体中文';
 const totalCount=sample.length.toLocaleString(state.lang==='zh'?'zh-CN':'en-US');
 $('#search').placeholder=t(`Search ${totalCount} models…`,`搜索 ${totalCount} 件展品…`);
 $('#search').ariaLabel=t('Search models','搜索模型');
 wheel.ariaLabel=t('Models','模型列表');
 $('#info').ariaLabel=t('Specimen notes','标本说明');
 $('#info').title=t('Specimen notes','标本说明');
 $('#info-close').ariaLabel=t('Close specimen notes','关闭标本说明');
 $('#more-actions').ariaLabel=t('More download & share options','更多下载与分享选项');
 $('#more-actions').title=t('More options','更多选项');
 $('#detail').ariaLabel=t('3D model. Drag to rotate, scroll or plus/minus to zoom, arrow keys to rotate, Home or R to reset.','3D 模型。拖动旋转，滚轮或加减键缩放，方向键旋转，按 Home 或 R 重置视角。');
 $('#filters').setAttribute('aria-label',t('Filters','筛选'));
 $('#filter-close').setAttribute('aria-label',t('Close filters','关闭筛选'));
 $('#info-content').setAttribute('aria-label',t('Specimen notes and sources','标本说明与来源'));
 renderSortOptions();
 updateSearchClear();
 syncMobileChrome();
 syncLoadingCopy();
 syncMissingBanner();
 if((renderer?.comparison||compareLoadKind||compareError)&&!$('#comparison-label').hidden)updateComparisonLabel($('#comparison-label').dataset.kind);
}
function facetLabels(){return {worlds:t('World','世界主题'),collection:t('Collection','合集'),triangleMax:t('Maximum triangles','三角面数上限'),packs:t('Collections','精选合集'),category:t('Category','分类'),triangleBand:t('Triangles','三角面数')};}
function valueLabel(group,id){
 if(group==='worlds'||group==='collection')return worldLabels[id]?.[state.lang]||id;
 if(group==='triangleMax')return t(`Up to ${Number(id).toLocaleString('en-US')}`,`${Number(id).toLocaleString('zh-CN')} 以下`);
 if(group==='category')return categoryLabel(id,state.lang);
 if(group==='packs')return curatedPackLabel(id,state.lang,packLabels);
 return {under5k:t('Up to 5,000','5,000 以下'),'5to10k':t('5,001 – 10,000','5,001 – 10,000'),over10k:t('Over 10,000','10,000 以上')}[id]||id;
}
function measure(){
 const h=wheel.clientHeight,count=state.results.length;
 if(!h)return measuredPad;
 if(h===measuredHeight&&count===measuredCount)return measuredPad;
 measuredHeight=h;measuredCount=count;
 const pad=measuredPad=Math.max(0,h/2-SLOT/2);
 slots.style.height=`${count*SLOT+pad*2}px`;slots.style.setProperty('--pad',pad+'px');
 return pad;
}
const hover=new HoverIntent({
 hit:point=>{const row=hoverRowAt(document,wheel,slots,point);return row&&!pilotSelectionUnavailable(row.dataset.id)?row:null;},
 enabled:()=>!document.hidden&&!reduced()&&!wheelContinuity.active&&matchMedia('(hover:hover) and (pointer:fine)').matches,
 ready:()=>currentReady&&!!renderer&&thumbnails.visibleSettled(), idle:()=>settler.state==='idle',
 painted:()=>renderer?.playbackState?.().detail?renderer.stats.detailPaintSerial??0:null,
 create:row=>{
  const asset=state.results.find(asset=>asset.id===row.dataset.id),host=row.querySelector('.slot-image');
  if(asset&&typeof warmDetailPoster==='function')warmDetailPoster(asset);
  const spec=asset.wheelSpec;
  const outline=spec?.hoverPointsHash&&!spec.floorPoints?new AbortController():null;
  let table;
  const mountTable=()=>{
   table=new HoverTurntable(host,spec,{reduced});
   if(renderer.hover)renderer.hover.effect=table;
  };
  return {
   prepare(){
    const preview=renderer.preview(asset,host);
    if(!outline){mountTable();return preview;}
    const points=loadHoverPoints(spec,outline.signal).then(()=>{
     if(!outline.signal.aborted)mountTable();
    });
    return Promise.all([preview,points]).then(([ready])=>ready);
   },
   ready:()=>table.ready(),reveal:()=>renderer.revealHover(),animate:()=>renderer.animateHover(),
   stop:()=>{outline?.abort();table?.stop();renderer?.stopHover();}
  };
 }
});
function stopHover(event){if(event){if(!hover.clearFromPointer(event))return;}else hover.clear();renderer?.stopHover();}
document.addEventListener('pointermove',event=>hover.pointer(event),{passive:true});
document.addEventListener('pointerdown',event=>{if(event.pointerType==='touch')stopHover(event);},{passive:true});
document.documentElement.addEventListener('pointerleave',stopHover);
window.addEventListener('pointercancel',stopHover);
document.addEventListener('visibilitychange',()=>{
 stopHover();
 if(document.hidden){cancelPosterWarmup();thumbnails.clear();}
 else renderWheel();
});
window.addEventListener('pagehide',stopHover);
matchMedia('(hover:hover) and (pointer:fine)').addEventListener('change',stopHover);
function syncJumpCurrent(){
 const jump=$('#jump-current');
 if(!jump)return;
 const idx=state.results.findIndex(a=>a.id===state.selected);
 const wheelHeight=measuredHeight>0?measuredHeight:wheel.clientHeight;
 if(idx<0||!wheelHeight){
  jumpVisible=false;
  animatePresence(jump,false,{id:'jump-current',immediate:true});
  return;
 }
 const viewTop=collectionScroll;
 const top=measuredPad+idx*SLOT,bottom=top+SLOT,viewBottom=viewTop+wheelHeight;
 // Hysteresis band (show when >28px outside, hide when within 8px inside) eliminates micro-scroll flicker.
 const nextVisible=jumpVisible
  ?(bottom<viewTop+8||top>viewBottom-8)
  :(bottom<viewTop-28||top>viewBottom+28);
 if(nextVisible!==jumpVisible){
  jumpVisible=nextVisible;
  animatePresence(jump,nextVisible,{id:'jump-current',enterY:6,exitY:4,reduced:reduced()});
 }
}
function renderWheel(){
 // Hidden mobile collection geometry is zero. Keep its measured rows and scroll
 // intact until it is visible again; never virtualize against display:none.
 if(!wheel.clientHeight||document.hidden)return;
 collectionScroll=wheel.scrollTop;
 const wheelHeight=wheel.clientHeight;
 const pad=measure(),position=wheel.scrollTop;const half=wheelHeight/(SLOT*2);const range=new Set();state.center=settler.nearest(position)?.id||null;const browseId=wheelTitle.update();const centerIndex=position/SLOT;for(let i=Math.max(0,Math.floor(centerIndex-half)-3);i<=Math.min(state.results.length-1,Math.ceil(centerIndex+half)+3);i++)range.add(i);
 const keyIndex=state.results.findIndex(a=>a.id===state.keyboard);if(keyIndex>=0)range.add(keyIndex);
 const existing=new Map([...slots.children].map(el=>[el.dataset.id,el]));
 const rendered=[];
 for(const i of [...range].sort((a,b)=>a-b)){
  const asset=state.results[i];let row=existing.get(asset.id);
  if(!row){row=document.createElement('div');row.className='slot';row.dataset.id=asset.id;row.id='option-'+asset.id;row.role='option';row.innerHTML='<div class="slot-motion"><span class="slot-marker" aria-hidden="true"></span><div class="slot-image"><img alt="" draggable="false">'+thumbnailPlaceholderMarkup()+'</div><div class="slot-copy"><strong></strong><small></small><div class="current"></div></div></div>';
   row._parts={strong:row.querySelector('strong'),small:row.querySelector('small'),cur:row.querySelector('.current'),img:row.querySelector('img')};
   row.addEventListener('pointerdown',()=>{if(!mobile())warmDetailPoster(asset,{priority:'high'});},{passive:true});
   row.addEventListener('click',event=>choose(asset.id,{center:true,selectionPointer:explicitSelectionPointer(event)}));
   slots.append(row);
  }
  const parts=row._parts||(row._parts={strong:row.querySelector('strong'),small:row.querySelector('small'),cur:row.querySelector('.current'),img:row.querySelector('img')});
  existing.delete(asset.id);
  const nextTop=`${pad+i*SLOT}px`;if(row.style.top!==nextTop)row.style.top=nextTop;
  const browseStr=String(asset.id===browseId);if(row.dataset.browseCenter!==browseStr)row.dataset.browseCenter=browseStr;
  if(row.dataset.nameVisible!=='true')row.dataset.nameVisible='true';
  const keyStr=String(asset.id===state.keyboard);if(row.dataset.keyboardActive!==keyStr)row.dataset.keyboardActive=keyStr;
  const unavailable=pilotSelectionUnavailable(asset.id);
  const label=unavailable?neutralPilotName():(asset.name[state.lang]||asset.name.en);if(row.getAttribute('aria-label')!==label)row.setAttribute('aria-label',label);
  const selStr=String(state.selected===asset.id);if(row.getAttribute('aria-selected')!==selStr)row.setAttribute('aria-selected',selStr);
  const posStr=String(i+1);if(row.getAttribute('aria-posinset')!==posStr)row.setAttribute('aria-posinset',posStr);
  const sizeStr=String(state.results.length);if(row.getAttribute('aria-setsize')!==sizeStr)row.setAttribute('aria-setsize',sizeStr);
  const shortName=unavailable?neutralPilotName():short(asset);if(parts.strong.textContent!==shortName)parts.strong.textContent=shortName;
  const meta=unavailable?'':galleryCategoryLabel(asset.category,state.lang);if(parts.small.textContent!==meta)parts.small.textContent=meta;
  if(parts.cur.textContent!=='')parts.cur.textContent='';
  const d=(i*SLOT-position)/SLOT,s=reduced()?1:.58+.42*Math.exp(-.65*d*d);row.querySelector('.slot-image').style.transform=`translateX(0px) scale(${s})`;row.querySelector('.slot-image').style.opacity=String(reduced()?1:Math.max(.55,1-.1*Math.abs(d)));
  const rowTop=pad+i*SLOT;
  if(rowTop+SLOT>position&&rowTop<position+wheelHeight)rendered.push({row,index:i,img:parts.img});
 }
 for(const row of existing.values()){if(row===hover.row)hover.pause();row.remove();}
 if(keyIndex>=0&&$('#option-'+state.keyboard))wheel.setAttribute('aria-activedescendant','option-'+state.keyboard);else wheel.removeAttribute('aria-activedescendant');
 // Pure geometric visibility eliminates write-then-read getBoundingClientRect reflow during scroll.
 const visible=rendered.sort((a,b)=>Math.abs(a.index-centerIndex)-Math.abs(b.index-centerIndex));
 thumbnails.update(visible.filter(({index})=>!pilotSelectionUnavailable(state.results[index].id)).map(({img,index})=>({image:img,url:poster(state.results[index],{wheel:true}),fallback:urlAsset(state.results[index].preview)})));
 if(!thumbnails.visibleSettled())hover.pause();
 synchronizeThumbnailPlaceholders(all('.thumbnail-placeholder-cube'));
 schedulePosterWarmup(120);
 $('.wheel-wrap').dataset.empty=String(!state.results.length);
 const empty=$('#empty-state');empty.hidden=!!state.results.length;wheel.tabIndex=state.results.length?0:-1;$('#empty-message').textContent=t('No models match these conditions.','没有符合这些条件的模型。');
 syncJumpCurrent();
 guides.update();
}
const settler=new WheelSettler({read:()=>wheel.scrollTop,write:value=>{setWheelPosition(value);renderWheel();},targets:wheelTargets,center:id=>{state.center=id;},settled:()=>{hover.refresh();schedulePosterWarmup();},reduced});
wheel.addEventListener('scroll',()=>{if(!wheel.clientHeight||restoringHistory)return;collectionScroll=wheel.scrollTop;if(programmaticPosition!==null&&Math.abs(wheel.scrollTop-programmaticPosition)<1){programmaticPosition=null;if(!wheelContinuity.active)renderWheel();saveCurrentHistory();return;}programmaticPosition=null;phoneContinuity.stop();wheelContinuity.stop();cancelPosterWarmup();hover.scroll();settler.scrolled();renderWheel();saveCurrentHistory();},{passive:true});
wheel.addEventListener('wheel',event=>{hasBrowsed=true;cancelPosterWarmup();hover.wheelInput(event);settler.input(true);},{passive:true});wheel.addEventListener('pointerdown',event=>{hasBrowsed=true;if(event.pointerType==='touch')stopHover(event);else if(hover.row!==event.target?.closest?.('.slot'))hover.pause();settler.pointerDown();},{passive:true});window.addEventListener('pointerup',()=>{if(settler.pressed)settler.pointerUp();},{passive:true});window.addEventListener('pointercancel',()=>{if(settler.pressed)settler.pointerUp();},{passive:true});wheel.addEventListener('touchstart',event=>{hasBrowsed=true;stopHover(event);settler.input();},{passive:true});
wheel.addEventListener('keydown',event=>{
 if(event.ctrlKey||event.metaKey||event.altKey)return;const keys=['ArrowUp','ArrowDown','Home','End','PageUp','PageDown','Enter',' '];if(!keys.includes(event.key))return;hasBrowsed=true;event.preventDefault();stopHover();settler.stop();let index=Math.max(0,state.results.findIndex(a=>a.id===state.keyboard));
 if(event.key==='Enter'||event.key===' '){if(state.results[index])choose(state.results[index].id,{center:true});return;}
 phoneContinuity.stop();wheelContinuity.stop();
 if(event.key==='Home')index=0;else if(event.key==='End')index=state.results.length-1;else index+=({ArrowUp:-1,ArrowDown:1,PageUp:-Math.max(1,Math.floor(wheel.clientHeight/SLOT)),PageDown:Math.max(1,Math.floor(wheel.clientHeight/SLOT))})[event.key];index=Math.max(0,Math.min(state.results.length-1,index));if(!state.results[index])return;state.keyboard=state.results[index].id;
 setWheelPosition(index*SLOT);renderWheel();settler.stop();saveCurrentHistory();
});
function activeFacetEntries(){return Object.entries(state.facets).flatMap(([group,values])=>values.map(id=>({group,id,label:valueLabel(group,id)})));}
function renderSummary({animate=false}={}){
 const locale=state.lang==='zh'?'zh-CN':'en-US';
 const active=activeFacetEntries();
 const countText=state.results.length.toLocaleString(locale);
 const resultsEl=$('#results'),nextResults=active.length?t(`${countText}`,`${countText} 件`):t(`${countText} models`,`${countText} 件展品`);
 const resultsChanged=resultsEl.textContent&&resultsEl.textContent!==nextResults;
 resultsEl.textContent=nextResults;
 if(animate&&resultsChanged)animateOneShot(resultsEl,'results-swap',[{opacity:.45},{opacity:1}],{duration:reduced()?MOTION.reducedFade:120,easing:MOTION.easeStandard});
 const badge=$('#filter-count');
 badge.textContent=active.length?String(active.length):'';
 if(animate&&active.length!==lastFilterBadgeCount&&active.length>0&&!reduced()){
  animateOneShot(badge,'badge-pop',[{transform:'scale(0.82)',opacity:.6},{transform:'scale(1)',opacity:1}],{duration:MOTION.fast,easing:MOTION.easeStandard});
 }
 lastFilterBadgeCount=active.length;
 ui.renderChips(active,{
  animate,
  onMore:openFilters,
  onRemove:({group,id},event)=>{state.facets[group]=state.facets[group].filter(v=>v!==id);applyResults(true,{animate:ui.pointer(event)});},
  onClearAll:event=>{state.facets=emptyFacets();applyResults(true,{animate:ui.pointer(event)});},
 });
 const summaryEl=$('.summary');
 if(summaryEl)summaryEl.hidden=!(hasActiveCriteria()||state.sort!=='curated');
 const excluded=Boolean(state.selected&&!state.results.some(a=>a.id===state.selected));
 animatePresence($('#excluded'),excluded,{id:'excluded',enterY:-4,exitY:-3,reduced:reduced()});
 $('#excluded-first').hidden=!excluded||!state.results.length;
 $('#excluded-clear').hidden=!excluded;
 syncMobileChrome();
}
function showEmptyWorkspace(){
 clearDetailFailure(stage);++selectionVersion;cancelSelectedPoster?.();cancelPosterWarmup();clearTimeout(selectionLoadingTimer);
 clearWorkspaceOrbiting();
 cameraStepper.cancel();
 cancelGalleryZip();integrityBlocked=false;
 state.selected=null;state.keyboard=null;currentReady=false;mobile3DActive=false;
 renderer?.suspend();stagePoster.clear();closeInfo();closeMore();
 $('.heading').hidden=true;$('.detail-media').hidden=true;$('.workspace-bottom').hidden=true;animatePresence($('#comparison-label'),false,{id:'compare-label',immediate:true});
 animatePresence($('#workspace-empty'),true,{id:'workspace-empty',enterY:6,reduced:reduced()});
 syncMobileChrome();
}
function showModelWorkspace(){
 $('.heading').hidden=false;$('.detail-media').hidden=false;$('.workspace-bottom').hidden=false;
 animatePresence($('#workspace-empty'),false,{id:'workspace-empty',immediate:true});
}
function applyResults(push=false,{animate=false,autoSelectIfExcluded=false,autoSelectFirst=false,returnToSelectedOnSearchClear=false}={}){
 state.page=0;
 const previousCount=state.results.length,focusedEmpty=$('#empty-state').contains(document.activeElement);
 const returnToId=returnToSelectedOnSearchClear&&state.selected&&state.results.some(a=>a.id===state.selected)?state.selected:null;
 phoneContinuity.stop();stopHover();settler.stop();
 wheelContinuity.update(()=>{
  wheelTitle.reset();state.results=compute();
  const selectedIndex=returnToId?state.results.findIndex(a=>a.id===returnToId):-1;
  state.keyboard=selectedIndex>=0?returnToId:state.results[0]?.id||null;state.center=state.keyboard;
  // Expanding a filtered virtual list must measure the new extent first,
  // otherwise the browser clamps the elected row's scroll to the old range.
  if(selectedIndex>=0)measure();
  setWheelPosition(selectedIndex>=0?selectedIndex*SLOT:0);renderSummary({animate});renderWheel();settler.stop();
 },{keyboard:!animate});
 if((!state.results.length||!wheel.animate)&&shouldAnimateBoundary(previousCount,state.results.length,animate)){
  const target=state.results.length?$('#option-'+state.results[0].id):$('#empty-state');
  if(target)ui.reveal(target,{animate:true,duration:180});
 }
 if(focusedEmpty&&state.results.length)wheel.focus({preventScroll:true});
 if(ui.filter.open)renderFilters();
 const excluded=!state.results.some(a=>a.id===state.selected);
 if(!state.results.length&&!state.selected){showEmptyWorkspace();}
 else if(state.results.length&&(autoSelectFirst||!state.selected||(autoSelectIfExcluded&&excluded))){
  void choose(state.results[0].id,{push,openMobile:false,center:true});
  return;
 }
 if(push)pushHistory();else saveCurrentHistory();
}
function clearSearchAndFilters(event){
 clearTimeout(searchTimer);state.query='';$('#search').value='';updateSearchClear();state.facets=emptyFacets();
 applyResults(true,{animate:ui.pointer(event),autoSelectIfExcluded:true});
}
$('#empty-filters').onclick=openFilters;
$('#empty-clear').onclick=clearSearchAndFilters;
$('#workspace-empty-clear').onclick=clearSearchAndFilters;
$('#excluded-first').onclick=()=>{if(state.results[0])void choose(state.results[0].id,{push:true,center:true});};
$('#excluded-clear').onclick=event=>{
 if(Object.values(state.facets).some(v=>v.length)){state.facets=emptyFacets();applyResults(true,{animate:ui.pointer(event)});}
 else clearSearchAndFilters(event);
};
$('#jump-current').onclick=()=>{if(state.selected)settler.centerOn(state.selected);};
function assetSummaryLine(asset){
 const cat=galleryCategoryLabel(asset.category,state.lang);
 if(state.lang==='zh'){
  const enName=(typeof asset.name==='string'?asset.name:asset.name?.en||'').trim();
  const display=short(asset);
  if(enName&&enName.length<=34&&!display.toLowerCase().includes(enName.toLowerCase())&&!/teaching|specimen|stylized|form|study$/i.test(enName)){
   return `${cat} · ${enName}`;
  }
 }
 return cat;
}
function infoContent(asset){
 const c=$('#info-content');c.replaceChildren();
 const heading=document.createElement('h2');heading.textContent=short(asset);c.append(heading);
 // 1. What is this model? Put description first so users understand the subject immediately.
 const desc=asset.reconstruction_notes?.[state.lang]||asset.description?.[state.lang];
 if(desc){const p=document.createElement('p');p.className='info-description';p.textContent=desc;c.append(p);}
 // 2. Dimensions & concise artistic-scale disclaimer tucked right beneath.
 const dimBlock=document.createElement('div');dimBlock.className='info-dimensions';
 const dimLine=document.createElement('p');dimLine.textContent=dimensionDetails(asset,state.lang);dimBlock.append(dimLine);
 const noteLine=document.createElement('p');noteLine.className='info-note';noteLine.textContent=dimensionNote(state.lang,asset);dimBlock.append(noteLine);
 c.append(dimBlock);
 // 3. Scientific scope (only if present and distinct from description).
 const scope=asset.scientific_scope?.[state.lang];
 if(scope&&scope!==desc&&!(desc&&desc.includes(scope))){
  const scopeTitle=document.createElement('h3');scopeTitle.textContent=t('Scientific scope','科学说明');c.append(scopeTitle);
  const p=document.createElement('p');p.textContent=scope;c.append(p);
 }
 // 4. Reference sources (only render heading when actual links exist).
 const validSources=(asset.sources||[]).filter(source=>/^https?:/.test(source.url||''));
 if(validSources.length){
  const srcTitle=document.createElement('h3');srcTitle.textContent=t('Sources','参考来源');c.append(srcTitle);
  const list=document.createElement('ul');list.className='info-sources';
  for(const source of validSources){
   const li=document.createElement('li'),a=document.createElement('a');
   a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=`${source.title||source.id||source.url} ↗`;
   li.append(a);list.append(li);
  }
  c.append(list);
 }
 // 5. Utility links (standalone page, GitHub source, credits download).
 const links=document.createElement('div');links.className='info-links';
 const page=document.createElement('a');page.href=detailHref(asset.id,state.lang);page.textContent=t('Open standalone model page →','打开独立详情页 →');links.append(page);
 const edition=museumEditionHref(asset.id,state.lang,siteRoot.pathname);
 if(edition){const link=document.createElement('a');link.href=edition;link.textContent=t('Museum animation edition','博物馆动画版');links.append(link);}
 const source=document.createElement('a');source.href=asset.source_url;source.target='_blank';source.rel='noopener noreferrer';source.textContent=t('Source repository ↗','GitHub 源码仓库 ↗');links.append(source);
 if(asset.downloads?.credits){
  const link=document.createElement('a');link.href=urlAsset(asset.downloads.credits);link.download='';link.textContent=t('Download attribution text','下载署名文本');links.append(link);
 }
 c.append(links);
 c.scrollTop=0;ui.updateOverflow();
}
function updateSelectedPosterFrame(){
 const image=$('#detail-poster'),asset=sample.find(a=>a.id===state.selected);
 if(!image||image.dataset.modelId!==asset?.id)return;
 const frame=image.dataset.source==='canonical'&&validDetailPresentation(asset.detailPresentation)
  ?detailScreenFrame($('#detail').getBoundingClientRect(),{width:innerWidth,height:innerHeight},Math.min(devicePixelRatio||1,1.75)):null;
 if(frame){image.style.transformOrigin='0 0';image.style.transform=`matrix(${frame.css_matrix.join(',')})`;image.dataset.presentationFrame='native-viewport-v2';}
 else{image.style.removeProperty('transform-origin');image.style.removeProperty('transform');delete image.dataset.presentationFrame;}
}
const detailHeadingLayout=createDetailHeadingLayout({heading:$('.workspace .heading'),title:$('#title'),stage:$('#detail'),footer:$('.workspace-bottom'),button:$('#mobile-interact'),tools:$('.workspace-bottom .tools'),download:$('.workspace-bottom .download-card'),isMobile:mobile});
document.fonts?.ready.then(()=>detailHeadingLayout.refresh());
function selectPoster(asset,version,source,{beforeCanonicalVisible,desktopCanonical=false}={}){
 cancelSelectedPoster?.();
 const isPhone=mobile(),previous=$('#detail-poster'),expectedHref=new URL(poster(asset),location.href).href,cachedWarm=detailPosterCache.get(asset.id);
 const warmed=cachedWarm?.ready&&cachedWarm.image.complete&&cachedWarm.image.naturalWidth>0&&cachedWarm.image.dataset.glbSha===asset.sha256?.glb&&cachedWarm.image.currentSrc===expectedHref?cachedWarm:null;
 const inFlightWarm=!warmed&&cachedWarm&&!cachedWarm.ready&&cachedWarm.image.complete===false&&cachedWarm.image.dataset.glbSha===(asset.sha256?.glb||'')&&new URL(cachedWarm.image.src||'',location.href).href===expectedHref?cachedWarm:null;
 const sameDecoded=!!(previous&&previous.dataset.modelId===asset.id&&previous.dataset.glbSha===asset.sha256?.glb&&previous.dataset.source==='canonical'&&previous.dataset.state==='ready'&&previous.complete&&previous.naturalWidth>0&&previous.currentSrc===expectedHref);
 const image=sameDecoded?previous:warmed?.ready?warmed.image:inFlightWarm?inFlightWarm.image:document.createElement('img');
 if(sameDecoded)stagePoster.clear();
 const bridge=sameDecoded?null:stagePoster.prepare(asset.id,warmed?.ready&&!isPhone?null:source,asset);
 if(cachedWarm&&cachedWarm.image!==image){cachedWarm.image.onload=cachedWarm.image.onerror=null;cachedWarm.image.removeAttribute('src');}
 detailPosterCache.delete(asset.id);resetRetiredDetailRaster(image);delete image.dataset.agxCaptureKey;delete image.dataset.agxPairState;image.id='detail-poster';image.alt=asset.name[state.lang]||asset.name.en;image.dataset.modelId=asset.id;image.dataset.glbSha=asset.sha256?.glb||'';image.dataset.state=sameDecoded?'ready':'loading';image.dataset.source='canonical';image.style.visibility=sameDecoded?'visible':'hidden';image.style.removeProperty('opacity');image.style.removeProperty('transition');image.decoding='async';image.fetchPriority='high';
 const active=()=>version===selectionVersion&&state.selected===asset.id&&$('#detail-poster')===image&&image.dataset.state!=='invalid-version';
 let frame=0,settled=false,revealing=false,resolveReady,fadeAnim=null;
 const ready=new Promise(resolve=>resolveReady=resolve);
 const finish=value=>{if(settled)return;settled=true;if(fadeAnim){try{fadeAnim.cancel();}catch{}fadeAnim=null;}if(frame)cancelAnimationFrame(frame);frame=0;resolveReady(value);};
 cancelSelectedPoster=()=>finish(false);
 const reveal=()=>{
  if(!active()){finish(false);return;}if(revealing)return;revealing=true;clearMobilePendingCopy();updateSelectedPosterFrame();image.dataset.state='ready';image.classList.toggle('ready',currentReady);
  if(desktopCanonical&&!bridge&&(!image.complete||!image.naturalWidth||!image.naturalHeight||image.currentSrc!==expectedHref)){image.onerror();return;}
  const painted=phase=>{frame=0;if(!active()){finish(false);return;}if(phase===0){frame=requestAnimationFrame(()=>painted(1));return;}finish(true);};
  const acknowledge=()=>{if(!settled)frame=requestAnimationFrame(()=>painted(0));};
  if(bridge)Promise.resolve().then(()=>active()&&stagePoster.reveal(image)).then(acknowledge);
  else{
   if(desktopCanonical){image.classList.remove('ready');image.style.transition='none';image.style.opacity='1';}
   beforeCanonicalVisible?.();image.style.visibility='visible';
   if(!isPhone&&!sameDecoded&&!warmed?.ready&&!reduced()&&typeof image.animate==='function'){
    try{
     fadeAnim=image.animate([{opacity:0},{opacity:1}],{duration:120,easing:typeof MOTION!=='undefined'?MOTION.easeStandard:'cubic-bezier(0.22,1,0.36,1)'});
     fadeAnim.finished.then(()=>{fadeAnim=null;if(active())acknowledge();},()=>{fadeAnim=null;if(active())acknowledge();});
     return;
    }catch{fadeAnim=null;}
   }
   acknowledge();
  }
 };
 image.onload=()=>{if(!active())return;Promise.resolve(image.decode?.()).then(reveal,reveal);};
 image.onerror=()=>{
  if(!active())return;
  clearMobilePendingCopy();
  image.dataset.state='error';image.dataset.source='unavailable';image.style.visibility='hidden';
  if(!bridge||stage.dataset.state==='fallback'||stage.dataset.state==='static')stagePoster.clear();
  finish(false);
  if(!currentReady&&!bridge)setStageNotice(stage.dataset.state==='fallback'?'previewAnd3dUnavailable':stage.dataset.state==='static'?'previewUnavailableStatic':'previewUnavailableLoading');
 };
 if(previous&&previous!==image){
  previous.onload=previous.onerror=null;previous.replaceWith(image);
  const previousId=previous.dataset.modelId;
  if(!isPhone&&previousId&&previousId!==asset.id&&!previous.dataset.agxCaptureKey&&previous.dataset.state==='ready'&&previous.dataset.source==='canonical'&&previous.naturalWidth){
   cacheDetailPoster(previousId,{image:previous,ready:true});
  }else previous.removeAttribute('src');
 }else if(!previous)stage.prepend(image);
 if(!asset.galleryPosters?.detail)queueMicrotask(image.onerror);else if(sameDecoded||warmed?.ready)reveal();else{if(!inFlightWarm)image.src=poster(asset);if(image.complete&&image.naturalWidth>0)image.onload();}
 return {image,ready,bridge,instant:Boolean(sameDecoded||warmed?.ready||bridge)};
}
/** Production new detail image: only a verified current explicit selection may
 * request it. No W bridge/background pair warmup/old decoded pixels. If the
 * candidate fails, switch exactly once to the current same-ID approved old D
 * before WebGL; later retries in this session stay ordinary. */
function selectPairedPoster(asset,version,field,{beforeCanonicalVisible}={}){
 cancelSelectedPoster?.();stagePoster.clear();cancelPosterWarmup();
 const previous=$('#detail-poster'),url=location.href,bHref=new URL(urlAsset(field.path),url).href,oldHref=new URL(urlAsset(field.previous_detail_path),url).href;
 const reused=pairedImageIdentity(asset,previous,field,url);
 const image=reused?previous:document.createElement('img');
 if(previous&&previous!==image){previous.onload=previous.onerror=null;previous.removeAttribute('src');previous.replaceWith(image);}else if(!previous)stage.prepend(image);
 resetRetiredDetailRaster(image);image.id='detail-poster';image.alt=asset.name[state.lang]||asset.name.en;image.dataset.modelId=asset.id;image.dataset.glbSha=asset.sha256?.glb||'';
 image.dataset.source='canonical';image.dataset.state='loading';image.dataset.agxCaptureKey=field.capture_key;image.dataset.agxPairState='loading';image.classList.remove('ready');image.style.setProperty('transition','none','important');image.style.setProperty('opacity','1','important');image.style.visibility='hidden';image.decoding='async';image.fetchPriority='high';
 let role='paired',attempt=0,settled=false,cancelled=false,revealing=false,frame=0,timer=0,resolveReady;
 const ready=new Promise(resolve=>resolveReady=resolve);
 const active=()=>!cancelled&&!settled&&version===selectionVersion&&state.selected===asset.id&&$('#detail-poster')===image&&image.dataset.modelId===asset.id;
 const expected=()=>role==='paired'?bHref:oldHref;
 const finish=ok=>{if(settled)return;settled=true;clearTimeout(timer);if(frame)cancelAnimationFrame(frame);frame=0;resolveReady(ok);};
 cancelSelectedPoster=()=>{cancelled=true;image.onload=image.onerror=null;if(!settled&&!image.complete)image.removeAttribute('src');finish(false);};
 const validDecoded=()=>image.complete&&image.naturalWidth>0&&image.naturalHeight>0&&image.currentSrc===expected()&&(role==='old'||(image.naturalWidth===1536&&image.naturalHeight===1536));
 const fail=()=>{
  if(!active())return;
  if(role==='paired'){
   role='old';attempt++;revealing=false;clearTimeout(timer);pairedSessionFallbacks.add(asset.id);delete image.dataset.agxCaptureKey;image.dataset.agxPairState='old-fallback';image.dataset.state='loading';image.style.visibility='hidden';image.src=oldHref;timer=setTimeout(()=>{if(active()&&role==='old')fail();},8000);
   if(image.complete&&image.currentSrc===oldHref){if(image.naturalWidth)image.onload?.();else fail();}
   return;
  }
  image.dataset.state='error';image.dataset.source='unavailable';image.style.visibility='hidden';finish(false);setStageNotice('previewAnd3dUnavailable');
 };
 const reveal=(n)=>{
  if(!active()||n!==attempt)return;
  if(!validDecoded()){fail();return;}if(revealing)return;revealing=true;clearTimeout(timer);clearMobilePendingCopy();
  image.dataset.state='ready';image.dataset.agxPairState=role==='paired'?'paired-ready':'old-fallback';image.style.setProperty('transition','none','important');image.style.setProperty('opacity','1','important');
  updateSelectedPosterFrame();beforeCanonicalVisible?.();image.style.visibility='visible';
  // Two real presentation opportunities before the renderer's own attach/draw.
  frame=requestAnimationFrame(()=>{frame=0;if(!active()||n!==attempt)return;frame=requestAnimationFrame(()=>{frame=0;if(active()&&n===attempt&&validDecoded())finish(true);else if(active())fail();});});
 };
 image.onload=()=>{if(!active()||!validDecoded()){if(active()&&image.complete&&image.currentSrc===expected())fail();return;}const n=attempt;try{Promise.resolve(image.decode?.()).then(()=>reveal(n),()=>{if(active()&&n===attempt)fail();});}catch{if(active()&&n===attempt)fail();}};
 image.onerror=()=>{if(active()&&image.src===expected()&&image.complete&&(!image.currentSrc||image.currentSrc===expected()))fail();};
 timer=setTimeout(()=>{if(active()&&role==='paired')fail();},8000);
 if(reused){image.onload();}else{image.src=bHref;if(image.complete&&image.currentSrc===bHref){if(image.naturalWidth)image.onload();else fail();}}
 return {image,ready,bridge:null,instant:reused};
}
function compactDimensionUnit(dim){
 const map={'Model height':['tall','高'],'Model length':['long','长'],'Model width':['wide','宽'],'Footprint':['',''],'Model size':['','']};
 return map[dim.labelEn]||[dim.labelEn,dim.labelZh];
}
function syncMetricCard(asset){
 const dim=primaryDimension(asset,state.lang);
 $('#triangles').textContent=Number.isFinite(asset.triangles)?asset.triangles.toLocaleString(state.lang==='zh'?'zh-CN':'en-US'):'—';
 $('#dimensions').textContent=dim.value;
 const dimLabel=$('#dimensions-label');
 const [enUnit,zhUnit]=compactDimensionUnit(dim);
 dimLabel.dataset.en=enUnit;dimLabel.dataset.zh=zhUnit;dimLabel.textContent=state.lang==='zh'?zhUnit:enUnit;
 const glbText=formatBytes(asset.glb_bytes||asset.file_sizes?.glb||0,state.lang)||'—';
 const blendText=formatBytes(asset.blend_bytes||asset.file_sizes?.blend||0,state.lang);
 $('#file-size').textContent=glbText;
 const blendMeta=$('#download-blend-size');if(blendMeta)blendMeta.textContent=blendText;
}
function setDownloadsDisabled(disabled){
 for(const link of [$('#download'),$('#blend')]){
  if(disabled){link.removeAttribute('href');link.setAttribute('aria-disabled','true');}
  else{link.removeAttribute('aria-disabled');}
 }
 const zip=$('#download-zip');
 if(zip){zip.disabled=disabled;}
}
function setPilotUnavailableControls(unavailable){
 for(const key of ['#info','#more-actions','#credits','#share-link'])$(key).disabled=unavailable;
}
function renderUnavailablePilotFields(){
 title.textContent=neutralPilotName();$('#subtitle').textContent='';
 for(const key of ['#triangles','#dimensions','#file-size'])$(key).textContent='—';
 const label=$('#dimensions-label');label.dataset.en=label.dataset.zh=label.textContent='';
 $('#download-blend-size').textContent='';
 $('#info-content').replaceChildren();
 setDownloadsDisabled(true);setPilotUnavailableControls(true);
}
// Never read the untrusted row to construct this state (even when its old D
// path and raw hash coincidentally match). Read only the requested stable ID.
function showUnavailablePilotSelection(id,{push,openMobile,center,syncHistory}){
 if(push&&syncHistory)saveCurrentHistory();if(push)state.view='detail';
 ++selectionVersion;clearTimeout(selectionLoadingTimer);selectionLoadingTimer=0;
 cancelSelectedPoster?.();cancelPosterWarmup();ui.resetCopy();closeInfo();closeMore();
 hover.clear();settler.stop();phoneContinuity.stop();wheelContinuity.stop();
 state.selected=id;state.keyboard=id;currentReady=false;compareLoadKind=null;compareError=false;mobile3DActive=false;
 clearDetailFailure(stage);integrityBlocked=true;stage.dataset.modelId=id;stage.dataset.state='version-error';
 renderer?.suspend();stagePoster.clear();
 const prior=$('#detail-poster'),image=document.createElement('img');
 image.id='detail-poster';image.alt='';image.dataset.modelId=id;image.dataset.state='error';image.dataset.source='unavailable';image.style.visibility='hidden';
 if(prior){prior.onload=prior.onerror=null;prior.removeAttribute('src');prior.replaceWith(image);}else stage.prepend(image);
 renderUnavailablePilotFields();detailHeadingLayout.apply(null);
 for(const node of document.querySelectorAll('.workspace .heading,.workspace .download-card')){node.inert=false;node.removeAttribute('aria-hidden');}
 delete document.documentElement.dataset.pilotOwnerPending;delete document.documentElement.dataset.pilotMediaPending;clearSettledOwnerGuard(document.documentElement,id);
 const pending=$('#pilot-owner-status');if(pending)pending.hidden=true;
 if(typeof animatePresence==='function'){animatePresence($('#retry'),false,{id:'retry',immediate:true});animatePresence($('#comparison-label'),false,{id:'compare-label',immediate:true});}
 else{$('#retry').hidden=true;$('#comparison-label').hidden=true;}
 $('#compare').setAttribute('aria-pressed','false');$('#compare').removeAttribute('aria-busy');
 $('#wireframe').setAttribute('aria-pressed',String(Boolean(renderer?.wire)));
 setStageNotice('pilotReleaseUnavailable');renderSummary();renderWheel();settler.stop();
 state.mobileOpen=state.view==='detail'&&openMobile;syncMobileView();
 if(center)settler.centerOn(id,{immediate:mobile()});
 if(syncHistory){if(push)pushHistory();else saveCurrentHistory();}
 stage.style.touchAction=mobile()?'pan-y':'none';syncMobileChrome();detailHeadingLayout.refresh();
}
async function choose(id,{push=true,openMobile=true,activateMobile=false,center=false,syncHistory=true,phoneSource=null,keepMissingBanner=false,direction=0,selectionPointer=null}={}){
 const asset=sample.find(a=>a.id===id);if(!asset)return;
 clearDetailFailure(stage);
 const guardedOwner=bindPendingOwnerGuard(document.documentElement,id);
 if(typeof clearWorkspaceOrbiting==='function')clearWorkspaceOrbiting();
 if(typeof cameraStepper!=='undefined')cameraStepper.cancel();
 cancelGalleryZip();integrityBlocked=false;
 if(!keepMissingBanner&&!$('#missing-banner').hidden){
  if(typeof animatePresence==='function')animatePresence($('#missing-banner'),false,{id:'missing-banner',exitY:-4,reduced:reduced()});
  else $('#missing-banner').hidden=true;
 }
 showModelWorkspace();
 mobileIntent.clear();
 if(pilotSelectionUnavailable(id)){showUnavailablePilotSelection(id,{push,openMobile,center,syncHistory});return;}
 setPilotUnavailableControls(false);
 const row=$('#option-'+id),isPhone=mobile(),wasOpen=document.body.classList.contains('mobile-detail');
 const entering=phoneSource||(isPhone&&openMobile&&push&&!wasOpen?phoneContinuity.fromWheel(id,row):null);
 const {opening,canonicalFirst}=canonicalEntrancePlan({asset,isPhone,openMobile,activateMobile,opening:entering,reviewOnly:catalog.manifest?.review_only===true});
 const desktopCanonical=!isPhone&&catalog.manifest?.review_only===false&&hasCanonicalDetail(asset);
 const sameSourceWheel=asset.wheelSpec?.aspect===1;
 const wheelArt=!isPhone&&(sameSourceWheel||!hasCanonicalDetail(asset))?wheelArtwork(row):null;
 const source=canonicalFirst||guardedOwner?null:(opening?.art||(wheelArt||(wasOpen?stagePoster.frame(id):null)));
 if(opening||wasOpen)phoneContinuity.stop();
 const changedModel=Boolean(state.selected&&state.selected!==id);
 cancelPosterWarmup(id);ui.resetCopy();if(push&&syncHistory)saveCurrentHistory();if(push)state.view='detail';const version=++selectionVersion;clearTimeout(selectionLoadingTimer);selectionLoadingTimer=0;closeInfo();if(typeof closeMore==='function')closeMore();if(center&&selectionPointer)hover.pauseForExplicitSelection(selectionPointer);else hover.pause();settler.stop();state.selected=id;state.keyboard=id;currentReady=false;compareLoadKind=null;compareError=false;mobile3DActive=Boolean(isPhone&&activateMobile);stage.dataset.modelId=id;stage.dataset.state='loading';title.textContent=short(asset);$('#subtitle').textContent=assetSummaryLine(asset);syncMetricCard(asset);
 $('#download').href=urlAsset(asset.glb);$('#blend').href=urlAsset(asset.blend);setDownloadsDisabled(false);
 const zipBtn=$('#download-zip');zipBtn.hidden=!(asset.downloads?.bundle||(asset.glb&&asset.blend));
 detailHeadingLayout.apply(asset);
 const canonicalPending=canonicalFirst||desktopCanonical,pairField=currentPairField(asset);
 const commitGuardedMedia=()=>{const image=$('#detail-poster'),pairedPath=pairField&&image?.dataset.agxPairState==='paired-ready'?urlAsset(pairField.path):poster(asset);if(guardedOwner&&version===selectionVersion&&state.selected===id&&stage.dataset.modelId===id&&image?.dataset.modelId===id&&image.dataset.glbSha===asset.sha256?.glb&&image.complete&&image.naturalWidth>0&&image.currentSrc===new URL(pairedPath,location.href).href){delete document.documentElement.dataset.pilotMediaPending;clearSettledOwnerGuard(document.documentElement,id);}};
 const beforeCanonicalVisible=()=>{commitGuardedMedia();if(version===selectionVersion&&state.selected===id&&stageNoticeKind==='preparing')setStageNotice(null);};
 const selectedPoster=pairField?selectPairedPoster(asset,version,pairField,{beforeCanonicalVisible}):selectPoster(asset,version,source,(canonicalPending||guardedOwner)?{desktopCanonical,beforeCanonicalVisible}:undefined);
 setStageNotice(null);
 if(typeof animatePresence==='function'){animatePresence($('#retry'),false,{id:'retry',immediate:true});animatePresence($('#comparison-label'),false,{id:'compare-label',immediate:true});}
 else{$('#retry').hidden=true;$('#comparison-label').hidden=true;}
 infoContent(asset);$('#compare').setAttribute('aria-pressed','false');$('#compare').removeAttribute('aria-busy');$('#wireframe').setAttribute('aria-pressed',String(Boolean(renderer?.wire)));renderSummary();renderWheel();settler.stop();
 if(guardedOwner&&state.selected===id&&stage.dataset.modelId===id&&selectedPoster.image?.dataset.modelId===id&&title.textContent===short(asset)&&$('#download').href===urlAsset(asset.glb)&&$('#blend').href===urlAsset(asset.blend)){
  for(const node of document.querySelectorAll('.workspace .heading,.workspace .download-card')){node.inert=false;node.removeAttribute('aria-hidden');}
  delete document.documentElement.dataset.pilotOwnerPending;clearSettledOwnerGuard(document.documentElement,id);
  selectedPoster.ready.then(ok=>{if(version!==selectionVersion||state.selected!==id)return;if(ok)commitGuardedMedia();else{delete document.documentElement.dataset.pilotMediaPending;clearSettledOwnerGuard(document.documentElement,id);setStageNotice('previewUnavailableStatic');}});
 }
 state.mobileOpen=state.view==='detail'&&openMobile;syncMobileView();updateSelectedPosterFrame();
 if(center)settler.centerOn(id,{immediate:mobile()});
 if(syncHistory){if(push)pushHistory();else saveCurrentHistory();}
 $('#detail').style.touchAction=isPhone&&!activateMobile?'pan-y':'none';
 syncMobileChrome();detailHeadingLayout.refresh();
 // Start heading transition after detailHeadingLayout.refresh() so title collision checks read un-translated bounds.
 if(changedModel&&!opening&&typeof animateOneShot==='function'){
  const still=reduced();
  const dx=direction?(direction>0?10:-10):0;
  const headingFrames=still||!dx?[{opacity:.55},{opacity:1}]:[{opacity:.35,transform:`translateX(${dx}px)`},{opacity:1,transform:'none'}];
  const ease=typeof MOTION!=='undefined'?MOTION.easeStandard:'cubic-bezier(0.22,1,0.36,1)';
  animateOneShot(title,'heading-swap',headingFrames,{duration:still?100:180,easing:ease});
  animateOneShot($('#subtitle'),'subtitle-swap',headingFrames,{duration:still?100:180,easing:ease});
  const metricsEl=$('.metrics');if(metricsEl)animateOneShot(metricsEl,'metrics-swap',[{opacity:.58},{opacity:1}],{duration:still?100:140,easing:ease});
 }
 if(opening){
  wheelContinuity.stop();
  phoneContinuity.travel(opening,{opening:true,poster:selectedPoster.bridge,staticTitle:canonicalFirst});
  title.focus({preventScroll:true});
 }
 if(isPhone&&!activateMobile){
  renderer?.suspend();clearDetailFailure(stage);stage.dataset.state='static';syncMobileChrome();
  mobileIntent.bind({id,sha:asset.sha256?.glb||'',src:new URL(poster(asset),location.href).href,version,image:selectedPoster.image},selectedPoster.ready);
  return;
 }
 const loadingTimer=selectionLoadingTimer=setTimeout(()=>{
  if(version===selectionVersion&&!currentReady){
   const waitingPoster=selectedPoster.image?.dataset?.state==='loading'&&selectedPoster.image.style.visibility==='hidden';
   setStageNotice(waitingPoster?'preparing':'loading3d');
  }
 },selectedPoster.instant?850:480);
 let failurePhase='unknown',selectedRenderer=null,selectedRenderToken=null;
 try{
  if(!renderer){
   failurePhase='module-import-rejected';
   const {DesktopIdleRenderer:DetailRenderer}=await import('./desktop-idle-renderer.js');
   if(version!==selectionVersion||stage.dataset.state!=='loading')return;
   failurePhase='renderer-init-threw';initializeRenderer(DetailRenderer);
  }
  failurePhase='select-rejected';selectedRenderer=renderer;
  const pendingSelection=renderer.select(asset,{
   presentationReady:selectedPoster.ready,
   beforeFirstFrame:()=>{
    if(selectedPoster.image?.dataset?.state==='error')stagePoster.clear();
    if(captureOnlyRequest?.id===id){
     const request=makeCaptureHandoff(asset,captureOnlyRequest,renderer.token,version);
     if(!request||!renderer.setProductionAgxHandoff(request))throw Error('Private current-closure AgX capture scope unavailable');
    }else if(pairField&&selectedPoster.image?.dataset.agxPairState==='paired-ready'){
     const request=makeActualPairedHandoff(asset,selectedPoster.image,{release:catalog.pilotRelease,url:location.href,isPhone:mobile(),wire:renderer.wire,token:renderer.token,selectionVersion:version});
     if(!request||!renderer.setProductionAgxHandoff(request))throw Error('Verified current AgX presentation handoff unavailable');
    }
   },
   afterFirstRender:()=>{
    // PreviewRenderer invokes this only from its successful matching draw while
    // the actual first-detail token still owns its pending acknowledgment.
    const drawn=renderer?.firstDetailFrame;
    retireMatchingDetailRaster({image:selectedPoster.image,currentImage:$('#detail-poster'),selectionVersion,expectedVersion:version,ownerId:id,selectedId:state.selected,stageId:stage.dataset.modelId,drawId:drawn?.id,drawToken:drawn?.token,currentRenderToken:renderer?.token,clearBridge:()=>stagePoster.clear()});
   },
  });
  selectedRenderToken=renderer.token;const ready=await pendingSelection;
  failurePhase='unknown';
  if(version!==selectionVersion||!ready)return;clearDetailFailure(stage);currentReady=true;hover.refresh();$('#detail').dataset.state='ready';$('#detail-poster').classList.add('ready');setStageNotice(null);syncMobileChrome();if(typeof schedulePosterWarmup==='function')schedulePosterWarmup(60);
 }catch(error){showError(version,id,error,{fallback:failurePhase,current:selectedRenderer===null||(selectedRenderToken!==null&&renderer===selectedRenderer&&renderer.token===selectedRenderToken)});}finally{clearTimeout(loadingTimer);if(selectionLoadingTimer===loadingTimer)selectionLoadingTimer=0;}
}
function showError(version=selectionVersion,id=state.selected,error,diagnostic={}){
 if(version!==selectionVersion||id!==state.selected||pairedFailureVersion===version)return;
 if(typeof clearWorkspaceOrbiting==='function')clearWorkspaceOrbiting();
 if(typeof cameraStepper!=='undefined')cameraStepper.cancel();
 mobileIntent.cancel();
 clearTimeout(selectionLoadingTimer);selectionLoadingTimer=0;cancelSelectedPoster?.();currentReady=false;hover.pause();
 const image=$('#detail-poster'),integrityFailure=['MODEL_VERSION_MISMATCH','MODEL_IDENTITY_MISSING','MODEL_INTEGRITY_UNAVAILABLE'].includes(error?.code);
 $('#detail').dataset.state=integrityFailure?'version-error':'fallback';image.classList.remove('ready');
 if(integrityFailure)clearDetailFailure(stage);
 else recordDetailFailure(stage,error,{version,selectionVersion,ownerId:id,selectedId:state.selected,ordinary:true,current:diagnostic.current===true,fallback:diagnostic.fallback});
 const asset=sample.find(a=>a.id===id);
 if(!integrityFailure&&image.dataset.agxCaptureKey&&asset?.agxDetailDisplay){
  // The AgX image cannot be the static fallback for a failed live pair.
  // Existing renderer error handling already clears the WebGL view.
  pairedFailureVersion=version;pairedSessionFallbacks.add(id);renderer?.setProductionAgxHandoff(null);
  const fallback=selectPoster(asset,version,null,{desktopCanonical:!mobile()&&hasCanonicalDetail(asset)});
  fallback.ready.then(ok=>{if(version===selectionVersion&&id===state.selected){setStageNotice(ok?'staticFallback':'previewAnd3dUnavailable');syncMobileChrome();}});
  if(typeof animatePresence==='function')animatePresence($('#retry'),true,{id:'retry',enterY:5,reduced:reduced()});else $('#retry').hidden=false;
  setStageNotice('preparing');syncMobileChrome();return;
 }
 const recovery=recoverRetiredDetailRaster({image,currentImage:$('#detail-poster'),ownerId:id,version,expectedSha:asset?.sha256?.glb,expectedSrc:asset?new URL(poster(asset),location.href).href:null,allow:!integrityFailure});
 if(!recovery.retired){image.style.removeProperty('opacity');image.style.removeProperty('transition');}
 else if(!recovery.revealed){image.dataset.state='error';image.style.setProperty('visibility','hidden','important');}
 if(integrityFailure){
  integrityBlocked=true;cancelGalleryZip();
  image.dataset.state='invalid-version';image.dataset.source='invalid-version';image.onload=image.onerror=null;image.style.visibility='hidden';image.removeAttribute('src');stagePoster.clear();
  setDownloadsDisabled(true);
  setStageNotice('integrityFailed');
 }else{
  if(image.dataset.state==='error')stagePoster.clear();
  setStageNotice(image.dataset.state==='error'?'previewAnd3dUnavailable':'staticFallback');
 }
 if(typeof animatePresence==='function')animatePresence($('#retry'),true,{id:'retry',enterY:5,reduced:reduced()});
 else $('#retry').hidden=false;
 syncMobileChrome();
}
function syncMobileView(){
 const open=mobile()&&state.mobileOpen;
 document.body.classList.toggle('mobile-detail',open);$('#mobile-back').hidden=!open;
 if(open){thumbnails.clear();clearTimeout(warmPosterTimer);}
 if(!open){measure();setWheelPosition(collectionScroll);renderWheel();settler.stop();}
 syncMobileChrome();
}
function snapshot(){return {gallery:true,lang:state.lang,page:state.page,selected:state.selected,query:state.query,facets:structuredClone(state.facets),sort:state.sort,scroll:collectionScroll,keyboard:state.keyboard,mobileOpen:state.mobileOpen,view:state.view,detailDepth:state.detailDepth};}
function historyURL(){return galleryURL(state);}
function saveCurrentHistory(){if(!restoringHistory)history.replaceState(snapshot(),'',historyURL());}
function pushHistory(){
 if(restoringHistory)return;
 const previous=history.state;
 state.detailDepth=state.view==='detail'&&previous?.gallery?(previous.view==='collection'?1:previous.detailDepth>0?previous.detailDepth+1:0):0;
 history.pushState(snapshot(),'',historyURL());
}
function capturePhoneDetail(id){
 return phoneContinuity.fromDetail(id,()=>{
  const temporary=stagePoster.frame(id);
  if(temporary)return temporary;
  const image=$('#detail-poster');
  if(currentReady&&renderer?.detail.model){
   try{return detailArtwork(image,renderer.captureDetail({transparent:true}),stage);}catch{}
  }
  return detailArtwork(image,null,stage);
 });
}
function finishPhoneReturn(frame){
 const row=$('#option-'+frame.id),box=row?.getBoundingClientRect(),viewport=wheel.getBoundingClientRect();
 const opener=box&&box.bottom>viewport.top&&box.top<viewport.bottom?row:null;
 if(opener){state.keyboard=frame.id;renderWheel();}
 phoneContinuity.travel(frame,{opening:false,row:opener});
 (state.results.length?wheel:$('#empty-filters')).focus({preventScroll:true});
}
function returnToCollection(){
 if(collectionReturnPending)return;
 clearWorkspaceOrbiting();
 cameraStepper.cancel();
 mobileIntent.clear();
 stopHover();settler.stop();closeInfo();closeMore();
 if(state.detailDepth>0){collectionReturnPending=true;history.go(-state.detailDepth);return;}
 const frame=mobile()?capturePhoneDetail(state.selected):null;
 saveCurrentHistory();state.view='collection';state.detailDepth=0;state.mobileOpen=false;mobile3DActive=false;
 syncMobileView();
 ++selectionVersion;cancelSelectedPoster?.();clearTimeout(selectionLoadingTimer);renderer?.suspend();clearDetailFailure(stage);currentReady=false;$('#detail').dataset.state='static';$('#detail-poster').classList.remove('ready');
 phoneContinuity.stop();stagePoster.clear();if(frame)finishPhoneReturn(frame);else wheel.focus({preventScroll:true});pushHistory();
}
window.addEventListener('popstate',async event=>{
 clearWorkspaceOrbiting();
 mobileIntent.clear();
 restoringHistory=true;collectionReturnPending=false;
 let selection;
 try{
  const saved=event.state?.gallery?event.state:null,url=new URL(location.href),route=parseRoute(url.pathname,siteRoot.pathname);
  if(route.type!=='models'){location.reload();return;}
  closeFilters(false);closeInfo();closeMore();stopHover();settler.stop();$('#missing-banner').hidden=true;
  const query=readGalleryQuery(url.searchParams);if(query.sort==='triangles')query.sort='triangles-asc';
  const id=url.searchParams.get('model');
  Object.assign(state,query,{lang:route.lang==='zh-CN'?'zh':'en',page:route.page||0});
  const computed=compute();
  const selected=sample.find(a=>a.id===id)?.id||(saved?.selected&&computed.some(a=>a.id===saved.selected)?saved.selected:pickDefaultSelection(computed));
  const wasOpen=mobile()&&document.body.classList.contains('mobile-detail'),willOpen=mobile()&&!!id&&id===selected;
  const entering=!wasOpen&&willOpen?phoneContinuity.fromWheel(selected,$('#option-'+selected)):null;
  const leaving=wasOpen&&!willOpen?capturePhoneDetail(state.selected):null;
  wheelContinuity.stop();
  if(leaving)phoneContinuity.stop();
  Object.assign(state,{view:id&&sample.some(a=>a.id===id)?'detail':'collection',selected,detailDepth:saved?.detailDepth||0,results:computed});
  state.mobileOpen=state.view==='detail';translate();$('#search').value=state.query;updateSearchClear();state.keyboard=sample.some(a=>a.id===saved?.keyboard)?saved.keyboard:selected;
  collectionScroll=Number.isFinite(saved?.scroll)?Math.max(0,saved.scroll):Math.max(0,state.results.findIndex(a=>a.id===selected))*SLOT;
  syncMobileView();
  renderSummary();wheelTitle.reset();renderWheel();
  if(selected)selection=choose(selected,{push:false,syncHistory:false,openMobile:state.mobileOpen,phoneSource:entering});
  else showEmptyWorkspace();
  state.keyboard=sample.some(asset=>asset.id===saved?.keyboard)?saved.keyboard:selected;
  syncMobileView();renderWheel();settler.stop();
  if(leaving)finishPhoneReturn(leaving);
  if(focusSearchAfterReturn&&!state.mobileOpen){focusSearchAfterReturn=false;$('#search').focus();$('#search').select();}
 }finally{restoringHistory=false;}
 saveCurrentHistory();await selection;
});
function visibleFilterGroups(){
 const groups=[];
 // 1. Category (sorted by catalog count descending).
 const catIds=[...new Set(sample.map(a=>a.category).filter(Boolean))];
 if(catIds.length>1){
  const totals=new Map(catIds.map(id=>[id,sample.filter(a=>a.category===id).length]));
  catIds.sort((a,b)=>(totals.get(b)||0)-(totals.get(a)||0));
  groups.push({group:'category',ids:catIds});
 }
 // 2. Triangles band.
 groups.push({group:'triangleBand',ids:['under5k','5to10k','over10k']});
 // 3. Active URL triangleMax (if present in URL so badge always matches panel).
 if(state.facets.triangleMax.length)groups.push({group:'triangleMax',ids:[...state.facets.triangleMax]});
 // 4. User-facing curated packs (+ any active URL pack so nothing is hidden behind a badge).
 const allPacks=[...new Set(sample.flatMap(a=>a.packs||[]))];
 const shownPacks=allPacks.filter(id=>isUserFacingPack(id)||state.facets.packs.includes(id));
 if(shownPacks.length)groups.push({group:'packs',ids:shownPacks});
 // 5. Worlds (only shown once multiple worlds exist, or if URL explicitly filtered a non-universal world).
 if(distinctWorlds.length>1||state.facets.worlds.some(w=>!distinctWorlds.includes(w))){
  groups.push({group:'worlds',ids:[...new Set([...distinctWorlds,...state.facets.worlds])]});
 }
 return groups;
}
function openFilters(event){
 clearTimeout(searchTimer);
 if(!composition&&state.query!==$('#search').value)applySearchValue($('#search').value);
 filterHistoryPushed=false;
 closeInfo();closeMore();
 stopHover();settler.stop();renderFilters();
 ui.filter.show({animate:ui.pointer(event)});
 const firstControl=$('#filter-form input, #filter-form button')||$('#filter-close');
 firstControl.focus({preventScroll:true});
}
function closeFilters(focus=true,{animate=false}={}){
 filterHistoryPushed=false;
 ui.filter.hide({animate});
 if(focus)$('#filters').focus({preventScroll:true});
}
function renderFilters(){
 const form=$('#filter-form');
 const groups=visibleFilterGroups();
 const sig=groups.map(g=>`${g.group}:${g.ids.join(',')}`).join('|')+'|'+state.lang;
 const countsByGroup=new Map();
 for(const {group,ids} of groups){
  const baseItems=filterItems(sample,state.query,{...state.facets,[group]:[]});
  countsByGroup.set(group,new Map(ids.map(id=>[id,filterItems(baseItems,'',{[group]:[id]}).length])));
 }
 if(form.dataset.structureSig===sig&&form.children.length){
  for(const field of form.children){
   const group=field.dataset?.group;
   if(!group||!countsByGroup.has(group))continue;
   const counts=countsByGroup.get(group);
   for(const label of field.querySelectorAll('label')){
    const input=label.querySelector('input');
    const badge=label.querySelector('.filter-item-count');
    if(!input)continue;
    const id=input.value,count=counts.get(id)||0;
    input.checked=state.facets[group].includes(id);
    label.classList.toggle('is-zero',count===0&&!input.checked);
    if(badge)badge.textContent=String(count);
   }
  }
 }else{
  const prevScroll=form.scrollTop;
  const activeEl=form.contains(document.activeElement)?document.activeElement:null;
  const focusKey=activeEl?.dataset?.group&&activeEl.value?{group:activeEl.dataset.group,value:activeEl.value}:null;
  form.replaceChildren();
  for(const {group,ids} of groups){
   const field=document.createElement('fieldset'),legend=document.createElement('legend');
   field.dataset.group=group;
   legend.textContent=facetLabels()[group];field.append(legend);
   const values=document.createElement('div');values.className='filter-values';
   const counts=countsByGroup.get(group);
   for(const id of ids){
    const count=counts.get(id)||0;
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.checked=state.facets[group].includes(id);input.value=id;input.dataset.group=group;
    if(count===0&&!input.checked)label.classList.add('is-zero');
    input.onchange=event=>{
     state.facets[group]=input.checked?[...state.facets[group],id]:state.facets[group].filter(v=>v!==id);
     const shouldPush=!filterHistoryPushed;filterHistoryPushed=true;
     applyResults(shouldPush,{animate:ui.pointer(event),autoSelectIfExcluded:true});
    };
    const text=document.createElement('span');text.textContent=valueLabel(group,id);
    const badge=document.createElement('em');badge.className='filter-item-count';badge.textContent=String(count);
    label.append(input,text,badge);values.append(label);
   }
   field.append(values);form.append(field);
  }
  form.dataset.structureSig=sig;
  form.scrollTop=prevScroll;
  if(focusKey){
   for(const input of form.querySelectorAll('input')){
    if(input.dataset.group===focusKey.group&&input.value===focusKey.value){input.focus({preventScroll:true});break;}
   }
  }
 }
 const activeCount=activeFacetEntries().length;
 $('#filter-clear').disabled=activeCount===0;
 const n=state.results.length;
 $('#filter-apply').textContent=t(`Done · ${n.toLocaleString('en-US')} models`,`完成 · ${n.toLocaleString('zh-CN')} 件展品`);
 ui.updateFilterOverflow();
}
$('#filters').onclick=event=>ui.filter.open?closeFilters(true,{animate:ui.pointer(event)}):openFilters(event);
$('#filter-close').onclick=event=>closeFilters(true,{animate:ui.pointer(event)});
$('#filter-clear').onclick=event=>{
 // Only reset filters inside this panel; never silently wipe the user's search query.
 state.facets=emptyFacets();
 const shouldPush=!filterHistoryPushed;filterHistoryPushed=true;
 applyResults(shouldPush,{animate:ui.pointer(event),autoSelectIfExcluded:true});
 ($('#filter-form input')||$('#filter-apply')).focus({preventScroll:true});
};
$('#filter-apply').onclick=event=>closeFilters(true,{animate:ui.pointer(event)});
$('#filter-form').onsubmit=e=>e.preventDefault();
$('#filter-backdrop').addEventListener('pointerdown',event=>event.stopPropagation());
$('#filter-backdrop').onclick=event=>{event.preventDefault();event.stopPropagation();closeFilters(false,{animate:true});};
$('#sort-select').onchange=event=>{
 state.sort=event.target.value;
 syncSortDisplay();
 applyResults(true,{animate:true});
};
$('#search').addEventListener('compositionstart',()=>{composition=true;clearTimeout(searchTimer);});
$('#search').addEventListener('compositionend',()=>{composition=false;queueSearch();});
function applySearchValue(value,push=false,{activateFirst=false}={}){
 // An already-empty search has no new search intent; in particular Enter
 // after a debounced clear must not activate the first unrelated model.
 if(!state.query.trim()&&!value.trim())return;
 const selectedIndex=state.results.findIndex(a=>a.id===state.selected);
 const selectedTop=measuredPad+selectedIndex*SLOT;
 const selectedWasVisible=selectedIndex>=0&&wheel.clientHeight>0&&selectedTop+SLOT>collectionScroll&&selectedTop<collectionScroll+wheel.clientHeight;
 const returnToSelectedOnSearchClear=Boolean(state.query.trim()&&!value.trim()&&selectedWasVisible);
 state.query=value;
 applyResults(push,{autoSelectFirst:activateFirst&&Boolean(value.trim()),returnToSelectedOnSearchClear});
}
function queueSearch(){
 updateSearchClear();
 if(composition)return;
 clearTimeout(searchTimer);
 searchTimer=setTimeout(()=>applySearchValue($('#search').value),200);
}
$('#search').addEventListener('input',queueSearch);
$('#search').addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.isComposing&&!composition){
  e.preventDefault();clearTimeout(searchTimer);updateSearchClear();
  applySearchValue(e.target.value,true,{activateFirst:true});
 }else if(e.key==='Escape'){
  e.preventDefault();e.stopPropagation();
  if($('#search').value){clearTimeout(searchTimer);$('#search').value='';updateSearchClear();applySearchValue('');}
  else{$('#search').blur();wheel.focus({preventScroll:true});}
 }
});
$('#search-clear').onclick=()=>{
 clearTimeout(searchTimer);$('#search').value='';updateSearchClear();
 applySearchValue('');$('#search').focus({preventScroll:true});
};
function openInfo({animate=false}={}){
 if(pilotSelectionUnavailable(state.selected))return;
 closeMore({animate:false});
 $('#info-close').ariaLabel=t('Close specimen notes','关闭标本说明');
 ui.info.show({animate});ui.updateOverflow();
}
function closeInfo({returnFocus=false,animate=false}={}){
 ui.info.hide({animate});ui.updateOverflow();
 if(returnFocus)$('#info').focus({preventScroll:true});
}
function openMore({animate=false}={}){
 if(pilotSelectionUnavailable(state.selected))return;
 closeInfo({animate:false});
 ui.more.show({animate});
}
function closeMore({returnFocus=false,animate=false}={}){
 ui.more.hide({animate});
 if(returnFocus)$('#more-actions').focus({preventScroll:true});
}
$('#info-close').onclick=event=>closeInfo({returnFocus:true,animate:ui.pointer(event)});
$('#info-backdrop').addEventListener('pointerdown',event=>event.stopPropagation());
$('#info-backdrop').onclick=event=>{event.preventDefault();event.stopPropagation();closeInfo({animate:true});};
$('#info').onclick=event=>{
 if(ui.info.open)closeInfo({animate:ui.pointer(event)});
 else openInfo({animate:ui.pointer(event)});
};
$('#more-backdrop').addEventListener('pointerdown',event=>event.stopPropagation());
$('#more-backdrop').onclick=event=>{event.preventDefault();event.stopPropagation();closeMore({animate:true});};
$('#more-actions').onclick=event=>{
 if(ui.more.open)closeMore({animate:ui.pointer(event)});
 else openMore({animate:ui.pointer(event)});
};
$('#share-link').onclick=event=>{
 const asset=sample.find(a=>a.id===state.selected);
 if(asset&&!pilotSelectionUnavailable(asset.id))void ui.copyShareLink(asset,event);
};
$('#missing-close').onclick=()=>animatePresence($('#missing-banner'),false,{id:'missing-banner',exitY:-4,reduced:reduced()});
document.addEventListener('pointerdown',event=>{
 if(event.target===$('#filter-backdrop')||event.target===$('#info-backdrop')||event.target===$('#more-backdrop'))return;
 if(ui.filter.open&&!$('#filter-panel').contains(event.target)&&!$('#filters').contains(event.target))closeFilters(false,{animate:true});
 if(ui.info.open&&!$('.info-region').contains(event.target))closeInfo({animate:true});
 if(ui.more.open&&!$('.more-region').contains(event.target))closeMore({animate:true});
 if(currentReady&&event.button===0&&!(mobile()&&!mobile3DActive)&&(event.target===stage||stage.contains?.(event.target))){
  clearTimeout(orbitReleaseTimer);
  orbitStart={id:event.pointerId,x:event.clientX,y:event.clientY};
 }
},{capture:true});
const endOrbitGesture=()=>{
 if(!orbitStart&&!orbitDragging)return;
 orbitStart=null;
 const wasDragging=orbitDragging;orbitDragging=false;
 if(wasDragging){
  clearTimeout(orbitReleaseTimer);
  orbitReleaseTimer=setTimeout(()=>{orbitReleaseTimer=0;if(!orbitDragging)setWorkspaceOrbiting(false);},180);
 }
};
document.addEventListener('pointermove',event=>{
 if(orbitStart&&event.pointerId===orbitStart.id&&!orbitDragging&&!reduced()){
  if(Math.hypot(event.clientX-orbitStart.x,event.clientY-orbitStart.y)>=4){orbitDragging=true;setWorkspaceOrbiting(true);}
 }
},{passive:true});
window.addEventListener('pointerup',endOrbitGesture,{passive:true});
window.addEventListener('pointercancel',endOrbitGesture,{passive:true});
document.addEventListener('keydown',event=>{
 if(event.key==='Tab'&&ui.filter.open){
  const panel=$('#filter-panel');
  const focusable=[...panel.querySelectorAll('button,input,select,a[href],[tabindex]')].filter(el=>!el.disabled&&el.tabIndex>=0&&el.getClientRects().length&&!el.closest('[hidden],[inert]'));
  if(focusable.length){
   const first=focusable[0],last=focusable.at(-1),active=document.activeElement;
   if(event.shiftKey&&(active===first||!panel.contains(active))){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&(active===last||!panel.contains(active))){event.preventDefault();first.focus();}
  }
  return;
 }
 if(event.key==='Escape'){
  if(ui.more.open){event.preventDefault();event.stopPropagation();closeMore({returnFocus:true,animate:true});return;}
  if(ui.info.open){event.preventDefault();event.stopPropagation();closeInfo({returnFocus:true,animate:true});return;}
  if(ui.filter.open){event.preventDefault();closeFilters(true,{animate:true});return;}
  if(renderer?.comparison){cameraStepper.cancel();renderer.compare(false);$('#compare').setAttribute('aria-pressed','false');$('#compare').removeAttribute('aria-busy');animatePresence($('#comparison-label'),false,{id:'compare-label',exitY:-3,reduced:reduced()});compareLoadKind=null;compareError=false;syncStageTools();return;}
 }
 if(event.ctrlKey||event.metaKey||event.altKey)return;
 const inInput=['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);
 if(event.key==='/'&&!inInput&&!ui.filter.open){
  event.preventDefault();
  if(ui.info.open)closeInfo({animate:false});
  if(ui.more.open)closeMore({animate:false});
  if(mobile()&&state.mobileOpen){
   if(state.detailDepth>0){focusSearchAfterReturn=true;returnToCollection();return;}
   returnToCollection();
  }
  $('#search').focus();$('#search').select();return;
 }
 if((event.key==='['||event.key===']')&&!inInput&&!ui.filter.open&&!ui.info.open&&!ui.more.open&&state.results.length>1){
  const idx=state.results.findIndex(a=>a.id===state.selected);
  const dir=event.key===']'?1:-1;
  const next=idx>=0?idx+dir:0;
  if(state.results[next]){event.preventDefault();void choose(state.results[next].id,{push:true,center:true,direction:dir});}
 }
});
$('#language').onclick=()=>{
 phoneContinuity.stop();wheelContinuity.stop();ui.resetCopy();
 state.lang=state.lang==='en'?'zh':'en';
 setStoredLang(state.lang);
 if(state.sort==='name'||state.sort==='name-desc'){
  const anchor=settler.nearest(wheel.scrollTop),offset=anchor?wheel.scrollTop-anchor.offset:0;
  stopHover();settler.stop();state.results=compute();
  const index=state.results.findIndex(a=>a.id===anchor?.id);
  if(index>=0)setWheelPosition(index*SLOT+offset);
  wheelTitle.reset();
 }
 translate();renderSummary();renderWheel();saveCurrentHistory();
 animateOneShot($('#language'),'lang-swap',[{opacity:.45},{opacity:1}],{duration:reduced()?MOTION.reducedFade:120,easing:MOTION.easeStandard});
 const a=sample.find(a=>a.id===state.selected);
 if(a){if(pilotSelectionUnavailable(a.id))renderUnavailablePilotFields();else{$('#title').textContent=short(a);$('#subtitle').textContent=assetSummaryLine(a);syncMetricCard(a);infoContent(a);}detailHeadingLayout.refresh();}
 if(ui.filter.open)renderFilters();
};
$('#wireframe').onclick=()=>{
 if(!currentReady)return;
 const next=!renderer.wire;
 renderer.wireframe(next);setStoredWireframe(next);
 $('#wireframe').setAttribute('aria-pressed',String(renderer.wire));
};
$('#compare').onclick=()=>{
 if(!currentReady)return;
 cameraStepper.cancel();
 compareError=false;
 const result=renderer.compare();
 if(!result){
  compareLoadKind=null;
  $('#compare').setAttribute('aria-pressed','false');$('#compare').removeAttribute('aria-busy');
  animatePresence($('#comparison-label'),false,{id:'compare-label',exitY:-3,reduced:reduced()});syncStageTools();return;
 }
 $('#compare').setAttribute('aria-pressed','true');
 if(result.ready){compareLoadKind=null;$('#compare').removeAttribute('aria-busy');updateComparisonLabel(result.kind);}
 else{compareLoadKind=result.kind;$('#compare').setAttribute('aria-busy','true');updateComparisonLabel(result.kind);}
 animatePresence($('#comparison-label'),true,{id:'compare-label',enterY:-4,exitY:-3,reduced:reduced()});
 syncStageTools();
};
$('#reset').onclick=()=>{
 if(!currentReady)return;
 stopHover();cameraStepper.cancel();compareLoadKind=null;compareError=false;
 if(!reduced()){
  const svg=$('#reset .icon svg');
  animateOneShot(svg,'reset-spin',[{transform:'rotate(0deg)'},{transform:'rotate(-360deg)'}],{duration:MOTION.gentle,easing:MOTION.easeStandard});
 }
 renderer.reset();
 $('#compare').setAttribute('aria-pressed','false');$('#compare').removeAttribute('aria-busy');
 animatePresence($('#comparison-label'),false,{id:'compare-label',exitY:-3,reduced:reduced()});syncStageTools();
};
$('#retry').onclick=()=>choose(state.selected,{push:false,preserve:false,activateMobile:mobile()});
$('#mobile-interact').addEventListener('pointerdown',event=>event.stopPropagation());
mobileInteract.onclick=()=>{
 if(!mobile())return;
 if(stage.dataset.state==='static'){mobileIntent.request();return;}
 return choose(state.selected,{push:false,preserve:false,activateMobile:false});
};
stageEnter3D.addEventListener('pointerdown',event=>event.stopPropagation());
stageEnter3D.onclick=()=>{
 if(!mobile())return;
 if(stage.dataset.state==='static'){mobileIntent.request();return;}
 void choose(state.selected,{push:false,preserve:false,activateMobile:true});
};
$('#mobile-prev').onclick=()=>{
 const idx=state.results.findIndex(a=>a.id===state.selected);
 if(idx>0)void choose(state.results[idx-1].id,{push:true,openMobile:true,activateMobile:false,center:true,direction:-1});
};
$('#mobile-next').onclick=()=>{
 const idx=state.results.findIndex(a=>a.id===state.selected);
 if(idx>=0&&idx<state.results.length-1)void choose(state.results[idx+1].id,{push:true,openMobile:true,activateMobile:false,center:true,direction:1});
};
$('#detail').addEventListener('keydown',event=>{
 if(event.ctrlKey||event.metaKey||event.altKey||!currentReady)return;
 const action={
  '+':()=>cameraStepper.zoom(.85),'=':()=>cameraStepper.zoom(.85),
  '-':()=>cameraStepper.zoom(1.18),'_':()=>cameraStepper.zoom(1.18),
  ArrowLeft:()=>cameraStepper.rotate(-8,0),ArrowRight:()=>cameraStepper.rotate(8,0),
  ArrowUp:()=>cameraStepper.rotate(0,8),ArrowDown:()=>cameraStepper.rotate(0,-8),
  Home:()=>$('#reset').click(),r:()=>$('#reset').click(),R:()=>$('#reset').click(),
 }[event.key];
 if(action){event.preventDefault();stopHover();action();}
});
$('#credits').onclick=event=>{const asset=sample.find(a=>a.id===state.selected);if(asset&&!pilotSelectionUnavailable(asset.id))void ui.copyAttribution(asset,event);};
for(const link of [$('#download'),$('#blend')]){
 link.addEventListener('click',()=>{
  const asset=sample.find(a=>a.id===state.selected);
  if(!asset||link.getAttribute('aria-disabled')==='true')return;
  if(link===$('#blend'))closeMore({animate:true});
  if(!reduced()){
   const icon=link.querySelector('.icon');
   if(icon)animateOneShot(icon,'dl-nudge',[{transform:'translateY(0)'},{transform:'translateY(3px)'},{transform:'translateY(0)'}],{duration:220,easing:MOTION.easeStandard});
  }
  toast(t('Download started · Remember CC BY 4.0 credit','已开始下载 · 别忘了附带 CC BY 4.0 署名'),{
   actionLabel:t('Copy credit','复制署名'),
   onAction:ev=>ui.copyAttribution(asset,ev),
  });
 });
}
$('#download-zip').onclick=async()=>{
 const btn=$('#download-zip'),asset=sample.find(a=>a.id===state.selected);
 if(!asset||btn.disabled||integrityBlocked)return;
 if(asset.downloads?.bundle){closeMore({animate:true});window.location.assign(urlAsset(asset.downloads.bundle));return;}
 zipController?.abort();
 const controller=zipController=new AbortController();
 const gen=++zipVersion;
 btn.disabled=true;btn.setAttribute('aria-busy','true');
 const label=btn.querySelector('[data-en]');label.textContent=t('Preparing ZIP…','正在打包 ZIP…');
 try{
  const {filename}=await downloadModelZip(asset,{resolveURL:urlAsset,signal:controller.signal});
  if(gen!==zipVersion||state.selected!==asset.id||integrityBlocked||controller.signal.aborted)return;
  closeMore({animate:true});
  if(!reduced()){
   const icon=btn.querySelector('.icon');
   if(icon)animateOneShot(icon,'dl-nudge',[{transform:'translateY(0)'},{transform:'translateY(3px)'},{transform:'translateY(0)'}],{duration:220,easing:MOTION.easeStandard});
  }
  toast(t(`Downloading ${filename}`,`已开始下载 ${filename}`),{actionLabel:t('Copy credit','复制署名'),onAction:ev=>ui.copyAttribution(asset,ev)});
 }catch(error){
  if(error?.name==='AbortError'||gen!==zipVersion)return;
  toast(t('ZIP failed. Try again or download GLB / Blender separately.','ZIP 打包失败，请重试或单独下载 GLB / Blender 文件。'),{duration:4200});
 }finally{
  if(zipController===controller)zipController=null;
  if(gen===zipVersion){
   btn.disabled=integrityBlocked;btn.removeAttribute('aria-busy');
   label.textContent=label.dataset[state.lang];
  }
 }
};
$('#mobile-back').onclick=returnToCollection;
window.addEventListener('blur',()=>{stopHover();clearWorkspaceOrbiting();});
window.addEventListener('resize',()=>{
 clearWorkspaceOrbiting();
 phoneContinuity.stop();wheelContinuity.stop();detailHeadingLayout.refresh();updateSelectedPosterFrame();stopHover();clearTimeout(resizeTimer);
 resizeTimer=setTimeout(()=>{const id=state.center,index=state.results.findIndex(a=>a.id===id);settler.stop();measure();if(index>=0)setWheelPosition(index*SLOT);renderWheel();settler.stop();syncMobileView();detailHeadingLayout.refresh();updateSelectedPosterFrame();renderer?.draw();},80);
});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{clearWorkspaceOrbiting();cameraStepper.cancel();phoneContinuity.stop();wheelContinuity.stop();stopHover();settler.stop();renderWheel();});
let detailScrollFrame=0;
window.addEventListener('scroll',()=>{
 if(detailScrollFrame||!document.body.classList.contains('mobile-detail'))return;
 detailScrollFrame=requestAnimationFrame(()=>{detailScrollFrame=0;if(document.body.classList.contains('mobile-detail'))renderer?.draw();});
},{passive:true});

translate();$('#search').value=state.query;updateSearchClear();state.results=compute();state.keyboard=state.selected;renderSummary();measure();
// Resolve the elected selection before queuing the first visible thumbnails.
// A stale browse offset may be preserved only if that row is already visible.
setWheelPosition(initialWheelPosition({index:state.results.findIndex(a=>a.id===state.selected),count:state.results.length,height:wheel.clientHeight,slot:SLOT,saved:savedState?.scroll}));
wheelTitle.reset();renderWheel();settler.stop();
if(missingInitialModel){
 const banner=$('#missing-banner');banner.dataset.missingId=missingInitialModel;syncMissingBanner();animatePresence(banner,true,{id:'missing-banner',enterY:-4,reduced:reduced()});
 saveCurrentHistory();
}
function initializeRenderer(DetailRenderer){
 renderer=new DetailRenderer($('#detail'),undefined,{playIdle:true,autoTurn:true,pageBackdrop:true});
 renderer.wire=getStoredWireframe();
 renderer.onDirtyChange=()=>syncStageTools();
 renderer.onReferenceStateChange=(status,kind)=>{
  if(status==='loading'){compareLoadKind=kind;compareError=false;$('#compare').setAttribute('aria-busy','true');updateComparisonLabel(kind);animatePresence($('#comparison-label'),true,{id:'compare-label',enterY:-4,exitY:-3,reduced:reduced()});}
  else if(status==='ready'){compareLoadKind=null;compareError=false;$('#compare').removeAttribute('aria-busy');updateComparisonLabel(kind);animatePresence($('#comparison-label'),true,{id:'compare-label',enterY:-4,exitY:-3,reduced:reduced()});}
  else if(status==='idle'){compareLoadKind=null;compareError=false;$('#compare').removeAttribute('aria-busy');$('#compare').setAttribute('aria-pressed','false');animatePresence($('#comparison-label'),false,{id:'compare-label',exitY:-3,reduced:reduced()});}
  syncStageTools();
 };
 renderer.onReferenceError=error=>{
  compareLoadKind=null;compareError=true;
  $('#compare').setAttribute('aria-pressed','false');$('#compare').removeAttribute('aria-busy');
  updateComparisonLabel('');animatePresence($('#comparison-label'),true,{id:'compare-label',enterY:-4,exitY:-3,reduced:reduced()});syncStageTools();
  console.warn(error);
 };
 renderer.onInteraction=()=>{
  stopHover();cameraStepper.cancel();
  if(!reduced()&&!orbitDragging&&currentReady&&!(mobile()&&!mobile3DActive)){
   setWorkspaceOrbiting(true);
   clearTimeout(orbitWheelTimer);
   orbitWheelTimer=setTimeout(()=>{orbitWheelTimer=0;if(!orbitDragging)setWorkspaceOrbiting(false);},420);
  }
 };
 renderer.onError=(error,context)=>{if(!context||context.assetId===state.selected)showError(selectionVersion,state.selected,error,{current:Boolean(context&&context.token===renderer.token),fallback:'select-rejected'});};
 renderer.onRestore=()=>choose(state.selected,{push:false,preserve:false,activateMobile:mobile()});
}
window.__preview={state,models:sample,choose,settler,get renderer(){return renderer;},get detailPosterCacheStats(){const entries=[...detailPosterCache].map(([id,e])=>({id,ready:e.ready,width:e.image.naturalWidth,height:e.image.naturalHeight,src:e.image.currentSrc||e.image.src}));return {size:entries.length,limit:DETAIL_POSTER_CACHE_LIMIT,entries,estimatedDecodedRGBABytes:entries.filter(e=>e.ready).reduce((n,e)=>n+e.width*e.height*4,0)};},get thumbnailStats(){return thumbnails.stats;},renderWheel,returnToCollection,async generatePosters(){const output={};for(const asset of sample)output[asset.id]=await renderer.poster(asset);return output;},async generateWheelPosters(){const images={},specs={};for(const asset of sample){images[asset.id+'-wheel']=await renderer.poster(asset,{wheel:true});specs[asset.id]=renderer.lastPosterSpec;}return {images,specs};}};
if(state.selected)await choose(state.selected,{push:false,preserve:false,openMobile:hasInitialModel,keepMissingBanner:Boolean(missingInitialModel)});
else if(sample.length)showEmptyWorkspace();
else{$('#title').textContent=t('No published models yet','暂无已发布模型');$('.download-card').hidden=true;$('#detail').hidden=true;}
window.__gallery=window.__preview;
if(catalog.manifest.review_only){const note=document.createElement('span');note.className='gallery-review-notice';note.setAttribute('role','status');note.textContent=t('Review only · Not approved for publication','仅供审阅 · 尚未批准发布');document.querySelector('header').append(note);}
}
