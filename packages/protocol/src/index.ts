// Wire protocol shared by the server, the TV (/host) and phones (/play/:code).
// Server is authoritative: clients send intents, the server broadcasts snapshots.
import type {
  LiveBet,
  LiveMarket,
  MascotDef,
  MascotId,
  MascotState,
  RaceEvent,
  RaceResult,
  Risk,
  SubmitBets,
  TrackConfig,
} from '@hs/engine';

export type { LiveBet, LiveMarket, MascotDef, MascotId, MascotState, RaceEvent, RaceResult, Risk, SubmitBets, TrackConfig };

/** Server-side game phases. */
export type GamePhase =
  | 'LOBBY'
  | 'AVATARS'
  | 'PREVIEW'
  | 'DRAFT'
  | 'BETS'
  | 'RACE'
  | 'FOLD_INTERMISSION'
  | 'PAYOUT'
  | 'CARD_REVEAL'
  | 'FINAL_RESULTS';

export const MAX_PLAYERS = 8;
export const MIN_PLAYERS = 2;
export const NAME_MAX = 14;

// ---------------- Avatars ----------------
export const HAIR_STYLES = ['short', 'buzz', 'curly', 'long', 'bun', 'spiky', 'afro', 'bald'] as const;
export const FACE_SHAPES = ['round', 'oval', 'square', 'long'] as const;
export const EYES = ['dots', 'happy', 'wide', 'sleepy'] as const;
export const BROWS = ['flat', 'raised', 'angry'] as const;
export const MOUTHS = ['grin', 'smile', 'smirk', 'open'] as const;
export const NOSES = ['button', 'long', 'wide'] as const;
export const GLASSES = ['none', 'round', 'square', 'shades'] as const;
export const FACIAL_HAIR = ['none', 'stache', 'beard', 'goatee'] as const;
export const ACCESSORIES = ['none', 'cap', 'headband', 'crown'] as const;

export interface Jersey {
  league: 'NFL' | 'NBA' | 'MLS' | 'NONE';
  /** Team abbreviation or city text (no logos). */
  abbr: string;
  primary: string;
  secondary: string;
  number: number;
}

export interface AvatarParams {
  skin: string;
  hair: string;
  hairStyle: (typeof HAIR_STYLES)[number];
  faceShape: (typeof FACE_SHAPES)[number];
  eyes: (typeof EYES)[number];
  brows: (typeof BROWS)[number];
  mouth: (typeof MOUTHS)[number];
  nose: (typeof NOSES)[number];
  glasses: (typeof GLASSES)[number];
  facialHair: (typeof FACIAL_HAIR)[number];
  accessory: (typeof ACCESSORIES)[number];
  /** 0–1: how much the caricature exaggerates (bigger head, features). */
  exaggerate: number;
  jersey: Jersey;
}

