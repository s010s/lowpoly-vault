import {
  AnimationMixer, Box3, DirectionalLight, HemisphereLight, PerspectiveCamera,
  Scene, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export async function mountMuseumEdition(stage, url, expectedHash, expectedBytes) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GLB request failed: ${response.status}`);
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
  if (bytes.byteLength !== expectedBytes || sha !== expectedHash) throw new Error('Unexpected GLB bytes');
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  const camera = new PerspectiveCamera(35, 1, .001, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  try {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, new URL('.', url).href);
    const clip = gltf.animations.find(animation => animation.name === 'Idle');
    if (!clip) throw new Error('Missing Idle animation');
    const scene = new Scene();
    const mixer = new AnimationMixer(gltf.scene);
    mixer.clipAction(clip).play();
    mixer.setTime(0);
    scene.add(gltf.scene, new HemisphereLight(0xf4faff, 0x8a816c, 2.4));
    const key = new DirectionalLight(0xffeddb, 2.6);
    key.position.set(-3, 5, 4);
    scene.add(key);
    const bounds = new Box3().setFromObject(gltf.scene, true);
    const center = bounds.getCenter(new Vector3());
    const radius = bounds.getSize(new Vector3()).length() * .5;
    if (!(radius > 0) || !Number.isFinite(radius)) throw new Error('Invalid model bounds');
    camera.position.copy(center).addScaledVector(new Vector3(-.42, .28, 1).normalize(), radius * 3.8);
    camera.near = radius * .01;
    camera.far = radius * 16;
    controls.target.copy(center);
    controls.minDistance = radius * 1.65;
    controls.maxDistance = radius * 9;
    controls.update();
    let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const render = () => renderer.render(scene, camera);
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = stage;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      renderer.setSize(width, height, false);
      render();
    };
    stage.append(renderer.domElement);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    let previous;
    const tick = time => {
      mixer.update(Math.min(.05, (time - (previous ?? time)) / 1000));
      render();
      previous = time;
    };
    controls.addEventListener('change', render);
    const updateLoop = () => {
      previous = undefined;
      renderer.setAnimationLoop(playing && !document.hidden ? tick : null);
    };
    document.addEventListener('visibilitychange', updateLoop);
    updateLoop();
    stage.dataset.loadedSha256 = sha;
    stage.dataset.clipDuration = String(clip.duration);
    const dispose = event => {
      if (event.persisted) return;
      window.removeEventListener('pagehide', dispose);
      document.removeEventListener('visibilitychange', updateLoop);
      observer.disconnect();
      controls.dispose();
      renderer.setAnimationLoop(null);
      renderer.dispose();
    };
    window.addEventListener('pagehide', dispose);
    return {
      get playing() { return playing; },
      set playing(value) { playing = value; updateLoop(); },
    };
  } catch (error) {
    controls.dispose();
    renderer.dispose();
    throw error;
  }
}
