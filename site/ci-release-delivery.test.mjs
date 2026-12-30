import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {checkDelivery} from './ci-release-delivery.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const expectedSha = 'a'.repeat(40);
function fixture({fault, stale = false, badPath = false} = {}) {
  const files = new Map(), rows = ['new-model', 'replacement'].map(id => {
    const glb = `assets/${id}.glb`, bytes = Buffer.from(id);
    files.set(glb, bytes);
    return {id, glb, name: {en: 'A & B', zh: '中文'}, sha256: {glb: sha(bytes)}, file_sizes: {glb: bytes.length}, galleryPosters: {wheel: `gallery/${id}-wheel.png`, detail: `gallery/${id}-detail.png`}};
  });
  const resources = {files: [], posters: {}};
  for (const asset of rows) {
    resources.posters[asset.id] = asset.galleryPosters;
    for (const path of Object.values(asset.galleryPosters)) {
      const bytes = Buffer.from(path); files.set(path, bytes);
      resources.files.push({path, bytes: bytes.length, sha256: sha(bytes)});
    }
    for (const [path, name] of [[`models/${asset.id}/`, 'A &amp; B'], [`zh-CN/models/${asset.id}/`, '中文']]) files.set(path, `<h1>${name}</h1><a href="/vault/${asset.glb}">model</a><a href="https://creativecommons.org/licenses/by/4.0/">License</a>`);
  }
  const unchanged = {id: 'unchanged', glb: 'same.glb', sha256: {glb: 'b'.repeat(64)}};
  const source = {assets: [...rows, unchanged]};
  const baseline = {assets: [{id: 'replacement', sha256: {glb: 'c'.repeat(64)}}, unchanged]};
  files.set('release-build.json', JSON.stringify({source_commit: stale ? 'd'.repeat(40) : expectedSha, models: 3}));
  files.set('assets/manifest.json', JSON.stringify(source));
  files.set('assets/gallery.json', JSON.stringify(source));
  if (badPath) rows[0].glb = 'https://elsewhere.invalid/model.glb';
  const requests = [];
  const fetcher = async url => {
    requests.push(String(url));
    assert.equal(url.origin, 'https://example.test');
    const path = url.pathname.replace('/vault/', '');
    const body = fault?.path === path ? fault.body : files.get(path);
    return new Response(body || 'missing', {status: body ? 200 : 404});
  };
  return {options: {baseURL: 'https://example.test/vault/', expectedSha, baseline, source, resources, fetcher}, requests};
}

test('reads changed model bytes, both posters and localized pages; skips identical versions', async () => {
  const {options, requests} = fixture();
  const report = await checkDelivery(options);
  assert.equal(report.status, 'PASS'); assert.equal(report.passed, 2);
  assert.deepEqual(report.models.map(r => r.change), ['new', 'replacement']);
  assert.equal(requests.length, 13); assert(!requests.some(path => path.includes('same.glb')));
  assert(report.models.every(r => r.glb.http_status === 200 && r.posters.length === 2 && r.pages.length === 2));
});

for (const [label, path, body] of [
  ['corrupt GLB', 'assets/new-model.glb', 'wrong'],
  ['corrupt poster', 'gallery/new-model-wheel.png', 'wrong'],
  ['wrong localized page', 'zh-CN/models/new-model/', '<h1>wrong</h1>'],
  ['missing download', 'models/new-model/', '<h1>A &amp; B</h1>'],
  ['JSON-LD without anchors', 'models/new-model/', '<h1>A &amp; B</h1><script type="application/ld+json">{"contentUrl":"assets/new-model.glb","license":"https://creativecommons.org/licenses/by/4.0/"}</script>'],
  ['incorrect href with correct visible text', 'models/new-model/', '<h1>A &amp; B</h1><a href="/vault/other.glb">assets/new-model.glb</a><a href="https://creativecommons.org/licenses/by/4.0/">License</a>'],
  ['license text without license anchor', 'models/new-model/', '<h1>A &amp; B</h1><a href="/vault/assets/new-model.glb">model</a>https://creativecommons.org/licenses/by/4.0/'],
  ['data-href instead of href', 'models/new-model/', '<h1>A &amp; B</h1><a data-href="/vault/assets/new-model.glb">model</a><a href="https://creativecommons.org/licenses/by/4.0/">License</a>'],
  ['correct metadata with wrong heading', 'models/new-model/', '<h1>Other model</h1><script type="application/ld+json">{"name":"A &amp; B"}</script><a href="/vault/assets/new-model.glb">model</a><a href="https://creativecommons.org/licenses/by/4.0/">License</a>'],
]) test(`detects ${label} and still checks the other asset`, async () => {
  const {options} = fixture({fault: {path, body}});
  const report = await checkDelivery(options);
  assert.equal(report.status, 'FAIL'); assert.equal(report.failed, 1); assert.equal(report.passed, 1);
  assert.equal(report.models.find(r => r.id === 'replacement').status, 'PASS');
});

