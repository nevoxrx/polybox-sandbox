// inspect.js - a gun that is being looked at: the same pose for the photo camera, and what happens when it goes off while it points
// back at the one who holds it. A limb or the chest is a wound; the head is a cut to black, a word of advice and a fresh start.
import * as THREE from 'three';
import { PARTS } from './outfits.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random() * (b - a), _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V();
const NAME = { head: 'your head', mouth: 'your mouth', torso: 'your chest', upperArmL: 'your left arm', upperArmR: 'your right arm', foreArmL: 'your left arm', foreArmR: 'your right arm', thighL: 'your left leg', thighR: 'your right leg', shinL: 'your left leg', shinR: 'your right leg', footL: 'your left foot', footR: 'your right foot' };
const FOOT = { footL: { c: [0, -0.03, 0.05], s: [0.13, 0.10, 0.27] } }; FOOT.footR = FOOT.footL;
const ADVICE = ['It was loaded.', 'Rule one: never point it at yourself.', 'Always check the chamber first.', 'That end is not for looking into.', 'Next time, take the magazine out.', 'The safety was off.', 'Well. That one works.'];

/** How the gun stands before the eyes right now: its place seen from the camera, and how its moving parts stand. null when nobody looks at it. */
export function looked(W) {
  if (!W.isp || !W.gm || !W.def || W.def.art || !W.gm.model) return null; W.gunRoot.updateMatrixWorld(true); W.camera.updateMatrixWorld(true);
  const M = new THREE.Matrix4().copy(W.camera.matrixWorldInverse).multiply(W.gm.model.matrixWorld), parts = {}; for (const [k, o] of Object.entries(W.gm.parts || {})) if (o && o.isObject3D) parts[k] = [o.position.clone(), o.quaternion.clone(), o.visible];
  const c = W.game.camera, mid = W.middle(W.gm).c, lh = W.lh ? W.lh.clone().applyMatrix4(W.camera.matrixWorldInverse) : null; void mid; return { id: W.cur, M, parts, lh, eye: c.getWorldPosition(V()), q: c.getWorldQuaternion(new THREE.Quaternion()), free: W.isp.free, self: W.isp.free && !!W.atMe && /head|mouth/.test(W.atMe.part) };
}

/** The gun that is looked at, in the hands of the figure that stands in the picture. */
export class Raised {
  constructor(fig, look) {
    this.fig = fig; this.look = look; const g = fig.g, b = this.b = g.weapons.buildNPCGun(look.id); this.h = new THREE.Group(); this.h.add(b.model); this.h.matrixAutoUpdate = true; b.model.position.set(0, 0, 0); b.model.rotation.set(0, 0, 0); this.h.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    for (const [k, [p, q, v]] of Object.entries(look.parts)) { const o = b.parts && b.parts[k]; if (o) { o.position.copy(p); o.quaternion.copy(q); o.visible = v; } }
    if (b.tool && g.tools && g.tools.dressModel) g.tools.dressModel(b.tool, b); this.fig.B.root.add(this.h); this.at = V(); this.rot = new THREE.Quaternion(); this.put();
  }
  /** From the eyes of the player to the figure, and near enough for its arms. */
  put() {
    const L = this.look, R = this.fig.B.root, P = this.fig.parts; R.updateMatrixWorld(true); _m.compose(L.eye, L.q, V(1, 1, 1)).multiply(L.M); _i.copy(R.matrixWorld).invert(); _m.premultiply(_i); _m.decompose(this.at, this.rot, _s);
    // the head of the figure is not quite where the camera was
    const g = V(...this.b.A.grip.position.toArray()).applyQuaternion(this.rot), grip = this.at.clone().add(g), sh = V().copy(P.upperArmR.position).add(P.torso.position), d = grip.clone().sub(sh), max = 0.62, m = V(), b = new THREE.Box3(); /* held up before the chest, clear of the face, unless it points at the holder */ if (!L.self) m.y -= 0.24; const near = () => { const w = grip.clone().add(m).sub(sh), l = w.length(); if (l > max) m.addScaledVector(w, max / l - 1); }; near(); this.h.position.set(0, 0, 0); this.h.quaternion.copy(this.rot); this.h.scale.setScalar(1); this.h.parent.remove(this.h); this.h.updateMatrixWorld(true); b.setFromObject(this.h).translate(this.at); this.fig.B.root.add(this.h); { const z = b.min.z + m.z, need = L.self ? 0.19 : 0.17; if (z < need) { m.z += Math.min(0.3, need - z); near(); } } this.at.add(m); void d; this.h.position.copy(this.at); this.h.quaternion.copy(this.rot); this.moved = m;
  }
  hold() {
    const f = this.fig, P = f.parts, A = this.b.A, on = (o) => V().copy(o.position).applyQuaternion(this.rot).add(this.at), sh = (s) => V().copy(P['upperArm' + s].position).applyQuaternion(P.torso.quaternion).add(P.torso.position); for (const s of ['L', 'R']) { P['upperArm' + s].rotation.set(0, 0, 0); P['foreArm' + s].rotation.set(0, 0, 0); }
    const SL = sh('L'), SR = sh('R'); f.solveArm('R', SR, on(A.grip), V(-0.45, -1, -0.15), 1); const sup = A.support ? on(A.support) : null; if (sup && sup.distanceTo(SL) < 0.66 && sup.z > 0.08) f.solveArm('L', SL, sup, V(0.45, -1, -0.15), 1); else { P.upperArmL.rotation.set(-0.12, 0, 0.09); P.foreArmL.rotation.set(-0.35, 0, 0); }
  }
  /** The middle of the gun in the world: what the photo camera looks at. */
  middle() { const b = new THREE.Box3().setFromObject(this.h); return b.isEmpty() ? this.h.getWorldPosition(V()) : b.getCenter(V()); }
  show(v) { this.h.visible = v; }
  free() { this.h.removeFromParent(); }
}

