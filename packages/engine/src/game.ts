// A full game: 3 races of scouting + secret card → snake draft → Safe/Risky (+ double in race 3)
// → race (with live bets at folds) → payout → "who put in what" reveal → final results.
// Pure and deterministic given its seeds; the server only adds timers and sockets.
import { ANIMALS, buildCards, cardText, DEFAULT_CONFIG, mascotName, STACKS, type CardLibrary, type GameConfig, type PayoutRow, type Stack } from './config';
import { estimateLiveOdds, estimatePreRaceOdds, type PreRaceOdds } from './odds';
import { Race } from './race';
import { makeRng, newSeed, pick, shuffle, type Rng } from './rng';
import { SIDE_BETS, SIDE_BET_BY_ID } from './sidebets';
import type { MascotId, MascotState, RaceCard, RaceEvent } from './types';

export type GamePhaseName = 'PREVIEW' | 'DRAFT' | 'BETS' | 'RACE' | 'FOLD_INTERMISSION' | 'PAYOUT' | 'CARD_REVEAL' | 'FINAL_RESULTS';
export type Risk = 'safe' | 'risky';

export interface GamePlayerInit { id: string; name: string; isBot?: boolean }
interface GamePlayer extends GamePlayerInit { balance: number; hand: string[] }

export interface Ticket {
  id: string;
  kind: 'mascot' | 'side';
  mascot?: MascotId;
  stack?: Stack;
  sideBetId?: string;
  safe: PayoutRow | { correct: number; wrong: number };
  risky: PayoutRow | { correct: number; wrong: number };
}

export interface OwnedTicket { ticketId: string; playerId: string; risk: Risk; doubled: boolean }

export interface LiveSide { p: number; multiple: number; locked: boolean }
export interface LiveMarket {
  id: string;
  kind: 'win' | 'top2' | 'dq' | 'anotherDq';
  mascot?: MascotId;
  question: string;
  yes: LiveSide;
  no: LiveSide;
}
export interface LiveBet { playerId: string; marketId: string; mascot?: MascotId; side: 'yes' | 'no'; stake: number; multiple: number; question: string; fold: number; logIndex: number }

export interface PayoutLine { label: string; amount: number; detail: string }

/** How much one player's secret card changed everyone's ticket winnings this race. */
export interface CardImpact {
  /** Who put the card in. */
  by: string;
  cardId: string;
  /** Points each player won (+) or lost (−) because of this card, vs. the same race without it. Biggest first. */
  effects: { playerId: string; delta: number }[];
  /** Whose mascot bets the card pushed forward (helped) or set back (hurt) when it flipped, even if payouts didn't change. */
  touched: { playerId: string; mascot: MascotId; helped: boolean }[];
}

export interface RaceResult {
  race: number;
  standings: { mascot: MascotId; place: number; payoutPlace: number; status: string }[];
  sideBets: { id: string; text: string; happened: boolean }[];
  players: { playerId: string; lines: PayoutLine[]; delta: number; balanceBefore: number; balanceAfter: number }[];
  reveal: { playerId: string; cardId: string; cardText: string; flips: number[]; summary: string[] }[];
  impacts: CardImpact[];
  seeds: { label: string; seed: number }[];
  log: RaceEvent[];
}

export interface SubmitBets {
  risks: Record<string, Risk>;
  doubleTicketId?: string;
}

type Ok = { ok: true } | { ok: false; message: string };
const fail = (message: string): Ok => ({ ok: false, message });

export class Game {
  readonly config: GameConfig;
  readonly lib: CardLibrary;
  players: GamePlayer[];
  phase: GamePhaseName = 'PREVIEW';
  raceNo = 1;
  readonly races: number;
  private rng: Rng;
  readonly gameSeed: number;

  // per race
  faceUp: RaceCard[] = [];
  sideBetIds: string[] = [];
  tickets: Ticket[] = [];
  stacks = new Map<MascotId, string[]>();
  owned = new Map<string, OwnedTicket>();
  draftOrder: string[] = [];
  draftIndex = 0;
  /** Secret card each player put in this race (chosen during the scouting report, before any betting). */
  secretCards = new Map<string, string>();
  /** Safe/Risky (and race-3 double) choices, locked in after the draft. */
  betChoices = new Map<string, SubmitBets>();
  odds: PreRaceOdds | null = null;
  race: Race | null = null;
  cardOwners = new Map<string, string>();
  liveMarkets: LiveMarket[] = [];
  liveBets: LiveBet[] = [];
  results: RaceResult[] = [];
  private raceSeeds: { label: string; seed: number }[] = [];
  private firstDrafter = 0;
  private oddsSims: number;

