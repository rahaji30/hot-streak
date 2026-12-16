// Dev-only page: /chibi-lab.html shows characters in 3D for visual checks.
import { createRoot } from 'react-dom/client';
import { Chibi, Avatar } from '@hs/ui';
import { cleanAvatar, randomAvatar } from '@hs/protocol';
import '@hs/tokens/tokens.css';
import '@hs/ui/ui.css';

let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const base = cleanAvatar({ skin: '#d29a6c', hair: '#2a1b12', hairStyle: 'curly', eyes: 'wide', jersey: { league: 'NBA', abbr: 'LAL', primary: '#552583', secondary: '#fdb927', number: 23 } })!;
const looks = [
  base,
  { ...base, skin: '#f6d3b3', hair: '#a36b32', hairStyle: 'short' as const, facialHair: 'beard' as const, accessory: 'cap' as const, headwear: 'cap' as const, eyes: 'dots' as const, jersey: { league: 'NFL' as const, abbr: 'KC', primary: '#e31837', secondary: '#ffb81c', number: 15 } },
  { ...base, skin: '#8d5a36', hair: '#1b1410', hairStyle: 'long' as const, eyes: 'happy' as const, glasses: 'round' as const, jersey: { league: 'MLS' as const, abbr: 'LAFC', primary: '#111111', secondary: '#c39e6d', number: 10 } },
  ...Array.from({ length: 5 }, () => randomAvatar(rand, 'Bob')),
];
const moods = ['excited', 'shocked', 'angry', 'panicked', 'crying', 'ko', 'confused', 'sleepy'] as const;
const q = new URLSearchParams(location.search);
function Lab() {
  return (
    <div style={{ padding: 16, color: '#fff', fontFamily: 'sans-serif' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {(q.has('big') ? looks.slice(0, 4) : looks).map((a, i) => (
          <div key={i} style={q.has('big') ? { width: 400, height: 545 } : { width: 200, height: 272 }}><Chibi a={a} animate={q.has('still') ? false : 'full'} name="Sara" view={q.has('back') && i === 0 ? 'back' : 'front'} /></div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        {looks.map((a, i) => <Avatar key={i} name="X" size={64} avatar={a} />)}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        {moods.map((m) => <div key={m} style={{ width: 110, height: 110 }}><Chibi a={looks[0]} crop="head" mood={m} animate={false} /></div>)}
      </div>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Lab />);
