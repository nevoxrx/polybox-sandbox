// cargo.js - freighters: a cargo paint closes the cabin windows and clears out the seats, and the hold can be loaded with
// packages. They ride along with the aircraft and spill out as ordinary props where the hull is torn open.
import * as THREE from 'three';
import { Craft } from './aircore.js';
import { V } from './cars.js';
import { rand, clamp } from './map.js';
import { assetDef, assetMaterial, pack, isSeeThrough } from './assets.js';

const mix = (o, d) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)), KINDS = new Map(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** One package drawn with as few meshes as it has materials. */
function kindOf(id) {
  let K = KINDS.get(id); if (K) return K; const d = assetDef(id); if (!d) return null; const by = new Map(); for (const p of d.parts) (by.get(p.key) || by.set(p.key, []).get(p.key)).push(p.geo);
  K = { id, lo: d.meta.lo, hi: d.meta.hi, size: d.meta.hi.map((v, k) => v - d.meta.lo[k]), parts: [...by].map(([key, L]) => ({ key, geo: pack(L.map((g) => { const q = g.index ? g.toNonIndexed() : g; if (!q.attributes.uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); return q; })) })) }; KINDS.set(id, K); return K;
}
const RNG = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };

mix(Craft.prototype, {
  /** 0: the cabin as it was built, 1: an empty hold without windows, 2: the same with packages in it. */
  setHold(k) {
    if (this.from || this.isPiece) return; const M = this.model, K = this.skin, was = this.holdK || 0; if (k === was) return; this.holdK = k; const no = k > 0, win = this.A.win.length > 0; for (const p of M.list) { if (this.gone.has(p)) continue; if (/^cab\ds$/.test(p.name)) K.hide(p.i, no); else if (win && /^gC\d$/.test(p.name)) K.hide(p.i, no); } K.U.uWinN.value = no ? 0 : this.A.win.length;
    this.unload(); this.freight = no ? { k: k === 2 ? 'full' : 'bare', boxes: [] } : null; if (k === 2) this.stow(); const R = this.g.ride; if (R && R.car === this && R.room) { R.room = null; R.car = null; R.stand && this.rooms && 0; }
  },
  /** Where the packages stand: a row or two of pallets down the hold, smaller things where there is less room. */
  stow() {
    const M = this.model, L = [], r = RNG(this.id.length * 977 + this.id.charCodeAt(0) * 31 + 7), put = (id, x, y, z, s, yaw = 0) => { const K = kindOf(id); if (K) L.push({ id, x, y: y - K.lo[1] * s, z, s, yaw, sec: this.tubeAt(z), h: K.size[1] * s, w: K.size[0] * s, d: K.size[2] * s, y0: y }); };
    const R = this.rooms || []; R.forEach((o) => {
      const H = o.y1 - o.y0, W = o.hw, z0 = o.z0 + 0.7, z1 = o.z1 - 1.3, n0 = L.length; if (z1 - z0 < 1.2) return;
      const big = W > 1.55 && H > 1.75, cols = W > 2.75 ? [-1.32, 1.32] : [0]; let z = z0; let i = 0;
      while (z < z1 - (big ? 1.4 : 0.7)) { if (big) { const uld = i % 3 === 2, d = uld ? 1.6 : 2.72; if (z + d > z1) break; for (const x of cols) { if (uld) put('pk_uld', x, o.y0, z + d / 2, Math.min(1, (W - 0.45) / 1.0, (H - 0.1) / 1.66), x > 0 ? Math.PI : 0); else put(r() < 0.86 ? 'pk_pallet' : 'pk_crate', x, o.y0, z + d / 2, Math.min(1, (W - 0.45) / 1.1, (H - 0.12) / 1.75)); } z += d + 0.12; } else if (W > 0.85) { const s = Math.min(1, (W * 2 - 0.62) / 1.2, (H - 0.2) / 1.02), d = 1.0 * s; const x = -(W - 0.62 * s); if (i % 4 === 3) put('pk_mail', x, o.y0, z + d / 2, s * 0.95, r() * 6); else { put('pk_crate', x, o.y0, z + d / 2, s); } z += d + 0.10; } else { const s = Math.min(1, (W * 2 - 0.35) / 0.62); put('pk_box', -(W - 0.32 * s), o.y0, z + 0.25, s, (r() - 0.5) * 0.2); if (r() < 0.5 && H > 1) put('pk_box', -(W - 0.32 * s), o.y0 + 0.42 * s, z + 0.25, s * 0.95, (r() - 0.5) * 0.4); z += 0.55; } i++; if (L.length - n0 > 40) break; }
    });
    if (!R.length) { const S = M.list.filter((p) => /^cab\ds$/.test(p.name)); for (const p of S) { const w = Math.min(p.hi[0], 1.2) * 0.8, d = p.hi[2] - p.lo[2]; for (let z = p.lo[2] + 0.28; z < p.hi[2] - 0.1 && z < p.lo[2] + Math.max(d, 0.5); z += 0.52) for (const x of w > 0.55 ? [-w / 2, w / 2] : [0]) { const s = clamp((w > 0.55 ? w : w * 2) / 0.66, 0.45, 0.95); put('pk_box', x, p.lo[1], z, s, (r() - 0.5) * 0.2); if (r() < 0.6) put('pk_box', x, p.lo[1] + 0.42 * s, z, s * 0.9, (r() - 0.5) * 0.5); } } }
    this.pallets = L; this.freight.boxes = L.map((b) => ({ x: b.x, y: b.y0, z: b.z, w: b.w, h: b.h, d: b.d })); this.stack();
  },
  tubeAt(z) { let b = this.S.root, bd = 1e9; for (const e of this.S.secs) if (e.kind === 'tube' && Math.abs(e.c[0]) < (e.r || 1)) { const d = z < e.lo[2] ? e.lo[2] - z : z > e.hi[2] ? z - e.hi[2] : 0; if (d < bd) { bd = d; b = e.i; } } return b; },
  /** The pictures of what is still on board. */
  stack() {
    if (this.boxes3) { this.prop.group.remove(this.boxes3); for (const m of this.boxes3.children) m.dispose(); this.boxes3 = null; } const L = this.pallets || []; if (!L.length) return; const G = this.boxes3 = new THREE.Group(); G.userData.keep = true; for (const id of new Set(L.map((b) => b.id))) { const Q = L.filter((b) => b.id === id), K = kindOf(id); for (const p of K.parts) { const I = new THREE.InstancedMesh(p.geo, assetMaterial(p.key), Q.length); Q.forEach((b, i) => I.setMatrixAt(i, _m.compose(_p.set(b.x, b.y, b.z), _q.setFromAxisAngle(UP, b.yaw), _s.setScalar(b.s)))); I.frustumCulled = false; I.receiveShadow = true; I.castShadow = false; if (isSeeThrough(p.key)) I.renderOrder = 2; I.raycast = () => {}; G.add(I); } } G.visible = false; this.prop.group.add(G);
  },
  unload() { if (this.boxes3) { this.prop.group.remove(this.boxes3); for (const m of this.boxes3.children) m.dispose(); this.boxes3 = null; } this.pallets = null; },
  /** Packages whose part of the hold is gone fall out; a hard blow bursts some of them open. */
  spillHold() {
    const g = this.g, out = this.pallets.filter((b) => !this.sec[b.sec].on); if (!out.length) return; this.pallets = this.pallets.filter((b) => this.sec[b.sec].on); this.stack(); if (this.freight) { this.freight = { k: 'spill' + this.pallets.length, boxes: this.pallets.map((b) => ({ x: b.x, y: b.y0, z: b.z, w: b.w, h: b.h, d: b.d })) }; }
    const most = g.isMobile ? 7 : 14, live = this.sys.spilled = (this.sys.spilled || []).filter((p) => p.body.isValid()), v0 = this.air || 0; let made = 0; const drop = (id, w, s) => { const m = g.isMobile ? 26 : 52; if (live.length >= m) { const o = live.shift(); if (o.body.isValid()) g.map.removeProp(o); } const p = g.map.addProp(id, w.x, w.y, w.z, rand(0, 6.28), true); if (!p) return; live.push(p); const v = this.vel(w), k = rand(0.55, 0.95); p.body.setLinvel({ x: v.x * k + rand(-1, 1) * (1 + v0 * 0.06), y: Math.max(v.y * 0.4, 0) + rand(0.5, 2 + v0 * 0.05), z: v.z * k + rand(-1, 1) * (1 + v0 * 0.06) }, true); p.body.setAngvel({ x: rand(-3, 3), y: rand(-3, 3), z: rand(-3, 3) }, true); void s; return p; };
    for (const b of out) { if (made++ >= most) break; const w = this.world(V(b.x, b.y + 0.1, b.z), V()), T = g.map.ground; if (T) { const f = T(w.x, w.z); if (w.y < f + 0.1) w.y = f + 0.2; } if (/pallet|uld/.test(b.id) && v0 > 18 && Math.random() < 0.6) { const n = g.isMobile ? 2 : 4; for (let i = 0; i < n; i++) drop(i || Math.random() < 0.7 ? 'pk_box' : 'pk_crate', w.clone().add(V(rand(-0.9, 0.9), rand(0, 1.2), rand(-1, 1)))); g.destruction.puff && g.destruction.puff(w); } else drop(b.id, w, b.s); }
  },
  holdFrame() { const B = this.boxes3; if (B) { const near = (this.skin.k || 0) < 1; if (B.visible !== near) B.visible = near; } if (this.pallets && this.pallets.length && this.pallets.some((b) => !this.sec[b.sec].on)) this.spillHold(); },
});
{ const f0 = Craft.prototype.frame, d0 = Craft.prototype.dispose; Craft.prototype.frame = function (dt) { f0.call(this, dt); if (this.pallets && this.body.isValid()) this.holdFrame(); }; Craft.prototype.dispose = function () { if (!this.gone0) { this.unload(); if (box && box.car === this) shut(); } d0.call(this); }; }

