// Phone screens from avatars to final results. Phones are private: hand, tickets, bets.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AvatarParams, EmoteKind, MascotId, Mood, PrivateGame, PublicGame, Risk, RoomSnapshot } from '@hs/protocol';
import { EMOTES } from '@hs/protocol';
import { laneVars, Avatar, Badge, Button, Caricature, Emote, Heading, Leaderboard, RaceCard, RaceTrack, SafeRiskyToggle, Text, TicketCard, TimerRing, pct } from '@hs/ui';
import { AvatarBuilder } from '../components/AvatarBuilder';
import { betQuestion, lastFlipEvents, lineLabel, mName, ordinal, signed, useCountdown, usePlayers } from '../lib/gameUi';
import type { HsSocket } from '../lib/socket';

export function PlayGame({ room, game, me, playerId, socket }: { room: RoomSnapshot; game: PublicGame | null; me: PrivateGame | null; playerId: string; socket: HsSocket }) {
  const players = usePlayers(room);
  const self = room.players.find((p) => p.id === playerId);
  const secs = useCountdown(game?.deadline, game?.serverNow);
  const [error, setError] = useState<string | null>(null);
  const ack = (r: { ok: boolean; message?: string }) => setError(r.ok ? null : r.message ?? 'Something went wrong.');
  useEffect(() => setError(null), [game?.phase]);
  // Buzz when your secret card is the one being flipped.
  const flipNow = game?.race?.flip ?? 0;
  const mineFlipped = !!me?.cardFlips.includes(flipNow);
  useEffect(() => {
    if (mineFlipped) navigator.vibrate?.([80, 60, 80]);
  }, [mineFlipped, flipNow]);

  const timer = secs !== null ? <TimerRing seconds={secs} total={Math.max(secs, 120)} size={52} /> : null;
  // Follow the game's own phase: room and game updates can arrive in either order.
  const phase = room.phase === 'AVATARS' || !game ? room.phase : game.phase;
  const inGame = !!game && !!me;

  // Not part of this game (joined late or removed).
  if (phase !== 'AVATARS' && game && !me) {
    return (
      <div className="stack">
        <Heading level={1} size="title">Game in progress</Heading>
        <Text tone="secondary">You'll be in the next game. Enjoy the show on the TV!</Text>
      </div>
    );
  }

  if (phase === 'AVATARS' || !inGame) return <AvatarStep socket={socket} name={self?.name ?? ''} avatar={self?.avatar ?? null} />;

  const g = game!;
  const m = me!;
  const emoteBar = ['RACE', 'FOLD_INTERMISSION', 'PAYOUT', 'CARD_REVEAL', 'FINAL_RESULTS'].includes(phase) ? <EmoteBar socket={socket} /> : null;
  const myTicketIds = new Set(m.tickets.map((t) => t.ticketId));
  const myTickets = g.tickets.filter((t) => myTicketIds.has(t.id));
  const myMascots = myTickets.filter((t) => t.mascot).map((t) => t.mascot!) as MascotId[];

  let screen: React.ReactNode = null;

  if (phase === 'PREVIEW') {
    screen = <CardPick game={g} me={m} socket={socket} timer={timer} onAck={ack} />;
  } else if (phase === 'DRAFT') {
    const mine = g.draft.current === playerId;
    const until = g.draft.order.slice(g.draft.index).indexOf(playerId);
    const cur = g.draft.current ? players[g.draft.current] : undefined;
    screen = (
      <div className="stack">
        <div className="phead">
          <Heading level={1} size="title">{mine ? 'Your pick!' : `${cur?.name ?? 'Someone'} is picking`}</Heading>
          {mine && timer}
        </div>
        {mine ? (
          <>
            <Text tone="secondary">Pick a ticket. You'll choose Safe or Risky next.</Text>
            <div className="tickets">
              {g.tickets.filter((t) => t.available).map((t) => (
                <TicketCard key={t.id} t={t} mascots={g.mascots} onPick={() => socket.emit('game:pick', t.id, ack)} />
              ))}
            </div>
          </>
        ) : (
          <Text tone="secondary">{until > 0 ? `You're up in ${until} ${until === 1 ? 'pick' : 'picks'}.` : until === 0 ? '' : "You've made your picks."}</Text>
        )}
        {myTickets.length > 0 && (
          <>
            <Text tone="secondary" size="label">Your tickets</Text>
            <div className="tickets">{myTickets.map((t) => <TicketCard key={t.id} t={t} mascots={g.mascots} />)}</div>
          </>
        )}
      </div>
    );
  } else if (phase === 'BETS') {
    screen = m.betsIn ? (
      <div className="stack">
        <Heading level={1} size="title">Locked in</Heading>
        <Text tone="secondary">Watch the TV. The race starts when everyone's ready.</Text>
        <div className="tickets">
          {myTickets.map((t) => {
            const mt = m.tickets.find((x) => x.ticketId === t.id)!;
            return <TicketCard key={t.id} t={{ ...t, risk: mt.risk, doubled: mt.doubled }} mascots={g.mascots} />;
          })}
        </div>
      </div>
    ) : (
      <SubmitForm game={g} me={m} myTickets={myTickets} timer={timer} onSubmit={(b) => socket.emit('game:bets', b, ack)} />
    );
  } else if (phase === 'RACE' && g.race) {
    screen = (
      <div className="stack">
        <RaceTrack mascots={g.race!.mascots} defs={g.mascots} track={g.track} backEdge={g.race!.backEdge} highlight={myMascots} events={lastFlipEvents(g)} compact />
        <MyProjection game={g} playerId={playerId} />
        {m.liveBets.length > 0 && <MyLiveBets bets={m.liveBets} title="Your live bets" />}
        <Text tone="secondary" size="label">Your tickets</Text>
        <div className="tickets">
          {myTickets.map((t) => {
            const ms = t.mascot ? g.race!.mascots.find((x) => x.id === t.mascot) : undefined;
            return (
              <TicketCard key={t.id} t={t} mascots={g.mascots}>
                {ms && <span className="ticket__status">{ms.status === 'finished' ? `Finished ${ordinal(ms.place!)}` : ms.status === 'dq' ? 'Disqualified' : `On space ${ms.pos}${ms.fallen ? ', down' : ''}`}</span>}
              </TicketCard>
            );
          })}
        </div>
      </div>
    );
  } else if (phase === 'FOLD_INTERMISSION' && g.live) {
    screen = <LiveBets game={g} me={m} socket={socket} timer={timer} onAck={ack} />;
  } else if (phase === 'PAYOUT' && g.result) {
    const r = g.result!;
    const mine = r.players.find((p) => p.playerId === playerId);
    screen = (
      <div className="stack">
        <Heading level={1} size="title">{mine && mine.delta > 0 ? `You won ${mine.delta}` : mine && mine.delta < 0 ? `You lost ${-mine.delta}` : 'Even this race'}</Heading>
        <Text tone="secondary">Winner: {mName(g, r.standings[0].mascot)}. Balance: {mine?.balanceAfter ?? 0} points.</Text>
        <ul className="lines">
          {mine?.lines.map((l, i) => (
            <li key={i}>
              <span>{lineLabel(l.label)}<small>{l.detail}</small></span>
              <b className={l.amount > 0 ? 'is-win' : l.amount < 0 ? 'is-loss' : ''}>{signed(l.amount)}</b>
            </li>
          ))}
        </ul>
      </div>
    );
  } else if (phase === 'CARD_REVEAL' && g.result) {
    const x = g.result.reveal.find((r) => r.playerId === playerId);
    const imp = g.result.impacts.find((i) => i.by === playerId);
    const hitMe = g.result.impacts.flatMap((i) => i.effects.filter((e) => e.playerId === playerId && i.by !== playerId).map((e) => ({ ...e, by: i.by }))).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
    const who = (id: string) => (id === playerId ? 'you' : players[id]?.name ?? 'someone');
    screen = (
      <div className="stack">
        <Heading level={1} size="title">Your secret card</Heading>
        {x && <RaceCard card={g.race?.cards[x.cardId]} mascots={g.mascots} size="lg" />}
        <Text tone="secondary">
          {x && x.flips.length ? `It flipped as card ${x.flips.join(' and ')}. ${x.summary.join('. ')}.` : 'It never flipped: it was burned face down.'}
        </Text>
        <ul className="lines">
          {(imp?.effects ?? []).slice(0, 3).map((e) => (
            <li key={e.playerId}>
              <span>It {e.delta > 0 ? 'won' : 'cost'} {who(e.playerId)}</span>
              <b className={e.delta > 0 ? 'is-win' : 'is-loss'}>{signed(e.delta)}</b>
            </li>
          ))}
          {!imp?.effects.length &&
            (imp?.touched.length ? (
              imp.touched.slice(0, 3).map((t) => (
                <li key={t.playerId + t.mascot}>
                  <span>It {t.helped ? 'helped' : 'hurt'} {t.playerId === playerId ? 'your own' : `${players[t.playerId]?.name ?? 'someone'}'s`} {mName(g, t.mascot)} bet</span>
                  <b className={t.helped ? 'is-win' : 'is-loss'}>{t.helped ? '↑' : '↓'}</b>
                </li>
              ))
            ) : (
              <li><span>It didn't touch anyone's bets.</span></li>
            ))}
          {hitMe && (
            <li>
              <span>{players[hitMe.by]?.name ?? 'Someone'}'s card {hitMe.delta > 0 ? 'won you' : 'cost you'}</span>
              <b className={hitMe.delta > 0 ? 'is-win' : 'is-loss'}>{signed(hitMe.delta)}</b>
            </li>
          )}
        </ul>
        <Text tone="muted">Everyone's cards are on the TV.</Text>
      </div>
    );
  } else if (phase === 'FINAL_RESULTS') {
    const st = g.final?.standings ?? [];
    const mine = st.find((s) => s.playerId === playerId);
    screen = (
      <div className="stack">
        <Heading level={1} size="title">{mine?.rank === 1 ? 'You win!' : `You finished ${ordinal(mine?.rank ?? 0)}`}</Heading>
        <div className="fortune">
          <span className="fortune__amt">{mine?.balance ?? 0} points</span>
          <p>{mine?.fortune}</p>
        </div>
        <Leaderboard scale="phone" youId={playerId} rows={st.map((s) => ({ id: s.playerId, name: s.name, seat: players[s.playerId]?.seat ?? 0, avatar: players[s.playerId]?.avatar, balance: s.balance }))} />
        <Text tone="muted">The host can start another game from the TV.</Text>
      </div>
    );
  }

  return (
    <div className="pgame">
      <div className="pgame__bal">
        <Avatar name={self?.name ?? ''} seat={self?.seat} size={44} avatar={self?.avatar} mood={myMood(g, myMascots, phase, playerId)} />
        <b>{self?.name}</b>
        <Badge tone="neutral">{g.balances[playerId] ?? 0} {(g.balances[playerId] ?? 0) === 1 ? 'point' : 'points'}</Badge>
      </div>
      {g.paused && <div className="perror perror--pause" role="status">Paused by the host</div>}
      {error && <div className="perror" role="alert">{error}</div>}
      {m.secretCard && ['DRAFT', 'BETS', 'RACE', 'FOLD_INTERMISSION'].includes(phase) && (
        <MyCards game={g} me={m} inPlay={phase === 'RACE' && m.cardFlips.includes(g.race?.flip ?? -1)} />
      )}
      {screen}
      {emoteBar}
    </div>
  );
}

