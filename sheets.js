// sheets.js - thin soft things: printed paper, the films out of a flat screen, torn upholstery. Each
// is a net of points that hangs, flutters, lands on whatever is underneath, can be carried by a
// corner with the physics gun, and rips along a ragged line when it is pulled too hard.
import * as THREE from 'three';
import { GROUP, MAP, igroups, inCanal, waterTop, rand, clamp } from './map.js';
import { dsMaterial, assetSpec, addAsset, setAssetIcon, assetDef } from './assets.js';

const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _c = V(), _d = V();
const _q = new THREE.Quaternion();
let UID = 1;

// wt: gsm-like weight, stiff: bending 0-1, air: how strongly it planes on the air, snap: stretch at which it rips
const KINDS = {
  // hold: how firmly the sheet keeps to a flat (or gently rolled) shape, sag: the most it may bow, in metres
  paper: { stiff: 0.9, air: 5.5, snap: 1.22, thick: 0.0025, iters: 3, hold: 0.55, sag: 0.016 },
  film: { stiff: 0.8, air: 3.2, snap: 1.3, thick: 0.003, iters: 3, hold: 0.35, sag: 0.03 },
  cloth: { stiff: 0.05, air: 2.2, snap: 1.6, thick: 0.007, iters: 3 },
};

/* Blank stock from the spawn menu: plain, lined and squared A4, and coloured card. */
const STOCK = { paper: ['Paper Sheet (A4)', '#fbfaf5'], paper_lined: ['Lined Paper (A4)', '#fbfaf3', 'lines'], paper_grid: ['Squared Paper (A4)', '#fafbf8', 'grid'], paper_black: ['Black Paper (A4)', '#1b1b1d'], paper_kraft: ['Brown Paper (A4)', '#c69c6d'], paper_yellow: ['Yellow Paper (A4)', '#f8dc62'] };
function stockPage(id, W) {
  const [, col, rule] = STOCK[id], c = document.createElement('canvas'), H = Math.round(W * 1.4142); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = col; g.fillRect(0, 0, W, H);
  for (let i = 0; i < W * 2; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.018)' : 'rgba(255,255,255,.05)'; const a = Math.random() * 6.3, x = Math.random() * W, y = Math.random() * H; g.fillRect(x, y, 1 + Math.abs(Math.cos(a)) * 7, 1 + Math.abs(Math.sin(a)) * 2); }
  const u = W / 210; if (rule === 'lines') { g.fillStyle = 'rgba(70,110,190,.55)'; for (let y = 30; y < 290; y += 8) g.fillRect(0, y * u, W, Math.max(1, u * 0.25)); g.fillStyle = 'rgba(214,70,80,.6)'; g.fillRect(25 * u, 0, Math.max(1, u * 0.3), H); } if (rule === 'grid') { g.fillStyle = 'rgba(90,130,190,.42)'; for (let x = 0; x < 210; x += 5) g.fillRect(x * u, 0, Math.max(1, u * 0.18), H); for (let y = 0; y < 297; y += 5) g.fillRect(0, y * u, W, Math.max(1, u * 0.18)); } return c;
}
export function addPaper() {
  for (const [id, [name]] of Object.entries(STOCK)) {
    addAsset({ id, kind: 'prop', name, cat: 'Office', sec: null, phys: 'paper', mass: 0.05, buoy: 1.2, half: 0.1, entity: false, sheet: true, cols: [{ t: 'box', a: [0.105, 0.002, 0.1485] }], lo: [-0.105, -0.002, -0.1485], hi: [0.105, 0.002, 0.1485] }, () => [{ key: 'card_white', geo: new THREE.BoxGeometry(0.21, 0.001, 0.297).toNonIndexed() }]);
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 128; g.translate(64, 64); g.rotate(-0.13); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 9; g.shadowOffsetY = 4; g.fillStyle = '#fff'; g.fillRect(-36, -51, 72, 102); g.shadowColor = 'transparent'; g.drawImage(stockPage(id, 144), -36, -51, 72, 102); setAssetIcon(id, c.toDataURL('image/png'));
  }
}
export const isPaper = (kind) => !!(STOCK[kind] && assetDef(kind));

