// gore.js - what hits do to a body. Real cuts through the character's own mesh (gashes, craters, a skull that comes
// apart, limbs that come off), wounds and soaking cloth on the skin, and blood as a liquid that spreads on any surface.
import * as THREE from 'three';
import { GROUP, igroups, rand, clamp } from './map.js';
import { PARTS } from './outfits.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), lerp = (a, b, k) => a + (b - a) * k;
const _a = V(), _b = V(), _c = V(), _d = V(), _n = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V();
/** Everybody who sees the same wound sees the same shape. */
const seeded = (s) => { let a = (s * 2654435761) >>> 0 || 7; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const GORE = [['Off', 0], ['Blood only', 1], ['Realistic', 2]];

/* ------------------------------------------------ cutting triangles ------------------------------------------------ */
// one corner: position 3, normal 3, colour 3, detail 1, uv 2
const ST = 12, NONE = new Float32Array(0);
const CORNERS = new WeakMap();
function corners(geo) {
  let c = CORNERS.get(geo); if (c) return c; const A = geo.attributes, n = A.position.count, F = new Float32Array(n * ST), P = A.position, N = A.normal, C = A.color, D = A.dtl, U = A.uv;
  for (let i = 0, o = 0; i < n; i++, o += ST) { F[o] = P.getX(i); F[o + 1] = P.getY(i); F[o + 2] = P.getZ(i); if (N) { F[o + 3] = N.getX(i); F[o + 4] = N.getY(i); F[o + 5] = N.getZ(i); } if (C) { F[o + 6] = C.getX(i); F[o + 7] = C.getY(i); F[o + 8] = C.getZ(i); } else F[o + 6] = F[o + 7] = F[o + 8] = 1; F[o + 9] = D ? D.getX(i) : -1; if (U) { F[o + 10] = U.getX(i); F[o + 11] = U.getY(i); } }
  let I = geo.index ? geo.index.array : null; if (!I) { I = new Uint32Array(n); for (let i = 0; i < n; i++) I[i] = i; } c = { F, I, has: { color: !!C, dtl: !!D, uv: !!U } }; CORNERS.set(geo, c); return c;
}
const mix = (a, b, k) => { const o = new Float32Array(ST); for (let i = 0; i < ST; i++) o[i] = a[i] + (b[i] - a[i]) * k; return o; };
/** Cuts a polygon at a plane [nx, ny, nz, d]; inside is n.p < d. New edges carry the number of the plane. */
function split(P, E, pl, id) {
  const n = P.length, S = new Array(n); let neg = 0, pos = 0; for (let i = 0; i < n; i++) { const v = P[i], s = v[0] * pl[0] + v[1] * pl[1] + v[2] * pl[2] - pl[3]; S[i] = s; if (s > 1e-6) pos++; else neg++; } if (!pos) return [P, E, null, null]; if (!neg) return [null, null, P, E];
  const I = [], IE = [], O = [], OE = []; for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = P[i], b = P[j], ia = S[i] <= 1e-6, ib = S[j] <= 1e-6; if (ia) { I.push(a); if (ib) IE.push(E[i]); else { const c = mix(a, b, S[i] / (S[i] - S[j])); IE.push(E[i]); I.push(c); IE.push(id); O.push(c); OE.push(E[i]); } } else { O.push(a); OE.push(E[i]); if (ib) { const c = mix(a, b, S[i] / (S[i] - S[j])); O.push(c); OE.push(id); I.push(c); IE.push(E[i]); } } }
  return [I.length > 2 ? I : null, IE, O.length > 2 ? O : null, OE];
}
const fan = (P, out) => { for (let i = 1; i < P.length - 1; i++) out.push(P[0], P[i], P[i + 1]); };
/** A mesh falls apart into the regions nearest to each seed: the corners of every piece, and the edges along its cuts [a, b, neighbour]. */
function shatter(geo, seeds, cut) {
  const { F, I } = corners(geo), n = F.length / ST, K = seeds.length, near = new Uint8Array(n), cnt = new Uint32Array(K), edge = [], more = Array.from({ length: K }, () => []), R = Array.from({ length: K }, () => []);
  for (let i = 0, o = 0; i < n; i++, o += ST) { let b = 0, bd = 1e9; for (let k = 0; k < K; k++) { const s = seeds[k], x = F[o] - s.x, y = F[o + 1] - s.y, z = F[o + 2] - s.z, d = x * x + y * y + z * z; if (d < bd) { bd = d; b = k; } } near[i] = b; }
  for (let t = 0; t < I.length; t += 3) { const a = near[I[t]]; if (a === near[I[t + 1]] && a === near[I[t + 2]]) cnt[a]++; else edge.push(t); }
  for (const t of edge) { const v = [0, 1, 2].map((k) => F.subarray(I[t + k] * ST, I[t + k] * ST + ST)); for (let c = 0; c < K; c++) { let P = v, E = [-1, -1, -1]; const { L, ids } = cut[c]; for (let k = 0; k < L.length && P; k++) { const q = split(P, E, L[k], ids[k]); P = q[0]; E = q[1]; } if (!P) continue; fan(P, more[c]); for (let k = 0; k < P.length; k++) if (E[k] >= 0) R[c].push([P[k], P[(k + 1) % P.length], E[k]]); } }
  const out = more.map((m, c) => new Float32Array((cnt[c] * 3 + m.length) * ST)), at = new Uint32Array(K); for (let t = 0; t < I.length; t += 3) { const a = near[I[t]]; if (a !== near[I[t + 1]] || a !== near[I[t + 2]]) continue; const o = out[a]; for (let k = 0; k < 3; k++) { const q = I[t + k] * ST; for (let j = 0; j < ST; j++) o[at[a]++] = F[q + j]; } } more.forEach((m, c) => { for (const v of m) { out[c].set(v, at[c]); at[c] += ST; } }); return out.map((F, c) => ({ F, R: R[c] }));
}
/** The mesh without what lies inside all planes, and the rim of the hole. */
function carve(geo, planes, lo, hi) {
  const { F, I, has } = corners(geo), add = [], R = [], left = []; let any = false;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * ST, b = I[t + 1] * ST, c = I[t + 2] * ST; let out = false; for (let k = 0; k < 3 && !out; k++) if ((F[a + k] < lo[k] && F[b + k] < lo[k] && F[c + k] < lo[k]) || (F[a + k] > hi[k] && F[b + k] > hi[k] && F[c + k] > hi[k])) out = true; if (out) { left.push(I[t], I[t + 1], I[t + 2]); continue; }
    let P = [F.subarray(a, a + ST), F.subarray(b, b + ST), F.subarray(c, c + ST)], E = [-1, -1, -1]; const loose = []; for (let k = 0; k < planes.length && P; k++) { const q = split(P, E, planes[k], k); if (q[2]) loose.push(q[2]); P = q[0]; E = q[1]; } if (!P) { left.push(I[t], I[t + 1], I[t + 2]); continue; } any = true; for (const q of loose) fan(q, add); for (let k = 0; k < P.length; k++) if (E[k] >= 0) R.push([P[k], P[(k + 1) % P.length], E[k]]);
  }
  if (!any) return null; const n0 = F.length / ST, G = new Float32Array(F.length + add.length * ST); G.set(F); add.forEach((v, i) => G.set(v, F.length + i * ST)); for (let i = 0; i < add.length; i++) left.push(n0 + i); return { geo: pack(G, left, has), R };
}
function pack(F, I, has) {
  const n = F.length / ST, P = new Float32Array(n * 3), N = new Int16Array(n * 3), C = has.color && new Uint16Array(n * 3), D = has.dtl && new Float32Array(n), U = has.uv && new Float32Array(n * 2), g = new THREE.BufferGeometry(); for (let i = 0, o = 0; i < n; i++, o += ST) { P[i * 3] = F[o]; P[i * 3 + 1] = F[o + 1]; P[i * 3 + 2] = F[o + 2]; for (let k = 0; k < 3; k++) { N[i * 3 + k] = F[o + 3 + k] * 32767; if (C) C[i * 3 + k] = clamp(F[o + 6 + k], 0, 1) * 65535; } if (D) D[i] = F[o + 9]; if (U) { U[i * 2] = F[o + 10]; U[i * 2 + 1] = F[o + 11]; } }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); if (C) g.setAttribute('color', new THREE.BufferAttribute(C, 3, true)); if (D) g.setAttribute('dtl', new THREE.BufferAttribute(D, 1)); if (U) g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); g.computeBoundingSphere(); CORNERS.set(g, { F, I, has }); return g;
}
const loose = (F, has) => { const I = new Uint32Array(F.length / ST); for (let i = 0; i < I.length; i++) I[i] = i; return pack(F, I, has); };

