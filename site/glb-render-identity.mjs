import {resolveGlbRoles} from './glb-roles.mjs';

export const identityFailure=(code,message)=>Object.assign(new Error(message),{code});
export function renderIdentity(asset, resolveURL, role='web'){
 let roles;
 try{roles=resolveGlbRoles(asset);}catch(error){throw identityFailure('MODEL_IDENTITY_MISSING',error.message);}
 const selected=role==='raw'?roles.raw:roles.web;
 if(!/^[a-f0-9]{64}$/.test(selected.sha256||'')||!/^[a-f0-9]{64}$/.test(roles.raw.sha256||'')){
  throw identityFailure('MODEL_IDENTITY_MISSING','This model has no valid expected version digest');
 }
 if(roles.split&&(!Number.isSafeInteger(selected.bytes)||selected.bytes<=0))throw identityFailure('MODEL_IDENTITY_MISSING','Missing GLB role byte identity');
 const resolved=resolveURL(selected.path);
 if(!resolved)throw identityFailure('MODEL_IDENTITY_MISSING','Missing URL for the selected GLB role');
 const sourceURL=new URL(resolved,globalThis.document?.baseURI??globalThis.location?.href??'http://localhost/').href;
 return {split:roles.split,sourceURL,expectedSha:selected.sha256,semanticSha:roles.raw.sha256,expectedBytes:roles.split?selected.bytes:null,
   key:JSON.stringify([asset.id,selected.path,sourceURL,selected.sha256,roles.raw.sha256,roles.split?selected.bytes:null,roles.split?role:'legacy',...(roles.profile?[roles.profile]:[])])};
}
export async function verifyRenderBytes(bytes,identity,signal){
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 if(identity.expectedBytes!==null&&bytes.byteLength!==identity.expectedBytes)throw identityFailure('MODEL_VERSION_MISMATCH','Received model byte length differs from the selected version');
 if(!globalThis.crypto?.subtle)throw identityFailure('MODEL_INTEGRITY_UNAVAILABLE','This browser cannot verify the model version');
 let digest;
 try{digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');}
 catch{throw identityFailure('MODEL_INTEGRITY_UNAVAILABLE','The model version could not be verified');}
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 if(digest!==identity.expectedSha)throw identityFailure('MODEL_VERSION_MISMATCH','Received model bytes do not match the selected version');
 return digest;
}
