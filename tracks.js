// tracks.js - what wheels and wreckage leave behind: ruts with raised edges in sand, snow and ash, grass scraped off down to the
// dirt, black rubber on tarmac. Everything lies in one long ring of ground-hugging strips and stays until the ring comes round.
import * as THREE from 'three';
import { clamp, rand, waterTop } from './map.js';
import { ROAD } from './volcano.js';

const SAND = 0, GRASS = 1, RUBBER = 2, V = (x, y, z) => new THREE.Vector3(x, y, z), P = V(), D = V();
const nearRoad = (x, z) => { let b = 1e9; for (let i = 1; i < ROAD.length; i++) { const p = ROAD[i - 1], q = ROAD[i], dx = q[0] - p[0], dz = q[2] - p[2], t = clamp(((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1), e = Math.hypot(p[0] + dx * t - x, p[2] + dz * t - z); if (e < b) b = e; } return b < 3.9; };
/** What the open ground of each map is made of: [kind, colour]. Nothing: rock, or paved. */
const beach = [SAND, 0.56, 0.49, 0.35], turf = [GRASS, 0.165, 0.105, 0.058], SOIL = {
  airport(m, x, z, y) { for (const r of m.paved || []) { const dx = x - r[0], dz = z - r[1]; if (Math.abs(dx * r[4] - dz * r[5]) < r[2] && Math.abs(dx * r[5] + dz * r[4]) < r[3]) return null; } const n = m.slope(x, z).y; if (n < 0.8 || y > 420) return null; const q = m.ground(x, z); return q < 1.6 && !(q > -0.5 && q < 0.02) ? beach : turf; },
  dish(m, x, z) { return m.slope(x, z).y < 0.86 ? null : [SAND, 0.55, 0.29, 0.15]; },
  polar() { return [SAND, 0.70, 0.84, 0.88]; },
  volcano(m, x, z, y) { if (m.slope(x, z).y < 0.72 || nearRoad(x, z)) return null; const r = Math.hypot(x, z); return y < 2.6 ? [SAND, 0.13, 0.115, 0.1] : r > 700 ? [GRASS, 0.16, 0.11, 0.07] : [SAND, 0.11, 0.1, 0.092]; },
  waterpark(m, x, z) { if ((x > 78 && x < 83.8 && z > -44 && z < 40) || (x > 84 && x < 124 && z > 34 && z < 50)) return [SAND, 0.76, 0.6, 0.33]; return null; },
};
const DEEP = [SAND, 0.70, 0.84, 0.88];
const BY = { grass: turf, sand: beach, snow: [SAND, 0.70, 0.84, 0.88], dirt: [SAND, 0.25, 0.18, 0.12] };

const FRAG = /* glsl */`
varying vec2 vTk; varying vec4 vTc; varying vec3 vTs; uniform sampler2D uTn;
vec4 tk_(out float h) {
  float a = abs(vTk.x), s = vTs.x, w = vTs.y; vec2 m = vec2(vTk.x * w * 0.83, vTk.y); vec4 n = texture2D(uTn, m * 0.9 + vTs.z), n2 = texture2D(uTn, m * 0.23 + vTs.z * 3.1), n3 = texture2D(uTn, m * 3.7);
  float far = clamp(1.0 - fwidth(vTk.y) * 3.0, 0.0, 1.0), pitch = w > 0.75 ? 0.0 : 5.5, lug = pitch > 0.0 ? mix(0.5, smoothstep(0.25, 0.42, abs(fract(vTk.y * pitch + a * 1.4) - 0.5) * 1.6) * step(0.07, a), far) : n.g, bed = 1.0 - smoothstep(0.50, 0.66, a + (n.r - 0.5) * 0.10); h = 0.0;
  if (vTc.w < 0.5) { float berm = smoothstep(0.52, 0.66, a) * (1.0 - smoothstep(0.70, 1.0, a + (n.g - 0.5) * 0.45)); h = (berm * (0.75 + 0.5 * n.r) - bed * (1.0 - 0.45 * lug)) * s; vec3 c = vTc.rgb * mix(1.08 + 0.12 * n3.r, mix(0.62, 0.80, smoothstep(0.3, 0.8, vTc.g)) + 0.18 * lug + 0.10 * n3.r, bed); return vec4(c, max(bed * 0.92, berm * 0.8) * smoothstep(0.0, 0.5, s)); }
  if (vTc.w < 1.5) { float c = s * 1.25 - a * 0.95 + (n.r - 0.5) * 0.55 + (n2.g - 0.5) * 0.55, al = smoothstep(0.17, 0.25, c), rim = smoothstep(0.02, 0.12, c) * (1.0 - al); vec3 d = mix(vTc.rgb * 0.55, vTc.rgb * 1.25, n.g * 0.6 + n3.r * 0.4); d = mix(d, vec3(0.34, 0.31, 0.27), smoothstep(0.80, 0.86, n3.g) * 0.7); d *= 0.82 + 0.22 * lug * bed; h = al * (-0.9 + (n.r + n3.r) * 0.55 - bed * 0.35 * (1.0 - lug)) * 1.1 + rim * 0.5; return vec4(mix(d, mix(vec3(0.20, 0.20, 0.06), vec3(0.10, 0.09, 0.04), n3.r), rim), max(al, rim * (0.35 + 0.5 * step(0.5, n3.g)))); }
  h = 0.0; return vec4(vec3(0.012), bed * s * (0.35 + 0.5 * n.g) * (0.75 + 0.25 * step(0.16, abs(fract(vTk.x * 2.3) - 0.5))));
}`;

export class Tracks {
  constructor(g) {
    this.g = g; const N = this.N = g.isMobile ? 4500 : 12000, G = this.geo = new THREE.BufferGeometry(); this.at = 0; this.used = 0; this.lo = 1e9; this.hi = -1;
    this.p = new Float32Array(N * 12); this.t = new Float32Array(N * 8); this.c = new Float32Array(N * 16); this.s = new Float32Array(N * 12); const nr = new Float32Array(N * 12); this.n = nr; for (let i = 1; i < nr.length; i += 3) nr[i] = 1;
    for (const [k, a, n] of [['position', this.p, 3], ['normal', nr, 3], ['aTk', this.t, 2], ['aTc', this.c, 4], ['aTs', this.s, 3]]) { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, b); }
    const I = new Uint32Array(N * 6); for (let i = 0; i < N; i++) I.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3], i * 6); G.setIndex(new THREE.BufferAttribute(I, 1)); G.setDrawRange(0, 0); G.boundingSphere = new THREE.Sphere(V(0, 0, 0), 1e6);
    const m = this.mat = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -90, envMapIntensity: 0.4 }), tn = noiseTexture();
    m.onBeforeCompile = (s) => {
      s.uniforms.uTn = { value: tn }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aTk; attribute vec4 aTc; attribute vec3 aTs; varying vec2 vTk; varying vec4 vTc; varying vec3 vTs;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTk = aTk; vTc = aTc; vTs = aTs;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG).replace('#include <map_fragment>', 'float tkh_; vec4 tkc_ = tk_(tkh_); if (tkc_.a < 0.02) discard; diffuseColor = tkc_;')
        .replace('#include <normal_fragment_maps>', '{ vec3 sx_ = dFdx(vViewPosition), sy_ = dFdy(vViewPosition), r1_ = cross(sy_, normal), r2_ = cross(normal, sx_); float dt_ = dot(sx_, r1_), k_ = 0.035 * clamp(1.4 - length(vViewPosition) / 45.0, 0.0, 1.0); vec3 g_ = sign(dt_) * (dFdx(tkh_) * r1_ + dFdy(tkh_) * r2_) * k_; if (abs(dt_) > 1e-9) normal = normalize(abs(dt_) * normal - clamp(g_, -abs(dt_) * 0.6, abs(dt_) * 0.6)); }');
    }; m.customProgramCacheKey = () => 'tracks';
    this.mesh = new THREE.Mesh(G, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 1; this.mesh.visible = false; this.mesh.raycast = () => {}; g.scene.add(this.mesh); this.T = new WeakMap();
  }
  clear() { this.at = this.used = 0; this.lo = 1e9; this.hi = -1; this.geo.setDrawRange(0, 0); this.mesh.visible = false; this.T = new WeakMap(); }
  /** The ground at a spot, as far as tracks go. info: what the ray of the wheel met. */
  soil(x, y, z, info) { const m = this.g.map, sn = this.g.snow; if (sn && sn.on && sn.under(x, y, z)) return DEEP; const f = SOIL[m.id]; if (y < waterTop(x, z) - 0.05) return undefined; if (info && !info.terrain && info.type !== undefined) { if (info.type !== 'static') return undefined; if (f && m.id === 'waterpark') { const q = f(m, x, z, y); if (q) return q; } return BY[info.surface] || null; } return f ? f(m, x, z, y) : null; }

  /** One strip grows by a piece. o: anything that identifies it, w: how wide the thing is that makes it, k: how deep (0..1). */
  lay(o, x, y, z, dx, dz, w, k, S, max = 1.6) {
    if (S === DEEP) { this.T.delete(o); this.g.snow.rut(o, x, z, dx, dz, w * (max > 2 ? 1 : 0.96), clamp(k + 0.25, 0.7, 1)); return; }
    let q = this.T.get(o); const half = w * (S[0] === RUBBER ? 0.72 : 0.83), G = this.g.map.ground, rim = (s) => { const px = x + dz * half * s, pz = z - dx * half * s; return [px, G && this.level ? G(px, pz) + this.up : y + 0.012, pz]; };
    if (!q || q.S !== S[0] || Math.hypot(x - q.x, z - q.z) > max + 2.5) { this.T.set(o, { S: S[0], x, z, L: rim(-1), R: rim(1), v: q ? q.v : rand(0, 50), k: 0, sd: rand(0, 1) }); return; }
    const d = Math.hypot(x - q.x, z - q.z); if (d < Math.max(0.16, Math.min(0.5, w * 0.9))) { q.k = Math.max(q.k, k); return; } if ((x - q.x) * dx + (z - q.z) * dz < d * 0.35) { q.x = x; q.z = z; q.L = rim(-1); q.R = rim(1); return; }
    const i = this.at, L = rim(-1), R = rim(1), a = i * 12, b = i * 8, c = i * 16, v1 = q.v + d, kk = Math.max(k, 0.01); this.p.set(q.L, a); this.p.set(q.R, a + 3); this.p.set(L, a + 6); this.p.set(R, a + 9); this.t.set([-1, q.v, 1, q.v, -1, v1, 1, v1], b); for (let e = 0; e < 4; e++) { this.c.set([S[1], S[2], S[3], S[0]], c + e * 4); this.s.set([e < 2 ? q.k0 ?? kk * 0.6 : kk, w * 1.0, q.sd], a + e * 3); }
    if (G && this.level) { const n = this.g.map.slope(x, z); for (let e = 0; e < 4; e++) this.n.set([n.x, n.y, n.z], a + e * 3); } else this.n.set([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], a);
    q.x = x; q.z = z; q.L = L; q.R = R; q.v = v1; q.k0 = kk; q.k = 0; this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); this.at = (i + 1) % this.N; this.used = Math.max(this.used, i + 1); if (this.at === 0) this.flush();
  }
  flush() { if (this.hi < 0) return; for (const k of ['position', 'normal', 'aTk', 'aTc', 'aTs']) { const b = this.geo.attributes[k], n = b.itemSize * 4; b.addUpdateRange(this.lo * n, (this.hi - this.lo + 1) * n); b.needsUpdate = true; } this.geo.setDrawRange(0, this.used * 6); this.mesh.visible = true; this.lo = 1e9; this.hi = -1; }

  update(dt) {
    const g = this.g, m = g.map; if (!(dt > 0) || !g.vehicles) return; this.level = !!m.ground; this.up = m.id === 'airport' ? -0.02 : 0.02; this.pt = (this.pt || 0) - dt; const spray = this.pt <= 0; if (spray) this.pt = 0.045; let left = g.isMobile ? 3 : 7;
    for (const c of g.vehicles.cars.list) {
      if (c.rail || !c.body.isValid() || c.body.isSleeping() || !c.st || c.prop.held) continue; const vx = c.st[0], vz = c.st[2], sp = Math.hypot(vx, vz);
      for (const w of c.wheels) {
        if (!w.on || w.off || !(w.r > 0.02)) { this.T.delete(w); continue; } if (sp < 0.25 && w.slip < 1.5) continue; const R = c.R, sn = Math.sin(w.dir || 0), cs = Math.cos(w.dir || 0); let dx = vx / (sp || 1), dz = vz / (sp || 1); if (sp < 0.6) { dx = R[0] * sn + R[2] * cs; dz = R[6] * sn + R[8] * cs; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
        const x = w.wx - (c.up ? c.up[0] : 0) * w.r, y = w.wy - (c.up ? c.up[1] : 1) * w.r, z = w.wz - (c.up ? c.up[2] : 0) * w.r; let S = this.soil(x, y, z, w.gi), load = clamp(w.N / 9.81 / 700, 0.2, 3), slip = w.slip || 0; w.soft = !!S; if (S === undefined) { this.T.delete(w); continue; } if (!S) { const hot = Math.max(slip, w.skid > g.simTime ? 6 : 0); if (hot < 2.4) { this.T.delete(w); continue; } this.lay(w, x, y, z, dx, dz, w.w, clamp(hot / 9, 0.25, 1), [RUBBER, 0, 0, 0]); continue; }
        const k = S[0] === GRASS ? clamp(0.60 + 0.16 * load + slip * 0.07, 0.6, 1.25) : clamp(0.55 + 0.2 * load + slip * 0.06, 0.55, 1.15), side = Math.abs(R[0] * dx + R[6] * dz); this.lay(w, x, y, z, dx, dz, w.w * (1 + side * 0.7), k, S);
        if (spray && left > 0 && (sp > 3 || slip > 1.5) && Math.random() < clamp(sp / 26 + slip / 6, 0.08, 1)) { left--; this.spray(S, x, y, z, vx, vz, sp, slip, load); }
      }
      // whatever drags along the ground ploughs a furrow as wide as itself
      if (sp > 1.4 && c.rows.length) { const B = new Map(); for (const r of c.rows) { if (!(r.jn > 0) || !(r.ground || r.terr)) continue; const k = c.isAir ? c.S.sec[r.s] : 0; if (c.isAir && c.S.secs[k].kind === 'gear') continue; const u = (r.px - c.cx) * vz / sp - (r.pz - c.cz) * vx / sp, e = B.get(k) || B.set(k, [1e9, -1e9, 0, 0, 0, 0]).get(k); e[0] = Math.min(e[0], u); e[1] = Math.max(e[1], u); e[2] += r.px; e[3] += r.pz; e[4]++; e[5] += r.jn; }
        const own = c.scrapes ||= new Map(); for (const [k, e] of B) { if (e[5] < c.mass * 0.004) continue; const id = own.get(k) || own.set(k, {}).get(k), u = id.w && g.simTime - id.t < 0.4 ? 0.25 : 1, w = id.w = (id.w || 0) * (1 - u) + clamp(e[1] - e[0], 0.25, 3.4) * u, mid = id.m = (id.m || 0) * (1 - u) + (e[0] + e[1]) / 2 * u, f = id.f = (id.f || 0) * (1 - u) + ((e[2] / e[4] - c.cx) * vx / sp + (e[3] / e[4] - c.cz) * vz / sp) * u, x = (id.t = g.simTime, c.cx + vz / sp * mid + vx / sp * f), z = c.cz - vx / sp * mid + vz / sp * f, sn = this.g.snow && this.g.snow.at(x, z), y = m.ground ? m.ground(x, z) : sn ? sn.y : 0, S = m.ground || sn ? this.soil(x, y, z, null) : null; if (!S) { this.T.delete(id); continue; } this.lay(id, x, y, z, vx / sp, vz / sp, w, 1.15, S, 3); if (spray && left > 0) { left--; this.spray(S, x, y, z, vx, vz, sp, 5, 3); } } }
    }
    this.flush();
  }
  /** Sand, snow or clods and torn grass thrown up behind. */
  spray(S, x, y, z, vx, vz, sp, slip, load) {
    const g = this.g, X = g.destruction, k = clamp(sp / 14 + slip / 7, 0.2, 1.6), b = clamp(sp * 0.12, 0, 2.2); P.set(x, y + 0.06, z); if (S[0] === GRASS) { D.set(-vx * 0.12 + rand(-0.4, 0.4), 0.8 + b, -vz * 0.12 + rand(-0.4, 0.4)); X.bits.burst('crumb', 1 + k * 2, P, D, 0.9, rand(0.012, 0.03) * (1 + load * 0.25), '#3b2a1a', 0.08); X.bits.burst('chip', 1 + k * 2, P, D, 1.1, rand(0.018, 0.034), Math.random() < 0.7 ? '#4f6b28' : '#7a7a3c', 0.1); if (k < 0.6) return; }
    const c = S[0] === GRASS ? [0.44, 0.36, 0.25] : S[2] > 0.7 ? [1.7, 1.8, 1.85] : [Math.sqrt(S[1]) * 0.96, Math.sqrt(S[2]) * 0.95, Math.sqrt(S[3]) * 0.95]; g.fx.dust.spawn({ x, y: y + 0.1, z, vx: vx * 0.18 + rand(-0.5, 0.5), vy: rand(0.3, 0.9) + b * 0.3, vz: vz * 0.18 + rand(-0.5, 0.5), life: rand(0.7, 1.6), s0: 0.16, s1: 0.7 + 0.9 * k, a0: (S[0] === GRASS ? 0.07 : 0.10) + (S[0] === GRASS ? 0.12 : 0.22) * Math.min(1, k), a1: 0, color: c });
  }
}
function noiseTexture() {
  const n = 256, d = new Uint8Array(n * n * 4), h = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }, L = (x, y, f, s) => { const u = x / n * f, v = y / n * f, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), w = (e) => ((e % f) + f) % f; return (h(w(i), w(j), s) * (1 - p) + h(w(i + 1), w(j), s) * p) * (1 - q) + (h(w(i), w(j + 1), s) * (1 - p) + h(w(i + 1), w(j + 1), s) * p) * q; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4; d[k] = 255 * (L(x, y, 32, 1) * 0.5 + L(x, y, 64, 2) * 0.3 + L(x, y, 128, 3) * 0.2); d[k + 1] = 255 * (L(x, y, 16, 4) * 0.55 + L(x, y, 48, 5) * 0.3 + L(x, y, 96, 6) * 0.15); d[k + 2] = 128; d[k + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
