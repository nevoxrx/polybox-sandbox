// voice.js - everybody can speak. A small speech engine (Flite, Carnegie Mellon University, BSD-style licence, compiled to
// WebAssembly) runs in a worker; every character gets a throat, pitch, pace and temper of their own, and words typed in
// capitals are shouted, or screamed when they sound like panic.
import { ARCHETYPES, ARCH_BY_ID } from './outfits.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), frac = (x) => x - Math.floor(x);
const NOTE = 'Flite speech: (c) 1999-2017 Language Technologies Institute, Carnegie Mellon University.'; void NOTE;

/* ------------------------------------ the worker ------------------------------------ */
const WORK = `
let E = null, wait = [];
onmessage = async (m) => { const d = m.data; if (d.wasm) { try { let mem; const M = await WebAssembly.compile(d.wasm), I = {}; for (const i of WebAssembly.Module.imports(M)) (I[i.module] ||= {})[i.name] = (...a) => { if (i.name === 'fd_write') { const v = new DataView(mem.buffer); let t = 0; for (let k = 0; k < a[2]; k++) t += v.getUint32(a[1] + k * 8 + 4, true); v.setUint32(a[3], t, true); return 0; } return 52; };
    make = async () => { const x = await WebAssembly.instantiate(M, I); mem = x.exports.memory; x.exports._initialize && x.exports._initialize(); E = x.exports; }; await make(); postMessage({ ready: true }); for (const q of wait.splice(0)) run(q); } catch (e) { postMessage({ dead: String(e) }); } return; } if (!E) wait.push(d); else run(d); };
let make = null;
function one(t, v, k) { const p = E.text(), u = new Uint8Array(E.memory.buffer, p, 4096), b = new TextEncoder().encode(t).subarray(0, 4000); u.set(b); u[b.length] = 0; new Float32Array(E.memory.buffer, E.knobs(), 12).set([k.pitch, k.range, k.speed, k.throat, k.breath, k.rough, k.trem, k.hz, k.rise, k.jit, 1]); const n = E.say(v); return new Int16Array(E.memory.buffer, E.data(), n).slice(); }
async function run(d) { try { const L = [], R = 16000; for (const q of d.parts) { if (q.gap) { L.push(gasp(q.gap * R | 0, q.gasp || 0)); continue; } L.push(trim(one(q.t, d.v, { ...d.k, speed: d.k.speed * (q.slow || 1), rise: d.k.rise + (q.rise || 0), pitch: d.k.pitch * (q.up || 1) }), q.tight)); }
    let n = 0; for (const x of L) n += x.length; const o = new Float32Array(n); let a = 0; for (const x of L) { for (let i = 0; i < x.length; i++) o[a + i] = x[i] / 32768; a += x.length; } colour(o, d.effort || 0, R); postMessage({ id: d.id, o, R }, [o.buffer]); } catch (e) { postMessage({ id: d.id, err: String(e) }); try { await make(); } catch (f) { E = null; } } }
function trim(x, tight) { let a = 0, b = x.length; while (a < b && Math.abs(x[a]) < 260) a++; while (b > a && Math.abs(x[b - 1]) < 260) b--; const p = tight ? 300 : 1500; return x.subarray(Math.max(0, a - 300), Math.min(x.length, b + p)); }
function gasp(n, k) { const x = new Float32Array(n); if (k) { let l = 0, h = 0; for (let i = 0; i < n; i++) { const t = i / n, w = Math.random() * 2 - 1; l += (w - l) * (0.25 + 0.35 * t); h += (l - h) * 0.06; x[i] = (l - h) * 32768 * 0.10 * k * Math.sin(Math.PI * Math.min(1, t * 1.25)) ** 1.5; } } return x; }
/* effort: a loud voice is brighter, not just louder. A shelf, a mouth resonance near 2.9 kHz and a throat that saturates. */
function colour(o, e, R) { let lp = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0; const w = 2 * Math.PI * 2900 / R, al = Math.sin(w) / 1.8, A = Math.pow(10, (4 + 9 * e) / 40), c = Math.cos(w), a0 = 1 + al / A, b0 = (1 + al * A) / a0, b1 = -2 * c / a0, b2 = (1 - al * A) / a0, a2 = (1 - al / A) / a0; let pk = 0;
  for (let i = 0; i < o.length; i++) { const x = o[i]; lp += (x - lp) * 0.42; const s = x + (x - lp) * (0.5 + 1.9 * e), y = b0 * s + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2; x2 = x1; x1 = s; y2 = y1; y1 = y; o[i] = y; pk = Math.max(pk, Math.abs(y)); }
  const g = (0.9 + 2.6 * e) / Math.max(0.05, pk); let q = 0; for (let i = 0; i < o.length; i++) { const v = o[i] * g; o[i] = Math.tanh(v * (1 + e * 0.5)); q = Math.max(q, Math.abs(o[i])); } const h = 0.92 / Math.max(0.1, q); for (let i = 0; i < o.length; i++) o[i] *= h; }
`;

