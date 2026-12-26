// What a blow leaves before anything comes off: shoe prints, scuffs, scratches, cracks that grow. And the cables that
// keep a torn-out part dangling from the machine it came out of.
import * as THREE from 'three';
import * as M from './meshops.js';
import { addMaterials, assetMaterial } from './assets.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rand = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const KINDS = ['mk_shoe', 'mk_rub', 'mk_scr', 'mk_crack1', 'mk_crack2', 'mk_crack3', 'mk_star', 'mk_split'];
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

/** The pictures the marks are printed from, drawn once. */
function picture(kind) {
  const c = document.createElement('canvas'), N = c.width = c.height = 256, g = c.getContext('2d'), R = seeded(kind.length * 977 + kind.charCodeAt(kind.length - 1) * 31), r = (a, b) => a + R() * (b - a);
  const speck = (n, a) => { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { g.globalAlpha = r(0.2, a); g.beginPath(); g.ellipse(r(0, N), r(0, N), r(1, 9), r(1, 5), r(0, 3), 0, 7); g.fill(); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; };
  if (kind === 'mk_shoe') {
    g.fillStyle = 'rgba(34,31,28,0.42)'; const sole = (y0, y1, w) => { for (let y = y0; y < y1; y += 15) { const k = (y - 24) / 208, hw = w(k); g.beginPath(); for (let i = 0; i <= 8; i++) { const x = -hw + hw * 2 * i / 8, z = y + Math.abs((i % 2) - 0.5) * 10; i ? g.lineTo(128 + x, z) : g.moveTo(128 + x, z); } for (let i = 8; i >= 0; i--) { const x = -hw + hw * 2 * i / 8, z = y + 8 + Math.abs((i % 2) - 0.5) * 10; g.lineTo(128 + x, z); } g.fill(); } };
    sole(24, 140, (k) => 44 * Math.sqrt(Math.max(0.05, 1 - ((k - 0.27) / 0.33) ** 2))); sole(172, 228, (k) => 35 * Math.sqrt(Math.max(0.05, 1 - ((k - 0.84) / 0.2) ** 2))); speck(420, 1);
  } else if (kind === 'mk_rub') {
    for (let i = 0; i < 90; i++) { const y = 128 + (R() + R() - 1) * 54, x = r(20, 120), L = r(30, 120) * (1 - Math.abs(y - 128) / 70); g.strokeStyle = R() < 0.5 ? `rgba(196,160,112,${r(0.12, 0.4)})` : `rgba(38,32,28,${r(0.12, 0.42)})`; g.lineWidth = r(0.6, 5); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + L / 2, y + r(-5, 5), Math.min(240, x + L), y + r(-5, 5)); g.stroke(); } speck(70, 0.8);
  } else if (kind === 'mk_scr') {
    for (let i = 0; i < 26; i++) { const y = 128 + (R() + R() - 1) * 40, x = r(16, 110), L = r(40, 130); g.strokeStyle = R() < 0.6 ? `rgba(236,238,240,${r(0.3, 0.9)})` : `rgba(20,20,22,${r(0.3, 0.8)})`; g.lineWidth = r(0.5, 2.4); g.beginPath(); g.moveTo(x, y); g.lineTo(Math.min(242, x + L), y + r(-12, 12)); g.stroke(); }
    const q = g.createRadialGradient(128, 128, 2, 128, 128, 34); q.addColorStop(0, 'rgba(235,236,238,0.65)'); q.addColorStop(1, 'rgba(235,236,238,0)'); g.fillStyle = q; g.fillRect(80, 80, 96, 96);
  } else {
    // cracks: they start where it was hit, wander, fork, and thin out
    const star = kind === 'mk_star', split = kind === 'mk_split', dark = star ? '240,246,248' : split ? '30,18,8' : '8,8,9', light = star ? '20,26,30' : split ? '238,208,150' : '250,250,250';
    const run = (x, y, a, w, L, d) => { let px = x, py = y; const pts = [[x, y]]; while (L > 0 && px > 3 && px < 253 && py > 3 && py < 253) { const s = r(5, 13); a += split ? r(-0.12, 0.12) : r(-0.38, 0.38); px += Math.cos(a) * s; py += Math.sin(a) * s; pts.push([px, py]); L -= s; if (d < 3 && R() < (split ? 0.05 : 0.16)) run(px, py, a + (R() < 0.5 ? -1 : 1) * (split ? r(0.1, 0.25) : r(0.5, 1.1)), w * 0.6, L * r(0.35, 0.8), d + 1); }
      for (const [off, col, k] of [[1.3, light, 0.45], [0, dark, 0.95]]) for (let i = 1; i < pts.length; i++) { const t = 1 - i / pts.length; g.strokeStyle = `rgba(${col},${k * (0.35 + 0.65 * t)})`; g.lineWidth = Math.max(0.5, w * (0.25 + 0.75 * t)) + (off ? 0.6 : 0); g.beginPath(); g.moveTo(pts[i - 1][0] + off, pts[i - 1][1] + off); g.lineTo(pts[i][0] + off, pts[i][1] + off); g.stroke(); } };
    if (split) for (let i = 0; i < 7; i++) { const y = 128 + r(-46, 46); run(128, y, r(-0.06, 0.06), r(1.5, 3.4), r(50, 124), 1); run(128, y, Math.PI + r(-0.06, 0.06), r(1.5, 3.4), r(50, 124), 1); }
    else { const n = star ? 13 : 5 + (kind === 'mk_crack2' ? 2 : kind === 'mk_crack3' ? 1 : 0), a0 = r(0, 6); for (let i = 0; i < n; i++) run(128, 128, a0 + i / n * 6.283 + r(-0.3, 0.3), star ? 1.6 : 3.4, r(60, 126), 0);
      if (star) for (const q of [14, 30, 52]) { g.strokeStyle = `rgba(${dark},0.6)`; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 16; i++) { const a = i / 16 * 6.283, k = q + r(-4, 4); g.lineTo(128 + Math.cos(a) * k, 128 + Math.sin(a) * k); } g.stroke(); }
      const q = g.createRadialGradient(128, 128, 1, 128, 128, star ? 20 : 26); q.addColorStop(0, star ? 'rgba(255,255,255,0.8)' : 'rgba(228,228,226,0.55)'); q.addColorStop(1, 'rgba(228,228,226,0)'); g.fillStyle = q; g.fillRect(90, 90, 76, 76); }
  }
  // fade to nothing before the edge of the sheet
  g.globalCompositeOperation = 'destination-in'; const f = g.createRadialGradient(128, 128, 88, 128, 128, 127); f.addColorStop(0, 'rgba(0,0,0,1)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let ready = false;
export function markMaterials() {
  if (ready) return true; const spec = {}; for (const k of KINDS) spec[k] = { tex: null, tint: 'ffffff', rough: 0.85, metal: 0, tile: 1, alpha: 1 }; addMaterials(spec); if (!assetMaterial('mk_shoe')) return false;
  for (const k of KINDS) { const m = assetMaterial(k); m.map = picture(k); m.color.set('#fff'); m.transparent = true; m.opacity = 1; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.needsUpdate = true; } return (ready = true);
}

/** A patch of the surface itself, printed with a mark. up: which way the top of the picture points. */
export function stamp(c, at, n, up, size, kind, mobile) {
  if (!markMaterials()) return null;
  const y = up.clone().addScaledVector(n, -up.dot(n)); if (y.lengthSq() < 1e-6) y.set(n.y, n.z, n.x).addScaledVector(n, -(n.y * n.x + n.z * n.y + n.x * n.z)); y.normalize(); const x = V().crossVectors(y, n), N = mobile ? 5 : 7, h = size / 2, d = n.clone().negate(), deep = Math.min(0.05, size * 0.35);
  const near = [], r2 = (h * 1.5) ** 2; for (const s of c.parts.values()) { const L = [], P = s.P; for (let t = 0; t < s.n / 3; t++) { const i = t * 9; let q = Infinity; for (let k = 0; k < 3; k++) { const a = P[i + k * 3] - at.x, b = P[i + k * 3 + 1] - at.y, e = P[i + k * 3 + 2] - at.z; q = Math.min(q, a * a + b * b + e * e); } const l = Math.max(Math.abs(P[i] - P[i + 3]) + Math.abs(P[i + 1] - P[i + 4]) + Math.abs(P[i + 2] - P[i + 5]), Math.abs(P[i] - P[i + 6]) + Math.abs(P[i + 1] - P[i + 7]) + Math.abs(P[i + 2] - P[i + 8])); if (q < r2 || q < l * l) L.push(t); } if (L.length) near.push(M.pickTris(s, L)); }
  if (!near.length) return null; const G = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / (N - 1), v = j / (N - 1), o = at.clone().addScaledVector(x, (u - 0.5) * size).addScaledVector(y, (v - 0.5) * size).addScaledVector(n, deep); let b = null; for (const s of near) { const q = M.rayHit(s, o, d, deep * 2, b); if (q) b = q; } G.push(b && b.n.dot(n) > 0.25 ? { p: o.addScaledVector(d, b.t - 0.0004), n: b.n, u, v, t: b.t } : null); }
  const B = new M.SoupBuilder(N * N * 6); let k = 0; const put = (a, b, e) => { if (!a || !b || !e || Math.max(a.t, b.t, e.t) - Math.min(a.t, b.t, e.t) > size * 0.22) return; for (const q of [a, b, e]) B.vert(q.p, q.n, 1, q.u, q.v); k++; };
  for (let j = 0; j + 1 < N; j++) for (let i = 0; i + 1 < N; i++) { const a = G[j * N + i], b = G[j * N + i + 1], e = G[(j + 1) * N + i + 1], f = G[(j + 1) * N + i]; put(a, b, e); put(a, e, f); }
  return k > 2 ? { key: kind, soup: B.done(), at: at.clone(), size } : null;
}
/** After a piece broke: every bit of print goes along with the bit of surface under it. */
export function deal(marks, made) {
  if (!marks || !marks.length || !made.length) return;
  for (const m of marks) { const lists = made.map(() => []), P = m.soup.P;
    for (let t = 0; t < m.soup.n / 3; t++) { const i = t * 9, p = V((P[i] + P[i + 3] + P[i + 6]) / 3, (P[i + 1] + P[i + 4] + P[i + 7]) / 3, (P[i + 2] + P[i + 5] + P[i + 8]) / 3); let b = -1, bd = 0.0009; made.forEach((c, j) => { if (p.x < c.lo[0] - 0.01 || p.x > c.hi[0] + 0.01 || p.y < c.lo[1] - 0.01 || p.y > c.hi[1] + 0.01 || p.z < c.lo[2] - 0.01 || p.z > c.hi[2] + 0.01) return; for (const s of c.parts.values()) { const q = M.closest(s, p); if (q.d * q.d < bd) { bd = q.d * q.d; b = j; } } }); if (b >= 0) lists[b].push(t); }
    lists.forEach((L, j) => { if (L.length) (made[j].marks ||= []).push({ key: m.key, soup: M.pickTris(m.soup, L), at: m.at, size: m.size, old: true }); }); }
}