  constructor(players: GamePlayerInit[], opts: { seed?: number; config?: GameConfig; oddsSims?: number } = {}) {
    if (players.length < 1) throw new Error('Need at least 1 player');
    const base = opts.config ?? DEFAULT_CONFIG;
    this.gameSeed = opts.seed ?? newSeed();
    this.rng = makeRng(this.gameSeed);
    // Four random animals race this game. Rules stay with the lane; only the look and name change.
    const animals = shuffle(ANIMALS, this.rng).slice(0, base.mascots.length);
    this.config = { ...base, mascots: base.mascots.map((m, i) => ({ ...m, name: animals[i]?.name ?? m.name, emoji: animals[i]?.emoji })) };
    this.lib = buildCards(this.config);
    this.races = this.config.tickets.races;
    this.oddsSims = opts.oddsSims ?? 1000;
    this.players = players.map((p) => ({ ...p, balance: this.config.tickets.startingBalance, hand: [] }));
    for (const p of this.players) this.dealUpTo(p);
    this.prepareRace();
  }

  // ---------------- helpers ----------------
  player(id: string) {
    return this.players.find((p) => p.id === id);
  }
  card(id: string) {
    return this.lib.byId.get(id)!;
  }
  ticket(id: string) {
    return this.tickets.find((t) => t.id === id);
  }
  ticketsOf(playerId: string) {
    return [...this.owned.values()].filter((o) => o.playerId === playerId);
  }
  ticketLabel(t: Ticket) {
    if (t.kind === 'side') return SIDE_BET_BY_ID.get(t.sideBetId!)!.text(this.config);
    return `${mascotName(this.config, t.mascot!)} (${t.stack} ticket)`;
  }

  private dealUpTo(p: GamePlayer) {
    const inHands = new Set(this.players.flatMap((x) => x.hand));
    const available = this.lib.pool.filter((c) => !inHands.has(c.id));
    const need = this.config.deck.handSize - p.hand.length;
    p.hand.push(...shuffle(available, this.rng).slice(0, Math.max(0, need)).map((c) => c.id));
  }

  // ---------------- race setup (scouting report + secret card) ----------------
  private prepareRace() {
    const n = this.players.length;
    const inHands = new Set(this.players.flatMap((p) => p.hand));
    const available = this.lib.pool.filter((c) => !inHands.has(c.id));
    const faceUpCount = Math.max(0, this.config.deck.raceDeckSize - this.lib.starters.length - n);
    this.faceUp = shuffle(available, this.rng).slice(0, faceUpCount);

    // Fresh random side bets every race.
    const per = Math.min(this.config.tickets.sideBetsPerRace, SIDE_BETS.length);
    this.sideBetIds = shuffle(SIDE_BETS.map((s) => s.id), this.rng).slice(0, per);

    // Tickets restock every race.
    const t = this.config.tickets;
    this.tickets = [];
    this.stacks = new Map();
    for (const m of this.config.mascots) {
      const ids: string[] = [];
      for (const stack of STACKS) {
        const o = t.overrides[`${m.id}.${stack}`] ?? {};
        const id = `r${this.raceNo}-${m.id}-${stack}`;
        this.tickets.push({ id, kind: 'mascot', mascot: m.id, stack, safe: o.safe ?? t.mascot[stack].safe, risky: o.risky ?? t.mascot[stack].risky });
        ids.push(id);
      }
      this.stacks.set(m.id, ids);
    }
    for (const sb of this.sideBetIds) {
      const o = t.overrides[`side.${sb}`] ?? {};
      this.tickets.push({
        id: `r${this.raceNo}-sb-${sb}`,
        kind: 'side',
        sideBetId: sb,
        safe: { correct: o.correct ?? t.sideBet.safe.correct, wrong: t.sideBet.safe.wrong },
        risky: { correct: t.sideBet.risky.correct, wrong: o.wrong ?? t.sideBet.risky.wrong },
      });
    }
    this.owned = new Map();
    this.secretCards = new Map();
    this.betChoices = new Map();
    this.race = null;
    this.cardOwners = new Map();
    this.liveMarkets = [];
    this.liveBets = [];
    this.raceSeeds = [];

    // Snake draft: 2 rounds, first drafter rotates each race.
    const seatOrder = this.players.map((p) => p.id);
    const k = this.firstDrafter % n;
    const rotated = [...seatOrder.slice(k), ...seatOrder.slice(0, k)];
    const order = [...rotated, ...rotated.slice().reverse()];
    this.draftOrder = order.slice(0, Math.min(order.length, this.tickets.length));
    this.draftIndex = 0;

    // Scouting odds: face-up cards known, secret cards unknown.
    this.odds = estimatePreRaceOdds({
      known: [...this.lib.starters, ...this.faceUp],
      unknownPool: this.lib.pool.filter((c) => !this.faceUp.includes(c)),
      secretCount: n,
      sideBetIds: this.sideBetIds,
      sims: this.oddsSims,
      rng: this.rng,
      config: this.config,
    });
    this.phase = 'PREVIEW';
  }

