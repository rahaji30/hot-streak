// Selfie → avatar colors, entirely on the phone. The photo is drawn to a small
// canvas, sampled, and thrown away; it is never uploaded or stored.

const toHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

function averageRegion(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const { data } = ctx.getImageData(x, y, w, h);
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
  }
  return [r / n, g / n, b / n] as const;
}

const lum = ([r, g, b]: readonly number[]) => 0.299 * r + 0.587 * g + 0.114 * b;

export async function sampleSelfie(file: File): Promise<{ skin: string; hair: string; bald: boolean }> {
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
    // A typical selfie: face centered, hair at the top of the head.
    const cheekL = averageRegion(ctx, W * 0.32, H * 0.48, W * 0.1, H * 0.08);
    const cheekR = averageRegion(ctx, W * 0.58, H * 0.48, W * 0.1, H * 0.08);
    const forehead = averageRegion(ctx, W * 0.42, H * 0.3, W * 0.16, H * 0.06);
    const skinRgb = [0, 1, 2].map((k) => (cheekL[k] + cheekR[k] + forehead[k]) / 3);
    const hairRgb = averageRegion(ctx, W * 0.36, H * 0.12, W * 0.28, H * 0.06);
    // Wipe the canvas: nothing of the photo survives this function.
    ctx.clearRect(0, 0, W, H);
    canvas.width = canvas.height = 0;
    // Hair close to skin color at the top of the head usually means little hair (or a light background).
    const bald = Math.abs(lum(hairRgb) - lum(skinRgb)) < 12;
    // Phone cameras run warm and bright; nudge skin a touch toward a cartoon-friendly tone.
    const skin = toHex(...(skinRgb.map((v) => Math.min(255, v * 1.04)) as [number, number, number]));
    const hair = toHex(...(hairRgb.map((v) => v * 0.9) as unknown as [number, number, number]));
    return { skin, hair, bald };
  } finally {
    URL.revokeObjectURL(url);
  }
}