const WIRES = ['#b3261e', '#1c1c1e', '#d8b021', '#2456a8', '#e8e6df', '#2c7a3c'];
/** Parts that hang by their cables. */
export class Cables {
  constructor(game) { this.g = game; this.list = []; this.mats = WIRES.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 })); }
  count(p) { let n = 0; for (const c of this.list) if (c.a === p) n++; return n; }
  /** a: the machine, b: the part, at: the place in a's model space, la and lb: ends in body space. */
  tie(a, b, la, lb, len) {
    const g = this.g, R = g.RAPIER; if (!a.body.isValid() || !b.body.isValid() || this.list.length > (g.isMobile ? 8 : 16)) return null;
    const j = g.world.createImpulseJoint(R.JointData.rope(len, { x: la.x, y: la.y, z: la.z }, { x: lb.x, y: lb.y, z: lb.z }), a.body, b.body, true), G = new THREE.Group(), n = 2 + (Math.random() * 2 | 0), wires = [];
    for (let i = 0; i < n; i++) { const S = 9, K = 5, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(S * K * 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(S * K * 3), 3)); const ix = []; for (let s = 0; s + 1 < S; s++) for (let k = 0; k < K; k++) { const q = s * K + k, w = s * K + (k + 1) % K; ix.push(q, w, q + K, w, w + K, q + K); } geo.setIndex(ix); const m = new THREE.Mesh(geo, this.mats[(Math.random() * this.mats.length) | 0]); m.frustumCulled = false; m.castShadow = true; G.add(m); wires.push({ m, S, K, o: V(rand(-1, 1), rand(-1, 1), rand(-1, 1)), slack: rand(1.02, 1.3) }); }
    g.scene.add(G); const c = { a, b, la: la.clone(), lb: lb.clone(), len, j, G, wires, hp: rand(60, 160), t0: g.simTime, jn: g.world.impulseJoints.getAll ? null : null }; this.list.push(c); b.tied = c; return c;
  }
  drop(c, snap) {
    const g = this.g, i = this.list.indexOf(c); if (i < 0) return; this.list.splice(i, 1); if (c.b.tied === c) c.b.tied = null; g.scene.remove(c.G); for (const w of c.wires) w.m.geometry.dispose();
    try { if (c.a.body.isValid() && c.b.body.isValid()) g.world.removeImpulseJoint(c.j, true); } catch (e) { void e; }
    if (snap && g.destruction) { const p = snap; g.destruction.sndT = 0; g.destruction.sound('snapplastic', p, 0.4); if (g.destruction.live(c.a)) g.destruction.electrics({ world: p, wn: V(0, 1, 0) }, 8); }
  }
  /** A blow on either end works at the cable. */
  jerk(p, E) { for (const c of this.list.slice()) if (c.a === p || c.b === p) { c.hp -= E * (c.b === p ? 0.7 : 0.25); if (c.hp <= 0) this.drop(c, this.end(c.b, c.lb)); } }
  end(p, l) { const t = p.body.translation(), r = p.body.rotation(); return l.clone().applyQuaternion(_q.set(r.x, r.y, r.z, r.w)).add(_v.set(t.x, t.y, t.z)); }
  update() {
    const g = this.g, live = g.map.props;
    for (const c of this.list.slice()) {
      if (!c.a.body.isValid() || !c.b.body.isValid() || (c.seen = ((c.seen || 0) + 1) % 20) === 1 && (!live.includes(c.a) || !live.includes(c.b))) { this.drop(c); continue; }
      const A = this.end(c.a, c.la), B = this.end(c.b, c.lb), d = A.distanceTo(B); if (d > c.len * 1.3 + 0.05) { this.drop(c, B); continue; }
      if (c.done && c.a.body.isSleeping() && c.b.body.isSleeping()) continue; c.done = true;
      for (const w of c.wires) { // each wire hangs in its own bow
        const L = c.len * w.slack, sag = Math.sqrt(Math.max(0, L * L - d * d)) * 0.55, P = w.m.geometry.attributes.position, Nn = w.m.geometry.attributes.normal, r = 0.0016; const o = w.o, off = 0.012; let prev = null; const pts = []; for (let s = 0; s < w.S; s++) { const t = s / (w.S - 1), k = 4 * t * (1 - t); pts.push(V(A.x + (B.x - A.x) * t + o.x * off * k * 2 + o.x * 0.004, A.y + (B.y - A.y) * t - sag * k * (0.8 + o.y * 0.2), A.z + (B.z - A.z) * t + o.z * off * k * 2 + o.z * 0.004)); }
        for (let s = 0; s < w.S; s++) { const T = _t.subVectors(pts[Math.min(w.S - 1, s + 1)], pts[Math.max(0, s - 1)]).normalize(); if (!prev) { prev = V(0, 0, 1); if (Math.abs(T.z) > 0.9) prev.set(1, 0, 0); } prev.addScaledVector(T, -prev.dot(T)).normalize(); const Q = _u.crossVectors(T, prev); for (let k = 0; k < w.K; k++) { const a = k / w.K * 6.283, x = Math.cos(a), y = Math.sin(a), i = s * w.K + k; Nn.setXYZ(i, prev.x * x + Q.x * y, prev.y * x + Q.y * y, prev.z * x + Q.z * y); P.setXYZ(i, pts[s].x + Nn.getX(i) * r, pts[s].y + Nn.getY(i) * r, pts[s].z + Nn.getZ(i) * r); } } P.needsUpdate = Nn.needsUpdate = true;
      }
    }
  }
  clear() { for (const c of this.list.slice()) this.drop(c); }
}
const _q = new THREE.Quaternion(), _v = V(), _t = V(), _u = V();
export { clamp };
