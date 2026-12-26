// discs.js - compact discs and the drives that take them. A Drive runs one tray, slot or lid of a
// machine: a disc prop put on it becomes part of the machine, rides in, and what is on it starts.
import * as THREE from 'three';
import { assetDef, makeAssetGroup } from './assets.js';
import { rand, clamp, GROUP, igroups } from './map.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TAU = Math.PI * 2, _q = new THREE.Quaternion();
export const discKind = (p) => (p && p.meta && typeof p.meta.disc === 'string' && !p.dmg ? p.meta.disc : null);
const T = (g, s, x, y, size, col, al = 'left', w = 'bold', f = 'sans-serif') => { g.font = `${w} ${size}px ${f}`; g.fillStyle = col; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(s, x, y); };

export class Drive {
  constructor(dev, m) {
    this.dev = dev; this.m = m; this.want = 0; this.k = 0; this.id = null; this.mesh = null; this.loaded = null; this.wait = 0; this.p = V(...m.p); this.n = V(...m.n); this.d = V(...m.d); this.out = m.out; this.scan = 0; this.hp = m.lid ? 46 : 30; this.broken = false; this.lt = 0; this.face = -Infinity;
    for (const o of dev.meshes(m.piece)) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); this.face = Math.max(this.face, o.geometry.boundingBox.max.dot(this.d) + 0.003); }
  }
  get g() { return this.dev.g; }
  /** The piece that moves: the drawer, or the lid over the well. */
  get flap() { return this.m.lid ? this.m.lid.piece : this.m.slot ? null : this.m.piece; }
  /** Put the moving piece where it belongs. Done every tick while open, because damage redraws the machine. */
  pose() { const L = this.m.lid; if (L) this.dev.turn(L.piece, L.c, V(...L.a), this.angle()); else if (!this.m.slot) this.dev.shift(this.m.piece, ...this.d.clone().multiplyScalar(this.out * this.k).toArray()); this.place(); }
  angle() { return this.m.lid.open * (this.k * this.k * (3 - 2 * this.k)); }
  /** Is this spot (asset space) on the open drawer or lid? */
  onFlap(p) {
    if (this.broken || !this.flap || this.k < 0.25) return false;
    if (!this.box) { this.box = new THREE.Box3(); const o = this.off(); for (const m of this.dev.meshes(this.flap)) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); this.box.union(m.geometry.boundingBox.clone().translate(o)); } this.box.expandByScalar(0.010); }
    const q = p.clone(), L = this.m.lid; if (L) { const c = V(...L.c); q.sub(c).applyAxisAngle(V(...L.a).normalize(), -this.angle()).add(c); } else { q.addScaledVector(this.d, -this.out * this.k); if (p.dot(this.d) < this.face - 0.002) return false; } return this.box.containsPoint(q);
  }
  /** A blow on the open drawer: thin plastic on two rails, it does not take much. */
  struck(p, d, E, world, tool) {
    if (!this.onFlap(p)) return false; this.hp -= E; const X = this.g.destruction; if (this.hp <= 0) this.snap(d, E, world, tool); else { X.sound('plastic', world, Math.min(1, 0.3 + E / 60)); if (E > 9 && this.id && !this.m.lid) this.take(false); } return true;
  }
  /** It breaks off where it is and falls away as a loose part, and the disc with it. */
  snap(dir = V(0, -1, 0), E = 40, world = this.seat(), tool = 'blunt') {
    if (this.broken || !this.flap) return; const X = this.g.destruction, P = this.dev.prop, D = X.structure(P), id = this.flap, ms = D ? D.members.filter((m) => (m.piece || '').replace(/\*+$/, '') === id) : []; if (!ms.length || ms.length === D.members.length) return;
    const L = this.m.lid, a = L ? this.angle() : 0, c = L && V(...L.c), ax = L && V(...L.a).normalize(), s = this.d.clone().multiplyScalar(L ? 0 : this.out * this.k);
    X.tearOff(P, ms, (v, n) => { if (L) { if (!n) v.sub(c); v.applyAxisAngle(ax, a); if (!n) v.add(c); } else if (!n) v.add(s); }, { E: Math.min(E, 90), world: world.clone(), wdir: dir.clone().normalize(), tool }); this.lose();
    X.sound('snapplastic', world, 1); X.bits.burst('scrap', 6, world, V(0, 0.8, 0), 1.1, 0.007, '#33353a', 0.03); this.dev.noise('bandpass', 2600, 2, 0.5, 0.05); if (this.g.ui && this.dev.sys.eye.distanceTo(this.dev.pos) < 6) this.g.ui.toast(L ? 'The lid snapped off' : 'The disc tray snapped off');
  }
  /** The drawer is gone, however that happened. */
  lose() { if (this.broken) return; this.broken = true; if (!this.m.lid) this.take(false); this.shelf(false); this.k = this.want = 0; this.wait = 0; this.box = null; if (this.m.lid && this.id) this.loaded = null; }
  check() { if (!this.broken && ((this.flap && this.dev.lost.has(this.flap)) || this.dev.lost.has(this.m.piece))) { this.lose(); if (this.dev.lost.has(this.m.piece)) this.take(false); } }
  /** Room for the drawer to run out into? Something light is pushed aside, a wall or a heavy thing is not. */
  blocked() {
    const g = this.g, s = (v) => (Math.abs(v) > 0.5 ? 0.0025 : 0.055), c = this.p.clone().addScaledVector(this.d, this.out * 0.98).addScaledVector(this.n, -0.003), w = this.dev.world(c.x, c.y, c.z), q = this.dev.prop.group.quaternion; let hit = false;
    g.world.intersectionsWithShape(w, q, new g.RAPIER.Cuboid(s(this.n.x), s(this.n.y), s(this.n.z)), (o) => { const b = o.parent(); if (b && b.handle === this.dev.prop.body.handle) return true; if (!b || !b.isDynamic() || b.mass() > 2.5) { hit = true; return false; } return true; }, undefined, igroups(GROUP.PROP, GROUP.STATIC | GROUP.PROP)); return hit;
  }
  /** Weight resting on the open drawer, or the machine lying on it. */
  load() {
    const g = this.g; if (!this.col || !this.col.isValid()) return; let hard = 0, dir = V(0, -1, 0);
    g.world.contactPairsWith(this.col, (o) => { const b = o.parent(), m = b && b.isDynamic() ? b.mass() : 0, fixed = !m; if (!fixed && m < 1.4) return; let on = false; g.world.contactPair(this.col, o, (f) => { if (f.numContacts() > 0 && f.contactDist(0) < 0.0005) on = true; }); if (on) hard = Math.max(hard, fixed ? 14 : m * 9); }); if (hard) { this.hp -= hard; if (this.hp <= 0) this.snap(dir, 12); }
  }
  off() { return this.dev.prop.dmg ? this.dev.prop.dmg.off : V(); }
  seat(o = V()) { o.copy(this.p).addScaledVector(this.d, this.out * this.k); return this.dev.world(o.x, o.y, o.z, o); }
  has(l) { const z = this.m.zone, o = this.off(), x = l.x + o.x, y = l.y + o.y, w = l.z + o.z; return x > z[0] && x < z[3] && y > z[1] && y < z[4] && w > z[2] && w < z[5]; }
  held() { const H = this.g.carry && this.g.carry.held; return H && discKind(H.prop) ? H.prop : null; }
  /** What pressing "use" here would do. */
  what(l) {
    if (!l || this.dev.lost.has(this.m.piece) || (this.broken && !this.m.lid) || !this.has(l)) return null; const h = this.held(), out = this.k > 0.7;
    if (this.broken) return this.id ? 'take' : h ? 'insert' : null; // no lid any more: straight into the well
    if (this.m.slot) return this.id ? (out ? 'take' : 'eject') : h ? 'insert' : null;
    if (!this.want) return this.dev.dead ? null : 'open'; if (!this.id && h) return 'insert';
    const c = l.clone().add(this.off()), on = this.m.lid ? c.distanceTo(this.p) < 0.066 : c.dot(this.d) > this.face; return this.id && on && !h ? 'take' : 'close';
  }
  label(l) { const w = this.what(l), t = this.m.lid ? 'lid' : 'disc tray'; return w && { open: 'Open ' + t, close: 'Close ' + t, insert: 'Insert disc', take: 'Take disc', eject: 'Eject disc' }[w]; }
  use(l) { const w = this.what(l); if (!w) return false; if (w === 'insert') this.insert(this.held()); else if (w === 'take') this.take(); else if (w === 'close') this.set(0); else this.set(1); return true; }
  set(v) { if (this.want === v) return; this.want = v; const D = this.dev; if (this.m.lid) D.noise('bandpass', 1900, 2, 0.3, 0.05); else { D.noise('bandpass', 1400, 2, 0.22, 0.35); D.sound('sawtooth', 210, v ? 260 : 190, 0.035, 0.55); D.noise('lowpass', 700, 1, 0.3, 0.05, { delay: this.m.slot ? 0.3 : 0.7 }); } if (v) this.unload(); }
  unload() { if (this.loaded) { this.loaded = null; this.dev.onDisc(null, this); } }
  insert(p) {
    const g = this.g; if (!p || this.id) return false; if (g.carry && g.carry.held && g.carry.held.prop === p) g.carry.drop(true); this.id = p.kind; this.keep = g.paint ? g.paint.lift(p) : null; g.map.removeProp(p);
    this.show(); if (this.m.slot) { this.k = 2.3; this.want = 0; this.dev.sound('sawtooth', 180, 240, 0.03, 0.8); } else this.wait = 0.55; this.dev.noise('bandpass', 2700, 3, 0.35, 0.03); this.place(); return true;
  }
  show() { this.mesh = makeAssetGroup(this.id, { shadows: false }); this.mesh.quaternion.setFromUnitVectors(UP, this.n); if (this.keep && this.g.paint) this.g.paint.wear(this.keep, this.mesh); this.dev.prop.group.add(this.mesh); }
  place() { if (!this.mesh) return; if (this.mesh.parent !== this.dev.prop.group) this.dev.prop.group.add(this.mesh); this.mesh.position.copy(this.p).addScaledVector(this.d, this.out * this.k).addScaledVector(this.n, 0.0008).sub(this.off()); this.mesh.visible = this.k > 0.02 || !!this.dev.prop.dmg; }
  /** The disc leaves the machine as a prop of its own, into the hand if one is free. */
  take(hand = true) {
    if (!this.id) return null; const g = this.g, q = this.dev.prop.group.quaternion.clone().multiply(_q.setFromUnitVectors(UP, this.n)), p = this.seat().addScaledVector(this.n.clone().applyQuaternion(this.dev.prop.group.quaternion), 0.012), id = this.id;
    this.unload(); this.mesh.removeFromParent(); this.mesh = null; this.id = null; if (this.m.slot) { this.k = this.want = 0; } const o = g.map.addProp(id, p.x, p.y, p.z, 0, true, q); if (o && this.keep) g.paint.settle(this.keep, o); this.keep = null; if (o) { g.pushUndo({ type: 'prop', obj: o }); if (hand && g.carry && !g.carry.busy) g.carry.grab(o, 1); } this.dev.noise('bandpass', 3100, 3, 0.25, 0.025); return o;
  }
  /** The open drawer is something you can point at, bump into and lay a disc on. */
  shelf(on) {
    const g = this.g, b = this.dev.prop.body; if (this.col && !this.col.isValid()) { g.colliderInfo.delete(this.h); this.col = null; }
    if (on && !this.col && !this.m.slot && !this.m.lid) { const s = (v) => (Math.abs(v) > 0.5 ? 0.0035 : 0.055), c = this.p.clone().addScaledVector(this.d, this.out).addScaledVector(this.n, -0.004).sub(this.off()); this.col = g.world.createCollider(g.RAPIER.ColliderDesc.cuboid(s(this.n.x), s(this.n.y), s(this.n.z)).setTranslation(c.x, c.y, c.z).setDensity(0).setCollisionGroups(igroups(GROUP.PROP, GROUP.STATIC | GROUP.PROP | GROUP.DEBRIS)), b); this.h = this.col.handle; g.colliderInfo.set(this.h, { type: 'prop', prop: this.dev.prop }); }
    else if (!on && this.col) { g.colliderInfo.delete(this.h); g.world.removeCollider(this.col, true); this.col = null; }
  }
  tick(dt) {
    this.check(); if (this.broken && !this.m.lid) return;
    if (this.want === 1 && this.k === 0 && !this.m.lid && !this.m.slot && this.blocked()) { this.want = 0; this.dev.noise('lowpass', 900, 1.4, 0.4, 0.05); this.dev.sound('sawtooth', 190, 150, 0.03, 0.3); return; }
    if (this.wait > 0 && (this.wait -= dt) <= 0) this.set(0);
    const was = this.k, sp = this.m.lid ? 3.2 : this.m.slot ? 2.4 : 1.35; if (this.k !== this.want) { this.k = this.k < this.want ? Math.min(this.want, this.k + dt * sp) : Math.max(this.want, this.k - dt * sp); this.pose(); this.shelf(this.k > 0.6 && this.want === 1); }
    else if (this.k > 0 && !this.m.slot) { this.pose(); if (this.want === 1) { if (!this.m.lid) this.shelf(true); if ((this.lt -= dt) < 0) { this.lt = 0.2; this.load(); } } }
    if (this.id && !this.want && this.k === 0 && this.loaded !== this.id && !(this.wait > 0)) { this.loaded = this.id; this.dev.onDisc(assetDef(this.id).meta.disc, this); if (this.dev.on) { this.dev.sound('sine', 90, 520, 0.04, 1.4); this.dev.noise('bandpass', 900, 3, 0.10, 0.4, { delay: 0.5 }); } }
    if (this.m.lid && this.id && was > 0.05) this.mesh.rotateY(dt * 22 * Math.max(0, 1 - this.k * 1.1));
    // a disc that is dropped or thrown onto the open tray settles in it
    if (this.want === 1 && this.k > 0.9 && !this.id && !this.m.slot && (this.scan -= dt) < 0) { this.scan = 0.15; const s = this.seat(); for (const p of this.g.map.props) if (discKind(p) && !p.held && p.group.position.distanceTo(s) < 0.042) { this.insert(p); break; } }
  }
  dispose() { this.shelf(false); this.broken = true; if (this.mesh) this.mesh.removeFromParent(); }
}

