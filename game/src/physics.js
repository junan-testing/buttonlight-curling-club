// Stone physics: ice friction, rotational curl, sweeping and collisions.
// The same stepper drives the live game, the aim preview and the AI's
// shot search, so what the preview promises is what the ice delivers.

import { SHEET, PHYSICS } from './config.js';

let nextId = 1;

export function makeStone(team, x, y) {
  return {
    id: nextId++, team, x, y, vx: 0, vy: 0,
    spin: 0,            // -1 (curls up-screen) .. +1 (curls down-screen)
    angle: Math.random() * Math.PI * 2, // handle orientation, for rendering
    moving: false, delivered: false, removed: false, scored: false,
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

export function speedOf(s) { return Math.hypot(s.vx, s.vy); }

export function anyMoving(stones) {
  return stones.some((s) => !s.removed && speedOf(s) > PHYSICS.stopSpeed);
}

/**
 * Advance every stone by dt seconds.
 * opts.sweeping: 0..1 broom effort on the delivered stone (less drag, less curl).
 * opts.onCollide(a, b, impact): called for stone-on-stone hits.
 * Returns true while anything is still sliding.
 */
export function stepPhysics(stones, dt, opts = {}) {
  const sweeping = opts.sweeping ?? 0;
  const live = stones.filter((s) => !s.removed);

  for (const s of live) {
    const speed = speedOf(s);
    if (speed <= 0) continue;
    const ux = s.vx / speed, uy = s.vy / speed;

    // Curl: a rotating stone bites sideways, harder as it slows down.
    // Sweeping straightens the line as well as stretching the slide.
    const bite = Math.max(0, 1.15 - speed / PHYSICS.maxPowerSpeed);
    const curlA = s.spin * PHYSICS.curlAccel * bite * (1 - 0.55 * sweeping);
    s.vx += -uy * curlA * dt;
    s.vy += ux * curlA * dt;

    // Friction opposes travel; brooms polish the pebble ahead of the stone.
    const drag = PHYSICS.friction - (PHYSICS.friction - PHYSICS.sweepFriction) * sweeping;
    const newSpeed = Math.max(0, speedOf(s) - drag * dt);
    if (newSpeed <= PHYSICS.stopSpeed && speed <= PHYSICS.stopSpeed * 2.2) {
      s.vx = 0; s.vy = 0;
    } else {
      const k = newSpeed / speedOf(s);
      s.vx *= k; s.vy *= k;
    }

    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.spin * dt * 1.6;
    s.moving = speedOf(s) > PHYSICS.stopSpeed;
  }

  // Collisions: equal-mass discs, impulse along the line of centres.
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = SHEET.stoneR * 2;
      if (dist === 0 || dist >= min) continue;
      const nx = dx / dist, ny = dy / dist;
      const overlap = (min - dist) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -(1 + PHYSICS.restitution) * rel / 2;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        // A glancing hit hands over a little rotation.
        const tangent = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx;
        a.spin = clamp(a.spin + tangent * 0.04, -1, 1);
        b.spin = clamp(b.spin - tangent * 0.04, -1, 1);
        if (opts.onCollide) opts.onCollide(a, b, Math.abs(rel));
      }
    }
  }

  return anyMoving(stones);
}

/** Remove stones that left the sheet or never reached the hog line. */
export function sweepDeadStones(stones, deliveredStone) {
  const removed = [];
  for (const s of stones) {
    if (s.removed || speedOf(s) > PHYSICS.stopSpeed) continue;
    const outSide = Math.abs(s.y) > SHEET.halfWidth + SHEET.stoneR * 0.4;
    const outBack = s.x - SHEET.stoneR > SHEET.backX;
    const shortOfHog = s === deliveredStone && s.x + SHEET.stoneR < SHEET.hogX
      && !stones.some((o) => o !== s && !o.removed
        && Math.hypot(o.x - s.x, o.y - s.y) < SHEET.stoneR * 2.6);
    if (outSide || outBack || shortOfHog) { s.removed = true; removed.push(s); }
  }
  return removed;
}

/** Distance from a stone's edge to the button; negative means covering it. */
export function distToButton(s) {
  return Math.hypot(s.x - SHEET.teeX, s.y) - SHEET.stoneR;
}

export function inHouse(s) {
  return !s.removed && Math.hypot(s.x - SHEET.teeX, s.y) <= SHEET.houseR + SHEET.stoneR;
}

/**
 * Score an end the curling way: only the team with the stone closest to the
 * button scores, one point per stone closer than the opponent's best.
 */
export function scoreEnd(stones) {
  const counting = stones
    .filter((s) => inHouse(s))
    .map((s) => ({ team: s.team, d: distToButton(s), stone: s }))
    .sort((a, b) => a.d - b.d);
  for (const s of stones) s.scored = false;
  if (counting.length === 0) return { team: null, points: 0, counting };
  const winner = counting[0].team;
  let points = 0;
  for (const c of counting) {
    if (c.team !== winner) break;
    points++;
    c.stone.scored = true;
  }
  return { team: winner, points, counting };
}

/**
 * Simulate a delivery on a clone of the sheet.
 * Returns the resting stones plus the path of the thrown stone (for previews).
 */
export function simulateShot(stones, team, angle, speed, spin, sweepPlan = 0) {
  const sim = cloneStones(stones.filter((s) => !s.removed));
  const thrown = makeStone(team, SHEET.hackX, 0);
  thrown.vx = Math.cos(angle) * speed;
  thrown.vy = Math.sin(angle) * speed;
  thrown.spin = spin;
  thrown.delivered = true;
  sim.push(thrown);
  const path = [{ x: thrown.x, y: thrown.y }];
  let t = 0;
  while (t < 30) {
    const still = stepPhysics(sim, 1 / 120, { sweeping: sweepPlan });
    t += 1 / 120;
    if (path.length === 0 || Math.hypot(thrown.x - path[path.length - 1].x, thrown.y - path[path.length - 1].y) > 0.35) {
      path.push({ x: thrown.x, y: thrown.y });
    }
    if (!still) break;
  }
  sweepDeadStones(sim, thrown);
  return { stones: sim, thrown, path };
}

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