/** The barrel's line in the world, and which part of the holder's own body it meets first. */
export function aimedAt(W) {
  const g = W.game, B = g.playerBody, A = W.gm && W.gm.A; if (!A || !A.muzzle || !B || !B.root) return null; W.gunRoot.updateMatrixWorld(true); const o = W.vmToWorld(A.muzzle.getWorldPosition(V()), V()), d = V(1, 0, 0).applyQuaternion(W.gm.model.getWorldQuaternion(_q)).applyQuaternion(g.camera.getWorldQuaternion(_q)).normalize(); B.root.updateMatrixWorld(true);
  let best = null; const eye = g.camera.getWorldPosition(V());
  // the head is where the eyes are, a little behind them; it turns with the look
  { const c = eye.clone().addScaledVector(V(Math.sin(g.player.yaw), 0, Math.cos(g.player.yaw)), 0.10), a = c.clone().sub(o), t = a.dot(d), m = a.addScaledVector(d, -t).length(); if (t > 0 && m < 0.215) { const y = o.y + d.y * t - c.y; best = { part: y < -0.035 && y > -0.2 && Math.abs(g.camera.rotation.x) < 0.9 ? 'mouth' : 'head', t: Math.max(0.02, t - 0.15) }; } }
  for (const n of ['torso', 'upperArmL', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR']) { const P = B.parts[n], K = FOOT[n] || PARTS[n]; if (!P || !K) continue; _i.copy(P.matrixWorld).invert(); const a = o.clone().applyMatrix4(_i), v = d.clone().transformDirection(_i); let t0 = 0, t1 = 3; for (const [i, k] of ['x', 'y', 'z'].entries()) { const h = K.s[i] / 2 + 0.03, lo = K.c[i] - h, hi = K.c[i] + h; if (Math.abs(v[k]) < 1e-5) { if (a[k] < lo || a[k] > hi) { t1 = -1; break; } continue; } let x = (lo - a[k]) / v[k], y = (hi - a[k]) / v[k]; if (x > y) [x, y] = [y, x]; t0 = Math.max(t0, x); t1 = Math.min(t1, y); } if (t1 > t0 && (!best || t0 < best.t - 0.02)) best = { part: n, t: t0 }; }
  return best ? { ...best, name: NAME[best.part], from: o, dir: d, point: o.clone().addScaledVector(d, best.t) } : null;
}

/** The screen is gone at once, and comes back with the next life. */
export class Blackout {
  constructor(g) { this.g = g; this.el = document.createElement('div'); this.el.id = 'blackout'; this.el.setAttribute('role', 'status'); this.el.innerHTML = '<p></p>'; document.body.append(this.el); this.tag = document.createElement('div'); this.tag.id = 'selfaim'; document.body.append(this.tag); this.t = 0; this.on = false; this.n = -1; }
  start() { this.on = true; this.t = 0; let n; do n = Math.floor(Math.random() * ADVICE.length); while (n === this.n); this.n = n; const p = this.el.firstChild; p.textContent = ADVICE[n]; p.className = ''; this.el.className = 'on'; }
  end() { if (!this.on) return; this.on = false; this.el.className = ''; }
  frame(dt) {
    if (this.on) { this.t += dt; if (this.t > 1.7) this.el.firstChild.className = 'on'; }
    const W = this.g.weapons; if (!W || !this.g.getMode) return; const I = W.isp, hit = I && I.free && this.g.getMode() === 'play' && gun(W.def) ? aimedAt(W) : null, s = hit ? `Pointing at ${hit.name}` : ''; if (s !== this.s) { this.s = s; this.tag.textContent = s; this.tag.className = s ? 'on' : ''; } W.atMe = hit;
  }
}
const CSS = document.createElement('style'); CSS.textContent = `#blackout { position: fixed; inset: 0; z-index: 90; display: none; place-items: center; background: #000; } #blackout.on { display: grid; } #blackout p { margin: 0; padding: 0 8vw; color: #fff; font: 700 clamp(17px, 3.4vw, 30px)/1.25 var(--font); letter-spacing: -.01em; text-align: center; opacity: 0; } #blackout p.on { opacity: 1; transition: opacity .9s; }
#selfaim { position: fixed; left: 50%; top: 62px; transform: translateX(-50%); z-index: 8; display: none; padding: 5px 13px; border-radius: 10px; background: rgba(120,0,0,.82); color: #fff; font: 700 14px var(--font); white-space: nowrap; pointer-events: none; } #selfaim.on { display: block; } body.photo #selfaim, body.clean #selfaim { display: none; }`; document.head.append(CSS);
const gun = (d) => !!(d && d.action && !d.tool && !d.melee && !d.art);

/** Fire while the gun is turned by hand. True when that shot was taken here. */
export function ownShot(W) {
  const g = W.game, d = W.def, a = W.ammo[W.cur], hit = gun(d) && W.isp && W.isp.free ? aimedAt(W) : null; if (!hit || g.player.dead) return false; if (W.cooldown > 0) return true; if (!a || a.mag <= 0) { W.cooldown = 0.25; g.audio.ready && g.audio.noiseHit(null, 'highpass', 3200, 2, 0.35, 0.03); return true; }
  a.mag--; W.cooldown = 60 / (d.rpm || 400) + 0.1; W.heat = Math.min(3, W.heat + 0.4); W.kickZ.v += d.recoil.kick * 34; W.kickRot.v += d.recoil.rot * 34; W.boltKick = 1; W.flashT = 0.045; W.flash.visible = true; W.flashLightVM.intensity = 3.5; g.muzzleLight.position.copy(hit.from); g.muzzleLight.intensity = 40; W.report(); if (W.gm.revolver) { a.spent = (a.spent || 0) + 1; if (d.action === 'revDA') W.cylTarget += Math.PI * 2 / W.gm.shots; if (d.action === 'revSA') W.cocked = false; } else if (d.action !== 'pump' && !d.bolt) W.ejectCasing(); if (d.action === 'slide' && a.mag === 0) W.slideLocked = true; if ((d.action === 'pump' || d.bolt) && a.mag > 0) W.pumpQueued = 0.4;
  g.net.shot(W.cur, hit.from, [{ point: hit.point }]); g.characters.onGunfire(g.player.position, !!d.quiet); g.ui.weaponChanged && g.ui.weaponChanged(W); g.player.ownWound(hit, d); return true;
}
/** What it does: how much, and which limb gives way for a while. */
export const woundOf = (part, d) => { const p = d.pellets > 1 ? 72 : clamp(d.damage || 30, 18, 80); return part === 'mouth' ? 72 : part === 'torso' ? clamp(p * 1.15, 38, 80) : /foot|shin/.test(part) ? clamp(p * 0.55, 18, 45) : clamp(p * 0.7, 22, 55); };
void rand;
