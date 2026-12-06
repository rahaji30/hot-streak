// One race: deck → flips → folds → reshuffles → standings.
// Every state change is an event that carries its source card, so the TV animation,
// commentary, side bets and the "who put in what" recap all read the same log.
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { shuffle, type Rng } from './rng';
import type { DqReason, MascotDef, MascotId, MascotState, RaceCard, RaceEvent } from './types';

export type RacePhase = 'ready' | 'running' | 'awaitingReshuffle' | 'ended';

export interface RaceOptions {
  /** Emit a SNAPSHOT after every flip (needed for side-bet predicates). Default true. */
  snapshots?: boolean;
  /** Cards that do nothing when flipped (used to measure what a secret card changed). */
  neutralize?: Set<string>;
}

// Distributive Omit so each event variant keeps its own fields.
type EventInput = RaceEvent extends infer E ? (E extends RaceEvent ? Omit<E, 'flip'> : never) : never;

export class Race {
  mascots: MascotState[];
  deck: RaceCard[] = [];
  discard: RaceCard[] = [];
  backEdge = 0;
  foldsDone = 0;
  flip = 0;
  reshuffles = 0;
  phase: RacePhase = 'ready';
  /** True when the current pause came from a track fold (live-bet window). */
  pausedForFold = false;
  openPlaces = [1, 2, 3, 4];
  log: RaceEvent[] = [];
  private pendingDq: MascotState[] = [];
  private currentCard: RaceCard | null = null;
  private defs: Map<MascotId, MascotDef>;

  constructor(
    public cards: RaceCard[],
    public config: GameConfig = DEFAULT_CONFIG,
    private opts: RaceOptions = {},
  ) {
    const { track } = config;
    this.defs = new Map(config.mascots.map((m) => [m.id, m]));
    this.mascots = config.mascots.map((m) => ({
      id: m.id,
      lane: m.lane,
      pos: track.startOverrides[m.id] ?? track.startSpace,
      facing: 1,
      fallen: false,
      status: 'racing',
      place: null,
      payoutPlace: null,
    }));
  }

  // ---------------- public API ----------------

  start(rng: Rng): RaceEvent[] {
    if (this.phase !== 'ready') throw new Error('Race already started');
    const mark = this.log.length;
    this.deck = shuffle(this.cards, rng);
    this.emit({ type: 'RACE_STARTED' });
    this.burn();
    this.phase = 'running';
    this.snapshot();
    return this.log.slice(mark);
  }

  flipNext(): RaceEvent[] {
    if (this.phase !== 'running') throw new Error(`Cannot flip while ${this.phase}`);
    const mark = this.log.length;
    if (this.deck.length === 0) {
      this.handleEmptyDeck();
      return this.log.slice(mark);
    }
    const card = this.deck.shift()!;
    this.flip++;
    this.currentCard = card;
    this.emit({ type: 'CARD_FLIPPED', cardId: card.id });
    this.applyCard(card);
    this.discard.push(card);
    this.settleDqs();
    this.checkEnd();
    this.snapshot();
    this.currentCard = null;
    if (this.phase === 'running' && this.deck.length === 0) this.handleEmptyDeck();
    return this.log.slice(mark);
  }

  /** Shuffle every race card back into the deck, burn 3, resume. Seed must be drawn AFTER live bets close. */
  reshuffle(rng: Rng): RaceEvent[] {
    if (this.phase !== 'awaitingReshuffle') throw new Error('Not waiting for a reshuffle');
    const mark = this.log.length;
    this.reshuffles++;
    this.pausedForFold = false;
    if (this.reshuffles > this.config.deck.maxReshuffles) {
      this.forceEnd();
      return this.log.slice(mark);
    }
    this.deck = shuffle([...this.discard, ...this.deck], rng);
    this.discard = [];
    this.emit({ type: 'RESHUFFLED', cards: this.deck.length });
    this.burn();
    this.phase = 'running';
    return this.log.slice(mark);
  }

  /** Play the rest of the race with one RNG (simulations, tests). */
  runToEnd(rng: Rng): RaceEvent[] {
    const mark = this.log.length;
    if (this.phase === 'ready') this.start(rng);
    let guard = 0;
    while (this.phase !== 'ended' && guard++ < 10_000) {
      if (this.phase === 'awaitingReshuffle') this.reshuffle(rng);
      else this.flipNext();
    }
    return this.log.slice(mark);
  }

  get ended() {
    return this.phase === 'ended';
  }

  standings() {
    return this.mascots
      .map((m) => ({ mascot: m.id, place: m.place!, payoutPlace: m.payoutPlace!, status: m.status }))
      .sort((a, b) => a.place - b.place);
  }