  /** Put one card from your hand into this race's deck (during the scouting report, before any betting). */
  submitCard(playerId: string, cardId: string): Ok {
    if (this.phase !== 'PREVIEW') return fail('Cards go in before the draft.');
    const p = this.player(playerId);
    if (!p) return fail('Unknown player.');
    if (!p.hand.includes(cardId)) return fail('Pick one of your cards.');
    this.secretCards.set(playerId, cardId);
    return { ok: true };
  }

  autoCard(playerId: string): Ok {
    const p = this.player(playerId)!;
    // Bots like cards that push the scouting favourite forward; everyone else gets a random card.
    let cardId = pick(p.hand, this.rng);
    if (p.isBot && this.odds) {
      const fav = (Object.entries(this.odds.win) as [MascotId, number][]).sort((a, b) => b[1] - a[1])[0][0];
      const good = p.hand.filter((id) => {
        const c = this.card(id);
        return c.owner === fav && ((c.move ?? 0) > 0 || c.star) && !c.fall;
      });
      if (good.length) cardId = pick(good, this.rng);
    }
    return this.submitCard(playerId, cardId);
  }

  get allCardsIn() {
    return this.players.every((p) => this.secretCards.has(p.id));
  }

  // ---------------- draft ----------------
  startDraft(): Ok {
    if (this.phase !== 'PREVIEW') return fail('Not in the scouting report.');
    for (const p of this.players) if (!this.secretCards.has(p.id)) this.autoCard(p.id);
    this.phase = this.draftOrder.length ? 'DRAFT' : 'BETS';
    return { ok: true };
  }

  get currentDrafter(): string | null {
    return this.phase === 'DRAFT' ? this.draftOrder[this.draftIndex] ?? null : null;
  }

  availableTicketIds(): string[] {
    const ids: string[] = [];
    for (const m of this.config.mascots) {
      const top = this.stacks.get(m.id)?.[0];
      if (top) ids.push(top);
    }
    for (const t of this.tickets) if (t.kind === 'side' && !this.owned.has(t.id)) ids.push(t.id);
    return ids;
  }

  draftPick(playerId: string, ticketId: string): Ok {
    if (this.phase !== 'DRAFT') return fail('The draft is not open.');
    if (this.currentDrafter !== playerId) return fail("It's not your pick yet.");
    if (!this.availableTicketIds().includes(ticketId)) return fail('That ticket is gone.');
    this.owned.set(ticketId, { ticketId, playerId, risk: 'safe', doubled: false });
    const t = this.ticket(ticketId)!;
    if (t.kind === 'mascot') this.stacks.set(t.mascot!, this.stacks.get(t.mascot!)!.filter((id) => id !== ticketId));
    this.draftIndex++;
    if (this.draftIndex >= this.draftOrder.length || this.availableTicketIds().length === 0) this.phase = 'BETS';
    return { ok: true };
  }

