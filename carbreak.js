// carbreak.js - what happens to a car beyond folding: dents, scratches, cracked and burst windows, doors that swing or tear
// off, flat tyres, lights, steam, and everything the eye sees of it each frame.
import * as THREE from 'three';
import { SLOTS, sprinkle } from './glass.js';
import { GROUP, igroups, rand, clamp } from './map.js';
import { Car, HOLD, V, near, wrap, UP } from './cars.js';
import { CarSkin } from './carmodels.js';

const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _o = new THREE.Matrix4();
const rows = (m, o) => { const e = m.elements; o[0] = e[0]; o[1] = e[4]; o[2] = e[8]; o[3] = e[12]; o[4] = e[1]; o[5] = e[5]; o[6] = e[9]; o[7] = e[13]; o[8] = e[2]; o[9] = e[6]; o[10] = e[10]; o[11] = e[14]; return o; }, M12 = new Float32Array(12);

/** Scratches (red), scorch and holes (green) and the depth of small dents (blue), drawn on an unfolded car. */
export class Scuff {
  constructor(mob) { const c = this.c = document.createElement('canvas'); c.width = mob ? 768 : 1024; c.height = mob ? 768 : 1024; this.x = c.getContext('2d', { alpha: false }); this.x.fillStyle = '#000'; this.x.fillRect(0, 0, c.width, c.height); this.x.globalCompositeOperation = 'lighter'; this.x.lineCap = 'round'; this.t = new THREE.CanvasTexture(c); this.t.colorSpace = THREE.NoColorSpace; this.t.generateMipmaps = true; this.t.anisotropy = 2; this.dirty = true; this.age = 0; }
  flush(dt) { this.age += dt; if (this.dirty && this.age > 0.09) { this.dirty = false; this.age = 0; this.t.needsUpdate = true; } }
}
/** Where a point of the undamaged car lies on that sheet; n is the way it faces. Also: pixels per metre each way. */
function sheet(M, p, n, c) {
  const lo = M.lo, W = M.hi[0] - lo[0], H = M.hi[1] - lo[1], L = M.hi[2] - lo[2], qx = (p.x - lo[0]) / W, qy = (p.y - lo[1]) / H, qz = (p.z - lo[2]) / L, w = c.width, h = c.height; let u, v, a, b;
  if (Math.abs(n.x) > Math.max(Math.abs(n.y), Math.abs(n.z)) * 0.8) { u = n.x > 0 ? 1 - qz : qz; v = qy * 0.25 + (n.x > 0 ? 0.75 : 0.5); a = [0, 0, (n.x > 0 ? -1 : 1) * w / L]; b = [0, -h * 0.25 / H, 0]; } else if (Math.abs(n.y) > Math.abs(n.z)) { u = qz; v = qx * 0.25 + 0.25; a = [0, 0, w / L]; b = [-h * 0.25 / W, 0, 0]; } else { u = (n.z > 0 ? qx : 1 - qx) * 0.5 + (n.z > 0 ? 0 : 0.5); v = qy * 0.25; a = [(n.z > 0 ? 1 : -1) * w * 0.5 / W, 0, 0]; b = [0, -h * 0.25 / H, 0]; }
  return { x: clamp(u, 0.003, 0.997) * w, y: (1 - clamp(v, 0.002, 0.998)) * h, a, b, box: Math.abs(n.x) > Math.max(Math.abs(n.y), Math.abs(n.z)) * 0.8 ? [0, n.x > 0 ? 0 : h * 0.25, w, h * 0.25] : Math.abs(n.y) > Math.abs(n.z) ? [0, h * 0.5, w, h * 0.25] : [n.z > 0 ? 0 : w / 2, h * 0.75, w / 2, h * 0.25] };
}
/** Beat a small dent into the metal of some parts round a point: the vertices move and the sheet takes the shape. */
export function beat(skin, M, list, p, d, n, r, depth, sc) {
  const at = skin.dents(), A = at.array, P = M.at.position.array; let lo = 1e9, hi = -1; for (const q of list) { if (q.lo[0] > p.x + r || q.hi[0] < p.x - r || q.lo[1] > p.y + r || q.hi[1] < p.y - r || q.lo[2] > p.z + r || q.hi[2] < p.z - r) continue; for (const [s, k] of q.v) for (let i = s; i < s + k; i++) { const x = P[i * 3] - p.x, y = P[i * 3 + 1] - p.y, z = P[i * 3 + 2] - p.z, e = x * x + y * y + z * z; if (e > r * r) continue; const f = 1 - Math.sqrt(e) / r, g = f * f * (3 - 2 * f) * depth, o = i * 4; if (Math.hypot(A[o], A[o + 1], A[o + 2]) > 0.16) continue; A[o] += d.x * g; A[o + 1] += d.y * g; A[o + 2] += d.z * g; A[o + 3] = Math.min(0.5, A[o + 3] + g * 3); lo = Math.min(lo, i); hi = Math.max(hi, i); } }
  if (hi >= 0) { if (at.updateRanges && at.updateRanges.length < 12) at.addUpdateRange(lo * 4, (hi - lo + 1) * 4); at.needsUpdate = true; }
  if (sc) { const s = sheet(M, p, n, sc.c), x = sc.x, sx = Math.hypot(...s.a), sy = Math.hypot(...s.b), R = r * 0.9; x.save(); x.beginPath(); x.rect(...s.box); x.clip(); x.translate(s.x, s.y); x.scale(sx, sy); const b = Math.min(255, Math.round(depth / 0.05 * 200 + 25)), g = x.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, `rgb(0,0,${b})`); g.addColorStop(0.35, `rgb(0,0,${Math.round(b * 0.8)})`); g.addColorStop(0.75, `rgb(0,0,${Math.round(b * 0.2)})`); g.addColorStop(1, 'rgb(0,0,0)'); x.fillStyle = g; x.fillRect(-R, -R, R * 2, R * 2); x.restore(); sc.dirty = true; }
}
/** Lines of bare metal at p running along t (metres). */
export function scrape(M, sc, p, n, t, wide, k) {
  const s = sheet(M, p, n, sc.c), x = sc.x, tx = t.x * s.a[0] + t.y * s.a[1] + t.z * s.a[2], ty = t.x * s.b[0] + t.y * s.b[1] + t.z * s.b[2], L = Math.hypot(tx, ty); if (L < 1) return; const wx = -ty / L, wy = tx / L, ay = Math.hypot(...s.b), ax = Math.hypot(...s.a), pw = wide * Math.hypot(wx * ax, wy * ay); x.save(); x.beginPath(); x.rect(...s.box); x.clip();
  const m = 2 + Math.round(k * 5); for (let i = 0; i < m; i++) { const o = rand(-0.5, 0.5) * pw, a = rand(0, 0.35), b = rand(0.6, 1), c = Math.round(rand(60, 210) * Math.min(1, 0.4 + k)); x.strokeStyle = `rgb(${c},${Math.round(c * 0.25)},${Math.round(rand(0, 18) * k)})`; x.lineWidth = rand(0.5, 1.6 + k * 1.6); x.beginPath(); x.moveTo(s.x + wx * o + tx * a, s.y + wy * o + ty * a); x.lineTo(s.x + wx * o + tx * b + rand(-1, 1), s.y + wy * o + ty * b + rand(-1, 1)); x.stroke(); } x.restore(); sc.dirty = true;
}
function hole(M, sc, p, n, r) { const s = sheet(M, p, n, sc.c), x = sc.x; x.save(); x.translate(s.x, s.y); x.scale(Math.hypot(...s.a), Math.hypot(...s.b)); let g = x.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 2.6); g.addColorStop(0, 'rgb(230,0,90)'); g.addColorStop(1, 'rgb(0,0,0)'); x.fillStyle = g; x.fillRect(-r * 3, -r * 3, r * 6, r * 6); x.globalCompositeOperation = 'source-over'; x.fillStyle = 'rgb(0,255,140)'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); x.restore(); sc.dirty = true; }