test('rejects a stale deployment before accepting model downloads', async () => {
  const {options, requests} = fixture({stale: true});
  await assert.rejects(checkDelivery(options), /Deployment not yet current/);
  assert.equal(requests.length, 1);
});

test('blocks asset paths outside the site', async () => {
  const {options, requests} = fixture({badPath: true});
  // Keep the live catalog consistent so the path guard is exercised.
  options.fetcher = ((original) => async url => url.pathname.endsWith('assets/manifest.json') || url.pathname.endsWith('assets/gallery.json') ? new Response(JSON.stringify(options.source)) : original(url))(options.fetcher);
  const report = await checkDelivery(options);
  assert.equal(report.failed, 1);
  assert.match(report.models[0].error, /escapes site/);
  assert(!requests.some(url => url.includes('elsewhere.invalid')));
});

test('records bounded HTTP503 evidence without calling it a hash failure or capturing cookies', async () => {
  const {options} = fixture(); const original = options.fetcher; let attempts = 0; const delays = [];
  options.sleep = async ms => { delays.push(ms); };
  options.fetcher = async url => {
    if (url.pathname.endsWith('new-model-wheel.png')) {
      attempts++;
      return new Response('upstream unavailable\n' + 'x'.repeat(4096), {status: 503, headers: {'content-type': 'text/plain', server: 'example-gateway', 'retry-after': '3', 'set-cookie': 'must-not-be-recorded'}});
    }
    return original(url);
  };
  const report = await checkDelivery(options), row = report.models.find(r => r.id === 'new-model');
  assert.equal(attempts, 4); assert.deepEqual(delays, [3000, 3000, 3000]);
  assert.equal(report.failed, 1); assert.equal(report.passed, 1);
  assert.equal(row.error_kind, 'HTTP_RESPONSE_ERROR'); assert.equal(row.failure_details.http_status, 503);
  assert.equal(row.failure_details.path, 'gallery/new-model-wheel.png');
  assert.equal(row.failure_details.response_headers.server, 'example-gateway');
  assert.equal(row.failure_details.response_headers['retry-after'], '3');
  assert(row.failure_details.public_error_excerpt.startsWith('upstream unavailable'));
  assert(row.failure_details.public_error_excerpt.length <= 512);
  assert(!JSON.stringify(report).includes('must-not-be-recorded'));
});

test('retries transient HTTP 503 and 429 with backoff and Retry-After until delivery succeeds', async () => {
  const {options} = fixture(); const original = options.fetcher;
  const delays = []; let wheelAttempts = 0; let detailAttempts = 0; let cancelled = 0;
  options.sleep = async ms => { delays.push(ms); };
  options.fetcher = async url => {
    if (url.pathname.endsWith('new-model-wheel.png') && wheelAttempts++ < 2) {
      return new Response(new ReadableStream({cancel() { cancelled++; }}), {status: 503, headers: {'content-type': 'application/octet-stream'}});
    }
    if (url.pathname.endsWith('new-model-detail.png') && detailAttempts++ < 1) {
      return new Response('rate limited', {status: 429, headers: {'retry-after': '2'}});
    }
    return original(url);
  };
  const report = await checkDelivery(options);
  assert.equal(report.status, 'PASS'); assert.equal(report.passed, 2); assert.equal(report.failed, 0);
  assert.equal(wheelAttempts, 3); assert.equal(detailAttempts, 2); assert.equal(cancelled, 2);
  assert.deepEqual(delays.sort((a, b) => a - b), [500, 1000, 2000]);
});

