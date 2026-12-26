// ride.js - inside vehicles: walking about in buses, vans and box bodies while they move, sitting down in any seat, friends
// riding along, doors worked from the wheel, sirens, tracks, turning radars, roller shutters, mounted guns and water cannons.
import * as THREE from 'three';
import { GROUP, igroups, rand, clamp, MAP, waterTop } from './map.js';
import { Car, V, near, wrap } from './cars.js';
import { WEAPONS } from './weapons.js';
import { LEG, BODY } from './characters.js';

const _a = V(), _b = V(), _c = V(), _o = V(), _d = V(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), UP = V(0, 1, 0), M12 = new Float32Array(12);
const rows = (m, o) => { const e = m.elements; o[0] = e[0]; o[1] = e[4]; o[2] = e[8]; o[3] = e[12]; o[4] = e[1]; o[5] = e[5]; o[6] = e[9]; o[7] = e[13]; o[8] = e[2]; o[9] = e[6]; o[10] = e[10]; o[11] = e[14]; return o; };
const CELL = 0.08, WAIST = [0.42, 1.45], THIN = 0.13, PLACES = new WeakMap(), ROOMS = new WeakMap(), GRIDS = new WeakMap();
const BOX_BODY = { ural_4320: [[-3.35, -0.25, 1.36, 2.48, 0.96, ['kdoorL', 'kdoorR']]] };
/** Closest hit of a ray on a box, or -1. */
const rayBox = (o, d, lo, hi, pad = 0) => { let a = -1e9, b = 1e9; for (let k = 0; k < 3; k++) { const O = o.getComponent(k), D = d.getComponent(k), l = lo[k] - pad, h = hi[k] + pad; if (Math.abs(D) < 1e-7) { if (O < l || O > h) return -1; continue; } let t = (l - O) / D, u = (h - O) / D; if (t > u) [t, u] = [u, t]; a = Math.max(a, t); b = Math.min(b, u); } return b >= a && a > 0 ? a : -1; };
const raySphere = (o, d, c, r) => { const x = o.x - c.x, y = o.y - c.y, z = o.z - c.z, b = x * d.x + y * d.y + z * d.z, q = b * b - (x * x + y * y + z * z - r * r); return q < 0 ? -1 : -b - Math.sqrt(q); };

