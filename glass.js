// glass.js - how vehicle windows break. The crack patterns are grown, not drawn: every crack runs outward from the blow a
// centimetre at a time, wanders, forks and dies, and slower ring cracks join neighbours up. The result is kept as a picture of
// distances, so the lines stay hair thin up close, and each piece of glass between them is tipped a little, so it catches the
// light by itself. Laminated windscreens keep the pieces; hardened side windows turn to grains all at once and pour out.
import * as THREE from 'three';

const N = 512, TILES = 2, FAR = 10; // pixels per pattern, patterns per side, distance (pixels) that counts as "no crack here"
export const SLOTS = 8;
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

/** One pattern: R distance to the nearest crack, G when the crack gets there, B and A the tilt of the piece. */
function grow(out, ox, oy, W, seed) {
  const R = rng(seed), D = new Float32Array(N * N).fill(FAR), T = new Float32Array(N * N).fill(1), H = N / 2, U = H * 0.985;
  const seg = (x0, y0, x1, y1, t0, t1) => { // all in the unit disc
    x0 = H + x0 * U; y0 = H + y0 * U; x1 = H + x1 * U; y1 = H + y1 * U; const ex = x1 - x0, ey = y1 - y0, e2 = ex * ex + ey * ey || 1, ax = Math.max(0, Math.floor(Math.min(x0, x1) - FAR)), bx = Math.min(N - 1, Math.ceil(Math.max(x0, x1) + FAR)), ay = Math.max(0, Math.floor(Math.min(y0, y1) - FAR)), by = Math.min(N - 1, Math.ceil(Math.max(y0, y1) + FAR));
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) { const h = Math.max(0, Math.min(1, ((x - x0) * ex + (y - y0) * ey) / e2)), d = Math.hypot(x - x0 - ex * h, y - y0 - ey * h), i = y * N + x; if (d < D[i]) { D[i] = d; T[i] = t0 + (t1 - t0) * h; } }
  };
  const rays = [], n = 15 + Math.floor(R() * 8); let a0 = R() * 6.28;
  const run = (a, r, x, y, len, deep) => {
    const pts = [[x, y, r]]; let bend = 0; const st = 0.016; while (r < len) { bend = bend * 0.86 + (R() - 0.5) * 0.17; a += bend * 0.5 + (R() < 0.05 ? (R() - 0.5) * 0.5 : 0); const nx = x + Math.cos(a) * st, ny = y + Math.sin(a) * st, r2 = r + st * (deep ? 1.15 : 1); if (Math.hypot(nx, ny) > 0.99) break; seg(x, y, nx, ny, r, r2); x = nx; y = ny; r = r2; pts.push([x, y, r]);
      if (deep < 3 && r > 0.10 && R() < 0.034) run(a + (R() < 0.5 ? -1 : 1) * (0.28 + R() * 0.5), r, x, y, Math.min(1, r + 0.10 + R() * 0.45), deep + 1); } return pts;
  };
  for (let i = 0; i < n; i++) { a0 += 6.283 / n * (0.45 + R() * 1.1); const k = R(); rays.push([a0 % 6.283, run(a0, 0.012, Math.cos(a0) * 0.012, Math.sin(a0) * 0.012, k < 0.34 ? 1 : k < 0.7 ? 0.45 + R() * 0.4 : 0.15 + R() * 0.25, 0)]); }
  // ring cracks: from one long crack to the next, each at its own distance, fewer further out
  rays.sort((p, q) => p[0] - q[0]); const at = (P, r) => { for (const p of P) if (Math.hypot(p[0], p[1]) >= r) return p; return null; };
  for (let i = 0; i < n; i++) { const A = rays[i][1], B = rays[(i + 1) % n][1]; let r = 0.022 + R() * 0.02; while (r < 0.9) { const p = at(A, r), q = at(B, r * (0.88 + R() * 0.26)); if (!p || !q) break; if (R() < 0.95 - r * 1.15) { const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], ml = Math.hypot(...m) || 1, w = (R() - 0.62) * 0.16 * Math.hypot(p[0] - q[0], p[1] - q[1]), c = [m[0] - m[0] / ml * w, m[1] - m[1] / ml * w], t = r * 1.25 + 0.03; seg(p[0], p[1], c[0], c[1], t, t + 0.02); seg(c[0], c[1], q[0], q[1], t + 0.02, t + 0.04); } r *= 1.32 + R() * 0.55; } }
  // the pieces between the cracks
  const L = new Int32Array(N * N), st = new Int32Array(N * N), tx = [128], ty = [128]; let id = 0;
  for (let i = 0; i < N * N; i++) { if (L[i] || D[i] < 0.9) continue; id++; let sp = 0; st[sp++] = i; L[i] = id; const x0 = i % N - H, y0 = (i / N | 0) - H, far = Math.hypot(x0, y0) / H, k = 0.18 + 0.82 * Math.pow(1 - Math.min(1, far), 1.5), a = R() * 6.28, m = (0.35 + 0.65 * R()) * k * 118; tx[id] = 128 + Math.cos(a) * m; ty[id] = 128 + Math.sin(a) * m;
    while (sp) { const j = st[--sp], x = j % N, y = j / N | 0; if (x > 0 && !L[j - 1] && D[j - 1] >= 0.9) L[st[sp++] = j - 1] = id; if (x < N - 1 && !L[j + 1] && D[j + 1] >= 0.9) L[st[sp++] = j + 1] = id; if (y > 0 && !L[j - N] && D[j - N] >= 0.9) L[st[sp++] = j - N] = id; if (y < N - 1 && !L[j + N] && D[j + N] >= 0.9) L[st[sp++] = j + N] = id; } }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; let l = L[i]; if (!l) for (const o of [1, -1, N, -N, 2, -2]) if (L[i + o]) { l = L[i + o]; break; } const o = ((oy + y) * W + ox + x) * 4; out[o] = Math.min(255, D[i] / FAR * 255); out[o + 1] = Math.min(255, T[i] * 255); out[o + 2] = tx[l]; out[o + 3] = ty[l]; }
}
let tex = null;
export function crackTexture() {
  if (tex) return tex; const W = N * TILES, d = new Uint8Array(W * W * 4), all = (f) => { for (let j = 0; j < TILES; j++) for (let i = 0; i < TILES; i++) f(d, i * N, j * N, W, 4711 + i * 977 + j * 3331); };
  tex = new THREE.DataTexture(d, W, W, THREE.RGBAFormat, THREE.UnsignedByteType); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  // growing them takes a fifth of a second, which another thread does while the game goes on
  const here = () => { all(grow); tex.needsUpdate = true; }; try { const url = URL.createObjectURL(new Blob([`const N = ${N}, TILES = ${TILES}, FAR = ${FAR}; const rng = ${rng}; ${grow}; const W = N * TILES, d = new Uint8Array(W * W * 4); (${all})(grow); postMessage(d, [d.buffer]);`], { type: 'text/javascript' })), w = new Worker(url); w.onmessage = (e) => { d.set(e.data); tex.needsUpdate = true; w.terminate(); URL.revokeObjectURL(url); }; w.onerror = () => { w.terminate(); here(); }; } catch { here(); } return tex;
}
const zero = () => Array.from({ length: SLOTS }, () => new THREE.Vector4());
/** uCrack: where and how far it has got; uCrackN: way the pane faces, final size; uHole: gaps. */
export const glassUniforms = (src) => ({ uCrack: { value: src ? src.uCrack.value.map((v) => v.clone()) : zero() }, uCrackN: { value: src ? src.uCrackN.value.map((v) => v.clone()) : zero() }, uHole: { value: src ? src.uHole.value.map((v) => v.clone()) : zero() }, uPane: { value: src ? src.uPane.value.slice() : new Float32Array(SLOTS * 2).fill(-1) }, uCrackT: { value: null }, uNC: { value: src ? src.uNC.value : 0 }, uNH: { value: src ? src.uNH.value : 0 } });

