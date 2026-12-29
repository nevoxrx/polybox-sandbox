// map.js - dev-texture courtyard, water canal, sky, physics props, generic FX systems and the
// high-resolution dynamic CanvasTexture decal system shared by blood and bullet impacts.
import * as THREE from 'three';
import { assetDef, makeAssetGroup, colliderDescs, physClass, propCatalog } from './assets.js';
import { dropFlocks } from './lod.js';
import { shudder } from './softbody.js';

/* ------------------------------------------------------------------------------------------ */
/* Shared constants & helpers                                                                  */
/* ------------------------------------------------------------------------------------------ */

export const GROUP = { STATIC: 1, PLAYER: 2, NPC: 4, RAGDOLL: 8, DEBRIS: 16, PROP: 32 };
export const ALL_GROUPS = 0xffff;
export const igroups = (member, filter) => (((member & 0xffff) << 16) | (filter & 0xffff)) >>> 0;

export const MAP = {
  minX: -44, maxX: 44, minZ: -34, maxZ: 34,
  canal: { minX: -30, maxX: 30, minZ: -5, maxZ: 5, bottom: -1.6, surface: -0.35 },
  bridges: [{ minX: -16, maxX: -12 }, { minX: 12, maxX: 16 }],
  spawn: { x: 0, y: 0.05, z: -6.6, yaw: 0 },
  pools: [],
};

export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function inCanal(x, z, pad = 0) {
  const c = MAP.canal;
  return (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) || MAP.pools.some((p) => !p.shallow && x > p.minX - pad && x < p.maxX + pad && z > p.minZ - pad && z < p.maxZ + pad && (!p.test || p.test(x, z, pad)));
}
/** The pool, sea or canal at a point: { surface, bottom, flow }. A pool can have its own shape (test) and its own moving surface (top). */
export function poolAt(x, z, pad = 0) {
  for (const p of MAP.pools) if (x > p.minX - pad && x < p.maxX + pad && z > p.minZ - pad && z < p.maxZ + pad && (!p.test || p.test(x, z, pad))) return p;
  const c = MAP.canal; return x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad ? c : null;
}
/** Height of the water at a point, far below everything where it is dry. */
export function waterTop(x, z) { const p = poolAt(x, z); return p ? (p.top ? p.top(x, z) : p.surface) : -900; }
export function onBridge(x) {
  return MAP.bridges.some((b) => x > b.minX && x < b.maxX);
}
export function floorAt(x, z) {
  if (inCanal(x, z) && !onBridge(x)) return poolAt(x, z).bottom;
  return 0;
}

const _rbCache = new Map();
/** Chamfered / bevelled box (non-indexed, cached). */
export function roundedBox(w, h, d, r = 0.015) {
  const key = `${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}|${r.toFixed(4)}`;
  let g = _rbCache.get(key);
  if (g) return g;
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  if (r <= 0.0005) {
    g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    _rbCache.set(key, g);
    return g;
  }
  const s = 3;
  g = new THREE.BoxGeometry(1, 1, 1, s, s, s).toNonIndexed();
  const pos = g.attributes.position.array;
  const nor = g.attributes.normal.array;
  const bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r;
  const half = 0.5 / s;
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    n.set(x - Math.sign(x) * half, y - Math.sign(y) * half, z - Math.sign(z) * half).normalize();
    pos[i] = bx * Math.sign(x) + n.x * r;
    pos[i + 1] = by * Math.sign(y) + n.y * r;
    pos[i + 2] = bz * Math.sign(z) + n.z * r;
    nor[i] = n.x; nor[i + 1] = n.y; nor[i + 2] = n.z;
  }
  g.computeBoundingSphere();
  _rbCache.set(key, g);
  return g;
}

