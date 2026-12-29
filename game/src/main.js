// Buttonlight Curling Club — match flow and input.
//
// A match is four ends, six stones a side. The team without the hammer
// throws first; whoever scores hands the hammer over, a blank end keeps
// it where it is, and a tie after four ends plays an extra end.
//
// Player delivery: mouse aims, A/D (or the wheel) sets curl, holding the
// mouse charges weight and releasing throws. While the stone slides,
// holding and scrubbing the mouse works the brooms — sweeping stretches
// the slide and straightens the curl, exactly as the physics models it.

import { SHEET, MATCH, PHYSICS, TEAMS, DIFFICULTY } from './config.js';
import {
  makeStone, stepPhysics, sweepDeadStones, simulateShot, scoreEnd,
  speedOf, anyMoving, clamp, lerp,
} from './physics.js';
import { chooseShot } from './ai.js';
import { CurlingAudio } from './audio.js';
import {
  VIEW, toWorld, drawSheet, drawAim, drawStone, drawBrooms,
  drawParticles, drawAtmosphere,
} from './render.js';

const canvas = document.getElementById('sheet');
const g = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const audio = new CurlingAudio();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot'); // staged scenes for screenshots

const state = {
  phase: 'menu',           // menu | aiming | aiAim | sliding | endSummary | matchSummary
  paused: false,
  difficulty: 'club',
  end: 1, endsTotal: MATCH.ends,
  score: { ember: 0, glacier: 0 },
  endScores: [],           // [{ember, glacier}] per finished end
  hammer: 'ember',
  turn: 'ember',
  thrown: { ember: 0, glacier: 0 },
  stones: [],
  slidingStone: null,
  sweepEffort: 0,
  brushTrails: [],
  particles: [],
  aim: { angle: 0, spin: 0.55, power: 0, charging: false, path: null, restX: 0 },
  calledWeight: null,      // 0..1 marker from the Guard/Draw/Takeout buttons
  aiTimer: 0, aiShot: null,
  summaryTimer: 0,
  bannerUntil: 0,
  time: 0,
  lastThrowCall: '',
};

// ---------- match flow ----------

function other(team) { return team === 'ember' ? 'glacier' : 'ember'; }

function startMatch() {
  state.end = 1;
  state.endsTotal = MATCH.ends;
  state.score = { ember: 0, glacier: 0 };
  state.endScores = [];
  state.hammer = 'ember';
  audio.ensure();
  startEnd();
  banner('End 1 — you hold the hammer', 'Glacier throws first. Closest to the button scores.');
}

function startEnd() {
  state.stones = [];
  state.thrown = { ember: 0, glacier: 0 };
  state.brushTrails = [];
  state.particles = [];
  state.slidingStone = null;
  state.turn = other(state.hammer);
  beginTurn();
}

function stonesLeft(team) { return MATCH.stonesPerTeam - state.thrown[team]; }

function beginTurn() {
  if (stonesLeft('ember') === 0 && stonesLeft('glacier') === 0) return finishEnd();
  state.aim.power = 0;
  state.aim.charging = false;
  state.calledWeight = null;
  if (state.turn === 'ember') {
    state.phase = 'aiming';
    updateAimPreview();
    hint(stonesLeft('ember') === 1 && state.hammer === 'ember'
      ? 'Last stone — the hammer is yours. Make it count.'
      : 'Your stone. Aim with the mouse, hold to charge weight, release to throw.');
  } else {
    state.phase = 'aiAim';
    state.aiTimer = 1.15;
    const shot = chooseShot(state.stones, 'glacier', stonesLeft('glacier'),
      state.hammer, DIFFICULTY[state.difficulty]);
    state.aiShot = shot;
    state.aim = { ...state.aim, angle: shot.angle, spin: shot.spin, power: speedToPower(shot.speed) };
    updateAimPreview();
    banner(`Glacier skip calls: ${shot.call}`, '');
  }
  syncHud();
}

function speedToPower(speed) {
  return clamp((speed - PHYSICS.minPowerSpeed)
    / (PHYSICS.maxPowerSpeed - PHYSICS.minPowerSpeed), 0, 1);
}
function powerToSpeed(power) {
  return lerp(PHYSICS.minPowerSpeed, PHYSICS.maxPowerSpeed, power);
}

