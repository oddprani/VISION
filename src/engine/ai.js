import {askGPT,parseReply} from './gpt.js';
import {validatePlan} from './validatePlan.js';
// VISION assistant. A local interpreter edits the real timeline; Claude (when this page runs in claude.ai) handles free-form requests.
import { S, set, propose, edit, undoAI, undo, redo, clipOf, duration, openProject, idb, refreshProjects, logActivity, resolvePending, toast } from './store.js';
import { uid, clone, clamp, round, abortErr, mmss, mix, wait } from './util.js';
import * as O from './ops.js';
import { time, seek, play, pause, clipAtPlayhead } from './player.js';
import { mediaOf } from './media.js';
import { PROC } from './audio.js';
import { text, CAPTIONS, LOOKS, TEMPLATES, makeTemplate } from './templates.js';
import { TRANSITIONS, isVisual } from './render.js';

let sampleFn; export async function claude() { if (sampleFn !== undefined) return sampleFn; if (!window.claude?.use) return sampleFn = null; try { sampleFn = await Promise.race([window.claude.use('sample'), new Promise(r => setTimeout(() => r(null), 65000))]); } catch { sampleFn = null; } set(s => ({ caps: { ...s.caps, claude: !!sampleFn } })); return sampleFn; }
export const claudeReady = () => !!sampleFn;
const COLORS = { black: '#000000', white: '#FFFFFF', red: '#DC2626', blue: '#1D4ED8', navy: '#0B1B3A', green: '#15803D', teal: '#0F766E', orange: '#F97316', yellow: '#FACC15', purple: '#7C3AED', violet: '#8B5CF6', pink: '#DB2777', grey: '#52525B', gray: '#52525B', brown: '#78350F', cream: '#FBF3E4', gold: '#C8993A', plum: '#9A0E43' };
const colorIn = s => s.match(/#[0-9a-f]{6}\b/i)?.[0] || COLORS[Object.keys(COLORS).find(k => new RegExp('\\b' + k + '\\b', 'i').test(s))];
const secIn = s => { let m = s.match(/(\d+):(\d{2})/); if (m) return +m[1] * 60 + +m[2]; m = s.match(/(\d+(?:\.\d+)?)\s*-?\s*(?:s\b|sec)/i); return m ? +m[1] : null; };
const atTime = s => { const m = s.match(/(?:at|from|around|to)\s+(?:the\s+)?(\d+:\d{2}|\d+(?:\.\d+)?)(?:\s*(?:s\b|sec\w*))?/i); if (!m) return null; return m[1].includes(':') ? m[1].split(':').reduce((a, b) => a * 60 + +b, 0) : +m[1]; };
const quoted = s => s.match(/["“']([^"”']+)["”']/)?.[1]; const numIn = s => { const m = s.match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
export const selClip = P => clipOf(P, S.sel[0]); const under = P => { const t = time(); return selClip(P) || P.clips.filter(c => isVisual(c) && c.type !== 'adjust' && c.role !== 'watermark' && t >= c.start && t < c.start + c.dur).sort((a, b) => O.trackIdx(P, a.track) - O.trackIdx(P, b.track))[0]; };
const nope = m => { const e = new Error(m); e.soft = true; throw e; };

/* Each operation mutates a draft and returns a plain-language summary. Claude may only call operations in this table. */
export const OPS = {
  silence: (P, a = {}) => { const r = O.removeSilence(P, { ids: S.sel.length ? S.sel : undefined, ...a }); if (r.none) nope('There is no recorded audio on this timeline to measure. Import footage with sound, then run this again.'); if (!r.cuts) nope('I measured the audio and found no silent gaps longer than ' + S.settings.silenceMin + ' s.'); return `Cut ${r.cuts} silent ${r.cuts === 1 ? 'gap' : 'gaps'}, ${r.removed.toFixed(1)} s removed.`; },
  captionStyle: (P, { style = 'cinema' } = {}) => { if (!CAPTIONS[style]) nope('Unknown caption style.'); const n = O.setCaptionStyle(P, style); if (!n) { const k = O.captionSlots(P, style); if (!k) nope('There is no speech or caption track to work from. Paste a script in Captions, or import footage with sound.'); return `Placed ${k} caption blocks on the detected speech in the ${CAPTIONS[style][0]} style. Type the words in: transcription needs a speech model that is not connected.`; } return `Restyled ${n} captions as ${CAPTIONS[style][0]}.`; },
  captions: (P, { script, style = 'box' }) => `Timed ${O.captionsFromScript(P, script, style)} captions to the speech.`,
  aspect: (P, { ratio }) => { const a = O.ASPECTS[ratio]; if (!a) nope('I support 16:9, 9:16, 1:1 and 4:5.'); O.setSize(P, a[0], a[1]); return `Canvas is now ${ratio} (${a[2]}). Layers were repositioned to fit.`; },
  fit: (P, { seconds }) => { const r = O.fit(P, clamp(seconds, 1, 3600)); return r.before === r.after ? `The edit is ${r.before.toFixed(1)} s, already within ${seconds} s.` : `Trimmed from ${r.before.toFixed(1)} s to ${r.after.toFixed(1)} s, keeping the closing section.`; },
  zoom: (P, { at = time(), amount = 118, seconds = 2.4 } = {}) => { if (at >= duration(P)) nope(`The timeline ends at ${duration(P).toFixed(1)} s, before ${at} s.`); O.zoomAt(P, at, clamp(amount, 101, 300), seconds); return `Added an eased zoom to ${amount}% at ${mmss(at)}. It is an adjustment clip you can move.`; },
  punch: P => `Added slow push-ins to ${O.punchIns(P)} clips.`,
  transitions: (P, { type = 'fade', seconds = .4 } = {}) => { if (!TRANSITIONS[type]) type = 'fade'; const n = O.transitionsOnCuts(P, type, seconds); return n ? `Added ${TRANSITIONS[type]} to ${n} cuts.` : 'Every cut already has a transition.'; },
  sfx: P => `Placed ${O.sfxOnCuts(P)} whooshes on cuts.`,
  music: (P, { id = 'music:' + S.settings.music, volume = 55 } = {}) => { if (!PROC[id]) id = 'music:uplift'; O.addMusic(P, id, volume); const n = O.duck(P); return `Added "${PROC[id].name}"${n ? ` and lowered it under ${n} speech sections` : ''}.`; },
  intro: P => { O.intro(P); return 'Added a 3 s logo intro using the brand kit and moved everything after it.'; }, outro: P => { O.outro(P); return 'Added a 3.5 s call-to-action outro.'; },
  hook: (P, { text: t }) => { O.hook(P, t || 'Watch this first'); return `Added the hook "${t || 'Watch this first'}".`; },
  background: (P, { color }) => { P.bg = color; let n = 0; for (const c of P.clips) if (c.type === 'graphic' && c.p) { c.p.c1 = color; n++; } return `Background changed to ${color}${n ? `, including ${n} generated scenes` : ''}.`; },
  infographic: (P, { at = time(), data } = {}) => { O.infographic(P, Math.min(at, duration(P)), data); return `Added an animated chart at ${mmss(at)}.${data ? '' : ' The figures are placeholders: edit them in the inspector.'}`; },
  template: (P, { id, at = time() }) => { if (!TEMPLATES[id]) nope('Unknown template.'); const c = makeTemplate(id, P.brand); c.start = at; O.place(P, c); return `Added ${TEMPLATES[id].name} at ${mmss(at)}.`; },
  broll: (P, { about = '' } = {}) => { const words = about + ' ' + P.name + ' ' + P.clips.filter(c => c.type === 'text').map(c => c.text).join(' '); const n = O.broll(P, words); if (!n) nope('The edit is too short for B-roll.'); return `Inserted ${n} illustrated B-roll shots from the built-in library, matched to words in your project. Swap in real footage from the media panel.`; },
  brand: (P, { name }) => { const b = S.brands.find(b => b.name.toLowerCase().includes((name || '').toLowerCase())); if (!b) nope('I could not find that brand kit.'); O.applyBrand(P, b); return `Applied ${b.name}: colours, fonts, captions${b.watermark ? ' and watermark' : ''}.`; },
  speed: (P, { rate, all }) => { rate = clamp(rate, .25, 4); const c = selClip(P); if (all || !c) { O.speedAll(P, rate); return `Whole edit now plays at ${rate}x.`; } const r = rate / (c.speed || 1); c.speed = rate; c.dur /= r; return `${c.name} now plays at ${rate}x.`; },
  volume: (P, { value, target = 'all' }) => { let n = 0; for (const c of P.clips) if ((c.type === 'audio' || c.type === 'video') && (target === 'all' ? !S.sel.length || S.sel.includes(c.id) : target === 'music' ? c.role === 'music' : c.role !== 'music' && c.role !== 'sfx')) { c.volume = clamp(value, 0, 300); if (c.kf) delete c.kf.volume; n++; } if (!n) nope('There is no matching audio clip.'); return `Volume set to ${value}% on ${n} ${n === 1 ? 'clip' : 'clips'}.`; },
  look: (P, { id }) => { if (!LOOKS[id]) nope('Unknown look.'); O.gradeAll(P, id); return `Applied the ${LOOKS[id][0]} look over the whole edit.`; },
  enhance: P => { let n = 0; for (const c of P.clips) if ((c.type === 'video' || c.type === 'audio' && !PROC[c.mediaId])) { c.enhance = true; n++; } if (!n) nope('There is no recorded audio to enhance.'); return `Cleaned up ${n} voice clips: low rumble cut, presence lift and compression.`; },
  split: (P, { at = time() } = {}) => { const ids = S.sel.length ? S.sel : P.clips.filter(c => at > c.start && at < c.start + c.dur && c.role !== 'music').map(c => c.id); const n = ids.filter(id => O.split(P, id, at)).length; if (!n) nope('No clip crosses that point.'); return `Split ${n} ${n === 1 ? 'clip' : 'clips'} at ${mmss(at)}.`; },
  delete: P => { const c = under(P); if (!c) nope('Select a clip first.'); O.remove(P, S.sel.length ? S.sel : [c.id]); return `Removed ${S.sel.length > 1 ? S.sel.length + ' clips' : c.name}.`; },
  duplicate: P => { const c = under(P); if (!c) nope('Select a clip first.'); O.duplicate(P, [c.id]); return `Duplicated ${c.name}.`; },
  addText: (P, { text: t, at = time(), seconds = 3, position = 'center' }) => { O.place(P, text(t, { start: Math.max(0, at), dur: seconds, size: 96 * Math.min(P.w, P.h) / 1080, y: position === 'top' ? -P.h * .3 : position === 'bottom' ? P.h * .28 : 0 })); return `Added the text "${t}" at ${mmss(at)}.`; },
  setText: (P, { text: t }) => { const c = under(P); if (!c || c.type !== 'text') nope('Select a text clip first.'); c.text = t; c.name=t.trim().slice(0,48); return 'Text updated.'; },
  setProp: (P, { prop, value }) => { const c = under(P); if (!c) nope('Select a clip first.'); if (!['x', 'y', 'scale', 'rotation', 'opacity', 'blur', 'brightness', 'contrast', 'saturation', 'size', 'color'].includes(prop)) nope('That property cannot be set.'); if (c.kf) delete c.kf[prop]; c[prop] = value; return `${c.name}: ${prop} set to ${value}.`; },
  fade: P => { const c = under(P); if (!c) nope('Select a clip first.'); if (isVisual(c)) c.anim = { ...c.anim, in: 'fade', out: 'fade', inD: .5, outD: .5 }; if (c.type === 'audio' || c.type === 'video') { c.fadeIn = .5; c.fadeOut = .5; } return `Faded ${c.name} in and out.`; },
  removeCaptions: P => { const n = P.clips.length; P.clips = P.clips.filter(c => c.role !== 'caption'); if (n === P.clips.length) nope('There are no captions.'); return `Removed ${n - P.clips.length} captions.`; },
  removeMusic: P => { const n = P.clips.length; P.clips = P.clips.filter(c => c.role !== 'music'); if (n === P.clips.length) nope('There is no music.'); return 'Removed the music.'; },
  marker: (P, { at = time(), label = 'Marker' } = {}) => { P.markers.push({ id: uid('k'), t: at, label }); return `Marker added at ${mmss(at)}.`; },
};
const multi = (...L) => P => L.map(([k, a]) => { try { return OPS[k](P, typeof a === 'function' ? a(P) : a); } catch (e) { if (e.soft) return null; throw e; } }).filter(Boolean).join(' ');
const engaging = P => { const seg = []; if (!P.clips.some(c => c.role === 'hook' || /hook/i.test(c.name))) seg.push(['hook', { text: P.name.length < 60 ? P.name : 'Watch this first' }]); seg.push(['transitions', { type: 'zoom', seconds: .35 }], ['punch'], ['sfx']); if (!P.clips.some(c => c.role === 'music')) seg.push(['music']); return multi(...seg)(P); };

/* Local grammar: first match wins, most specific first. */
const RULES = [
  [/undo (the )?(previous|last|that|ai)?.*\b(ai|edit|change)\b|^undo$/i, s => /^undo$/i.test(s) ? { now: () => { const h = undo(); return h ? 'Undid: ' + h.label : 'Nothing to undo.'; } } : { now: () => { const r = undoAI(); return r ? `Reverted "${r.h.label}".${r.kept ? ` ${r.kept} clips you edited afterwards were kept.` : ''}` : 'There is no AI edit to undo.'; } }],
  [/^redo/i, () => ({ now: () => { const h = redo(); return h ? 'Redid: ' + h.label : 'Nothing to redo.'; } })],
  [/(three|3|different|multiple|several).*(version|variation|variant)|generate.*versions/i, () => ({ versions: true })],
  [/(remove|cut|delete|trim|strip).*(silen|pause|gap|dead air)/i, () => ['silence']],
  [/(remove|cut|delete).*(filler|\bum\b|\buh\b)/i, () => ({ no: 'Finding filler words needs a word-level transcript from a speech model such as Whisper, which is not connected. I can remove silent gaps now, which catches many of the pauses around fillers.' })],
  [/(remove|delete|hide|clear).*(caption|subtitle)/i, () => ['removeCaptions']], [/(remove|delete|no).*(music|soundtrack)/i, () => ['removeMusic']],
  [/(subtitle|caption)/i, s => ['captionStyle', { style: /cinema/i.test(s) ? 'cinema' : /karaoke|highlight/i.test(s) ? 'karaoke' : /word box|pop/i.test(s) ? 'pop' : /clean|minimal|simple/i.test(s) ? 'clean' : /box/i.test(s) ? 'box' : S.project.brand?.caption || 'box' }]],
  [/\b(reel|short|story)\b/i, s => /intro|outro|\btext\b/i.test(s) ? null : { ops: [['aspect', { ratio: '9:16' }], ['fit', { seconds: secIn(s) || 30 }]] }],
  [/(suitable|optimi[sz]e|ready|format|resize|convert|make).*(instagram|insta\b|reels|tiktok)/i, s => ({ ops: [['aspect', { ratio: /feed|post/i.test(s) ? '4:5' : '9:16' }], ['fit', { seconds: 90 }]], note: 'Accepting also turns on Reels safe zones.', after: () => set({ guides: true }) })],
  [/youtube|16[:x ]9|landscape|horizontal/i, () => ['aspect', { ratio: '16:9' }]], [/9[:x ]16|vertical|portrait/i, () => ['aspect', { ratio: '9:16' }]], [/1[:x ]1\b|square/i, () => ['aspect', { ratio: '1:1' }]], [/4[:x ]5/i, () => ['aspect', { ratio: '4:5' }]],
  [/(shorten|trim|cut|fit|reduce).*(to|under|within).*\d/i, s => ['fit', { seconds: secIn(s) || numIn(s) }]],
  [/zoom/i, s => { const a = atTime(s) ?? secIn(s); return ['zoom', { at: a ?? time(), amount: +(s.match(/(\d{3})\s*%/)?.[1] || 118) }]; }],
  [/engaging|exciting|energetic|punchy|dynamic|more fun/i, () => ({ fn: engaging })],
  [/\bintro\b/i, () => ['intro']], [/\b(outro|end card|end screen|cta|call to action)\b/i, () => ['outro']],
  [/\bhook\b/i, s => ['hook', { text: quoted(s) || S.project.name.slice(0, 60) }]],
  [/(background|\bbg\b).*(colou?r|to )|colou?r.*background/i, s => { const c = colorIn(s); return c ? ['background', { color: c }] : ['background', { color: mix(S.project.brand?.primary || '#042F2E', '#6366F1', .35) }]; }],
  [/infographic|chart|graph|statistic|data vis/i, s => ['infographic', { at: atTime(s) ?? time() }]], [/lower third|name tag/i, s => ['template', { id: 'lower', at: atTime(s) ?? time() }]], [/counter|count up/i, s => ['template', { id: 'counter', at: atTime(s) ?? time() }]], [/location|map pin|marker pin/i, s => ['template', { id: 'pin', at: atTime(s) ?? time() }]], [/price compar/i, s => ['template', { id: 'price', at: atTime(s) ?? time() }]],
  [/b-?roll|cutaway/i, s => ['broll', { about: s }]],
  [/(apply|use|switch|follow).*(brand|guideline|kit)|\b(acn|masal|iqol)\b/i, s => { const b = S.brands.find(b => b.name.toLowerCase().split(/\s+/).some(w => w.length > 2 && new RegExp('\\b' + w.replace(/[^\w]/g, '') + '\\b', 'i').test(s))); return b ? ['brand', { name: b.name }] : { no: 'Which brand? You have ' + S.brands.map(b => b.name).join(', ') + '.' }; }],
  [/cinematic|colou?r grad|film look|warm|cool(er)? (look|tone)|black and white|monochrome|b&w/i, s => ['look', { id: /black|mono|b&w/i.test(s) ? 'mono' : /warm/i.test(s) ? 'warm' : /cool/i.test(s) ? 'cool' : /film/i.test(s) ? 'film' : 'cinematic' }]],
  [/transition/i, s => ['transitions', { type: Object.keys(TRANSITIONS).find(k => new RegExp(k.replace(/[LU]$/, ''), 'i').test(s)) || 'fade' }]],
  [/(enhance|clean|improve|fix).*(audio|voice|sound|speech)|noise/i, () => ['enhance']],
  [/\bmute\b/i, s => ['volume', { value: 0, target: /music/i.test(s) ? 'music' : 'all' }]], [/volume|louder|quieter/i, s => ['volume', { value: numIn(s) ?? (/loud/i.test(s) ? 140 : 50), target: /music/i.test(s) ? 'music' : /voice/i.test(s) ? 'voice' : 'all' }]],
  [/sound effect|\bsfx\b|whoosh/i, () => ['sfx']], [/music|soundtrack/i, s => ['music', { id: 'music:' + (/calm|soft|corporate/i.test(s) ? 'calm' : /lux|slow|premium/i.test(s) ? 'luxe' : /hype|social|energy|trend/i.test(s) ? 'hype' : /night|drive|dark/i.test(s) ? 'drive' : S.settings.music) }]],
  [/(speed|faster|slower|slow[- ]?mo)/i, s => ['speed', { rate: +(s.match(/(\d+(?:\.\d+)?)\s*x/i)?.[1] || (numIn(s) > 10 ? numIn(s) / 100 : numIn(s)) || (/slow/i.test(s) ? .5 : 1.25)), all: /whole|all|entire|video/i.test(s) }]],
  [/\bsplit\b|\bcut\b (here|at)/i, s => ['split', { at: atTime(s) ?? time() }]], [/duplicate|copy (this|the)/i, () => ['duplicate']],
  [/(delete|remove) (this|the|selected|it)/i, () => ['delete']], [/\bfade\b/i, () => ['fade']],
  [/(add|insert|write|put).*(text|title|heading)/i, s => ['addText', { text: quoted(s) || s.replace(/.*(text|title|heading)\s*(saying|that says|:)?/i, '').replace(/\s+at\s+\d.*$/i, '').trim() || 'New title', at: atTime(s) ?? time(), position: /top/i.test(s) ? 'top' : /bottom/i.test(s) ? 'bottom' : 'center' }]],
  [/change (the )?text to|rename text/i, s => ['setText', { text: quoted(s) || s.replace(/.*text to\s*/i, '') }]], [/add.*marker/i, s => ['marker', { at: atTime(s) ?? time() }]],
  [/^(play|pause|stop)\b/i, s => ({ now: () => { /play/i.test(s) ? play() : pause(); return /play/i.test(s) ? 'Playing.' : 'Paused.'; } })], [/^(go|jump|seek).*\d/i, s => ({ now: () => { const t = atTime(s) ?? secIn(s) ?? numIn(s); seek(t); return 'Moved to ' + mmss(time()) + '.'; } })], [/^export|render (it|this|the)/i, () => ({ now: () => { set({ modal: { type: 'export' } }); return 'Opened export.'; } })],
];
export const SUGGEST = ['Remove all silent portions', 'Add cinematic subtitles', 'Convert this video into a 30-second reel', 'Add a smooth zoom at 5 seconds', 'Make the video more engaging', 'Add a professional intro', 'Change the background colour to navy', 'Create animated infographics', 'Add B-roll wherever required', 'Generate three different versions', 'Make this suitable for Instagram', 'Apply the ACN brand guidelines', 'Undo the previous AI edit'];
const say = m => set(s => ({ chat: [...s.chat, { id: uid('m'), at: Date.now(), ...m }].slice(-80) }));
let ctl; export const cancelAI = () => { ctl?.abort(); };
const orb = o => set({ orb: o });
function offer(label, fn, src, after) { const id = uid('m'); let sum; const r = propose(label, P => (sum = fn(P)), { onDone: ok => { if (ok) after?.(); set(s => ({ chat: s.chat.map(m => m.id === id ? { ...m, state: ok ? 'accepted' : 'rejected' } : m) })); } }); if (r === null) return; if (!S.settings.confirmAI && src!=='gpt') resolvePending(true); set(s => ({ chat: [...s.chat, { id, at: Date.now(), role: 'ai', text: sum, src, label, state: S.pending ? 'pending' : 'accepted' }] })); }
export async function command(input, { quiet, gpt = false } = {}) {
  const s = input.trim(); if (!s) return; if (!S.project) return toast('Open a project first', 'warn'); if (S.orb === 'processing' || S.orb === 'thinking') return toast('VISION is still working. Cancel first.', 'warn'); if (S.pending) return toast('Accept or reject the current preview first','warn'); say({ role: 'me', text: s, ctx: ctxLine() }); ctl = new AbortController(); const sig = ctl.signal; orb('thinking');
  const direct=/^(?:\x60\x60\x60(?:json)?\s*)?\s*\{/.test(s);
  const requestProject=S.project, selection=S.sel.join(','), cursor=time();
  const useGPT=async()=>{
    pause();
    const validate=x=>validatePlan(x,OPS);
    const out=direct?validate(parseReply(s,'edit')):await askGPT(prompt(s),'edit',sig,validate);
    if(sig.aborted)throw abortErr();
    if(S.project!==requestProject || selection!==S.sel.join(',') || Math.abs(time()-cursor)>.05 || S.pending)nope('The timeline or selection changed. Send the request again.');
    if(!out.steps.length)return say({role:'ai',src:'gpt',text:String(out.reply||'No changes requested.')});
    orb('processing');
    offer(direct?'ChatGPT edit':s,P=>{
      const done=out.steps.map(x=>OPS[x.op](P,x.args||{}));
      if(P.clips.some(c=>!Number.isFinite(c.start+c.dur)||c.dur<=0))nope('Invalid timeline timing.');
      return done.join(' ');
    },'gpt');
  };
  try {
    if(gpt||direct){await useGPT();return;}
    await wait(160, sig); for (const [re, f] of RULES) { if (!re.test(s)) continue; const m = f(s); if (!m) continue; orb('processing'); await wait(120, sig); if (m.now) { say({ role: 'ai', text: m.now(), src: 'local' }); return; } if (m.no) { say({ role: 'ai', text: m.no, src: 'local', warn: true }); return; } if (m.versions) { await versions(sig); return; } if (m.fn) { offer(s, m.fn, 'local'); return; } const ops = m.ops || [m]; offer(s, P => { const t = ops.map(([k, a]) => OPS[k](P, a)).join(' '); return t + (m.note ? ' ' + m.note : ''); }, 'local', m.after); return; }
    const c = await Promise.race([claude(), wait(4000, sig).then(() => null)]); if (!c) { await useGPT(); return; }
    const out = await c.json(prompt(s), { signal: sig, modelTier: 'default', cache: false }); if (sig.aborted) throw abortErr(); const steps = validatePlan({...out,steps:out?.steps||[]},OPS).steps; if (!steps.length) { say({ role: 'ai', src: 'claude', text: String(out?.reply || 'I could not turn that into a timeline edit.') }); return; } orb('processing'); offer(s, P => { const done = [], miss = []; for (const x of steps.slice(0, 12)) { try { done.push(OPS[x.op](P, x.args || {})); } catch (e) { miss.push(e.message); } } if (!done.length) nope(miss.join(' ') || 'Nothing could be applied.'); return done.join(' ') + (miss.length ? ' Skipped: ' + miss.join(' ') : ''); }, 'claude');
  } catch (e) { if (e.name === 'AbortError' || sig.aborted) say({ role: 'ai', text: 'Cancelled. Nothing changed.', src: 'local' }); else if (e.soft||gpt||direct||!sampleFn) say({ role: 'ai', text: e.message, src: gpt||direct?'gpt':'local', warn: true }); else say({ role: 'ai', warn: true, src: 'claude', text: e.code === 'not_granted' ? 'Claude was not allowed for this page, so only built-in commands are available.' : e.code === 'rate_limited' ? 'Claude is rate limited right now. Try again in a minute; built-in commands still work.' : 'That did not work: ' + (e.message || 'unknown error') + '. Your timeline is unchanged.' }); } finally { orb('idle'); }
}
export const ctxLine = () => { const P = S.project; if (!P) return ''; const c = selClip(P); return `${c ? c.name.slice(0, 30) : 'No clip selected'}, ${mmss(time())}`; };
function prompt(req) { const P = S.project, sel = selClip(P); return `You control a video timeline editor. Turn the request into steps using ONLY these operations, or answer briefly if it is a question.\nOperations (op: args): silence:{} captionStyle:{style:${Object.keys(CAPTIONS).join('|')}} captions:{script,style} aspect:{ratio:"16:9|9:16|1:1|4:5"} fit:{seconds} zoom:{at,amount(101-300),seconds} punch:{} transitions:{type:${Object.keys(TRANSITIONS).join('|')},seconds} sfx:{} music:{id:"music:uplift|music:calm|music:drive|music:luxe|music:hype",volume} intro:{} outro:{} hook:{text} background:{color:"#RRGGBB"} infographic:{at,data:[{k,v}]} template:{id:${Object.keys(TEMPLATES).join('|')},at} broll:{about} brand:{name} speed:{rate,all} volume:{value,target:all|music|voice} look:{id:${Object.keys(LOOKS).join('|')}} enhance:{} split:{at} delete:{} duplicate:{} addText:{text,at,seconds,position:top|center|bottom} setText:{text} setProp:{prop:x|y|scale|rotation|opacity|blur|brightness|contrast|saturation|size|color,value} fade:{} removeCaptions:{} removeMusic:{} marker:{at,label}\nNever invent statistics; infographic data must come from the request. delete, duplicate, setText, setProp and fade act on the selected clip.\nProject: ${JSON.stringify({ name: P.name, size: P.w + 'x' + P.h, duration: P.duration, playhead: round(time()), selected: sel ? { name: sel.name, type: sel.type, start: sel.start, dur: sel.dur } : null, brands: S.brands.map(b => b.name), clips: P.clips.slice(0, 60).map(c => [c.type, c.name.slice(0, 30), round(c.start, 1), round(c.dur, 1)]) })}\nRequest: ${JSON.stringify(req)}\nReturn JSON {"steps":[{"op":"...","args":{}}],"reply":"one short sentence"}.`; }
async function versions(sig) { const P0 = S.project, out = []; const mk = [['Version A, fast cut', P => { O.punchIns(P, 116); O.transitionsOnCuts(P, 'zoom', .3); O.addMusic(P, 'music:hype', 55); O.speedAll(P, 1.12); }], ['Version B, calm and cinematic', P => { O.gradeAll(P, 'cinematic'); O.setCaptionStyle(P, 'cinema'); O.addMusic(P, 'music:luxe', 50); }], ['Version C, square feed post', P => { O.setSize(P, 1080, 1080); O.setCaptionStyle(P, 'pop'); O.addMusic(P, 'music:uplift', 50); }]]; for (const [n, f] of mk) { if (sig.aborted) throw abortErr(); const P = clone(P0); P.id = uid('p'); P.name = P0.name.slice(0, 48) + ' (' + n + ')'; delete P.demo; delete P.thumb; f(P); P.duration = duration(P); P.updated = Date.now(); await idb.put('projects', P.id, P); out.push({ id: P.id, name: n, d: P.duration, w: P.w, h: P.h }); await wait(80, sig); } refreshProjects(); logActivity('Generated three versions', 'ai'); say({ role: 'ai', src: 'local', text: 'Saved three separate projects from this edit. The one you have open is unchanged.', versions: out }); }
export { say, colorIn };
