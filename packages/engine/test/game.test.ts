import { describe, expect, it } from 'vitest';
import { FortuneBag, Game, poolKey } from '../src/index';

const bots = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: true }));
const fast = { oddsSims: 100 };

function playToEnd(g: Game, opts: { bet?: boolean } = {}) {
  let guard = 0;
  while (g.phase !== 'FINAL_RESULTS' && guard++ < 5000) {
    if (g.phase === 'PREVIEW') {
      for (const p of g.players) g.autoCard(p.id);
      g.startDraft();
    } else if (g.phase === 'DRAFT') g.autoPick(g.currentDrafter!);
    else if (g.phase === 'BETS') {
      for (const p of g.players) g.autoBets(p.id);
      g.startRace();
    } else if (g.phase === 'RACE') g.flip();
    else if (g.phase === 'FOLD_INTERMISSION') {
      if (opts.bet) for (const p of g.players) {
        const m = g.liveMarkets.find((x) => !x.yes.locked);
        if (m) g.placeLiveBet(p.id, m.id, 'yes', 1);
      }
      g.closeLive();
    } else if (g.phase === 'PAYOUT') g.toReveal();
    else if (g.phase === 'CARD_REVEAL') g.nextRace();
  }
}

describe('game flow', () => {
  it('plays 3 races end to end for 2–8 players', () => {
    for (const n of [2, 4, 8]) {
      const g = new Game(bots(n), { seed: n, ...fast });
      playToEnd(g, { bet: true });
      expect(g.phase).toBe('FINAL_RESULTS');
      expect(g.results).toHaveLength(3);
      expect(g.players.every((p) => p.balance >= 0)).toBe(true);
    }
  });

  it('race deck is 18 cards: 4 starters + face-up + 1 secret per player', () => {
    const g = new Game(bots(5), { seed: 1, ...fast });
    expect(g.faceUp).toHaveLength(18 - 4 - 5);
    g.startDraft();
    while (g.phase === 'DRAFT') g.autoPick(g.currentDrafter!);
    g.startRace();
    expect(g.race!.cards).toHaveLength(18);
  });

  it('snake draft: 2 tickets each, order reverses, first drafter rotates each race', () => {
    const g = new Game(bots(3), { seed: 2, ...fast });
    expect(g.draftOrder).toEqual(['p0', 'p1', 'p2', 'p2', 'p1', 'p0']);
    g.startDraft();
    expect(g.draftPick('p1', g.availableTicketIds()[0])).toMatchObject({ ok: false });
    while (g.phase === 'DRAFT') g.autoPick(g.currentDrafter!);
    for (const p of g.players) expect(g.ticketsOf(p.id)).toHaveLength(2);
    g.startRace();
    while (g.phase === 'RACE' || g.phase === 'FOLD_INTERMISSION') (g.phase === 'RACE' ? g.flip() : g.closeLive());
    g.toReveal();
    g.nextRace();
    expect(g.draftOrder[0]).toBe('p1');
  });

  it('only the top ticket of each mascot stack can be drafted', () => {
    const g = new Game(bots(2), { seed: 3, ...fast });
    g.startDraft();
    const ids = g.availableTicketIds();
    expect(ids.filter((id) => /-(middle|bottom)$/.test(id))).toHaveLength(0);
    g.draftPick('p0', 'r1-gobbler-top');
    expect(g.availableTicketIds()).toContain('r1-gobbler-middle');
  });

  it('players get 3 cards; the secret card leaves the hand and they are dealt back up to 3', () => {
    const g = new Game(bots(2), { seed: 4, ...fast });
    expect(g.players.every((p) => p.hand.length === 3)).toBe(true);
    g.startDraft();
    while (g.phase === 'DRAFT') g.autoPick(g.currentDrafter!);
    g.startRace();
    expect(g.players.every((p) => p.hand.length === 2)).toBe(true);
    while (g.phase === 'RACE' || g.phase === 'FOLD_INTERMISSION') (g.phase === 'RACE' ? g.flip() : g.closeLive());
    g.toReveal();
    g.nextRace();
    expect(g.players.every((p) => p.hand.length === 3)).toBe(true);
  });

  it('race 3 doubles one ticket per player, including negative amounts', () => {
    const g = new Game(bots(2), { seed: 5, ...fast });
    playToEnd(g);
    const r3 = g.results[2];
    for (const p of r3.players) expect(p.lines.filter((l) => l.label.includes('doubled'))).toHaveLength(1);
    expect(g.results[0].players.flatMap((p) => p.lines).some((l) => l.label.includes('doubled'))).toBe(false);
  });

  it('a player who cannot cover a loss drops to 0', () => {
    const g = new Game(bots(2), { seed: 6, ...fast });
    g.startDraft();
    while (g.phase === 'DRAFT') g.autoPick(g.currentDrafter!);
    for (const p of g.players) {
      const risks = Object.fromEntries(g.ticketsOf(p.id).map((o) => [o.ticketId, 'risky' as const]));
      g.submitBets(p.id, { risks });
    }
    g.startRace();
    while (g.phase === 'RACE' || g.phase === 'FOLD_INTERMISSION') (g.phase === 'RACE' ? g.flip() : g.closeLive());
    for (const r of g.results[0].players) expect(r.balanceAfter).toBe(Math.max(0, r.balanceBefore + r.lines.reduce((s, l) => s + l.amount, 0)));
  });

  it('every race result records its seeds and a "who put in what" reveal for each player', () => {
    const g = new Game(bots(3), { seed: 8, ...fast });
    playToEnd(g);
    for (const r of g.results) {
      expect(r.seeds.length).toBeGreaterThanOrEqual(1);
      expect(r.reveal).toHaveLength(3);
    }
  });
});

