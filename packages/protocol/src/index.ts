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
// Chibi characters are stored as structured data (never images). Every list below is append-only:
// older values keep working, so saved characters from earlier versions still load.
export const HAIR_STYLES = ['short', 'buzz', 'curly', 'long', 'bun', 'spiky', 'afro', 'bald', 'braids', 'messy', 'mullet', 'mohawk', 'pigtails', 'bowl', 'pompadour', 'wild'] as const;
export const FACE_SHAPES = ['round', 'oval', 'square', 'long', 'heart', 'bean'] as const;
export const EYES = ['dots', 'happy', 'wide', 'sleepy', 'anime', 'lashes', 'wink', 'side', 'tiny', 'star', 'dizzy', 'cry'] as const;
export const BROWS = ['flat', 'raised', 'angry', 'worried', 'bushy', 'unibrow', 'none'] as const;
export const MOUTHS = ['grin', 'smile', 'smirk', 'open', 'flat', 'tongue', 'teeth', 'buck', 'frown', 'cat', 'huge', 'wobbly', 'o'] as const;
export const NOSES = ['button', 'long', 'wide', 'pointy', 'tiny', 'clown'] as const;
export const GLASSES = ['none', 'round', 'square', 'shades', 'tiny', 'huge', 'star', 'monocle'] as const;
export const FACIAL_HAIR = ['none', 'stache', 'beard', 'goatee', 'stubble', 'handlebar', 'chops', 'fake'] as const;
/** Legacy single accessory slot (v1). New characters use `headwear` + `extras`; kept so old data still validates. */
export const ACCESSORIES = ['none', 'cap', 'headband', 'crown'] as const;
export const OUTFITS = ['jersey', 'hoodie', 'tracksuit', 'tee', 'suit', 'overalls', 'bigsuit', 'superhero', 'banana', 'chicken', 'dino', 'hotdog', 'mascot'] as const;
export const HEADWEAR = ['none', 'cap', 'backcap', 'beanie', 'headband', 'cowboy', 'crown', 'viking', 'wizard', 'catears', 'bunnyears', 'cone', 'tophat', 'propeller', 'chef', 'party'] as const;
export const EXTRAS = ['chain', 'goldchain', 'earrings', 'headphones', 'backpack', 'necklace', 'medal', 'whistle', 'cape', 'arms', 'plunger', 'foamfinger', 'scarf'] as const;
export const BUILDS = ['slim', 'regular', 'round'] as const;
export const LEGS = ['normal', 'tiny', 'long'] as const;
export const SHOES = ['sneakers', 'huge', 'boots', 'socks'] as const;
/** Personality: the character's default idle animation and the face it pulls when picked. */
export const PERSONALITIES = ['chill', 'overconfident', 'competitive', 'excited', 'smug', 'confused', 'sleepy', 'nervous', 'hothead', 'clueless'] as const;
/** Temporary faces the game puts on a character in response to race events. */
export const MOODS = ['neutral', 'excited', 'shocked', 'angry', 'panicked', 'crying', 'smug', 'confused', 'sleepy', 'exhausted', 'ko', 'overconfident', 'competitive', 'clueless'] as const;
export type Mood = (typeof MOODS)[number];
export const MAX_EXTRAS = 4;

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
  /** Legacy (v1). Mapped onto `headwear` when a v1 character is loaded. */
  accessory: (typeof ACCESSORIES)[number];
  /** Head size: 0 = modest chibi, 1 = big head, up to 1.5 = ridiculous. */
  exaggerate: number;
  /** The sports jersey. Unchanged from v1: worn when `outfit` is 'jersey' (the default). */
  jersey: Jersey;
  // ---- v2 chibi fields (all optional on the wire; cleanAvatar fills defaults) ----
  eyeColor: string;
  /** 0–1 */
  eyeSize: number;
  freckles: boolean;
  blush: boolean;
  outfit: (typeof OUTFITS)[number];
  /** Main colour for non-jersey outfits. */
  outfitColor: string;
  headwear: (typeof HEADWEAR)[number];
  extras: (typeof EXTRAS)[number][];
  build: (typeof BUILDS)[number];
  legs: (typeof LEGS)[number];
  shoes: (typeof SHOES)[number];
  personality: (typeof PERSONALITIES)[number];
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
    exaggerate: Math.max(0, Math.min(1.5, Number.isFinite(Number(a.exaggerate)) && a.exaggerate !== null && a.exaggerate !== '' ? Number(a.exaggerate) : 0.4)),
    jersey: {
      league: oneOf(['NFL', 'NBA', 'MLS', 'NONE'] as const, j.league, 'NONE'),
      abbr: String(j.abbr ?? '').replace(/[^A-Za-z0-9 .&'-]/g, '').slice(0, 14),
      primary: color(j.primary, '#2f9bff'),
      secondary: color(j.secondary, '#fffaf0'),
      number: Math.max(0, Math.min(99, Math.floor(Number(j.number) || 0))),
    },
    eyeColor: color(a.eyeColor, '#4a3426'),
    eyeSize: Math.max(0, Math.min(1, Number.isFinite(Number(a.eyeSize)) && a.eyeSize !== null ? Number(a.eyeSize) : 0.5)),
    freckles: a.freckles === true,
    blush: a.blush === undefined ? true : a.blush === true,
    outfit: oneOf(OUTFITS, a.outfit, 'jersey'),
    outfitColor: color(a.outfitColor, '#6d5bd0'),
    // v1 characters had one accessory slot; carry it over as headwear.
    headwear: oneOf(HEADWEAR, a.headwear, oneOf(HEADWEAR, a.accessory, 'none')),
    extras: Array.isArray(a.extras) ? [...new Set(a.extras.filter((x): x is (typeof EXTRAS)[number] => (EXTRAS as readonly unknown[]).includes(x)))].slice(0, MAX_EXTRAS) : [],
    build: oneOf(BUILDS, a.build, 'regular'),
    legs: oneOf(LEGS, a.legs, 'normal'),
    shoes: oneOf(SHOES, a.shoes, 'sneakers'),
    personality: oneOf(PERSONALITIES, a.personality, 'chill'),
  };
}

