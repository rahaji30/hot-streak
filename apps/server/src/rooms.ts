// Pure room/lobby logic — no sockets, no Node APIs (runs in the browser demo too). The socket layer (server.ts) calls these
// methods and broadcasts snapshots. Everything here is unit-testable with a fake clock.
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  cleanName,
  normalizeCode,
  randomAvatar,
  goofyAvatar,
  type AvatarParams,
  type GamePhase,
  type JoinErrorCode,
  type RoomSnapshot,
} from '@hs/protocol';

/** Minimal interface so rooms.ts doesn't import the game session (keeps it browser-safe and testable). */
export interface RoomGame {
  dispose(): void;
  removePlayer(playerId: string): void;
  presenceChanged(): void;
}

const BOT_NAMES = ['Bot Biscuit', 'Bot Noodle', 'Bot Pretzel', 'Bot Waffle', 'Bot Pickle', 'Bot Muffin', 'Bot Taco', 'Bot Nacho'];

export interface RoomConfig {
  /** How long a disconnected player keeps their seat while the room is in LOBBY. */
  lobbySeatHoldMs: number;
  /** How long an empty room (host gone, no one connected) lives before cleanup. */
  idleRoomTtlMs: number;
  maxPlayers: number;
}

export const DEFAULT_CONFIG: RoomConfig = {
  lobbySeatHoldMs: 3 * 60_000,
  idleRoomTtlMs: 45 * 60_000,
  maxPlayers: MAX_PLAYERS,
};

export interface Player {
  id: string;
  /** Secret guest token kept in the phone's localStorage. Never broadcast. */
  token: string;
  name: string;
  seat: number;
  connected: boolean;
  awaySince: number | null;
  isBot?: boolean;
  avatar: AvatarParams | null;
}

export interface Room {
  code: string;
  hostToken: string;
  hostConnected: boolean;
  phase: GamePhase;
  locked: boolean;
  players: Player[];
  kickedTokens: Set<string>;
  createdAt: number;
  lastActivity: number;
  game: RoomGame | null;
}

export type JoinOutcome =
  | { ok: true; player: Player; rejoined: boolean }
  | { ok: false; error: JoinErrorCode; message: string };

const MESSAGES: Record<JoinErrorCode, string> = {
  ROOM_NOT_FOUND: "We couldn't find that room. Check the code on the TV.",
  ROOM_FULL: 'This room is full (8 players).',
  ROOM_LOCKED: 'The host locked this room. Ask them to unlock it.',
  GAME_STARTED: 'This game already started. Hang tight for the next one!',
  NAME_TAKEN: 'Someone already has that name. Try a nickname!',
  NAME_INVALID: 'Type a name first.',
  KICKED: 'The host removed you from this room.',
  RATE_LIMITED: 'Slow down a sec and try again.',
};

const fail = (error: JoinErrorCode): JoinOutcome => ({ ok: false, error, message: MESSAGES[error] });

export class RoomManager {
  private rooms = new Map<string, Room>();

  constructor(
    private config: RoomConfig = DEFAULT_CONFIG,
    private now: () => number = Date.now,
    private random: (n: number) => number = (n) => globalThis.crypto.getRandomValues(new Uint8Array(1))[0] % n,
  ) {}

  get size() {
    return this.rooms.size;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(normalizeCode(code));
  }