/* ------------------------------------------------------------------------------------------ */
/* What is on them                                                                             */
/* ------------------------------------------------------------------------------------------ */

const hash = (i) => { const x = Math.sin(i * 91.7 + 17.3) * 43758.5453; return x - Math.floor(x); };

/** "The Last Train Home": a small animated film, about a minute, in a loop. */
export function movie(g, W, H, t) {
  t %= 64; const y0 = H * 0.11, h = H * 0.78, hz = y0 + h * 0.62; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.save(); g.beginPath(); g.rect(0, y0, W, h); g.clip();
  if (t < 5) { T(g, 'THE LAST TRAIN HOME', W / 2, H * 0.47, H * 0.075, `rgba(255,244,220,${clamp(Math.min(t, 5 - t), 0, 1)})`, 'center', 'normal', 'Georgia, serif'); g.restore(); return; }
  const dawn = clamp((t - 44) / 14, 0, 1), mix = (a, b) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * dawn)).join()})`, q = g.createLinearGradient(0, y0, 0, hz); q.addColorStop(0, mix([9, 14, 38], [70, 104, 160])); q.addColorStop(1, mix([38, 48, 92], [246, 170, 110])); g.fillStyle = q; g.fillRect(0, y0, W, h);
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${(1 - dawn) * (0.35 + 0.4 * hash(i + 9))})`; g.fillRect(hash(i) * W, y0 + hash(i + 50) * h * 0.5, 1.4, 1.4); } g.fillStyle = mix([240, 238, 214], [255, 226, 150]); g.beginPath(); g.arc(W * 0.76, y0 + h * (0.2 + dawn * 0.36), H * 0.05, 0, TAU); g.fill();
  const v = (t - 5) * 0.13; for (const [c0, c1, hh, sp, f] of [[[22, 30, 62], [120, 100, 130], 0.24, 0.12, 3], [[16, 22, 46], [90, 82, 96], 0.15, 0.35, 5]]) { g.fillStyle = mix(c0, c1); g.beginPath(); g.moveTo(0, y0 + h); for (let x = 0; x <= W; x += W / 60) { const u = x / W + v * sp; g.lineTo(x, hz - h * hh * (0.45 + 0.35 * Math.sin(u * f) + 0.2 * Math.sin(u * f * 2.7 + 1))); } g.lineTo(W, y0 + h); g.fill(); }
  g.fillStyle = mix([8, 11, 22], [58, 62, 52]); g.fillRect(0, hz, W, h); for (let i = 0; i < 9; i++) { const x = ((hash(i + 200) * 1.4 - v * 1.6 + i * 0.16) % 1.4 + 1.4) % 1.4 - 0.2, s = h * (0.09 + 0.05 * hash(i)); g.beginPath(); g.moveTo(x * W - s * 0.36, hz + 3); g.lineTo(x * W, hz - s); g.lineTo(x * W + s * 0.36, hz + 3); g.fill(); }
  const tx = t < 12 ? -0.9 + (t - 5) / 7 * 1.02 : t > 57 ? 0.12 + (t - 57) * 0.25 : 0.12, by = hz + h * 0.15 + Math.sin(t * 13) * 0.5, L = W * 0.19, hh = h * 0.12; g.fillStyle = mix([4, 5, 10], [30, 30, 34]); g.fillRect(0, by + 2, W, h * 0.012);
  for (let c = 0; c < 4; c++) { const x = tx * W + c * (L + 5); g.fillStyle = c === 3 ? '#4a1518' : '#1d2a44'; g.fillRect(x, by - hh, L, hh * 0.86); g.fillStyle = '#0b0d14'; g.fillRect(x, by - hh * 1.06, L, hh * 0.1); for (let i = 0; i < 6; i++) { g.fillStyle = c === 3 && i > 2 ? '#3a1012' : hash(c * 9 + i) > 0.25 ? '#ffd98a' : '#33405c'; g.fillRect(x + L * (0.06 + i * 0.155), by - hh * 0.78, L * 0.1, hh * 0.32); } g.fillStyle = '#05060a'; for (const w of [0.16, 0.3, 0.7, 0.84]) { g.beginPath(); g.arc(x + L * w, by - 1, hh * 0.13, 0, TAU); g.fill(); } if (c === 3) { g.fillStyle = '#05060a'; g.fillRect(x + L * 0.8, by - hh * 1.4, L * 0.07, hh * 0.4); const b = g.createLinearGradient(x + L, 0, x + L * 2.4, 0); b.addColorStop(0, 'rgba(255,240,190,.5)'); b.addColorStop(1, 'rgba(255,240,190,0)'); g.fillStyle = b; g.beginPath(); g.moveTo(x + L, by - hh * 0.5); g.lineTo(x + L * 2.4, by - hh); g.lineTo(x + L * 2.4, by + hh * 0.3); g.fill(); for (let i = 0; i < 9; i++) { const a = (t * 0.9 + i / 9) % 1; g.fillStyle = `rgba(200,204,220,${0.3 * (1 - a)})`; g.beginPath(); g.arc(x + L * 0.83 - a * W * 0.42, by - hh * 1.5 - a * h * 0.16, hh * (0.12 + a * 0.5), 0, TAU); g.fill(); } } }
  g.restore(); const s = t < 12 ? '' : t < 20 ? 'He said the light would still be on.' : t < 25 ? '' : t < 33 ? 'Eleven stops. I counted every one.' : t < 40 ? '' : t < 48 ? 'And then, past the hills, a window.' : t < 58 ? '' : 'FIN'; if (s) T(g, s, W / 2, H * 0.945, H * 0.045, '#f4eed8', 'center', 'normal', 'Georgia, serif');
}

