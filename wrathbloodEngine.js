// wrathbloodEngine.js - the wrathblood engine: blood and gore made of voxels, driven by real hits.
//
//   hit data  ->  voxel droplets  ->  decals on whatever they land on  ->  pools and drips
//             ->  blocky chunks that tumble, bounce, smear and go to sleep
//
// Everything is drawn with instancing (droplets, decals and chunks are one draw call each), kept in fixed
// pools with hard caps, and collides with the world through short Rapier rays that are shared out over the
// frames. The rest of the game talks to it through:
//   engine.hit(point, dir, normal, power, bodyVelocity, info)   one hit (info: type, damage, part, sweep, colors)
//   engine.drop(x, y, z, vx, vy, vz, r, fresh)                  one droplet from an open wound
//   engine.decals / engine.chunks                               what is on the ground
//   engine.push(point, power, radius)                           an explosion shoves loose chunks about
//   engine.setIntensity('off' | 'low' | 'medium' | 'high'), engine.clear(), engine.test()
import * as THREE from 'three';
import { GROUP, igroups, rand, clamp, ParticleSystem } from './map.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), lerp = (a, b, k) => a + (b - a) * k;
const _a = V(), _b = V(), _c = V(), _d = V(), _n = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _s = V();

/* ------------------------------------------------ configuration ------------------------------------------------ */
/** Every number worth turning. [computer, phone] where a phone gets less. Lengths in metres, speeds in m/s, times in seconds. */
export const WrathbloodConfig = {
  gravity: 9.81,
  airDrag: 0.35,                    // share of its speed a drop loses each second (fine spray loses far more)
  mistDrag: 5.5,
  voxel: { min: 0.0045, max: 0.0125 }, // half the edge of a droplet
  droplets: {
    max: [1400, 560],
    perSecond: [2600, 900],         // new ones, whatever happens: a pile-up never floods the frame
    castEvery: [2, 3],              // a droplet looks ahead for this many frames with one ray
    life: 5,
    // type: how many (base + per point of damage), how fast, how wide, and which share goes back out of the entry
    piercing: { base: 12, damage: 0.32, speed: [2.2, 9.0], spread: 0.30, back: 0.28, backSpeed: 0.45, backSpread: 0.75, mist: 1.3 },
    slash: { base: 16, damage: 0.34, speed: [1.8, 6.0], spread: 0.26, back: 0.15, backSpeed: 0.5, backSpread: 0.6, mist: 0.5, fan: 1.1 },
    blunt: { base: 7, damage: 0.12, speed: [0.8, 3.6], spread: 0.85, back: 0.5, backSpeed: 0.9, backSpread: 0.9, mist: 0.35 },
    explosive: { base: 22, damage: 0.22, speed: [3.0, 12.0], spread: 0.9, back: 0.2, backSpeed: 0.8, backSpread: 1.0, mist: 1.6 },
  },
  decals: {
    max: [900, 420],
    pixel: 0.0115,                  // edge of one square of a stain
    offset: 0.004,                  // above the surface; polygonOffset does the rest
    perSecond: [60, 26],
    lifetime: 0,                    // 0: they stay until the ring buffer needs the place
    fade: 12,
    maxStretch: 4.2,
    clipFrom: 0.05,                 // smaller ones are only checked at their middle
  },
  pools: { max: [24, 10], minUp: 0.7, maxRadius: 1.15, depth: 0.0013, flow: 1.7, grow: 0.6, join: 0.22 },
  drips: { chance: 0.5, length: [2.5, 7], seconds: [3, 9] },
  chunks: {
    max: [220, 90],
    awake: [160, 60],                // tumbling at the same time; more than that drop straight to the ground
    size: [0.016, 0.05],            // edge of a piece of meat; body parts are larger
    bounce: 0.30,
    friction: 0.45,
    sleepSpeed: 0.42,
    smears: 4,                      // marks one piece may leave while it bounces
    speed: [1.4, 4.6],
  },
  shards: { max: [64, 26] },        // pieces with a mesh of their own (skull, limbs)
  colors: { fresh: [0.46, 0.006, 0.010], blood: [0.250, 0.0045, 0.0065], aged: [0.062, 0.0045, 0.0055], freshFor: 9, agedAfter: 100 },
  levels: { off: { blood: 0, chunks: 0, gore: 0 }, low: { blood: 0.45, chunks: 0, gore: 0 }, medium: { blood: 1, chunks: 0.6, gore: 1 }, high: { blood: 1.6, chunks: 1.35, gore: 2 } },
};
export const INTENSITY = ['off', 'low', 'medium', 'high'];

