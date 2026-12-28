// shards.js - what becomes of china and glass once it breaks: how much each piece stands, how it flies apart, where the shards
// come to rest, what it sounds like, the drink that was in the bottle, and the crunch when somebody walks over it all.
import * as THREE from 'three';
import { GROUP, igroups } from './map.js';
import { assetDef, wareOf, dsMaterial, isSeeThrough } from './assets.js';
import { move, spotOf } from './wares.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), rand = (a, b) => a + Math.random() * (b - a), GAIN = 2.6, UP = V(0, 1, 0);
const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _m = new THREE.Matrix4(), ONE = V(1, 1, 1);
/** Joules of a fall are sent along with what the rest of the game calls energy: 10 and up, so nobody mistakes it for a tap. */
export const code = (J) => 10 + J * 1.8, decode = (E) => Math.max(0, (E - 10) / 1.8);

/* ------------------------------------------------ lying and flying shards ------------------------------------------------ */
/** All shards of one material share one mesh; each shard owns a stretch of it, which moves while it flies and stays when it lies. */
class Bed {
  constructor(L, key) {
    this.key = key; this.L = L; this.max = L.g.isMobile ? 48000 : 130000; this.cap = 0; this.head = 0; this.used = 0; this.own = []; this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), dsMaterial(key)); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.castShadow = false; this.mesh.name = 'shards'; if (isSeeThrough(key)) this.mesh.renderOrder = 2; L.g.scene.add(this.mesh); this.grow(3000);
  }
  grow(n) {
    let c = this.cap || 6000; while (c < n) c *= 2; c = Math.min(c, this.max); if (c <= this.cap) return; const g = new THREE.BufferGeometry(), old = this.mesh.geometry, at = (name, w) => { const a = new Float32Array(c * w), o = old.attributes[name]; if (o) a.set(o.array); const b = new THREE.BufferAttribute(a, w); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); }; at('position', 3); at('normal', 3); at('color', 3); at('uv', 2); g.setDrawRange(0, this.used); g.boundingSphere = new THREE.Sphere(V(), 1e5); this.mesh.geometry = g; old.dispose(); this.cap = c;
  }
  /** Room for n corners; the oldest shards make way once the bed is full. */
  take(n, slot) {
    if (n > this.max / 4) return null; if (this.head + n > this.cap) { this.grow(this.head + n); if (this.head + n > this.cap) { while (this.own.length && this.own[0].o >= this.head) this.L.kill(this.own[0].slot); this.head = 0; } }
    const o = this.head; while (this.own.length && this.own[0].slot !== slot && this.own[0].o < o + n && this.own[0].o + this.own[0].n > o) this.L.kill(this.own[0].slot); this.head = o + n; if (this.head > this.used) { this.used = this.head; this.mesh.geometry.setDrawRange(0, this.used); } const e = { o, n, slot, bed: this }; this.own.push(e); return e;
  }
  touch(o, n, all) { const A = this.mesh.geometry.attributes; for (const k of all ? ['position', 'normal', 'color', 'uv'] : ['position', 'normal']) { const a = A[k]; a.addUpdateRange(o * a.itemSize, n * a.itemSize); a.needsUpdate = true; } }
  drop(e) { const i = this.own.indexOf(e); if (i >= 0) this.own.splice(i, 1); this.mesh.geometry.attributes.position.array.fill(0, e.o * 3, (e.o + e.n) * 3); this.touch(e.o, e.n, false); }
  clear() { this.own.length = 0; this.head = this.used = 0; this.mesh.geometry.setDrawRange(0, 0); }
}

