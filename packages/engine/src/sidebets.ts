// Side bets are predicates over a finished race's event log. New bet = new entry here.
import { DEFAULT_CONFIG, mascotName, type GameConfig } from './config';
import type { MascotId, MascotState, RaceEvent } from './types';

export interface SideBetDef {
  id: string;
  /** Short question shown on the ticket. */
  text: (config: GameConfig) => string;
  /** Interpretation note when the original rule was ambiguous. */
  note?: string;
  test: (log: RaceEvent[], config: GameConfig) => boolean;
}

const snapshots = (log: RaceEvent[]) => log.filter((e): e is Extract<RaceEvent, { type: 'SNAPSHOT' }> => e.type === 'SNAPSHOT');
const racing = (ms: MascotState[]) => ms.filter((m) => m.status === 'racing');
const finalStandings = (log: RaceEvent[]) => {
  const end = log.find((e): e is Extract<RaceEvent, { type: 'RACE_ENDED' }> => e.type === 'RACE_ENDED');
  return end?.standings ?? [];
};

const bottomTwo = (id: MascotId): SideBetDef => ({
  id: `bottom2-${id}`,
  text: (c) => `${mascotName(c, id)} finishes in the bottom 2`,
  test: (log) => {
    const s = finalStandings(log).find((x) => x.mascot === id);
    return !!s && s.place >= 3;
  },
});

export const SIDE_BETS: SideBetDef[] = [
  bottomTwo('gobbler'),
  bottomTwo('mum'),
  bottomTwo('hurley'),
  bottomTwo('dangle'),
  {
    id: 'two-fallen',
    text: () => '2 or more mascots are down at the same time',
    test: (log) => snapshots(log).some((s) => racing(s.mascots).filter((m) => m.fallen).length >= 2),
  },
  {
    id: 'two-at-line',
    text: () => '2 or more mascots wait at the finish line at once',
    note: 'Interpreted as: 2+ racing mascots on the last space before the finish at the same time (green cards stop there).',
    test: (log, c) => snapshots(log).some((s) => racing(s.mascots).filter((m) => m.pos === c.track.finishSpace - 1).length >= 2),
  },
  {
    id: 'any-dq',
    text: () => 'At least 1 mascot is disqualified',
    test: (log) => log.some((e) => e.type === 'DQ'),
  },
  {
    id: 'crawl-final',
    text: () => 'A mascot crawls in the final stretch',
    test: (log, c) => log.some((e) => e.type === 'MOVED' && e.crawling && Math.max(e.from, e.to) >= c.track.finalStretchFrom),
  },
  {
    id: 'empty-stretch',
    text: () => 'The final stretch is empty when 1st place is won',
    test: (log, c) => {
      const i = log.findIndex((e) => e.type === 'FINISHED' && e.place === 1);
      if (i < 0) return false;
      const snap = log.slice(i).find((e): e is Extract<RaceEvent, { type: 'SNAPSHOT' }> => e.type === 'SNAPSHOT');
      return !!snap && racing(snap.mascots).every((m) => m.pos < c.track.finalStretchFrom);
    },
  },
  {
    id: 'out-of-bounds',
    text: () => 'A mascot goes out of bounds',
    note: 'Off the back, off the side, or folded under the mat.',
    test: (log) => log.some((e) => e.type === 'DQ' && e.reason !== 'knockout'),
  },
  {
    id: 'share-space',
    text: () => '2 mascots share a space',
    test: (log) =>
      snapshots(log).some((s) => {
        const r = racing(s.mascots);
        return r.some((a, i) => r.slice(i + 1).some((b) => a.lane === b.lane && a.pos === b.pos));
      }),
  },
  {
    id: 'knockout',
    text: () => 'A mascot gets knocked out',
    test: (log) => log.some((e) => e.type === 'DQ' && e.reason === 'knockout'),
  },
];

export const SIDE_BET_BY_ID = new Map(SIDE_BETS.map((s) => [s.id, s]));

export function sideBetText(id: string, config: GameConfig = DEFAULT_CONFIG) {
  return SIDE_BET_BY_ID.get(id)?.text(config) ?? id;
}