/* ------------------------------------------------ the atlas and the liquid ------------------------------------------------ */
export const CELLS = 5, uT = { value: 0 };
const uFade = { value: new THREE.Vector2(0, 1) };
/** Everybody who sees the same wound sees the same shape. */
export const seeded = (s) => { let a = (s * 2654435761) >>> 0 || 7; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
let SDF = null;
/** Cells: 0-2 burst, 3 spatter, 4-5 a drop that came in flat, 6-7 running down, 8-9 dragged, 10-12 pool, 13 soaked, 14 round, 15 scattered, 16 shoe, 17-18 coarse squares, 19 smear. */
export function sdf() {
  if (SDF) return SDF; const C = 112, S = C * CELLS, D = new Uint8Array(S * S), R = seeded(41);
  const cell = (ci, make) => { const B = make(), ox = (ci % CELLS) * C, oy = Math.floor(ci / CELLS) * C; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const u = (x + 0.5) / C * 2 - 1, v = (y + 0.5) / C * 2 - 1; let f = 0; for (const b of B) { const dx = u - b[0], dy = (v - b[1]) / (b[3] || 1); const q = b[2] * b[2] / (dx * dx + dy * dy + 1e-5); f += q * q; } const e = Math.max(Math.abs(u), Math.abs(v)); D[(oy + y) * S + ox + x] = Math.max(0, Math.min(255, Math.round(255 * (f / (f + 1)) * (1 - Math.min(1, Math.max(0, (e - 0.86) / 0.12)))))); } };
  const ring = (n, r0, r1, s0, s1, out = []) => { for (let i = 0; i < n; i++) { const a = R() * 6.283, r = lerp(r0, r1, R()); out.push([Math.cos(a) * r, Math.sin(a) * r, lerp(s0, s1, R() ** 2)]); } return out; };
  const core = (r, n, B = []) => { B.push([0, 0, r]); for (let k = 0; k < n; k++) { const a = R() * 6.283, q = r * (0.55 + 0.5 * R()); B.push([Math.cos(a) * q, Math.sin(a) * q, r * (0.35 + 0.4 * R())]); } return B; };
  const fingers = (n, from, lo, hi, w, B) => { for (let k = 0; k < n; k++) { const a = R() * 6.283, L = lerp(lo, hi, R() ** 2.2), w0 = w * (0.5 + R()), c = (R() - 0.5) * 0.25; for (let t = from; t < L; t += w0 * 0.8) { const u = (t - from) / Math.max(0.05, L - from), z = a + c * u; B.push([Math.cos(z) * t, Math.sin(z) * t, w0 * (1 - 0.75 * u)]); } if (R() < 0.55) B.push([Math.cos(a + c) * (L + 0.05), Math.sin(a + c) * (L + 0.05), w0 * 0.9]); } return B; };
  for (const i of [0, 1, 2]) cell(i, () => ring(22, 0.45, 0.88, 0.02, 0.05, fingers(9 + i * 3, 0.2, 0.3, 0.82, 0.045, core(0.24 + R() * 0.05, 7))));
  cell(3, () => ring(40, 0.05, 0.88, 0.022, 0.062, core(0.08, 3)));
  for (const i of [4, 5]) cell(i, () => { const B = []; for (let t = -0.55; t < 0.55; t += 0.03) { const u = (t + 0.55) / 1.1; B.push([(R() - 0.5) * 0.03, t, 0.17 * (1 - u) ** 0.8 + 0.020]); } for (let k = 0; k < 5; k++) { const x = (R() - 0.5) * 0.26, l = R() * 0.6; for (let t = -0.4; t < l; t += 0.03) B.push([x * (1 + 0.4 * (t + 0.4)), t, 0.032 * (1.1 - (t + 0.4) / (l + 0.5))]); } return ring(7, 0.4, 0.85, 0.02, 0.045, B); });
  for (const i of [6, 7]) cell(i, () => { const B = core(0.12, 4).map(([x, y, r]) => [x, y + 0.74, r]), n = i === 6 ? 1 : 3; for (let q = 0; q < n; q++) { const x0 = (q - (n - 1) / 2) * 0.36, len = q === 1 || n === 1 ? 1.6 : 0.7 + R() * 0.7, w = 0.085 * (0.8 + 0.4 * R()); for (let k = 0; k <= 60; k++) { const t = k / 60; B.push([x0, 0.74 - t * len, w * (0.75 + 0.25 * Math.sin(t * 9 + q))]); } B.push([x0, 0.74 - len, w * 1.6]); } return B; });
  for (const i of [8, 9]) cell(i, () => { const B = []; for (let k = 0; k < 22; k++) { const x = (k / 21 - 0.5) * 1.1 + (R() - 0.5) * 0.03, a = -0.88 + R() * 0.9, b = 0.88 - R() * 0.9, w = 0.012 + R() ** 1.6 * 0.032, gap = a + R() * (b - a); for (let y = a; y < b; y += 0.05) if (R() < 0.93 && Math.abs(y - gap) > 0.12) B.push([x, y, w * (0.8 + 0.4 * R()), 2.4]); } return B; });
  for (const i of [10, 11, 12]) cell(i, () => { const B = [[0, 0, 0.40]]; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + R() * 0.5, r = 0.34 + R() * 0.16; B.push([Math.cos(a) * r, Math.sin(a) * r, 0.17 + R() * 0.10]); } return B; });
  cell(13, () => ring(34, 0.4, 0.9, 0.016, 0.05, fingers(22, 0.12, 0.3, 0.88, 0.042, core(0.17, 9))));
  cell(14, () => [[0, 0, 0.42], ...ring(7, 0.3, 0.42, 0.08, 0.14)]); cell(15, () => ring(16, 0, 0.55, 0.05, 0.13));
  // shapes that are square from the start: a shoe, and two scatters of single voxels
  const boxes = (ci, L) => { const ox = (ci % CELLS) * C, oy = Math.floor(ci / CELLS) * C; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const u = (x + 0.5) / C * 2 - 1, v = (y + 0.5) / C * 2 - 1; let b = 0; for (const [cx, cy, w, h] of L) b = Math.max(b, 1 - Math.max(Math.abs(u - cx) / w, Math.abs(v - cy) / h) * 0.4); D[(oy + y) * S + ox + x] = Math.max(0, Math.min(255, Math.round(b * 255))); } };
  boxes(16, [...[-0.7, -0.46, 0.0, 0.24, 0.48, 0.7].flatMap((y, i) => [[-0.17, y, 0.12, 0.08], [0.17, y, 0.12, 0.08]].concat(i > 2 && i < 5 ? [[0.36, y, 0.06, 0.08]] : []))]);
  for (const i of [17, 18]) boxes(i, Array.from({ length: 26 }, () => { const a = R() * 6.283, r = R() ** 0.7 * 0.8, s = 0.035 + 0.08 * R() ** 2; return [Math.cos(a) * r, Math.sin(a) * r, s, s]; }).concat([[0, 0, 0.16, 0.16], [0.1, -0.12, 0.12, 0.1]]));
  cell(19, () => { const B = []; for (let t = -0.8; t < 0.8; t += 0.04) for (let k = -2; k < 3; k++) if (R() < 0.9 - (t + 0.8) * 0.4) B.push([k * 0.13 + (R() - 0.5) * 0.04, t, 0.07 * (1.1 - (t + 0.8) * 0.45)]); return B; });
  SDF = new THREE.DataTexture(D, S, S, THREE.RedFormat); SDF.magFilter = SDF.minFilter = THREE.LinearFilter; SDF.needsUpdate = true; return SDF;
}
const v3 = (c) => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;
/**
 * Liquid on a surface, in crisp squares. It grows out from where it landed, starts bright, turns maroon and loses its shine.
 * aL = (birth, seconds to spread, kind, how deep). Kinds: 0 blood, 1 bruise, 2 bullet hole, 3 runs downwards, 4 arterial.
 * inst: the decals of the world (aC: cell of the atlas, aK: the part of it that lies on something); otherwise marks on a body (aU).
 */
export function liquid(inst) {
  const K = WrathbloodConfig.colors, m = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, roughness: 0.2, metalness: 0, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSdf = { value: sdf() }; s.uniforms.uNow = uT; s.uniforms.uFade = uFade;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aL; ${inst ? 'attribute vec2 aC; attribute vec4 aK; varying vec4 vK; varying vec2 vG;' : 'attribute vec2 aU;'} varying vec4 vL; varying vec2 vS;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvL = aL; ${inst ? `vS = aC + uv; vK = aK; vG = max(vec2(5.0), floor(vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)) / ${WrathbloodConfig.decals.pixel} + 0.5));` : `vS = aU * ${CELLS}.0;`}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uSdf; uniform float uNow; uniform vec2 uFade; varying vec4 vL; varying vec2 vS; ${inst ? 'varying vec4 vK; varying vec2 vG;' : ''} float gWet; float wbHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }`)
      .replace('#include <color_fragment>', `vec2 wCell = floor(vS), wI = vS - wCell, wG = ${inst ? 'vG' : 'vec2(17.0)'}; ${inst ? 'if (wI.x < vK.x || wI.x > vK.y || wI.y < vK.z || wI.y > vK.w) discard;' : ''}
vec2 wf = fwidth(vS * wG), wId = floor(wI * wG), wQ = mix((wId + 0.5) / wG, wI, step(0.95, max(wf.x, wf.y)));
float age = max(0.0, uNow - vL.x), gk = clamp(age / max(0.01, vL.y), 0.0, 1.0); gk = 1.0 - (1.0 - gk) * (1.0 - gk);
float gH = texture2D(uSdf, (wCell + wQ) / ${CELLS}.0).r, th = mix(0.93, 0.5, gk); if (vL.z > 2.5 && vL.z < 3.5) th = 0.5 + 0.5 * smoothstep(0.0, 0.05, (1.0 - gk) * 0.95 - wQ.y);
float ge = gH - th; if (ge < 0.0) discard; float rnd = wbHash(wId + wCell * 31.0 + fract(vL.x) * 57.0); if (uFade.x > 0.0 && rnd < (age - uFade.x) / uFade.y) discard;
float hx = step(th, texture2D(uSdf, (wCell + min(wQ + vec2(1.0 / wG.x, 0.0), 0.999)) / ${CELLS}.0).r), hy = step(th, texture2D(uSdf, (wCell + min(wQ + vec2(0.0, 1.0 / wG.y), 0.999)) / ${CELLS}.0).r);
float thick = clamp(ge * 4.0 / max(0.2, 1.0 - th), 0.0, 1.0) * vL.w, dry = clamp(age / ${K.agedAfter.toFixed(1)}, 0.0, 1.0) * (1.0 - 0.35 * thick), young = 1.0 - smoothstep(0.0, ${K.freshFor.toFixed(1)} * (vL.z > 3.5 ? 1.8 : 1.0), age);
if (vL.z > 0.5 && vL.z < 1.5) { diffuseColor = vec4(mix(vec3(0.17, 0.045, 0.075), vec3(0.060, 0.012, 0.045), thick), 0.72 * smoothstep(0.0, 0.32, ge)); gWet = 0.0; }
else if (vL.z > 1.5 && vL.z < 2.5) { float core = step(0.84, gH); diffuseColor = vec4(mix(mix(vec3(0.20, 0.006, 0.007), vec3(0.075, 0.002, 0.003), clamp(ge * 3.0, 0.0, 1.0)), vec3(0.006, 0.0005, 0.0005), core), 0.97); gWet = 1.0 - core * 0.6; }
else { vec3 wc = mix(${v3(K.blood)}, ${v3(K.fresh)}, young * (vL.z > 3.5 ? 1.0 : 0.62)); wc *= mix(1.0, 0.62, thick); wc = mix(wc, ${v3(K.aged)}, dry); wc *= (0.86 + 0.28 * rnd) * mix(0.72, 1.0, hx * hy); diffuseColor = vec4(wc, mix(0.93, 0.99, thick)); gWet = (1.0 - 0.9 * dry) * (0.75 + 0.25 * thick); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.80, 0.17, gWet);');
  }; m.customProgramCacheKey = () => 'wrathblood liquid ' + (inst ? 1 : 0); return m;
}

