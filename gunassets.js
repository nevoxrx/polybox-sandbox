// gunassets.js - loads the Blender-built firearm models (guns.glb) and turns them into the same
// { model, A, parts, ... } objects the procedural builders return. The GLB holds one node tree per
// gun: empties for every moving part and anchor (tagged with their blueprint ids), one mesh per
// material per part with smooth weighted normals, and a vertex-colour channel carrying baked
// ambient occlusion and edge highlights. The GLB ships base64-encoded in gunsdata.js. If it can't be loaded the game keeps using the
// procedural models from gunmodels.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { handgunMaterials, pccMaterials } from './gunmodels.js';
import { assetTexture } from './assets.js';

/** Vertex colour = ambient occlusion x (BASE .. 1 edge highlight); materials are lifted by 1 / BASE. */
const BASE = 0.84;
const TRANSPARENT = new Set(['glass', 'reticle', 'dot', 'lens', 'smoke']);

let GUNS = null;
let BENCH = null;

function allMaterials() {
  return { ...handgunMaterials(), ...pccMaterials() };
}

/**
 * Blender-baked surface textures for the gun finishes: [texture, repeats per metre, normal strength,
 * linear mean of the texture (the base colour is lifted by its inverse), true (or a tint) = the texture carries the colour].
 */
const GUN_TEX = {
  polymer: ['plastic', 9, 0.35, 0.95], polymerG: ['stipple', 16, 0.7, 0.83], fde: ['plastic', 9, 0.35, 0.95], odg: ['plastic', 9, 0.35, 0.95],
  coyote: ['plastic', 9, 0.35, 0.95], plum: ['plastic', 9, 0.35, 0.95], grey: ['plastic', 9, 0.35, 0.95], bakelite: ['plastic', 9, 0.3, 0.95],
  anod: ['brushed', 6, 0.25, 0.79], anodL: ['brushed', 6, 0.25, 0.79], redAnod: ['brushed', 6, 0.25, 0.79], bronze: ['brushed', 6, 0.25, 0.79], fdeAnod: ['brushed', 6, 0.25, 0.79], black: ['brushed', 6, 0.25, 0.79],
  nitride: ['steel', 8, 0.3, 0.92], steel: ['steel', 8, 0.3, 0.92], steelD: ['steel', 8, 0.35, 0.92], bright: ['brushed', 8, 0.2, 0.79],
  blued: ['steel', 8, 0.25, 0.92], parkerized: ['parkerized', 10, 0.5, 0.88], stainless: ['brushed', 7, 0.25, 0.79], stainlessD: ['brushed', 7, 0.3, 0.79],
  stipple: ['stipple', 18, 0.8, 0.83, '#2c2d31'], rubber: ['rubber', 12, 0.6, 0.67],
  walnut: ['walnut', 3, 0.45, 1, true], walnutR: ['walnut', 3, 0.45, 1, true],
  akwood: ['walnut', 3, 0.4, 1, [1.45, 1.08, 0.78]], akbake: ['plastic', 9, 0.25, 0.95],
};
let textured = false;
function texturize(M) {
  if (textured) return;
  textured = true;
  for (const [k, [name, rep, ns, mean, colored]] of Object.entries(GUN_TEX)) {
    const m = M[k], t = assetTexture(name);
    if (!m || !t || !t.c) continue;
    const c = t.c.clone();
    c.wrapS = c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(rep, rep);
    c.needsUpdate = true;
    m.map = c;
    if (t.n) {
      const n = t.n.clone();
      n.wrapS = n.wrapT = THREE.RepeatWrapping;
      n.repeat.set(rep, rep);
      n.needsUpdate = true;
      m.normalMap = n;
      m.normalScale.set(ns, -ns);
    }
    if (Array.isArray(colored)) m.color.setRGB(...colored);
    else if (colored) m.color.set(typeof colored === 'string' ? colored : '#ffffff');
    else m.color.multiplyScalar(1 / mean);
    m.needsUpdate = true;
  }
}

const variants = new Map();
function bakedVariant(key, base) {
  let m = variants.get(key);
  if (!m) {
    m = base.clone();
    m.vertexColors = true;
    m.flatShading = false;
    if (m.color) m.color.multiplyScalar(1 / BASE);
    m.needsUpdate = true;
    variants.set(key, m);
  }
  return m;
}

