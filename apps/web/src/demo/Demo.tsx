// Live demo: the real TV and phone screens, wired to the real lobby server code
// running in this page over a simulated Wi-Fi network.
import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_PLAYERS, normalizeCode, type Ack, type PlayerJoinResult } from '@hs/protocol';
import { Button } from '@hs/ui';
import { DeviceProvider, type Device } from '../lib/device';
import { HOST_KEY, LAST_NAME_KEY, seatKey } from '../lib/socket';
import { HostScreen } from '../routes/Host';
import { EnterCodeScreen, PlayScreen } from '../routes/Play';
import { FakeClientSocket, FakeNetwork } from './fakeNet';

const JOIN_BASE = 'http://192.168.1.20:3000';
const TEST_NAMES = ['Grandma Jo', 'Uncle Ray', 'Mia', 'Dev', 'Aunt Rosa', 'Theo', 'Priya', 'Coach', 'Lou', 'Bea'];

class MemStore {
  private m = new Map<string, string>();
  get<T>(k: string): T | null {
    const v = this.m.get(k);
    return v ? (JSON.parse(v) as T) : null;
  }
  set(k: string, v: unknown) {
    this.m.set(k, JSON.stringify(v));
  }
  remove(k: string) {
    this.m.delete(k);
  }
}

interface PhoneState {
  id: number;
  label: string;
  store: MemStore;
  path: string;
  mount: number; // bump to simulate a page refresh
  online: boolean;
}

function makeDevice(net: FakeNetwork, store: MemStore, setPath: (p: string) => void, socketRef: { current: FakeClientSocket | null }): Device {
  return {
    store,
    navigate: setPath,
    checkRoom: async (code) => !!net.rooms.get(code),
    joinUrl: (room) => room.joinUrl,
    qrNote: 'Demo QR. Phones can’t reach this page’s pretend server, so use “Add a phone” below.',
    createSocket: () => {
      const s = new FakeClientSocket(net);
      socketRef.current = s;
      return s.asHsSocket();
    },
  };
}

