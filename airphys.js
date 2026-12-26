// airphys.js - the air itself and what it does to an aircraft: wind that gusts and thins out with height, trailing vortices of
// heavy aircraft, fuel that is burnt or leaks away, the sound barrier, and what all that does to the pilot. Also the camera
// that stands still beside a breaking aircraft.
import * as THREE from 'three';
import { Craft } from './aircore.js';
import './airfly.js'; import './aircab.js'; import './airsnd.js'; import './airarm.js'; // these must have added their parts first
import { V, near, smooth } from './cars.js';
import { rand, clamp } from './map.js';

const hyp = Math.hypot, G = 9.81, _a = V(), _b = V(), _c = V(), mix = (o, d) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d));
export const WINDS = [['Calm', 0], ['Light breeze', 2.6], ['Fresh', 7], ['Strong', 12.5], ['Storm', 21]];

/* ------------------------------------------------ wind ------------------------------------------------ */
export class Air {
  constructor(g) { this.g = g; this.t = 0; this.dir = 0.9; this.wakes = []; this.trails = new Map(); this.cT = 0; this.out = [0, 0, 0]; }
  get level() { return clamp(this.g.settings.wind ?? 1, 0, 4) | 0; }
  get speed() { return WINDS[this.level][1]; }
  /** The wind at a place: slower near the ground, in gusts that travel with it. Written into an array. */
  at(x, y, z, o = this.out) {
    const U = this.speed; if (!U) { o[0] = o[1] = o[2] = 0; return o; } const T = this.g.map.ground, h = Math.max(0.5, y - (T ? T(x, z) : 0)), t = this.t, s = clamp((h / 10) ** 0.16, 0.45, 1.9), a = this.dir + Math.sin(t * 0.021) * 0.35, dx = Math.sin(a), dz = Math.cos(a), u = (x * dx + z * dz) - U * t, v = x * dz - z * dx;
    const gu = Math.sin(u * 0.021 + Math.sin(v * 0.013) * 1.3) * 0.5 + Math.sin(u * 0.057 + v * 0.031 + 1.7) * 0.32 + Math.sin(u * 0.13 - v * 0.09 + 4.1) * 0.18, gv = Math.sin(v * 0.038 + u * 0.027 + 2.2) * 0.6 + Math.sin(u * 0.081 + 0.4) * 0.4, k = 0.34 * (h > 250 ? Math.max(0.3, 250 / h) : 1);
    const m = U * s * (1 + k * gu), c = U * s * k * 0.6 * gv; o[0] = dx * m + dz * c; o[1] = 0; o[2] = dz * m - dx * c; return o;
  }
  /** Air going up and down: rough air near the ground, warm air rising over land, and the wake of whoever flew here before. */
  lift(x, y, z) {
    const U = this.speed, t = this.t, T = this.g.map.ground, h = y - (T ? T(x, z) : 0); let w = 0; if (U) { const k = h > 300 ? Math.max(0.35, 300 / h) : smooth(0, 40, h); w = U * 0.13 * k * (Math.sin(x * 0.033 + t * 0.6) * 0.5 + Math.sin(z * 0.041 - t * 0.45 + 1.3) * 0.5 + Math.sin((x - z) * 0.093 + y * 0.05 + t) * 0.35); const th = Math.sin(x * 0.0052 + 1.1) * Math.sin(z * 0.0047 + 0.3); if (th > 0.35 && h > 60 && h < 1600) w += (th - 0.35) * 3.4 * smooth(60, 300, h) * (1 - smooth(1100, 1600, h)); }
    for (const q of this.wakes) { const dx = x - q.x, dz = z - q.z, al = dx * q.fx + dz * q.fz; if (al > 34 || al < -34) continue; const age = t - q.t, yy = y - (q.y - Math.min(60, age * 1.6)), lat = dx * q.fz - dz * q.fx; if (Math.abs(lat) > q.b * 2 || Math.abs(yy) > q.b) continue; const c = q.g * Math.exp(-age / 34), r0 = q.b * 0.09, f = (d) => { const r2 = d * d + yy * yy; return c * d / (6.283 * (r2 + r0 * r0)); }; w += clamp(f(lat - q.b * 0.39) - f(lat + q.b * 0.39), -11, 11) * (1 - Math.abs(al) / 34) * 0.7; }
    return w;
  }
  tick(dt) {
    this.t += dt; const g = this.g, L = g.vehicles.cars.list; this.wakes = this.wakes.filter((w) => this.t - w.t < 75); this.cT -= dt;
    if (this.cT < 0) { this.cT = 0.45; for (const c of L) { if (!c.isAir || c.isPiece || c.full < 12000 || c.hover) continue; const p = c.prop.group.position, was = c.wkP; c.wkP = p.clone(); if (!was) continue; const d = _a.copy(p).sub(was), v = hyp(d.x, d.z) / 0.45; if (v < 38 || (c.onG && !c.rail) || (g.map.ground && p.y - g.map.ground(p.x, p.z) < 3)) continue; const q = hyp(d.x, d.z) || 1; if (this.wakes.length < 420) this.wakes.push({ x: p.x, y: p.y + 2, z: p.z, fx: d.x / q, fz: d.z / q, b: c.b || c.S.W, g: Math.min(620, c.full * G / (1.2 * v * (c.b || c.S.W) * 0.79)), t: this.t, by: c }); } }
    for (const [k, r] of this.trails) if (!r.tick(dt)) { r.dispose(); this.trails.delete(k); }
    const S = g.airport && g.map.id === 'airport' && g.airport.socks; if (S) for (const s of S) { const w = this.at(s.position.x, s.position.y, s.position.z), v = hyp(w[0], w[2]); s.rotation.set(0, Math.atan2(w[0], w[2]) + Math.PI / 2 + Math.sin(this.t * 5 + s.position.x) * 0.03 * Math.min(1, v / 4), -0.25 - 1.32 * Math.min(1, v / 9) + Math.sin(this.t * 7.3 + s.position.z) * 0.05, 'YXZ'); }
  }
  /** A white ribbon behind a wing tip or an engine. */
  trail(key, o) { let r = this.trails.get(key); if (!r) { if (this.trails.size > (this.g.isMobile ? 8 : 16)) return; this.trails.set(key, r = new Ribbon(this.g, o)); } return r; }
  clear() { this.wakes.length = 0; for (const r of this.trails.values()) r.dispose(); this.trails.clear(); }
}

