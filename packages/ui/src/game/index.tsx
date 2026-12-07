// Game molecules & organisms: RaceCard, TicketCard, RaceTrack, Leaderboard, EmoteBurst.
// Presentational only: they take data from the game view and never talk to the server.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { AvatarParams, CardView, EmoteMessage, MascotDef, MascotId, MascotState, Mood, RaceEvent, TicketView, TrackConfig } from '@hs/protocol';
import { Avatar, Caricature, cx, PointValue } from '../atoms/index';

const laneVar = (color: string) => `var(--hs-racer-${color})`;
const laneOf = (mascots: MascotDef[], id: MascotId | 'multi') => (id === 'multi' ? 'multi' : mascots.find((m) => m.id === id)?.color ?? 'lane-1');
export const mascotColor = (mascots: MascotDef[], id: MascotId | 'multi') => laneVar(laneOf(mascots, id));
/** CSS variables for one mascot's colour family: identity fill, readable text, stroke, tinted surface, deep surface. */
export const laneVars = (lane: string) =>
  ({
    ['--mascot' as string]: `var(--hs-racer-${lane})`,
    ['--mascot-text' as string]: `var(--hs-racer-${lane}-text)`,
    ['--mascot-line' as string]: `var(--hs-racer-${lane}-line)`,
    ['--mascot-tint' as string]: `var(--hs-racer-${lane}-tint)`,
    ['--mascot-deep' as string]: `var(--hs-racer-${lane}-deep)`,
  }) as CSSProperties;
export const mascotVars = (mascots: MascotDef[], id: MascotId | 'multi') => laneVars(laneOf(mascots, id));
const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1] ?? `${n}th`;
export const pct = (p?: number) => (p === undefined ? '' : `${Math.round(p * 100)}%`);

// ---------- RaceCard (playing card) ----------
export function RaceCard({ card, mascots, size = 'md', faceDown, flipKey, selected, onClick, dim }: {
  card?: CardView | null;
  mascots: MascotDef[];
  size?: 'sm' | 'md' | 'lg';
  faceDown?: boolean;
  /** Changing this replays the flip animation. */
  flipKey?: string | number;
  selected?: boolean;
  onClick?: () => void;
  dim?: boolean;
}) {
  const body = !card || faceDown ? (
    <span className="hs-card__back" aria-label="Face-down card">?</span>
  ) : (
    <>
      <span className="hs-card__icon" aria-hidden="true">{card.owner === 'multi' ? '👥' : mascots.find((m) => m.id === card.owner)?.emoji}</span>
      <span className="hs-card__who">{card.owner === 'multi' ? 'Everyone' : mascots.find((m) => m.id === card.owner)?.name}</span>
      <span className="hs-card__what">{card.owner === 'multi' ? card.label.replace(/^All: /, '') : card.label.replace(/^Start: /, '')}</span>
      {card.starter && <span className="hs-card__tag">Starter</span>}
    </>
  );
  const style = card && !faceDown ? mascotVars(mascots, card.owner) : undefined;
  const cls = cx('hs-card', `hs-card--${size}`, (!card || faceDown) && 'is-down', selected && 'is-selected', dim && 'is-dim', onClick && 'is-button');
  return onClick ? (
    <button key={flipKey} className={cls} style={style} onClick={onClick} aria-pressed={selected}>
      {body}
    </button>
  ) : (
    <div key={flipKey} className={cx(cls, flipKey !== undefined && 'is-flipping')} style={style}>
      {body}
    </div>
  );
}

// ---------- TicketCard (bet ticket) ----------
export function payoutText(t: TicketView, risk: 'safe' | 'risky') {
  const row = t[risk];
  if (Array.isArray(row)) return row.map((v, i) => `${ordinal(i + 1)} ${v > 0 ? '+' : ''}${v}`).join('  ');
  return `Yes ${row.correct > 0 ? '+' : ''}${row.correct}   No ${row.wrong > 0 ? '+' : ''}${row.wrong}`;
}

