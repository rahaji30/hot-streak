// A whole game over real sockets: 2 humans + 2 bots, 3 races, live bets, final results.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { Ack, ClientToServerEvents, GameStateMessage, HostCreateResult, PlayerJoinResult, ServerToClientEvents, EmoteMessage } from '@hs/protocol';
import { randomAvatar } from '@hs/protocol';
import { startServer, type RunningServer } from '../src/server.js';
import { TEST_TIMING } from '../src/session.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
let server: RunningServer;
const clients: Client[] = [];
const client = () => {
  const c: Client = connect(server.url, { transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(c);
  return c;
};
const connected = (c: Client) => new Promise<void>((r) => (c.connected ? r() : c.once('connect', () => r())));
const call = <T,>(fn: (done: (r: Ack<T>) => void) => void) => new Promise<Ack<T>>((r) => fn(r));

beforeAll(async () => {
  server = await startServer({ port: 0, joinBase: 'http://x:3000', timing: TEST_TIMING, oddsSims: 50 });
});
afterAll(async () => {
  clients.forEach((c) => c.disconnect());
  await server.close();
});

describe('full game', () => {
  it('2 humans + 2 bots play 3 races to final results; hidden info stays hidden', async () => {
    const host = client();
    await connected(host);
    const created = await call<HostCreateResult>((d) => host.emit('host:create', d));
    if (!created.ok) throw new Error();
    const code = created.code;

    const humans = [client(), client()];
    await Promise.all(humans.map(connected));
    const joins = await Promise.all(humans.map((h, i) => call<PlayerJoinResult>((d) => h.emit('player:join', { code, name: `Human ${i + 1}` }, d))));
    const ids = joins.map((j) => (j.ok ? j.playerId : ''));
    await call((d) => host.emit('host:addBot', d));
    await call((d) => host.emit('host:addBot', d));

    // Phase 2: avatars + emotes
    await call((d) => host.emit('host:start', d));
    await call((d) => humans[0].emit('avatar:set', randomAvatar(Math.random, 'H1'), d));
    const emoteSeen = new Promise<EmoteMessage>((r) => host.once('emote', r));
    humans[0].emit('emote', '🔥');
    expect((await emoteSeen).kind).toBe('🔥');

    // Each human plays automatically off its own game:state.
    const leaks: string[] = [];
    const seenPhases = new Set<string>();
    let sawFold = false;
    let sawCardInPlay = false;
    humans.forEach((h, i) => {
      const me = ids[i];
      let lastPhase = '';
      h.on('game:state', ({ game, me: priv }: GameStateMessage) => {
        if (!game || !priv) return;
        seenPhases.add(game.phase);
        if (priv.playerId !== me) leaks.push('wrong private view');
        if (JSON.stringify(game).includes('"hand"')) leaks.push('hand in public view');
        if (priv.cardFlips.length) sawCardInPlay = true;
        if (game.phase === 'DRAFT' && game.draft.current === me) {
          const t = game.tickets.find((x) => x.available);
          if (t) h.emit('game:pick', t.id);
        }
        if (game.phase === 'PREVIEW' && !priv.secretCard && lastPhase !== `card${game.raceNo}`) {
          lastPhase = `card${game.raceNo}`;
          h.emit('game:card', priv.hand[0].id);
        }
        if (game.phase === 'DRAFT' && !priv.secretCard) leaks.push('secret card missing during draft');
        if (game.phase === 'BETS' && !priv.betsIn && lastPhase !== `bets${game.raceNo}`) {
          lastPhase = `bets${game.raceNo}`;
          const risks = Object.fromEntries(priv.tickets.map((t, k) => [t.ticketId, k === 0 ? ('risky' as const) : ('safe' as const)]));
          h.emit('game:bets', { risks, doubleTicketId: priv.tickets[1]?.ticketId });
        }
        if (game.cardsIn.length && JSON.stringify(game).includes(priv.secretCard?.id ?? '§') && game.phase !== 'RACE' && game.phase !== 'FOLD_INTERMISSION' && game.phase !== 'PAYOUT' && game.phase !== 'CARD_REVEAL' && game.phase !== 'FINAL_RESULTS') leaks.push('secret card id in public view before race');
        if (game.phase === 'FOLD_INTERMISSION' && !priv.liveDone) {
          sawFold = true;
          const m = game.live!.markets.find((x) => !x.yes.locked);
          if (m && priv.liveStaked === 0) h.emit('game:live', { marketId: m.id, side: 'yes', stake: 1 });
          h.emit('game:liveDone');
        }
      });
    });

    // Host: start the game from AVATARS and keep pressing continue on the slow screens.
    const final = new Promise<GameStateMessage>((resolve) => {
      host.on('game:state', (s) => {
        if (s.game?.phase === 'FINAL_RESULTS') resolve(s);
        if (s.game && s.me) leaks.push('host got a private view');
      });
    });
    await call((d) => host.emit('host:continue', d));
    const done = await final;
    await new Promise((r) => setTimeout(r, 150));

    console.log('phases seen by phones:', [...seenPhases].join(' '));
    expect(leaks).toEqual([]);
    expect([...seenPhases]).toEqual(expect.arrayContaining(['PREVIEW', 'DRAFT', 'BETS', 'RACE', 'PAYOUT', 'CARD_REVEAL', 'FINAL_RESULTS']));
    const g = done.game!;
    expect(g.history).toHaveLength(3);
    expect(g.final!.standings).toHaveLength(4);
    for (const s of g.final!.standings) expect(s.fortune.length).toBeGreaterThan(10);
    console.log('fold seen:', sawFold, '| card-in-play seen:', sawCardInPlay, '| final:', g.final!.standings.map((s) => `${s.name} ${s.balance}`).join(', '));

    // Play again keeps everyone and starts race 1.
    const again = new Promise<GameStateMessage>((r) => host.on('game:state', (s) => s.game?.phase === 'PREVIEW' && s.game.raceNo === 1 && r(s)));
    await call((d) => host.emit('host:playAgain', d));
    expect((await again).game!.playerIds).toHaveLength(4);
    await call((d) => host.emit('host:backToLobby', d));
  }, 60_000);
});
