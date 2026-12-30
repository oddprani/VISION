import {transitionTime} from './util.js';
// Canvas compositor. One code path draws the preview, thumbnails and every export.
import { clamp, ease, kfVal, col, fontOf, rgba, hexRgb, rng } from './util.js';
import { GRAPHICS } from './graphics.js';

export const VISUAL = ['video', 'image', 'text', 'shape', 'chart', 'graphic', 'comp', 'adjust'];
export const isVisual = c => VISUAL.includes(c.type);
const mk = (w = 8, h = 8) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const FILTER_OK = (() => { try { return typeof mk().getContext('2d').filter === 'string'; } catch { return false; } })();
const pool = [];
function layer(depth, w, h) { const c = pool[depth] ||= mk(); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.filter = 'none'; x.globalCompositeOperation = 'source-over'; x.shadowColor = 'transparent'; x.clearRect(0, 0, w, h); return x; }

/* ---------- text ---------- */
const meas = mk().getContext('2d');
const layouts = new Map();
const fontStr = (c, brand) => `${c.italic ? 'italic ' : ''}${c.weight || 600} ${c.size}px "${fontOf(c.font, brand)}", Inter, sans-serif`;
export function fmtNum(n, f = {}) { const v = (+n || 0).toFixed(f.dec || 0); const [i, d] = v.split('.'); const g = f.group === 'none' ? i : Number(i).toLocaleString(f.group === 'in' ? 'en-IN' : 'en-US'); return d ? g + '.' + d : g; }
export function textLayout(c, W, brand, text) {
  const maxW = (c.maxW || 90) / 100 * W, font = fontStr(c, brand), ls = c.ls || 0;
  const key = [text, font, maxW, c.lh, ls, c.upper, c.align].join('|'); let L = layouts.get(key); if (L) return L;
  meas.font = font; if ('letterSpacing' in meas) meas.letterSpacing = ls + 'px';
  const src = c.upper ? text.toUpperCase() : text, sp = meas.measureText(' ').width, lines = []; let wi = 0;
  for (const para of src.split('\n')) { let line = { words: [], w: 0 }; for (const w of para.split(/\s+/).filter(Boolean)) { const ww = meas.measureText(w).width; if (line.words.length && line.w + sp + ww > maxW) { lines.push(line); line = { words: [], w: 0 }; } const x = line.words.length ? line.w + sp : 0; line.words.push({ t: w, x, w: ww, i: wi++ }); line.w = x + ww; } lines.push(line); }
  const lh = c.size * (c.lh || 1.12), w = Math.max(1, ...lines.map(l => l.w));
  lines.forEach((l, i) => { l.y = (i - (lines.length - 1) / 2) * lh; l.x = c.align === 'left' ? -w / 2 : c.align === 'right' ? w / 2 - l.w : -l.w / 2; });
  L = { lines, w, h: lines.length * lh, n: wi, sp, lh }; if (layouts.size > 500) layouts.clear(); layouts.set(key, L); return L;
}
/* Split by visible character, so Hindi, Kannada and emoji are never broken apart. */
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null; const glyphs = w => seg ? [...seg.segment(w)].map(s => s.segment) : [...w];
const textOf = (c, v) => c.text.includes('{n}') ? c.text.replaceAll('{n}', fmtNum(v.num, c.fmt)) : c.text;
function gradFill(x, g, w, h, brand) { const a = (g.angle ?? 90) * Math.PI / 180, r = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2; const q = x.createLinearGradient(-Math.cos(a) * r, -Math.sin(a) * r, Math.cos(a) * r, Math.sin(a) * r); q.addColorStop(0, col(g.c1, brand)); q.addColorStop(1, col(g.c2, brand)); return q; }
function drawText(x, c, v, env, lt) {
  const txt = textOf(c, v), L = textLayout(c, env.w, env.brand, txt), pad = c.pad ?? c.size * .3;
  if (c.box) { x.save(); if (c.boxOp != null) x.globalAlpha *= c.boxOp / 100; x.fillStyle = col(c.box, env.brand); if (c.boxLines) for (const l of L.lines) { if (!l.words.length) continue; x.beginPath(); x.roundRect(l.x - pad, l.y - L.lh / 2 - pad * .12, l.w + pad * 2, L.lh + pad * .24, c.boxR ?? 10); x.fill(); } else { x.beginPath(); x.roundRect(-L.w / 2 - pad, -L.h / 2 - pad * .6, L.w + pad * 2, L.h + pad * 1.2, c.boxR ?? 10); x.fill(); } x.restore(); x.shadowColor = 'transparent'; }
  x.font = fontStr(c, env.brand); if ('letterSpacing' in x) x.letterSpacing = (c.ls || 0) + 'px'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.lineJoin = 'round';
  const fill = c.grad?.on ? gradFill(x, c.grad, L.w, L.h, env.brand) : col(c.color, env.brand), dy = c.size * .035;
  const rv = v.reveal, unit = v.unit; let active = -1;
  if (c.karaoke) active = Math.min(L.n - 1, Math.floor(lt / Math.max(.1, c.dur * .94) * L.n));
  const total = unit === 'words' ? L.n : glyphs(txt).length; let ch = 0; const ga = x.globalAlpha;
  const put = (s, X, Y, f) => { if (c.strokeW) { x.lineWidth = c.strokeW; x.strokeStyle = col(c.stroke || '#000', env.brand); x.strokeText(s, X, Y); } x.fillStyle = f; x.fillText(s, X, Y); };
  for (const l of L.lines) for (const w of l.words) {
    const X = l.x + w.x, Y = l.y + dy, f = w.i === active || c.hl?.includes(w.i) ? col(c.hlColor || '@accent', env.brand) : fill;
    if (rv == null || rv >= 1) { if (w.i === active && c.hlBox) { x.save(); x.fillStyle = col(c.hlColor || '@accent', env.brand); x.beginPath(); x.roundRect(X - 12, l.y - L.lh * .48, w.w + 24, L.lh * .96, 10); x.fill(); x.restore(); put(w.t, X, Y, col('@onAccent', env.brand)); } else put(w.t, X, Y, f); ch += glyphs(w.t).length + 1; continue; }
    if (unit === 'words') { const p = ease('out', rv * (total + 2) / 3 - w.i / 3); if (p > 0) { x.globalAlpha = ga * p; put(w.t, X, Y + (1 - p) * c.size * .55, f); x.globalAlpha = ga; } }
    else { let cx = X; for (const s of glyphs(w.t)) { const p = unit === 'type' ? (rv * total > ch ? 1 : 0) : ease('back', rv * (total + 6) / 7 - ch / 7); if (p > 0) { x.globalAlpha = ga * Math.min(1, p); put(s, cx, Y + (unit === 'type' ? 0 : (1 - p) * c.size * .5), f); x.globalAlpha = ga; } cx += x.measureText(s).width; ch++; } ch++; }
  }
}
/* ---------- shapes and charts ---------- */
function shapePath(x, c, w, h, trim) {
  const P = new Path2D(), W = w / 2, H = h / 2;
  switch (c.shape) {
    case 'ellipse': P.ellipse(0, 0, W, H, 0, 0, 7); break;
    case 'ring': P.arc(0, 0, Math.min(W, H), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * trim); break;
    case 'triangle': P.moveTo(0, -H); P.lineTo(W, H); P.lineTo(-W, H); P.closePath(); break;
    case 'star': for (let i = 0; i < 10; i++) { const r = i % 2 ? .45 : 1, a = -Math.PI / 2 + i * Math.PI / 5; P[i ? 'lineTo' : 'moveTo'](Math.cos(a) * W * r, Math.sin(a) * H * r); } P.closePath(); break;
    case 'line': P.moveTo(-W, 0); P.lineTo(-W + w * trim, 0); break;
    case 'arrow': { const e = -W + w * trim; P.moveTo(-W, 0); P.lineTo(e, 0); const a = Math.min(h, w * .3) / 2; P.moveTo(e - a, -a); P.lineTo(e, 0); P.lineTo(e - a, a); break; }
    case 'check': { const pts = [[-W * .8, 0], [-W * .2, H * .6], [W * .85, -H * .65]], a = Math.min(1, trim * 3), b = clamp((trim - .33) * 1.5, 0, 1); P.moveTo(...pts[0]); P.lineTo(pts[0][0] + (pts[1][0] - pts[0][0]) * a, pts[0][1] + (pts[1][1] - pts[0][1]) * a); if (b) P.lineTo(pts[1][0] + (pts[2][0] - pts[1][0]) * b, pts[1][1] + (pts[2][1] - pts[1][1]) * b); break; }
    case 'pin': { const s = h; P.arc(0, H - s * .66, s * .34, Math.PI * .86, Math.PI * .14); P.quadraticCurveTo(s * .2, H - s * .3, 0, H); P.quadraticCurveTo(-s * .2, H - s * .3, -s * .325, H - s * .52); P.moveTo(s * .13, H - s * .66); P.arc(0, H - s * .66, s * .13, 0, Math.PI * 2, true); break; }
    default: { const rw = w * trim; P.roundRect(c.from === 'center' ? -rw / 2 : -W, -H, rw, h, Math.min(c.r || 0, rw / 2, H)); }
  }
  return P;
}
const LINE = ['line', 'arrow', 'ring', 'check'];
function drawShape(x, c, v, w, h, env) {
  const P = shapePath(x, c, w, h, clamp(v.trim / 100, 0, 1)), stroke = LINE.includes(c.shape);
  const f = c.grad?.on ? gradFill(x, c.grad, w, h, env.brand) : col(c.color, env.brand);
  if (stroke) { x.lineWidth = c.strokeW || 12; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = f; x.stroke(P); }
  else { if (c.fillOn !== false) { x.fillStyle = f; x.fill(P); } if (c.strokeW) { x.lineWidth = c.strokeW; x.strokeStyle = col(c.stroke || '#fff', env.brand); x.stroke(P); } }
}
function drawChart(x, c, v, w, h, env) {
  const D = c.data || [], p = v.prog / 100, b = env.brand, ink = col(c.ink || '#ffffff', b), A = col(c.color, b), B = col(c.color2 || '@light', b), fs = Math.max(14, (c.size || 34)); x.font = `600 ${fs}px "${fontOf('@body', b)}", Inter, sans-serif`; x.textBaseline = 'middle'; const max = Math.max(1, ...D.map(d => d.v)), n = D.length || 1;
  const val = d => (c.pre || '') + fmtNum(d.v * 1, { dec: c.dec || 0, group: 'in' }) + (c.suf || ''); const ph = i => ease('out', p * (n + 2) / 3 - i / 3);
  if (c.chart === 'donut') { const sum = D.reduce((s, d) => s + d.v, 0) || 1, R = Math.min(w, h) * .4; let a = -Math.PI / 2; x.lineWidth = R * .36; x.lineCap = 'butt'; D.forEach((d, i) => { const s = d.v / sum * Math.PI * 2 * ease('inOut', p); x.strokeStyle = i === 0 ? A : rgba(hexish(B), 1 - i * .22); x.beginPath(); x.arc(0, 0, R * .8, a, a + Math.max(0, s - .025)); x.stroke(); a += s; }); x.fillStyle = ink; x.textAlign = 'center'; x.font = `700 ${fs * 1.9}px "${fontOf('@head', b)}", Inter, sans-serif`; x.fillText(Math.round((D[0]?.v || 0) / sum * 100 * p) + '%', 0, -fs * .3); x.font = `600 ${fs * .8}px Inter, sans-serif`; x.fillText(D[0]?.k || '', 0, fs * 1.1); return; }
  if (c.chart === 'hbar') { const rh = h / n; D.forEach((d, i) => { const y = -h / 2 + rh * i, q = ph(i), bw = w * d.v / max * q; x.fillStyle = ink; x.textAlign = 'left'; x.globalAlpha *= 1; x.fillText(d.k, -w / 2, y + rh * .2); x.textAlign = 'right'; x.fillText(val({ v: d.v * q }), w / 2, y + rh * .2); x.fillStyle = rgba(hexish(ink), .12); x.beginPath(); x.roundRect(-w / 2, y + rh * .42, w, rh * .36, 8); x.fill(); x.fillStyle = i === (c.focus ?? 0) ? A : B; x.beginPath(); x.roundRect(-w / 2, y + rh * .42, Math.max(1, bw), rh * .36, 8); x.fill(); }); return; }
  const top = -h / 2 + fs * 1.7, bot = h / 2 - fs * 1.7, H = bot - top; x.strokeStyle = rgba(hexish(ink), .14); x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(-w / 2, bot - H * i / 3); x.lineTo(w / 2, bot - H * i / 3); x.stroke(); }
  const step = w / n; x.textAlign = 'center';
  if (c.chart === 'line') { const pts = D.map((d, i) => [-w / 2 + step * (i + .5), bot - H * d.v / max]), cut = clamp(ease('inOut', p), 0, 1) * (n - 1); x.beginPath(); pts.forEach(([X, Y], i) => { if (i === 0) x.moveTo(X, Y); else if (i <= cut) x.lineTo(X, Y); else if (i - 1 < cut) { const f = cut - i + 1; x.lineTo(pts[i - 1][0] + (X - pts[i - 1][0]) * f, pts[i - 1][1] + (Y - pts[i - 1][1]) * f); } }); x.strokeStyle = A; x.lineWidth = Math.max(6, fs * .28); x.lineJoin = x.lineCap = 'round'; x.stroke(); pts.forEach(([X, Y], i) => { x.fillStyle = rgba(hexish(ink), .8); x.fillText(D[i].k, X, h / 2 - fs * .7); if (i <= cut + .01) { x.fillStyle = A; x.beginPath(); x.arc(X, Y, fs * .34, 0, 7); x.fill(); x.fillStyle = ink; x.fillText(val(D[i]), X, Y - fs * 1.05); } }); return; }
  D.forEach((d, i) => { const q = ph(i), X = -w / 2 + step * (i + .5), bh = H * d.v / max * q; x.fillStyle = i === (c.focus ?? n - 1) ? A : B; x.beginPath(); x.roundRect(X - step * .31, bot - bh, step * .62, Math.max(1, bh), [10, 10, 0, 0]); x.fill(); x.fillStyle = ink; if (q > .02) x.fillText(val({ v: d.v * q }), X, bot - bh - fs * .8); x.fillStyle = rgba(hexish(ink), .8); x.fillText(d.k, X, h / 2 - fs * .7); });
}
const hexish = c => c[0] === '#' ? c : '#ffffff';

