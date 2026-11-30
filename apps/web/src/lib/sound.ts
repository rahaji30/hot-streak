// Tiny synthesized sound effects (no audio files). Browsers only allow audio after a tap,
// so the TV starts muted and the host turns sound on.
type Fx = 'flip' | 'move' | 'fall' | 'crash' | 'dq' | 'finish' | 'fold' | 'bell' | 'win' | 'tick';

let ctx: AudioContext | null = null;
let enabled = false;

export function setSound(on: boolean) {
  enabled = on;
  if (on && !ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      enabled = false;
    }
  }
  if (on) ctx?.resume().catch(() => {});
  return enabled;
}
export const soundOn = () => enabled;

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'triangle', gain = 0.12, slideTo?: number) {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(start: number, dur: number, gain = 0.18) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(g).connect(ctx.destination);
  src.start(ctx.currentTime + start);
}

export function play(fx: Fx) {
  if (!enabled || !ctx) return;
  switch (fx) {
    case 'flip': noise(0, 0.06, 0.08); tone(1200, 0, 0.05, 'square', 0.03); break;
    case 'move': tone(520, 0, 0.08); tone(780, 0.07, 0.08); break;
    case 'fall': tone(500, 0, 0.35, 'sawtooth', 0.06, 120); break;
    case 'crash': noise(0, 0.25, 0.25); tone(140, 0, 0.2, 'square', 0.08); break;
    case 'dq': tone(220, 0, 0.18, 'square', 0.08); tone(165, 0.2, 0.35, 'square', 0.08); break;
    case 'finish': [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.12)); break;
    case 'fold': tone(300, 0, 0.5, 'sine', 0.12, 80); noise(0.05, 0.3, 0.08); break;
    case 'bell': tone(1318, 0, 0.6, 'sine', 0.12); tone(1760, 0.02, 0.5, 'sine', 0.06); break;
    case 'win': [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.08, 0.3, 'triangle', 0.1)); break;
    case 'tick': tone(900, 0, 0.04, 'square', 0.03); break;
  }
}
