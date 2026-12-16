// The character component every screen uses. Draws a real 3D model (three.js / WebGL):
//  - full-body + animated → a live view you can drag to spin (builder, TV lineup, champion, your racer);
//  - heads and still crops → a cached 3D render as an image (leaderboards, avatar discs, lists).
// Devices without WebGL fall back to the flat SVG chibi so the game still works everywhere.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { AvatarParams, Mood } from '@hs/protocol';
import { ChibiFlat, PERSONALITY_FACE, type ChibiProps } from './ChibiFlat';
import { createLiveView, renderStill, webglAvailable, type LiveView } from '../three/stage';

export { PERSONALITY_FACE };
export type { ChibiProps };

function seedOf(a: AvatarParams) {
  let h = 7;
  for (const c of `${a.skin}${a.hair}${a.jersey.number}${a.hairStyle}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

const Live = memo(function Live({ a, mood, view, name, title, crop }: { a: AvatarParams; mood: Mood; view: 'front' | 'back'; name: string; title?: string; crop: 'full' | 'head' }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef<LiveView | null>(null);
  useEffect(() => {
    live.current = createLiveView(ref.current!, crop, seedOf(a));
    return () => live.current?.destroy();
  }, [crop]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = JSON.stringify(a);
  useEffect(() => {
    live.current?.set(a, mood, name);
  }, [key, mood, name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    live.current?.turn(view === 'back');
  }, [view]);
  // drag (mouse or finger) to spin the character
  const drag = useRef<number | null>(null);
  return (
    <canvas
      ref={ref}
      className="hs-chibi3d"
      role="img"
      aria-label={title ?? 'Player character. Drag to turn around.'}
      style={{ width: '100%', height: '100%', display: 'block', touchAction: 'pan-y', cursor: 'grab' }}
      onPointerDown={(e) => {
        drag.current = e.clientX;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current === null) return;
        live.current?.spin((e.clientX - drag.current) * 0.012);
        drag.current = e.clientX;
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    />
  );
});

const Still = memo(function Still({ a, mood, crop, px, title }: { a: AvatarParams; mood: Mood; crop: 'full' | 'head'; px: number; title?: string }) {
  const key = JSON.stringify(a);
  const src = useMemo(() => renderStill(a, mood, crop, px), [key, mood, crop, px]); // eslint-disable-line react-hooks/exhaustive-deps
  return <img src={src} alt={title ?? 'Player character'} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />;
});

export const Chibi = memo(function Chibi(props: ChibiProps) {
  const { a, crop = 'full', size, title, mood = 'neutral', animate, view = 'front', name = '' } = props;
  const [gl] = useState(() => typeof document !== 'undefined' && webglAvailable());
  if (!gl) return <ChibiFlat {...props} />;
  const c = crop === 'head' ? 'head' : 'full';
  const isLive = c === 'full' && animate !== false;
  const box = size ? { width: size, height: size } : { width: '100%', height: '100%' };
  return (
    <div style={{ ...box, position: 'relative' }}>
      {isLive ? (
        <Live a={a} mood={mood} view={view} name={name} title={title} crop={c} />
      ) : (
        <Still a={a} mood={mood} crop={c} px={c === 'head' ? Math.max(96, Math.min(256, (size ?? 96) * 2)) : 280} title={title} />
      )}
    </div>
  );
});

/** Back-compat name: every screen that drew a Caricature now draws a 3D Chibi. */
export const Caricature = Chibi;
