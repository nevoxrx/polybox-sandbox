// carry.js - picking things up by hand. The object stays a real physics body: the hands pull it to
// where it is held with the force one or two arms can manage, so heavy things lag and sag, walls stop
// it, and a throw gives it the speed that an arm could give that weight.
import * as THREE from 'three';
import { GROUP, ALL_GROUPS, igroups, clamp } from './map.js';
import { getArchetypeLook } from './characters.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), RX = V(1, 0, 0);
const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const REACH = 2.5, ONE_KG = 14, TWO_KG = 55;
const FREE = igroups(GROUP.PROP, ALL_GROUPS), HELD = igroups(GROUP.PROP, ALL_GROUPS & ~GROUP.PLAYER);

/** One arm in world space: forearm, upper arm and a hand with jointed fingers. Palm faces -Y, fingers point along -Z. */
export class Arm {
  constructor(scene, look, side) {
    this.s = side; this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
    const skin = new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.72 }), hm = look.glove ? new THREE.MeshStandardMaterial({ color: look.glove, roughness: 0.6 }) : skin;
    const sleeve = look.sleeve ? new THREE.MeshStandardMaterial({ color: look.sleeve, roughness: 0.85 }) : skin, shirt = new THREE.MeshStandardMaterial({ color: look.sleeve || look.shortSleeve || look.skin, roughness: 0.88 });
    const box = (p, m, w, h, d, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false; p.add(o); return o; };
    this.mats = [skin, hm, sleeve, shirt];
    this.fore = new THREE.Group(); box(this.fore, sleeve, 0.074, 0.070, 1, 0, 0, 0.5); this.root.add(this.fore);
    if (look.cuff) { const c = new THREE.MeshStandardMaterial({ color: look.cuff, roughness: 0.7 }); this.mats.push(c); box(this.fore, c, 0.082, 0.078, 0.07, 0, 0, 0.06); }
    this.upper = new THREE.Group(); box(this.upper, look.shortSleeve ? skin : shirt, 0.088, 0.088, 1, 0, 0, 0.5); if (look.shortSleeve) box(this.upper, shirt, 0.112, 0.112, 0.5, 0, 0, 0.76); this.root.add(this.upper);
    this.hand = new THREE.Group(); this.root.add(this.hand); box(this.hand, hm, 0.080, 0.028, 0.086, 0, 0.014, 0.004); this.f = [];
    for (let i = 0; i < 4; i++) {
      const k = [0.8, 1.0, 1.04, 0.92][i], a = new THREE.Group(), b = new THREE.Group(); a.position.set((i - 1.5) * 0.0202 * -side, 0.012, -0.038); box(a, hm, 0.0186, 0.021, 0.046 * k, 0, 0, -0.022 * k); b.position.set(0, 0, -0.043 * k); box(b, hm, 0.0178, 0.019, 0.040 * k, 0, 0, -0.018 * k); a.add(b); this.hand.add(a); this.f.push([a, b]);
    }
    const t = new THREE.Group(), u = new THREE.Group(); t.position.set(-side * 0.036, 0.010, 0.018); box(t, hm, 0.024, 0.024, 0.046, 0, 0, -0.020); u.position.z = -0.040; box(u, hm, 0.021, 0.021, 0.036, 0, 0, -0.015); t.add(u); this.hand.add(t); this.th = [t, u];
  }
  /** curl 0 flat .. 1 fist; pinch swings the thumb over to the front of a thin edge. */
  pose(curl, pinch = 0) {
    this.f.forEach(([a, b], i) => { a.scale.z = 1; a.rotation.x = -curl * (1.05 + i * 0.05); b.rotation.x = -curl * 1.25 - 0.08; });
    const [t, u] = this.th; t.rotation.set(-0.35 * curl + 0.10 * pinch, this.s * (0.75 - 0.5 * curl) * (1 - 1.35 * pinch), 0); u.rotation.x = -0.6 * curl - 0.1 + 0.05 * pinch; t.position.set(-this.s * (0.036 - 0.010 * pinch), 0.010 - 0.040 * pinch, 0.018 - 0.004 * pinch);
  }
  /** Palm at p with its inner face along n, fingers along f; the elbow hangs down and out from the shoulder. */
  place(p, n, f, S, out) {
    const y = _a.copy(n).negate().normalize(), z = _b.copy(f).negate(); z.addScaledVector(y, -z.dot(y)); if (z.lengthSq() < 1e-5) z.copy(out); z.normalize(); const x = _c.crossVectors(y, z);
    _m.makeBasis(x, y, z); this.hand.quaternion.setFromRotationMatrix(_m); this.hand.position.copy(p); this.hand.updateMatrixWorld(true);
    const w = V(0, 0.012, 0.050).applyQuaternion(this.hand.quaternion).add(p), d = w.clone().sub(S), l = d.length(), A = Math.max(0.29, l * 0.53), B = Math.max(0.26, l * 0.50), k = clamp((A * A + l * l - B * B) / (2 * A * l), -1, 1), h = Math.sqrt(1 - k * k) * A; d.normalize();
    const pole = out.clone().multiplyScalar(0.55).addScaledVector(UP, -1); pole.addScaledVector(d, -pole.dot(d)).normalize(); const e = S.clone().addScaledVector(d, k * A).addScaledVector(pole, h);
    this.fore.position.copy(w); this.fore.lookAt(e); this.fore.scale.z = Math.max(0.05, w.distanceTo(e)); this.upper.position.copy(e); this.upper.lookAt(S); this.upper.scale.z = Math.max(0.05, e.distanceTo(S));
  }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); for (const m of this.mats) m.dispose(); }
}

