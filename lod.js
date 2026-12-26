// Things far away are drawn simpler: scenery that stands many times, props, and people.
import * as THREE from 'three';
import { assetDef, assetMaterial, assetSpec, isInside, pack, texTone } from './assets.js';

const LOW = new WeakMap(), _v = new THREE.Vector3();
export const isLow = (g) => LOW.has(g);
export const tris = (g) => (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3;
/** The same shape with far fewer triangles: corners that lie close together become one. */
export function simplify(geo, n = 10) {
  let r = LOW.get(geo); if (r) return r; geo.boundingSphere || geo.computeBoundingSphere(); const R = geo.boundingSphere.radius, h = Math.max(1e-4, R / n), c = geo.boundingSphere.center;
  const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, C = geo.attributes.color, I = geo.index, cnt = I ? I.count : P.count;
  const cell = new Int32Array(32768).fill(-1), key = new Map(), cp = [], of = new Int32Array(P.count).fill(-1), oc = new Int32Array(P.count); const v = [];
  const at = (i) => {
    if (of[i] >= 0) return of[i]; const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = ((Math.round((x - c.x) / h) + 16) & 31) | ((Math.round((y - c.y) / h) + 16) & 31) << 5 | ((Math.round((z - c.z) / h) + 16) & 31) << 10;
    let q = cell[k]; if (q < 0) { q = cell[k] = cp.length; cp.push([0, 0, 0, 0]); } const a = cp[q]; a[0] += x; a[1] += y; a[2] += z; a[3]++;
    const nx = N ? N.getX(i) : 0, ny = N ? N.getY(i) : 1, nz = N ? N.getZ(i) : 0, X = Math.abs(nx), Y = Math.abs(ny), Z = Math.abs(nz), d = X > Y && X > Z ? (nx > 0 ? 0 : 1) : Y > Z ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5, kk = q * 6 + d;
    let w = key.get(kk); if (w === undefined) { w = v.length; key.set(kk, w); v.push([q, 0, 0, 0, U ? U.getX(i) : 0, U ? U.getY(i) : 0, 0, 0, 0, 0]); } const e = v[w]; e[1] += nx; e[2] += ny; e[3] += nz; if (C) { e[6] += C.getX(i); e[7] += C.getY(i); e[8] += C.getZ(i); } e[9]++; of[i] = w; oc[i] = q; return w;
  };
  const out = []; for (let i = 0; i < cnt; i += 3) { const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, d = I ? I.getX(i + 2) : i + 2, A = at(a), B = at(b), D = at(d); if (oc[a] !== oc[b] && oc[b] !== oc[d] && oc[a] !== oc[d]) out.push(A, B, D); }
  const seen = new Set(), idx = []; for (let i = 0; i < out.length; i += 3) { const a = out[i], b = out[i + 1], d = out[i + 2], lo = Math.min(a, b, d), hi = Math.max(a, b, d), k = (lo * 65536 + (a + b + d - lo - hi)) * 65536 + hi; if (!seen.has(k)) { seen.add(k); idx.push(a, b, d); } }
  if (idx.length > cnt * 0.75) { LOW.set(geo, geo); return geo; }
  const p = new Float32Array(v.length * 3), nn = new Int8Array(v.length * 4), u = new Float32Array(v.length * 2), col = C ? new Uint8Array(v.length * 4) : null;
  v.forEach((e, i) => { const a = cp[e[0]], l = Math.hypot(e[1], e[2], e[3]) || 1; p[i * 3] = a[0] / a[3]; p[i * 3 + 1] = a[1] / a[3]; p[i * 3 + 2] = a[2] / a[3]; for (let k = 0; k < 3; k++) nn[i * 4 + k] = e[1 + k] / l * 127; u[i * 2] = e[4]; u[i * 2 + 1] = e[5]; if (col) { for (let k = 0; k < 3; k++) col[i * 4 + k] = Math.min(255, e[6 + k] / e[9] * 255); col[i * 4 + 3] = 255; } });
  r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(p, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nn, 4, true)); r.setAttribute('uv', new THREE.BufferAttribute(u, 2)); if (col) r.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); r.setIndex(v.length > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); r.computeBoundingSphere(); LOW.set(geo, r); return r;
}

