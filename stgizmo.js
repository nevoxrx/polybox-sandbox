// stgizmo.js - the arrows of the photo studio: move, turn and size. They are drawn over the picture and never appear in a photo.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), COL = ['#ff4040', '#46d84e', '#4a8cff'], AX = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)], T2 = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const flat = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, fog: false, transparent: o < 1, opacity: o, side: THREE.DoubleSide, depthWrite: o >= 1 }), HID = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
const along = (g, i) => (i === 0 ? g.rotateZ(-Math.PI / 2) : i === 2 ? g.rotateX(Math.PI / 2) : g);

export class Gizmo {
  constructor() {
    this.root = new THREE.Group(); this.root.visible = false; this.kinds = { move: new THREE.Group(), turn: new THREE.Group(), size: new THREE.Group() }; this.pick = { move: [], turn: [], size: [] }; this.mats = {}; this.P = V(); this.Q = new THREE.Quaternion(); this.k = 1; this.mode = 'move'; this.hot = null; for (const [k, g] of Object.entries(this.kinds)) { this.root.add(g); void k; }
    const add = (kind, id, geo, col, fat, op = 1) => { const m = flat(col, op), e = new THREE.Mesh(geo, m); e.userData.id = id; this.kinds[kind].add(e); (this.mats[kind + id] ||= []).push(m); m.userData.c = new THREE.Color(col); if (fat) { const f = new THREE.Mesh(fat, HID); f.userData.id = id; this.kinds[kind].add(f); this.pick[kind].push(f); } return e; };
    for (let i = 0; i < 3; i++) {
      add('move', i, along(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 8).translate(0, 0.51, 0), i), COL[i]); add('move', i, along(new THREE.ConeGeometry(0.072, 0.22, 18).translate(0, 1, 0), i), COL[i], along(new THREE.CylinderGeometry(0.13, 0.13, 0.98, 6).translate(0, 0.71, 0), i));
      const s = 0.2, o = 0.32, q = new THREE.PlaneGeometry(s, s); if (i === 0) q.rotateY(Math.PI / 2).translate(0, o, o); else if (i === 1) q.rotateX(Math.PI / 2).translate(o, 0, o); else q.translate(o, o, 0); const f = new THREE.PlaneGeometry(s * 1.35, s * 1.35); if (i === 0) f.rotateY(Math.PI / 2).translate(0, o, o); else if (i === 1) f.rotateX(Math.PI / 2).translate(o, 0, o); else f.translate(o, o, 0); add('move', 'p' + i, q, COL[i], f, 0.55);
      add('size', i, along(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 8).translate(0, 0.51, 0), i), COL[i]); add('size', i, along(new THREE.BoxGeometry(0.15, 0.15, 0.15).translate(0, 0.96, 0), i), COL[i], along(new THREE.CylinderGeometry(0.13, 0.13, 0.95, 6).translate(0, 0.72, 0), i));
      const ring = (r, t, seg = 72) => { const g = new THREE.TorusGeometry(r, t, 8, seg); return i === 0 ? g.rotateY(Math.PI / 2) : i === 1 ? g.rotateX(Math.PI / 2) : g; }; add('turn', i, ring(0.9, 0.014), COL[i], ring(0.9, 0.085, 36)); for (const a of [0.42, Math.PI + 0.42]) for (const s of [1, -1]) { const c = new THREE.ConeGeometry(0.052, 0.15, 12); if (s < 0) c.rotateZ(Math.PI); c.translate(0.9, s * 0.13, 0).rotateZ(a); add('turn', i, i === 0 ? c.rotateY(Math.PI / 2) : i === 1 ? c.rotateX(Math.PI / 2) : c, COL[i]); }
    }
    add('move', 'free', new THREE.SphereGeometry(0.075, 16, 12), '#ffffff', new THREE.SphereGeometry(0.15, 8, 6)); add('size', 'all', new THREE.BoxGeometry(0.19, 0.19, 0.19), '#ffffff', new THREE.BoxGeometry(0.34, 0.34, 0.34)); this.outer = add('turn', 'view', new THREE.TorusGeometry(1.12, 0.012, 8, 72), '#e8e8e8', new THREE.TorusGeometry(1.12, 0.07, 6, 36)); this.outerFat = this.pick.turn[this.pick.turn.length - 1]; this.ghost = new THREE.Mesh(new THREE.SphereGeometry(0.885, 24, 16), flat('#ffffff', 0.05)); this.ghost.material.depthWrite = false; this.kinds.turn.add(this.ghost);
  }
  /** px: how long an arrow is on the screen. */
  place(mode, pos, quat, cam, px = 96) {
    this.root.visible = true; if (mode !== this.mode || !this.set) { this.mode = mode; for (const k of Object.keys(this.kinds)) this.kinds[k].visible = k === mode; this.set = true; } this.P.copy(pos); this.Q.copy(quat); this.cam = cam; const d = Math.max(0.02, V().copy(pos).sub(cam.position).dot(V(0, 0, -1).applyQuaternion(cam.quaternion))); this.k = d * Math.tan(cam.fov * Math.PI / 360) * 2 / innerHeight * px; this.root.position.copy(pos); this.root.quaternion.copy(quat); this.root.scale.setScalar(this.k);
    const q = quat.clone().invert().multiply(cam.quaternion); for (const e of [this.outer, this.outerFat]) e.quaternion.copy(q); this.root.updateMatrixWorld(true);
  }
  hide() { this.root.visible = false; }
  hit(ray) { if (!this.root.visible) return null; const L = ray.intersectObjects(this.pick[this.mode], false); if (!L.length) return null; const mid = L.find((h) => typeof h.object.userData.id === 'string' && h.object.userData.id !== 'view'); return (mid || L[0]).object.userData.id; }
  light(id) { if (this.hot === id) return; this.hot = id; for (const [k, L] of Object.entries(this.mats)) for (const m of L) m.color.copy(k === this.mode + id ? _y : m.userData.c); }
  /** Where a ray meets an axis (how far along) or a plane. */
  line(ray, axis) { const w = V().copy(this.P0).sub(ray.origin), a = axis, b = ray.direction, k = a.dot(b), d = 1 - k * k; if (d < 1e-4) return null; return (k * b.dot(w) - a.dot(w)) / d; }
  plane(ray, n, at = this.P0) { const d = ray.direction.dot(n); if (Math.abs(d) < 1e-4) return null; const t = V().copy(at).sub(ray.origin).dot(n) / d; return t > 0 && t < 5000 ? ray.origin.clone().addScaledVector(ray.direction, t) : null; }
  start(id, ray, x, y) {
    this.id = id; this.P0 = this.P.clone(); this.Q0 = this.Q.clone(); this.K0 = this.k; this.x0 = x; this.y0 = y; this.view = V(0, 0, 1).applyQuaternion(this.cam.quaternion); this.ax = AX.map((a) => a.clone().applyQuaternion(this.Q0)); const i = typeof id === 'number' ? id : -1; this.sum = 0;
    if (this.mode === 'turn') { const n = this.axis = id === 'view' ? this.view.clone() : this.ax[i], c = Math.abs(n.dot(V().copy(ray.origin).sub(this.P0).normalize())); this.flatRing = c > 0.24; if (this.flatRing) { const p = this.plane(ray, n); this.a0 = p ? p.sub(this.P0) : null; if (!this.a0) this.flatRing = false; } if (!this.flatRing) { const p = this.plane(ray, this.view) || this.P0; this.tan = V().crossVectors(n, this.view).normalize(); if (this.tan.lengthSq() < 0.5) this.tan.set(1, 0, 0); this.s0 = p.clone(); } this.last = 0; }
    else if (id === 'free' || id === 'all') this.p0 = this.plane(ray, this.view); else if (i >= 0) this.t0 = this.line(ray, this.ax[i]); else { this.n = this.ax[+id[1]]; this.p0 = this.plane(ray, this.n); }
  }
  /** What the movement so far means: { move } , { axis, angle } or { size }. snap: { m, a, s } or null. */
  drag(ray, x, y, snap) {
    const id = this.id, i = typeof id === 'number' ? id : -1, near = (v, s) => (s ? Math.round(v / s) * s : v);
    if (this.mode === 'move') { if (i >= 0) { const t = this.line(ray, this.ax[i]); if (t === null || this.t0 === null) return null; return { move: this.ax[i].clone().multiplyScalar(near(clamp(t - this.t0, -500, 500), snap && snap.m)) }; } const n = id === 'free' ? this.view : this.n, p = this.plane(ray, n); if (!p || !this.p0) return null; const d = p.sub(this.p0); if (snap) for (const a of this.ax) { const v = d.dot(a); d.addScaledVector(a, near(v, snap.m) - v); } return { move: d }; }
    if (this.mode === 'turn') { let a; if (this.flatRing) { const p = this.plane(ray, this.axis); if (!p) return null; p.sub(this.P0); a = Math.atan2(V().crossVectors(this.a0, p).dot(this.axis), this.a0.dot(p)); } else { const p = this.plane(ray, this.view); if (!p) return null; a = p.sub(this.s0).dot(this.tan) / (this.K0 * 0.9); a -= Math.round(a / T2) * T2; } let d = a - this.last; d -= Math.round(d / T2) * T2; this.last = a; this.sum += d; return { axis: this.axis, angle: near(this.sum, snap && snap.a) }; }
    if (id === 'all') { const f = near(Math.exp(((x - this.x0) - (y - this.y0)) / 160), snap && snap.s); return { size: V(1, 1, 1).multiplyScalar(Math.max(0.02, f)) }; } const t = this.line(ray, this.ax[i]); if (t === null) return null; const f = Math.max(0.02, near(1 + (t - this.t0) / (this.K0 * 0.95), snap && snap.s)), s = V(1, 1, 1); s.setComponent(i, f); return { size: s };
  }
}
const _y = new THREE.Color('#ffe23c');