export interface PublicPlayer {
  id: string;
  name: string;
  /** 0-based seat; stable for the whole session, survives refreshes. */
  seat: number;
  connected: boolean;
  /** ms since epoch the player last disconnected, null while connected. */
  awaySince: number | null;
  isBot?: boolean;
  avatar?: AvatarParams | null;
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

// ---------------- Game views ----------------
export interface CardView {
  id: string;
  owner: MascotId | 'multi';
  label: string;
  text: string;
  starter?: boolean;
}

export interface TicketView {
  id: string;
  kind: 'mascot' | 'side';
  mascot?: MascotId;
  stack?: 'top' | 'middle' | 'bottom';
  sideBetId?: string;
  text: string;
  note?: string;
  safe: number[] | { correct: number; wrong: number };
  risky: number[] | { correct: number; wrong: number };
  owner: string | null;
  available: boolean;
  /** Revealed once the race starts. */
  risk?: Risk;
  doubled?: boolean;
  /** Probability of a correct side bet / the mascot's win%, from the scouting sims. */
  chance?: number;
}

export type Speed = 'normal' | 'fast';

export interface PublicGame {
  phase: GamePhase;
  raceNo: number;
  races: number;
  /** When the current phase auto-advances (server epoch ms), or null. */
  deadline: number | null;
  serverNow: number;
  speed: Speed;
  /** Host paused the game: timers and the race stop until resumed. */
  paused: boolean;
  mascots: MascotDef[];
  track: TrackConfig;
  balances: Record<string, number>;
  /** Player ids in game seat order (players who joined after the game started are not in it). */
  playerIds: string[];
  faceUp: CardView[];
  secretCount: number;
  odds: { win: Record<MascotId, number>; top2: Record<MascotId, number>; sideBets: Record<string, number> } | null;
  tickets: TicketView[];
  draft: { order: string[]; index: number; current: string | null };
  /** Players who have put their secret card in (scouting step). */
  cardsIn: string[];
  /** Players who have locked in Safe/Risky (bets step). */
  betsIn: string[];
  race: null | {
    flip: number;
    deckLeft: number;
    backEdge: number;
    foldsDone: number;
    phase: string;
    mascots: MascotState[];
    log: RaceEvent[];
    cards: Record<string, CardView>;
    /** Everyone's points "if the race ended now": racing mascots placed in their current order. Best first. */
    projection: { playerId: string; balance: number; delta: number; projected: number }[];
  };
  live: null | { markets: LiveMarket[]; betCounts: Record<string, number>; done: string[] };
  result: null | RaceResult;
  history: { race: number; winner: MascotId; deltas: Record<string, number> }[];
  final: null | { standings: { playerId: string; name: string; balance: number; rank: number; fortune: string }[] };
}

export interface PrivateGame {
  playerId: string;
  hand: CardView[];
  tickets: { ticketId: string; risk: Risk; doubled: boolean }[];
  /** The card you put into this race's deck (chosen before betting), if any. */
  secretCard: CardView | null;
  betsIn: boolean;
  /** Flip numbers at which your secret card was flipped this race. */
  cardFlips: number[];
  liveBets: LiveBet[];
  liveCap: number;
  liveStaked: number;
  liveDone: boolean;
}

export interface GameStateMessage {
  game: PublicGame | null;
  me: PrivateGame | null;
}

export const EMOTES = ['😱', '🔥', '🤡', '💸', '🙏', 'NOOO'] as const;
export type EmoteKind = (typeof EMOTES)[number];
export interface EmoteMessage { playerId: string; kind: EmoteKind; id: number }

// ---------------- Events ----------------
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

type AckFn<T = {}> = (res: Ack<T>) => void;

export interface ClientToServerEvents {
  'host:create': (ack: AckFn<HostCreateResult>) => void;
  'host:resume': (req: { code: string; hostToken: string }, ack: AckFn<HostCreateResult>) => void;
  'host:lock': (locked: boolean, ack?: AckFn) => void;
  'host:kick': (playerId: string, ack?: AckFn) => void;
  /** LOBBY → AVATARS */
  'host:start': (ack?: AckFn) => void;
  /** Advance the current phase now (start the game from AVATARS, skip a timer, next race…). */
  'host:continue': (ack?: AckFn) => void;
  'host:backToLobby': (ack?: AckFn) => void;
  'host:playAgain': (ack?: AckFn) => void;
  'host:addBot': (ack?: AckFn) => void;
  'host:speed': (speed: Speed, ack?: AckFn) => void;
  'host:pause': (paused: boolean, ack?: AckFn) => void;
  /** Start a brand-new game with everyone currently in the room (balances reset). */
  'host:restart': (ack?: AckFn) => void;
  /** Jump straight to final results with current points. */
  'host:endGame': (ack?: AckFn) => void;
  /** Give or take points from one player. */
  'host:adjust': (req: { playerId: string; delta: number }, ack?: AckFn) => void;
  'host:close': (ack?: AckFn) => void;

