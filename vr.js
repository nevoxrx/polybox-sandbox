// vr.js - the game through a headset. A Meta Quest (or any headset the browser knows) through WebXR with its controllers or with bare
// hands, or a phone in a viewer with a picture for each eye. The player's own steps, height and hands are used as they are; the
// sticks only add to them. The weapon sits in the real hand and shoots where it points.
import * as THREE from 'three';
import { clamp } from './map.js';
import { Track } from './hands.js';
import { Device } from './controllers.js';
import { GestureDevice, XR_JOINTS, read, frame as palmFrame } from './gestures.js';
import { VRPanel, Sign } from './vrpanel.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), UP = V(0, 1, 0), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _a = V(), _b = V(), _c = V(), _q = Q(), _r = Q(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4(), PI = Math.PI, SITE = 'nevoxrx.github.io/polybox-sandbox';
const gunny = (d) => !!d && !d.tool && !d.melee && !d.art;

export class VR {
  /** h: { scene, camera, renderer, frame, input, setMode, getMode, loadMap, crouchDrop } */
  constructor(game, h) {
    this.g = game; this.h = h; this.on = this.xr = this.phone = this.loop = false; this.ok = false; const g = game; this.rig = new THREE.Group(); h.scene.add(this.rig); this.cam = new THREE.PerspectiveCamera(95, 1, 0.05, 1500); this.rig.add(this.cam);
    this.head = { p: V(0, 1.62, 0), q: Q(), lp: V(0, 1.62, 0), lq: Q() }; this.h0 = V(); this.eye = V(); this.yaw = 0; this.off = 0; this.base = 0; this.step = { x: 0, z: 0 }; this.aim = new THREE.PerspectiveCamera(60, 1, 0.02, 1500); this.aim.rotation.order = 'YXZ';
    this.raw = { L: { on: false, p: V(), q: Q() }, R: { on: false, p: V(), q: Q() } }; this.tr = { L: new Track(), R: new Track() }; this.dev = new Device('vr', 'xr', 'VR controllers', 'vr'); this.dev.pulse = (k, ms) => this.pulse(null, k, ms); this.fing = new GestureDevice('xrhands', 'Tracked hands'); this.fing.pulse = () => {}; this.src = {}; this.J = Array.from({ length: 21 }, () => V());
    this.gunQ = Q(); this.two = false; this.fade = 0; this.panel = null; void g;
  }
  get S() { return this.g.ctl.S; }
  get bare() { return this.g.hands.bare; }
  set bare(v) { this.g.hands.bare = v; }
  /** Whether a headset can be used from here. */
  async check() { try { this.ok = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch { this.ok = false; } return this.ok; }
  get quest() { return this.ok; }
  get canPhone() { return this.g.isMobile && 'DeviceOrientationEvent' in window; }
  state() { let framed = false; try { framed = window.top !== window; } catch { framed = true; } return this.on ? 'VR is running.' : this.ok ? 'A headset can be used here.' : framed ? `VR does not work inside this page. Open ${SITE} in the browser of the headset.` : 'No headset found. Open this page in the browser of the headset.'; }

  /* ------------------------------------------- in and out ------------------------------------------- */
  async enter() {
    if (this.on) { this.leave(); return true; } const R = this.h.renderer; let s; try { s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking', 'layers'] }); } catch (e) { console.warn('VR', e && e.message); return 'The headset did not start VR. Put it on and try again.'; }
    let type = 'local-floor'; try { await s.requestReferenceSpace(type); } catch { type = 'local'; } this.base = type === 'local' ? 1.6 : 0; R.xr.cameraAutoUpdate = false; R.xr.setReferenceSpaceType(type); R.xr.setFramebufferScaleFactor(this.S.sharp || 1); this.patch();
    s.addEventListener('end', () => this.ended()); this.loop = true; R.xr.enabled = true; R.setAnimationLoop((t, f) => this.h.frame(t, f)); try { await R.xr.setSession(s); } catch (e) { console.warn('VR', e && e.message); this.loop = false; R.xr.enabled = false; R.setAnimationLoop(null); this.h.again(); try { s.end(); } catch { /* it never ran */ } return 'The headset did not start VR.'; }
    try { R.xr.setFoveation(1); } catch { /* not every headset has it */ } this.xr = true; this.begin1(); return true;
  }
  async enterPhone() {
    if (this.on) { this.leave(); return true; } const D = window.DeviceOrientationEvent; if (D && D.requestPermission) { try { if (await D.requestPermission() !== 'granted') return 'The phone did not allow its motion sensors'; } catch { return 'The phone did not allow its motion sensors'; } }
    try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* it works without */ } try { await screen.orientation.lock('landscape'); } catch { /* held that way by hand */ } try { this.awake = await navigator.wakeLock.request('screen'); } catch { /* the screen may go dark */ }
    this.phone = true; if (this.g.handcam) this.g.handcam.turn(true); this.base = 0; this.st = new THREE.StereoCamera(); this.st.aspect = 0.5; this.st.eyeSep = 0.064; this.st.cameraL.layers.set(0); this.st.cameraR.layers.set(0); this.tilt = null; this.onTilt = (e) => { if (e.alpha !== null || e.beta !== null) this.tilt = e; }; window.addEventListener('deviceorientation', this.onTilt); this.onTap = (e) => { if (e.target.closest && e.target.closest('#ctlbox')) return; if (e.touches.length >= 3) { this.leave(); return; } this.tap = e.type === 'touchstart' ? 1 : 0; }; for (const t of ['touchstart', 'touchend', 'touchcancel']) document.addEventListener(t, this.onTap, { passive: true }); this.begin1(); this.say('Touch the screen to shoot or pick. Three fingers: leave'); return true;
  }
  leave() { const s = this.xr && this.h.renderer.xr.getSession(); if (s) { s.end().catch(() => {}); return; } if (this.phone) { window.removeEventListener('deviceorientation', this.onTilt); for (const t of ['touchstart', 'touchend', 'touchcancel']) document.removeEventListener(t, this.onTap); this.phone = false; if (this.g.handcam) this.g.handcam.turn(false); const R = this.h.renderer; R.setScissorTest(false); try { if (document.fullscreenElement) document.exitFullscreen(); } catch { /* already out */ } try { if (this.awake) this.awake.release(); } catch { /* gone */ } this.ended(); } }
  begin1() {
    const g = this.g, W = g.weapons, c = g.ctl, s = this.h.scene; this.on = true; this.fresh = true; this.two = false; W.isp = null; W.vr = this; s.add(W.gunRoot); for (const a of W.arms) s.add(a.fore, a.upper, a.hand); if (!this.panel) { this.panel = new VRPanel(this); this.sign = new Sign(s, 640, 120, 0.44); this.wrist = new Sign(s, 320, 160, 0.115); this.veil = veil(s); this.beam = laser(s); }
    c.vr = this; this.bare = false; c.wake(this.dev); c.letGo(); document.body.classList.add('in-vr'); if (g.tools.held) g.tools.release(false); g.carry.drop(true); if (this.h.getMode() !== 'play') this.h.setMode('play'); g.hands.R.S.set(0, 0, 0); this.tr.L.reset(); this.tr.R.reset(); this.wasIn = null; console.log('VR started');
  }
  ended() {
    const g = this.g, W = g.weapons, c = g.ctl, R = this.h.renderer; if (!this.on) return; this.on = this.xr = false; this.target = null; W.vr = null; W.root.add(W.gunRoot); for (const a of W.arms) W.scene.add(a.fore, a.upper, a.hand); g.camera = this.h.camera; g.hands.off(); g.hands.R.armed = g.hands.L.armed = false; W.gunRoot.visible = true; this.panel.close(); for (const o of [this.sign.mesh, this.wrist.mesh, this.veil, this.beam]) o.visible = false; if (this.hall) this.hall.sign.mesh.visible = false;
    c.letGo(); c.vr = null; c.dev.delete('xr'); c.dev.delete('xrhands'); c.idle(); document.body.classList.remove('in-vr'); g.player.pitch = clamp(g.player.pitch, -1.2, 1.2); g.input.mouseDX = g.input.mouseDY = 0; if (this.loop) { this.loop = false; setTimeout(() => { R.setAnimationLoop(null); R.xr.enabled = false; this.h.resize(); this.h.again(); }, 0); } else this.h.resize(); if (this.h.getMode() === 'play') this.h.setMode('paused'); console.log('VR ended');
  }
  /** Pictures inside the picture (snow, cameras, screens) are drawn without the headset, and give its picture back afterwards. */
  patch() {
    const R = this.h.renderer, me = this; if (this.patched) return; this.patched = true; const set = R.setRenderTarget, ren = R.render; R.setRenderTarget = function (t, ...a) { return set.call(this, t || (me.xr && me.target) || null, ...a); };
    R.render = function (s, c) { if (me.xr && me.target && this.getRenderTarget() !== me.target) { this.xr.enabled = false; try { ren.call(this, s, c); } finally { this.xr.enabled = true; } return; } ren.call(this, s, c); };
  }

  /* ------------------------------------------- what the headset and the hands say ------------------------------------------- */
  begin(dt, xf) {
    const g = this.g, P = g.player, H = this.head, m = this.h.getMode(); this.dt = dt; if (m !== 'play' && m !== 'loading') this.h.setMode('play'); this.t = (this.t || 0) + dt;
    if (this.xr) { this.target = this.h.renderer.getRenderTarget(); const ref = this.h.renderer.xr.getReferenceSpace(), pose = xf && ref && xf.getViewerPose(ref); if (pose) { const t = pose.transform; H.lp.set(t.position.x, t.position.y + this.base, t.position.z); H.lq.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w); } this.sources(xf, ref, dt); } else { this.phoneHead(dt); this.phoneHands(dt); }
    const f = _a.set(0, 0, -1).applyQuaternion(H.lq); if (Math.abs(f.y) > 0.93) f.copy(_b.set(0, f.y > 0 ? -1 : 1, 0).applyQuaternion(H.lq)); this.ly = Math.atan2(-f.x, -f.z); const fy = _a.set(0, 0, -1).applyQuaternion(H.lq).y;
    if (this.fresh) { this.fresh = false; this.yaw = P.yaw - this.ly; this.h0.copy(H.lp); this.last = P.yaw; this.cal = null; this.lift(); } const v = g.vehicles.driving;
    if (v) { this.drive0(v, fy); } else {
      if (this.wasIn) { this.wasIn = null; this.yaw = wrap(this.wyaw - this.ly); this.last = P.yaw = this.wyaw; this.h0.copy(H.lp); this.rigY = undefined; } this.yaw += wrap(P.yaw - this.last); P.yaw = this.last = wrap(this.yaw + this.ly); P.pitch = Math.asin(clamp(fy, -1, 1)); const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = H.lp.x - this.h0.x, dz = H.lp.z - this.h0.z, far = Math.hypot(dx, dz) > 0.8; this.step.x = far ? 0 : dx * c + dz * s; this.step.z = far ? 0 : -dx * s + dz * c; this.h0.copy(H.lp);
      const eye = H.lp.y + this.off; if (!P.dead && !P.fly) { if (!P.crouch && eye < 1.12) { g.setCrouch(true); this.bent = P.crouch; } else if (P.crouch && this.bent && eye > 1.28) { g.setCrouch(false); this.bent = P.crouch; } if (!P.crouch) this.bent = false; }
    } P.recoilPitch = 0; this.place(dt); this.handsOut(dt); this.point();
  }
  /** Sitting or standing: how much is added to the real height of the eyes. */
  lift() { const y = this.head.lp.y; this.off = this.phone ? 0 : this.S.seated ? 1.62 - y : y < 0.6 ? 1.62 - y : 0; }
  recentre() { const v = this.g.vehicles.driving; if (v) this.cal = null; else { this.yaw += this.ly; const q = this.xr && this.h.renderer.xr; void q; this.yaw -= this.ly; } this.lift(); this.say('Centred'); }
  sources(xf, ref, dt) {
    const s = this.h.renderer.xr.getSession(), D = this.dev, W = this.raw, c = this.g.ctl; if (!s || !xf || !ref) return; let pads = 0, fingers = 0, gaze = null; const seen = { L: false, R: false };
    for (const i of s.inputSources) {
      const k = i.handedness === 'left' ? 'L' : i.handedness === 'right' ? 'R' : null; if (i.targetRayMode === 'gaze' || i.targetRayMode === 'screen' || !k) { gaze = i; continue; } const O = W[k];
      if (i.hand) { const P = this.J; let ok = true; for (let n = 0; n < 21 && ok; n++) { const j = i.hand.get(XR_JOINTS[n]), p = j && xf.getJointPose(j, ref); if (!p) ok = false; else P[n].set(p.transform.position.x, p.transform.position.y + this.base, p.transform.position.z); } if (!ok) { this.fing.hand(k, null, null, dt); continue; }
        const r = read(P), p = V(), q = Q(); palmFrame(P, p, q); p.addScaledVector(_a.set(k === 'R' ? -1 : 1, 0, 0).applyQuaternion(q), 0.03); const an = O.on && O.hand ? 2 * Math.acos(Math.min(1, Math.abs(O.q.dot(q)))) : 9; O.q.slerp(q, clamp(an * 7 + 0.18, 0, 1)); O.p.lerp(p, O.on && O.hand ? clamp(O.p.distanceTo(p) * 60 + 0.35, 0, 1) : 1); O.on = seen[k] = true; O.hand = r; O.ray = null; fingers++; _b.copy(p).sub(this.head.lp).applyQuaternion(_q.setFromAxisAngle(UP, -this.ly)); this.fing.hand(k, r, _b, dt); continue; }
      const a = i.gripSpace && xf.getPose(i.gripSpace, ref), b = i.targetRaySpace && xf.getPose(i.targetRaySpace, ref), t = (a || b) && (a || b).transform; if (!t) continue; O.p.set(t.position.x, t.position.y + this.base, t.position.z); const o = (b || a).transform.orientation; O.q.set(o.x, o.y, o.z, o.w); O.on = seen[k] = true; O.hand = null; this.src[k] = i; pads++; const G = i.gamepad; if (!G) continue; const B = (n) => (G.buttons[n] ? G.buttons[n].value || (G.buttons[n].pressed ? 1 : 0) : 0); D.set(k + 'T', B(0)); D.set(k + 'G', B(1)); D.set(k + 'S', B(3)); D.set(k === 'R' ? 'A' : 'X', B(4)); D.set(k === 'R' ? 'B' : 'Y', B(5)); const x = G.axes[2] ?? G.axes[0] ?? 0, y = G.axes[3] ?? G.axes[1] ?? 0; if (k === 'L') { D.lx = x; D.ly = y; } else { D.rx = x; D.ry = y; }
    }
    if (pads) { D.dirs(); if (!c.dev.has('xr')) c.dev.set('xr', D); c.kind = 'vr'; } else if (c.dev.has('xr') && !gaze) { for (const n in D.v) D.v[n] = 0; D.lx = D.ly = D.rx = D.ry = 0; } if (fingers) { this.fing.frame(c, dt); if (!c.dev.has('xrhands')) c.dev.set('xrhands', this.fing); if (!pads) c.kind = 'hands'; } else if (c.dev.has('xrhands')) { this.fing.hand('L', null, null, dt); this.fing.hand('R', null, null, dt); this.fing.frame(c, dt); }
    for (const k of ['L', 'R']) if (!seen[k]) W[k].on = false; if (!pads && !fingers) { if (!this.sel && s) { this.sel = true; s.addEventListener('selectstart', () => { if (!pads) this.tap = 1; }); s.addEventListener('selectend', () => { this.tap = 0; }); } this.gaze(dt); D.set('RT', this.tap ? 1 : 0); if (!c.dev.has('xr')) c.dev.set('xr', D); }
  }
  /** Without any hands the right one hangs from the look. */
  gaze() { const H = this.head, r = this.raw.R; r.on = true; r.hand = null; r.gaze = true; r.p.set(0.17, -0.19, -0.40).applyQuaternion(H.lq).add(H.lp); r.q.copy(H.lq); this.raw.L.on = false; }
  phoneHead(dt) {
    const H = this.head, t = this.tilt; if (t) { const d = PI / 180, o = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * d; _e.set((t.beta || 0) * d, (t.alpha || 0) * d, -(t.gamma || 0) * d, 'YXZ'); _q.setFromEuler(_e).multiply(_r.set(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)).multiply(_r.setFromAxisAngle(_a.set(0, 0, 1), -o)); if (!this.tiltOn) { this.tiltOn = true; H.lq.copy(_q); this.fresh = true; } else H.lq.slerp(_q, Math.min(1, dt * 38)); } else { this.pit = clamp((this.pit || 0) - (this.g.input.mouseDY || 0) * 0.0022, -1.3, 1.3); H.lq.setFromEuler(_e.set(this.pit, 0, 0, 'YXZ')); }
    H.lp.set(0, 0.075, -0.08).applyQuaternion(H.lq).add(_a.set(0, 1.62 - 0.075, 0)); // the eyes sit in front of the neck
  }
  phoneHands(dt) {
    const c = this.g.ctl, J = this.g.ctl.joy, cam = this.g.handcam, W = this.raw, D = this.dev; let any = false;
    if (cam && cam.on) { for (const k of ['L', 'R']) { const h = cam.view[k], O = W[k]; O.on = h.on; if (!h.on) continue; any = true; O.hand = h.r; O.gaze = false; O.p.copy(h.p).applyQuaternion(this.head.lq).add(this.head.lp); O.q.copy(this.head.lq).multiply(h.q); } }
    else if (J.live && c.S.motion === 'hands') { for (const k of ['L', 'R']) { const O = W[k]; O.on = J.arm(k, O.p, O.q, this.head.lp); O.hand = null; O.gaze = false; any = any || O.on; } }
    if (!any) this.gaze(dt); D.set('RT', this.tap ? 1 : 0); if (!c.dev.has('xr')) c.dev.set('xr', D);
  }

