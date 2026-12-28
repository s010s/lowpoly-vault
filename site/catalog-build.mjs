import {releaseCatalogBase,releaseCatalogPath} from './release-catalog-path.js';
import {resolveGlbRoles} from './glb-roles.mjs';
/** Derived browsing data only. This module never discovers assets or approves QA. */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { itemWorlds, itemPacks, compareCatalogNames } from './routes.js';
import { createCuration, CATALOG_DATA } from './curation.js';
import { HOME_FEATURED_SPECS } from './shared-ui.js';

export const CATALOG_SHARD_SIZE = 256;
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const label = asset => typeof asset.name === 'string' ? asset.name : asset.name?.en || asset.id;
const counts = (assets, key) => Object.fromEntries([...assets.reduce((map, asset) => {
  for (const value of (key === 'worlds' ? itemWorlds(asset) : key === 'packs' ? itemPacks(asset) : [asset[key]])) map.set(value, (map.get(value) || 0) + 1);
  return map;
}, new Map())].sort(([a], [b]) => collator.compare(a, b)));
const facets = (assets, key) => Object.entries(counts(assets, key)).map(([id, count]) => ({ id, count }));
const relativeAssetPath = value => typeof value === 'string' && value.startsWith('assets/') &&
  !/[\\\u0000-\u001f?#%]/.test(value) && !value.split('/').some(part => part === '..' || part === '.');
const relativePreviewPath = value => typeof value === 'string' &&
  ['assets/', 'gallery/', 'detail-presentations/', 'wheel-presentations/'].some(prefix => value.startsWith(prefix)) &&
  !/[\\\u0000-\u001f?#%]/.test(value) && !value.split('/').some(part => part === '..' || part === '.');

/** In-memory equivalent used by Vite. Full detail objects are referenced, never duplicated. */
export function createCatalog(manifest, { name = 'catalog', approvedOnly = false, catalogData = CATALOG_DATA, releaseToken = '' } = {}) {
  if (!manifest || !Array.isArray(manifest.assets)) throw new Error('Catalog requires an existing manifest.');
  if (approvedOnly && manifest.review_only) throw new Error('A review-only manifest cannot produce a release catalog.');
  if (!['catalog', 'catalog-review'].includes(name)) throw new Error('Invalid catalog name.');
  const { catalogMembership, WORLD_LABELS, PACK_LABELS, PACK_RECORDS } = createCuration(catalogData);
  const prefix = releaseCatalogBase(name,releaseToken);
  const normalized = manifest.assets.map(asset => ({...asset, collection:asset.collection || asset.worlds?.[0] || 'unscoped'}));
  const ids = new Set();
  for (const asset of normalized) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(asset.id || '') || ids.has(asset.id)) {
      throw new Error(`Invalid or duplicate catalog asset id: ${asset.id}`);
    }
    resolveGlbRoles(asset);
    ids.add(asset.id);
    if (!asset.name || !asset.category || !asset.collection || !relativePreviewPath(asset.preview) || !relativeAssetPath(asset.glb)) {
      throw new Error(`Invalid catalog browsing fields: ${asset.id}`);
    }
  }
  const ordered = normalized.sort(compareCatalogNames);
  const items = ordered.map(asset => ({
    id: asset.id,
    name: asset.name,
    category: asset.category,
    collection: asset.collection,
    ...catalogMembership(asset),
    ...(asset.file_sizes ? { file_sizes: asset.file_sizes } : {}),
    ...(asset.downloads ? { downloads: asset.downloads } : {}),
    ...(asset.turntable ? {turntable:asset.turntable} : {}),
    preview: asset.card_preview || asset.preview,
    ...(asset.card_preview?{card_preview:asset.card_preview}:{}),
    glb: asset.glb,
    ...(resolveGlbRoles(asset).split?{glb_bytes:resolveGlbRoles(asset).raw.bytes,web_glb:asset.web_glb,web_glb_bytes:asset.web_glb_bytes,web_glb_source_sha256:asset.web_glb_source_sha256,...(resolveGlbRoles(asset).profile?{web_glb_profile:resolveGlbRoles(asset).profile}:{}),sha256:{glb:asset.sha256.glb,web_glb:asset.sha256.web_glb}}:{}),
    triangles: Number.isFinite(asset.triangles) ? asset.triangles : null,
    detail: `${prefix}/details/${asset.id}.json`
  }));
  const shards = new Map();
  const descriptors = [];
  for (let offset = 0; offset < items.length; offset += CATALOG_SHARD_SIZE) {
    const part = items.slice(offset, offset + CATALOG_SHARD_SIZE);
    const path = `${prefix}/shards/${String(descriptors.length).padStart(5, '0')}.json`;
    shards.set(path, { version: 1, items: part });
    descriptors.push({ path, count: part.length, categories: counts(part, 'category'), collections: counts(part, 'collection'), worlds: counts(part, 'worlds'), packs: counts(part, 'packs') });
  }
  const byId = new Map(items.map(item => [item.id, item]));
  const featured = HOME_FEATURED_SPECS.map(spec => {
    const pick = byId.get(spec.id) || items.find(item => item.category === spec.category);
    if (!pick) return null;
    return { category: spec.category, num: spec.num, id: pick.id, name: pick.name, preview: pick.preview };
  }).filter(Boolean);
  const index = {
    version: 1,
    total: items.length,
    review_only: manifest.review_only === true,
    shardSize: CATALOG_SHARD_SIZE,
    categories: facets(items, 'category'),
    collections: facets(items, 'collection'),
    worlds: facets(items, 'worlds').map(facet => ({...facet, ...(WORLD_LABELS[facet.id] ? {name:WORLD_LABELS[facet.id]} : {})})),
    packs: facets(items, 'packs').map(facet => ({...facet, ...(PACK_LABELS[facet.id] ? {name:PACK_LABELS[facet.id]} : {}), ...(PACK_RECORDS[facet.id] ? {description:PACK_RECORDS[facet.id].description,asset_ids:PACK_RECORDS[facet.id].asset_ids.filter(id=>ids.has(id))} : {})})),
    featured,
    shards: descriptors,
    initial: items.slice(0, 24),
    detailBase: `${prefix}/details/`
  };
  for (const key of ['license', 'code_license', 'author', 'attribution_url', 'release_status', 'quality_status']) {
    if (manifest[key] !== undefined) index[key] = manifest[key];
  }
  return { index, shards, details: new Map(ordered.map(asset => [`${prefix}/details/${asset.id}.json`, asset])) };
}

