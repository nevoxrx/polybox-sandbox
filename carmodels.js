// carmodels.js - the road vehicles built in Blender: loading, and the material that can bend, dent, scratch and crack.
// One vehicle is one mesh for everything solid and one for glass. A small float texture per vehicle holds a
// cage of points (the soft body) and one matrix per part, so doors swing, wheels turn and metal folds on the GPU.
import * as THREE from 'three';
import { crackTexture, glassUniforms, GLASS_HEAD, GLASS_MAIN, GLASS_NORMAL } from './glass.js';

export const SLOT = ['paint', 'paint2', 'plastic', 'rubber', 'chrome', 'alloy', 'lens', 'red', 'amber', 'trim', 'fabric', 'under', 'white', 'glass', 'liner', 'cast', 'gloss', 'blue', 'redp', 'wood', 'canvas', 'galva', 'clear', 'accent', 'display', 'badge', 'yellow', 'steel'];
const SI = Object.fromEntries(SLOT.map((n, i) => [n, i])), NS = SLOT.length, Q = 0.00025, TW = 64;
/** colour, roughness, metalness */
const PAL = {
  paint: ['#888', 0.30, 0.25], paint2: ['#888', 0.32, 0.2], plastic: ['#17181a', 0.62, 0], rubber: ['#121213', 0.88, 0], chrome: ['#d6d9dd', 0.10, 1], alloy: ['#b4b8bd', 0.30, 0.85], lens: ['#dfe6ea', 0.08, 0.55], red: ['#9c0d10', 0.16, 0.1], amber: ['#e0760c', 0.18, 0.1], trim: ['#26272a', 0.86, 0], fabric: ['#33363c', 0.96, 0], under: ['#0c0c0d', 0.95, 0.1], white: ['#e9eaec', 0.4, 0], glass: ['#0d1517', 0.05, 0],
  liner: ['#a7a49c', 0.95, 0], cast: ['#55514c', 0.7, 0.6], gloss: ['#0a0a0c', 0.12, 0.1], blue: ['#1534c8', 0.15, 0.1], redp: ['#c01418', 0.35, 0.1], wood: ['#7a5a38', 0.85, 0], canvas: ['#5b6b72', 0.95, 0], galva: ['#9aa0a4', 0.45, 0.75], clear: ['#d9dcdf', 0.1, 0.3], accent: ['#17181a', 0.5, 0.05], display: ['#ff8a1c', 0.5, 0], badge: ['#123a8c', 0.2, 0.3], yellow: ['#e0b010', 0.5, 0], steel: ['#7d8186', 0.42, 0.8],
};

const LIBS = new Map(), MODELS = new Map(); const COMMON = {};
async function inflate(b64) {
  const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
}
function unpack(buf, off, n, f, step = Q) {
  const P = new Int16Array(buf, off, n * 3), N = new Int8Array(buf, off + n * 6, n * 4), I = new Uint16Array(buf, off + n * 10, f * 3), p = new Float32Array(n * 3), q = new Int8Array(n * 3), s = new Uint8Array(n);
  for (let i = 0; i < n; i++) { p[i * 3] = P[i] * step; p[i * 3 + 1] = P[n + i] * step; p[i * 3 + 2] = P[n * 2 + i] * step; q[i * 3] = N[i]; q[i * 3 + 1] = N[n + i]; q[i * 3 + 2] = N[n * 2 + i]; s[i] = N[n * 3 + i]; }
  return { p, q, s, I };
}
const other = (n) => (/L$/.test(n) ? n.slice(0, -1) + 'R' : n);
/** Cabin fittings that a freighter does without: seats, galleys and the pallets of the standard hold. */
const LOOSE = /^(air\d|agalley|apallet)/;
const INSIDE = /^(seat|dash|console|steer|engine|radiator|cargo|axle|exhaust|cab\d|ckp|yoke|thr$|flv$)/;