class Ribbon {
  constructor(g, { n = 40, life = 1.2, w0 = 0.1, w1 = 0.6, a = 0.5, step = 1.5 } = {}) {
    Object.assign(this, { g, n, life, w0, w1, a, step }); this.P = []; this.pos = new Float32Array(n * 6); this.col = new Float32Array(n * 8).fill(1); const G3 = this.geo = new THREE.BufferGeometry(), I = []; for (let i = 0; i < n - 1; i++) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } G3.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); G3.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); G3.setIndex(I); G3.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(G3, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: true })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.raycast = () => {}; g.scene.add(this.mesh); this.k = 0;
  }
  feed(p, k) { this.k = k; this.fed = true; const L = this.P[this.P.length - 1]; if (k < 0.02) { if (L && !L.cut) this.P.push({ x: p.x, y: p.y, z: p.z, t: 0, k: 0, cut: true }); return; } if (!L || hyp(L.x - p.x, L.y - p.y, L.z - p.z) > this.step) this.P.push({ x: p.x, y: p.y, z: p.z, t: 0, k }); this.tip = p; if (this.P.length > this.n - 1) this.P.shift(); }
  tick(dt) {
    for (const q of this.P) { q.t += dt; } while (this.P.length && this.P[0].t > this.life) this.P.shift(); if (!this.fed && !this.P.length) return false; const cam = this.g.camera.position, L = this.tip && this.fed && this.k > 0.02 ? [...this.P, { ...this.tip, x: this.tip.x, y: this.tip.y, z: this.tip.z, t: 0, k: this.k }] : this.P, m = L.length; this.fed = false;
    for (let i = 0; i < m; i++) { const q = L[i], n = L[Math.min(m - 1, i + 1)], b = L[Math.max(0, i - 1)]; _a.set(n.x - b.x, n.y - b.y, n.z - b.z); _b.set(cam.x - q.x, cam.y - q.y, cam.z - q.z); _c.crossVectors(_a, _b).normalize(); const f = q.t / this.life, w = this.w0 + (this.w1 - this.w0) * Math.sqrt(f), al = this.a * q.k * (1 - f) * Math.min(1, i / 3), j = i * 6; this.pos[j] = q.x + _c.x * w; this.pos[j + 1] = q.y + _c.y * w; this.pos[j + 2] = q.z + _c.z * w; this.pos[j + 3] = q.x - _c.x * w; this.pos[j + 4] = q.y - _c.y * w; this.pos[j + 5] = q.z - _c.z * w; this.col[i * 8 + 3] = this.col[i * 8 + 7] = al; }
    this.geo.setDrawRange(0, Math.max(0, m - 1) * 6); this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true; return true;
  }
  dispose() { this.g.scene.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
}

