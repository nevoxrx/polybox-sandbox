// meshops.js - geometry surgery on "soups": plain triangle lists that can be cut, dented, bent, torn
// and shattered while the game runs. A soup is { n, P, N, C, U } with n vertices (three per triangle).
// Meshes are cut up as connected solids, so hollow things stay hollow and cut faces get real caps.
import * as THREE from 'three';

const Q = 5e4;                                    // positions are matched on a 0.02 mm grid
const hash3 = (x, y, z) => ((Math.round(x * Q) * 73856093) ^ (Math.round(y * Q) * 19349663) ^ (Math.round(z * Q) * 83492791)) | 0;
const keyOf = (x, y, z) => Math.round(x * Q) + ',' + Math.round(y * Q) + ',' + Math.round(z * Q);

/** Growing buffers for building soups. */
export class SoupBuilder {
  constructor(cap = 384) { this.n = 0; this.cap = cap; this.P = new Float32Array(cap * 3); this.N = new Float32Array(cap * 3); this.C = new Float32Array(cap * 3); this.U = new Float32Array(cap * 2); }
  grow(m) {
    if (this.n + m <= this.cap) return;
    while (this.cap < this.n + m) this.cap = Math.ceil(this.cap * 1.7);
    for (const [k, w] of [['P', 3], ['N', 3], ['C', 3], ['U', 2]]) { const a = new Float32Array(this.cap * w); a.set(this[k].subarray(0, this.n * w)); this[k] = a; }
  }
  /** Copy vertex i of soup s. */
  copy(s, i) {
    this.grow(1); const j = this.n++;
    this.P[j * 3] = s.P[i * 3]; this.P[j * 3 + 1] = s.P[i * 3 + 1]; this.P[j * 3 + 2] = s.P[i * 3 + 2];
    this.N[j * 3] = s.N[i * 3]; this.N[j * 3 + 1] = s.N[i * 3 + 1]; this.N[j * 3 + 2] = s.N[i * 3 + 2];
    this.C[j * 3] = s.C[i * 3]; this.C[j * 3 + 1] = s.C[i * 3 + 1]; this.C[j * 3 + 2] = s.C[i * 3 + 2];
    this.U[j * 2] = s.U[i * 2]; this.U[j * 2 + 1] = s.U[i * 2 + 1];
  }
  /** Interpolated vertex between a and b. */
  mix(s, a, b, t) {
    this.grow(1); const j = this.n++;
    for (const k of ['P', 'N', 'C']) { const A = s[k], O = this[k]; for (let c = 0; c < 3; c++) O[j * 3 + c] = A[a * 3 + c] + (A[b * 3 + c] - A[a * 3 + c]) * t; }
    this.U[j * 2] = s.U[a * 2] + (s.U[b * 2] - s.U[a * 2]) * t; this.U[j * 2 + 1] = s.U[a * 2 + 1] + (s.U[b * 2 + 1] - s.U[a * 2 + 1]) * t;
  }
  vert(p, n, c, u, v) {
    this.grow(1); const j = this.n++;
    this.P[j * 3] = p.x; this.P[j * 3 + 1] = p.y; this.P[j * 3 + 2] = p.z; this.N[j * 3] = n.x; this.N[j * 3 + 1] = n.y; this.N[j * 3 + 2] = n.z;
    this.C[j * 3] = this.C[j * 3 + 1] = this.C[j * 3 + 2] = c; this.U[j * 2] = u; this.U[j * 2 + 1] = v;
  }
  tri(a, b, c, shade = 0.9, tile = 0.5) {
    const n = _n.subVectors(b, a).cross(_t.subVectors(c, a));
    if (n.lengthSq() < 1e-16) return;
    n.normalize();
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (const p of [a, b, c]) this.vert(p, n, shade, (ax >= ay && ax >= az ? p.z : p.x) / tile, (ay >= ax && ay >= az ? p.z : p.y) / tile);
  }
  done() { const n = this.n; return { n, P: this.P.slice(0, n * 3), N: this.N.slice(0, n * 3), C: this.C.slice(0, n * 3), U: this.U.slice(0, n * 2) }; }
}
const _n = new THREE.Vector3(), _t = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();

