import {transitionTime} from './util.js';
// Media library: import, storage, video frame sources, shot detection and colour measurement.
import { S, set, idb, toast, persistent } from './store.js';
import { uid, abortErr, wait } from './util.js';
import { decode, dropBuffer, PROC } from './audio.js';
const urls = new Map(), images = new Map(), vids = new Map();
export const mediaOf = id => S.media[id] || PROC[id];
const ev = (el, name, ms = 9000) => new Promise((r, j) => { const t = setTimeout(() => { off(); j(new Error('Timed out reading the file')); }, ms), ok = () => { off(); r(); }, bad = () => { off(); j(new Error('This browser cannot decode the file')); }, off = () => { clearTimeout(t); el.removeEventListener(name, ok); el.removeEventListener('error', bad); }; el.addEventListener(name, ok); el.addEventListener('error', bad); });
const mkVideo = async url => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url; await ev(v, 'loadeddata', 15000); return v; };
const shot = (src, w, h) => { const c = document.createElement('canvas'); c.width = 240; c.height = Math.round(240 * h / w); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .7); };
export const seek = async (v, t) => { t = Math.max(0, Math.min(t, (v.duration || 1e9) - .02)); if (Math.abs(v.currentTime - t) < .0005 && v.readyState >= 2) return; const p = ev(v, 'seeked', 6000); v.currentTime = t; await p; };

export async function importFile(file, { quiet } = {}) {
  let kind = file.type.split('/')[0]; if (!['video', 'image', 'audio'].includes(kind)) { const e = file.name.split('.').pop().toLowerCase(); kind = ['mp4', 'webm', 'mov', 'm4v', 'mkv'].includes(e) ? 'video' : ['mp3', 'wav', 'm4a', 'ogg', 'aac', 'flac'].includes(e) ? 'audio' : ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif'].includes(e) ? 'image' : null; }
  if (!kind) throw new Error(`${file.name}: unsupported file type`); const id = uid('m'), url = URL.createObjectURL(file); urls.set(id, url); const m = { id, name: file.name, kind, size: file.size, type: file.type, at: Date.now() };
  try {
    if (kind === 'video') { const v = await mkVideo(url); if (!isFinite(v.duration)) { v.currentTime = 1e7; await ev(v, 'seeked').catch(() => {}); } if (!v.videoWidth) throw new Error('no video picture found'); m.dur = isFinite(v.duration) ? v.duration : v.currentTime; m.w = v.videoWidth; m.h = v.videoHeight; await seek(v, Math.min(1, m.dur / 3)).catch(() => {}); m.thumb = shot(v, m.w, m.h); m.hasAudio = !!await decode(id, file); v.removeAttribute('src'); v.load(); }
    else if (kind === 'image') { const im = new Image(); im.src = url; await im.decode(); m.w = im.naturalWidth || 800; m.h = im.naturalHeight || 800; m.thumb = shot(im, m.w, m.h); images.set(id, im); m.dur = 4; if (file.type === 'image/svg+xml' || /png|webp/.test(file.type)) { const c = document.createElement('canvas'); c.width = 240; c.height = Math.round(240 * m.h / m.w); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); m.thumb = c.toDataURL('image/png'); } }
    else { const b = await decode(id, file); if (!b) throw new Error('no readable audio'); m.dur = b.duration; m.hasAudio = true; }
  } catch (e) { URL.revokeObjectURL(url); urls.delete(id); throw new Error(`${file.name}: ${e.message}`); }
  set(s => ({ media: { ...s.media, [id]: m } })); try { await idb.put('media', id, { meta: m, blob: file }); } catch { if (!quiet) toast('Imported, but browser storage is full. This file will need re-importing after a reload.', 'warn'); } return m;
}
export async function importFiles(files, opts) { const out = []; for (const f of files) { try { out.push(await importFile(f, opts)); } catch (e) { toast(e.message, 'error'); } } return out; }
export async function loadMedia() { const all = await idb.all('media').catch(() => []) || [], media = {}; for (const { meta, blob } of all) { media[meta.id] = meta; urls.set(meta.id, URL.createObjectURL(blob)); } set(s=>({media:{...media,...s.media}})); for (const { meta, blob } of all) if (meta.kind !== 'image' && meta.hasAudio !== false) { await decode(meta.id, blob); set({ mediaTick: Math.random() }); } }
export async function removeMedia(id) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); images.delete(id); dropBuffer(id); for (const [k, v] of vids) if (k.startsWith(id + '|')) { v.el?.pause(); vids.delete(k); } set(s => { const media = { ...s.media }; delete media[id]; return { media }; }); await idb.del('media', id).catch(() => {}); }
export const urlOf = id => urls.get(id); export const storageOk = () => persistent;

