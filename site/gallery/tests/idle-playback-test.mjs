import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {inspectClips, mountSpecimen} from '../idle-playback.js';
import {DesktopIdleRenderer} from '../desktop-idle-renderer.js';

// The lower edge is fixed. At the upper tip an unnamed joint moves along X and
// a relative morph moves along Y. Idle's first key intentionally differs from rest.
function specimen() {
  const scene = new T.Group(), geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([0,0,0, 1,0,0, 1,1,0], 3));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 1,0,0,0], 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4));
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [new T.Float32BufferAttribute([0,0,0, 0,0,0, 0,1,0], 3)];
  const mesh = new T.SkinnedMesh(geometry, new T.MeshBasicMaterial());
  mesh.name = 'Body';
  const base = new T.Bone(), tip = new T.Bone();
  scene.add(mesh); mesh.add(base); base.add(tip);
  mesh.bind(new T.Skeleton([base, tip]));
  const clip = new T.AnimationClip('Idle', 2, [
    // GLTFLoader puts the original UUID in this binding when a node has no name.
    new T.VectorKeyframeTrack(tip.uuid + '.position', [0,1,2], [.25,0,0, .75,0,0, .25,0,0]),
    new T.NumberKeyframeTrack('Body.morphTargetInfluences', [0,1,2], [.125,.625,.125]),
  ]);
  return {scene, animations:[clip]};
}

function vertex(root, index) {
  root.updateMatrixWorld(true);
  return root.getObjectByName('Body').getVertexPosition(index, new T.Vector3()).toArray();
}
function entry(gltf) {
  const result = inspectClips(gltf);
  return {...result, root:gltf.scene, size:result.box.getSize(new T.Vector3())};
}
function close(actual, expected) {
  assert.equal(actual.length, expected.length);
  actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-6, `${actual} != ${expected}`));
}

test('Idle fits the first displayed pose and loops independent skeletons and morphs', () => {
  const source = specimen(), cached = entry(source);
  close(cached.box.min.toArray(), [0,0,0]);
  close(cached.box.max.toArray(), [1.25,1.125,0]);
  close(vertex(cached.root, 2), [1,1,0]);
  const detail = mountSpecimen(cached), hover = mountSpecimen(cached);
  close(vertex(detail.root, 2), [1.25,1.125,0]);
  for (let step = 1; step <= 32; step++) {
    detail.idle.advance(1/16);
    const phase = 1 - Math.abs(1 - step/16);
    close(vertex(detail.root, 2), [1.25 + .5*phase,1.125 + .5*phase,0]);
    close(vertex(detail.root, 0), [0,0,0]);
    close(vertex(detail.root, 1), [1,0,0]);
    close(vertex(hover.root, 2), [1.25,1.125,0]);
  }
  hover.idle.advance(1);
  detail.idle.dispose();
  close(vertex(hover.root, 2), [1.75,1.625,0]);
  hover.idle.rewind();
  close(vertex(hover.root, 2), [1.25,1.125,0]);
  hover.idle.dispose();
  close(vertex(cached.root, 2), [1,1,0]);
});

test('morph-only instances keep their display offsets when Idle also animates the file root', () => {
  const fixture = specimen(), scene = new T.Group();
  const body = new T.Mesh(fixture.scene.getObjectByName('Body').geometry);
  body.name = 'Body'; scene.add(body);
  const clip = new T.AnimationClip('Idle', 2, [
    new T.VectorKeyframeTrack('.position', [0,1,2], [0,0,0, .5,0,0, 0,0,0]),
    fixture.animations[0].tracks[1],
  ]);
  const cached = entry({scene, animations:[clip]});
  const detail = mountSpecimen(cached), hover = mountSpecimen(cached);
  detail.root.position.x = 8;
  detail.idle.advance(1);
  const mesh = detail.root.getObjectByName('Body');
  detail.root.updateMatrixWorld(true);
  close(mesh.localToWorld(mesh.getVertexPosition(2, new T.Vector3())).toArray(), [9.5,1.625,0]);
  close(vertex(hover.root, 2), [1,1.125,0]);
  close(vertex(scene, 2), [1,1,0]);
  detail.idle.dispose(); hover.idle.dispose();
});