/** Unpack a BufferGeometry into a soup. */
export function soupOf(geo) {
  const g = geo.attributes, ix = geo.index, n = ix ? ix.count : g.position.count;
  const s = { n, P: new Float32Array(n * 3), N: new Float32Array(n * 3), C: new Float32Array(n * 3), U: new Float32Array(n * 2) };
  for (let j = 0; j < n; j++) {
    const i = ix ? ix.getX(j) : j;
    s.P[j * 3] = g.position.getX(i); s.P[j * 3 + 1] = g.position.getY(i); s.P[j * 3 + 2] = g.position.getZ(i);
    if (g.normal) { s.N[j * 3] = g.normal.getX(i); s.N[j * 3 + 1] = g.normal.getY(i); s.N[j * 3 + 2] = g.normal.getZ(i); }
    const c = g.color; s.C[j * 3] = c ? c.getX(i) : 1; s.C[j * 3 + 1] = c ? c.getY(i) : 1; s.C[j * 3 + 2] = c ? c.getZ(i) : 1;
    if (g.uv) { s.U[j * 2] = g.uv.getX(i); s.U[j * 2 + 1] = g.uv.getY(i); }
  }
  return s;
}

/** Pack several soups into one BufferGeometry, optionally recentred. */
export function geometryOf(list, ox = 0, oy = 0, oz = 0) {
  let n = 0; for (const s of list) n += s.n;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), U = new Float32Array(n * 2);
  let o = 0;
  for (const s of list) {
    P.set(s.P, o * 3); N.set(s.N, o * 3); C.set(s.C, o * 3); U.set(s.U, o * 2); o += s.n;
  }
  if (ox || oy || oz) for (let i = 0; i < n; i++) { P[i * 3] -= ox; P[i * 3 + 1] -= oy; P[i * 3 + 2] -= oz; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.computeBoundingSphere();
  return g;
}

export function shiftSoup(s, x, y, z) { for (let i = 0; i < s.n; i++) { s.P[i * 3] += x; s.P[i * 3 + 1] += y; s.P[i * 3 + 2] += z; } }

/** Keep only the triangles listed. */
export function pickTris(s, tris) { const B = new SoupBuilder(tris.length * 3 + 3); for (const t of tris) for (let k = 0; k < 3; k++) B.copy(s, t * 3 + k); return B.done(); }

/** Connected solids of a soup: an array of triangle-index lists. */
export function components(s) {
  const nt = s.n / 3, ids = new Map(), vid = new Int32Array(s.n);
  for (let i = 0; i < s.n; i++) { const k = keyOf(s.P[i * 3], s.P[i * 3 + 1], s.P[i * 3 + 2]); let v = ids.get(k); if (v === undefined) { v = ids.size; ids.set(k, v); } vid[i] = v; }
  const par = new Int32Array(ids.size); for (let i = 0; i < par.length; i++) par[i] = i;
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < nt; t++) { const a = find(vid[t * 3]); par[find(vid[t * 3 + 1])] = a; par[find(vid[t * 3 + 2])] = find(a); }
  const out = new Map();
  for (let t = 0; t < nt; t++) { const r = find(vid[t * 3]); let l = out.get(r); if (!l) out.set(r, l = []); l.push(t); }
  return [...out.values()];
}

