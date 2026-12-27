/**
 * Sitting in front of a screen: two taps (or E) on a monitor and the view glides up to it until it fills the picture. From
 * there on the screen is drawn at the full sharpness of the phone or the PC, and fingers, mouse and keys belong to it.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), _a = V(), _b = V(), _c = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Quaternion(), real = () => performance.now() / 1000;

export class Desk {
  constructor(game) {
    this.g = game; this.dev = null; this.t = 0; const el = this.el = document.getElementById('desk'), cv = this.cv = document.getElementById('desk-cv'); this.ctx = cv.getContext('2d', { alpha: false }); this.tapT = -9; if (!el) return;
    const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }, go = (e) => { e.preventDefault(); e.stopPropagation(); };
    cv.addEventListener('pointerdown', (e) => { go(e); if (!this.live) return; game.audio.init(); try { cv.setPointerCapture(e.pointerId); } catch { /* an old browser */ } if (this.id !== undefined && this.id !== null && this.id !== e.pointerId) return; this.id = e.pointerId; const os = this.os, [u, v] = at(e); if (os) { os.touch = e.pointerType === 'touch' || (e.pointerType === 'pen' && game.isMobile); os.down(u * os.W, v * os.H, e.button === 2); this.poke(); } else this.hand = [u, v, real()]; });
    cv.addEventListener('pointermove', (e) => { if (!this.live) return; go(e); const os = this.os, [u, v] = at(e); if (this.id !== undefined && this.id !== null && this.id !== e.pointerId) return; if (os) { os.move(u * os.W, v * os.H); cv.style.cursor = os.cursor; if (os.press) this.poke(true); } });
    const up = (e, off) => { if (this.id !== e.pointerId) return; this.id = null; if (!this.live) return; go(e); const os = this.os, [u, v] = at(e); if (os) { if (off) os.leave(); else os.up(u * os.W, v * os.H); this.poke(); } else if (!off && this.hand) this.tap(u, v); this.hand = null; };
    cv.addEventListener('pointerup', (e) => up(e, false)); cv.addEventListener('pointercancel', (e) => up(e, true)); cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && this.os && !this.os.press) this.os.leave(); }); cv.addEventListener('contextmenu', go); cv.addEventListener('wheel', (e) => { go(e); const os = this.os, [u, v] = at(e); if (os) os.wheel(u * os.W, v * os.H, e.deltaMode === 1 ? e.deltaY * 28 : e.deltaY); }, { passive: false }); for (const t of ['touchstart', 'touchmove', 'touchend']) el.addEventListener(t, (e) => { e.stopPropagation(); if (e.cancelable && e.target === cv) e.preventDefault(); }, { passive: false }); for (const t of ['pointerdown', 'mousedown', 'click']) el.addEventListener(t, (e) => e.stopPropagation());
    document.getElementById('desk-out').addEventListener('click', (e) => { e.stopPropagation(); this.leave(); });
    // sounds and films can be dropped right onto the screen
    el.addEventListener('dragover', (e) => { e.preventDefault(); }); el.addEventListener('drop', (e) => { e.preventDefault(); const os = this.os, f = e.dataTransfer && e.dataTransfer.files; if (!os || !f || !f.length) return; const r = game.disk.add([...f]); if (r.n) { os.note(r.n === 1 ? 'File added' : `${r.n} files added`, 'You find them in Music and Videos'); os.open('board'); } for (const b of r.bad.slice(0, 2)) os.note('Not added', b); });
    addEventListener('keydown', (e) => { if (!this.live) return; this.key(e); }, true); addEventListener('keyup', (e) => { if (!this.live) return; e.stopPropagation(); if (this.os) this.os.keyup(e); if (e.code === 'KeyO' && this.vk) { this.vk = false; game.voicechat.up(); } }, true); addEventListener('paste', (e) => { if (!this.live || !this.os || !this.os.focus) return; e.preventDefault(); this.os.paste((e.clipboardData && e.clipboardData.getData('text')) || ''); this.poke(); });
  }
  get on() { return !!this.dev; }
  /** The screen is in front of the player and listens. */
  get live() { return !!this.dev && this.t > 0.6 && !this.off; }
  get os() { const d = this.dev; return d && d.os12 ? d.os12() : null; }
  /** Whether a device has a screen one can sit down at. */
  can(d) { return !!(d && d.scr && d.box0 !== undefined ? false : d && d.scr && !d.dead && !d.gone && d.panel && d.panel()); }
  key(e) {
    const os = this.os; if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); if (os && !e.repeat && os.key({ key: 'Escape' })) { this.poke(); return; } this.leave(); return; } if (/^F\d+$/.test(e.key) || (e.ctrlKey && /^[rlRL]$/.test(e.key))) return; e.stopPropagation(); if (!os) { if (e.code === 'KeyE' || e.code === 'KeyQ') this.leave(); else if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) this.dev.use(); e.preventDefault(); return; }
    if (e.code === 'KeyO' && !os.focus && !e.ctrlKey && !e.repeat) { this.vk = true; this.g.voicechat.down(); return; } const r = os.key(e); if (r === 'paste') return; if (r || e.key === ' ' || e.key === 'Tab' || /^Arrow/.test(e.key)) e.preventDefault(); this.poke(true);
  }
  /** This player changed something on the computer: the others see it a moment later. */
  poke(soft) { const os = this.os; if (!os) return; os.mine = true; os.owner = null; if (os.onChange) os.onChange(soft); }
  /** A tap on something simpler than a computer: a television, a console, the old desktop. */
  tap(u, v) { const d = this.dev, x = d.xp && !d.src && d.on ? d.xp : null; if (x && x.tap && !(d.host && d.host.on && (d.host.boot < 2.2 || d.host.playing))) x.tap(clamp((u - 0.014) / 0.972, 0, 1), clamp((v - 0.019) / 0.962, 0, 1), d); else { d.use(); if (d.prop.nid) this.g.net.used({ dev: d, l: V() }); } }

  /* ------------------------------------------------ in and out ------------------------------------------------ */
  open(d) {
    const g = this.g; if (this.dev || !this.can(d)) return false; g.audio.init(); g.pcs.power(d, true); const pc = d.tower && d.smart ? d.tower() : null; if (pc) g.pcs.power(pc, true); if (g.zoom) g.zoom.set(1); this.off = false; this.dev = d; this.t = 0; this.id = null; this.drew = this.drew || 0; this.op = -1; this.at = ''; this.from = { p: g.camera.position.clone(), q: g.camera.quaternion.clone(), f: g.camera.fov }; g.setMode('desk'); document.body.classList.add('at-desk'); const os = this.os; if (os) { os.user = (g.net.on && g.net.myName) || os.user || 'Player'; os.touch = g.isMobile; os.wake(1); } this.el.classList.add('show'); this.cv.style.opacity = 0; document.getElementById('desk-hint').textContent = g.isMobile ? '' : 'Esc'; this.poke(); return true;
  }
  leave(now) { if (!this.dev || this.off) return; const os = this.os; if (os) { os.leave(); os.focus = null; } if (this.vk) { this.vk = false; this.g.voicechat.up(); } this.off = true; this.t = Math.min(this.t, 0.45); this.cv.style.opacity = 0; if (now) this.done(); }
  done() { const d = this.dev; this.dev = null; this.off = false; this.el.classList.remove('show'); document.body.classList.remove('at-desk'); const os = d && d.os12 && d.os12(); if (os) os.wake(0.5); const g = this.g; g.camera.fov = g.settings.fov; g.camera.updateProjectionMatrix(); if (g.getMode() === 'desk') g.setMode('play'); }
  /** Two quick taps on the same screen. Called by the touch and mouse handlers of the game. */
  second() { const t = real(), was = this.tapT; this.tapT = t; if (t - was > 0.42) return false; this.tapT = -9; const d = this.aimed(); return d ? this.open(d) : false; }
  aimed() { const g = this.g; if (g.getMode() !== 'play' || g.player.dead || g.vehicles.driving || g.friends.cuffed || (g.tools && g.tools.held)) return null; const c = g.tools.cast(4.2); if (!c.hit || !c.info || c.info.type !== 'prop') return null; const d = c.info.prop.dev; if (!this.can(d)) return null; const [w, h] = this.face(d, c.point); return w >= -0.12 && w <= 1.12 && h >= -0.15 && h <= 1.15 ? d : null; }
  face(d, p) { const P = d.panel(), g = d.prop.group; _a.copy(p).sub(g.position).applyQuaternion(_q.copy(g.quaternion).invert()).sub(P.c); return [_a.dot(P.x) / P.w + 0.5, 0.5 - _a.dot(P.y) / P.h]; }

  /* ------------------------------------------------ every frame ------------------------------------------------ */
  /** Put the camera in front of the glass. Runs after everything else has moved. */
  frame(dt) {
    const d = this.dev, g = this.g; if (!d) return; if (!this.off && (d.dead || d.gone || !g.devices.list.includes(d) || g.player.dead || g.getMode() !== 'desk' || (d.lid && d.lid.shut))) { this.leave(); if (g.getMode() !== 'desk' || !g.devices.list.includes(d)) { this.done(); return; } } this.t = clamp(this.t + (this.off ? -dt : dt) / 0.42 * 0.7, 0, 1); if (this.off && this.t <= 0) { this.done(); return; }
    const P = d.panel(), G = d.prop.group, cam = g.camera, asp = innerWidth / innerHeight, k = ((t) => t * t * (3 - 2 * t))(clamp(this.t / 0.7, 0, 1)), fov = 38, fit = g.isMobile ? 1 : 0.94, tn = Math.tan(fov / 2 * Math.PI / 180), dist = Math.max(P.h / 2 / fit / tn, P.w / 2 / (asp > 1 ? 1 - 116 / innerWidth : 1) / (tn * asp)); const n = _a.copy(P.n).applyQuaternion(G.quaternion), y = _b.copy(P.y).applyQuaternion(G.quaternion), c = _c.copy(P.c).applyQuaternion(G.quaternion).add(G.position); _m.makeBasis(V().crossVectors(y, n), y.clone(), n.clone()); _s.setFromRotationMatrix(_m); const to = c.clone().addScaledVector(n, dist); cam.position.lerpVectors(this.from.p, to, k); cam.quaternion.slerpQuaternions(this.from.q, _s, k); cam.fov = THREE.MathUtils.lerp(this.from.f, fov, k); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // the sharp copy lies exactly on top of the glass
    const put = (sx, sy) => { const v = V().copy(P.c).addScaledVector(P.x, sx * P.w / 2).addScaledVector(P.y, sy * P.h / 2).applyQuaternion(G.quaternion).add(G.position).project(cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, a = put(-1, 1), b = put(1, -1), st = this.cv.style; const L = Math.round(a[0]), T = Math.round(a[1]), W = Math.round(b[0] - a[0]), H = Math.round(b[1] - a[1]); if (!(W > 20 && H > 20)) return; const key = `${L}|${T}|${W}|${H}`; if (key !== this.at) { this.at = key; st.left = L + 'px'; st.top = T + 'px'; st.width = W + 'px'; st.height = H + 'px'; } const op = this.t > 0.66 && !this.off ? 1 : 0; if (this.op !== op) { this.op = op; st.opacity = op; }
    this.cover = this.live && W >= innerWidth - 4 && H >= innerHeight - 4; if (this.t > 0.55) this.draw(d, W, H, dt);
  }
  draw(d, W, H, dt) {
    const g = this.g, pr = Math.min(devicePixelRatio || 1, g.isMobile ? 2 : 2), w = Math.max(64, Math.round(W * pr)), h = Math.max(36, Math.round(H * pr)), c = this.cv, x = this.ctx, os = this.os; let all = false; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; all = true; }
    if (os) { const lh = clamp(Math.round(H / (g.isMobile ? 1 : 1.12)), 290, 780); if (os.lh !== lh) { os.lh = lh; all = true; } this.ft = (this.ft || 0) - dt; const slow = g.perf.shed ? 0.03 : 0; if ((os.busy && this.ft <= slow * -0) || all || d.scr.hurt !== this.hurt) { this.ft = os.press ? 0 : 0.012; os.paint(x, w, h, lh); this.drew = (this.drew || 0) + 1; all = true; } } else { this.ft = (this.ft || 0) - dt; if (this.ft <= 0 || all) { this.ft = 1 / 20; d.glass(x, w, h); all = true; } } if (all) this.hurt = d.scr.hurt; if (all && d.scr.hurt) x.drawImage(d.scr.ink, 0, 0, w, h); if (all && d.dim) { x.fillStyle = 'rgba(0,0,0,.72)'; x.fillRect(0, 0, w, h); }
  }
}
