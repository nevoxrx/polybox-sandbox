// bikeboat.js - two vehicles that are not cars. The motorcycle balances: it leans as far as the bend asks for, falls over
// when it is hit or runs out of grip, and throws its rider. The boat floats on fourteen points along its hull, heels, pitches,
// digs its bow in when it slows, slides through turns on two rudders, takes on water when it is holed, and fights fires with two cannons.
import * as THREE from 'three';
import { rand, clamp, MAP, waterTop } from './map.js';
import { Car, V, near, wrap } from './cars.js';
import { buildCharacter, LEG, BODY } from './characters.js';

const G = 9.81, _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _o = new THREE.Matrix4(), _e = new THREE.Euler(), M12 = new Float32Array(12), UP = V(0, 1, 0);
const rows = (m, o) => { const e = m.elements; o[0] = e[0]; o[1] = e[4]; o[2] = e[8]; o[3] = e[12]; o[4] = e[1]; o[5] = e[5]; o[6] = e[9]; o[7] = e[13]; o[8] = e[2]; o[9] = e[6]; o[10] = e[10]; o[11] = e[14]; return o; };

/* ------------------------------------------------ the motorcycle ------------------------------------------------ */
export class Bike extends Car {
  get isBike() { return true; }
  axles() { this.down = false; this.lean = 0; this.leg = 1; const L = super.axles(); this.k0 = this.model.h.bike; return L; }
  /** How far it leans: positive is over to the right. */
  get roll() { const R = this.R; return R ? Math.asin(clamp(R[3], -1, 1)) : 0; }
  boarded() {
    if (this.down || Math.abs(this.roll) > 0.6) { const b = this.body, t = b.translation(), y = this.yaw, q = _q.setFromAxisAngle(UP, y); b.setTranslation({ x: t.x, y: t.y + 0.25, z: t.z }, true); b.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); this.down = false; this.prop.born = this.g.simTime; }
    this.lean = 0; super.boarded();
  }
  springs(h) {
    super.springs(h); const S = this.st, f = this.fw, on = this.onG > 0, mine = this.auto || this.sys.driving === this, r = this.roll, w = S[3] * f[0] + S[4] * f[1] + S[5] * f[2], v = this.v, sp = Math.hypot(S[0], S[2]);
    this.leg = near(this.leg, mine && sp > 1.2 ? 0 : 1, h * 3); if (Math.abs(r) > 1.05 || this.up[1] < 0.2) this.fall(sp); if (this.down) { for (const x of this.wheels) { x.on = false; x.N = 0; } this.thr = 0; return; } if (!on) { const k = Math.exp(-h * 1.5); S[3] *= k; S[5] *= k; return; }
    // into the bend: the lean that balances the pull, from the way it turns now and the way the bars point
    const wy = S[3] * this.up[0] + S[4] * this.up[1] + S[5] * this.up[2], ask = v * Math.tan(clamp(this.steer, -0.6, 0.6)) / this.wb, turn = Math.abs(v) < 1 ? 0 : wy * 0.55 + ask * 0.45, want = mine ? clamp(-Math.atan(v * turn / G), -0.80, 0.80) : -0.15; this.lean = near(this.lean, want, h * 3.4);
    const most = mine ? 60 : 9, a = clamp((this.lean - r) * 95 - w * 17, -most, most) * h; S[3] += f[0] * a; S[4] += f[1] * a; S[5] += f[2] * a; if (!mine && Math.abs(this.lean - r) > 0.42) this.fall(sp);
    // the front end only comes up so far
    const pitch = Math.asin(clamp(f[1], -1, 1)); if (pitch > 0.16 && mine) this.thr *= clamp(1 - (pitch - 0.16) * 5, 0, 1); if (pitch < -0.14 && mine) this.brk *= clamp(1 + (pitch + 0.14) * 6, 0.1, 1);
  }
  finish(h) { super.finish(h); for (let i = 0; i < 4; i += 2) { const a = this.wheels[i], b = this.wheels[i + 1]; b.roll = a.roll = (a.roll + b.roll) / 2; b.om = a.om = (a.om + b.om) / 2; b.u = a.u = (a.u + b.u) / 2; } if (this.sys.driving === this && !this.down && Math.hypot(this.acc.x, this.acc.z) > 125 && this.g.simTime - this.prop.born > 1) this.fall(this.v0 || 0, true); }
  follow() { super.follow(); for (const w of this.wheels) w.loose = false; }
  /** Over it goes; anybody riding flies on. */
  fall(sp, hit = false) {
    if (this.down) return; if (hit && sp < 5) return; this.down = true; this.hand = false; this.thr = this.brk = 0; const g = this.g, V_ = g.vehicles; this.sys.snd.play('thud1', this.prop.group.position, 0.7, 1.1); if (V_.driving !== this) return;
    const t = this.body.translation(), v = this.body.linvel(), P = g.player, keep = V(v.x, v.y, v.z), l = this.lv; if (keep.length() < sp) keep.setLength(sp); void l;
    queueMicrotask(() => { if (V_.driving !== this) return; V_.exit(true); P.position.set(t.x, Math.max(t.y, 0) + 0.7 + (t.y < 0 ? t.y : 0), t.z); P.velocity.set(clamp(keep.x, -22, 22) * 0.8, Math.min(6, 1.5 + sp * 0.16), clamp(keep.z, -22, 22) * 0.8); this.on = false; if (sp > 4) P.hurt(clamp((sp - 4) * 3.2, 4, 95), { x: t.x, y: t.y, z: t.z }, 'gunshot'); if (g.shake) g.shake(1); g.ui.toast(sp > 4 ? 'You came off' : 'The motorcycle fell over'); });
  }
  control(dt, c) {
    super.control(dt, c); const v = Math.max(1, Math.abs(this.v)), most = Math.min(0.62, Math.atan(this.wb * 7.4 / (v * v))); this.steerTo = clamp(-clamp(c.x, -1, 1) * most, -most, most); if (this.down) this.thr = this.brk = 0;
  }
  action() { if (this.down) { this.boarded(); return; } if (this.on) this.on = false; else this.start(); }
  /** The bars, fork and front wheel all turn about the steering head. */
  frame(dt) {
    super.frame(dt); if (!this.body.isValid()) return; const K = this.skin, M = this.model, h = this.k0, f = M.parts.get('fork'), p = h.head, turn = _m.makeTranslation(...p).multiply(_n.makeRotationAxis(_a.set(...h.axis), this.steer)).multiply(_o.makeTranslation(-p[0], -p[1], -p[2]));
    if (f && !this.gone.has(f)) K.setPart(f.i, rows(turn, M12)); for (const w of this.wheels) if (w.a === 0 && !w.off && w.part) { const m = turn.clone().multiply(_n.makeTranslation(0, w.r0 + clamp(w.u, -0.09, 0.09), w.z)).multiply(_o.makeRotationX(w.roll)).multiply(new THREE.Matrix4().makeTranslation(0, -w.r0, -w.z)); K.setPart(w.part.i, rows(m, M12)); }
    const s = M.parts.get('stand'); if (s && !this.gone.has(s)) K.setPart(s.i, rows(_m.makeTranslation(0.12, 0.27, -0.02).multiply(_n.makeRotationX((1 - this.leg) * 1.45)).multiply(_o.makeTranslation(-0.12, -0.27, 0.02)), M12)); this.person();
  }
  /** Whoever rides is there to see, hands on the grips and feet on the pegs. */
  person() {
    const g = this.g, V_ = g.vehicles, mine = V_.driving === this, id = g.settings.playerModel; if (!mine) { if (this.man) this.man.root.visible = false; return; }
    if (!this.man || this.manId !== id) { if (this.man) this.man.root.removeFromParent(); this.manId = id; this.man = buildCharacter(id, 3); this.prop.group.add(this.man.root); this.pose(this.man); } const B = this.man; B.root.visible = true; const inside = V_.view ? 1 : 0; if (this.wasIn !== inside) { this.wasIn = inside; B.parts.head.traverse((o) => { if (o.isMesh) o.layers.set(inside ? 1 : 0); }); for (const o of B.parts.torso.children) if (o.isMesh) o.layers.set(inside ? 1 : 0); }
    const L = clamp(this.roll * 0.35, -0.3, 0.3); B.parts.torso.rotation.set(0.34 + clamp(this.brk * 0.05 - this.thr * 0.04, -0.05, 0.05), 0, -L * 0.4); B.parts.head.rotation.set(-0.20, this.steer * 0.8, L);
  }
  pose(B) {
    const P = B.parts, s = this.model.h.seat, root = B.root; root.position.set(0, 0.90 - LEG.hip, -0.26); root.rotation.set(0, 0, 0); for (const [k, q] of [['L', 1], ['R', -1]]) { P['thigh' + k].rotation.set(-0.96, 0, q * 0.30); P['shin' + k].rotation.set(1.72, 0, q * -0.18); P['foot' + k].rotation.set(-0.62, 0, 0); } P.torso.rotation.set(0.34, 0, 0); void s; void BODY;
    // the arms find the grips: a short search over shoulder and elbow
    root.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(this.prop.group.matrixWorld).invert(), hand = V(), goal = V(); for (const [k, q] of [['L', 1], ['R', -1]]) {
      const U = P['upperArm' + k], F = P['foreArm' + k], x = [-0.95, q * 0.12, -0.7], miss = () => { U.rotation.set(x[0], 0, x[1]); F.rotation.set(x[2], 0, 0); U.updateMatrixWorld(true); hand.set(0, -0.34, 0).applyMatrix4(F.matrixWorld).applyMatrix4(inv); return hand.distanceTo(goal); }; goal.set(q * 0.345, 1.125, 0.150); let best = miss(), st = 0.3; for (let i = 0; i < 90 && best > 0.004; i++) { let better = false; for (let j = 0; j < 3; j++) for (const d of [st, -st]) { const was = x[j]; x[j] = clamp(was + d, j === 2 ? -2.3 : -2.4, j === 2 ? 0 : 1.2); const e = miss(); if (e < best) { best = e; better = true; } else x[j] = was; } if (!better) st *= 0.6; if (st < 0.004) break; } miss();
    }
  }
  dispose() { if (this.man) { this.man.root.removeFromParent(); this.man = null; } super.dispose(); }
}