export function boundsOf(s, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]) {
  for (let i = 0; i < s.n; i++) for (let k = 0; k < 3; k++) { const v = s.P[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  return { lo, hi };
}
export function areaOf(s) {
  let A = 0; const P = s.P;
  for (let i = 0; i < s.n * 3; i += 9) {
    const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
    A += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return A;
}

/** Main axes of a set of soups (area-independent, vertex based): { c, ax: [long, mid, short], ext } */
export function principal(soups) {
  let n = 0; const c = new THREE.Vector3();
  for (const s of soups) { for (let i = 0; i < s.n; i++) { c.x += s.P[i * 3]; c.y += s.P[i * 3 + 1]; c.z += s.P[i * 3 + 2]; } n += s.n; }
  c.multiplyScalar(1 / Math.max(1, n));
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (const s of soups) for (let i = 0; i < s.n; i++) { const x = s.P[i * 3] - c.x, y = s.P[i * 3 + 1] - c.y, z = s.P[i * 3 + 2] - c.z; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; }
  const power = (m, skip) => {
    const v = new THREE.Vector3(0.577, 0.523, 0.627); if (skip) v.addScaledVector(skip, -v.dot(skip)).normalize();
    for (let k = 0; k < 40; k++) { v.set(m[0] * v.x + m[1] * v.y + m[2] * v.z, m[1] * v.x + m[3] * v.y + m[4] * v.z, m[2] * v.x + m[4] * v.y + m[5] * v.z); if (skip) v.addScaledVector(skip, -v.dot(skip)); const l = v.length(); if (l < 1e-14) { v.set(1, 0, 0); if (skip) { if (Math.abs(skip.x) > 0.8) v.set(0, 1, 0); v.addScaledVector(skip, -v.dot(skip)).normalize(); } break; } v.multiplyScalar(1 / l); }
    return v;
  };
  const m = [xx, xy, xz, yy, yz, zz];
  const a = snapAxis(power(m, null)), b = snapAxis(power(m, a)); b.addScaledVector(a, -b.dot(a)).normalize(); const d = new THREE.Vector3().crossVectors(a, b);
  let ax = [a, b, d].map((v) => { const [l, h] = spanOf(soups, v); return { v, l, h, e: h - l }; }).sort((p, q) => q.e - p.e);
  return { c, ax };
}
// a direction within a few degrees of a coordinate axis is that axis (most props are built square)
function snapAxis(v) { for (const k of ['x', 'y', 'z']) if (Math.abs(v[k]) > 0.985) { const s = Math.sign(v[k]); v.set(0, 0, 0); v[k] = s; } return v; }
export function spanOf(soups, v) {
  let l = Infinity, h = -Infinity;
  for (const s of soups) for (let i = 0; i < s.n; i++) { const d = s.P[i * 3] * v.x + s.P[i * 3 + 1] * v.y + s.P[i * 3 + 2] * v.z; if (d < l) l = d; if (d > h) h = d; }
  return [l, h];
}

const segDist2 = (P, a, b, c) => {
  const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3] - ax, by = P[b * 3 + 1] - ay, bz = P[b * 3 + 2] - az, cx = c.x - ax, cy = c.y - ay, cz = c.z - az;
  const l2 = bx * bx + by * by + bz * bz; let t = l2 > 0 ? (cx * bx + cy * by + cz * bz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = cx - bx * t, y = cy - by * t, z = cz - bz * t; return x * x + y * y + z * z;
};
/** Split every edge longer than `maxE` that `near` accepts, on both sides alike, so no cracks open up. */
export function refine(s, maxE, near, maxTris = 2600, passes = 6) {
  const m2 = maxE * maxE;
  for (let pass = 0; pass < passes; pass++) {
    const nt = s.n / 3, P = s.P;
    const long = (a, b) => { const x = P[a * 3] - P[b * 3], y = P[a * 3 + 1] - P[b * 3 + 1], z = P[a * 3 + 2] - P[b * 3 + 2]; return x * x + y * y + z * z > m2 && near(P, a, b); };
    let hits = 0; const mark = new Uint8Array(nt);
    for (let t = 0; t < nt; t++) { const i = t * 3; const k = (long(i, i + 1) ? 1 : 0) | (long(i + 1, i + 2) ? 2 : 0) | (long(i + 2, i) ? 4 : 0); if (k) { mark[t] = k; hits++; } }
    if (!hits || nt + hits * 2.2 > maxTris) return s;
    const B = new SoupBuilder(s.n + hits * 8);
    // midpoints are always taken from the lexically smaller end, so both neighbours get the same bits
    const mid = (a, b) => { const flip = P[a * 3] !== P[b * 3] ? P[a * 3] > P[b * 3] : P[a * 3 + 1] !== P[b * 3 + 1] ? P[a * 3 + 1] > P[b * 3 + 1] : P[a * 3 + 2] > P[b * 3 + 2]; if (flip) B.mix(s, b, a, 0.5); else B.mix(s, a, b, 0.5); };
    for (let t = 0; t < nt; t++) {
      const a = t * 3, b = a + 1, c = a + 2, k = mark[t];
      if (!k) { B.copy(s, a); B.copy(s, b); B.copy(s, c); continue; }
      if (k === 7) { B.copy(s, a); mid(a, b); mid(c, a); mid(a, b); B.copy(s, b); mid(b, c); mid(c, a); mid(b, c); B.copy(s, c); mid(a, b); mid(b, c); mid(c, a); continue; }
      // rotate so the pattern starts on a split edge
      const R = [[a, b, c, k], [b, c, a, (k >> 1) | ((k & 1) << 2)], [c, a, b, (k >> 2) | ((k & 3) << 1)]];
      const one = R.find((r) => r[3] === 1);
      if (one) { const [x, y, z] = one; B.copy(s, x); mid(x, y); B.copy(s, z); mid(x, y); B.copy(s, y); B.copy(s, z); continue; }
      const [x, y, z] = R.find((r) => r[3] === 3);           // edges xy and yz split
      B.copy(s, x); mid(x, y); B.copy(s, z); mid(x, y); mid(y, z); B.copy(s, z); mid(x, y); B.copy(s, y); mid(y, z);
    }
    s = B.done();
  }
  return s;
}
export const nearPoint = (c, r) => { const r2 = r * r; return (P, a, b) => segDist2(P, a, b, c) < r2; };
export const nearPlane = (v, d, w) => (P, a, b) => { const x = P[a * 3] * v.x + P[a * 3 + 1] * v.y + P[a * 3 + 2] * v.z - d, y = P[b * 3] * v.x + P[b * 3 + 1] * v.y + P[b * 3 + 2] * v.z - d; return Math.min(x, y) < w && Math.max(x, y) > -w; };

/** Fresh normals around a deformed spot: smooth across shallow angles, sharp across creases. */
export function relight(s, c, r, crease = 0.62) {
  const nt = s.n / 3, P = s.P, r2 = r * r * 2.6, w2 = r * r * 1.7, faces = [], at = new Map();
  for (let t = 0; t < nt; t++) {
    const i = t * 9; let near = false;
    for (let k = 0; k < 3; k++) { const x = P[i + k * 3] - c.x, y = P[i + k * 3 + 1] - c.y, z = P[i + k * 3 + 2] - c.z; if (x * x + y * y + z * z < r2) { near = true; break; } }
    if (!near) continue;
    _a.set(P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]); _b.set(P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]); _c.crossVectors(_a, _b);
    const l = _c.length() || 1e-12, f = { t, x: _c.x / l, y: _c.y / l, z: _c.z / l, a: l }; faces.push(f);
    for (let k = 0; k < 3; k++) { const h = hash3(P[i + k * 3], P[i + k * 3 + 1], P[i + k * 3 + 2]); let L = at.get(h); if (!L) at.set(h, L = []); L.push(f); }
  }
  for (const f of faces) for (let k = 0; k < 3; k++) {
    const i = f.t * 9 + k * 3, x = P[i] - c.x, y = P[i + 1] - c.y, z = P[i + 2] - c.z; if (x * x + y * y + z * z > w2) continue;
    let nx = 0, ny = 0, nz = 0;
    for (const g of at.get(hash3(P[i], P[i + 1], P[i + 2]))) if (g.x * f.x + g.y * f.y + g.z * f.z > crease) { nx += g.x * g.a; ny += g.y * g.a; nz += g.z * g.a; }
    const l = Math.hypot(nx, ny, nz) || 1; s.N[i] = nx / l; s.N[i + 1] = ny / l; s.N[i + 2] = nz / l;
  }
}

/** Repeatable smooth noise, -1..1. */
export function noise3(x, y, z, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const h = (i, j, k) => { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647) ^ Math.imul(seed + 17, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1; };
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h(xi, yi, zi), h(xi + 1, yi, zi), u), L(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v), L(L(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), L(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w);
}

/** Push a dimple into the soup at c along dir, with crumple ridges round it. Returns true if anything moved. */
export function dent(s, c, dir, r, depth, crumple = 0.35, seed = 1, sheet = false) {
  const P = s.P, C = s.C, r2 = r * r, f = 5.5 / r; let moved = false;
  for (let i = 0; i < s.n; i++) {
    const x = P[i * 3] - c.x, y = P[i * 3 + 1] - c.y, z = P[i * 3 + 2] - c.z;
    // the dimple reaches further along the surface than through the part, so the far wall stays put
    const h = x * dir.x + y * dir.y + z * dir.z, d2 = x * x + y * y + z * z + (sheet ? -h * h : h * h * 3);
    if (d2 >= r2) continue;
    const q = 1 - d2 / r2, k = q * q * depth, w = q * depth * crumple;
    const a = noise3(P[i * 3] * f, P[i * 3 + 1] * f, P[i * 3 + 2] * f, seed), b = noise3(P[i * 3 + 2] * f, P[i * 3] * f, P[i * 3 + 1] * f, seed + 5);
    const e = noise3(P[i * 3 + 1] * f, P[i * 3 + 2] * f, P[i * 3] * f, seed + 9);
    // creases fold: ridges come from the absolute value of the noise
    const rid = (0.5 - Math.abs(a)) * w * 1.6;
    P[i * 3] += dir.x * (k + rid) + b * w * 0.45; P[i * 3 + 1] += dir.y * (k + rid) + e * w * 0.45; P[i * 3 + 2] += dir.z * (k + rid) + a * w * 0.45;
    const sh = 1 - Math.min(0.3, q * 0.22 * (0.4 + Math.abs(a))); C[i * 3] *= sh; C[i * 3 + 1] *= sh; C[i * 3 + 2] *= sh;
    moved = true;
  }
  return moved;
}

/** Bend everything beyond the plane at `s0` along axis v about pivot axis k by `angle`, over a transition of width w. */
export function bend(s, v, k, p0, angle, w) {
  const q = new THREE.Quaternion(), P = s.P, N = s.N;
  for (let i = 0; i < s.n; i++) {
    _a.set(P[i * 3] - p0.x, P[i * 3 + 1] - p0.y, P[i * 3 + 2] - p0.z);
    const d = _a.dot(v), t = Math.max(-1, Math.min(1, d / w)), g = Math.sin(t * Math.PI / 2) * angle / 2;
    q.setFromAxisAngle(k, g);
    // rotate about the point on the neutral axis where the transition for this slice starts
    const lim = Math.max(-w, Math.min(w, d)) * 0.35; _b.copy(v).multiplyScalar(lim); _a.sub(_b).applyQuaternion(q).add(_b);
    P[i * 3] = _a.x + p0.x; P[i * 3 + 1] = _a.y + p0.y; P[i * 3 + 2] = _a.z + p0.z;
    _c.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyQuaternion(q); N[i * 3] = _c.x; N[i * 3 + 1] = _c.y; N[i * 3 + 2] = _c.z;
  }
}

const NONE = { n: 0 };
/** Split one soup by the sign of f, collecting the cut edges in segs. `one`: only the negative side is wanted. */
function split(s, f, segs, one = false) {
  const nt = s.n / 3, F = new Float32Array(s.n); let up = 0;
  for (let i = 0; i < s.n; i++) { F[i] = f(s.P[i * 3], s.P[i * 3 + 1], s.P[i * 3 + 2]); if (Math.abs(F[i]) < 1e-6) F[i] = 1e-6; if (F[i] > 0) up++; }
  if (one && !up) return [s, NONE]; if (one && up === s.n) return [NONE, s]; const A = new SoupBuilder(s.n + 6), B = one ? VOID : new SoupBuilder(s.n + 6);
  const at = (a, b) => { if (F[a] > F[b]) { const t = a; a = b; b = t; } const t = F[a] / (F[a] - F[b]); return new THREE.Vector3(s.P[a * 3] + (s.P[b * 3] - s.P[a * 3]) * t, s.P[a * 3 + 1] + (s.P[b * 3 + 1] - s.P[a * 3 + 1]) * t, s.P[a * 3 + 2] + (s.P[b * 3 + 2] - s.P[a * 3 + 2]) * t); };
  for (let t = 0; t < nt; t++) {
    const i = t * 3, k = (F[i] > 0 ? 1 : 0) | (F[i + 1] > 0 ? 2 : 0) | (F[i + 2] > 0 ? 4 : 0);
    if (k === 0) { for (let j = 0; j < 3; j++) A.copy(s, i + j); continue; }
    if (k === 7) { for (let j = 0; j < 3; j++) B.copy(s, i + j); continue; }
    const lone = k === 1 || k === 6 ? 0 : k === 2 || k === 5 ? 1 : 2, x = i + lone, y = i + (lone + 1) % 3, z = i + (lone + 2) % 3;
    const S = F[x] > 0 ? B : A, O = F[x] > 0 ? A : B, ty = F[x] / (F[x] - F[y]), tz = F[x] / (F[x] - F[z]);
    S.copy(s, x); S.mix(s, x, y, ty); S.mix(s, x, z, tz);
    O.mix(s, x, y, ty); O.copy(s, y); O.copy(s, z); O.mix(s, x, y, ty); O.copy(s, z); O.mix(s, x, z, tz);
    // the cut edge, oriented so the boundary runs consistently round the hole
    if (segs) { const p = at(x, y), q = at(x, z); if (p.distanceToSquared(q) > 1e-12) segs.push(F[x] > 0 ? [p, q] : [q, p]); }
  }
  return [A.done(), one ? { n: up } : B.done()];
}
const VOID = { copy() {}, mix() {}, tri() {}, done: () => NONE };

/**
 * Cut a solid, given as a Map of material key -> soup, where the scalar field f changes sign. Returns
 * [negative side, positive side] as Maps, each closed by a cap under `capKey` (null leaves it open).
 * `axis` is the direction the caps face; `spike` adds torn fibres standing out of them.
 */
export function cut(parts, f, axis, { capKey = null, shade = 0.95, tile = 0.5, spike = null, one = false } = {}) {
  const segs = capKey ? [] : null, neg = new Map(), pos = new Map();
  for (const [k, s] of parts) { const [a, b] = split(s, f, segs, one); if (a.n) neg.set(k, a); if (b.n) pos.set(k, b); }
  if (!segs || !segs.length || !neg.size || !pos.size) return [neg, pos];
  const tris = capTris(segs, axis), CA = new SoupBuilder(tris.length * 3 + 60), CB = one ? VOID : new SoupBuilder(tris.length * 3 + 60);
  for (const [a, b, c] of tris) {
    const fwd = _n.subVectors(b, a).cross(_t.subVectors(c, a)).dot(axis) > 0;
    if (fwd) { CA.tri(a, b, c, shade, tile); CB.tri(a, c, b, shade, tile); } else { CA.tri(a, c, b, shade, tile); CB.tri(a, b, c, shade, tile); }
  }
  if (spike && tris.length) for (const [BB, sg] of [[CA, 1], [CB, -1]]) for (let i = 0; i < spike.count; i++) {
    const [a, b, c] = tris[Math.floor(Math.random() * tris.length)]; let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const p = new THREE.Vector3().copy(a).addScaledVector(_a.subVectors(b, a), u).addScaledVector(_b.subVectors(c, a), v);
    const L = spike.len * (0.35 + Math.random() * 0.85), w = spike.w * (0.5 + Math.random()), e1 = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).cross(axis).normalize(), e2 = new THREE.Vector3().crossVectors(axis, e1);
    const base = p.clone().addScaledVector(axis, -sg * L * 0.25), tip = p.clone().addScaledVector(axis, sg * L).addScaledVector(e1, (Math.random() - 0.5) * L * 0.25).addScaledVector(e2, (Math.random() - 0.5) * L * 0.25);
    const r = [0, 1, 2].map((j) => base.clone().addScaledVector(e1, Math.cos(j * 2.094) * w).addScaledVector(e2, Math.sin(j * 2.094) * w * 0.5));
    for (let j = 0; j < 3; j++) { const m = r[(j + 1) % 3]; if (sg > 0) BB.tri(r[j], m, tip, shade, tile); else BB.tri(m, r[j], tip, shade, tile); }
  }
  for (const [side, C] of [[neg, CA], [pos, CB]]) if (C.n) { const q = C.done(); side.set(capKey, side.has(capKey) ? joinSoups([side.get(capKey), q]) : q); }
  return [neg, pos];
}