/* ---------- live preview sources ---------- */
let repaint = () => {}; export const onFrameReady = f => repaint = f;
function image(id) { let im = images.get(id); if (!im && urls.has(id)) { im = new Image(); im.onload = () => repaint(); im.src = urls.get(id); images.set(id, im); } return im?.complete && im.naturalWidth ? im : null; }
function slot(c) { const k = c.mediaId + '|' + c.id; let s = vids.get(k); if (!s) { const url = urls.get(c.mediaId); if (!url) return null; const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.preload = 'auto'; el.src = url; s = { el, used: performance.now() }; el.addEventListener('seeked', () => repaint()); el.addEventListener('loadeddata', () => repaint()); vids.set(k, s); if (vids.size > 8) { const old = [...vids].sort((a, b) => a[1].used - b[1].used)[0]; old[1].el.pause(); old[1].el.removeAttribute('src'); old[1].el.load(); vids.delete(old[0]); } } s.used = performance.now(); return s; }
export const previewEnv = playing => ({ media: mediaOf, source(c, src) { if (c.type === 'image') return image(c.mediaId); const s = slot(c); if (!s) return null; const v = s.el, sp = c.speed || 1, T = Math.min(src, (v.duration || 1e9) - .03); if (playing()) { const drift = v.currentTime - T; if (v.playbackRate !== sp) try { v.playbackRate = sp; } catch { } if (v.paused) { if (Math.abs(drift) > .05) v.currentTime = T; v.play().catch(() => {}); } else if (Math.abs(drift) > .22 && !v.seeking) v.currentTime = T; } else { if (!v.paused) v.pause(); if (Math.abs(v.currentTime - T) > .012 && !v.seeking) v.currentTime = T; } return v.readyState >= 2 ? v : null; } });
export const pauseVideos = ids => vids.forEach((s, k) => { if (!ids || !ids.has(k.split('|')[1])) s.el.pause(); });
export function preroll(P, t) { for (const c of P.clips) if (c.type === 'video' && c.start > t && c.start < t + 1.2) { const s = slot(c); if (s && s.el.paused && Math.abs(s.el.currentTime - (c.in || 0)) > .03 && !s.el.seeking) s.el.currentTime = c.in || 0; } }