/** Put skin and fittings together: one vertex buffer, triangles sorted outside first, a table of parts. */
function assemble(h, skin, lib) {
  const chunks = [], M = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), D = Math.PI / 180;
  for (const [name, m, v0, vn, f0, fn] of h.parts) { if (m !== 2) chunks.push({ name, src: skin, v0, vn, f0, fn, flip: false }); if (m === 3) chunks.push({ name: other(name), src: skin, v0, vn, f0, fn, flip: true }); if (m === 2) chunks.push({ name: other(name), src: skin, v0, vn, f0, fn, flip: true }); }
  for (let [id, name, p, r, s, mir, acc] of h.inst) {
    const L = lib[id]; if (LOOSE.test(id) && /^cab\d$/.test(name)) name += 's'; M.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(r[0] * D, r[1] * D, r[2] * D, 'YXZ')), new THREE.Vector3(...s)); const c = { name, src: L, v0: 0, vn: L.s.length, f0: 0, fn: L.I.length / 3, M: M.clone(), acc }; chunks.push(c); if (mir) chunks.push({ ...c, name: other(name), flip: true });
  }
  const parts = new Map(), rank = (c) => (INSIDE.test(c.name) ? 1 : 0); chunks.sort((a, b) => rank(a) - rank(b));
  let nv = 0, nf = 0; for (const c of chunks) { nv += c.vn; nf += c.fn; if (!parts.has(c.name)) parts.set(c.name, { name: c.name, i: parts.size, v: [], lo: [9e9, 9e9, 9e9], hi: [-9e9, -9e9, -9e9] }); }
  const P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), S = new Uint8Array(nv * 2), F = [[], []], a = new THREE.Vector3(), nm = new THREE.Matrix3(); let v = 0, solid = 0;
  for (const c of chunks) {
    const pt = parts.get(c.name), k = c.flip ? -1 : 1, A = c.src; pt.v.push([v, c.vn]); if (c.M) nm.getNormalMatrix(c.M);
    for (let i = 0; i < c.vn; i++) {
      const j = c.v0 + i, o = (v + i) * 3; a.set(A.p[j * 3], A.p[j * 3 + 1], A.p[j * 3 + 2]); if (c.M) a.applyMatrix4(c.M); P[o] = a.x * k; P[o + 1] = a.y; P[o + 2] = a.z; for (let t = 0; t < 3; t++) { pt.lo[t] = Math.min(pt.lo[t], P[o + t]); pt.hi[t] = Math.max(pt.hi[t], P[o + t]); }
      a.set(A.q[j * 3], A.q[j * 3 + 1], A.q[j * 3 + 2]); if (c.M) a.applyMatrix3(nm); a.normalize(); N[o] = a.x * 127 * k; N[o + 1] = a.y * 127; N[o + 2] = a.z * 127; let s = A.s[j]; if (c.acc && s === SI.accent) s = SI[c.acc]; S[(v + i) * 2] = s; S[(v + i) * 2 + 1] = pt.i;
    }
    const gl = [], op = []; for (let i = 0; i < c.fn; i++) { const o = (c.f0 + i) * 3, x = A.I[o] - c.v0 + v, y = A.I[o + 1] - c.v0 + v, z = A.I[o + 2] - c.v0 + v; (S[x * 2] === SI.glass ? gl : op).push(...(c.flip ? [x, z, y] : [x, y, z])); }
    if (op.length) { (pt.op ||= []).push([F[0].length, op.length]); for (const t of op) F[0].push(t); } if (gl.length) { (pt.gl ||= []).push([F[1].length, gl.length]); for (const t of gl) F[1].push(t); }
    v += c.vn; if (!rank(c)) solid = F[0].length;
  }
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; for (const p of parts.values()) if (!/^wh\d/.test(p.name)) for (let t = 0; t < 3; t++) { lo[t] = Math.min(lo[t], p.lo[t]); hi[t] = Math.max(hi[t], p.hi[t]); }
  const U = nv < 65536 ? Uint16Array : Uint32Array, at = { position: new THREE.BufferAttribute(P, 3), normal: new THREE.BufferAttribute(N, 3, true), aInfo: new THREE.BufferAttribute(S, 2), aDent: new THREE.BufferAttribute(new Float32Array(nv * 4), 4) };
  for (const p of parts.values()) { const s = p.name.replace(/[LR]$/, 'L'), m = h.meta[s] || h.meta[p.name]; if (m) { p.meta = { ...m }; if (/R$/.test(p.name) && h.meta[s] && !h.meta[p.name]) { p.meta.p = m.p && [-m.p[0], m.p[1], m.p[2]]; p.meta.r = m.a && m.a[0] ? m.r : -m.r; if (m.on) p.meta.on = other(m.on); } } p.c = [0, 1, 2].map((t) => (p.lo[t] + p.hi[t]) / 2);  outward(p); }
  for (const s of ['L', 'R']) { const m = parts.get('mir' + s), d = parts.get('dF' + s); if (m && d && !m.meta && m.c[2] < d.hi[2] + 0.06 && m.c[2] > d.lo[2] && m.c[1] < d.hi[1] + 0.25 && m.c[1] > d.lo[1]) m.meta = { on: 'dF' + s }; }
  return { h, at, solid: new THREE.BufferAttribute(new U(F[0]), 1), glass: new THREE.BufferAttribute(new U(F[1]), 1), near: solid, parts, list: [...parts.values()], lo, hi, nv, tris: nf };
}

