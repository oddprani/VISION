// Timeline operations. Pure functions over a mutable project draft; used by the UI, the assistant, auto edit and bulk.
import { uid, clone, clamp, round, setKf } from './util.js';
import { duration, trackTypeFor, setResolver } from './store.js';
import { isVisual } from './render.js';
import { mediaOf } from './media.js';
import { analyse, PROC, bufferOf } from './audio.js';
import { audio, caption, CAPTIONS, adjust, graphic, makeTemplate, text, LOOKS, chart } from './templates.js';

const EPS = .001; const over = (a, b) => a.start < b.start + b.dur - EPS && b.start < a.start + a.dur - EPS;
export const trackIdx = (P, id) => P.tracks.findIndex(t => t.id === id);
export const isFree = (P, trackId, c) => !P.clips.some(o => o.track === trackId && o.id !== c.id && over(o, c));
export function addTrack(P, type, name) { const n = P.tracks.filter(t => t.type === type).length + 1, T = { id: uid('t'), type, name: name || { video: 'Video', audio: 'Audio', text: 'Text', motion: 'Motion', adjust: 'Adjust' }[type] + ' ' + n }; const i = P.tracks.findIndex(t => t.type === type); if (type === 'audio') P.tracks.push(T); else P.tracks.splice(i < 0 ? 0 : i, 0, T); return T; }
/** Put a clip on the wanted track if there is room, else the next free compatible track, else a new one. */
export function place(P, c, want) { const type = trackTypeFor(c), ok = P.tracks.filter(t => t.type === type && !t.locked), w = ok.find(t => t.id === want); let T = w && isFree(P, w.id, c) ? w : null; if (!T) { const pref = type === 'audio' ? (c.role === 'music' || PROC[c.mediaId]?.role === 'music' ? 'Music' : PROC[c.mediaId]?.role === 'sfx' ? 'SFX' : 'Voice') : c.role === 'caption' ? 'Captions' : c.type === 'text' ? 'Titles' : null; const order = [...ok].sort((a, b) => (b.name === pref) - (a.name === pref) || (type === 'video' ? trackIdx(P, b.id) - trackIdx(P, a.id) : 0)); /* Voice stays clear for speech and Captions for captions; anything else gets its own track */ const role = c.role === 'music' || c.role === 'sfx' ? c.role : PROC[c.mediaId]?.role, keepOff = t => type === 'audio' && role && (t.name === 'Voice' || t.name === (role === 'sfx' ? 'Music' : 'SFX')) || type === 'text' && c.role !== 'caption' && t.name === 'Captions'; T = order.find(t => !keepOff(t) && isFree(P, t.id, c)) || addTrack(P, type, role ? { sfx: 'SFX', music: 'Music' }[role] + ' ' + (P.tracks.filter(t => t.name.startsWith({ sfx: 'SFX', music: 'Music' }[role])).length + 1) : undefined); } c.track = T.id; if (!P.clips.includes(c)) P.clips.push(c); return c; }
export function mediaClip(m, o = {}) { if (m.proc) return audio(m.id, { name: m.name, dur: m.role === 'music' ? Math.min(30, m.dur) : m.dur, volume: m.role === 'music' ? 60 : 80, role: m.role, ...o }); if (m.kind === 'audio') return audio(m.id, { name: m.name, dur: m.dur, ...o }); return { id: uid(), type: m.kind, name: m.name, mediaId: m.id, start: 0, dur: m.kind === 'image' ? 4 : m.dur, in: 0, x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, volume: 100, fit: 'cover', ...o }; }
export function split(P, id, t) { const c = P.clips.find(x => x.id === id); if (!c || t <= c.start + .04 || t >= c.start + c.dur - .04) return null; const at = t - c.start, b = clone(c); b.id = uid(); b.start = t; b.dur = c.dur - at; b.in = (c.in || 0) + at * (c.speed || 1); if (b.kf) for (const p in b.kf) b.kf[p] = b.kf[p].map(k => ({ ...k, t: round(k.t - at, 4) })); if (b.anim) b.anim.in = 'none'; if (c.anim) c.anim.out = 'none'; if (c.fadeOut) c.fadeOut = 0; if (b.fadeIn) b.fadeIn = 0; delete b.trans; c.dur = at; P.clips.push(b); return b; }
export const locked = (P, c) => P.tracks.find(t => t.id === c.track)?.locked;
export function remove(P, ids) { P.clips = P.clips.filter(c => !ids.includes(c.id) || locked(P, c)); }
export function duplicate(P, ids) { const out = []; for (const id of ids) { const c = P.clips.find(x => x.id === id); if (!c || locked(P, c)) continue; const d = clone(c); d.id = uid(); d.layers?.forEach(l => l.id = uid()); d.start = c.start + c.dur; place(P, d, c.track); out.push(d.id); } return out; }
/** Remove a time range from every track and close the gap. Continuous music is shortened, not cut up. */
export function cutRange(P, a, b) { const d = b - a; if (d < .02) return 0; for (const c of [...P.clips]) { const e = c.start + c.dur; if (c.role === 'music') {
      const close=t=> t<=a?t:Math.max(a,t-d);
      c.start=close(c.start); c.dur=close(e)-c.start; continue;
    } if (e <= a + EPS) continue; if (c.start >= b - EPS) { c.start -= d; continue; } if (c.start < a && e > b) { const r = split(P, c.id, b); if (r) { c.dur = a - c.start; r.start = a; } else c.dur = a - c.start; } else if (c.start < a) c.dur = a - c.start; else if (e > b) { const cut = b - c.start, nd = c.dur - cut; c.in = (c.in || 0) + cut * (c.speed || 1); if (c.kf) for (const p in c.kf) c.kf[p] = c.kf[p].map(k => ({ ...k, t: round(k.t - cut, 4) })); c.start = a; c.dur = nd; if (c.anim) c.anim.in = 'none'; } else c.dead = 1; } P.clips = P.clips.filter(c => !c.dead && c.dur > .04); for (const m of P.markers) if (m.t >= b) m.t -= d; else if (m.t > a) m.t = a; return d; }