/** Chain cut edges into loops and fill them, holes included. */
function capTris(segs, axis) {
  const from = new Map(); for (const g of segs) { const k = keyOf(g[0].x, g[0].y, g[0].z); let l = from.get(k); if (!l) from.set(k, l = []); l.push(g); }
  const used = new Set(), loops = [];
  for (const g of segs) {
    if (used.has(g)) continue; const loop = []; let c = g;
    while (c && !used.has(c)) { used.add(c); loop.push(c[0]); const l = from.get(keyOf(c[1].x, c[1].y, c[1].z)); c = l && l.find((x) => !used.has(x)); }
    if (loop.length > 2) loops.push(loop);
  }
  const u = new THREE.Vector3(Math.abs(axis.x) < 0.8 ? 1 : 0, Math.abs(axis.x) < 0.8 ? 0 : 1, 0); u.addScaledVector(axis, -u.dot(axis)).normalize(); const v = new THREE.Vector3().crossVectors(axis, u);
  const L = loops.map((p3) => { const p2 = p3.map((p) => new THREE.Vector2(p.dot(u), p.dot(v))); return { p3, p2, a: THREE.ShapeUtils.area(p2) }; }).filter((l) => Math.abs(l.a) > 1e-9).sort((a, b) => Math.abs(b.a) - Math.abs(a.a));
  const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i].y > p.y) !== (poly[j].y > p.y) && p.x < (poly[j].x - poly[i].x) * (p.y - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x) c = !c; return c; };
  const outer = [];
  for (const l of L) { const o = outer.find((q) => Math.sign(q.a) !== Math.sign(l.a) && inside(l.p2[0], q.p2)); if (o) o.holes.push(l); else { l.holes = []; outer.push(l); } }
  const tris = [];
  for (const o of outer) {
    const all = o.p3.concat(...o.holes.map((h) => h.p3));
    try { for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(o.p2.slice(), o.holes.map((h) => h.p2.slice()))) if (all[a] && all[b] && all[c]) tris.push([all[a], all[b], all[c]]); } catch (e) { /* a degenerate outline just stays open */ }
  }
  return tris;
}

