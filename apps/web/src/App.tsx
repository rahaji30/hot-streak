import { normalizeCode } from '@hs/protocol';
import { usePath } from './lib/router';
import { HostScreen } from './routes/Host';
import { EnterCodeScreen, PlayScreen } from './routes/Play';
import { Gallery } from './routes/Gallery';
import { Home } from './routes/Home';

export function App() {
  const path = usePath();
  if (path.startsWith('/host')) return <HostScreen />;
  if (path.startsWith('/gallery')) return <Gallery />;
  const m = path.match(/^\/play\/([a-zA-Z]{4})\/?$/);
  if (m) return <PlayScreen key={m[1]} code={normalizeCode(m[1])} />;
  if (path.startsWith('/play')) return <EnterCodeScreen />;
  return <Home />;
}
