import {releaseCatalogPath} from '../release-catalog-path.js';
import {resolveGlbRoles} from '../glb-roles.mjs';
import {verifyPilotHandshake,readPilotHeadBinding} from './pilot-production-core.js';
import {getStoredWireframe} from '../shared-ui.js';
/** The release manifest owns membership. Reviewed resources only decorate matching bytes. */
import {parseRoute,routeHref} from '../routes.js';
import {siteRoot,assetURL} from './urls.js';
export {siteRoot,assetURL};
export let models=[];
export let catalog={};
const safePath=(value,prefix)=>typeof value==='string'&&value.startsWith(prefix)&&!/[\\\u0000-\u001f?#%]/.test(value)&&value.split('/').every(part=>part&&part!=='.'&&part!=='..');
const safePreviewPath=value=>['assets/','gallery/','detail-presentations/','wheel-presentations/'].some(prefix=>safePath(value,prefix));
export function validateGalleryModels(index,{allowReview=false}={}){
 if(index?.kind!=='gallery-display-v1'||(index.review_only&&!allowReview)||!Array.isArray(index.assets))throw new Error('Published gallery unavailable.');
 const ids=new Set();
 for(const asset of index.assets){
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(asset.id||'')||ids.has(asset.id)||!asset.name||!['glb','blend'].every(key=>safePath(asset[key],'assets/'))||!safePreviewPath(asset.preview)||!Array.isArray(asset.worlds)||!Array.isArray(asset.packs))throw new Error('Invalid gallery model.');
  if(asset.galleryPosters&&!['wheel','detail'].every(key=>safePath(asset.galleryPosters[key],'gallery/')||safePath(asset.galleryPosters[key],'wheel-presentations/')||safePath(asset.galleryPosters[key],'detail-presentations/')))throw new Error('Invalid gallery poster.');
  const roles=resolveGlbRoles(asset);
  if(roles.split&&!safePath(roles.web.path,'assets/'))throw new Error('Invalid gallery model web role.');
  ids.add(asset.id);
 }
 return index.assets;
}
/** Only generated, membership-matching facets can supply browser labels. */
export function validateGalleryCatalog(index, prepared, { reviewOnly = false } = {}) {
  if (!index || index.version !== 1 || index.total !== prepared.length || index.review_only !== reviewOnly) throw new Error('Catalog index does not match the published manifest.');
  const validId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id) && !['constructor','prototype','__proto__'].includes(id);
  const validLabel = label => label && typeof label === 'object' && !Array.isArray(label) && Object.keys(label).length === 2 && ['en','zh'].every(lang => typeof label[lang] === 'string' && label[lang].trim() && !/[\u0000-\u001f\u007f]/.test(label[lang]));
  for (const kind of ['worlds','packs']) {
    const expected = new Map();
    for (const model of prepared) for (const id of new Set(model[kind])) {
      if (!validId(id)) throw new Error('Invalid manifest facet.');
      if (!expected.has(id)) expected.set(id, new Set());
      expected.get(id).add(model.id);
    }
    if (!Array.isArray(index[kind]) || index[kind].length !== expected.size) throw new Error('Catalog facets do not match the published manifest.');
    const seen = new Set();
    for (const facet of index[kind]) {
      if (!facet || !validId(facet.id) || seen.has(facet.id) || !expected.has(facet.id) || facet.count !== expected.get(facet.id).size || (facet.name !== undefined && !validLabel(facet.name)) || (facet.description !== undefined && !validLabel(facet.description))) throw new Error('Invalid or mismatched catalog facet.');
      seen.add(facet.id);
      if (facet.asset_ids !== undefined && (!Array.isArray(facet.asset_ids) || facet.asset_ids.length !== new Set(facet.asset_ids).size || facet.asset_ids.length !== expected.get(facet.id).size || facet.asset_ids.some(id => !expected.get(facet.id).has(id)))) throw new Error('Catalog pack owners do not match the published manifest.');
    }
  }
  return index;
}
let loadGeneration = 0;
export async function loadGalleryCatalog({fetchImpl=fetch,signal}={}) {
  const generation = ++loadGeneration;
  const read=async path=>{const response=await fetchImpl(assetURL(path),{signal});if(!response.ok)throw new Error(`Catalog request failed (${response.status}).`);return {index:await response.json(),responseURL:response.url,redirected:!!response.redirected};};
  const browsePath=releaseCatalogPath('gallery-browse');
  const preload=document.querySelector?.('link[data-gallery-catalog]');
  const headBinding=readPilotHeadBinding(document);
  const requestPath=preload?.dataset.galleryCatalog===browsePath?browsePath:releaseCatalogPath('gallery');
  const {index,responseURL,redirected}=await read(requestPath);
  if (signal?.aborted) throw signal.reason || new DOMException('Catalog load aborted.','AbortError');
  if (generation !== loadGeneration) throw new DOMException('Catalog load superseded.','AbortError');
  const prepared=validateGalleryModels(index,{allowReview:document.body.dataset.reviewOnly==='true'});
  validateGalleryCatalog(index,prepared,{reviewOnly:index.review_only===true});
  // One generated response contains the resolved display fields and matching facets.
  const pilotRelease=verifyPilotHandshake({url:location.href,compiledRelease:import.meta.env?.VITE_RELEASE_CATALOG_TOKEN,...headBinding,requestPath,responseURL,redirected,index,allowLoopback:import.meta.env?.VITE_PILOT_LOCAL_TEST==='true',isPhone:globalThis.matchMedia?.('(max-width:760px)')?.matches===true,wire:getStoredWireframe()});
  models=prepared;catalog={manifest:{review_only:index.review_only},worlds:index.worlds,packs:index.packs,route:parseRoute(location.pathname,siteRoot.pathname),pilotRelease};
  return {models,catalog};
}
export const emptyFacets=()=>({worlds:[],packs:[],category:[],collection:[],triangleBand:[],triangleMax:[]});
export function readGalleryQuery(params) {
  const facets=emptyFacets();
  for(const [key,param] of [['worlds','world'],['packs','pack'],['category','category'],['collection','collection'],['triangleBand','triangleBand']])facets[key]=[...new Set(params.getAll(param).filter(value=>value&&value!=='all'))];
  const max=Number(params.get('maxTriangles'));if(Number.isFinite(max)&&max>0)facets.triangleMax=[String(max)];
  const requested=params.get('sort'),sort=['curated','name','name-desc','triangles','triangles-asc','triangles-desc'].includes(requested)?requested:'curated';
  return {query:params.get('q')||'',facets,sort};
}
export function galleryURL(state,{base=siteRoot.pathname,origin=siteRoot.origin}={}) {
  const url=new URL(routeHref({type:'models',lang:state.lang,page:state.page||0},base),origin);
  if(state.selected&&state.view!=='collection')url.searchParams.set('model',state.selected);
  if(state.query.trim())url.searchParams.set('q',state.query.trim());
  for(const [key,param] of [['worlds','world'],['packs','pack'],['category','category'],['collection','collection'],['triangleBand','triangleBand']])for(const value of state.facets[key]||[])url.searchParams.append(param,value);
  if(state.facets.triangleMax?.[0])url.searchParams.set('maxTriangles',state.facets.triangleMax[0]);
  if(state.sort!=='curated')url.searchParams.set('sort',state.sort);
  return url;
}
export const detailHref=(id,lang)=>routeHref({type:'detail',id,lang},siteRoot.pathname);
