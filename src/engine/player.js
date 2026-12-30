// Playback clock. Audio time drives the picture; React never re-renders per frame.
import { S, onProject, set } from './store.js';
import { actx, startAudio, stopAudio, setVolume, level } from './audio.js';
import { previewEnv, pauseVideos, preroll, onFrameReady } from './media.js';
import { renderFrame, isVisual } from './render.js';
import { clamp } from './util.js';
let playRequest=0, wall=null;
let t = 0, playing = false, when = 0, from = 0, raf = 0, canvas = null, dirty = true, loop = false, vol = .9, range = null, fpsN = 0, fpsT = 0;
const subs = new Set(), states = new Set(); export const onTime = f => (subs.add(f), f(t), () => subs.delete(f)); export const onPlay = f => (states.add(f), () => states.delete(f));
export const time = () => t; export const isPlaying = () => playing; export const stats = { fps: 0, ms: 0 }; const env = previewEnv(() => playing);
export const source = env;
const tell = () => subs.forEach(f => f(t));
export function attach(cv) { canvas = cv; paint(); return () => { if (canvas === cv) canvas = null; }; }
export function paint() { dirty = true; if (!raf) raf = requestAnimationFrame(tick); }
function draw() { const P = S.project; if (!canvas || !P) return; const s = performance.now(), base = S.pending && S.pending.show === 'before' ? S.pending.before : P, show = S.view === 'motion' && S.motionSolo && S.compId ? { ...base, bg: '#111114', clips: base.clips.filter(c => c.id === S.compId) } : base; const q = S.quality, w = Math.max(2, Math.round(show.w * q)), h = Math.max(2, Math.round(show.h * q)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } const ctx = canvas.getContext('2d'); renderFrame(ctx, show, clamp(t, 0, Math.max(0, base.duration - .001)), { ...env, fast: playing && S.quality < .5 }); stats.ms = performance.now() - s; fpsN++; if (s - fpsT > 1000) { stats.fps = Math.round(fpsN * 1000 / (s - fpsT)); fpsN = 0; fpsT = s; }
  if (playing) { const live = new Set(show.clips.filter(c => c.type === 'video' && t >= c.start - .1 && t < c.start + c.dur + .6).map(c => c.id)); const hot = new Set([...live].filter(id => { const c = show.clips.find(x => x.id === id); return t >= c.start && t < c.start + c.dur; })); pauseVideos(hot); preroll(show, t); } }
function tick() { raf = 0; const P = S.project; if (playing && P) { const c = actx(); t = from + Math.max(0, c.currentTime - when); const end = range ? range[1] : P.duration; if (t >= end) { if (loop || range) { seek(range ? range[0] : 0); return; } t = end; pause(); } tell(); draw(); } else if (dirty) { dirty = false; draw(); } if (playing && !raf) raf = requestAnimationFrame(tick); }
export async function play(r) { const ticket=++playRequest; const P = S.project; if (!P) return; range = r || null; if (range && (t < range[0] || t >= range[1])) t = range[0]; if (!range && t >= P.duration - .03) t = 0; const c = actx(); try { if (c.state !== 'running') await Promise.race([c.resume(), new Promise(r => setTimeout(r, 400))]); } catch { } if(ticket!==playRequest || S.project!==P)return; setVolume(vol); from = t; when = startAudio(P, t); if(c.state!=='running') wallClock(); playing = true; states.forEach(f => f(true)); if (!raf) raf = requestAnimationFrame(tick); }
function wallClock() {
  clearInterval(wall); set({audioBlocked:true});
  const start=performance.now(), base=t;
  wall=setInterval(()=>{
    const c=actx();
    if(!playing || c.state==='running'){
      clearInterval(wall);wall=null;
      if(playing){set({audioBlocked:false});from=t;when=startAudio(S.project,t);}
      return;
    }
    from=base+(performance.now()-start)/1000;when=c.currentTime;
  },16);
}
export function pause() { ++playRequest; clearInterval(wall); wall=null;clearTimeout(re);playing = false; range = null; stopAudio(); pauseVideos(); states.forEach(f => f(false)); paint(); }
export const toggle = () => playing ? pause() : play();
export function seek(x, keep) { const P = S.project; if (!P) return; t = clamp(x, 0, P.duration); if (playing) { from = t; when = startAudio(P, t); if(wall)wallClock(); } tell(); paint(); }
export const step = n => { const f = S.project?.fps || 30; if (playing) pause(); seek(Math.round(t * f + n) / f); };
export const setLoop = v => loop = v; export const getLoop = () => loop; export const setVol = v => { vol = v; setVolume(v); }; export const getVol = () => vol; export { level };
let re; onProject((P, opened) => { if (opened) { pause(); t = 0; tell(); } if (t > P.duration) { t = P.duration; tell(); } paint(); if (playing) { clearTimeout(re); re = setTimeout(() => { if (playing) { from = t; when = startAudio(S.project, t); } }, 90); } });
onFrameReady(paint); document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
export const clipAtPlayhead = () => S.project?.clips.filter(c => isVisual(c) && t >= c.start && t < c.start + c.dur) || [];