export class Sheet {
  constructor(sys, { kind = 'paper', w, h, nx = 8, ny = 11, pos, quat, vel = null, front, back = null, name = 'Paper', torn = false }) {
    this.sys = sys; this.kind = kind; this.K = KINDS[kind]; this.name = name; this.uid = UID++;
    this.w = w; this.h = h; this.nx = nx; this.age = 0; this.rest = 0; this.asleep = false; this.pins = new Map();
    const n = (nx + 1) * (ny + 1);
    this.P = []; this.O = []; this.uv = []; this.R0 = [];
    const v0 = vel || V();
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const x = (i / nx - 0.5) * w, y = (j / ny - 0.5) * h, p = V().set(x, y, kind === 'cloth' ? rand(-0.01, 0.01) : 0.0008 * Math.sin(i * 1.3 + j)).applyQuaternion(quat).add(pos);
      this.P.push(p); this.O.push(p.clone().addScaledVector(v0, -1 / 60)); this.uv.push([i / nx, j / ny]); this.R0.push([x, y]);
    }
    void n;
    this.F = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      if (torn && (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) && Math.random() < 0.42) continue;
      if ((i + j) % 2) this.F.push([a, b, d], [a, d, c]); else this.F.push([a, b, c], [b, d, c]);
    }
    this.material = front; this.back = back;
    this.geo = new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(this.geo, front); this.mesh.castShadow = kind !== 'film'; this.mesh.receiveShadow = true; this.mesh.frustumCulled = true; if (front.transparent) this.mesh.renderOrder = 3;
    if (back) { this.meshB = new THREE.Mesh(this.geo, back); this.meshB.receiveShadow = true; }
    sys.game.scene.add(this.mesh); if (this.meshB) sys.game.scene.add(this.meshB);
    this.rebuild();
  }
  /** Springs from the current faces: edges, plus a bending spring across every shared edge. */
  rebuild() {
    const E = new Map(), key = (a, b) => (a < b ? a * 100000 + b : b * 100000 + a);
    for (const [a, b, c] of this.F) for (const [i, j, k] of [[a, b, c], [b, c, a], [c, a, b]]) { const q = key(i, j); if (!E.has(q)) E.set(q, { i, j, o: [] }); E.get(q).o.push(k); }
    const L = (i, j) => Math.hypot(this.R0[i][0] - this.R0[j][0], this.R0[i][1] - this.R0[j][1]);
    this.S = [...E.values()].map(({ i, j }) => ({ i, j, l: L(i, j) * (this.shrink ? this.shrink(i, j) : 1) }));
    this.B = [...E.values()].filter((e) => e.o.length === 2).map(({ o }) => ({ i: o[0], j: o[1], l: L(o[0], o[1]) * (this.shrink ? this.shrink(o[0], o[1]) * 0.8 : 1) }));
    const used = new Uint8Array(this.P.length); for (const f of this.F) for (const i of f) used[i] = 1; this.used = used;
    this.adj = this.P.map(() => []); this.F.forEach((f, k) => { for (const i of f) this.adj[i].push(k); });
    // separate pieces of paper after a rip: each keeps its own shape
    const root = this.P.map((_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }; for (const [a, b, c] of this.F) { root[find(a)] = find(b); root[find(b)] = find(c); } const G = new Map(); this.P.forEach((_, i) => { if (!used[i]) return; const r = find(i); if (!G.has(r)) G.set(r, []); G.get(r).push(i); });
    this.comp = [...G.values()].filter((l) => l.length > 3).map((l) => { let x = 0, y = 0; for (const i of l) { x += this.R0[i][0]; y += this.R0[i][1]; } x /= l.length; y /= l.length; let a = 0, b = 0, c = 0; const X = l.map((i) => this.R0[i][0] - x), Y = l.map((i) => this.R0[i][1] - y); l.forEach((_, k) => { a += X[k] * X[k]; b += X[k] * Y[k]; c += Y[k] * Y[k]; }); const d = a * c - b * b; const mx = a / l.length, my = c / l.length; let sx = 0, sy = 0; l.forEach((_, k) => { sx += (X[k] ** 2 - mx) ** 2; sy += (Y[k] ** 2 - my) ** 2; }); return { l, X, Y, ia: c / d, ib: -b / d, ic: a / d, ok: d > 1e-12, mx, my, sx, sy, rx: Math.max(...X.map(Math.abs)), ry: Math.max(...Y.map(Math.abs)) }; });
    const nV = this.P.length; this.pa = new THREE.BufferAttribute(new Float32Array(nV * 3), 3); this.pa.setUsage(THREE.DynamicDrawUsage); const ua = new Float32Array(nV * 2); for (let i = 0; i < nV; i++) { ua[i * 2] = this.uv[i][0]; ua[i * 2 + 1] = this.uv[i][1]; }
    this.geo.setAttribute('position', this.pa); this.geo.setAttribute('uv', new THREE.BufferAttribute(ua, 2)); this.geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nV * 3).fill(1), 3)); this.geo.deleteAttribute('normal'); this.geo.setIndex(this.F.flat()); this.upload();
  }
  upload() { const a = this.pa.array; for (let i = 0; i < this.P.length; i++) { const p = this.P[i]; a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.z; } this.pa.needsUpdate = true; this.geo.computeVertexNormals(); this.geo.computeBoundingSphere(); }
  /** Bring the whole sheet along with whatever carries it, without adding speed. */
  shiftAll(d, k) { for (let i = 0; i < this.P.length; i++) if (!this.pins.has(i)) { this.P[i].addScaledVector(d, k); this.O[i].addScaledVector(d, k); } }
  wake() { this.asleep = false; this.rest = 0; }
  /** Card stiffness: every piece is drawn back to its flat outline, allowed only a slight roll in one direction. */
  flatten(k) {
    for (const C of this.comp) {
      if (!C.ok) continue; const P = this.P; let { l, X, Y, ia, ib, ic, mx, my } = C; const n = l.length; let held = 0, ox = 0, oy = 0; if (this.pins.size) for (const i of l) if (this.pins.has(i)) held++;
      // fingers decide where the page points: held nodes count for far more than the loose ones
      const wt = (i) => (this.pins.has(i) ? 4000 : 1); let W = n; if (held) { let a = 0, b = 0, c = 0; W = 0; for (let j = 0; j < n; j++) { const w = wt(l[j]); W += w; ox += w * X[j]; oy += w * Y[j]; } ox /= W; oy /= W; X = X.map((v) => v - ox); Y = Y.map((v) => v - oy); for (let j = 0; j < n; j++) { const w = wt(l[j]); a += w * X[j] * X[j]; b += w * X[j] * Y[j]; c += w * Y[j] * Y[j]; } const d = a * c - b * b; if (!(d > 1e-12)) continue; ia = c / d; ib = -b / d; ic = a / d; mx = a / W; my = c / W; }
      let cx = 0, cy = 0, cz = 0; for (const i of l) { const w = held ? wt(i) : 1; cx += P[i].x * w; cy += P[i].y * w; cz += P[i].z * w; } cx /= W; cy /= W; cz /= W; let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
      for (let j = 0; j < n; j++) { const p = P[l[j]], w = held ? wt(l[j]) : 1, u = (X[j] * ia + Y[j] * ib) * w, v = (X[j] * ib + Y[j] * ic) * w, x = p.x - cx, y = p.y - cy, z = p.z - cz; ax += x * u; ay += y * u; az += z * u; bx += x * v; by += y * v; bz += z * v; }
      _a.set(ax, ay, az); _b.set(bx, by, bz); if (_a.lengthSq() < 0.02 || _b.lengthSq() < 0.02) continue; _a.normalize(); _b.normalize(); _c.addVectors(_a, _b); _d.subVectors(_a, _b); if (_c.lengthSq() < 1e-6 || _d.lengthSq() < 1e-6) continue; _c.normalize(); _d.normalize();
      const r = Math.SQRT1_2, ux = (_c.x + _d.x) * r, uy = (_c.y + _d.y) * r, uz = (_c.z + _d.z) * r, vx = (_c.x - _d.x) * r, vy = (_c.y - _d.y) * r, vz = (_c.z - _d.z) * r, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      let qa = 0, qb = 0; for (let j = 0; j < n; j++) { const p = P[l[j]], h = (p.x - cx) * nx + (p.y - cy) * ny + (p.z - cz) * nz; qa += h * (X[j] * X[j] - mx); qb += h * (Y[j] * Y[j] - my); }
      qa = C.sx > 1e-14 ? qa / C.sx : 0; qb = C.sy > 1e-14 ? qb / C.sy : 0; const sag = this.sys.hand && this.sys.hand.sheet === this ? 0.003 : this.K.sag, la = sag / (C.rx * C.rx), lb = sag / (C.ry * C.ry); qa = clamp(qa * 0.85, -la, la); qb = clamp(qb * 0.85, -lb, lb); if (Math.abs(qa) * C.rx * C.rx > Math.abs(qb) * C.ry * C.ry) qb = 0; else qa = 0;
      for (let j = 0; j < n; j++) { const i = l[j]; if (this.pins.has(i)) continue; const p = P[i], o = this.O[i], h = qa * (X[j] * X[j] - mx) + qb * (Y[j] * Y[j] - my), dx = (cx + ux * X[j] + vx * Y[j] + nx * h - p.x) * k, dy = (cy + uy * X[j] + vy * Y[j] + ny * h - p.y) * k, dz = (cz + uz * X[j] + vz * Y[j] + nz * h - p.z) * k; p.x += dx; p.y += dy; p.z += dz; o.x += dx * 0.9; o.y += dy * 0.9; o.z += dz * 0.9; }
    }
  }

  /**
   * Water: a dry page floats, drinks for a second or two, then goes limp and dark and sinks. Soaked
   * fibres barely hold together, so it sags in the hand and comes apart when it is moved about.
   */
  soak(dt) {
    const P = this.P, O = this.O; let n = 0, all = 0; const s0 = waterTop(P[0].x, P[0].z); for (let i = 0; i < P.length; i++) { if (!this.used[i]) continue; all++; const p = P[i]; if (p.y > s0 || !inCanal(p.x, p.z, -0.02)) continue; n++; const o = O[i], k = this.kind === 'cloth' ? 0.10 : 0.13; o.x += (p.x - o.x) * k; o.y += (p.y - o.y) * k; o.z += (p.z - o.z) * k; const lift = 9.81 * dt * dt * (this.wet > 0.85 ? 0.90 : 1.0 + Math.min(1.6, (s0 - p.y) * 60)); o.y -= lift; if (this.wet < 0.85) o.x -= Math.sin(p.z * 7 + this.age * 1.3) * 2e-5; }
    const f = all ? n / all : 0, was = this.wet || 0; if (!f && !was) return; if (f && !was) this.sys.game.map.splash(P[0].x, P[0].z, 0.12); this.wet = clamp(was + (f ? f * dt / 1.8 : -dt / 70), 0, 1); if (f) this.wake(); if (this.kind !== 'paper') { this.tint(); return; }
    const w = this.wet, B = KINDS.paper; if (w !== was) { if (!this.shrink) this.K = { ...this.K, stiff: B.stiff * (1 - w * 0.93), hold: B.hold * Math.max(0, 1 - w * 1.05), snap: B.snap - 0.13 * w, sag: B.sag + 0.05 * w }; this.tint(); if (w > 0.45 && !this.bled) { this.bled = true; this.bleed(); } }
    if (w > 0.8) { const hand = this.sys.hand && this.sys.hand.sheet === this, mv = this.speed || 0, risk = f ? 0.10 + mv * 5 : hand ? 0.22 + mv * 9 : this.pins.size ? 0.3 : 0.02; if ((this.pulp || 0) < 7 && Math.random() < risk * dt) { this.pulp = (this.pulp || 0) + 1; const u = this.F[Math.floor(Math.random() * this.F.length)]; if (u) { if (Math.random() < 0.5 || hand) this.ripThrough(u[0], rand(-1.5, 1.5)); else this.strike(u[0], _b.set(0, 0, 0), rand(0.012, 0.03), 0); } } }
  }
  /** Wet stock is darker, shinier and lets some light through. */
  tint() { const w = this.wet || 0, own = this.own(); for (const m of own) { m.color.copy(m.userData.dry).multiplyScalar(1 - 0.30 * w); m.roughness = m.userData.rough * (1 - 0.62 * w); } }
  own() { if (!this.mats) { const c = (m) => { const q = m.clone(); q.userData.dry = m.color.clone(); q.userData.rough = m.roughness; return q; }; if (this.ownTex) { this.material.userData.dry = this.material.color.clone(); this.material.userData.rough = this.material.roughness; } else { this.material = this.mesh.material = c(this.material); } this.mats = [this.material]; if (this.meshB) { this.meshB.material = c(this.meshB.material); this.mats.push(this.meshB.material); } } return this.mats; }
  /** Ink that is not waterproof runs. */
  bleed() { for (const cv of [this.canvas, this.canvasB]) { if (!cv) continue; const g = cv.getContext('2d'), k = cv.width / 210; g.save(); for (let p = 0; p < 3; p++) for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + p, r = k * (0.7 + p * 0.8); g.globalAlpha = 0.16; g.drawImage(cv, Math.cos(a) * r, Math.sin(a) * r + k * 0.4 * p); } g.restore(); } if (this.ownTex) this.ownTex.needsUpdate = true; if (this.texB) this.texB.needsUpdate = true; }

  step(dt, frame) {
    if (this.tray) {
      // still lying where the printer fed it out: slides, then waits to be taken
      const T = this.tray, b = T.prop.body; if (!b.isValid()) this.tray = null; else {
        const q = b.translation(), off = _d.set(q.x, q.y, q.z).distanceTo(T.at); if (this.pins.size ? this.center(_c).distanceTo(T.from) > 0.42 : off > 0.03 || T.taken) { this.tray = null; this.wake(); }
        else if (!this.pins.size) { if (T.left > 0) { const k = Math.min(dt, T.left); T.left -= dt; _d.copy(T.v).multiplyScalar(k); for (let i = 0; i < this.P.length; i++) { this.P[i].add(_d); this.O[i].copy(this.P[i]); } this.upload(); } this.age += dt; return; }
      }
    }
    this.age += dt; if (this.wet && this.asleep) { this.drip = (this.drip || 0) + dt; if (this.drip > 0.5) { this.drip = 0; this.soak(0.5); } } if (this.asleep && !this.pins.size) return;
    this.soak(dt); const K = this.K, P = this.P, O = this.O, g = 9.81 * dt * dt, W = this.sys, damp = 0.988;
    let moved = 0;
    // sheet normals for drag: a flat sheet planes, an edge-on one drops
    const nr = this.geo.attributes.normal, na = nr && nr.array;
    for (let i = 0; i < P.length; i++) {
      if (!this.used[i]) continue; const p = P[i], o = O[i]; if (this.pins.has(i)) continue;
      let vx = (p.x - o.x) * damp, vy = (p.y - o.y) * damp, vz = (p.z - o.z) * damp;
      if (na) { const nx = na[i * 3], ny = na[i * 3 + 1], nz = na[i * 3 + 2], d = vx * nx + vy * ny + vz * nz, k = Math.min(0.9, K.air * dt * (1 + Math.abs(d) / dt * 0.6)); vx -= nx * d * k; vy -= ny * d * k; vz -= nz * d * k; }
      const m = Math.hypot(vx, vy, vz); if (m > 0.35) { const s = 0.35 / m; vx *= s; vy *= s; vz *= s; }
      o.copy(p); p.x += vx; p.y += vy - g; p.z += vz; moved = Math.max(moved, m);
    }
    this.speed = moved; for (const [i, t] of this.pins) { O[i].copy(P[i]); P[i].copy(t); }
    let rip = null, worst = K.snap;
    for (let it = 0; it < K.iters; it++) {
      for (const s of this.S) { const a = P[s.i], b = P[s.j]; let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, wa = this.pins.has(s.i) ? 0 : 1, wb = this.pins.has(s.j) ? 0 : 1; if (!(wa + wb)) continue; if (it === K.iters - 1 && l / s.l > worst) { worst = l / s.l; rip = s; } const k = (l - s.l) / l / (wa + wb); dx *= k; dy *= k; dz *= k; if (wa) { a.x += dx; a.y += dy; a.z += dz; } if (wb) { b.x -= dx; b.y -= dy; b.z -= dz; } }
      for (const s of this.B) { const a = P[s.i], b = P[s.j]; let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; if (l >= s.l) continue; const wa = this.pins.has(s.i) ? 0 : 1, wb = this.pins.has(s.j) ? 0 : 1; if (!(wa + wb)) continue; const k = (l - s.l) / l / (wa + wb) * K.stiff; dx *= k; dy *= k; dz *= k; if (wa) { a.x += dx; a.y += dy; a.z += dz; } if (wb) { b.x -= dx; b.y -= dy; b.z -= dz; } }
    }
    if (K.hold && !this.shrink && this.comp) { const inHand = W.hand && W.hand.sheet === this; if (inHand) { this.flatten(0.8); this.flatten(0.8); } else this.flatten(K.hold); }
    // land on things
    if (!this.tray) for (let i = 0; i < P.length; i++) { if (!this.used[i] || this.pins.has(i)) continue; W.collide(P[i], O[i], K.thick, (i + frame) % 5 === 0); }
    // paper does not come apart from being carried about: it takes a steady pull between two fixed points
    this.strain = rip && this.pins.size > 1 && !(W.hand && W.hand.sheet === this) ? (this.strain || 0) + 1 : 0;
    if (this.strain > (this.wet > 0.7 ? 1 : 5) && this.age > 0.4) { this.splitAt(rip); this.strain = 3; }
    this.upload();
    if (moved < 0.0011 && !this.pins.size) { this.rest += dt; if (this.rest > 0.9) this.asleep = true; } else this.rest = 0;
  }
  /** Overstretched thread: open the net at that point, across the pull. */
  splitAt(s) {
    const n = this.pins.has(s.i) ? s.j : s.i, o = n === s.i ? s.j : s.i, dir = _a.copy(this.P[o]).sub(this.P[n]).normalize().clone(), side = [], rest = [];
    for (const k of this.adj[n]) { const f = this.F[k]; _b.set(0, 0, 0); for (const i of f) _b.add(this.P[i]); _b.multiplyScalar(1 / 3).sub(this.P[n]); (_b.dot(dir) > 0 ? side : rest).push(k); }
    if (!side.length || !rest.length) { if (!side.length) return; }
    if (side.length && rest.length) { this.dup(n, side); this.rebuild(); this.sys.ripSound(this.P[n], 0.35); }
  }
  dup(n, faces) { const m = this.P.length; this.P.push(this.P[n].clone()); this.O.push(this.O[n].clone()); this.uv.push(this.uv[n]); this.R0.push(this.R0[n]); for (const k of faces) this.F[k] = this.F[k].map((i) => (i === n ? m : i)); return m; }
  /** Tear right across through a node, along a wandering line, and pull the halves apart. */
  ripThrough(n, angle = rand(-0.5, 0.5)) {
    const [cx, cy] = this.R0[n], c = Math.cos(angle), s = Math.sin(angle), am = Math.min(this.w, this.h) * 0.06, ph = rand(0, 9);
    const f = (x, y) => (x - cx) * c + (y - cy) * s - am * (Math.sin((-(x - cx) * s + (y - cy) * c) * 60 + ph) * 0.6 + Math.sin((-(x - cx) * s + (y - cy) * c) * 143 + ph) * 0.4);
    const sideOf = this.F.map((t) => { let x = 0, y = 0; for (const i of t) { x += this.R0[i][0] / 3; y += this.R0[i][1] / 3; } return f(x, y) > 0; });
    const plus = new Map(); this.F.forEach((t, k) => { if (sideOf[k]) for (const i of t) { if (!plus.has(i)) plus.set(i, []); plus.get(i).push(k); } });
    const minus = new Set(); this.F.forEach((t, k) => { if (!sideOf[k]) for (const i of t) minus.add(i); }); let any = false;
    for (const [i, ks] of plus) if (minus.has(i)) { this.dup(i, ks); any = true; }
    if (!any) return false; this.torn = true;
    this.rebuild(); this.sys.ripSound(this.P[n], 1); this.wake();
    // the two halves are flicked apart
    const r = V().set(1, 0, 0).applyQuaternion(this.sys.game.camera.quaternion); this.F.forEach((t, k) => { for (const i of t) if (!this.pins.has(i)) this.O[i].addScaledVector(r, sideOf[k] ? -0.0035 : 0.0035); });
    return true;
  }
  /** Bullet or blow: knock a ragged hole and shove the sheet. */
  strike(n, dir, r, push, tear = true) {
    this.wake(); const c = this.P[n]; for (let i = 0; i < this.P.length; i++) if (!this.pins.has(i)) this.O[i].addScaledVector(dir, -push * Math.exp(-this.P[i].distanceToSquared(c) / 0.012) / 60);
    if (tear) { const [x, y] = this.R0[n], before = this.F.length; this.F = this.F.filter((t) => { let a = 0, b = 0; for (const i of t) { a += this.R0[i][0] / 3; b += this.R0[i][1] / 3; } return Math.hypot(a - x, b - y) > r; }); if (this.F.length !== before) { if (!this.F.length) return this.sys.remove(this); this.rebuild(); } }
    this.sys.ripSound(c, 0.5);
  }
  crumple() {
    const seed = rand(0, 50); this.shrink = (i, j) => { const [a, b] = this.R0[i], [c, d] = this.R0[j]; return 0.52 + 0.30 * Math.abs(Math.sin((a + c) * 37 + seed) * Math.cos((b + d) * 31 + seed)); };
    this.K = { ...this.K, stiff: 0.25, air: 1.2, hold: 0 }; const c = this.center(V()); for (let i = 0; i < this.P.length; i++) this.O[i].copy(this.P[i]).add(_a.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.012)).addScaledVector(_b.copy(this.P[i]).sub(c), 0.10); this.rebuild(); this.wake(); this.sys.ripSound(c, 0.6, 1400);
  }
  center(o) { o.set(0, 0, 0); let n = 0; for (let i = 0; i < this.P.length; i++) if (this.used[i]) { o.add(this.P[i]); n++; } return o.multiplyScalar(1 / Math.max(1, n)); }
  nearest(p) { let b = 0, bd = Infinity; for (let i = 0; i < this.P.length; i++) { if (!this.used[i]) continue; const d = this.P[i].distanceToSquared(p); if (d < bd) { bd = d; b = i; } } return b; }
  dispose() { this.mesh.removeFromParent(); if (this.meshB) this.meshB.removeFromParent(); this.geo.dispose(); if (this.ownTex) { this.ownTex.dispose(); this.material.dispose(); } else if (this.mats) this.material.dispose(); if (this.mats && this.meshB) this.meshB.material.dispose(); if (this.texB) this.texB.dispose(); }
}