/** Object.assign would run the getters once and keep their first answer; this copies them as getters. */
const mix = (o, d) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d));
mix(Car.prototype, {
  sheet() { if (!this.sc) { this.sc = new Scuff(this.g.isMobile); this.skin.U.uScuff.value = this.sc.t; this.skin.U.uHasScuff.value = 1; } return this.sc; },
  /** Something slides along the skin at feeler s; t is how it moves over the metal, in the car's own space. */
  scratch(s, t, k) { const P = this.S.pts, F = this.S.face[s]; if (F === 5) return; _a.set(P[s * 3], P[s * 3 + 1], P[s * 3 + 2]); _b.set(F === 2 ? 1 : F === 3 ? -1 : 0, F === 4 ? 1 : 0, F === 0 ? 1 : F === 1 ? -1 : 0); scrape(this.model, this.sheet(), _a, _b, t, 0.30, k); },

  /* ------ aimed blows ------ */
  /** The first triangle a line meets, on the undamaged car. */
  trace(o, d, max = 3, skip = null) {
    const M = this.model, P = M.at.position.array, S = M.at.aInfo.array; let best = null, bt = max; const ro = V(), rd = V();
    for (const p of M.list) {
      if (this.gone.has(p) || (skip && skip(p))) continue; let O = o, D = d; const dr = this.parts.get(p) || (p.meta && p.meta.on && this.parts.get(M.parts.get(p.meta.on))); const mf = this.flaps && /^mir/.test(p.name) ? this.mirrorOf(p) : null; if ((dr && dr.a > 0.03) || (mf && mf.f)) { const I = (mf ? this.flapMatrix(mf, _m) : _m.copy(this.doorMatrix(dr))).invert(); O = ro.copy(o).applyMatrix4(I); D = rd.copy(d).transformDirection(I); }
      let t0 = -1e9, t1 = 1e9, miss = false; for (let k = 0; k < 3; k++) { const a = O.getComponent(k), b = D.getComponent(k); if (Math.abs(b) < 1e-9) { if (a < p.lo[k] - 0.02 || a > p.hi[k] + 0.02) { miss = true; break; } continue; } let x = (p.lo[k] - 0.02 - a) / b, y = (p.hi[k] + 0.02 - a) / b; if (x > y) [x, y] = [y, x]; t0 = Math.max(t0, x); t1 = Math.min(t1, y); } if (miss || t1 < Math.max(0, t0) || t0 > bt) continue;
      for (const [key, A] of [['op', M.solid.array], ['gl', M.glass.array]]) { if (key === 'gl' && p.burst) continue; for (const [s, n] of p[key] || []) for (let i = s; i < s + n; i += 3) {
        const a = A[i] * 3, b = A[i + 1] * 3, c = A[i + 2] * 3, e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2], hx = D.y * e2z - D.z * e2y, hy = D.z * e2x - D.x * e2z, hz = D.x * e2y - D.y * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-10) continue; const f = 1 / det, sx = O.x - P[a], sy = O.y - P[a + 1], sz = O.z - P[a + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (D.x * qx + D.y * qy + D.z * qz); if (v < 0 || u + v > 1) continue; const t = f * (e2x * qx + e2y * qy + e2z * qz); if (t < 1e-4 || t >= bt) continue;
        bt = t; const l = Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x) || 1, nn = V((e1y * e2z - e1z * e2y) / l, (e1z * e2x - e1x * e2z) / l, (e1x * e2y - e1y * e2x) / l); if (nn.dot(D) > 0) nn.negate(); best = { p, t, glass: key === 'gl', slot: S[A[i] * 2], at: V(O.x + D.x * t, O.y + D.y * t, O.z + D.z * t), n: nn, d: V().copy(D) };
      } }
    } return best;
  },
  /** Struck by a hand tool, a bullet or something thrown. h as in Destruction.hit. */
  struck(h) {
    const X = this.g.destruction, o = this.local(h.point, V()), d = V().copy(h.dir).normalize().applyQuaternion(_q.copy(this.body.rotation()).invert()), bullet = h.joules || h.tool === 'bullet'; let E = h.joules ? 2.1 * Math.pow(h.joules, 0.53) : h.mass ? 0.5 * h.mass * h.speed * h.speed * 1.5 : h.energy; if (!(E > 0)) return null; this.wakeUp(); this.rest(o, o); o.addScaledVector(d, -0.35);
    let hit = this.trace(o, d, 2.2); if (!hit) { // glancing: take the nearest bit of skin instead
      const C = this.S.pts; let b = 0, bd = 1e9; for (let i = 0; i < C.length; i += 3) { const e = (C[i] - o.x) ** 2 + (C[i + 1] - o.y) ** 2 + (C[i + 2] - o.z) ** 2; if (e < bd) { bd = e; b = i; } } const c = V(C[b], C[b + 1], C[b + 2]); hit = this.trace(o, c.sub(o).normalize(), 2.5); if (!hit) return null; }
    const w = V().copy(h.point), wn = V().copy(hit.n).applyQuaternion(_q.copy(this.body.rotation())); if (bullet) { this.shot(hit, E, w, wn, o, d); return hit; }
    if (h.tool === 'blast') { this.blown(h.point, E / 900, 3); return hit; } this.blow(hit, E, h.tool || 'blunt', w, wn, h); return hit;
  },
  shot(hit, E, w, wn, o, d) {
    const X = this.g.destruction, M = this.model; let from = hit, k = E, n = 0; while (from && k > 12 && n++ < 4) { // straight on through sheet metal and glass
      const p = from.p; if (from.glass) { this.crackAt(from, rand(0.05, 0.11), Math.max(26, k * 0.5), w, true); k *= 0.92; } else if (/^wh/.test(p.name) && from.slot === 3) { this.flat(this.wheels.find((q) => q.part === p), w); k *= 0.6; } else {
        if (from.slot < 3 || from.slot === 23) { hole(M, this.sheet(), from.at, from.n, 0.006 + k * 1.2e-5); beat(this.skin, M, [p], from.at, d, from.n, 0.06, 0.006, null); } if ([6, 7, 8].includes(from.slot)) this.lampOut(p, w); if (p.name === 'engine' || p.name === 'radiator') this.ache(k * 0.18, w); if (/^(mir|plate|head|tail)/.test(p.name)) this.shotOff(p, k, w, d); k *= p.name === 'engine' ? 0 : 0.72; }
      const s = from.at.clone().addScaledVector(d, 0.03), nx = this.trace(s, d, 4); from = nx; } if (!hit.glass) { X.sparks(w, wn, 5); this.sys.snd.play('dent' + (Math.random() * 4 | 0), w, 0.5, rand(1.5, 1.9)); } else this.sys.snd.play('crack', w, 0.9, rand(0.95, 1.15));
  },
  /** Bullets take small things off: a mirror after a rifle round or two from a pistol, lamps and plates a little later. */
  shotOff(p, k, w, d) {
    if (this.gone.has(p)) return; const W = this.shotAt ||= new Map(), e = (W.get(p) || 0) + k, mir = /^mir/.test(p.name); W.set(p, e); const f = mir && this.mirrorOf ? this.mirrorOf(p) : null; if (f) { f.f = clamp(f.f + (d.z >= 0 ? 1 : -1) * k * 0.004, -1.35, 1.35); f.moved = true; } if (mir) { this.g.destruction.bits.burst('shard', 5, w.clone(), V(0, 0.8, 0), 1.6, 0.010, null, 0.08); this.sys.snd.play('glass1', w, 0.5, rand(1.3, 1.5)); }
    if (e > (mir ? 85 : 190)) this.detach(p, V().copy(d).applyQuaternion(_q.copy(this.body.rotation())).multiplyScalar(2.2).add(V(0, 0.9, 0)));
  },
  /** A hammer, a bat, a crowbar, an axe, or a crate: the panel dents, the paint goes, glass breaks. */
  blow(hit, E, tool, w, wn, h) {
    const X = this.g.destruction, M = this.model, S = this.sys.snd, heavy = clamp(E / 420, 0.15, 1.4), p = hit.p; this.aches = (this.aches || 0) + E;
    if (hit.glass) { this.crackAt(hit, 0.22 + heavy * 0.5, E, w); return; } if ([6, 7, 8].includes(hit.slot)) this.lampOut(p, w); if (/^wh/.test(p.name)) { if (tool === 'edge' && hit.slot === 3 && E > 120) this.flat(this.wheels.find((q) => q.part === p), w); else S.play(hit.slot === 3 ? 'thud0' : 'clank' + (Math.random() * 3 | 0), w, 0.5, hit.slot === 3 ? 0.7 : 1); return; }
    const r = clamp(0.10 + E * 0.00032, 0.10, 0.34), depth = clamp(E * 9.0e-5, 0.003, 0.055) * (hit.slot > 1 ? 0.6 : 1), near = M.list.filter((q) => !this.gone.has(q) && !/^(wh|seat|engine|axle|steer|dash)/.test(q.name) && !q.gl); beat(this.skin, M, near, hit.at, hit.d, hit.n, r, depth, this.sheet());
    if (tool === 'edge' || tool === 'claw' || h.sweep) { const t = h.sweep ? V().copy(h.sweep).applyQuaternion(_q.copy(this.body.rotation()).invert()) : V(rand(-1, 1), rand(-1, 1), rand(-1, 1)); t.addScaledVector(hit.n, -t.dot(hit.n)).normalize().multiplyScalar(tool === 'edge' ? 0.12 : 0.22); scrape(M, this.sc, hit.at, hit.n, t, tool === 'edge' ? 0.01 : 0.05, heavy); if (tool === 'edge' && E > 90) hole(M, this.sc, hit.at, hit.n, 0.012); } else if (E > 60) scrape(M, this.sc, hit.at, hit.n, _c.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.05), 0.05, 0.4);
    if (E > 160) { const q = _b.copy(hit.d), m = clamp((E - 160) * 6e-5, 0, 0.05); this.push(hit.at.x, hit.at.y, hit.at.z, q.x * m, q.y * m, q.z * m); this.relax(); this.follow(); this.wobble(w, m * 0.6); }
    S.play((heavy > 0.55 ? 'thud' : 'dent') + (Math.random() * 3 | 0), w, 0.45 + heavy * 0.5, rand(0.9, 1.2)); X.sparks(w, wn, 3 + heavy * 4); if (hit.slot === 0) X.bits.burst('scrap', 2 + heavy * 3, w, V().copy(wn).multiplyScalar(1.2), 1.2, 0.007, this.model.h.paint, 0.03); p.hurt = (p.hurt || 0); this.wear(p, E * (hit.slot > 1 ? 1.6 : 1), hit.d);
  },
  /** Parts remember how much they have been hit, and let go in the end. */
  wear(p, E, dir) {
    if (p.name === 'body' || p.name === 'roof' || p.name === 'frame') return; const W = this.worn ||= new Map(), e = (W.get(p) || 0) + E; W.set(p, e); const f = HOLD.find(([r]) => r.test(p.name)); if (!f) return; const lim = f[1][0] * (this.truck ? 14000 : 8600) * (/^mir/.test(p.name) ? 0.32 : /^plate|^(head|tail)/.test(p.name) ? 0.55 : 1), dr = this.parts.get(p); if (dr && !dr.broken && e > lim * 0.55) this.spring(dr); if (e > lim) this.detach(p, dir ? V().copy(dir).applyQuaternion(_q.copy(this.body.rotation())).multiplyScalar(2.4) : V());
  },
  lampOut(p, w) { if (this.gone.has(p) || p.out) return; this.outs ||= new Set(); if (this.outs.has(p)) return; this.outs.add(p); this.skin.glow(p.i, 0); this.sys.snd.play('glass1', w, 0.45, 1.5); this.g.destruction.bits.burst('shard', 7, w, V(0, 0.8, 0), 1.4, 0.012, null, 0.06); },
  flat(w, at) { if (!w || w.off || w.flat) return; w.flat = true; this.sys.snd.play('hiss', at, 0.9, 1); this.wakeUp(); },
  /** The engine takes harm. */
  ache(n, w) { if (this.dead) return; this.hp = Math.max(0, this.hp - n); if (w && n > 6) this.sys.snd.play('hiss', w, 0.6, 0.8); if (this.hp <= 0) { this.dead = true; this.on = false; if (this.sys.driving === this) this.g.ui.toast('The engine is dead'); } },

  /* ------ glass ------ */
  /** A windscreen is two panes glued to a film: it cracks further with every blow, sags, and only a hard one goes through.
   *  Every other window is hardened: one hard point and the whole pane is grains. */
  crackAt(hit, R, E, w, bullet = false) {
    const G = this.glass.find((q) => q.p === hit.p); if (!G || G.burst) return; if (!G.screen && E > 24) { this.shatter(G, w, hit); return; } G.n++; G.hp -= bullet ? E * 0.08 : E; const L = this.cracks, U = this.skin.U; let i = -1;
    // another blow on the same star makes that star grow
    if (!bullet) i = L.findIndex((c) => c && c.G === G && c.at.distanceTo(hit.at) < 0.11); const again = i >= 0; if (!again) { i = L.length < SLOTS ? L.length : L.findIndex((c) => c.G.burst && !c.G.screen); if (i < 0) i = L.reduce((m, c, k) => (c.R < L[m].R ? k : m), 0); }
    const n = hit.n.dot(this.facing(hit)) < 0 ? hit.n.clone().negate() : hit.n.clone(), size = clamp(R * 1.7, 0.10, 1.5); if (again) { const c = L[i]; c.sum += E; c.R = Math.min(c.S, Math.max(c.R, c.r) + size * 0.4); if (!bullet && c.sum > 420) this.gap(hit.at, 0.03 + Math.min(0.13, (c.sum - 420) * 1.6e-4), w, G); }
    else { const S = bullet ? size : Math.min(1.5, size * 1.8); L[i] = { i, G, at: hit.at.clone(), R: size, S, r: 0.012, sum: E }; U.uCrack.value[i].set(hit.at.x, hit.at.y, hit.at.z, 0.012); U.uCrackN.value[i].set(n.x, n.y, n.z, S); U.uPane.value[i] = G.p.i; U.uNC.value = Math.max(U.uNC.value, i + 1); if (bullet) this.gap(hit.at, 0.006, w, G); else if (E > 380) this.gap(hit.at, 0.02 + Math.min(0.09, (E - 380) * 1e-4), w, G); }
    if (!bullet) { const D = this.skin.dents(), A = D.array, P = this.model.at.position.array, r = 0.16 + Math.min(0.24, E * 3e-4), dp = -Math.min(0.030, E * 5e-5); for (const [s, k] of G.p.v) for (let v = s; v < s + k; v++) { const d = Math.hypot(P[v * 3] - hit.at.x, P[v * 3 + 1] - hit.at.y, P[v * 3 + 2] - hit.at.z); if (d > r) continue; const f = (1 - d / r) ** 2 * dp; A[v * 4] += n.x * f; A[v * 4 + 1] += n.y * f; A[v * 4 + 2] += n.z * f; } D.needsUpdate = true; }
    this.sys.snd.play('crack', w, clamp(0.35 + E / 260, 0.4, 0.95), rand(0.9, 1.15)); this.g.destruction.bits.burst('dice', bullet ? 5 : 3 + Math.min(14, E / 40 | 0), w, V(0, 0.3, 0), 0.9, 0.0045, null, 0.02);
    if (G.screen && G.hp < -1900) this.sheetOut(G, w);
  },
  /** A ragged gap in a pane. */
  gap(at, r, w, G) {
    const H = this.holes ||= [], U = this.skin.U; let h = H.find((q) => q.G === G && q.at.distanceTo(at) < Math.max(q.r, r) + 0.03); if (!h) { h = H.length < SLOTS ? { i: H.length } : H.filter((q) => !q.live).sort((a, b) => a.r - b.r)[0]; if (!h) return null; if (h.i === H.length) H.push(h); Object.assign(h, { G, at: at.clone(), r: 0, to: 0, v: 3, live: false }); } h.to = Math.max(h.to, r); if (r < 0.2) { h.r = h.to; U.uHole.value[h.i].set(h.at.x, h.at.y, h.at.z, h.r); if (w && r > 0.015) this.g.destruction.bits.burst('dice', 10, w, V(0, 0.3, 0), 1.2, 0.005, null, r * 0.6); } U.uPane.value[SLOTS + h.i] = G.p.i; U.uNH.value = Math.max(U.uNH.value, h.i + 1); return h;
  },
  /** The whole windscreen lets go of its frame in one limp sheet. */
  sheetOut(G, w) { if (G.burst || this.gone.has(G.p)) return; const f = this.detach(G.p, V(0, 1.2, 0)); if (f) { f.body.setLinearDamping(0.6); f.body.setAngularDamping(1.2); } this.grains(G, 40, 0.6); this.sys.snd.play('glass2', w || this.world(V(...G.p.c)), 0.8, rand(0.85, 1)); G.burst = true; },
  /** Grains let go somewhere on a pane; `only` can hold back those outside the front that is running. */
  grains(G, n, push = 0.5, only = null) {
    const o = Car.O, X = this.g.destruction, v = this.body.linvel(), dr = this.parts.get(G.p) || (G.p.meta && G.p.meta.on && this.parts.get(this.model.parts.get(G.p.meta.on))), m = dr && dr.a > 0.02 ? _m.copy(this.doorMatrix(dr)) : null, out = _c.set(G.p.c[0], 0, G.p.c[2] - this.S.mid).normalize().applyQuaternion(_q.copy(this.body.rotation())).multiplyScalar(push).clone();
    sprinkle(this.model.at.position.array, this.model.glass.array, G.p.gl, this.g.isMobile ? Math.ceil(n * 0.55) : n, (x, y, z) => { if (only && !only(x, y, z)) return; this.bend(x, y, z, o); const q = V(x + o[0], y + o[1], z + o[2]); if (m) q.applyMatrix4(m); this.world(q, q); X.bits.spawn('dice', q, V(v.x * 0.85 + out.x + rand(-0.35, 0.35), v.y * 0.6 + rand(-0.4, 0.35), v.z * 0.85 + out.z + rand(-0.35, 0.35)), 0.0066, null, rand(18, 34)); });
  },
  /** Which way a window faces: the way its own normals say. */
  facing(hit) { const p = hit.p, N = this.model.at.normal.array, P = this.model.at.position.array; let b = 0, bd = 1e9; for (const [s, k] of p.v) for (let i = s; i < s + k; i++) { const e = (P[i * 3] - hit.at.x) ** 2 + (P[i * 3 + 1] - hit.at.y) ** 2 + (P[i * 3 + 2] - hit.at.z) ** 2; if (e < bd) { bd = e; b = i; } } return _c.set(N[b * 3], N[b * 3 + 1], N[b * 3 + 2]); },
  /** Hardened glass: white with cracks in a blink, still standing, then it pours out from the blow; a fringe may stay in the seal. */
  shatter(G, w, hit = null) {
    if (G.burst || this.gone.has(G.p)) return; if (G.screen) { this.sheetOut(G, w); return; } G.burst = true; const p = G.p, at = hit ? hit.at.clone() : V(p.lo[0] + (p.hi[0] - p.lo[0]) * rand(0.2, 0.8), p.lo[1] + (p.hi[1] - p.lo[1]) * rand(0.2, 0.8), p.lo[2] + (p.hi[2] - p.lo[2]) * rand(0.2, 0.8)); this.skin.craze(p.i, 1);
    const h = this.gap(at, 9, null, G), far = Math.hypot(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1], p.hi[2] - p.lo[2]), S = this.sys.snd; (this.pour ||= []).push({ G, h, at, far, t: -rand(0.03, 0.14), stay: h && Math.random() < 0.3 ? far * rand(0.45, 0.6) : 9, n: clamp(far * far * 300, 50, 230) }); if (h) h.live = true; this.wakeUp();
    S.play('glass' + (Math.random() * 2 | 0), w || this.world(V(...p.c)), 0.9, rand(0.92, 1.12));
  },
  /** Panes that are pouring out right now. */
  pours(dt) {
    const L = this.pour; if (!L || !L.length) return; const U = this.skin.U; for (let i = L.length - 1; i >= 0; i--) {
      const s = L[i], was = Math.max(0, s.r || 0); s.t += dt; if (s.t < 0) continue; if (this.gone.has(s.G.p)) { if (s.h) s.h.live = false; L.splice(i, 1); continue; } s.r = Math.min(s.stay, was + dt * (1.7 + s.t * 7)); const r = s.r, c = s.at; if (s.h) { s.h.r = r; U.uHole.value[s.h.i].set(c.x, c.y, c.z, r); }
      const f = Math.min(1, r / s.far) - Math.min(1, was / s.far); this.grains(s.G, Math.ceil(s.n * f * 2.2), 0.35, (x, y, z) => { const d = Math.hypot(x - c.x, y - c.y, z - c.z); return d >= was && d < r; }); if (r >= s.far) { this.lose(s.G.p); if (s.h) { s.h.live = false; s.h.r = 0; U.uHole.value[s.h.i].w = 0; s.h.at.set(99, 99, 99); } L.splice(i, 1); } else if (r >= s.stay) { if (s.h) s.h.live = false; L.splice(i, 1); }
    }
  },

  /* ------ doors and loose parts ------ */
  doorMatrix(d) {
    const e = d.p.meta, o = Car.O5; if (e.lift) { const h = d.p.hi[1], k = 1 - 0.93 * d.a; return (d.m ||= new THREE.Matrix4()).makeTranslation(0, h * (1 - k), 0).multiply(_n.makeScale(1, k, 1)); } this.bend(e.p[0], e.p[1], e.p[2], o); const x = e.p[0] + o[0], y = e.p[1] + o[1], z = e.p[2] + o[2], m = d.m ||= new THREE.Matrix4(); if (d.glide) { const A = clamp(d.a, 0, 1), s = e.p[0] > 0 ? 1 : -1, k = clamp((A - 0.14) / 0.86, 0, 1), w = d.p.hi[2] - d.p.lo[2] + 0.07; m.makeTranslation(s * (0.17 * Math.sin(Math.min(1, A / 0.3) * 1.5708) + 0.1 * Math.sin(k * 3.1416)), 0.05 * Math.min(1, A * 5), Math.sign(e.p[2] - d.p.c[2]) * w * k * k * (3 - 2 * k)); } else if (d.slide) { const s = e.p[0] > 0 ? 1 : -1; m.makeTranslation(s * 0.11 * Math.min(1, d.a * 6), 0, -(e.run || 0.8) * Math.max(0, d.a - 0.08) / 0.92); } else m.makeTranslation(x, y, z).multiply(_n.makeRotationAxis(_a.set(...e.a), d.max * d.a)).multiply(_o.makeTranslation(-x, -y, -z)); if (d.base) { const b = this.parts.get(d.base); if (b) m.premultiply(this.doorMatrix(b)); } return m;
  },
  swingDoor(d) { if (d.tip) { this.tipTo = this.tipTo > 0.5 ? 0 : 1; d.want = this.tipTo; return; } d.want = d.want > 0.5 ? 0 : 1; if (d.want && d.broken) d.v += 1.5; if (d.want) this.sys.snd.play('door1', this.world(V(...d.p.c)), 0.8, rand(0.95, 1.05)); d.latch = d.want < 0.5; this.wakeUp(); },
  /** The latch gives: from now on the door swings with every move of the car. */
  spring(d) { if (d.broken || this.gone.has(d.p)) return; d.broken = true; d.v += rand(0.4, 1.6); this.sys.snd.play('clank' + (Math.random() * 3 | 0), this.world(V(...d.p.c)), 0.6, 0.9); },
  /** What somebody standing at point l (the car's own space) would reach for. */
  touch(l) {
    if (this.prop.heldBy) return null; const p = this.rest(l, V()); let best = null, bd = 0.42; for (const d of this.doors) { if (this.gone.has(d.p)) continue; let q = p; if (d.a > 0.05) q = _b.copy(l).applyMatrix4(_m.copy(this.doorMatrix(d)).invert()); const e = d.p, dx = Math.max(e.lo[0] - q.x, 0, q.x - e.hi[0]), dy = Math.max(e.lo[1] - q.y, 0, q.y - e.hi[1]), dz = Math.max(e.lo[2] - q.z, 0, q.z - e.hi[2]); let D = Math.hypot(dx, dy, dz); if (d.tip) D += 0.2; if (e === this.driverDoor) D -= 0.04; if (D < bd) { bd = D; best = d; } }
    if (best && best.p !== this.driverDoor) return { d: best }; if (this.dead && this.junk) return best ? { d: best } : null; if (best || (Math.abs(p.z - this.eye.z) < 1.0 && Math.sign(p.x) === Math.sign(this.eye.x))) return { drive: true }; return null;
  },
  lose(p) { this.gone.add(p); this.skin.hide(p.i); },
  /** Tear a part off: it becomes a thing of its own, bent and scratched as it was. */
  detach(p, kick = V()) {
    if (this.foreign) return null;
    if (/^(hood|hatch)/.test(p.name) && kick.y < 1) kick = V(kick.x, Math.abs(kick.y) + 2.2, kick.z);
    if (this.gone.has(p) || !this.body.isValid() || p.name === 'body') return null; const M = this.model, wheel = this.wheels.find((w) => w.part === p), dr = this.parts.get(p), set = [p, ...(this.kids.get(p) || []).filter((q) => !this.gone.has(q))], P = M.at.position.array, O = Car.O, m = _m.identity(); if (dr) m.copy(this.doorMatrix(dr)); else if (p.meta && p.meta.on) { const b = this.parts.get(M.parts.get(p.meta.on)); if (b && !this.gone.has(b.p)) m.copy(this.doorMatrix(b)); } if (/^mir/.test(p.name)) { const f = this.mirrorOf(p); if (f) this.flapMatrix(f, m); } if (wheel) m.copy(this.wheelMatrix(wheel));
    const pts = [], lo = V(9, 9, 9), hi = V(-9, -9, -9); let tot = 0; for (const q of set) for (const [, k] of q.v) tot += k; const every = Math.max(1, Math.floor(tot / 60)); let c = 0; const q3 = V(); for (const q of set) for (const [s, k] of q.v) for (let i = s; i < s + k; i++) { if (c++ % every) continue; q3.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); if (!wheel) { this.bend(q3.x, q3.y, q3.z, O); q3.x += O[0]; q3.y += O[1]; q3.z += O[2]; } q3.applyMatrix4(m); lo.min(q3); hi.max(q3); pts.push(q3.x, q3.y, q3.z); }
    if (pts.length < 12) return null; const ce = lo.clone().add(hi).multiplyScalar(0.5), size = hi.clone().sub(lo), R = this.g.RAPIER, X = this.g.destruction; let desc; if (wheel) desc = R.ColliderDesc.cylinder(wheel.w / 2, wheel.r * 0.99).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }); else { const f = new Float32Array(pts.length); for (let i = 0; i < pts.length; i++) f[i] = pts[i] - ce.getComponent(i % 3) + rand(-0.004, 0.004); try { desc = R.ColliderDesc.convexHull(f); } catch { desc = null; } desc ||= R.ColliderDesc.cuboid(Math.max(0.01, size.x / 2), Math.max(0.01, size.y / 2), Math.max(0.01, size.z / 2)); }
    const sk = new CarSkin(M, { parts: set, from: this.skin }), kg = (wheel ? 17 * (wheel.r / 0.3) ** 3 : (HOLD.find(([r]) => r.test(p.name)) || [0, [0, 8]])[1][1] * (this.truck && !/^mir|^plate/.test(p.name) ? 2 : 1)), t = this.body.translation(), q = _q.copy(this.body.rotation()).clone(), pos = ce.clone().applyQuaternion(q).add(t), lv = this.body.linvel(), av = this.body.angvel(), r = pos.clone().sub(t), lin = V(lv.x, lv.y, lv.z).add(V(av.x, av.y, av.z).cross(r)).add(kick);
    if (wheel) { const mm = rows(m, M12); sk.setPart(p.i, mm); } const f = this.g.map.addFragment({ from: this.prop, descs: [desc], mass: kg, phys: wheel ? 'rubber' : 'metal', pos, quat: q, lin, ang: V(av.x + rand(-2, 2), av.y + rand(-2, 2), av.z + rand(-2, 2)).add(wheel ? V(wheel.om, 0, 0).applyQuaternion(q) : V()), size });
    sk.solid.position.copy(ce).negate(); sk.glass.position.copy(sk.solid.position); f.group.add(sk.solid, sk.glass); f.ownGeo = true; f.name = `${this.def.name} ${wheel ? 'wheel' : dr ? dr.title : p.name.replace(/[LR\d]+$/, '')}`; f.diag = size.length(); f.fragBorn = this.g.simTime; f.tornFrom = this.prop; this.sys.torn.push([f, this.g.simTime + 0.9]); f.carBit = new Bit(this, f, sk, set, ce, m.clone()); f.onRemove = () => { sk.solid.removeFromParent(); sk.glass.removeFromParent(); sk.dispose(); };
    for (const x of set) { this.lose(x); const g = this.glass.find((y) => y.p === x); if (g) g.burst = true; } if (wheel) { wheel.off = true; wheel.on = false; this.weigh(); } if (kg > 6) this.sys.snd.play('clank' + (Math.random() * 3 | 0), pos, 0.8, rand(0.7, 0.95)); X.sparks(pos, UP, 6); this.wakeUp(); return f;
  },
  /** After folding: which latches, mounts, lamps and panes can no longer hold? */
  check(all = false) {
    const M = this.model, o = Car.O, o2 = Car.O2; let budget = all ? 99 : 3; for (const G of this.glass) { if (G.burst || this.gone.has(G.p)) continue; const p = G.p, k = this.strain(p); if (G.screen ? k > 0.55 : k > 0.17) { this.shatter(G); if (--budget < 0) return; } else if (G.screen && (k > 0.05 || this.jolted > 0.3) && G.n < 5 * Math.min(1, k * 4)) { const q = p.v[0], i = q[0] + Math.floor(Math.random() * q[1]), P = M.at.position.array, N = M.at.normal.array; this.jolted = 0; this.crackAt({ p, at: V(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), n: V(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) }, 0.3 + k, 10, this.world(V(...p.c))); } }
    for (const p of M.list) { if (this.gone.has(p)) continue; const c = p.c; if (/^(head|tail|light|beacon|spots)/.test(p.name) && this.hurtAt(...c) > 0.30) this.lampOut(p, this.world(V(...c))); if (p.name === 'engine' || p.name === 'radiator') { const k = this.hurtAt(...c), was = p.name === 'engine' ? this.eh || 0 : this.rh || 0; if (k > was + 0.05) { this.ache((k - was) * (p.name === 'engine' ? 70 : 32), this.world(V(...c))); if (p.name === 'engine') this.eh = k; else this.rh = k; } continue; }
      const f = HOLD.find(([r]) => r.test(p.name)); if (!f || (this.pressed && !/^(bumper|mir|head|tail|grille|plate)/.test(p.name))) continue; const d = this.parts.get(p); this.bend(c[0], c[1], c[2], o); let off = Math.hypot(o[0], o[1], o[2]); if (d) { const e = p.meta.p; this.bend(e[0], e[1], e[2], o2); off = Math.hypot(o[0] - o2[0], o[1] - o2[1], o[2] - o2[2]); } const lim = f[1][0] * (this.truck ? 1.5 : 1); if (d && !d.broken && off > lim * 0.40) this.spring(d); const key = p.lim ||= rand(0.85, 1.25); if (off > lim * key) { const k = V(o[0], o[1] + 0.4, o[2]).applyQuaternion(_q.copy(this.body.rotation())).normalize().multiplyScalar(-rand(0.4, 1.8)); this.detach(p, k); if (--budget < 0) return; } }
    for (const w of this.wheels) if (w.loose && !w.off) { this.detach(w.part, V(0, 0.6, 0).add(V(w.s * 1.2, 0, 0).applyQuaternion(_q.copy(this.body.rotation())))); if (--budget < 0) return; }
  },
  /** How badly the cage round a pane is twisted: the spread of its corners. */
  strain(p) { const o = Car.O, L = p.lo, H = p.hi; let a = [9, 9, 9], b = [-9, -9, -9]; for (let i = 0; i < 8; i++) { this.bend(i & 1 ? H[0] : L[0], i & 2 ? H[1] : L[1], i & 4 ? H[2] : L[2], o); for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], o[k]); b[k] = Math.max(b[k], o[k]); } } return Math.max(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + 0.25 * Math.hypot(a[0], a[1], a[2]) * 0; },
  /** Claws and shears pull off whatever they have got hold of. */
  tear(point, o = {}) {
    const l = this.rest(this.local(point, V()), V()), r = o.r || 1, L = []; for (const p of this.model.list) { if (this.gone.has(p) || p.name === 'body' || p.name === 'frame' || p.gl && /^g/.test(p.name)) continue; const d = Math.hypot(...[0, 1, 2].map((k) => Math.max(p.lo[k] - l.getComponent(k), 0, l.getComponent(k) - p.hi[k]))); if (d < r) L.push([d + (/^(roof|engine|axle|seat|dash)/.test(p.name) ? 0.5 : 0), p]); } L.sort((a, b) => a[0] - b[0]); const out = [], k = o.dir ? V().copy(o.dir).normalize().multiplyScalar((o.push || 0.5) * 0.8) : V(); for (const [, p] of L.slice(0, o.n || 1)) { const f = this.detach(p, k); if (f) out.push(f); } this.press(point, V(rand(-0.3, 0.3), -1, rand(-0.3, 0.3)), 0.08, r); return out;
  },
  /** An explosion nearby. */
  blown(pos, power, radius) {
    const t = this.body.translation(), c = _a.set(t.x, t.y + this.S.H / 2, t.z), d = Math.max(0.3, V().copy(c).sub(pos).length() - this.S.W * 0.6); if (d > radius) return; const k = (1 - d / radius) * Math.min(1.6, power), dir = V().copy(c).sub(pos).normalize(), at = V().copy(pos).addScaledVector(dir, d * 0.9), l = this.local(pos, V()); this.press(at, dir, 0.32 * k, 1.5); for (const G of this.glass) if (Math.random() < k * 1.4) this.shatter(G); for (const p of this.model.list) { const f = HOLD.find(([r]) => r.test(p.name)); if (!f || this.gone.has(p)) continue; const e = V(...p.c).sub(l), q = e.length(); if (q < 1.3 * k + 0.4 && Math.random() < k * 0.75) this.detach(p, e.normalize().applyQuaternion(_q.copy(this.body.rotation())).multiplyScalar(4 + 5 * k).add(V(0, 3 * k, 0))); } if (l.distanceTo(V(...this.engineAt)) < 2.2) this.ache(60 * k); const J = this.mass * 2.2 * k; this.body.applyImpulseAtPoint({ x: dir.x * J, y: Math.abs(dir.y) * J + J * 0.6, z: dir.z * J }, at, true);
  },
  /** A car that has stood in a scrapyard for years. */
  age(seed) {
    let s = seed * 7919 % 2147483647 || 1; const R = () => (s = s * 16807 % 2147483647) / 2147483647, S = this.S, P = S.pts; for (let i = 0; i < 3 + R() * 4; i++) { const b = Math.floor(R() * S.n), F = S.face[b], m = 0.06 + R() * 0.22; if (F === 5) continue; const f = [[0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0], [0, -1, 0]][F]; for (let k = 0; k < S.n; k++) { const x = Math.hypot(P[k * 3] - P[b * 3], P[k * 3 + 1] - P[b * 3 + 1], P[k * 3 + 2] - P[b * 3 + 2]); if (x < 0.9 && S.face[k] === F) this.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], f[0] * m * (1 - x / 0.9), f[1] * m * (1 - x / 0.9), f[2] * m * (1 - x / 0.9)); } }
    this.relax(4); this.follow(); this.rebuild(); for (const p of this.model.list) if (!this.gone.has(p) && ((/^(mir|bumper|hood|hatch|head|tail|grille|plate|wiper|spoiler)/.test(p.name) && R() < 0.34) || (/^d[FR]/.test(p.name) && R() < 0.12))) { this.lose(p); for (const q of this.kids.get(p) || []) this.lose(q); } for (const G of this.glass) if (R() < 0.45) { G.burst = true; this.lose(G.p); } for (const w of this.wheels) { if (R() < 0.22) { w.off = true; this.lose(w.part); } else if (R() < 0.4) w.flat = true; } for (const d of this.doors) if (R() < 0.3) { d.broken = true; d.a = R() * 0.5; } this.folded = 0; this.checked = 0; this.weigh();
  },
  /** Nothing of the car may stand above height y: the press comes down and the body folds under it. */
  under(y, floor = -1e9) {
    this.load(0); const R = this.R, lo = this.model.lo, [a, b] = this.dim, C = this.cell, N = this.nn, P = this.P, at = (i, o) => R[3] * (lo[0] + (i % a) * C[0] + P[o]) + R[4] * (lo[1] + (Math.floor(i / a) % b) * C[1] + P[o + 1]) + R[5] * (lo[2] + Math.floor(i / a / b) * C[2] + P[o + 2]) + this.ty;
    if (!this.slab || this.g.simTime > this.flatT) { let top = -1e9; const h0 = new Float32Array(N); for (let i = 0; i < N; i++) { h0[i] = at(i, i * 3); top = Math.max(top, h0[i]); } if (top <= y) return 0; this.pressed = true; /* squeezed between plates nothing big can fall off: it is pinned, and folded in for good */ const t = this.body.translation(), q = this.body.rotation(); this.slab = { h0, top, P0: P.slice(), t: { x: t.x, y: t.y, z: t.z }, q: { x: q.x, y: q.y, z: q.z, w: q.w } }; }
    const B = this.slab, bed = floor > -1e8 ? floor + 0.02 : 0, full = B.top - bed; this.flatT = this.g.simTime + 0.35; const k = clamp((y - bed) / full, 0.08, 1), out = 1 - k; let deep = 0;
    // everything goes straight down in proportion, folding a little to the sides where the panels run out of room
    for (let i = 0; i < N; i++) { const o = i * 3, u = clamp((B.h0[i] - bed) / full, 0, 1), want = bed + u * full * Math.min(1, k * (1 + (1 - k) * 0.5 * (1 - u))), d = want - B.h0[i], x = this.jit[o] * out * 0.16, z = this.jit[o + 2] * out * 0.16, was = P[o + 1]; P[o] = B.P0[o] + R[3] * d + x; P[o + 1] = B.P0[o + 1] + R[4] * d; P[o + 2] = B.P0[o + 2] + R[5] * d + z; const m = Math.abs(P[o + 1] - was); this.D[i] = Math.min(1, Math.max(this.D[i], out * 0.55 * u)); this.held[i] = 1; deep = Math.max(deep, m); this.folded += m * 0.3; }
    if (deep < 1e-4) return 0; this.dirty = true; this.follow(); this.bent(this.world(V(rand(-0.5, 0.5), this.S.H * 0.6 * k, rand(-1, 1))), Math.min(0.12, deep * 3), deep * 4, 1 / 60); this.wakeUp(); return deep;
  },
  /** Shredder teeth: the lowest bits go first, and the cage sinks after them. */
  shred(at) {
    const M = this.model, l = this.local(at, V()); let best = null, bd = 1e9, left = 0; for (const p of M.list) { if (this.gone.has(p) || p.name === 'body') continue; left++; const e = V(...p.c); this.bend(e.x, e.y, e.z, Car.O); e.x += Car.O[0]; e.y += Car.O[1]; e.z += Car.O[2]; const q = e.applyQuaternion(_q.copy(this.body.rotation())).y; if (q < bd) { bd = q; best = p; } } for (let i = 0; i < 3; i++) this.press(this.world(_c.set(l.x + rand(-1, 1), l.y, l.z + rand(-1.4, 1.4)), V()), V(rand(-0.4, 0.4), 1, rand(-0.4, 0.4)), 0.12, 0.9); if (best) this.lose(best); this.eaten = (this.eaten || 0) + 1; const w = best && this.wheels.find((x) => x.part === best); if (w) w.off = true; return { left, col: best && /^(wh|seat|dash|bumper)/.test(best.name) ? '#1b1c1e' : this.model.h.paint, kg: this.mass / 60, done: left <= 1 || this.eaten > 46 };
  },

  /* ------ pictures ------ */
  wheelMatrix(w) {
    const H = w.hub, up = w.u, m = w.m ||= new THREE.Matrix4(); m.makeTranslation(H[0], H[1] + up, H[2]).multiply(_n.makeRotationY((w.dir || 0) + w.toe)).multiply(_o.makeRotationZ(-w.camber * 0.9)); if (w.flat) m.multiply(_o.makeScale(1, 0.95, 1)); m.multiply(_o.makeRotationX(w.roll)); return m.multiply(_o.makeTranslation(-w.x, -w.r0, -w.z));
  },
  /** Every frame: put the parts where they are, let doors swing and lamps glow. */
  frame(dt) {
    if (!this.body.isValid()) return; const K = this.skin, M = this.model, asleep = this.body.isSleeping(), mine = this.sys.driving === this, g = this.g; let fresh = false; this.t += dt;
    if (this.folded !== this.seenFold || this.ring > 0) { this.seenFold = this.folded; this.shape(dt); fresh = true; this.checkT = (this.checkT || 0) - dt; } if (this.checkT <= 0 && this.folded !== this.checked) { this.checkT = 0.12; this.checked = this.folded; this.check(); }
    if (!asleep || this.drawn < 3) { this.drawn = asleep ? (this.drawn || 0) + 1 : 0; for (const w of this.wheels) if (!w.off && w.part) K.setPart(w.part.i, rows(this.wheelMatrix(w), M12)); if (this.truck || this.tune.drive === '4') for (let a = 0; a < this.wheels.length / 2; a++) { const x = M.parts.get('axle' + a), l = this.wheels[a * 2], r = this.wheels[a * 2 + 1]; if (x) { const u = ((l.off ? 0 : l.u) + (r.off ? 0 : r.u)) / 2, t = Math.atan2((l.off ? 0 : l.u) - (r.off ? 0 : r.u), Math.abs(l.x) * 2); K.setPart(x.i, rows(_m.makeTranslation(0, u + l.r0, l.z).multiply(_n.makeRotationZ(t)).multiply(_o.makeTranslation(0, -l.r0, -l.z)), M12)); } } const st = M.parts.get('steer'); if (st && this.S.column) K.setPart(st.i, rows(_m.makeTranslation(...st.c).multiply(_n.makeRotationAxis(_a.set(...this.S.column), this.steer * (this.truck ? -9 : -7) * -1)).multiply(_o.makeTranslation(-st.c[0], -st.c[1], -st.c[2])), M12)); }
    const R = this.R, q = _q.copy(this.body.rotation()).invert(), ac = _c.copy(this.acc); if (asleep) ac.set(0, 0, 0); const il = V(-clamp(ac.x, -70, 70), -9.81 - clamp(ac.y, -70, 70), -clamp(ac.z, -70, 70)).applyQuaternion(q); void R; if (this.tip !== this.tipTo) { const was = this.tip; this.tip = near(this.tip, this.tipTo, dt * (this.bedDoor.p.meta.act === 'blade' ? 0.8 : 0.22)); this.bedDoor.a = this.tip; this.wakeUp(); if (Math.floor(was * 25) !== Math.floor(this.tip * 25)) this.dirty = true, this.hullT = 1, this.tipHull(); }
    for (const d of this.doors) {
      if (this.gone.has(d.p)) continue; const was = d.a; if (d.tip) d.a = this.tip; else if (d.base) d.a = d.broken ? 1 : clamp(Math.max(d.want, this.tip * 1.2), 0, 1); else if (d.broken && !d.slide && Math.abs(d.v) + Math.abs(ac.x) + Math.abs(ac.z) + (asleep ? 0 : 1) > 0.02) { const e = d.p.meta, u = _a.set(...e.a), rr = _b.set(...d.p.c).sub(_m.identity() && V(...e.p)).applyAxisAngle(u, d.max * d.a); rr.addScaledVector(u, -rr.dot(u)); const al = clamp(V().crossVectors(rr, il).dot(u) / Math.max(0.05, rr.lengthSq()), -160, 160) / d.max; d.v += (al - d.v * 1.1) * dt; d.v = clamp(d.v, -9, 9); d.a += d.v * dt; if (d.a < 0) { d.a = 0; if (d.v < -1.6) { this.sys.snd.play('dent1', this.world(V(...d.p.c)), Math.min(0.5, -d.v * 0.1), 0.9); this.wear(d.p, 90); } d.v *= -0.25; } else if (d.a > 1.08) { d.a = 1.08; if (d.v > 3) this.wear(d.p, d.v * 40); d.v *= -0.25; } }
      else if (!d.broken || d.slide) { d.a = near(d.a, d.want, dt * (d.slide ? 1.3 : 2.4)); if (d.latch && d.a <= 0) { d.latch = false; this.sys.snd.play('door0', this.world(V(...d.p.c)), 0.9, rand(0.95, 1.05) * (this.truck ? 0.85 : 1)); } }
      if (d.a !== was || fresh || !d.m) { const m = rows(this.doorMatrix(d), M12); K.setPart(d.p.i, m); for (const k of d.kids) if (!this.parts.has(k)) K.setPart(k.i, m); }
    }
    // cracks shoot out, then creep on in small jumps
    for (const c of this.cracks) if (c && c.r < c.R) { const q = c.r / c.R; c.r = Math.min(c.R, c.r + (q < 0.72 ? dt * 16 * c.R * (1.05 - q) : Math.random() < dt * 5 ? rand(0.01, 0.06) * c.R : 0)); this.skin.U.uCrack.value[c.i].w = c.r; } this.pours(dt);
    if (this.sc) this.sc.flush(dt); const brake = this.on && (this.brk > 0.05 || (this.hand && mine)); const L = this.lights > 0; if (L !== this.wasL || brake !== this.wasB) { this.wasL = L; this.wasB = brake; K.emit('lens', L ? 2.6 : 0); K.emit('red', brake ? 2.2 : L ? 0.55 : 0); this.lamp(L); } if (this.lights > 1) { const f = this.t * 5 % 1; K.emit('blue', f < 0.5 ? 7 : 0.4); K.emit('amber', this.t * 1.6 % 1 < 0.5 ? 4 : 0.2); this.wasF = true; } else if (this.wasF) { this.wasF = false; K.emit('blue', 0); K.emit('amber', 0); }
    this.gadgets(dt); this.fumes(dt); const e = g.camera.position, t = this.body.translation(), hull = this.isAir && !this.isPiece, out = hull ? this.offHull(e) + Math.min(8, this.S.L * 0.2) : 0, far = (hull ? out * out : (t.x - e.x) ** 2 + (t.z - e.z) ** 2) / g.camera.zoom ** 2, k1 = this.truck ? 1.7 : 1, mob = g.isMobile ? 0.6 : 1; { const d = Math.sqrt(far), s = this.S.L * 0.0045 + 0.03, q = g.isMobile ? 0.7 : 1; K.lod(far < 130 * k1 * mob ? 0 : d < 26 + s * 620 * q || (hull && g.vehicles.driving === this) ? 1 : d < 90 + s * 2900 * q ? 2 : 3); }
  },
  /** Hulls of a tipping bed turn with it, so the load slides out. */
  tipHull() { const L = this.model.list, own = this.S.own, b = this.bedDoor; this.bedS ||= own.map((o) => { const p = L[o]; return !!p && (p === b.p || (p.meta && p.meta.on === b.p.name)); }); this.follow(); this.rebuild(this.tip > 0.12 ? (s) => { const p = L[own[s]]; return !(p && /^gate/.test(p.name)); } : null); },
  tipPoints() { const m = this.doorMatrix(this.bedDoor), v = V(), C = this.cur; for (let s = 0; s < this.S.n; s++) if (this.bedS[s]) { v.set(C[s * 3], C[s * 3 + 1], C[s * 3 + 2]).applyMatrix4(m); C[s * 3] = v.x; C[s * 3 + 1] = v.y; C[s * 3 + 2] = v.z; } },
  /** Hand the shape of the cage to the graphics card, with whatever ringing is left in it. */
  shape(dt) {
    const K = this.skin, d = K.data, P = this.P, D = this.D, n = this.nn; if (this.ring > 0) { const E = this.E, Q = this.EV, [a, b] = this.dim, s = Math.min(dt, 0.03), k = 2600, st = [3, a * 3, a * b * 3]; this.ring = 0; let mx = 0; for (let r = 0; r < 2; r++) for (let i = 0; i < n * 3; i++) { let lap = 0; for (const j of st) { if (i >= j) lap += E[i - j] - E[i]; if (i + j < n * 3) lap += E[i + j] - E[i]; } Q[i] += (-k * E[i] + lap * 260 - Q[i] * 9) * s / 2; E[i] = clamp(E[i] + Q[i] * s / 2, -0.09, 0.09); mx = Math.max(mx, Math.abs(E[i]) * 50, Math.abs(Q[i])); } if (mx > 0.05) this.ring = mx; else { E.fill(0); Q.fill(0); } for (let i = 0; i < n; i++) { d[i * 4] = P[i * 3] + E[i * 3]; d[i * 4 + 1] = P[i * 3 + 1] + E[i * 3 + 1]; d[i * 4 + 2] = P[i * 3 + 2] + E[i * 3 + 2]; d[i * 4 + 3] = D[i]; } } else for (let i = 0; i < n; i++) { d[i * 4] = P[i * 3]; d[i * 4 + 1] = P[i * 3 + 1]; d[i * 4 + 2] = P[i * 3 + 2]; d[i * 4 + 3] = D[i]; } K.tex.needsUpdate = true;
  },
  lamp(on) { const p = this.prop; if (on && !p.light) { p.light = { off: V(0, 0.75, this.model.hi[2] + 2.2), color: new THREE.Color('#fff1d6'), intensity: 14, dist: 16, on: true }; this.g.map.lightProps.add(p); } if (p.light) p.light.on = on; },
  /** Exhaust, steam, tyre smoke. */
  fumes(dt) {
    const fx = this.g.fx, t = this.body.translation(); this.ft = (this.ft || 0) - dt; if (this.ft > 0) return; this.ft = 0.05; const puff = (S, p, o) => S.spawn({ x: p.x, y: p.y, z: p.z, vx: rand(-0.2, 0.2), vy: rand(0.2, 0.6), vz: rand(-0.2, 0.2), life: rand(0.5, 1.2), s0: 0.08, s1: 0.5, a0: 0.2, a1: 0, color: [0.6, 0.6, 0.62], drag: 1.2, grav: -0.25, rotV: rand(-1, 1), ...o });
    if (this.on && Math.random() < 0.25 + this.thr * 0.6) { const ex = this.model.parts.get('exhaust'), p = this.world(ex ? _a.set(ex.c[0], ex.lo[1] + 0.05, ex.lo[2]) : _a.set(0.4, 0.3, this.model.lo[2]), V()), d = this.tune.snd === 'd'; puff(fx.smoke, p, { a0: d ? 0.10 + this.thr * 0.22 : 0.05 + this.thr * 0.05, color: d ? [0.18, 0.18, 0.19] : [0.62, 0.62, 0.66], s1: 0.35 + this.thr * 0.5 }); }
    for (const w of this.wheels) if (w.slip > 2.2 && w.on && !w.soft) { const k = Math.min(1, w.slip / 9), wet = w.gr; void wet; puff(fx.dust, _a.set(w.wx, w.wy - w.r * 0.9, w.wz), { vx: rand(-0.6, 0.6), vz: rand(-0.6, 0.6), a0: 0.14 + 0.3 * k, s0: 0.15, s1: 0.8 + k, life: rand(0.8, 1.7), color: this.g.map.id === 'yard' ? [0.68, 0.56, 0.42] : [0.86, 0.86, 0.88] }); }
    if (this.hp < 62 && !this.junk && !this.gone.has(this.model.parts.get('engine'))) { const k = 1 - this.hp / 62; if (Math.random() < 0.3 + k) puff(fx.smoke, this.world(_a.set(this.engineAt[0] + rand(-0.3, 0.3), this.engineAt[1] + 0.35, this.engineAt[2]), V()), { a0: 0.16 + 0.3 * k, s0: 0.15, s1: 0.7 + k, vy: rand(0.7, 1.6), color: this.hp > 20 ? [0.9, 0.9, 0.92] : [0.3, 0.3, 0.31], life: rand(0.8, 2) }); } void t;
  },
  dispose() {
    if (this.disposed) return; this.disposed = true; if (this.g.vehicles.driving === this) this.g.vehicles.exit(true); this.sys.snd.voices.size && this.sys.snd.stop(this); const K = this.skin; K.solid.removeFromParent(); K.glass.removeFromParent(); K.dispose(); if (this.sc) this.sc.t.dispose(); const i = this.sys.list.indexOf(this); if (i >= 0) this.sys.list.splice(i, 1);
  },
});