/** Doors swing away from the car, lids up and away from it: the sign of the angle follows from where the hinge sits. Folding bus doors open far enough to walk between. */
function outward(p) {
  const m = p.meta; if (!m || m.k !== 'hinge' || m.gun || m.spin || m.tip || m.lift || m.on || !m.r || !/^(d[FRP]|bd|kdoor|p[ABC]|hood|hatch)/.test(p.name)) return; const q = p.c.map((v, i) => v - m.p[i]), a = m.a, d = [a[1] * q[2] - a[2] * q[1], a[2] * q[0] - a[0] * q[2], a[0] * q[1] - a[1] * q[0]], s = p.hi.map((v, i) => v - p.lo[i]);
  const n = Math.abs(a[1]) < 0.7 ? [0, 1, Math.sign(p.c[2])] : s[0] < s[2] ? [Math.sign(p.c[0]), 0, 0] : [0, 0, Math.sign(p.c[2])]; if ((d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) * m.r < 0) m.r = -m.r; if (/^p[ABC]/.test(p.name)) m.r = Math.sign(m.r) * 1.5;
}

/** Load the file a vehicle lives in (once) and build its model (once). */
export async function carModel(id, file) {
  if (MODELS.has(id)) return MODELS.get(id);
  const kind = /^air/.test(file) ? 'airdata0' : 'cardata0'; COMMON[kind] ||= (async () => { const m = await import(`./${kind}.js`), b = await inflate(m.LIB.d), o = {}; for (const [k, [off, n, f]] of Object.entries(m.LIB.j)) o[k] = unpack(b, off, n, f); return o; })();
  if (!LIBS.has(file)) LIBS.set(file, import(`./${file}.js`));
  const [lib, D] = await Promise.all([COMMON[kind], LIBS.get(file)]), c = D.CARS[id]; if (MODELS.has(id)) return MODELS.get(id);
  const m = assemble(c.h, unpack(await inflate(c.d), 0, c.h.n, c.h.f, c.h.q), lib); MODELS.set(id, m); return m;
}
export const carReady = (id) => MODELS.get(id) || null;

/* ------------------------------------------------ the material ------------------------------------------------ */
const VERT = /* glsl */`
  attribute vec2 aInfo; attribute vec4 aDent; uniform sampler2D uDef; uniform vec3 uLo, uSize; uniform vec3 uDim; uniform vec4 uPal[${NS}]; uniform vec2 uPalB[${NS}]; uniform vec4 uTurn;
  varying vec3 vRest, vRestN, vCol; varying vec4 vMat; varying float vSlot;
  vec4 defT(int i) { return texelFetch(uDef, ivec2(i % ${TW}, i / ${TW}), 0); }
  vec4 cage(vec3 g) { return defT(int(g.x + uDim.x * (g.y + uDim.y * g.z))); }
  float hsh(vec3 p) { return fract(sin(dot(floor(p * 40.0), vec3(12.99, 78.23, 37.72))) * 43758.5); }
  void softDeform(inout vec3 p, inout vec3 n, out float dmg, out float glow) {
    int k = int(uDim.x * uDim.y * uDim.z) + int(aInfo.y + 0.5) * 4; vec4 m0 = defT(k), m1 = defT(k + 1), m2 = defT(k + 2), m3 = defT(k + 3); dmg = 0.0; glow = m3.y;
    if (m3.x > 0.0) {
      vec3 g = clamp((p - uLo) / uSize, 0.0, 1.0) * (uDim - 1.0), c = min(floor(g), uDim - 2.0), f = g - c, e = 1.0 - f, cell = uSize / (uDim - 1.0);
      vec4 a = cage(c), b = cage(c + vec3(1, 0, 0)), d = cage(c + vec3(0, 1, 0)), h = cage(c + vec3(1, 1, 0)), i = cage(c + vec3(0, 0, 1)), j = cage(c + vec3(1, 0, 1)), l = cage(c + vec3(0, 1, 1)), o = cage(c + vec3(1, 1, 1));
      vec4 x0 = mix(a, b, f.x), x1 = mix(d, h, f.x), x2 = mix(i, j, f.x), x3 = mix(l, o, f.x), y0 = mix(x0, x1, f.y), y1 = mix(x2, x3, f.y), r = mix(y0, y1, f.z);
      vec3 dx = mix(mix(b - a, h - d, f.y), mix(j - i, o - l, f.y), f.z).xyz / cell.x, dy = mix(x1 - x0, x3 - x2, f.z).xyz / cell.y, dz = (y1 - y0).xyz / cell.z;
      vec3 J0 = vec3(1, 0, 0) + dx, J1 = vec3(0, 1, 0) + dy, J2 = vec3(0, 0, 1) + dz; vec3 q = mat3(cross(J1, J2), cross(J2, J0), cross(J0, J1)) * n; if (dot(q, q) > 1e-6) n = normalize(q);
      dmg = clamp(r.w * m3.x, 0.0, 1.0); vec3 z = p; p += r.xyz * m3.x; if (dmg > 0.01) p += (vec3(hsh(z), hsh(z.zxy + 3.0), hsh(z.yzx + 7.0)) - 0.5) * 0.075 * dmg;
    }
    p += aDent.xyz; dmg = max(dmg, aDent.w); vec4 w = vec4(p, 1.0); p = m3.z > 0.5 ? vec3(0.0, -50.0, 0.0) : vec3(dot(m0, w), dot(m1, w), dot(m2, w)); n = vec3(dot(m0.xyz, n), dot(m1.xyz, n), dot(m2.xyz, n));
  }`;
