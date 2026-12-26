// paint.js - drawing on the world while it moves. Every surface (walls, floor, props, broken pieces,
// people) can take paint: its triangles are laid out flat along their main axis, cut into small tiles,
// and a tile gets a patch of a shared texture the moment a brush first touches it. Strokes are swept
// shapes worked out texel by texel on the surface itself, so a line stays one line around a corner.
import * as THREE from 'three';
import { GROUP, MAP, igroups, waterTop, rand, clamp } from './map.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _c = V(), _d = V(), _m = new THREE.Matrix4(), _m3 = new THREE.Matrix3(), _q = new THREE.Quaternion();
const SLOT = 128, GUT = 4, INNER = SLOT - GUT * 2, LAYER = 0.04, CHUNK = 40;
// projection axes: [u, v, depth] component for each main direction
const AX = [[2, 1, 0], [0, 2, 1], [0, 1, 2]];
let UID = 1;

/* ------------------------------------------------------------------------------------------ */
/* Triangles of one mesh, ready for rays and brushes                                           */
/* ------------------------------------------------------------------------------------------ */

function dirOf(x, y, z) { const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); return a >= b && a >= c ? (x > 0 ? 0 : 1) : b >= c ? (y > 0 ? 2 : 3) : (z > 0 ? 4 : 5); }

class MeshData {
  constructor(geo) {
    const P = geo.attributes.position, I = geo.index, n = I ? I.count / 3 : P.count / 3 | 0, raw = new Float32Array(n * 9), cen = new Float32Array(n * 3), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; this.geo = geo; this.n = n;
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const i = I ? I.getX(t * 3 + k) : t * 3 + k, x = P.getX(i), y = P.getY(i), z = P.getZ(i), o = t * 9 + k * 3; raw[o] = x; raw[o + 1] = y; raw[o + 2] = z; cen[t * 3] += x / 3; cen[t * 3 + 1] += y / 3; cen[t * 3 + 2] += z / 3; for (let c = 0; c < 3; c++) { const v = raw[o + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } }
    // neighbours end up next to each other, so a box around every few dozen triangles rejects most of the mesh
    const key = new Uint32Array(n), ord = new Uint32Array(n), s = [0, 1, 2].map((c) => 1023 / Math.max(1e-6, hi[c] - lo[c])), sp = (v) => { v = (v | (v << 16)) & 0x30000ff; v = (v | (v << 8)) & 0x300f00f; v = (v | (v << 4)) & 0x30c30c3; return (v | (v << 2)) & 0x9249249; };
    for (let t = 0; t < n; t++) { ord[t] = t; key[t] = sp((cen[t * 3] - lo[0]) * s[0] | 0) | (sp((cen[t * 3 + 1] - lo[1]) * s[1] | 0) << 1) | (sp((cen[t * 3 + 2] - lo[2]) * s[2] | 0) << 2); } ord.sort((a, b) => key[a] - key[b]);
    const T = this.T = new Float32Array(n * 9), N = this.N = new Float32Array(n * 3), C = Math.ceil(n / CHUNK), B = this.B = new Float32Array(C * 6);
    for (let c = 0; c < C; c++) { B.fill(1e9, c * 6, c * 6 + 3); B.fill(-1e9, c * 6 + 3, c * 6 + 6); }
    for (let k = 0; k < n; k++) { const o = k * 9, src = ord[k] * 9, c = (k / CHUNK | 0) * 6; for (let q = 0; q < 9; q++) { const v = T[o + q] = raw[src + q], ax = q % 3; if (v < B[c + ax]) B[c + ax] = v; if (v > B[c + 3 + ax]) B[c + 3 + ax] = v; } const ax = T[o + 3] - T[o], ay = T[o + 4] - T[o + 1], az = T[o + 5] - T[o + 2], bx = T[o + 6] - T[o], by = T[o + 7] - T[o + 1], bz = T[o + 8] - T[o + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1; N[k * 3] = x / l; N[k * 3 + 1] = y / l; N[k * 3 + 2] = z / l; }
    this.lo = lo; this.hi = hi;
  }
  /** Nearest front face along a ray in mesh space: { t, k } or null. */
  ray(ox, oy, oz, dx, dy, dz, max) {
    const T = this.T, N = this.N, B = this.B, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let best = max, hit = -1;
    for (let c = 0, C = B.length / 6; c < C; c++) {
      const q = c * 6, x0 = (B[q] - ox) * ix, x1 = (B[q + 3] - ox) * ix, y0 = (B[q + 1] - oy) * iy, y1 = (B[q + 4] - oy) * iy, z0 = (B[q + 2] - oz) * iz, z1 = (B[q + 5] - oz) * iz, tn = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)) - 1e-5, tf = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)) + 1e-5; if (tf < tn || tf < 0 || tn > best) continue;
      for (let k = c * CHUNK, e = Math.min(this.n, k + CHUNK); k < e; k++) {
        const nx = N[k * 3], ny = N[k * 3 + 1], nz = N[k * 3 + 2], dn = nx * dx + ny * dy + nz * dz; if (dn > -1e-6) continue; const o = k * 9, t = ((T[o] - ox) * nx + (T[o + 1] - oy) * ny + (T[o + 2] - oz) * nz) / dn; if (t < 0 || t >= best) continue; const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
        let ok = true; for (let i = 0; i < 9 && ok; i += 3) { const j = (i + 3) % 9, ex = T[o + j] - T[o + i], ey = T[o + j + 1] - T[o + i + 1], ez = T[o + j + 2] - T[o + i + 2], vx = px - T[o + i], vy = py - T[o + i + 1], vz = pz - T[o + i + 2]; if ((ey * vz - ez * vy) * nx + (ez * vx - ex * vz) * ny + (ex * vy - ey * vx) * nz < -1e-9) ok = false; } if (ok) { best = t; hit = k; }
      }
    }
    return hit < 0 ? null : { t: best, k: hit };
  }
}
/** Closest distance (squared) from a point to triangle o of T. */
function triDist2(T, o, px, py, pz) {
  const ax = T[o], ay = T[o + 1], az = T[o + 2], abx = T[o + 3] - ax, aby = T[o + 4] - ay, abz = T[o + 5] - az, acx = T[o + 6] - ax, acy = T[o + 7] - ay, acz = T[o + 8] - az, apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz, d00 = abx * abx + aby * aby + abz * abz, d01 = abx * acx + aby * acy + abz * acz, d11 = acx * acx + acy * acy + acz * acz, den = d00 * d11 - d01 * d01;
  let v = 0, w = 0, inside = false; if (Math.abs(den) > 1e-20) { v = (d11 * d1 - d01 * d2) / den; w = (d00 * d2 - d01 * d1) / den; inside = v >= 0 && w >= 0 && v + w <= 1; } const at = (v2, w2) => { const x = abx * v2 + acx * w2 - apx, y = aby * v2 + acy * w2 - apy, z = abz * v2 + acz * w2 - apz; return x * x + y * y + z * z; }; if (inside) return at(v, w);
  const t1 = clamp(d1 / (d00 || 1), 0, 1), t2 = clamp(d2 / (d11 || 1), 0, 1), bcx = acx - abx, bcy = acy - aby, bcz = acz - abz, t3 = clamp(((apx - abx) * bcx + (apy - aby) * bcy + (apz - abz) * bcz) / (bcx * bcx + bcy * bcy + bcz * bcz || 1), 0, 1); return Math.min(at(t1, 0), at(0, t2), at(1 - t3, t3));
}

