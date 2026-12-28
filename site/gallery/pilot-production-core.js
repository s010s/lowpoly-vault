/** Two-item release handshake core. Deliberately no new renderer or active
 * production registry here: the next independently rebound capture must supply
 * a generated registry. Existing raw/web policy is imported, not replaced. */
import {resolveGlbRoles} from '../glb-roles.mjs';
import CAPTURE_RECORD from './production-agx-capture-record.mjs';
export const PILOT_IDS=Object.freeze(['messelornis','crevasse-splay']);
export const PILOT_PROFILE='agx-detail-pilot-v1';
// The immutable descriptor hash is build verified. The actual release token is
// provided by normal CI at compile time, never embedded in the Git candidate.
export function registryForRelease(token,{allowPrivatePending=false}={}){
 if(!CAPTURE_RECORD||!fullRelease(token)||(CAPTURE_RECORD.private_pending_rebind===true&&!allowPrivatePending))return null;
 const r={version:CAPTURE_RECORD.version,profile:CAPTURE_RECORD.profile,source_commit:token,private_pending_rebind:CAPTURE_RECORD.private_pending_rebind===true,source_closure_key:CAPTURE_RECORD.source_closure_key,registry_sha256:CAPTURE_RECORD.registry_sha256,entries:CAPTURE_RECORD.entries};
 return validRegistry(r,token)?Object.freeze(r):null;
}
const compiledStamp=import.meta.env?.VITE_RELEASE_CATALOG_TOKEN;
const HEX40=/^[a-f0-9]{40}$/,HEX64=/^[a-f0-9]{64}$/;
const PORTABLE=/^https?:$/;const HOST='https://leon-made-this.work';
export const PILOT_STATIC_PINS=Object.freeze({
 "messelornis":Object.freeze({"revision":"idle-r003","rawPath":"assets/additions/messelornis/idle-r003/model.glb","raw":"35b8e68757b24382bfccafe5ab912f540f8a15c68f9e440ef471cb0c0a423ff6","rawBytes":7569956,"webPath":"assets/additions/messelornis/idle-r003/web.glb","webSha":"39b4bad4418fb985ebcce5cb7d7bd54066095287c2b085500869a222097d08ee","webBytes":4888656,"oldD":"gallery/idle-v1/messelornis/idle-r003/detail.webp","oldDSha":"fa58dcfa4a67c3b32c6e8fa93940e2cc70b4ad970904dbc24858da2564c6d43c","oldDBytes":432334,"oldW":"gallery/idle-v1/messelornis/idle-r003/wheel.webp","oldWSha":"6e718bc7ddf5d85ffebf181ee0bd795e8833cc3f8946c8a58c64b518fb889d48","oldWBytes":42320,"sourcePreviewPath":"assets/additions/messelornis/idle-r003/preview.webp","previewSha":"fa58dcfa4a67c3b32c6e8fa93940e2cc70b4ad970904dbc24858da2564c6d43c","displaySha":"65eb97c06a5f2f55814da8c9f6ee4ccfc5555c1f38431bb9d96b6f19ff646f27","displayBytes":284372}),
 "crevasse-splay":Object.freeze({"revision":"crevasse-splay-bank-uv-poster-r003","rawPath":"assets/additions/crevasse-splay/crevasse-splay-bank-uv-poster-r003/model.glb","raw":"af5f3a8a22f90eaf98c105f25b19946c2158fd081a8c323855649fe9059b1325","rawBytes":3550304,"webPath":"assets/additions/crevasse-splay/crevasse-splay-bank-uv-poster-r003/model.glb","webSha":"af5f3a8a22f90eaf98c105f25b19946c2158fd081a8c323855649fe9059b1325","webBytes":3550304,"oldD":"gallery/catalog-quality-v1/crevasse-splay/crevasse-splay-bank-uv-poster-r003/detail.webp","oldDSha":"5e38bc77cc03857fee89ca11bdb92bdc5a31f828a0c35980b63940e003e5355f","oldDBytes":172926,"oldW":"gallery/catalog-quality-v1/crevasse-splay/crevasse-splay-bank-uv-poster-r003/wheel.webp","oldWSha":"1025e19af052e93cfe16ef82219170c63b24605b17996727c988fc4321c3a6ea","oldWBytes":32388,"sourcePreviewPath":"assets/additions/crevasse-splay/crevasse-splay-bank-uv-poster-r003/preview.webp","previewSha":"5e38bc77cc03857fee89ca11bdb92bdc5a31f828a0c35980b63940e003e5355f","displaySha":"552ce927db800960a5356ec78e0bcd04c215be2d8624415cde132435b24c0699","displayBytes":335554})
});
export const isPilotId=id=>PILOT_IDS.includes(id);
const pathMatches=u=>/^\/lowpoly-vault\/(zh-CN\/|en\/)?models\/$/.test(u.pathname);
const urlObj=value=>{try{return new URL(value);}catch{return null;}};
const local=u=>u&&PORTABLE.test(u.protocol)&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&!u.username&&!u.password;
export function isPilotGalleryRoute(value,{allowLoopback=false}={}){const u=urlObj(value);return !!(u&&pathMatches(u)&&(u.origin===HOST||(allowLoopback&&local(u))));}
/** Ordinary explicit gallery owner protection is wider than the pilot.
 * Pagination is a gallery route too; it never widens the AgX activation route. */
