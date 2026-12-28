/** Manifest-only delivery: no recursive asset discovery/copying and no QA state changes. */
import { cp, mkdir, rename, readFile, realpath, stat, writeFile, readdir, rm } from 'node:fs/promises';
import { dirname, resolve, sep, extname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { catalogMembership } from './curation.js';
import { validAssetId } from './routes.js';
import { resolveGlbRoles } from './glb-roles.mjs';

export function assetFileAllowlist(manifest, { skipPreviewIds = null } = {}) {
  if (!manifest || !Array.isArray(manifest.assets)) throw new Error('A supplied manifest is required.');
  const paths = new Set();
  for (const asset of manifest.assets) {
    if (!validAssetId(asset.id)) throw new Error('Invalid asset id.');
    const roles=resolveGlbRoles(asset);
    for (const key of ['glb','blend','preview',...(roles.split?['web_glb']:[])]) {
      const path = asset[key];
      if (typeof path !== 'string' || !path.startsWith('assets/') || /[\\\u0000-\u001f?#%]/.test(path) || path.split('/').some(p => p === '.' || p === '..') ||
        !(key === 'preview' ? ['.png','.jpg','.jpeg','.webp'].includes(extname(path).toLowerCase()) : extname(path) === (key==='web_glb'?'.glb':`.${key}`))) throw new Error(`Unsafe ${key} delivery path: ${asset.id}`);
      if (path.split('/').some(p => /^(qa|experiments?|references?|research)$/i.test(p))) throw new Error(`Non-release directory in asset path: ${path}`);
      if (key !== 'preview' || !skipPreviewIds?.has(asset.id)) paths.add(path);
    }
  }
  return [...paths].sort();
}
export async function enrichManifest(manifest, root = process.cwd(), { verifyHashes = true, includeBundles = true, previewById = null } = {}) {
  assetFileAllowlist(manifest);
  const assetRoot = await realpath(resolve(root,'assets'));
  const assets = [];
  for (const asset of manifest.assets) {
    const roles=resolveGlbRoles(asset),file_sizes = {};
    for (const key of ['glb','blend','preview',...(roles.split?['web_glb']:[])]) {
      const source = await realpath(resolve(root, asset[key]));
      if (!source.startsWith(assetRoot + sep) || (roles.split && (key==='web_glb'||key==='glb') && source!==resolve(root,asset[key]))) throw new Error(`Asset symlink escapes asset root: ${asset[key]}`);
      const info = await stat(source);
      if (!info.isFile() || !info.size) throw new Error(`Empty or non-file asset: ${asset[key]}`);
      if (roles.split && (key==='web_glb'||key==='glb')){
        const pin=key==='web_glb'?roles.web:roles.raw;
        if(info.size!==pin.bytes||createHash('sha256').update(await readFile(source)).digest('hex')!==pin.sha256)throw new Error(`GLB role pin differs: ${asset[key]}`);
      }
      if (key !== 'preview' && key !== 'web_glb') file_sizes[key] = info.size;
      if (verifyHashes && asset.sha256?.[key] && createHash('sha256').update(await readFile(source)).digest('hex') !== asset.sha256[key]) throw new Error(`Asset differs from approved manifest checksum: ${asset[key]}`);
    }
    let material_count;
    try { const qa = JSON.parse(await readFile(resolve(root,dirname(asset.glb),'qa.json'),'utf8'));
      if (['pass','pass_with_warnings'].includes(qa.glb?.status) && Number.isInteger(qa.glb.materials) && qa.glb.materials >= 0 && qa.glb.sha256 && qa.glb.sha256 === asset.sha256?.glb) material_count = qa.glb.materials;
    } catch(error) { if (error.code !== 'ENOENT') throw error; }
    const {material_count:ignoredMaterialCount,qa:privateQaPath,zipVersioned:rawZipVersioned,...sourceAsset}=asset;
    const downloads = {
      glb: asset.glb,
      blend: asset.blend,
      ...(includeBundles ? { bundle: `assets/downloads/${asset.id}.zip` } : {}),
      credits: `assets/downloads/${asset.id}-CREDITS.txt`,
    };
    assets.push({
      ...sourceAsset,
      ...(includeBundles && rawZipVersioned !== undefined ? { zipVersioned: rawZipVersioned } : {}),
      ...(previewById?.has(asset.id) ? { preview: previewById.get(asset.id) } : {}),
      ...catalogMembership(asset),
      file_sizes,
      glb_bytes: file_sizes.glb,
      blend_bytes: file_sizes.blend,
      ...(material_count === undefined ? {} : { material_count }),
      downloads,
    });
  }
  return {...manifest, assets};
}
export function creditText(asset, manifest) {
  const title = typeof asset.name === 'string' ? asset.name : asset.name?.en || asset.id;
  if(asset.production_release){return `${title}\n${asset.name?.zh||''}\n\nCreator: ${asset.author||manifest.author}\nProject: ${manifest.attribution_url||'https://github.com/s010s/lowpoly-vault'}\nLicense: CC-BY-4.0\nhttps://creativecommons.org/licenses/by/4.0/\n\n${asset.description.en}\n${asset.description.zh}\n\n${['inventory-types-v1','model-task-static4-split-source-v1'].includes(asset.production_acceptance_adapter)?'Original evidence-informed geometry. Representation, scope and scientific limits are stated above.':'Original evidence-informed geometry; not a recovered historical model or intact-organism reconstruction.'}\nConsulted sources (no reference media incorporated):\n${asset.reference_credits.map(s=>s.title+' — '+s.url).join('\n')}\n\nCredit the creator, provide project and license links, and indicate your changes.\n${manifest.review_only?'LOCAL REVIEW CANDIDATE, NOT PUBLISHED.\n':''}`;}
  const successor = asset.successor_provenance?.kind === 'same-id-mesh-successor-v1' ? asset.successor_provenance : null;
  const revision = asset.revision_provenance;
  const history = successor
    ? `Same-ID geometry successor: ${asset.revision} (${successor.release_id}).\nOriginal GLB SHA-256: ${successor.previous_glb_sha256}\nOriginal source and QA records are retained unchanged as history, not reused as approval of this changed geometry.\nThis archive contains the explicitly selected successor GLB and editable Blender source. It does not imply world or physics acceptance.\n`
    : revision
    ? `Revision: ${asset.revision}\nRevision creator: ${revision.author}\nRevision source: ${revision.source_url}\nChanges: ${revision.changes}\nOriginal creator: ${revision.original_author}\nOriginal source: ${revision.original_source_url}\nOriginal GLB SHA-256: ${revision.original_glb_sha256}\nThis archive contains the accepted revision's GLB and editable Blender source. Acceptance is for its frozen brief.\n`
    : 'This archive contains the original GLB and editable Blender source; no modifications are claimed.\n';
  return `${title}\n${asset.name?.zh || ''}\n\nCreator: ${asset.author || manifest.author || 'Leon Made This / s010s'}\n${successor ? 'Historical source' : 'Source'}: ${asset.source_url || manifest.attribution_url || 'https://github.com/s010s/lowpoly-vault'}\nLicense: ${asset.license || manifest.license || 'CC-BY-4.0'}\nLicense URL: https://creativecommons.org/licenses/by/4.0/\n\nYou may share and adapt this asset, including commercially, under CC BY 4.0.\nCredit the creator, provide the source and license links, and indicate your changes.\n${history}${asset.quality_status === 'work_in_progress' || manifest.release_status === 'initial' ? '\nInitial collection: further artistic and scientific refinement is ongoing.\n' : ''}${manifest.review_only ? '\nREVIEW ONLY: This candidate is not approved for publication.\n' : ''}`;
}
export async function clearDeliveredAssets(outDir) {
  const folder = join(outDir,'assets');
  await mkdir(folder,{recursive:true});
  for (const item of await readdir(folder,{withFileTypes:true})) {
    // Vite emits only compiled JS/CSS here. Everything else must come from this delivery pass.
    if (item.isDirectory() || !/\.(?:js|css|map)$/.test(item.name)) await rm(join(folder,item.name),{recursive:true,force:true});
  }
}
export async function deliverManifestAssets(manifest, outDir, { root = process.cwd(), review = false, verifyHashes = true, includeBundles = true, previewById = null } = {}) {
  if (manifest.review_only && !review) throw new Error('A review-only manifest cannot be released.');
  const enriched = await enrichManifest(manifest, root, { verifyHashes, includeBundles, previewById });
  const skipPreviewIds = previewById ? new Set(previewById.keys()) : null;
  for (const path of assetFileAllowlist(manifest, { skipPreviewIds })) {
    await mkdir(dirname(resolve(outDir,path)),{recursive:true});
    await cp(resolve(root,path),resolve(outDir,path));
  }
  await mkdir(resolve(outDir,'assets/downloads'),{recursive:true});
  const jobs=[];
  for (const asset of enriched.assets) {
    const credits = creditText(asset,enriched);
    await writeFile(resolve(outDir,asset.downloads.credits),credits);
    if(resolveGlbRoles(asset).split){
      asset.credits_bytes=Buffer.byteLength(credits,'utf8');
      asset.sha256={...asset.sha256,credits:createHash('sha256').update(credits,'utf8').digest('hex')};
    }
    if (includeBundles && asset.downloads.bundle) {
      jobs.push({destination:resolve(outDir,asset.downloads.bundle),files:[asset.glb,asset.blend].map(path=>({source:resolve(root,path),name:path.split('/').at(-1)})),credits});
    }
  }
  const python = `import json,sys,zipfile\nfor job in json.load(sys.stdin):\n with zipfile.ZipFile(job['destination'],'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as archive:\n  for item in job['files']:\n   info=zipfile.ZipInfo(item['name'],date_time=(2026,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED\n   with open(item['source'],'rb') as f: archive.writestr(info,f.read())\n  info=zipfile.ZipInfo('CREDITS.txt',date_time=(2026,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;archive.writestr(info,job['credits'])\n`;
  if(includeBundles && jobs.length) { const result=spawnSync('python3',['-c',python],{input:JSON.stringify(jobs),encoding:'utf8'}); if(result.status !== 0) throw new Error(`ZIP packaging failed: ${result.stderr || result.error}`); }
  if (includeBundles) {
    for(const asset of enriched.assets) {
      const bundle=resolve(outDir,asset.downloads.bundle);
      asset.file_sizes.bundle=(await stat(bundle)).size;
      if(asset.zipVersioned===true) {
        const hash=createHash('sha256').update(await readFile(bundle)).digest('hex');
        const versioned=asset.downloads.bundle.replace(/\.zip$/,'-'+hash.slice(0,16)+'.zip');
        await rename(bundle,resolve(outDir,versioned));
        asset.downloads.bundle=versioned;
        asset.sha256={...asset.sha256,bundle:hash};
      }
    }
  }
  await writeFile(resolve(outDir,'assets/manifest.json'),`${JSON.stringify(enriched,null,2)}\n`);
  return enriched;
}