const _niCache = new WeakMap();
function nonIndexed(g) {
  if (!g.index) return g;
  let n = _niCache.get(g);
  if (!n) { n = g.toNonIndexed(); _niCache.set(g, n); }
  return n;
}

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
export function mtx(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _q.setFromEuler(_e.set(rx, ry, rz));
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

/** Merge geometries (each with a matrix and optional color) into one non-indexed geometry. */
export function mergeGeometries(items, { color = true, uv = false } = {}) {
  let count = 0;
  for (const it of items) count += nonIndexed(it.geo).attributes.position.count;
  const P = new Float32Array(count * 3);
  const N = new Float32Array(count * 3);
  const C = color ? new Float32Array(count * 3) : null;
  const U = uv ? new Float32Array(count * 2) : null;
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let o = 0;
  for (const it of items) {
    const g = nonIndexed(it.geo);
    const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, ao = g.attributes.ao;
    const m = it.matrix || _m4.identity();
    nm.getNormalMatrix(m);
    const col = it.color;
    for (let i = 0; i < pa.count; i++, o++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(m);
      P[o * 3] = v.x; P[o * 3 + 1] = v.y; P[o * 3 + 2] = v.z;
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      N[o * 3] = v.x; N[o * 3 + 1] = v.y; N[o * 3 + 2] = v.z;
      if (C) { const k = ao ? ao.getX(i) : 1; C[o * 3] = col.r * k; C[o * 3 + 1] = col.g * k; C[o * 3 + 2] = col.b * k; }
      if (U && ua) { U[o * 2] = ua.getX(i); U[o * 2 + 1] = ua.getY(i); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  if (C) geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  if (U) geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

export function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
export function canvasTexture(canvas, { repeat = true, nearest = false, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (nearest) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  t.anisotropy = aniso;
  return t;
}

/* ------------------------------------------------------------------------------------------ */
/* Procedural dev textures                                                                     */
/* ------------------------------------------------------------------------------------------ */

function addNoise(g, size, amt) {
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

/** Source-engine style measurement grid: 512px tile == 128x128 units. */
export function devGridCanvas({ base, fine, major, edge, text, label = '128', size = 512, noise = 10 }) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  addNoise(g, size, noise);
  // fine 16-unit lines
  g.strokeStyle = fine;
  g.lineWidth = 1;
  for (let i = size / 8; i < size; i += size / 8) {
    g.beginPath(); g.moveTo(i + 0.5, 0); g.lineTo(i + 0.5, size); g.stroke();
    g.beginPath(); g.moveTo(0, i + 0.5); g.lineTo(size, i + 0.5); g.stroke();
  }
  // 64-unit major cross
  g.strokeStyle = major;
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(size / 2, 0); g.lineTo(size / 2, size); g.stroke();
  g.beginPath(); g.moveTo(0, size / 2); g.lineTo(size, size / 2); g.stroke();
  // tile edge (128 units)
  g.strokeStyle = edge;
  g.lineWidth = 5;
  g.strokeRect(2.5, 2.5, size - 5, size - 5);
  // measurement ticks along top/left edges every 8 units
  g.fillStyle = edge;
  for (let i = 0; i < size; i += size / 16) {
    const l = i % (size / 4) === 0 ? 22 : 10;
    g.fillRect(i, 0, 2, l);
    g.fillRect(0, i, l, 2);
  }
  g.fillStyle = text;
  g.font = `bold ${Math.round(size * 0.055)}px Arial, Helvetica, sans-serif`;
  g.fillText(label, size * 0.06, size * 0.11);
  g.font = `bold ${Math.round(size * 0.035)}px Arial, Helvetica, sans-serif`;
  g.fillText('64', size * 0.53, size * 0.07);
  g.fillText('64', size * 0.03, size * 0.56);
  return c;
}

function rulerCanvas() {
  const W = 128, H = 2048; // 0.5m x 8m
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#fbfdff';
  g.fillRect(0, 0, W, H);
  const ppm = H / 8;
  for (let m = 0; m < 16; m++) {
    g.fillStyle = m % 2 ? '#111827' : '#e11d2e';
    g.fillRect(0, H - (m + 1) * ppm / 2, 22, ppm / 2);
  }
  g.fillStyle = '#111827';
  for (let cm = 0; cm <= 800; cm += 5) {
    const y = H - cm * ppm / 100;
    const len = cm % 100 === 0 ? 70 : cm % 50 === 0 ? 50 : cm % 10 === 0 ? 36 : 22;
    g.fillRect(24, y - 1, len, cm % 100 === 0 ? 4 : 2);
  }
  g.font = 'bold 34px Arial, Helvetica, sans-serif';
  for (let m = 1; m < 8; m++) {
    const y = H - m * ppm;
    g.fillText(`${m}m`, 60, y + 40);
  }
  g.font = 'bold 20px Arial, Helvetica, sans-serif';
  for (let m = 0; m < 8; m++) {
    g.fillText('50', 82, H - (m + 0.5) * ppm + 8);
  }
  return c;
}

function crateCanvas() {
  const S = 256;
  const c = makeCanvas(S);
  const g = c.getContext('2d');
  g.fillStyle = '#9a6a3a';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 ? '#a4743f' : '#93633a';
    g.fillRect(0, i * S / 5, S, S / 5 - 3);
    g.fillStyle = 'rgba(60,35,15,0.6)';
    g.fillRect(0, (i + 1) * S / 5 - 3, S, 3);
  }
  g.strokeStyle = 'rgba(70,40,15,0.35)';
  for (let i = 0; i < 80; i++) {
    const y = Math.random() * S;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, y + rand(-4, 4), S * 0.7, y + rand(-4, 4), S, y + rand(-3, 3)); g.stroke();
  }
  g.fillStyle = '#6e4622';
  g.fillRect(0, 0, S, 26); g.fillRect(0, S - 26, S, 26); g.fillRect(0, 0, 26, S); g.fillRect(S - 26, 0, 26, S);
  g.save(); g.translate(S / 2, S / 2); g.rotate(Math.PI / 4);
  g.fillRect(-S * 0.68, -12, S * 1.36, 24);
  g.restore();
  g.fillStyle = '#3b3b3b';
  for (const [x, y] of [[13, 13], [S - 13, 13], [13, S - 13], [S - 13, S - 13]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  addNoise(g, S, 14);
  return c;
}

function barrelCanvas(colorA, colorB) {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 256, 0);
  grd.addColorStop(0, colorA); grd.addColorStop(0.5, colorB); grd.addColorStop(1, colorA);
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(0,0,0,0.22)';
  for (const y of [40, 128, 216]) g.fillRect(0, y - 6, 256, 12);
  g.fillStyle = 'rgba(255,255,255,0.12)';
  for (const y of [34, 122, 210]) g.fillRect(0, y - 2, 256, 3);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.font = 'bold 26px Arial, Helvetica, sans-serif';
  g.fillText('H2O', 100, 92);
  addNoise(g, 256, 10);
  return c;
}

/** World-space UV box so grid textures line up across every slab and wall. */
function worldUVBox(sx, sy, sz, cx, cy, cz, tile) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const wx = p.getX(i) + cx, wy = p.getY(i) + cy, wz = p.getZ(i) + cz;
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    let u, v;
    if (Math.abs(nx) > 0.5) { u = (nx > 0 ? -wz : wz) / tile; v = wy / tile; }
    else if (Math.abs(ny) > 0.5) { u = wx / tile; v = (ny > 0 ? -wz : wz) / tile; }
    else { u = (nz > 0 ? wx : -wx) / tile; v = wy / tile; }
    uv.setXY(i, u, v);
  }
  return g;
}

/* ------------------------------------------------------------------------------------------ */
/* Generic particle systems                                                                    */
/* ------------------------------------------------------------------------------------------ */

export function softDotTexture(inner = 0.0, hard = false) {
  const c = makeCanvas(64);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, inner * 32, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(hard ? 0.55 : 0.35, 'rgba(255,255,255,0.75)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c, { repeat: false });
}

export function smokeTexture() {
  const S = 128;
  const c = makeCanvas(S);
  const g = c.getContext('2d');
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * S * 0.22;
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const rad = S * (0.14 + Math.random() * 0.2);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.22)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
  }
  return canvasTexture(c, { repeat: false });
}

const PARTICLE_VS = /* glsl */`
attribute vec4 aColor;
attribute float aSize;
attribute float aRot;
uniform float uScale;
varying vec4 vColor;
varying float vRot;
void main() {
  vColor = aColor;
  vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(-mv.z, 0.05);
}`;
const PARTICLE_FS = /* glsl */`
uniform sampler2D map;
varying vec4 vColor;
varying float vRot;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  p = mat2(c, -s, s, c) * p + 0.5;
  vec4 t = texture2D(map, p);
  gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a);
  if (gl_FragColor.a < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Camera-facing point sprites with per-particle colour, alpha, size and rotation. */
export class ParticleSystem {
  constructor(scene, { max = 2000, texture, blending = THREE.NormalBlending, renderOrder = 5 } = {}) {
    this.max = max;
    this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.rotV = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.a1 = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.floorMode = new Uint8Array(max);
    this.lockY = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aRot', this.aRot);
    geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, uScale: { value: 500 } },
      vertexShader: PARTICLE_VS,
      fragmentShader: PARTICLE_FS,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = renderOrder;
    scene.add(this.points);
    this.geo = geo;
  }
  spawn(o) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.pos[i * 3] = o.x; this.pos[i * 3 + 1] = o.y; this.pos[i * 3 + 2] = o.z;
    this.vel[i * 3] = o.vx || 0; this.vel[i * 3 + 1] = o.vy || 0; this.vel[i * 3 + 2] = o.vz || 0;
    const c = o.color || [1, 1, 1];
    this.col[i * 4] = c[0]; this.col[i * 4 + 1] = c[1]; this.col[i * 4 + 2] = c[2]; this.col[i * 4 + 3] = 0;
    this.life[i] = 0;
    this.maxLife[i] = o.life || 1;
    this.s0[i] = o.s0 ?? 0.1; this.s1[i] = o.s1 ?? this.s0[i];
    this.a0[i] = o.a0 ?? 1; this.a1[i] = o.a1 ?? 0;
    this.drag[i] = o.drag ?? 0; this.grav[i] = o.grav ?? 0;
    this.rot[i] = o.rot ?? Math.random() * 6.28; this.rotV[i] = o.rotV ?? 0;
    this.floorMode[i] = o.floor ? 1 : o.lockY !== undefined ? 2 : 0;
    this.lockY[i] = o.lockY ?? 0;
    this.size[i] = this.s0[i];
  }
  _copy(d, s) {
    for (let k = 0; k < 3; k++) { this.pos[d * 3 + k] = this.pos[s * 3 + k]; this.vel[d * 3 + k] = this.vel[s * 3 + k]; }
    for (let k = 0; k < 4; k++) this.col[d * 4 + k] = this.col[s * 4 + k];
    this.size[d] = this.size[s]; this.rot[d] = this.rot[s]; this.rotV[d] = this.rotV[s];
    this.life[d] = this.life[s]; this.maxLife[d] = this.maxLife[s];
    this.s0[d] = this.s0[s]; this.s1[d] = this.s1[s]; this.a0[d] = this.a0[s]; this.a1[d] = this.a1[s];
    this.drag[d] = this.drag[s]; this.grav[d] = this.grav[s]; this.floorMode[d] = this.floorMode[s]; this.lockY[d] = this.lockY[s];
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) { this.n--; if (i !== this.n) this._copy(i, this.n); continue; }
      const t = this.life[i] / this.maxLife[i];
      const dr = Math.exp(-this.drag[i] * dt);
      const j = i * 3;
      this.vel[j] *= dr; this.vel[j + 1] = this.vel[j + 1] * dr - this.grav[i] * dt; this.vel[j + 2] *= dr;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.floorMode[i] === 1) {
        const fy = floorAt(this.pos[j], this.pos[j + 2]) + 0.01;
        if (this.pos[j + 1] < fy) { this.pos[j + 1] = fy; this.vel[j + 1] *= -0.2; this.vel[j] *= 0.6; this.vel[j + 2] *= 0.6; }
      } else if (this.floorMode[i] === 2) {
        this.pos[j + 1] = this.lockY[i];
      }
      const e = 1 - (1 - t) * (1 - t);
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * e;
      const fadeIn = Math.min(1, t * 12);
      this.col[i * 4 + 3] = (this.a0[i] + (this.a1[i] - this.a0[i]) * t) * fadeIn;
      this.rot[i] += this.rotV[i] * dt;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aRot.needsUpdate = true;
  }
  setScale(s) { this.material.uniforms.uScale.value = s; }
  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }
}

/** Velocity-stretched line streaks (sparks, tracers, debris). */
export class StreakSystem {
  constructor(scene, { max = 1000, blending = THREE.AdditiveBlending } = {}) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.c = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.stretch = new Float32Array(max);
    this.maxLen = new Float32Array(max);
    this.travel = new Float32Array(max);
    this.bounce = new Uint8Array(max);
    this.alpha = new Float32Array(max);
    this.verts = new Float32Array(max * 6);
    this.cols = new Float32Array(max * 8);
    const geo = new THREE.BufferGeometry();
    this.aP = new THREE.BufferAttribute(this.verts, 3).setUsage(THREE.DynamicDrawUsage);
    this.aC = new THREE.BufferAttribute(this.cols, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aP);
    geo.setAttribute('color', this.aC);
    geo.setDrawRange(0, 0);
    this.geo = geo;
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, blending, depthWrite: false, toneMapped: false,
    }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 6;
    scene.add(this.lines);
  }
  spawn(o) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.p[i * 3] = o.x; this.p[i * 3 + 1] = o.y; this.p[i * 3 + 2] = o.z;
    this.v[i * 3] = o.vx; this.v[i * 3 + 1] = o.vy; this.v[i * 3 + 2] = o.vz;
    const c = o.color || [1, 0.7, 0.3];
    this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2];
    this.life[i] = 0; this.maxLife[i] = o.life || 0.3;
    this.grav[i] = o.grav ?? 9.8; this.drag[i] = o.drag ?? 0.6;
    this.stretch[i] = o.stretch ?? 0.03; this.maxLen[i] = o.maxLen ?? 0.6;
    this.travel[i] = 0; this.bounce[i] = o.bounce ? 1 : 0; this.alpha[i] = o.alpha ?? 1;
  }
  _copy(d, s) {
    for (let k = 0; k < 3; k++) { this.p[d * 3 + k] = this.p[s * 3 + k]; this.v[d * 3 + k] = this.v[s * 3 + k]; this.c[d * 3 + k] = this.c[s * 3 + k]; }
    this.life[d] = this.life[s]; this.maxLife[d] = this.maxLife[s]; this.grav[d] = this.grav[s]; this.drag[d] = this.drag[s];
    this.stretch[d] = this.stretch[s]; this.maxLen[d] = this.maxLen[s]; this.travel[d] = this.travel[s];
    this.bounce[d] = this.bounce[s]; this.alpha[d] = this.alpha[s];
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) { this.n--; if (i !== this.n) this._copy(i, this.n); continue; }
      const j = i * 3;
      const dr = Math.exp(-this.drag[i] * dt);
      this.v[j] *= dr; this.v[j + 1] = this.v[j + 1] * dr - this.grav[i] * dt; this.v[j + 2] *= dr;
      const vx = this.v[j], vy = this.v[j + 1], vz = this.v[j + 2];
      this.p[j] += vx * dt; this.p[j + 1] += vy * dt; this.p[j + 2] += vz * dt;
      const sp = Math.hypot(vx, vy, vz);
      this.travel[i] += sp * dt;
      if (this.bounce[i]) {
        const fy = floorAt(this.p[j], this.p[j + 2]);
        if (this.p[j + 1] < fy) { this.p[j + 1] = fy + 0.001; this.v[j + 1] = -vy * 0.35; this.v[j] *= 0.6; this.v[j + 2] *= 0.6; }
      }
      const len = Math.min(sp * this.stretch[i], this.maxLen[i], this.travel[i]) / Math.max(sp, 1e-5);
      const k = i * 6;
      this.verts[k] = this.p[j]; this.verts[k + 1] = this.p[j + 1]; this.verts[k + 2] = this.p[j + 2];
      this.verts[k + 3] = this.p[j] - vx * len; this.verts[k + 4] = this.p[j + 1] - vy * len; this.verts[k + 5] = this.p[j + 2] - vz * len;
      const t = this.life[i] / this.maxLife[i];
      const a = this.alpha[i] * (1 - t * t);
      const q = i * 8;
      this.cols[q] = this.c[j]; this.cols[q + 1] = this.c[j + 1]; this.cols[q + 2] = this.c[j + 2]; this.cols[q + 3] = a;
      this.cols[q + 4] = this.c[j] * 0.6; this.cols[q + 5] = this.c[j + 1] * 0.35; this.cols[q + 6] = this.c[j + 2] * 0.2; this.cols[q + 7] = 0;
      i++;
    }
    this.geo.setDrawRange(0, this.n * 2);
    this.aP.needsUpdate = this.aC.needsUpdate = true;
  }
  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }
}

/* ------------------------------------------------------------------------------------------ */
/* Decal system: lazily-created high-res CanvasTexture tiles on every axis-aligned surface      */
/* ------------------------------------------------------------------------------------------ */

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

export class DecalSystem {
  constructor(scene, { tile = 2.5, res = 512, maxTiles = 160 } = {}) {
    this.scene = scene;
    this.T = tile;
    this.R = res;
    this.ppm = res / tile;
    this.maxTiles = maxTiles;
    this.surfaces = new Map();
    this.tiles = [];
    this.dirty = new Set();
    this.planeGeo = new THREE.PlaneGeometry(tile, tile);
    this.group = new THREE.Group();
    this.group.name = 'decals';
    scene.add(this.group);
  }
  _key(axis, sign, d) { return `${axis}${sign > 0 ? '+' : '-'}${Math.round(d * 100)}`; }
  _surface(axis, sign, d, create) {
    const key = this._key(axis, sign, d);
    let s = this.surfaces.get(key);
    if (!s && create) {
      const n = AXES[axis].clone().multiplyScalar(sign);
      const u = axis === 0 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
      const v = new THREE.Vector3().crossVectors(u, n);
      s = { key, n, u, v, d: Math.round(d * 100) / 100, rects: [], tiles: new Map() };
      this.surfaces.set(key, s);
    }
    return s;
  }
  /** Register every face of a static axis-aligned box as paintable. */
  registerBox(cx, cy, cz, hx, hy, hz) {
    const made = [], c = new THREE.Vector3(cx, cy, cz);
    const h = [hx, hy, hz];
    for (let axis = 0; axis < 3; axis++) {
      for (const sign of [1, -1]) {
        const n = AXES[axis].clone().multiplyScalar(sign);
        const d = c.dot(n) + h[axis];
        const s = this._surface(axis, sign, d, true);
        const cu = c.dot(s.u), cv = c.dot(s.v);
        const eu = Math.abs(s.u.x) * hx + Math.abs(s.u.y) * hy + Math.abs(s.u.z) * hz;
        const ev = Math.abs(s.v.x) * hx + Math.abs(s.v.y) * hy + Math.abs(s.v.z) * hz;
        const r = [cu - eu, cv - ev, cu + eu, cv + ev]; s.rects.push(r); made.push([s, r]);
      }
    }
    return made;
  }
  /** Surfaces that are taken away again (what registerBox gave back), and whatever was painted on them. */
  unregister(list) {
    const T = this.T, seen = new Set(); for (const [s, r] of list) { const i = s.rects.indexOf(r); if (i >= 0) s.rects.splice(i, 1); seen.add(s); }
    for (const s of seen) { for (const t of [...s.tiles.values()]) { const u = t.i * T, v = t.j * T; if (s.rects.some((q) => q[2] > u && q[0] < u + T && q[3] > v && q[1] < v + T)) continue; s.tiles.delete(t.key); this.group.remove(t.mesh); t.tex.dispose(); t.mesh.material.dispose(); this.dirty.delete(t); const i = this.tiles.indexOf(t); if (i >= 0) this.tiles.splice(i, 1); } if (!s.rects.length) this.surfaces.delete(s.key); }
  }
  /** Find the registered surface that a hit point + normal lies on. */
  surfaceAt(point, normal) {
    const ax = Math.abs(normal.x), ay = Math.abs(normal.y), az = Math.abs(normal.z);
    const axis = ax > ay && ax > az ? 0 : ay > az ? 1 : 2;
    const sign = (axis === 0 ? normal.x : axis === 1 ? normal.y : normal.z) > 0 ? 1 : -1;
    const d = (axis === 0 ? point.x : axis === 1 ? point.y : point.z) * sign;
    for (const off of [0, 0.01, -0.01, 0.02, -0.02]) {
      const s = this.surfaces.get(this._key(axis, sign, d + off));
      if (s) {
        const u = point.dot(s.u), v = point.dot(s.v);
        if (s.rects.some((r) => u >= r[0] - 0.05 && u <= r[2] + 0.05 && v >= r[1] - 0.05 && v <= r[3] + 0.05)) return s;
      }
    }
    return null;
  }
  uvOf(s, point) { return [point.dot(s.u), point.dot(s.v)]; }
  _tile(s, i, j) {
    const k = `${i},${j}`;
    let t = s.tiles.get(k);
    if (t) return t;
    if (this.tiles.length >= this.maxTiles) {
      const old = this.tiles.shift();
      old.surface.tiles.delete(old.key);
      this.group.remove(old.mesh);
      old.tex.dispose();
      old.mesh.material.dispose();
      this.dirty.delete(old);
    }
    const canvas = makeCanvas(this.R);
    const ctx = canvas.getContext('2d');
    const tex = canvasTexture(canvas, { repeat: false, aniso: 8 });
    const mat = new THREE.MeshStandardMaterial({
      map: tex, transparent: true, depthWrite: false, roughness: 0.32, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(this.planeGeo, mat);
    const T = this.T;
    const center = s.n.clone().multiplyScalar(s.d + 0.004)
      .addScaledVector(s.u, (i + 0.5) * T)
      .addScaledVector(s.v, (j + 0.5) * T);
    mesh.position.copy(center);
    const yAxis = s.v.clone().negate();
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(s.u, yAxis, s.n));
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    this.group.add(mesh);
    t = { key: k, surface: s, i, j, canvas, ctx, tex, mesh };
    s.tiles.set(k, t);
    this.tiles.push(t);
    return t;
  }
  /**
   * Paint on surface s around (u,v) with radius r (m). draw(ctx, x, y, ppm) draws in tile pixels.
   * Painting is clipped to the union of real faces on that plane, and spans tile seams.
   */
  paint(s, u, v, r, draw) {
    const T = this.T, ppm = this.ppm;
    const i0 = Math.floor((u - r) / T), i1 = Math.floor((u + r) / T);
    const j0 = Math.floor((v - r) / T), j1 = Math.floor((v + r) / T);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const tu0 = i * T, tv0 = j * T;
        const rects = s.rects.filter((q) => q[2] > tu0 && q[0] < tu0 + T && q[3] > tv0 && q[1] < tv0 + T);
        if (!rects.length) continue;
        const t = this._tile(s, i, j);
        const g = t.ctx;
        g.save();
        g.beginPath();
        for (const q of rects) g.rect((q[0] - tu0) * ppm, (q[1] - tv0) * ppm, (q[2] - q[0]) * ppm, (q[3] - q[1]) * ppm);
        g.clip();
        draw(g, (u - tu0) * ppm, (v - tv0) * ppm, ppm);
        g.restore();
        this.dirty.add(t);
      }
    }
  }
  /** Convert a world-space direction into in-surface (du, dv) components. */
  dirOnSurface(s, dir) { return [dir.dot(s.u), dir.dot(s.v)]; }
  update(maxUploads = 6) {
    let n = 0;
    for (const t of this.dirty) {
      t.tex.needsUpdate = true;
      this.dirty.delete(t);
      if (++n >= maxUploads) break;
    }
  }
  /** Take the marks off everything inside a box [x0, x1, y0, y1, z0, z1]. */
  wipe(b) {
    const p = new THREE.Vector3(), T = this.T, m = 0.12; for (const t of this.tiles) { const s = t.surface, ax = Math.abs(s.n.x) > 0.5 ? 0 : Math.abs(s.n.y) > 0.5 ? 1 : 2, at = s.d * (s.n.x + s.n.y + s.n.z); if (at < b[ax * 2] - m || at > b[ax * 2 + 1] + m) continue; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i < 8; i++) { p.set(b[i & 1], b[2 + (i >> 1 & 1)], b[4 + (i >> 2)]); const u = p.dot(s.u), v = p.dot(s.v); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } const x0 = Math.max(0, u0 - m - t.i * T), x1 = Math.min(T, u1 + m - t.i * T), y0 = Math.max(0, v0 - m - t.j * T), y1 = Math.min(T, v1 + m - t.j * T); if (x1 <= x0 || y1 <= y0) continue; t.ctx.clearRect(x0 * this.ppm, y0 * this.ppm, (x1 - x0) * this.ppm, (y1 - y0) * this.ppm); this.dirty.add(t); }
  }
  clear() {
    for (const t of this.tiles) {
      this.group.remove(t.mesh);
      t.tex.dispose();
      t.mesh.material.dispose();
      t.surface.tiles.delete(t.key);
    }
    this.tiles.length = 0;
    this.dirty.clear();
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Sky, water, map geometry                                                                    */
/* ------------------------------------------------------------------------------------------ */

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_FS = /* glsl */`
uniform vec3 uSun; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uLow; uniform float uDisc;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHor, uTop, pow(clamp(h, 0.0, 1.0), 0.48));
  col = mix(col, uLow, smoothstep(0.0, -0.25, h));
  float s = max(dot(d, uSun), 0.0);
  col += vec3(1.0, 0.92, 0.78) * (smoothstep(0.99965, 0.9999, s) * 12.0 + pow(s, 220.0) * 0.9 + pow(s, 12.0) * 0.12) * uDisc;
  col += mix(uHor, vec3(0.9, 0.95, 1.0), min(1.0, uDisc)) * pow(1.0 - abs(h), 10.0) * 0.12;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WATER_VS = /* glsl */`
uniform float uTime;
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.y += 0.018 * sin(w.x * 0.8 + uTime * 1.2) + 0.014 * sin(w.z * 1.3 - uTime * 0.9) + 0.008 * sin((w.x - w.z) * 2.1 + uTime * 1.7);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const WATER_FS = /* glsl */`
uniform float uTime;
uniform vec3 uSun; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uDeep; uniform vec3 uShallow;
uniform vec4 uRip[10];
uniform vec4 uBounds;
varying vec3 vW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { return noise(p) * 0.6 + noise(p * 2.3 + 1.7) * 0.3 + noise(p * 5.1 - 3.1) * 0.1; }
vec2 wave(vec2 p, vec2 d, float k, float a, float s) {
  float ph = k * dot(d, p) + s * uTime;
  return d * (a * k * cos(ph));
}
vec2 slope(vec2 p) {
  vec2 g = vec2(0.0);
  g += wave(p, normalize(vec2(1.0, 0.3)), 0.8, 0.018, 1.2);
  g += wave(p, normalize(vec2(-0.2, 1.0)), 1.3, 0.014, -0.9);
  g += wave(p, normalize(vec2(0.7, -0.7)), 2.1, 0.008, 1.7);
  g += wave(p, normalize(vec2(-0.9, -0.4)), 4.7, 0.004, 2.6);
  g += wave(p, normalize(vec2(0.3, 0.95)), 7.3, 0.0025, -3.4);
  float e = 0.04;
  vec2 q = p * 2.2 + vec2(uTime * 0.25, -uTime * 0.18);
  float n0 = fbm(q), nx = fbm(q + vec2(e, 0.0)), nz = fbm(q + vec2(0.0, e));
  g += vec2(nx - n0, nz - n0) / e * 0.012;
  for (int i = 0; i < 10; i++) {
    vec4 r = uRip[i];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 4.0) continue;
    vec2 d = p - r.xy;
    float dist = length(d) + 1e-4;
    float front = age * 1.7;
    float env = exp(-pow((dist - front) * 2.4, 2.0)) * exp(-age * 1.1) * r.w;
    g += (d / dist) * cos(dist * 15.0 - age * 11.0) * env * 0.7;
  }
  return g;
}
void main() {
  vec2 g = slope(vW.xz);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(cameraPosition - vW);
  float ndv = max(dot(n, V), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 R = reflect(-V, n);
  vec3 sky = mix(uHor, uTop, pow(clamp(R.y, 0.0, 1.0), 0.5));
  float sd = max(dot(R, uSun), 0.0);
  vec3 spec = vec3(1.0, 0.95, 0.85) * (pow(sd, 700.0) * 9.0 + pow(sd, 70.0) * 0.35);
  vec3 body = mix(uShallow, uDeep, clamp(0.3 + (1.0 - ndv) * 0.7, 0.0, 1.0));
  body += vec3(0.02, 0.05, 0.06) * fbm(vW.xz * 3.0 + uTime * 0.4);
  float ex = min(vW.x - uBounds.x, uBounds.y - vW.x);
  float ez = min(vW.z - uBounds.z, uBounds.w - vW.z);
  float edge = min(ex, ez);
  float foam = (1.0 - smoothstep(0.0, 0.4, edge)) * smoothstep(0.35, 0.75, fbm(vW.xz * 7.0 + vec2(uTime * 0.6, uTime * 0.3)));
  vec3 col = mix(body, sky, fres) + spec;
  col = mix(col, vec3(0.9, 0.95, 1.0), foam * 0.6);
  float a = clamp(0.58 + fres * 0.42 + foam * 0.3, 0.0, 0.97);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CAUSTIC_FS = /* glsl */`
uniform float uTime;
varying vec2 vUv2;
float c(vec2 p) {
  float v = 0.0;
  vec2 q = p;
  for (int i = 0; i < 4; i++) {
    q += vec2(sin(q.y * 1.7 + uTime * 0.9), cos(q.x * 1.3 - uTime * 0.7)) * 0.55;
    v += abs(sin(q.x) * sin(q.y));
  }
  return v;
}
void main() {
  float k = c(vUv2 * 1.6);
  float l = pow(clamp(1.0 - k * 0.42, 0.0, 1.0), 5.0);
  gl_FragColor = vec4(vec3(0.55, 0.85, 1.0) * l * 0.55, 1.0);
}`;

/* ------------------------------------------------------------------------------------------ */
/* Spawnable physics props                                                                     */
/* ------------------------------------------------------------------------------------------ */

function plankCanvas(base = '#b07c48', dark = '#7a5028', n = 4) {
  const S = 256;
  const c = makeCanvas(S);
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,230,190,0.08)' : 'rgba(60,30,10,0.08)';
    g.fillRect(0, i * S / n, S, S / n);
    g.fillStyle = dark;
    g.fillRect(0, (i + 1) * S / n - 2, S, 2);
  }
  g.strokeStyle = 'rgba(70,40,15,0.3)';
  for (let i = 0; i < 70; i++) {
    const y = Math.random() * S;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, y + rand(-5, 5), S * 0.7, y + rand(-5, 5), S, y + rand(-3, 3)); g.stroke();
  }
  addNoise(g, S, 12);
  return c;
}