/* ------------------------------------------------ decals ------------------------------------------------ */
/** Every splash, run, smear and pool in the world: a ring buffer in one draw call. */
class Decals {
  constructor(eng) {
    const C = WrathbloodConfig, game = eng.g, k = eng.k; this.e = eng; this.g = game; this.MAX = C.decals.max[k]; const G = new THREE.PlaneGeometry(1, 1), n = this.MAX, at = (s) => new THREE.InstancedBufferAttribute(new Float32Array(n * s), s);
    this.aL = at(4); this.aC = at(2); this.aK = at(4); G.setAttribute('aL', this.aL); G.setAttribute('aC', this.aC); G.setAttribute('aK', this.aK);
    const m = this.mesh = new THREE.InstancedMesh(G, liquid(true), n); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 2; m.name = 'wrathblood decals'; game.scene.add(m);
    this.at = 0; this.pools = []; this.on = new Map(); this.quota = C.decals.perSecond[k]; this.R = new Float32Array(n); this.ray = new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.groups = igroups(GROUP.DEBRIS, GROUP.STATIC); this.wide = ((0xffff << 16) | GROUP.STATIC | GROUP.PROP) >>> 0;
  }
  /** What lies along a line. props: moving things count as well. */
  cast(o, d, max, props = false) {
    const r = this.ray; r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z; r.dir.x = d.x; r.dir.y = d.y; r.dir.z = d.z; const h = this.g.world.castRayAndGetNormal(r, max, true, undefined, props ? this.wide : this.groups); if (!h) return null;
    const t = h.timeOfImpact ?? h.toi, b = h.collider.parent(), i = props ? this.g.colliderInfo.get(h.collider.handle) : null; return { t, still: !b || b.isFixed(), p: V(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t), n: V(h.normal.x, h.normal.y, h.normal.z), prop: i && i.type === 'prop' ? i.prop : null };
  }
  /** One stain. dir: where its long side points (the picture's own up). prop: it sticks to that thing and moves with it. */
  add(p, n, size, cell, { dir = null, len = 1, dur = 0.12, kind = 0, deep = 1, prop = null, clip = true } = {}) {
    const C = WrathbloodConfig.decals, l = n.lengthSq(); if (!this.e.on || !(l > 0.5 && l < 1.6) || !(size > 0) || !Number.isFinite(p.x + p.y + p.z)) return -1;
    if (!prop && n.y > 0.7 && this.g.snow && this.g.snow.on && this.g.snow.blood(p.x, p.y, p.z, Math.max(0.03, size * 0.5 * Math.sqrt(len)))) return -1;
    let i = this.at; for (let k = 0; k < 40 && this.pools.some((q) => q.i === i && q.live); k++) i = (i + 1) % this.MAX; this.frame(i, n, dir);
    const K = this.K ||= [0, 1, 0, 1]; K[0] = K[2] = 0; K[1] = K[3] = 1; if (clip && size * Math.max(1, len) > C.clipFrom && !this.clip(p, n, size, len, K, !!prop)) return -1;
    this.at = (i + 1) % this.MAX; if (this.mesh.count < this.MAX) this.mesh.count = Math.max(this.mesh.count, i + 1); this.pools = this.pools.filter((q) => q.i !== i); this.free(i);
    this.aL.setXYZW(i, uT.value, dur, kind, deep); this.aC.setXY(i, cell % CELLS, Math.floor(cell / CELLS)); this.aK.setXYZW(i, K[0], K[1], K[2], K[3]); for (const [a, s] of [[this.aL, 4], [this.aC, 2], [this.aK, 4]]) { a.addUpdateRange(i * s, s); a.needsUpdate = true; }
    this.place(i, p, n, size, len); if (prop) this.stick(i, prop); return i;
  }
  /** The sides of a stain: _b to the right, _a upwards, _n away from the surface. */
  frame(i, n, dir) { _n.copy(n).normalize(); if (dir) _a.copy(dir).addScaledVector(_n, -dir.dot(_n)); if (!dir || _a.lengthSq() < 1e-6) { if (Math.abs(_n.y) > 0.9) { const t = i * 2.4; _a.set(Math.cos(t), 0, Math.sin(t)); } else _a.copy(UP); _a.addScaledVector(_n, -_a.dot(_n)); if (_a.lengthSq() < 1e-4) _a.set(1, 0, 0).addScaledVector(_n, -_n.x); } _a.normalize(); _b.crossVectors(_a, _n); }
  /** Which part of it lies on something: nothing may hang over an edge. Needs frame() first. False: hardly any of it. */
  clip(p, n, size, len, K, props) {
    const h = 0.03, on = (x, y) => { const o = this.o ||= V(), d = this.d ||= V(); o.copy(p).addScaledVector(_b, x * size).addScaledVector(_a, y * size * len).addScaledVector(_n, h); d.copy(_n).negate(); const r = this.cast(o, d, h * 2.2, props); return !!r && Math.abs(r.t - h) < 0.016 && r.n.dot(_n) > 0.9; };
    if (!on(0, 0)) return false; for (const [i, x, y] of [[0, -1, 0], [1, 1, 0], [2, 0, -1], [3, 0, 1]]) { if (on(x * 0.45, y * 0.45)) continue; let a = 0, b = 0.45; for (let k = 0; k < 4; k++) { const c = (a + b) / 2; if (on(x * c, y * c)) a = c; else b = c; } K[i] = 0.5 + (i % 2 ? a : -a); }
    const bad = () => { for (const [x, y] of [[0, 2], [0, 3], [1, 2], [1, 3]]) if (!on((K[x] - 0.5) * 0.97, (K[y] - 0.5) * 0.97)) return [x, y]; return null; };
    for (let k = 0; k < 4; k++) { const c = bad(); if (!c) return (K[1] - K[0]) * (K[3] - K[2]) > 0.06; const [x, y] = c; if (Math.abs(K[x] - 0.5) < Math.abs(K[y] - 0.5)) K[x] = 0.5 + (K[x] - 0.5) * 0.55; else K[y] = 0.5 + (K[y] - 0.5) * 0.55; } return !bad() && (K[1] - K[0]) * (K[3] - K[2]) > 0.06;
  }
  place(i, p, n, size, len) { const o = WrathbloodConfig.decals.offset + (i % 9) * 0.0004; _m.makeBasis(_c.copy(_b).multiplyScalar(size), _d.copy(_a).multiplyScalar(size * len), _n); _m.setPosition(p.x + _n.x * o, p.y + _n.y * o, p.z + _n.z * o); this.write(i, _m); this.R[i] = size * Math.max(1, len) * 0.5; }
  write(i, m) { this.mesh.setMatrixAt(i, m); this.mesh.instanceMatrix.addUpdateRange(i * 16, 16); this.mesh.instanceMatrix.needsUpdate = true; }
  put(i, p, n, size, dir = null, len = 1) { if (i < 0) return; this.frame(i, n, dir); this.place(i, p, n, size, len); }
  hide(i) { _m.makeScale(0, 0, 0); this.write(i, _m); this.free(i); }