  /** Expected value of a ticket at Safe/Risky using the scouting odds. */
  ticketEv(t: Ticket, risk: Risk = 'safe'): number {
    const o = this.odds!;
    if (t.kind === 'side') {
      const p = o.sideBets[t.sideBetId!] ?? 0.5;
      const row = t[risk] as { correct: number; wrong: number };
      return p * row.correct + (1 - p) * row.wrong;
    }
    const w = o.win[t.mascot!], t2 = o.top2[t.mascot!];
    const p = [w, t2 - w, (1 - t2) / 2, (1 - t2) / 2];
    const row = t[risk] as PayoutRow;
    return p.reduce((s, pi, i) => s + pi * row[i], 0);
  }

  autoPick(playerId: string): Ok {
    const best = this.availableTicketIds()
      .map((id) => this.ticket(id)!)
      .sort((a, b) => this.ticketEv(b) - this.ticketEv(a) + (this.rng() - 0.5) * 0.6)[0];
    return best ? this.draftPick(playerId, best.id) : fail('No tickets left.');
  }

  // ---------------- Safe/Risky + doubling ----------------
  submitBets(playerId: string, s: SubmitBets): Ok {
    if (this.phase !== 'BETS') return fail('Betting is closed.');
    if (!this.player(playerId)) return fail('Unknown player.');
    const mine = this.ticketsOf(playerId);
    for (const o of mine) o.risk = s.risks?.[o.ticketId] === 'risky' ? 'risky' : 'safe';
    if (this.raceNo === this.races && mine.length) {
      const dbl = mine.find((o) => o.ticketId === s.doubleTicketId) ?? mine[0];
      mine.forEach((o) => (o.doubled = o === dbl));
    }
    this.betChoices.set(playerId, { risks: { ...(s.risks ?? {}) }, doubleTicketId: s.doubleTicketId });
    return { ok: true };
  }

  /** Default choices for bots and anyone who runs out of time. */
  autoBets(playerId: string): Ok {
    const p = this.player(playerId)!;
    const mine = this.ticketsOf(playerId);
    const risks: Record<string, Risk> = {};
    for (const o of mine) {
      const t = this.ticket(o.ticketId)!;
      risks[o.ticketId] = p.isBot && this.ticketEv(t, 'risky') > this.ticketEv(t, 'safe') + 0.5 ? 'risky' : 'safe';
    }
    const doubleTicketId = mine.slice().sort((a, b) => this.ticketEv(this.ticket(b.ticketId)!) - this.ticketEv(this.ticket(a.ticketId)!))[0]?.ticketId;
    return this.submitBets(playerId, { risks, doubleTicketId });
  }

  get allBetsIn() {
    return this.players.every((p) => this.betChoices.has(p.id));
  }

  // ---------------- the race ----------------
  startRace(): Ok {
    if (this.phase !== 'BETS') return fail('Not ready to race.');
    for (const p of this.players) if (!this.secretCards.has(p.id)) this.autoCard(p.id);
    for (const p of this.players) if (!this.betChoices.has(p.id)) this.autoBets(p.id);
    const secrets: RaceCard[] = [];
    for (const p of this.players) {
      const id = this.secretCards.get(p.id)!;
      p.hand = p.hand.filter((c) => c !== id);
      this.cardOwners.set(id, p.id);
      secrets.push(this.card(id));
    }
    this.race = new Race([...this.lib.starters, ...this.faceUp, ...secrets], this.config);
    const seed = newSeed();
    this.raceSeeds.push({ label: 'start', seed });
    this.race.start(makeRng(seed));
    this.phase = 'RACE';
    return { ok: true };
  }

  /** Flip one card. Returns the new events. Moves to FOLD_INTERMISSION or PAYOUT on its own. */
  flip(): RaceEvent[] {
    if (this.phase !== 'RACE' || !this.race) return [];
    const events = this.race.flipNext();
    if (this.race.phase === 'awaitingReshuffle') {
      if (this.race.pausedForFold) this.openLive();
      else events.push(...this.reshuffleNow('reshuffle'));
    }
    if (this.race.ended) this.settle();
    return events;
  }

  private reshuffleNow(label: string): RaceEvent[] {
    // Integrity rule: the seed is generated only now, after any live-bet window has closed.
    const seed = newSeed();
    this.raceSeeds.push({ label, seed });
    return this.race!.reshuffle(makeRng(seed));
  }

