// Industrial vehicles for the scrapyard: grapple excavator, shear, magnet crane and clamp loader.
import * as THREE from 'three';
import { carReady } from './carmodels.js';
import { makeAssetGroup, assetMaterial } from './assets.js';
import { MAP, GROUP, igroups, rand, clamp, ragNames } from './map.js';
import { Device, KINDS } from './devices.js';
import { CarSystem, isCar, carItems, airItems, carName } from './cardrive.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), X1 = V(1, 0, 0), _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion();
const Q = (axis, a, o = new THREE.Quaternion()) => o.setFromAxisAngle(axis, a), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), near = (a, b, m) => a + clamp(b - a, -m, m);
const T0 = V(), DOWN = V(0, -1, 0);
const plain = (v) => ({ x: v.x, y: v.y, z: v.z }), plainQ = (q) => ({ x: q.x, y: q.y, z: q.z, w: q.w });

/** What the Vehicles tab lists. */
export const VEHICLES = {
  veh_grapple: { name: 'Grapple Excavator', kind: 'arm', sfx: '', speed: 4.6, turn: 0.85, tip: 'Grabs, lifts and tears wrecks apart', fire: 'Close / open claw', ads: 'Tear apart' },
  veh_shear: { name: 'Shear Excavator', kind: 'shear', sfx: '_o', speed: 4.2, turn: 0.8, tip: 'Hydraulic shears that cut through hulls', fire: 'Cut', ads: 'Hold open' },
  veh_crane: { name: 'Magnet Crane', kind: 'crane', sfx: '_g', speed: 3.4, turn: 0.7, tip: 'Lifts scrap metal with an electromagnet', fire: 'Magnet on / off', ads: 'Drop everything' },
  veh_wheelloader: { name: 'Clamp Wheel Loader', kind: 'loader', sfx: '', speed: 10, turn: 1.15, tip: 'Rams, scoops and carries with a clamp bucket', fire: 'Close / open clamp', ads: 'Tip the bucket' },
};
for (const [id, d] of Object.entries(VEHICLES)) ragNames.set(id, d.name);
export const vehicleItems = () => Object.entries(VEHICLES).map(([id, d]) => ({ id, name: d.name, cat: 'Industrial', tip: `${d.tip}. Click to load the tool gun` })).concat(carItems()).concat(airItems());

const L1 = 6.85, L2 = 4.5, PIV = [2.28, 0.52];
/** A driver's door: E gets in. */
class Cab extends Device { constructor(s, p) { super(s, p); this.kind = 'vehicle'; this.keepColliders = true; } label() { return this.prop.veh && !this.g.vehicles.driving ? `Drive the ${this.prop.veh.def.name}` : null; } use() { if (this.prop.veh) this.g.vehicles.enter(this.prop.veh); } onHit() { return true; } hurt() {} kill() {} tick() {} }
for (const k of ['veh_tracks', 'veh_tracks_o', 'veh_tracks_g', 'veh_loader']) KINDS[k] = (s, p) => new Cab(s, p);

class Ram {
  constructor(root, r, len) { this.a = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 12), assetMaterial('mc_dark')); this.b = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 1, 10), assetMaterial('mc_steel')); this.len = len; for (const m of [this.a, this.b]) { m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 3).fill(1), 3)); m.castShadow = true; root.add(m); } }
  set(p, q) { const d = _a.copy(q).sub(p), L = d.length() || 1; d.divideScalar(L); const l = Math.min(this.len, L * 0.96); this.a.quaternion.setFromUnitVectors(UP, d); this.b.quaternion.copy(this.a.quaternion); this.a.scale.y = l; this.a.position.copy(p).addScaledVector(d, l / 2); this.b.scale.y = L; this.b.position.copy(p).addScaledVector(d, L / 2); }
}

