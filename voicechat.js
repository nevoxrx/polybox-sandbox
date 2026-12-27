/**
 * Talking to each other. The microphone (and what the soundboard plays) is cut into short pieces, packed with Opus, sent to
 * the other players and put back together there: at the head of whoever speaks, at the speakers of a computer, or, badly, out
 * of an old network camera. The microphone only ever opens after the player asked for it, and closes again with the button.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), real = () => performance.now() / 1000, _a = V();
export const TO = { HEAD: 1, CAM: 2, PC: 4 };
const HZ = 48000, LOW = 16000, STEP = 0.06, WORK = `
class Tap extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(2048); this.n = 0; this.on = true; this.port.onmessage = () => { this.on = false; }; }
  process(I) { const c = I[0] && I[0][0], N = 128; for (let i = 0; i < N; i++) { let v = 0; if (c) { v = c[i]; if (I[0][1]) v = (v + I[0][1][i]) / 2; } this.b[this.n++] = v; if (this.n === 2048) { this.port.postMessage(this.b); this.b = new Float32Array(2048); this.n = 0; } } return this.on; } }
class Crush extends AudioWorkletProcessor { constructor(o) { super(); const p = o.processorOptions; this.k = p.rate / sampleRate; this.q = p.bits; this.drop = p.drop; this.f = 1; this.v = 0; this.m = 1; this.t = 0; this.on = true; this.port.onmessage = () => { this.on = false; }; }
  process(I, O) { const c = I[0] && I[0][0], o = O[0][0]; for (let i = 0; i < o.length; i++) { this.f += this.k; if (this.f >= 1) { this.f -= 1; const w = c ? c[i] : 0, x = w > 1 ? 1 : w < -1 ? -1 : w === w ? w : 0, s = Math.sign(x), l = Math.log1p(255 * Math.abs(x)) / Math.log1p(255), r = Math.round(l * this.q) / this.q; this.v = s * (Math.pow(256, r) - 1) / 255; if (this.t-- <= 0) { this.t = 90 + Math.random() * 500; this.m = Math.random() < this.drop ? 0.02 + Math.random() * 0.2 : 1; } } o[i] = this.v * this.m; } return this.on; } }
registerProcessor('pb-tap', Tap); registerProcessor('pb-crush', Crush);`;

let work = null;
/** The two small programs that run on the sound thread. False where the page may not have them. */
export const workers = (ac) => work ||= (async () => { try { if (!ac.audioWorklet) return false; const u = URL.createObjectURL(new Blob([WORK], { type: 'text/javascript' })); await ac.audioWorklet.addModule(u); URL.revokeObjectURL(u); workers.ok = true; return true; } catch { return false; } })();

const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
const unb64 = (s) => { const r = atob(s), u = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u; };

/** Another sample rate, piece after piece without a click where they meet. */
class Resample {
  constructor(from, to) { this.k = from / to; this.p = 0; this.last = 0; this.lp = 0; this.a = Math.min(1, to / from * 1.6); }
  run(x) { if (Math.abs(this.k - 1) < 1e-6) return x; const n = Math.max(0, Math.ceil((x.length - this.p) / this.k) + 1), o = new Float32Array(n); if (this.a < 1) { const y = new Float32Array(x.length); let l = this.lp; for (let i = 0; i < x.length; i++) y[i] = l += (x[i] - l) * this.a; this.lp = l; x = y; } let p = this.p, j = 0; for (; p < x.length && j < n; p += this.k, j++) { const i = Math.floor(p), f = p - i, b = x[i], a = i ? x[i - 1] : this.last; o[j] = a + (b - a) * f; } this.p = Math.max(0, p - x.length); this.last = x[x.length - 1]; return j === n ? o : o.subarray(0, j); }
}

