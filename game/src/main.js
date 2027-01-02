// Buttonlight Curling Club — match flow and input.
//
// A match is four ends, six stones a side. The team without the hammer
// throws first; whoever scores hands the hammer over, a blank end keeps
// it where it is, and a tie after four ends plays an extra end.
//
// Player delivery: the mouse aims, A/D (or the wheel) sets curl, holding
// charges weight and releasing throws; touch merges aim into the hold
// (press, drag the line, release). While the stone slides, holding and
// scrubbing works the brooms — sweeping stretches the slide and
// straightens the curl, exactly as the physics models it.

import { SHEET, MATCH, PHYSICS, TEAMS, DIFFICULTY } from './config.js';
import {
  makeStone, stepPhysics, sweepDeadStones, simulateShot, scoreEnd,
  speedOf, anyMoving, clamp, lerp, inFreeGuardZone,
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
  mode: 'cpu',             // cpu | hotseat
  endsChoice: MATCH.ends,  // 4 standard, 2 quick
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
  aim: { angle: 0, spin: 0.55, power: 0, charging: false, chargeSource: null, path: null, restX: 0 },
  preShotGuards: [],       // opposing FGZ guards before this delivery (five-stone rule)
  preShotStones: [],       // every stone as it sat before this delivery (five-stone restore)
  countingStone: null,     // stone currently counting, for the gold pulse
  recorded: false,         // local record already written for this match
  calledWeight: null,      // 0..1 marker from the Guard/Draw/Takeout buttons
  aiTimer: 0, aiShot: null,
  summaryTimer: 0,
  bannerUntil: 0,
  time: 0,
  lastThrowCall: '',
};

// ---------- match flow ----------

function other(team) { return team === 'ember' ? 'glacier' : 'ember'; }

/** Is this team driven by a human at this screen right now? */
function isHuman(team) { return state.mode === 'hotseat' || team === 'ember'; }

/** Pro vs the CPU: aim help is deliberately thin (see drawAim). */
function proAssistOff() {
  return state.mode === 'cpu' && state.difficulty === 'pro';
}

/** Display name that fits the mode: You/Glacier vs Ember/Glacier. */
function teamLabel(team) {
  if (state.mode === 'hotseat') return TEAMS[team].name;
  return team === 'ember' ? 'You' : 'Glacier';
}

