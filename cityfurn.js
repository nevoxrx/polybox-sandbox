// cityfurn.js - everything that stands in the houses of the city. Tens of thousands of things cannot all have a body, so on the floors
// that are there they are drawn light: the real model close by, one plain shape further off. What somebody comes near to, shoots at
// or throws something at becomes the real thing with its weight and insides, and goes back when it is left alone.
import * as THREE from 'three';
import { merged } from './build.js';
import { assetMaterial } from './assets.js';
import { farShape } from './lod.js';
import { planOf, toWorld, toLocal, yOf, BASE } from './cityplan.js';
import { fitOut } from './cityrooms.js';
import { SZ } from './citysizes.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), P2 = Math.PI / 2, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = V(), _s = V(1, 1, 1), _c = new THREE.Color(), PER = 240, ROWS = 8, OLD = 0.42;
/** What stands on floor f of house b: always the same, on every computer. */
export const fitOf = (b, f) => { const p = planOf(b, f), up = f < b.n ? planOf(b, f + 1) : null; return fitOut(p, up ? up.holes.filter((h) => h.fell) : null); };

/** Where a thing of house b stands in the world, how big it is there, and whether it stands on the floor. */
const thing = (q, b, Y) => { const [x, z] = toWorld(b, q.x, q.z), s = SZ[q.k], a = q.ry + b.q * P2, c = Math.cos(a), n = Math.sin(a), C = Math.abs(c), N = Math.abs(n); return { k: { id: q.k }, x, y: Y + q.y, z, ry: a, hx: (s[0] * C + s[2] * N) / 2, hz: (s[0] * N + s[2] * C) / 2, h: s[1], cx: x + s[3] * c + s[4] * n, cz: z - s[3] * n + s[4] * c, low: q.y < 0.05 && !q.hung, hung: !!q.hung, r: q.r, big: Math.max(s[0], s[1], s[2]), slot: -1 }; };

const HERE = { x: 0, z: 0, q: 0, cs: 1, sn: 0 };
/** Up to 240 things of one floor. They get their place in the world once, when they are first asked for. */
class Cell {
  constructor(i, b, f, n) { this.i = i; this.b = b; this.f = f; this.n = n; this.off = null; this._L = null; this.fl = null; }
  get L() { if (this._L) return this._L; const b = this.b, Y = BASE + yOf(b, this.f); return this._L = fitOf(b, this.f).items.slice(this.n * PER, (this.n + 1) * PER).map((q) => thing(q, b, Y)); }
}