  /* on things that move */
  stick(i, prop) { let L = this.on.get(prop); if (!L) this.on.set(prop, L = { at: prop.brokeAt, map: new Map() }); const t = prop.body.translation(), r = prop.body.rotation(); _m2.compose(_c.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(1, 1, 1)).invert(); L.map.set(i, _m2.clone().multiply(_m)); }
  free(i) { for (const [p, L] of this.on) if (L.map.delete(i) && !L.map.size) this.on.delete(p); }
  follow() {
    for (const [prop, L] of this.on) {
      const b = prop.body, gone = !b || !b.isValid() || !prop.group.parent; if (gone) { for (const i of [...L.map.keys()]) this.hide(i); this.on.delete(prop); continue; } if (b.isSleeping() && L.done && L.at === prop.brokeAt) continue;
      const t = b.translation(), r = b.rotation(); _m2.compose(_c.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(1, 1, 1)); const changed = L.at !== prop.brokeAt; for (const [i, M] of [...L.map]) { _m.multiplyMatrices(_m2, M); if (changed) { _n.setFromMatrixColumn(_m, 2).normalize(); _c.setFromMatrixPosition(_m).addScaledVector(_n, 0.03); const h = this.cast(_c, _d.copy(_n).negate(), 0.06, true); if (!h || h.prop !== prop) { this.hide(i); continue; } } this.write(i, _m); } L.at = prop.brokeAt; L.done = b.isSleeping();
    }
  }

  /** A droplet lands: a burst when it falls straight, drawn out along its way when it comes in flat, running when it hits a wall. */
  splat(h, v, r, fresh) {
    if (this.quota < 1) return; const C = WrathbloodConfig, sp = v.length(), sin = Math.abs(v.dot(h.n)) / Math.max(sp, 1e-4), wall = Math.abs(h.n.y) < 0.5, prop = h.still ? null : h.prop; if (!h.still && !prop) return;
    if (!prop && h.n.y > C.pools.minUp) for (const q of this.pools) if (Math.hypot(q.p.x - h.p.x, q.p.z - h.p.z) < q.r && Math.abs(q.p.y - h.p.y) < 0.1) { q.ml += 1; return; } // it falls into a pool
    this.quota--; const R = clamp(r * (5.5 + sp * 1.15) * 1.9, 0.028, 0.30), kind = fresh ? 4 : 0;
    if (sin < 0.55 && sp > 1.2) this.add(h.p, h.n, R * 0.8, 4 + (Math.random() * 2 | 0), { dir: v, len: clamp(1 / Math.max(0.2, sin), 1.2, C.decals.maxStretch), dur: 0.07, kind, prop });
    else this.add(h.p, h.n, R, Math.random() < 0.35 ? 17 + (Math.random() * 2 | 0) : Math.random() < 0.3 ? 14 : Math.random() * 3 | 0, { dur: 0.1, kind, prop });
    if (wall && r > C.voxel.min * 1.25 && Math.random() < C.drips.chance) this.drip(h.p, h.n, clamp(R * 0.75, 0.035, 0.09), rand(...C.drips.length), prop);
  }
  /** Runs down a wall, as far as there is wall. */
  drip(p, n, w, l, prop = null) { const C = WrathbloodConfig.drips; let L = w * l; _d.copy(n).normalize(); for (let k = 0; k < 3; k++) { const h = this.cast(_c.set(p.x + _d.x * 0.03, p.y - L * 0.9, p.z + _d.z * 0.03), V(-_d.x, -_d.y, -_d.z), 0.06, !!prop); if (h) break; L *= 0.6; } if (L < w * 1.2) return -1; return this.add(_c.set(p.x, p.y - L * 0.38, p.z).clone(), n, w, 6, { dir: UP, len: L / w, dur: rand(...C.seconds) * clamp(L / 0.4, 0.4, 1.5), kind: 3, prop }); }
  /** Millilitres arriving on a floor: they join the pool that is there, or start one. */
  pour(p, n, ml) {
    const C = WrathbloodConfig.pools; if (!(n.y > C.minUp) || !this.e.on) return; let b = null, bd = 1e9; for (const q of this.pools) { const d = Math.hypot(q.p.x - p.x, q.p.z - p.z); if (d < Math.max(C.join, q.r * 0.8) && Math.abs(q.p.y - p.y) < 0.12 && d < bd) { bd = d; b = q; } }
    if (!b) { const L = this.pools.filter((q) => q.live); if (L.length > C.max[this.e.k]) L[0].live = false; const i = this.add(p, n, 0.08, 10 + (this.at % 3), { dur: 0.3, clip: false }); this.pools.push(b = { i, p: p.clone(), n: n.clone(), r: 0.04, ml: 0, live: true, max: C.maxRadius, dir: V(Math.random() - 0.5, 0, Math.random() - 0.5) }); }
    b.ml += ml * C.flow; b.live = true; b.t = 6;
  }
  update(dt) {
    const C = WrathbloodConfig, k = this.e.k, P = C.pools; this.quota = Math.min(C.decals.perSecond[k], this.quota + dt * C.decals.perSecond[k]); uFade.value.set(C.decals.lifetime, Math.max(0.1, C.decals.fade)); if (this.on.size) this.follow();
    for (const q of this.pools) {
      if (!q.live) continue; const to = Math.min(q.max, Math.sqrt(q.ml * 1e-6 / (Math.PI * P.depth))); q.t -= dt; if (to - q.r < 0.002) { if (q.t < 0) q.live = false; continue; } const was = q.r; q.r += (to - q.r) * Math.min(1, dt * P.grow);
      // it stops at an edge or a step
      if (Math.floor(q.r / 0.12) !== Math.floor(was / 0.12)) for (let j = 0; j < 6; j++) { const a = j * 1.047, h = this.cast(V(q.p.x + Math.cos(a) * q.r, q.p.y + 0.12, q.p.z + Math.sin(a) * q.r), V(0, -1, 0), 0.24); if (!h || Math.abs(h.p.y - q.p.y) > 0.035) { q.max = Math.min(q.max, was); q.r = Math.min(q.r, q.max); break; } }
      if (q.i < 0) { if (q.r > (q.sr || 0) * 1.12 + 0.006) { q.sr = q.r; if (this.g.snow) this.g.snow.blood(q.p.x, q.p.y, q.p.z, q.r * 1.5, 0.95); } continue; } q.k = (q.k || 0) + dt; if (q.k > 0.03) { q.k = 0; this.put(q.i, q.p, q.n, q.r * 3.4, q.dir); }
    }
  }
  /** Is somebody standing in it? */
  wet(p) { for (const q of this.pools) if (q.r > 0.1 && Math.hypot(q.p.x - p.x, q.p.z - p.z) < q.r && Math.abs(q.p.y - p.y) < 0.25) return true; return false; }
  clear() { this.mesh.count = 0; this.at = 0; this.pools.length = 0; this.on.clear(); }
  /** The one drawn behind the loading screen, to get the graphics card ready, goes again. */
  tidy() { if (!this.at && !this.pools.length) this.mesh.count = 0; }
}