const FRAG = /* glsl */`
  varying vec3 vRest, vRestN, vCol; varying vec4 vMat; varying float vSlot; uniform sampler2D uScuff, uLivery; uniform vec3 uLo, uSize; uniform float uDirt, uHasLiv, uHasScuff; uniform vec2 uTube; uniform vec4 uHull, uGlare; uniform vec4 uGrab;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vno(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.0), f.x), f.y); }
  vec2 atlas() { vec3 q = clamp((vRest - uLo) / uSize, 0.003, 0.997), n = abs(vRestN); if (n.x > max(n.y, n.z) * 0.8) return vec2(vRestN.x > 0.0 ? 1.0 - q.z : q.z, q.y * 0.25 + (vRestN.x > 0.0 ? 0.75 : 0.5)); if (n.y > n.z) return vec2(q.z, q.x * 0.25 + 0.25); return vec2((vRestN.z > 0.0 ? q.x : 1.0 - q.x) * 0.5 + (vRestN.z > 0.0 ? 0.0 : 0.5), q.y * 0.25); }
  /* the paint sheet, with slopes taken from the hull itself: no dotted line where one side of the sheet meets the next */
  vec4 sheet(sampler2D t, vec2 at) { vec3 a = dFdx(vRest) / uSize, b = dFdy(vRest) / uSize, n = abs(vRestN); vec2 x, y; if (n.x > max(n.y, n.z) * 0.8) { x = vec2(a.z, a.y * 0.25); y = vec2(b.z, b.y * 0.25); } else if (n.y > n.z) { x = vec2(a.z, a.x * 0.25); y = vec2(b.z, b.x * 0.25); } else { x = vec2(a.x * 0.5, a.y * 0.25); y = vec2(b.x * 0.5, b.y * 0.25); } return textureGrad(t, at, x, y); }`;

let blank = null; const blankTex = () => (blank ||= (() => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })());
/** Cabin windows: rounded holes in skin and lining, rows given as [z0, z1, height, spacing, half width, half height]. */
const WINS = 6, AIR_HEAD = `uniform vec4 uWin[${WINS}]; uniform vec2 uWinB[${WINS}]; uniform float uWinN;`, AIR_WIN = `
        if (slot_ < 0.5 || slot_ == ${SI.liner}.0) for (int i = 0; i < ${WINS}; i++) { if (float(i) >= uWinN) break; vec4 w_ = uWin[i]; vec2 b_ = uWinB[i]; if (vRest.z < w_.x || vRest.z > w_.y || abs(vRestN.x) < 0.5 || w_.x + (floor((vRest.z - w_.x) / w_.w) + 0.5) * w_.w + b_.x > w_.y + 0.01) continue;
          vec2 q_ = vec2(abs(fract((vRest.z - w_.x) / w_.w) - 0.5) * w_.w, abs(vRest.y - w_.z)); float r_ = b_.x * 0.72, d_ = length(max(q_ - b_ + r_, 0.0)) - r_; if (d_ < 0.0) discard; if (d_ < 0.022 + fwidth(d_) * 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, slot_ < 0.5 ? vec3(0.42, 0.44, 0.46) : vec3(0.86), 0.75); }`;