function deliver(team, angle, speed, spin, call = '') {
  const stone = makeStone(team, SHEET.hackX, 0);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = spin;
  stone.delivered = true;
  state.stones.push(stone);
  state.thrown[team]++;
  state.slidingStone = stone;
  state.phase = 'sliding';
  state.sweepEffort = 0;
  state.lastThrowCall = call;
  audio.release();
  hint(team === 'ember'
    ? 'Sweep! Hold the mouse and scrub to carry it farther and straighter.'
    : 'Glacier stone away…');
  syncHud();
}

function finishSlide() {
  const removed = sweepDeadStones(state.stones, state.slidingStone);
  for (const s of removed) burst(s.x, s.y, '#bcd9ea', 10);
  state.slidingStone = null;
  state.sweepEffort = 0;
  const live = scoreEnd(state.stones);
  if (live.team) {
    banner(`${TEAMS[live.team].name} counting ${live.points}`,
      live.team === 'ember' ? 'Guard it well.' : 'You need to answer that.');
  }
  state.turn = other(state.turn);
  // A team that has thrown all its stones sits out; the other finishes.
  if (stonesLeft(state.turn) === 0) state.turn = other(state.turn);
  beginTurn();
}

function finishEnd() {
  const result = scoreEnd(state.stones);
  const line = { ember: 0, glacier: 0 };
  if (result.team) {
    line[result.team] = result.points;
    state.score[result.team] += result.points;
    state.hammer = other(result.team); // scoring hands the hammer over
    audio.score(result.points);
  }
  state.endScores.push(line);
  state.phase = 'endSummary';
  state.summaryTimer = 6;

  const tied = state.score.ember === state.score.glacier;
  const lastEnd = state.end >= state.endsTotal;
  if (lastEnd && tied) state.endsTotal = state.end + 1; // extra end

  const title = result.team
    ? `${TEAMS[result.team].name} takes ${result.points}`
    : 'Blank end';
  const text = result.team
    ? (result.team === 'ember'
      ? `Your stone sat closest to the button. Hammer passes to Glacier.`
      : `Glacier's stone sat closest. The hammer comes back to you.`)
    : `Nobody counted. ${TEAMS[state.hammer].name} keeps the hammer.`;
  showSummary(title, `END ${state.end} OF ${state.endsTotal} · EMBER ${state.score.ember} — ${state.score.glacier} GLACIER`,
    text, lastEnd && !tied);
  syncHud();
}

function nextEnd() {
  $('summaryOverlay').hidden = true;
  if (state.end >= state.endsTotal) return showMatchResult();
  state.end++;
  startEnd();
  banner(state.end > MATCH.ends ? 'Extra end — winner takes the match'
    : `End ${state.end}`, `${TEAMS[state.hammer].name} holds the hammer.`);
}

function showMatchResult() {
  state.phase = 'matchSummary';
  const won = state.score.ember > state.score.glacier;
  showSummary(won ? 'You win the match' : 'Glacier takes the match',
    `FINAL · EMBER ${state.score.ember} — ${state.score.glacier} GLACIER`,
    won ? 'The buttonlight burns for Ember tonight. The Glacier skip wants a rematch.'
      : 'A fine match, lost on the last stones. Shake hands and go again.', true);
  if (won) audio.score(4);
}

function showSummary(title, tag, text, isFinal) {
  $('summaryTitle').textContent = title;
  $('summaryTag').textContent = tag;
  $('summaryText').textContent = text;
  const rows = state.endScores.map((s, i) =>
    `<tr><td>${i + 1}</td><td>${s.ember || '·'}</td><td>${s.glacier || '·'}</td></tr>`).join('');
  $('endsTable').innerHTML =
    `<tr><th>END</th><th>EMBER</th><th>GLACIER</th></tr>${rows}
     <tr><td><b>Total</b></td><td><b>${state.score.ember}</b></td><td><b>${state.score.glacier}</b></td></tr>`;
  $('nextBtn').hidden = isFinal;
  $('againBtn').hidden = !isFinal;
  $('summaryOverlay').hidden = false;
}

// ---------- aiming ----------