/** One shape standing in many places. The near ones are drawn in full and throw shadows, the others simpler, the farthest not at all. */
export class Flock {
  constructor(map, geo, mat, list, { cast = false, recv = true, shared = false, see = 0, mobile = false } = {}) {
    geo.boundingSphere || geo.computeBoundingSphere(); const S = geo.boundingSphere, n = this.n = list.length, k = tris(geo); this.map = map; this.M = new Float32Array(n * 16); this.C = new Float32Array(n * 4); const q = new THREE.Vector3(), low = k > 90 ? simplify(geo) : geo; let r = 0;
    list.forEach((A, i) => { A.toArray(this.M, i * 16); q.copy(S.center).applyMatrix4(A); const s = S.radius * A.getMaxScaleOnAxis(); this.C.set([q.x, q.y, q.z, s], i * 4); r = Math.max(r, s); });
    r = Math.max(r, S.radius); this.S = S;
    this.near = Math.max(r * (mobile ? 15 : 26), cast ? (mobile ? 34 : 58) : 0); this.see = see ? Math.max(see, Math.min(1400, r * (mobile ? 360 : 620))) : 1e9; this.at = new THREE.Vector3(1e9, 0, 0); this.step = Math.max(1.5, Math.min(12, this.near * 0.06)); this.r = r;
    const make = (g, c) => { const m = new THREE.InstancedMesh(g, mat, n); m.castShadow = c; m.receiveShadow = recv; m.userData.shared = shared || g === low; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.boundingSphere = new THREE.Sphere(); map.land.add(m); return m; };
    this.A = make(geo, cast); this.B = cast || low !== geo ? make(low, false) : null; if (!this.B) this.near = 1e9; if (mat.transparent) for (const m of [this.A, this.B]) if (m) m.renderOrder = 4; (map.flocks ||= []).push(this);
  }
  /** Moves one of them (scale 0 hides it). */
  place(i, A) { A.toArray(this.M, i * 16); const s = this.S.radius * A.getMaxScaleOnAxis(); _v.copy(this.S.center).applyMatrix4(A); this.C[i * 4] = _v.x; this.C[i * 4 + 1] = _v.y; this.C[i * 4 + 2] = _v.z; this.C[i * 4 + 3] = s; if (!this.stale) { this.stale = true; (this.map.moved ||= []).push(this); } }
  frame(c, force = false) {
    if (!force && this.at.distanceToSquared(c) < this.step * this.step) return false; this.at.copy(c); const { M, C, A, B, n } = this; let a = 0, b = 0; const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], bx = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) {
      const x = C[i * 4], y = C[i * 4 + 1], z = C[i * 4 + 2], r = C[i * 4 + 3]; if (r <= 0) continue; const d = Math.hypot(x - c.x, y - c.y, z - c.z) - r; if (d > this.see) continue; const w = d < this.near || !B, m = w ? A : B, o = w ? a++ : b++, X = w ? box : bx, e = m.instanceMatrix.array; for (let k = 0; k < 16; k++) e[o * 16 + k] = M[i * 16 + k];
      if (x - r < X[0]) X[0] = x - r; if (y - r < X[1]) X[1] = y - r; if (z - r < X[2]) X[2] = z - r; if (x + r > X[3]) X[3] = x + r; if (y + r > X[4]) X[4] = y + r; if (z + r > X[5]) X[5] = z + r;
    }
    this.put(A, a, box); if (B) this.put(B, b, bx); return true;
  }
  put(m, n, X) { m.visible = n > 0; if (!n && !m.count) return; m.count = n; const I = m.instanceMatrix; I.clearUpdateRanges(); I.addUpdateRange(0, n * 16); I.needsUpdate = true; if (n) { m.boundingSphere.center.set((X[0] + X[3]) / 2, (X[1] + X[4]) / 2, (X[2] + X[5]) / 2); m.boundingSphere.radius = Math.hypot(X[3] - X[0], X[4] - X[1], X[5] - X[2]) / 2; } }
}
/** Looks after all of them, a few per picture. */
export function flocks(map, c, force = false) { const L = map.flocks; if (!L || !L.length) return; if (map.moved && map.moved.length) { for (const f of map.moved) { f.stale = false; f.frame(c, true); } map.moved.length = 0; } const jump = !map.flockAt || map.flockAt.distanceToSquared(c) > 900; (map.flockAt ||= new THREE.Vector3()).copy(c); if (force || jump) { for (const f of L) f.frame(c, true); return; } let k = 0; for (let i = 0; i < L.length && k < 6; i++) { map.flockN = ((map.flockN || 0) + 1) % L.length; if (L[map.flockN].frame(c)) k++; } }
export const dropFlocks = (map) => { for (const f of map.flocks || []) { f.A.dispose(); if (f.B) f.B.dispose(); } map.flocks = null; map.flockAt = null; map.moved = null; };