test('does not retry permanent HTTP 404 responses', async () => {
  const {options} = fixture(); const original = options.fetcher; let attempts = 0; const delays = [];
  options.sleep = async ms => { delays.push(ms); };
  options.fetcher = async url => {
    if (url.pathname.endsWith('new-model-wheel.png')) {
      attempts++;
      return new Response('not found', {status: 404, headers: {'content-type': 'text/plain'}});
    }
    return original(url);
  };
  const report = await checkDelivery(options), row = report.models.find(r => r.id === 'new-model');
  assert.equal(attempts, 1); assert.deepEqual(delays, []);
  assert.equal(row.status, 'FAIL'); assert.equal(row.failure_details.http_status, 404);
});

test('distinguishes a successful HTTP response with corrupt bytes from a service error', async () => {
  const {options} = fixture({fault: {path: 'assets/new-model.glb', body: 'wrong'}});
  const report = await checkDelivery(options), row = report.models.find(r => r.id === 'new-model');
  assert.equal(row.error_kind, 'CONTENT_HASH_MISMATCH');
  assert.equal(row.failure_details.http_status, 200);
  assert.equal(row.failure_details.sha256, sha('wrong'));
  assert.equal(row.failure_details.expected_sha256, options.source.assets[0].sha256.glb);
  assert.equal(report.models.find(r => r.id === 'replacement').status, 'PASS');
});

test('cancels non-text HTTP failure streams while retaining the service status', async () => {
  const {options} = fixture(); const original = options.fetcher; let cancelled = 0;
  options.sleep = async () => {};
  options.fetcher = async url => url.pathname.endsWith('new-model-wheel.png')
    ? new Response(new ReadableStream({cancel() {cancelled++;}}), {status: 503, headers: {'content-type': 'application/octet-stream'}})
    : original(url);
  const report = await checkDelivery(options), row = report.models.find(r => r.id === 'new-model');
  assert.equal(cancelled, 4); assert.equal(row.error_kind, 'HTTP_RESPONSE_ERROR');
  assert.equal(row.failure_details.http_status, 503);
  assert.equal(row.failure_details.public_error_excerpt, undefined);
  assert.equal(report.models.find(r => r.id === 'replacement').status, 'PASS');
});

function versionedZipFixture({corruptZip=false}={}){
 const {options,requests}=fixture();
 const row=options.source.assets[0],bundle=Buffer.from('versioned-zip-test-fixture'),bundleSha=sha(bundle);
 const path=`assets/downloads/${row.id}-${bundleSha.slice(0,16)}.zip`;
 const original=options.fetcher;
 row.zipVersioned=true;
 const delivered={assets:options.source.assets.map(a=>a.id===row.id?{...a,downloads:{bundle:path},file_sizes:{...a.file_sizes,bundle:bundle.length},sha256:{...a.sha256,bundle:bundleSha}}:a)};
 options.baseline={assets:[{...row,name:{en:'Old credits title',zh:'中文'}},...options.source.assets.slice(1)]};
 const gallery=`assets/gallery-${expectedSha}.json`,catalog=`assets/catalog-${expectedSha}.json`;
 options.fetcher=async url=>{
  const p=url.pathname.replace('/vault/','');
  if(p==='release-build.json')return Response.json({source_commit:expectedSha,models:3,gallery_path:gallery,catalog_path:catalog});
  if(p==='assets/manifest.json'||p===gallery)return Response.json(delivered);
  if(p==='assets/gallery.json')throw Error('fixed gallery alias used despite pinned release marker');
  if(p===path)return new Response(corruptZip?Buffer.from('wrong zip'):bundle);
  const response=await original(url);
  if(p.endsWith(`models/${row.id}/`))return new Response((await response.text())+`<a download href="/vault/${path}">ZIP</a>`);
  return response;
 };
 return {options,requests,path,bundleSha};
}

test('release-pinned gallery detects credit-only ZIP change and verifies actual named archive', async()=>{
 const {options,path,bundleSha}=versionedZipFixture();
 const report=await checkDelivery(options);
 assert.equal(report.status,'PASS');assert.equal(report.selected_count,1);
 assert.equal(report.models[0].bundle.path,path);
 assert.equal(report.models[0].bundle.sha256,bundleSha);
});

