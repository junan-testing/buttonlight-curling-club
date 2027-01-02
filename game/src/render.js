// Canvas rendering: a top-down club sheet at night — pebbled ice with a
// cold sheen, painted house rings, granite stones with coloured handles,
// polished brush trails where the brooms have worked, and drifting
// ice-dust. Everything is drawn, nothing is loaded.

import { SHEET, TEAMS } from './config.js';
import { speedOf, clamp } from './physics.js';

export const VIEW = { w: 1280, h: 600 };
const MARGIN_X = 46;
const SCALE = (VIEW.w - MARGIN_X * 2) / SHEET.length;
const CY = VIEW.h / 2 + 6;

export function toPx(x, y) {
  return { px: MARGIN_X + x * SCALE, py: CY + y * SCALE };
}
export function toWorld(px, py) {
  return { x: (px - MARGIN_X) / SCALE, y: (py - CY) / SCALE };
}

// Pre-rendered pebbled-ice texture, tiled over the sheet.
let pebbleTile = null;
function makePebbleTile() {
  const c = document.createElement('canvas');
  c.width = c.height = 220;
  const g = c.getContext('2d');
  g.fillStyle = '#b7d0e2';
  g.fillRect(0, 0, 220, 220);
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * 220, y = rnd() * 220, r = 0.6 + rnd() * 1.7;
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.5)' : 'rgba(110,150,180,.38)';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 130; i++) { // faint skate scratches
    const x = rnd() * 220, y = rnd() * 220, a = rnd() * Math.PI;
    g.strokeStyle = 'rgba(255,255,255,.16)';
    g.beginPath(); g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26); g.stroke();
  }
  return c;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function drawSheet(g, state, now) {
  const { w, h } = VIEW;
  // Arena darkness around the sheet.
  const bg = g.createRadialGradient(w / 2, h / 2, 120, w / 2, h / 2, 820);
  bg.addColorStop(0, '#16283a');
  bg.addColorStop(0.65, '#0d1a29');
  bg.addColorStop(1, '#060d16');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  // Crowd silhouettes in the dark stands above and below the sheet.
  g.save();
  let crowdSeed = 987654;
  const crowdRnd = () => (crowdSeed = (crowdSeed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (const bandY of [26, h - 30]) {
    for (let i = 0; i < 150; i++) {
      const x = crowdRnd() * w;
      const y = bandY + (crowdRnd() - 0.5) * 30;
      const r = 5 + crowdRnd() * 5;
      g.fillStyle = `rgba(${18 + crowdRnd() * 14},${32 + crowdRnd() * 16},${48 + crowdRnd() * 18},.55)`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(x, y + r + 5, r * 1.25, r * 0.8, 0, 0, Math.PI * 2); g.fill();
    }
  }
  g.restore();

  const top = toPx(0, -SHEET.halfWidth - 0.55);
  const bot = toPx(SHEET.length, SHEET.halfWidth + 0.55);
  const sheetW = bot.px - top.px, sheetH = bot.py - top.py;

  // Boards and the ice slab.
  g.save();
  g.shadowColor = 'rgba(0,0,0,.65)';
  g.shadowBlur = 34; g.shadowOffsetY = 14;
  roundRect(g, top.px - 10, top.py - 10, sheetW + 20, sheetH + 20, 18);
  g.fillStyle = '#1c3c54';
  g.fill();
  g.restore();
  roundRect(g, top.px, top.py, sheetW, sheetH, 12);
  g.save(); g.clip();
  if (!pebbleTile) pebbleTile = makePebbleTile();
  g.fillStyle = g.createPattern(pebbleTile, 'repeat');
  g.fillRect(top.px, top.py, sheetW, sheetH);
  const sheen = g.createLinearGradient(top.px, top.py, bot.px, bot.py);
  sheen.addColorStop(0, 'rgba(170,212,240,.22)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,.05)');
  sheen.addColorStop(0.72, 'rgba(120,175,218,.14)');
  sheen.addColorStop(1, 'rgba(255,255,255,.10)');
  g.fillStyle = sheen;
  g.fillRect(top.px, top.py, sheetW, sheetH);
  // Cold blue falloff toward the sheet edges, so the ice reads deep at
  // the boards and bright down the middle where the stones run.
  const edge = g.createLinearGradient(0, top.py, 0, bot.py);
  edge.addColorStop(0, 'rgba(46,96,138,.30)');
  edge.addColorStop(0.22, 'rgba(46,96,138,0)');
  edge.addColorStop(0.78, 'rgba(46,96,138,0)');
  edge.addColorStop(1, 'rgba(46,96,138,.30)');
  g.fillStyle = edge;
  g.fillRect(top.px, top.py, sheetW, sheetH);
  roundRect(g, top.px + 1.5, top.py + 1.5, sheetW - 3, sheetH - 3, 11);
  g.strokeStyle = 'rgba(26,64,94,.65)';
  g.lineWidth = 3;
  g.stroke();

  // Club name ghosted into the ice, the way rinks paint it under the surface.
  g.save();
  g.translate(toPx(8.6, -1.62).px, toPx(0, -1.62).py);
  g.font = '700 34px Georgia, "Times New Roman", serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(30,72,104,.11)';
  g.fillText('B U T T O N L I G H T', 0, -4);
  g.font = '600 13px Georgia, serif';
  g.fillStyle = 'rgba(30,72,104,.13)';
  g.fillText('· C U R L I N G   C L U B ·', 0, 24);
  g.restore();

  // Warm pools of arena light down the sheet, so the long delivery end
  // reads as a lit club rink rather than empty ice.
  for (const lx of [3.4, 6.8, 10.4, 13.8]) {
    const p = toPx(lx, 0);
    const pool = g.createRadialGradient(p.px, p.py, 10, p.px, p.py, 190);
    pool.addColorStop(0, 'rgba(250,199,44,.18)');
    pool.addColorStop(0.6, 'rgba(250,214,120,.08)');
    pool.addColorStop(1, 'rgba(250,199,44,0)');
    g.fillStyle = pool;
    g.beginPath(); g.ellipse(p.px, p.py, 200, 150, 0, 0, Math.PI * 2); g.fill();
  }
  // Club crest painted under the ice near the hack.
  {
    const p = toPx(5.2, -2.05);
    g.save();
    g.translate(p.px, p.py);
    g.strokeStyle = 'rgba(30,72,104,.55)'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, 40, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(0, 0, 31, 0, Math.PI * 2); g.stroke();
    g.font = '700 30px Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(30,72,104,.58)';
    g.fillText('B', 0, 1);
    g.font = '600 9px Georgia, serif';
    g.fillText('EST. TONIGHT', 0, 52);
    g.restore();
    const q = toPx(5.2, 2.05);
    g.save();
    g.translate(q.px, q.py);
    g.strokeStyle = 'rgba(30,72,104,.34)'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, 40, 0, Math.PI * 2); g.stroke();
    g.font = '700 17px Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(30,72,104,.38)';
    g.fillText('⚒', 0, 1);
    g.restore();
  }

  const line = (x1, y1, x2, y2, style, width = 2) => {
    const a = toPx(x1, y1), b = toPx(x2, y2);
    g.strokeStyle = style; g.lineWidth = width;
    g.beginPath(); g.moveTo(a.px, a.py); g.lineTo(b.px, b.py); g.stroke();
  };
  // Painted lane guides under the ice down the delivery half, so the
  // long slide reads as a measured club sheet, not empty ice.
  for (const ly of [-1.55, 1.55]) {
    line(1.2, ly, SHEET.hogX - 0.4, ly, 'rgba(52,102,140,.30)', 2);
  }
  for (let tx = 3; tx < SHEET.hogX; tx += 2) {
    line(tx, -0.28, tx, 0.28, 'rgba(52,102,140,.40)', 2);
  }
  // Centre line, side lines, hog lines, back line, tee line.
  line(0.4, 0, SHEET.length - 0.4, 0, 'rgba(52,102,140,.45)', 2);
  line(0.4, -SHEET.halfWidth, SHEET.length - 0.4, -SHEET.halfWidth, 'rgba(26,64,94,.75)', 3.5);
  line(0.4, SHEET.halfWidth, SHEET.length - 0.4, SHEET.halfWidth, 'rgba(26,64,94,.75)', 3.5);
  for (const hx of [SHEET.hogX]) {
    const a = toPx(hx, -SHEET.halfWidth), b = toPx(hx, SHEET.halfWidth);
    g.fillStyle = 'rgba(197,48,49,.20)';
    g.fillRect(a.px - 5, a.py, 10, b.py - a.py);
    line(hx, -SHEET.halfWidth, hx, SHEET.halfWidth, 'rgba(197,48,49,.75)', 3);
  }
  line(SHEET.backX, -SHEET.halfWidth, SHEET.backX, SHEET.halfWidth, 'rgba(38,84,116,.6)', 3);
  line(SHEET.teeX, -SHEET.halfWidth, SHEET.teeX, SHEET.halfWidth, 'rgba(38,84,116,.35)', 2);

  // The house: blue, white, red rings and the button.
  const tee = toPx(SHEET.teeX, 0);
  const rings = [
    [SHEET.houseR, '#1d5da6'], [SHEET.houseR * 0.72, '#f7fafc'],
    [SHEET.houseR * 0.44, '#d42427'], [SHEET.houseR * 0.16, '#f7fafc'],
  ];
  for (const [r, colour] of rings) {
    g.beginPath();
    g.arc(tee.px, tee.py, r * SCALE, 0, Math.PI * 2);
    g.fillStyle = colour;
    g.globalAlpha = 0.96;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(14,40,64,.55)';
    g.lineWidth = 2;
    g.stroke();
  }
  g.beginPath();
  g.arc(tee.px, tee.py, 4, 0, Math.PI * 2);
  g.fillStyle = '#173a52'; g.fill();
  // The buttonlight itself: a warm halo over the house.
  const halo = g.createRadialGradient(tee.px, tee.py, 8, tee.px, tee.py, SHEET.houseR * SCALE * 1.45);
  halo.addColorStop(0, 'rgba(250,199,44,.16)');
  halo.addColorStop(0.55, 'rgba(250,199,44,.07)');
  halo.addColorStop(1, 'rgba(250,199,44,0)');
  g.fillStyle = halo;
  g.beginPath();
  g.arc(tee.px, tee.py, SHEET.houseR * SCALE * 1.45, 0, Math.PI * 2);
  g.fill();

  // Hack: the foothold the delivery starts from.
  const hack = toPx(SHEET.hackX, 0);
  g.fillStyle = '#33566e';
  roundRect(g, hack.px - 26, hack.py - 7, 22, 14, 4); g.fill();
  g.fillStyle = 'rgba(255,255,255,.25)';
  g.fillRect(hack.px - 26, hack.py - 7, 22, 3);

  // Polished brush trail of the latest delivery: one swept band about a
  // stone-and-a-fifth wide, drawn under the stones. A single translucent
  // stroke (not stacked stamps) so it reads as polished ice, not scratches.
  if (state.brushTrails.length > 1) {
    const pts = state.brushTrails.map((t) => ({ ...toPx(t.x, t.y), angle: t.angle, born: t.born }));
    const bandW = SHEET.stoneR * 2 * SCALE * 1.2;
    g.save();
    g.lineCap = 'round'; g.lineJoin = 'round';
    // One stroke for the whole band: alpha stays a true 0.22 instead of
    // stacking up where segments overlap.
    const newestAge = (now - pts[pts.length - 1].born) / 9000;
    if (newestAge <= 1) {
      g.strokeStyle = `rgba(255,255,255,${0.22 * (1 - newestAge * 0.4)})`;
      g.lineWidth = bandW;
      g.beginPath();
      pts.forEach((p, i) => { if (i === 0) g.moveTo(p.px, p.py); else g.lineTo(p.px, p.py); });
      g.stroke();
    }
    // Defined edges so the band is unmistakable even in a still frame.
    for (const side of [-1, 1]) {
      g.strokeStyle = 'rgba(255,255,255,.30)';
      g.lineWidth = 1.6;
      g.beginPath();
      pts.forEach((p, i) => {
        const ex = p.px - Math.sin(p.angle) * side * bandW / 2;
        const ey = p.py + Math.cos(p.angle) * side * bandW / 2;
        if (i === 0) g.moveTo(ex, ey); else g.lineTo(ex, ey);
      });
      g.stroke();
    }
    g.restore();
  }

  // Dashed sight-line from the button to the stone currently counting.
  if (state.countingStone && !state.countingStone.removed) {
    const p = toPx(state.countingStone.x, state.countingStone.y);
    g.save();
    g.setLineDash([7, 5]);
    g.strokeStyle = 'rgba(90,58,0,.85)';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(tee.px, tee.py); g.lineTo(p.px, p.py); g.stroke();
    g.strokeStyle = 'rgba(250,199,44,.98)';
    g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(tee.px, tee.py); g.lineTo(p.px, p.py); g.stroke();
    g.restore();
  }
  g.restore(); // un-clip ice

  // Sheet labels.
  g.font = '700 12.5px system-ui, sans-serif';
  g.fillStyle = 'rgba(214,236,250,.9)';
  g.textAlign = 'center';
  const hog = toPx(SHEET.hogX, -SHEET.halfWidth);
  g.fillText('HOG LINE', hog.px, hog.py - 16);
  g.fillText('BACK LINE', toPx(SHEET.backX, -SHEET.halfWidth).px, hog.py - 16);
  g.fillText('THE HOUSE', tee.px, toPx(0, SHEET.halfWidth).py + 26);
}

export function drawAim(g, state) {
  if (!state.aim || !state.aim.path || state.aim.path.length < 2) return;
  const path = state.aim.path;
  // Pro skip, full assist off: the line is drawn for the first 60% of the
  // slide distance and fades out, no resting ghost — reading the rest of the
  // weight is the player's job. Rookie/Club (and hot-seat) keep the full
  // predicted slide and ghost.
  const proAssist = state.mode === 'cpu' && state.difficulty === 'pro' && state.phase === 'aiming';
  // Pro: truncate by arc length, so the line really covers ~60% of the
  // slide distance (path points bunch up as the stone slows).
  let shownPath = path;
  if (proAssist) {
    const seg = [0];
    for (let i = 1; i < path.length; i++) {
      seg.push(seg[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    }
    const cut = seg[seg.length - 1] * 0.6;
    shownPath = [path[0]];
    for (let i = 1; i < path.length; i++) {
      if (seg[i] <= cut) { shownPath.push(path[i]); continue; }
      const f = (cut - seg[i - 1]) / Math.max(1e-9, seg[i] - seg[i - 1]);
      shownPath.push({
        x: path[i - 1].x + (path[i].x - path[i - 1].x) * f,
        y: path[i - 1].y + (path[i].y - path[i - 1].y) * f,
      });
      break;
    }
    if (shownPath.length < 2) shownPath = path.slice(0, 2);
  }
  const shown = shownPath.length;
  for (let i = 1; i < shown; i++) {
    const a = toPx(shownPath[i - 1].x, shownPath[i - 1].y);
    const b = toPx(shownPath[i].x, shownPath[i].y);
    const t = i / shown;
    g.strokeStyle = `rgba(16,74,105,${proAssist ? 0.9 - t * 0.75 : 0.9 - t * 0.35})`;
    g.lineWidth = 4.2 - t * 1.6;
    g.setLineDash([1, 11]);
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(a.px, a.py); g.lineTo(b.px, b.py); g.stroke();
  }
  g.setLineDash([]);
  if (!proAssist) {
    // Ghost stone where it would come to rest (or first make contact).
    const end = path[path.length - 1];
    const p = toPx(end.x, end.y);
    const r = SHEET.stoneR * SCALE;
    g.beginPath(); g.arc(p.px, p.py, r, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(10,58,86,.98)'; g.lineWidth = 3.6;
    g.setLineDash([5, 5]); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.arc(p.px, p.py, 3, 0, Math.PI * 2);
    g.fillStyle = '#104a69'; g.fill();
  }
  // Curl arrow beside the hack stone: an arc with a head, bending the
  // way the stone will bend.
  const spin = state.aim.spin;
  if (Math.abs(spin) > 0.05) {
    const hack = toPx(SHEET.hackX, 0);
    const dir = spin > 0 ? 1 : -1;
    g.save();
    g.translate(hack.px + 6, hack.py - 52);
    g.strokeStyle = dir > 0 ? '#e4572e' : '#1d7fa8';
    g.fillStyle = g.strokeStyle;
    g.lineWidth = 3.4; g.lineCap = 'round';
    g.beginPath();
    g.arc(0, 0, 16, -Math.PI * 0.85, Math.PI * 0.35, dir < 0);
    g.stroke();
    const headA = dir > 0 ? Math.PI * 0.35 : -Math.PI * 0.85;
    const hx = Math.cos(headA) * 16, hy = Math.sin(headA) * 16;
    const tangent = headA + dir * Math.PI / 2;
    g.beginPath();
    g.moveTo(hx + Math.cos(tangent) * 9, hy + Math.sin(tangent) * 9);
    g.lineTo(hx + Math.cos(tangent + 2.5) * 8, hy + Math.sin(tangent + 2.5) * 8);
    g.lineTo(hx + Math.cos(tangent - 2.5) * 8, hy + Math.sin(tangent - 2.5) * 8);
    g.closePath(); g.fill();
    g.font = '700 11px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('CURL', 0, -24);
    g.restore();
  }
}

export function drawStone(g, s, opts = {}) {
  const { px, py } = toPx(s.x, s.y);
  const r = SHEET.stoneR * SCALE;
  const team = TEAMS[s.team];

  // Contact shadow, offset like arena light from the upper left.
  g.beginPath();
  g.ellipse(px + 6, py + 9, r * 1.02, r * 0.86, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(8,26,42,.46)';
  g.fill();

  if (opts.highlight) {
    g.beginPath(); g.arc(px, py, r + 7 + Math.sin(opts.now / 240) * 2, 0, Math.PI * 2);
    g.strokeStyle = team.glow; g.lineWidth = 4; g.stroke();
  }
  if (opts.counting) {
    // Gold pulse on the stones currently counting.
    const pulse = 0.65 + 0.35 * Math.sin(opts.now / 380);
    g.beginPath(); g.arc(px, py, r + 5, 0, Math.PI * 2);
    g.strokeStyle = `rgba(250,199,44,${pulse})`; g.lineWidth = 3.5; g.stroke();
  }

  // Granite body with a running band and speckles that turn with the stone.
  const body = g.createRadialGradient(px - r * 0.38, py - r * 0.42, r * 0.15, px, py, r);
  body.addColorStop(0, '#f2f5f7');
  body.addColorStop(0.55, '#c3ced6');
  body.addColorStop(0.85, '#8299a9');
  body.addColorStop(1, '#58707f');
  g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2);
  g.fillStyle = body; g.fill();
  g.strokeStyle = 'rgba(28,46,62,.8)'; g.lineWidth = 1.8; g.stroke();
  // Team colour band around the granite, readable at a glance.
  g.beginPath(); g.arc(px, py, r - 3, 0, Math.PI * 2);
  g.strokeStyle = team.handle; g.lineWidth = 4.6; g.stroke();

  g.save();
  g.beginPath(); g.arc(px, py, r - 1, 0, Math.PI * 2); g.clip();
  g.translate(px, py); g.rotate(s.angle);
  let seed = s.id * 7919;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * (r - 3);
    g.fillStyle = rnd() > 0.5 ? 'rgba(70,90,108,.35)' : 'rgba(255,255,255,.4)';
    g.beginPath();
    g.arc(Math.cos(a) * d, Math.sin(a) * d, 0.8 + rnd() * 1.5, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // Coloured handle: a bar across the top on two posts.
  g.save();
  g.translate(px, py); g.rotate(s.angle);
  g.fillStyle = team.handleDark;
  roundRect(g, -r * 0.62, -r * 0.20, r * 1.24, r * 0.40, r * 0.18);
  g.fill();
  const handleGrad = g.createLinearGradient(0, -r * 0.2, 0, r * 0.2);
  handleGrad.addColorStop(0, team.handle);
  handleGrad.addColorStop(1, team.handleDark);
  g.fillStyle = handleGrad;
  roundRect(g, -r * 0.62, -r * 0.24, r * 1.24, r * 0.34, r * 0.16);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.35)';
  roundRect(g, -r * 0.55, -r * 0.22, r * 1.1, r * 0.1, r * 0.05);
  g.fill();
  g.restore();

  // Speed streaks behind a fast stone.
  const speed = speedOf(s);
  if (speed > 2.4) {
    const ux = s.vx / speed, uy = s.vy / speed;
    g.strokeStyle = `rgba(255,255,255,${clamp((speed - 2.4) / 9, 0, 0.5)})`;
    g.lineWidth = 2.4; g.lineCap = 'round';
    for (const off of [-0.5, 0, 0.5]) {
      const sx = px - ux * r - uy * off * r;
      const sy = py - uy * r + ux * off * r;
      g.beginPath(); g.moveTo(sx, sy);
      g.lineTo(sx - ux * speed * 7, sy - uy * speed * 7); g.stroke();
    }
  }
}

/** Two brooms working ahead of the sliding stone. */
export function drawBrooms(g, state, now) {
  const s = state.slidingStone;
  if (!s || s.removed || state.sweepEffort <= 0.03) return;
  const speed = speedOf(s);
  if (speed < 0.15) return;
  const ux = s.vx / speed, uy = s.vy / speed;
  const travel = Math.atan2(uy, ux);
  for (const side of [-1, 1]) {
    // Two sweepers side by side, heads parallel and clearly separated,
    // scrubbing in the same rhythm. Local frame: +x is travel, +y lateral.
    const scrub = Math.sin(now / 55) * 0.10;
    const bx = s.x + ux * 0.95 + -uy * (side * 0.54 + scrub);
    const by = s.y + uy * 0.95 + ux * (side * 0.54 + scrub);
    const p = toPx(bx, by);
    g.save();
    g.translate(p.px, p.py);
    g.rotate(travel + Math.sin(now / 55) * 0.10);
    // Soft shadow under the head.
    g.fillStyle = 'rgba(20,40,58,.25)';
    g.beginPath(); g.ellipse(2, 4, 12, 26, 0, 0, Math.PI * 2); g.fill();
    // Metal handle angling back and outward from the head.
    g.lineCap = 'round';
    g.strokeStyle = '#7e97a8'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(-2, side * 4); g.lineTo(-54, side * 36); g.stroke();
    g.strokeStyle = '#c7d8e2'; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(-2, side * 4); g.lineTo(-54, side * 36); g.stroke();
    // Brush head across the line of travel, pale pad on its leading edge.
    const head = g.createLinearGradient(0, -24, 0, 24);
    head.addColorStop(0, '#31495e'); head.addColorStop(0.5, '#1e3245'); head.addColorStop(1, '#31495e');
    g.fillStyle = head;
    roundRect(g, -8, -24, 16, 48, 6); g.fill();
    g.strokeStyle = 'rgba(170,205,230,.9)'; g.lineWidth = 1.8; g.stroke();
    g.fillStyle = 'rgba(244,250,253,.96)';
    roundRect(g, 3, -21, 5, 42, 2.5); g.fill();
    g.restore();
  }
}

export function drawParticles(g, state) {
  for (const p of state.particles) {
    const pos = toPx(p.x, p.y);
    g.globalAlpha = clamp(p.life, 0, 1) * 0.85;
    g.fillStyle = p.colour;
    g.beginPath();
    g.arc(pos.px, pos.py, p.size, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

/** A soft vignette plus falling ice-dust for arena atmosphere. */
export function drawAtmosphere(g, now) {
  const { w, h } = VIEW;
  g.save();
  let seed = 4242;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  g.fillStyle = 'rgba(220,240,255,.5)';
  for (let i = 0; i < 70; i++) {
    const x = (rnd() * w + now * 0.008 * (0.4 + rnd())) % w;
    const y = (rnd() * h + Math.sin(now / 1600 + i) * 9 + h) % h;
    g.globalAlpha = 0.10 + rnd() * 0.22;
    g.beginPath(); g.arc(x, y, 0.8 + rnd() * 1.6, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  const vig = g.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, w * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,8,15,.5)');
  g.fillStyle = vig;
  g.fillRect(0, 0, w, h);
}
