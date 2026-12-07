// Chibi character renderer. Everything is drawn from AvatarParams (structured data, never a photo).
// Look: vinyl-toy chibi: oversized head, compact body, big glossy eyes, soft radial shading and rim light,
// a thin toy outline, and a ground shadow. This is shaded 2D SVG (2.5D), not a 3D model: it stays crisp at
// any size and cheap enough to draw a dozen characters on the TV at once.
//
// Layers (front view), back to front: shadow → back items (cape, hood, backpack, tail, buns) → legs/shoes →
// arms → outfit → neck extras → hair back → head → face → hair front → headwear → reaction effects.
import { memo, useId, type CSSProperties, type ReactNode } from 'react';
import type { AvatarParams, Mood } from '@hs/protocol';

// ---------- colour helpers ----------
function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (amt < 0 ? c * amt : (255 - c) * amt))));
  const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};
const INK = '#16121c';
const OUTLINE = 'rgba(12,8,18,.62)';
const GOLD = '#f2b632';
const WHITE = '#f7f5f2';
const FONT = "'Bricolage Grotesque Variable', 'Bricolage Grotesque', 'Arial Narrow', system-ui, sans-serif";

const COSTUMES = ['banana', 'chicken', 'dino', 'hotdog', 'mascot'] as const;
const LONG_SLEEVES = ['hoodie', 'tracksuit', 'suit', 'bigsuit', 'superhero', 'mascot', 'dino', 'chicken'];

/** Face a mood puts on, overriding the character's own eyes/brows/mouth for a moment. */
const MOOD_FACE: Record<Mood, null | { eyes: AvatarParams['eyes'] | 'x'; brows: AvatarParams['brows']; mouth: AvatarParams['mouth']; fx?: string }> = {
  neutral: null,
  excited: { eyes: 'star', brows: 'raised', mouth: 'huge', fx: 'sparkle' },
  shocked: { eyes: 'wide', brows: 'raised', mouth: 'o', fx: 'bang' },
  angry: { eyes: 'anime', brows: 'angry', mouth: 'frown', fx: 'vein' },
  panicked: { eyes: 'wide', brows: 'worried', mouth: 'wobbly', fx: 'sweat' },
  crying: { eyes: 'cry', brows: 'worried', mouth: 'wobbly', fx: 'tears' },
  smug: { eyes: 'side', brows: 'flat', mouth: 'smirk' },
  confused: { eyes: 'dots', brows: 'worried', mouth: 'flat', fx: 'question' },
  sleepy: { eyes: 'sleepy', brows: 'flat', mouth: 'o', fx: 'zzz' },
  exhausted: { eyes: 'sleepy', brows: 'worried', mouth: 'open', fx: 'sweat' },
  ko: { eyes: 'x', brows: 'worried', mouth: 'o', fx: 'stars' },
  overconfident: { eyes: 'happy', brows: 'raised', mouth: 'grin', fx: 'sparkle' },
  competitive: { eyes: 'anime', brows: 'angry', mouth: 'grin' },
  clueless: { eyes: 'tiny', brows: 'raised', mouth: 'open', fx: 'question' },
};

/** Face preset each personality pulls when you pick it in the creator. */
export const PERSONALITY_FACE: Record<AvatarParams['personality'], Pick<AvatarParams, 'eyes' | 'brows' | 'mouth'>> = {
  chill: { eyes: 'anime', brows: 'flat', mouth: 'smile' },
  overconfident: { eyes: 'happy', brows: 'raised', mouth: 'grin' },
  competitive: { eyes: 'anime', brows: 'angry', mouth: 'grin' },
  excited: { eyes: 'star', brows: 'raised', mouth: 'huge' },
  smug: { eyes: 'side', brows: 'flat', mouth: 'smirk' },
  confused: { eyes: 'dots', brows: 'worried', mouth: 'flat' },
  sleepy: { eyes: 'sleepy', brows: 'flat', mouth: 'o' },
  nervous: { eyes: 'wide', brows: 'worried', mouth: 'wobbly' },
  hothead: { eyes: 'anime', brows: 'angry', mouth: 'frown' },
  clueless: { eyes: 'tiny', brows: 'raised', mouth: 'open' },
};

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

export interface ChibiProps {
  a: AvatarParams;
  /** 'full' = whole body (alias 'bust' kept for older call sites); 'head' = head crop for avatar discs. */
  crop?: 'full' | 'bust' | 'head';
  size?: number;
  title?: string;
  /** Temporary reaction face (race events, results). */
  mood?: Mood;
  /** Idle animation: 'full' (breathe, sway, blink, look around), 'blink' (heads in lists), or off. */
  animate?: 'full' | 'blink' | false;
  /** Turn the character around to see the back of the jersey. */
  view?: 'front' | 'back';
  /** Printed across the back of the jersey. */
  name?: string;
}

