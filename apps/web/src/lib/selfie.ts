// Selfie → character traits.
//
// Default (no setup): everything happens on the phone. The photo is drawn to a small canvas, sampled for skin and hair
// colour, hair length, facial hair and face shape, then wiped. It is never uploaded or stored.
//
// Pluggable: set VITE_AVATAR_SERVICE_URL to a service that accepts a photo (multipart field "photo") and returns JSON
// AvatarParams fields (any subset). An image-generation / face-landmark service can be connected that way later; its
// answer goes through cleanAvatar like any other client data. In that mode the photo IS sent to that service, and the
// creator says so before the player picks a photo.
import { cleanAvatar, type AvatarParams } from '@hs/protocol';

const SERVICE_URL: string = (import.meta as { env?: Record<string, string> }).env?.VITE_AVATAR_SERVICE_URL ?? '';
export const selfieUploads = Boolean(SERVICE_URL);

type RGB = readonly [number, number, number];
const toHex = (c: RGB) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const lum = ([r, g, b]: RGB) => 0.299 * r + 0.587 * g + 0.114 * b;
const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function avg(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): RGB {
  const { data } = ctx.getImageData(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
  }
  return [r / n, g / n, b / n];
}

export interface SelfieResult {
  patch: Partial<AvatarParams>;
  /** Plain-language list of what was picked up, for the confirmation note. */
  found: string[];
}

async function localTraits(file: File): Promise<SelfieResult> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const W = 160;
    const H = Math.round((img.naturalHeight / img.naturalWidth) * W) || 200;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, W, H);
    try {
      // A typical selfie: face centred, hair at the top of the head.
      const cheekL = avg(ctx, W * 0.32, H * 0.48, W * 0.1, H * 0.08);
      const cheekR = avg(ctx, W * 0.58, H * 0.48, W * 0.1, H * 0.08);
      const forehead = avg(ctx, W * 0.42, H * 0.3, W * 0.16, H * 0.06);
      const skin: RGB = [0, 1, 2].map((k) => (cheekL[k] + cheekR[k] + forehead[k]) / 3) as unknown as RGB;
      const hair = avg(ctx, W * 0.36, H * 0.12, W * 0.28, H * 0.06);
      const bald = Math.abs(lum(hair) - lum(skin)) < 12;
      const found = ['skin tone', 'hair colour'];
      const patch: Partial<AvatarParams> = {
        skin: toHex(skin.map((v) => v * 1.04) as unknown as RGB),
        hair: toHex(hair.map((v) => v * 0.9) as unknown as RGB),
      };
      // Hair length: hair colour beside the jaw on both sides → long hair.
      const sideL = avg(ctx, W * 0.14, H * 0.58, W * 0.1, H * 0.1);
      const sideR = avg(ctx, W * 0.76, H * 0.58, W * 0.1, H * 0.1);
      const longHair = !bald && dist(sideL, hair) < 48 && dist(sideR, hair) < 48 && dist(sideL, skin) > 40;
      if (bald) { patch.hairStyle = 'bald'; found.push('no hair on top'); }
      else if (longHair) { patch.hairStyle = 'long'; found.push('long hair'); }
      // Facial hair: chin / upper lip darker than skin and close to the hair colour.
      const chin = avg(ctx, W * 0.42, H * 0.67, W * 0.16, H * 0.05);
      const lip = avg(ctx, W * 0.43, H * 0.585, W * 0.14, H * 0.025);
      const hairish = (c: RGB) => lum(c) < lum(skin) - 22 && dist(c, hair) < dist(c, skin);
      if (hairish(chin)) { patch.facialHair = 'beard'; found.push('a beard'); }
      else if (hairish(lip)) { patch.facialHair = 'stache'; found.push('a moustache'); }
      // Face shape: width of skin-like pixels across the cheeks vs. the height of the skin column down the middle.
      const like = (x: number, y: number) => dist(avg(ctx, x, y, 1, 1), skin) < 42;
      let wPx = 0;
      for (let x = 0; x < W; x += 2) if (like(x, H * 0.5)) wPx += 2;
      let hPx = 0;
      for (let y = Math.round(H * 0.15); y < H * 0.95; y += 2) if (like(W * 0.5, y)) hPx += 2;
      if (wPx > W * 0.2 && hPx > H * 0.2) {
        const ratio = hPx / wPx;
        patch.faceShape = ratio > 1.45 ? 'long' : ratio > 1.22 ? 'oval' : ratio < 1.02 ? 'bean' : 'round';
        found.push('face shape');
      }
      return { patch, found };
    } finally {
      // Wipe the canvas: nothing of the photo survives this function.
      ctx.clearRect(0, 0, W, H);
      canvas.width = canvas.height = 0;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function remoteTraits(file: File): Promise<SelfieResult> {
  const body = new FormData();
  body.append('photo', file);
  const res = await fetch(SERVICE_URL, { method: 'POST', body });
  if (!res.ok) throw new Error(`Avatar service answered ${res.status}`);
  const raw = (await res.json()) as Record<string, unknown>;
  const clean = cleanAvatar(raw)!;
  // Only keep fields the service actually sent.
  const patch = Object.fromEntries(Object.keys(raw).filter((k) => k in clean).map((k) => [k, clean[k as keyof AvatarParams]])) as Partial<AvatarParams>;
  return { patch, found: Object.keys(patch) };
}

/** Turn a selfie into character traits (local by default, a connected service if configured). */
export async function transformSelfie(file: File): Promise<SelfieResult> {
  if (SERVICE_URL) {
    try {
      return await remoteTraits(file);
    } catch {
      // Service down: fall back to the on-phone version so joining never breaks.
    }
  }
  return localTraits(file);
}

/** Old name, kept for anything still importing it. */
export async function sampleSelfie(file: File) {
  const { patch } = await localTraits(file);
  return { skin: patch.skin!, hair: patch.hair!, bald: patch.hairStyle === 'bald' };
}