/* ------------------------------------------------ the boat ------------------------------------------------ */
const RHO = 1000;
export class Boat extends Car {
  get isBoat() { return true; }
  makeProp(...a) { const p = super.makeProp(...a); this.g.floaters.delete(p.floater); p.floater = null; return p; }
  axles() { this.wb = 7; this.nd = 0; this.flood = 0; this.swim = 0; this.rud = 0; this.push0 = 0; const B = this.model.h.boat, L = []; for (const z of [-6.8, -4.6, -2.4, -0.2, 2, 4.2, 6.2]) for (const s of [1, -1]) { const w = z > 1.2 ? 1 - ((z - 1.2) / 6.6) ** 2.5 : 1; L.push({ x: s * B.beam * w * 0.73, y: 1.25 * Math.max(0, (z - 4.2) / 3.5) ** 2, z, w }); } const n = L.reduce((a, p) => a + p.w, 0); for (const p of L) p.k = this.mass * G / B.wl * p.w / n; this.pts = L; return []; }
  weigh() { const m = this.mass, S = this.S; this.share = []; this.com0 = [0, 1.45, -1.05]; this.I = [m * (2.4 ** 2 + S.L ** 2) / 12, m * (4.4 ** 2 + S.L ** 2) / 12, m * (4.4 ** 2 + 2.6 ** 2) / 12 * 1.2]; this.body.setAdditionalMassProperties(m, { x: 0, y: 1.45, z: -1.05 }, { x: this.I[0], y: this.I[1], z: this.I[2] }, { x: 0, y: 0, z: 0, w: 1 }, true); }
  get afloat() { return this.swim > 0.05; }
  /** The sea as this hull feels it: the level of the map's water, with a low swell running through it. */
  sea(x, z) { const t = waterTop(x, z); if (t < -800) return t; const s = this.g.simTime, k = this.swell ??= MAP.pools.length ? 1 : 0.2; return t + k * (0.055 * Math.sin(x * 0.21 + s * 0.9) + 0.045 * Math.sin(z * 0.17 - s * 0.75 + 1.3) + 0.02 * Math.sin((x + z) * 0.5 + s * 1.9)); }
  springs(h) {
    const S = this.st, R = this.R, B = this.pts, n = B.length; let wet = 0; const full = this.flood; this.onG = 0;
    for (const p of B) {
      const rx = R[0] * p.x + R[1] * p.y + R[2] * p.z, ry = R[3] * p.x + R[4] * p.y + R[5] * p.z, rz = R[6] * p.x + R[7] * p.y + R[8] * p.z, x = this.tx + rx, y = this.ty + ry, z = this.tz + rz, d = this.sea(x, z) - y; p.d = d; if (d <= 0) continue; const q = Math.min(d, 2.3); wet += Math.min(1, d / 0.9); const cx = x - this.cx, cz = z - this.cz, vy = S[1] + S[5] * cx - S[3] * cz, sunk = full * (0.9 + 0.35 * (p.z < 0 ? 1 : 0)); let F = p.k * q * Math.max(0, 1 - sunk) - vy * 1.0 * Math.sqrt(p.k * this.mass / n) * Math.min(1, d); if (F < 0) F *= 0.4; this.hit3(x, y, z, 0, F * h, 0);
      if (vy < -1.4 && !p.was && this.g.simTime > (this.slapT || 0)) { this.slapT = this.g.simTime + 0.25; this.g.map.splash(x, z, Math.min(1.8, -vy * 0.4)); } p.was = d > 0;
    }
    this.swim = wet / n; if (!this.swim) return; const k = Math.min(1, this.swim * 1.2), f = this.fw, fl = Math.hypot(f[0], f[2]) || 1, fx = f[0] / fl, fz = f[2] / fl, sx = fz, sz = -fx, m = this.mass; const vf = S[0] * fx + S[2] * fz;
    // resistance: little along the keel, a great deal across it, felt fore and aft so it also checks the swing
    const drag = (Math.sign(vf) * vf * vf * 235 + vf * 1700) * k * (1 + full * 2); this.hit3(this.cx, this.cy - 0.6, this.cz, -fx * drag * h, 0, -fz * drag * h);
    for (const z of [4.6, -5.2]) { const x = this.cx + fx * z, w = this.cz + fz * z, vs = (S[0] + S[4] * (w - this.cz)) * sx + (S[2] - S[4] * (x - this.cx)) * sz, F = clamp(vs * (5200 + 5200 * Math.abs(vs) + 900 * Math.abs(vf)) * k, -Math.abs(vs) * m * 0.4 / h, Math.abs(vs) * m * 0.4 / h); this.hit3(x, this.cy + 0.15, w, -sx * F * h, 0, -sz * F * h); }
    // lift under the forward sections once she runs
    const lift = Math.min(m * G * 0.22, vf > 0 ? vf * vf * 210 : 0) * k; this.hit3(this.cx + fx * 2.4, this.cy, this.cz + fz * 2.4, 0, lift * h, 0); { const w = Math.exp(-h * 0.55 * k); S[3] *= w; S[5] *= w; }
    // screws and rudders
    const X = this.tx + R[1] * 0.4 + R[2] * -6.8, Y = this.ty + R[4] * 0.4 + R[5] * -6.8, Z = this.tz + R[7] * 0.4 + R[8] * -6.8, deep = this.sea(X, Z) > Y + 0.1; this.rud = near(this.rud, this.steerTo || 0, h * 0.9); this.steer = this.rud; if (deep) { const T = this.push0, wash = Math.max(0, T) / 62000 * 5, u = vf + wash, c = Math.cos(this.rud * 0.5), FL = clamp(this.rud * u * Math.abs(u) * 900, -52000, 52000); this.hit3(X, Y + 0.35, Z, fx * T * c * h, 0, fz * T * c * h); this.hit3(X, this.cy - 0.25, Z, -sx * FL * h, 0, -sz * FL * h); } else this.race = true;
    // at rest she lies to a line
    const mine = this.sys.driving === this, sp = Math.hypot(S[0], S[2]); if (!mine && sp < 0.7) { const A = this.anchor ||= { x: this.cx, z: this.cz, y: this.yaw }, ax = clamp(A.x - this.cx, -2, 2), az = clamp(A.z - this.cz, -2, 2), e = wrap(A.y - this.yaw); S[0] += (ax * 0.22 - S[0] * 0.3) * h; S[2] += (az * 0.22 - S[2] * 0.3) * h; S[4] += (e * 0.25 - S[4] * 0.4) * h; } else if (mine || sp > 1.4) this.anchor = null;
    this.leak(h);
  }
  /** Torn plates let the sea in; the pumps keep up with small holes only. */
  leak(h) {
    if ((this.lt = (this.lt || 0) + h) < 0.25) return; const dt = this.lt; this.lt = 0; let holes = 0; for (const p of this.pts) if (p.d > 0.1) for (const y of [0.35, 1.05]) holes += clamp(this.hurtAt(p.x * 1.25, y, p.z) - 0.35, 0, 0.6); const was = this.flood; this.flood = clamp(this.flood + (holes * 0.02 - (this.dead ? 0 : 0.012)) * dt, 0, 1); if (was < 0.08 && this.flood >= 0.08 && this.sys.driving === this) this.g.ui.toast('She is taking on water'); if (this.flood > 0.55 && this.on) { this.on = false; this.dead = true; if (this.sys.driving === this) this.g.ui.toast('The engine room is flooded'); }
  }
  power(h) {
    const T = this.tune, alive = this.on && !this.dead, th = alive ? this.thr * (this.gear < 0 ? -0.5 : 1) : 0, red = 2300, want = alive ? 620 + (red - 620) * Math.abs(th) ** 0.8 * (this.race ? 1.15 : 1) : 0; this.rpm += (want - this.rpm) * Math.min(1, h * 1.8); this.race = false; this.redline = red; const k = clamp((this.rpm - 620) / (red - 620), 0, 1.1); this.push0 = alive && Math.abs(th) > 0.02 ? Math.sign(th) * k * Math.min(64000, T.kw * 1000 * 0.62 / Math.max(3, Math.abs(this.v))) * (this.gear < 0 ? 0.5 : 1) * (0.4 + this.hp / 100 * 0.6) : 0;
    if (!this.swim) { const S = this.st; this.hit3(this.cx, this.cy, this.cz, -S[0] * this.mass * 0.02 * h, 0, -S[2] * this.mass * 0.02 * h); }
  }
  finish(h) { if (this.swim > 0.05) { this.calm = 0; this.jam = 0; this.sinceHit = 0; this.quiet = 0; } super.finish(h); if (this.swim > 0.05) this.quiet = 0; }
  control(dt, c) { super.control(dt, { ...c, fire: false, fireHold: false, ads: c.ads, down: c.down }); this.gear = c.y < -0.05 && this.v < 1.5 ? -1 : c.y > 0.05 ? 1 : this.gear; if (c.y < -0.05 && this.v >= 1.5) this.thr = 0; this.hand = false; this.brk = 0; this.steerTo = clamp(c.x, -1, 1) * -0.62; if (c.up) this.honk = 0.12; this.g.ride.aim(this, null, dt, c); }
  action() { const b = this.body; if (this.up && this.up[1] < 0.3) { const y = this.yaw, q = _q.setFromAxisAngle(UP, y), t = b.translation(), w = waterTop(t.x, t.z); b.setTranslation({ x: t.x, y: w > -800 ? w - 0.9 : t.y + 2, z: t.z }, true); b.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); return; } if (this.on) this.on = false; else this.start(); }
  /** The hull is solid up to the deck; the cabin is four walls and a roof, with the doorway left open. */
  hollow(add) {
    const R = this.g.RAPIER, S = this.S, C = this.cur, B = this.model.h.boat, D = B.deck, [z0, z1, w, top] = B.cab, o = Car.O, lo = this.model.lo[2], n = 9, dz = S.L / n; for (let i = 0; i < n; i++) { const f = []; for (let s = 0; s < S.n; s++) { const z = S.pts[s * 3 + 2], y = S.pts[s * 3 + 1]; if (z < lo + i * dz - 0.35 || z > lo + (i + 1) * dz + 0.35 || y > D + 1.1 || (y > D + 0.3 && z < 4)) continue; f.push(C[s * 3], Math.min(C[s * 3 + 1], z < 4 ? D + 0.02 : 9), C[s * 3 + 2]); } const x = B.beam * (lo + i * dz > 1.2 ? 1 - ((lo + i * dz - 1.2) / 6.6) ** 2.5 : 1) - 0.05; for (const s of [1, -1]) f.push(s * x, D, lo + i * dz); if (f.length >= 15) try { add(R.ColliderDesc.convexHull(new Float32Array(f)), false); } catch { /* a sliver */ } }
    const slab = (x0, x1, y0, y1, a, b) => { const f = new Float32Array(24); for (let k = 0; k < 8; k++) { const x = k & 1 ? x1 : x0, y = k & 2 ? y1 : y0, z = k & 4 ? b : a; this.bend(x, y, z, o); f[k * 3] = x + o[0]; f[k * 3 + 1] = y + o[1]; f[k * 3 + 2] = z + o[2]; } try { add(R.ColliderDesc.convexHull(f), false); } catch { /* pressed flat */ } }; for (const s of [1, -1]) slab(Math.min(s * w, s * (w - 0.06)), Math.max(s * w, s * (w - 0.06)), D, top, z0, z1); slab(-w, w, D, top, z1 - 0.3, z1); slab(-w, 0.25, D, top, z0, z0 + 0.06); slab(1.05, w, D, top, z0, z0 + 0.06); slab(-w - 0.15, w + 0.15, top, top + 0.1, z0, z1 - 0.4);
  }
  /** Both cannons follow the eye; the one aft shoots over the roof when she fires ahead. */
  turret(dt) {
    super.turret(dt); const T = this.tur, p = this.model.parts.get('cannon2'); if (!T || !p || this.gone.has(p)) return; const e = p.meta.p; T.p2 = near(T.p2 ?? 0, Math.max(T.p, Math.abs(wrap(T.y)) < 0.75 ? 0.42 : -0.2), dt * 1.1); this.skin.setPart(p.i, rows(_m.makeTranslation(...e).multiply(_n.makeRotationY(T.y)).multiply(_o.makeRotationX(-T.p2)).multiply(new THREE.Matrix4().makeTranslation(-e[0], -e[1], -e[2])), M12));
  }
  muzzle2(at, dir) { const T = this.tur, [x, y, z, L] = this.model.h.gun2, q = this.body.rotation(), p = T.p2 ?? 0; dir.set(Math.sin(T.y) * Math.cos(p), Math.sin(p), Math.cos(T.y) * Math.cos(p)); at.set(x, y, z).addScaledVector(dir, L); this.world(at.clone(), at); dir.applyQuaternion(_q.set(q.x, q.y, q.z, q.w)); }
  frame(dt) {
    super.frame(dt); if (!this.body.isValid() || !this.swim) return; const v = Math.abs(this.v), g = this.g, t = this.body.translation(); this.sys.snd.bed('jet', clamp(v / 16, 0, 0.34) + Math.abs(this.push0) / 64000 * 0.08, t, 0.62); if ((this.wk = (this.wk || 0) - dt) > 0 || (v < 1.2 && Math.abs(this.push0) < 4000)) return; this.wk = g.isMobile ? 0.09 : 0.05; const k = clamp(v / 13, 0, 1), foam = (l, vx, vy, s, a, life) => { const p = this.world(l, V()); p.y = this.sea(p.x, p.z) + 0.05; const d = _c.set(vx, 0, 0).applyQuaternion(_q.copy(this.body.rotation())); g.fx.smoke.spawn({ x: p.x, y: p.y, z: p.z, vx: d.x + rand(-0.4, 0.4), vy, vz: d.z + rand(-0.4, 0.4), life, s0: s, s1: s * 3, a0: a, a1: 0, color: [0.90, 0.95, 0.98], drag: 0.8, grav: vy > 0.6 ? 6 : 0, rotV: rand(-1, 1) }); };
    for (const s of [1, -1]) { if (k > 0.12) foam(_a.set(s * 1.5, 0, 4.6 - k * 2.2), s * (1.2 + 3 * k), 0.8 + 2.4 * k, 0.16 + 0.2 * k, 0.16 + 0.30 * k, rand(0.4, 0.9)); foam(_a.set(s * rand(0.2, 1.3), 0, -7.9), 0, rand(0.1, 0.5), 0.3 + 0.3 * k, 0.22 + 0.2 * k, rand(1, 2.4)); } if (Math.random() < 0.3) { const p = this.world(_b.set(rand(-1, 1), 0, -8.2), V()); g.map.splash(p.x, p.z, 0.12 + 0.25 * k); }
  }
}
void _e;
