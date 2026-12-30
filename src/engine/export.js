// Rendering. Frame-accurate WebCodecs first, real-time MediaRecorder + captureStream as the fallback, plus GIF and PNG sequence.
import {Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource, AudioBufferSource} from 'mediabunny'; import { GIFEncoder, quantize, applyPalette } from 'gifenc'; import {FrameArchive} from './pngzip.js';
import { renderFrame } from './render.js'; import { exportSource, previewEnv, releasePreview, mediaOf } from './media.js'; import { mixdown, hasAudio, normalise, bufferOf } from './audio.js'; import { S, set, toast, logActivity } from './store.js'; import { uid, abortErr, safeName, clone } from './util.js';
export const RES = { '480p': 480, '720p': 720, '1080p': 1080, '2K': 1440, '4K': 2160 };
export const dims = (P, res) => { const s = (RES[res] || 1080) / Math.min(P.w, P.h), e = v => Math.max(2, Math.round(v * s / 2) * 2); return [e(P.w), e(P.h)]; };
const AVC = ['avc1.640033', 'avc1.640028', 'avc1.4d0033', 'avc1.4d0028', 'avc1.42003e', 'avc1.42001f'], VPX = ['vp09.00.51.08', 'vp09.00.41.08', 'vp8'];
async function pick(list, w, h, fps, bitrate) { if (!window.VideoEncoder) return null; for (const codec of list) for (const hardwareAcceleration of ['no-preference', 'prefer-software']) { const c = { codec, width: w, height: h, framerate: fps, bitrate, hardwareAcceleration, ...(codec.startsWith('avc') ? { avc: { format: 'avc' } } : {}) }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { } } return null; }
async function pickAudio(fmt, rate) { if (!window.AudioEncoder) return null; for (const codec of fmt === 'mp4' ? ['mp4a.40.2', 'opus'] : ['opus']) { const c = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: rate }; try { if ((await AudioEncoder.isConfigSupported(c)).supported) return c; } catch { } } return null; }
const recType = f => window.MediaRecorder ? (f === 'mp4' ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'] : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']).find(t => MediaRecorder.isTypeSupported(t)) : null;
/** What this browser can genuinely produce for the chosen settings. */
export async function support(P, o) { const [w, h] = dims(P, o.res); if (o.format === 'mov') return { ok: false, why: 'MOV (ProRes) needs a backend renderer such as FFmpeg. Browsers cannot encode it.' }; if (o.format === 'gif' || o.format === 'png') return { ok: true, engine: 'canvas', note: o.format === 'gif' ? 'GIF has no sound and is limited to 15 fps and 480p to keep files usable.' : 'Every frame as a PNG inside a ZIP. No sound.' }; const v = await pick(o.format === 'mp4' ? AVC : VPX, w, h, o.fps, o.bitrate * 1e6), r = recType(o.format); const wanted = o.engine || 'auto'; if (wanted !== 'realtime' && v) { const a = await pickAudio(o.format, o.audio * 1000); return { ok: true, engine: 'webcodecs', v, a, r, note: 'Frame-accurate offline render.' + (P.clips.some(hasAudio) && !a ? ' This browser has no matching audio encoder, so the file will be silent.' : a?.codec === 'opus' && o.format === 'mp4' ? ' Sound uses Opus because this browser has no AAC encoder; some players cannot read it.' : '') }; } if (r) return { ok: true, engine: 'realtime', r, note: 'Records in real time with MediaRecorder. Keep this tab visible. Bitrate and frame rate are targets.' }; return { ok: false, why: `This browser cannot encode ${o.format.toUpperCase()} at ${w} by ${h}. ${o.format === 'mp4' ? 'Try WebM, or a lower resolution.' : 'Try a lower resolution.'}` }; }
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); c.port2.close(); r(); }; c.port2.postMessage(0); });
export async function renderProject(P, o, { signal, onProgress, gate } = {}) {
  const sup = await support(P, o);
  if(o.range && (!(o.range[0]>=0) || !(o.range[1]>o.range[0]) || o.range[1]>P.duration+.001)) throw new Error('Invalid export range');
  for(const c of P.clips){
    if(c.off || (o.range && (c.start>=o.range[1] || c.start+c.dur<=o.range[0])))continue;
    const track=P.tracks.find(t=>t.id===c.track);
    if(!track?.hidden && ['video','image'].includes(c.type) && !mediaOf(c.mediaId)) throw new Error('Missing media: '+c.name+'. Relink it before exporting.');
    if(['gif','png'].includes(o.format))continue;
    const tr=P.tracks.find(t=>t.id===c.track);
    if(c.type==='audio' && hasAudio(c) && !tr?.muted && !bufferOf(c.mediaId))throw new Error('Audio unavailable: '+c.name+'. Relink or mute it before exporting.');
  }
   if (!sup.ok) throw new Error(sup.why); await document.fonts.ready; const range = o.range || [0, P.duration], D = range[1] - range[0]; let [w, h] = dims(P, o.format === 'gif' ? '480p' : o.res); if (o.format === 'gif' && w > 480) { h = Math.round(h * 480 / w / 2) * 2; w = 480; } const fps = o.format === 'gif' ? Math.min(15, o.fps) : o.fps, N = Math.max(1, Math.round(D * fps)); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d', { willReadFrequently: o.format === 'gif' || sup.engine === 'webcodecs', alpha: false }); const check = async () => { if (signal?.aborted) throw abortErr(); await gate?.(); if (signal?.aborted) throw abortErr(); }; const src = await exportSource(); const draw = async i => { const t = Math.round((range[0] + i / fps)*1e7)/1e7; await src.prepare(P, t); renderFrame(ctx, P, Math.min(t, P.duration - .001), src.env); };
  try {
    if (o.format === 'gif') { const g = GIFEncoder(); for (let i = 0; i < N; i++) { await check(); await draw(i); const d = ctx.getImageData(0, 0, w, h).data, pal = quantize(d, 256, { format: 'rgb444' }); g.writeFrame(applyPalette(d, pal, 'rgb444'), w, h, { palette: pal, delay: Math.round(1000 / fps) }); onProgress?.((i + 1) / N, `Frame ${i + 1} of ${N}`); await breathe(); } g.finish(); return out(new Blob([g.bytes()], { type: 'image/gif' }), 'gif', sup); }
    if (o.format === 'png') { const files = new FrameArchive(); let size = 0; for (let i = 0; i < N; i++) { await check(); await draw(i); const b = new Uint8Array(await (await new Promise(r => cv.toBlob(r, 'image/png'))).arrayBuffer()); size += b.length; if (size > 9e8) throw new Error('The PNG sequence passed 900 MB. Export a shorter range or a lower resolution.'); files.file(`frame_${String(i + 1).padStart(5, '0')}.png`, b); onProgress?.((i + 1) / N, `Frame ${i + 1} of ${N}`); } files.file('info.txt', `${P.name}\n${w}x${h} at ${fps} fps, ${N} frames\n`); return out(await files.generateAsync(), 'zip', sup); }
    onProgress?.(0, 'Mixing sound'); await check(); const audio = sup.engine === 'realtime' || sup.a ? await mixdown(P, range[0], range[1]) : null; if (audio && o.loud !== false) await normalise(audio, -14);
    if (sup.engine === 'realtime') return out(await realtime(P, o, { cv, ctx, draw, N, fps, D, audio, check, onProgress, type: sup.r }), o.format, sup);
    const mp4 = o.format === 'mp4', tgt = new BufferTarget();
    const mux = new Output({target:tgt, format:mp4 ? new Mp4OutputFormat({fastStart:'in-memory'}) : new WebMOutputFormat()});
    const video = new CanvasSource(cv, {
      codec:mp4 ? 'avc' : sup.v.codec === 'vp8' ? 'vp8' : 'vp9',
      bitrate:sup.v.bitrate, hardwareAcceleration:sup.v.hardwareAcceleration,
      fullCodecString:sup.v.codec, keyFrameInterval:2
    });
    mux.addVideoTrack(video, {frameRate:fps});
    const sound = audio && sup.a && new AudioBufferSource({codec:sup.a.codec === 'opus'?'opus':'aac',bitrate:sup.a.bitrate});
    if(sound) mux.addAudioTrack(sound);
    await mux.start();
    try {
      if(sound){await sound.add(audio); sound.close();}
      for(let i=0;i<N;i++){
        await check(); await draw(i); await check();
        await video.add(i/fps,1/fps);
        onProgress?.((i+1)/N*.98, `Frame ${i+1} of ${N}`);
        if(i%4===0)await breathe();
      }
      await check(); onProgress?.(.99,'Finishing file');
      await mux.finalize(); await check();
    } catch(e) {
      if(mux.state==='started') await mux.cancel().catch(()=>{});
      throw e;
    }
    return out(new Blob([tgt.buffer], { type: 'video/' + o.format }), o.format, sup);
  } finally { src.close(); }
  function out(blob, ext, s) { if (!blob.size) throw new Error('The encoder returned an empty file'); return { blob, ext, w, h, fps, frames: N, dur: D, engine: s.engine, size: blob.size, name: safeName(P.name) + (o.suffix || '') + '.' + ext }; }
}
async function realtime(P0, o, { cv, ctx, N, fps, D, audio, check, onProgress, type }) { /* live playback sources, under their own ids so the on-screen preview is untouched */ const P = clone(P0); P.clips.forEach(c => { c.id += '-rt'; }); let run = false; const env = previewEnv(() => run), t0 = o.range?.[0] || 0, draw = i => renderFrame(ctx, P, Math.min(t0 + i / fps, P.duration - .001), env); const stream = cv.captureStream(fps); let ac, node; if (audio) { ac = new AudioContext({ sampleRate: 48000 }); await ac.resume().catch(() => {}); const d = ac.createMediaStreamDestination(); node = ac.createBufferSource(); node.buffer = audio; node.connect(d); stream.addTrack(d.stream.getAudioTracks()[0]); } const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: o.bitrate * 1e6, audioBitsPerSecond: o.audio * 1000 }), parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data); const done = new Promise((r, j) => { rec.onstop = r; rec.onerror = e => j(e.error || new Error('Recorder failed')); }); try {
    draw(0);
    const first=await exportSource();
    try{await first.prepare(P,t0);renderFrame(ctx,P,t0,first.env);}finally{first.close();}
    await check();run = true; rec.start(500); node?.start(); const s = performance.now(); let last = -1; while (true) { await check(); const t = (performance.now() - s) / 1000; if (t >= D) break; const i = Math.min(N - 1, Math.floor(t * fps)); if (i !== last) { await draw(i); last = i; onProgress?.(t / D, `Recording ${t.toFixed(1)} of ${D.toFixed(1)} s`); } await new Promise(r => setTimeout(r, 4)); } } finally {
    run=false;
    if(rec.state!=='inactive')rec.stop();
    try { await done; } finally {
      stream.getTracks().forEach(t=>t.stop()); await ac?.close();
      releasePreview(P);
    }
  } return new Blob(parts, { type: type.split(';')[0] }); }

