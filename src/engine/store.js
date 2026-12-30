// Central state. Every workspace reads and edits the same project through this module.
import { useSyncExternalStore } from 'react';
import { clone, uid, round } from './util.js';

const subs = new Set();
export let S = {
  ready: false, view: 'home', project: null, sel: [], layerSel: null, compId: null, hist: [], redo: [], histN: 0, saved: 'saved', savedAt: 0,
  leftTab: 'media', tool: 'select', snap: true, zoom: 34, quality: .5, previewZoom: 'fit', aiOpen: false, modal: null, toasts: [], palette: false, guides: false, mobilePane: 'timeline', inspTab: 'props',
  brands: [], projects: [], media: {}, activity: [], renders: [], chat: [], pending: null, orb: 'idle', presets: [], jobs: [], gens: [], storyboard: null, clip: null,
  layout: { left: 292, right: 288, tl: 300, leftOpen: true, rightOpen: true }, caps: { claude: null, downloads: null, dictation: null, inClaude: !!window.claude },
  settings: { fps: 30, autosave: true, defaultAspect: '9:16', density: 'compact', reduceMotion: false, orb3d: true, quality: .5, thumbs: true, confirmAI: true, music: 'uplift', silenceDb: -38, silenceMin: .45, silencePad: .1, exportPreset: 'reel' },
};
export const get = () => S;
export function set(patch) { S = { ...S, ...(typeof patch === 'function' ? patch(S) : patch) }; subs.forEach(f => f()); }
const sub = f => (subs.add(f), () => subs.delete(f));
export const useS = sel => useSyncExternalStore(sub, () => sel(S));
export const useStore = useS;

/* ---------- persistence: IndexedDB, falling back to memory ---------- */
let dbp; const mem = { kv: new Map(), projects: new Map(), media: new Map() }; export let persistent = true;
const open = () => dbp ||= new Promise(r => { try { const q = indexedDB.open('vision-studio', 1); q.onupgradeneeded = () => ['kv', 'projects', 'media'].forEach(n => q.result.createObjectStore(n)); q.onsuccess = () => r(q.result); q.onerror = q.onblocked = () => { persistent = false; r(null); }; } catch { persistent = false; r(null); } });
const tx = async (st, mode, fn) => { const db = await open(); if (!db) return null; return new Promise((r, j) => { try { const t = db.transaction(st, mode), q = fn(t.objectStore(st)); t.oncomplete = () => r(q?.result); t.onerror = t.onabort = () => j(t.error || new Error('Storage write failed')); } catch (e) { j(e); } }); };
export const idb = {
  async get(st, k) { return (await open()) ? tx(st, 'readonly', s => s.get(k)) : mem[st].get(k); },
  async put(st, k, v) { return (await open()) ? tx(st, 'readwrite', s => s.put(v, k)) : void mem[st].set(k, v); },
  async del(st, k) { return (await open()) ? tx(st, 'readwrite', s => s.delete(k)) : void mem[st].delete(k); },
  async all(st) { return (await open()) ? tx(st, 'readonly', s => s.getAll()) : [...mem[st].values()]; },
};
const KV = ['brands', 'activity', 'settings', 'presets', 'gens', 'layout'];
export const saveKv = (...ks) => ks.forEach(k => idb.put('kv', k, clone(S[k])).catch(() => {}));
export async function loadKv() { for (const k of KV) { const v = await idb.get('kv', k).catch(() => null); if (v) set({ [k]: Array.isArray(v) ? v : { ...S[k], ...v } }); } }

/* ---------- toasts and activity ---------- */
export function toast(msg, kind = 'info', action) { const id = uid('t'); set(s => ({ toasts: [...s.toasts.slice(-2), { id, msg, kind, action }] })); setTimeout(() => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })), kind === 'error' ? 8000 : 4200); }
export function logActivity(label, kind = 'edit', status = 'done') { set(s => ({ activity: [{ id: uid('a'), label, kind, status, at: Date.now(), project: s.project?.name }, ...s.activity].slice(0, 80) })); saveKv('activity'); }

