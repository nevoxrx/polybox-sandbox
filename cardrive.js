// cardrive.js - every road vehicle on the map, solved together: feelers against walls, claws and other cars, tyres against the
// road; then the driver's side of it: pedals, wheel, camera, horn, lamps and the noise it all makes.
import * as THREE from 'three';
import { rand, clamp, MAP, waterTop } from './map.js';
import { Car, V, near, wrap, smooth, UP } from './cars.js';
import './carbreak.js';
import './cardoor.js';
import { carModel, carReady } from './carmodels.js';
import { CARLIST } from './carlist.js';
import { AIRLIST } from './airlist.js';
import { Craft, Scraps } from './aircore.js';
import './airfly.js';
import { Lift } from './lift.js';
import { Bike, Boat } from './bikeboat.js';
import { CarSound } from './carsound.js';

/** What the spare button does on machines with something to raise: its name, and what is said going up and down. */
const ACTS = { boom: ['Boom', 'Boom going up', 'Boom coming down'], ladder: ['Ladder', 'Ladder going up', 'Ladder coming down'], bridge: ['Bridge', 'Bridge unfolding', 'Bridge folding back'], blade: ['Blade', 'Blade up', 'Blade down'] };
const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), plain = (v) => ({ x: v.x, y: v.y, z: v.z });
const GROUPS = { ford: 'Ford 1995-2003', van: 'European vans', torsus: 'Expedition buses', russia: 'Russian and CIS', 'Sports cars': 'Sports cars', 'Military vehicles': 'Military', 'Emergency vehicles': 'Emergency' };
export const isCar = (id) => !!CARLIST[id] || !!AIRLIST[id];
export const isAir = (id) => !!AIRLIST[id];
export const carName = (id) => (CARLIST[id] || AIRLIST[id]).name;
export const airItems = () => Object.entries(AIRLIST).map(([id, c]) => ({ id, name: c.name, cat: c.cat, tip: `${c.name}${c.yr ? ', ' + c.yr : ''}. ${c.mass >= 1000 ? (c.mass / 1000).toFixed(1) + ' t' : c.mass + ' kg'}, ${c.W < 1 ? c.W.toFixed(2) : c.W.toFixed(1)} m wide. Click to load the tool gun` }));
export const carItems = () => Object.entries(CARLIST).map(([id, c]) => ({ id, name: c.name, cat: GROUPS[c.cat] || c.cat, tip: `${c.name}${c.yr ? ', ' + c.yr : ''}. ${c.mass >= 3500 ? (c.mass / 1000).toFixed(1) + ' t' : c.mass + ' kg'}. Click to load the tool gun` }));