/* Four bits a sample, for browsers that cannot do Opus */
const IX = [-1, -1, -1, -1, 2, 4, 6, 8], ST = (() => { const t = [7]; while (t.length < 89) t.push(Math.min(32767, Math.floor(t[t.length - 1] * 1.1 + 0.6))); return t; })();
class Adpcm {
  constructor() { this.v = 0; this.i = 0; }
  pack(x) { const o = new Uint8Array(3 + (x.length >> 1)); o[0] = this.v & 255; o[1] = (this.v >> 8) & 255; o[2] = this.i; for (let n = 0; n < (x.length & ~1); n++) { const c = this.code(Math.round(clamp(x[n], -1, 1) * 32000)); o[3 + (n >> 1)] |= n & 1 ? c << 4 : c; } return o; }
  code(s) { const st = ST[this.i]; let d = s - this.v, c = 0, e = st >> 3; if (d < 0) { c = 8; d = -d; } if (d >= st) { c |= 4; d -= st; e += st; } if (d >= st >> 1) { c |= 2; d -= st >> 1; e += st >> 1; } if (d >= st >> 2) { c |= 1; e += st >> 2; } this.go(c, e); return c; }
  go(c, e) { this.v = clamp(this.v + (c & 8 ? -e : e), -32768, 32767); this.i = clamp(this.i + IX[c & 7], 0, 88); }
  open(u) { if (u.length < 4) return new Float32Array(0); this.v = (u[0] | (u[1] << 8)) << 16 >> 16; this.i = clamp(u[2], 0, 88); const o = new Float32Array((u.length - 3) * 2); for (let n = 0; n < o.length; n++) { const c = (u[3 + (n >> 1)] >> (n & 1 ? 4 : 0)) & 15, st = ST[this.i]; let e = st >> 3; if (c & 4) e += st; if (c & 2) e += st >> 1; if (c & 1) e += st >> 2; this.go(c, e); o[n] = this.v / 32768; } return o; }
}

/** Listens to a node and hands over what goes through it. */
class Tap {
  constructor(ac, node, take) {
    this.node = node; this.end = ac.createGain(); this.end.gain.value = 0; this.end.connect(ac.destination);
    if (workers.ok) { this.w = new AudioWorkletNode(ac, 'pb-tap', { numberOfInputs: 1, numberOfOutputs: 1 }); this.w.port.onmessage = (e) => take(e.data); } else { this.w = ac.createScriptProcessor(2048, 1, 1); this.w.onaudioprocess = (e) => take(new Float32Array(e.inputBuffer.getChannelData(0))); } node.connect(this.w); this.w.connect(this.end);
  }
  off() { try { this.node.disconnect(this.w); } catch { /* it went first */ } this.w.disconnect(); this.end.disconnect(); if (this.w.port) this.w.port.postMessage(0); else this.w.onaudioprocess = null; }
}

/** One thing that is sent: 0 the microphone, 1 what the computer plays. */
class Out {
  constructor(vc, ch, node) { this.vc = vc; this.ch = ch; this.n = Math.floor(Math.random() * 60000); this.floor = 0.004; this.hang = 0; this.level = 0; this.speaking = false; this.pre = null; this.L = []; this.have = 0; this.mode = null; const ac = vc.A.ctx; this.rate = ac.sampleRate; this.tap = new Tap(ac, node, (x) => this.take(x)); }
  take(x) {
    const vc = this.vc, op = vc.opus && vc.allOpus() ? 'o' : 'a'; if (op !== this.mode) { this.mode = op; this.rs = new Resample(this.rate, op === 'o' ? HZ : LOW); this.size = Math.round((op === 'o' ? HZ : LOW) * STEP); this.L = []; this.have = 0; this.ad = new Adpcm(); } const y = this.rs.run(x); this.L.push(y); this.have += y.length;
    while (this.have >= this.size) { const f = new Float32Array(this.size); let i = 0; while (i < this.size) { const a = this.L[0], k = Math.min(a.length, this.size - i); f.set(k === a.length ? a : a.subarray(0, k), i); i += k; if (k === a.length) this.L.shift(); else this.L[0] = a.subarray(k); } this.have -= this.size; this.frame(f); }
  }
  frame(f) {
    let s = 0; for (let i = 0; i < f.length; i += 2) s += f[i] * f[i]; const r = Math.sqrt(s / (f.length / 2)); this.level = r; const T = this.ch ? 0.0006 : Math.max(0.0055, this.floor * 2.6); if (!this.ch) this.floor += (Math.min(r, 0.05) - this.floor) * (r < this.floor ? 0.12 : 0.006);
    if (r > T) this.hang = this.ch ? 0.4 : 0.45; else this.hang -= STEP; const on = this.hang > 0; if (!on) { this.speaking = false; this.pre = f; return; } if (!this.speaking) { this.speaking = true; if (this.pre) this.pack(this.pre); this.pre = null; } this.pack(f);
  }
  pack(f) {
    const vc = this.vc, w = vc.way(this.ch); if (!w) return; if (this.mode === 'a') { vc.post(this.ch, ++this.n & 65535, 'a', b64(this.ad.pack(f)), w); return; }
    try {
      if (!this.enc || this.enc.state !== 'configured') { this.t = 0; this.enc = new AudioEncoder({ output: (c) => { const u = new Uint8Array(c.byteLength); c.copyTo(u); const q = this.vc.way(this.ch); if (q) vc.post(this.ch, ++this.n & 65535, 'o', b64(u), q); }, error: () => { vc.opus = false; } }); this.enc.configure({ codec: 'opus', sampleRate: HZ, numberOfChannels: 1, bitrate: vc.g.net.link && vc.g.net.link.constructor.kind === 'room' ? 12000 : this.ch ? 28000 : 22000, opus: { frameDuration: 60000, application: this.ch ? 'audio' : 'voip' } }); }
      const d = new AudioData({ format: 'f32-planar', sampleRate: HZ, numberOfFrames: f.length, numberOfChannels: 1, timestamp: this.t, data: f }); this.t += STEP * 1e6; this.enc.encode(d); d.close();
    } catch { vc.opus = false; this.enc = null; }
  }
  off() { this.tap.off(); try { if (this.enc) this.enc.close(); } catch { /* already closed */ } }
}

