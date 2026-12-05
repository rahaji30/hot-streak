// Host admin controls mid-game: pause/resume, adjust points, remove a player, end now, restart.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { Ack, ClientToServerEvents, GameStateMessage, HostCreateResult, PlayerJoinResult, ServerToClientEvents } from '@hs/protocol';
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
const call = <T = {},>(fn: (done: (r: Ack<T>) => void) => void) => new Promise<Ack<T>>((r) => fn(r));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  server = await startServer({ port: 0, joinBase: 'http://x:3000', timing: { ...TEST_TIMING, flipMs: 30 }, oddsSims: 50 });
});
afterAll(async () => {
  clients.forEach((c) => c.disconnect());
  await server.close();
});

describe('host admin controls', () => {
  it('pause, adjust points, remove a player, end now, restart', async () => {
    const host = client();
    await connected(host);
    const created = await call<HostCreateResult>((d) => host.emit('host:create', d));
    if (!created.ok) throw new Error();
    let latest: GameStateMessage = { game: null, me: null };
    host.on('game:state', (s) => (latest = s));
    const phone = client();
    await connected(phone);
    const j = await call<PlayerJoinResult>((d) => phone.emit('player:join', { code: created.code, name: 'Kid' }, d));
    if (!j.ok) throw new Error();
    let kicked = false;
    phone.on('player:kicked', () => (kicked = true));
    for (let i = 0; i < 3; i++) await call((d) => host.emit('host:addBot', d));
    await call((d) => host.emit('host:start', d));
    await call((d) => host.emit('host:continue', d)); // AVATARS → game

    // Players can't use admin controls.
    expect(await call((d) => phone.emit('host:pause', true, d))).toMatchObject({ ok: false, error: 'NOT_HOST' });

    // Wait until the race is running, then pause: flips stop.
    for (let i = 0; i < 200 && latest.game?.phase !== 'RACE'; i++) await sleep(20);
    expect(latest.game?.phase).toBe('RACE');
    await call((d) => host.emit('host:pause', true, d));
    await sleep(50);
    const flipAtPause = latest.game!.race!.flip;
    expect(latest.game!.paused).toBe(true);
    await sleep(300);
    expect(latest.game!.race!.flip).toBe(flipAtPause);

    // Adjust points while paused.
    const before = latest.game!.balances[j.playerId];
    await call((d) => host.emit('host:adjust', { playerId: j.playerId, delta: 5 }, d));
    await sleep(30);
    expect(latest.game!.balances[j.playerId]).toBe(before + 5);
    await call((d) => host.emit('host:adjust', { playerId: j.playerId, delta: -999 }, d));
    await sleep(30);
    expect(latest.game!.balances[j.playerId]).toBe(0);

    // Resume: flips continue.
    await call((d) => host.emit('host:pause', false, d));
    for (let i = 0; i < 100 && (latest.game!.race?.flip ?? 0) === flipAtPause && latest.game!.phase === 'RACE'; i++) await sleep(20);
    expect(latest.game!.paused).toBe(false);

    // Remove the human mid-game: the game keeps going with the bots.
    await call((d) => host.emit('host:kick', j.playerId, d));
    await sleep(50);
    expect(kicked).toBe(true);
    expect(latest.game!.playerIds).not.toContain(j.playerId);
    expect(latest.game!.playerIds).toHaveLength(3);

    // End now → final results with current points.
    await call((d) => host.emit('host:endGame', d));
    await sleep(50);
    expect(latest.game!.phase).toBe('FINAL_RESULTS');
    expect(latest.game!.final!.standings).toHaveLength(3);

    // Restart → fresh game, race 1, balances reset.
    const restarted = new Promise<GameStateMessage>((r) => host.on('game:state', (s) => s.game?.phase === 'PREVIEW' && r(s)));
    await call((d) => host.emit('host:restart', d));
    const fresh = (await restarted).game!;
    expect(fresh.raceNo).toBe(1);
    expect(Object.values(fresh.balances).every((b) => b === 0)).toBe(true);
  }, 30_000);
});