/** Voronoi pieces of a solid (Map of key -> soup): an array of Maps. */
export function shatter(parts, seeds, opt = {}) {
  const out = [];
  for (let i = 0; i < seeds.length; i++) {
    // the nearest neighbours first: what is left to cut soon becomes small
    let cur = parts; const near = seeds.map((s, j) => [s.distanceToSquared(seeds[i]), j]).sort((a, b) => a[0] - b[0]);
    for (const [, j] of near) {
      if (j === i) continue; if (!cur.size) break;
      const v = new THREE.Vector3().subVectors(seeds[j], seeds[i]), l = v.length(); if (l < 1e-6) continue; v.multiplyScalar(1 / l);
      const d = v.dot(_d.addVectors(seeds[i], seeds[j]).multiplyScalar(0.5));
      cur = cut(cur, (x, y, z) => x * v.x + y * v.y + z * v.z - d, v, { ...opt, one: true })[0];
    }
    if (!cur.size) continue; for (const [k, s] of cur) if (s === parts.get(k)) cur.set(k, joinSoups([s])); // never hand out the original itself
    out.push(cur);
  }
  return out;
}
export function joinSoups(list) {
  let n = 0; for (const s of list) n += s.n; const o = { n, P: new Float32Array(n * 3), N: new Float32Array(n * 3), C: new Float32Array(n * 3), U: new Float32Array(n * 2) }; let k = 0;
  for (const s of list) { o.P.set(s.P, k * 3); o.N.set(s.N, k * 3); o.C.set(s.C, k * 3); o.U.set(s.U, k * 2); k += s.n; }
  return o;
}

