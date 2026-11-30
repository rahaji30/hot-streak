// Builds DTCG tokens → CSS custom properties.
// primitive.color.flame.500  → --hs-p-color-flame-500
// semantic.action.primary    → --hs-action-primary: var(--hs-p-color-flame-500)
// `--check` validates every reference resolves without writing files.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const tokens = JSON.parse(readFileSync(join(here, 'src/tokens.json'), 'utf8'));
const check = process.argv.includes('--check');

function flatten(node, path = [], out = {}) {
  for (const [key, val] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    if (val && typeof val === 'object' && '$value' in val) out[[...path, key].join('.')] = val.$value;
    else if (val && typeof val === 'object') flatten(val, [...path, key], out);
  }
  return out;
}

const primitive = flatten(tokens.primitive);
const semantic = flatten(tokens.semantic);
const pVar = (path) => `--hs-p-${path.replaceAll('.', '-')}`;
const sVar = (path) => `--hs-${path.replaceAll('.', '-')}`;

const errors = [];
const resolve = (value, from) =>
  String(value).replace(/\{([^}]+)\}/g, (_, ref) => {
    if (!(ref in primitive)) errors.push(`${from} → {${ref}} does not exist in primitive tokens`);
    return `var(${pVar(ref)})`;
  });

const lines = [':root {', '  /* primitive */'];
for (const [path, value] of Object.entries(primitive)) lines.push(`  ${pVar(path)}: ${value};`);
lines.push('', '  /* semantic — components use these only */');
for (const [path, value] of Object.entries(semantic)) lines.push(`  ${sVar(path)}: ${resolve(value, path)};`);
lines.push('}', '');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
if (check) {
  console.log(`tokens ok: ${Object.keys(primitive).length} primitive, ${Object.keys(semantic).length} semantic`);
} else {
  mkdirSync(join(here, 'dist'), { recursive: true });
  writeFileSync(join(here, 'dist/tokens.css'), lines.join('\n'));
  console.log(`wrote dist/tokens.css (${Object.keys(semantic).length} semantic tokens)`);
}
