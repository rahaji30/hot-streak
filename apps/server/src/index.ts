import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.js';
import { DEFAULT_TIMING, type Timing } from './session.js';

/** First private IPv4 on the machine, so phones on the same Wi-Fi can reach it. */
export function lanAddress(): string {
  const candidates: string[] = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      // Skip common virtual adapters (Docker, VPNs, VMs).
      if (/^(docker|br-|veth|vbox|vmnet|utun|tun|tap|zt)/i.test(name)) continue;
      candidates.push(a.address);
    }
  }
  const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return candidates.find(isPrivate) ?? candidates[0] ?? 'localhost';
}

const port = Number(process.env.PORT ?? 3000);
// In dev the phone page is served by Vite (5173); in production the server serves it.
const joinPort = Number(process.env.JOIN_PORT ?? port);
const joinBase = process.env.PUBLIC_URL ?? `http://${lanAddress()}:${joinPort}`;
const here = dirname(fileURLToPath(import.meta.url));
const staticDir = resolve(here, '../../web/dist');

// HS_TIMING=quick shortens every timer 4× (handy for testing a whole game fast).
const timing: Timing = process.env.HS_TIMING === 'quick'
  ? (Object.fromEntries(Object.entries(DEFAULT_TIMING).map(([k, v]) => [k, Math.round(v / 4)])) as unknown as Timing)
  : DEFAULT_TIMING;
const server = await startServer({ port, joinBase, staticDir, timing });
console.log(`\n  🔥 Hot Streak server on port ${port}`);
console.log(`  TV:     http://localhost:${joinPort}/host`);
console.log(`  Phones: ${joinBase}/play  (the QR code on the TV points here)\n`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => server.close().then(() => process.exit(0)));
