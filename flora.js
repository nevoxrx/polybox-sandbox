// flora.js - trees and light poles that can be hit, felled, snapped and split, and the leaves they lose.
// Close by every tree is the model built in Blender (blender/trees.py); further off it is a picture of that model. A trunk gives way when more
// work has been done on it than its wood can take: what is above the break becomes a loose body, what is below stays as a stump. Leaves that are
// torn off fly with the wind, settle, and stay where they fell.
import * as THREE from 'three';
import { GROUP, igroups, clamp, rand, waterTop } from './map.js';
import { TREES } from './treedata.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), ONE = V(1, 1, 1), FULL = 0xffff, CH = 208;
const bytes = (s) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = V(), _s = V(), _v = V(), _w = V(), _c = V(), _f = new THREE.Frustum(), _b = new THREE.Sphere();

/** What each kind is made of. F: the push it withstands (N); E: the work that breaks it (J), both for a tree of size 1; top: how high the trunk is solid; m: weight of the part above the ground. */
const KIND = {
  oak: { F: 210e3, E: 95e3, top: 3.4, r: 0.27, m: 1150, crown: [0, 4.7, 0, 2.7, 2.2], bark: 0, leaf: 0, hp: 3600, wood: '#c9a26a', h: 7 },
  birch: { F: 75e3, E: 14e3, top: 6.4, r: 0.13, m: 260, crown: [0, 5.2, 0, 1.6, 3.0], bark: 1, leaf: 1, hp: 1250, wood: '#ead2a2', h: 9 },
  spruce: { F: 120e3, E: 34e3, top: 7.2, r: 0.17, m: 420, crown: [0, 4.2, 0, 1.7, 4.2], bark: 2, leaf: 2, hp: 1900, wood: '#dcb27a', h: 9.4 },
  palm: { F: 110e3, E: 36e3, top: 6.4, r: 0.16, m: 380, crown: [0.55, 6.2, 0, 2.3, 1.2], bark: 3, leaf: 3, hp: 1500, wood: '#c8ac78', h: 7.6 },
  lamp: { F: 48e3, E: 9e3, top: 8.9, r: 0.10, m: 120, pole: true, hp: 2200, h: 9.5, arm: [0, 9.25, -1.0] },
  mast: { F: 260e3, E: 90e3, top: 24, r: 0.3, m: 1500, pole: true, hp: 9000, h: 24.3, arm: [0, 23.7, 0] },
};
const NAMES = { oak: 'Oak', birch: 'Birch', spruce: 'Spruce', palm: 'Palm', lamp: 'Light Pole', mast: 'Floodlight Mast' };
const WOODS = ['oak', 'birch', 'spruce', 'palm'];

/* ------------------------------------------------ drawing ------------------------------------------------ */
const HEAD = /* glsl */`
attribute vec4 iA; attribute vec4 iB; attribute vec4 aC;
uniform float uT; uniform vec3 uWind; uniform vec3 uEye; uniform vec2 uR;
varying vec2 vTu; varying vec4 vTc; varying vec3 vCut;`;
const MOVE = /* glsl */`
vec3 transformed = vec3(position); vTu = uv; vTc = aC; vCut = vec3(position.y, iA.xy);
{ vec3 o = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz; float whole = step(iA.x, -50.) * step(90., iA.y), ph = o.x * .13 + o.z * .17;
#ifdef LEAFY
  if (aC.w < iA.z) transformed = vec3(0., -.4, 0.); // this spray has been torn off
#else
  if (aC.z < .5) { if (position.y > iA.y) transformed = vec3(iB.z, iA.y, iB.w); if (position.y < iA.x) transformed = vec3(iB.x, iA.x, iB.y); }
#endif
  float g = sin(uT * 1.15 + ph) * .55 + sin(uT * 2.7 + ph * 1.7 + position.y * .5) * .3, k = aC.y * aC.y * iA.w;
  vec3 off = uWind * k * (.45 + .55 * g) * .024; off.y -= dot(off.xz, off.xz) * .12;
#ifdef LEAFY
  off += normal * sin(uT * (4.2 + 2. * fract(aC.w * 17.)) + aC.w * 40. + position.x * 2.) * (.012 + .0035 * length(uWind)) * aC.y * iA.w;
#endif
#if defined(LEAFY) && !defined(DEPTHY)
  vNormal = normalize(vNormal + (viewMatrix * vec4(0., .7, 0., 0.)).xyz);
#endif
  transformed += (transpose(mat3(instanceMatrix)) * off) / dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz);
  vTc.y = whole * smoothstep(uR.x - uR.y, uR.x, distance(o.xz, uEye.xz)); vTc.w = fract(sin(dot(floor(o.xz * 3.), vec2(12.9898, 78.233))) * 43758.5453); }`;
const FADE = /* glsl */`float dith(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;
const PICK = (leaf, depth) => /* glsl */`
{ ${depth ? '' : 'if (vTc.y > 0. && dith(gl_FragCoord.xy) < vTc.y) discard;'}
#ifdef LEAFY
  if (vCut.x > vCut.z + .25 || vCut.x < vCut.y - .1) discard;
  vec4 t = texture2D(uTex, vTu); vec2 px = fwidth(vTu * 1024.); float lod = max(0., log2(max(px.x, px.y))); if (t.a * (1. + lod * .22) < .5) discard;
  ${depth ? '' : 'diffuseColor.rgb = t.rgb * mix(vec3(1.10, 1.17, 1.06), vec3(1.46, 1.34, 1.14), vTc.w) * vTc.x; if (uSnow > 0.) { float up_ = dot(normalize(vNormal), normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)); diffuseColor.rgb = mix(diffuseColor.rgb * .8, vec3(.92, .96, 1.02), uSnow * .95 * smoothstep(.54, 1.0, up_ + (t.g - .25) * 1.5 + (vTc.w - .5) * .16)); }'}
#else
  if (vTc.z > .5 && (vCut.x > vCut.z || vCut.x < vCut.y)) discard;
  ${depth ? '' : `vec2 sc = vec2(.24, 1.); vec2 b = vec2(fract(vTu.x) * .24 + .005 + uCol * .25, vTu.y); diffuseColor.rgb = textureGrad(uTex, b, dFdx(vTu) * sc, dFdy(vTu) * sc).rgb * vTc.x * mix(.85, 1.12, vTc.w);`}
#endif
}`;
function treeMat(F, tex, leafy, col, depth) {
  const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: leafy ? THREE.DoubleSide : THREE.FrontSide }) : leafy ? new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.6 });
  if (leafy) m.defines = { ...(m.defines || {}), LEAFY: 1, ...(depth ? { DEPTHY: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, F.U, { uTex: { value: tex }, uCol: { value: col } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <begin_vertex>', MOVE);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uTex; uniform float uSnow; uniform float uCol; uniform vec3 uSunV; uniform vec3 uSunC; varying vec2 vTu; varying vec4 vTc; varying vec3 vCut; ${FADE}`).replace('#include <map_fragment>', PICK(leafy, depth));
    if (leafy && !depth) f = f.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse += diffuseColor.rgb * uSunC * pow(max(0., dot(-normalize(vViewPosition), uSunV)), 4.) * .16;');
    s.fragmentShader = f;
  }; m.customProgramCacheKey = () => `flora|${leafy ? 1 : 0}|${depth ? 1 : 0}`; return m;
}
function poleMat(F, depth) {
  const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }) : new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.45 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, F.U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iA; attribute vec4 iB; varying vec3 vPk;').replace('#include <begin_vertex>', 'vec3 transformed = vec3(position); vPk = vec3(uv.x, iA.w, 0.); if (position.y > iA.y) transformed = vec3(iB.z, iA.y, iB.w); if (position.y < iA.x) transformed = vec3(iB.x, iA.x, iB.y);');
    if (!depth) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPk;').replace('#include <map_fragment>', 'diffuseColor.rgb = vPk.x < .5 ? vec3(.42, .45, .47) : vPk.x < 1.5 ? vec3(.75, .74, .68) : vec3(.24, .25, .26);').replace('#include <emissivemap_fragment>', 'if (vPk.x > .5 && vPk.x < 1.5) totalEmissiveRadiance += vec3(1., .93, .76) * 1.6 * vPk.y;');
  }; m.customProgramCacheKey = () => 'florapole|' + (depth ? 1 : 0); return m;
}