/* ---------- history ---------- */
const listeners = new Set(); export const onProject = f => (listeners.add(f), () => listeners.delete(f));
export const duration = P => Math.max(.5, ...(P?.clips || []).filter(c => !c.off).map(c => c.start + c.dur));
function apply(P) { P.duration = round(duration(P), 3); set({ project: P, saved: 'dirty' }); listeners.forEach(f => f(P)); autosave(); }
/** Undoable edit. fn receives a mutable draft; return false to cancel. */
export function edit(label, fn, meta = {}) { if(gest)commit(); if (S.pending) resolvePending(true); const before = S.project; if (!before) return; const d = clone(before); if (fn(d) === false) return; tidy(d, before); set(s => ({ hist: [...s.hist, { label, before, after: d, at: Date.now(), ...meta }].slice(-80), redo: [], histN: s.histN + 1 })); apply(d); return d; }
/** Live gesture: one undo step for a whole drag. */
let gest = null;
export function begin(label) { if(gest)commit(); if (S.pending) resolvePending(true); gest = { label, before: S.project }; }
export function live(fn) { if (!gest) begin('Edit'); const d = clone(S.project); if (fn(d) === false) return; gest.dirty = true; P_setLive(d); }
function P_setLive(d) { d.duration = round(duration(d), 3); set({ project: d, saved: 'dirty' }); listeners.forEach(f => f(d)); }
export function commit(fn) { const g = gest; gest = null; if (!g?.dirty) return; const d = clone(S.project); fn?.(d); tidy(d, g.before); set(s => ({ hist: [...s.hist, { label: g.label, before: g.before, after: d, at: Date.now() }].slice(-80), redo: [], histN: s.histN + 1 })); apply(d); }
export const cancelGesture = () => { if (gest?.dirty) P_setLive(gest.before); gest = null; };
/** AI proposal: the result is shown live but only enters history when accepted. */
export function propose(label, fn, meta = {}) { if (S.pending) resolvePending(true); const before = S.project, d = clone(before), r = fn(d); if (r === false) return null; tidy(d, before); d.duration = round(duration(d), 3); set({ pending: { label, before, after: d, show: 'after', result: r, ...meta }, project: d }); listeners.forEach(f => f(d)); return r ?? true; }
export function resolvePending(ok) { const p = S.pending; if (!p) return; set({ pending: null }); if (ok) { set(s => ({ hist: [...s.hist, { label: p.label, before: p.before, after: S.project, at: Date.now(), ai: true }].slice(-80), redo: [], histN: s.histN + 1 })); apply(clone(S.project)); logActivity(p.label, 'ai', 'accepted'); } else { apply(clone(p.before)); fixSel(); logActivity(p.label, 'ai', 'rejected'); } p.onDone?.(ok); }
export function undo() { if(gest)commit(); if (S.pending) { resolvePending(false); return { label: 'AI proposal' }; } const h = S.hist[S.hist.length - 1]; if (!h) return; const afterSel=[...S.sel];
  const oldIds=new Set(h.after.clips.map(c=>c.id));
  const restored=h.before.clips.filter(c=>!oldIds.has(c.id)).map(c=>c.id);
  set(s => ({ hist: s.hist.slice(0, -1), redo: [...s.redo, {...h,afterSel}], pending: null,sel:restored.length?restored:s.sel })); apply(clone(h.before)); fixSel(); return h; }
export function redo() { if(S.pending)return; const h = S.redo[S.redo.length - 1]; if (!h) return; set(s => ({ redo: s.redo.slice(0, -1), hist: [...s.hist, h],sel:h.afterSel||s.sel })); apply(clone(h.after)); fixSel(); return h; }
export function jumpHistory(n) { if (S.pending) resolvePending(true); while (S.hist.length > n && undo()); while (S.hist.length < n && redo()); }
const fixSel = () => set(s => ({ sel: s.sel.filter(i => s.project.clips.some(c => c.id === i)) }));
/** Reverse one AI edit even if manual edits came later: untouched clips roll back, clips edited since are kept. */
export function undoAI() {
  const i = S.hist.findLastIndex(h => h.ai && !h.reverted); if (i < 0) return null; const h = S.hist[i]; if (i === S.hist.length - 1) { undo(); return { h, kept: 0 }; }
  let kept = 0; const j = JSON.stringify, by = P => new Map(P.clips.map(c => [c.id, c])), B = by(h.before), A = by(h.after);
  edit('Undo AI: ' + h.label, P => { const now = by(P), out = []; for (const c of P.clips) { const a = A.get(c.id), b = B.get(c.id); if (a && j(a) === j(c)) { if (b) out.push(clone(b)); } else { if (a && j(a) !== j(b)) kept++; out.push(c); } } for (const [id, b] of B) if (!A.has(id) && !now.has(id)) out.push(clone(b)); P.clips = out; for (const T of h.before.tracks) if (!P.tracks.some(t => t.id === T.id)) P.tracks.push(clone(T)); if (h.before.w !== h.after.w || h.before.h !== h.after.h) { P.w = h.before.w; P.h = h.before.h; } P.bg = P.bg === h.after.bg ? h.before.bg : P.bg; if (P.brandId === h.after.brandId) { P.brand = h.before.brand; P.brandId = h.before.brandId; } });
  h.reverted = true; return { h, kept };
}
let resolver; export const setResolver = f => resolver = f;
function tidy(P, before) {
  if(before) {
    const locks=new Set(before.tracks.filter(t=>t.locked).map(t=>t.id));
    if(locks.size) {
      const frozen=new Map(before.clips.filter(c=>locks.has(c.track)).map(c=>[c.id,c]));
      P.clips=P.clips.filter(c=>frozen.has(c.id)||!locks.has(c.track)).map(c=>frozen.has(c.id)?clone(frozen.get(c.id)):c);
      for(const [id,c] of frozen)if(!P.clips.some(x=>x.id===id))P.clips.push(clone(c));
    }
  }
 if (before) resolver?.(P, before); for (const c of P.clips) { c.start = Math.max(0, round(c.start, 4)); c.dur = Math.max(.04, round(c.dur, 4)); } P.updated = Date.now(); }