/* ------------------------------------------------ the question ------------------------------------------------ */
let box = null;
function shut() { if (!box) return; const b = box; box = null; b.el.remove(); b.g.asking = false; if (b.lock) b.g.onChat(false); }
/** Ask whether the hold gets packages. */
export function askHold(g, car) {
  if (box) { box.el.remove(); } const el = document.createElement('div'), lock = box ? box.lock : !!document.pointerLockElement || document.body.classList.contains('freelook'); el.className = 'holdask'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.innerHTML = '<p>Do you want for there to be packages in the cargo hold of the aircraft?</p><div><button type="button" class="no">NO</button><button type="button" class="yes">YES</button></div>'; for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel']) el.addEventListener(t, (e) => e.stopPropagation());
  const say = (k) => (e) => { e.preventDefault(); e.stopPropagation(); if (car.body.isValid() && car.holdK) car.setHold(k); shut(); }; el.querySelector('.no').addEventListener('click', say(1)); el.querySelector('.yes').addEventListener('click', say(2)); document.body.appendChild(el); box = { el, car, g, lock }; g.asking = true; if (lock) g.onChat(true);
}
export const dropQuestion = shut;
/** A paint was put on: freighter or not? */
export function freighter(car, P, ask) { const yes = !!(P && P.cargo); if (!yes) { if (box && box.car === car) shut(); car.setHold(0); return; } if (!car.holdK) car.setHold(ask ? 1 : car.rail ? 1 : 2); if (ask && car.model.list.some((p) => /^cab\ds$/.test(p.name) || p.name.startsWith('cab')) ) askHold(car.g, car); }
Craft.freighter = freighter;
void clamp;
