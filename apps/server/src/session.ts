// Runs one room's game: wraps the engine's Game with timers, race pacing, bots,
// and the per-screen views (public for the TV, private for each phone).
import {
  cardText,
  FortuneBag,
  Game,
  SIDE_BET_BY_ID,
  type GamePhaseName,
  type MascotId,
  type RaceCard,
  type SubmitBets,
} from '@hs/engine';
import type { CardView, PrivateGame, PublicGame, Speed, TicketView } from '@hs/protocol';
import type { Room } from './rooms.js';

export interface Timing {
  previewMs: number;
  pickMs: number;
  submitMs: number;
  liveMs: number;
  payoutMs: number;
  revealMs: number;
  flipMs: number;
  dramaMs: number;
  raceStartMs: number;
  botMinMs: number;
  botMaxMs: number;
  awayPickMs: number;
}

/** Every timed step gets 2 minutes; the host can skip any of them from the TV ("Start now"). */
export const STEP_MS = 120_000;

export const DEFAULT_TIMING: Timing = {
  previewMs: STEP_MS,
  pickMs: STEP_MS,
  submitMs: STEP_MS,
  liveMs: STEP_MS,
  payoutMs: STEP_MS,
  revealMs: STEP_MS,
  flipMs: 2_300,
  dramaMs: 1_400,
  raceStartMs: 3_500,
  botMinMs: 900,
  botMaxMs: 2_600,
  awayPickMs: 4_000,
};

/** Instant timing for tests. */
export const TEST_TIMING: Timing = {
  previewMs: 50, pickMs: 50, submitMs: 50, liveMs: 50, payoutMs: 20, revealMs: 20,
  flipMs: 1, dramaMs: 0, raceStartMs: 1, botMinMs: 1, botMaxMs: 3, awayPickMs: 5,
};

type Ok = { ok: true } | { ok: false; message: string };

export class GameSession {
  game: Game | null = null;
  deadline: number | null = null;
  speed: Speed = 'normal';
  paused = false;
  liveDone = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private botTimers: ReturnType<typeof setTimeout>[] = [];
  private fortunes = new FortuneBag();
  private finalStandings: PublicGame['final'] = null;
  private disposed = false;

  constructor(
    private room: Room,
    private onChange: () => void,
    private timing: Timing = DEFAULT_TIMING,
    private now: () => number = Date.now,
    private oddsSims = 1000,
  ) {}

  // ---------------- lifecycle ----------------
  start(): Ok {
    const players = this.room.players.slice().sort((a, b) => a.seat - b.seat);
    if (players.length < 1) return { ok: false, message: 'Nobody is here yet.' };
    this.game = new Game(players.map((p) => ({ id: p.id, name: p.name, isBot: p.isBot })), { oddsSims: this.oddsSims });
    this.finalStandings = null;
    this.enter();
    return { ok: true };
  }

  dispose() {
    this.disposed = true;
    this.clearTimers();
  }

  /** Host pressed "continue": do whatever the current phase is waiting for, now. */
  hostContinue(): Ok {
    const g = this.game;
    if (!g) return { ok: false, message: 'No game running.' };
    switch (g.phase) {
      case 'PREVIEW': g.startDraft(); break;
      case 'DRAFT': g.autoPick(g.currentDrafter!); break;
      case 'BETS': g.startRace(); break;
      case 'FOLD_INTERMISSION': g.closeLive(); break;
      case 'PAYOUT': g.toReveal(); break;
      case 'CARD_REVEAL': g.nextRace(); break;
      default: return { ok: false, message: 'Nothing to skip right now.' };
    }
    this.enter();
    return { ok: true };
  }

  /** Pause stops every timer and the race. Resume restarts the current step's timer from the top. */
  setPaused(paused: boolean): Ok {
    if (!this.game) return { ok: false, message: 'No game running.' };
    if (this.game.phase === 'FINAL_RESULTS') return { ok: false, message: 'The game is over.' };
    this.paused = paused;
    if (paused) {
      this.clearTimers();
      this.deadline = null;
      this.onChange();
    } else this.enter();
    return { ok: true };
  }

  endNow(): Ok {
    const g = this.game;
    if (!g) return { ok: false, message: 'No game running.' };
    const r = g.endNow();
    if (r.ok) {
      this.paused = false;
      this.enter();
    }
    return r;
  }

