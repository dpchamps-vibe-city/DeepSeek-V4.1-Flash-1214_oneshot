# Cloudberry Climb

**A cozy little sky-climb — six floating regions, one continuous ascent, and a summit that asks for your very best.**

Cloudberry Climb is a browser platformer built with Three.js and the [Kenney Platformer Kit](https://kenney.nl/assets/platformer-kit). Every climb is procedurally generated from a shareable trail code, stitched into one unbroken vertical world: start in a sunny meadow, drift through golden hour, tuck into snowy alpenglow and finish beneath aurora ribbons at the Starlit Summit.

![Cloudberry Climb title screen](docs/screenshot-menu.jpg)

![Gameplay in Golden Grove](docs/screenshot-gameplay.jpg)

## Play

The game is deployed with GitHub Pages:

**https://dpchamps-vibe-city.github.io/DeepSeek-V4.1-Flash-1214_oneshot/**

It runs entirely in the browser (desktop, phone and tablet) with no accounts, ads or network requests after loading. Progress saves to `localStorage`.

## What's in a climb?

- **One continuous ascent.** Six regions — Dewdrop Meadow, Breezy Bluffs, Golden Grove, Frostfern Ridge, Aurora Arches and Starlit Summit — flow into each other without loading screens. The camera only ever climbs higher, and the sky, music key and hazards evolve with altitude.
- **A primary goal and three secondary goals per level.** Reach the glowing summit beacon to clear the level. Then chase the stars:
  - **Sun Motes** — gather all 3 golden coins (one floats over the trail, one over a gap, one on a side-isle).
  - **Moonpetal** — find the hidden jewel on a riskier side-isle.
  - **Flawless ascent** — reach the beacon without falling off the trail or touching a hazard.
- **Points, stars and 100%.** Each level is worth up to **270 points** and **3 stars** (18 stars / 1,620 points in total). Your best score and goal set are saved per region.
- **Waystones (checkpoints).** Every region has two mid-level waystones plus its trailhead. Landing on a waystone's isle lights it, saves your run and becomes your respawn point. Your character, collected pickups, points, timer and flawless status are restored when you press **Continue Climb**.
- **Obstacles that make you fall vs. obstacles that hurt.**
  - *Fall hazards:* gaps between isles, blue crates that drift away, and wooden planks that tremble and drop a beat after you land. Falling off the trail sends you back to the last waystone and breaks Flawless.
  - *Hurt hazards:* thorny spike beds, telegraphed pop-up spikes and swinging saws. Touching one poofs you back to the waystone (with a screen flash and shake) and breaks Flawless.
- **Difficulty that ramps up.** Dewdrop Meadow has no hazards at all — only friendly, wide isles. Breezy Bluffs introduces moving crates and the first hazards, Golden Grove adds crumbling planks and pop-spikes, and the snow regions combine narrower footholds, vertical movers, patrolling saws, denser hazards and longer gaps. Every generated jump is checked against the real jump physics in the generator and by a verification script.
- **Low barrier, skill ceiling.** Coyote time, jump buffering, variable jump height and forgiving hazard hitboxes make the basics feel good. Chasing all 18 stars (especially Flawless runs on the upper regions) is the real challenge.
- **Five climbers to pick from** — Oopi, Oobi, Oodi, Ooli and Oozi — each with a full set of Kenney animations (idle, walk, jump, fall, a dramatic poof and a little summit celebration).
- **Procedural by design.** Every new climb picks a fresh 6-character trail code (for example `K7M2QX`). Each region's isles, moving platforms, crumbling planks, hazards, side branches, collectible placements and dressing are generated deterministically from that code. The code is shown on the level card, pause screen and title/map chips, so a trail can be replayed or shared.
- **Desktop, mobile and gamepad.**
  - Keyboard: **A / D** or **← / →** move, **Space / W / ↑ / Z** jump (hold for a higher hop), **Esc / P** pause.
  - Touch: large multi-touch arrows and jump button with safe-area padding, responsive portrait and landscape layouts.
  - Gamepad: left stick / d-pad, **A** jump, **Start** pause.
- **Cozy presentation.** A live 3D title diorama, six fully styled sky themes (gradient, sun/moon, stars, aurora ribbons and drifting clouds), in-world particles by biome, squash-and-stretch character motion, soft shadows, confetti and a bespoke procedural Web Audio soundtrack (music-box plucks, warm pads and a different key per region) plus synthesised sound effects. Sound can be toggled with the top-right speaker button.

![Mobile gameplay](docs/screenshot-mobile.jpg)

## Scoring

| Goal | Points | Star |
| --- | ---: | :---: |
| Reach the summit beacon | 100 | — (primary goal) |
| Sun Mote (×3) | 15 each (45 total) | ★ for all three |
| Hidden Moonpetal | 50 | ★ |
| Flawless ascent | 75 | ★ |
| **Maximum per level** | **270** | **3** |
| **Maximum across six regions** | **1,620** | **18** |

Sun Mote and Moonpetal points are added as you collect them; the beacon and Flawless bonuses are added when the region is cleared. If you replay a region, the game keeps your best score and the union of goals you have achieved there.

## How the procedural trail works

The generator lives in [`app/src/game/levels.ts`](app/src/game/levels.ts), with shared physics constants in [`app/src/game/physics.ts`](app/src/game/physics.ts).

1. A trail code seeds six independent region generators. Each region has its own hand-tuned difficulty envelope (island width, gap range, rise range, chance of moving/crumbling footholds, hazard density and hazard mix).
2. Starting from the previous region's summit (or the trailhead for the first region), the generator builds an ascending zig-zag path. Every candidate step is tested with `canMakeJump(rise, gap)` before it is accepted, using the same jump velocity, gravities and run speed as the live player physics with a safety margin. Horizontal bounds are shared with the narrowest phone aspect ratio, so every trail is playable on a 390 px-wide screen.
3. Checkpoint steps are chosen by height progress (about 33% and 65%), forced to be wide, safe, static isles. The summit is always a broad, centred isle with the beacon.
4. Two optional side-isles are attached for the third Sun Mote and the Moonpetal. These are dead-end hops that require a slightly braver jump and are never needed for the primary goal.
5. Remaining solid islands near the trail's height band are decorated with three collectibles and, depending on the region, spike beds, pop-spikes, horizontal or vertical saw sweeps. Hazard placement respects safe landing zones, checkpoints, side-isle hosts, collectible platforms and the summit approach.
6. Visuals are built lazily per region from the Kenney GLB kit: floating grass or snow islands, clay and boulder undersides, trees, flowers, mushrooms, rocks, barrels, crates, hazard props, checkpoint waystones and the glowing summit arch.

Run the generator verification across hundreds of random seeds with:

```bash
cd app
npm run verify:levels
# or a larger sample:
npx tsx scripts/verify-levels.ts 500
```

It checks reachability (including the worst-case positions of moving platforms), bounds, checkpoint spacing, branch reachability, collectible placement, hazard legality and margin, and prints per-region averages.

## Tech stack

- [Three.js](https://threejs.org/) (WebGL, `GLTFLoader`, `SkeletonUtils`, `AnimationMixer`)
- [Vite](https://vite.dev/) + TypeScript
- Procedural Web Audio synthesis (no audio files)
- `localStorage` save data (versioned key `cloudberry-climb.save.v1`)
- Self-hosted fonts via `@fontsource`: **Fredoka** and **Nunito** (SIL Open Font License)
- Art: **Kenney Platformer Kit** (CC0) — see [`assets/License.txt`](assets/License.txt)

## Run locally

Requires Node.js 20+. The Vite project lives in [`app/`](app); the repository root holds the synced production build that GitHub Pages serves.

```bash
cd app
npm install
npm run dev          # http://localhost:5173
npm run build        # type-check and build to app/dist/
npm run preview      # serve app/dist/
npm run build:pages  # build, then sync index.html + bundle/ + models/ + ui/ to the repo root
npm run verify:levels
```

A few optional URL helpers are handy for testing and sharing:

| Query | Effect |
| --- | --- |
| `?seed=CLOUDY` | Pre-fills the trail code used by the Level Map / a fresh Start (from the menu) |
| `?fresh=1` | Clears the saved run but keeps meta progress (combine with `seed`) |
| `?unlockall=1` | Unlocks every region in the Level Map (testing / screenshots) |
| `?autostart=1&level=3&begin=1` | Jumps straight into a region (testing / screenshots) |
| `?mute=1` | Starts muted |

## Project layout

```
index.html                  Generated production HTML (synced from app/dist)
bundle/                     Generated JS, CSS, fonts and cloud SVGs (synced)
models/                     Generated copy of the Kenney GLB kit used by the game
ui/                         Generated copy of character art, thumbnails, OG image
.nojekyll                   Tells GitHub Pages to serve the files as-is
app/                        Vite + TypeScript project
  index.html                Dev HTML shell, HUD, cards and sky layers
  src/main.ts               UI flows, menus, cards, HUD, input wiring, loop
  src/style.css             Responsive UI, sky themes, HUD, cards
  src/game/
    assets.ts               GLB manifest, loader, character list
    audio.ts                Web Audio music sequencer and SFX
    game.ts                 Player physics, hazards, checkpoints, scoring, saves
    input.ts                Keyboard, touch buttons, gamepad
    levels.ts               Level configs, seeded generator, pose functions
    physics.ts              Shared movement tuning and jump mathematics
    rng.ts                  Seed hashing, PRNG, trail codes
    stage.ts                Renderer, orthographic diorama camera, lights, fog
    storage.ts              Versioned localStorage schema and scoring helpers
    themes.ts               Sky/lighting/particle/audio-key theme specs
    visuals.ts              Glow/blob textures, ambient particle field
    world.ts                Asset-based platform/character/diorama builders
  public/                   Source copies of the models and UI assets
  scripts/verify-levels.ts  Generator reachability and distribution checks
  scripts/sync-root.mjs     Copies the production build to the repo root
assets/                     Original Kenney Platformer Kit files supplied with the task
docs/                       README screenshots
.github/workflows/ci.yml    Type-check, build and generator verification
```

## GitHub Pages

The repository is configured to publish with GitHub Pages using **Deploy from a branch → `main` / (root)**. The root-level `index.html`, `bundle/`, `models/` and `ui/` are the production build; `.nojekyll` makes Pages serve them directly. Because Vite is built with `base: './'`, the same files work locally, at a user-site root, or under the `/DeepSeek-V4.1-Flash-1214_oneshot/` project path.

Whenever you change the game source in `app/`, regenerate the published files and commit them:

```bash
cd app
npm run build:pages
```

The live site is:

**https://dpchamps-vibe-city.github.io/DeepSeek-V4.1-Flash-1214_oneshot/**

A separate CI workflow ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the type-check, production build and generator verification on every push and pull request.

## Credits & licences

- **Level art:** [Kenney](https://kenney.nl) — *Platformer Kit* (CC0 1.0). Models, texture and previews are included under `assets/` and `public/models/`; the CC0 licence text is in `assets/License.txt`.
- **Fonts:** Fredoka and Nunito via Fontsource (SIL Open Font License 1.1).
- **Engine, code, music and sound:** written for this project with Three.js, TypeScript and the Web Audio API.

If you enjoy the game, the best way to say thanks to Kenney is to [support the asset pack](https://kenney.nl/assets/platformer-kit).