export function Demo() {
  const net = useMemo(() => new FakeNetwork(JOIN_BASE), []);
  useEffect(() => () => net.dispose(), [net]);
  const tvStore = useMemo(() => new MemStore(), []);
  const [tvMount, setTvMount] = useState(0);
  const [phones, setPhones] = useState<PhoneState[]>([]);
  const nextId = useRef(1);
  const [busy, setBusy] = useState(false);

  const roomCode = () => tvStore.get<{ code: string }>(HOST_KEY)?.code ?? null;

  const addPhone = (how: 'scan' | 'type', seed?: { name: string; token: string; playerId: string }) => {
    const code = roomCode();
    const store = new MemStore();
    if (seed && code) {
      store.set(seatKey(code), seed);
      store.set(LAST_NAME_KEY, seed.name);
    }
    const id = nextId.current++;
    setPhones((ps) => [...ps, { id, label: `Phone ${id}`, store, path: how === 'scan' && code ? `/play/${code}` : '/play', mount: 0, online: true }]);
  };

  /** Fill the open seats with test players, each on its own simulated phone. */
  const fillRoom = async () => {
    const code = roomCode();
    const room = code ? net.rooms.get(code) : undefined;
    if (!code || !room) return;
    setBusy(true);
    const taken = new Set(room.players.map((p) => p.name.toLowerCase()));
    const names = TEST_NAMES.filter((n) => !taken.has(n.toLowerCase())).slice(0, MAX_PLAYERS - room.players.length);
    for (const name of names) {
      const s = new FakeClientSocket(net);
      await new Promise<void>((r) => s.once('connect', () => r()));
      const res = await new Promise<Ack<PlayerJoinResult>>((r) => s.emit('player:join', { code, name }, r));
      s.disconnect();
      if (res.ok) addPhone('scan', { name, token: res.token, playerId: res.playerId });
    }
    setBusy(false);
  };

  const update = (id: number, patch: (p: PhoneState) => Partial<PhoneState>) =>
    setPhones((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch(p) } : p)));

  return (
    <div className="demo">
      <header className="demo__head">
        <div>
          <h1 className="demo__title">Hot Streak, live</h1>
          <p className="demo__lede">
            The whole game: the real TV and phone screens and the real game server, all running inside this page over simulated Wi‑Fi. Add a phone or two, add computer players on the TV, and play.
          </p>
        </div>
        <ul className="demo__try">
          <li>Add a phone and join, then “Add computer player” on the TV.</li>
          <li>Start the game, build your racer (selfie upload works), then draft and bet.</li>
          <li>Live bets open when the track folds. Tap emotes during the race.</li>
          <li>Refresh a phone or the TV mid-game: everyone keeps their seat.</li>
        </ul>
      </header>

      <section className="demo__tv" aria-label="TV screen">
        <div className="demo__label">
          <span>TV</span>
          <button className="demo__link" onClick={() => setTvMount((n) => n + 1)}>Refresh TV</button>
        </div>
        <TvFrame>
          <DeviceProvider key={tvMount} device={makeDevice(net, tvStore, () => {}, { current: null })}>
            <HostScreen />
          </DeviceProvider>
        </TvFrame>
      </section>

      <section className="demo__phones" aria-label="Phones">
        <div className="demo__phonebar">
          <Button size="sm" onClick={() => addPhone('scan')}>Add a phone (scan QR)</Button>
          <Button size="sm" variant="secondary" onClick={() => addPhone('type')}>Add a phone (type code)</Button>
          <Button size="sm" variant="secondary" loading={busy} onClick={fillRoom}>Fill the room with test players</Button>
        </div>
        {phones.length === 0 ? (
          <p className="demo__empty">No phones yet. Add one to join the TV's room.</p>
        ) : (
          <div className="demo__row">
            {phones.map((p) => (
              <Phone
                key={p.id}
                net={net}
                phone={p}
                onPath={(path) => update(p.id, () => ({ path }))}
                onRefresh={() => update(p.id, (x) => ({ mount: x.mount + 1, online: true }))}
                onWifi={(online) => update(p.id, () => ({ online }))}
                onClose={() => setPhones((ps) => ps.filter((x) => x.id !== p.id))}
              />
            ))}
          </div>
        )}
      </section>
      <p className="demo__foot">
        The QR code can’t work in this demo: the game server runs inside this page, so a real phone has nothing to connect to. “Add a phone (scan QR)” stands in for scanning. To join from real phones, run the game on a laptop or host it online (see the README).
      </p>
    </div>
  );
}

function TvFrame({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = outer.current!;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1920));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={outer} className="tvframe" style={{ height: 1080 * scale }}>
      <div className="tvframe__inner" style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

function Phone({ net, phone, onPath, onRefresh, onWifi, onClose }: {
  net: FakeNetwork;
  phone: PhoneState;
  onPath: (p: string) => void;
  onRefresh: () => void;
  onWifi: (online: boolean) => void;
  onClose: () => void;
}) {
  const socketRef = useRef<FakeClientSocket | null>(null);
  const device = useMemo(() => makeDevice(net, phone.store, onPath, socketRef), [net, phone.store, phone.mount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    socketRef.current?.setOnline(phone.online);
  }, [phone.online]);

  const m = phone.path.match(/^\/play\/([A-Za-z]{4})$/);
  return (
    <figure className="phoneframe">
      <div className="phoneframe__screen">
        <DeviceProvider key={phone.mount} device={device}>
          {m ? <PlayScreen key={m[1]} code={normalizeCode(m[1])} /> : <EnterCodeScreen />}
        </DeviceProvider>
        {!phone.online && <div className="phoneframe__nowifi">Wi‑Fi off</div>}
      </div>
      <figcaption className="phoneframe__controls">
        <span className="phoneframe__name">{phone.label}</span>
        <button className="demo__link" onClick={onRefresh}>Refresh</button>
        <button className="demo__link" aria-pressed={!phone.online} onClick={() => onWifi(!phone.online)}>
          {phone.online ? 'Wi‑Fi off' : 'Wi‑Fi on'}
        </button>
        <button className="demo__link" onClick={onClose}>Close tab</button>
      </figcaption>
    </figure>
  );
}
