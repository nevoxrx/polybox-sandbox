// handcam.js - the player's own hands as a controller: a camera sees them, a gesture is a button, and two hands in the game do what
// they do. With the front camera they reach into the picture; with the back camera of a phone in a viewer they are where they really are.
import * as THREE from 'three';
import { read, frame as palmFrame, GestureDevice } from './gestures.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), SITE = 'nevoxrx.github.io/polybox-sandbox';
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const _a = V();

/** Steady when the hand rests, quick when it moves. */
class Calm { constructor(rest, k) { this.rest = rest; this.k = k; this.v = null; this.s = 0; } reset() { this.v = null; this.s = 0; } step(x, dt) { if (this.v === null) { this.v = x; return x; } const d = (x - this.v) / Math.max(dt, 1e-3); this.s += (Math.abs(d) - this.s) * 0.35; const c = this.rest + this.k * this.s, a = 1 - Math.exp(-6.283 * c * dt); this.v += (x - this.v) * a; return this.v; } }

class Seen {
  constructor(side) { this.side = side; this.on = false; this.r = null; this.p = V(); this.q = Q(); this.f = [new Calm(1.6, 2.4), new Calm(1.6, 2.4), new Calm(0.9, 1.2)]; this.P = Array.from({ length: 21 }, () => V()); this.u = 0; this.w = 0; this.gone = 9; this.far = 0; }
}