/* ------------------------------------------------ flesh ------------------------------------------------ */
// colours in linear light
const SKIN = [0.34, 0.13, 0.085], FAT = [0.52, 0.27, 0.12], MEAT = [0.30, 0.020, 0.018], DEEP = [0.11, 0.004, 0.005], BLACK = [0.028, 0.001, 0.001], BONE = [0.60, 0.48, 0.32], BRAIN = [0.50, 0.21, 0.175];
/** Triangles with a colour and how wet they are: [x, y, z, r, g, b, wet]. Normals come from the faces unless given. */
class Flesh {
  constructor() { this.p = []; this.n = []; this.c = []; this.w = []; }
  tri(a, b, c, ca, cb, cc, w = 1, smooth = null) { _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _n.crossVectors(_a, _b); if (_n.lengthSq() < 1e-16) return; _n.normalize(); for (const [v, k, m] of [[a, ca, 0], [b, cb, 1], [c, cc, 2]]) { this.p.push(v[0], v[1], v[2]); if (smooth) this.n.push(...smooth[m]); else this.n.push(_n.x, _n.y, _n.z); this.c.push(k[0], k[1], k[2]); this.w.push(w); } }
  quad(a, b, c, d, ca, cb, cc, cd, w = 1) { this.tri(a, b, c, ca, cb, cc, w); this.tri(a, c, d, ca, cc, cd, w); }
  add(o, M = null) { if (!M) { for (const k of ['p', 'n', 'c', 'w']) for (const x of o[k]) this[k].push(x); return this; } const nm = new THREE.Matrix3().getNormalMatrix(M); for (let i = 0; i < o.p.length; i += 3) { _a.set(o.p[i], o.p[i + 1], o.p[i + 2]).applyMatrix4(M); _b.set(o.n[i], o.n[i + 1], o.n[i + 2]).applyMatrix3(nm).normalize(); this.p.push(_a.x, _a.y, _a.z); this.n.push(_b.x, _b.y, _b.z); } for (const x of o.c) this.c.push(x); for (const x of o.w) this.w.push(x); return this; }
  geo() { return Flesh.geo(this); }
  static geo(o) { const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), k); g.setAttribute('position', f(o.p, 3)); g.setAttribute('normal', f(o.n, 3)); g.setAttribute('color', f(o.c, 3)); g.setAttribute('wet', f(o.w, 1)); g.computeBoundingSphere(); return g; }
  /** A lumpy shape from a sphere: f(direction) gives [radius, colour]. */
  static lump(det, f, w = 1) { const S = new THREE.IcosahedronGeometry(1, det), P = S.attributes.position, F = new Flesh(), at = [], col = []; for (let i = 0; i < P.count; i++) { _d.fromBufferAttribute(P, i).normalize(); const [r, c, sq = [1, 1, 1]] = f(_d); at.push([_d.x * r * sq[0], _d.y * r * sq[1], _d.z * r * sq[2]]); col.push(c); } for (let i = 0; i < P.count; i += 3) F.tri(at[i], at[i + 1], at[i + 2], col[i], col[i + 1], col[i + 2], w); S.dispose(); return F; }
}
const noise3 = (x, y, z) => Math.sin(x * 1.7 + Math.sin(y * 2.3 + z)) * Math.cos(y * 1.9 + Math.sin(z * 1.3 - x)) + Math.sin(z * 2.9 + x * 0.7) * 0.5;
const tint = (c, k) => [c[0] * k, c[1] * k, c[2] * k], blend = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
/** Two hemispheres with their folds. */
const brainLump = (det) => Flesh.lump(det, (d) => { const g = 1 - 0.2 * Math.exp(-((d.x / 0.10) ** 2)), u = d.x * 13, v = d.y * 13, w = d.z * 13, f = Math.abs(Math.sin(u + 2.2 * Math.sin(v * 0.55 + 1.7 * Math.sin(w * 0.5)) + 1.6 * Math.sin(w * 0.8))), r = 0.085 * g * (0.90 + 0.12 * Math.min(1, f * 1.9)); return [r, blend(tint(MEAT, 0.9), BRAIN, clamp(f * 1.7, 0, 1) * (0.72 + 0.28 * Math.min(1, g))), [0.95, 0.88, 1.18]]; });