  /** A copy that can be played forward independently (live odds). Log is not copied. */
  clone(opts: RaceOptions = { snapshots: false }): Race {
    const r = new Race(this.cards, this.config, opts);
    r.mascots = this.mascots.map((m) => ({ ...m }));
    r.deck = this.deck.slice();
    r.discard = this.discard.slice();
    r.backEdge = this.backEdge;
    r.foldsDone = this.foldsDone;
    r.flip = this.flip;
    r.reshuffles = this.reshuffles;
    r.phase = this.phase;
    r.pausedForFold = this.pausedForFold;
    r.openPlaces = this.openPlaces.slice();
    return r;
  }

  mascot(id: MascotId) {
    return this.mascots.find((m) => m.id === id)!;
  }

  // ---------------- rules ----------------

  private applyCard(card: RaceCard) {
    if (this.opts.neutralize?.has(card.id)) return this.emit({ type: 'NO_EFFECT', cardId: card.id, why: 'neutralized' });
    if (card.owner === 'multi') {
      const racing = this.mascots.filter((m) => m.status === 'racing');
      if (!racing.length) return this.emit({ type: 'NO_EFFECT', cardId: card.id, why: 'nobody racing' });
      for (const m of racing) this.applyEffect(m, card, true);
      return;
    }
    const m = this.mascot(card.owner);
    if (m.status !== 'racing') {
      return this.emit({ type: 'NO_EFFECT', cardId: card.id, mascot: m.id, why: m.status === 'finished' ? 'already finished' : 'disqualified' });
    }
    this.applyEffect(m, card, false);
  }

  private applyEffect(m: MascotState, card: RaceCard, multi: boolean) {
    const before = this.log.length;

    // Recover always resolves before movement.
    if (card.recover && (m.fallen || m.facing === -1)) {
      const stood = m.fallen;
      const turned = m.facing === -1;
      m.fallen = false;
      m.facing = 1;
      this.emit({ type: 'RECOVERED', cardId: card.id, mascot: m.id, stood, turned });
    }

    if (card.fall) {
      if (m.fallen) this.disqualify(m, 'knockout');
      else {
        m.fallen = true;
        this.emit({ type: 'FELL', cardId: card.id, mascot: m.id, byCollision: false });
      }
      return;
    }

    if (card.turn) {
      m.facing = m.facing === 1 ? -1 : 1;
      this.emit({ type: 'TURNED', cardId: card.id, mascot: m.id, facing: m.facing });
    }

    if (card.move) this.moveBy(m, card.move, multi);
    if (m.status !== 'racing') return;
    if (card.star) this.starMove(m);
    if (m.status !== 'racing') return;
    if (card.swerve) this.swerve(m);

    if (this.log.length === before) this.emit({ type: 'NO_EFFECT', cardId: card.id, mascot: m.id, why: 'nothing to do' });
  }

  private moveBy(m: MascotState, n: number, multi: boolean) {
    const crawling = m.fallen;
    const dist = crawling ? 1 : Math.abs(n);
    const dir = m.facing * Math.sign(n);
    this.travel(m, dir, dist, crawling, multi);
  }

  private travel(m: MascotState, dir: number, dist: number, crawling: boolean, multi: boolean) {
    const { finishSpace } = this.config.track;
    const card = this.currentCard!;
    const from = m.pos;
    let to = from + dir * dist;
    // Green multi cards can't carry anyone across the finish line: move as far as possible.
    if (multi && to >= finishSpace) to = Math.max(from, finishSpace - 1);
    if (to === from) {
      this.emit({ type: 'NO_EFFECT', cardId: card.id, mascot: m.id, why: 'held at the finish line' });
      return;
    }
    m.pos = Math.min(to, finishSpace);
    this.emit({ type: 'MOVED', cardId: card.id, mascot: m.id, from, to: m.pos, crawling });

    if (!multi) {
      const lo = Math.min(from, m.pos);
      const hi = Math.max(from, m.pos);
      // Into or through a stationary mascot's space: the stationary one falls.
      const victims = this.mascots.filter(
        (o) => o !== m && o.status === 'racing' && o.lane === m.lane && o.pos !== from && o.pos >= lo && o.pos <= hi,
      );
      for (const v of victims) this.collide(m, v);
    }

    if (m.pos >= finishSpace) this.finish(m);
    else if (m.pos < this.backEdge) this.disqualify(m, 'out-back');
  }

  private starMove(m: MascotState) {
    const card = this.currentCard!;
    const stars = (this.config.track.laneStars[String(m.lane)] ?? this.config.track.stars).slice().sort((a, b) => a - b);
    const target = m.facing === 1 ? stars.find((s) => s > m.pos) : [...stars].reverse().find((s) => s < m.pos && s >= this.backEdge);
    if (target === undefined) {
      this.emit({ type: 'NO_EFFECT', cardId: card.id, mascot: m.id, why: 'no star ahead' });
      return;
    }
    const dir = Math.sign(target - m.pos);
    this.travel(m, dir, m.fallen ? 1 : Math.abs(target - m.pos), m.fallen, false);
  }

