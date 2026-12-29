// The CPU skip. It reads the house the way a curler does — guard early,
// draw behind cover, take out a counting stone, freeze when chasing —
// then proves each idea on a cloned sheet with the real physics before
// committing. Difficulty is execution noise, not a different brain.

import { SHEET, PHYSICS } from './config.js';
import { simulateShot, scoreEnd, distToButton, inHouse, clamp } from './physics.js';

function angleTo(x, y) { return Math.atan2(y - 0, x - SHEET.hackX); }

/** Release speed whose unswept slide stops near x (friction does the maths). */
function speedToReach(x) {
  const d = Math.max(1, x - SHEET.hackX);
  return Math.sqrt(2 * PHYSICS.friction * d);
}

/** How good is this resting sheet for `team`? Higher is better. */
export function evaluateSheet(stones, team, stonesLeft, hammerTeam) {
  const foe = team === 'ember' ? 'glacier' : 'ember';
  const { team: scorer, points } = scoreEnd(stones.map((s) => ({ ...s })));
  let value = 0;
  if (scorer === team) value += points * 3.2;
  if (scorer === foe) value -= points * 3.2;

  // Shot stone and cover matter even before the end is decided.
  const live = stones.filter((s) => !s.removed);
  const mine = live.filter((s) => s.team === team && inHouse(s));
  const theirs = live.filter((s) => s.team === foe && inHouse(s));
  if (mine.length) value += Math.max(0, 1.6 - Math.min(...mine.map(distToButton))) * 0.9;
  if (theirs.length) value -= Math.max(0, 1.6 - Math.min(...theirs.map(distToButton))) * 0.9;

  // Guards in front of the house protect a lead; late in the end they are clutter.
  for (const s of live) {
    const guardZone = s.x > SHEET.hogX && s.x < SHEET.teeX - SHEET.houseR && Math.abs(s.y) < 1.5;
    if (!guardZone) continue;
    const worth = stonesLeft > 2 ? 0.55 : 0.12;
    value += s.team === team ? worth : -worth;
  }
  // With hammer, a blank end is fine; without it, forcing one is a win.
  if (scorer === null && hammerTeam === team) value += 0.4;
  return value;
}

function candidateShots(stones, team, stonesLeft) {
  const foe = team === 'ember' ? 'glacier' : 'ember';
  const shots = [];
  const push = (kind, angle, speed, spin) => shots.push({ kind, angle, speed, spin });

  // Draws: to the button, to either side of it, and a touch heavy (through).
  for (const dy of [0, -0.85, 0.85, -1.5, 1.5]) {
    for (const spin of [-0.65, 0.65]) {
      // Aim off-line by the curl the stone will pick up on the way.
      const curlDrift = spin * 0.95;
      push('draw', angleTo(SHEET.teeX, dy - curlDrift), speedToReach(SHEET.teeX + 0.15), spin);
    }
  }
  // Guards: centre and corner, stopping in front of the house.
  for (const dy of [0, -1.1, 1.1]) {
    for (const spin of [-0.4, 0.4]) {
      push('guard', angleTo(SHEET.teeX - SHEET.houseR - 1.1, dy - spin * 0.6),
        speedToReach(SHEET.teeX - SHEET.houseR - 1.1), spin);
    }
  }
  // Takeouts and freezes on every opposing stone that matters.
  const targets = stones
    .filter((s) => !s.removed && s.team === foe && (inHouse(s) || s.x > SHEET.hogX))
    .sort((a, b) => distToButton(a) - distToButton(b))
    .slice(0, 4);
  for (const t of targets) {
    for (const spin of [-0.25, 0.25]) {
      const drift = spin * 0.45;
      push('takeout', angleTo(t.x, t.y - drift), speedToReach(t.x) * 1.34, spin);
      push('freeze', angleTo(t.x - SHEET.stoneR * 2, t.y - spin * 0.8),
        speedToReach(t.x - SHEET.stoneR * 2 + 0.1), spin);
    }
  }
  // A heavy clearing shot when the house is crowded against us.
  if (stonesLeft <= 2) {
    push('clear', angleTo(SHEET.teeX, 0), PHYSICS.maxPowerSpeed * 0.92, 0.15);
  }
  return shots;
}

/**
 * Pick a shot: simulate every candidate (with small execution wobbles),
 * keep the best expected sheet, then apply this difficulty's real noise.
 */
export function chooseShot(stones, team, stonesLeft, hammerTeam, difficulty, rng = Math.random) {
  const base = evaluateSheet(stones, team, stonesLeft, hammerTeam);
  let best = null;
  for (const shot of candidateShots(stones, team, stonesLeft)) {
    let total = 0;
    const trials = 3;
    for (let i = 0; i < trials; i++) {
      const wobbleA = (rng() - 0.5) * 2 * difficulty.aimNoise * 2.2;
      const wobbleS = 1 + (rng() - 0.5) * 2 * difficulty.weightNoise * 2.2;
      const sim = simulateShot(stones, team, shot.angle + wobbleA, shot.speed * wobbleS, shot.spin, 0.25);
      total += evaluateSheet(sim.stones, team, stonesLeft - 1, hammerTeam);
    }
    const value = total / trials;
    if (!best || value > best.value) best = { ...shot, value };
  }
  // The skip calls the shot it actually picked, for the on-screen banner.
  const call = {
    draw: 'Draw to the button', guard: 'Guard out front',
    takeout: 'Takeout!', freeze: 'Freeze on it', clear: 'Clearing house',
  }[best.kind] ?? 'Draw';
  return {
    kind: best.kind,
    call,
    angle: best.angle + (rng() - 0.5) * 2 * difficulty.aimNoise,
    speed: clamp(best.speed * (1 + (rng() - 0.5) * 2 * difficulty.weightNoise),
      PHYSICS.minPowerSpeed, PHYSICS.maxPowerSpeed),
    spin: best.spin,
    expectedGain: best.value - base,
  };
}
