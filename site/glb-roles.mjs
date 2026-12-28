/** GLB delivery identity. Legacy assets use one file for both roles. */
export const MAX_WEB_GLB_BYTES = 5_000_000;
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
 if (!flags.some(Boolean)) return {split:false,raw,web:{...raw}};
 const fail = message => { throw new Error('Invalid GLB web role for '+(asset.id ?? '<missing ID>')+': '+message); };
 if (!flags.every(Boolean)) fail('incomplete paired metadata');
 if (!safePath(raw.path) || !safePath(asset.web_glb)) fail('unsafe or non-GLB role path');
 const prefix = raw.path.slice(0,raw.path.lastIndexOf('/')+1);
 if (asset.web_glb !== prefix+'web.glb' || asset.web_glb === raw.path) fail('web path must be a distinct web.glb beside the raw GLB');
 if (!positiveBytes(raw.bytes) || (own(asset,'glb_bytes') && own(asset.file_sizes,'glb') && asset.glb_bytes!==asset.file_sizes.glb)) fail('invalid or conflicting raw bytes');
 if (!sha256.test(raw.sha256 ?? '') || !sha256.test(asset.sha256.web_glb ?? '')) fail('missing or invalid role SHA-256');
 if (asset.web_glb_source_sha256 !== raw.sha256 || asset.sha256.web_glb === raw.sha256) fail('role source identity mismatch');
 if (!positiveBytes(asset.web_glb_bytes) || asset.web_glb_bytes > MAX_WEB_GLB_BYTES) fail('web byte budget exceeded or invalid');
 const web = {path:asset.web_glb,bytes:asset.web_glb_bytes,sha256:asset.sha256.web_glb};
 return {split:true,raw,web};
}