/* ------------------------------------------------ droplets ------------------------------------------------ */
/** Little cubes of blood in the air, drawn out along their way. The fine ones only drift and shrink; the others land. */
class Droplets {
  constructor(eng) {
    this.e = eng; this.g = eng.g; const n = this.MAX = WrathbloodConfig.droplets.max[eng.k], F = (s = 1) => new Float32Array(n * s); this.p = F(3); this.v = F(3); this.r = F(); this.life = F(); this.end = F(); this.hue = F(); this.wait = new Uint8Array(n); this.land = F(); this.hit = new Array(n).fill(null); this.n = 0; this.tokens = 200;
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0, envMapIntensity: 0.5 }); const m = this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2), this.mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.name = 'wrathblood droplets'; this.g.scene.add(m);
  }
  add(x, y, z, vx, vy, vz, r, hue, mist = 0) {
    if (this.tokens < 1) return; this.tokens--; let i = this.n; if (i >= this.MAX) { if (mist) return; i = Math.floor(Math.random() * this.MAX); } else this.n++;
    const j = i * 3; this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz; this.r[i] = r; this.life[i] = 0; this.end[i] = mist; this.hue[i] = hue; this.wait[i] = 0; this.hit[i] = null;
  }
  kill(i) { const s = --this.n; if (i === s) return; for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[s * 3 + k]; this.v[i * 3 + k] = this.v[s * 3 + k]; } this.r[i] = this.r[s]; this.life[i] = this.life[s]; this.end[i] = this.end[s]; this.hue[i] = this.hue[s]; this.wait[i] = this.wait[s]; this.land[i] = this.land[s]; this.hit[i] = this.hit[s]; this.hit[s] = null; }
  update(dt) {
    const C = WrathbloodConfig, D = C.droplets, k = this.e.k, S = this.e.decals, W = this.e.water, G = C.gravity, slow = Math.exp(-C.airDrag * dt), thick = Math.exp(-C.mistDrag * dt), every = D.castEvery[k]; this.tokens = Math.min(D.perSecond[k] * 0.25, this.tokens + D.perSecond[k] * dt);
    const o = this.o ||= V(), d = this.d ||= V(); let i = 0;
    while (i < this.n) {
      const j = i * 3, mist = this.end[i]; this.life[i] += dt; if (this.life[i] > (mist || D.life)) { this.kill(i); continue; } const f = mist ? thick : slow; this.v[j] *= f; this.v[j + 1] = this.v[j + 1] * f - G * (mist ? 0.35 : 1) * dt; this.v[j + 2] *= f;
      const x = this.p[j], y = this.p[j + 1], z = this.p[j + 2], vx = this.v[j], vy = this.v[j + 1], vz = this.v[j + 2]; let dead = false;
      { // the fine spray looks further ahead and leaves nothing where it lands
        if (!this.wait[i] && !this.hit[i]) { // one look ahead, good for the next few frames
          const N = mist ? every * 3 : every, T = N * dt; d.set(vx, vy - G * (T - dt) * 0.5, vz); const sp = d.length(), L = sp * T * 1.05 + 0.012; this.hit[i] = null; if (sp > 1e-3) { d.divideScalar(sp); o.set(x, y, z); const h = S.cast(o, d, L, true); if (h) { this.hit[i] = h; this.land[i] = h.t / sp; } } this.wait[i] = N;
        }
        if (this.wait[i]) this.wait[i]--; if (this.hit[i] && (this.land[i] -= dt) <= 0) { if (!mist) S.splat(this.hit[i], d.set(vx, vy, vz), this.r[i], this.hue[i] > 0.6); dead = true; }
      }
      const ny = y + vy * dt; if (!dead && W && !mist && W.inside(x, z)) { const top = W.top(x, z); if (y >= top && ny < top) { if (Math.random() < 0.35) this.e.waterCloud(x, z, 0.4 + this.r[i] * 40); dead = true; } } if (dead || ny < -80) { this.kill(i); continue; }
      this.p[j] = x + vx * dt; this.p[j + 1] = ny; this.p[j + 2] = z + vz * dt; i++;
    }
    const M = this.mesh.instanceMatrix.array, K = this.mesh.instanceColor.array, A = C.colors.blood, B = C.colors.fresh;
    for (let q = 0; q < this.n; q++) {
      const j = q * 3, e = q * 16, vx = this.v[j], vy = this.v[j + 1], vz = this.v[j + 2], sp = Math.hypot(vx, vy, vz) || 1e-4, r = this.r[q] * (this.end[q] ? 1 - this.life[q] / this.end[q] : 1), l = r * (1 + Math.min(sp * 0.20, 3.2)); const ux = vx / sp, uy = vy / sp, uz = vz / sp; let ax = -uz, az = ux, h = Math.hypot(ax, az); if (h < 1e-3) { ax = 1; az = 0; h = 1; } ax /= h; az /= h;
      M[e] = ax * r; M[e + 1] = 0; M[e + 2] = az * r; M[e + 4] = ux * l; M[e + 5] = uy * l; M[e + 6] = uz * l; M[e + 8] = -uy * az * r; M[e + 9] = (ux * az - uz * ax) * r * -1; M[e + 10] = uy * ax * r; M[e + 12] = this.p[j]; M[e + 13] = this.p[j + 1]; M[e + 14] = this.p[j + 2]; M[e + 15] = 1;
      const u = this.hue[q]; K[j] = lerp(A[0], B[0], u); K[j + 1] = lerp(A[1], B[1], u); K[j + 2] = lerp(A[2], B[2], u);
    }
    if (this.n || this.mesh.count) for (const [a, s] of [[this.mesh.instanceMatrix, 16], [this.mesh.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, this.n) * s); a.needsUpdate = true; } this.mesh.count = this.n;
  }
  clear() { this.n = 0; this.mesh.count = 0; this.hit.fill(null); }
}

