# Hot Streak Digital

A digital, family-game-night version of the Hot Streak racing game. One screen (TV or laptop) shows the race; everyone plays on their phone by scanning a QR code. No app, no accounts, virtual points only.

**What's in it:** QR lobby → selfie caricatures and team jerseys → 4 random animals race each game → 3 races, each with a scouting report where you slip in a secret card, a snake draft, Safe/Risky bets, an animated race with commentary and sound, live bets when the track folds, payouts, the "who put in what" reveal (with whose bets each card helped or hurt) → final results with fortunes → play again. Computer players fill in when you're short on people.

---

See [docs/design-system.md](docs/design-system.md) for colours, type, strokes, component rules and the chibi character system. Optional: `VITE_AVATAR_SERVICE_URL` connects an external selfie-to-character service (the default runs on the phone and uploads nothing).

## Play it at home (one laptop + everyone's phones)

**One-time setup on the laptop:**
1. Install [Node.js](https://nodejs.org) version 22 or newer (the "LTS" download).
2. Open Terminal (Mac) or PowerShell (Windows) and run:
   ```bash
   npm install -g pnpm
   git clone https://github.com/rahaji30/hot-streak.git
   cd hot-streak
   pnpm install
   pnpm build
   ```

**Each game night:**
```bash
cd hot-streak
pnpm start
```
1. Plug the laptop into the TV and open the address it prints, e.g. `http://192.168.1.20:3000/host`. Opening it at that network address (rather than `localhost`) makes sure the QR code points somewhere phones can reach.
2. Everyone scans the QR code with their phone camera. Phones and laptop must be on the **same Wi‑Fi** (not a guest network).
3. Too few people? Press **Add computer player**.
4. **Start game** → everyone makes their racer → **Start race 1**.

If phones can't load the page, the laptop's firewall is probably blocking port 3000: allow it when your computer asks, or in its firewall settings. You can also force the QR address: `PUBLIC_URL=http://192.168.1.20:3000 pnpm start`.

## Host it online

The game has two parts: the **website** (TV and phone screens) and the **game server** (keeps everyone connected live). The game server needs a host that keeps a process running with live connections, so it **can't run on Vercel** (Vercel only runs short-lived functions). Two ways to do it:

### Option A: everything on Render (simplest)
The repo includes `render.yaml` for [Render](https://render.com)'s free tier:
1. Sign in to Render with GitHub → **New → Blueprint** → pick `rahaji30/hot-streak` → **Apply**.
2. Open `https://<your-service>.onrender.com/host` on the TV. The QR code points phones at that address.

### Option B: website on Vercel, game server on Render
1. Do Option A first, and copy your Render address (e.g. `https://hot-streak.onrender.com`).
2. In Vercel: **Add New → Project** → import `rahaji30/hot-streak`. Leave **Root Directory** as the repo root (`apps/web` also works). The included `vercel.json` sets the build.
3. Under **Environment Variables** add `VITE_SERVER_URL` = your Render address (no trailing slash).
4. Deploy, then open `https://<your-vercel-site>/host` on the TV. The QR code points phones at the Vercel site, and everything talks to the Render game server.

Free Render tier: the server sleeps after ~15 minutes idle, so the first visit can take a minute to wake it. Games live in memory and reset when it restarts.

## Try it in Claude

`pnpm --filter @hs/web build:demo` makes `apps/web/dist-demo/demo.html`: the whole game (TV, server and simulated phones) in one file. The QR code can't work there, because the server runs inside the page. Use the "Add a phone" buttons instead.

---

## How a game goes

| Step | TV | Phones |
|---|---|---|
| Lobby | QR code, room code, who's in | Type a name |
| Make your racer | Everyone's caricature appears | Selfie (optional), then swipe through one feature at a time with your character always in view |
| Scouting report | This race's animals, face-up cards, win %, the 2 side bets, who's put a card in | Pick 1 of your 3 cards to slip into the deck (before any betting) |
| Draft | Ticket board, whose pick it is | Your pick (30 s; auto-picks if you're away); your card stays on screen |
| Safe or Risky? | Who's locked in | Safe/Risky per ticket, double one (race 3); your card stays on screen |
| Race | Animated track, card flips, commentary, race positions, and an "If it ended now" player leaderboard | Your tickets, your live bets, and where you'd finish if it ended now; your card lights up and buzzes when it's in play; emotes |
| Track folds | 3 live bet questions + countdown | Live bets (5 points each break for everyone, one bet per question); your placed bets are listed at the top |
| Payout | Results, side bets, everyone's winnings, replay | Your line-by-line payout |
| Who put in what | Everyone's secret card, the biggest swing, and whose bets each card helped or hurt | Your card, who it helped or cost, and whose card hit you hardest |
| Final | Champion, leaderboard, fortunes | Your rank and fortune |

**Timers:** every step that waits on players (picking your card, each draft pick, Safe or Risky, live bets, payouts, the reveal) gets **2 minutes**. A **Start now** button sits right next to the timer on the TV to skip the wait (in the draft it says "Pick for them now" and picks for whoever's up). Steps also move on by themselves as soon as everyone's done. Players who've dropped off get their draft pick made after a few seconds.

**Host controls (TV):** every timed step also has a button at the bottom to move on now (start the draft, pick for a slow player, start the race, close betting, next race). Race speed: Normal or Fast. Sound starts off (browsers require a click); turn it on from the top bar.

The **Host controls** button (top right, any time during a game) opens an admin panel:
- **Pause / Resume** the whole game (also in the top bar). Timers and the race stop, and phones show "Paused by the host". Resuming restarts the current step's timer.
- **Skip to next step**, **Restart game** (same players and avatars, points back to 0, race 1), **End game now** (straight to final results with current points), **Back to lobby**.
- **Players:** give or take points (−5, −1, +1, +5) and **Remove** anyone. A removed player leaves right away, can't rejoin that room, and the game carries on without them; if everyone else was waiting on them, it moves on.
- **Add computer player** while people are making avatars.

In the lobby: lock the room, remove a player (✕ on their tile), add computer players, start a new room.

**Refreshes are safe:** a phone or the TV can refresh, lock or drop Wi‑Fi mid-game and comes back to the same seat. A player who's away gets their draft pick and bets made for them, so the game never stalls.

---

## Changing rules and content (no code)

| File | What it controls |
|---|---|
| `packages/engine/config/track.json` | Track length, start space, stars, fold lines, final stretch |
| `packages/engine/config/mascots.json` | Lanes, swerve direction, colors |
| `packages/engine/config/animals.json` | The animals that can race (4 picked at random each game) |
| `packages/engine/config/deck.json` | Racing cards, starter cards, deck size, hand size, burn count |
| `packages/engine/config/tickets.json` | Every payout value, starting balance, side bets per race (2), number of races |
| `packages/engine/config/live.json` | Live-bet window, pricing, locks, stake cap, questions shown per fold (3) |
| `packages/engine/content/fortunes.json` | Final fortunes, one pool per exact amount |
| `packages/tokens/src/tokens.json` | Design tokens: colors, type, spacing, motion |

After changing rules, run `pnpm --filter @hs/engine sim`: it plays 10,000 races plus a full bot game and prints win rates, race length and side-bet odds. `pnpm --filter @hs/engine fortunes:check` lists amounts that need more fortunes.

### Placeholders (labeled in the config files)
- **All ticket payouts**, the side-bet payouts and the starting balance (0), until photos of the real tickets.
- **Track geometry** (18 spaces, start on 3, 3 stars on 6/11/16, folds at 3/6/9, final stretch from 14).
- **Starter cards** (all "Move 2").
- **Racers:** 4 random animals per game (internal lane ids are the original mascots; rules belong to the lane).
- **Fortunes:** 3 written per amount for $0–30, 2 for $31–60, 1 for $61–100, 4 for 100+. Missing amounts show a labeled `[PLACEHOLDER]`.

### Rule interpretations to check against the physical game
1. **Lanes:** Waffles/gobbler 1, Comet/hurley 2, Pickles/dangle 3, Duchess/mum 4, so each mascot's first swerve points toward the middle. This gives 23–28% win rates and ~32 flips per race, matching the Phase 0 baseline.
2. **"2+ at the finish line at once"** = two racing mascots waiting on the last space before the finish (green cards stop them there).
3. **Reshuffle** puts all 18 race cards back in, including burned ones.
4. **Fallen mascots** crawl 1 in the card's direction and can still swerve; a Star makes them crawl 1 toward the star.
5. **Swerving into an occupied space** knocks the mascot already there down (same as moving into it).
6. **Star while turned around** goes to the nearest star in the direction it's facing.
7. **Green cards** never cause collisions and stop mascots on the last space before the finish.
8. **Draft:** only the top ticket of each mascot's stack can be taken; you may take two tickets on the same mascot.
9. **Race 3 doubling** is required (defaults to your first ticket if you don't choose).
10. **Live bets:** only the 3 most suspenseful questions are shown (closest to 50/50, one of each kind first). "Anyone else gets disqualified" means any DQ after the bet. Everyone gets the same 5 points to bet each fold (`budgetPerFold` in `live.json`), whatever their balance, and can bet once per question. A winning live bet always pays at least 1 point.
11. **Side bets:** 2 fresh random questions each race. With 8 players there are only 14 tickets, so the last 2 picks of the draft are skipped.
12. **Secret card first:** you choose it during the scouting report, before the draft. Anyone who doesn't choose in time gets a random card from their hand.
13. **"Who affected whose bets":** each secret card's effect is measured by replaying the exact same race (same deck order and shuffle seeds) with that card doing nothing, then comparing everyone's ticket winnings (live bets not included). When a card changed no payouts, the reveal shows whose mascot bets it pushed forward or set back.
14. **Safety valve:** after 12 reshuffles, anyone still racing is ranked by distance (about 1 in 800 simulated races now that races run to the last mascot).
15. **Races run to the last mascot** (`runToLastMascot` in `track.json`): the race keeps going until every mascot has finished or been disqualified, so every side bet and live bet is settled on the track. This makes races longer (about 47 flips instead of 32). Set it to `false` for the board game's rule, where the 4th mascot takes the last place once 3 are done.
16. **Risky payouts** get steadily worse the further back your mascot finishes: top ticket +16 / +2 / −3 / −5, middle +12 / +1 / −3 / −5, bottom +10 / 0 / −2 / −4 (1st / 2nd / 3rd / 4th). Safe never goes below 0. Edit `tickets.json` to tune.
17. **"If it ended now"** ranks players as if the racing mascots finished in their current order (ties broken by lane), counting tickets and live bets placed so far.

---

## Development

```bash
pnpm dev                        # server :3000 + Vite :5173 with hot reload (QR points at :5173)
HS_TIMING=quick pnpm start      # every timer 4× faster (2 min → 30 s), for testing a whole game quickly
pnpm test                       # engine (36) + server (24) tests, incl. a full 3-race game over sockets
pnpm typecheck
```

```
packages/
  engine/    Rules, race simulation, side bets, odds, game flow, fortunes (pure TypeScript, tested)
  protocol/  Wire types shared by server, TV and phones; avatar params
  tokens/    Design tokens (DTCG) → CSS variables
  ui/        React components: atoms (Button, Avatar, Caricature…), RaceCard, TicketCard, RaceTrack, Leaderboard, EmoteBurst
apps/
  server/    Express + Socket.IO. rooms.ts (lobby), session.ts (timers, bots, views), handlers.ts (events)
  web/       Vite + React: /host (TV), /play/:code (phones), /gallery (components), demo/ (in-browser version)
```

**Hidden information:** phones only receive their own hand, tickets and bets; Safe/Risky choices stay private until the race starts. The TV never receives anyone's hand, and nobody receives the deck order. Every shuffle seed is logged in the race result so a race can be replayed exactly, and the post-fold seed is drawn only after live betting closes.

**Avatars:** the selfie is read on the phone (skin and hair colors) from a tiny canvas, then discarded. Only the cartoon's settings are sent. On home Wi‑Fi a web page can't open the camera directly (browsers require HTTPS for that), so the selfie goes through the phone's photo picker, which can open the camera.

**Design:** night race tote board. Deep navy, the room code as split-flap scoreboard tiles, 8 jersey colors for seats. Bricolage Grotesque (display) + Atkinson Hyperlegible (body, for readability). Fonts are bundled, so it works without internet.

**Not built yet / ideas:** face-shape matching from landmarks (MediaPipe) for closer caricatures, PixiJS race renderer, season stats across game nights, custom mascot art, Storybook (the `/gallery` page stands in), name filtering (the host can remove a player).
