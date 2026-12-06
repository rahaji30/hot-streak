export type MascotId = 'gobbler' | 'dangle' | 'hurley' | 'mum';
export const MASCOT_IDS: MascotId[] = ['gobbler', 'dangle', 'hurley', 'mum'];

export interface MascotDef {
  id: MascotId;
  name: string;
  lane: number;
  swerve: 'left' | 'right';
  color: string;
  /** Set per game: the random animal racing in this lane. */
  emoji?: string;
}

export interface TrackConfig {
  lanes: number;
  finishSpace: number;
  startSpace: number;
  stars: number[];
  foldLines: number[];
  finalStretchFrom: number;
  startOverrides: Partial<Record<MascotId, number>>;
  laneStars: Partial<Record<string, number[]>>;
  /** Keep racing until every mascot has finished or been disqualified. */
  runToLastMascot?: boolean;
}

export interface CardEffect {
  recover?: boolean;
  move?: number;
  star?: boolean;
  fall?: boolean;
  turn?: boolean;
  swerve?: boolean;
}

export interface RaceCard extends CardEffect {
  id: string;
  /** Which mascot it moves, or 'multi' for green cards that move everyone. */
  owner: MascotId | 'multi';
  label: string;
  starter?: boolean;
}

export type DqReason = 'knockout' | 'out-back' | 'out-side' | 'folded';

export interface MascotState {
  id: MascotId;
  lane: number;
  pos: number;
  facing: 1 | -1;
  fallen: boolean;
  status: 'racing' | 'finished' | 'dq';
  /** Place on the results board (1–4). */
  place: number | null;
  /** Place used for payouts (simultaneous DQs both get the lower one). */
  payoutPlace: number | null;
  dqReason?: DqReason;
}

export type RaceEvent =
  | { type: 'RACE_STARTED'; flip: number }
  | { type: 'CARDS_BURNED'; flip: number; count: number }
  | { type: 'CARD_FLIPPED'; flip: number; cardId: string }
  | { type: 'RECOVERED'; flip: number; cardId: string; mascot: MascotId; stood: boolean; turned: boolean }
  | { type: 'MOVED'; flip: number; cardId: string; mascot: MascotId; from: number; to: number; crawling: boolean }
  | { type: 'SWERVED'; flip: number; cardId: string; mascot: MascotId; fromLane: number; toLane: number }
  | { type: 'TURNED'; flip: number; cardId: string; mascot: MascotId; facing: 1 | -1 }
  | { type: 'FELL'; flip: number; cardId: string; mascot: MascotId; byCollision: boolean }
  | { type: 'COLLIDED'; flip: number; cardId: string; mascot: MascotId; victim: MascotId }
  | { type: 'DQ'; flip: number; cardId?: string; mascot: MascotId; reason: DqReason }
  | { type: 'FINISHED'; flip: number; cardId: string; mascot: MascotId; place: number }
  | { type: 'NO_EFFECT'; flip: number; cardId: string; mascot?: MascotId; why: string }
  | { type: 'SNAPSHOT'; flip: number; mascots: MascotState[] }
  | { type: 'DECK_EMPTY'; flip: number }
  | { type: 'TRACK_FOLDED'; flip: number; line: number; fold: number }
  | { type: 'RESHUFFLED'; flip: number; cards: number }
  | { type: 'RACE_ENDED'; flip: number; standings: { mascot: MascotId; place: number; payoutPlace: number; status: 'finished' | 'dq' | 'racing' }[] };

export type RaceEventType = RaceEvent['type'];