export class Furniture {
  constructor(city) { this.city = city; this.g = city.g; const mob = this.mob = !!this.g.isMobile; this.H = []; for (const b of city.houses) for (let f = 0; f <= b.n; f++) for (let k = 0; k < ROWS; k++) this.H.push(new Cell(this.H.length, b, f, k)); this.act = new Map(); this.loose = []; this.on = new Set(); this.cap = mob ? 30 : 60; this.R = mob ? 5.5 : 9; this.near = new Map(); this.t = this.nt = 0; this.at = V(1e9); this.ready = false; this.dimmed = 1; this.pend = []; }
  /** The plain shapes of every kind of thing there is. */
  async build(step) {
    const kinds = Object.keys(SZ), G = []; let nv = 0, ni = 0, t = performance.now(); for (let i = 0; i < kinds.length; i++) { let g = null; try { g = farShape(kinds[i]); } catch (e) { console.warn('shape', kinds[i], e); } if (g) { G.push([kinds[i], g]); nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; } if (performance.now() - t > 40) { await step(i / kinds.length); t = performance.now(); } }
    const N = this.N = this.mob ? 4200 : 7600, m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 }), B = this.far = new THREE.BatchedMesh(N, nv, ni, m); B.sortObjects = false; B.frustumCulled = false; B.perObjectFrustumCulled = true; B.castShadow = false; B.receiveShadow = true; this.gid = new Map(); for (const [k, g] of G) { const q = g.index ? g : (() => { const c = g.clone(); c.setIndex([...Array(g.attributes.position.count).keys()]); return c; })(); this.gid.set(k, B.addGeometry(q)); } const first = this.gid.values().next().value; this.free = []; for (let i = 0; i < N; i++) { B.addInstance(first); B.setVisibleAt(i, false); B.setColorAt(i, _c.setScalar(1)); this.free.push(N - 1 - i); } this.g.map.land.add(B); this.g.stock = this; this.ready = true; this.count = nv; return this;
  }
  /** Things in the open air: always there, seen from further away. */
  outdoor(list, x, z, hw, hd) { const n = Math.ceil(list.length / PER), g = Math.ceil(n / ROWS) * ROWS, b = { i: -1, fid: this.H.length / ROWS, out: true, x, z, hw, hd, q: 0, cs: 1, sn: 0, n: 0, h0: 4, h: 3, top: 6, dead: 0 }; for (let k = 0; k < g; k++) { const e = new Cell(this.H.length, b, 0, k); e._L = list.slice(k * PER, (k + 1) * PER).map((q) => thing(q, HERE, BASE)); // their places are given in the world, not from the middle of the block
      this.H.push(e); if (e._L.length) this.on.add(e); } }
  cells(b, f) { const i = (b.fid + f) * ROWS; return this.H.slice(i, i + ROWS); }
  /** A floor is there: its things can be seen. */
  attach(b, f) { for (const e of this.cells(b, f)) { if (!e.L.length) break; this.on.add(e); e.L.forEach((q) => { q.slot = -1; }); } this.at.set(1e9, 0, 0); }
  detach(b, f) { for (const e of this.cells(b, f)) { if (!this.on.delete(e)) continue; for (let i = 0; i < e.L.length; i++) { this.slot(e.L[i], false); const o = this.act.get(e.i * 256 + i); if (o && o.stock && this.still(o)) this.rest(o); } } this.at.set(1e9, 0, 0); }
  slot(q, on, old) { if (on === q.slot >= 0) return; const B = this.far; if (!on) { B.setVisibleAt(q.slot, false); this.free.push(q.slot); q.slot = -1; return; } const id = this.gid.get(q.k.id); if (id === undefined || !this.free.length) return; const s = q.slot = this.free.pop(); B.setGeometryIdAt(s, id); _m.compose(_p.set(q.x, q.y + this.g.map.propBottom(q.k.id), q.z), _q.setFromAxisAngle(UP, q.ry), _s); B.setMatrixAt(s, _m); B.setColorAt(s, _c.setScalar(old ? OLD : 1)); B.setVisibleAt(s, true); }

  /* ------ what is drawn ------ */
  /** Sort everything on the floors around by how it is to be drawn. where: { b, f } of the camera, or null outside */
  sort(cam, where) {
    const c = cam.position, k = this.mob ? 0.72 : 1, N = new Map(), R = this.R; let room = this.mob ? 90 : 220; for (const e of this.on) { const out = e.b.out, same = where && where.b === e.b, up = Math.abs(e.f - (where ? where.f : 0)), seen = out ? !where || where.f < 3 : same ? up === 0 || (up === 1 && where.open) : !where, L = e.L, old = e.b.dead, K = out ? k * 1.8 : k; if (out && Math.hypot(Math.max(0, Math.abs(c.x - e.b.x) - e.b.hw), Math.max(0, Math.abs(c.z - e.b.z) - e.b.hd)) > 70 * k) { if (e.seen) for (const q of L) this.slot(q, false); e.seen = false; continue; } e.seen = true; for (let i = 0; i < L.length; i++) { const q = L[i]; let want = 0; if (seen && !(e.off && e.off[i])) { const dx = q.cx - c.x, dz = q.cz - c.z, dy = q.y - c.y, d = Math.sqrt(dx * dx + dz * dz + dy * dy), lim = (q.big < 0.22 ? 9 : q.big < 0.45 ? 15 : q.big < 0.9 ? 24 : 42) * K; if (d < R * (q.big < 0.3 ? 0.6 : 1) && room > 0) want = 2; else if (d < lim) want = 1; } if (want === 2) { let l = N.get(q.k.id); if (!l) N.set(q.k.id, l = []); l.push(q, old); room--; } this.slot(q, want === 1 || (want === 2 && !merged(q.k.id)), old); } }
    this.draw(N, where);
  }
  draw(N, where) {
    const land = this.g.map.land, dim = where ? 1 : 0.5; for (const [k, e] of this.near) if (!N.has(k)) for (const m of e.L) { m.count = 0; m.visible = false; }
    for (const [k, list] of N) { const d = merged(k); if (!d) continue; const n = list.length / 2; let e = this.near.get(k); if (!e || e.cap < n) { if (e) for (const m of e.L) { m.removeFromParent(); m.dispose(); } const cap = Math.max(4, n * 2); e = { cap, y: -d.lo.y, L: d.parts.map((p) => { const mt = assetMaterial(p.key); if (!mt) return null; const m = new THREE.InstancedMesh(p.geo, mt, cap); m.castShadow = false; m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(); m.setColorAt(0, _c.setScalar(1)); m.userData.shared = true; if (mt.transparent) m.renderOrder = 5; land.add(m); return m; }).filter(Boolean) }; this.near.set(k, e); } if (!e.L.length) continue; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { const q = list[i * 2]; _m.compose(_p.set(q.x, q.y + e.y, q.z), _q.setFromAxisAngle(UP, q.ry), _s); _c.setScalar((list[i * 2 + 1] ? OLD : 1) * dim); for (const m of e.L) { m.setMatrixAt(i, _m); m.setColorAt(i, _c); } x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y + q.h); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); } for (const m of e.L) { m.count = n; m.visible = true; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.boundingSphere.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.boundingSphere.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 1.6; } }
  }
  update(dt, cam, where) {
    if (!this.ready) return; const g = this.g, key = where ? where.b.i * 64 + where.f + (where.open ? 0.5 : 0) : -1; this.nt -= dt; if (this.nt <= 0 && (this.dirty || key !== this.key || cam.position.distanceToSquared(this.at) > 0.6)) { this.nt = 0.1; this.key = key; this.dirty = false; this.at.copy(cam.position); this.sort(cam, where); } const want = where ? 1 : 0.5; if (this.dimmed !== want) { this.dimmed = want; this.far.material.color.setScalar(want); } this.t -= dt; if (this.t > 0) return; this.t = this.mob ? 0.1 : 0.07;
    // who is near enough to touch something
    const Q = [], P = g.player.position, T = g.vehicles; if (!T.driving && g.mode !== 'fly') Q.push([V(P.x, P.y + 0.9, P.z), 2.0, 1]); for (const q of g.net.players.values()) if (q.tr && q.tr.p && Q.length < 6) Q.push([V(q.tr.p.x, q.tr.p.y + 0.9, q.tr.p.z), 0.9, 1]); for (const c of T.cars.list) if (Q.length < 8 && c.body.isValid() && !c.body.isSleeping() && !(c.auto && !c.wild)) { const t = c.body.translation(); if (this.on.size) { const v = c.body.linvel(), s = Math.hypot(v.x, v.z); Q.push([V(t.x, t.y, t.z), c.S.L / 2 + 0.6 + s * 0.14, 1]); } } if (g.tools && g.tools.held && g.tools.held.body) { const b = g.tools.held.body; if (b.isValid && b.isValid()) { const t = b.translation(); Q.push([V(t.x, t.y, t.z), 1.0]); } } for (const n of g.characters.npcs) if (n.ragdoll && Q.length < 10 && n.ragdoll.parts && n.ragdoll.parts.torso && n.ragdoll.parts.torso.body.isValid()) { const b = n.ragdoll.parts.torso.body, v = b.linvel(); if (Math.hypot(v.x, v.y, v.z) > 1) { const t = b.translation(); Q.push([V(t.x, t.y, t.z), 1.1]); } }
    for (const o of this.act.values()) { if (Q.length > 14) break; if (!o.body.isValid() || o.body.isSleeping() || !o.stock) continue; const v = o.body.linvel(), t = o.body.translation(); if (Math.hypot(v.x, v.y, v.z) > 0.6) Q.push([V(t.x, t.y, t.z), Math.max(o.size.x, o.size.y, o.size.z) * 0.6 + 0.12]); if (!o.stock.moved && Math.hypot(t.x - o.stock.p.x, t.y - o.stock.p.y, t.z - o.stock.p.z) > 0.03) { o.stock.moved = true; this.over(o.stock.e.i * 256 + o.stock.i); } }
    this.Q = Q; let budget = this.mob ? 2 : 4; if (this.act.size >= this.cap) this.retire(true); for (const [p, r, low] of Q) { if (budget <= 0 || this.act.size >= this.cap + 14) break; for (const [, e, i] of this.around(p, r, budget, low)) { this.wake(e, i); if (--budget <= 0) break; } } this.retire(false);
  }

  /* ------ turning into the real thing ------ */
  hide(e, i, v) { (e.off ||= new Uint8Array(256))[i] = v ? 1 : 0; const q = e.L[i]; if (q && v) this.slot(q, false); this.dirty = true; }
  wake(e, i) {
    if (e.off && e.off[i]) return null; const g = this.g, q = e.L[i]; if (!q) return null; let o = null; try { o = g.map.addProp(q.k.id, q.x, q.y + g.map.propBottom(q.k.id) + 0.001, q.z, q.ry, false); } catch (err) { console.warn('thing', q.k.id, err); } if (!o) { this.hide(e, i, true); return null; } o.home = null; const t = o.body.translation(); o.stock = { on: !!(o.dev && o.dev.on), e, i, p: V(t.x, t.y, t.z), t: g.simTime, q: { ...o.body.rotation() } }; o.body.sleep(); this.hide(e, i, true); this.act.set(e.i * 256 + i, o); if (g.net) g.net.stocked(o); if (!this.on.has(e)) this.city.park(o, true); return o;
  }
  rest(o) { const { e, i } = o.stock; this.act.delete(e.i * 256 + i); o.stock = null; this.g.map.removeProp(o); this.hide(e, i, false); }
  still(o) { const s = o.stock, b = o.body; if (!b.isValid() || o.ds || o.decals || o.held || o.heldBy || o.frozen || (o.dev && ((o.dev.on && !s.on) || o.dev.used))) return false; const t = b.translation(), r = b.rotation(); return Math.hypot(t.x - s.p.x, t.y - s.p.y, t.z - s.p.z) < 0.02 && Math.abs(r.x * s.q.x + r.y * s.q.y + r.z * s.q.z + r.w * s.q.w) > 0.9995; }
  room(o, d, max) { return max; }
  /** What stood on something that moved or is gone falls. */
  over(k) { const e = this.H[k >> 8], a = e && e.L[k & 255]; if (!a) return; for (const c of this.cells(e.b, e.f)) { if (!this.on.has(c)) continue; for (let i = 0; i < c.L.length; i++) { const q = c.L[i]; if (q === a || q.low || q.hung || q.y < a.y + a.h * 0.25 || q.y > a.y + a.h + 0.06 || Math.abs(q.cx - a.cx) > a.hx + 0.02 || Math.abs(q.cz - a.cz) > a.hz + 0.02) continue; const o = this.act.get(c.i * 256 + i) || this.wake(c, i); if (o && o.body.isValid()) o.body.wakeUp(); } } }
  around(p, r, max = 40, low = 0) {
    const L = []; for (const e of this.on) { const b = e.b, y = BASE + yOf(b, e.f); if (Math.abs(p.x - b.x) > b.hw + r || Math.abs(p.z - b.z) > b.hd + r || p.y < y - r || p.y > y + 7 + r) continue; for (let i = 0; i < e.L.length; i++) { const q = e.L[i]; if (low && !q.low) continue; const x = Math.max(0, Math.abs(q.cx - p.x) - q.hx), z = Math.max(0, Math.abs(q.cz - p.z) - q.hz); if (x > r || z > r || (e.off && e.off[i])) continue; const h = Math.max(0, q.y - p.y, p.y - q.y - q.h), d = Math.sqrt(x * x + z * z + h * h); if (d < r) L.push([d, e, i]); } } L.sort((a, b) => a[0] - b[0]); return L.length > max ? L.slice(0, max) : L;
  }
  ray(o, d, max = 400) {
    if (!this.ready || !this.on.size) return false; const slab = (cx, cy, cz, hx, hy, hz) => { let a = 0, b = max; for (const [l, h, q, v] of [[cx - hx, cx + hx, o.x, d.x], [cy - hy, cy + hy, o.y, d.y], [cz - hz, cz + hz, o.z, d.z]]) { if (Math.abs(v) < 1e-7) { if (q < l || q > h) return -1; continue; } let t0 = (l - q) / v, t1 = (h - q) / v; if (t0 > t1) { const t = t0; t0 = t1; t1 = t; } if (t0 > a) a = t0; if (t1 < b) b = t1; if (a > b) return -1; } return a; }, hit = [];
    for (const e of this.on) { const b = e.b, y = BASE + yOf(b, e.f); if (slab(b.x, y + 4, b.z, b.hw, 4.2, b.hd) < 0) continue; for (let i = 0; i < e.L.length; i++) { if (e.off && e.off[i]) continue; const q = e.L[i], t = slab(q.cx, q.y + q.h / 2, q.cz, q.hx, q.h / 2, q.hz); if (t >= 0) hit.push([t, e, i]); } }
    if (!hit.length) return false; hit.sort((a, b) => a[0] - b[0]); let n = 0; for (const [, e, i] of hit.slice(0, 3)) if (this.wake(e, i)) n++; if (!n) return false; const w = this.g.world; if (w.updateSceneQueries) w.updateSceneQueries(); else w.propagateModifiedBodyPositionsToColliders(); return true;
  }
  blast(p, power, r) { if (!this.ready) return; const X = this.g.destruction, n = this.mob ? 14 : 32; this.around(p, r, 300).forEach(([d, e, i], k) => { if (k < n) { const o = this.wake(e, i); if (o) o.body.wakeUp(); } else if (d < r * 0.6) { const q = e.L[i]; this.hide(e, i, true); if (k < n + 20 && X && X.bits) X.bits.burst('scrap', 4, V(q.x, q.y + 0.2, q.z), V(q.x - p.x, q.y - p.y + 1, q.z - p.z).normalize().multiplyScalar(3 + power * 2), 2, 0.05, '#8c7a64', 0.6); } }); }
  retire(hard) {
    const g = this.g, c = g.camera.position; let n = hard ? 6 : 2, far = null, fd = 0; for (const [k, o] of this.act) { if (!o.body.isValid() || !g.map.props.includes(o)) { this.act.delete(k); this.over(k); continue; } const t = o.body.translation(); let d = 1e9; for (const [p, r] of this.Q || []) d = Math.min(d, Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) - r - Math.max(o.size.x, o.size.z) / 2); const ok = this.still(o); if (!ok && Math.hypot(t.x - o.stock.p.x, t.y - o.stock.p.y, t.z - o.stock.p.z) > 0.6) { this.act.delete(k); o.stock = null; this.loose.push(o); this.over(k); continue; } if (ok && d > 0.7 && g.simTime - o.stock.t > 1.2 && n > 0) { this.rest(o); n--; } else if (ok && d > fd) { fd = d; far = o; } } if (hard && far && this.act.size >= this.cap) this.rest(far);
    const lim = this.mob ? 60 : 130; if (this.loose.length > lim) { let b = -1, bd = 14; this.loose.forEach((o, i) => { if (!o.body.isValid()) { b = i; bd = 1e9; return; } const d = Math.hypot(o.body.translation().x - c.x, o.body.translation().z - c.z); if (d > bd && !o.held && !o.heldBy) { bd = d; b = i; } }); if (b >= 0) { const o = this.loose.splice(b, 1)[0]; if (o.body.isValid() && g.map.props.includes(o)) g.map.removeProp(o); } }
  }
  dispose() { this.ready = false; if (this.g.stock === this) this.g.stock = null; for (const e of this.near.values()) for (const m of e.L) { m.removeFromParent(); m.dispose(); } this.near.clear(); if (this.far) { this.far.removeFromParent(); this.far.material.dispose(); this.far.dispose(); } this.act.clear(); this.loose = []; this.on.clear(); }
}
void toLocal;
