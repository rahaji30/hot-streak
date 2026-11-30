# Hot Streak Digital — Phase 1: lobby & joining

The TV/laptop hosts a room; up to 8 phones join by scanning a QR code (or typing a 4-letter code). Nobody installs anything or makes an account.

## Run it at a family event

Everything runs on one laptop on the home Wi-Fi.

```bash
pnpm install
pnpm build     # builds tokens + web app
pnpm start     # serves everything on port 3000
```

1. On the laptop (plug it into the TV), open `http://localhost:3000/host`.
2. Phones scan the QR code. It points at the laptop's Wi-Fi address, e.g. `http://192.168.1.20:3000/play/BXTR`.
3. When everyone's in, press **Start game**.

**If phones can't connect:** the laptop and phones must be on the same Wi-Fi (not a guest network), and the laptop's firewall must allow port 3000. Easiest fix for a wrong QR address: open the TV page at the laptop's network address (e.g. `http://192.168.1.20:3000/host`) instead of `localhost`. The QR code always points at whatever address the TV page is open on, and only falls back to the detected Wi-Fi address on `localhost`. You can also force it: `PUBLIC_URL=http://192.168.1.20:3000 pnpm start`.

## Host it online (QR works from any phone, no laptop setup)

The repo includes `render.yaml` for [Render](https://render.com)'s free tier:

1. Sign in to Render with GitHub → **New → Blueprint** → choose `rahaji30/hot-streak` → **Apply**.
2. When it's live, open `https://<your-service>.onrender.com/host` on the TV. The QR code points phones at that same address.

Free-tier notes: the service sleeps after about 15 minutes idle, so the first visit takes up to a minute to wake it. Rooms live in memory and reset when it restarts.

The in-chat demo (below) can't do real QR joins: its server runs inside the page, so a phone has nothing to connect to.

## Develop

```bash
pnpm dev       # server on :3000 + Vite on :5173 (QR points at :5173)
pnpm test      # 22 server tests incl. the Phase 1 done-when checks
pnpm typecheck
```

Open `/gallery` for every Phase 1 component in its states.

### Live demo (no server needed)

```bash
pnpm --filter @hs/web build:demo   # → apps/web/dist-demo/demo.html, one self-contained file
```

The demo runs the real lobby server code (`apps/server/src/handlers.ts` + `rooms.ts`) inside the page over a simulated network (`apps/web/src/demo/fakeNet.ts`), with the real TV screen and as many phones as you want. Each phone has Refresh, Wi‑Fi off/on and Close tab controls. Screens get their connection, storage and navigation from `lib/device.tsx`, so the same components run against real Socket.IO or the simulation.

## What Phase 1 does

| Feature | Behavior |
|---|---|
| Room codes | 4 consonants (never spells a word, no L/1 confusion). Typing is case-insensitive. |
| Join | Name only, max 14 characters, emoji allowed, unique per room (case-insensitive). Seats fill lowest-first. Max 8. |
| Refresh keeps the seat | Each phone stores a guest token per room in `localStorage`. A refresh, a locked phone or a Wi-Fi blip rejoins the same seat, name and color. A second tab takes over the seat and retires the old tab. |
| Seat hold | In the lobby, a disconnected player's seat is held for **3 minutes**, then released. Once the game starts, seats are held for the whole game. |
| TV refresh | The host token lives in the TV browser's `localStorage`; a refresh resumes the same room. Phones show "The TV lost connection. Hang tight." meanwhile. |
| Host controls | Lock/unlock room (returning players can still get back in), remove a player (they can't rejoin that room), new room, start game (needs 2+). |
| Start | Moves the room to `AVATARS` and locks it. That screen is Phase 2, so the TV shows a hand-off screen with **Back to lobby**. |
| Cleanup | Rooms with nobody connected for 45 minutes are deleted. |

Disconnects are detected in about 10 seconds (Socket.IO ping 5 s + timeout 5 s).

## Phase 1 done-when, verified

- **8 phones join in under 30 s.** Socket test: 8 simultaneous joins in about 20 ms. Real-browser test (8 phone-sized Chrome pages loading the page, typing a name and tapping Join): about 1.6 s. Real people typing names is the slow part.
- **A refresh keeps the seat.** Covered by socket tests and a real-browser reload; seat number, name and color are unchanged and the TV never drops the tile.

## Layout

```
packages/
  protocol/  Wire types + shared helpers (phases, events, name/code cleaning)
  tokens/    DTCG tokens → CSS variables (primitive --hs-p-*, semantic --hs-*)
  ui/        React atoms → molecules → organisms; styles use semantic tokens only
apps/
  server/    Express + Socket.IO; RoomManager is pure and unit-tested
  web/       Vite + React: /host (TV), /play and /play/:code (phones), /gallery
```

### Phase 0 code (engine) is not in this repo yet

Phase 1 was built without the Phase 0 code. If you still have it, add it here:
- Put the engine in `packages/engine`.
- **Tokens:** keep your Phase 0 `packages/tokens` and add the semantic groups Phase 1 uses that may be missing: `player.seat-1…8`, `scoreboard.tile / tile-edge / digit`, `brand.mark`, `control.height-phone / height-sm`, `action.primary-text / disabled / disabled-text`, `status.online / away / warning`. Point `type.family-body` at Atkinson Hyperlegible and `type.family-display` at Bricolage Grotesque Variable (or keep yours). The UI breaks only where a referenced `--hs-*` variable is missing.
- `apps/server` will wrap `@hs/engine`'s `Game` class from Phase 3 on; nothing in Phase 1 depends on it.

## Design notes

- **Direction:** night race tote board. Deep navy surfaces, the room code as split-flap scoreboard tiles (the one signature element), and eight jersey colors for seats rather than one accent.
- **Type:** Bricolage Grotesque (condensed, display) + Atkinson Hyperlegible (body, chosen for readability on phones by older and less tech-savvy players). Both are bundled, so the game works without internet.
- **Motion:** only the code flip and a new player's tile arriving. `prefers-reduced-motion` is respected.
- **Avatars** are initials on a seat-colored disc until Phase 2's caricatures plug into `<Avatar src>`.

## Not done yet / next

- Phase 2: selfie → caricature, jersey interests, emotes.
- Storybook: `/gallery` stands in for now.
- Names aren't content-filtered; the host can remove a player.
