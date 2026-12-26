// deliveries.js - the traffic of the warehouse. Trucks and forklifts with somebody at the wheel come along the tunnel, climb the ramp, put their
// goods down and leave again. They are ordinary vehicles that are steered along a line; two low robots carry the pallets from truck to shelf side.
import * as THREE from 'three';
import { V, P2, near, clamp, rand } from './scene.js';
import { assetDef, makeAssetGroup, assetMaterial } from './assets.js';

const hyp = Math.hypot, LOADS = ['wh_load_a', 'wh_load_b', 'wh_load_c'], _a = V(), _b = V(), pick = (a) => a[Math.random() * a.length | 0], TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU);
const ARC = Array.from({ length: 13 }, (_, i) => { const a = -P2 + i / 12 * Math.PI; return [-40 - Math.cos(a) * 9, Math.sin(a) * 9]; });
/** Loop round the crew's floor. The third number is how fast to be there. */
const IN = [[366, -2.3, 9], [76, -2.3, 7], [64, -2.3, 5], [14, -2.4, 4.5], [8, -2.8, 3.4], [-1, -6.4, 3], [-8, -9, 3]];
const OUT = [...ARC.map((p) => [...p, 2.8]), [-8, 9, 3.2], [-1, 6.4, 3], [8, 2.8, 3.4], [14, 2.4, 5], [64, 2.3, 6], [76, 2.3, 9], [371, 2.3, 9]];
/** Forklifts turn short, next to the ramp. */
const SHORT = [[-3.6, -5.8, 2.4], [1.2, -1.4, 2.4], [5.2, 1.7, 2.6], [9, 2.5, 3.2], [14, 2.4, 4.8], [64, 2.3, 6], [76, 2.3, 9], [371, 2.3, 9]], TURN = [[8, -2.7, 2.6], [1.5, -2.7, 2], [-0.9, -1.9, 1.7], [-2, 0, 1.6], [-0.9, 1.9, 1.7], [1.5, 2.6, 2]];
const STOP = -27, BAYS = Array.from({ length: 10 }, (_, i) => [-22.6 - i * 2.35, -12.75]), DROP = [[-17.4, -12.4], [-14.2, -12.4], [-11, -12.4]];