function startMatch() {
  state.end = 1;
  state.endsTotal = state.endsChoice;
  state.recorded = false;
  state.score = { ember: 0, glacier: 0 };
  state.endScores = [];
  state.hammer = 'ember';
  audio.ensure();
  startEnd();
  banner(state.mode === 'hotseat'
      ? 'End 1 — Ember holds the hammer'
      : 'End 1 — you hold the hammer',
    `${teamLabel('glacier')} throws first. Closest to the button scores.`);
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
  if (isHuman(state.turn)) {
    state.phase = 'aiming';
    // Guided first throw: each human's first stone of the match starts
    // with the Draw gold marker already parked on the weight bar, so a
    // new player only has to aim, charge to the marker and release.
    // Against the Pro skip there is no marker, guided or otherwise —
    // reduced aim help is the point of Pro. Hot-seat guides both sides.
    const guided = state.end === 1 && state.thrown[state.turn] === 0
      && !proAssistOff();
    if (guided) {
      const speed = Math.sqrt(2 * PHYSICS.friction * (SHEET.teeX - SHEET.hackX));
      state.calledWeight = speedToPower(speed);
    }
    updateAimPreview();
    const who = state.mode === 'hotseat' ? `${TEAMS[state.turn].name} to throw. ` : '';
    hint(guided
      ? `${who}First stone, guided: aim the line, hold to charge to the gold marker, release — then hold + scrub to sweep it home.`
      : stonesLeft(state.turn) === 1 && state.hammer === state.turn
        ? `${who}Last stone — the hammer. Make it count.`
        : `${who}Aim with the mouse, hold to charge weight, release to throw.`);
  } else {
    state.phase = 'aiAim';
    state.aiTimer = 1.15;
    const shot = chooseShot(state.stones, 'glacier', stonesLeft('glacier'),
      state.hammer, DIFFICULTY[state.difficulty], Math.random,
      state.thrown.ember + state.thrown.glacier);
    state.aiShot = shot;
    state.aim = { ...state.aim, angle: shot.angle, spin: shot.spin, power: speedToPower(shot.speed) };
    updateAimPreview();
    if (state.keepBannerOnce) state.keepBannerOnce = false; // let a rules banner be read
    else banner(`Glacier skip calls: ${shot.call}`, '');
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
  // Snapshot opposing guards the five-stone rule protects this delivery.
  const totalThrown = state.thrown.ember + state.thrown.glacier;
  state.preShotGuards = totalThrown < 5
    ? state.stones.filter((s) => s.team !== team && inFreeGuardZone(s))
    : [];
  // Snapshot the whole sheet: if the five-stone rule is broken, every
  // stone goes back where it sat — including ones only moved by a chain
  // of collisions, or knocked clean out of play.
  state.preShotStones = totalThrown < 5
    ? state.stones.filter((s) => !s.removed)
      .map((s) => ({ stone: s, x: s.x, y: s.y, angle: s.angle, spin: s.spin }))
    : [];
  state.brushTrails = []; // only the latest delivery's brush work stays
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
  sweepWarned = false;
  state.lastThrowCall = call;
  audio.release();
  hint(isHuman(team)
    ? 'Sweep! Hold and scrub to carry it farther and straighter.'
    : 'Glacier stone away…');
  syncHud();
}

function finishSlide() {
  const deliveredStone = state.slidingStone;
  const removed = sweepDeadStones(state.stones, deliveredStone);
  for (const s of removed) burst(s.x, s.y, '#bcd9ea', 10);
  // Five-stone rule: a protected guard knocked out of the free guard zone
  // is put back where it sat, and the delivered stone is removed.
  const violated = state.preShotGuards.filter((s) => !inFreeGuardZone(s));
  if (violated.length && deliveredStone) {
    for (const snap of state.preShotStones) {
      snap.stone.removed = false;
      snap.stone.x = snap.x; snap.stone.y = snap.y;
      snap.stone.angle = snap.angle; snap.stone.spin = snap.spin;
      snap.stone.vx = 0; snap.stone.vy = 0;
    }
    deliveredStone.removed = true;
    burst(deliveredStone.x, deliveredStone.y, '#fac72c', 12);
    banner('Five-stone rule — guard restored',
      'Early guards cannot be knocked out. The delivered stone is removed.');
    state.keepBannerOnce = true;
  }
  state.preShotGuards = [];
  state.preShotStones = [];
  state.slidingStone = null;
  state.sweepEffort = 0;
  const live = scoreEnd(state.stones);
  if (live.team && !violated.length) {
    banner(`${TEAMS[live.team].name} counting ${live.points}`,
      state.mode === 'hotseat' ? 'Guard it well.'
        : live.team === 'ember' ? 'Guard it well.' : 'You need to answer that.');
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
    ? `${TEAMS[result.team].name}'s stone sat closest to the button. Hammer passes to ${TEAMS[other(result.team)].name}.`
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
  banner(state.end > state.endsChoice ? 'Extra end — winner takes the match'
    : `End ${state.end}`, `${TEAMS[state.hammer].name} holds the hammer.`);
}

function showMatchResult() {
  state.phase = 'matchSummary';
  const won = state.score.ember > state.score.glacier;
  const title = state.mode === 'hotseat'
    ? `${TEAMS[won ? 'ember' : 'glacier'].name} wins the match`
    : won ? 'You win the match' : 'Glacier takes the match';
  showSummary(title,
    `FINAL · EMBER ${state.score.ember} — ${state.score.glacier} GLACIER`,
    'A fine match. Shake hands and go again — the buttonlight stays on.', true);
  if (won) audio.score(4);
  recordResult(won);
}

/** Local win/loss record vs the CPU skip, kept in localStorage only. */
function loadRecord() {
  try {
    return JSON.parse(localStorage.getItem('buttonlight-record'))
      || { wins: 0, losses: 0 };
  } catch { return { wins: 0, losses: 0 }; }
}
function recordResult(won) {
  if (state.mode !== 'cpu' || state.recorded) return;
  state.recorded = true;
  const rec = loadRecord();
  if (won) rec.wins++; else rec.losses++;
  try { localStorage.setItem('buttonlight-record', JSON.stringify(rec)); } catch { /* private mode */ }
  syncRecordLine();
}
function syncRecordLine() {
  const rec = loadRecord();
  const el = $('recordLine');
  if (el) el.textContent = (rec.wins + rec.losses) > 0
    ? `Your record vs the Glacier skip: ${rec.wins} won · ${rec.losses} lost`
    : '';
}

function showSummary(title, tag, text, isFinal) {
  $('summaryTitle').textContent = title;
  $('summaryTag').textContent = tag;
  $('summaryText').textContent = text;
  const rows = state.endScores.map((s, i) =>
    `<tr><td>${i + 1}</td><td>${s.ember}</td><td>${s.glacier}</td></tr>`).join('');
  $('endsTable').innerHTML =
    `<tr><th>END</th><th>EMBER</th><th>GLACIER</th></tr>${rows}
     <tr><td><b>Total</b></td><td><b>${state.score.ember}</b></td><td><b>${state.score.glacier}</b></td></tr>`;
  $('nextBtn').hidden = isFinal;
  $('againBtn').hidden = !isFinal;
  $('summaryOverlay').hidden = false;
  syncHud();
}

// ---------- aiming ----------

function updateAimPreview() {
  // While charging, the preview simulates the weight actually in hand, so
  // the ghost rests where the stone will. Before charging it shows the
  // called weight (or a draw) as the aiming line.
  const previewPower = (state.aim.charging || state.aim.power > 0)
    ? state.aim.power
    : (state.calledWeight ?? 0.42);
  const speed = powerToSpeed(previewPower);
  const sim = simulateShot(state.stones, state.turn, state.aim.angle, speed, state.aim.spin, 0);
  state.aim.path = sim.path;
  state.aim.restX = sim.thrown.x;
  const word = state.aim.charging || state.aim.power > 0
    ? weightWord(state.aim.power) : 'hold mouse to charge';
  $('weightWord').textContent = word;
}

function weightWord(power) {
  // Calibrated to where the stone actually stops: guard weight ends at the
  // front of the house, "to the button" only near the tee.
  const speed = powerToSpeed(power);
  const rest = SHEET.hackX + (speed * speed) / (2 * PHYSICS.friction);
  if (proAssistOff()) {
    // Pro reads no landing spot off the bar: just the weight family.
    if (rest < SHEET.teeX - SHEET.houseR) return 'guard weight';
    if (rest < SHEET.teeX + SHEET.houseR) return 'draw weight';
    if (rest < SHEET.backX + 1.2) return 'heavy';
    return 'takeout weight!';
  }
  if (rest < SHEET.hogX) return 'too light — short of the hog line';
  if (rest < SHEET.teeX - SHEET.houseR) return 'guard weight';
  if (rest < SHEET.teeX - 0.8) return 'draw weight — front of the house';
  if (rest <= SHEET.teeX + 0.8) return 'draw weight — to the button';
  if (rest < SHEET.teeX + SHEET.houseR) return 'heavy draw — back of the house';
  if (rest < SHEET.backX + 1.2) return 'heavy — through the house';
  return 'takeout weight!';
}

/** Called-shot buttons: park a gold marker at that weight on the bar. */
function callShot(kind) {
  if (state.phase !== 'aiming' || proAssistOff()) return; // no gold marker vs Pro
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
  $('endLab').textContent = state.end > state.endsChoice ? 'EXTRA END' : 'END';
  $('labEmber').textContent = state.mode === 'hotseat' ? 'EMBER · P1' : 'EMBER · YOU';
  $('labGlacier').textContent = state.mode === 'hotseat' ? 'GLACIER · P2' : 'GLACIER · CPU';
  $('scoreEmber').textContent = state.score.ember;
  $('scoreGlacier').textContent = state.score.glacier;
  $('pipsEmber').innerHTML = pips('ember');
  $('pipsGlacier').innerHTML = pips('glacier');
  $('hammerLab').innerHTML = state.phase === 'menu' ? ''
    : `<span class="hammer">⚒ hammer: ${state.mode === 'hotseat'
      ? TEAMS[state.hammer].name
      : state.hammer === 'ember' ? 'you' : 'Glacier'}</span>`;
  $('powerFill').style.width = `${Math.round(state.aim.power * 100)}%`;
  const mark = $('calledMark');
  if (state.calledWeight == null) mark.hidden = true;
  else { mark.hidden = false; mark.style.left = `calc(${state.calledWeight * 100}% - 1px)`; }
  $('curlDot').style.left = `${59 + state.aim.spin * 52}px`;
  // Footer controls follow the phase: called-shot buttons only while
  // aiming (and never vs Pro), and the whole footer rests during a
  // summary so the card's own buttons own the moment.
  const summary = state.phase === 'endSummary' || state.phase === 'matchSummary';
  for (const btn of document.querySelectorAll('[data-call]')) {
    btn.disabled = summary || state.phase !== 'aiming' || proAssistOff();
    btn.title = proAssistOff() ? 'No called-weight marker against the Pro skip' : '';
  }
  $('pauseBtn').disabled = summary || state.phase === 'menu';
  $('restartBtn').disabled = summary;
}

// ---------- simulation step ----------

let sweepHeld = false;
let scrubEnergy = 0;
let trailTimer = 0;
let sweepWarned = false; // over-sweep warning currently on the hint line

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
    if (isHuman(stone.team)) {
      // Holding still is light broom work (0.30); scrubbing hard tops
      // out at 0.75 — sweeping rescues a short stone, it is not free
      // weight on every delivery.
      target = sweepHeld ? clamp(0.30 + scrubEnergy, 0, 0.75) : 0;
    } else if (speedOf(stone) < 2.6 && stone.x < SHEET.teeX - 1) {
      target = 0.75;
    }
    state.sweepEffort += (target - state.sweepEffort) * Math.min(1, dt * 7);
    scrubEnergy = Math.max(0, scrubEnergy - dt * 2.4);

    // Over-sweep warning: while the player works the brooms, project
    // where the stone stops if this effort keeps up (straight-line
    // estimate at the current drag; collisions only shorten it). Deep
    // in the back rings or out the back means the brooms are hurting,
    // not helping — warn while there is still time to let off.
    if (!shotMode && isHuman(stone.team)) {
      const sp = speedOf(stone);
      let runLong = false;
      if (sweepHeld && sp > 0.4 && !stone.removed) {
        const drag = PHYSICS.friction
          - (PHYSICS.friction - PHYSICS.sweepFriction) * state.sweepEffort;
        const rest = (sp * sp) / (2 * drag);
        const px = stone.x + (stone.vx / sp) * rest;
        const py = stone.y + (stone.vy / sp) * rest;
        runLong = px > SHEET.teeX + 0.8
          && Math.hypot(px - SHEET.teeX, py) > 1.6;
      }
      if (runLong && !sweepWarned) {
        sweepWarned = true;
        hint('Easy — it’ll run long. Let off the brooms.');
      } else if (!runLong && sweepWarned) {
        sweepWarned = false;
        hint('Sweep! Hold and scrub to carry it farther and straighter.');
      }
    }

    // Presentation runs 1.25x: the same physics, integrated over a
    // slightly longer slice each frame, so resting places do not change —
    // a draw just takes ~6s to arrive instead of ~7.7s. Fixed substeps
    // keep collisions honest at takeout weight.
    const simDt = dt * 1.25;
    const steps = Math.max(1, Math.ceil(simDt / (1 / 240)));
    let still = true;
    for (let i = 0; i < steps; i++) {
      still = stepPhysics(state.stones, simDt / steps, {
        sweeping: state.sweepEffort,
        sweepStone: stone,
        onRemove: (s) => burst(s.x, s.y, '#bcd9ea', 10),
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
  const live = scoreEnd(state.stones);
  state.countingStone = live.counting.length ? live.counting[0].stone : null;
  drawSheet(g, state, now);
  if ((state.phase === 'aiming' || state.phase === 'aiAim') && !state.paused) drawAim(g, state);
  const sorted = [...state.stones].filter((s) => !s.removed)
    .sort((a, b) => a.y - b.y);
  for (const s of sorted) {
    drawStone(g, s, {
      highlight: s === state.slidingStone,
      counting: s.scored && state.phase !== 'sliding',
      now,
    });
  }
  if (state.phase === 'aiming' || state.phase === 'aiAim') {
    // The stone about to be delivered, waiting at the hack.
    const preview = makeStone(state.turn, SHEET.hackX, 0);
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
// The one pointer currently driving a charge or the brooms. A second
// finger (or a stray second button) never joins in mid-delivery.
let activePointer = null;

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    px: (event.clientX - rect.left) * (VIEW.w / rect.width),
    py: (event.clientY - rect.top) * (VIEW.h / rect.height),
  };
}

function aimAt(px, py) {
  const w = toWorld(px, py);
  state.aim.angle = clamp(Math.atan2(w.y, Math.max(2.5, w.x - SHEET.hackX)), -0.17, 0.17);
  updateAimPreview();
}

// One pointer path for mouse and touch. Mouse keeps the classic split —
// move to aim, hold to charge, release to throw. Touch has no hover, so
// it merges the two: press to start charging, drag to set the line while
// the weight builds, release to throw. Either way, holding and scrubbing
// while the stone slides works the brooms.
canvas.addEventListener('pointermove', (event) => {
  const { px, py } = canvasPos(event);
  if (lastMouse && (event.pointerType === 'mouse' || event.pointerId === activePointer)) {
    scrubEnergy = clamp(scrubEnergy + Math.hypot(px - lastMouse.px, py - lastMouse.py) / 260, 0, 0.45);
  }
  lastMouse = { px, py };
  if (state.phase !== 'aiming') return;
  if (!state.aim.charging && event.pointerType === 'mouse') aimAt(px, py);
  else if (state.aim.charging && event.pointerId === activePointer
      && state.aim.chargeSource === 'touch') aimAt(px, py);
});

function cancelCharge() {
  if (!state.aim.charging) return;
  state.aim.charging = false;
  state.aim.chargeSource = null;
  state.aim.power = 0;
  updateAimPreview();
  syncHud();
  hint('Charge cancelled. Aim again when ready.');
}

canvas.addEventListener('contextmenu', (event) => event.preventDefault());
// Right-click cancels a charge — including while the left button is held,
// which pointerdown alone cannot see (it fires once per pointer).
canvas.addEventListener('mousedown', (event) => {
  if (event.button === 2 && !state.paused) {
    cancelCharge();
    event.preventDefault();
  }
});

canvas.addEventListener('pointerdown', (event) => {
  audio.ensure();
  if (state.paused) return;
  if (event.pointerType === 'mouse' && event.button === 2) { // right-click cancels
    cancelCharge();
    event.preventDefault();
    return;
  }
  if (event.button !== 0) return;      // only the primary button / finger plays
  if (activePointer !== null) return;   // one pointer at a time
  if (state.phase === 'aiming' && !state.aim.charging) {
    state.aim.charging = true;
    state.aim.chargeSource = event.pointerType === 'touch' ? 'touch' : 'mouse';
    state.aim.power = 0;
    activePointer = event.pointerId;
    if (event.pointerType === 'touch') {
      const { px, py } = canvasPos(event);
      lastMouse = { px, py };
      aimAt(px, py);                   // the line starts under the finger
    }
  } else if (state.phase === 'sliding') {
    sweepHeld = true;
    activePointer = event.pointerId;
    lastMouse = canvasPos(event);
  }
  if (activePointer === event.pointerId) {
    try { canvas.setPointerCapture(event.pointerId); } catch { /* already gone */ }
  }
  // No preventDefault here: it would suppress the compatibility mouse
  // events the right-click cancel below listens for.
});

window.addEventListener('pointerup', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (activePointer !== null && event.pointerId !== activePointer) return;
  activePointer = null;
  if (state.paused) { cancelCharge(); sweepHeld = false; return; }
  if (state.phase === 'aiming' && state.aim.charging
      && (state.aim.chargeSource === 'mouse' || state.aim.chargeSource === 'touch')) {
    state.aim.charging = false;
    state.aim.chargeSource = null;
    const power = Math.max(state.aim.power, 0.04);
    deliver(state.turn, state.aim.angle, powerToSpeed(power), state.aim.spin);
  }
  sweepHeld = false;
});

// The system took the pointer away (call, gesture, palm): never throw.
window.addEventListener('pointercancel', (event) => {
  if (activePointer !== null && event.pointerId !== activePointer) return;
  activePointer = null;
  if (state.aim.chargeSource === 'mouse' || state.aim.chargeSource === 'touch') {
    cancelCharge();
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
  if (key === 'escape' && state.aim.charging && !state.paused) {
    cancelCharge();
    return;
  }
  if (key === 'p' || key === 'escape') return togglePause();
  if (key === 'm') return toggleMute();
  if (state.paused) return;
  if (key === ' ' && state.phase === 'aiming' && !state.aim.charging) {
    audio.ensure();
    state.aim.charging = true; state.aim.chargeSource = 'space'; state.aim.power = 0;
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
  if (state.paused) { cancelCharge(); sweepHeld = false; return; }
  if (state.phase === 'aiming' && state.aim.charging
      && state.aim.chargeSource === 'space') {
    state.aim.charging = false;
    state.aim.chargeSource = null;
    deliver(state.turn, state.aim.angle, powerToSpeed(Math.max(state.aim.power, 0.04)), state.aim.spin);
  }
  sweepHeld = false;
});

function togglePause() {
  if (state.phase === 'menu') return;
  if (!state.paused) cancelCharge();   // pausing drops any charge in hand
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
$('diffRookie').addEventListener('click', () => setDifficulty('rookie'));
$('diffClub').addEventListener('click', () => setDifficulty('club'));
$('diffPro').addEventListener('click', () => setDifficulty('pro'));
function setDifficulty(d) {
  state.difficulty = d;
  if (proAssistOff()) state.calledWeight = null;
  for (const [id, key] of [['diffRookie', 'rookie'], ['diffClub', 'club'], ['diffPro', 'pro']]) {
    $(id).setAttribute('aria-pressed', String(d === key));
  }
  syncHud();
  audio.click();
}
$('modeCpu').addEventListener('click', () => setMode('cpu'));
$('modeHotseat').addEventListener('click', () => setMode('hotseat'));
function setMode(m) {
  state.mode = m;
  $('modeCpu').setAttribute('aria-pressed', String(m === 'cpu'));
  $('modeHotseat').setAttribute('aria-pressed', String(m === 'hotseat'));
  $('hammerNote').textContent = m === 'hotseat'
    ? 'Ember (P1) starts with the hammer in end 1.'
    : 'You start with the hammer in end 1.';
  if (proAssistOff()) state.calledWeight = null;
  syncHud();
  audio.click();
}
$('ends4').addEventListener('click', () => setEnds(4));
$('ends2').addEventListener('click', () => setEnds(2));
function setEnds(n) {
  state.endsChoice = n;
  $('ends4').setAttribute('aria-pressed', String(n === 4));
  $('ends2').setAttribute('aria-pressed', String(n === 2));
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
let restartArmedUntil = 0;
$('restartBtn').addEventListener('click', () => {
  const now = performance.now();
  if (now > restartArmedUntil) {
    // First click only arms it, so a stray click never loses a match.
    restartArmedUntil = now + 3000;
    $('restartBtn').textContent = 'Restart? Sure?';
    setTimeout(() => {
      if (performance.now() >= restartArmedUntil) $('restartBtn').textContent = 'Restart';
    }, 3100);
    audio.click();
    return;
  }
  restartArmedUntil = 0;
  $('restartBtn').textContent = 'Restart';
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
  const now = performance.now();
  const trail = (x0, y0, n, bend = 0.2) => {
    for (let i = 0; i < n; i++) {
      state.brushTrails.push({
        x: x0 + i * 0.30, y: y0 + Math.sin(i / 4.2) * bend,
        angle: 0.08, born: now - i * 110,
      });
    }
  };

  if (kind === 'aim') {
    state.end = 2; state.endsTotal = 4; state.endsChoice = 4;
    state.score = { ember: 3, glacier: 2 };
    state.endScores = [{ ember: 2, glacier: 0 }];
    state.hammer = 'ember';
    state.thrown = { ember: 3, glacier: 3 };
    placeStone('glacier', SHEET.teeX - 3.15, -0.35, 0.4);   // guard
    placeStone('ember', SHEET.teeX - 2.75, 0.95, 2.2);
    placeStone('glacier', SHEET.teeX - 0.55, -0.75, 1.1);   // counting
    placeStone('ember', SHEET.teeX + 0.25, 0.55, 2.9);
    placeStone('glacier', SHEET.teeX + 1.15, -1.25, 0.2);
    placeStone('ember', SHEET.teeX - 1.35, 1.55, 1.8);
    trail(11.5, -0.2, 26);
    state.turn = 'ember';
    state.phase = 'aiming';
    state.aim.angle = -0.028;
    state.aim.spin = 0.62;
    state.aim.power = 0.42;
    state.calledWeight = 0.42;
    updateAimPreview();
    banner('Your stone — draw behind the guard',
      'EMBER 3 — 2 GLACIER · hammer: you');
  } else if (kind === 'slide') {
    state.end = 3; state.endsTotal = 4; state.endsChoice = 4;
    state.score = { ember: 3, glacier: 4 };
    state.endScores = [{ ember: 2, glacier: 0 }, { ember: 1, glacier: 4 }];
    state.hammer = 'ember';
    state.thrown = { ember: 4, glacier: 4 };
    placeStone('glacier', SHEET.teeX - 3.0, 0.55, 0.9);
    placeStone('ember', SHEET.teeX - 0.35, 0.85, 2.4);
    placeStone('glacier', SHEET.teeX + 0.45, -0.65, 1.3);
    placeStone('ember', SHEET.teeX + 1.35, 1.15, 0.1);
    trail(6.4, -0.95, 16, 0.22);
    state.turn = 'ember';
    const s = placeStone('ember', 10.6, -0.8, 0.9);
    s.vx = 2.9; s.vy = 0.2; s.spin = 0.62; s.delivered = true;
    state.slidingStone = s;
    state.phase = 'sliding';
    state.sweepEffort = 1;
    sweepHeld = true;
    banner('Sweep! Sweep! Sweep!', 'Brooms stretch the slide and hold the line');
  } else if (kind === 'house') {
    // Last stones of a crowded end: both colours packed around the button,
    // Ember counting two, Glacier to throw with the hammer.
    state.end = 4; state.endsTotal = 4; state.endsChoice = 4;
    state.score = { ember: 5, glacier: 4 };
    state.endScores = [{ ember: 2, glacier: 0 }, { ember: 1, glacier: 3 }, { ember: 2, glacier: 1 }];
    state.hammer = 'glacier';
    state.thrown = { ember: 6, glacier: 5 };
    placeStone('ember', SHEET.teeX - 0.18, -0.30, 1.4);     // shot stone
    placeStone('ember', SHEET.teeX + 0.42, 0.48, 2.8);      // second counter
    placeStone('glacier', SHEET.teeX - 0.95, 0.72, 0.6);
    placeStone('glacier', SHEET.teeX + 0.95, -0.85, 1.9);
    placeStone('ember', SHEET.teeX - 1.55, -1.05, 0.3);
    placeStone('glacier', SHEET.teeX - 2.9, -0.45, 2.1);    // guard
    placeStone('ember', SHEET.teeX - 2.45, 1.15, 1.2);
    placeStone('glacier', SHEET.teeX + 1.65, 0.95, 2.6);
    placeStone('ember', SHEET.teeX + 0.15, -1.65, 0.8);
    placeStone('glacier', SHEET.teeX - 1.25, 1.75, 1.6);
    placeStone('ember', SHEET.teeX + 2.05, -0.25, 2.3);
    trail(12.2, 0.35, 24, 0.18);
    state.turn = 'glacier';
    state.phase = 'aiAim';
    state.aiTimer = 9999;               // hold the scene for the camera
    state.aiShot = { angle: -0.01, speed: 5.6, spin: 0.4, call: 'Takeout!' };
    state.aim.angle = -0.01;
    state.aim.spin = 0.4;
    state.aim.power = 0.6;
    updateAimPreview();
    banner('Final end — Glacier calls: Takeout!',
      'EMBER counting 2 · hammer: Glacier');
  } else if (kind === 'score') {
    state.end = 2; state.endsTotal = 4; state.endsChoice = 4;
    state.thrown = { ember: 6, glacier: 6 };
    placeStone('glacier', SHEET.teeX - 3.15, -0.35, 0.4);
    placeStone('ember', SHEET.teeX - 2.75, 0.95, 2.2);
    placeStone('glacier', SHEET.teeX - 0.55, -0.75, 1.1);
    placeStone('ember', SHEET.teeX + 0.25, 0.55, 2.9);
    placeStone('glacier', SHEET.teeX + 1.15, -1.25, 0.2);
    placeStone('ember', SHEET.teeX - 1.35, 1.55, 1.8);
    placeStone('ember', SHEET.teeX - 0.15, -0.28, 1.4);
    placeStone('glacier', SHEET.teeX + 0.75, 1.15, 0.7);
    trail(11.5, -0.2, 26);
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
else { syncHud(); syncRecordLine(); }
requestAnimationFrame(frame);

// Test/debug hook: lets a headless browser play a full match and verify
// scoring, hammer rotation and the end flow without a human at the mouse.
window.__buttonlight = {
  state,
  startMatch,
  throwPlayer(angle = 0, power = 0.55, spin = 0.5) {
    if (state.phase !== 'aiming') return false;
    deliver(state.turn, angle, powerToSpeed(power), spin);
    return true;
  },
  placeStone(team, x, y) { return placeStone(team, x, y); },
  setMode, setEnds, setDifficulty,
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