function updateAimPreview() {
  const speed = powerToSpeed(Math.max(state.aim.power, 0.42));
  const sim = simulateShot(state.stones, state.turn, state.aim.angle, speed, state.aim.spin, 0);
  state.aim.path = sim.path;
  state.aim.restX = sim.thrown.x;
  const word = state.aim.charging || state.aim.power > 0
    ? weightWord(state.aim.power) : 'hold mouse to charge';
  $('weightWord').textContent = word;
}

function weightWord(power) {
  const speed = powerToSpeed(power);
  const rest = SHEET.hackX + (speed * speed) / (2 * PHYSICS.friction);
  if (rest < SHEET.hogX) return 'too light — short of the hog line';
  if (rest < SHEET.teeX - SHEET.houseR - 0.6) return 'guard weight';
  if (rest < SHEET.teeX + 0.7) return 'draw weight — to the button';
  if (rest < SHEET.backX) return 'heavy — through the house';
  return 'takeout weight!';
}

/** Called-shot buttons: park a gold marker at that weight on the bar. */
function callShot(kind) {
  if (state.phase !== 'aiming') return;
  const targetX = { guard: SHEET.teeX - SHEET.houseR - 1.1, draw: SHEET.teeX, takeout: SHEET.teeX + 3.4 }[kind];
  const speed = Math.sqrt(2 * PHYSICS.friction * (targetX - SHEET.hackX));
  state.calledWeight = speedToPower(speed);
  banner(`Called: ${kind}`, 'Charge to the gold marker, then release.');
  audio.click();
  syncHud();
}

// ---------- effects ----------

function burst(x, y, colour, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 0.4 + Math.random() * 1.4;
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.7 + Math.random() * 0.6, size: 1.4 + Math.random() * 2.6, colour,
    });
  }
}

function banner(main, sub = '') {
  const el = $('banner');
  el.innerHTML = sub ? `${main}<small>${sub}</small>` : main;
  el.hidden = false;
  el.style.opacity = 1;
  state.bannerUntil = state.time + 3.4;
}

function hint(text) { $('hint').innerHTML = text; }

// ---------- HUD ----------

function pips(team) {
  let html = '';
  for (let i = 0; i < MATCH.stonesPerTeam; i++) {
    const left = i < stonesLeft(team);
    html += `<span class="pip ${left ? `left-${team}` : 'used'}"></span>`;
  }
  return html;
}

function syncHud() {
  $('endVal').textContent = state.phase === 'menu' ? '–' : `${state.end}/${state.endsTotal}`;
  $('endLab').textContent = state.end > MATCH.ends ? 'EXTRA END' : 'END';
  $('scoreEmber').textContent = state.score.ember;
  $('scoreGlacier').textContent = state.score.glacier;
  $('pipsEmber').innerHTML = pips('ember');
  $('pipsGlacier').innerHTML = pips('glacier');
  $('hammerLab').innerHTML = state.phase === 'menu' ? ''
    : `<span class="hammer">⚒ hammer: ${state.hammer === 'ember' ? 'you' : 'Glacier'}</span>`;
  $('powerFill').style.width = `${Math.round(state.aim.power * 100)}%`;
  const mark = $('calledMark');
  if (state.calledWeight == null) mark.hidden = true;
  else { mark.hidden = false; mark.style.left = `calc(${state.calledWeight * 100}% - 1px)`; }
  $('curlDot').style.left = `${59 + state.aim.spin * 52}px`;
}

// ---------- simulation step ----------

let sweepHeld = false;
let scrubEnergy = 0;
let trailTimer = 0;

