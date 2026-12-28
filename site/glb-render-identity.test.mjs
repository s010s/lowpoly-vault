import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {renderIdentity,verifyRenderBytes} from './glb-render-identity.mjs';
import {SPARSE_MORPH_V1_PROFILE,SPARSE_MORPH_V1_PINS} from './glb-roles.mjs';
globalThis.document={baseURI:'https://example.test/vault/'};
const b=new Uint8Array([1,2,3,4]), c=new Uint8Array([4,3,2,1]);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const id='synthetic';
const asset={id,glb:'assets/synthetic/model.glb',glb_bytes:9,sha256:{glb:'a'.repeat(64),web_glb:sha(b)},web_glb:'assets/synthetic/web.glb',web_glb_bytes:b.length,web_glb_source_sha256:'a'.repeat(64)};
const url=p=>new URL(p,document.baseURI);
test('separates actual web transport from raw semantic and explicit raw poster',async()=>{
 const web=renderIdentity(asset,url),raw=renderIdentity(asset,url,'raw');
 assert.equal(web.sourceURL,'https://example.test/vault/assets/synthetic/web.glb');assert.equal(web.semanticSha,asset.sha256.glb);assert.equal(await verifyRenderBytes(b,web),asset.sha256.web_glb);
 assert.equal(raw.sourceURL,'https://example.test/vault/assets/synthetic/model.glb');assert.notEqual(raw.key,web.key);
});
test('cache identity changes with same URL but different web/raw hash and rejects bad bytes',async()=>{
 const a=renderIdentity(asset,url), w=renderIdentity({...asset,sha256:{...asset.sha256,web_glb:sha(c)}},url);
 const z=renderIdentity({...asset,sha256:{...asset.sha256,glb:'b'.repeat(64)},web_glb_source_sha256:'b'.repeat(64)},url);
 assert.notEqual(a.key,w.key);assert.notEqual(a.key,z.key);
 await assert.rejects(()=>verifyRenderBytes(c,a),{code:'MODEL_VERSION_MISMATCH'});
 await assert.rejects(()=>verifyRenderBytes(new Uint8Array([1]),a),{code:'MODEL_VERSION_MISMATCH'});
 const controller=new AbortController();controller.abort();await assert.rejects(()=>verifyRenderBytes(b,a,controller.signal),{name:'AbortError'});
});
test('partial split fails closed and legacy stays on one file',async()=>{
 assert.throws(()=>renderIdentity({...asset,web_glb_source_sha256:'wrong'},url),{code:'MODEL_IDENTITY_MISSING'});
 const legacy={id,glb:'assets/synthetic/model.glb',sha256:{glb:sha(b)}};
 const r=renderIdentity(legacy,url);assert.equal(r.key,renderIdentity(legacy,url,'raw').key);assert.equal(r.expectedBytes,null);assert.equal(await verifyRenderBytes(b,r),sha(b));
});

test('renderer exact waiting/active keys, not every historic same-ID version, own cache leases',async()=>{
 const {PreviewRenderer}=await import('./gallery/renderer.js');
 const renderer=Object.create(PreviewRenderer.prototype),entries=Array.from({length:5},(_,i)=>({assetId:'same',identityKey:'k'+i,estimatedBytes:10*1024*1024,root:'r'+i}));
 renderer.cache=new Map(entries.map(e=>[e.identityKey,e]));renderer.pending=new Map([['k3',{}]]);
 renderer.detail={asset:{id:'same'},entry:entries[4]};renderer.hover={};renderer.detailLoadKey='k2';renderer.hoverLoadKey=null;
 renderer.stats={cacheByteLimit:48*1024*1024};const evicted=[];renderer.disposeRoot=root=>evicted.push(root);
 renderer.trim();
 assert.deepEqual([...renderer.cache.keys()],['k2','k3','k4']);assert.equal(renderer.stats.estimatedCacheBytes,30*1024*1024);assert.deepEqual(evicted,['r0','r1']);
});
test('shared card clears stale live content on missing raw role instead of early-returning',async()=>{
 const {SharedModelPreview}=await import('./model-preview.js');
 const ctrl=Object.create(SharedModelPreview.prototype),status={textContent:''},card={isConnected:true,dataset:{previewState:'ready'},querySelector:()=>status};
 ctrl.current={card,live:true,identityKey:'stale'};ctrl.resolvePath=p=>p;ctrl.text=(en)=>en;
 let stopped=0;ctrl.stop=()=>{stopped++;ctrl.current=null;};
 globalThis.document.hidden=false;
 assert.equal(ctrl.activate(card,{...asset,glb:undefined}),false);
 assert.equal(stopped,1);assert.equal(card.dataset.previewState,'error');assert.match(status.textContent,/could not be verified/);
});


test('new profile preserves exact raw/web identities and fails closed if projection drops the profile',()=>{
 const p=SPARSE_MORPH_V1_PINS,a={id:p.id,glb:'assets/sacabambaspis/model.glb',glb_bytes:p.rawBytes,sha256:{glb:p.rawSha256,web_glb:p.webSha256},web_glb:'assets/sacabambaspis/web.glb',web_glb_bytes:p.webBytes,web_glb_source_sha256:p.rawSha256,web_glb_profile:SPARSE_MORPH_V1_PROFILE};
 const w=renderIdentity(a,url),r=renderIdentity(a,url,'raw');
 assert.equal(w.expectedSha,p.webSha256);assert.equal(w.expectedBytes,p.webBytes);assert.equal(w.semanticSha,p.rawSha256);
 assert.equal(r.expectedSha,p.rawSha256);assert.equal(r.expectedBytes,p.rawBytes);assert.notEqual(r.key,w.key);
 assert.equal(JSON.parse(w.key).at(-1),SPARSE_MORPH_V1_PROFILE);
 const missing={...a};delete missing.web_glb_profile;
 assert.throws(()=>renderIdentity(missing,url),{code:'MODEL_IDENTITY_MISSING'});
 assert.throws(()=>renderIdentity({...a,web_glb_profile:'unknown'},url),{code:'MODEL_IDENTITY_MISSING'});
});
