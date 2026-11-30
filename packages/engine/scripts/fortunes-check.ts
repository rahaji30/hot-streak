import { thinPools } from '../src/fortunes';

const thin = thinPools(4);
const missing = thin.filter((t) => t.count === 0);
console.log(`Pools with fewer than 4 fortunes: ${thin.length} of 102`);
if (missing.length) console.log(`Missing entirely (show a [PLACEHOLDER]): ${missing.map((m) => '$' + m.amount).join(', ')}`);
const byCount = new Map<number, string[]>();
for (const t of thin) byCount.set(t.count, [...(byCount.get(t.count) ?? []), t.amount]);
for (const [count, amounts] of [...byCount].sort((a, b) => a[0] - b[0])) console.log(`  ${count} written: $${amounts[0]}…$${amounts[amounts.length - 1]} (${amounts.length} amounts)`);
