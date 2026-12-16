// Real 3D chibi characters, built procedurally from AvatarParams with three.js.
// Every character is a scene graph of lit meshes (spheres, capsules, lathes, tubes) with physically based "vinyl toy"
// materials (clearcoat), so shading, highlights and depth come from real lights, and the model can be turned around.
// Units: the character stands on y = 0 and is ~2.3 units tall; the head is centred near y = 1.6.
import * as THREE from 'three';
import type { AvatarParams, Mood } from '@hs/protocol';

// ---------- small helpers ----------
const col = (hex: string) => new THREE.Color(hex);
function shadeHex(hex: string, amt: number) {
  const c = col(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return c;
}
const mats = new Map<string, THREE.Material>();
/** Shared materials (keyed) so a room of characters reuses GPU programs. */
function vinyl(hex: string | THREE.Color, o: { rough?: number; coat?: number; emissive?: number; key?: string } = {}) {
  const c = typeof hex === 'string' ? col(hex) : hex;
  const key = `v${c.getHexString()}-${o.rough ?? 0.45}-${o.coat ?? 0.6}-${o.emissive ?? 0}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({
      color: c,
      roughness: o.rough ?? 0.45,
      clearcoat: o.coat ?? 0.6,
      clearcoatRoughness: 0.35,
      sheen: 0.2,
      emissive: o.emissive ? c : new THREE.Color(0),
      emissiveIntensity: o.emissive ?? 0,
    });
    mats.set(key, m);
  }
  return m;
}
const INK = '#1a1320';
const WHITE = '#f8f6f2';
const FONT = "'Bricolage Grotesque Variable', 'Bricolage Grotesque', 'Arial Narrow', system-ui, sans-serif";

const geoCache = new Map<string, THREE.BufferGeometry>();
function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key) as T | undefined;
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}
const sphere = (seg = 32) => geo(`s${seg}`, () => new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)));
const capsule = (r: number, len: number) => geo(`c${r}-${len}`, () => new THREE.CapsuleGeometry(r, len, 8, 16));

function mesh(g: THREE.BufferGeometry, m: THREE.Material, pos?: [number, number, number], scale?: [number, number, number] | number) {
  const x = new THREE.Mesh(g, m);
  if (pos) x.position.set(...pos);
  if (scale !== undefined) typeof scale === 'number' ? x.scale.setScalar(scale) : x.scale.set(...scale);
  return x;
}

/** A tube along a list of points (smiles, brows, frames). */
function tube(points: [number, number, number][], r: number, m: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, Math.max(8, points.length * 6), r, 8, false);
  const t = new THREE.Mesh(g, m);
  t.userData.ownGeometry = true;
  // round caps
  for (const p of [points[0], points[points.length - 1]]) t.add(mesh(sphere(10), m, p, r));
  return t;
}

/** Canvas texture for jersey numbers, names and reaction symbols. */
function textTexture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 256, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- faces for moods ----------
type Face = { eyes: AvatarParams['eyes'] | 'x' | 'star' | 'cry'; brows: AvatarParams['brows'] | 'worried'; mouth: AvatarParams['mouth'] | 'o' | 'frown' | 'wobbly' | 'smile' | 'smirk'; fx?: 'sweat' | 'question' | 'bang' | 'zzz' | 'sparkle' | 'tears' | 'vein' | 'stars' };
const MOOD_FACE: Partial<Record<Mood, Face>> = {
  excited: { eyes: 'star', brows: 'raised', mouth: 'open', fx: 'sparkle' },
  shocked: { eyes: 'wide', brows: 'raised', mouth: 'o', fx: 'bang' },
  angry: { eyes: 'dots', brows: 'angry', mouth: 'frown', fx: 'vein' },
  panicked: { eyes: 'wide', brows: 'worried', mouth: 'wobbly', fx: 'sweat' },
  crying: { eyes: 'cry', brows: 'worried', mouth: 'frown', fx: 'tears' },
  smug: { eyes: 'sleepy', brows: 'flat', mouth: 'smirk' },
  confused: { eyes: 'dots', brows: 'worried', mouth: 'flat', fx: 'question' },
  sleepy: { eyes: 'sleepy', brows: 'flat', mouth: 'o', fx: 'zzz' },
  exhausted: { eyes: 'sleepy', brows: 'worried', mouth: 'open', fx: 'sweat' },
  ko: { eyes: 'x', brows: 'worried', mouth: 'o', fx: 'stars' },
  overconfident: { eyes: 'happy', brows: 'raised', mouth: 'grin', fx: 'sparkle' },
  competitive: { eyes: 'dots', brows: 'angry', mouth: 'grin' },
  clueless: { eyes: 'dots', brows: 'raised', mouth: 'open', fx: 'question' },
};

export interface ChibiModel {
  root: THREE.Group;
  /** Advance idle animation; t in seconds. */
  update(t: number): void;
  /** Height of the head centre, for framing head crops. */
  headY: number;
  headR: number;
  dispose(): void;
}

/** Build a character. `seed` offsets the idle loop so a room of characters never moves in sync. */
export function buildChibi(a: AvatarParams, mood: Mood = 'neutral', seed = 0, name = ''): ChibiModel {
  const root = new THREE.Group();
  const owned: { dispose(): void }[] = [];
  const face: Face = MOOD_FACE[mood] ?? { eyes: a.eyes, brows: a.brows, mouth: a.mouth };
  const j = a.jersey;

  // ---------- materials ----------
  const skin = vinyl(a.skin, { rough: 0.5, coat: 0.35 });
  const skinDark = vinyl(shadeHex(a.skin, -0.12), { rough: 0.55, coat: 0.2 });
  const hairM = vinyl(a.hair, { rough: 0.38, coat: 0.8 });
  const jerseyM = vinyl(j.primary, { rough: 0.55, coat: 0.25 });
  const trimM = vinyl(j.secondary, { rough: 0.5, coat: 0.3 });
  const ink = vinyl(INK, { rough: 0.25, coat: 1 });
  const white = vinyl(WHITE, { rough: 0.25, coat: 1 });
  const mouthM = vinyl('#5a1d2a', { rough: 0.5, coat: 0.4 });
  const tongueM = vinyl('#e86b7a', { rough: 0.5, coat: 0.4 });
  const shoeM = vinyl(WHITE, { rough: 0.35, coat: 0.8 });
  const soleM = vinyl(j.primary, { rough: 0.4, coat: 0.5 });

  // ---------- proportions ----------
  const e = Math.max(0, Math.min(1.5, a.exaggerate ?? 0.5));
  const R = 0.6 * (0.9 + 0.3 * e); // head radius
  const shape = { round: [1, 1, 1], oval: [0.93, 1.07, 0.96], square: [1.02, 0.98, 0.94], long: [0.86, 1.13, 0.92] }[a.faceShape as 'round'] ?? [1, 1, 1];
  const [sx, sy, sz] = shape.map((v) => v * R);
  const headY = 1.12 + sy * 0.92;

  // ---------- body ----------
  const body = new THREE.Group();
  root.add(body);
  const legs = new THREE.Group();
  body.add(legs);
  for (const s of [-1, 1]) {
    legs.add(mesh(capsule(0.085, 0.22), skin, [s * 0.13, 0.27, 0]));
    // sock band
    legs.add(mesh(geo('sock', () => new THREE.CylinderGeometry(0.09, 0.09, 0.07, 18)), trimM, [s * 0.13, 0.2, 0]));
    // shoe: a rounded, slightly squashed bean with a sole
    const shoe = new THREE.Group();
    shoe.position.set(s * 0.14, 0.07, 0.05);
    shoe.add(mesh(sphere(), shoeM, [0, 0.02, 0.03], [0.12, 0.085, 0.19]));
    shoe.add(mesh(geo('sole', () => new THREE.CylinderGeometry(1, 1, 1, 24)), soleM, [0, -0.04, 0.03], [0.125, 0.03, 0.2]));
    shoe.add(mesh(sphere(12), trimM, [s * 0.09, 0.03, 0.06], [0.02, 0.035, 0.09]));
    legs.add(shoe);
  }
  // shorts
  const shorts = mesh(geo('shorts', () => new THREE.CylinderGeometry(0.27, 0.3, 0.2, 28)), jerseyM, [0, 0.45, 0]);
  body.add(shorts);
  body.add(mesh(geo('shortsTrim', () => new THREE.TorusGeometry(0.295, 0.012, 8, 32)), trimM, [0, 0.355, 0], 1).rotateX(Math.PI / 2));

  // torso: a lathe profile = a jersey that flares to the shoulders
  const torso = new THREE.Group();
  torso.position.y = 0.5;
  body.add(torso);
  const shoulderW = j.league === 'NFL' ? 0.36 : 0.32;
  const profile = [
    [0.0, 0.0], [0.28, 0.0], [0.3, 0.08], [0.31, 0.25], [shoulderW, 0.46], [shoulderW - 0.04, 0.56], [0.17, 0.63], [0.12, 0.66], [0.0, 0.66],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const torsoGeo = new THREE.LatheGeometry(profile, 40);
  owned.push(torsoGeo);
  const torsoMesh = new THREE.Mesh(torsoGeo, jerseyM);
  torsoMesh.scale.set(1, 1, 0.78);
  torso.add(torsoMesh);
  // collar
  const collar = mesh(geo('collar', () => new THREE.TorusGeometry(0.13, 0.025, 10, 32)), trimM, [0, 0.63, 0]);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1, 0.85, 1);
  torso.add(collar);
  // hem trim
  const hem = mesh(geo('hem', () => new THREE.TorusGeometry(0.285, 0.014, 8, 40)), trimM, [0, 0.03, 0]);
  hem.rotation.x = Math.PI / 2;
  hem.scale.set(1, 0.78, 1);
  torso.add(hem);
  // NFL shoulder pads
  if (j.league === 'NFL') for (const s of [-1, 1]) torso.add(mesh(sphere(), jerseyM, [s * 0.25, 0.54, 0], [0.17, 0.1, 0.17]));

  // number + wordmark, printed on a curved band wrapped around the chest (front) and name + number (back)
  const num = j.number > 0 ? String(j.number) : '';
  const decal = (back: boolean) => {
    const tex = textTexture((ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = j.secondary;
      ctx.strokeStyle = shadeHex(j.primary, -0.25).getStyle();
      ctx.lineJoin = 'round';
      const top = back ? name.toUpperCase().slice(0, 10) : (j.abbr || '').toUpperCase().slice(0, 4);
      if (top) {
        ctx.font = `800 ${back ? 34 : 40}px ${FONT}`;
        ctx.fillText(top, w / 2, h * 0.2);
      }
      if (num) {
        ctx.font = `900 ${num.length > 1 ? 150 : 170}px ${FONT}`;
        ctx.lineWidth = 14;
        ctx.strokeText(num, w / 2, h * 0.62);
        ctx.fillText(num, w / 2, h * 0.62);
      }
    });
    owned.push(tex);
    const g = new THREE.CylinderGeometry(0.318, 0.31, 0.42, 32, 1, true, back ? Math.PI - 0.6 : -0.6, 1.2);
    owned.push(g);
    const m = new THREE.MeshPhysicalMaterial({ map: tex, transparent: true, roughness: 0.5, clearcoat: 0.3, side: THREE.FrontSide, depthWrite: false });
    owned.push(m);
    const band = new THREE.Mesh(g, m);
    band.scale.set(1, 1, 0.8);
    band.position.y = 0.27;
    torso.add(band);
  };
  decal(false);
  decal(true);

  // arms (NBA = tank top, bare shoulders; others = short sleeves with a trim cuff)
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * (shoulderW - 0.02), 0.98, 0);
    arm.rotation.z = s * 0.42;
    const upper = mesh(capsule(0.075, 0.28), skin, [0, -0.2, 0]);
    arm.add(upper);
    if (j.league !== 'NBA') {
      arm.add(mesh(geo('sleeve', () => new THREE.CylinderGeometry(0.105, 0.1, 0.17, 20)), jerseyM, [0, -0.07, 0]));
      arm.add(mesh(geo('cuff', () => new THREE.TorusGeometry(0.1, 0.014, 8, 24)), trimM, [0, -0.155, 0]).rotateX(Math.PI / 2));
    } else {
      arm.add(mesh(geo('tankTrim', () => new THREE.TorusGeometry(0.085, 0.012, 8, 24)), trimM, [0, -0.02, 0]).rotateX(Math.PI / 2));
    }
    arm.add(mesh(sphere(20), skin, [0, -0.42, 0.01], 0.09)); // hand
    body.add(arm);
    arms.push(arm);
  }

  // ---------- head ----------
  const head = new THREE.Group();
  head.position.y = headY;
  root.add(head);
  const headGeo = (() => {
    if (a.faceShape !== 'square') return sphere(48);
    return geo('squareHead', () => {
      // a superellipsoid: rounded-cube head
      const g = new THREE.SphereGeometry(1, 48, 36);
      const p = g.attributes.position as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const f = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), 0.72);
        v.set(f(v.x), f(v.y), f(v.z)).multiplyScalar(0.92);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      return g;
    });
  })();
  head.add(mesh(headGeo, skin, [0, 0, 0], [sx, sy, sz]));
  // ears
  for (const s of [-1, 1]) head.add(mesh(sphere(20), skin, [s * sx * 0.97, -0.03, 0], [0.09, 0.13, 0.08]));
  // neck
  root.add(mesh(geo('neck', () => new THREE.CylinderGeometry(0.1, 0.11, 0.16, 18)), skin, [0, 1.15, 0]));

  /** Point on the head surface at yaw u (right +), pitch v (up +), plus the outward normal. */
  const surf = (u: number, v: number, lift = 0) => {
    const p = new THREE.Vector3(sx * Math.sin(u) * Math.cos(v), sy * Math.sin(v), sz * Math.cos(u) * Math.cos(v));
    const n = new THREE.Vector3(p.x / (sx * sx), p.y / (sy * sy), p.z / (sz * sz)).normalize();
    return { p: p.addScaledVector(n, lift), n };
  };
  /** Place a feature group on the face, facing outward. */
  const onFace = (obj: THREE.Object3D, u: number, v: number, lift = 0.005) => {
    const { p, n } = surf(u, v, lift);
    obj.position.copy(p);
    obj.lookAt(p.clone().add(n));
    head.add(obj);
    return obj;
  };

  // ---------- face ----------
  const eyeU = 0.36, eyeV = -0.06;
  const eyeSize = 0.13 * (0.85 + 0.3 * (a.eyeSize ?? 0.5)) * (R / 0.6);
  const blinkers: THREE.Object3D[] = [];
  const lookers: THREE.Object3D[] = [];
  const makeEye = (s: number) => {
    const g = new THREE.Group();
    const style = face.eyes;
    if (style === 'happy') {
      g.add(tube([[-eyeSize * 0.8, -eyeSize * 0.15, 0], [0, eyeSize * 0.5, 0.01], [eyeSize * 0.8, -eyeSize * 0.15, 0]], 0.018, ink));
      return g;
    }
    if (style === 'x') {
      g.add(tube([[-eyeSize * 0.6, eyeSize * 0.6, 0], [eyeSize * 0.6, -eyeSize * 0.6, 0]], 0.018, ink));
      g.add(tube([[-eyeSize * 0.6, -eyeSize * 0.6, 0], [eyeSize * 0.6, eyeSize * 0.6, 0]], 0.018, ink));
      return g;
    }
    if (style === 'dots') {
      const d = mesh(sphere(20), ink, [0, 0, 0], [eyeSize * 0.45, eyeSize * 0.62, eyeSize * 0.3]);
      g.add(d);
      g.add(mesh(sphere(10), vinyl('#ffffff', { emissive: 0.6 }), [-eyeSize * 0.14, eyeSize * 0.22, eyeSize * 0.24], eyeSize * 0.14));
      blinkers.push(g);
      return g;
    }
    // big glossy eye: sclera, iris, pupil, two highlights
    const big = style === 'wide' ? 1.15 : 1;
    const sclera = mesh(sphere(28), white, [0, 0, 0], [eyeSize * big, eyeSize * 1.18 * big, eyeSize * 0.45]);
    g.add(sclera);
    const look = new THREE.Group();
    const irisR = style === 'wide' ? eyeSize * 0.4 : eyeSize * 0.72;
    const irisCol = style === 'star' ? '#f2b632' : a.eyeColor ?? '#4a3426';
    if (style === 'star') {
      const shp = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? irisR * 0.45 : irisR * 1.05;
        const ang = Math.PI / 2 + (i * Math.PI) / 5;
        i ? shp.lineTo(Math.cos(ang) * r, Math.sin(ang) * r) : shp.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      const sg = new THREE.ShapeGeometry(shp);
      owned.push(sg);
      look.add(mesh(sg, vinyl(irisCol, { emissive: 0.25 }), [0, 0, eyeSize * 0.46]));
    } else {
      look.add(mesh(geo('iris', () => new THREE.CircleGeometry(1, 32)), vinyl(irisCol, { rough: 0.2, coat: 1 }), [0, -eyeSize * 0.05, eyeSize * 0.455], irisR));
      look.add(mesh(geo('iris', () => new THREE.CircleGeometry(1, 32)), ink, [0, -eyeSize * 0.05, eyeSize * 0.46], irisR * 0.5));
      look.add(mesh(sphere(10), vinyl('#ffffff', { emissive: 0.8 }), [-irisR * 0.35, irisR * 0.3, eyeSize * 0.47], irisR * 0.28));
      look.add(mesh(sphere(8), vinyl('#ffffff', { emissive: 0.8 }), [irisR * 0.32, -irisR * 0.35, eyeSize * 0.47], irisR * 0.12));
    }
    g.add(look);
    lookers.push(look);
    // upper lash line
    g.add(tube([[-eyeSize * 1.02, eyeSize * 0.35, eyeSize * 0.2], [0, eyeSize * 1.2, eyeSize * 0.3], [eyeSize * 1.02, eyeSize * 0.35, eyeSize * 0.2]], 0.014, ink));
    if (style === 'sleepy') {
      // heavy lid over the top half
      const lid = mesh(sphere(24), skinDark, [0, eyeSize * 0.35, eyeSize * 0.05], [eyeSize * 1.08, eyeSize * 0.75, eyeSize * 0.5]);
      g.add(lid);
    }
    if (style === 'cry') g.add(mesh(sphere(16), vinyl('#9ad8ff', { rough: 0.05, coat: 1 }), [0, -eyeSize * 0.55, eyeSize * 0.32], [eyeSize * 0.9, eyeSize * 0.35, eyeSize * 0.15]));
    blinkers.push(g);
    return g;
  };
  for (const s of [-1, 1]) onFace(makeEye(s), s * eyeU, eyeV, 0.01);

  // brows
  const browCol = a.hairStyle === 'bald' ? shadeHex(a.skin, -0.3) : col(a.hair);
  const browM = vinyl(browCol, { rough: 0.5, coat: 0.3 });
  for (const s of [-1, 1]) {
    const w = eyeSize * 0.9;
    const pts: [number, number, number][] =
      face.brows === 'raised' ? [[-w, -0.01, 0], [0, 0.03, 0], [w, -0.01, 0]]
      : face.brows === 'angry' ? [[-w * s, 0.03, 0], [w * s, -0.03, 0]]
      : face.brows === 'worried' ? [[-w * s, -0.03, 0], [w * s, 0.03, 0]]
      : [[-w, 0, 0], [0, 0.008, 0], [w, 0, 0]];
    onFace(tube(pts, 0.02, browM), s * eyeU, eyeV + 0.26, 0.01);
  }
  // cheeks
  if (a.blush !== false) for (const s of [-1, 1]) onFace(mesh(geo('blush', () => new THREE.CircleGeometry(1, 24)), new THREE.MeshBasicMaterial({ color: '#ff6f91', transparent: true, opacity: 0.35, depthWrite: false }), [0, 0, 0], [0.075, 0.045, 1]), s * 0.52, -0.22, 0.004);
  // nose
  const noseM = vinyl(shadeHex(a.skin, -0.06), { rough: 0.5, coat: 0.3 });
  const nose = a.nose === 'long' ? mesh(sphere(18), noseM, [0, 0, 0.02], [0.045, 0.05, 0.08]) : a.nose === 'wide' ? mesh(sphere(18), noseM, [0, 0, 0], [0.07, 0.04, 0.04]) : mesh(sphere(18), noseM, [0, 0, 0], [0.04, 0.032, 0.035]);
  onFace(nose, 0, -0.2, 0);
  // mouth
  const mouth = new THREE.Group();
  const mw = 0.11 * (R / 0.6);
  switch (face.mouth) {
    case 'smile':
      mouth.add(tube([[-mw, 0.015, 0], [0, -0.035, 0.005], [mw, 0.015, 0]], 0.014, ink));
      break;
    case 'smirk':
      mouth.add(tube([[-mw * 0.6, -0.01, 0], [mw * 0.2, -0.02, 0.004], [mw, 0.025, 0]], 0.014, ink));
      break;
    case 'flat':
      mouth.add(tube([[-mw * 0.6, 0, 0], [mw * 0.6, 0, 0]], 0.014, ink));
      break;
    case 'frown':
      mouth.add(tube([[-mw * 0.8, -0.02, 0], [0, 0.02, 0.005], [mw * 0.8, -0.02, 0]], 0.014, ink));
      break;
    case 'wobbly':
      mouth.add(tube([[-mw, 0, 0], [-mw * 0.5, 0.015, 0], [0, 0, 0], [mw * 0.5, 0.015, 0], [mw, 0, 0]], 0.012, ink));
      break;
    case 'o':
      mouth.add(mesh(sphere(18), mouthM, [0, 0, 0], [0.035, 0.045, 0.02]));
      break;
    case 'open': {
      mouth.add(mesh(sphere(24), mouthM, [0, -0.01, 0], [mw * 0.8, 0.07, 0.03]));
      mouth.add(mesh(sphere(16), tongueM, [0, -0.045, 0.012], [mw * 0.45, 0.025, 0.02]));
      break;
    }
    default: {
      // grin: a dark half-moon with a row of teeth
      const half = geo('grin', () => new THREE.CircleGeometry(1, 24, Math.PI, Math.PI));
      mouth.add(mesh(half, mouthM, [0, 0.015, 0], [mw, 0.075, 1]));
      mouth.add(mesh(geo('teeth', () => new THREE.PlaneGeometry(1, 1)), white, [0, 0.003, 0.002], [mw * 1.7, 0.022, 1]));
    }
  }
  onFace(mouth, 0, -0.36, 0.006);

  // facial hair
  if (a.facialHair === 'stache') {
    for (const s of [-1, 1]) onFace(mesh(sphere(16), hairM, [0, 0, 0], [0.065, 0.028, 0.03]).rotateZ(s * 0.25), s * 0.08, -0.29, 0.01);
  } else if (a.facialHair === 'beard') {
    // a chin beard: a shell over the jaw from just under the mouth down, plus a moustache
    const beard = new THREE.Mesh(geo('beard', () => new THREE.SphereGeometry(1, 40, 20, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.66, Math.PI * 0.3)), hairM);
    beard.scale.set(sx * 1.05, sy * 1.05, sz * 1.06);
    head.add(beard);
    for (const s of [-1, 1]) onFace(mesh(sphere(16), hairM, [0, 0, 0], [0.06, 0.024, 0.028]).rotateZ(s * 0.22), s * 0.075, -0.29, 0.012);
  } else if (a.facialHair === 'goatee') {
    onFace(mesh(geo('goatee', () => new THREE.ConeGeometry(1, 1, 16)), hairM, [0, 0, 0], [0.05, 0.1, 0.04]).rotateX(Math.PI), 0, -0.62, 0.01);
  }

  // glasses
  if (a.glasses !== 'none') {
    const frameM = a.glasses === 'shades' ? ink : vinyl('#222028', { rough: 0.2, coat: 1 });
    const gl = new THREE.Group();
    for (const s of [-1, 1]) {
      const { p } = surf(s * eyeU, eyeV, 0.06);
      const ring = a.glasses === 'square'
        ? mesh(geo('sqframe', () => new THREE.TorusGeometry(1, 0.1, 6, 4)), frameM, [0, 0, 0], [eyeSize * 1.25, eyeSize * 1.1, eyeSize * 1.1]).rotateZ(Math.PI / 4)
        : mesh(geo('frame', () => new THREE.TorusGeometry(1, 0.09, 10, 32)), frameM, [0, 0, 0], eyeSize * 1.25);
      const holder = new THREE.Group();
      holder.position.copy(p);
      holder.lookAt(p.clone().multiplyScalar(2));
      holder.add(ring);
      if (a.glasses === 'shades') holder.add(mesh(geo('lens', () => new THREE.CircleGeometry(1, 32)), vinyl('#121018', { rough: 0.05, coat: 1 }), [0, 0, -0.002], eyeSize * 1.2));
      else holder.add(mesh(geo('lens', () => new THREE.CircleGeometry(1, 32)), new THREE.MeshPhysicalMaterial({ color: '#cfe8ff', transmission: 0, transparent: true, opacity: 0.18, roughness: 0, clearcoat: 1 }), [0, 0, -0.002], eyeSize * 1.2));
      gl.add(holder);
    }
    const l = surf(-eyeU + 0.16, eyeV, 0.07).p, r = surf(eyeU - 0.16, eyeV, 0.07).p, m = surf(0, eyeV + 0.02, 0.09).p;
    gl.add(tube([[l.x, l.y, l.z], [m.x, m.y, m.z], [r.x, r.y, r.z]], 0.012, frameM));
    head.add(gl);
  }

  // ---------- hair ----------
  const hair = new THREE.Group();
  head.add(hair);
  const capGeo = (from = 0, to = 0.52) => geo(`cap${from}-${to}`, () => new THREE.SphereGeometry(1, 48, 28, 0, Math.PI * 2, from * Math.PI, to * Math.PI));
  const cap = (k = 1.06, to = 0.52) => {
    const c = new THREE.Mesh(capGeo(0, to), hairM);
    c.scale.set(sx * k, sy * k, sz * k);
    c.rotation.x = -0.18; // hairline sits back a little at the front
    return c;
  };
  switch (a.hairStyle) {
    case 'bald':
      break;
    case 'buzz':
      hair.add(cap(1.015, 0.48));
      break;
    case 'curly': {
      hair.add(cap(1.02, 0.45));
      for (let i = 0; i < 26; i++) {
        const u = (i / 26) * Math.PI * 2;
        const ring = i % 2 ? 0.38 : 0.22;
        const p = new THREE.Vector3(Math.sin(u) * Math.sin(ring * Math.PI) * sx, Math.cos(ring * Math.PI) * sy, Math.cos(u) * Math.sin(ring * Math.PI) * sz).multiplyScalar(1.02);
        if (p.z > sz * 0.3 && p.y < sy * 0.5) continue; // keep the face and cheeks clear
        hair.add(mesh(sphere(16), hairM, [p.x, p.y, p.z], 0.13 * R / 0.6));
      }
      hair.add(mesh(sphere(16), hairM, [0, sy * 1.02, 0], 0.14 * R / 0.6));
      break;
    }
    case 'long': {
      hair.add(cap(1.06, 0.55));
      const back = mesh(capsule(0.5, 0.3), hairM, [0, -sy * 0.35, -sz * 0.28], [sx * 1.85, 1.15, sz * 1.1]);
      hair.add(back);
      for (const s of [-1, 1]) hair.add(mesh(capsule(0.12, 0.45), hairM, [s * sx * 0.92, -sy * 0.45, sz * 0.05], [1, 1, 0.9]));
      break;
    }
    case 'bun':
      hair.add(cap(1.05, 0.52));
      hair.add(mesh(sphere(28), hairM, [0, sy * 1.12, -sz * 0.15], 0.22 * R / 0.6));
      break;
    case 'spiky': {
      hair.add(cap(1.04, 0.5));
      const cone = geo('spike', () => new THREE.ConeGeometry(1, 1, 12));
      for (let i = 0; i < 9; i++) {
        const u = -1.2 + (i / 8) * 2.4;
        const sp = mesh(cone, hairM, [Math.sin(u) * sx * 0.75, sy * 0.88, Math.cos(u) * sz * 0.3 - 0.05], [0.12, 0.32, 0.12]);
        sp.rotation.z = -u * 0.55;
        sp.rotation.x = -0.35;
        hair.add(sp);
      }
      break;
    }
    case 'afro':
      // a big round cloud that sits behind and above the face, never in front of it
      // fluffy: a cluster of puffs around the top and back of the head, face left clear
      hair.add(cap(1.06, 0.46));
      for (let i = 0; i < 22; i++) {
        const u = (i / 22) * Math.PI * 2;
        const lat = i % 2 ? 0.18 : 0.34;
        const p = new THREE.Vector3(Math.sin(u) * Math.sin(lat * Math.PI), Math.cos(lat * Math.PI), Math.cos(u) * Math.sin(lat * Math.PI));
        if (p.z > 0.45 && lat > 0.3) continue;
        hair.add(mesh(sphere(20), hairM, [p.x * sx * 1.18, p.y * sy * 1.12 + sy * 0.05, p.z * sz * 1.1 - sz * 0.12], 0.26 * R / 0.6));
      }
      hair.add(mesh(sphere(24), hairM, [0, sy * 1.12, -sz * 0.1], 0.3 * R / 0.6));
      break;
    default: // short: a cap plus a swoopy fringe (hidden under a hat)
      hair.add(cap(1.06, 0.52));
      if (a.accessory === 'none') hair.add(mesh(sphere(24), hairM, [-sx * 0.25, sy * 0.68, sz * 0.62], [sx * 0.55, sy * 0.22, sz * 0.32]).rotateZ(0.35));
  }

  // ---------- accessory ----------
  const capCol = j.primary, capTrim = j.secondary;
  if (a.accessory === 'cap' || a.headwear === 'cap') {
    const c = new THREE.Group();
    const dome = new THREE.Mesh(capGeo(0, 0.5), vinyl(capCol, { rough: 0.6, coat: 0.2 }));
    dome.scale.set(sx * 1.1, sy * 1.05, sz * 1.1);
    c.add(dome);
    // the brim sticks out over the forehead
    const brim = mesh(geo('brim', () => new THREE.CylinderGeometry(1, 1, 0.035, 32, 1, false, -Math.PI / 2, Math.PI)), vinyl(shadeHex(capCol, -0.08), { rough: 0.6, coat: 0.2 }), [0, sy * 0.24, sz * 0.62], [sx * 0.82, 1, sz * 0.72]);
    brim.rotation.x = 0.42;
    c.add(brim);
    c.add(mesh(sphere(12), vinyl(capTrim), [0, sy * 1.05, 0], 0.045));
    c.position.y = sy * 0.15;
    head.add(c);
  } else if (a.accessory === 'headband' || a.headwear === 'headband') {
    const band = mesh(geo('band', () => new THREE.TorusGeometry(1, 0.06, 12, 48)), vinyl(capTrim, { rough: 0.7, coat: 0 }), [0, sy * 0.38, 0], [sx * 1.04, sz * 1.04, 1]);
    band.rotation.x = Math.PI / 2 - 0.15;
    head.add(band);
  } else if (a.accessory === 'crown' || a.headwear === 'crown') {
    const gold = vinyl('#f2b632', { rough: 0.15, coat: 1 });
    const crown = new THREE.Group();
    crown.add(mesh(geo('crownBase', () => new THREE.CylinderGeometry(0.3, 0.33, 0.14, 32, 1, true)), gold));
    const cone = geo('crownTip', () => new THREE.ConeGeometry(0.06, 0.16, 12));
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      crown.add(mesh(cone, gold, [Math.sin(ang) * 0.31, 0.14, Math.cos(ang) * 0.31]));
      crown.add(mesh(sphere(10), vinyl(['#e3343f', '#3b8bff', '#36c97a'][i % 3], { rough: 0.05, coat: 1 }), [Math.sin(ang) * 0.32, 0.01, Math.cos(ang) * 0.32], 0.035));
    }
    crown.position.y = sy * 1.0;
    crown.rotation.x = -0.12;
    head.add(crown);
  }

  // ---------- reaction effects (billboard sprites) ----------
  const fxSprites: THREE.Sprite[] = [];
  const sprite = (glyph: string, color: string, x: number, y: number, s = 0.3) => {
    const tex = textTexture((ctx, w, h) => {
      ctx.font = `900 ${h * 0.8}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 14;
      ctx.strokeStyle = INK;
      ctx.strokeText(glyph, w / 2, h / 2);
      ctx.fillStyle = color;
      ctx.fillText(glyph, w / 2, h / 2);
    }, 128, 128);
    owned.push(tex);
    const m = new THREE.SpriteMaterial({ map: tex, depthWrite: false });
    owned.push(m);
    const sp = new THREE.Sprite(m);
    sp.position.set(x, y, 0.2);
    sp.scale.setScalar(s);
    head.add(sp);
    fxSprites.push(sp);
  };
  switch (face.fx) {
    case 'question': sprite('?', '#ffd23a', sx * 1.05, sy * 0.95); break;
    case 'bang': sprite('!', '#ff4f5a', sx * 1.05, sy * 0.95); break;
    case 'zzz': sprite('z', '#c9b6ff', sx * 0.95, sy * 0.9, 0.22); sprite('Z', '#c9b6ff', sx * 1.2, sy * 1.15, 0.3); break;
    case 'sparkle': sprite('✦', '#f2b632', -sx * 1.1, sy * 0.7, 0.24); sprite('✦', '#f2b632', sx * 1.15, sy * 0.85, 0.3); break;
    case 'vein': sprite('#', '#e3343f', sx * 0.7, sy * 0.85, 0.22); break;
    case 'stars': for (let i = 0; i < 3; i++) sprite('★', '#f2b632', Math.cos(i * 2.1) * sx * 0.8, sy * 1.15, 0.2); break;
    case 'sweat': {
      const drop = mesh(sphere(16), vinyl('#9ad8ff', { rough: 0.05, coat: 1 }), [sx * 0.85, sy * 0.55, sz * 0.4], [0.05, 0.08, 0.05]);
      head.add(drop);
      break;
    }
    case 'tears':
      for (const s of [-1, 1]) {
        const { p } = surf(s * eyeU, eyeV - 0.3, 0.02);
        head.add(mesh(capsule(0.025, 0.2), vinyl('#9ad8ff', { rough: 0.05, coat: 1 }), [p.x, p.y - 0.05, p.z]));
      }
      break;
  }

  // ---------- idle animation ----------
  const phase = (seed % 1000) / 1000 * Math.PI * 2;
  const energetic = mood === 'excited' || mood === 'overconfident';
  const jittery = mood === 'panicked' || mood === 'shocked';
  const update = (t: number) => {
    const tt = t + phase;
    // breathing
    torso.scale.set(1 + Math.sin(tt * 2) * 0.012, 1 - Math.sin(tt * 2) * 0.008, 1);
    // head sway + bob
    head.rotation.z = Math.sin(tt * 0.9) * 0.05;
    head.rotation.y = Math.sin(tt * 0.45) * 0.18;
    head.position.y = headY + Math.sin(tt * 2) * 0.008;
    // arms
    arms.forEach((arm, i) => (arm.rotation.z = (i ? 1 : -1) * (0.42 + Math.sin(tt * 1.3 + i) * 0.05)));
    // blink every ~4s
    const b = (tt % 4.3) / 4.3;
    const lid = b > 0.955 ? Math.max(0.08, Math.abs(Math.cos(((b - 0.955) / 0.045) * Math.PI))) : 1;
    blinkers.forEach((x) => (x.scale.y = lid));
    // look around
    const look = Math.sin(tt * 0.35) > 0.6 ? 0.015 : Math.sin(tt * 0.35) < -0.6 ? -0.015 : 0;
    lookers.forEach((x) => (x.position.x = look));
    // whole-body moods
    root.position.y = energetic ? Math.abs(Math.sin(tt * 5)) * 0.12 : 0;
    root.position.x = jittery ? Math.sin(tt * 40) * 0.008 : 0;
    fxSprites.forEach((s, i) => (s.position.y += Math.sin(tt * 3 + i) * 0.0008));
  };
  update(0);

  return {
    root,
    update,
    headY,
    headR: Math.max(sx, sy),
    dispose() {
      owned.forEach((o) => o.dispose());
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.userData.ownGeometry) (o as THREE.Mesh).geometry.dispose();
      });
    },
  };
}