/* ---------- clip resolution ---------- */
const PROPS = { x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, blur: 0, brightness: 0, contrast: 0, saturation: 0, hue: 0, num: 0, prog: 100, trim: 100, maskP: 100, ax: 0, ay: 0, cl: 0, cr: 0, ct: 0, cb: 0 };
export function resolve(c, lt, env) {
  const v = {}; for (const k in PROPS) v[k] = kfVal(c, k, lt, PROPS[k]); if (c.w != null) v.w = kfVal(c, 'w', lt); if (c.h != null) v.h = kfVal(c, 'h', lt); v.a = v.opacity / 100;
  const A = c.anim; if (A) { const go = (kind, p, out) => { if (!kind || kind === 'none') return; const q = 1 - p; switch (kind) {
    case 'fade': v.a *= p; break; case 'rise': v.a *= p; v.y += q * env.h * .05; break; case 'drop': v.a *= p; v.y -= q * env.h * .05; break;
    case 'left': v.a *= p; v.x -= q * env.w * .35; break; case 'right': v.a *= p; v.x += q * env.w * .35; break; case 'pop': v.a *= clamp(p * 2, 0, 1); v.scale *= .4 + .6 * p; break; case 'zoom': v.a *= p; v.scale *= 1 + q * .5; break;
    case 'spin': v.a *= p; v.rotation -= q * 90; v.scale *= .5 + .5 * p; break; case 'blur': v.a *= p; v.blur += q * 40; break; case 'wipe': v.wipe = clamp(p, 0, 1); break;
    case 'words': case 'letters': case 'type': if (c.type === 'text') { v.reveal = clamp(p, 0, 1); v.unit = kind; } else v.a *= p; break; } };
    const di = Math.max(.05, A.inD ?? .5), dout = Math.max(.05, A.outD ?? .4), lin = ['words', 'letters', 'type'].includes(A.in);
    if (lt < di) go(A.in, lin ? lt / di : ease(A.in === 'pop' ? 'back' : A.ease || 'out', lt / di)); if (A.out && A.out !== 'none' && lt > c.dur - dout) go(A.out === 'words' || A.out === 'type' || A.out === 'letters' ? 'fade' : A.out, 1 - ease('in', (lt - c.dur + dout) / dout), true); }
  return v;
}
export function sizeOf(c, env, v) {
  if (c.type === 'video' || c.type === 'image') { const m = env.media?.(c.mediaId), nw = m?.w || env.w, nh = m?.h || env.h, k = c.fit === 'contain' ? Math.min(env.w / nw, env.h / nh) : c.fit === 'none' ? 1 : Math.max(env.w / nw, env.h / nh); return { w: nw * k, h: nh * k }; }
  if (c.type === 'text') { const L = textLayout(c, env.w, env.brand, textOf(c, v || resolve(c, 0, env))), p = c.box ? (c.pad ?? c.size * .3) : 0; return { w: L.w + p * 2, h: L.h + p * 1.2 }; }
  if (c.type === 'comp') { const k = Math.min(env.w / c.cw, env.h / c.ch); return { w: c.cw * k, h: c.ch * k, k }; }
  if (c.type === 'shape' || c.type === 'chart') return { w: v?.w ?? c.w, h: v?.h ?? c.h };
  return { w: env.w, h: env.h };
}
/* Left and right aligned text is positioned by that edge, so stacked lines share a margin. */
const edge = (c, s) => c.type !== 'text' ? 0 : c.align === 'left' ? s.w / 2 : c.align === 'right' ? -s.w / 2 : 0;
export function boundsOf(c, lt, env) { const v = resolve(c, lt, env), s = sizeOf(c, env, v); v.x += edge(c, s); return { x: v.x + v.ax, y: v.y + v.ay, ax: v.ax, ay: v.ay, w: s.w, h: s.h, scale: v.scale / 100, rotation: v.rotation }; }

