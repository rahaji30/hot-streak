// Shared helpers for game screens: countdowns, commentary, player lookups.
import { useEffect, useMemo, useState } from 'react';
import { describeEvent, mascotName, DEFAULT_CONFIG } from '@hs/engine';
import type { PublicGame, RaceEvent, RoomSnapshot, MascotId } from '@hs/protocol';
import type { TrackPlayer } from '@hs/ui';

/** Seconds left until a server deadline, corrected for clock skew. */
export function useCountdown(deadline: number | null | undefined, serverNow: number | undefined) {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (serverNow) setOffset(serverNow - Date.now());
  }, [serverNow]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [deadline]);
  if (!deadline) return null;
  return Math.max(0, Math.ceil((deadline - (now + offset)) / 1000));
}

export function usePlayers(room: RoomSnapshot | null): Record<string, TrackPlayer & { id: string; isBot?: boolean; connected: boolean }> {
  return useMemo(() => Object.fromEntries((room?.players ?? []).map((p) => [p.id, { id: p.id, name: p.name, seat: p.seat, avatar: p.avatar, isBot: p.isBot, connected: p.connected }])), [room]);
}

const HYPE: Partial<Record<RaceEvent['type'], string[]>> = {
  FINISHED: ['AND THEY’RE HOME!', 'What a finish!', 'Across the line!'],
  DQ: ['Oh no!', 'Disaster!', 'That’s gonna hurt the bettors.'],
  COLLIDED: ['CRASH!', 'Pileup!', 'Watch out!'],
  FELL: ['Down goes', 'Timber!', 'Splat.'],
  TRACK_FOLDED: ['The mat folds!', 'Fold it up!'],
};

/** Commentary line for one flip's events. */
export function commentary(events: RaceEvent[], game: Pick<PublicGame, 'mascots'>): string[] {
  const config = { ...DEFAULT_CONFIG, mascots: game.mascots };
  const out: string[] = [];
  for (const e of events) {
    if (e.type === 'CARD_FLIPPED' || e.type === 'SNAPSHOT' || e.type === 'RACE_STARTED') continue;
    if (e.type === 'CARDS_BURNED') { out.push(`${e.count} cards burned face down.`); continue; }
    if (e.type === 'DECK_EMPTY') { out.push('The deck is empty!'); continue; }
    if (e.type === 'RESHUFFLED') { out.push('Shuffling every card back in…'); continue; }
    if (e.type === 'RACE_ENDED') { out.push('That’s the race!'); continue; }
    const line = describeEvent(e, config);
    if (!line) continue;
    const hype = HYPE[e.type];
    out.push(hype ? `${hype[e.flip % hype.length]} ${line}.` : `${line}.`);
  }
  return out;
}

export const mName = (game: Pick<PublicGame, 'mascots'>, id: MascotId) => mascotName({ ...DEFAULT_CONFIG, mascots: game.mascots }, id);
export const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1] ?? `${n}th`;
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
/** A live-bet question without the engine's "NOT: " prefix (the Yes/No chip says which side you took). */
export const betQuestion = (q: string) => q.replace(/^NOT: /, '');
/** Short, readable payout line label: "Penguin, Risky" or "Live bet: No on Fox finishes top 2". */
export const lineLabel = (label: string) =>
  label
    .replace(/ \((top|middle|bottom) ticket\)/, '')
    .replace(/ \(\d+ at [\d.]+×\)$/, '')
    .replace(/^Live: NOT: (.*)$/, 'Live bet: No on $1')
    .replace(/^Live: (?!Live bet)(.*)$/, 'Live bet: Yes on $1');

/** Events of the most recent flip (what the TV is animating right now). */
export function lastFlipEvents(game: PublicGame): RaceEvent[] {
  const log = game.race?.log ?? [];
  if (!log.length) return [];
  const f = log[log.length - 1].flip;
  return log.filter((e) => e.flip === f);
}