/* ------------------------------------ who sounds how ------------------------------------ */
const G = 0.6180339887, P2 = 0.7548776662, P3 = 0.5698402910;
/** The voice of a character: the same one every time, and no two alike. */
export function voiceFor(id, sex = null, seed = 0) {
  if (ARCH_BY_ID[id] && ARCH_BY_ID[id].of) id = ARCH_BY_ID[id].of; const a = ARCH_BY_ID[id] || {}, i = Math.max(0, ARCHETYPES.indexOf(ARCH_BY_ID[id])) + 1, u = frac(i * G + seed * 0.13), w = frac(i * P2 + seed * 0.29), q = frac(i * P3 + seed * 0.47), cat = a.cat || 'Citizen', f = sex === 'f', p = { v: f ? 1 : q < 0.62 ? 0 : 2, pitch: f ? 0.86 + u * 0.40 : 0.80 + u * 0.48, range: 0.75 + w * 0.8, speed: 0.88 + frac(u * 7.3) * 0.24, throat: (w - 0.5) * 0.10 - (f ? 0.005 : 0), breath: 0.8 + frac(w * 5.1) * 0.8, rough: frac(q * 9.7) > 0.78 ? 0.03 : 0, trem: 0, hz: 6, rise: 0, jit: 0.004, mask: 0 };
  if (/Military|Guards|Emergency/.test(cat)) { p.pitch *= 0.93; p.range *= 0.85; p.speed *= 0.95; p.throat += 0.012; }
  if (cat === 'Mafia' || cat === 'Criminals' || cat === 'Robbers') { p.pitch *= 0.88; p.rough = Math.max(p.rough, 0.035); p.throat += 0.018; }
  if (cat === 'Historical') { p.trem = 0.025; p.hz = 5; p.speed *= 1.1; } if (cat === 'Memes') { p.pitch *= 1.14; p.range *= 1.3; p.throat -= 0.02; }
  if (cat === 'Gas Masks' || /mask|gp5|pbf|hazmat|ozk|pbf/i.test(id)) p.mask = 1;
  if (cat === 'Entities') { p.pitch = 0.62 + u * 0.12; p.throat = 0.05; p.breath = 2; p.rough = 0.05; p.speed = 1.25; }
  if (cat === 'Zombies' || sex === 'z') { p.v = 0; p.pitch = 0.60 + u * 0.12; p.range = 0.5; p.rough = 0.11; p.throat = 0.055; p.speed = 1.35; p.breath = 2.4; p.trem = 0.04; p.hz = 9; }
  if (id === 'kodii') Object.assign(p, { v: 0, pitch: 1.16, range: 1.3, speed: 0.92, throat: -0.022, breath: 0.9, rough: 0, trem: 0 });
  if (/boss/.test(id)) { p.pitch = 0.66; p.throat = 0.045; p.rough = 0.05; p.v = 0; } if (/hamster/.test(id)) { p.v = 1; p.pitch = 1.45; p.throat = -0.055; p.mask = 1; }
  return p;
}
/** Controllers, by station. */
export const ATC_VOICES = [{ v: 2, pitch: 0.95, range: 0.8, speed: 0.88, throat: 0.01, breath: 0.9 }, { v: 1, pitch: 0.98, range: 0.8, speed: 0.88, throat: 0.005, breath: 0.9 }, { v: 0, pitch: 0.98, range: 0.75, speed: 0.86, throat: 0, breath: 0.9 }].map((p) => ({ rough: 0, trem: 0, hz: 6, rise: 0, jit: 0.003, mask: 0, ...p }));