  // ---------------- live bets (fold intermission) ----------------
  private openLive() {
    const race = this.race!;
    const odds = estimateLiveOdds(race, this.config.live.simulations, makeRng(newSeed()));
    const L = this.config.live;
    const side = (p: number): LiveSide => ({
      p,
      multiple: p <= 0 ? L.maxMultiple : Math.min(L.maxMultiple, Math.max(L.minMultiple, Math.round((L.houseEdge / p) * 10) / 10)),
      locked: p > L.lockAbove || p <= 0,
    });
    const both = (p: number) => ({ yes: side(p), no: side(1 - p) });
    const all: LiveMarket[] = [];
    const racing = race.mascots.filter((m) => m.status === 'racing');
    const name = (id: MascotId) => mascotName(this.config, id);
    if (race.openPlaces.includes(1)) for (const m of racing) all.push({ id: `win-${m.id}`, kind: 'win', mascot: m.id, question: `${name(m.id)} wins`, ...both(odds.win[m.id]) });
    if (race.openPlaces.some((p) => p <= 2)) for (const m of racing) all.push({ id: `top2-${m.id}`, kind: 'top2', mascot: m.id, question: `${name(m.id)} finishes top 2`, ...both(odds.top2[m.id]) });
    for (const m of racing) all.push({ id: `dq-${m.id}`, kind: 'dq', mascot: m.id, question: `${name(m.id)} gets disqualified`, ...both(odds.dq[m.id]) });
    all.push({ id: 'another-dq', kind: 'anotherDq', question: 'Anyone else gets disqualified', ...both(odds.anotherDq) });

    // Show only a few: the most suspenseful (closest to a coin flip), one per kind first.
    const open = all.filter((m) => m.yes.p >= 0.05 && m.yes.p <= 0.95).sort((a, b) => Math.abs(a.yes.p - 0.5) - Math.abs(b.yes.p - 0.5));
    const chosen: LiveMarket[] = [];
    for (const m of open) if (chosen.length < L.marketsShown && !chosen.some((c) => c.kind === m.kind)) chosen.push(m);
    for (const m of open) if (chosen.length < L.marketsShown && !chosen.includes(m)) chosen.push(m);
    this.liveMarkets = chosen;
    this.phase = 'FOLD_INTERMISSION';
  }

  /** Everyone gets the same live-bet budget at each fold. */
  liveCap(_playerId?: string) {
    return this.config.live.budgetPerFold;
  }
  /** Stake already placed in the current break. */
  liveStaked(playerId: string) {
    const fold = this.race?.foldsDone ?? 0;
    return this.liveBets.filter((b) => b.playerId === playerId && b.fold === fold).reduce((s, b) => s + b.stake, 0);
  }

  placeLiveBet(playerId: string, marketId: string, sideName: 'yes' | 'no', stake: number): Ok {
    if (this.phase !== 'FOLD_INTERMISSION') return fail('Live betting is closed.');
    const m = this.liveMarkets.find((x) => x.id === marketId);
    if (!m) return fail('That bet is gone.');
    const s = m[sideName];
    if (s.locked) return fail('That side is locked: too likely to happen.');
    const amount = Math.floor(stake);
    if (!(amount >= 1)) return fail('Bet at least 1.');
    const fold = this.race!.foldsDone;
    if (this.config.live.oneBetPerQuestion && this.liveBets.some((b) => b.playerId === playerId && b.marketId === marketId && b.fold === fold)) {
      return fail('You already bet on that one.');
    }
    const left = this.liveCap(playerId) - this.liveStaked(playerId);
    if (amount > left) return fail(left > 0 ? `You can bet ${left} more this break.` : "You've hit your live-bet limit for this break.");
    const q = sideName === 'yes' ? m.question : `NOT: ${m.question}`;
    this.liveBets.push({ playerId, marketId, mascot: m.mascot, side: sideName, stake: amount, multiple: s.multiple, question: q, fold: this.race!.foldsDone, logIndex: this.race!.log.length });
    return { ok: true };
  }

