// wreck.js - how big things come apart. A cut aircraft section does not drop off like a slice: the seam
// turns into a hinge of tearing metal, the piece sags, opens the gap, and only then lets go. Where it
// lands the hull crumples by the energy it really brings, windows burst, panels spring off, and joints
// further up fail under the bending load. Cars crumple the same way when something drops them.
import * as THREE from 'three';
import * as M from './meshops.js';
import { rand, clamp } from './map.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion();
const plain = (v) => ({ x: v.x, y: v.y, z: v.z }), plainQ = (q) => ({ x: q.x, y: q.y, z: q.z, w: q.w }), G = 9.81;
/** Crushing pressure in Pa, and how far a thing of that sort can be squashed before it is solid. */
const KIND = { hull: { p: 24000, most: 0.34 }, wing: { p: 70000, most: 0.28 }, engine: { p: 150000, most: 0.3 }, jet: { p: 42000, most: 0.35 }, car: { p: 70000, most: 0.4 }, scrap: { p: 30000, most: 0.5 } };
const SHEET = /^(crown|left|right|belly|wing|tip|le|flap|fin|stab|cowl|glove|body|nacelle|nose|radome|hood|roof|door|leaf|boom|dorsal|fairing|saddle|trunk|side|floor|engine|inlet)/;
/** Things hung on the outside: a hard knock takes them off whole. */
const LIMB = /^(gear|ngear|door|leaf|aerials|probes|pitot|ventral|prop$|canopy|cframe|gunpod|ramp|flap|wheel|mirror|bumper|pylon|apu|hood|trunk)/, WINGS = /^(wing|tip|fin|stab|boom|nozzle|glove|engine|nacelle)/;

export class Wrecks {
  constructor(game) { this.game = game; this.live = new Map(); this.tears = []; this.ties = []; this.jobs = []; this.skips = []; this.bits = new Set(); this.t = 0; }
  clear() { this.live.clear(); this.bits.clear(); this.tears.length = this.ties.length = this.jobs.length = this.skips.length = 0; }

  /* ---------------------------------------- who is falling ---------------------------------- */