/** One voice that is heard: from whom, and where it comes out. */
class In {
  constructor(vc, P, ch) { this.vc = vc; this.P = P; this.ch = ch; this.next = 0; this.last = -1; this.heard = real(); this.level = 0; this.cam = null; this.taps = new Map(); const ac = vc.A.ctx, G = () => { const g = ac.createGain(); g.gain.value = 0; return g; }; this.in = ac.createGain(); this.pan = ac.createPanner(); const p = this.pan; p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 3.2; p.maxDistance = 400; p.rolloffFactor = 1.05; this.head = G(); this.far = G(); this.toCam = G(); this.in.connect(this.head); this.head.connect(p); p.connect(vc.bus); const r = this.rev = ac.createGain(); r.gain.value = 0.10; p.connect(r); r.connect(vc.A.revIn); this.in.connect(this.far); this.far.connect(vc.bus); this.in.connect(this.toCam); }
  put(seq, how, s, to, cam, pc) {
    if (this.last >= 0) { const d = (seq - this.last + 65536) & 65535; if (d === 0 || d > 60000) return; if (d > 1 && d < 5) this.gap = d - 1; } this.last = seq; this.heard = real(); this.to = to; this.aim = cam; this.pc = pc; let u; try { u = unb64(s); } catch { return; } if (!u.length || u.length > 1600) return;
    if (how === 'a') { this.ad ||= new Adpcm(); this.play(this.ad.open(u), LOW); return; }
    try { if (!this.dec || this.dec.state !== 'configured') { this.t = 0; this.dec = new AudioDecoder({ output: (d) => { const x = new Float32Array(d.numberOfFrames); d.copyTo(x, { planeIndex: 0, format: 'f32-planar' }); const hz = d.sampleRate; d.close(); this.play(x, hz); }, error: () => { this.dec = null; } }); this.dec.configure({ codec: 'opus', sampleRate: HZ, numberOfChannels: 1 }); } this.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: this.t += STEP * 1e6, data: u })); } catch { this.dec = null; }
  }
  play(x, hz) {
    if (!x.length || this.dead) return; const ac = this.vc.A.ctx, t = ac.currentTime; if (!this.rs || this.hz !== hz) { this.hz = hz; this.rs = new Resample(hz, ac.sampleRate); } const y = this.rs.run(x); if (!y.length) return; let s = 0; for (let i = 0; i < y.length; i++) if (!(y[i] < 2 && y[i] > -2)) y[i] = 0; for (let i = 0; i < y.length; i += 4) s += y[i] * y[i]; this.level = Math.sqrt(s / (y.length / 4)); const b = ac.createBuffer(1, y.length, ac.sampleRate); b.copyToChannel(y, 0);
    if (this.next < t + 0.012 || this.next > t + 1.2) { this.fresh = true; this.next = t + (this.vc.lag || 0.14); } const n = ac.createBufferSource(); n.buffer = b; if (this.fresh) { const g = ac.createGain(); g.gain.setValueAtTime(0, this.next); g.gain.linearRampToValueAtTime(1, this.next + 0.012); n.connect(g); g.connect(this.in); this.fresh = false; } else n.connect(this.in); n.start(this.next); this.next += b.duration;
  }
  get live() { return real() - this.heard < 0.45; }
  /** Every frame: where the voice is, how loud, and into which cameras it goes. */
  step() {
    const vc = this.vc, g = vc.g, ac = vc.A.ctx, t = ac.currentTime, set = (n, v) => { if (Math.abs((n.w ?? -1) - v) > 0.004) { n.w = v; n.gain.setTargetAtTime(v, t, 0.05); } }, on = this.live && !this.P.mute, eye = g.camera.position, at = this.at ||= V(); let near = 0, far = 0;
    if (on && this.to & TO.PC && this.pc) { const p = g.net.find(this.pc); if (p) { at.copy(p.group.position); near = 0.9; } } if (on && this.to & TO.HEAD) { const n = this.P.npc, c = n ? n.root.position : this.P.tr.cur; if (near < 0.1) at.set(c.x, c.y + 1.62, c.z); const d = at.distanceTo(eye); near = 1; if (g.settings.voiceNear !== true) far = clamp((d - 14) / 30, 0, 1) * 0.42; if (!this.P.map || this.P.map === g.map.id) void 0; else { near = 0; far = 0.42; } }
    if (this.pan.positionX) { this.pan.positionX.setTargetAtTime(at.x, t, 0.04); this.pan.positionY.setTargetAtTime(at.y, t, 0.04); this.pan.positionZ.setTargetAtTime(at.z, t, 0.04); } else this.pan.setPosition(at.x, at.y, at.z); set(this.head, near); set(this.far, far);
    const cam = on && this.to & TO.CAM && this.aim ? g.net.find(this.aim) : null, C = cam && cam.dev && cam.dev.kind === 'ipcam' ? cam.dev : null; if (C !== this.cam) { if (this.cam) try { this.toCam.disconnect(); } catch { /* the camera is gone */ } this.cam = C; if (C) this.toCam.connect(C.speaker()); } set(this.toCam, C && C.live ? 1 : 0); if (C) C.loud(this.level);
    if (g.cams) g.cams.into(this, this.in, near ? at : null, near);
  }
  off() { this.dead = true; for (const n of [this.in, this.head, this.far, this.toCam, this.pan, this.rev]) n.disconnect(); try { if (this.dec) this.dec.close(); } catch { /* already closed */ } }
}