function AvatarStep({ socket, name, avatar }: { socket: HsSocket; name: string; avatar: AvatarParams | null }) {
  const [editing, setEditing] = useState(!avatar);
  const [saving, setSaving] = useState(false);
  if (!editing && avatar) {
    return (
      <div className="stack">
        <Heading level={1} size="title">Looking good</Heading>
        <div className="done__pic"><Caricature a={avatar} name={name} /></div>
        <Text tone="secondary">You're on the TV. The host starts race 1 when everyone's ready.</Text>
        <Button variant="secondary" onClick={() => setEditing(true)}>Change my racer</Button>
      </div>
    );
  }
  return (
    <AvatarBuilder
      name={name}
      initial={avatar}
      saving={saving}
      onSave={(a) => {
        setSaving(true);
        socket.emit('avatar:set', a, () => {
          setSaving(false);
          setEditing(false);
        });
      }}
    />
  );
}

function SubmitForm({ game, me, myTickets, timer, onSubmit }: {
  game: PublicGame;
  me: PrivateGame;
  myTickets: PublicGame['tickets'];
  timer: React.ReactNode;
  onSubmit: (b: { risks: Record<string, Risk>; doubleTicketId?: string }) => void;
}) {
  const finalRace = game.raceNo === game.races;
  const [risks, setRisks] = useState<Record<string, Risk>>(() => Object.fromEntries(me.tickets.map((t) => [t.ticketId, t.risk])));
  const [dbl, setDbl] = useState<string | undefined>(finalRace ? me.tickets[0]?.ticketId : undefined);
  return (
    <div className="stack">
      <div className="phead"><Heading level={1} size="title">Safe or Risky?</Heading>{timer}</div>
      <Text tone="secondary">Risky pays more if your pick wins, but can cost you points.{finalRace ? ' Final race: double one ticket.' : ''}</Text>
      {myTickets.length === 0 && <Text tone="secondary">No tickets this race. Sit back and cheer.</Text>}
      {myTickets.map((t) => (
        <div key={t.id} className="betrow">
          <TicketCard t={{ ...t, risk: risks[t.id] ?? 'safe', doubled: dbl === t.id }} mascots={game.mascots} highlight={dbl === t.id} />
          <div className="betrow__ctrls">
            <SafeRiskyToggle value={risks[t.id] ?? 'safe'} onChange={(v) => setRisks((r) => ({ ...r, [t.id]: v }))} />
            {finalRace && (
              <label className="dbl">
                <input type="radio" name="double" checked={dbl === t.id} onChange={() => setDbl(t.id)} /> Double this one
              </label>
            )}
          </div>
        </div>
      ))}
      <Button block onClick={() => onSubmit({ risks, doubleTicketId: dbl })}>Lock in</Button>
    </div>
  );
}