export const SKIN_TONES = ['#fbe0c8', '#f6d3b3', '#eab98f', '#d29a6c', '#b77b4f', '#8d5a36', '#6b4429', '#4a2e1b'];
export const HAIR_COLORS = ['#1b1410', '#3b2417', '#6b4423', '#a36b32', '#d8b26a', '#f1e2b8', '#8a8a8a', '#e9e9ef', '#b5332a', '#ff7a2f', '#3b6fd8', '#d63aa0', '#36c97a', '#8f5cf0'];
export const EYE_COLORS = ['#4a3426', '#2a1b12', '#3f7fd4', '#4f9a5a', '#7a8a96', '#a5762f', '#8f5cf0', '#d63a6a'];
export const OUTFIT_COLORS = ['#6d5bd0', '#2a63c9', '#20a86a', '#d23a7c', '#e0c92f', '#f07a2a', '#d64545', '#2b2b31', '#e9e9ef', '#7a5a3a'];
const NATURAL_HAIR = ['#1b1410', '#3b2417', '#6b4423', '#a36b32', '#d8b26a', '#8a8a8a', '#e9e9ef', '#b5332a'];
const JERSEY_COLORS: [string, string][] = [['#d32f2f', '#ffffff'], ['#1565c0', '#ffd54f'], ['#2e7d32', '#ffffff'], ['#6a1b9a', '#ffc107'], ['#ef6c00', '#1a237e'], ['#212121', '#ff5252']];

/** Goofy items, grouped by the slot each one fills (used by "Make me goofy" and the Goofy tab). */
export const GOOFY = {
  outfit: ['bigsuit', 'banana', 'chicken', 'dino', 'hotdog', 'mascot', 'superhero'],
  headwear: ['cone', 'propeller', 'viking', 'wizard', 'party', 'chef'],
  glasses: ['tiny', 'huge', 'star', 'monocle'],
  hairStyle: ['mullet', 'wild', 'mohawk', 'bowl', 'pigtails'],
  eyes: ['dizzy', 'tiny', 'side', 'cry', 'wide', 'star'],
  brows: ['unibrow', 'bushy'],
  mouth: ['teeth', 'buck', 'tongue', 'huge', 'wobbly'],
  nose: ['clown', 'long'],
  facialHair: ['fake', 'handlebar', 'chops'],
  extras: ['arms', 'plunger', 'goldchain', 'foamfinger', 'cape'],
  personality: ['confused', 'clueless', 'nervous', 'hothead', 'overconfident'],
} as const;