  /* ------------------------------------------- where the player is ------------------------------------------- */
  drive0(v, fy) {
    const g = this.g, P = g.player, S = g.vehicles; if (this.wasIn !== v || this.place0 !== S.place) { this.wasIn = v; this.place0 = S.place; this.cal = null; this.eye.copy(this.h.camera.position); if (S.view === 0 && !v.remote) S.view = 1; this.tp = v.yaw + PI; } if (!this.cal) this.cal = { p: this.head.lp.clone(), y: this.ly }; this.step.x = this.step.z = 0;
    if (S.view === 0) { P.yaw = this.tp; P.pitch = -0.18; } else { const f = _a.set(0, 0, -1).applyQuaternion(this.head.q); P.yaw = Math.atan2(-f.x, -f.z); P.pitch = Math.asin(clamp(f.y, -1, 1)); } this.wyaw = P.yaw; void fy;
  }
  place(dt = 0) {
    const g = this.g, P = g.player, H = this.head, R = this.rig, v = g.vehicles.driving; if (v && this.cal) {
      const S = g.vehicles, C = this.cal, eye = this.eye; if (S.view === 0) { R.quaternion.setFromAxisAngle(UP, P.yaw - C.y); } else { const s = S.place, turn = PI + ((s && s.yaw) || 0); if (v.isCar) R.quaternion.copy(v.prop.group.quaternion).multiply(_q.setFromAxisAngle(UP, turn - C.y)); else R.quaternion.setFromAxisAngle(UP, (v.loader ? v.yaw : v.yaw + (v.slew || 0)) + PI - C.y); }
      R.position.copy(eye).sub(_a.copy(C.p).applyQuaternion(R.quaternion));
    } else if (!P.dead) {
      const low = P.crouch && !this.bent ? (this.h.crouchDrop || 0.6) * P.crouchK : 0, y = P.position.y + this.off - low; R.quaternion.setFromAxisAngle(UP, this.yaw); _a.copy(H.lp).applyQuaternion(R.quaternion); this.rigY = this.rigY === undefined || Math.abs(y - this.rigY) > 0.7 || !P.grounded || P.fly ? y : this.rigY + (y - this.rigY) * Math.min(1, dt * 16); R.position.set(P.position.x - _a.x, this.rigY, P.position.z - _a.z);
    } R.updateMatrixWorld(true); H.p.copy(H.lp).applyMatrix4(R.matrixWorld); H.q.copy(R.quaternion).multiply(H.lq);
  }
  handsOut(dt) {
    const g = this.g, R = this.rig, H = this.head, v = g.vehicles.driving, car = v ? (v.body.isValid() ? v.body.linvel() : { x: 0, y: 0, z: 0 }) : g.player.velocity; _q.setFromAxisAngle(UP, Math.atan2(..._yaw(H.q)));
    for (const h of g.hands.list) { const O = this.raw[h.side], T = this.tr[h.side]; if (!O.on) { if (h.on) { h.lost = (h.lost || 0) + dt; if (h.lost > 0.4 || !h.held) { g.hands.off(h); T.reset(); } } continue; } h.lost = 0; if (dt > 0) T.push(O.p, O.q, dt); h.on = true; h.show = !O.gaze; h.eye = O.gaze ? this.head.p : null; h.p.copy(O.p).applyMatrix4(R.matrixWorld); h.q.copy(R.quaternion).multiply(O.q); h.v.copy(T.v).applyQuaternion(R.quaternion); h.top = T.top; h.v.x += car.x; h.v.y += v || !g.player.grounded ? car.y : 0; h.v.z += car.z; h.w.copy(T.w).applyQuaternion(R.quaternion); h.S.set(h.s * 0.19, -0.23, 0.05).applyQuaternion(_q).add(H.p); h.out.set(h.s, 0, 0).applyQuaternion(_q);
      if (O.hand) { h.fingers = O.hand.bend; h.curl = (O.hand.bend[1] + O.hand.bend[2] + O.hand.bend[3] + O.hand.bend[4]) / 4; h.pinch = O.hand.pinch; } else { h.fingers = null; const d = this.dev.v; h.curl = Math.max(0.12, d[h.side + 'G'] || 0, (d[h.side + 'T'] || 0) * 0.6); h.pinch = (d[h.side + 'T'] || 0) * 0.5; } }
  }
  /** The line everything aims along: the barrel, or the pointing hand. */
  point() { const h = this.g.hands.R, A = this.aim, W = this.g.weapons; if (this.armed && W.gm) { W.gunRoot.updateMatrixWorld(true); const m = W.gm.A.muzzle.getWorldPosition(_a); _b.set(0, 0, -1).applyQuaternion(this.gunQ); A.quaternion.copy(this.gunQ); const back = gunny(W.def) ? Math.min(0.22, m.distanceTo(h.p)) : W.def.tool ? 0.05 : m.distanceTo(h.p); A.position.copy(m).addScaledVector(_b, -back); } else { A.position.copy(h.p); A.quaternion.copy(h.q); } A.updateMatrixWorld(true); }
  /** After the world has moved: everything once more from where the player is now. */
  late(dt) {
    const g = this.g, c = this.h.camera, P = g.player, v = g.vehicles.driving; if (v && g.vehicles.view === 0) this.tp = P.yaw; if (v && !this.cal) return; this.eye.copy(c.position); this.place(dt); this.handsOut(0); c.position.copy(this.head.p); c.quaternion.copy(this.head.q); c.updateMatrixWorld(true); if (!this.phone && Math.abs(c.fov - 96) > 0.5) { c.fov = 96; c.updateProjectionMatrix(); }
    const W = g.weapons; this.armed = !!W.cur && !this.bare && !g.carry.busy && !P.dead && !v && !g.friends.cuffed && !(this.panel.on && this.panel.near); g.hands.R.armed = this.armed; const rel = /^reload/.test(W.state) && this.armed; g.hands.L.armed = rel || (this.two && this.armed); if (!this.armed) this.two = false; for (const a of W.arms) if (a.hand.parent !== this.h.scene) this.h.scene.add(a.fore, a.upper, a.hand); this.point(); g.camera = this.aim; this.panel.frame(dt); if (this.phone && this.g.isMobile) void 0;
  }