export class Litter {
  constructor(sys) { this.sys = sys; this.g = sys.game; this.beds = new Map(); this.slots = new Set(); this.air = []; this.cells = new Map(); this.ray = new this.g.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); this.groups = igroups(GROUP.DEBRIS, GROUP.STATIC | GROUP.PROP); this.t = 0; this.last = V(); this.tinks = 0; this.count = 0; this.snd = new ShardSound(this.g); this.spill = new Spill(this.g); }
  bed(k) { let b = this.beds.get(k); if (!b) this.beds.set(k, b = new Bed(this, k)); return b; }
  cast(o, d, max) { const r = this.ray; r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z; r.dir.x = d.x; r.dir.y = d.y; r.dir.z = d.z; const h = this.g.world.castRayAndGetNormal(r, max, true, this.g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, this.groups); if (!h) return null; const i = this.g.colliderInfo.get(h.collider.handle); return { t: h.timeOfImpact ?? h.toi, n: V(h.normal.x, h.normal.y, h.normal.z), prop: i && i.prop && !i.prop.still ? i.prop : null }; }
  /** Put a shard's triangles into the beds. parts: Map(key -> soup) round its own middle. */
  lay(parts, glass) {
    const s = { parts: [], P: [], N: [], cell: null, glass, on: null, dead: false }; for (const [k, q] of parts) { const base = k.split('@')[0]; if (base.startsWith('mk_')) continue; const e = this.bed(base).take(q.n, s); if (!e) continue; const A = e.bed.mesh.geometry.attributes; A.color.array.set(q.C, e.o * 3); A.uv.array.set(q.U, e.o * 2); s.parts.push(e); s.P.push(q.P); s.N.push(q.N); e.bed.touch(e.o, e.n, true); } if (!s.parts.length) return null; this.slots.add(s); return s;
  }
  /** Write a shard where it is now. */
  pose(s, p, q) {
    const x = q.x, y = q.y, z = q.z, w = q.w, a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - w * z), c = 2 * (x * z + w * y), d = 2 * (x * y + w * z), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z - w * x), g = 2 * (x * z - w * y), h = 2 * (y * z + w * x), i = 1 - 2 * (x * x + y * y);
    s.parts.forEach((r, k) => { const A = r.bed.mesh.geometry.attributes, P = A.position.array, N = A.normal.array, S = s.P[k], M = s.N[k]; for (let v = 0, o = r.o * 3; v < S.length; v += 3, o += 3) { const X = S[v], Y = S[v + 1], Z = S[v + 2], U = M[v], T = M[v + 1], W = M[v + 2]; P[o] = a * X + b * Y + c * Z + p.x; P[o + 1] = d * X + e * Y + f * Z + p.y; P[o + 2] = g * X + h * Y + i * Z + p.z; N[o] = a * U + b * T + c * W; N[o + 1] = d * U + e * T + f * W; N[o + 2] = g * U + h * T + i * W; } r.bed.touch(r.o, r.n, false); });
  }
  kill(s) { if (s.dead) return; s.dead = true; for (const e of s.parts) e.bed.drop(e); this.slots.delete(s); if (s.cell) { const n = this.cells.get(s.cell) - 1; if (n > 0) this.cells.set(s.cell, n); else this.cells.delete(s.cell); } if (s.fly) { const i = this.air.indexOf(s); if (i >= 0) this.air.splice(i, 1); } }
  static cellOf(p) { return `${Math.floor(p.x / 0.4)},${Math.round(p.y / 0.5)},${Math.floor(p.z / 0.4)}`; }
  /** It lies still: remember where, for the feet that come after. */
  rest(s, p, prop) { s.fly = null; s.at = p.clone(); s.cell = Litter.cellOf(p); this.cells.set(s.cell, (this.cells.get(s.cell) || 0) + 1); if (prop && prop.body.isValid()) { const t = prop.body.translation(), r = prop.body.rotation(); s.on = { prop, x: t.x, y: t.y, z: t.z, r: [r.x, r.y, r.z, r.w] }; } else { s.on = null; s.P = s.N = null; } this.count++; }
  /** Shape numbers of a shard: how thick it lies and how far it reaches. */
  static size(parts, n) { let h = 0, r = 0, l = 0; for (const s of parts.values()) for (let i = 0; i < s.n; i++) { const x = s.P[i * 3], y = s.P[i * 3 + 1], z = s.P[i * 3 + 2], d = x * n.x + y * n.y + z * n.z; if (d > h) h = d; if (d < l) l = d; r = Math.max(r, x * x + y * y + z * z); } return { h, l: -l, r: Math.sqrt(r) }; }
  /** A small shard goes off on its own: parts round their own middle, thin = the way its wall faced. */
  fly(parts, p, v, thin, glass, q = null, spin = 9) {
    const s = this.lay(parts, glass); if (!s) return null; const z = Litter.size(parts, thin); s.fly = { p: p.clone(), v: v.clone(), q: q ? q.clone() : new THREE.Quaternion(), w: V(rand(-spin, spin), rand(-spin, spin), rand(-spin, spin)), n: thin.clone(), ...z, t: 0, hits: 0, lay: 0 }; this.pose(s, s.fly.p, s.fly.q); this.air.push(s); if (this.air.length > (this.g.isMobile ? 60 : 170)) this.drop(this.air[0]); return s;
  }
  /** Too many in the air: this one is let down where it is. */
  drop(s) { const f = s.fly, h = this.cast(f.p, { x: 0, y: -1, z: 0 }, 30); if (!h) { this.kill(s); return; } this.flat(s, V(f.p.x, f.p.y - h.t, f.p.z), h.n, 1); this.air.splice(this.air.indexOf(s), 1); this.rest(s, f.p, h.prop); }
  /** Lie down on a surface: turned by k (0 to 1) towards flat, lowest point on the ground. */
  flat(s, at, n, k) {
    const f = s.fly, w = _a.copy(f.n).applyQuaternion(f.q), up = w.dot(n) >= 0 ? 1 : -1; _q.setFromUnitVectors(w.multiplyScalar(up), n); if (k < 1) _q.slerp(_p.identity(), 1 - k); f.q.premultiply(_q).normalize();
    let lo = 1e9; for (const P of s.P) for (let i = 0; i < P.length; i += 9) { _b.set(P[i], P[i + 1], P[i + 2]).applyQuaternion(f.q); const d = _b.dot(n); if (d < lo) lo = d; } f.p.copy(at).addScaledVector(n, -lo + 0.0006); this.pose(s, f.p, f.q);
  }
  update(dt) {
    dt = Math.min(dt, 0.05); this.tinks = Math.max(0, this.tinks - dt * 26); this.spill.update(dt);
    for (const s of [...this.air]) {
      const f = s.fly; if (!f) continue; f.t += dt;
      if (f.lay) { f.lay += dt; this.flat(s, f.at, f.on, Math.min(1, dt * 16)); if (f.lay > 0.32) { this.flat(s, f.at, f.on, 1); this.air.splice(this.air.indexOf(s), 1); this.rest(s, f.p, f.who); } continue; }
      f.v.y -= 9.81 * dt; f.v.multiplyScalar(1 - 0.12 * dt); const sp = f.v.length(), L = sp * dt; const d = _c.copy(f.v).divideScalar(Math.max(sp, 1e-5)), e = Math.abs(_a.copy(f.n).applyQuaternion(f.q).dot(d)), reach = Math.max(0.002, (f.h + f.l) * 0.5 * e + f.r * 0.45 * (1 - e)), h = this.cast(f.p, d, L + reach);
      if (h && f.v.dot(h.n) < 0) {
        const vn = -f.v.dot(h.n); f.p.addScaledVector(d, Math.max(0, h.t - reach)); f.hits++; if (vn > 0.7 && this.tinks < 7) { this.tinks++; this.snd.tink(s.glass, f.p, clamp(vn * 0.07 * (0.6 + f.r * 12), 0.05, 0.6)); } const bounce = s.glass ? 0.30 : 0.24; f.v.addScaledVector(h.n, vn * (1 + bounce)); const tx = _b.copy(f.v).addScaledVector(h.n, -f.v.dot(h.n)); f.v.addScaledVector(tx, -(f.hits > 2 ? 0.45 : 0.22)); f.w.multiplyScalar(0.6).add(_b.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(vn * 3.5));
        if (h.n.y > 0.6 && (vn < 0.75 || f.hits > 6) && f.v.lengthSq() < 0.7 + f.hits * 0.12) { const g = this.cast(_a.copy(f.p).addScaledVector(UP, 0.03), { x: 0, y: -1, z: 0 }, 0.25 + f.r); f.at = g ? V(f.p.x, f.p.y + 0.03 - g.t, f.p.z) : f.p.clone().addScaledVector(h.n, -f.l); f.on = g ? g.n : h.n; f.who = g ? g.prop : h.prop; f.lay = 1e-3; continue; }
      } else f.p.addScaledVector(f.v, dt);
      const w = f.w.length(); if (w > 0.05) f.q.premultiply(_q.setFromAxisAngle(_a.copy(f.w).divideScalar(w), w * dt)).normalize(); if (f.t > 9 || f.p.y < -60) { if (f.p.y < -20) this.kill(s); else this.drop(s); continue; } this.pose(s, f.p, f.q);
    }
    if ((this.t -= dt) > 0) return; this.t = 0.22; this.sweepOn(); this.settle(); this.feet();
  }
  /** What lay on a table falls when the table goes. */
  sweepOn() {
    for (const s of this.slots) { const o = s.on; if (!o) continue; const b = o.prop.body, ok = b.isValid() && this.g.map.props.includes(o.prop); if (ok) { const t = b.translation(), r = b.rotation(); if (Math.abs(t.x - o.x) + Math.abs(t.y - o.y) + Math.abs(t.z - o.z) < 0.02 && Math.abs(r.x * o.r[0] + r.y * o.r[1] + r.z * o.r[2] + r.w * o.r[3]) > 0.9994) continue; } const v = ok ? b.linvel() : { x: 0, y: 0, z: 0 }, n = this.cells.get(s.cell) - 1; if (n > 0) this.cells.set(s.cell, n); else this.cells.delete(s.cell); s.cell = null; s.on = null; const parts = new Map(s.P.map((P, i) => [i, { n: P.length / 3, P }])), z = Litter.size(parts, UP); s.fly = { p: s.at.clone().addScaledVector(UP, 0.01), v: V(v.x + rand(-0.5, 0.5), v.y, v.z + rand(-0.5, 0.5)), q: s.q ? s.q.clone() : new THREE.Quaternion(), w: V(rand(-4, 4), rand(-4, 4), rand(-4, 4)), n: s.n ? s.n.clone() : UP.clone(), ...z, t: 0, hits: 1, lay: 0 }; this.air.push(s); }
  }
  /** Shards that were heavy enough to be bodies of their own lie down among the rest once they are still. */
  settle() {
    const g = this.g, D = this.sys, L = g.map.props.filter((p) => p.frag && p.shards && !p.held && !p.heldBy && !p.frozen && p.body.isValid()), many = L.length > (g.isMobile ? 26 : 70); let n = 0;
    for (const p of L) { const v = p.body.linvel(), w = p.body.angvel(), quiet = p.body.isSleeping() || v.x * v.x + v.y * v.y + v.z * v.z < 0.004 && w.x * w.x + w.y * w.y + w.z * w.z < 0.05, age = g.simTime - p.fragBorn; if (!quiet) { p.quiet = 0; continue; } p.quiet = (p.quiet || 0) + 1; if (p.quiet < (many || p.diag < 0.09 ? 3 : 16) || age < 1.2 || (p.diag > 0.17 && !many)) continue; if (n++ > 5) break; this.bake(p); } void D;
  }
  bake(p) {
    const D = p.dmg; if (!D) return; const t = p.body.translation(), q = _p.copy(p.body.rotation()).clone(), at = V(t.x, t.y, t.z), below = this.cast(at, { x: 0, y: -1, z: 0 }, p.diag + 0.1); let on = null; { // its own shape is in the way of a ray from its middle: look past it
      const h = this.g.world.castRay(new this.g.RAPIER.Ray({ x: t.x, y: t.y + 0.01, z: t.z }, { x: 0, y: -1, z: 0 }), p.diag + 0.12, true, undefined, this.groups, undefined, p.body); if (!h) return; const i = this.g.colliderInfo.get(h.collider.handle); on = i && i.prop && !i.prop.still ? i.prop : null; } void below; if (on && on.frag) return;
    for (const c of D.members) { const parts = new Map(); for (const [k, s] of c.parts) { const P = s.P.slice(), O = c.mid; for (let i = 0; i < P.length; i += 3) { P[i] -= O.x; P[i + 1] -= O.y; P[i + 2] -= O.z; } parts.set(k, { n: s.n, P, N: s.N, C: s.C, U: s.U }); } const s = this.lay(parts, c.cls === 'glass'); if (!s) continue; const w = c.mid.clone().sub(D.off).applyQuaternion(q).add(at); this.pose(s, w, q); s.q = q.clone(); s.n = c.thin ? c.thin.clone() : UP.clone(); this.rest(s, w, on); }
    this.g.map.removeProp(p);
  }
  /** Every step into it crunches. */
  feet() {
    const P = this.g.player; if (!P || !P.grounded || !this.cells.size) return; const p = P.position; if (this.last.distanceTo(p) < 0.42) return; this.last.copy(p); let n = 0; for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) n += this.cells.get(`${Math.floor(p.x / 0.4) + x},${Math.round(p.y / 0.5)},${Math.floor(p.z / 0.4) + z}`) || 0; if (n && Math.random() < n / 5) this.snd.crunch(p, clamp(0.12 + n * 0.02, 0.12, 0.5));
  }
  /** Sweep up: everything, or what lies in a box. */
  clean(b = null) { if (!b) { for (const s of [...this.slots]) this.kill(s); for (const e of this.beds.values()) e.clear(); this.air.length = 0; this.cells.clear(); this.slots.clear(); this.spill.clean(null); return; } for (const s of [...this.slots]) { const p = s.fly ? s.fly.p : s.at; if (p && p.x > b[0] && p.x < b[1] && p.y > b[2] && p.y < b[3] && p.z > b[4] && p.z < b[5]) this.kill(s); } this.spill.clean(b); }
}