/* ------------------------------------------------ the aircraft in it ------------------------------------------------ */
const P0 = Craft.prototype, was = { fly: P0.fly, rotors: P0.rotors, camera: P0.camera, follow2: P0.follow2, tear: P0.tear, works: P0.works, frame: P0.frame, start: P0.start, feel: P0.feel, loads: P0.loads, yield: P0.yield, collapse: P0.collapse };
/** While the physics gun has hold of it, and until it has come clear of whatever it was pressed against, an aircraft is one stiff piece. */
Object.defineProperty(P0, 'rigid', { configurable: true, get() { const t = this.g.simTime; if (this.prop.held) { this.heldT = t; return true; } return this.heldT !== undefined && t - this.heldT < 0.7 && t >= this.heldT && this.rows.some((r) => r.pen > 0.012); } });
let cone = null; const coneMat = () => (cone ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 u; varying float r; void main() { u = uv; vec4 m = modelViewMatrix * vec4(position, 1.0); r = abs(dot(normalize(normalMatrix * normal), normalize(-m.xyz))); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec2 u; varying float r; uniform float k; void main() { float a = smoothstep(0.0, 0.75, u.y) * (1.0 - smoothstep(0.86, 1.0, u.y)); gl_FragColor = vec4(vec3(0.95), a * k * (0.25 + 0.75 * (1.0 - r)) * 0.75); }' }));

/** The flame of an afterburner: a hot disc in the nozzle, a pale core with shock diamonds, and a soft orange sheath around it. One unit long. */
let jetG = null, jetM = null; const jetFlame = () => {
  if (jetG) return; const pts = [[0, 0.015], [0.5, 0.01], [0.84, 0], [0.92, 0.10], [0.86, 0.26], [0.70, 0.5], [0.46, 0.76], [0.16, 1]], core = [[0.46, 0.005], [0.52, 0.10], [0.44, 0.35], [0.28, 0.62], [0.04, 0.86]], P = [], N = [], T = [], I = []; let n = 0; [pts, core].forEach((L, q) => { const g = new THREE.LatheGeometry(L.map(([r, t]) => new THREE.Vector2(Math.max(1e-3, r), t)), 20), a = g.attributes; for (let i = 0; i < a.position.count; i++) { P.push(a.position.getX(i), a.position.getZ(i), -a.position.getY(i)); N.push(a.normal.getX(i), a.normal.getZ(i), -a.normal.getY(i)); T.push(a.position.getY(i), q); } for (const i of g.index.array) I.push(i + n); n += a.position.count; g.dispose(); });
  jetG = new THREE.BufferGeometry(); jetG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); jetG.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); jetG.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); jetG.setIndex(I); jetG.computeBoundingSphere();
  jetM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { k: { value: 0 }, t: { value: 0 } }, vertexShader: 'varying vec2 u; varying float r; void main() { u = uv; vec4 m = modelViewMatrix * vec4(position, 1.0); r = abs(dot(normalize(normalMatrix * normal), normalize(-m.xyz))); gl_Position = projectionMatrix * m; }', fragmentShader: `varying vec2 u; varying float r; uniform float k, t; void main() { float x = u.x, f = 0.9 + 0.1 * sin(t * 61.0 + x * 23.0) * sin(t * 37.0 - x * 11.0); vec3 c; float a;
    if (u.y > 0.5) { float d = pow(abs(cos(3.14159 * (x * 6.2 + 0.1))), 5.0) * (1.0 - x); a = (1.0 - smoothstep(0.25, 0.86, x)) * (0.25 + 0.75 * r) * (0.16 + 0.85 * d); c = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.78, 0.5), smoothstep(0.1, 0.7, x)); }
    else { a = x < 0.02 ? 0.62 : pow(1.0 - x, 1.6) * pow(r, 1.4) * 0.5; c = x < 0.02 ? vec3(1.0, 0.82, 0.62) : mix(vec3(0.55, 0.6, 1.0), vec3(1.0, 0.42, 0.12), smoothstep(0.02, 0.4, x)); }
    a *= k * f; gl_FragColor = vec4(c * a * 1.25, a * 0.45); }` });
};