/** "Night Tapes": what a visualiser makes of it. */
export function visual(g, W, H, t) {
  g.fillStyle = '#0a0612'; g.fillRect(0, 0, W, H); g.save(); g.globalCompositeOperation = 'lighter'; const N = 28, beat = Math.pow(1 - (t * 1.6) % 1, 2);
  for (let i = 0; i < N; i++) { const a = Math.abs(Math.sin(i * 0.7 + t * 2.1) * Math.sin(i * 0.31 - t * 1.3)) * 0.42 + beat * 0.16 * (1 - i / N) + 0.03; g.fillStyle = `hsl(${22 + i * 5},92%,${46 + a * 30}%)`; g.fillRect(W * (0.06 + i * 0.88 / N), H * 0.84 - a * H, W * 0.88 / N * 0.72, a * H); }
  for (let k = 0; k < 3; k++) { g.strokeStyle = `hsla(${(t * 24 + k * 50) % 360},90%,60%,.5)`; g.lineWidth = H * 0.008; g.beginPath(); for (let i = 0; i <= 80; i++) { const a = i / 80 * TAU, r = H * (0.17 + beat * 0.04 + 0.05 * Math.sin(a * (3 + k) + t * (1.5 + k))); g.lineTo(W / 2 + Math.cos(a) * r, H * 0.36 + Math.sin(a) * r); } g.stroke(); } g.restore();
  const tr = Math.floor(t / 40) % 6; T(g, `Night Tapes   ${tr + 1}/6   ${['Rooftop', 'Low Battery', 'Rain on the Aerial', 'Third Floor', 'Tape Hiss', 'Morning Bus'][tr]}`, W * 0.06, H * 0.92, H * 0.045, '#ffd9a0', 'left', 'normal'); T(g, `${Math.floor(t % 40 / 60)}:${String(Math.floor(t % 40)).padStart(2, '0')}`, W * 0.94, H * 0.92, H * 0.045, '#ffd9a0', 'right', 'normal');
}