export class VoiceChat {
  constructor(game) {
    this.g = game; this.A = game.audio; this.on = false; this.camTo = null; this.ins = new Map(); this.mic = null; this.outs = [null, null]; this.asked = 0; this.board = null; this.opus = false; this.pend = []; this.held = 0; this.why = null; const N = game.net;
    (async () => { try { this.canHear = typeof AudioDecoder === 'function' && (await AudioDecoder.isConfigSupported({ codec: 'opus', sampleRate: HZ, numberOfChannels: 1 })).supported; this.opus = this.canHear && typeof AudioEncoder === 'function' && (await AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: HZ, numberOfChannels: 1, bitrate: 22000 })).supported; } catch { this.canHear = false; this.opus = false; } if (N.on) N.send('who', N.card()); })();
    N.onVoice = (P, d) => this.hear(P, d); this.dress();
  }
  /** Where everything the others say is mixed. */
  get bus() { if (!this._bus) { const ac = this.A.ctx, c = ac.createDynamicsCompressor(); c.threshold.value = -20; c.ratio.value = 4; c.attack.value = 0.004; c.release.value = 0.2; this._bus = ac.createGain(); this._bus.gain.value = this.g.settings.voiceVol ?? 1.3; this._bus.connect(c); c.connect(this.A.master); } return this._bus; }
  volume(v) { if (this._bus) this._bus.gain.value = v; }
  allOpus() { for (const p of this.g.net.players.values()) if (p.npc !== undefined && !p.op) return false; return true; }

  /* ------------------------------------------------ the microphone ------------------------------------------------ */
  /** Ask for the microphone. Only from a tap or a key: the browser shows its question then. */
  async open() {
    if (this.mic) return true; if (this.wait) return this.wait; return this.wait = (async () => {
      try {
        this.A.init(); const ac = this.A.ctx; if (!ac || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('none'), { name: 'NotSupportedError' }); await workers(ac); const echo = this.g.settings.micClean !== false, s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: echo, noiseSuppression: echo, autoGainControl: true, channelCount: 1 } });
        const src = ac.createMediaStreamSource(s), hp = ac.createBiquadFilter(), gain = ac.createGain(), out = ac.createGain(); hp.type = 'highpass'; hp.frequency.value = 85; gain.gain.value = this.g.settings.micGain ?? 1.2; src.connect(hp); hp.connect(gain); gain.connect(out); this.mic = { s, src, hp, gain, out }; for (const t of s.getAudioTracks()) t.addEventListener('ended', () => { if (this.mic && this.mic.s === s) { this.shut(); this.set(false); this.g.ui.toast('The microphone was disconnected'); } }); this.why = null; this.outs[0] = new Out(this, 0, out); return true;
      } catch (e) { const n = e && e.name; this.why = n === 'NotAllowedError' || n === 'SecurityError' ? (window.claude && window.claude.use ? 'The microphone is not available inside this app. It works on the website version' : 'The browser does not allow the microphone for this page. Allow it in the site settings') : n === 'NotFoundError' ? 'No microphone was found' : n === 'NotReadableError' ? 'Another app is using the microphone' : 'This browser has no microphone support'; this.g.ui.toast(this.why, 4200); return false; } finally { this.wait = null; }
    })();
  }
  /** Let go of the microphone for real: the recording mark of the phone goes out. */
  shut() { const m = this.mic; if (!m) return; this.mic = null; if (this.outs[0]) { this.outs[0].off(); this.outs[0] = null; } for (const t of m.s.getTracks()) t.stop(); for (const n of [m.src, m.hp, m.gain, m.out]) n.disconnect(); }
  /** Voice chat on or off. */
  async set(v) { if (v && !(await this.open())) v = false; this.on = !!v; if (!this.on && !this.camTo) this.shut(); this.paint(); return this.on; }
  async toggle() { const was = this.on, on = await this.set(!was); if (on !== was) { this.g.audio.ui(); if (on) this.g.ui.toast(this.g.net.on ? 'Voice chat on: the others hear you' : 'Microphone on. Others hear you once you are on a server', 2600); else this.g.ui.toast('Voice chat off'); } return on; }
  /** Talk through a camera (or stop doing so). */
  async talkTo(dev) { if (dev && !(await this.open())) dev = null; if (this.camTo && this.camTo !== dev) try { if (this.mic) this.mic.out.disconnect(this.camTo.speaker()); } catch { /* the camera is gone */ } const was = this.camTo; this.camTo = dev; if (dev && dev !== was && this.mic) this.mic.out.connect(dev.speaker()); if (!dev && !this.on) this.shut(); this.paint(); return !!dev; }
  /** Hold to talk, tap to switch: the same key does both. */
  down() { this.held = real(); this.was = this.on; if (!this.on) this.set(true).then((v) => { if (v && this.g.isMobile !== true) this.g.audio.ui(); if (!v) this.held = 0; }); }
  up() { if (!this.held) return; const long = real() - this.held > 0.45; this.held = 0; if (long || this.was) this.set(false); else this.g.ui.toast(this.g.net.on ? 'Voice chat on' : 'Microphone on. Others hear you once you are on a server', 2200); }

  /* ------------------------------------------------ sending ------------------------------------------------ */
  /** The soundboard starts or stops being sent to the others. */
  feed(node) { if (this.board === node) return; if (this.outs[1]) { this.outs[1].off(); this.outs[1] = null; } this.board = node; if (node) workers(this.A.ctx).then(() => { if (this.board === node && !this.outs[1]) this.outs[1] = new Out(this, 1, node); }); }
  /** Where a stream goes right now: [marks, camera, computer], or null for nowhere. */
  way(ch) {
    const N = this.g.net; if (!N.on || !N.live || !N.players.size) return null; let to = 0, cam = 0, pc = 0; const R = this.route || {}, C = this.camTo && this.camTo.live && this.camTo.prop.nid ? this.camTo.prop.nid : 0; if (ch === 0) { if (this.on) to |= TO.HEAD; if (C) { to |= TO.CAM; cam = C; } } else { if (R.chat) to |= TO.HEAD; if (R.pc && R.pc.prop && R.pc.prop.nid) { to |= TO.PC; pc = R.pc.prop.nid; } const D = R.cam && R.cam.live && R.cam.prop.nid; if (D) { to |= TO.CAM; cam = D; } } return to ? [to, cam, pc] : null;
  }
  post(ch, n, how, s, w) { const L = this.g.net.link; if (L && L.voice) L.voice([ch, n, how, w[0], w[1], w[2], s]); this.sent = (this.sent || 0) + 1; }

  /* ------------------------------------------------ hearing ------------------------------------------------ */
  hear(P, d) {
    if (!Array.isArray(d) || !this.A.ready) return; const [ch, n, how, to, cam, pc, s] = d; if ((ch !== 0 && ch !== 1) || !(n >= 0 && n < 65536) || (how !== 'o' && how !== 'a') || !(to > 0 && to < 8) || typeof s !== 'string' || s.length > 2200) return; if (how === 'o' && !this.canHear) return; const purse = P.vPurse ||= { t: 0, n: 40 }, t = real(); purse.n = Math.min(60, purse.n + (t - purse.t) * 42); purse.t = t; if (purse.n < 1) return; purse.n--;
    if (to & TO.HEAD) P.speaks = t; const id = (x) => (typeof x === 'string' && x.length < 90 ? x : null), k = P.id + ':' + ch; let q = this.ins.get(k); if (!q || q.P !== P) { if (q) q.off(); q = new In(this, P, ch); this.ins.set(k, q); } q.put(n, how, s, to, id(cam), id(pc)); this.got = (this.got || 0) + 1;
  }
  /** Whether a player is speaking right now, for the mark over their head. */
  static speaks(P) { return !P.mute && real() - (P.speaks || -9) < 0.5; }
  frame(dt) {
    for (const [k, q] of this.ins) { if (!this.g.net.players.has(q.P.id) || real() - q.heard > 20) { q.off(); this.ins.delete(k); if (this.g.cams) this.g.cams.forget(q); continue; } q.step(); }
    if (this.camTo && (!this.camTo.live || !this.g.devices.list.includes(this.camTo))) this.talkTo(null); if ((this.uiT = (this.uiT || 0) - dt) < 0) { this.uiT = 0.06; this.paint(); const o = this.outs[0]; if (this.camTo && o) this.camTo.loud(o.speaking ? o.level : 0); }
  }
  get speaking() { return !!(this.outs[0] && this.outs[0].speaking); }

  /* ------------------------------------------------ the button ------------------------------------------------ */
  dress() {
    const b = this.btn = document.getElementById('micbtn'); if (!b) return; const stop = (e) => e.stopPropagation(); b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); }); for (const t of ['touchstart', 'mousedown']) b.addEventListener(t, stop, { passive: true });
    b.addEventListener('click', (e) => { e.stopPropagation(); this.toggle(); }); this.paint();
  }
  paint() { const b = this.btn; if (!b) return; const live = !!this.mic, k = `${this.on}|${!!this.camTo}|${this.speaking && live}`; if (k === this.pk) return; this.pk = k; b.classList.toggle('on', this.on); b.classList.toggle('cam', !this.on && !!this.camTo); b.classList.toggle('talk', live && this.speaking); b.setAttribute('aria-pressed', this.on); b.setAttribute('aria-label', this.on ? 'Voice chat is on. Turn the microphone off' : 'Voice chat is off. Turn the microphone on'); }
  end() { for (const q of this.ins.values()) q.off(); this.ins.clear(); }
}