// ---------------------------------------------------------------- props
const FAR = new Map(); let farMat = null, farGlow = null;
export const farMaterial = () => farMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 });
/** A whole prop as one mesh with a colour per corner. */
export function farShape(kind) {
  if (FAR.has(kind)) return FAR.get(kind); const d = assetDef(kind); let r = null; if (d && !d.big) {
    const L = [], tint = []; for (const p of d.joined ? d.whole : d.parts) { const s = assetSpec(p.key); if (!s || isInside(p.key) || !p.geo.attributes.normal) continue; const c = new THREE.Color('#' + (s.tint || 'ffffff')); if (s.tex) { const t = texTone(s.tex); if (t) c.multiply(t); } if (s.alpha !== undefined) { if (s.alpha < 0.35) continue; c.multiplyScalar(0.6); } L.push(p.geo.index ? p.geo.toNonIndexed() : p.geo); tint.push(c); }
    if (L.length) { const g = pack(L, { tint }), low = tris(g) > 60 ? simplify(g, 14) : g; r = low; }
  } FAR.set(kind, r); return r;
}
/** Swaps props between their real model and the simple one. The simple one also throws the shadow of a whole prop: one shape instead of fifty. */
export class PropLod {
  constructor(game) { this.g = game; this.i = 0; }
  frame(c) {
    const P = this.g.map.props, n = P.length; if (!n) return; const k = Math.min(n, Math.max(24, Math.ceil(n / 8))), z = this.g.camera.zoom || 1, f = (this.g.isMobile ? 23 : 44) * z; for (let q = 0; q < k; q++) {
      this.i = (this.i + 1) % n; const p = P[this.i]; if (p.big || p.frag || p.veh || p.car || p.found || p.lod || !p.meta) continue; if (p.ds || p.ownGeo) { if (p.sl) this.near(p); continue; }
      const r = Math.max(0.12, p.size.length() / 2), d = p.group.position.distanceTo(c) - r, st = p.sl ? p.sl.st & 3 : 0, busy = !!p.dev && this.lively(p.dev), far = !busy && d > Math.max(6, r * f) * (st === 2 ? 0.92 : 1), mid = d > Math.max(3.5, r * 8) * (st >= 1 ? 0.92 : 1), want = (far ? 2 : mid ? 1 : 0) | (busy ? 0 : 4); if (p.sl && want === p.sl.st) continue; this.set(p, want);
    }
  }
  /** Something on it is lit or moves, or stands open: that is worth seeing from afar. */
  lively(d) { return !!(d.on || (d.lid && !d.lid.gone && !d.lid.shut) || d.spin); }
  set(p, want) {
    if (!FAR.has(p.kind)) { this.soon(p.kind); if (want & 3 ? !p.sl : true) return; } const st = want & 3, L = p.sl ||= { st: 0, far: null, hid: [], sh: [] }, g = FAR.get(p.kind); for (const m of L.hid) m.visible = true; for (const m of L.sh) m.castShadow = true; L.hid.length = L.sh.length = 0; L.st = want;
    if (g && !L.far) { L.far = new THREE.Mesh(g, farMaterial()); L.far.userData.far = true; L.far.castShadow = L.far.receiveShadow = true; L.far.raycast = () => {}; p.group.add(L.far); }
    if (L.far) { L.far.visible = st === 2 || !!(want & 4); L.far.layers.mask = st === 2 ? 1 : 2; if (st === 2) { for (const o of p.group.children) if (o !== L.far && o.visible && !o.isLight) { o.visible = false; L.hid.push(o); } return; } if (want & 4) for (const o of p.group.children) if (o !== L.far && o.isMesh && o.castShadow) { o.castShadow = false; L.sh.push(o); } }
    if (st && want & 4) for (const o of p.group.children) if (o.isMesh && o.visible && o.userData.matKey && isInside(o.userData.matKey) && !/^(screen_on|bulb)/.test(o.userData.matKey)) { o.visible = false; L.hid.push(o); }
  }
  /** Everything standing on a new map gets its simple shape while the loading screen is up. */
  async ready(c) { let t = performance.now(); for (const k of new Set(this.g.map.props.filter((p) => p.meta && !p.big && !p.frag).map((p) => p.kind))) { farShape(k); if (performance.now() - t > 40) { await new Promise((r) => setTimeout(r)); t = performance.now(); } } for (let n = 0; n < this.g.map.props.length + 24; n += 24) this.frame(c); }
  soon(kind) { if (this.busy) return; this.busy = true; const f = () => { this.busy = false; farShape(kind); }; if (window.requestIdleCallback) requestIdleCallback(f, { timeout: 400 }); else setTimeout(f, 30); }
  /** Back to the real model, for good: it is about to change. */
  near(p) { const L = p.sl; if (!L) return; for (const m of L.hid) m.visible = true; for (const m of L.sh) m.castShadow = true; if (L.far) L.far.removeFromParent(); p.sl = null; }
}