/* ------------------------------------------- what a model offers ------------------------------------------- */
/** Every place somebody can sit: x, y and z are the eyes, yaw where they face. */
export function placesOf(M) {
  let L = PLACES.get(M); if (L) return L; L = []; const h = M.h, e = new THREE.Euler(), D = Math.PI / 180, bus = isBus(M);
  const put = (x, y, z, yaw, seat) => { if (!L.some((p) => Math.hypot(p.eye.x - x, p.eye.z - z) < 0.26)) L.push({ eye: V(x, y, z), yaw, seat, drive: false, gun: false }); };
  for (const [id, name, p, r, s, mir] of h.inst) {
    if (!/^seat/.test(name) || !/^(seat|bench|busseat)$/.test(id)) continue; const k = s[0], n = id === 'seat' ? 1 : id === 'busseat' ? 2 : clamp(Math.round(k / 0.5), 1, 3), wide = id === 'busseat' ? 0.44 : k / n; _q.setFromEuler(e.set(r[0] * D, r[1] * D, r[2] * D, 'YXZ'));
    for (let i = 0; i < n; i++) { const off = V((i - (n - 1) / 2) * wide, 0.91 * s[1], -0.10 * s[2]).applyQuaternion(_q), x = p[0] + off.x, y = p[1] + off.y, z = p[2] + off.z, w = r[1] * D; put(x, y, z, w, p[1] + 0.45 * s[1]); if (mir) put(-x, y, z, -w, p[1] + 0.45 * s[1]); }
  }
  for (const [x, y, z, w] of h.sits || []) put(x, y + 0.72, z, w * D, y);
  const nc = L.length; for (const [id, , p, r, sc, mir] of h.inst) { const m = /^air(\d)w?$/.exec(id); if (!m) continue; const n = +m[1], w = r[1] * D; for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 0.47 * sc[0], x = p[0] + Math.cos(w) * o, z = p[2] - Math.sin(w) * o - 0.02 * Math.cos(w), y = p[1] + 0.47 * sc[1]; put(x, y + 0.72 * Math.min(1, sc[1] + 0.12), z, w, y); if (mir) put(-x, y + 0.72 * Math.min(1, sc[1] + 0.12), z, -w, y); } } for (let i = nc; i < L.length; i++) L[i].cabin = true;
  const s = h.seat, at = V(s[0], s[1] - 0.07, s[2]); let d = L.reduce((b, p) => (!p.cabin && p.eye.distanceTo(at) < (b ? b.eye.distanceTo(at) : 0.34) ? p : b), null); if (!d) L.unshift(d = { eye: at, yaw: 0, seat: at.y - 0.46, gun: false }); d.drive = true; d.eye.copy(at); d.yaw = 0;
  if (h.gun) L.push({ eye: h.water ? null : V(h.gun[0], h.gun[1] + 0.30, h.gun[2] - 0.62), yaw: 0, seat: h.gun[1] - 0.5, drive: false, gun: true, title: h.water ? 'water cannon' : 'machine gun' });
  L.sort((a, b) => (a.cabin ? 1 : 0) - (b.cabin ? 1 : 0)); for (const p of L) p.title ||= p.cabin && h.air ? (L.length > 12 ? 'cabin seat' : 'back seat') : p.drive ? "driver's seat" : !bus && Math.abs(p.eye.z - at.z) < 0.35 ? 'passenger seat' : bus ? 'seat' : p.eye.z < at.z - 0.35 && !/^mil|^ems|^pol_swat/.test(h.id) ? 'back seat' : 'seat';
  PLACES.set(M, L); return L;
}
/** How somebody fits into a seat: how far they sink into it, lean back and stretch their legs so that the head stays under the roof. */
export function fitOf(M, s) {
  if (s.fit) return s.fit; const f = s.fit = { sink: 0, lean: 0, shin: 1.36, side: 0, arm: 0 }; if (!M || !M.at || !s.eye) return f;
  const P = M.at.position.array, I = M.at.aInfo.array, N = [...M.parts.values()].map((p) => p.name), { x, y, z } = s.eye, cx = x + Math.sin(s.yaw) * 0.1, cz = z + Math.cos(s.yaw) * 0.1; let roof = 99, cush = -9;
  const over = (a, b, d, px, pz) => { const x0 = P[a] - px, z0 = P[a + 2] - pz, x1 = P[b] - px, z1 = P[b + 2] - pz, x2 = P[d] - px, z2 = P[d + 2] - pz, k = x0 * z1 - x1 * z0, l = x1 * z2 - x2 * z1, m = x2 * z0 - x0 * z2, sum = k + l + m; return ((k >= 0 && l >= 0 && m >= 0) || (k <= 0 && l <= 0 && m <= 0)) && Math.abs(sum) > 1e-9 ? (P[a + 1] * l + P[b + 1] * m + P[d + 1] * k) / sum : NaN; };
  for (const ix of [M.solid.array, M.glass.array]) for (let i = 0; i < ix.length; i += 3) { const n = N[I[ix[i] * 2 + 1]], a = ix[i] * 3, b = ix[i + 1] * 3, d = ix[i + 2] * 3; if (/^seat/.test(n)) { const h = over(a, b, d, cx, cz); if (h < s.seat + 0.1 && h > cush) cush = h; } else if (!/^(yoke|steer|head)/.test(n)) { const h = over(a, b, d, x, z); if (h > y - 0.02 && h < roof) roof = h; } }
  // the walls to the left and to the right, at the elbows and the shoulders
  if (Math.abs(Math.sin(s.yaw)) < 0.3) { let w = [9, 9]; const A = V(), B = V(), C = V(), E = V(), G = V(), H = V(), T = V(), Q = V(), O = [[0.26, 0.05], [0.26, 0.3], [0.5, 0], [0.5, 0.22]].map(([h, q]) => V(x, s.seat + h, z + q * Math.cos(s.yaw))), X = V(1, 0, 0); for (const ix of [M.solid.array, M.glass.array]) for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3; if (Math.abs(P[a + 2] - z) > 5) continue; if (/^(seat|yoke|steer|thr|flv|wh)/.test(N[I[ix[i] * 2 + 1]])) continue; A.fromArray(P, a); B.fromArray(P, ix[i + 1] * 3); C.fromArray(P, ix[i + 2] * 3); E.subVectors(B, A); G.subVectors(C, A); H.crossVectors(X, G); const e = E.dot(H); if (Math.abs(e) < 1e-9) continue; for (const o of O) { T.subVectors(o, A); const u = T.dot(H) / e; if (u < 0 || u > 1) continue; Q.crossVectors(T, E); const v = Q.x / e; if (v < 0 || u + v > 1) continue; const t = G.dot(Q) / e, k = t > 0 ? 0 : 1; if (Math.abs(t) > 0.12) w[k] = Math.min(w[k], Math.abs(t)); } } const need = 0.43, r = need - w[0], l = need - w[1]; f.side = r > 0 && l > 0 ? (l - r) / 2 : r > 0 ? -Math.min(r, 0.2, Math.max(0, w[1] - need)) : l > 0 ? Math.min(l, 0.2, Math.max(0, w[0] - need)) : 0; }
  let d = 1.07 - (roof - s.seat); if (d <= 0) return f; const free = cush > s.seat - 0.5 ? Math.max(0, s.seat - cush) : 0, a = Math.min(d, free); d -= a; f.lean = Math.acos(Math.max(0.9, 1 - d / 0.945)); d -= 0.945 * (1 - Math.cos(f.lean)); f.sink = a + Math.min(0.32, Math.max(0, d)); f.shin = 1.36 - Math.min(0.8, f.sink * 2.6); f.arm = f.lean * (M.h.air ? 1 : 0.35); return f;
}
const isBus = (M) => [...M.parts.keys()].some((n) => /^p[A-C]/.test(n)) || /^torsus/.test(M.h.id);
/** The parts of a vehicle you can stand in: [back, front, floor, ceiling, half width, doors]. */
export function roomsOf(M) {
  let R = ROOMS.get(M); if (R !== undefined) return R; const h = M.h, id = h.id, has = (r) => [...M.parts.keys()].filter((n) => r.test(n) && M.parts.get(n).meta && M.parts.get(n).meta.k), [lo, hi] = [M.lo[2], M.hi[2]], W = h.W / 2, L = h.inst.filter((i) => /^seat/.test(i[1])); R = null;
  if (h.rooms) R = h.rooms; else if (BOX_BODY[id]) R = BOX_BODY[id];
  else if (isBus(M)) { const back = L.filter((i) => i[0] !== 'seat'), f = Math.min(...(back.length ? back : L).map((i) => i[2][1])), tor = /^torsus/.test(id); R = [[lo + 0.45, tor ? h.seat[2] + 0.55 : hi - 0.55, f, Math.min(h.H - 0.12, f + 2.12), W - 0.09, has(tor ? /^dP|^sd|^bd|^kdoor/ : /^p[A-C]|^bd|^sd/)]]; }
  else if (/^(gaz_gazelle|smolensk_tp1|sollers_atlant)$/.test(id)) R = [[lo + 0.16, h.seat[2] - 0.42, Math.min(...L.map((i) => i[2][1])) + 0.02, h.H - 0.12, W - 0.12, has(/^sd|^bd/)]];
  R &&= R.map(([a, b, f, c, w, d]) => ({ z0: a, z1: b, y0: f, y1: c, hw: w, doors: d.map((n) => M.parts.get(n)).filter(Boolean) })); ROOMS.set(M, R); return R;
}
/** Where a person can stand in a room: every triangle at waist height blocks the cells it covers; doorways lead out of the grid. */
export function gridOf(M, i, hold = null) {
  const slot = hold ? `${i}|${hold.k}` : i; let G = (GRIDS.get(M) || GRIDS.set(M, {}).get(M))[slot]; if (G) return G; const R = roomsOf(M)[i], P = M.at.position.array, I = M.at.aInfo.array, x0 = -R.hw - 0.05, z0 = R.z0 - 0.05, nx = Math.ceil((R.hw * 2 + 0.1) / CELL), nz = Math.ceil((R.z1 - R.z0 + 0.1) / CELL), B = new Uint8Array(nx * nz), a0 = R.y0 + WAIST[0], a1 = R.y0 + WAIST[1];
  const skip = M.list.map((p) => (hold && /^cab\ds$/.test(p.name)) || /^(wh|engine|radiator|exhaust|axle|steer|trk|siren|gun|mir)/.test(p.name) || !!(p.meta && p.meta.k) || !!(p.meta && p.meta.on && M.parts.get(p.meta.on)?.meta?.k)), put = (x, y, z) => { if (y < a0 || y > a1) return; const u = Math.floor((x - x0) / CELL), w = Math.floor((z - z0) / CELL); if (u >= 0 && w >= 0 && u < nx && w < nz) B[u + nx * w] = 1; };
  for (const ix of [[M.solid.array, M.solid.count], [M.glass.array, M.glass.count]]) for (let t = 0; t < ix[1]; t += 3) {
    const a = ix[0][t] * 3, b = ix[0][t + 1] * 3, c = ix[0][t + 2] * 3; if (skip[I[ix[0][t] * 2 + 1]]) continue; const l = Math.min(P[a + 1], P[b + 1], P[c + 1]), u = Math.max(P[a + 1], P[b + 1], P[c + 1]); if (u < a0 || l > a1 || Math.max(P[a + 2], P[b + 2], P[c + 2]) < R.z0 || Math.min(P[a + 2], P[b + 2], P[c + 2]) > R.z1) continue;
    const e = Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), Math.hypot(P[a] - P[c], P[a + 1] - P[c + 1], P[a + 2] - P[c + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2])), n = Math.min(160, Math.ceil(e / 0.06)); for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) { const s = j / n, q = k / n, r = 1 - s - q; put(P[a] * r + P[b] * s + P[c] * q, P[a + 1] * r + P[b + 1] * s + P[c + 1] * q, P[a + 2] * r + P[b + 2] * s + P[c + 2] * q); }
  }
  if (hold) for (const b of hold.boxes) if (b.y < a1 && b.y + b.h > a0) for (let w = 0; w < nz; w++) for (let u = 0; u < nx; u++) { const X = x0 + (u + 0.5) * CELL, Z = z0 + (w + 0.5) * CELL; if (Math.abs(X - b.x) < b.w / 2 && Math.abs(Z - b.z) < b.d / 2) B[u + nx * w] = 1; }
  // keep a hand's breadth from everything, then keep only the one connected space that is biggest
  const F = new Uint8Array(nx * nz), rad = 1; for (let w = 0; w < nz; w++) for (let u = 0; u < nx; u++) { let ok = 1; for (let k = -rad; k <= rad && ok; k++) for (let j = -rad; j <= rad; j++) { if (j && k) continue; const x = u + j, z = w + k; if (x < 0 || z < 0 || x >= nx || z >= nz) continue; if (B[x + nx * z]) { ok = 0; break; } } F[u + nx * w] = ok; }
  const mark = new Int32Array(nx * nz); let best = 0, bn = 0, id = 0; for (let s = 0; s < F.length; s++) { if (!F[s] || mark[s]) continue; id++; const st = [s]; mark[s] = id; let n = 0; while (st.length) { const q = st.pop(), u = q % nx, w = (q / nx) | 0; n++; for (const [j, k] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = u + j, z = w + k; if (x < 0 || z < 0 || x >= nx || z >= nz) continue; const r = x + nx * z; if (F[r] && !mark[r]) { mark[r] = id; st.push(r); } } } if (n > bn) { bn = n; best = id; } }
  for (let s = 0; s < F.length; s++) F[s] = mark[s] === best && best ? 1 : 0; G = { F, B, nx, nz, x0, z0, n: bn, free: (x, z) => { const u = Math.floor((x - x0) / CELL), w = Math.floor((z - z0) / CELL); return u >= 0 && w >= 0 && u < nx && w < nz ? !!F[u + nx * w] : false; }, near: (x, z) => { let b = null, bd = 1e9; for (let w = 0; w < nz; w++) for (let u = 0; u < nx; u++) if (F[u + nx * w]) { const X = x0 + (u + 0.5) * CELL, Z = z0 + (w + 0.5) * CELL, d = (X - x) ** 2 + (Z - z) ** 2; if (d < bd) { bd = d; b = [X, Z]; } } return b; } }; GRIDS.get(M)[slot] = G; return G;
}