  /** Watch a heavy loose thing: it will crumple where it hits. */
  add(p, kind = 'scrap') {
    if (this.live.has(p) || !p.body.isValid()) return; const b = p.body; b.setSoftCcdPrediction(0.25); if (kind !== 'car') { b.setAdditionalSolverIterations(this.game.isMobile ? 2 : 6); b.setAngularDamping(0.25); b.setLinearDamping(0.03); }
    this.live.set(p, { p, kind, K: KIND[kind], v: V(), w: V(), on: false, cool: 0, sum: 0, calm: 0, R: p.size ? p.size.length() / 2 : 2 }); p.wreck = kind;
  }
  /** Two things that still overlap because one has just come out of the other. */
  apart(a, b, sec = 0.5) { if (a === b || (a.skip && a.skip.has(b))) return; (a.skip ||= new Set()).add(b); (b.skip ||= new Set()).add(a); this.skips.push({ a, b, t: this.game.simTime + sec }); this.hook(a); this.hook(b); }
  hook(p) { if (p.veh || p.hooked === p.cols) return; const R = this.game.RAPIER; for (const c of p.cols) if (c.isValid()) c.setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS); p.hooked = p.cols; }
  ignore(a, b) { const p = a && a.prop, q = b && b.prop; return !!(p && q && p.skip && p.skip.has(q)); }
  overlap(a, b) {
    if (!a.body.isValid() || !b.body.isValid()) return false; const C = (p) => (p.veh ? [...p.cols, ...p.veh.bodies.map((x) => x[1])] : p.cols), A = C(a), B = C(b), [s, l] = A.length <= B.length ? [A, B] : [B, A], set = new Set(l.map((c) => c.handle)), w = this.game.world; let hit = false;
    for (const c of s) { if (!c.isValid()) continue; w.intersectionsWithShape(c.translation(), c.rotation(), c.shape, () => { hit = true; return false; }, undefined, undefined, undefined, undefined, (o) => set.has(o.handle)); if (hit) return true; } return false;
  }
  /** A piece has come off `from`: the two may pass through each other until they are clear. */
  born(f, from, sibs = []) {
    this.apart(f, from); for (const s of sibs) this.apart(f, s); if (this.ties.length) for (const q of this.beyond(from, null).set) if (q && q !== from) this.apart(f, q); if (from.sect && from.sect.plane && f.size && f.size.length() > 1.2) for (const q of from.sect.plane.S.values()) if (q.prop && q.prop !== from && q.prop.body.isValid() && this.overlap(f, q.prop)) this.apart(f, q.prop);
    if (f.dmg && f.dmg.members.some((c) => /^n?gear/.test(c.piece || ''))) { if (from.sect && from.sect.plane) for (const q of from.sect.plane.S.values()) if (q.prop && q.prop !== f && q.prop.body.isValid()) { if (f.skip) f.skip.delete(q.prop); this.apart(f, q.prop, 2.6); } const v = f.body.linvel(), a = rand(0, 6.28); f.body.setLinvel({ x: v.x + Math.cos(a) * 1.2, y: v.y, z: v.z + Math.sin(a) * 1.2 }, true); f.body.setAngvel({ x: Math.sin(a) * 2.4, y: 0, z: -Math.cos(a) * 2.4 }, true); } // a leg on its own does not stay up
    const m = f.body.mass(); f.debris = this.game.simTime + 0.5; this.bits.add(f); if ((from.wreck || from.sect) && m > 160) this.add(f, m > 900 && from.wreck === 'jet' ? 'jet' : 'scrap');
  }

  /* ---------------------------------------- joints ------------------------------------------- */

  /** Keep two sections of one hull together with a joint that a hard landing can break. o: { a, b, p (world), half, cap, link } */
  tie(o) {
    const R = this.game.RAPIER, A = o.a.body, B = o.b.body, loc = (b) => _a.copy(o.p).sub(b.translation()).applyQuaternion(_q.copy(b.rotation()).invert()).clone(), qa = _q.copy(A.rotation()).invert().clone(), qb = _r.copy(B.rotation()).invert().clone();
    o.pa = loc(A); o.pb = loc(B); o.q0 = qb.clone().multiply(_q.copy(A.rotation())); const J = this.game.world.createImpulseJoint(R.JointData.fixed(plain(o.pa), plainQ(qa), plain(o.pb), plainQ(qb)), A, B, true); J.setContactsEnabled(false); o.J = J; this.ties.push(o); return o;
  }
  /** The seam between two sections gives way. a sinks away from b, turning about the side that is pressed together. */
  tear(o, sag = 1) {
    const g = this.game, R = g.RAPIER, A = o.a.body, B = o.b.body; const M0 = this.beyond(o.a, o.b), d = M0.com.sub(o.p), dh = V(d.x, 0, d.z); let lever = dh.length(); if (lever < 0.3) { dh.set(rand(-1, 1), 0, rand(-1, 1)); lever = 0.3; } dh.normalize();
    const ax = V().crossVectors(UP, dh).normalize(), at = o.p.clone().addScaledVector(UP, -sag * o.half * 0.92); const loc = (b) => _a.copy(at).sub(b.translation()).applyQuaternion(_q.copy(b.rotation()).invert()).clone();
    o.pa = loc(A); o.pb = loc(B); o.axis = ax.clone().applyQuaternion(_q.copy(B.rotation()).invert()); o.q0 = _q.copy(B.rotation()).invert().multiply(_r.copy(A.rotation())).clone(); const axA = ax.clone().applyQuaternion(_q.copy(A.rotation()).invert());
    // Rapier takes one axis for both bodies; sections of one aircraft share their orientation until a seam between them bends
    if (axA.distanceTo(o.axis) > 0.03) { this.apart(o.a, o.b, 0.4); return null; }
    const J = o.J = g.world.createImpulseJoint(R.JointData.revolute(plain(o.pa), plain(o.pb), plain(o.axis)), A, B, true); J.setContactsEnabled(false); if (J.configureMotorModel) J.configureMotorModel(R.MotorModel.ForceBased);
    const dw = o.dir ? o.dir.clone().multiplyScalar(o.dir.dot(d) < 0 ? -1 : 1) : dh; o.outA = dw.clone().applyQuaternion(_q.copy(A.rotation()).invert()); o.outB = dw.clone().applyQuaternion(_q.copy(B.rotation()).invert()); Object.assign(o, { c: M0.m * G * lever / (o.rate || 0.5), t: 0, th: 0, notch: 0, sag, max: (o.max || 0.42) * rand(0.8, 1.2) }); J.configureMotorVelocity(0, o.c * 1.6); this.tears.push(o); A.wakeUp(); g.destruction.sound('groan', o.p, 1); return o;
  }
  /** Everything that hangs on a by whole joints, leaving b out: its mass and centre. */
  beyond(a, b) {
    const seen = new Set([a, b]), go = [a], com = V(); let m = 0; while (go.length) { const p = go.pop(); if (!p.body.isValid()) continue; const k = p.body.mass(); com.addScaledVector(_a.copy(p.body.worldCom()), k); m += k; for (const t of this.ties) { const q = t.a === p ? t.b : t.b === p ? t.a : null; if (q && !seen.has(q)) { seen.add(q); go.push(q); } } }
    return { m, com: com.multiplyScalar(1 / Math.max(1, m)), set: seen };
  }
  /** A seam that lets go at once, with nothing to swing on. */
  snap(o) { const d = _c.copy(o.a.body.worldCom()).sub(o.p).clone(), dw = o.dir ? o.dir.clone().multiplyScalar(o.dir.dot(d) < 0 ? -1 : 1) : d.normalize(), loc = (b) => _a.copy(o.p).sub(b.translation()).applyQuaternion(_q.copy(b.rotation()).invert()).clone(); o.pa = loc(o.a.body); o.pb = loc(o.b.body); o.sag = 0; o.outA = dw.clone().applyQuaternion(_q.copy(o.a.body.rotation()).invert()); o.outB = dw.clone().applyQuaternion(_q.copy(o.b.body.rotation()).invert()); this.part(o); }
  loose(o) { if (o.J && o.a.body.isValid() && o.b.body.isValid()) { try { this.game.world.removeImpulseJoint(o.J, true); } catch { /* it went with its body */ } } o.J = null; }
  /** A whole joint fails: from then on it bends. up: the load pushed the far end upwards. */
  fail(o, up = false) { const i = this.ties.indexOf(o); if (i < 0) return; this.ties.splice(i, 1); this.loose(o); if (o.link) o.link.hp = 0; if (!o.a.body.isValid() || !o.b.body.isValid()) return; const A = this.beyond(o.a, o.b), B = this.beyond(o.b, o.a); if (A.m > B.m) { [o.a, o.b] = [o.b, o.a]; } this.tear(o, up ? -1 : 1); }
  /** The last strips let go. */
  part(o, quiet = false) {
    const i = this.tears.indexOf(o); if (i >= 0) this.tears.splice(i, 1); this.loose(o); const g = this.game; for (const p of [o.a, o.b]) if (!p.body.isValid()) return; this.apart(o.a, o.b, 0.35); if (quiet) return;
    const at = _c.copy(o.pb).applyQuaternion(_q.copy(o.b.body.rotation())).add(o.b.body.translation()).addScaledVector(UP, o.sag * o.half).clone(); g.destruction.sndT = 0; g.destruction.sound('rip', at, 1); g.destruction.sparks(at, UP, 16);
    if (o.axial) { this.jobs.push(() => this.ragged(o.a, o, 1)); this.jobs.push(() => this.ragged(o.b, o, -1)); }
  }
  /** Is a on a joint, tight or bending? */
  joined(p) { return this.ties.some((t) => t.a === p || t.b === p) || this.tears.some((t) => t.a === p || t.b === p); }
  release(p) { for (const o of this.ties.filter((t) => t.a === p || t.b === p)) { this.ties.splice(this.ties.indexOf(o), 1); this.loose(o); } for (const o of this.tears.filter((t) => t.a === p || t.b === p)) this.part(o, true); }

  /* ---------------------------------------- every step --------------------------------------- */

  before() { for (const I of this.live.values()) { const b = I.p.body; const ok = b.isValid() && b.isDynamic(), slept = ok && b.isSleeping(); I.on = ok && !slept; I.slept = slept; if (I.on) { I.v.copy(b.linvel()); I.w.copy(b.angvel()); } else if (slept) { I.v.set(0, 0, 0); I.w.set(0, 0, 0); } } }
  after(h) {
    const g = this.game;
    for (const [p, I] of this.live) {
      const b = p.body; if (!b.isValid() || !g.map.props.includes(p)) { this.live.delete(p); continue; } if (!I.on && !(I.slept && b.isDynamic() && !b.isSleeping())) continue; I.cool -= h; const u = b.linvel(), w = b.angvel();
      const dv = Math.hypot(u.x - I.v.x, u.y - I.v.y + G * h, u.z - I.v.z), dw = Math.hypot(w.x - I.w.x, w.y - I.w.y, w.z - I.w.z), sp = Math.hypot(u.x, u.y, u.z), sw = Math.hypot(w.x, w.y, w.z);
      if (I.cool <= 0 && dv + dw * I.R * 0.4 > 0.55 && !p.held && !p.frozen) { const c = this.contact(I); if (c && c.vn > (I.kind === 'car' ? 3.2 : 1.5)) { I.cool = 0.07; this.crash(I, c); } else if (c && c.slip > 1.6 && Math.random() < 0.3) { g.destruction.sparks(c.at, UP, 4); } }
      // nothing this heavy ever moves faster than a fall could make it
      const top = I.kind === 'car' ? 30 : 24; if (sp > top) b.setLinvel({ x: u.x * top / sp, y: u.y * top / sp, z: u.z * top / sp }, true); const tw = I.kind === 'car' ? 9 : clamp(14 / I.R, 1.6, 7); if (sw > tw) b.setAngvel({ x: w.x * tw / sw, y: w.y * tw / sw, z: w.z * tw / sw }, true);
      // big wrecks settle: friction inside torn metal stops them rocking for ever
      if (I.kind !== 'car') { if (sp < 0.35 && sw < 0.25) { I.calm += h; if (I.calm > 0.5) { b.setLinearDamping(1.2); b.setAngularDamping(3.5); if (I.calm > 2.5 && sp < 0.12 && sw < 0.08 && !p.heldBy) { b.setLinvel({ x: 0, y: 0, z: 0 }, false); b.setAngvel({ x: 0, y: 0, z: 0 }, false); b.sleep(); I.calm = 0.6; } } } else if (I.calm > 0) { I.calm = 0; b.setLinearDamping(0.03); b.setAngularDamping(0.25); } }
    }
    for (const o of this.tears.slice()) this.bend(o, h);
    for (let i = this.ties.length - 1; i >= 0; i--) { const o = this.ties[i]; if (!o.a.body.isValid() || !o.b.body.isValid()) { this.ties.splice(i, 1); } }
  }
  /** Once a frame: mesh work that can wait, and pairs that have come clear of each other. */
  update() {
    const g = this.game; const t0 = performance.now(); let n = 4; while (n-- > 0 && this.jobs.length && performance.now() - t0 < 5) this.jobs.shift()();
    for (const p of this.bits) { if (!p.body.isValid()) { this.bits.delete(p); continue; } if (p.body.isSleeping()) { p.spd = 0; continue; } const v = p.body.linvel(); p.spd = Math.max((p.spd || 0) * 0.5, Math.hypot(v.x, v.y, v.z)); if (p.spd > 18) p.body.setLinvel({ x: v.x * 18 / p.spd, y: v.y * 18 / p.spd, z: v.z * 18 / p.spd }, true);
      if (g.yard && g.yard.planes && g.yard.planes.length) { const t = p.body.translation(); if (t.y < -0.3) { this.sunk = (this.sunk || 0) + 1; p.body.setTranslation({ x: t.x, y: 0.35, z: t.z }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); } } }
    let budget = g.isMobile ? 3 : 6; for (let i = this.skips.length - 1; i >= 0; i--) { const s = this.skips[i]; if (s.t > g.simTime) continue; const gone = !s.a.body.isValid() || !s.b.body.isValid(); if (!gone && ((s.a.body.isSleeping() && s.b.body.isSleeping()) || this.overlap(s.a, s.b))) { s.t = g.simTime + 0.2; if (budget-- < 0) break; continue; } this.skips.splice(i, 1); if (s.a.skip) s.a.skip.delete(s.b); if (s.b.skip) s.b.skip.delete(s.a); break; }
    for (const p of new Set(this.skips.flatMap((s) => [s.a, s.b]))) if (p.body.isValid()) this.hook(p);
  }
  bend(o, h) {
    const g = this.game, X = g.destruction, A = o.a.body, B = o.b.body; if (!A.isValid() || !B.isValid()) { this.tears.splice(this.tears.indexOf(o), 1); return; } o.t += h; _q.copy(B.rotation()).invert().multiply(_r.copy(A.rotation())); _q.multiply(_r.copy(o.q0).invert()); const s = _q.x * o.axis.x + _q.y * o.axis.y + _q.z * o.axis.z, th = Math.abs(2 * Math.atan2(s, _q.w)); o.th = th > Math.PI ? 2 * Math.PI - th : th; const f = o.th / o.max;
    if (o.J && o.J.configureMotorVelocity) o.J.configureMotorVelocity(0, o.c * Math.max(0.05, 1.5 * Math.pow(Math.max(0, 1 - f), 1.4)));
    if (f > [0.12, 0.35, 0.6, 0.82, 9][o.notch]) { o.notch++; const at = _c.copy(o.pb).applyQuaternion(_q.copy(B.rotation())).add(B.translation()).addScaledVector(UP, o.sag * o.half * 1.8).clone(); X.sndT = 0; X.sound(o.notch % 2 ? 'groan' : 'rip', at, 1); X.sparks(at, UP, 9); X.bits.burst('scrap', 5, at, V(0, 1.5, 0), 2, 0.05, '#c9ccce', 0.6); if (o.notch === 1 && o.axial) { const q = [o.a, o.b][Math.random() < 0.5 ? 0 : 1]; this.jobs.push(() => this.shed(q, at, 1)); } }
    const wa = A.angvel(), slow = Math.abs(wa.x) + Math.abs(wa.y) + Math.abs(wa.z) < 0.03, idle = slow || (o.t > 1.2 && Math.abs(o.th - (o.was || 0)) < 0.004); o.was = (o.was || 0) + (o.th - (o.was || 0)) * Math.min(1, h * 3); if (idle && o.th > 0.05) o.rest = (o.rest || 0) + h; else o.rest = 0; if (o.th > o.max || (o.rest > 1.1 && f > 0.25) || (o.t > 2.6 && o.th < 0.05 && slow)) this.part(o); // bent far enough, or lying on the ground, or cut clean through while something else holds it up
    else if (idle && o.t > 3 && f < 0.3) { o.c *= 0.55; o.creep = (o.creep || 0) + 1; o.t = o.creep > 5 ? 99 : 2; } // a seam that only leans keeps creeping until it moves or comes to rest
    if (o.t > 14 && (slow || o.t > 90)) this.part(o);
  }
  /** Where and how hard a thing has just touched something, judged by how it moved before the step. */
  contact(I) {
    const g = this.game, w = g.world, p = I.p, com = _c.copy(p.body.worldCom()).clone(), out = { vn: 0, slip: 0, at: V(), n: V(), other: null, m: 0, mem: null }; let sum = 0; const at = V(), n = V();
    for (const c of p.cols) {
      if (!c.isValid()) continue; w.contactPairsWith(c, (c2) => {
        const i2 = g.colliderInfo.get(c2.handle); if (i2 && i2.type === 'prop' && (i2.prop === p || (p.skip && p.skip.has(i2.prop)))) return; const L = i2 && i2.type === 'prop' ? this.live.get(i2.prop) : null, par = c2.parent();
        w.contactPair(c, c2, (m, flipped) => { const k = m.numSolverContacts(); if (!k) return; const q = m.normal(), s = flipped ? 1 : -1; for (let i = 0; i < k; i++) { const x = m.solverContactPoint(i); if (!x) continue; _a.set(x.x, x.y, x.z).sub(com); _b.crossVectors(I.w, _a).add(I.v); if (L && L.on) _b.sub(L.v); else if (par && par.isDynamic()) _b.sub(par.linvel()); else if (par && par.isKinematic()) _b.sub(par.linvel()); const vn = -(_b.x * q.x + _b.y * q.y + _b.z * q.z) * s; if (vn < 0.25) { out.slip = Math.max(out.slip, _b.length()); continue; } sum += vn; at.x += x.x * vn; at.y += x.y * vn; at.z += x.z * vn; n.x += q.x * s * vn; n.y += q.y * s * vn; n.z += q.z * s * vn; if (vn > out.vn) { out.vn = vn; out.other = i2 && i2.type === 'prop' ? i2.prop : null; out.mem = p.memOf && p.memOf.get(c.handle); } } });
      });
    }
    if (!sum) return out.slip ? out : null; out.at.copy(at).multiplyScalar(1 / sum); out.n.copy(n).normalize(); if (out.n.lengthSq() < 0.5) out.n.set(0, 1, 0); return out;
  }

  /* ---------------------------------------- crumpling ---------------------------------------- */

  crash(I, c) {
    const g = this.game, X = g.destruction, p = I.p, b = p.body, D = X.structure(p); if (!D || !X.on) return; const mob = g.isMobile, m = b.mass(), com = _c.copy(b.worldCom()), r = _a.copy(c.at).sub(com), arm = _b.crossVectors(r, c.n).lengthSq(), Ii = m * I.R * I.R / 3.2; let me = 1 / (1 / m + arm / Ii);
    if (c.other && !c.other.still && c.other.body.isValid() && c.other.body.isDynamic()) me = 1 / (1 / me + 1 / Math.max(1, c.other.body.mass())); const E = c.E || 0.5 * me * c.vn * c.vn, hard = E / Math.max(1, m);
    // noise and dust by the size of the blow
    const vol = clamp(Math.sqrt(E) / 420, 0.12, 1); X.sndT = 0; X.sound(E > 9000 ? 'groan' : 'metal', c.at, vol, 1); X.sndT = 0; X.sound('metal', c.at, vol, 1); if (I.kind !== 'car' && E > 12000 && g.yard) g.yard.boom(c.at, clamp(vol, 0.2, 0.9)); X.sparks(c.at, UP, Math.round(4 + vol * 12)); if (!(E > 0)) return;
    this.load(p, c, E); // what the blow does to the joints behind it
    const inv = _q.copy(b.rotation()).invert().clone(), n = c.n.clone().applyQuaternion(inv), pl = V().copy(c.at).sub(b.translation()).applyQuaternion(inv).add(D.off);
    // hung-on parts and wings come off when they are what was hit
    const mem = c.mem && D.members.includes(c.mem) ? c.mem : null; if (mem && D.members.length > 1) { const lim = LIMB.test(mem.piece || '') ? 26 : WINGS.test(mem.piece || '') && (I.kind === 'jet' || I.kind === 'scrap') ? 34 : 0; if (lim && E * 0.8 > lim * mem.m + (lim === 26 ? 250 : 1500)) { for (const o of D.bonds) if (o.a === mem || o.b === mem) o.hp = 0; D.changed = D.split = true; X.sndT = 0; X.sound('rip', c.at, 1); } }
    let lo = Infinity, hi = -Infinity; for (const q of D.members) for (const s of q.parts.values()) for (let i = 0; i < s.n * 3; i += 3) { const t = s.P[i] * n.x + s.P[i + 1] * n.y + s.P[i + 2] * n.z; if (t < lo) lo = t; if (t > hi) hi = t; }
    const H = hi - lo; if (!(H > 0.05)) return; const small = c.r ? c.r : c.other && !c.other.still ? clamp((c.other.size ? c.other.size.length() : 1) * 0.35, 0.4, 3) : 0, seat = Math.max(lo, pl.dot(n) - 0.12);
    // work: pressure times the area met so far, up to the energy there is
    const u = Math.abs(n.y) < 0.8 ? V().crossVectors(n, UP).normalize() : V().crossVectors(n, V(1, 0, 0)).normalize(), v = V().crossVectors(n, u), most = Math.max(0.05, Math.min(1.1, H * Math.max(I.K.most, c.E ? 0.62 : 0)) - I.sum), step = 0.04, N = 28, box = Array.from({ length: N }, () => [1e9, -1e9, 1e9, -1e9]);
    for (const q of D.members) for (const s of q.parts.values()) for (let i = 0; i < s.n * 3; i += 3) { const x = s.P[i], y = s.P[i + 1], z = s.P[i + 2], t = x * n.x + y * n.y + z * n.z - seat; if (t > step * N) continue; const a = x * u.x + y * u.y + z * u.z, e = x * v.x + y * v.y + z * v.z; if (small && Math.hypot(a - pl.dot(u), e - pl.dot(v)) > small) continue; const B = box[Math.max(0, Math.floor(t / step))]; if (a < B[0]) B[0] = a; if (a > B[1]) B[1] = a; if (e < B[2]) B[2] = e; if (e > B[3]) B[3] = e; }
    const A = [1e9, -1e9, 1e9, -1e9]; let d = 0, W = 0; for (let k = 0; k < N && d < most && W < E; k++) { A[0] = Math.min(A[0], box[k][0]); A[1] = Math.max(A[1], box[k][1]); A[2] = Math.min(A[2], box[k][2]); A[3] = Math.max(A[3], box[k][3]); const S = Math.max(0.15, (A[1] - A[0]) * (A[3] - A[2]) * 0.6), w = I.K.p * S * step; d += step * Math.min(1, (E - W) / w); W += w; }
    d = Math.min(d, most); const f = clamp(W / E, 0, 1), keep = Math.sqrt(Math.max(0, 1 - f)); if (d < 0.025) { if (D.split) X.mark(p); return; }
    I.sum += d * 0.8; this.squash(p, D, n, seat, d, H - (seat - lo), small ? { at: pl, r: small } : null, mob);
    // glass in the squashed part bursts; sheets there spring their rivets
    const inZone = (q) => { const e = [0, 1, 2].reduce((s, k) => s + Math.min(q.lo[k] * n.getComponent(k), q.hi[k] * n.getComponent(k)), 0) - seat; return e < d * 1.5 + 0.1 && (!small || q.mid.distanceTo(pl) < small + q.diag / 2); };
    const Q = b.rotation(), T = b.translation(), world = (x) => x.clone().sub(D.off).applyQuaternion(_q.set(Q.x, Q.y, Q.z, Q.w)).add(T); let shed = 0; const lim = mob ? 2 : 4;
    for (const q of D.members.slice()) { if (D.members.length < 2 || !inZone(q)) continue; if (q.cls === 'glass' || q.cls === 'lcd') { X.bits.burst('shard', mob ? 7 : 14, world(q.mid), c.n.clone().multiplyScalar(1.5), 2.6, 0.035, null, 0.5); D.members.splice(D.members.indexOf(q), 1); D.bonds = D.bonds.filter((o) => o.a !== q && o.b !== q); if (!shed) { X.sndT = 0; X.sound('glass', c.at, 0.8); } continue; }
      if (shed < lim && q !== mem && q.cls === 'metal' && SHEET.test(q.piece || '') && !/^(body|nose|floor)/.test(q.piece) && d > 0.12 && Math.random() < d * 1.1) { shed++; for (const o of D.bonds) if (o.a === q || o.b === q) o.hp = 0; D.split = true; } }
    if (I.kind === 'jet' && hard > 26 && D.members.length > 6 && !D.halved && Math.random() < 0.7) { D.halved = true; this.halve(D); }
    D.changed = true; if (D.split) { D.last = { prop: p, D, h: {}, d: n.clone().negate(), E: Math.min(900, E * 0.02), at: pl, n: n.clone(), tool: 'impact', world: c.at.clone(), wdir: c.n.clone().multiplyScalar(0.4).add(V(0, 0.4, 0)), wn: c.n.clone() }; }
    X.dirty.delete(p); p._bondsAll = D.bonds; X.commit(p); p._bondsAll = null; if (!b.isValid()) return; p.brokeAt = -9;
    if (c.E) return;
    // what the metal did not swallow carries the wreck on into the room it has made
    const go = clamp(Math.max(keep, Math.sqrt(2 * G * d) * 0.7 / c.vn), 0, 0.9), v1 = b.linvel(), w1 = b.angvel(); b.setLinvel({ x: v1.x + (I.v.x * 0.8 - v1.x) * go, y: v1.y + (I.v.y - v1.y) * go, z: v1.z + (I.v.z * 0.8 - v1.z) * go }, true); b.setAngvel({ x: w1.x + (I.w.x - w1.x) * go, y: w1.y + (I.w.y - w1.y) * go, z: w1.z + (I.w.z - w1.z) * go }, true);
  }
  /** Steady pressure from a machine: a claw on a roof, tracks across a bonnet. d: the way it pushes. */
  squeeze(p, at, d, E, r) { if (p.car && p.body.isValid()) { p.car.squeeze(at, d, E, r); return; } if (p.carBit) { p.carBit.squash(at, d); return; } if (!p.body.isValid() || !p.dmg && !p.meta || p.veh || p.machine) return; if (!this.live.has(p)) this.add(p, p.meta && p.meta.car ? 'car' : 'scrap'); const I = this.live.get(p); if (!I) return; this.crash(I, { vn: 2.5, slip: 0, at: V().copy(at), n: V().copy(d), other: null, mem: null, E, r }); }
  /** Hard steel pressed into an ordinary thing: whatever sticks past the tool's face is folded in, every time it is called.
      at: a point of that face, d: the way it pushes, r: how wide. depth: how far, when it is not simply "up to the face". */
  mash(p, at, d, r, depth = 0) {
    const g = this.game, X = g.destruction, b = p.body; if (!b.isValid() || !p.meta || p.paper || p.still || p.veh || p.machine || !X.on) return 0; const t0 = performance.now(); if (t0 < (p.mashT || 0)) return 0; const D = X.structure(p); if (!D || !D.members.length) return 0;
    const q = _q.copy(b.rotation()).clone(), inv = q.clone().invert(), n = V().copy(d).normalize().applyQuaternion(inv), pl = V().copy(at).sub(b.translation()).applyQuaternion(inv).add(D.off); let lo = Infinity, hi = -Infinity, all = Infinity; for (const m of D.members) for (const s of m.parts.values()) for (let i = 0; i < s.n * 3; i += 3) { const x = s.P[i], y = s.P[i + 1], z = s.P[i + 2], t = x * n.x + y * n.y + z * n.z; if (t > hi) hi = t; if (t < all) all = t; const k = t - pl.dot(n); if (Math.hypot(x - pl.x - n.x * k, y - pl.y - n.y * k, z - pl.z - n.z * k) < r && t < lo) lo = t; }
    if (!Number.isFinite(lo)) return 0; const H = hi - lo, room = hi - all; p.tall ||= room; let e = depth || pl.dot(n) - lo; e = Math.min(e, H - p.tall * 0.16, 0.22); if (e < 0.018) return 0; const wide = p.size ? Math.max(p.size.x, p.size.y, p.size.z) : 1;
    this.squash(p, D, n, lo, e, H, r > wide * 0.75 ? null : { at: pl.clone().addScaledVector(n, lo - pl.dot(n)), r }, g.isMobile); const world = V().copy(at), T = V().copy(b.translation());
    for (const m of D.members.slice()) if ((m.cls === 'glass' || m.cls === 'lcd') && D.members.length > 1 && m.mid.distanceTo(pl) < r + 0.3) { X.bits.burst('shard', 9, m.mid.clone().sub(D.off).applyQuaternion(q).add(T), V(0, 1, 0), 2, 0.02, null, 0.2); D.members.splice(D.members.indexOf(m), 1); D.bonds = D.bonds.filter((o) => o.a !== m && o.b !== m); X.sound('glass', world, 0.8); }
    for (const o of D.bonds) o.hp = Math.min(o.hp, 1e9); D.changed = true; p.ds = true; X.redraw(p); X.recollide(p, D.members); p.brokeAt = g.simTime - 1; b.wakeUp(); if (p.dev && !p.dev.dead && e > 0.03) p.dev.onKnock && p.dev.onKnock(500); { const now = performance.now(); p.mashT = now + Math.min(420, (now - t0) * 5); } /* big meshes are folded less often, so the picture keeps moving */ return e;
  }
  /** Press everything below a plane up to it; the metal above gives way in folds and bulges to the sides. */
  squash(p, D, n, seat, d, H, spot, mob) {
    const X = this.game.destruction, K = clamp(Math.max(2.7 * d, 0.7), 0.05, H), mid = V(), ext = V(); { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const c of D.members) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c.lo[k]); hi[k] = Math.max(hi[k], c.hi[k]); } mid.set(...lo).add(_a.set(...hi)).multiplyScalar(0.5); ext.set(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]).multiplyScalar(0.5); }
    const sd = (D.crumples = (D.crumples || 0) + 1) * 3.7, out = V();
    const map = (x) => {
      const s = x.dot(n) - seat; if (s >= K) return; let k = 1; if (spot) { k = Math.exp(-((x.distanceTo(spot.at) / spot.r) ** 2)); if (k < 0.02) return; } const t = clamp(s / K, 0, 1), e = d * k; out.copy(x).sub(mid); out.addScaledVector(n, -out.dot(n)); const w = out.length(), R = Math.max(0.3, Math.min(ext.x, Math.max(ext.y, ext.z)) || 1); if (w > 1e-4) out.divideScalar(w);
      const bow = Math.sin(Math.PI * t) * e, a = M.noise3(x.x * 1.25 + sd, x.y * 1.25, x.z * 1.25, 3), z = M.noise3(x.x * 3.6, x.y * 3.6 + sd, x.z * 3.6, 8); x.addScaledVector(n, (s < 0 ? -s : 0) * k + e * (1 - t) + bow * (0.30 * z)); x.addScaledVector(out, bow * (0.42 * clamp(w / R, 0, 1) + 0.55 * a)); x.z += bow * 0.22 * z;
    };
    this.warp(p, D, map, (c) => [0, 1, 2].reduce((s, k) => s + Math.min(c.lo[k] * n.getComponent(k), c.hi[k] * n.getComponent(k)), 0) - seat < K, (x, y, z) => x * n.x + y * n.y + z * n.z - seat < K, mob ? 0.62 : 0.42);
  }
  /** Move the points of a wreck's members by a map, with the finer mesh a fold needs, and take the physics boxes along. */
  warp(p, D, map, near, inside, edge, share = 1) {
    const X = this.game.destruction, mob = this.game.isMobile; let room = (mob ? 2600 : 7000) * share;
    for (const c of D.members) {
      if (!near(c)) continue; X.own(c); c.marks = null; const sheet = c.cls === 'metal' && c.diag > 0.8 && room > 0;
      for (const [k, s0] of c.parts) { let s = s0; if (sheet && !/^(ac_(ins|liner|seat|instr)|fabric)/.test(k) && s.n / 3 < 2400) { s = M.refine(s0, edge, (P, a, b) => inside(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]) || inside(P[b * 3], P[b * 3 + 1], P[b * 3 + 2]), s0.n / 3 + Math.min(room, mob ? 260 : 700), 3); room -= (s.n - s0.n) / 3; } const P = s.P; for (let i = 0; i < s.n * 3; i += 3) { _a.set(P[i], P[i + 1], P[i + 2]); map(_a); P[i] = _a.x; P[i + 1] = _a.y; P[i + 2] = _a.z; } c.parts.set(k, s); }
      if (c.boxes) for (const o of c.boxes) { const q = _q.set(o[6], o[7], o[8], o[9]), C = V(o[0], o[1], o[2]), E = [0, 1, 2].map((k) => V(k === 0 ? o[3] : 0, k === 1 ? o[4] : 0, k === 2 ? o[5] : 0).applyQuaternion(q)), A = E.map((e) => { const a = C.clone().add(e), b = C.clone().sub(e); map(a); map(b); return a.sub(b).multiplyScalar(0.5); }); map(C); const ord = [0, 1, 2].sort((i, j) => A[j].length() - A[i].length()), L = A.map((a) => a.length()), x = A[ord[0]].clone().normalize(), y = A[ord[1]].clone(); y.addScaledVector(x, -y.dot(x)); if (y.lengthSq() < 1e-8) continue; y.normalize(); const F = []; F[ord[0]] = x; F[ord[1]] = y; const third = ord[2]; F[third] = V().crossVectors(F[(third + 1) % 3], F[(third + 2) % 3]); _r.setFromRotationMatrix(new THREE.Matrix4().makeBasis(F[0], F[1], F[2])); o[0] = C.x; o[1] = C.y; o[2] = C.z; for (let k = 0; k < 3; k++) o[3 + k] = Math.max(0.04, L[k]); o[6] = _r.x; o[7] = _r.y; o[8] = _r.z; o[9] = _r.w; }
      c.hull = null; c.pr = null; c.shape = (c.shape || 0) + 0.1; M.rebound(c); for (const s of c.parts.values()) M.relight(s, c.mid, Math.max(0.3, c.diag), 0.5);
    }
    for (const o of D.bonds) map(o.p);
  }
  /** The torn edge at a seam: teeth, bent lips and a missing sheet or two. side 1: the piece that fell. */
  ragged(p, o, side) {
    const g = this.game, X = g.destruction; if (!p.body.isValid() || !g.map.props.includes(p)) return; const D = X.structure(p); if (!D) return; const b = p.body, inv = _q.copy(b.rotation()).invert().clone(), loc = (side > 0 ? o.pa : o.pb).clone().add(D.off), ax = (side > 0 ? o.outA.clone().negate() : o.outB.clone()).normalize();
    let end = -Infinity; for (const c of D.members) for (const s of c.parts.values()) for (let i = 0; i < s.n * 3; i += 3) end = Math.max(end, s.P[i] * ax.x + s.P[i + 1] * ax.y + s.P[i + 2] * ax.z); const s0 = Math.min(end, loc.dot(ax) + 0.4), W = 0.62, mid = V(), up = UP.clone().applyQuaternion(inv); { let k = 0; for (const c of D.members) if (SHEET.test(c.piece || '')) { mid.add(c.mid); k++; } mid.multiplyScalar(1 / Math.max(1, k)); } const e = V();
    const map = (x) => { const t = (x.dot(ax) - s0 + W) / W; if (t <= 0) return; const k = Math.min(1.2, t), q = M.noise3(x.x * 1.9 + side * 7, x.y * 1.9, x.z * 0.7, 21), z = M.noise3(x.x * 5.2, x.y * 5.2 + side, x.z * 2, 5); e.copy(x).sub(mid); e.addScaledVector(ax, -e.dot(ax)).normalize(); const top = 0.6 + 0.4 * e.dot(up); x.addScaledVector(ax, -k * (0.16 + 0.20 * q + 0.10 * z) * top); x.addScaledVector(e, k * k * (0.16 * z + 0.10 * q)); };
    this.warp(p, D, map, (c) => [0, 1, 2].reduce((s, k) => s + Math.max(c.lo[k] * ax.getComponent(k), c.hi[k] * ax.getComponent(k)), 0) > s0 - W, (x, y, z) => x * ax.x + y * ax.y + z * ax.z > s0 - W, g.isMobile ? 0.5 : 0.34); D.changed = true; const at = _c.copy(mid).addScaledVector(ax, s0 - mid.dot(ax)).sub(D.off).applyQuaternion(_q.copy(b.rotation())).add(b.translation()).clone();
    if (!this.shed(p, at, 1)) { X.redraw(p); X.recollide(p, D.members); if (p.sect && p.still) p.brokeAt = -9; }
  }
  /** Spring n sheets nearest a point. */
  shed(p, at, n) {
    const g = this.game, X = g.destruction; if (!p.body.isValid() || !g.map.props.includes(p)) return 0; const D = X.structure(p); if (!D || D.members.length < 4) return 0; const l = V().copy(at).sub(p.body.translation()).applyQuaternion(_q.copy(p.body.rotation()).invert()).add(D.off), L = D.members.filter((c) => c.cls === 'metal' && /^(crown|left|right)/.test(c.piece || '')).map((c) => [c.mid.distanceTo(l), c]).sort((a, b) => a[0] - b[0]).slice(0, n * 3); let k = 0; for (const [d, c] of L) { if (k >= n || d > 4.5 || Math.random() < 0.35) continue; k++; for (const o of D.bonds) if (o.a === c || o.b === c) o.hp = 0; } if (!k) return 0;
    D.split = D.changed = true; D.last = { prop: p, D, h: {}, d: V(0, 1, 0), E: 200, at: l, n: V(0, 1, 0), tool: 'impact', world: V().copy(at), wdir: V(rand(-0.4, 0.4), 0.5, rand(-0.4, 0.4)), wn: UP.clone() }; X.dirty.delete(p); p._bondsAll = D.bonds; X.commit(p); p._bondsAll = null; return k;
  }
  /** A fuselage that breaks its back: the bonds across one station go. */
  halve(D) { let lo = 1e9, hi = -1e9; for (const c of D.members) { lo = Math.min(lo, c.lo[2]); hi = Math.max(hi, c.hi[2]); } const cut = D.members.filter((c) => /^body[12]/.test(c.piece || '')).map((c) => c.hi[2]).filter((z) => z > lo + (hi - lo) * 0.25 && z < hi - (hi - lo) * 0.2), z = cut.length ? cut[Math.floor(Math.random() * cut.length)] : (lo + hi) / 2; for (const o of D.bonds) if ((o.a.mid.z < z) !== (o.b.mid.z < z)) o.hp = 0; D.split = true; }
  /** Bending load on the joints behind a blow: force from energy over crush depth, times the lever to each seam. */
  load(p, c, E) {
    const seen = new Set([p]), go = [p], F = E / 0.35; let n = 0; while (go.length && n++ < 24) { const q = go.pop(); for (const o of this.ties.slice()) { const r = o.a === q ? o.b : o.b === q ? o.a : null; if (!r || seen.has(r)) continue; seen.add(r); const P = _a.copy(o.a === q ? o.pa : o.pb).applyQuaternion(_q.copy(q.body.rotation())).add(q.body.translation()).clone(), lever = Math.hypot(P.x - c.at.x, P.z - c.at.z) + Math.abs(P.y - c.at.y) * 0.3, far = this.beyond(r, q), tot = far.m + this.beyond(q, r).m, mo = F * lever * clamp(far.m / Math.max(1, tot), 0.05, 1) * Math.max(0.35, Math.abs(c.n.y)); if (mo > o.cap * (o.link ? clamp(o.link.hp / (o.link.hp0 || o.link.hp), 0.2, 1) : 1)) { o.p = P; this.fail(o, c.n.y > 0.3); continue; } go.push(r); } }
  }
  /** A blast close by dishes the skin in. */
  dish(p, pos, R, depth) {
    const X = this.game.destruction, D = X.structure(p); if (!D || !p.body.isValid()) return; const l = V().copy(pos).sub(p.body.translation()).applyQuaternion(_q.copy(p.body.rotation()).invert()).add(D.off), e = V(), map = (x) => { e.copy(x).sub(l); const d = e.length(); if (d > R * 1.6 || d < 1e-3) return; const k = Math.exp(-((d / (R * 0.75)) ** 2)), z = M.noise3(x.x * 2.3, x.y * 2.3, x.z * 2.3, 12); x.addScaledVector(e.divideScalar(d), depth * k * (1 + 0.5 * z)); };
    this.warp(p, D, map, (c) => { let d = 0; for (let k = 0; k < 3; k++) { const q = l.getComponent(k), a = Math.max(c.lo[k] - q, 0, q - c.hi[k]); d += a * a; } return d < R * R * 1.4; }, (x, y, z) => Math.hypot(x - l.x, y - l.y, z - l.z) < R * 1.3, this.game.isMobile ? 0.6 : 0.42, 0.5); D.changed = true;
  }
}
