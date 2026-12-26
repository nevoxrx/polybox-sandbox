// hinge.js - a lid on a friction hinge: folds shut and open by hand, swings when it is knocked, slams, goes loose once
// the hinge is worn. When the hinge breaks the two halves stay joined by what is left of it: the lid then flops about,
// folds right over backwards, twists and sags on its one good corner, and only a truly heavy blow tears it off.
// The pieces that belong to the lid turn as meshes while they move and carry their collision shapes with them; once
// they rest, the turn is written into the prop's own geometry, so blows, cracks, stickers and collisions all find the
// lid where it really is.
import * as THREE from 'three';
import { GROUP } from './map.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), X = V(1, 0, 0), M4 = () => new THREE.Matrix4();
const _v = V(), _q = new THREE.Quaternion(), _w = V(), _s = V(), _m = M4(), _n = M4(), _o = M4();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), igroups = (m, f) => ((m & 0xffff) << 16) | (f & 0xffff);
const bare = (p) => (p || '').replace(/\*+$/, '');

export class Lid {
  /** dev: the machine; pieces: names of everything that moves with the lid. */
  constructor(dev, pieces, own = false) {
    this.dev = dev; this.prop = dev.prop; this.set = new Set(pieces); this.a = 0; this.b = 0; this.c = 0; this.w = 0; this.wb = 0; this.wc = 0; this.goal = null; this.hp = 62; this.gone = false; this.floppy = false; this.still = 0; this.moving = false; this.done = M4(); this.turned = 0;
    const P = this.prop.meta.pieces; for (const p of pieces) if (P[p]) P[p].own = 1; // these keep meshes of their own when the prop is redrawn
    if (own) return;
    const tilt = this.prop.meta.cols[1] ? 2 * Math.atan2(this.prop.meta.cols[1].q[0], this.prop.meta.cols[1].q[3]) : -0.3; this.shutAt = Math.PI / 2 - tilt; this.back = -0.36; this.over = this.shutAt - 5.95;
    // the fold line: wherever it has to be for the shut lid to lie on the keys, its edge flush with the front
    const c = Math.cos(this.shutAt), s = Math.sin(this.shutAt); let y0 = Infinity, z1 = -Infinity, top = -Infinity, front = -Infinity, far = -Infinity, wide = 0;
    for (const m of this.prop.group.children) { if (!m.isMesh) continue; const A = m.geometry.attributes.position, lid = this.set.has(m.userData.piece); for (let i = 0; i < A.count; i++) { const y = A.getY(i), z = A.getZ(i); if (lid) { y0 = Math.min(y0, c * y - s * z); z1 = Math.max(z1, s * y + c * z); far = Math.max(far, y); wide = Math.max(wide, A.getX(i)); } else { front = Math.max(front, z); if (m.userData.piece !== 'hinge' && z > -0.09) top = Math.max(top, y); } } }
    const dy = top + 0.0006 - y0, dz = front - z1, k = 2 * (1 - c); this.y = ((1 - c) * dy - s * dz) / k; this.z = (s * dy + (1 - c) * dz) / k; this.tilt = tilt; this.L = (far - this.y) / Math.cos(tilt); this.W = wide || 0.14; this.px = this.W * 0.8;
    const b = new THREE.Box3(); for (const m of dev.meshes(dev.piece)) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox); } if (!b.isEmpty()) dev.box = [b.min.toArray(), b.max.toArray()];
  }
  get shut() { return !this.gone && this.a > this.shutAt - 0.12; }
  /** Where the lid is for these angles: folded by a, then twisted (b) and dropped sideways (c) about the corner that still holds. */
  at(a, b, c, o = M4()) {
    o.makeTranslation(0, this.y, this.z).multiply(_n.makeRotationX(a + (b || c ? this.tilt : 0))); if (b || c) o.multiply(_n.makeTranslation(this.px, 0, 0)).multiply(_n.makeRotationY(b)).multiply(_n.makeRotationZ(c)).multiply(_n.makeTranslation(-this.px, 0, 0)).multiply(_n.makeRotationX(-this.tilt)); return o.multiply(_n.makeTranslation(0, -this.y, -this.z));
  }
  /** A point of the prop as it would be with the lid stood open. */
  flat(p) { return V().copy(p).applyMatrix4(M4().copy(this.done).invert()); }
  spin(p, a) { const c = Math.cos(a), s = Math.sin(a), y = p.y - this.y, z = p.z - this.z; p.y = this.y + c * y - s * z; p.z = this.z + s * y + c * z; return p; }
  off() { return this.prop.dmg ? this.prop.dmg.off : _w.set(0, 0, 0); }
  /** Is this aim point (prop space) on the part of the lid you would take hold of? */
  grab(l) {
    if (this.gone || !l) return false; const p = V().copy(l).add(this.off()).applyMatrix4(this.at(this.a, this.b, this.c).invert()), c = Math.cos(this.tilt), s = Math.sin(this.tilt), y = p.y - this.y, z = p.z - this.z, along = (y * c + z * s) / this.L, out = -y * s + z * c;
    if (along < 0.04 || along > 1.2 || Math.abs(out) > 0.05) return false; return this.shut || out < -0.006 || along > 0.80;
  }
  label(l) { if (this.gone) return null; return this.shut ? 'Open lid' : this.goal === null && this.grab(l) ? 'Close lid' : null; }
  use(l) { if (this.gone || !(this.shut || this.grab(l))) return false; this.fold(!this.shut); return true; }
  fold(shut) { if (this.gone) return; this.goal = shut ? this.shutAt : 0; this.go(); this.dev.noise('bandpass', 1500, 2, 0.22, 0.09); }
  go() { this.moving = true; this.still = 0; if (this.prop.body.isValid()) this.prop.body.wakeUp(); }
  /** Moved by hand, a little at a time, and left wherever it is let go of. dir: 1 shuts, -1 opens. */
  push(dir, dt) { if (this.gone) return; const to = clamp(this.a + dir * 2.3 * dt, this.floppy ? -1.15 : -0.3, this.shutAt); if (to === this.shutAt && this.a < to) this.dev.noise('lowpass', 900, 1, 0.45, 0.05); this.goal = null; this.a = to; this.w = 0; this.hand = 0.12; this.go(); }
  /** A blow somewhere on the machine: `at` and `d` in prop space, E in joules. */
  struck(piece, W) {
    this.tie(); if (this.gone || !this.set.has(bare(piece))) return; const y = W.at.y - this.y, z = W.at.z - this.z, t = (-z * W.d.y + y * W.d.z) / this.L, v = Math.sqrt(Math.max(0, W.E));
    this.goal = null; this.go(); this.w = clamp(this.w + t * v * 0.9, -15, 15); if (this.floppy) { this.wb = clamp(this.wb + (this.px - W.at.x) / this.W * v * 0.6 * Math.sign(t || 1), -14, 14); this.wc += (Math.random() - 0.5) * Math.min(8, v * 0.5); }
    this.wear(W.E * 0.30 * (0.35 + Math.abs(t)) * (W.tool === 'bullet' ? 0.25 : 1), W);
  }
  /** Dropped or thrown. */
  jolt(E) { this.tie(); if (this.gone || E < 14) return; this.goal = null; this.go(); if (!this.shut || E > 70) this.w += (this.shut ? -1 : Math.random() < 0.6 ? 1 : -1) * Math.min(9, Math.sqrt(E) * 0.6); if (this.floppy) { this.wb += (Math.random() - 0.5) * 9; this.wc += (Math.random() - 0.5) * 6; } this.wear((E - 14) * 0.14); }
  wear(E, W = null) { const loose = this.hp < 34; this.hp -= Math.max(0, E); if (!loose && this.hp < 34) this.dev.noise('bandpass', 2300, 2, 0.6, 0.06); if (this.hp <= 0 && !this.floppy) this.snap(W); if (this.hp < -260) this.tear(W); }
  members() { const D = this.prop.dmg; return D ? D.members.filter((m) => this.set.has(bare(m.piece))) : []; }
  /** Cables, the hinge that is left and the clips hold the halves together however badly the case is broken. */
  tie() {
    const D = this.prop.dmg; if (!D || this.gone) return; let any = false; const mine = (m) => this.set.has(bare(m.piece)); for (const b of D.bonds) if (mine(b.a) !== mine(b.b) && D.members.includes(b.a) && D.members.includes(b.b)) { b.hp = b.max = 1e7; any = true; } if (any) return;
    const big = (L) => L.sort((a, b) => b.area - a.area)[0], a = big(D.members.filter(mine)), b = big(D.members.filter((m) => !mine(m) && /^(base|deck|body|keys|chassis|bottom)/.test(m.piece || ''))) || big(D.members.filter((m) => !mine(m))); if (!a || !b) { this.gone = true; return; } D.bonds.push({ a, b, hp: 1e7, max: 1e7, p: V(0, this.y, this.z) });
  }
  /** The hinge has gone: nothing holds the lid up any more, but it does not come off. */
  snap(W = null) {
    if (this.gone || this.floppy) return; const X_ = this.dev.g.destruction; X_.structure(this.prop); this.tie(); this.floppy = true; this.px *= Math.random() < 0.5 ? 1 : -1; this.goal = null; this.go(); const at = this.dev.world(0, this.y, this.z); this.dev.noise('bandpass', 3100, 1.6, 0.9, 0.05); X_.sndT = 0; X_.sound('plastic', at, 1); X_.bits.burst('scrap', 7, at, V(0, 1.1, 0), 1.4, 0.007, '#3a3c40', 0.12);
    this.wb += Math.sign(this.px) * 5; this.wc -= Math.sign(this.px) * 3; void W;
  }
  /** Torn right off, with whatever is still attached to it. */
  tear(W = null) {
    if (this.gone) return; const X_ = this.dev.g.destruction, D = X_.structure(this.prop); this.settle(); this.gone = true; this.goal = null; this.moving = false; const at = this.dev.world(0, this.y, this.z), ms = new Set(this.members()); if (!ms.size) return;
    X_.sndT = 0; X_.sound('plastic', at, 1); D.bonds = D.bonds.filter((b) => ms.has(b.a) === ms.has(b.b)); if (!W) D.last = { prop: this.prop, D, h: {}, d: V(0, -1, 0), wdir: V(0, 1, 0), at: V(0, this.y, this.z), n: V(0, 1, 0), wn: V(0, 1, 0), world: at, E: 14, tool: 'blunt' }; D.changed = D.split = true; X_.mark(this.prop);
  }
  /** How far the lid is from where its geometry was last written. */
  delta(o = M4()) { return this.at(this.a, this.b, this.c, o).multiply(_o.copy(this.done).invert()); }
  has(mesh) { return this.set.has(bare(mesh.userData.piece)) || this.set.has((mesh.userData.full || '').split('@')[1]); }
  /** Turn the lid's meshes, and the shapes it collides with, to where it is now. */
  pose() {
    const o = this.off(), d = this.delta(_m); d.decompose(_v, _q, _s); _v.add(_s.copy(o).applyQuaternion(_q)).sub(o); for (const m of this.prop.group.children) if (m.isMesh && this.has(m)) { m.quaternion.copy(_q); m.position.copy(_v); }
    const p = this.prop, mem = p.memOf; if (!p.body.isValid()) return; if (this.cols !== p.cols) { this.cols = p.cols; this.mine = p.cols.filter((c, i) => c.isValid() && (mem ? mem.get(c.handle) && this.set.has(bare(mem.get(c.handle).piece)) : i === 1)).map((c) => { const t = c.translation(), r = c.rotation(), bt = p.body.translation(), br = p.body.rotation(), iq = new THREE.Quaternion(br.x, br.y, br.z, br.w).invert(); return { c, t: V(t.x - bt.x, t.y - bt.y, t.z - bt.z).applyQuaternion(iq), r: iq.multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w)) }; }); }
    for (const e of this.mine) { if (!e.c.isValid()) continue; const t = e.t.clone().applyQuaternion(_q).add(_v), r = _q.clone().multiply(e.r); e.c.setTranslationWrtParent({ x: t.x, y: t.y, z: t.z }); e.c.setRotationWrtParent({ x: r.x, y: r.y, z: r.z, w: r.w }); }
  }
  /** It has come to rest: write the turn into the geometry itself. */
  settle() {
    this.moving = false; const d = this.delta(M4()); if (Math.abs(d.elements[0] - 1) + Math.abs(d.elements[5] - 1) + Math.abs(d.elements[6]) + Math.abs(d.elements[4]) + Math.abs(d.elements[8]) < 2e-4) return; const K = this.dev.g.destruction, D = K.structure(this.prop); if (!D) return; const ms = this.members(), set = new Set(ms); this.tie();
    for (const m of ms) { K.own(m); for (const S of m.parts.values()) { const P = S.P, N = S.N; for (let i = 0; i < S.n * 3; i += 3) { _v.fromArray(P, i).applyMatrix4(d).toArray(P, i); _v.fromArray(N, i).transformDirection(d).toArray(N, i); } } m.hull = null; m.boxes = null; m.pr = null; K.finish(m); }
    for (const b of D.bonds) if (set.has(b.a) && set.has(b.b)) b.p.applyMatrix4(d); this.at(this.a, this.b, this.c, this.done); if (this.dev.face) this.dev.face(this.done); K.redraw(this.prop); K.recollide(this.prop, D.members); this.prop.rate = null; const C = this.dev.g.carry; if (C && C.held && C.held.prop === this.prop) C.grip();
  }
  /** What pulls at the lid, in the prop's own frame: weight, and the swing of the machine it hangs on. */
  pull(dt) {
    const b = this.prop.body, v = b.linvel(), w = b.angvel(), q = _q.copy(this.prop.group.quaternion).invert(), P = this.pv ||= V(v.x, v.y, v.z), W = this.pw ||= V(w.x, w.y, w.z), A = this.ac ||= V(), B = this.al ||= V(), k = Math.min(1, dt * 30); A.lerp(_v.set(v.x - P.x, v.y - P.y, v.z - P.z).divideScalar(dt).clampLength(0, 90), k); B.lerp(_v.set(w.x - W.x, w.y - W.y, w.z - W.z).divideScalar(dt).clampLength(0, 160), k); P.set(v.x, v.y, v.z); W.set(w.x, w.y, w.z);
    return [V(-A.x, -9.81 - A.y, -A.z).applyQuaternion(q), V().copy(B).applyQuaternion(q)];
  }
  /** Is there something in the way of the lid at these angles? Feelers from the fold line out to its edge. */
  blocked(a, b, c) {
    const g = this.dev.g, R = g.RAPIER, body = this.prop.body, M = this.at(a, b, c, _m), T = this.tilt, f = igroups(GROUP.PROP, GROUP.STATIC | GROUP.PROP); const cs = Math.cos(T), sn = Math.sin(T), near = -Math.sign(this.px) * 0.96; // the last feeler goes to the loose corner beside the fold itself
    for (const [x0, x, k] of [[-0.92, -0.92, 0.985], [0, 0, 0.985], [0.92, 0.92, 0.985], [-near, near, 0.03]]) { const p0 = this.dev.world(x0 * this.W, this.y + 0.004, this.z), e = _v.set(x * this.W, this.y + cs * this.L * k + sn * 0.013, this.z + sn * this.L * k - cs * 0.013).applyMatrix4(M), p1 = this.dev.world(e.x, e.y, e.z), d = p1.sub(p0), l = d.length(); if (l < 1e-3) continue; d.divideScalar(l); const h = g.world.castRay(new R.Ray(p0, d), l, true, undefined, f, null, body); if (h && h.timeOfImpact < l - 0.002) return true; } return false;
  }
  tick(dt) {
    if (this.gone) return; if (this.turned === 0) { this.turned = 1; if (this.dev.face) this.dev.face(this.done); } if (this.hand > 0 && (this.hand -= dt) > 0) { this.pose(); return; }
    if (this.floppy) { this.flop(dt); return; }
    if (!this.moving) { if (this.hp < 34 && this.fall() && !this.shut) { this.moving = true; this.still = 0; } else return; }
    const lo = this.back, hi = this.shutAt;
    if (this.goal !== null) this.fetch(dt);
    else {
      if (this.hp < 34) this.w += this.lean() * dt; const mu = (this.hp < 34 ? 5 : 34) * dt; this.w = Math.abs(this.w) <= mu ? 0 : this.w - Math.sign(this.w) * mu; this.a += this.w * dt;
      if (this.a > hi) { this.a = hi; if (this.w > 1.5) this.dev.noise('lowpass', 1200, 1, clamp(this.w / 10, 0.2, 0.9), 0.06); this.w = this.w > 4 ? -this.w * 0.12 : 0; }
      if (this.a < lo) { this.a = lo; const hit = -this.w; this.w = 0; if (hit > 1.5) { this.dev.noise('bandpass', 1900, 1.4, clamp(hit / 12, 0.2, 0.9), 0.05); this.wear(hit * hit * 0.16); if (this.gone) return; } }
    }
    this.pose(); if (this.goal === null && Math.abs(this.w) < 0.05) { this.still += dt; if (this.still > 0.1) this.settle(); } else this.still = 0;
  }
  /** Folded by the player's hand towards where it was asked to go. */
  fetch(dt) { this.w = clamp((this.goal - this.a) * 10, -5, 5); this.a += this.w * dt; this.b *= 1 - Math.min(1, dt * 6); this.c *= 1 - Math.min(1, dt * 6); if (Math.abs(this.goal - this.a) < 0.02) { this.a = this.goal; this.w = 0; const shut = this.goal > 1; this.goal = null; if (shut) this.dev.noise('lowpass', 900, 1, 0.45, 0.05); } }
  /** Hanging on by a corner: three loose turns driven by gravity and by every movement of the machine. */
  flop(dt) {
    const b = this.prop.body, [G, B] = this.pull(dt), t = this.tilt + this.a, s = Math.sin(t), c = Math.cos(t), gn = -s * G.y + c * G.z, gu = c * G.y + s * G.z, live = !b.isSleeping() || this.goal !== null;
    if (!this.moving) { const e = this.rest ||= V(), n = _w.copy(G).normalize(); if (live && (n.dot(e) < 0.996 || this.ac.length() > 3 || Math.abs(B.x) > 6)) this.moving = true; else return; }
    if (this.goal !== null) { this.fetch(dt); this.pose(); return; }
    const a0 = this.a, b0 = this.b, c0 = this.c, W2 = this.W * this.W * 4, px = this.px; this.w += (1.5 / this.L * gn - B.x) * dt; this.w -= this.w * Math.min(1, 1.1 * dt); const dry = 1.4 * dt; this.w = Math.abs(this.w) <= dry ? 0 : this.w - Math.sign(this.w) * dry;
    this.wb += ((3 * px / W2) * gn - B.y * c - B.z * s - 85 * this.b) * dt; this.wb -= this.wb * Math.min(1, 3.2 * dt); this.wc += (-3 * (G.x * this.L * 0.5 + gu * px) / (W2 + this.L * this.L) - (B.z * c - B.y * s) * 0.6 - 190 * this.c) * dt; this.wc -= this.wc * Math.min(1, 4 * dt);
    this.w = clamp(this.w, -26, 26); this.a += this.w * dt; const room = clamp(Math.min(this.shutAt - this.a, this.a - this.over) * 0.9, 0.015, 0.62); this.b += this.wb * dt; this.c += this.wc * dt; if (Math.abs(this.b) > room) { this.b = Math.sign(this.b) * room; this.wb *= -0.3; } if (Math.abs(this.c) > Math.min(0.34, room)) { this.c = Math.sign(this.c) * Math.min(0.34, room); this.wc *= -0.3; }
    const clack = (v) => { if (v > 1.6 && this.dev.g.simTime > (this.ct || 0)) { this.ct = this.dev.g.simTime + 0.09; this.dev.noise('lowpass', 1300, 1.2, clamp(v / 14, 0.15, 0.8), 0.05); } };
    if (this.a > this.shutAt) { this.a = this.shutAt; clack(this.w); this.w = this.w > 1 ? -this.w * 0.22 : 0; } if (this.a < this.over) { this.a = this.over; clack(-this.w); this.w = this.w < -1 ? -this.w * 0.22 : 0; }
    // it lands on the table, the floor, a wall
    let lie = false; if (this.blocked(this.a, this.b, this.c)) { const push = this.w; if (!this.blocked(a0, this.b, this.c)) { this.a = a0; clack(Math.abs(push)); this.w = Math.abs(push) > 1 ? -push * 0.2 : 0; lie = true; } else if (!this.blocked(a0, b0, c0)) { this.a = a0; this.b = b0; this.c = c0; this.w *= -0.15; this.wb *= -0.2; this.wc *= -0.2; lie = true; } else { const up = this.blocked(this.a + 0.12, b0, c0) ? -1 : 1; this.a = clamp(a0 + up * Math.min(0.06, dt * 3), this.over, this.shutAt); this.w = 0; } }
    this.pose(); const slow = Math.abs(this.w) < 0.35 && Math.abs(this.wb) < 0.3 && Math.abs(this.wc) < 0.3; void lie; this.still = slow ? this.still + dt : 0; if (this.still > 0.25 || (!live && this.still > 0.05)) { this.w = this.wb = this.wc = 0; (this.rest ||= V()).copy(G).normalize(); this.still = 0; this.settle(); }
  }
  /** What gravity does to a lid nothing holds any more, in radians per second squared. */
  lean() { const t = this.tilt + this.a, q = this.prop.group.quaternion, u = _v.set(0, -Math.sin(t), Math.cos(t)).applyQuaternion(q); return -1.5 * 9.81 / this.L * u.y; }
  fall() { const f = this.lean(); return Math.abs(f) > 8 && (f > 0 ? this.a < this.shutAt - 0.01 : this.a > this.back + 0.01); }
}
/**
 * Any other door, lid, flap or drawer: it turns about a straight line, or slides along one. It uses the same counting as a
 * laptop's lid: a = 0 is as far open as it goes, a = shutAt is shut.
 */
