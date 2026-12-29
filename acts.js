// acts.js - what a player does with their hands, for everyone else on the server: how a gun is turned over while it is looked
// at, reloading, swinging, kicking, holding a spray can or a tool gun, and every line that is drawn or sprayed.
import * as THREE from 'three';
import { looked } from './inspect.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), S = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const real = () => performance.now() / 1000, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, num = (v, a = -1e5, b = 1e5) => (Number.isFinite(+v) ? clamp(+v, a, b) : 0), UP = V(0, 1, 0), ONE = V(1, 1, 1);
const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _q = Q(), _r = Q(), _s = V(), _a = V(), _b = V(), _c = V(), _d = V(), KEEP = 2600;

export class Acts {
  constructor(net, WEAPONS) {
    this.net = net; this.g = net.g; this.W = WEAPONS; this.rows = []; this.row = null; this.t = 0; this.log = []; this.wait = []; this.own = 0; const g = this.g, A = this, over = (o, k, f) => { const was = o[k]; o[k] = function (...a) { return f.call(this, was.bind(this), ...a); }; };
    // the state of the weapon in the hand: a swing or a reload that starts is told at once
    over(g.weapons, 'setState', function (was, s, dur) { was(s, dur); if (!A.live) return; if (s === 'swing') { const w = this.sw, way = w ? (Math.abs(w.x) > Math.abs(w.y) ? 0 : 1) : this.def.style === 'over' || this.claw ? 1 : 0; net.send('swing', [this.cur, r2(dur), way]); } else if (s.startsWith('reload')) net.send('do', ['r', r2(dur), s === 'reloadMag' ? 1 : 0]); else if (s === 'pump' || s === 'cock') net.send('do', ['p', r2(dur)]); });
    if (g.legs) over(g.legs, 'land', function (was) { const k = this.kind; was(); if (A.live) net.send('do', ['k', k === 'stomp' ? 1 : 0]); });
    // only what the player's own tool puts on a surface is sent: paint that runs does so by itself on every screen
    over(g.art, 'update', (was, ...a) => { this.own++; try { return was(...a); } finally { this.own--; } }); over(g.art, 'lift', (was, ...a) => { this.own++; try { return was(...a); } finally { this.own--; } });
    over(g.paint, 'stroke', (was, a, b, br) => { if (this.own && this.live) this.note(a, b, br); return was(a, b, br); }); over(g.paint, 'drip', (was, h, r, vol, col) => { if (this.own && this.live && h && !h.sheet) this.bead(h, r, vol, col); return was(h, r, vol, col); });
    net.tap('ink', (P, d) => this.ink(P, d)); net.tap('do', (P, d) => this.did(P, d)); net.tap('whole', (to) => { for (let i = 0; i < this.log.length; i += 14) net.send('ink', this.log.slice(i, i + 14), to); });
  }
  get live() { return this.net.on && this.net.live && !this.net.replay; }
  /** A new map has clean walls. */
  fresh() { this.log.length = this.wait.length = 0; this.rows.length = 0; this.row = null; }