/* ------------------------------------------------ breaking ------------------------------------------------ */
/** The outline behind a member of a prop, if it is china or glass that still stands whole. */
export const whole = (c) => (c.ware && !c.shard ? wareOf(c.ware.id) : null);
/** A knock against something: does any china in it give way? Returns true when this was china's business. */
export function knocked(sys, prop, other, J, point, dir) {
  const D = sys.structure(prop); if (!D) return false; const L = D.members.filter(whole); if (!L.length) return false; const m = Math.max(0.03, prop.body.mass()), om = other && !other.still && !other.veh ? other.body.mass() : 1e9, soft = other ? { fabric: 0.12, rubber: 0.3, plastic: 0.75, cardboard: 0.35, wood: 0.8, food: 0.3, flesh: 0.1 }[other.physCls] || 1 : 1;
  const E = J * J / (2 * Math.min(m, om * 1.5)) * soft, dv = J / m, own = L.length === 1 && L[0].m > m * 0.5; let hit = false; const now = sys.game.simTime; if (dv < 0.5) return own;
  if (now - (prop.clinkT || -1) > 0.12) { prop.clinkT = now; sys.litter.snd.clink(L[0].cls === 'glass', point, clamp(dv * 0.10, 0.04, 0.5)); }
  if (own) { const w = whole(L[0]), k = E / w.J; L[0].tired = (L[0].tired || 0); if (k > 1 - Math.min(0.4, L[0].tired)) { sys.queue.push({ prop, h: { point, dir, energy: code(E), tool: 'impact' } }); hit = true; } else if (k > 0.35) L[0].tired += k * 0.16; return true; }
  // a stack, a crate, a shelf: the jolt goes through all of it, and every piece takes its own chance
  for (const c of L) { const w = whole(c), e = 0.5 * c.m * dv * dv * soft * (0.30 + ((c.id * 0.618) % 1) * 0.9); if (e > w.J && e > 0.25) { sys.queue.push({ ware: c, prop, h: { point: c.mid.clone().sub(D.off).applyQuaternion(prop.group.quaternion).add(prop.group.position).addScaledVector(dir, -w.R * 0.8), dir, energy: code(e), tool: 'impact' } }); hit = true; } }
  if (hit && dv > 1.2) for (const b of D.bonds) if ((whole(b.a) || whole(b.b)) && Math.random() < 0.5) { b.hp = 0; D.changed = D.split = true; sys.mark(prop); } return false;
}
/** A blow landed on one of several: the ones beside it get their share. */
export function rattle(sys, W, c) {
  const D = W.D; if (W.tool === 'bullet' || W.rattled) return; const J = W.tool === 'impact' ? 0 : W.E / GAIN; if (J < 1) return; const r = W.tool === 'blast' ? 0.9 : 0.13;
  for (const m of D.members) { if (m === c || !whole(m)) continue; const d = Math.max(0, m.mid.distanceTo(W.at) - m.diag * 0.3), e = J * 0.6 / (1 + (d / r) ** 2) * (0.5 + ((m.id * 0.618) % 1)); if (e > wareOf(m.ware.id).J) sys.queue.push({ ware: m, prop: W.prop, h: { point: m.mid.clone().sub(D.off).applyQuaternion(W.prop.group.quaternion).add(W.prop.group.position), dir: W.wdir.clone(), energy: code(e), tool: 'impact' } }); else if (e > 0.5) for (const b of D.bonds) if (b.a === m || b.b === m) { b.hp -= e * 2; if (b.hp <= 0) D.changed = D.split = true; } }
}
/** Something struck a piece of china or glass. Returns true if it broke. */
export function struck(sys, c, W) {
  const w = whole(c), L = sys.litter, S = L.snd, glass = c.cls === 'glass', fall = W.tool === 'impact', J = fall ? decode(W.E) : W.E / GAIN, k = W.tool === 'bullet' ? Math.max(6, J / w.J) : J / w.J;
  if (!fall && k < 1 - Math.min(0.5, c.tired || 0)) { c.tired = (c.tired || 0) + k * 0.3; S.clink(glass, W.world, clamp(0.12 + k * 0.4, 0.1, 0.6)); if (k > 0.3) sys.bits.burst(glass ? 'shard' : 'crumb', 2 + k * 4, W.world, W.wn.clone().multiplyScalar(0.8), 0.9, 0.004, glass ? null : '#f1ede4'); return false; }
  const crowd = sys.crowd > 1 ? 1 / Math.sqrt(sys.crowd) : 1, mob = sys.game.isMobile ? 0.62 : 1, big = clamp(w.R / 0.06 * (w.flat ? 0.75 : 1) * Math.sqrt(Math.max(1, w.H / 0.16)), 0.7, 1.5), n = Math.round(clamp((glass ? 7.5 + 5.6 * Math.log(1 + k) : 4.2 + 4.4 * Math.log(1 + k)) * big * mob * crowd * rand(0.85, 1.15), 4, glass ? 30 : 24));
  const M = spotOf(c.ware), at = W.at.clone().applyMatrix4(_m.copy(M).invert()), list = w.shatter(at, n), placed = !!c.ware.p; for (const o of list) { if (placed) { for (const s of o.parts.values()) move(s, M); o.mid.applyMatrix4(M); o.thin.transformDirection(M); } }
  // how fast it goes apart: a fall gives back part of its speed, a hammer hands over some of its own
  const own = Math.sqrt(2 * J / Math.max(0.05, c.m)); W.fly = W.tool === 'bullet' ? 2.6 : W.tool === 'blast' ? 9 : fall ? clamp(own * 0.30, 0.5, 4.5) : clamp(own * 0.17, 1.2, 8.5); W.floor = fall;
  const s = Math.min(1, 0.4 + w.R * 3 + k * 0.03) * crowd; S.smash(glass, w.H > 0.18 && glass, W.world, s); const tiny = Math.round(clamp((glass ? 9 : 6) + k * 1.6, 5, glass ? 26 : 16) * crowd); sys.bits.burst(glass ? 'shard' : 'crumb', tiny, W.world, W.wdir.clone().multiplyScalar(fall ? 0.4 : 1.4).addScaledVector(W.wn, 0.7), fall ? 1.1 : 2.2, glass ? 0.0045 : 0.0040, glass ? null : '#f1ede4', 0.03); if (!glass) sys.dustPuff(W, [0.93, 0.91, 0.87], 2);
  const def = assetDef(w.id); if (def && def.meta.wet) L.spill.burst(W.world, def.meta.wet, W.fly, w.R * 5.5);
  sys.wareBroken?.(w.id, W); sys.broken = (sys.broken || 0) + 1; c.hp = -1; shardsOf(sys, c, list, W, placed); return true;
}
/** Swap the whole piece for its shards. What was fixed to it (a handle, a cap) stays on the shard it sits on. */
function shardsOf(sys, c, list, W, loose) {
  const keep = list.filter((o) => { let n = 0; for (const s of o.parts.values()) n += s.n; return n >= 9; }); sys.replace(c, keep.map((o) => o.parts), { ...W, E: 0 }, 0, loose, true); const D = W.D, made = D.members.filter((m) => m.shard && !m.ofWare); made.forEach((m) => { let b = keep[0], bd = 1e9; for (const o of keep) { const d = o.mid.distanceToSquared(m.mid); if (d < bd) { bd = d; b = o; } } m.ofWare = c.ware.id; m.thin = b.thin; m.at = b.mid.clone(); });
}
/** One loose shard: a body of its own when it is among the big ones, otherwise a light one. Returns true if it went to the litter. */
export function scatter(sys, prop, I, wp, v, W, place) {
  const c = I.ms[0]; if (I.ms.length !== 1 || !c.ofWare) return false; const L = sys.litter, most = sys.game.isMobile ? 4 : 9, small = I.m < 0.004 || c.diag < 0.028; if (!small && place < most) return false;
  const parts = new Map(); for (const [k, s] of c.parts) { const P = s.P.slice(); for (let i = 0; i < P.length; i += 3) { P[i] -= c.mid.x; P[i + 1] -= c.mid.y; P[i + 2] -= c.mid.z; } parts.set(k, { n: s.n, P, N: s.N, C: s.C, U: s.U }); } L.fly(parts, wp, v, c.thin || UP, c.cls === 'glass', prop.group.quaternion, 3 + Math.min(16, v.length() * 3)); return true;
}
/** The speed a shard leaves with. */
export function parting(W, wp, com, v, m) {
  const near = 1 / (1 + (wp.distanceTo(W.world) / 0.16) ** 2), away = _a.copy(wp).sub(W.world); if (W.floor) { const n = W.wn.y < -0.5 || W.wn.y > 0.5 ? UP : W.wn; away.addScaledVector(n, -away.dot(n) * 0.8); } if (away.lengthSq() < 1e-8) away.set(rand(-1, 1), 0.2, rand(-1, 1)); away.normalize(); const out = _b.copy(wp).sub(com); if (out.lengthSq() > 1e-8) out.normalize();
  const s = W.fly * rand(0.55, 1.35) * (0.45 + 0.75 * near) * clamp(Math.pow(0.02 / Math.max(0.002, m), 0.16), 0.7, 1.5); v.addScaledVector(away, s * (W.floor ? 0.75 : 0.55)).addScaledVector(out, s * 0.3); if (!W.floor) v.addScaledVector(W.wdir, s * 0.85); v.x += rand(-0.25, 0.25); v.y += rand(0, W.floor ? 0.9 : 0.6); v.z += rand(-0.25, 0.25); return v;
}

