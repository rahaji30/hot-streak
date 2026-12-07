// TV screens from avatars to final results. Everyone watches this; phones are the controllers.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { EmoteMessage, MascotId, MascotState, PublicGame, RaceEvent, RoomSnapshot, Mood } from '@hs/protocol';
import { Avatar, Badge, Button, Caricature, EmoteBurst, Heading, Leaderboard, RaceCard, RaceTrack, Text, TicketCard, TimerRing, mascotVars, pct, useEmoteQueue } from '@hs/ui';
import { commentary, lastFlipEvents, mName, ordinal, signed, useCountdown, usePlayers, lineLabel } from '../lib/gameUi';
import { play, setSound, soundOn } from '../lib/sound';
import { useConfirm } from '../lib/confirm';
import type { HsSocket } from '../lib/socket';
import { Wordmark } from './Host';

type Act = (event: 'host:continue' | 'host:playAgain' | 'host:backToLobby') => void;

/** "Start now" button next to the timer: skips the wait for the current step. */
const SKIP_LABEL: Partial<Record<string, string>> = {
  PREVIEW: 'Start now',
  DRAFT: 'Pick for them now',
  BETS: 'Start race now',
  FOLD_INTERMISSION: 'Close betting now',
  PAYOUT: 'Next now',
  CARD_REVEAL: 'Next now',
};