export class CarSystem {
  constructor(game, V_) { this.game = game; this.V = V_; this.list = []; this.snd = new CarSound(game); this.ray = new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); this.torn = []; this.pool = []; this.np = 0; this.others = new Map(); this.coarse = game.isMobile; this.k = 0; this.fresh = new Set(); this.scraps = new Scraps(this); this.anyCol = { parent: () => null }; }
  /** Part of a broken aircraft goes its own way. */
  piece(c, secs, root) { const t = c.prop.group.position, f = new Craft(this, c.id, t.x, t.y, t.z, 0, true, { from: c, secs, root }); f.prop.tornFrom = c.prop.tornFrom && c.isPiece ? c.prop.tornFrom : c.prop; this.torn.push([f.prop, this.game.simTime + 1.2]); this.list.push(f); const L = this.list.filter((q) => q.isPiece), max = this.game.isMobile ? 18 : 34; if (L.length > max) { const o = L.sort((a, b) => a.mass - b.mass)[0]; if (o !== f) this.game.map.removeProp(o.prop); } return f; }
  /** The car with somebody at the wheel, and the one the player merely sits in. */
  get driving() { const d = this.V.driving; return d && d.isCar && !(this.V.place && !this.V.place.drive) ? d : null; }
  get aboard() { const d = this.V.driving; return d && d.isCar ? d : (this.game.ride && this.game.ride.car) || null; }
  scruffy(s) { return (s % 100) / 100; }
  async ensure(id) { if (carReady(id)) return; await carModel(id, (CARLIST[id] || AIRLIST[id]).file); }
  spawn(id, x, y, z, yaw, spawned, o) {
    if (!carReady(id)) { this.game.ui.toast('Still loading that vehicle'); return null; } const max = this.game.isMobile ? 7 : 12, L = this.list.filter((c) => c.prop.spawned && !c.isPiece); if (spawned && L.length >= max) { const old = L.find((c) => c !== this.aboard); if (old) this.game.map.removeProp(old.prop); }
    const mh = carReady(id).h; if (mh.boat) { const w = waterTop(x, z); if (w > -800 && w > y - 1.2) y = w - mh.boat.wl; } const c = new (AIRLIST[id] ? Craft : mh.bike ? Bike : mh.boat ? Boat : mh.lift ? Lift : Car)(this, id, x, y, z, yaw, spawned, o); this.list.push(c); this.snd.ensure(); return c;
  }
  /** One feeler touching something. n points at the car, d is the way the feeler looks. */
  row(car, s, op, col, px, py, pz, nx, ny, nz, dx, dy, dz, pen, L, h) {
    const r = this.pool[this.np] ||= {}; this.np++; const f = Math.max(0.15, Math.abs(nx * dx + ny * dy + nz * dz)); r.car = car; r.s = s; r.op = op; r.px = px; r.py = py; r.pz = pz; r.nx = nx; r.ny = ny; r.nz = nz; r.pen = pen; r.jn = 0; r.jx = r.jy = r.jz = 0; r.vx = r.vy = r.vz = 0; r.oc = null; r.ob = null; r.tool = null; r.tree = null; r.terr = false; const pn = pen * f; r.bias = pn < 0 ? pn / h : Math.min(Math.max(0, pn - 0.008) * 7, 0.7); r.cap = car.capAt(s) * h; r.mu = 0.42;
    const c2 = op && op.car; if (c2) { r.oc = c2; r.cap = Math.min(r.cap, c2.press0 * car.S.area[s] * 0.9 * h); r.mu = 0.3; } else { const tr = !op && col.handle !== undefined ? this.game.colliderInfo.get(col.handle) : null; r.terr = !!(tr && tr.terrain); if (tr && tr.tree) { const T = r.tree = tr.tree; if (T.stepT !== this.tick) { T.stepT = this.tick; T.left = T.K.F * T.s ** 2 * h; } } const b = col.parent(); if (b && b.isDynamic() && !(op && op.still)) r.ob = this.other(b, op, h); else if (b && !b.isFixed()) { const v = b.linvel(), w = b.angvel(), t = b.translation(), x = px - t.x, y = py - t.y, z = pz - t.z; r.vx = v.x + w.y * z - w.z * y; r.vy = v.y + w.z * x - w.x * z; r.vz = v.z + w.x * y - w.y * x; } if (op && op.veh) { r.tool = op.veh; r.mu = 0.7; } } return r;
  }
  other(b, p, h) { let o = this.others.get(b.handle); if (!o) { const v = b.linvel(); this.others.set(b.handle, o = { b, p, im: 1 / Math.max(1, b.mass()) * 1.5, x: v.x, y: v.y + this.game.world.gravity.y * h, z: v.z, j: V(), at: V(), w: 0 }); } return o; }

  prePhysics(h) {
    const g = this.game, act = this.act = []; this.np = 0; this.tick = (this.tick || 0) + 1; this.others.clear(); this.h = h; for (let i = this.torn.length - 1; i >= 0; i--) if (this.torn[i][1] < g.simTime) { this.torn[i][0].tornFrom = null; this.torn.splice(i, 1); } this.tools(h);
    const on = (c) => { if (c.rail && c.body.isValid() && c !== this.quietRail) c.rail.free(true); if (act.includes(c) || !c.body.isValid() || !c.body.isEnabled() || !c.body.isDynamic() || c.prop.frozen) return false; c.solved = true; act.push(c); c.begin(h); return true; };
    for (const c of this.list) { c.solved = false; c.rows.length = 0; } if (g.airport && g.airport.traffic) g.airport.traffic.step(h); if (g.fail) g.fail.step(h); for (const c of this.list) if (c.rail) continue; else if (!c.body.isSleeping() || c === this.driving) on(c); else if ((c.look = (c.look || rand(0, 0.5)) - h) < 0) { c.look = 0.5; if (!c.isAir && this.unsettled(c)) { c.wakeUp(); on(c); } }
    // a car that is touched hard enough joins in; one that is merely leaned on stays asleep and acts as a wall
    for (let i = 0; i < act.length && i < 24; i++) { const c = act[i], S = c.st, sp = Math.hypot(S[0], S[1] - c.gh, S[2]) + Math.hypot(S[3], S[4], S[5]); for (const r of c.rows) if (r.oc && !r.oc.solved && r.pen > -0.02 && ((sp > 0.12 && !(c.calm > 0.6)) || c === this.driving)) { r.oc.wakeUp(); on(r.oc); } }
    if (!act.length) return; const R = []; for (const c of act) for (const r of c.rows) { if (r.oc && !r.oc.solved) r.oc = null; let k = c.soft(r.px, r.py, r.pz, r.nx, r.ny, r.nz); if (r.oc) k += r.oc.soft(r.px, r.py, r.pz, r.nx, r.ny, r.nz); else if (r.ob) k += r.ob.im; r.k = 1 / k; R.push(r); }
    let top = 0; for (const c of act) { const v = c.body.linvel(), w = c.body.angvel(); c.v0 = Math.hypot(v.x, v.y, v.z); c.w0 = Math.hypot(w.x, w.y, w.z); c.mate = false; top = Math.max(top, c.v0); } this.top = top; for (const r of R) { if (r.oc) r.car.mate = r.oc.mate = true; else if (r.op && !r.op.still && r.op.body && r.op.body.isValid()) { const v = r.op.body.linvel(); r.car.v0 = Math.max(r.car.v0, Math.hypot(v.x, v.y, v.z)); } }
    const its = R.length ? (this.coarse ? 6 : 8) : 4; for (let it = 0; it < its; it++) { for (const c of act) c.tyres(h, it === 0); const fwd = it % 2 === 0; for (let q = 0; q < R.length; q++) this.solve(R[fwd ? q : R.length - 1 - q]); }
    for (const o of this.others.values()) if (o.w > 0 && o.b.isValid()) { o.at.divideScalar(o.w); o.b.applyImpulseAtPoint(plain(o.j), plain(o.at), true); } this.blows(R, h); for (const c of act) if (c.body.isValid()) c.finish(h); for (const c of act) if (c.isAir && c.body.isValid()) c.loads(h);
  }
  solve(r) {
    const c = r.car, S = c.st, rx = r.px - c.cx, ry = r.py - c.cy, rz = r.pz - c.cz; let vx = S[0] + S[4] * rz - S[5] * ry - r.vx, vy = S[1] + S[5] * rx - S[3] * rz - r.vy, vz = S[2] + S[3] * ry - S[4] * rx - r.vz; const o = r.oc, b = r.ob; if (o) { const T = o.st, x = r.px - o.cx, y = r.py - o.cy, z = r.pz - o.cz; vx -= T[0] + T[4] * z - T[5] * y; vy -= T[1] + T[5] * x - T[3] * z; vz -= T[2] + T[3] * y - T[4] * x; } else if (b) { vx -= b.x; vy -= b.y; vz -= b.z; }
    const vn = vx * r.nx + vy * r.ny + vz * r.nz, was = r.jn; r.jn = clamp(was - (vn - r.bias) * r.k * 0.8, 0, r.tree ? Math.min(r.cap, was + Math.max(0, r.tree.left)) : r.cap); const d = r.jn - was; if (r.tree) r.tree.left -= d; let ix = r.nx * d, iy = r.ny * d, iz = r.nz * d;
    if (r.jn > 0 || r.jx || r.jy || r.jz) { const tx = vx - vn * r.nx, ty = vy - vn * r.ny, tz = vz - vn * r.nz, k = r.k * 0.35; let ax = r.jx - tx * k, ay = r.jy - ty * k, az = r.jz - tz * k; const m = Math.hypot(ax, ay, az), lim = r.mu * r.jn; if (m > lim) { const f = m > 1e-9 ? lim / m : 0; ax *= f; ay *= f; az *= f; } ix += ax - r.jx; iy += ay - r.jy; iz += az - r.jz; r.jx = ax; r.jy = ay; r.jz = az; r.sx = tx; r.sy = ty; r.sz = tz; } else r.sx = r.sy = r.sz = 0;
    if (!(ix || iy || iz)) return; c.hit3(r.px, r.py, r.pz, ix, iy, iz); if (o) o.hit3(r.px, r.py, r.pz, -ix, -iy, -iz); else if (b) { b.x -= ix * b.im; b.y -= iy * b.im; b.z -= iz * b.im; b.j.x -= ix; b.j.y -= iy; b.j.z -= iz; const w = Math.hypot(ix, iy, iz); b.at.x += r.px * w; b.at.y += r.py * w; b.at.z += r.pz * w; b.w += w; }
  }
  /** What the contacts of this step mean to the rest of the world: scratches, sparks, broken walls, tired hydraulics. */
  blows(R, h) {
    const g = this.game, X = g.destruction, hit = new Map(), trees = new Map(); let left = this.coarse ? 5 : 9; for (const r of R) {
      if (r.jn <= 0) continue; if (r.tree) { const e = trees.get(r.tree) || trees.set(r.tree, { j: 0, w: 0, top: 0, r }).get(r.tree), S = r.car.st, x = r.px - r.car.cx, y = r.py - r.car.cy, z = r.pz - r.car.cz, vn = (S[0] + S[4] * z - S[5] * y) * r.nx + (S[1] + S[5] * x - S[3] * z) * r.ny + (S[2] + S[3] * y - S[4] * x) * r.nz; e.j += r.jn; e.w += r.jn * Math.max(0, -vn); if (r.jn > e.top) { e.top = r.jn; e.r = r; } } if (r.tool) r.tool.crushF = (r.tool.crushF || 0) + r.jn / h; if (r.op && !r.op.car && !r.op.veh && !r.op.machine) { const e = hit.get(r.op) || hit.set(r.op, { j: 0, r, top: 0, v: 0 }).get(r.op); e.j += r.jn; if (r.jn > e.top) { e.top = r.jn; e.r = r; } }
      const sl = Math.hypot(r.sx, r.sy, r.sz); if (sl < 0.7 || r.jn < r.cap * 0.004) continue; const c = r.car, k = clamp(r.jn / (r.cap || 1) * 3 + 0.15, 0, 1), rough = !(r.op && r.op.surface === 'wood'); c.slide = Math.max(c.slide || 0, Math.min(1, sl / 9) * (0.35 + k)); (c.slideAt ||= V()).set(r.px, r.py, r.pz);
      if (rough && left > 0 && Math.random() < 0.34) { left--; const M = c.R, t = 0.05, x = r.sx * t, y = r.sy * t, z = r.sz * t; _c.set(-(M[0] * x + M[3] * y + M[6] * z), -(M[1] * x + M[4] * y + M[7] * z), -(M[2] * x + M[5] * y + M[8] * z)); if (_c.length() > 0.6) _c.setLength(0.6); c.scratch(r.s, _c, k); if (r.oc && Math.random() < 0.5) r.oc.scuffAt(r, _c.length(), k); if (sl > 2.5 && Math.random() < 0.5 && c.S.face[r.s] !== 4) X.sparks(_a.set(r.px, r.py, r.pz), _b.set(r.nx, r.ny + 0.4, r.nz), 2 + sl * 0.25); }
    }
    for (const [t, e] of trees) { const c = e.r.car, d = V(c.st[0], 0, c.st[2]); if (d.lengthSq() < 0.04) d.set(-e.r.nx, 0, -e.r.nz); d.normalize(); g.flora.shove(t, e.j, e.w, V(e.r.px, e.r.py, e.r.pz), d, c, e.r); }
    for (const [p, e] of hit) { if (!p.body.isValid() || g.simTime < (p.carT || 0)) continue; const m = p.still ? 900 : p.body.mass(); if (e.j / Math.max(1, m) < 1.0 && e.j < 1400) continue; p.carT = g.simTime + 0.16; const v = Math.hypot(e.r.car.st[0], e.r.car.st[2]); void v; X.queue.push({ prop: p, h: { point: V(e.r.px, e.r.py, e.r.pz), dir: V(-e.r.nx, -e.r.ny, -e.r.nz), energy: Math.min(2200, 60 + e.j * 0.16), tool: 'impact' } }); if (p.sect && p.still) X.onKnock(p, null, e.j, V(e.r.px, e.r.py, e.r.pz), V(-e.r.nx, -e.r.ny, -e.r.nz)); }
  }
  /** Working machinery wakes whatever stands close to it. */
  tools(h) { for (const v of this.V.list) { v.crushF = 0; if (this.V.driving !== v || !v.P) continue; const c = v.P.c || v.P.base, b = v.P.base; for (const q of this.list) { if (!q.body.isSleeping()) continue; const t = q.body.translation(), r = q.S.L / 2; if (Math.hypot(t.x - c.x, t.z - c.z) < r + 1.4 && c.y - t.y < q.S.H + 1.2 || Math.hypot(t.x - b.x, t.z - b.z) < r + 3.4) q.wakeUp(); } } void h; }
  /** Has the thing a sleeping car stands on gone away? */
  unsettled(c) { const b = c.body, t = b.translation(), q = _q.copy(b.rotation()), S = c.S, ray = this.ray, seen = []; let moved = false; for (let i = 0; i < 4; i++) { _a.set((i & 1 ? 0.36 : -0.36) * S.W, S.H * 0.5, S.mid + (i & 2 ? 0.3 : -0.3) * S.L).applyQuaternion(q); ray.origin.x = t.x + _a.x; ray.origin.y = t.y + _a.y; ray.origin.z = t.z + _a.z; ray.dir.x = ray.dir.z = 0; ray.dir.y = -1; const r = this.game.world.castRay(ray, 4, true, this.game.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, b); seen.push(r ? r.timeOfImpact ?? r.toi : 4); } if (c.feet) for (let i = 0; i < 4; i++) if (seen[i] > c.feet[i] + 0.05) moved = true; c.feet = moved ? null : seen; return moved; }

  /** A crash only ever takes speed away: nobody comes out of a contact faster than the fastest one that went in. */
  guard(c, h) {
    const b = c.body, lifted = this.V.list.some((v) => v.P && v.body && v.body.isValid() && Math.abs(v.body.translation().x - b.translation().x) + Math.abs(v.body.translation().z - b.translation().z) < 14), v = b.linvel(), w = b.angvel(), sp = Math.hypot(v.x, v.y, v.z), sw = Math.hypot(w.x, w.y, w.z);
    const most = Math.max(c.v0, c.mate ? this.top : 0) + 22 * h + (lifted ? 1.5 : 0), spin = Math.max(c.w0 + 14 * h, most * 0.55 + 0.4); if (sp > most && c.v0 !== undefined) { const k = most / sp; b.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true); } if (sw > spin) { const k = spin / sw; b.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true); }
  }
  after(h) { for (const c of this.act || []) if (c.body.isValid() && c.v0 !== undefined) this.guard(c, h); for (const c of this.act || []) if (c.body.isValid()) { c.feet = null; c.yield(h); } for (const c of this.act || []) if (c.touched && c.body.isValid()) { c.touched = false; c.relax(); c.follow(); c.bent(c.hitAt || c.prop.group.position, 0.03, 0.05, h); } const d = this.driving; for (const c of this.act || []) if (c.body.isValid()) this.people(c, c === d); for (const c of this.list) if ((c.solved || c.flapBy) && c.body.isValid()) c.arms(h); }
  /** Contacts the ordinary solver must leave alone, because the feelers deal with them. */
  ignore(a, b) {
    for (const [i, o] of [[a, b], [b, a]]) {
      const p = i && i.prop, c = p && p.car; if (!c) continue; if (i.lift) { const q = o && o.prop; return !o || o.type === 'static' || !!(q && (q === p || q.car || q.still || q.machine || q.veh)); } if (i.flap && o && (o.type === 'npc' || o.type === 'player') && !i.flap.calm) return true; if (!o || o.type === 'static') return !i.core || !!(o && o.tree); const q = o.prop; if (!q) return false; if (q.pass === p && this.game.simTime < q.passT) return true; if (q === p || q.tornFrom === p || p.tornFrom === q || (p.heldBy && q.veh === p.heldBy)) return true; if (q.veh) return true; if (q.machine) return !i.core; if (q.car) return !(i.core && o.core); if (q.still) return !i.core; const e = c.nearBy.get(q); return e && e.hard ? true : !!i.core;
    } return false;
  }
  update(dt) {
    const g = this.game, cam = g.camera.position, run = []; this.scraps.update(dt); if (g.airsnd) g.airsnd.tick(dt); if (g.air) { g.air.tick(dt); g.pilot.tick(dt); } for (const c of this.list.slice()) { if (!c.body.isValid()) continue; if (c.wasted && c !== this.aboard) { if (g.aftermath && c.isAir && !c.isPiece) g.aftermath.watch(); this.game.map.removeProp(c.prop); continue; } c.frame(dt); if (c.on && !c.dead) run.push(c); if (c.isAir && !c.isPiece && !c.rail && (c.air > 6 || c === this.V.driving) && c.warn) c.warn(dt); const p = c.prop.group.position; if (c.crush > 0.02) this.snd.bed('crunch', Math.min(1, 0.25 + c.crush * 0.10), c.lastHit || p, 0.85 + Math.min(0.3, c.crush * 0.02)); if (c.act !== false && !c.body.isSleeping()) c.crush *= Math.exp(-dt * 7); else c.crush = 0; if (c.slide > 0.02) { this.snd.bed('scrape', Math.min(0.9, c.slide), c.slideAt, 0.85 + c.slide * 0.3); c.slide *= Math.exp(-dt * 12); } let sk = 0, at = null, ro = 0; for (const w of c.wheels) if (w.on && !w.off) { if (w.slip > sk) { sk = w.slip; at = w; } ro++; } if (sk > 1.6 && !c.body.isSleeping()) this.snd.bed('skid', clamp((sk - 1.6) / 8, 0.05, 0.75) * (g.map.id === 'yard' ? 0.45 : 1), _a.set(at.wx, at.wy, at.wz), 0.88 + Math.min(0.25, sk * 0.012)); if (ro && Math.abs(c.v) > 2) this.snd.bed('roll', clamp(Math.abs(c.v) / 34, 0, 0.5), p, 0.7 + Math.abs(c.v) / 50); if (c.honk > 0) { c.honk -= dt; this.snd.bed(c.truck ? 'horn2' : 'horn', 0.8, this.at(c, 0, 0.7, c.model.hi[2]), c.truck ? 0.92 : c.id === 'smz_s3d' ? 1.25 : 1); } }
    run.sort((a, b) => a.prop.group.position.distanceToSquared(cam) - b.prop.group.position.distanceToSquared(cam)); for (const c of run.filter((q) => !q.isAir).slice(0, g.isMobile ? 3 : 4)) this.snd.engine(c, c.tune.snd, this.at(c, ...c.engineAt), c.rpm, c.thr, ((this.V.view && c === this.V.driving) || (this.game.ride && c === this.game.ride.car) ? 0.45 : 0.62) * (c.hp < 40 ? 0.85 + 0.15 * Math.sin(c.t * 23) : 1), c.truck && c.tune.snd !== 'd' ? 1.15 : 1);
  }
  at(c, x, y, z) { return c.world(V(x, y, z)); }
  /** Pedestrians. */
  people(c, mine) {
    const g = this.game, C = g.characters, b = c.body, v = b.linvel(), sp = Math.hypot(v.x, v.z); if (sp < 1.6) return; const t = b.translation(), S = c.S; for (const n of C.npcs.slice()) {
      if (!n.alive || n.seat || !n.body || !n.body.isValid()) continue; const p = n.body.translation(), l = c.local(p, _a); if (Math.abs(l.x) > S.W / 2 + 0.25 || Math.abs(l.z - S.mid) > S.L / 2 + 0.3 || l.y < -0.6 || l.y > S.H + 0.8) continue; const s = Math.min(16, sp), d = V(v.x / sp, 0, v.z / sp), at = V(p.x, p.y + 0.1, p.z); C.onBulletHit({ type: 'npc', npc: n, part: 'torso' }, { point: at, dir: d, normal: d.clone().negate(), impulse: 14 + s * 4, power: clamp(s / 9, 0.2, 1.3), damage: Math.max(3, (s - 1.5) * 10), blunt: true, byNPC: true, from: V(t.x, t.y, t.z) }); if (n.alive) n.toRagdoll('ram', { living: true });
      if (n.ragdoll) for (const q of Object.values(n.ragdoll.parts)) if (q.body.isValid()) q.body.setLinvel({ x: d.x * s * rand(0.85, 1.1), y: 0.8 + s * rand(0.12, 0.26), z: d.z * s * rand(0.85, 1.1) }, true); this.snd.play('thud' + (Math.random() * 3 | 0), at, Math.min(0.9, 0.25 + s * 0.06), 0.75); if (s > 6) c.dentFrom(at.x, at.y, at.z, -d.x, 0, -d.z, Math.min(0.07, s * 0.004), 0.3), c.hitAt = at.clone(); void mine; }
  }
  clear() { for (const c of this.list.slice()) this.game.map.removeProp(c.prop); this.torn.length = 0; this.scraps.clear(); }
}

