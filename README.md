# Starlight Prospector — Space Exploration Game

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/l3300127770-creator/starlight-prospector/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/l3300127770-creator/starlight-prospector/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

An original 2D space exploration game for desktop browsers. Pilot a survey
ship through the Vela Reach system — 7 planets, 2 stations, 3 deep-space
anomalies and an asteroid belt — in an 8-minute mission. Thrust and drift with
real momentum, watch your fuel, scan strange worlds to discover what they
hide, land to harvest resources, and dock at stations to refuel and repair
before bringing the riches home. The farthest worlds pay the most, but every
second of thrust burns fuel and the clock never stops — not even while docked.
Solar flares threaten your hull in the open, so sometimes the bravest call is
to sit a storm out on a rock. Everything runs from plain static files — no
libraries, no network, just open the page and play.

## Run it

Serve the `game/` folder with any static file server and open
`game/index.html`.

## How to play

- **Fly** — Arrow keys or WASD thrust. Your ship drifts with momentum, so
  plan burns ahead and coast to save fuel.
- **Scan** — Space or E scans nearby bodies to discover them. Undiscovered
  worlds pay nothing until scanned.
- **Land / dock** — Slow below 46 m/s and touch a planet or station to land
  automatically. Landing harvests resources over time.
- **Refuel / repair** — While docked at a station, hold F to refuel and R to
  repair. Both cost credits, so spend wisely.
- **Undock** — X or Space pushes off and returns you to flight.
- **Map** — M toggles the system map. P pauses, Esc closes the map,
  Enter launches, R restarts after the mission ends.

Score by harvesting and discovering: scanned worlds, harvested resources and
distance from home all count. Finish with a rank from Space Cadet to
Legendary Prospector.

## Structure

- `game/src/main.js` — game loop, physics, scanning, docking, harvesting,
  flares, rendering and HUD
- `game/index.html` — page shell and canvas
- `main.ts` — make.fun entry point
- `vendor/makefun-game.ts` — make.fun game SDK (unmodified kit file)

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