function coneCanvas() {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#ff5a12';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#f4f4f0';
  g.fillRect(0, 34, 128, 20);
  g.fillRect(0, 70, 128, 14);
  addNoise(g, 128, 8);
  return c;
}

function ballCanvas() {
  const c = makeCanvas(256, 128);
  const g = c.getContext('2d');
  const cols = ['#e8352b', '#f4f4f0', '#2a6fd8', '#f4f4f0', '#f2c21a', '#f4f4f0'];
  for (let i = 0; i < 6; i++) { g.fillStyle = cols[i]; g.fillRect(i * 256 / 6, 0, 256 / 6 + 1, 128); }
  g.fillStyle = '#f4f4f0';
  g.fillRect(0, 0, 256, 10); g.fillRect(0, 118, 256, 10);
  return c;
}

function tireCanvas() {
  const c = makeCanvas(256, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#1c1c1e';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#2c2c30';
  for (let x = 0; x < 256; x += 12) { g.fillRect(x, 8, 6, 20); g.fillRect(x + 6, 36, 6, 20); }
  addNoise(g, 256, 8);
  return c;
}

function blockCanvas() {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#8d8d88';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '40,40,40' : '200,200,195'},${rand(0.05, 0.25)})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, rand(1, 3), rand(1, 3));
  }
  return c;
}

