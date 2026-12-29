# Buttonlight Curling Club

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/junan-testing/buttonlight-curling-club/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/junan-testing/buttonlight-curling-club/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

A complete top-down curling game for the desktop browser. Four ends against
the Glacier skip, six stones a side, and the hammer — last stone — changes
hands with every score. Draw behind a guard, freeze on a counter, or throw
takeout weight and clear the house; then sweep your stone home.

Everything is original: the club, the teams (Ember vs Glacier), the art and
the synthesised sound. No libraries, no assets, no network requests — plain
static files and canvas.

## Play

Serve the `game/` folder with any static server and open it in Chrome:

```sh
node serve.ts          # then open http://localhost:8080
```

Opening `game/index.html` from a static host works the same way.

## How to play

- **Aim** with the mouse. The dotted line is the stone's predicted slide,
  curl included; the dashed ghost is where it would come to rest.
- **A / D** or the mouse wheel sets the curl (rotation). Arrow keys
  fine-tune the line; hold Shift for finer steps.
- **Hold the mouse (or Space)** to charge weight, **release** to throw.
  The weight bar tells you what you are throwing — guard, draw, heavy,
  takeout — and the Guard / Draw / Takeout buttons park a gold marker at
  that weight.
- While your stone slides, **hold the mouse and scrub** to sweep: the
  brooms polish the ice ahead of the stone, stretching the slide and
  straightening its curl. The polished brush trail stays on the sheet.
- **P** pauses, **M** mutes, and there are buttons for all of it.

## Rules as played

- The team without the hammer throws first in each end.
- Only the team with the stone closest to the button scores — one point
  per stone closer than the opponent's best.
- Scoring hands the hammer to the other team; a blank end keeps it.
- A stone that stops short of the hog line, crosses a side line, or
  slides fully past the back line is removed.
- Tied after four ends? An extra end decides the match.
- Two skips to face: **Club** (forgiving) and **Pro** (tight execution).

## The CPU skip

The Glacier skip reads the house like a curler — guard early, draw behind
cover, take out a counting stone, freeze when chasing — and proves every
candidate shot on a cloned sheet with the same physics the live game uses
before calling it. Difficulty is execution noise, not a different brain.

## Physics

One stepper (`game/src/physics.js`) drives the live game, the aim preview
and the AI's shot search, so what the preview promises is what the ice
delivers: ice friction, rotational curl that bites harder as the stone
slows, sweeping that cuts drag and curl, and equal-mass stone collisions
with a little spin handed over on glancing hits.

## Layout

- `game/index.html` — page, scoreboard and controls
- `game/src/config.js` — sheet geometry and tuning
- `game/src/physics.js` — friction, curl, sweeping, collisions, scoring
- `game/src/ai.js` — the CPU skip's shot search
- `game/src/render.js` — pebbled ice, house, granite stones, brush trails
- `game/src/audio.js` — WebAudio-synthesised rumble, clack and brooms
- `game/src/main.js` — match flow and input
- `main.ts` — hands the entry in (copies `game/` + `screenshots/`, writes
  the dossier); run locally with `MAKEFUN_OUTPUT_DIR=out node main.ts`
- `serve.ts` — tiny static server for local play
- `screenshots/` — real renders of the game (`?shot=aim|slide|house|score`
  stages the same scenes in the browser)

MIT licensed. Good curling.
