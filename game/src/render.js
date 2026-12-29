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
  g.fillStyle = '#c9dde9';
  g.fillRect(0, 0, 220, 220);
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * 220, y = rnd() * 220, r = 0.6 + rnd() * 1.7;
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.5)' : 'rgba(150,180,200,.28)';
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

  const top = toPx(0, -SHEET.halfWidth - 0.55);
  const bot = toPx(SHEET.length, SHEET.halfWidth + 0.55);
  const sheetW = bot.px - top.px, sheetH = bot.py - top.py;

  // Boards and the ice slab.
  g.save();
  g.shadowColor = 'rgba(0,0,0,.65)';
  g.shadowBlur = 34; g.shadowOffsetY = 14;
  roundRect(g, top.px - 10, top.py - 10, sheetW + 20, sheetH + 20, 18);
  g.fillStyle = '#274b63';
  g.fill();
  g.restore();
  roundRect(g, top.px, top.py, sheetW, sheetH, 12);
  g.save(); g.clip();
  if (!pebbleTile) pebbleTile = makePebbleTile();
  g.fillStyle = g.createPattern(pebbleTile, 'repeat');
  g.fillRect(top.px, top.py, sheetW, sheetH);
  const sheen = g.createLinearGradient(top.px, top.py, bot.px, bot.py);
  sheen.addColorStop(0, 'rgba(190,225,245,.34)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,.05)');
  sheen.addColorStop(0.72, 'rgba(140,190,225,.20)');
  sheen.addColorStop(1, 'rgba(255,255,255,.10)');
  g.fillStyle = sheen;
  g.fillRect(top.px, top.py, sheetW, sheetH);

  // Club name ghosted into the ice, the way rinks paint it under the surface.
  g.save();
  g.translate(toPx(8.4, 0).px, CY);
  g.font = '700 44px Georgia, "Times New Roman", serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(38,84,116,.13)';
  g.fillText('B U T T O N L I G H T', 0, -4);
  g.font = '600 15px Georgia, serif';
  g.fillStyle = 'rgba(38,84,116,.16)';
  g.fillText('· C U R L I N G   C L U B ·', 0, 30);
  g.restore();

  const line = (x1, y1, x2, y2, style, width = 2) => {
    const a = toPx(x1, y1), b = toPx(x2, y2);
    g.strokeStyle = style; g.lineWidth = width;
    g.beginPath(); g.moveTo(a.px, a.py); g.lineTo(b.px, b.py); g.stroke();
  };
  // Centre line, side lines, hog lines, back line, tee line.
  line(0.4, 0, SHEET.length - 0.4, 0, 'rgba(70,120,155,.35)', 2);
  line(0.4, -SHEET.halfWidth, SHEET.length - 0.4, -SHEET.halfWidth, 'rgba(38,84,116,.55)', 3);
  line(0.4, SHEET.halfWidth, SHEET.length - 0.4, SHEET.halfWidth, 'rgba(38,84,116,.55)', 3);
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
    [SHEET.houseR, '#2e6da4'], [SHEET.houseR * 0.72, '#f4f8fa'],
    [SHEET.houseR * 0.44, '#c53031'], [SHEET.houseR * 0.16, '#f4f8fa'],
  ];
  for (const [r, colour] of rings) {
    g.beginPath();
    g.arc(tee.px, tee.py, r * SCALE, 0, Math.PI * 2);
    g.fillStyle = colour;
    g.globalAlpha = 0.88;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(20,50,75,.35)';
    g.lineWidth = 1.5;
    g.stroke();
  }
  g.beginPath();
  g.arc(tee.px, tee.py, 4, 0, Math.PI * 2);
  g.fillStyle = '#173a52'; g.fill();

  // Hack: the foothold the delivery starts from.
  const hack = toPx(SHEET.hackX, 0);
  g.fillStyle = '#33566e';
  roundRect(g, hack.px - 26, hack.py - 7, 22, 14, 4); g.fill();
  g.fillStyle = 'rgba(255,255,255,.25)';
  g.fillRect(hack.px - 26, hack.py - 7, 22, 3);

  // Polished brush trails: where brooms worked, the ice shines.
  for (const t of state.brushTrails) {
    const age = (now - t.born) / 9000;
    if (age > 1) continue;
    const p = toPx(t.x, t.y);
    const grad = g.createRadialGradient(p.px, p.py, 2, p.px, p.py, 34);
    grad.addColorStop(0, `rgba(255,255,255,${0.34 * (1 - age)})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(p.px, p.py, 32, 14, t.angle, 0, Math.PI * 2);
    g.fill();
  }
  g.restore(); // un-clip ice

  // Sheet labels.
  g.font = '600 11px system-ui, sans-serif';
  g.fillStyle = 'rgba(190,220,240,.55)';
  g.textAlign = 'center';
  const hog = toPx(SHEET.hogX, -SHEET.halfWidth);
  g.fillText('HOG LINE', hog.px, hog.py - 16);
  g.fillText('BACK LINE', toPx(SHEET.backX, -SHEET.halfWidth).px, hog.py - 16);
  g.fillText('THE HOUSE', tee.px, toPx(0, SHEET.halfWidth).py + 26);
}

export function drawAim(g, state) {
  if (!state.aim || !state.aim.path || state.aim.path.length < 2) return;
  const path = state.aim.path;
  // Predicted slide: dotted line that fades as the stone would slow.
  for (let i = 1; i < path.length; i++) {
    const a = toPx(path[i - 1].x, path[i - 1].y);
    const b = toPx(path[i].x, path[i].y);
    const t = i / path.length;
    g.strokeStyle = `rgba(16,74,105,${0.9 - t * 0.35})`;
    g.lineWidth = 4.2 - t * 1.6;
    g.setLineDash([1, 11]);
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(a.px, a.py); g.lineTo(b.px, b.py); g.stroke();
  }
  g.setLineDash([]);
  // Ghost stone where it would come to rest (or first make contact).
  const end = path[path.length - 1];
  const p = toPx(end.x, end.y);
  const r = SHEET.stoneR * SCALE;
  g.beginPath(); g.arc(p.px, p.py, r, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(16,74,105,.95)'; g.lineWidth = 3;
  g.setLineDash([5, 5]); g.stroke(); g.setLineDash([]);
  g.beginPath(); g.arc(p.px, p.py, 3, 0, Math.PI * 2);
  g.fillStyle = '#104a69'; g.fill();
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
  g.ellipse(px + 5, py + 8, r * 0.98, r * 0.82, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(10,30,48,.34)';
  g.fill();

  if (opts.highlight) {
    g.beginPath(); g.arc(px, py, r + 7 + Math.sin(opts.now / 240) * 2, 0, Math.PI * 2);
    g.strokeStyle = team.glow; g.lineWidth = 4; g.stroke();
  }
  if (s.scored) {
    g.beginPath(); g.arc(px, py, r + 5, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(250,199,44,.95)'; g.lineWidth = 3.5; g.stroke();
  }

  // Granite body with a running band and speckles that turn with the stone.
  const body = g.createRadialGradient(px - r * 0.38, py - r * 0.42, r * 0.15, px, py, r);
  body.addColorStop(0, '#f2f5f7');
  body.addColorStop(0.55, '#c3ced6');
  body.addColorStop(0.85, '#8fa2af');
  body.addColorStop(1, '#6d8291');
  g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2);
  g.fillStyle = body; g.fill();
  g.strokeStyle = 'rgba(40,60,78,.55)'; g.lineWidth = 1.4; g.stroke();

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
  if (!s || state.sweepEffort <= 0.03) return;
  const speed = speedOf(s);
  if (speed < 0.15) return;
  const ux = s.vx / speed, uy = s.vy / speed;
  for (const side of [-1, 1]) {
    const wobble = Math.sin(now / 55 + side * 2.1) * 0.16;
    const bx = s.x + ux * 0.85 + -uy * (side * 0.42 + wobble);
    const by = s.y + uy * 0.85 + ux * (side * 0.42 + wobble);
    const p = toPx(bx, by);
    const angle = Math.atan2(uy, ux);
    g.save();
    g.translate(p.px, p.py);
    g.rotate(angle + Math.PI / 2 + Math.sin(now / 55 + side) * 0.35);
    // Brush head with bristles, and a handle trailing back.
    g.fillStyle = 'rgba(20,40,58,.28)';
    g.beginPath(); g.ellipse(3, 5, 20, 8, 0, 0, Math.PI * 2); g.fill();
    const head = g.createLinearGradient(-20, 0, 20, 0);
    head.addColorStop(0, '#c98f3d'); head.addColorStop(0.5, '#e8b45c'); head.addColorStop(1, '#b57e2e');
    g.fillStyle = head;
    roundRect(g, -27, -8, 54, 16, 6); g.fill();
    g.strokeStyle = 'rgba(90,55,15,.9)'; g.lineWidth = 2; g.stroke();
    g.strokeStyle = 'rgba(120,80,30,.8)'; g.lineWidth = 1.6;
    for (let i = -24; i <= 24; i += 5) {
      g.beginPath(); g.moveTo(i, 7); g.lineTo(i + 2, 15); g.stroke();
    }
    g.strokeStyle = '#7a5a34'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, -4); g.lineTo(-side * 16, -52); g.stroke();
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