/* ---------- frame-accurate sources for export and analysis ---------- */
export async function exportSource() {
  // Only retire decoders after the whole active set is known. A transition
  // needs both the outgoing and incoming source on the same frame.
  const els = new Map();
  const release = (id, v) => { v.removeAttribute('src'); v.load(); els.delete(id); };
  const offline = c => new Error('Missing media: ' + c.name + '. Relink it before exporting.');
  return {
    async prepare(P, t) {
      const active = new Map(), jobs = [];
      function collect(c, local) {
        if (c.off || c.hidden) return;
        const src = (c.in || 0) + local * (c.speed || 1);
        if(c.type==='comp') {
          for(const l of c.layers) if(src>=l.start && src<l.start+l.dur) collect(l,src-l.start);
        } else if(c.type==='video') active.set(c.id,{c,src});
        else if(c.type==='image' && !image(c.mediaId)){
          const im=images.get(c.mediaId);
          if(!im)throw offline(c);
          jobs.push(im.decode());
        }
      }
      const visible = new Set(P.tracks.filter(t=>!t.hidden && t.type!=='audio').map(t=>t.id));
      for(const c of P.clips){
        const local=t-c.start;
        if(c.off || !visible.has(c.track) || local<0 || local>=c.dur)continue;
        collect(c,local);
        if(c.trans?.type && c.trans.type!=='none' && local<c.trans.dur){
          const prev=P.clips.find(o=>o.track===c.track && o!==c && !o.off && Math.abs(o.start+o.dur-c.start)<.06);
          if(prev)collect(prev, transitionTime(prev,local));
        }
      }
      for(const [id,v] of els)if(!active.has(id))release(id,v);
      for(const [id,{c,src}] of active){
        const url=urls.get(c.mediaId);
        if(!url)throw offline(c);
        jobs.push((async()=>{
          const v=els.get(id) || await mkVideo(url);
          els.set(id,v); await seek(v,src);
        })());
      }
      await Promise.all(jobs);
    },
    env:{strict:true,media:mediaOf,source(c){
      const frame=c.type==='image'?image(c.mediaId):els.get(c.id);
      if(!frame)throw offline(c);
      return frame;
    }},
    close(){for(const [id,v] of els)release(id,v);}
  };
}
/** Samples real frames: finds hard cuts by histogram distance and measures exposure, contrast, saturation and palette. */
export async function analyseVideo(id, { signal, onProgress, step = .4 } = {}) {
  const m = S.media[id], u = urls.get(id); if (!m || !u) throw new Error('Footage is offline'); const c = document.createElement('canvas'); c.width = 48; c.height = 48; const x = c.getContext('2d', { willReadFrequently: true }); const isImg = m.kind === 'image', v = isImg ? null : await mkVideo(u); const n = isImg ? 1 : Math.min(150, Math.max(3, Math.floor(m.dur / step))), cuts = []; let prev, L = 0, L2 = 0, Sa = 0, N = 0; const pal = {};
  try { for (let i = 0; i < n; i++) { if (signal?.aborted) throw abortErr(); const t = isImg ? 0 : i * m.dur / n; if (v) await seek(v, t); x.drawImage(v || images.get(id) || await createImageBitmap((await idb.get('media', id)).blob), 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data, h = new Float32Array(64); for (let k = 0; k < d.length; k += 4) { const r = d[k], g = d[k + 1], b = d[k + 2], l = (.2126 * r + .7152 * g + .0722 * b) / 255; L += l; L2 += l * l; const mx = Math.max(r, g, b); Sa += mx ? (mx - Math.min(r, g, b)) / mx : 0; N++; const q = (r >> 6) * 16 + (g >> 6) * 4 + (b >> 6); h[q]++; pal[q] = pal[q] || [0, 0, 0, 0]; const p = pal[q]; p[0] += r; p[1] += g; p[2] += b; p[3]++; } if (prev) { let dist = 0; for (let k = 0; k < 64; k++) dist += Math.abs(h[k] - prev[k]); if (dist / (2 * 2304) > .42) cuts.push(t); } prev = h; onProgress?.((i + 1) / n); if (isImg) break; } } finally { v?.removeAttribute('src'); v?.load(); }
  const mean = L / N, sd = Math.sqrt(Math.max(0, L2 / N - mean * mean)), sat = Sa / N; return { cuts, mean, contrast: sd, sat, palette: Object.values(pal).sort((a, b) => b[3] - a[3]).slice(0, 5).map(p => '#' + [0, 1, 2].map(i => Math.round(p[i] / p[3]).toString(16).padStart(2, '0')).join('')), grade: { brightness: Math.round(Math.max(-25, Math.min(35, (.47 - mean) * 75))), contrast: Math.round(Math.max(-10, Math.min(28, (.23 - sd) * 130))), saturation: Math.round(Math.max(-15, Math.min(25, (.36 - sat) * 60))) } };
}
export { wait };

export function releasePreview(P) {
  const ids=new Set(P.clips.map(c=>c.id));
  for(const [k,s] of vids)if(ids.has(k.split('|')[1])){
    s.el.pause(); s.el.removeAttribute('src'); s.el.load(); vids.delete(k);
  }
}