function hook(m, U, part, air = false) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT);
    if (part === 'depth') { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position, nn_ = vec3(0, 1, 0); float dm_, glw_; softDeform(transformed, nn_, dm_, glw_);'); return; }
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal, pp_ = position; float dm_, glw_; softDeform(pp_, objectNormal, dm_, glw_); int si_ = int(aInfo.x + 0.5); vRest = position; vRestN = normal; vSlot = aInfo.x; vCol = uPal[si_].rgb; vMat = vec4(uPal[si_].a, uPalB[si_].x, uPalB[si_].y * glw_, dm_);`).replace('#include <begin_vertex>', 'vec3 transformed = pp_;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG + (part === 'glass' ? GLASS_HEAD : '') + (air ? AIR_HEAD : ''));
    if (part === 'solid') {
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `
        float slot_ = floor(vSlot + 0.5), rough_ = vMat.x, metal_ = vMat.y; vec3 col_ = vCol; vec2 at_ = atlas(); float bare_ = 0.0; bool pt_ = slot_ < 1.5${air ? ` || slot_ == ${SI.badge}.0` : ''}, lv_ = pt_ && uHasLiv > ${air ? '(slot_ < 0.5 ? 0.5 : 1.5)' : '0.5'};
        vec4 L_ = sheet(uLivery, at_); if (lv_ && (abs(vRest.x) < uTube.x && vRest.y > uTube.y || abs(vRest.x) < uHull.x && vRest.y > uHull.y && vRest.z > uHull.z && vRest.z < uHull.w)) col_ = mix(col_, L_.rgb, L_.a);
        if (uGlare.z > 0.0 && slot_ < 0.5 && vRest.z > uGlare.x && vRest.z < uGlare.y && vRest.y < uGlare.w && vRestN.y > 0.12) { float g_ = (vRest.z - uGlare.x) / (uGlare.y - uGlare.x); if (abs(vRest.x) < uGlare.z * (1.0 - 0.5 * g_ * g_)) { col_ = vec3(0.012); rough_ = 0.96; metal_ = 0.0; } }
        if (slot_ == ${SI.lens}.0) { col_ *= 0.80 + 0.20 * step(0.35, fract(vRest.x * 38.0)) + 0.1 * sin(vRest.y * 300.0); }
        if (uHasScuff > 0.5) { vec4 S_ = texture2D(uScuff, at_); bare_ = S_.r; col_ = mix(col_, col_ * 0.35, S_.g * 0.8); }
        float dn_ = vno(vRest.zy * 14.0 + vRest.x * 9.0); if (vMat.w > 0.02 && slot_ < 2.5) bare_ = max(bare_, smoothstep(0.86 - vMat.w * 0.42, 0.95, dn_ + 0.25 * vno(vRest.xz * 60.0)));
        if (slot_ < 2.5 && bare_ > 0.0) { vec3 mt_ = pt_ ? mix(vec3(0.50, 0.51, 0.53), vec3(0.24, 0.13, 0.08), step(0.75, dn_) * 0.6) : vec3(0.30); col_ = mix(col_, mt_, bare_); rough_ = mix(rough_, 0.45, bare_); metal_ = mix(metal_, pt_ ? 0.85 : 0.0, bare_); }
        float dirt_ = uDirt * smoothstep(0.75, 0.0, (vRest.y - uLo.y) / uSize.y * 1.6) * (0.35 + 0.65 * vno(vRest.zy * 5.0 + vRest.x)); if (slot_ != ${SI.lens}.0) { col_ = mix(col_, vec3(0.32, 0.26, 0.19), dirt_ * 0.7); rough_ = mix(rough_, 0.95, dirt_); }
        diffuseColor.rgb = col_;` + (air ? AIR_WIN : ''))
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough_;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal_;')
        .replace('#include <normal_fragment_maps>', `if (!gl_FrontFacing && dot(vNormal, vViewPosition) > 0.15 * length(vViewPosition)) normal = normalize(vNormal); /* a hair thin triangle that is wound the wrong way round */
          if (vMat.w > 0.03 && slot_ < 6.5) { vec3 fn_ = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); if (dot(fn_, normal) < 0.0) fn_ = -fn_; normal = normalize(mix(normal, fn_, smoothstep(0.03, 0.35, vMat.w) * 0.75)); }
          if (uHasScuff > 0.5 && slot_ < 9.5) { vec2 ax_ = dFdx(at_), ay_ = dFdy(at_); if (max(dot(ax_, ax_), dot(ay_, ay_)) < 0.0009) { float h0_ = texture2D(uScuff, at_).b; vec2 dh_ = vec2(texture2D(uScuff, at_ + ax_).b - h0_, texture2D(uScuff, at_ + ay_).b - h0_) * 0.10; vec3 sx_ = dFdx(vViewPosition), sy_ = dFdy(vViewPosition), r1_ = cross(sy_, normal), r2_ = cross(normal, sx_); float dt_ = dot(sx_, r1_); vec3 gr_ = sign(dt_) * (dh_.x * r1_ + dh_.y * r2_); normal = normalize(abs(dt_) * normal + gr_); } }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vCol * vMat.z; if (uGrab.w > 0.0) totalEmissiveRadiance += uGrab.rgb * uGrab.w * (0.06 + 0.9 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.4));');
    } else {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying float vCraze, vPane;').replace('#include <project_vertex>', '#include <project_vertex>\n vPane = aInfo.y; vCraze = defT(int(uDim.x * uDim.y * uDim.z) + int(aInfo.y + 0.5) * 4 + 3).w;');
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', GLASS_MAIN + `
        cr_ = max(cr_, vMat.w > 0.05 ? smoothstep(0.03, 0.0, abs(vno(vRest.xy * 26.0 + vRest.z * 19.0) - 0.5)) * vMat.w * 0.5 : 0.0); all_ = clamp(cr_ + fro_, 0.0, 1.0);
        diffuseColor.rgb = mix(mix(vCol, vec3(0.80, 0.88, 0.87), mil_), mix(lc_, vec3(0.92, 0.95, 0.95), clamp(fro_ * 1.4, 0.0, 1.0)), all_); diffuseColor.a = clamp(mix(opacity${air ? ' * (gl_FrontFacing ? 1.55 : 0.4)' : ''} + mil_ * 0.8, 0.96, all_ * 0.9) + uDirt * 0.12, 0.0, 0.97);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vMat.x, 0.55, clamp(fro_ + mil_ * 0.4, 0.0, 1.0));').replace('#include <normal_fragment_maps>', GLASS_NORMAL);
    }
  };
  m.customProgramCacheKey = () => 'soft-' + part + (air ? '-air' : ''); return m;
}

