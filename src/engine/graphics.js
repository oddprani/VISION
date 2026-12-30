// Original procedural scenes. Each draws a full-bleed frame at (w,h) for time t. No external assets.
import { clamp, EASE, rgba, mix, rng, lerp } from './util.js';
const E = (t, a, d, e = 'out') => Math.max(0, EASE[e](clamp((t - a) / d, 0, 1)));
const grad = (c, x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, v]) => g.addColorStop(o, v)); return g; };
const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2))); };

function windows(c, x, y, w, h, cols, rows, on, off, R, t) {
  const gw = w / cols, gh = h / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const k = R(); c.fillStyle = k > .55 ? rgba(on, .55 + .35 * Math.sin(t * .8 + k * 40) ** 2) : off;
    c.fillRect(x + gw * (i + .24), y + gh * (j + .24), gw * .52, gh * .5);
  }
}
function tower(c, x, base, w, h, o, R, t, grow = 1) {
  h *= grow; if (h < 2) return;
  const y = base - h;
  c.fillStyle = grad(c, x, 0, x + w, 0, [[0, o.a], [1, o.b]]); c.fillRect(x, y, w, h);
  c.fillStyle = rgba('#000000', .16); c.fillRect(x + w * .8, y, w * .2, h);
  const cols = Math.max(2, Math.round(w / 34)), rows = Math.max(2, Math.round(h / 52));
  windows(c, x + w * .06, y + 14, w * .72, h - 24, cols, rows, o.lit, rgba('#ffffff', .07), R, t);
  c.fillStyle = o.a; c.fillRect(x + w * .3, y - 12 * grow, w * .28, 12 * grow);
}
function tree(c, x, y, s, col, t) {
  const sway = Math.sin(t * 1.4 + x) * s * .03;
  c.fillStyle = mix(col, '#2b1a0c', .6); c.fillRect(x - s * .05, y - s * .5, s * .1, s * .5);
  [[0, -.86, .36], [-.24, -.64, .28], [.24, -.66, .28]].forEach(([a, b, r], i) => { c.fillStyle = mix(col, '#ffffff', i * .05); c.beginPath(); c.arc(x + a * s + sway, y + b * s, r * s, 0, 7); c.fill(); });
}
function skyline(c, w, h, t, p) {
  c.fillStyle = grad(c, 0, 0, 0, h, [[0, p.c1], [.62, mix(p.c1, p.c2, .42)], [1, mix(p.c1, p.c2, .75)]]); c.fillRect(0, 0, w, h);
  const R = rng(7), u = Math.min(w, h) / 1080, base = h * .84;
  const sx = w * .74, sy = h * .47 - t * 3; c.fillStyle = grad(c, 0, sy - 130 * u, 0, sy + 130 * u, [[0, p.c2], [1, mix(p.c2, p.c3, .5)]]); c.beginPath(); c.arc(sx, sy, 120 * u, 0, 7); c.fill();
  for (let layer = 0; layer < 3; layer++) {
    const n = Math.ceil(w / (150 * u)) + 3, dx = -t * (6 + layer * 9) * u;
    for (let i = -1; i < n; i++) {
      const bw = (95 + R() * 70) * u, bh = (h * (.2 + R() * .26)) * (1 - layer * .2) * (w > h ? .95 : .78);
      const a = mix(p.c1, layer === 2 ? '#000000' : p.c3, layer === 0 ? .2 : layer === 1 ? .08 : .25);
      tower(c, i * 150 * u + dx + layer * 40 * u, base + layer * 14 * u, bw, bh, { a, b: mix(a, '#000000', .2), lit: p.c2 }, R, t, E(t, .05 + layer * .12 + (i & 3) * .07, .9));
    }
  }
  c.fillStyle = mix(p.c1, '#000000', .45); c.fillRect(0, base + 20 * u, w, h);
  for (let i = 0; i < 9; i++) tree(c, (i * 173 % 1130) * w / 1080 + 40 * u, base + 60 * u + (i % 3) * 26 * u, (105 + i % 4 * 20) * u, mix('#0f7a55', p.c1, .35), t);
}
function trainCar(c, x, y, w, h, p, t, front) {
  const body = '#f4f4f5';
  c.save(); c.translate(x, y);
  c.fillStyle = grad(c, 0, 0, 0, h, [[0, '#ffffff'], [.6, body], [1, '#c9ccd3']]);
  c.beginPath(); if (front) { c.moveTo(0, 0); c.lineTo(w * .8, 0); c.bezierCurveTo(w * .93, 0, w, h * .55, w, h * .82); c.lineTo(w, h); c.lineTo(0, h); } else c.roundRect(0, 0, w, h, h * .07); c.fill();
  c.fillStyle = p.line; c.fillRect(0, h * .72, w * (front ? .995 : 1), h * .12); c.fillRect(0, 0, w * .8, h * .06);
  c.fillStyle = '#15202b'; if (front) { c.beginPath(); c.moveTo(w * .79, h * .14); c.bezierCurveTo(w * .88, h * .14, w * .94, h * .4, w * .965, h * .6); c.lineTo(w * .79, h * .6); c.fill(); }
  const n = front ? 4 : 5;
  for (let i = 0; i < n; i++) { const wx = w * (.05 + i * (front ? .18 : .19)); if (i % 2) { c.fillStyle = '#dfe2e8'; rr(c, wx, h * .13, w * .12, h * .8, 6); c.fill(); c.fillStyle = '#22313f'; rr(c, wx + w * .012, h * .2, w * .042, h * .36, 5); c.fill(); rr(c, wx + w * .066, h * .2, w * .042, h * .36, 5); c.fill(); } else { c.fillStyle = grad(c, 0, h * .18, 0, h * .56, [[0, '#33485b'], [1, '#1b2733']]); rr(c, wx, h * .18, w * .13, h * .38, 8); c.fill(); c.fillStyle = rgba(p.c2, .35); c.fillRect(wx + w * .02, h * .24, w * .02, h * .24); } }
  c.restore();
}
function train(c, w, h, t, p) {
  c.fillStyle = grad(c, 0, 0, 0, h, [[0, p.c1], [.7, mix(p.c1, p.c2, .5)], [1, p.c1]]); c.fillRect(0, 0, w, h);
  const u = Math.min(w, h) / 1080, R = rng(3), y = h * .66;
  c.save(); c.globalAlpha = .8; for (let i = 0; i < 16; i++) { const bw = (90 + R() * 80) * u, bh = h * (.12 + R() * .2); const x = ((i * 130 * u - t * 24 * u) % (w + 300 * u) + w + 300 * u) % (w + 300 * u) - 150 * u; tower(c, x, y + 40 * u, bw, bh, { a: mix(p.c1, '#ffffff', .1), b: mix(p.c1, '#ffffff', .04), lit: p.c2 }, R, t); } c.restore();
  c.fillStyle = mix(p.c1, '#000000', .5); c.fillRect(0, y + 200 * u, w, h);
  // viaduct
  const deck = y + 150 * u; c.fillStyle = grad(c, 0, deck, 0, deck + 60 * u, [[0, '#c7ccd1'], [1, '#838a92']]); c.fillRect(0, deck, w, 56 * u);
  c.fillStyle = '#6a7179'; c.fillRect(0, deck + 56 * u, w, 10 * u);
  for (let i = -1; i < w / (420 * u) + 2; i++) { const x = ((i * 420 * u - t * 160 * u) % (w + 840 * u) + w + 840 * u) % (w + 840 * u) - 420 * u; c.fillStyle = grad(c, x, 0, x + 86 * u, 0, [[0, '#a9b0b7'], [1, '#6f767e']]); c.beginPath(); c.moveTo(x - 60 * u, deck + 64 * u); c.lineTo(x + 146 * u, deck + 64 * u); c.lineTo(x + 86 * u, deck + 130 * u); c.lineTo(x + 86 * u, h); c.lineTo(x, h); c.lineTo(x, deck + 130 * u); c.fill(); }
  const cw = 560 * u, ch = 178 * u, off = lerp(-cw * .25, w * .84 - cw, E(t, 0, 1.9)) + Math.max(0, t - 1.9) * 14 * u, by = deck - ch + 4 * u + Math.sin(t * 17) * 1.4 * u;
  const tp = { ...p, line: p.c3 };
  for (let k = 3; k >= 1; k--) trainCar(c, off - k * (cw + 10 * u), by, cw, ch, tp, t); trainCar(c, off, by, cw, ch, tp, t, true);
  const nose = off + cw; c.fillStyle = grad(c, nose, 0, nose + 420 * u, 0, [[0, rgba('#fff6d8', .5)], [1, rgba('#fff6d8', 0)]]); c.beginPath(); c.moveTo(nose - 6 * u, by + ch * .78); c.lineTo(nose + 420 * u, by + ch * .4); c.lineTo(nose + 420 * u, by + ch * 1.3); c.fill();
  c.strokeStyle = rgba('#ffffff', .25); c.lineWidth = 3 * u; for (let i = 0; i < 9; i++) { const lx = w - (t * (900 + i * 130) * u + i * 211 * u) % (w + 400 * u), ly = by - 60 * u + i * 37 * u; c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + 150 * u, ly); c.stroke(); }
}
const ROUTE = [[.3, .93], [.3, .8], [.42, .7], [.42, .58], [.55, .48], [.55, .36], [.68, .26], [.68, .15]];
export const STOPS = ['Kalena Agrahara', 'IIM Bangalore', 'Jayadeva', 'Dairy Circle', 'MG Road', 'Shivajinagar', 'Tannery Road', 'Nagawara'];
function pathPt(pts, p) { const L = []; let s = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L.push(d); s += d; } let r = p * s; for (let i = 0; i < L.length; i++) { if (r <= L[i]) return [lerp(pts[i][0], pts[i + 1][0], r / L[i]), lerp(pts[i][1], pts[i + 1][1], r / L[i]), i + r / L[i]]; r -= L[i]; } return [...pts[pts.length - 1], pts.length - 1]; }
function trimPath(c, pts, p) { c.beginPath(); c.moveTo(...pts[0]); const [x, y, i] = pathPt(pts, clamp(p, 0, 1)); for (let k = 1; k <= Math.floor(i); k++) c.lineTo(...pts[k]); c.lineTo(x, y); return [x, y]; }
function streets(c, w, h, p, t, u) {
  c.fillStyle = p.c1; c.fillRect(0, 0, w, h);
  c.save(); c.translate(w / 2, h / 2); c.rotate(-.21); c.scale(1 + t * .008, 1 + t * .008); const R = rng(11), S = Math.hypot(w, h);
  c.fillStyle = mix(p.c1, '#ffffff', .055); const g = 128 * u; for (let x = -S / 2; x < S / 2; x += g) for (let y = -S / 2; y < S / 2; y += g * .8) { if (R() < .1) { c.fillStyle = mix(p.c1, '#1f9d6b', .3); } else c.fillStyle = mix(p.c1, '#ffffff', .035 + R() * .045); rr(c, x + 6 * u, y + 6 * u, g - 12 * u, g * .8 - 12 * u, 8 * u); c.fill(); }
  c.fillStyle = mix(p.c1, '#ffffff', .15); c.fillRect(-S / 2, -g * 1.6 - 9 * u, S, 18 * u); c.fillRect(g * 1.02 - 9 * u, -S / 2, 18 * u, S); c.restore();
  c.strokeStyle = mix(p.c1, '#3b82f6', .4); c.lineWidth = 34 * u; c.lineCap = 'round'; c.beginPath(); c.moveTo(-20, h * .3); c.bezierCurveTo(w * .3, h * .42, w * .1, h * .64, -20, h * .7); c.stroke();
}
function metro(c, w, h, t, p) {
  const u = Math.min(w, h) / 1080; streets(c, w, h, p, t, u);
  const portrait = h > w, pts = ROUTE.map(([x, y]) => portrait ? [x * w, y * h] : [(1 - y) * w * .92 + w * .04, (x + .06) * h]);
  const pr = E(t, .2, 3.1, 'inOut'); c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = rgba('#000000', .28); c.lineWidth = 36 * u; trimPath(c, pts, pr); c.stroke();
  c.strokeStyle = p.c3; c.lineWidth = 22 * u; const [hx, hy] = trimPath(c, pts, pr); c.stroke();
  const [, , prog] = pathPt(pts, pr);
  pts.forEach(([x, y], i) => {
    const s = E(t, .2 + 3.1 * (i / (pts.length - 1)) * .93, .45, 'back'); if (prog < i - .02) return;
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, 24 * u * s, 0, 7); c.fill(); c.fillStyle = p.c1; c.beginPath(); c.arc(x, y, 12 * u * s, 0, 7); c.fill();
    if (p.labels === false) return;
    c.globalAlpha = clamp(s, 0, 1); c.font = `600 ${34 * u}px Outfit, Inter, sans-serif`; c.textBaseline = 'middle';
    const tw = c.measureText(STOPS[i]).width, left = portrait && x + 50 * u + tw + 40 * u > w; const lx = portrait ? (left ? x - 46 * u - tw - 32 * u : x + 42 * u) : clamp(x - tw / 2 - 16 * u, 8, w - tw - 40 * u), ly = portrait ? y : y + (i % 2 ? 66 : -66) * u;
    c.fillStyle = rgba('#000000', .55); rr(c, lx, ly - 29 * u, tw + 32 * u, 58 * u, 10 * u); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(STOPS[i], lx + 16 * u, ly + 2 * u); c.globalAlpha = 1;
  });
  const pulse = (t * 1.2) % 1; c.strokeStyle = rgba(p.c2, 1 - pulse); c.lineWidth = 5 * u; c.beginPath(); c.arc(hx, hy, (26 + pulse * 46) * u, 0, 7); c.stroke();
}
export function pin(c, x, y, s, colr) { c.fillStyle = rgba('#000000', .3); c.beginPath(); c.ellipse(x, y, s * .3, s * .1, 0, 0, 7); c.fill(); c.fillStyle = colr; c.beginPath(); c.arc(x, y - s * .72, s * .36, Math.PI * .86, Math.PI * .14); c.quadraticCurveTo(x + s * .2, y - s * .34, x, y); c.quadraticCurveTo(x - s * .2, y - s * .34, x - s * .345, y - s * .56); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y - s * .72, s * .15, 0, 7); c.fill(); }
function area(c, w, h, t, p) {
  const u = Math.min(w, h) / 1080; streets(c, w, h, p, t, u); const cx = w * .5, cy = h * .53;
  [.44, .3, .17].forEach((r, i) => { const s = E(t, .15 + i * .18, .8) * r * Math.min(w, h * .9); c.fillStyle = rgba(p.c3, .08 + i * .05); c.beginPath(); c.arc(cx, cy, s, 0, 7); c.fill(); c.setLineDash([12 * u, 12 * u]); c.strokeStyle = rgba(p.c3, .7); c.lineWidth = 3 * u; c.stroke(); c.setLineDash([]); });
  c.strokeStyle = p.c3; c.lineWidth = 20 * u; c.lineCap = 'round'; c.beginPath(); c.moveTo(cx - w * .1, h + 20); c.lineTo(cx, cy); c.lineTo(cx + w * .12, -20); c.stroke();
  const R = rng(5); for (let i = 0; i < 11; i++) { const a = i * 2.39996, d = (.09 + .036 * i) * Math.min(w, h * .9), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, s = E(t, .7 + i * .13, .5, 'back'); const drop = (1 - E(t, .7 + i * .13, .4)) * 130 * u; if (s > 0) pin(c, x, y - drop, (92 + R() * 26) * u * s, i < 5 ? p.c2 : mix(p.c2, p.c1, .3)); }
  const k = E(t, .1, .6, 'back'); c.fillStyle = '#fff'; c.beginPath(); c.arc(cx, cy, 42 * u * k, 0, 7); c.fill(); c.fillStyle = p.c3; c.beginPath(); c.arc(cx, cy, 30 * u * k, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = `700 ${34 * u * k}px Outfit, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('M', cx, cy + 2 * u);
}
function house(c, x, base, s, wall, roof, lit, k, t) {
  if (k <= 0) return; c.save(); c.translate(x, base); c.scale(s * k, s * k);
  c.fillStyle = wall; c.fillRect(-150, -210, 300, 210); c.fillStyle = rgba('#000000', .1); c.fillRect(70, -210, 80, 210);
  c.fillStyle = roof; c.beginPath(); c.moveTo(-185, -200); c.lineTo(0, -345); c.lineTo(185, -200); c.fill(); c.fillStyle = rgba('#000000', .15); c.beginPath(); c.moveTo(0, -345); c.lineTo(185, -200); c.lineTo(60, -200); c.fill();
  c.fillStyle = mix(roof, '#000000', .35); rr(c, -32, -118, 64, 118, 6); c.fill(); c.fillStyle = lit; c.beginPath(); c.arc(20, -58, 5, 0, 7); c.fill();
  [[-118, -172], [54, -172]].forEach(([a, b], i) => { c.fillStyle = '#ffffff'; c.fillRect(a - 5, b - 5, 74, 74); c.fillStyle = rgba(lit, .75 + .2 * Math.sin(t * 1.5 + i)); c.fillRect(a, b, 64, 64); c.fillStyle = '#fff'; c.fillRect(a + 30, b, 4, 64); c.fillRect(a, b + 30, 64, 4); });
  c.restore();
}
function homes(c, w, h, t, p) {
  const u = Math.min(w, h) / 1080, base = h * .8; c.fillStyle = grad(c, 0, 0, 0, h, [[0, mix(p.c1, '#ffffff', .1)], [.75, mix(p.c1, p.c2, .45)], [1, p.c1]]); c.fillRect(0, 0, w, h);
  c.fillStyle = rgba('#ffffff', .12); for (let i = 0; i < 4; i++) { const x = ((i * 390 + t * 22) % 1500 - 200) * w / 1080, y = h * (.12 + i * .055); [[0, 0, 56], [56, -20, 66], [120, 0, 52]].forEach(([a, b, r]) => { c.beginPath(); c.arc(x + a * u, y + b * u, r * u, 0, 7); c.fill(); }); }
  const R = rng(9), n = Math.ceil(w / (230 * u)); for (let i = 0; i < n; i++) tower(c, i * 230 * u + 15 * u, base, (130 + R() * 50) * u, h * (.2 + R() * .18), { a: mix(p.c1, '#ffffff', .2), b: mix(p.c1, '#ffffff', .1), lit: p.c2 }, R, t, E(t, .1 + i * .12, .8));
  c.fillStyle = mix('#14694b', p.c1, .4); c.beginPath(); c.moveTo(0, base); c.quadraticCurveTo(w / 2, base - 46 * u, w, base); c.lineTo(w, h); c.lineTo(0, h); c.fill();
  const m = Math.max(3, Math.round(w / (400 * u))); for (let i = 0; i < m; i++) { const x = w * (i + .5) / m; house(c, x, base + (i % 2 ? 100 : 55) * u, .86 * u, ['#fff7ed', '#e8eef0', '#fdf2e0'][i % 3], i % 2 ? p.c2 : mix(p.c2, '#7c2d12', .4), '#ffd98a', E(t, .5 + i * .18, .6, 'back'), t); }
  for (let i = 0; i < m + 2; i++) tree(c, w * (i / (m + 1)), base + 150 * u, 135 * u * E(t, .9 + i * .08, .5, 'back'), '#1c8a5f', t);
}
function interior(c, w, h, t, p) {
  const u = Math.min(w, h) / 1080, z = 1 + t * .012; c.save(); c.translate(w / 2, h / 2); c.scale(z, z); c.translate(-w / 2 - t * 5 * u, -h / 2);
  c.fillStyle = grad(c, 0, 0, 0, h * .7, [[0, '#efe7dc'], [1, '#dccfbe']]); c.fillRect(-w, -h, w * 3, h * 1.7); c.fillStyle = grad(c, 0, h * .7, 0, h, [[0, '#a47a53'], [1, '#6d4c31']]); c.fillRect(-w, h * .7, w * 3, h);
  c.strokeStyle = rgba('#3b2716', .25); c.lineWidth = 3 * u; for (let i = -6; i < 14; i++) { c.beginPath(); c.moveTo(w * .5 + (i - 4) * 90 * u, h * .7); c.lineTo(w * .5 + (i - 4) * 260 * u, h * 1.1); c.stroke(); }
  const wx = w * .12, wy = h * .2, ww = w * .5, wh = h * .34; c.fillStyle = '#fff'; c.fillRect(wx - 14 * u, wy - 14 * u, ww + 28 * u, wh + 28 * u); c.save(); c.beginPath(); c.rect(wx, wy, ww, wh); c.clip(); c.fillStyle = grad(c, 0, wy, 0, wy + wh, [[0, '#8fd3f4'], [1, '#fdf1d6']]); c.fillRect(wx, wy, ww, wh); const R = rng(4); for (let i = 0; i < 7; i++) tower(c, wx + i * ww / 6 - 20 * u, wy + wh, 74 * u, wh * (.3 + R() * .5), { a: '#7f9bb0', b: '#64819a', lit: '#ffe6a8' }, R, t); c.restore(); c.fillStyle = '#fff'; c.fillRect(wx + ww / 2 - 5 * u, wy, 10 * u, wh);
  c.fillStyle = rgba('#fff4d0', .28); c.beginPath(); c.moveTo(wx, wy + wh); c.lineTo(wx + ww, wy + wh); c.lineTo(wx + ww * 1.5, h); c.lineTo(wx + ww * .35, h); c.fill();
  const sy = h * .79; c.fillStyle = mix(p.c1, '#ffffff', .12); rr(c, w * .16, sy - 190 * u, 600 * u, 170 * u, 34 * u); c.fill(); c.fillStyle = mix(p.c1, '#ffffff', .22); rr(c, w * .13, sy - 90 * u, 660 * u, 120 * u, 30 * u); c.fill(); c.fillStyle = p.c2; rr(c, w * .16 + 60 * u, sy - 178 * u, 120 * u, 110 * u, 18 * u); c.fill(); c.fillStyle = '#3b2716'; c.fillRect(w * .16 + 20 * u, sy + 28 * u, 18 * u, 40 * u); c.fillRect(w * .16 + 540 * u, sy + 28 * u, 18 * u, 40 * u);
  const lx = w * .83; c.fillStyle = '#2b2b2f'; c.fillRect(lx - 5 * u, h * .4, 10 * u, h * .4); c.fillStyle = p.c2; c.beginPath(); c.moveTo(lx - 60 * u, h * .4); c.lineTo(lx + 60 * u, h * .4); c.lineTo(lx + 92 * u, h * .4 + 120 * u); c.lineTo(lx - 92 * u, h * .4 + 120 * u); c.fill(); c.restore();
}
function road(c, w, h, t, p) {
  const u = Math.min(w, h) / 1080, hz = h * .42; c.fillStyle = grad(c, 0, 0, 0, hz, [[0, p.c1], [1, mix(p.c1, p.c2, .7)]]); c.fillRect(0, 0, w, hz + 2); const R = rng(21); for (let i = 0; i < 14; i++) tower(c, i * w / 13 - 40 * u, hz + 4, (60 + R() * 50) * u, h * (.05 + R() * .16), { a: mix(p.c1, '#ffffff', .08), b: mix(p.c1, '#000000', .1), lit: p.c2 }, R, t);
  c.fillStyle = mix('#14694b', p.c1, .5); c.fillRect(0, hz, w, h); c.fillStyle = '#26272c'; c.beginPath(); c.moveTo(w * .47, hz); c.lineTo(w * .53, hz); c.lineTo(w * 1.12, h); c.lineTo(-w * .12, h); c.fill();
  c.fillStyle = '#f5f5f5'; for (let i = 0; i < 12; i++) { const z = ((i / 12 + t * .35) % 1) ** 2.6, y = hz + z * (h - hz), s = z; c.beginPath(); c.moveTo(w / 2 - 14 * u * s, y); c.lineTo(w / 2 + 14 * u * s, y); c.lineTo(w / 2 + 20 * u * s, y + 120 * u * s); c.lineTo(w / 2 - 20 * u * s, y + 120 * u * s); c.fill(); }
  for (let i = 0; i < 12; i++) { const z = ((i / 12 + t * .35) % 1) ** 2.6, side = i % 2 ? 1 : -1, x = w / 2 + side * (w * .06 + z * w * .75), y = hz + z * (h - hz) * .9; tree(c, x, y, 420 * u * z + 8, '#1c8a5f', t); }
}
function aurora(c, w, h, t, p) {
  c.fillStyle = p.c1; c.fillRect(0, 0, w, h); const S = Math.max(w, h);
  [[.25, .2, p.c2, .5], [.8, .35, p.c3, .45], [.4, .85, mix(p.c2, p.c3, .5), .4]].forEach(([x, y, k, a], i) => { const X = (x + Math.sin(t * .32 + i * 2) * .1) * w, Y = (y + Math.cos(t * .27 + i) * .08) * h, g = c.createRadialGradient(X, Y, 0, X, Y, S * .52); g.addColorStop(0, rgba(k, a)); g.addColorStop(1, rgba(k, 0)); c.fillStyle = g; c.fillRect(0, 0, w, h); });
}
function grid(c, w, h, t, p) {
  c.fillStyle = grad(c, 0, 0, w, h, [[0, p.c1], [1, mix(p.c1, '#000000', .35)]]); c.fillRect(0, 0, w, h); const g = Math.min(w, h) / 12, o = t * 8 % g; c.strokeStyle = rgba(p.c3, .13); c.lineWidth = 2; c.beginPath(); for (let x = -g + o; x < w + g; x += g) { c.moveTo(x, 0); c.lineTo(x, h); } for (let y = -g + o; y < h + g; y += g) { c.moveTo(0, y); c.lineTo(w, y); } c.stroke();
  c.fillStyle = rgba(p.c2, .5); const R = rng(8); for (let i = 0; i < 7; i++) { const x = Math.floor(R() * 12) * g + o, y = Math.floor(R() * h / g) * g + o; c.globalAlpha = .5 + .5 * Math.sin(t * 2 + i); c.fillRect(x - 4, y - 4, 8, 8); } c.globalAlpha = 1;
}
function bokeh(c, w, h, t, p) { c.fillStyle = grad(c, 0, 0, 0, h, [[0, p.c1], [1, mix(p.c1, p.c2, .25)]]); c.fillRect(0, 0, w, h); const R = rng(14), S = Math.min(w, h); for (let i = 0; i < 26; i++) { const x = R() * w, y = (R() * h - t * (10 + R() * 30) + h * 9) % h, r = S * (.02 + R() * .08); c.fillStyle = rgba(i % 3 ? p.c2 : p.c3, .08 + .14 * Math.abs(Math.sin(t * .7 + i))); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } }
function solid(c, w, h, t, p) { c.fillStyle = p.c2 && p.c2 !== p.c1 ? grad(c, 0, 0, w * .3, h, [[0, p.c1], [1, p.c2]]) : p.c1; c.fillRect(0, 0, w, h); }
export const GRAPHICS = {
  train: { name: 'Metro train on viaduct', tags: 'metro train travel commute', draw: train }, metro: { name: 'Metro route map', tags: 'metro route map stations line', draw: metro },
  area: { name: 'Area map with pins', tags: 'map location area nearby pin', draw: area }, skyline: { name: 'City skyline', tags: 'city skyline bengaluru growth', draw: skyline },
  homes: { name: 'Residential street', tags: 'home house property buy villa', draw: homes }, interior: { name: 'Living room', tags: 'interior walkthrough room flat', draw: interior },
  road: { name: 'Avenue drive', tags: 'road drive connectivity highway', draw: road }, aurora: { name: 'Soft light', tags: 'background abstract', draw: aurora },
  grid: { name: 'Blueprint grid', tags: 'background data grid chart', draw: grid }, bokeh: { name: 'Bokeh', tags: 'background premium luxury', draw: bokeh }, solid: { name: 'Colour fill', tags: 'background solid', draw: solid },
};
export const DEF_COL = { c1: '@primary', c2: '@accent', c3: '#E879A6' };