  closeLive(): RaceEvent[] {
    if (this.phase !== 'FOLD_INTERMISSION') return [];
    this.phase = 'RACE';
    const events = this.reshuffleNow(`after fold ${this.race!.foldsDone}`);
    if (this.race!.ended) this.settle();
    return events;
  }

  // ---------------- payout & reveal ----------------
  /** What a player's tickets pay for a given race outcome (live bets not included). */
  private ticketLines(playerId: string, mascots: MascotState[], log: RaceEvent[]): PayoutLine[] {
    const place = new Map(mascots.map((m) => [m.id, m]));
    const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1] ?? `${n}th`;
    const lines: PayoutLine[] = [];
    for (const o of this.ticketsOf(playerId)) {
      const t = this.ticket(o.ticketId)!;
      let amount: number, detail: string;
      if (t.kind === 'mascot') {
        const m = place.get(t.mascot!)!;
        amount = (t[o.risk] as PayoutRow)[m.payoutPlace! - 1];
        detail = `${m.status === 'dq' ? 'DQ, ' : ''}${ordinal(m.payoutPlace!)}`;
      } else {
        const happened = SIDE_BET_BY_ID.get(t.sideBetId!)!.test(log, this.config);
        const row = t[o.risk] as { correct: number; wrong: number };
        amount = happened ? row.correct : row.wrong;
        detail = happened ? 'It happened' : "Didn't happen";
      }
      if (o.doubled) amount *= 2;
      lines.push({ label: `${this.ticketLabel(t)}, ${o.risk === 'risky' ? 'Risky' : 'Safe'}${o.doubled ? ', doubled' : ''}`, amount, detail });
    }
    return lines;
  }

  /**
   * For each secret card: replay the exact same race (same deck order, same reshuffle seeds)
   * with that card doing nothing, and compare everyone's ticket winnings.
   */
  private measureImpacts(): CardImpact[] {
    const race = this.race!;
    const total = (pid: string, mascots: MascotState[], log: RaceEvent[]) => this.ticketLines(pid, mascots, log).reduce((s, l) => s + l.amount, 0);
    const actual = new Map(this.players.map((p) => [p.id, total(p.id, race.mascots, race.log)]));
    const impacts: CardImpact[] = [];
    for (const [cardId, by] of this.cardOwners) {
      if (!this.player(by)) continue;
      const replay = new Race(race.cards, this.config, { neutralize: new Set([cardId]) });
      const seeds = this.raceSeeds.map((s) => s.seed);
      let i = 0;
      // Same seeds in the same order; if the replay needs more reshuffles than really happened, keep it deterministic.
      const nextRng = () => makeRng(seeds[i++] ?? (this.gameSeed + i * 7919) >>> 0);
      replay.start(nextRng());
      let guard = 0;
      while (replay.phase !== 'ended' && guard++ < 5000) {
        if (replay.phase === 'awaitingReshuffle') replay.reshuffle(nextRng());
        else replay.flipNext();
      }
      const effects = this.players
        .map((p) => ({ playerId: p.id, delta: actual.get(p.id)! - total(p.id, replay.mascots, replay.log) }))
        .filter((e) => e.delta !== 0)
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
      // What the card did to each mascot when it flipped: + for forward/up/finish, − for back/down/out.
      const score = new Map<MascotId, number>();
      const bump = (m: MascotId, d: number) => score.set(m, (score.get(m) ?? 0) + d);
      for (const e of race.log) {
        if (!('cardId' in e) || e.cardId !== cardId) continue;
        if (e.type === 'MOVED') bump(e.mascot, e.to - e.from);
        else if (e.type === 'RECOVERED' || e.type === 'FINISHED') bump(e.mascot, 2);
        else if (e.type === 'FELL') bump(e.mascot, -2);
        else if (e.type === 'TURNED') bump(e.mascot, e.facing === -1 ? -2 : 2);
        else if (e.type === 'DQ') bump(e.mascot, -10);
      }
      const touched: CardImpact['touched'] = [];
      for (const [mascot, sc] of score) {
        if (sc === 0) continue;
        for (const o of this.owned.values()) {
          const t = this.ticket(o.ticketId);
          if (t?.mascot === mascot && this.player(o.playerId) && !touched.some((x) => x.playerId === o.playerId && x.mascot === mascot)) {
            touched.push({ playerId: o.playerId, mascot, helped: sc > 0 });
          }
        }
      }
      impacts.push({ by, cardId, effects, touched });
    }
    return impacts;
  }

  private settle() {
    const race = this.race!;
    const log = race.log;
    const sideHappened = new Map(this.sideBetIds.map((id) => [id, SIDE_BET_BY_ID.get(id)!.test(log, this.config)]));

    const players = this.players.map((p) => {
      const lines = this.ticketLines(p.id, race.mascots, log);
      for (const b of this.liveBets.filter((x) => x.playerId === p.id)) {
        const yes = this.liveOutcome(b);
        const won = b.side === 'yes' ? yes : !yes;
        const amount = won ? Math.max(1, Math.round(b.stake * (b.multiple - 1))) : -b.stake; // a win always pays at least 1
        lines.push({ label: `Live: ${b.question} (${b.stake} at ${b.multiple}×)`, amount, detail: won ? 'Won' : 'Lost' });
      }
      const delta = lines.reduce((s, l) => s + l.amount, 0);
      const before = p.balance;
      p.balance = Math.max(0, p.balance + delta);
      return { playerId: p.id, lines, delta: p.balance - before, balanceBefore: before, balanceAfter: p.balance };
    });

    const reveal = this.players.filter((p) => this.secretCards.has(p.id)).map((p) => {
      const cardId = this.secretCards.get(p.id)!;
      const flips = log.filter((e) => e.type === 'CARD_FLIPPED' && e.cardId === cardId).map((e) => e.flip);
      const first = flips[0];
      const summary = first === undefined ? [] : log.filter((e) => e.flip === first && 'cardId' in e && e.cardId === cardId && e.type !== 'CARD_FLIPPED').map((e) => describeEvent(e, this.config)).filter(Boolean);
      return { playerId: p.id, cardId, cardText: cardText(this.config, this.card(cardId)), flips, summary };
    });

    this.results.push({
      race: this.raceNo,
      standings: race.standings(),
      sideBets: this.sideBetIds.map((id) => ({ id, text: SIDE_BET_BY_ID.get(id)!.text(this.config), happened: sideHappened.get(id)! })),
      players,
      reveal,
      impacts: this.measureImpacts(),
      seeds: this.raceSeeds.slice(),
      log: race.log.slice(),
    });
    this.phase = 'PAYOUT';
  }

  /**
   * "If the race ended right now": finished mascots keep their places, the rest are ranked by how far
   * along they are, DQ'd mascots stay at the bottom. Returns each player's projected points.
   */
  projectedStandings(): { playerId: string; balance: number; delta: number; projected: number }[] | null {
    const race = this.race;
    if (!race) return null;
    const mascots = race.mascots.map((m) => ({ ...m }));
    const open = race.openPlaces.slice().sort((a, b) => a - b);
    mascots
      .filter((m) => m.status === 'racing')
      .sort((a, b) => b.pos - a.pos || a.lane - b.lane)
      .forEach((m, i) => (m.place = m.payoutPlace = open[i] ?? 4));
    return this.players
      .map((p) => {
        let delta = this.ticketLines(p.id, mascots, race.log).reduce((s, l) => s + l.amount, 0);
        for (const b of this.liveBets.filter((x) => x.playerId === p.id)) {
          const yes = this.liveOutcome(b, mascots);
          const won = b.side === 'yes' ? yes : !yes;
          delta += won ? Math.max(1, Math.round(b.stake * (b.multiple - 1))) : -b.stake;
        }
        return { playerId: p.id, balance: p.balance, delta, projected: Math.max(0, p.balance + delta) };
      })
      .sort((a, b) => b.projected - a.projected);
  }

  private liveOutcome(b: LiveBet, mascots?: MascotState[]): boolean {
    const race = this.race!;
    if (b.marketId === 'another-dq') return race.log.slice(b.logIndex).some((e) => e.type === 'DQ');
    const m = (mascots ?? race.mascots).find((x) => x.id === b.mascot)!;
    if (b.marketId.startsWith('win-')) return m.place === 1;
    if (b.marketId.startsWith('top2-')) return m.place! <= 2;
    if (b.marketId.startsWith('dq-')) return m.status === 'dq';
    return false;
  }

  toReveal(): Ok {
    if (this.phase !== 'PAYOUT') return fail('Not at payouts.');
    this.phase = 'CARD_REVEAL';
    return { ok: true };
  }

  nextRace(): Ok {
    if (this.phase !== 'CARD_REVEAL') return fail('Not at the card reveal.');
    if (this.raceNo >= this.races) {
      this.phase = 'FINAL_RESULTS';
      return { ok: true };
    }
    this.raceNo++;
    this.firstDrafter++;
    for (const p of this.players) this.dealUpTo(p);
    this.prepareRace();
    return { ok: true };
  }

  standings() {
    return this.players
      .map((p) => ({ playerId: p.id, name: p.name, balance: p.balance }))
      .sort((a, b) => b.balance - a.balance)
      .map((s, i, arr) => ({ ...s, rank: arr.findIndex((x) => x.balance === s.balance) + 1 }));
  }

  /** Host ends the game early: jump to final results with current balances (an unfinished race doesn't pay out). */
  endNow(): Ok {
    if (this.phase === 'FINAL_RESULTS') return fail('The game is already over.');
    this.phase = 'FINAL_RESULTS';
    return { ok: true };
  }

  /** Host correction: give or take points. Balances never go below 0. */
  adjustBalance(playerId: string, delta: number): Ok {
    const p = this.player(playerId);
    if (!p) return fail('That player is not in this game.');
    const d = Math.trunc(Number(delta));
    if (!Number.isFinite(d) || d === 0) return fail('Enter a number of points.');
    p.balance = Math.max(0, p.balance + d);
    return { ok: true };
  }

  /** Remove a player mid-game (host kicked them). Their tickets go unowned. */
  removePlayer(playerId: string) {
    this.players = this.players.filter((p) => p.id !== playerId);
    this.draftOrder = this.draftOrder.filter((id, i) => i < this.draftIndex || id !== playerId);
    this.betChoices.delete(playerId);
    if (!this.race) this.secretCards.delete(playerId);
    this.liveBets = this.liveBets.filter((b) => b.playerId !== playerId);
    for (const [id, o] of this.owned) if (o.playerId === playerId) this.owned.delete(id);
    if (this.phase === 'DRAFT' && (this.draftIndex >= this.draftOrder.length || this.availableTicketIds().length === 0)) this.phase = 'BETS';
  }
}