mix(P0, {
  /** Afterburners light up one after the other and go out as soon as the throttle comes back. */
  burners(dt) {
    if (this.abE === undefined) this.abE = this.eng ? this.eng.filter((e) => e.ab && e.ex) : []; for (const e of this.abE) { const on = this.ab && this.on && e.fire && this.works(e); e.abK = near(e.abK || 0, on ? 1 : 0, dt * (on ? 2.6 : 5)); if (e.abK < 0.01) { if (e.jet) e.jet.visible = false; continue; } if (!e.jet) { jetFlame(); const m = e.jet = new THREE.Mesh(jetG, jetM); m.position.set(...e.ex); m.renderOrder = 6; m.raycast = () => {}; m.onBeforeRender = () => { jetM.uniforms.k.value = e.abK; jetM.uniforms.t.value = this.g.simTime % 100; jetM.uniformsNeedUpdate = true; }; this.prop.group.add(m); } e.jet.visible = true; const q = e.r * 0.92, L = e.r * (6 + 5 * e.abK) * rand(0.97, 1.03); e.jet.scale.set(q, q, L); }
  },
  feel(h) { was.feel.call(this, h); if (this.rigid) for (const r of this.rows) if (!r.oc) r.cap = 1e12; },
  loads(h) { if (!this.rigid) return was.loads.call(this, h); const l = this.lw, s = this.st; l[0] = s[3]; l[1] = s[4]; l[2] = s[5]; this.gload = 1; for (const q of this.sec) q.k *= 0.9; },
  yield(h) { if (!this.rigid) return was.yield.call(this, h); this.crush = 0; this.jolted = 0; },
  collapse(w) { if (!this.rigid) was.collapse.call(this, w); else w.snap = 0; },
  fly(h) {
    if (this.rigid) { this.wnd = null; this.ias = 0; return; }
    if (this.isPiece || !this.surf || !this.g.air) return was.fly.call(this, h); const S = this.st, W = this.g.air, base = this.g.map.level || 0, alt = Math.max(0, this.ty - base); this.rho = 1.225 * Math.exp(-alt / 9200); this.sig = Math.sqrt(this.rho / 1.225); this.fuelStep(h);
    if ((!this.on && this.air < 1.5) || this.kind === 'ship') { this.wnd = null; this.ias = this.air; was.fly.call(this, h); return; }
    const w = this.wnd ||= [0, 0, 0], q = W.at(this.cx, this.cy, this.cz), soft = this.onG ? 0.75 : 1; w[0] = q[0] * soft; w[1] = 0; w[2] = q[2] * soft; this.vane = hyp(w[0], w[2]); const g0 = this.air; S[0] -= w[0]; S[2] -= w[2]; this.air = hyp(S[0], S[1], S[2]); was.fly.call(this, h); this.ias = Math.max(0, this.air * this.sig); S[0] += w[0]; S[2] += w[2]; this.air = g0; this.sound(h);
  },
  /** Rotors hold their place over the ground; the wind only leans on them. */
  rotors(h) {
    const w = this.wnd; if (!w) return was.rotors.call(this, h); const S = this.st, a = this.air, m = this.mass; S[0] += w[0]; S[2] += w[2]; this.air = hyp(S[0], S[1], S[2]);
    // sinking fast into the air it has just thrown down, a helicopter loses lift until it moves forward out of it
    const fw = hyp(S[0] - w[0], S[2] - w[2]), sink = -S[1], quad = this.kind === 'quad', ring = this.onG || quad ? 0 : smooth(4.5, 8, sink) * (1 - smooth(9, 17, fw)) * smooth(0.3, 0.6, this.collective || 0); this.vrs = near(this.vrs || 0, ring, h * 0.9); const T0 = this.Tmax, etl = quad ? 1 : 1 + 0.10 * smooth(6, 16, fw); this.Tmax = T0 * (1 - 0.32 * this.vrs) * etl * (this.rho / 1.225); was.rotors.call(this, h); this.Tmax = T0; if (this.vrs > 0.25) this.buffet = 0.25 * this.vrs;
    // the retreating blade stalls when the machine is pushed too fast
    if (!quad && this.kind === 'heli') { const f = smooth(this.vc * 0.98, this.vc * 1.2, fw); if (f > 0.05) { this.buffet = Math.max(this.buffet || 0, 0.2 * f); this.twist(this.I[0] * -0.25 * f * h, 0, this.I[2] * 0.5 * f * h, this.root); } }
    if (!this.onG) { const k = m * (quad ? 0.05 : 0.02) * h, up = this.g.air.lift(this.cx, this.cy, this.cz); this.hitS(this.root, this.cx, this.cy, this.cz, w[0] * k, up * m * 0.12 * h, w[2] * k); if (this.vane > 3) { const n = Math.sin(this.g.air.t * 1.7) * 0.05 * Math.min(1, this.vane / 14); this.twist(this.I[0] * n * h, 0, this.I[2] * n * 0.8 * h, this.root); } }
    S[0] -= w[0]; S[2] -= w[2]; this.air = a;
  },
  /** Fuel weighs something, is burnt, and runs out of a torn wing. */
  fuelStep(h) {
    if (this.full < 60 || this.kind === 'ship' || this.kind === 'quad') return; if (this.fuel === undefined) this.fuel = 1; let use = 0; if (this.on) { const n = this.eng.length || 1; for (const e of this.eng) if (e.fire && e.sp > 0.1) use += (0.16 + 0.84 * (this.hover ? this.collective || 0.5 : this.pwr)) * (this.ab && e.ab ? 3.2 : 1) / n / 2700; } if (this.leaks) use += this.leaks * 0.006; if (use && this.fuel > 0) { this.fuel = Math.max(0, this.fuel - use * h); if (!this.fuel && this.sys.driving === this) this.g.ui.toast('The tanks are dry: glide'); }
    else if (!this.on && this.onG && this.air < 0.3 && this.fuel < 0.995 && !this.breakAt && !this.wet) { if (!this.filling && this.sys.driving === this) this.g.ui.toast('Refuelling'); this.filling = true; this.fuel = Math.min(1, this.fuel + h / 22); } else this.filling = false;
    if (Math.abs((this.fuelW ?? 1) - this.fuel) > 0.04 || (this.fuel === 0 && this.fuelW)) { const k = this.full > 20000 ? 0.30 : 0.14, share = (f) => 1 - k * (1 - f), T = this.sec.reduce((q, s) => q + s.m, 0), W = this.sec.filter((s) => s.on && (s.e.kind === 'wing' || s.e.i === this.root)), M = W.reduce((q, s) => q + s.m, 0), was2 = this.fuelW ?? 1, d = this.full * (share(this.fuel) - share(was2)); this.fuelW = this.fuel; if (M > 0 && M + d > M * 0.35) { const f = (M + d) / M; for (const s of W) s.m *= f; this.weigh(); } void T; }
  },
  works(e) { return this.fuel !== 0 && was.works.call(this, e); },
  start() { if (this.fuel === 0) { this.g.ui.toast('No fuel left. Stand still for a moment to fill up'); return; } was.start.call(this); },
  /** The sound barrier: a cloud around the aircraft, and a bang on the ground. */
  sound(h) {
    void h; const M = this.mach = this.air / Math.max(295, 340.3 - Math.max(0, this.ty) * 0.004); const over = M > 1.0; if (over !== !!this.sup) { this.sup = over; if (over && this.g.simTime > (this.supT || 0)) { this.supT = this.g.simTime + 4; const d = this.sys.driving === this ? 0 : this.g.camera.position.distanceTo(this.prop.group.position), p = this.prop.group.position.clone(); setTimeout(() => { this.sys.snd.play('thud1', p, 1, 0.42); setTimeout(() => this.sys.snd.play('thud0', p, 0.9, 0.5), 110); if (this.g.shake && d < 900) this.g.shake(0.7); }, Math.min(5000, d / 0.34)); } }
  },
  tear(i, k) {
    const f = was.tear.call(this, i, k); if (f && typeof i === 'number' && !this.isPiece) { const s = this.S.secs[i]; if (s.kind === 'wing' && s.n[0] === 'w') { this.leaks = (this.leaks || 0) + 1; f.fuel = this.fuel; } if (s.kind === 'tube' || (s.kind === 'wing' && s.n[0] === 'w' && this.wingS() < this.Sref * 0.8) || (this.rows.some((r) => r.vi > 14) && s.kind !== 'gear')) this.wreckT ||= this.g.simTime; if ((s.kind === 'tube' || s.kind === 'fin') && this.full > 18000 && !this.leakH) { this.leakH = this.g.simTime; if (this.sys.driving === this && !this.wreckT) this.g.ui.toast('Hydraulic fluid is running out: the controls will go stiff'); } } return f;
  },
  /** How much of the hydraulics is left to move the surfaces. */
  get hyd() { return this.leakH ? clamp(1 - (this.g.simTime - this.leakH) / 30, 0.12, 1) : 1; },
  frame(dt) { was.frame.call(this, dt); if (this.isPiece || !this.body.isValid()) return; if (this.wreckT && !this.rested) this.lieStill(); this.sky(dt); this.burners(dt); },
  /** Vapour: in the hollow of a hard turn, from the wing tips, behind the engines high up, and at the speed of sound. */
  sky(dt) {
    const g = this.g, W = g.air; if (!W || !this.surf || this.kind === 'ship' || this.kind === 'quad') return; const p = this.prop.group.position, cam = g.camera.position, far = p.distanceTo(cam), v = this.rail ? (this.npc && this.npc.v) || 0 : this.air, fast = v > 45 && !this.onG && !this.hover; if (!fast && !this.cloud) return;
    if (far < 900 && fast && this.b > 4) { const k = clamp(((this.clNow || 0.3) - 0.62) * 2.2 + ((this.gload || 1) - 2.6) * 0.3 + (this.flapK > 0.5 ? 0.25 : 0), 0, 1) * smooth(45, 70, v); for (const s of [1, -1]) { const key = this.prop.id + (s > 0 ? 'wl' : 'wr'), e = this.surf.filter((q) => q.w && q.q[0] * s > 0).reduce((b, q) => (!b || Math.abs(q.q[0]) > Math.abs(b.q[0]) ? q : b), null); if (!e || !this.sec[e.i].on) continue; if (k > 0.03 || W.trails.has(key)) { const r = W.trail(key, { life: 1.1, w0: 0.04 * Math.sqrt(this.b / 10), w1: 0.22 * Math.sqrt(this.b / 10), a: 0.55, step: 2.2 }); if (r) r.feed(this.world(_a.set(e.e.side * Math.max(Math.abs(e.e.lo[0]), Math.abs(e.e.hi[0])), e.e.c[1] + 0.1, e.e.lo[2] + 0.2), V()), k); } } }
    const alt = this.ty - (g.map.level || 0); if (alt > 1900 && fast && far < 4000) this.eng.forEach((e, i) => { if (i > 3 || !this.works(e) || !this.on) return; const r = W.trail(this.prop.id + 'c' + i, { n: 60, life: 9, w0: 0.5, w1: 3.4, a: 0.7, step: 14 }); if (r) r.feed(this.world(_a.set(e.p[0], e.p[1], e.p[2] - 6), V()), smooth(1900, 2400, alt)); });
    if (this.gload > 4.4 && fast && far < 400 && (this.vpT = (this.vpT || 0) - dt) < 0) { this.vpT = 0.03; const L = this.body.linvel(); for (const s of [1, -1]) { const q = this.world(_a.set(s * this.S.half * rand(1.2, 3.4), 0.7 + (this.eye ? this.eye.y * 0.4 : 1), this.com0[2] + rand(-2, 1)), V()); g.fx.smoke.spawn({ x: q.x, y: q.y, z: q.z, vx: L.x * 0.95, vy: L.y * 0.95, vz: L.z * 0.95, life: 0.16, s0: 1.2, s1: 2.6, a0: 0.28 * clamp((this.gload - 4.4) / 2, 0.2, 1), a1: 0, color: [0.95, 0.96, 0.98] }); } }
    const M = this.mach || 0, k = far < 1500 && !this.rail ? smooth(0.955, 0.985, M) * (1 - smooth(1.03, 1.07, M)) : 0; if (k > 0.01 && !this.cloud) { const r = this.S.L * 0.36, q = new THREE.LatheGeometry([[0.05, 0.5], [0.35, 0.28], [0.72, 0.02], [1, -0.32], [1.08, -0.5]].map(([a, b]) => new THREE.Vector2(a * r, b * r * 1.2)), 28); q.rotateX(Math.PI / 2); this.cloud = new THREE.Mesh(q, coneMat()); this.cloud.position.set(0, this.S.H * 0.35, this.com0[2]); this.cloud.renderOrder = 5; this.cloud.raycast = () => {}; this.prop.group.add(this.cloud); } if (this.cloud) { this.cloud.visible = k > 0.01; coneMat().uniforms.k.value = k * rand(0.85, 1); if (!fast) { this.cloud.removeFromParent(); this.cloud.geometry.dispose(); this.cloud = null; } }
  },

  /* ------ the camera beside a crash ------ */
  /** Nothing left of it: what the player sits in stays on the ground instead of falling through the world. */
  lieStill() { if (this.rested || !this.wreckT || !this.body.isValid() || this.sec.some((s) => s.on)) return; this.rested = true; const T = this.g.map.ground, C = this.camW ? this.camW.at : this.camC || V(this.cx, this.cy, this.cz), y = (T ? T(C.x, C.z) : 0) + 1; this.body.setTranslation({ x: C.x, y, z: C.z }, true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, false); this.body.setAngvel({ x: 0, y: 0, z: 0 }, false); this.body.setBodyType(this.g.RAPIER.RigidBodyType.Fixed, false); },
  isWreck() { if (this.wreckT) return true; if (this.isPiece || !this.R || this.remote) return false; const s = this.sec[this.root]; if (this.g.simTime - this.prop.born > 1 && ((this.rows && this.rows.length && this.R[4] < 0.35 && this.air > 6 && this.full > 60) || s.left < s.n0 * 0.86)) this.wreckT = this.g.simTime; return !!this.wreckT; },
  camera(cam, yaw, pitch, dt, Sys) {
    if (!this.isWreck() || (Sys.view && this.camIn)) { was.camera.call(this, cam, yaw, pitch, dt, Sys); if (!this.wreckT) { this.camP = (this.camP || V()).copy(cam.position); this.camC = (this.camC || V()).set(this.cx, this.cy, this.cz); const l = this.lv; if (!this.camV) this.camV = V(l.x, l.y, l.z); else if (dt > 0) this.camV.lerp(_a.set(l.x, l.y, l.z), 1 - Math.exp(-dt * 9)); } return; }
    // the camera lets go of the aircraft: it glides along with the wreck and turns only when the player looks around
    const g = this.g, P = g.player; let C = this.camW; if (!C) { const s = Sys.view; C = this.camW = { at: this.camC ? this.camC.clone() : V(this.cx, this.cy, this.cz), v: this.camV ? this.camV.clone() : V(this.st[0], this.st[1], this.st[2]), t: 0, from: (this.camP || cam.position).clone().sub(this.camC || V(this.cx, this.cy, this.cz)), k: 0, seen: s }; if (s) { Sys.view = 0; Sys.outer = 0; P.pitch = -0.22; C.k0 = 0; } pitch = P.pitch; }
    const t = this.body.translation(), q = this.body.rotation(); this.prop.group.position.set(t.x, t.y, t.z); this.prop.group.quaternion.copy(q); if (dt > 0 && this.body.isValid()) { C.t += dt; const w = 3.2, n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n, F = this.wreckMid(C), slow = Math.exp(-h * 1.6); for (let i = 0; i < n; i++) { for (const k of ['x', 'y', 'z']) { if (F) C.v[k] += clamp(w * w * (F.p[k] - C.at[k]) + 2 * w * (F.v[k] - C.v[k]), -260, 260) * h; else C.v[k] *= slow; C.at[k] += C.v[k] * h; } } }
    const S = this.S, size = Math.max(S.L, S.W * 0.9), T = g.map.ground, e = smooth(0, 1.5, C.t), back = (size * 0.98 + 7) * Sys.zoom, d = Sys.dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), w = _c.copy(d).multiplyScalar(-back); w.y += size * 0.14 + 1; w.multiplyScalar(e).addScaledVector(C.from, 1 - e); const L = w.length() || 1; w.divideScalar(L); const o = _a.copy(C.at); if (T) o.y = Math.max(o.y, T(o.x, o.z) + 1); const r = this.sys.ray; r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z; r.dir.x = w.x; r.dir.y = w.y; r.dir.z = w.z;
    const hit = g.world.castRay(r, L, true, undefined, undefined, undefined, this.body, (c) => { const i = g.colliderInfo.get(c.handle); return !i || (i.type === 'static' && !i.terrain); }); let k = hit ? Math.max(3, (hit.timeOfImpact ?? hit.toi) - 0.5) : L; C.d = C.d === undefined ? L : dt > 0 ? near(C.d, k, dt * Math.max(4, Math.abs(k - C.d) * 2.2)) : C.d; k = C.d; cam.position.copy(o).addScaledVector(w, k); if (T) { const y = T(cam.position.x, cam.position.z) + 1.6; if (cam.position.y < y) cam.position.y = y; } Sys.eye.copy(cam.position); g.plumes.see = k * smooth(0, 0.8, C.t); g.plumes.seeT = g.simTime;
  },
  /** Where most of the wreckage is and how fast it goes: this aircraft and everything that came off it, without what flew far away. */
  wreckMid(C) {
    const g = this.g, T = g.map.ground, R = 2.2 * Math.max(this.S.L, this.S.W) + 12, F = this.deb ||= { p: V(), v: V() }; let m = 0; F.p.set(0, 0, 0); F.v.set(0, 0, 0);
    for (const c of g.vehicles.cars.list) { let o = c; while (o.from) o = o.from; if (o !== this || !c.body.isValid() || !c.sec || !c.sec.some((s) => s.on)) continue; const l = c.lv || c.body.linvel(), x = c.cx, y = c.cy, z = c.cz; if (!(Math.hypot(x - C.at.x, y - C.at.y, z - C.at.z) < R) || (T && y < T(x, z) - 3)) continue; const k = c.mass || c.body.mass(); m += k; F.p.x += x * k; F.p.y += y * k; F.p.z += z * k; F.v.x += l.x * k; F.v.y += l.y * k; F.v.z += l.z * k; }
    if (!(m > 0)) return null; F.p.divideScalar(m); F.v.divideScalar(m); return F;
  },
  follow2(dt, p, Sys) { if (this.wreckT) { if (Sys.view) this.camIn = true; else this.camIn = false; this.ly = this.yaw; this.pyaw = p.yaw; this.ppit = p.pitch; if (Sys.view) was.follow2.call(this, dt, p, Sys); return; } was.follow2.call(this, dt, p, Sys); },
});