/**
 * Tear a ragged hole at c on the surface facing n: triangles inside an elongated star are dropped and
 * the rim is pushed along `push` into petals. Returns { soup, lost } (lost = removed area).
 */
export function tear(s, c, n, along, r, len, push, seed = 1, curl = 1) {
  const e1 = _a.copy(along).addScaledVector(n, -along.dot(n)); if (e1.lengthSq() < 1e-6) e1.set(n.y, n.z, n.x).addScaledVector(n, -(n.y * n.x + n.z * n.y + n.x * n.z)); e1.normalize(); const e2 = _b.crossVectors(n, e1);
  const P = s.P, nt = s.n / 3, keep = [], ex = e1.clone(), ey = e2.clone();
  const rad = (x, y, z) => {
    const u = (x * ex.x + y * ex.y + z * ex.z) / len, v = (x * ey.x + y * ey.y + z * ey.z) / r, h = x * n.x + y * n.y + z * n.z; if (Math.abs(h) > Math.max(r, len) * 0.9) return 9;
    const an = Math.atan2(v, u); return Math.hypot(u, v) / (0.78 + 0.5 * noise3(Math.cos(an) * 2.6 + 7, Math.sin(an) * 2.6, seed, seed));
  };
  let lost = 0;
  for (let t = 0; t < nt; t++) {
    const i = t * 9, x = (P[i] + P[i + 3] + P[i + 6]) / 3 - c.x, y = (P[i + 1] + P[i + 4] + P[i + 7]) / 3 - c.y, z = (P[i + 2] + P[i + 5] + P[i + 8]) / 3 - c.z;
    if (rad(x, y, z) < 1) { lost++; continue; } keep.push(t);
  }
  if (!lost) return { soup: s, lost: 0 };
  const o = pickTris(s, keep), O = o.P;
  for (let i = 0; i < o.n; i++) {
    const x = O[i * 3] - c.x, y = O[i * 3 + 1] - c.y, z = O[i * 3 + 2] - c.z, q = rad(x, y, z); if (q > 2) continue;
    const k = (1 - Math.max(0, q - 0.8) / 1.2) ** 2 * curl; O[i * 3] += push.x * k; O[i * 3 + 1] += push.y * k; O[i * 3 + 2] += push.z * k;
  }
  return { soup: o, lost };
}