/** A driverless stacker: a body on wheels with a short mast, two forks behind it, and a list of things to do. */
class Bot {
  constructor(R, home) {
    this.R = R; const S = R.S, land = S.g.map.land, A = assetMaterial, B = (x, y, z, m, a, b, c, to = null) => { const e = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), typeof m === 'string' ? A(m) : m); e.position.set(a, b, c); e.castShadow = e.receiveShadow = true; (to || g).add(e); return e; }, g = this.e = new THREE.Group(); this.home = home; this.p = V(home[0], 0, home[1]); this.yaw = 0; this.h = 0.09;
    B(0.82, 0.62, 0.56, 'wh_yellow', 0, 0.42, 0.12); B(0.86, 0.16, 0.62, 'wh_dark', 0, 0.12, 0.12); B(0.70, 0.05, 0.46, 'wh_dark', 0, 0.755, 0.12); B(0.40, 0.16, 0.02, 'wh_screen', 0, 0.52, 0.41); for (const s of [1, -1]) { B(0.07, 1.75, 0.09, 'wh_galv', s * 0.30, 0.92, -0.20); B(0.10, 0.06, 0.02, S.m.lite, s * 0.28, 0.24, 0.41); B(0.05, 0.42, 0.03, 'wh_dark', s * 0.18, 0.96, -0.17); } B(0.67, 0.07, 0.09, 'wh_galv', 0, 1.78, -0.20); B(0.14, 0.09, 0.14, 'wh_dark', 0, 0.825, 0.18); this.lamp = B(0.11, 0.07, 0.11, S.m.red, 0, 0.90, 0.18);
    this.fork = new THREE.Group(); B(0.62, 0.34, 0.05, 'wh_dark', 0, 0.12, -0.265, this.fork); for (const s of [1, -1]) B(0.12, 0.045, 1.08, 'steel', s * 0.25, -0.022, -0.82, this.fork); g.add(this.fork); land.add(g); this.k = S.mover([[0.42, 0.45, 0.33, 0, 0.45, 0.10], [0.33, 0.9, 0.06, 0, 0.92, -0.2]]); this.goods = null; this.todo = []; this.D = null; this.place();
  }
  get busy() { return this.todo.length > 0; }
  place() { const e = this.e; e.position.copy(this.p); e.rotation.y = this.yaw; this.fork.position.y = this.h; this.k.b.setNextKinematicTranslation(this.p); this.k.b.setNextKinematicRotation({ x: 0, y: Math.sin(this.yaw / 2), z: 0, w: Math.cos(this.yaw / 2) }); if (this.goods) { this.goods.position.set(this.p.x - Math.sin(this.yaw) * 0.85, this.h - this.goods.userData.lo, this.p.z - Math.cos(this.yaw) * 0.85); this.goods.rotation.set(0, this.yaw, 0); } }
  /** Nobody gets run over by it. */
  held(dx, dz) { const g = this.R.S.g, w = g.player.position; if (w.y > 1.6 || g.vehicles.driving) return false; const x = w.x - this.p.x, z = w.z - this.p.z; return hyp(x, z) < 1.7 && x * dx + z * dz > 0; }
  step(dt) {
    const q = this.todo[0]; this.lamp.visible = !!q && this.R.S.uT.value * 2.5 % 1 < 0.5; if (!q) return; let done = false; const [k, a, b, v] = q;
    if (k === 'go') { const dx = a - this.p.x, dz = b - this.p.z, d = hyp(dx, dz); if (d < 0.015) done = true; else if (!this.held(dx, dz)) { this.s = near(this.s || 0, Math.min(v || 1.25, 0.12 + d * 1.6), dt * 1.4); const s = Math.min(d, this.s * dt); this.p.x += dx / d * s; this.p.z += dz / d * s; } else this.s = 0; }
    else if (k === 'face') { const e = wrap(a - this.yaw); this.s = 0; if (Math.abs(e) < 0.01) { this.yaw = a; done = true; } else this.yaw += clamp(e, -dt * 1.3, dt * 1.3); }
    else if (k === 'lift') { this.h = near(this.h, a, dt * 0.42); done = this.h === a; } else if (k === 'do') done = a(dt) !== false;
    if (done) this.todo.shift(); this.place();
  }
}

export class Rounds {
  constructor(S, roadY, { GATE, FAR }) { this.S = S; this.g = S.g; this.Y = roadY; this.GATE = GATE; this.FAR = FAR; this.list = []; this.next = 4; this.n = 0; this.down = []; this.ray = null; this.max = this.g.isMobile ? 2 : 3; }
  async load() { const C = this.g.vehicles.cars; try { await C.ensure('wh_truck'); await C.ensure('wh_forklift'); this.ok = true; } catch (e) { console.warn('deliveries', e); } this.bots = [new Bot(this, [-49.2, -12.5]), new Bot(this, [-50.8, -12.5])]; }

