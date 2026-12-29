// photo.js - photo mode: the world stands still, the camera leaves the body, and what it sees can be kept as a picture.
import { looked, Raised } from './inspect.js';
import { fitOf } from './ride.js';
import * as THREE from 'three';
import { clamp, GROUP, igroups } from './map.js';
import { NPC, LEG, SHADOW_ONLY_LAYER } from './characters.js';
import { gunType } from './friends.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), D = Math.PI / 180, $ = (i) => document.getElementById(i);
const _a = V(), _b = V(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), UP = V(0, 1, 0);

/* ------------------------------------------------- the darkroom ------------------------------------------------- */
const VERT = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Adds up many slightly different views of a scene that does not move: that is what a real lens does with everything out of focus. */
class Darkroom {
  constructor(r) {
    this.r = r; this.n = 0; this.w = this.h = 0; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const o = { vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false };
    this.add = new THREE.ShaderMaterial({ ...o, uniforms: { t: { value: null } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, fragmentShader: 'uniform sampler2D t; varying vec2 u; void main() { gl_FragColor = vec4(pow(texture2D(t, u).rgb, vec3(2.2)), 1.0); }' });
    this.out = new THREE.ShaderMaterial({ ...o, uniforms: { t: { value: null }, k: { value: 1 } }, blending: THREE.NoBlending, fragmentShader: 'uniform sampler2D t; uniform float k; varying vec2 u; void main() { gl_FragColor = vec4(pow(texture2D(t, u).rgb * k, vec3(1.0 / 2.2)), 1.0); }' });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.add); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad);
  }
  size() {
    const c = this.r.domElement, w = c.width, h = c.height; if (w === this.w && h === this.h) return; this.free(); this.w = w; this.h = h; this.tex = new THREE.FramebufferTexture(w, h);
    this.acc = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); this.n = 0;
  }
  free() { if (this.tex) this.tex.dispose(); if (this.acc) this.acc.dispose(); this.tex = this.acc = null; this.w = this.h = 0; this.n = 0; }
  clear() { this.n = 0; }
  /** What is on the screen now counts as one more view. */
  take() {
    const r = this.r; this.size(); r.copyFramebufferToTexture(this.tex); r.setRenderTarget(this.acc); if (!this.n) { r.setClearColor(0, 0); r.clear(true, false, false); } this.quad.material = this.add; this.add.uniforms.t.value = this.tex; r.render(this.scene, this.cam); r.setRenderTarget(null); this.n++;
  }
  show() { const r = this.r; this.quad.material = this.out; this.out.uniforms.t.value = this.acc.texture; this.out.uniforms.k.value = 1 / Math.max(1, this.n); r.render(this.scene, this.cam); }
}

/* ------------------------------------------------- looks ------------------------------------------------- */
const LOOKS = [
  ['none', 'None', []], ['vivid', 'Vivid', [['saturate', 1.45], ['contrast', 1.08]]], ['warm', 'Warm', [['sepia', 0.32], ['saturate', 1.35], ['hue-rotate', -8]]], ['cold', 'Cold', [['saturate', 0.8], ['hue-rotate', 12], ['contrast', 1.08], ['brightness', 0.98]]],
  ['faded', 'Faded', [['contrast', 0.78], ['brightness', 1.1], ['saturate', 0.72]]], ['hard', 'Hard', [['contrast', 1.45], ['saturate', 0.62]]], ['mono', 'Black and white', [['grayscale', 1], ['contrast', 1.16]]], ['old', 'Old print', [['sepia', 0.85], ['contrast', 0.92], ['brightness', 1.04]]], ['noir', 'Night film', [['grayscale', 0.75], ['contrast', 1.5], ['brightness', 0.82]]],
];
const css = (L) => L.map(([k, v]) => `${k}(${v}${k === 'hue-rotate' ? 'deg' : ''})`).join(' ');
/** The same filters by hand, for browsers whose canvas cannot filter. */
function develop(d, L) {
  for (const [k, v] of L) {
    let m; if (k === 'brightness') m = [v, 0, 0, 0, v, 0, 0, 0, v, 0]; else if (k === 'contrast') m = [v, 0, 0, 0, v, 0, 0, 0, v, 127.5 * (1 - v)];
    else if (k === 'saturate' || k === 'grayscale') { const s = k === 'saturate' ? v : 1 - v, r = 0.2126, g = 0.7152, b = 0.0722; m = [r + (1 - r) * s, g - g * s, b - b * s, r - r * s, g + (1 - g) * s, b - b * s, r - r * s, g - g * s, b + (1 - b) * s, 0]; }
    else if (k === 'sepia') { const s = 1 - v; m = [0.393 + 0.607 * s, 0.769 - 0.769 * s, 0.189 - 0.189 * s, 0.349 - 0.349 * s, 0.686 + 0.314 * s, 0.168 - 0.168 * s, 0.272 - 0.272 * s, 0.534 - 0.534 * s, 0.131 + 0.869 * s, 0]; }
    else { const c = Math.cos(v * D), s = Math.sin(v * D); m = [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283, 0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0]; }
    for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; d[i] = m[0] * r + m[1] * g + m[2] * b + m[9]; d[i + 1] = m[3] * r + m[4] * g + m[5] * b + m[9]; d[i + 2] = m[6] * r + m[7] * g + m[8] * b + m[9]; }
  }
}
const FRAMES = [['full', 'Full', 0], ['169', '16:9', 16 / 9], ['43', '4:3', 4 / 3], ['11', '1:1', 1], ['45', '4:5', 4 / 5], ['916', '9:16', 9 / 16]];
const TIMES = [['still', 'Frozen', 0], ['slow', 'Slow', 0.12], ['run', 'Running', 1]];

