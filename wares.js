// wares.js - china and glass from their real outline. Every piece is a wall spun round an axis: the same outline that Blender
// built the model from is cut here into shards, so the shards are curved, as thick as the wall was, carry their share of the
// pattern or the label, and fit back together.
import * as THREE from 'three';

const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Room for triangles that grows as it is filled. */
class Tris {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; }
  tri(a, b, c, na, nb, nc, ua, ub, uc, k) {
    const x1 = b[0] - a[0], y1 = b[1] - a[1], z1 = b[2] - a[2], x2 = c[0] - a[0], y2 = c[1] - a[1], z2 = c[2] - a[2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; if (x * x + y * y + z * z < 1e-17) return;
    if (!na) { const l = Math.hypot(x, y, z); na = nb = nc = [x / l, y / l, z / l]; }
    this.P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); this.N.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]); this.U.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]); this.C.push(k, k, k, k, k, k, k, k, k);
  }
  done() { return { n: this.P.length / 3, P: Float32Array.from(this.P), N: Float32Array.from(this.N), C: Float32Array.from(this.C), U: Float32Array.from(this.U) }; }
}

export class Ware {
  /** meta: { id, p: stations (outside radius, height, inside radius, height), o / i: material of each ring, l: labels, m: material names, c: raw edge, J } */
  constructor(meta, spec, cls) {
    this.id = meta.id; this.J = meta.J; this.cap = meta.c; this.m = meta.m; this.cls = cls; const S = []; for (let k = 0; k < meta.p.length; k += 4) S.push(meta.p.slice(k, k + 4));
    let R = 0, y0 = 1e9, y1 = -1e9; for (const s of S) { R = Math.max(R, s[0], s[2]); y0 = Math.min(y0, s[1], s[3]); y1 = Math.max(y1, s[1], s[3]); } this.R = R; this.y0 = y0; this.y1 = y1; this.S = S; this.flat = y1 - y0 < R * 0.62; this.H = y1 - y0;
    // pictures: a face seen from above, a label seen from the front; stretched over the box of what carries them
    this.pic = {}; const pl = (k) => { const s = spec && spec(k); return !!(s && s.planar && s.tex); }; this.tile = {}; for (const k of [...meta.m, meta.c]) { const s = spec && spec(k); this.tile[k] = s && s.tex && !s.planar ? s.tile || 1 : 0; }
    this.rows = S.length - 1; this.o = meta.o; this.i = meta.i; this.lab = meta.l || [];
    for (const [a, b, h, m] of this.lab) { let r = 0, lo = 1e9, hi = -1e9; for (let k = a; k <= b; k++) { r = Math.max(r, S[k][0]); lo = Math.min(lo, S[k][1]); hi = Math.max(hi, S[k][1]); } this.pic[meta.m[m]] = { front: true, w: r * Math.sin(Math.min(h, Math.PI / 2)), lo, hi }; }
    for (const [side, L] of [[2, this.i], [0, this.o]]) L.forEach((m, k) => { const key = meta.m[m]; if (!pl(key) || (this.pic[key] && this.pic[key].front)) return; const e = this.pic[key] ||= { front: false, w: 0 }; e.w = Math.max(e.w, S[k][side], S[k + 1][side]); });
    // smooth where the outline curves, sharp where it has a corner
    const nrm = (a, b, f) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y); return l < 1e-7 ? null : [y / l * f, -x / l * f]; }; this.nO = []; this.nI = []; const side = (c, f, out) => {
      const seg = []; for (let k = 0; k < this.rows; k++) seg.push(nrm([S[k][c], S[k][c + 1]], [S[k + 1][c], S[k + 1][c + 1]], f)); for (let k = 0; k < this.rows; k++) if (!seg[k]) seg[k] = seg[k - 1] || seg.find(Boolean) || [0, 1];
      for (let k = 0; k < this.rows; k++) { const mix = (a, b) => { if (!b || a[0] * b[0] + a[1] * b[1] < 0.72) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }; out.push([mix(seg[k], seg[k - 1]), mix(seg[k], seg[k + 1])]); } }; side(0, 1, this.nO); side(2, -1, this.nI);
    // how far down inside a point lies: the bottom of a cup is darker than its rim
    this.deep = S.map((s) => (this.flat ? 0 : clamp((y1 - s[3]) / Math.max(0.03, R * 3.2), 0, 1)));
  }
  uv(key, p) {
    const q = this.pic[key]; if (q) return q.front ? [clamp((p[0] / q.w + 1) / 2, 0, 1), clamp((p[1] - q.lo) / Math.max(1e-6, q.hi - q.lo), 0, 1)] : [(p[0] / q.w + 1) / 2, 1 - (p[2] / q.w + 1) / 2]; const t = this.tile[key]; return t ? [(p[0] + p[2] * 0.7) / t, (p[1] + p[2]) / t] : [0, 0];
  }
  /** The material of ring k on the outside at angle a. */
  outer(k, a) { for (const [f, t, h, m] of this.lab) if (k >= f && k < t && Math.abs(wrap(a)) < h) return this.m[m]; return this.m[this.o[k]]; }

  /** The whole thing as triangles per material: Map(key -> soup). seg: how round. */
  lathe(seg = 24, M = null) {
    const by = new Map(), S = this.S, B = (k) => { let b = by.get(k); if (!b) by.set(k, b = new Tris()); return b; }, P = (r, y, a) => [Math.sin(a) * r, y, Math.cos(a) * r], N = (n, a) => [Math.sin(a) * n[0], n[1], Math.cos(a) * n[0]];
    for (let k = 0; k < this.rows; k++) for (let j = 0; j < seg; j++) {
      const a = TAU * j / seg, b = TAU * (j + 1) / seg, [r0, y0, s0, z0] = S[k], [r1, y1, s1, z1] = S[k + 1], put = (key, p0, p1, p2, p3, n0, n1, s, k0, k1) => { const T = B(key), q = [P(...p0, a), P(...p1, b), P(...p2, b), P(...p3, a)], n = [N(n0, a), N(n0, b), N(n1, b), N(n1, a)], u = q.map((p) => this.uv(key, p)), c = (k0 + k1) / 2; if (s > 0) { T.tri(q[0], q[1], q[2], n[0], n[1], n[2], u[0], u[1], u[2], c); T.tri(q[0], q[2], q[3], n[0], n[2], n[3], u[0], u[2], u[3], c); } else { T.tri(q[0], q[2], q[1], n[0], n[2], n[1], u[0], u[2], u[1], c); T.tri(q[0], q[3], q[2], n[0], n[3], n[2], u[0], u[3], u[2], c); } };
      put(this.outer(k, (a + b) / 2), [r0, y0], [r0, y0], [r1, y1], [r1, y1], this.nO[k][0], this.nO[k][1], 1, 1, 1); put(this.m[this.i[k]], [s0, z0], [s0, z0], [s1, z1], [s1, z1], this.nI[k][0], this.nI[k][1], -1, this.dark(k), this.dark(k + 1));
    }
    const out = new Map(); for (const [k, t] of by) { const s = t.done(); if (M) move(s, M); out.set(k, s); } return out;
  }
  dark(k) { return this.flat || this.cls === 'glass' ? 1 : 1 - this.deep[k] * 0.45; }

  /** Rings fine enough to run a crack across: [t along ring k] rows, shared by every breaking. */
  get grid() {
    if (this._g) return this._g; const S = this.S, step = clamp(this.R * 0.24, 0.0070, 0.013), T = []; for (let k = 0; k < this.rows; k++) { const m = Math.max(Math.hypot(S[k + 1][0] - S[k][0], S[k + 1][1] - S[k][1]), Math.hypot(S[k + 1][2] - S[k][2], S[k + 1][3] - S[k][3])), n = clamp(Math.round(m / step), 1, 6); for (let i = 0; i < n; i++) T.push([k, i / n, (i + 1) / n]); }
    const seg = clamp(Math.round(TAU * this.R / (step * 1.25) / 8) * 8, 24, 48); return (this._g = { T, seg });
  }

  /**
   * Break it. at: where it was struck (own coordinates); n: how many pieces to aim for; R: random numbers.
   * Cracks start at the blow and run away from it, so pieces are slivers there and long and large further off; the
   * foot of a bottle and its neck are thick and usually stay whole. Returns [{ parts: Map(key -> soup), area, mid, thin }].
   */
  shatter(at, n, R = Math.random) {
    const S = this.S, { T, seg } = this.grid, glass = this.cls === 'glass', rows = T.length + 1, V = rows * seg, O = new Float32Array(V * 3), I = new Float32Array(V * 3), Q = new Float32Array(V * 4), A = new Float32Array(V), lerp = (a, b, t) => a + (b - a) * t;
    const ca = [], sa = []; for (let j = 0; j <= seg; j++) { ca.push(Math.cos(TAU * j / seg)); sa.push(Math.sin(TAU * j / seg)); }
    // where the crack starts from, on the wall itself
    const ky = this.flat ? 0.4 : 0.72, r0 = this.flat ? 0.022 : clamp(this.R * 0.5, 0.012, 0.03), kr = (this.flat ? 0.62 : 0.80) * (glass ? 0.92 : 1), c = [at.x, at.y, at.z]; { const r = Math.hypot(c[0], c[2]); if (r > this.R) { c[0] *= this.R / r; c[2] *= this.R / r; } c[1] = clamp(c[1], this.y0, this.y1); if (this.flat) c[1] = 0; }
    const D3 = 1 / 0.021, B = [[1, 0.3, 0.5, 0], [-0.4, 1.1, 0.2, 1.7], [0.3, -0.5, 1.2, 4.1], [1.9, 0.9, -1.1, 2.2], [-1.3, 2.1, 1.6, 5.3], [2.4, -1.8, 2.0, 0.6]], W = new Float32Array(V * 6);
    for (let r = 0; r < rows; r++) {
      const [k, t] = r < T.length ? T[r] : [this.rows - 1, 1], a = S[k], b = S[k + 1], ro = lerp(a[0], b[0], t), yo = lerp(a[1], b[1], t), ri = lerp(a[2], b[2], t), yi = lerp(a[3], b[3], t), rm = (ro + ri) / 2, ym = (yo + yi) / 2;
      for (let j = 0; j < seg; j++) {
        const v = r * seg + j, s = sa[j], co = ca[j]; O[v * 3] = s * ro; O[v * 3 + 1] = yo; O[v * 3 + 2] = co * ro; I[v * 3] = s * ri; I[v * 3 + 1] = yi; I[v * 3 + 2] = co * ri; const x = s * rm, z = co * rm, dx = x - c[0], dy = (this.flat ? 0 : ym - c[1]) * ky, dz = z - c[2], d = Math.hypot(dx, dy, dz) + 1e-6, q = Math.min(1, d / (r0 * 0.6)); Q[v * 4] = Math.log(1 + d / r0) * kr; Q[v * 4 + 1] = dx / d * q; Q[v * 4 + 2] = dy / d * q; Q[v * 4 + 3] = dz / d * q; A[v] = rm;
        for (let m = 0; m < 6; m++) { const w = B[m], f = D3 * (glass ? 0.42 : 1); W[v * 6 + m] = Math.sin((x * w[0] + ym * w[1] + z * w[2]) * f + w[3]); }
      }
    }
    // the hearts of the pieces: spread evenly in that stretched space
    const seeds = [], pickV = () => { for (let g = 0; g < 40; g++) { const v = R() * V | 0; if (R() * this.R < A[v] + this.R * 0.08) return v; } return R() * V | 0; }; const far = (v) => { let m = 1e9; for (const s of seeds) { let d = 0; for (let k = 0; k < 4; k++) d += (Q[v * 4 + k] - Q[s.v * 4 + k]) ** 2; if (d < m) m = d; } return m; };
    if (!this.flat && R() < 0.8) seeds.push({ v: (R() * seg) | 0, b: glass ? 0.34 : 0.16 }); if (!this.flat && this.H > this.R * 4 && R() < 0.75) seeds.push({ v: (rows - 2 - (R() * 3 | 0)) * seg + (R() * seg | 0), b: 0.20 });
    while (seeds.length < n) { let bv = 0, bd = -1; const tries = 5 + (R() * 9 | 0); for (let k = 0; k < tries; k++) { const v = pickV(), d = far(v); if (d > bd) { bd = d; bv = v; } } seeds.push({ v: bv, b: (R() - 0.5) * 0.12 }); }
    const m = seeds.length, F = new Float32Array(V * m), own = new Uint8Array(V), amp = glass ? 0.05 : 0.062; for (let i = 0; i < m; i++) { const s = seeds[i], w = []; for (let k = 0; k < 6; k++) w.push((R() - 0.5) * 2 * amp * (k > 2 ? (glass ? 0.35 : 1.1) : 1)); for (let v = 0; v < V; v++) { let d = 0; for (let k = 0; k < 4; k++) { const e = Q[v * 4 + k] - Q[s.v * 4 + k]; d += e * e; } let f = Math.sqrt(d) - s.b; for (let k = 0; k < 6; k++) f += w[k] * W[v * 6 + k]; F[v * m + i] = f; } }
    for (let v = 0; v < V; v++) { let b = 0; for (let i = 1; i < m; i++) if (F[v * m + i] < F[v * m + b]) b = i; own[v] = b; }

    const out = seeds.map(() => ({ by: new Map(), area: 0, mid: [0, 0, 0], thin: [0, 0, 0] })), box = (o, k) => { let b = o.by.get(k); if (!b) o.by.set(k, b = new Tris()); return b; };
    const pos = (X, v, s, t) => { const w = [(1 - s) * (1 - t), s * (1 - t), s * t, (1 - s) * t], q = [0, 0, 0]; for (let c4 = 0; c4 < 4; c4++) { const e = v[c4] * 3; q[0] += X[e] * w[c4]; q[1] += X[e + 1] * w[c4]; q[2] += X[e + 2] * w[c4]; } return q; };
    const lean = (n, s, a0, a1) => { const a = lerp(a0, a1, s); return [Math.sin(a) * n[0], n[1], Math.cos(a) * n[0]]; }, mixn = (p, q, t) => { const x = lerp(p[0], q[0], t), y = lerp(p[1], q[1], t), l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    const emit = (i, poly, v, r, j) => {
      const o = out[i], [k, t0, t1] = T[r], a0 = TAU * j / seg, a1 = TAU * (j + 1) / seg, ko = this.outer(k, (a0 + a1) / 2), ki = this.m[this.i[k]], Bo = box(o, ko), Bi = box(o, ki), pts = poly.map((p) => { const s = p[0], t = p[1], T1 = lerp(t0, t1, t), a = pos(O, v, s, t), b = pos(I, v, s, t); return { a, b, na: lean(mixn(this.nO[k][0], this.nO[k][1], T1), s, a0, a1), nb: lean(mixn(this.nI[k][0], this.nI[k][1], T1), s, a0, a1), ua: this.uv(ko, a), ub: this.uv(ki, b) }; }), dk = (this.dark(k) + this.dark(k + 1)) / 2;
      for (let q = 1; q + 1 < pts.length; q++) { const x = pts[0], y = pts[q], z = pts[q + 1]; Bo.tri(x.a, y.a, z.a, x.na, y.na, z.na, x.ua, y.ua, z.ua, 1); Bi.tri(x.b, z.b, y.b, x.nb, z.nb, y.nb, x.ub, z.ub, y.ub, dk); const e = [y.a[0] - x.a[0], y.a[1] - x.a[1], y.a[2] - x.a[2]], f = [z.a[0] - x.a[0], z.a[1] - x.a[1], z.a[2] - x.a[2]], c3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], ar = Math.hypot(...c3) / 2; o.area += ar; for (let w = 0; w < 3; w++) { o.mid[w] += (x.a[w] + y.a[w] + z.a[w] + x.b[w] + y.b[w] + z.b[w]) / 6 * ar; o.thin[w] += c3[w] / 2; } }
      let Bc = null; poly.forEach((p, q) => { if (!p[2]) return; Bc ||= box(o, this.cap); const x = pts[q], y = pts[(q + 1) % pts.length], u = [0, 1, 2].map(() => this.uv(this.cap, x.a)), u2 = this.uv(this.cap, y.a), ub = this.uv(this.cap, x.b); Bc.tri(x.a, x.b, y.b, null, null, null, u[0], ub, u2, 0.97); Bc.tri(x.a, y.b, y.a, null, null, null, u[0], u2, u2, 0.97); });
    };
    const near = [], G = new Float32Array(4 * m);
    for (let r = 0; r < T.length; r++) for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg, v = [r * seg + j, r * seg + j2, (r + 1) * seg + j2, (r + 1) * seg + j], o0 = own[v[0]];
      const quad = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]; if (o0 === own[v[1]] && o0 === own[v[2]] && o0 === own[v[3]]) { emit(o0, quad, v, r, j); continue; }
      near.length = 0; const lo = v.map((q) => F[q * m + own[q]]); for (let i = 0; i < m; i++) { let ok = false; for (let q = 0; q < 4; q++) { const f = F[v[q] * m + i]; G[q * m + i] = f; if (f - lo[q] < 0.22) ok = true; } if (ok) near.push(i); }
      for (const i of near) {
        let poly = quad.map((p, q) => [p[0], p[1], 0, near.map((h) => G[q * m + h])]); const me = near.indexOf(i);
        for (let h = 0; h < near.length && poly.length > 2; h++) {
          if (h === me) continue; const nx = [], L = poly.length; for (let q = 0; q < L; q++) {
            const a = poly[q], b = poly[(q + 1) % L], fa = a[3][me] - a[3][h] + (me > h ? 1e-7 : 0), fb = b[3][me] - b[3][h] + (me > h ? 1e-7 : 0); if (fa <= 0) nx.push(a);
            if ((fa <= 0) !== (fb <= 0)) { const t = fa / (fa - fb), e = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), fa <= 0 ? 1 : a[2], a[3].map((x, w) => lerp(x, b[3][w], t))]; nx.push(e); }
          } poly = nx;
        }
        if (poly.length > 2) emit(i, poly, v, r, j);
      }
    }
    const L = []; for (const o of out) { if (o.area < 2e-7) continue; const parts = new Map(); for (const [k, t] of o.by) if (t.P.length) parts.set(k, t.done()); if (!parts.size) continue; const l = Math.hypot(...o.thin) || 1; L.push({ parts, area: o.area, mid: new THREE.Vector3(...o.mid.map((x) => x / o.area)), thin: new THREE.Vector3(o.thin[0] / l, o.thin[1] / l, o.thin[2] / l) }); } return L;
  }
}

const _v = new THREE.Vector3(), _n = new THREE.Matrix3();
/** Move a soup, in place. */
export function move(s, M) { _n.getNormalMatrix(M); for (let i = 0; i < s.n; i++) { _v.fromArray(s.P, i * 3).applyMatrix4(M).toArray(s.P, i * 3); _v.fromArray(s.N, i * 3).applyMatrix3(_n).normalize().toArray(s.N, i * 3); } return s; }
/** Where one of a set stands in it. */
export const spotOf = (w) => new THREE.Matrix4().compose(new THREE.Vector3(...(w.p || [0, 0, 0])), new THREE.Quaternion(...(w.q || [0, 0, 0, 1])), new THREE.Vector3(1, 1, 1));
export const geoOf = (s) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(s.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(s.N, 3)); g.setAttribute('color', new THREE.BufferAttribute(s.C, 3)); g.setAttribute('uv', new THREE.BufferAttribute(s.U, 2)); return g; };
