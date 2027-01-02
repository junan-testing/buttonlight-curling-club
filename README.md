# Buttonlight Curling Club

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/junan-testing/buttonlight-curling-club/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/junan-testing/buttonlight-curling-club/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

A complete top-down curling match for the browser, mouse or touch —
not a one-shot demo. Ember vs Glacier over **four ends** (or a quick two, or
two players hot-seat on the same screen), six stones a side, with the
full end-to-end structure of the real game:

- **Real match rules** — the hammer (last stone) changes hands with
  every score, a blank end keeps it, tied matches go to an extra end,
  and the **five-stone rule** protects early guards: knock one out of
  the free guard zone and every stone is restored, yours removed.
- **A CPU skip that proves its shots** — the Glacier skip simulates
  candidate draws, guards, freezes and takeouts on a cloned sheet with
  the *same physics* the live game uses, then calls the best one.
  Three difficulties (**Rookie / Club / Pro**) differ in execution
  noise and search breadth: 16 / 26 / 44 candidate shots proven.
- **Aim help that layers by difficulty** — full predicted slide with
  curl and a rest-position ghost while you charge; against Pro the
  line fades at 60% of the slide, no ghost, no called-weight marker,
  so reading weight stays a skill.
- **Sweeping with consequences** — hold and scrub to stretch the slide
  and straighten the curl, brush trail polished into the ice; sweep a
  stone that already has the weight and the hint warns it will run long.
- **Guided first throw** — your first stone of the match starts with
  the Draw gold marker already on the weight bar and a hint that walks
  the delivery: aim, charge to the marker, release, sweep. (Against
  Pro there is no marker, guided or otherwise.)
- **Modes and memory** — 4-end match, quick 2-end match, 2-player
  hot-seat, and a local win/loss record against the CPU.

Draw behind a guard, freeze on a counter, or throw takeout weight and
clear the house; then sweep your stone home. Everything is original:
the club, the teams, the art and the synthesised sound. No libraries,
no assets, no network requests — plain static files and canvas.

## Play

Serve the `game/` folder with any static server and open it in Chrome:

```sh
node serve.ts          # then open http://localhost:8080
```

Opening `game/index.html` from a static host works the same way.

## How to play

- **Aim** with the mouse. On a touch screen, press and drag: the hold
  charges weight while your finger sets the line, and releasing throws
  (drag low on the sheet so your finger stays off the line). The dotted
  line is the stone's predicted slide,
  curl included; the dashed ghost is where it would come to rest, and it
  tracks the weight in your hand while you charge. Against the Pro skip
  the line fades out at 60% of the slide distance with no ghost, the
  weight bar names only the weight family, and there is no called-weight
  marker — reading the rest is on you.
- **A / D** or the mouse wheel sets the curl (rotation). Arrow keys
  fine-tune the line; hold Shift for finer steps.
- **Hold the mouse (or Space)** to charge weight, **release** to throw.
  **Esc** or a right-click cancels a charge; only the left button throws.
  The weight bar tells you what you are throwing — guard, draw, heavy,
  takeout — and the Guard / Draw / Takeout buttons park a gold marker at
  that weight (the marker is unavailable against the Pro skip; in
  hot-seat both sides keep full aim help).
- While your stone slides, **hold and scrub** (mouse or touch) to sweep: the
  brooms polish the ice ahead of the stone, stretching the slide and
  straightening its curl. Holding still is light work — scrubbing is
  what carries a short stone home, and sweeping a stone that already
  has the weight will run it long (the hint line warns you). The
  polished brush trail stays on the sheet.
- **P** pauses, **M** mutes, and there are buttons for all of it.

## Rules as played

- The team without the hammer throws first in each end.
- Only the team with the stone closest to the button scores — one point
  per stone closer than the opponent's best.
- Scoring hands the hammer to the other team; a blank end keeps it.
- A stone that stops short of the hog line is removed. A stone whose
  edge touches a side line, or that slides fully past the back line, is
  out of play at once and removed.
- The five-stone rule holds: for the first five stones of an end, an
  opposing guard in front of the house cannot be knocked out of the free
  guard zone — try it and every stone is restored to where it sat before
  the delivery, and your stone is removed.
- Sweeping only works on the stone you delivered; a stone you knock
  moving slides on honest ice.
- You start end 1 with the hammer (in hot-seat, Ember / P1 does). Tied
  after the last end? An extra end decides the match.
- Three skips to face: **Rookie**, **Club** and **Pro** (tight execution,
  less aim help). Quick matches run two ends, and two players can share
  the screen. Your win/loss record against the CPU is kept locally.

## The CPU skip

The Glacier skip reads the house like a curler — guard early, draw behind
cover, take out a counting stone, freeze when chasing — and proves every
candidate shot on a cloned sheet with the same physics the live game uses
before calling it. Difficulty is execution noise and search breadth —
how many candidate shots it proves (Rookie 16, Club 26, Pro 44) —
not a different brain.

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