/** First triangle hit by a ray: { t, n, i } or null. */
export function rayHit(s, o, d, tMax, best = null) {
  const P = s.P;
  for (let i = 0; i < s.n * 3; i += 9) {
    const e1x = P[i + 3] - P[i], e1y = P[i + 4] - P[i + 1], e1z = P[i + 5] - P[i + 2], e2x = P[i + 6] - P[i], e2y = P[i + 7] - P[i + 1], e2z = P[i + 8] - P[i + 2];
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-14) continue;
    const iv = 1 / det, tx = o.x - P[i], ty = o.y - P[i + 1], tz = o.z - P[i + 2], u = (tx * px + ty * py + tz * pz) * iv; if (u < -1e-4 || u > 1.0001) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d.x * qx + d.y * qy + d.z * qz) * iv; if (v < -1e-4 || u + v > 1.0001) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * iv; if (t < 0 || t > tMax || (best && t >= best.t)) continue;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, l = Math.hypot(nx, ny, nz) || 1, sg = nx * d.x + ny * d.y + nz * d.z > 0 ? -1 : 1;
    best = { t, n: new THREE.Vector3(nx / l * sg, ny / l * sg, nz / l * sg), i: i / 9 };
  }
  return best;
}
/** Closest vertex distance squared from a point to a soup, with the vertex. */
export function closest(s, p) {
  let b = Infinity, j = -1; for (let i = 0; i < s.n; i++) { const x = s.P[i * 3] - p.x, y = s.P[i * 3 + 1] - p.y, z = s.P[i * 3 + 2] - p.z, d = x * x + y * y + z * z; if (d < b) { b = d; j = i; } }
  return { d: Math.sqrt(b), i: j };
}