export class CarrySystem {
  constructor(game) { this.game = game; this.held = null; this.loose = []; this.charge = 0; this.charging = false; this.k = 0; this.aim = null; this.arms = null; this.model = null; this.keys = document.getElementById('useprompt'); this.last = ''; }
  get busy() { return !!(this.held || (this.game.sheets && this.game.sheets.hand) || (this.game.hands && this.game.hands.taken)); }
  hands() {
    const id = this.game.look; if (this.arms && this.model === id) return this.arms; if (this.arms) this.arms.forEach((a) => a.dispose());
    const look = getArchetypeLook(id); this.model = id; return (this.arms = [new Arm(this.game.scene, look, 1), new Arm(this.game.scene, look, -1)]);
  }
  /** Size of a prop seen from where the player stands: half extents and centre, in the turned frame q. */
  measure(p, q) {
    const inv = q.clone().invert(), b = new THREE.Box3(), g = p.group, L = p.dev && p.dev.lid && !p.dev.lid.gone ? p.dev.lid : null; g.updateMatrixWorld(true);
    g.traverse((o) => { if (!o.isMesh || !o.visible || o.userData.paint || (L && L.has(o))) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const B = o.geometry.boundingBox; for (let i = 0; i < 8; i++) b.expandByPoint(_a.set(i & 1 ? B.max.x : B.min.x, i & 2 ? B.max.y : B.min.y, i & 4 ? B.max.z : B.min.z).applyMatrix4(o.matrixWorld).applyQuaternion(inv)); });
    if (b.isEmpty()) return null; return { h: b.getSize(V()).multiplyScalar(0.5), c: b.getCenter(V()).applyQuaternion(q) };
  }
  yawQ() { return new THREE.Quaternion().setFromAxisAngle(UP, this.game.player.yaw); }
  /** What could be done with this prop: { hands: 0 | 1 | 2, why }. One hand needs something light and graspable. */
  rate(p) {
    if (!p || p.veh || p.car || !p.body || !p.body.isValid()) return { hands: 0 }; if (p.rate && p.rate.m === p.body.mass() && p.rate.n === p.group.children.length) return p.rate; const M = this.measure(p, new THREE.Quaternion()), m = p.body.mass(), r = { hands: 0, m, n: p.group.children.length, why: '' };
    if (M) { const s = [M.h.x * 2, M.h.y * 2, M.h.z * 2].sort((a, b) => a - b); if (m > TWO_KG) r.why = `Too heavy to lift (${Math.round(m)} kg)`; else if (s[2] > 2.7 || s[1] > 1.35 || s[0] > 0.98) r.why = 'Too big to carry'; else r.hands = m <= ONE_KG && (s[0] <= 0.24 || s[1] <= 0.34) && s[2] < 1.5 ? 1 : 2; r.size = s; }
    return (p.rate = r);
  }
  look() {
    const g = this.game; if (this.busy || g.tools.held || (g.sheets && g.sheets.held)) return null; const c = g.tools.cast(REACH);
    if (g.sheets) { const cam = g.camera, s = g.sheets.pick(cam.getWorldPosition(V()), cam.getWorldDirection(V()), c.hit ? c.toi + 0.03 : REACH); if (s && s.sheet.kind === 'paper' && !s.sheet.pins.size) return { sheet: s }; }
    if (!c.hit || !c.info || c.info.type !== 'prop') return null; const p = c.info.prop, r = this.rate(p); return { prop: p, hands: r.hands, why: r.why };
  }
  /** F or the GRAB button: pick up what is in front, or set down what is held. */
  toggle() { if (this.busy) { this.drop(); return true; } const a = this.look(); if (!a) return false; if (a.sheet) { this.game.sheets.take(a.sheet); return true; } if (!a.hands) { this.game.ui.toast(a.why || 'Cannot pick that up'); return false; } return this.grab(a.prop); }
  grab(p, n = 0) {
    const g = this.game, r = this.rate(p); if (!r.hands) return false; if (this.held) this.drop(); const b = p.body; if (p.frozen || b.isFixed()) g.tools.freezeBody(b, false); if (!b.isDynamic()) return false;
    const want = n || g.settings.hands || 1, H = this.held = { prop: p, one: r.hands === 1, hands: r.hands === 1 && want === 1 ? 1 : 2, t: 0, far: 0, m: b.mass() }; const q = this.yawQ(), o = b.rotation(); H.rel = q.clone().invert().multiply(_q.set(o.x, o.y, o.z, o.w)); p.held = p.carried = true; b.wakeUp(); b.setGravityScale(0, true); this.filter(p, HELD); this.grip(); this.sound(p, 0.3); this.k = 0; this.body(true); return true;
  }
  /** Give the object to the other hand count. */
  swapHands() { const H = this.held; if (!H) return false; if (H.hands === 2 && !H.one) { this.game.ui.toast('This needs both hands'); return false; } H.hands = H.hands === 1 ? 2 : 1; this.game.settings.hands = H.hands; if (this.game.saveSettings) this.game.saveSettings(); H.t = 0.12; this.grip(); this.k = 0; return true; }
  filter(p, f) { const b = p.body; if (!b.isValid()) return; for (let i = 0; i < b.numColliders(); i++) { const c = b.collider(i); if (c.collisionGroups() !== f) c.setCollisionGroups(f); } }
  /** Work out where the object sits in front of the player and where each palm goes on its real surface. */
  grip() {
    const H = this.held, p = H.prop, g = this.game, fq = this.yawQ().multiply(H.rel), b = p.body, t = b.translation(), keepQ = p.group.quaternion.clone(), keepP = p.group.position.clone();
    // measure it turned the way it will be held
    p.group.position.set(t.x, t.y, t.z); p.group.quaternion.copy(fq); const yq = this.yawQ(), M = this.measure(p, yq); if (!M) return; const { h, c } = M, right = RX.clone().applyQuaternion(yq), fwd = V(0, 0, -1).applyQuaternion(yq);
    H.half = h; H.off = c.clone().sub(p.group.position).applyQuaternion(fq.clone().invert());
    const sag = Math.min(0.10, H.m * 0.0022);
    const tiny = Math.max(0, 1 - Math.max(h.x, h.y, h.z) / 0.2); H.at = H.hands === 2 ? V(0, -Math.min(0.17 - 0.05 * tiny + h.y * 0.62, 0.30 + h.y * 0.12) - sag, -(0.32 - 0.05 * tiny + h.z + Math.min(0.10, h.x * 0.15) + Math.min(0.14, Math.max(0, h.x - 0.2) * 1.1))) : V(0.15 + h.x * 0.75, -(0.19 - 0.05 * tiny + h.y * 0.35) - sag, -(0.36 - 0.05 * tiny + h.z * 0.85));
    const rc = new THREE.Raycaster(); rc.camera = g.camera; const lid = p.dev && p.dev.lid && !p.dev.lid.gone ? p.dev.lid : null, meshes = p.group.children.filter((o) => o.isMesh && o.visible && !(lid && lid.has(o)));
    const probe = (from, dir) => { rc.set(from, dir); rc.far = 6; let best = null; for (const x of rc.intersectObjects(meshes, true)) { if (!x.face) continue; best = x; break; } return best && best.point.clone(); };
    const inv = fq.clone().invert(), local = (v) => v.clone().sub(p.group.position).applyQuaternion(inv), dirL = (v) => v.clone().applyQuaternion(inv); H.grips = [];
    const put = (s, tries, n, f, curl, back) => { let q = null, k = 0; for (const o of tries) { k++; q = probe(o.clone().addScaledVector(n, -4), n); if (q) break; } if (!q) q = c.clone().addScaledVector(n, -back); H.grips.push({ s, p: local(q), n: dirL(n), f: dirL(f), curl }); };
    const P = (x, y, z) => c.clone().addScaledVector(right, x).addScaledVector(UP, y).addScaledVector(fwd, -z);
    if (H.hands === 2) {
      const under = h.x > 0.50, pole = h.y > 0.18 && h.x < 0.09 && h.z < 0.13;
      for (const s of [1, -1]) {
        if (under) { const w = Math.min(h.x * 0.72, 0.27), n = UP, f = fwd.clone().addScaledVector(right, -s * 0.25).normalize(), z = h.z - Math.min(0.055, h.z * 0.6); put(s, [P(s * w, 0, z), P(s * w * 0.8, 0, z * 0.6), P(s * w, 0, h.z * 0.92), P(s * w * 0.6, 0, 0), P(s * h.x * 0.96, 0, h.z * 0.9), P(s * h.x * 0.9, 0, 0)], n, f, 0.10, h.y); }
        else { const n = right.clone().multiplyScalar(-s), f = fwd.clone().addScaledVector(UP, 0.35).normalize(), big = h.x > 0.17 || h.z > 0.2, y = pole ? h.y * (s > 0 ? 0.42 : 0.04) : big ? (h.x > 0.3 ? h.y * 0.62 : Math.min(h.y * 0.25, 0.10)) : -Math.min(h.y * 0.35, 0.10), z = big ? Math.max(h.z * 0.5, h.z - 0.06) : Math.min(h.z * 0.35, 0.06); put(s, [P(0, y, z), P(0, 0, z), P(0, h.y * 0.4, z), P(0, -h.y * 0.8, z), P(0, y, h.z * 0.8), P(0, 0, 0), P(0, h.y * 0.8, 0)], n, f, pole ? 0.92 : h.y < 0.05 ? 0.42 : 0.16, h.x); }
      }
    } else if (h.y > 0.13 && Math.min(h.x, h.z) < 0.085) put(1, [P(0, 0, 0), P(0, -h.y * 0.4, 0), P(0, h.y * 0.3, 0)], right.clone().negate(), fwd.clone().addScaledVector(UP, 0.15).normalize(), h.x < 0.055 ? 0.92 : 0.45, h.x);
    else if (Math.min(h.y, h.z) < 0.035 && h.x > 0.16 && h.y < 0.07) put(1, [P(0, 0, 0), P(h.x * 0.3, 0, 0), P(-h.x * 0.3, 0, 0)], UP.clone(), fwd.clone().addScaledVector(right, -0.3).normalize(), h.z < 0.05 ? 0.9 : 0.35, h.y);
    else { const x = Math.min(h.x * 0.45, 0.06); put(1, [P(x, 0, Math.min(h.z * 0.4, 0.05)), P(0, 0, 0), P(x, 0, -h.z * 0.4), P(h.x * 0.8, 0, 0), P(0, 0, h.z * 0.8)], UP.clone(), fwd.clone().addScaledVector(right, -0.45).normalize(), 0.16, h.y); }
    p.group.quaternion.copy(keepQ); p.group.position.copy(keepP);
  }
  /** The frame everything held hangs from: it turns with the view, less so when looking far up or down. */
  /** Turn what is held: x and y drag it round like a ball in the hand, z rolls it. */
  turn(x, y, z = 0) {
    const H = this.held; if (!H) return; const E = _q2.setFromAxisAngle(UP, x).multiply(new THREE.Quaternion().setFromAxisAngle(RX, y)); if (z) E.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), z)); H.rel.premultiply(E).normalize(); H.turned = 0.16;
  }
  get turning() { return !!(this.held && (this.turnOn || this.turnKey)); }
  toggleTurn() { this.turnOn = !!this.held && !this.turnOn; document.body.classList.toggle('carry-turn', !!this.turnOn); }
  frameQ(o) { const pl = this.game.player; return o.setFromAxisAngle(UP, pl.yaw).multiply(_q2.setFromAxisAngle(RX, clamp(pl.pitch * 0.8, -0.75, 0.95))); }
  prePhysics(h) {
    for (const l of this.loose.slice()) { l.t -= h; const p = l.p, b = p.body; if (!this.game.map.props.includes(p) || !b.isValid()) this.loose.splice(this.loose.indexOf(l), 1); else if (l.t <= 0) { const t = b.translation(), q = this.game.player.position; if (Math.hypot(t.x - q.x, t.z - q.z) > (l.r || 0.5) + 0.36 || Math.abs(t.y - q.y - 0.9) > 1.4 + (l.r || 0) || l.t < -4) { this.filter(p, FREE); this.loose.splice(this.loose.indexOf(l), 1); } } }
    const H = this.held; if (!H) return; const p = H.prop, b = p.body, g = this.game; if (!g.map.props.includes(p) || !b.isValid() || g.player.dead) { this.drop(true); return; }
    if (b.gravityScale() !== 0) b.setGravityScale(0, true); this.filter(p, HELD); H.t += h; const q = this.frameQ(new THREE.Quaternion()), pl = g.player, eye = _a.set(pl.position.x, pl.position.y + 1.62 + pl.eyeOffset, pl.position.z), pull = this.charging ? this.charge : 0;
    if (H.turned > 0 && (H.turned -= h) <= 0) this.grip(); // the hands find a new hold once it stops turning
    const goalQ = q.clone().multiply(H.rel), T = _b.copy(H.at).add(_c.set(H.hands === 1 ? 0.05 * pull : 0, 0.10 * pull, 0.16 * pull)).applyQuaternion(q).add(eye).sub(_c.copy(H.off).applyQuaternion(goalQ));
    const t = b.translation(), v = b.linvel(), m = b.mass(), F = (H.hands === 2 ? 950 : 380) / Math.max(1.5, m), d = _c.set(T.x - t.x, T.y - t.y, T.z - t.z), far = d.length();
    // snagged on something and pulled out of reach: it slips out of the hands
    H.far = far > 0.95 ? H.far + h : 0; if (H.t > 0.7 && (H.far > 0.35 || far > 2.4)) { g.ui.toast('Lost grip'); this.drop(); return; }
    d.multiplyScalar(Math.min(16, 0.6 / h)); if (d.length() > 7) d.setLength(7); d.x += pl.velocity.x * 0.9; d.y += pl.velocity.y * (pl.grounded ? 0 : 0.9); d.z += pl.velocity.z * 0.9;
    d.x -= v.x; d.y -= v.y; d.z -= v.z; const cap = Math.min(140, F) * h * 1.6; if (d.length() > cap) d.setLength(cap); b.setLinvel({ x: v.x + d.x, y: v.y + d.y, z: v.z + d.z }, true);
    const r = b.rotation(), e = goalQ.multiply(_q.set(r.x, r.y, r.z, r.w).invert()); if (e.w < 0) { e.x *= -1; e.y *= -1; e.z *= -1; e.w *= -1; } const an = 2 * Math.acos(clamp(e.w, -1, 1)), sn = Math.sqrt(Math.max(1e-9, 1 - e.w * e.w)), w = Math.min(10, an * 13) / sn, av = b.angvel(), k = Math.min(1, h * (H.hands === 2 ? 26 : 16) / (1 + m * 0.03)); b.setAngvel({ x: av.x + (e.x * w - av.x) * k, y: av.y + (e.y * w - av.y) * k, z: av.z + (e.z * w - av.z) * k }, true);
  }
  drop(quiet) { const H = this.held; if (!H && this.game.hands && this.game.hands.taken) { this.game.hands.drop(this.game.hands.R); return; } if (!H) { if (this.game.sheets && this.game.sheets.hand) { this.game.sheets.letGo(); this.after(); } return; } this.held = null; this.release(H.prop, 0.05); const b = H.prop.body; if (b.isValid()) { const v = b.linvel(), l = Math.hypot(v.x, v.y, v.z); if (l > 3) b.setLinvel({ x: v.x * 3 / l, y: v.y * 3 / l, z: v.z * 3 / l }, true); } if (!quiet) this.sound(H.prop, 0.2); this.after(); }
  release(p, t) { p.held = p.carried = false; if (p.body.isValid()) { p.body.setGravityScale(1, true); this.loose.push({ p, t, r: this.rate(p).size ? this.rate(p).size[2] * 0.5 : 0.4 }); } this.charging = false; this.charge = 0; }
  after() { this.k = 0; this.body(false); const w = this.game.weapons; if (w && w.cur && w.state !== 'equip') w.setState('equip', 0.35); }
  body(on) { if (!on || !this.held) { this.turnOn = this.turnKey = false; document.body.classList.remove('carry-turn'); } document.body.classList.toggle('carrying', on && !!this.held); }
  /** Speed an arm can give this weight: a fixed amount of work shared with the mass of the arm itself. */
  throwSpeed(m, hands) { return Math.min(17, Math.sqrt(2 * (hands === 2 ? 230 : 140) / (m + (hands === 2 ? 1.6 : 0.6)))); }
  startThrow() { if (!this.held) { if (this.busy) this.drop(); return; } this.charging = true; this.charge = 0; }
  endThrow() {
    const H = this.held; if (!H || !this.charging) return; const g = this.game, b = H.prop.body, k = 0.55 + 0.45 * this.charge; this.held = null; this.release(H.prop, 0.12); if (!b.isValid()) { this.after(); return; }
    const d = g.camera.getWorldDirection(V()); d.y += 0.10; d.normalize(); const v = this.throwSpeed(b.mass(), H.hands) * k, pv = g.player.velocity; b.setLinvel({ x: d.x * v + pv.x, y: d.y * v + Math.max(0, pv.y) * 0.5, z: d.z * v + pv.z }, true); const r = RX.clone().applyQuaternion(this.yawQ()), s = -v * (H.hands === 1 ? 0.55 : 0.22); b.setAngvel({ x: r.x * s, y: (Math.random() - 0.5) * 1.5, z: r.z * s }, true);
    if (g.audio.ready) g.audio.noiseHit(null, 'bandpass', 520, 0.8, 0.25, 0.18, { sweep: 1.7 }); this.after();
  }
  sound(p, v) { const A = this.game.audio; if (A.ready) A.impact(p.body.isValid() ? p.body.translation() : this.game.player.position, p.surface || 'wood', v); }

  /** The laptop in the hands, in the beam of the physics gun, or in front of the player. */
  lidOf() { const g = this.game, ok = (p, at = null) => { if (!p || !p.dev || !p.dev.lid || p.dev.lid.gone || !g.map.props.includes(p)) return null; const L = p.dev.lid; if (!L.pick) return L; const q = p.group.quaternion; return L.pick(at ? at.clone().sub(p.group.position).applyQuaternion(q.clone().invert()) : null); }; if (this.held) return ok(this.held.prop); if (g.tools.held) return ok(g.tools.held.prop); if (this.busy || g.vehicles.driving) return null; const c = g.tools.cast(REACH); return c.hit && c.info && c.info.type === 'prop' ? ok(c.info.prop, c.point) : null; }
  /** L or the LID button: a tap folds it all the way, holding it down moves it bit by bit and leaves it there. */
  lidDown() { const L = this.lidOf(); if (!L) return false; this.lidT = { L, t: 0, dir: L.shut ? -1 : L.a < 0.12 ? 1 : -(L.last || -1) }; return true; }
  lidUp() { const q = this.lidT; this.lidT = null; if (!q || q.L.gone) return; if (q.t < 0.24) { q.L.last = q.dir; q.L.fold(q.dir > 0); } else q.L.last = q.dir; const n = this.game.net; if (n && n.lid) n.lid(q.L, q.t < 0.24 ? q.dir > 0 : q.L.a / q.L.shutAt); }
  lidMove(dt) { const q = this.lidT; if (!q) return; if (q.L.gone || !this.game.map.props.includes(q.L.prop) || this.game.player.dead) { this.lidT = null; return; } q.t += dt; if (q.t >= 0.24) q.L.push(q.dir, dt); }

  /** After the simulation: arms follow, prompt and buttons say what can be done. */
  frame(dt, playing, use) {
    const g = this.game, H = this.held, S = g.sheets && g.sheets.hand, on = playing && !g.player.dead; if (H && !on && g.player.dead) this.drop(true); if (this.charging) this.charge = Math.min(1, this.charge + dt / 0.7); this.lidMove(dt);
    const show = (H || S) && !g.player.dead; if (show || this.arms) {
      const A = this.hands(), cam = g.camera, eye = cam.getWorldPosition(V()), yq = this.yawQ(), right = RX.clone().applyQuaternion(yq), fwd = V(0, 0, -1).applyQuaternion(yq), S0 = (s) => eye.clone().addScaledVector(right, s * 0.20).addScaledVector(UP, -0.27).addScaledVector(fwd, -0.06); A.forEach((a) => { a.root.visible = false; });
      if (H && H.grips) { const o = H.prop.group, k = Math.min(1, H.t / 0.22); for (const G of H.grips) { const a = A[G.s > 0 ? 0 : 1], n = G.n.clone().applyQuaternion(o.quaternion), p = G.p.clone().applyQuaternion(o.quaternion).add(o.position), f = G.f.clone().applyQuaternion(o.quaternion); if (k < 1) p.lerp(S0(G.s).addScaledVector(fwd, 0.25).addScaledVector(UP, -0.1), 1 - k); a.root.visible = true; a.pose(G.curl); a.place(p, n, f, S0(G.s), right.clone().multiplyScalar(G.s)); } }
      else if (S && show) { const cu = V(0, 1, 0).applyQuaternion(cam.quaternion), cr = RX.clone().applyQuaternion(cam.quaternion), cf = cam.getWorldDirection(V()); for (const [s, ns] of [[1, S.R], [-1, S.L]]) { if (!ns || !ns.length) continue; const p = V(); let c = 0; for (const i of ns) if (S.sheet.P[i]) { p.add(S.sheet.P[i]); c++; } if (!c) continue; p.multiplyScalar(1 / c); const a = A[s > 0 ? 0 : 1]; p.addScaledVector(cr, s * 0.046).addScaledVector(cf, 0.016); a.root.visible = true; a.pose(-0.03, 1); a.place(p, cf.clone().negate(), cr.clone().multiplyScalar(-s * 0.90).addScaledVector(cu, 0.42), S0(s), right.clone().multiplyScalar(s)); } }
    }
    this.k -= dt; if (this.k > 0) return; this.k = 0.1; const a = this.aim = on && !H && !S ? this.look() : null, cls = document.body.classList; cls.toggle('can-grab', !!(a && (a.hands || a.sheet))); cls.toggle('carrying', !!H); cls.toggle('one-hand', !!(H && H.hands === 1)); cls.toggle('can-swap', !!(H && H.one)); cls.toggle('has-paper', !!S);
    const lid = on ? this.lidOf() : null, lt = lid && ((lid.shut ? 'Open ' : 'Close ') + (lid.name || 'lid')); cls.toggle('has-lid', !!lid); const rows = []; if (use) rows.push(['E', use.text]); if (lid) rows.push(['L', lt + ' (hold: by hand)']); if (H) { rows.push(['F', 'Put down'], ['Click', 'Throw (hold for harder)'], ['R', 'Hold and move the mouse: turn it']); if (H.one) rows.push(['H', H.hands === 1 ? 'Two hands' : 'One hand']); } else if (S) rows.push(['F', 'Put down']); else if (a && a.hands && !a.sheet) rows.push(['F', a.hands === 1 ? 'Pick up' : 'Pick up (two hands)']); else if (a && a.why) rows.push(['', a.why]);
    if (!on) rows.length = 0; const s = JSON.stringify(rows) + (g.ctl && g.ctl.on ? g.ctl.kind : ''); if (s === this.last) return; this.last = s; const el = this.keys; if (!el) return; el.classList.toggle('show', rows.length > 0); el.textContent = ''; for (const [k, t] of rows) { if (k) { const b = document.createElement('b'); b.textContent = g.ctl && g.ctl.on ? g.ctl.hint(k) : k; el.append(b); } const e = document.createElement('span'); e.textContent = t; el.append(e); }
    const ub = document.querySelector('.tbtn.use span'); if (ub && use) ub.textContent = use.text; const lb = lid && document.querySelector('.tbtn.lid span'); if (lb) lb.textContent = lt.toUpperCase(); const hb = document.querySelector('.tbtn.hands span'); if (hb && H) hb.textContent = H.hands === 1 ? '2 HANDS' : '1 HAND'; const gb = document.querySelector('.tbtn.grab span'); if (gb) gb.textContent = H || S ? 'DROP' : 'GRAB';
  }
  /** How much a load slows the player down. */
  get slow() { return this.held ? 1 - Math.min(0.5, this.held.m / 100) : 1; }
}
