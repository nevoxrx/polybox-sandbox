// npcparts.js - the Blender-built character library (npcdata.js, made by blender/npcs.py).
// The GLB holds one node per piece (body part, garment or accessory) with one mesh per
// "slot:detail" key. A slot is a colour the outfit fills in (a, b, c) or a fixed #hex; the detail
// names the surface layer the character shader projects on it. Baked ambient occlusion comes in as
// the vertex colour and is kept in an 'ao' attribute so outfits can tint pieces freely.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

let LIB = null;
export const npcPartsReady = () => !!LIB;
export const npcPiece = (id) => (LIB && LIB[id]) || null;
export const npcPieceIds = () => (LIB ? Object.keys(LIB) : []);

/** Read one character library file: { piece id: [{ slot, detail, geo }] }. */
async function readLib(text) {
  const raw = atob(text);
  const bin = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(bin.buffer, './');
  gltf.scene.updateMatrixWorld(true);
  const lib = {};
  const M = new THREE.Matrix4(), inv = new THREE.Matrix4();
  gltf.scene.traverse((r) => {
    const id = r.userData && r.userData.piece;
    if (!id) return;
    const subs = [];
    // the root only carries a layout offset; undo it so geometry is in part space
    inv.copy(r.matrixWorld).invert();
    r.traverse((o) => {
      if (!o.isMesh) return;
      const key = o.userData.m || (o.parent && o.parent.userData.m) || o.material.name;
      const at = key.lastIndexOf(':');
      const g = o.geometry.clone();
      g.applyMatrix4(M.multiplyMatrices(inv, o.matrixWorld));
      const geo = new THREE.BufferGeometry();
      const n = g.attributes.position.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), ao = new Float32Array(n);
      const pa = g.attributes.position, na = g.attributes.normal, ca = g.attributes.color;
      const v = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        P[i * 3] = pa.getX(i); P[i * 3 + 1] = pa.getY(i); P[i * 3 + 2] = pa.getZ(i);
        v.set(na.getX(i), na.getY(i), na.getZ(i)).normalize();
        N[i * 3] = v.x; N[i * 3 + 1] = v.y; N[i * 3 + 2] = v.z;
        ao[i] = ca ? ca.getX(i) : 1;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      geo.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
      const ix = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1));
      subs.push({ slot: key.slice(0, at), detail: key.slice(at + 1), geo });
    });
    lib[id] = subs;
  });
  return lib;
}

export async function loadNPCParts() {
  try {
    const lib = await readLib((await import('./npcdata.js')).default);
    if (!lib.torso_shirt) throw new Error('character library incomplete');
    LIB = lib;
    return true;
  } catch (err) {
    console.warn('Blender character library unavailable:', err && err.message);
    LIB = null;
    return false;
  }
}

/** The light versions of the pieces (blender/npclod.py) for people in a crowd; each hangs on its full version as userData.low. */
let lowDone = null, LOW = null;
/** Something people carry or push in a crowd (crowd_case, crowd_cart, crowd_post): [{ slot, detail, geo }]. */
export const lowPiece = (id) => (LOW && LOW[id]) || null;
export function loadNPCLow() {
  return lowDone ||= (async () => { if (!LIB) return false; try { const low = await readLib((await import('./npclow.js')).default); LOW = low; for (const id of Object.keys(low)) for (const s of low[id]) { const f = (LIB[id] || []).find((q) => q.slot === s.slot && q.detail === s.detail && !q.geo.userData.low); if (f) f.geo.userData.low = s.geo; } return true; } catch (err) { console.warn('Light character pieces unavailable:', err && err.message); return false; } })();
}
/** The light version of a piece's geometry: what Blender made, or a plain box where there is none. */
export function lowOf(geo) {
  const U = geo.userData; if (U.low) return U.low; if (U.of) return (U.low = mirrored(lowOf(U.of))); if (geo.index.count <= 150) return geo;
  geo.computeBoundingBox(); const b = geo.boundingBox, g = new THREE.BoxGeometry(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z).translate((b.max.x + b.min.x) / 2, (b.max.y + b.min.y) / 2, (b.max.z + b.min.z) / 2); const n = g.attributes.position.count, A = geo.attributes.ao.array; let m = 0; for (let i = 0; i < A.length; i++) m += A[i]; g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(n).fill(m / A.length), 1)); g.deleteAttribute('uv'); return (U.low = g);
}

