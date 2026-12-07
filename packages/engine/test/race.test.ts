import { describe, expect, it } from 'vitest';
import { buildCards, DEFAULT_CONFIG, makeRng, Race, shuffle, SIDE_BET_BY_ID, type MascotId, type RaceCard } from '../src/index';

const C = DEFAULT_CONFIG;
let n = 0;
const card = (owner: MascotId | 'multi', fx: Partial<RaceCard>): RaceCard => ({ id: `t${n++}`, owner, label: 'test', ...fx });

/** A started race whose upcoming flips are exactly `deck`. */
function rig(deck: RaceCard[], setup?: (r: Race) => void) {
  const filler = Array.from({ length: 3 }, () => card('multi', { move: 0 }));
  const r = new Race([...filler, ...deck], C);
  r.start(makeRng(1));
  r.deck = deck.slice();
  r.discard = filler;
  setup?.(r);
  return r;
}
const m = (r: Race, id: MascotId) => r.mascot(id);
const types = (r: Race) => r.log.map((e) => e.type);

describe('movement', () => {
  it('moves N spaces forward; negative moves backward', () => {
    const r = rig([card('gobbler', { move: 3 }), card('gobbler', { move: -2 })]);
    r.flipNext();
    expect(m(r, 'gobbler').pos).toBe(C.track.startSpace + 3);
    r.flipNext();
    expect(m(r, 'gobbler').pos).toBe(C.track.startSpace + 1);
  });

  it('turned-around mascots swap forward and back', () => {
    const r = rig([card('mum', { turn: true }), card('mum', { move: 2 })], (r) => (m(r, 'mum').pos = 8));
    r.flipNext();
    r.flipNext();
    expect(m(r, 'mum').facing).toBe(-1);
    expect(m(r, 'mum').pos).toBe(6);
  });

  it('a fallen mascot only crawls 1', () => {
    const r = rig([card('dangle', { fall: true }), card('dangle', { move: 3 })]);
    r.flipNext();
    r.flipNext();
    expect(m(r, 'dangle').pos).toBe(C.track.startSpace + 1);
    expect(r.log.some((e) => e.type === 'MOVED' && e.crawling)).toBe(true);
  });

  it('recover resolves before movement (stands up, faces forward, then moves full distance)', () => {
    const r = rig([card('hurley', { recover: true, move: 2 })], (r) => {
      m(r, 'hurley').fallen = true;
      m(r, 'hurley').facing = -1;
      m(r, 'hurley').pos = 8;
    });
    r.flipNext();
    expect(m(r, 'hurley')).toMatchObject({ fallen: false, facing: 1, pos: 10 });
    expect(types(r).indexOf('RECOVERED')).toBeLessThan(types(r).indexOf('MOVED'));
  });

  it('star moves to the next star ahead, or does nothing if none', () => {
    const r = rig([card('gobbler', { star: true }), card('mum', { star: true })], (r) => (m(r, 'mum').pos = 17));
    r.flipNext();
    expect(m(r, 'gobbler').pos).toBe(C.track.stars.find((s) => s > C.track.startSpace));
    r.flipNext();
    expect(m(r, 'mum').pos).toBe(17);
    expect(r.log.some((e) => e.type === 'NO_EFFECT' && e.why === 'no star ahead')).toBe(true);
  });
});

describe('swerve', () => {
  it('right-swervers move toward higher lanes, left-swervers lower (relative to facing)', () => {
    const r = rig([card('gobbler', { swerve: true }), card('mum', { swerve: true })]);
    r.flipNext();
    r.flipNext();
    expect(m(r, 'gobbler').lane).toBe(1);
    expect(m(r, 'mum').lane).toBe(2);
  });

  it('swerving off the side is a DQ', () => {
    const r = rig([card('mum', { turn: true }), card('mum', { swerve: true })]);
    r.flipNext();
    r.flipNext(); // facing back, "left" becomes lane +1 → off the edge
    expect(m(r, 'mum')).toMatchObject({ status: 'dq', dqReason: 'out-side' });
  });
});

describe('collisions', () => {
  it('moving into or through a stationary mascot knocks it down; the mover is fine', () => {
    const r = rig([card('gobbler', { swerve: true }), card('hurley', { move: 3 })], (r) => {
      m(r, 'hurley').pos = 5;
    });
    r.flipNext(); // gobbler swerves into lane 1 at space 3
    r.flipNext(); // hurley at 5 moves to 8: no one in path
    expect(m(r, 'gobbler').fallen).toBe(false);
    const r2 = rig([card('gobbler', { swerve: true }), card('hurley', { move: -3 })], (r) => (m(r, 'hurley').pos = 5));
    r2.flipNext();
    r2.flipNext(); // hurley 5 → 2 passes through gobbler at 3
    expect(m(r2, 'gobbler').fallen).toBe(true);
    expect(m(r2, 'hurley').fallen).toBe(false);
  });

  it('colliding with an already-fallen mascot knocks it out', () => {
    const r = rig([card('hurley', { move: 2 })], (r) => {
      m(r, 'gobbler').lane = 1;
      m(r, 'gobbler').pos = 5;
      m(r, 'gobbler').fallen = true;
    });
    r.flipNext();
    expect(m(r, 'gobbler')).toMatchObject({ status: 'dq', dqReason: 'knockout' });
  });

  it('falling while already fallen is a knockout', () => {
    const r = rig([card('dangle', { fall: true }), card('dangle', { fall: true })]);
    r.flipNext();
    r.flipNext();
    expect(m(r, 'dangle')).toMatchObject({ status: 'dq', dqReason: 'knockout' });
  });

  it('green multi cards move everyone with no collisions and stop at the line', () => {
    const r = rig([card('multi', { move: 3 })], (r) => {
      m(r, 'gobbler').pos = 16;
      m(r, 'hurley').pos = 17;
    });
    r.flipNext();
    expect(m(r, 'gobbler').pos).toBe(17);
    expect(m(r, 'hurley').pos).toBe(17);
    expect(m(r, 'hurley').status).toBe('racing');
    expect(r.log.some((e) => e.type === 'COLLIDED')).toBe(false);
  });
});