/** Neon Drifter: one button. The car always slides one way or the other; press to throw it round. */
export class Drifter {
  constructor() { this.best = 0; this.reset(); }
  reset() { this.x = 0; this.v = 0.5; this.dir = 1; this.z = 0; this.sp = 7; this.t = 0; this.over = 0; this.auto = true; this.yaw = 0; }
  bend(z) { return 0.95 * Math.sin(z * 0.055) + 0.55 * Math.sin(z * 0.121 + 1.4); }
  press() { if (this.over) { if (this.over > 0.6) { this.reset(); this.auto = false; } return; } this.auto = false; this.dir *= -1; }
  update(dt) {
    this.t += dt; if (this.over) { this.over += dt; if (this.over > 5) this.reset(); return; } this.sp = Math.min(17, this.sp + dt * 0.18); this.z += this.sp * dt; this.v += (this.dir * 1.15 - this.v) * Math.min(1, dt * 3.4); this.x += this.v * dt * (0.8 + this.sp * 0.03); this.yaw += (this.v * 0.5 - this.yaw) * Math.min(1, dt * 7);
    const e = this.x - this.bend(this.z), a = this.x + this.v * 0.34 - this.bend(this.z + this.sp * 0.34); if (this.auto && a * this.dir > 0.34) this.dir *= -1; if (Math.abs(e) > 1.02) { this.over = 0.01; this.best = Math.max(this.best, Math.floor(this.z)); }
  }
  draw(g, W, H) {
    const hz = H * 0.42, q = g.createLinearGradient(0, 0, 0, hz); q.addColorStop(0, '#12062e'); q.addColorStop(1, '#5a1460'); g.fillStyle = q; g.fillRect(0, 0, W, hz); for (let i = 0; i < 11; i++) { g.fillStyle = `hsl(${40 - i * 5},100%,62%)`; const y = hz - H * 0.02 * (11 - i) * 1.35, r = H * 0.2, d = hz - H * 0.09 - y, w = Math.sqrt(Math.max(0, r * r - d * d)); g.fillRect(W * 0.5 - w, y, w * 2, H * 0.02); }
    g.fillStyle = '#1a0a3a'; for (let i = 0; i < 26; i++) { const w = W / 22, x = i * w - (this.x * 9 % w) - w, h = H * (0.03 + 0.10 * hash(i)); g.fillRect(x, hz - h, w * 0.86, h); } g.fillStyle = '#07030f'; g.fillRect(0, hz, W, H - hz);
    const X = (x, d) => W / 2 + (x - this.x * 0.86) * W * 0.34 * 2.2 / d, Y = (d) => hz + (H - hz) * 0.94 * 2.2 / d, N = 34, z0 = Math.floor(this.z); let p = null;
    for (let i = N; i >= 0; i--) { const z = z0 + i * 1.2, d = 2.2 + z - this.z; if (d < 1.4) continue; const c = this.bend(z), y = Y(d), r = [X(c - 1.15, d), X(c + 1.15, d), y]; if (p) { g.fillStyle = (Math.floor(z / 1.2) % 2) ? '#1d1030' : '#241540'; g.beginPath(); g.moveTo(p[0], p[2]); g.lineTo(p[1], p[2]); g.lineTo(r[1], r[2]); g.lineTo(r[0], r[2]); g.fill(); g.lineWidth = Math.max(1, 6 / d * H / 300); g.strokeStyle = '#ff3aa8'; g.beginPath(); g.moveTo(p[0], p[2]); g.lineTo(r[0], r[2]); g.stroke(); g.strokeStyle = '#2ae6ff'; g.beginPath(); g.moveTo(p[1], p[2]); g.lineTo(r[1], r[2]); g.stroke(); } p = r; }
    const cx = X(this.x, 2.9), cy = Y(2.9), s = H * 0.085; g.save(); g.translate(cx, cy - s * 0.4); g.rotate(this.yaw * 0.12); g.transform(1, 0, -this.yaw * 0.55, 1, 0, 0); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(-s * 1.05, s * 0.34, s * 2.1, s * 0.16); g.fillStyle = '#d8dce8'; g.fillRect(-s, -s * 0.12, s * 2, s * 0.42); g.fillStyle = '#20283c'; g.beginPath(); g.moveTo(-s * 0.72, -s * 0.12); g.lineTo(-s * 0.5, -s * 0.52); g.lineTo(s * 0.5, -s * 0.52); g.lineTo(s * 0.72, -s * 0.12); g.fill(); g.fillStyle = '#ff2a3a'; g.fillRect(-s * 0.94, 0, s * 0.42, s * 0.12); g.fillRect(s * 0.52, 0, s * 0.42, s * 0.12); g.fillStyle = '#0b0b10'; g.fillRect(-s * 0.92, s * 0.26, s * 0.34, s * 0.2); g.fillRect(s * 0.58, s * 0.26, s * 0.34, s * 0.2); g.restore();
    if (Math.abs(this.v) > 0.5 && !this.over) for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(220,200,255,${0.10 + 0.05 * i / 6})`; g.beginPath(); g.arc(cx - this.v * s * (0.5 + i * 0.3) + (hash(i + this.t * 9 | 0) - 0.5) * s * 0.5, cy + s * 0.05 + i * 1.5, s * (0.18 + i * 0.07), 0, TAU); g.fill(); }
    T(g, `${Math.floor(this.z)} m`, W * 0.04, H * 0.08, H * 0.07, '#fff'); T(g, `BEST ${this.best}`, W * 0.96, H * 0.08, H * 0.055, '#ffd24a', 'right'); if (this.over) { T(g, 'OFF THE ROAD', W / 2, H * 0.36, H * 0.12, '#ff4a6a', 'center'); T(g, 'USE TO DRIVE AGAIN', W / 2, H * 0.48, H * 0.055, '#fff', 'center'); } else if (this.auto) { T(g, 'NEON DRIFTER', W / 2, H * 0.22, H * 0.13, '#2ae6ff', 'center', 'italic bold'); if (this.t % 1 < 0.6) T(g, 'USE TO DRIVE', W / 2, H * 0.34, H * 0.055, '#fff', 'center'); }
  }
}

/** Sound of whatever is playing, from the machine it plays on. */
export function hear(dev, kind, t, dt) {
  const s = dev.snd || (dev.snd = { n: 0, w: 0 }); s.w -= dt; if (s.w > 0 || dev.sys.eye.distanceTo(dev.pos) > 14) return;
  if (kind === 'movie') { const u = t % 64; if (u > 5) { s.n++; dev.noise('lowpass', 240, 1, 0.24, 0.07); dev.noise('lowpass', 210, 1, 0.20, 0.07, { delay: 0.14 }); if (s.n % 24 === 3) { dev.sound('triangle', 440, 415, 0.10, 1.2); dev.sound('triangle', 554, 523, 0.08, 1.2); } if (s.n % 4 === 0) { const f = 196 * [1, 1.2, 1.5, 1.33, 0.89][(s.n / 4 | 0) % 5]; dev.sound('sine', f, f, 0.07, 1.9); } } s.w = 0.62; } else if (kind === 'music') {
    const i = s.n++ % 32, bar = (s.n >> 5) % 4, r = 110 * [1, 0.794, 0.667, 0.891][bar]; if (i % 8 === 0) dev.sound('sine', 120, 45, 0.5, 0.18); if (i % 8 === 4) dev.noise('bandpass', 1700, 0.9, 0.25, 0.09); if (i % 2) dev.noise('highpass', 7500, 0.8, 0.06, 0.025); if ([0, 6, 12, 16, 22].includes(i % 24)) dev.sound('triangle', r, r, 0.16, 0.4); if (i % 2 === 0) { const f = r * 2 * Math.pow(2, [0, 7, 10, 14, 15, 14, 10, 7][(i >> 1) % 8] / 12); dev.sound('triangle', f, f, 0.055, 0.42); } s.w = 0.155; } else s.w = 0.5;
}
void rand;