const DIRS = []; for (let i = 0; i < 42; i++) { const y = 1 - 2 * (i + 0.5) / 42, r = Math.sqrt(1 - y * y), a = i * 2.39996; DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
for (const k of [0, 1, 2]) for (const g of [1, -1]) { const d = [0, 0, 0]; d[k] = g; DIRS.push(d); }
/** Extreme points of some soups (for a convex collider), limited to a slab along axis v if given. */
export function hullPoints(soups, slab = null) {
  const best = DIRS.map(() => -Infinity), pt = DIRS.map(() => null);
  for (const s of soups) for (let i = 0; i < s.n; i++) {
    const x = s.P[i * 3], y = s.P[i * 3 + 1], z = s.P[i * 3 + 2];
    if (slab) { const q = x * slab.v.x + y * slab.v.y + z * slab.v.z; if (q < slab.l || q > slab.h) continue; }
    for (let k = 0; k < DIRS.length; k++) { const D = DIRS[k], v = x * D[0] + y * D[1] + z * D[2]; if (v > best[k]) { best[k] = v; pt[k] = [x, y, z]; } }
  }
  const seen = new Set(), out = []; for (const p of pt) if (p) { const k = keyOf(...p); if (!seen.has(k)) { seen.add(k); out.push(p[0], p[1], p[2]); } }
  return out;
}

/** A lumpy blob (stuffing, rubble, foam): centre, three half-axes, bumpiness. */
export function blob(c, ax, bump = 0.3, seed = 1, detail = 2, shade = 1, tile = 0.2) {
  const g = new THREE.IcosahedronGeometry(1, detail), G = g.attributes.position, B = new SoupBuilder(G.count), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < G.count; i += 3) {
    for (let k = 0; k < 3; k++) { _t.fromBufferAttribute(G, i + k); const q = 1 + bump * noise3(_t.x * 2.3 + seed, _t.y * 2.3, _t.z * 2.3, seed) + bump * 0.5 * noise3(_t.x * 5 + seed, _t.y * 5, _t.z * 5, seed + 3); v[k].copy(c).addScaledVector(ax[0], _t.x * q).addScaledVector(ax[1], _t.y * q).addScaledVector(ax[2], _t.z * q); }
    const flip = _a.subVectors(v[1], v[0]).cross(_b.subVectors(v[2], v[0])).dot(_c.addVectors(v[0], v[1]).add(v[2]).multiplyScalar(1 / 3).sub(c)) < 0;
    if (flip) B.tri(v[0], v[2], v[1], shade, tile); else B.tri(v[0], v[1], v[2], shade, tile);
  }
  g.dispose(); const s = B.done(); relight(s, c, Math.max(ax[0].length(), ax[1].length(), ax[2].length()) * 2, -1);
  // folds in the lumps are darker, which is what makes it read as soft
  for (let i = 0; i < s.n; i++) { const q = 0.82 + 0.18 * noise3(s.P[i * 3] * 30, s.P[i * 3 + 1] * 30, s.P[i * 3 + 2] * 30, seed); s.C[i * 3] = s.C[i * 3 + 1] = s.C[i * 3 + 2] = shade * q; }
  return s;
}
/** Refresh a member's box after its points were moved. */
export function rebound(c) { c.lo = [Infinity, Infinity, Infinity]; c.hi = [-Infinity, -Infinity, -Infinity]; for (const s of c.parts.values()) boundsOf(s, c.lo, c.hi); c.mid.set((c.lo[0] + c.hi[0]) / 2, (c.lo[1] + c.hi[1]) / 2, (c.lo[2] + c.hi[2]) / 2); c.diag = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]); }
