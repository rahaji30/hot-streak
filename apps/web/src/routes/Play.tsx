// Phone screens: enter code → enter name → waiting in the lobby.
// A refresh, a locked screen or a Wi-Fi blip reclaims the same seat with the token saved in localStorage.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CODE_LENGTH, NAME_MAX, normalizeCode, type JoinErrorCode, type PrivateGame, type PublicGame, type RoomSnapshot } from '@hs/protocol';
import { PlayGame } from './PlayGame';
import { Badge, Button, Heading, Input, LobbyGrid, ScoreboardCode, Text } from '@hs/ui';
import { LAST_NAME_KEY, seatKey, type HsSocket, type SavedSeat } from '../lib/socket';
import { useDevice } from '../lib/device';
import { useConfirm } from '../lib/confirm';
import { Wordmark } from './Host';

// ---------- /play ----------
export function EnterCodeScreen() {
  const { navigate, checkRoom } = useDevice();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [checking, setChecking] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== CODE_LENGTH) return setError('Room codes are 4 letters. Look for them on the TV.');
    setChecking(true);
    const found = await checkRoom(code);
    setChecking(false);
    if (!found) return setError(`No room called ${code}. Check the letters on the TV.`);
    navigate(`/play/${code}`);
  };

  return (
    <main className="phone">
      <Wordmark small />
      <form className="phone__body" onSubmit={submit} noValidate>
        <Heading level={1} size="hero">Join a game</Heading>
        <Text tone="secondary">Type the 4 letters shown on the TV.</Text>
        <Input
          label="Room code"
          className="codefield"
          value={code}
          onChange={(e) => {
            setError(undefined);
            setCode(normalizeCode(e.target.value));
          }}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          maxLength={CODE_LENGTH}
          placeholder="ABCD"
          error={error}
          autoFocus
        />
        <Button type="submit" block loading={checking}>
          Find room
        </Button>
      </form>
    </main>
  );
}

// ---------- /play/:code ----------
type View =
  | { kind: 'connecting' }
  | { kind: 'name' }
  | { kind: 'joined'; playerId: string }
  | { kind: 'error'; error: JoinErrorCode | 'CLOSED'; message: string };

