// TV / laptop screen. Owns the room; survives a refresh by resuming with the saved host token.
import { useEffect, useRef, useState } from 'react';
import type { Ack, EmoteMessage, HostCreateResult, PublicGame, PublicPlayer, RoomSnapshot } from '@hs/protocol';
import { HostGame } from './HostGame';
import { Badge, Button, Heading, JoinPanel, LobbyGrid, Text } from '@hs/ui';
import { HOST_KEY, type HsSocket } from '../lib/socket';
import { useDevice } from '../lib/device';
import { useConfirm } from '../lib/confirm';

interface SavedHost { code: string; hostToken: string }

export function HostScreen() {
  const { createSocket, store, joinUrl, qrNote } = useDevice();
  const { confirm, dialog } = useConfirm('tv');
  const socketRef = useRef<HsSocket | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [online, setOnline] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [game, setGame] = useState<PublicGame | null>(null);
  const [emotes, setEmotes] = useState<EmoteMessage[]>([]);

  useEffect(() => {
    const socket = createSocket();
    socketRef.current = socket;

    const adopt = (res: Ack<HostCreateResult>) => {
      if (!res.ok) return false;
      store.set(HOST_KEY, { code: res.code, hostToken: res.hostToken } satisfies SavedHost);
      setRoom(res.room);
      return true;
    };
    const create = () => socket.emit('host:create', (res) => adopt(res));

    socket.on('connect', () => {
      setOnline(true);
      const saved = store.get<SavedHost>(HOST_KEY);
      if (saved) socket.emit('host:resume', saved, (res) => adopt(res) || create());
      else create();
    });
    socket.on('disconnect', () => setOnline(false));
    socket.on('room:state', setRoom);
    socket.on('room:closed', () => setRoom(null));
    socket.on('game:state', (s) => setGame(s.game));
    socket.on('emote', (e) => setEmotes((l) => [...l.slice(-30), e]));
    return () => {
      socket.disconnect();
    };
  }, []);

  const emitAck = (fn: (s: HsSocket, done: (r: Ack<{}>) => void) => void) =>
    new Promise<Ack<{}>>((resolve) => socketRef.current && fn(socketRef.current, resolve)).then((r) => {
      if (!r.ok) setNotice(r.message);
      return r;
    });

  const kick = async (p: PublicPlayer) => {
    const ok = await confirm({ title: `Remove ${p.name}?`, body: "They'll be taken out of this room and can't rejoin it.", confirmLabel: 'Remove player', danger: true });
    if (ok) emitAck((s, d) => s.emit('host:kick', p.id, d));
  };
  const newRoom = async () => {
    if (room && room.players.length) {
      const ok = await confirm({ title: 'Start a new room?', body: 'This room closes and everyone will need to scan the new code.', confirmLabel: 'Start new room' });
      if (!ok) return;
    }
    const s = socketRef.current!;
    s.emit('host:close', () => {
      store.remove(HOST_KEY);
      s.emit('host:create', (res) => {
        if (res.ok) {
          store.set(HOST_KEY, { code: res.code, hostToken: res.hostToken });
          setRoom(res.room);
        }
      });
    });
  };

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  if (!room) {
    return (
      <main className="tv tv--center">
        <Heading level={1} scale="tv" size="title">
          {online ? 'Opening a room…' : 'Connecting to the game server…'}
        </Heading>
      </main>
    );
  }

  const count = room.players.length;
  const canStart = count >= room.minPlayers;

  if (room.phase !== 'LOBBY') {
    return (
      <>
        <HostGame room={room} game={game} socket={socketRef.current!} emotes={emotes} />
        {notice && <div className="toast" role="status">{notice}</div>}
        {dialog}
      </>
    );
  }

  return (
    <main className="tv">
      <header className="tv__bar">
        <Wordmark />
        <div className="tv__status">
          {!online && <Badge tone="away">Reconnecting to server</Badge>}
          {room.locked ? <Badge tone="locked">Room locked</Badge> : <Badge tone="online">Room open</Badge>}
          <Text as="span" scale="tv" size="label" tone="secondary">
            {count} of {room.maxPlayers} players
          </Text>
        </div>
      </header>

      <section className="tv__lobby">
        <JoinPanel code={room.code} joinUrl={joinUrl(room)} locked={room.locked} qrNote={qrNote} />
        <div className="tv__seats">
          <Heading level={2} scale="tv" size="title" className="tv__seats-title">
            {count === 0 ? 'Waiting for players' : count === 1 ? 'One in. Who else?' : `${count} players in`}
          </Heading>
          <LobbyGrid players={room.players} maxPlayers={room.maxPlayers} onKick={kick} />
        </div>
      </section>

      <footer className="tv__controls">
          <>
            <Button variant="secondary" size="tv" onClick={() => emitAck((s, d) => s.emit('host:lock', !room.locked, d))}>
              {room.locked ? 'Unlock room' : 'Lock room'}
            </Button>
            <Button variant="ghost" size="tv" onClick={newRoom}>
              New room
            </Button>
            <Button variant="ghost" size="tv" disabled={count >= room.maxPlayers} onClick={() => emitAck((s, d) => s.emit('host:addBot', d))}>
              Add computer player
            </Button>
            <span className="tv__spacer" />
            {!canStart && (
              <Text as="span" scale="tv" size="label" tone="muted">
                Need at least {room.minPlayers} players
              </Text>
            )}
            <Button size="tv" disabled={!canStart} onClick={() => emitAck((s, d) => s.emit('host:start', d))}>
              Start game
            </Button>
          </>
              </footer>

      {dialog}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </main>
  );
}

export function Wordmark({ small }: { small?: boolean }) {
  return (
    <span className={small ? 'wordmark wordmark--small' : 'wordmark'} aria-label="Hot Streak">
      <svg className="wordmark__flame" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M13.4 1.8c.4 2.7-.8 4.5-2.3 6.1-1.6 1.8-3.3 3.6-3.3 6.5 0 3.3 2.4 5.8 5.4 5.8s5.3-2.5 5.3-5.6c0-2.3-1.1-4-2.2-5.3.1 1.7-.6 2.9-1.8 3.4.8-4.4-.4-8.5-1.1-10.9z" /><path d="M8.3 7.6C6.2 9.3 4.6 11.6 4.6 14.4c0 1.9.8 3.6 2.1 4.7-1.7-3.7-.1-7.6 1.6-11.5z" opacity=".55" />
      </svg>
      Hot Streak
    </span>
  );
}
