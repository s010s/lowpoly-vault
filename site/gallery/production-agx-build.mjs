/** Node-only production descriptor gate. Source closure excludes its own generated
 * descriptor and display bytes; every existing/new physical asset is exact.
 * Null descriptor keeps the entire ordinary release unchanged. */
import {readFile,realpath} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import CAPTURE from './production-agx-capture-record.mjs';
import {PILOT_PROFILE,PILOT_IDS,PILOT_STATIC_PINS,registryForRelease,pilotBoundRecord} from './pilot-production-core.js';
import {resolveGlbRoles} from '../glb-roles.mjs';
const H=b=>createHash('sha256').update(b).digest('hex');
const safe=p=>typeof p==='string'&&!p.startsWith('/')&&!/[\\\u0000-\u001f?#%:]/.test(p)&&p.split('/').every(k=>k&&k!=='.'&&k!=='..');
const need=(x,m)=>{if(!x)throw Error('Production AgX exact build: '+m);};
async function exactFile(root,path,pin){
 need(safe(path)&&Number.isSafeInteger(pin?.bytes)&&pin.bytes>0&&/^[a-f0-9]{64}$/.test(pin.sha256||''),'invalid binding '+path);
 const f=resolve(root,path);need(f.startsWith(resolve(root)+sep)&&await realpath(f)===f,'nonlocal or symlink '+path);
 const b=await readFile(f);need(b.length===pin.bytes&&H(b)===pin.sha256,'source/output bytes differ '+path);return b;
}
const eq=(a,b)=>a&&b&&a.path===b.path&&a.bytes===b.bytes&&a.sha256===b.sha256;
const camera=a=>a?.azimuth===42&&a.elevation===23.3&&a.zoom===1&&a.aspect===1&&Array.isArray(a.offset)&&a.offset.length===2&&a.offset.every(x=>x===0);
export const hasProductionAgxDescriptor=()=>CAPTURE!==null;
export async function validateProductionAgxBuild(root=process.cwd(),token=process.env.VITE_RELEASE_CATALOG_TOKEN||''){
 if(!CAPTURE)return null;
 const privatePending=CAPTURE.private_pending_rebind===true;need(!privatePending||process.env.VITE_PILOT_LOCAL_TEST==='true','private pending rebind may not enter normal production build');
 const registry=registryForRelease(token,{allowPrivatePending:privatePending&&process.env.VITE_PILOT_LOCAL_TEST==='true'});need(registry,'missing full actual release or invalid two-item registry');
 const {registry_sha256,...signed}=CAPTURE;need(H(JSON.stringify(signed))===registry_sha256,'immutable descriptor digest');
 const {key,...closure}=CAPTURE.source_closure||{};need(key&&key===CAPTURE.source_closure_key&&H(JSON.stringify(closure))===key&&Array.isArray(closure.inputs)&&closure.inputs.length>=38,'capture closure key');
 need(new Set(closure.inputs.map(x=>x.path)).size===closure.inputs.length&&!closure.inputs.some(x=>x.path==='site/gallery/production-agx-capture-record.mjs'||x.path.startsWith('site/public/detail-live-agx-pilot-v1/')),'self reference or duplicate closure path');
 for(const x of closure.inputs)await exactFile(root,x.path,x);
 const manifest=JSON.parse(await readFile(resolve(root,'assets/manifest.json'),'utf8')),R=JSON.parse(await readFile(resolve(root,'site/public/gallery/resources.json'),'utf8'));
 for(const id of PILOT_IDS){
  const e=registry.entries[id],old=PILOT_STATIC_PINS[id],a=manifest.assets.filter(x=>x.id===id),p=R.posters?.[id];
  need(a.length===1,'unique source owner '+id);const asset=a[0],roles=resolveGlbRoles(asset),{key:rowKey,...row}=e;
  need(H(JSON.stringify(row))===rowKey&&e.capture?.source_closure_key===key&&(privatePending?(e.capture?.actualCurrentClosure===false&&e.capture?.pendingCurrentClosureReview===true&&/^[a-f0-9]{64}$/.test(e.capture?.priorSourceClosureKey||'')&&e.capture.priorSourceClosureKey!==key):(e.capture?.actualCurrentClosure===true&&!e.capture?.pendingCurrentClosureReview))&&e.capture?.drawToneMapping===6&&e.capture?.restoredToneMapping===4&&e.capture?.exposure===1.1&&e.capture?.actualTechnical===true&&e.capture?.actualObjective===true&&/^[a-f0-9]{64}$/.test(e.capture?.receiptSha||''),'unsigned actual capture record '+id);
  need(asset.revision===e.revision&&eq(roles.raw,e.raw)&&eq(roles.web,e.web)&&!roles.profile&&!e.webProfile&&asset.preview===e.sourcePreviewPath&&asset.sha256?.preview===e.previewSha&&asset.sha256?.blend===e.blend?.sha256&&asset.blend===e.blend?.path&&asset.blend_bytes===e.blend?.bytes,'source metadata roles '+id);
  need(p?.source_glb_sha256===e.raw.sha256&&p.detail===e.oldD.path&&p.wheel===e.oldW.path&&p.render_route===e.oldRenderRoute&&camera(p.wheelSpec)&&camera(e.camera)&&!p.detailPresentation,'canonical old image/camera source '+id);
  for(const x of [e.oldW,e.oldD]){const rs=R.files.filter(f=>f.path===x.path);need(rs.length===1&&eq(rs[0],x),'old exact R pin '+x.path);await exactFile(root,'site/public/'+x.path,x);}
  await exactFile(root,e.raw.path,e.raw);if(e.web.path!==e.raw.path)await exactFile(root,e.web.path,e.web);
  await exactFile(root,e.blend.path,e.blend);await exactFile(root,e.sourcePreviewPath,{bytes:e.sourcePreviewBytes,sha256:e.previewSha});
  need(e.display.fullDecodedRGBAExact===true&&e.display.width===1536&&e.display.height===1536&&e.display.path==='detail-live-agx-pilot-v1/'+id+'-'+e.display.sha256.slice(0,16)+'.webp','new display content address or RGBA '+id);
  await exactFile(root,'site/public/'+e.display.path,e.display);
 }
 return registry;
}
export async function verifyEmittedAgxDisplay(out,row,registry){
 const e=pilotBoundRecord(row,registry);need(e,'current resolved row identity '+row?.id);
 for(const pin of [e.display,e.oldD,e.oldW])await exactFile(out,pin.path,pin);
 return true;
}