  /* ------------------------------------------- the weapon in the hand ------------------------------------------- */
  steady() { return this.two ? 1 : this.g.weapons.def.long ? 0.45 : 0.8; }
  /** Called by the weapon in place of its own pose in front of the camera. */
  pose(W, P, kz, kr, kroll) {
    const h = this.g.hands.R, gm = W.gm, G = W.gunRoot, d = W.def, k = d.melee || d.art ? 0 : W.state === 'equip' ? 0 : 0.5; if (!gm.gripAt) { G.position.set(0, 0, 0); G.quaternion.identity(); G.updateMatrixWorld(true); const s = G.parent; void s; gm.gripAt = G.worldToLocal(gm.A.grip.getWorldPosition(V())); gm.foreAt = gm.A.support ? G.worldToLocal(gm.A.support.getWorldPosition(V())) : null; }
    _q.copy(h.q); if (d.melee) _q.multiply(_r.setFromEuler(_e.set(-0.55, 0, 0, 'YXZ')));
    if (this.two && gm.foreAt) { const L = this.g.hands.L, a = _a.copy(gm.foreAt).sub(gm.gripAt).applyQuaternion(_q).normalize(), b = _b.copy(L.p).sub(h.p); if (b.length() > 0.08) { b.normalize(); _r.setFromUnitVectors(a, b); if (_r.w > 0.75) _q.premultiply(_r); } } this.gunQ.copy(_q); if (!d.melee) this.gunQ.multiply(_r.setFromEuler(_e.set(kr * 0.5, 0, 0, 'YXZ')));
    G.quaternion.copy(_q).multiply(_r.setFromEuler(_e.set(P.rot.x * k + kr * (d.melee ? 0.3 : 0.9), P.rot.y * k, P.rot.z * k + kroll * 0.1, 'YXZ'))); G.position.copy(h.p).sub(_a.copy(gm.gripAt).applyQuaternion(G.quaternion)).add(_b.set(0, 0, kz * 0.25).applyQuaternion(_q)); G.visible = this.armed; G.updateMatrixWorld(true);
  }
  /** A place given in front of the camera (the pouch on the hip), in the world. */
  fromView(p) { return _c.copy(p).applyQuaternion(_r.setFromAxisAngle(UP, Math.atan2(..._yaw(this.head.q)))).add(this.head.p); }
  arms(W, rh, lh) {
    const H = this.g.hands, A = W.arms, on = (a, v) => { a.hand.visible = a.fore.visible = a.upper.visible = v; }; on(A[0], this.armed); on(A[1], this.armed && H.L.armed); if (!this.armed) return;
    const put = (a, p, h) => { const S = h.S.lengthSq() ? h.S : _a.set(h.s * 0.19, -0.23, 0.05).add(this.head.p), d = _b.copy(S).sub(p), l = d.length(); d.addScaledVector(h.out, 0.16 * l).addScaledVector(UP, -0.35 * l).normalize().multiplyScalar(clamp(l * 0.52, 0.2, 0.34)); W.placeArm(a, p, S, d); }; put(A[0], rh, H.R); if (H.L.armed) put(A[1], lh, H.L);
  }
  /** Hand tools hit with the speed they are swung at. */
  swing(dt) {
    const W = this.g.weapons, d = W.def, h = this.g.hands.R; if (!this.armed || !d || !d.melee) { h.ends = null; return; } const a = h.p, b = W.gm.A.muzzle.getWorldPosition(V()), D = b.clone().sub(a), l = D.length(); if (l < 0.05) return; const tip = Math.max(l, 0.3); D.normalize(); this.g.hands.swing(h, W, [a.clone(), a.clone().addScaledVector(D, tip * 0.45), a.clone().addScaledVector(D, tip * 0.75), a.clone().addScaledVector(D, tip + 0.03)], dt);
  }

