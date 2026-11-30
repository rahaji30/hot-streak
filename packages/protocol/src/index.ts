// Wire protocol shared by the server, the TV (/host) and phones (/play/:code).
// Server is authoritative: clients send intents, the server broadcasts snapshots.

/** Server-side game phases. Phase 1 implements LOBBY; the rest are reserved so
 *  later phases add states instead of rewriting this one. */
export type GamePhase =
  | 'LOBBY'
  | 'AVATARS'
  | 'PREVIEW'
  | 'DRAFT'
  | 'CARD_SUBMIT'
  | 'RACE'
  | 'FOLD_INTERMISSION'
  | 'PAYOUT'
  | 'CARD_REVEAL'
  | 'FINAL_RESULTS';

export const MAX_PLAYERS = 8;
export const MIN_PLAYERS = 2;
export const NAME_MAX = 14;

export interface PublicPlayer {
  id: string;
  name: string;
  /** 0-based seat; stable for the whole session, survives refreshes. */
  seat: number;
  connected: boolean;
  /** ms since epoch the player last disconnected, null while connected. */
  awaySince: number | null;
}

export interface RoomSnapshot {
  code: string;
  phase: GamePhase;
  locked: boolean;
  hostConnected: boolean;
  maxPlayers: number;
  minPlayers: number;
  players: PublicPlayer[];
  joinUrl: string;
  /** Seconds a disconnected lobby player keeps their seat before it is released. */
  lobbySeatHoldSeconds: number;
}

export type JoinErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'ROOM_LOCKED'
  | 'GAME_STARTED'
  | 'NAME_TAKEN'
  | 'NAME_INVALID'
  | 'KICKED'
  | 'RATE_LIMITED';

export type Ack<T> = ({ ok: true } & T) | { ok: false; error: JoinErrorCode | 'NOT_HOST' | 'BAD_REQUEST' | 'NOT_ENOUGH_PLAYERS'; message: string };

export interface HostCreateResult { code: string; hostToken: string; room: RoomSnapshot }
export interface PlayerJoinResult { playerId: string; token: string; rejoined: boolean; room: RoomSnapshot }

export interface ClientToServerEvents {
  'host:create': (ack: (res: Ack<HostCreateResult>) => void) => void;
  'host:resume': (req: { code: string; hostToken: string }, ack: (res: Ack<HostCreateResult>) => void) => void;
  'host:lock': (locked: boolean, ack?: (res: Ack<{}>) => void) => void;
  'host:kick': (playerId: string, ack?: (res: Ack<{}>) => void) => void;
  'host:start': (ack?: (res: Ack<{}>) => void) => void;
  'host:backToLobby': (ack?: (res: Ack<{}>) => void) => void;
  'host:close': (ack?: (res: Ack<{}>) => void) => void;

  'player:join': (req: { code: string; name: string; token?: string }, ack: (res: Ack<PlayerJoinResult>) => void) => void;
  'player:rename': (name: string, ack?: (res: Ack<{}>) => void) => void;
  'player:leave': (ack?: (res: Ack<{}>) => void) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomSnapshot) => void;
  'room:closed': (reason: string) => void;
  'player:kicked': () => void;
}

/** Room-code alphabet: consonants only (so codes never spell words) and no L (looks like 1). */
export const CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 4;

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);
}

/** Trim, collapse spaces, strip control chars. Emoji are allowed (they're fun);
 *  length is counted in characters, not UTF-16 units, so emoji are never cut in half. */
export function cleanName(raw: string): string {
  const s = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(s).slice(0, NAME_MAX).join('').trim();
}