const ownerPathMatches=u=>/^\/lowpoly-vault\/(?:zh-CN\/|en\/)?models(?:\/page\/[1-9]\d*)?(?:\/(?:index\.html)?)?$/.test(u.pathname);
const validOwner=id=>typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id)&&!['constructor','prototype','__proto__'].includes(id);
export function isGalleryOwnerRoute(value,{allowLoopback=false}={}){const u=urlObj(value);return !!(u&&ownerPathMatches(u)&&(u.origin===HOST||(allowLoopback&&local(u))));}
export function requestedGalleryOwner(value){const u=urlObj(value);if(!u||!isGalleryOwnerRoute(value,{allowLoopback:true}))return null;const ids=u.searchParams.getAll('model');return ids.length===1&&validOwner(ids[0])?ids[0]:null;}
/** Pilot eligibility remains restricted to the original two IDs and route. */
export function requestedPilotOwner(value){const id=requestedGalleryOwner(value);return isPilotGalleryRoute(value,{allowLoopback:true})&&isPilotId(id)?id:null;}
export function readPilotHeadBinding(doc){const p=[...(doc?.querySelectorAll?.('link[data-gallery-catalog]')||[])],m=[...(doc?.querySelectorAll?.('meta[name=gallery-source-commit]')||[])];return {headRelease:m.length===1?m[0].content:null,preloadPath:p.length===1?p[0].dataset.galleryCatalog:null};}
export const fullRelease=value=>typeof value==='string'&&HEX40.test(value)?value:null;
export function trustedNativeOwnerHeader(document,compiledRelease){const token=fullRelease(compiledRelease),head=readPilotHeadBinding(document);return !!token&&head.headRelease===token&&['assets/gallery-'+token+'.json','assets/gallery-browse-'+token+'.json'].includes(head.preloadPath);}
export function explicitOwnerMount(owner,loaded){
 if(!owner)return {allow:true,asset:null};
 if(!loaded?.catalog?.pilotRelease?.trustedRelease)return {allow:false,asset:null};
 // A trusted index's absent ID is a real unknown: the existing main missing
 // banner/recommendation may mount. A stale index is never this permission.
 const rows=(loaded.models||[]).filter(row=>row.id===owner);
 return {allow:rows.length<=1,asset:rows.length===1?rows[0]:null};
}
export function canAdoptNativeOwner(owner,asset,native,pic,baseURI,nativeReleaseTrusted){
 try{return !!(asset&&asset.id===owner&&!isPilotId(owner)&&nativeReleaseTrusted&&native?.dataset.pilotOwnerBound===owner&&pic?.dataset.modelId===owner&&pic.dataset.glbSha===asset.sha256?.glb&&HEX64.test(pic.dataset.glbSha||'')&&pic.dataset.source==='canonical'&&pic.dataset.state==='ready'&&pic.complete&&pic.naturalWidth>0&&pic.currentSrc===new URL('/lowpoly-vault/'+(asset.galleryPosters?.detail||asset.preview),baseURI).href);}catch{return false;}
}
export function makeGalleryReleaseIdentity(release,registry=null){const token=fullRelease(release);if(!token)return null;return {version:1,source_commit:token,pilot:validRegistry(registry,token)?{profile:PILOT_PROFILE,registry_sha256:registry.registry_sha256,source_closure_key:registry.source_closure_key}:null};}
const exact=(a,b)=>a&&b&&typeof a==='object'&&typeof b==='object'&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>Object.hasOwn(a,k)&&a[k]===b[k]);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const roleEq=(a,b)=>a&&b&&a.path===b.path&&a.bytes===b.bytes&&a.sha256===b.sha256;
export function pilotBindingField(record,registry){return {version:1,profile:PILOT_PROFILE,revision:record.revision,release_commit:registry.source_commit,source_closure_key:registry.source_closure_key,capture_key:record.key,source_glb_path:record.raw.path,source_glb_bytes:record.raw.bytes,source_glb_sha256:record.raw.sha256,transport_path:record.web.path,transport_bytes:record.web.bytes,transport_sha256:record.web.sha256,previous_detail_path:record.oldD.path,previous_detail_sha256:record.oldD.sha256,previous_detail_bytes:record.oldD.bytes,previous_wheel_path:record.oldW.path,previous_wheel_sha256:record.oldW.sha256,previous_wheel_bytes:record.oldW.bytes,source_preview_sha256:record.previewSha,path:record.display.path,sha256:record.display.sha256,bytes:record.display.bytes,raster_size:1536};}
const pathSafe=p=>typeof p==='string'&&!/[\\\u0000-\u001f?#%:]/.test(p)&&!p.startsWith('/')&&p.split('/').every(k=>k&&k!=='.'&&k!=='..');
function validPin(pin,prefix){return pin&&pathSafe(pin.path)&&pin.path.startsWith(prefix)&&positive(pin.bytes)&&HEX64.test(pin.sha256||'');}
const sameCamera=(a,b)=>a&&b&&a.azimuth===b.azimuth&&a.elevation===b.elevation&&a.zoom===b.zoom&&a.aspect===b.aspect&&Array.isArray(a.offset)&&Array.isArray(b.offset)&&a.offset.length===2&&b.offset.length===2&&a.offset.every((x,i)=>x===b.offset[i]);
function validRegistry(registry,token){if(!registry||registry.version!==1||registry.profile!==PILOT_PROFILE||registry.source_commit!==token||!HEX64.test(registry.registry_sha256||'')||!HEX64.test(registry.source_closure_key||'')||!registry.entries||Object.keys(registry.entries).length!==2)return false;return PILOT_IDS.every(id=>{const r=registry.entries[id];return r?.id===id&&HEX64.test(r.key||'')&&typeof r.revision==='string'&&validPin(r.raw,'assets/')&&validPin(r.web,'assets/')&&validPin(r.oldD,'gallery/')&&validPin(r.oldW,'gallery/')&&HEX64.test(r.previewSha||'')&&typeof r.sourcePreviewPath==='string'&&validPin(r.display,'detail-live-agx-pilot-v1/')&&r.display.path===`detail-live-agx-pilot-v1/${id}-${r.display.sha256.slice(0,16)}.webp`&&r.display.width===1536&&r.display.height===1536&&r.display.fullDecodedRGBAExact===true&&r.raw.sha256===PILOT_STATIC_PINS[id].raw&&r.raw.path===PILOT_STATIC_PINS[id].rawPath&&r.raw.bytes===PILOT_STATIC_PINS[id].rawBytes&&r.web.path===PILOT_STATIC_PINS[id].webPath&&r.web.sha256===PILOT_STATIC_PINS[id].webSha&&r.web.bytes===PILOT_STATIC_PINS[id].webBytes&&!r.webProfile&&r.revision===PILOT_STATIC_PINS[id].revision&&r.oldD.path===PILOT_STATIC_PINS[id].oldD&&r.oldD.sha256===PILOT_STATIC_PINS[id].oldDSha&&r.oldD.bytes===PILOT_STATIC_PINS[id].oldDBytes&&r.oldW.path===PILOT_STATIC_PINS[id].oldW&&r.oldW.sha256===PILOT_STATIC_PINS[id].oldWSha&&r.oldW.bytes===PILOT_STATIC_PINS[id].oldWBytes&&r.sourcePreviewPath===PILOT_STATIC_PINS[id].sourcePreviewPath&&r.previewSha===PILOT_STATIC_PINS[id].previewSha&&sameCamera(r.camera,{azimuth:42,elevation:23.3,zoom:1,aspect:1,offset:[0,0]});});}
export const COMPILED_PILOT_REGISTRY=registryForRelease(compiledStamp,{allowPrivatePending:import.meta.env?.VITE_PILOT_LOCAL_TEST==='true'});
function validRow(asset,record,registry){try{const roles=resolveGlbRoles(asset);return asset.id===record.id&&roleEq(roles.raw,record.raw)&&roleEq(roles.web,record.web)&&(roles.profile||null)===(record.webProfile||null)&&asset.galleryPosters?.detail===record.oldD.path&&asset.galleryPosters?.wheel===record.oldW.path&&[record.sourcePreviewPath,record.oldD.path].includes(asset.preview)&&sameCamera(asset.wheelSpec,record.camera)&&!asset.detailPresentation&&!asset.liveDetailDisplay&&exact(asset.agxDetailDisplay,pilotBindingField(record,registry));}catch{return false;}}
/** Used by exact build and selected current runtime; never trust an arbitrary
 * delivered row alone. Future new-display bytes come from build-verified
 * descriptor, not historical static display sample pins. */
export function pilotBoundRecord(asset,registry=COMPILED_PILOT_REGISTRY){const r=registry?.entries?.[asset?.id];return isPilotId(asset?.id)&&r&&validRow(asset,r,registry)?r:null;}
/** Authoritative release identity comes from the returned response CONTENT and
 * actual URL (not merely a versioned request name) + compiled token + SSR tag.
 * Treat malformed/missing registry as fail-closed OLD pair on trusted release;
 * treat malformed/stale release itself as same-owner STATIC ONLY. */
export function verifyPilotHandshake({url,compiledRelease,headRelease,preloadPath,requestPath,responseURL,redirected=false,index,registry=COMPILED_PILOT_REGISTRY,allowLoopback=false,isPhone=false,wire=false}={}){
 const token=fullRelease(compiledRelease),u=urlObj(url);const result=(trustedRelease,eligibleIds,reason)=>Object.freeze({trustedRelease,eligibleIds:Object.freeze([...eligibleIds]),reason,release:trustedRelease?token:null});
 if(!isGalleryOwnerRoute(url,{allowLoopback})||!token||headRelease!==token||!u||redirected)return result(false,[],'untrusted-route-or-release');
 const expected=['assets/gallery-'+token+'.json','assets/gallery-browse-'+token+'.json'];if(!expected.includes(requestPath)||preloadPath!==requestPath||responseURL!==new URL('/lowpoly-vault/'+requestPath,u.origin).href)return result(false,[],'untrusted-catalog-response-path');
 const stamp=index?.gallery_release;if(!stamp||stamp.version!==1||stamp.source_commit!==token||!Object.hasOwn(stamp,'pilot')||index.version!==1||index.kind!=='gallery-display-v1'||!Array.isArray(index.assets)||index.total!==index.assets.length||index.review_only!==false)return result(false,[],'untrusted-catalog-content-release');
 // A production registry must be present in the confirmed current build; old
 // or tampered generated rows alone can NEVER make AgX available.
 if(!validRegistry(registry,token)||!exact(stamp.pilot,{profile:PILOT_PROFILE,registry_sha256:registry.registry_sha256,source_closure_key:registry.source_closure_key}))return result(true,[],'trusted-old-pair-registry-not-enabled');
 if(!isPilotGalleryRoute(url,{allowLoopback})||(registry.private_pending_rebind===true&&!local(u))||isPhone||wire)return result(true,[],'nonpilot-route-mobile-or-wire-old-pair');
 const explicitIds=u.searchParams.getAll('model');
 if(explicitIds.length>1||(explicitIds.length===1&&!index.assets.some(row=>row.id===explicitIds[0])))return result(true,[],'ambiguous-or-unknown-url-old-pair');
 if(u.searchParams.has('private-detail-display')||u.searchParams.has('private-detail-lighting')||u.searchParams.has('private-capture-key'))return result(true,[],'private-query-never-activates-production');
 const eligible=PILOT_IDS.every(id=>index.assets.filter(a=>a.id===id).length===1&&validRow(index.assets.find(a=>a.id===id),registry.entries[id],registry));return result(true,eligible?PILOT_IDS:[] ,eligible?'exact-two-pilot-rows':'trusted-old-pair-stale-or-wrong-profile-row');
}
export function pilotDecision(id,context){if(!isPilotId(id))return 'existing';if(!context?.trustedRelease)return 'static-only';return Array.isArray(context.eligibleIds)&&context.eligibleIds.includes(id)?'paired-candidate':'old-pair';}
/** The startup guard belongs to the current selection, not a permanent URL ID.
 * A real runtime selection can supersede it before the first image finishes. */
export function bindPendingOwnerGuard(html,id){const d=html?.dataset;if(!d||!(d.pilotOwnerPending==='true'||d.pilotMediaPending==='true')||!d.pilotOwnerRequest||!id)return false;if(d.pilotOwnerRequest!==id){d.pilotOwnerRequest=id;d.pilotOwnerPending='true';d.pilotMediaPending='true';}return true;}
export function clearSettledOwnerGuard(html,id){const d=html?.dataset;if(d?.pilotOwnerRequest===id&&d.pilotOwnerPending!=='true'&&d.pilotMediaPending!=='true'){delete d.pilotOwnerRequest;return true;}return false;}
/** Same-owner static fallback only from the exact approved native row. Never
 * set the default image src or put a new AgX image into an ACES-only state. */
// Identity predicate for offline pin checks only; never authorizes runtime
// metadata, assets or downloads from an untrusted catalog.
export function safePilotAssetOld(asset){try{const pin=PILOT_STATIC_PINS[asset?.id],roles=resolveGlbRoles(asset);return !!(pin&&roles.raw.sha256===pin.raw&&roles.raw.path===pin.rawPath&&roles.raw.bytes===pin.rawBytes&&roles.web.sha256===pin.webSha&&roles.web.path===pin.webPath&&roles.web.bytes===pin.webBytes&&asset.galleryPosters?.detail===pin.oldD&&asset.galleryPosters?.wheel===pin.oldW);}catch{return false;}}
export function sameOwnerOldD(owner,row,baseURI){try{const pin=PILOT_STATIC_PINS[owner];if(!pin||row?.dataset?.id!==owner||row.dataset.pilotRaw!==pin.raw||row.dataset.pilotRevision!==pin.revision)return null;const base=urlObj(baseURI),target=base&&new URL(row.dataset.poster||'',base);if(!target||target.origin!==base.origin||target.search||target.hash||target.pathname!=='/lowpoly-vault/'+pin.oldD)return null;return target.href;}catch{return null;}}
// Ordinary native fallback is authorized only by a current exact HTML stamp
// and the real parser's same-ID binding. Its URL is the generated row's safe
// local raster, never derived from a mismatched catalog.
export function sameOwnerNativeD(owner,row,baseURI){
 try{if(!validOwner(owner)||row?.dataset?.id!==owner||!HEX64.test(row.dataset.ownerRaw||''))return null;const base=urlObj(baseURI),target=base&&new URL(row.dataset.poster||'',base);if(!target||target.origin!==base.origin||target.search||target.hash||row.dataset.poster!==target.pathname||!target.pathname.startsWith('/lowpoly-vault/'))return null;const p=target.pathname.slice('/lowpoly-vault/'.length);return pathSafe(p)&&['assets/','gallery/','detail-presentations/','wheel-presentations/'].some(prefix=>p.startsWith(prefix))?target.href:null;}catch{return null;}
}
export function restorePilotStaticOwner(root,document,owner){return isPilotId(owner)?restoreGalleryStaticOwner(root,document,owner):false;}
export function restoreGalleryStaticOwner(root,document,owner,{nativeReleaseTrusted=false}={}){
 if(!validOwner(owner)||!root)return false;
 const image=root.querySelector('#detail-poster'),matches=[...root.querySelectorAll('.slot')].filter(x=>x.dataset.id===owner),row=matches.length===1?matches[0]:null;
 const old=isPilotId(owner)?sameOwnerOldD(owner,row,document.baseURI):(nativeReleaseTrusted&&image?.dataset.glbSha===row?.dataset?.ownerRaw?sameOwnerNativeD(owner,row,document.baseURI):null);
 const html=document.documentElement,fields=[...root.querySelectorAll('.heading,.download-card')];
 // A stale HTML document may not contain the NEW head guard/style. Once the
 // new JS executes and detects this situation, conceal any unproven old owner
 // explicitly, not merely by setting an attribute that old CSS ignores.
 html.dataset.pilotOwnerPending='true';html.dataset.pilotMediaPending='true';
 for(const n of fields){n.style.visibility='hidden';n.inert=true;n.setAttribute('aria-hidden','true');}
 const existingOwner=!!(old&&image&&image.dataset.modelId===owner&&root.dataset.pilotOwnerBound===owner&&image.src===old);
 if(image){image.onload=image.onerror=null;image.style.visibility='hidden';if(!existingOwner)image.removeAttribute('src');}
 let status=root.querySelector('#pilot-owner-status');if(!status){const stage=root.querySelector('#detail');if(stage){status=document.createElement('span');status.id='pilot-owner-status';status.setAttribute('role','status');status.style.cssText='position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:3;padding:.55em .8em;border-radius:.7rem;background:var(--vault-panel,#f9f7f1);color:var(--vault-text,#383832);font-size:.875rem;pointer-events:none';stage.append(status);}}
 const showStatus=(text)=>{if(status){status.hidden=false;status.textContent=text;}};
 const unavailable=()=>showStatus(html.lang==='zh-CN'?'当前模型预览暂不可用':'Selected model preview unavailable');
 if(!old||!image||image.dataset.modelId!==owner||root.dataset.pilotOwnerBound!==owner){unavailable();return false;}
 // Proven native parser already bound all exact same-owner fields. Show those,
 // but not an image until this very old-D request has decoded successfully.
 for(const n of fields){n.style.removeProperty('visibility');n.inert=false;n.removeAttribute('aria-hidden');}
 delete html.dataset.pilotOwnerPending;image.dataset.state='loading';showStatus(html.lang==='zh-CN'?'正在加载当前模型预览…':'Loading the selected preview…');
 let generation=0;const active=()=>root.querySelector('#detail-poster')===image&&image.dataset.modelId===owner&&image.src===old;
 const fail=()=>{if(!active())return;generation++;image.dataset.state='error';image.style.visibility='hidden';unavailable();};
 const reveal=()=>{if(!active()||image.currentSrc!==old||!image.complete||!image.naturalWidth)return;const n=++generation;const ready=()=>{if(n!==generation||!active()||image.currentSrc!==old||!image.complete||!image.naturalWidth)return;image.dataset.state='ready';image.style.visibility='visible';if(status)status.hidden=true;delete html.dataset.pilotMediaPending;clearSettledOwnerGuard(html,owner);};try{if(typeof image.decode==='function')Promise.resolve(image.decode()).then(ready,()=>{if(n===generation)fail();});else ready();}catch{if(n===generation)fail();}};
 image.onload=reveal;image.onerror=fail;if(!existingOwner)image.src=old;reveal();return true;
}