let propMats = null;
function getPropMats() {
  if (propMats) return propMats;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  propMats = {
    crate: std({ map: canvasTexture(crateCanvas(), { repeat: false }), roughness: 0.82 }),
    barrelBlue: std({ map: canvasTexture(barrelCanvas('#1d4fa8', '#3a78d8'), { repeat: false }), roughness: 0.45, metalness: 0.35 }),
    barrelRed: std({ map: canvasTexture(barrelCanvas('#a8251d', '#d84a3a'), { repeat: false }), roughness: 0.45, metalness: 0.35 }),
    lid: std({ color: '#2a2f38', roughness: 0.5, metalness: 0.6 }),
    wood: std({ map: canvasTexture(plankCanvas(), { repeat: false }), roughness: 0.78 }),
    woodDark: std({ map: canvasTexture(plankCanvas('#7a4a26', '#4a2a12', 3), { repeat: false }), roughness: 0.7 }),
    pallet: std({ map: canvasTexture(plankCanvas('#c9a170', '#8a6a40', 2), { repeat: false }), roughness: 0.9 }),
    metal: std({ color: '#3b4046', roughness: 0.45, metalness: 0.75 }),
    paint: std({ color: '#2f6b3a', roughness: 0.55, metalness: 0.3 }),
    cone: std({ map: canvasTexture(coneCanvas(), { repeat: false }), roughness: 0.6 }),
    coneBase: std({ color: '#ff5a12', roughness: 0.7 }),
    rubber: std({ map: canvasTexture(tireCanvas(), { repeat: false }), roughness: 0.95 }),
    rubberSide: std({ color: '#202022', roughness: 0.9 }),
    hub: std({ color: '#9aa0a8', roughness: 0.35, metalness: 0.8 }),
    block: std({ map: canvasTexture(blockCanvas(), { repeat: false }), roughness: 0.95 }),
    ball: std({ map: canvasTexture(ballCanvas(), { repeat: false }), roughness: 0.35 }),
  };
  return propMats;
}

/** Fallback prop catalogue (procedural models) used only when the Blender library can't load. */
export const PROP_TYPES = [
  { id: 'crate', name: 'Wood Crate', cat: 'Containers' },
  { id: 'crate_small', name: 'Small Crate', cat: 'Containers' },
  { id: 'barrel_blue', name: 'Blue Barrel', cat: 'Containers' },
  { id: 'barrel_red', name: 'Red Barrel', cat: 'Containers' },
  { id: 'pallet', name: 'Pallet', cat: 'Construction' },
  { id: 'plank', name: 'Plank', cat: 'Construction' },
  { id: 'block', name: 'Cinder Block', cat: 'Construction' },
  { id: 'cone', name: 'Traffic Cone', cat: 'Construction' },
  { id: 'chair', name: 'Chair', cat: 'Furniture' },
  { id: 'table', name: 'Table', cat: 'Furniture' },
  { id: 'bench', name: 'Park Bench', cat: 'Furniture' },
  { id: 'tire', name: 'Tire', cat: 'Misc' },
  { id: 'ball', name: 'Beach Ball', cat: 'Misc' },
];

/**
 * Build the visual for a prop plus a list of collider shapes (in the group's local frame).
 * shape: { t:'box'|'cyl'|'ball'|'cone', a:[...], p:[x,y,z], r?:[rx,ry,rz] }
 */
/** Spawnable props: the Blender library when loaded, otherwise the procedural fallback. */
export function propTypes() {
  const c = propCatalog();
  return c.length ? c : PROP_TYPES;
}
/** Names of the posable NPC ragdolls that can be spawned like props (filled in by the character code). */
export const ragNames = new Map();
export const propName = (kind) => { if (ragNames.has(kind)) return ragNames.get(kind); if (kind.startsWith('rag:')) { const a = ragNames.get(kind.slice(4)); return `${a || kind.slice(4)} (ragdoll)`; } const p = propTypes().find((x) => x.id === kind); return p ? p.name : kind; };

const _bb = new THREE.Vector3();
/** Visual + physics description of a prop, from the Blender library when available. */
export function makeProp(kind) {
  const def = assetDef(kind);
  if (def && def.meta.kind === 'prop') {
    const m = def.meta;
    const group = makeAssetGroup(kind);
    const lo = m.lo, hi = m.hi;
    const ph = physClass(m.phys);
    return {
      group, asset: m, shapes: null,
      half: Math.max(0.05, (hi[1] - lo[1]) / 2), buoy: m.buoy ?? 1.2,
      friction: ph.friction, restitution: m.bouncy ?? ph.restitution, surface: ph.surface,
      bottom: -lo[1], size: _bb.set(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]).clone(),
    };
  }
  return makeLegacyProp(kind);
}

