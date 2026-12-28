import {releaseCatalogPath} from '../release-catalog-path.js';
import {resolveGlbRoles} from '../glb-roles.mjs';
import {makeGalleryReleaseIdentity,pilotBindingField,PILOT_IDS} from './pilot-production-core.js';
import {validateProductionAgxBuild,verifyEmittedAgxDisplay} from './production-agx-build.mjs';
/** Build-time presentation resolution. Provenance remains in the full manifest;
 * the browser receives the exact display fields after these source-bound checks. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {resolveGalleryPoster} from './wheel-presentations.js';
import {resolveDesktopHeadingBounds} from './detail-heading-policy.js';
import {createCatalog} from '../catalog-build.mjs';
import {validateGalleryCatalog,validateGalleryModels} from './catalog-source.js';
const safeAssetPath=value=>typeof value==='string'&&value.startsWith('assets/')&&!/[\\\u0000-\u001f?#%]/.test(value)&&!value.split('/').some(part=>!part||part==='.'||part==='..');
const safePreviewPath=value=>typeof value==='string'&&['assets/','gallery/','detail-presentations/','wheel-presentations/'].some(prefix=>value.startsWith(prefix))&&!/[\\\u0000-\u001f?#%]/.test(value)&&!value.split('/').some(part=>!part||part==='.'||part==='..');
export function prepareModels(manifest,resources={}, {allowReview=false}={}) {
  if((manifest?.review_only&&!allowReview)||!Array.isArray(manifest?.assets))throw new Error('Published catalog unavailable.');
  const ids=new Set();
  return manifest.assets.map(asset=>{
    if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(asset.id||'')||ids.has(asset.id)||!asset.name||!['glb','blend'].every(key=>safeAssetPath(asset[key]))||!safePreviewPath(asset.preview))throw new Error('Invalid published model.');
    ids.add(asset.id);
    const poster=resolveGalleryPoster(asset,resources),matching=!!poster;
    const desktopHeadingBounds=resolveDesktopHeadingBounds(asset,poster,resources);
    const {detailPresentation:untrustedDetailPresentation,galleryPosters:untrustedPosters,wheelSpec:untrustedWheelSpec,desktopHeadingBounds:untrustedHeadingBounds,...sourceAsset}=asset;
    return {...sourceAsset,author:asset.author||manifest.author||'Leon Made This / s010s',license:asset.license||manifest.license||'CC-BY-4.0',source_url:asset.source_url||manifest.attribution_url||'https://github.com/s010s/lowpoly-vault',worlds:asset.worlds||[asset.collection].filter(Boolean),packs:asset.packs||[],glb_bytes:asset.glb_bytes||asset.file_sizes?.glb||0,blend_bytes:asset.blend_bytes||asset.file_sizes?.blend||0,
      ...(poster?.detailPresentation?{detailPresentation:poster.detailPresentation}:{}),
      ...(desktopHeadingBounds?{desktopHeadingBounds}:{}),
      ...(matching?{galleryPosters:{detail:poster.detail,wheel:poster.wheel},wheelSpec:poster.wheelSpec}:{})};
  });
}

export const DISPLAY_FIELDS=['id','name','category','collection','worlds','packs','glb','blend','preview','glb_bytes','blend_bytes','dimensions','units','axes','blender_unit_scale','triangles','description','reconstruction_notes','scientific_scope','sources','source_url','author','license','downloads','galleryPosters','wheelSpec','detailPresentation','desktopHeadingBounds'];
export function createGalleryCatalog(manifest,resources, {index=createCatalog(manifest).index,allowReview=false}={}){
 const prepared=prepareModels(manifest,resources,{allowReview});
 const assets=prepared.map(asset=>{
  const roles=resolveGlbRoles(asset);
  return {...Object.fromEntries(DISPLAY_FIELDS.filter(key=>asset[key]!==undefined).map(key=>[key,asset[key]])),
    ...(roles.split?{web_glb:roles.web.path,web_glb_bytes:roles.web.bytes,web_glb_source_sha256:roles.raw.sha256,...(roles.profile?{web_glb_profile:roles.profile}:{}),credits_bytes:asset.credits_bytes}:{}),
    sha256:{glb:asset.sha256?.glb,...(roles.split?{web_glb:roles.web.sha256,blend:asset.sha256?.blend,credits:asset.sha256?.credits}:{})}};
 });
 const result={version:1,kind:'gallery-display-v1',total:assets.length,review_only:manifest.review_only===true,assets,worlds:index.worlds,packs:index.packs};
 validateGalleryModels(result,{allowReview});validateGalleryCatalog(result,assets,{reviewOnly:result.review_only});return result;
}
export async function writeGalleryCatalog(manifest,out,{root=process.cwd()}={}){
 const resources=JSON.parse(await readFile(resolve(root,'site/public/gallery/resources.json')));
 const result=createGalleryCatalog(manifest,resources);
 // A non-null descriptor is an exact build gate, not an opt-out fallback.
 const token=process.env.VITE_RELEASE_CATALOG_TOKEN||'',registry=await validateProductionAgxBuild(root,token);
 if(registry){for(const id of PILOT_IDS){const row=result.assets.find(a=>a.id===id);if(!row)throw Error('Missing exact AgX pilot row '+id);row.agxDetailDisplay=pilotBindingField(registry.entries[id],registry);await verifyEmittedAgxDisplay(out,row,registry);}}
 const releaseIdentity=makeGalleryReleaseIdentity(token,registry);
 if(releaseIdentity)result.gallery_release=releaseIdentity;
 // Only opt-in heading bounds authorize this byte gate. Check the actual
 // emitted right poster before advertising the extent; no global media rehash.
 for(const asset of result.assets){
  const pin=asset.desktopHeadingBounds;
  if(!pin)continue;
  const bytes=await readFile(resolve(out,asset.galleryPosters.detail));
  if(bytes.length!==pin.detail_bytes||createHash('sha256').update(bytes).digest('hex')!==pin.detail_sha256)
   throw new Error('Desktop heading right raster payload differs: '+asset.id);
 }
 const body=JSON.stringify(result)+'\n';
 await writeFile(resolve(out,'assets/gallery.json'),body);
 const pinned=releaseCatalogPath('gallery',process.env.VITE_RELEASE_CATALOG_TOKEN||'');
 if(pinned!=='assets/gallery.json')await writeFile(resolve(out,pinned),body);

 // Only a hovered wheel uses the sampled floor outline. Keep exact coordinates
 // and bind the sidecar URL to its bytes, including across rolling releases.
 await mkdir(resolve(out,'assets/gallery-hover'),{recursive:true});
 const assets=[];
 for(const asset of result.assets){
  if(!asset.wheelSpec?.floorPoints){assets.push(asset);continue;}
  const {floorPoints,...wheelSpec}=asset.wheelSpec;
  const points=JSON.stringify(floorPoints);
  const digest=createHash('sha256').update(points).digest('hex');
  await writeFile(resolve(out,'assets/gallery-hover',digest+'.json'),points);
  assets.push({...asset,wheelSpec:{...wheelSpec,hoverPointsHash:digest}});
 }
 const browsePath=releaseCatalogPath('gallery-browse',process.env.VITE_RELEASE_CATALOG_TOKEN||'');
 await writeFile(resolve(out,browsePath),JSON.stringify({...result,assets})+'\n');
 return result;
}