class Vehicle {
  constructor(sys, id, x, y, z, yaw, spawned) {
    this.sys = sys; this.g = sys.game; this.id = id; this.def = VEHICLES[id]; const g = this.g, k = this.def.kind; this.loader = k === 'loader';
    const p = this.prop = g.map.addProp(this.loader ? 'veh_loader' : 'veh_tracks' + this.def.sfx, x, y + 0.04, z, yaw, spawned); p.veh = this; p.name = this.def.name; this.body = p.body; this.shell();
    this.root = new THREE.Group(); g.map.root.add(this.root); this.bodies = []; this.held = []; this.slew = 0; this.v = 0; this.w = 0; this.claw = 0; this.clawTo = 0; this.lift = 0; this.act = 0; this.cd = 0; this.t = 0; this.rev = 0; this.reach = 6.2; this.h = 2.6; this.spin = 0; this.strain = 0; this.pushT = 0; this.halt = this.naps = 0; this.tread = new Map(); this.sat = false; this.aim = V(0, 0, 0); this.pump = { get pos() { return p.group.position; } }; this.lod();
    const part = (n) => { const o = makeAssetGroup(n); this.root.add(o); return o; };
    if (this.loader) {
      this.arm = part('veh_loader_arm'); this.bucket = part('veh_bucket'); this.clamp = part('veh_clamp'); this.wheels = [[-1.12, 1.72], [1.12, 1.72], [-1.12, -1.55], [1.12, -1.55]].map(([a, b]) => { const o = part('veh_loader_wheel'); o.userData.at = V(a, 0.82, b); return o; }); this.la = -0.06; this.lt = 0; this.rams = [new Ram(this.root, 0.09, 1.3), new Ram(this.root, 0.09, 1.3)];
      this.tool = this.kin([['cub', 1.35, 0.06, 0.68, 0, -0.55, 0.72], ['cub', 1.35, 0.48, 0.06, 0, -0.02, 0], ['cub', 0.05, 0.40, 0.46, -1.35, -0.12, 0.42], ['cub', 0.05, 0.40, 0.46, 1.35, -0.12, 0.42]]);
    } else {
      this.house = part('veh_house' + this.def.sfx); this.hb = this.kin([['cub', 1.45, 0.9, 1.7, 0, 0.95, -1.2]]);
      if (k === 'crane') { this.lattice = part('veh_lattice'); this.bb = this.kin([['cub', 0.5, 0.5, 5.4, 0, 0, 5.4]]); this.mag = part('veh_magnet'); this.tool = this.kin([['cyl', 0.2, 0.95, 0, 0, 0]]); this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), new THREE.MeshStandardMaterial({ color: '#26282b', roughness: 0.6 })); this.root.add(this.cable); this.m = null; this.mv = V(); this.reach = 7; }
      else {
        this.boom = part('veh_boom' + (k === 'shear' ? '_o' : '')); this.stick = part('veh_stick' + (k === 'shear' ? '_o' : '')); this.rams = [new Ram(this.root, 0.11, 1.9), new Ram(this.root, 0.11, 1.9), new Ram(this.root, 0.10, 1.9)];
        this.bb = this.kin([['cub', 0.32, 0.45, 3.4, 0, 0.7, 3.4]]); this.sb = this.kin([['cub', 0.2, 0.25, 2.6, 0, 0.15, 1.9]]);
        if (k === 'arm') { this.head = part('veh_grab_head'); this.tines = [0, 1, 2, 3, 4].map(() => part('veh_tine')); this.tool = this.kin([['cyl', 0.6, 0.55, 0, -0.6, 0]]); }
        else { this.shear = part('veh_shear_body'); this.jaw = part('veh_shear_jaw'); this.claw = this.clawTo = 0; this.tool = this.kin([['cub', 0.3, 0.35, 1.4, 0, 0, 1.2]]); }
      }
    }
    const f = V(Math.sin(yaw), 0, Math.cos(yaw)); this.slew = 0; this.target = V(x, 0, z).addScaledVector(f, this.reach); this.target.y = 1.5; p.onRemove = ((o) => () => { if (o) o(); this.dispose(); })(p.onRemove); this.solve(0); this.place(true); this.pose();
  }
  /** Hull shapes that clear the ground, and the points where wheels or track rollers carry the weight. */
  shell() {
    const g = this.g, R = g.RAPIER, p = this.prop, b = this.body, L = this.loader; for (const c of p.cols) { g.colliderInfo.delete(c.handle); g.world.removeCollider(c, false); } p.cols.length = 0;
    for (const [hx, hy, hz, x, y, z] of L ? [[1.12, 0.55, 2.7, 0, 1.40, -0.4], [0.68, 0.85, 0.75, 0, 2.3, 0.05], [1.40, 0.42, 0.62, 0, 1.0, 1.72], [1.40, 0.42, 0.62, 0, 1.0, -1.55]] : [[1.62, 0.36, 2.35, 0, 0.82, 0]]) { const c = g.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setDensity(0).setFriction(0.25).setRestitution(0).setCollisionGroups(igroups(GROUP.PROP, 0xffff)).setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS), b); g.colliderInfo.set(c.handle, { type: 'prop', prop: p, hull: true, tracks: !L }); p.cols.push(c); }
    const m = this.mass = L ? 14000 : 19000; b.setAdditionalMassProperties(m, { x: 0, y: L ? 0.85 : 0.7, z: 0 }, { x: m * 2.6, y: m * 2.8, z: m * 1.35 }, { x: 0, y: 0, z: 0, w: 1 }, true); b.setEnabledRotations(true, true, true, true); b.setAngularDamping(0.6); b.setLinearDamping(0.02);
    this.legs = (L ? [[-1.12, 1.72], [1.12, 1.72], [-1.12, -1.55], [1.12, -1.55]] : [-1.3, 1.3].flatMap((x) => [-2.15, -0.75, 0.75, 2.15].map((z) => [x, z]))).map(([x, z]) => ({ x, z, y: null, on: false }));
  }
  lod() { const y = this.g.yard; if (y) y.lods.delete(this.prop); const L = this.prop.lod; if (L) { for (const m of L.far) m.removeFromParent(); this.prop.lod = null; } }
  /** A driven body: it pushes loose things about and is never pushed back itself. */
  kin(list) {
    const R = this.g.RAPIER, b = this.g.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 30, 0)); for (const [t, ...a] of list) { const d = t === 'cub' ? R.ColliderDesc.cuboid(a[0], a[1], a[2]).setTranslation(a[3], a[4], a[5]) : R.ColliderDesc.cylinder(a[0], a[1]).setTranslation(a[2], a[3], a[4]); const c = this.g.world.createCollider(d.setFriction(0.9).setCollisionGroups(igroups(GROUP.PROP, 0xffff)).setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS), b); this.g.colliderInfo.set(c.handle, { type: 'prop', prop: this.prop }); this.bodies.push([b, c]); }
    b.next = (p, q, hard) => { if (hard) { b.setTranslation(plain(p), true); b.setRotation(plainQ(q), true); } b.setNextKinematicTranslation(plain(p)); b.setNextKinematicRotation(plainQ(q)); }; return b;
  }
  get yaw() { const q = this.body.rotation(); return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)); }
  get quat() { const q = this.body.rotation(); return new THREE.Quaternion(q.x, q.y, q.z, q.w); }
  mineOr(i) { return !!i && (i.type === 'player' || !!(i.prop && (i.prop.veh === this || i.prop.heldBy === this))); }
  get load() { let m = 0; for (const o of this.held) if (o.p.body.isValid()) m += o.p.body.mass(); return m; }
  get fwd() { const a = this.yaw; return V(Math.sin(a), 0, Math.cos(a)); }

  /* ------ the arm ------ */
  /** Bring the joints towards where the driver points, no faster than the pumps allow and never through anything solid. */
  solve(dt) {
    if (this.loader) return; const B = this.body.translation(), l = _a.copy(this.target).sub(B).applyQuaternion(_q.copy(this.quat).invert()), crane = !!this.lattice, m = this.load, slack = clamp(1.25 - this.strain * 2.2, 0.06, 1), busy = slack / (1 + m / 6500) * (this.stiff = near(this.stiff || 1, clamp(1.1 - Math.max(this.sys.cars.driving ? 0 : 0, this.crushF || 0) / 260000, 0.22, 1), dt * 4)), tip = (crane ? 5.5 : 7.5) * (m ? 0.55 : 1) * slack;
    const want = Math.atan2(l.x, l.z), d = wrap(want - this.slew), far = Math.hypot(l.x, l.z), lim = crane ? [3.6, 10.8] : this.shear ? [4.4, 12.6] : [3.4, 11.0], r = clamp(far, ...lim), h = l.y; if (!dt) { this.slew = want; this.reach = r; this.h = h; return; }
    const top = Math.min(1.15 * busy, tip / Math.max(3, this.reach)); this.ws = near(this.ws || 0, clamp(d * 2.6, -top, top), dt * 2.4); const was = [this.slew, this.reach, this.h], heavy = m > this.cap;
    this.vr = near(this.vr || 0, clamp((r - this.reach) * 2.4, -3.6 * busy, 3.6 * busy), dt * 9); this.vh = near(this.vh || 0, clamp((h - this.h) * 2.6, -3.2 * busy, heavy ? 0.15 : 3.2 * busy), dt * 9); this.move(was, [wrap(this.slew + this.ws * dt), this.reach + this.vr * dt, this.h + this.vh * dt], dt);
    this.flow = Math.hypot(this.vr, this.vh) + Math.abs(this.ws) * 2;
  }
  get cap() { return this.lattice ? 14000 : this.loader ? 9000 : 8000; }
  /** Try a new set of joints; where something solid is in the way, keep the joints that still can move and lean on it with the rest. */
  move(was, to, dt) {
    const T = this.T ||= {}, from = this.P && this.P.c; if (!from || this.lattice) { [this.slew, this.reach, this.h] = to; return; } let first = null;
    for (const k of [7, 6, 5, 3, 4, 2, 1]) { const j = to.map((v, i) => (k & (1 << i) ? v : was[i])); this.fk(T, ...j); const o = this.blocked(from, T.c, T.tq); if (!o) { [this.slew, this.reach, this.h] = j; if (first) { if (!(k & 1)) this.ws = 0; if (!(k & 2)) this.vr = 0; if (!(k & 4)) this.vh = 0; this.lean(first, from, T0.copy(first.to), dt); } else this.pushT = Math.max(0, this.pushT - dt * 0.3); this.halt = 0; return; } if (!first) { first = o; o.to = T.c.clone(); } }
    // not even standing still is free: the chassis is driving the tool into it
    [this.slew, this.reach, this.h] = was; this.ws = this.vr = this.vh = 0; this.halt = Math.sign(this.v) || 0; this.lean(first, from, first.to, dt);
  }
  probe() { const R = this.g.RAPIER; return this.pr ||= this.loader ? new R.Cuboid(1.25, 0.40, 0.55) : this.shear ? new R.Cuboid(0.26, 0.28, 0.55) : this.lattice ? new R.Cylinder(0.16, 0.85) : new R.Ball(0.42); }
  /** What would the tool run into on its way from a to b? Loose things it simply shoves, unless they are heavy and pinned beneath it. */
  blocked(a, b, q) {
    const d = V().copy(b).sub(a), L = d.length(); if (L < 1e-5) return null; const down = d.y < -0.45 * L, g = this.g; let info = null;
    const hit = g.world.castShape(plain(a), plainQ(q || this.P.tq), plain(d), this.probe(), 0, 1, false, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => { const i = g.colliderInfo.get(c.handle), P = c.parent(); if (this.mineOr(i) || (i && i.prop && i.prop.car)) return false; /* cars fold under the tool instead of stopping it */ if (P && P.isDynamic()) return down && !!(i && i.type === 'prop') && P.mass() > 260; if (this.loader && (!i || i.type === 'static')) { const e = c.halfExtents && c.shapeType() === g.RAPIER.ShapeType.Cuboid ? c.halfExtents() : null; return !(e && e.x > 6 && e.z > 6); } return true; });
    if (!hit) return null; info = g.colliderInfo.get(hit.collider.handle); if (this.loader && (!info || info.type === 'static')) { const n = _c.copy(hit.normal2).applyQuaternion(q || this.P.tq); if (Math.abs(n.y) > 0.5) return null; /* the bucket slides over ground and ramps */ } return { p: info && info.type === 'prop' ? info.prop : null, v: L, d: d.divideScalar(L), at: V().copy(a).addScaledVector(d, this.shear ? 0.5 : 0.45) };
  }
  /** Weight on something solid: a blow breaks it at once, steady pressure crumples it. */
  lean(o, from, to, dt) {
    const v = Math.min(12, o.v / Math.max(dt, 1e-4)), p = o.p, X = this.g.destruction; this.pushT += dt; if (this.cd > 0) return; if (!p || p.machine || p.veh) { if (v > 1.5) { this.cd = 0.3; X.sparks(o.at, UP, 5); X.sound('metal', o.at, 0.5, 1); } return; }
    if (p.still && p.sect) { if (v > 2.2 && Math.abs(this.v) > 2) { const u = this.body.linvel(); this.body.setLinvel({ x: u.x * 0.4, y: u.y, z: u.z * 0.4 }, true); } if (v < 2.2 && this.pushT < 0.22) return; this.pushT = 0; this.cd = 0.2; const s = p.sect; X.rip(p, o.at, { r: this.loader ? 1.5 : 1.1, n: v > 5 ? 3 : v > 2.2 ? 2 : 1, push: Math.min(7, 1 + v), dir: _a.copy(o.d).setY(o.d.y * 0.6 + 0.2), tool: 'impact' }); if (s.plane) s.plane.chop(s, o.at, v > 5 ? 1.5 : v > 2.2 ? 0.7 : this.loader ? 0.4 : 0.25); else if (s.fall && v > 3) s.fall(); this.g.yard.boom(o.at, Math.min(0.6, 0.12 + v * 0.06)); return; }
    if (p.body.isDynamic() && this.pushT > 0.16) { this.pushT = 0; this.cd = 0.14; this.g.wrecks.squeeze(p, o.at, o.d, this.lattice ? 2200 + 200 * v : 15000 + 900 * v, this.loader ? 1.5 : 1.0); } else if (!p.body.isDynamic() && v > 1.5) { this.cd = 0.3; X.sparks(o.at, UP, 5); X.sound('metal', o.at, 0.5, 1); }
  }
  /** Where every link of the arm is for a given turn, reach and height, all in the tilted frame of the chassis. */
  fk(P, slew, reach, h) {
    const t = this.body.translation(); P.base = V(t.x, t.y, t.z); P.q = this.quat; const hq = P.hq = P.q.clone().multiply(Q(UP, slew, _r)); P.house = V(0, 1.23, 0).applyQuaternion(P.q).add(P.base); const piv = P.piv = V(0, PIV[0], PIV[1]).applyQuaternion(hq).add(P.base), flat = this.yaw + slew;
    if (this.lattice) { const a = Math.acos(clamp((reach - PIV[1]) / 11.05, 0.1, 0.97)); P.bq = Q(X1, -a).premultiply(hq); P.tip = V(0, -0.25, 11.05).applyQuaternion(P.bq).add(piv); return P; }
    let wz = reach, wy = h; const c = this.shear ? (this.pitch = clamp(-0.55 - (3.2 - Math.min(3.2, wy)) * 0.10 - clamp((7 - wz) * 0.10, 0, 0.5), -1.25, -0.2)) : 0; if (this.shear) { wz -= 2.75 * Math.cos(c); wy -= 2.75 * Math.sin(c); } else wy += 1.95;
    let y = wy - PIV[0], z = wz - PIV[1], d = Math.hypot(y, z); const D = clamp(d, 3.0, L1 + L2 - 0.12); if (d > 0.01) { y *= D / d; z *= D / d; } d = D;
    const a = Math.atan2(y, z) + Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), b = a - Math.PI + Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1)); P.bq = Q(X1, -a).premultiply(hq);
    P.knee = V(0, 0, L1).applyQuaternion(P.bq).add(piv); P.sq = Q(X1, -b).premultiply(hq); P.tool = V(0, 0, L2).applyQuaternion(P.sq).add(P.knee); P.tq = this.shear ? Q(X1, -c).premultiply(hq) : Q(UP, flat + this.spin); P.c = this.shear ? V(0, 0, 2.75).applyQuaternion(P.tq).add(P.tool) : P.tool.clone().add(_a.set(0, -1.95, 0)); return P;
  }
  /** The bucket of the loader for a lift and a tilt. */
  bk(P, la, lt) { const t = this.body.translation(); P.base = V(t.x, t.y, t.z); P.q = this.quat; P.arm = V(0, 2.15, 1.72).applyQuaternion(P.q).add(P.base); P.aq = Q(X1, -la).premultiply(P.q); P.tool = V(0, -1.36, 2.82).applyQuaternion(P.aq).add(P.arm); P.tq = Q(X1, -la * 0.25 - 0.10 * this.claw - lt).premultiply(P.q); P.c = V(0, 0.05, 0.75).applyQuaternion(P.tq).add(P.tool); return P; }
  place(hard = false) {
    const P = this.P ||= {}; if (this.loader) { this.bk(P, this.la, this.lt); this.tool.next(P.tool, P.tq, hard); return; }
    this.fk(P, this.slew, this.reach, this.h); this.hb.next(P.house, P.hq, hard); this.bb.next(P.piv, P.bq, hard); if (!this.lattice) { this.sb.next(P.knee, P.sq, hard); this.tool.next(P.tool, P.tq, hard); return; }
    if (!this.m || hard) { this.m = P.tip.clone(); this.m.y = Math.max(1.6, P.base.y + this.h + 0.25); this.mv.set(0, 0, 0); } P.tool = this.m.clone(); P.tq = Q(UP, this.yaw + this.slew); this.tool.next(P.tool, P.tq, hard); P.c = P.tool.clone(); P.c.y -= 0.25;
  }
  /** Put the pictures of the parts where the bodies are. */
  pose() {
    const P = this.P, set = (o, p, q) => { o.position.copy(p); o.quaternion.copy(q); }, on = (o, p, q) => V(...o).applyQuaternion(q).add(p); if (!P) return;
    if (this.loader) {
      set(this.arm, P.arm, P.aq); set(this.bucket, P.tool, P.tq); set(this.clamp, on([0, 0.45, 0.02], P.tool, P.tq), Q(X1, -1.15 + this.claw * 1.45, _q).clone().premultiply(P.tq)); for (const [i, w] of this.wheels.entries()) { w.position.copy(w.userData.at).add(_a.set(0, this.legs[i].up || 0, 0)).applyQuaternion(P.q).add(P.base); w.quaternion.copy(P.q).multiply(Q(UP, w.userData.at.z > 0 ? clamp(this.w * 0.35, -0.4, 0.4) : 0, _q)).multiply(Q(X1, this.roll || 0, _r)); }
      for (const [i, s] of [[0, -1], [1, 1]]) this.rams[i].set(on([s * 0.42, 1.25, 1.35], P.base, P.q), on([s * 0.42, -0.45, 1.5], P.arm, P.aq)); return;
    }
    set(this.house, P.house, P.hq);
    if (this.lattice) { set(this.lattice, P.piv, P.bq); set(this.mag, P.tool, P.tq); const d = _b.copy(P.tool).add(_c.set(0, 1.25, 0)).sub(P.tip), L = Math.max(0.05, d.length()); this.cable.position.copy(P.tip).addScaledVector(d, 0.5); this.cable.scale.y = L; this.cable.quaternion.setFromUnitVectors(UP, d.divideScalar(L)); return; }
    set(this.boom, P.piv, P.bq); set(this.stick, P.knee, P.sq); this.rams[0].set(on([-0.32, 0.55, 1.45], P.house, P.hq), on([-0.32, 0.45, 2.6], P.piv, P.bq)); this.rams[1].set(on([0.32, 0.55, 1.45], P.house, P.hq), on([0.32, 0.45, 2.6], P.piv, P.bq)); this.rams[2].set(on([0, 1.66, 3.3], P.piv, P.bq), on([0, 0.30, -0.85], P.knee, P.sq));
    if (this.shear) { set(this.shear, P.tool, P.tq); set(this.jaw, on([0, 0.10, 1.5], P.tool, P.tq), Q(X1, -0.75 * (1 - this.claw) + 0.05, _q).clone().premultiply(P.tq)); return; }
    set(this.head, P.tool, P.tq); this.tines.forEach((o, i) => { const a = Math.PI * 2 * i / 5, q = P.tq.clone().multiply(Q(UP, a, _q)); set(o, on([0, -1.05, 0.52], P.tool, q), q.multiply(Q(X1, -0.62 * (1 - this.claw) + 0.42 * this.claw, _r))); });
  }

  /* ------ driving ------ */
  control(dt, c) {
    const D = this.def, s = D.speed * (c.sprint && c.y > 0 ? 1.45 : 1); this.vt = c.y * s * (c.y < 0 ? 0.7 : 1); this.wt = -c.x * D.turn * (this.loader ? clamp(0.35 + Math.abs(this.v) / 4, 0.35, 1) * (this.v < -0.3 ? -1 : 1) : 1);
    const up = (c.up ? 1 : 0) - (c.down ? 1 : 0); if (this.loader) { this.lv = near(this.lv || 0, up * 0.55, dt * 1.8); this.ltTo = c.adsHold ? -0.95 : 0; } else this.lift = clamp(this.lift + up * 3.2 * dt + (c.wheel || 0) * 0.5, -1.4, 7);
    if (c.fire) this.trigger(); if (c.ads) this.second(); this.shut = c.adsHold; if (!this.loader) this.pointAt(c.eye, c.dir);
  }
  pointAt(o, d) {
    const R = this.g.RAPIER, w = this.g.world, hit = w.castRay(new R.Ray(plain(o), plain(d)), 70, true, undefined, undefined, undefined, undefined, (c) => { const i = this.g.colliderInfo.get(c.handle); return !(i && (i.type === 'player' || (i.prop && (i.prop.veh === this || i.prop.heldBy === this)))); }); const t = this.body.translation();
    if (hit) this.aim.copy(o).addScaledVector(d, hit.timeOfImpact ?? hit.toi); else this.aim.copy(o).addScaledVector(d, 24); this.hitY = hit ? this.aim.y : 0.3; const load = this.held.length ? 1.6 + this.hang : 0; const base = this.lattice ? 0.10 : this.shear ? 0.15 : 0.55;
    // past the end of the arm the claw stays on the line to the target, at a height that suits the ground there
    const dx = this.aim.x - t.x, dz = this.aim.z - t.z, far = Math.hypot(dx, dz), max = this.shear ? 12.6 : 11; let y = this.aim.y; if (far > max + 1) { const k = max / far, e = o.y + d.y * (Math.hypot(t.x + dx * k - o.x, t.z + dz * k - o.z) / Math.max(0.2, Math.hypot(d.x, d.z))); y = clamp(e, 0, 7); }
    this.target.set(this.aim.x, clamp(y + base + load + this.lift, this.lattice ? 0.2 : 0.45, 9.5), this.aim.z);
  }
  /** Weight on wheels or tracks: springs along the hull that also climb rubble, press on wrecks beneath and lean under a load. */
  ride(h, mine) {
    for (const [p, t] of this.tread) if (t < this.g.simTime || !p.body.isValid()) this.tread.delete(p);
    const b = this.body, g = this.g, q = this.quat, t = b.translation(), up = V(0, 1, 0).applyQuaternion(q), v = b.linvel(), w = b.angvel(), com = b.worldCom(), M = this.mass, n = this.legs.length, mw = M / n, W = 12, Z = 0.95, H = 0.95; let on = 0; const R = g.RAPIER;
    for (const l of this.legs) {
      const o = V(l.x, H, l.z).applyQuaternion(q).add(t); let under = null; const hit = g.world.castRay(new R.Ray(plain(o), { x: -up.x, y: -up.y, z: -up.z }), H + 0.55, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => !this.mineOr(g.colliderInfo.get(c.handle)));
      if (!hit) { l.on = false; l.y = null; l.g = undefined; l.up = near(l.up || 0, -0.18, h * 1.5); continue; } const d = hit.timeOfImpact ?? hit.toi, on1 = g.colliderInfo.get(hit.collider.handle), soft = !!(on1 && on1.type === 'prop' && !on1.prop.still && hit.collider.parent().isDynamic() && hit.collider.parent().mass() <= 260); let gy = o.y - d * up.y; if (!soft) l.g = gy; else if (l.g !== undefined) gy = Math.min(gy, l.g + 0.22); /* light things give way underneath */ l.y = l.y === null ? gy : near(l.y, gy, h * (1.0 + Math.abs(this.v) * 0.7)); const s = (o.y - l.y) / Math.max(0.4, up.y); l.on = s < H + 0.22; l.up = clamp(H - s, -0.22, 0.4); if (!l.on) continue; on++;
      const rx = o.x - com.x, ry = o.y - com.y, rz = o.z - com.z, pv = (v.x + w.y * rz - w.z * ry) * up.x + (v.y + w.z * rx - w.x * rz) * up.y + (v.z + w.x * ry - w.y * rx) * up.z, F = mw * clamp(9.81 + W * W * (H - s) - 2 * Z * W * pv, 0, 52); b.applyImpulseAtPoint({ x: up.x * F * h, y: up.y * F * h, z: up.z * F * h }, plain(o), mine);
      const i = g.colliderInfo.get(hit.collider.handle); under = i && i.type === 'prop' && !i.prop.still && i.prop.body.isDynamic() ? i.prop : null; if (under) this.tread.set(under, g.simTime + 0.5); if (under && mine && under.body.mass() <= 260 && !under.wreck) { l.t = (l.t || 0) + h; if (l.t > 0.12) { l.t = 0; this.crush(under, o.addScaledVector(up, -d), DOWN); } } else if (under && under.body.mass() > 260) { l.t = (l.t || 0) + h; if (l.t > 0.22) { l.t = 0; g.wrecks.squeeze(under, o.addScaledVector(up, -d), V(0, -1, 0), F * 0.22, 0.9); } }
    }
    { let lo = 1e9; for (const l of this.legs) lo = Math.min(lo, l.g === undefined ? -1e9 : l.g); if (t.y < lo - 0.25) { b.setTranslation({ x: t.x, y: lo - 0.1, z: t.z }, true); const u = b.linvel(); if (u.y < 0) b.setLinvel({ x: u.x, y: 0, z: u.z }, true); } } // nothing presses it into the ground
    this.on = on / n; this.sat = on === n && this.legs.every((l) => Math.abs(l.up) < 0.12); return up;
  }
  /** Many tonnes on something small. */
  crush(p, at, d) { this.g.destruction.queue.push({ prop: p, h: { point: V().copy(at), dir: V().copy(d), energy: 1100, tool: 'impact' } }); }
  step(h) {
    const b = this.body; if (!b.isValid()) return; const mine = this.sys.driving === this; if (!mine) { this.vt = this.wt = 0; } this.cd -= h; if (mine) this.naps = 0; else if (b.isSleeping() && !this.sat && this.naps < 5) { this.naps++; b.wakeUp(); } const rest = !mine && b.isSleeping();
    if (!rest) {
      const up = this.ride(h, mine), q = this.quat, f = V(0, 0, 1).applyQuaternion(q), r = V(1, 0, 0).applyQuaternion(q), M = this.mass, load = this.load, v = b.linvel(), cur = v.x * f.x + v.y * f.y + v.z * f.z, lat = v.x * r.x + v.y * r.y + v.z * r.z, w = b.angvel(), wy = w.x * up.x + w.y * up.y + w.z * up.z;
      if (this.on > 0.2) {
        const acc = (this.loader ? 7 : 4.5) * M / (M + load) * this.on, tow = load > this.cap ? 0.45 : 1 / (1 + load / 20000 + (this.loader ? (this.shove || 0) / 7000 : 0)), go = this.halt && Math.sign(this.vt) === this.halt ? 0 : (this.vt || 0) * tow; this.v = near(cur, go, (this.halt && !go ? 22 : Math.abs(go) < Math.abs(cur) ? acc * (this.shove && this.loader ? 4 : 1.5) : acc) * h); this.w = near(wy, (this.wt || 0) * tow * (load && this.loader ? 0.65 : 1), 3.0 * h * this.on); const l2 = near(lat, 0, 26 * h * this.on), a = this.v - cur, s = l2 - lat;
        if (mine || Math.abs(cur) + Math.abs(wy) + Math.abs(lat) > 0.01) { b.setLinvel({ x: v.x + f.x * a + r.x * s, y: v.y + f.y * a + r.y * s, z: v.z + f.z * a + r.z * s }, mine); const e = this.w - wy; b.setAngvel({ x: w.x + up.x * e, y: w.y + up.y * e, z: w.z + up.z * e }, mine); const k = -a * M * 0.55, j = s * M * 0.25; b.applyTorqueImpulse({ x: r.x * k + f.x * j, y: r.y * k + f.y * j, z: r.z * k + f.z * j }, mine); }
      } else { this.v = cur; this.w = wy; }
      // the load leans on the machine, but the counterweight always wins in the end
      if (load && this.P && this.P.c) { const c = this.P.c, t = b.translation(), arm = Math.hypot(c.x - t.x, c.z - t.z), air = this.held.some((o) => o.p.body.isValid() && o.p.body.translation().y > o.y0 + 0.2), F = Math.min(load * 9.81, M * 9.81 * 1.0 / Math.max(1, arm)) * (air ? 1 : 0.4); const ax = V(c.x - t.x, 0, c.z - t.z); ax.set(ax.z, 0, -ax.x).multiplyScalar(F * h); b.applyTorqueImpulse({ x: ax.x, y: 0, z: ax.z }, mine); }
      if (up.y < 0.93) { const ax = V().crossVectors(up, UP), k = M * (0.93 - up.y + 0.02) * 60 * h; b.applyTorqueImpulse({ x: ax.x * k, y: ax.y * k, z: ax.z * k }, mine); if (up.y < 0.3) { const y = this.yaw, t = b.translation(); b.setTranslation({ x: t.x, y: t.y + 1.2, z: t.z }, true); b.setRotation(plainQ(Q(UP, y)), true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); for (const l of this.legs) l.y = null; } }
      if (mine) { this.clamber(h, f, up); if (Math.abs(this.vt) > 0.8 && Math.abs(this.v) < Math.abs(this.vt) * 0.4 && !this.halt) { this.jam = (this.jam || 0) + h; if (this.jam > 0.25) { this.jam = 0; const s = Math.sign(this.vt), t = b.translation(), at = V(t.x + f.x * s * 2.1, t.y + 0.7, t.z + f.z * s * 2.1); let n = 0; for (const p of new Set([...this.around(at, 1.5), ...this.around(V(t.x, t.y + 0.45, t.z), 2.1)])) if (p.body.isDynamic() && !p.heldBy && !p.wreck && p.body.mass() < 1500) { if (p.body.mass() <= 260) this.tread.set(p, this.g.simTime + 1.2); if (n++ < 4) this.crush(p, V().copy(p.body.worldCom()).add(V(0, 0.2, 0)), f.clone().multiplyScalar(s).add(V(0, -1.2, 0)).normalize()); } } } else this.jam = 0; }
      this.roll = (this.roll || 0) + this.v * h / 0.82;
    }
    if (mine) this.loader ? this.hoist(h) : this.solve(h); else this.flow = 0; if (this.lattice && !rest) this.swing(h);
    this.claw = near(this.claw, this.clawTo, h * (this.shear ? (this.clawTo ? 2.6 : 1.8) : 2.4)); if (this.shear && this.clawTo && this.claw >= 0.99) { this.cut(); this.clawTo = 0; }
    if (this.want && this.claw > 0.55) { this.want = false; this.grab(); }
    if (mine) this.bite(h); this.grip(h); if (!rest || this.held.length) this.place(); if (mine) this.smash(h);
  }
  /** Hung up on a ledge, a kerb or a canal wall: the machine hauls itself over anything up to about its own wheel height and a half. */
  clamber(h, f, up) {
    const b = this.body, t = b.translation(), s = Math.sign(this.vt || 0), v = b.linvel(); if (!s) { this.stuck = 0; this.top = null; return; }
    if (this.top === null || this.top === undefined) {
      this.stuck = Math.abs(this.vt) > 0.8 && Math.abs(this.v) < 0.5 && !this.halt ? (this.stuck || 0) + h : 0; if (this.stuck < 0.5) return; this.stuck = 0; const R = this.g.RAPIER, hit = this.g.world.castRay(new R.Ray({ x: t.x + f.x * s * 3.4, y: t.y + 2.7, z: t.z + f.z * s * 3.4 }, { x: 0, y: -1, z: 0 }), 2.7, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => { const i = this.g.colliderInfo.get(c.handle); return !i || i.type === 'static'; });
      const y = hit ? t.y + 2.7 - (hit.timeOfImpact ?? hit.toi) : -1e9, low = t.y - Math.sqrt(Math.max(0, 1 - up.y * up.y)) * 2; if (y - low > 0.2 && y - low < 2.4) { this.top = y; this.topT = 3.5; } return;
    }
    this.topT -= h; const low = t.y - Math.sqrt(Math.max(0, 1 - up.y * up.y)) * 2; if (this.topT < 0 || this.legs.every((l) => l.z * s > 0 || (l.y !== null && l.y > this.top - 0.3))) { this.top = null; return; } // the trailing wheels have ground under them
    const y = clamp((this.top + 0.12 - low) * 5, 0, 1.7), k = low > this.top - 0.1 ? 2.2 : 0.5; b.setLinvel({ x: f.x * s * k, y: Math.max(v.y, y), z: f.z * s * k }, true); this.flow = 3;
  }
  /** Lift arm and bucket of the loader, stopped by what they meet. */
  hoist(h) {
    const T = this.T ||= {}, P = this.P, m = this.load, heavy = m > this.cap; if (heavy && this.lv > 0) this.lv *= 0.1; const la = clamp(this.la + (this.lv || 0) * h * clamp(1.2 - this.strain * 2, 0.1, 1) / (1 + m / 12000), -0.08, 0.92), lt = near(this.lt, this.ltTo || 0, h * 1.3); this.flow = Math.abs(this.lv || 0) * 5; if (!P || !P.c) { this.la = la; this.lt = lt; return; }
    this.bk(T, la, lt); let o = this.blocked(P.c, T.c, T.tq); if (!o) { this.la = la; this.lt = lt; this.halt = 0; this.pushT = Math.max(0, this.pushT - h * 0.3); return; } this.bk(T, this.la, this.lt); const still = this.blocked(P.c, T.c, T.tq); if (still) { this.halt = Math.sign(this.v) || this.halt; o = still; } else { this.lv = 0; this.halt = 0; } this.lean(o, P.c, T.c, h);
  }
  /** Loads pull at the grip: what is stuck slows the arm down, and slips out when it is stuck for good. */
  grip(h) {
    let s = 0; const t = this.tool.translation(), q = _q.copy(this.tool.rotation());
    for (const o of this.held.slice()) { if (!this.g.map.props.includes(o.p) || !o.p.body.isValid() || !o.p.body.isDynamic()) { this.drop(o); continue; } const b = o.p.body, e = _a.copy(o.a1).applyQuaternion(q).add(t).distanceTo(_b.copy(o.a2).applyQuaternion(_r.copy(b.rotation())).add(b.translation())); s = Math.max(s, e); o.t = e > 0.8 ? (o.t || 0) + h : 0; if (o.t > 0.25) { this.g.destruction.sound('rip', this.P.c, 1); this.g.destruction.sparks(this.P.c, UP, 10); this.drop(o); if (!this.held.length && !this.lattice) this.clawTo = 0; } }
    this.strain += (s - this.strain) * Math.min(1, h * 12);
  }
  /** Nothing squeezed between steel and ground may be shot away like a pea. */
  calm() {
    const P = this.P; if (!P || !P.c) return; this.lc ||= P.c.clone(); const tv = this.lc.distanceTo(P.c) * 60; this.lc.copy(P.c); let heavy = 0; const push = Math.max(Math.min(9, tv), Math.abs(this.v)), light = 3.5 + push * 1.5, big = 2 + push * 1.15; for (const [c, r] of [[P.c, 1.9], [_c.copy(P.base).setY(P.base.y + 0.8).clone(), 3.0]]) for (const p of this.around(c, r)) { const b = p.body; if (!b.isDynamic() || p.heldBy) continue; if (b.mass() > 400 && c === P.c) heavy += b.mass(); const top = b.mass() > 300 ? big : light, v = b.linvel(), s = Math.hypot(v.x, v.y, v.z); if (s > top) b.setLinvel({ x: v.x * top / s, y: v.y * top / s, z: v.z * top / s }, true); const w = b.angvel(), a = Math.hypot(w.x, w.y, w.z); if (a > 9) b.setAngvel({ x: w.x * 9 / a, y: w.y * 9 / a, z: w.z * 9 / a }, true); }
    this.shove = heavy; // what the tool is leaning on has to be pushed along
    this.people(tv);
  }
  /** Anybody in the way is bowled over, and badly hurt when it goes fast. */
  people(tv) {
    const P = this.P, g = this.g, C = g.characters, b = this.body, v = b.linvel(), sp = Math.hypot(v.x, v.z), inv = this.quat.invert(), base = b.translation(); const was = this.pc ||= P.c.clone(), tool = P.c.clone().sub(was).multiplyScalar(60); was.copy(P.c); if (sp < 1.5 && tv < 2) return;
    for (const n of C.npcs.slice()) {
      if (!n.alive || !n.body || !n.body.isValid()) continue; const t = n.body.translation(), l = _a.set(t.x - base.x, t.y - base.y, t.z - base.z).applyQuaternion(inv); let u = null; if (sp > 1.5 && Math.abs(l.x) < 1.95 && Math.abs(l.z) < 2.9 && Math.abs(l.y) < 1.9) u = V(v.x, 0, v.z); else if (tv > 2 && Math.hypot(P.c.x - t.x, P.c.z - t.z) < (this.loader ? 1.5 : 1.0) && P.c.y > t.y - 0.4 && P.c.y < t.y + 2.4) u = tool; if (!u) continue;
      const s = Math.min(14, u.length()), at = V(t.x, t.y + 1.1, t.z), d = u.clone().normalize(); C.onBulletHit({ type: 'npc', npc: n, part: 'torso' }, { point: at, dir: d, normal: d.clone().negate(), impulse: 20 + s * 4, power: clamp(s / 8, 0.25, 1.3), damage: Math.max(4, (s - 1.5) * 15), blunt: true, byNPC: true, from: V().copy(base) }); if (n.alive) n.toRagdoll('ram', { living: true });
      if (n.ragdoll) for (const q of Object.values(n.ragdoll.parts)) if (q.body.isValid()) q.body.setLinvel({ x: d.x * s * rand(0.85, 1.1), y: 0.8 + s * rand(0.1, 0.22), z: d.z * s * rand(0.85, 1.1) }, true);
    }
  }
  /** The magnet hangs on a cable and swings behind every movement of the boom. */
  swing(h) {
    const P = this.P, m = this.m; if (!P || !m || !P.tip) return; const by = this.body.translation().y, x0 = V(m.x, m.y - 0.25, m.z), len = Math.max(1.0, P.tip.y - (by + this.h + 0.2) - 1.25), top = _a.set(m.x, m.y + 1.25, m.z), k = 9.81 / Math.max(1, len); this.mv.x += ((P.tip.x - top.x) * k - this.mv.x * 0.9) * h; this.mv.z += ((P.tip.z - top.z) * k - this.mv.z * 0.9) * h; const dx = P.tip.x - m.x, dz = P.tip.z - m.z, off = Math.hypot(dx, dz), mx = Math.min(3.2, len * 0.6); m.x += this.mv.x * h; m.z += this.mv.z * h; if (off > mx) { m.x = P.tip.x - dx / off * mx; m.z = P.tip.z - dz / off * mx; }
    let y = P.tip.y - 1.25 - len; const hit = this.g.world.castRay(new this.g.RAPIER.Ray({ x: m.x, y: m.y + 0.2, z: m.z }, { x: 0, y: -1, z: 0 }), 12, true, undefined, undefined, undefined, undefined, (c) => { const i = this.g.colliderInfo.get(c.handle); return !(i && (i.type === 'player' || (i.prop && (i.prop.veh === this || i.prop.heldBy === this)))); }); if (hit && !this.held.length) y = Math.max(y, m.y + 0.2 - (hit.timeOfImpact ?? hit.toi) + 0.21); m.y = near(m.y, Math.max(0.24, y), (this.held.length ? 2.2 : 3.6) * clamp(1.25 - this.strain * 2.2, 0.06, 1) * h);
    { const o = this.blocked(x0, _b.set(m.x, m.y - 0.25, m.z), P.tq); if (o) { this.lean({ ...o, v: o.v }, x0, m, h); m.x = x0.x; m.z = x0.z; if (o.d.y < -0.3) m.y = x0.y + 0.25; this.mv.multiplyScalar(-0.25); } }
    if (this.magnet) { this.pt = (this.pt || 0) - h; if (this.pt <= 0) { this.pt = 0.08; this.attract(0.08); } }
  }

  /* ------ gripping ------ */
  around(c, r) { const g = this.g, out = new Set(); g.world.intersectionsWithShape(plain(c), { x: 0, y: 0, z: 0, w: 1 }, new g.RAPIER.Ball(r), (col) => { const i = g.colliderInfo.get(col.handle); if (i && i.type === 'prop' && !i.prop.veh && !i.prop.machine) out.add(i.prop); return true; }); return [...out]; }
  trigger() {
    const S = (a, b) => { const k = this.sys.cars.snd; k.play('hiss', this.P.c, 0.5, b > a ? 1.5 : 1.2); k.play('clank' + (Math.random() * 3 | 0), this.P.c, 0.7, a > b ? 0.7 : 0.85); };
    if (this.lattice) { this.magnet = !this.magnet; S(this.magnet ? 60 : 120, this.magnet ? 120 : 50, 0.25); if (!this.magnet) this.free(); else this.first = true; this.g.ui.toast(this.magnet ? 'Magnet on' : 'Magnet off'); return; }
    if (this.shear) { if (!this.clawTo && this.claw < 0.35) { this.clawTo = 1; S(110, 70, 0.25); } return; }
    if (this.held.length || this.clawTo) { this.clawTo = 0; this.want = false; this.free(); S(120, 160, 0.2); } else { this.clawTo = 1; this.want = true; S(160, 90, 0.25); }
  }
  second() {
    if (this.lattice) { this.magnet = false; this.free(); return; } if (this.loader || this.shear) return; if (!this.held.length) { this.clawTo = 1; this.want = true; return; }
    const h = this.held[0], X = this.g.destruction, L = X.rip(h.p, this.P.c, { r: 1.7, n: 2, push: 2, joined: true, dir: V(rand(-1, 1), 0.4, rand(-1, 1)) }); if (!L.length) return; this.g.yard.boom(this.P.c, 0.25); this.drop(h); if (h.p.body.isValid()) h.p.body.setLinvel({ x: 0, y: -1.5, z: 0 }, true); const big = L.sort((a, b) => b.body.mass() - a.body.mass())[0]; big.tornFrom = h.p; this.hold(big);
  }
  grab() {
    const c = this.P.c, L = this.around(c, this.loader ? 1.15 : 1.3), X = this.g.destruction; if (!L.length) { X.sound('metal', c, 0.4, 1); return; }
    const d2 = (p) => _a.copy(p.group.position).distanceToSquared(c), dyn = L.filter((p) => p.body.isDynamic()).sort((a, b) => b.body.mass() - a.body.mass() || d2(a) - d2(b)), hulk = L.filter((p) => p.still && p.sect).sort((a, b) => d2(a) - d2(b))[0];
    if (hulk && !(dyn[0] && dyn[0].body.mass() > 250)) { const s = hulk.sect, got = X.rip(hulk, c, { r: 1.5, n: 3, push: 0.4, joined: true, dir: UP }); if (s.plane) s.plane.chop(s, c, 0.5); this.g.yard.boom(c, 0.2); if (got.length) this.hold(got.sort((a, b) => b.body.mass() - a.body.mass())[0]); return; }
    if (!dyn.length) { X.sound('metal', c, 0.6, 1); return; } const p = dyn[0]; this.hold(p); if (p.meta || p.dmg) for (let i = 0; i < 3; i++) { const a = i * 2.1; X.queue.push({ prop: p, h: { point: c.clone().add(_a.set(Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6)), dir: V(-Math.cos(a), -0.5, -Math.sin(a)).normalize(), energy: p.body.mass() > 60 ? 420 : 60, tool: 'impact' } }); }
    for (const q of dyn.slice(1, 4)) if (q.body.mass() < 200) this.hold(q);
  }
  hold(p) {
    const R = this.g.RAPIER, b = p.body; if (p.heldBy || !b.isValid()) return; if (this.g.wrecks.joined(p)) this.g.wrecks.release(p); if (p.frozen) this.g.tools.freezeBody(b, false); const tq = _q.copy(this.tool.rotation()), t = this.tool.translation(), bq = _r.copy(b.rotation()), bt = b.translation(), at = this.P.c; b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); const a1 = _a.copy(at).sub(t).applyQuaternion(tq.clone().invert()), a2 = _b.copy(at).sub(bt).applyQuaternion(bq.clone().invert());
    const J = this.g.world.createImpulseJoint(R.JointData.fixed(plain(a1), { x: 0, y: 0, z: 0, w: 1 }, plain(a2), plainQ(bq.clone().invert().multiply(tq))), this.tool, b, true); J.setContactsEnabled(false); p.heldBy = this; for (const c of p.cols) if (c.isValid()) c.setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS); this.held.push({ p, J, a1: a1.clone(), a2: a2.clone(), y0: bt.y }); this.hang = clamp(p.size ? Math.min(p.size.length() * 0.35, 2.6) : 1, 0.4, 2.6); this.g.destruction.sound('metal', at, 1, 1);
  }
  drop(o) { const i = this.held.indexOf(o); if (i >= 0) this.held.splice(i, 1); o.p.heldBy = null; if (o.J.isValid && !o.J.isValid()) return; if (o.p.body.isValid()) { try { this.g.world.removeImpulseJoint(o.J, true); } catch { /* it went with its body */ } o.p.body.wakeUp(); this.g.wrecks.apart(this.prop, o.p, 0.7); } }
  free() { for (const o of this.held.slice()) this.drop(o); }
  cut() {
    const c = this.P.c, X = this.g.destruction, side = V(1, 0, 0).applyQuaternion(this.P.tq); let n = 0; let bit = false; for (const p of this.around(c, 0.75).slice(0, 3)) { n++; X.snip(p, c, side, 0.85); if (p.sect && p.sect.plane) { if (!bit && (bit = true) && p.sect.plane.chop(p.sect, c, 0.55)) this.g.yard.boom(c, 0.6); } else if (p.still && p.sect && p.sect.fall) { p.sect.bites = (p.sect.bites || 0) + 1; if (p.sect.bites > 3) p.sect.fall(); } } X.sound(n ? 'rip' : 'metal', c, 1, 1); if (n) this.g.yard.boom(c, 0.12);
  }
  isMetal(p) { return p.surface === 'metal' || (p.meta && p.meta.phys === 'metal') || p.physCls === 'metal'; }
  attract(dt) {
    const c = this.P.c, X = this.g.destruction, L = this.around(_c.copy(c).add(V(0, -0.9, 0)), 2.3); if (this.first && !this.held.length) { const h = this.around(c, 0.7).find((p) => p.still && p.sect); if (h) { this.first = false; const got = X.rip(h, c, { r: 1.4, n: 1, push: 0.3, joined: true, dir: UP }); if (got[0]) this.hold(got[0]); return; } }
    for (const p of L) { if (!p.body.isDynamic() || p.heldBy || p.frozen || !this.isMetal(p)) continue; const t = _a.copy(p.body.translation()), d = V().copy(c).sub(t), l = d.length(), touch = this.around(c, 0.35).includes(p); if (touch && this.held.length < 6) { this.first = false; this.hold(p); continue; } const m = p.body.mass(), f = m * dt * clamp(26 / (0.5 + l * l * 0.35), 4, 26) * (m > 4000 ? 0.4 : 1); p.body.applyImpulse(plain(d.divideScalar(l || 1).multiplyScalar(f)), true); }
  }
  /** The tool against ordinary things: what cannot get out of the way is crushed as far as the steel goes in. */
  bite(h) {
    const P = this.P; if (!P || !P.c || this.lattice) return; const c = P.c, was = this.bc ||= c.clone(), v = _a.copy(c).sub(was).divideScalar(Math.max(h, 1e-4)), sp = v.length(); this.bv = (this.bv ||= V()).lerp(v, 0.35); was.copy(c); this.bt = (this.bt || 0) - h; const g = this.g, S = g.vehicles.cars.snd, closing = this.clawTo > 0.5 && this.claw < 0.97 && this.claw > 0.3;
    // jaws: both sides come in on whatever is held
    if (closing && this.held.length && (this.pt2 = (this.pt2 || 0) - h) <= 0) { this.pt2 = 0.07; const ax = V(1, 0, 0).applyQuaternion(P.tq), up = V(0, 0, 1).applyQuaternion(P.tq); for (const o of this.held.slice(0, 2)) for (const s of [1, -1]) { const at = c.clone().addScaledVector(this.loader ? UP : ax, s * 0.75), d = (this.loader ? UP.clone() : ax.clone()).multiplyScalar(-s); if (o.p.car) o.p.car.press(at, d, 0.11, 1.05); else if (o.p.carBit) o.p.carBit.squash(at, d); else if (g.wrecks.mash(o.p, c.clone().addScaledVector(d, -0.3), d, 0.9, 0.05)) S.bed('crunch', 0.6, c, 1.1); void up; } S.play('dent' + (Math.random() * 4 | 0), c, 0.8, rand(0.6, 0.8)); }
    if (this.bt > 0 || (sp < 0.12 && this.bv.length() < 0.12)) return; this.bt = g.isMobile ? 0.1 : 0.066; const d = V().copy(this.bv).normalize(), e = this.loader ? 0.42 : this.shear ? 0.3 : 0.40, face = c.clone().addScaledVector(d, e), r = this.loader ? 1.35 : 0.62; let hit = 0;
    for (const p of this.around(c, this.loader ? 1.3 : 0.8)) { if (p.heldBy || p.still || !p.body.isDynamic()) continue; if (p.car) { const k = p.car.indent(face, d, this.loader ? 1.25 : 0.72); if (k) { hit = Math.max(hit, k); this.crushF = Math.max(this.crushF || 0, 160000); } continue; } if (p.carBit) { if (d.y < -0.3) p.carBit.flatten(face.y); continue; } if (!p.meta) continue; const k = g.wrecks.mash(p, face, d, r); if (!k) continue; hit = Math.max(hit, k); if (/wood|glass|ceramic|stone/.test(p.physCls || (p.meta && p.meta.phys) || '') || Math.random() < 0.2) this.crush(p, face, d); }
    if (hit) { S.ensure(); S.bed('crunch', clamp(0.4 + hit * 5, 0, 1), c, 0.95); S.play((hit > 0.06 ? 'thud' : 'dent') + (Math.random() * 3 | 0), c, 0.5 + hit * 4, rand(0.7, 0.95)); this.g.destruction.sparks(face, UP, 3); this.crushF = Math.max(this.crushF || 0, 120000); }
  }
  /** What the bucket, claw or hull hits at speed gives way. */
  smash(h) {
    const P = this.P, c = P.c; this.last ||= c.clone(); this.sm = (this.sm || 0) + (this.last.distanceTo(c) / Math.max(h, 1e-4) - (this.sm || 0)) * 0.3; const dir = V().copy(c).sub(this.last); this.last.copy(c); if (this.cd > 0 || this.sys.driving !== this) return; const X = this.g.destruction, v = Math.abs(this.v); if (v < 1.7) return;
    const spots = []; if (Math.abs(this.v) > 1.7) { const f = this.fwd.multiplyScalar(Math.sign(this.v) * 2.9); spots.push([_b.copy(P.base).add(f).setY(1.2).clone(), 1.0]); }
    for (const [at, r] of spots) for (const p of this.around(at, r)) { if (!p.still || !p.sect || this.held.some((o) => o.p === p)) continue; this.cd = 0.45; const s = p.sect, n = dir.lengthSq() > 1e-8 ? dir.normalize() : this.fwd; X.rip(p, at, { r: r + 0.5, n: v > 5 ? 3 : 1, push: Math.min(8, v), dir: _a.copy(n).setY(0.25), tool: 'impact' }); if (s.plane) s.plane.chop(s, at, v > 5 ? 2 : 0.5); else if (s.fall && v > 3) s.fall(); this.g.yard.boom(at, Math.min(0.7, v * 0.1)); return; }
  }
  /** Engine, pumps and exhaust. */
  frame(dt) {
    const D = this.g.devices, mine = this.sys.driving === this; this.rev += ((mine ? 1 : 0) - this.rev) * Math.min(1, dt * 2.5); if (this.rev < 0.03) { D.stopHum(this.prop.dev); D.stopHum(this.pump); if (!mine) return; } const load = Math.min(1, Math.abs(this.v) / this.def.speed + (this.flow || 0) * 0.12); { const S = this.sys.cars.snd; S.ensure(); S.engine(this, 'd', this.P ? this.P.base : this.prop.group.position, 720 + this.rev * 180 + load * 950 + (this.crushF || 0) * 0.001, 0.25 + load * 0.75, 0.85 * this.rev, 1.12); if ((this.flow || 0) > 0.25) S.bed('roll', 0.10 + Math.min(0.25, this.flow * 0.03), this.P ? this.P.c || this.P.base : this.prop.group.position, 1.7 + Math.min(0.6, this.flow * 0.06)); if (Math.abs(this.v) > 0.4 && !this.loader) S.bed('skid', Math.min(0.10, Math.abs(this.v) * 0.03), this.prop.group.position, 0.5); }
    this.t -= dt; if (this.t < 0 && mine) { this.t = 0.09 - load * 0.04; const p = this.loader ? V(0.45, 2.8, -1.9).applyQuaternion(this.P.q).add(this.P.base) : V(0.9, 2.3, -2.0).applyQuaternion(this.P.hq).add(this.P.house); this.g.fx.smoke.spawn({ x: p.x, y: p.y, z: p.z, vx: rand(-0.2, 0.2), vy: rand(0.9, 1.7), vz: rand(-0.2, 0.2), life: rand(0.7, 1.5), s0: 0.1, s1: rand(0.5, 0.9), a0: 0.16 + load * 0.25, a1: 0, color: [0.2, 0.19, 0.18], drag: 1, grav: -0.4, rotV: rand(-0.6, 0.6) }); }
  }
  dispose() { if (this.gone) return; this.gone = true; if (this.sys.driving === this) this.sys.exit(true); this.free(); const D = this.g.devices; D.stopHum(this.pump); for (const [b, c] of this.bodies) { this.g.colliderInfo.delete(c.handle); if (b.isValid()) this.g.world.removeRigidBody(b); } this.root.removeFromParent(); const i = this.sys.list.indexOf(this); if (i >= 0) this.sys.list.splice(i, 1); }
}

