// Shared helpers: ids, maths, easing, colour, brand tokens, time formatting.
export const uid = (p = 'c') => p + Math.random().toString(36).slice(2, 9);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, p) => a + (b - a) * p;
export const round = (v, d = 2) => { const m = 10 ** d; return Math.round(v * m) / m; };
export const clone = o => structuredClone(o);

const bounce = p => { const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) return n * (p -= 1.5 / d) * p + .75; if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + .9375; return n * (p -= 2.625 / d) * p + .984375; };
export const EASE = {
  linear: p => p,
  in: p => p * p * p,
  out: p => 1 - (1 - p) ** 3,
  inOut: p => p < .5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2,
  back: p => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2,
  elastic: p => p <= 0 ? 0 : p >= 1 ? 1 : 2 ** (-10 * p) * Math.sin((p * 10 - .75) * (2 * Math.PI) / 3) + 1,
  bounce,
  hold: p => p >= 1 ? 1 : 0,
};
export const EASE_NAMES = { linear: 'Linear', in: 'Ease in', out: 'Ease out', inOut: 'Ease in-out', back: 'Overshoot', elastic: 'Elastic', bounce: 'Bounce', hold: 'Hold' };
function bez([x1, y1, x2, y2], x) {
  let lo = 0, hi = 1, t = x;
  const f = (a, b, t) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  for (let i = 0; i < 18; i++) { t = (lo + hi) / 2; if (f(x1, x2, t) < x) lo = t; else hi = t; }
  return f(y1, y2, t);
}
export const ease = (e, p) => { p = clamp(p, 0, 1); return Array.isArray(e) ? bez(e, p) : (EASE[e] || EASE.inOut)(p); };

// Animated value of a clip property at local time lt.
export function kfVal(c, prop, lt, def = 0) {
  const k = c.kf?.[prop];
  if (!k || !k.length) return c[prop] ?? def;
  if (lt <= k[0].t) return k[0].v;
  const n = k[k.length - 1];
  if (lt >= n.t) return n.v;
  let i = 0; while (k[i + 1].t < lt) i++;
  const a = k[i], b = k[i + 1];
  return lerp(a.v, b.v, ease(a.e || 'inOut', (lt - a.t) / Math.max(1e-6, b.t - a.t)));
}
export function setKf(c, prop, t, v, e) {
  c.kf ||= {}; const k = (c.kf[prop] ||= []);
  const at = k.find(x => Math.abs(x.t - t) < .017);
  if (at) { at.v = v; if (e) at.e = e; } else { k.push({ t: round(t, 3), v, e: e || 'inOut' }); k.sort((a, b) => a.t - b.t); }
}
export function setVal(c, prop, v, lt) { if (c.kf?.[prop]?.length) setKf(c, prop, lt, v); else c[prop] = v; }

export const hexRgb = h => { h = (h || '#000').replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join(''); const n = parseInt(h.slice(0, 6), 16) || 0; return [n >> 16, n >> 8 & 255, n & 255]; };
export const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };
export const mix = (a, b, p) => { const A = hexRgb(a), B = hexRgb(b); return '#' + A.map((v, i) => Math.round(lerp(v, B[i], p)).toString(16).padStart(2, '0')).join(''); };
const lum = h => { const c = hexRgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export const onColor = h => contrast(h, '#FFFFFF') >= contrast(h, '#111113') ? '#FFFFFF' : '#111113';

// Colours can be brand tokens ("@accent", "@primary/60") so one brand change restyles a whole project.
export function col(v, brand) {
  if (!v) return '#ffffff';
  if (v[0] !== '@') return v;
  const [name, a] = v.slice(1).split('/');
  const b = brand || {};
  const base = name === 'onAccent' ? onColor(b.accent || '#8B5CF6') : name === 'onPrimary' ? onColor(b.primary || '#111113') : name === 'onLight' ? onColor(b.light || '#FAFAFA') : b[name] || '#8B5CF6';
  return a ? rgba(base, +a / 100) : base;
}
export const FONTS = ['Outfit', 'Inter', 'Open Sans', 'Bebas Neue', 'Playfair Display', 'Georgia', 'Arial', 'Courier New'];
export const fontOf = (f, brand) => f === '@head' ? brand?.head || 'Outfit' : f === '@body' ? brand?.body || 'Inter' : f || 'Inter';

export const tc = (t, fps = 30) => {
  const f = Math.round(Math.max(0, t) * fps), p = n => String(n).padStart(2, '0');
  return `${p(Math.floor(f / fps / 3600))}:${p(Math.floor(f / fps / 60) % 60)}:${p(Math.floor(f / fps) % 60)}:${p(f % fps)}`;
};
export const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export const bytes = n => n > 1e9 ? round(n / 1e9, 2) + ' GB' : n > 1e6 ? round(n / 1e6, 1) + ' MB' : Math.max(0, Math.round(n / 1e3)) + ' KB';
export const ago = ts => { const s = (Date.now() - ts) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
export const safeName = s => (s || 'vision').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80) || 'vision';
export function rng(seed) { let s = seed | 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const abortErr = () => new DOMException('Cancelled', 'AbortError');
export const wait = (ms, signal) => new Promise((r, j) => { const i = setTimeout(r, ms); signal?.addEventListener('abort', () => { clearTimeout(i); j(abortErr()); }, { once: true }); });

export const transitionTime=(prev,t)=>Math.max(0,prev.dur+Math.min(0,t-.02)+(['graphic','comp'].includes(prev.type)?t*.3:-.02));
