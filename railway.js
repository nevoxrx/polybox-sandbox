// railway.js - the railway itself: one big loop with four tracks, trains that run to a timetable, walking about inside
// them and on their roofs at any speed, doors, current collectors, sparks and what happens to whoever is in the way.
import * as THREE from 'three';
import { GROUP, igroups, clamp, rand, seededRandom } from './map.js';
import { loadTrains, train, trainMats, sheet, stock, piece, leaves } from './trains.js';
import { glow } from './perf.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), PI = Math.PI, near = (a, b, d) => (a < b ? Math.min(b, a + d) : Math.max(b, a - d)), step01 = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _s1 = V(1, 1, 1), _A = {}, _B = {}, _sp = new THREE.Sphere(), _fr = new THREE.Frustum();

/* ------------------------------------------- where the tracks run ------------------------------------------- */
export const HL = 2200, RAD = 1100, LOOP = 4 * HL + 2 * PI * RAD, DECK = 1.20, WIRE = 6.55, PLAT = 122;
/** The stations, by the distance along the line. */
export const STOPS = [{ name: 'Rail Central', s: 0 }, { name: 'Pine Halt', s: HL + PI * RAD + 1000 }, { name: 'Frostvik', s: HL + PI * RAD + 3400 }];
const LINE = [6.75, 2.25, -2.25, -6.75], YARD = [11.45, 6.95, -6.95, -11.45];
/** dir: which way the trains go; e: on which side the platform lies; no: its number. */
export const TRACKS = [{ dir: 1, e: 1, no: 1 }, { dir: 1, e: -1, no: 2 }, { dir: -1, e: 1, no: 3 }, { dir: -1, e: 0, no: 4 }];
/** Low places: from the middle to where the wire is low, how high it hangs there, and what the thing is. */
export const LOWS = [{ s: 1500, half: 8, y: 5.68, name: 'Low road bridge' }, { s: 3150, half: 95, y: 5.72, name: 'Snow gallery' }, { s: LOOP - 1380, half: 8, y: 5.68, name: 'Low road bridge' }, { s: HL + PI * RAD + 2200, half: 2, y: 5.68, name: 'Low footbridge' }];
export const lap = (s) => ((s % LOOP) + LOOP) % LOOP;
export const rel = (a, b) => { let d = (a - b) % LOOP; if (d > LOOP / 2) d -= LOOP; if (d < -LOOP / 2) d += LOOP; return d; };
/** The point s metres along the line and d metres to the right of its middle. */
export function at(s, d, o) {
  let q = lap(s + HL), x, z, hx, hz, k = 0; if (q < 2 * HL) { x = q - HL; z = 0; hx = 1; hz = 0; } else if ((q -= 2 * HL) < PI * RAD) { const a = q / RAD, c = Math.cos(a), n = Math.sin(a); x = HL + RAD * n; z = RAD * c - RAD; hx = c; hz = -n; k = 1; } else if ((q -= PI * RAD) < 2 * HL) { x = HL - q; z = -2 * RAD; hx = -1; hz = 0; } else { const a = (q - 2 * HL) / RAD, c = Math.cos(a), n = Math.sin(a); x = -HL - RAD * n; z = -RAD - RAD * c; hx = -c; hz = n; k = 1; }
  o.x = x - hz * d; o.z = z + hx * d; o.hx = hx; o.hz = hz; o.k = k; return o;
}
/** The other way round: how far along and how far to the side a place is. */
export function along(x, z, o = {}) {
  if (Math.abs(x) <= HL) { if (z > -RAD) { o.s = x; o.d = z; } else { o.s = HL + PI * RAD + HL - x; o.d = -(z + 2 * RAD); } } else if (x > 0) { const a = Math.atan2(x - HL, z + RAD); o.s = HL + clamp(a, 0, PI) * RAD; o.d = Math.hypot(x - HL, z + RAD) - RAD; } else { const a = Math.atan2(-(x + HL), -(z + RAD)); o.s = 3 * HL + PI * RAD + clamp(a, 0, PI) * RAD; o.d = Math.hypot(x + HL, z + RAD) - RAD; } o.s = lap(o.s); return o;
}
/** How much of a station there is at s: 1 between the platforms, 0 out on the line. */
export function yard(s) { let w = 0; for (const p of STOPS) w = Math.max(w, 1 - step01((Math.abs(rel(s, p.s)) - 190) / 230)); return w; }
export const lat = (k, s) => { const w = yard(s); return LINE[k] + (YARD[k] - LINE[k]) * w; };
/** Height of the contact wire over the rails. */
export function wireY(s) { let y = WIRE; for (const l of LOWS) { const d = Math.abs(rel(s, l.s)); if (d < l.half + 70) y = Math.min(y, l.y + (WIRE - l.y) * step01((d - l.half) / 70)); } return y; }

/* ------------------------------------------- what runs on them ------------------------------------------- */
const SETS = {
  sapsan: { name: 'Sapsan', cars: 'sap_head sap_panto sap_mid sap_mid sap_mid- sap_mid- sap_panto- sap_head-', vm: 71, a: 1.25, b: 1.05, up: [1, 6], cycle: 522, dwell: 36, horn: [370, 466], fancy: true },
  night: { name: 'Night Express', cars: 'loco coach coach coach coach coach coach', vm: 55, a: 0.95, b: 0.9, up: [0], upi: 0, cycle: 522, dwell: 30, horn: [311, 370] },
  emu: { name: 'Regio', cars: 'emu_head emu_panto emu_panto- emu_head-', vm: 41, a: 1.1, b: 1.0, up: [1], cycle: 639, dwell: 32, horn: [392, 494] },
  cargo: { name: 'Freight', cars: 'diesel flat_a tank tank hopper flat_b gond logs hopper flat_a gond tank logs', free: true, vm: 22, slow: 4.4, a: 0.28, b: 0.35, up: [], cycle: 930, horn: [277, 330] },
  grain: { name: 'Freight', cars: 'diesel hopper hopper flat_a gond logs logs flat_b tank hopper gond flat_a', free: true, vm: 22, slow: 4.4, a: 0.28, b: 0.35, up: [], cycle: 930, horn: [262, 311] },
  plough: { name: 'Snow plough', cars: 'plough diesel- gond', free: true, vm: 24, slow: 6, a: 0.4, b: 0.5, up: [], cycle: 930, horn: [294, 440] },
};
const RUNS = [['sapsan', 1, 0], ['night', 1, 1 / 3], ['sapsan', 1, 2 / 3], ['sapsan', 2, 1 / 6], ['sapsan', 2, 0.5], ['night', 2, 5 / 6], ['emu', 0, 0], ['emu', 0, 1 / 3], ['emu', 0, 2 / 3], ['cargo', 3, 0], ['plough', 3, 1 / 3], ['grain', 3, 2 / 3]];

/** When a train is where. Time 0 of a stopping train is its arrival at Rail Central. */
class Plan {
  constructor(K, k) {
    this.K = K; const dir = this.dir = TRACKS[k].dir; this.C = K.cycle; if (K.free) { this.table(K, dir); return; } const L = [], ord = dir > 0 ? [0, 1, 2] : [0, 2, 1]; let run = 0; const legs = ord.map((i, j) => { const n = ord[(j + 1) % 3], D = lap(dir * (STOPS[n].s - STOPS[i].s)); let v = K.vm; const need = v * v / 2 * (1 / K.a + 1 / K.b); if (need > D) v = Math.sqrt(2 * D / (1 / K.a + 1 / K.b)); const ta = v / K.a, tb = v / K.b, da = v * ta / 2, db = v * tb / 2, tc = (D - da - db) / v; run += ta + tb + tc; return { D, v, ta, tb, tc, da, db, T: ta + tb + tc }; }), rest = (this.C - run) / 3; let t = 0; ord.forEach((i, j) => { L.push({ t, T: rest, i, n: ord[(j + 1) % 3], s: STOPS[i].s, g: legs[j] }); t += rest + legs[j].T; }); this.L = L; this.rest = rest;
  }
  table(K, dir) {
    const h = 5, N = Math.round(LOOP / h), v = new Float32Array(N), T = this.T = new Float64Array(N + 1), slow = (s) => { const c = Math.abs(rel(s, 0)); return c < 210 ? K.slow : Math.min(...STOPS.slice(1).map((p) => Math.abs(rel(s, p.s)))) < 190 ? 12 : K.vm; }; for (let i = 0; i < N; i++) v[i] = slow(dir * i * h); for (let q = 0; q < 2; q++) { for (let i = 0; i < N; i++) v[(i + 1) % N] = Math.min(v[(i + 1) % N], Math.sqrt(v[i] ** 2 + 2 * K.a * h)); for (let i = N - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % N] ** 2 + 2 * K.b * h)); }
    for (let i = 0; i < N; i++) T[i + 1] = T[i] + 2 * h / (v[i] + v[(i + 1) % N]); const k = this.C / T[N]; for (let i = 0; i <= N; i++) T[i] *= k; this.h = h; this.N = N; this.vs = v; this.k = k;
  }
  at(t, o) {
    t = ((t % this.C) + this.C) % this.C; o.stop = -1; o.since = o.left = 0; if (this.T) { const T = this.T; let a = 0, b = this.N; while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; } const u = (t - T[a]) / (T[b] - T[a]), v0 = this.vs[a] / this.k, v1 = this.vs[b % this.N] / this.k; o.v = v0 + (v1 - v0) * u; o.s = lap(this.dir * (a + (v0 * u + (v1 - v0) * u * u / 2) * (T[b] - T[a]) / this.h) * this.h); o.next = 0; return o; }
    let l = this.L[2]; for (const q of this.L) if (t >= q.t) l = q; const u = t - l.t; if (u < l.T) { o.s = l.s; o.v = 0; o.stop = l.i; o.since = u; o.left = l.T - u; o.next = l.n; o.eta = l.T - u + l.g.T; return o; } const g = l.g, w = u - l.T; let x, v; if (w < g.ta) { v = this.K.a * w; x = v * w / 2; } else if (w < g.ta + g.tc) { v = g.v; x = g.da + g.v * (w - g.ta); } else { const r = g.T - w; v = this.K.b * r; x = g.D - v * r / 2; } o.s = lap(l.s + this.dir * x); o.v = v; o.next = l.n; o.eta = g.T - w; return o;
  }
  /** Seconds until it next stops at (or passes) station i. */
  until(i, t) { t = ((t % this.C) + this.C) % this.C; if (this.T) { const x = lap(this.dir * STOPS[i].s) / this.h, a = Math.min(this.N - 1, x | 0), q = this.T[a] + (this.T[a + 1] - this.T[a]) * (x - a); return (q - t + this.C) % this.C; } const l = this.L.find((q) => q.i === i); return t >= l.t && t < l.t + l.T ? 0 : (l.t - t + this.C) % this.C; }
}
const PLANS = new Map(), plan = (id, k) => { const q = id + k; if (!PLANS.has(q)) PLANS.set(q, new Plan(SETS[id], k)); return PLANS.get(q); };