test('rejects changed opted-in ZIP bytes even if delivered manifest and URL agree', async()=>{
 const {options}=versionedZipFixture({corruptZip:true});
 const report=await checkDelivery(options);
 assert.equal(report.status,'FAIL');
 assert.equal(report.models[0].error_kind,'CONTENT_HASH_MISMATCH');
});

function waitingFixture({markerResponses, markerWaitMs = 30000, fault} = {}) {
  const {options, requests} = fixture({fault});
  const original = options.fetcher, trace = [], delays = [], markerStartTimes = [];
  let elapsed = 0, markerCalls = 0;
  options.markerWaitMs = markerWaitMs;
  options.markerNow = () => elapsed;
  options.sleep = async ms => { delays.push(ms); elapsed += ms; };
  options.fetcher = async (url, init) => {
    const path = url.pathname.replace('/vault/', '');
    trace.push(path);
    assert.equal(url.searchParams.get('deployment'), expectedSha);
    assert.equal(init.cache, 'no-store');
    if (path !== 'release-build.json') return original(url, init);
    markerStartTimes.push(elapsed);
    const response = markerResponses[Math.min(markerCalls++, markerResponses.length - 1)];
    if (typeof response === 'function') return response({advance: ms => { elapsed += ms; }, init});
    return Response.json({source_commit: response, models: 3});
  };
  return {options, requests, trace, delays, markerStartTimes, elapsed: () => elapsed};
}
test('production marker gate immediately accepts exact source without extra requests or sleeps', async () => {
  const {options, trace, delays} = waitingFixture({markerResponses: [expectedSha]});
  const report = await checkDelivery(options);
  assert.equal(report.status, 'PASS'); assert.equal(report.passed, 2);
  assert.deepEqual(delays, []); assert.equal(trace.length, 13);
  assert.equal(report.marker_readiness.status, 'READY');
  assert.equal(report.marker_readiness.attempt_count, 1);
  assert.equal(report.marker_readiness.observations[0].source_commit, expectedSha);
});
test('production marker gate waits only for exact source, then runs original delivery checks once', async () => {
  const stale = 'd'.repeat(40);
  const {options, trace, delays, markerStartTimes} = waitingFixture({markerResponses: [stale, 'e'.repeat(40), expectedSha]});
  const report = await checkDelivery(options);
  assert.equal(report.status, 'PASS'); assert.equal(report.passed, 2);
  assert.deepEqual(delays, [5000, 5000]); assert.deepEqual(markerStartTimes, [0, 5000, 10000]);
  assert.deepEqual(trace.slice(0, 5), ['release-build.json', 'release-build.json', 'release-build.json', 'assets/manifest.json', 'assets/gallery.json']);
  assert.equal(trace.length, 15);
  assert.equal(report.marker_readiness.status, 'READY');
  assert.deepEqual(report.marker_readiness.observations.map(x => x.result), ['STALE', 'STALE', 'CURRENT']);
  assert.equal(report.marker_readiness.observations[0].source_commit, stale);
  assert.equal(report.marker_readiness.elapsed_ms, 10000);
});
test('production marker deadline rejects persistent different source with no catalog or model requests', async () => {
  const stale = 'd'.repeat(40);
  const {options, trace, delays, elapsed} = waitingFixture({markerResponses: [stale], markerWaitMs: 120000});
  await assert.rejects(checkDelivery(options), error => {
    assert.equal(error.delivery_error_kind, 'DEPLOYMENT_PROPAGATION_TIMEOUT');
    assert.equal(error.delivery_failure_details.expected_source_commit, expectedSha);
    assert.equal(error.delivery_failure_details.last_observed_source_commit, stale);
    assert.equal(error.marker_readiness.status, 'TIMEOUT');
    assert.equal(error.marker_readiness.attempt_count, 24);
    assert.equal(error.marker_readiness.elapsed_ms, 120000);
    assert(!('selected_count' in error.marker_readiness));
    return true;
  });
  assert.equal(elapsed(), 120000); assert.equal(trace.length, 24);
  assert(trace.every(p => p === 'release-build.json'));
  assert.deepEqual(delays, Array(24).fill(5000));
});
test('production marker accepts no current response observed after its total deadline', async () => {
  const {options, trace, delays} = waitingFixture({markerWaitMs: 6000, markerResponses: [
    ({advance}) => { advance(6001); return Response.json({source_commit: expectedSha, models: 3}); },
  ]});
  await assert.rejects(checkDelivery(options), error => {
    assert.equal(error.delivery_error_kind, 'DEPLOYMENT_PROPAGATION_TIMEOUT');
    assert.equal(error.marker_readiness.observations[0].result, 'CURRENT_LATE');
    return true;
  });
  assert.deepEqual(trace, ['release-build.json']); assert.deepEqual(delays, []);
});
for (const [label, response, status] of [
  ['HTTP 403', () => new Response('forbidden', {status: 403}), 403],
  ['HTTP 404', () => new Response('missing', {status: 404}), 404],
  ['HTTP 201', () => Response.json({source_commit: expectedSha}, {status: 201}), 201],
  ['malformed JSON', () => new Response('{'), 200],
  ['malformed source', () => Response.json({source_commit: 'not-a-commit'}), 200],
  ['missing source', () => Response.json({models: 3}), 200],
  ['non-string source', () => Response.json({source_commit: {toString: 1}}), 200],
]) test(`production marker stops immediately on permanent ${label}`, async () => {
  const {options, trace, delays} = waitingFixture({markerResponses: [response, expectedSha]});
  await assert.rejects(checkDelivery(options), error => {
    assert.equal(error.marker_readiness.status, 'FAIL');
    assert.equal(error.marker_readiness.attempt_count, 1);
    assert.equal(error.marker_readiness.observations[0].result, 'PERMANENT');
    assert.equal(error.marker_readiness.observations[0].http_status, status);
    return true;
  });
  assert.deepEqual(trace, ['release-build.json']); assert.deepEqual(delays, []);
});
test('production marker retries bounded transient statuses and transport only, honoring rate limit', async () => {
  const {options, trace, delays} = waitingFixture({markerResponses: [
    () => new Response('unavailable', {status: 503}),
    () => new Response('rate limited', {status: 429, headers: {'retry-after': '7', 'set-cookie': 'secret-do-not-log'}}),
    () => { throw new TypeError('network failure'); }, expectedSha,
  ]});
  const report = await checkDelivery(options);
  assert.equal(report.status, 'PASS');
  assert.deepEqual(delays, [5000, 7000, 5000]);
  assert(trace.slice(0, 4).every(p => p === 'release-build.json'));
  assert.equal(trace[4], 'assets/manifest.json');
  assert.deepEqual(report.marker_readiness.observations.map(x => x.result), ['TRANSIENT', 'TRANSIENT', 'TRANSIENT', 'CURRENT']);
  assert(!JSON.stringify(report).includes('secret-do-not-log'));
});
test('after exact marker, actual corrupt GLB still fails without restarting marker gate', async () => {
  const {options, trace, delays} = waitingFixture({markerResponses: ['d'.repeat(40), expectedSha], fault: {path: 'assets/new-model.glb', body: 'wrong'}});
  const report = await checkDelivery(options);
  assert.equal(report.status, 'FAIL'); assert.equal(report.failed, 1); assert.equal(report.passed, 1);
  assert.equal(report.models.find(r => r.id === 'new-model').error_kind, 'CONTENT_HASH_MISMATCH');
  assert.equal(report.marker_readiness.status, 'READY');
  assert.equal(trace.filter(p => p === 'release-build.json').length, 2);
  assert.deepEqual(delays, [5000]);
});
test('after exact marker, bad catalog still fails with observed readiness and no marker retry', async () => {
  const {options, trace, delays} = waitingFixture({markerResponses: [expectedSha], fault: {path: 'assets/manifest.json', body: JSON.stringify({assets: []})}});
  await assert.rejects(checkDelivery(options), error => {
    assert.match(error.message, /Live catalog differs from pinned commit/);
    assert.equal(error.marker_readiness.status, 'READY');
    return true;
  });
  assert.equal(trace.filter(p => p === 'release-build.json').length, 1);
  assert.deepEqual(delays, []); assert(!trace.some(p => p.endsWith('.glb')));
});