test('static files and unrelated clips retain their original bounds and authored pose', () => {
  const scene = new T.Group(), box = new T.Mesh(new T.BoxGeometry(2,1,4));
  box.name = 'Body'; box.position.set(-3,5,7); scene.add(box);
  const unrelated = new T.AnimationClip('Walk', 1, [new T.VectorKeyframeTrack('Body.position', [0,1], [0,0,0, 2,0,0])]);
  for (const animations of [[], [unrelated]]) {
    const cached = entry({scene, animations}), mounted = mountSpecimen(cached);
    assert.equal(mounted.idle, null);
    close(cached.box.min.toArray(), [-4,4.5,5]);
    close(cached.box.max.toArray(), [-2,5.5,9]);
    assert.deepEqual(mounted.root.getObjectByName('Body').position.toArray(), [-3,5,7]);
  }
});

test('the renderer pauses offscreen, resumes without skipping and releases the last frame', t => {
  let reduced = false, id = 0, now = 0;
  t.mock.method(performance, 'now', () => now);
  const frames = new Map();
  for (const name of ['document','matchMedia','requestAnimationFrame','cancelAnimationFrame']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => { if (previous) Object.defineProperty(globalThis, name, previous); else delete globalThis[name]; });
  }
  globalThis.document = {hidden:false};
  globalThis.matchMedia = () => ({matches:reduced});
  globalThis.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  const tick = time => {
    now = time;
    const callbacks = [...frames.values()]; frames.clear();
    for (const run of callbacks) run(time);
  };
  const p = Object.create(DesktopIdleRenderer.prototype);
  const view = () => ({scene:new T.Scene(), camera:new T.PerspectiveCamera(38,1,.01,100), target:new T.Vector3(),
    floor:new T.Mesh(), grid:new T.Mesh(), contact:new T.Mesh(), key:{shadow:{}}});
  Object.assign(p, {playIdle:true, phone:{matches:false}, detail:view(), cache:new Map(),
    retiredEntries:new Set(), pending:new Map(),
    stats:{detailStatus:'rendering',cacheEntries:0,estimatedCacheBytes:0,cacheByteLimit:48*1024*1024},
    token:0, hoverToken:0, controls:{}, draw(){}});
  const cached = entry(specimen()), asset = {id:'animated-fixture'};
  p.attach(p.detail, asset, cached);
  p.syncPlayback(); assert.equal(frames.size, 0, 'the entrance holds t=0');
  p.stats.detailStatus = 'ready';
  p.syncPlayback(); p.syncPlayback();
  assert.equal(frames.size, 1);
  tick(100); tick(600);
  close(vertex(p.detail.model, 2), [1.5,1.375,0]);
  p.hover = view(); p.hover.host = {isConnected:true};
  p.attach(p.hover, asset, cached); p.animateHover();
  tick(850);
  close(vertex(p.detail.model, 2), [1.625,1.5,0]);
  close(vertex(p.hover.model, 2), [1.375,1.25,0]);
  p.stopHover(); assert.equal(frames.size, 1, 'closing hover preserves detail playback');
  for (const block of ['hidden','offscreen','context loss','reduced motion','phone']) {
    const set = value => {
      if (block === 'hidden') document.hidden = value;
      if (block === 'offscreen') p.visible = !value;
      if (block === 'context loss') p.lost = value;
      if (block === 'reduced motion') reduced = value;
      if (block === 'phone') p.phone.matches = value;
    };
    const pose = vertex(p.detail.model, 2);
    set(true); p.syncPlayback(); assert.equal(frames.size, 0, block);
    set(false); p.syncPlayback(); tick(10000 + id*100);
    close(vertex(p.detail.model, 2), pose);
  }
  p.suspend(); tick(20000);
  assert.equal(p.stats.detailStatus, 'suspended');
  assert.equal(p.stats.cacheEntries, 0);
  assert.equal(p.stats.estimatedCacheBytes, 0);
  assert.equal(p.detail.model, null);
  assert.equal(frames.size, 0);
  close(vertex(cached.root, 2), [1,1,0]);
});
