/** Release byte budget. This is not visual or model-quality acceptance. */
import {realpath,stat,readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {resolveGlbRoles,MAX_WEB_GLB_BYTES,SPARSE_MORPH_V1_PINS} from './glb-roles.mjs';
export const MAX_GLB_BYTES = MAX_WEB_GLB_BYTES;
export async function readPinnedGlbRole(root,role,{cap=null}={}){
 root=await realpath(root);
 if(typeof role.path!=='string'||!role.path.endsWith('.glb')||role.path.includes('\\')||role.path.startsWith('/')||role.path.split('/').some(p=>!p||p==='.'||p==='..'))throw new Error('Unsafe GLB role path');
 const full=resolve(root,role.path),actual=await realpath(full);
 if(actual!==full||!full.startsWith(root+sep))throw new Error('Symlink or path outside release root: '+role.path);
 const f=await stat(full);
 if(!f.isFile()||!f.size||f.size!==role.bytes)throw new Error('Declared GLB role size differs: '+role.path);
 if(cap!==null&&f.size>cap)throw new Error('GLB web role exceeds limit: '+role.path);
 const bytes=await readFile(full);
 if(bytes.length!==f.size||createHash('sha256').update(bytes).digest('hex')!==role.sha256)throw new Error('GLB role hash/size differs: '+role.path);
 return bytes;
}
export async function verifyDeclaredSplitPair(root,asset){
 const roles=resolveGlbRoles(asset);
 if(!roles.split)throw new Error('Expected explicitly paired GLB roles');
 const web=await readPinnedGlbRole(root,roles.web,{cap:MAX_GLB_BYTES}),raw=await readPinnedGlbRole(root,roles.raw);
 const {default:validator}=await import('gltf-validator');
 const report=await validator.validateBytes(new Uint8Array(raw),{externalResourceFunction:()=>Promise.reject(new Error('External GLB resource forbidden'))});
 if(report.issues.numErrors||report.issues.numWarnings||report.issues.messages?.some(issue=>issue.code==='UNSUPPORTED_EXTENSION'))throw new Error('Raw GLB standard validator rejected '+asset.id+': '+report.issues.numErrors+' errors, '+report.issues.numWarnings+' warnings or unsupported extension');
 const {verifyExplicitGlbPair}=await import('./glb-profile-dispatch.mjs');
 const {proof}=await verifyExplicitGlbPair(asset,raw,web);
 if(!proof||proof.ok!==true||proof.rawSha256!==roles.raw.sha256||proof.webSha256!==roles.web.sha256||proof.rawBytes!==roles.raw.bytes||proof.webBytes!==roles.web.bytes)throw new Error('Actual lossless GLB web pair proof not established: '+asset.id);
 return {roles,raw,web,proof,raw_validation:{errors:report.issues.numErrors,warnings:report.issues.numWarnings,infos:report.issues.numInfos}};
}
export function glbRolesChanged(old,asset,changed,baselineTracked){
 const next=resolveGlbRoles(asset);
 if(!old)return true;
 const previous=resolveGlbRoles(old);
 if(next.split!==previous.split||next.profile!==previous.profile)return true;
 if(next.raw.path!==previous.raw.path||next.raw.sha256!==previous.raw.sha256||changed.has(next.raw.path)||!baselineTracked.has(next.raw.path))return true;
 return next.split&&(next.raw.bytes!==previous.raw.bytes||next.web.path!==previous.web.path||next.web.sha256!==previous.web.sha256||next.web.bytes!==previous.web.bytes||changed.has(next.web.path)||!baselineTracked.has(next.web.path));
}
export async function checkGlbSizes(manifest,{root=process.cwd()}={}) {
 if(!Array.isArray(manifest?.assets)||!manifest.assets.length) throw new Error('GLB size gate: nonempty assets manifest required');
 root=await realpath(root);
 const failures=[],models=[],ids=new Set();
 for(const asset of manifest.assets){
  const id=asset?.id,path=asset?.glb;
  try {
   if(typeof id!=='string'||!id||ids.has(id)) throw new Error('missing or duplicate asset ID');
   ids.add(id);
   const roles=resolveGlbRoles(asset);
   if(roles.split){
    await verifyDeclaredSplitPair(root,asset);
    models.push({id,path:roles.web.path,bytes:roles.web.bytes,raw_path:roles.raw.path,raw_bytes:roles.raw.bytes,pair_verified:true});
    continue;
   }
   if(typeof path!=='string'||!path.endsWith('.glb')||path.startsWith('/')||/[\\\u0000-\u001f?#%:]/.test(path)||path.split('/').some(p=>!p||p==='.'||p==='..')) throw new Error('unsafe or non-GLB path');
   const full=resolve(root,path),actual=await realpath(full);
   if(!actual.startsWith(root+sep)||actual!==full) throw new Error('symlink or path outside release root');
   const file=await stat(full);
   if(!file.isFile()||file.size===0) throw new Error('not a nonempty regular file');
   if(file.size>MAX_GLB_BYTES) throw new Error(`${file.size} bytes exceeds ${MAX_GLB_BYTES} bytes by ${file.size-MAX_GLB_BYTES} bytes`);
   // Metadata is not authority for this one known transport identity. Hash only
   // a legacy candidate at the exact approved transport length, not the catalog.
   if(file.size===SPARSE_MORPH_V1_PINS.webBytes){
    const candidate=await readFile(full);
    if(candidate.length!==file.size)throw new Error('Legacy GLB byte length changed during raw-role check: '+path);
    if(createHash('sha256').update(candidate).digest('hex')===SPARSE_MORPH_V1_PINS.webSha256)throw new Error('Approved sparse web carrier is forbidden as actual legacy raw GLB: '+path);
   }
   models.push({id,path,bytes:file.size});
  }catch(error){failures.push(`${id??'<missing ID>'} (${path??'<missing path>'}): ${error.message}`);}
 }
 if(failures.length) throw new Error(`GLB size gate failed (${failures.length}/${manifest.assets.length}); limit ${MAX_GLB_BYTES} bytes per file:\n${failures.join('\n')}`);
 return {count:models.length,limit_bytes:MAX_GLB_BYTES,models};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try {const result=await checkGlbSizes(JSON.parse(await readFile('assets/manifest.json','utf8')));console.log(`GLB size gate passed: ${result.count} web GLB files, each <= ${result.limit_bytes} bytes.`);}
 catch(error){console.error(error.message);process.exitCode=1;}
}
