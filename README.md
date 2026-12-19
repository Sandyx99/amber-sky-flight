# Amber Sky — Golden-Hour Flight

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Sandyx99/amber-sky-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Sandyx99/amber-sky-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A cinematic pseudo-3D flight game that runs entirely in the browser with no
network requests and no external libraries: a hand-written Canvas 2D renderer
draws a heightfield world of mountains, a winding river, patchwork fields, a
lit city, a canyon gorge and a full runway, all under a living sky that moves
from dawn through golden hour to a starlit night.

## What is in the game

- **8 missions** — first flight and takeoff, ring slalom, canyon run,
  precision landing, cargo drop, night approach, storm crossing and a
  mountain rescue — plus an open free-flight mode.
- **4 aircraft** to choose from: a forgiving trainer, an agile sport prop, a
  heavy cargo twin and a thirsty jet, each with its own speed, stall,
  turning, fuel and durability character.
- **Real flight discipline** — throttle, bank-to-turn, stall, gear, brakes,
  fuel burn, airframe damage, wind, gusts and turbulence.
- **Weather and time** — golden hour, midday, dusk, night and a rain storm
  with lightning; every mission is lit for its own hour.
- **Lit instruments** — attitude indicator, airspeed and altimeter dials,
  heading gyro, vertical-speed needle, heading tape, glass speed/altitude
  tapes, fuel and damage gauges, and a live terrain minimap.
- **Two cameras** — chase view with the aircraft in frame, and a cockpit
  view over a glowing panel. Toggle with `C`.
- **Procedural sound** — engine, wind, rain, thunder, warning horns and UI
  chimes are all synthesised with WebAudio; there are no audio files.
- **Progress that sticks** — mission unlocks, stars and best scores are kept
  in `localStorage`.

## Controls

| Input | Action |
| --- | --- |
| `W` / `↑` | Pitch up |
| `S` / `↓` | Pitch down |
| `A` `D` / `←` `→` | Bank and turn (steer on the ground) |
| `Shift` / `Ctrl`, `R` / `F` | Throttle up / down |
| Mouse drag | Steer pitch and bank |
| `Space` | Mission action (drop cargo) |
| `G` | Landing gear |
| `B` | Wheel brakes |
| `C` | Chase / cockpit camera |
| `P` or `Esc` | Pause |
| `M` | Mute |
| `H` | Help overlay |

## Running it

Serve the `game/` folder with any static file server and open `index.html`
in desktop Chrome — or run `node serve.ts` in this repository and open
<http://localhost:8080>. The game makes no network requests: every script is
a file under `game/`.

## Screenshots

The four gallery images in `screenshots/` are unedited renders of the game
itself, captured from its deterministic screenshot scenes (`?shot=1` to
`?shot=4`): a golden-hour canyon run, a dusk cockpit approach, night over
the city, and a midday ring slalom.

## How it is built

Plain ES modules under `game/src/`, one job per file — `terrain.js` (the
heightfield valley), `render.js` (the pseudo-3D pipeline), `flight.js`
(flight model and mission referee), `missions.js`, `aircraft.js`,
`hud.js` (instruments and minimap), `ui.js` (menus, briefing, debrief),
`weather.js` (time-of-day light rig), `audio.js` (procedural WebAudio),
`input.js`, `shots.js` and `main.js` (screens, cameras, save file).
`main.ts` at the repository root hands the game in: it copies `game/` and
`screenshots/` to the output directory and writes `dossier.json`.

Built for the make.fun bounty
[best-flight-game-20261219-1200](https://make.fun/bounty/best-flight-game-20261219-1200).
