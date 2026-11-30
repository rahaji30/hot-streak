// End-to-end over real sockets: the Phase 1 "done when" criteria.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, PlayerJoinResult, RoomSnapshot, ServerToClientEvents, Ack, HostCreateResult } from '@hs/protocol';
import { startServer, type RunningServer } from '../src/server.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
let server: RunningServer;
const clients: Client[] = [];

const client = () => {
  const c: Client = connect(server.url, { transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(c);
  return c;
};
const connected = (c: Client) => new Promise<void>((r) => (c.connected ? r() : c.once('connect', () => r())));
const createHost = async () => {
  const host = client();
  await connected(host);
  const res = await new Promise<Ack<HostCreateResult>>((r) => host.emit('host:create', r));
  if (!res.ok) throw new Error(res.message);
  return { host, ...res };
};
const join = (c: Client, code: string, name: string, token?: string) =>
  new Promise<Ack<PlayerJoinResult>>((r) => c.emit('player:join', { code, name, token }, r));
const nextState = (c: Client, pred: (s: RoomSnapshot) => boolean) =>
  new Promise<RoomSnapshot>((resolve) => {
    const h = (s: RoomSnapshot) => pred(s) && (c.off('room:state', h), resolve(s));
    c.on('room:state', h);
  });

beforeAll(async () => {
  server = await startServer({ port: 0, joinBase: 'http://192.168.1.50:3000' });
});
afterAll(async () => {
  clients.forEach((c) => c.disconnect());
  await server.close();
});

describe('Phase 1 done-when', () => {
  it('8 phones join at once and the TV sees all 8 — well under 30 s', async () => {
    const { host, code, room } = await createHost();
    expect(room.joinUrl).toBe(`http://192.168.1.50:3000/play/${code}`);
    const started = performance.now();
    const tvSeesEight = nextState(host, (s) => s.players.length === 8);
    const phones = Array.from({ length: 8 }, client);
    const results = await Promise.all(phones.map(async (p, i) => (await connected(p), join(p, code, `Player ${i + 1}`))));
    const snap = await tvSeesEight;
    const elapsed = performance.now() - started;
    console.log(`8 phones joined in ${elapsed.toFixed(0)} ms`);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(new Set(snap.players.map((p) => p.seat))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
    expect(elapsed).toBeLessThan(30_000);
    const ninth = client();
    await connected(ninth);
    expect(await join(ninth, code, 'Ninth')).toMatchObject({ ok: false, error: 'ROOM_FULL' });
  });

  it('a phone refresh keeps the seat (new socket + stored token)', async () => {
    const { host, code } = await createHost();
    const a = client(), b = client();
    await Promise.all([connected(a), connected(b)]);
    await join(a, code, 'Mom');
    const first = await join(b, code, 'Uncle Joe');
    if (!first.ok) throw new Error();

    // "Refresh": the page dies...
    const tvSeesAway = nextState(host, (s) => s.players.some((p) => p.name === 'Uncle Joe' && !p.connected));
    b.disconnect();
    const away = await tvSeesAway;
    expect(away.players).toHaveLength(2);

    // ...and comes back with the token from localStorage.
    const tvSeesBack = nextState(host, (s) => s.players.every((p) => p.connected));
    const b2 = client();
    await connected(b2);
    const again = await join(b2, code, '', first.token);
    expect(again).toMatchObject({ ok: true, rejoined: true, playerId: first.playerId });
    const back = await tvSeesBack;
    const joe = back.players.find((p) => p.id === first.playerId)!;
    expect(joe.seat).toBe(1);
    expect(joe.name).toBe('Uncle Joe');
    expect(back.players).toHaveLength(2);
  });

  it('opening the game in a second tab retires the old tab, not the seat', async () => {
    const { code } = await createHost();
    const tab1 = client();
    await connected(tab1);
    const r = await join(tab1, code, 'Kid');
    if (!r.ok) throw new Error();
    const tab1Closed = new Promise<void>((res) => tab1.once('disconnect', () => res()));
    const tab2 = client();
    await connected(tab2);
    expect(await join(tab2, code, '', r.token)).toMatchObject({ ok: true, rejoined: true });
    await tab1Closed;
    expect(server.rooms.get(code)!.players).toHaveLength(1);
    expect(server.rooms.get(code)!.players[0].connected).toBe(true);
  });

  it('TV refresh: host resumes the same room with its token; players are untouched', async () => {
    const { host, code, hostToken } = await createHost();
    const p = client();
    await connected(p);
    await join(p, code, 'Aunt Rosa');
    const phoneSeesHostGone = nextState(p, (s) => !s.hostConnected);
    host.disconnect();
    await phoneSeesHostGone;
    const tv2 = client();
    await connected(tv2);
    const res = await new Promise<Ack<HostCreateResult>>((r) => tv2.emit('host:resume', { code, hostToken }, r));
    expect(res).toMatchObject({ ok: true, code });
    if (res.ok) expect(res.room.players.map((x) => x.name)).toEqual(['Aunt Rosa']);
    const bad = await new Promise<Ack<HostCreateResult>>((r) => tv2.emit('host:resume', { code, hostToken: 'x' }, r));
    expect(bad.ok).toBe(false);
  });

  it('host controls: lock, kick, start; players cannot use host actions', async () => {
    const { host, code } = await createHost();
    const a = client(), b = client(), c = client();
    await Promise.all([a, b, c].map(connected));
    await join(a, code, 'A');
    const rb = await join(b, code, 'B');
    if (!rb.ok) throw new Error();

    // A phone tries to start the game: refused.
    const sneaky = await new Promise<Ack<{}>>((r) => a.emit('host:start', r));
    expect(sneaky).toMatchObject({ ok: false, error: 'NOT_HOST' });

    await new Promise((r) => host.emit('host:lock', true, r));
    expect(await join(c, code, 'C')).toMatchObject({ ok: false, error: 'ROOM_LOCKED' });
    await new Promise((r) => host.emit('host:lock', false, r));

    const kicked = new Promise<void>((r) => b.once('player:kicked', () => r()));
    await new Promise((r) => host.emit('host:kick', rb.playerId, r));
    await kicked;
    expect(await join(b, code, 'B', rb.token)).toMatchObject({ ok: false, error: 'KICKED' });

    expect(await join(c, code, 'C')).toMatchObject({ ok: true });
    const phoneSeesStart = nextState(a, (s) => s.phase === 'AVATARS');
    expect(await new Promise<Ack<{}>>((r) => host.emit('host:start', r))).toMatchObject({ ok: true });
    expect((await phoneSeesStart).locked).toBe(true);
  });
});
