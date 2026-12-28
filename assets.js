// assets.js - the Blender-built prop library and tool models (assetsdata.js).
// The GLB holds one node per asset (extras: id + JSON meta with mass, physics class, colliders,
// bounds and anchors) with one mesh per material key, plus a hidden 'texlib' mesh that carries
// every baked texture once. Materials are rebuilt here from the MATS table exported by Blender:
// tileable colour + normal map, tint, roughness/metalness, baked AO in the vertex colours.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Ware, spotOf, geoOf } from './wares.js';

let LIB = null;

export const assetsReady = () => !!LIB;

// one planar projection across the whole panel, for surfaces that show a picture
function planarUV(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, b = new THREE.Box3().setFromBufferAttribute(P), s = b.getSize(new THREE.Vector3()), uv = new Float32Array(P.count * 2);
  const flat = s.y < s.z && s.y < s.x;
  for (let i = 0; i < P.count; i++) { uv[i * 2] = (P.getX(i) - b.min.x) / (s.x || 1); uv[i * 2 + 1] = flat ? 1 - (P.getZ(i) - b.min.z) / (s.z || 1) : (P.getY(i) - b.min.y) / (s.y || 1); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Box-projected UVs per triangle, the same projection Blender used when it rendered the icons. */
export function boxUV(geo, tile, grain = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const P = g.attributes.position;
  const uv = new Float32Array(P.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
    n.subVectors(c, b).cross(b.clone().sub(a)).negate();
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    const axis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      let u, v;
      if (axis === 0) { u = n.x < 0 ? p.z : -p.z; v = p.y; }
      else if (axis === 1) { u = p.x; v = n.y < 0 ? p.z : -p.z; }
      else { u = n.z > 0 ? p.x : -p.x; v = p.y; }
      // wood grain runs along Y (1) or Z (2) instead of X
      if ((grain === 1 && axis !== 1) || (grain === 2 && axis === 1)) { const q = u; u = v; v = q; }
      uv[(i + k) * 2] = u / tile;
      uv[(i + k) * 2 + 1] = 1 - v / tile;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function buildMaterials(spec, tex, maxAniso) {
  const mats = {};
  for (const [key, s] of Object.entries(spec)) {
    const t = s.tex && tex[s.tex];
    const m = new (s.irid ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({
      color: new THREE.Color('#' + s.tint),
      roughness: s.rough, metalness: s.metal,
      vertexColors: true,
      map: t ? t.c : null,
      normalMap: t && t.n ? t.n : null,
    });
    if (s.irid) { m.iridescence = 1; m.iridescenceIOR = 1.9; m.iridescenceThicknessRange = [180, 620]; }
    if (m.normalMap) m.normalScale.set(0.7, -0.7);
    if (s.emissive) {
      m.emissive = new THREE.Color('#' + s.emissive);
      m.emissiveIntensity = s.glow ? 2.2 : 0.9;
      m.toneMapped = !s.glow;
    }
    if (s.alpha !== undefined) {
      m.transparent = true;
      m.opacity = s.thin ? s.alpha : Math.max(0.25, s.alpha);
      m.depthWrite = false;
      m.envMapIntensity = 1.6;
    }
    m.name = key;
    mats[key] = m;
  }
  for (const t of Object.values(tex)) for (const x of [t.c, t.n]) if (x) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = maxAniso; x.needsUpdate = true; }
  return mats;
}

/**
 * A copy with plain float positions. The packed ones only reach from -1 to 1, so writing real metres back
 * into them wraps anything longer than two metres round to the other side and turns it inside out.
 */
export function floats(g) {
  const o = g.clone(), P = g.attributes.position, a = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { a[i * 3] = P.getX(i); a[i * 3 + 1] = P.getY(i); a[i * 3 + 2] = P.getZ(i); }
  o.setAttribute('position', new THREE.BufferAttribute(a, 3)); return o;
}

/** Plain, unindexed copy of any geometry with position, normal, uv and colour, ready to be joined with others. */
function plain(g) {
  const o = g.index ? g.toNonIndexed() : g; if (!o.attributes.uv) o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(o.attributes.position.count * 2), 2));
  if (!o.attributes.color) o.setAttribute('color', new THREE.BufferAttribute(new Float32Array(o.attributes.position.count * 3).fill(1), 3)); return o;
}
/** Second set of coordinates for the rivets and panel seams that lie over an airline's colours. */
export function detailUV(geo, tile = 3) { const g = geo.index ? geo.toNonIndexed() : geo, keep = g.attributes.uv; boxUV(g, tile); g.setAttribute('uv1', g.attributes.uv); if (keep) g.setAttribute('uv', keep); return g; }
/**
 * Where a piece of an aircraft's skin lies on its livery picture: the left side of the fuselage across the
 * bottom quarter, the right side above it, and both sides of the fin in the upper half.
 */
function liveryUV(geo, air, fin) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, uv = new Float32Array(P.count * 2), [ox, oy, oz] = air.off, c = (v, a, b) => (v < a ? a : v > b ? b : v);
  for (let i = 0; i < P.count; i += 3) {
    let cx = 0; for (let k = 0; k < 3; k++) cx += P.getX(i + k) + ox; const left = cx < 0; let side = left;
    if (fin) { const ax = P.getX(i + 1) - P.getX(i), ay = P.getY(i + 1) - P.getY(i), az = P.getZ(i + 1) - P.getZ(i), bx = P.getX(i + 2) - P.getX(i), by = P.getY(i + 2) - P.getY(i), bz = P.getZ(i + 2) - P.getZ(i); void ax; void bx; side = ay * bz - az * by < 0; }
    for (let k = 0; k < 3; k++) {
      const y = P.getY(i + k) + oy, z = P.getZ(i + k) + oz, j = (i + k) * 2;
      if (fin) { const [z0, z1, y0, y1] = air.fin, u = c((z - z0) / (z1 - z0), 0.004, 0.996), v = c((y - y0) / (y1 - y0), 0.004, 0.996); uv[j] = side ? u * 0.5 : 1 - u * 0.5; uv[j + 1] = 0.5 + v * 0.5; }
      else { const u = c(z / air.L, 0.001, 0.999), v = c((y - air.y0) / (air.y1 - air.y0), 0.006, 0.994); uv[j] = side ? u : 1 - u; uv[j + 1] = (side ? 0 : 0.25) + v * 0.25; }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
/** Unpack one mesh of an asset: real metres, mirrored if asked, with the projection its material wants. */
function unpack({ key, s, geo: g, m, piece }, meta) {
  let geo = floats(g).applyMatrix4(m); if (meta.squash) geo.scale(1, meta.squash, 1);
  if (meta.mirror) { geo = geo.index ? geo.toNonIndexed() : geo; for (const n of ['position', 'normal', 'color', 'uv']) { const a = geo.attributes[n]; if (!a) continue; const b = new Float32Array(a.count * a.itemSize), z = a.itemSize; for (let i = 0; i < a.count; i++) { const q = i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i; for (let k = 0; k < z; k++) b[i * z + k] = a.getComponent(q, k) * (k === 0 && (n === 'position' || n === 'normal') ? -1 : 1); } geo.setAttribute(n, new THREE.BufferAttribute(b, z)); } }
  if (s.air && meta.air) geo = detailUV(liveryUV(geo, meta.air, s.air === 't'));
  else if (s.planar) geo = planarUV(geo); else if (s.tex) geo = boxUV(geo, s.tile || 1, s.grain);
  geo.computeBoundingSphere(); return { key, geo, piece };
}

/** What only shows from within, or from very close by. */
const INSIDE = /^(ac_(liner|ins|carpet|seat|bin|floor|instr)|fabric_|leather_|bulb|car_(seat|door|iron)|screen_on)/;
export const isInside = (key) => INSIDE.test(key);
/** Join geometries into one compact buffer: float positions, byte normals and colours. */
export function pack(list, { uv1 = false, tint = null } = {}) {
  let n = 0; for (const g of list) n += g.attributes.position.count; const P = new Float32Array(n * 3), N = new Int8Array(n * 4), U = new Float32Array(n * 2), C = new Uint8Array(n * 4), W = uv1 ? new Float32Array(n * 2) : null; let o = 0;
  list.forEach((g, q) => {
    const p = g.attributes.position, a = g.attributes.normal, u = g.attributes.uv, c = g.attributes.color, w = g.attributes.uv1, t = tint ? tint[q] : null;
    for (let i = 0; i < p.count; i++, o++) {
      P[o * 3] = p.getX(i); P[o * 3 + 1] = p.getY(i); P[o * 3 + 2] = p.getZ(i); N[o * 4] = a.getX(i) * 127; N[o * 4 + 1] = a.getY(i) * 127; N[o * 4 + 2] = a.getZ(i) * 127;
      if (u) { U[o * 2] = u.getX(i); U[o * 2 + 1] = u.getY(i); } if (W && w) { W[o * 2] = w.getX(i); W[o * 2 + 1] = w.getY(i); }
      const r = c ? c.getX(i) : 1, gg = c ? c.getY(i) : 1, b = c ? c.getZ(i) : 1; C[o * 4] = Math.min(1, r * (t ? t.r : 1)) * 255; C[o * 4 + 1] = Math.min(1, gg * (t ? t.g : 1)) * 255; C[o * 4 + 2] = Math.min(1, b * (t ? t.b : 1)) * 255; C[o * 4 + 3] = 255;
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); if (W) g.setAttribute('uv1', new THREE.BufferAttribute(W, 2)); g.computeBoundingSphere(); return g;
}
/** An asset of the scrapyard library: one mesh per material for drawing, its pieces only unpacked when something breaks. */
const _tones = new Map();
/** The average colour of a texture, for shapes that are too far away to show it. */
export function texTone(name) {
  let c = _tones.get(name); if (c) return c; c = new THREE.Color(0.7, 0.7, 0.7); const t = LIB.tex[name], im = t && t.c && t.c.image;
  try { const k = document.createElement('canvas'); k.width = k.height = 8; const x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 8, 8); const d = x.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0; for (let i = 0; i < 256; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } c.setRGB(r / 16320, g / 16320, b / 16320, THREE.SRGBColorSpace); } catch { /* a grey stand-in will do */ }
  _tones.set(name, c); return c;
}
function bigDef(meta, src) {
  let whole = null, far = null, mesh = null;
  return {
    meta, big: true, src,
    get parts() { return src.map((x) => { const p = unpack(x, meta); p.geo = plain(p.geo); return p; }); },
    get whole() {
      if (!whole) { const by = new Map(); for (const x of src) { const p = unpack(x, meta); if (!by.has(p.key)) by.set(p.key, []); by.get(p.key).push(plain(p.geo)); } whole = [...by].map(([key, l]) => ({ key, geo: pack(l, { uv1: !!LIB.spec[key].air }) })); }
      return whole;
    },
    /** The shape seen from far away: painted skin, and everything else in one colour-per-vertex mesh. */
    get far() {
      if (!far) {
        const skin = [], rest = [], tint = []; for (const p of this.whole) { const s = LIB.spec[p.key]; if (s.air || p.key === 'car_paint') skin.push(p.geo); else if (!isInside(p.key) && p.key !== 'ac_zinc') { rest.push(p.geo); const c = new THREE.Color('#' + s.tint); if (s.tex && !s.air) c.multiply(texTone(s.tex)); if (s.alpha !== undefined) c.multiplyScalar(0.12); tint.push(c); } }
        far = { skin: skin.length ? pack(skin, { uv1: this.whole.some((p) => LIB.spec[p.key].air) }) : null, rest: rest.length ? pack(rest, { tint }) : null };
      }
      return far;
    },
    /** Triangles to collide with: outer skin, floors and frames in full, furniture as plain boxes. */
    get mesh() {
      if (!mesh) {
        const V = [], box = new Map();
        for (const x of src) {
          if (/^(ac_(liner|ins|zinc)|fabric_white|yd_bush)$/.test(x.key)) continue; const p = unpack(x, meta), P = p.geo.attributes.position, I = p.geo.index;
          if (x.piece && /^(seats|upseat|pilot|bin|galley|dash|gear|ngear|wheel)/.test(x.piece)) { let b = box.get(x.piece); if (!b) box.set(x.piece, b = new THREE.Box3()); b.union(new THREE.Box3().setFromBufferAttribute(P)); continue; }
          const n = I ? I.count : P.count; for (let i = 0; i < n; i++) { const j = I ? I.getX(i) : i; V.push(P.getX(j), P.getY(j), P.getZ(j)); }
        }
        for (const b of box.values()) { const g = new THREE.BoxGeometry(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z).toNonIndexed(), P = g.attributes.position; for (let i = 0; i < P.count; i++) V.push(P.getX(i) + (b.min.x + b.max.x) / 2, P.getY(i) + (b.min.y + b.max.y) / 2, P.getZ(i) + (b.min.z + b.max.z) / 2); }
        mesh = weld(V);
      }
      return mesh;
    },
  };
}
/** Triangle soup to an indexed mesh, for the physics. */
export function weld(V) { const map = new Map(), P = [], I = []; for (let i = 0; i < V.length; i += 3) { const k = `${Math.round(V[i] * 500)},${Math.round(V[i + 1] * 500)},${Math.round(V[i + 2] * 500)}`; let j = map.get(k); if (j === undefined) { j = P.length / 3; map.set(k, j); P.push(V[i], V[i + 1], V[i + 2]); } I.push(j); } const J = []; for (let i = 0; i < I.length; i += 3) if (I[i] !== I[i + 1] && I[i + 1] !== I[i + 2] && I[i] !== I[i + 2]) J.push(I[i], I[i + 1], I[i + 2]); return { P: new Float32Array(P), I: new Uint32Array(J) }; }
/** The same model under another name: mirrored for the other wing, or moved along a longer fuselage. */
export function aliasAsset(id, from, change = {}) {
  if (!LIB || LIB.defs[id] || !LIB.defs[from]) return LIB && LIB.defs[id]; const d = LIB.defs[from], meta = { ...d.meta, id, hidden: true, ...change };
  if (change.mirror) { meta.lo = [-d.meta.hi[0], d.meta.lo[1], d.meta.lo[2]]; meta.hi = [-d.meta.lo[0], d.meta.hi[1], d.meta.hi[2]]; }
  return (LIB.defs[id] = bigDef(meta, d.src));
}
export const assetIds = () => (LIB ? Object.keys(LIB.defs) : []);

/** An asset whose render geometry is unpacked the first time it is used, so 160 props cost little memory. */
function lazyDef(meta, src) {
  let parts = null;
  return {
    meta,
    get parts() {
      if (!parts) {
        parts = src.map(({ key, s, geo: g, m, piece }) => {
          let geo = floats(g).applyMatrix4(m);
          if (s.planar) geo = planarUV(geo); else if (s.tex) geo = boxUV(geo, s.tile || 1, s.grain);
          geo.computeBoundingSphere();
          return { key, geo, piece };
        });
        // plates in a stack, bottles in a crate: spun here from their outline instead of being sent once more with every set
        for (const [piece, q] of Object.entries(meta.pieces || {})) if (q.ware && q.ware.p) { const w = wareOf(q.ware.id), M = spotOf(q.ware); if (w) for (const [key, s] of w.lathe(20, M)) { const geo = geoOf(s); geo.computeBoundingSphere(); parts.push({ key, geo, piece }); } }
        src = null;
      }
      return parts;
    },
  };
}

/** Decode the asset GLB. Resolves true once props and tools are ready. */
export async function loadAssets(renderer, onProgress = null) {
  try {
    const mod = await import('./assetsdata.js');
    if (onProgress) onProgress(0.4);
    const raw = atob(mod.GLB);
    const bin = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.parseAsync(bin.buffer, './');
    if (onProgress) onProgress(0.8);
    let spec = null;
    const tex = {};
    const defs = {};
    const roots = [];
    gltf.scene.traverse((o) => {
      if (o.userData && o.userData.texlib) {
        spec = JSON.parse(o.userData.texlib);
        const meshes = o.isMesh ? [o] : o.children.filter((c) => c.isMesh);
        for (const m of meshes) {
          const ms = Array.isArray(m.material) ? m.material : [m.material];
          for (const mm of ms) {
            const name = (mm.name || '').replace(/^T:/, '');
            if (name) tex[name] = { c: mm.map, n: mm.normalMap };
          }
        }
      }
      if (o.userData && o.userData.asset && o.userData.meta) roots.push(o);
    });
    if (!spec) throw new Error('texture library missing');
    const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 8;
    const mats = buildMaterials(spec.mats, tex, maxAniso);
    for (const r of roots) {
      const meta = JSON.parse(r.userData.meta);
      if (meta.id === 'pallet' || /^wh_load_/.test(meta.id)) forkable(meta);
      const src = [];
      r.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(r.matrixWorld).invert();
      r.traverse((o) => {
        if (!o.isMesh) return;
        const key = o.userData.mat || (o.material && o.material.name || '').replace(/^M:/, '');
        const s = spec.mats[key];
        if (!s) return;
        src.push({ key, s, piece: o.userData.piece || null, geo: o.geometry, m: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) });
      });
      meta.name = meta.name || meta.id;
      defs[meta.id] = lazyDef(meta, src);
    }
    LIB = { mats, spec: spec.mats, tex, defs, icons: mod.ICONS || {}, ds: {}, aniso: maxAniso };
    if (onProgress) onProgress(1);
    return true;
  } catch (err) {
    console.warn('Blender asset library unavailable:', err && err.message);
    LIB = null;
    return false;
  }
}

/** Add a second GLB of assets (newer models, props with named pieces) on top of the first library. */
/** Other names for the same stuff. */
const ALIAS = { paper: 'card', fabric: 'cloth' };
const MORE = new Map();
/** Load another pack once, however many parts of the game ask for it. */
export function loadMoreAssets(file, onProgress = null) { let e = MORE.get(file); if (!e) { e = { on: [] }; MORE.set(file, e); e.p = morePack(file, (f) => { for (const h of e.on) h(f); }).then((ok) => { if (!ok) MORE.delete(file); return ok; }); } if (onProgress) e.on.push(onProgress); return e.p; }
async function morePack(file, onProgress = null) {
  if (!LIB) return false;
  try {
    const mod = await import(file), big = !!mod.TEX && !mod.SMALL, list = mod.GLBS || [mod.GLB];
    if (mod.TEX) await Promise.all(Object.entries(mod.TEX).map(async ([name, t]) => { const o = {}; for (const k of ['c', 'n']) if (t[k]) { const im = new Image(); im.src = t[k]; await im.decode(); const x = new THREE.Texture(im); x.flipY = !!mod.SMALL; if (k === 'c') x.colorSpace = THREE.SRGBColorSpace; o[k] = x; } LIB.tex[name] = o; }));
    for (let q = 0; q < list.length; q++) {
      const raw = atob(list[q]), bin = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.parseAsync(bin.buffer, './'), roots = []; let spec = null;
      gltf.scene.traverse((o) => { if (o.userData && o.userData.texlib) spec = JSON.parse(o.userData.texlib); if (o.userData && o.userData.asset && o.userData.meta) roots.push(o); });
      if (spec) addMaterials(spec.mats);
      for (const r of roots) {
        const meta = JSON.parse(r.userData.meta), src = []; r.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(r.matrixWorld).invert();
        r.traverse((o) => { if (!o.isMesh) return; const key = o.userData.mat || (o.parent && o.parent.userData.mat) || (o.material && o.material.name || '').replace(/^M:/, ''), s = LIB.spec[key]; if (s) src.push({ key, s, piece: o.userData.piece || (o.parent && o.parent.userData.piece) || null, geo: o.geometry, m: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) }); });
        meta.name = meta.name || meta.id; if (meta.pieces) for (const q of Object.values(meta.pieces)) { if (ALIAS[q.cls]) q.cls = ALIAS[q.cls]; if (/^wh_load/.test(meta.id)) { if (q.cls === 'film') { q.cls = 'card'; q.glue = 3; } else if (q.cls === 'card') q.glue = 11; } } if (/^wh_load_/.test(meta.id) && meta.cols && meta.cols[0].t === 'box' && meta.cols.length < 5) forkable(meta); LIB.defs[meta.id] = big ? bigDef(meta, src) : lazyDef(meta, src);
      }
      if (onProgress) onProgress((q + 1) / (list.length + 0.2)); await new Promise((r) => setTimeout(r));
    }
    Object.assign(LIB.icons, mod.ICONS || {});
    if (onProgress) onProgress(1);
    return true;
  } catch (err) { console.warn('extra assets unavailable:', err && err.message); return false; }
}
/** Add material definitions (same fields as the Blender table); existing keys are left alone. */
export function addMaterials(spec) {
  if (!LIB) return; const fresh = {}; for (const [k, s] of Object.entries(spec)) if (!LIB.spec[k]) { fresh[k] = s; LIB.spec[k] = s; }
  Object.assign(LIB.mats, buildMaterials(fresh, LIB.tex, LIB.aniso));
}
/** Add an asset made in code: { meta, build() -> [{ key, geo }] }, unpacked on first use. */
export function addAsset(meta, build) {
  if (!LIB) return; let parts = null;
  LIB.defs[meta.id] = { meta, get parts() { if (!parts) { parts = build().map(({ key, geo, piece }) => { const s = LIB.spec[key]; if (!s) throw new Error('no material ' + key); let g = geo; if (s.planar) g = planarUV(g); else if (s.tex) g = boxUV(g, s.tile || 1, s.grain); if (!g.attributes.color) { const w = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(w, 3)); } g.computeBoundingSphere(); return { key, geo: g, piece }; }); } return parts; } };
}
/** Swap an object made in play for a newer version of itself, or take it away. */
export function dropAsset(id) { if (LIB) { delete LIB.defs[id]; delete LIB.icons[id]; CATN = -1; } }
export function putDef(meta, def) { if (LIB) { LIB.defs[meta.id] = { meta, ...def }; CATN = -1; } }
/** A picture painted in play, usable by any material. */
export function putTexture(name, tex) { if (LIB) LIB.tex[name] = { c: tex, n: null }; return tex; }
export function putMaterial(key, spec, set = null) { if (!LIB) return null; LIB.spec[key] = spec; delete LIB.ds[key]; Object.assign(LIB.mats, buildMaterials({ [key]: spec }, LIB.tex, LIB.aniso)); if (set) set(LIB.mats[key]); return LIB.mats[key]; }
export const setAssetIcon = (id, url) => { if (LIB) LIB.icons[id] = url; };
export const assetSpec = (key) => (LIB && LIB.spec[key]) || null;
export const isSeeThrough = (key) => { const s = assetSpec(key); return !!s && s.alpha !== undefined; };
/** The same material seen from both sides, for broken shells whose insides show. */
export function dsMaterial(key) {
  if (!LIB) return null; const b = LIB.mats[key]; if (!b) return LIB.mats.steel;
  if (!LIB.ds[key]) { const m = b.clone(); m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; LIB.ds[key] = m; }
  return LIB.ds[key];
}

const WARES = new Map();
/** The outline a piece of china or glass was spun from, ready to be broken; null for everything else. */
export function wareOf(id) { let w = WARES.get(id); if (w === undefined) { const d = LIB && LIB.defs[id], m = d && d.meta.ware; w = m ? new Ware(m, assetSpec, d.meta.phys) : null; if (d) WARES.set(id, w); } return w; }

export function assetDef(id) { return LIB && LIB.defs[id] ? LIB.defs[id] : null; }
export function assetIcon(id) { return (LIB && LIB.icons[id]) || null; }
export function assetMaterial(key) { return LIB ? LIB.mats[key] : null; }
export function assetTexture(name) { return LIB && LIB.tex[name] ? LIB.tex[name] : null; }
export function materialKeys() { return LIB ? Object.keys(LIB.mats) : []; }

/** Every spawnable prop / entity in catalogue order: { id, name, cat, entity }. */
let CAT = null, CATN = -1;
export function propCatalog() {
  if (!LIB) return [];
  const n = Object.keys(LIB.defs).length; if (CAT && CATN === n) return CAT; CATN = n;
  return CAT = Object.values(LIB.defs).filter((d) => d.meta.kind === 'prop' && !d.meta.hidden).map((d) => ({
    id: d.meta.id, name: d.meta.name, cat: d.meta.cat, sec: d.meta.sec || null, entity: !!d.meta.entity, mass: d.meta.part ? 0 : d.meta.mass, phys: d.meta.phys, part: !!d.meta.part,
  }));
}

/** A renderable copy of an asset (shared geometry + shared materials). */
export function makeAssetGroup(id, { shadows = true, matOverride = null } = {}) {
  const d = assetDef(id);
  if (!d) return null;
  const g = new THREE.Group();
  for (const p of d.big || d.joined ? d.whole : d.parts) {
    const m = new THREE.Mesh(p.geo, (matOverride && matOverride(p.key)) || LIB.mats[p.key]);
    m.castShadow = shadows && !LIB.spec[p.key].alpha;
    m.receiveShadow = shadows;
    m.userData.matKey = p.key;
    if (p.piece) m.userData.piece = p.piece;
    if (LIB.spec[p.key].alpha !== undefined) m.renderOrder = 2;
    g.add(m);
  }
  g.userData.assetId = id;
  return g;
}

const _q = new THREE.Quaternion();
/**
 * Rapier collider descriptions for an asset, each { desc, vol } with density still unset.
 * Box / cylinder / ball primitives carry their own transform; hulls are already in asset space.
 */
/** A pallet is a deck on nine blocks, so the forks of a truck can slide in underneath. */
function forkable(meta) {
  const c = meta.cols[0], [hx, hy, hz] = c.a, p = c.p || [0, 0, 0], out = [{ ...c, a: [hx, 0.018, hz], p: [p[0], p[1] + hy - 0.018, p[2]] }]; for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) out.push({ ...c, a: [0.05, hy - 0.018, 0.05], p: [p[0] + x * (hx - 0.05), p[1] - 0.018, p[2] + z * (hz - 0.05)] }); meta.cols = [...out, ...meta.cols.slice(1)];
}

export function colliderDescs(RAPIER, id, scale = 1) {
  const d = assetDef(id);
  if (!d) return [];
  const out = [];
  for (const c of d.meta.cols) {
    let desc = null;
    if (c.t === 'mesh') { out.push(RAPIER.ColliderDesc.trimesh(d.mesh.P, d.mesh.I)); continue; }
    if (c.t === 'box') desc = RAPIER.ColliderDesc.cuboid(c.a[0] * scale, c.a[1] * scale, c.a[2] * scale);
    else if (c.t === 'cyl') desc = RAPIER.ColliderDesc.cylinder(c.a[0] * scale, c.a[1] * scale);
    else if (c.t === 'ball') desc = RAPIER.ColliderDesc.ball(c.a[0] * scale);
    else if (c.t === 'hull') {
      const pts = new Float32Array(c.pts.length);
      for (let i = 0; i < pts.length; i++) pts[i] = c.pts[i] * scale;
      desc = RAPIER.ColliderDesc.convexHull(pts);
    }
    if (!desc) continue;
    if (c.p) desc.setTranslation(c.p[0] * scale, c.p[1] * scale, c.p[2] * scale);
    if (c.q) { _q.set(c.q[0], c.q[1], c.q[2], c.q[3]); desc.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }); }
    out.push(desc);
  }
  return out;
}

