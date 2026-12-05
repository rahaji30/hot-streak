// HTTP + Socket.IO wiring. All lobby behavior lives in handlers.ts / rooms.ts.
import { createServer, type Server as HttpServer } from 'node:http';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@hs/protocol';
import { RoomManager, DEFAULT_CONFIG, type RoomConfig } from './rooms.js';
import { attachLobby, type LobbyIo } from './handlers.js';
import type { Timing } from './session.js';

export interface StartOptions {
  port: number;
  /** Base URL phones should open, e.g. http://192.168.1.20:3000 */
  joinBase: string;
  /** Built web app to serve (production). Omit in dev — Vite serves it. */
  staticDir?: string;
  config?: Partial<RoomConfig>;
  sweepIntervalMs?: number;
  timing?: Timing;
  oddsSims?: number;
}

export interface RunningServer {
  http: HttpServer;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  rooms: RoomManager;
  url: string;
  close: () => Promise<void>;
}

export async function startServer(opts: StartOptions): Promise<RunningServer> {
  const rooms = new RoomManager({ ...DEFAULT_CONFIG, ...opts.config });
  const app = express();
  // The website may be hosted on another domain (e.g. Vercel) and call this API.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    next();
  });
  app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: rooms.size }));
  app.get('/api/room/:code', (req, res) => {
    const room = rooms.get(req.params.code);
    if (!room) return res.status(404).json({ ok: false });
    res.json({ ok: true, phase: room.phase, locked: room.locked, players: room.players.length });
  });

  if (opts.staticDir && existsSync(opts.staticDir)) {
    app.use(express.static(opts.staticDir, { index: false, maxAge: '1h' }));
    app.get(/^\/(host|play|gallery)?(\/.*)?$/, (_req, res) => res.sendFile(join(opts.staticDir!, 'index.html')));
  }

  const http = createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(http, {
    cors: { origin: true },
    // Phones on flaky Wi-Fi: detect drops in ~10 s rather than the default ~45 s.
    pingInterval: 5_000,
    pingTimeout: 5_000,
  });

  const lobby = attachLobby(io as unknown as LobbyIo, rooms, opts.joinBase, { timing: opts.timing, oddsSims: opts.oddsSims });
  const sweep = setInterval(lobby.sweep, opts.sweepIntervalMs ?? 15_000);
  sweep.unref();

  await new Promise<void>((resolve) => http.listen(opts.port, '0.0.0.0', resolve));
  const address = http.address();
  const port = typeof address === 'object' && address ? address.port : opts.port;

  return {
    http,
    io,
    rooms,
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(sweep);
        for (const code of [...(rooms as unknown as { rooms: Map<string, unknown> }).rooms.keys()]) rooms.close(code);
        io.close(() => resolve());
      }),
  };
}