/** Plain-English line for a race event (commentary, recap). */
export function describeEvent(e: RaceEvent, config: GameConfig = DEFAULT_CONFIG): string {
  const n = (id: MascotId) => mascotName(config, id);
  switch (e.type) {
    case 'MOVED': {
      const d = e.to - e.from;
      if (e.crawling) return `${n(e.mascot)} crawls ${d > 0 ? 'forward' : 'backward'} 1`;
      return d > 0 ? `${n(e.mascot)} moves ahead ${d}` : `${n(e.mascot)} goes backward ${-d}`;
    }
    case 'RECOVERED': return `${n(e.mascot)} ${e.stood ? 'gets back up' : 'turns to face the finish'}`;
    case 'SWERVED': return `${n(e.mascot)} swerves into lane ${e.toLane + 1}`;
    case 'TURNED': return `${n(e.mascot)} turns ${e.facing === 1 ? 'back toward the finish' : 'the wrong way'}`;
    case 'FELL': return e.byCollision ? `${n(e.mascot)} gets knocked down` : `${n(e.mascot)} falls down`;
    case 'COLLIDED': return `${n(e.mascot)} crashes into ${n(e.victim)}`;
    case 'DQ': return `${n(e.mascot)} is disqualified (${{ knockout: 'knocked out', 'out-back': 'off the back', 'out-side': 'off the side', folded: 'folded under the mat' }[e.reason]})`;
    case 'FINISHED': return `${n(e.mascot)} crosses the line in ${['1st', '2nd', '3rd', '4th'][e.place - 1]}`;
    case 'NO_EFFECT': return e.why === 'neutralized' ? '' : e.mascot ? `Nothing happens to ${n(e.mascot)} (${e.why})` : 'Nothing happens';
    case 'TRACK_FOLDED': return `The track folds at space ${e.line}`;
    default: return '';
  }
}