/* ------------------------------------------------ sound ------------------------------------------------ */
/** Struck china and glass ring in a handful of high notes that die away at once; a smash is dozens of such notes over a crack of noise. */
class ShardSound {
  constructor(g) { this.g = g; this.b = null; this.last = 0; }
  make(ac) {
    const SR = 32000, B = {}, buf = (len, fn) => { const A = ac.createBuffer(1, Math.ceil(len * SR), SR), d = A.getChannelData(0); fn(d); let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); if (m) for (let i = 0; i < d.length; i++) d[i] *= 0.92 / m; const f = Math.min(d.length, 400); for (let i = 0; i < f; i++) d[d.length - 1 - i] *= i / f; return A; };
    const ring = (d, t0, f, a, dec) => { const s = t0 * SR | 0, n = Math.min(d.length - s, dec * 5.5 * SR | 0), w = 6.2831853 * f / SR, c = 2 * Math.cos(w), k = Math.exp(-1 / (dec * SR)); let y1 = -Math.sin(w), y2 = -Math.sin(2 * w), e = a; for (let i = 0; i < n; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; d[s + i] += y * e * Math.min(1, i / 10); e *= k; } };
    const hiss = (d, t0, a, dec, lo, hi) => { const s = t0 * SR | 0, n = Math.min(d.length - s, dec * 6 * SR | 0), kl = 1 - Math.exp(-6.283 * hi / SR), kh = 1 - Math.exp(-6.283 * lo / SR), k = Math.exp(-1 / (dec * SR)); let x = 0, y = 0, e = a; for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; x += (r - x) * kl; y += (x - y) * kh; d[s + i] += (x - y) * e; e *= k; } };
    const chip = (d, t, glass, a, k = 1) => { const f = (glass ? rand(2600, 7600) : rand(1900, 5200)) * k; for (const [m, g, e] of glass ? [[1, 1, 0.075], [1.62, 0.55, 0.05], [2.41, 0.32, 0.034]] : [[1, 1, 0.026], [1.47, 0.7, 0.020], [2.09, 0.5, 0.014], [2.9, 0.3, 0.010]]) if (f * m < 14500) ring(d, t, f * m * rand(0.985, 1.015), a * g, e * rand(0.7, 1.4)); hiss(d, t, a * (glass ? 0.5 : 0.9), 0.0022, 2500, 13000); };
    const later = (n, first, span) => Array.from({ length: n }, () => first + Math.pow(Math.random(), 1.9) * span);
    const smash = (glass, big) => buf(big ? 1.25 : 1.0, (d) => { hiss(d, 0, glass ? 1.3 : 1.6, 0.006, 1500, 14000); hiss(d, 0.003, glass ? 0.8 : 0.75, glass ? 0.045 : 0.028, glass ? 2800 : 1400, glass ? 13000 : 8000); if (!glass || big) { hiss(d, 0, 0.9, 0.018, 180, 1100); ring(d, 0, big ? 620 : 880, 0.5, 0.02); ring(d, 0, big ? 1130 : 1490, 0.4, 0.016); } for (let i = 0; i < (glass ? 26 : 18); i++) chip(d, rand(0, 0.05), glass, rand(0.12, 0.42), big ? 0.72 : 1); for (const t of later(glass ? 34 : 24, 0.05, big ? 0.95 : 0.75)) { const a = rand(0.05, 0.26) * (1 - t * 0.55); if (a > 0) chip(d, t, glass, a, big ? 0.8 : 1); } });
    const jobs = []; const add = (k, n, f) => { B[k] = []; for (let i = 0; i < n; i++) jobs.push(() => B[k].push(f())); }; add('china', 4, () => smash(false, false)); add('glass', 4, () => smash(true, false)); add('bottle', 3, () => smash(true, true));
    add('tinkC', 5, () => buf(0.22, (d) => { chip(d, 0, false, 1); if (Math.random() < 0.6) chip(d, rand(0.02, 0.07), false, 0.4); })); add('tinkG', 6, () => buf(0.4, (d) => { chip(d, 0, true, 1); if (Math.random() < 0.6) chip(d, rand(0.02, 0.09), true, 0.4); }));
    add('clinkC', 3, () => buf(0.5, (d) => { const f = rand(1500, 2300); for (const [m, a, e] of [[1, 1, 0.07], [1.53, 0.6, 0.05], [2.35, 0.5, 0.035], [3.3, 0.3, 0.02]]) ring(d, 0, f * m, a, e); hiss(d, 0, 0.8, 0.003, 1500, 9000); })); add('clinkG', 3, () => buf(0.8, (d) => { const f = rand(2100, 3300); for (const [m, a, e] of [[1, 1, 0.16], [2.32, 0.5, 0.09], [4.05, 0.3, 0.05]]) if (f * m < 15000) ring(d, 0, f * m, a, e); hiss(d, 0, 0.5, 0.002, 2500, 12000); }));
    add('crunch', 5, () => buf(0.26, (d) => { for (let i = 0; i < 16; i++) { const t = Math.random() * 0.15; hiss(d, t, rand(0.2, 0.9), rand(0.002, 0.007), rand(700, 2500), rand(5000, 12000)); if (Math.random() < 0.4) chip(d, t, Math.random() < 0.5, 0.16); } hiss(d, 0, 0.5, 0.03, 150, 700); }));
    const go = () => { const t = performance.now(); while (jobs.length && performance.now() - t < 7) jobs.shift()(); if (jobs.length) setTimeout(go, 20); }; go(); return B;
  }
  get B() { const A = this.g.audio; if (!A.ready || !A.ctx) return null; return this.b ||= this.make(A.ctx); }
  play(k, pos, vol, rate = 1, reverb = 0.16) { const B = this.B, L = B && B[k]; if (!L || !L.length || vol < 0.02) return; const A = this.g.audio, ac = A.ctx, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = L[Math.random() * L.length | 0]; s.playbackRate.value = rate * rand(0.93, 1.07); g.gain.value = vol; s.connect(g); g.connect(A.dest(pos, { reverb })); s.start(); }
  smash(glass, big, pos, v) { const t = performance.now(), n = t - this.last < 90 ? 0.5 : 1; this.last = t; this.play(big ? 'bottle' : glass ? 'glass' : 'china', pos, 0.95 * v * n); }
  tink(glass, pos, v) { this.play(glass ? 'tinkG' : 'tinkC', pos, v, rand(0.85, 1.25), 0.08); }
  clink(glass, pos, v) { this.play(glass ? 'clinkG' : 'clinkC', pos, v, 1, 0.08); }
  crunch(pos, v) { this.play('crunch', { x: pos.x, y: pos.y + 0.1, z: pos.z }, v, 1, 0.05); }
}