function pickFrom(rand: () => number) {
  return <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
}

/** A random character (bots, "Randomize", anyone who skips the avatar step). Mostly normal, sometimes a little odd. */
export function randomAvatar(rand: () => number = Math.random, label = ''): AvatarParams {
  const pick = pickFrom(rand);
  const [primary, secondary] = pick(JERSEY_COLORS);
  const chance = (p: number) => rand() < p;
  const extras = EXTRAS.filter((x) => !['arms', 'plunger', 'goldchain', 'foamfinger', 'cape'].includes(x) && chance(0.08)).slice(0, 2);
  return {
    skin: pick(SKIN_TONES),
    hair: chance(0.12) ? pick(HAIR_COLORS) : pick(NATURAL_HAIR),
    hairStyle: pick(HAIR_STYLES),
    faceShape: pick(FACE_SHAPES),
    eyes: pick(['anime', 'anime', 'dots', 'happy', 'lashes', 'wide', 'sleepy', 'wink', 'side'] as const),
    brows: pick(['flat', 'raised', 'angry', 'worried', 'bushy'] as const),
    mouth: pick(['grin', 'smile', 'smirk', 'open', 'cat', 'tongue', 'flat'] as const),
    nose: pick(['button', 'button', 'tiny', 'wide', 'pointy', 'long'] as const),
    glasses: chance(0.25) ? pick(['round', 'square', 'shades'] as const) : 'none',
    facialHair: chance(0.25) ? pick(['stache', 'beard', 'goatee', 'stubble', 'chops'] as const) : 'none',
    accessory: 'none',
    exaggerate: 0.35 + rand() * 0.5,
    jersey: { league: 'NONE', abbr: label.slice(0, 3).toUpperCase(), primary, secondary, number: Math.floor(rand() * 99) + 1 },
    eyeColor: pick(EYE_COLORS),
    eyeSize: 0.3 + rand() * 0.6,
    freckles: chance(0.25),
    blush: chance(0.7),
    outfit: chance(0.6) ? 'jersey' : pick(['hoodie', 'tracksuit', 'tee', 'suit', 'overalls'] as const),
    outfitColor: pick(OUTFIT_COLORS),
    headwear: chance(0.35) ? pick(['cap', 'backcap', 'beanie', 'headband', 'cowboy', 'catears', 'crown'] as const) : 'none',
    extras,
    build: pick(BUILDS),
    legs: 'normal',
    shoes: pick(['sneakers', 'sneakers', 'boots', 'socks'] as const),
    personality: pick(PERSONALITIES),
  };
}

/** "Make me goofy": keeps who you are (skin, jersey) and piles on absurd choices. */
export function goofyAvatar(base: AvatarParams, rand: () => number = Math.random): AvatarParams {
  const pick = pickFrom(rand);
  const chance = (p: number) => rand() < p;
  const extras = [...new Set([pick(GOOFY.extras), ...(chance(0.6) ? [pick(GOOFY.extras)] : []), ...(chance(0.4) ? [pick(EXTRAS)] : [])])].slice(0, MAX_EXTRAS);
  return {
    ...base,
    hairStyle: chance(0.8) ? pick(GOOFY.hairStyle) : base.hairStyle,
    hair: chance(0.4) ? pick(HAIR_COLORS) : base.hair,
    eyes: pick(GOOFY.eyes),
    brows: pick(GOOFY.brows),
    mouth: pick(GOOFY.mouth),
    nose: chance(0.5) ? pick(GOOFY.nose) : base.nose,
    glasses: chance(0.6) ? pick(GOOFY.glasses) : 'none',
    facialHair: chance(0.5) ? pick(GOOFY.facialHair) : base.facialHair,
    outfit: chance(0.75) ? pick(GOOFY.outfit) : base.outfit,
    outfitColor: pick(OUTFIT_COLORS),
    headwear: chance(0.8) ? pick(GOOFY.headwear) : base.headwear,
    extras,
    exaggerate: 1.1 + rand() * 0.4,
    eyeSize: chance(0.5) ? 0 : 1,
    legs: pick(['tiny', 'long'] as const),
    shoes: chance(0.6) ? 'huge' : base.shoes,
    build: pick(BUILDS),
    personality: pick(GOOFY.personality),
    freckles: chance(0.5),
  };
}