/* ------------------------------------------- the vehicle's own side of it ------------------------------------------- */
const mix = (o, d) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d));
mix(Car.prototype, {
  get seats() { const L = this._seats ||= placesOf(this.model).map((p) => ({ ...p, eye: p.eye ? p.eye.clone() : null, base: p, who: null })); return this.freight ? (this._bare ||= L.filter((s) => !s.cabin)) : L; },
  get rooms() { return roomsOf(this.model); },
  /** An opening somebody can go through: the door is open, or no longer there. */
  passable(p) { if (this.gone.has(p)) return true; const d = this.parts.get(p); return !d || d.a > 0.5; },
  isOpenTop() { return !!this.model.h.open || !this.model.parts.has('dFL'); },
  /** The groups of doors the driver has a button for. */
  doorSets() {
    if (this._sets) return this._sets; const L = this.doors.filter((d) => !d.tip && !d.base && !(d.p.meta.gun || d.p.meta.spin) && d.p.name !== 'hood'), n = (r) => L.filter((d) => r.test(d.p.name)); let F, R;
    if (n(/^p[A-C]/).length) { F = n(/^pA/); R = n(/^p[B-C]|^bd|^sd/); if (!R.length) R = n(/^hatch/); } else if (/^torsus/.test(this.id)) { F = n(/^dP/); R = n(/^bd|^sd|^kdoor|^hatch/); } else { F = n(/^dF/); R = n(/^sd|^bd|^kdoor|^shut/); if (!R.length) R = n(/^dR/); if (!R.length) R = n(/^gate|^hatch|^side/); } return (this._sets = [F, R]);
  },
  /** Work one set of doors from the wheel, moving or not. Two doors of a set never fight: all open, or all shut. */
  openSet(i) { const S = this.doorSets()[i].filter((d) => !this.gone.has(d.p)); if (!S.length) { this.g.ui.toast('Those doors are gone'); return; } const to = S.some((d) => d.want < 0.5) ? 1 : 0; for (const d of S) if ((d.want > 0.5 ? 1 : 0) !== to) this.swingDoor(d); if (this.doorSets()[i][0].p.name[0] === 'p') this.sys.snd.play('hiss', this.world(V(...S[0].p.c)), 0.5, 1.5); },

  /** Walls, floor and ceiling of the rooms as separate slabs, with holes where the doors stand open. */
  hollow(add) {
    const R = this.g.RAPIER, M = this.model, S = this.S, C = this.cur, o = Car.O, lo = M.lo[2], hi = M.hi[2], W = S.W / 2;
    const slab = (x0, x1, y0, y1, z0, z1) => { if (x1 - x0 < 0.02 || y1 - y0 < 0.02 || z1 - z0 < 0.02) return; const n = Math.max(1, Math.ceil((z1 - z0) / 2.4)); for (let i = 0; i < n; i++) { const a = z0 + (z1 - z0) * i / n, b = z0 + (z1 - z0) * (i + 1) / n, f = new Float32Array(24); for (let k = 0; k < 8; k++) { const x = k & 1 ? x1 : x0, y = k & 2 ? y1 : y0, z = k & 4 ? b : a; this.bend(x, y, z, o); f[k * 3] = x + o[0]; f[k * 3 + 1] = y + o[1]; f[k * 3 + 2] = z + o[2]; } try { add(R.ColliderDesc.convexHull(f), false); } catch { /* pressed flat */ } } };
    // the solid ends: skin points moved to the cut
    const solid = (z0, z1) => { const n = Math.max(1, Math.round((z1 - z0) / 1.05)); for (let i = 0; i < n; i++) { const a = z0 + (z1 - z0) * i / n, b = z0 + (z1 - z0) * (i + 1) / n, f = []; for (let s = 0; s < S.n; s++) { const z = S.pts[s * 3 + 2]; if (z < a - 0.3 || z > b + 0.3) continue; f.push(C[s * 3], C[s * 3 + 1], C[s * 3 + 2] + clamp(z, a, b) - z); } if (f.length >= 15) try { add(R.ColliderDesc.convexHull(new Float32Array(f)), false); } catch { /* a sliver */ } } };
    let z = lo; for (const r of [...this.rooms].sort((a, b) => a.z0 - b.z0)) {
      const back = r.doors.filter((p) => p.c[2] < r.z0 + 0.4), side = r.doors.filter((p) => !back.includes(p)), y0 = S.sole; if (r.z0 - z > 0.5) solid(z, r.z0); else if (back.length) { const open = back.filter((p) => this.passable(p)); let x0 = -W; for (const p of open.sort((a, b) => a.lo[0] - b.lo[0])) { slab(x0, p.lo[0], r.y0, r.y1, z, r.z0); x0 = Math.max(x0, p.hi[0]); } slab(x0, W, r.y0, r.y1, z, r.z0); slab(-W, W, y0, r.y0, z, r.z0); slab(-W, W, r.y1, Math.max(r.y1 + 0.05, S.H - 0.04), z, r.z0); } else slab(-W, W, y0, S.H, z, r.z0);
      slab(-W, W, y0, r.y0, r.z0, r.z1); slab(-W, W, r.y1, Math.max(r.y1 + 0.06, S.H - 0.03), r.z0, r.z1);
      for (const s of [1, -1]) { let a = r.z0; for (const p of side.filter((q) => Math.sign(q.c[0]) === s && this.passable(q)).sort((q, t) => q.lo[2] - t.lo[2])) { const x = [Math.min(s * r.hw, s * W), Math.max(s * r.hw, s * W)]; slab(x[0], x[1], r.y0, r.y1, a, p.lo[2]); a = Math.max(a, p.hi[2]); } slab(Math.min(s * r.hw, s * W), Math.max(s * r.hw, s * W), r.y0, r.y1, a, r.z1); }
      z = r.z1;
    } if (hi - z > 0.05) solid(z, hi);
  },

  /* ------ every frame: machinery ------ */
  gadgets(dt) {
    const K = this.skin, M = this.model, h = M.h, g = this.g; let open = 0; if (this.rooms) { for (const r of this.rooms) for (const p of r.doors) open = open * 2 + (this.passable(p) ? 1 : 0); if (this.openWas === undefined) this.openWas = 0; if (open !== this.openWas) { this.openWas = open; this.rebuild(); } }
    if (h.tracked) { const T = this.trk ||= [0, 1, 2].map((i) => ['L', 'R'].map((s) => M.parts.get(`trk${i}${s}`))), run = this.run ||= [0, 0], at = this.phase ||= [-1, -1]; for (const s of [0, 1]) { const w = this.wheels.filter((q) => q.s === (s ? -1 : 1) && !q.off); run[s] += (w.length ? w.reduce((a, q) => a + q.om * q.r, 0) / w.length : this.v) * dt; const k = ((Math.floor(run[s] / 0.17 * 3) % 3) + 3) % 3; if (k !== at[s]) { at[s] = k; for (let i = 0; i < 3; i++) if (T[i][s] && !this.gone.has(T[i][s])) K.hide(T[i][s].i, i !== k); } } }
    if (this.spins === undefined) this.spins = M.list.filter((p) => p.meta && p.meta.spin); if (this.spins.length && !this.junk && this.hp > 10) { this.turned = (this.turned || 0) + dt; for (const p of this.spins) { if (this.gone.has(p)) continue; const e = p.meta.p; _m.makeTranslation(...e).multiply(_n.makeRotationY(this.turned * p.meta.spin)).multiply(new THREE.Matrix4().makeTranslation(-e[0], -e[1], -e[2])); K.setPart(p.i, rows(_m, M12)); for (const k of this.kids.get(p) || []) K.setPart(k.i, M12); } }
    if (h.gun) this.turret(dt);
    if (h.siren || this.flash) { const A = this.sirenA ??= M.parts.get('siren_a') || null, B = this.sirenB ??= M.parts.get('siren_b') || null; if (this.lights > 1) { const f = this.t * 2.4 % 1, q = f * 6 % 1 < 0.6 ? 1 : 0; if (A) K.glow(A.i, f < 0.5 ? q : 0); if (B) K.glow(B.i, f >= 0.5 ? q : 0); if (A || B) { K.emit('redp', 7); K.emit('red', Math.max(2.4, K.U.uPalB.value[7].y)); K.emit('amber', 5); } this.wasS = true; } else if (this.wasS) { this.wasS = false; if (A) K.glow(A.i, 0); if (B) K.glow(B.i, 0); K.emit('redp', 0); K.emit('red', this.lights ? 0.55 : 0); } }
    if (this.lights > 2 && this.hp > 5) this.sys.snd.siren(this, this.world(_a.set(0, this.S.H, this.S.mid + 1)), /^fire/.test(this.id) ? 'fire' : /^ems|evacuation/.test(this.id) ? 'ems' : 'police', this.honk > 0);
  },
  /** The mounted gun follows whoever holds it. */
  turret(dt) {
    const h = this.model.h, p = this.model.parts.get(h.water ? 'cannon' : 'gun'); if (!p || this.gone.has(p)) return; const T = this.tur ||= { y: 0, p: 0, ty: 0, tp: 0, cd: 0, heat: 0 }, e = p.meta.p, was = T.y + T.p * 7; T.y = near(T.y, T.ty, dt * (h.water ? 1.6 : 4)); T.p = near(T.p, T.tp, dt * (h.water ? 1.1 : 3)); T.cd -= dt; T.heat = Math.max(0, T.heat - dt * 1.4); if (T.y + T.p * 7 === was && T.set) return; T.set = true;
    T.m = (T.m || new THREE.Matrix4()).makeTranslation(...e).multiply(_m.makeRotationY(T.y)).multiply(_m.makeRotationX(-T.p + (h.water ? (this.id === 'fire_airport' ? 0.35 : 0.14) : 0))).multiply(_m.makeTranslation(-e[0], -e[1], -e[2])); this.skin.setPart(p.i, rows(T.m, M12)); for (const k of this.kids.get(p) || []) this.skin.setPart(k.i, M12);
  },
  /** Where the muzzle is and where it points, in the world. */
  muzzle(at, dir) { const T = this.tur, [x, y, z, L] = this.model.h.gun, q = this.body.rotation(); dir.set(Math.sin(T.y) * Math.cos(T.p), Math.sin(T.p), Math.cos(T.y) * Math.cos(T.p)); at.set(x, y, z).addScaledVector(dir, L); this.world(at.clone(), at); dir.applyQuaternion(_q.set(q.x, q.y, q.z, q.w)); },
});