export class VehicleSystem {
  constructor(game) { this.game = game; this.list = []; this.driving = null; this.view = 0; this.zoom = 1; this.eye = V(); this.dir = V(); this.cars = new CarSystem(game, this); }
  is(k) { return !!VEHICLES[k] || isCar(k); }
  /** Fetch whatever models a vehicle needs. */
  async ensure(k) { if (isCar(k)) await this.cars.ensure(k); else await this.game.yard.ensure(); }
  ready(k) { return isCar(k) ? carReady(k) : this.game.yard.loaded; }
  name(k) { return isCar(k) ? carName(k) : VEHICLES[k].name; }
  spawn(k, x, y, z, yaw, spawned = false, o) {
    if (isCar(k)) { const c = this.cars.spawn(k, x, y, z, yaw, spawned, o); return c ? c.prop : null; }
    if (!this.game.yard.loaded) { this.game.ui.toast('Still loading the vehicle models'); return null; } const n = this.list.filter((v) => v.prop.spawned).length; if (spawned && n >= 6) { const o = this.list.find((v) => v.prop.spawned && v !== this.driving); if (o) this.game.map.removeProp(o.prop); }
    const v = new Vehicle(this, k, x, y, z, yaw, spawned); this.list.push(v); return v.prop;
  }
  /** Contacts that must not happen: a machine with itself, or with what it holds. */
  ignore(a, b) { if ((a && a.prop && a.prop.car) || (b && b.prop && b.prop.car)) return this.cars.ignore(a, b); if (!a || !b || !a.prop || !b.prop) return false; const v = a.prop.veh, w = b.prop.veh; if ((v && v.tread.has(b.prop)) || (w && w.tread.has(a.prop)) || (a.tracks && b.prop.wreck === 'car') || (b.tracks && a.prop.wreck === 'car')) return true; /* tracks climb on cars and flatten them, and roll over what lies beneath */ return (v && (v === w || b.prop.heldBy === v)) || (w && a.prop.heldBy === w) || a.prop.tornFrom === b.prop || b.prop.tornFrom === a.prop; }
  enter(v, place = null) { if (this.driving) return; const g = this.game; if (g.player.fly) g.setFly(false); if (g.ride && g.ride.car) g.ride.leave(null); if (v.isCar) { const s = place || v.seats.find((p) => p.drive); if (s.who) { g.ui.toast('Somebody is sitting there'); return; } this.k = undefined; this.driving = v; g.carry.drop(true); this.zoom = 1; this.setPlace(s); return; } this.place = null; v.body.wakeUp(); this.k = undefined; this.driving = v; g.carry.drop(true); const p = g.player; p.yaw = v.loader ? v.yaw + Math.PI : v.yaw + v.slew + Math.PI; p.pitch = -0.32; this.zoom = 1; v.lift = 0; g.onDrive(v); if (g.audio.ready) { g.audio.noiseHit(v.prop.group.position, 'bandpass', 300, 1, 0.6, 0.4); } }
  /** Take a seat: at the wheel, as a passenger, or behind a mounted gun. */
  setPlace(s) {
    const v = this.driving, g = this.game, was = this.place, p = g.player; this.place = s; if (this.outer === undefined) this.outer = this.view; if (s.drive) { this.view = was ? this.view : this.outer; if (!was || !was.drive) v.boarded(); } else { if (!was || was.drive) this.outer = this.view; this.view = 1; v.steerTo = 0; }
    p.yaw = wrap(v.yaw + Math.PI + s.yaw); p.pitch = this.view ? -0.06 : -0.16; g.onDrive(v); if (!s.drive) g.ui.toast(s.gun ? `You are on the ${s.title}` : `You are in the ${s.title}`);
  }
  exit(force = false) {
    const v = this.driving; if (!v) return; if (v.isCar) { const s = this.place, g = this.game; this.driving = null; this.place = null; if (!s || !s.drive) this.view = this.outer || 0; const inside = !force && s && g.ride && s.eye && g.ride.stand(v, s); if (!s || s.drive) v.left(inside); if (inside) { const w = v.world(g.ride.p); g.onDrive(null, w); return; } const at = v.wayOut(force, s && s.eye); const p = v.prop.group.position; this.game.onDrive(null, at || V(p.x + 2.5, Math.max(0.05, p.y + 0.1), p.z)); return; } const g = this.game, R = g.RAPIER, t = v.body.isValid() ? v.body.translation() : { x: g.player.position.x, y: 0, z: g.player.position.z }, a = force ? 0 : v.yaw; this.driving = null; let at = null; const shape = new R.Capsule(0.55, 0.32);
    for (const r of [2.9, 4.2, 6]) { for (const k of [1.57, -1.57, Math.PI, 2.3, -2.3, 0.6, -0.6, 0]) { const x = clamp(t.x + Math.sin(a + k) * r, MAP.minX + 1, MAP.maxX - 1), z = clamp(t.z + Math.cos(a + k) * r, MAP.minZ + 1, MAP.maxZ - 1); if (!g.world.intersectionWithShape({ x, y: 1.0, z }, { x: 0, y: 0, z: 0, w: 1 }, shape, R.QueryFilterFlags.EXCLUDE_SENSORS)) { at = V(x, 0.05, z); break; } } if (at) break; }
    g.onDrive(null, at || V(t.x + 3, 3.5, t.z));
  }
  /** Behind-the-cab camera, or the view from the seat. */
  camera(cam, yaw, pitch, dt) {
    if (this.driving.isCar) { this.driving.camera(cam, yaw, pitch, dt, this); return; } const v = this.driving, P = v.P, d = V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); this.dir.copy(d);
    if (this.view) { const s = v.loader ? V(0, 2.95, 0.15).applyQuaternion(P.q).add(P.base) : V(-0.95, 1.75, 0.55).applyQuaternion(P.hq).add(P.house); cam.position.copy(s); }
    else { const o = _a.copy(P.base).add(_b.set(0, 3.4, 0)); const back = (v.loader ? 9.5 : 12.5) * this.zoom, up = V(0, 1.6, 0); const w = _c.copy(d).multiplyScalar(-back).add(up), L = w.length(); w.divideScalar(L); const h = this.game.world.castRay(new this.game.RAPIER.Ray(plain(o), plain(w)), L, true, undefined, undefined, undefined, undefined, (c) => { const i = this.game.colliderInfo.get(c.handle); return !i || i.type === 'static' || !!(i.prop && i.prop.still); }); const k = h ? Math.max(3.4, (h.timeOfImpact ?? h.toi) - 0.5) : L; if (this.k === undefined) this.k = k; this.k = k < this.k ? Math.min(this.k, Math.max(k, this.k - Math.max(0.01, (this.k - k) * Math.min(1, dt * 16)))) : near(this.k, k, dt * 7); cam.position.copy(o).addScaledVector(w, this.k); cam.position.y = Math.max(0.6, cam.position.y); }
    this.eye.copy(cam.position);
  }
  control(dt, c) { const v = this.driving; if (!v) return; if (c.view) { this.view = this.view ? 0 : 1; if (v.isCar) { const p = this.game.player; p.yaw = wrap(v.yaw + Math.PI + (this.place ? this.place.yaw : 0)); p.pitch = this.view ? -0.06 : -0.16; } if (!this.place || this.place.drive) this.outer = this.view; } c.eye = this.eye; c.dir = this.dir; if (v.isCar) { const s = this.place; if (!s || s.drive) v.control(dt, s && v.model.h.water && !v.isBoat ? { ...c, fire: false } : c); else { if (c.ads && !s.gun) v.nextLights(); if (s.gun) this.game.ride.aim(v, s, dt, c); } v.follow2(dt, this.game.player, this); if (c.wheel) this.zoom = clamp(this.zoom - c.wheel * 0.12, 0.6, 2.2); return; } v.control(dt, c); if (this.game.isMobile && v.loader) { const p = this.game.player; this.idle = Math.abs(wrap(p.yaw - (this.ly ?? p.yaw))) > 1e-4 ? 0 : (this.idle || 0) + dt; if (this.idle > 1.1 && v.v > 0.8) p.yaw += wrap(v.yaw + Math.PI - p.yaw) * Math.min(1, dt * 1.3); this.ly = p.yaw; } }
  prePhysics(h) { for (const v of this.list.slice()) v.step(h); this.cars.prePhysics(h); }
  after(h) { const v = this.driving; if (v && !v.isCar && v.body.isValid()) v.calm(); this.cars.after(h); }
  update(dt) { for (const v of this.list) { if (!v.body.isValid()) continue; v.place(); v.pose(); v.frame(dt); } this.cars.update(dt); this.cars.snd.frame(); }
  clear() { if (this.driving) this.exit(true); for (const v of this.list.slice()) this.game.map.removeProp(v.prop); this.cars.clear(); }
}