/* ------------------------------------------------- the person in the picture ------------------------------------------------- */
/** [upper arm x, z, fore arm x] for left and right, or `at`: where a hand goes (beside the middle, up from the shoulder, forward) and which way the elbow points; then what else moves. */
const POSES = {
  stand: { t: 'Standing', L: [0.05, 0.07, -0.14], R: [0.05, -0.07, -0.14] }, gun: { t: 'Weapon' }, look: { t: 'Inspecting' }, wave: { t: 'Waving', L: [0.04, 0.08, -0.16], R: [-0.2, -2.45, -0.42], head: [0, 0.12] }, point: { t: 'Pointing', L: [0.06, 0.1, -0.2], R: [-1.5, -0.04, -0.04], head: [0.03, 0] },
  folded: { t: 'Arms folded', at: { L: [-0.15, -0.30, 0.235, 0.7, -1, 0.1], R: [0.15, -0.22, 0.30, -0.7, -1, 0.1] }, head: [-0.05, 0] }, hips: { t: 'Hands on hips', at: { L: [0.235, -0.50, 0.03, 1, 0.1, -0.35], R: [-0.235, -0.50, 0.03, -1, 0.1, -0.35] } }, up: { t: 'Hands up', L: [-0.3, 2.42, -0.35], R: [-0.3, -2.42, -0.35] }, cheer: { t: 'Cheering', L: [-0.15, 2.72, -0.1], R: [-0.15, -2.72, -0.1], head: [-0.22, 0] }, salute: { t: 'Saluting', L: [0.02, 0.05, -0.06], at: { R: [-0.235, 0.36, 0.17, -1, -0.25, 0.15] } },
  sit: { t: 'Sitting', L: [-0.5, 0.06, -0.7], R: [-0.5, -0.06, -0.7], legs: [-1.48, 1.42] }, none: { t: 'Not in the picture' },
};
class Figure {
  constructor(g) { this.g = g; this.pose = 'stand'; this.gun = null; this.limpArm = {}; this.game = g; }
  get parts() { return this.B.parts; }
  open() { this.seen = looked(this.g.weapons); if (this.seen) { this.g.weapons.isp.keep = true; this.last = this.pose === 'look' ? 'stand' : this.pose; } else if (this.pose === 'look') this.pose = this.last || 'stand'; const B = this.B = this.g.playerBody, d = this.g.weapons.def; for (const n of ['head', 'upperArmL', 'upperArmR']) B.parts[n].traverse((o) => { if (o.isMesh) o.layers.set(0); }); this.id = d && !d.tool && !d.art && !d.melee && d.build ? this.g.weapons.cur : null; if (this.pose === 'gun' && !this.id) this.pose = 'stand'; if (this.id && this.pose === 'stand') this.pose = 'gun'; if (this.seen) this.pose = 'look'; this.legs = null; }
  close() { const B = this.B; if (!B) return; if (this.up) { this.up.free(); this.up = null; } if (this.gun) { this.gun.holder.removeFromParent(); this.gun = null; } for (const n of ['head', 'upperArmL', 'upperArmR']) B.parts[n].traverse((o) => { if (o.isMesh) o.layers.set(SHADOW_ONLY_LAYER); }); this.unsit(); for (const n of ['torso', 'head']) B.parts[n].rotation.set(0, 0, 0); B.gait.reset(); this.B = null; }
  unsit() { if (!this.legs) return; for (const [n, y, r] of this.legs) { this.parts[n].position.y = y; this.parts[n].rotation.copy(r); } this.legs = null; }
  get list() { return Object.keys(POSES).filter((k) => (k !== 'gun' || this.id) && (k !== 'look' || this.seen)); }
  arm() {
    const c = this.g.weapons.def; if (this.gun || !c) return; this.customGun = this.id; this.armedType = gunType(c); try { NPC.prototype.equipGun.call(this); this.gun.holder.visible = true; } catch (err) { console.warn(err); this.gun = null; }
  }
  solveArm(...a) { return NPC.prototype.solveArm.apply(this, a); }
  /** Where the body is, and how it stands or sits. */
  frame(cam, yaw) {
    const g = this.g, B = this.B, P = B.parts, pl = g.player, v = g.vehicles.driving, S = POSES[this.pose], seat = v && v.isCar && !v.remote ? g.vehicles.place : null, eye = seat && seat.eye; let show = this.pose !== 'none' && !pl.dead && !(v && !eye) && !(g.glide && g.glide.ride); B.root.visible = show; if (!show) return;
    if (!this.legs) this.legs = ['thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'].map((n) => [n, P[n].position.y, P[n].rotation.clone()]);
    const F = eye ? fitOf(v.model, seat) : null, legs = eye ? [-1.42, F.shin] : S.legs;
    if (eye) { const at = _a.set(eye.x + F.side, Math.max(0.2, seat.seat ?? eye.y - 0.72), eye.z); at.y -= LEG.hip - 0.09 + F.sink; v.world(at.clone(), at); _q.copy(v.body.rotation()).multiply(_p.setFromAxisAngle(UP, seat.yaw || 0)); B.root.position.copy(at); B.root.quaternion.copy(_q); }
    else { B.root.position.copy(pl.position); if (S.legs) B.root.position.y -= LEG.hip - 0.10; B.root.quaternion.setFromAxisAngle(UP, yaw + Math.PI); }
    if (legs) { for (const s of ['L', 'R']) { const T = P['thigh' + s]; T.position.y = LEG.hip; T.rotation.set(legs[0], 0, s === 'L' ? 0.08 : -0.08); P['shin' + s].rotation.set(legs[1], 0, 0); P['foot' + s].rotation.set(0.04, 0, 0); } } else if (this.sat) for (const [n, y, r] of this.legs) { P[n].position.y = y; P[n].rotation.copy(r); } this.sat = !!legs;
    P.torso.rotation.set(eye ? -0.06 - F.lean : 0, 0, 0); const gun = this.pose === 'gun' && !eye; if (gun) this.arm(); if (this.gun) this.gun.holder.visible = gun; const look = this.pose === 'look' && this.seen && !eye; if (look && !this.up) { B.root.updateMatrixWorld(true); this.up = new Raised(this, this.seen); } if (this.up) this.up.show(!!look);
    const A = eye ? { L: [seat.drive ? -1.05 + F.arm : -0.42, 0.05, seat.drive ? -0.42 : -0.95], R: [seat.drive ? -1.05 + F.arm : -0.42, -0.05, seat.drive ? -0.42 : -0.95] } : S; if (look) this.up.hold(); else if (gun && this.gun) { this.aimPitch = clamp(pl.pitch, -0.7, 0.7); this.gunKick = 0; P.upperArmL.rotation.set(0, 0, 0); P.upperArmR.rotation.set(0, 0, 0); P.foreArmL.rotation.set(0, 0, 0); P.foreArmR.rotation.set(0, 0, 0); NPC.prototype.holdGun.call(this, 1, 0); } else for (const s of ['L', 'R']) { const t = A.at && A.at[s], a = (A[s] ? A : POSES.stand)[s]; P['upperArm' + s].rotation.set(a[0], 0, a[1]); P['foreArm' + s].rotation.set(a[2], 0, 0); if (t) { const sh = _a.copy(P['upperArm' + s].position).applyQuaternion(P.torso.quaternion).add(P.torso.position).clone(); this.solveArm(s, sh, V(t[0], sh.y + t[1], t[2]), V(t[3], t[4], t[5]), 1); } }
    P.head.rotation.set(look ? (this.seen.self ? 0.02 : 0.32) : gun ? -this.aimPitch * 0.7 : S.head && !eye ? S.head[0] : eye ? F.lean * 0.8 : 0, S.head && !eye ? S.head[1] : 0, 0); B.root.updateMatrixWorld(true); P.head.getWorldPosition(_b); if (_b.distanceTo(cam.position) < 0.32) B.root.visible = false;
  }
}

