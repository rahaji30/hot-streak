import trackJson from '../config/track.json';
import mascotsJson from '../config/mascots.json';
import deckJson from '../config/deck.json';
import ticketsJson from '../config/tickets.json';
import liveJson from '../config/live.json';
import animalsJson from '../config/animals.json';
import type { CardEffect, MascotDef, MascotId, RaceCard, TrackConfig } from './types';

export type PayoutRow = [number, number, number, number];
export type Stack = 'top' | 'middle' | 'bottom';
export const STACKS: Stack[] = ['top', 'middle', 'bottom'];

export interface TicketsConfig {
  startingBalance: number;
  mascot: Record<Stack, { safe: PayoutRow; risky: PayoutRow }>;
  sideBet: { safe: { correct: number; wrong: number }; risky: { correct: number; wrong: number } };
  overrides: Record<string, Partial<{ safe: PayoutRow; risky: PayoutRow; correct: number; wrong: number }>>;
  sideBetsPerRace: number;
  races: number;
}

export interface LiveConfig {
  windowSeconds: number;
  simulations: number;
  houseEdge: number;
  minMultiple: number;
  maxMultiple: number;
  lockAbove: number;
  /** Same live-bet budget for everyone at each fold, regardless of balance. */
  budgetPerFold: number;
  /** One bet per question per player per fold. */
  oneBetPerQuestion: boolean;
  /** How many live questions to show at a fold. */
  marketsShown: number;
}

export interface Animal { name: string; emoji: string }
export const ANIMALS: Animal[] = (animalsJson as { animals: Animal[] }).animals;

export interface DeckConfig {
  mascotCards: (CardEffect & { label: string })[];
  multiCards: (CardEffect & { label: string; count: number })[];
  starters: Record<MascotId, CardEffect & { label: string }>;
  raceDeckSize: number;
  handSize: number;
  burnCount: number;
  maxReshuffles: number;
}

export interface GameConfig {
  track: TrackConfig;
  mascots: MascotDef[];
  deck: DeckConfig;
  tickets: TicketsConfig;
  live: LiveConfig;
}

const strip = <T extends object>(o: T) => {
  const { $comment: _c, ...rest } = o as T & { $comment?: string };
  return rest as T;
};

export const DEFAULT_CONFIG: GameConfig = {
  track: strip(trackJson) as unknown as TrackConfig,
  mascots: (mascotsJson.mascots as MascotDef[]).slice().sort((a, b) => a.lane - b.lane),
  deck: strip(deckJson) as unknown as DeckConfig,
  tickets: strip(ticketsJson) as unknown as TicketsConfig,
  live: strip(liveJson) as unknown as LiveConfig,
};

export interface CardLibrary {
  /** The 53 shared cards: 44 mascot + 9 multi. */
  pool: RaceCard[];
  starters: RaceCard[];
  byId: Map<string, RaceCard>;
}

export function buildCards(config: GameConfig = DEFAULT_CONFIG): CardLibrary {
  const pool: RaceCard[] = [];
  for (const m of config.mascots) {
    config.deck.mascotCards.forEach((c, i) => pool.push({ ...c, id: `${m.id}-${i}`, owner: m.id }));
  }
  config.deck.multiCards.forEach((c, i) => {
    const { count, ...card } = c;
    for (let k = 0; k < count; k++) pool.push({ ...card, id: `multi-${i}-${k}`, owner: 'multi' });
  });
  const starters: RaceCard[] = config.mascots.map((m) => ({ ...config.deck.starters[m.id], id: `start-${m.id}`, owner: m.id, starter: true }));
  const byId = new Map([...pool, ...starters].map((c) => [c.id, c]));
  return { pool, starters, byId };
}

export function mascotName(config: GameConfig, id: MascotId) {
  return config.mascots.find((m) => m.id === id)?.name ?? id;
}

/** Human-readable card text, e.g. "Waffles: Move 3" or "All: Move 2". */
export function cardText(config: GameConfig, card: RaceCard) {
  return card.owner === 'multi' ? card.label : `${mascotName(config, card.owner)}: ${card.label}`;
}