/** Scouting step: choose which card to slip into the deck, before any betting. */
function CardPick({ game, me, socket, timer, onAck }: { game: PublicGame; me: PrivateGame; socket: HsSocket; timer: React.ReactNode; onAck: (r: { ok: boolean; message?: string }) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  if (me.secretCard) {
    return (
      <div className="stack">
        <div className="phead"><Heading level={1} size="title">Your card is in</Heading>{timer}</div>
        <div className="mycard"><RaceCard card={me.secretCard} mascots={game.mascots} size="lg" /></div>
        <Text tone="secondary">It's shuffled into race {game.raceNo}'s deck. Nobody else knows it's yours. The draft starts once everyone's card is in.</Text>
        <Text tone="secondary" size="label">Your other cards (for later races)</Text>
        <div className="hand">{me.hand.map((c) => <RaceCard key={c.id} card={c} mascots={game.mascots} size="sm" dim />)}</div>
      </div>
    );
  }
  return (
    <div className="stack">
      <div className="phead"><Heading level={1} size="title">Pick your secret card</Heading>{timer}</div>
      <Text tone="secondary">Slip one card into race {game.raceNo}'s deck before anyone bets. Check the scouting report on the TV.</Text>
      <div className="hand">
        {me.hand.map((c) => <RaceCard key={c.id} card={c} mascots={game.mascots} size="md" selected={pick === c.id} onClick={() => setPick(c.id)} />)}
      </div>
      <ul className="oddslist">
        {game.mascots.map((x) => (
          <li key={x.id} style={laneVars(x.color)}>
            <span className="oddslist__emoji">{x.emoji}</span>
            <b>{x.name}</b>
            <span>{pct(game.odds?.win[x.id])} to win</span>
          </li>
        ))}
      </ul>
      <Button block disabled={!pick} onClick={() => pick && socket.emit('game:card', pick, onAck)}>
        {pick ? 'Put this card in' : 'Tap a card first'}
      </Button>
    </div>
  );
}

/** Always-visible reminder of the card you put in (and the rest of your hand). */
function MyCards({ game, me, inPlay }: { game: PublicGame; me: PrivateGame; inPlay: boolean }) {
  return (
    <div className={`mycards${inPlay ? ' is-inplay' : ''}`}>
      <div className="mycards__main">
        <RaceCard card={me.secretCard} mascots={game.mascots} size="sm" />
        <span className="mycards__label">{inPlay ? 'Your card is in play!' : 'Your card in the deck'}</span>
      </div>
      {me.hand.length > 0 && (
        <div className="mycards__rest" aria-label="Your other cards">
          {me.hand.map((c) => <RaceCard key={c.id} card={c} mascots={game.mascots} size="sm" dim />)}
        </div>
      )}
    </div>
  );
}

const liveWin = (b: { stake: number; multiple: number }) => Math.max(1, Math.round(b.stake * (b.multiple - 1)));

/** Your live bets so far: what you backed, what you staked, what it pays. */
function MyLiveBets({ bets, title }: { bets: PrivateGame['liveBets']; title: string }) {
  return (
    <div className="mylive" aria-live="polite">
      <span className="mylive__head">{title}</span>
      <ul>
        {bets.map((b, i) => (
          <li key={`${b.marketId}-${i}`}>
            <span className={`mylive__side is-${b.side}`}>{b.side === 'yes' ? 'Yes' : 'No'}</span>
            <span className="mylive__q">{betQuestion(b.question)}?</span>
            <span className="mylive__amt"><b>+{liveWin(b)}</b><small>risk {b.stake}</small></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Where you'd stand if the race ended right now. */
function MyProjection({ game, playerId }: { game: PublicGame; playerId: string }) {
  const rows = game.race?.projection ?? [];
  const i = rows.findIndex((r) => r.playerId === playerId);
  if (i < 0) return null;
  const r = rows[i];
  return (
    <div className="myproj">
      <span>If it ended now</span>
      <b>{ordinal(i + 1)} of {rows.length}</b>
      <span className="myproj__pts">{r.projected} pts <small className={r.delta > 0 ? 'is-win' : r.delta < 0 ? 'is-loss' : ''}>({r.delta > 0 ? `+${r.delta}` : r.delta < 0 ? `−${-r.delta}` : '±0'})</small></span>
    </div>
  );
}

function LiveBets({ game, me, socket, timer, onAck }: { game: PublicGame; me: PrivateGame; socket: HsSocket; timer: React.ReactNode; onAck: (r: { ok: boolean; message?: string }) => void }) {
  const left = Math.max(0, me.liveCap - me.liveStaked);
  const [stake, setStake] = useState(1);
  useEffect(() => setStake((s) => Math.max(1, Math.min(s, left || 1))), [left]);
  const fold = game.race?.foldsDone ?? 0;
  const myBets = me.liveBets.filter((b) => b.fold === fold);
  return (
    <div className="stack">
      <div className="phead"><Heading level={1} size="title">Live bets</Heading>{timer}</div>
      <Text tone="secondary">Everyone gets {me.liveCap} points to bet each break, one bet per question. <b>{left} left.</b></Text>
      {myBets.length > 0 && <MyLiveBets bets={myBets} title="Your bets this break" />}
      {left > 0 && (
        <div className="stake">
          <span>Stake</span>
          <Button variant="secondary" size="sm" onClick={() => setStake((s) => Math.max(1, s - 1))} aria-label="Less">−</Button>
          <b>{stake}</b>
          <Button variant="secondary" size="sm" onClick={() => setStake((s) => Math.min(left, s + 1))} aria-label="More">+</Button>
        </div>
      )}
      <ul className="markets">
        {game.live!.markets.map((mk) => (
          <li key={mk.id}>
            <span className="markets__q">{mk.question}?</span>
            {(['yes', 'no'] as const).map((side) => {
              const s = mk[side];
              return (
                <Button
                  key={side}
                  size="sm"
                  variant={side === 'yes' ? 'primary' : 'secondary'}
                  disabled={s.locked || left <= 0 || me.liveDone || myBets.some((b) => b.marketId === mk.id)}
                  onClick={() => socket.emit('game:live', { marketId: mk.id, side, stake }, onAck)}
                >
                  {side === 'yes' ? 'Yes' : 'No'} {s.locked ? '🔒' : `${s.multiple}×`}
                </Button>
              );
            })}
          </li>
        ))}
      </ul>
      <Button block variant={me.liveDone ? 'secondary' : 'primary'} disabled={me.liveDone} onClick={() => socket.emit('game:liveDone', onAck)}>
        {me.liveDone ? 'Done. Waiting for the others' : "I'm done betting"}
      </Button>
    </div>
  );
}

function EmoteBar({ socket }: { socket: HsSocket }) {
  const [cool, setCool] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(t.current), []);
  const send = (k: EmoteKind) => {
    if (cool) return;
    socket.emit('emote', k);
    navigator.vibrate?.(20);
    setCool(true);
    t.current = setTimeout(() => setCool(false), 2000);
  };
  return (
    <div className={`emotebar${cool ? ' is-cool' : ''}`} aria-label="Send a reaction to the TV">
      {EMOTES.map((k) => <Emote key={k} kind={k} onClick={() => send(k)} />)}
    </div>
  );
}

/** Your character's face on your phone: it reacts to what just happened to the animals you bet on. */
function myMood(g: PublicGame, mine: MascotId[], phase: string, playerId?: string): Mood {
  if (phase === 'PAYOUT' && g.result) {
    const d = g.result.players.find((p) => p.playerId === playerId)?.delta ?? 0;
    return d > 5 ? 'excited' : d > 0 ? 'overconfident' : d < 0 ? 'crying' : 'confused';
  }
  if (phase !== 'RACE' || !g.race || !mine.length) return phase === 'FOLD_INTERMISSION' ? 'competitive' : 'neutral';
  const evs = lastFlipEvents(g).filter((e) => 'mascot' in e && mine.includes(e.mascot as MascotId));
  const hitMine = lastFlipEvents(g).some((e) => e.type === 'COLLIDED' && mine.includes(e.victim));
  const t = (k: string) => evs.find((e) => e.type === k);
  const fin = t('FINISHED') as { place: number } | undefined;
  if (t('DQ')) return 'crying';
  if (fin) return fin.place === 1 ? 'excited' : fin.place <= 2 ? 'overconfident' : 'confused';
  if (hitMine) return 'angry';
  if (t('FELL')) return 'shocked';
  const mv = t('MOVED') as { crawling: boolean; to: number; from: number } | undefined;
  if (mv?.crawling) return 'exhausted';
  if (mv && mv.to < mv.from) return 'panicked';
  if (mv && mv.to - mv.from >= 3) return 'excited';
  const close = g.race.mascots.some((m) => mine.includes(m.id) && m.status === 'racing' && m.pos >= g.track.finalStretchFrom);
  return close ? 'panicked' : 'neutral';
}