  createRoom(): Room {
    let code = '';
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[this.random(CODE_ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    const room: Room = {
      code,
      hostToken: globalThis.crypto.randomUUID(),
      hostConnected: true,
      phase: 'LOBBY',
      locked: false,
      players: [],
      kickedTokens: new Set(),
      createdAt: this.now(),
      lastActivity: this.now(),
      game: null,
    };
    this.rooms.set(code, room);
    return room;
  }

  /** Host reclaims their room after a refresh/crash of the TV page. */
  resumeHost(code: string, hostToken: string): Room | null {
    const room = this.get(code);
    if (!room || room.hostToken !== hostToken) return null;
    room.hostConnected = true;
    room.lastActivity = this.now();
    return room;
  }

  join(code: string, rawName: string, token?: string): JoinOutcome {
    const room = this.get(code);
    if (!room) return fail('ROOM_NOT_FOUND');
    this.expireSeats(room);

    // 1. Returning player (refresh, phone locked, Wi-Fi blip): reclaim the same seat.
    if (token) {
      if (room.kickedTokens.has(token)) return fail('KICKED');
      const existing = room.players.find((p) => p.token === token);
      if (existing) {
        existing.connected = true;
        existing.awaySince = null;
        room.lastActivity = this.now();
        return { ok: true, player: existing, rejoined: true };
      }
    }

    // 2. New player.
    if (room.phase !== 'LOBBY') return fail('GAME_STARTED');
    if (room.locked) return fail('ROOM_LOCKED');
    if (room.players.length >= this.config.maxPlayers) return fail('ROOM_FULL');
    const name = cleanName(rawName);
    if (!name) return fail('NAME_INVALID');
    if (this.nameTaken(room, name)) return fail('NAME_TAKEN');

    const player: Player = {
      id: globalThis.crypto.randomUUID().slice(0, 8),
      token: token && token.length >= 16 ? token : globalThis.crypto.randomUUID(),
      name,
      seat: this.lowestFreeSeat(room),
      connected: true,
      awaySince: null,
      avatar: null,
    };
    room.players.push(player);
    room.players.sort((a, b) => a.seat - b.seat);
    room.lastActivity = this.now();
    return { ok: true, player, rejoined: false };
  }

  /** Computer player for testing or small groups. Always "connected". */
  addBot(room: Room): JoinOutcome {
    if (room.phase !== 'LOBBY' && room.phase !== 'AVATARS') return fail('GAME_STARTED');
    if (room.players.length >= this.config.maxPlayers) return fail('ROOM_FULL');
    const name = BOT_NAMES.find((n) => !this.nameTaken(room, n)) ?? `Bot ${room.players.length + 1}`;
    const player: Player = {
      id: globalThis.crypto.randomUUID().slice(0, 8),
      token: globalThis.crypto.randomUUID(),
      name,
      seat: this.lowestFreeSeat(room),
      connected: true,
      awaySince: null,
      isBot: true,
      avatar: Math.random() < 0.35 ? goofyAvatar(randomAvatar(Math.random, name.replace('Bot ', ''))) : randomAvatar(Math.random, name.replace('Bot ', '')),
    };
    room.players.push(player);
    room.players.sort((a, b) => a.seat - b.seat);
    return { ok: true, player, rejoined: false };
  }

  setAvatar(room: Room, playerId: string, avatar: AvatarParams) {
    const p = room.players.find((x) => x.id === playerId);
    if (p) p.avatar = avatar;
  }

  rename(room: Room, playerId: string, rawName: string): JoinOutcome {
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return fail('ROOM_NOT_FOUND');
    const name = cleanName(rawName);
    if (!name) return fail('NAME_INVALID');
    if (this.nameTaken(room, name, playerId)) return fail('NAME_TAKEN');
    player.name = name;
    return { ok: true, player, rejoined: true };
  }

  disconnect(room: Room, playerId: string) {
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;
    player.connected = false;
    player.awaySince = this.now();
  }

  leave(room: Room, playerId: string) {
    room.players = room.players.filter((p) => p.id !== playerId);
  }

  kick(room: Room, playerId: string): Player | undefined {
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return undefined;
    room.kickedTokens.add(player.token);
    this.leave(room, playerId);
    room.game?.removePlayer(playerId);
    return player;
  }

  setLocked(room: Room, locked: boolean) {
    room.locked = locked;
  }

  /** Phase 1 ends at the lobby; "start" advances to AVATARS (built in Phase 2). */
  start(room: Room): { ok: true } | { ok: false; message: string } {
    if (room.phase !== 'LOBBY') return { ok: false, message: 'Game already started.' };
    this.expireSeats(room);
    if (room.players.length < MIN_PLAYERS) return { ok: false, message: `Need at least ${MIN_PLAYERS} players.` };
    room.phase = 'AVATARS';
    room.locked = true;
    return { ok: true };
  }

  backToLobby(room: Room) {
    room.game?.dispose();
    room.game = null;
    room.phase = 'LOBBY';
    room.locked = false;
  }

  close(code: string) {
    this.get(code)?.game?.dispose();
    this.rooms.delete(normalizeCode(code));
  }

  /** In LOBBY, seats of players who've been gone too long are released.
   *  Once the game starts, seats are held for the whole game. */
  expireSeats(room: Room): Player[] {
    if (room.phase !== 'LOBBY') return [];
    const cutoff = this.now() - this.config.lobbySeatHoldMs;
    const expired = room.players.filter((p) => !p.connected && p.awaySince !== null && p.awaySince <= cutoff);
    if (expired.length) room.players = room.players.filter((p) => !expired.includes(p));
    return expired;
  }

  /** Remove rooms nobody has touched in a long time and that have no live connection. */
  sweep(): string[] {
    const removed: string[] = [];
    for (const room of this.rooms.values()) {
      this.expireSeats(room);
      const anyoneHere = room.hostConnected || room.players.some((p) => p.connected);
      if (!anyoneHere && this.now() - room.lastActivity > this.config.idleRoomTtlMs) {
        room.game?.dispose();
        this.rooms.delete(room.code);
        removed.push(room.code);
      }
    }
    return removed;
  }

  touch(room: Room) {
    room.lastActivity = this.now();
  }

  snapshot(room: Room, joinBase: string): RoomSnapshot {
    return {
      code: room.code,
      phase: room.phase,
      locked: room.locked,
      hostConnected: room.hostConnected,
      maxPlayers: this.config.maxPlayers,
      minPlayers: MIN_PLAYERS,
      players: room.players.map(({ id, name, seat, connected, awaySince, isBot, avatar }) => ({ id, name, seat, connected, awaySince, isBot, avatar })),
      joinUrl: `${joinBase.replace(/\/$/, '')}/play/${room.code}`,
      lobbySeatHoldSeconds: Math.round(this.config.lobbySeatHoldMs / 1000),
    };
  }

  private nameTaken(room: Room, name: string, exceptId?: string) {
    const key = name.toLocaleLowerCase();
    return room.players.some((p) => p.id !== exceptId && p.name.toLocaleLowerCase() === key);
  }

  private lowestFreeSeat(room: Room) {
    const taken = new Set(room.players.map((p) => p.seat));
    let seat = 0;
    while (taken.has(seat)) seat++;
    return seat;
  }
}