describe('out of bounds, folds, places', () => {
  it('leaving the back of the track is a DQ', () => {
    const r = rig([card('gobbler', { move: -2 }), card('gobbler', { move: -2 })]);
    r.flipNext();
    r.flipNext();
    expect(m(r, 'gobbler')).toMatchObject({ status: 'dq', dqReason: 'out-back' });
  });

  it('when the deck runs out the track folds; anyone under the mat is DQd, then it waits for the live-bet window', () => {
    const r = rig([card('gobbler', { move: -2 })]);
    r.flipNext();
    expect(r.phase).toBe('awaitingReshuffle');
    expect(r.pausedForFold).toBe(true);
    expect(r.backEdge).toBe(C.track.foldLines[0]);
    expect(m(r, 'gobbler')).toMatchObject({ status: 'dq', dqReason: 'folded' });
    r.reshuffle(makeRng(2));
    expect(r.phase).toBe('running');
  });

  it('finishing first protects from later DQ; DQ takes the lowest open place', () => {
    const r = rig([card('gobbler', { move: 3 }), card('mum', { fall: true }), card('mum', { fall: true })], (r) => (m(r, 'gobbler').pos = 16));
    r.flipNext();
    expect(m(r, 'gobbler')).toMatchObject({ status: 'finished', place: 1 });
    r.flipNext();
    r.flipNext();
    expect(m(r, 'mum')).toMatchObject({ status: 'dq', place: 4, payoutPlace: 4 });
  });

  it('simultaneous DQs share the two lowest places and both pay out at the lower', () => {
    const r = rig([card('multi', { move: -3 })], (r) => {
      m(r, 'gobbler').pos = 1;
      m(r, 'mum').pos = 2;
    });
    r.flipNext();
    const g = m(r, 'gobbler'), u = m(r, 'mum');
    expect(new Set([g.place, u.place])).toEqual(new Set([3, 4]));
    expect(g.payoutPlace).toBe(4);
    expect(u.payoutPlace).toBe(4);
  });

  it('the race keeps going until the last mascot finishes or is disqualified', () => {
    const r = rig([card('gobbler', { move: 5 }), card('hurley', { move: 5 }), card('dangle', { move: 5 }), card('mum', { move: 5 })], (r) => r.mascots.forEach((x) => (x.pos = 15)));
    r.flipNext();
    r.flipNext();
    r.flipNext();
    expect(r.ended).toBe(false);
    r.flipNext();
    expect(r.ended).toBe(true);
    expect(r.standings().map((s) => [s.mascot, s.place, s.status])).toEqual([['gobbler', 1, 'finished'], ['hurley', 2, 'finished'], ['dangle', 3, 'finished'], ['mum', 4, 'finished']]);
  });

  it('with runToLastMascot off, the original rule applies: the 4th takes the last place once 3 are done', () => {
    const cfg = { ...C, track: { ...C.track, runToLastMascot: false } };
    const deck = [card('gobbler', { move: 5 }), card('hurley', { move: 5 }), card('dangle', { move: 5 })];
    const r = new Race([...deck], cfg);
    r.start(makeRng(1));
    r.deck = deck.slice();
    r.mascots.forEach((x) => (x.pos = 15));
    r.flipNext();
    r.flipNext();
    r.flipNext();
    expect(r.ended).toBe(true);
    expect(r.mascot('mum').place).toBe(4);
  });

  it('every simulated race ends with all 4 places decided and nobody still racing (unless the safety valve kicked in)', () => {
    const lib = buildCards();
    const rng = makeRng(5);
    for (let i = 0; i < 2000; i++) {
      const race = new Race([...lib.starters, ...shuffle(lib.pool, rng).slice(0, 14)], C, { snapshots: false });
      race.runToEnd(rng);
      if (race.reshuffles <= C.deck.maxReshuffles) expect(race.mascots.every((m) => m.status !== 'racing')).toBe(true);
    }
  });
});

describe('side bets', () => {
  it('"2 at the finish line" detects two racers waiting on the last space', () => {
    const r = rig([card('multi', { move: 3 })], (r) => {
      m(r, 'gobbler').pos = 16;
      m(r, 'hurley').pos = 17;
    });
    r.flipNext();
    expect(SIDE_BET_BY_ID.get('two-at-line')!.test(r.log, C)).toBe(true);
  });
});

describe('simulation baseline (10,000 races)', () => {
  it('no errors, sane race length and balanced win rates', () => {
    const lib = buildCards();
    const rng = makeRng(99);
    const wins: Record<string, number> = {};
    let flips = 0;
    const N = 10_000;
    for (let i = 0; i < N; i++) {
      const race = new Race([...lib.starters, ...shuffle(lib.pool, rng).slice(0, 14)], C, { snapshots: false });
      race.runToEnd(rng);
      expect(race.mascots.map((x) => x.place).sort()).toEqual([1, 2, 3, 4]);
      flips += race.flip;
      const w = race.mascots.find((x) => x.place === 1)!.id;
      wins[w] = (wins[w] ?? 0) + 1;
    }
    expect(flips / N).toBeGreaterThan(20);
    expect(flips / N).toBeLessThan(55);
    for (const v of Object.values(wins)) expect(v / N).toBeGreaterThan(0.18);
  });
});
