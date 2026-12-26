// lift.js - the forklift. It steers with the back wheels, has no springs to speak of, and its forks are a solid tool: whatever lies on
// them rides up with the carriage, its weight presses on the front axle, and too much of it lifts the back wheels off the ground.
import * as THREE from 'three';
import { clamp, GROUP, igroups } from './map.js';
import { Car, V, near } from './cars.js';

const G = 9.81, UP = V(0, 1, 0), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _a = V(), _b = V(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), M12 = new Float32Array(12), X1 = V(1, 0, 0);
const rows = (m, o) => { const e = m.elements; o[0] = e[0]; o[1] = e[4]; o[2] = e[8]; o[3] = e[12]; o[4] = e[1]; o[5] = e[5]; o[6] = e[9]; o[7] = e[13]; o[8] = e[2]; o[9] = e[6]; o[10] = e[10]; o[11] = e[14]; return o; };
const CAP = 2500, PIVOT = [0.30, 0.98];

export class Lift extends Car {
  get isLift() { return true; }
  init(...a) {
    super.init(...a); const L = this.L = this.model.h.lift, R = this.g.RAPIER, g = this.g, b = this.fork = g.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.body.translation().x, -40, this.body.translation().z)); this.up1 = 0; this.vup = 0; this.lean = 0; this.leanTo = 0; this.cargo = 0; this.forkCols = [];
    const [x, w, z0, z1, h] = L.fork, box = (hx, hy, hz, px, py, pz, fr) => { const c = g.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(px, py, pz).setFriction(fr).setCollisionGroups(igroups(GROUP.PROP, 0xffff & ~GROUP.STATIC)).setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS), b); g.colliderInfo.set(c.handle, { type: 'prop', prop: this.prop, lift: true }); this.forkCols.push(c); };
    for (const s of [1, -1]) box(w / 2, 0.018, (z1 - z0) / 2 + 0.01, s * x, 0.071, (z0 + z1) / 2 + 0.01, 1.4); box(0.50, 0.54, 0.030, 0, 0.64, z0, 0.6); this.hold(true);
  }
  dispose() { const g = this.g; for (const c of this.forkCols) g.colliderInfo.delete(c.handle); this.forkCols = []; if (this.fork) { g.world.removeRigidBody(this.fork); this.fork = null; } super.dispose(); }
  axles() { const L = super.axles(); for (const w of L) { w.steer = w.a === 0 ? -1.15 : 0; w.rear = w.a === 0; w.B = w.D = 0.035; w.k = w.share * (6.283 * 3.1) ** 2; w.c = 2 * Math.sqrt(w.k * w.share) * 0.9; } this.revT = { ...this.tune, vmax: this.tune.vmax * 3.9 }; return L; }
  /** The mast stands in front of the body and is solid as well. */
  rebuild(keep) { super.rebuild(keep); const g = this.g, R = g.RAPIER, c = g.world.createCollider(R.ColliderDesc.cuboid(0.42, 0.95, 0.08).setTranslation(0, 1.20, 1.0).setDensity(0).setFriction(0.4).setCollisionGroups(igroups(GROUP.PROP, 0xffff & ~GROUP.STATIC)).setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS), this.body); g.colliderInfo.set(c.handle, { type: 'prop', prop: this.prop, lift: true }); this.prop.cols.push(c); }
  power(h) { if (this.gear > 0) this.gear = 6; const T = this.tune; if (this.gear < 0) this.tune = this.revT; this.shift = 0; super.power(h); this.tune = T; if (this.gear > 0) this.gear = 6; }

  /** Where the forks are, for a chassis at this place and turned this way. */
  pose(t, q, o, r) { _q.copy(q); _p.setFromAxisAngle(X1, this.lean); o.set(0, this.up1 - PIVOT[0], -PIVOT[1]).applyQuaternion(_p); o.y += PIVOT[0]; o.z += PIVOT[1]; o.applyQuaternion(_q); o.x += t.x; o.y += t.y; o.z += t.z; r.copy(_q).multiply(_p); }
  hold(hard) { const b = this.body, t = b.translation(); this.pose(t, b.rotation(), _a, _p2); const f = this.fork, q = { x: _p2.x, y: _p2.y, z: _p2.z, w: _p2.w }, p = { x: _a.x, y: _a.y, z: _a.z }; if (hard) { f.setTranslation(p, true); f.setRotation(q, true); } f.setNextKinematicTranslation(p); f.setNextKinematicRotation(q); }

  begin(h) {
    super.begin(h); if (!this.fork) return; const S = this.st, mine = this.auto || this.sys.driving === this;
    // what lies on the forks, and how far forward its weight sits
    if ((this.ct = (this.ct || 0) - h) < 0) { this.ct = 0.12; const on = new Set(), W = this.g.world; let m = 0, z = 0; const look = (c, deep) => W.contactPairsWith(c, (o) => { const i = this.g.colliderInfo.get(o.handle), p = i && i.type === 'prop' && i.prop; if (!p || p === this.prop || p.car || on.has(p) || on.size > 24 || !p.body.isValid() || !p.body.isDynamic()) return; const k = p.body.mass(), l = this.local(p.body.translation(), _b); if (l.y < this.up1 + 0.05) return; on.add(p); m += k; z += k * l.z; p.lifted = this.g.simTime; if (deep) for (const q of p.cols) look(q, deep - 1); }); for (const c of this.forkCols) look(c, 3); this.cargo = m; this.cargoZ = m ? clamp(z / m, 1.2, 2.6) : 1.7; this.on2 = on; if (m && this.vup) for (const p of on) p.body.wakeUp(); }
    if (this.cargo) { const p = this.world(V(0, 0.3, this.cargoZ), _a); this.hit3(p.x, p.y, p.z, 0, -Math.min(this.cargo, 9000) * G * h, 0); }
    // close to a pallet with nothing on them, the forks find the gap under it by themselves
    if (!this.cargo) this.bears = false; else if (this.liftTo > 0 && !this.ghost) this.bears = true;
    const seat = this.ghost && this.liftTo > 0 && this.level != null && !this.level0(); this.seatT = seat ? (this.seatT || 0) + h : 0; const wait = seat && this.seatT < 0.9;
    if (this.sys.driving === this && (!this.liftTo || wait) && !this.bears) { if ((this.lt = (this.lt || 0) - h) < 0) { this.lt = 0.15; let bd = 9; this.level = null; const fy = V(0, 0.071, 1.72).applyQuaternion(_p2.copy(this.fork.rotation())).y + this.fork.translation().y; for (const p of this.g.map.props) { if (!/^pallet$|^wh_load/.test(p.kind) || !p.body.isValid() || !p.size) continue; const l = this.local(p.body.translation(), _b); if (l.z < 0.8 || l.z > 3.9 || Math.abs(l.x) > 0.55 || l.z > bd) continue; const y = this.up1 + p.body.translation().y - p.size.y / 2 + 0.058 - fy; if (Math.abs(y - this.up1) < 0.32) { bd = l.z; this.level = clamp(y, 0, this.L.top); this.gapTop = p.body.translation().y - p.size.y / 2 + 0.106; } } } if (this.level != null) { this.vup = 0; const y = near(this.up1, this.level, h * (wait ? 0.4 : 0.22)); if (y !== this.up1) { this.up1 = y; this.quiet = 0; this.calm = 0; } } } else this.level = null;
    // and slide in without rubbing: they only bear once they are raised
    if ((this.level != null) !== !!this.ghost) { this.ghost = this.level != null; for (const c of this.forkCols.slice(0, 2)) c.setCollisionGroups(this.ghost ? igroups(0, 0) : igroups(GROUP.PROP, 0xffff & ~GROUP.STATIC)); }
    const v = mine && !wait ? (this.liftTo || 0) : 0, heavy = this.cargo > CAP * 1.15 ? 0 : 1 - 0.45 * clamp(this.cargo / CAP, 0, 1), to = v > 0 ? 0.52 * heavy : v < 0 ? -0.50 : 0; this.vup = near(this.vup, to, h * 2.4); const was = this.up1; this.up1 = clamp(this.up1 + this.vup * h, 0, this.L.top); if (this.up1 === was) this.vup = 0; const flat = this.level != null ? clamp(Math.asin(clamp(this.R[5], -1, 1)) - 0.002, this.L.tilt[1], this.L.tilt[0]) : this.leanTo; this.lean = near(this.lean, flat, h * (wait ? 0.25 : 0.10));
    if (Math.abs(this.vup) > 0.02 || this.lean !== this.leanTo) { this.quiet = 0; this.calm = 0; }
    this.tips(h); void S;
  }
  /** Are both ends of the forks inside the gap of the pallet? */
  level0() { const q = _p2.copy(this.fork.rotation()), y = this.fork.translation().y; for (const z of [this.L.fork[2] + 0.1, this.L.fork[3]]) if (V(0, 0.089, z).applyQuaternion(q).y + y > this.gapTop) return false; return true; }
  /** Fork tips against walls, racks and other vehicles: the chassis feels them. */
  tips(h) {
    if (this.ghost) return; const g = this.g, [x, , z0, z1] = this.L.fork, R = this.R, st = this.st; if (Math.hypot(st[0], st[2]) < 0.05 && Math.abs(st[4]) < 0.05) return; const ray = this.sys.ray, n = 4, len = z1 - z0 + 0.12, mine = this.prop;
    for (const s of [1, -1]) {
      const y = 0.08 + this.up1, o = this.world(V(s * x, y, z0 - 0.12), _a), d = _b.set(R[2], R[5], R[8]); ray.origin.x = o.x; ray.origin.y = o.y; ray.origin.z = o.z; ray.dir.x = d.x; ray.dir.y = d.y; ray.dir.z = d.z;
      const hit = g.world.castRayAndGetNormal(ray, len + 0.12, true, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.body, (c) => { const i = g.colliderInfo.get(c.handle); if (!i || i.type === 'static') return true; const p = i.prop; return !!p && p !== mine && !i.flap && (!!p.car || !!p.still || !!p.machine); }); if (!hit) continue; const t = hit.timeOfImpact ?? hit.toi, N = hit.normal; if (N.y > 0.6) continue; const i = g.colliderInfo.get(hit.collider.handle), dn = N.x * d.x + N.y * d.y + N.z * d.z, nx = dn < -0.2 ? N.x : -d.x, ny = dn < -0.2 ? N.y : -d.y, nz = dn < -0.2 ? N.z : -d.z;
      this.rows.push(this.sys.row(this, this.tipS(s), i && i.type === 'prop' ? i.prop : null, hit.collider, o.x + d.x * t, o.y + d.y * t, o.z + d.z * t, nx, ny, nz, d.x, d.y, d.z, len - t, len, h));
    } void n;
  }
  /** The bit of the front of the chassis that takes the push of one fork. */
  tipS(s) { const k = s > 0 ? 'sL' : 'sR'; if (this[k] !== undefined) return this[k]; const P = this.S.pts, F = this.S.face; let b = 0, bd = 1e9; for (let i = 0; i < this.S.n; i++) { if (F[i] !== 0) continue; const d = Math.hypot(P[i * 3] - s * 0.3, P[i * 3 + 1] - 0.45); if (d < bd) { bd = d; b = i; } } return this[k] = b; }
  finish(h) {
    super.finish(h); if (!this.fork) return; const b = this.body, t = b.translation(), v = b.linvel(), w = b.angvel(), q = _q2.copy(b.rotation()), c = _a.set(...this.com0).applyQuaternion(q), cx = t.x + c.x + v.x * h, cy = t.y + c.y + v.y * h, cz = t.z + c.z + v.z * h, a = Math.hypot(w.x, w.y, w.z) * h; if (a > 1e-7) q.premultiply(_p2.setFromAxisAngle(_b.set(w.x, w.y, w.z).normalize(), a)); c.set(...this.com0).applyQuaternion(q); const T = { x: cx - c.x, y: cy - c.y, z: cz - c.z };
    this.pose(T, q, _a, _p2); this.fork.setNextKinematicTranslation({ x: _a.x, y: _a.y, z: _a.z }); this.fork.setNextKinematicRotation({ x: _p2.x, y: _p2.y, z: _p2.z, w: _p2.w });
  }
  wakeUp() { super.wakeUp(); if (this.on2) for (const p of this.on2) if (p.body && p.body.isValid()) p.body.wakeUp(); }

  control(dt, c) {
    super.control(dt, { ...c, fire: false, fireHold: !!c.horn, ads: c.lamp }); if (!this.auto) this.liftTo = c.lift || 0; const v = Math.abs(this.v), most = clamp(0.75 - Math.max(0, v - 1.2) * 0.11, 0.24, 0.75); this.steerTo = -clamp(c.x, -1, 1) * most; if (this.gear > 0) this.gear = 6; if (Math.abs(this.liftTo) > 0) this.quiet = 0;
  }
  action() { if (this.flipped || this.dead || !this.on) { super.action(); return; } const L = this.L.tilt; this.leanTo = this.leanTo < 0 ? L[0] : this.leanTo > 0 ? 0 : L[1]; this.quiet = 0; this.g.ui.toast(this.leanTo < 0 ? 'Forks tilted back' : this.leanTo > 0 ? 'Forks tilted forward' : 'Forks level'); }
  get actionName() { return this.flipped ? 'Flip over' : this.on ? 'Tilt forks' : 'Engine on'; }
  get gearName() { return !this.on ? 'OFF' : this.hand && Math.abs(this.v) < 1 ? 'P' : this.gear < 0 ? 'R' : 'D'; }
  frame(dt) {
    super.frame(dt); if (!this.body.isValid() || !this.fork) return; if (!this.solved) this.hold(false); if (Math.abs(this.vup) > 0.03) this.sys.snd.bed('hyd' in this.sys.snd ? 'hyd' : 'roll', 0.35, this.prop.group.position, this.vup > 0 ? 1.25 : 0.8);
    const u = this.up1, a = this.lean; if (u === this.su && a === this.sa) return; this.su = u; this.sa = a; const K = this.skin, M = this.model, T = _m.makeTranslation(0, PIVOT[0], PIVOT[1]).multiply(_n.makeRotationX(a)).multiply(_n.makeTranslation(0, -PIVOT[0], -PIVOT[1])).clone();
    for (const [k, y] of [['ram0', 0], ['ram1', Math.max(u / 2, u - this.L.free)], ['ramc', u]]) { const p = M.parts.get(k); if (p && !this.gone.has(p)) K.setPart(p.i, rows(_m.copy(T).multiply(_n.makeTranslation(0, y, 0)), M12)); }
  }
}
const _p2 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(); void UP;