/* ------------------------------------------------ the pilot ------------------------------------------------ */
/** Blood leaves the head in a hard pull and rushes into it in a hard push. */
export class Pilot {
  constructor(g) { this.g = g; this.k = 0; this.el = document.createElement('div'); this.el.id = 'gview'; this.el.setAttribute('aria-hidden', 'true'); document.body.appendChild(this.el); }
  tick(dt) {
    const c = this.g.vehicles.driving, on = c && c.isAir && !c.remote && !c.wreckT && c.R && !c.onG, n = on ? c.gload : 1; this.n = (this.n ?? 1) + (n - (this.n ?? 1)) * Math.min(1, dt * 5); const lim = c && c.C && c.C.fighter ? 6.4 : 4.2, to = this.n > lim ? (this.n - lim) * 0.34 : this.n < -1.8 ? (this.n + 1.8) * 0.5 : 0; this.k = near(this.k, clamp(to, -1, 1), dt * (Math.abs(to) > Math.abs(this.k) ? 0.45 : 0.9)); const a = Math.abs(this.k); if (a < 0.01 && !this.shown) return; this.shown = a >= 0.01; const s = this.el.style, inner = Math.round(78 - a * 78); s.opacity = this.shown ? String(Math.min(0.96, a * 1.5)) : '0'; s.background = `radial-gradient(ellipse at center, transparent ${inner * 0.45}%, ${this.k < 0 ? 'rgba(150,0,0,.92)' : 'rgba(0,0,0,.97)'} ${inner + 22}%)`;
  }
}
