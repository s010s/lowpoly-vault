import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {link, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {buildSimple} from './ci-build-simple.mjs';
import {inspectCandidate} from './ci-release-delivery-candidate.mjs';

process.env.SITE_BASE = '/lowpoly-vault/';
process.env.SITE_ORIGIN = 'https://leon-made-this.work';
process.env.GITHUB_SHA = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();

await buildSimple();
const report = await inspectCandidate({expectedSha: process.env.GITHUB_SHA});
await mkdir('qa/candidate-delivery', {recursive: true});
await writeFile('qa/candidate-delivery/report.json', JSON.stringify(report, null, 2) + '\n');
assert.equal(report.status, 'PASS', JSON.stringify(report.failures?.slice(0, 3)));
const canonical = process.env.SITE_ORIGIN + process.env.SITE_BASE;
const home = await readFile('dist/index.html', 'utf8');
assert.ok(home.includes(`rel="canonical" href="${canonical}"`), 'Missing production canonical URL');

// The directory inside the asset root matches the public URL, including on direct model visits.
const root = resolve('dist-cloudflare');
await rm(root, {recursive: true, force: true});
await mkdir(root);
const reports = new Set(['dist/glb-material-gate.json', 'dist/glb-byte-budget.json'].map(path => resolve(path)));
// Both directories live in this checkout. Link the verified files to avoid a second
// multi-gigabyte copy on the CI runner while preserving dist for readback.
async function stageDirectory(source, target) {
  await mkdir(target, {recursive: true});
  for (const item of await readdir(source, {withFileTypes: true})) {
    const from = resolve(source, item.name), to = resolve(target, item.name);
    if (reports.has(from)) continue;
    if (item.isDirectory()) await stageDirectory(from, to);
    else {
      assert.ok(item.isFile(), 'Unexpected non-file in the verified build: ' + from);
      await link(from, to);
    }
  }
}
await stageDirectory(resolve('dist'), resolve(root, 'lowpoly-vault'));
console.log(`Cloudflare assets ready for ${canonical} (${report.passed} model delivery checks)`);