export function HostGame({ room, game, socket, emotes }: { room: RoomSnapshot; game: PublicGame | null; socket: HsSocket; emotes: EmoteMessage[] }) {
  const players = usePlayers(room);
  const act: Act = (e) => socket.emit(e);
  const [sound, setSoundState] = useState(soundOn());
  const [menu, setMenu] = useState(false);
  const secs = useCountdown(game?.deadline, game?.serverNow);
  const queue = useEmoteQueue();
  const seen = useRef(0);
  useEffect(() => {
    for (const e of emotes.slice(seen.current)) queue.push(e);
    seen.current = emotes.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emotes]);

  // Sound effects follow the race log.
  const logLen = game?.race?.log.length ?? 0;
  const prevLen = useRef(logLen);
  useEffect(() => {
    if (!game?.race) return void (prevLen.current = 0);
    const fresh = game.race.log.slice(prevLen.current);
    prevLen.current = game.race.log.length;
    const types = new Set(fresh.map((e) => e.type));
    if (types.has('FINISHED')) play('finish');
    else if (types.has('DQ')) play('dq');
    else if (types.has('COLLIDED')) play('crash');
    else if (types.has('FELL')) play('fall');
    else if (types.has('TRACK_FOLDED')) play('fold');
    else if (types.has('MOVED')) play('move');
    else if (types.has('CARD_FLIPPED')) play('flip');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logLen]);
  useEffect(() => {
    if (game?.phase === 'FOLD_INTERMISSION') play('bell');
    if (game?.phase === 'FINAL_RESULTS') play('win');
  }, [game?.phase]);

  // Follow the game's own phase: room and game updates can arrive in either order.
  const phase = room.phase === 'AVATARS' || !game ? room.phase : game.phase;
  const header = (
    <header className="tv__bar">
      <Wordmark />
      <div className="tv__status">
        {game && phase !== 'FINAL_RESULTS' && <Badge tone="neutral">Race {game.raceNo} of {game.races}</Badge>}
        {secs !== null && <TimerRing seconds={secs} total={Math.max(secs, 120)} size={56} />}
        {secs !== null && game && !game.paused && SKIP_LABEL[phase] && (
          <Button size="sm" className="skipnow" onClick={() => act('host:continue')}>
            {SKIP_LABEL[phase]}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => setSoundState(setSound(!sound))} aria-pressed={sound}>
          {sound ? 'Sound on' : 'Sound off'}
        </Button>
        {game && phase !== 'FINAL_RESULTS' && (
          <Button variant="secondary" size="sm" onClick={() => socket.emit('host:pause', !game.paused)}>
            {game.paused ? 'Resume' : 'Pause'}
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={() => setMenu(true)} aria-haspopup="dialog">
          Host controls
        </Button>
      </div>
    </header>
  );

  let body: ReactNode = null;
  let controls: ReactNode = null;

  if (phase === 'AVATARS' || !game) {
    const ready = room.players.filter((p) => p.avatar).length;
    body = (
      <section className="tvg tvg--avatars">
        <div>
          <Heading level={1} scale="tv" size="hero">Make your racer</Heading>
          <Text scale="tv" tone="secondary">Grab your phone: snap a selfie, build your chibi, pick a jersey, and go as goofy as you dare. Your character reacts on the TV as the animals race.</Text>
        </div>
        <ul className="avatars">
          {room.players.map((p) => (
            <li key={p.id} className={`avatars__item${p.avatar ? ' is-ready' : ''}`} style={{ ['--seat' as string]: `var(--hs-player-seat-${(p.seat % 8) + 1})` } as CSSProperties}>
              <div className="avatars__pic">{p.avatar ? <Caricature a={p.avatar} /> : <span className="avatars__wait">Working on it…</span>}</div>
              <span className="avatars__name">{p.name}{p.isBot ? ' (computer)' : ''}</span>
            </li>
          ))}
        </ul>
      </section>
    );
    controls = (
      <>
        <Button variant="ghost" size="tv" onClick={() => act('host:backToLobby')}>Back to lobby</Button>
        <span className="tv__spacer" />
        <Text as="span" scale="tv" size="label" tone="muted">{ready} of {room.players.length} racers ready</Text>
        <Button size="tv" onClick={() => act('host:continue')}>Start race 1</Button>
      </>
    );
  } else if (phase === 'PREVIEW') {
    body = <Scouting game={game} players={players} />;
    controls = (
      <>
        <Text as="span" scale="tv" size="label" tone="secondary">On your phone: slip one secret card into the deck.</Text>
        <WhoIsIn ids={game.playerIds} done={game.cardsIn} players={players} />
        <span className="tv__spacer" />
        <Button size="tv" onClick={() => act('host:continue')}>Start the draft</Button>
      </>
    );
  } else if (phase === 'DRAFT') {
    body = <Draft game={game} players={players} secs={secs} />;
    controls = (
      <>
        <Text as="span" scale="tv" size="label" tone="secondary">Snake draft: 2 tickets each. Pick on your phone.</Text>
        <span className="tv__spacer" />
        <Button variant="secondary" size="tv" onClick={() => act('host:continue')}>Pick for them</Button>
      </>
    );
  } else if (phase === 'BETS') {
    body = (
      <section className="tvg">
        <div>
          <Heading level={1} scale="tv" size="hero">Safe or Risky?</Heading>
          <Text scale="tv" tone="secondary">
            On your phone: choose Safe or Risky for each ticket{game.raceNo === game.races ? ', and double one of them (final race!)' : ''}.
          </Text>
        </div>
        <ul className="lockins">
          {game.playerIds.map((id) => {
            const p = players[id];
            const done = game.betsIn.includes(id);
            return (
              <li key={id} className={`lockins__item${done ? ' is-done' : ''}`}>
                <Avatar name={p?.name ?? '?'} seat={p?.seat} size={88} avatar={p?.avatar} />
                <span className="lockins__name">{p?.name}</span>
                <Badge tone={done ? 'online' : 'away'}>{done ? 'Locked in' : 'Thinking…'}</Badge>
              </li>
            );
          })}
        </ul>
      </section>
    );
    controls = (
      <>
        <span className="tv__spacer" />
        <Button size="tv" onClick={() => act('host:continue')}>Start the race now</Button>
      </>
    );
  } else if ((phase === 'RACE' || phase === 'FOLD_INTERMISSION') && game.race) {
    body = <RaceView game={game} players={players} secs={secs} />;
    controls = (
      <>
        <SpeedToggle game={game} socket={socket} />
        <span className="tv__spacer" />
        {phase === 'FOLD_INTERMISSION' && <Button size="tv" onClick={() => act('host:continue')}>Close betting</Button>}
      </>
    );
  } else if (phase === 'PAYOUT' && game.result) {
    body = <Payout game={game} players={players} />;
    controls = (
      <>
        <span className="tv__spacer" />
        <Button size="tv" onClick={() => act('host:continue')}>Who put in what?</Button>
      </>
    );
  } else if (phase === 'CARD_REVEAL' && game.result) {
    body = <Reveal game={game} players={players} />;
    controls = (
      <>
        <span className="tv__spacer" />
        <Button size="tv" onClick={() => act('host:continue')}>{game.raceNo < game.races ? `On to race ${game.raceNo + 1}` : 'Final results'}</Button>
      </>
    );
  } else if (phase === 'FINAL_RESULTS') {
    body = <Final game={game} players={players} />;
    controls = (
      <>
        <Button variant="ghost" size="tv" onClick={() => act('host:backToLobby')}>Back to lobby</Button>
        <span className="tv__spacer" />
        <Button size="tv" onClick={() => act('host:playAgain')}>Play again</Button>
      </>
    );
  }

  return (
    <main className="tv tv--game">
      {header}
      {body}
      <footer className="tv__controls">{controls}</footer>
      {game?.paused && (
        <div className="paused" role="status">
          <Heading level={2} scale="tv" size="hero">Paused</Heading>
          <Button size="tv" onClick={() => socket.emit('host:pause', false)}>Resume</Button>
        </div>
      )}
      <EmoteBurst emotes={queue.emotes} players={players} />
      {menu && <HostMenu room={room} game={game} socket={socket} onClose={() => setMenu(false)} />}
    </main>
  );
}

type Players = ReturnType<typeof usePlayers>;

function SpeedToggle({ game, socket }: { game: PublicGame; socket: HsSocket }) {
  return (
    <div className="hs-toggle" role="radiogroup" aria-label="Race speed">
      {(['normal', 'fast'] as const).map((s) => (
        <button key={s} role="radio" aria-checked={game.speed === s} className={`hs-toggle__opt${game.speed === s ? ' is-on hs-toggle__opt--safe' : ''}`} onClick={() => socket.emit('host:speed', s)}>
          {s === 'normal' ? 'Normal speed' : 'Fast'}
        </button>
      ))}
    </div>
  );
}

function MascotBadge({ game, id, big }: { game: PublicGame; id: MascotId; players?: Players; big?: boolean }) {
  const def = game.mascots.find((m) => m.id === id);
  return (
    <span className={`mbadge${big ? ' mbadge--big' : ''}`} style={mascotVars(game.mascots, id)}>
      <span className="mbadge__face"><span className="mbadge__emoji">{def?.emoji}</span></span>
      <span className="mbadge__text">
        <b>{mName(game, id)}</b>
        <small>Lane {(def?.lane ?? 0) + 1}, swerves {def?.swerve}</small>
      </span>
    </span>
  );
}

function WhoIsIn({ ids, done, players }: { ids: string[]; done: string[]; players: Players }) {
  return (
    <span className="whoin" aria-label={`${done.length} of ${ids.length} ready`}>
      {ids.map((id) => {
        const p = players[id];
        return (
          <span key={id} className={done.includes(id) ? 'is-done' : ''} title={p?.name}>
            <Avatar name={p?.name ?? '?'} seat={p?.seat} size={40} avatar={p?.avatar} />
          </span>
        );
      })}
    </span>
  );
}

function Scouting({ game, players }: { game: PublicGame; players: Players }) {
  const byOwner = (o: string) => game.faceUp.filter((c) => c.owner === o);
  const sideTickets = game.tickets.filter((t) => t.kind === 'side');
  return (
    <section className="tvg tvg--scout">
      <div className="scout__head">
        <Heading level={1} scale="tv" size="title">Race {game.raceNo}: scouting report</Heading>
        <Text scale="tv" tone="secondary">
          Face-up cards in the deck, plus a starter each and {game.secretCount} secret {game.secretCount === 1 ? 'card' : 'cards'} from you. Odds from 1,000 simulated races.
        </Text>
      </div>
      <div className="scout__mascots">
        {game.mascots.map((m) => (
          <div key={m.id} className="scout__col">
            <MascotBadge game={game} id={m.id} players={players} big />
            <div className="scout__odds">
              <span><b>{pct(game.odds?.win[m.id])}</b> to win</span>
              <span>{pct(game.odds?.top2[m.id])} top 2</span>
            </div>
            <div className="scout__cards">
              {byOwner(m.id).map((c) => <RaceCard key={c.id} card={c} mascots={game.mascots} size="sm" />)}
              {!byOwner(m.id).length && <Text tone="muted" scale="tv" size="label">No cards showing</Text>}
            </div>
          </div>
        ))}
      </div>
      <div className="scout__bottom">
        <div className="scout__multi">
          <Text scale="tv" size="label" tone="secondary">Everyone cards</Text>
          <div className="scout__cards">
            {byOwner('multi').map((c) => <RaceCard key={c.id} card={c} mascots={game.mascots} size="sm" />)}
            {Array.from({ length: game.secretCount }, (_, i) => <RaceCard key={`s${i}`} mascots={game.mascots} size="sm" faceDown />)}
          </div>
        </div>
        <div className="scout__side">
          <Text scale="tv" size="label" tone="secondary">Side bets this race</Text>
          <ul>
            {sideTickets.map((t) => (
              <li key={t.id}><span>{t.text}</span><b>{pct(t.chance)}</b></li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Draft({ game, players, secs }: { game: PublicGame; players: Players; secs: number | null }) {
  const cur = game.draft.current ? players[game.draft.current] : undefined;
  const owner = (id: string | null) => (id && players[id] ? players[id] : null);
  return (
    <section className="tvg tvg--draft">
      <div className="draft__now">
        {cur && <Avatar name={cur.name} seat={cur.seat} size={120} avatar={cur.avatar} />}
        <div>
          <Heading level={1} scale="tv" size="title">{cur ? `${cur.name} is picking` : 'Draft complete'}</Heading>
          <Text scale="tv" tone="secondary">{secs !== null ? `${secs} seconds` : ''}</Text>
        </div>
        <ol className="draft__order" aria-label="Draft order">
          {game.draft.order.map((id, i) => {
            const p = players[id];
            return (
              <li key={i} className={i < game.draft.index ? 'is-done' : i === game.draft.index ? 'is-now' : ''}>
                <Avatar name={p?.name ?? '?'} seat={p?.seat} size={44} avatar={p?.avatar} />
              </li>
            );
          })}
        </ol>
      </div>
      <div className="draft__board">
        {game.mascots.map((m) => (
          <div key={m.id} className="draft__stack">
            <MascotBadge game={game} id={m.id} players={players} />
            {game.tickets.filter((t) => t.mascot === m.id).map((t) => (
              <TicketCard key={t.id} t={t} mascots={game.mascots} scale="tv" owner={owner(t.owner)} highlight={t.available} />
            ))}
          </div>
        ))}
        <div className="draft__stack draft__stack--side">
          <span className="draft__sidehead">Side bets</span>
          {game.tickets.filter((t) => t.kind === 'side').map((t) => (
            <TicketCard key={t.id} t={t} mascots={game.mascots} scale="tv" owner={owner(t.owner)} highlight={t.available} />
          ))}
        </div>
      </div>
    </section>
  );
}

function RaceView({ game, players, secs }: { game: PublicGame; players: Players; secs: number | null }) {
  const race = game.race!;
  const lastFlip = [...race.log].reverse().find((e): e is Extract<RaceEvent, { type: 'CARD_FLIPPED' }> => e.type === 'CARD_FLIPPED');
  const card = lastFlip ? race.cards[lastFlip.cardId] : null;
  const flips = useMemo(() => {
    const byFlip = new Map<number, RaceEvent[]>();
    for (const e of race.log) byFlip.set(e.flip, [...(byFlip.get(e.flip) ?? []), e]);
    return [...byFlip.entries()].slice(-4).reverse();
  }, [race.log]);
  const live = game.phase === 'FOLD_INTERMISSION' ? game.live : null;
  return (
    <section className="tvg tvg--race">
      <RaceTrack mascots={race.mascots} defs={game.mascots} track={game.track} backEdge={race.backEdge} events={lastFlipEvents(game)} />
      <div className="race__below">
        <div className="race__card">
          <RaceCard card={card} mascots={game.mascots} size="lg" flipKey={lastFlip?.flip ?? 0} />
          <span className="race__deck">Card {race.flip} • {race.deckLeft} left in the deck • folds {race.foldsDone}/{game.track.foldLines.length}</span>
        </div>
        <ol className="race__calls" aria-live="polite">
          {flips.map(([f, evs], i) => {
            const lines = commentary(evs, game);
            if (!lines.length) return null;
            return (
              <li key={f} className={i === 0 ? 'is-new' : ''}>
                {lines.map((l, k) => <span key={k}>{l}</span>)}
              </li>
            );
          })}
        </ol>
        <div className="race__boards">
          <div>
            <span className="race__boardhead">Race positions</span>
            <Positions game={game} mascots={race.mascots} />
          </div>
          <div>
            <span className="race__boardhead">If it ended now</span>
            <Projection game={game} players={players} />
          </div>
        </div>
      </div>
      {live && (
        <div className="fold" role="dialog" aria-label="Live betting">
          <div className="fold__head">
            <span className="fold__live">LIVE BETTING</span>
            <Heading level={2} scale="tv" size="title">The track folds! Live bets are open</Heading>
            <Text scale="tv" tone="secondary">High risk, low reward. Bet on your phone. {secs !== null ? `${secs} seconds left.` : ''}</Text>
          </div>
          <ul className="fold__markets">
            {live.markets.map((m) => (
              <li key={m.id}>
                <span>{m.question}</span>
                <b className={m.yes.locked ? 'is-locked' : ''}>Yes {m.yes.locked ? 'locked' : `${m.yes.multiple}×`}</b>
                <b className={m.no.locked ? 'is-locked' : ''}>No {m.no.locked ? 'locked' : `${m.no.multiple}×`}</b>
              </li>
            ))}
          </ul>
          <div className="fold__who">
            {game.playerIds.map((id) => {
              const p = players[id];
              return (
                <span key={id} className={live.done.includes(id) ? 'is-done' : ''}>
                  <Avatar name={p?.name ?? '?'} seat={p?.seat} size={40} avatar={p?.avatar} />
                  {live.betCounts[id] ? `${live.betCounts[id]} bet${live.betCounts[id] > 1 ? 's' : ''}` : ''}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

/** The player leaderboard if the mascots finished in their current order. */
function Projection({ game, players }: { game: PublicGame; players: Players }) {
  const rows = game.race?.projection ?? [];
  // Faces react to how each player's "if it ended now" total moved on the last card.
  const prev = useRef<Record<string, number>>({});
  const flip = game.race?.flip ?? 0;
  const moods = useMemo(() => {
    const out: Record<string, Mood> = {};
    rows.forEach((r, i) => {
      const before = prev.current[r.playerId];
      const change = before === undefined ? 0 : r.delta - before;
      out[r.playerId] = change > 0 ? 'excited' : change < 0 ? (r.delta < 0 ? 'crying' : 'panicked') : i === 0 && r.delta > 0 ? 'smug' : 'neutral';
    });
    prev.current = Object.fromEntries(rows.map((r) => [r.playerId, r.delta]));
    return out;
  }, [flip]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ol className="race__pos race__proj">
      {rows.map((r, i) => {
        const p = players[r.playerId];
        return (
          <li key={r.playerId}>
            <span className="race__rank">{i + 1}</span>
            <Avatar name={p?.name ?? '?'} seat={p?.seat} size={32} avatar={p?.avatar} mood={moods[r.playerId]} />
            <b>{p?.name ?? '?'}</b>
            <span className="race__projpts">
              <b>{r.projected}</b>
              <small className={r.delta > 0 ? 'is-win' : r.delta < 0 ? 'is-loss' : ''}>{r.delta > 0 ? `+${r.delta}` : r.delta < 0 ? `−${-r.delta}` : '±0'}</small>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Positions({ game, mascots }: { game: PublicGame; mascots: MascotState[] }) {
  const order = mascots.slice().sort((a, b) => {
    const rank = (m: MascotState) => (m.status === 'finished' ? 1000 - m.place! : m.status === 'dq' ? -1000 + (4 - m.place!) : m.pos);
    return rank(b) - rank(a);
  });
  return (
    <ol className="race__pos">
      {order.map((m) => (
        <li key={m.id} style={mascotVars(game.mascots, m.id)}>
          <span className="race__emoji">{game.mascots.find((d) => d.id === m.id)?.emoji}</span>
          <b>{mName(game, m.id)}</b>
          <span>
            {m.status === 'finished' ? ordinal(m.place!) : m.status === 'dq' ? 'DQ' : `space ${m.pos}`}
            {m.fallen && m.status === 'racing' ? ', down' : ''}
            {m.facing === -1 && m.status === 'racing' ? ', turned around' : ''}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Payout({ game, players }: { game: PublicGame; players: Players }) {
  const r = game.result!;
  const [replay, setReplay] = useState(false);
  return (
    <section className="tvg tvg--payout">
      <div className="payout__top">
        <div>
          <Heading level={1} scale="tv" size="title">Race {r.race} results</Heading>
          <ol className="podium">
            {r.standings.map((s) => (
              <li key={s.mascot} className={`podium__p${s.place}`}>
                <span className="podium__place">{ordinal(s.place)}{s.status === 'dq' && <small>DQ</small>}</span>
                <MascotBadge game={game} id={s.mascot} players={players} />
              </li>
            ))}
          </ol>
          <ul className="sideres">
            {r.sideBets.map((s) => (
              <li key={s.id} className={s.happened ? 'is-yes' : ''}>{s.happened ? '✓' : '✗'} {s.text}</li>
            ))}
          </ul>
          <Button variant="secondary" size="sm" onClick={() => setReplay(true)}>Replay the race</Button>
        </div>
        <Leaderboard
          rows={r.players.map((p) => ({
            id: p.playerId,
            name: players[p.playerId]?.name ?? '?',
            seat: players[p.playerId]?.seat ?? 0,
            avatar: players[p.playerId]?.avatar,
            balance: p.balanceAfter,
            delta: p.delta,
            mood: p.delta > 5 ? 'excited' : p.delta > 0 ? 'overconfident' : p.delta < 0 ? 'crying' : 'confused',
            note: (
              <PayLines lines={p.lines} />
            ),
          }))}
        />
      </div>
      {replay && game.race && <Replay game={game} players={players} onClose={() => setReplay(false)} />}
    </section>
  );
}

/** One chip per ticket, plus a single chip summing every live bet (count + total) so rows stay scannable. */
function PayLines({ lines }: { lines: { label: string; amount: number }[] }) {
  const live = lines.filter((l) => l.label.startsWith('Live: '));
  const rest = lines.filter((l) => !l.label.startsWith('Live: '));
  const liveTotal = live.reduce((t, l) => t + l.amount, 0);
  const tone = (n: number) => (n > 0 ? 'is-win' : n < 0 ? 'is-loss' : '');
  return (
    <span className="paylines">
      {rest.map((l, i) => (
        <span key={i} className="payline">
          {lineLabel(l.label)} <b className={tone(l.amount)}>{signed(l.amount)}</b>
        </span>
      ))}
      {live.length > 0 && (
        <span className="payline">
          {live.length === 1 ? '1 live bet' : `${live.length} live bets`} <b className={tone(liveTotal)}>{signed(liveTotal)}</b>
        </span>
      )}
    </span>
  );
}

/** Re-animates the finished race from its logged snapshots. */
function Replay({ game, players, onClose }: { game: PublicGame; players: Players; onClose: () => void }) {
  const snaps = useMemo(() => game.race!.log.filter((e): e is Extract<RaceEvent, { type: 'SNAPSHOT' }> => e.type === 'SNAPSHOT'), [game.race]);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (i >= snaps.length - 1) return;
    const t = setTimeout(() => setI(i + 1), 450);
    return () => clearTimeout(t);
  }, [i, snaps.length]);
  const snap = snaps[i];
  const folds = game.race!.log.filter((e) => e.type === 'TRACK_FOLDED' && e.flip <= (snap?.flip ?? 0)) as Extract<RaceEvent, { type: 'TRACK_FOLDED' }>[];
  return (
    <div className="replay" role="dialog" aria-label="Race replay">
      <div className="replay__bar">
        <Heading level={2} scale="tv" size="title">Replay</Heading>
        <Text scale="tv" tone="secondary">Card {snap?.flip ?? 0}</Text>
        <span className="tv__spacer" />
        <Button variant="secondary" size="sm" onClick={() => setI(0)}>Restart</Button>
        <Button size="sm" onClick={onClose}>Close</Button>
      </div>
      {snap && <RaceTrack mascots={snap.mascots} defs={game.mascots} track={game.track} backEdge={folds.at(-1)?.line ?? 0} />}
    </div>
  );
}

/** Who put in what, and whose bets each card helped or hurt the most. */
function Reveal({ game, players }: { game: PublicGame; players: Players }) {
  const r = game.result!;
  const cards = game.race?.cards ?? {};
  const name = (id: string) => players[id]?.name ?? 'Someone';
  const swing = (d: number, who: string, by: string) =>
    `${d > 0 ? 'won' : 'cost'} ${who === by ? 'themselves' : name(who)} ${Math.abs(d)} ${Math.abs(d) === 1 ? 'point' : 'points'}`;
  const all = r.impacts.flatMap((i) => i.effects.map((e) => ({ ...e, by: i.by, cardId: i.cardId })));
  const biggest = all.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  return (
    <section className="tvg">
      <div className="reveal__head">
        <Heading level={1} scale="tv" size="title">Who put in what</Heading>
        {biggest ? (
          <p className="reveal__big">
            Biggest swing: <b>{name(biggest.by)}</b>’s {cards[biggest.cardId]?.text ?? 'card'} {swing(biggest.delta, biggest.playerId, biggest.by)}.
          </p>
        ) : (
          <p className="reveal__big">No secret card changed anyone’s points this race, but here’s whose bets they pushed around.</p>
        )}
      </div>
      <ul className="reveal">
        {r.reveal.map((x) => {
          const p = players[x.playerId];
          const imp = r.impacts.find((i) => i.cardId === x.cardId);
          return (
            <li key={x.playerId} className={biggest?.cardId === x.cardId ? 'is-biggest' : ''}>
              <div className="reveal__who">
                <Avatar name={p?.name ?? '?'} seat={p?.seat} size={52} avatar={p?.avatar} />
                <b>{p?.name}</b>
              </div>
              <RaceCard card={cards[x.cardId]} mascots={game.mascots} size="sm" />
              <div className="reveal__what">
                {x.flips.length ? (
                  <>
                    <span className="reveal__when">Flipped {x.flips.length === 1 ? 'once' : `${x.flips.length} times`}: {x.summary[0] ?? 'nothing happened'}</span>
                  </>
                ) : (
                  <span className="reveal__when">Never flipped (burned face down)</span>
                )}
                <ul className="swings">
                  {(imp?.effects ?? []).slice(0, 2).map((e) => (
                    <li key={e.playerId} className={e.delta > 0 ? 'is-win' : 'is-loss'}>
                      <Avatar name={name(e.playerId)} seat={players[e.playerId]?.seat} size={28} avatar={players[e.playerId]?.avatar} />
                      {swing(e.delta, e.playerId, x.playerId)}
                    </li>
                  ))}
                  {!imp?.effects.length &&
                    (imp?.touched.length ? (
                      imp.touched.slice(0, 2).map((t) => (
                        <li key={t.playerId + t.mascot} className={t.helped ? 'is-win is-soft' : 'is-loss is-soft'}>
                          <Avatar name={name(t.playerId)} seat={players[t.playerId]?.seat} size={28} avatar={players[t.playerId]?.avatar} />
                          {t.helped ? 'Helped' : 'Hurt'} {t.playerId === x.playerId ? 'their own' : `${name(t.playerId)}’s`} {mName(game, t.mascot)} bet
                        </li>
                      ))
                    ) : (
                      <li className="is-none">Didn’t touch anyone’s bets</li>
                    ))}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Final({ game, players }: { game: PublicGame; players: Players }) {
  const st = game.final?.standings ?? [];
  const champ = st[0];
  const cp = champ ? players[champ.playerId] : undefined;
  return (
    <section className="tvg tvg--final">
      <div className="final__champ">
        {cp?.avatar && <div className="final__pic"><Caricature a={cp.avatar} mood="excited" /></div>}
        <div>
          <Text scale="tv" tone="secondary">Champion</Text>
          <Heading level={1} scale="tv" size="hero">{champ?.name}</Heading>
          <Text scale="tv">{champ?.balance} points after {game.races} races</Text>
        </div>
      </div>
      <Leaderboard
        rows={st.map((s, i) => ({ id: s.playerId, name: s.name, seat: players[s.playerId]?.seat ?? 0, avatar: players[s.playerId]?.avatar, balance: s.balance, note: s.fortune, mood: i === 0 ? 'excited' : i === st.length - 1 ? 'crying' : undefined }))}
      />
    </section>
  );
}

/** Host-only admin panel: game controls and per-player tools, usable at any point. */
function HostMenu({ room, game, socket, onClose }: { room: RoomSnapshot; game: PublicGame | null; socket: HsSocket; onClose: () => void }) {
  const { confirm, dialog } = useConfirm('tv');
  const [notice, setNotice] = useState<string | null>(null);
  const done = (msg?: string) => (r: { ok: boolean; message?: string }) => setNotice(r.ok ? msg ?? null : r.message ?? 'That did not work.');
  const inGame = !!game && room.phase !== 'AVATARS';
  const over = game?.phase === 'FINAL_RESULTS';
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const restart = async () => {
    if (await confirm({ title: 'Restart the whole game?', body: 'Everyone stays, avatars are kept, points go back to 0 and you start again from race 1.', confirmLabel: 'Restart game', danger: true }))
      socket.emit('host:restart', (r) => (r.ok ? onClose() : done()(r)));
  };
  const endNow = async () => {
    if (await confirm({ title: 'End the game now?', body: 'Skip straight to final results with everyone’s current points. A race in progress won’t pay out.', confirmLabel: 'End game', danger: true }))
      socket.emit('host:endGame', (r) => (r.ok ? onClose() : done()(r)));
  };
  const toLobby = async () => {
    if (await confirm({ title: 'Back to the lobby?', body: 'This ends the current game. Everyone stays in the room and can play again.', confirmLabel: 'Back to lobby', danger: true }))
      socket.emit('host:backToLobby', () => onClose());
  };
  const remove = async (id: string, name: string) => {
    if (await confirm({ title: `Remove ${name}?`, body: inGame ? 'They leave the game right away and can’t rejoin this room. The game carries on without them.' : 'They leave the room and can’t rejoin it.', confirmLabel: 'Remove player', danger: true }))
      socket.emit('host:kick', id, done(`${name} was removed.`));
  };
  const adjust = (id: string, delta: number) => socket.emit('host:adjust', { playerId: id, delta }, done());

  return (
    <div className="hmenu" role="presentation" onClick={onClose}>
      <div className="hmenu__panel" role="dialog" aria-modal="true" aria-labelledby="hmenu-title" onClick={(e) => e.stopPropagation()}>
        <div className="hmenu__head">
          <Heading level={2} scale="tv" size="title" id="hmenu-title">Host controls</Heading>
          <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
        </div>
        {notice && <p className="hmenu__notice" role="status">{notice}</p>}

        <section className="hmenu__section" aria-label="Game">
          <div className="hmenu__actions">
            {inGame && !over && (
              <Button variant="secondary" onClick={() => socket.emit('host:pause', !game!.paused, done())}>
                {game!.paused ? 'Resume game' : 'Pause game'}
              </Button>
            )}
            {inGame && !over && game!.phase !== 'RACE' && (
              <Button variant="secondary" onClick={() => socket.emit('host:continue', done())}>Skip to next step</Button>
            )}
            {room.phase === 'AVATARS' && room.players.length < room.maxPlayers && (
              <Button variant="secondary" onClick={() => socket.emit('host:addBot', done('Computer player added.'))}>Add computer player</Button>
            )}
            <Button variant="secondary" onClick={restart}>Restart game</Button>
            {inGame && !over && <Button variant="secondary" onClick={endNow}>End game now</Button>}
            <Button variant="ghost" onClick={toLobby}>Back to lobby</Button>
          </div>
        </section>

        <section className="hmenu__section" aria-label="Players">
          <Text scale="tv" size="label" tone="secondary">Players</Text>
          <ul className="hmenu__players">
            {room.players.map((p) => {
              const inThisGame = !!game?.playerIds.includes(p.id);
              return (
                <li key={p.id}>
                  <Avatar name={p.name} seat={p.seat} size={48} avatar={p.avatar} away={!p.connected} />
                  <span className="hmenu__name">
                    <b>{p.name}</b>
                    <small>{p.isBot ? 'Computer' : p.connected ? 'Connected' : 'Away'}{inGame && !inThisGame ? ', watching (joined late)' : ''}</small>
                  </span>
                  {inGame && inThisGame && (
                    <span className="hmenu__points">
                      <Button variant="ghost" size="sm" onClick={() => adjust(p.id, -5)} aria-label={`Take 5 points from ${p.name}`}>−5</Button>
                      <Button variant="ghost" size="sm" onClick={() => adjust(p.id, -1)} aria-label={`Take 1 point from ${p.name}`}>−1</Button>
                      <b>{game!.balances[p.id] ?? 0}</b>
                      <Button variant="ghost" size="sm" onClick={() => adjust(p.id, 1)} aria-label={`Give 1 point to ${p.name}`}>+1</Button>
                      <Button variant="ghost" size="sm" onClick={() => adjust(p.id, 5)} aria-label={`Give 5 points to ${p.name}`}>+5</Button>
                    </span>
                  )}
                  <Button variant="danger" size="sm" onClick={() => remove(p.id, p.name)}>Remove</Button>
                </li>
              );
            })}
          </ul>
        </section>
        {dialog}
      </div>
    </div>
  );
}