export class SheetSystem {
  constructor(game) {
    this.game = game; this.list = []; this.max = game.isMobile ? 14 : 34; this.frame = 0;
    this.ray = new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); this.groups = igroups(GROUP.DEBRIS, GROUP.STATIC | GROUP.PROP);
    this.white = new THREE.MeshStandardMaterial({ color: '#f4f3ee', roughness: 0.92, side: THREE.BackSide });
    this.t = new THREE.Triangle();
  }
  add(o) { const s = new Sheet(this, o); this.list.push(s); while (this.list.length > this.max) { const v = this.list.find((q) => !q.pins.size && q.kind !== 'paper') || this.list[0]; this.remove(v); } return s; }
  remove(s) { const i = this.list.indexOf(s); if (i >= 0) { this.list.splice(i, 1); s.dispose(); } if (this.held && this.held.sheet === s) this.held = null; }
  clear() { for (const s of this.list.slice()) this.remove(s); }
  /** A printed page. canvas: the picture on its front. */
  paper(canvas, pos, quat, vel = null) {
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.FrontSide }), land = canvas.width > canvas.height, mob = this.game.isMobile;
    const s = this.add({ kind: 'paper', w: land ? 0.297 : 0.21, h: land ? 0.21 : 0.297, nx: land ? (mob ? 8 : 11) : (mob ? 6 : 8), ny: land ? (mob ? 6 : 8) : (mob ? 8 : 11), pos, quat, vel, front: m, back: this.white, name: 'Paper' }); s.ownTex = tex; s.canvas = canvas; return s;
  }
  /** A sheet of blank stock, lying where it was put. */
  spawn(kind, point, normal, yaw) {
    const q = new THREE.Quaternion().setFromAxisAngle(_a.set(0, 1, 0), yaw).multiply(_q.setFromAxisAngle(_b.set(1, 0, 0), -Math.PI / 2)), p = point.clone(); if (normal && Math.abs(normal.y) < 0.5) p.addScaledVector(normal, 0.18); p.y += normal && normal.y > 0.5 ? 0.02 : 0.05; const s = this.paper(stockPage(kind, this.game.isMobile ? 560 : 820), p, q); s.name = STOCK[kind][0]; return s;
  }
  film(key, pos, quat, w, h, vel) { const mat = dsMaterial(key.split('@')[0]).clone(); if (mat.transparent) mat.opacity = Math.max(mat.opacity, 0.34); return this.add({ kind: 'film', w, h, nx: 9, ny: 6, pos, quat, vel, front: mat, name: 'Film' }); }
  cloth(key, pos, quat, w, h, vel) { const k = key.split('@')[0], q = quat.clone().multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), -Math.PI / 2 + rand(-0.3, 0.3))), t = (assetSpec(k) || {}).tile || 1, s = this.add({ kind: 'cloth', w, h, nx: 8, ny: 7, pos, quat: q, vel, front: dsMaterial(k), name: 'Torn Cloth', torn: true }); s.uv = s.uv.map(([u, v]) => [u * w / t, v * h / t]); s.rebuild(); return s; }

  collide(p, o, th, probe) {
    const W = this.game.world, R = this.ray, dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l > 1e-6) {
      R.origin.x = o.x; R.origin.y = o.y; R.origin.z = o.z; R.dir.x = dx / l; R.dir.y = dy / l; R.dir.z = dz / l; const h = W.castRayAndGetNormal(R, l + th, true, undefined, this.groups);
      if (h) { const t = h.timeOfImpact ?? h.toi, n = h.normal; if (n.x || n.y || n.z) {
        const hx = o.x + R.dir.x * t, hy = o.y + R.dir.y * t, hz = o.z + R.dir.z * t, pen = (p.x - hx) * n.x + (p.y - hy) * n.y + (p.z - hz) * n.z; if (pen < th) { const k = th - pen; p.x += n.x * k; p.y += n.y * k; p.z += n.z * k; o.x += (p.x - o.x) * 0.6; o.z += (p.z - o.z) * 0.6; o.y += (p.y - o.y) * 0.6; }
        return; } probe = true; }
    }
    if (probe) { const q = W.projectPoint(p, false, undefined, this.groups); if (q && q.isInside) { const a = q.point, ex = a.x - p.x, ey = a.y - p.y, ez = a.z - p.z, e = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1; const k = (e + th) / e; if (e < 0.12) { p.x += ex * k; p.y += ey * k; p.z += ez * k; o.copy(p); } } }
  }
  update(dt) {
    this.frame++; dt = Math.min(dt, 1 / 40); if (dt <= 0) return; const h = 1 / 60; this.acc = Math.min(0.05, (this.acc || 0) + dt);
    while (this.acc >= h) { this.acc -= h; if (this.hand) this.carryHand(); for (const s of this.list.slice()) s.step(h, this.frame); }
    // anything asleep on a prop that starts moving wakes up now and then to check its footing
    if (this.frame % 40 === 0) for (const s of this.list) if (s.asleep) { const c = s.center(_c), q = this.game.world.projectPoint(c, true, undefined, this.groups); if (!q || _d.copy(q.point).distanceTo(c) > 0.03) s.wake(); }
  }
  /** Ray against every sheet: { sheet, node, t, point }. */
  pick(o, d, max) {
    const ray = new THREE.Ray(o, d); let best = null;
    for (const s of this.list) { if (!s.geo.boundingSphere || !ray.intersectsSphere(s.geo.boundingSphere)) continue; for (const [a, b, c] of s.F) { const h = ray.intersectTriangle(s.P[a], s.P[b], s.P[c], false, _a); if (!h) continue; const t = h.distanceTo(o); if (t < max && (!best || t < best.t)) best = { sheet: s, t, point: h.clone(), node: [a, b, c].sort((i, j) => s.P[i].distanceToSquared(h) - s.P[j].distanceToSquared(h))[0] }; } }
    return best;
  }
  grab(hit) { const s = hit.sheet; s.wake(); this.held = { sheet: s, node: hit.node, dist: hit.t }; return this.held; }
  carry(target) { const h = this.held; if (!h) return; const p = h.sheet.pins.get(h.node) || h.sheet.P[h.node].clone(), d = _a.copy(target).sub(p), l = d.length(), m = 0.16; if (l > m) d.multiplyScalar(m / l); p.add(d); h.sheet.pins.set(h.node, p); if (h.sheet.pins.size < 2) h.sheet.shiftAll(d, 0.8); h.sheet.wake(); }
  drop(keep = false) { const h = this.held; if (h && !keep) h.sheet.pins.delete(h.node); this.held = null; }
  /** Take a sheet in both hands: held up flat in front of the player, print facing them. */
  take(hit) {
    const s = hit.sheet; s.wake(); let L = [], R = [];
    if (!s.torn) { s.uv.forEach(([u, v], i) => { if (!s.used[i] || v < 0.08 || v > 0.48) return; if (u < 1 / s.nx + 0.01) L.push(i); else if (u > 0.99 - 1 / s.nx) R.push(i); }); }
    if (L.length < 2 || R.length < 2) { L = [hit.node]; R = []; const [x, y] = s.R0[hit.node], c = s.comp.find((q) => q.l.includes(hit.node)); if (c) L = c.l.slice().sort((i, j) => Math.hypot(s.R0[i][0] - x, s.R0[i][1] - y) - Math.hypot(s.R0[j][0] - x, s.R0[j][1] - y)).slice(0, 3); }
    this.hand = { sheet: s, L, R, x: L.concat(R).map((i) => s.R0[i].slice()) }; if (!R.length) { const [cx, cy] = s.R0[hit.node], [mx, my] = [0, 1].map((k) => { const c = s.comp.find((q) => q.l.includes(hit.node)); return c ? c.l.reduce((a, i) => a + s.R0[i][k], 0) / c.l.length : cx; }); void cy; this.hand.x = L.map((i) => [s.R0[i][0] - mx, s.R0[i][1] - my]); }
    if (s.tray) { s.tray.taken = true; } this.ripSound(s.P[L[0]], 0.12, 3400);
  }
  letGo(quiet) { const h = this.hand; if (!h) return; this.hand = null; for (const i of h.L.concat(h.R)) h.sheet.pins.delete(i); h.sheet.wake(); if (!quiet && h.sheet.P[h.L[0]]) this.ripSound(h.sheet.P[h.L[0]], 0.08, 3600); }
  /** First pull tears it down the middle, one half in each hand; the next lets both fall. */
  tearHeld() {
    const h = this.hand, s = h.sheet; if (!h.R.length || h.ripped) { if (!h.R.length) s.ripThrough(s.nearest(s.center(V()))); this.letGo(true); return; }
    let m = 0, b = Infinity; for (let i = 0; i < s.P.length; i++) { if (!s.used[i]) continue; const d = Math.hypot(s.uv[i][0] - 0.5, s.uv[i][1] - 0.5); if (d < b) { b = d; m = i; } } s.ripThrough(m, rand(-0.08, 0.08)); h.ripped = true;
  }
  /** Far enough away to see the whole page, near enough to read it. */
  carryHand() {
    const h = this.hand, s = h.sheet; if (!this.list.includes(s)) { this.hand = null; return; } const cam = this.game.camera, o = cam.getWorldPosition(V()), q = cam.quaternion, lead = V(), tan = Math.tan(cam.fov * Math.PI / 360), all = h.L.concat(h.R);
    const D = clamp(Math.max(s.h / (2 * tan * 0.74), s.w / (2 * tan * cam.aspect * 0.80)), 0.20, 0.62), up = D * tan * (this.game.isMobile ? 0.10 : 0.05);
    all.forEach((n, k) => { const side = k < h.L.length ? -1 : 1, [x, y] = h.x[k], e = h.ripped ? 0.045 * side : 0, a = h.ripped ? -0.10 * side : 0, c = Math.cos(a), i = Math.sin(a), t = _b.set(x * c - y * i + e, x * i + y * c + up, -D - y * 0.10).applyQuaternion(q).add(o), p = s.pins.get(n) || s.P[n].clone(), d = _a.copy(t).sub(p), l = d.length(); if (l > 0.09) d.multiplyScalar(Math.max(0.09, l * 0.2) / l); p.add(d); s.pins.set(n, p); lead.addScaledVector(d, 1 / all.length); });
    s.shiftAll(lead, 0.95); s.wake();
  }
  unpin(s) { if (!s.pins.size) return false; s.pins.clear(); s.wake(); return true; }
  ripSound(p, v, f = 2600) { const A = this.game.audio; if (!A.ready) return; const n = performance.now(); if (n - (this.st || 0) < 60) return; this.st = n; A.noiseHit(p, 'bandpass', f * rand(0.85, 1.2), 0.8, 0.5 * v, 0.24, { sweep: 1.5 }); for (let i = 0; i < 5; i++) A.noiseHit(p, 'highpass', rand(2600, 5200), 1.2, 0.16 * v, 0.02, { delay: i * 0.04 }); }
}
void clamp; void V;