export const GLASS_HEAD = /* glsl */`
  uniform vec4 uCrack[${SLOTS}], uCrackN[${SLOTS}], uHole[${SLOTS}]; uniform sampler2D uCrackT; uniform int uNC, uNH; uniform float uPane[${SLOTS * 2}]; varying float vCraze, vPane;
  vec2 gh2(vec2 p) { vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(q) * 43758.5453); }
  /* grains: distance to the nearest joint, and the grain's own number */
  vec3 grains(vec2 p) { vec2 i = floor(p), f = p - i, b = vec2(0.0), o = vec2(0.0); float m = 8.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), r = g + gh2(i + g) * 0.86 - f; float d = dot(r, r); if (d < m) { m = d; b = r; o = g; } } float e = 8.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = o + vec2(float(x), float(y)), r = g + gh2(i + g) * 0.86 - f, q = r - b; if (dot(q, q) > 1e-4) e = min(e, dot(0.5 * (b + r), normalize(q))); } return vec3(e, gh2(i + o + 7.0)); }`;
/** Works out line (white of the crack), powder and the tilt of the piece. Needs p_ (metres on the pane as built) and n_. */
export const GLASS_MAIN = /* glsl */`
  float cr_ = 0.0, fro_ = 0.0; vec2 tilt_ = vec2(0.0); vec3 nn_ = normalize(vRestN), tu_ = normalize(abs(nn_.y) > 0.9 ? vec3(1, 0, 0) : cross(vec3(0, 1, 0), nn_)), tv_ = cross(nn_, tu_); vec2 pp2_ = vec2(dot(vRest, tu_), dot(vRest, tv_)); float px_ = max(length(fwidth(pp2_)) * 0.7, 1e-5), glint_ = 0.5;
  for (int i = 0; i < ${SLOTS}; i++) { if (i >= uNH) break; if (uHole[i].w <= 0.0 || abs(uPane[i + ${SLOTS}] - vPane) > 0.5) continue; vec3 d_ = vRest - uHole[i].xyz; float r_ = length(d_), a_ = atan(dot(d_, tv_), dot(d_, tu_)); float w_ = uHole[i].w * (0.80 + 0.26 * vno(vec2(a_ * 2.6, float(i) * 9.0) + 3.0) + 0.16 * vno(pp2_ * 85.0)); if (r_ < w_) discard; fro_ = max(fro_, 0.85 * smoothstep(0.012, 0.0, r_ - w_)); }
  for (int i = 0; i < ${SLOTS}; i++) {
    if (i >= uNC) break; if (uCrack[i].w <= 0.0 || abs(uPane[i] - vPane) > 0.5) continue; float S_ = uCrackN[i].w; vec3 d_ = vRest - uCrack[i].xyz; vec2 q_ = vec2(dot(d_, tu_), dot(d_, tv_)); float r_ = length(q_); if (r_ > S_) continue;
    float id_ = float(i), t_ = fract(uCrack[i].x * 7.3 + uCrack[i].y * 3.7 + id_ * 0.31) * 6.2831853, c_ = cos(t_), s_ = sin(t_); vec2 u_ = mat2(c_, s_, -s_, c_) * q_ / S_ * 0.492 + 0.5, cell_ = vec2(mod(id_, 2.0), mod(floor(id_ / 2.0 + uCrack[i].z * 3.0), 2.0)); vec4 k_ = texture2D(uCrackT, (u_ * ${((N - 2) / N).toFixed(5)} + ${(1 / N).toFixed(5)} + cell_) * 0.5);
    float dist_ = k_.r * ${FAR}.0 / ${(N / 2).toFixed(1)} * S_, w_ = 0.0004 + 0.0008 * (1.0 - r_ / S_), on_ = step(k_.g, uCrack[i].w / S_), line_ = on_ * smoothstep(w_ + px_, max(0.0, w_ - px_ * 0.5), dist_) * min(1.0, 0.22 + w_ * 2.0 / px_); if (line_ > cr_) { cr_ = line_; glint_ = k_.b; }
    tilt_ += (k_.ba - 0.502) * 2.0 * smoothstep(0.0, 0.08, uCrack[i].w / S_ - r_ / S_) * (1.0 - 0.5 * r_ / S_); float z_ = min(0.035, S_ * 0.05); fro_ = max(fro_, smoothstep(z_ * 1.25, z_ * 0.2, r_ + (vno(q_ * 160.0) - 0.5) * z_) * (0.55 + 0.45 * vno(q_ * 420.0)));
  }
  float mil_ = 0.0; if (vCraze > 0.01) { vec3 g_ = grains(pp2_ * 118.0); float e_ = g_.x / 118.0, j_ = smoothstep(0.0009 + px_, 0.0, e_) * min(1.0, 0.0022 / px_ + 0.25); cr_ = max(cr_, j_ * vCraze * 0.85); tilt_ += (g_.yz - 0.5) * 1.3 * vCraze; mil_ = vCraze * (0.26 + 0.34 * vno(pp2_ * 9.0)); }
  vec3 vd_ = normalize(vViewPosition); float gli_ = 0.5 + 0.5 * sin(dot(vd_.xy, vec2(cos(glint_ * 40.0), sin(glint_ * 40.0))) * 26.0 + glint_ * 50.0); vec3 lc_ = mix(vec3(0.16, 0.20, 0.20), vec3(0.93, 0.98, 0.98), smoothstep(0.15, 0.7, gli_));
  float all_ = clamp(cr_ + fro_, 0.0, 1.0);`;