/** The same model with corners closer than a cell drawn together: an index of its own over the same points. */
function coarse(M, step = 0) {
  const F = M.far ||= []; if (F[step]) return F[step]; const P = M.at.position.array, I = M.at.aInfo.array, src = M.solid.array, N = M.at.normal.array, L = M.hi[2] - M.lo[2], size = (step ? 0.0125 : 0.0045) * L + (step ? 0.10 : 0.03), cell = new Map(), pick = new Map(), out = []; M.names ||= M.list.map((p) => p.name);
  const rep = (v) => { let r = pick.get(v); if (r === undefined) { const x = N[v * 3], y = N[v * 3 + 1], z = N[v * 3 + 2], ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z), n = ax >= ay && ax >= az ? (x > 0 ? 0 : 1) : ay >= az ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5, k = `${I[v * 2]},${I[v * 2 + 1]},${n},${Math.round(P[v * 3] / size)},${Math.round(P[v * 3 + 1] / size)},${Math.round(P[v * 3 + 2] / size)}`; r = cell.get(k); if (r === undefined) cell.set(k, r = v); pick.set(v, r); } return r; };
  // slivers thinner than a quarter of a cell (seams, trims) would only flicker, so they are left out
  const big = size * size * 2.2, skip = step ? /^(st\d|fan|nv|bc|gC)/ : /^$/; for (let i = 0; i < M.near; i += 3) { let a = src[i], b = src[i + 1], c = src[i + 2]; if (skip.test(M.names[I[a * 2 + 1]])) continue; const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2], q = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), e = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz); if (q < big || e < big) { if (q * q < e * size * size * 0.05 && !/^(mg|ng|wh)/.test(M.names[I[a * 2 + 1]])) continue; a = rep(a); b = rep(b); c = rep(c); if (a === b || b === c || a === c) continue; } else { a = rep(a); b = rep(b); c = rep(c); if (a === b || b === c || a === c) continue; } out.push(a, b, c); }
  return (F[step] = new THREE.BufferAttribute(new src.constructor(out), 1));
}