/* ------------------------------------------------ spilled drinks ------------------------------------------------ */
let BLOT = null;
function blot() { if (BLOT) return BLOT; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; const g = (X, Y, r) => { x.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.2832, q = r * (1 + 0.10 * Math.sin(a * 3 + X) + 0.07 * Math.sin(a * 5 + Y) + 0.04 * Math.sin(a * 9)); x.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); } x.fill(); }; g(64, 64, 40); for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3, d = 44 + (i * 7) % 13; g(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 3 + (i * 5) % 6); } BLOT = new THREE.CanvasTexture(c); return BLOT; }
class Spill {
  constructor(g) { this.g = g; this.L = []; this.geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.ray = new g.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); this.groups = igroups(GROUP.DEBRIS, GROUP.STATIC); }
  burst(p, col, sp, size) {
    const g = this.g, c = new THREE.Color('#' + col), n = g.isMobile ? 16 : 34; for (let i = 0; i < n; i++) g.fx.splash.spawn({ x: p.x, y: p.y, z: p.z, vx: rand(-1, 1) * (1 + sp * 0.5), vy: rand(0, 1.6 + sp * 0.3), vz: rand(-1, 1) * (1 + sp * 0.5), life: rand(0.3, 0.8), s0: rand(0.008, 0.025), s1: 0.012, a0: 0.9, a1: 0.2, color: [c.r, c.g, c.b], drag: 0.6, grav: 9 }); if (g.audio.ready) g.audio.noiseHit(p, 'bandpass', 1500, 0.8, 0.28, 0.22, { sweep: 0.4, reverb: 0.1 });
    const r = this.ray; r.origin.x = p.x; r.origin.y = p.y + 0.05; r.origin.z = p.z; const h = g.world.castRay(r, 4, true, undefined, this.groups); if (!h) return; const m = new THREE.MeshStandardMaterial({ color: c.multiplyScalar(0.55), map: blot(), transparent: true, opacity: 0.72 - 0.5 * clamp(c.r + c.g + c.b - 0.5, 0, 1), roughness: 0.06, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -14 }), e = new THREE.Mesh(this.geo, m); e.position.set(p.x, p.y + 0.05 - h.timeOfImpact + 0.002 + this.L.length * 1e-5, p.z); e.rotation.y = rand(0, 6.28); e.scale.setScalar(0.04); e.renderOrder = 1; e.receiveShadow = true; g.scene.add(e); this.L.push({ e, m, to: clamp(size * 2.6, 0.3, 0.95), t: 0 }); while (this.L.length > (g.isMobile ? 12 : 30)) this.kill(0);
  }
  update(dt) { for (const o of this.L) if (o.t < 4) { o.t += dt; o.e.scale.setScalar(o.to * (1 - Math.exp(-o.t * 1.6))); } }
  kill(i) { const [o] = this.L.splice(i, 1); o.e.removeFromParent(); o.m.dispose(); }
  clean(b) { for (let i = this.L.length - 1; i >= 0; i--) { const p = this.L[i].e.position; if (!b || (p.x > b[0] && p.x < b[1] && p.z > b[4] && p.z < b[5])) this.kill(i); } }
}