/* ------------------------------------------------------------------------------------------ */
/* Brushes                                                                                     */
/* ------------------------------------------------------------------------------------------ */

// spray falls off from the middle; the fine speckle comes from a table so a wide cloud costs little
const FALL = new Float32Array(1026); for (let i = 0; i < 1026; i++) { const f = Math.min(1, i / 1024); FALL[i] = Math.exp(-f * 3.4) * (1 - f); }
const SPECK = new Float32Array(8192); for (let i = 0; i < 8192; i++) SPECK[i] = 0.25 + 1.5 * Math.random();
let RS = 1234567; const rnd = () => ((RS = (RS * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
/**
 * Lay paint into a block of RGBA pixels. The block is a flat view of the surface: pixel (x, y) is the
 * point u0 + x * s, v0 + y * s at depth c0 + cu * u + cv * v. A and B are the ends of this bit of stroke
 * in the same three numbers, so sizes are true on slanted faces too.
 */
export function raster(D, W, bx, by, bw, bh, u0, v0, s, c0, cu, cv, A, B, br, opaque, dirty, bb = null) {
  const R = Math.max(br.r, br.r2 || 0), pad = br.soft ? 0 : 2 * s; let x0 = Math.max(0, Math.floor((Math.min(A[0], B[0]) - R - pad - u0) / s)), x1 = Math.min(bw - 1, Math.ceil((Math.max(A[0], B[0]) + R + pad - u0) / s)), y0 = Math.max(0, Math.floor((Math.min(A[1], B[1]) - R - pad - v0) / s)), y1 = Math.min(bh - 1, Math.ceil((Math.max(A[1], B[1]) + R + pad - v0) / s)); if (bb) { x0 = Math.max(x0, Math.floor((bb[0] - u0) / s) - 2); x1 = Math.min(x1, Math.ceil((bb[2] - u0) / s) + 2); y0 = Math.max(y0, Math.floor((bb[1] - v0) / s) - 2); y1 = Math.min(y1, Math.ceil((bb[3] - v0) / s) + 2); } if (x0 > x1 || y0 > y1) return false;
  const [cr, cg, cb] = br.col, ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], e2 = ex * ex + ey * ey + ez * ez, op = br.op, ra = br.r, rb = br.r2 === undefined ? br.r : br.r2, side = br.side, inv = 1 / s, soft = br.soft, i2 = 1 / (R * R);
  if (soft && !opaque) {
    const du = s, i2e = e2 > 1e-14 ? 1 / e2 : 0; let hit = false;
    for (let y = y0; y <= y1; y++) {
      const v = v0 + (y + 0.5) * s, py0 = v - A[1]; let o = ((by + y) * W + bx + x0) * 4, n = (rnd() * 8191) | 0, u = u0 + (x0 + 0.5) * s;
      for (let x = x0; x <= x1; x++, o += 4, u += du) {
        let px = u - A[0], py = py0, pz = c0 + cu * u + cv * v - A[2]; if (i2e) { let h = (px * ex + py * ey + pz * ez) * i2e; h = h < 0 ? 0 : h > 1 ? 1 : h; px -= ex * h; py -= ey * h; pz -= ez * h; } const f = (px * px + py * py + pz * pz) * i2; if (f >= 1) continue;
        const sp = SPECK[(n = (n + 37) & 8191)]; let k = op * FALL[(f * 1024) | 0] * sp; if (br.grit && sp > 1.73 && rnd() < br.grit * 60 * (1 - f) ** 3 * (op > 0.33 ? 1 : op * 3)) k += 0.5; if (k < 0.004) continue; if (k > 1) k = 1; hit = true;
        const a = D[o + 3] * 0.00392156862, t = a + (1 - a) * k, m = k / t < 1 ? k / t : 1; D[o] += (cr - D[o]) * m; D[o + 1] += (cg - D[o + 1]) * m; D[o + 2] += (cb - D[o + 2]) * m; D[o + 3] = t * 255 + 0.5;
      }
    }
    if (!hit) return false;
  } else for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const u = u0 + (x + 0.5) * s, v = v0 + (y + 0.5) * s, w = c0 + cu * u + cv * v; let px = u - A[0], py = v - A[1], pz = w - A[2], h = 0; if (e2 > 1e-14) { h = (px * ex + py * ey + pz * ez) / e2; h = h < 0 ? 0 : h > 1 ? 1 : h; px -= ex * h; py -= ey * h; pz -= ez * h; } const d2 = px * px + py * py + pz * pz, o = ((by + y) * W + bx + x) * 4; let k;
    if (soft) { const f = d2 * i2; if (f > 1) continue; k = op * Math.exp(-f * 3.4) * (1 - f) * (0.25 + 1.5 * rnd()); if (br.grit && rnd() < br.grit * (1 - f) ** 3 * Math.min(1, op * 3)) k += 0.5 * rnd(); if (k < 0.004) continue; if (k > 1) k = 1; } else {
      k = ((ra + (rb - ra) * h) - Math.sqrt(d2)) * inv + 0.5; if (k <= 0) { if (!opaque && D[o + 3] === 0 && k > -3) { D[o] = cr; D[o + 1] = cg; D[o + 2] = cb; } continue; } if (k > 1) k = 1;
      if (side) { const q = (px * side[0] + py * side[1] + pz * side[2]) / ra * 5.3 + br.seed, i = Math.floor(q), g = q - i, n = (z) => { const m = Math.sin(z * 127.1) * 43758.5; return m - Math.floor(m); }; k *= 1 - br.dry * (n(i) * (1 - g) + n(i + 1) * g); }
    }
    if (opaque) { const m = soft ? k : k * op; D[o] += (cr - D[o]) * m; D[o + 1] += (cg - D[o + 1]) * m; D[o + 2] += (cb - D[o + 2]) * m; continue; }
    const a = D[o + 3] / 255; if (soft) { const n = a + (1 - a) * k, m = n > 0 ? Math.min(1, k / n) : 1; D[o] += (cr - D[o]) * m; D[o + 1] += (cg - D[o + 1]) * m; D[o + 2] += (cb - D[o + 2]) * m; D[o + 3] = n * 255 + 0.5; } else { const g = k * op, m = a < 0.02 ? 1 : a < g ? 1 - (1 - k) * a : k * br.mix; D[o] += (cr - D[o]) * m; D[o + 1] += (cg - D[o + 1]) * m; D[o + 2] += (cb - D[o + 2]) * m; if (a < g) D[o + 3] = g * 255 + 0.5; }
  }
  if (dirty) { dirty[0] = Math.min(dirty[0], x0); dirty[1] = Math.min(dirty[1], y0); dirty[2] = Math.max(dirty[2], x1); dirty[3] = Math.max(dirty[3], y1); } return true;
}

/* ------------------------------------------------------------------------------------------ */

/** All paint on one thing. Pieces that break off keep sharing it. */
const seen = (m) => { for (let o = m; o; o = o.parent) if (!o.visible) return false; return true; };
class Skin {
  constructor(sys, ppm) { this.sys = sys; this.ppm = ppm; this.id = UID++; this.groups = new Map(); this.holders = new Map(); this.over = new Map(); this.stale = false; sys.skins.add(this); }
  group(space, dir, layer, make) { const k = space + '|' + dir + '|' + layer; let g = this.groups.get(k); if (!g && make) this.groups.set(k, g = { space, dir, layer, tiles: new Map() }); return g; }
}

export class PaintSystem {
  constructor(game) {
    this.game = game; const mob = game.isMobile; this.N = mob ? 1024 : 2048; this.maxPages = mob ? 12 : 10; this.pages = []; this.skins = new Set(); this.tiles = new Set(); this.dirty = new Set(); this.data = new WeakMap(); this.clock = 0; this.ppmWall = mob ? 850 : 1050; this.ppmProp = mob ? 1300 : 1700; this.ppmBody = mob ? 1000 : 1300;
    this.ray = new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }); this.groupsAll = igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP); this.drips = []; this.drops = []; this.maxDrips = mob ? 26 : 48; this.acc = 0; this.sweep = 0; this.statics = null;
    this.dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.15 }), 40); this.dropMesh.count = 0; this.dropMesh.frustumCulled = false; this.dropMesh.setColorAt(0, new THREE.Color()); game.scene.add(this.dropMesh);
  }

  /* ------------------------------ texture pages ------------------------------ */
  page() {
    const N = this.N, data = new Uint8Array(N * N * 4), tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = this.game.isMobile ? 2 : 4; tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.42, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    // thick paint catches the light along its edges
    mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float ph = texture2D(map, vMapUv).a; vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1) * faceDirection; vec2 dh = vec2(dFdx(ph), dFdy(ph)) * 0.0006; vec3 gr = sign(dt) * (dh.x * r1 + dh.y * r2); normal = normalize(abs(dt) * normal + gr); }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.75, 0.24, smoothstep(0.55, 1.0, texture2D(map, vMapUv).a));'); };
    const free = []; const K = N / SLOT; for (let i = K * K - 1; i >= 0; i--) free.push(i); const p = { tex, data, mat, free, mip: 0, ready: false }; this.pages.push(p); return p;
  }
  slot() {
    let p = this.pages.find((q) => q.free.length); if (!p && this.pages.length < this.maxPages) p = this.page();
    if (!p) { const old = [...this.tiles].sort((a, b) => a.stamp - b.stamp).slice(0, 24); for (const t of old) { this.drop(t); t.skin.stale = true; } p = this.pages.find((q) => q.free.length); } return [p, p.free.pop()];
  }
  drop(t) { this.tiles.delete(t); this.dirty.delete(t); t.group.tiles.delete(t.i + ',' + t.j); const N = this.N; for (let y = 0; y < SLOT; y++) t.page.data.fill(0, ((t.y + y) * N + t.x) * 4, ((t.y + y) * N + t.x + SLOT) * 4); t.page.free.push(t.id); }
  /** Send only the painted pixels to the graphics card. */
  flush() {
    const R = this.game.renderer, gl = R.getContext(); for (const s of this.skins) if (s.stale) this.rebuild(s); for (const s of this.skins) for (const o of s.over.values()) for (const l of o.lists.values()) if (l.grew) this.upload(l);
    if (!this.dirty.size && !this.pages.some((p) => p.mip)) return; for (const p of this.pages) if (!p.ready) { p.tex.needsUpdate = true; R.initTexture(p.tex); p.ready = true; p.mip = 1; }
    const by = new Map(); for (const t of this.dirty) { if (!by.has(t.page)) by.set(t.page, []); by.get(t.page).push(t); } this.dirty.clear(); const now = performance.now();
    for (const p of this.pages) {
      const l = by.get(p), idle = p.mip && now - (p.at || 0) > (l ? 260 : 120); if (!l && !idle) continue; const T = R.properties.get(p.tex).__webglTexture; if (!T) continue; R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(gl.TEXTURE_2D, T);
      if (l) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, this.N); for (const t of l) { const [x0, y0, x1, y1] = t.d; gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, t.x + x0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, t.y + y0); gl.texSubImage2D(gl.TEXTURE_2D, 0, t.x + x0, t.y + y0, x1 - x0 + 1, y1 - y0 + 1, gl.RGBA, gl.UNSIGNED_BYTE, p.data); t.d = [999, 999, -1, -1]; } gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); p.mip = 1; }
      if (p.mip && now - (p.at || 0) > 120) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2); gl.generateMipmap(gl.TEXTURE_2D); p.at = now; p.mip = 0; }
    }
  }

  /* ------------------------------ what can be painted ------------------------------ */
  triangles(mesh) { const g = mesh.geometry; let d = this.data.get(g); if (!d) this.data.set(g, d = new MeshData(g)); return d; }
  /** Visible solid meshes of a prop or a person. */
  meshesOf(group) { const l = []; const walk = (o) => { if (!o.visible || o.userData.paint || o.userData.keep || o.userData.shell) return; if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.material && o.geometry.attributes.position) l.push(o); for (const c of o.children) walk(c); }; walk(group); return l; }
  /** Texels per metre: small things get finer paint than a wardrobe. */
  fine(p) { if (p.skin) return p.skin.ppm; const s = p.size, d = s && s.x ? Math.hypot(s.x, s.y, s.z) : p.meta && p.meta.lo ? Math.hypot(...p.meta.lo.map((v, i) => p.meta.hi[i] - v)) : 1; return clamp((this.game.isMobile ? 880 : 1150) / d, this.ppmProp * 0.5, this.ppmProp); }
  target(info, point) {
    if (!info) return null;
    if (info.type === 'prop') { const p = info.prop; return { key: p, ppm: this.fine(p), group: p.group, off: () => (p.dmg ? p.dmg.off : null), alive: () => this.game.map.props.includes(p) || p.inDrive, meshes: this.meshesOf(p.group) }; }
    if (info.type === 'npc' || info.type === 'ragdoll') { const n = info.npc; if (!n || !n.parts) return null; const seen = new Set(), l = []; for (const g of Object.values(n.parts)) for (const m of this.meshesOf(g)) if (!seen.has(m)) { seen.add(m); l.push(m); } return { key: n, ppm: this.ppmBody, group: null, off: () => null, alive: () => this.game.characters.npcs.includes(n) || !!n.ragdoll, meshes: l, body: true }; }
    if (info.type === 'static') {
      const land = this.game.map.land; if (!this.statics || this.landN !== land.children.length) { this.statics = this.walls(land); this.landN = land.children.length; }
      const l = this.statics.filter((s) => s.box.containsPoint(point)).map((s) => s.mesh || this.proxy(s)).filter(seen); return l.length ? { key: l[0], many: l, ppm: this.ppmWall, group: null, off: () => null, alive: () => true, meshes: l, wall: true } : null;
    }
    return null;
  }
  /** Everything that belongs to the map itself. Repeated things (fence panels, pillars) are looked at one by one. */
  walls(land) {
    const l = [], box = new THREE.Box3(), old = this.proxies || new Map(); land.updateMatrixWorld(true);
    land.traverse((o) => {
      if (!o.isMesh || o.userData.paint || o.userData.noPaint || o.isSkinnedMesh || !o.geometry.attributes.position || !o.material || (o.material.transparent && !o.userData.paintable)) return; const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
      if (!o.isInstancedMesh) { l.push({ mesh: o, box: new THREE.Box3().copy(g.boundingBox).applyMatrix4(o.matrixWorld).expandByScalar(0.12) }); return; }
      if (o.count > 4000) return; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _m); _m.premultiply(o.matrixWorld); l.push({ of: o, i, key: o.uuid + i, box: box.clone().copy(g.boundingBox).applyMatrix4(_m).expandByScalar(0.12) }); }
    });
    this.proxies = old; return l;
  }
  /** Stand-in for one copy of an instanced shape: never drawn itself, it only carries the paint. */
  proxy(s) {
    let m = this.proxies.get(s.key); if (!m) { m = new THREE.Mesh(s.of.geometry, s.of.material); m.layers.set(31); m.userData.paint = true; m.matrixAutoUpdate = false; s.of.getMatrixAt(s.i, m.matrix); m.matrix.premultiply(s.of.matrixWorld); this.game.scene.add(m); m.updateMatrixWorld(true); this.proxies.set(s.key, m); } return m;
  }
  skinOf(t, mesh, make = true) { const h = t.wall ? mesh : t.key; let s = h.skin; if (!s && make) s = h.skin = new Skin(this, t.ppm); if (s && make && !s.holders.has(h)) s.holders.set(h, t.wall ? { ...t, meshes: null, list: () => [mesh] } : { ...t, meshes: null, list: () => (t.group ? this.meshesOf(t.group) : this.target({ type: 'npc', npc: t.key }).meshes) }); return s; }

  /** The first visible surface along a ray. Colliders are only outlines, so the shapes themselves are tested. */
  cast(o, d, max, only = null) {
    const g = this.game; let sheet = null; if (!only && g.sheets && g.sheets.list.length) { const s = g.sheets.pick(o, d, max); if (s && s.sheet.canvas) sheet = s; }
    if (only) { const h = this.meshRay(only, o, d, max); return h ? { ...h, target: only } : null; }
    const r = this.ray; r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z; r.dir.x = d.x; r.dir.y = d.y; r.dir.z = d.z; const skip = new Set(); let out = null;
    for (let i = 0; i < 5; i++) {
      const h = g.world.castRayAndGetNormal(r, max, true, undefined, this.groupsAll, g.player.collider, undefined, (c) => { const f = g.colliderInfo.get(c.handle); return !(f && skip.has(f.prop || f.npc)); }); if (!h) break; const t = h.timeOfImpact ?? h.toi, info = g.colliderInfo.get(h.collider.handle), p = o.clone().addScaledVector(d, t), tg = this.target(info, p); if (!tg) { if (info && info.type !== 'static') { skip.add(info.prop || info.npc); continue; } break; }
      const m = this.meshRay(tg, o, d, max); if (m) { out = { ...m, target: tg }; break; } if (tg.wall) break; skip.add(tg.key);
    }
    if (sheet && (!out || sheet.t < out.t + 0.012)) { const s = sheet.sheet; return { t: sheet.t, point: sheet.point, sheet: s, ...this.sheetSpot(s, o, d) }; }
    return out;
  }
  meshRay(tg, o, d, max) {
    let best = null; for (const m of tg.meshes) {
      const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); m.updateWorldMatrix(true, false); _a.copy(g.boundingSphere.center).applyMatrix4(m.matrixWorld); const sc = m.matrixWorld.getMaxScaleOnAxis(), R = g.boundingSphere.radius * sc, k = _b.copy(_a).sub(o).dot(d); if (_a.distanceToSquared(o) - k * k > R * R || k < -R || k - R > (best ? best.t : max)) continue;
      _m.copy(m.matrixWorld).invert(); _c.copy(o).applyMatrix4(_m); _d.copy(d).transformDirection(_m); const s = _b.copy(d).add(o).applyMatrix4(_m).sub(_c).length(), h = this.triangles(m).ray(_c.x, _c.y, _c.z, _d.x, _d.y, _d.z, (best ? best.t : max) * s); if (!h) continue; const D = this.triangles(m), n = V(D.N[h.k * 3], D.N[h.k * 3 + 1], D.N[h.k * 3 + 2]), local = V(_c.x + _d.x * h.t, _c.y + _d.y * h.t, _c.z + _d.z * h.t); best = { t: h.t / s, mesh: m, local, ln: n };
    }
    if (best) { best.point = best.local.clone().applyMatrix4(best.mesh.matrixWorld); best.normal = best.ln.clone().applyNormalMatrix(_m3.getNormalMatrix(best.mesh.matrixWorld)); } return best;
  }

  /* ------------------------------ strokes ------------------------------ */
  /** Sweep the brush from one hit to the next. */
  stroke(a, b, br) {
    if (b.sheet) return this.sheetStroke(a && a.sheet === b.sheet ? a : b, b, br); const tg = b.target, same = a && !a.sheet && a.target && (a.target.key === tg.key || (a.target.wall && tg.wall)); const pa = same ? a.point : b.point, pb = b.point, R = Math.max(br.r, br.r2 || 0), len = pa.distanceTo(pb); this.clock++;
    const list = tg.wall && same && a.target.key !== tg.key ? [...new Set([...tg.meshes, ...a.target.meshes])] : tg.meshes;
    for (const m of list) {
      const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); m.updateWorldMatrix(true, false); const sc = m.matrixWorld.getMaxScaleOnAxis(); if (_a.copy(g.boundingSphere.center).applyMatrix4(m.matrixWorld).distanceTo(_b.copy(pa).lerp(pb, 0.5)) > g.boundingSphere.radius * sc + R + len / 2) continue;
      const off = tg.group && m.parent === tg.group ? tg.off() : null; this.onMesh(tg, m, off, sc, pa, pb, b.normal, br, R);
    }
  }
  skinPpm(tg, m) { const s = tg.wall ? m.skin : tg.key.skin; return s ? s.ppm : tg.ppm; }
  spaceOf(tg, m) { return tg.group && m.parent === tg.group ? 'p' : m.uuid; }
  onMesh(tg, m, off, sc, pa, pb, normal, br, R) {
    const D = this.triangles(m), T = D.T, N = D.N, B = D.B; _m.copy(m.matrixWorld).invert(); const A = V().copy(pa).applyMatrix4(_m), E = V().copy(pb).applyMatrix4(_m), n = V().copy(normal).transformDirection(_m), r = R / sc, ox = off ? off.x : 0, oy = off ? off.y : 0, oz = off ? off.z : 0, O = [ox, oy, oz], mx = (A.x + E.x) / 2, my = (A.y + E.y) / 2, mz = (A.z + E.z) / 2, l0 = Math.min(A.x, E.x) - r, l1 = Math.min(A.y, E.y) - r, l2 = Math.min(A.z, E.z) - r, h0 = Math.max(A.x, E.x) + r, h1 = Math.max(A.y, E.y) + r, h2 = Math.max(A.z, E.z) + r, half = A.distanceTo(E) / 2, lim = (r + half) * (r + half), thr = br.soft ? 0.12 : br.wrap === undefined ? 0.25 : br.wrap;
    const G = new Map(), L = LAYER / sc, deep = 0.03 / sc, SS = INNER / this.skinPpm(tg, m) / sc; let skin = null;
    for (let c = 0, C = B.length / 6; c < C; c++) {
      const q = c * 6; if (B[q] > h0 || B[q + 1] > h1 || B[q + 2] > h2 || B[q + 3] < l0 || B[q + 4] < l1 || B[q + 5] < l2) continue;
      for (let k = c * CHUNK, e = Math.min(D.n, k + CHUNK); k < e; k++) {
        const nx = N[k * 3], ny = N[k * 3 + 1], nz = N[k * 3 + 2]; if (nx * n.x + ny * n.y + nz * n.z < thr) continue; const o = k * 9; if (br.soft) { const e = (T[o] + T[o + 3] + T[o + 6]) / 3 - mx, f = (T[o + 1] + T[o + 4] + T[o + 7]) / 3 - my, h = (T[o + 2] + T[o + 5] + T[o + 8]) / 3 - mz, z = e * n.x + f * n.y + h * n.z; if ((z < -deep || z > r * 0.7) && Math.abs(nx * e + ny * f + nz * h) > deep) continue; } const d2 = triDist2(T, o, mx, my, mz); if (d2 > lim) continue;
        const dir = dirOf(nx, ny, nz), ax = AX[dir >> 1], dp = (T[o + ax[2]] + T[o + 3 + ax[2]] + T[o + 6 + ax[2]]) / 3 + O[ax[2]], layer = Math.floor(dp / L + 0.637), key = dir * 100000 + layer; let q2 = G.get(key); if (!q2) G.set(key, q2 = { dir, layer, ax, d: Infinity, k: 0, at: new Map() }); if (d2 < q2.d) { q2.d = d2; q2.k = k; } const u = ax[0], v = ax[1], Au = A.getComponent(u), Av = A.getComponent(v), Eu = E.getComponent(u), Ev = E.getComponent(v), e = SS / INNER * 2, i0 = Math.floor((Math.max(Math.min(T[o + u], T[o + 3 + u], T[o + 6 + u]), Math.min(Au, Eu) - r) + O[u] - e) / SS), i1 = Math.floor((Math.min(Math.max(T[o + u], T[o + 3 + u], T[o + 6 + u]), Math.max(Au, Eu) + r) + O[u] + e) / SS), j0 = Math.floor((Math.max(Math.min(T[o + v], T[o + 3 + v], T[o + 6 + v]), Math.min(Av, Ev) - r) + O[v] - e) / SS), j1 = Math.floor((Math.min(Math.max(T[o + v], T[o + 3 + v], T[o + 6 + v]), Math.max(Av, Ev) + r) + O[v] + e) / SS); const u0 = Math.min(T[o + u], T[o + 3 + u], T[o + 6 + u]) + O[u], u1 = Math.max(T[o + u], T[o + 3 + u], T[o + 6 + u]) + O[u], v0 = Math.min(T[o + v], T[o + 3 + v], T[o + 6 + v]) + O[v], v1 = Math.max(T[o + v], T[o + 3 + v], T[o + 6 + v]) + O[v]; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = (i + 32768) * 65536 + j + 32768, w = q2.at.get(key); if (!w) q2.at.set(key, [u0, v0, u1, v1]); else { if (u0 < w[0]) w[0] = u0; if (v0 < w[1]) w[1] = v0; if (u1 > w[2]) w[2] = u1; if (v1 > w[3]) w[3] = v1; } }
      }
    }
    if (!G.size) return; skin = this.skinOf(tg, m); const ppm = skin.ppm * sc, s = 1 / ppm, S = INNER * s, sp = this.spaceOf(tg, m), P = (v, ax) => [v.getComponent(ax[0]) + O[ax[0]], v.getComponent(ax[1]) + O[ax[1]], v.getComponent(ax[2]) + O[ax[2]]];
    const lb = { ...br, r: br.r / sc, r2: br.r2 === undefined ? undefined : br.r2 / sc };
    for (const q of G.values()) {
      const ax = q.ax, k = q.k * 3, nw = N[k + ax[2]], cu = -N[k + ax[0]] / nw, cv = -N[k + ax[1]] / nw, o = q.k * 9, c0 = T[o + ax[2]] + O[ax[2]] - cu * (T[o + ax[0]] + O[ax[0]]) - cv * (T[o + ax[1]] + O[ax[1]]), a = P(A, ax), b = P(E, ax); if (br.dry && half > 1e-5) { const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], nn = [N[k + ax[0]], N[k + ax[1]], nw], x = t[1] * nn[2] - t[2] * nn[1], y = t[2] * nn[0] - t[0] * nn[2], z = t[0] * nn[1] - t[1] * nn[0], l = Math.hypot(x, y, z) || 1; lb.side = [x / l, y / l, z / l]; } else lb.side = null;
      const off2 = (p) => Math.abs(c0 + cu * p[0] + cv * p[1] - p[2]) / Math.sqrt(1 + cu * cu + cv * cv); if (Math.min(off2(a), off2(b)) > r && (c0 + cu * a[0] + cv * a[1] - a[2]) * (c0 + cu * b[0] + cv * b[1] - b[2]) > 0) continue; const g = skin.group(sp, q.dir, q.layer, true);
      for (const [ij, bb] of q.at) { const i = Math.floor(ij / 65536) - 32768, j = ij % 65536 - 32768, t = this.tile(skin, g, i, j, S, br.col); if (!t) continue; t.stamp = this.clock; if (raster(t.page.data, this.N, t.x, t.y, SLOT, SLOT, i * S - GUT * s, j * S - GUT * s, s, c0, cu, cv, a, b, lb, false, t.d, bb)) this.dirty.add(t); }
    }
  }
  /** A fresh patch starts clear but already in the paint's colour, so soft edges never pick up a dark rim. */
  prime(t, col) { const D = t.page.data, N = this.N, w = new Uint32Array(D.buffer), c = ((Math.round(col[2]) & 255) << 16) | ((Math.round(col[1]) & 255) << 8) | (Math.round(col[0]) & 255); for (let y = 0; y < SLOT; y++) w.fill(c, (t.y + y) * N + t.x, (t.y + y) * N + t.x + SLOT); t.d = [0, 0, SLOT - 1, SLOT - 1]; this.dirty.add(t); }
  tile(skin, g, i, j, S, col) {
    const k = i + ',' + j; let t = g.tiles.get(k); if (t !== undefined) return t; t = { skin, group: g, i, j, S, d: [999, 999, -1, -1], stamp: this.clock, n: 0 };
    // which meshes have any of their skin in this square; if none has, there is nothing to hold paint here
    const h = [...skin.holders.values()]; let any = false; const jobs = []; for (const o of h) { const off = o.off(); for (const m of o.list()) { if (this.spaceOf(o, m) !== g.space) continue; const out = this.cut(m, m.parent === o.group ? off : null, g, [t]); if (out.length) { any = true; jobs.push([m, out]); } } }
    if (!any) { g.tiles.set(k, null); return null; } const [page, id] = this.slot(), K = this.N / SLOT; t.page = page; t.id = id; t.x = (id % K) * SLOT; t.y = Math.floor(id / K) * SLOT; this.prime(t, col); g.tiles.set(k, t); this.tiles.add(t); for (const [m, out] of jobs) for (const p of out) this.push(skin, m, t, p); return t;
  }
  /** Triangles of a mesh that fall in the given tiles of one group, clipped to them: [{ tile, P, N, U }]. */
  cut(m, off, g, tiles) {
    const D = this.triangles(m), T = D.T, N = D.N, ax = AX[g.dir >> 1], O = off ? [off.x, off.y, off.z] : [0, 0, 0], sc = m.matrixWorld.getMaxScaleOnAxis(), L = LAYER / sc, out = [], ix = D.idx || (D.idx = new Map()), ik = g.dir + '|' + g.layer + '|' + O.join(); let list = ix.get(ik);
    if (!list) { list = []; const lo = D.lo[ax[2]] + O[ax[2]], hi = D.hi[ax[2]] + O[ax[2]]; if (hi >= (g.layer - 0.7) * L && lo <= (g.layer + 0.5) * L) for (let k = 0; k < D.n; k++) { if (dirOf(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]) !== g.dir) continue; const o = k * 9; if (Math.floor(((T[o + ax[2]] + T[o + 3 + ax[2]] + T[o + 6 + ax[2]]) / 3 + O[ax[2]]) / L + 0.637) === g.layer) list.push(k); } ix.set(ik, list); }
    for (const t of tiles) {
      const u0 = t.i * t.S, u1 = u0 + t.S, v0 = t.j * t.S, v1 = v0 + t.S;
      for (const k of list) {
        const o = k * 9, a = [T[o + ax[0]] + O[ax[0]], T[o + 3 + ax[0]] + O[ax[0]], T[o + 6 + ax[0]] + O[ax[0]]], b = [T[o + ax[1]] + O[ax[1]], T[o + 3 + ax[1]] + O[ax[1]], T[o + 6 + ax[1]] + O[ax[1]]]; if (Math.min(...a) >= u1 || Math.max(...a) <= u0 || Math.min(...b) >= v1 || Math.max(...b) <= v0) continue;
        let P = [0, 1, 2].map((i) => [a[i], b[i], T[o + i * 3], T[o + i * 3 + 1], T[o + i * 3 + 2]]); for (const [c, lim, sg] of [[0, u0, 1], [0, u1, -1], [1, v0, 1], [1, v1, -1]]) { const q = []; for (let i = 0; i < P.length; i++) { const A = P[i], B = P[(i + 1) % P.length], da = (A[c] - lim) * sg, db = (B[c] - lim) * sg; if (da >= 0) q.push(A); if ((da >= 0) !== (db >= 0)) { const f = da / (da - db); q.push(A.map((v, z) => v + (B[z] - v) * f)); } } P = q; if (P.length < 3) break; } if (P.length < 3) continue; out.push({ t, P, k, D });
      }
    }
    return out;
  }
  push(skin, m, t, p) {
    let o = skin.over.get(m); if (!o) skin.over.set(m, o = { lists: new Map() }); let l = o.lists.get(t.page); if (!l) o.lists.set(t.page, l = { m, page: t.page, n: 0, P: new Float32Array(540), N: new Float32Array(540), U: new Float32Array(360), mesh: null, grew: true });
    const N = this.N, q = p.P, need = (l.n + (q.length - 2) * 3); if (need * 3 > l.P.length) for (const [k, w] of [['P', 3], ['N', 3], ['U', 2]]) { const a = new Float32Array(Math.max(need, l.P.length / 3 * 2) * w); a.set(l[k]); l[k] = a; }
    const nm = p.D.N, x = nm[p.k * 3], y = nm[p.k * 3 + 1], z = nm[p.k * 3 + 2]; for (let i = 1; i + 1 < q.length; i++) for (const v of [q[0], q[i], q[i + 1]]) { const c = l.n++; l.P[c * 3] = v[2]; l.P[c * 3 + 1] = v[3]; l.P[c * 3 + 2] = v[4]; l.N[c * 3] = x; l.N[c * 3 + 1] = y; l.N[c * 3 + 2] = z; l.U[c * 2] = (t.x + GUT + (v[0] / t.S - t.i) * INNER) / N; l.U[c * 2 + 1] = (t.y + GUT + (v[1] / t.S - t.j) * INNER) / N; } l.grew = true;
  }
  upload(l) {
    l.grew = false; if (!l.mesh) { l.mesh = new THREE.Mesh(new THREE.BufferGeometry(), l.page.mat); l.mesh.userData.paint = true; l.mesh.receiveShadow = true; l.mesh.renderOrder = 4; l.mesh.raycast = () => {}; l.m.add(l.mesh); } const g = l.mesh.geometry; if (l.up !== l.P) { l.up = l.P; g.setAttribute('position', new THREE.BufferAttribute(l.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(l.N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(l.U, 2)); } else for (const k of ['position', 'normal', 'uv']) g.attributes[k].needsUpdate = true; g.setDrawRange(0, l.n);
    if (!l.m.geometry.boundingSphere) l.m.geometry.computeBoundingSphere(); g.boundingSphere = l.m.geometry.boundingSphere.clone(); g.boundingSphere.radius += 0.01; l.mesh.frustumCulled = l.m.frustumCulled;
  }
  unhang(skin) { for (const o of skin.over.values()) for (const l of o.lists.values()) if (l.mesh) { l.mesh.removeFromParent(); l.mesh.geometry.dispose(); } skin.over.clear(); }
  /** Hang the paint back on after the shape under it changed. */
  rebuild(skin) {
    skin.stale = false; this.unhang(skin); for (const [k, h] of [...skin.holders]) { if (!h.alive()) { skin.holders.delete(k); continue; } const off = h.off(); for (const m of h.list()) { m.updateWorldMatrix(true, false); const sp = this.spaceOf(h, m), o = m.parent === h.group ? off : null; for (const g of skin.groups.values()) { if (g.space !== sp) continue; const ts = [...g.tiles.values()].filter(Boolean); if (ts.length) for (const p of this.cut(m, o, g, ts)) this.push(skin, m, p.t, p); } } }
    for (const g of skin.groups.values()) for (const [k, t] of g.tiles) if (t === null) g.tiles.delete(k);
  }
  /** A prop was redrawn after a blow, or a piece came off it. */
  changed(prop) { const s = prop.skin; if (!s) return; if (!s.holders.has(prop)) this.skinOf(this.target({ type: 'prop', prop }), null); s.stale = true; }
  lift(prop) { return prop.skin || null; }
  /** Put a skin on a bare group (a disc riding in a drive), then back on a prop. */
  wear(skin, group) { skin.holders.clear(); skin.holders.set(group, { group, off: () => null, alive: () => !!group.parent, list: () => this.meshesOf(group), ppm: skin.ppm }); skin.stale = true; }
  settle(skin, prop) { skin.holders.clear(); prop.skin = skin; this.skinOf(this.target({ type: 'prop', prop }), null); skin.stale = true; }
  clear() { for (const s of [...this.skins]) this.free(s); this.statics = null; if (this.proxies) for (const m of this.proxies.values()) m.removeFromParent(); this.proxies = null; this.drips.length = this.drops.length = 0; }
  free(s) { this.unhang(s); for (const h of s.holders.keys()) if (h.skin === s) h.skin = null; for (const g of s.groups.values()) for (const t of [...g.tiles.values()]) if (t) this.drop(t); this.skins.delete(s); }

  /* ------------------------------ paper ------------------------------ */
  sheetSpot(s, o, d) { const R = new THREE.Ray(o, d), h = V(); let b = null; for (const f of s.F) { const p = R.intersectTriangle(s.P[f[0]], s.P[f[1]], s.P[f[2]], false, h); if (!p) continue; const t = p.distanceTo(o); if (b && b.t < t) continue; const w = new THREE.Triangle(s.P[f[0]], s.P[f[1]], s.P[f[2]]).getBarycoord(h, V()), n = V().crossVectors(_a.copy(s.P[f[1]]).sub(s.P[f[0]]), _b.copy(s.P[f[2]]).sub(s.P[f[0]])).normalize(), front = n.dot(d) < 0; b = { t, u: s.uv[f[0]][0] * w.x + s.uv[f[1]][0] * w.y + s.uv[f[2]][0] * w.z, v: s.uv[f[0]][1] * w.x + s.uv[f[1]][1] * w.y + s.uv[f[2]][1] * w.z, normal: front ? n : n.negate(), front, face: f }; } return b || { u: 0.5, v: 0.5, normal: d.clone().negate(), front: true }; }
  sheetStroke(a, b, br) {
    const s = b.sheet, front = b.front; let cv = front ? s.canvas : s.canvasB; if (!cv) { cv = s.canvasB = document.createElement('canvas'); cv.width = s.canvas.width; cv.height = s.canvas.height; const g = cv.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, cv.width, cv.height); s.own(); s.texB = new THREE.CanvasTexture(cv); s.texB.colorSpace = THREE.SRGBColorSpace; const m = s.meshB.material; m.map = s.texB; m.color.set('#ffffff'); m.userData.dry.set('#ffffff'); m.needsUpdate = true; }
    const W = cv.width, H = cv.height, k = s.w / W, A = [(a.front === front ? a.u : b.u) * s.w, (1 - (a.front === front ? a.v : b.v)) * s.h, 0], B = [b.u * s.w, (1 - b.v) * s.h, 0], R = Math.max(br.r, br.r2 || 0) + k * 2, x0 = clamp(Math.floor((Math.min(A[0], B[0]) - R) / k), 0, W), y0 = clamp(Math.floor((Math.min(A[1], B[1]) - R) / k), 0, H), x1 = clamp(Math.ceil((Math.max(A[0], B[0]) + R) / k), 0, W), y1 = clamp(Math.ceil((Math.max(A[1], B[1]) + R) / k), 0, H); if (x1 <= x0 || y1 <= y0) return;
    const g = cv.getContext('2d', { willReadFrequently: true }), im = g.getImageData(x0, y0, x1 - x0, y1 - y0), lb = { ...br }; if (br.dry) { const l = Math.hypot(B[0] - A[0], B[1] - A[1]); lb.side = l > 1e-6 ? [-(B[1] - A[1]) / l, (B[0] - A[0]) / l, 0] : null; } raster(im.data, x1 - x0, 0, 0, x1 - x0, y1 - y0, x0 * k, y0 * k, k, 0, 0, 0, A, B, lb, true, null); g.putImageData(im, x0, y0); (front ? s.ownTex : s.texB).needsUpdate = true;
  }

  /* ------------------------------ running paint ------------------------------ */
  /** A bead of paint heavy enough to run. vol in millilitres-ish: how far it gets. */
  drip(hit, r, vol, col) { if (!hit || this.drips.length >= this.maxDrips) return; const D = { r, vol, col, v: 0, w: rand(0, 6), t: 0, sheet: hit.sheet || null }; if (hit.sheet) { D.u = hit.u; D.vv = hit.v; D.front = hit.front; } else { D.tg = hit.target; D.mesh = hit.mesh; D.lp = hit.local.clone(); D.ln = hit.ln.clone(); } this.drips.push(D); }
  run(D, dt) {
    D.t += dt; const want = D.vol > 0 ? clamp(0.03 + D.vol * 0.10, 0.02, 0.24) * (0.55 + 0.45 * Math.sin(D.t * 2.3 + D.w) ** 2) : 0; D.v += (want - D.v) * Math.min(1, dt * 3.5);
    if (D.sheet) {
      const s = D.sheet; if (!this.game.sheets.list.includes(s)) return false; const e = 0.12, near = (u, v) => { let b = 0, bd = 9; for (let i = 0; i < s.P.length; i++) { if (!s.used[i]) continue; const d = (s.uv[i][0] - u) ** 2 + (s.uv[i][1] - v) ** 2; if (d < bd) { bd = d; b = i; } } return b; }, i0 = near(D.u - e, D.vv), i1 = near(D.u + e, D.vv), j0 = near(D.u, D.vv - e), j1 = near(D.u, D.vv + e), gy = (i, j) => -(s.P[j].y - s.P[i].y) / Math.max(1e-3, s.P[j].distanceTo(s.P[i])), gu = gy(i0, i1), gv = gy(j0, j1), st = D.v * dt; if (Math.hypot(gu, gv) < 0.15) { D.vol -= dt; return D.vol > 0; }
      const a = { sheet: s, u: D.u, v: D.vv, front: D.front }; D.u += gu * st / s.w; D.vv += gv * st / s.h; D.vol -= st * 14; this.sheetStroke(a, { sheet: s, u: D.u, v: D.vv, front: D.front }, { r: D.r, col: D.col, op: 1, mix: 1 }); return D.vol > 0 && D.u > 0 && D.u < 1 && D.vv > 0 && D.vv < 1;
    }
    if (!D.mesh.parent || !D.tg.alive()) return false; D.mesh.updateWorldMatrix(true, false); const M = D.mesh.matrixWorld, p = _a.copy(D.lp).applyMatrix4(M).clone(), n = D.ln.clone().applyNormalMatrix(_m3.getNormalMatrix(M)), g = V(0, -1, 0).addScaledVector(n, n.y), slope = g.length(); if (n.y < -0.75) { this.fall(p.addScaledVector(n, D.r), V(), D.r * 1.1, D.col); D.vol -= 1.6; return D.vol > 0.4; }
    if (slope < 0.12) { D.r += dt * 0.0012 * Math.min(1, D.vol); D.vol -= dt * 1.4; this.stroke(null, { point: p, normal: n, target: D.tg }, { r: D.r * 1.5, col: D.col, op: 1, mix: 1 }); return D.vol > 0; }
    g.divideScalar(slope); const st = D.v * dt * slope; if (st < 2e-6) return D.vol > 0; const wob = V().crossVectors(n, g).multiplyScalar(Math.sin(D.t * 5 + D.w) * 0.05 * st), q = p.clone().addScaledVector(g, st).add(wob); let h = this.cast(q.clone().addScaledVector(n, 0.008), n.clone().negate(), 0.024, D.tg); D.vol -= st * 14;
    if (!h) { const o = q.clone().addScaledVector(n, -0.006).addScaledVector(g, 0.004); h = this.cast(o, g.clone().negate(), 0.02, D.tg); if (!h || h.normal.y > -0.2) { this.fall(p.clone().addScaledVector(n, 0.003).addScaledVector(g, 0.004), V(0, -0.1, 0), D.r * 1.15, D.col); D.vol -= 1.2; D.v = 0; return D.vol > 0.5; } }
    D.len = (D.len || 0) + st; const rr = D.r * (clamp(0.60 + D.vol * 0.25, 0.6, 0.9) + 0.75 * Math.exp(-D.len / (D.r * 2.2))); this.stroke({ point: p, target: D.tg }, h.target ? h : { ...h, target: D.tg }, { r: rr, col: D.col, op: 1, mix: 1, wrap: 0 }); D.mesh = h.mesh; D.lp.copy(h.local); D.ln.copy(h.ln); D.last = h;
    // it ends in a fat bead
    if (D.vol <= 0) { this.stroke(null, { ...h, target: D.tg }, { r: D.r * 0.98, col: D.col, op: 1, mix: 1, wrap: 0 }); return false; } return true;
  }
  fall(p, v, r, col) { if (this.drops.length < 38) this.drops.push({ p, v, r, col, t: 0 }); }
  update(dt, now) {
    void now; this.acc = Math.min(0.1, this.acc + dt); const h = this.game.isMobile ? 1 / 24 : 1 / 30; while (this.acc >= h) { this.acc -= h; for (let i = this.drips.length - 1; i >= 0; i--) if (!this.run(this.drips[i], h)) this.drips.splice(i, 1); }
    for (let i = this.drops.length - 1; i >= 0; i--) { const d = this.drops[i]; d.t += dt; d.v.y -= 9.81 * dt; const l = d.v.length() * dt, dir = _d.copy(d.v).normalize().clone(), S = waterTop(d.p.x, d.p.z), wet = d.p.y > S && d.p.y - l < S; if (wet || d.t > 6) { this.drops.splice(i, 1); continue; } const hit = l > 1e-5 ? this.cast(d.p, dir, l + d.r) : null; if (hit) { this.splat(hit, d); this.drops.splice(i, 1); } else d.p.addScaledVector(d.v, dt); }
    const M = this.dropMesh; M.count = this.drops.length; this.drops.forEach((d, i) => { _m.compose(d.p, _q.identity(), _a.set(d.r, d.r * (1 + Math.min(1.2, d.v.length() * 0.2)), d.r)); M.setMatrixAt(i, _m); M.setColorAt(i, new THREE.Color().setRGB(d.col[0] / 255, d.col[1] / 255, d.col[2] / 255, THREE.SRGBColorSpace)); }); if (M.count) { M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true; }
    this.sweep -= dt; if (this.sweep < 0) { this.sweep = 1.5; for (const s of [...this.skins]) { let gone = 0; for (const [k, h2] of s.holders) if (!h2.alive()) { s.holders.delete(k); gone++; } if (!s.holders.size) this.free(s); else if (gone) s.stale = true; } }
  }
  /** A drop lands: a round spot, drawn out along its path, with a few specks thrown off. */
  splat(hit, d) {
    const e = d.v.length(), r = d.r * (1.2 + Math.min(1.6, e * 0.35)); this.stroke(null, hit, { r, col: d.col, op: 1, mix: 1 }); const n = hit.normal, t = V(1, 0, 0).addScaledVector(n, -n.x); if (t.lengthSq() < 0.1) t.set(0, 0, 1).addScaledVector(n, -n.z); t.normalize(); const b = V().crossVectors(n, t);
    if (!hit.sheet) for (let i = 0, k = Math.min(7, Math.floor(e * 1.6)); i < k; i++) { const a = rand(0, 6.28), q = r * rand(1.3, 2.9), p = hit.point.clone().addScaledVector(t, Math.cos(a) * q).addScaledVector(b, Math.sin(a) * q), p2 = p.clone().addScaledVector(t, Math.cos(a) * r * 0.5).addScaledVector(b, Math.sin(a) * r * 0.5); this.stroke({ ...hit, point: p }, { ...hit, point: p2 }, { r: d.r * rand(0.18, 0.4), r2: d.r * 0.1, col: d.col, op: 1, mix: 1 }); }
    if (this.game.audio.ready && e > 1.5) this.game.audio.noiseHit(hit.point, 'bandpass', rand(1500, 2300), 3, 0.05, 0.02); if (Math.abs(n.y) < 0.8 && Math.random() < 0.5) this.drip(hit, d.r * 0.7, 0.5, d.col);
  }
}