/** A vehicle as one plain shape with its colours in the corners, for drawing many of them at once. The paint itself is left to each one. */
export function plainCar(M, step = 1) {
  const src = coarse(M, step).array, gl = M.glass.array, P = M.at.position.array, N = M.at.normal.array, I = M.at.aInfo.array, h = M.h, over = { paint2: h.paint2 || null, accent: h.accent, ...(h.pal || {}) }, C = SLOT.map((s) => { const [d, r, m] = PAL[s], c = new THREE.Color(over[s] || d); return [c.r, c.g, c.b, r, m]; }), map = new Map(), pos = [], nor = [], col = [], mat = [], idx = [], solid = !h.livery && !h.paint2;
  const put = (v) => { let i = map.get(v); if (i === undefined) { i = pos.length / 3; map.set(v, i); const s = I[v * 2], c = C[s]; pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nor.push(N[v * 3] / 127, N[v * 3 + 1] / 127, N[v * 3 + 2] / 127); if (s === SI.glass) col.push(0.03, 0.045, 0.05); else col.push(c[0], c[1], c[2]); mat.push(s === 0 || (s === 1 && solid) ? 1 : 0, s === SI.glass ? 0.12 : c[3], c[4] * 0.6); } return i; };
  for (let i = 0; i < src.length; i++) idx.push(put(src[i])); for (let i = 0; i < gl.length; i++) idx.push(put(gl[i])); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(mat, 3)); g.setIndex(idx); return g;
}

/** One of each kind of vehicle paint, glass and shadow, so their shaders can be prepared before the first vehicle appears. */
export const skinMats = () => [false, true].flatMap((air) => [hook(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), {}, 'solid', air), hook(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.42, depthWrite: false }), {}, 'glass', air)]);