/** Mirrored copy (x negated, winding flipped) for right-hand versions of one-sided pieces. */
export function mirrored(geo) {
  if (geo.userData.mirror) return geo.userData.mirror;
  const out = geo.clone();
  out.userData = { of: geo };
  for (const k of ['position', 'normal']) { const a = out.attributes[k].array; for (let i = 0; i < a.length; i += 3) a[i] = -a[i]; }
  const ix = out.index.array;
  for (let t = 0; t < ix.length; t += 3) { const q = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = q; }
  geo.userData.mirror = out;
  return out;
}

/** Merge pieces ({geo, matrix, color, dtl}) into one indexed body-part mesh, AO baked into the colour. */
export function mergePieces(items) {
  let nv = 0, ni = 0;
  for (const it of items) { nv += it.geo.attributes.position.count; ni += it.geo.index.count; }
  const P = new Float32Array(nv * 3), N = new Int16Array(nv * 3), C = new Uint16Array(nv * 3), D = new Float32Array(nv);
  const X = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let o = 0, q = 0;
  for (const it of items) {
    const pa = it.geo.attributes.position, na = it.geo.attributes.normal, ao = it.geo.attributes.ao, ix = it.geo.index.array;
    nm.getNormalMatrix(it.matrix);
    for (let i = 0; i < ix.length; i++) X[q++] = ix[i] + o;
    D.fill(it.dtl, o, o + pa.count);
    for (let i = 0; i < pa.count; i++, o++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(it.matrix);
      P[o * 3] = v.x; P[o * 3 + 1] = v.y; P[o * 3 + 2] = v.z;
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      N[o * 3] = Math.round(v.x * 32767); N[o * 3 + 1] = Math.round(v.y * 32767); N[o * 3 + 2] = Math.round(v.z * 32767);
      const k = ao.getX(i) * 65535;
      C[o * 3] = Math.round(it.color.r * k); C[o * 3 + 1] = Math.round(it.color.g * k); C[o * 3 + 2] = Math.round(it.color.b * k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3, true));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3, true));
  geo.setAttribute('dtl', new THREE.BufferAttribute(D, 1));
  geo.setIndex(new THREE.BufferAttribute(X, 1));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  return geo;
}

/**
 * Copy with cloth-pattern UVs and the AO as vertex colour. The pattern has one scale over the
 * whole body (a repeat covers the chest), measured up from the hem; perPart fits it to the piece
 * instead, for cloth whose bands belong at set heights. lift skips the hem at the foot of the cloth.
 */
export function patterned(geo, perPart = false, lift = 0) {
  const slot = `pattern${perPart ? 'Fit' : ''}${lift}`;
  if (geo.userData[slot]) return geo.userData[slot];
  const g = geo.toNonIndexed();
  const P = g.attributes.position, n = P.count, ao = g.attributes.ao;
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const sx = perPart ? b.max.x - b.min.x || 1 : 0.46, sy = perPart ? b.max.y - b.min.y || 1 : 0.56, sz = perPart ? b.max.z - b.min.z || 1 : 0.46;
  const U = new Float32Array(n * 2), C = new Float32Array(n * 3);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    A.fromBufferAttribute(P, i); B.fromBufferAttribute(P, i + 1).sub(A); D.fromBufferAttribute(P, i + 2).sub(A);
    B.cross(D);
    const ax = Math.abs(B.x), ay = Math.abs(B.y), az = Math.abs(B.z);
    for (let k = i; k < i + 3; k++) {
      const x = (P.getX(k) - b.min.x) / sx, y = (P.getY(k) - b.min.y) / sy + lift, z = (P.getZ(k) - b.min.z) / sz;
      if (ay > ax * 1.6 && ay > az * 1.6) { U[k * 2] = x; U[k * 2 + 1] = z; }
      else { U[k * 2] = ax > az ? z : x; U[k * 2 + 1] = y; }
      C[k * 3] = C[k * 3 + 1] = C[k * 3 + 2] = ao.getX(k);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', P);
  out.setAttribute('normal', g.attributes.normal);
  out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.userData[slot] = out;
  return out;
}
