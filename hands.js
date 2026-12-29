// hands.js - two free hands in the world. Whatever moves them (VR controllers, tracked fingers, Joy-Cons, a camera), they take hold of
// objects and of people the same way: with a limited strength, at the spot that was touched, and what is let go keeps its speed.
import * as THREE from 'three';
import { GROUP, ALL_GROUPS, igroups, clamp } from './map.js';
import { Arm } from './carry.js';
import { getArchetypeLook } from './characters.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), plain = (v) => ({ x: v.x, y: v.y, z: v.z }), I4 = { x: 0, y: 0, z: 0, w: 1 };
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _q = Q(), _r = Q(), _m = new THREE.Matrix4(), UP = V(0, 1, 0), FWD = V(0, 0, -1);
const HELD = igroups(GROUP.PROP, ALL_GROUPS & ~GROUP.PLAYER), TOUCH = igroups(GROUP.PLAYER, GROUP.PROP | GROUP.RAGDOLL | GROUP.DEBRIS), REACH = igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP);
export const STRENGTH = 480, FAR = 2.8;
/** For a character a hand is stronger than it would be: people can be lifted and swung around with one. */
const PULL = 1500;

/** Speeds of something that is only known by its position, picture after picture. */
export class Track {
  constructor() { this.n = 0; this.v = V(); this.w = V(); this.p = V(); this.q = Q(); this.L = []; this.top = 0; }
  reset() { this.n = 0; this.top = 0; this.v.set(0, 0, 0); this.w.set(0, 0, 0); this.L.length = 0; }
  push(p, q, dt) {
    if (this.n++ && dt > 1e-4) {
      const v = p.clone().sub(this.p).divideScalar(dt); this.top = Math.max(this.top * Math.exp(-dt * 9), Math.min(14, v.length())); _q.copy(this.q).invert().premultiply(q); if (_q.w < 0) { _q.x *= -1; _q.y *= -1; _q.z *= -1; _q.w *= -1; } const s = Math.sqrt(Math.max(1e-9, 1 - _q.w * _q.w)), w = V(_q.x / s, _q.y / s, _q.z / s).multiplyScalar(2 * Math.acos(clamp(_q.w, -1, 1)) / dt); if (v.length() > 25) this.L.length = 0; else this.L.push([dt, v, w]);
      let t = 0, k = 0; this.v.set(0, 0, 0); this.w.set(0, 0, 0); while (this.L.length > 12) this.L.shift(); for (let i = this.L.length - 1; i >= 0 && t < 0.075; i--) { const [d, a, b] = this.L[i]; this.v.addScaledVector(a, d); this.w.addScaledVector(b, d); k += d; t += d; } if (k) { this.v.divideScalar(k); this.w.divideScalar(k); }
    } this.p.copy(p); this.q.copy(q);
  }
}

/** q: fingers point along -z, the thumb side is up (+y). The palm of the right hand faces -x, that of the left +x. */
class Hand {
  constructor(side) { this.side = side; this.s = side === 'R' ? 1 : -1; this.on = false; this.show = true; this.p = V(); this.q = Q(); this.v = V(); this.w = V(); this.curl = 0.25; this.pinch = 0; this.fingers = null; this.held = null; this.S = V(); this.out = V(); this.free = 0; this.hitT = {}; }
  palm(o) { return o.set(-this.s, 0, 0).applyQuaternion(this.q); }
  ahead(o) { return o.copy(FWD).applyQuaternion(this.q); }
}

export class Hands {
  constructor(game) { this.g = game; this.R = new Hand('R'); this.L = new Hand('L'); this.list = [this.R, this.L]; this.bare = false; this.tr = { L: new Track(), R: new Track() }; this.arms = null; this.model = null; this.t = 0; this.ball = [new game.RAPIER.Ball(0.12), new game.RAPIER.Ball(0.2)]; this.palm = new game.RAPIER.Ball(0.055); }
  /** Anything in a hand? The right hand cannot use a weapon meanwhile. */
  get taken() { return !!(this.R.on && this.R.held); }
  get any() { return !!(this.R.held || this.L.held); }
  holds(n) { for (const h of this.list) if (h.held && h.held.npc === n && h.held.kind !== 'npc') return true; return false; }
  props() { const o = []; for (const h of this.list) if (h.held && h.held.prop) o.push(h.held.prop); return o; }
  off(h) { if (h) { this.drop(h); h.on = false; } else for (const k of this.list) this.off(k); }

