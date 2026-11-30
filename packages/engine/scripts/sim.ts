// Text simulator: `pnpm --filter @hs/engine sim` runs 10,000 races and a full 3-race bot game.
import { buildCards, describeEvent, Game, makeRng, Race, shuffle, SIDE_BETS, DEFAULT_CONFIG } from '../src/index';

const N = Number(process.argv[2] ?? 10000);
const lib = buildCards();
const rng = makeRng(12345);
const wins: Record<string, number> = {};
const side: Record<string, number> = {};
let flips = 0;
const folds = [0, 0, 0, 0];
for (let i = 0; i < N; i++) {
  const race = new Race([...lib.starters, ...shuffle(lib.pool, rng).slice(0, 14)]);
  race.runToEnd(rng);
  flips += race.flip;
  folds[race.foldsDone]++;
  const w = race.mascots.find((m) => m.place === 1)!.id;
  wins[w] = (wins[w] ?? 0) + 1;
  for (const s of SIDE_BETS) if (s.test(race.log, DEFAULT_CONFIG)) side[s.id] = (side[s.id] ?? 0) + 1;
}
const pct = (x: number) => `${((100 * x) / N).toFixed(1)}%`;
console.log(`${N} races: ${(flips / N).toFixed(1)} flips/race; folds 0/1/2/3: ${folds.map(pct).join(' / ')}`);
console.log('Win rate:', Object.entries(wins).map(([k, v]) => `${k} ${pct(v)}`).join(', '));
console.log('Side bets:', SIDE_BETS.map((s) => `${s.id} ${pct(side[s.id] ?? 0)}`).join(', '));

console.log('\n--- 3-race bot game ---');
const game = new Game([{ id: 'a', name: 'Ana', isBot: true }, { id: 'b', name: 'Ben', isBot: true }, { id: 'c', name: 'Cy', isBot: true }], { seed: 7, oddsSims: 300 });
while (game.phase !== 'FINAL_RESULTS') {
  if (game.phase === 'PREVIEW') game.startDraft();
  else if (game.phase === 'DRAFT') game.autoPick(game.currentDrafter!);
  else if (game.phase === 'BETS') game.startRace();
  else if (game.phase === 'RACE') {
    for (const e of game.flip()) {
      const line = describeEvent(e);
      if (line) console.log(`  [flip ${e.flip}] ${line}`);
    }
  } else if (game.phase === 'FOLD_INTERMISSION') {
    console.log('  -- fold: live bets --', game.liveMarkets.map((m) => `${m.question} ${m.yes.multiple}×`).join('; '));
    game.closeLive();
  } else if (game.phase === 'PAYOUT') {
    const r = game.results.at(-1)!;
    console.log(`Race ${r.race}:`, r.standings.map((s) => `${s.place}. ${s.mascot}${s.status === 'dq' ? ' (DQ)' : ''}`).join('  '));
    for (const p of r.players) console.log(`  ${p.playerId}: ${p.delta >= 0 ? '+' : ''}${p.delta} → ${p.balanceAfter}`);
    for (const i of r.impacts) if (i.effects[0]) console.log(`  ${i.by}'s card: biggest effect ${i.effects[0].delta > 0 ? '+' : ''}${i.effects[0].delta} for ${i.effects[0].playerId}`);
    game.toReveal();
  } else if (game.phase === 'CARD_REVEAL') game.nextRace();
}
console.log('Final:', game.standings().map((s) => `${s.rank}. ${s.name} ${s.balance}`).join(', '));
