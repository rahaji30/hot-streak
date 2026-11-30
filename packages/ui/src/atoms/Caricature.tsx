// Parametric SVG caricature. Everything is drawn from AvatarParams (no photo is ever stored).
// `exaggerate` grows the head and the most distinctive features, caricature-style.
import { memo } from 'react';
import type { AvatarParams } from '@hs/protocol';

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (amt < 0 ? c * amt : (255 - c) * amt))));
  const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const INK = '#1a1410';

export const Caricature = memo(function Caricature({ a, crop = 'bust', size, title }: { a: AvatarParams; crop?: 'bust' | 'head'; size?: number; title?: string }) {
  const e = a.exaggerate;
  const cx = 60, cy = 60;
  const base = { round: [34, 35], oval: [30, 38], square: [32, 36], long: [27, 41] }[a.faceShape];
  const k = 1 + 0.16 * e;
  const rx = base[0] * k, ry = base[1] * k;
  const top = cy - ry;
  const skinDark = shade(a.skin, -0.18);
  const hairDark = shade(a.hair, -0.25);
  const eyeScale = 1 + 0.45 * e;
  const noseScale = 1 + 0.7 * e;
  const mouthScale = 1 + 0.35 * e;
  const eyeY = cy - 2, eyeDx = 12 + 2 * e;
  const browY = eyeY - 10 - 2 * e;
  const noseY = cy + 9;
  const mouthY = cy + 21 + 2 * e;
  const vb = crop === 'head' ? '6 4 108 108' : '0 0 120 140';

  const head =
    a.faceShape === 'square' ? (
      <rect x={cx - rx} y={cy - ry} width={rx * 2} height={ry * 2} rx={rx * 0.55} fill={a.skin} />
    ) : (
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={a.skin} />
    );

  // Hair behind the head (long styles, afro, bun)
  const hairBack = (() => {
    switch (a.hairStyle) {
      case 'long':
        return <path d={`M${cx - rx - 5} ${cy - 6} Q${cx - rx - 8} ${top - 4} ${cx} ${top - 8} Q${cx + rx + 8} ${top - 4} ${cx + rx + 5} ${cy - 6} L${cx + rx + 4} ${cy + ry + 10} Q${cx} ${cy + ry + 4} ${cx - rx - 4} ${cy + ry + 10} Z`} fill={a.hair} />;
      case 'afro':
        return <circle cx={cx} cy={cy - ry * 0.35} r={rx + 16} fill={a.hair} />;
      case 'bun':
        return <circle cx={cx} cy={top - 6} r={13} fill={a.hair} />;
      default:
        return null;
    }
  })();

  // Hair on top of the head
  const cap = `M${cx - rx - 1} ${cy - 4} Q${cx - rx - 3} ${top - 6} ${cx} ${top - 7} Q${cx + rx + 3} ${top - 6} ${cx + rx + 1} ${cy - 4} Q${cx + rx * 0.5} ${top + ry * 0.28} ${cx} ${top + ry * 0.3} Q${cx - rx * 0.6} ${top + ry * 0.25} ${cx - rx - 1} ${cy - 4} Z`;
  const hairTop = (() => {
    switch (a.hairStyle) {
      case 'short':
      case 'long':
      case 'bun':
        return <path d={cap} fill={a.hair} />;
      case 'buzz':
        return <path d={`M${cx - rx + 2} ${cy - 10} Q${cx - rx} ${top - 2} ${cx} ${top - 3} Q${cx + rx} ${top - 2} ${cx + rx - 2} ${cy - 10} Q${cx} ${top + 8} ${cx - rx + 2} ${cy - 10} Z`} fill={a.hair} opacity={0.85} />;
      case 'curly':
        return (
          <g fill={a.hair}>
            {Array.from({ length: 9 }, (_, i) => {
              const t = Math.PI * (0.95 + (i / 8) * 1.1);
              return <circle key={i} cx={cx + Math.cos(t) * rx * 0.95} cy={cy - 6 + Math.sin(t) * ry * 0.95} r={9} />;
            })}
          </g>
        );
      case 'spiky':
        return (
          <path
            d={`M${cx - rx} ${cy - 6} ${Array.from({ length: 7 }, (_, i) => {
              const x0 = cx - rx + ((i + 0.5) / 7) * rx * 2;
              const x1 = cx - rx + ((i + 1) / 7) * rx * 2;
              return `L${x0} ${top - 12 - (i % 2) * 4} L${x1} ${top + 8}`;
            }).join(' ')} L${cx + rx} ${cy - 6} Q${cx} ${top + 10} ${cx - rx} ${cy - 6} Z`}
            fill={a.hair}
          />
        );
      case 'afro':
        return <path d={cap} fill={hairDark} opacity={0.35} />;
      default:
        return <ellipse cx={cx - rx * 0.35} cy={top + 10} rx={7} ry={4} fill="#fff" opacity={0.25} />; // bald shine
    }
  })();

  const eyes = [-1, 1].map((s) => {
    const x = cx + s * eyeDx;
    const r = 3.4 * eyeScale;
    switch (a.eyes) {
      case 'happy':
        return <path key={s} d={`M${x - r * 1.3} ${eyeY + 1} Q${x} ${eyeY - r * 1.6} ${x + r * 1.3} ${eyeY + 1}`} stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" />;
      case 'wide':
        return (
          <g key={s}>
            <circle cx={x} cy={eyeY} r={r * 1.8} fill="#fff" stroke={INK} strokeWidth={1.2} />
            <circle cx={x + s * 0.6} cy={eyeY + 0.5} r={r * 0.9} fill={INK} />
          </g>
        );
      case 'sleepy':
        return (
          <g key={s}>
            <path d={`M${x - r * 1.4} ${eyeY} Q${x} ${eyeY + r * 1.3} ${x + r * 1.4} ${eyeY}`} fill={INK} />
            <line x1={x - r * 1.5} y1={eyeY} x2={x + r * 1.5} y2={eyeY} stroke={INK} strokeWidth={2} strokeLinecap="round" />
          </g>
        );
      default:
        return <circle key={s} cx={x} cy={eyeY} r={r} fill={INK} />;
    }
  });

  const brows = [-1, 1].map((s) => {
    const x = cx + s * eyeDx;
    const w = 7 + 2 * e;
    const d =
      a.brows === 'raised'
        ? `M${x - w} ${browY + 2} Q${x} ${browY - 5} ${x + w} ${browY + 2}`
        : a.brows === 'angry'
          ? `M${x - w * s} ${browY - 3} L${x + w * s} ${browY + 3}`
          : `M${x - w} ${browY} L${x + w} ${browY}`;
    return <path key={s} d={d} stroke={a.hairStyle === 'bald' ? skinDark : hairDark} strokeWidth={3.2} strokeLinecap="round" fill="none" />;
  });

  const nose =
    a.nose === 'long' ? (
      <path d={`M${cx} ${noseY - 9 * noseScale} Q${cx + 5 * noseScale} ${noseY + 2} ${cx + 1} ${noseY + 5 * noseScale} Q${cx - 3} ${noseY + 5 * noseScale} ${cx - 4} ${noseY + 2}`} stroke={skinDark} strokeWidth={2.2} fill="none" strokeLinecap="round" />
    ) : a.nose === 'wide' ? (
      <ellipse cx={cx} cy={noseY + 1} rx={6.5 * noseScale} ry={4 * noseScale} fill={skinDark} />
    ) : (
      <ellipse cx={cx} cy={noseY} rx={3.4 * noseScale} ry={3 * noseScale} fill={skinDark} />
    );

  const mw = 11 * mouthScale;
  const mouth = (() => {
    switch (a.mouth) {
      case 'smile':
        return <path d={`M${cx - mw} ${mouthY - 2} Q${cx} ${mouthY + 8} ${cx + mw} ${mouthY - 2}`} stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />;
      case 'smirk':
        return <path d={`M${cx - mw * 0.8} ${mouthY + 1} Q${cx + 2} ${mouthY + 5} ${cx + mw} ${mouthY - 4}`} stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />;
      case 'open':
        return <ellipse cx={cx} cy={mouthY + 1} rx={mw * 0.6} ry={6 * mouthScale} fill="#5a1d1d" stroke={INK} strokeWidth={1.5} />;
      default:
        return (
          <g>
            <path d={`M${cx - mw} ${mouthY - 3} Q${cx} ${mouthY + 11} ${cx + mw} ${mouthY - 3} Z`} fill="#5a1d1d" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
            <path d={`M${cx - mw + 2} ${mouthY - 2} L${cx + mw - 2} ${mouthY - 2} L${cx + mw - 4} ${mouthY + 1} L${cx - mw + 4} ${mouthY + 1} Z`} fill="#fff" />
          </g>
        );
    }
  })();

  const facialHair = (() => {
    switch (a.facialHair) {
      case 'stache':
        return <path d={`M${cx - 12} ${mouthY - 5} Q${cx - 6} ${noseY + 3} ${cx} ${mouthY - 7} Q${cx + 6} ${noseY + 3} ${cx + 12} ${mouthY - 5} Q${cx} ${mouthY - 3} ${cx - 12} ${mouthY - 5} Z`} fill={a.hair} />;
      case 'beard':
        return <path d={`M${cx - rx + 2} ${cy + 4} Q${cx - rx + 4} ${cy + ry + 6} ${cx} ${cy + ry + 8} Q${cx + rx - 4} ${cy + ry + 6} ${cx + rx - 2} ${cy + 4} Q${cx + rx * 0.6} ${mouthY + 12} ${cx} ${mouthY + 10} Q${cx - rx * 0.6} ${mouthY + 12} ${cx - rx + 2} ${cy + 4} Z M${cx - mw - 2} ${mouthY - 5} Q${cx} ${mouthY - 10} ${cx + mw + 2} ${mouthY - 5} Q${cx} ${mouthY - 7} ${cx - mw - 2} ${mouthY - 5} Z`} fill={a.hair} fillRule="evenodd" />;
      case 'goatee':
        return <path d={`M${cx - 7} ${mouthY + 7} Q${cx} ${mouthY + 22} ${cx + 7} ${mouthY + 7} Q${cx} ${mouthY + 11} ${cx - 7} ${mouthY + 7} Z`} fill={a.hair} />;
      default:
        return null;
    }
  })();

  const glasses = (() => {
    const r = 8 + 1.5 * e;
    switch (a.glasses) {
      case 'round':
        return (
          <g stroke={INK} strokeWidth={2} fill="#ffffff22">
            <circle cx={cx - eyeDx} cy={eyeY} r={r} />
            <circle cx={cx + eyeDx} cy={eyeY} r={r} />
            <path d={`M${cx - eyeDx + r} ${eyeY} L${cx + eyeDx - r} ${eyeY}`} />
          </g>
        );
      case 'square':
        return (
          <g stroke={INK} strokeWidth={2} fill="#ffffff22">
            <rect x={cx - eyeDx - r} y={eyeY - r * 0.75} width={r * 2} height={r * 1.5} rx={2} />
            <rect x={cx + eyeDx - r} y={eyeY - r * 0.75} width={r * 2} height={r * 1.5} rx={2} />
            <path d={`M${cx - eyeDx + r} ${eyeY} L${cx + eyeDx - r} ${eyeY}`} />
          </g>
        );
      case 'shades':
        return (
          <g fill={INK}>
            <rect x={cx - eyeDx - r - 1} y={eyeY - r * 0.7} width={r * 2 + 2} height={r * 1.3} rx={4} />
            <rect x={cx + eyeDx - r - 1} y={eyeY - r * 0.7} width={r * 2 + 2} height={r * 1.3} rx={4} />
            <rect x={cx - eyeDx + r} y={eyeY - 2} width={(eyeDx - r) * 2} height={3} />
          </g>
        );
      default:
        return null;
    }
  })();

  const accessory = (() => {
    switch (a.accessory) {
      case 'cap':
        return (
          <g>
            <path d={`M${cx - rx - 2} ${top + ry * 0.45} Q${cx - rx} ${top - 10} ${cx} ${top - 11} Q${cx + rx} ${top - 10} ${cx + rx + 2} ${top + ry * 0.45} Z`} fill={a.jersey.primary} />
            <path d={`M${cx + rx * 0.1} ${top + ry * 0.42} Q${cx + rx + 14} ${top + ry * 0.38} ${cx + rx + 22} ${top + ry * 0.55} L${cx + rx * 0.1} ${top + ry * 0.55} Z`} fill={shade(a.jersey.primary, -0.25)} />
            <circle cx={cx} cy={top - 10} r={3} fill={a.jersey.secondary} />
          </g>
        );
      case 'headband':
        return <rect x={cx - rx - 1} y={browY - 12} width={rx * 2 + 2} height={7} rx={3} fill={a.jersey.secondary} stroke={a.jersey.primary} strokeWidth={1.5} />;
      case 'crown':
        return <path d={`M${cx - 18} ${top + 2} L${cx - 20} ${top - 18} L${cx - 9} ${top - 8} L${cx} ${top - 22} L${cx + 9} ${top - 8} L${cx + 20} ${top - 18} L${cx + 18} ${top + 2} Z`} fill="#ffc61a" stroke="#b88700" strokeWidth={1.5} />;
      default:
        return null;
    }
  })();

  const j = a.jersey;
  return (
    <svg viewBox={vb} width={size} height={size} role="img" aria-label={title ?? 'Player avatar'} style={{ display: 'block', overflow: 'visible' }}>
      {crop === 'bust' && (
        <g>
          <path d="M8 140 Q10 110 40 103 L80 103 Q110 110 112 140 Z" fill={j.primary} />
          <path d="M46 103 L60 118 L74 103" fill="none" stroke={j.secondary} strokeWidth={4} strokeLinejoin="round" />
          {j.number > 0 && (
            <text x={60} y={136} textAnchor="middle" fontSize={17} fontWeight={900} fontFamily="system-ui, sans-serif" fill={j.secondary}>
              {j.number}
            </text>
          )}
          {j.abbr && (
            <text x={88} y={121} textAnchor="middle" fontSize={7} fontWeight={800} fontFamily="system-ui, sans-serif" fill={j.secondary}>
              {j.abbr.slice(0, 4)}
            </text>
          )}
        </g>
      )}
      <rect x={cx - 8} y={cy + ry - 10} width={16} height={crop === 'bust' ? 108 - (cy + ry - 10) + 4 : 14} fill={skinDark} />
      {hairBack}
      <circle cx={cx - rx + 1} cy={cy + 2} r={6.5} fill={skinDark} />
      <circle cx={cx + rx - 1} cy={cy + 2} r={6.5} fill={skinDark} />
      {head}
      {facialHair && a.facialHair === 'beard' ? facialHair : null}
      {hairTop}
      {brows}
      {eyes}
      {glasses}
      {nose}
      {mouth}
      {facialHair && a.facialHair !== 'beard' ? facialHair : null}
      {accessory}
    </svg>
  );
});