  /* ------------------------------------------- without a headset ------------------------------------------- */
  /** Hands that a camera or two Joy-Cons move, in front of the eyes. view.R and view.L: { on, p, q, r } seen from the head, base: how the head is turned. */
  front(dt, view, base) {
    const g = this.g, c = g.camera, W = g.weapons, car = g.vehicles.driving, gun = !!W.cur && !this.bare && !g.carry.busy && !car && !g.friends.cuffed, Y = (this.Y ||= Q()).setFromAxisAngle(UP, g.player.yaw);
    for (const h of this.list) {
      const o = view[h.side], T = this.tr[h.side]; if (!o.on || car) { if (h.on) { h.lost = (h.lost || 0) + dt; if (car || h.lost > 0.5 || !h.held) { this.off(h); T.reset(); } } continue; } h.lost = 0; if (dt > 0) T.push(o.p, o.q, dt); h.on = h.show = true; h.top = T.top; h.p.copy(o.p).applyQuaternion(base).add(c.position); h.q.copy(base).multiply(o.q); h.v.copy(T.v).multiplyScalar(1.25).applyQuaternion(base); h.v.x += g.player.velocity.x; h.v.z += g.player.velocity.z; const sp = T.v.length(); h.quick = (h.quick || 0) * Math.exp(-dt * 3.5); if (sp > h.quick) { h.quick = sp; (h.flick ||= V()).copy(T.v).multiplyScalar(o.r ? 2.4 : 1.25); if (o.r) h.flick.z -= sp * 2; h.flick.applyQuaternion(base); } /* the camera sees a throw late and only across its picture */ h.w.copy(T.w).applyQuaternion(base);
      h.S.set(h.s * 0.24, -0.34, 0.06).applyQuaternion(Y).add(c.position); h.out.set(h.s, -0.2, 0).applyQuaternion(Y); const r = o.r; h.fingers = r ? r.bend : null; h.curl = r ? (r.bend[1] + r.bend[2] + r.bend[3] + r.bend[4]) / 4 : o.curl ?? 0.25; h.pinch = r ? r.pinch : 0; h.eye = c.position; h.armed = gun && !h.held;
    }
  }
  /** Two Joy-Cons: each hand hangs on an arm that turns with its controller. */
  joy(dt, play) {
    const g = this.g, c = g.ctl, J = c.joy, on = play && J.live && c.S.motion === 'hands' && !(g.handcam && g.handcam.on) && !g.vr.on && !g.player.dead; if (!on) { if (this.jv) { this.jv = null; this.off(); this.bare = false; } return; } if (!this.jv) { this.jv = { L: { p: V(), q: Q() }, R: { p: V(), q: Q() } }; this.bare = true; }
    const v = this.jv, d = J.device().v; for (const s of ['L', 'R']) { v[s].on = J.arm(s, v[s].p, v[s].q); v[s].curl = Math.max(0.15, s === 'R' ? d.RB || 0 : d.LT || 0); } this.front(dt, v, (this.B ||= Q()).setFromAxisAngle(UP, g.player.yaw));
  }
  /** Buttons and gestures that belong to these hands. true: done here. */
  act(a, on) {
    if (a === 'bare') { if (on && !this.R.held) this.bare = !this.bare; return true; } if (!this.R.on && !this.L.on) return a === 'grabR' || a === 'grabL'; if (a === 'grabR' || a === 'grabL') { const h = a === 'grabR' ? this.R : this.L; if (on) this.grab(h, 3.4); else this.drop(h); return true; }
    if (a === 'grab' && this.any) { if (on) for (const h of this.list) this.drop(h); return true; } return a === 'fire' && on && (this.bare || !!this.R.held);
  }