/** Physics material per class: friction, restitution, impact sound surface. */
export const PHYS = {
  wood: { friction: 0.65, restitution: 0.12, surface: 'wood' },
  metal: { friction: 0.45, restitution: 0.08, surface: 'metal' },
  concrete: { friction: 0.85, restitution: 0.03, surface: 'plaster' },
  plastic: { friction: 0.5, restitution: 0.3, surface: 'rubber' },
  rubber: { friction: 1.0, restitution: 0.55, surface: 'rubber' },
  glass: { friction: 0.35, restitution: 0.12, surface: 'metal' },
  flesh: { friction: 0.8, restitution: 0.05, surface: 'rubber' },
  cloth: { friction: 0.9, restitution: 0.05, surface: 'rubber' },
  food: { friction: 0.7, restitution: 0.1, surface: 'rubber' },
  paper: { friction: 0.7, restitution: 0.05, surface: 'wood' },
  ceramic: { friction: 0.5, restitution: 0.1, surface: 'plaster' },
  bouncy: { friction: 0.9, restitution: 0.92, surface: 'rubber' },
  cardboard: { friction: 0.75, restitution: 0.05, surface: 'wood' },
  fabric: { friction: 0.9, restitution: 0.04, surface: 'rubber' },
  ice: { friction: 0.02, restitution: 0.02, surface: 'plaster' },
  leather: { friction: 0.85, restitution: 0.06, surface: 'rubber' },
};
export const physClass = (name) => PHYS[name] || PHYS.wood;
