/** GLB delivery identity. Legacy assets use one file for both roles. */
export const MAX_WEB_GLB_BYTES = 5_000_000;
// A separate, explicitly versioned admission, not a wider legacy profile.
export const SPARSE_MORPH_V1_PROFILE = 'lpv-morph-normal-dense-sparse-v1-0843';
export const SPARSE_MORPH_V1_PINS = Object.freeze({
 id:'sacabambaspis',rawBytes:17880904,rawSha256:'78eb22245426be90819dfe269aba891ecaf72a84201be18e20d02452cad0daa0',
 webBytes:4999592,webSha256:'c2e67fe13422115fd8c74f6ad6c3f53dd48d26f09250f612792f3101f9c86833'
});
const sha256 = /^[a-f0-9]{64}$/;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o ?? {}, k);
const safePath = p => typeof p === 'string' && p.endsWith('.glb') &&
 !p.startsWith('/') && !/[\\\u0000-\u001f?#%:]/.test(p) &&
 !p.split('/').some(part => !part || part === '.' || part === '..');
const positiveBytes = n => Number.isSafeInteger(n) && n > 0;

/**
 * asset.glb remains the original ordinary GLB, scientific/preview source and explicit download.
 * A fully declared optional web_glb may only be used for interactive display.
 * File identity and decoded equivalence must additionally be proved by the release gates.
 * No partial role declaration and no silent fallback from a malformed web role to raw.
 */
export function resolveGlbRoles(asset) {
 if (!asset || typeof asset !== 'object') throw new Error('Missing GLB asset');
 const raw = {path:asset.glb, bytes:asset.glb_bytes ?? asset.file_sizes?.glb, sha256:asset.sha256?.glb};
 const flags = [own(asset,'web_glb'),own(asset,'web_glb_bytes'),own(asset,'web_glb_source_sha256'),own(asset.sha256,'web_glb')];
 const profiled=own(asset,'web_glb_profile');
 const fail = message => { throw new Error('Invalid GLB web role for '+(asset.id ?? '<missing ID>')+': '+message); };
 // A web carrier is never an ordinary raw GLB, including the legacy early-return case.
 if(typeof raw.sha256==='string'&&raw.sha256.trim().toLowerCase()===SPARSE_MORPH_V1_PINS.webSha256)
  fail('approved sparse web carrier is forbidden in the raw GLB role');
 if (!flags.some(Boolean)) {
  if(profiled) fail('explicit profile requires paired role metadata');
  return {split:false,raw,web:{...raw}};
 }
 if (!flags.every(Boolean)) fail('incomplete paired metadata');
 if (!safePath(raw.path) || !safePath(asset.web_glb)) fail('unsafe or non-GLB role path');
 const prefix = raw.path.slice(0,raw.path.lastIndexOf('/')+1);
 if (asset.web_glb !== prefix+'web.glb' || asset.web_glb === raw.path) fail('web path must be a distinct web.glb beside the raw GLB');
 if (!positiveBytes(raw.bytes) || (own(asset,'glb_bytes') && own(asset.file_sizes,'glb') && asset.glb_bytes!==asset.file_sizes.glb)) fail('invalid or conflicting raw bytes');
 if (!sha256.test(raw.sha256 ?? '') || !sha256.test(asset.sha256.web_glb ?? '')) fail('missing or invalid role SHA-256');
 if (asset.web_glb_source_sha256 !== raw.sha256 || asset.sha256.web_glb === raw.sha256) fail('role source identity mismatch');
 if (!positiveBytes(asset.web_glb_bytes) || asset.web_glb_bytes > MAX_WEB_GLB_BYTES) fail('web byte budget exceeded or invalid');
 const web = {path:asset.web_glb,bytes:asset.web_glb_bytes,sha256:asset.sha256.web_glb};
 if(profiled){
  if(asset.web_glb_profile!==SPARSE_MORPH_V1_PROFILE)fail('unknown or invalid explicit profile');
  const p=SPARSE_MORPH_V1_PINS;
  if(asset.id!==p.id||raw.bytes!==p.rawBytes||raw.sha256!==p.rawSha256||web.bytes!==p.webBytes||web.sha256!==p.webSha256)fail('explicit profile approved asset / exact role identity mismatch');
 }else if(web.sha256===SPARSE_MORPH_V1_PINS.webSha256){
  fail('approved sparse carrier requires explicit profile');
 }
 return {split:true,raw,web,...(profiled?{profile:SPARSE_MORPH_V1_PROFILE}:{})};
}