/* ------------------------------------------------ materials ------------------------------------------------ */
const CELLS = 4, uT = { value: 0 };
let ATLAS = null, SDF = null;
/** Heights of liquid shapes: the edge of a stain is a contour of this picture, so it can grow and still be sharp. */
function sdf() {
  if (SDF) return SDF; const C = 112, S = C * CELLS, D = new Uint8Array(S * S), R = seeded(41);
  const cell = (ci, make) => { const B = make(), ox = (ci % CELLS) * C, oy = Math.floor(ci / CELLS) * C; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const u = (x + 0.5) / C * 2 - 1, v = (y + 0.5) / C * 2 - 1; let f = 0; for (const b of B) { const dx = u - b[0], dy = (v - b[1]) / (b[3] || 1); const q = b[2] * b[2] / (dx * dx + dy * dy + 1e-5); f += q * q; } const e = Math.max(Math.abs(u), Math.abs(v)); f *= clamp((0.97 - e) / 0.12, 0, 1); D[(oy + y) * S + ox + x] = Math.round(255 * f / (1 + f)); } };
  const ring = (n, r0, r1, s0, s1, out = []) => { for (let i = 0; i < n; i++) { const a = R() * 6.283, r = lerp(r0, r1, R()); out.push([Math.cos(a) * r, Math.sin(a) * r, lerp(s0, s1, R() ** 2)]); } return out; };
  const core = (r, n, B = []) => { B.push([0, 0, r]); for (let k = 0; k < n; k++) { const a = R() * 6.283, q = r * (0.55 + 0.5 * R()); B.push([Math.cos(a) * q, Math.sin(a) * q, r * (0.35 + 0.4 * R())]); } return B; };
  // fingers of very different length, thinning out, some with the drop that ran ahead
  const fingers = (n, from, lo, hi, w, B) => { for (let k = 0; k < n; k++) { const a = R() * 6.283, L = lerp(lo, hi, R() ** 2.2), w0 = w * (0.5 + R()), c = (R() - 0.5) * 0.25; for (let t = from; t < L; t += w0 * 0.8) { const u = (t - from) / Math.max(0.05, L - from), z = a + c * u; B.push([Math.cos(z) * t, Math.sin(z) * t, w0 * (1 - 0.75 * u)]); } if (R() < 0.55) B.push([Math.cos(a + c) * (L + 0.05), Math.sin(a + c) * (L + 0.05), w0 * (0.6 + R() * 0.6)]); } return B; };
  for (const i of [0, 1, 2]) cell(i, () => ring(22, 0.45, 0.88, 0.008, 0.035, fingers(9 + i * 3, 0.2, 0.3, 0.82, 0.032, core(0.24 + R() * 0.05, 7))));
  cell(3, () => ring(46, 0.05, 0.88, 0.010, 0.055, core(0.08, 3)));
  for (const i of [4, 5]) cell(i, () => { const B = []; for (let t = -0.55; t < 0.55; t += 0.03) { const u = (t + 0.55) / 1.1; B.push([(R() - 0.5) * 0.03, t, 0.15 * (1 - u) ** 0.8 + 0.010]); } for (let k = 0; k < 6; k++) { const x = (R() - 0.5) * 0.22, l = R() * 0.5; for (let t = -0.4; t < l; t += 0.03) B.push([x * (1 + 0.4 * (t + 0.4)), t, 0.02 * (1.1 - (t + 0.4) / (l + 0.5))]); } return ring(9, 0.3, 0.8, 0.010, 0.026, B); });
  for (const i of [6, 7]) cell(i, () => { const B = core(0.12, 4).map(([x, y, r]) => [x, y + 0.74, r]), n = i === 6 ? 1 : 3; for (let q = 0; q < n; q++) { const x0 = (q - (n - 1) / 2) * 0.32, len = q === 1 || n === 1 ? 1.6 : 0.7 + R() * 0.7, w = 0.06 * (0.7 + 0.5 * R()); for (let k = 0; k <= 60; k++) { const t = k / 60; B.push([x0 + Math.sin(t * 7 + q) * 0.02 + Math.sin(t * 19 + q * 2) * 0.008, 0.78 - t * len, w * (1 - t * 0.45)]); } B.push([x0 + Math.sin(7 + q) * 0.02, 0.78 - len, w * 1.15]); } return B; });
  // dragged: many thin streaks beside each other
  for (const i of [8, 9]) cell(i, () => { const B = []; for (let k = 0; k < 26; k++) { const x = (k / 25 - 0.5) * 1.1 + (R() - 0.5) * 0.03, a = -0.88 + R() * 0.9, b = 0.88 - R() * 0.9, w = 0.007 + R() ** 1.6 * 0.030, gap = a + R() * (b - a); for (let y = a; y < b; y += 0.05) if (R() < 0.93 && Math.abs(y - gap) > 0.12) B.push([x + Math.sin(y * 5 + k) * 0.006, y, w * (0.8 + 0.4 * R()), 2.4]); } return B; });
  for (const i of [10, 11, 12]) cell(i, () => { const B = [[0, 0, 0.40]]; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + R() * 0.5, r = 0.34 + R() * 0.16; B.push([Math.cos(a) * r, Math.sin(a) * r, 0.17 + R() * 0.10]); } return B; });
  cell(13, () => ring(40, 0.4, 0.9, 0.007, 0.04, fingers(26, 0.12, 0.3, 0.88, 0.036, core(0.17, 9))));
  cell(14, () => [[0, 0, 0.42], ...ring(7, 0.3, 0.42, 0.08, 0.14)]); cell(15, () => ring(16, 0, 0.55, 0.05, 0.13));
  SDF = new THREE.DataTexture(D, S, S, THREE.RedFormat); SDF.magFilter = THREE.LinearFilter; SDF.minFilter = THREE.LinearFilter; SDF.needsUpdate = true; return SDF;
}
/** Liquid: grows out from where it landed, darkens and loses its shine as it dries. a = (birth, seconds to spread, kind, how deep). Kinds: 0 blood, 1 bruise, 2 bullet hole, 3 runs downwards. */
function liquid(inst) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, roughness: 0.2, metalness: 0, envMapIntensity: 0.5 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSdf = { value: sdf() }; s.uniforms.uNow = uT; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aL; ${inst ? 'attribute vec2 aC;' : 'attribute vec2 aU;'} varying vec4 vL; varying vec2 vS; varying vec2 vI;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvL = aL; ${inst ? `vI = uv; vS = (aC + uv) / ${CELLS}.0;` : `vS = aU; vI = fract(aU * ${CELLS}.0);`}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uSdf; uniform float uNow; varying vec4 vL; varying vec2 vS; varying vec2 vI; float gWet; float gH;')
      .replace('#include <color_fragment>', `float age = max(0.0, uNow - vL.x), gk = clamp(age / max(0.01, vL.y), 0.0, 1.0); gk = 1.0 - (1.0 - gk) * (1.0 - gk); gH = texture2D(uSdf, vS).r; float th = mix(0.93, 0.5, gk); if (vL.z > 2.5) th = 0.5 + 0.5 * smoothstep(0.0, 0.05, (1.0 - gk) * 0.95 - vI.y);
float ge = gH - th, gw = max(fwidth(gH), 0.004), ga = smoothstep(-gw, gw, ge); if (ga < 0.02) discard; float thick = clamp(ge * 4.0 / max(0.2, 1.0 - th), 0.0, 1.0) * vL.w, dry = clamp(age / 110.0, 0.0, 1.0) * (1.0 - 0.45 * thick);
if (vL.z > 0.5 && vL.z < 1.5) { diffuseColor = vec4(mix(vec3(0.17, 0.045, 0.075), vec3(0.060, 0.012, 0.045), thick), 0.72 * smoothstep(0.0, 0.32, ge)); gWet = 0.0; }
else if (vL.z > 1.5 && vL.z < 2.5) { float core = smoothstep(0.80, 0.90, gH); diffuseColor = vec4(mix(mix(vec3(0.20, 0.006, 0.007), vec3(0.075, 0.002, 0.003), clamp(ge * 3.0, 0.0, 1.0)), vec3(0.006, 0.0005, 0.0005), core), 0.96 * ga); gWet = 1.0 - core * 0.6; }
else { diffuseColor = vec4(mix(mix(vec3(0.26, 0.006, 0.008), vec3(0.120, 0.0025, 0.0035), thick), vec3(0.080, 0.013, 0.009), dry * 0.75), ga * mix(0.86, 0.985, thick)); gWet = 1.0 - 0.85 * dry; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.76, 0.24, gWet);')
      .replace('#include <normal_fragment_maps>', `{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection, b = min(gH, 0.72) * 0.0045 * gWet; vec2 g = vec2(dFdx(b), dFdy(b)); vec3 gr = sign(det) * (g.x * r1 + g.y * r2); vec3 nn = abs(det) * normal - gr; if (dot(nn, nn) > 1e-24) normal = normalize(nn); }`);
  }; m.customProgramCacheKey = () => 'blood' + (inst ? 1 : 0); return m;
}
/** Meat, bone and the inside of things: marbled, wet where it should be. */
const fleshMat = () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float wet; varying float vWet; varying vec3 vFp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = wet; vFp = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWet; varying vec3 vFp; float fh(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); } float fn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(fh(i), fh(i + vec3(1,0,0)), f.x), mix(fh(i + vec3(0,1,0)), fh(i + vec3(1,1,0)), f.x), f.y), mix(mix(fh(i + vec3(0,0,1)), fh(i + vec3(1,0,1)), f.x), mix(fh(i + vec3(0,1,1)), fh(i + vec3(1,1,1)), f.x), f.y), f.z); } float fm;').replace('#include <color_fragment>', '#include <color_fragment>\nfm = fn(vFp * vec3(150.0, 60.0, 150.0)) * 0.6 + fn(vFp * 420.0) * 0.4; diffuseColor.rgb *= mix(1.0, 0.45 + 1.1 * fm, vWet);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.86, 0.16 + 0.35 * fm, vWet);'); }; m.customProgramCacheKey = () => 'flesh'; return m; };

/* ------------------------------------------------ stains on the world ------------------------------------------------ */
/** Every splash, run, smear and pool on floors and walls: one draw call. */
export class Stains {
  constructor(game) {
    this.g = game; this.MAX = game.isMobile ? 420 : 900; const G = new THREE.PlaneGeometry(1, 1), n = this.MAX; this.aL = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.aC = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); G.setAttribute('aL', this.aL); G.setAttribute('aC', this.aC);
    const m = this.mesh = new THREE.InstancedMesh(G, liquid(true), n); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 2; m.name = 'blood'; game.scene.add(m); this.at = 0; this.pools = []; this.grow = []; this.ray = new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); this.groups = igroups(GROUP.DEBRIS, GROUP.STATIC);
  }
  /** One stain. dir: where its long side points (the picture's own up). */
  add(p, n, size, cell, { dir = null, len = 1, dur = 0.12, kind = 0, deep = 1 } = {}) {
    if (n.y > 0.7 && this.g.snow && this.g.snow.on && this.g.snow.blood(p.x, p.y, p.z, Math.max(0.03, size * 0.5 * Math.sqrt(len)))) return -1;
    let i = this.at; for (let k = 0; k < 40 && this.pools.some((q) => q.i === i && q.live); k++) i = (i + 1) % this.MAX; this.at = (i + 1) % this.MAX; if (this.mesh.count < this.MAX) this.mesh.count = Math.max(this.mesh.count, i + 1); this.pools = this.pools.filter((q) => q.i !== i); this.aL.setXYZW(i, uT.value, dur, kind, deep); this.aC.setXY(i, cell % CELLS, Math.floor(cell / CELLS)); this.aL.addUpdateRange(i * 4, 4); this.aC.addUpdateRange(i * 2, 2); this.aL.needsUpdate = this.aC.needsUpdate = true; this.put(i, p, n, size, dir, len); return i;
  }
  put(i, p, n, size, dir = null, len = 1) { if (i < 0) return; _n.copy(n).normalize(); if (dir) _a.copy(dir).addScaledVector(_n, -dir.dot(_n)); if (!dir || _a.lengthSq() < 1e-5) { const t = i * 2.4; _a.set(Math.cos(t), Math.sin(t * 1.7), Math.sin(t)).addScaledVector(_n, -(Math.cos(t) * _n.x + Math.sin(t * 1.7) * _n.y + Math.sin(t) * _n.z)); if (_a.lengthSq() < 1e-4) _a.set(1, 0, 0).addScaledVector(_n, -_n.x); } _a.normalize(); _b.crossVectors(_a, _n); _m.makeBasis(_b.clone().multiplyScalar(size), _a.clone().multiplyScalar(size * len), _n); _m.setPosition(p.x + _n.x * (0.004 + (i % 9) * 0.0004), p.y + _n.y * (0.004 + (i % 9) * 0.0004), p.z + _n.z * (0.004 + (i % 9) * 0.0004)); this.mesh.setMatrixAt(i, _m); this.mesh.instanceMatrix.addUpdateRange(i * 16, 16); this.mesh.instanceMatrix.needsUpdate = true; }
  /** The floor or wall somewhere along a line. */
  cast(o, d, max) { const r = this.ray; r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z; r.dir.x = d.x; r.dir.y = d.y; r.dir.z = d.z; const h = this.g.world.castRayAndGetNormal(r, max, true, undefined, this.groups); if (!h) return null; const t = h.timeOfImpact ?? h.toi, b = h.collider.parent(); return { t, still: !b || b.isFixed(), p: V(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t), n: V(h.normal.x, h.normal.y, h.normal.z) }; }
  /** Millilitres arriving on a floor: they join the pool that is there, or start one. */
  pour(p, n, ml) {
    if (n.y < 0.75) return; let b = null, bd = 1e9; for (const q of this.pools) { const d = Math.hypot(q.p.x - p.x, q.p.z - p.z); if (d < Math.max(0.22, q.r * 0.8) && Math.abs(q.p.y - p.y) < 0.12 && d < bd) { bd = d; b = q; } }
    if (!b) { const L = this.pools.filter((q) => q.live); if (L.length > (this.g.isMobile ? 10 : 24)) L[0].live = false; const i = this.add(p, n, 0.08, 10 + (this.at % 3), { dur: 0.3 }); this.pools.push(b = { i, p: p.clone(), n: n.clone(), r: 0.04, ml: 0, live: true, max: 1.15, dir: V(Math.random() - 0.5, 0, Math.random() - 0.5) }); }
    b.ml += ml; b.live = true; b.t = 6;
  }
  update(dt) {
    this.quota = Math.min(this.g.isMobile ? 26 : 60, (this.quota ?? 26) + dt * (this.g.isMobile ? 22 : 55));
    for (const q of this.pools) { if (!q.live) continue; const to = Math.min(q.max, Math.sqrt(q.ml * 1e-6 / (Math.PI * 0.0021))); q.t -= dt; if (to - q.r < 0.002) { if (q.t < 0) q.live = false; continue; } const was = q.r; q.r += (to - q.r) * Math.min(1, dt * 0.7); if (Math.floor(q.r / 0.12) !== Math.floor(was / 0.12)) for (let k = 0; k < 6; k++) { const a = k * 1.047, h = this.cast(V(q.p.x + Math.cos(a) * q.r, q.p.y + 0.12, q.p.z + Math.sin(a) * q.r), V(0, -1, 0), 0.24); if (!h || Math.abs(h.p.y - q.p.y) > 0.035) { q.max = Math.min(q.max, was); q.r = Math.min(q.r, q.max); break; } } if (q.i < 0) { if (q.r > (q.sr || 0) * 1.12 + 0.006) { q.sr = q.r; this.g.snow.blood(q.p.x, q.p.y, q.p.z, q.r * 1.5, 0.95); } continue; } q.k = (q.k || 0) + dt; if (q.k > 0.03) { q.k = 0; this.put(q.i, q.p, q.n, q.r * 3.4, q.dir); } }
  }
  clear() { this.mesh.count = 0; this.at = 0; this.pools.length = 0; }
  /** The one drawn behind the loading screen, to get the graphics card ready, goes again. */
  tidy() { if (!this.at && !this.pools.length) this.mesh.count = 0; }
}

/* ------------------------------------------------ loose pieces ------------------------------------------------ */
/** Bits that fly, bounce, slide, leave marks and stay where they come to rest. */
class Pieces {
  constructor(gore) { this.G = gore; this.g = gore.g; this.L = []; this.MAX = this.g.isMobile ? 26 : 64; }
  add(mesh, p, v, r, { wet = 1, own = true, spin = 14 } = {}) { mesh.position.copy(p); mesh.castShadow = true; mesh.receiveShadow = true; this.g.scene.add(mesh); this.L.push({ m: mesh, v: v.clone(), w: V(rand(-spin, spin), rand(-spin, spin), rand(-spin, spin)), r, wet, own, t: 0, rest: false, n: 0 }); while (this.L.length > this.MAX) this.kill(this.L.shift()); }
  kill(o) { o.m.removeFromParent(); if (o.own) o.m.geometry.dispose(); }
  update(dt) {
    const S = this.G.stains; for (const o of this.L) {
      if (o.rest) continue; o.t += dt; const m = o.m, v = o.v; v.y -= 9.81 * dt; const sp = v.length(), L = sp * dt; if (sp > 1e-3) { _d.copy(v).divideScalar(sp); const h = S.cast(m.position, _d, L + o.r); if (h) { const vn = v.dot(h.n); m.position.copy(h.p).addScaledVector(h.n, o.r); if (h.still && o.n < 5 && this.G.on && sp > 0.8) { const g = h.n.y < 0.5; S.add(h.p, h.n, o.r * (3.2 + sp * 0.35) * (0.7 + 0.3 * o.wet), g ? 6 : o.n ? 3 : Math.floor(Math.random() * 3), g ? { dir: UP, len: 2.6, dur: 2.5, kind: 3 } : {}); } if (!o.n && sp > 2) this.G.squelch(m.position, 0.25 + o.r * 3); o.n++; v.addScaledVector(h.n, -vn * 1.22); const f = h.n.y > 0.5 ? 0.55 : 0.8; v.multiplyScalar(f); o.w.multiplyScalar(0.5); if (h.n.y > 0.6 && v.length() < 0.55) { o.rest = true; if (h.still && o.wet > 0.6) S.pour(h.p, h.n, o.r * 260); } } else m.position.addScaledVector(v, dt); }
      const w = o.w.length(); if (w > 0.05) m.quaternion.premultiply(_q.setFromAxisAngle(_a.copy(o.w).divideScalar(w), w * dt)); if (o.t > 12 || m.position.y < -80) o.rest = true;
    }
  }
  clear() { for (const o of this.L) this.kill(o); this.L.length = 0; }
}

/* ------------------------------------------------ the bodies ------------------------------------------------ */
export class Gore {
  constructor(game) { this.g = game; this.stains = new Stains(game); this.pieces = new Pieces(this); this.skinMat = liquid(false); this.fleshMat = fleshMat(); this.parts = 0; this.t = 0; }
  /** 0 none, 1 blood, 2 everything. */
  get level() { return this.g.settings.gore ?? 2; }
  get on() { return this.level > 0; }
  get full() { return this.level > 1; }
  squelch(p, k = 1) { const A = this.g.audio; if (!A || !A.ready || this.sT > this.g.simTime) return; this.sT = this.g.simTime + 0.05; A.noiseHit(p, 'lowpass', 900, 0.9, 0.5 * k, 0.07, { delay: 0, sweep: 0.4 }); A.noiseHit(p, 'bandpass', 520, 2.2, 0.35 * k, 0.12, { delay: 0.02, sweep: 0.5 }); }
  /** The extra meshes of one body part. */
  of(n, part) { const S = (n.gore ||= { parts: {}, off: new Set() }); return (S.parts[part] ||= { stains: [], skin: null, flesh: null, F: null, cuts: 0 }); }
  meshes(n, part) { const L = [], P = n.parts[part]; if (!P) return L; for (const m of P.children) if (m.isMesh && m.visible && !m.userData.gore && m.geometry && m.geometry.attributes.position) { if (m.userData.fg) m.geometry = m.userData.fg; L.push(m); } n.fl = 0; return L; }

  /** A liquid picture laid over the skin and the clothes, following the shape underneath. p and nrm in the space of the part. */
  mark(n, part, p, nrm, size, cell, { dir = null, len = 1, dur = 1.2, kind = 0, deep = 1 } = {}) {
    const grp = n.parts[part]; if (!grp || !this.on) return; const X = this.of(n, part), N = _c.copy(nrm).normalize().clone(), U = V(), W = V(); if (dir) U.copy(dir).addScaledVector(N, -dir.dot(N)); if (U.lengthSq() < 1e-5) { const a = Math.random() * 6.283; U.set(Math.cos(a), Math.sin(a), Math.sin(a * 2)).addScaledVector(N, -(Math.cos(a) * N.x + Math.sin(a) * N.y + Math.sin(a * 2) * N.z)); if (U.lengthSq() < 1e-5) U.set(1, 0, 0).addScaledVector(N, -N.x); } U.normalize(); W.crossVectors(U, N);
    const hw = size / 2, hl = size * len / 2, dp = Math.min(0.09, size * 0.5 + 0.02), D = (v, s, e) => [v.x * s, v.y * s, v.z * s, v.dot(p) * s + e], planes = [D(W, 1, hw), D(W, -1, hw), D(U, 1, hl), D(U, -1, hl), D(N, 1, dp), D(N, -1, dp)], at = [], no = [], uv = [], cx = cell % CELLS, cy = Math.floor(cell / CELLS), R2 = Math.hypot(hw, hl, dp);
    for (const m of this.meshes(n, part)) { if (m.material.transparent && !m.geometry.attributes.dtl) continue; const { F, I } = corners(m.geometry), still = m.position.lengthSq() < 1e-9 && m.scale.x === 1; if (!still) continue; for (let t = 0; t < I.length; t += 3) { const a = I[t] * ST; if (Math.abs(F[a] - p.x) > R2 + 0.2 || Math.abs(F[a + 1] - p.y) > R2 + 0.3 || Math.abs(F[a + 2] - p.z) > R2 + 0.2) continue; if (F[a + 3] * N.x + F[a + 4] * N.y + F[a + 5] * N.z < 0.1) continue; let P = [0, 1, 2].map((k) => F.subarray(I[t + k] * ST, I[t + k] * ST + ST)), E = [0, 0, 0]; for (const pl of planes) { const q = split(P, E, pl, 0); P = q[0]; E = q[1]; if (!P) break; } if (!P) continue; const T = []; fan(P, T); for (const v of T) { at.push(v[0] + v[3] * 0.0022, v[1] + v[4] * 0.0022, v[2] + v[5] * 0.0022); no.push(v[3], v[4], v[5]); _a.set(v[0], v[1], v[2]).sub(p); uv.push((cx + 0.5 + _a.dot(W) / size) / CELLS, (cy + 0.5 + _a.dot(U) / (size * len)) / CELLS); } if (at.length > 9000) break; } }
    if (!at.length) return; X.stains.push({ at, no, uv, a: [uT.value, dur, kind, deep] }); const lim = this.g.isMobile ? 6 : 12; if (X.stains.length > lim) X.stains.splice(X.stains.findIndex((s) => s.a[2] !== 2), 1);
    let k = 0; for (const s of X.stains) k += s.at.length / 3; const Pp = new Float32Array(k * 3), Nn = new Float32Array(k * 3), Uu = new Float32Array(k * 2), Aa = new Float32Array(k * 4); let o = 0; for (const s of X.stains) { Pp.set(s.at, o * 3); Nn.set(s.no, o * 3); Uu.set(s.uv, o * 2); const c = s.at.length / 3; for (let i = 0; i < c; i++) Aa.set(s.a, (o + i) * 4); o += c; }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(Pp, 3)); G.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); G.setAttribute('aU', new THREE.BufferAttribute(Uu, 2)); G.setAttribute('aL', new THREE.BufferAttribute(Aa, 4)); if (!X.skin) { X.skin = new THREE.Mesh(G, this.skinMat); X.skin.userData.gore = X.skin.userData.keepFull = true; X.skin.renderOrder = 3; X.skin.receiveShadow = true; grp.add(X.skin); } else { X.skin.geometry.dispose(); X.skin.geometry = G; }
  }
  /** Meat in a hole. */
  meat(n, part, F) { const X = this.of(n, part); X.F = X.F || new Flesh(); X.F.add(F); if (!X.flesh) { X.flesh = new THREE.Mesh(X.F.geo(), this.fleshMat); X.flesh.userData.gore = X.flesh.userData.keepFull = true; X.flesh.receiveShadow = true; n.parts[part].add(X.flesh); } else { X.flesh.geometry.dispose(); X.flesh.geometry = X.F.geo(); } }

  /** An open wound cut out of the mesh: L long along dir, W wide, D deep. */
  gash(n, part, p, nrm, dir, L, W, D, seed = 1) {
    if (!this.full) return false; const X = this.of(n, part); if (X.cuts >= (this.g.isMobile ? 3 : 6)) return false; const R = seeded(seed), N = nrm.clone().normalize(), U = dir.clone().addScaledVector(N, -dir.dot(N)); if (U.lengthSq() < 1e-5) U.set(0.3, 1, 0.2).addScaledVector(N, -(0.3 * N.x + N.y + 0.2 * N.z)); U.normalize(); const S = V().crossVectors(N, U), K = 9, planes = [], crater = W > L * 0.6;
    for (let i = 0; i < K; i++) { const a = (i + 0.5) / K * 6.283, ca = Math.cos(a), sa = Math.sin(a), nn = V().addScaledVector(U, ca / (L / 2)).addScaledVector(S, sa / (W / 2)).normalize(), e = 1 / Math.hypot(ca / (L / 2), sa / (W / 2)) * (0.9 + 0.2 * R()); planes.push([nn.x, nn.y, nn.z, nn.dot(p) + e]); } planes.push([N.x, N.y, N.z, N.dot(p) + 0.06], [-N.x, -N.y, -N.z, -N.dot(p) + Math.min(D, 0.05)]);
    const q = Math.max(L, W, D) / 2 + 0.05, lo = [p.x - q, p.y - q, p.z - q], hi = [p.x + q, p.y + q, p.z + q], F = new Flesh(); let hit = false;
    for (const m of this.meshes(n, part)) { if (m.material.transparent || m.position.lengthSq() > 1e-9) continue; const c = carve(m.geometry, planes, lo, hi); if (!c) continue; hit = true; if (m.userData.cut) m.geometry.dispose(); m.geometry = c.geo; m.userData.cut = m.userData.keepFull = true; for (const [a, b, id] of c.R) if (id < K) this.wall(F, a, b, p, N, U, S, L, W, D, crater, R); }
    if (!hit) return false; X.cuts++; if (crater && D > 0.028) { const limb = /arm|thigh|shin/i.test(part), ax = limb ? UP : U, M = new THREE.Matrix4().compose(p.clone().addScaledVector(N, -D * 0.86), _q.setFromUnitVectors(UP, ax), V(1, 1, 1)); F.add(this.bone(0.011, Math.min(L, 0.07), R), M); }
    this.meat(n, part, F); return true;
  }
  wall(F, a, b, p, N, U, S, L, W, D, crater, R) {
    const row = (v, k) => { _a.set(v[0], v[1], v[2]); const h = _a.sub(p), u = h.dot(U), s = h.dot(S), f = Math.sqrt(Math.max(0, 1 - Math.min(1, (u / (L / 2)) ** 2))), y = h.dot(N), z = crater ? 0.35 : 0.08, g = k === 1 ? 1 : k === 2 ? 0.78 : z, d = k === 0 ? y : k === 1 ? y - 0.0035 : k === 2 ? y - D * 0.5 * (0.35 + 0.65 * f) : -D * (0.25 + 0.75 * f); return [p.x + U.x * u * (0.98 - k * 0.03) + S.x * s * (k ? g : 1) + N.x * d, p.y + U.y * u * (0.98 - k * 0.03) + S.y * s * (k ? g : 1) + N.y * d, p.z + U.z * u * (0.98 - k * 0.03) + S.z * s * (k ? g : 1) + N.z * d]; };
    const C = [tint(SKIN, 0.55), blend(FAT, MEAT, 0.6), tint(MEAT, 0.7), crater ? DEEP : BLACK], A = [0, 1, 2, 3].map((k) => row(a, k)), B = [0, 1, 2, 3].map((k) => row(b, k)); for (let k = 0; k < 3; k++) F.quad(A[k], B[k], B[k + 1], A[k + 1], tint(C[k], 0.8 + 0.4 * R()), tint(C[k], 0.8 + 0.4 * R()), C[k + 1], C[k + 1]); const c = [p.x - N.x * D, p.y - N.y * D, p.z - N.z * D]; F.tri(A[3], B[3], c, C[3], C[3], BLACK);
  }
  /** A splintered end or length of bone, along y. */
  bone(r, h, R, broken = false) { const F = new Flesh(), K = 8, ring = (y, k) => Array.from({ length: K }, (_, i) => { const a = i / K * 6.283, q = r * k * (0.92 + 0.16 * R()); return [Math.cos(a) * q, y + (broken && y > 0 ? (R() - 0.3) * h * 0.5 : 0), Math.sin(a) * q]; }), rows = [ring(-h / 2, 1.1), ring(-h * 0.1, 0.92), ring(h / 2, broken ? 0.95 : 1.1)], col = () => blend(BONE, MEAT, R() * 0.45); for (let j = 0; j < 2; j++) for (let i = 0; i < K; i++) { const k = (i + 1) % K; F.quad(rows[j][i], rows[j + 1][i], rows[j + 1][k], rows[j][k], col(), col(), col(), col(), 0.55); } for (let i = 0; i < K; i++) { const k = (i + 1) % K; F.tri(rows[2][i], [0, h / 2 - (broken ? h * 0.12 : 0), 0], rows[2][k], BONE, DEEP, BONE, 0.7); } return F; }
  /** The end of a limb: ragged meat with the bone standing out of it. Up is outwards. */
  stump(w, d, seed) {
    const R = seeded(seed), F = new Flesh(), K = 22, at = (i, k, y) => { const a = i / K * 6.283, c = Math.cos(a), s = Math.sin(a), e = 1 / Math.max(Math.abs(c) / (w / 2), Math.abs(s) / (d / 2)); return [c * e * k, y, s * e * k]; }, j = Array.from({ length: K }, () => R()), rows = [[1.0, () => -0.05], [1.02, (i) => 0.002 + j[i] * 0.022], [0.88, (i) => 0.004 + j[(i + 5) % K] * 0.016], [0.55, (i) => 0.012 + j[(i + 9) % K] * 0.016], [0.24, () => 0.014]], C = [tint(SKIN, 0.5), FAT, MEAT, tint(MEAT, 0.75), DEEP], P = rows.map(([k, y]) => Array.from({ length: K }, (_, i) => at(i, k, y(i))));
    for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < K; i++) { const q = (i + 1) % K; F.quad(P[r][i], P[r + 1][i], P[r + 1][q], P[r][q], C[r], tint(C[r + 1], 0.75 + 0.5 * j[i]), tint(C[r + 1], 0.75 + 0.5 * j[q]), C[r]); } for (let i = 0; i < K; i++) F.tri(P[4][i], [0, 0.012, 0], P[4][(i + 1) % K], DEEP, BLACK, DEEP);
    const br = Math.min(w, d) * 0.15; F.add(this.bone(br, 0.075, R, true), new THREE.Matrix4().makeTranslation(w * 0.03, 0.022, 0)); for (let k = 0; k < 7; k++) { const a = R() * 6.283, q = 0.5 + R() * 0.4, b = at(a / 6.283 * K, q, 0.012), l = 0.012 + R() * 0.035, t = 0.004 + R() * 0.006; F.tri([b[0] - t, b[1], b[2]], [b[0] + (R() - 0.5) * 0.03, b[1] + l, b[2] + (R() - 0.5) * 0.03], [b[0] + t, b[1], b[2] + t], MEAT, tint(MEAT, 1.5), MEAT); } return F;
  }

  /* ------ a skull that gives way ------ */
  /** Breaks the head into pieces of its own mesh. at, dir: the shot, in the space of the head. force 0..1 */
  burst(n, at, dir, force = 1, seed = 1) {
    const S = (n.gore ||= { parts: {}, off: new Set() }); if (!this.full || S.burst || !n.parts.head) return false; S.burst = true; const R = seeded(seed), g = this.g, H = n.parts.head, c = V(0, 0.2, 0), d = dir.clone().normalize(), few = !!g.isMobile, t = 0.011; H.updateWorldMatrix(true, false); const M = H.matrixWorld.clone(), Q = H.getWorldQuaternion(new THREE.Quaternion()), X = this.of(n, 'head');
    // where it breaks: one place at the neck that stays, one on the side away from the shot that may stay, the rest flies
    const seeds = [V((R() - 0.5) * 0.06, 0.045, -0.02)], side = V(-d.z, 0, d.x).multiplyScalar(R() < 0.5 ? 1 : -1).normalize(); seeds.push(V(0, 0.135, 0).addScaledVector(side, 0.115).addScaledVector(d, -0.05)); const N0 = few ? 5 : 8; for (let i = 0; i < N0; i++) { const a = (i + R() * 0.7) / N0 * 6.283, y = 0.17 + 0.17 * ((i * 0.618) % 1); seeds.push(V(Math.cos(a) * (0.07 + R() * 0.07), y, Math.sin(a) * (0.07 + R() * 0.07))); }
    const stay = new Set([0]); if (R() < 0.75) stay.add(1); const src = this.meshes(n, 'head').filter((m) => m.position.lengthSq() < 1e-9 || !m.geometry.attributes.dtl), solid = src.filter((m) => m.geometry.attributes.dtl || !m.material.transparent), flat = src.filter((m) => !solid.includes(m)); if (X.skin) X.skin.visible = false; if (X.flesh) X.flesh.visible = false;
    const planesOf = (i) => { const L = [], ids = []; seeds.forEach((q, j) => { if (j === i) return; const m = q.clone().sub(seeds[i]).normalize(), k = q.clone().add(seeds[i]).multiplyScalar(0.5); L.push([m.x, m.y, m.z, m.dot(k)]); ids.push(j); }); return { L, ids }; };
    // the bone behind the skin: the same shape a finger's breadth further in, and the broken edge between the two
    const world = (p) => p.clone().applyMatrix4(M), out = d.clone().applyQuaternion(Q), v0 = n.ragdoll && n.ragdoll.parts.head ? n.ragdoll.parts.head.body.linvel() : { x: 0, y: 0, z: 0 }, keepF = new Flesh(), remains = [];
    const shell = (F, E, o, skin, I = F) => {
      const nv = F.length / ST, ni = I.length / ST, N = (skin ? nv : 0) + ni + E.length * 6, p = new Float32Array(N * 3), nn = new Float32Array(N * 3), cc = new Float32Array(N * 3), w = new Float32Array(N); let k = 0; const put = (x, y, z, a, b, e, r, g, b2, wet) => { const i = k * 3; p[i] = x - o.x; p[i + 1] = y - o.y; p[i + 2] = z - o.z; nn[i] = a; nn[i + 1] = b; nn[i + 2] = e; cc[i] = r; cc[i + 1] = g; cc[i + 2] = b2; w[k++] = wet; };
      if (skin) for (let i = 0; i < nv; i++) { const q = i * ST; put(F[q], F[q + 1], F[q + 2], F[q + 3], F[q + 4], F[q + 5], F[q + 6], F[q + 7], F[q + 8], 0.06); }
      const deep = (x, y, z) => { const a = x - c.x, b = y - c.y, e = z - c.z, l = Math.hypot(a, b, e) || 1, f = Math.max(0.3, 1 - t / l); return [c.x + a * f, c.y + b * f, c.z + e * f]; };
      for (let i = 0; i < ni; i += 3) for (let u = 0; u < 3; u++) { const q = (i + (u ? 3 - u : 0)) * ST, v = deep(I[q], I[q + 1], I[q + 2]), h = noise3(v[0] * 34 + seed, v[1] * 34, v[2] * 34), b = h > 0.55 ? clamp((h - 0.55) * 1.6, 0, 0.7) : 0, m = b ? 1 : 0.75 + 0.5 * h; put(v[0], v[1], v[2], -I[q + 3], -I[q + 4], -I[q + 5], lerp(MEAT[0] * m, BONE[0], b), lerp(MEAT[1] * m, BONE[1], b), lerp(MEAT[2] * m, BONE[2], b), 0.9); }
      for (const [a, b] of E) { const x = deep(a[0], a[1], a[2]), y = deep(b[0], b[1], b[2]), g = 0.7 + 0.5 * R(); _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(y[0] - a[0], y[1] - a[1], y[2] - a[2]); _n.crossVectors(_a, _b).normalize(); const f = (v, m) => put(v[0], v[1], v[2], _n.x, _n.y, _n.z, m ? BONE[0] * g : MEAT[0], m ? BONE[1] * g : MEAT[1], m ? BONE[2] * g : MEAT[2], 0.8); f(a, 0); f(b, 0); f(y, 1); f(a, 0); f(y, 1); f(x, 1); }
      return { p, n: nn, c: cc, w };
    };
    const cut = seeds.map((_, i) => planesOf(i)), broken = solid.map((m) => shatter(m.geometry, seeds, cut)), O0 = V(), fine = solid.reduce((s, m) => s + (m.geometry.index ? m.geometry.index.count : 0) / 3, 0) > 1400, skull = fine ? shatter(this.skull ||= new THREE.BoxGeometry(0.315, 0.315, 0.315, 6, 6, 6).translate(0, 0.2, 0), seeds, cut) : null; // under a mask or long hair there is a plain skull
    for (let i = 0; i < seeds.length; i++) {
      const here = stay.has(i), parts = broken.map((b) => b[i]).filter((q) => q.F.length); if (here) { broken.forEach((b, j) => { if (b[i].F.length) remains.push([solid[j], b[i].F]); }); for (const m of flat) { m.updateMatrix(); const G = m.geometry.clone().applyMatrix4(m.matrix), k = shatter(G, seeds, cut)[i]; if (k.F.length) remains.push([m, k.F]); G.dispose(); } parts.forEach((q, j) => keepF.add(shell(q.F, q.R.filter((e) => !stay.has(e[2])), O0, false, skull ? (j ? NONE : skull[i].F) : q.F))); continue; } if (!parts.length) continue;
      const o = V(); let k = 0, len = 0; for (const { F } of parts) { len += F.length; for (let j = 0; j < F.length; j += ST * 3) { o.x += F[j]; o.y += F[j + 1]; o.z += F[j + 2]; k++; } } o.divideScalar(k); const all = new Float32Array(len), E = []; len = 0; for (const q of parts) { all.set(q.F, len); len += q.F.length; for (const e of q.R) E.push(e); } const m = new THREE.Mesh(Flesh.geo(shell(all, E, o, true, skull ? skull[i].F : all)), this.fleshMat); m.quaternion.copy(Q); const w = o.clone().sub(c).normalize().multiplyScalar(0.9 + R() * 1.4).addScaledVector(d, 1.6 + R() * 3.4).multiplyScalar(0.55 + force * 0.75).applyQuaternion(Q); w.y += 0.8 + R() * 2.2; w.x += v0.x; w.y += v0.y; w.z += v0.z; this.pieces.add(m, world(o), w, 0.03 + R() * 0.012, { wet: 0.7 });
    }
    for (const m of src) m.visible = false; for (const [m, T] of remains) { const has = { color: !!m.geometry.attributes.color, dtl: !!m.geometry.attributes.dtl, uv: !!m.geometry.attributes.uv }, r = new THREE.Mesh(loose(T, has), m.material); r.userData.gore = r.userData.own = r.userData.keepFull = true; r.castShadow = r.receiveShadow = !m.material.transparent; r.renderOrder = m.renderOrder; H.add(r); }
    // what is left inside: the floor of the skull, the neck, and some of the brain
    const mound = Flesh.lump(3, (q) => { const k = noise3(q.x * 5 + seed, q.y * 5, q.z * 5), y = q.y > 0 ? 0.30 + 0.12 * k : 0.6; return [0.128 + 0.012 * k, q.y > 0.2 ? blend(MEAT, k > 0.5 ? FAT : DEEP, clamp(Math.abs(k) * 0.8, 0, 0.8)) : DEEP, [1, y, 1]]; }); keepF.add(mound, new THREE.Matrix4().makeTranslation(0, 0.055, 0)); keepF.add(this.bone(0.021, 0.07, R, true), new THREE.Matrix4().compose(V(0.004, 0.105, -0.035), _q.setFromAxisAngle(V(1, 0, 0), 0.2), V(1, 1, 1)));
    const B = this.ready().brain, left = R() < 0.65; if (left) { const m = new THREE.Matrix4().compose(V((R() - 0.5) * 0.03, 0.135, -0.01).addScaledVector(d, 0.03), _q.setFromEuler(new THREE.Euler(R() - 0.5, R() * 6, 0.5 * (R() - 0.5))), V(0.95, 0.62, 0.95)); keepF.add(B, m); } this.meat(n, 'head', keepF); X.flesh.visible = true;
    // brain: bigger lumps close by, small ones far
    const bits = few ? 4 : 8; this.ready(); for (let i = 0; i < bits; i++) { const r = i < 2 ? 0.034 + R() * 0.018 : 0.010 + R() * 0.016, m = new THREE.Mesh(this.lumps[i % 3], this.fleshMat); m.scale.setScalar(r); const w = V(R() - 0.5, R() * 0.9, R() - 0.5).multiplyScalar(i < 2 ? 1.5 : 3.4).addScaledVector(d, (i < 2 ? 1.0 : 3.6) + R() * 2.5 * force).applyQuaternion(Q); w.y += 1 + R(); this.pieces.add(m, world(V(0, 0.22, 0).addScaledVector(d, 0.05 + 0.05 * R())), w.add(_b.set(v0.x, v0.y, v0.z)), r * 0.7, { own: false }); }
    // the cloud, the spray, and what lands on the wall behind
    const P = world(c), BL = g.characters.blood; for (let i = 0; i < (few ? 2 : 4); i++) BL.hit(P, out, _c.copy(out).negate().add(UP).normalize().clone(), 1.6, v0); this.splash(P, out, 0.5, few ? 5 : 11, 5.5, seed); this.squelch(P, 1.6); if (n.voice && n.voice.src && g.audio.ready) try { n.voice.src.stop(g.audio.ctx.currentTime + 0.02); } catch { /* it had finished */ } n.voice = null; n.groansLeft = 0; if (n.addWound && n.ragdoll) { const w = world(V(0, 0.12, 0)); n.addWound('head', w, 0, { art: 6.5, up: V(0, 1, 0) }); } return true;
  }
  /** Large splashes on whatever is behind, within a cone. */
  splash(p, dir, spread, count, max, seed = 1) { const R = seeded(seed + 9); for (let i = 0; i < count; i++) { const d = dir.clone().add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(spread * 2)).normalize(), h = this.stains.cast(p, d, max); if (!h || !h.still) continue; const w = h.n.y < 0.5; this.stains.add(h.p, h.n, (i ? 0.10 + R() * 0.22 : 0.42) * (0.7 + 0.5 * h.t / max), i ? (R() < 0.5 ? 3 : 13) : 13, { dur: 0.16 }); if (w && R() < 0.7) this.stains.add(h.p.clone().setY(h.p.y - 0.12), h.n, 0.10 + R() * 0.1, 6 + (i % 2), { dir: UP, len: 3 + R() * 3, dur: 4 + R() * 5, kind: 3 }); } }

  /* ------ a limb that comes off ------ */
  /** How far a part reaches with everything on it. */
  box(n, part) { const B = new THREE.Box3(); for (const m of this.meshes(n, part)) { if (m.position.lengthSq() > 1e-9 || (m.material.transparent && !m.geometry.attributes.dtl)) continue; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); B.union(m.geometry.boundingBox); } if (B.isEmpty()) { const P = PARTS[part]; B.min.set(P.c[0] - P.s[0] / 2, P.c[1] - P.s[1] / 2, P.c[2] - P.s[2] / 2); B.max.set(P.c[0] + P.s[0] / 2, P.c[1] + P.s[1] / 2, P.c[2] + P.s[2] / 2); } return B; }
  sever(n, part, seed = 1, push = null) {
    if (!this.full || !n.ragdoll || !/^(upperArm|foreArm|thigh|shin)[LR]$/.test(part)) return false; const S = (n.gore ||= { parts: {}, off: new Set() }), rd = n.ragdoll, w = this.g.world; if (S.off.has(part)) return false; S.off.add(part); const k = ['head', 'upperArmL', 'upperArmR', 'thighL', 'thighR'].indexOf(part);
    for (const m of rd.motors.filter((q) => q.part === part)) { if (m.j.isValid()) w.removeImpulseJoint(m.j, true); rd.joints = rd.joints.filter((j) => j !== m.j); } rd.motors = rd.motors.filter((q) => q.part !== part); if (k > 0 && rd.links[k] && rd.links[k].isValid()) w.removeRigidBody(rd.links[k]);
    const P = PARTS[part], par = /^(upperArm|thigh)/.test(part) ? 'torso' : P.parent, sz = [...P.s], B = this.box(n, part), F = new Flesh().add(this.stump(B.max.x - B.min.x, B.max.z - B.min.z, seed), new THREE.Matrix4().makeTranslation((B.min.x + B.max.x) / 2, B.max.y + 0.002, (B.min.z + B.max.z) / 2)); this.meat(n, part, F); const pp = PARTS[par].pivot, o = V(P.pivot[0] - pp[0], P.pivot[1] - pp[1], P.pivot[2] - pp[2]), L = /L$/.test(part) ? 1 : -1, arm = part.startsWith('upperArm'), M = new THREE.Matrix4(); if (arm) M.compose(o.clone().add(V(-L * 0.055, -0.045, 0)), _q.setFromAxisAngle(V(0, 0, 1), -L * Math.PI / 2), V(1, 1, 1)); else { const b = this.box(n, par), low = par === 'torso'; M.compose(low ? o.clone().setY(b.min.y - 0.002) : V((b.min.x + b.max.x) / 2, b.min.y - 0.002, (b.min.z + b.max.z) / 2), _q.setFromAxisAngle(V(1, 0, 0), Math.PI), V(1, 1, 1)); if (!low) { sz[0] = b.max.x - b.min.x; sz[2] = b.max.z - b.min.z; } } this.meat(n, par, new Flesh().add(this.stump(sz[0], sz[2], seed + 3), M));
    if (arm) this.mark(n, par, o.clone().add(V(-L * 0.06, -0.04, 0.05)), V(0, 0, 1), 0.3, 13, { dur: 4 }), this.mark(n, par, o.clone().add(V(-L * 0.06, -0.04, -0.05)), V(0, 0, -1), 0.3, 13, { dur: 4 }); for (const s of [1, -1]) { this.mark(n, part, V(0, -0.05, s * sz[2] / 2), V(0, 0, s), 0.2, 13, { dur: 3 }); if (!arm) this.mark(n, par, o.clone().add(V(0, 0.05, s * sz[2] / 2)), V(0, 0, s), 0.2, 13, { dur: 3 }); }
    for (const q of [part, 'foreArm' + part.slice(-1), 'shin' + part.slice(-1)]) if (q === part || (q.startsWith('foreArm') && arm) || (q.startsWith('shin') && part.startsWith('thigh'))) n.limp.add(q); n.severed = true; const g = n.parts[par]; g.updateWorldMatrix(true, false); const wp = o.clone().applyMatrix4(g.matrixWorld); if (n.addWound) { n.addWound(par, wp, n.living ? 3.4 : 0, { art: 9, up: arm ? V(L, 0, 0) : V(0, -1, 0) }); n.addWound(part, n.parts[part].getWorldPosition(V()), 0, { art: 0, flow: 26, up: V(0, 1, 0) }); }
    const out = push ? push.clone() : V(rand(-1, 1), 0.6, rand(-1, 1)).normalize(); this.g.characters.blood.hit(wp, out, UP.clone(), 1.7); this.splash(wp, out, 0.6, this.g.isMobile ? 3 : 6, 3.2, seed); this.squelch(wp, 1.3); if (rd.parts[part].body.isValid()) { const J = rd.parts[part].body.mass() * 2.6; rd.parts[part].body.applyImpulse({ x: out.x * J, y: (out.y + 0.5) * J, z: out.z * J }, true); } return true;
  }

  /** Only so many of the big ones in one step: the rest of a crowd gets the smaller wounds. */
  heavy() { const t = this.g.simTime; if (this.hT !== t) { this.hT = t; this.hN = 0; } return this.full && ++this.hN <= (this.g.isMobile ? 2 : 5); }
  fall(n) { if (n.alive) n.toRagdoll('cut', { living: true }); }

  /* ------ one hit, after the damage has been worked out ------ */
  /** hit: {point, dir, normal, power, damage, blunt, edge, foot, blast, sweep}. Decides what it does to the body. */
  hit(n, part, hit) {
    const av = !!(n.net && n.net.player); if (!this.on || n.nonliving || (n.net && !av) || (n.boss && !n.ragdoll) || !n.parts[part]) return; const now = this.g.simTime, grp = n.parts[part]; grp.updateWorldMatrix(true, false); const inv = _m.copy(grp.matrixWorld).invert(), p = V(hit.point.x, hit.point.y, hit.point.z).applyMatrix4(inv), d = V(hit.dir.x, hit.dir.y, hit.dir.z).transformDirection(inv), nr = this.face(part, hit.blast ? p : this.snap(part, p, d), d), sw = hit.sweep ? V(hit.sweep.x, hit.sweep.y, hit.sweep.z).transformDirection(inv) : null, seed = Math.floor(Math.random() * 60000) + 1; if (part === 'head' && n.gore && n.gore.burst) return;
    const A = (n.hitSum && n.hitSum.t === now ? n.hitSum : (n.hitSum = { t: now })); A[part] = (A[part] || 0) + (hit.damage || 0); A.all = (A.all || 0) + (hit.damage || 0); const far = hit.reach ?? 0, big = hit.pellets > 1 ? A[part] : 0, tell = (k, x = {}) => this.tell(n, k, part, p, d, seed, x);
    // another player only falls when their own machine says so: what takes a head or a limb off waits for that moment
    const late = av && !n.ragdoll, wait = (k, sd, x, P = p, D = d) => { this.mark(n, part, p, nr, 0.05, 14, { dur: 0.05, kind: 2 }); this.mark(n, part, p, nr, 0.24, 13, { dur: 5 }); this.told(n, k, part, P, D, sd, x); return true; }, H = (f, P = p, D = d) => (late ? wait('h', seed, { f }, P, D) : this.burst(n, P, D, f, seed)), X = (l, sd, push) => (late ? wait('s', sd, { l }) : this.sever(n, l, sd, push)), drop = () => { if (!late) this.fall(n); };
    if (hit.foot || (hit.blunt && !hit.edge && (hit.power || 0) < 0.62 && part !== 'head')) { this.mark(n, part, p, nr, 0.15 + 0.05 * Math.random(), 14, { dur: 9, kind: 1 }); tell('b'); return; }
    if (hit.blunt && !hit.edge) { const hard = (hit.damage || 0) > 105; if (part === 'head' && hard && H(0.35)) { tell('h', { f: 0.35 }); return; } this.mark(n, part, p, nr, 0.17, 14, { dur: 8, kind: 1 }); if (part === 'head') { this.mark(n, part, p, nr, 0.12, Math.floor(Math.random() * 3), { dur: 2.5 }); this.gash(n, part, p, nr, sw || UP, 0.05, 0.014, 0.012, seed); } tell('b'); return; }
    if (hit.edge) { const hard = (hit.damage || 0) > 90, dir = sw || V(1, 0.4, 0); if (hard && /arm|thigh|shin/i.test(part) && (!n.gore || !n.gore.off.has(part)) && this.heavy()) { drop(); if (X(this.near(part, p), seed, V(hit.dir.x, 0.3, hit.dir.z).normalize())) { tell('s', { l: this.near(part, p) }); return; } } const L = 0.12 + 0.07 * Math.random(); this.gash(n, part, p, nr, dir, Math.min(L, part === 'torso' ? 0.24 : 0.15), 0.024 + 0.014 * (hit.power || 0.5), 0.05, seed); this.mark(n, part, p, nr, 0.24, 1, { dur: 5 }); this.run(n, part, p, nr); tell('g', { w: [dir.x, dir.y, dir.z] }); return; }
    if (part === 'head' && ((hit.pellets > 1 && far < 7 && A.head > 40 && (A.nh = (A.nh || 0) + 1) >= 3) || (hit.power >= 1.55 && far < 60) || (hit.blast && A.head > 90))) { A.burst = 1; if (H(clamp(1.15 - far / 14, 0.5, 1))) { tell('h', { f: clamp(1.15 - far / 14, 0.5, 1) }); return; } }
    if (/arm|thigh|shin/i.test(part) && big > 52 && far < 4.5 && this.heavy()) { const q = this.near(part, p); drop(); if (X(q, seed, V(hit.dir.x, 0.3, hit.dir.z).normalize())) { tell('s', { l: q }); return; } }
    if (hit.blast) { const dm = hit.damage || 0; if (dm > 75 && n.ragdoll) { const lim = ['foreArmL', 'thighR', 'shinL', 'upperArmR', 'foreArmR', 'thighL', 'shinR', 'upperArmL'].sort(() => Math.random() - 0.5); let c = 0; for (const q of lim) if (c < (this.g.isMobile ? 2 : 3) && Math.random() < clamp((dm - 60) / 260, 0, 0.6) && this.heavy() && this.sever(n, q, seed + c, V(hit.dir.x, 0.8, hit.dir.z).normalize())) { c++; tell('s', { l: q }); } if (dm > 170 && Math.random() < 0.4 && this.heavy() && this.burst(n, V(0, 0.2, 0), V(d.x, 0.3, d.z).normalize(), 0.9, seed)) tell('h', { f: 0.9 }); }
      for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283, s = V(Math.cos(a), Math.random() - 0.4, Math.sin(a)), q = this.skinAt(part, s); this.gash(n, part, q.p, q.n, V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5), 0.05 + Math.random() * 0.08, 0.012 + Math.random() * 0.02, 0.03, seed + i); this.mark(n, part, q.p, q.n, 0.2, 13, { dur: 2 }); } return; }
    // a bullet: a small hole going in, a torn one coming out, cloth soaking around both
    if (part === 'torso' && big > 62 && far < 4 && !A.crater) { A.crater = 1; this.gash(n, part, p, nr, UP, 0.075, 0.07, 0.055, seed); this.mark(n, part, p, nr, 0.36, 13, { dur: 3 }); this.run(n, part, p, nr); tell('c'); return; }
    this.mark(n, part, p, nr, hit.pellets > 1 ? 0.032 : 0.040, 14, { dur: 0.05, kind: 2 }); if (!(hit.pellets > 1) || Math.random() < 0.35) { this.mark(n, part, p, nr, 0.12 + 0.10 * Math.random(), Math.floor(Math.random() * 3), { dur: 9, deep: 0.8 }); if (Math.random() < 0.6) this.run(n, part, p, nr); }
    if ((hit.power || 0) > 0.8 && !hit.blunt) { const q = this.through(part, p, d); if (q) { this.gash(n, part, q.p, q.n, V(Math.random() - 0.5, 1, Math.random() - 0.5), 0.034 * hit.power, 0.028 * hit.power, 0.03, seed + 1); this.mark(n, part, q.p, q.n, 0.22, 13, { dur: 5 }); this.run(n, part, q.p, q.n); } } tell('w', { r: hit.power > 0.8 ? 1 : 0 });
  }
  /** Blood running down from a wound. */
  run(n, part, p, nr) { if (Math.abs(nr.y) > 0.6) return; const l = 2.2 + Math.random() * 2.6, s = 0.05 + Math.random() * 0.04; this.mark(n, part, p.clone().addScaledVector(UP, -s * l * 0.40), nr, s, 6 + (Math.random() * 2 | 0), { dir: UP, len: l, dur: 6 + Math.random() * 7, kind: 3 }); }
  /** The joint nearest to where a limb was struck. */
  near(part, p) { const s = part.slice(-1), y = p.y, P = PARTS[part]; if (/^(upperArm|thigh)/.test(part) && y < P.c[1] * 1.15) return (part.startsWith('thigh') ? 'shin' : 'foreArm') + s; return part; }
  /** Somebody who runs is drawn a little behind or ahead of where the bullet met them: back onto the body with it, along its own way. */
  snap(part, p, d) {
    const P = PARTS[part]; let out = 0, deep = 9, a = -9, b = 9; for (const [i, k] of ['x', 'y', 'z'].entries()) { const h = P.s[i] / 2, q = p[k] - P.c[i], e = Math.abs(q) - h; if (e > 0) out += e * e; else deep = Math.min(deep, -e); if (Math.abs(d[k]) > 1e-4) { const u = (-h - q) / d[k], v = (h - q) / d[k]; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); } else if (e > 0) b = -9; }
    if (out < 0.0025 && (out > 0 || deep < 0.05)) return p; if (a <= b && a > -0.8 && a < 0.8) return p.addScaledVector(d, a); for (const [i, k] of ['x', 'y', 'z'].entries()) p[k] = clamp(p[k], P.c[i] - P.s[i] / 2, P.c[i] + P.s[i] / 2); return p;
  }
  /** Which side of the box of a part a point lies on. */
  face(part, p, d) { const P = PARTS[part], x = (p.x - P.c[0]) / P.s[0], y = (p.y - P.c[1]) / P.s[1], z = (p.z - P.c[2]) / P.s[2], ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z), limb = part !== 'torso' && part !== 'head', o = V(); if (ay > ax && ay > az && ay > 0.46 && !limb) o.set(0, Math.sign(y), 0); else if (ax > az) o.set(Math.sign(x), 0, 0); else o.set(0, 0, Math.sign(z)); return o.dot(d) > 0.2 ? (Math.abs(d.x) > Math.abs(d.z) ? V(-Math.sign(d.x), 0, 0) : V(0, 0, -Math.sign(d.z))) : o; }
  /** Where a line leaves the box of a part. */
  through(part, p, d) { const P = PARTS[part]; let t = 9, k = 0; for (const [i, a] of ['x', 'y', 'z'].entries()) { const v = d[a]; if (Math.abs(v) < 1e-4) continue; const e = ((v > 0 ? 1 : -1) * P.s[i] / 2 + P.c[i] - p[a]) / v; if (e > 0.02 && e < t) { t = e; k = i; } } if (t > 0.6) return null; const n = V(); n.setComponent(k, Math.sign(d.getComponent(k))); if (k === 1) return null; return { p: p.clone().addScaledVector(d, t), n }; }
  skinAt(part, d) { const P = PARTS[part], c = V(...P.c), q = this.through(part, c, V(d.x, d.y * 0.5, d.z).normalize()); return q || { p: c.add(V(0, 0, P.s[2] / 2)), n: V(0, 0, 1) }; }

  /* ------ shared with the others on a server ------ */
  tell(n, k, part, p, d, seed, x) { const N = this.g.net; if (!N || !N.on) return; const who = n.net && n.net.player ? n.net.player.id : n.isPlayer ? N.me : null; if (who || (N.host && n.nid)) N.send(who ? 'pg' : 'ng', [who || n.nid, k, part, +p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3), +d.x.toFixed(2), +d.y.toFixed(2), +d.z.toFixed(2), seed, x]); }
  /** The same wound on somebody else's screen. */
  told(n, k, part, p, d, seed, x = {}) { if (!this.on || !n.parts[part]) return; const t0 = this.g.simTime, pl = !!(n.net && n.net.player), hold = () => (n.goreWait ||= []).push(() => { if (!pl || this.g.simTime - t0 < 3) this.told(n, k, part, p, d, seed, x); }), nr = this.face(part, p, d); if (k === 'h') { if (!n.ragdoll) { hold(); return; } this.burst(n, p, d, clamp(+x.f || 1, 0.2, 1), seed); } else if (k === 's') { const l = String(x.l); if (!PARTS[l]) return; if (!n.ragdoll) { hold(); return; } this.sever(n, l, seed); } else if (k === 'b') this.mark(n, part, p, nr, 0.17, 14, { dur: 9, kind: 1 }); else if (k === 'g') { const w = Array.isArray(x.w) ? V(+x.w[0] || 0, +x.w[1] || 0, +x.w[2] || 0) : UP; this.gash(n, part, p, nr, w, 0.16, 0.03, 0.05, seed); this.mark(n, part, p, nr, 0.24, 1, { dur: 5 }); } else if (k === 'c') { this.gash(n, part, p, nr, UP, 0.075, 0.07, 0.055, seed); this.mark(n, part, p, nr, 0.36, 13, { dur: 3 }); } else if (k === 'w') { this.mark(n, part, p, nr, 0.036, 14, { dur: 0.05, kind: 2 }); this.mark(n, part, p, nr, 0.18, seed % 3, { dur: 9, deep: 0.8 }); this.run(n, part, p, nr); } }

  /** The player has just died: what hit them shows on the body that falls. how: 'gunshot', 'melee', 'blast' or 'burn'. */
  slain(n, from, how, power = 1) {
    if (!this.on || !n || !n.ragdoll || how === 'burn') return; const T = n.parts.torso; T.updateWorldMatrix(true, false); const c = T.getWorldPosition(V()), w = V(c.x - from.x, 0, c.z - from.z); if (w.lengthSq() < 1e-4) w.set(0, 0, 1); w.normalize(); const seed = Math.floor(Math.random() * 60000) + 1;
    if (how === 'blast') { this.hit(n, 'torso', { point: c, dir: w, blast: true, power: 1.6, damage: 90 * power }); return; }
    const d = w.clone().transformDirection(_m.copy(T.matrixWorld).invert()), q = this.skinAt('torso', d.clone().negate()), p = q.p; p.y += rand(-0.08, 0.1); const k = how === 'melee' ? 'b' : 'w'; this.told(n, k, 'torso', p, d, seed); this.tell(n, k, 'torso', p, d, seed, {});
  }

  update(dt) { uT.value = this.g.simTime; this.stains.update(dt); this.pieces.update(dt); }
  /** A wound on the player's own body, as seen when looking down. part null: clean again. */
  own(part, at, dir) {
    const B = this.g.playerBody; if (!B) return; const n = this.me ||= { gore: null, parts: null }; if (!part || n.parts !== B.parts) { if (n.gore && n.parts) this.wash(n); n.gore = null; n.parts = B.parts; if (!part) return; } if (!this.on || !B.parts[part]) return;
    const P = B.parts[part], inv = _m.copy(P.matrixWorld).invert(), p = at.clone().applyMatrix4(inv), d = dir.clone().transformDirection(inv), q = this.snap(part, p, d), nr = this.face(part, q, d); this.mark(n, part, q, nr, 0.045, 14, { dur: 0.05, kind: 2 }); this.mark(n, part, q, nr, 0.2, 1, { dur: 7 }); this.run(n, part, q, nr);
  }
  /** Somebody is removed: what was made for them goes too. */
  drop(n) { if (!n.gore) return; for (const X of Object.values(n.gore.parts)) { if (X.skin) X.skin.geometry.dispose(); if (X.flesh) X.flesh.geometry.dispose(); } if (n.parts) for (const P of Object.values(n.parts)) for (const m of P.children) if (m.isMesh && (m.userData.cut || m.userData.own)) m.geometry.dispose(); n.gore = null; }
  clear() { this.stains.clear(); this.pieces.clear(); }
  /** Clean skin and clothes again; what is open stays open. */
  wash(n) { if (n.gore) for (const X of Object.values(n.gore.parts)) if (X.skin) { X.skin.removeFromParent(); X.skin.geometry.dispose(); X.skin = null; X.stains.length = 0; } }
  /** The shapes everybody has inside. */
  ready() { this.brain ||= brainLump(this.g.isMobile ? 7 : 11); this.skull ||= new THREE.BoxGeometry(0.315, 0.315, 0.315, 6, 6, 6).translate(0, 0.2, 0); corners(this.skull); this.lumps ||= [0, 1, 2].map((k) => { const q = Flesh.lump(4, (e) => { const f = Math.abs(Math.sin(e.x * 7 + k * 3 + 2 * Math.sin(e.y * 5 + e.z * 4))), h = 1 + 0.25 * noise3(e.x * 2 + k * 5, e.y * 2, e.z * 2); return [h * (0.86 + 0.14 * f), blend(tint(MEAT, 0.9), BRAIN, clamp(f * 1.6, 0, 1)), [1, 0.72, 0.85]]; }).geo(); return q; }); return this; }
  /** One of each, for the graphics card to get ready behind the loading screen. */
  samples() { sdf(); this.ready(); const F = Flesh.lump(0, () => [0.01, MEAT]).geo(), a = new THREE.Mesh(F, this.fleshMat), g = new THREE.PlaneGeometry(0.01, 0.01), n = 4; g.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('aL', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); const b = new THREE.Mesh(g, this.skinMat); for (const m of [a, b]) { m.frustumCulled = false; m.receiveShadow = true; } a.castShadow = true; this.stains.mesh.count = Math.max(1, this.stains.mesh.count); return [a, b]; }
}
export { lerp as _lerp, _s, _q2 };