  /* ------------------------------------------- buttons and sticks ------------------------------------------- */
  /** true: this one is done here, the flat game does not get it. */
  act(a, on) {
    const g = this.g, H = g.hands, P = this.panel; if (a === 'spawn' || a === 'pause') { if (on) P.toggle(a === 'pause' ? 'settings' : null); return true; } if (P.on && P.near) { if (a === 'fire' || (a === 'grabR' && !H.R.held)) { P.press(on, a !== 'fire'); return true; } if (a === 'next' || a === 'prev') { if (on) P.page(a === 'next' ? -1 : 1); return true; } } else if (a === 'fire' && !on) P.press(false);
    if (a === 'grabR' || a === 'grabL') { const h = a === 'grabR' ? H.R : H.L; if (on) { const W = g.weapons; if (a === 'grabL' && this.armed && W.gm && W.gm.foreAt && this.S.twohand !== false && W.gm.foreAt.distanceTo(W.gm.gripAt) > 0.14 && h.p.distanceTo(W.gunRoot.localToWorld(_a.copy(W.gm.foreAt))) < 0.2) { this.two = true; this.pulse('L', 0.3, 25); return true; } H.grab(h, h === H.R && this.armed ? 0 : undefined); } else { if (h === H.L) this.two = false; H.drop(h); } return true; }
    if (a === 'grab' && H.R.held) { if (on) H.drop(H.R); return true; } if (a === 'fire') { if (H.R.held || this.bare) return true; if (g.weapons.def && g.weapons.def.melee) return true; return false; } if (a === 'aim') { const d = g.weapons.def; return !(d && (d.tool || d.alt || d.art)) || this.bare; }
    if (a === 'bare') { if (on) this.bare = !this.bare; return true; } if (a === 'next' || a === 'prev') { if (on) this.bare = false; return false; } if (a === 'view') { if (on && g.vehicles.driving) { g.vehicles.view = g.vehicles.view ? 0 : 1; this.cal = null; this.tp = g.vehicles.driving.yaw + PI; } return true; } return a === 'photo' || a === 'chat' || a === 'rp' || a === 'hide' || a === 'fail' || a === 'crew' || a === 'zoomin' || a === 'zoomout';
  }
  sticks(mx, my, x, y, dt) {
    const c = this.g.ctl, S = this.S, f = c.ctx === 'foot'; c.go(mx, my); if (!f || Math.abs(x) < Math.abs(y)) x = 0; let turned = 0; if (S.turn === 'smooth') { if (Math.abs(x) > 0.2) turned = -Math.sign(x) * (Math.abs(x) - 0.2) * 3 * dt; } else if (Math.abs(x) > 0.7) { if (!this.snap) { this.snap = true; turned = -Math.sign(x) * (S.turn === 'snap45' ? PI / 4 : PI / 6); this.blink = 0.12; } } else if (Math.abs(x) < 0.4) this.snap = false; this.yaw += turned; if (turned) { this.last = wrap(this.last + turned); this.g.player.yaw = this.last; }
    const go = f && !this.g.player.dead ? clamp(Math.hypot(mx, my) * (c.run ? 1.3 : 0.75), 0, 1) : 0, want = S.comfort === false ? 0 : Math.max(go, S.turn === 'smooth' && Math.abs(x) > 0.2 ? 0.8 : 0); this.fade += (want - this.fade) * Math.min(1, dt * 5);
  }
  pulse(side, k, ms) { if (this.S.rumble === false) return; for (const s of side ? [side] : ['R', ...(this.two ? ['L'] : [])]) { const i = this.src[s], G = i && i.gamepad, A = G && G.hapticActuators && G.hapticActuators[0]; if (A && A.pulse) try { const p = A.pulse(clamp(k, 0, 1), ms); if (p && p.catch) p.catch(() => {}); } catch { /* it has no motor */ } } }