// ---------------------------------------------------------------- people
/** People far away are drawn with simpler limbs, and those very far without the small things they wear. */
export class FolkLod {
  constructor(game) { this.g = game; this.i = 0; }
  frame(c) {
    const L = this.g.characters.npcs, n = L.length; for (let q = 0; q < Math.min(n, 4); q++) {
      this.i = (this.i + 1) % n; const b = L[this.i]; if (!b || !b.root) continue; const at = b.ragdoll ? b.parts.torso : b.root, e = at.matrixWorld.elements, d = Math.hypot(e[12] - c.x, e[13] - c.y, e[14] - c.z) / (this.g.camera.zoom || 1), f = this.g.isMobile ? 11 : 20, st = d > f * 3 ? 2 : d > f ? 1 : 0; if (st === (b.fl || 0)) continue; if (this.set(b, st)) b.fl = st;
    }
  }
  set(b, st) {
    const t0 = performance.now(); let late = false;
    b.root.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || o.userData.keepFull) return; const u = o.userData; if (!u.fg) { if (!st || tris(o.geometry) < 90 || o.morphTargetInfluences) { if (u.fs === undefined) u.fs = o.castShadow; } else { u.fg = o.geometry; u.fs = o.castShadow; } }
      if (u.fg) { if (st && !LOW.has(u.fg) && performance.now() - t0 > 2.5) { late = true; return; } o.geometry = st ? simplify(u.fg, 9) : u.fg; } if (u.fs !== undefined) o.castShadow = st < 2 && u.fs; });
    return !late;
  }
}