export const Chibi = memo(function Chibi({ a, crop = 'full', size, title, mood = 'neutral', animate, view = 'front', name = '' }: ChibiProps) {
  const uid = useId().replace(/:/g, '');
  const id = (k: string) => `${uid}-${k}`;
  const back = view === 'back';
  const anim = animate ?? (crop === 'head' ? 'blink' : 'full');

  // ---------- proportions ----------
  const e = Math.max(0, Math.min(1.5, a.exaggerate ?? 0.5));
  const k = 0.86 + 0.3 * e;
  const base = { round: [35, 33], oval: [32, 36], square: [34, 33], long: [29, 38], heart: [35, 34], bean: [37, 31] }[a.faceShape] ?? [34, 34];
  const rx = base[0] * k, ry = base[1] * k;
  const cx = 60;
  const cy = 100 - ry;
  const top = cy - ry;
  const costume = (COSTUMES as readonly string[]).includes(a.outfit);
  const w = { slim: 17, regular: 20, round: 24 }[a.build] ?? 20; // shoulder half-width
  const bigsuit = a.outfit === 'bigsuit';
  const sw = bigsuit ? w + 7 : a.outfit === 'jersey' && a.jersey.league === 'NFL' ? w + 3 : w;
  const shoulderY = 92, waistY = 124;
  const legLen = { normal: 14, tiny: 5, long: 26 }[a.legs] ?? 14;
  const footY = waistY + legLen;
  const groundY = footY + 7;
  const hugeShoes = a.shoes === 'huge';

  // ---------- face anchors ----------
  const face = MOOD_FACE[mood] ?? null;
  const eyesStyle = face?.eyes ?? a.eyes;
  const browStyle = face?.brows ?? a.brows;
  const mouthStyle = face?.mouth ?? a.mouth;
  const fx = face?.fx;
  const eyeY = cy + ry * 0.12;
  const eyeDx = rx * 0.42;
  const er = 7.2 * (0.78 + 0.55 * (a.eyeSize ?? 0.5)) * (0.9 + 0.12 * k);
  const browY = eyeY - er * 1.45 - 2;
  const noseY = eyeY + er * 0.95 + 2;
  const mouthY = noseY + 7 + ry * 0.04;
  const skinD = shade(a.skin, -0.22);
  const skinDD = shade(a.skin, -0.38);
  const hairD = shade(a.hair, -0.3);

  // ---------- colours ----------
  const j = a.jersey;
  const jerseyOn = a.outfit === 'jersey';
  const main = jerseyOn ? j.primary : a.outfitColor;
  const trim = jerseyOn ? j.secondary : lum(a.outfitColor) > 0.6 ? INK : WHITE;
  const costumeColor = { banana: '#f4d43b', chicken: '#f6f2ea', dino: '#4fbf5a', hotdog: '#c8452f', mascot: a.outfitColor }[a.outfit as (typeof COSTUMES)[number]] ?? main;
  const bodyColor = costume ? costumeColor : main;
  const pants =
    jerseyOn ? j.primary
    : a.outfit === 'suit' || a.outfit === 'bigsuit' ? shade(a.outfitColor, -0.35)
    : a.outfit === 'overalls' ? '#3d5f9e'
    : a.outfit === 'tracksuit' || a.outfit === 'superhero' ? a.outfitColor
    : a.outfit === 'chicken' ? '#f3a12b'
    : costume ? costumeColor
    : '#3b4a6b';

  // ---------- defs ----------
  const radial = (key: string, c: string, light = 0.22, dark = -0.26, cxp = 0.38, cyp = 0.3) => (
    <radialGradient id={id(key)} cx={cxp} cy={cyp} r={0.85}>
      <stop offset="0" stopColor={shade(c, light)} />
      <stop offset="0.55" stopColor={c} />
      <stop offset="1" stopColor={shade(c, dark)} />
    </radialGradient>
  );
  const defs = (
    <defs>
      {radial('skin', a.skin, 0.2, -0.2)}
      <linearGradient id={id('hair')} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={shade(a.hair, 0.28)} />
        <stop offset="0.5" stopColor={a.hair} />
        <stop offset="1" stopColor={hairD} />
      </linearGradient>
      {radial('body', bodyColor)}
      {radial('pants', pants, 0.15, -0.3)}
      {radial('gold', GOLD, 0.35, -0.3)}
      <radialGradient id={id('iris')} cx="0.5" cy="0.62" r="0.6">
        <stop offset="0" stopColor={shade(a.eyeColor ?? '#4a3426', 0.45)} />
        <stop offset="0.7" stopColor={a.eyeColor ?? '#4a3426'} />
        <stop offset="1" stopColor={shade(a.eyeColor ?? '#4a3426', -0.5)} />
      </radialGradient>
      <radialGradient id={id('shadow')} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#000" stopOpacity=".55" />
        <stop offset="1" stopColor="#000" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={id('gloss')} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity=".55" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
    </defs>
  );
  const F = (key: string) => `url(#${id(key)})`;

  // ---------- head shape ----------
  const headPath = (() => {
    const l = cx - rx, r = cx + rx, t = top, b = cy + ry;
    switch (a.faceShape) {
      case 'square':
        return `M${l + rx * 0.35} ${t} H${r - rx * 0.35} Q${r} ${t} ${r} ${t + ry * 0.4} V${b - ry * 0.45} Q${r} ${b} ${r - rx * 0.4} ${b} H${l + rx * 0.4} Q${l} ${b} ${l} ${b - ry * 0.45} V${t + ry * 0.4} Q${l} ${t} ${l + rx * 0.35} ${t} Z`;
      case 'heart':
        return `M${cx} ${t + 2} C${r + 4} ${t - 4} ${r + 2} ${cy + ry * 0.3} ${cx + rx * 0.35} ${b - 3} Q${cx} ${b + 3} ${cx - rx * 0.35} ${b - 3} C${l - 2} ${cy + ry * 0.3} ${l - 4} ${t - 4} ${cx} ${t + 2} Z`;
      default:
        return `M${cx} ${t} C${cx + rx * 1.1} ${t} ${r} ${cy - ry * 0.3} ${r} ${cy + ry * 0.05} C${r} ${b - ry * 0.25} ${cx + rx * 0.6} ${b} ${cx} ${b} C${cx - rx * 0.6} ${b} ${l} ${b - ry * 0.25} ${l} ${cy + ry * 0.05} C${l} ${cy - ry * 0.3} ${cx - rx * 1.1} ${t} ${cx} ${t} Z`;
    }
  })();

  // ---------- body pieces ----------
  const torsoPath = (hw: number, wy = waistY) => {
    const bw = a.build === 'round' ? hw + 4 : hw - 2;
    const bulge = a.build === 'round' ? 8 : 2;
    return `M${cx - hw + 4} ${shoulderY - 3} Q${cx} ${shoulderY - 7} ${cx + hw - 4} ${shoulderY - 3} Q${cx + hw + 1} ${shoulderY - 1} ${cx + hw} ${shoulderY + 8} Q${cx + bw + bulge} ${(shoulderY + wy) / 2 + 6} ${cx + bw} ${wy} Q${cx} ${wy + 5} ${cx - bw} ${wy} Q${cx - bw - bulge} ${(shoulderY + wy) / 2 + 6} ${cx - hw} ${shoulderY + 8} Q${cx - hw - 1} ${shoulderY - 1} ${cx - hw + 4} ${shoulderY - 3} Z`;
  };

  const shadow = <ellipse cx={cx} cy={groundY} rx={hugeShoes ? 34 : 26} ry={5} fill={F('shadow')} className="chibi-shadow" />;

  const legs = (
    <g className="chibi-legs">
      {[-1, 1].map((s) => {
        const x = cx + s * 7.5;
        const shorts = jerseyOn || a.outfit === 'tee' || a.outfit === 'hoodie';
        const shortsEnd = waistY + Math.min(8, legLen);
        return (
          <g key={s}>
            <rect x={x - 4.6} y={waistY - 4} width={9.2} height={legLen + 6} rx={4.6} fill={shorts ? F('skin') : F('pants')} stroke={OUTLINE} strokeWidth={1.2} />
            {shorts && <rect x={x - 5.6} y={waistY - 4} width={11.2} height={shortsEnd - waistY + 4} rx={3} fill={F('pants')} stroke={OUTLINE} strokeWidth={1.2} />}
            {jerseyOn && <line x1={x + s * 4.4} y1={waistY - 2} x2={x + s * 4.4} y2={shortsEnd - 1} stroke={j.secondary} strokeWidth={1.6} />}
            {a.outfit === 'tracksuit' && <line x1={x + s * 3.6} y1={waistY} x2={x + s * 3.6} y2={footY} stroke={WHITE} strokeWidth={1.4} opacity={0.9} />}
          </g>
        );
      })}
      {[-1, 1].map((s) => {
        const big = hugeShoes ? 1.9 : 1;
        const x = cx + s * (8 + (hugeShoes ? 5 : 0));
        const shoe = a.shoes === 'boots' ? '#6b4428' : a.shoes === 'socks' ? (jerseyOn ? j.secondary : '#f0d84a') : a.outfit === 'chicken' ? '#f3a12b' : WHITE;
        return (
          <g key={`f${s}`}>
            {a.shoes === 'boots' && <rect x={x - 5} y={footY - 6} width={10} height={9} rx={2} fill={shoe} stroke={OUTLINE} strokeWidth={1.2} />}
            <ellipse cx={x + s * 1.5 * big} cy={footY + 2} rx={7.5 * big} ry={4.6 * Math.sqrt(big)} fill={shoe} stroke={OUTLINE} strokeWidth={1.3} />
            {a.shoes === 'sneakers' && <path d={`M${x - 4 * big + s} ${footY + 1} q${4 * big} -2 ${8 * big} 0`} stroke={jerseyOn ? j.primary : a.outfitColor} strokeWidth={1.6} fill="none" strokeLinecap="round" />}
            {a.shoes === 'socks' && <path d={`M${x - 5} ${footY} h10`} stroke={jerseyOn ? j.primary : '#e2546b'} strokeWidth={1.4} strokeDasharray="2 2" />}
            <ellipse cx={x + s * 1.5 * big - 2} cy={footY} rx={3 * big} ry={1.2} fill="#fff" opacity={0.45} />
          </g>
        );
      })}
    </g>
  );

  const extras = new Set(a.extras ?? []);
  const sleeveLong = LONG_SLEEVES.includes(a.outfit);
  const tank = jerseyOn && j.league === 'NBA';
  const handHidden = bigsuit;
  const arms = extras.has('arms') ? (
    <g className="chibi-flail">
      {[-1, 1].map((s) => (
        <g key={s}>
          <path d={`M${cx + s * (sw - 3)} ${shoulderY + 2} C${cx + s * (sw + 16)} ${shoulderY - 8} ${cx + s * (sw + 4)} ${shoulderY - 28} ${cx + s * (sw + 22)} ${shoulderY - 38}`} stroke={OUTLINE} strokeWidth={13} fill="none" strokeLinecap="round" />
          <path d={`M${cx + s * (sw - 3)} ${shoulderY + 2} C${cx + s * (sw + 16)} ${shoulderY - 8} ${cx + s * (sw + 4)} ${shoulderY - 28} ${cx + s * (sw + 22)} ${shoulderY - 38}`} stroke={s < 0 ? '#ff4f7b' : '#3bd6c6'} strokeWidth={11} fill="none" strokeLinecap="round" />
          <path d={`M${cx + s * (sw - 3)} ${shoulderY + 2} C${cx + s * (sw + 16)} ${shoulderY - 8} ${cx + s * (sw + 4)} ${shoulderY - 28} ${cx + s * (sw + 22)} ${shoulderY - 38}`} stroke="#fff" strokeOpacity={0.4} strokeWidth={3} fill="none" strokeLinecap="round" strokeDasharray="1 7" />
        </g>
      ))}
    </g>
  ) : (
    <g className="chibi-arms">
      {[-1, 1].map((s) => {
        const x0 = cx + s * (sw - 3), y0 = shoulderY + 3;
        const x1 = cx + s * (sw + 6), y1 = shoulderY + 25;
        const sleeveEnd = sleeveLong ? 1 : tank ? 0 : 0.42;
        const sx = x0 + (x1 - x0) * sleeveEnd, sy = y0 + (y1 - y0) * sleeveEnd;
        const sleeveColor = costume ? costumeColor : a.outfit === 'overalls' ? '#efe9df' : main;
        return (
          <g key={s}>
            <path d={`M${x0} ${y0} L${x1} ${y1}`} stroke={OUTLINE} strokeWidth={10.5} strokeLinecap="round" />
            <path d={`M${x0} ${y0} L${x1} ${y1}`} stroke={F('skin')} strokeWidth={8} strokeLinecap="round" />
            {sleeveEnd > 0 && (
              <>
                <path d={`M${x0} ${y0} L${sx} ${sy}`} stroke={OUTLINE} strokeWidth={handHidden ? 14 : 11.5} strokeLinecap="round" />
                <path d={`M${x0} ${y0} L${sx} ${sy}`} stroke={sleeveColor} strokeWidth={handHidden ? 11.5 : 9.2} strokeLinecap="round" />
                {jerseyOn && !sleeveLong && <path d={`M${sx - s * 0.5} ${sy - 3.2} l${s * -1} 6.4`} stroke={j.secondary} strokeWidth={2.2} />}
                {jerseyOn && j.league === 'NFL' && <path d={`M${x0 + (sx - x0) * 0.5 - 2} ${y0 + (sy - y0) * 0.5 - 3} l${s * 2} 6`} stroke={j.secondary} strokeWidth={1.6} />}
                {a.outfit === 'tracksuit' && <path d={`M${x0} ${y0} L${sx} ${sy}`} stroke={WHITE} strokeWidth={1.4} strokeDasharray="0" transform={`translate(${s * 2.6} 0)`} />}
                {a.outfit === 'chicken' && <path d={`M${x1 - s * 2} ${y1 - 2} l${s * 4} 3 l${-s * 1} -5 l${s * 4} 2`} stroke={OUTLINE} strokeWidth={1} fill={WHITE} />}
              </>
            )}
            {!handHidden && <circle cx={x1} cy={y1 + 1} r={4.6} fill={F('skin')} stroke={OUTLINE} strokeWidth={1.2} />}
          </g>
        );
      })}
    </g>
  );

  // ---------- outfit (torso) ----------
  const number = j.number > 0 ? String(j.number) : '';
  const torso = (() => {
    const T = torsoPath(sw);
    const outline = <path d={T} fill={F('body')} stroke={OUTLINE} strokeWidth={1.4} />;
    const folds = (
      <g opacity={0.45} fill="none" stroke={shade(bodyColor, -0.35)} strokeWidth={1.1} strokeLinecap="round">
        <path d={`M${cx - sw * 0.55} ${waistY - 6} q4 -3 8 -1`} />
        <path d={`M${cx + sw * 0.25} ${waistY - 4} q4 -4 9 -2`} />
      </g>
    );
    const sheen = <path d={`M${cx - sw + 6} ${shoulderY + 2} Q${cx - sw * 0.4} ${shoulderY - 3} ${cx} ${shoulderY - 2}`} stroke="#fff" strokeOpacity={0.35} strokeWidth={2} fill="none" strokeLinecap="round" />;
    if (back) {
      return (
        <g>
          {outline}
          {jerseyOn && (
            <>
              {name && (
                <text x={cx} y={shoulderY + 9} textAnchor="middle" fontSize={Math.min(7, 70 / Math.max(4, name.length))} fontWeight={800} fontFamily={FONT} fill={j.secondary} letterSpacing={0.6}>
                  {name.toUpperCase().slice(0, 10)}
                </text>
              )}
              {number && (
                <text x={cx} y={waistY - 6} textAnchor="middle" fontSize={22} fontWeight={900} fontFamily={FONT} fill={j.secondary} stroke={shade(j.primary, -0.5)} strokeWidth={1.4} paintOrder="stroke">
                  {number}
                </text>
              )}
              <path d={`M${cx - sw + 4} ${shoulderY - 2} Q${cx} ${shoulderY - 5} ${cx + sw - 4} ${shoulderY - 2}`} stroke={j.secondary} strokeWidth={2.2} fill="none" />
            </>
          )}
          {folds}
        </g>
      );
    }
    switch (a.outfit) {
      case 'jersey': {
        const league = j.league;
        return (
          <g className="chibi-jersey">
            {league === 'NFL' && (
              <path d={`M${cx - sw - 1} ${shoulderY + 6} Q${cx - sw} ${shoulderY - 6} ${cx - 6} ${shoulderY - 6} L${cx + 6} ${shoulderY - 6} Q${cx + sw} ${shoulderY - 6} ${cx + sw + 1} ${shoulderY + 6} Z`} fill={shade(j.primary, -0.1)} stroke={OUTLINE} strokeWidth={1.2} />
            )}
            {outline}
            {/* side panels + stitched seams */}
            {league === 'MLS' && [-1, 1].map((s) => <path key={s} d={`M${cx + s * (sw - 3)} ${shoulderY + 9} L${cx + s * (sw - 1)} ${waistY - 1}`} stroke={j.secondary} strokeWidth={2.4} />)}
            <g stroke={j.secondary} strokeOpacity={0.55} strokeWidth={0.7} strokeDasharray="1.4 1.4" fill="none">
              {[-1, 1].map((s) => <path key={s} d={`M${cx + s * (sw - 1.5)} ${shoulderY + 9} Q${cx + s * (sw + 1)} ${(shoulderY + waistY) / 2 + 4} ${cx + s * (sw - 3)} ${waistY - 1}`} />)}
              <path d={`M${cx - sw + 3} ${waistY - 2.4} Q${cx} ${waistY + 2.2} ${cx + sw - 3} ${waistY - 2.4}`} />
            </g>
            {/* collar */}
            {league === 'NBA' ? (
              <path d={`M${cx - 9} ${shoulderY - 5} Q${cx} ${shoulderY + 7} ${cx + 9} ${shoulderY - 5}`} stroke={j.secondary} strokeWidth={2.6} fill={F('skin')} />
            ) : league === 'MLS' ? (
              <g>
                <path d={`M${cx - 7} ${shoulderY - 5} L${cx} ${shoulderY + 3} L${cx + 7} ${shoulderY - 5}`} fill={F('skin')} stroke={j.secondary} strokeWidth={2} />
                <path d={`M${cx - 9} ${shoulderY - 6} L${cx - 2} ${shoulderY + 2} L${cx - 7} ${shoulderY + 3} Z M${cx + 9} ${shoulderY - 6} L${cx + 2} ${shoulderY + 2} L${cx + 7} ${shoulderY + 3} Z`} fill={j.secondary} stroke={OUTLINE} strokeWidth={0.8} />
              </g>
            ) : (
              <path d={`M${cx - 8} ${shoulderY - 5} L${cx} ${shoulderY + 4} L${cx + 8} ${shoulderY - 5}`} fill={F('skin')} stroke={j.secondary} strokeWidth={2.6} strokeLinejoin="round" />
            )}
            {tank && [-1, 1].map((s) => <path key={s} d={`M${cx + s * (sw - 4)} ${shoulderY - 3} Q${cx + s * (sw - 7)} ${shoulderY + 6} ${cx + s * (sw - 0.5)} ${shoulderY + 11}`} stroke={j.secondary} strokeWidth={2.2} fill="none" />)}
            {/* The big chibi head covers the top of the chest, so the wordmark sits just under the chin. */}
            {j.abbr && (
              <text x={cx} y={105.5} textAnchor="middle" fontSize={5.6} fontWeight={900} fontFamily={FONT} fill={j.secondary} letterSpacing={0.5}>
                {j.abbr.slice(0, 4).toUpperCase()}
              </text>
            )}
            {number && (
              <text x={cx} y={waistY - 2.5} textAnchor="middle" fontSize={number.length > 1 ? 15 : 17} fontWeight={900} fontFamily={FONT} fill={j.secondary} stroke={shade(j.primary, -0.5)} strokeWidth={1.3} paintOrder="stroke" letterSpacing={-0.5}>
                {number}
              </text>
            )}
            {folds}
            {sheen}
          </g>
        );
      }
      case 'hoodie':
        return (
          <g>
            {outline}
            <path d={`M${cx - 12} ${shoulderY - 4} Q${cx} ${shoulderY + 6} ${cx + 12} ${shoulderY - 4}`} fill="none" stroke={shade(main, -0.35)} strokeWidth={3} />
            <path d={`M${cx - 4} ${shoulderY + 1} l-1 10 M${cx + 4} ${shoulderY + 1} l1 10`} stroke={WHITE} strokeWidth={1.3} strokeLinecap="round" />
            <path d={`M${cx - 11} ${waistY - 13} h22 l3 9 h-28 Z`} fill={shade(main, -0.15)} stroke={OUTLINE} strokeWidth={1} />
            {folds}{sheen}
          </g>
        );
      case 'tracksuit':
        return (
          <g>
            {outline}
            <path d={`M${cx} ${shoulderY - 4} V${waistY + 2}`} stroke={shade(main, -0.45)} strokeWidth={1.6} />
            <circle cx={cx} cy={shoulderY + 3} r={1.6} fill="#ddd" />
            {[-1, 1].map((s) => <path key={s} d={`M${cx + s * (sw - 2)} ${shoulderY + 6} L${cx + s * (sw - 3)} ${waistY - 1}`} stroke={WHITE} strokeWidth={1.6} />)}
            <path d={`M${cx - 7} ${shoulderY - 5} L${cx} ${shoulderY - 1} L${cx + 7} ${shoulderY - 5}`} stroke={WHITE} strokeWidth={2.2} fill="none" />
            {folds}{sheen}
          </g>
        );
      case 'tee':
        return (
          <g>
            {outline}
            <path d={`M${cx - 8} ${shoulderY - 5} Q${cx} ${shoulderY + 3} ${cx + 8} ${shoulderY - 5}`} stroke={shade(main, -0.35)} strokeWidth={2.4} fill={F('skin')} />
            <path d={`M${cx} ${shoulderY + 7} l2.4 5 5.4 .6 -4 3.7 1.1 5.4 -4.9 -2.7 -4.9 2.7 1.1 -5.4 -4 -3.7 5.4 -.6 Z`} fill={trim} opacity={0.9} />
            {folds}{sheen}
          </g>
        );
      case 'suit':
      case 'bigsuit': {
        const big = a.outfit === 'bigsuit';
        return (
          <g>
            {outline}
            <path d={`M${cx - 8} ${shoulderY - 5} L${cx} ${shoulderY + 14} L${cx + 8} ${shoulderY - 5} Z`} fill={WHITE} />
            <path d={`M${cx} ${shoulderY - 1} l-2.4 3 2.4 ${big ? 5 : 14} 2.4 ${big ? -5 : -14} Z`} fill={big ? '#e8443a' : '#c23b46'} stroke={OUTLINE} strokeWidth={0.8} />
            {[-1, 1].map((s) => <path key={s} d={`M${cx + s * 8} ${shoulderY - 5} L${cx + s * (big ? 16 : 11)} ${shoulderY + 10} L${cx + s * 2} ${shoulderY + 18}`} fill={shade(main, -0.12)} stroke={OUTLINE} strokeWidth={1} />)}
            <circle cx={cx} cy={waistY - 9} r={1.4} fill={shade(main, -0.5)} />
            {big && <path d={`M${cx - 4} ${shoulderY + 8} q4 2 8 0`} stroke={WHITE} strokeWidth={1.2} fill="none" />}
            {folds}{sheen}
          </g>
        );
      }
      case 'overalls':
        return (
          <g>
            <path d={T} fill="#efe9df" stroke={OUTLINE} strokeWidth={1.4} />
            <path d={`M${cx - sw + 5} ${shoulderY + 10} H${cx + sw - 5} V${waistY} Q${cx} ${waistY + 5} ${cx - sw + 5} ${waistY} Z`} fill="#3d5f9e" stroke={OUTLINE} strokeWidth={1.2} />
            {[-1, 1].map((s) => (
              <g key={s}>
                <path d={`M${cx + s * (sw - 7)} ${shoulderY - 3} L${cx + s * (sw - 8)} ${shoulderY + 11}`} stroke="#3d5f9e" strokeWidth={4} />
                <circle cx={cx + s * (sw - 8)} cy={shoulderY + 12} r={1.6} fill={GOLD} />
              </g>
            ))}
            <rect x={cx - 5} y={shoulderY + 14} width={10} height={7} rx={1.5} fill="#34528a" stroke="#f0d36b" strokeWidth={0.6} strokeDasharray="1 1" />
          </g>
        );
      case 'superhero':
        return (
          <g>
            {outline}
            <circle cx={cx} cy={shoulderY + 13} r={7.5} fill={GOLD} stroke={OUTLINE} strokeWidth={1} />
            <path d={`M${cx} ${shoulderY + 7.5} l1.8 3.8 4.1 .5 -3 2.8 .8 4.1 -3.7 -2 -3.7 2 .8 -4.1 -3 -2.8 4.1 -.5 Z`} fill={a.outfitColor} />
            <rect x={cx - sw + 3} y={waistY - 6} width={(sw - 3) * 2} height={4} fill={GOLD} />
            {sheen}
          </g>
        );
      case 'banana':
        return (
          <g>
            <path d={`M${cx - sw - 4} ${shoulderY - 8} Q${cx - sw - 10} ${waistY + 8} ${cx} ${waistY + 10} Q${cx + sw + 10} ${waistY + 8} ${cx + sw + 4} ${shoulderY - 8} Z`} fill={F('body')} stroke={OUTLINE} strokeWidth={1.4} />
            <path d={`M${cx - sw + 2} ${shoulderY} Q${cx - sw + 1} ${waistY} ${cx - 4} ${waistY + 6}`} stroke="#c9a52a" strokeWidth={1.4} fill="none" />
            <path d={`M${cx + sw - 2} ${shoulderY} Q${cx + sw - 1} ${waistY} ${cx + 4} ${waistY + 6}`} stroke="#c9a52a" strokeWidth={1.4} fill="none" />
            <circle cx={cx - 6} cy={waistY - 8} r={1.6} fill="#7a5a1a" opacity={0.6} /><circle cx={cx + 7} cy={shoulderY + 12} r={1.2} fill="#7a5a1a" opacity={0.6} />
          </g>
        );
      case 'chicken':
        return (
          <g>
            <path d={T} fill={F('body')} stroke={OUTLINE} strokeWidth={1.4} />
            {[0, 1, 2].map((i) => <path key={i} d={`M${cx - 10 + i * 7} ${shoulderY + 12 + (i % 2) * 6} q3.5 4 7 0`} stroke="#d9d2c4" strokeWidth={1.2} fill="none" />)}
          </g>
        );
      case 'dino':
        return (
          <g>
            <path d={T} fill={F('body')} stroke={OUTLINE} strokeWidth={1.4} />
            <path d={`M${cx - sw + 7} ${shoulderY + 6} Q${cx} ${shoulderY + 2} ${cx + sw - 7} ${shoulderY + 6} L${cx + sw - 9} ${waistY - 2} Q${cx} ${waistY + 3} ${cx - sw + 9} ${waistY - 2} Z`} fill="#c9e88b" />
            {[0, 1, 2].map((i) => <path key={i} d={`M${cx - 8} ${shoulderY + 12 + i * 6} h16`} stroke="#a5c869" strokeWidth={1} />)}
          </g>
        );
      case 'hotdog':
        return (
          <g>
            <path d={`M${cx - sw} ${shoulderY - 4} Q${cx - sw - 6} ${waistY + 6} ${cx} ${waistY + 8} Q${cx + sw + 6} ${waistY + 6} ${cx + sw} ${shoulderY - 4} Q${cx} ${shoulderY - 10} ${cx - sw} ${shoulderY - 4} Z`} fill={F('body')} stroke={OUTLINE} strokeWidth={1.4} />
            <path d={`M${cx - 10} ${shoulderY + 6} q3 -4 5 0 t5 0 t5 0 t5 0 M${cx - 10} ${shoulderY + 16} q3 -4 5 0 t5 0 t5 0 t5 0`} stroke="#ffd23a" strokeWidth={2.4} fill="none" strokeLinecap="round" />
          </g>
        );
      case 'mascot':
        return (
          <g>
            <path d={T} fill={F('body')} stroke={shade(main, -0.4)} strokeWidth={3} strokeDasharray="2 1.6" />
            <ellipse cx={cx} cy={shoulderY + 17} rx={sw - 7} ry={10} fill={shade(main, 0.35)} />
            <text x={cx} y={shoulderY + 21} textAnchor="middle" fontSize={10} fontWeight={900} fontFamily={FONT} fill={shade(main, -0.5)}>GO!</text>
          </g>
        );
      default:
        return outline;
    }
  })();

  // ---------- back layer (behind body/head) ----------
  const backLayer = (
    <g className="chibi-back">
      {extras.has('cape') || a.outfit === 'superhero' ? (
        <path className="chibi-cape" d={`M${cx - sw + 2} ${shoulderY - 2} Q${cx - sw - 14} ${footY - 4} ${cx - sw - 10} ${footY + 2} Q${cx} ${footY + 8} ${cx + sw + 10} ${footY + 2} Q${cx + sw + 14} ${footY - 4} ${cx + sw - 2} ${shoulderY - 2} Z`} fill={a.outfit === 'superhero' ? '#d83a4a' : shade(a.outfitColor, -0.1)} stroke={OUTLINE} strokeWidth={1.3} />
      ) : null}
      {extras.has('backpack') && <rect x={cx - sw - 5} y={shoulderY + 2} width={(sw + 5) * 2} height={26} rx={7} fill="#e2546b" stroke={OUTLINE} strokeWidth={1.2} />}
      {a.outfit === 'dino' && <path d={`M${cx + 8} ${waistY - 4} Q${cx + sw + 22} ${waistY} ${cx + sw + 30} ${footY - 6} Q${cx + sw + 12} ${footY - 2} ${cx + 4} ${waistY + 4} Z`} fill={F('body')} stroke={OUTLINE} strokeWidth={1.3} />}
      {a.outfit === 'hotdog' && (
        <g>
          <path d={`M${cx - sw - 3} ${top + 6} Q${cx - sw - 18} ${(top + waistY) / 2} ${cx - sw - 4} ${waistY + 10} Q${cx - sw + 6} ${waistY + 12} ${cx - sw + 2} ${(top + waistY) / 2} Z`} fill="#e4a95c" stroke={OUTLINE} strokeWidth={1.3} />
          <path d={`M${cx + sw + 3} ${top + 6} Q${cx + sw + 18} ${(top + waistY) / 2} ${cx + sw + 4} ${waistY + 10} Q${cx + sw - 6} ${waistY + 12} ${cx + sw - 2} ${(top + waistY) / 2} Z`} fill="#e4a95c" stroke={OUTLINE} strokeWidth={1.3} />
        </g>
      )}
      {a.outfit === 'hoodie' && !back && <ellipse cx={cx} cy={shoulderY - 6} rx={sw - 2} ry={7} fill={shade(main, -0.25)} stroke={OUTLINE} strokeWidth={1.2} />}
    </g>
  );

  // Costume hood: a big shape behind the head; the face shows through.
  const hood = (() => {
    if (!costume) return null;
    const hr = Math.max(rx, ry) + 8;
    switch (a.outfit) {
      case 'banana':
        return (
          <g>
            <path d={`M${cx - rx - 9} ${cy + ry * 0.6} Q${cx - rx - 12} ${top - 18} ${cx - 3} ${top - 26} L${cx + 3} ${top - 26} Q${cx + rx + 12} ${top - 18} ${cx + rx + 9} ${cy + ry * 0.6} Q${cx} ${cy + ry + 14} ${cx - rx - 9} ${cy + ry * 0.6} Z`} fill={F('body')} stroke={OUTLINE} strokeWidth={1.4} />
            <path d={`M${cx - 3} ${top - 26} l1 -8 h4 l1 8 Z`} fill="#6b4a1e" stroke={OUTLINE} strokeWidth={1} />
          </g>
        );
      case 'dino':
        return (
          <g>
            {Array.from({ length: 5 }, (_, i) => {
              const t = Math.PI * (1.15 + i * 0.175);
              const x = cx + Math.cos(t) * (hr + 2), y = cy + Math.sin(t) * (hr + 2);
              return <path key={i} d={`M${x - 5} ${y + 3} L${x + Math.cos(t) * 8} ${y + Math.sin(t) * 8} L${x + 5} ${y + 3} Z`} fill="#f0c43a" stroke={OUTLINE} strokeWidth={1} />;
            })}
            <circle cx={cx} cy={cy - 2} r={hr} fill={F('body')} stroke={OUTLINE} strokeWidth={1.4} />
          </g>
        );
      case 'chicken':
        return (
          <g>
            <path d={`M${cx - 10} ${top - 4} q2 -12 7 -6 q3 -10 7 -2 q5 -8 7 2 Z`} fill="#e3343f" stroke={OUTLINE} strokeWidth={1.1} />
            <circle cx={cx} cy={cy - 2} r={hr} fill={F('body')} stroke={OUTLINE} strokeWidth={1.4} />
          </g>
        );
      case 'hotdog':
        return <ellipse cx={cx} cy={cy - 2} rx={rx + 7} ry={ry + 9} fill={F('body')} stroke={OUTLINE} strokeWidth={1.4} />;
      case 'mascot':
        return (
          <g>
            {[-1, 1].map((s) => <circle key={s} cx={cx + s * (hr - 4)} cy={top - 4} r={9} fill={F('body')} stroke={OUTLINE} strokeWidth={1.3} />)}
            <circle cx={cx} cy={cy - 4} r={hr + 3} fill={F('body')} stroke={shade(a.outfitColor, -0.4)} strokeWidth={2.4} strokeDasharray="2 1.6" />
            {[-1, 1].map((s) => (
              <g key={`e${s}`}>
                <circle cx={cx + s * 10} cy={top - 6} r={7} fill={WHITE} stroke={OUTLINE} strokeWidth={1} />
                <circle cx={cx + s * 10 + 2} cy={top - 4} r={3.2} fill={INK} className="chibi-googly" />
              </g>
            ))}
          </g>
        );
      default:
        return null;
    }
  })();
  const hoodRim = costume && !back ? (
    a.outfit === 'chicken' ? <path d={`M${cx - 6} ${top + 3} L${cx} ${top - 6} L${cx + 6} ${top + 3} Z`} fill="#f3a12b" stroke={OUTLINE} strokeWidth={1} /> : null
  ) : null;

  // ---------- hair ----------
  const H = F('hair');
  const hairLine = { stroke: OUTLINE, strokeWidth: 1.3 } as const;
  const cap = `M${cx - rx - 2} ${cy - 2} Q${cx - rx - 5} ${top - 8} ${cx} ${top - 9} Q${cx + rx + 5} ${top - 8} ${cx + rx + 2} ${cy - 2} Q${cx + rx * 0.8} ${top + ry * 0.35} ${cx + rx * 0.2} ${top + ry * 0.32} Q${cx - rx * 0.1} ${top + ry * 0.48} ${cx - rx * 0.45} ${top + ry * 0.3} Q${cx - rx * 0.85} ${top + ry * 0.4} ${cx - rx - 2} ${cy - 2} Z`;
  const hairBack = (() => {
    if (costume) return null;
    switch (a.hairStyle) {
      case 'long':
        return <path d={`M${cx - rx - 6} ${cy - 8} Q${cx - rx - 10} ${top - 6} ${cx} ${top - 10} Q${cx + rx + 10} ${top - 6} ${cx + rx + 6} ${cy - 8} L${cx + rx + 6} ${cy + ry + 14} Q${cx} ${cy + ry + 6} ${cx - rx - 6} ${cy + ry + 14} Z`} fill={H} {...hairLine} />;
      case 'afro':
        return <circle cx={cx} cy={cy - ry * 0.3} r={rx + 15} fill={H} {...hairLine} />;
      case 'wild':
        return (
          <g fill={H} {...hairLine}>
            {Array.from({ length: 11 }, (_, i) => {
              const t = Math.PI * (0.85 + (i / 10) * 1.3);
              return <circle key={i} cx={cx + Math.cos(t) * (rx + 10)} cy={cy - 6 + Math.sin(t) * (ry + 12)} r={11 + (i % 3) * 2} />;
            })}
          </g>
        );
      case 'bun':
        return <circle cx={cx} cy={top - 8} r={12} fill={H} {...hairLine} />;
      case 'braids':
        return (
          <g fill={H} {...hairLine}>
            {[-1, 1].map((s) => Array.from({ length: 4 }, (_, i) => <ellipse key={`${s}${i}`} cx={cx + s * (rx + 2)} cy={cy + i * 9 - 2} rx={5.4} ry={5.6} />))}
          </g>
        );
      case 'pigtails':
        return <g fill={H} {...hairLine}>{[-1, 1].map((s) => <ellipse key={s} cx={cx + s * (rx + 12)} cy={cy - ry * 0.2} rx={10} ry={13} transform={`rotate(${s * 25} ${cx + s * (rx + 12)} ${cy - ry * 0.2})`} />)}</g>;
      case 'mullet':
        return <path d={`M${cx - rx - 2} ${cy - 4} L${cx - rx - 4} ${cy + ry + 10} Q${cx} ${cy + ry + 2} ${cx + rx + 4} ${cy + ry + 10} L${cx + rx + 2} ${cy - 4} Z`} fill={H} {...hairLine} />;
      default:
        return null;
    }
  })();
  const hairFront = (() => {
    if (costume) return null;
    const gloss = <path d={`M${cx - rx * 0.6} ${top + 2} Q${cx - rx * 0.1} ${top - 6} ${cx + rx * 0.4} ${top + 1}`} stroke="#fff" strokeOpacity={0.4} strokeWidth={2.6} fill="none" strokeLinecap="round" />;
    switch (a.hairStyle) {
      case 'bald':
        return <ellipse cx={cx - rx * 0.35} cy={top + 9} rx={8} ry={4.5} fill="#fff" opacity={0.3} />;
      case 'buzz':
        return <path d={`M${cx - rx + 1} ${cy - 8} Q${cx - rx - 1} ${top - 2} ${cx} ${top - 3} Q${cx + rx + 1} ${top - 2} ${cx + rx - 1} ${cy - 8} Q${cx} ${top + 10} ${cx - rx + 1} ${cy - 8} Z`} fill={H} opacity={0.8} />;
      case 'curly':
        return (
          <g fill={H} {...hairLine}>
            {Array.from({ length: 10 }, (_, i) => {
              const t = Math.PI * (0.95 + (i / 9) * 1.1);
              return <circle key={i} cx={cx + Math.cos(t) * rx * 0.96} cy={cy - 6 + Math.sin(t) * ry * 0.96} r={8.5} />;
            })}
          </g>
        );
      case 'spiky':
        return (
          <g>
            <path d={`M${cx - rx - 2} ${cy - 4} ${Array.from({ length: 7 }, (_, i) => {
              const x0 = cx - rx + ((i + 0.5) / 7) * rx * 2;
              const x1 = cx - rx + ((i + 1) / 7) * rx * 2;
              return `L${x0} ${top - 14 - (i % 2) * 6} L${x1} ${top + 6}`;
            }).join(' ')} L${cx + rx + 2} ${cy - 4} Q${cx} ${top + 12} ${cx - rx - 2} ${cy - 4} Z`} fill={H} {...hairLine} />
            {gloss}
          </g>
        );
      case 'mohawk':
        return (
          <g>
            <path d={`M${cx - rx + 2} ${cy - 6} Q${cx} ${top + 4} ${cx + rx - 2} ${cy - 6}`} fill="none" stroke={shade(a.skin, -0.12)} strokeWidth={0} />
            <path d={`M${cx - 6} ${top + 4} ${Array.from({ length: 5 }, (_, i) => `L${cx - 6 + i * 3} ${top - 20 - (i === 2 ? 4 : 0)} L${cx - 4.5 + i * 3} ${top + 2}`).join(' ')} L${cx + 7} ${top + 6} Z`} fill={H} {...hairLine} />
          </g>
        );
      case 'messy':
        return (
          <g>
            <path d={cap} fill={H} {...hairLine} />
            {[-0.7, -0.3, 0.1, 0.5, 0.8].map((t, i) => <path key={i} d={`M${cx + rx * t} ${top - 4} l${i % 2 ? 6 : -6} ${-8 - (i % 3) * 3} l${i % 2 ? -1 : 3} 9`} fill={H} {...hairLine} />)}
            {gloss}
          </g>
        );
      case 'bowl':
        return (
          <g>
            <path d={`M${cx - rx - 3} ${eyeY - er * 1.5} Q${cx - rx - 4} ${top - 10} ${cx} ${top - 10} Q${cx + rx + 4} ${top - 10} ${cx + rx + 3} ${eyeY - er * 1.5} Z`} fill={H} {...hairLine} />
            {gloss}
          </g>
        );
      case 'pompadour':
        return (
          <g>
            <path d={cap} fill={H} {...hairLine} />
            <path d={`M${cx - rx * 0.7} ${top + 4} Q${cx - rx * 0.6} ${top - 22} ${cx + rx * 0.4} ${top - 20} Q${cx + rx * 1.1} ${top - 14} ${cx + rx * 0.6} ${top + 4} Z`} fill={H} {...hairLine} />
            {gloss}
          </g>
        );
      case 'afro':
      case 'wild':
        return <path d={cap} fill={H} opacity={0.65} />;
      default: // short, long, bun, braids, pigtails, mullet
        return (
          <g>
            <path d={cap} fill={H} {...hairLine} />
            {gloss}
          </g>
        );
    }
  })();
  const hairBackView = !costume && a.hairStyle !== 'bald' ? (
    <path d={`M${cx - rx - 2} ${cy + ry * 0.2} Q${cx - rx - 4} ${top - 8} ${cx} ${top - 9} Q${cx + rx + 4} ${top - 8} ${cx + rx + 2} ${cy + ry * 0.2} Q${cx} ${cy + ry * (a.hairStyle === 'buzz' ? 0.4 : 0.75)} ${cx - rx - 2} ${cy + ry * 0.2} Z`} fill={H} {...hairLine} opacity={a.hairStyle === 'buzz' ? 0.8 : 1} />
  ) : null;

  // ---------- face ----------
  const eyeBox = (s: number) => ({ x: cx + s * eyeDx, y: eyeY });
  const openEye = (x: number, y: number, r: number, look: 'center' | 'side' | 'small' = 'center') => {
    const ix = look === 'side' ? r * 0.35 : 0;
    const irisR = look === 'small' ? r * 0.45 : r * 0.78;
    return (
      <g>
        <ellipse cx={x} cy={y} rx={r} ry={r * 1.15} fill={WHITE} stroke={INK} strokeWidth={1.3} />
        <g className="chibi-look">
          <circle cx={x + ix} cy={y + r * 0.1} r={irisR} fill={F('iris')} />
          <circle cx={x + ix} cy={y + r * 0.15} r={irisR * 0.48} fill={INK} />
          <circle cx={x + ix - irisR * 0.38} cy={y - irisR * 0.3} r={irisR * 0.34} fill="#fff" />
          <circle cx={x + ix + irisR * 0.35} cy={y + irisR * 0.42} r={irisR * 0.15} fill="#fff" opacity={0.85} />
        </g>
        {look === 'side' && <path d={`M${x - r * 1.05} ${y - r * 0.55} Q${x} ${y - r * 0.85} ${x + r * 1.05} ${y - r * 0.55} L${x + r} ${y - r * 1.2} L${x - r} ${y - r * 1.2} Z`} fill={F('skin')} />}
        <path d={`M${x - r * 1.05} ${y - r * 0.35} Q${x} ${y - r * 1.45} ${x + r * 1.05} ${y - r * 0.35}`} stroke={INK} strokeWidth={2.2} fill="none" strokeLinecap="round" />
      </g>
    );
  };
  const eyes = [-1, 1].map((s) => {
    const { x, y } = eyeBox(s);
    const r = er;
    switch (eyesStyle) {
      case 'dots':
        return (
          <g key={s}>
            <ellipse cx={x} cy={y} rx={r * 0.42} ry={r * 0.62} fill={INK} />
            <circle cx={x - r * 0.12} cy={y - r * 0.25} r={r * 0.15} fill="#fff" />
          </g>
        );
      case 'tiny':
        return <circle key={s} cx={x} cy={y} r={r * 0.22} fill={INK} />;
      case 'happy':
        return <path key={s} d={`M${x - r} ${y + r * 0.3} Q${x} ${y - r * 1.1} ${x + r} ${y + r * 0.3}`} stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />;
      case 'wink':
        return s < 0 ? <g key={s}>{openEye(x, y, r)}</g> : <path key={s} d={`M${x - r} ${y + r * 0.1} Q${x} ${y - r * 0.9} ${x + r} ${y + r * 0.1}`} stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />;
      case 'wide':
        return <g key={s}>{openEye(x, y, r * 1.15, 'small')}</g>;
      case 'side':
        return <g key={s}>{openEye(x, y, r, 'side')}</g>;
      case 'sleepy':
        return (
          <g key={s}>
            <ellipse cx={x} cy={y + r * 0.3} rx={r} ry={r * 0.7} fill={WHITE} stroke={INK} strokeWidth={1.2} />
            <circle cx={x} cy={y + r * 0.45} r={r * 0.5} fill={F('iris')} />
            <path d={`M${x - r * 1.1} ${y + r * 0.15} Q${x} ${y - r * 0.9} ${x + r * 1.1} ${y + r * 0.15} Z`} fill={skinD} />
            <path d={`M${x - r * 1.1} ${y + r * 0.15} L${x + r * 1.1} ${y + r * 0.15}`} stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
          </g>
        );
      case 'lashes':
        return (
          <g key={s}>
            {openEye(x, y, r)}
            {[0, 1, 2].map((i) => <path key={i} d={`M${x + s * (r * 0.45 + i * r * 0.28)} ${y - r * 1.05 + i * r * 0.22} l${s * r * 0.45} ${-r * 0.4}`} stroke={INK} strokeWidth={1.6} strokeLinecap="round" />)}
          </g>
        );
      case 'star':
        return (
          <g key={s}>
            <ellipse cx={x} cy={y} rx={r} ry={r * 1.15} fill={WHITE} stroke={INK} strokeWidth={1.3} />
            <path d={`M${x} ${y - r * 0.8} L${x + r * 0.24} ${y - r * 0.25} L${x + r * 0.8} ${y - r * 0.2} L${x + r * 0.36} ${y + r * 0.15} L${x + r * 0.5} ${y + r * 0.75} L${x} ${y + r * 0.42} L${x - r * 0.5} ${y + r * 0.75} L${x - r * 0.36} ${y + r * 0.15} L${x - r * 0.8} ${y - r * 0.2} L${x - r * 0.24} ${y - r * 0.25} Z`} fill={GOLD} stroke="#b07a10" strokeWidth={0.6} />
          </g>
        );
      case 'dizzy':
        return <path key={s} d={`M${x} ${y} m0 0 a1.5 1.5 0 1 1 3 0 a3 3 0 1 1 -6 0 a4.5 4.5 0 1 1 9 0 a6 6 0 1 1 -12 0`} stroke={INK} strokeWidth={1.6} fill="none" transform={`scale(${r / 7.5}) translate(${x * (7.5 / r - 1)} ${y * (7.5 / r - 1)})`} />;
      case 'cry':
        return (
          <g key={s}>
            {openEye(x, y, r)}
            <ellipse cx={x} cy={y + r * 0.6} rx={r * 0.9} ry={r * 0.5} fill="#8fd3ff" opacity={0.55} />
          </g>
        );
      case 'x':
        return <path key={s} d={`M${x - r * 0.6} ${y - r * 0.6} l${r * 1.2} ${r * 1.2} m0 ${-r * 1.2} l${-r * 1.2} ${r * 1.2}`} stroke={INK} strokeWidth={2.4} strokeLinecap="round" />;
      default: // anime
        return <g key={s}>{openEye(x, y, r)}</g>;
    }
  });
  const blinkable = ['anime', 'lashes', 'wide', 'side', 'dots', 'star', 'cry'].includes(eyesStyle as string);
  const lids = blinkable && anim ? (
    <g className="chibi-blink">
      {[-1, 1].map((s) => <ellipse key={s} cx={cx + s * eyeDx} cy={eyeY - er * 0.1} rx={er * 1.22} ry={er * 1.35} fill={F('skin')} />)}
      {[-1, 1].map((s) => <path key={`l${s}`} d={`M${cx + s * eyeDx - er} ${eyeY + er * 0.3} Q${cx + s * eyeDx} ${eyeY + er * 0.9} ${cx + s * eyeDx + er} ${eyeY + er * 0.3}`} stroke={INK} strokeWidth={2} fill="none" strokeLinecap="round" />)}
    </g>
  ) : null;

  const browColor = a.hairStyle === 'bald' || costume ? skinDD : hairD;
  const brows = (() => {
    if (browStyle === 'none') return null;
    if (browStyle === 'unibrow') {
      return <path d={`M${cx - eyeDx - er * 1.1} ${browY + 1} Q${cx - eyeDx * 0.4} ${browY - 5} ${cx} ${browY} Q${cx + eyeDx * 0.4} ${browY - 5} ${cx + eyeDx + er * 1.1} ${browY + 1}`} stroke={browColor} strokeWidth={5} strokeLinecap="round" fill="none" />;
    }
    return [-1, 1].map((s) => {
      const x = cx + s * eyeDx;
      const bw = er * 1.05;
      const d =
        browStyle === 'raised' ? `M${x - bw} ${browY + 1} Q${x} ${browY - 6} ${x + bw} ${browY + 1}`
        : browStyle === 'angry' ? `M${x - bw * s} ${browY - 4} L${x + bw * s} ${browY + 3}`
        : browStyle === 'worried' ? `M${x - bw * s} ${browY + 3} L${x + bw * s} ${browY - 4}`
        : `M${x - bw} ${browY} Q${x} ${browY - 2} ${x + bw} ${browY}`;
      return <path key={s} d={d} stroke={browColor} strokeWidth={browStyle === 'bushy' ? 5.4 : 3.2} strokeLinecap="round" fill="none" />;
    });
  })();

  const nose = (() => {
    switch (a.nose) {
      case 'long':
        return <path d={`M${cx - 1} ${noseY - 8} Q${cx + 9} ${noseY + 3} ${cx + 1} ${noseY + 4} Q${cx - 3} ${noseY + 4} ${cx - 3} ${noseY + 1}`} fill={F('skin')} stroke={skinDD} strokeWidth={1.3} />;
      case 'wide':
        return <ellipse cx={cx} cy={noseY + 1} rx={6} ry={3.6} fill={skinD} />;
      case 'pointy':
        return <path d={`M${cx} ${noseY - 4} L${cx + 3.5} ${noseY + 3} L${cx - 1.5} ${noseY + 3}`} fill={skinD} />;
      case 'tiny':
        return <ellipse cx={cx} cy={noseY} rx={1.6} ry={1.1} fill={skinDD} />;
      case 'clown':
        return (
          <g>
            <circle cx={cx} cy={noseY} r={6} fill="#e3343f" stroke={OUTLINE} strokeWidth={1} />
            <circle cx={cx - 2} cy={noseY - 2} r={1.8} fill="#fff" opacity={0.7} />
          </g>
        );
      default:
        return <ellipse cx={cx} cy={noseY} rx={3} ry={2.2} fill={skinD} />;
    }
  })();

  const mw = 8.5 + 2 * k;
  const mouth = (() => {
    const lip = { stroke: INK, strokeWidth: 2.3, fill: 'none', strokeLinecap: 'round' as const };
    switch (mouthStyle) {
      case 'smile':
        return <path d={`M${cx - mw * 0.8} ${mouthY - 1} Q${cx} ${mouthY + 6} ${cx + mw * 0.8} ${mouthY - 1}`} {...lip} />;
      case 'smirk':
        return <path d={`M${cx - mw * 0.6} ${mouthY + 1} Q${cx + 2} ${mouthY + 4} ${cx + mw * 0.8} ${mouthY - 4}`} {...lip} />;
      case 'flat':
        return <path d={`M${cx - mw * 0.5} ${mouthY + 1} H${cx + mw * 0.5}`} {...lip} />;
      case 'frown':
        return <path d={`M${cx - mw * 0.7} ${mouthY + 3} Q${cx} ${mouthY - 4} ${cx + mw * 0.7} ${mouthY + 3}`} {...lip} />;
      case 'cat':
        return <path d={`M${cx - mw * 0.6} ${mouthY} q${mw * 0.3} 3.6 ${mw * 0.6} 0 q${mw * 0.3} 3.6 ${mw * 0.6} 0`} {...lip} />;
      case 'wobbly':
        return <path d={`M${cx - mw * 0.7} ${mouthY + 2} q${mw * 0.23} -3 ${mw * 0.35} 0 t${mw * 0.35} 0 t${mw * 0.35} 0 t${mw * 0.35} 0`} {...lip} />;
      case 'o':
        return <ellipse cx={cx} cy={mouthY + 1} rx={3} ry={3.8} fill="#5a1d2a" stroke={INK} strokeWidth={1.5} />;
      case 'open':
        return (
          <g>
            <path d={`M${cx - mw * 0.6} ${mouthY - 2} Q${cx} ${mouthY - 3} ${cx + mw * 0.6} ${mouthY - 2} Q${cx + mw * 0.5} ${mouthY + 9} ${cx} ${mouthY + 9} Q${cx - mw * 0.5} ${mouthY + 9} ${cx - mw * 0.6} ${mouthY - 2} Z`} fill="#5a1d2a" stroke={INK} strokeWidth={1.6} />
            <ellipse cx={cx} cy={mouthY + 6} rx={mw * 0.32} ry={2.2} fill="#e86b7a" />
          </g>
        );
      case 'tongue':
        return (
          <g>
            <path d={`M${cx - mw * 0.75} ${mouthY - 1} Q${cx} ${mouthY + 6} ${cx + mw * 0.75} ${mouthY - 1}`} {...lip} />
            <path d={`M${cx + 0.5} ${mouthY + 2} q0 9 5 9 q5 0 4 -9 Z`} fill="#ec6b82" stroke={INK} strokeWidth={1.3} />
            <path d={`M${cx + 5} ${mouthY + 4} v4`} stroke="#c44863" strokeWidth={0.9} />
          </g>
        );
      case 'teeth':
        return (
          <g>
            <path d={`M${cx - mw} ${mouthY - 3} Q${cx} ${mouthY + 10} ${cx + mw} ${mouthY - 3} Z`} fill="#5a1d2a" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
            {[-0.7, -0.35, 0, 0.3, 0.62].map((t, i) => <rect key={i} x={cx + t * mw - 1.6} y={mouthY - 2.6 + (i % 2) * 1.2} width={3.2 - (i === 2 ? 1 : 0)} height={3.4 + (i % 3)} rx={0.6} fill={i === 3 ? '#f2dc87' : WHITE} />)}
          </g>
        );
      case 'buck':
        return (
          <g>
            <path d={`M${cx - mw * 0.7} ${mouthY - 1} Q${cx} ${mouthY + 6} ${cx + mw * 0.7} ${mouthY - 1}`} {...lip} />
            <rect x={cx - 3.4} y={mouthY + 0.6} width={3.2} height={5} rx={0.8} fill={WHITE} stroke={INK} strokeWidth={0.9} />
            <rect x={cx + 0.2} y={mouthY + 0.6} width={3.2} height={5} rx={0.8} fill={WHITE} stroke={INK} strokeWidth={0.9} />
          </g>
        );
      case 'huge':
        return (
          <g>
            <path d={`M${cx - mw * 1.35} ${mouthY - 4} Q${cx} ${mouthY + 18} ${cx + mw * 1.35} ${mouthY - 4} Z`} fill="#5a1d2a" stroke={INK} strokeWidth={1.7} strokeLinejoin="round" />
            <path d={`M${cx - mw * 1.2} ${mouthY - 3} H${cx + mw * 1.2} L${cx + mw * 1.05} ${mouthY + 1} H${cx - mw * 1.05} Z`} fill={WHITE} />
            <ellipse cx={cx} cy={mouthY + 8} rx={mw * 0.5} ry={2.4} fill="#e86b7a" />
          </g>
        );
      default: // grin
        return (
          <g>
            <path d={`M${cx - mw} ${mouthY - 3} Q${cx} ${mouthY + 10} ${cx + mw} ${mouthY - 3} Z`} fill="#5a1d2a" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
            <path d={`M${cx - mw + 2} ${mouthY - 2} H${cx + mw - 2} L${cx + mw - 4} ${mouthY + 1} H${cx - mw + 4} Z`} fill={WHITE} />
          </g>
        );
    }
  })();

  const facialHair = (() => {
    const fill = { fill: H, stroke: OUTLINE, strokeWidth: 0.9 };
    switch (a.facialHair) {
      case 'stache':
        return <path d={`M${cx - 10} ${mouthY - 3} Q${cx - 5} ${noseY + 2} ${cx} ${mouthY - 5} Q${cx + 5} ${noseY + 2} ${cx + 10} ${mouthY - 3} Q${cx} ${mouthY - 1} ${cx - 10} ${mouthY - 3} Z`} {...fill} />;
      case 'handlebar':
        return <path d={`M${cx - 15} ${mouthY - 7} q-2 4 2 5 Q${cx - 6} ${mouthY - 1} ${cx} ${mouthY - 4} Q${cx + 6} ${mouthY - 1} ${cx + 13} ${mouthY - 2} q4 -1 2 -5 q-2 3 -5 2 Q${cx + 5} ${noseY + 2} ${cx} ${mouthY - 5} Q${cx - 5} ${noseY + 2} ${cx - 10} ${mouthY - 5} q-3 1 -5 -2 Z`} {...fill} />;
      case 'fake':
        return (
          <g>
            <path d={`M${cx - rx + 4} ${mouthY - 6} L${cx - 9} ${mouthY - 4} M${cx + 9} ${mouthY - 4} L${cx + rx - 4} ${mouthY - 6}`} stroke="#ddd" strokeWidth={0.8} />
            <path d={`M${cx - 11} ${mouthY - 3} Q${cx - 6} ${noseY} ${cx} ${mouthY - 5} Q${cx + 6} ${noseY} ${cx + 11} ${mouthY - 3} Q${cx} ${mouthY + 1} ${cx - 11} ${mouthY - 3} Z`} fill="#2a1b12" stroke={OUTLINE} strokeWidth={0.9} transform={`rotate(-8 ${cx} ${mouthY - 3})`} />
          </g>
        );
      case 'beard':
        return <path d={`M${cx - rx + 2} ${cy + 2} Q${cx - rx + 4} ${cy + ry + 8} ${cx} ${cy + ry + 10} Q${cx + rx - 4} ${cy + ry + 8} ${cx + rx - 2} ${cy + 2} Q${cx + rx * 0.6} ${mouthY + 10} ${cx} ${mouthY + 8} Q${cx - rx * 0.6} ${mouthY + 10} ${cx - rx + 2} ${cy + 2} Z M${cx - mw - 2} ${mouthY - 4} Q${cx} ${mouthY - 9} ${cx + mw + 2} ${mouthY - 4} Q${cx} ${mouthY - 6} ${cx - mw - 2} ${mouthY - 4} Z`} fill={H} fillRule="evenodd" stroke={OUTLINE} strokeWidth={0.9} />;
      case 'goatee':
        return <path d={`M${cx - 6} ${mouthY + 6} Q${cx} ${mouthY + 19} ${cx + 6} ${mouthY + 6} Q${cx} ${mouthY + 9} ${cx - 6} ${mouthY + 6} Z`} {...fill} />;
      case 'stubble':
        return <path d={`M${cx - rx * 0.75} ${cy + ry * 0.3} Q${cx} ${cy + ry + 6} ${cx + rx * 0.75} ${cy + ry * 0.3}`} stroke={a.hair} strokeOpacity={0.45} strokeWidth={9} strokeDasharray="0.8 1.6" fill="none" />;
      case 'chops':
        return <g>{[-1, 1].map((s) => <path key={s} d={`M${cx + s * (rx - 1)} ${cy - 6} L${cx + s * (rx - 1)} ${cy + ry * 0.55} Q${cx + s * (rx - 9)} ${cy + ry * 0.5} ${cx + s * (rx - 7)} ${cy - 6} Z`} {...fill} />)}</g>;
      default:
        return null;
    }
  })();

  const glasses = (() => {
    const r = er + 3.4;
    const frame = { stroke: INK, strokeWidth: 2, fill: 'rgba(255,255,255,.14)' };
    switch (a.glasses) {
      case 'round':
        return <g {...frame}>{[-1, 1].map((s) => <circle key={s} cx={cx + s * eyeDx} cy={eyeY} r={r} />)}<path d={`M${cx - eyeDx + r} ${eyeY} H${cx + eyeDx - r}`} /></g>;
      case 'square':
        return <g {...frame}>{[-1, 1].map((s) => <rect key={s} x={cx + s * eyeDx - r} y={eyeY - r * 0.8} width={r * 2} height={r * 1.6} rx={2.4} />)}<path d={`M${cx - eyeDx + r} ${eyeY} H${cx + eyeDx - r}`} /></g>;
      case 'shades':
        return (
          <g>
            {[-1, 1].map((s) => <rect key={s} x={cx + s * eyeDx - r - 1} y={eyeY - r * 0.75} width={r * 2 + 2} height={r * 1.4} rx={4.5} fill={INK} />)}
            <rect x={cx - eyeDx + r} y={eyeY - 2} width={(eyeDx - r) * 2} height={3} fill={INK} />
            {[-1, 1].map((s) => <path key={`g${s}`} d={`M${cx + s * eyeDx - r * 0.6} ${eyeY - r * 0.4} l${r * 0.5} 0`} stroke="#fff" strokeOpacity={0.6} strokeWidth={1.6} strokeLinecap="round" />)}
          </g>
        );
      case 'tiny':
        return (
          <g>
            {[-1, 1].map((s) => <ellipse key={s} cx={cx + s * eyeDx * 0.75} cy={noseY - 3} rx={3.4} ry={2.4} fill={INK} />)}
            <path d={`M${cx - eyeDx * 0.75 + 3.4} ${noseY - 3} H${cx + eyeDx * 0.75 - 3.4}`} stroke={INK} strokeWidth={1} />
          </g>
        );
      case 'huge':
        return <g stroke={INK} strokeWidth={2.6} fill="rgba(255,255,255,.18)">{[-1, 1].map((s) => <circle key={s} cx={cx + s * (eyeDx + 3)} cy={eyeY + 1} r={r * 1.75} />)}</g>;
      case 'star':
        return (
          <g>
            {[-1, 1].map((s) => {
              const x = cx + s * eyeDx, y = eyeY, R = r * 1.25;
              const pts = Array.from({ length: 10 }, (_, i) => {
                const t = -Math.PI / 2 + (i * Math.PI) / 5;
                const rr = i % 2 ? R * 0.5 : R;
                return `${x + Math.cos(t) * rr},${y + Math.sin(t) * rr}`;
              }).join(' ');
              return <polygon key={s} points={pts} fill="rgba(255,79,163,.35)" stroke="#ff4fa3" strokeWidth={2} strokeLinejoin="round" />;
            })}
          </g>
        );
      case 'monocle':
        return (
          <g>
            <circle cx={cx + eyeDx} cy={eyeY} r={r} fill="rgba(255,255,255,.14)" stroke={GOLD} strokeWidth={2} />
            <path d={`M${cx + eyeDx + r * 0.7} ${eyeY + r * 0.7} Q${cx + rx + 2} ${cy + ry * 0.6} ${cx + rx - 2} ${cy + ry + 8}`} stroke={GOLD} strokeWidth={0.9} fill="none" />
          </g>
        );
      default:
        return null;
    }
  })();

  const cheeks = (
    <g>
      {a.blush && [-1, 1].map((s) => <ellipse key={s} cx={cx + s * (eyeDx + er * 0.4)} cy={eyeY + er * 1.45} rx={er * 0.75} ry={er * 0.42} fill="#ff6f91" opacity={0.42} />)}
      {a.freckles && [-1, 1].map((s) => [0, 1, 2, 3].map((i) => <circle key={`${s}${i}`} cx={cx + s * (eyeDx - er * 0.5 + (i % 2) * er * 0.6 + (i > 1 ? er * 0.3 : 0))} cy={eyeY + er * 1.35 + (i > 1 ? 2.4 : 0)} r={0.9} fill={skinDD} opacity={0.8} />))}
    </g>
  );

  // ---------- headwear ----------
  const hatColor = jerseyOn ? j.primary : a.outfitColor;
  const hatTrim = jerseyOn ? j.secondary : WHITE;
  const headwear = (() => {
    const t = top - (a.hairStyle === 'afro' || a.hairStyle === 'wild' ? 10 : 2) - (costume ? 8 : 0);
    switch (a.headwear) {
      case 'cap':
        return (
          <g>
            <path d={`M${cx - rx - 2} ${t + ry * 0.42} Q${cx - rx} ${t - 13} ${cx} ${t - 14} Q${cx + rx} ${t - 13} ${cx + rx + 2} ${t + ry * 0.42} Z`} fill={hatColor} stroke={OUTLINE} strokeWidth={1.3} />
            <path d={`M${cx - rx * 0.95} ${t + ry * 0.36} Q${cx} ${t + ry * 0.62} ${cx + rx * 0.95} ${t + ry * 0.36} Q${cx} ${t + ry * 0.5} ${cx - rx * 0.95} ${t + ry * 0.36} Z`} fill={shade(hatColor, -0.3)} stroke={OUTLINE} strokeWidth={1.1} />
            <circle cx={cx} cy={t - 13} r={2.6} fill={hatTrim} />
            {jerseyOn && j.abbr && <text x={cx} y={t + 6} textAnchor="middle" fontSize={7} fontWeight={900} fontFamily={FONT} fill={hatTrim}>{j.abbr.slice(0, 3).toUpperCase()}</text>}
            <path d={`M${cx - rx * 0.5} ${t - 6} Q${cx - rx * 0.2} ${t - 11} ${cx + rx * 0.1} ${t - 11}`} stroke="#fff" strokeOpacity={0.35} strokeWidth={2} fill="none" strokeLinecap="round" />
          </g>
        );
      case 'backcap':
        return (
          <g>
            <path d={`M${cx - rx * 0.3} ${t - 10} Q${cx - rx - 14} ${t - 14} ${cx - rx - 18} ${t - 4} Q${cx - rx * 0.6} ${t - 4} ${cx - rx * 0.1} ${t - 4} Z`} fill={shade(hatColor, -0.3)} stroke={OUTLINE} strokeWidth={1.1} />
            <path d={`M${cx - rx - 2} ${t + ry * 0.42} Q${cx - rx} ${t - 13} ${cx} ${t - 14} Q${cx + rx} ${t - 13} ${cx + rx + 2} ${t + ry * 0.42} Z`} fill={hatColor} stroke={OUTLINE} strokeWidth={1.3} />
            <path d={`M${cx - 6} ${t + ry * 0.2} q6 -8 12 0`} fill="none" stroke={shade(hatColor, -0.4)} strokeWidth={1.4} />
          </g>
        );
      case 'beanie':
        return (
          <g>
            <circle cx={cx} cy={t - 16} r={6} fill={hatTrim} stroke={OUTLINE} strokeWidth={1} />
            <path d={`M${cx - rx - 2} ${t + ry * 0.35} Q${cx - rx} ${t - 14} ${cx} ${t - 14} Q${cx + rx} ${t - 14} ${cx + rx + 2} ${t + ry * 0.35} Z`} fill={hatColor} stroke={OUTLINE} strokeWidth={1.3} />
            <rect x={cx - rx - 3} y={t + ry * 0.22} width={rx * 2 + 6} height={9} rx={4} fill={shade(hatColor, -0.15)} stroke={OUTLINE} strokeWidth={1.1} />
            {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${cx - rx + i * (rx / 4)} ${t + ry * 0.22 + 1} v7`} stroke={shade(hatColor, -0.35)} strokeWidth={0.8} />)}
          </g>
        );
      case 'headband':
        return <rect x={cx - rx - 1} y={browY - 11} width={rx * 2 + 2} height={7} rx={3} fill={hatTrim} stroke={hatColor} strokeWidth={1.6} />;
      case 'cowboy':
        return (
          <g>
            <ellipse cx={cx} cy={t + 4} rx={rx + 22} ry={8} fill="#8a5a2e" stroke={OUTLINE} strokeWidth={1.3} />
            <path d={`M${cx - rx * 0.7} ${t + 4} Q${cx - rx * 0.8} ${t - 22} ${cx - 4} ${t - 18} Q${cx} ${t - 14} ${cx + 4} ${t - 18} Q${cx + rx * 0.8} ${t - 22} ${cx + rx * 0.7} ${t + 4} Z`} fill="#a26a36" stroke={OUTLINE} strokeWidth={1.3} />
            <rect x={cx - rx * 0.72} y={t - 2} width={rx * 1.44} height={4} fill="#3b2515" />
          </g>
        );
      case 'crown':
        return (
          <g>
            <path d={`M${cx - 18} ${t + 4} L${cx - 21} ${t - 18} L${cx - 9} ${t - 7} L${cx} ${t - 23} L${cx + 9} ${t - 7} L${cx + 21} ${t - 18} L${cx + 18} ${t + 4} Z`} fill={F('gold')} stroke="#8a5d06" strokeWidth={1.3} strokeLinejoin="round" />
            {[-12, 0, 12].map((d, i) => <circle key={i} cx={cx + d} cy={t - 1} r={2.4} fill={['#e3343f', '#3b8bff', '#36c97a'][i]} />)}
          </g>
        );
      case 'viking':
        return (
          <g>
            {[-1, 1].map((s) => <path key={s} d={`M${cx + s * (rx - 2)} ${t + 4} Q${cx + s * (rx + 18)} ${t} ${cx + s * (rx + 14)} ${t - 22} Q${cx + s * (rx + 8)} ${t - 6} ${cx + s * (rx - 6)} ${t - 4} Z`} fill="#f1ead8" stroke={OUTLINE} strokeWidth={1.2} />)}
            <path d={`M${cx - rx - 2} ${t + ry * 0.4} Q${cx - rx} ${t - 14} ${cx} ${t - 14} Q${cx + rx} ${t - 14} ${cx + rx + 2} ${t + ry * 0.4} Z`} fill="#9aa1ad" stroke={OUTLINE} strokeWidth={1.3} />
            <rect x={cx - rx - 2} y={t + ry * 0.28} width={rx * 2 + 4} height={6} fill="#7c838f" stroke={OUTLINE} strokeWidth={1} />
            <path d={`M${cx} ${t - 13} V${t + ry * 0.28}`} stroke="#7c838f" strokeWidth={4} />
          </g>
        );
      case 'wizard':
        return (
          <g>
            <ellipse cx={cx} cy={t + 4} rx={rx + 12} ry={6} fill="#4a2c8f" stroke={OUTLINE} strokeWidth={1.2} />
            <path d={`M${cx - rx * 0.8} ${t + 4} Q${cx - 6} ${t - 30} ${cx + 14} ${t - 44} Q${cx + 4} ${t - 26} ${cx + rx * 0.8} ${t + 4} Z`} fill="#5b37b0" stroke={OUTLINE} strokeWidth={1.3} />
            {[[cx - 6, t - 8], [cx + 6, t - 20], [cx - 1, t - 30]].map(([x, y], i) => <text key={i} x={x} y={y} fontSize={6} fill={GOLD}>★</text>)}
          </g>
        );
      case 'catears':
      case 'bunnyears': {
        const bunny = a.headwear === 'bunnyears';
        const earC = costume ? costumeColor : a.hairStyle === 'bald' ? a.skin : a.hair;
        return (
          <g>
            {[-1, 1].map((s) =>
              bunny ? (
                <g key={s}>
                  <ellipse cx={cx + s * rx * 0.45} cy={t - 20} rx={7} ry={20} fill="#f5f1ec" stroke={OUTLINE} strokeWidth={1.2} transform={`rotate(${s * 10} ${cx + s * rx * 0.45} ${t - 4})`} />
                  <ellipse cx={cx + s * rx * 0.45} cy={t - 20} rx={3.4} ry={14} fill="#f7a8bd" transform={`rotate(${s * 10} ${cx + s * rx * 0.45} ${t - 4})`} />
                </g>
              ) : (
                <g key={s}>
                  <path d={`M${cx + s * rx * 0.25} ${t + 2} L${cx + s * rx * 0.8} ${t - 18} L${cx + s * rx * 0.95} ${t + 8} Z`} fill={earC} stroke={OUTLINE} strokeWidth={1.2} />
                  <path d={`M${cx + s * rx * 0.42} ${t + 2} L${cx + s * rx * 0.78} ${t - 10} L${cx + s * rx * 0.84} ${t + 5} Z`} fill="#f7a8bd" />
                </g>
              ),
            )}
          </g>
        );
      }
      case 'cone':
        return (
          <g transform={`rotate(-8 ${cx} ${t})`}>
            <path d={`M${cx - 16} ${t + 4} L${cx - 3} ${t - 34} H${cx + 3} L${cx + 16} ${t + 4} Z`} fill="#ff7a1f" stroke={OUTLINE} strokeWidth={1.3} />
            <path d={`M${cx - 10} ${t - 12} H${cx + 10} L${cx + 8.5} ${t - 18} H${cx - 8.5} Z M${cx - 13.5} ${t - 3} H${cx + 13.5} L${cx + 12} ${t - 8} H${cx - 12} Z`} fill={WHITE} />
            <rect x={cx - 20} y={t + 2} width={40} height={5} rx={1.5} fill="#e5600e" stroke={OUTLINE} strokeWidth={1.1} />
          </g>
        );
      case 'tophat':
        return (
          <g>
            <ellipse cx={cx} cy={t + 3} rx={rx * 0.9} ry={5} fill="#1d1b22" stroke={OUTLINE} strokeWidth={1.2} />
            <rect x={cx - rx * 0.55} y={t - 28} width={rx * 1.1} height={31} rx={3} fill="#2a2731" stroke={OUTLINE} strokeWidth={1.3} />
            <rect x={cx - rx * 0.55} y={t - 6} width={rx * 1.1} height={5} fill="#c23b46" />
          </g>
        );
      case 'propeller':
        return (
          <g>
            <path d={`M${cx - rx} ${t + ry * 0.35} Q${cx - rx} ${t - 13} ${cx} ${t - 13} Q${cx + rx} ${t - 13} ${cx + rx} ${t + ry * 0.35} Z`} fill="#e3343f" stroke={OUTLINE} strokeWidth={1.3} />
            <path d={`M${cx - rx * 0.33} ${t - 11} Q${cx - rx * 0.4} ${t + 4} ${cx - rx * 0.33} ${t + ry * 0.35} M${cx + rx * 0.33} ${t - 11} Q${cx + rx * 0.4} ${t + 4} ${cx + rx * 0.33} ${t + ry * 0.35}`} stroke="#f0c43a" strokeWidth={5} fill="none" />
            <path d={`M${cx} ${t - 13} V${t - 19}`} stroke={INK} strokeWidth={1.6} />
            <g className="chibi-propeller" style={{ transformOrigin: `${cx}px ${t - 20}px` }}>
              <ellipse cx={cx - 9} cy={t - 20} rx={9} ry={2.6} fill="#3b8bff" stroke={OUTLINE} strokeWidth={0.9} />
              <ellipse cx={cx + 9} cy={t - 20} rx={9} ry={2.6} fill="#36c97a" stroke={OUTLINE} strokeWidth={0.9} />
            </g>
          </g>
        );
      case 'chef':
        return (
          <g>
            <rect x={cx - rx * 0.75} y={t - 6} width={rx * 1.5} height={12} rx={2} fill={WHITE} stroke={OUTLINE} strokeWidth={1.2} />
            {[-1, 0, 1].map((s) => <circle key={s} cx={cx + s * rx * 0.45} cy={t - 14 - (s === 0 ? 5 : 0)} r={11} fill={WHITE} stroke={OUTLINE} strokeWidth={1.2} />)}
          </g>
        );
      case 'party':
        return (
          <g transform={`rotate(12 ${cx} ${t})`}>
            <path d={`M${cx - 12} ${t + 2} L${cx} ${t - 32} L${cx + 12} ${t + 2} Z`} fill="#8f5cf0" stroke={OUTLINE} strokeWidth={1.2} />
            <path d={`M${cx - 8} ${t - 8} L${cx + 9} ${t - 2} M${cx - 4} ${t - 18} L${cx + 5} ${t - 14}`} stroke="#ffd23a" strokeWidth={3} />
            <circle cx={cx} cy={t - 33} r={4} fill="#ff4fa3" />
          </g>
        );
      default:
        return null;
    }
  })();

  // ---------- neck & chest extras ----------
  const chest = (
    <g>
      {extras.has('scarf') && (
        <g>
          <path d={`M${cx - 13} ${shoulderY - 6} Q${cx} ${shoulderY + 2} ${cx + 13} ${shoulderY - 6} L${cx + 13} ${shoulderY - 1} Q${cx} ${shoulderY + 7} ${cx - 13} ${shoulderY - 1} Z`} fill="#e3343f" stroke={OUTLINE} strokeWidth={1.1} />
          <path d={`M${cx + 6} ${shoulderY} l3 16 h6 l-3 -17 Z`} fill="#c42a35" stroke={OUTLINE} strokeWidth={1} />
        </g>
      )}
      {extras.has('chain') && <path d={`M${cx - 10} ${shoulderY - 3} Q${cx} ${shoulderY + 14} ${cx + 10} ${shoulderY - 3}`} stroke="#d4d8de" strokeWidth={2} strokeDasharray="2 1" fill="none" />}
      {extras.has('necklace') && <g>{Array.from({ length: 9 }, (_, i) => { const t = Math.PI * (0.15 + (i / 8) * 0.7); return <circle key={i} cx={cx - Math.cos(t) * 11} cy={shoulderY - 3 + Math.sin(t) * 11} r={1.6} fill="#f6f1e6" stroke="#b9b1a0" strokeWidth={0.4} />; })}</g>}
      {extras.has('goldchain') && (
        <g>
          <path d={`M${cx - 14} ${shoulderY - 4} Q${cx} ${shoulderY + 24} ${cx + 14} ${shoulderY - 4}`} stroke={F('gold')} strokeWidth={4.4} strokeDasharray="4 1.4" fill="none" />
          <circle cx={cx} cy={shoulderY + 16} r={8} fill={F('gold')} stroke="#8a5d06" strokeWidth={1.2} />
          <text x={cx} y={shoulderY + 20} textAnchor="middle" fontSize={11} fontWeight={900} fontFamily={FONT} fill="#8a5d06">$</text>
        </g>
      )}
      {extras.has('medal') && (
        <g>
          <path d={`M${cx - 7} ${shoulderY - 5} L${cx - 2} ${shoulderY + 14} M${cx + 7} ${shoulderY - 5} L${cx + 2} ${shoulderY + 14}`} stroke="#3b6fd8" strokeWidth={3.4} />
          <circle cx={cx} cy={shoulderY + 18} r={5.6} fill={F('gold')} stroke="#8a5d06" strokeWidth={1} />
          <text x={cx} y={shoulderY + 21} textAnchor="middle" fontSize={7} fontWeight={900} fontFamily={FONT} fill="#8a5d06">1</text>
        </g>
      )}
      {extras.has('whistle') && (
        <g>
          <path d={`M${cx - 8} ${shoulderY - 4} Q${cx - 4} ${shoulderY + 12} ${cx + 3} ${shoulderY + 12} M${cx + 8} ${shoulderY - 4} Q${cx + 6} ${shoulderY + 8} ${cx + 3} ${shoulderY + 12}`} stroke="#e3343f" strokeWidth={1.2} fill="none" />
          <rect x={cx + 1} y={shoulderY + 11} width={9} height={5} rx={2.4} fill="#c9cdd3" stroke={OUTLINE} strokeWidth={0.9} />
        </g>
      )}
      {extras.has('backpack') && [-1, 1].map((s) => <path key={s} d={`M${cx + s * (sw - 7)} ${shoulderY - 4} Q${cx + s * (sw - 4)} ${shoulderY + 12} ${cx + s * (sw - 2)} ${shoulderY + 22}`} stroke="#c63a52" strokeWidth={3.4} fill="none" />)}
    </g>
  );
  const held = (
    <g>
      {extras.has('plunger') && !extras.has('arms') && (
        <g transform={`rotate(-22 ${cx + sw + 6} ${shoulderY + 26})`}>
          <rect x={cx + sw + 4.6} y={shoulderY - 6} width={3} height={34} rx={1.2} fill="#c79a5c" stroke={OUTLINE} strokeWidth={0.8} />
          <path d={`M${cx + sw - 2} ${shoulderY - 4} Q${cx + sw + 6} ${shoulderY - 18} ${cx + sw + 14} ${shoulderY - 4} Z`} fill="#d1323f" stroke={OUTLINE} strokeWidth={1.1} />
        </g>
      )}
      {extras.has('foamfinger') && !extras.has('arms') && (
        <g transform={`rotate(-10 ${cx - sw - 6} ${shoulderY + 26})`}>
          <path d={`M${cx - sw - 16} ${shoulderY + 30} V${shoulderY + 6} Q${cx - sw - 16} ${shoulderY + 2} ${cx - sw - 6} ${shoulderY + 3} V${shoulderY - 18} Q${cx - sw - 6} ${shoulderY - 24} ${cx - sw} ${shoulderY - 18} V${shoulderY + 30} Z`} fill="#8f5cf0" stroke={OUTLINE} strokeWidth={1.2} />
          <text x={cx - sw - 9} y={shoulderY + 22} textAnchor="middle" fontSize={8} fontWeight={900} fontFamily={FONT} fill={WHITE}>#1</text>
        </g>
      )}
    </g>
  );
  const earsExtras = (
    <g>
      {extras.has('earrings') && [-1, 1].map((s) => <circle key={s} cx={cx + s * (rx - 1)} cy={cy + 10} r={2.6} fill="none" stroke={GOLD} strokeWidth={1.4} />)}
      {extras.has('headphones') && (
        <g>
          <path d={`M${cx - rx - 2} ${cy} Q${cx - rx - 4} ${top - 12} ${cx} ${top - 13} Q${cx + rx + 4} ${top - 12} ${cx + rx + 2} ${cy}`} stroke="#2a2731" strokeWidth={4} fill="none" />
          {[-1, 1].map((s) => <rect key={s} x={cx + s * (rx + 1) - 5} y={cy - 7} width={10} height={15} rx={4.5} fill="#e3343f" stroke={OUTLINE} strokeWidth={1.2} />)}
        </g>
      )}
    </g>
  );

  // ---------- reaction effects ----------
  const effects = (() => {
    switch (fx) {
      case 'sweat':
        return <path className="chibi-fx" d={`M${cx + rx - 2} ${top + 10} q-5 8 0 10 q5 -2 0 -10 Z`} fill="#8fd3ff" stroke="#3c8cc8" strokeWidth={0.8} />;
      case 'tears':
        return <g className="chibi-fx">{[-1, 1].map((s) => <path key={s} d={`M${cx + s * eyeDx} ${eyeY + er} q${s * 4} 14 ${s * 1} 24`} stroke="#8fd3ff" strokeWidth={4} fill="none" strokeLinecap="round" opacity={0.9} />)}</g>;
      case 'vein':
        return <path className="chibi-fx" d={`M${cx + rx * 0.5} ${top + 6} l4 4 m0 -6 l-4 4 m8 -2 l-4 4 m0 -6 l4 4`} stroke="#e3343f" strokeWidth={2} strokeLinecap="round" />;
      case 'question':
        return <text className="chibi-fx" x={cx + rx + 4} y={top + 6} fontSize={20} fontWeight={900} fontFamily={FONT} fill="#ffd23a" stroke={INK} strokeWidth={1} paintOrder="stroke">?</text>;
      case 'bang':
        return <text className="chibi-fx" x={cx + rx + 4} y={top + 6} fontSize={22} fontWeight={900} fontFamily={FONT} fill="#ff4f5a" stroke={INK} strokeWidth={1} paintOrder="stroke">!</text>;
      case 'zzz':
        return <text className="chibi-fx" x={cx + rx} y={top + 4} fontSize={12} fontWeight={900} fontFamily={FONT} fill="#c9b6ff">z<tspan fontSize={15} dy={-5}>Z</tspan></text>;
      case 'sparkle':
        return <g className="chibi-fx" fill={GOLD}>{[[cx - rx - 6, top + 4, 5], [cx + rx + 6, top + 12, 4], [cx + rx - 2, top - 6, 3]].map(([x, y, r], i) => <path key={i} d={`M${x} ${y - r} L${x + r * 0.3} ${y - r * 0.3} L${x + r} ${y} L${x + r * 0.3} ${y + r * 0.3} L${x} ${y + r} L${x - r * 0.3} ${y + r * 0.3} L${x - r} ${y} L${x - r * 0.3} ${y - r * 0.3} Z`} />)}</g>;
      case 'stars':
        return <g className="chibi-fx chibi-orbit" style={{ transformOrigin: `${cx}px ${top - 2}px` }}>{[0, 1, 2].map((i) => <text key={i} x={cx + Math.cos((i * 2 * Math.PI) / 3) * (rx * 0.7)} y={top - 2 + Math.sin((i * 2 * Math.PI) / 3) * 5} fontSize={9} fill={GOLD} textAnchor="middle">★</text>)}</g>;
      default:
        return null;
    }
  })();

  // ---------- assemble ----------
  const headGroup: ReactNode = back ? (
    <g className="chibi-head">
      {[-1, 1].map((s) => <ellipse key={s} cx={cx + s * (rx - 1)} cy={cy + 4} rx={5.5} ry={7} fill={F('skin')} stroke={OUTLINE} strokeWidth={1.2} />)}
      {hood}
      {!costume && <path d={headPath} fill={F('skin')} stroke={OUTLINE} strokeWidth={1.5} />}
      {hairBack}
      {hairBackView}
      {headwear}
    </g>
  ) : (
    <g className="chibi-head">
      {hairBack}
      {hood}
      {!costume && [-1, 1].map((s) => <ellipse key={s} cx={cx + s * (rx - 1)} cy={cy + 4} rx={5.5} ry={7} fill={F('skin')} stroke={OUTLINE} strokeWidth={1.2} />)}
      <path d={headPath} fill={F('skin')} stroke={OUTLINE} strokeWidth={1.5} />
      {/* soft top light + chin occlusion: the "vinyl" read */}
      <path d={headPath} fill={F('gloss')} opacity={0.35} transform={`translate(0 ${-ry * 0.05}) scale(1 0.6)`} style={{ transformOrigin: `${cx}px ${top}px` }} />
      {a.facialHair === 'beard' || a.facialHair === 'stubble' || a.facialHair === 'chops' ? facialHair : null}
      {cheeks}
      {brows}
      {eyes}
      {lids}
      {nose}
      {mouth}
      {a.facialHair !== 'beard' && a.facialHair !== 'stubble' && a.facialHair !== 'chops' ? facialHair : null}
      {glasses}
      {hairFront}
      {hoodRim}
      {earsExtras}
      {headwear}
      {effects}
    </g>
  );

  const figure = (
    <g className="chibi-figure">
      {backLayer}
      {legs}
      {back ? null : arms}
      {torso}
      {back ? arms : null}
      {!back && chest}
      {!back && held}
      {back && (extras.has('cape') || a.outfit === 'superhero') && (
        <path d={`M${cx - sw + 2} ${shoulderY - 2} Q${cx - sw - 12} ${footY - 4} ${cx - sw - 8} ${footY + 2} Q${cx} ${footY + 8} ${cx + sw + 8} ${footY + 2} Q${cx + sw + 12} ${footY - 4} ${cx + sw - 2} ${shoulderY - 2} Z`} fill={a.outfit === 'superhero' ? '#d83a4a' : shade(a.outfitColor, -0.1)} stroke={OUTLINE} strokeWidth={1.3} />
      )}
      {headGroup}
    </g>
  );

  const vb = (() => {
    if (crop === 'head') {
      const s = Math.max(rx, ry) * 2 + 22;
      return `${cx - s / 2} ${cy - s / 2 - 3} ${s} ${s}`;
    }
    return '-14 -34 148 202';
  })();
  const seed = hash(`${a.skin}${a.hair}${a.jersey.number}${a.hairStyle}`);
  const style = { display: 'block', overflow: 'visible', ['--chibi-delay' as string]: `${-(seed % 5000)}ms` } as CSSProperties;
  return (
    <svg
      viewBox={vb}
      width={size}
      height={size}
      role="img"
      aria-label={title ?? 'Player character'}
      className={`hs-chibi${anim === 'full' ? ' is-idle' : anim === 'blink' ? ' is-blinking' : ''} p-${a.personality ?? 'chill'}${mood !== 'neutral' ? ` m-${mood}` : ''}`}
      style={style}
    >
      {defs}
      {crop !== 'head' && shadow}
      {crop === 'head' ? headGroup : figure}
    </svg>
  );
});

/** Back-compat name: every screen that drew a Caricature now draws a Chibi. */
export const Caricature = Chibi;
