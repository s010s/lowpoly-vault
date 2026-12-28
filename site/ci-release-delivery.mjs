/** Actual HTTP delivery checks of changed GLBs, posters and localized pages.
 * This checks deployed bytes; it does not repeat artistic or model acceptance.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {releaseCatalogPath} from './release-catalog-path.js';
import {creditText} from './asset-delivery.mjs';
import {resolveGlbRoles} from './glb-roles.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const commit = value => { assert(/^[a-f0-9]{40}$/.test(value || ''), 'Full commit SHA required'); return value; };
const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_RETRY_BASE_MS = 500;
const DEFAULT_MAX_RETRY_DELAY_MS = 15000;
function parseRetryAfterMs(header) {
  if (!header) return null;
  const trimmed = String(header).trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) return Math.ceil(Number(trimmed) * 1000);
  const timestamp = Date.parse(trimmed);
  if (Number.isFinite(timestamp)) return Math.max(0, timestamp - Date.now());
  return null;
}
function retryDelayMs(attempt, response, retryBaseMs, maxRetryDelayMs) {
  const backoff = retryBaseMs * (2 ** attempt);
  const retryAfter = response ? parseRetryAfterMs(response.headers.get('retry-after')) : null;
  return Math.min(maxRetryDelayMs, Math.max(0, retryAfter !== null ? Math.max(backoff, retryAfter) : backoff));
}
function isRetryableFetchError(error) {
  if (!error || error.name === 'AssertionError' || error.delivery_error_kind) return false;
  return error.name === 'TimeoutError' || error.name === 'AbortError' || error instanceof TypeError;
}
async function httpFailure(path, response) {
  const headers = {};
  for (const name of ['date', 'server', 'via', 'content-type', 'retry-after', 'age', 'x-cache', 'x-cache-hits', 'x-served-by', 'x-github-request-id', 'x-fastly-request-id', 'cf-ray']) {
    const value = response.headers.get(name);
    if (value !== null) headers[name] = value.slice(0, 256);
  }
  const details = {path, http_status: response.status, status_text: response.statusText, response_headers: headers};
  // Collect at most 2048 public error-text bytes; cancel error bodies on every content type.
  if (/^(text\/|application\/(?:json|xml|problem\+json))/i.test(headers['content-type'] || '') && response.body) {
    const reader = response.body.getReader(), chunks = []; let size = 0;
    try {
      while (size < 2048) {
        const {done, value} = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value.subarray(0, 2048 - size)); chunks.push(chunk); size += chunk.length;
      }
      details.public_error_excerpt = Buffer.concat(chunks).toString('utf8').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 512);
    } catch { details.public_error_excerpt_unavailable = true; }
    finally { try { await reader.cancel(); } catch {} finally { reader.releaseLock(); } }
  } else if (response.body) await response.body.cancel().catch(() => {});
  const error = new Error(`${path}: HTTP ${response.status}`);
  error.delivery_error_kind = 'HTTP_RESPONSE_ERROR'; error.delivery_failure_details = details;
  return error;
}
function anchorTargets(html, pageURL) {
  // Ignore JSON-LD, script strings and comments: they are not download anchors.
  const markup = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const targets = [];
  for (const tag of markup.matchAll(/<a\b([^>]*)>/gi)) {
    const attribute = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(tag[1]);
    if (!attribute) continue;
    const href = (attribute[1] ?? attribute[2] ?? attribute[3]).replace(/&amp;/gi, '&');
    try { targets.push(new URL(href, pageURL).href); } catch { /* Invalid href is not a delivery link. */ }
  }
  return targets;
}
function hasLocalizedHeading(html, name) {
  const markup = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  return [...markup.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/gi)].some(match => match[1].replace(/<[^>]*>/g, '').trim() === escapeHTML(name));
}

