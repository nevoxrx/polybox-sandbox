// cabin.js - passengers inside aircraft: they come in through the open door, find their row, sit down, and get off again.
// They are the light figures of the airport crowd (crowd.js), drawn in the aircraft's own space.
import * as THREE from 'three';
import { clamp, rand, seededRandom } from './map.js';
import { Crowd } from './crowd.js';
import { crowdLook } from './outfits.js';
import { loadNPCLow } from './npcparts.js';
import { V } from './cars.js';

const UP = V(0, 1, 0), _m = new THREE.Matrix4(), _p = V(), _q = new THREE.Quaternion(), _s = V(1, 1, 1), _l = V(), _d = V(), pick = (L) => L[Math.floor(Math.random() * L.length)];
const FOLK = ['business', 'officeworker', 'student', 'grandpa', 'ct_commuter', 'ct_hijab', 'winter', 'ct_headphones', 'ct_college', 'cu_commuterf', 'ct_backcap', 'ct_polo', 'ct_denim', 'casual', 'hoodie', 'cw_sari2'], SOLO = [2, 5, 7, 10, 15, 18, 21, 24, 26, 29];
const TOPS = ['#b5342e', '#2f5f9e', '#e9e6df', '#2c2f36', '#3f7a4e', '#d8a53a', '#7a4a8c', '#c9703a', '#5e8fb0', '#8a8f96', '#a9c7a0', '#6b4b35'], LEGS = ['#2b3a55', '#23252b', '#5a5f66', '#8a7a5c', '#3d4f6e'], HEX = (c) => parseInt(c.slice(1), 16);
const FIT = 0.88, TOP = 1.505 * FIT, PLAIN = new Set(['casual', 'hoodie', 'student', 'winter', 'ct_headphones', 'ct_college', 'ct_backcap', 'ct_polo', 'ct_commuter', 'cu_commuterf', 'grandpa', 'random_man', 'random_woman']);

/** How far the skin of a fuselage is from the middle at one height and station: the inner face, or the outer one. 0 where there is none. */
export function skinX(M, sd, y, z, outer = false) {
  const P = M.at.position.array; let B = M.skinBins; if (!B) { B = M.skinBins = new Map(); const I = M.at.aInfo.array, ok = M.list.map((p) => /^(f\d|fus|body|nose|hull|tail|w0|lid|roof|win)/.test(p.name)); for (const [ix, n] of [[M.solid.array, M.solid.count], [M.glass.array, M.glass.count]]) for (let i = 0; i < n; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; if (!ok[I[ix[i] * 2 + 1]]) continue; const lo = Math.floor(Math.min(P[a + 2], P[b + 2], P[c + 2])), hi = Math.floor(Math.max(P[a + 2], P[b + 2], P[c + 2])); for (let k = lo; k <= hi; k++) { let L = B.get(k); if (!L) B.set(k, (L = [])); L.push(a, b, c); } } }
  let t = 0; const L = B.get(Math.floor(z)); if (!L) return 0; for (let i = 0; i < L.length; i += 3) { const a = L[i], b = L[i + 1], c = L[i + 2], ay = P[a + 1] - y, az = P[a + 2] - z, by = P[b + 1] - y, bz = P[b + 2] - z, cy = P[c + 1] - y, cz = P[c + 2] - z, u = by * cz - bz * cy, v = cy * az - cz * ay, w = ay * bz - az * by; if (!((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0))) continue; const s = u + v + w; if (Math.abs(s) < 1e-9) continue; const x = (P[a] * u + P[b] * v + P[c] * w) / s * sd; if (x > 0.35 && (!t || (outer ? x > t : x < t))) t = x; } return t;
}

export class Cabin {
  constructor(game) { this.g = game; this.kit = null; this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; game.scene.add(this.root); this.full = new Map(); }
  /** The figures, made when the first passengers are wanted. */
  async ready() { return (this.making ||= (async () => { if (!(await loadNPCLow())) return false; const K = new Crowd(this.g), ph = !!this.g.isMobile, list = [['cu_flight', 3], ...FOLK.slice(0, ph ? 8 : 16).map((i) => [i, 3]), ...SOLO.slice(0, ph ? 4 : 10).map((s) => [s % 2 ? 'random_man' : 'random_woman', s])]; K.looks = { all: [] }; K.all = 460; let k = 0; for (const [id, seed] of list) { const l = crowdLook(id, seed, id !== 'cu_flight'); if (l) { l.i = K.looks.all.length; K.looks.all.push(l); } if (++k % 2 === 0) await new Promise((r) => setTimeout(r)); } K.kit(); for (const l of K.looks.all) this.root.add(l.troop.mesh); this.root.add(K.far.mesh, K.faces.mesh); this.root.traverse((o) => { o.castShadow = false; }); this.kit = K; return true; })()); }