  adjust(playerId: string, delta: number): Ok {
    const g = this.game;
    if (!g) return { ok: false, message: 'No game running.' };
    const r = g.adjustBalance(playerId, delta);
    if (r.ok) {
      // Final standings are computed once; refresh them if the host corrects points afterwards.
      if (g.phase === 'FINAL_RESULTS') {
        this.finalStandings = null;
        this.enter();
      } else this.onChange();
    }
    return r;
  }

  setSpeed(speed: Speed) {
    this.speed = speed === 'fast' ? 'fast' : 'normal';
    this.onChange();
  }

  // ---------------- player actions ----------------
  pick(playerId: string, ticketId: string): Ok {
    const g = this.game;
    if (!g) return { ok: false, message: 'No game running.' };
    const r = g.draftPick(playerId, ticketId);
    if (r.ok) this.enter();
    return r;
  }

  card(playerId: string, cardId: string): Ok {
    const g = this.game;
    if (!g) return { ok: false, message: 'No game running.' };
    const r = g.submitCard(playerId, cardId);
    if (r.ok) this.checkAllIn();
    return r;
  }

  bets(playerId: string, bets: SubmitBets): Ok {
    const g = this.game;
    if (!g) return { ok: false, message: 'No game running.' };
    const r = g.submitBets(playerId, bets);
    if (r.ok) this.checkAllIn();
    return r;
  }

  /** Everyone has chosen: move on after a short beat. */
  private checkAllIn() {
    const g = this.game!;
    if (g.phase === 'PREVIEW' && g.allCardsIn) this.schedule(1500, () => (g.phase === 'PREVIEW' && g.startDraft(), this.enter()));
    if (g.phase === 'BETS' && g.allBetsIn) this.schedule(800, () => (g.phase === 'BETS' && g.startRace(), this.enter()));
    this.onChange();
  }

  live(playerId: string, marketId: string, side: 'yes' | 'no', stake: number): Ok {
    const g = this.game;
    if (!g) return { ok: false, message: 'No game running.' };
    const r = g.placeLiveBet(playerId, marketId, side, stake);
    if (r.ok) this.onChange();
    return r;
  }

  markLiveDone(playerId: string): Ok {
    if (this.game?.phase !== 'FOLD_INTERMISSION') return { ok: false, message: 'Live betting is closed.' };
    this.liveDone.add(playerId);
    if (this.humans().every((p) => this.liveDone.has(p.id) || !p.connected)) {
      this.schedule(800, () => (this.game?.phase === 'FOLD_INTERMISSION' && this.game.closeLive(), this.enter()));
    }
    this.onChange();
    return { ok: true };
  }

  removePlayer(playerId: string) {
    const g = this.game;
    if (!g) return;
    g.removePlayer(playerId);
    this.liveDone.delete(playerId);
    if (this.finalStandings) this.finalStandings = null;
    // If we were only waiting on them, move on.
    if (!this.paused && g.phase === 'PREVIEW' && g.allCardsIn) g.startDraft();
    if (!this.paused && g.phase === 'BETS' && g.allBetsIn) g.startRace();
    this.enter();
    if (g.phase === 'FOLD_INTERMISSION' && !this.paused && this.humans().every((p) => this.liveDone.has(p.id) || !p.connected)) {
      this.schedule(800, () => (g.phase === 'FOLD_INTERMISSION' && g.closeLive(), this.enter()));
    }
  }

  /** A player reconnected / disconnected: re-evaluate who we're waiting on. */
  presenceChanged() {
    if (this.game?.phase === 'DRAFT') this.enter();
  }