/** The pictures of one vehicle (or of a piece that came off it). */
export class CarSkin {
  constructor(model, { paint, parts = null, from = null, livery = null, dirt = 0.12, dim = null, extra = 0 } = {}) {
    this.model = model; const h = model.h, L = [model.hi[0] - model.lo[0], model.hi[1] - model.lo[1], model.hi[2] - model.lo[2]];
    this.dim = from ? from.dim : dim || [7, 5, Math.max(10, Math.min(24, Math.round(L[2] / 0.36)))]; const n = this.nodes = this.dim[0] * this.dim[1] * this.dim[2], texels = n + (model.list.length + extra) * 4, H = Math.ceil(texels / TW);
    this.data = from && !extra ? from.data.slice() : new Float32Array(TW * H * 4); if (extra) this.data.set(from.data.subarray(0, Math.min(from.data.length, this.data.length))); this.tex = new THREE.DataTexture(this.data, TW, H, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; if (!from) for (const p of model.list) { this.setPart(p.i); this.data[(n + p.i * 4 + 3) * 4] = /^wh\d/.test(p.name) ? 0 : 1; }
    const pal = [], palB = [], c = new THREE.Color(), over = { paint: paint || h.paint, paint2: h.paint2 || paint || h.paint, accent: h.accent, ...(h.pal || {}) }; for (const s of SLOT) { const [d, r, m] = PAL[s]; c.set(over[s] || d); pal.push(new THREE.Vector4(c.r, c.g, c.b, h.rough && h.rough[s] !== undefined ? h.rough[s] : r)); palB.push(new THREE.Vector2(h.metal && h.metal[s] !== undefined ? h.metal[s] : m, 0)); }
    const src = from && from.U; this.U = { uDef: { value: this.tex }, uLo: { value: new THREE.Vector3(...model.lo) }, uSize: { value: new THREE.Vector3(...L) }, uDim: { value: new THREE.Vector3(...this.dim) }, uPal: src ? src.uPal : { value: pal }, uPalB: src ? src.uPalB : { value: palB }, uTurn: { value: new THREE.Vector4() }, uGrab: { value: new THREE.Vector4() }, uScuff: src ? src.uScuff : { value: blankTex() }, uLivery: src ? src.uLivery : { value: livery || blankTex() }, uDirt: src ? src.uDirt : { value: dirt }, uHasLiv: src ? src.uHasLiv : { value: livery ? 1 : 0 }, uHasScuff: src ? src.uHasScuff : { value: 0 }, uTube: src && src.uTube ? src.uTube : { value: new THREE.Vector2(1e3, -1e3) }, uHull: src && src.uHull ? src.uHull : { value: new THREE.Vector4(-1, 0, 0, 0) }, uGlare: src && src.uGlare ? src.uGlare : { value: new THREE.Vector4(0, 0, 0, 0) }, ...glassUniforms(src) };
    this.U.uCrackT.value = crackTexture(); if (h.air) { const w = h.air.win.slice(0, WINS); while (w.length < WINS) w.push([0, 0, 0, 1, 0, 0]); this.U.uWin = { value: w.map((q) => new THREE.Vector4(q[0], q[1], q[2], q[3])) }; this.U.uWinB = { value: w.map((q) => new THREE.Vector2(q[4], q[5])) }; this.U.uWinN = { value: src && src.uWinN ? src.uWinN.value : h.air.win.length }; }
    this.solidMat = hook(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), this.U, 'solid', !!h.air); this.glassMat = hook(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.42, depthWrite: false }), this.U, 'glass', !!h.air); this.depth = hook(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), this.U, 'depth');
    const geo = (ix) => { const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(model.at)) g.setAttribute(k, a); if (from && from.dent) g.setAttribute('aDent', from.dent); g.setIndex(ix); const r = Math.hypot(...L) / 2 + 0.6; g.boundingSphere = new THREE.Sphere(new THREE.Vector3((model.lo[0] + model.hi[0]) / 2, (model.lo[1] + model.hi[1]) / 2, (model.lo[2] + model.hi[2]) / 2), r); return g; };
    const sub = (A, key) => { if (!parts) return A; const out = []; for (const p of parts) for (const [o, l] of p[key] || []) out.push(A.array.subarray(o, o + l)); const t = new A.array.constructor(out.reduce((q, x) => q + x.length, 0)); let i = 0; for (const x of out) { t.set(x, i); i += x.length; } return new THREE.BufferAttribute(t, 1); };
    this.solid = new THREE.Mesh(geo(sub(model.solid, 'op')), this.solidMat); this.solid.castShadow = this.solid.receiveShadow = true; this.solid.customDepthMaterial = this.depth; this.glass = new THREE.Mesh(geo(sub(model.glass, 'gl')), this.glassMat); this.glass.renderOrder = 2; this.piece = !!parts; if (from) this.dent = from.dent;
  }
  /** Matrix of a part as three rows (row-major 3x4), or none for "where it was built". */
  setPart(i, m = null) { const o = (this.nodes + i * 4) * 4, d = this.data; if (m) d.set(m, o); else { d.fill(0, o, o + 12); d[o] = d[o + 5] = d[o + 10] = 1; } this.tex.needsUpdate = true; }
  hide(i, v = true) { this.data[(this.nodes + i * 4 + 3) * 4 + 2] = v ? 1 : 0; this.tex.needsUpdate = true; }
  glow(i, v) { const o = (this.nodes + i * 4 + 3) * 4 + 1; if (this.data[o] !== v) { this.data[o] = v; this.tex.needsUpdate = true; } }
  emit(slot, v) { this.U.uPalB.value[SI[slot]].y = v; }
  /** How much of a pane has turned to grains, 0 to 1. */
  craze(i, v) { this.data[(this.nodes + i * 4 + 3) * 4 + 3] = v; this.tex.needsUpdate = true; }
  /** This vehicle's own dents, made when the first one comes. */
  dents() { if (!this.dent) { this.dent = new THREE.BufferAttribute(new Float32Array(this.model.nv * 4), 4); this.dent.setUsage(THREE.DynamicDrawUsage); this.solid.geometry.setAttribute('aDent', this.dent); this.glass.geometry.setAttribute('aDent', this.dent); } return this.dent; }
  /** 0: everything, 1: without the innards, 2 and 3: small details drawn together, for when they are smaller than a pixel. */
  lod(k) { if (this.piece || k === this.k) return; this.k = k; const g = this.solid.geometry; g.setIndex(k > 1 ? coarse(this.model, k - 2) : this.model.solid); g.setDrawRange(0, k === 1 ? this.model.near : Infinity); this.solid.castShadow = k < 2; }
  dispose() { for (const m of [this.solid, this.glass]) { const g = m.geometry; for (const k of Object.keys(this.model.at)) g.deleteAttribute(k); if (!this.piece) g.setIndex(null); else if (this.dent) g.deleteAttribute('aDent'); } /* every copy draws from the same buffers */ this.tex.dispose(); this.solidMat.dispose(); this.glassMat.dispose(); this.depth.dispose(); this.solid.geometry.dispose(); this.glass.geometry.dispose(); }
}