  /* ------------------------------------------- finding something ------------------------------------------- */
  can(info, npc = true) {
    if (!info) return false; if (info.type === 'prop') { const p = info.prop, b = p && p.body; return !!(b && b.isValid()) && !p.veh && !p.car && !p.rail && (b.isDynamic() || !!p.frozen || b.isFixed()) && !p.fixed && b.mass() < 420; }
    if (!npc) return false; if (info.type === 'npc') { const n = info.npc; return !!n && n.alive && !n.isPlayer && !(n.net && n.net.player); } return info.type === 'ragdoll' && !!info.npc && !!info.npc.ragdoll && !(info.npc.net && info.npc.net.player);
  }
  /** What this hand would take: first what it touches, then what it points at. far 0: only what it touches. */
  reach(h, far = FAR) {
    const g = this.g, W = g.world, o = h.palm(_a).multiplyScalar(0.035).add(h.p).addScaledVector(h.ahead(_b), 0.03).clone(); let best = null;
    for (const B of this.ball) { W.intersectionsWithShape(plain(o), I4, B, (c) => { const i = g.colliderInfo.get(c.handle); if (!this.can(i) || (i.prop && this.other(h, i))) return true; const q = c.projectPoint(plain(o), true); if (!q) return true; const d = Math.hypot(q.point.x - o.x, q.point.y - o.y, q.point.z - o.z) + (i.type === 'prop' && i.prop.body.mass() > 60 ? 0.05 : 0); if (!best || d < best.d) best = { d, info: i, point: V(q.point.x, q.point.y, q.point.z), near: true, col: c }; return true; }, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, REACH, g.player.collider); if (best) return best; }
    if (!far) return null; const r = g.weapons.raycastRay, q = h.q.clone(); let was = null; if (h.eye) { o.copy(h.eye); q.setFromRotationMatrix(_m.lookAt(h.eye, h.p, UP)); } /* on a flat screen: whatever lies under the hand */
    for (const [x, y] of [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05], [0.1, -0.08], [-0.1, -0.08], [0, -0.16]]) { const f = V(x, y, -1).applyQuaternion(q).normalize(); r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z; r.dir.x = f.x; r.dir.y = f.y; r.dir.z = f.z; const k = W.castRayAndGetNormal(r, far, true, undefined, REACH, g.player.collider); if (!k) continue; const t = k.timeOfImpact ?? k.toi, i = g.colliderInfo.get(k.collider.handle); if (!this.can(i, t < (h.eye ? 1.9 : 1.1))) continue; if (i.type === 'prop' && i.prop.body.mass() > 45 && t > (h.eye ? 1.4 : 0.5)) continue; if (!was || t < was.d - 0.1) was = { d: t, info: i, point: o.clone().addScaledVector(f, t), near: false, col: k.collider }; if (x === 0 && y === 0) break; }
    return was;
  }
  other(h, i) { void h; void i; return false; }

  /* ------------------------------------------- taking and letting go ------------------------------------------- */
  grab(h, far = FAR) {
    if (!h.on || h.held || this.g.player.dead) return false; const c = this.reach(h, far); if (!c) { this.g.audio.ready && this.g.audio.noiseHit(plain(h.p), 'lowpass', 500, 0.6, 0.12, 0.05); return false; } return this.take(h, c);
  }
  take(h, c) {
    const g = this.g, i = c.info; let H = null;
    if (i.type === 'prop') {
      const p = i.prop, b = p.body, both = this.list.find((k) => k !== h && k.held && k.held.prop === p); if (p.frozen || b.isFixed()) g.tools.freezeBody(b, false); if (!b.isDynamic()) return false; if (g.carry.held && g.carry.held.prop === p) g.carry.drop(true); if (g.tools.held && g.tools.held.prop === p) g.tools.release(false); H = { kind: 'prop', prop: p, body: b }; b.wakeUp(); p.held = p.carried = true; g.carry.filter(p, HELD); if (!both) g.carry.sound(p, 0.3); const s = g.carry.rate(p).size; h.fit = s ? (s[0] < 0.055 ? 0.95 : s[0] < 0.1 ? 0.7 : s[0] < 0.2 ? 0.42 : 0.18) : 0.4;
    } else if (i.type === 'npc') {
      const n = i.npc, part = i.part || n.classify(c.point); if (g.friends) g.friends.nudged(n, h.palm(_a).clone().multiplyScalar(0.2)); if (g.audio.ready) g.audio.noiseHit(plain(c.point), 'lowpass', 700, 0.8, 0.3, 0.07); H = { kind: 'npc', npc: n, part, t0: g.simTime }; const o = n.parts && n.parts[part]; if (o) { o.updateWorldMatrix(true, false); H.on = o; H.at = o.worldToLocal(c.point.clone()); } else H.at = c.point.clone(); h.fit = 0.62;
    } else { const n = i.npc, part = i.part && n.ragdoll.parts[i.part] ? i.part : this.partOf(n, c.point); H = { kind: 'rag', npc: n, part, body: n.ragdoll.parts[part].body }; if (g.tools.frozen.has(H.body) || H.body.isFixed()) g.tools.freezeBody(H.body, false); H.body.wakeUp(); if (g.audio.ready) g.audio.noiseHit(plain(c.point), 'lowpass', 600, 0.8, 0.3, 0.07); h.fit = 0.62; }
    H.t = 0; H.far = 0; h.held = H; h.fist = 0; if (H.body) this.hook(h, H, c.point, c.near); if (g.ctl) g.ctl.touch && g.ctl.touch(h.side, 0.35, 35); return true;
  }
  partOf(n, p) { let b = 'torso', d = 9; for (const [k, q] of Object.entries(n.ragdoll.parts)) { if (!q.body.isValid()) continue; const t = q.body.translation(), e = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z); if (e < d) { d = e; b = k; } } return b; }
  /** Remember where on the thing the hand sits, and how it is turned in it. A thing from further away comes to the palm. */
  hook(h, H, at, near) { const t = H.body.translation(), r = H.body.rotation(); _q.set(r.x, r.y, r.z, r.w); H.a = (near ? h.p.clone() : at.clone()).sub(_a.set(t.x, t.y, t.z)).applyQuaternion(_r.copy(_q).invert()); H.rel = h.q.clone().invert().multiply(_q); H.m = H.body.mass(); H.pull = near ? 0 : 1; }
  /** A person who was held by the arm while standing is pulled off their feet: from now on the body is what the hand holds. */
  topple(h) {
    const g = this.g, H = h.held, n = H.npc, w = H.on ? H.on.localToWorld(H.at.clone()) : H.at.clone(); if (n.net) { /* the host lets them fall; the hand waits for it */ if (w.distanceTo(h.p) > 1.4) h.held = null; else if (!(H.ask > g.simTime)) { H.ask = g.simTime + 0.6; g.net.topple(n, 'grabbed'); } return; } n.toRagdoll('grabbed', { living: true }); if (!n.ragdoll) { h.held = null; return; } const part = n.ragdoll.parts[H.part] ? H.part : 'torso'; const N = (h.held = { kind: 'rag', npc: n, part, body: n.ragdoll.parts[part].body, t: 0, far: 0 }); this.hook(h, N, w, false); N.rel = null;
  }
  drop(h, quiet) {
    const H = h.held; if (!H) return; h.held = null; h.free = 0.35; const g = this.g, b = H.body, v = _a.copy(h.eye && h.flick && h.quick > 0.7 ? h.flick : h.v), l = v.length();
    if (H.kind === 'prop') {
      const p = H.prop, still = this.list.some((k) => k.held && k.held.prop === p); if (still) { for (const k of this.list) if (k.held && k.held.prop === p) this.hook(k, k.held, k.p, true); return; } if (!b.isValid()) { p.held = p.carried = false; return; } g.carry.release(p, 0.05);
      const k = Math.min(1, 9 / Math.max(1, H.m)), u = b.linvel(); if (l > 17) v.multiplyScalar(17 / l); v.multiplyScalar(l > 1.2 ? 1.12 : 1); b.setLinvel({ x: u.x + (v.x - u.x) * k, y: u.y + (v.y - u.y) * k, z: u.z + (v.z - u.z) * k }, true); const w = _b.copy(h.w); if (w.length() > 16) w.setLength(16); const z = b.angvel(); b.setAngvel({ x: z.x + (w.x - z.x) * k, y: z.y + (w.y - z.y) * k, z: z.z + (w.z - z.z) * k }, true); if (!quiet && l < 1) g.carry.sound(p, 0.15);
    } else if (H.kind === 'rag' && H.npc.ragdoll && !this.holds(H.npc)) { if (l > 15) v.multiplyScalar(15 / l); if (l > 1.5) for (const q of [...Object.values(H.npc.ragdoll.parts).map((x) => x.body), ...(H.npc.ragdoll.links || [])]) if (q && q.isValid() && q.isDynamic()) { const u = q.linvel(), k = q === b ? 1 : 0.6; q.setLinvel({ x: u.x + (v.x - u.x) * k, y: u.y + (v.y - u.y) * k, z: u.z + (v.z - u.z) * k }, true); } H.npc.daze = Math.max(H.npc.daze || 0, g.simTime + 0.8); }
  }

  /* ------------------------------------------- holding ------------------------------------------- */
  prePhysics(dt) {
    const g = this.g, done = new Set(); this.touch(dt);
    for (const h of this.list) {
      const H = h.held; if (!H) continue; H.t += dt; if (g.player.dead || !h.on) { this.drop(h, true); continue; } if (H.kind === 'npc') { const n = H.npc; if (!n.alive) { if (n.ragdoll) this.topple2(h); else h.held = null; continue; } const w = H.on ? H.on.localToWorld(_a.copy(H.at)) : H.at; const d = w.distanceTo(h.p); if (d > (H.t < 0.15 ? 0.34 : 0.2)) this.topple(h); continue; }
      if (!H.body.isValid() || (H.prop && !g.map.props.includes(H.prop)) || (H.npc && !H.npc.ragdoll)) { h.held = null; if (H.prop) H.prop.held = false; continue; } if (done.has(H.body)) continue; done.add(H.body); const two = this.list.filter((k) => k.held && k.held.body === H.body); this.steer(H, two, dt);
    }
  }
  topple2(h) { const H = h.held, n = H.npc, part = n.ragdoll.parts[H.part] ? H.part : 'torso', w = H.on ? H.on.localToWorld(H.at.clone()) : h.p.clone(), N = (h.held = { kind: 'rag', npc: n, part, body: n.ragdoll.parts[part].body, t: 0, far: 0 }); this.hook(h, N, w, false); N.rel = null; }
  steer(H, L, dt) {
    const g = this.g, b = H.body, t = b.translation(), v = b.linvel(), m = H.kind === 'rag' ? 9 : Math.max(0.05, H.m), h = L[0], r = b.rotation(), now = _r.set(r.x, r.y, r.z, r.w), gQ = Q(), P = V(); for (const k of L) if (k.held.pull > 0) k.held.pull = Math.max(0, k.held.pull - dt * 5);
    if (L.length > 1 && L[0].held.a.distanceTo(L[1].held.a) > 0.06) { // both hands: the line between them turns it
      const A = L[0], B = L[1], a = A.held.a, c = B.held.a; gQ.copy(A.q).multiply(A.held.rel || now); _q.copy(B.q).multiply(B.held.rel || now); gQ.slerp(_q, 0.5); _a.copy(c).sub(a).applyQuaternion(gQ).normalize(); _b.copy(B.p).sub(A.p).normalize(); _q.setFromUnitVectors(_a, _b); gQ.premultiply(_q); P.copy(A.p).add(B.p).multiplyScalar(0.5).sub(_c.copy(a).add(c).multiplyScalar(0.5).applyQuaternion(gQ));
    } else { if (h.held.rel) gQ.copy(h.q).multiply(h.held.rel); else gQ.copy(now); P.copy(h.p).sub(_c.copy(h.held.a).applyQuaternion(h.held.rel ? gQ : now)); }
    const F = (H.kind === 'rag' ? PULL : STRENGTH) * L.length, lift = F / (m * 9.81); b.setGravityScale(H.kind === 'rag' ? 1 : lift > 1.05 ? 0 : 1 - lift * 0.85, true);
    const d = _a.set(P.x - t.x, P.y - t.y, P.z - t.z), far = d.length(); H.gap = far; for (const k of L) { k.held.far = far > (H.kind === 'rag' ? 0.75 : 0.55) + k.held.pull * 3 ? k.held.far + dt : 0; if (k.held.far > 0.45) { this.drop(k); if (g.ctl && g.ctl.touch) g.ctl.touch(k.side, 0.25, 30); return; } }
    d.multiplyScalar(Math.min(22, 0.7 / dt)); const top = 11; if (d.length() > top) d.setLength(top); const hv = _b.set(0, 0, 0); for (const k of L) hv.addScaledVector(k.v, 1 / L.length); d.addScaledVector(hv, 0.55); d.x -= v.x; d.y -= v.y; d.z -= v.z; const cap = Math.min(260, F / m) * dt * (lift > 1.05 || H.kind === 'rag' ? 1.4 : 0.8); if (d.length() > cap) d.setLength(cap); b.setLinvel({ x: v.x + d.x, y: v.y + d.y, z: v.z + d.z }, true);
    if (H.kind === 'rag' && !h.held.rel) { const z = b.angvel(); b.setAngvel({ x: z.x * 0.9, y: z.y * 0.9, z: z.z * 0.9 }, true); return; }
    const e = gQ.multiply(_q.copy(now).invert()); if (e.w < 0) { e.x *= -1; e.y *= -1; e.z *= -1; e.w *= -1; } const an = 2 * Math.acos(clamp(e.w, -1, 1)), sn = Math.sqrt(Math.max(1e-9, 1 - e.w * e.w)), w = Math.min(18, an * 18) / sn, z = b.angvel(), S = H.prop ? g.carry.rate(H.prop).size : null, arm = S ? S[2] : 0.3, k = Math.min(1, dt * (L.length > 1 ? 42 : 30) / (1 + m * arm * (L.length > 1 ? 0.03 : 0.09))); b.setAngvel({ x: z.x + (e.x * w - z.x) * k, y: z.y + (e.y * w - z.y) * k, z: z.z + (e.z * w - z.z) * k }, true);
  }
  /** Empty hands push loose, light things aside: never a vehicle, least of all the one they sit in. */
  touch(dt) {
    const g = this.g; for (const h of this.list) {
      h.free = Math.max(0, h.free - dt); if (!h.on || h.held || h.free > 0 || h.armed || g.vehicles.driving || h.v.lengthSq() < 0.04) continue; const o = _a.copy(h.p).addScaledVector(h.ahead(_b), 0.04).clone(), seen = new Set();
      g.world.intersectionsWithShape(plain(o), I4, this.palm, (c) => {
        const i = g.colliderInfo.get(c.handle), b = c.parent(); if (!i || !b || seen.has(b.handle) || !b.isDynamic() || b.mass() > 60 || (i.type !== 'ragdoll' && !this.can(i, false))) return true; seen.add(b.handle);
        const t = b.translation(), n = _c.set(t.x - o.x, t.y - o.y, t.z - o.z); if (n.lengthSq() < 1e-6) n.copy(h.v); n.normalize().addScaledVector(_d.copy(h.v).normalize(), 0.8).normalize(); const v = b.velocityAtPoint ? b.velocityAtPoint(plain(o)) : b.linvel(), k = h.v.dot(n) - (v.x * n.x + v.y * n.y + v.z * n.z); if (k <= 0) return true; const J = k * Math.min(b.mass(), 5) * 0.8; b.applyImpulseAtPoint({ x: n.x * J, y: n.y * J, z: n.z * J }, plain(o), true); return true;
      }, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, TOUCH, g.player.collider);
    }
  }

  /* ------------------------------------------- striking ------------------------------------------- */
  /** What lies on the way between two points, if it is not in somebody's hand. */
  between(a, b, skip) {
    const g = this.g, d = _d.copy(b).sub(a), l = d.length(); if (l < 0.004) return null; d.divideScalar(l); const r = g.weapons.raycastRay; r.origin.x = a.x; r.origin.y = a.y; r.origin.z = a.z; r.dir.x = d.x; r.dir.y = d.y; r.dir.z = d.z;
    const k = g.world.castRayAndGetNormal(r, l, true, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, REACH, g.player.collider, undefined, (c) => { const i = g.colliderInfo.get(c.handle); return !!i && !(i.prop && (i.prop.held || i.prop === skip)); }); if (!k) return null; const info = g.colliderInfo.get(k.collider.handle); return { t: k.timeOfImpact ?? k.toi, info, live: info.type !== 'static', point: a.clone().addScaledVector(d, k.timeOfImpact ?? k.toi), normal: V(k.normal.x, k.normal.y, k.normal.z), dir: d.clone() };
  }
  /** A fist that moves fast enough lands a punch. */
  punch(h) {
    const g = this.g, s = h.v.length() < 1.6 ? 0 : Math.max(h.v.length(), (h.top || 0) * 0.9); if (!h.on || h.held || h.armed || h.curl < 0.7 || s < 2.4 || (h.hitT.all || 0) > g.simTime) { h.was = null; return; }
    const a = h.was || h.p.clone().addScaledVector(h.v, -0.02), b = h.p.clone().addScaledVector(_e.copy(h.v).normalize(), 0.06), c = this.between(a, b); h.was = h.p.clone(); if (!c || !c.live) return; h.hitT.all = g.simTime + 0.32; const k = clamp(s / 7, 0.2, 1.3);
    g.weapons.blow(c, { k, m: 3.2, v: s, E: 0.5 * 3.2 * s * s, dir: c.dir, sweep: c.dir.clone(), damage: 9, impulse: 26, claw: false, edge: false, bat: false, swiped: true }); if (g.ctl && g.ctl.touch) g.ctl.touch(h.side, Math.min(1, k), 60);
  }
  /** The tool in the hand strikes with the speed its end really has. ends: points along it, from the hand outwards. */
  swing(h, W, ends, dt) {
    const g = this.g, d = W.def, was = h.ends; h.ends = ends.map((e) => e.clone()); if (!was || dt < 1e-4 || (h.hitT.tool || 0) > g.simTime) return; const n = ends.length - 1; let best = null, sp = 0;
    for (let i = n; i >= 1; i--) { const v = ends[i].distanceTo(was[i]) / dt; if (v < 2.6 || v > 60) continue; const c = this.between(was[i], ends[i]); if (c && (!best || (c.live && !best.live))) { best = c; sp = v; if (c.live) break; } }
    if (!best) { const v = ends[n].distanceTo(was[n]) / dt; if (v > 3.4 && v < 60) { const c = this.between(ends[0], ends[n]); if (c && c.live) { best = c; sp = v; best.dir = ends[n].clone().sub(was[n]).normalize(); } } } if (g.map.folk && g.map.folk.swing && sp === 0) { const v = ends[n].distanceTo(was[n]) / dt; if (v > 3.4 && !((h.hitT.folk || 0) > g.simTime)) { h.hitT.folk = g.simTime + 0.3; g.map.folk.swing(ends[0], ends[n].clone().sub(ends[0]).normalize(), ends[0].distanceTo(ends[n])); } } if (!best) return;
    h.hitT.tool = g.simTime + 0.26; const k = clamp(sp / Math.max(4, d.v), 0.12, 1.4); g.net.swing(W.cur); W.blow(best, { k, m: d.m, v: sp, E: d.E * k * k, dir: best.dir, sweep: best.dir.clone(), damage: d.damage, impulse: d.impulse, claw: false, edge: d.edge, bat: W.cur === 'bat', swiped: true }); W.kickRot.v += 1.2 * Math.min(1, k); if (g.sheets) { const s = g.sheets.pick(ends[0], ends[n].clone().sub(ends[0]).normalize(), ends[0].distanceTo(ends[n])); if (s) s.sheet.strike(s.node, best.dir, 0.03, 5); }
  }

  /* ------------------------------------------- how they look ------------------------------------------- */
  look() {
    const g = this.g, id = g.look; if (this.arms && this.model === id) return this.arms; if (this.arms) this.arms.forEach((a) => a.dispose()); const look = getArchetypeLook(id); this.model = id; return (this.arms = [new Arm(g.scene, look, 1), new Arm(g.scene, look, -1)]);
  }
  frame(dt) {
    this.t += dt; for (const h of this.list) if (h.on) this.punch(h); if (!this.arms && !this.R.on && !this.L.on) return; const A = this.look();
    this.list.forEach((h, i) => {
      const a = A[i]; a.root.visible = h.on && h.show && !h.armed && !this.g.player.dead; if (!a.root.visible) return; const H = h.held, n = h.palm(_a).clone(), f = h.ahead(_b).clone(), p = _e.copy(h.p).addScaledVector(n, -0.022); // the inner face of the palm lies a little behind the middle of the grip
      const c = H ? h.fit : h.curl; h.cur = (h.cur ?? c) + (c - (h.cur ?? c)) * Math.min(1, dt * 18); a.place(p, n, f, h.S, h.out); a.pose(h.cur, H ? 0 : h.pinch); if (h.fingers && !H) a.f.forEach(([x, y], j) => { const k = h.fingers[j + 1]; x.rotation.x = -k * 1.15; y.rotation.x = -k * 1.3 - 0.05; });
    });
  }
}