function makeLegacyProp(kind) {
  const M = getPropMats();
  const group = new THREE.Group();
  const shapes = [];
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const box = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, collide = true) => {
    add(roundedBox(w, h, d, Math.min(0.012, w * 0.2, h * 0.2, d * 0.2)), mat, x, y, z, rx, ry, rz);
    if (collide) shapes.push({ t: 'box', a: [w / 2, h / 2, d / 2], p: [x, y, z], r: [rx, ry, rz] });
  };
  let half = 0.4, buoy = 1.6, density = 300, friction = 0.6, restitution = 0.05;
  switch (kind) {
    case 'crate':
    case 'crate_small': {
      const s = kind === 'crate' ? 0.9 : 0.55;
      box(s, s, s, M.crate, 0, 0, 0);
      half = s / 2; buoy = 2.2; density = 260; friction = 0.7;
      break;
    }
    case 'barrel_blue':
    case 'barrel_red': {
      const h = 0.92, r = 0.3;
      add(new THREE.CylinderGeometry(r, r, h, 28, 1, true), kind === 'barrel_blue' ? M.barrelBlue : M.barrelRed);
      for (const s of [-1, 1]) {
        add(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.02, 28), M.lid, 0, s * (h / 2 - 0.01), 0);
        add(new THREE.TorusGeometry(r * 0.99, 0.012, 6, 28), M.lid, 0, s * (h / 2 - 0.005), 0, Math.PI / 2);
      }
      shapes.push({ t: 'cyl', a: [h / 2, r], p: [0, 0, 0] });
      half = h / 2; buoy = 1.6; density = 170;
      break;
    }
    case 'pallet': {
      for (let i = 0; i < 5; i++) box(0.14, 0.022, 1.2, M.pallet, -0.5 + i * 0.25, 0.058, 0, 0, 0, 0, false);
      for (const z of [-0.5, 0, 0.5]) box(0.8, 0.09, 0.1, M.pallet, 0, 0.0, z, 0, 0, 0, false);
      for (let i = 0; i < 3; i++) box(0.12, 0.022, 1.2, M.pallet, -0.34 + i * 0.34, -0.056, 0, 0, 0, 0, false);
      shapes.push({ t: 'box', a: [0.4, 0.068, 0.6], p: [0, 0, 0] });
      half = 0.07; buoy = 2.4; density = 220;
      break;
    }
    case 'plank': {
      box(2.4, 0.05, 0.25, M.wood, 0, 0, 0);
      half = 0.06; buoy = 2.4; density = 420;
      break;
    }
    case 'block': {
      const w = 0.39, h = 0.19, d = 0.19;
      box(w, 0.03, d, M.block, 0, h / 2 - 0.015, 0, 0, 0, 0, false);
      box(w, 0.03, d, M.block, 0, -h / 2 + 0.015, 0, 0, 0, 0, false);
      for (const x of [-w / 2 + 0.017, 0, w / 2 - 0.017]) box(0.034, h - 0.06, d, M.block, x, 0, 0, 0, 0, 0, false);
      for (const z of [-d / 2 + 0.015, d / 2 - 0.015]) box(w, h - 0.06, 0.03, M.block, 0, 0, z, 0, 0, 0, false);
      shapes.push({ t: 'box', a: [w / 2, h / 2, d / 2], p: [0, 0, 0] });
      half = h / 2; buoy = 0.6; density = 1500; friction = 0.9;
      break;
    }
    case 'cone': {
      add(new THREE.CylinderGeometry(0.022, 0.13, 0.66, 24, 1, true), M.cone, 0, 0.05, 0);
      box(0.38, 0.035, 0.38, M.coneBase, 0, -0.3, 0, 0, 0, 0, false);
      shapes.push({ t: 'box', a: [0.19, 0.018, 0.19], p: [0, -0.3, 0] });
      shapes.push({ t: 'cone', a: [0.33, 0.13], p: [0, 0.05, 0] });
      half = 0.35; buoy = 1.2; density = 160; friction = 0.8;
      break;
    }
    case 'chair': {
      const W = 0.44, H = 0.45;
      box(W, 0.035, W, M.woodDark, 0, 0, 0);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(0.035, H, 0.035, M.woodDark, x * (W / 2 - 0.03), -H / 2, z * (W / 2 - 0.03));
      for (const x of [-1, 1]) box(0.035, 0.46, 0.035, M.woodDark, x * (W / 2 - 0.03), 0.23, -W / 2 + 0.03, 0, 0, 0, false);
      box(W, 0.2, 0.025, M.woodDark, 0, 0.36, -W / 2 + 0.03);
      box(W - 0.05, 0.03, 0.02, M.woodDark, 0, 0.14, -W / 2 + 0.03, 0, 0, 0, false);
      shapes.push({ t: 'box', a: [W / 2, 0.23, 0.02], p: [0, 0.23, -W / 2 + 0.03] });
      half = 0.45; buoy = 1.8; density = 380;
      break;
    }
    case 'table': {
      const W = 1.4, D = 0.8, H = 0.74;
      box(W, 0.05, D, M.wood, 0, 0, 0);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(0.06, H - 0.05, 0.06, M.woodDark, x * (W / 2 - 0.07), -(H - 0.05) / 2 - 0.025, z * (D / 2 - 0.07));
      box(W - 0.2, 0.08, 0.025, M.woodDark, 0, -0.06, D / 2 - 0.07, 0, 0, 0, false);
      box(W - 0.2, 0.08, 0.025, M.woodDark, 0, -0.06, -D / 2 + 0.07, 0, 0, 0, false);
      half = 0.4; buoy = 1.8; density = 420;
      break;
    }
    case 'bench': {
      const L = 1.6;
      for (let i = 0; i < 3; i++) box(L, 0.035, 0.11, M.wood, 0, 0, -0.14 + i * 0.13, 0, 0, 0, false);
      shapes.push({ t: 'box', a: [L / 2, 0.02, 0.2], p: [0, 0, -0.01] });
      for (let i = 0; i < 2; i++) box(L, 0.1, 0.03, M.wood, 0, 0.2 + i * 0.13, -0.24 + i * -0.03, -0.2, 0, 0, false);
      shapes.push({ t: 'box', a: [L / 2, 0.14, 0.02], p: [0, 0.27, -0.26], r: [-0.2, 0, 0] });
      for (const x of [-L / 2 + 0.15, L / 2 - 0.15]) {
        box(0.05, 0.44, 0.05, M.paint, x, -0.23, 0.13);
        box(0.05, 0.8, 0.05, M.paint, x, 0.05, -0.18, -0.2);
        box(0.05, 0.05, 0.42, M.paint, x, -0.03, -0.03, 0, 0, 0, false);
      }
      half = 0.45; buoy = 1.6; density = 450;
      break;
    }
    case 'tire': {
      const R = 0.33, w = 0.22;
      add(new THREE.CylinderGeometry(R, R, w, 32, 1, true), M.rubber, 0, 0, 0, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) {
        add(new THREE.RingGeometry(0.17, R, 32), M.rubberSide, s * w / 2, 0, 0, 0, s * Math.PI / 2, 0);
        add(new THREE.CircleGeometry(0.17, 24), M.hub, s * (w / 2 - 0.03), 0, 0, 0, s * Math.PI / 2, 0);
      }
      shapes.push({ t: 'cyl', a: [w / 2, R], p: [0, 0, 0], r: [0, 0, Math.PI / 2] });
      half = R; buoy = 1.5; density = 230; friction = 1.0; restitution = 0.35;
      break;
    }
    case 'ball': {
      add(new THREE.SphereGeometry(0.3, 32, 20), M.ball);
      shapes.push({ t: 'ball', a: [0.3], p: [0, 0, 0] });
      half = 0.3; buoy = 6; density = 12; friction = 0.6; restitution = 0.75;
      break;
    }
    default:
      return makeLegacyProp('crate');
  }
  // lowest point of the visual, used to place it on the ground when spawned
  const bb = new THREE.Box3().setFromObject(group);
  const surface = /barrel/.test(kind) ? 'metal' : kind === 'block' ? 'plaster' : /tire|ball|cone/.test(kind) ? 'rubber' : 'wood';
  return { group, shapes, half, buoy, density, friction, restitution, surface, bottom: -bb.min.y, size: bb.getSize(new THREE.Vector3()) };
}

