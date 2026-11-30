// Monte Carlo odds: scouting-report percentages before the race, prices for live bets at a fold.
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { Race } from './race';
import { shuffle, type Rng } from './rng';
import { SIDE_BET_BY_ID } from './sidebets';
import type { MascotId, RaceCard } from './types';

export interface PreRaceOdds {
  sims: number;
  win: Record<MascotId, number>;
  top2: Record<MascotId, number>;
  dq: Record<MascotId, number>;
  sideBets: Record<string, number>;
}

const zero = (config: GameConfig) => Object.fromEntries(config.mascots.map((m) => [m.id, 0])) as Record<MascotId, number>;

/** Known face-up cards + `secretCount` unknown cards drawn from `unknownPool` each simulation. */
export function estimatePreRaceOdds(opts: {
  known: RaceCard[];
  unknownPool: RaceCard[];
  secretCount: number;
  sideBetIds: string[];
  sims: number;
  rng: Rng;
  config?: GameConfig;
}): PreRaceOdds {
  const config = opts.config ?? DEFAULT_CONFIG;
  const win = zero(config), top2 = zero(config), dq = zero(config);
  const side: Record<string, number> = Object.fromEntries(opts.sideBetIds.map((id) => [id, 0]));
  for (let i = 0; i < opts.sims; i++) {
    const secrets = shuffle(opts.unknownPool, opts.rng).slice(0, opts.secretCount);
    const race = new Race([...opts.known, ...secrets], config, { snapshots: opts.sideBetIds.length > 0 });
    race.runToEnd(opts.rng);
    for (const m of race.mascots) {
      if (m.place === 1) win[m.id]++;
      if (m.place! <= 2) top2[m.id]++;
      if (m.status === 'dq') dq[m.id]++;
    }
    for (const id of opts.sideBetIds) if (SIDE_BET_BY_ID.get(id)!.test(race.log, config)) side[id]++;
  }
  const norm = <T extends Record<string, number>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / opts.sims])) as T;
  return { sims: opts.sims, win: norm(win), top2: norm(top2), dq: norm(dq), sideBets: norm(side) };
}

export interface LiveOdds {
  sims: number;
  win: Record<MascotId, number>;
  top2: Record<MascotId, number>;
  dq: Record<MascotId, number>;
  anotherDq: number;
}

/** Play the paused race forward many times with random reshuffles. */
export function estimateLiveOdds(race: Race, sims: number, rng: Rng): LiveOdds {
  const config = race.config;
  const win = zero(config), top2 = zero(config), dq = zero(config);
  const dqBefore = race.mascots.filter((m) => m.status === 'dq').length;
  let another = 0;
  for (let i = 0; i < sims; i++) {
    const r = race.clone();
    r.runToEnd(rng);
    for (const m of r.mascots) {
      if (m.place === 1) win[m.id]++;
      if (m.place! <= 2) top2[m.id]++;
      if (m.status === 'dq') dq[m.id]++;
    }
    if (r.mascots.filter((m) => m.status === 'dq').length > dqBefore) another++;
  }
  const norm = (o: Record<MascotId, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / sims])) as Record<MascotId, number>;
  return { sims, win: norm(win), top2: norm(top2), dq: norm(dq), anotherDq: another / sims };
}
