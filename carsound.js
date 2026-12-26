// carsound.js - what vehicles sound like: recorded engines crossfaded by revs and load, plus recorded knocks, scraping and glass.
import * as THREE from 'three';

/** Which loops an engine is made of, and the revs each one was recorded at. */
const ENGINE = { p: [['p0', 900], ['p1', 1900], ['p2', 2900], ['p3', 4100]], v: [['v0', 1000], ['p1', 2100], ['p2', 3100], ['p3', 4300]], d: [['d0', 700], ['d1', 1250], ['d2', 1900]], t: [['p0', 1300], ['p1', 2400], ['p2', 3600]] };
const VOL = { p: [0.8, 0.9, 1, 1], v: [1.3, 1.1, 1.1, 1.05], d: [1.3, 1.15, 1.15], t: [0.7, 0.6, 0.6] };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class CarSound {
  constructor(game) { this.g = game; this.buf = null; this.one = {}; this.voices = new Map(); this.beds = {}; this.last = {}; this.count = 0; }
  get A() { return this.g.audio; }
  /** Unpack once, the first time a vehicle appears. */
  ensure() {
    if (this.wait || !this.A.ready) return this.wait; const ac = this.A.ctx; return (this.wait = (async () => {
      const m = await import('./carsfx.js'), s = atob(m.PCM), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const b = new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()), buf = {};
      for (const [k, [o, n]] of Object.entries(m.LOOPS)) { const A = ac.createBuffer(1, n, m.RATE), d = A.getChannelData(0); let v = 0; for (let i = 0; i < n; i++) { v = (v + b[o * 2 + i] + (b[o * 2 + n + i] << 8)) & 0xffff; d[i] = (v > 32767 ? v - 65536 : v) / 32768; } buf[k] = A; }
      { const n = ac.sampleRate, A = ac.createBuffer(1, n * 2, n), d = A.getChannelData(0); let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; a += (w - a) * 0.34; b += (a - b) * 0.03; d[i] = (a - b) * 1.1 * Math.min(1, Math.min(i, d.length - i) / 900); } buf.jet = A; }
      await Promise.all(Object.entries(m.ONE).map(([k, b64]) => { const r = atob(b64), q = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) q[i] = r.charCodeAt(i); return new Promise((ok) => ac.decodeAudioData(q.buffer, (d) => { this.one[k] = d; ok(); }, () => ok())); })); this.buf = buf;
    })().catch((e) => console.warn('vehicle sounds unavailable:', e && e.message)));
  }
  play(name, pos, vol = 1, rate = 1) {
    const b = this.one[name]; if (!b || vol < 0.03) { if (!this.buf) this.ensure(); return false; } const ac = this.A.ctx, t = performance.now(); if (t - (this.last[name] || 0) < 45) return false; this.last[name] = t; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = Math.min(1.6, vol); s.connect(g); g.connect(this.A.dest(pos, { reverb: 0.16, echo: vol > 0.8 ? 0.08 : 0 })); s.start(); this.count++; this.lastPlayed = name; return true;
  }
  /** A place in the world that can be moved about. */
  spot(pos, ref = 4) { const ac = this.A.ctx, p = ac.createPanner(), g = ac.createGain(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.maxDistance = 400; p.rolloffFactor = 1.15; g.connect(p); p.connect(this.A.master); const r = ac.createGain(); r.gain.value = 0.05; p.connect(r); r.connect(this.A.revIn); const o = { in: g, p }; this.move(o, pos); return o; }
  move(o, pos) { const p = o.p; if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); }
  loop(name, to, rate = 1) { const ac = this.A.ctx, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.buf[name]; s.loop = true; s.playbackRate.value = rate; g.gain.value = 0; s.connect(g); g.connect(to); s.start(0, Math.random() * s.buffer.duration * 0.9); return { s, g }; }
  /** Keep an engine running. rpm and load drive everything; vol lets a cab muffle it. */
  engine(key, kind, pos, rpm, load, vol = 1, big = 1) {
    if (!this.buf) { this.ensure(); return; } const ac = this.A.ctx, t = ac.currentTime; let v = this.voices.get(key); if (!v) { if (this.voices.size > 5) return; const at = this.spot(pos, 4.5), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4; lp.connect(at.in); v = { at, lp, L: ENGINE[kind].map(([n]) => this.loop(n, lp)) }; this.voices.set(key, v); }
    this.move(v.at, pos); v.seen = performance.now(); const E = ENGINE[kind], r = Math.max(300, rpm); let k = 0; while (k < E.length - 1 && r > E[k + 1][1]) k++; const f = k < E.length - 1 ? clamp((r - E[k][1]) / (E[k + 1][1] - E[k][1]), 0, 1) : 0;
    v.L.forEach((l, i) => { const w = i === k ? Math.cos(f * 1.5708) : i === k + 1 ? Math.sin(f * 1.5708) : 0; l.g.gain.setTargetAtTime(w * VOL[kind][i], t, 0.05); l.s.playbackRate.setTargetAtTime(clamp(r / E[i][1] / big, 0.45, 2.3), t, 0.05); });
    v.lp.frequency.setTargetAtTime(700 + load * 5200 + clamp(r / 6000, 0, 1) * 2600, t, 0.08); v.at.in.gain.setTargetAtTime(vol * (0.55 + 0.75 * load), t, 0.08);
  }
  /** An electronic siren through a horn speaker: a long wail, a quick yelp while the horn is held, the two-tone of a fire engine or the slow rise of an ambulance. */
  siren(key, pos, kind, yelp) {
    if (!this.buf) { this.ensure(); return; } const ac = this.A.ctx, t = ac.currentTime, S = this.sirens ||= new Map(); let s = S.get(key); if (!s) { if (S.size > 3) return; const at = this.spot(pos, 9), o = ac.createOscillator(), p = ac.createOscillator(), dr = ac.createWaveShaper(), b1 = ac.createBiquadFilter(), b2 = ac.createBiquadFilter(), g = ac.createGain(), c = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 255.5 - 1; c[i] = Math.tanh(x * 2.6); } dr.curve = c; o.type = 'square'; p.type = 'sawtooth'; p.detune.value = 5; b1.type = 'highpass'; b1.frequency.value = 520; b2.type = 'peaking'; b2.frequency.value = 1750; b2.Q.value = 1.1; b2.gain.value = 9; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200; g.gain.value = 0; const h = ac.createGain(); h.gain.value = 0.4; o.connect(h); p.connect(h); h.connect(dr); dr.connect(b1); b1.connect(b2); b2.connect(lp); lp.connect(g); g.connect(at.in); at.in.gain.value = 1; o.start(); p.start(); g.gain.setTargetAtTime(0.32, t, 0.05); s = { at, o, p, g, x: 0 }; S.set(key, s); }
    this.move(s.at, pos); const now = performance.now(), dt = Math.min(0.1, s.seen ? (now - s.seen) / 1000 : 0); s.seen = now; let f; if (yelp) { s.x += dt * 3.4; f = 640 + 900 * (1 - Math.abs((s.x % 1) * 2 - 1)); } else if (kind === 'fire') { s.x += dt / 1.1; f = s.x % 1 < 0.5 ? 435 : 580; } else { s.x += dt / (kind === 'ems' ? 6.2 : 4.6); const q = s.x % 1, u = q < 0.42 ? q / 0.42 : 1 - (q - 0.42) / 0.58; f = 560 * Math.pow(kind === 'ems' ? 2.35 : 2.6, Math.pow(u, 0.8)); } for (const o of [s.o, s.p]) o.frequency.setTargetAtTime(f, t, 0.012);
  }
  stop(key) { const v = this.voices.get(key); if (!v) return; this.voices.delete(key); const t = this.A.ctx.currentTime; v.at.in.gain.setTargetAtTime(0, t, 0.12); for (const l of v.L) l.s.stop(t + 0.8); setTimeout(() => v.at.p.disconnect(), 1200); }
  /** One shared bed per kind of noise (skid, scrape, crunch, roll, horn): it sits at the loudest place that wants it. */
  bed(name, vol, pos, rate = 1) { const b = (this.want ||= {})[name]; if (!b || vol > b.vol) this.want[name] = { vol, pos: { x: pos.x, y: pos.y, z: pos.z }, rate }; }
  frame() {
    if (!this.buf) { this.want = null; return; } const t = this.A.ctx.currentTime, now = performance.now(); for (const n of new Set([...Object.keys(this.beds), ...Object.keys(this.want || {})])) { const w = this.want && this.want[n]; let b = this.beds[n]; if (w && w.vol > 0.02 && !b) { const at = this.spot(w.pos, 3.5); at.in.gain.value = 1; b = this.beds[n] = { at, ...this.loop(n, at.in, w.rate), idle: 0 }; } if (!b) continue; const v = w ? w.vol : 0; b.g.gain.setTargetAtTime(v, t, n.startsWith('horn') ? 0.02 : v > 0.02 ? 0.04 : 0.09); if (w) { this.move(b.at, w.pos); b.s.playbackRate.setTargetAtTime(w.rate, t, 0.06); } if (v > 0.02) b.idle = now; else if (now - b.idle > 2500) { b.s.stop(); b.at.p.disconnect(); delete this.beds[n]; } }
    if (this.sirens) for (const [k, s] of this.sirens) if (now - s.seen > 220) { this.sirens.delete(k); s.g.gain.setTargetAtTime(0, t, 0.06); s.o.stop(t + 0.5); s.p.stop(t + 0.5); setTimeout(() => s.at.p.disconnect(), 700); }
    for (const [k, v] of this.voices) if (now - v.seen > 500) this.stop(k); this.want = null;
  }
}
void THREE;