export function buildMap(game) {
  const { scene, world, RAPIER, decals } = game;
  const maxAniso = game.renderer.capabilities.getMaxAnisotropy();

  const orangeTex = canvasTexture(devGridCanvas({
    base: '#e07a2b', fine: 'rgba(110,45,5,0.30)', major: 'rgba(255,235,210,0.55)', edge: 'rgba(255,248,238,0.92)', text: 'rgba(255,246,230,0.9)',
  }), { aniso: maxAniso });
  const whiteTex = canvasTexture(devGridCanvas({
    base: '#f1f5f9', fine: 'rgba(120,135,155,0.35)', major: 'rgba(90,105,125,0.55)', edge: 'rgba(70,82,100,0.8)', text: 'rgba(70,82,100,0.85)', noise: 5,
  }), { aniso: maxAniso });
  const blueTex = canvasTexture(devGridCanvas({
    base: '#4f7fa8', fine: 'rgba(20,40,70,0.35)', major: 'rgba(210,230,255,0.4)', edge: 'rgba(225,238,255,0.7)', text: 'rgba(225,238,255,0.8)',
  }), { aniso: maxAniso });
  const greyTex = canvasTexture(devGridCanvas({
    base: '#8b939c', fine: 'rgba(40,45,50,0.3)', major: 'rgba(230,235,240,0.4)', edge: 'rgba(235,240,245,0.75)', text: 'rgba(235,240,245,0.8)',
  }), { aniso: maxAniso });

  const mats = {
    orange: new THREE.MeshStandardMaterial({ map: orangeTex, roughness: 0.86, metalness: 0 }),
    white: new THREE.MeshStandardMaterial({ map: whiteTex, roughness: 0.8, metalness: 0 }),
    blue: new THREE.MeshStandardMaterial({ map: blueTex, roughness: 0.6, metalness: 0 }),
    grey: new THREE.MeshStandardMaterial({ map: greyTex, roughness: 0.75, metalness: 0.05 }),
  };

  const root = new THREE.Group();
  root.name = 'map';
  scene.add(root);
  // what belongs to the map that is loaded now, and goes when another one is
  const land = new THREE.Group(), statics = [], GRID = { minX: MAP.minX, maxX: MAP.maxX, minZ: MAP.minZ, maxZ: MAP.maxZ, canal: { ...MAP.canal }, bridges: MAP.bridges, spawn: { ...MAP.spawn } }; root.add(land);
  const stat = (d) => { const c = world.createCollider(d); statics.push(c); return c; };

  function addBox(cx, cy, cz, sx, sy, sz, mat, { paint = true, cast = true, surface = 'concrete' } = {}) {
    const geo = worldUVBox(sx, sy, sz, cx, cy, cz, 2.0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    land.add(mesh);
    const col = stat(
      RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(cx, cy, cz)
        .setFriction(0.85).setCollisionGroups(igroups(GROUP.STATIC, ALL_GROUPS)),
    );
    game.colliderInfo.set(col.handle, { type: 'static', surface });
    if (paint) decals.registerBox(cx, cy, cz, sx / 2, sy / 2, sz / 2);
    return mesh;
  }

  const C = MAP.canal;
  function buildGrid() {
  const FT = 2.1; // floor slab thickness
  // Floor slabs around the recessed canal
  addBox(0, -FT / 2, (C.maxZ + MAP.maxZ) / 2, MAP.maxX - MAP.minX, FT, MAP.maxZ - C.maxZ, mats.orange, { cast: false });
  addBox(0, -FT / 2, (C.minZ + MAP.minZ) / 2, MAP.maxX - MAP.minX, FT, C.minZ - MAP.minZ, mats.orange, { cast: false });
  addBox((MAP.minX + C.minX) / 2, -FT / 2, 0, C.minX - MAP.minX, FT, C.maxZ - C.minZ, mats.orange, { cast: false });
  addBox((C.maxX + MAP.maxX) / 2, -FT / 2, 0, MAP.maxX - C.maxX, FT, C.maxZ - C.minZ, mats.orange, { cast: false });
  // Canal floor
  addBox(0, (C.bottom - FT + C.bottom) / 2 + 0.25, 0, C.maxX - C.minX, FT - 0.5, C.maxZ - C.minZ, mats.blue, { cast: false });
  // Entry steps at both canal ends
  for (const dir of [1, -1]) {
    const x0 = dir > 0 ? C.minX : C.maxX;
    for (let k = 0; k < 4; k++) {
      const top = -0.32 * (k + 1);
      const h = top - C.bottom;
      const xc = x0 + dir * (0.45 * k + 0.225);
      addBox(xc, C.bottom + h / 2, 0, 0.45, h, 4, mats.grey, { cast: false });
    }
  }
  // Bridges with railings
  for (const b of MAP.bridges) {
    const bx = (b.minX + b.maxX) / 2;
    addBox(bx, -0.15, 0, b.maxX - b.minX, 0.3, C.maxZ - C.minZ, mats.grey, { cast: true });
    for (const side of [-1, 1]) {
      const rx = bx + side * ((b.maxX - b.minX) / 2 - 0.06);
      addBox(rx, 1.0, 0, 0.12, 0.1, C.maxZ - C.minZ + 0.4, mats.white, { paint: false });
      for (let z = C.minZ; z <= C.maxZ + 0.01; z += 2.5) {
        const post = new THREE.Mesh(roundedBox(0.1, 1.0, 0.1, 0.01), mats.white);
        post.position.set(rx, 0.5, z);
        post.castShadow = true;
        land.add(post);
      }
      const col = stat(RAPIER.ColliderDesc.cuboid(0.06, 0.5, (C.maxZ - C.minZ) / 2).setTranslation(rx, 0.5, 0)
        .setCollisionGroups(igroups(GROUP.STATIC, ALL_GROUPS)));
      game.colliderInfo.set(col.handle, { type: 'static', surface: 'metal' });
    }
  }
  // Low perimeter walls (orange)
  const WH = 2.6, WT = 0.6;
  addBox(0, WH / 2, MAP.minZ - WT / 2, MAP.maxX - MAP.minX + WT * 2, WH, WT, mats.orange);
  addBox(0, WH / 2, MAP.maxZ + WT / 2, MAP.maxX - MAP.minX + WT * 2, WH, WT, mats.orange);
  addBox(MAP.minX - WT / 2, WH / 2, 0, WT, WH, MAP.maxZ - MAP.minZ, mats.orange);
  addBox(MAP.maxX + WT / 2, WH / 2, 0, WT, WH, MAP.maxZ - MAP.minZ, mats.orange);
  // Low orange curb blocks along the canal edges for cover / props
  for (const x of [-38, 38]) addBox(x, 0.5, -20, 2, 1, 2, mats.orange);

  // White grid alignment walls
  const whiteWalls = [
    { c: [0, 4, -16.3], s: [30, 8, 0.6] },
    { c: [-15.3, 3, -12.3], s: [0.6, 6, 7.4] },
    { c: [15.3, 3, -12.3], s: [0.6, 6, 7.4] },
    { c: [-26, 2.5, 21], s: [16, 5, 0.6] },
    { c: [26, 2.5, 21], s: [12, 5, 0.6] },
    { c: [-34, 2.5, -24], s: [0.6, 5, 12] },
  ];
  for (const w of whiteWalls) addBox(...w.c, ...w.s, mats.white, { surface: 'plaster' });

  // Height rulers on wall faces
  const rulerTex = canvasTexture(rulerCanvas(), { repeat: false, aniso: maxAniso });
  function ruler(x, z, h, ry) {
    const g = new THREE.PlaneGeometry(0.5, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (h / 8));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: rulerTex, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1 }));
    m.position.set(x, h / 2, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    land.add(m);
  }
  ruler(-14.4, -15.99, 8, 0);
  ruler(14.4, -15.99, 8, 0);
  ruler(-0.0, -15.99, 8, 0);
  ruler(-33.4, 20.69, 5, Math.PI);
  ruler(20.4, 20.69, 5, Math.PI);

  }

  // Sky dome
  const sunDir = new THREE.Vector3(-0.42, 0.78, 0.46).normalize(), SUN0 = sunDir.clone();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: {
        uSun: { value: sunDir }, uTop: { value: new THREE.Color('#1556c9') },
        uHor: { value: new THREE.Color('#a9d3ff') }, uLow: { value: new THREE.Color('#9ab3cc') }, uDisc: { value: 1 },
      },
      vertexShader: SKY_VS, fragmentShader: SKY_FS,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // Lighting
  const hemi = new THREE.HemisphereLight('#cfe3ff', '#b8794a', 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3df', 2.9);
  sun.position.copy(sunDir).multiplyScalar(80);
  sun.castShadow = true;
  const isMobile = game.isMobile;
  sun.shadow.mapSize.set(isMobile ? 1536 : 4096, isMobile ? 1536 : 4096);
  const sc = sun.shadow.camera;
  { const w = isMobile ? 42 : 56, h = isMobile ? 40 : 50; sc.left = -w; sc.right = w; sc.top = h; sc.bottom = -h; } sc.near = 10; sc.far = 200;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  scene.add(sun.target);
  scene.fog = new THREE.Fog('#b4d8ff', 120, 420);

  // Water
  const ripples = [];
  for (let i = 0; i < 10; i++) ripples.push(new THREE.Vector4(0, 0, -100, 0));
  let ripIdx = 0;
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uSun: { value: sunDir },
      uTop: { value: new THREE.Color('#1d5fd0') }, uHor: { value: new THREE.Color('#bfe0ff') },
      uDeep: { value: new THREE.Color('#0b3a5a') }, uShallow: { value: new THREE.Color('#1f7f96') },
      uRip: { value: ripples }, uBounds: { value: new THREE.Vector4(C.minX, C.maxX, C.minZ, C.maxZ) },
    },
    vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, depthWrite: false,
  });
  const wgeo = new THREE.PlaneGeometry(C.maxX - C.minX, C.maxZ - C.minZ, 120, 20);
  wgeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(wgeo, waterMat);
  water.position.set(0, C.surface, 0);
  water.renderOrder = 3;
  root.add(water);

  const causticMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv2; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vUv2 = w.xz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: CAUSTIC_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const cgeo = new THREE.PlaneGeometry(C.maxX - C.minX, C.maxZ - C.minZ);
  cgeo.rotateX(-Math.PI / 2);
  const caustics = new THREE.Mesh(cgeo, causticMat);
  caustics.position.set(0, C.bottom + 0.006, 0);
  root.add(caustics);

  // FX for splashes (shared particle systems passed in)
  function splash(x, z, strength = 1, opts = {}) {
    const fx = game.fx;
    const wt = opts.y ?? waterTop(x, z); if (wt < -800) return; if (MAP.onSplash) MAP.onSplash(x, z, strength);
    const y = wt + 0.02;
    const n = Math.min(60, Math.round(10 + strength * 22));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(0.4, 2.2) * Math.min(2.2, 0.6 + strength * 0.5);
      fx.splash.spawn({
        x: x + Math.cos(a) * rand(0, 0.15), y, z: z + Math.sin(a) * rand(0, 0.15),
        vx: Math.cos(a) * sp * 0.6, vy: rand(1.5, 4.5) * Math.min(1.8, 0.5 + strength * 0.45), vz: Math.sin(a) * sp * 0.6,
        life: rand(0.45, 1.0), s0: rand(0.03, 0.08), s1: rand(0.1, 0.22), a0: 0.85, a1: 0, grav: 9.8, drag: 0.8,
        color: [0.85, 0.93, 1.0],
      });
    }
    for (let i = 0; i < 4; i++) {
      fx.splash.spawn({
        x: x + rand(-0.2, 0.2), y: y + 0.03, z: z + rand(-0.2, 0.2), vx: rand(-0.3, 0.3), vy: 0, vz: rand(-0.3, 0.3),
        life: rand(0.9, 1.6), s0: 0.1 * strength + 0.12, s1: 0.32 * strength + 0.3, a0: 0.2, a1: 0, color: [0.86, 0.93, 0.98], lockY: y + 0.02,
      });
    }
    const r = ripples[ripIdx];
    ripIdx = (ripIdx + 1) % ripples.length;
    r.set(x, z, waterMat.uniforms.uTime.value, Math.min(1.4, 0.25 + strength * 0.5));
    if (!opts.silent) game.audio.splash({ x, y, z }, strength);
  }

  function inWaterVolume(x, y, z) {
    return y < waterTop(x, z);
  }

  // Physics props (map furniture plus anything spawned from the menu or the tool gun)
  const props = [];
  const MAX_SPAWNED = 250;
  const _e = new THREE.Euler(), _qq = new THREE.Quaternion();
  const lightProps = new Set();
  function addProp(kind, x, y, z, ry = 0, spawned = false, quat = null, opts = {}) {
    const P = makeProp(kind);
    root.add(P.group);
    const q = quat ? _qq.copy(quat) : _qq.setFromEuler(_e.set(0, ry, 0));
    const small = Math.min(P.size.x, P.size.y, P.size.z) < 0.16;
    const bd = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setAngularDamping(0.3).setLinearDamping(0.05).setCcdEnabled(P.half < 0.1 || small);
    if (P.asset && P.asset.balloon) bd.setLinearDamping(1.4).setAngularDamping(1.5);
    const still = !!(P.asset && P.asset.fixed); const body = world.createRigidBody(still ? RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }) : bd);
    const cols = [];
    const groups = igroups(GROUP.PROP, ALL_GROUPS);
    if (P.asset) {
      // Blender colliders at unit density, then the density is set so the body weighs what the prop should
      let vol = 0;
      for (const d of P.asset.lazy || opts.bare ? [] : colliderDescs(RAPIER, kind)) {
        d.setDensity(1).setFriction(P.friction).setRestitution(P.restitution).setCollisionGroups(groups)
          .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(Math.max(30, P.asset.mass * 25));
        const c = world.createCollider(d, body);
        vol += c.volume();
        cols.push(c);
      }
      const dens = P.asset.mass / Math.max(1e-6, vol);
      const W = P.asset.cols, own = !still && W.length === cols.length && W[0] && W[0].w !== undefined; // the parts of a found object each weigh what they weigh
      cols.forEach((c, i) => c.setDensity(still ? 0 : own ? P.asset.mass * W[i].w / Math.max(1e-7, c.volume()) : dens));
      body.recomputeMassPropertiesFromColliders();
    } else {
      for (const sh of P.shapes) {
        let d;
        if (sh.t === 'box') d = RAPIER.ColliderDesc.cuboid(...sh.a);
        else if (sh.t === 'cyl') d = RAPIER.ColliderDesc.cylinder(...sh.a);
        else if (sh.t === 'cone') d = RAPIER.ColliderDesc.cone(...sh.a);
        else d = RAPIER.ColliderDesc.ball(...sh.a);
        d.setTranslation(...sh.p);
        if (sh.r) { const qq = _qq.setFromEuler(_e.set(sh.r[0], sh.r[1], sh.r[2])); d.setRotation({ x: qq.x, y: qq.y, z: qq.z, w: qq.w }); }
        d.setDensity(P.density).setFriction(P.friction).setRestitution(P.restitution).setCollisionGroups(groups);
        cols.push(world.createCollider(d, body));
      }
    }
    const prop = {
      kind, group: P.group, body, col: cols[0], cols, home: spawned ? null : { x, y, z, ry }, floater: null, spawned,
      meta: P.asset || null, surface: P.surface, size: P.size, bottom: P.bottom,
      frozen: false, hp: P.asset && P.asset.explosive ? 40 : Infinity, lastSound: 0, born: game.simTime,
    };
    if (still) { prop.still = true; prop.fixedMass = P.asset.mass; P.group.position.set(x, y, z); P.group.quaternion.copy(q); }
    for (const c of cols) game.colliderInfo.set(c.handle, { type: 'prop', prop });
    { const D = P.asset && assetDef(kind); if (D && D.big) prop.big = true; }
    if (!still) prop.floater = { body, half: Math.max(0.08, P.half), buoy: P.buoy, drag: 1.2, wasIn: false, splash: 1 };
    if (prop.floater) game.floaters.add(prop.floater);
    if (P.asset && P.asset.balloon) {
      prop.lift = 60;
      body.addForce({ x: 0, y: prop.lift, z: 0 }, true);
    }
    if (P.asset && P.asset.light) {
      const L = P.asset.light;
      prop.light = { off: new THREE.Vector3(L.x || 0, L.y || 0, L.z || 0), color: new THREE.Color('#' + (L.color || 'ffffff')), intensity: L.intensity || 4, dist: L.dist || 8, on: true };
      lightProps.add(prop);
    }
    props.push(prop);
    if (game.yard) game.yard.dress(prop);
    if (game.devices) game.devices.attach(prop); if (game.net) game.net.born(prop);
    if (spawned) {
      let n = 0;
      for (const p of props) if (p.spawned && !p.frag) n++;
      for (let i = 0; n > MAX_SPAWNED && i < props.length; i++) if (props[i].spawned && !props[i].frag) { removeProp(props[i]); n--; i--; }
    }
    return prop;
  }
  function boxAround(d) {
    const v = (d.shape && d.shape.vertices) || [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], t = d.translation || { x: 0, y: 0, z: 0 };
    for (let i = 0; i < v.length; i++) if (Number.isFinite(v[i])) { lo[i % 3] = Math.min(lo[i % 3], v[i]); hi[i % 3] = Math.max(hi[i % 3], v[i]); }
    if (!lo.every(Number.isFinite)) { lo.fill(-0.01); hi.fill(0.01); }
    return RAPIER.ColliderDesc.cuboid(...lo.map((l, k) => Math.max(0.004, (hi[k] - l) / 2))).setTranslation(t.x + (lo[0] + hi[0]) / 2, t.y + (lo[1] + hi[1]) / 2, t.z + (lo[2] + hi[2]) / 2);
  }
  /** Replace a prop's colliders (it broke, bent or lost pieces), keeping its body, at a new total mass. */
  function setColliders(prop, descs, mass) {
    const ph = physClass(prop.physCls || (prop.meta && prop.meta.phys) || 'wood'), groups = igroups(GROUP.PROP, ALL_GROUPS), made = [], mem = new Map(); let vol = 0;
    const dress = (d) => {
      d.setDensity(1).setFriction(ph.friction).setRestitution(ph.restitution).setCollisionGroups(groups).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(Math.max(6, mass * 60));
      if (game.tools && game.tools.noCollide.size) d.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
      return d;
    };
    for (const d of descs) {
      let c = null;
      // the hull is only worked out here: a splinter too thin to have one gets a box of the same extent
      try { c = world.createCollider(dress(d), prop.body); } catch (e) { c = world.createCollider(dress(boxAround(d)), prop.body); }
      vol += Math.max(1e-9, c.volume()); made.push(c); if (d.mem) mem.set(c.handle, d.mem);
    }
    prop.memOf = mem.size ? mem : null;
    for (const c of prop.cols) { game.colliderInfo.delete(c.handle); if (c.isValid()) world.removeCollider(c, false); }
    const lid = prop.dev && prop.dev.lid && mem.size === made.length ? mass / made.reduce((s, c) => s + mem.get(c.handle).m, 0) : 0; // layers of a thin lid lie inside each other: weigh them as what they are
    for (const c of made) { c.setDensity(prop.still ? 0 : lid ? lid * mem.get(c.handle).m / Math.max(1e-9, c.volume()) : mass / vol); game.colliderInfo.set(c.handle, { type: 'prop', prop }); }
    prop.cols = made; prop.col = made[0]; prop.body.recomputeMassPropertiesFromColliders();
  }
  /** A piece broken off a prop, as a prop of its own. */
  function addFragment({ from, descs, mass, phys, pos, quat, lin, ang, size }) {
    const mn = Math.min(size.x, size.y, size.z), body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setLinvel(lin.x, lin.y, lin.z).setAngvel({ x: ang.x, y: ang.y, z: ang.z }).setAngularDamping(0.5).setLinearDamping(0.06).setSoftCcdPrediction(mn < 0.12 ? 0.3 : 0)); // soft: the hard kind holds a piece still inside whatever it broke off from while gravity keeps winding it up
    const group = new THREE.Group(); group.position.copy(pos); group.quaternion.copy(quat); root.add(group);
    const ph = physClass(phys), prop = { kind: from.kind, frag: true, name: propName(from.kind) + ' Piece', group, body, col: null, cols: [], home: null, floater: null, spawned: true, meta: null, physCls: phys, surface: ph.surface, size, bottom: size.y / 2, frozen: false, hp: Infinity, lastSound: 0, born: game.simTime - 0.2 };
    setColliders(prop, descs, mass);
    prop.floater = { body, half: Math.max(0.03, size.y / 2), buoy: { wood: 2.2, plastic: 1.3, fabric: 1.2, cardboard: 1.8, food: 1.1, paper: 1.5 }[phys] || 0.4, drag: 1.4, wasIn: false, splash: 0.5 };
    game.floaters.add(prop.floater); props.push(prop); return prop;
  }
  function removeProp(prop) {
    const i = props.indexOf(prop);
    if (i < 0) return;
    props.splice(i, 1); if (prop.nid) game.net.lost(prop);
    if (prop.onRemove) prop.onRemove();
    if (prop.dev) prop.dev.dispose();
    // the drum, door, shaft or rod of a machine goes with the machine
    if (prop.asChild && prop.devPart) { const m = prop.devPart.prop; prop.devPart = null; if (props.includes(m)) removeProp(m); }
    if (game.tools) game.tools.onPropRemoved(prop);
    for (const c of prop.cols) game.colliderInfo.delete(c.handle);
    game.floaters.delete(prop.floater);
    lightProps.delete(prop);
    if (prop.body.isValid()) world.removeRigidBody(prop.body);
    root.remove(prop.group);
    // Blender props share geometry between copies; only the procedural fallback owns its own
    if (!prop.meta || prop.ownGeo) prop.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
  function groundBelow(x, z) {
    let ground = floorAt(x, z);
    const hit = world.castRay(new RAPIER.Ray({ x, y: ground + 6, z }, { x: 0, y: -1, z: 0 }), 8, true, undefined, igroups(ALL_GROUPS, GROUP.STATIC | GROUP.PROP));
    if (hit) ground = Math.max(ground, ground + 6 - hit.timeOfImpact);
    return ground;
  }
  function propBottom(kind) {
    const d = assetDef(kind);
    if (d) return -d.meta.lo[1];
    const P = makeProp(kind);
    P.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    return P.bottom;
  }
  /** Spawn a prop in front of a point, resting on whatever is below. */
  function spawnProp(kind, x, z, ry, dropFrom = 0) {
    if (game.vehicles && game.vehicles.is(kind)) return game.vehicles.spawn(kind, x, groundBelow(x, z), z, ry + Math.PI, true);
    const y = groundBelow(x, z) + propBottom(kind) + 0.03 + dropFrom;
    return addProp(kind, x, y, z, ry, true);
  }
  const _n = new THREE.Vector3(), _c = new THREE.Vector3(), _sq = new THREE.Quaternion();
  /** Spawn a prop against a surface (tool gun): pushed out along the normal so its bounds clear it. */
  function spawnPropAt(kind, point, normal, yaw) {
    if (game.vehicles && game.vehicles.is(kind)) return game.vehicles.spawn(kind, point.x, point.y, point.z, yaw + Math.PI, true);
    const d = assetDef(kind);
    _sq.setFromEuler(_e.set(0, yaw, 0));
    _n.copy(normal).normalize();
    let push = 0.4;
    if (d) {
      const lo = d.meta.lo, hi = d.meta.hi;
      push = -Infinity;
      for (let i = 0; i < 8; i++) {
        _c.set(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]).applyQuaternion(_sq);
        push = Math.max(push, -_c.dot(_n));
      }
    } else push = propBottom(kind);
    const p = _c.copy(point).addScaledVector(_n, push + 0.02);
    return addProp(kind, p.x, p.y, p.z, yaw, true);
  }
  /** Map furniture: placed resting on the floor (optionally on top of something of height `on`). */
  const homes = [];
  function place(kind, x, z, ry = 0, on = 0) {
    const y = floorAt(x, z) + propBottom(kind) + on + 0.005;
    const prop = addProp(kind, x, y, z, ry, false);
    homes.push({ kind, x, y, z, ry, prop });
    return prop;
  }
  function furnishGrid() {
  // stacks
  place('crate', 8, 14, 0.1); place('crate', 9.05, 14.2, -0.05); place('crate', 8.5, 14.1, 0.3, 0.92);
  place('crate', -9, 12, 0.4); place('crate', -20, -26, 0.2); place('crate', -19, -27.2, 0.5);
  place('crate', 23, -24, 0.2); place('crate', 4, 28, 0.2);
  place('barrel_blue', 10.6, 15.2); place('barrel_red', 11.4, 14.3); place('barrel_blue', -10.4, 13.1);
  place('barrel_blue', -6, -28); place('barrel_red', 21, -26); place('barrel_blue', 21.8, -25.2);
  place('barrel_blue', 34, 10);
  place('table', -14, 18, 0.3); place('chair', -13.2, 18.9, 2.9); place('chair', -14.9, 17.2, -0.3);
  place('bench', 16, 22, Math.PI); place('cone', 3, -10); place('cone', 4.2, -10); place('cone', 5.4, -10);
  place('pallet', -24, -16, 0.4); place('tire', -23.5, -14.4, 0.2); place('ball', 12, -6);
  if (assetDef('barrel_explosive')) {
    place('barrel_explosive', -26, 8, 0.2); place('barrel_explosive', -25.2, 8.6, 1.1);
    place('cardboard', 6.4, 14.6, 0.3); place('cardboard_small', 6.9, 15.3, 0.9);
    place('milk_crate', -12.6, 13.5, 0.2); place('trash_can', 14.5, 20.8); place('wheelie_bin', -8.8, -27.6, 0.4);
    place('sawhorse', -22.4, -17.6, 1.2); place('plank', -22.4, -15.2, 0.2);
  }
  }

  // Light-emitting props share a small fixed pool of point lights (changing the number of lights
  // in the scene would recompile every shader), assigned to the props nearest the camera.
  const lightPool = [];
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight('#ffffff', 0, 8, 2); l.castShadow = false; root.add(l); lightPool.push(l); }
  const _lp = new THREE.Vector3();
  function updatePropLights(camera) {
    const list = [];
    for (const p of lightProps) {
      if (!p.light.on) continue;
      _lp.copy(p.light.off).applyQuaternion(p.group.quaternion).add(p.group.position);
      list.push({ p, d: _lp.distanceToSquared(camera.position), pos: _lp.clone() });
    }
    for (const p of api.lamps) if (p.on !== false) list.push({ p: { light: p }, d: p.pos.distanceToSquared(camera.position), pos: p.pos });
    if (game.glows) { for (const l of game.glows) if (l.intensity > 0.01) list.push({ p: { light: { color: l.color, intensity: l.intensity, dist: l.distance, decay: l.decay } }, d: l.position.distanceToSquared(camera.position) / (1 + l.intensity), pos: l.position }); }
    list.sort((a, b) => a.d - b.d);
    for (let i = 0; i < lightPool.length; i++) {
      const l = lightPool[i], e = list[i];
      if (!e) { l.intensity = 0; continue; }
      l.position.copy(e.pos);
      l.color.copy(e.p.light.color);
      l.intensity = e.p.light.intensity;
      l.distance = e.p.light.dist ?? e.p.light.distance ?? 0; l.decay = e.p.light.decay || 2;
    }
  }

  function syncProps() {
    for (const p of props) {
      if (p.still) continue;
      const t = p.body.translation(), q = p.body.rotation();
      p.group.position.set(t.x, t.y, t.z);
      p.group.quaternion.set(q.x, q.y, q.z, q.w); if (p.jolt) shudder(p);
    }
  }
  function clearSpawnedProps() {
    if (game.sheets) game.sheets.clear();
    if (game.destruction) game.destruction.clear(); if (game.wrecks) game.wrecks.clear();
    for (const p of props.slice()) if (p.spawned) removeProp(p);
  }
  const _la = new THREE.Color(), _lb = new THREE.Color();
  /** The light between two looks: 0 the first, 1 the second. */
  function mood(a, b, k) { const A = { ...LOOK, ...a }, B = { ...LOOK, ...b }, u = sky.material.uniforms, c = (to, n) => to.copy(_la.set(A[n])).lerp(_lb.set(B[n]), k), f = (n, d) => (A[n] ?? d) + ((B[n] ?? d) - (A[n] ?? d)) * k; c(u.uTop.value, 'top'); c(u.uHor.value, 'hor'); c(u.uLow.value, 'low'); c(hemi.color, 'sky'); c(hemi.groundColor, 'ground'); hemi.intensity = f('hemi', 1); c(sun.color, 'sun'); sun.intensity = f('sunI', 1); c(scene.fog.color, 'fog'); scene.fog.near = f('near', 100); scene.fog.far = f('far', 400); api0.far = f('cam', 1500); if (A.dir && B.dir) sunDir.set(...A.dir).normalize().lerp(_lp.set(...B.dir).normalize(), k).normalize(); u.uDisc.value = f('disc', 1); scene.environmentIntensity = f('env', 0.45); if (game.renderer) game.renderer.toneMappingExposure = f('expo', 1); }
  /** Swap the whole map: the old ground, walls and everything on it go, the new one is built in their place. */
  const api0 = { far: 1500 }; let current = null; const makers = { grid: { bounds: GRID, build() { buildGrid(); furnishGrid(); } } };
  function load(id) {
    const mk = makers[id]; if (!mk) return false; if (current && makers[current].leave) makers[current].leave();
    if (game.flora) game.flora.clear(); if (game.air) game.air.clear(); if (game.plumes) game.plumes.clear(); if (game.tracks) game.tracks.clear(); if (game.snow) game.snow.off(); if (game.map) game.map.paved = null; if (game.tools) game.tools.clearConstraints(); if (game.sheets) game.sheets.clear(); if (game.destruction) game.destruction.clear(); if (game.wrecks) game.wrecks.clear();
    for (const p of props.slice()) removeProp(p); homes.length = 0;
    for (const c of statics) { game.colliderInfo.delete(c.handle); if (c.isValid()) world.removeCollider(c, false); } statics.length = 0;
    dropFlocks(api); for (const o of land.children.slice()) { land.remove(o); o.traverse((m) => { if (m.geometry && !m.userData.shared) m.geometry.dispose(); }); }
    decals.clear(); decals.surfaces.clear();
    const B = mk.bounds; MAP.minX = B.minX; MAP.maxX = B.maxX; MAP.minZ = B.minZ; MAP.maxZ = B.maxZ; Object.assign(MAP.canal, B.canal || { minX: 9e5, maxX: 9e5, minZ: 9e5, maxZ: 9e5, bottom: -1.6, surface: -900 }); MAP.bridges = B.bridges || []; MAP.pools = B.pools || []; Object.assign(MAP.spawn, { y: 0.05, yaw: 0 }, B.spawn);
    api.lamps.length = 0; api.deep = false; water.visible = caustics.visible = !!B.canal; look(mk.look || {}); current = id; api.id = id; api.lineup = mk.lineup || null; api.tick = mk.tick || null; return mk.build(api) || true;
  }
  const LOOK = { top: '#1556c9', hor: '#a9d3ff', low: '#9ab3cc', sky: '#cfe3ff', ground: '#b8794a', hemi: 1.15, sun: '#fff3df', sunI: 2.9, fog: '#b4d8ff', near: 120, far: 420 };
  function look(o) { const L = { ...LOOK, ...o }, u = sky.material.uniforms; u.uTop.value.set(L.top); u.uHor.value.set(L.hor); u.uLow.value.set(L.low); hemi.color.set(L.sky); hemi.groundColor.set(L.ground); hemi.intensity = L.hemi; sun.color.set(L.sun); sun.intensity = L.sunI; scene.fog.color.set(L.fog); scene.fog.near = L.near; scene.fog.far = L.far; api0.far = L.cam || 1500; sunDir.copy(L.dir ? _lp.set(...L.dir).normalize() : SUN0); u.uDisc.value = L.disc ?? 1; scene.environmentIntensity = L.env ?? 0.45; if (game.renderer) game.renderer.toneMappingExposure = L.expo ?? 1; }
  function resetProps() {
    if (current !== 'grid') return load(current);
    clearSpawnedProps();
    if (game.tools) game.tools.clearConstraints();
    // map furniture the player removed or blew up comes back; the rest is thawed and put home
    for (const h of homes) {
      let p = h.prop;
      if (p.ds && props.includes(p)) removeProp(p);
      if (!props.includes(p)) { p = addProp(h.kind, h.x, h.y, h.z, h.ry, false); h.prop = p; continue; }
      if (p.frozen) { p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); p.frozen = false; }
      p.body.setTranslation({ x: h.x, y: h.y, z: h.z }, true);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, h.ry, 0));
      p.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  function update(dt, time, camera) {
    waterMat.uniforms.uTime.value = time;
    causticMat.uniforms.uTime.value = time;
    sky.position.copy(camera.position); { const v = game.vehicles && game.vehicles.driving, n = api0.far > 2000 ? (v && !game.vehicles.view ? 0.15 : 0.05) : isMobile && api0.far <= 500 ? 0.07 : 0.03; if (camera.far !== api0.far || camera.near !== n) { camera.far = api0.far; camera.near = n; camera.updateProjectionMatrix(); } }
    sun.position.copy(camera.position).addScaledVector(sunDir, 80);
    sun.position.x = Math.round(sun.position.x / 4) * 4;
    sun.position.z = Math.round(sun.position.z / 4) * 4;
    sun.target.position.set(sun.position.x - sunDir.x * 80, sun.position.y - sunDir.y * 80, sun.position.z - sunDir.z * 80);
    syncProps();
    updatePropLights(camera);
    if (api.tick) api.tick(dt, camera);
  }

  const wreckKind = (k) => (/_(nose|s\d|tail)L?$/.test(k) ? 'hull' : /_(wing\d|fin|stab)L?$/.test(k) ? 'wing' : /_(t?eng\d|intake)L?$/.test(k) ? 'engine' : /^(f\d|t\d)/.test(k) ? 'jet' : 'scrap');
  /** Turn something that stood fixed into a loose body, with solid shapes instead of a surface mesh. */
  function release(prop, mass = 0) {
    if (!prop.still) return; prop.still = false; const D = game.destruction.structure(prop), m = mass || prop.fixedMass || 100;
    setColliders(prop, game.destruction.collidersOf(D.members, D.off, prop.sect ? 60 : 26), m); prop.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); if (prop.sect && m > 160) game.wrecks.add(prop, wreckKind(prop.kind)); prop.brokeAt = game.simTime; if (prop.onFree) prop.onFree();
  }
  const api = { lamps: [], mood, sky, root, land, stat, addBox, place, load, makers, release, get props() { return props; }, mats, splash, inWaterVolume, update, resetProps, syncProps, spawnProp, spawnPropAt, propBottom, addProp, removeProp, setColliders, addFragment, clearSpawnedProps, lightProps, sun, sunDir, hemi, water, ripples };
  load('grid'); return api;
}