function advance(dt) {
  state.time += dt;
  if (state.bannerUntil && state.time > state.bannerUntil) {
    $('banner').style.opacity = 0;
    state.bannerUntil = 0;
  }

  if (state.phase === 'aiming' && state.aim.charging) {
    state.aim.power = clamp(state.aim.power + dt / 1.5, 0, 1);
    updateAimPreview();
    syncHud();
  }

  if (state.phase === 'aiAim') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0) {
      const s = state.aiShot;
      deliver('glacier', s.angle, s.speed, s.spin, s.call);
    }
  }

  if (state.phase === 'sliding') {
    const stone = state.slidingStone;
    // Sweeping: the player scrubs; the Glacier brooms work when their
    // stone is dying short of the house.
    let target = 0;
    if (stone.team === 'ember') {
      target = sweepHeld ? clamp(0.55 + scrubEnergy, 0, 1) : 0;
    } else if (speedOf(stone) < 2.6 && stone.x < SHEET.teeX - 1) {
      target = 0.75;
    }
    state.sweepEffort += (target - state.sweepEffort) * Math.min(1, dt * 7);
    scrubEnergy = Math.max(0, scrubEnergy - dt * 2.4);

    // Fixed substeps keep collisions honest at takeout weight.
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    let still = true;
    for (let i = 0; i < steps; i++) {
      still = stepPhysics(state.stones, dt / steps, {
        sweeping: state.sweepEffort,
        onCollide: (a, b, impact) => {
          audio.clack(impact);
          if (impact > 0.7) burst((a.x + b.x) / 2, (a.y + b.y) / 2, '#eaf6fc', Math.min(16, 4 + impact * 4));
        },
      });
    }

    trailTimer -= dt;
    if (state.sweepEffort > 0.25 && trailTimer <= 0 && speedOf(stone) > 0.4) {
      trailTimer = 0.07;
      const sp = speedOf(stone);
      state.brushTrails.push({
        x: stone.x + (stone.vx / sp) * 0.8, y: stone.y + (stone.vy / sp) * 0.8,
        angle: Math.atan2(stone.vy, stone.vx), born: performance.now(),
      });
      if (state.brushTrails.length > 220) state.brushTrails.shift();
      if (Math.random() < 0.6) burst(stone.x, stone.y, 'rgba(255,255,255,.9)', 1);
    }

    if (!still || !anyMoving(state.stones)) finishSlide();
  }

  if (state.phase === 'endSummary' && !shotMode) {
    state.summaryTimer -= dt;
    if (state.summaryTimer <= 0) nextEnd();
  }

  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 0.92; p.vy *= 0.92; p.life -= dt * 1.4;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  state.brushTrails = state.brushTrails.filter((t) => performance.now() - t.born < 9000);

  const fastest = Math.max(0, ...state.stones.filter((s) => !s.removed).map(speedOf));
  audio.updateLoops(state.phase === 'sliding' ? fastest : 0, state.sweepEffort);
}

// ---------- drawing ----------

function draw(now) {
  drawSheet(g, state, now);
  if ((state.phase === 'aiming' || state.phase === 'aiAim') && !state.paused) drawAim(g, state);
  const sorted = [...state.stones].filter((s) => !s.removed)
    .sort((a, b) => a.y - b.y);
  for (const s of sorted) {
    drawStone(g, s, { highlight: s === state.slidingStone, now });
  }
  if (state.phase === 'aiming') {
    // The stone about to be delivered, waiting at the hack.
    const preview = makeStone('ember', SHEET.hackX, 0);
    preview.angle = state.aim.spin * 0.7;
    drawStone(g, preview, { highlight: true, now });
  }
  drawBrooms(g, state, now);
  drawParticles(g, state);
  drawAtmosphere(g, now);
}

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!state.paused) advance(dt);
  draw(now);
  requestAnimationFrame(frame);
}

// ---------- input ----------

let lastMouse = null;

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    px: (event.clientX - rect.left) * (VIEW.w / rect.width),
    py: (event.clientY - rect.top) * (VIEW.h / rect.height),
  };
}

canvas.addEventListener('mousemove', (event) => {
  const { px, py } = canvasPos(event);
  if (lastMouse) {
    scrubEnergy = clamp(scrubEnergy + Math.hypot(px - lastMouse.px, py - lastMouse.py) / 260, 0, 0.6);
  }
  lastMouse = { px, py };
  if (state.phase === 'aiming' && !state.aim.charging) {
    const w = toWorld(px, py);
    state.aim.angle = clamp(Math.atan2(w.y, Math.max(2.5, w.x - SHEET.hackX)), -0.17, 0.17);
    updateAimPreview();
  }
});

canvas.addEventListener('mousedown', (event) => {
  audio.ensure();
  if (state.paused) return;
  if (state.phase === 'aiming') {
    state.aim.charging = true;
    state.aim.power = 0;
  } else if (state.phase === 'sliding') {
    sweepHeld = true;
  }
  event.preventDefault();
});