/** A part that came off: still bends, dents and scratches. */
export class Bit {
  constructor(car, prop, skin, list, c, m) { this.car = car; this.prop = prop; this.skin = skin; this.list = list; this.c = c; this.inv = m.invert(); this.M = car.model; this.g = car.g; this.wheel = /^wh/.test(list[0].name); this.n = 0; }
  struck(h) {
    const b = this.prop.body, t = b.translation(), q = _q.copy(b.rotation()).invert(), p = V().copy(h.point).sub(t).applyQuaternion(q).add(this.c).applyMatrix4(this.inv), d = V().copy(h.dir).normalize().applyQuaternion(q).transformDirection(this.inv), E = h.joules ? 2.1 * Math.pow(h.joules, 0.53) : h.mass ? 0.75 * h.mass * h.speed * h.speed : h.energy; if (!(E > 4)) return null; const S = this.car.sys.snd; if (this.list.some((x) => x.gl) && !this.burst && E > 40) { this.burst = true; for (const x of this.list) if (/^g/.test(x.name)) this.skin.hide(x.i); S.play('glass0', h.point, 0.8, 1.1); this.g.destruction.bits.burst('shard', 24, V().copy(h.point), V(0, 0.8, 0), 1.6, 0.013, null, 0.25); }
    if (!this.wheel) { if (this.n++ < 60) beat(this.skin, this.M, this.list, p, d, d.clone().negate(), clamp(0.10 + E * 3e-4, 0.1, 0.35), clamp(E * 9e-5, 0.003, 0.07), null); S.play('dent' + (Math.random() * 4 | 0), h.point, clamp(E / 300, 0.2, 0.9), rand(0.95, 1.3)); } else S.play('thud0', h.point, clamp(E / 400, 0.15, 0.6), 0.7); return this;
  }
  /** Rolled flat under a plane at height y. */
  flatten(y) { const b = this.prop.body, t = b.translation(), q = _q.copy(b.rotation()), s = this.prop.size, ax = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)].map((v) => v.applyQuaternion(q)), k = ax.map((a) => Math.abs(a.y)).reduce((m, v, i, A) => (v > A[m] ? i : m), 0), half = [0, 1, 2].reduce((h, i) => h + Math.abs(ax[i].y) * s.getComponent(i) / 2, 0), top = t.y + half; if (top < y + 0.02) return; const f = clamp((2 * half - (top - y)) / (2 * half), 0.3, 0.97), sc = this.skin.solid.scale; if (sc.getComponent(k) < 0.12) return; for (const m of [this.skin.solid, this.skin.glass]) { m.scale.setComponent(k, m.scale.getComponent(k) * f); m.position.setComponent(k, m.position.getComponent(k) * f); } s.setComponent(k, s.getComponent(k) * f); const R = this.g.RAPIER; this.g.map.setColliders(this.prop, [R.ColliderDesc.cuboid(Math.max(0.01, s.x / 2), Math.max(0.01, s.y / 2), Math.max(0.01, s.z / 2))], b.mass()); this.car.sys.snd.play('dent' + (Math.random() * 4 | 0), t, 0.7, 0.8); }
  /** Squeezed by something heavy. */
  squash(at, d) { this.struck({ point: at, dir: d, energy: 900, tool: 'impact' }); }
}
void GROUP; void igroups; void wrap;