  /* ------------------------------------------- things to read ------------------------------------------- */
  say(t, ms = 2600) { this.told = { t, until: performance.now() + ms }; }
  signs(dt) {
    const g = this.g, W = g.weapons, H = this.head, now = performance.now(), el = document.getElementById('useprompt'), pr = el && el.classList.contains('show') && !g.vehicles.driving ? el.textContent.trim() : '', k = el && pr ? el.querySelector('b') : null, tell = this.told && now < this.told.until ? this.told.t : g.player.dead && !g.blackout.on ? 'You died' : pr ? `${g.ctl.hint((k && k.textContent) || 'E')}: ${(el.querySelector('span') || el).textContent}` : ''; const s = this.sign.mesh; this.sign.text(tell); s.visible = !!tell && !this.panel.on; if (s.visible) { _a.set(0, -0.26, -1).applyQuaternion(_q.setFromAxisAngle(UP, Math.atan2(..._yaw(H.q)))).add(H.p); s.position.lerp(_a, s.was ? Math.min(1, dt * 6) : 1); s.lookAt(H.p); } s.was = s.visible;
    const w = this.wrist.mesh, L = g.hands.L, i = W.hudInfo(); w.visible = L.on && L.show && !L.armed && !g.player.dead; if (w.visible) { this.wrist.text(`${Math.ceil(g.player.health)}${this.armed && i && i.mag !== '' ? `   ${i.mag}/${i.reserve}` : ''}`, this.armed && i ? i.name : ''); /* read from whichever side of the wrist is turned to the eyes */ const k = _a.copy(H.p).sub(L.p).dot(_b.set(1, 0, 0).applyQuaternion(L.q)) > 0 ? 1 : -1; w.position.set(k * 0.046, 0, 0.115).applyQuaternion(L.q).add(L.p); _m.makeBasis(_a.set(0, 0, -1), _b.set(0, k, 0), _c.set(k, 0, 0)); w.quaternion.copy(L.q).multiply(_r.setFromRotationMatrix(_m)); }
    const u = this.veil.material.uniforms, B = g.blackout, P = g.player, hurt = g.hurtK || 0; this.blink = Math.max(0, (this.blink || 0) - dt); const full = B.on ? 1 : P.dead ? 0.55 : this.blink * 2.2; u.uV.value = Math.max(this.fade * 0.96, hurt * 0.9); u.uA.value += (full - u.uA.value) * (B.on ? 1 : Math.min(1, dt * 12)); const red = B.on ? 0 : P.dead ? 0.35 : hurt > this.fade ? 0.55 : 0; u.uC.value.setRGB(red, 0, 0); this.veil.visible = u.uV.value > 0.01 || u.uA.value > 0.01; this.veil.position.copy(H.p); this.veil.quaternion.copy(H.q);
    const b = this.beam, R = g.hands.R, on = this.panel.on && this.panel.near && R.on; b.visible = on; if (on) { const l = this.panel.dist; b.position.copy(this.aim.position); b.quaternion.copy(this.aim.quaternion); b.scale.set(1, 1, l); }
  }

