/** Explicit manifest profile dispatch; no inference from transport metadata.
 * Caller uses existing readPinnedGlbRole, raw Khronos validator, and output proof identity checks.
 * Profile cannot be selected by untrusted carrier extras or fallback after legacy failure.
 */
import {resolveGlbRoles} from './glb-roles.mjs';
import {verifyGlbWebPair} from './glb-web-pair.mjs';
import {verifySparseMorphPairV1Validated,SPARSE_PAIR_PROFILE,PROFILE_RAW_SHA} from './glb-web-pair-sparse-v1.mjs';
export const APPROVED_WEB_SHA='c2e67fe13422115fd8c74f6ad6c3f53dd48d26f09250f612792f3101f9c86833';
/** Precise one-model allowlist, immutable accepted candidate identities. */
export async function verifyExplicitGlbPair(asset,rawBytes,webBytes){
 const roles=resolveGlbRoles(asset);
 if(!roles.split)throw new Error('Expected explicitly paired GLB roles');
 let proof;
 if(!roles.profile){
   proof=await verifyGlbWebPair(rawBytes,webBytes);
 }else{
   if(roles.profile!==SPARSE_PAIR_PROFILE)throw new Error('Unknown or partial GLB web profile');
   if(asset.id!=='sacabambaspis'||roles.raw.sha256!==PROFILE_RAW_SHA||roles.raw.bytes!==17880904||roles.web.sha256!==APPROVED_WEB_SHA||roles.web.bytes!==4999592)throw new Error('GLB web profile approved asset / exact role identity mismatch');
   // No catch/fallback. The strict proof validates actual bytes against role pins, then both Khronos reports.
   proof=await verifySparseMorphPairV1Validated(rawBytes,webBytes,{profile:SPARSE_PAIR_PROFILE,rawSha256:roles.raw.sha256,webSha256:roles.web.sha256});
 }
 if(roles.profile&&(proof?.profile!==roles.profile||proof?.fullOriginalGLBBitwiseExact!==true))throw new Error('Strict profile full original byte recovery proof missing');
 if(!proof?.ok||proof.rawSha256!==roles.raw.sha256||proof.webSha256!==roles.web.sha256||proof.rawBytes!==roles.raw.bytes||proof.webBytes!==roles.web.bytes)throw new Error('Actual role identity proof mismatch');
 return {roles,proof};
}