class Train {
  constructor(R, i, [id, k, ph]) {
    this.R = R; this.i = i; this.id = id; this.k = k; this.K = SETS[id]; this.dir = TRACKS[k].dir; this.plan = plan(id, k); this.phase = ph * this.K.cycle; this.tau = 0; this.rate = 1; this.late = 0; this.hold = 0; this.stay = false; this.drive = null; this.o = {}; this.s = 0; this.v = 0; this.open = 0; this.dist = 0; this.no = `${['EVS2-0', 'EVS1-0', 'EVS2-1', 'EVS1-1', 'EVS2-2', 'NX ', 'R', 'R', 'R', 'C', 'S', 'C'][i]}${i + 2}`; const L = this.K.cars.split(' '); let len = 0;
    this.cars = L.map((q, j) => { const f = q.endsWith('-'), t = train(f ? q.slice(0, -1) : q), fr = f ? -t.z[0] : t.z[1], re = f ? -t.z[1] : t.z[0]; return { T: this, j, id: t.id, t, f, fr, re, x: 0, y: 0, z: 0, yaw: 0, m: null, seed: i * 31 + j * 7 }; }); this.cars.forEach((c, j) => { const n = this.cars[j + 1]; c.gap = n ? (c.t.gang ?? 0.3) + (n.t.gang ?? 0.3) + (c.id === 'loco' ? 0.45 : 0) : 0; len += c.fr - c.re + c.gap; }); this.len = len; let q = len / 2; for (const c of this.cars) { c.zc = q - c.fr; q = c.zc + c.re - c.gap; c.m = new THREE.Matrix4(); }
    this.arms = []; for (const j of this.K.up) { const c = this.cars[j]; const P = c.t.panto; if (P && P.length) this.arms.push({ c, z: P[id === 'night' ? 0 : P.length - 1][0], w: P[id === 'night' ? 0 : P.length - 1][1], h: 0, arc: 0, p: V() }); }
  }
  /** Which side the platform is on, as seen by the train: 1 left, -1 right. */
  get side() { return -TRACKS[this.k].e * this.dir; }
  see(t) { return this.plan.at(this.tau + (t || 0) * this.rate, _A.o ||= {}); }
  step(h, gap) {
    const o = this.plan.at(this.tau, this.o); let want = this.drive !== null ? this.drive : this.late > 0.4 ? (o.stop >= 0 && o.left > 9 ? 2.4 : 1.08) : 1; if (this.hold > 0) this.hold -= h; const brake = this.hold > 0 || this.stay || gap < o.v * o.v / 1.7 + 260; if (brake) want = 0; const v0 = o.v, k = v0 > 0.2 ? (want < this.rate ? (this.hold > 0 ? 2.4 : 1.1) : 0.9) / Math.max(v0, 3) : 3; this.rate = near(this.rate, want, k * h); this.tau += h * this.rate; this.late = Math.max(0, this.late + h * (1 - this.rate));
    this.plan.at(this.tau, o); this.s = o.s; this.v = o.v * this.rate; this.dist += this.v * h; const op = o.stop >= 0 && o.since > 1 && (o.left > 4 || (this.stay && this.open > 0.5)); this.open = near(this.open, op ? 1 : 0, h * 0.75); if (op !== this.was) { this.was = op; this.R.chime(this, op); }
  }
  /** Lay the cars on the track for a position of the middle of the train. */
  pose(s = this.s, only = -1) {
    const L = this.cars, dir = this.dir, k = this.k; for (let j = 0; j < L.length; j++) { if (only >= 0 && Math.abs(j - only) > 1) continue; const c = L[j], b = c.t.bogies[1], u = 1 + (at(s + dir * c.zc, 0, _A).k ? lat(k, s + dir * c.zc) / RAD : 0), s1 = s + dir * (c.zc + b) / u, s2 = s + dir * (c.zc - b) / u; at(s1, lat(k, s1), _A); at(s2, lat(k, s2), _B); c.x = (_A.x + _B.x) / 2; c.z = (_A.z + _B.z) / 2; c.yaw = Math.atan2(_A.x - _B.x, _A.z - _B.z); }
  }
  carAt(z) { const L = this.cars; for (let j = 0; j < L.length; j++) { const c = L[j]; if (z > c.zc + c.re - c.gap / 2) return j; } return L.length - 1; }
  /** From the train's own straight space (x to the left, z forward) into the world. Gives the heading there. */
  out(p, o) { const j = this.carAt(p.z), c = this.cars[j], put = (q, r) => { const s = Math.sin(q.yaw), k = Math.cos(q.yaw), z = p.z - q.zc; return r.set(q.x + p.x * k + z * s, p.y, q.z - p.x * s + z * k); }; put(c, o); let yaw = c.yaw; const e = p.z - (c.zc + c.re - c.gap / 2), f = c.zc + c.fr + (j ? this.cars[j - 1].gap / 2 : 0) - p.z, n = e < 0.5 && j < this.cars.length - 1 ? this.cars[j + 1] : f < 0.5 && j ? this.cars[j - 1] : null; if (n) { const w = 0.5 - Math.min(e, f); put(n, _c); o.lerp(_c, w); yaw += wrap(n.yaw - yaw) * w; } return yaw; }
  /** Back from the world, for one car. */
  into(c, p, o) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), x = p.x - c.x, z = p.z - c.z; return o.set(x * k - z * s, p.y, x * s + z * k + c.zc); }
}

/* ------------------------------------------- drawing ------------------------------------------- */
class Batch {
  constructor(R, geo, mat, cap, o = {}) { const m = this.m = new THREE.InstancedMesh(geo, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = !!o.cast; m.receiveShadow = o.recv !== false; m.userData.shared = true; m.count = 0; m.visible = false; if (o.order) m.renderOrder = o.order; this.cap = cap; this.n = this.c = this.all = this.cl = 0; R.root.add(m); (R.rows ||= []).push(this); }
  /** near: it reaches into the first metres before the eye, which are drawn in a pass of their own. Those stand at the front of the row. */
  add(M, near = true) { if (this.n >= this.cap) return; const A = this.m.instanceMatrix.array, i = this.n++; if (near && this.c < i) { A.copyWithin(i * 16, this.c * 16, this.c * 16 + 16); M.toArray(A, this.c * 16); } else M.toArray(A, i * 16); if (near) this.c++; }
  close(on) { const m = this.m; m.count = on ? this.cl : this.all; m.visible = m.count > 0; }
  done() { const m = this.m, n = this.n; m.visible = n > 0; m.count = this.all = n; this.cl = this.c; this.c = 0; if (n) { const I = m.instanceMatrix; I.clearUpdateRanges(); I.addUpdateRange(0, n * 16); I.needsUpdate = true; } this.n = 0; }
}
/** How high the roof is above the middle of the floor at z. */
function roofY(t, z) { const g = t.geo.p, P = g.attributes.position.array, I = g.index.array; let y = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, x0 = P[a] - 0.013, z0 = P[a + 2] - z, x1 = P[b] - 0.013, z1 = P[b + 2] - z, x2 = P[c] - 0.013, z2 = P[c + 2] - z, k = x0 * z1 - x1 * z0, l = x1 * z2 - x2 * z1, m = x2 * z0 - x0 * z2, s = k + l + m; if (Math.abs(s) < 1e-9 || !((k >= 0 && l >= 0 && m >= 0) || (k <= 0 && l <= 0 && m <= 0))) continue; y = Math.max(y, (P[a + 1] * l + P[b + 1] * m + P[c + 1] * k) / s); } return y; }