/* ---------- saving files ---------- */
let dl; export async function downloads() { if (dl !== undefined) return dl; if (!window.claude?.use) return dl = null; try { dl = await window.claude.use('downloads'); } catch { dl = null; } set(s => ({ caps: { ...s.caps, downloads: !!dl } })); return dl; }
export async function saveFile(name, data) { const d = await downloads(); if (d) { try { await d.save({ filename: name, data }); toast('Saved ' + name, 'ok'); return true; } catch (e) { const m = { declined: 'Download cancelled', too_large: 'That file is too large to save here. Export at a lower resolution or bitrate.', rate_limited: 'A download prompt is already open. Try again in a moment.', host_unavailable: 'This app cannot save files. Open the page in a browser on a computer.' }[e.code] || 'Could not save the file: ' + (e.message || e.code); toast(m, e.code === 'declined' ? 'info' : 'error'); return false; } } if (window.claude?.use) { toast('Downloads are not available in this view. Open the artifact on claude.ai to save files.', 'error'); return false; } const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); toast('Download started: ' + name, 'ok'); return true; }

/* ---------- render queue: one at a time to stay inside 8 GB machines ---------- */
const ctls = new Map(); let busy = false; const upd = (id, p) => set(s => ({ renders: s.renders.map(r => r.id === id ? { ...r, ...p } : r) }));
export function queueRender(P, o, label) { const id = uid('r'); set(s => ({ renders: [{ id, name: P.name, label: label || `${o.format.toUpperCase()} ${o.format === 'gif' ? '480p' : o.res} ${o.fps} fps`, opts: o, status: 'queued', p: 0, at: Date.now() }, ...s.renders] })); ctls.set(id, { P: clone(P), c: new AbortController() }); pump(); return id; }
async function pump() { if (busy) return; const r = [...S.renders].reverse().find(r => r.status === 'queued'); if (!r) return; busy = true; const { P, c } = ctls.get(r.id); upd(r.id, { status: 'rendering', started: Date.now() }); let last = 0; try { const f = await renderProject(P, r.opts, { signal: c.signal, onProgress: (p, msg) => { const n = performance.now(); if (n - last > 120 || p >= .98) { last = n; upd(r.id, { p, msg }); } } }); if(c.signal.aborted)throw abortErr(); upd(r.id, { status: 'done', p: 1, file: f, url: URL.createObjectURL(f.blob), took: Date.now() - S.renders.find(x => x.id === r.id).started }); logActivity(`Exported ${f.name}`, 'export'); toast('Export finished: ' + f.name, 'ok'); } catch (e) { const ab = e.name === 'AbortError'; upd(r.id, { status: ab ? 'cancelled' : 'failed', error: ab ? null : e.message }); if (!ab) { toast('Export failed: ' + e.message, 'error'); logActivity('Export failed: ' + P.name, 'export', 'failed'); } } busy = false; pump(); }
export const cancelRender = id => { const r = S.renders.find(r => r.id === id); if (r?.status === 'queued') upd(id, { status: 'cancelled' }); ctls.get(id)?.c.abort(); };
export const retryRender = id => { const x = ctls.get(id); if (!x || !S.renders.some(r=>r.id===id && ['cancelled','failed'].includes(r.status))) return; x.c = new AbortController(); upd(id, { status: 'queued', p: 0, error: null }); pump(); };
export const clearRenders = () => { S.renders.forEach(r => { if (['done', 'failed', 'cancelled'].includes(r.status)) { if (r.url) URL.revokeObjectURL(r.url); ctls.delete(r.id); } }); set(s => ({ renders: s.renders.filter(r => ['queued', 'rendering'].includes(r.status)) })); };
export const PRESETS = { reel: { name: 'Instagram Reel', format: 'mp4', res: '1080p', fps: 30, bitrate: 10, audio: 192 }, youtube: { name: 'YouTube 1080p', format: 'mp4', res: '1080p', fps: 30, bitrate: 12, audio: 192 }, master: { name: '4K master', format: 'mp4', res: '4K', fps: 30, bitrate: 45, audio: 320 }, web: { name: 'Web, small file', format: 'webm', res: '720p', fps: 30, bitrate: 3, audio: 128 }, gif: { name: 'Looping GIF', format: 'gif', res: '480p', fps: 15, bitrate: 1, audio: 128 } };


