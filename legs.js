// legs.js - kicking and stomping. A tap is a nudge with the shoe; holding the button winds the leg up, and letting go
// puts the whole weight of the leg behind it. The leg is the player's own: it swings from the hip to what it hits.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
// m: kilograms that arrive with the shoe; v0..v1: how fast, from a tap to a full swing; full: seconds to wind up all the way
const SPEC = {
  kick: { m: 9, v0: 1.3, v1: 12, full: 0.8, damage: 46, impulse: 95, out: 1.35, high: 1.6 },
  stomp: { m: 17, v0: 1.0, v1: 8.6, full: 0.9, damage: 58, impulse: 60, out: 1.15, high: 1.25 },
};

export class Legs {
  constructor(g) { this.g = g; this.kind = null; this.st = ''; this.t = 0; this.k = 0; this.foot = V(); this.bar = document.getElementById('legbar'); }
  get busy() { return !!this.st; }
  can() { const g = this.g; return g.getMode() === 'play' && !g.player.dead && !g.vehicles.driving && !g.friends.cuffed && !(g.glide && g.glide.ride); }
  down(kind) { if (this.st && this.st !== 'back') return; if (!this.can()) return; this.kind = kind; this.st = 'wind'; this.t = 0; this.let = this.hold = false; this.k = 0; this.best = null; this.wk = undefined; }
  up(kind) { if (this.kind === kind && this.st === 'wind') this.let = true; }
  stop() { this.st = ''; this.kind = null; this.show(0); }
  /** 0 for a tap, 1 for a leg wound all the way back. */
  charge() { return clamp((this.t - 0.14) / SPEC[this.kind].full, 0, 1); }
  show(k) { const b = this.bar; if (!b) return; b.classList.toggle('show', k > 0.02); if (k > 0.02) { b.firstElementChild.style.width = (k * 100).toFixed(1) + '%'; b.classList.toggle('full', k >= 1); } }
  frame(dt) {
    if (!this.st) return; const g = this.g, S = SPEC[this.kind]; if (!this.can()) { this.stop(); return; } this.t += dt;
    if (this.st === 'wind') { const k = this.charge(); this.show(k); if (this.let && this.t > 0.08) { this.k = k; this.p = 0.02 + 0.98 * Math.pow(k, 1.15); if (g.map.folk && g.map.folk.swing) { const c = g.camera, q = c.getWorldPosition(V()), e = c.getWorldDirection(V()); g.map.folk.swing(q, e, 1.7); if (e.y > -0.5) g.map.folk.swing(V(q.x, g.player.position.y + 0.6, q.z), V(e.x, 0, e.z).normalize(), 1.3); } this.best = this.look(); this.st = 'hit'; this.t = 0; this.dur = lerp(0.17, 0.085, k); this.hold = false; if (k > 0.25 && g.audio.ready) g.audio.noiseHit(null, 'bandpass', 380, 0.8, 0.34 * k, 0.16, { delay: 0, reverb: 0.02, sweep: 1.7 }); } }
    else if (this.st === 'hit') { if (!this.hold && this.t >= this.dur) { this.hold = true; this.land(); } if (this.t > this.dur + 0.09) { this.st = 'back'; this.t = 0; } }
    else if (this.st === 'back') { this.show(0); if (this.t > 0.34) this.stop(); }
  }
  /** What the shoe is going to meet: whatever is under the crosshair within a leg's length, otherwise what stands in front. */
  look() {
    const g = this.g, S = SPEC[this.kind], W = g.weapons, cam = g.camera, ray = W.raycastRay, me = g.player.position, stomp = this.kind === 'stomp', o = cam.getWorldPosition(V()), f = cam.getWorldDirection(V()), r = V(1, 0, 0).applyQuaternion(cam.quaternion), u = V(0, 1, 0).applyQuaternion(cam.quaternion), flat = V(-Math.sin(g.player.yaw), 0, -Math.cos(g.player.yaw)); let best = null;
    const cast = (a, d, max) => { ray.origin.x = a.x; ray.origin.y = a.y; ray.origin.z = a.z; ray.dir.x = d.x; ray.dir.y = d.y; ray.dir.z = d.z; const h = g.world.castRayAndGetNormal(ray, max, true, undefined, W.rayGroups, g.player.collider); if (!h) return null; const info = g.colliderInfo.get(h.collider.handle); if (!info) return null; const t = h.timeOfImpact ?? h.toi; return { t, info, live: info.type !== 'static' || !!info.tree, point: a.clone().addScaledVector(d, t), normal: V(h.normal.x, h.normal.y, h.normal.z) }; };
    const near = (h) => h && Math.hypot(h.point.x - me.x, h.point.z - me.z) < S.out && h.point.y - me.y < S.high && h.point.y - me.y > -0.4;
    for (const [a, b] of [[0, 0], [0.07, 0], [-0.07, 0], [0, -0.09], [0, 0.07], [0.15, -0.06], [-0.15, -0.06], [0, -0.2]]) { const h = cast(o, f.clone().addScaledVector(r, a).addScaledVector(u, b).normalize(), 2.7); if (!near(h)) continue; if (!best || (h.live && !best.live)) best = h; if (best.live) return best; }
    if (stomp) { for (const d of [0.45, 0.3, 0.65, 0.85]) for (const s of [0, 0.14, -0.14]) { const a = V(me.x + flat.x * d - flat.z * s, me.y + 1.1, me.z + flat.z * d + flat.x * s), h = cast(a, V(0, -1, 0), 1.5); if (h && (!best || (h.live && !best.live))) best = h; if (best && best.live) return best; } }
    else for (const y of [0.35, 0.12, 0.7, 1.0]) for (const s of [0, 0.16, -0.16]) { const h = cast(V(me.x - flat.z * s, me.y + y, me.z + flat.x * s), flat, 1.25); if (h && (!best || (h.live && !best.live))) best = h; if (best && best.live) return best; }
    return best;
  }
  land() {
    const g = this.g, S = SPEC[this.kind], pl = g.player, b = this.best, p = this.p, stomp = this.kind === 'stomp', f = g.camera.getWorldDirection(V()), flat = V(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
    // running into the kick, or coming down out of a jump, adds to it
    const v = lerp(S.v0, S.v1, p) + (stomp ? Math.min(6, Math.max(0, -pl.velocity.y)) * 0.7 : Math.max(0, pl.velocity.dot(flat)) * 0.45 * (0.3 + p));
    pl.addRecoil(b ? -0.006 - 0.03 * p : -0.004, 0); if (b && p > 0.35 && g.shake) g.shake(0.22 * p); if (!b) return;
    const dir = stomp ? V(flat.x * 0.32, -1, flat.z * 0.32).normalize() : (() => { const h = b.point.clone().sub(V(pl.position.x, pl.position.y + 0.9, pl.position.z)).normalize().lerp(f, 0.35); h.y = clamp(h.y, -0.22, 0.6) + (b.point.y - pl.position.y < 0.5 ? 0.2 : 0.06); return h.normalize(); })();
    g.weapons.blow(b, { k: p, m: S.m, v, E: 0.5 * S.m * v * v, dir, sweep: dir, damage: S.damage, impulse: S.impulse, foot: this.kind, lift: 1 });
    if (g.audio.ready && p > 0.05) { g.audio.noiseHit(b.point, 'lowpass', 300, 0.8, 0.25 + 0.6 * p, 0.1); g.audio.tone(b.point, 'sine', 95, 48, 0.25 + 0.55 * p, 0.12); }
  }
  /** Where the foot is, for the body: {w: how far it has left its place on the ground, at: world point} or null. */
  pose(hip, yaw) {
    if (!this.st) return null; const S = SPEC[this.kind], stomp = this.kind === 'stomp', f = V(-Math.sin(yaw), 0, -Math.cos(yaw)), pl = this.g.player.position, k = this.charge(), T = this.t, wind = stomp ? V(hip.x, 0, hip.z).addScaledVector(f, 0.34).setY(pl.y + 0.22 + 0.42 * Math.max(0.2, k)) : V(hip.x, 0, hip.z).addScaledVector(f, -0.12 - 0.34 * k).setY(pl.y + 0.18 + 0.34 * k);
    const reach = (this.best ? this.best.point : V(hip.x, pl.y + (stomp ? 0.05 : 0.45 + 0.4 * (this.p || 0)), hip.z).addScaledVector(f, stomp ? 0.42 : 0.88)).clone(); if (!stomp) { reach.addScaledVector(f, -0.13); reach.y -= 0.03; } else reach.y += 0.07;
    if (this.st === 'wind') { this.foot.copy(wind); if (k >= 1) this.foot.y += Math.sin(T * 34) * 0.004; return { w: ease(T / 0.1), at: this.foot }; }
    if (this.st === 'hit') { if (this.wk === undefined || T < 0.03) this.wk = this.foot.clone(); const e = ease(T / this.dur); this.foot.copy(this.wk).lerp(reach, e); if (!stomp) this.foot.y += Math.sin(e * Math.PI) * 0.05; return { w: 1, at: this.foot }; }
    return { w: 1 - ease(T / 0.34), at: this.foot };
  }
}