/* ------------------------------------ what is said, and how ------------------------------------ */
const FEAR = /\b(oh my god|omg|help|no+|mayday|we('| a)?re (going|goin|gonna)|going down|goin down|die|dying|dead|crash|crashing|pull up|fire|burning|stall|falling|please|aa+h*|ah+|jesus|god|run|bomb|explo\w*|terrain|brace|losing|lost|can'?t|cannot|scared|kill|save me|abort|jump)\b/i;
/** 0 calm, up to 1 screaming in panic; shout tells a loud voice from a frightened one. */
export function moodOf(text) {
  const L = text.replace(/[^A-Za-z]/g, ''), up = text.replace(/[^A-Z]/g, '').length, marks = (text.match(/!/g) || []).length, long = /([a-z])\1{3,}/i.test(text), caps = L.length >= 4 && up / L.length > 0.72 && !/^[A-Z0-9 ]{2,8}$/.test(text.trim()) || (L.length >= 2 && up === L.length && (marks || long)), fear = FEAR.test(text);
  if (caps) return fear || long ? { panic: clamp(0.78 + marks * 0.08 + (long ? 0.15 : 0), 0, 1), shout: 1 } : { panic: 0.25, shout: 1 }; if (marks > 1 || (marks && fear)) return { panic: fear ? 0.4 : 0.1, shout: 0.55 }; return { panic: 0, shout: marks ? 0.2 : 0 };
}
const SLANG = { goin: "go in", gonna: 'gonna', u: 'you', ur: 'your', r: 'are', omg: 'oh my god', wtf: 'what the hell', wth: 'what the hell', idk: "I don't know", brb: 'be right back', lol: 'loll', lmao: 'l m a o', pls: 'please', plz: 'please', thx: 'thanks', ty: 'thank you', rn: 'right now', tbh: 'to be honest', ngl: 'not gonna lie', bruh: 'bruh', blud: 'blud', im: "I'm", dont: "don't", cant: "can't", wont: "won't", didnt: "didn't", doesnt: "doesn't", isnt: "isn't", thats: "that's", whats: "what's", hes: "he's", shes: "she's", theyre: "they're", youre: "you're", ive: "I've", atc: 'A T C', ok: 'okay', k: 'okay', fr: 'for real', nah: 'nah', ya: 'ya', bro: 'bro', tcas: 'tee cass', gpws: 'G P W S', npc: 'N P C', rp: 'R P' };
const NATO = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo leema mike november oscar papa quebec romeo sierra tango uniform victor whiskey x-ray yankee zulu'.split(' '), DIG = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'niner'], SIDE = { l: 'left', r: 'right', c: 'center' };
const TWO = new Set('good look book took cool food soon too see free need keep feel been seen feet deep sleep speed week three door floor room moon school shoot wood blood foot roof tree green sweet street wheel meet hall all call fall ball kill will hell bell tell well off boss miss pass class kiss loss mess less yell'.split(' '));
const spell = (s) => [...s.toLowerCase()].map((c) => (/\d/.test(c) ? DIG[+c] : /[a-z]/.test(c) ? NATO[c.charCodeAt(0) - 97] : '')).join(' ');
/** Runways, call signs and numbers the way they are read out on the radio. */
export function radioWords(t) {
  return t.replace(/\b(runway|rwy)\s*(\d{1,2})\s*([LRC]{0,2})\b/gi, (_, a, d, s) => `runway ${[...d].map((x) => DIG[+x]).join(' ')}${[...s.toLowerCase()].map((c) => ' ' + SIDE[c]).join('')}`).replace(/\b(\d{1,2})([LRC]{1,2})\b/g, (_, d, s) => `${[...d].map((x) => DIG[+x]).join(' ')}${[...s.toLowerCase()].map((c) => ' ' + SIDE[c]).join('')}`)
    .replace(/\b(\d{1,2})[,.]?000\b/g, (_, a) => `${[...a].map((x) => DIG[+x]).join(' ')} thousand`).replace(/\b(\d)00\b(?=\s*(feet|ft))/gi, (_, a) => `${DIG[+a]} hundred`).replace(/\bFL\s?(\d+)\b/gi, (_, d) => 'flight level ' + [...d].map((x) => DIG[+x]).join(' ')).replace(/\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{2,8}\b/g, (m) => spell(m)).replace(/\b(\d{2,})\.(\d+)\b/g, (_, a, b) => `${[...a].map((x) => DIG[+x]).join(' ')} decimal ${[...b].map((x) => DIG[+x]).join(' ')}`).replace(/\b\d+\b/g, (m) => [...m].map((x) => DIG[+x]).join(' ')).replace(/\bft\b/gi, 'feet').replace(/\bkts?\b/gi, 'knots').replace(/\bILS\b/g, 'I L S').replace(/\bVOR\b/g, 'V O R').replace(/\bVFR\b/g, 'V F R').replace(/\bIFR\b/g, 'I F R').replace(/\bQNH\b/g, 'Q N H');
}
/** Text cut into pieces for the engine, long drawn-out words on their own. */
export function parts(text, mood, radio = false) {
  let t = text.replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, ' ').replace(/https?:\S+/g, ' link ').replace(/[*_~`#<>|\\^{}\[\]]/g, ' '); if (radio) t = radioWords(t); const loud = mood.shout > 0.6; if (loud) t = t.toLowerCase(); t = t.replace(/\bwere (goin|going|gonna|crashing|falling|dying|dead|losing|on fire|cooked|screwed)\b/gi, "we're $1").replace(/&/g, ' and ').replace(/\s+/g, ' ').trim().slice(0, 420);
  const out = []; let run = []; const flush = (end = '') => { if (run.length) { out.push({ t: run.join(' ') + end }); run = []; } };
  for (const w0 of t.split(' ')) { const m = /^([^A-Za-z0-9]*)(.*?)([.,!?;:]*)$/.exec(w0), w = m[2], end = m[3], low = w.toLowerCase(); let q = SLANG[low] || w; const st = /([a-z])\1{2,}/i.exec(w); if (st) { const n = (w.match(/([a-z])\1+/gi) || []).reduce((a, x) => a + x.length, 0), one = low.replace(/([a-z])\1{2,}/g, '$1'), two = low.replace(/([a-z])\1{2,}/g, '$1$1'); q = TWO.has(two) ? two : /^a+h*$/.test(low) ? 'aah' : one; flush(); out.push({ t: q + (loud ? '!' : ''), slow: clamp(1.1 + n * 0.22, 1.3, 3.6), rise: mood.panic * 0.25, up: 1 + mood.panic * 0.12, tight: true }); if (/[.!?]/.test(end)) out.push({ gap: 0.12 + mood.panic * 0.16, gasp: mood.panic }); continue; }
    run.push(q + end.replace(/!+/g, loud ? '!' : '.').slice(0, 1)); if (/[.!?]/.test(end) && mood.panic > 0.5) { flush(); out.push({ gap: 0.18 + Math.random() * 0.16, gasp: mood.panic }); } }
  flush(); while (out.length && out[out.length - 1].gap) out.pop(); if (mood.panic > 0.5 && out.length) out.unshift({ gap: 0.2, gasp: mood.panic }); return out.filter((q) => q.gap || /[A-Za-z0-9]/.test(q.t));
}

/* ------------------------------------ the mouth ------------------------------------ */
export class Voices {
  constructor(game) { this.g = game; this.w = null; this.state = 0; this.jobs = new Map(); this.n = 0; this.keep = new Map(); this.on = []; }
  get ok() { return this.g.settings.voices !== false && this.state !== 3; }
  /** The engine is fetched the first time somebody speaks. */
  load() {
    if (this.ready) return this.ready; this.state = 1; return this.ready = (async () => { try {
      const m = await import('./ttsdata.js'), B = m.TTS, C = 1 << 19, L = [], rest = () => new Promise((r) => setTimeout(r, 4)); for (let q = 0; q < B.length; q += C) { const s = atob(B.slice(q, q + C)), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); L.push(u); await rest(); } const b = await new Response(new Blob(L).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(); this.w = new Worker(URL.createObjectURL(new Blob([WORK], { type: 'text/javascript' })));
      await new Promise((ok, no) => { this.w.onmessage = (e) => { const d = e.data; if (d.ready) { this.state = 2; ok(); return; } if (d.dead) { no(new Error(d.dead)); return; } const j = this.jobs.get(d.id); if (!j) return; this.jobs.delete(d.id); d.o && d.o.length ? j(d) : j(null); }; this.w.onerror = (e) => no(e); this.w.postMessage({ wasm: b }, [b]); }); return true; } catch (e) { console.warn('no speech', e); this.state = 3; return false; } })();
  }
  /** Turn words into a sound, or null. */
  async make(text, who, o = {}) {
    const mood = o.mood || moodOf(text), key = [text, who.v, who.pitch.toFixed(3), who.throat.toFixed(3), mood.panic.toFixed(2), mood.shout.toFixed(1), !!o.radio].join('|'); if (this.keep.has(key)) { const b = this.keep.get(key); this.keep.delete(key); this.keep.set(key, b); return b; } if (!(await this.load())) return null; const A = this.g.audio; if (!A.ready) return null;
    const P = mood.panic, H = mood.shout, f = who.v === 1, L = parts(text, mood, o.radio); if (!L.length) return null; const k = { pitch: who.pitch * (1 + (f ? 0.50 : 1.05) * P + (f ? 0.18 : 0.26) * H * (1 - P * 0.4)), range: who.range * (1 + 0.55 * P + 0.3 * H), speed: who.speed * (1 + (f ? 0.10 : -0.04) * P), throat: who.throat - (f ? 0 : 0.032) * P - (f ? 0.004 : 0.012) * H, breath: who.breath * (1 + 0.6 * P), rough: Math.min(0.12, who.rough + 0.035 * P + 0.01 * H), trem: who.trem + 0.045 * P, hz: P > 0.3 ? 7.5 : who.hz, rise: who.rise + 0.22 * P, jit: who.jit + 0.014 * P };
    const id = ++this.n, d = await new Promise((ok) => { this.jobs.set(id, ok); this.w.postMessage({ id, v: who.v, k, parts: L, effort: clamp(0.12 + 0.55 * H + 0.35 * P, 0, 1) }); setTimeout(() => { if (this.jobs.delete(id)) ok(null); }, 9000); }); if (!d) return null;
    const b = A.ctx.createBuffer(1, d.o.length, d.R); b.getChannelData(0).set(d.o); this.keep.set(key, b); while (this.keep.size > (this.g.isMobile ? 24 : 60)) this.keep.delete(this.keep.keys().next().value); return b;
  }
  /** Say it. o: { pos, out, radio, mood, vol, tag (one mouth says one thing at a time), follow } -> { dur, stop } */
  async say(text, who, o = {}) {
    if (!this.ok || !text) return null; const A = this.g.audio, now = performance.now(), tag = o.tag || text, n = this.on.filter((q) => q.until > now); this.on = n; if (o.minor && n.length >= (this.g.isMobile ? 2 : 4)) return null; const b = await this.make(text, who, o); if (!b || !A.ready || (o.still && !o.still())) return null; for (const q of this.on) if (q.tag === tag) q.stop();
    return this.play(b, who, { ...o, tag });
  }
  play(b, who, o) {
    const A = this.g.audio, ac = A.ctx, t = ac.currentTime + (o.when || 0), s = ac.createBufferSource(), g = ac.createGain(), mood = o.mood || { panic: 0, shout: 0 }; s.buffer = b; let end = s; const chain = (type, f, Q = 0.7, gain = 0) => { const q = ac.createBiquadFilter(); q.type = type; q.frequency.value = f; q.Q.value = Q; q.gain.value = gain; end.connect(q); end = q; };
    if (who.mask) { chain('lowpass', 1500, 0.8); chain('peaking', 620, 1.6, 9); chain('highpass', 160); } if (o.radio) { chain('highpass', 420); chain('lowpass', 2700, 0.9); chain('peaking', 1500, 1.1, 6); const w = ac.createWaveShaper(), c = new Float32Array(257); for (let i = 0; i < 257; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 3.2) * 0.8; } w.curve = c; end.connect(w); end = w; }
    g.gain.value = (o.vol ?? 1) * (who.mask ? 1.5 : 1) * (0.62 + 0.38 * mood.shout) * (o.radio ? 0.62 : 0.85); end.connect(g); g.connect(o.out || (o.pos ? A.dest(o.pos, { reverb: 0.16 + 0.12 * mood.shout }) : A.master)); s.start(t); const j = { tag: o.tag, until: performance.now() + b.duration * 1000 + (o.when || 0) * 1000, dur: b.duration, stop: () => { j.until = 0; try { g.gain.setTargetAtTime(0, ac.currentTime, 0.02); s.stop(ac.currentTime + 0.1); } catch (e) { void e; } } }; this.on.push(j); return j;
  }
  stop() { for (const q of this.on.splice(0)) q.stop(); }
  /** The player's own voice, by the character being played. */
  me() { const id = this.g.settings.playerModel || 'kodii', a = ARCH_BY_ID[id]; if (this.mine && this.mine.id === id) return this.mine.p; const f = a && (a.look && a.look.female || a.female); this.mine = { id, p: voiceFor(id, f ? 'f' : 'm') }; return this.mine.p; }
  of(n) { return n.tongue ||= voiceFor(n.archId, n.voice ? n.voice.type : 'm', frac((n.seed || 0) * 0.37) * 3 | 0); }
}