/* ------------------------------------------------ chunks ------------------------------------------------ */
/** Cubes of the body: skin or cloth on the faces that were outside, meat, fat and bone on the ones that were not. One draw call. */
const chunkMat = () => {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, envMapIntensity: 0.7 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNow = uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aA; attribute vec4 aB; varying vec4 vA; varying vec4 vB; varying vec3 vP; varying vec3 vO; varying vec3 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA; vB = aB; vP = position; vO = normal; vE = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));');
    // aA: colour outside, which faces were outside (bits: +x -x +y -y +z -z); aB: seed, kind (0 meat, 1 piece of a limb, 2 bone, 3 brain), born, 0
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNow; varying vec4 vA; varying vec4 vB; varying vec3 vP; varying vec3 vO; varying vec3 vE; float cWet; float cH(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); } float cBit(float b) { return mod(floor(vA.w / b + 0.001), 2.0); }')
      .replace('#include <color_fragment>', `vec3 cG = clamp(floor(vE / 0.0095 + 0.5), 3.0, 12.0), cV = min(floor((vP + 0.5) * cG), cG - 1.0), cN = step(0.5, abs(vO)); float rnd = cH(cV * (1.0 - cN) + cN * (17.0 + 5.0 * step(0.0, vO)) + vB.x * 91.0);
float cS = vO.x > 0.5 ? cBit(1.0) : vO.x < -0.5 ? cBit(2.0) : vO.y > 0.5 ? cBit(4.0) : vO.y < -0.5 ? cBit(8.0) : vO.z > 0.5 ? cBit(16.0) : cBit(32.0), age = clamp((uNow - vB.z) / 90.0, 0.0, 1.0);
vec3 cL = cV, cU = cG - 1.0 - cV; float rim = min(min(cBit(1.0) > 0.5 ? cU.x : 9.0, cBit(2.0) > 0.5 ? cL.x : 9.0), min(min(cBit(4.0) > 0.5 ? cU.y : 9.0, cBit(8.0) > 0.5 ? cL.y : 9.0), min(cBit(16.0) > 0.5 ? cU.z : 9.0, cBit(32.0) > 0.5 ? cL.z : 9.0)));
vec3 meat = mix(vec3(0.30, 0.018, 0.018), vec3(0.115, 0.004, 0.006), step(0.55, rnd)); meat = mix(meat, vec3(0.50, 0.25, 0.13), step(0.93, rnd)); if (rim < 0.5) meat = mix(vec3(0.55, 0.30, 0.15), meat, step(0.7, rnd));
if (vB.y > 0.5 && vB.y < 1.5) { vec2 mid = abs((cV.xz + 0.5) / cG.xz - 0.5); if (cN.y > 0.5 && max(mid.x, mid.y) < 0.20) meat = max(mid.x, mid.y) < 0.085 ? vec3(0.20, 0.03, 0.03) : vec3(0.62, 0.50, 0.34) * (0.85 + 0.3 * rnd); }
if (vB.y > 1.5 && vB.y < 2.5) meat = mix(vec3(0.62, 0.50, 0.34), vec3(0.26, 0.05, 0.04), step(0.78, rnd)); if (vB.y > 2.5) meat = mix(vec3(0.50, 0.21, 0.175), vec3(0.27, 0.05, 0.05), step(0.6, rnd));
vec3 skin = mix(vA.rgb * (0.9 + 0.2 * rnd), vec3(0.17, 0.004, 0.006), step(0.80, rnd)); diffuseColor.rgb = mix(cS > 0.5 ? skin : meat, vec3(0.07, 0.008, 0.008), age * 0.55 * (1.0 - cS)); cWet = (cS > 0.5 ? step(0.80, rnd) : 1.0) * (1.0 - 0.8 * age);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.86, 0.22 + 0.25 * rnd, cWet);');
  }; m.customProgramCacheKey = () => 'wrathblood chunk'; return m;
};
class Chunks {
  constructor(eng) {
    const C = WrathbloodConfig.chunks, n = this.MAX = C.max[eng.k]; this.e = eng; this.g = eng.g; const G = new THREE.BoxGeometry(1, 1, 1), at = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.aA = at(); this.aB = at(); G.setAttribute('aA', this.aA); G.setAttribute('aB', this.aB);
    const m = this.mesh = new THREE.InstancedMesh(G, chunkMat(), n); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.name = 'wrathblood chunks'; this.g.scene.add(m); this.L = new Array(n).fill(null); this.at = 0; this.meshes = []; this.live = 0;
  }
  /** A cube (or a box: h are its half sizes). skin: colour outside; faces: which of its faces were outside. */
  add(p, v, h, { skin = null, faces = 0, kind = 0, spin = 16, wet = 1, q = null } = {}) {
    const n = this.MAX; let i = this.at, o = this.L[i]; if (o && !o.rest) for (let k = 0; k < 24; k++) { const j = (i + k) % n; if (!this.L[j] || this.L[j].rest) { i = j; break; } } this.at = (i + 1) % n; this.mesh.count = Math.max(this.mesh.count, i + 1);
    o = this.L[i] = this.body(p, v, h.isVector3 ? h.clone() : V(h, h, h), spin, wet); if (q) o.q.copy(q); else o.q.random(); o.i = i; this.aA.setXYZW(i, skin ? skin[0] : 0.4, skin ? skin[1] : 0.2, skin ? skin[2] : 0.15, faces); this.aB.setXYZW(i, Math.random(), kind, uT.value, 0); for (const a of [this.aA, this.aB]) { a.addUpdateRange(i * 4, 4); a.needsUpdate = true; } this.show(o); return o;
  }
  /** A piece with a mesh of its own. r: how thick it is, or half its sides as a vector. */
  addMesh(mesh, p, v, r, { wet = 1, own = true, spin = 14 } = {}) { mesh.position.copy(p); mesh.castShadow = mesh.receiveShadow = true; this.g.scene.add(mesh); const o = this.body(p, v, r.isVector3 ? r.clone() : V(r, r, r), spin, wet); o.ball = !r.isVector3; o.q.copy(mesh.quaternion); o.m = mesh; o.own = own; this.meshes.push(o); while (this.meshes.length > WrathbloodConfig.shards.max[this.e.k]) this.kill(this.meshes.shift()); return o; }
  body(p, v, h, spin, wet) { return { p: V(p.x, p.y, p.z), v: V(v.x, v.y, v.z), q: new THREE.Quaternion(), w: V(rand(-spin, spin), rand(-spin, spin), rand(-spin, spin)), h, wet, t: 0, n: 0, rest: false, lie: null, on: null, i: -1, m: null }; }
  kill(o) { if (o.m) { o.m.removeFromParent(); if (o.own) o.m.geometry.dispose(); } }
  show(o) { if (o.m) { o.m.position.copy(o.p); o.m.quaternion.copy(o.q); return; } _m.compose(o.p, o.q, _s.copy(o.h).multiplyScalar(2)); this.mesh.setMatrixAt(o.i, _m); this.mesh.instanceMatrix.addUpdateRange(o.i * 16, 16); this.mesh.instanceMatrix.needsUpdate = true; }
  /** How far the box reaches along a direction, the way it is turned now. */
  reach(o, n) { if (o.ball) return o.h.x; let s = 0; for (const [k, x] of [['x', 1], ['y', 2], ['z', 4]]) { _d.set(x === 1 ? 1 : 0, x === 2 ? 1 : 0, x === 4 ? 1 : 0).applyQuaternion(o.q); s += Math.abs(_d.dot(n)) * o.h[k]; } return s; }
  step(o, dt) {
    const C = WrathbloodConfig, K = C.chunks, S = this.e.decals, v = o.v; o.t += dt;
    if (o.lie) { // it turns onto its flat side, and then it sleeps
      o.lt += dt; o.q.slerp(o.lie, Math.min(1, dt * 16)); o.p.copy(o.lp).addScaledVector(o.ln, this.reach(o, o.ln)); if (o.lt > 0.28) { o.q.copy(o.lie); o.p.copy(o.lp).addScaledVector(o.ln, this.reach(o, o.ln)); o.lie = null; o.rest = true; o.v.set(0, 0, 0); } this.show(o); return;
    }
    v.y -= C.gravity * dt; const sp = v.length(), L = sp * dt, r = Math.min(o.h.x, o.h.y, o.h.z);
    if (sp > 1e-3) {
      _a.copy(v).divideScalar(sp); const h = S.cast(o.p, _a, L + r * 1.05, true);
      if (h) {
        const n = h.n, k = this.reach(o, n), vn = v.dot(n); o.p.copy(h.p).addScaledVector(n, k); const prop = h.still ? null : h.prop;
        if (o.n < K.smears && sp > 0.7 && (h.still || prop)) { const wall = Math.abs(n.y) < 0.5, size = clamp(o.h.length() * (1.7 + sp * 0.28) * (0.7 + 0.3 * o.wet), 0.03, 0.34), flat = Math.abs(vn) / sp; if (S.quota >= 1) { S.quota--; if (wall && vn < -1) { S.add(h.p, n, size, 17 + (o.n & 1), { prop, kind: 4 }); if (o.wet > 0.5) S.drip(h.p, n, clamp(size * 0.4, 0.035, 0.08), rand(2, 5), prop); } else S.add(h.p, n, size * (flat < 0.5 ? 0.75 : 1), flat < 0.5 ? 19 : o.n ? 3 : Math.random() * 3 | 0, { dir: v, len: flat < 0.5 ? clamp(0.8 + sp * 0.35, 1, 2.6) : 1, prop, deep: o.n ? 0.6 : 1 }); } }
        if (!o.n && sp > 2) this.e.sound(o.p, 0.2 + r * 5); o.n++; if (prop && prop.body.isValid() && prop.body.isDynamic() && sp > 2) { const m = r * r * r * 8000, b = prop.body; if (b.mass() < 60) b.applyImpulseAtPoint({ x: v.x * m, y: v.y * m, z: v.z * m }, h.p, false); }
        // what comes back up, what the ground takes off it, and the roll that is left
        _b.copy(v).addScaledVector(n, -vn); v.copy(_b).multiplyScalar(n.y > 0.5 ? 1 - K.friction : 1 - K.friction * 0.5).addScaledVector(n, Math.max(0, -vn) * K.bounce); _c.crossVectors(n, _b).divideScalar(Math.max(0.02, k)); o.w.multiplyScalar(0.35).addScaledVector(_c, 0.4);
        if (n.y > 0.6 && v.length() < K.sleepSpeed + C.gravity * dt) { o.lp = h.p.clone(); o.ln = n.clone(); o.lt = 0; o.on = prop; o.lie = this.flat(o, n); if (h.still && o.wet > 0.6 && r > 0.012) S.pour(h.p, n, r * 420); }
      } else o.p.addScaledVector(v, dt);
    }
    const w = o.w.length(); if (w > 0.05) o.q.premultiply(_q.setFromAxisAngle(_a.copy(o.w).divideScalar(w), w * dt)); if (o.t > 14 || o.p.y < -80) { o.rest = true; o.v.set(0, 0, 0); } this.show(o);
  }
  /** Too many at once: this one goes straight to where it would have ended up. */
  settle(o) { const h = this.e.decals.cast(o.p, _b.set(0, -1, 0), 40, true); if (!h) { o.p.y = -90; } else { o.lp = h.p; o.ln = h.n; o.on = h.still ? null : h.prop; if (h.n.y > 0.6) o.q.copy(this.flat(o, h.n)); o.p.copy(h.p).addScaledVector(h.n, this.reach(o, h.n)); this.e.decals.add(h.p, h.n, clamp(o.h.length() * 2.4, 0.03, 0.2), 3, { prop: o.on }); } o.rest = true; o.lie = null; o.v.set(0, 0, 0); this.show(o); }
  /** The turn that puts the nearest face down. */
  flat(o, n) { let best = null, bd = -1; if (o.ball) return o.q.clone(); for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { _d.set(...e).applyQuaternion(o.q); const d = _d.dot(n); if (Math.abs(d) > bd) { bd = Math.abs(d); best = _d.clone().multiplyScalar(Math.sign(d) || 1); } } return _q2.setFromUnitVectors(best, n).clone().multiply(o.q); }
  wake(o, v) { o.rest = false; o.lie = null; o.t = 0; o.n = Math.max(o.n, 2); o.v.copy(v); o.w.set(rand(-9, 9), rand(-9, 9), rand(-9, 9)); o.on = null; o.p.y += 0.004; }
  each(f) { for (const o of this.L) if (o) f(o); for (const o of this.meshes) f(o); }
  update(dt) {
    let n = 0; const most = WrathbloodConfig.chunks.awake[this.e.k], h = Math.min(dt, 1 / 30), P = this.g.player && this.g.player.position, V0 = this.g.player && this.g.player.velocity, kick = P && V0 && Math.hypot(V0.x, V0.z) > 1.4; this.live = 0;
    this.each((o) => {
      if (!o.rest) { this.live++; if (n++ < most || o.lie) this.step(o, h); else this.settle(o); return; }
      if (o.on && (!o.on.body.isValid() || Math.hypot(...['x', 'y', 'z'].map((k) => o.on.body.linvel()[k])) > 0.25)) { this.wake(o, _a.set(0, 0.2, 0)); return; } // what it lay on has moved
      if (kick && Math.abs(o.p.y - P.y) < 0.35 && Math.hypot(o.p.x - P.x, o.p.z - P.z) < 0.24) this.wake(o, _a.set(V0.x * 0.5 + rand(-0.4, 0.4), rand(0.5, 1.4), V0.z * 0.5 + rand(-0.4, 0.4))); // a foot gets in the way
    });
  }
  push(at, power, radius) { this.each((o) => { const d = o.p.distanceTo(at); if (d > radius) return; const k = power * 9 * (1 - d / radius); if (k < 0.6) return; _a.copy(o.p).sub(at).normalize().multiplyScalar(k).add(_b.set(rand(-1, 1), k * 0.35 + rand(0, 1), rand(-1, 1))); this.wake(o, _a); }); }
  clear() { for (const o of this.meshes) this.kill(o); this.meshes.length = 0; this.L.fill(null); this.at = 0; this.mesh.count = 0; this.live = 0; }
}

/* ------------------------------------------------ the engine ------------------------------------------------ */
/** How thick a part of the body is: that far behind the entry is the exit. */
const DEPTH = { head: 0.27, torso: 0.24, upperArm: 0.13, foreArm: 0.12, thigh: 0.17, shin: 0.14 };
const depthOf = (part) => DEPTH[(part || 'torso').replace(/[LR]$/, '')] || 0.2;
/** What kind of hit it was. */
export const typeOf = (h) => (h.type ? h.type : h.blast ? 'explosive' : h.edge ? 'slash' : h.blunt || h.foot ? 'blunt' : 'piercing');

export class WrathbloodEngine {
  /** water: { inside(x, z), top(x, z) }, where blood clouds the water instead of landing. */
  constructor(game, water = null) {
    this.g = game; this.k = game.isMobile ? 1 : 0; this.water = water; this.config = WrathbloodConfig; this.decals = new Decals(this); this.droplets = new Droplets(this); this.chunks = new Chunks(this); this.sT = 0; this.soles = 0;
    this.cloud = new ParticleSystem(game.scene, { max: 300, texture: squareDot() }); console.info(`[wrathblood engine] ready: ${this.droplets.MAX} droplets, ${this.decals.MAX} decals, ${this.chunks.MAX} chunks, intensity ${this.intensity}`);
  }
  /** off, low, medium or high. Kept with the other settings of the game. */
  get intensity() { return INTENSITY[clamp(Math.round(this.g.settings.gore ?? 3), 0, 3)]; }
  setIntensity(v) { const i = typeof v === 'number' ? v : INTENSITY.indexOf(String(v).toLowerCase()); if (!(i >= 0 && i < INTENSITY.length)) throw new RangeError('[wrathblood engine] intensity: off, low, medium or high'); this.g.settings.gore = i; if (!i) this.clear(); return this.intensity; }
  get level() { return WrathbloodConfig.levels[this.intensity]; }
  get on() { return this.level.blood > 0; }
  /** Cuts, stumps and pieces as well. */
  get full() { return this.level.gore > 0; }
  get wild() { return this.level.gore > 1; }

  /** One droplet. fresh: 0 dark .. 1 bright, straight from an artery. */
  drop(x, y, z, vx, vy, vz, r = 0.007, fresh = 0.45) { if (this.on) this.droplets.add(x, y, z, vx, vy, vz, clamp(r, WrathbloodConfig.voxel.min, WrathbloodConfig.voxel.max * 1.5), fresh); }
  /**
   * One hit. point, normal: where it met the body; dir: the way it went; power: 1 is a rifle bullet; vel: how the body moves.
   * info: { type | blast | edge | blunt, damage, part, sweep, skin }.
   */
  hit(point, dir, normal, power = 1, vel = null, info = null) {
    if (!this.on || !(power > 0)) return; const h = info || {}, type = typeOf(h), T = WrathbloodConfig.droplets[type], lv = this.level, phone = this.k ? 0.62 : 1, bv = vel || { x: 0, y: 0, z: 0 }, dmg = h.damage ?? power * 45, vx = WrathbloodConfig.voxel;
    const D = _d.set(dir.x, dir.y, dir.z).normalize().clone(), N = normal ? V(normal.x, normal.y, normal.z).normalize() : D.clone().negate(), sw = type === 'slash' && h.sweep ? V(h.sweep.x, h.sweep.y, h.sweep.z).normalize() : null, k = lv.blood * phone, big = clamp(0.6 + power * 0.4, 0.5, 1.7), through = type === 'piercing' && power > 0.45 ? depthOf(h.part) : 0.04;
    const spray = (n, mist) => {
      for (let i = 0; i < n; i++) {
        const back = Math.random() < T.back, ax = back ? N : D, sp0 = Math.random() ** 1.7, sp = lerp(T.speed[0], T.speed[1], sp0) * big * (back ? T.backSpeed : 1), w = back ? T.backSpread : T.spread * (1.25 - 0.5 * sp0); // the fast ones fly straightest
        _a.copy(ax); if (sw && !back) _a.multiplyScalar(0.55).addScaledVector(sw, rand(-0.1, T.fan)); _a.x += rand(-w, w); _a.y += rand(-w * 0.7, w * 0.9); _a.z += rand(-w, w); _a.normalize().multiplyScalar(sp * (mist ? 0.8 : 1)); const off = back ? 0.012 : through;
        this.droplets.add(point.x + (back ? N.x : D.x) * off, point.y + (back ? N.y : D.y) * off, point.z + (back ? N.z : D.z) * off, _a.x + bv.x, _a.y + bv.y, _a.z + bv.z, mist ? rand(0.0028, 0.0052) : lerp(vx.max, vx.min, clamp(sp0 * 1.1 + rand(-0.25, 0.2), 0, 1)), clamp((back ? 0.35 : 0.6) + rand(-0.3, 0.4), 0, 1), mist ? rand(0.18, 0.5) : 0);
      }
    };
    const n = (T.base + T.damage * Math.min(dmg, 160)) * k * clamp(power, 0.4, 1.8); spray(Math.round(n), false); spray(Math.round(n * T.mist), true);
    // meat comes with it when the hit is hard enough
    if (lv.chunks) { const hard = type === 'explosive' ? 3 + dmg * 0.05 : type === 'slash' ? dmg / 45 : type === 'blunt' ? (dmg > 90 ? 2.5 : 0) : power > 0.75 ? 1 + power * 1.6 : 0, c = Math.round(hard * lv.chunks * (this.k ? 0.7 : 1) * rand(0.6, 1.2)); if (c > 0) this.meat(_b.copy(point).addScaledVector(D, through).clone(), type === 'blunt' ? N : D, c, { skin: h.skin, vel: bv, force: big, bone: h.part === 'torso' ? 0.08 : 0.2 }); }
  }
  /** n small pieces of meat, thrown along dir. size: edge in metres; skin: colour of what was outside. */
  meat(p, dir, n, { skin = null, vel = null, force = 1, size = null, bone = 0.12, brain = 0, spread = 0.55 } = {}) {
    if (!this.full) return; const C = WrathbloodConfig.chunks, bv = vel || { x: 0, y: 0, z: 0 }; for (let i = 0; i < n; i++) {
      const s = size ? size * rand(0.7, 1.25) : lerp(C.size[0], C.size[1], Math.random() ** 2.2), r = Math.random(), kind = r < brain ? 3 : r < brain + bone ? 2 : 0, h = kind === 2 ? V(s * 0.28, s * rand(0.6, 1.1), s * 0.28) : V(s * rand(0.4, 0.6), s * rand(0.35, 0.55), s * rand(0.4, 0.6)); _a.copy(dir).add(_c.set(rand(-spread, spread), rand(-spread * 0.4, spread), rand(-spread, spread))).normalize().multiplyScalar(rand(...C.speed) * force); _a.y += rand(0.2, 1.4); _a.x += bv.x; _a.y += bv.y; _a.z += bv.z;
      this.chunks.add(_c.copy(p).add(_b.set(rand(-0.04, 0.04), rand(-0.04, 0.04), rand(-0.04, 0.04))).clone(), _a, h, { skin, kind, faces: skin && !kind ? 1 << (Math.random() * 6 | 0) : 0 });
    }
  }
  /** A block out of a body: half sizes h, cloth or skin on some of its sides, the cut through it on the others. */
  block(p, v, h, skin, { faces = 0b110011, q = null, limb = true } = {}) { return this.full ? this.chunks.add(p, v, h, { skin, faces, kind: limb ? 1 : 0, spin: 7, q }) : null; }
  waterCloud(x, z, size = 1) { if (!this.water) return; const y = this.water.top(x, z) + 0.012; this.cloud.spawn({ x, y, z, vx: rand(-0.08, 0.08), vz: rand(-0.08, 0.08), life: rand(5, 10), s0: 0.1 * size, s1: rand(0.7, 1.5) * size, a0: 0.55, a1: 0, color: [0.26, 0.008, 0.015], lockY: y, drag: 0.4, rot: 0 }); }
  sound(p, k = 1) { const A = this.g.audio, now = this.g.simTime; if (!A || !A.ready || (this.sT > now && this.sT < now + 1)) return; this.sT = now + 0.05; A.noiseHit(p, 'lowpass', 900, 0.9, 0.5 * k, 0.07, { delay: 0, sweep: 0.4 }); A.noiseHit(p, 'bandpass', 520, 2.2, 0.35 * k, 0.12, { delay: 0.02, sweep: 0.5 }); }
  push(at, power = 1, radius = 6) { this.chunks.push(at, power, radius); }

  update(dt) {
    uT.value = this.g.simTime; if (dt <= 0) return; this.droplets.update(dt); this.decals.update(dt); this.chunks.update(dt); this.cloud.update(dt); this.steps();
  }
  /** Whoever walks through a pool leaves the prints of their shoes for a while. */
  steps() {
    const P = this.g.player; if (!P || !P.position || !this.on || P.dead) return; const p = P.position, L = this.last ||= p.clone(); if (this.decals.pools.length && this.decals.wet(p)) this.soles = 11; if (!this.soles) { L.copy(p); return; } const d = Math.hypot(p.x - L.x, p.z - L.z); if (d < 0.62) return; if (d > 3) { L.copy(p); return; }
    const f = _a.set(p.x - L.x, 0, p.z - L.z).normalize().clone(), s = (this.side = -(this.side || 1)); L.copy(p); const h = this.decals.cast(_b.set(p.x - f.z * 0.11 * s, p.y + 0.35, p.z + f.x * 0.11 * s), _c.set(0, -1, 0), 0.7); if (h && h.still && h.n.y > 0.8) this.decals.add(h.p, h.n, 0.15, 16, { dir: f, len: 2, dur: 0.03, deep: this.soles / 11 }); this.soles--;
  }
  /** Everything off the walls, the floor and the things standing on it. */
  clear() { this.droplets.clear(); this.decals.clear(); this.chunks.clear(); this.cloud.clear(); this.soles = 0; }
  stats() { return { intensity: this.intensity, droplets: this.droplets.n, decals: this.decals.mesh.count, pools: this.decals.pools.length, onProps: this.decals.on.size, chunks: this.chunks.L.filter(Boolean).length + this.chunks.meshes.length, awake: this.chunks.live }; }
  /** One hit of each kind side by side in front of the player, without anybody getting hurt. */
  test() {
    const c = this.g.camera, f = c.getWorldDirection(V()).setY(0).normalize(), r = V(-f.z, 0, f.x), P = this.g.player.position; ['blunt', 'piercing', 'slash', 'explosive'].forEach((type, i) => { const p = V(P.x, P.y + 1.35, P.z).addScaledVector(f, 1.9).addScaledVector(r, (i - 1.5) * 0.85), d = type === 'explosive' ? V(0, 0.5, 0).add(f).normalize() : f; this.hit(p, d, f.clone().negate(), 1.2, null, { type, damage: 90, part: 'torso', sweep: r, skin: [0.45, 0.30, 0.20] }); this.decals.pour(V(p.x, P.y, p.z), UP, 60); }); if (this.full) this.block(V(P.x, P.y + 1.5, P.z).addScaledVector(f, 2), f.clone().multiplyScalar(1.5).add(V(0, 2, 0)), V(0.055, 0.12, 0.055), [0.02, 0.10, 0.22]);
    console.info('[wrathblood engine] test', JSON.stringify(this.stats())); return this.stats();
  }
  /** For the graphics card to get ready behind the loading screen; tidy() takes them away again. */
  prepare() { sdf(); for (const m of [this.decals.mesh, this.droplets.mesh, this.chunks.mesh]) if (!m.count) { m.setMatrixAt(0, _m.makeScale(0, 0, 0)); m.count = 1; } }
  tidy() { this.decals.tidy(); if (!this.droplets.n) this.droplets.mesh.count = 0; if (!this.chunks.L.some(Boolean)) this.chunks.mesh.count = 0; }
}
/** Blood in water: a square with ragged edges. */
function squareDot() { const n = 12, D = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const e = Math.max(Math.abs(x - 5.5), Math.abs(y - 5.5)), i = (y * n + x) * 4; D[i] = D[i + 1] = D[i + 2] = 255; D[i + 3] = e < 3.6 ? 255 : e < 5 ? (((x * 7 + y * 13) % 5) < 3 ? 190 : 0) : 0; } const t = new THREE.DataTexture(D, n, n); t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true; return t; }
