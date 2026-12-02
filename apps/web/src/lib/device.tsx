// Everything a screen needs from "the device it runs on": its connection, its
// storage and its address bar. Real devices use the defaults; the in-browser
// demo gives each simulated TV/phone its own.
import { createContext, useContext, type ReactNode } from 'react';
import { createSocket, SERVER_URL, store as realStore, type HsSocket } from './socket';
import { navigate as realNavigate } from './router';

export interface DeviceStore {
  get<T>(key: string): T | null;
  set(key: string, value: unknown): void;
  remove(key: string): void;
}

export interface Device {
  createSocket(): HsSocket;
  store: DeviceStore;
  navigate(to: string): void;
  /** Does a room with this code exist? */
  checkRoom(code: string): Promise<boolean>;
  /** The address the TV's QR code should open for this room. */
  joinUrl(room: { code: string; joinUrl: string }): string;
  /** Shown over the QR code when scanning it can't work (the in-browser demo). */
  qrNote?: string;
}

/** If the TV page was opened on a real address (LAN IP or a hosted URL), phones can
 *  reach that same address. Only on localhost do we need the server's detected LAN IP. */
export function joinUrlFromLocation(room: { code: string; joinUrl: string }): string {
  const { hostname, origin } = window.location;
  const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  return local ? room.joinUrl : `${origin}/play/${room.code}`;
}

export const realDevice: Device = {
  createSocket,
  store: realStore,
  navigate: (to) => realNavigate(to),
  checkRoom: async (code) => {
    const res = await fetch(`${SERVER_URL}/api/room/${code}`).catch(() => null);
    return !!res && res.ok;
  },
  joinUrl: joinUrlFromLocation,
};

const DeviceContext = createContext<Device>(realDevice);
export const useDevice = () => useContext(DeviceContext);
export function DeviceProvider({ device, children }: { device: Device; children: ReactNode }) {
  return <DeviceContext.Provider value={device}>{children}</DeviceContext.Provider>;
}