/** Object.assign would run the getters once and keep their first answer; this copies them as getters. */
const mix = (o, d) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d));
mix(Car.prototype, {
  /** The other party of a scrape gets its share of the marks. */
  scuffAt(r, len, k) { const l = this.local(_a.set(r.px, r.py, r.pz), V()), C = this.cur; let b = 0, bd = 1e9; for (let i = 0; i < C.length; i += 3) { const e = (C[i] - l.x) ** 2 + (C[i + 1] - l.y) ** 2 + (C[i + 2] - l.z) ** 2; if (e < bd) { bd = e; b = i / 3; } } const t = V(r.sx, r.sy, r.sz).applyQuaternion(_q.copy(this.body.rotation()).invert()); if (t.lengthSq() > 1e-6) this.scratch(b, t.setLength(len), k); },
  /** A blow from something the ordinary solver handled: crates, barrels, bodies. */
  knocked(o, J, point, dir) { const m = o && o.body.isValid() ? o.body.mass() : 40; if (o && o.car) return; const E = Math.min(1100, J * J / (2 * Math.max(0.5, Math.min(m, 260))) * 0.55); if (E < 14 || this.g.simTime < (this.knockT || 0)) return; this.knockT = this.g.simTime + 0.07; this.struck({ point, dir, energy: E, tool: 'impact' }); },
  /** A steady squeeze from a machine. */
  squeeze(at, d, E, r) { this.press(at, d, clamp(E * 1.7e-5, 0.03, 0.2), Math.max(0.6, r * 0.8)); },

  /* ------ driving ------ */
  /** In deep water: level on the way in while the cabin still holds air, then it floods, stalls and settles. */
  wade(h, k) {
    this.wetT = this.g.simTime; this.wet = Math.min(8, (this.wet || 0) + h * k); const f = this.prop.floater, dry = Math.max(0, 1 - this.wet / 3.5); f.buoy = 0.55 + 0.75 * dry;
    if (dry > 0 && this.up) { const m = this.body.mass() * 3.2 * h * k * dry * this.S.W; this.body.applyTorqueImpulse({ x: -this.up[2] * m * -1, y: 0, z: -this.up[0] * m }, true); }
    if (this.wet > 1 && k > 0.42 && this.on) { this.on = false; this.sys.snd.play('hiss', this.world(V(...this.engineAt)), 0.7, 0.7); if (this.sys.driving === this) this.g.ui.toast('Water got into the engine'); }
  },
  get soaked() { return (this.wet || 0) > 1 && this.g.simTime - (this.wetT || 0) < 4; },
  start() { if (this.soaked) { this.g.ui.toast('The engine is full of water'); return; } this.wet = 0; if (this.dead) { this.g.ui.toast(this.junk ? 'This one will never start again' : 'The engine is dead'); return; } this.on = true; this.rpm = 300; this.sys.snd.play('start', this.world(V(...this.engineAt)), 0.9, this.truck ? 0.8 : 1); },
  boarded() { this.wakeUp(); this.hand = false; this.gear = 1; this.steerTo = 0; const d = this.parts.get(this.driverDoor); if (d && !this.gone.has(d.p) && !d.broken) { d.want = 1; d.a = Math.max(d.a, 0.7); d.latch = true; d.shutT = 0.25; } setTimeout(() => { if (this.sys.driving === this && !this.on) this.start(); }, 350); this.look = 0; },
  /** Away from the wheel. Whoever only stood up leaves the engine running, and the vehicle rolls on. */
  left(inside) { this.thr = 0; this.brk = 0; this.honk = 0; if (inside && Math.abs(this.v) > 1.5) { this.hand = false; this.coast = true; return; } this.hand = true; if (inside) return; this.on = false; const d = this.parts.get(this.driverDoor); if (d && !this.gone.has(d.p) && !d.broken) { d.a = Math.max(d.a, 0.7); d.want = 0; d.latch = true; } },
  control(dt, c) {
    const v = this.v, av = Math.abs(v), T = this.tune, d = this.parts.get(this.driverDoor); if (d && d.shutT > 0) { d.shutT -= dt; if (d.shutT <= 0) d.want = 0; } let thr = 0, brk = 0; const y = c.y; if (y > 0.05) { if (v < -0.6) brk = y; else { if (this.gear < 1) this.gear = 1; thr = y; } } else if (y < -0.05) { if (v > 0.8) brk = -y; else { this.gear = -1; thr = -y; } } else if (av < 1.2) brk = 0.35; if (!this.on) thr = 0;
    this.thr = near(this.thr, thr, dt * 5); this.brk = near(this.brk, brk, dt * 7); this.hand = !!c.up; const grip = 0.95 * 9.81, most = clamp(Math.atan(this.wb * grip * 0.95 / Math.max(9, v * v)) + 0.055, 0.05, this.truck ? 0.68 : 0.62); let st = -clamp(c.x, -1, 1) * most; if (v > 5) { const S = this.st, R = this.R; if (R) { const side = S[0] * R[0] + S[1] * R[3] + S[2] * R[6]; st += clamp(Math.atan2(side, av) * 0.55, -0.4, 0.4); } } this.steerTo = clamp(st, -0.68, 0.68); void T;
    if (c.fire || c.fireHold) this.honk = c.fireHold ? 0.12 : Math.max(this.honk || 0, 0.3); if (c.ads) this.nextLights(); if (c.down && !this.wasDown) this.action(); this.wasDown = !!c.down; if (Math.abs(c.x) + Math.abs(y) > 0.05 || c.up) this.quiet = 0;
  },
  get flipped() { return this.up && this.up[1] < 0.35 && Math.hypot(this.st[0], this.st[2]) < 2; },
  /** Lamps, then the blue lights, then the siren as well. */
  nextLights() { const h = this.model.h, n = h.siren || this.flash ? (h.siren || /police|evacuation|_mp$/.test(this.id) ? 4 : 3) : 2; this.lights = (this.lights + 1) % n; if (n > 2) this.g.ui.toast(['Lights off', 'Headlights', 'Emergency lights', 'Emergency lights and siren'][this.lights]); },
  /** The spare button: back on the wheels, or tip the bed, or stop and start the engine. */
  action() { if (this.flipped) { const b = this.body, y = this.yaw, t = b.translation(), q = new THREE.Quaternion().setFromAxisAngle(UP, y); b.setTranslation({ x: t.x, y: t.y + 0.4 + (this.up[1] < 0 ? 0 : 0.2), z: t.z }, true); b.setRotation(q, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); return; } if (this.bedDoor) { this.tipTo = this.tipTo > 0.5 ? 0 : 1; const n = ACTS[this.bedDoor.p.meta.act]; this.g.ui.toast(n ? n[this.tipTo ? 1 : 2] : this.tipTo ? 'Bed going up' : 'Bed coming down'); return; } if (this.on) this.on = false; else this.start(); },
  get actionName() { return this.flipped ? 'Flip over' : this.bedDoor ? (ACTS[this.bedDoor.p.meta.act] || ['Tip bed'])[0] : this.on ? 'Engine off' : 'Engine on'; },
  camera(cam, yaw, pitch, dt, Sys) {
    const t = this.body.translation(), g = this.g, P = this.prop.group, d = Sys.dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); P.position.set(t.x, t.y, t.z); P.quaternion.copy(this.body.rotation());
    if (Sys.view) { const s = Sys.place, e = V().copy(s && s.eye ? s.eye : s && s.gun ? _b.set(this.model.h.gun[0], this.model.h.gun[1] + 0.55, this.model.h.gun[2] - 0.5) : this.eye), o = Car.O2; this.bend(e.x, e.y, e.z, o); e.x += o[0]; e.y = Math.max(0.35, e.y + o[1]); e.z += o[2]; cam.position.copy(this.world(e)); const my = this.yaw, rel = _q.setFromEuler(new THREE.Euler(pitch, wrap(yaw - my), 0, 'YXZ')); cam.quaternion.copy(P.quaternion).multiply(rel); }
    else { const S = this.S, o = _a.set(t.x, t.y, t.z).add(_b.set(0, S.H * 0.75 + 0.25, S.mid).applyQuaternion(_q.setFromAxisAngle(UP, this.yaw))), back = (S.L * 0.62 + 3.0) * Sys.zoom, w = _c.copy(d).multiplyScalar(-back).add(_b.set(0, 0.35 + S.H * 0.22, 0)), L = w.length(); w.divideScalar(L); const r = this.sys.ray; r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z; r.dir.x = w.x; r.dir.y = w.y; r.dir.z = w.z; const hit = g.world.castRay(r, L, true, undefined, undefined, undefined, this.body, (c) => { const i = g.colliderInfo.get(c.handle); return !i || i.type === 'static' || !!(i.prop && i.prop.still); }), k = Math.min(hit ? Math.max(1.6, (hit.timeOfImpact ?? hit.toi) - 0.35) : L, g.stock ? Math.max(1.6, g.stock.room(o, w, L + 0.4) - 0.35) : L); if (Sys.k === undefined) Sys.k = k; Sys.k = k < Sys.k ? Math.min(Sys.k, Math.max(k, Sys.k - Math.max(0.01, (Sys.k - k) * Math.min(1, dt * 18)))) : near(Sys.k, k, dt * 8); cam.position.copy(o).addScaledVector(w, Sys.k); cam.position.y = Math.max(0.35, cam.position.y); }
    Sys.eye.copy(cam.position);
  },
  /** Bring the view back behind the car when nobody is looking around. */
  follow2(dt, player, Sys) { const y = this.yaw, dy = wrap(y - (this.ly ?? y)); this.ly = y; if (Sys.view) player.yaw += dy; const turned = Math.abs(wrap(player.yaw - (this.py ?? player.yaw)) - (Sys.view ? dy : 0)) > 2e-4 || Math.abs(player.pitch - (this.pp ?? player.pitch)) > 2e-4; this.still = turned ? 0 : (this.still || 0) + dt; if (this.up && (this.up[1] < 0.6 || !this.onG && this.air > 8 || (this.acc && this.acc.length && this.acc.length() > 60))) this.tumT = 1.1; else this.tumT = Math.max(0, (this.tumT || 0) - dt); if (!(this.tumT > 0) && !(Sys.place && !Sys.place.drive) && this.still > (Sys.view ? 1.6 : 0.9) && Math.abs(this.v) > 1.2) { const back = !Sys.view && this.v < -3 ? 0 : 0, k = Math.min(1, dt * (Sys.view ? 3 : 2.6)); player.yaw += wrap(y + Math.PI + back - player.yaw) * k; player.pitch += ((Sys.view ? -0.06 : -0.16) - player.pitch) * k * 0.6; } this.py = player.yaw; this.pp = player.pitch; },
  /** Where the driver ends up on getting out: beside the door if there is room. */
  wayOut(force, eye = this.eye) {
    const g = this.g, R = g.RAPIER, t = this.body.isValid() ? this.body.translation() : g.player.position, y = this.yaw, q = _q.setFromAxisAngle(UP, y), shape = new R.Capsule(0.55, 0.32), S = this.S, sx = Math.sign((eye || this.eye).x) || 1, ez = (eye || this.eye).z; if (force) return null; for (const [x, z] of [[sx * (S.W / 2 + 0.55), ez], [-sx * (S.W / 2 + 0.55), ez], [sx * (S.W / 2 + 0.6), S.mid], [-sx * (S.W / 2 + 0.6), S.mid], [0, this.model.lo[2] - 0.7], [0, this.model.hi[2] + 0.7], [sx * (S.W / 2 + 1.7), 0], [-sx * (S.W / 2 + 1.7), 0], [0, this.model.lo[2] - 2.2]]) { const p = V(x, 0, z).applyQuaternion(q); p.x = clamp(p.x + t.x, MAP.minX + 1, MAP.maxX - 1); p.z = clamp(p.z + t.z, MAP.minZ + 1, MAP.maxZ - 1); const r = this.sys.ray; r.origin.x = p.x; r.origin.y = t.y + 1.6; r.origin.z = p.z; r.dir.x = r.dir.z = 0; r.dir.y = -1; const h = g.world.castRay(r, 6, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.body), gy = h ? t.y + 1.6 - (h.timeOfImpact ?? h.toi) : 0; if (gy > t.y + 1.2) continue; if (!g.world.intersectionWithShape({ x: p.x, y: gy + 0.95, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, shape, R.QueryFilterFlags.EXCLUDE_SENSORS)) return V(p.x, gy + 0.05, p.z); } return V(t.x, t.y + S.H + 0.4, t.z);
  },
});
void smooth; void UP;
