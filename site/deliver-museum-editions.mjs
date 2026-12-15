import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { museumEditionHref } from './museum-edition-links.js';
import editions from './museum-editions.json' with { type: 'json' };
import { normalizeSiteBase, routeHref } from './routes.js';

const escape = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const strings = {
  en: {
    edition: 'Museum animation edition', originalLabel: 'Original Vault model', alternateLabel: '中文',
    loadLabel: 'View in 3D', playLabel: 'Play animation', downloadLabel: 'Download animated GLB',
    creditsLabel: 'Attribution', museumName: 'Prehistoric Animal Museum',
    description: 'Adapted from the Vault model with rigging, an idle animation and surface refinements for the',
  },
  'zh-CN': {
    edition: '博物馆动画版', originalLabel: 'Vault 原版模型', alternateLabel: 'English',
    loadLabel: '查看 3D', playLabel: '播放动作', downloadLabel: '下载动画 GLB',
    creditsLabel: '署名文本', museumName: '史前动物博物馆',
    description: '从 Vault 原版制作，加入骨骼绑定、待机动画和表面细节，用于',
  },
};

export async function deliverMuseumEditions(manifest, out, { base = process.env.SITE_BASE || '/' } = {}) {
  assert(!manifest.review_only, 'Museum editions are bound to a published catalog');
  base = normalizeSiteBase(base);
  const assets = new Map(manifest.assets.map(asset => [asset.id, asset]));
  const published = Object.entries(editions).filter(([id]) => assets.has(id));
  if (!published.length) return;
  const templatePath = resolve(out, 'museum-edition.html');
  const template = await readFile(templatePath, 'utf8');
  for (const [id, edition] of published) {
    const asset = assets.get(id);
    assert(asset && /^[a-z0-9-]+$/.test(id), 'Missing published model: ' + id);
    assert(/^[a-f0-9]{64}$/.test(edition.sha256) && /^[a-f0-9]{64}$/.test(edition.sourceSha256), 'Invalid edition hash: ' + id);
    const glbPath = `assets/museum-editions/${id}/${edition.sha256}.glb`;
    const source = resolve(glbPath);
    assert.equal(await realpath(source), source, 'Edition must be a regular delivery member');
    const bytes = await readFile(source);
    assert.equal(bytes.byteLength, edition.bytes, 'Edition size changed: ' + id);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), edition.sha256, 'Edition hash changed: ' + id);
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF', 'Invalid binary glTF: ' + id);
    assert.match(edition.source, /^https:\/\/github\.com\/s010s\/lowpoly-vault\/blob\/[a-f0-9]{40}\/assets\/.+\/model\.glb$/);
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    assert(gltf.animations?.some(animation => animation.name === 'Idle') &&
      gltf.skins?.length && gltf.extensionsRequired?.includes('EXT_meshopt_compression'), 'Missing animated Meshopt model: ' + id);
    assert(![...gltf.buffers, ...gltf.images].some(resource => resource.uri), 'Edition has external dependencies: ' + id);
    assert.match(edition.poster.sha256, /^[a-f0-9]{64}$/, 'Invalid edition poster hash: ' + id);
    const posterPath = `assets/museum-editions/${id}/${edition.poster.sha256}.webp`;
    const poster = await readFile(resolve(posterPath));
    assert.equal(poster.byteLength, edition.poster.bytes, 'Edition poster size changed: ' + id);
    assert.equal(createHash('sha256').update(poster).digest('hex'), edition.poster.sha256, 'Edition poster hash changed: ' + id);
    assert(poster.toString('ascii', 0, 4) === 'RIFF' && poster.toString('ascii', 8, 12) === 'WEBP', 'Invalid edition poster: ' + id);
    const destination = resolve(out, glbPath);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes);
    await writeFile(resolve(out, posterPath), poster);
    const creditsPath = `assets/museum-editions/${id}/${edition.sha256}-CREDITS.txt`;
    const museumUrl = `https://leon-made-this.work/museum/en/?animal=${id}`;
    await writeFile(resolve(out, creditsPath), [
      asset.name.en, asset.name.zh, '', 'Creator: Leon Made This / s010s', 'License: CC BY 4.0',
      'https://creativecommons.org/licenses/by/4.0/', 'Museum adaptation: ' + museumUrl,
      'Original Vault model: ' + edition.source, 'Original Vault GLB SHA-256: ' + edition.sourceSha256,
      'Changes: rigging, an Idle animation and surface refinements. GLB packaged with WebP textures and Meshopt.',
      'Edition GLB SHA-256: ' + edition.sha256,
      'Edition poster: the opening Idle pose rendered from this GLB. Poster SHA-256: ' + edition.poster.sha256, '',
    ].join('\n'));
    for (const [lang, copy] of Object.entries(strings)) {
      const alternateLang = lang === 'en' ? 'zh-CN' : 'en';
      const values = {
        ...copy, id, lang, alternateLang, name: asset.name[lang === 'en' ? 'en' : 'zh'],
        original: routeHref({ type: 'detail', lang, id }, base),
        alternate: museumEditionHref(id, alternateLang, base),
        poster: base + posterPath, glb: base + glbPath, credits: base + creditsPath,
        sha256: edition.sha256, bytes: edition.bytes, size: (edition.bytes / 1e6).toFixed(2) + ' MB',
        source: `https://leon-made-this.work/museum/${lang}/?animal=${id}`,
      };
      const pagePath = resolve(out, museumEditionHref(id, lang, base).slice(base.length), 'index.html');
      await mkdir(dirname(pagePath), { recursive: true });
      await writeFile(pagePath, template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        assert(Object.hasOwn(values, key), 'Unknown museum edition template field: ' + key);
        return escape(values[key]);
      }));
    }
  }
  await rm(templatePath);
}
