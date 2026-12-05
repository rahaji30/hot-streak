// Lobby event handlers, transport-agnostic. The real server passes a Socket.IO
// server; the in-browser demo passes an in-memory stand-in with the same shape.
import { cleanAvatar, EMOTES, randomAvatar, type Ack, type GameStateMessage } from '@hs/protocol';
import type { Room, RoomManager } from './rooms.js';
import { DEFAULT_TIMING, GameSession, type Timing } from './session.js';

export interface SocketData {
  role?: 'host' | 'player';
  code?: string;
  playerId?: string;
  joinAttempts?: number[];
  lastEmote?: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface LobbySocket {
  id: string;
  data: SocketData;
  on(event: string, handler: (...args: any[]) => void): unknown;
  emit(event: string, ...args: any[]): unknown;
  join(room: string): unknown;
  leave(room: string): unknown;
  disconnect(close?: boolean): unknown;
}
export interface LobbyIo {
  on(event: 'connection', handler: (socket: LobbySocket) => void): unknown;
  to(room: string): { emit(event: string, ...args: any[]): unknown };
  in(room: string): { socketsLeave(room: string): unknown };
  sockets: { sockets: { get(id: string): LobbySocket | undefined } };
}

const bad = (message: string, error: 'BAD_REQUEST' | 'NOT_HOST' | 'NOT_ENOUGH_PLAYERS' = 'BAD_REQUEST') =>
  ({ ok: false, error, message }) as const;

export interface LobbyOptions {
  now?: () => number;
  timing?: Timing;
  oddsSims?: number;
}

export function attachLobby(io: LobbyIo, rooms: RoomManager, joinBase: string, opts: LobbyOptions = {}) {
  const now = opts.now ?? Date.now;
  const timing = opts.timing ?? DEFAULT_TIMING;
  /** playerId → current socket id, so a second tab / old socket is retired. */
  const playerSockets = new Map<string, string>();
  const hostSockets = new Map<string, string>();

  const session = (room: Room) => room.game as GameSession | null;

  const gameStateFor = (room: Room, playerId?: string): GameStateMessage => {
    const s = session(room);
    return { game: s?.publicView() ?? null, me: s && playerId ? s.privateView(playerId) : null };
  };

  /** Personalized game state: the TV gets the public view, each phone also gets its own hand and tickets. */
  const broadcastGame = (room: Room) => {
    const hostId = hostSockets.get(room.code);
    if (hostId) io.sockets.sockets.get(hostId)?.emit('game:state', gameStateFor(room));
    for (const p of room.players) {
      const sid = playerSockets.get(p.id);
      if (sid) io.sockets.sockets.get(sid)?.emit('game:state', gameStateFor(room, p.id));
    }
  };

  const broadcast = (room: Room) => {
    io.to(room.code).emit('room:state', rooms.snapshot(room, joinBase));
  };

  const startGame = (room: Room) => {
    room.game?.dispose();
    for (const p of room.players) if (!p.avatar) p.avatar = randomAvatar(Math.random, p.name);
    room.locked = true;
    const s = new GameSession(room, () => (broadcast(room), broadcastGame(room)), timing, now, opts.oddsSims);
    room.game = s;
    return s.start();
  };

  const hostRoom = (socket: LobbySocket): Room | null => {
    if (socket.data.role !== 'host' || !socket.data.code) return null;
    const room = rooms.get(socket.data.code);
    return room && hostSockets.get(room.code) === socket.id ? room : null;
  };

  const attachHost = (socket: LobbySocket, room: Room) => {
    const prev = hostSockets.get(room.code);
    if (prev && prev !== socket.id) io.sockets.sockets.get(prev)?.disconnect(true);
    hostSockets.set(room.code, socket.id);
    socket.data.role = 'host';
    socket.data.code = room.code;
    socket.join(room.code);
  };

  io.on('connection', (socket) => {
    // ---------- Host (TV / laptop) ----------
    socket.on('host:create', (ack) => {
      if (typeof ack !== 'function') return;
      const room = rooms.createRoom();
      attachHost(socket, room);
      ack({ ok: true, code: room.code, hostToken: room.hostToken, room: rooms.snapshot(room, joinBase) });
    });

    socket.on('host:resume', (req, ack) => {
      if (typeof ack !== 'function') return;
      const room = rooms.resumeHost(String(req?.code ?? ''), String(req?.hostToken ?? ''));
      if (!room) return ack({ ok: false, error: 'ROOM_NOT_FOUND', message: 'That room has ended.' });
      attachHost(socket, room);
      ack({ ok: true, code: room.code, hostToken: room.hostToken, room: rooms.snapshot(room, joinBase) });
      broadcast(room);
      socket.emit('game:state', gameStateFor(room));
    });

    const hostAction = (fn: (room: Room) => Ack<{}> | void, ack?: (r: Ack<{}>) => void) => {
      const room = hostRoom(socket);
      if (!room) return ack?.(bad('Only the host can do that.', 'NOT_HOST'));
      const result = fn(room) ?? { ok: true as const };
      rooms.touch(room);
      broadcast(room);
      ack?.(result);
    };

    socket.on('host:lock', (locked, ack) => hostAction((room) => rooms.setLocked(room, Boolean(locked)), ack));
    socket.on('host:kick', (playerId, ack) =>
      hostAction((room) => {
        const kicked = rooms.kick(room, String(playerId));
        if (!kicked) return bad('Player not found.');
        const sid = playerSockets.get(kicked.id);
        const s = sid ? io.sockets.sockets.get(sid) : undefined;
        if (s) {
          s.emit('player:kicked');
          s.leave(room.code);
          s.data.code = undefined;
          s.data.playerId = undefined;
        }
        playerSockets.delete(kicked.id);
      }, ack),
    );
    socket.on('host:start', (ack) =>
      hostAction((room) => {
        const r = rooms.start(room);
        return r.ok ? { ok: true } : bad(r.message, 'NOT_ENOUGH_PLAYERS');
      }, ack),
    );
    socket.on('host:backToLobby', (ack) =>
      hostAction((room) => {
        rooms.backToLobby(room);
        broadcastGame(room);
      }, ack),
    );
    socket.on('host:continue', (ack) =>
      hostAction((room) => {
        if (room.phase === 'AVATARS') {
          const r = startGame(room);
          return r.ok ? { ok: true } : bad(r.message);
        }
        const s = session(room);
        if (!s) return bad('No game running.');
        const r = s.hostContinue();
        return r.ok ? { ok: true } : bad(r.message);
      }, ack),
    );
    socket.on('host:playAgain', (ack) =>
      hostAction((room) => {
        const r = startGame(room);
        return r.ok ? { ok: true } : bad(r.message);
      }, ack),
    );
    socket.on('host:addBot', (ack) =>
      hostAction((room) => {
        const r = rooms.addBot(room);
        return r.ok ? { ok: true } : bad(r.message);
      }, ack),
    );
    const withSession = (fn: (s: GameSession) => { ok: true } | { ok: false; message: string }) => (room: Room) => {
      const s = session(room);
      if (!s) return bad('No game running.');
      const r = fn(s);
      return r.ok ? { ok: true as const } : bad(r.message);
    };
    socket.on('host:pause', (paused, ack) => hostAction(withSession((s) => s.setPaused(Boolean(paused))), ack));
    socket.on('host:endGame', (ack) => hostAction(withSession((s) => s.endNow()), ack));
    socket.on('host:adjust', (req, ack) => hostAction(withSession((s) => s.adjust(String(req?.playerId ?? ''), Number(req?.delta))), ack));
    socket.on('host:restart', (ack) =>
      hostAction((room) => {
        if (!room.players.length) return bad('Nobody is in the room.');
        const r = startGame(room);
        return r.ok ? { ok: true } : bad(r.message);
      }, ack),
    );
    socket.on('host:speed', (speed, ack) =>
      hostAction((room) => {
        session(room)?.setSpeed(speed === 'fast' ? 'fast' : 'normal');
      }, ack),
    );
    socket.on('host:close', (ack) => {
      const room = hostRoom(socket);
      if (!room) return ack?.(bad('Only the host can do that.', 'NOT_HOST'));
      io.to(room.code).emit('room:closed', 'The host ended this room.');
      io.in(room.code).socketsLeave(room.code);
      rooms.close(room.code);
      hostSockets.delete(room.code);
      ack?.({ ok: true });
    });

    // ---------- Players (phones) ----------
    socket.on('player:join', (req, ack) => {
      if (typeof ack !== 'function') return;
      // Light rate limit: 10 join attempts per 10 s per socket.
      const t = now();
      socket.data.joinAttempts = (socket.data.joinAttempts ?? []).filter((x) => t - x < 10_000);
      if (socket.data.joinAttempts.length >= 10)
        return ack({ ok: false, error: 'RATE_LIMITED', message: 'Slow down a sec and try again.' });
      socket.data.joinAttempts.push(t);

      const result = rooms.join(String(req?.code ?? ''), String(req?.name ?? ''), req?.token ? String(req.token) : undefined);
      if (!result.ok) return ack(result);
      const room = rooms.get(String(req.code))!;
      const { player, rejoined } = result;

      // Retire any older socket for this seat (second tab, stale connection).
      const prev = playerSockets.get(player.id);
      if (prev && prev !== socket.id) {
        const old = io.sockets.sockets.get(prev);
        if (old) {
          old.data.playerId = undefined;
          old.disconnect(true);
        }
      }
      playerSockets.set(player.id, socket.id);
      socket.data.role = 'player';
      socket.data.code = room.code;
      socket.data.playerId = player.id;
      socket.join(room.code);

      ack({ ok: true, playerId: player.id, token: player.token, rejoined, room: rooms.snapshot(room, joinBase) });
      broadcast(room);
      socket.emit('game:state', gameStateFor(room, player.id));
      session(room)?.presenceChanged();
    });

    // ---------------- in-game actions ----------------
    const playerAction = (fn: (room: Room, playerId: string) => { ok: true } | { ok: false; message: string } | void, ack?: (r: Ack<{}>) => void) => {
      const room = socket.data.code ? rooms.get(socket.data.code) : undefined;
      const pid = socket.data.playerId;
      if (!room || !pid || socket.data.role !== 'player') return ack?.(bad('Join a room first.'));
      const r = fn(room, pid) ?? { ok: true as const };
      rooms.touch(room);
      ack?.(r.ok ? { ok: true } : bad(r.message));
    };

    socket.on('avatar:set', (avatar, ack) =>
      playerAction((room, pid) => {
        const clean = cleanAvatar(avatar);
        if (!clean) return { ok: false, message: 'That avatar did not come through. Try again.' };
        rooms.setAvatar(room, pid, clean);
        broadcast(room);
      }, ack),
    );

    socket.on('emote', (kind) =>
      playerAction((room, pid) => {
        if (!EMOTES.includes(kind)) return;
        const t = now();
        if (t - (socket.data.lastEmote ?? 0) < 2000) return; // 1 per 2 s
        socket.data.lastEmote = t;
        io.to(room.code).emit('emote', { playerId: pid, kind, id: t });
      }),
    );

    socket.on('game:pick', (ticketId, ack) => playerAction((room, pid) => session(room)?.pick(pid, String(ticketId)) ?? { ok: false, message: 'No game running.' }, ack));
    socket.on('game:card', (cardId, ack) => playerAction((room, pid) => session(room)?.card(pid, String(cardId ?? '')) ?? { ok: false, message: 'No game running.' }, ack));
    socket.on('game:bets', (bets, ack) =>
      playerAction((room, pid) => {
        if (!bets || typeof bets !== 'object') return { ok: false, message: 'Bad request.' };
        const risks = Object.fromEntries(Object.entries(bets.risks ?? {}).map(([k, v]) => [String(k), v === 'risky' ? ('risky' as const) : ('safe' as const)]));
        return session(room)?.bets(pid, { risks, doubleTicketId: bets.doubleTicketId ? String(bets.doubleTicketId) : undefined }) ?? { ok: false, message: 'No game running.' };
      }, ack),
    );
    socket.on('game:live', (bet, ack) =>
      playerAction((room, pid) =>
        session(room)?.live(pid, String(bet?.marketId ?? ''), bet?.side === 'no' ? 'no' : 'yes', Number(bet?.stake)) ?? { ok: false, message: 'No game running.' },
      ack),
    );
    socket.on('game:liveDone', (ack) => playerAction((room, pid) => session(room)?.markLiveDone(pid) ?? { ok: false, message: 'No game running.' }, ack));

    socket.on('player:rename', (name, ack) => {
      const room = socket.data.code ? rooms.get(socket.data.code) : undefined;
      if (!room || !socket.data.playerId) return ack?.(bad('Join a room first.'));
      const r = rooms.rename(room, socket.data.playerId, String(name ?? ''));
      if (!r.ok) return ack?.(r);
      broadcast(room);
      ack?.({ ok: true });
    });

    socket.on('player:leave', (ack) => {
      const room = socket.data.code ? rooms.get(socket.data.code) : undefined;
      if (room && socket.data.playerId) {
        rooms.leave(room, socket.data.playerId);
        playerSockets.delete(socket.data.playerId);
        socket.leave(room.code);
        broadcast(room);
      }
      socket.data.code = undefined;
      socket.data.playerId = undefined;
      ack?.({ ok: true });
    });

    socket.on('disconnect', () => {
      const room = socket.data.code ? rooms.get(socket.data.code) : undefined;
      if (!room) return;
      if (socket.data.role === 'host' && hostSockets.get(room.code) === socket.id) {
        hostSockets.delete(room.code);
        room.hostConnected = false;
        broadcast(room);
      } else if (socket.data.role === 'player' && socket.data.playerId) {
        if (playerSockets.get(socket.data.playerId) !== socket.id) return; // already replaced
        playerSockets.delete(socket.data.playerId);
        rooms.disconnect(room, socket.data.playerId);
        broadcast(room);
        session(room)?.presenceChanged();
      }
    });
  });

  /** Release stale lobby seats, drop abandoned rooms, and update TVs. Call on an interval. */
  const sweep = () => {
    for (const code of rooms.sweep()) hostSockets.delete(code);
    for (const code of hostSockets.keys()) {
      const room = rooms.get(code);
      if (room) broadcast(room);
    }
  };

  return { sweep };
}
