/** Geometry/matrix fixtures only: real texture decoding remains browser-parser coverage. */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { inspectClips } from '../idle-playback.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const repositoryURL = new URL('../../../', import.meta.url);
export const referencesURL = new URL('../../public/gallery/scale-reference/', import.meta.url);
export const assetURL = path => new URL(path, repositoryURL);
export async function publishedModels() {
  return JSON.parse(await readFile(new URL('assets/manifest.json', repositoryURL), 'utf8')).assets;
}
export function geometryOnlyLoader() {
  return new GLTFLoader().register(() => ({ name:'GeometryOnlyTextureFixture', loadTexture:() => Promise.resolve(new THREE.Texture()) }));
}
export async function parseGeometry(path) {
  const bytes = await readFile(path);
  return geometryOnlyLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}
/** The live renderer measures the selected Idle at t=0 before mounting a fresh instance. */
export async function readDesktopEntry(asset) {
  const bytes = await readFile(assetURL(asset.glb));
  const gltf = await geometryOnlyLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const { box, idle, skinned } = inspectClips(gltf);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== asset.sha256?.glb) throw new Error(asset.id + ' GLB digest does not match the manifest');
  return { root: gltf.scene, idle, skinned, box, size: box.getSize(new THREE.Vector3()), sha256 };
}
/** Intercept runtime-created loaders only inside this deterministic Node process. */
export function installGeometryOnlyTextureFixture() {
  const original = GLTFLoader.prototype.parse;
  const installed = Symbol('geometry-only-fixture');
  GLTFLoader.prototype.parse = function (...args) {
    if (!this[installed]) {
      this.register(() => ({ name:'GeometryOnlyTextureFixture', loadTexture:() => Promise.resolve(new THREE.Texture()) }));
      this[installed] = true;
    }
    return original.apply(this, args);
  };
  return () => { GLTFLoader.prototype.parse = original; };
}