/** The tilt of each piece, put into the normal so reflections break up along the cracks. */
export const GLASS_NORMAL = /* glsl */`
  if (dot(tilt_, tilt_) > 1e-5) { vec3 qx_ = dFdx(vViewPosition), qy_ = dFdy(vViewPosition); vec2 sx_ = dFdx(pp2_), sy_ = dFdy(pp2_); vec3 n0_ = normal, qp_ = cross(qy_, n0_), qn_ = cross(n0_, qx_), T_ = qp_ * sx_.x + qn_ * sy_.x, B_ = qp_ * sx_.y + qn_ * sy_.y; float dm2_ = max(dot(T_, T_), dot(B_, B_)); if (dm2_ > 0.0) normal = normalize(n0_ + (T_ * tilt_.x + B_ * tilt_.y) * inversesqrt(dm2_) * 0.16); }`;

/** Points spread evenly over the triangles of a pane. each(a, b, c, r, s, t) with corner numbers and weights. */
export function sprinkle(P, I, ranges, n, each) {
  const A = []; let sum = 0; for (const [o, l] of ranges) for (let i = o; i < o + l; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; A.push([sum, a, b, c]); }
  if (!A.length) return 0; for (let k = 0; k < n; k++) { const q = Math.random() * sum; let lo = 0, hi = A.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (A[m][0] < q) lo = m + 1; else hi = m; } const [, a, b, c] = A[lo]; let r = Math.random(), s = Math.random(); if (r + s > 1) { r = 1 - r; s = 1 - s; } const t = 1 - r - s; each(P[a] * t + P[b] * r + P[c] * s, P[a + 1] * t + P[b + 1] * r + P[c + 1] * s, P[a + 2] * t + P[b + 2] * r + P[c + 2] * s); } return sum;
}