  /* ------------------------------------------ lines ------------------------------------------ */
  /** Whose surface it is, and a point on it that stays right when the thing is moved: [id, point, normal] or null. */
  place(h) {
    const k = h.target.key; if (h.target.wall) return ['', h.point.clone(), h.normal]; const p = k && k.nid !== undefined && k.body && !h.target.body ? k : null;
    if (h.target.body) { const n = k; if (n.net && n.net.player) return ['@' + n.net.player.id, ...this.local(n.root, h)]; return n.nid ? ['*' + n.nid, ...this.local(n.alive ? n.root : null, h)] : null; }
    return p && p.nid ? [p.nid, ...this.local(p.group, h)] : null;
  }
  local(o, h) { if (!o) return [h.point.clone(), h.normal]; o.updateMatrixWorld(true); _q.copy(o.getWorldQuaternion(_r)).invert(); return [o.worldToLocal(h.point.clone()), h.normal.clone().applyQuaternion(_q)]; }
  note(a, b, br) {
    if (b.sheet || !b.target) return; const w = this.place(b); if (!w) return; const [id, p, n] = w, col = br.col.map((c) => Math.round(clamp(c, 0, 255)).toString(16).padStart(2, '0')).join(''), R = this.row, key = `${id}|${col}|${br.soft ? 1 : 0}`;
    const pt = [r3(p.x), r3(p.y), r3(p.z), r2(n.x), r2(n.y), r2(n.z), Math.round(Math.max(br.r, br.r2 || 0) * 1e4), Math.round(Math.min(9, br.op) * 100)]; const L = R && R.k === key && a ? R.d[2] : null, l = L && L[L.length - 1];
    if (l && br.soft && Math.hypot(l[0] - pt[0], l[1] - pt[1], l[2] - pt[2]) < br.r * 0.45 && real() - R.t < 0.12) { l[7] = Math.min(900, l[7] + pt[7]); return; } // a can held still: one spot that grows darker
    if (L && L.length < 40) { L.push(pt); R.t = real(); return; } this.row = { k: key, t: real(), d: [id, [col, br.soft ? 1 : 0, r2(br.mix ?? 1), r2(br.dry || 0), r2(br.grit || 0), r2(br.seed || 0)], a && l ? [l, pt] : [pt]] }; this.rows.push(this.row.d);
  }
  bead(h, r, vol, col) { const w = this.place(h); if (!w) return; const [id, p, n] = w; this.row = null; this.rows.push([id, [col.map((c) => Math.round(clamp(c, 0, 255)).toString(16).padStart(2, '0')).join(''), 2], [[r3(p.x), r3(p.y), r3(p.z), r2(n.x), r2(n.y), r2(n.z), Math.round(r * 1e4), Math.round(vol * 100)]]]); }
  /** The things a line can be on. */
  owner(id) {
    const N = this.net; if (id === '') return {}; if (id[0] === '@') { const q = id.slice(1); if (q === N.me) { const B = this.g.playerBody; return B && B.root ? { o: B.root } : null; } const P = N.players.get(q); return P && P.npc && P.npc.alive ? { o: P.npc.root } : null; }
    if (id[0] === '*') { const n = N.host ? N.known.get(id.slice(1)) : N.people.get(id.slice(1)); return n ? { o: n.alive ? n.root : null } : null; } const p = N.find(id); if (!p || !p.body.isValid()) return null; p.group.position.copy(p.body.translation()); p.group.quaternion.copy(p.body.rotation()); return { o: p.group };
  }
  ink(P, d, again = 0) {
    if (!Array.isArray(d)) return; if (this.net.host && !again) { for (const r of d.slice(0, 24)) this.keep(r); }
    const paint = this.g.paint; for (const r of d.slice(0, 24)) {
      if (!Array.isArray(r) || typeof r[0] !== 'string' || !Array.isArray(r[1]) || !Array.isArray(r[2]) || !/^[0-9a-f]{6}$/.test(r[1][0])) continue; let got = 0; const later = () => { if (again < 4 && this.wait.length < 900) this.wait.push([real() + 0.5, r, again + 1]); }, O = this.owner(r[0].slice(0, 60)); if (!O) { later(); continue; } const [hex, kind, mix, dry, grit, seed] = r[1], col = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)); let last = null; if (O.o) O.o.updateMatrixWorld(true);
      for (const q of r[2].slice(0, 42)) {
        if (!Array.isArray(q)) continue; _a.set(num(q[0]), num(q[1]), num(q[2])); _b.set(num(q[3], -1, 1), num(q[4], -1, 1), num(q[5], -1, 1)); if (_b.lengthSq() < 0.2) continue; _b.normalize(); if (O.o) { O.o.localToWorld(_a); _b.applyQuaternion(O.o.getWorldQuaternion(_r)); }
        const far = O.o && r[0][0] !== '@' && r[0][0] !== '*' ? 0.03 : r[0] === '' ? 0.03 : 0.12, h = paint.cast(_a.clone().addScaledVector(_b, far), _b.clone().negate(), far * 2 + 0.01); if (!h) { last = null; continue; } got++; const R = num(q[6], 1, 6000) / 1e4, op = num(q[7], 0, 900) / 100;
        if (kind === 2) { paint.drip(h, Math.min(R, 0.02), Math.min(op, 9), col); continue; } paint.stroke(last, h, { r: last ? last.R : R, r2: R, col, op: kind ? op : 1, mix: num(mix, 0, 1), dry: num(dry, 0, 1), grit: num(grit, 0, 1), seed: num(seed, 0, 99), soft: !!kind }); h.R = R; last = h;
      }
      if (!got && r[0] !== '') later(); // a thing that has only just been made cannot be painted yet
    }
    if (P) P.draws = real();
  }
  keep(r) { this.log.push(r); if (this.log.length > KEEP) this.log.splice(0, this.log.length - KEEP); }

  /* ------------------------------------------ the body ------------------------------------------ */
  /** What goes along with this player's place many times a second: the gun that is looked at, or the end of the beam. */
  mine() {
    const g = this.g, W = g.weapons, d = W.def; if (!d || g.vehicles.driving) return null; const b = this.beam(); if (b) return ['b', r2(b.x), r2(b.y), r2(b.z)]; if (d.art && g.art && g.art.on) { const f = g.camera.getWorldDirection(_a), p = g.camera.getWorldPosition(_b).addScaledVector(f, clamp(g.art.dist || 0.6, 0.3, 1.2)); return ['h', r2(p.x), r2(p.y), r2(p.z)]; }
    const L = looked(W); if (!L) return null; const P = g.player; _m.compose(L.eye, L.q, ONE).multiply(L.M); _n.compose(P.position, _q.setFromAxisAngle(UP, P.yaw + Math.PI), ONE).invert(); _m.premultiply(_n).decompose(_a, _r, _s); return ['g', r2(_a.x), r2(_a.y), r2(_a.z), r3(_r.x), r3(_r.y), r3(_r.z), r3(_r.w), L.self ? 1 : 0];
  }
  beam() { const T = this.g.tools, H = T && T.held; if (!H || !this.g.weapons.def || this.g.weapons.def.tool !== 'physgun') return null; const b = H.body || (H.prop && H.prop.body) || H; try { const t = b.isValid && b.isValid() ? b.translation() : null; return t; } catch { return null; } }
  /** What came along with somebody else's place. */
  got(P, d) { P.hand = Array.isArray(d) && typeof d[0] === 'string' ? { k: d[0], d: d.slice(1, 10).map((v) => num(v)), t: real() } : null; }
  did(P, d) {
    const n = P.npc; if (!Array.isArray(d) || !n || !n.alive) return; const now = real(), at = n.root.position, snd = this.g.audio;
    if (d[0] === 'r') { n.redo = { t: now, dur: num(d[1], 0.2, 8), mag: d[2] === 1 }; const T = n.redo.dur; if (snd.ready) for (const [k, f, q] of [[0.22, 1500, 0.4], [0.66, 1050, 0.5], [0.9, 2100, 0.45]]) snd.noiseHit(_c.set(at.x, at.y + 1.2, at.z).clone(), 'bandpass', f, 2.2, q, 0.05, { delay: k * T }); }
    else if (d[0] === 'p') { n.redo = { t: now, dur: num(d[1], 0.1, 3), pump: true }; if (snd.ready) snd.noiseHit(_c.set(at.x, at.y + 1.2, at.z).clone(), 'bandpass', 1300, 2, 0.45, 0.06); }
    else if (d[0] === 'k') { const m = this.g.friends.mind(n); m.punch = this.g.simTime; m.leg = d[1] === 1 ? 'stomp' : 'kick'; m.hitDone = true; }
  }
  /** A can, a marker or a tool in the hand of somebody else. */
  give(n, id) {
    const d = this.W[id]; let b; try { b = this.g.weapons.buildNPCGun(id); } catch (e) { console.warn('hand', id, e); return; } const h = new THREE.Group(); b.model.position.copy(b.A.grip.position).negate(); h.add(b.model); h.position.set(0, -0.342, 0); h.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } }); n.parts.foreArmR.add(h); n.tool = { h, b, id, art: !!d.art, two: d.tool === 'physgun' }; if (b.tool && this.g.tools.dressModel) this.g.tools.dressModel(b.tool, b);
  }
  take(n) { if (n && n.tool) { n.tool.h.removeFromParent(); n.tool = null; } }
  /** The arms of somebody who is only shown here, after everything else has had its say. True when they are taken care of. */
  arms(n, dt) {
    const P = n.net && n.net.player; if (!P) return false; const H = P.hand && real() - P.hand.t < 0.6 ? P.hand : null, T = n.parts.torso, sh = (s) => V().copy(n.parts['upperArm' + s].position).applyQuaternion(T.quaternion).add(T.position);
    if (H && H.k === 'g' && (n.gun || n.club)) {
      const L = n.turned ||= { p: V(...H.d.slice(0, 3)), q: Q().set(...H.d.slice(3, 7)).normalize(), k: 0 }, k = Math.min(1, dt * 11); L.p.lerp(_a.set(...H.d.slice(0, 3)), k); L.q.slerp(_q.set(...H.d.slice(3, 7)).normalize(), k); L.k = Math.min(1, L.k + dt * 5);
      const h = n.gun ? n.gun.holder : n.club.h, m = h.children[0].isMesh ? h.children[0] : h.children[0], model = n.gun ? m.children[0] : m, off = _b.copy(model.position).negate(), SR = sh('R'), SL = sh('L'), grip = L.p.clone().add(off.applyQuaternion(L.q)); if (!H.d[7]) grip.y -= 0.16; grip.z = Math.max(grip.z, 0.2); const v = grip.clone().sub(SR), l = v.length(); if (l > 0.64) grip.addScaledVector(v, 0.64 / l - 1);
      if (n.gun) n.gun.holder.visible = true; if (!n.limpArm.R) n.solveArm('R', SR, grip, _c.set(-0.45, -1, -0.15), L.k); const sup = n.gun ? grip.clone().add(_d.set(n.gun.support, n.gun.supportY - 0.03, 0).applyQuaternion(L.q)) : null; if (sup && !n.limpArm.L) { const w = sup.clone().sub(SL), e = w.length(); if (e > 0.64) sup.addScaledVector(w, 0.64 / e - 1); sup.z = Math.max(sup.z, 0.14); n.solveArm('L', SL, sup, _c.set(0.45, -1, -0.15), L.k); }
      _r.copy(T.quaternion).multiply(n.parts.upperArmR.quaternion).multiply(n.parts.foreArmR.quaternion).invert().multiply(L.q); h.quaternion.copy(_r); return true;
    }
    n.turned = null; if (n.gun && n.redo) this.redo(n, sh);
    if (n.tool) {
      const K = n.tool, SR = sh('R'), SL = sh('L'), use = H && (H.k === 'h' || H.k === 'b'), pit = clamp(P.pitch, -1, 1), fwd = V(0, Math.sin(pit), Math.cos(pit)); K.use = (K.use || 0) + ((use ? 1 : 0) - (K.use || 0)) * Math.min(1, dt * 9); let to = V(-0.13, 1.02, 0.34); if (!K.art) to = SR.clone().add(_a.set(0.05, -0.16, 0)).addScaledVector(fwd, K.two ? 0.40 : 0.5);
      if (use && K.art) { const w = n.root.worldToLocal(V(...H.d.slice(0, 3))), v = w.clone().sub(SR), l = v.length(); if (l > 0.02) fwd.copy(v).divideScalar(l); to.lerp(SR.clone().addScaledVector(fwd, Math.min(0.6, Math.max(0.24, l - 0.12))), K.use); } n.solveArm('R', SR, to, _c.set(-0.4, -1, -0.1), 1); if (K.two) n.solveArm('L', SL, to.clone().addScaledVector(fwd, 0.22).add(_a.set(0.04, -0.02, 0)), _c.set(0.4, -1, -0.1), 1);
      const up = V(0, 1, 0).addScaledVector(fwd, -fwd.y).normalize(), z = V().crossVectors(fwd, up); if (K.art && !use) { fwd.set(0, 0.25, 1).normalize(); up.set(0, 1, -0.25).normalize(); z.crossVectors(fwd, up); } _m.makeBasis(fwd, up, z); _q.setFromRotationMatrix(_m); _r.copy(T.quaternion).multiply(n.parts.upperArmR.quaternion).multiply(n.parts.foreArmR.quaternion).invert().multiply(_q); K.h.quaternion.copy(_r); K.h.visible = !n.seat;
    }
    this.ray(n, H); return false;
  }
  /** The left hand takes the empty magazine down to the belt and brings a full one up; the gun tips to meet it. */
  redo(n, sh) {
    const R = n.redo, k = (real() - R.t) / R.dur, G = n.gun, mag = G.built && G.built.parts && G.built.parts.mag; if (k >= 1) { n.redo = null; if (mag) mag.visible = true; return; } const P = n.parts, T = P.torso, inv = _r.copy(T.quaternion).multiply(P.upperArmR.quaternion).multiply(P.foreArmR.quaternion).clone(), q = inv.clone().multiply(G.holder.quaternion), SR = sh('R'), SL = sh('L');
    const grip = _a.set(0, -0.342, 0).applyQuaternion(P.foreArmR.quaternion).add(_b.set(0, -0.33, 0)).applyQuaternion(P.upperArmR.quaternion).applyQuaternion(T.quaternion).add(SR).clone(), hold = grip.clone().add(V(G.support, G.supportY - 0.03, 0).applyQuaternion(q)), w = R.pump ? 0 : S(k / 0.14) * (1 - S((k - 0.86) / 0.14));
    if (w > 0) { grip.lerp(V(-0.08, SR.y - 0.20, 0.36), w * 0.8); n.solveArm('R', SR, grip, _c.set(-0.45, -1, -0.1), 1); q.premultiply(_q.setFromAxisAngle(_d.set(1, 0, 0), -0.30 * w)).multiply(_q.setFromAxisAngle(_d.set(1, 0, 0), -0.55 * w)); G.holder.quaternion.copy(T.quaternion).multiply(P.upperArmR.quaternion).multiply(P.foreArmR.quaternion).invert().multiply(q); }
    const well = grip.clone().add(V(0.10, -0.12, 0).applyQuaternion(q)), belt = V(0.20, 0.92, 0.10); let to; if (R.pump) to = hold.clone().add(V(-0.09 * Math.sin(Math.PI * clamp(k, 0, 1)), 0, 0).applyQuaternion(q)); else if (k < 0.18) to = hold.lerp(well, S(k / 0.18)); else if (k < 0.42) to = well.lerp(belt, S((k - 0.18) / 0.24)); else if (k < 0.68) to = belt.lerp(well, S((k - 0.42) / 0.26)); else to = well.lerp(hold, S((k - 0.72) / 0.2));
    if (mag && R.mag) mag.visible = k < 0.2 || k > 0.66; const v = to.clone().sub(SL), l = v.length(); if (l > 0.65) to.addScaledVector(v, 0.65 / l - 1); if (!n.limpArm.L) n.solveArm('L', SL, to, _c.set(0.5, -1, -0.1), 1);
  }
  /** The light between somebody's physics gun and what hangs in it. */
  ray(n, H) {
    let b = n.rayM; const on = H && H.k === 'b' && n.tool && n.tool.two; if (!on) { if (b) b.visible = false; return; } if (!b) { b = n.rayM = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 7, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: this.g.settings.physColor || '#4ac8ff', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })); b.frustumCulled = false; this.g.scene.add(b); }
    const A = n.tool.b.A, a = (A.beam || A.muzzle).getWorldPosition(V()), t = V(...H.d.slice(0, 3)), d = t.sub(a), l = d.length(); b.visible = l > 0.05 && l < 200; if (!b.visible) return; b.position.copy(a); b.quaternion.setFromUnitVectors(UP, d.divideScalar(l)); const w = 0.014 + 0.004 * Math.sin(real() * 23); b.scale.set(w, l, w);
  }
  drop(n) { this.take(n); if (n && n.rayM) { n.rayM.removeFromParent(); n.rayM.geometry.dispose(); n.rayM.material.dispose(); n.rayM = null; } }

  tick(dt) {
    if (this.wait.length && this.wait[0][0] < real()) for (let i = 0; i < 12 && this.wait.length && this.wait[0][0] < real(); i++) { const [, r, n] = this.wait.shift(); this.ink(null, [r], n); }
    if ((this.t -= dt) > 0) return; this.t = 0.16; if (!this.rows.length) return; if (!this.live) { this.rows.length = 0; this.row = null; return; } const L = this.rows.splice(0, 14); this.row = null; // what was only begun goes on in a new row
    if (this.net.host) for (const r of L) this.keep(r); this.net.send('ink', L);
  }
}