  /* ------------------------------------------- the picture ------------------------------------------- */
  draw(dt = this.dt) {
    const g = this.g, R = this.h.renderer, S = this.h.scene, c = this.h.camera; g.camera = c; this.signs(dt); g.hands.frame(dt); g.snow.frame(c); g.plumes.fill(c); g.flora.fill(c); g.perf.frame(c); if (this.phone) { this.pair(S, c); return; }
    const m = this.cam; m.near = 0.05; m.far = c.far; R.xr.updateCamera(m); const X = R.xr.getCamera(); X.layers.mask = 1; for (const k of X.cameras) k.layers.mask = 1; R.clear(); R.render(S, m);
  }
  /** One picture for each eye, side by side. */
  pair(S, c) {
    const R = this.h.renderer, w = R.domElement.width / R.getPixelRatio(), h = R.domElement.height / R.getPixelRatio(), m = this.cam; m.position.copy(this.head.lp); m.quaternion.copy(this.head.lq); m.near = 0.05; m.far = c.far; m.fov = 82; m.aspect = w / h; m.updateProjectionMatrix(); this.rig.updateMatrixWorld(true); this.st.update(m); R.setScissorTest(true); let i = 0; for (const e of [this.st.cameraL, this.st.cameraR]) { R.setViewport(i * w / 2, 0, w / 2, h); R.setScissor(i * w / 2, 0, w / 2, h); R.clear(); R.render(S, e); i++; } R.setScissorTest(false); R.setViewport(0, 0, w, h);
  }
  /** While a map loads there is no world to draw: a dark room with a line of text. */
  wait(text) {
    const R = this.h.renderer; if (!this.hall) { const s = new THREE.Scene(); s.background = new THREE.Color('#000'); this.hall = { s, sign: new Sign(s, 640, 120, 0.8) }; } const H = this.hall, m = H.sign.mesh, y = Math.atan2(..._yaw(this.head.q)); H.sign.text(text); m.visible = true; m.position.set(0, 0, -1.6).applyQuaternion(_q.setFromAxisAngle(UP, y)).add(this.head.p); m.lookAt(this.head.p); this.fresh = true; if (this.phone) { this.pair(H.s, this.h.camera); return; } R.xr.updateCamera(this.cam); const X = R.xr.getCamera(); X.layers.mask = 1; for (const k of X.cameras) k.layers.mask = 1; R.clear(); R.render(H.s, this.cam);
  }
}
const css = document.createElement('style'); css.textContent = 'body.in-vr #hud, body.in-vr #touch, body.in-vr #start, body.in-vr #zoomer, body.in-vr #spawnmenu, body.in-vr #xhair, body.in-vr #ctl-cur, body.in-vr #hurt, body.in-vr #death, body.in-vr #blackout, body.in-vr #water { display: none !important; }'; document.head.append(css);
const _y = V();
/** For atan2: the heading of a turned head, also when it looks far up or down. */
function _yaw(q) { _y.set(0, 0, -1).applyQuaternion(q); if (Math.abs(_y.y) > 0.93) { const s = _y.y > 0 ? -1 : 1; _y.set(0, s, 0).applyQuaternion(q); } return [-_y.x, -_y.z]; }

/** Darkens the edge of the view, or all of it. */
function veil(scene) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uV: { value: 0 }, uA: { value: 0 }, uC: { value: new THREE.Color(0, 0, 0) } }, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 vD; uniform float uV; uniform float uA; uniform vec3 uC; void main() { float a = acos(clamp(-normalize(vD).z, -1.0, 1.0)); float e = smoothstep(0.95 - 0.42 * uV, 1.12 - 0.34 * uV, a) * step(0.01, uV); gl_FragColor = vec4(uC, max(uA, e)); }' })); m.renderOrder = 100000; m.frustumCulled = false; m.visible = false; scene.add(m); return m;
}
function laser(scene) { const g = new THREE.BoxGeometry(0.0022, 0.0022, 1); g.translate(0, 0, -0.5); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, depthTest: false, transparent: true, opacity: 0.85 })); m.renderOrder = 90010; m.frustumCulled = false; m.visible = false; scene.add(m); return m; }