  // ---------------- phase machine ----------------
  private enter() {
    const g = this.game;
    if (!g || this.disposed) return;
    this.clearTimers();
    this.room.phase = g.phase;
    if (this.paused && g.phase !== 'FINAL_RESULTS') {
      this.deadline = null;
      this.onChange();
      return;
    }
    if (g.phase === 'FINAL_RESULTS') this.paused = false;
    const t = this.timing;
    switch (g.phase) {
      case 'PREVIEW':
        for (const p of g.players) {
          const rp = this.room.players.find((x) => x.id === p.id);
          if (p.isBot || !rp) this.later(this.botDelay(), () => g.phase === 'PREVIEW' && !g.secretCards.has(p.id) && (g.autoCard(p.id), this.checkAllIn()));
        }
        this.setDeadline(t.previewMs, () => (g.startDraft(), this.enter()));
        if (g.allCardsIn) this.checkAllIn();
        break;
      case 'DRAFT': {
        const pid = g.currentDrafter!;
        const p = this.room.players.find((x) => x.id === pid);
        if (!p || p.isBot) this.schedule(this.botDelay(), () => (g.phase === 'DRAFT' && g.currentDrafter === pid && g.autoPick(pid), this.enter()));
        else if (!p.connected) this.setDeadline(t.awayPickMs, () => (g.autoPick(pid), this.enter()));
        else this.setDeadline(t.pickMs, () => (g.autoPick(pid), this.enter()));
        break;
      }
      case 'BETS':
        for (const p of g.players) {
          const rp = this.room.players.find((x) => x.id === p.id);
          if (p.isBot || !rp) this.later(this.botDelay(), () => g.phase === 'BETS' && !g.betChoices.has(p.id) && (g.autoBets(p.id), this.checkAllIn()));
        }
        this.setDeadline(t.submitMs, () => (g.startRace(), this.enter()));
        if (g.allBetsIn) this.checkAllIn();
        break;
      case 'RACE':
        this.deadline = null;
        this.scheduleFlip(g.race && g.race.flip === 0 ? t.raceStartMs : this.flipDelay());
        break;
      case 'FOLD_INTERMISSION':
        this.liveDone = new Set();
        for (const p of g.players.filter((x) => x.isBot)) {
          this.later(this.botDelay(), () => {
            if (g.phase !== 'FOLD_INTERMISSION') return;
            const open = g.liveMarkets.filter((m) => !m.yes.locked);
            if (open.length && Math.random() < 0.6) g.placeLiveBet(p.id, open[Math.floor(Math.random() * open.length)].id, 'yes', 1);
            this.liveDone.add(p.id);
            this.onChange();
          });
        }
        this.setDeadline(t.liveMs, () => (g.closeLive(), this.enter()));
        break;
      case 'PAYOUT':
        this.setDeadline(t.payoutMs, () => (g.toReveal(), this.enter()));
        break;
      case 'CARD_REVEAL':
        this.setDeadline(t.revealMs, () => (g.nextRace(), this.enter()));
        break;
      case 'FINAL_RESULTS':
        this.deadline = null;
        if (!this.finalStandings) {
          this.finalStandings = {
            standings: g.standings().map((s) => ({ ...s, fortune: this.fortunes.draw(s.balance, s.name).text })),
          };
        }
        break;
    }
    this.onChange();
  }

  private scheduleFlip(ms: number) {
    this.schedule(ms, () => {
      const g = this.game;
      if (!g || g.phase !== 'RACE') return;
      g.flip();
      const phase: GamePhaseName = g.phase;
      if (phase === 'RACE') {
        this.room.phase = phase;
        this.onChange();
        this.scheduleFlip(this.flipDelay());
      } else {
        // Fold or finish: give the last flip a beat before the next screen's timer starts.
        this.onChange();
        this.schedule(this.timing.dramaMs + this.timing.flipMs / 2, () => this.enter());
      }
    });
  }

  private flipDelay() {
    const g = this.game!;
    const last = g.race?.log.filter((e) => e.flip === g.race!.flip) ?? [];
    const drama = last.some((e) => e.type === 'DQ' || e.type === 'FINISHED' || e.type === 'COLLIDED' || e.type === 'RESHUFFLED');
    const base = this.timing.flipMs + (drama ? this.timing.dramaMs : 0);
    return this.speed === 'fast' ? Math.round(base / 2) : base;
  }

  private botDelay() {
    const { botMinMs, botMaxMs } = this.timing;
    return botMinMs + Math.random() * (botMaxMs - botMinMs);
  }

  private humans() {
    const ids = new Set(this.game?.players.map((p) => p.id));
    return this.room.players.filter((p) => !p.isBot && ids.has(p.id));
  }