export async function checkDelivery({
  baseURL,
  expectedSha,
  baseline,
  source,
  resources,
  fetcher = fetch,
  concurrency = 4,
  maxRetries = DEFAULT_MAX_RETRIES,
  retryBaseMs = DEFAULT_RETRY_BASE_MS,
  maxRetryDelayMs = DEFAULT_MAX_RETRY_DELAY_MS,
  sleep = ms => new Promise(done => setTimeout(done, ms)),
}) {
  commit(expectedSha);
  assert(Number.isInteger(concurrency) && concurrency > 0 && concurrency <= 8);
  assert(Number.isInteger(maxRetries) && maxRetries >= 0 && maxRetries <= 10);
  const base = new URL(baseURL);
  assert(['https:', 'http:'].includes(base.protocol) && !base.username && !base.password, 'Invalid site URL');
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const get = async path => {
    assert(typeof path === 'string' && !path.startsWith('/') && !path.includes('..') && !path.includes('\\'), 'Unsafe delivery path');
    const url = new URL(path, base);
    assert(url.origin === base.origin && url.pathname.startsWith(base.pathname), 'Delivery path escapes site');
    url.searchParams.set('deployment', expectedSha);
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await fetcher(url, {signal: AbortSignal.timeout(60000), cache: 'no-store'});
      } catch (error) {
        if (attempt < maxRetries && isRetryableFetchError(error)) {
          const delay = retryDelayMs(attempt, null, retryBaseMs, maxRetryDelayMs);
          console.log('DELIVERY_RETRY', path, `${error.name || 'Error'} (attempt ${attempt + 1}/${maxRetries}, wait ${delay}ms)`);
          await sleep(delay);
          continue;
        }
        throw error;
      }
      if (response.ok) return response;
      if (attempt < maxRetries && RETRYABLE_HTTP_STATUSES.has(response.status)) {
        const delay = retryDelayMs(attempt, response, retryBaseMs, maxRetryDelayMs);
        if (response.body) await response.body.cancel().catch(() => {});
        console.log('DELIVERY_RETRY', path, `HTTP ${response.status} (attempt ${attempt + 1}/${maxRetries}, wait ${delay}ms)`);
        await sleep(delay);
        continue;
      }
      throw await httpFailure(path, response);
    }
  };
  const marker = await (await get('release-build.json')).json();
  assert.equal(marker.source_commit, expectedSha, 'Deployment not yet current');
  const live = await (await get('assets/manifest.json')).json();
  const pinnedGallery=releaseCatalogPath('gallery',expectedSha);
  assert(!marker.gallery_path||['assets/gallery.json',pinnedGallery].includes(marker.gallery_path), 'Wrong gallery release path');
  if(marker.catalog_path) assert.equal(marker.catalog_path,releaseCatalogPath('catalog',marker.gallery_path===pinnedGallery?expectedSha:''),'Wrong detail catalog release path');
  const gallery = await (await get(marker.gallery_path||'assets/gallery.json')).json();
  const roleIdentity=a=>{const r=resolveGlbRoles(a);return r.split?[a.id,r.raw.path,r.raw.sha256,r.raw.bytes,r.web.path,r.web.sha256,r.web.bytes,...(r.profile?[r.profile]:[])]:[a.id,a.glb,a.sha256.glb];};
  assert.deepEqual(live.assets.map(roleIdentity),source.assets.map(roleIdentity),'Live catalog differs from pinned commit');
  assert.deepEqual(gallery.assets.filter(a=>resolveGlbRoles(a).split).map(roleIdentity),source.assets.filter(a=>resolveGlbRoles(a).split).map(roleIdentity),'Gallery web roles differ from pinned commit');
  assert.equal(marker.models, source.assets.length);
  assert.equal(gallery.assets.length, source.assets.length);
  const old = new Map(baseline.assets.map(a => [a.id,a]));
  const packageInput = (a,manifest)=>JSON.stringify([a.glb?.split('/').at(-1),a.sha256?.glb,a.blend?.split('/').at(-1),a.sha256?.blend,creditText(a,manifest)]);
  const selected = source.assets.filter(a => {
    const prior=old.get(a.id);
    return prior?.sha256.glb!==a.sha256.glb || (prior&&JSON.stringify(roleIdentity(prior))!==JSON.stringify(roleIdentity(a))) ||
      (prior&&resolveGlbRoles(a).split&&JSON.stringify([a.blend,a.sha256?.blend,a.file_sizes?.blend,creditText(a,source)])!==JSON.stringify([prior.blend,prior.sha256?.blend,prior.file_sizes?.blend,creditText(prior,baseline)])) ||
      (a.zipVersioned===true&&(prior.zipVersioned!==true||packageInput(a,source)!==packageInput(prior,baseline)));
  });
  assert(selected.length > 0, 'No changed models selected');
  const pins = new Map(resources.files.map(f => [f.path, f]));
  const display = new Map(gallery.assets.map(a => [a.id, a]));
  const liveAssets = new Map(live.assets.map(a => [a.id,a]));
  const report = {status: 'RUNNING', source_commit: expectedSha, started_at: new Date().toISOString(),
    scope: 'Actual HTTP GET bytes and localized HTML; no repeated model acceptance or browser/device interaction test.',
    total_catalog_ids: source.assets.length, selected_count: selected.length, models: []};
  const binary = async (path, expectedHash, expectedBytes) => {
    assert(/^[a-f0-9]{64}$/.test(expectedHash || ''), `Missing SHA: ${path}`);
    assert(Number.isInteger(expectedBytes) && expectedBytes > 0, `Missing size: ${path}`);
    const response = await get(path), bytes = Buffer.from(await response.arrayBuffer());
    const actual = {path, http_status: response.status, bytes: bytes.length, sha256: sha(bytes)};
    if (actual.sha256 !== expectedHash) {
      const error = new Error(`SHA mismatch: ${path}`);
      error.delivery_error_kind = 'CONTENT_HASH_MISMATCH';
      error.delivery_failure_details = {...actual, expected_sha256: expectedHash};
      throw error;
    }
    assert.equal(bytes.length, expectedBytes, `Size mismatch: ${path}`);
    return actual;
  };
  let next = 0;
  await Promise.all(Array.from({length: Math.min(concurrency, selected.length)}, async () => {
    while (next < selected.length) {
      const asset = selected[next++];
      const row = {id: asset.id, change: old.has(asset.id) ? 'replacement' : 'new', status: 'RUNNING', posters: [], pages: []};
      try {
        const roles=resolveGlbRoles(asset);
        row.glb = await binary(asset.glb, asset.sha256.glb, roles.split?roles.raw.bytes:asset.file_sizes.glb);
        const shown = display.get(asset.id);
        if(roles.split){
          if(roles.profile)row.web_glb_profile=roles.profile;
          row.web_glb=await binary(roles.web.path,roles.web.sha256,roles.web.bytes);
          assert.deepEqual(roleIdentity(shown),roleIdentity(asset),'Gallery paired roles differ');
          const deliveredRoleAsset=liveAssets.get(asset.id);
          assert.equal(deliveredRoleAsset?.downloads?.glb,roles.raw.path,'Raw download role differs');
          assert.equal(shown?.downloads?.glb,roles.raw.path,'Gallery raw download role differs');
          for(const data of [shown,deliveredRoleAsset]){
            assert.equal(data?.blend,asset.blend,'Blend role path differs');
            assert.equal(data?.downloads?.blend,asset.blend,'Blend download role differs');
            assert.equal(data?.sha256?.blend,asset.sha256.blend,'Blend role SHA differs');
            assert.equal(data?.blend_bytes??data?.file_sizes?.blend,asset.file_sizes?.blend??asset.blend_bytes,'Blend role bytes differ');
          }
          row.blend=await binary(asset.blend,asset.sha256.blend,asset.file_sizes?.blend??asset.blend_bytes);
          const credits=Buffer.from(creditText(asset,source),'utf8'),creditsPath=`assets/downloads/${asset.id}-CREDITS.txt`;
          assert.equal(deliveredRoleAsset?.downloads?.credits,creditsPath,'Credits download path changed');
          assert.equal(deliveredRoleAsset?.sha256?.credits,sha(credits),'Delivered credits identity missing or differs');
          assert.equal(shown?.sha256?.credits,sha(credits),'Gallery credits identity missing or differs');
          assert.equal(shown?.downloads?.credits,creditsPath,'Gallery credits download path differs');
          assert.equal(shown?.credits_bytes,credits.length,'Gallery credits length differs');
          assert.equal(deliveredRoleAsset?.credits_bytes,credits.length,'Manifest credits length differs');
          row.credits=await binary(creditsPath,sha(credits),credits.length);
        }
        assert.equal(shown?.sha256.glb, asset.sha256.glb, 'Gallery GLB differs');
        const delivered=liveAssets.get(asset.id),bundle=delivered?.downloads?.bundle;
        if(asset.zipVersioned===true) {
          const sha256=delivered?.sha256?.bundle;
          assert(/^[a-f0-9]{64}$/.test(sha256||''),'Missing versioned ZIP digest');
          assert.equal(bundle,`assets/downloads/${asset.id}-${sha256.slice(0,16)}.zip`,'ZIP does not use its exact version');
          assert.equal(shown.downloads?.bundle,bundle,'Gallery ZIP differs from delivered manifest');
          row.bundle=await binary(bundle,sha256,delivered.file_sizes.bundle);
        }else if(bundle) {
          assert.equal(bundle,`assets/downloads/${asset.id}.zip`,'Non-opted-in ZIP URL changed');
          assert.equal(shown.downloads?.bundle,bundle,'Gallery ZIP differs from delivered manifest');
        }
        for (const role of ['wheel', 'detail']) {
          const path = resources.posters[asset.id]?.[role], pin = pins.get(path);
          assert(pin, `Missing poster pin: ${asset.id}/${role}`);
          assert.equal(shown.galleryPosters[role], path, 'Gallery poster differs');
          row.posters.push({role, ...await binary(path, pin.sha256, pin.bytes)});
        }
        for (const [path, language] of [[`models/${asset.id}/`, 'en'], [`zh-CN/models/${asset.id}/`, 'zh']]) {
          const response = await get(path), html = await response.text();
          assert(hasLocalizedHeading(html, asset.name[language]), `Localized name missing: ${path}`);
          const targets = anchorTargets(html, new URL(path, base));
          assert(targets.includes(new URL(asset.glb, base).href), `GLB link missing: ${path}`);
          if(roles.split){
            const webURL=new URL(roles.web.path,base);
            assert(!targets.some(t=>{const u=new URL(t);return u.origin===webURL.origin&&u.pathname===webURL.pathname;}),`Web GLB must not be a download link: ${path}`);
            assert(targets.includes(new URL(asset.blend,base).href),`Blend link missing: ${path}`);
            assert(targets.includes(new URL(`assets/downloads/${asset.id}-CREDITS.txt`,base).href),`Credits link missing: ${path}`);
          }
          if(bundle) assert(targets.includes(new URL(bundle,base).href), `ZIP link missing: ${path}`);
          assert(targets.includes('https://creativecommons.org/licenses/by/4.0/'), `License link missing: ${path}`);
          row.pages.push({path, language, http_status: response.status, bytes: Buffer.byteLength(html), sha256: sha(html), checks: ['localized-name', 'selected-glb-link', 'CC-BY-4.0-link']});
        }
        row.status = 'PASS';
      } catch (error) {
        row.status = 'FAIL'; row.error = error.message;
        row.error_kind = error.delivery_error_kind || 'DELIVERY_CHECK_ERROR';
        if (error.delivery_failure_details) row.failure_details = error.delivery_failure_details;
      }
      report.models.push(row);
      console.log('DELIVERY_' + row.status, row.id, row.error || row.glb.sha256);
    }
  }));
  report.models.sort((a,b) => a.id.localeCompare(b.id));
  report.passed = report.models.filter(a => a.status === 'PASS').length;
  report.failed = report.models.length - report.passed;
  report.status = report.failed ? 'FAIL' : 'PASS';
  report.finished_at = new Date().toISOString();
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let report;
  try {
    const expectedSha = commit(process.env.DEPLOYED_SHA), baselineSha = commit(process.env.DELIVERY_BASELINE_SHA);
    const pinned = async (revision, path) => {
      const response = await fetch(`https://raw.githubusercontent.com/s010s/lowpoly-vault/${revision}/${path}`, {signal: AbortSignal.timeout(60000)});
      assert(response.ok, `Pinned source HTTP ${response.status}: ${path}`);
      return response.json();
    };
    const [baseline, source, resources] = await Promise.all([pinned(baselineSha, 'assets/manifest.json'), pinned(expectedSha, 'assets/manifest.json'), pinned(expectedSha, 'site/public/gallery/resources.json')]);
    report = await checkDelivery({baseURL: process.env.SITE_URL, expectedSha, baseline, source, resources});
    report.baseline_commit = baselineSha;
  } catch (error) {
    report = {status: 'FAIL', error: error.message, error_kind: error.delivery_error_kind || 'DELIVERY_CHECK_ERROR'};
    if (error.delivery_failure_details) report.failure_details = error.delivery_failure_details;
  }
  await mkdir('qa/live-smoke', {recursive: true});
  await writeFile('qa/live-smoke/release-delivery.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({status: report.status, selected: report.selected_count, passed: report.passed, failed: report.failed, error: report.error}));
  if (report.status !== 'PASS') process.exitCode = 1;
}