function paint(x, c, v, s, env, lt) {
  const W = s.w, H = s.h, src = (c.in || 0) + lt * (c.speed || 1);
  if (v.cl || v.cr || v.ct || v.cb) { x.beginPath(); x.rect(-W / 2 + W * v.cl / 100, -H / 2 + H * v.ct / 100, W * (1 - (v.cl + v.cr) / 100), H * (1 - (v.ct + v.cb) / 100)); x.clip(); }
  if (v.wipe != null && v.wipe < 1) { const p = 60; x.beginPath(); x.rect(-W / 2 - p, -H / 2 - p, (W + p * 2) * v.wipe, H + p * 2); x.clip(); }
  if (c.mask && c.mask !== 'none') { const m = clamp(v.maskP / 100, 0, 3); x.beginPath(); if (c.mask === 'ellipse') x.ellipse(0, 0, W / 2 * m, H / 2 * m, 0, 0, 7); else if (c.mask === 'circle') x.arc(0, 0, Math.min(W, H) / 2 * m, 0, 7); else if (c.mask === 'rect') x.roundRect(-W / 2 * m, -H / 2 * m, W * m, H * m, 40); else if (c.mask === 'wipeR') x.rect(-W / 2, -H / 2, W * m, H); else if (c.mask === 'wipeU') x.rect(-W / 2, H / 2 - H * m, W, H * m); x.clip(); }
  switch (c.type) {
    case 'video': case 'image': { const d = env.source?.(c, src); if (d) x.drawImage(d, -W / 2, -H / 2, W, H); else { x.fillStyle = '#19191C'; x.fillRect(-W / 2, -H / 2, W, H); x.fillStyle = '#A1A1AA'; x.font = `500 ${env.w / 26}px Inter, sans-serif`; x.textAlign = 'center'; x.fillText(env.media?.(c.mediaId) ? 'Loading frame' : 'Media offline: re-import ' + (c.name || ''), 0, 0, env.w * .9); } break; }
    case 'text': drawText(x, c, v, env, lt); break; case 'shape': drawShape(x, c, v, W, H, env); break; case 'chart': drawChart(x, c, v, W, H, env); break;
    case 'graphic': { const g = GRAPHICS[c.g] || GRAPHICS.solid, p = { ...c.p, c1: col(c.p?.c1 || '@primary', env.brand), c2: col(c.p?.c2 || '@accent', env.brand), c3: col(c.p?.c3 || '#E879A6', env.brand) }; for (const k of ['c1', 'c2', 'c3']) p[k] = hexish(p[k]); x.beginPath(); x.rect(-W / 2, -H / 2, W, H); x.clip(); x.translate(-W / 2, -H / 2); g.draw(x, W, H, src, p); break; }
    case 'comp': { x.scale(s.k, s.k); const e = { ...env, w: c.cw, h: c.ch, depth: env.depth + 1 }; if (c.clipToFrame) { x.beginPath(); x.rect(-c.cw / 2, -c.ch / 2, c.cw, c.ch); x.clip(); } for (let i = c.layers.length - 1; i >= 0; i--) { const l = c.layers[i]; if (!l.hidden && src >= l.start && src < l.start + l.dur) drawClip(x, l, src - l.start, e); } break; }
  }
}
const MULTI = ['graphic', 'comp', 'text', 'chart'];
const filterOf = (v, s) => { let f = ''; if (v.brightness) f += `brightness(${1 + v.brightness / 100}) `; if (v.contrast) f += `contrast(${1 + v.contrast / 100}) `; if (v.saturation) f += `saturate(${1 + v.saturation / 100}) `; if (v.hue) f += `hue-rotate(${v.hue}deg) `; if (v.blur > .1) f += `blur(${v.blur * s}px) `; return FILTER_OK ? f.trim() : ''; };
let grainTile; const grain = () => { if (grainTile) return grainTile; grainTile = mk(256, 256); const x = grainTile.getContext('2d'), d = x.createImageData(256, 256), R = rng(2); for (let i = 0; i < d.data.length; i += 4) { const g = R() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = g; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return grainTile; };
function looks(x, c, W, H, op, t) {
  if (c.tint && c.tintA) { x.globalCompositeOperation = op === 'atop' ? 'source-atop' : 'source-over'; x.fillStyle = rgba(hexish(c.tint), c.tintA / 100); x.fillRect(0, 0, W, H); }
  if (c.vignette) { x.globalCompositeOperation = op === 'atop' ? 'source-atop' : 'source-over'; const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.hypot(W, H) * .55); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${c.vignette / 100})`); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  if (c.grain) { x.globalCompositeOperation = op === 'atop' ? 'source-atop' : 'overlay'; x.globalAlpha = c.grain / (op === 'atop' ? 500 : 180); const o = Math.floor(t * 24) * 73; x.save(); x.translate(-(o % 256), -((o * 7) % 256)); x.fillStyle = x.createPattern(grain(), 'repeat'); x.fillRect(0, 0, W + 256, H + 256); x.restore(); x.globalAlpha = 1; }
  x.globalCompositeOperation = 'source-over';
}
const moving = c => c.anim?.in && c.anim.in !== 'none' || ['x', 'y', 'scale', 'rotation'].some(k => c.kf?.[k]?.length > 1);
export function drawClip(ctx, c, lt, env) {
  if (c.mblur > 0 && !env.noMB && !env.fast && moving(c)) { // temporal supersampling: average sub-frames inside the shutter window
    const N = 6, cv = ctx.canvas, L = layer(20 + env.depth, cv.width, cv.height), T = layer(24 + env.depth, cv.width, cv.height), m = ctx.getTransform(); for (let i = 0; i < N; i++) { T.setTransform(1, 0, 0, 1, 0, 0); T.clearRect(0, 0, cv.width, cv.height); T.setTransform(m); drawClip(T, c, Math.max(0, lt - i / N * c.mblur / 100 * .06), { ...env, noMB: true }); L.setTransform(1, 0, 0, 1, 0, 0); L.globalCompositeOperation = 'lighter'; L.globalAlpha = 1 / N; L.drawImage(T.canvas, 0, 0); } ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L.canvas, 0, 0); ctx.restore(); return;
  }
  const v = resolve(c, lt, env); if (env.mod) { v.a *= env.mod.a ?? 1; v.blur += env.mod.blur || 0; } if (v.a <= .003 || v.scale === 0) return;
  const s = sizeOf(c, env, v); v.x += edge(c, s); const m = ctx.getTransform(), k = Math.hypot(m.a, m.b), f = filterOf(v, k), multi = MULTI.includes(c.type), sh = c.shadow?.on;
  const place = x => { x.translate(v.x + v.ax, v.y + v.ay); if (v.rotation) x.rotate(v.rotation * Math.PI / 180); x.scale(v.scale / 100, v.scale / 100); x.translate(-v.ax, -v.ay); };
  const shade = x => { x.shadowColor = rgba(hexish(col(c.shadow.color || '#000000', env.brand)), (c.shadow.op ?? 50) / 100); x.shadowBlur = (c.shadow.blur ?? 24) * k; x.shadowOffsetX = (c.shadow.x || 0) * k; x.shadowOffsetY = (c.shadow.y ?? 10) * k; };
  const extra = c.vignette || c.tintA || c.grain || c.glow;
  if (extra || c.blend && c.blend !== 'source-over' || multi && (f || v.a < .997 || sh)) {
    const cv = ctx.canvas, L = layer(env.depth + (env.lay || 0), cv.width, cv.height); L.save(); L.setTransform(m); place(L); paint(L, c, v, s, { ...env, mod: null, lay: (env.lay || 0) + 1 }, lt); L.restore(); L.setTransform(1, 0, 0, 1, 0, 0); if (extra) looks(L, c, cv.width, cv.height, 'atop', lt);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = v.a; if (c.blend) ctx.globalCompositeOperation = c.blend; if (f) ctx.filter = f; if (sh) shade(ctx); ctx.drawImage(L.canvas, 0, 0); if (c.glow && FILTER_OK) { ctx.shadowColor = 'transparent'; ctx.filter = `${f} blur(${c.glow * .4 * k}px)`; ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = v.a * Math.min(1, c.glow / 60); ctx.drawImage(L.canvas, 0, 0); } ctx.restore(); return;
  }
  ctx.save(); ctx.globalAlpha *= v.a; if (f) ctx.filter = f; if (sh) shade(ctx); place(ctx); paint(ctx, c, v, s, env, lt); ctx.restore();
}
function drawAdjust(ctx, c, lt, env) {
  const v = resolve(c, lt, env), cv = ctx.canvas, m = ctx.getTransform(), f = filterOf(v, m.a), z = v.scale / 100; if (v.a <= 0) return;
  if (f || z !== 1 || v.x || v.y || v.rotation) { const L = layer(12, cv.width, cv.height); L.drawImage(cv, 0, 0); ctx.save(); ctx.globalAlpha = v.a; if (f) ctx.filter = f; ctx.translate(v.x, v.y); ctx.rotate(v.rotation * Math.PI / 180); ctx.scale(z, z); ctx.drawImage(L.canvas, -env.w / 2, -env.h / 2, env.w, env.h); ctx.restore(); }
  if (c.vignette || c.tintA || c.grain) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); looks(ctx, c, cv.width, cv.height, 'over', lt); ctx.restore(); }
}
export const TRANSITIONS = { fade: 'Cross dissolve', black: 'Dip to black', flash: 'Flash', slideL: 'Slide left', slideU: 'Slide up', push: 'Push', wipe: 'Wipe', iris: 'Iris', zoom: 'Zoom through', blur: 'Blur dissolve', spin: 'Spin' };
function transition(ctx, c, prev, lt, env) {
  const d = c.trans.dur, p = ease('inOut', lt / d), q = 1 - p, W = env.w, H = env.h, T = c.trans.type;
  const A = (fn, mod) => { if (!prev) return; ctx.save(); fn?.(); drawClip(ctx, prev, transitionTime(prev,lt), { ...env, mod }); ctx.restore(); }, B = (fn, mod) => { ctx.save(); fn?.(); drawClip(ctx, c, lt, { ...env, mod }); ctx.restore(); };
  const cover = (color, a) => { ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = color; ctx.fillRect(-W / 2, -H / 2, W, H); ctx.restore(); };
  switch (T) {
    case 'black': case 'flash': if (p < .5) A(); else B(); cover(T === 'black' ? '#000' : '#fff', 1 - Math.abs(p - .5) * 2); break;
    case 'slideL': A(); B(() => ctx.translate(W * q, 0)); break; case 'slideU': A(); B(() => ctx.translate(0, H * q)); break;
    case 'push': A(() => ctx.translate(-W * p, 0)); B(() => ctx.translate(W * q, 0)); break;
    case 'wipe': A(); B(() => { ctx.beginPath(); ctx.rect(-W / 2, -H / 2, W * p, H); ctx.clip(); }); break;
    case 'iris': A(); B(() => { ctx.beginPath(); ctx.arc(0, 0, Math.hypot(W, H) / 2 * p, 0, 7); ctx.clip(); }); break;
    case 'zoom': A(() => ctx.scale(1 + p * .8, 1 + p * .8), { a: 1 }); B(() => ctx.scale(1 + q * .25, 1 + q * .25), { a: p }); break;
    case 'blur': A(null, { a: 1, blur: p * 40 }); B(null, { a: p, blur: q * 40 }); break;
    case 'spin': A(() => { ctx.rotate(p * .6); ctx.scale(1 + p, 1 + p); }); B(() => { ctx.rotate(-q * .6); ctx.scale(1 + q * .6, 1 + q * .6); }, { a: p }); break;
    default: A(); B(null, { a: p });
  }
}
/** Draw project P at time t. env supplies media lookup and drawable sources. */
export function renderFrame(ctx, P, t, env = {}) {
  const cv = ctx.canvas, E = { w: P.w, h: P.h, brand: P.brand, depth: 0, lay: 0, ...env };
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = col(P.bg || '#000000', P.brand); ctx.fillRect(0, 0, cv.width, cv.height);
  const k = cv.width / P.w; ctx.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2);
  for (let i = P.tracks.length - 1; i >= 0; i--) { const T = P.tracks[i]; if (T.hidden || T.type === 'audio') continue;
    for (const c of P.clips) { if (c.track !== T.id || c.off || t < c.start || t >= c.start + c.dur || !isVisual(c)) continue; const lt = t - c.start; ctx.save();
      try { if (c.type === 'adjust') drawAdjust(ctx, c, lt, E); else if (c.trans?.type && c.trans.type !== 'none' && lt < c.trans.dur) transition(ctx, c, P.clips.find(o => o.track === c.track && o !== c && !o.off && Math.abs(o.start + o.dur - c.start) < .06), lt, E); else drawClip(ctx, c, lt, E); } catch (e) { if(env.strict) throw e; if (!env.quiet) console.warn('render', c.name, e); }
      ctx.restore(); } }
}
export function thumb(P, t, w, env) { const c = mk(w, Math.max(2, Math.round(w * P.h / P.w))); renderFrame(c.getContext('2d'), P, t, { quiet: true, fast: true, ...env }); return c; }
