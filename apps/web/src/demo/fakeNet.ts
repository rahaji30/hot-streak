// An in-memory stand-in for Socket.IO so the real lobby server code
// (RoomManager + attachLobby) runs inside the browser for the live demo.
// Each simulated device gets a FakeClientSocket that behaves like socket.io-client:
// 'connect' / 'disconnect' events, acks, and auto-reconnect after a network drop.
import { attachLobby, type LobbyIo, type LobbySocket, type SocketData } from '../../../server/src/handlers';
import { RoomManager, DEFAULT_CONFIG } from '../../../server/src/rooms';
import { DEFAULT_TIMING, type Timing } from '../../../server/src/session';
import type { HsSocket } from '../lib/socket';

type Fn = (...args: any[]) => void; // eslint-disable-line @typescript-eslint/no-explicit-any
const LATENCY_MS = 25;
const later = (fn: () => void) => setTimeout(fn, LATENCY_MS);
const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

class ServerSide implements LobbySocket {
  data: SocketData = {};
  handlers = new Map<string, Fn[]>();
  rooms = new Set<string>();
  constructor(public id: string, private net: FakeNetwork, public client: FakeClientSocket) {}
  on(event: string, handler: Fn) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
  }
  emit(event: string, ...args: unknown[]) {
    const payload = clone(args);
    later(() => this.client.receive(event, payload));
  }
  join(room: string) {
    this.rooms.add(room);
  }
  leave(room: string) {
    this.rooms.delete(room);
  }
  /** Server kicks this connection (e.g. a newer tab took the seat). No auto-reconnect. */
  disconnect() {
    this.net.drop(this, 'io server disconnect');
  }
  fire(event: string, args: unknown[]) {
    for (const h of this.handlers.get(event) ?? []) h(...args);
  }
}

export class FakeNetwork implements LobbyIo {
  rooms = new RoomManager(DEFAULT_CONFIG);
  private conns = new Map<string, ServerSide>();
  private onConnection: ((s: LobbySocket) => void)[] = [];
  private seq = 0;
  private sweeper: ReturnType<typeof setInterval>;
  sockets = { sockets: { get: (id: string) => this.conns.get(id) } };

  constructor(joinBase: string) {
    // Demo runs a bit faster than a real game night; the host can still skip any timer.
    const timing = Object.fromEntries(Object.entries(DEFAULT_TIMING).map(([k, v]) => [k, Math.round(v * 0.6)])) as unknown as Timing;
    const lobby = attachLobby(this, this.rooms, joinBase, { timing, oddsSims: 600 });
    this.sweeper = setInterval(lobby.sweep, 5_000);
  }
  dispose() {
    clearInterval(this.sweeper);
  }
  on(_event: 'connection', handler: (s: LobbySocket) => void) {
    this.onConnection.push(handler);
  }
  to(room: string) {
    return { emit: (event: string, ...args: unknown[]) => this.inRoom(room).forEach((s) => s.emit(event, ...args)) };
  }
  in(room: string) {
    return { socketsLeave: (r: string) => this.inRoom(room).forEach((s) => s.leave(r)) };
  }
  private inRoom(room: string) {
    return [...this.conns.values()].filter((s) => s.rooms.has(room));
  }

  connect(client: FakeClientSocket): ServerSide {
    const s = new ServerSide(`sock-${++this.seq}`, this, client);
    this.conns.set(s.id, s);
    this.onConnection.forEach((h) => h(s));
    return s;
  }
  /** Connection ends. Server handlers see 'disconnect' right away; the client hears after latency. */
  drop(s: ServerSide, reason: string) {
    if (!this.conns.has(s.id)) return;
    this.conns.delete(s.id);
    s.fire('disconnect', [reason]);
    later(() => s.client.lost(reason));
  }
  deliver(s: ServerSide, event: string, args: unknown[]) {
    if (!this.conns.has(s.id)) return;
    s.fire(event, args);
  }
}

export class FakeClientSocket {
  connected = false;
  private listeners = new Map<string, Fn[]>();
  private server: ServerSide | null = null;
  private online = true;
  private closedByUser = false;
  private retry: ReturnType<typeof setTimeout> | null = null;

  constructor(private net: FakeNetwork) {
    later(() => this.open());
  }

  // ---- socket.io-client surface used by the app ----
  on(event: string, fn: Fn) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn]);
    return this;
  }
  off(event: string, fn?: Fn) {
    this.listeners.set(event, fn ? (this.listeners.get(event) ?? []).filter((f) => f !== fn) : []);
    return this;
  }
  once(event: string, fn: Fn) {
    const wrap: Fn = (...a) => (this.off(event, wrap), fn(...a));
    return this.on(event, wrap);
  }
  emit(event: string, ...args: unknown[]) {
    if (!this.connected || !this.server) return this; // like socket.io's volatile-when-offline for our purposes
    const server = this.server;
    const last = args[args.length - 1];
    const ack = typeof last === 'function' ? (last as Fn) : null;
    const payload = clone(ack ? args.slice(0, -1) : args);
    later(() => {
      const serverAck = ack ? (...res: unknown[]) => later(() => this.server === server && ack(...clone(res))) : undefined;
      this.net.deliver(server, event, serverAck ? [...payload, serverAck] : payload);
    });
    return this;
  }
  disconnect() {
    this.closedByUser = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.server) this.net.drop(this.server, 'io client disconnect');
    return this;
  }

  // ---- demo controls ----
  setOnline(online: boolean) {
    if (this.online === online) return;
    this.online = online;
    if (!online && this.server) this.net.drop(this.server, 'transport close');
    if (online && !this.connected && !this.closedByUser) this.scheduleReconnect(300);
  }

  // ---- internals ----
  private open() {
    if (this.closedByUser || !this.online || this.connected) return;
    this.server = this.net.connect(this);
    this.connected = true;
    this.dispatch('connect', []);
  }
  receive(event: string, args: unknown[]) {
    if (this.connected) this.dispatch(event, args);
  }
  lost(reason: string) {
    if (!this.connected) return;
    this.connected = false;
    this.server = null;
    this.dispatch('disconnect', [reason]);
    // socket.io-client reconnects on its own unless the server or the user closed it.
    if (reason === 'transport close' && !this.closedByUser) this.scheduleReconnect(800);
  }
  private scheduleReconnect(ms: number) {
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => this.online && this.open(), ms);
  }
  private dispatch(event: string, args: unknown[]) {
    for (const fn of [...(this.listeners.get(event) ?? [])]) fn(...args);
  }

  asHsSocket() {
    return this as unknown as HsSocket;
  }
}