  private setDeadline(ms: number, fn: () => void) {
    if (this.paused) return;
    this.deadline = this.now() + ms;
    this.schedule(ms, fn);
  }
  private schedule(ms: number, fn: () => void) {
    if (this.paused) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.disposed) fn();
    }, ms);
  }
  private later(ms: number, fn: () => void) {
    if (this.paused) return;
    this.botTimers.push(setTimeout(() => !this.disposed && !this.paused && fn(), ms));
  }
  private clearTimers() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.botTimers.forEach(clearTimeout);
    this.botTimers = [];
  }

  // ---------------- views ----------------
  private cardView(c: RaceCard): CardView {
    return { id: c.id, owner: c.owner, label: c.label, text: cardText(this.game!.config, c), starter: c.starter };
  }

  publicView(): PublicGame | null {
    const g = this.game;
    if (!g) return null;
    const raceStarted = !!g.race;
    const tickets: TicketView[] = g.tickets.map((t) => {
      const o = g.owned.get(t.id);
      const def = t.sideBetId ? SIDE_BET_BY_ID.get(t.sideBetId) : undefined;
      return {
        id: t.id,
        kind: t.kind,
        mascot: t.mascot,
        stack: t.stack,
        sideBetId: t.sideBetId,
        text: g.ticketLabel(t),
        note: def?.note,
        safe: t.safe,
        risky: t.risky,
        owner: o?.playerId ?? null,
        available: g.availableTicketIds().includes(t.id),
        risk: raceStarted ? o?.risk : undefined,
        doubled: raceStarted ? o?.doubled : undefined,
        chance: t.kind === 'side' ? g.odds?.sideBets[t.sideBetId!] : g.odds?.win[t.mascot!],
      };
    });
    const race = g.race;
    const result = (g.phase === 'PAYOUT' || g.phase === 'CARD_REVEAL') ? { ...g.results.at(-1)!, log: [] } : null;
    return {
      phase: g.phase,
      raceNo: g.raceNo,
      races: g.races,
      deadline: this.deadline,
      serverNow: this.now(),
      speed: this.speed,
      paused: this.paused,
      mascots: g.config.mascots,
      track: g.config.track,
      balances: Object.fromEntries(g.players.map((p) => [p.id, p.balance])),
      playerIds: g.players.map((p) => p.id),
      faceUp: g.faceUp.map((c) => this.cardView(c)),
      secretCount: g.players.length,
      odds: g.odds ? { win: g.odds.win, top2: g.odds.top2, sideBets: g.odds.sideBets } : null,
      tickets,
      draft: { order: g.draftOrder, index: g.draftIndex, current: g.currentDrafter },
      cardsIn: [...g.secretCards.keys()],
      betsIn: [...g.betChoices.keys()],
      race: race
        ? {
            flip: race.flip,
            deckLeft: race.deck.length,
            backEdge: race.backEdge,
            foldsDone: race.foldsDone,
            phase: race.phase,
            mascots: race.mascots.map((m) => ({ ...m })),
            log: race.log,
            cards: Object.fromEntries(race.cards.map((c) => [c.id, this.cardView(c)])),
            projection: g.phase === 'RACE' || g.phase === 'FOLD_INTERMISSION' ? g.projectedStandings() ?? [] : [],
          }
        : null,
      live:
        g.phase === 'FOLD_INTERMISSION'
          ? {
              markets: g.liveMarkets,
              betCounts: Object.fromEntries(g.players.map((p) => [p.id, g.liveBets.filter((b) => b.playerId === p.id && b.fold === race?.foldsDone).length])),
              done: [...this.liveDone],
            }
          : null,
      result,
      history: g.results.map((r) => ({
        race: r.race,
        winner: r.standings.find((s) => s.place === 1)!.mascot as MascotId,
        deltas: Object.fromEntries(r.players.map((p) => [p.playerId, p.delta])),
      })),
      final: g.phase === 'FINAL_RESULTS' ? this.finalStandings : null,
    };
  }

  privateView(playerId: string): PrivateGame | null {
    const g = this.game;
    const p = g?.player(playerId);
    if (!g || !p) return null;
    const secret = g.secretCards.get(playerId) ?? null;
    const cardFlips = secret && g.race ? g.race.log.filter((e) => e.type === 'CARD_FLIPPED' && e.cardId === secret).map((e) => e.flip) : [];
    return {
      playerId,
      hand: p.hand.filter((id) => id !== secret).map((id) => this.cardView(g.card(id))),
      tickets: g.ticketsOf(playerId).map((o) => ({ ticketId: o.ticketId, risk: o.risk, doubled: o.doubled })),
      secretCard: secret ? this.cardView(g.card(secret)) : null,
      betsIn: g.betChoices.has(playerId),
      cardFlips,
      liveBets: g.liveBets.filter((b) => b.playerId === playerId),
      liveCap: g.liveCap(playerId),
      liveStaked: g.phase === 'FOLD_INTERMISSION' ? g.liveStaked(playerId) : 0,
      liveDone: this.liveDone.has(playerId),
    };
  }
}