window.addEventListener('mouseup', () => {
  if (state.phase === 'aiming' && state.aim.charging) {
    state.aim.charging = false;
    const power = Math.max(state.aim.power, 0.04);
    deliver('ember', state.aim.angle, powerToSpeed(power), state.aim.spin);
  }
  sweepHeld = false;
});

canvas.addEventListener('wheel', (event) => {
  if (state.phase !== 'aiming') return;
  state.aim.spin = clamp(state.aim.spin + Math.sign(event.deltaY) * 0.12, -1, 1);
  updateAimPreview(); syncHud();
  event.preventDefault();
}, { passive: false });

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'p' || key === 'escape') return togglePause();
  if (key === 'm') return toggleMute();
  if (state.paused) return;
  if (key === ' ' && state.phase === 'aiming' && !state.aim.charging) {
    audio.ensure();
    state.aim.charging = true; state.aim.power = 0;
    event.preventDefault();
  } else if (key === ' ' && state.phase === 'sliding') {
    sweepHeld = true; event.preventDefault();
  } else if ((key === 'a' || key === 'd') && state.phase === 'aiming') {
    state.aim.spin = clamp(state.aim.spin + (key === 'd' ? 0.12 : -0.12), -1, 1);
    updateAimPreview(); syncHud();
  } else if (key.startsWith('arrow') && state.phase === 'aiming') {
    const step = event.shiftKey ? 0.0006 : 0.0022;
    if (key === 'arrowup') state.aim.angle -= step;
    if (key === 'arrowdown') state.aim.angle += step;
    if (key === 'arrowleft') state.aim.spin = clamp(state.aim.spin - 0.06, -1, 1);
    if (key === 'arrowright') state.aim.spin = clamp(state.aim.spin + 0.06, -1, 1);
    state.aim.angle = clamp(state.aim.angle, -0.17, 0.17);
    updateAimPreview(); syncHud();
    event.preventDefault();
  }
});

window.addEventListener('keyup', (event) => {
  if (event.key !== ' ') return;
  if (state.phase === 'aiming' && state.aim.charging) {
    state.aim.charging = false;
    deliver('ember', state.aim.angle, powerToSpeed(Math.max(state.aim.power, 0.04)), state.aim.spin);
  }
  sweepHeld = false;
});

function togglePause() {
  if (state.phase === 'menu') return;
  state.paused = !state.paused;
  $('pauseOverlay').hidden = !state.paused;
  audio.click();
}
function toggleMute() {
  audio.ensure();
  audio.setMuted(!audio.muted);
  $('muteBtn').textContent = audio.muted ? 'Sound off' : 'Sound on';
  $('muteBtn').setAttribute('aria-pressed', String(audio.muted));
}

$('playBtn').addEventListener('click', () => {
  $('menuOverlay').hidden = true;
  audio.ensure(); audio.click();
  startMatch();
});
$('diffClub').addEventListener('click', () => setDifficulty('club'));
$('diffPro').addEventListener('click', () => setDifficulty('pro'));
function setDifficulty(d) {
  state.difficulty = d;
  $('diffClub').setAttribute('aria-pressed', String(d === 'club'));
  $('diffPro').setAttribute('aria-pressed', String(d === 'pro'));
  audio.click();
}
$('nextBtn').addEventListener('click', () => { audio.click(); nextEnd(); });
$('againBtn').addEventListener('click', () => {
  $('summaryOverlay').hidden = true;
  audio.click(); startMatch();
});
$('resumeBtn').addEventListener('click', togglePause);
$('pauseBtn').addEventListener('click', togglePause);
$('muteBtn').addEventListener('click', toggleMute);
$('restartBtn').addEventListener('click', () => {
  $('summaryOverlay').hidden = true;
  $('menuOverlay').hidden = true;
  state.paused = false; $('pauseOverlay').hidden = true;
  audio.click(); startMatch();
});
for (const btn of document.querySelectorAll('[data-call]')) {
  btn.addEventListener('click', () => { audio.ensure(); callShot(btn.dataset.call); });
}

// ---------- staged scenes for screenshots (?shot=aim|slide|house|score) ----------
// Real game state rendered by the real renderer, arranged the way a good
// end actually looks mid-fight. Also handy for eyeballing the art.

