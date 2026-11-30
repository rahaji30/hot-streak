// End-of-game fortunes: one pool per exact final amount ($0…$100) plus "100+".
// Each pool is a shuffled bag: no repeats in a session until the pool is used up,
// then it reshuffles and the last one shown never comes up first again.
import fortunesJson from '../content/fortunes.json';
import { makeRng, newSeed, shuffle, type Rng } from './rng';

export type FortunePools = Record<string, string[]>;
export const FORTUNES: FortunePools = (fortunesJson as { fortunes: FortunePools }).fortunes;

export const poolKey = (amount: number) => (amount > 100 ? '100+' : String(Math.max(0, Math.floor(amount))));

export interface FortuneHistory {
  /** Remaining (unshown) indexes per pool. */
  bags: Record<string, number[]>;
  /** Last index shown per pool. */
  last: Record<string, number>;
}

export class FortuneBag {
  history: FortuneHistory;
  private rng: Rng;
  constructor(private pools: FortunePools = FORTUNES, history?: FortuneHistory, seed = newSeed()) {
    this.history = history ?? { bags: {}, last: {} };
    this.rng = makeRng(seed);
  }

  draw(amount: number, name: string): { text: string; placeholder: boolean; pool: string } {
    const key = poolKey(amount);
    const pool = this.pools[key] ?? [];
    if (!pool.length) return { text: `[PLACEHOLDER] No fortune written yet for $${key}. Congratulations, ${name}, you're a pioneer.`, placeholder: true, pool: key };
    let bag = this.history.bags[key];
    if (!bag || !bag.length) {
      bag = shuffle(pool.map((_, i) => i), this.rng);
      const last = this.history.last[key];
      if (pool.length > 1 && bag[0] === last) bag.push(bag.shift()!);
    }
    const idx = bag.shift()!;
    this.history.bags[key] = bag;
    this.history.last[key] = idx;
    return { text: pool[idx].replaceAll('{name}', name), placeholder: false, pool: key };
  }
}

/** Amounts with fewer than `min` fortunes (for the content check script). */
export function thinPools(min = 4, pools: FortunePools = FORTUNES) {
  const keys = [...Array.from({ length: 101 }, (_, i) => String(i)), '100+'];
  return keys.map((k) => ({ amount: k, count: pools[k]?.length ?? 0 })).filter((x) => x.count < min);
}
