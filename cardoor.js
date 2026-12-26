// cardoor.js - doors, lids and side mirrors as solid things of their own: an open door can be bumped into, slammed by a post,
// bent back past its stop and torn off; a mirror folds when it brushes something and is knocked off when it is hit hard.
import * as THREE from 'three';
import { GROUP, igroups, rand, clamp } from './map.js';
import { Car, V, UP } from './cars.js';

const ALL = 0xffff, WORLD = igroups(ALL, GROUP.STATIC | GROUP.PROP | GROUP.NPC | GROUP.RAGDOLL | GROUP.PLAYER), SOLID = igroups(GROUP.PROP, ALL), ONE = new THREE.Vector3(1, 1, 1);
const _w = new THREE.Matrix4(), _m = new THREE.Matrix4(), _f = new THREE.Matrix4(), _g = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = V(), _s = V(), _u = V(), _d = V(), _n = V(), _t = V(), _v = V(), _r = V(), _x = V();
const was = { frame: Car.prototype.frame, dispose: Car.prototype.dispose, lose: Car.prototype.lose, blow: Car.prototype.blow };

Object.assign(Car.prototype, {
  /** Everything that sticks out or can be made to: for each a box, the points that feel for obstacles, and a solid shape while it is out. */
  flapList() {
    if (this.flaps) return this.flaps; const L = this.flaps = [], M = this.model; if (this.isAir || this.isBike || this.isBoat || !M.parts.get('body')) return L;
    for (const d of this.doors) {
      const p = d.p, m = p.meta; if (d.tip || d.base || m.lift || m.gun || m.spin || !m.p) continue; const lo = p.lo.slice(), hi = p.hi.slice(); for (const k of d.kids) if (/^g/.test(k.name)) for (let t = 0; t < 3; t++) { lo[t] = Math.min(lo[t], k.lo[t]); hi[t] = Math.max(hi[t], k.hi[t]); }
      const sz = hi.map((v, i) => v - lo[i]), h = [0, 1, 2].reduce((b, i) => (Math.abs(m.a[i]) > Math.abs(m.a[b]) ? i : b), 0), o = [0, 1, 2].filter((i) => i !== h), wide = sz[o[0]] > sz[o[1]] ? o[0] : o[1], thin = wide === o[0] ? o[1] : o[0], far = Math.abs(hi[wide] - m.p[wide]) > Math.abs(lo[wide] - m.p[wide]) ? hi[wide] : lo[wide], pts = []; if (sz[wide] < 0.12) continue;
      const line = (u, v) => { const q = [0, 0, 0]; q[wide] = m.p[wide] + (far - m.p[wide]) * u; q[h] = lo[h] + sz[h] * v; q[thin] = (lo[thin] + hi[thin]) / 2; return new THREE.Vector3(...q); }, across = [0.2, 0.5, 0.8].map((v) => [line(0.1, v), line(0.99, v)]); for (const u of [0.6, 0.97]) for (const v of [0.22, 0.5, 0.78]) { const q = [0, 0, 0]; q[wide] = m.p[wide] + (far - m.p[wide]) * u; q[h] = lo[h] + sz[h] * v; q[thin] = (lo[thin] + hi[thin]) / 2; pts.push(new THREE.Vector3(...q)); }
      L.push({ d, p, lo, hi, thin, pts, across, out: d.slide ? 0.02 : 0.05, now: pts.map(() => V()), old: null, col: null, load: 0, t: 0 });
    }
    /** f.calm: people bump into it. A mirror, or a door on the move, lets them through. */
    for (const p of M.list) if (/^mir/.test(p.name)) { const s = p.c[0] > 0 ? 1 : -1, y = p.c[1], z = p.c[2], e = s > 0 ? p.hi[0] : p.lo[0], i = s > 0 ? p.lo[0] : p.hi[0], on = p.meta && p.meta.on ? this.parts.get(M.parts.get(p.meta.on)) : null, pts = [new THREE.Vector3(e, y, z), new THREE.Vector3((e + p.c[0]) / 2, p.lo[1] + (p.hi[1] - p.lo[1]) * 0.8, z), new THREE.Vector3((e + p.c[0]) / 2, p.lo[1] + (p.hi[1] - p.lo[1]) * 0.2, z)]; L.push({ mir: true, on, p, s, at: [i, y, z], r: Math.max(0.05, Math.abs(e - i)), lo: p.lo, hi: p.hi, pts, f: 0, now: pts.map(() => V()), old: null, col: null, t: 0 }); }
    return L;
  },
  /** Where a door or mirror is now, in the car's own space. */
  flapMatrix(f, o) {
    if (!f.mir) return o.copy(this.doorMatrix(f.d)); const [x, y, z] = f.at; o.makeTranslation(x, y, z).multiply(_g.makeRotationY(f.f * f.s)).multiply(_g.makeTranslation(-x, -y, -z)); if (f.on && !this.gone.has(f.on.p)) o.premultiply(this.doorMatrix(f.on)); return o;
  },
  mirrorOf(p) { return this.flapList().find((f) => f.mir && f.p === p) || null; },

  /** After each step of the world: has anything out there run into a door or a mirror? */
  arms(h) {
    const L = this.flapList(), g = this.g, b = this.body, by = this.flapBy; this.flapBy = null; if (!L.length || !b.isValid()) return; const t = b.translation(), q = b.rotation(), W = _w.compose(_p.set(t.x, t.y, t.z), _q.set(q.x, q.y, q.z, q.w), ONE).clone(), away = this.prop.heldBy || this.prop.held || this.pressed, ray = this.sys.ray, me = this.prop;
    const free = (c) => { const i = g.colliderInfo.get(c.handle); if (!i) return true; if (i.flap || i.type === 'debris') return false; const p = i.prop; return !(p && (p.car || p.tornFrom === me || p.heldBy === me || (p.held && p.size && p.size.lengthSq() < 0.1))) && !(i.type === 'player' && g.vehicles.driving); };
    for (const f of L) {
      if (this.gone.has(f.p) || (f.d && (f.d.a <= f.out || f.d.slide)) || away) { f.old = null; continue; } if (f.t > 0) f.t -= h;
      const place = () => { _m.multiplyMatrices(W, this.flapMatrix(f, _f)); for (let i = 0; i < f.pts.length; i++) f.now[i].copy(f.pts[i]).applyMatrix4(_m); }; place(); if (!f.old) { f.old = f.now.map((v) => v.clone()); f.oldM = _m.clone(); if (!by) continue; }
      let best = null; const cast = (from, to, pred, c2) => { const l = _d.copy(to).sub(from).length(); if (l < 0.0025 || l > 2.6) return; _d.divideScalar(l); const o = ray.origin; o.x = from.x - _d.x * 0.02; o.y = from.y - _d.y * 0.02; o.z = from.z - _d.z * 0.02; ray.dir.x = _d.x; ray.dir.y = _d.y; ray.dir.z = _d.z; const r = g.world.castRay(ray, l + 0.02, true, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WORLD, undefined, b, pred); if (!r) return; const e = (r.timeOfImpact ?? r.toi) - 0.02, pen = l - Math.max(0, e); if (best && pen <= best.pen) return; best = { pen, c: r.collider, c2, to, at: V(from.x + _d.x * e, from.y + _d.y * e, from.z + _d.z * e), dir: V(_d.x, _d.y, _d.z) }; };
      for (let i = 0; i < f.now.length; i++) cast(f.old[i], f.now[i], free, null);
      // a thin post slips between those points: look along the door as well, and feel again where something stands
      const along = (pred, then) => { if (f.across) for (const [A, B] of f.across) for (const k of [1, 0.5]) { const a = _s.copy(A).applyMatrix4(_m), e = _u.copy(B).applyMatrix4(_m); if (k < 1) { a.lerp(_p.copy(A).applyMatrix4(f.oldM), 0.5); e.lerp(_p.copy(B).applyMatrix4(f.oldM), 0.5); } const l = _d.copy(e).sub(a).length(); _d.divideScalar(l); ray.origin.x = a.x; ray.origin.y = a.y; ray.origin.z = a.z; ray.dir.x = _d.x; ray.dir.y = _d.y; ray.dir.z = _d.z; const r = g.world.castRay(ray, l, true, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WORLD, undefined, b, pred); if (r) { const u = Math.min(1, ((r.timeOfImpact ?? r.toi) + 0.03) / l), q = A.clone().lerp(B, u); then(q.clone().applyMatrix4(f.oldM), q.applyMatrix4(_m)); return; } } }; if (!best) along(free, (o, n) => cast(o, n, free, null));
      if (by) for (const c2 of by) { if (!c2.body.isValid()) continue; const v = c2.body.linvel(), w = c2.body.angvel(), s = c2.body.translation(), pr = (c) => { const i = g.colliderInfo.get(c.handle); return !!(i && i.prop === c2.prop && !i.flap); }; const rel = (p) => { const x = p.x - s.x, y = p.y - s.y, z = p.z - s.z, k = h * 1.35; _x.set(p.x + (v.x + w.y * z - w.z * y) * k, p.y + (v.y + w.z * x - w.x * z) * k, p.z + (v.z + w.x * y - w.y * x) * k); cast(_x.clone(), p, pr, c2); }; for (const p of f.now) rel(p); if (!best) along(pr, (o, n) => rel(n)); }
      if (best) { // how fast this spot of the door moves: with the car, and round its hinge
        const v = b.linvel(), w = b.angvel(), x = best.at.x - t.x, y = best.at.y - t.y, z = best.at.z - t.z; best.vd = V(v.x + w.y * z - w.z * y, v.y + w.z * x - w.x * z, v.z + w.x * y - w.y * x); if (this.clash(f, best, h) === 'held') continue; if (this.gone.has(f.p)) continue; place(); }
      for (let i = 0; i < f.now.length; i++) f.old[i].copy(f.now[i]); f.oldM.copy(_m);
    }
  },
  /** One of them met something: k.at is where, k.pen how far it would be inside, k.vd the speed of the door there. */
  clash(f, k, h) {
    const g = this.g, info = g.colliderInfo.get(k.c.handle) || { type: 'static' }, B = k.c.parent(), vo = V(), at = k.at; if (B && !B.isFixed()) { const v = B.linvel(), w = B.angvel(), s = B.translation(), x = at.x - s.x, y = at.y - s.y, z = at.z - s.z; vo.set(v.x + w.y * z - w.z * y, v.y + w.z * x - w.x * z, v.z + w.x * y - w.y * x); }
    let d = f.d, m, C, ax, arm, r, T; if (d) { m = d.p.meta; C = _x.set(...m.p).applyMatrix4(_m); ax = _u.set(...m.a).applyQuaternion(_q.copy(this.body.rotation())); arm = _s.copy(at).sub(C); arm.addScaledVector(ax, -arm.dot(ax)); r = Math.max(0.15, arm.length()); T = _n.crossVectors(ax, arm).normalize().multiplyScalar(Math.sign(d.max) || 1).clone(); k.vd.addScaledVector(T, (d.broken ? d.v : clamp((d.want - d.a) * 60, -2.4, 2.4)) * Math.abs(d.max) * r); }
    const vr = _r.copy(k.vd).sub(vo).clone(), sp = vr.length(), hurt = (E, m) => { // what the other side feels of it
      const d = vr.clone().normalize(); if (info.type === 'npc' && info.npc && info.npc.alive && sp > 2.2 && !(info.npc.doorT > g.simTime)) { info.npc.doorT = g.simTime + 0.5; g.characters.onBulletHit({ type: 'npc', npc: info.npc, part: 'torso' }, { point: at, dir: d, normal: d.clone().negate(), impulse: 6 + sp * 2.5, power: clamp(sp / 12, 0.1, 0.9), damage: Math.max(1, (sp - 2) * 5), blunt: true, byNPC: true, from: V(at.x - d.x, at.y, at.z - d.z) }); if (info.npc.alive && sp > 3.5) info.npc.toRagdoll('ram', { living: true }); }
      else if (info.type === 'player') { if (f.mir || d.want <= d.a) return; const l = Math.hypot(k.dir.x, k.dir.z) || 1; g.nudge(k.dir.x / l * (k.pen + 0.015), 0, k.dir.z / l * (k.pen + 0.015)); }
      else if (B && B.isDynamic() && !k.c2) { B.applyImpulseAtPoint({ x: d.x * m * sp, y: d.y * m * sp, z: d.z * m * sp }, at, true); if (info.prop && E > 50) g.destruction.queue.push({ prop: info.prop, h: { point: at.clone(), dir: d, energy: Math.min(700, E), tool: 'impact' } }); }
      else if (k.c2 && E > 40 && f.t <= 0) k.c2.struck({ point: at, dir: d, energy: Math.min(600, E), tool: 'impact' }); };
    const back = vr.clone().negate().normalize(), snd = this.sys.snd, soft = info.type === 'player' || info.type === 'npc' || info.type === 'ragdoll'; this.wakeUp();
    if (info.type === 'player') { hurt(0, 0); return; } // a door gives way to whoever is getting out, and moves them aside as it opens
    if (f.mir) {
      const l = _t.copy(vr).applyQuaternion(_q.copy(this.body.rotation()).invert()), way = l.z >= 0 ? 1 : -1; f.f = clamp(f.f + way * Math.min(0.6, k.pen / f.r), -1.35, 1.35); f.moved = true; hurt(0.5 * 1.5 * sp * sp, 0.6);
      if (!soft && (sp > 5.5 || (Math.abs(f.f) > 1.3 && sp > 2.2))) { snd.play('glass1', at, 0.7, rand(1.2, 1.4)); snd.play('clank' + (Math.random() * 3 | 0), at, 0.7, 1.35); g.destruction.bits.burst('shard', 14, at.clone(), V(0, 0.9, 0), 1.8, 0.011, null, 0.12); g.destruction.sparks(at, UP, 5); this.detach(f.p, back.multiplyScalar(Math.min(7, sp * 0.4)).add(V(0, 0.8, 0))); return; }
      if (f.t <= 0) { f.t = 0.2; snd.play('clank' + (Math.random() * 3 | 0), at, clamp(sp * 0.09, 0.08, 0.5), 1.5); if (!soft) this.wear(f.p, sp * 30, null); } return;
    }
    const big = this.truck ? 1.35 : 1, u = -vr.dot(T), turn = Math.min(0.5, k.pen * Math.max(0.25, Math.abs(k.dir.dot(T))) / r / Math.abs(d.max)), kg = 11 * big, E = 0.5 * kg * u * u;
    hurt(E, kg * 0.6); const mark = () => { if (f.t > 0 || soft) return; f.t = 0.22; if (E > 25) this.struck({ point: at, dir: back.clone(), energy: Math.min(850, 20 + E * 1.3), tool: 'impact' }); else if (sp > 0.6) snd.play('dent' + (Math.random() * 4 | 0), at, clamp(sp * 0.12, 0.1, 0.5), 1.1); }, off = () => { snd.play('crash0', at, 0.75, rand(1.2, 1.4)); g.destruction.sparks(at, UP, 16); this.detach(d.p, back.clone().multiplyScalar(Math.min(9, 1 + sp * 0.45)).add(V(0, 1 + sp * 0.06, 0))); };
    if (u >= 0) { // pushed open, against its stop in the end
      const a = d.a + turn; if (a <= 1.02) { d.a = a; if (d.broken) d.v = Math.max(d.v, u / (r * Math.abs(d.max))); else d.want = Math.max(d.want, Math.min(1, a)); mark(); return; }
      d.a = Math.min(1.12, Math.max(d.a, 1.02)); mark(); if (this.gone.has(d.p) || soft) return; if (u > 3 * big || k.pen > 0.11) { off(); return; } const J = Math.min(9000 * big * h, u * 300); this.body.applyImpulseAtPoint({ x: T.x * J, y: T.y * J, z: T.z * J }, at, true); f.load += J * u; if (f.load > 350 * big) this.spring(d); if (f.load > 1100 * big) off(); return 'held';
    } else { // slammed
      if (d.a <= 0.02) return; d.a = Math.max(0, d.a - turn); mark(); if (this.gone.has(d.p) || soft) { if (!d.broken) d.want = Math.min(d.want, d.a < 0.15 ? 0 : d.a); return; } if (-u > 8.5 * big) { off(); return; } if (-u > 5 * big) { this.spring(d); for (const G of this.glass) if (d.kids.includes(G.p) && Math.random() < 0.7) this.shatter(G); }
      if (d.broken) d.v = Math.min(d.v, u / (r * Math.abs(d.max))); else { d.want = d.a < 0.15 ? 0 : d.a; if (!d.want) d.latch = true; }
    }
  },
  /** The solid shapes follow what the eye sees. */
  shells() {
    const g = this.g, R = g.RAPIER, b = this.body; if (!b.isValid()) return; for (const f of this.flapList()) {
      const on = !this.gone.has(f.p) && !this.pressed && (f.mir || f.d.a > f.out); if (!on) { this.unshell(f); continue; } const M = this.flapMatrix(f, _f), e = M.elements, key = e[0] * 3 + e[2] * 5 + e[12] * 7 + e[13] * 11 + e[14] * 13 + e[5] * 17; if (f.col && f.col.isValid() && f.key !== undefined && Math.abs(key - f.key) < 2e-4 && (f.mir || f.calm)) continue;
      if (!f.col || !f.col.isValid()) { const sz = f.hi.map((v, i) => Math.max(0.012, (v - f.lo[i]) / 2 * (f.mir ? 0.9 : i === f.thin ? 0.7 : 0.97))); f.col = g.world.createCollider(R.ColliderDesc.cuboid(...sz).setDensity(0).setFriction(0.5).setRestitution(0.05).setCollisionGroups(SOLID).setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(f.mir ? 250 : 900), b); g.colliderInfo.set(f.col.handle, { type: 'prop', prop: this.prop, core: false, flap: f }); }
      if (f.d) { const calm = f.d.broken ? Math.abs(f.d.v) < 0.4 : f.d.want >= f.d.a - 0.02 && f.d.a > 0.5; f.calm = calm; }
      f.key = key; _p.set((f.lo[0] + f.hi[0]) / 2, (f.lo[1] + f.hi[1]) / 2, (f.lo[2] + f.hi[2]) / 2).applyMatrix4(M); _q.setFromRotationMatrix(M); f.col.setTranslationWrtParent({ x: _p.x, y: _p.y, z: _p.z }); f.col.setRotationWrtParent({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
    }
  },
  unshell(f) { if (!f.col) return; this.g.colliderInfo.delete(f.col.handle); if (f.col.isValid()) this.g.world.removeCollider(f.col, false); f.col = null; f.key = undefined; f.calm = undefined; },

  frame(dt) {
    was.frame.call(this, dt); if (!this.body.isValid() || !this.flapList().length) return; const sleepy = this.body.isSleeping() && !this.flapBusy; this.flapBusy = false;
    for (const f of this.flaps) { if (this.gone.has(f.p)) continue; if (f.mir) { const a = f.on ? f.on.a : 0; if (f.moved || a !== f.seen) { f.seen = a; f.moved = false; if (f.f || f.on) { const e = this.flapMatrix(f, _f).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) ROW[r * 4 + c] = e[c * 4 + r]; this.skin.setPart(f.p.i, ROW); this.flapBusy = true; } } }
      else if (f.d.broken && f.d.a > 0.02 && /^hood/.test(f.p.name) && this.v > 13) { f.d.v += (this.v - 13) * 0.6 * dt; if (this.v > 33 && f.d.a > 0.95) this.detach(f.p, V(0, 6, 0)); } } // the wind gets under a loose bonnet
    if (!sleepy || !this.shelled || this.doors.some((d) => d.a !== d.shell)) { this.shelled = true; for (const d of this.doors) d.shell = d.a; this.shells(); }
  },
  /** A kick or a blow swings a door that stands open. */
  blow(hit, E, tool, w, wn, h) {
    was.blow.call(this, hit, E, tool, w, wn, h); const d = this.parts.get(hit.p) || (hit.p.meta && hit.p.meta.on && this.parts.get(this.model.parts.get(hit.p.meta.on))); if (tool === 'impact' || !d || this.gone.has(d.p) || d.a < 0.04 || d.slide || d.tip || d.base || !d.p.meta.p) return; const m = d.p.meta, r = _s.copy(hit.at).sub(_t.set(...m.p)), a = _u.set(...m.a); r.addScaledVector(a, -r.dot(a)); const T = _n.crossVectors(a, r).multiplyScalar(Math.sign(d.max)), k = T.dot(hit.d) * Math.sqrt(E * 2 / 24) / Math.max(0.1, r.lengthSq()) / Math.abs(d.max) * 0.5; if (d.broken) d.v = clamp(d.v + k, -8, 8); else if (k > 0.3 && d.a > 0.95) this.wear(d.p, E, hit.d); else if (Math.abs(k) > 0.15) { d.want = k > 0 ? 1 : 0; d.latch = !d.want; }
  },
  lose(p) { was.lose.call(this, p); if (this.flaps) for (const f of this.flaps) if (f.p === p) this.unshell(f); },
  dispose() { if (this.flaps) for (const f of this.flaps) if (f.col) this.g.colliderInfo.delete(f.col.handle); was.dispose.call(this); },
});
const ROW = new Float32Array(12);