  /* ------ coming and going ------ */
  send(kind) {
    const g = this.g, C = g.vehicles.cars, lift = kind === 'lift', x = this.FAR - (lift ? 5 : 7), c = C.spawn(lift ? 'wh_forklift' : 'wh_truck', x, this.Y(x) + 0.05, -2.3, -P2, false, {}); if (!c) return null; c.on = true; c.auto = true; c.rpm = 800; c.lights = 1; const D = { c, kind, path: IN, i: 0, st: 'in', t: 0, still: 0, age: 0, goods: [], honk: 0 }; this.list.push(D); this.n++;
    const n = g.characters.spawn('wh_driver', c.world(V(0, 0.4, 0), V()), -P2, { seed: 300 + this.n }); if (n) { const s = c.seats.find((q) => q.drive); g.ride.seat(n, c, s); if (n.seat) { n.seat.keep = true; D.n = n; const m = g.friends.mind(n); m.greeted = true; m.job = 'driver'; m.does = lift ? 'Bringing pallets up from the tunnel. Mind the forks.' : 'Dropping off a load. Then back down the tunnel.'; } }
    if (lift) { c.up1 = 0.32; c.lean = c.leanTo = c.L.tilt[1]; c.hold(true); const k = pick(LOADS), d = assetDef(k).meta, at = c.world(V(0, 0.115 + 0.32 - d.lo[1] + 0.03, 1.72), V()), p = g.map.addProp(k, at.x, at.y, at.z, -P2, false); if (p) { p.home = null; const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -P2).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), c.lean)); p.body.setRotation(q, true); D.load = p; this.strap(D); } }
    else { const M = c.model, nose = M.hi[2]; for (const q of [3.3, 4.7, 6.1]) { const k = pick(LOADS), e = makeAssetGroup(k), lo = assetDef(k).meta.lo[1]; e.position.set(0, 1.10 - lo, nose - q); e.userData.lo = lo; e.userData.kind = k; c.prop.group.add(e); D.goods.push(e); } }
    return D;
  }
  /** The driver keeps the pallet steady on the forks; a hard knock or a hand on it takes it off. */
  strap(D) { const R = this.g.RAPIER, A = D.c.body, B = D.load.body, qa = new THREE.Quaternion().copy(A.rotation()).invert(), l = V().copy(B.translation()).sub(V().copy(A.translation())).applyQuaternion(qa), q = qa.multiply(new THREE.Quaternion().copy(B.rotation())); D.tie = this.g.world.createImpulseJoint(R.JointData.fixed({ x: l.x, y: l.y, z: l.z }, q, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }), A, B, true); D.tied = D.load; D.v0 = 0; }
  free(D) { if (!D.tie) return; if (D.tied.body.isValid() && D.c.body.isValid() && this.g.map.props.includes(D.tied) && this.g.map.props.includes(D.c.prop)) this.g.world.removeImpulseJoint(D.tie, true); D.tie = D.tied = null; }
  /** Out of the job: gone for good, or left standing where it is. */
  drop(D, gone) {
    const g = this.g, c = D.c; this.free(D); this.list = this.list.filter((q) => q !== D); if (D.bot) { const b = D.bot; D.bot = null; b.todo = []; if (b.goods) this.put(b); this.back(b); } if (gone) { if (D.n) { if (D.n.seat) g.ride.unseat(D.n); g.characters.remove(D.n); } if (c.body.isValid()) g.map.removeProp(c.prop); if (D.load && D.load.body.isValid() && g.map.props.includes(D.load) && D.load.body.translation().x > this.GATE) g.map.removeProp(D.load); return; }
    if (c.body.isValid()) { c.auto = false; c.hand = true; for (const e of D.goods) if (e.parent === c.prop.group) { const p = e.getWorldPosition(V()); e.removeFromParent(); const q = g.map.addProp(e.userData.kind, p.x, p.y + 0.02, p.z, c.yaw || 0, false); if (q) q.home = null; } } D.goods = []; if (D.n && D.n.seat) D.n.seat.keep = false;
  }

  /* ------ hands on the wheel ------ */
  /** Follow the line; returns metres left on it. */
  follow(D, dt, end = null) {
    const c = D.c, P = D.path, t = c.body.translation(), v = Math.abs(c.v || 0), lift = D.kind === 'lift', wb = lift ? 1.55 : 4.2, look = lift ? 1.5 + v * 0.45 : 3.4 + v * 0.7; let bi = D.i, bd = 1e9, bk = 0;
    for (let i = D.i; i < Math.min(P.length - 1, D.i + 5); i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-6, k = clamp(((t.x - ax) * dx + (t.z - az) * dz) / L2, 0, 1), d = hyp(ax + dx * k - t.x, az + dz * k - t.z); if (d < bd - 0.01) { bd = d; bi = i; bk = k; } } D.i = bi;
    let need = look, i = bi, k = bk, x = 0, z = 0; for (;;) { const [ax, az] = P[i], [bx, bz] = P[i + 1], L = hyp(bx - ax, bz - az), left = L * (1 - k); if (need <= left || i >= P.length - 2) { const q = Math.min(1.6, k + need / (L || 1)); x = ax + (bx - ax) * q; z = az + (bz - az) * q; break; } need -= left; i++; k = 0; }
    let rest = hyp(P[bi + 1][0] - P[bi][0], P[bi + 1][1] - P[bi][1]) * (1 - bk); for (let q = bi + 1; q < P.length - 1; q++) rest += hyp(P[q + 1][0] - P[q][0], P[q + 1][1] - P[q][1]);
    const l = c.local(_a.set(x, t.y, z), _b), a = Math.atan2(l.x, l.z), str = Math.atan(2 * wb * Math.sin(a) / Math.max(1.2, hyp(l.x, l.z))); let sp = Math.min((P[bi][2] ?? 3) + ((P[bi + 1][2] ?? 3) - (P[bi][2] ?? 3)) * bk, lift ? 4.8 : 9); if (lift && this.g.map && t.x > 10 && t.x < 66) sp = Math.min(sp, D.load ? 2.6 : 3.4); if (end !== null) sp = Math.min(sp, Math.sqrt(2 * 0.9 * Math.max(0, rest - end)) + 0.12);
    const stay = D.st === 'in' && t.x > 11 && this.list.some((q) => { if (q === D || q.kind === D.kind || !q.c.body.isValid()) return false; const x = q.c.body.translation().x; return x < 11 && (lift ? q.st === 'in' : q.st !== 'out' || x < 5); }); let free = this.clear(D, dt); if (stay) free = Math.min(free, Math.max(0, t.x - c.S.L * 0.6 - 11)); if (free < 90) sp = Math.min(sp, Math.sqrt(2 * 1.7 * Math.max(0, free - 1.6))); const x2 = clamp(-str * (lift ? 1.7 : 1.75), -1, 1), e = sp - v; if (sp < 0.12) c.control(dt, { x: x2, y: v > 0.5 ? -1 : 0, up: v < 0.6 }); else c.control(dt, { x: x2, y: e > 0.05 ? clamp(0.25 + e * 0.6 + (t.x > 10 && t.x < 66 && P === IN ? 0.25 : 0), 0, 1) : e < -0.5 ? clamp(e * 0.7, -1, -0.15) : 0 }); if (stay) D.still = 0; else if (v < 0.15 && (sp > 0.3 || free < 3)) D.still += dt; else if (v > 0.4) D.still = 0; return rest;
  }
  /** Distance to whoever or whatever stands in the way. */
  clear(D, dt) {
    D.ct = (D.ct || 0) - dt; if (D.ct > 0) return D.free ?? 99; D.ct = 0.12; const g = this.g, R = g.RAPIER, c = D.c, S = c.S, v = Math.abs(c.v || 0), nose = S.mid + S.L / 2, len = 3 + v * 1.6 + v * v * 0.25, r = (this.ray ||= new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 })), steer = (c.steer || 0) * (D.kind === 'lift' ? -1 : 1); let best = 99, hitp = null; void steer; const mine = D.load, on2 = c.on2, ok = (col) => { const i = g.colliderInfo.get(col.handle); if (!i || i.type === 'static' || i.lift || i.type === 'debris' || i.flap) return false; if (i.type === 'player') return !g.vehicles.driving; const p = i.prop; if (p) { if (p === c.prop || p === mine || (on2 && on2.has(p)) || (!p.car && p.body.isValid() && p.body.mass() < 18)) return false; } if (i.npc && i.npc.seat) return false; return true; };
    for (const x of [-0.42, 0, 0.42]) { const o = c.world(_a.set(x * S.W, 0.75, nose - 0.1), _a), d = c.world(_b.set(x * S.W, 0.75, nose + 0.9), _b).sub(o); r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z; r.dir.x = d.x; r.dir.y = d.y; r.dir.z = d.z; const h = g.world.castRay(r, len + (mine ? 0 : 0), true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, c.body, ok); const hd = h ? h.timeOfImpact ?? h.toi : 99; if (hd < best) { best = hd; const i = g.colliderInfo.get(h.collider.handle); hitp = i && i.prop && !i.prop.car && !i.prop.veh ? i.prop : null; } }
    for (const q of this.list) { if (q === D || !q.c.body.isValid()) continue; const l = c.local(q.c.body.translation(), _b); if (l.z > 0 && l.z < 30 && Math.abs(l.x) < S.W / 2 + q.c.S.W / 2 + (/lower|free|swing/.test(q.st) ? 2.6 : 0.7)) best = Math.min(best, Math.max(0, l.z - nose - q.c.S.L / 2 - (q.kind === 'truck' && /open|unload|shut/.test(q.st) ? 5.2 : /free|swing/.test(q.st) ? 2.4 : 0.6))); } for (const b of this.bots) { const l = c.local(b.p, _b); if (l.z > nose - 0.5 && l.z < nose + 9 && Math.abs(l.x) < S.W / 2 + 0.8) best = Math.min(best, l.z - nose - 0.8); }
    D.jam = best < 2.4 && v < 0.5 ? (D.jam || 0) + 0.12 : 0; if (hitp && D.jam > 5 && !hitp.held) { const h = hitp.body.translation(); if (g.player.position.distanceTo(_a.set(h.x, h.y, h.z)) > 24) { g.map.removeProp(hitp); best = 99; } else if (hitp.body.mass() < 420) D.push = 2.5; } if (D.push > 0) { D.push -= 0.12; if (hitp) best = Math.max(best, 1.9); }
    D.honk -= 0.12; if (best < 3 && v < 0.6 && D.honk <= 0) { D.honk = rand(3.5, 7); this.horn(D); } return D.free = best;
  }
  horn(D) { const g = this.g, t = D.c.body.translation(); if (!g.audio.ready || g.player.position.distanceTo(_a.set(t.x, t.y, t.z)) > 45) return; const f = D.kind === 'lift' ? 520 : 330; for (const k of [1, 1.26]) g.audio.tone({ x: t.x, y: t.y + 1.2, z: t.z }, 'sawtooth', f * k, f * k, 0.10, 0.32, 0, 0.3); if (D.n && Math.random() < 0.4) g.friends.say(D.n, pick(['Coming through!', 'You are standing in the lane.', 'Mind the truck, please.', 'Hey, move over!']), { quiet: true }); }
  beep(D, dt) { D.bp = (D.bp || 0) - dt; if (D.bp < 0) { D.bp = 0.95; const t = D.c.body.translation(), g = this.g; if (g.audio.ready && g.player.position.distanceTo(_a.set(t.x, t.y, t.z)) < 40) g.audio.tone({ x: t.x, y: t.y + 1.5, z: t.z }, 'square', 1230, 1230, 0.045, 0.42, 0, 0.2); } }

  /* ------ one step of every job ------ */
  tick(dt, cam) {
    if (!this.ok || dt <= 0) return; const g = this.g; void cam; this.tidy(dt); let wait = false; for (const D of this.list.slice()) this.step(D, dt); for (const D of this.list) { const x = D.c.body.translation().x; if (x > this.GATE - 26 && (D.st === 'out' || x > this.GATE - 3)) wait = true; } this.S.gate.to = wait ? 1 : 0; for (const b of this.bots) b.step(dt);
    this.next -= dt; if (this.next < 0 && g.alone) { const T = this.list.filter((q) => q.kind === 'truck' && q.st !== 'out').length, F = this.list.filter((q) => q.kind === 'lift' && q.st !== 'out').length, busy = this.list.some((q) => q.c.body.translation().x > this.GATE - 40 && q.path === IN); this.next = 3; if (this.list.length < this.max && !busy) { const lift = T > 0 || (F < 1 && this.n % 2 === 0); if (lift ? F < 1 : T < 1) { this.send(lift ? 'lift' : 'truck'); this.next = rand(16, 30); } } }
  }
  step(D, dt) {
    const g = this.g, c = D.c; if (!c.body.isValid() || !g.map.props.includes(c.prop)) { this.drop(D, false); return; } if (g.vehicles.driving === c || c.dead || c.flipped || c.prop.heldBy || (D.n && (!D.n.alive || !D.n.seat || D.n.seat.q !== c))) { this.drop(D, false); return; } const t = c.body.translation(); D.age += dt; c.on = true; c.quiet = 0; if (c.body.isSleeping()) c.wakeUp(); const far = g.player.position.distanceTo(_a.set(t.x, t.y, t.z)); if (D.still > 26 && (far > 45 || D.still > 70)) { this.drop(D, far > 30); return; }
    if (D.tie) { const v = c.v || 0; if (Math.abs(v - D.v0) > 1.6 || !D.tied.body.isValid() || !g.map.props.includes(D.tied) || D.tied.held || D.tied.heldBy || (c.up && c.up[1] < 0.8)) this.free(D); D.v0 = v; } if (D.load && (!D.load.body.isValid() || !g.map.props.includes(D.load))) D.load = null; if (D.load && D.st !== 'free') { const l = c.local(D.load.body.translation(), _b); if (hyp(l.x, l.z - 1.72) > 1.3 || l.y < 0) { D.load.home = null; D.load = null; if (D.n && far < 30) g.friends.say(D.n, 'Oh no. My pallet!', { loud: true }); if (D.st === 'in' || D.st === 'turn') { const I = D.path === IN ? D.i : Math.min(D.i, IN.length - 1); D.path = I < 3 && D.kind === 'lift' ? [...IN.slice(0, 4), ...TURN, ...SHORT.slice(3)] : IN.concat(OUT); D.st = 'out'; D.i = I; } } }
    this[D.kind](D, dt, t); if (D.st === 'out' && c.v > -1 && Math.abs(wrap(P2 - c.yaw)) < 1 && t.x > this.GATE + (D.kind === 'lift' ? 4 : 9)) this.drop(D, true);
  }
  truck(D, dt, t) {
    const c = D.c, stop = () => c.control(dt, { x: 0, y: Math.abs(c.v) > 0.5 ? -1 : 0, up: true }); if (D.st === 'in') { if (D.path === IN) { D.path = [...IN, [STOP, -9, 1.5], [STOP - 5, -9, 1.5]]; } if (this.follow(D, dt, 5) < 5.4 && Math.abs(c.v) < 0.25) { D.st = 'open'; D.t = 0; } return; }
    if (D.st === 'open') { stop(); D.t += dt; if (D.t > 0.8) this.doors(c, 1); if (D.t > 2.6) { D.st = 'unload'; D.k = 0; D.t = 0; } return; }
    if (D.st === 'unload') { stop(); if ((!D.goods.length && !D.bot) || D.t > 160) { D.st = 'shut'; D.t = 0; return; } D.t += dt; if (D.goods.length && !D.bot) { const b = this.bots.find((q) => !q.busy || q.home0); if (b) this.carry(b, D); } return; }
    if (D.st === 'shut') { stop(); D.t += dt; this.doors(c, 0); if (D.t > 2.2) { D.st = 'out'; D.path = [[STOP, -9, 1.5], ...OUT]; D.i = 0; this.S.stock && this.S.stock.refill(40); } return; }
    void t; this.follow(D, dt); this.home(D);
  }
  /** On the way out for good once the special first part of the line is behind it. */
  home(D) { if (D.path !== OUT && D.i > D.path.length - OUT.length) { D.i -= D.path.length - OUT.length; D.path = OUT; } }
  doors(c, v) { for (const d of c.doors) if (/^kdoor/.test(d.p.name) && !d.broken && d.want !== v) { d.want = v; c.quiet = 0; } }
  lift(D, dt, t) {
    const c = D.c, stop = () => c.control(dt, { x: 0, y: Math.abs(c.v) > 0.5 ? -1 : 0, up: true }); c.liftTo = 0; if (D.st === 'in') { if (D.path === IN) { D.bay = this.bay(DROP); const [x, z] = D.bay; D.path = [...IN.slice(0, -1), [-4, -7.9, 2], [x + 3.2, -7.9, 1.6], [x + 1.7, -8.15, 1.2], [x + 0.55, -9.1, 1.0], [x, -10.2, 0.9], [x, z + 1.72, 0.8], [x, z - 0.5, 0.8]]; } if (this.follow(D, dt, 0.5 + 1.72 - 1.72 + 1.72) < 0.5 + 1.78 && Math.abs(c.v) < 0.2) { D.st = 'lower'; D.t = 0; } return; }
    if (D.st === 'lower') { stop(); this.free(D); c.leanTo = 0; D.t += dt; if (D.t > 0.9) c.liftTo = -1; if (c.up1 <= 0.001 && D.t > 1.4) { if (D.load) { D.load.t0 = this.g.simTime; this.down.push(D.load); D.load = null; } D.st = 'free'; D.t = 0; D.z = t.z; } return; }
    if (D.st === 'free') { this.beep(D, dt); c.control(dt, { x: 0, y: c.v > -0.8 ? -0.55 : 0 }); D.t += dt; if (t.z - D.z > 1.75 || D.t > 9) { D.st = 'swing'; D.t = 0; } return; }
    if (D.st === 'swing') { this.beep(D, dt); D.t += dt; const e = wrap(P2 - c.yaw); if (Math.abs(e) < 0.16 || D.t > 11 || t.z > -5.7) { D.st = 'out'; D.path = [[t.x, t.z, 1.2], [t.x + 3.5, -6.0, 1.8], [-6.5, -6.0, 2.4], ...SHORT]; D.i = 0; return; } c.control(dt, { x: clamp(-e * -1.6, -1, 1), y: c.v > -0.9 ? -0.55 : 0 }); return; }
    if (c.up1 < 0.12) c.liftTo = 1; this.follow(D, dt);
  }
  /** Somewhere to put a pallet: an empty place, or the one whose goods have stood there longest. */
  bay(L) { const g = this.g, near2 = (x, z) => g.map.props.filter((p) => p.body.isValid() && !p.veh && p.size && p.size.y > 0.12 && Math.abs(p.body.translation().x - x) < 1.15 && Math.abs(p.body.translation().z - z) < 1.0 && p.body.translation().y < 2), free = L.filter(([x, z]) => !near2(x, z).length && !this.list.some((D) => D.bay && D.bay[0] === x && D.st !== 'out') && !this.bots.some((b) => b.bay && b.bay[0] === x)); if (free.length) return free[0]; const [x, z] = pick(L); for (const p of near2(x, z)) if (!p.held && !p.heldBy) g.map.removeProp(p); return [x, z]; }
  /** Pallets nobody touched are put away after a while, when nobody is looking. */
  tidy(dt) { this.tt = (this.tt || 0) - dt; if (this.tt > 0) return; this.tt = 5; const g = this.g, P = g.player.position; this.down = this.down.filter((p) => { if (!p.body.isValid() || !g.map.props.includes(p)) return false; const t = p.body.translation(); if (g.simTime - (p.t0 || 0) > 150 && !p.held && !p.heldBy && hyp(t.x - P.x, t.z - P.z) > 22) { g.map.removeProp(p); return false; } return true; }); }

  /* ------ the robots ------ */
  /** Fetch the rearmost pallet out of truck D and put it in an empty place. */
  carry(b, D) {
    const g = this.g, c = D.c, e = D.goods[D.goods.length - 1], bay = this.bay(BAYS), r = c.world(_a.set(0, 0, c.model.lo[2] - 0.72), _a), x = r.x, z = r.z, L = -10.95; b.home0 = false; b.D = D; b.bay = bay; D.bot = b; b.todo = [];
    if (b.p.z < L - 0.05) b.todo.push(['go', b.p.x, L]); b.todo.push(['face', P2], ['go', x + 2.7, L, 1.7], ['face', 0], ['go', x + 2.7, z, 0.9], ['face', P2], ['lift', 1.09], ['go', x + 0.85, z, 0.6],
      ['do', (dt) => { if (e.parent !== c.prop.group) return true; e.position.z -= dt * 0.5; if (e.position.z > c.model.lo[2] - 0.72) return false; D.goods.pop(); e.removeFromParent(); g.map.land.add(e); b.goods = e; return true; }], ['go', x + 2.7, z, 0.6], ['lift', 0.18], ['face', Math.PI], ['go', x + 2.7, L, 0.8], ['do', () => { D.bot = null; b.D = null; return true; }], ['face', -P2], ['go', bay[0], L], ['face', 0], ['go', bay[0], bay[1] + 0.85, 0.5], ['lift', 0.09], ['do', () => { this.put(b); return true; }], ['go', bay[0], L, 0.7], ['do', () => { b.bay = null; this.back(b); return false; }]);
  }
  /** Home, unless there is more to fetch. */
  back(b) { const L = -10.95; b.home0 = true; b.bay = null; b.todo = [['go', b.p.x, Math.max(L, Math.min(b.p.z, L))], ['face', b.p.x > b.home[0] ? -P2 : P2], ['go', b.home[0], L], ['face', 0], ['go', b.home[0], b.home[1], 0.6]]; }
  put(b) { const e = b.goods; if (!e) return; b.place(); b.goods = null; e.removeFromParent(); const g = this.g, p = g.map.addProp(e.userData.kind, e.position.x, -e.userData.lo + 0.005, e.position.z, new THREE.Euler().setFromQuaternion(e.quaternion, 'YXZ').y, false); if (p) { p.home = null; p.t0 = g.simTime; this.down.push(p); } }
  dispose() { this.list = []; this.down = []; this.ok = false; }
}