/** Box-projected UVs (metres) for wood / checkering / stipple textures. */
function boxUV(mesh) {
  const g = mesh.geometry;
  if (g.attributes.uv) return;
  const P = g.attributes.position, N = g.attributes.normal;
  const uv = new Float32Array(P.count * 2);
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  mesh.updateMatrix();
  const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrix);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrix);
    n.fromBufferAttribute(N, i).applyMatrix3(nm);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let u, w;
    if (az >= ax && az >= ay) { u = v.x; w = v.y; } else if (ay >= ax) { u = v.x; w = v.z; } else { u = v.z; w = v.y; }
    uv[i * 2] = u; uv[i * 2 + 1] = w;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Sight pictures: the texture fills the plane once. */
function planeUV(mesh) {
  const g = mesh.geometry, P = g.attributes.position;
  g.computeBoundingBox();
  const b = g.boundingBox, sx = Math.max(1e-6, b.max.z - b.min.z), sy = Math.max(1e-6, b.max.y - b.min.y);
  const uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) { uv[i * 2] = (P.getZ(i) - b.min.z) / sx; uv[i * 2 + 1] = (P.getY(i) - b.min.y) / sy; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function prepare(root, M) {
  root.traverse((o) => {
    const ud = o.userData;
    if (ud.nid) o.name = ud.nname || '';
    if (!o.isMesh) return;
    const key = ud.mat;
    const base = M[key];
    if (!base) return;
    o.name = '';
    if (ud.ro) o.renderOrder = ud.ro;
    if (TRANSPARENT.has(key) || base.transparent || !o.geometry.attributes.color) {
      o.material = base;
    } else {
      o.material = bakedVariant(key, base);
    }
    if (key === 'dot' || key === 'reticle') planeUV(o);
    else if (base.map) boxUV(o);
  });
}

/** Decode and prepare the Blender models. Resolves true when they are in use. */
export async function loadGunAssets(onProgress = null) {
  try {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const mod = await import('./gunsdata.js');
    if (onProgress) onProgress(0.5);
    const raw = atob(mod.default);
    const bin = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
    const gltf = await loader.parseAsync(bin.buffer, './');
    if (onProgress) onProgress(1);
    const M = allMaterials();
    texturize(M);
    const guns = {}, bench = {};
    for (const top of [...gltf.scene.children]) {
      const ud = top.userData;
      prepare(top, M);
      top.removeFromParent();
      top.updateMatrixWorld(true);
      if (ud.gun) guns[ud.gun] = { root: top, meta: JSON.parse(ud.meta) };
      else if (ud.bench) bench[ud.bench] = top;
    }
    GUNS = guns;
    BENCH = Object.keys(bench).length ? bench : null;
    return true;
  } catch (err) {
    console.warn('Blender gun models unavailable, using procedural gun models:', err && err.message);
    GUNS = null; BENCH = null;
    return false;
  }
}

const vec = (a) => (a ? new THREE.Vector3(a[0], a[1], a[2]) : undefined);

/** A fresh copy of a Blender-built gun, or null when it isn't available. */
export function gunFromAsset(id) {
  const t = GUNS && GUNS[id];
  if (!t) return null;
  const model = t.root.clone(true);
  model.position.set(0, 0, 0);
  model.rotation.set(0, 0, 0);
  model.name = '';
  const byId = new Map();
  model.traverse((o) => { if (o.userData.nid) byId.set(o.userData.nid, o); });
  const A = {}, parts = {};
  for (const [k, nid] of Object.entries(t.meta.A)) if (byId.has(nid)) A[k] = byId.get(nid);
  for (const [k, nid] of Object.entries(t.meta.parts)) if (byId.has(nid)) parts[k] = byId.get(nid);
  const out = { model, A, parts };
  if (t.meta.magHome) out.magHome = vec(t.meta.magHome);
  if (t.meta.magAxis) out.magAxis = vec(t.meta.magAxis);
  if (t.meta.pumpHome) out.pumpHome = vec(t.meta.pumpHome);
  if (t.meta.revolver) out.revolver = true;
  if (t.meta.shots) out.shots = t.meta.shots;
  return out;
}

/** Workbench SMG parts (receiver, barrel, grip, stock, sight, magazine) from the GLB, or null. */
export function smgPartsFromAsset(order) {
  if (!BENCH) return null;
  const parts = {};
  for (const n of order) {
    if (!BENCH[n]) return null;
    const p = BENCH[n].clone(true);
    p.name = n;
    p.userData = { home: p.position.clone() };
    parts[n] = p;
  }
  return parts;
}

export function screwFromAsset() {
  if (!BENCH || !BENCH.screw) return null;
  const s = BENCH.screw.clone(true);
  s.position.set(0, 0, 0);
  s.rotation.set(0, 0, 0);
  s.userData = {};
  return s;
}
