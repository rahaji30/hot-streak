import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@hs/protocol';

export type HsSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** One socket per page. Socket.IO reconnects on its own; screens re-identify on every 'connect'. */
export function createSocket(): HsSocket {
  return io({
    transports: ['websocket', 'polling'],
    reconnectionDelay: 500,
    reconnectionDelayMax: 3000,
  });
}

// localStorage helpers — wrapped because private-mode Safari can throw.
export const store = {
  get<T>(key: string): T | null {
    try {
      const v = localStorage.getItem(key);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* seat survives only this tab */
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export interface SavedSeat { token: string; playerId: string; name: string }
export const seatKey = (code: string) => `hs.seat.${code}`;
export const HOST_KEY = 'hs.host';
export const LAST_NAME_KEY = 'hs.lastName';