/* ------------------------------------------------ loose leaves ------------------------------------------------ */
/** Every leaf that has come off: a few hundred in the air at once, thousands lying about. The oldest make room when there is none left. */
class Litter {
  constructor(F) {
    this.F = F; const g = F.g, N = this.N = g.isMobile ? 6000 : 16000; this.max = g.isMobile ? 700 : 1800; this.n = 0; this.at = 0; this.P = new Float32Array(N * 4); this.Q = new Float32Array(N * 4); this.K = new Float32Array(N * 2); this.vel = new Float32Array(N * 3); this.spin = new Float32Array(N * 4); this.floor = new Float32Array(N); this.age = new Float32Array(N); this.air = []; this.fly = new Uint8Array(N); this.grid = new Map(); this.rays = 0; this.lo = N; this.hi = -1;
    const q = new THREE.InstancedBufferGeometry(), w = 0.16; q.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, w, -0.5, 0, 0, -0.5, 0.5, w, -0.5, -0.5, w, 0.5, 0, 0, 0.5, 0.5, w, 0.5], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0.5, 0, 1, 1, 0, 1, 0.5, 1, 1], 2)); q.setIndex([0, 3, 1, 3, 4, 1, 1, 4, 2, 4, 5, 2]);
    this.aP = new THREE.InstancedBufferAttribute(this.P, 4); this.aQ = new THREE.InstancedBufferAttribute(this.Q, 4); this.aK = new THREE.InstancedBufferAttribute(this.K, 2); for (const a of [this.aP, this.aQ, this.aK]) a.setUsage(THREE.DynamicDrawUsage); q.setAttribute('iP', this.aP); q.setAttribute('iQ', this.aQ); q.setAttribute('iK', this.aK); q.instanceCount = 0;
    const m = this.mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = (s) => {
      s.uniforms.uTex = { value: F.tex.litter }; Object.assign(s.uniforms, { uEye: F.U.uEye });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iP; attribute vec4 iQ; attribute vec2 iK; varying vec3 vLu; uniform vec3 uEye; vec3 qr(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = qr(iQ, normalize(vec3(sign(position.x) * -.3, 1., 0.))); objectNormal = normalize(objectNormal * sign(objectNormal.y + .001) + vec3(0., .55, 0.));').replace('#include <begin_vertex>', 'float far = distance(iP.xyz, uEye); vec3 transformed = iP.xyz + qr(iQ, position * iP.w * (1. + smoothstep(12., 70., far) * .9) * step(far, 170.)); vLu = vec3((mod(iK.x, 4.) + .02 + uv.x * .96) * .25, (iK.x < 4. ? .5 : 0.) + (.02 + uv.y * .96) * .5, iK.y);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uTex; varying vec3 vLu;').replace('#include <map_fragment>', '{ vec4 t = texture2D(uTex, vLu.xy); vec2 px = fwidth(vLu.xy * vec2(1024., 512.)); float lod = max(0., log2(max(px.x, px.y))); if (t.a * (1. + lod * .3) < .5) discard; diffuseColor.rgb = mix(t.rgb * 1.15, t.rgb * vec3(1.5, 1.12, .6), vLu.z); }').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    }; m.customProgramCacheKey = () => 'litter'; const e = this.mesh = new THREE.Mesh(q, m); e.frustumCulled = false; e.receiveShadow = true; e.visible = false; g.scene.add(e);
  }
  /** kind: 0-3 single leaves of oak, birch, spruce, palm; 4-7 torn twigs of the same. */
  put(kind, x, y, z, vx, vy, vz, size) {
    if (this.air.length >= this.max) return -1; const i = this.at; this.at = (i + 1) % this.N; if (this.n < this.N) this.n++; if (this.fly[i]) return -1; this.drop(i); const a = i * 4, v = i * 3; this.P[a] = x; this.P[a + 1] = y; this.P[a + 2] = z; this.P[a + 3] = size; _q.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); this.Q[a] = _q.x; this.Q[a + 1] = _q.y; this.Q[a + 2] = _q.z; this.Q[a + 3] = _q.w; this.K[i * 2] = kind; this.K[i * 2 + 1] = Math.random() < 0.3 ? rand(0.2, 0.9) : rand(0, 0.15); this.vel[v] = vx; this.vel[v + 1] = vy; this.vel[v + 2] = vz; this.launch(i); return i;
  }
  launch(i) { const a = i * 4; _v.set(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize(); this.spin[a] = _v.x; this.spin[a + 1] = _v.y; this.spin[a + 2] = _v.z; this.spin[a + 3] = rand(3, 9); this.age[i] = rand(0, 0.35); this.fly[i] = 1; this.floor[i] = NaN; this.air.push(i); }
  key(x, z) { return Math.floor(x / 4) * 73856093 ^ Math.floor(z / 4) * 19349663; }
  rest(i) { const a = i * 4, k = this.key(this.P[a], this.P[a + 2]); let L = this.grid.get(k); if (!L) this.grid.set(k, L = []); L.push(i); }
  drop(i) { const a = i * 4, k = this.key(this.P[a], this.P[a + 2]), L = this.grid.get(k); if (!L) return; const j = L.indexOf(i); if (j >= 0) { L[j] = L[L.length - 1]; L.pop(); if (!L.length) this.grid.delete(k); } }
  /** What is under a leaf: the ground, or whatever stands on it. */
  under(x, y, z) {
    const M = this.F.g.map, T = M.ground, w = waterTop(x, z); let f = T ? T(x, z) : 0; if (this.rays > 0) { this.rays--; const r = this.F.ray, I = this.F.g.colliderInfo; r.origin.x = x; r.origin.y = y + 0.05; r.origin.z = z; r.dir.x = r.dir.z = 0; r.dir.y = -1; const h = this.F.g.world.castRay(r, 40, true, this.F.g.RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | this.F.g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => { const i = I.get(c.handle); return !!i && !i.tree && !i.terrain; }); if (h && (h.timeOfImpact ?? h.toi) > 0.01) f = Math.max(T ? f : -1e3, y + 0.05 - (h.timeOfImpact ?? h.toi)); }
    return Math.max(f + 0.028, w + 0.02);
  }
  update(dt) {
    if (!this.air.length && this.hi < 0) { this.mesh.visible = this.n > 0; return; } const { P, Q, vel, spin } = this, W = this.F.wind, t = this.F.U.uT.value; this.rays = this.F.g.isMobile ? 30 : 70; let n = 0; const L = this.air, steps = dt > 0.034 ? 2 : 1, h = dt / steps;
    for (let c = 0; c < L.length; c++) {
      const i = L[c], a = i * 4, v = i * 3, twig = this.K[i * 2] > 3.5, vt = twig ? 3.4 : this.K[i * 2] === 2 ? 2.1 : 1.35, age = this.age[i] += dt; if (Number.isNaN(this.floor[i]) || (age * 2 | 0) !== ((age - dt) * 2 | 0)) this.floor[i] = this.under(P[a], P[a + 1], P[a + 2]);
      for (let s = 0; s < steps; s++) { const f = t + i * 1.7, sway = twig ? 0.5 : 1.5, wx = W.x + Math.sin(f * 2.1) * sway, wz = W.z + Math.cos(f * 1.7 + i) * sway, wy = Math.sin(f * 3.3) * sway * 0.35, dx = vel[v] - wx, dy = vel[v + 1] - wy, dz = vel[v + 2] - wz, sp = Math.hypot(dx, dy, dz), k = Math.min(0.9, 9.81 / (vt * vt) * sp * h); vel[v] -= dx * k; vel[v + 1] -= dy * k + 9.81 * h; vel[v + 2] -= dz * k; P[a] += vel[v] * h; P[a + 1] += vel[v + 1] * h; P[a + 2] += vel[v + 2] * h; }
      const rate = spin[a + 3] * (0.4 + Math.min(1.6, Math.hypot(vel[v], vel[v + 1], vel[v + 2]) * 0.25)); _q.setFromAxisAngle(_v.set(spin[a], spin[a + 1], spin[a + 2]), rate * dt); _c.set(0, 0, 0); { const x = Q[a], y = Q[a + 1], z = Q[a + 2], w = Q[a + 3]; const r = _q; Q[a] = r.w * x + r.x * w + r.y * z - r.z * y; Q[a + 1] = r.w * y - r.x * z + r.y * w + r.z * x; Q[a + 2] = r.w * z + r.x * y - r.y * x + r.z * w; Q[a + 3] = r.w * w - r.x * x - r.y * y - r.z * z; }
      const fl = this.floor[i]; this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i);
      if (P[a + 1] <= fl + 0.01) { P[a + 1] = fl + Math.random() * 0.02; const N = this.F.g.map.slope ? this.F.g.map.slope(P[a], P[a + 2]) : UP; _q.setFromUnitVectors(UP, _v.copy(N)); const tw = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-0.22, 0.22), rand(0, 6.28), rand(-0.22, 0.22) + (Math.random() < 0.5 ? Math.PI : 0), 'YXZ')); _q.multiply(tw); Q[a] = _q.x; Q[a + 1] = _q.y; Q[a + 2] = _q.z; Q[a + 3] = _q.w; if (P[a + 1] < -500) P[a + 3] = 0; this.fly[i] = 0; this.rest(i); } else L[n++] = i;
    } L.length = n; this.upload();
  }
  upload() {
    if (this.hi < 0) return; const c = this.hi - this.lo + 1; for (const [a, k] of [[this.aP, 4], [this.aQ, 4], [this.aK, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * k, c * k); a.needsUpdate = true; } this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0; this.lo = this.N; this.hi = -1;
  }
  /** Air rushing past picks up what lies there. */
  stir(x, y, z, r, vx, vy, vz, most = 24) {
    const c = Math.ceil(r / 4); let n = 0; for (let i = -c; i <= c && n < most; i++) for (let j = -c; j <= c && n < most; j++) { const L = this.grid.get(this.key(x + i * 4, z + j * 4)); if (!L) continue; for (let q = L.length - 1; q >= 0 && n < most; q--) { const k = L[q], a = k * 4, dx = this.P[a] - x, dz = this.P[a + 2] - z, d = Math.hypot(dx, dz); if (d > r || Math.abs(this.P[a + 1] - y) > 2.5 || this.air.length >= this.max) continue; L[q] = L[L.length - 1]; L.pop(); const f = 1 - d / r * 0.7; this.vel[k * 3] = vx * f * rand(0.4, 1) + dx / (d + 0.3) * vy * 0.5 + rand(-0.8, 0.8); this.vel[k * 3 + 1] = vy * f * rand(0.5, 1.2); this.vel[k * 3 + 2] = vz * f * rand(0.4, 1) + dz / (d + 0.3) * vy * 0.5 + rand(-0.8, 0.8); this.P[a + 1] += 0.05; this.launch(k); n++; } } return n;
  }
  clear() { this.n = this.at = 0; this.air.length = 0; this.fly.fill(0); this.grid.clear(); this.lo = this.N; this.hi = -1; this.mesh.geometry.instanceCount = 0; this.mesh.visible = false; }
}