  'player:join': (req: { code: string; name: string; token?: string }, ack: AckFn<PlayerJoinResult>) => void;
  'player:rename': (name: string, ack?: AckFn) => void;
  'player:leave': (ack?: AckFn) => void;
  'avatar:set': (avatar: AvatarParams, ack?: AckFn) => void;
  emote: (kind: EmoteKind) => void;
  'game:pick': (ticketId: string, ack?: AckFn) => void;
  /** Scouting step: put one card from your hand into the race deck. */
  'game:card': (cardId: string, ack?: AckFn) => void;
  /** After the draft: Safe/Risky per ticket (+ which one to double in the final race). */
  'game:bets': (bets: SubmitBets, ack?: AckFn) => void;
  'game:live': (bet: { marketId: string; side: 'yes' | 'no'; stake: number }, ack?: AckFn) => void;
  'game:liveDone': (ack?: AckFn) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomSnapshot) => void;
  'room:closed': (reason: string) => void;
  'player:kicked': () => void;
  'game:state': (state: GameStateMessage) => void;
  emote: (e: EmoteMessage) => void;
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

const HEX = /^#[0-9a-f]{6}$/i;
const oneOf = <T extends readonly string[]>(list: T, v: unknown, d: T[number]): T[number] => (list.includes(v as string) ? (v as T[number]) : d);

/** Validate/normalize an avatar from a client (never trust the wire). */
export function cleanAvatar(raw: unknown): AvatarParams | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const j = (a.jersey ?? {}) as Record<string, unknown>;
  const color = (v: unknown, d: string) => (typeof v === 'string' && HEX.test(v) ? v : d);
  return {
    skin: color(a.skin, '#c98e64'),
    hair: color(a.hair, '#2b1d14'),
    hairStyle: oneOf(HAIR_STYLES, a.hairStyle, 'short'),
    faceShape: oneOf(FACE_SHAPES, a.faceShape, 'oval'),
    eyes: oneOf(EYES, a.eyes, 'dots'),
    brows: oneOf(BROWS, a.brows, 'flat'),
    mouth: oneOf(MOUTHS, a.mouth, 'grin'),
    nose: oneOf(NOSES, a.nose, 'button'),
    glasses: oneOf(GLASSES, a.glasses, 'none'),
    facialHair: oneOf(FACIAL_HAIR, a.facialHair, 'none'),
    accessory: oneOf(ACCESSORIES, a.accessory, 'none'),
    exaggerate: Math.max(0, Math.min(1, Number(a.exaggerate) || 0.4)),
    jersey: {
      league: oneOf(['NFL', 'NBA', 'MLS', 'NONE'] as const, j.league, 'NONE'),
      abbr: String(j.abbr ?? '').replace(/[^A-Za-z0-9 .&'-]/g, '').slice(0, 14),
      primary: color(j.primary, '#2f9bff'),
      secondary: color(j.secondary, '#fffaf0'),
      number: Math.max(0, Math.min(99, Math.floor(Number(j.number) || 0))),
    },
  };
}

const SKINS = ['#f6d3b3', '#eab98f', '#d29a6c', '#b77b4f', '#8d5a36', '#5e3a22', '#3f2716'];
const HAIRS = ['#1b1410', '#3b2417', '#6b4423', '#a36b32', '#d8b26a', '#e9e0cf', '#8a8a8a', '#b5332a'];
const JERSEY_COLORS: [string, string][] = [['#d32f2f', '#ffffff'], ['#1565c0', '#ffd54f'], ['#2e7d32', '#ffffff'], ['#6a1b9a', '#ffc107'], ['#ef6c00', '#1a237e'], ['#212121', '#ff5252']];

/** A random avatar (bots, and anyone who skips the avatar step). */
export function randomAvatar(rand: () => number = Math.random, label = ''): AvatarParams {
  const pickOne = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
  const [primary, secondary] = pickOne(JERSEY_COLORS);
  return {
    skin: pickOne(SKINS),
    hair: pickOne(HAIRS),
    hairStyle: pickOne(HAIR_STYLES),
    faceShape: pickOne(FACE_SHAPES),
    eyes: pickOne(EYES),
    brows: pickOne(BROWS),
    mouth: pickOne(MOUTHS),
    nose: pickOne(NOSES),
    glasses: rand() < 0.3 ? pickOne(GLASSES.slice(1)) : 'none',
    facialHair: rand() < 0.3 ? pickOne(FACIAL_HAIR.slice(1)) : 'none',
    accessory: rand() < 0.3 ? pickOne(ACCESSORIES.slice(1)) : 'none',
    exaggerate: 0.3 + rand() * 0.5,
    jersey: { league: 'NONE', abbr: label.slice(0, 3).toUpperCase(), primary, secondary, number: Math.floor(rand() * 99) + 1 },
  };
}