export function rippleDelete(P, id) { const c = P.clips.find(x => x.id === id); if (!c || locked(P, c)) return; const e = c.start + c.dur; P.clips = P.clips.filter(x => x !== c); for (const o of P.clips) if (o.track === c.track && o.start >= e - EPS) o.start -= c.dur; }
export function closeGaps(P, trackId) { let at = 0; for (const c of P.clips.filter(c => c.track === trackId).sort((a, b) => a.start - b.start)) { c.start = at; at += c.dur; } }

/** Measured silence removal: cuts wherever the clip's own audio is below the threshold. */
export function removeSilence(P, opts = {}) {
  // A silent microphone cannot authorize a cut through another speaker.
  // Split at every boundary, then intersect quiet spans of all active voices.
  const tracks = new Map(P.tracks.map(t=>[t.id,t]));
  const solo = P.tracks.some(t=>t.solo);
  const voices = [], points = new Set(), analysis = new Map();
  for (const c of P.clips) {
    const tr=tracks.get(c.track);
    if (!tr || tr.muted || (solo && !tr.solo) || c.off || c.muted ||
        !['video','audio'].includes(c.type) || PROC[c.mediaId] ||
        ['music','sfx'].includes(c.role) || !bufferOf(c.mediaId)) continue;
    if (!analysis.has(c.mediaId)) analysis.set(c.mediaId, analyse(c.mediaId,opts));
    const A=analysis.get(c.mediaId);
    if (!A) continue;
    const sp=c.speed||1, off=c.in||0, start=c.start, end=start+c.dur;
    points.add(start); points.add(end);
    const quiet=[];
    for (const [a,b] of A.silent) {
      const lo=Math.max(start,start+(a-off)/sp), hi=Math.min(end,start+(b-off)/sp);
      if (hi<=lo)continue;
      points.add(lo);points.add(hi);quiet.push([lo,hi]);
    }
    voices.push({start,end,quiet,selected:!opts.ids?.length || opts.ids.includes(c.id)});
  }
  if (!voices.some(v=>v.selected)) return {removed:0,cuts:0,none:true};
  const bounds=[...points].sort((a,b)=>a-b), keep=[];
  for(let i=1;i<bounds.length;i++){
    const a=bounds[i-1], b=bounds[i], mid=(a+b)/2;
    const active=voices.filter(v=>v.start<=mid && mid<v.end);
    if(!active.some(v=>v.selected) || !active.every(v=>v.quiet.some(([l,r])=>l<=mid && mid<r)))continue;
    if(keep.length && keep.at(-1)[1]===a) keep.at(-1)[1]=b;
    else keep.push([a,b]);
  }
  let cuts=0, removed=0;
  const total=duration(P);
  for (const [a,b] of keep.reverse()) {
    if(b-a<=.12 || total-removed-(b-a)<.5)continue;
    const delta=cutRange(P,a,b);
    if(delta>0){removed+=delta;cuts++;}
  }
  return {removed,cuts};
}
/** Speech segments on the timeline, measured from audio. */
export function speechOnTimeline(P) { const out = []; for (const c of P.clips) { if (!(c.type === 'video' || c.type === 'audio' && !PROC[c.mediaId]) || c.off) continue; const A = analyse(c.mediaId); if (!A) continue; const sp = c.speed || 1, a0 = c.in || 0, a1 = a0 + c.dur * sp; for (const [a, b] of A.speech) { const s = Math.max(a, a0), e = Math.min(b, a1); if (e - s > .15) out.push([c.start + (s - a0) / sp, c.start + (e - a0) / sp]); } } out.sort((a, b) => a[0] - b[0]); const M = []; for (const r of out) { const l = M[M.length - 1]; if (l && r[0] - l[1] < .06) l[1] = Math.max(l[1], r[1]); else M.push([...r]); } return M; }
const chunks = (s, n) => { const out = []; for (const sent of s.replace(/\s+/g, ' ').trim().split(/(?<=[.!?।])\s+/)) { const w = sent.split(' ').filter(Boolean), parts = Math.max(1, Math.ceil(w.length / n)), per = Math.ceil(w.length / parts); for (let i = 0; i < w.length; i += per) out.push(w.slice(i, i + per).join(' ')); } return out; };
/** Lay a script over the detected speech, in proportion to word length. */
export function captionsFromScript(P, script, style = 'box', per = 6) { P.clips = P.clips.filter(c => c.role !== 'caption'); let seg = speechOnTimeline(P); if (!seg.length) seg = [[0.1, Math.max(1, P.clips.length ? duration(P) - .1 : script.split(/\s+/).length / 2.6)]]; const sents = script.replace(/\s+/g, ' ').trim().split(/(?<=[.!?।])\s+/).filter(Boolean); if (sents.length > 1 && sents.length === seg.length) { /* one sentence per spoken section: align exactly */ let n = 0; sents.forEach((s, i) => { const L = chunks(s, per), tot = L.reduce((a, b) => a + b.length + 2, 0); let at = seg[i][0]; for (const t of L) { const d = (seg[i][1] - seg[i][0]) * (t.length + 2) / tot; place(P, caption(t, at, d, style, P)); at += d; n++; } }); return n; } const C = chunks(script, per), W = C.map(c => c.length + 4), sum = W.reduce((a, b) => a + b, 0) || 1, T = seg.reduce((s, [a, b]) => s + b - a, 0); const at = x => { for (const [a, b] of seg) { if (x <= b - a + 1e-6) return a + x; x -= b - a; } return seg.at(-1)[1]; }; let x = 0; C.forEach((t, i) => { const d = W[i] / sum * T, s = at(x + .001), e = Math.max(s + .3, at(x + d - .002)); place(P, caption(t, s, e - s, style, P)); x += d; }); return C.length; }
export function captionSlots(P, style) { P.clips = P.clips.filter(c => c.role !== 'caption'); const seg = speechOnTimeline(P); let n = 0; for (const [a, b] of seg) { const k = Math.max(1, Math.round((b - a) / 2.6)); for (let i = 0; i < k; i++) { place(P, caption('Type caption ' + ++n, a + (b - a) / k * i, (b - a) / k, style, P)); } } return n; }
export function setCaptionStyle(P, style) { let n = 0; for (const c of P.clips) if (c.role === 'caption') { for (const k of ['box', 'boxOp', 'boxLines', 'boxR', 'pad', 'karaoke', 'hlBox', 'hlColor', 'stroke', 'strokeW', 'shadow', 'ls']) delete c[k]; const s = clone(CAPTIONS[style][1]); Object.assign(c, s, { size: s.size * Math.min(P.w, P.h) / 1080, capStyle: style }); n++; } return n; }
export function parseSRT(s) { const T = x => { const m = x.trim().match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/); return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0').slice(0, 3) / 1000 : 0; }; return s.replace(/\r/g, '').split(/\n\n+/).map(b => { const L = b.split('\n'), i = L.findIndex(l => l.includes('-->')); if (i < 0) return null; const [a, e] = L[i].split('-->').map(T); return { a, e, t: L.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').trim() }; }).filter(x => x?.t && x.e > x.a); }
export function toSRT(P) { const f = t => { const ms = Math.round(t * 1000), p = (n, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(ms / 3.6e6))}:${p(Math.floor(ms / 6e4) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; }; return P.clips.filter(c => c.role === 'caption').sort((a, b) => a.start - b.start).map((c, i) => `${i + 1}\n${f(c.start)} --> ${f(c.start + c.dur)}\n${c.text}\n`).join('\n'); }

export const ASPECTS = { '16:9': [1920, 1080, 'YouTube'], '9:16': [1080, 1920, 'Reels'], '1:1': [1080, 1080, 'Social post'], '4:5': [1080, 1350, 'Instagram feed'] };
export const aspectName = P => Object.keys(ASPECTS).find(k => Math.abs(ASPECTS[k][0] / ASPECTS[k][1] - P.w / P.h) < .01) || 'Custom';
export function setSize(P, w, h) { w = clamp(Math.round(w / 2) * 2, 64, 4096); h = clamp(Math.round(h / 2) * 2, 64, 4096); const rx = w / P.w, ry = h / P.h, rs = Math.min(w, h) / Math.min(P.w, P.h); if (rx === 1 && ry === 1) return; const mul = (c, p, r) => { if (c[p] != null) c[p] = round(c[p] * r, 2); c.kf?.[p]?.forEach(k => k.v = round(k.v * r, 2)); }; for (const c of P.clips) { if (!isVisual(c)) continue; mul(c, 'x', rx); mul(c, 'y', ry); if (c.type === 'text') { c.size = round(c.size * rs, 1); if (c.pad) c.pad *= rs; if (c.strokeW) c.strokeW *= rs; } if (c.type === 'shape' || c.type === 'chart') { mul(c, 'w', rs); mul(c, 'h', rs); if (c.size) c.size *= rs; } if (c.role === 'caption') c.y = h * (h > w ? .285 : .37); } P.w = w; P.h = h; }
export function applyBrand(P, b, { fonts = true, captions = true, mark = true, bg = true } = {}) { P.brandId = b.id; P.brand = clone(b); const each = c => { if (c.type === 'text' && fonts) c.font = c.role === 'caption' || c.font === '@body' || c.font === 'Inter' ? '@body' : c.font === '@head' || !['Courier New'].includes(c.font) ? '@head' : c.font; c.layers?.forEach(each); }; P.clips.forEach(each); if (captions && CAPTIONS[b.caption]) setCaptionStyle(P, b.caption); if (bg) P.bg = '@primary'; if (mark) setWatermark(P, b.watermark); }
export function setWatermark(P, on) { P.clips = P.clips.filter(c => c.role !== 'watermark'); if (!on || !P.clips.length) return; const u = Math.min(P.w, P.h) / 1080, d = duration(P), b = P.brand; const o = { role: 'watermark', name: 'Watermark', start: 0, dur: d, opacity: 78, x: round(P.w * .5 - 190 * u), y: round(-P.h * .5 + 74 * u) }; const c = b.logo && mediaOf(b.logo) ? mediaClip(mediaOf(b.logo), { ...o, fit: 'contain', scale: 16 }) : text(b.wordmark || b.name, { ...o, size: 34 * u, weight: 600, anim: { in: 'none', out: 'none' }, shadow: { on: true, color: '#000000', op: 60, blur: 10, x: 0, y: 2 } }); place(P, c); }

export function addMusic(P, id = 'music:uplift', vol = 55) { P.clips = P.clips.filter(c => c.role !== 'music'); return place(P, audio(id, { name: PROC[id].name, role: 'music', start: 0, dur: duration(P), volume: vol, fadeIn: .4, fadeOut: 1.2 })); }
export function duck(P, low = 22, high = 60) { const seg = speechOnTimeline(P); let n = 0; for (const m of P.clips.filter(c => c.role === 'music')) { if (!seg.length) continue; m.kf = { ...m.kf, volume: [] }; for (const [a, b] of seg) { const s = a - m.start, e = b - m.start; if (e < 0 || s > m.dur) continue; const l = m.kf.volume.at(-1); if (l && s - .25 <= l.t) { m.kf.volume.pop(); m.kf.volume.pop(); } else { setKf(m, 'volume', Math.max(0, s - .25), high); } setKf(m, 'volume', Math.max(0, s), low); setKf(m, 'volume', e, low); setKf(m, 'volume', e + .4, high); n++; } } return n; }
export const cutsOf = P => { const T = P.tracks.filter(t => t.type === 'video').map(t => t.id), s = new Set(); for (const c of P.clips) if (T.includes(c.track) && c.start > .2) s.add(round(c.start, 2)); return [...s].sort((a, b) => a - b); };
export function sfxOnCuts(P, k = 'whoosh', gap = 2.2) { let last = -9, n = 0; for (const t of cutsOf(P)) if (t - last > gap) { place(P, audio('sfx:' + k, { name: PROC['sfx:' + k].name, start: Math.max(0, t - .12), dur: PROC['sfx:' + k].dur, volume: 50, role: 'sfx' })); last = t; n++; } return n; }
export function transitionsOnCuts(P, type = 'fade', dur = .4, gap = 0) { let n = 0; for (const T of P.tracks.filter(t => t.type === 'video')) { let last = -9; const L = P.clips.filter(c => c.track === T.id).sort((a, b) => a.start - b.start); L.forEach((c, i) => { const p = L[i - 1]; if (p && Math.abs(p.start + p.dur - c.start) < .06 && !c.trans && c.start - last >= gap) { c.trans = { type, dur: Math.min(dur, c.dur / 2, p.dur / 2) }; n++; last = c.start; } }); } return n; }
export function zoomAt(P, t, amt = 118, dur = 2.4) { const d = Math.min(dur, Math.max(.6, duration(P) - t)); return place(P, adjust({ name: 'Smooth zoom', start: t, dur: d, kf: { scale: [{ t: 0, v: 100, e: 'inOut' }, { t: d * .35, v: amt, e: 'inOut' }, { t: d * .75, v: amt, e: 'inOut' }, { t: d, v: 100, e: 'inOut' }] } })); }
export function punchIns(P, amt = 112) { let n = 0; for (const T of P.tracks.filter(t => t.type === 'video')) P.clips.filter(c => c.track === T.id && (c.type === 'video' || c.type === 'image' || c.type === 'graphic') && !c.kf?.scale).sort((a, b) => a.start - b.start).forEach((c, i) => { if (c.dur < .5) return; const s = c.scale || 100; c.kf = { ...c.kf, scale: i % 2 ? [{ t: 0, v: s * amt / 100, e: 'inOut' }, { t: c.dur, v: s * (amt - 5) / 100 }] : [{ t: 0, v: s, e: 'inOut' }, { t: c.dur, v: s * (1 + (amt - 100) / 180) }] }; n++; }); return n; }
export function shiftAll(P, d) { for (const c of P.clips) c.start += d; for (const m of P.markers) m.t += d; }
export function intro(P, d = 3) { shiftAll(P, d); place(P, graphic('aurora', { name: 'Intro background', role: 'intro', start: 0, dur: d })); const c = makeTemplate(P.brand?.intro || 'logo', P.brand, d); c.start = 0; c.role = 'intro'; place(P, c); place(P, audio('sfx:impact', { name: 'Impact', start: .25, dur: 1.1, volume: 55 })); const m = P.clips.find(c => c.role === 'music'); if (m) { m.start = 0; m.dur += d; } return c; }
export function outro(P, d = 3.5) { const s = duration(P); const last = P.clips.filter(c => c.role === 'music'); place(P, graphic('aurora', { name: 'Outro background', role: 'outro', start: s, dur: d, trans: { type: 'fade', dur: .4 } })); const c = makeTemplate(P.brand?.outro || 'cta', P.brand, d); c.start = s; c.role = 'outro'; place(P, c); last.forEach(m => m.dur += d); return c; }
export function hook(P, line, d = 2.6) { return place(P, text(line, { name: 'Hook', role: 'hook', start: 0, dur: Math.min(d, duration(P)), size: 128 * Math.min(P.w, P.h) / 1080, weight: 800, y: -P.h * .27, lh: 1.02, anim: { in: 'words', out: 'fade', inD: .8, outD: .3, ease: 'out' }, box: '@primary', boxOp: 82, boxLines: true, pad: 26, boxR: 12 })); }
export function infographic(P, t, data) { const c = makeTemplate('chart', P.brand, 5); if (data?.length) c.layers.find(l => l.type === 'chart').data = data; c.start = t; c.scale = P.h > P.w ? 92 : 88; return place(P, c); }
export function broll(P, words = '', every = 6, list) { const T = P.clips.filter(c => c.type === 'video' || c.type === 'graphic' && c.role !== 'broll'), D = duration(P), order = list || pickScenes(words); let n = 0; for (let t = Math.min(every * .6, D * .3); t < D - 2.4; t += every, n++) { if (!T.length && !D) break; place(P, graphic(order[n % order.length], { name: 'B-roll: ' + order[n % order.length], role: 'broll', start: round(t, 2), dur: 2.2, trans: { type: 'fade', dur: .3 }, anim: { in: 'none', out: 'fade', outD: .3, inD: .3, ease: 'out' } }), P.tracks.find(t => t.name === 'Video 2')?.id); } return n; }
const WORDS = { train: /metro|train|commut|transit|rail/i, metro: /route|line|station|map|stop/i, area: /near|locat|area|locality|where|pin|demand/i, homes: /home|house|villa|propert|plot|buy|rent/i, interior: /interior|room|flat|apartment|walk|kitchen|bhk|tour|living/i, skyline: /city|bengaluru|bangalore|growth|skyline|market|tower/i, road: /road|drive|highway|connect|travel/i, grid: /data|price|percent|chart|number|compare|roi|cost/i, bokeh: /luxury|premium|night|celebrat|brand/i };
export function pickScenes(s) { const L = Object.keys(WORDS).filter(k => WORDS[k].test(s || '')); return [...L, ...['homes', 'skyline', 'interior', 'area', 'road'].filter(k => !L.includes(k))]; }
export function fit(P, max) { const before = duration(P); if (before <= max + .05) return { before, after: before }; const over = before - max, end = P.clips.filter(c => c.role === 'outro' || /cta|closing/i.test(c.name)); const tail = end.length ? before - Math.min(...end.map(c => c.start)) : 0; if (tail && tail < max * .4) cutRange(P, before - tail - over, before - tail); else cutRange(P, max, before + 1); return { before, after: duration(P) }; }
export function speedAll(P, r) { const s = 1 / r; for (const c of P.clips) { c.start *= s; c.dur *= s; if (c.role !== 'music') c.speed = (c.speed || 1) * r; if (c.kf) for (const p in c.kf) c.kf[p].forEach(k => k.t *= s); } P.markers.forEach(m => m.t *= s); }
export const look = (c, k) => Object.assign(c, clone(LOOKS[k][1]));
export function gradeAll(P, k) { P.clips = P.clips.filter(c => c.role !== 'grade'); const a = place(P, adjust({ name: 'Look: ' + LOOKS[k][0], role: 'grade', start: 0, dur: duration(P) })); return look(a, k); }
/** No edit may leave two clips on top of each other on one track: whichever clip the edit changed moves to a free track. */
export function resolveOverlaps(P, before) { const B = new Map(before.clips.map(c => [c.id, c])), touched = c => { const b = B.get(c.id); return !b || b.start !== c.start || b.dur !== c.dur || b.track !== c.track; }; for (const T of [...P.tracks]) { const L = P.clips.filter(c => c.track === T.id).sort((a, b) => a.start - b.start); let last = null; for (const c of L) { if (last && c.start < last.start + last.dur - .005) { const mv = touched(c) || !touched(last) ? c : last; const was = T.locked; place(P, mv, null); T.locked = was; if (mv === last) last = c; } else last = c; } } }
setResolver(resolveOverlaps);
export { chart, clamp };