export class Railway {
  constructor(S) { this.S = S; this.g = S.g; this.t = 0; this.trains = []; this.on = null; this.p = V(); this.last = V(); this.sit = null; this.slots = new Map(); this.arcT = 0; this.where = null; this.ev = []; this.hitT = 0; }
  async load() { await loadTrains(); }
  async build(rest = async () => {}) {
    const g = this.g, ph = this.phone = !!g.isMobile, root = this.root = new THREE.Group(); root.name = 'trains'; g.map.land.add(root); this.near = ph ? 46 : 82; this.trains = RUNS.map((r, i) => new Train(this, i, r)); for (const T of this.trains) T.tau = T.phase - 15; const n = {}; for (const T of this.trains) for (const c of T.cars) n[c.id] = (n[c.id] || 0) + 1; const M = sheet(), gl = trainMats().g; this.B = {}; await rest();
    for (const id of Object.keys(n)) { const s = stock(id, ph), cap = Math.min(n[id], 26), few = Math.min(n[id], 12), t = train(id); this.B[id] = { o: new Batch(this, s.o, M, few, { cast: true }), g: s.g && new Batch(this, s.g, gl, few, { order: 4, recv: false }), f: new Batch(this, s.far, M, cap), s: s.s && new Batch(this, s.s, M, 3), t: s.t2 && new Batch(this, s.t2, M, few) }; if (t.doors) { const y = t.floor + 2.0; t.hatch = t.doors.map(([z]) => { const q = z - Math.sign(z) * 1.15; return [q, roofY(t, q), y]; }); } await rest(); }
    this.D = {}; for (const id of ['door_s', 'door_e', 'door_n']) { const s = piece(id); this.D[id] = { o: new Batch(this, s.o, M, 96, { cast: true }), g: new Batch(this, s.g, gl, 96, { order: 4, recv: false }) }; } this.G = {}; for (const id of ['bogie_p', 'bogie_t', 'bogie_f']) this.G[id] = new Batch(this, piece(id).o, M, 40, { cast: !ph }); this.G.axle = new Batch(this, piece('axle').o, M, 90); for (const id of ['panto_base', 'panto_lo', 'panto_up', 'panto_head']) this.G[id] = new Batch(this, piece(id).o, M, 12);
    { const L = [], put = (w, h, d, x, y, z, c) => { const q = new THREE.BoxGeometry(w, h, d).translate(x, y, z); const k = new THREE.Color(c), N = q.attributes.position.count; q.deleteAttribute('uv'); q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3).map((_, i) => [k.r, k.g, k.b][i % 3]), 3)); q.setAttribute('aRM', new THREE.BufferAttribute(new Uint8Array(N * 4).map((_, i) => [120, 110, 0, 255][i % 4]), 4, true)); L.push(q); }; put(0.72, 0.05, 0.72, 0, 0.02, 0, '#8d979e'); put(0.60, 0.05, 0.60, 0, 0.05, 0, '#d5a72a'); for (const s of [1, -1]) put(0.03, 0.05, 0.30, s * 0.14, 0.10, 0, '#23282c'); const P = [], N = [], C = [], A = [], I = []; let o = 0; for (const q of L) { P.push(...q.attributes.position.array); N.push(...q.attributes.normal.array); C.push(...q.attributes.color.array); A.push(...q.attributes.aRM.array); for (const i of q.index.array) I.push(i + o); o += q.attributes.position.count; } const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); h.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); h.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); h.setAttribute('aRM', new THREE.BufferAttribute(new Uint8Array(A), 4, true)); h.setIndex(I); this.hatch = new Batch(this, h, M, 24); }
    // the arc: a white-blue star that is there for a blink, and the light it throws
    { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), k = x.createRadialGradient(64, 64, 0, 64, 64, 64); k.addColorStop(0, 'rgba(255,255,255,1)'); k.addColorStop(0.12, 'rgba(214,232,255,.95)'); k.addColorStop(0.35, 'rgba(120,170,255,.38)'); k.addColorStop(1, 'rgba(80,120,255,0)'); x.fillStyle = k; x.fillRect(0, 0, 128, 128); x.globalCompositeOperation = 'lighter'; x.strokeStyle = 'rgba(200,225,255,.7)'; for (let i = 0; i < 9; i++) { const a = i * 0.698 + (i % 3) * 0.2, r = 30 + (i * 13) % 32; x.lineWidth = 1 + (i % 2); x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); x.stroke(); } const t = new THREE.CanvasTexture(c); this.star = Array.from({ length: 5 }, () => { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); e.visible = false; root.add(e); return e; }); this.lit = glow(g, '#9fc4ff', 0, 42, 1.6); root.add(this.lit); }
    this.t = 0; for (const T of this.trains) { T.step(0, 1e9); T.pose(); } this.sound = new RailSound(this);
  }
  gone() {
    if (this.on) this.drop(); for (const L of this.slots.values()) for (const e of L) { for (const c of [...e.cols, ...e.doors.map((d) => d.c)]) this.g.colliderInfo.delete(c.handle); if (e.b.isValid()) this.g.world.removeRigidBody(e.b); } this.slots.clear(); if (this.sound) this.sound.stop(); this.sound = null; if (this.world) { this.world.w.free(); this.world = null; } if (this.root) { this.root.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.isSprite) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); this.root.removeFromParent(); this.root = null; } this.trains = []; this.rows = []; this.lit = null;
  }

  /* ------ time ------ */
  /** One small step of the simulation: every train moves on, whoever stands in the way is hit. */
  step(h) {
    this.t += h; const P = this.g.player.position, L = this.trains; for (const T of L) { let gap = 1e9; for (const q of L) if (q !== T && q.k === T.k) { const d = lap(T.dir * (q.s - T.s)) - (q.len + T.len) / 2; if (d < gap) gap = d; } T.step(h, gap); } this.bt = (this.bt || 0) - h; const pick = this.bt <= 0; if (pick) this.bt = 0.12;
    for (const T of L) { at(T.s, lat(T.k, T.s), _A); T.far = Math.max(0, Math.hypot(_A.x - P.x, _A.z - P.z) - T.len / 2); if (T.far > 130) { if (T.solid) this.unload(T); continue; } T.pose(); if (pick) this.choose(T, P); if (T.solid) this.move(T); if (T.v > 2.2) this.strike(T, h); }
  }
  /** Everybody on a server keeps the host's time. */
  clock() { return this.trains.map((T) => [Math.round(T.tau % T.K.cycle * 100) / 100 + (T.tau % T.K.cycle < 0 ? T.K.cycle : 0), Math.round(T.late * 10) / 10]); }
  sync(L) { L.forEach((r, i) => { const T = this.trains[i]; if (!T || !r) return; const C = T.K.cycle; let d = (r[0] + 0.1 - T.tau) % C; if (d > C / 2) d -= C; if (d < -C / 2) d += C; T.tau += Math.abs(d) > 1.2 ? d : d * 0.5; T.late = r[1]; T.stay = false; T.drive = null; }); }
  /** Solid cars near the player: detailed ones where somebody can walk, a plain box for anything quick. */
  choose(T, P) { T.solid = false; for (const c of T.cars) { const d = Math.hypot(c.x - P.x, c.z - P.z) - 13, want = d < 34 ? (T.v < 9 || c.load > this.g.simTime || c.t.freight || (this.on && this.on.T === T) ? 'full' : 'box') : null; if (want !== (c.slot ? c.slot.kind : null)) { if (c.slot) this.park(c); if (want) this.take(c, want); } if (c.slot) T.solid = true; } }
  unload(T) { for (const c of T.cars) if (c.slot) this.park(c); T.solid = false; }
  park(c) { c.slot.b.setEnabled(false); c.slot.free = true; c.slot = null; }
  take(c, kind) {
    const k = c.id + kind, g = this.g, R = g.RAPIER; let L = this.slots.get(k); if (!L) this.slots.set(k, L = []); let e = L.find((q) => q.free); if (!e) { const b = g.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()), add = (d) => { const q = g.world.createCollider(d.setFriction(1).setCollisionGroups((1 << 16 | 0xffff) >>> 0), b); g.colliderInfo.set(q.handle, { type: 'static', surface: 'metal', train: true }); return q; }; e = { b, kind, cols: [], doors: [] }; const t = c.t; if (kind === 'box') { e.cols.push(add(R.ColliderDesc.cuboid(t.hw, (t.y1 - 0.45) / 2, (t.z[1] - t.z[0]) / 2 - (t.drive ? 1.4 : 0)).setTranslation(0, (t.y1 + 0.45) / 2, (t.z[0] + t.z[1]) / 2 - (t.drive ? 1.4 : 0)))); for (const q of t.col) if (q.h && q.h.length < 200 && t.drive) { const d = R.ColliderDesc.convexHull(new Float32Array(q.h)); if (d) e.cols.push(add(d)); } } else { for (const d of solids(R, t)) e.cols.push(add(d)); for (const [z, w] of t.doors || []) for (const s of [1, -1]) e.doors.push({ s, c: add(R.ColliderDesc.cuboid(0.05, 1.08, w / 2).setTranslation(s * (t.hw - 0.05), t.floor + 1.0, z)), on: true }); } L.push(e); }
    e.free = false; c.slot = e; e.b.setEnabled(true); this.set(c, true);
  }
  set(c, jump) { const y = c.yaw + (c.f ? PI : 0), q = { x: 0, y: Math.sin(y / 2), z: 0, w: Math.cos(y / 2) }, p = { x: c.x, y: 0, z: c.z }, b = c.slot.b; if (jump) { b.setTranslation(p, true); b.setRotation(q, true); } b.setNextKinematicTranslation(p); b.setNextKinematicRotation(q); }
  move(T) { for (const c of T.cars) if (c.slot) { this.set(c, false); for (const d of c.slot.doors) { const shut = !(T.open > 0.6 && (c.f ? -d.s : d.s) === T.side); if (shut !== d.on) { d.on = shut; d.c.setEnabled(shut); } } } }

  /* ------ people and things on the track ------ */
  strike(T, h) {
    const g = this.g, P = g.player, v = T.v, c0 = T.cars[0], nose = c0.zc + c0.fr + v * h + 0.25, tail = -T.len / 2; const hit = (p, tall = 1.6) => { let j = -1, bd = 400; for (let i = 0; i < T.cars.length; i++) { const c = T.cars[i], d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2; if (d < bd) { bd = d; j = i; } } if (j < 0) return null; const l = T.into(T.cars[j], p, _a); return Math.abs(l.x) < T.cars[j].t.hw + 0.12 && l.z < nose && l.z > tail && l.y + tall > 0.45 && l.y < 1.05 ? l : null; };
    const c = T.cars[0], sx = Math.sin(c.yaw), sz = Math.cos(c.yaw); if (T.far < 130) for (const n of g.characters.npcs) { if (!n.alive || n.seat || !n.body || !n.body.isValid() || n.ragdoll) continue; const t = n.body.translation(), l = hit(t); if (!l) continue; const s = Math.min(22, v), d = V(sx, 0.12, sz).normalize(), p = V(t.x, t.y + 0.9, t.z); g.characters.onBulletHit({ type: 'npc', npc: n, part: 'torso' }, { point: p, dir: d, normal: d.clone().negate(), impulse: 14 + s * 4, power: clamp(s / 9, 0.2, 1.3), damage: Math.max(4, (v - 1.5) * 11), blunt: true, byNPC: true, from: V(c.x, 1, c.z) }); if (n.alive) n.toRagdoll('ram', { living: v < 7 }); if (n.ragdoll) { const e = l.x > 0 ? 1 : -1; for (const b of Object.values(n.ragdoll.parts)) if (b.body.isValid()) b.body.setLinvel({ x: sx * v * rand(0.75, 1.05) + sz * e * rand(1, 4), y: rand(2, 4 + v * 0.10), z: sz * v * rand(0.75, 1.05) - sx * e * rand(1, 4) }, true); if (v > 24 && g.characters.gore && g.characters.gore.on) for (const q of ['shinL', 'foreArmR', 'shinR']) if (Math.random() < (v - 20) / 60) g.characters.gore.sever(n, q, rand(0, 99) | 0, V(sx * 4, 3, sz * 4)); } this.thud(p, v); }
    if (this.on || P.dead || P.fly || g.vehicles.driving) return; const l = hit(P.position); if (l && this.t > this.hitT) { this.hitT = this.t + 0.8; const e = l.x > 0 ? 1 : -1; P.velocity.set(sx * v * 0.8 + sz * e * 3, 4, sz * v * 0.8 - sx * e * 3); this.thud(P.position, v); P.hurt(v < 4 ? 18 : v * 9, V(P.position.x - sx * 2, 1, P.position.z - sz * 2), 'melee'); if (!P.dead) { P.position.x += sz * e * 0.3; P.position.z -= sx * e * 0.3; } g.shake && g.shake(1.6); return; }
    // the rush of air beside a fast train
    if (v > 22 && P.position.y > 0.5 && P.position.y < 4) { const j = T.cars.reduce((a, q) => ((q.x - P.position.x) ** 2 + (q.z - P.position.z) ** 2 < (a.x - P.position.x) ** 2 + (a.z - P.position.z) ** 2 ? q : a)), q = T.into(j, P.position, _a), d = Math.abs(q.x) - j.t.hw; if (d > 0 && d < 2.6 && q.z < nose && q.z > tail) { const f = (v / 71) ** 2 * (1 - d / 2.6) * h, e = Math.sign(q.x); P.velocity.x += (sx * 26 + sz * e * 9) * f; P.velocity.z += (sz * 26 - sx * e * 9) * f; if (g.shake && Math.random() < 0.2) g.shake(0.12 * f * 60); } }
  }
  thud(p, v) { const A = this.S.snd; A.noiseHit(p, 'lowpass', 260, 0.9, clamp(0.3 + v * 0.02, 0.3, 1), 0.22); A.noiseHit(p, 'bandpass', 900, 1.1, 0.35, 0.08); }

  /* ------ inside, on top, and in between ------ */
  /** A little world of its own for the train the player is on: everything stands still in there, whatever the speed. */
  room(T) {
    if (this.world && this.world.T === T) return this.world; if (this.world) this.world.w.free(); const R = this.g.RAPIER, w = new R.World({ x: 0, y: 0, z: 0 }), k = this.g.pCol.halfHeight(), cc = w.createCharacterController(0.02); cc.setUp({ x: 0, y: 1, z: 0 }); cc.enableAutostep(0.42, 0.16, true); cc.enableSnapToGround(0.3); cc.setMaxSlopeClimbAngle(54 * PI / 180); const me = w.createCollider(R.ColliderDesc.capsule(k, 0.30)); return (this.world = { T, w, cc, me, k, done: new Set(), doors: [], open: false });
  }
  /** The car the player is in and its neighbours are put in when they are needed. */
  furnish(j) {
    const W = this.world, T = W.T, R = this.g.RAPIER; let neu = false; for (let i = Math.max(0, j - 1); i <= Math.min(T.cars.length - 1, j + 1); i++) { if (W.done.has(i)) continue; W.done.add(i); neu = true; const c = T.cars[i], F = c.f ? PI : 0; for (const d of solids(R, c.t, F, c.zc)) W.w.createCollider(d); for (const [z, w] of c.t.doors || []) for (const s of [1, -1]) { const e = c.f ? -s : s, q = W.w.createCollider(R.ColliderDesc.cuboid(0.05, 1.08, w / 2).setTranslation(e * (c.t.hw - 0.05), c.t.floor + 1.0, c.zc + (c.f ? -z : z))); W.doors.push({ e, q, on: true }); } }
    const open = T.open > 0.6; if (open !== W.open || neu) { W.open = open; for (const d of W.doors) { const on = !(open && d.e === T.side); if (on !== d.on) { d.on = on; d.q.setEnabled(on); } } neu = true; } if (neu) W.w.step();
  }
  /** Is the player about to be on a train? Called while on foot in the open world. */
  tryBoard(v) {
    const g = this.g, P = g.player; if (P.fly || P.dead || this.on || this.t < (this.offT || 0)) return false; const p = P.position; for (const T of this.trains) { if (T.far > 16) continue; for (const c of T.cars) { const l = T.into(c, p, _a), z = l.z - c.zc; if (z > c.fr + 0.2 || z < c.re - c.gap / 2 - 0.1 || Math.abs(l.x) > c.t.hw + 0.06) continue; const top = p.y > c.t.y1 - 0.9, low = p.y > c.t.floor - 0.3; if (!top && !low) continue; if (top && p.y > c.t.top + 0.14 && !(v.y < 0 && p.y + v.y * 0.06 < c.t.top + 0.1)) continue; const s = Math.sin(c.yaw), k = Math.cos(c.yaw); _b.set(v.x - s * T.v, 0, v.z - k * T.v); const r = _b.length(); l.y = Math.max(l.y, c.t.floor + 0.01); this.board(T, l); if (r > 9 && T.v > 9) { P.hurt(Math.min(95, (r - 6) * 5), V(p.x + s, p.y, p.z + k), 'melee'); g.shake && g.shake(1.2); this.slip = Math.min(14, r * 0.5); } return true; } } return false;
  }
  board(T, l) {
    const g = this.g, P = g.player; this.on = { T }; this.p.copy(l); const j = T.carAt(l.z), c = T.cars[j]; this.yaw = c.yaw; const s = Math.sin(c.yaw), k = Math.cos(c.yaw); P.velocity.x -= s * T.v; P.velocity.z -= k * T.v; const q = Math.hypot(P.velocity.x, P.velocity.z); if (q > 7) { P.velocity.x *= 7 / q; P.velocity.z *= 7 / q; } g.pCol.setCollisionGroups(igroups(GROUP.PLAYER, GROUP.RAGDOLL)); this.room(T); this.furnish(j); this.last.copy(P.position); this.car = c; this.since = this.t; this.tell(T, c);
  }
  tell(T) { this.ev.push(['board', T]); }
  /** Off the train. at: where to, or nothing to stay where the train has taken you. */
  drop(fall = false) {
    const g = this.g, P = g.player, T = this.on && this.on.T; if (!T) return; const c = this.car; this.on = null; this.sit = null; this.where = null; P.low = 0; this.offT = this.t + (fall ? 0.7 : 0.12); g.pCol.setCollisionGroups(P.fly ? 0 : P.dead ? igroups(GROUP.PLAYER, GROUP.STATIC) : igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP)); if (c) { P.velocity.x += Math.sin(c.yaw) * T.v; P.velocity.z += Math.cos(c.yaw) * T.v; } if (fall && T.v > 4) this.fell = { v: T.v, t: this.t, y: P.position.y }; this.ev.push(['off', T]);
  }
  /** One frame on foot in the train's own space. */
  walk(dt, v, input) {
    const g = this.g, P = g.player, T = this.on.T, l = this.p, W = this.world; if (P.dead || P.fly || P.position.distanceToSquared(this.last) > 9) { this.drop(); return null; } const o = T.see(dt * (g.timeScale ?? 1)), j0 = T.carAt(l.z); T.pose(o.s, j0); this.car = T.cars[j0]; const y0 = T.out(l, _b), dy = wrap(y0 - this.yaw); this.yaw = y0; P.yaw += dy; { const s = Math.sin(dy), c = Math.cos(dy), x = v.x; v.x = x * c + v.z * s; v.z = v.z * c - x * s; }
    const c = this.car, t = c.t, k = c.f ? -1 : 1, was = _a.copy(l).clone(), out = l.y > t.y1 - 0.75 || t.open || t.freight; this.where = out ? 'roof' : 'in'; P.low = 0; const s = Math.sin(y0), q = Math.cos(y0); let mv; this.furnish(j0);
    if (this.sit) { if (Math.hypot(v.x, v.z) > 2.2 && !this.sit.drive && this.t - this.sit.t > 0.5) this.stand(); else { v.x = v.z = v.y = 0; l.set(this.sit.x, t.floor, this.sit.z); P.grounded = true; P.low = this.sit.low; } }
    if (!this.sit) {
      let dx = v.x * q - v.z * s, dz = v.x * s + v.z * q; if (out) { const low = P.crouch ? 0.12 : 1, shel = t.open && l.y < t.top - 0.6 ? 0.12 : 1, u = T.v; const f = clamp((u - 24) / 47, 0, 1.1); dz -= (f ** 1.35 * 4.9 * low * (P.grounded ? 1 : 2.3)) * shel; if (at(T.s + T.dir * l.z, 0, _A).k) dx += T.dir * TRACKS[T.k].dir * (u * u / RAD) * 0.10 * low * shel; } if (this.slip > 0.1) { dz -= this.slip; this.slip *= Math.exp(-dt * 2.6); }
      const h = g.pCol.halfHeight(); if (h !== W.k) { W.k = h; W.me.setHalfHeight(h); } const mid = P.crouch ? 0.59 : 0.92; W.me.setTranslation({ x: l.x, y: l.y + mid, z: l.z }); const want = { x: dx * dt, y: v.y * dt, z: dz * dt }; W.cc.computeColliderMovement(W.me, want, this.g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS); const m = W.cc.computedMovement(), wg = P.grounded; P.grounded = W.cc.computedGrounded(); input.landed = 0; if (P.grounded) { if (!wg && v.y < -2.5) { input.landed = Math.min(1.5, -v.y / 8); P.knee.v += 1.1 + input.landed * 2.6; P.landT = 0; g.audio.footstep(0.5 + input.landed * 0.4, false); } if (v.y < 0) v.y = 0; } if (want.y > 0 && m.y < want.y * 0.5) v.y = Math.min(v.y, 0); l.x += m.x; l.y += m.y; l.z += m.z;
    }
    this.yaw = T.out(l, P.position); mv = { x: (l.x - was.x) * q + (l.z - was.z) * s, y: l.y - was.y, z: (l.z - was.z) * q - (l.x - was.x) * s }; if (out) this.danger(T, c, l, was, dt); if (!this.on) return mv; this.last.copy(P.position); void k;
    // through a door onto the platform, over the edge, or down between the wheels
    const e = Math.abs(l.x) - c.t.hw; if ((out && l.y < c.t.y1 - 0.2 && e > (t.freight ? 0.26 : 0.34)) || e > 0.95 || l.y < 0.2 || l.z > T.len / 2 + 0.4 || l.z < -T.len / 2 - 0.4) this.drop(true); else if (!out && e > 0.10) this.drop(); return mv;
  }
  stand() { const s = this.sit; if (!s) return; this.sit = null; if (s.drive) { s.T.drive = null; this.p.z -= s.k * 0.9; this.p.x *= 0.4; } this.g.player.low = 0; this.p.y = this.car.t.floor + 0.02; if (s.out) { this.p.x = s.out[0]; this.p.z = s.out[1]; } }
  /** What waits for people on roofs: the wire, the raised collector and everything built low over the line. */
  danger(T, c, l, was, dt) {
    const g = this.g, P = g.player, S = T.s + T.dir * l.z, w = wireY(S), head = l.y + (P.crouch ? 1.12 : 1.74); this.low = null; for (const L of LOWS) { const d = T.dir * rel(L.s, S) - L.half; if (d > 0 && d < Math.max(60, T.v * 6)) this.low = { d, name: L.name, t: d / Math.max(1, T.v) }; if (Math.abs(rel(S, L.s)) < L.half + 1.5 && head > L.y - 0.02 && l.y > 2) { if (T.v > 2.5) this.blow(T, L.name); else this.zap(T, w); return; } }
    if (l.y < 2.2 && !c.t.open) return; if (head > w - 0.04 && Math.abs(l.x) < 0.75) { this.zap(T, w); return; } for (const a of T.arms) if (a.c === c || Math.abs(a.c.j - c.j) < 2) { const z = a.c.zc + (a.c.f ? -a.z : a.z); if (Math.abs(l.z - z) < 1.05 && Math.abs(l.x) < 0.85 && l.y > c.t.y1 - 0.4) { this.zap(T, l.y + 0.8); return; } }
    if (this.slip === undefined) this.slip = 0; void was; void dt;
  }
  blow(T, name) { const g = this.g, P = g.player; if (this.t < this.hitT) return; this.hitT = this.t + 1; this.S.snd.noiseHit(P.position, 'lowpass', 340, 1, 0.9, 0.25); g.shake && g.shake(2.2); this.p.y += 0.05; this.slip = Math.min(18, 4 + T.v * 0.5); P.velocity.y = 1.5; P.hurt(12 + T.v * 7, V(P.position.x + Math.sin(this.yaw) * 2, P.position.y, P.position.z + Math.cos(this.yaw) * 2), 'melee'); this.ev.push(['blow', T, name]); if (P.dead) this.drop(true); }
  zap(T, y) { const g = this.g, P = g.player; if (this.t < this.hitT) return; this.hitT = this.t + 1.2; const p = V(P.position.x, y, P.position.z); this.arc(p, 2.2, T, true); P.velocity.y = 2; this.slip = 5; g.shake && g.shake(1.8); P.hurt(78, V(p.x + rand(-1, 1), p.y, p.z + rand(-1, 1)), 'burn'); this.S.snd.noiseHit(p, 'highpass', 2600, 0.8, 0.9, 0.35); this.S.snd.tone(p, 'sawtooth', 100, 90, 0.5, 0.4); this.ev.push(['zap', T]); if (P.dead) this.drop(true); }
  /** Whoever went over the side at speed finds out how hard the ground is. */
  landing() { const f = this.fell, P = this.g.player; if (!f) return; if (P.dead || this.on) { this.fell = null; return; } if (P.grounded || this.t - f.t > 2.5) { this.fell = null; const d = (f.v - 3) * 6.5 + Math.max(0, f.y - P.position.y - 2.5) * 4; if (d > 2) { P.hurt(d, V(P.position.x + rand(-1, 1), P.position.y + 1, P.position.z + rand(-1, 1)), 'melee'); this.g.shake && this.g.shake(Math.min(2.5, f.v * 0.08)); this.S.snd.noiseHit(P.position, 'lowpass', 420, 0.8, 0.7, 0.25); } } }

  /* ------ things to press ------ */
  look(o, d) {
    const g = this.g; if (g.player.fly) return null; if (this.on) {
      const T = this.on.T, c = this.car, t = c.t, l = this.p, k = c.f ? -1 : 1, x = l.x * k, z = (l.z - c.zc) * k; if (this.sit) return { text: this.sit.drive ? 'Leave the controls' : 'Stand up', act: () => this.stand() }; const dl = _a.set(d.x * Math.cos(c.yaw) - d.z * Math.sin(c.yaw), d.y, d.x * Math.sin(c.yaw) + d.z * Math.cos(c.yaw)), dx = dl.x * k, dz = dl.z * k;
      if (this.where === 'in') {
        if (t.drive && Math.hypot(x - t.drive[0], z - t.drive[1]) < 1.35 && T.k !== undefined) return { text: g.net.on ? `Sit in the driver's seat` : `Drive the ${T.K.name}`, act: () => { this.sit = { T, k, x: t.drive[0] * k, z: c.zc + t.drive[1] * k, low: 0.30, drive: !g.net.on, t: this.t }; if (!g.net.on) { T.drive = T.rate; this.ev.push(['drive', T]); } g.player.yaw = this.yaw + PI + (c.f ? PI : 0); } };
        let b = null, bd = 1.05; for (const [sx, sz, a] of this.places(t)) { const q = Math.hypot(sx - x, sz - z); if (q < bd && ((sx - x) * dx + (sz - z) * dz > -0.15 * q || q < 0.3) && !this.taken(c, sx, sz)) { bd = q; b = [sx, sz, a]; } } if (b && dl.y < 0.35) return { text: 'Sit down', act: () => { this.sit = { T, k, x: b[0] * k, z: c.zc + b[1] * k, low: 0.42, t: this.t, out: [l.x, l.z] }; g.player.yaw = this.yaw + PI + (c.f ? PI : 0) + b[2]; } };
        for (const [hz, hy] of t.hatch || []) if (Math.abs(z - hz) < 0.85 && Math.abs(x) < 0.8 && dl.y > -0.75) return { text: 'Climb out onto the roof', act: () => { this.p.set(0, hy + 0.12, c.zc + (hz - Math.sign(hz) * 0.1) * k); g.player.velocity.set(0, 0, 0); this.climb(); } };
        if (t.doors && !g.net.on && Math.abs(z) > Math.abs(t.z[0]) - 1.0 && T.v > 3) return { text: 'Pull the emergency brake', act: () => { T.hold = Math.max(T.hold, 14 + T.v / 2.4); this.ev.push(['brake', T]); this.S.snd.noiseHit(g.player.position, 'highpass', 1800, 0.8, 0.5, 1.6, { sweep: 0.4 }); } }; return null;
      }
      for (const [hz, hy] of t.hatch || []) if (Math.abs(z - hz) < 0.95 && Math.abs(x) < 0.95 && dl.y < 0.2) return { text: 'Climb down into the train', act: () => { this.p.set(0, t.floor + 0.03, c.zc + hz * k); g.player.velocity.set(0, 0, 0); this.climb(); void hy; } };
      for (const [lx, lz] of t.ladder || []) if (T.v < 4 && Math.abs(z - lz) < 1 && Math.sign(x || 1) === Math.sign(lx) && Math.abs(x) > 0.4) return { text: 'Climb down', act: () => { this.p.set((Math.abs(lx) + 0.5) * Math.sign(lx) * k, 0.6, l.z); T.out(this.p, g.player.position); g.player.velocity.set(0, 0, 0); this.last.copy(g.player.position); this.drop(); this.offT = this.t + 1; } }; return null;
    }
    const p = g.player.position; for (const T of this.trains) { if (T.far > 6 || T.v > 6.5) continue; for (const c of T.cars) { const l = T.into(c, p, _a), k = c.f ? -1 : 1, x = l.x * k, z = (l.z - c.zc) * k, t = c.t, e = Math.abs(x) - t.hw; if (e < -0.1 || e > 1.35 || p.y > t.y1 - 0.8) continue; const up = (X, Y, Z, text) => ({ text, act: () => { const q = V(X * k, Y, c.zc + Z * k); this.board(T, q); this.p.copy(q); T.out(q, g.player.position); this.last.copy(g.player.position); g.player.velocity.set(0, 0, 0); this.climb(); } });
      if (t.ladder && !t.doors) { for (const [lx, lz] of t.ladder) if (Math.abs(z - lz) < 1.25 && Math.sign(x) === Math.sign(lx)) return up(Math.sign(lx) * (t.open ? 0.9 : 0.75), t.open && t.inside ? t.floor + 0.05 : t.top + 0.06, clamp(lz, t.z[0] + 0.8, t.z[1] - 0.8), t.open && t.inside ? 'Climb into the wagon' : `Climb onto the ${t.id === 'plough' ? 'snow plough' : 'wagon'}`); } else if (t.freight) { if (Math.abs(z) < Math.abs(t.z[0]) && p.y < t.floor) return up(Math.sign(x) * (t.hw - 0.35), t.floor + 0.06, clamp(z, t.z[0] + 0.7, t.z[1] - 0.7), 'Climb aboard'); }
      else { const end = Math.min(Math.abs(z - t.z[0]), Math.abs(z - t.z[1])); if (end < 1.15 && !(t.drive && z > 0)) { const Z = z < 0 ? t.z[0] + 0.7 : t.z[1] - 0.7; return up(Math.sign(x) * 0.62, t.y1 + 0.10, Z, 'Climb onto the roof'); } } } } return null;
  }
  places(t) { return t._pl ||= t.sits ? t.sits.map(([x, z, a]) => [x, z, a]) : (t.seats || []).flatMap(([x, z, a]) => [[x + 0.245 * Math.cos(a), z - 0.245 * Math.sin(a), a], [x - 0.245 * Math.cos(a), z + 0.245 * Math.sin(a), a]]); }
  taken(c, x, z) { return !!(this.folk && this.folk.sits(c, x, z)); }
  climb() { this.S.snd.noiseHit(this.g.player.position, 'bandpass', 700, 1.4, 0.35, 0.09); this.S.snd.noiseHit(this.g.player.position, 'bandpass', 480, 1.6, 0.3, 0.12, { delay: 0.18 }); }
  /** The hands on the controls: forward and back change how fast the train goes, compared with its timetable. */
  steer(mx, my, dt) { const s = this.sit; if (!s || !s.drive) return false; const T = s.T; T.drive = clamp((T.drive ?? 1) + my * dt * 0.35, 0, 1.12); return true; }

  /* ------ sparks ------ */
  arc(p, k = 1, T = null, big = false) {
    const g = this.g, c = g.camera.position, d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z); if (d > 420) return; const e = this.star.find((q) => !q.visible) || this.star[0]; e.position.copy(p); e.scale.setScalar(rand(1.4, 2.6) * k * (1 + d * 0.006)); e.material.rotation = rand(0, 6.28); e.material.opacity = 1; e.visible = true; e.userData.t = rand(0.05, 0.12); if (d < 140 || big) { this.lit.position.set(p.x, p.y - 0.4, p.z); this.lit.color.set('#a9c8ff'); this.lit.intensity = 260 * k; }
    if (d < 170) { const n = Math.round((g.isMobile ? 9 : 20) * k * (d > 80 ? 0.5 : 1)), c0 = T && T.cars[0], vx = T ? Math.sin(c0.yaw) * T.v : 0, vz = T ? Math.cos(c0.yaw) * T.v : 0; for (let i = 0; i < n; i++) { const hot = Math.random(); g.fx.sparks.spawn({ x: p.x + rand(-0.2, 0.2), y: p.y, z: p.z + rand(-0.2, 0.2), vx: vx * rand(0.25, 0.7) + rand(-3.2, 3.2), vy: rand(-1.5, 3.5), vz: vz * rand(0.25, 0.7) + rand(-3.2, 3.2), life: rand(0.25, 1.0), color: hot > 0.6 ? [0.75, 0.88, 1] : [1, rand(0.62, 0.86), 0.42], grav: 9.8, drag: 0.8, stretch: 0.03, maxLen: 0.55 }); } }
    if (d < 130) { const A = this.S.snd; A.noiseHit(p, 'highpass', rand(2400, 4200), 0.9, clamp(0.5 * k, 0.1, 0.8), rand(0.05, 0.16)); if (Math.random() < 0.5) A.noiseHit(p, 'bandpass', rand(900, 1700), 2.5, 0.3 * k, rand(0.06, 0.2), { delay: 0.03 }); }
  }
  arms(T, dt) {
    for (const a of T.arms) { const c = a.c, k = c.f ? -1 : 1, z = a.z * k, s = Math.sin(c.yaw), q = Math.cos(c.yaw), S = T.s + T.dir * (c.zc + z), y0 = c.t.y1 - (c.id === 'loco' ? 0.10 : 0.02), w = wireY(S) + (T.v > 1 ? Math.sin(this.t * 9 + c.j) * 0.012 : 0); a.p.set(c.x + z * s, w, c.z + z * q); a.y0 = y0; a.up = w - 0.05; const rail = Math.floor(lap(S) / 50); if (rail !== a.r) { a.r = rail; if (T.v > 6 && Math.random() < 0.62) a.arc = rand(0.02, 0.10); } a.t = (a.t ?? rand(0, 1)) - dt * clamp(T.v / 16, 0, 1.6); if (T.v > 3 && T.v < 20 && T.o.stop < 0) a.t -= dt * 0.9; if (a.t < 0) { a.t = rand(0.35, 2.1); a.arc = rand(0.03, 0.24); } if (a.arc > 0) { a.arc -= dt; a.n = (a.n || 0) - dt; if (a.n <= 0) { a.n = rand(0.03, 0.07); this.arc(a.p, rand(0.55, 1.15), T); this.arcs = (this.arcs || 0) + 1; } } }
  }

  /* ------ every drawn frame ------ */
  frame(dt, cam) {
    const g = this.g, e = cam.position, B = this.B, ph = this.phone, zoom = clamp(cam.projectionMatrix.elements[5] / 1.3, 1, 5), RN = this.near * Math.min(zoom, 2.4), lim = Math.min(cam.far, 1250); this.landing(); _fr.setFromProjectionMatrix(_n.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const cand = []; this.seen = []; const smoke = g.fx.smoke;
    for (const T of this.trains) {
      at(T.s, lat(T.k, T.s), _A); const far = Math.hypot(_A.x - e.x, _A.z - e.z) - T.len / 2; if (far > lim) { T.shown = false; continue; } T.shown = true; T.pose(); this.seen.push(T); const turn = T.dist / 0.46;
      for (const c of T.cars) {
        const d = Math.hypot(c.x - e.x, c.z - e.z), yaw = c.yaw + (c.f ? PI : 0); c.d = d; c.near = false; _sp.center.set(c.x, 2.2, c.z); _sp.radius = 14; const vis = _fr.intersectsSphere(_sp); if (!vis && d > (ph ? 26 : 48)) continue; if (d > lim) continue; const M = c.m.compose(_a.set(c.x, 0, c.z), _q.setFromAxisAngle(UP, yaw), _s1), b = B[c.id]; if (d - 12 > RN) { b.f.add(M, d < 38); continue; } const nr = d < 38; c.near = true; b.o.add(M, nr); if (b.g) b.g.add(M, nr); if (b.s) cand.push(c);
        const t = c.t; if (t.door) { const D = this.D[t.door], side = T.side * (c.f ? -1 : 1); for (const [z, s, way, w] of leaves(t)) { const k = s === side ? T.open : 0, o = Math.min(1, k * 5) * 0.065, sl = Math.max(0, (k - 0.15) / 0.85) * (w + 0.03) * way; _m.makeRotationY(s > 0 ? 0 : PI).setPosition(s * o, 0, z + sl); _m.premultiply(M); D.o.add(_m, nr); D.g.add(_m, nr); } }
        for (const z of t.bogies || []) { const id = t.bog || (c.id.startsWith('sap_mid') || c.id === 'emu_panto' ? 'bogie_t' : 'bogie_p'); _m.makeTranslation(0, 0, z).premultiply(M); this.G[id].add(_m, nr); if (d < (ph ? 34 : 60)) { const wb = train(id).wb; for (const q of [1, -1]) { _m.makeRotationX(turn * (c.f ? -1 : 1)).setPosition(0, 0.46, z + q * wb / 2).premultiply(M); this.G.axle.add(_m, nr); } } } if (t.hatch && d < 40) for (const [z, y] of t.hatch) { _m.makeTranslation(0, y, z).premultiply(M); this.hatch.add(_m, nr); }
        if (c.t.smoke && T.v > 0.2 && dt > 0 && far < 160 && Math.random() < dt * 14) { const [x, y, z] = c.t.smoke; _b.set(x, y, z).applyMatrix4(M); smoke.spawn({ x: _b.x, y: _b.y, z: _b.z, vx: Math.sin(c.yaw) * T.v * 0.5 + rand(-0.3, 0.3), vy: rand(1.8, 3.2), vz: Math.cos(c.yaw) * T.v * 0.5 + rand(-0.3, 0.3), life: rand(1.6, 3), s0: 0.35, s1: rand(1.8, 3), a0: 0.30, a1: 0, color: [0.22, 0.22, 0.23], drag: 0.5, grav: -0.3, rotV: rand(-0.5, 0.5) }); }
      }
      if (far < 330) { if (dt > 0) this.arms(T, dt); for (const a of T.arms) { if (a.c.d > 330 || a.up === undefined) continue; const c = a.c, M = c.m.compose(_a.set(c.x, 0, c.z), _q.setFromAxisAngle(UP, c.yaw + (c.f ? PI : 0)), _s1), y = a.y0, h = clamp(a.up - y - 0.33, 0.2, 3.1), l1 = 1.55, l2 = 1.70, D = Math.min(l1 + l2 - 0.02, Math.hypot(h, 0.12)), ph1 = Math.acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1)), t0 = Math.atan2(h, 0.12), w = a.w; const an = Math.min(1.5, t0 - ph1 * 0 - (PI / 2 - Math.asin(clamp(D / (l1 + l2), 0, 1))) * 1.0), ky = Math.sin(an) * l1, kz = -Math.cos(an) * l1; const by = _n.makeRotationY(w > 0 ? 0 : PI).setPosition(0, y, a.z).premultiply(M).clone(); this.G.panto_base.add(by, a.c.d < 38); _m.makeRotationX(an).setPosition(0, 0.33, 0.55).premultiply(by); this.G.panto_lo.add(_m, a.c.d < 38); const uy = h - ky, uz = Math.sqrt(Math.max(0.01, l2 * l2 - uy * uy)), b2 = Math.atan2(uy, uz); _m.makeRotationX(-b2).setPosition(0, 0.33 + ky, 0.55 + kz).premultiply(by); this.G.panto_up.add(_m, a.c.d < 38); _m.makeTranslation(0, 0.33 + ky + uy, 0.55 + kz + uz).premultiply(by); this.G.panto_head.add(_m, a.c.d < 38); a.p.set(0, 0.36 + ky + uy, 0.55 + kz + uz).applyMatrix4(by); } }
      if (dt > 0 && far < 140 && T.v > 14) this.dust(T, dt, e);
    }
    cand.sort((a, b) => a.d - b.d).forEach((c, i) => (i < (ph ? 1 : 3) && c.d < (ph ? 17 : 32) ? B[c.id].s : B[c.id].t).add(c.m, c.d < 38)); for (const b of Object.values(B)) for (const q of Object.values(b)) if (q) q.done(); for (const b of Object.values(this.D)) { b.o.done(); b.g.done(); } for (const b of Object.values(this.G)) b.done(); this.hatch.done();
    for (const s of this.star) if (s.visible) { s.userData.t -= dt; s.material.opacity = s.userData.t > 0.02 ? 1 : 0.5; if (s.userData.t <= 0) s.visible = false; } if (this.lit.intensity > 0) { this.lit.intensity *= Math.exp(-dt * 26); if (this.lit.intensity < 1) this.lit.intensity = 0; } if (this.sound) this.sound.frame(dt, cam);
  }
  /** The first metres before the eye are drawn separately: only what reaches into them takes part. */
  close(on) { for (const b of this.rows || []) b.close(on); }
  /** Loose snow whirled up along the wheels and behind the last car. */
  dust(T, dt, e) {
    const f = clamp((T.v - 12) / 50, 0.1, 1), n = dt * (this.phone ? 20 : 46) * f; this.du = (this.du || 0) + n; let c = null; while (this.du > 1) { this.du--; const back = Math.random() < 0.45; let q = back ? T.cars[T.cars.length - 1] : T.cars[Math.floor(Math.random() * T.cars.length)]; if (!back) { c ||= T.cars.reduce((a, b) => (b.d < a.d ? b : a)); if (Math.random() < 0.7) q = c; } if (q.d > 150) continue; const s = Math.sin(q.yaw), k = Math.cos(q.yaw), x = (Math.random() < 0.5 ? 1 : -1) * rand(1.2, 1.9), z = back ? q.re - rand(0, 4) : rand(q.re, q.fr); this.g.fx.smoke.spawn({ x: q.x + x * k + z * s, y: rand(-0.2, 0.5), z: q.z - x * s + z * k, vx: s * T.v * rand(0.15, 0.5) + k * x * rand(0.5, 1.6), vy: rand(0.6, 2.6), vz: k * T.v * rand(0.15, 0.5) - s * x * rand(0.5, 1.6), life: rand(0.8, 2), s0: rand(0.3, 0.7), s1: rand(1.6, 3.6), a0: 0.30 * f, a1: 0, color: [0.93, 0.95, 0.98], drag: 1.2, grav: 0.6, rotV: rand(-1, 1) }); } void e;
  }
  chime(T, open) { if (T.K.free || T.o.stop < 0) return; const P = this.g.camera.position, c = T.cars.reduce((a, q) => ((q.x - P.x) ** 2 + (q.z - P.z) ** 2 < (a.x - P.x) ** 2 + (a.z - P.z) ** 2 ? q : a)), d = Math.hypot(c.x - P.x, c.z - P.z); if (d > 70) return; const p = { x: c.x, y: 3, z: c.z }, A = this.S.snd; if (open) { A.tone(p, 'sine', 784, 784, 0.22, 0.35); A.tone(p, 'sine', 988, 988, 0.22, 0.5, 0.22); A.noiseHit(p, 'highpass', 1500, 0.7, 0.35, 0.7, { delay: 0.5, sweep: 0.5 }); } else { for (let i = 0; i < 4; i++) A.tone(p, 'square', 988, 988, 0.05, 0.12, i * 0.24); A.noiseHit(p, 'highpass', 1200, 0.7, 0.35, 0.8, { delay: 0.9, sweep: 1.6 }); A.noiseHit(p, 'lowpass', 300, 1, 0.5, 0.14, { delay: 1.9 }); } }
  horn(T, long = 1) { const c = T.cars[0], p = { x: c.x, y: 3, z: c.z }, A = this.S.snd; for (const f of T.K.horn) { A.tone(p, 'sawtooth', f * 0.99, f, 0.75, long, 0, 0.5); A.tone(p, 'square', f * 2.005, f * 2.01, 0.16, long, 0, 0.5); } T.hornT = this.t + 6; }
  /** Next arrivals at a station, soonest first: [seconds, train]. */
  board_(i) { return this.trains.map((T) => [T.o.stop === i ? 0 : T.plan.until(i, T.tau) + T.late, T]).sort((a, b) => a[0] - b[0]); }
}
/** The solid shapes of a car, turned round and moved along the train where asked. */
function* solids(R, t, turn = 0, zc = 0) {
  const s = turn ? -1 : 1; for (const c of t.col) { if (c.h) { const F = new Float32Array(c.h); if (turn || zc) for (let i = 0; i < F.length; i += 3) { F[i] *= s; F[i + 2] = F[i + 2] * s + zc; } const d = R.ColliderDesc.convexHull(F); if (d) yield d; continue; } const [x, y, z, a, b, e, rx, ry, rz] = c, d = R.ColliderDesc.cuboid(a, b, e).setTranslation(x * s, y, z * s + zc); if (rx || ry || rz || turn) { _q.setFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX')); if (turn) _q.premultiply(_p.setFromAxisAngle(UP, turn)); d.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }); } yield d; }
}

/* ------------------------------------------- sound ------------------------------------------- */
/** The nearest train, heard from outside or from within: rolling, motors, wind, rail joints. */
class RailSound {
  constructor(R) { this.R = R; this.n = null; this.j = 0; }
  make() {
    const A = this.R.g.audio; if (this.n || !A.ready || !A.ctx) return !!this.n; const c = A.ctx, G = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; }, pan = c.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = 7; pan.maxDistance = 900; pan.rolloffFactor = 1.15; pan.connect(A.master); const dry = G(0); dry.connect(A.master); const layer = (type, f, q) => { const s = A.noiseSource(), b = c.createBiquadFilter(), g = G(); b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b); b.connect(g); s.start(0, Math.random()); return { s, b, g }; };
    const n = this.n = { pan, dry, roll: layer('bandpass', 260, 0.7), hiss: layer('highpass', 1800, 0.5), rum: layer('lowpass', 120, 0.8), wind: layer('bandpass', 520, 0.6), osc: [] }; for (const k of ['roll', 'hiss', 'rum']) { n[k].g.connect(pan); n[k].g.connect(dry); } n.wind.g.connect(A.master); const f = n.mf = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; const mg = n.mg = G(); f.connect(mg); mg.connect(pan); mg.connect(dry); for (const [t, d] of [['sawtooth', 1], ['triangle', 2.02], ['sine', 3.98]]) { const o = c.createOscillator(), g = G(t === 'sawtooth' ? 0.35 : 0.5); o.type = t; o.connect(g); g.connect(f); o.start(); n.osc.push([o, d]); } return true;
  }
  stop() { const n = this.n; if (!n) return; this.n = null; try { for (const k of ['roll', 'hiss', 'rum', 'wind']) { n[k].s.stop(); n[k].g.disconnect(); } for (const [o] of n.osc) o.stop(); n.mg.disconnect(); n.pan.disconnect(); n.dry.disconnect(); } catch { /* not running */ } }
  frame(dt, cam) {
    if (!this.make()) return; const R = this.R, n = this.n, t = R.g.audio.ctx.currentTime, e = cam.position, set = (p, v, k = 0.08) => p.setTargetAtTime(v, t, k), on = R.on && R.on.T; let T = on || null, bd = 1e9, bc = null; if (!T) for (const q of R.seen || []) for (const c of q.cars) { const d = Math.hypot(c.x - e.x, c.z - e.z) - 11 - q.v * 0.6; if (d < bd && c.d !== undefined) { bd = d; T = q; bc = c; } } if (!T) { for (const k of ['roll', 'hiss', 'rum', 'wind']) set(n[k].g.gain, 0); set(n.mg.gain, 0); return; }
    const v = T.v, u = clamp(v / 71, 0, 1.15), ins = on ? (R.where === 'in' ? 1 : 0) : 0, roof = on && !ins ? 1 : 0; if (on) { set(n.dry.gain, ins ? 0.34 : 0.62); set(n.pan.positionX, e.x); set(n.pan.positionY, e.y - 300); } else { set(n.dry.gain, 0); const c = bc, s = Math.sin(c.yaw), k = Math.cos(c.yaw), z = clamp((e.x - c.x) * s + (e.z - c.z) * k, c.re, c.fr); n.pan.positionX.setTargetAtTime(c.x + z * s, t, 0.03); n.pan.positionY.setTargetAtTime(1, t, 0.03); n.pan.positionZ.setTargetAtTime(c.z + z * k, t, 0.03); }
    const die = T.id === 'cargo' || T.id === 'grain' || T.id === 'plough', acc = Math.abs(T.rate) > 0 && T.o.stop < 0 ? 1 : 0; set(n.roll.b.frequency, (180 + u * 820) * (ins ? 0.5 : 1)); set(n.roll.g.gain, v > 0.2 ? 0.16 + u * 1.3 : 0); set(n.hiss.b.frequency, ins ? 5200 : 1500 + u * 1400); set(n.hiss.g.gain, u * u * (ins ? 0.05 : 0.75)); set(n.rum.b.frequency, 70 + u * 110); set(n.rum.g.gain, (die ? 0.5 : 0) + (v > 0.2 ? 0.35 + u * 1.0 : 0)); const f = die ? 38 + v * 2.2 : v < 14 ? 90 + ((v * 62) % 310) + v * 14 : 210 + v * 15; for (const [o, d] of n.osc) set(o.frequency, f * d, 0.04); set(n.mf.frequency, ins ? 700 : 1700); set(n.mg.gain, (die ? 0.30 : 0.07 + 0.10 * (1 - u)) * (v > 0.3 || die ? 1 : 0.12) * (acc || die ? 1 : 0.3)); set(n.wind.b.frequency, 380 + u * 760 + Math.sin(R.t * 3.1) * 90); set(n.wind.g.gain, roof ? u * 1.25 + 0.02 : 0);
    // the joints: two knocks for every bogie
    if (v > 1.2 && dt > 0) { this.j -= v * dt; if (this.j <= 0) { this.j += on ? 25 : 12.4; if (this.j < 0) this.j = 0; const p = on ? null : { x: n.pan.positionX.value, y: 0.5, z: n.pan.positionZ.value }, A = R.S.snd, k = clamp(0.10 + u * 0.35, 0, 0.4) * (ins ? 0.8 : 1), g = clamp(2.5 / v, 0.03, 0.4); if (on || bd < 60) for (const q of [0, g]) { A.noiseHit(p, 'lowpass', ins ? 170 : 320, 1.2, k, 0.09, { delay: q, reverb: 0.05 }); A.noiseHit(p, 'bandpass', ins ? 420 : 1200, 1.4, k * 0.5, 0.045, { delay: q, reverb: 0.05 }); } } }
    // a warning before a station or to somebody between the rails
    for (const q of R.seen) { if (q.v < 5 || R.t < (q.hornT || 0)) continue; const c = q.cars[0], P = R.g.player.position, l = q.into(c, P, _a), a = l.z - (c.zc + c.fr); if (!R.on && a > 0 && a < 260 && Math.abs(l.x) < 2 && P.y < 1) { R.horn(q, 1.6); continue; } if (q.o.stop < 0 && q.o.eta < 34 && q.o.eta > 30 && !q.K.free) R.horn(q, 0.9); }
  }
}
void seededRandom;