export class HandCam {
  constructor(game, h) {
    this.g = game; this.h = h; this.on = false; this.view = { L: new Seen('L'), R: new Seen('R') }; this.dev = new GestureDevice('cam', 'Your hands'); this.dev.pulse = () => {}; this.back = false; this.vr = false; this.ms = 0; this.n = 0; this.neutral = null; this.lx = this.ly = 0; this.box = null;
    try { this.framed = window.top !== window; } catch { this.framed = true; }
  }
  get can() { return !this.framed && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'; }
  state() { if (this.on) return this.sees ? `The camera sees ${this.sees === 2 ? 'both hands' : 'one hand'}.` : (this.back ? 'The back camera is on. Hold your hands behind the phone.' : 'The camera is on. Hold your hands up in front of it.'); return this.can ? 'Play with your bare hands behind the phone, in front of its back camera. The picture stays on this device. The first start loads about 10 MB.' : this.framed ? `The camera works in the website version: ${SITE}` : 'This browser cannot use the camera for this.'; }

  /* ------------------------------------------- on and off ------------------------------------------- */
  async start(say = () => {}) {
    if (this.on) return ''; if (!this.can) return this.state(); let S; say('Waiting for the camera'); try { S = await this.camera(); } catch (e) { return e && e.name === 'NotAllowedError' ? 'The camera is not allowed. You can allow it in the address bar of the browser.' : e && e.name === 'NotFoundError' ? 'No camera was found' : 'The camera did not start'; }
    const v = this.video = this.video || document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = S; this.S = S; try { await v.play(); } catch { /* it starts with the first picture */ }
    if (!this.W) { const why = await this.load(say); if (why) { this.quiet(); console.warn('hands', why); return 'The hand tracking did not load. Check the connection and try again.'; } } this.on = true; this.busy = false; this.seenT = -1; this.neutral = null; this.show(); this.g.ctl.dev.set('cam', this.dev); if (!this.g.vr.on) this.g.hands.bare = true; this.loop(); console.log(`Hand tracking started (${this.how})`); return '';
  }
  /** The back camera, unless the player chose the front one. A computer has one camera only, and that one looks at the player. */
  async camera() {
    const back = this.vr || this.g.ctl.S.handBack !== false, S = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: { ideal: back ? 'environment' : 'user' } } }), t = S.getVideoTracks()[0], q = (t && t.getSettings && t.getSettings().facingMode) || ''; this.back = q ? q === 'environment' : back && (this.vr || !!this.g.isMobile); return S;
  }
  load(say) {
    return new Promise((ok) => { let W; try { W = new Worker(new URL('./handworker.js', import.meta.url), { type: 'module' }); } catch (e) { ok(String(e && e.message)); return; } const end = (why) => { if (why) { W.terminate(); this.W = null; } ok(why); }; W.onerror = (e) => { end(e.message || 'worker'); }; W.onmessage = (e) => { const d = e.data; if (d.say) say(d.say); else if (d.ready) { this.W = W; this.how = d.ready; end(''); } else if (d.fail) end(d.fail); else if (d.H) this.found(d); }; W.postMessage({ start: new URL('./mediapipe/', import.meta.url).href }); });
  }
  quiet() { if (this.S) for (const t of this.S.getTracks()) t.stop(); this.S = null; if (this.video) this.video.srcObject = null; }
  stop() { if (!this.on) return; this.on = false; this.quiet(); if (this.W) { this.W.terminate(); this.W = null; } const g = this.g; g.ctl.letGo(); g.ctl.dev.delete('cam'); for (const s of ['L', 'R']) { this.view[s].on = false; this.view[s].r = null; this.dev.H[s].name = ''; } if (!g.vr.on) { g.hands.off(); g.hands.bare = false; } if (this.box) this.box.hidden = true; }
  /** A phone in a viewer always looks through its back camera. */
  async turn(vr) { if (this.vr === vr) return; this.vr = vr; await this.swap(); }
  /** Another camera: after going in or out of the viewer, or when the player picks one. */
  async swap() { if (!this.on) return; const back = this.vr || this.g.ctl.S.handBack !== false; if (back === this.back) return; this.quiet(); this.neutral = null; for (const s of ['L', 'R']) { this.view[s].on = false; this.view[s].r = null; } try { this.S = await this.camera(); this.video.srcObject = this.S; await this.video.play(); } catch (e) { console.warn('camera', e && e.message); this.stop(); } }
  /** Sends the newest camera picture on, one at a time. */
  loop() {
    if (!this.on) return; const v = this.video, go = () => this.loop(); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(go); else setTimeout(go, 30); if (this.busy || v.readyState < 2 || !v.videoWidth || document.hidden) return; this.busy = true;
    const w = 480, h = Math.round(w * v.videoHeight / v.videoWidth); createImageBitmap(v, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' }).then((b) => { if (!this.on) { b.close(); this.busy = false; return; } this.W.postMessage({ pic: b, t: performance.now() }, [b]); }, () => { this.busy = false; });
  }

  /* ------------------------------------------- what was seen ------------------------------------------- */
  found(d) {
    this.busy = false; if (!this.on) return; this.ms += (d.ms - this.ms) * 0.1; this.n++; const dt = clamp((d.t - (this.last || d.t - 33)) / 1000, 0.008, 0.2); this.last = d.t; const H = d.H.slice().sort((a, b) => b.sure - a.sure).slice(0, 2), wx = (h) => h.a[0];
    // two hands of the same name: the one further to the player's right is the right one
    if (H.length === 2 && H[0].side === H[1].side) { const right = (wx(H[0]) < wx(H[1])) !== this.back ? 0 : 1; H[right].side = 'R'; H[1 - right].side = 'L'; }
    const now = { L: null, R: null }; for (const h of H) now[h.side] = h; for (const s of ['L', 'R']) this.see(this.view[s], now[s], d.w / d.h, dt); this.sees = (now.L ? 1 : 0) + (now.R ? 1 : 0); this.H = H; this.paint(d.w, d.h);
  }
  see(o, h, wide, dt) {
    if (!h) { o.gone += dt; if (o.gone > 0.25) { o.on = false; o.r = null; for (const f of o.f) f.reset(); } return; } const fresh = !o.on; o.gone = 0; o.on = true; const sx = this.back ? 1 : -1, sz = this.back ? -1 : 1, P = o.P; for (let i = 0; i < 21; i++) P[i].set(h.b[i * 3] * sx, -h.b[i * 3 + 1], h.b[i * 3 + 2] * sz);
    // how far away: as much as the hand is smaller in the picture than it really is
    let cx = 0, cy = 0, wx = 0, wy = 0; for (let i = 0; i < 21; i++) { cx += h.a[i * 3] * wide / 21; cy += h.a[i * 3 + 1] / 21; wx += h.b[i * 3] / 21; wy += h.b[i * 3 + 1] / 21; } let a = 0, b = 0; for (let i = 0; i < 21; i++) { a += Math.hypot(h.a[i * 3] * wide - cx, h.a[i * 3 + 1] - cy); b += Math.hypot(h.b[i * 3] - wx, h.b[i * 3 + 1] - wy); } const deep = clamp((this.back ? 0.95 : 1.12) * b / Math.max(1e-4, a), 0.12, 1.6);
    const r = read(P), q = Q(), p = V(); palmFrame(P, p, q); const off = p.clone(), X = (cx - wide / 2) * sx, Y = 0.5 - cy, x = o.f[0].step(X, dt), y = o.f[1].step(Y, dt), z = o.f[2].step(deep, dt); o.u = clamp(x / (wide / 2), -1.1, 1.1); o.w = clamp(y * 2, -1.1, 1.1);
    if (this.vr) o.p.set(x * z / 0.95, y * z / 0.95, -z).addScaledVector(off, 0.5); else if (this.back) { /* on the flat screen the hand is where it is seen behind the phone; further away is further out */ o.far = fresh ? z - 0.04 : Math.min(z, o.far + dt * 0.03); o.p.set(o.u * 0.40, o.w * 0.26 - 0.04, -clamp(0.36 + (z - o.far) * 1.1, 0.3, 0.72)); } else { o.far = fresh ? z + 0.04 : Math.max(z, o.far - dt * 0.03); o.p.set(o.u * 0.40, o.w * 0.26 - 0.04, -clamp(0.36 + (o.far - z) * 1.1, 0.3, 0.72)); }
    if (fresh) o.q.copy(q); else o.q.slerp(q, clamp(2 * Math.acos(Math.min(1, Math.abs(o.q.dot(q)))) * 1.6 + 0.12, 0, 0.8)); if (o.r) for (let i = 0; i < 5; i++) r.bend[i] = o.r.bend[i] + (r.bend[i] - o.r.bend[i]) * 0.55; o.r = r;
  }

  /* ------------------------------------------- every picture of the game ------------------------------------------- */
  /** Before the controls: gestures become buttons. */
  frame(dt) {
    if (!this.on) return; const g = this.g, c = g.ctl, D = this.dev, m = this.h.getMode(); for (const s of ['R', 'L']) { const o = this.view[s]; D.hand(s, o.on ? o.r : null, _a.copy(o.p), dt); } D.frame(c, dt); if (this.sees) { c.wake(D); } if (g.vr.on) return;
    if (m === 'play' && !g.player.dead) { this.look(dt); g.hands.front(dt, this.view, g.camera.quaternion); } else { this.neutral = null; if (g.hands.R.on || g.hands.L.on) g.hands.off(); if (m === 'menu' || m === 'paused' || m === 'main') this.point(c); }
  }
  /** With a weapon the view follows the right hand. With empty hands it stands still, so things can be reached, and turns only near the edge. */
  look(dt) {
    const o = this.view.R, g = this.g; if (!o.on) { this.neutral = null; return; } const aim = !g.hands.bare && !g.hands.R.held, k = g.ctl.S.handLook ?? 1; if (this.neutral && this.neutral.aim !== aim) this.neutral = null; const N = this.neutral || (this.neutral = { aim, x: aim ? clamp(o.u, -0.45, 0.45) : 0, y: aim ? clamp(o.w, -0.45, 0.45) : 0, px: o.u, py: o.w }), dx = o.u - N.px, dy = o.w - N.py; N.px = o.u; N.py = o.w;
    const edge = (e, a) => (Math.abs(e) > a ? Math.sign(e) * Math.min(1, (Math.abs(e) - a) / 0.35) ** 1.4 : 0), ex = edge(o.u - N.x, aim ? 0.28 : 0.5), ey = edge(o.w - N.y, aim ? 0.4 : 0.6), P = g.player.pitch; let yaw = ex * 2.4 * dt * k, pit = (ey > 0 ? P < 0.7 : P > -0.8) ? ey * 1.1 * dt * k : 0; if (aim) { yaw += dx * 0.7 * k; pit += dy * 0.42 * k; }
    this.lx += (yaw - this.lx) * Math.min(1, dt * 26); this.ly += (pit - this.ly) * Math.min(1, dt * 26); if (Math.abs(this.lx) + Math.abs(this.ly) > 1e-5) { const s = 0.0022 * Math.max(0.2, g.settings.sens); this.h.turnView(this.lx / s, -this.ly / s); }
  }
  /** In menus the right hand moves the cursor. */
  point(c) { const o = this.view.R; if (o.on) c.spot(clamp(0.5 + (o.u - 0.1) * 0.85, 0, 1), clamp(0.5 - o.w * 0.85, 0, 1), o.r.pinch > 0.35); }

  /* ------------------------------------------- the small picture ------------------------------------------- */
  show() {
    if (!this.box) { const s = document.createElement('style'); s.textContent = '#handcam { position: fixed; left: max(12px, env(safe-area-inset-left)); top: 12px; z-index: 9; width: clamp(112px, 15vw, 190px); border: 2px solid #fff; border-radius: 14px; overflow: hidden; background: #000; pointer-events: none; } body.mobile #handcam { left: 41%; top: auto; bottom: 6px; transform: translateX(-50%); width: min(112px, 28vh); } #handcam[hidden], body.in-vr #handcam, body.no-ui.playing #handcam { display: none; } #handcam canvas { display: block; width: 100%; } #handcam p { margin: 0; padding: 3px 8px 4px; color: #fff; font: 700 11px/1.25 var(--font, system-ui); text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }'; document.head.append(s); const b = this.box = document.createElement('div'); b.id = 'handcam'; b.innerHTML = '<canvas width="240" height="180"></canvas><p></p>'; document.body.append(b); this.cx = b.firstChild.getContext('2d'); this.tx = b.lastChild; } this.box.hidden = this.g.ctl.S.handView === false;
  }
  paint(w, h) {
    const b = this.box; if (!b) return; const off = this.g.ctl.S.handView === false; if (b.hidden !== off) b.hidden = off; if (off) return; const c = this.cx, W = c.canvas.width, T = Math.round(W * h / w); if (c.canvas.height !== T) c.canvas.height = T; c.save(); if (!this.back) { c.translate(W, 0); c.scale(-1, 1); } c.drawImage(this.video, 0, 0, W, T); c.lineCap = 'round'; for (const q of this.H || []) { const X = (i) => q.a[i * 3] * W, Y = (i) => q.a[i * 3 + 1] * T; for (const [k, col] of [[7, '#000'], [3.4, '#fff']]) { c.lineWidth = k; c.strokeStyle = col; c.beginPath(); for (const [i, j] of BONES) { c.moveTo(X(i), Y(i)); c.lineTo(X(j), Y(j)); } c.stroke(); } c.fillStyle = '#FF0018'; for (const i of [4, 8, 12, 16, 20]) { c.beginPath(); c.arc(X(i), Y(i), 4, 0, 7); c.fill(); } } c.restore();
    const L = this.dev.H, say = ['L', 'R'].map((s) => { const n = this.view[s].on && L[s].name; return n ? this.g.ctl.says('hands', `${s}:${n}`) : ''; }).filter(Boolean).join(' · '), t = say || (this.sees ? 'Ready' : 'Show your hands'); if (t !== this.told) { this.told = t; this.tx.textContent = t; }
  }
}