/* ---------- finding things: clips and layers inside comps ---------- */
export const clipOf = (P, id) => P?.clips.find(c => c.id === id);
export const target = (P, id, lid) => { const c = clipOf(P, id); return lid && c?.layers ? c.layers.find(l => l.id === lid) : c; };
export const PAL = { video: 'clipv', image: 'clipv', graphic: 'clipv', text: 'clipt', comp: 'clipm', shape: 'clipm', chart: 'clipm', adjust: 'clipa', audio: 'clips' };

/* ---------- project save/load ---------- */
let timer, thumber; export const setThumber = f => thumber = f;
function autosave() { if (!S.settings.autosave) return; clearTimeout(timer); timer = setTimeout(() => saveProject(), 900); }
export async function saveProject(manual) {
  const P = S.pending ? S.pending.before : S.project; if (!P) return; clearTimeout(timer); set({ saved: 'saving' });
  try { if (!P.thumb || manual || Date.now() - (P.thumbAt || 0) > 20000) { try { P.thumb = thumber?.(P); P.thumbAt = Date.now(); } catch { } }
    await idb.put('projects', P.id, clone(P)); await idb.put('kv', 'last', P.id); if ((S.pending?.before || S.project)===P) set({ saved: persistent ? 'saved' : 'memory', savedAt: Date.now() }); refreshProjects(); if (manual) toast(persistent ? 'Project saved in this browser' : 'Browser storage is blocked here. Use File, Download project to keep your work.', persistent ? 'ok' : 'warn');
  } catch (e) { set({ saved: 'error' }); toast('Could not save: ' + (e?.name === 'QuotaExceededError' ? 'browser storage is full. Remove media in Settings, Storage.' : e?.message || 'storage error'), 'error'); }
}
export async function refreshProjects() { const a = await idb.all('projects').catch(() => []); set({ projects: (a || []).map(p => ({ id: p.id, name: p.name, thumb: p.thumb, updated: p.updated, w: p.w, h: p.h, duration: p.duration, clips: p.clips.length })).sort((a, b) => b.updated - a.updated) }); }
export function openProject(P, view = 'edit') { clearTimeout(timer); gest=null; if (S.project && S.saved === 'dirty' && S.settings.autosave) idb.put('projects', S.project.id, clone(S.pending?.before || S.project)).catch(() => toast('Previous project could not be saved','error')); P = migrate(P); set({ project: P, sel: [], layerSel: null, compId: null, hist: [], redo: [], pending: null, view, saved: 'saved' }); listeners.forEach(f => f(P, true)); idb.put('kv', 'last', P.id).catch(() => {}); }
export async function loadProject(id, view) { const P = await idb.get('projects', id); if (!P) return toast('That project is no longer in this browser', 'error'); openProject(P, view); }
export async function deleteProject(id) { await idb.del('projects', id); refreshProjects(); }
export function migrate(P) { P = clone(P); P.clips ||= []; P.markers ||= []; P.fps ||= 30; P.brand ||= clone(S.brands[0]); const ids = new Set(P.tracks.map(t => t.id)); P.clips = P.clips.filter(c => ids.has(c.track) && c.dur > 0); P.duration = duration(P); return P; }
export function parseProject(text) { let j; try { j = JSON.parse(text); } catch { throw new Error('That file is not valid JSON'); } const P = j?.vision ? j.project : j; if (!P || !Array.isArray(P.tracks) || !Array.isArray(P.clips) || !(P.w > 0) || !(P.h > 0)) throw new Error('That JSON is not a VISION project'); if (P.clips.some(c => typeof c.start !== 'number' || typeof c.dur !== 'number' || !c.type)) throw new Error('The project file has damaged clips'); P.id = uid('p'); P.updated = Date.now(); return P; }

export const newProject = (o = {}) => ({ id: uid('p'), name: 'Untitled project', w: 1080, h: 1920, fps: S.settings.fps, bg: '#0B0B0F', brandId: S.brands[0]?.id, brand: clone(S.brands[0]), tracks: baseTracks(), clips: [], markers: [], created: Date.now(), updated: Date.now(), duration: .5, ...o });
export const baseTracks = () => [{ id: 'T1', type: 'text', name: 'Captions' }, { id: 'T2', type: 'text', name: 'Titles' }, { id: 'M1', type: 'motion', name: 'Motion' }, { id: 'FX', type: 'adjust', name: 'Adjust' }, { id: 'V2', type: 'video', name: 'Video 2' }, { id: 'V1', type: 'video', name: 'Video 1' }, { id: 'A1', type: 'audio', name: 'Voice' }, { id: 'A2', type: 'audio', name: 'Music' }, { id: 'A3', type: 'audio', name: 'SFX' }];
export const trackTypeFor = c => c.type === 'audio' ? 'audio' : c.type === 'text' ? 'text' : c.type === 'adjust' ? 'adjust' : ['comp', 'shape', 'chart'].includes(c.type) ? 'motion' : 'video';