export class Door extends Lid {
  /** h: { pieces, name, at, axis, shut, open } in radians from how it was built, or { slide, dir }; i: its number. */
  constructor(dev, h, i) {
    super(dev, h.pieces, true); this.h = h; this.i = i; this.p = V(...h.at); this.ax = h.slide ? V(...h.dir).normalize() : V(+(h.axis === 'x'), +(h.axis === 'y'), +(h.axis === 'z')); this.len = h.slide ? V(...h.dir).length() : 0; this.y = this.p.y; this.z = this.p.z; this.tilt = 0; this.back = 0; this.name = h.name || 'door';
    this.shutAt = h.slide ? 1.2 : Math.max(0.05, Math.abs(h.shut - h.open)); this.way = h.slide ? -1 : Math.sign(h.shut - h.open) || 1; this.a0 = this.a = h.slide ? 1.2 : Math.abs(h.open); this.reach();
  }
  /** Where it is as built, and how far its far edge is from the hinge. */
  reach() { const b = new THREE.Box3(); for (const m of this.prop.group.children) if (m.isMesh && this.set.has(m.userData.piece)) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox); } this.box = b; this.L = Math.max(0.03, b.isEmpty() ? 0.1 : b.getCenter(V()).sub(this.p).addScaledVector(this.ax, -b.getCenter(V()).sub(this.p).dot(this.ax)).length() * 2); this.W = 0.1; this.px = 0; }
  get shut() { return !this.gone && this.a > this.shutAt - 0.1; }
  at(a, b, c, o = M4()) { if (this.h.slide) return o.makeTranslation(_s.copy(this.ax).multiplyScalar(this.len * (1.2 - a) / 1.2)); return o.makeTranslation(this.p.x, this.p.y, this.p.z).multiply(_n.makeRotationAxis(this.ax, (a - this.a0) * this.way)).multiply(_n.makeTranslation(-this.p.x, -this.p.y, -this.p.z)); }
  /** How far an aim point (prop space) is from this door as it stands now; 0 is on it. */
  dist(l) { if (this.gone || this.box.isEmpty()) return 9; return this.box.distanceToPoint(V().copy(l).add(this.off()).applyMatrix4(this.at(this.a, 0, 0).invert())); }
  grab(l) { return !!l && this.dist(l) < 0.012; }
  label() { return this.gone ? null : `${this.shut ? 'Open' : 'Close'} ${this.name}`; }
  use() { if (this.gone) return false; this.fold(!this.shut); return true; }
  fold(shut) { if (this.gone) return; this.goal = shut ? this.shutAt : 0; this.go(); this.dev.noise('bandpass', this.h.slide ? 900 : 1500, 2, 0.22, this.h.slide ? 0.2 : 0.09); }
  push(dir, dt) { if (this.gone) return; const to = clamp(this.a + dir * 1.9 * dt, 0, this.shutAt); if (to === this.shutAt && this.a < to) this.dev.noise('lowpass', 900, 1, 0.45, 0.05); this.goal = null; this.a = to; this.w = 0; this.hand = 0.12; this.go(); }
  struck(piece, W) {
    this.tie(); if (this.gone || !this.set.has(bare(piece))) return; const v = Math.sqrt(Math.max(0, W.E)), t = this.h.slide ? -this.ax.dot(W.d) : V().copy(W.at).add(this.off()).sub(this.p).cross(W.d).dot(this.ax) * this.way / this.L; this.goal = null; this.go(); if (!(this.shut && t > 0)) this.w = clamp(this.w + t * v * 0.7, -12, 12); this.wear(W.E * 0.2 * (0.35 + Math.abs(t)) * (W.tool === 'bullet' ? 0.2 : 1), W);
  }
  jolt(E) { this.tie(); if (this.gone || E < 20) return; this.goal = null; this.go(); if (!this.shut || E > 90) this.w += (this.shut ? -1 : Math.random() < 0.6 ? 1 : -1) * Math.min(8, Math.sqrt(E) * 0.5); this.wear((E - 20) * 0.1); }
  /** Worn right through it comes off; there is no half way as with a laptop. */
  snap(W = null) { if (this.gone) return; this.dev.g.destruction.structure(this.prop); this.tear(W); }
  tear(W = null) { super.tear(W); if (this.gone && this.dev.doors) this.dev.lost.add(this.h.pieces[0]); }
  fall() { return false; }
  lean() { return 0; }
  pose() {
    const p = this.prop, L = p.meta.cols; if (!p.memOf && p.body.isValid() && this.cols !== p.cols && p.cols.length === L.length) { const keep = p.cols.filter((c, i) => L[i].door === this.i); this.cols = p.cols; const bt = p.body.translation(), br = p.body.rotation(), iq = new THREE.Quaternion(br.x, br.y, br.z, br.w).invert(); this.mine = keep.filter((c) => c.isValid()).map((c) => { const t = c.translation(), r = c.rotation(); return { c, t: V(t.x - bt.x, t.y - bt.y, t.z - bt.z).applyQuaternion(iq), r: iq.clone().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w)) }; }); }
    super.pose();
  }
}
/** All the doors and drawers of one object, taken for a single lid by everything that only knows laptops. */
export class Doors {
  constructor(dev, list) { this.list = list.map((h, i) => new Door(dev, h, i)); this.set = new Set(); this.prop = dev.prop; }
  get gone() { return this.list.every((d) => d.gone); }
  set gone(v) { if (v) for (const d of this.list) d.gone = true; }
  get shut() { return this.list[0].shut; }
  /** The one that is meant by an aim point in prop space; without one, the first that is still there. */
  pick(l = null) { let b = null, bd = 9; for (const d of this.list) { if (d.gone) continue; if (!l) return d; const q = d.dist(l); if (q < bd) { bd = q; b = d; } } return b; }
  has(m) { return this.list.some((d) => !d.gone && !d.shut && d.has(m)); }
  tie() { for (const d of this.list) d.tie(); }
  jolt(E) { for (const d of this.list) d.jolt(E / this.list.length ** 0.5); }
  struck(p, W) { for (const d of this.list) if (d.set.has(bare(p))) d.struck(p, W); }
  tick(dt) { for (const d of this.list) d.tick(dt); }
}
void X;