function placeStone(team, x, y, angle = 0.6) {
  const s = makeStone(team, x, y);
  s.angle = angle;
  state.stones.push(s);
  return s;
}

function stageShot(kind) {
  $('menuOverlay').hidden = true;
  state.end = 2; state.endsTotal = 4;
  state.score = { ember: 3, glacier: 2 };
  state.endScores = [{ ember: 2, glacier: 0 }, { ember: 1, glacier: 2 }];
  state.hammer = 'ember';
  state.thrown = { ember: 3, glacier: 3 };
  const now = performance.now();
  // A lived-in house: guards out front, counters around the button.
  placeStone('glacier', SHEET.teeX - 3.15, -0.35, 0.4);
  placeStone('ember', SHEET.teeX - 2.75, 0.95, 2.2);
  placeStone('glacier', SHEET.teeX - 0.55, -0.75, 1.1);
  placeStone('ember', SHEET.teeX + 0.25, 0.55, 2.9);
  placeStone('glacier', SHEET.teeX + 1.15, -1.25, 0.2);
  placeStone('ember', SHEET.teeX - 1.35, 1.55, 1.8);
  for (let i = 0; i < 26; i++) {
    state.brushTrails.push({
      x: 11.5 + i * 0.32, y: Math.sin(i / 4.2) * 0.55 - 0.2,
      angle: 0.08, born: now - i * 130,
    });
  }

  if (kind === 'aim' || kind === 'house') {
    state.turn = 'ember';
    state.phase = 'aiming';
    state.aim.angle = -0.028;
    state.aim.spin = 0.62;
    state.aim.power = 0.40;
    state.calledWeight = 0.42;
    updateAimPreview();
    banner(kind === 'house' ? 'End 2 — Glacier counting 1' : 'Your stone — draw behind the guard',
      'EMBER 3 — 2 GLACIER · hammer: you');
  } else if (kind === 'slide') {
    state.turn = 'ember';
    state.thrown.ember = 4;
    const s = placeStone('ember', 10.2, -0.85, 0.9);
    s.vx = 2.9; s.vy = 0.2; s.spin = 0.62; s.delivered = true;
    state.slidingStone = s;
    state.phase = 'sliding';
    state.sweepEffort = 1;
    sweepHeld = true;
    banner('Sweep! Sweep! Sweep!', 'Brooms stretch the slide and hold the line');
  } else if (kind === 'score') {
    state.thrown = { ember: 6, glacier: 6 };
    placeStone('ember', SHEET.teeX - 0.15, -0.28, 1.4);
    placeStone('glacier', SHEET.teeX + 0.75, 1.15, 0.7);
    const result = scoreEnd(state.stones);
    state.endScores = [{ ember: 2, glacier: 0 }, { ember: result.points, glacier: 0 }];
    state.score = { ember: 2 + result.points, glacier: 2 };
    state.hammer = 'glacier';
    state.phase = 'endSummary';
    showSummary(`EMBER takes ${result.points}`,
      `END 2 OF 4 · EMBER ${state.score.ember} — 2 GLACIER`,
      'Two Ember stones sat closer than Glacier\'s best. Hammer passes to Glacier.',
      false);
  }
  syncHud();
}

if (shotMode) stageShot(shotMode);
else syncHud();
requestAnimationFrame(frame);

// Test/debug hook: lets a headless browser play a full match and verify
// scoring, hammer rotation and the end flow without a human at the mouse.
window.__buttonlight = {
  state,
  startMatch,
  throwPlayer(angle = 0, power = 0.55, spin = 0.5) {
    if (state.phase !== 'aiming') return false;
    deliver('ember', angle, powerToSpeed(power), spin);
    return true;
  },
  fastForward(seconds) {
    const steps = Math.ceil(seconds * 60);
    for (let i = 0; i < steps; i++) advance(1 / 60);
    return state.phase;
  },
  summary() {
    return {
      phase: state.phase, end: state.end, endsTotal: state.endsTotal,
      score: { ...state.score }, hammer: state.hammer, turn: state.turn,
      thrown: { ...state.thrown },
      stones: state.stones.filter((s) => !s.removed).length,
    };
  },
};