describe('card first, animals, side bets', () => {
  it('secret card is chosen during the scouting report, before the draft, and cannot change after', () => {
    const g = new Game(bots(2), { seed: 40, ...fast });
    const p = g.players[0];
    expect(g.submitCard(p.id, 'nope')).toMatchObject({ ok: false });
    expect(g.submitCard(p.id, p.hand[1]).ok).toBe(true);
    g.startDraft(); // auto-picks a card for anyone who didn't choose
    expect(g.secretCards.get(p.id)).toBe(p.hand[1]);
    expect(g.secretCards.size).toBe(2);
    expect(g.submitCard(p.id, p.hand[0])).toMatchObject({ ok: false });
    while (g.phase === 'DRAFT') g.autoPick(g.currentDrafter!);
    expect(g.phase).toBe('BETS');
  });

  it('four different random animals race each game', () => {
    const a = new Game(bots(2), { seed: 1, ...fast });
    const names = a.config.mascots.map((m) => m.name);
    expect(new Set(names).size).toBe(4);
    expect(a.config.mascots.every((m) => m.emoji)).toBe(true);
    const others = [2, 3, 4, 5].map((s) => new Game(bots(2), { seed: s, ...fast }).config.mascots.map((m) => m.name).join());
    expect(new Set([names.join(), ...others]).size).toBeGreaterThan(1);
  });

  it('2 random side bets each race', () => {
    const g = new Game(bots(2), { seed: 41, ...fast });
    expect(g.tickets.filter((t) => t.kind === 'side')).toHaveLength(2);
    playToEnd(g);
    for (const r of g.results) expect(r.sideBets).toHaveLength(2);
  });

  it('reports how much each secret card changed everyone’s winnings; a card that never flipped changed nothing', () => {
    let checked = 0;
    for (let s = 50; s < 90 && checked < 3; s++) {
      const g = new Game(bots(4), { seed: s, ...fast });
      playToEnd(g);
      for (const r of g.results) {
        expect(r.impacts).toHaveLength(4);
        for (const rev of r.reveal) {
          const imp = r.impacts.find((i) => i.cardId === rev.cardId)!;
          expect(imp.by).toBe(rev.playerId);
          if (rev.flips.length === 0) {
            expect(imp.effects).toEqual([]);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('live bets', () => {
  function toFold(seed: number) {
    for (let s = seed; s < seed + 200; s++) {
      const g = new Game(bots(3), { seed: s, ...fast });
      g.startDraft();
      while (g.phase === 'DRAFT') g.autoPick(g.currentDrafter!);
      g.startRace();
      while (g.phase === 'RACE') g.flip();
      if (g.phase === 'FOLD_INTERMISSION' && g.liveMarkets.length) return g;
    }
    throw new Error('no fold found');
  }

  it('offers at most 3 priced markets with both sides; > 85% sides are locked; multiples within 1.1–12×', () => {
    const g = toFold(10);
    expect(g.liveMarkets.length).toBeGreaterThan(0);
    expect(g.liveMarkets.length).toBeLessThanOrEqual(3);
    for (const m of g.liveMarkets) {
      for (const s of [m.yes, m.no]) {
        expect(s.multiple).toBeGreaterThanOrEqual(1.1);
        expect(s.multiple).toBeLessThanOrEqual(12);
        if (s.p > 0.85) expect(s.locked).toBe(true);
      }
    }
  });

  it('everyone gets the same live budget per break, one bet per question, and locked sides are refused', () => {
    const g = toFold(20);
    const open = g.liveMarkets.find((m) => !m.yes.locked || !m.no.locked)!;
    const sideName = open.yes.locked ? 'no' : 'yes';
    // Everyone gets the same budget, whatever their balance.
    g.adjustBalance('p1', 40);
    expect(g.liveCap('p0')).toBe(5);
    expect(g.liveCap('p1')).toBe(5);
    expect(g.placeLiveBet('p0', open.id, sideName, 6).ok).toBe(false);
    expect(g.placeLiveBet('p0', open.id, sideName, 2).ok).toBe(true);
    // One bet per question.
    expect(g.placeLiveBet('p0', open.id, sideName, 1)).toMatchObject({ ok: false, message: 'You already bet on that one.' });
    const other = g.liveMarkets.find((m) => m.id !== open.id && (!m.yes.locked || !m.no.locked));
    if (other) {
      expect(g.placeLiveBet('p0', other.id, other.yes.locked ? 'no' : 'yes', 3).ok).toBe(true);
      expect(g.liveStaked('p0')).toBe(5);
    }
    const locked = g.liveMarkets.flatMap((m) => [m.yes.locked && ([m.id, 'yes'] as const), m.no.locked && ([m.id, 'no'] as const)]).find(Boolean);
    if (locked) expect(g.placeLiveBet('p1', locked[0], locked[1], 1).ok).toBe(false);
  });

  it('settles: win pays stake × (multiple − 1), loss costs the stake', () => {
    const g = toFold(30);
    const open = g.liveMarkets.find((m) => !m.yes.locked || !m.no.locked)!;
    const sideName = open.yes.locked ? 'no' : 'yes';
    expect(g.placeLiveBet('p0', open.id, sideName, 1).ok).toBe(true);
    g.closeLive();
    while (g.phase === 'RACE' || g.phase === 'FOLD_INTERMISSION') (g.phase === 'RACE' ? g.flip() : g.closeLive());
    const line = g.results[0].players.find((p) => p.playerId === 'p0')!.lines.find((l) => l.label.startsWith('Live'))!;
    expect(line.detail === 'Won' ? line.amount === Math.max(1, Math.round(open[sideName].multiple - 1)) : line.amount === -1).toBe(true);
  });
});

describe('payout tables and projection', () => {
  it('risky tickets get steadily worse the further back the mascot finishes; safe never goes negative', () => {
    const g = new Game(bots(2), { seed: 3, ...fast });
    for (const t of g.tickets.filter((x) => x.kind === 'mascot')) {
      const risky = t.risky as number[], safe = t.safe as number[];
      for (let i = 1; i < 4; i++) expect(risky[i]).toBeLessThan(risky[i - 1]);
      expect(Math.min(...safe)).toBeGreaterThanOrEqual(0);
    }
  });

  it('projects everyone’s points "if the race ended now", and matches the real payout when it does end', () => {
    const g = new Game(bots(3), { seed: 12, ...fast });
    g.startDraft();
    while (g.phase === 'DRAFT') g.autoPick(g.currentDrafter!);
    g.startRace();
    expect(g.projectedStandings()).toHaveLength(3);
    let lastProjection = g.projectedStandings()!;
    while (g.phase === 'RACE' || g.phase === 'FOLD_INTERMISSION') {
      if (g.phase === 'RACE') {
        const before = g.projectedStandings()!;
        g.flip();
        if ((g.phase as string) !== 'PAYOUT') lastProjection = before;
      } else g.closeLive();
    }
    // After the race, the projection uses the final standings: it equals the real deltas (ticket lines only, no live bets here).
    const r = g.results[0];
    const final = g.projectedStandings()!;
    for (const p of r.players) {
      const f = final.find((x) => x.playerId === p.playerId)!;
      expect(f.delta).toBe(p.lines.reduce((s, l) => s + l.amount, 0));
    }
    expect(lastProjection).toBeTruthy();
  });
});

describe('fortunes', () => {
  it('pools by exact amount, 100+ overflow, {name} inserted', () => {
    expect(poolKey(6)).toBe('6');
    expect(poolKey(7)).toBe('7');
    expect(poolKey(250)).toBe('100+');
    const bag = new FortuneBag(undefined, undefined, 1);
    expect(bag.draw(5, 'Rosa').text).toContain('Rosa');
  });

  it('no repeats until a pool is used up, and the last one never comes first after a reshuffle', () => {
    const pools = { '3': ['a', 'b', 'c'] };
    const bag = new FortuneBag(pools, undefined, 5);
    const first = [0, 1, 2].map(() => bag.draw(3, 'x').text);
    expect(new Set(first).size).toBe(3);
    for (let i = 0; i < 20; i++) {
      const last = bag.history.last['3'];
      const next = bag.draw(3, 'x');
      if (bag.history.bags['3'].length === 2) expect(next.text).not.toBe(pools['3'][last]);
    }
  });

  it('missing amounts show a labeled placeholder, never another amount', () => {
    const bag = new FortuneBag({ '3': ['a'] }, undefined, 1);
    const f = bag.draw(4, 'x');
    expect(f.placeholder).toBe(true);
    expect(f.text).toMatch(/^\[PLACEHOLDER\]/);
  });
});