export function TicketCard({ t, mascots, owner, onPick, highlight, scale = 'phone', children }: {
  t: TicketView;
  mascots: MascotDef[];
  owner?: { name: string; seat: number; avatar?: AvatarParams | null } | null;
  onPick?: () => void;
  highlight?: boolean;
  scale?: 'phone' | 'tv';
  children?: ReactNode;
}) {
  const def = t.kind === 'mascot' ? mascots.find((m) => m.id === t.mascot) : undefined;

  const title = t.kind === 'mascot' ? def?.name : t.text;
  const sub = t.kind === 'mascot' ? `${t.stack![0].toUpperCase()}${t.stack!.slice(1)} ticket` : 'Side bet';
  const cols = t.kind === 'mascot' ? ['1st', '2nd', '3rd', '4th'] : ['Happens', "Doesn't"];
  const values = (risk: 'safe' | 'risky') => {
    const row = t[risk];
    return Array.isArray(row) ? row : [row.correct, row.wrong];
  };
  const num = (v: number) => (
    <span className={cx('hs-ticket__num', v > 0 && 'is-pos', v < 0 && 'is-neg')}>{v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0'}</span>
  );
  const rowCls = (risk: 'safe' | 'risky') => cx('hs-ticket__payrow', t.risk === risk && 'is-chosen', t.risk && t.risk !== risk && 'is-other');
  const content = (
    <>
      <span className="hs-ticket__head">
        {def?.emoji && <span className="hs-ticket__emoji" aria-hidden="true">{def.emoji}</span>}
        <span className="hs-ticket__titles">
          <span className="hs-ticket__title">{title}</span>
          <span className="hs-ticket__sub">{sub}{t.doubled ? ', doubled' : ''}</span>
        </span>
        {t.chance !== undefined && (
          <span className="hs-ticket__chance" title={t.kind === 'mascot' ? 'Chance to win' : 'Chance it happens'}>
            {pct(t.chance)}
            <small>{t.kind === 'mascot' ? 'to win' : 'likely'}</small>
          </span>
        )}
      </span>
      <span className={cx('hs-ticket__pay', t.kind !== 'mascot' && 'is-side')} role="table" aria-label="Payouts">
        <span className="hs-ticket__payrow hs-ticket__cols" role="row">
          <span role="columnheader" />
          {cols.map((c) => <span key={c} role="columnheader">{c}</span>)}
        </span>
        {(['safe', 'risky'] as const).map((risk) => (
          <span key={risk} className={rowCls(risk)} role="row">
            <b role="rowheader" className={risk === 'safe' ? 'hs-ticket__safe' : 'hs-ticket__risky'}>
              {risk === 'safe' ? 'Safe' : 'Risky'}{t.risk === risk && <span className="hs-ticket__check" aria-label="your pick"> ✓</span>}
            </b>
            {values(risk).map((v, i) => <span key={i} role="cell">{num(v)}</span>)}
          </span>
        ))}
      </span>
      {owner && (
        <span className="hs-ticket__owner">
          <Avatar name={owner.name} seat={owner.seat} size={scale === 'tv' ? 40 : 28} avatar={owner.avatar} />
          {owner.name}
        </span>
      )}
      {children}
    </>
  );
  const cls = cx('hs-ticket', `hs-ticket--${scale}`, owner && 'is-owned', highlight && 'is-highlight', onPick && 'is-button');
  const style = t.kind === 'mascot' ? mascotVars(mascots, t.mascot!) : laneVars('multi');
  return onPick ? (
    <button className={cls} style={style} onClick={onPick}>{content}</button>
  ) : (
    <div className={cls} style={style}>{content}</div>
  );
}

// ---------- RaceTrack ----------
export interface TrackPlayer { name: string; seat: number; avatar?: AvatarParams | null }

/** What a racer is doing this flip, read from the race log: drives its animation and reaction bubble. */
function reactionFor(id: MascotId, events: RaceEvent[] | undefined): { act: string; bubble: string } | null {
  if (!events?.length) return null;
  const mine = events.filter((e) => 'mascot' in e && e.mascot === id);
  const hit = events.find((e) => e.type === 'COLLIDED' && e.victim === id);
  const has = (t: RaceEvent['type']) => mine.find((e) => e.type === t);
  const fin = has('FINISHED') as Extract<RaceEvent, { type: 'FINISHED' }> | undefined;
  if (has('DQ')) return { act: 'act-dq', bubble: '❌' };
  if (fin) return { act: 'act-celebrate', bubble: fin.place === 1 ? '🏆' : '🎉' };
  const fell = has('FELL') as Extract<RaceEvent, { type: 'FELL' }> | undefined;
  if (fell || hit) return { act: 'act-fall', bubble: fell?.byCollision || hit ? '💥' : '😵' };
  if (has('COLLIDED')) return { act: 'act-hop', bubble: '😤' };
  if (has('RECOVERED')) return { act: 'act-recover', bubble: '✨' };
  if (has('TURNED')) return { act: 'act-turn', bubble: '❓' };
  const mv = has('MOVED') as Extract<RaceEvent, { type: 'MOVED' }> | undefined;
  if (mv) {
    if (mv.crawling) return { act: 'act-crawl', bubble: '😮‍💨' };
    if (mv.to < mv.from) return { act: 'act-hop', bubble: '😬' };
    return { act: 'act-hop', bubble: mv.to - mv.from >= 3 ? '💨' : '' };
  }
  if (has('SWERVED')) return { act: 'act-hop', bubble: '' };
  return null;
}

export function RaceTrack({ mascots, defs, track, backEdge, suited, players, highlight, compact, events }: {
  mascots: MascotState[];
  defs: MascotDef[];
  track: TrackConfig;
  backEdge: number;
  suited?: Partial<Record<MascotId, string | null>>;
  players?: Record<string, TrackPlayer>;
  /** Mascot ids to draw attention to (e.g. the phone's own bets). */
  highlight?: MascotId[];
  compact?: boolean;
  /** Events of the latest flip: racers react (hop, fall, celebrate…) and show a bubble. */
  events?: RaceEvent[];
}) {
  const flipKey = events?.[0]?.flip ?? 0;
  const cols = track.finishSpace + 1; // spaces 0..finish-1 plus the finish zone
  const colW = 100 / cols;
  return (
    <div className={cx('hs-track', compact && 'hs-track--compact')} style={{ ['--cols' as string]: cols, ['--lanes' as string]: track.lanes } as CSSProperties} role="img" aria-label="Race track">
      <div className="hs-track__grid" aria-hidden="true">
        {Array.from({ length: track.lanes }, (_, lane) => (
          <div key={lane} className="hs-track__lane">
            {Array.from({ length: cols }, (_, s) => {
              const stars = track.laneStars[String(lane)] ?? track.stars;
              const isFinish = s === track.finishSpace;
              return (
                <span
                  key={s}
                  className={cx(
                    'hs-track__space',
                    s % 2 === 1 && 'is-alt',
                    s >= track.finalStretchFrom && !isFinish && 'is-stretch',
                    isFinish && 'is-finish',
                    s < backEdge && 'is-folded',
                    s === track.startSpace && 'is-start',
                  )}
                >
                  {stars.includes(s) && !isFinish && <span className="hs-track__star">★</span>}
                </span>
              );
            })}
          </div>
        ))}
        {track.foldLines.map((f) => (
          <span key={f} className={cx('hs-track__foldline', f <= backEdge && 'is-done')} style={{ left: `${f * colW}%` }} />
        ))}
        {backEdge > 0 && (
          <span className="hs-track__mat" style={{ width: `${backEdge * colW}%` }}>
            <span>Folded</span>
          </span>
        )}
      </div>
      {mascots.map((m) => {
        const def = defs.find((d) => d.id === m.id)!;
        const pid = suited?.[m.id];
        const p = pid ? players?.[pid] : undefined;
        const left = (Math.min(m.pos, track.finishSpace) + 0.5) * colW;
        const top = ((m.lane + 0.5) / track.lanes) * 100;
        const r = reactionFor(m.id, events);
        return (
          <div
            key={m.id}
            className={cx('hs-mascot', `run-${def.color}`, m.status === 'racing' && !m.fallen && 'is-running', m.fallen && 'is-fallen', m.facing === -1 && 'is-turned', m.status === 'dq' && 'is-dq', m.status === 'finished' && 'is-finished', highlight?.includes(m.id) && 'is-mine')}
            style={{ left: `${left}%`, top: `${top}%`, ...laneVars(def.color) } as CSSProperties}
            aria-label={`${def.name}${m.status === 'dq' ? ', disqualified' : m.status === 'finished' ? `, finished ${ordinal(m.place!)}` : ''}`}
          >
            <span key={`${flipKey}-${r?.act ?? ''}`} className={cx('hs-mascot__actor', r?.act)}>
              <span className="hs-mascot__body">
                <span className="hs-mascot__ears" />
                <span className="hs-mascot__face">
                  {def.emoji ? <span className="hs-mascot__emoji">{def.emoji}</span> : p?.avatar ? <Caricature a={p.avatar} crop="head" /> : <span className="hs-mascot__eyes" />}
                </span>
              </span>
              {r?.bubble && !compact && <span className="hs-mascot__bubble" aria-hidden="true">{r.bubble}</span>}
            </span>
            {!compact && <span className="hs-mascot__name">{def.name}</span>}
            {m.status === 'finished' && <span className="hs-mascot__place">{ordinal(m.place!)}</span>}
            {m.status === 'dq' && <span className="hs-mascot__dq">DQ</span>}
            {m.facing === -1 && m.status === 'racing' && <span className="hs-mascot__turn" aria-hidden="true">↩</span>}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Leaderboard ----------
export function Leaderboard({ rows, scale = 'tv', youId }: {
  rows: { id: string; name: string; seat: number; avatar?: AvatarParams | null; balance: number; delta?: number; note?: ReactNode; mood?: Mood }[];
  scale?: 'phone' | 'tv';
  youId?: string;
}) {
  const sorted = rows.slice().sort((a, b) => b.balance - a.balance);
  return (
    <ol className={cx('hs-board', `hs-board--${scale}`)}>
      {sorted.map((r, i) => {
        const rank = sorted.findIndex((x) => x.balance === r.balance) + 1;
        return (
          <li key={r.id} className={cx('hs-board__row', r.id === youId && 'is-you', i === 0 && 'is-leader')} style={{ ['--seat' as string]: `var(--hs-player-seat-${(r.seat % 8) + 1})` } as CSSProperties}>
            <span className="hs-board__rank">{rank}</span>
            <Avatar name={r.name} seat={r.seat} size={scale === 'tv' ? 56 : 40} avatar={r.avatar} mood={r.mood} />
            <span className="hs-board__name">
              {r.name}
              {r.note && <span className="hs-board__note">{r.note}</span>}
            </span>
            {r.delta !== undefined && <PointValue value={r.delta} delta size={scale} />}
            <span className="hs-board__bal"><PointValue value={r.balance} size={scale} /></span>
          </li>
        );
      })}
    </ol>
  );
}

// ---------- EmoteBurst (TV overlay) ----------
export function EmoteBurst({ emotes, players }: { emotes: EmoteMessage[]; players: Record<string, TrackPlayer> }) {
  return (
    <div className="hs-emotes" aria-live="polite">
      {emotes.map((e) => {
        const p = players[e.playerId];
        if (!p) return null;
        const x = 8 + ((e.id * 37) % 84);
        return (
          <div key={`${e.playerId}-${e.id}`} className="hs-emotes__pop" style={{ left: `${x}%` }}>
            <Avatar name={p.name} seat={p.seat} size={84} avatar={p.avatar} />
            <span className={cx('hs-emotes__glyph', e.kind.length > 2 && 'is-word')}>{e.kind}</span>
            <span className="hs-emotes__name">{p.name}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Keep emotes on screen for a few seconds. */
export function useEmoteQueue(ttl = 3200) {
  const [list, setList] = useState<EmoteMessage[]>([]);
  useEffect(() => {
    if (!list.length) return;
    const t = setTimeout(() => setList((l) => l.filter((e) => Date.now() - e.id < ttl)), 500);
    return () => clearTimeout(t);
  }, [list, ttl]);
  const push = (e: EmoteMessage) => setList((l) => [...l.slice(-12), { ...e, id: Date.now() + Math.random() }]);
  return { emotes: list, push };
}