test('production marker uses the remaining deadline as its per-request abort budget, without nested retries', async t => {
  const timeouts = [];
  t.mock.method(AbortSignal, 'timeout', ms => {
    timeouts.push(ms);
    return new AbortController().signal;
  });
  const {options, trace, delays} = waitingFixture({markerWaitMs: 15000, markerResponses: [
    ({advance}) => { advance(8000); throw new TypeError('network timeout'); },
    ({advance}) => { advance(2001); return Response.json({source_commit: expectedSha, models: 3}); },
  ]});
  await assert.rejects(checkDelivery(options), error => {
    assert.equal(error.delivery_error_kind, 'DEPLOYMENT_PROPAGATION_TIMEOUT');
    assert.deepEqual(error.marker_readiness.observations.map(x => x.result), ['TRANSIENT', 'CURRENT_LATE']);
    return true;
  });
  assert.deepEqual(timeouts, [10000, 2000]);
  assert.deepEqual(trace, ['release-build.json', 'release-build.json']);
  assert.deepEqual(delays, [5000]);
});

const pinnedFull = `assets/gallery-${expectedSha}.json`;
function pinnedReadinessFixture({responses = [], markers, budget = 120000, enabled = true, path = pinnedFull, fault} = {}) {
  const {options} = fixture({fault}), legacy = options.fetcher, trace = [], sleeps = [];
  let time = 0, fullCalls = 0, markerCalls = 0, successBodies = 0;
  const body = () => ({total: options.source.assets.length, assets: options.source.assets, gallery_release: {source_commit: expectedSha}});
  const advance = ms => { time += ms; };
  options.markerWaitMs = budget; options.waitForVersionedGallery = enabled;
  options.markerNow = () => time; options.sleep = async ms => { sleeps.push(ms); advance(ms); };
  options.fetcher = async (url, init) => {
    const p = url.pathname.replace('/vault/', ''); trace.push({p, t:time, redirect:init.redirect});
    assert.equal(url.origin, 'https://example.test'); assert.equal(url.search, '?deployment='+expectedSha);
    assert.equal(init.cache, 'no-store');
    if (p === 'release-build.json') {
      const j = markers ? markers({time, call:++markerCalls, advance}) : expectedSha;
      if (j instanceof Response) return j;
      return Response.json({source_commit:j, models:3, gallery_path:path, catalog_path: path === pinnedFull ? `assets/catalog-${expectedSha}.json` : 'assets/catalog.json'});
    }
    if (p === pinnedFull) {
      const index=fullCalls++, r = responses[Math.min(index, responses.length - 1)];
      if (typeof r === 'function') return r({body:body(), advance, init});
      if (typeof r === 'number' && r !== 200) return new Response('test response', {status:r,
        headers:{'content-type':'text/plain','cf-ray':'bounded-fixture-edge','set-cookie':'test-cookie-not-for-reports'}});
      const response=Response.json(body()), read=response.json.bind(response);
      response.json=async()=>{successBodies++;return read();};
      return response;
    }
    return legacy(url,init);
  };
  return {options, trace, sleeps, time:()=>time, gathers:()=>fullCalls, successBodies:()=>successBodies};
}
test('official exact full: first HTTP200 reuses one consumed body, all original checks still run',async()=>{
  const f=pinnedReadinessFixture();const r=await checkDelivery(f.options);
  assert.equal(r.status,'PASS'); assert.equal(r.passed,2); assert.equal(f.trace.length,13);
  assert.deepEqual(f.trace.slice(0,3).map(x=>x.p),['release-build.json',pinnedFull,'assets/manifest.json']);
  assert.equal(f.trace[1].redirect,'manual'); assert.equal(f.gathers(),1); assert.equal(f.successBodies(),1);
  assert.deepEqual(f.sleeps,[]); assert.equal(r.gallery_readiness.attempt_count,1);assert.equal(r.gallery_readiness.observations[0].result,'CURRENT');
});
test('only exact full: 404 then 503 then same-URL exact 200; preserve both actual statuses without secrets',async()=>{
  const f=pinnedReadinessFixture({responses:[404,()=>new Response('later',{status:503,headers:{'retry-after':'7','content-type':'text/plain'}}),200]});
  const r=await checkDelivery(f.options);assert.equal(r.status,'PASS');assert.equal(r.passed,2);
  assert.deepEqual(f.sleeps,[5000,7000]);assert.deepEqual(f.trace.filter(x=>x.p===pinnedFull).map(x=>x.t),[0,5000,12000]);
  assert.deepEqual(r.gallery_readiness.observations.map(x=>[x.http_status,x.result]),[[404,'TRANSIENT'],[503,'TRANSIENT'],[200,'CURRENT']]);
  assert.equal(r.gallery_readiness.observations[0].details.response_headers['cf-ray'],'bounded-fixture-edge');
  assert(!JSON.stringify(r).includes('test-cookie-not-for-reports')); assert.equal(f.successBodies(),1);
});
test('shared clock: 115s marker, full 503 Retry-After 9s consumes only remaining 5s; zero further GETs',async()=>{
  const f=pinnedReadinessFixture({markers:({time})=>time<115000?'d'.repeat(40):expectedSha,responses:[()=>new Response('later',{status:503,headers:{'retry-after':'9'}}),200]});
  await assert.rejects(checkDelivery(f.options),e=>{assert.equal(e.marker_readiness.elapsed_ms,115000);assert.equal(e.gallery_readiness.status,'TIMEOUT');assert.equal(e.gallery_readiness.remaining_budget_at_start_ms,5000);assert.equal(e.gallery_readiness.observations[0].http_status,503);assert.equal(e.delivery_error_kind,'PINNED_GALLERY_PROPAGATION_TIMEOUT');return true});
  assert.equal(f.time(),120000);assert.equal(f.gathers(),1);assert(!f.trace.some(x=>x.p==='assets/manifest.json'||x.p.endsWith('.glb')));
});
test('shared retry deadline also caps each full request, rejects valid body first completed too late',async t=>{
  const caps=[];t.mock.method(AbortSignal,'timeout',n=>{caps.push(n);return new AbortController().signal;});
  const f=pinnedReadinessFixture({budget:18000,markers:({call,advance})=>{if(call===1){advance(8000);return 'd'.repeat(40)}return expectedSha},
    responses:[({body,advance})=>{advance(5001);return Response.json(body)}]});
  await assert.rejects(checkDelivery(f.options),e=>{assert.equal(e.gallery_readiness.observations[0].result,'CURRENT_LATE');assert.equal(e.gallery_readiness.status,'TIMEOUT');return true});
  assert.deepEqual(caps,[10000,5000,5000]);assert.equal(f.gathers(),1);
});
test('zero remaining budget after exact marker never fetches the full path or another resource',async()=>{
 const f=pinnedReadinessFixture({budget:500,markers:({advance})=>{advance(500);return expectedSha}});
 await assert.rejects(checkDelivery(f.options),e=>{assert.equal(e.marker_readiness.status,'READY');assert.equal(e.gallery_readiness.status,'TIMEOUT');assert.equal(e.gallery_readiness.attempt_count,0);return true});
 assert.deepEqual(f.trace.map(x=>x.p),['release-build.json']);
});
for(const status of [401,403,429,500,502,504,302,201])test(`exact full HTTP${status} is not the specifically admitted 404/503 and fails once`,async()=>{
 const f=pinnedReadinessFixture({responses:[status,200]});
 await assert.rejects(checkDelivery(f.options),e=>{const y=e.gallery_readiness;assert.equal(y.status,'FAIL');assert.equal(y.attempt_count,1);assert.equal(y.observations[0].http_status,status);return true});
 assert.equal(f.gathers(),1);assert.deepEqual(f.sleeps,[]);assert.equal(f.trace.at(-1).p,pinnedFull);
});
for(const [label,make]of [
 ['wrong current source',({body})=>Response.json({...body,gallery_release:{source_commit:'e'.repeat(40)}})],
 ['missing source',({body})=>Response.json({...body,gallery_release:{}})],
 ['bad JSON',()=>new Response('{')],
 ['wrong total',({body})=>Response.json({...body,total:999})],
 ['wrong ID sequence',({body})=>Response.json({...body,assets:[...body.assets].reverse()})],
 ['duplicate ID',({body})=>Response.json({...body,assets:body.assets.map(()=>body.assets[0])})],
 ['body read failure',()=>{const r=Response.json({});r.json=async()=>{throw new TypeError('read failure')};return r;}],
])test(`full HTTP200 invalid ${label} never repolls or reaches delivery`,async()=>{
 const f=pinnedReadinessFixture({responses:[make,200]});await assert.rejects(checkDelivery(f.options),e=>{assert.equal(e.delivery_error_kind,'INVALID_PINNED_FULL_GALLERY');assert.equal(e.gallery_readiness.observations[0].http_status,200);assert.equal(e.gallery_readiness.status,'FAIL');if(label==='wrong current source')assert.equal(e.delivery_failure_details.source_commit,'e'.repeat(40));return true});
 assert.deepEqual(f.trace.map(x=>x.p),['release-build.json',pinnedFull]);assert.deepEqual(f.sleeps,[]);
});
test('full transport error does not guess an HTTP code and makes no second request',async()=>{
 const f=pinnedReadinessFixture({responses:[()=>{throw new TypeError('transport unavailable')},200]});
 await assert.rejects(checkDelivery(f.options),e=>{assert.equal(e.gallery_readiness.status,'FAIL');assert(!('http_status'in e.gallery_readiness.observations[0]));return true});assert.equal(f.gathers(),1);
});
test('persistent pinned 404 times out with original first 404 retained; no manifest or model GET',async()=>{
 const f=pinnedReadinessFixture({budget:12000,responses:[404]});await assert.rejects(checkDelivery(f.options),e=>{assert.equal(e.gallery_readiness.status,'TIMEOUT');assert.equal(e.gallery_readiness.observations[0].http_status,404);return true});assert.deepEqual(f.sleeps,[5000,5000,2000]);assert.equal(f.gathers(),3);assert.equal(f.time(),12000);assert(!f.trace.some(q=>q.p==='assets/manifest.json'));
});
for(const [label,enabled,budget]of [['default API/candidate',false,0],['marker-only opt-in',false,120000],['new option without a marker gate',true,0]])test(`${label}: ordinary order and single permanent full 404 stay unchanged`,async()=>{
 const f=pinnedReadinessFixture({enabled,budget,responses:[404,200]});await assert.rejects(checkDelivery(f.options),e=>{assert.equal(e.delivery_error_kind,'HTTP_RESPONSE_ERROR');assert(!e.gallery_readiness);return true});
 assert.deepEqual(f.trace.map(x=>x.p),['release-build.json','assets/manifest.json',pinnedFull]);assert.deepEqual(f.sleeps,[]);
});
test('a legacy alias is not a qualifying versioned URL, and no browse or speculative request is made',async()=>{
 const f=pinnedReadinessFixture({path:'assets/gallery.json'});const r=await checkDelivery(f.options);assert.equal(r.status,'PASS');assert(!r.gallery_readiness);
 assert.deepEqual(f.trace.slice(0,3).map(x=>x.p),['release-build.json','assets/manifest.json','assets/gallery.json']);assert.equal(f.gathers(),0);
});
test('wrong marker path is never requested and cannot trigger new waiting',async()=>{
 const f=pinnedReadinessFixture({path:'assets/gallery-'+'e'.repeat(40)+'.json'});await assert.rejects(checkDelivery(f.options),/Wrong gallery release path/);
 assert.equal(f.gathers(),0);assert.deepEqual(f.sleeps,[]);assert.deepEqual(f.trace.map(x=>x.p),['release-build.json']);
});
for(const [name,path,body]of [['GLB','assets/new-model.glb','wrong'],['wheel','gallery/new-model-wheel.png','wrong'],['detail','gallery/new-model-detail.png','wrong'],['English','models/new-model/','<h1>wrong</h1>'],['Chinese','zh-CN/models/new-model/','<h1>wrong</h1>']])test(`new full gate recovered; original ${name} corruption is still a real model FAIL`,async()=>{
 const f=pinnedReadinessFixture({responses:[404,200],fault:{path,body}});const r=await checkDelivery(f.options);
 assert.equal(r.status,'FAIL');assert.equal(r.passed,1);assert.equal(r.failed,1);assert.equal(r.models.find(a=>a.id==='new-model').status,'FAIL');assert.equal(r.gallery_readiness.status,'READY');assert.equal(f.gathers(),2);
});