/* ------------------------------------------- people in vehicles ------------------------------------------- */
const HEAVY = { id: 'mountedgun', name: 'Mounted machine gun', pellets: 1, damage: 90, impulse: 14, power: 1.4, rpm: 540, caliber: 'heavy', recoil: { pitch: 0.002, yaw: 0.002, kick: 0, rot: 0 }, spread: 0.004, adsSpread: 0.004 };
/** How upright a vehicle stands; one that has been parked since the map was made has not worked it out yet. */
function upright(q) { if (!q.up) { q.load(0); const R = q.R; q.up = [R[1], R[4], R[7]]; } return q.up[1]; }

export class Ride {
  constructor(game) { this.g = game; this.car = null; this.room = null; this.p = V(); this.riders = new Set(); this.drops = []; this.hosted = null; }
  get on() { return !!this.car; }
  get cars() { return this.g.vehicles.cars.list; }
  /** The vehicle the player belongs to at the moment. */
  host() { const d = this.g.vehicles.driving; return d && d.isCar ? d : this.car; }

  /* ------ reaching for things ------ */
  look(c) {
    const g = this.g, o = g.camera.getWorldPosition(_o), d = g.camera.getWorldDirection(_d); let best = null, bt = c.hit && c.info && !(c.info.prop && c.info.prop.car) ? c.toi : 2.7;
    for (const q of this.cars) {
      if (!q.body.isValid() || q.prop.heldBy || !q.prop.dev) continue; /* a piece of a wreck has nothing to work */ const t = q.body.translation(); if (Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z) > q.S.L / 2 + 3.6) continue; const lo = q.local(o, V()), ld = d.clone().applyQuaternion(_q.copy(q.body.rotation()).invert()); let hit = null, ht = bt; const me = q === this.car;
      for (const e of q.doors) {
        if (q.gone.has(e.p) || e.tip || e.p.meta.gun || e.p.meta.spin) continue; if (/^hood|^hatch/.test(e.p.name) && me) continue; let a = lo, b = ld; if (e.a > 0.02) { _m.copy(q.doorMatrix(e)).invert(); a = lo.clone().applyMatrix4(_m); b = ld.clone().transformDirection(_m); } const k = rayBox(a, b, e.p.lo, e.p.hi, 0.02); if (k >= 0 && k < ht) { ht = k; hit = e.p === q.driverDoor && e.a < 0.3 && !me ? { drive: true } : { d: e }; }
      }
      for (const s of q.seats) { if (!s.eye || s.who || (s.drive && q.junk)) continue; const at = _c.copy(s.eye); at.y -= 0.42; const k = raySphere(lo, ld, at, s.gun ? 0.42 : 0.34); if (k < -0.4 || k >= ht || !this.reach(q, s, lo)) continue; ht = Math.max(0, k); hit = { s }; }
      if (hit) { bt = ht; best = { car: q, t: hit, l: lo.addScaledVector(ld, ht) }; }
    }
    if (!best) { let bd = 1e9; for (const q of this.cars) { if (!(q.isAir || q.isBike) || q.isPiece || q === this.car || q.junk || q.rail || !q.body.isValid() || q.prop.heldBy || q.cockpitGone) continue; const l = q.local(o, V()), L = q.model, w = Math.min(q.S.half + 2.4, 4.6), a = l.x - clamp(l.x, -w + 1, w - 1), b = l.z - clamp(l.z, q.S.L < 2 ? -0.4 : -q.S.L * 0.12, L.hi[2]), e = Math.hypot(a, b), ld = d.clone().applyQuaternion(_q.copy(q.body.rotation()).invert()), to = _c.set(0, q.S.L < 2 ? 0 : q.eye.y, q.eye.z).sub(l).normalize(); if (e < (q.S.L < 2 ? 2.4 : 3.4) && l.y < L.hi[1] + 1 && ld.dot(to) > (q.S.L < 2 ? 0.8 : -0.1) && e < bd) { bd = e; best = { car: q, t: { drive: true }, l }; } } }
    if (!best) return null; const q = best.car, t = best.t, w = t.d && t.d.want > 0.5, text = t.drive ? `${q.isAir ? 'Fly' : q.isBike ? 'Ride' : 'Drive'} the ${q.def.name}` : t.s ? (t.s.gun ? 'Man the machine gun' : t.s.drive ? (q.isAir ? 'Sit in the pilot seat' : q.isBike ? `Ride the ${q.def.name}` : q.isBoat ? 'Take the helm' : 'Sit at the wheel') : `Sit in the ${t.s.title}`) : `${w ? 'Close' : 'Open'} the ${t.d.title}`; q.prop.dev.t = t.s && t.s.drive ? { drive: true } : t; return { dev: q.prop.dev, l: best.l, part: null, text, ride: best };
  }
  /** Can an arm get to a seat from there: through an open door, over the side, or because you are inside already. */
  reach(q, s, l) {
    if (q === this.car && this.room) return s.eye.z > this.room.z0 - 0.2 && s.eye.z < this.room.z1 + 1.0; if (s.gun || q.isOpenTop()) return true; for (const d of q.doors) { if (d.tip || !/^(d|p|sd|bd|kdoor|hatch|gate)/.test(d.p.name) || !q.passable(d.p)) continue; const c = d.p.c; if (/^(bd|hatch|gate)/.test(d.p.name)) { if (l.z < q.model.lo[2] + 0.5 && s.eye.z < c[2] + 1.6) return true; continue; } if (Math.sign(c[0]) === Math.sign(l.x) && Math.abs(c[2] - s.eye.z) < 1.35) return true; }
    for (const p of q.model.list) if (/^(dF|dR|dP|sd)/.test(p.name) && q.gone.has(p) && Math.sign(p.c[0]) === Math.sign(l.x) && Math.abs(p.c[2] - s.eye.z) < 1.35) return true; return false;
  }
  use(r) { const q = r.car, t = r.t; if (t.drive) this.sit(q, null); else if (t.s) this.sit(q, t.s); else q.swingDoor(t.d); }
  sit(q, s) { const g = this.g; if (g.vehicles.driving) return; s ||= q.seats.find((p) => p.drive); if (s.who) { g.ui.toast('That seat is taken'); return; } if (this.car) this.leave(null); g.vehicles.enter(q, s); }
  /** Slide over to another seat without getting out. */
  shift(to) {
    const V_ = this.g.vehicles, q = V_.driving; if (!q || !q.isCar) return; const L = q.seats, i = L.indexOf(V_.place); let s = null; if (to !== undefined) { s = L[to]; if (!s || (s.who && s !== V_.place)) { this.g.ui.toast(s ? 'That seat is taken' : 'No such seat'); return; } } else for (let k = 1; k <= L.length; k++) { const c = L[(i + k) % L.length]; if (!c.who && (!c.cabin || V_.place.cabin || L.length < 13)) { s = c; break; } } if (!s || s === V_.place) return; if (V_.place && V_.place.drive) { q.thr = q.brk = 0; q.hand = Math.abs(q.v) < 2; } V_.setPlace(s);
  }

  /* ------ walking about inside ------ */
  /** Is the player about to step in through an open doorway? */
  tryEnter(v) {
    const g = this.g, P = g.player; if (P.fly || P.dead || this.car) return false; const sp = Math.hypot(v.x, v.z); if (sp < 0.4) return false;
    for (const q of this.cars) {
      const Rs = q.rooms; if (!Rs || !q.body.isValid() || upright(q) < 0.8 || Math.abs(q.v) > 4) continue; const t = q.body.translation(); if (Math.hypot(t.x - P.position.x, t.z - P.position.z) > q.S.L / 2 + 1.2) continue; const l = q.local(P.position, _a), w = _b.set(v.x / sp, 0, v.z / sp).applyQuaternion(_q.copy(q.body.rotation()).invert());
      for (const r of Rs) { if (l.y > r.y0 + 0.35 || l.y < r.y0 - 1.75) continue; for (const p of r.doors) { if (!q.passable(p)) continue; const back = p.c[2] < r.z0 + 0.4; if (back ? l.x > p.lo[0] - 0.05 && l.x < p.hi[0] + 0.05 && l.z > Math.min(p.lo[2], q.model.lo[2]) - 0.62 && l.z < r.z0 + 0.3 && w.z > 0.45 : l.z > p.lo[2] + 0.02 && l.z < p.hi[2] - 0.02 && Math.sign(l.x) === Math.sign(p.c[0]) && Math.abs(l.x) < (q.isAir ? Math.max(...p.hi.map((v, k) => (k ? 0 : Math.abs(v))), Math.abs(p.lo[0])) + (q.S.half > 1.5 ? 1.1 : 0.75) : q.S.W / 2 + 0.58) && w.x * Math.sign(l.x) < -0.45) { this.board(q, r, l); return true; } } }
    } return false;
  }
  board(q, r, l) { this.car = q; this.room = r; this.G = gridOf(q.model, q.rooms.indexOf(r), q.freight); this.p.copy(l); this.yaw = q.yaw; this.g.pCol.setCollisionGroups(igroups(GROUP.PLAYER, GROUP.RAGDOLL)); q.wakeUp(); }
  /** Stand up from a seat into the room round it. */
  stand(q, s) { const Rs = q.rooms; if (!Rs || upright(q) < 0.7) return false; for (const r of Rs) { if (s.eye.z < r.z0 - 0.3 || s.eye.z > r.z1 + 0.9) continue; if (!isBus(q.model) && s.eye.z > r.z1 + 0.25) continue; const G = gridOf(q.model, Rs.indexOf(r), q.freight), n = G.near(s.eye.x * 0.6, Math.min(s.eye.z, r.z1 - 0.2)); if (!n || Math.hypot(n[0] - s.eye.x, n[1] - s.eye.z) > 1.7) continue; this.board(q, r, _a.set(n[0], r.y0, n[1])); return true; } return false; }
  /** Out of the room and into the world again. */
  leave(at) { const g = this.g, q = this.car; if (!q) return; this.car = null; this.room = null; const P = g.player; g.pCol.setCollisionGroups(P.fly ? 0 : igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP)); if (at) { P.position.copy(at); if (q.body.isValid()) { const v = q.body.linvel(); P.velocity.x += v.x; P.velocity.z += v.z; } } }
  /** One frame on foot inside: everything happens in the vehicle's own space, so it carries you without a jolt. */
  walk(dt, v, input) {
    const g = this.g, q = this.car, P = g.player, r = this.room, l = this.p; if (!q.body.isValid() || !q.up || q.up[1] < 0.35) { const w = q.body.isValid() ? q.wayOut(false) : P.position.clone(); this.leave(w); return null; }
    const y = q.yaw, dy = wrap(y - this.yaw); this.yaw = y; P.yaw += dy; { const s = Math.sin(dy), c = Math.cos(dy), x = v.x; v.x = x * c + v.z * s; v.z = v.z * c - x * s; }
    const s = Math.sin(y), c = Math.cos(y), W = q.S.W / 2, dx = (v.x * c - v.z * s) * dt, dz = (v.x * s + v.z * c) * dt, L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / 0.05)), was = l.clone();
    const gate = (x, z) => r.doors.some((p) => { if (!q.passable(p)) return false; const back = p.c[2] < r.z0 + 0.4; return back ? x > p.lo[0] + (p.lo[0] < 0 && p.hi[0] > 0.05 ? 0.12 : -0.05) && x < p.hi[0] + 0.05 && Math.abs(x) < r.hw - 0.12 && z < r.z0 + 0.4 : z > p.lo[2] + 0.04 && z < p.hi[2] - 0.04 && Math.sign(x) === Math.sign(p.c[0]) && Math.abs(x) > r.hw - 0.45; }), ok = (x, z) => this.G.free(x, z) || gate(x, z);
    for (let i = 0; i < n; i++) { const x = l.x + dx / n, z = l.z + dz / n; if (ok(x, z)) { l.x = x; l.z = z; } else if (ok(x, l.z)) l.x = x; else if (ok(l.x, z)) l.z = z; else { let done = false; const e = Math.hypot(dx, dz) / n; for (let k = 1; k <= 5 && !done; k++) for (const m of [1, -1]) { const u = k * CELL * m; if (Math.abs(dz) > Math.abs(dx) ? ok(l.x + u, z) && ok(l.x + e * 0.8 * m, l.z) : ok(x, l.z + u) && ok(l.x, l.z + e * 0.8 * m)) { if (Math.abs(dz) > Math.abs(dx)) l.x += e * 0.8 * m; else l.z += e * 0.8 * m; done = true; break; } } if (done || ok(l.x, l.z)) continue; const f = this.G.near(l.x, l.z); if (f) { l.x += clamp(f[0] - l.x, -0.05, 0.05); l.z += clamp(f[1] - l.z, -0.05, 0.05); } } }
    // up the step, or down again on the floor
    if (l.y < r.y0 - 0.001) { l.y = Math.min(r.y0, l.y + dt * 3.4); v.y = 0; P.grounded = true; } else { l.y += v.y * dt; if (l.y <= r.y0) { l.y = r.y0; if (v.y < -2.5) input.landed = Math.min(1.5, -v.y / 8); v.y = 0; P.grounded = true; } else P.grounded = l.y < r.y0 + 0.02 && v.y <= 0; const top = r.y1 - r.y0 - 1.66; if (l.y - r.y0 > Math.max(0, top)) { l.y = r.y0 + Math.max(0, top); v.y = Math.min(0, v.y); } }
    P.low = Math.max(0, 1.62 - (r.y1 - r.y0 - 0.12)); const w = q.world(l, _c), mv = { x: (l.x - was.x) * c + (l.z - was.z) * s, y: 0, z: (l.z - was.z) * c - (l.x - was.x) * s }; P.position.copy(w); q.quiet = 0;
    if (Math.abs(l.x) > W + 0.46 || l.z < q.model.lo[2] - 0.5) { const at = w.clone(); P.low = 0; this.leave(at); } return mv;
  }

  /* ------ friends along for the ride ------ */
  /** A friend who follows you gets in too. Returns true while that is what they are doing. */
  join(n, dt) {
    const q = this.host(), F = this.g.friends; if (!q || n.seat || !n.alive) return false; const seats = q.seats.filter((s) => s.eye && !s.drive && !s.gun && !s.who && s !== this.g.vehicles.place); if (!seats.length) return false; const t = n.body.translation(), l = q.local(_a.set(t.x, t.y, t.z), V()), S = q.S, gap = Math.max(Math.abs(l.x) - S.W / 2, Math.abs(l.z - S.mid) - S.L / 2); if (gap > 22) return false; const mine = this.g.vehicles.place && this.g.vehicles.place.eye, s = seats.sort((a, b) => (mine ? a.eye.distanceTo(mine) - b.eye.distanceTo(mine) : Math.abs(a.eye.z - this.p.z) - Math.abs(b.eye.z - this.p.z)))[0];
    if (gap < 0.85) { if (Math.abs(q.v) > 2.5) { n.moveSpeed = 0; return true; } if (q.isAir && this.g.crew) { this.g.crew.climb(n, q, s); return true; } this.seat(n, q, s); const m = n.mind; if (F && this.g.simTime > (m.rideT || 0)) { m.rideT = this.g.simTime + 25; F.say(n, ['Seat belt first.', 'Nice, a ride!', 'Where are we going?', 'I call the good seat.', 'Drive carefully, okay?'][Math.floor(Math.random() * 5)]); } return true; }
    const bv = n.body.linvel(), M = n.mind; M.blk = Math.hypot(bv.x, bv.z) < 0.35 ? (M.blk || 0) + dt : Math.max(0, (M.blk || 0) - dt); if (M.blk > 0.9) { M.blk = 0; M.flip = this.g.simTime + 4; M.side = l.x < 0 ? 1 : -1; } const round = M.flip > this.g.simTime, sx = round ? M.side : l.x < 0 ? -1 : 1, w = q.world(_b.set(sx * (S.W / 2 + 0.5), 0, clamp(s.eye.z, q.model.lo[2] + 0.5, q.model.hi[2] - 0.5)), _b); if (round || gap > 5 || Math.abs(l.x) < S.W / 2 + 0.2) { F.go(n, w.x, w.z, dt, gap > 6 ? 5.6 : 3, 0.3); return true; } const ex = w.x - t.x, ez = w.z - t.z, el = Math.hypot(ex, ez) || 1; n.state = 'social'; n.moveDir.set(ex / el, 0, ez / el); n.moveSpeed = 2.6; n.yawTarget = Math.atan2(ex, ez); return true;
  }
  seat(n, q, s) { const R = this.g.RAPIER; if (n.seat) this.unseat(n); n.seat = { q, s }; s.who = n; this.riders.add(n); n.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true); n.capsule.setCollisionGroups(igroups(GROUP.NPC, 0)); n.moveSpeed = 0; }
  /** Out of the seat; `loose` when the body has already gone limp. */
  unseat(n, loose = false) {
    const e = n.seat; if (!e) return; n.seat = null; if (e.s.who === n) e.s.who = null; this.riders.delete(n); if (!n.body || !n.body.isValid()) return; const R = this.g.RAPIER; n.body.setBodyType(R.RigidBodyType.Dynamic, true); n.capsule.setCollisionGroups(igroups(GROUP.NPC, GROUP.STATIC | GROUP.PLAYER | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP | GROUP.DEBRIS)); const q = e.q; if (loose) return;
    const at = q.body.isValid() ? q.wayOut(false, e.s.eye) : n.root.position; n.body.setTranslation({ x: at.x, y: at.y + 0.02, z: at.z }, true); n.body.setRotation({ x: 0, y: Math.sin(n.yaw / 2), z: 0, w: Math.cos(n.yaw / 2) }, true); n.body.setLinvel({ x: 0, y: 0, z: 0 }, true); n.gait.reset(); n.syncRoot();
  }
  /** The sitting pose, once per frame for everybody in a seat. */
  posed(n, dt) {
    if (n.seat.way && this.g.crew && n.seat.q.body.isValid()) { this.g.crew.stepIn(n, dt); return; }
    const { q, s } = n.seat, P = n.parts, g = this.g, now = g.simTime; if (!q.body.isValid()) { this.unseat(n); return; } const e = Car.O2, F = fitOf(q.model, s); q.bend(s.eye.x, s.eye.y, s.eye.z, e); const at = _a.set(s.eye.x + e[0], Math.max(0.2, s.seat + e[1]), s.eye.z + e[2]); at.x += F.side; at.x += Math.sin(s.yaw) * 0.02; at.z += Math.cos(s.yaw) * 0.02; at.y -= LEG.hip - 0.09 + F.sink; q.world(at.clone(), at); _q.copy(q.body.rotation()).multiply(_p.setFromAxisAngle(UP, s.yaw)); n.root.position.copy(at); n.root.quaternion.copy(_q); n.body.setNextKinematicTranslation({ x: at.x, y: at.y, z: at.z }); n.body.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }); n.yaw = n.yawTarget = q.yaw + s.yaw; n.moveSpeed = 0;
    const ac = q.acc, lx = clamp((ac.x * Math.cos(n.yaw) - ac.z * Math.sin(n.yaw)) * 0.012, -0.22, 0.22), lz = clamp((ac.x * Math.sin(n.yaw) + ac.z * Math.cos(n.yaw)) * 0.012, -0.2, 0.2), S = n.sway ||= [0, 0], k = Math.min(1, dt * 6); S[0] += (lx - S[0]) * k; S[1] += (lz - S[1]) * k; P.torso.position.y = BODY.torsoY; P.torso.rotation.set(-0.06 - F.lean - S[1], 0, S[0]);
    for (const f of n.gait.feet) { const T = P['thigh' + f.s], H = P['shin' + f.s], O = P['foot' + f.s]; T.position.y = LEG.hip; T.rotation.set(-1.42, 0, f.side * 0.08); H.rotation.set(F.shin, 0, 0); O.rotation.set(0.04, 0, 0); }
    const T = { upperArmL: { a: -0.42, r: 0.1 }, upperArmR: { a: -0.42, r: -0.1 }, foreArmL: { a: -0.95, r: 0 }, foreArmR: { a: -0.95, r: 0 }, head: { a: F.lean * 0.8, r: 0 } }; if (s.drive) { T.upperArmL.a = T.upperArmR.a = -1.05 + F.arm; T.foreArmL.a = T.foreArmR.a = -0.42; } const p = g.camera.position, look = wrap(Math.atan2(p.x - at.x, p.z - at.z) - n.yaw), m = n.mind; T.head.r = m && (m.talkT > now || (now + n.seed) % 11 < 3) ? clamp(look, -1.1, 1.1) : Math.sin(now * 0.3 + n.seed) * 0.35; if (m && m.talkT > now) { T.upperArmL.a -= 0.2 + Math.sin(now * 5) * 0.12; T.foreArmL.a -= 0.3; } if (m && m.handsT > now && g.friends) g.friends.pose(n, T, now);
    for (const i of Object.keys(T)) { const L = n.limb[i]; L.a += (T[i].a - L.a) * Math.min(1, dt * 8); L.r += (T[i].r - L.r) * Math.min(1, dt * 8); L.w = L.rw = 0; } if (!n.limpArm.L) { P.upperArmL.rotation.set(n.limb.upperArmL.a, 0, Math.max(0.02, n.limb.upperArmL.r)); P.foreArmL.rotation.set(Math.min(0, n.limb.foreArmL.a), 0, 0); } if (!n.limpArm.R) { P.upperArmR.rotation.set(n.limb.upperArmR.a, 0, Math.min(-0.02, n.limb.upperArmR.r)); P.foreArmR.rotation.set(Math.min(0, n.limb.foreArmR.a), 0, 0); } P.head.rotation.set(n.limb.head.a, n.limb.head.r, 0); n.syncColliders();
    // a bad crash throws people out of their seats
    if (q.body.isValid() && Math.hypot(ac.x, ac.y, ac.z) > 150 && Math.random() < 0.3) { const v = q.body.linvel(); n.toRagdoll('ram', { living: true }); if (n.ragdoll) for (const b of Object.values(n.ragdoll.parts)) if (b.body.isValid()) b.body.setLinvel({ x: v.x, y: v.y + 0.5, z: v.z }, true); }
  }
  frame(dt) {
    const h = this.host(); for (const n of [...this.riders]) { if (!n.alive || !n.body || !n.body.isValid() || !n.seat.q.body.isValid()) { this.unseat(n, true); continue; } const m = n.mind, stay = m && m.order && m.order.k !== 'follow'; if (n.seat.q !== h && !n.seat.keep && Math.abs(n.seat.q.v) < 1.5 && !(m && m.order && m.order.k === 'stay')) this.unseat(n); else if (stay && !n.seat.keep && m.order.k !== 'stay' && Math.abs(n.seat.q.v) < 1.5) this.unseat(n); } this.spray(dt);
  }

  /* ------ the mounted guns ------ */
  aim(q, s, dt, c) {
    const T = q.tur ||= { y: 0, p: 0, ty: 0, tp: 0, cd: 0, heat: 0 }, P = this.g.player, w = !!q.model.h.water; const d = _a.set(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch)).applyQuaternion(_q.copy(q.body.rotation()).invert()); T.ty = wrap(Math.atan2(d.x, d.z)); if (w) T.ty = clamp(T.ty, -2.4, 2.4); T.ty = T.y + wrap(T.ty - T.y); T.tp = clamp(Math.asin(clamp(d.y, -1, 1)) + (w ? 0.1 : 0), w ? -0.25 : -0.3, w ? 1.1 : 0.9); if (!(c.fire || c.fireHold)) return; if (q.gone.has(q.model.parts.get(w ? 'cannon' : 'gun'))) return; if (w) this.water(q, dt); else if (T.cd <= 0) this.shot(q, T);
  }
  shot(q, T) {
    const g = this.g, W = g.weapons, at = V(), dir = V(); T.cd = 60 / HEAVY.rpm; T.heat = Math.min(3, T.heat + 0.12); q.muzzle(at, dir); const s = 0.004 + T.heat * 0.004; dir.x += rand(-s, s); dir.y += rand(-s, s); dir.z += rand(-s, s); dir.normalize(); const ray = W.raycastRay; ray.origin.x = at.x; ray.origin.y = at.y; ray.origin.z = at.z; ray.dir.x = dir.x; ray.dir.y = dir.y; ray.dir.z = dir.z; const hit = g.world.castRayAndGetNormal(ray, 500, true, undefined, W.rayGroups, g.pCol, q.body), toi = hit ? hit.timeOfImpact ?? hit.toi : 500, point = at.clone().addScaledVector(dir, toi), keep = W.def;
    W.def = { ...(WEAPONS.carbine || {}), ...HEAVY }; try { W.processHit({ dir, point, water: false, collider: hit ? hit.collider : null, normal: hit ? V(hit.normal.x, hit.normal.y, hit.normal.z) : V(0, 1, 0), toi }); } finally { W.def = keep; } if (Math.random() < 0.7) W.tracer(at, point); W.npcShotFX('rifle', at, dir); g.player.addRecoil(rand(0.001, 0.004), rand(-0.003, 0.003)); q.body.applyImpulseAtPoint({ x: -dir.x * 12, y: 0, z: -dir.z * 12 }, at, true); g.characters.onGunfire(at, false);
  }
  water(q, dt) { this.jet = (this.jet || 0) + dt; const v = q.body.linvel(), two = !!q.muzzle2, G = [[V(), V()]]; q.muzzle(...G[0]); if (two) { G.push([V(), V()]); q.muzzle2(...G[1]); } while (this.jet > 0.022) { this.jet -= 0.022; for (const [at, dir] of G) { if (this.drops.length > (two ? 210 : 90)) this.drops.shift(); const s = 0.012; this.drops.push({ p: at.clone().addScaledVector(dir, rand(0, 0.5)), v: V(dir.x + rand(-s, s), dir.y + rand(-s, s), dir.z + rand(-s, s)).multiplyScalar(two ? 34 : 29).add(_b.set(v.x, v.y, v.z)), t: 0 }); } } this.g.vehicles.cars.snd.bed('jet', 0.7, G[0][0], 1); }
  /** The water itself: long glassy lumps, each stretched along its own flight. */
  stream() {
    const T = this.g.THREE, D = this.drops; if (!this.jetM) { this.jetM = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({ color: 0xd6ecf5, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false }), 224); this.jetM.frustumCulled = false; this.jetO = new T.Object3D(); this.jetZ = new T.Vector3(0, 0, 1); }
    if (this.jetM.parent !== this.g.scene) this.g.scene.add(this.jetM); const o = this.jetO, n = Math.min(224, D.length);
    for (let i = 0; i < n; i++) { const e = D[i], w = 0.045 + e.t * 0.16; o.position.copy(e.p); o.quaternion.setFromUnitVectors(this.jetZ, _a.copy(e.v).normalize()); o.scale.set(w, w, 0.42 + e.t * 0.25); o.updateMatrix(); this.jetM.setMatrixAt(i, o.matrix); } this.jetM.count = n; this.jetM.visible = n > 0; this.jetM.instanceMatrix.needsUpdate = true;
  }
  /** Lumps of water in flight: they arc, burst on what they hit, shove it and put out flames. */
  spray(dt) {
    if (!this.drops.length && !(this.jetM && this.jetM.count)) return; this.stream();
    const g = this.g, D = this.drops, ray = this.ray ||= new g.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), puff = (p, v, s0, s1, a, life) => g.fx.smoke.spawn({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, life, s0, s1, a0: a, a1: 0, color: [0.86, 0.93, 0.98], drag: 0.4, grav: 9, rotV: rand(-1, 1) });
    for (let i = D.length - 1; i >= 0; i--) {
      const e = D[i]; e.t += dt; e.v.y -= 9.81 * dt; const L = e.v.length() * dt; if (L < 1e-5) continue; _a.copy(e.v).normalize(); ray.origin.x = e.p.x; ray.origin.y = e.p.y; ray.origin.z = e.p.z; ray.dir.x = _a.x; ray.dir.y = _a.y; ray.dir.z = _a.z; const hit = g.world.castRayAndGetNormal(ray, L, true, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, g.pCol, this.host() ? this.host().body : undefined);
      if (hit) { const t = hit.timeOfImpact ?? hit.toi, p = e.p.clone().addScaledVector(_a, t), n = hit.normal, f = g.colliderInfo.get(hit.collider.handle); for (let k = 0; k < 2; k++) puff(p, _b.set(n.x * 2 + rand(-2, 2), n.y * 2 + rand(0.5, 2.5), n.z * 2 + rand(-2, 2)), 0.08, 0.5, 0.3, rand(0.3, 0.6)); if (f && f.prop && f.prop.body.isValid() && f.prop.body.isDynamic()) { f.prop.body.applyImpulseAtPoint({ x: _a.x * 9, y: _a.y * 9, z: _a.z * 9 }, p, true); if (f.prop.car) f.prop.car.wakeUp(); } else if (f && f.npc && f.npc.alive && !f.npc.seat) { const b = f.npc.body; b.applyImpulse({ x: _a.x * 26, y: 6, z: _a.z * 26 }, true); f.npc.soaked = (f.npc.soaked || 0) + 1; if (f.npc.soaked > 5) { f.npc.soaked = 0; f.npc.toRagdoll('ram', { living: true }); } } if (g.fires) g.fires.douse(p, 1.3, 0.12); D.splice(i, 1); continue; }
      e.p.addScaledVector(e.v, dt); const wl = MAP.pools.length ? waterTop(e.p.x, e.p.z) : -900; if (e.p.y < wl) { if (Math.random() < 0.18) g.map.splash(e.p.x, e.p.z, 0.22); puff(_c.set(e.p.x, wl + 0.05, e.p.z), _b.set(rand(-1, 1), rand(1, 2.6), rand(-1, 1)), 0.12, 0.6, 0.35, 0.5); D.splice(i, 1); continue; } if (e.p.y < -60 || e.t > 5) { D.splice(i, 1); continue; } puff(e.p, _b.copy(e.v).multiplyScalar(0.55), 0.09 + e.t * 0.12, 0.22 + e.t * 0.3, 0.42, 0.16);
    }
  }
  clear() { for (const n of [...this.riders]) this.unseat(n); if (this.car) this.leave(null); this.drops.length = 0; }
}
void MAP; void THIN;
