// Atoms. Every style comes from semantic tokens (--hs-*) via ui.css.
import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import QR from 'qrcode';
import type { AvatarParams, Mood } from '@hs/protocol';
import { Caricature, Chibi, PERSONALITY_FACE } from './Chibi';
export { Caricature, Chibi, PERSONALITY_FACE };

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------- Button ----------
export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'phone' | 'sm' | 'tv';
  block?: boolean;
  loading?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'phone', block, loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cx('hs-btn', `hs-btn--${variant}`, `hs-btn--${size}`, block && 'hs-btn--block', loading && 'is-loading', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {children}
    </button>
  );
});

// ---------- IconButton ----------
export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: ButtonVariant;
}
export function IconButton({ label, variant = 'ghost', className, children, ...rest }: IconButtonProps) {
  return (
    <button className={cx('hs-iconbtn', `hs-btn--${variant}`, className)} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

// ---------- Text / Heading ----------
type Scale = 'phone' | 'tv';
export function Text({ as: Tag = 'p', tone = 'primary', size = 'body', scale = 'phone', className, ...rest }: HTMLAttributes<HTMLElement> & {
  as?: 'p' | 'span' | 'div' | 'label';
  tone?: 'primary' | 'secondary' | 'muted' | 'accent';
  size?: 'body' | 'label';
  scale?: Scale;
}) {
  return <Tag className={cx('hs-text', `hs-text--${tone}`, `hs-text--${scale}-${size}`, className)} {...rest} />;
}

export function Heading({ level = 2, size = 'title', scale = 'phone', className, ...rest }: HTMLAttributes<HTMLHeadingElement> & {
  level?: 1 | 2 | 3;
  size?: 'title' | 'hero';
  scale?: Scale;
}) {
  const Tag = `h${level}` as const;
  return <Tag className={cx('hs-heading', `hs-heading--${scale}-${size}`, className)} {...rest} />;
}

// ---------- Badge / Chip ----------
export type StatusTone = 'neutral' | 'online' | 'away' | 'win' | 'loss' | 'dq' | 'live' | 'locked';
export function Badge({ tone = 'neutral', className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: StatusTone }) {
  return <span className={cx('hs-badge', `hs-badge--${tone}`, className)} {...rest} />;
}

export function Chip({ selected, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return <button className={cx('hs-chip', selected && 'is-selected', className)} aria-pressed={selected} {...rest} />;
}

// ---------- Avatar ----------
// Phase 1: initials on a seat-colored jersey disc. Phase 2 swaps in the caricature SVG via `src`.
export function Avatar({ name, seat = 0, size = 56, src, away, className, avatar, mood }: {
  name: string;
  seat?: number;
  size?: number;
  src?: string;
  away?: boolean;
  className?: string;
  /** Character parameters. Falls back to initials. */
  avatar?: AvatarParams | null;
  /** Reaction face (race events, results). */
  mood?: Mood;
}) {
  // First letter/number of the first two words; emoji and symbols are skipped.
  const initials = name
    .split(/\s+/)
    .map((w) => w.match(/[\p{L}\p{N}]/u)?.[0] ?? '')
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span
      className={cx('hs-avatar', away && 'is-away', className)}
      style={{ width: size, height: size, ['--seat' as string]: `var(--hs-player-seat-${(seat % 8) + 1})`, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {avatar ? <Chibi a={avatar} crop="head" mood={mood} animate={size >= 40 ? 'blink' : false} /> : src ? <img src={src} alt="" /> : initials || '?'}
    </span>
  );
}

// ---------- PointValue (coin) ----------
export function PointValue({ value, delta, size = 'phone' }: { value: number; delta?: boolean; size?: Scale }) {
  const sign = delta && value > 0 ? '+' : '';
  const tone = delta ? (value > 0 ? 'win' : value < 0 ? 'loss' : 'neutral') : 'neutral';
  return (
    <span className={cx('hs-points', `hs-points--${size}`, `hs-points--${tone}`)}>
      {!delta && <span className="hs-coin" aria-hidden="true" />}
      <span>
        {sign}
        {value.toLocaleString()}
      </span>
      <span className="hs-sr">points</span>
    </span>
  );
}

// ---------- TimerRing ----------
export function TimerRing({ seconds, total, size = 64 }: { seconds: number; total: number; size?: number }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, seconds / total));
  return (
    <span className={cx('hs-timer', seconds <= 5 && 'is-urgent')} style={{ width: size, height: size }} role="timer" aria-label={`${seconds} seconds left`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} className="hs-timer__track" />
        <circle cx={size / 2} cy={size / 2} r={r} className="hs-timer__fill" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <span className={cx('hs-timer__num', seconds >= 60 && 'is-long')}>
        {seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(Math.ceil(seconds) % 60).padStart(2, '0')}` : Math.ceil(seconds)}
      </span>
    </span>
  );
}

// ---------- Toggle (Safe / Risky) ----------
export function SafeRiskyToggle({ value, onChange, disabled }: { value: 'safe' | 'risky'; onChange: (v: 'safe' | 'risky') => void; disabled?: boolean }) {
  return (
    <div className="hs-toggle" role="radiogroup" aria-label="Bet type">
      {(['safe', 'risky'] as const).map((v) => (
        <button
          key={v}
          role="radio"
          aria-checked={value === v}
          disabled={disabled}
          className={cx('hs-toggle__opt', `hs-toggle__opt--${v}`, value === v && 'is-on')}
          onClick={() => onChange(v)}
        >
          {v === 'safe' ? 'Safe' : 'Risky'}
        </button>
      ))}
    </div>
  );
}

// ---------- Input ----------
export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, hint, error, id, className, ...rest }, ref) {
  const inputId = id ?? `in-${label.replace(/\W+/g, '-').toLowerCase()}`;
  const msgId = `${inputId}-msg`;
  return (
    <div className={cx('hs-field', error && 'has-error', className)}>
      <label htmlFor={inputId} className="hs-field__label">
        {label}
      </label>
      <input ref={ref} id={inputId} className="hs-input" aria-invalid={!!error || undefined} aria-describedby={hint || error ? msgId : undefined} {...rest} />
      {(error || hint) && (
        <span id={msgId} className={cx('hs-field__msg', error && 'is-error')} role={error ? 'alert' : undefined}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
});

// ---------- QRCode ----------
export function QRCode({ value, size = 280, label }: { value: string; size?: number; label?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let live = true;
    // The QR library needs real hex values, so read them from the semantic tokens.
    const css = getComputedStyle(document.documentElement);
    const dark = css.getPropertyValue('--hs-text-inverse').trim() || '#000000';
    const light = css.getPropertyValue('--hs-surface-inverse').trim() || '#ffffff';
    QR.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark, light } }).then((s) => live && setSvg(s));
    return () => {
      live = false;
    };
  }, [value]);
  return (
    <div className="hs-qr" style={{ width: size, height: size }} role="img" aria-label={label ?? `QR code for ${value}`} dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

// ---------- Divider ----------
export function Divider({ label }: { label?: ReactNode }) {
  return label ? (
    <div className="hs-divider hs-divider--label" role="separator">
      <span>{label}</span>
    </div>
  ) : (
    <hr className="hs-divider" />
  );
}

// ---------- Emote ----------
import { EMOTES, type EmoteKind } from '@hs/protocol';
export { EMOTES };
export type { EmoteKind };
export function Emote({ kind, size = 'phone', onClick }: { kind: EmoteKind; size?: Scale; onClick?: () => void }) {
  const isWord = kind.length > 2;
  const content = <span className={cx('hs-emote__glyph', isWord && 'is-word')}>{kind}</span>;
  return onClick ? (
    <button className={cx('hs-emote', `hs-emote--${size}`)} onClick={onClick} aria-label={`Send ${kind}`}>
      {content}
    </button>
  ) : (
    <span className={cx('hs-emote', `hs-emote--${size}`)}>{content}</span>
  );
}

// ---------- Scoreboard code (the room code, split-flap style) ----------
export function ScoreboardCode({ code, size = 'tv' }: { code: string; size?: Scale | 'xl' }) {
  return (
    <span className={cx('hs-scorecode', `hs-scorecode--${size}`)} aria-label={`Room code ${code.split('').join(' ')}`}>
      {code.split('').map((ch, i) => (
        <span key={`${i}-${ch}`} className="hs-scorecode__tile" style={{ animationDelay: `${i * 90}ms` }} aria-hidden="true">
          {ch}
        </span>
      ))}
    </span>
  );
}

export { cx };
