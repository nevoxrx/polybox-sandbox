/**
 * The old network camera: it turns, tilts and zooms by motor, sends a poor picture and terrible sound to any computer that
 * knows its address, and says out loud whatever is sent back to it. Everything here happens inside the game: addresses come
 * from the ranges that are reserved for documentation, and nothing ever leaves the server the players are on.
 */
import * as THREE from 'three';
import { Device } from './devices.js';
import { SHADOW_ONLY_LAYER } from './characters.js';
import { workers } from './voicechat.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), D = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), real = () => performance.now() / 1000, rand = (a, b) => a + Math.random() * (b - a);
const _a = V(), _b = V(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _t = new THREE.Quaternion(), UP = V(0, 1, 0), RIGHT = V(1, 0, 0), AT = new THREE.Vector2(0, 0);
export const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const NETS = ['203.0.113', '198.51.100', '192.0.2'], PORTS = [81, 80, 8080, 8081, 88, 8090];
const NIGHT = 0.2, DAY = 0.28, LIT = 0.5, BRIGHT = 0.62; // how bright the raw picture is when the camera gives up on colour, and when it takes it back: by day, and under a night sky
export const LIMIT = { pan: 175, up: 85, down: -25, zoom: 5 };

export class IpCam extends Device {
  constructor(s, p) {
    super(s, p); this.kind = 'ipcam'; this.vital = ['mainboard', 'base']; this.echo = false; this.on = true; this.uid = 'cam' + Math.random().toString(36).slice(2, 8); this.eye = p.meta.eye || [0, 0.035, 0.038]; this.sd = [];
    this.s = { p: 0, t: 0, z: 1, vp: 0, vt: 0, vz: 0, pat: 0, dir: 1, ir: 1, fl: 0, nm: 'IP Camera', pin: 0, br: 5, ct: 5, vo: 8, vi: 8 }; this.lamp = this.led('power', '#ff3a22'); this.irl = this.led('ir', '#ff1a08'); this.shown = 1; this.since = real(); this.pose(); this.glow();
  }
  /** An address that is the same for every player: made from the name the server gave the thing. */
  get key() { return this.prop.nid || this.uid; }
  get ip() { const h = hash(this.key); return `${NETS[h % 3]}.${2 + (h >>> 4) % 250}`; }
  get port() { return PORTS[(hash(this.key) >>> 14) % PORTS.length]; }
  get addr() { return `${this.ip}:${this.port}`; }
  get live() { return this.on && !this.dead; }
  get blind() { return this.lost.has('lens') || this.lost.has('head'); }
  get stuck() { return this.lost.has('motor'); }
  get out() { return 0; }
  label() { return this.dead ? null : this.on ? 'Unplug the camera' : 'Plug the camera in'; }
  use() { this.plug(!this.on); }
  signal(v) { this.plug(!!v); }
  plug(v) { if (this.dead || v === this.on) return; this.on = v; this.since = real(); this.noise('bandpass', v ? 1900 : 1300, 2, 0.4, 0.04); if (v) this.sound('sine', 1240, 1240, 0.05, 0.12, 0.9); this.onToggle(v); this.tell(); }
  onToggle() { if (!this.on) this.s.vp = this.s.vt = this.s.vz = 0; this.glow(); }
  glow() { const v = this.live; if (this.lamp) this.lamp.emissiveIntensity = v ? 1.3 : 0; if (this.irl) this.irl.emissiveIntensity = v && (this.dark ?? (this.s.ir === 2 || (this.s.ir === 1 && !!this.g.cams && this.g.cams.night))) ? 0.55 : 0; for (const m of this.meshes('plug')) m.visible = this.on; }

  /* ------------------------------------------------ motors ------------------------------------------------ */
  /** Which way it looks: pan to the right, then tilt up, both in degrees. */
  turnTo(o) { return o.setFromAxisAngle(UP, -this.s.p * D).multiply(_t.setFromAxisAngle(RIGHT, -this.s.t * D)); }
  pose() {
    const off = this.prop.dmg ? this.prop.dmg.off : _b.set(0, 0, 0), put = (n, q) => { const p = _a.set(0, this.eye[1], 0).sub(off).clone(); for (const m of this.meshes(n)) { m.quaternion.copy(q); m.position.copy(p).sub(p.clone().applyQuaternion(q)); } }; put('head', _p.setFromAxisAngle(UP, -this.s.p * D)); this.turnTo(_p); put('lens', _p); put('ir', _p); this.was = `${this.s.p.toFixed(2)}|${this.s.t.toFixed(2)}`;
  }
  drive(vp, vt) { const s = this.s; if (s.vp === vp && s.vt === vt && !s.pat) return; s.vp = vp; s.vt = vt; s.pat = 0; this.tell(); }
  zoom(v) { if (this.s.vz === v) return; this.s.vz = v; this.tell(); }
  /** Turn by a little at once: the picture was dragged. */
  nudge(dp, dt) { const s = this.s; s.pat = s.vp = s.vt = 0; s.p = clamp(s.p + dp, -LIMIT.pan, LIMIT.pan); s.t = clamp(s.t + dt, LIMIT.down, LIMIT.up); this.busy = 0.15; this.tell(true); }
  patrol(n) { const s = this.s; s.pat = s.pat === n ? 0 : n; s.vp = s.vt = 0; s.dir = 1; this.tell(); }
  /** Its drive() turns the head; there is no tray for discs in it. */
  get trays() { return []; }
  home() { const s = this.s; s.pat = 3; s.vp = s.vt = 0; this.tell(); }
  set(k, v) { this.s[k] = v; this.tell(); }
  tell(soft = false) { if (this.g.cams) this.g.cams.tell(this, soft); }
  update(dt) {
    const s = this.s; if (this.live && !this.stuck) {
      let a = s.vp, b = s.vt; if (s.pat === 1) { a = s.dir * 0.6; if (Math.abs(s.p) >= 118 && Math.sign(s.p) === s.dir) s.dir = -s.dir; } else if (s.pat === 2) { b = s.dir * 0.6; if (s.t >= LIMIT.up - 1) s.dir = -1; else if (s.t <= LIMIT.down + 1) s.dir = 1; } else if (s.pat === 3) { a = clamp(-s.p / 5, -1, 1); b = clamp(-s.t / 5, -1, 1); if (Math.abs(s.p) < 0.3 && Math.abs(s.t) < 0.3) { s.p = s.t = 0; s.pat = 0; } }
      const p = s.p, t = s.t; s.p = clamp(s.p + a * 46 * dt, -LIMIT.pan, LIMIT.pan); s.t = clamp(s.t + b * 34 * dt, LIMIT.down, LIMIT.up); s.z = clamp(s.z * Math.exp(s.vz * 0.95 * dt), 1, LIMIT.zoom); if (s.p !== p || s.t !== t) this.busy = 0.09; this.busy = Math.max(0, (this.busy || 0) - dt);
    } else this.busy = 0; this.sys.hum(this, this.busy > 0, 168 + 14 * Math.sin(this.t * 31), 0.05, 'sawtooth'); if (this.was !== `${s.p.toFixed(2)}|${s.t.toFixed(2)}`) this.pose();
  }
  onBreak(lost, left) { super.onBreak(lost, left); this.pose(); this.glow(); }
  kill(b) { super.kill(b); this.s.vp = this.s.vt = this.s.vz = this.s.pat = 0; this.glow(); }
  drown(l) { super.drown(l); this.glow(); }

  /* ------------------------------------------------ sound ------------------------------------------------ */
  /** Whatever goes in here comes out of the camera, badly. */
  speaker() { return this.g.cams.mouth(this).in; }
  /** Somebody is talking through it: people nearby notice. */
  loud(l) { if (l > 0.008) { this.talkT = real(); this.talk = (this.talk || 0) + 1; } }
  /** Where the glass is and which way it looks. */
  view(cam) { const g = this.prop.group, off = this.prop.dmg ? this.prop.dmg.off : _b.set(0, 0, 0); this.turnTo(_p); _a.set(0, 0, this.eye[2] + 0.004).applyQuaternion(_p); _a.y += this.eye[1]; cam.position.copy(_a.sub(off)).applyQuaternion(g.quaternion).add(g.position); cam.quaternion.copy(g.quaternion).multiply(_p).multiply(_q.setFromAxisAngle(UP, Math.PI)); if (this.s.fl) cam.quaternion.multiply(_q.setFromAxisAngle(V(0, 0, 1), Math.PI)); }
  dispose() { super.dispose(); if (this.g.cams) this.g.cams.gone(this); }
}

/** An old codec, a tiny speaker and a worse microphone, as one chain of nodes. */
function trash(ac, clip, { hp = 420, lp = 2700, rate = 7600, bits = 22, drop = 0.05, drive = 2.2, late = 0.25, out = 0.9 } = {}) {
  const N = [], add = (n) => { N.push(n); return n; }, bq = (type, f, Q = 0.7, gain = 0) => { const b = add(ac.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = Q; b.gain.value = gain; return b; }, G = (v) => { const g = add(ac.createGain()); g.gain.value = v; return g; };
  const i = G(1), pre = G(drive); let crush; if (workers.ok) { crush = add(new AudioWorkletNode(ac, 'pb-crush', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', processorOptions: { rate, bits, drop } })); } else { crush = add(ac.createWaveShaper()); const c = new Float32Array(4096); for (let k = 0; k < 4096; k++) { const x = k / 2047.5 - 1; c[k] = Math.round(x * bits) / bits; } crush.curve = c; }
  const warble = add(ac.createDelay(1)), lfo = add(ac.createOscillator()), dep = G(0.0011), sh = add(ac.createWaveShaper()); sh.curve = clip; warble.delayTime.value = Math.max(0.01, late); lfo.type = 'triangle'; lfo.frequency.value = 6.3; lfo.connect(dep); dep.connect(warble.delayTime); lfo.start(); const o = G(out);
  let e = i; for (const n of [bq('highpass', hp, 0.9), bq('highpass', hp * 0.8), pre, crush, bq('lowpass', lp, 1.1), bq('peaking', 1500, 1.3, 8), sh, bq('lowpass', lp * 1.15), warble, o]) { e.connect(n); e = n; }
  return { in: i, out: o, level: o, off() { try { lfo.stop(); } catch { /* it never ran */ } for (const n of N) n.disconnect(); if (crush.port) crush.port.postMessage(0); } };
}

const VERT = 'varying vec2 u; void main() { u = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** What the sensor makes of the light: a bent, smeared, noisy picture, in colour by day and grey as long as the infrared lamps are on. */
const FRAG = `uniform sampler2D t; uniform vec2 px; uniform float gain, grey, time, br, ct, lamp, big; varying vec2 u;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time * 7.13) * 43758.5453); }
vec3 at(vec2 p) { return texture2D(t, clamp(p, px * 0.5, 1.0 - px * 0.5)).rgb; }
void main() { vec2 c = u - 0.5; c.x *= 1.777; float r2 = dot(c, c); vec2 p = 0.5 + (u - 0.5) * (0.90 + 0.115 * r2);
  float ln = step(0.9965, h(vec2(floor(u.y * 90.0), 3.0))) * 0.006; p.x += ln; vec2 q = (floor(p / (px * 8.0)) + 0.5) * px * 8.0;
  vec3 a = at(p) * 0.5 + at(p + vec2(px.x * 1.3, 0.0)) * 0.25 + at(p - vec2(px.x * 1.3, 0.0)) * 0.25, b = (at(q) + at(q + px * 2.5) + at(q - px * 2.5)) / 3.0; float la = dot(a, vec3(0.34, 0.5, 0.16)), lb = dot(b, vec3(0.34, 0.5, 0.16));
  float s = la + (la - dot(at(p + px * 1.6), vec3(0.34, 0.5, 0.16))) * 0.55; s = mix(s, lb, 0.20 + 0.14 * step(abs(la - lb), 0.035)); s *= gain;
  float spot = mix(1.0, mix(0.50, 1.30, exp(-r2 * 1.7)), lamp); s *= spot; float n = h(floor(u / px / 1.4)) - 0.5; s += n * (0.035 + 0.030 * min(gain, 6.0)) + (h(vec2(floor(u.y / px.y / 2.0), 9.0)) - 0.5) * 0.012 * min(gain, 4.0);
  s = (s - 0.5) * (0.80 + ct * 0.07) + 0.5 + (br - 0.5) * 0.5; s = s < 0.0 ? 0.0 : s / (1.0 + max(0.0, s - 0.82) * 0.55); vec3 col = vec3(s) * vec3(0.985, 1.0, 0.99);
  if (grey < 0.5) { vec3 k = b / max(lb, 0.02); col = s * mix(vec3(1.0), k, 0.72) * vec3(1.02, 1.0, 0.94); } gl_FragColor = vec4(floor(clamp(col, 0.0, 1.0) * 63.0 + 0.5) / 63.0, 1.0); }`;

export class Cams {
  constructor(game) {
    this.g = game; this.views = new Map(); this.eyes = new Map(); this.mouths = new Map(); this.queue = new Map(); this.T = 0; this.cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.02, 180); this.cam.layers.enable(SHADOW_ONLY_LAYER); this.next = 0; this.links = new Map();
    const o = { vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, gain: { value: 1 }, grey: { value: 1 }, time: { value: 0 }, br: { value: 0.5 }, ct: { value: 5 }, lamp: { value: 1 }, big: { value: 1 } } }; this.mat = new THREE.ShaderMaterial(o); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.room = new THREE.Scene(); this.room.add(this.quad); this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    game.audio.ears = (node, pos) => this.tap(node, pos); const N = game.net; N.tap('cam', (P, d) => this.told(d)); N.tap('whole', (to) => { if (N.host) this.whole(to); });
  }
  get list() { return this.g.devices.list.filter((d) => d.kind === 'ipcam'); }
  find(addr) { return this.list.find((d) => d.addr === addr) || null; }
  /** Whose camera it is, as far as the server knows. */
  owner(d) { const m = /^(.+)~\d+$/.exec(d.prop.nid || ''), N = this.g.net; if (!N.on || !m) return null; return m[1] === N.me ? N.myName : (N.players.get(m[1]) || {}).name || null; }

  /* ------------------------------------------------ the same on every phone ------------------------------------------------ */
  row(d) { const s = d.s, r = (v) => Math.round(v * 100) / 100; return [d.prop.nid, d.on ? 1 : 0, r(s.p), r(s.t), r(s.z), s.vp, s.vt, s.vz, s.pat, s.dir, s.ir, s.fl, s.br, s.ct, s.vo, s.vi, s.pin, s.nm]; }
  tell(d, soft) { const N = this.g.net; if (!N.on || !N.live || N.replay || this.hush || !d.prop.nid) return; const t = real(); if (soft && t - (d.toldT || 0) < 0.16) { this.queue.set(d, d.toldT + 0.16); return; } d.toldT = t; this.queue.delete(d); N.send('cam', this.row(d)); }
  told(d) {
    if (!Array.isArray(d) || typeof d[0] !== 'string') return; const p = this.g.net.find(d[0]), c = p && p.dev; if (!c || c.kind !== 'ipcam') return; const n = (i, a, b, v = 0) => (Number.isFinite(d[i]) ? clamp(d[i], a, b) : v), i = (k, a, b, v) => Math.round(n(k, a, b, v)), s = c.s;
    this.hush = true; try { if (!c.dead && !!d[1] !== c.on) c.plug(!!d[1]); Object.assign(s, { p: n(2, -LIMIT.pan, LIMIT.pan), t: n(3, LIMIT.down, LIMIT.up), z: n(4, 1, LIMIT.zoom, 1), vp: n(5, -1, 1), vt: n(6, -1, 1), vz: n(7, -1, 1), pat: i(8, 0, 3), dir: n(9, -1, 1) < 0 ? -1 : 1, ir: i(10, 0, 2, 1), fl: i(11, 0, 1), br: i(12, 0, 10, 5), ct: i(13, 0, 10, 5), vo: i(14, 0, 10, 8), vi: i(15, 0, 10, 8), pin: n(16, 0, 4294967295) >>> 0, nm: typeof d[17] === 'string' ? d[17].replace(/[^\x20-\x7e]/g, '').slice(0, 20) : 'IP Camera' }); c.busy = 0.15; c.glow(); } finally { this.hush = false; }
  }
  whole(to) { for (const d of this.list) if (d.prop.nid && !d.dead) this.g.net.send('cam', this.row(d), to); }

  /* ------------------------------------------------ the picture ------------------------------------------------ */
  /** The newest picture of a camera, or null while there is none. Asking for it keeps it coming. */
  picture(d, small = false) { if (!d || !d.live || d.blind) return null; let v = this.views.get(d); if (!v) { v = { d, cv: null, at: -9, want: 0, gain: 1.4 }; this.views.set(d, v); } v.want = real(); if (!small) v.full = v.want; return v.cv ? v : null; }
  gone(d) { this.views.delete(d); this.queue.delete(d); for (const M of [this.eyes, this.mouths]) { const e = M.get(d); if (e) { this.shutEar(e); M.delete(d); } } }
  frame(dt) {
    const t = real(); this.T += dt; for (const [d, at] of this.queue) if (t >= at) { this.queue.delete(d); this.tell(d); } this.sound(t); for (const [d, v] of this.views) { if (!d.live) v.cv = null; if (t - v.want > 6) this.views.delete(d); } this.react(t);
    if (this.reading || t < this.next) return; let b = null; for (const v of this.views.values()) if (t - v.want < 0.5 && v.d.live && !v.d.blind && (!b || v.at < b.at)) b = v; if (!b) return; const mob = this.g.isMobile; this.next = t + (this.g.perf.shed ? 0.2 : mob ? 0.12 : 0.075); b.at = t; try { this.shoot(b, t - (b.full || -9) < 0.5); } catch (e) { if (!this.sick) { this.sick = true; console.warn('camera picture', e && e.message); } this.next = t + 1; }
  }
  /** Colour as long as there is light. When the brightest colour picture stays too dark, the filter clicks away, the lamps come on and the picture turns black and white, until there is light again. */
  dusk(v, m) {
    const d = v.d, t = real(), l = m / Math.max(0.05, v.gain), N = this.night; v.light = v.light === undefined ? l : v.light + (l - v.light) * 0.35; const want = d.s.ir === 2 ? true : d.s.ir === 0 ? false : v.light < (d.dark ? (N ? BRIGHT : DAY) : N ? LIT : NIGHT); if (want === d.dark) { v.turn = 0; return; }
    const first = d.dark === undefined; if (d.s.ir === 1 && !first) { v.turn ||= t; if (t - v.turn < 0.9) return; } v.turn = 0; v.light = undefined; d.dark = want; if (!first) d.noise('bandpass', 3400, 4, 0.12, 0.012); d.glow();
  }
  /** A map under a night sky, or with none at all. */
  get night() { const F = this.g.scene.fog, c = F && F.color; return !!c && 0.3 * c.r + 0.59 * c.g + 0.11 * c.b < 0.15; }
  /** Look through one camera: into a corner of the canvas before the world itself is drawn there, so no shader has to change. */
  shoot(v, full) {
    const g = this.g, R = g.renderer, cv = R.domElement, pr = R.getPixelRatio(), H = Math.min(cv.height, Math.floor(cv.width * 9 / 16), full ? (g.isMobile ? 288 : 360) : 180) & ~1, W = Math.round(H * 16 / 9) & ~3, d = v.d, C = this.cam, sm = R.shadowMap, keep = [sm.autoUpdate, sm.needsUpdate], vp = R.getViewport(new THREE.Vector4()), sc = R.getScissor(new THREE.Vector4()), st = R.getScissorTest(); if (W < 32) return;
    d.view(C); C.fov = 2 * Math.atan(Math.tan(27 * D) / d.s.z) / D; C.updateProjectionMatrix(); C.updateMatrixWorld(); const k = `${W}x${H}`, S = (this.sets ||= new Map()); let q = S.get(k); if (!q) { q = { fb: new THREE.FramebufferTexture(W, H), rt: new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, stencilBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), buf: new Uint8Array(W * H * 4) }; q.fb.minFilter = q.fb.magFilter = THREE.LinearFilter; S.set(k, q); if (S.size > 3) { const [o, z] = S.entries().next().value; z.fb.dispose(); z.rt.dispose(); S.delete(o); } }
    try {
      sm.autoUpdate = false; sm.needsUpdate = false; R.setRenderTarget(null); R.setViewport(0, 0, W / pr, H / pr); R.setScissor(0, 0, W / pr, H / pr); R.setScissorTest(true); R.clear(); R.render(g.scene, C); R.copyFramebufferToTexture(q.fb, AT);
      const U = this.mat.uniforms; U.t.value = q.fb; U.px.value.set(1 / W, 1 / H); U.gain.value = v.gain; const dark = d.dark ? 1 : 0; U.grey.value = dark; U.lamp.value = dark; U.time.value = this.T % 97; U.br.value = d.s.br / 10; U.ct.value = d.s.ct; R.setScissorTest(false); R.setRenderTarget(q.rt); R.render(this.room, this.flat);
    } finally { R.setRenderTarget(null); R.setViewport(vp); R.setScissor(sc); R.setScissorTest(st); sm.autoUpdate = keep[0]; sm.needsUpdate = keep[1]; }
    const done = () => { this.reading = false; if (!this.views.has(d) || !d.live) return; const b = q.buf; let s = 0, n = 0; for (let i = 1; i < b.length; i += 388) { s += b[i]; n++; } const m = s / n / 255; this.dusk(v, m); const N = d.dark; v.gain = clamp(v.gain * Math.pow(clamp(0.47 / Math.max(0.02, m), 0.6, 1.7), 0.35), N ? 0.75 : 0.8, N ? 14 : 3.2); if (!v.cv || v.cv.width !== W) { v.cv = document.createElement('canvas'); v.cv.width = W; v.cv.height = H; } v.cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(b.buffer, 0, W * H * 4), W, H), 0, 0); v.n = (v.n || 0) + 1; v.t = real(); this.shots = (this.shots || 0) + 1; };
    this.reading = true; if (R.readRenderTargetPixelsAsync) R.readRenderTargetPixelsAsync(q.rt, 0, 0, W, H, q.buf).then(done, () => { this.reading = false; }); else { R.readRenderTargetPixels(q.rt, 0, 0, W, H, q.buf); done(); }
  }

  /* ------------------------------------------------ sound out of the camera, and sound into it ------------------------------------------------ */
  panner(at, ref = 2.2) { const p = this.g.audio.ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.maxDistance = 200; p.rolloffFactor = 1.3; this.place(p, at); return p; }
  place(p, at) { if (p.positionX) { p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; } else p.setPosition(at.x, at.y, at.z); }
  /** The small speaker in its foot. */
  mouth(d) {
    let m = this.mouths.get(d); if (m) return m; const A = this.g.audio, ac = A.ctx, c = trash(ac, A.hardClip, { hp: 430, lp: 2500, rate: 6800, bits: 18, drop: 0.07, drive: 2.6, late: 0.26 }), p = this.panner(d.pos, 2.4), rv = ac.createGain(); rv.gain.value = 0.22; c.out.connect(p); p.connect(A.master); p.connect(rv); rv.connect(A.revIn); m = { c, in: c.in, p, rv, d, off: () => { c.off(); p.disconnect(); rv.disconnect(); } }; this.mouths.set(d, m); const e = this.eyes.get(d); if (e) this.loop(e); return m;
  }
  /** Called again and again by a page that has its loudspeaker on; stops by itself when the calls stop. */
  listen(key, d, at, vol = 1) {
    const A = this.g.audio; if (!A.ready || !d || !d.live) return; let e = this.eyes.get(d); if (!e) {
      const ac = A.ctx, c = trash(ac, A.hardClip, { hp: 330, lp: 2900, rate: 8000, bits: 24, drop: 0.045, drive: 3, late: 0.34, out: 0.85 }), n = ac.createBufferSource(), f = ac.createBiquadFilter(), h = ac.createGain(), b = ac.createOscillator(), bg = ac.createGain(); n.buffer = A.noiseBuf; n.loop = true; f.type = 'bandpass'; f.frequency.value = 2100; f.Q.value = 0.5; h.gain.value = 0.0042; n.connect(f); f.connect(h); h.connect(c.in); n.start(); b.type = 'square'; b.frequency.value = 100; bg.gain.value = 0.0012; b.connect(bg); bg.connect(c.in); b.start();
      e = { d, c, keys: new Map(), outs: new Map(), off: () => { try { n.stop(); b.stop(); } catch { /* already over */ } for (const x of [n, f, h, b, bg]) x.disconnect(); c.off(); for (const o of e.outs.values()) { o.g.disconnect(); o.p.disconnect(); } if (e.lp) e.lp.disconnect(); if (e.sq) { e.sq.o.stop(); e.sq.g.disconnect(); } } }; this.eyes.set(d, e); this.loop(e); for (const q of [...this.g.devices.hums.keys()]) this.g.devices.stopHum(q); // running machines start their sound again, now with a camera listening
    }
    let o = e.outs.get(key); if (!o) { const g = A.ctx.createGain(), p = this.panner(at, 2.0); g.gain.value = 0; e.c.out.connect(g); g.connect(p); p.connect(A.master); o = { g, p }; e.outs.set(key, o); } o.at = real(); o.pos = at.clone(); this.place(o.p, at); o.g.gain.setTargetAtTime(vol * d.s.vi / 8, A.ctx.currentTime, 0.05);
  }
  shutEar(e) { e.off(); for (const [q, L] of this.links) if (L.has(e.d)) { try { L.get(e.d).disconnect(); } catch { /* gone */ } L.delete(e.d); void q; } }
  /** The camera hears its own speaker. */
  loop(e) { const m = this.mouths.get(e.d); if (!m || e.lp) return; e.lp = this.g.audio.ctx.createGain(); e.lp.gain.value = 0.42; m.c.out.connect(e.lp); e.lp.connect(e.c.in); }
  near(d, at) { const l = d.pos.distanceTo(at); return l > 40 ? 0 : 1 / (1 + Math.pow(l / 2.4, 1.5)); }
  /** Every sound with a place in the world passes here once: a listening camera close by gets it as well. */
  tap(node, pos) { if (!this.eyes.size || !Number.isFinite(pos.x)) return; for (const e of this.eyes.values()) { const k = this.near(e.d, pos); if (k < 0.03) continue; const g = this.g.audio.ctx.createGain(); g.gain.value = k * 1.5; node.connect(g); g.connect(e.c.in); } }
  /** The same for a voice that keeps going: its loudness follows the distance. */
  into(q, node, at, vol) { if (!this.eyes.size) return; let L = this.links.get(q); if (!L) this.links.set(q, L = new Map()); for (const e of this.eyes.values()) { let g = L.get(e.d); if (!g) { g = this.g.audio.ctx.createGain(); g.gain.value = 0; node.connect(g); g.connect(e.c.in); L.set(e.d, g); } const v = at ? this.near(e.d, at) * vol * 1.6 : 0; if (Math.abs(v - (g.v || 0)) > 0.01) { g.v = v; g.gain.setTargetAtTime(v, this.g.audio.ctx.currentTime, 0.06); } } }
  forget(q) { const L = this.links.get(q); if (!L) return; for (const g of L.values()) g.disconnect(); this.links.delete(q); }
  sound(t) {
    const A = this.g.audio, vc = this.g.voicechat; if (!A.ready) return; for (const [d, m] of this.mouths) { this.place(m.p, d.pos); const v = d.live ? 0.9 * d.s.vo / 8 : 0; if (m.v !== v) { m.v = v; m.c.level.gain.setTargetAtTime(v, A.ctx.currentTime, 0.03); } if (t - (d.talkT || t) > 60 && !(vc && vc.camTo === d)) { m.off(); this.mouths.delete(d); const e = this.eyes.get(d); if (e && e.lp) { e.lp.disconnect(); e.lp = null; } } }
    const me = vc && vc.mic && vc.mic.out; if (me) { _b.copy(this.g.player.position); _b.y += 1.6; if (this.meOut !== me) { this.forget('me'); this.meOut = me; } this.into('me', me, _b, vc.camTo && this.eyes.has(vc.camTo) && this.near(vc.camTo, _b) > 0.2 ? 0.35 : 1); } else if (this.meOut) { this.forget('me'); this.meOut = null; }
    for (const [d, e] of this.eyes) {
      for (const [k, o] of e.outs) if (t - o.at > 0.9) { o.g.disconnect(); o.p.disconnect(); e.outs.delete(k); } if (!e.outs.size || !d.live) { this.shutEar(e); this.eyes.delete(d); continue; }
      // a camera that is spoken through and heard in the same room starts to howl, as they always did
      const talk = t - (d.talkT || -9) < 0.5; let k = 0; for (const o of e.outs.values()) if (o.pos.distanceTo(d.pos) < 3.2) k = 1; const want = talk && k ? Math.min(1, (e.sqk || 0) + 0.012) : Math.max(0, (e.sqk || 0) - 0.05); if (want > 0 && !e.sq) { const o = A.ctx.createOscillator(), g = A.ctx.createGain(); o.frequency.value = 1480; g.gain.value = 0; o.connect(g); g.connect(A.dest(d.pos, { reverb: 0.05 })); o.start(); e.sq = { o, g }; } if (e.sq && want !== e.sqk) { e.sq.g.gain.setTargetAtTime(0.045 * want * want, A.ctx.currentTime, 0.05); e.sq.o.frequency.setTargetAtTime(1480 + 260 * want + 30 * Math.sin(t * 9), A.ctx.currentTime, 0.06); } e.sqk = want;
    }
  }

  /* ------------------------------------------------ people ------------------------------------------------ */
  /** A camera that starts to talk is not something people simply walk past. */
  react(t) {
    const g = this.g, F = g.friends; if (t < (this.reT || 0) || (g.net.on && !g.net.host)) return; this.reT = t + 0.4;
    for (const d of this.list) {
      if (!d.live || t - (d.talkT || -9) > 0.6) { d.heardT = 0; continue; } d.heardT = (d.heardT || 0) + 0.4; if (d.heardT < 0.7 || t < (d.saidT || 0)) continue; const L = F.all(400, (n) => n.alive && n.behavior !== 'zombie' && n.behavior !== 'entity' && n.state !== 'flee' && F.pos(n).distanceTo(d.pos) < 9); if (!L.length) continue; d.saidT = t + rand(5, 10); d.scare = (d.scare || 0) + 1;
      const now = g.simTime; for (const n of L.slice(0, 6)) { const m = F.mind(n); m.lookAt = d.pos.clone(); m.lookT = now + rand(2.5, 5); } const n = L[Math.floor(Math.random() * Math.min(3, L.length))], close = F.pos(n).distanceTo(d.pos) < 2.6; if (d.scare > 3 && close && Math.random() < 0.45) { F.say(n, ['That is it. I am unplugging you.', 'Nope. Goodbye, camera.', 'Enough. Out comes the plug.'][Math.floor(Math.random() * 3)], { loud: true }); setTimeout(() => { if (g.devices.list.includes(d)) d.plug(false); }, 1500); d.scare = 0; return; }
      F.say(n, ['Who said that?', 'Did that camera just talk?', 'Hello? Who is there?', 'Is somebody watching us?', 'Okay, the camera is talking. Great.', 'Turn that thing down!', 'I knew it. We are being watched.', 'Why does it sound like a broken radio?', 'Who is that? Show yourself!'][Math.floor(Math.random() * 9)], { loud: d.scare > 2 });
    }
  }
}