  /** Free cabin seats of an aircraft, or none for one that carries no passengers. */
  seats(c) { return c.isAir && !c.isPiece && !c.freight ? c.seats.filter((s) => s.cabin) : []; }
  /** Fits a cabin of people: anything with a door to walk in through and rows of seats. */
  carries(c) { return !!(c && c.rooms && c.rooms.length && this.seats(c).length >= 6); }
  doorOf(c, open = true) { let b = null, bz = -1e9; for (const r of c.rooms || []) for (const p of r.doors) { if (!/^dP/.test(p.name)) continue; if (open && !c.passable(p)) continue; const v = p.c[2] + (p.c[0] > 0 ? 3 : 0); if (v > bz) { bz = v; b = { p, r }; } } return b; }
  /** Fill it up to a share of the seats. now: they are in their places already. */
  async board(c, share = 1, now = false) {
    if (!this.carries(c)) return 0; if (!(await this.ready()) || !c.body.isValid() || c.isPiece || c.wreckT || !this.carries(c)) return 0; const A = this.full.get(c) || { S: [], t: 0, n: 0, fear: 0 }; this.full.set(c, A); const taken = new Set(A.S.map((s) => s.at)), free = this.seats(c).filter((s) => !s.who && !taken.has(s)), all = this.seats(c).length, want = Math.min(Math.round(all * share), this.g.isMobile ? 90 : 230) - A.S.filter((s) => s.st !== 'out').length, L = this.kit.looks.all, D = this.doorOf(c, !now) || this.doorOf(c, false), main = D ? D.r : c.rooms[0], step = D && this.landing(c, D); if (!A.S.length && c.rooms[0]) for (const z of [c.rooms[0].z1 - 1.2, c.rooms[0].z0 + 1.6]) if (L[0].id === 'cu_flight') A.S.push(this.person(c, null, { look: 0, st: 'crew', x: 0, y: c.rooms[0].y0, z, yaw: z > c.S.mid ? Math.PI : 0 }));
    for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; } const pace = clamp(want / 55, 0.6, 4); for (let i = 0; i < want && i < free.length; i++) { const s = this.person(c, free[i], {}); const deck = Math.abs(free[i].seat - 0.47 - main.y0) < 0.4; if (now || !deck || !step || !c.onG || !c.passable(D.p)) { s.st = now ? 'sit' : 'late'; s.wait = i / pace + rand(4, 9); this.take(s); } else { s.st = 'wait'; s.door = D.p; s.wait = i / pace + rand(0, 0.4); s.x = Math.sign(D.p.c[0]) * (D.r.hw + 0.35); s.y = D.r.y0; s.z = D.p.c[2]; s.way = [[this.aisle(c, D.p.c[2], free[i].eye.x), D.p.c[2]], [this.aisle(c, free[i].eye.z, free[i].eye.x), free[i].eye.z + 0.16], [free[i].eye.x, free[i].eye.z]]; s.yaw = s.x > 0 ? -Math.PI / 2 : Math.PI / 2; } A.S.push(s); } A.n = A.S.filter((s) => s.at).length; return Math.min(want, free.length);
  }
  person(c, at, o) { const K = this.kit, R = Math.random, l = o.look !== undefined ? K.looks.all[o.look] : K.looks.all[1 + Math.floor(R() * (K.looks.all.length - 1))], s = { at, car: c, look: l.i, r: R(), v: 0, yaw: 0, yawT: 0, P: new Float32Array(16), drop: 0.014, ph: R(), pose: 'stand', idle: 'stand', path: null, pi: 0, mix: 0, case: false, sat: false, side: R() < 0.5 ? 1 : -1, fear: 0, st: 'wait', x: 0, y: 0, z: 0, dye: PLAIN.has(l.id) ? [HEX(pick(TOPS)), R() < 0.6 ? HEX(pick(LEGS)) : -1] : null, ...o }; if (at) { const T = c.sec.map((q, i) => [q, i]).filter(([q]) => q.e.kind === 'tube' && at.eye.z >= q.e.lo[2] - 0.3 && at.eye.z <= q.e.hi[2] + 0.3); s.sec = T.length ? T[0][1] : c.root; } return s; }
  /** How far to the side somebody can sit before the head or an elbow goes through the wall (or how much too tall they are): from the skin of the fuselage beside this seat. */
  room(M, at) {
    if (at.base.wall) return at.base.wall; const sd = Math.sign(at.eye.x) || 1, y0 = at.seat - 0.47, hit = (y, z) => skinX(M, sd, y, z) || 9; let lim = 9;
    for (const z of [at.eye.z - 0.12, at.eye.z + 0.2]) lim = Math.min(lim, hit(y0 + TOP + 0.13, z) - 0.21, hit(y0 + TOP, z) - 0.21, hit(y0 + TOP - 0.28, z) - 0.21, hit(y0 + 0.93, z) - 0.3, hit(y0 + 0.66, z) - 0.31); return (at.base.wall = { x: Math.max(0.1, lim) });
  }
  take(s) { s.sat = true; s.v = 0; const w = s.car ? this.room(s.car.model, s.at).x : 9; s.x = clamp(s.at.eye.x, -w, w); s.y = s.at.seat - 0.47; s.z = s.at.eye.z + 0.02; s.yaw = s.at.yaw; s.pose = s.r < 0.28 ? 'sitphone' : s.r < 0.4 ? 'nap' : s.r < 0.6 ? 'sittalk' : 'sit'; s.way = null; }
  /** Across the cabin, where one can walk past the seats of this row. */
  aisle(c, z, x) { const M = c.model, C = (M.aisles ||= new Map()), k = Math.round(z * 2); let L = C.get(k); if (!L) { const X = this.seats(c).filter((s) => Math.abs(s.eye.z - z) < 1).map((s) => s.eye.x).sort((a, b) => a - b); L = []; for (let i = 1; i < X.length; i++) if (X[i] - X[i - 1] > 0.72) L.push((X[i] + X[i - 1]) / 2); if (!L.length) L.push(0); C.set(k, L); } return L.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a)); }
  leave(c, all = true) { const A = this.full.get(c); if (!A) return; const D = this.doorOf(c, true); if (!D) return; const L = A.S.filter((s) => s.at && s.st === 'sit').sort((a, b) => b.z - a.z), pace = clamp(L.length / 45, 0.7, 4); L.forEach((s, i) => { s.st = 'out'; s.door = D.p; s.wait = i / pace + 0.5; s.way = [[this.aisle(c, s.z, s.x), s.z + 0.16], [this.aisle(c, D.p.c[2], s.x), D.p.c[2]], [Math.sign(D.p.c[0]) * (D.r.hw + 0.5), D.p.c[2]]]; }); void all; }
  drop(c) { this.full.delete(c); if (this.now === c) { this.now = null; this.root.visible = false; } }
  clear() { this.full.clear(); this.now = null; this.root.visible = false; }
  count(c) { const A = this.full.get(c); return A ? A.S.filter((s) => s.at && s.st === 'sit').length : 0; }
  /** Heads down for a while. */
  scare(c, secs) { const A = this.full.get(c); if (A) A.fear = Math.max(A.fear, this.g.simTime + secs); }

  /** Is there something to stand on outside of this door: a bridge or a stair? */
  landing(c, D) { const g = this.g, w = c.world(V(Math.sign(D.p.c[0]) * (D.r.hw + 0.55), D.r.y0 + 0.7, D.p.c[2]), V()), h = g.world.castRay(new g.RAPIER.Ray({ x: w.x, y: w.y, z: w.z }, { x: 0, y: -1, z: 0 }), 1.5, true, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, c.body); return !!h; }
  /** Nobody walks through a shut door, and nobody is left hanging outside once the aircraft moves. */
  shut(c, s) { return !!s.door && !c.passable(s.door); }
  step(c, A, dt) {
    const far = !c.onG || Math.abs(c.v || 0) > 3;
    const t = this.g.simTime, up = c.R ? c.R[4] : 1, bad = t < A.fear || (c.R && !c.onG && (up < 0.5 || Math.abs(c.R[5]) > 0.42 || Math.abs((c.gload || 1) - 1) > 1.5)) || c.wreckT; let gone = 0;
    for (const s of A.S) {
      if (s.sec !== undefined && !c.sec[s.sec].on) { s.dead = true; gone++; if (gone <= (this.g.isMobile ? 1 : 3) && !(s.wait > 0 && s.st !== 'sit')) this.fall(c, s); continue; } if (s.door && s.way && s.at) { if (far) { s.st = 'sit'; s.wait = 0; s.door = null; this.take(s); continue; } if (this.shut(c, s) && (s.wait > 0 || Math.abs(s.x) > Math.abs(s.door.c[0]) - 0.6 || (s.st === 'out' && s.way.length < 2))) { if (Math.abs(s.x) > Math.abs(s.door.c[0]) - 0.6) s.x = Math.sign(s.x) * (Math.abs(s.door.c[0]) - 0.6); s.v = 0; s.pose = 'stand'; continue; } } if (s.wait > 0 && s.st !== 'sit') { s.wait -= dt; continue; } if (s.st === 'late') { s.st = 'sit'; continue; }
      if (s.st === 'crew') { s.pose = c.onG && !c.wreckT ? (s.r < 0.5 ? 'stand' : 'talk') : 'stand'; if (bad) s.pose = 'cower'; else if (!c.onG && c.rooms) { const r = c.rooms[0]; s.goT = (s.goT || rand(6, 14)) - dt; if (s.goT < 0) { s.goT = rand(12, 26); s.goal = rand(r.z0 + 1.6, r.z1 - 1.2); } if (s.goal !== undefined) { const d = s.goal - s.z; if (Math.abs(d) < 0.1) { s.v = 0; s.goal = undefined; } else { s.v = Math.min(0.75, Math.abs(d)); s.z += Math.sign(d) * s.v * dt; s.x += (this.aisle(c, s.z, s.x) - s.x) * Math.min(1, dt * 3); s.yawT = d > 0 ? 0 : Math.PI; } } } }
      else if (s.way) { if (s.sat) { s.sat = false; s.pose = 'stand'; } let [x, z] = s.way[0], dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d < 0.09) { s.way.shift(); if (!s.way.length) { if (s.st === 'out') s.dead = true; else { s.st = 'sit'; this.take(s); } continue; } if (s.st === 'wait' && s.way.length === 1) s.v = 0.4; } else { s.v = Math.min(s.way.length === 1 && s.st !== 'out' ? 0.5 : 1.15 + s.r * 0.25, s.v + dt * 3); s.x += dx / d * Math.min(d, s.v * dt); s.z += dz / d * Math.min(d, s.v * dt); s.yawT = Math.atan2(dx, dz); } }
      if (s.at && s.sat) { if (bad) { if (!s.was) { s.was = s.pose; s.pose = 'brace'; } } else if (s.was) { s.pose = s.was; s.was = null; } } else s.yaw += clamp(Math.atan2(Math.sin(s.yawT - s.yaw), Math.cos(s.yawT - s.yaw)), -dt * 7, dt * 7);
    } if (A.S.some((s) => s.dead)) { A.S = A.S.filter((s) => !s.dead); A.n = A.S.filter((s) => s.at).length; if (!A.S.some((s) => s.at)) { this.drop(c); } }
  }
  /** One of them falls out with the wreckage. */
  fall(c, s) { const g = this.g, ch = g.characters; if (ch.npcs.length > ch.maxNPCs - 2 || !c.body.isValid()) return; const l = this.kit.looks.all[s.look], w = c.world(V(s.x, s.y, s.z), V()), v = c.vel(w), n = ch.spawn(l.id, w, s.yaw, { seed: l.seed }); if (!n) return; n.toRagdoll('ram', { living: false }); if (n.ragdoll) for (const b of Object.values(n.ragdoll.parts)) if (b.body.isValid()) b.body.setLinvel({ x: v.x * 0.9 + rand(-5, 5), y: v.y + rand(-3, 4), z: v.z * 0.9 + rand(-5, 5) }, true); }

  /** A bullet through the cabin, before it meets anything solid: whoever it gets to first becomes a body, limp but alive. Returns how far that is, or 0. */
  shot(o, d, max) {
    const c = this.now, A = c && this.full.get(c); if (!A || !this.kit || !c.body.isValid()) return 0; c.prop.group.updateMatrixWorld(); const a = _l.copy(o).applyMatrix4(_m.copy(c.prop.group.matrixWorld).invert()), v = _d.copy(d).transformDirection(_m), h = v.x * v.x + v.z * v.z; if (h < 1e-6) return 0; let b = null, bd = Math.min(max, 60);
    for (const s of A.S) { if (s.dead || (s.wait > 0 && s.st !== 'out' && s.st !== 'sit')) continue; const x = s.x - a.x, z = s.z - a.z, t = (x * v.x + z * v.z) / h; if (t < 0 || t > bd || Math.hypot(v.x * t - x, v.z * t - z) > 0.3) continue; const y = a.y + v.y * t - s.y; if (y < 0 || y > (s.sat ? 1.34 : 1.86)) continue; bd = t; b = s; } if (!b) return 0;
    const g = this.g, l = this.kit.looks.all[b.look], w = c.world(V(b.x, b.sat ? b.y - 0.32 : b.y, b.z), V()), u = c.vel(w); A.S.splice(A.S.indexOf(b), 1); A.n = A.S.filter((s) => s.at).length; this.scare(c, 45); const n = b.sat ? g.characters.slump(l.id, w, c.yaw + b.yaw, { seed: l.seed }, { x: u.x, y: u.y, z: u.z }) : (g.characters.room(), g.characters.spawn(l.id, w, c.yaw + b.yaw, { seed: l.seed })); if (!n) return 0; n.stray = g.simTime; const W = g.world; if (W.propagateModifiedBodyPositionsToColliders) W.propagateModifiedBodyPositionsToColliders(); if (W.updateSceneQueries) W.updateSceneQueries(); return Math.max(0.01, bd - 0.75);
  }

  /** Once a frame: move them, and draw the cabin that is close enough to look into. */
  update(dt, cam) {
    const g = this.g; let best = null, bd = 75; for (const [c, A] of this.full) { if (!c.body.isValid() || c.isPiece || !g.vehicles.cars.list.includes(c)) { this.drop(c); continue; } if (dt > 1e-5) this.step(c, A, Math.min(dt, 0.1)); const p = c.prop.group.position, d = cam.position.distanceTo(p) - c.S.L * 0.5; if (d < bd && this.full.has(c)) { bd = d; best = c; } }
    this.now = best; this.root.visible = !!best; if (!best || !this.kit) return; const K = this.kit, A = this.full.get(best), G = best.prop.group; G.updateMatrixWorld(); this.root.matrix.copy(G.matrixWorld); this.root.matrixWorldNeedsUpdate = true; _l.copy(cam.position); G.worldToLocal(_l); cam.getWorldDirection(_d).transformDirection(_m.copy(G.matrixWorld).invert()); const R1 = g.isMobile ? 5 : 9, t = g.simTime, L = K.looks.all; this.fr = (this.fr || 0) + 1; let i0 = 0;
    for (const s of A.S) { i0++; if (s.wait > 0 && s.st !== 'out' && s.st !== 'sit') continue; const dx = s.x - _l.x, dy = s.y + 1 - _l.y, dz = s.z - _l.z, d = Math.hypot(dx, dy, dz); if (d > 1.6 && dx * _d.x + dy * _d.y + dz * _d.z < d * 0.2) continue; s.lag = Math.min(0.3, (s.lag || 0) + dt); if (d < 7 || (this.fr + i0) % 4 === 0) { this.pose(K, s, t, s.lag); s.lag = 0; } s.k = s.k === undefined ? (s.sat ? FIT : 1) : s.k + ((s.sat ? FIT : 1) - s.k) * Math.min(1, dt * 2); _m.compose(_p.set(s.x, s.y - s.drop * s.k, s.z), _q.setFromAxisAngle(UP, s.yaw), _s.setScalar(s.k)); const l = L[s.look], it = d < R1 ? l.troop.add(_m, s.P) : -1;
      if (it >= 0) { const Y = l.troop.more.dye.array; Y[it * 2] = s.dye ? s.dye[0] : -1; Y[it * 2 + 1] = s.dye ? s.dye[1] : -1; const f = K.faces.add(_m, s.P); if (f >= 0) K.faces.more.cell.array.set(l.cell, f * 2); } else { const i = K.far.add(_m, s.P); if (i >= 0) { const T = K.far.more.tone.array; T[i * 4] = s.dye ? s.dye[0] : l.tone[0]; T[i * 4 + 1] = s.dye && s.dye[1] >= 0 ? s.dye[1] : l.tone[1]; T[i * 4 + 2] = l.tone[2]; T[i * 4 + 3] = l.tone[3]; K.far.more.shoe.array[i] = l.tone[4]; } } }
    for (const l of L) l.troop.done(); K.far.done(); K.faces.done();
  }
  pose(K, s, t, dt) { if (s.pose !== 'brace') { K.pose(s, t, dt); return; } const P = s.P, k = Math.min(1, dt * 9), Q = [-1.33, 1.33, 0, -1.33, 1.33, 0, -2.3 + Math.sin(t * 12 + s.r * 9) * 0.03, -0.1, -1.5, -2.3 - Math.sin(t * 12 + s.r * 9) * 0.03, 0.1, -1.5, 0.62 + Math.sin(t * 11 + s.r * 5) * 0.02, 0, (s.r - 0.5) * 0.4, 0.35]; for (let i = 0; i < 16; i++) P[i] += (Q[i] - P[i]) * k; s.drop += (0.31 - s.drop) * k; }
}
void seededRandom;