/** Write a catalog beneath a site output root, using only the supplied manifest. */
async function writeCatalogOnce(manifest,outDir,options) {
  const name = options.name || 'catalog';
  const catalog = createCatalog(manifest, { ...options, name });
  const root = join(outDir, releaseCatalogBase(name,options.releaseToken));
  await rm(root, { recursive: true, force: true });
  await mkdir(join(root, 'shards'), { recursive: true });
  await mkdir(join(root, 'details'), { recursive: true });
  for (const [path, value] of [...catalog.shards, ...catalog.details]) {
    await writeFile(join(outDir, path), `${JSON.stringify(value)}\n`);
  }
  const indexPath = join(outDir,releaseCatalogPath(name,options.releaseToken||''));
  await mkdir(dirname(indexPath), { recursive: true });
  await writeFile(indexPath, `${JSON.stringify(catalog.index)}\n`);
  return catalog.index;
}

export async function writeCatalog(manifest,outDir,options={}) {
 const index=await writeCatalogOnce(manifest,outDir,options);
 const token=process.env.VITE_RELEASE_CATALOG_TOKEN||'';
 if((options.name||'catalog')==='catalog'&&releaseCatalogBase('catalog',token)!=='assets/catalog') {
  await writeCatalogOnce(manifest,outDir,{...options,releaseToken:token});
 }
 return index;
}