/* ------------------------------------------------ the trees ------------------------------------------------ */
export class Flora {
  constructor(game) {
    this.g = game; this.ready = false; this.chunks = new Map(); this.fixed = new Map(); this.changed = new Map(); this.logs = []; this.solid = new Map(); this.wind = V(); this.jobs = []; this.o = null; this.t = 0; this.ray = new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.U = { uT: { value: 0 }, uWind: { value: this.wind }, uEye: { value: V(1e6, 0, 1e6) }, uR: { value: new THREE.Vector2(100, 14) }, uSunV: { value: V(0, 1, 0) }, uSunC: { value: new THREE.Color(1, 1, 1) }, uSnow: { value: 0 } }; this.hide = false; this.near = game.isMobile ? 85 : 150; this.capN = game.isMobile ? 70 : 170; this.farR = game.isMobile ? 1000 : 1700; this.dirty = true;
  }
  async load() {
    if (this.ready) return; const L = new THREE.TextureLoader(), get = (n, rep) => new Promise((r, j) => L.load(new URL(`./flora/${n}.webp`, import.meta.url).href, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapT = THREE.RepeatWrapping; r(t); }, undefined, j)); const [leaves, litter, bark, far] = await Promise.all([get('leaves'), get('litter'), get('bark', true), get('far')]); this.tex = { leaves, litter, bark, far };
    this.kind = {}; const cap = this.capN + 40; for (const [k, d] of Object.entries(TREES)) {
      const p = new Int16Array(bytes(d.p)), n = new Int8Array(bytes(d.n)), u = new Uint16Array(bytes(d.u)), c = new Uint8Array(bytes(d.c)), N = p.length / 3, P = new Float32Array(p.length), U = new Float32Array(u.length), C = new Float32Array(N * 4); for (let i = 0; i < p.length; i++) P[i] = p[i] / 32767 * d.s; for (let i = 0; i < u.length; i++) U[i] = u[i] / 65535 * d.us + d.um; for (let i = 0; i < N; i++) { C[i * 4] = c[i * 4] / 255; C[i * 4 + 1] = c[i * 4 + 1] / 255 * 1.2; C[i * 4 + 2] = c[i * 4 + 2]; C[i * 4 + 3] = c[i * 4 + 3] / 256; }
      const at = { position: new THREE.BufferAttribute(P, 3), normal: new THREE.BufferAttribute(n, 3, true), uv: new THREE.BufferAttribute(U, 2), aC: new THREE.BufferAttribute(C, 4) }, K = KIND[k], cn = K.pole ? 64 : cap, iA = new THREE.InstancedBufferAttribute(new Float32Array(cn * 4), 4), iB = new THREE.InstancedBufferAttribute(new Float32Array(cn * 4), 4), M = []; iA.setUsage(THREE.DynamicDrawUsage); iB.setUsage(THREE.DynamicDrawUsage); let im = null;
      for (const [idx, leafy] of [[d.b, false], [d.l, true]]) { const I = new Uint16Array(bytes(idx)); if (!I.length) continue; const g = new THREE.BufferGeometry(); for (const [a, b] of Object.entries(at)) g.setAttribute(a, b); g.setAttribute('iA', iA); g.setAttribute('iB', iB); g.setIndex(new THREE.BufferAttribute(I, 1)); const mt = K.pole ? poleMat(this) : treeMat(this, leafy ? leaves : bark, leafy, K.bark), m = new THREE.InstancedMesh(g, mt, cn); if (im) m.instanceMatrix = im; else im = m.instanceMatrix; im.setUsage(THREE.DynamicDrawUsage); m.customDepthMaterial = K.pole ? poleMat(this, true) : treeMat(this, leaves, leafy, 0, true); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.visible = false; this.g.scene.add(m); M.push(m); }
      this.kind[k] = { d, K, cap: cn, meshes: M, iA, iB, im, rings: d.rings, n: 0, close: 0 };
    }
    // pictures for the distance
    { const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); q.setIndex([0, 1, 2, 0, 2, 3]); this.fN = this.g.isMobile ? 7000 : 18000; this.fP = new THREE.InstancedBufferAttribute(new Float32Array(this.fN * 4), 4); this.fF = new THREE.InstancedBufferAttribute(new Float32Array(this.fN * 4), 4); q.setAttribute('iP', this.fP); q.setAttribute('iF', this.fF); q.instanceCount = 0;
      const m = new THREE.MeshLambertMaterial(); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.U, { uTex: { value: far }, uFar: { value: this.farR } });
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iP; attribute vec4 iF; uniform vec3 uEye; uniform vec2 uR; uniform float uFar; varying vec4 vFu;').replace('#include <beginnormal_vertex>', `vec2 dv = uEye.xz - iP.xz; float dd = max(length(dv), .01); vec3 rt = vec3(dv.y, 0., -dv.x) / dd, tc = normalize(uEye - iP.xyz - vec3(0., iP.w * .5, 0.)), cu = cross(tc, rt); if (cu.y < 0.) cu = -cu; vec3 upv = normalize(mix(vec3(0., 1., 0.), cu, clamp((abs(tc.y) - .3) * 1.6, 0., .85))); vec3 objectNormal = normalize(vec3(0., .75, 0.) + rt * position.x * 1.3 + tc * .35 + upv * (position.y - .5) * .5);`)
          .replace('#include <begin_vertex>', `float grow = 1. - smoothstep(uFar * .88, uFar, dd); vec3 transformed = iP.xyz + rt * position.x * iP.w * grow + (upv * (position.y - .5) + vec3(0., .5, 0.)) * iF.w * iP.w * grow - vec3(0., .12, 0.); vFu = vec4((iF.x + .004 + (iF.y > 1.5 ? 1. - uv.x : uv.x) * .992) * .25, (mod(iF.y, 2.) < .5 ? .5 : 0.) + (.004 + uv.y * .992) * .5, iF.z, 1. - smoothstep(uR.x - uR.y, uR.x, dd));`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uTex; uniform float uSnow; varying vec4 vFu; ${FADE}`).replace('#include <map_fragment>', '{ if (vFu.w > 0. && dith(gl_FragCoord.xy) >= 1. - vFu.w) discard; vec4 t = texture2D(uTex, vFu.xy); vec2 px = fwidth(vFu.xy * vec2(1024., 512.)); float lod = max(0., log2(max(px.x, px.y))); if (t.a * (1. + lod * .35) < .42) discard; diffuseColor.rgb = t.rgb * mix(vec3(1.06, 1.13, 1.03), vec3(1.41, 1.29, 1.10), vFu.z); if (uSnow > 0.) { float hi_ = texture2D(uTex, vFu.xy + vec2(0., .010)).a, l_ = dot(t.rgb, vec3(.3, .6, .1)); diffuseColor.rgb = mix(diffuseColor.rgb * .8, vec3(.78, .84, .93), uSnow * clamp(smoothstep(.025, .11, l_) * .72 + (1. - hi_) * .55, 0., .9)); } }').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
      }; m.customProgramCacheKey = () => 'florafar'; const e = this.far = new THREE.Mesh(q, m); e.frustumCulled = false; e.visible = false; this.g.scene.add(e); }
    // torn wood where something snapped
    { const P = []; for (let i = 0; i < 13; i++) { const a = i / 13 * 6.28 + (i % 3) * 0.2, r = 0.35 + (i % 4) * 0.19, h = 0.35 + ((i * 7) % 5) * 0.16, w = 0.2, x = Math.cos(a) * r, z = Math.sin(a) * r, tx = -Math.sin(a) * w, tz = Math.cos(a) * w, lx = x * 1.06, lz = z * 1.06; P.push(x - tx, 0, z - tz, x + tx, 0, z + tz, lx, h, lz, x + tx, 0, z + tz, x * 0.4, 0, z * 0.4, lx, h, lz, x * 0.4, 0, z * 0.4, x - tx, 0, z - tz, lx, h, lz); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); const m = this.spl = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide }), 220); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.visible = false; m.setColorAt(0, new THREE.Color(1, 1, 1)); this.g.scene.add(m); }
    this.litter = new Litter(this); this.ready = true;
  }

  /* ------ planting ------ */
  /** A map with countless trees gives a rule: o = { cell, at(i, j) -> null or { k, x, y, z, ry, s, sy } }. */
  scatter(o) { this.o = o; this.chunks.clear(); this.dirty = true; }
  plant(k, x, y, z, ry = 0, s = 1, o = {}) { const t = this.make({ k, x, y, z, ry, s, sy: s, ...o }, `p${k}${Math.round(x * 10)},${Math.round(z * 10)}`), c = `${Math.floor(x / CH)},${Math.floor(z / CH)}`; let L = this.fixed.get(c); if (!L) this.fixed.set(c, L = []); L.push(t); const q = this.chunks.get(c); if (q) q.push(t); this.dirty = true; return t; }
  make(q, key) { const t = q; t.key = key; t.K = KIND[t.k]; t.hi = 99; t.strip = 0; t.hp = t.K.hp * t.s ** 2; t.work = 0; t.lit = t.K.pole ? 1 : 0; t.yaw = new THREE.Quaternion().setFromAxisAngle(UP, t.ry || 0); t.h = (Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1; if (t.h < 0) t.h += 1; return t; }
  mat(t) { if (!t.M) { _q.copy(t.yaw); if (t.lean) _q.premultiply(t.lean); t.M = new THREE.Matrix4().compose(_p.set(t.x, t.y, t.z), _q, _s.set(t.s, t.sy, t.s)); } return t.M; }
  chunk(i, j) {
    const k = `${i},${j}`; let L = this.chunks.get(k); if (L) return L; L = []; const o = this.o; if (o) { const n = Math.round(CH / o.cell); for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const q = o.at(i * n + a, j * n + b); if (!q) continue; const key = `${i * n + a}:${j * n + b}`; L.push(this.changed.get(key) || this.make(q, key)); } } const F = this.fixed.get(k); if (F) L.push(...F); this.chunks.set(k, L); return L;
  }
  *around(x, z, r) { if (!(Math.abs(x) < 1e6 && Math.abs(z) < 1e6)) return; r = Math.min(r, 400); for (let i = Math.floor((x - r) / CH); i <= Math.floor((x + r) / CH); i++) for (let j = Math.floor((z - r) / CH); j <= Math.floor((z + r) / CH); j++) for (const t of this.chunk(i, j)) if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r) yield t; }
  get any() { return this.ready && !!(this.o || this.fixed.size || this.logs.length); }
  clear() {
    for (const t of [...this.solid.keys()]) this.soft(t); for (const l of this.logs.slice()) if (this.g.map.props.includes(l.prop)) this.g.map.removeProp(l.prop); this.logs.length = 0; this.chunks.clear(); this.fixed.clear(); this.changed.clear(); this.jobs.length = 0; this.o = null; this.dirty = true; if (!this.ready) return; for (const k of Object.values(this.kind)) for (const m of k.meshes) { m.count = 0; m.visible = false; } this.far.visible = false; this.spl.visible = false; this.litter.clear();
  }

  /* ------ solid trunks, only where something can touch them ------ */
  harden(t) {
    if (this.solid.has(t)) { this.solid.get(t).age = 0; return; } const K = t.K, top = Math.min(K.top, t.hi) * t.sy; if (top < 0.25) return; const g = this.g, r = K.r * t.s * (t.hi < 1 ? 1.25 : 1), h = (top + 0.3) / 2, q = _q.copy(t.yaw); if (t.lean) q.premultiply(t.lean); const c0 = this.trunk(t, Math.min(1.2, top / t.sy / 2)), o = V(c0[0] * t.s, h - 0.3, c0[1] * t.s).applyQuaternion(q);
    const c = g.world.createCollider(g.RAPIER.ColliderDesc.cylinder(h, r).setTranslation(t.x + o.x, t.y + o.y, t.z + o.z).setRotation(q).setFriction(0.8).setCollisionGroups(igroups(GROUP.STATIC, FULL))); g.colliderInfo.set(c.handle, { type: 'static', surface: K.pole ? 'metal' : 'wood', tree: t }); this.solid.set(t, { c, age: 0 });
  }
  soft(t) { const e = this.solid.get(t); if (!e) return; this.g.colliderInfo.delete(e.c.handle); if (e.c.isValid()) this.g.world.removeCollider(e.c, false); this.solid.delete(t); }
  /** The middle of the trunk at a height, in the tree's own measure. */
  trunk(t, y) { const R = this.kind[t.k].rings; for (let i = 1; i < R.length; i++) if (y <= R[i][0] || i === R.length - 1) { const a = R[i - 1], b = R[i], f = clamp((y - a[0]) / (b[0] - a[0]), 0, 1); return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f]; } return [0, 0, t.K.r]; }
  before(h) {
    if (!this.any) return; const g = this.g, now = g.simTime; this.t -= h; const slow = this.t <= 0; if (slow) this.t = 0.12; const near = (x, y, z, r) => { for (const t of this.around(x, z, Math.min(r, 90))) if (y < t.y + t.K.h * t.sy + 14 && y > t.y - 10) this.harden(t); };
    if (slow) { for (const [t, e] of this.solid) if ((e.age += 0.12) > 2.5) this.soft(t); const p = g.player.position; near(p.x, p.y, p.z, 26); for (const q of g.map.props) if (!q.car && !q.still && q.body.isValid() && q.body.isDynamic() && !q.body.isSleeping()) { const b = q.body.translation(), v = q.body.linvel(); near(b.x, b.y, b.z, 3 + (q.size ? q.size.length() * 0.5 : 1) + Math.hypot(v.x, v.z) * 0.3); } for (const n of g.characters.npcs) if (n.root) near(n.root.position.x, n.root.position.y, n.root.position.z, 4); }
    for (const c of g.vehicles.cars.list) { if (c.rail || !c.body.isValid() || (c.body.isSleeping() && !slow)) continue; const v = c.body.linvel(), sp = Math.hypot(v.x, v.y, v.z); if (!slow && sp < 14) continue; const b = c.body.translation(), span = (c.S.L || 5) * 0.5 + (c.isAir ? c.S.half || c.S.L * 0.5 : 0), ahead = sp * 0.2; if (g.map.ground && b.y - g.map.ground(b.x, b.z) > 60) continue; near(b.x + v.x * 0.1, b.y, b.z + v.z * 0.1, span + 5 + ahead); if (sp > 6) this.brush(c, v, sp, h, span); }
    for (const l of this.logs) this.watch(l, h, now); this.wrap(h);
  }
  /** Leaves and thin branches lash at whatever flies or drives through the crown, and come off. */
  brush(c, v, sp, h, span) {
    if (!c.R || !c.R.length) return; const b = c.body.translation(), P = []; if (c.isAir) for (const s of c.sec) { if (!s.on || s.e.kind === 'gear') continue; const w = c.wp([(s.e.lo[0] + s.e.hi[0]) / 2, (s.e.lo[1] + s.e.hi[1]) / 2, (s.e.lo[2] + s.e.hi[2]) / 2], [0, 0, 0]); P.push([w[0], w[1], w[2], Math.max(s.e.hi[0] - s.e.lo[0], s.e.hi[2] - s.e.lo[2]) * 0.4]); } else P.push([b.x, b.y + (c.S.H || 1.5) * 0.6, b.z, (c.S.L || 4) * 0.4]);
    for (const t of this.around(b.x, b.z, span + 6)) { if (t.K.pole || t.hi < 2 || t.strip > 0.93) continue; const C = t.K.crown, cx = t.x + C[0] * t.s, cy = t.y + C[1] * t.sy, cz = t.z, rx = C[3] * t.s, ry = C[4] * t.sy; for (const [x, y, z, r] of P) { const d = ((x - cx) / (rx + r)) ** 2 + ((y - cy) / (ry + Math.min(r, 1))) ** 2 + ((z - cz) / (rx + r)) ** 2; if (d > 1) continue; this.rip(t, (1.2 - d) * Math.min(1, sp / 30) * h * 3.2, v.x * 0.55, v.y * 0.4 + 1, v.z * 0.55, 10); if (this.g.simTime > (t.rustle || 0)) { t.rustle = this.g.simTime + 0.25; this.rustle(V(cx, cy, cz), Math.min(1, sp / 25)); } const J = Math.min(c.mass * 0.02 * sp, 140 * rx * ry * (sp / 30) ** 2) * h * 60 * 0.12; c.body.applyImpulseAtPoint({ x: -v.x / sp * J, y: -v.y / sp * J, z: -v.z / sp * J }, { x, y, z }, true); break; } }
  }

  /* ------ breaking ------ */
  touch(t) { if (!this.changed.has(t.key)) this.changed.set(t.key, t); t.M = null; this.dirty = true; }
  /** A push from a vehicle: j is what the trunk took in this step, w the work done on it. */
  shove(t, j, w, at, dir, car, r) {
    if (t.goneT) return; const E = t.K.E * t.s ** 2.5; t.work += w; if (w > 0 && t.work > E) { this.fell(t, at, dir, car, r); return; }
    if (t.work > E * 0.08 && w > 0) { const a = Math.min(t.K.pole ? 0.42 : 0.16, 0.5 * (t.work / E) * (t.K.pole ? 0.8 : 0.3)); if (a > (t.bend || 0) + 0.004) { t.bend = a; const ax = V(dir.z, 0, -dir.x).normalize(); t.lean = new THREE.Quaternion().setFromAxisAngle(ax, a); this.touch(t); this.soft(t); this.harden(t); } }
    if (j > 200 && this.g.simTime > (t.shakeT || 0)) { t.shakeT = this.g.simTime + 0.3; if (!t.K.pole) this.rip(t, clamp(j / 90000, 0.004, 0.06), dir.x * 1.5, 0.5, dir.z * 1.5, 14); this.knock(t, at, clamp(j / 6000, 0.15, 1)); }
  }
  fell(t, at, dir, car = null, row = null) {
    const y = clamp((at.y - t.y) / t.sy, 0.15, 90), v = car ? V(car.st[0], car.st[1], car.st[2]) : V(), sp = v.length(), cut = this.ringAt(t, y, t.hi); if (cut < 0) return; const lg = this.snap(t, cut, dir, sp * 0.42, car); if (car && row && sp > 8) this.wound(car, row, t, lg, sp, dir);
  }
  /** Which height it gives at: the closest ring of the model, with something left above it. */
  ringAt(o, y, hi, lo = -99) { const R = this.kind[o.k].rings; let b = -1, d = 9e9; R.forEach((r, i) => { if (r[0] < Math.max(0.12, lo + 0.45) || r[0] > Math.min(hi, o.K.h) - 0.7 || i > R.length - 2) return; const e = Math.abs(r[0] - y); if (e < d) { d = e; b = i; } }); return b; }
  /** What the vehicle pays for it: a wing that meets a trunk is opened up or taken off. */
  wound(car, r, t, lg, sp, dir) {
    if (!car.isAir || r.s === undefined) return; const S = car.S, sec = car.sec[S.sec[r.s]], m = lg ? lg.m : 200, k = m * sp / ((sec ? sec.m : 500) * 55 + 1); if (!sec || !sec.on) return; const p = Math.min(0.9, t.K.r * t.s * 2 + sp * 0.004); if (car.dentFrom) car.dentFrom(r.px, r.py, r.pz, -dir.x, -dir.y, -dir.z, p, Math.max(0.8, t.K.r * t.s * 5)); if ((sec.e.kind === 'wing' || sec.e.kind === 'fin' || sec.e.kind === 'rotor' || sec.e.kind === 'pod') && k > (t.K.pole ? 0.7 : 0.9) * rand(0.7, 1.3)) this.jobs.push(() => { if (car.body.isValid() && sec.on) car.tear(S.sec[r.s], clamp(k * 0.4, 0.3, 1)); });
  }
  /** Cut a standing tree at ring i: the top becomes a body of its own. */
  snap(t, i, dir, sp, car) {
    const K = t.K, R = this.kind[t.k].rings[i], cut = R[0], hi = t.hi, M = this.mat(t).clone(), q = _q.copy(t.yaw); if (t.lean) q.premultiply(t.lean); this.soft(t); t.hi = cut + 0.05; t.top = [R[1], R[2]]; t.work = 0; t.hp = K.hp * 1e3; t.lit = 0; this.touch(t); this.dress(t); const strip = t.strip, L = this.log({ k: t.k, K, s: t.s, sy: t.sy, lo: cut - 0.05, hi, strip, bot: [R[1], R[2]], topc: hi < 90 ? t.top0 : null, h: t.h }, M, q.clone(), dir, sp, car); t.top0 = t.top; const p = V(R[1], cut, R[2]).applyMatrix4(M);
    this.crack(p, K, t.s, 1); if (K.pole) { const g = this.g; g.destruction.sparks(p, V(0, 1, 0), 14); const a = V(...K.arm).applyMatrix4(M); if (g.simTime > 0.5) { g.destruction.sparks(a, V(0, 0.4, 0), 24); if (g.audio.ready) { g.audio.noiseHit(a, 'highpass', 3500, 0.8, 0.5, 0.18, { delay: 0.05 }); g.audio.tone(a, 'sawtooth', 120, 90, 0.25, 0.22, 0.04); } } if (t.off) t.off(); } else { this.rip(L, 0.10 + Math.min(0.3, sp * 0.02), dir.x * sp * 0.8, 1.5, dir.z * sp * 0.8, 60); this.chips(p, dir, K, 10 + sp); } if (!K.pole && t.y > -500 && cut * t.sy > 1.2) this.harden(t); return L;
  }
  /** The part that comes away. */
  log(o, M, q, dir, sp, car, lin, ang) {
    const g = this.g, D = g.RAPIER.ColliderDesc, K = o.K, a = Math.max(0, o.lo), b = Math.min(o.hi, K.top + (K.pole ? 0 : 0.6)), top = Math.min(o.hi, K.h), midY = (a + Math.max(b, a + 0.4)) / 2, c0 = this.trunk(o, midY), mid = V(c0[0], midY, c0[1]), descs = [], w = []; o.mid = mid; const n = Math.max(1, Math.round((b - a) / (K.pole ? 6 : 2.6)));
    for (let i = 0; i < n; i++) { const y0 = a + (b - a) * i / n, y1 = a + (b - a) * (i + 1) / n, c = this.trunk(o, (y0 + y1) / 2), r = Math.max(0.05, c[2] * o.s), h = Math.max(0.1, (y1 - y0) / 2 * o.sy); descs.push(D.cylinder(h, r).setTranslation((c[0] - mid.x) * o.s, ((y0 + y1) / 2 - midY) * o.sy, (c[1] - mid.z) * o.s)); w.push(r * r * h * 2); }
    const vol = w.reduce((x, y) => x + y, 0); let part = vol * Math.PI * (K.pole ? 0 : 750); if (K.pole) part = K.m * o.s ** 3 * (top - a) / K.h; const own = w.map((x) => x / vol * part); let crown = 0;
    if (!K.pole && o.hi > K.crown[1] - 0.8) { const C = K.crown, f = clamp((C[1] + C[4] - Math.max(o.lo, C[1] - C[4])) / (2 * C[4]), 0.15, 1); crown = K.m * o.s ** 3 * 0.38 * f; const put = (d, x, y, z, m) => { descs.push(d.setTranslation((x - mid.x) * o.s, (y - midY) * o.sy, (z - mid.z) * o.s)); own.push(m); }; if (o.k === 'oak') for (const [x, y, z, r] of [[0.8, 4.4, 0.6, 1.1], [-0.9, 4.5, 0.3, 1.05], [0.1, 4.6, -1.0, 1.05], [0, 5.6, 0, 1.0]]) { if (y > o.lo && y < o.hi) put(D.ball(r * o.s), x, y, z, crown / 4); } else if (o.k === 'spruce') { const y0 = Math.max(o.lo, 1.4), y1 = Math.min(o.hi, 8.8); if (y1 - y0 > 0.6) put(D.cone((y1 - y0) / 2 * o.sy, 0.95 * (1 - (y0 - 1.4) / 9) * o.s), 0, (y0 + y1) / 2, 0, crown); } else if (o.k === 'birch') { for (const y of [3.6, 5.2, 6.8]) if (y > o.lo && y < o.hi) put(D.ball(0.62 * o.s), 0, y, 0, crown / 3); } else if (o.hi > 6.3) put(D.ball(0.9 * o.s), 0.55, 6.4, 0, crown); }
    else if (K.pole && o.hi > K.arm[1]) { descs.push((o.k === 'lamp' ? D.cuboid(0.14 * o.s, 0.06 * o.s, 0.9 * o.s) : D.cuboid(2.5 * o.s, 0.45 * o.s, 0.4 * o.s)).setTranslation((K.arm[0] - mid.x) * o.s, (K.arm[1] - midY) * o.sy, (K.arm[2] - mid.z) * o.s)); own.push(part * 0.16); }
    const m = o.m = own.reduce((x, y) => x + y, 0), pos = mid.clone().applyMatrix4(M), Lh = (top - a) * o.sy, u = Math.min(7, sp), wv = Math.min(2.6, u * 5 / Math.max(2, Lh)) , side = V().crossVectors(dir, UP); if (!lin) { lin = dir.clone().setY(0).multiplyScalar(u * 0.55); lin.y = Math.min(2.5, u * 0.22); ang = sp > 4 ? side.multiplyScalar(wv) : side.multiplyScalar(-0.22); }
    const p = g.map.addFragment({ from: { kind: K.pole ? 'pole_part' : 'log' }, descs, mass: m, phys: K.pole ? 'metal' : 'wood', pos, quat: q, lin, ang, size: V(K.r * 2.4 * o.s, Lh, K.r * 2.4 * o.s) }); p.cols.forEach((c, i) => { if (own[i] !== undefined) c.setMass(own[i]); if (i >= n) c.setFriction(1.1); }); p.body.recomputeMassPropertiesFromColliders(); p.body.setAngularDamping(0.35); p.body.setSoftCcdPrediction(0.25); p.name = `${NAMES[o.k]} ${K.pole ? '' : 'Trunk'}`.trim(); p.log = o; o.prop = p; o.pv = V(lin.x, lin.y, lin.z); o.born = g.simTime; if (car) { p.pass = car.prop; p.passT = g.simTime + 0.7; }
    p.onRemove = () => { const i = this.logs.indexOf(o); if (i >= 0) this.logs.splice(i, 1); this.dirty = true; }; this.logs.push(o); this.dress(o); this.dirty = true; const lim = g.isMobile ? 26 : 70; if (this.logs.length > lim) { const old = this.logs.find((x) => x.prop.body.isDynamic() && x !== o && x.prop.body.isSleeping()); if (old) old.prop.body.setBodyType(g.RAPIER.RigidBodyType.Fixed, false); } return o;
  }
  /** Splinters at both faces of a break. */
  dress(o) { o.sp = []; const add = (c, y, dn, r) => o.sp.push(new THREE.Matrix4().compose(V(c[0], y, c[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(dn ? Math.PI : 0, rand(0, 6), 0)), V(r, r * (o.K.pole ? 0.7 : 1.15), r))); if (o.hi < 90) { const c = this.trunk(o, o.hi); add(c, o.hi - 0.03, false, c[2]); } if (o.lo > 0) { const c = this.trunk(o, o.lo); add(c, o.lo + 0.03, true, c[2]); } }
  bodyMat(o, out = new THREE.Matrix4()) { const b = o.prop.body, t = b.translation(), q = b.rotation(); return out.compose(_p.set(t.x, t.y, t.z), _q.set(q.x, q.y, q.z, q.w), _s.set(o.s, o.sy, o.s)).multiply(_n.makeTranslation(-o.mid.x, -o.mid.y, -o.mid.z)); }
  /** A falling trunk that lands hard sheds leaves, throws up dust and may break again. */
  watch(l, h, now) {
    const b = l.prop.body; if (!b.isValid() || b.isSleeping()) return; const v = b.linvel(), w = b.angvel(), d = Math.hypot(v.x - l.pv.x, v.y - l.pv.y + 9.81 * h * 0.5, v.z - l.pv.z) + Math.abs(Math.hypot(w.x, w.y, w.z) - (l.pw || 0)) * (l.hi < 90 ? 0.5 : 1.4), age = now - l.born; l.pv.set(v.x, v.y, v.z); l.pw = Math.hypot(w.x, w.y, w.z); l.moved = true;
    if (age < 0.15 || d < 1.1 || now < (l.nextT || 0)) return; l.nextT = now + 0.18; const p = b.translation(), k = clamp(d / 8, 0.1, 1); if (!l.K.pole) this.rip(l, 0.05 + k * 0.22, v.x * 0.4, 1.2 + k * 2, v.z * 0.4, 70); this.thud(p, l, k); if (this.g.fx.dust && k > 0.2) for (let i = 0; i < 6 * k + 2; i++) { const M = this.bodyMat(l, _m), y = rand(Math.max(0, l.lo), Math.min(l.hi, l.K.h)); _v.set(0, y, 0).applyMatrix4(M); this.g.fx.dust.spawn({ x: _v.x, y: _v.y + 0.1, z: _v.z, vx: rand(-1, 1), vy: rand(0.4, 1.4), vz: rand(-1, 1), life: rand(1, 2.2), s0: 0.5, s1: rand(1.6, 3), a0: 0.3 * k, a1: 0, color: [0.62, 0.55, 0.42] }); }
    if (d > 7.5 && !l.K.pole) this.jobs.push(() => this.split(l, rand(0.3, 0.7)));
  }
  /** Break a loose trunk in two. */
  split(l, f, dir = null) {
    if (!this.logs.includes(l) || !l.prop.body.isValid() || this.logs.length > (this.g.isMobile ? 30 : 80)) return false; const a = Math.max(0, l.lo), b = Math.min(l.hi, l.K.top); const i = this.ringAt(l, a + (b - a) * f, l.hi, a); if (i < 0) return false; const R = this.kind[l.k].rings[i], M = this.bodyMat(l), B = l.prop.body, q = B.rotation(), lv = B.linvel(), av = B.angvel(), wv = V(av.x, av.y, av.z), base = { k: l.k, K: l.K, s: l.s, sy: l.sy, strip: l.strip, h: l.h }, C = V(B.translation().x, B.translation().y, B.translation().z), hi = l.hi, lo = l.lo; this.g.map.removeProp(l.prop);
    for (const o of [{ ...base, lo, hi: R[0] + 0.05 }, { ...base, lo: R[0] - 0.05, hi }]) { const y = (Math.max(0, o.lo) + Math.min(o.hi, l.K.top)) / 2, at = V(0, y, 0).applyMatrix4(M).sub(C), v = V(lv.x, lv.y, lv.z).add(V().crossVectors(wv, at)); if (dir) v.addScaledVector(dir, rand(0.3, 1)); this.log(o, M, new THREE.Quaternion(q.x, q.y, q.z, q.w), V(1, 0, 0), 0, null, v, wv.clone()); } const p = V(R[1], R[0], R[2]).applyMatrix4(M); this.crack(p, l.K, l.s, 0.8); this.chips(p, dir || UP, l.K, 10); return true;
  }
  /** Tear off a share of the leaves; they start where they grew. */
  rip(o, amount, vx, vy, vz, most = 40) {
    if (o.K.pole || !this.ready) return; const a = o.strip, b = o.strip = Math.min(0.97, a + amount), g = this.g; if (o.key !== undefined) { if (!this.changed.has(o.key)) this.changed.set(o.key, o); } this.dirty = true; if ((o.lo > -50 ? _v.copy(o.prop.body.translation()) : _v.set(o.x, o.y, o.z)).distanceTo(g.camera.position) > 220) return; const M = o.lo > -50 ? this.bodyMat(o, new THREE.Matrix4()) : this.mat(o), lf = o.K.leaf, Lt = this.litter, big = g.isMobile ? 2 : 4, L = []; for (const c of this.kind[o.k].d.cards) if (c[4] >= a && c[4] < b && c[1] < o.hi && c[1] > (o.lo ?? -99)) L.push(c); const step = Math.max(1, L.length / most);
    for (let i = 0; i < L.length; i += step) { const c = L[i | 0]; _w.set(c[0], c[1], c[2]).applyMatrix4(M); const e = () => rand(-1, 1) * c[3] * 0.4 * o.s, p = () => rand(-1.6, 1.6); if (lf === 3) { for (let k = 0; k < big * 6; k++) Lt.put(3, _w.x + e(), _w.y + e(), _w.z + e(), vx * rand(0.3, 1) + p(), vy * rand(0, 1.4) + p(), vz * rand(0.3, 1) + p(), rand(0.25, 0.5)); Lt.put(7, _w.x, _w.y, _w.z, vx * 0.6 + p(), vy, vz * 0.6 + p(), 2.2 * o.s); continue; } Lt.put(4 + lf, _w.x, _w.y, _w.z, vx * rand(0.4, 1) + p(), vy * rand(0.2, 1.2) + p() * 0.6, vz * rand(0.4, 1) + p(), c[3] * o.s * rand(0.5, 0.85)); for (let k = 0; k < big; k++) Lt.put(lf, _w.x + e(), _w.y + e(), _w.z + e(), vx * rand(0.3, 1.1) + p(), vy * rand(0.2, 1.5) + p(), vz * rand(0.3, 1.1) + p(), lf === 2 ? rand(0.14, 0.24) : lf === 1 ? rand(0.07, 0.12) : rand(0.1, 0.17)); }
  }

  /* ------ other ways to hurt one ------ */
  /** A bullet, a blow or a kick on a trunk. e: joules. */
  struck(t, at, dir, e, tool) {
    const K = t.K, edge = tool === 'edge', k = edge ? 1 : tool === 'bullet' ? 0.18 : 0.35; if (K.pole ? edge || e > 60 : true) this.knock(t, at, clamp(e / 400, 0.1, 0.8)); if (!K.pole) { this.chips(at, dir.clone().negate(), K, edge ? 8 : 3); this.rip(t, clamp(e / 60000, 0.001, 0.02), dir.x, 0.2, dir.z, 5); } t.hp -= e * k * (K.pole && edge ? 0.25 : 1); if (t.hp <= 0) this.jobs.push(() => { if (t.hi < 1) return; const i = this.ringAt(t, clamp((at.y - t.y) / t.sy, 0.2, 90), t.hi); if (i >= 0) this.snap(t, i, V(dir.x, 0, dir.z).normalize(), 0.5, null); });
  }
  hitLog(p, h) { const l = p.log, e = h.energy || h.joules || (h.mass ? 0.5 * h.mass * h.speed ** 2 : 80), at = h.point; if (!l.K.pole) { this.chips(at, h.dir.clone().negate(), l.K, h.tool === 'edge' ? 8 : 3); this.rip(l, clamp(e / 30000, 0.002, 0.05), h.dir.x, 1, h.dir.z, 8); } else this.g.destruction.sparks(at, h.dir.clone().negate(), 5); this.knock(l, at, clamp(e / 500, 0.1, 0.8)); l.dm = (l.dm || 0) + e * (h.tool === 'edge' ? 1 : h.tool === 'blast' || h.tool === 'impact' ? 0.5 : 0.08); if (l.dm > l.K.hp * l.s ** 2 * 0.8) { l.dm = 0; const y = V(at.x, at.y, at.z).applyMatrix4(this.bodyMat(l).invert()).y, a = Math.max(0, l.lo), b = Math.min(l.hi, l.K.top); this.jobs.push(() => this.split(l, clamp((y - a) / Math.max(0.1, b - a), 0.1, 0.9), h.dir)); } return { ok: true }; }
  /** Something heavy and loose ran into a trunk. */
  bump(t, j, v, at) { if (j < 60) return; const e = 0.5 * j * Math.max(1, v), d = V(at.vx || 0, 0, at.vz || 0); if (d.lengthSq() < 0.01) d.set(rand(-1, 1), 0, rand(-1, 1)); d.normalize(); this.rip(t, clamp(e / 200000, 0.002, 0.08), d.x * 2, 1, d.z * 2, 12); t.work += e * 0.6; this.knock(t, at, clamp(e / 3000, 0.1, 1)); if (t.work > t.K.E * t.s ** 2.5) this.jobs.push(() => { const i = this.ringAt(t, clamp((at.y - t.y) / t.sy, 0.2, 90), t.hi); if (i >= 0) this.snap(t, i, d, Math.min(8, v * 0.4), null); }); }
  blast(pos, power, radius) {
    if (!this.any) return; const R = radius * 1.9; this.litter.stir(pos.x, pos.y, pos.z, radius * 1.4, 0, 5 * Math.sqrt(power), 0, 260); let n = 0; const big = this.g.isMobile ? 14 : 40, L = [...this.around(pos.x, pos.z, R)].map((t) => [Math.hypot(t.x - pos.x, t.z - pos.z), t]).sort((a, b) => a[0] - b[0]);
    for (const [d, t] of L) { const f = Math.max(0, 1 - d / R), dir = V(t.x - pos.x, 0, t.z - pos.z).normalize(), hy = pos.y - t.y; if (hy > t.K.h * t.sy + radius) continue; const p = power * f * f; this.rip(t, clamp(p * 0.9, 0, 0.95), dir.x * 14 * f * Math.sqrt(power), 5 * f, dir.z * 14 * f * Math.sqrt(power), n < 8 ? 50 : 14); const need = t.K.E * t.s ** 2.5 / 42000; if (p > need && t.hi > 1 && n < big) { n++; const i = this.ringAt(t, clamp(hy / t.sy + rand(0, 0.8), 0.25, 5), t.hi); if (i >= 0) this.jobs.push(() => { if (t.hi > 1) this.snap(t, i, dir, Math.min(16, 5 + p * 5), null); }); } }
    for (const l of this.logs) if (l.prop.body.isValid()) { const c = l.prop.body.translation(), d = Math.hypot(c.x - pos.x, c.y - pos.y, c.z - pos.z); if (d < radius) this.rip(l, 0.5 * (1 - d / radius), (c.x - pos.x) * 2, 4, (c.z - pos.z) * 2, 30); if (d < radius * 0.5 && power > 0.8) this.jobs.push(() => this.split(l, rand(0.3, 0.7))); }
  }
  /** A shot through a crown knocks a few leaves off. */
  shot(a, b) { if (!this.any) return; const d = _w.copy(b).sub(a), L = Math.min(d.length(), 160); if (L < 0.5) return; d.normalize(); const mx = a.x + d.x * L / 2, mz = a.z + d.z * L / 2; let n = 0; const dir = d.clone(), from = V(a.x, a.y, a.z); for (const t of this.around(mx, mz, L / 2 + 4)) { if (t.K.pole || t.hi < 2 || t.strip > 0.95 || n > 4) continue; const C = t.K.crown, c = V(t.x + C[0] * t.s, t.y + C[1] * t.sy, t.z), k = clamp(c.clone().sub(from).dot(dir), 0, L), p = from.clone().addScaledVector(dir, k), q = ((p.x - c.x) ** 2 + (p.z - c.z) ** 2) / (C[3] * t.s) ** 2 + ((p.y - c.y) / (C[4] * t.sy)) ** 2; if (q > 1) continue; n++; const lf = t.K.leaf; for (let i = 0; i < 3; i++) this.litter.put(lf, p.x + rand(-0.3, 0.3), p.y + rand(-0.3, 0.3), p.z + rand(-0.3, 0.3), dir.x * 3 + rand(-1, 1), rand(0, 1), dir.z * 3 + rand(-1, 1), lf === 3 ? 0.35 : 0.13); t.strip = Math.min(0.97, t.strip + 0.004); if (!this.changed.has(t.key)) this.changed.set(t.key, t); this.dirty = true; } }

  /* ------ noises and bits ------ */
  get snd() { const a = this.g.audio; return a && a.ready && a.ctx ? a : null; }
  crack(p, K, s, k) { const a = this.snd; if (!a) return; if (K.pole) { this.g.destruction.sound('metal', p, 1); a.tone(p, 'triangle', 310 / s, 180 / s, 0.5 * k, 0.9); a.noiseHit(p, 'bandpass', 900, 2, 0.7 * k, 0.3); return; } for (let i = 0; i < 6; i++) a.noiseHit(p, 'bandpass', rand(700, 2400) / s, 2.4, (0.95 - i * 0.12) * k, rand(0.03, 0.09), { delay: i * rand(0.02, 0.07), reverb: 0.3 }); a.noiseHit(p, 'lowpass', 420 / s, 0.8, 0.9 * k, 0.3, { reverb: 0.3 }); for (let i = 0; i < 4; i++) a.tone(p, 'sawtooth', rand(150, 260) / s, rand(80, 130) / s, 0.10 * k, rand(0.08, 0.2), 0.1 + i * 0.13); }
  rustle(p, k) { const a = this.snd; if (!a) return; a.noiseHit(p, 'highpass', 2600, 0.5, 0.4 * k, 0.4); a.noiseHit(p, 'bandpass', 5200, 0.7, 0.3 * k, 0.3, { delay: 0.07 }); }
  thud(p, l, k) { const a = this.snd; if (!a) return; if (l.K.pole) { a.tone(p, 'triangle', 420, 260, 0.5 * k, 0.8); a.tone(p, 'sine', 1180, 900, 0.25 * k, 0.6); a.noiseHit(p, 'bandpass', 1500, 1.5, 0.6 * k, 0.15); return; } a.noiseHit(p, 'lowpass', 190, 0.8, 1 * k, 0.4, { reverb: 0.25 }); a.tone(p, 'sine', 75, 38, 0.8 * k, 0.3); this.rustle(p, k); }
  knock(t, at, k) { const a = this.snd; if (!a) return; if (t.K.pole) { a.tone(at, 'triangle', 520, 400, 0.35 * k, 0.5); a.noiseHit(at, 'bandpass', 2100, 2, 0.5 * k, 0.05); } else { a.noiseHit(at, 'bandpass', 520, 1.6, 0.9 * k, 0.07); a.tone(at, 'sine', 170, 95, 0.5 * k, 0.09); if (k > 0.3) this.rustle(at, k * 0.6); } }
  chips(p, d, K, n) { const B = this.g.destruction && this.g.destruction.bits; if (B) B.burst('chip', Math.min(26, n | 0), p, V(d.x * 2, 1.6 + (d.y || 0), d.z * 2), 2.1, 0.028, K.wood, 0.12); }

  /* ------ once a frame ------ */
  wrap() { if (this.jobs.length) { const L = this.jobs.splice(0, 3); for (const f of L) f(); } }
  update(dt) {
    if (!this.ready) return; const g = this.g, A = g.air, c = g.camera.position; this.U.uT.value += dt; if (A && A.speed) { const w = A.at(c.x, c.y, c.z); this.wind.set(w[0], 0, w[2]); } else this.wind.set(0.35, 0, 0.25); if (g.map.sunDir) this.sunD = g.map.sunDir; if (g.map.sun) this.U.uSunC.value.copy(g.map.sun.color).multiplyScalar(g.map.sun.intensity);
    for (const v of g.vehicles.cars.list) { if (!v.body.isValid() || (v.body.isSleeping() && !v.hover)) continue; const l = v.body.linvel(), sp = Math.hypot(l.x, l.z), t = v.body.translation(); if (Math.hypot(t.x - c.x, t.z - c.z) > 90) continue; const gy = g.map.ground ? g.map.ground(t.x, t.z) : 0; if (v.hover && v.on && t.y - gy < 14) this.litter.stir(t.x, gy, t.z, 9, 0, 3.5, 0, 8); else if (sp > 4 && t.y - gy < 3) this.litter.stir(t.x - l.x / sp * (v.S.L || 4) * 0.4, gy, t.z - l.z / sp * (v.S.L || 4) * 0.4, (v.S.W || 1.8) * 0.8, l.x * 0.45, Math.min(5, sp * 0.16), l.z * 0.45, 6); }
    // a strong wind picks leaves off the trees around by itself
    if (this.any && this.wind.length() > 9 && (this.gust = (this.gust || 0) - dt * this.wind.length() / 12) < 0) { this.gust = rand(0.05, 0.25); const a = rand(0, 6.28), r = rand(4, 55); let near = null, d = 1e9; for (const t of this.around(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 26)) { const q = Math.hypot(t.x - c.x, t.z - c.z); if (!t.K.pole && t.hi > 90 && t.strip < 0.6 && q < d) { d = q; near = t; } } if (near) { const C = near.K.crown; for (let i = 0; i < 4; i++) this.litter.put(near.K.leaf, near.x + rand(-1, 1) * C[3] * near.s, near.y + (C[1] + rand(-1, 1) * C[4]) * near.sy, near.z + rand(-1, 1) * C[3] * near.s, this.wind.x * 0.5, rand(0, 1), this.wind.z * 0.5, near.K.leaf === 3 ? 0.3 : near.K.leaf === 2 ? 0.18 : 0.12); } }
    this.litter.update(dt); this.any && this.build(c);
  }
  /** The list of far pictures: a few new squares of land each frame, all of them while a map loads. */
  build(c, all) {
    const R = this.farR, i0 = Math.floor(c.x / CH), j0 = Math.floor(c.z / CH), k = `${i0},${j0}`; if (!this.o && !this.fixed.size) return; if (this.at !== k || this.dirtyFar !== this.changed.size || this.missing || this.refar) {
      this.at = k; this.dirtyFar = this.changed.size; this.refar = false; const n = Math.ceil(R / CH), W = []; if (this.o) { for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(i, j) * CH; if (d < R + CH) W.push([d, i0 + i, j0 + j]); } W.sort((a, b) => a[0] - b[0]); } else for (const q of this.fixed.keys()) { const [a, b] = q.split(',').map(Number); W.push([Math.hypot(a - i0, b - j0) * CH, a, b]); } let left = all ? 1e9 : 5, m = 0, gap = false; const P = this.fP.array, F = this.fF.array;
      for (const [, a, b] of W) { if (!this.chunks.has(`${a},${b}`)) { if (left-- <= 0) { gap = true; continue; } } for (const t of this.chunk(a, b)) { if (t.K.pole || t.hi < 90 || t.strip > 0.25 || m >= this.fN) continue; const q = m * 4, D = this.kind[t.k].d; P[q] = t.x; P[q + 1] = t.y; P[q + 2] = t.z; P[q + 3] = D.far * t.s; F[q] = t.K.leaf; F[q + 1] = (t.h * 97 | 0) % 4; F[q + 2] = t.h; F[q + 3] = t.sy / t.s; m++; } } this.missing = gap; for (const a of [this.fP, this.fF]) { a.clearUpdateRanges(); a.addUpdateRange(0, m * 4); a.needsUpdate = true; } this.far.geometry.instanceCount = m; this.far.visible = m > 0; if (this.chunks.size > W.length * 2.5) { const keep = new Set(W.map(([, a, b]) => `${a},${b}`)); for (const q of this.chunks.keys()) if (!keep.has(q)) this.chunks.delete(q); }
    }
  }
  /** Choose the models to draw for a camera about to look. */
  fill(cam) {
    if (!this.ready || !this.any) return; if (this.hide) { for (const k of Object.values(this.kind)) { k.n = k.close = 0; for (const m of k.meshes) m.visible = false; } this.far.visible = false; return; } const e = _c.setFromMatrixPosition(cam.matrixWorld), g = this.g; this.U.uEye.value.copy(e); if (this.sunD) this.U.uSunV.value.copy(this.sunD).transformDirection(cam.matrixWorldInverse); const K = this.kind; _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const see = (t, d) => { if (d < 48) return true; const h = t.K.h * t.sy; _b.center.set(t.x, t.y + h / 2, t.z); _b.radius = h * 0.62; return _f.intersectsSphere(_b); };
    const L = [], alt = g.map.ground ? Math.max(0, e.y - g.map.ground(e.x, e.z)) : 0, R0 = Math.max(0, this.near - alt * 0.6), poles = []; if (R0 > 5) for (const t of this.around(e.x, e.z, R0)) { if (t.K.pole) continue; const d = Math.hypot(t.x - e.x, t.z - e.z); if (see(t, d)) L.push([d, t]); } L.sort((a, b) => a[0] - b[0]); let R = R0; if (L.length > this.capN) { R = L[this.capN][0]; L.length = this.capN; } this.U.uR.value.set(Math.max(1, R), Math.min(16, R * 0.2 + 0.5));
    for (const t of this.changed.values()) { if (t.K.pole) continue; const d = Math.hypot(t.x - e.x, t.z - e.z); if ((t.hi < 90 || t.strip > 0.25) && d >= R && d < 700 && see(t, d)) L.push([d, t]); } for (const F of this.fixed.values()) for (const t of F) if (t.K.pole) { const d = Math.hypot(t.x - e.x, t.z - e.z); if (d < 900 * t.s && see(t, d)) poles.push([d, t]); } poles.sort((a, b) => a[0] - b[0]);
    for (const k of Object.values(K)) { k.n = 0; k.close = 0; } const put = (o, M, d) => { const k = K[o.k]; if (k.n >= k.cap) return; const i = k.n++, a = i * 4, A = k.iA.array, B = k.iB.array; if (d < 72) k.close = k.n; M.toArray(k.im.array, i * 16); A[a] = o.lo ?? -99; A[a + 1] = o.hi; A[a + 2] = o.strip; A[a + 3] = o.K.pole ? o.lit || 0 : o.lo > -50 ? 0.15 : o.hi < 90 ? 0.4 : 1; const lo = o.lo > -50 ? this.trunk(o, o.lo) : [0, 0], hi = o.hi < 90 ? this.trunk(o, o.hi) : [0, 0]; B[a] = lo[0]; B[a + 1] = lo[1]; B[a + 2] = hi[0]; B[a + 3] = hi[1]; }; let sp = 0; const S = this.spl, col = this._col ||= new THREE.Color(), splint = (o, M) => { for (const q of o.sp || []) { if (sp >= 220) return; S.setMatrixAt(sp, _m.multiplyMatrices(M, q)); S.setColorAt(sp++, col.set(o.K.pole ? '#8b9092' : o.K.wood)); } };
    for (const l of this.logs) { if (!l.prop.body.isValid()) continue; const M = this.bodyMat(l, l.M ||= new THREE.Matrix4()), t = l.prop.body.translation(), d = Math.hypot(t.x - e.x, t.z - e.z); if (d > 800) continue; put(l, M, d); splint(l, M); } for (const [d, t] of poles) { put(t, this.mat(t), d); if (t.sp) splint(t, this.mat(t)); } for (const [d, t] of L) { put(t, this.mat(t), d); if (t.sp) splint(t, this.mat(t)); }
    for (const k of Object.values(K)) { if (k.n) for (const [a, n] of [[k.im, 16], [k.iA, 4], [k.iB, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, k.n * n); a.needsUpdate = true; } for (const m of k.meshes) { m.count = k.n; m.visible = k.n > 0; } } S.count = sp; S.visible = sp > 0; if (sp) { S.instanceMatrix.needsUpdate = true; S.instanceColor.needsUpdate = true; } if (this.fixed.size || this.o) this.build(e);
  }
  /** The second, close pass over the scene needs only what is close. */
  close(on) { if (!this.ready || this.hide) return; for (const k of Object.values(this.kind)) for (const m of k.meshes) { m.count = on ? k.close : k.n; m.visible = m.count > 0; } this.far.visible = !on && this.far.geometry.instanceCount > 0; }
}
