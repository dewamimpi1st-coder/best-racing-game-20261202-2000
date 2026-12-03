# best-racing-game-20261202-2000

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/dewamimpi1st-coder/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/dewamimpi1st-coder/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Duskline Drift** — three laps, four cars, drift the corners. A complete, original
top-down racing game that runs in a desktop browser from static files, with no
install and no network.

## The twist

Corners are where races are won: hold **Space** to drift, and the slide **charges
your boost meter** — spend it with **Shift** on the next straight. Drifting rotates
the car faster through hairpins but scrubs speed, so the fast line is brake early,
drift the apex, boost out. Off the road the car drags and throws dust; the
chequered line is the whole point, three laps of it.

## How to play

- **W / ↑**: accelerate · **S / ↓**: brake, then reverse · **A D / ← →**: steer
- **Space**: drift (charges boost) · **Shift**: boost · **P**: pause · **R**: restart
  · **M**: mute · **Enter / click**: start, race again
- **Click** a track card or a car card on the title screen (or ← → to change car).
- Three circuits, each with its own character: **Ember Ridge** (twisty mountain
  loop), **Harbour Loop** (fast harbour sweeps), **Canyon Cut** (long straights
  into hairpins). Four cars with different silhouettes and handling: **Comet**
  (balanced), **Mirage** (grips, lower top speed), **Vandal** (drift king, charges
  boost fastest), **Bulwark** (fastest flat out, slow to wake).
- Three AI rivals drive the same racing line with their own pace and drift habits;
  the field stays close for the whole race. Lap counter, position, race clock,
  last/best lap, speed in km/h, boost meter and a live minimap are always on
  screen. Wrong-way driving is flagged. Engine, drift, boost and lap sounds are
  synthesised in the browser — no audio files.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to the
output directory and writes `dossier.json` with the vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Files

- `game/index.html` — the page; `game/src/main.js` — boot and game loop.
- `game/src/config.js` — tuning, palette, the 3 tracks and 4 cars.
  `game/src/track.js` — the circuit spline, kerbs, lap progress.
  `game/src/physics.js` — arcade handling, drift slide, collisions.
  `game/src/ai.js` — the autopilot (rivals + screenshot scenes), racing line.
  `game/src/audio.js` — synthesised engine, drift, boost and fanfare.
  `game/src/game.js` — the race: countdown, laps, timing, positions.
  `game/src/input.js` — keyboard and pointer input.
  `game/src/render.js` — all drawing: circuit, cars, HUD, minimap, screens.
  `game/src/shots.js` — the screenshot scenes (real races played by an autopilot).
- `shots.json` — the four screenshots and their `?shot=` URLs.
- `verify.mjs` — headless-Chromium check: screenshots, keyboard play-test,
  pause/restart/mute/click test (Node standard library only, CDP over WebSocket).
- `check-tracks.mjs`, `sim-race.mjs` — headless geometry check and full-race
  simulation (Node, no DOM).
- `vendor/makefun-game.ts` — the make.fun dossier library, copied unchanged from the kit.

---

<sub>Entered on [make.fun](https://make.fun/?ref=a23jzwmt&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
