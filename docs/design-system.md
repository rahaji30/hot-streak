# Hot Streak design system

Everything visual comes from `packages/tokens/src/tokens.json`, which builds to CSS variables (`pnpm --filter @hs/tokens build`). Components use **semantic** tokens (`--hs-*`) only; nothing in the app sets a raw hex colour except avatar art (skin, hair, team colours).

## Colour

Every family is a 50–950 scale generated in OKLCH from its 500 value (`packages/tokens/scales.py`).

| Family | 500 | Used for |
|---|---|---|
| Neutral | `#5E5E5E` (950 `#070707`) | Background (950, fading to brand-950 purple), cards and panels (950 black with a soft 700 outline), overlays (700), strokes (700/600), text (50 primary, 300 secondary, 400 muted) |
| Brand purple | `#C183EB` | Primary buttons, selection rings, focus, timers, brand mark. Used sparingly. |
| Mascot 1, blue | `#367BE2` | Lane 1 racer |
| Mascot 2, green | `#36E27E` | Lane 2 racer |
| Mascot 3, pink | `#E23686` | Lane 3 racer |
| Mascot 4, yellow | `#E2D636` | Lane 4 racer |
| Success (teal) | `#2DD4BF` | Points won, locked in, online |
| Danger (coral) | `#F25560` | Points lost, DQ, live betting |
| Warning (amber) | `#F5A524` | Risky bets, coins, 1st place, away, paused |

Status colours are deliberately different hues from the mascot colours, so "green" never has two meanings.

**Mascot colour roles** (set on a component with `laneVars()` / `mascotVars()` from `@hs/ui`):

| Variable | Step | Use |
|---|---|---|
| `--mascot` | 500 | Racer body, disc rings |
| `--mascot-text` | 300 | Mascot names and labels on dark |
| `--mascot-line` | 400 | Strokes (mixed down to ~50%) |
| `--mascot-tint` | 900 | Card and icon backgrounds |
| `--mascot-deep` | 950 | Deepest fills |

On a black background the scale roles invert from the light-theme convention: text sits at 50–300, and neutral strokes at 700–600. Coloured strokes use the 400 step mixed toward transparent, so they stay subtle.

**Contrast (on the 900 background):** neutral-50 15.7:1, neutral-300 7.6:1, neutral-400 4.8:1. Mascot text tones (300) are all ≥ 9:1. Dark text (neutral-950) on any 500 fill is ≥ 4.8:1, so filled mascot and brand surfaces always use dark text.

**Never colour alone:** each mascot always shows its animal emoji and name. Gains and losses always carry `+`/`−`. Safe and Risky are labelled.

## Backdrop

The page background is one gradient: neutral-950 black for the top-left ~40%, fading into brand-950 (deep purple) at the bottom-right (`--hs-surface-backdrop-start` → `--hs-surface-backdrop-end`). Panels sit on top in neutral-800.

## 4pt grid

Every spacing value is a multiple of 4 (corner radii are their own scale, below). The space scale is 4, 8, 12, 16, 24, 32, 48, 64. One-off paddings in the stylesheets were snapped to the nearest step.

## Strokes, radius, elevation

- One stroke width: `--hs-border-width` (1px). Selection and focus use a 2px brand ring (`--hs-border-selected`, `--hs-border-focus`).
- No one-sided colour stripes. Separate things with surface contrast and spacing first, then strokes.
- Radius: `control`/`option` 14px (buttons, rows, option tiles), `card`/`ticket` 20px, `inner` 10px (segments inside a control), `tag` 6px, `chip` pill.
- Elevation: `sm` (buttons, small cards), `md` (racers, big card), `lg` (dialogs, overlays, emote bar).

## Type

- **Display:** Bricolage Grotesque (condensed, heavy). Headings and the numbers that matter: points, payouts, odds, ranks. It has an open zero and tabular figures.
- **Body:** Atkinson Hyperlegible, chosen for older and less tech-savvy players.
- Phone scale: hero 40, title 28, heading 20, body 17, label 14, caption 12. TV scale: the same roles, sized in container units so they read from the couch.
- Weights: 400, 700, 800 only.

## Components

- **Buttons:** primary is brand-filled with dark text; secondary is neutral-700 with a 1px stroke; ghost is text only. Every button has hover, active, focus and disabled states. Phone height 56px, small 40px, TV 64px.
- **Race card:** a gradient from its mascot colour (900) into near-black (neutral-950), with the animal emoji and name in `--mascot-text` and the action in large type.
- **Bet ticket:** neutral surface; the animal sits in a tinted tile; one 1st–4th header row; signed numbers in success/danger; your Safe/Risky choice highlighted with a ✓, the other row dimmed.
- **Track:** neutral asphalt, so the four racers own the colour on screen. White stars, a faint brand tint on the final stretch, a checkered finish.
- **Leaderboards:** the rank column, avatar, name and points. 1st place is amber, "you" gets the brand ring.

## Characters

Players are **real 3D** chibi characters, built procedurally with three.js from structured data (`AvatarParams` in `@hs/protocol`): `packages/ui/src/three/model.ts`. Every part is lit geometry (a big rounded head, a lathe-turned jersey torso, capsule limbs, glossy eyes, sculpted hair) with clearcoat "vinyl toy" materials, studio lighting (warm key, purple rim, environment reflections) and a soft contact shadow. No images are stored.

- **Rendering** (`three/stage.ts`): one shared WebGL renderer draws everything. Live, animated characters (builder preview, TV lineup, champion) are drawn at ~30 fps and can be dragged to spin around. Small heads (leaderboards, avatar discs) are rendered once and cached as images, so a TV full of players stays fast and never hits the browser's WebGL limit.
- **Fallback:** devices without WebGL get the flat SVG chibi (`atoms/ChibiFlat.tsx`), so nobody is locked out.
- **Dev check:** run `pnpm --filter @hs/web dev` and open `/chibi-lab.html` to see a lineup, avatar discs and every reaction face.

- **Choices (the original set):** skin, hair colour, 8 hairstyles, 4 face shapes, 4 eyes, 3 brows, 4 noses, 4 mouths, glasses, facial hair, one extra (cap, headband, crown), head size, and the team jersey with number as the last step. There is no outfit choice: everyone wears their jersey. These are `CLASSIC` in the protocol.
- The data model can hold more (outfits, hats, extras, personality). Those values still validate so older saved characters load, but `toClassic()` folds them back onto the original set.
- **Jersey:** same leagues, teams, "No team" and numbers 0–99, drawn as a fitted mini uniform for each league (NBA tank, NFL shoulder pads, MLS collar) with trim, stitching, the team wordmark and a big outlined number.
- **Reactions:** the game sets reaction faces (excited, shocked, angry, panicked, crying…) during races and results. Players don't pick these.
- **Racers:** the four animals have a running style per lane and react to race events.
- **Selfie:** on-phone colour, hair and facial-hair sampling; the photo is deleted. `VITE_AVATAR_SERVICE_URL` can plug in an external service later.