/** Buoyancy + water drag for registered floaters; triggers splashes on entry. */
export function waterStep(game, dt) {
  for (const f of game.floaters) {
    const b = f.body;
    if (!b || !b.isValid()) continue;
    const t = b.translation();
    const P = poolAt(t.x, t.z, -0.05); if (!P) { f.wasIn = false; continue; }
    const top = P.top ? P.top(t.x, t.z) : P.surface, bottom = t.y - f.half;
    const depth = top - bottom;
    if (depth <= 0) {
      if (f.wasIn && t.y > top + f.half + 0.2) f.wasIn = false;
      continue;
    }
    const frac = Math.min(1, depth / (f.half * 2));
    const v = b.linvel();
    if (!f.wasIn) {
      f.wasIn = true;
      if (v.y < -1.2 && f.splash) game.map.splash(t.x, t.z, Math.min(2.5, (-v.y * 0.35) * f.splash));
    }
    if (b.isSleeping()) b.wakeUp();
    if (f.wade) f.wade(dt, frac);
    const m = b.mass();
    const up = m * 9.81 * f.buoy * frac * dt;
    const drag = Math.min(1, f.drag * frac * dt * 3), F = P.flow ? (typeof P.flow === 'function' ? P.flow(t.x, t.z) : P.flow) : null;
    b.applyImpulse({ x: ((F ? F[0] : 0) - v.x) * m * drag, y: up - v.y * m * drag, z: ((F ? F[1] : 0) - v.z) * m * drag }, true);
    const w = b.angvel();
    const ad = Math.max(0, 1 - frac * dt * 2.5);
    b.setAngvel({ x: w.x * ad, y: w.y * ad, z: w.z * ad }, true);
  }
}
