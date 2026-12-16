// One shared WebGL renderer for every character on screen.
// Browsers cap how many WebGL contexts a page may hold (~16), and a TV screen can show dozens of characters, so:
//  - live views (builder preview, TV lineup, champion) register here; one animation loop renders each into the shared
//    renderer and copies the frame onto that view's own 2D canvas;
//  - small heads (leaderboards, avatar discs) are rendered once into cached images.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AvatarParams, Mood } from '@hs/protocol';
import { buildChibi, type ChibiModel } from './model';

let renderer: THREE.WebGLRenderer | null = null;
let envMap: THREE.Texture | null = null;
let failed = false;

export function webglAvailable() {
  if (failed) return false;
  if (renderer) return true;
  try {
    const c = document.createElement('canvas');
    const ok = !!(c.getContext('webgl2') || c.getContext('webgl'));
    if (!ok) failed = true;
    return ok;
  } catch {
    failed = true;
    return false;
  }
}

function getRenderer() {
  if (renderer) return renderer;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  renderer.domElement.addEventListener('webglcontextlost', () => {
    failed = true;
  });
  return renderer;
}

/** A small studio: environment reflections, a warm key light, a cool rim light from behind, and a soft contact shadow. */
function makeScene() {
  const scene = new THREE.Scene();
  scene.environment = envMap;
  scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x2a1838, 0.9));
  const key = new THREE.DirectionalLight(0xfff1e0, 2.2);
  key.position.set(2.5, 4, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc9a8ff, 2.4);
  rim.position.set(-3, 2.5, -3.5);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5);
  fill.position.set(-3, 1, 3);
  scene.add(fill);
  // soft contact shadow
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const shadowTex = new THREE.CanvasTexture(c);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  shadow.scale.set(1, 0.6, 1);
  scene.add(shadow);
  return { scene, dispose: () => { shadowTex.dispose(); (shadow.material as THREE.Material).dispose(); shadow.geometry.dispose(); } };
}

function frame(camera: THREE.PerspectiveCamera, model: ChibiModel, crop: 'full' | 'head', aspect: number) {
  camera.aspect = aspect;
  if (crop === 'head') {
    camera.fov = 26;
    const d = (model.headR * 2.55) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    camera.position.set(0, model.headY + 0.05, d);
    camera.lookAt(0, model.headY - 0.02, 0);
  } else {
    camera.fov = 26;
    const top = model.headY + model.headR + 0.25;
    const h = top + 0.08;
    const d = (h * 1.08) / (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.min(1, aspect / 0.72);
    camera.position.set(0, h / 2 + 0.15, d);
    camera.lookAt(0, h / 2 - 0.02, 0);
  }
  camera.updateProjectionMatrix();
}

// ---------- live views ----------
export interface LiveView {
  set(a: AvatarParams, mood: Mood, name: string): void;
  /** Turn to face the back (true) or the front (false). */
  turn(back: boolean): void;
  /** Add yaw from a drag (radians). */
  spin(dy: number): void;
  resize(): void;
  destroy(): void;
}

const views = new Set<{ draw(t: number): void }>();
let raf = 0;
let last = 0;
function loop(now: number) {
  const t = now / 1000;
  // ~30 fps is plenty for idle animation and keeps a TV laptop cool with 8+ characters on screen
  if (now - last >= 32) {
    last = now;
    views.forEach((v) => v.draw(t));
  }
  raf = views.size ? requestAnimationFrame(loop) : 0;
}

export function createLiveView(canvas: HTMLCanvasElement, crop: 'full' | 'head', seed: number): LiveView {
  const r = getRenderer();
  const { scene, dispose } = makeScene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  const ctx = canvas.getContext('2d')!;
  let model: ChibiModel | null = null;
  let yaw = 0, target = 0, visible = true;
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
  io.observe(canvas);
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  const resize = () => {
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr()));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr()));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  };
  const view = {
    draw(t: number) {
      if (!model || !visible || !canvas.isConnected) return;
      resize();
      yaw += (target - yaw) * 0.12;
      model.root.rotation.y = yaw;
      model.update(t);
      frame(camera, model, crop, canvas.width / canvas.height);
      r.setSize(canvas.width, canvas.height, false);
      r.render(scene, camera);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(r.domElement, 0, 0);
    },
  };
  views.add(view);
  if (!raf) raf = requestAnimationFrame(loop);
  return {
    set(a, mood, name) {
      if (model) {
        scene.remove(model.root);
        model.dispose();
      }
      model = buildChibi(a, mood, seed, name);
      model.root.rotation.y = yaw;
      scene.add(model.root);
    },
    turn(back) {
      target = back ? Math.PI : 0;
    },
    spin(dy) {
      target += dy;
      yaw += dy;
    },
    resize,
    destroy() {
      views.delete(view);
      io.disconnect();
      if (model) model.dispose();
      dispose();
    },
  };
}

// ---------- cached stills (heads in lists, avatar discs) ----------
const stills = new Map<string, string>();
const MAX_STILLS = 160;
let stillScene: ReturnType<typeof makeScene> | null = null;
const stillCam = new THREE.PerspectiveCamera(26, 1, 0.1, 50);

export function renderStill(a: AvatarParams, mood: Mood, crop: 'full' | 'head', px: number): string {
  const key = `${crop}|${px}|${mood}|${JSON.stringify(a)}`;
  const hit = stills.get(key);
  if (hit) return hit;
  const r = getRenderer();
  stillScene ??= makeScene();
  const model = buildChibi(a, mood, 0);
  model.root.rotation.y = crop === 'head' ? -0.18 : -0.22;
  stillScene.scene.add(model.root);
  const w = px, h = crop === 'head' ? px : Math.round(px * 1.36);
  frame(stillCam, model, crop, w / h);
  r.setSize(w, h, false);
  r.render(stillScene.scene, stillCam);
  const url = r.domElement.toDataURL('image/png');
  stillScene.scene.remove(model.root);
  model.dispose();
  if (stills.size >= MAX_STILLS) stills.delete(stills.keys().next().value!);
  stills.set(key, url);
  return url;
}
