# SKYLANE — Meridian Run

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/riyanbaruna18/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/riyanbaruna18/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

A flight game for the [make.fun "Make the best flight game" bounty](https://make.fun/bounty/best-flight-game-20261126-0057).

Pilot a bush plane up the Meridian Valley: take off from the grass strip,
thread eight glowing rings, watch your fuel, mind the wind, and put the
plane down on the far runway. Three difficulties, a live compass tape,
airspeed and altitude, a fuel gauge, a valley minimap, and a best score
that survives in localStorage. Sound is synthesised with WebAudio — no
audio files.

## Controls

- `↑` / `↓` — pitch the nose up / down
- `←` / `→` (or `A` / `D`) — bank and turn
- `W` / `S` — throttle up / down
- `P` — pause, `R` — restart, `M` — mute
- `1` / `2` / `3` — difficulty on the title screen, `Enter` — fly

## Play it

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
node serve.ts   # http://localhost:8080
```

## Screenshots

The four screenshots in `screenshots/` are real renders of the game's own
code, produced by `tools/render-shots.mjs` (Node + pureimage, since no
headless browser runs on this machine). Re-render them with:

```sh
node tools/render-shots.mjs
```

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