/* ------------------------------------------------- the album ------------------------------------------------- */
class Album {
  constructor() { this.L = []; this.ready = this.load().catch(() => {}); }
  open() { return new Promise((ok, no) => { let r; try { r = indexedDB.open('polybox-photos', 1); } catch (e) { no(e); return; } r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
  async run(mode, f) { const db = this.db ||= await this.open(); return new Promise((ok, no) => { const t = db.transaction('p', mode), r = f(t.objectStore('p')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); }); }
  async load() { const L = await this.run('readonly', (s) => s.getAll()); const have = new Set(this.L.map((p) => p.id)); this.L = [...(L || []).filter((p) => p && p.blob && !have.has(p.id)), ...this.L].sort((a, b) => a.t - b.t); this.kept = true; if (this.on) this.on(); }
  url(p) { return p.url ||= URL.createObjectURL(p.blob); }
  async put(p) { this.L.push(p); const old = this.L.length > 60 ? this.L.shift() : null; if (this.on) this.on(); try { const { url, ...q } = p; void url; await this.run('readwrite', (s) => { if (old) s.delete(old.id); return s.put(q); }); this.kept = true; } catch { this.kept = false; } }
  async drop(p) { this.L = this.L.filter((q) => q !== p); if (p.url) URL.revokeObjectURL(p.url); if (this.on) this.on(); try { await this.run('readwrite', (s) => s.delete(p.id)); } catch { /* only in memory */ } }
}

/* ------------------------------------------------- what is on the screen ------------------------------------------------- */
const CSS = `
#photo { position: fixed; inset: 0; z-index: 40; display: none; color: #fff; font: 700 12px var(--font); user-select: none; -webkit-user-select: none; touch-action: none; }
body.photo #photo { display: block; } #photo [hidden] { display: none !important; } body.photo :is(#hud, #touch, #zoomer, #chat, #bubbles, #scope, #hurt, #hurt-dir, #death) { display: none !important; } #photo[hidden] { display: none; }
#ph-scene { position: absolute; inset: 0; touch-action: none; } #photo.busy { pointer-events: none; }
#ph-edge, #ph-grid { position: absolute; pointer-events: none; } #ph-grid { display: none; background: linear-gradient(90deg, transparent calc(33.33% - .5px), rgba(255,255,255,.45) calc(33.33% - .5px) calc(33.33% + .5px), transparent calc(33.33% + .5px) calc(66.66% - .5px), rgba(255,255,255,.45) calc(66.66% - .5px) calc(66.66% + .5px), transparent calc(66.66% + .5px)), linear-gradient(0deg, transparent calc(33.33% - .5px), rgba(255,255,255,.45) calc(33.33% - .5px) calc(33.33% + .5px), transparent calc(33.33% + .5px) calc(66.66% - .5px), rgba(255,255,255,.45) calc(66.66% - .5px) calc(66.66% + .5px), transparent calc(66.66% + .5px)); }
#photo.grid #ph-grid { display: block; } .ph-bar { position: absolute; background: rgba(0,0,0,.82); pointer-events: none; }
#ph-focus { position: absolute; width: 58px; height: 58px; margin: -29px 0 0 -29px; border: 1.5px solid #fff; border-radius: 10px; opacity: 0; pointer-events: none; transition: opacity .5s; box-shadow: 0 0 0 1px rgba(0,0,0,.35); } #ph-focus.on { opacity: 1; transition: none; }
#ph-flash { position: absolute; inset: 0; background: #fff; opacity: 0; pointer-events: none; } #ph-flash.go { animation: ph-flash .34s ease-out; } @keyframes ph-flash { from { opacity: .9; } to { opacity: 0; } }
.phb { position: absolute; display: grid; place-items: center; height: 42px; min-width: 46px; padding: 0 14px; border: 1.5px solid #fff; border-radius: 13px; background: rgba(0,0,0,.72); color: #fff; font: 700 13px var(--font); touch-action: none; } .phb svg { width: 22px; height: 22px; } .phb.down, .phb.on, .phb:focus-visible { background: #fff; color: #000; outline: none; } @media (hover: hover) { .phb:hover { background: #fff; color: #000; } }
#ph-top { position: absolute; left: max(14px, env(safe-area-inset-left)); top: max(10px, env(safe-area-inset-top)); display: flex; gap: 8px; } #ph-top .phb { position: static; }
#ph-album { right: max(16px, env(safe-area-inset-right)); top: max(10px, env(safe-area-inset-top)); width: 62px; height: 46px; padding: 0; overflow: hidden; background: rgba(0,0,0,.72) center / cover no-repeat; } #ph-album b { position: absolute; right: 4px; bottom: 3px; padding: 1px 6px; border-radius: 7px; background: rgba(0,0,0,.78); color: #fff; font-size: 11px; } #ph-album.has svg { display: none; }
#ph-shot { right: max(20px, env(safe-area-inset-right)); top: 50%; width: 76px; height: 76px; margin-top: -38px; padding: 0; border-width: 4px; border-radius: 50%; background: rgba(0,0,0,.25); } #ph-shot::before { content: ""; width: 54px; height: 54px; border-radius: 50%; background: #fff; transition: transform .09s; } #ph-shot.down::before, #ph-shot:active::before { transform: scale(.84); } #ph-shot:hover, #ph-shot:focus-visible { background: rgba(0,0,0,.25); }
#ph-up, #ph-down { right: calc(max(20px, env(safe-area-inset-right)) + 94px); width: 46px; height: 46px; padding: 0; } #ph-up { top: calc(50% - 50px); } #ph-down { top: calc(50% + 4px); }
#ph-stick { position: absolute; left: max(26px, env(safe-area-inset-left)); bottom: 108px; width: 116px; height: 116px; border: 2px solid rgba(255,255,255,.45); border-radius: 50%; background: rgba(0,0,0,.22); touch-action: none; } #ph-stick i { position: absolute; left: 50%; top: 50%; width: 48px; height: 48px; margin: -24px 0 0 -24px; border-radius: 50%; background: rgba(255,255,255,.8); transform: translate(var(--x, 0px), var(--y, 0px)); }
#ph-foot { position: absolute; left: 0; right: 0; bottom: 0; padding: 0 0 max(8px, env(safe-area-inset-bottom)); display: grid; justify-items: center; gap: 7px; pointer-events: none; } #ph-foot > * { pointer-events: auto; }
#ph-set { display: flex; align-items: center; gap: 12px; max-width: min(620px, calc(100vw - 24px)); min-height: 42px; padding: 4px 14px; border: 1.5px solid #fff; border-radius: 14px; background: rgba(0,0,0,.78); } #ph-set input { width: min(300px, 40vw); height: 30px; margin: 0; accent-color: #fff; } #ph-set output { min-width: 62px; text-align: right; font-size: 14px; font-variant-numeric: tabular-nums; white-space: nowrap; } #ph-opts { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; } #ph-opts::-webkit-scrollbar, #ph-tabs::-webkit-scrollbar { display: none; }
#ph-set button { flex: none; height: 31px; padding: 0 12px; border: 1px solid rgba(255,255,255,.45); border-radius: 9px; background: none; color: #fff; font: 700 12.5px var(--font); white-space: nowrap; } #ph-set button.on { background: #fff; color: #000; border-color: #fff; }
#ph-tabs { display: flex; gap: 2px; max-width: calc(100vw - 20px); overflow-x: auto; scrollbar-width: none; padding: 3px; border-radius: 14px; background: rgba(0,0,0,.78); border: 1.5px solid #fff; touch-action: pan-x; } #ph-tabs button { flex: none; height: 32px; padding: 0 13px; border: 0; border-radius: 10px; background: none; color: #fff; font: 700 13px var(--font); } #ph-tabs button.on { background: #fff; color: #000; }
#ph-note { position: absolute; left: 50%; top: 66px; transform: translateX(-50%); max-width: min(560px, 82vw); padding: 7px 15px; border-radius: 12px; background: rgba(0,0,0,.78); font-size: 13.5px; text-align: center; opacity: 0; transition: opacity .25s; pointer-events: none; } #ph-note.on { opacity: 1; }
#ph-keys { position: absolute; left: 20px; bottom: 104px; display: grid; grid-template-columns: auto auto; gap: 3px 12px; font-size: 12.5px; font-weight: 600; text-shadow: 0 1px 3px #000; pointer-events: none; } #ph-keys b { font-weight: 800; } body.mobile #ph-keys { display: none; } body:not(.mobile) :is(#ph-stick, #ph-up, #ph-down) { display: none; } #photo.clean > :not(#ph-scene, #ph-edge, #ph-flash, .ph-bar, #ph-show) { display: none !important; } #ph-show { display: none; left: max(14px, env(safe-area-inset-left)); top: max(10px, env(safe-area-inset-top)); opacity: .35; } #photo.clean #ph-show { display: grid; }
#ph-book { position: absolute; inset: 0; display: none; grid-template-rows: auto 1fr; background: #000; } #ph-book.on { display: grid; } #ph-book header { display: flex; align-items: center; gap: 12px; padding: max(10px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 8px max(16px, env(safe-area-inset-left)); } #ph-book h2 { flex: 1; margin: 0; font-size: 22px; font-weight: 900; letter-spacing: -.02em; } #ph-book .phb { position: static; }
#ph-list { overflow: auto; padding: 4px max(16px, env(safe-area-inset-right)) 18px max(16px, env(safe-area-inset-left)); display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; align-content: start; touch-action: pan-y; } #ph-list button { aspect-ratio: 3 / 2; padding: 0; border: 1.5px solid rgba(255,255,255,.35); border-radius: 12px; background: #111 center / cover; } #ph-list button:hover, #ph-list button:focus-visible { border-color: #fff; outline: none; } #ph-list p { grid-column: 1 / -1; margin: 30px 0; text-align: center; font-size: 15px; font-weight: 600; }
#ph-one { position: absolute; inset: 0; display: none; background: #000; } #ph-one.on { display: block; } #ph-one img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; -webkit-touch-callout: default; user-select: auto; -webkit-user-select: auto; } #ph-one nav { position: absolute; left: 0; right: 0; top: max(10px, env(safe-area-inset-top)); display: flex; justify-content: center; gap: 8px; pointer-events: none; } #ph-one nav .phb { position: static; pointer-events: auto; } #ph-prev, #ph-next { top: 50%; margin-top: -21px; } #ph-prev { left: max(12px, env(safe-area-inset-left)); } #ph-next { right: max(12px, env(safe-area-inset-right)); } #ph-say { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); max-width: 84vw; padding: 7px 14px; border-radius: 11px; background: rgba(0,0,0,.82); font-size: 13px; text-align: center; } #ph-say:empty { display: none; }
@media (max-height: 430px) { #ph-shot { width: 68px; height: 68px; margin-top: -48px; } #ph-shot::before { width: 48px; height: 48px; } #ph-up { top: calc(50% - 62px); } #ph-down { top: calc(50% - 8px); } #ph-stick { width: 100px; height: 100px; bottom: 98px; } #ph-tabs button { height: 29px; padding: 0 11px; font-size: 12px; } #ph-set { min-height: 38px; padding: 2px 12px; } .phb { height: 38px; } #ph-note { top: 58px; } }
@media (orientation: portrait) { #ph-shot { top: auto; bottom: 122px; right: 50%; margin: 0 -38px 0 0; } #ph-up, #ph-down { top: auto; right: 22px; } #ph-up { bottom: 178px; } #ph-down { bottom: 124px; } #ph-stick { bottom: 116px; left: 18px; } #ph-set input { width: 52vw; } #ph-note { top: 72px; } }
/* the way in: a small camera beside the spawn button */
#photo-in { position: absolute; left: calc(50% + 62px); top: max(10px, env(safe-area-inset-top)); width: 42px; height: 38px; display: grid; place-items: center; padding: 0; border: 2px solid rgba(255,255,255,.35); border-radius: 19px; background: rgba(18,23,31,.5); color: #fff; touch-action: none; } #photo-in svg { width: 20px; height: 20px; } #photo-in.down { background: rgba(242,140,40,.6); } body.in-air #photo-in, body.chatting #photo-in, #touch.menu-open #photo-in { display: none !important; }
@media (orientation: portrait) { #photo-in { left: calc(max(14px, env(safe-area-inset-left)) + 112px); top: calc(max(10px, env(safe-area-inset-top)) + 56px); } body.in-car #photo-in { top: calc(max(10px, env(safe-area-inset-top)) + 100px); } }
`;
const CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.500 4h7l1.600 2.600H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.600a2 2 0 0 1 2-2h2.900z" fill="currentColor"/><circle cx="12" cy="13" r="4.300" fill="#000" stroke="currentColor" stroke-width="1.200"/><circle cx="12" cy="13" r="2.100" fill="currentColor"/></svg>';
const HTML = `<div id="ph-scene"></div><div id="ph-edge"></div><div id="ph-grid"></div><div class="ph-bar" id="ph-b1"></div><div class="ph-bar" id="ph-b2"></div><div id="ph-focus"></div>
<div id="ph-keys"><b>W A S D</b><span>Move</span><b>Space, C</b><span>Up, down</span><b>Shift</b><span>Faster</span><b>Wheel</b><span>Lens</span><b>Q, E</b><span>Tilt</span><b>Left click</b><span>Take the picture</span><b>Right click</b><span>Focus on the middle</span><b>X</b><span>Time</span><b>Arrows</b><span>Pick and change a setting</span><b>Tab</b><span>Free the mouse</span><b>H</b><span>Hide all this</span><b>K</b><span>Back to the game</span></div>
<div id="ph-stick"><i></i></div><button class="phb" id="ph-up" aria-label="Camera up"><svg viewBox="0 0 24 24"><path d="M12 5l8 9h-5v5H9v-5H4z" fill="currentColor"/></svg></button><button class="phb" id="ph-down" aria-label="Camera down"><svg viewBox="0 0 24 24"><path d="M12 19l-8-9h5V5h6v5h5z" fill="currentColor"/></svg></button>
<div id="ph-top"><button class="phb" id="ph-done">Done</button><button class="phb" id="ph-hide">Hide</button><button class="phb" id="ph-reset">Reset</button><button class="phb" id="ph-studio">Studio</button></div><button class="phb" id="ph-show">Show</button><button class="phb" id="ph-album" aria-label="Your pictures">${CAM}<b></b></button><button class="phb" id="ph-shot" aria-label="Take the picture"></button>
<div id="ph-foot"><div id="ph-set"><input type="range" min="0" max="1" step="0.001" aria-label="Setting"><output></output><div id="ph-opts"></div></div><div id="ph-tabs" role="tablist"></div></div><div id="ph-note" role="status"></div><div id="ph-flash"></div>
<div id="ph-book"><header><h2>Your pictures</h2><button class="phb" id="ph-back">Back</button></header><div id="ph-list"></div><div id="ph-one"><img alt="The picture"><nav><button class="phb" id="ph-save">Save</button><button class="phb" id="ph-share">Share</button><button class="phb" id="ph-drop">Delete</button><button class="phb" id="ph-close">Close</button></nav><button class="phb" id="ph-prev" aria-label="The one before"><svg viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="2.600"/></svg></button><button class="phb" id="ph-next" aria-label="The next one"><svg viewBox="0 0 24 24"><path d="M9 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="2.600"/></svg></button><div id="ph-say"></div></div></div>`;

const logk = (a, b) => ({ to: (k) => a * Math.pow(b / a, k), from: (v) => clamp(Math.log(v / a) / Math.log(b / a), 0, 1) });
const MM = logk(10, 400), DIST = logk(0.3, 1500), PACE = logk(0.4, 90), fovOf = (mm) => 2 * Math.atan(12 / mm) / D;
const metres = (d) => (d < 10 ? `${d.toFixed(1)} m` : d < 1400 ? `${Math.round(d)} m` : 'Far away');

export class PhotoMode {
  /** o: setMode, getMode, lock(): capture the mouse, locked(): is it captured. */
  constructor(game, o) {
    this.g = game; this.o = o; this.S = this.fresh(); this.keys = new Set(); this.mv = { x: 0, y: 0 }; this.hold = 0; this.pos = V(); this.vel = V(); this.yaw = this.pitch = 0; this.still = 0; this.fig = new Figure(game); this.room = new Darkroom(game.renderer); this.album = new Album(); this.dist = 6; 
    const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); const e = this.el = document.createElement('div'); e.id = 'photo'; e.innerHTML = HTML; document.body.append(e); const b = document.createElement('button'); b.id = 'photo-in'; b.setAttribute('aria-label', 'Photo mode'); b.innerHTML = CAM; $('touch').append(b); b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); game.audio.init(); o.setMode('photo'); });
    this.album.on = () => this.thumb(); this.bind(); this.tab = 'lens'; this.tabs();
  }
  fresh() { return { mm: 20, roll: 0, ev: 0, focus: null, blur: 0, look: 'none', edge: 0, frame: 'full', grid: false, time: 'still', pace: 5 }; }
  get on() { return this.o.getMode() === 'photo'; }
  /** How fast the world goes on: 0 stands still. */
  get rate() { return this.busy || this.book ? 0 : TIMES.find((t) => t[0] === this.S.time)[2]; }

  /* ------------------------------ in and out ------------------------------ */
  enter() {
    const g = this.g, c = g.camera; document.body.classList.add('photo'); $('ph-studio').hidden = g.studio.on; this.book = false; $('ph-book').classList.remove('on'); $('ph-one').classList.remove('on'); this.el.classList.remove('clean'); this.S = { ...this.fresh(), grid: this.S.grid, frame: this.S.frame, pace: this.S.pace }; this.keys.clear(); this.mv.x = this.mv.y = this.hold = 0; this.vel.set(0, 0, 0);
    _q.setFromEuler(c.rotation); const E = new THREE.Euler().setFromQuaternion(c.quaternion, 'YXZ'); this.yaw = E.y; this.pitch = clamp(E.x, -1.55, 1.55); this.pos.copy(c.position); this.was = { fov: c.fov, zoom: c.zoom, exp: g.renderer.toneMappingExposure, far: c.far, near: c.near }; this.S.mm = clamp(12 / Math.tan(c.fov * D / 2), 10, 400); c.zoom = 1; this.fig.open(); this.face = g.player.yaw;
    // on foot the camera steps back out of the head, as far as there is room
    if (!g.vehicles.driving && !g.player.dead && !(g.glide && g.glide.ride) && !g.studio.on) { const out = _a.set(0, 0.10, 1).applyQuaternion(c.quaternion).normalize(); this.pos.addScaledVector(out, Math.max(0, this.free(this.pos, out, 2.9) - 0.25)); }
    if (this.fig.seen && !g.vehicles.driving && !g.studio.on) this.face2face();
    this.home = { pos: this.pos.clone(), yaw: this.yaw, pitch: this.pitch, mm: this.S.mm }; this.sound(true); this.apply(); this.touch(); this.show(this.tab); this.thumb(); if (!this.dl && window.claude && window.claude.use) window.claude.use('downloads').then((d) => { this.dl = d; }).catch(() => {});
    if (!g.isMobile) this.o.lock();
  }
  /** Somebody who holds a gun up to look at it is best seen from the front, a little to the side. */
  face2face() {
    const g = this.g, c = g.camera, L = this.fig.seen; this.fig.frame(c, this.face); const U = this.fig.up; if (!U) return; const m = U.middle(), y = g.player.yaw; for (const a of [0.62, -0.62, 1.1, -1.1, 0.2]) { const o = V(-Math.sin(y + a), 0.10, -Math.cos(y + a)).normalize(), far = this.free(m, o, 1.75); if (far < 1.05) continue; this.pos.copy(m).addScaledVector(o, Math.min(1.45, far - 0.15)); const d = m.clone().sub(this.pos); this.yaw = Math.atan2(-d.x, -d.z); this.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); break; } void L;
  }
  leave() {
    const g = this.g, c = g.camera; document.body.classList.remove('photo'); this.fig.close(); this.sound(false); g.renderer.toneMappingExposure = this.was.exp; g.menu.applyPost(); c.fov = this.was.fov; c.zoom = this.was.zoom; c.near = this.was.near; c.far = this.was.far; c.rotation.set(g.player.pitch, g.player.yaw, 0); c.updateProjectionMatrix(); g.renderer.shadowMap.autoUpdate = true; this.room.free(); this.keys.clear(); if (this.book) this.shut();
  }
  /** Frozen time is quiet. */
  sound(quiet) { const a = this.g.audio; if (!a.ready) return; const m = a.master.gain, t = a.ctx.currentTime, v = quiet && this.S.time === 'still' ? 0.0001 : 0.75 * (a.volume ?? 1); m.cancelScheduledValues(t); m.setTargetAtTime(v, t, 0.06); }
  click() {
    const a = this.g.audio; if (!a.ready) return; const c = a.ctx, t = c.currentTime, vol = 0.5 * (a.volume ?? 1); for (const [at, f, q, len, k] of [[0, 2600, 1.1, 0.022, 1], [0.052, 1500, 0.9, 0.035, 0.75], [0.075, 420, 1.4, 0.04, 0.5]]) { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = a.noiseBuf; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(vol * k, t + at); g.gain.exponentialRampToValueAtTime(0.0008, t + at + len); s.connect(b); b.connect(g); g.connect(c.destination); s.start(t + at, Math.random()); s.stop(t + at + len + 0.02); }
  }
  /** How far a camera can go from p along d before something solid is in the way. */
  free(p, d, far) { const g = this.g, R = g.RAPIER, h = g.world.castRay(new R.Ray({ x: p.x, y: p.y, z: p.z }, { x: d.x, y: d.y, z: d.z }), far, true, R.QueryFilterFlags.EXCLUDE_SENSORS, igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.PROP), g.pCol); return h ? h.timeOfImpact ?? h.toi : far; }

  /* ------------------------------ settings ------------------------------ */
  defs() {
    return this._d ||= {
      lens: { t: 'Lens', get: () => MM.from(this.S.mm), put: (k) => { this.S.mm = MM.to(k); }, say: () => `${Math.round(this.S.mm)} mm`, step: 0.02 }, tilt: { t: 'Tilt', get: () => this.S.roll / 180 + 0.5, put: (k) => { const r = (k - 0.5) * 180; this.S.roll = Math.abs(r) < 1.6 ? 0 : r; }, say: () => `${Math.round(this.S.roll)} deg`, step: 1 / 90 },
      light: { t: 'Light', get: () => this.S.ev / 6 + 0.5, put: (k) => { const e = (k - 0.5) * 6; this.S.ev = Math.abs(e) < 0.08 ? 0 : e; }, say: () => `${this.S.ev > 0 ? '+' : ''}${this.S.ev.toFixed(1)} EV`, step: 1 / 60 }, blur: { t: 'Blur', get: () => this.S.blur, put: (k) => { this.S.blur = k < 0.02 ? 0 : k; }, say: () => (this.S.blur ? `${Math.round(this.S.blur * 100)}%` : 'Off'), step: 0.05 },
      focus: { t: 'Focus', get: () => DIST.from(this.S.focus ?? this.dist), put: (k) => { this.S.focus = DIST.to(k); this.at = null; if (!this.S.blur) this.S.blur = 0.35; }, say: () => metres(this.S.focus ?? this.dist), step: 0.02, opts: () => [['auto', 'Auto']], pick: () => { this.S.focus = null; this.at = null; }, cur: () => (this.S.focus === null && !this.at ? 'auto' : '') },
      look: { t: 'Look', opts: () => LOOKS, pick: (v) => { this.S.look = v; }, cur: () => this.S.look }, edge: { t: 'Dark edges', get: () => this.S.edge, put: (k) => { this.S.edge = k < 0.02 ? 0 : k; }, say: () => (this.S.edge ? `${Math.round(this.S.edge * 100)}%` : 'Off'), step: 0.05 },
      frame: { t: 'Shape', opts: () => [...FRAMES, ['grid', 'Grid']], pick: (v) => { if (v === 'grid') this.S.grid = !this.S.grid; else this.S.frame = v; }, cur: () => this.S.frame, also: (v) => v === 'grid' && this.S.grid }, pose: { t: 'You', opts: () => this.fig.list.map((k) => [k, POSES[k].t]), pick: (v) => { this.fig.pose = v; }, cur: () => this.fig.pose },
      time: { t: 'Time', opts: () => TIMES, pick: (v) => { this.S.time = v; this.sound(true); }, cur: () => this.S.time }, pace: { t: 'Speed', get: () => PACE.from(this.S.pace), put: (k) => { this.S.pace = PACE.to(k); }, say: () => `${this.S.pace < 10 ? this.S.pace.toFixed(1) : Math.round(this.S.pace)} m/s`, step: 0.03 },
    };
  }
  tabs() { const T = $('ph-tabs'), d = this.defs(); T.textContent = ''; for (const k of Object.keys(d)) { const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; b.textContent = d[k].t; b.setAttribute('role', 'tab'); b.addEventListener('click', () => { this.g.audio.ui(); this.show(k); }); T.append(b); } }
  show(k) {
    this.tab = k; const d = this.defs()[k], box = $('ph-set'), r = box.querySelector('input'), o = $('ph-opts'); for (const b of $('ph-tabs').children) { const on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); if (on && b.offsetLeft !== undefined) { const T = $('ph-tabs'); T.scrollLeft = b.offsetLeft - T.clientWidth / 2 + b.clientWidth / 2; } }
    r.hidden = box.querySelector('output').hidden = !d.get; o.textContent = ''; if (d.opts) for (const [v, t] of d.opts()) { const b = document.createElement('button'); b.type = 'button'; b.dataset.v = v; b.textContent = t; b.addEventListener('click', () => { this.g.audio.ui(); this.pick(v); }); o.append(b); } r.style.display = d.get ? '' : 'none'; this.fill();
  }
  pick(v) { this.defs()[this.tab].pick(v); this.fill(); this.touch(); this.apply(); }
  fill() { const d = this.defs()[this.tab], box = $('ph-set'); if (d.get) { const r = box.querySelector('input'); if (document.activeElement !== r || !this.sliding) r.value = d.get(); box.querySelector('output').textContent = d.say(); r.setAttribute('aria-label', d.t); } if (d.opts) for (const b of $('ph-opts').children) b.classList.toggle('on', d.cur() === b.dataset.v || !!(d.also && d.also(b.dataset.v))); }
  /** Something about the picture changed: it has to be taken again from the start. */
  touch() { this.still = 0; this.room.clear(); this.found = false; }
  /** One notch of the chosen setting, from the arrow keys. */
  nudge(n) { const d = this.defs()[this.tab]; if (d.get) d.put(clamp(d.get() + n * d.step, 0, 1)); else { const L = d.opts().map((q) => q[0]).filter((q) => q !== 'grid'), i = L.indexOf(d.cur()); d.pick(L[(i + n + L.length) % L.length]); } this.fill(); this.touch(); this.apply(); }
  /** Everything that is not done by the camera itself. */
  apply() {
    const S = this.S, r = this.g.renderer, el = this.el, W = innerWidth, H = innerHeight, F = FRAMES.find((f) => f[0] === S.frame)[2]; r.toneMappingExposure = this.was.exp * Math.pow(2, S.ev); r.domElement.style.filter = css(LOOKS.find((l) => l[0] === S.look)[2]); el.classList.toggle('grid', S.grid);
    let w = W, h = H; if (F) { if (W / H > F) w = H * F; else h = W / F; } this.crop = [(W - w) / 2, (H - h) / 2, w, h]; const box = (e, x, y, a, b) => { e.style.left = `${x}px`; e.style.top = `${y}px`; e.style.width = `${a}px`; e.style.height = `${b}px`; }; for (const i of ['ph-edge', 'ph-grid']) box($(i), ...this.crop);
    if (w < W) { box($('ph-b1'), 0, 0, (W - w) / 2, H); box($('ph-b2'), (W + w) / 2, 0, (W - w) / 2, H); } else { box($('ph-b1'), 0, 0, W, (H - h) / 2); box($('ph-b2'), 0, (H + h) / 2, W, (H - h) / 2); } $('ph-edge').style.background = S.edge ? `radial-gradient(ellipse farthest-corner, rgba(0,0,0,0) 42%, rgba(0,0,0,${(S.edge * 0.9).toFixed(3)}) 100%)` : 'none';
  }
  note(t, ms = 2200) { const n = $('ph-note'); n.textContent = t; n.classList.add('on'); clearTimeout(this.nt); this.nt = setTimeout(() => n.classList.remove('on'), ms); }

  /* ------------------------------ hands ------------------------------ */
  bind() {
    const o = this.o, sc = $('ph-scene'), P = new Map(); let far = 0, moved = 0, two = null;
    const look = this.look = (dx, dy, k) => { const s = k * Math.min(1, this.camFov() / 70) * this.g.settings.sens, r = this.S.roll * D, x = dx * Math.cos(r) + dy * Math.sin(r), y = dy * Math.cos(r) - dx * Math.sin(r); this.yaw -= x * s; this.pitch = clamp(this.pitch - y * s, -1.555, 1.555); this.touch(); };
    sc.addEventListener('pointerdown', (e) => { this.g.audio.init(); if (o.locked()) return; e.preventDefault(); sc.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; if (P.size === 2) { const [a, b] = [...P.values()]; two = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]), mm: this.S.mm, r: this.S.roll, turned: false }; far = 99; } else far = 0; });
    sc.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.hypot(dx, dy); far = Math.max(far, moved); if (P.size === 1 && moved > 5) look(dx, dy, 0.0042); else if (P.size === 2 && two) { const [a, b] = [...P.values()]; this.S.mm = clamp(two.mm * Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(20, two.d), 10, 400); let t = (Math.atan2(b[1] - a[1], b[0] - a[0]) - two.a) / D; t = ((t + 540) % 360) - 180; if (Math.abs(t) > 14) two.turned = true; if (two.turned) { const r = clamp(two.r + t, -90, 90); this.S.roll = Math.abs(r) < 3 ? 0 : r; } this.touch(); this.fill(); } });
    const up = (e) => { const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId); if (P.size < 2) two = null; if (e.type === 'pointerup' && far < 7 && !P.size) this.focusAt(p[0], p[1]); }; sc.addEventListener('pointerup', up); sc.addEventListener('pointercancel', up);
    sc.addEventListener('mousedown', (e) => { if (!o.locked()) return; e.preventDefault(); if (e.button === 0) this.shoot(); else if (e.button === 2) this.focusAt(innerWidth / 2, innerHeight / 2); });
    document.addEventListener('mousedown', (e) => { if (this.on && o.locked() && !sc.contains(e.target)) { if (e.button === 0) this.shoot(); else if (e.button === 2) this.focusAt(innerWidth / 2, innerHeight / 2); } });
    document.addEventListener('mousemove', (e) => { if (this.on && o.locked() && !this.busy) look(e.movementX, e.movementY, 0.0022); });
    window.addEventListener('wheel', (e) => { if (!this.on || this.book) return; this.S.mm = clamp(this.S.mm * Math.pow(1.09, -Math.sign(e.deltaY)), 10, 400); this.touch(); this.fill(); }, { passive: true });
    const st = $('ph-stick'); let id = null; const move = (e) => { const r = st.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * 0.82), y = (e.clientY - r.top - R) / (R * 0.82); const L = Math.hypot(x, y); if (L > 1) { x /= L; y /= L; } this.mv.x = x; this.mv.y = y; st.style.setProperty('--x', `${x * R * 0.7}px`); st.style.setProperty('--y', `${y * R * 0.7}px`); }, end = (e) => { if (e.pointerId !== id) return; id = null; this.mv.x = this.mv.y = 0; st.style.setProperty('--x', '0px'); st.style.setProperty('--y', '0px'); };
    st.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; st.setPointerCapture(id); move(e); }); st.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); }); st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
    for (const [i, v] of [['ph-up', 1], ['ph-down', -1]]) { const b = $(i), off = () => { b.classList.remove('down'); if (this.hold === v) this.hold = 0; }; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); this.hold = v; }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, off); }
    const act = (i, f) => $(i).addEventListener('click', (e) => { e.stopPropagation(); if (i !== 'ph-shot') this.g.audio.ui(); $(i).blur(); f(); }); act('ph-done', () => o.setMode('play')); act('ph-studio', () => this.g.studio.open(true)); act('ph-hide', () => this.el.classList.add('clean')); act('ph-show', () => this.el.classList.remove('clean')); act('ph-shot', () => this.shoot()); act('ph-reset', () => this.reset()); act('ph-album', () => this.openBook()); act('ph-back', () => this.shut()); act('ph-close', () => $('ph-one').classList.remove('on')); act('ph-prev', () => this.turn(-1)); act('ph-next', () => this.turn(1)); act('ph-save', () => this.save()); act('ph-share', () => this.share());
    $('ph-drop').addEventListener('click', () => { const p = this.cur, b = $('ph-drop'); this.g.audio.ui(); if (!p) return; if (b.textContent === 'Delete') { b.textContent = 'Really?'; setTimeout(() => { b.textContent = 'Delete'; }, 2200); return; } b.textContent = 'Delete'; const L = this.album.L, i = L.indexOf(p); this.album.drop(p).then(() => {}); const n = this.album.L; if (n.length) this.view(n[Math.max(0, i - 1)]); else $('ph-one').classList.remove('on'); this.pages(); });
    const r = $('ph-set').querySelector('input'); r.addEventListener('input', () => { this.sliding = true; this.defs()[this.tab].put(+r.value); $('ph-set').querySelector('output').textContent = this.defs()[this.tab].say(); this.touch(); this.apply(); if (this.tab === 'focus') this.fill(); }); r.addEventListener('change', () => { this.sliding = false; r.blur(); this.fill(); });
    window.addEventListener('keydown', (e) => this.key(e), true); window.addEventListener('keyup', (e) => { this.keys.delete(e.code); }, true); window.addEventListener('blur', () => { this.keys.clear(); this.hold = 0; }); window.addEventListener('resize', () => { if (this.on) { this.touch(); this.apply(); } });
  }
  key(e) {
    if (!this.on) return; const k = e.code; e.stopPropagation(); if (/^(Tab|Space|Arrow|Enter)/.test(k)) e.preventDefault(); if (this.book) { if (k === 'Escape' || k === 'KeyK') { if ($('ph-one').classList.contains('on')) $('ph-one').classList.remove('on'); else this.shut(); } else if (k === 'ArrowLeft') this.turn(-1); else if (k === 'ArrowRight') this.turn(1); return; }
    if (k === 'Escape' || (k === 'KeyK' && !e.repeat)) { this.o.setMode('play'); return; } const D_ = Object.keys(this.defs()); if (k === 'ArrowLeft' || k === 'ArrowRight') { this.nudge(k === 'ArrowLeft' ? -1 : 1); return; } if (k === 'ArrowUp' || k === 'ArrowDown') { const i = D_.indexOf(this.tab); this.show(D_[(i + (k === 'ArrowUp' ? -1 : 1) + D_.length) % D_.length]); return; } if (e.repeat) return;
    if (k === 'Tab') { if (this.o.locked()) document.exitPointerLock(); else this.o.lock(); } else if (k === 'Enter') this.shoot(); else if (k === 'KeyX') { const i = TIMES.findIndex((t) => t[0] === this.S.time); this.S.time = TIMES[(i + 1) % TIMES.length][0]; this.sound(true); this.note(`Time: ${TIMES[(i + 1) % TIMES.length][1].toLowerCase()}`); this.touch(); this.fill(); } else if (k === 'KeyG') { this.S.grid = !this.S.grid; this.apply(); this.fill(); } else if (k === 'KeyH') this.el.classList.toggle('clean'); else if (k === 'KeyR') this.reset(); else if (k === 'KeyF') this.focusAt(innerWidth / 2, innerHeight / 2); else this.keys.add(k);
  }
  reset() { const H = this.home; this.pos.copy(H.pos); this.yaw = H.yaw; this.pitch = H.pitch; this.vel.set(0, 0, 0); this.at = null; this.S = { ...this.fresh(), mm: H.mm, grid: this.S.grid, frame: this.S.frame, pace: this.S.pace, time: this.S.time }; this.touch(); this.apply(); this.fill(); }

  /* ------------------------------ the camera ------------------------------ */
  camFov() { return fovOf(this.S.mm); }
  /** How far away is what is at this point of the screen? Drawn as a depth picture of one single dot, without anything you can see through. */
  depthAt(x, y) {
    const g = this.g, r = g.renderer, c = g.camera, W = innerWidth, H = innerHeight; this.dm ||= new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, blending: THREE.NoBlending }); this.dt ||= new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); const off = [];
    g.scene.traverseVisible((o) => { if (o.isSprite || o.isPoints || o.isLine || (o.isMesh && (Array.isArray(o.material) ? o.material.every((m) => m.transparent) : o.material && (o.material.transparent || o.material.side === THREE.BackSide || o.material.isShaderMaterial)))) off.push(o); }); const lay = off.map((o) => o.layers.mask); for (const o of off) o.layers.mask = 0;
    const sh = r.shadowMap.autoUpdate, bg = g.scene.background, v = new Uint8Array(4); r.shadowMap.autoUpdate = false; g.scene.background = null; c.setViewOffset(W, H, clamp(x, 0, W - 1), clamp(y, 0, H - 1), 1, 1); g.scene.overrideMaterial = this.dm; r.setRenderTarget(this.dt); r.setClearColor(0xffffff, 1); r.clear(); try { r.render(g.scene, c); r.readRenderTargetPixels(this.dt, 0, 0, 1, 1, v); } finally { g.scene.overrideMaterial = null; r.setRenderTarget(null); r.setClearColor(0, 0); c.clearViewOffset(); g.scene.background = bg; r.shadowMap.autoUpdate = sh; off.forEach((o, i) => { o.layers.mask = lay[i]; }); }
    const f = v[0] / 255 * (255 / 256) + v[1] / 255 * (255 / 65536) + v[2] / 255 * (255 / 16777216) + v[3] / 255 / 16777216, z = f * 2 - 1, d = 2 * c.near * c.far / (c.far + c.near - z * (c.far - c.near)); return f >= 0.99999 ? 1500 : clamp(d, 0.15, 1500);
  }
  focusAt(x, y) { if (this.busy) return; const c = this.g.camera, d = this.depthAt(x, y), n = _a.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, 0.5).unproject(c).sub(c.position), f = _b.set(0, 0, -1).applyQuaternion(c.quaternion); n.multiplyScalar(d / Math.max(1e-6, n.dot(f))); this.at = c.position.clone().add(n); this.S.focus = null; if (!this.S.blur) { this.S.blur = 0.3; this.note('In focus: the rest goes soft. Change it under Blur'); } const e = $('ph-focus'); e.style.left = `${x}px`; e.style.top = `${y}px`; e.classList.add('on'); clearTimeout(this.ft); this.ft = setTimeout(() => e.classList.remove('on'), 700); this.touch(); this.fill(); }
  aim() { const c = this.g.camera; if (this.at) return Math.max(0.15, _a.copy(this.at).sub(c.position).dot(_b.set(0, 0, -1).applyQuaternion(c.quaternion))); return this.S.focus; }
  place(dt) {
    const g = this.g, c = g.camera, K = this.keys, k = (n) => (K.has(n) ? 1 : 0), x = clamp(k('KeyD') - k('KeyA') + this.mv.x, -1, 1), z = clamp(k('KeyS') - k('KeyW') + this.mv.y, -1, 1), y = clamp(k('Space') - k('KeyC') - k('ControlLeft') + this.hold, -1, 1), t = k('KeyE') - k('KeyQ'); if (t) { this.S.roll = clamp(this.S.roll - t * dt * 45, -90, 90); this.touch(); this.fill(); } else if (Math.abs(this.S.roll) < 1.5 && this.S.roll) { this.S.roll = 0; this.touch(); this.fill(); }
    const f = this.S.pace * (k('ShiftLeft') || k('ShiftRight') ? 4 : 1), want = _a.set(x, 0, z).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')); want.y += y; if (want.lengthSq() > 1) want.normalize(); want.multiplyScalar(f); this.vel.lerp(want, 1 - Math.exp(-dt * 11)); if (this.vel.lengthSq() > 1e-5) { this.pos.addScaledVector(this.vel, dt); this.touch(); } else this.vel.set(0, 0, 0);
    c.position.copy(this.pos); c.rotation.set(this.pitch, this.yaw, this.S.roll * D); const fov = this.camFov(), n = (c.far > 2000 ? 0.09 : 0.03) * Math.max(1, this.S.mm / 45); if (Math.abs(c.fov - fov) > 1e-3 || c.near !== n) { c.fov = fov; c.near = n; } c.updateProjectionMatrix(); c.updateMatrixWorld(true);
  }
  /** One view out of many: the eye moves across the lens, and what is in focus stays where it is. */
  bent(i) {
    const c = this.g.camera, S = this.S, r = this.g.renderer.domElement, f = this.dist, P = c.projectionMatrix.elements, u = (0.5 + i * 0.7548776662) % 1, v = (0.5 + i * 0.5698402910) % 1, a = S.blur ? Math.pow(S.blur, 1.6) * 0.075 * f / P[5] : 0, R = a * Math.sqrt(u), A = v * Math.PI * 2, dx = R * Math.cos(A), dy = R * Math.sin(A), jx = ((0.5 + i * 0.6180339887) % 1) - 0.5, jy = ((0.5 + i * 0.4142135624) % 1) - 0.5;
    c.position.copy(this.pos).addScaledVector(_a.set(1, 0, 0).applyQuaternion(c.quaternion), dx).addScaledVector(_b.set(0, 1, 0).applyQuaternion(c.quaternion), dy); c.updateMatrixWorld(true); P[8] += -P[0] * dx / f + jx * 2 / r.width; P[9] += -P[5] * dy / f + jy * 2 / r.height; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }
  straight() { const c = this.g.camera; c.position.copy(this.pos); c.updateProjectionMatrix(); c.updateMatrixWorld(true); }
  draw() { this.g.drawWorld(this.g.camera); }
  /** One drawn frame of photo mode. dt is real time. */
  frame(dt) {
    if (this.busy || this.book) return; const g = this.g, r = g.renderer, k = this.rate, run = k > 0; if (run) { this.o.step(dt * k * g.settings.slowmo); if (!this.on) return; } this.place(dt); this.fig.frame(g.camera, this.face); if (run) this.touch(); this.still++; if (this.still <= 5) this.o.follow(run ? dt * k : 0);
    if (this.still === 1 || run) { r.shadowMap.autoUpdate = true; if (g.studio.on) g.studio.wander(-1); } if (g.studio.on) g.studio.lensShow(this.crop);
    const want = this.S.blur ? 56 : 10; if (!run && this.still > 4 && this.room.n >= want) return; // finished: nothing moves, so nothing has to be drawn again
    const u = this.aim(); if (u !== null) this.dist = u; else if (!this.found && (this.still === 4 || (run && (this.ff = (this.ff || 0) + 1) % 20 === 0))) { this.dist = this.depthAt(innerWidth / 2, innerHeight / 2); this.found = true; if (this.tab === 'focus') this.fill(); }
    if (run || this.still <= 5) { this.draw(); return; }
    const t0 = performance.now(); r.shadowMap.autoUpdate = false; do { this.bent(this.room.n); if (g.studio.on) { g.studio.wander(this.room.n); r.shadowMap.needsUpdate = true; } this.draw(); this.room.take(); this.straight(); } while (this.S.blur && this.room.n < want && performance.now() - t0 < 5); if (this.S.blur && this.room.n < 9) this.draw(); else this.room.show(); r.shadowMap.needsUpdate = true; // a handful of views would still look like a double picture
  }

  /* ------------------------------ taking it ------------------------------ */
  async shoot(q = {}) {
    if (this.busy || this.book || !this.on) return null; const g = this.g, r = g.renderer, pr = r.getPixelRatio(), W = innerWidth, H = innerHeight; this.busy = true; this.el.classList.add('busy'); this.click(); const fl = $('ph-flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); let pic = null;
    try {
      const u = this.aim(); this.dist = u !== null ? u : this.depthAt(W / 2, H / 2); const big = Math.min(q.max || (g.isMobile ? 2560 : 3840), r.capabilities.maxTextureSize), gl = r.getContext(), px = new Uint8Array(4); let k = clamp(big / Math.max(W, H), pr, 4), n = q.n || (this.S.blur ? 72 : 12); r.setPixelRatio(k); this.room.clear(); r.shadowMap.needsUpdate = true; let t0 = performance.now(), t1 = t0;
      for (let i = 0; i < n; i++) { this.bent(i); if (g.studio.on) { g.studio.wander(i); r.shadowMap.needsUpdate = true; } this.draw(); this.room.take(); this.straight(); r.shadowMap.autoUpdate = false; r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits until it is really drawn: hundreds of drawings in a queue can hang a phone
        if (i === 0) t1 = performance.now(); else if (i === 1 && !q.n) { const ms = performance.now() - t1; if (ms > 400 && k > pr) { k = pr; r.setPixelRatio(k); this.room.clear(); i = -1; continue; } n = Math.min(n, Math.max(this.S.blur ? 24 : 6, Math.floor(7000 / ms))); } // a slow machine takes a smaller picture instead of making you wait
        if (performance.now() - t0 > 60 && i < n - 1) { this.room.show(); await new Promise((ok) => setTimeout(ok, 0)); t0 = performance.now(); } }
      this.room.show(); pic = await this.print(r.domElement);
    } catch (err) { console.error(err); this.note('The picture could not be taken'); } finally { r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true; r.setPixelRatio(pr); this.room.free(); this.busy = false; this.el.classList.remove('busy'); this.touch(); }
    if (pic) { await this.album.put(pic); this.note(g.isMobile ? 'Picture taken. Tap the small one to save it' : 'Picture taken. Press Tab and click the small one to save it'); } return pic;
  }
  /** From the screen to a file: cut to shape, coloured, edges darkened. Has to begin in the same moment as the drawing. */
  async print(cv) {
    const S = this.S, k = cv.width / innerWidth, [x, y, w, h] = this.crop.map((v) => v * k), c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); const L = LOOKS.find((l) => l[0] === S.look)[2], t = c.getContext('2d'), can = 'filter' in t; if (L.length && can) t.filter = css(L); t.drawImage(cv, Math.round(x), Math.round(y), c.width, c.height, 0, 0, c.width, c.height); if (can) t.filter = 'none';
    if (L.length && !can) { const d = t.getImageData(0, 0, c.width, c.height); develop(d.data, L); t.putImageData(d, 0, 0); }
    if (this.wet()) { t.fillStyle = 'rgba(14,80,110,.42)'; t.fillRect(0, 0, c.width, c.height); }
    this.g.studio.print(t, c.width, c.height); if (S.edge) { t.save(); t.translate(c.width / 2, c.height / 2); t.scale(c.width * Math.SQRT1_2, c.height * Math.SQRT1_2); const G = t.createRadialGradient(0, 0, 0, 0, 0, 1); G.addColorStop(0.42, 'rgba(0,0,0,0)'); G.addColorStop(1, `rgba(0,0,0,${S.edge * 0.9})`); t.fillStyle = G; t.fillRect(-1, -1, 2, 2); t.restore(); }
    const small = document.createElement('canvas'), m = 420 / Math.max(c.width, c.height); small.width = Math.max(1, Math.round(c.width * m)); small.height = Math.max(1, Math.round(c.height * m)); small.getContext('2d').drawImage(c, 0, 0, small.width, small.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.94)); if (!blob) throw new Error('no picture'); return { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, t: Date.now(), w: c.width, h: c.height, map: this.g.map.id, thumb: small.toDataURL('image/jpeg', 0.8), blob };
  }
  wet() { const w = $('water'); return !!w && w.classList.contains('show'); }

  /* ------------------------------ looking at them ------------------------------ */
  thumb() { const L = this.album.L, b = $('ph-album'), p = L[L.length - 1]; b.classList.toggle('has', !!p); b.style.backgroundImage = p ? `url("${p.thumb}")` : ''; b.querySelector('b').textContent = L.length || ''; b.querySelector('b').hidden = !L.length; }
  openBook() { if (this.busy) return; if (this.o.locked()) document.exitPointerLock(); this.book = true; this.keys.clear(); this.pages(); $('ph-book').classList.add('on'); const L = this.album.L; if (L.length) this.view(L[L.length - 1]); }
  shut() { this.book = false; $('ph-book').classList.remove('on'); $('ph-one').classList.remove('on'); this.touch(); this.thumb(); }
  pages() { const E = $('ph-list'); E.textContent = ''; const L = this.album.L; if (!L.length) { const p = document.createElement('p'); p.textContent = 'No pictures yet. Press the round button to take one.'; E.append(p); return; } for (const p of [...L].reverse()) { const b = document.createElement('button'); b.type = 'button'; b.style.backgroundImage = `url("${p.thumb}")`; b.setAttribute('aria-label', `Picture from ${new Date(p.t).toLocaleString()}`); b.addEventListener('click', () => { this.g.audio.ui(); this.view(p); }); E.append(b); } }
  view(p) { this.cur = p; $('ph-one').querySelector('img').src = this.album.url(p); $('ph-one').classList.add('on'); this.say(this.album.kept === false ? 'This browser does not keep pictures when the page is closed. Save the ones you like.' : ''); const L = this.album.L, i = L.indexOf(p); $('ph-prev').hidden = i <= 0; $('ph-next').hidden = i >= L.length - 1; $('ph-prev').style.display = i <= 0 ? 'none' : ''; $('ph-next').style.display = i >= L.length - 1 ? 'none' : ''; $('ph-share').style.display = this.canShare(p) ? '' : 'none'; }
  turn(n) { const L = this.album.L, i = L.indexOf(this.cur) + n; if (L[i] && $('ph-one').classList.contains('on')) this.view(L[i]); }
  say(t) { $('ph-say').textContent = t; }
  name(p) { const d = new Date(p.t), z = (n) => String(n).padStart(2, '0'); return `polybox-${p.map || 'photo'}-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.jpg`; }
  file(p) { try { return new File([p.blob], this.name(p), { type: 'image/jpeg' }); } catch { return null; } }
  canShare(p) { try { const f = this.file(p); return !!(f && navigator.canShare && navigator.canShare({ files: [f] })); } catch { return false; } }
  async share() { const p = this.cur; if (!p) return; try { await navigator.share({ files: [this.file(p)] }); } catch (e) { if (!e || e.name !== 'AbortError') this.say('Sharing is not allowed here. Use Save, or hold the picture.'); } }
  async save() {
    const p = this.cur; if (!p) return; const hold = this.g.isMobile ? 'hold your finger on the picture and choose Download image' : 'right-click the picture and choose Save image';
    if (this.dl) { try { await this.dl.save({ filename: this.name(p), data: p.blob }); this.say('Saved.'); return; } catch (e) { const c = e && e.code; if (c === 'declined') { this.say(''); return; } if (c === 'rate_limited') { this.say('One moment, then try again.'); return; } this.dl = null; } }
    try { const a = document.createElement('a'); a.href = this.album.url(p); a.download = this.name(p); a.rel = 'noopener'; document.body.append(a); a.click(); a.remove(); } catch { /* the hint below tells how */ } this.say(`If no file appeared, ${hold}.`);
  }
}
