// A full game: 3 races of scouting → snake draft → Safe/Risky + secret card → race
// (with live bets at folds) → payout → "who put in what" reveal → final results.
// Pure and deterministic given its seeds; the server only adds timers and sockets.
import { buildCards, cardText, DEFAULT_CONFIG, mascotName, STACKS, type CardLibrary, type GameConfig, type PayoutRow, type Stack } from './config';
import { estimateLiveOdds, estimatePreRaceOdds, type PreRaceOdds } from './odds';
import { Race } from './race';
import { makeRng, newSeed, pick, shuffle, type Rng } from './rng';
import { SIDE_BETS, SIDE_BET_BY_ID } from './sidebets';
import type { MascotId, RaceCard, RaceEvent } from './types';

export type GamePhaseName = 'PREVIEW' | 'DRAFT' | 'CARD_SUBMIT' | 'RACE' | 'FOLD_INTERMISSION' | 'PAYOUT' | 'CARD_REVEAL' | 'FINAL_RESULTS';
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
export interface RaceResult {
  race: number;
  standings: { mascot: MascotId; place: number; payoutPlace: number; status: string }[];
  sideBets: { id: string; text: string; happened: boolean }[];
  players: { playerId: string; lines: PayoutLine[]; delta: number; balanceBefore: number; balanceAfter: number }[];
  reveal: { playerId: string; cardId: string; cardText: string; flips: number[]; summary: string[] }[];
  seeds: { label: string; seed: number }[];
  log: RaceEvent[];
  suited: Record<MascotId, string | null>;
}

export interface SubmitBets {
  risks: Record<string, Risk>;
  doubleTicketId?: string;
  cardId: string;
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
  seeds: { label: string; seed: number }[] = [];

  // per race
  faceUp: RaceCard[] = [];
  sideBetIds: string[] = [];
  tickets: Ticket[] = [];
  stacks = new Map<MascotId, string[]>();
  owned = new Map<string, OwnedTicket>();
  draftOrder: string[] = [];
  draftIndex = 0;
  submissions = new Map<string, SubmitBets>();
  odds: PreRaceOdds | null = null;
  suited: Record<MascotId, string | null> = { gobbler: null, dangle: null, hurley: null, mum: null };
  race: Race | null = null;
  cardOwners = new Map<string, string>();
  liveMarkets: LiveMarket[] = [];
  liveBets: LiveBet[] = [];
  results: RaceResult[] = [];
  private raceSeeds: { label: string; seed: number }[] = [];
  private firstDrafter = 0;