export function PlayScreen({ code }: { code: string }) {
  const { createSocket, store, navigate } = useDevice();
  const { confirm, dialog } = useConfirm('phone');
  const socketRef = useRef<HsSocket | null>(null);
  const [view, setView] = useState<View>({ kind: 'connecting' });
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [online, setOnline] = useState(true);
  const [name, setName] = useState(() => store.get<string>(LAST_NAME_KEY) ?? '');
  const [nameError, setNameError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [game, setGame] = useState<{ game: PublicGame | null; me: PrivateGame | null }>({ game: null, me: null });
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    const socket = createSocket();
    socketRef.current = socket;
    let everConnected = false;

    socket.on('connect', () => {
      setOnline(true);
      const saved = store.get<SavedSeat>(seatKey(code));
      if (!saved) {
        if (!everConnected) setView({ kind: 'name' });
        everConnected = true;
        return;
      }
      everConnected = true;
      socket.emit('player:join', { code, name: saved.name, token: saved.token }, (res) => {
        if (res.ok) {
          store.set(seatKey(code), { token: res.token, playerId: res.playerId, name: saved.name });
          setRoom(res.room);
          setView({ kind: 'joined', playerId: res.playerId });
        } else if (res.error === 'ROOM_NOT_FOUND' || res.error === 'KICKED') {
          store.remove(seatKey(code));
          setView({ kind: 'error', error: res.error, message: res.message });
        } else if (res.error === 'GAME_STARTED' || res.error === 'ROOM_LOCKED' || res.error === 'ROOM_FULL') {
          // Seat was released (gone too long) and the room has moved on.
          store.remove(seatKey(code));
          setView({ kind: 'error', error: res.error, message: res.message });
        } else {
          setView({ kind: 'name' });
        }
      });
    });
    socket.on('disconnect', () => setOnline(false));
    socket.on('game:state', (s) => setGame(s));
    socket.on('room:state', (s) => {
      setRoom(s);
      // If the lobby released our seat while we were away, send us back to the name screen.
      const v = viewRef.current;
      if (v.kind === 'joined' && !s.players.some((p) => p.id === v.playerId)) {
        store.remove(seatKey(code));
        setView({ kind: 'name' });
      }
    });
    socket.on('player:kicked', () => {
      store.remove(seatKey(code));
      setView({ kind: 'error', error: 'KICKED', message: 'The host removed you from this room.' });
    });
    socket.on('room:closed', () => {
      store.remove(seatKey(code));
      setView({ kind: 'error', error: 'CLOSED', message: 'The host ended this room. Scan the new code on the TV.' });
    });
    return () => {
      socket.disconnect();
    };
  }, [code]);

  const join = (e: FormEvent) => {
    e.preventDefault();
    const socket = socketRef.current;
    if (!socket) return;
    if (!name.trim()) return setNameError('Type a name first.');
    setBusy(true);
    socket.emit('player:join', { code, name }, (res) => {
      setBusy(false);
      if (res.ok) {
        const me = res.room.players.find((p) => p.id === res.playerId)!;
        store.set(seatKey(code), { token: res.token, playerId: res.playerId, name: me.name });
        store.set(LAST_NAME_KEY, me.name);
        setRoom(res.room);
        setView({ kind: 'joined', playerId: res.playerId });
      } else if (res.error === 'NAME_TAKEN' || res.error === 'NAME_INVALID' || res.error === 'RATE_LIMITED') {
        setNameError(res.message);
      } else {
        setView({ kind: 'error', error: res.error as JoinErrorCode, message: res.message });
      }
    });
  };

  const rename = (e: FormEvent) => {
    e.preventDefault();
    socketRef.current?.emit('player:rename', name, (res) => {
      if (!res.ok) return setNameError(res.message);
      const saved = store.get<SavedSeat>(seatKey(code));
      if (saved) store.set(seatKey(code), { ...saved, name: name.trim() });
      store.set(LAST_NAME_KEY, name.trim());
      setRenaming(false);
      setNameError(undefined);
    });
  };

  const leave = async () => {
    const ok = await confirm({ title: 'Leave this room?', body: 'You can join again with the code while the game is still in the lobby.', confirmLabel: 'Leave room', danger: true });
    if (!ok) return;
    socketRef.current?.emit('player:leave', () => {
      store.remove(seatKey(code));
      navigate('/play');
    });
  };

  const banner = !online ? (
    <div className="phone__banner" role="status">Reconnecting… your seat is saved.</div>
  ) : room && !room.hostConnected ? (
    <div className="phone__banner" role="status">The TV lost connection. Hang tight.</div>
  ) : null;

  if (view.kind === 'connecting') {
    return (
      <main className="phone phone--center">
        <Text tone="secondary">Connecting…</Text>
      </main>
    );
  }

  if (view.kind === 'error') {
    const retry = view.error === 'ROOM_LOCKED' || view.error === 'ROOM_FULL';
    return (
      <main className="phone">
        <Wordmark small />
        <div className="phone__body">
          <Heading level={1} size="title">{errorTitle(view.error)}</Heading>
          <Text tone="secondary">{view.message}</Text>
          {retry && (
            <Button block onClick={() => window.location.reload()}>
              Try again
            </Button>
          )}
          <Button block variant={retry ? 'secondary' : 'primary'} onClick={() => navigate('/play')}>
            Enter a different code
          </Button>
        </div>
      </main>
    );
  }

  if (view.kind === 'name') {
    return (
      <main className="phone">
        {banner}
        <Wordmark small />
        <form className="phone__body" onSubmit={join} noValidate>
          <div className="phone__room">
            <Text tone="secondary" size="label">Joining room</Text>
            <ScoreboardCode code={code} size="phone" />
          </div>
          <Input
            label="Your name"
            hint="This is what everyone sees on the TV."
            value={name}
            onChange={(e) => {
              setNameError(undefined);
              setName(e.target.value);
            }}
            maxLength={NAME_MAX + 4}
            autoComplete="nickname"
            enterKeyHint="go"
            error={nameError}
            autoFocus
          />
          <Button type="submit" block loading={busy}>
            Join game
          </Button>
        </form>
      </main>
    );
  }

  // Joined
  const me = room?.players.find((p) => p.id === view.playerId);
  const started = room && room.phase !== 'LOBBY';
  if (room && started && socketRef.current) {
    return (
      <main className="phone" style={me ? { ['--seat' as string]: `var(--hs-player-seat-${(me.seat % 8) + 1})` } : undefined}>
        {banner}
        <PlayGame room={room} game={game.game} me={game.me} playerId={view.playerId} socket={socketRef.current} />
      </main>
    );
  }
  return (
    <main className="phone" style={me ? { ['--seat' as string]: `var(--hs-player-seat-${(me.seat % 8) + 1})` } : undefined}>
      {banner}
      <div className="phone__top">
        <Wordmark small />
        <Badge tone={online ? 'online' : 'away'}>{room?.code}</Badge>
      </div>
      <div className="phone__body">
        <div className="seatcard">
          <span className="seatcard__num">{me ? me.seat + 1 : '·'}</span>
          <div>
            <Heading level={1} size="title">{started ? 'Game starting' : "You're in"}</Heading>
            <Text tone="secondary">
              {started
                ? 'Eyes on the TV. Selfies are next.'
                : `Seat ${me ? me.seat + 1 : ''}, ${me?.name}. Watch the TV — the host starts when everyone's here.`}
            </Text>
          </div>
        </div>

        {renaming ? (
          <form className="stack" onSubmit={rename} noValidate>
            <Input label="New name" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX + 4} error={nameError} autoFocus />
            <div className="row">
              <Button type="submit">Save name</Button>
              <Button type="button" variant="ghost" onClick={() => (setRenaming(false), setNameError(undefined))}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}

        {room && (
          <section className="stack">
            <Text tone="muted" size="label">
              {room.players.length} of {room.maxPlayers} players
            </Text>
            <LobbyGrid players={room.players} maxPlayers={room.players.length} scale="phone" youId={view.playerId} />
          </section>
        )}

        {!started && !renaming && (
          <div className="row row--spread">
            <Button variant="secondary" size="sm" onClick={() => (setName(me?.name ?? name), setRenaming(true))}>
              Change name
            </Button>
            <Button variant="ghost" size="sm" onClick={leave}>
              Leave room
            </Button>
          </div>
        )}
      </div>
      {dialog}
    </main>
  );
}

function errorTitle(e: JoinErrorCode | 'CLOSED') {
  switch (e) {
    case 'ROOM_NOT_FOUND':
      return 'Room not found';
    case 'ROOM_FULL':
      return 'Room is full';
    case 'ROOM_LOCKED':
      return 'Room is locked';
    case 'GAME_STARTED':
      return 'Game in progress';
    case 'KICKED':
      return 'Removed from room';
    case 'CLOSED':
      return 'Room ended';
    default:
      return 'Something went wrong';
  }
}