  private swerve(m: MascotState) {
    const card = this.currentCard!;
    const def = this.defs.get(m.id)!;
    const delta = (def.swerve === 'right' ? 1 : -1) * m.facing;
    const toLane = m.lane + delta;
    if (toLane < 0 || toLane >= this.config.track.lanes) {
      this.disqualify(m, 'out-side');
      return;
    }
    const fromLane = m.lane;
    m.lane = toLane;
    this.emit({ type: 'SWERVED', cardId: card.id, mascot: m.id, fromLane, toLane });
    for (const v of this.mascots.filter((o) => o !== m && o.status === 'racing' && o.lane === toLane && o.pos === m.pos)) this.collide(m, v);
  }

  private collide(mover: MascotState, victim: MascotState) {
    const cardId = this.currentCard!.id;
    this.emit({ type: 'COLLIDED', cardId, mascot: mover.id, victim: victim.id });
    if (victim.fallen) this.disqualify(victim, 'knockout');
    else {
      victim.fallen = true;
      this.emit({ type: 'FELL', cardId, mascot: victim.id, byCollision: true });
    }
  }

  private finish(m: MascotState) {
    const place = Math.min(...this.openPlaces);
    this.openPlaces = this.openPlaces.filter((p) => p !== place);
    m.status = 'finished';
    m.fallen = false;
    m.place = m.payoutPlace = place;
    this.emit({ type: 'FINISHED', cardId: this.currentCard!.id, mascot: m.id, place });
  }

  private disqualify(m: MascotState, reason: DqReason) {
    if (m.status !== 'racing') return;
    m.status = 'dq';
    m.dqReason = reason;
    this.pendingDq.push(m);
    this.emit({ type: 'DQ', cardId: this.currentCard?.id, mascot: m.id, reason });
  }

  /** DQ'd mascots take the lowest open places; simultaneous DQs both pay out at the lower one. */
  private settleDqs() {
    if (!this.pendingDq.length) return;
    const worst = this.openPlaces.slice().sort((a, b) => b - a).slice(0, this.pendingDq.length);
    const payoutPlace = Math.max(...worst);
    // Assign the better of the shared places to whoever is further along (tie-break for display only).
    const ordered = this.pendingDq.slice().sort((a, b) => b.pos - a.pos);
    const places = worst.slice().sort((a, b) => a - b);
    ordered.forEach((m, i) => {
      m.place = places[i];
      m.payoutPlace = payoutPlace;
    });
    this.openPlaces = this.openPlaces.filter((p) => !worst.includes(p));
    this.pendingDq = [];
  }

  private checkEnd() {
    const racing = this.mascots.filter((m) => m.status === 'racing');
    if (racing.length > (this.config.track.runToLastMascot ? 0 : 1)) return;
    for (const m of racing) {
      const place = Math.min(...this.openPlaces);
      this.openPlaces = this.openPlaces.filter((p) => p !== place);
      m.place = m.payoutPlace = place;
    }
    this.phase = 'ended';
    this.emit({ type: 'RACE_ENDED', standings: this.standings() });
  }

  private handleEmptyDeck() {
    this.emit({ type: 'DECK_EMPTY' });
    const { foldLines } = this.config.track;
    let folded = false;
    if (this.foldsDone < foldLines.length) {
      const line = foldLines[this.foldsDone];
      this.foldsDone++;
      this.backEdge = line;
      folded = true;
      this.emit({ type: 'TRACK_FOLDED', line, fold: this.foldsDone });
      for (const m of this.mascots) if (m.status === 'racing' && m.pos < line) this.disqualify(m, 'folded');
      this.settleDqs();
      this.checkEnd();
      this.snapshot();
    }
    if (this.phase !== 'ended') {
      this.phase = 'awaitingReshuffle';
      this.pausedForFold = folded;
    }
  }

  /** Too many reshuffles (very rare): rank whoever is still racing by distance. */
  private forceEnd() {
    const racing = this.mascots.filter((m) => m.status === 'racing').sort((a, b) => b.pos - a.pos);
    for (const m of racing) {
      const place = Math.min(...this.openPlaces);
      this.openPlaces = this.openPlaces.filter((p) => p !== place);
      m.place = m.payoutPlace = place;
    }
    this.phase = 'ended';
    this.emit({ type: 'RACE_ENDED', standings: this.standings() });
  }

  private burn() {
    const n = Math.min(this.config.deck.burnCount, Math.max(0, this.deck.length - 1));
    this.discard.push(...this.deck.splice(0, n));
    this.emit({ type: 'CARDS_BURNED', count: n });
  }

  private snapshot() {
    if (this.opts.snapshots === false) return;
    this.emit({ type: 'SNAPSHOT', mascots: this.mascots.map((m) => ({ ...m })) });
  }

  private emit(e: EventInput) {
    this.log.push({ ...e, flip: this.flip } as RaceEvent);
  }
}