  constructor(players: GamePlayerInit[], opts: { seed?: number; config?: GameConfig; oddsSims?: number } = {}) {
    if (players.length < 1) throw new Error('Need at least 1 player');
    this.config = opts.config ?? DEFAULT_CONFIG;
    this.lib = buildCards(this.config);
    this.races = this.config.tickets.races;
    this.gameSeed = opts.seed ?? newSeed();
    this.rng = makeRng(this.gameSeed);
    this.oddsSims = opts.oddsSims ?? 1000;
    this.players = players.map((p) => ({ ...p, balance: this.config.tickets.startingBalance, hand: [] }));
    for (const p of this.players) this.dealUpTo(p);
    this.prepareRace();
  }
  private oddsSims: number;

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
    const stackName = { top: 'top', middle: 'middle', bottom: 'bottom' }[t.stack!];
    return `${mascotName(this.config, t.mascot!)} (${stackName} ticket)`;
  }

  private dealUpTo(p: GamePlayer) {
    const inHands = new Set(this.players.flatMap((x) => x.hand));
    const available = this.lib.pool.filter((c) => !inHands.has(c.id));
    const need = this.config.deck.handSize - p.hand.length;
    p.hand.push(...shuffle(available, this.rng).slice(0, Math.max(0, need)).map((c) => c.id));
  }

  // ---------------- race setup (scouting report) ----------------
  private prepareRace() {
    const n = this.players.length;
    const inHands = new Set(this.players.flatMap((p) => p.hand));
    const available = this.lib.pool.filter((c) => !inHands.has(c.id));
    const faceUpCount = Math.max(0, this.config.deck.raceDeckSize - this.lib.starters.length - n);
    this.faceUp = shuffle(available, this.rng).slice(0, faceUpCount);

    // Side bets: random set for race 1; afterwards one new question replaces an old one.
    const per = Math.min(this.config.tickets.sideBetsPerRace, SIDE_BETS.length);
    if (this.raceNo === 1 || this.sideBetIds.length === 0) {
      this.sideBetIds = shuffle(SIDE_BETS.map((s) => s.id), this.rng).slice(0, per);
    } else {
      const unused = SIDE_BETS.map((s) => s.id).filter((id) => !this.sideBetIds.includes(id));
      if (unused.length) {
        const out = pick(this.sideBetIds, this.rng);
        this.sideBetIds = this.sideBetIds.map((id) => (id === out ? pick(unused, this.rng) : id));
      }
    }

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
    this.submissions = new Map();
    this.race = null;
    this.cardOwners = new Map();
    this.liveMarkets = [];
    this.liveBets = [];
    this.raceSeeds = [];

    // Who is "in the suit" this race: up to 4 random players, one per mascot.
    const suitedPlayers = shuffle(this.players, this.rng).slice(0, 4);
    this.suited = { gobbler: null, dangle: null, hurley: null, mum: null };
    this.config.mascots.forEach((m, i) => (this.suited[m.id] = suitedPlayers[i]?.id ?? null));

    // Snake draft: 2 rounds, first drafter rotates each race.
    const seatOrder = this.players.map((p) => p.id);
    const rotated = [...seatOrder.slice(this.firstDrafter % n), ...seatOrder.slice(0, this.firstDrafter % n)];
    const totalTickets = this.tickets.length;
    const order = [...rotated, ...rotated.slice().reverse()];
    this.draftOrder = order.slice(0, Math.min(order.length, totalTickets));
    this.draftIndex = 0;

    // Scouting odds: face-up cards known, secret cards unknown.
    this.odds = estimatePreRaceOdds({
      known: [...this.lib.starters, ...this.faceUp],
      unknownPool: available.filter((c) => !this.faceUp.includes(c)).concat(this.lib.pool.filter((c) => inHands.has(c.id))),
      secretCount: n,
      sideBetIds: this.sideBetIds,
      sims: this.oddsSims,
      rng: this.rng,
      config: this.config,
    });
    this.phase = 'PREVIEW';
  }

  // ---------------- draft ----------------
  startDraft(): Ok {
    if (this.phase !== 'PREVIEW') return fail('Not in the scouting report.');
    this.phase = 'DRAFT';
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
    if (this.draftIndex >= this.draftOrder.length || this.availableTicketIds().length === 0) this.phase = 'CARD_SUBMIT';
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

  // ---------------- Safe/Risky, doubling, secret card ----------------
  submitBets(playerId: string, s: SubmitBets): Ok {
    if (this.phase !== 'CARD_SUBMIT') return fail('Betting is closed.');
    const p = this.player(playerId);
    if (!p) return fail('Unknown player.');
    if (!p.hand.includes(s.cardId)) return fail('Pick one of your cards.');
    const mine = this.ticketsOf(playerId);
    for (const o of mine) o.risk = s.risks[o.ticketId] === 'risky' ? 'risky' : 'safe';
    if (this.raceNo === this.races && mine.length) {
      const dbl = mine.find((o) => o.ticketId === s.doubleTicketId) ?? mine[0];
      mine.forEach((o) => (o.doubled = o === dbl));
    }
    this.submissions.set(playerId, { ...s });
    return { ok: true };
  }

  /** Default choices for bots and anyone who runs out of time. */
  autoSubmit(playerId: string): Ok {
    const p = this.player(playerId)!;
    const mine = this.ticketsOf(playerId);
    const risks: Record<string, Risk> = {};
    for (const o of mine) {
      const t = this.ticket(o.ticketId)!;
      risks[o.ticketId] = p.isBot && this.ticketEv(t, 'risky') > this.ticketEv(t, 'safe') + 0.5 ? 'risky' : 'safe';
    }
    const backing = new Set(mine.map((o) => this.ticket(o.ticketId)!.mascot).filter(Boolean));
    const helpful = p.hand.filter((id) => {
      const c = this.card(id);
      return c.owner !== 'multi' && backing.has(c.owner) && ((c.move ?? 0) > 0 || c.star) && !c.fall;
    });
    const cardId = p.isBot && helpful.length ? pick(helpful, this.rng) : pick(p.hand, this.rng);
    const doubleTicketId = mine.slice().sort((a, b) => this.ticketEv(this.ticket(b.ticketId)!) - this.ticketEv(this.ticket(a.ticketId)!))[0]?.ticketId;
    return this.submitBets(playerId, { risks, cardId, doubleTicketId });
  }

  get allSubmitted() {
    return this.players.every((p) => this.submissions.has(p.id));
  }

  // ---------------- the race ----------------
  startRace(): Ok {
    if (this.phase !== 'CARD_SUBMIT') return fail('Not ready to race.');
    for (const p of this.players) if (!this.submissions.has(p.id)) this.autoSubmit(p.id);
    const secrets: RaceCard[] = [];
    for (const p of this.players) {
      const id = this.submissions.get(p.id)!.cardId;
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
    const markets: LiveMarket[] = [];
    const racing = race.mascots.filter((m) => m.status === 'racing');
    const name = (id: MascotId) => mascotName(this.config, id);
    if (race.openPlaces.includes(1)) for (const m of racing) markets.push({ id: `win-${m.id}`, kind: 'win', mascot: m.id, question: `${name(m.id)} wins`, ...both(odds.win[m.id]) });
    if (race.openPlaces.some((p) => p <= 2)) for (const m of racing) markets.push({ id: `top2-${m.id}`, kind: 'top2', mascot: m.id, question: `${name(m.id)} finishes top 2`, ...both(odds.top2[m.id]) });
    for (const m of racing) markets.push({ id: `dq-${m.id}`, kind: 'dq', mascot: m.id, question: `${name(m.id)} gets disqualified`, ...both(odds.dq[m.id]) });
    markets.push({ id: 'another-dq', kind: 'anotherDq', question: 'Anyone else gets disqualified', ...both(odds.anotherDq) });
    // Drop questions that are already settled (nothing to bet on).
    this.liveMarkets = markets.filter((m) => m.yes.p >= 0.01 && m.yes.p <= 0.99);
    this.phase = 'FOLD_INTERMISSION';
  }

  liveCap(playerId: string) {
    const p = this.player(playerId)!;
    return Math.max(this.config.live.minStake, Math.floor(p.balance * this.config.live.maxStakeShare));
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
  private settle() {
    const race = this.race!;
    const log = race.log;
    const place = new Map(race.mascots.map((m) => [m.id, m]));
    const sideHappened = new Map(this.sideBetIds.map((id) => [id, SIDE_BET_BY_ID.get(id)!.test(log, this.config)]));
    const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1] ?? `${n}th`;

    const players = this.players.map((p) => {
      const lines: PayoutLine[] = [];
      for (const o of this.ticketsOf(p.id)) {
        const t = this.ticket(o.ticketId)!;
        let amount: number, detail: string;
        if (t.kind === 'mascot') {
          const m = place.get(t.mascot!)!;
          amount = (t[o.risk] as PayoutRow)[m.payoutPlace! - 1];
          detail = `${m.status === 'dq' ? 'DQ, ' : ''}${ordinal(m.payoutPlace!)}`;
        } else {
          const happened = sideHappened.get(t.sideBetId!)!;
          const row = t[o.risk] as { correct: number; wrong: number };
          amount = happened ? row.correct : row.wrong;
          detail = happened ? 'It happened' : "Didn't happen";
        }
        if (o.doubled) amount *= 2;
        lines.push({ label: `${this.ticketLabel(t)}, ${o.risk === 'risky' ? 'Risky' : 'Safe'}${o.doubled ? ', doubled' : ''}`, amount, detail });
      }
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

    const reveal = this.players.map((p) => {
      const cardId = this.submissions.get(p.id)!.cardId;
      const flips = log.filter((e) => e.type === 'CARD_FLIPPED' && e.cardId === cardId).map((e) => e.flip);
      const first = flips[0];
      const summary = first === undefined ? [] : log.filter((e) => e.flip === first && 'cardId' in e && e.cardId === cardId && e.type !== 'CARD_FLIPPED').map((e) => describeEvent(e, this.config));
      return { playerId: p.id, cardId, cardText: cardText(this.config, this.card(cardId)), flips, summary };
    });

    this.results.push({
      race: this.raceNo,
      standings: race.standings(),
      sideBets: this.sideBetIds.map((id) => ({ id, text: SIDE_BET_BY_ID.get(id)!.text(this.config), happened: sideHappened.get(id)! })),
      players,
      reveal,
      seeds: this.raceSeeds.slice(),
      log: race.log.slice(),
      suited: { ...this.suited },
    });
    this.phase = 'PAYOUT';
  }

  private liveOutcome(b: LiveBet): boolean {
    const race = this.race!;
    if (b.marketId === 'another-dq') return race.log.slice(b.logIndex).some((e) => e.type === 'DQ');
    const m = race.mascot(b.mascot!);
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

  /** Remove a player mid-game (host kicked them). Their tickets stay unowned for payout purposes. */
  removePlayer(playerId: string) {
    this.players = this.players.filter((p) => p.id !== playerId);
    this.draftOrder = this.draftOrder.filter((id, i) => i < this.draftIndex || id !== playerId);
    this.submissions.delete(playerId);
    this.liveBets = this.liveBets.filter((b) => b.playerId !== playerId);
    for (const [id, o] of this.owned) if (o.playerId === playerId) this.owned.delete(id);
    if (this.phase === 'DRAFT' && (this.draftIndex >= this.draftOrder.length || this.availableTicketIds().length === 0)) this.phase = 'CARD_SUBMIT';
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
    case 'NO_EFFECT': return e.mascot ? `Nothing happens to ${n(e.mascot)} (${e.why})` : 'Nothing happens';
    case 'TRACK_FOLDED': return `The track folds at space ${e.line}`;
    default: return '';
  }
}
