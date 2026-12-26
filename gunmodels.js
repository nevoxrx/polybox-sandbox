// gunmodels.js - procedural low-poly firearm models. Every gun is assembled from many small,
// separately shaped parts (pins, screws, levers, springs, sights, rails, followers, rounds),
// flat shaded with chamfered edges, then baked into one mesh per material per moving part.
// Model space: +X = muzzle, +Y = up, +Z = right side of the gun.
import * as THREE from 'three';
import { mergeGeometries, mtx, makeCanvas, canvasTexture, rand } from './map.js';

/* ------------------------------------------------------------------------------------------ */
/* Materials                                                                                   */
/* ------------------------------------------------------------------------------------------ */

function woodCanvas() {
  const W = 512, H = 256;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#6e3b1c'); grd.addColorStop(0.5, '#83482a'); grd.addColorStop(1, '#6a3819');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) {
    const y0 = Math.random() * H;
    const amp = rand(2, 10), f = rand(0.004, 0.02), ph = rand(0, 6);
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? '45,20,8' : '150,95,55'},${rand(0.08, 0.35).toFixed(2)})`;
    g.lineWidth = rand(0.6, 2.4);
    g.beginPath();
    for (let x = 0; x <= W; x += 8) {
      const y = y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.1 + ph) * amp * 0.25;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let k = 0; k < 3; k++) {
    const x = rand(60, W - 60), y = rand(40, H - 40);
    for (let r = 18; r > 2; r -= 3) {
      g.strokeStyle = `rgba(50,22,8,${(0.25 - r * 0.008).toFixed(2)})`;
      g.beginPath(); g.ellipse(x, y, r * 2.2, r * 0.8, 0, 0, Math.PI * 2); g.stroke();
    }
  }
  return c;
}

const std = (color, roughness, metalness, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true, ...extra });
const phys = (o) => new THREE.MeshPhysicalMaterial({ flatShading: true, ...o });

let MATS = null;
export function gunMaterials() {
  if (MATS) return MATS;
  const wc = woodCanvas();
  const wood = canvasTexture(wc, { aniso: 8 });
  wood.repeat.set(4, 4);
  const woodR = canvasTexture(wc, { aniso: 8 });
  woodR.center.set(0.5, 0.5);
  woodR.rotation = Math.PI / 2;
  woodR.repeat.set(1.2, 3);
  const ret = makeCanvas(128, 128);
  const rg = ret.getContext('2d');
  rg.strokeStyle = '#ff3a2a'; rg.lineWidth = 4;
  rg.beginPath(); rg.arc(64, 64, 44, 0, Math.PI * 2); rg.stroke();
  rg.fillStyle = '#ff3a2a';
  rg.beginPath(); rg.arc(64, 64, 5, 0, Math.PI * 2); rg.fill();
  for (const [x, y, w, h] of [[62, 14, 4, 12], [62, 102, 4, 12], [14, 62, 12, 4], [102, 62, 12, 4]]) rg.fillRect(x, y, w, h);
  const dot = makeCanvas(64, 64);
  const dg = dot.getContext('2d');
  const dgr = dg.createRadialGradient(32, 32, 0, 32, 32, 12);
  dgr.addColorStop(0, '#ffffff'); dgr.addColorStop(0.3, '#ff3020'); dgr.addColorStop(1, 'rgba(255,0,0,0)');
  dg.fillStyle = dgr; dg.fillRect(0, 0, 64, 64);
  MATS = {
    polymer: std('#222327', 0.74, 0.06),
    polymerG: std('#303237', 0.86, 0.04),
    anod: std('#2b2e33', 0.42, 0.62),
    anodL: std('#3a3d44', 0.46, 0.55),
    steel: std('#3b3e45', 0.3, 0.92),
    steelD: std('#1c1e22', 0.48, 0.78),
    bright: std('#9aa0a8', 0.22, 1),
    blued: phys({ color: '#1e2534', roughness: 0.26, metalness: 0.92, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
    walnut: phys({ map: wood, roughness: 0.48, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.32 }),
    walnutR: phys({ map: woodR, roughness: 0.5, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
    rubber: std('#131313', 0.95, 0),
    brass: std('#d6ab52', 0.26, 1),
    copper: std('#c4703f', 0.3, 1),
    hull: std('#b5241c', 0.45, 0.05),
    orange: std('#d9692a', 0.6, 0.1),
    white: std('#eeeee6', 0.45, 0.05),
    red: std('#d8261c', 0.4, 0.1),
    green: std('#3fd35a', 0.35, 0.1, { emissive: '#1a7a2a', emissiveIntensity: 0.6 }),
    slot: new THREE.MeshStandardMaterial({ color: '#08080a', roughness: 1, metalness: 0 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#9cc4ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }),
    reticle: new THREE.MeshBasicMaterial({ map: canvasTexture(ret, { repeat: false }), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    dot: new THREE.MeshBasicMaterial({ map: canvasTexture(dot, { repeat: false }), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    lens: new THREE.MeshPhysicalMaterial({ color: '#ff9a7a', roughness: 0.04, metalness: 0.3, emissive: '#3a0508', emissiveIntensity: 0.4, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
    screw: std('#8b9098', 0.3, 1),
    spring: std('#70747b', 0.35, 0.95),
  };
  return MATS;
}

let HMATS = null;
export function handgunMaterials() {
  if (HMATS) return HMATS;
  const M = gunMaterials();
  // colour case-hardened receiver: mottled blue / straw / plum
  const c = makeCanvas(256, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#5a5f6e'; g.fillRect(0, 0, 256, 128);
  const cols = ['rgba(40,70,140,0.55)', 'rgba(170,120,60,0.5)', 'rgba(110,50,110,0.45)', 'rgba(30,30,40,0.5)', 'rgba(200,170,110,0.35)'];
  for (let i = 0; i < 160; i++) {
    g.fillStyle = cols[i % cols.length];
    g.beginPath(); g.ellipse(Math.random() * 256, Math.random() * 128, rand(4, 26), rand(3, 14), rand(0, 3), 0, Math.PI * 2); g.fill();
  }
  const caseTex = canvasTexture(c, { aniso: 8 });
  caseTex.repeat.set(6, 6);
  const cc = makeCanvas(128, 128);
  const cg = cc.getContext('2d');
  cg.fillStyle = '#5a2e14'; cg.fillRect(0, 0, 128, 128);
  cg.strokeStyle = 'rgba(25,10,4,0.7)'; cg.lineWidth = 1.5;
  for (let i = -128; i < 256; i += 8) { cg.beginPath(); cg.moveTo(i, 0); cg.lineTo(i + 128, 128); cg.stroke(); cg.beginPath(); cg.moveTo(i, 128); cg.lineTo(i + 128, 0); cg.stroke(); }
  const checkTex = canvasTexture(cc, { aniso: 8 });
  checkTex.repeat.set(14, 14);
  const sc = makeCanvas(64, 64);
  const sg = sc.getContext('2d');
  sg.fillStyle = '#222326'; sg.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 500; i++) { sg.fillStyle = Math.random() < 0.5 ? '#2e3034' : '#18191b'; sg.fillRect(Math.random() * 64, Math.random() * 64, 2, 2); }
  const stipTex = canvasTexture(sc, { aniso: 8 });
  stipTex.repeat.set(20, 20);
  HMATS = {
    ...M,
    black: std('#202226', 0.5, 0.65),
    nitride: std('#17181b', 0.42, 0.75),
    stainless: std('#b8bdc4', 0.28, 1),
    stainlessD: std('#8e939b', 0.36, 1),
    parkerized: std('#3a3c3a', 0.7, 0.5),
    caseHard: phys({ map: caseTex, roughness: 0.25, metalness: 0.9, clearcoat: 0.3 }),
    stipple: std('#ffffff', 0.9, 0.05, { map: stipTex }),
    checkered: phys({ map: checkTex, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
    bakelite: phys({ color: '#2b1a12', roughness: 0.45, clearcoat: 0.5 }),
    gold: std('#caa24a', 0.3, 1),
    lightLens: std('#eaf2ff', 0.05, 0.2, { emissive: '#9fb8ff', emissiveIntensity: 0.6 }),
    tritium: new THREE.MeshBasicMaterial({ color: '#7dff6a', toneMapped: false }),
  };
  return HMATS;
}

let PMATS = null;
export function pccMaterials() {
  if (PMATS) return PMATS;
  const M = gunMaterials();
  PMATS = {
    ...M,
    fde: std('#b39467', 0.78, 0.06),
    fdeAnod: std('#a8895b', 0.45, 0.55),
    odg: std('#676a47', 0.82, 0.05),
    plum: std('#57283a', 0.6, 0.05),
    redAnod: std('#a8161c', 0.34, 0.7),
    bronze: std('#97683b', 0.42, 0.62),
    grey: std('#454b54', 0.66, 0.25),
    coyote: std('#86613f', 0.8, 0.05),
    akwood: phys({ color: '#8a3f1e', roughness: 0.42, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.28 }),
    akbake: phys({ color: '#9a3a16', roughness: 0.38, metalness: 0.02, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
    smoke: new THREE.MeshPhysicalMaterial({ color: '#2f3034', roughness: 0.22, metalness: 0.05, transparent: true, opacity: 0.88 }),
  };
  return PMATS;
}

/* ------------------------------------------------------------------------------------------ */
/* Low-poly modelling kit                                                                      */
/* ------------------------------------------------------------------------------------------ */

const _geo = new Map();
/** Box with every edge chamfered (one flat bevel), the basic low-poly building block. */
function chamferGeo(w, h, d, c) {
  c = Math.max(0, Math.min(c, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  const key = `${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}|${c.toFixed(5)}`;
  let g = _geo.get(key);
  if (g) return g;
  if (c < 0.00025) {
    g = new THREE.BoxGeometry(w, h, d);
  } else {
    const hw = w / 2, hh = h / 2;
    const s = new THREE.Shape([
      new THREE.Vector2(-hw + c, -hh), new THREE.Vector2(hw - c, -hh), new THREE.Vector2(hw, -hh + c), new THREE.Vector2(hw, hh - c),
      new THREE.Vector2(hw - c, hh), new THREE.Vector2(-hw + c, hh), new THREE.Vector2(-hw, hh - c), new THREE.Vector2(-hw, -hh + c),
    ]);
    const depth = Math.max(1e-5, d - 2 * c);
    g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelOffset: -c, bevelSegments: 1, curveSegments: 1 });
    g.translate(0, 0, -depth / 2);
    g.computeVertexNormals();
  }
  g.userData.prim = { t: 'box', w, h, d, c };
  _geo.set(key, g);
  return g;
}
function box(p, mat, w, h, d, x, y, z, c = 0.001, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(chamferGeo(w, h, d, c), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  p.add(m);
  return m;
}
/** Side profile (XY outline) extruded across the gun, with chamfered edges; the outline is exact. */
function prism(p, mat, pts, depth, { holes = [], z = 0, bevel = 0.0009, curve = 5 } = {}) {
  const shape = new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], q[1])));
  for (const h of holes) {
    const path = new THREE.Path();
    if (h.circle) path.absarc(h.circle[0], h.circle[1], h.circle[2], 0, Math.PI * 2, true);
    else path.setFromPoints(h.map((q) => new THREE.Vector2(q[0], q[1])));
    shape.holes.push(path);
  }
  bevel = Math.min(bevel, depth * 0.45);
  const inner = Math.max(1e-5, depth - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, { depth: inner, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: curve });
  g.translate(0, 0, -inner / 2 + z);
  g.computeVertexNormals();
  g.userData.prim = { t: 'prism', pts, holes, depth, z, bevel, curve };
  const m = new THREE.Mesh(g, mat);
  p.add(m);
  return m;
}
/** Faceted cylinder along +X. */
function rod(p, mat, r, x0, x1, y, z, seg = 10, rFront = r) {
  const g = new THREE.CylinderGeometry(rFront, r, x1 - x0, seg);
  g.rotateZ(-Math.PI / 2);
  g.userData.prim = { t: 'cyl', axis: 'x', rA: r, rB: rFront, len: x1 - x0, seg };
  const m = new THREE.Mesh(g, mat);
  m.position.set((x0 + x1) / 2, y, z);
  p.add(m);
  return m;
}
function rodZ(p, mat, r, len, x, y, z, seg = 8) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateX(Math.PI / 2);
  g.userData.prim = { t: 'cyl', axis: 'z', rA: r, rB: r, len, seg };
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  p.add(m);
  return m;
}
function rodY(p, mat, r, len, x, y, z, seg = 8, rTop = r) {
  const cg = new THREE.CylinderGeometry(rTop, r, len, seg);
  cg.userData.prim = { t: 'cyl', axis: 'y', rA: r, rB: rTop, len, seg };
  const m = new THREE.Mesh(cg, mat);
  m.position.set(x, y, z);
  p.add(m);
  return m;
}
/** Turned part along +X from a [radius, x] profile. */
function lathe(p, mat, prof, x, y, z, seg = 12) {
  const g = new THREE.LatheGeometry(prof.map((q) => new THREE.Vector2(Math.max(0, q[0]), q[1])), seg);
  g.rotateZ(-Math.PI / 2);
  g.userData.prim = { t: 'lathe', prof, seg };
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  p.add(m);
  return m;
}
/** Thick-walled tube along +X (open bore, optic bodies, sight hoods). */
function tubeX(p, mat, rOut, rIn, x0, x1, y, z, seg = 14) {
  const L = x1 - x0;
  return lathe(p, mat, [[rIn, 0], [rOut, 0], [rOut, L], [rIn, L], [rIn, 0]], x0, y, z, seg);
}
/** Washer / aperture ring facing along X, centred on (x, y, z) so it can be re-oriented in place. */
function ringX(p, mat, rOut, rIn, t, x, y, z, seg = 12) {
  return lathe(p, mat, [[rIn, -t / 2], [rOut, -t / 2], [rOut, t / 2], [rIn, t / 2], [rIn, -t / 2]], x, y, z, seg);
}
/** Through-pin: shows a head on both sides of a part of width w. */
function pin(p, mat, x, y, w, r = 0.0019) { return rodZ(p, mat, r, w + 0.0014, x, y, 0, 8); }
/** Screw head on one side (s = +1 right, -1 left) with a driver slot. */
function screw(p, x, y, zFace, s, r = 0.0026, rot = rand(0, 3)) {
  const M = gunMaterials();
  rodZ(p, M.screw, r, 0.0016, x, y, zFace + s * 0.0008, 10);
  box(p, M.slot, r * 1.7, r * 0.34, 0.0007, x, y, zFace + s * 0.0017, 0, 0, 0, rot);
}
/** Hex socket cap screw head. */
function hexScrew(p, x, y, zFace, s, r = 0.0028) {
  const M = gunMaterials();
  rodZ(p, M.steelD, r, 0.0018, x, y, zFace + s * 0.0009, 12);
  rodZ(p, M.slot, r * 0.5, 0.0004, x, y, zFace + s * 0.0019, 6);
}
function anchor(parent, name, x, y, z) {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
function merged(p, mat, items) {
  if (!items.length) return null;
  const g = mergeGeometries(items, { color: false, uv: true });
  g.userData.prim = { t: 'multi', items: items.map((it) => ({ geo: it.geo, m: it.matrix ? it.matrix.elements.slice() : null })) };
  const m = new THREE.Mesh(g, mat);
  p.add(m);
  return m;
}
/** Row of identical grooves / ribs (merged). */
function serr(p, mat, x0, n, pitch, w, h, d, y, z, rz = 0) {
  const g = chamferGeo(w, h, d, Math.min(w, h, d) * 0.2);
  const items = [];
  for (let i = 0; i < n; i++) items.push({ geo: g, matrix: mtx(x0 + i * pitch, y, z, 0, 0, rz) });
  return merged(p, mat, items);
}
/** Column of identical grooves stepping in Y (merged). */
function serrY(p, mat, x, y0, n, pitch, w, h, d, z) {
  const g = chamferGeo(w, h, d, Math.min(w, h, d) * 0.2);
  const items = [];
  for (let i = 0; i < n; i++) items.push({ geo: g, matrix: mtx(x, y0 + i * pitch, z) });
  return merged(p, mat, items);
}
/** Picatinny rail: base, recoil lugs and the side dovetail lips. Top of the teeth = y + 0.008. */
function pic(p, mat, x0, x1, y, w = 0.021) {
  box(p, mat, x1 - x0, 0.008, w * 0.82, (x0 + x1) / 2, y, 0, 0.001);
  for (const s of [-1, 1]) box(p, mat, x1 - x0, 0.0035, w * 0.16, (x0 + x1) / 2, y + 0.0015, s * w * 0.42, 0.0006, s * -0.5, 0, 0);
  const tooth = chamferGeo(0.0052, 0.0042, w, 0.0007);
  const items = [];
  for (let x = x0 + 0.004; x < x1 - 0.003; x += 0.01) items.push({ geo: tooth, matrix: mtx(x, y + 0.0059, 0) });
  merged(p, mat, items);
}
/** A loaded round: brass case + copper bullet, along +X. */
function round(p, x, y, z, { len = 0.019, r = 0.0045, bullet = 0.009, rifle = false } = {}) {
  const M = gunMaterials();
  if (rifle) {
    lathe(p, M.brass, [[0, 0], [r, 0], [r, len * 0.7], [r * 0.62, len * 0.82], [r * 0.62, len], [0, len]], x - len, y, z, 10);
  } else {
    rod(p, M.brass, r, x - len, x, y, z, 10);
  }
  lathe(p, M.copper, [[r * (rifle ? 0.6 : 0.96), 0], [r * (rifle ? 0.6 : 0.9), bullet * 0.35], [r * 0.45, bullet * 0.8], [r * 0.12, bullet], [0, bullet]], x, y, z, 10);
}
/** Knurled ring / nut: lathe with alternating radii. */
function knurl(p, mat, r, x0, x1, y, z, n = 4) {
  const L = x1 - x0, c = L / 2;
  const prof = [[0, -c], [r * 0.9, -c]];
  const step = L / (n * 2);
  for (let i = 0; i < n * 2; i++) prof.push([i % 2 ? r * 0.92 : r, -c + step * (i + 0.5)]);
  prof.push([r * 0.9, c], [0, c]);
  return lathe(p, mat, prof, x0 + c, y, z, 12);
}

/**
 * Bake: inside every group (the gun and each moving part) merge the static opaque meshes that
 * share a material into one mesh. Thousands of small parts render in a handful of draw calls.
 */
export function bakeGun(root) {
  const visit = (g) => {
    const buckets = new Map();
    for (const c of [...g.children]) {
      if (c.isMesh && !c.userData.keep && c.renderOrder === 0 && !c.material.transparent && c.children.length === 0) {
        c.updateMatrix();
        let b = buckets.get(c.material);
        if (!b) { b = []; buckets.set(c.material, b); }
        b.push(c);
      } else if (c.children.length) visit(c);
    }
    for (const [mat, list] of buckets) {
      if (list.length < 2) continue;
      const m = new THREE.Mesh(mergeGeometries(list.map((c) => ({ geo: c.geometry, matrix: c.matrix })), { color: false, uv: true }), mat);
      m.name = 'baked';
      g.add(m);
      for (const c of list) g.remove(c);
    }
  };
  visit(root);
  return root;
}

/* ------------------------------------------------------------------------------------------ */
/* Shared assemblies                                                                           */
/* ------------------------------------------------------------------------------------------ */

/** Flat-top AR upper: port, open dust cover, brass deflector, forward assist; returns bolt + charging handle. */
function arUpper(p, mat, { x1 = 0.125, fa = true, chMat = null } = {}) {
  const M = gunMaterials();
  const W = 0.032;
  prism(p, mat, [[-0.115, -0.004], [x1, -0.004], [x1, 0.035], [x1 - 0.004, 0.04], [-0.106, 0.04], [-0.115, 0.033]], W, { bevel: 0.0013 });
  box(p, mat, x1 + 0.111, 0.005, W + 0.002, (x1 - 0.111) / 2, -0.0015, 0, 0.0008);
  pic(p, mat, -0.111, x1 - 0.002, 0.044);
  // rail index notch marks on the right
  serr(p, M.slot, -0.1, Math.floor((x1 + 0.09) / 0.02), 0.02, 0.0012, 0.002, 0.0006, 0.046, 0.0106);
  // barrel-nut seat at the front
  rod(p, mat, 0.017, x1, x1 + 0.006, 0.012, 0, 12);
  // ejection port + open dust cover hanging on its hinge rod
  box(p, M.slot, 0.05, 0.017, 0.0016, 0.03, 0.021, W / 2 + 0.0001, 0);
  rod(p, M.steel, 0.0012, 0.0, 0.062, 0.0105, W / 2 + 0.0011, 6);
  const cover = box(p, mat, 0.056, 0.017, 0.0013, 0.031, 0.0025, W / 2 + 0.0024, 0.0004, 0.22, 0, 0);
  void cover;
  box(p, mat, 0.03, 0.002, 0.0008, 0.031, -0.0002, W / 2 + 0.0035, 0.0002, 0.22, 0, 0);
  // brass deflector and the case deflector boss behind the port
  prism(p, mat, [[-0.03, 0.006], [-0.004, 0.006], [-0.004, 0.036], [-0.012, 0.036]], 0.008, { z: W / 2 + 0.003, bevel: 0.001 });
  if (fa) {
    // forward assist housing and knurled plunger
    rod(p, mat, 0.0078, -0.103, -0.068, 0.027, W / 2 + 0.002, 10);
    knurl(p, M.steelD, 0.0068, -0.112, -0.1, 0.027, W / 2 + 0.002, 3);
  }
  // bolt carrier group seen through the port
  const bolt = new THREE.Group();
  p.add(bolt);
  box(bolt, M.steel, 0.05, 0.015, 0.003, 0.03, 0.021, W / 2 - 0.0012, 0.0006);
  box(bolt, M.steelD, 0.012, 0.009, 0.0016, 0.048, 0.021, W / 2 - 0.0002, 0.0003);
  rodZ(bolt, M.steelD, 0.0026, 0.002, 0.018, 0.027, W / 2 - 0.0004, 8);
  serr(bolt, M.slot, 0.01, 4, 0.004, 0.0012, 0.006, 0.0008, 0.016, W / 2 - 0.0002);
  // charging handle with its latch
  const charge = new THREE.Group();
  p.add(charge);
  box(charge, chMat || mat, 0.024, 0.0075, 0.02, -0.117, 0.036, 0, 0.0012);
  prism(charge, chMat || mat, [[-0.131, 0.032], [-0.124, 0.032], [-0.124, 0.04], [-0.131, 0.041]], 0.054, { bevel: 0.0012 });
  box(charge, M.steelD, 0.01, 0.006, 0.006, -0.127, 0.0365, -0.027, 0.001, 0, 0.3, 0);
  pin(charge, M.steel, -0.121, 0.036, 0.022, 0.0011);
  return { bolt, charge };
}

/** AR lower: magwell, guard, trigger, pins, selector, bolt catch, mag release, castle nut. */
function arLower(p, mat, { a = 0.028, b = 0.09, bot = -0.078, gripMat = null, guardMat = null } = {}) {
  const M = gunMaterials();
  const W = 0.03;
  prism(p, mat, [[-0.113, -0.004], [0.125, -0.004], [0.125, -0.017], [0.115, -0.022], [b + 0.003, -0.024], [b, -0.03], [b, bot], [a, bot],
    [a, -0.034], [-0.056, -0.034], [-0.07, -0.03], [-0.098, -0.03], [-0.113, -0.019]], W, { bevel: 0.0012 });
  // flared magwell lip and the raised panel around the mag catch
  prism(p, mat, [[a - 0.003, bot + 0.012], [b + 0.003, bot + 0.012], [b + 0.004, bot], [a - 0.004, bot]], W + 0.005, { bevel: 0.0012 });
  box(p, mat, 0.022, 0.03, 0.004, a - 0.006, -0.028, W / 2 + 0.0005, 0.001);
  // front pivot and rear takedown pins
  rodZ(p, M.steelD, 0.0034, W + 0.002, 0.116, -0.011, 0, 10);
  rodZ(p, M.steelD, 0.0034, W + 0.002, -0.104, -0.011, 0, 10);
  // trigger guard (separate hinged part) and trigger
  prism(p, guardMat || mat, [[-0.052, -0.033], [a - 0.001, -0.033], [a - 0.001, -0.066], [-0.042, -0.068], [-0.052, -0.062]], 0.011,
    { holes: [[[-0.045, -0.037], [a - 0.005, -0.037], [a - 0.005, -0.062], [-0.04, -0.064]]], bevel: 0.0008 });
  pin(p, M.steel, a - 0.003, -0.036, 0.011, 0.0012);
  prism(p, M.steel, [[-0.004, -0.031], [0.001, -0.031], [0.0, -0.043], [-0.004, -0.053], [-0.009, -0.056], [-0.008, -0.052], [-0.004, -0.043]], 0.0055, { bevel: 0.0005 });
  // hammer and trigger pins, safety selector (left), bolt catch (left), mag release (right)
  pin(p, M.steelD, -0.013, -0.02, W, 0.0021);
  pin(p, M.steelD, -0.04, -0.015, W, 0.0021);
  rodZ(p, M.steelD, 0.0068, 0.0026, -0.062, -0.018, -W / 2 - 0.0012, 10);
  box(p, M.steelD, 0.017, 0.0045, 0.0028, -0.07, -0.014, -W / 2 - 0.0026, 0.0007, 0, 0, 0.5);
  rodZ(p, M.steelD, 0.0045, 0.0022, -0.062, -0.018, W / 2 + 0.0011, 10);
  box(p, M.white, 0.0012, 0.004, 0.0004, -0.062, -0.0115, -W / 2 - 0.0002, 0);
  box(p, M.red, 0.0012, 0.004, 0.0004, -0.0545, -0.016, -W / 2 - 0.0002, 0, 0, 0, -0.9);
  prism(p, M.steelD, [[a - 0.008, -0.002], [a + 0.006, -0.002], [a + 0.004, -0.02], [a - 0.004, -0.022]], 0.003, { z: -W / 2 - 0.0016, bevel: 0.0005 });
  pin(p, M.steel, a - 0.002, -0.006, W, 0.0013);
  rodZ(p, M.steelD, 0.0048, 0.004, a - 0.006, -0.029, W / 2 + 0.0035, 10);
  // castle nut + end plate behind the receiver
  knurl(p, M.steelD, 0.0175, -0.126, -0.113, 0.014, 0, 3);
  box(p, mat, 0.004, 0.034, 0.03, -0.128, 0.006, 0, 0.0008);
  box(p, M.steelD, 0.006, 0.012, 0.004, -0.13, -0.008, -0.017, 0.0008);
  arGrip(p, gripMat || M.polymer, 0);
}
/** Ergonomic pistol grip with a finger ridge, textured side panels, backstrap grooves and bottom plug. */
function arGrip(p, mat, dx, w = 0.03) {
  const M = gunMaterials();
  const pts = [[-0.047, -0.028], [-0.055, -0.058], [-0.052, -0.066], [-0.062, -0.094], [-0.072, -0.128], [-0.104, -0.128], [-0.108, -0.119], [-0.094, -0.07], [-0.084, -0.04], [-0.078, -0.028]];
  prism(p, mat, pts.map(([x, y]) => [x + dx, y]), w, { bevel: 0.0028, curve: 3 });
  const panel = [[-0.058, -0.05], [-0.066, -0.09], [-0.074, -0.118], [-0.096, -0.118], [-0.09, -0.074], [-0.08, -0.046]];
  for (const s of [-1, 1]) prism(p, M.polymerG, panel.map(([x, y]) => [x + dx, y]), 0.002, { z: s * (w / 2 + 0.0004), bevel: 0.0004 });
  const bs = [];
  const bg = chamferGeo(0.0016, 0.0022, w * 0.7, 0.0004);
  for (let i = 0; i < 6; i++) { const t = i / 5; bs.push({ geo: bg, matrix: mtx(-0.087 - t * 0.021 + dx, -0.05 - t * 0.068, 0, 0, 0, -0.3) }); }
  merged(p, M.polymerG, bs);
  box(p, M.polymerG, 0.026, 0.004, w * 0.86, -0.088 + dx, -0.1295, 0, 0.0012);
  rodY(p, M.screw, 0.0024, 0.0012, -0.088 + dx, -0.1317, 0, 6);
}
/** Free-float M-LOK handguard: faceted tube, slots on every face, top rail, end cap and QD sockets. */
function mlok(p, mat, x0, x1, r = 0.026, seg = 8, y = 0.012) {
  const M = gunMaterials();
  const hg = rod(p, mat, r, x0, x1, y, 0, seg);
  hg.rotation.x = Math.PI / seg;
  pic(p, mat, x0 + 0.002, x1 - 0.002, y + r * Math.cos(Math.PI / seg) + 0.004);
  const items = [];
  const slotG = chamferGeo(0.026, 0.0022, 0.0075, 0.0006);
  const ap = r * Math.cos(Math.PI / seg) - 0.0002;
  for (let x = x0 + 0.026; x < x1 - 0.018; x += 0.044) {
    for (let k = 1; k < seg; k++) {
      const ang = (k / seg) * Math.PI * 2;
      if (Math.abs(Math.sin(ang)) < 0.2 && Math.cos(ang) > 0) continue;
      const yy = y + Math.cos(ang) * ap, zz = Math.sin(ang) * ap;
      items.push({ geo: slotG, matrix: mtx(x, yy, zz, ang, 0, 0) });
    }
  }
  merged(p, M.slot, items);
  rod(p, mat, r * 0.82, x1, x1 + 0.004, y, 0, seg);
  ringX(p, mat, r * 1.02, r * 0.4, 0.003, x0 + 0.0015, y, 0, seg);
  for (const s of [-1, 1]) {
    rodZ(p, M.steelD, 0.0055, 0.003, x0 + 0.012, y - 0.006, s * (r - 0.0005), 10);
    rodZ(p, M.slot, 0.0032, 0.0012, x0 + 0.012, y - 0.006, s * (r + 0.0012), 8);
  }
}
/** Folding iron sights: aperture rear with protective ears, hooded front post. Returns the sight anchor. */
function ironSights(p, mat, rearX, frontX, top) {
  const M = gunMaterials();
  const h = top + 0.02;
  // rear: rail clamp, spring housing, leaf with aperture ring, ears, windage drum
  box(p, mat, 0.024, 0.007, 0.024, rearX, top + 0.0035, 0, 0.0012);
  box(p, mat, 0.012, 0.01, 0.018, rearX - 0.004, top + 0.011, 0, 0.0012);
  // aperture leaf: a stem up to a thick ring you look through
  box(p, mat, 0.004, h - top - 0.0115, 0.009, rearX, (top + 0.0155 + h - 0.0035) / 2 - 0.0005, 0, 0.0006);
  ringX(p, mat, 0.006, 0.0032, 0.004, rearX, h + 0.002, 0, 12);
  for (const s of [-1, 1]) prism(p, mat, [[rearX - 0.006, top + 0.007], [rearX + 0.006, top + 0.007], [rearX + 0.003, h + 0.006], [rearX - 0.004, h + 0.006]], 0.0035, { z: s * 0.0095, bevel: 0.0005 });
  rodZ(p, M.steelD, 0.0045, 0.004, rearX + 0.002, top + 0.011, 0.0135, 10);
  hexScrew(p, rearX + 0.004, top + 0.004, -0.012, -1, 0.0022);
  // front: clamp, triangular hood with ears, post, detent
  box(p, mat, 0.018, 0.007, 0.024, frontX, top + 0.0035, 0, 0.0012);
  for (const s of [-1, 1]) prism(p, mat, [[frontX - 0.007, top + 0.006], [frontX + 0.007, top + 0.006], [frontX + 0.004, h + 0.006], [frontX - 0.002, h + 0.006]], 0.0032, { z: s * 0.0085, bevel: 0.0005 });
  box(p, mat, 0.01, 0.006, 0.014, frontX, top + 0.009, 0, 0.0008);
  rodY(p, M.steel, 0.0014, 0.014, frontX, h - 0.002, 0, 6);
  box(p, M.steel, 0.0024, 0.003, 0.0024, frontX, h + 0.0045, 0, 0.0004);
  hexScrew(p, frontX, top + 0.004, -0.012, -1, 0.0022);
  return anchor(p, 'sight', rearX, h + 0.002, 0);
}
/** Collapsible AR stock on a buffer tube. x = rear face of the receiver. */
function arStock(p, mat, x, tubeMat = null) {
  const M = gunMaterials();
  const T = tubeMat || M.anod;
  const d = x + 0.113;
  rod(p, T, 0.0145, -0.33 + d, x - 0.012, 0.014, 0, 12);
  serr(p, M.slot, -0.31 + d, 6, 0.0095, 0.003, 0.002, 0.008, -0.0005, 0, 0);
  // stock body: lattice of struts + cheek weld + latch housing
  prism(p, mat, [[-0.385 + d, 0.034], [-0.262 + d, 0.033], [-0.232 + d, 0.024], [-0.232 + d, -0.004], [-0.27 + d, -0.026], [-0.37 + d, -0.088], [-0.385 + d, -0.09]], 0.036,
    { holes: [[[-0.372 + d, 0.018], [-0.296 + d, 0.018], [-0.362 + d, -0.052]]], bevel: 0.0016 });
  box(p, mat, 0.13, 0.012, 0.04, -0.31 + d, 0.034, 0, 0.003);
  box(p, mat, 0.03, 0.012, 0.016, -0.258 + d, -0.007, 0, 0.0015);
  box(p, M.steelD, 0.036, 0.004, 0.012, -0.262 + d, -0.015, 0, 0.0008, 0, 0, 0.12);
  for (const s of [-1, 1]) box(p, M.slot, 0.022, 0.006, 0.0015, -0.348 + d, 0.02, s * 0.0185, 0.0002);
  rodZ(p, M.steelD, 0.0055, 0.003, -0.24 + d, 0.012, -0.0195, 10);
  // ribbed rubber butt pad
  box(p, M.rubber, 0.012, 0.13, 0.04, -0.391 + d, -0.028, 0, 0.003);
  serr(p, M.polymerG, -0.3975 + d, 1, 0, 0.002, 0.12, 0.036, -0.028, 0);
  serr(p, M.slot, -0.398 + d, 1, 0, 0.0016, 0.002, 0.04, -0.06, 0);
}
/** Curved double-stack rifle magazine with ribs, witness holes, baseplate, follower and a top round. */
function rifleMag(p, mat, len = 0.178, curve = 0.04, w = 0.06, d = 0.024, { plate = null, rounds = true } = {}) {
  const M = gunMaterials();
  const front = [], back = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const y = -t * len;
    front.push([w / 2 + curve * t * t, y]);
    back.push([-w / 2 + curve * 0.82 * t * t, y - 0.004 * t]);
  }
  prism(p, mat, [...front, ...back.reverse()], d, { bevel: 0.0013 });
  // stiffening ribs and witness holes on both sides
  for (const s of [-1, 1]) {
    for (let i = 1; i < 6; i++) {
      const t = i / 7;
      box(p, mat, w * 0.62, 0.0025, 0.0016, curve * t * t * 0.9, -t * len, s * (d / 2 + 0.0006), 0.0004, 0, 0, 0.03 + t * 0.45);
    }
    for (let i = 0; i < 3; i++) rodZ(p, M.slot, 0.0016, 0.001, -w * 0.32 + curve * 0.2, -0.04 - i * 0.04, s * (d / 2 + 0.0002), 6);
  }
  // baseplate with lip, follower, top round
  const bt = curve * 0.95;
  prism(p, plate || mat, [[-w / 2 - 0.002 + bt, -len - 0.002], [w / 2 + 0.006 + bt, -len + 0.002], [w / 2 + 0.006 + bt, -len - 0.01], [-w / 2 - 0.002 + bt, -len - 0.013]], d + 0.006, { bevel: 0.0012 });
  if (rounds) {
    box(p, M.polymerG, w * 0.8, 0.004, d * 0.8, 0.002, -0.002, 0, 0.0008);
    round(p, w * 0.32, 0.002, -0.004, { len: 0.034, r: 0.0047, bullet: 0.012, rifle: true });
    round(p, w * 0.3, 0.0005, 0.0045, { len: 0.034, r: 0.0047, bullet: 0.012, rifle: true });
  }
}
/** Straight / gently curved pistol-calibre stick magazine; returns group, insert axis and hand anchor. */
function stickMag(model, mat, x, y, len, { curve = 0, w = 0.026, d = 0.022, rake = 0, plate = null, ribs = true } = {}) {
  const M = gunMaterials();
  const mag = new THREE.Group();
  mag.position.set(x, y, 0);
  mag.rotation.z = rake;
  model.add(mag);
  const front = [], back = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, yy = -t * len, cx = curve * t * t;
    front.push([w / 2 + cx, yy]);
    back.push([-w / 2 + cx, yy]);
  }
  prism(mag, mat, [...front, ...back.reverse()], d, { bevel: 0.0011 });
  if (ribs) for (const s of [-1, 1]) {
    box(mag, mat, 0.003, len * 0.8, 0.0014, -w * 0.18 + curve * 0.4, -len * 0.48, s * (d / 2 + 0.0005), 0.0003, 0, 0, -curve * 1.6);
    for (let i = 0; i < 4; i++) rodZ(mag, M.slot, 0.0014, 0.001, w * 0.2 + curve * (0.2 + i * 0.18), -0.025 - i * len * 0.2, s * (d / 2 + 0.0002), 6);
  }
  prism(mag, plate || mat, [[-w / 2 - 0.003 + curve, -len + 0.002], [w / 2 + 0.004 + curve, -len + 0.002], [w / 2 + 0.005 + curve, -len - 0.009], [-w / 2 - 0.003 + curve, -len - 0.01]], d + 0.005, { bevel: 0.0012 });
  box(mag, M.polymerG, w * 0.75, 0.003, d * 0.7, 0, -0.0015, 0, 0.0006);
  round(mag, w * 0.3, 0.0025, 0, { len: 0.019, r: 0.0045, bullet: 0.009 });
  const axis = new THREE.Vector3(-Math.sin(rake), Math.cos(rake), 0);
  return { mag, axis, grip: anchor(mag, 'magGrip', curve * 0.4, -len * 0.6, 0) };
}
/** Barrel along X with a crown and a dark bore. */
function barrel(p, mat, r, x0, x1, y = 0.012, z = 0) {
  const M = gunMaterials();
  lathe(p, mat, [[0, x0], [r * 1.15, x0], [r * 1.15, x0 + 0.01], [r, x0 + 0.018], [r, x1 - 0.002], [r * 0.9, x1], [0, x1]], 0, y, z, 12);
  rod(p, M.slot, r * 0.45, x1 - 0.0004, x1 + 0.0002, y, z, 8);
}
/** Birdcage flash hider: crush washer, slotted cage, closed bottom. */
function birdcage(p, x, r = 0.0105, len = 0.054, y = 0.012) {
  const M = gunMaterials();
  ringX(p, M.steelD, r * 0.95, r * 0.4, 0.003, x + 0.0015, y, 0, 10);
  lathe(p, M.steelD, [[0, 0], [r * 0.9, 0], [r, 0.012], [r, len - 0.004], [r * 0.92, len], [r * 0.5, len], [0, len]], x + 0.003, y, 0, 10);
  const items = [];
  const g = chamferGeo(len * 0.5, 0.0016, 0.0028, 0.0004);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 1.6 - Math.PI * 0.8;
    items.push({ geo: g, matrix: mtx(x + 0.003 + len * 0.6, y + Math.cos(a) * r, Math.sin(a) * r, a, 0, 0) });
  }
  merged(p, M.slot, items);
  rod(p, M.slot, r * 0.45, x + 0.003 + len - 0.0003, x + 0.0035 + len, y, 0, 8);
}
/** Muzzle brake with side ports. */
function muzzleBrake(p, x, r = 0.0105, len = 0.04, y = 0.012) {
  const M = gunMaterials();
  lathe(p, M.steelD, [[0, 0], [r * 0.8, 0], [r, 0.004], [r, len - 0.003], [r * 0.85, len], [0, len]], x, y, 0, 10);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) box(p, M.slot, 0.0055, r * 0.9, 0.0016, x + 0.009 + i * (len - 0.016) / 2, y, s * (r - 0.0004), 0.0004);
  for (let i = 0; i < 2; i++) box(p, M.slot, 0.004, 0.0014, r * 0.9, x + 0.012 + i * 0.01, y + r - 0.0003, 0, 0.0003);
  rod(p, M.slot, r * 0.42, x + len - 0.0004, x + len + 0.0003, y, 0, 8);
  knurl(p, M.steel, r * 0.82, x - 0.004, x, y, 0, 2);
}
/** Holographic sight on a QD mount; window centre at (cx, wy). */
function holoSight(p, cx, base, wy) {
  const M = gunMaterials();
  const x0 = cx - 0.046, x1 = cx + 0.044;
  // mount: rail clamp, cross bolt, throw lever
  box(p, M.anod, 0.09, 0.008, 0.03, cx - 0.001, base + 0.004, 0, 0.0012);
  box(p, M.anodL, 0.03, 0.009, 0.004, cx - 0.01, base + 0.001, -0.0165, 0.001);
  box(p, M.steelD, 0.034, 0.004, 0.003, cx - 0.016, base + 0.003, -0.0195, 0.0008, 0, 0, 0.12);
  rodZ(p, M.steelD, 0.0035, 0.036, cx + 0.022, base + 0.002, 0, 6);
  // electronics / battery body with buttons and cap
  box(p, M.polymer, x1 - x0, 0.02, 0.042, cx - 0.001, base + 0.018, 0, 0.003);
  box(p, M.polymerG, 0.014, 0.022, 0.034, x0 - 0.004, base + 0.018, 0, 0.002);
  for (const dz of [-0.007, 0.007]) box(p, M.rubber, 0.003, 0.007, 0.009, x0 - 0.0115, base + 0.019, dz, 0.0008);
  rodZ(p, M.anod, 0.0075, 0.006, cx + 0.004, base + 0.018, 0.024, 12);
  knurl(p, M.anod, 0.003, cx + 0.001, cx + 0.007, base + 0.018, 0.027, 2);
  // hood: side walls, roof, front and rear window frames
  const wt = 0.026;
  for (const s of [-1, 1]) prism(p, M.polymer, [[x0, base + 0.026], [x1, base + 0.026], [x1, wy + 0.017], [x1 - 0.012, wy + 0.025], [x0 + 0.008, wy + 0.025], [x0, wy + 0.016]], 0.0055, { z: s * 0.0185, bevel: 0.001 });
  box(p, M.polymer, x1 - x0 - 0.004, 0.006, 0.042, cx - 0.004, wy + 0.025, 0, 0.002);
  for (const fx of [x1 - 0.002, x0 + 0.002]) {
    box(p, M.anod, 0.004, 0.004, 0.034, fx, wy + 0.019, 0, 0.0008);
    box(p, M.anod, 0.004, 0.004, 0.034, fx, base + 0.027, 0, 0.0008);
  }
  // adjustment turrets
  rodY(p, M.anod, 0.004, 0.004, cx - 0.02, wy + 0.0295, 0, 10);
  rodZ(p, M.anod, 0.004, 0.004, cx - 0.02, wy + 0.004, 0.0225, 10);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.032, wt + 0.006), M.glass);
  glass.rotation.y = Math.PI / 2;
  glass.position.set(x1 - 0.002, wy, 0);
  p.add(glass);
  const ret = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.022), M.reticle);
  ret.rotation.y = -Math.PI / 2;
  ret.position.set(x1 - 0.004, wy, 0);
  ret.renderOrder = 20;
  p.add(ret);
}

/* ------------------------------------------------------------------------------------------ */
/* Rifles & shotguns                                                                           */
/* ------------------------------------------------------------------------------------------ */

function buildCarbine() {
  const M = gunMaterials();
  const model = new THREE.Group();
  const A = {};
  const { bolt, charge } = arUpper(model, M.anod);
  arLower(model, M.anod);
  mlok(model, M.anod, 0.131, 0.43, 0.027, 8);
  // barrel, gas block under the handguard tip, birdcage
  barrel(model, M.steelD, 0.0085, 0.43, 0.5);
  box(model, M.steelD, 0.014, 0.022, 0.022, 0.436, 0.012, 0, 0.002);
  pin(model, M.steel, 0.436, 0.004, 0.022, 0.0012);
  birdcage(model, 0.5);
  // front flip sight (standing) and folded rear sight
  box(model, M.anod, 0.016, 0.007, 0.024, 0.415, 0.0555, 0, 0.0012);
  for (const s of [-1, 1]) prism(model, M.anod, [[0.408, 0.058], [0.422, 0.058], [0.419, 0.08], [0.412, 0.08]], 0.0032, { z: s * 0.0085, bevel: 0.0005 });
  rodY(model, M.steel, 0.0014, 0.016, 0.415, 0.07, 0, 6);
  box(model, M.anod, 0.022, 0.007, 0.024, -0.095, 0.0555, 0, 0.0012);
  box(model, M.anod, 0.024, 0.006, 0.016, -0.093, 0.0615, 0, 0.0008);
  ringX(model, M.steelD, 0.004, 0.0015, 0.003, -0.1, 0.0615, 0, 8);
  holoSight(model, -0.03, 0.052, 0.1);
  arStock(model, M.polymer, -0.113);
  // sling swivel plate
  rodZ(model, M.steelD, 0.006, 0.003, -0.128, 0.0, -0.018, 10);
  const mag = new THREE.Group();
  mag.position.set(0.058, -0.03, 0);
  model.add(mag);
  rifleMag(mag, M.anodL, 0.178, 0.04, 0.06, 0.024);
  A.magGrip = anchor(mag, 'magGrip', 0.02, -0.11, 0);
  A.grip = anchor(model, 'grip', -0.075, -0.07, 0);
  A.support = anchor(model, 'support', 0.32, -0.02, 0);
  A.sight = anchor(model, 'sight', -0.03, 0.1, 0);
  A.muzzle = anchor(model, 'muzzle', 0.56, 0.012, 0);
  A.eject = anchor(model, 'eject', 0.03, 0.022, 0.022);
  A.charge = anchor(model, 'charge', -0.12, 0.04, 0.0);
  return { model, A, parts: { mag, bolt, charge }, magHome: mag.position.clone() };
}

function buildPump() {
  const M = gunMaterials();
  const model = new THREE.Group();
  const A = {};
  const W = 0.032;
  // receiver: machined steel with a rounded top and the trigger-plate cut below
  prism(model, M.blued, [[-0.062, -0.03], [0.15, -0.03], [0.15, 0.017], [0.142, 0.024], [-0.03, 0.026], [-0.052, 0.022], [-0.062, 0.012]], W, { bevel: 0.0025 });
  box(model, M.blued, 0.19, 0.004, W - 0.008, 0.045, 0.027, 0, 0.0015);
  box(model, M.slot, 0.062, 0.02, 0.0016, 0.08, 0.007, W / 2 + 0.0001, 0);
  const bolt = new THREE.Group();
  model.add(bolt);
  box(bolt, M.bright, 0.058, 0.017, 0.003, 0.08, 0.007, W / 2 - 0.0013, 0.0006);
  box(bolt, M.steelD, 0.01, 0.006, 0.0012, 0.104, 0.011, W / 2 - 0.0001, 0.0002);
  box(bolt, M.slot, 0.03, 0.002, 0.0006, 0.07, 0.002, W / 2 + 0.0001, 0);
  // loading port with the shell lifter and a shell waiting in the tube
  box(model, M.slot, 0.085, 0.0016, 0.022, 0.08, -0.0302, 0, 0);
  box(model, M.steel, 0.07, 0.0016, 0.016, 0.075, -0.0285, 0, 0.0004);
  rod(model, M.hull, 0.0098, 0.115, 0.14, -0.022, 0, 10);
  rod(model, M.brass, 0.0104, 0.112, 0.116, -0.022, 0, 10);
  // trigger plate: guard, trigger, cross-bolt safety, action release, plate pins
  prism(model, M.anod, [[-0.058, -0.028], [0.036, -0.028], [0.036, -0.036], [0.026, -0.044], [0.016, -0.071], [-0.04, -0.074], [-0.062, -0.05]], 0.016,
    { holes: [[[-0.043, -0.04], [0.013, -0.04], [0.008, -0.064], [-0.035, -0.066]]], bevel: 0.0012 });
  prism(model, M.steel, [[-0.012, -0.036], [-0.006, -0.036], [-0.008, -0.05], [-0.014, -0.06], [-0.018, -0.058], [-0.013, -0.049]], 0.006, { bevel: 0.0005 });
  rodZ(model, M.steel, 0.0036, 0.02, 0.006, -0.034, 0, 10);
  ringX(model, M.red, 0.0038, 0.0024, 0.0012, 0.006, -0.034, 0.0104, 10).rotation.y = Math.PI / 2;
  box(model, M.steelD, 0.004, 0.018, 0.004, 0.02, -0.034, -0.009, 0.0008, 0, 0, 0.3);
  pin(model, M.steel, -0.048, -0.022, W, 0.0021);
  pin(model, M.steel, 0.03, -0.022, W, 0.0021);
  // barrel with ventilated rib and beads
  rod(model, M.blued, 0.0145, 0.15, 0.18, 0.008, 0, 12, 0.0125);
  barrel(model, M.blued, 0.0115, 0.18, 0.62, 0.008);
  box(model, M.blued, 0.44, 0.003, 0.008, 0.4, 0.0225, 0, 0.0006);
  serr(model, M.blued, 0.19, 15, 0.029, 0.005, 0.0035, 0.004, 0.0198, 0);
  serr(model, M.slot, 0.2, 43, 0.01, 0.0012, 0.0008, 0.0075, 0.0242, 0);
  const bead = new THREE.Mesh(new THREE.IcosahedronGeometry(0.0032, 0), M.brass);
  bead.position.set(0.612, 0.027, 0);
  model.add(bead);
  const mid = new THREE.Mesh(new THREE.IcosahedronGeometry(0.0018, 0), M.bright);
  mid.position.set(0.42, 0.0255, 0);
  model.add(mid);
  // magazine tube, barrel hanger, knurled cap with sling stud
  rod(model, M.blued, 0.0115, 0.15, 0.548, -0.022, 0, 12);
  prism(model, M.blued, [[0.53, 0.016], [0.548, 0.016], [0.548, -0.03], [0.53, -0.03]], 0.026, { bevel: 0.002 });
  pin(model, M.steel, 0.539, -0.007, 0.026, 0.0016);
  knurl(model, M.blued, 0.0128, 0.548, 0.574, -0.022, 0, 4);
  rodY(model, M.steel, 0.0022, 0.01, 0.566, -0.039, 0, 6);
  ringX(model, M.steel, 0.006, 0.004, 0.002, 0.566, -0.047, 0, 8).rotation.y = Math.PI / 2;
  // pump: ribbed walnut fore-end on the action-bar sleeve
  const pump = new THREE.Group();
  model.add(pump);
  const prof = [[0.0, 0.0], [0.019, 0.0]];
  for (let k = 0; k <= 8; k++) {
    const x = 0.012 + k * 0.018;
    prof.push([0.0225, x - 0.006], [0.0236, x], [0.0225, x + 0.006], [0.0195, x + 0.009]);
  }
  prof.push([0.019, 0.17], [0.0, 0.17]);
  lathe(pump, M.walnutR, prof, 0.235, -0.022, 0, 12);
  rod(pump, M.steelD, 0.0128, 0.405, 0.412, -0.022, 0, 12);
  rod(pump, M.steelD, 0.0128, 0.228, 0.235, -0.022, 0, 12);
  for (const s of [-1, 1]) box(pump, M.steel, 0.16, 0.004, 0.002, 0.16, -0.012, s * 0.0145, 0.0005);
  // walnut stock with pistol-grip swell, grip cap, white-line spacer, recoil pad and sling stud
  prism(model, M.walnut, [[-0.06, 0.022], [-0.2, 0.008], [-0.4, 0.02], [-0.405, 0.02], [-0.405, -0.13], [-0.25, -0.084], [-0.12, -0.062], [-0.09, -0.05], [-0.062, -0.03]], 0.04, { bevel: 0.0035 });
  box(model, M.white, 0.004, 0.151, 0.042, -0.408, -0.055, 0, 0.001);
  box(model, M.rubber, 0.02, 0.155, 0.044, -0.42, -0.056, 0, 0.004);
  serrY(model, M.slot, -0.4302, -0.02, 6, -0.02, 0.0012, 0.003, 0.04, 0);
  rodY(model, M.steel, 0.0022, 0.01, -0.32, -0.108, 0, 6);
  for (const s of [-1, 1]) screw(model, -0.41, -0.01 - (s + 1) * 0.04, 0.022, 1, 0.0024);
  A.grip = anchor(model, 'grip', -0.085, -0.035, 0);
  A.support = anchor(pump, 'support', 0.32, -0.045, 0);
  A.sight = anchor(model, 'sight', -0.02, 0.045, 0);
  A.muzzle = anchor(model, 'muzzle', 0.625, 0.008, 0);
  A.eject = anchor(model, 'eject', 0.08, 0.008, 0.022);
  A.loadPort = anchor(model, 'loadPort', 0.07, -0.05, 0);
  return { model, A, parts: { pump, bolt }, pumpHome: pump.position.clone() };
}

function buildBullpup() {
  const M = gunMaterials();
  const model = new THREE.Group();
  const A = {};
  const W = 0.064;
  // two moulded shell halves with a seam, ribs and the butt cut-out
  prism(model, M.polymer, [[-0.36, 0.035], [0.2, 0.035], [0.2, -0.05], [-0.22, -0.05], [-0.3, -0.09], [-0.36, -0.1]], W,
    { holes: [[[-0.345, -0.078], [-0.275, -0.058], [-0.345, -0.005]]], bevel: 0.004 });
  box(model, M.slot, 0.55, 0.0012, W + 0.0006, -0.08, 0.008, 0, 0);
  for (const s of [-1, 1]) {
    box(model, M.polymerG, 0.36, 0.004, 0.0024, -0.04, -0.005, s * (W / 2 + 0.0004), 0.0005);
    box(model, M.polymerG, 0.3, 0.004, 0.0024, -0.07, -0.032, s * (W / 2 + 0.0004), 0.0005);
    for (const x of [-0.31, -0.2, -0.07, 0.07, 0.17]) hexScrew(model, x, 0.022, s * W / 2, s, 0.0024);
    box(model, M.steelD, 0.02, 0.012, 0.004, -0.33, -0.08, s * (W / 2 + 0.001), 0.002);
  }
  box(model, M.rubber, 0.012, 0.13, 0.066, -0.364, -0.03, 0, 0.004);
  serrY(model, M.slot, -0.3702, 0.01, 5, -0.02, 0.0012, 0.003, 0.06, 0);
  // bottom ejection port and the tube selector switch
  box(model, M.slot, 0.08, 0.0016, 0.03, -0.15, -0.0505, 0, 0);
  box(model, M.steelD, 0.022, 0.008, 0.05, -0.255, -0.054, 0, 0.002);
  box(model, M.red, 0.006, 0.0025, 0.004, -0.255, -0.0585, 0.02, 0.0005);
  // pistol grip, guard, trigger, cross-bolt safety, pump release
  prism(model, M.polymer, [[0.022, -0.048], [0.06, -0.048], [0.05, -0.08], [0.054, -0.09], [0.042, -0.15], [0.004, -0.15], [-0.002, -0.14]], 0.032, { bevel: 0.003, curve: 3 });
  for (const s of [-1, 1]) prism(model, M.polymerG, [[0.03, -0.06], [0.05, -0.06], [0.04, -0.14], [0.012, -0.14]], 0.002, { z: s * 0.0165, bevel: 0.0004 });
  prism(model, M.polymer, [[0.058, -0.05], [0.13, -0.05], [0.13, -0.09], [0.07, -0.096], [0.058, -0.088]], 0.014,
    { holes: [[[0.064, -0.054], [0.124, -0.054], [0.124, -0.084], [0.072, -0.089], [0.064, -0.08]]], bevel: 0.001 });
  prism(model, M.steel, [[0.083, -0.051], [0.089, -0.051], [0.087, -0.064], [0.082, -0.075], [0.078, -0.073], [0.082, -0.064]], 0.006, { bevel: 0.0005 });
  rodZ(model, M.steel, 0.0036, 0.036, 0.1, -0.044, 0, 10);
  ringX(model, M.red, 0.0038, 0.0024, 0.0012, 0.1, -0.044, 0.018, 10).rotation.y = Math.PI / 2;
  box(model, M.steelD, 0.012, 0.004, 0.004, 0.13, -0.046, 0.0, 0.0008, 0, 0, 0.4);
  // twin magazine tubes with windows showing the shells, barrel, front cap
  for (const s of [-1, 1]) {
    rod(model, M.polymerG, 0.016, 0.2, 0.335, -0.03, s * 0.0168, 12);
    box(model, M.slot, 0.1, 0.0055, 0.002, 0.27, -0.03, s * 0.0335, 0.0005);
    serr(model, M.hull, 0.235, 4, 0.023, 0.018, 0.0048, 0.0022, -0.03, s * 0.0332);
  }
  barrel(model, M.steelD, 0.013, 0.2, 0.372, 0.013);
  prism(model, M.polymer, [[0.325, 0.0], [0.345, 0.0], [0.345, -0.046], [0.325, -0.046]], 0.07, { bevel: 0.003 });
  for (const s of [-1, 1]) knurl(model, M.steelD, 0.0145, 0.345, 0.356, -0.03, s * 0.0168, 2);
  // pump: slide with grid grip, finger stop, accessory rail underneath
  const pump = new THREE.Group();
  model.add(pump);
  box(pump, M.polymer, 0.11, 0.07, 0.078, 0.268, -0.032, 0, 0.006);
  const items = [];
  const knob = chamferGeo(0.012, 0.012, 0.004, 0.0012);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) for (const s of [-1, 1]) items.push({ geo: knob, matrix: mtx(0.225 + i * 0.017, -0.052 + j * 0.016, s * 0.0405) });
  merged(pump, M.polymerG, items);
  box(pump, M.polymer, 0.008, 0.086, 0.084, 0.318, -0.036, 0, 0.002);
  const rg = new THREE.Group();
  rg.rotation.x = Math.PI;
  rg.position.y = -0.071;
  pump.add(rg);
  pic(rg, M.anod, 0.225, 0.31, 0.0, 0.02);
  // full-length top rail, flip-up sights, sling points
  pic(model, M.anod, -0.3, 0.36, 0.042, 0.024);
  box(model, M.polymer, 0.03, 0.03, 0.03, 0.345, 0.026, 0, 0.003);
  box(model, M.anod, 0.026, 0.007, 0.026, -0.1, 0.0535, 0, 0.0012);
  box(model, M.anod, 0.006, 0.022, 0.014, -0.1, 0.066, 0, 0.0008);
  ringX(model, M.steelD, 0.0045, 0.0016, 0.003, -0.1, 0.072, 0, 10);
  for (const s of [-1, 1]) prism(model, M.anod, [[-0.107, 0.057], [-0.093, 0.057], [-0.096, 0.079], [-0.104, 0.079]], 0.0035, { z: s * 0.0095, bevel: 0.0005 });
  box(model, M.anod, 0.022, 0.007, 0.026, 0.33, 0.0535, 0, 0.0012);
  for (const s of [-1, 1]) prism(model, M.anod, [[0.323, 0.057], [0.337, 0.057], [0.334, 0.079], [0.327, 0.079]], 0.0032, { z: s * 0.0085, bevel: 0.0005 });
  rodY(model, M.steel, 0.0014, 0.018, 0.33, 0.068, 0, 6);
  A.grip = anchor(model, 'grip', 0.022, -0.1, 0);
  A.support = anchor(pump, 'support', 0.27, -0.072, 0);
  A.sight = anchor(model, 'sight', -0.1, 0.072, 0);
  A.muzzle = anchor(model, 'muzzle', 0.375, 0.013, 0);
  A.eject = anchor(model, 'eject', -0.15, -0.058, 0);
  A.loadPort = anchor(model, 'loadPort', -0.15, -0.06, 0);
  return { model, A, parts: { pump }, pumpHome: pump.position.clone() };
}

/* ------------------------------------------------------------------------------------------ */
/* Handguns                                                                                    */
/* ------------------------------------------------------------------------------------------ */

const GRIP_TOP = -0.004;
/** Semi-automatic pistol: slide, barrel, frame, angled grip with a drop-free magazine. */
function buildAuto(o) {
  const H = handgunMaterials();
  const model = new THREE.Group();
  const A = {};
  const L = o.len, SH = o.slideH, W = o.slideW;
  const x0 = -0.04, x1 = x0 + L;
  const fMat = o.frameMat, sMat = o.slideMat;
  const sightMat = o.sightMat || H.steelD;
  const bY = SH * 0.52;
  // ---------------- slide
  const slide = new THREE.Group();
  model.add(slide);
  if (o.openTop) {
    // rear block, two side arms with the long open cut, front ring around the barrel
    prism(slide, sMat, [[x0, 0], [x0 + 0.072, 0], [x0 + 0.072, SH * 0.98], [x0 + 0.004, SH], [x0, SH * 0.86]], W, { bevel: 0.0024 });
    for (const s of [-1, 1]) {
      prism(slide, sMat, [[x0 + 0.07, 0], [x1 - 0.024, 0], [x1 - 0.024, SH * 0.5], [x1 - 0.05, SH * 0.64], [x0 + 0.095, SH * 0.64], [x0 + 0.072, SH * 0.92]], 0.0046,
        { z: s * (W / 2 - 0.0023), bevel: 0.0008 });
      box(slide, H.slot, 0.05, 0.0012, 0.0006, x0 + 0.13, SH * 0.3, s * (W / 2 + 0.0001), 0);
    }
    prism(slide, sMat, [[x1 - 0.026, 0], [x1, 0], [x1, SH * 0.7], [x1 - 0.005, SH * 0.84], [x1 - 0.026, SH * 0.84]], W, { bevel: 0.0026 });
    box(slide, H.slot, 0.003, 0.008, 0.004, x1 - 0.003, SH * 0.55, 0, 0);
  } else {
    prism(slide, sMat, [[x0, 0], [x1, 0], [x1, SH * 0.72], [x1 - 0.008, SH], [x0 + 0.004, SH], [x0, SH * 0.86]], W, { bevel: o.slideBevel || 0.0024 });
    // front face: barrel opening and recoil-spring plug
    rod(slide, H.slot, o.bore * 1.05, x1 - 0.0004, x1 + 0.0003, bY, 0, 10);
    rod(slide, H.steelD, o.bore * 0.75, x1 - 0.0004, x1 + 0.0006, bY - o.bore * 2.05, 0, 8);
    // ejection port with the barrel hood and the extractor claw
    box(slide, H.slot, 0.034, 0.0025, W * 0.62, x0 + 0.082, SH + 0.0001, W * 0.15, 0.0003);
    box(slide, H.slot, 0.034, 0.009, 0.0016, x0 + 0.082, SH - 0.006, W / 2 + 0.0001, 0);
    box(slide, H.steelD, 0.022, 0.005, 0.004, x0 + 0.086, SH - 0.003, W * 0.12, 0.0006);
    box(slide, H.steelD, 0.022, 0.0035, 0.0012, x0 + 0.052, SH * 0.68, W / 2 + 0.0004, 0.0004);
    // firing-pin / striker plate at the back
    box(slide, H.steelD, 0.0012, SH * 0.5, W * 0.5, x0 - 0.0004, SH * 0.5, 0, 0.0003);
    rodZ(slide, H.slot, 0.0011, 0.0006, x0 - 0.0008, SH * 0.6, 0, 6).rotation.set(0, Math.PI / 2, 0);
    // the slide-stop notch and stamped marking line on the left
    box(slide, H.slot, 0.006, 0.0035, 0.0008, x0 + 0.105, 0.0018, -W / 2 - 0.0002, 0.0002);
    box(slide, H.slot, 0.05, 0.001, 0.0005, x0 + 0.13, SH * 0.45, -W / 2 - 0.0002, 0);
  }
  const serrH = SH * 0.55;
  serr(slide, H.slot, x0 + 0.007, 8, 0.0038, 0.0015, serrH, W + 0.001, SH * 0.48, 0);
  if (o.frontSerr) serr(slide, H.slot, x1 - 0.036, 6, 0.0038, 0.0015, serrH * 0.8, W + 0.001, SH * 0.44, 0);
  // dovetailed sights
  if (!o.noRearSight) {
    box(slide, sightMat, 0.007, 0.0028, W * 0.86, x0 + 0.0085, SH + 0.0012, 0, 0.0006);
    prism(slide, sightMat, [[x0 + 0.005, SH + 0.002], [x0 + 0.012, SH + 0.002], [x0 + 0.012, SH + 0.0055], [x0 + 0.0065, SH + 0.0068], [x0 + 0.005, SH + 0.0068]], W * 0.8, { bevel: 0.0005 });
    box(slide, H.slot, 0.008, 0.0038, 0.0026, x0 + 0.0085, SH + 0.0062, 0, 0);
    if (o.dots) for (const s of [-1, 1]) {
      rodZ(slide, H.white, 0.0011, 0.0004, x0 + 0.0051, SH + 0.0045, s * W * 0.22, 8).rotation.set(0, Math.PI / 2, 0);
    }
  }
  prism(slide, sightMat, [[x1 - 0.013, SH - 0.0005], [x1 - 0.004, SH - 0.0005], [x1 - 0.005, SH + 0.0062], [x1 - 0.0115, SH + 0.0062]], 0.0034, { bevel: 0.0004 });
  if (o.dots) rodZ(slide, o.tritium ? H.tritium : H.white, 0.0011, 0.0004, x1 - 0.0117, SH + 0.0042, 0, 8).rotation.set(0, Math.PI / 2, 0);
  // red-dot optic (open emitter) on a milled plate
  if (o.rds) {
    const rx = x0 + 0.04;
    box(slide, H.anod, 0.036, 0.0035, W * 0.95, rx, SH + 0.0018, 0, 0.0006);
    prism(slide, H.anod, [[rx - 0.019, SH + 0.003], [rx + 0.011, SH + 0.003], [rx + 0.011, SH + 0.009], [rx - 0.002, SH + 0.009], [rx - 0.019, SH + 0.0085]], W * 1.04, { bevel: 0.0012 });
    for (const s of [-1, 1]) prism(slide, H.anod, [[rx - 0.006, SH + 0.008], [rx + 0.012, SH + 0.008], [rx + 0.011, SH + 0.026], [rx + 0.006, SH + 0.0285], [rx - 0.001, SH + 0.0275], [rx - 0.006, SH + 0.016]], 0.0034, { z: s * (W * 0.5 - 0.0005), bevel: 0.0007 });
    box(slide, H.anod, 0.016, 0.0035, W * 1.04, rx + 0.004, SH + 0.0275, 0, 0.0009);
    box(slide, H.polymerG, 0.008, 0.006, 0.006, rx - 0.012, SH + 0.0115, 0, 0.0008);
    for (const s of [-1, 1]) {
      hexScrew(slide, rx - 0.012, SH + 0.0055, s * W * 0.52, s, 0.0014);
      rodZ(slide, H.rubber, 0.0022, 0.0014, rx + 0.004, SH + 0.006, s * (W * 0.52 + 0.0008), 8);
    }
    rodY(slide, H.anod, 0.003, 0.0025, rx + 0.004, SH + 0.031, 0, 10);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.019, 0.017), H.lens);
    lens.rotation.y = Math.PI / 2;
    lens.position.set(rx + 0.0075, SH + 0.0165, 0);
    slide.add(lens);
    const dot = new THREE.Mesh(new THREE.PlaneGeometry(0.009, 0.009), H.dot);
    dot.rotation.y = -Math.PI / 2;
    dot.position.set(rx + 0.006, SH + 0.0165, 0);
    dot.renderOrder = 20;
    slide.add(dot);
  }
  // ---------------- barrel (static), threaded muzzle
  const bExt = o.barrelExt || 0.003;
  rod(model, H.steel, o.bore, x1 - 0.045, x1 + bExt, bY, 0, 12);
  rod(model, H.slot, o.bore * 0.48, x1 + bExt - 0.0006, x1 + bExt + 0.0003, bY, 0, 8);
  if (o.threaded) {
    const prof = [[0, 0], [o.bore * 0.86, 0]];
    for (let i = 0; i < 7; i++) prof.push([o.bore * 0.92, i * 0.0026 + 0.0006], [o.bore * 0.8, i * 0.0026 + 0.0019]);
    prof.push([o.bore * 0.8, 0.018], [0, 0.018]);
    lathe(model, H.steel, prof, x1 + bExt, bY, 0, 10);
  }
  if (o.openTop) {
    rod(model, H.steel, o.bore * 1.12, x0 + 0.07, x1 - 0.026, bY, 0, 12);
    box(model, H.steelD, 0.02, 0.004, 0.006, x0 + 0.085, bY + o.bore * 1.05, 0, 0.0008);
  }
  // ---------------- frame
  const ga = o.gripAngle;
  const gk = Math.tan(ga);
  const gFront = x0 + o.gripFront, gBack = gFront - o.gripDepth;
  const gBot = GRIP_TOP - o.gripLen;
  prism(model, fMat, [[x0 + 0.004, 0.0005], [x1 - 0.012, 0.0005], [x1 - 0.012, -0.011], [x1 - 0.016, -0.015], [gFront + 0.012, -0.015], [gFront, GRIP_TOP], [gBack, GRIP_TOP], [x0 - 0.006, 0.0005]], W * 0.92, { bevel: 0.0022 });
  // slide rails visible as a seam, recoil spring guide rod under the muzzle
  box(model, H.slot, x1 - x0 - 0.02, 0.0008, W * 0.93, (x0 + x1) / 2 - 0.004, 0.0004, 0, 0);
  if (!o.openTop) rod(model, H.steel, o.bore * 0.55, x1 - 0.02, x1 - 0.0004, bY - o.bore * 2.05, 0, 8);
  if (o.rail) {
    const rg = new THREE.Group();
    rg.rotation.x = Math.PI;
    rg.position.y = -0.008;
    model.add(rg);
    pic(rg, fMat, x1 - 0.058, x1 - 0.016, 0.0, W * 0.8);
  }
  // squared trigger guard with a serrated front, trigger on its pin
  const tgB = gFront + 0.004, tgF = gFront + 0.05;
  prism(model, fMat, [[tgB, -0.012], [tgF, -0.012], [tgF + 0.002, -0.03], [tgF - 0.008, -0.04], [tgB - 0.006 * gk * 4, -0.04], [tgB - 0.002, -0.03]], 0.0095,
    { holes: [[[tgB + 0.004, -0.0145], [tgF - 0.004, -0.0145], [tgF - 0.004, -0.029], [tgF - 0.01, -0.0355], [tgB + 0.002, -0.0355]]], bevel: 0.0011 });
  if (o.guardSerr) serrY(model, H.slot, tgF + 0.0016, -0.016, 4, -0.0032, 0.0012, 0.0012, 0.0085, 0);
  const tx = tgB + 0.016;
  prism(model, H.steel, [[tx - 0.002, -0.012], [tx + 0.003, -0.012], [tx + 0.004, -0.02], [tx + 0.0015, -0.028], [tx - 0.003, -0.031], [tx - 0.002, -0.026], [tx, -0.02]], 0.005, { bevel: 0.0006 });
  if (o.striker) box(model, H.black, 0.0014, 0.009, 0.0016, tx + 0.0024, -0.02, 0, 0.0003, 0, 0, -0.15);
  pin(model, H.steel, tx - 0.001, -0.009, W * 0.92, 0.0011);
  pin(model, H.steel, gBack + 0.004, -0.0005, W * 0.92, 0.0012);
  // grip: frame / backstrap, side panels, texture, beavertail, lanyard
  const gripPts = [[gFront, GRIP_TOP], [gFront - o.gripLen * gk, gBot], [gBack - o.gripLen * gk, gBot], [gBack, GRIP_TOP]];
  if (o.beaver) gripPts.push([gBack - 0.014, GRIP_TOP + 0.007], [gBack - 0.006, GRIP_TOP + 0.009]);
  prism(model, o.gripFrameMat || fMat, gripPts, W * 0.9, { bevel: 0.003, curve: 2 });
  // front strap grooves and magwell bevel
  const fsItems = [];
  const fsG = chamferGeo(0.0022, 0.0018, W * 0.78, 0.0004);
  for (let i = 0; i < 6; i++) {
    const t = 0.18 + i * 0.12;
    fsItems.push({ geo: fsG, matrix: mtx(gFront - o.gripLen * t * gk - 0.0005, GRIP_TOP - o.gripLen * t, 0, 0, 0, -ga) });
  }
  merged(model, o.panelMat ? fMat : H.polymerG, fsItems);
  if (o.panelMat) {
    const inset = 0.006;
    const pp = [[gFront - 0.004, GRIP_TOP - inset], [gFront - 0.004 - (o.gripLen - 2 * inset) * gk, gBot + inset], [gBack + 0.004 - (o.gripLen - 2 * inset) * gk, gBot + inset], [gBack + 0.004, GRIP_TOP - inset]];
    for (const s of [-1, 1]) {
      prism(model, o.panelMat, pp, 0.0035, { z: s * (W * 0.45 + 0.0012), bevel: 0.0012, curve: 2 });
      // two grip screws per panel
      for (const t of [0.22, 0.78]) {
        const yy = GRIP_TOP - inset - (o.gripLen - 2 * inset) * t;
        const xx = (gFront + gBack) / 2 - (GRIP_TOP - yy) * gk;
        screw(model, xx, yy, s * (W * 0.45 + 0.003), s, 0.0021);
      }
    }
    if (o.medallion) for (const s of [-1, 1]) {
      const yy = GRIP_TOP - o.gripLen * 0.5, xx = (gFront + gBack) / 2 - (GRIP_TOP - yy) * gk;
      rodZ(model, H.gold, 0.0042, 0.0008, xx, yy, s * (W * 0.45 + 0.003), 10);
    }
  } else {
    // moulded texture panel and thumb rest on polymer frames
    const pp = [[gFront - 0.005, GRIP_TOP - 0.008], [gFront - 0.005 - (o.gripLen - 0.016) * gk, gBot + 0.008], [gBack + 0.005 - (o.gripLen - 0.016) * gk, gBot + 0.008], [gBack + 0.005, GRIP_TOP - 0.008]];
    for (const s of [-1, 1]) prism(model, H.stipple, pp, 0.0012, { z: s * (W * 0.45 + 0.0003), bevel: 0.0003 });
    box(model, fMat, 0.014, 0.004, 0.003, gFront + 0.006, -0.006, -W * 0.46 - 0.0012, 0.0008);
  }
  if (o.lanyard) {
    box(model, fMat, 0.008, 0.008, 0.006, gBack - o.gripLen * gk + 0.004, gBot - 0.002, 0, 0.002);
    ringX(model, H.steel, 0.0045, 0.0028, 0.0018, gBack - o.gripLen * gk + 0.004, gBot - 0.007, 0, 8).rotation.y = Math.PI / 2;
  }
  // ---------------- hammer (spur or ring)
  let hammer = null;
  if (o.hammer) {
    hammer = new THREE.Group();
    hammer.position.set(x0 - 0.001, 0.002, 0);
    model.add(hammer);
    const hm = o.hammerMat || H.steel;
    if (o.ringHammer) {
      prism(hammer, hm, [[-0.004, -0.004], [0.003, -0.004], [0.002, 0.014], [-0.004, 0.02], [-0.011, 0.018], [-0.011, 0.012], [-0.006, 0.01]], 0.007,
        { holes: [{ circle: [-0.0055, 0.015, 0.0024] }], bevel: 0.0008 });
    } else {
      prism(hammer, hm, [[-0.004, -0.004], [0.003, -0.004], [0.002, 0.016], [-0.006, 0.02], [-0.016, 0.019], [-0.016, 0.015], [-0.006, 0.013]], 0.0072, { bevel: 0.0008 });
      serr(hammer, H.slot, -0.0145, 4, 0.0025, 0.001, 0.0008, 0.0075, 0.0195, 0);
    }
    pin(hammer, H.steelD, 0, 0, W * 0.92, 0.0016);
  }
  // ---------------- controls
  // slide stop (left) with its pin through the frame
  prism(model, H.steelD, [[x0 + 0.06, -0.002], [x0 + 0.09, -0.002], [x0 + 0.094, -0.005], [x0 + 0.09, -0.0075], [x0 + 0.064, -0.006]], 0.0018, { z: -W * 0.46 - 0.0011, bevel: 0.0004 });
  serr(model, H.slot, x0 + 0.083, 3, 0.002, 0.0006, 0.004, 0.0006, -0.0045, -W * 0.46 - 0.0021);
  rodZ(model, H.steelD, 0.0018, 0.0012, x0 + 0.093, -0.0052, W * 0.46 + 0.0006, 8);
  // takedown lever / pin above the trigger
  box(model, H.steelD, 0.007, 0.0028, 0.0016, tgB + 0.026, -0.0065, -W * 0.46 - 0.001, 0.0005);
  rodZ(model, H.steel, 0.0016, W * 0.92 + 0.002, tgB + 0.026, -0.0065, 0, 8);
  // magazine release behind the trigger guard
  box(model, H.steelD, 0.0055, 0.0055, 0.002, gFront - 0.003, -0.01, -W * 0.46 - 0.001, 0.0008);
  serr(model, H.slot, gFront - 0.0048, 3, 0.0018, 0.0006, 0.0048, 0.0005, -0.01, -W * 0.46 - 0.0021);
  if (o.safety) {
    prism(model, H.steelD, [[x0 + 0.003, 0.0005], [x0 + 0.02, 0.0005], [x0 + 0.022, -0.002], [x0 + 0.012, -0.004], [x0 + 0.003, -0.004]], 0.0018, { z: -W * 0.46 - 0.0011, bevel: 0.0004 });
    serr(model, H.slot, x0 + 0.015, 3, 0.0018, 0.0006, 0.003, 0.0006, -0.0012, -W * 0.46 - 0.0021);
    rodZ(model, H.steelD, 0.002, 0.0014, x0 + 0.006, -0.0015, -W * 0.46 - 0.0018, 8);
  }
  if (o.decocker) {
    prism(model, H.steelD, [[gFront + 0.002, -0.004], [gFront + 0.008, -0.004], [gFront + 0.007, -0.016], [gFront + 0.002, -0.018]], 0.0018, { z: -W * 0.46 - 0.0012, bevel: 0.0004 });
    rodZ(model, H.steelD, 0.0022, 0.0012, gFront + 0.005, -0.004, -W * 0.46 - 0.002, 8);
  }
  if (o.slideSafety) for (const s of [-1, 1]) {
    rodZ(slide, H.steelD, 0.0045, 0.0018, x0 + 0.014, SH * 0.72, s * (W / 2 + 0.0009), 10);
    box(slide, H.steelD, 0.011, 0.004, 0.0024, x0 + 0.017, SH * 0.72, s * (W / 2 + 0.0018), 0.0006, 0, 0, -0.25);
  }
  // ---------------- weapon light
  if (o.light) {
    const lx = x1 - 0.042;
    box(model, H.polymer, 0.05, 0.02, 0.028, lx, -0.023, 0, 0.0035);
    box(model, H.anod, 0.012, 0.024, 0.031, x1 - 0.016, -0.024, 0, 0.0028);
    rod(model, H.lightLens, 0.0085, x1 - 0.0102, x1 - 0.0094, -0.024, 0, 12);
    ringX(model, H.anod, 0.0105, 0.0085, 0.0022, x1 - 0.0098, -0.024, 0, 12);
    box(model, H.anod, 0.006, 0.005, 0.034, x1 - 0.064, -0.0145, 0, 0.001);
    for (const s of [-1, 1]) box(model, H.rubber, 0.012, 0.006, 0.0026, lx - 0.024, -0.023, s * 0.0148, 0.001, 0, 0, 0.2);
    box(model, H.polymerG, 0.03, 0.0016, 0.026, lx, -0.0335, 0, 0.0004);
  }
  // ---------------- magazine (moves along the grip axis)
  const mag = new THREE.Group();
  const mx = (gFront + gBack) / 2 - 0.012 * gk, my = GRIP_TOP - 0.004;
  mag.position.set(mx, my, 0);
  mag.rotation.z = -ga;
  model.add(mag);
  const mlen = o.gripLen + (o.magExt || 0);
  const md = o.gripDepth * 0.62;
  prism(mag, H.black, [[-md / 2, 0.001], [md / 2 - 0.003, 0.001], [md / 2, -0.004], [md / 2, -(mlen - 0.006)], [-md / 2, -(mlen - 0.006)]], W * 0.6, { bevel: 0.0008 });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) rodZ(mag, H.slot, 0.0011, 0.0008, -md * 0.25, -0.02 - i * mlen * 0.22, s * W * 0.3, 6);
  box(mag, H.polymerG, md * 0.8, 0.002, W * 0.45, 0, 0.0016, 0, 0.0004);
  round(mag, md * 0.25, 0.004, 0, { len: 0.0175, r: W * 0.18, bullet: 0.008 });
  const bp = new THREE.Group();
  bp.position.set(0, -mlen, 0);
  bp.rotation.z = ga;
  mag.add(bp);
  prism(bp, o.baseMat || H.black, [[-o.gripDepth * 0.52, 0.003], [o.gripDepth * 0.46, 0.003], [o.gripDepth * 0.49, -0.0035], [-o.gripDepth * 0.52, -0.0035]], W * 0.92, { bevel: 0.0012 });
  box(bp, H.slot, o.gripDepth * 0.5, 0.0008, W * 0.93, 0, 0.0005, 0, 0);
  A.magGrip = anchor(mag, 'magGrip', 0, -mlen + 0.004, 0);
  const gripMid = new THREE.Vector3((gFront + gBack) / 2 - o.gripLen * 0.45 * gk, GRIP_TOP - o.gripLen * 0.45, 0);
  A.grip = anchor(model, 'grip', gripMid.x, gripMid.y, 0.004);
  A.support = anchor(model, 'support', gripMid.x + 0.012, gripMid.y - 0.012, -0.034);
  A.sight = o.rds ? anchor(slide, 'sight', x0 + 0.036, SH + 0.0165, 0) : anchor(slide, 'sight', x0 + 0.008, SH + 0.0052, 0);
  A.muzzle = anchor(model, 'muzzle', x1 + bExt + (o.threaded ? 0.02 : 0.002), bY, 0);
  A.eject = anchor(slide, 'eject', x0 + 0.082, SH, W / 2);
  A.charge = anchor(slide, 'charge', x0 + 0.014, SH * 0.55, -W / 2 - 0.012);
  return { model, A, parts: { mag, slide, hammer }, magHome: mag.position.clone(), magAxis: new THREE.Vector3(Math.sin(ga), Math.cos(ga), 0) };
}

/** Revolver cylinder cross-section: optional flutes, chamber holes. In the YZ plane once rotated. */
function cylinderShape(R, n, rch, chR, flute) {
  const pts = [];
  const per = 10;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const a = ((i + t) / n) * Math.PI * 2;
      let r = R;
      if (flute) {
        const d = Math.abs(t - 0.5) * 2;
        if (d < 0.45) r = R - flute * Math.sqrt(1 - (d / 0.45) ** 2);
      }
      pts.push(new THREE.Vector2(-Math.sin(a) * r, Math.cos(a) * r));
    }
  }
  const s = new THREE.Shape(pts);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const h = new THREE.Path();
    h.absarc(-Math.sin(a) * rch, Math.cos(a) * rch, chR, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  return s;
}
function cylinderSection(p, mat, shape, x0, x1) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 6 });
  g.rotateY(Math.PI / 2);
  g.translate(x0, 0, 0);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  p.add(m);
  return m;
}

/** Revolver: frame, barrel, rotating cylinder on a swing-out crane (double action) or behind a loading gate (single action). */
function buildRevolver(o) {
  const H = handgunMaterials();
  const model = new THREE.Group();
  const A = {};
  const R = o.cylR, CL = o.cylLen, n = o.shots;
  const cy = 0.0;
  const rch = R * 0.56;
  const chR = Math.min(R * 0.27, (Math.PI * rch / n) * 0.78);
  const boreY = cy + rch;
  const W = o.frameW;
  const fMat = o.frameMat;
  const bMat = o.barrelMat || fMat;
  const cx0 = -CL / 2, cx1 = CL / 2;
  const top = cy + R + 0.005;
  const gripTop = cy - R - 0.006;
  // ---------------- frame: one plate with the cylinder window, top strap and recoil shield
  const fx0 = cx0 - 0.012, fx1 = cx1 + 0.012;
  prism(model, fMat, [[fx0 - 0.01, top - 0.002], [fx0 + 0.004, top + 0.002], [fx1, top + 0.002], [fx1 + 0.004, top - 0.004], [fx1 + 0.004, cy - R - 0.001],
    [fx1 - 0.004, gripTop - 0.002], [fx0 - 0.0, gripTop - 0.002], [fx0 - 0.012, gripTop - 0.004], [fx0 - 0.018, cy + R * 0.3], [fx0 - 0.012, top - 0.004]], W,
  { holes: [[[cx0 - 0.0005, cy - R - 0.0015], [cx1 + 0.0005, cy - R - 0.0015], [cx1 + 0.0005, cy + R + 0.001], [cx0 - 0.0005, cy + R + 0.001]]], bevel: 0.0018 });
  // top strap groove / adjustable rear sight
  if (o.sa || !o.adjSight) box(model, H.slot, CL + 0.012, 0.001, 0.0024, -0.002, top + 0.0017, 0, 0);
  if (o.adjSight) {
    prism(model, H.black, [[cx0 - 0.01, top + 0.0015], [cx0 + 0.006, top + 0.0015], [cx0 + 0.006, top + 0.004], [cx0 - 0.002, top + 0.0068], [cx0 - 0.01, top + 0.0068]], 0.01, { bevel: 0.0006 });
    box(model, H.slot, 0.004, 0.0026, 0.0028, cx0 - 0.0078, top + 0.0066, 0, 0);
    rodZ(model, H.screw, 0.0012, 0.012, cx0 - 0.005, top + 0.004, 0, 6);
    rodY(model, H.screw, 0.0011, 0.002, cx0 + 0.002, top + 0.0072, 0, 6);
  }
  // side plate outline and screws on the right, frame pins
  if (!o.sa) {
    const sp = [[fx0 - 0.004, cy + R * 0.1], [cx0 - 0.0025, cy + R * 0.1], [cx0 - 0.0025, cy - R - 0.0035], [cx0 + 0.03, cy - R - 0.0035], [cx0 + 0.03, gripTop + 0.0012], [fx0 - 0.004, gripTop + 0.0012]];
    for (let i = 0; i < sp.length; i++) {
      const [ax, ay] = sp[i], [bx2, by2] = sp[(i + 1) % sp.length];
      const len = Math.hypot(bx2 - ax, by2 - ay);
      box(model, H.slot, len, 0.0006, 0.0004, (ax + bx2) / 2, (ay + by2) / 2, W / 2 + 0.0001, 0, 0, 0, Math.atan2(by2 - ay, bx2 - ax));
    }
    screw(model, fx0 - 0.003, cy - R * 0.25, W / 2, 1, 0.0019);
    screw(model, cx0 + 0.018, gripTop + 0.004, W / 2, 1, 0.0019);
    screw(model, cx1 + 0.007, cy - R * 0.6, W / 2, 1, 0.0017);
    // cylinder release latch (left), serrated
    prism(model, H.steelD, [[cx0 - 0.02, cy + 0.0005], [cx0 - 0.008, cy + 0.0005], [cx0 - 0.006, cy + 0.0035], [cx0 - 0.02, cy + 0.0045]], 0.0022, { z: -W / 2 - 0.0011, bevel: 0.0004 });
    serr(model, H.slot, cx0 - 0.018, 5, 0.0022, 0.0006, 0.0034, 0.0006, cy + 0.0025, -W / 2 - 0.0023);
  } else {
    // base pin through the frame with its cross-latch screw; firing pin bushing
    rod(model, H.steel, 0.0024, cx1 + 0.004, fx1 + 0.012, cy, 0, 8);
    rodY(model, H.steel, 0.0018, 0.004, fx1 + 0.007, cy - 0.003, W / 2 - 0.002, 6).rotation.x = Math.PI / 2;
    rod(model, H.steel, 0.0024, fx1 + 0.012, fx1 + 0.016, cy, 0, 8);
    for (const [px, py] of [[fx0 - 0.006, cy + R * 0.2], [cx0 + 0.004, gripTop + 0.002], [cx0 + 0.016, gripTop + 0.002]]) screw(model, px, py, W / 2, 1, 0.0018);
  }
  for (const [px, py] of [[fx0 - 0.01, cy - R * 0.4], [cx0 + 0.026, gripTop + 0.0005]]) pin(model, H.steelD, px, py, W, 0.0011);
  // ---------------- barrel: forcing cone shoulder, tapered tube, crown, rib, lug, sights
  const bx0 = cx1 + 0.012, bx1 = bx0 + o.barrelLen;
  lathe(model, bMat, [[0, 0], [o.bore * 1.45, 0], [o.bore * 1.45, 0.006], [o.bore * 1.12, 0.012], [o.bore, o.barrelLen + 0.002], [o.bore * 0.9, o.barrelLen + 0.004], [0, o.barrelLen + 0.004]], bx0 - 0.004, boreY, 0, 12);
  rod(model, H.slot, o.bore * 0.45, bx1 - 0.0008, bx1 + 0.0004, boreY, 0, 8);
  if (o.rib) {
    box(model, bMat, o.barrelLen, 0.006, 0.009, (bx0 + bx1) / 2, boreY + o.bore, 0, 0.0014);
    serr(model, H.slot, bx0 + 0.006, Math.floor((o.barrelLen - 0.02) / 0.004), 0.004, 0.0008, 0.0006, 0.007, boreY + o.bore + 0.003, 0);
  }
  if (o.lug) {
    prism(model, bMat, [[bx0, boreY - o.bore * 0.4], [bx0 + o.lug, boreY - o.bore * 0.4], [bx0 + o.lug, boreY - o.bore * 1.4], [bx0 + o.lug - 0.006, boreY - o.bore * 2.05], [bx0, boreY - o.bore * 2.05]], o.bore * 1.6, { bevel: 0.0016 });
  }
  if (o.sa) {
    const fs = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.0025, 8, 1, false, 0, Math.PI), H.steel);
    fs.rotation.set(Math.PI / 2, 0, -Math.PI / 2);
    fs.position.set(bx1 - 0.008, boreY + o.bore, 0);
    model.add(fs);
  } else {
    prism(model, H.steelD, [[bx1 - 0.018, boreY + o.bore - 0.001], [bx1 - 0.002, boreY + o.bore - 0.001], [bx1 - 0.003, boreY + o.bore + 0.007], [bx1 - 0.008, boreY + o.bore + 0.0075]], 0.0032, { bevel: 0.0004 });
    pin(model, H.steel, bx1 - 0.008, boreY + o.bore + 0.002, 0.0032, 0.0008);
    if (o.redRamp) box(model, H.red, 0.0045, 0.0028, 0.0034, bx1 - 0.0055, boreY + o.bore + 0.0056, 0, 0.0004, 0, 0, 0.35);
  }
  // ---------------- cylinder (rotates around X); fluted body with real chamber holes and loaded rounds
  const cylGroup = new THREE.Group();
  const cylMat = o.cylMat || fMat;
  const endL = CL * 0.16;
  cylinderSection(cylGroup, cylMat, cylinderShape(R, n, rch, chR, 0), cx0, cx0 + endL);
  cylinderSection(cylGroup, cylMat, cylinderShape(R, n, rch, chR, o.noFlutes ? 0 : R * 0.26), cx0 + endL, cx1 - endL * 0.6);
  cylinderSection(cylGroup, cylMat, cylinderShape(R, n, rch, chR, 0), cx1 - endL * 0.6, cx1);
  for (let i = 0; i < n; i++) {
    const ca = (i / n) * Math.PI * 2;
    const yy = Math.cos(ca) * rch, zz = Math.sin(ca) * rch;
    // case inside the chamber, rim + primer at the back, bullet nose just shy of the face
    rod(cylGroup, H.brass, chR * 0.92, cx0, cx1 - 0.004, yy, zz, 8);
    const rim = rod(cylGroup, H.brass, chR * 1.18, cx0 - 0.0011, cx0 + 0.0002, yy, zz, 10);
    rim.userData.rim = true;
    rod(cylGroup, H.bright, chR * 0.38, cx0 - 0.0013, cx0 - 0.001, yy, zz, 8);
    lathe(cylGroup, o.leadNose ? H.steelD : H.copper, [[chR * 0.9, 0], [chR * 0.7, 0.002], [0, 0.0035]], cx1 - 0.0045, yy, zz, 8);
    // cylinder stop notches on the outside, between the flutes
    const na = ca;
    box(cylGroup, H.slot, 0.004, 0.0014, 0.0022, cx0 + endL + 0.004, Math.cos(na) * (R - 0.0002), Math.sin(na) * (R - 0.0002), 0, na, 0, 0);
  }
  // ratchet star and centre pin bushing
  rod(cylGroup, H.steel, R * 0.3, cx0 - 0.0016, cx0, 0, 0, n);
  rod(cylGroup, H.steelD, R * 0.12, cx1, cx1 + 0.0016, 0, 0, 8);
  let crane = null, gate = null;
  if (!o.sa) {
    crane = new THREE.Group();
    const pivotY = cy - R - 0.002;
    crane.position.set(0, pivotY, -0.004);
    model.add(crane);
    cylGroup.position.set(0, cy - pivotY, 0.004);
    crane.add(cylGroup);
    const rodLen = Math.min(o.barrelLen - 0.008, o.rodLen || 0.05);
    rod(crane, H.steel, 0.0024, cx1, cx1 + rodLen, cy - pivotY, 0.004, 8);
    knurl(crane, H.steel, 0.0032, cx1 + rodLen - 0.006, cx1 + rodLen, cy - pivotY, 0.004, 3);
    prism(crane, fMat, [[cx1 - 0.002, 0.006], [cx1 + 0.01, 0.006], [cx1 + 0.012, -0.002], [cx1 - 0.002, -0.003]], 0.01, { z: 0.004, bevel: 0.001 });
    rod(crane, H.steelD, 0.0022, cx0 + 0.004, cx1 + 0.012, 0, -0.001, 8);
    A.cylGrip = anchor(cylGroup, 'cylGrip', 0, -R - 0.012, -0.004);
    A.loadPort = anchor(crane, 'loadPort', cx0 - 0.03, cy - pivotY, 0.004);
  } else {
    cylGroup.position.set(0, cy, 0);
    model.add(cylGroup);
    // ejector rod housing with its screw, rod and button on the right side under the barrel
    const hl = Math.min(o.barrelLen - 0.006, 0.075);
    const hy = boreY - o.bore - 0.0024;
    rod(model, fMat, 0.0034, bx0, bx0 + hl, hy, 0.0035, 8);
    box(model, H.slot, hl - 0.012, 0.0012, 0.0012, bx0 + hl / 2 + 0.002, hy - 0.001, 0.0068, 0);
    rodY(model, H.steelD, 0.0035, 0.0016, bx0 + hl - 0.004, hy, 0.007, 8).rotation.x = Math.PI / 2;
    screw(model, bx0 + hl * 0.35, hy, 0.0067, 1, 0.0016);
    rod(model, H.steel, 0.003, bx0 + hl - 0.004, bx0 + hl + 0.002, hy, 0.0045, 8);
    gate = new THREE.Group();
    gate.position.set(cx0 - 0.0065, cy - R * 0.55, W / 2 + 0.0006);
    model.add(gate);
    prism(gate, fMat, [[-0.005, 0], [0.005, 0], [0.005, R * 1.1], [0.002, R * 1.25], [-0.005, R * 1.25]], 0.0026, { z: 0.0006, bevel: 0.0005 });
    serr(gate, H.slot, -0.003, 3, 0.0024, 0.0006, R * 0.5, 0.0006, R * 0.9, 0.002);
    A.loadPort = anchor(model, 'loadPort', cx0 - 0.02, cy + rch * 0.3, W / 2 + 0.02);
  }
  // ---------------- hammer: body, spur with checkering, pin
  const hammer = new THREE.Group();
  hammer.position.set(cx0 - 0.016, cy + R * 0.2, 0);
  model.add(hammer);
  const hm = o.hammerMat || H.steel;
  const sp = o.sa ? 0.5 : 0.3;
  prism(hammer, hm, [[-0.004, -0.008], [0.004, -0.008], [0.004, 0.016], [0.002, 0.02], [-0.004, 0.022 + sp * 0.006], [-0.016, 0.024 + sp * 0.01], [-0.018, 0.02 + sp * 0.01], [-0.006, 0.013]], 0.0075, { bevel: 0.0009 });
  serr(hammer, H.slot, -0.016, 5, 0.0025, 0.0009, 0.0008, 0.0076, 0.0235 + sp * 0.009, 0, 0.12);
  box(hammer, H.steelD, 0.003, 0.003, 0.0026, 0.0045, 0.012, 0, 0.0004);
  pin(hammer, H.steelD, 0, 0, W, 0.0016);
  // ---------------- trigger guard + trigger
  const tgB = cx0 - 0.004, tgF = cx0 + 0.04;
  prism(model, o.guardMat || fMat, [[tgB, gripTop + 0.001], [tgF, gripTop + 0.001], [tgF, gripTop - 0.016], [tgF - 0.012, gripTop - 0.026], [tgB, gripTop - 0.024]], 0.0072,
    { holes: [[[tgB + 0.004, gripTop - 0.002], [tgF - 0.004, gripTop - 0.002], [tgF - 0.004, gripTop - 0.015], [tgF - 0.013, gripTop - 0.021], [tgB + 0.003, gripTop - 0.02]]], bevel: 0.0009 });
  const tx = tgB + 0.012;
  prism(model, H.steel, [[tx - 0.002, gripTop + 0.001], [tx + 0.004, gripTop + 0.001], [tx + 0.005, gripTop - 0.008], [tx + 0.002, gripTop - 0.016], [tx - 0.003, gripTop - 0.019], [tx - 0.001, gripTop - 0.012]], o.sa ? 0.0045 : 0.0058, { bevel: 0.0006 });
  pin(model, H.steelD, tx, gripTop + 0.0035, W, 0.0011);
  // ---------------- grip
  const gl = o.gripLen, ga = o.gripAngle, gk = Math.tan(ga);
  const gF = cx0 - 0.008, gB = cx0 - 0.03;
  const gBot = gripTop - gl;
  let gpts;
  if (o.sa) {
    gpts = [[gF, gripTop], [gF - gl * 0.4 * gk, gripTop - gl * 0.45], [gF - gl * gk + 0.004, gBot + 0.004], [gF - gl * gk - 0.006, gBot], [gB - gl * gk - 0.004, gBot + 0.002], [gB - gl * gk - 0.008, gBot + 0.01], [gB - gl * 0.4 * gk + 0.002, gripTop - gl * 0.4], [gB + 0.004, gripTop + 0.004]];
  } else {
    const bootK = o.boot ? 0.6 : 1;
    gpts = [[gF, gripTop], [gF - gl * gk * bootK, gBot + 0.004], [gF - gl * gk * bootK - 0.006, gBot], [gB - gl * gk - 0.002, gBot], [gB - gl * gk - 0.004, gBot + 0.006], [gB - 0.002, gripTop + 0.004]];
  }
  // grip frame (backstrap/front strap) and the two stocks with medallions and the stock screw
  prism(model, o.sa ? (o.guardMat || fMat) : fMat, gpts.map(([x, y]) => [x + 0.003 * (y < gripTop - 0.01 ? 1 : 0), y]), W * 0.5, { bevel: 0.001, curve: 2 });
  for (const s of [-1, 1]) prism(model, o.gripMat, gpts, W * 0.32, { z: s * W * 0.28, bevel: 0.0028, curve: 2 });
  const gcx = (gF + gB) / 2 - gl * 0.5 * gk, gcy = gripTop - gl * 0.5;
  for (const s of [-1, 1]) {
    rodZ(model, o.medalMat || H.gold, 0.0042, 0.0008, gcx + 0.002, gcy + 0.01, s * (W * 0.44 + 0.0004), 10);
    screw(model, gcx - 0.001, gcy - 0.006, s * W * 0.44, s, 0.002);
  }
  if (!o.sa) for (let i = 0; i < 4; i++) box(model, o.gripMat, 0.004, 0.0035, W * 0.75, gF - (0.012 + i * 0.012) * gk * (o.boot ? 0.6 : 1) - 0.0005, gripTop - 0.012 - i * 0.012, 0, 0.0012);
  if (o.sa) box(model, H.steelD, 0.004, 0.004, 0.002, cx0 - 0.004, cy - R * 0.1, -W / 2 - 0.001, 0.0008);
  const gm = new THREE.Vector3((gF + gB) / 2 - gl * 0.45 * gk, gripTop - gl * 0.42, 0);
  A.grip = anchor(model, 'grip', gm.x, gm.y, 0.004);
  A.support = anchor(model, 'support', gm.x + 0.012, gm.y - 0.012, -0.034);
  A.magGrip = A.support;
  A.sight = anchor(model, 'sight', cx0 - 0.004, o.adjSight ? top + 0.0072 : top + 0.0026, 0);
  A.muzzle = anchor(model, 'muzzle', bx1 + 0.002, boreY, 0);
  A.eject = anchor(cylGroup, 'eject', cx0 - 0.005, 0, 0);
  if (!A.cylGrip) A.cylGrip = A.loadPort;
  return { model, A, parts: { cyl: cylGroup, crane, gate, hammer }, revolver: true, shots: n };
}

function buildStriker() {
  const H = handgunMaterials();
  return buildAuto({ len: 0.186, slideH: 0.03, slideW: 0.0255, bore: 0.0068, frameMat: H.polymer, gripFrameMat: H.polymer, slideMat: H.nitride, sightMat: H.black,
    gripAngle: 0.38, gripFront: 0.05, gripDepth: 0.046, gripLen: 0.092, rail: true, light: true, rds: true, threaded: true, barrelExt: 0.004, frontSerr: true, dots: true,
    tritium: true, striker: true, baseMat: H.polymer, magExt: 0.006 });
}
function buildHiPower() {
  const H = handgunMaterials();
  return buildAuto({ len: 0.198, slideH: 0.03, slideW: 0.023, bore: 0.0066, frameMat: H.blued, slideMat: H.blued, panelMat: H.checkered,
    gripAngle: 0.3, gripFront: 0.045, gripDepth: 0.042, gripLen: 0.09, hammer: true, ringHammer: true, safety: true, beaver: true, slideBevel: 0.003 });
}
function build1911() {
  const H = handgunMaterials();
  return buildAuto({ len: 0.216, slideH: 0.031, slideW: 0.0235, bore: 0.0078, frameMat: H.blued, slideMat: H.blued, panelMat: H.walnut,
    gripAngle: 0.3, gripFront: 0.045, gripDepth: 0.044, gripLen: 0.094, hammer: true, safety: true, beaver: true, lanyard: true, slideBevel: 0.0018, medallion: true });
}
function buildP226() {
  const H = handgunMaterials();
  return buildAuto({ len: 0.196, slideH: 0.034, slideW: 0.0262, bore: 0.0068, frameMat: H.black, slideMat: H.nitride, panelMat: H.stipple,
    gripAngle: 0.33, gripFront: 0.05, gripDepth: 0.047, gripLen: 0.096, hammer: true, decocker: true, rail: true, dots: true, tritium: true, beaver: true, slideBevel: 0.0042, guardSerr: true });
}
function buildOpenSlide() {
  const H = handgunMaterials();
  return buildAuto({ len: 0.2, slideH: 0.03, slideW: 0.0245, bore: 0.007, frameMat: H.black, slideMat: H.blued, panelMat: H.stipple,
    gripAngle: 0.34, gripFront: 0.052, gripDepth: 0.047, gripLen: 0.096, hammer: true, openTop: true, slideSafety: true, dots: true, beaver: false, lanyard: true, guardSerr: true });
}
function buildP38() {
  const H = handgunMaterials();
  return buildAuto({ len: 0.205, slideH: 0.026, slideW: 0.022, bore: 0.0072, barrelExt: 0.018, frameMat: H.parkerized, slideMat: H.parkerized, panelMat: H.bakelite,
    gripAngle: 0.28, gripFront: 0.046, gripDepth: 0.043, gripLen: 0.088, hammer: true, openTop: true, slideSafety: true, lanyard: true });
}
function buildSnub() {
  const H = handgunMaterials();
  return buildRevolver({ shots: 5, cylR: 0.0175, cylLen: 0.038, frameW: 0.024, bore: 0.0075, barrelLen: 0.05, rodLen: 0.034, frameMat: H.stainless, gripMat: H.walnut,
    gripLen: 0.06, gripAngle: 0.32, boot: true, lug: 0.034, medalMat: H.stainlessD, leadNose: true });
}
function buildMagnum() {
  const H = handgunMaterials();
  return buildRevolver({ shots: 6, cylR: 0.021, cylLen: 0.046, frameW: 0.029, bore: 0.0085, barrelLen: 0.165, rodLen: 0.056, frameMat: H.blued, gripMat: H.checkered,
    gripLen: 0.078, gripAngle: 0.3, rib: true, lug: 0.058, adjSight: true, redRamp: true, hammerMat: H.caseHard });
}
function buildFrontier() {
  const H = handgunMaterials();
  return buildRevolver({ shots: 6, cylR: 0.0205, cylLen: 0.044, frameW: 0.027, bore: 0.0078, barrelLen: 0.12, frameMat: H.caseHard, barrelMat: H.blued, cylMat: H.blued, guardMat: H.brass,
    gripMat: H.walnut, gripLen: 0.076, gripAngle: 0.42, sa: true, hammerMat: H.caseHard, leadNose: true, medalMat: H.brass });
}
function buildSingleSix() {
  const H = handgunMaterials();
  return buildRevolver({ shots: 6, cylR: 0.0175, cylLen: 0.04, frameW: 0.024, bore: 0.0068, barrelLen: 0.14, frameMat: H.blued, gripMat: H.walnut,
    gripLen: 0.07, gripAngle: 0.42, sa: true, noFlutes: true, leadNose: true });
}

/* ------------------------------------------------------------------------------------------ */
/* Homemade open-bolt SMG: built from discrete parts so the workbench can assemble it.         */
/* ------------------------------------------------------------------------------------------ */

export const SMG_PART_ORDER = ['receiver', 'barrel', 'grip', 'stock', 'sight', 'magazine'];
export const SMG_PART_INFO = {
  receiver: { label: 'Blued-Steel Receiver', needs: [] },
  barrel: { label: 'Barrel', needs: ['receiver'] },
  grip: { label: 'Perforated Grip', needs: ['receiver'] },
  stock: { label: 'Walnut Stock', needs: ['receiver'] },
  sight: { label: 'Red-Dot Sight', needs: ['receiver'] },
  magazine: { label: 'Stick Magazine', needs: ['receiver', 'grip'] },
};
export const SMG_SCREWS = [
  { id: 's1', part: 'stock', pos: [-0.178, 0.012, 0.0195] },
  { id: 's2', part: 'stock', pos: [-0.148, -0.016, 0.0195] },
  { id: 's3', part: 'grip', pos: [-0.04, -0.028, 0.0175] },
  { id: 's4', part: 'barrel', pos: [0.141, 0.0, 0.0175] },
  { id: 's5', part: 'sight', pos: [-0.04, 0.027, 0.0135] },
];

export function makeScrew() {
  const M = gunMaterials();
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.004, 0.0026, 10), M.screw);
  head.rotation.x = Math.PI / 2;
  head.position.z = 0.0013;
  g.add(head);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.0072, 0.0011, 0.001), M.slot);
  slot.position.z = 0.0026;
  g.add(slot);
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.012, 8), M.screw);
  shank.rotation.x = Math.PI / 2;
  shank.position.z = -0.006;
  g.add(shank);
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.0008, 8), M.screw);
  thread.rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) { const t = thread.clone(); t.position.z = -0.003 - i * 0.0024; g.add(t); }
  return g;
}

/** Weld bead: a chain of small faceted lumps between two points. */
function weld(p, a, b, r = 0.0016) {
  const M = gunMaterials();
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.userData.prim = { t: 'ico', r };
  const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (r * 1.3)));
  const items = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    items.push({ geo: g, matrix: mtx(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, i * 0.7, i * 1.3, 0) });
  }
  return merged(p, M.steelD, items);
}

export function buildSMGParts() {
  const M = gunMaterials();
  const parts = {};
  const mk = (n) => { const g = new THREE.Group(); g.name = n; parts[n] = g; return g; };
  // ---- receiver: square steel tube, end cap, cocking slot, magwell collar, ejection port, welds
  const rcv = mk('receiver');
  box(rcv, M.blued, 0.26, 0.044, 0.034, 0, 0, 0, 0.0022);
  box(rcv, M.blued, 0.006, 0.04, 0.03, -0.132, 0, 0, 0.0016);
  for (const s of [-1, 1]) for (const yy of [0.012, -0.012]) screw(rcv, -0.132, yy, s * 0.015, s, 0.0018);
  box(rcv, M.blued, 0.038, 0.02, 0.03, 0.085, -0.03, 0, 0.0018);
  box(rcv, M.blued, 0.042, 0.004, 0.034, 0.085, -0.04, 0, 0.001);
  weld(rcv, [0.066, -0.022, 0.0155], [0.104, -0.022, 0.0155], 0.0012);
  weld(rcv, [0.066, -0.022, -0.0155], [0.104, -0.022, -0.0155], 0.0012);
  box(rcv, M.slot, 0.12, 0.006, 0.0016, -0.03, 0.008, 0.0171, 0);
  box(rcv, M.slot, 0.04, 0.014, 0.0016, 0.05, 0.004, 0.0171, 0);
  box(rcv, M.slot, 0.1, 0.002, 0.004, -0.04, 0.0221, 0, 0);
  // mag catch (spring-steel strip + button) and grip safety slot
  box(rcv, M.steel, 0.03, 0.006, 0.0012, 0.09, -0.024, -0.0158, 0.0003);
  rodZ(rcv, M.steelD, 0.003, 0.003, 0.074, -0.024, -0.0172, 8);
  for (const x of [-0.11, 0.11]) rodZ(rcv, M.steel, 0.0028, 0.0352, x, -0.012, 0, 8);
  for (const x of [-0.07, 0.02]) for (const s of [-1, 1]) rodZ(rcv, M.steelD, 0.0016, 0.0008, x, 0.016, s * 0.0172, 6);
  const bolt = new THREE.Group();
  bolt.name = 'bolt';
  rcv.add(bolt);
  box(bolt, M.steel, 0.06, 0.004, 0.0012, -0.06, 0.008, 0.0166, 0.0003);
  rodZ(bolt, M.steel, 0.0055, 0.016, -0.085, 0.008, 0.024, 10);
  rodZ(bolt, M.steel, 0.0035, 0.008, -0.085, 0.008, 0.0185, 8);
  knurl(bolt, M.steelD, 0.006, -0.003, 0.003, 0, 0, 2).position.set(-0.085, 0.008, 0.032);
  bolt.children[bolt.children.length - 1].rotation.set(0, -Math.PI / 2, 0);
  // ---- barrel: front block, jacket with cooling holes, barrel, muzzle nut, front post
  const brl = mk('barrel');
  box(brl, M.blued, 0.02, 0.04, 0.034, 0.14, 0, 0, 0.0022);
  weld(brl, [0.13, 0.02, 0.0165], [0.13, -0.02, 0.0165], 0.0012);
  weld(brl, [0.13, 0.02, -0.0165], [0.13, -0.02, -0.0165], 0.0012);
  tubeX(brl, M.blued, 0.014, 0.009, 0.15, 0.27, 0, 0, 10);
  const holes = [];
  const hg = new THREE.CylinderGeometry(0.0026, 0.0026, 0.03, 6);
  hg.rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) holes.push({ geo: hg, matrix: mtx(0.165 + i * 0.019, 0, 0, k * Math.PI / 2, 0, 0) });
  merged(brl, M.slot, holes);
  ringX(brl, M.steelD, 0.0148, 0.009, 0.004, 0.272, 0, 0, 10);
  barrel(brl, M.blued, 0.0085, 0.15, 0.35, 0);
  knurl(brl, M.steel, 0.0098, 0.35, 0.362, 0, 0, 3);
  rod(brl, M.slot, 0.0038, 0.3618, 0.3625, 0, 0, 8);
  box(brl, M.blued, 0.008, 0.012, 0.004, 0.34, 0.012, 0, 0.0006);
  box(brl, M.blued, 0.012, 0.004, 0.012, 0.34, 0.008, 0, 0.0006);
  // ---- grip: cut-out plate welded to a flange, trigger, guard bent from flat bar
  const grp = mk('grip');
  box(grp, M.blued, 0.052, 0.01, 0.034, -0.04, -0.027, 0, 0.0015);
  prism(grp, M.blued, [[-0.066, -0.03], [-0.016, -0.03], [-0.05, -0.138], [-0.1, -0.138]], 0.012, {
    holes: [{ circle: [-0.046, -0.055, 0.0085] }, { circle: [-0.059, -0.083, 0.0085] }, { circle: [-0.072, -0.111, 0.0085] }], bevel: 0.0014, curve: 6,
  });
  weld(grp, [-0.064, -0.032, 0.0062], [-0.018, -0.032, 0.0062], 0.0011);
  weld(grp, [-0.064, -0.032, -0.0062], [-0.018, -0.032, -0.0062], 0.0011);
  box(grp, M.steelD, 0.05, 0.003, 0.013, -0.075, -0.1395, 0, 0.0008);
  prism(grp, M.steel, [[0.001, -0.032], [0.007, -0.032], [0.006, -0.046], [0.003, -0.056], [-0.001, -0.058], [0.001, -0.046]], 0.006, { bevel: 0.0006 });
  pin(grp, M.steel, 0.004, -0.034, 0.008, 0.0012);
  box(grp, M.blued, 0.05, 0.004, 0.01, 0.012, -0.068, 0, 0.0008);
  box(grp, M.blued, 0.004, 0.046, 0.01, 0.036, -0.046, 0, 0.0008);
  box(grp, M.blued, 0.008, 0.008, 0.01, 0.034, -0.066, 0, 0.0016);
  weld(grp, [0.036, -0.023, 0.005], [0.036, -0.023, -0.005], 0.0011);
  weld(grp, [-0.012, -0.067, 0.005], [-0.012, -0.067, -0.005], 0.0011);
  // ---- stock: walnut slab with a metal tang, butt plate with screws
  const stk = mk('stock');
  prism(stk, M.walnut, [[-0.195, 0.02], [-0.44, 0.03], [-0.445, 0.03], [-0.445, -0.1], [-0.43, -0.105], [-0.32, -0.062], [-0.24, -0.032], [-0.195, -0.024]], 0.036, { bevel: 0.0032 });
  box(stk, M.blued, 0.07, 0.05, 0.038, -0.165, -0.003, 0, 0.0022);
  for (const s of [-1, 1]) box(stk, M.blued, 0.03, 0.036, 0.0022, -0.212, -0.001, s * 0.0185, 0.0005);
  rodZ(stk, M.steel, 0.0022, 0.042, -0.215, 0.006, 0, 8);
  box(stk, M.steelD, 0.006, 0.134, 0.038, -0.4495, -0.035, 0, 0.0012);
  for (const yy of [0.016, -0.086]) rodY(stk, M.screw, 0.0024, 0.0012, -0.453, yy, 0, 6).rotation.z = Math.PI / 2;
  rodZ(stk, M.steelD, 0.005, 0.003, -0.4, -0.086, -0.019, 8);
  // ---- red-dot sight: rail clamp, tube with turrets, front and rear caps, lens + dot
  const sgt = mk('sight');
  box(sgt, M.anod, 0.05, 0.01, 0.026, -0.04, 0.027, 0, 0.0016);
  for (const xx of [-0.056, -0.024]) rodZ(sgt, M.steelD, 0.0024, 0.03, xx, 0.026, 0, 6);
  box(sgt, M.anod, 0.02, 0.014, 0.02, -0.04, 0.036, 0, 0.0016);
  tubeX(sgt, M.anod, 0.0145, 0.0122, -0.078, -0.004, 0.052, 0, 12);
  tubeX(sgt, M.anod, 0.0165, 0.0122, -0.01, 0.0, 0.052, 0, 12);
  tubeX(sgt, M.anod, 0.0165, 0.0122, -0.082, -0.072, 0.052, 0, 12);
  rodY(sgt, M.anod, 0.006, 0.012, -0.04, 0.069, 0, 10);
  rodZ(sgt, M.anod, 0.006, 0.012, -0.04, 0.052, 0.018, 10);
  rodZ(sgt, M.anod, 0.0035, 0.008, -0.058, 0.052, 0.016, 8);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0135, 12), M.lens);
  lens.rotation.y = Math.PI / 2;
  lens.position.set(0.0005, 0.052, 0);
  sgt.add(lens);
  const dot = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), M.dot);
  dot.rotation.y = -Math.PI / 2;
  dot.position.set(-0.012, 0.052, 0);
  dot.renderOrder = 20;
  sgt.add(dot);
  // ---- magazine: folded body, side ribs, floor plate, follower + rounds
  const mag = mk('magazine');
  box(mag, M.blued, 0.03, 0.2, 0.022, 0, -0.1, 0, 0.0016);
  for (const s of [-1, 1]) {
    box(mag, M.blued, 0.004, 0.17, 0.0014, -0.006, -0.105, s * 0.0114, 0.0004);
    for (let i = 0; i < 5; i++) rodZ(mag, M.slot, 0.0014, 0.0008, 0.007, -0.04 - i * 0.03, s * 0.0111, 6);
  }
  box(mag, M.blued, 0.036, 0.008, 0.028, 0, -0.203, 0, 0.0016);
  box(mag, M.steel, 0.026, 0.0014, 0.02, 0, -0.1985, 0, 0.0003);
  box(mag, M.polymerG, 0.024, 0.003, 0.016, 0, -0.0015, 0, 0.0005);
  round(mag, 0.01, 0.003, -0.004, { len: 0.019, r: 0.0045, bullet: 0.009 });
  round(mag, 0.008, 0.0005, 0.004, { len: 0.019, r: 0.0045, bullet: 0.009 });
  mag.position.set(0.085, -0.04, 0);
  for (const n of SMG_PART_ORDER) parts[n].userData.home = parts[n].position.clone();
  return parts;
}

function buildSMG() {
  const parts = buildSMGParts();
  const model = new THREE.Group();
  for (const n of SMG_PART_ORDER) model.add(parts[n]);
  for (const s of SMG_SCREWS) {
    const sc = makeScrew();
    sc.position.set(...s.pos);
    sc.rotation.z = rand(0, 3);
    model.add(sc);
  }
  const A = {};
  A.magGrip = anchor(parts.magazine, 'magGrip', 0, -0.11, 0);
  A.grip = anchor(model, 'grip', -0.072, -0.075, 0);
  A.support = A.magGrip;
  A.sight = anchor(model, 'sight', -0.04, 0.052, 0);
  A.muzzle = anchor(model, 'muzzle', 0.365, 0, 0);
  A.eject = anchor(model, 'eject', 0.05, 0.006, 0.02);
  A.charge = anchor(parts.receiver, 'charge', -0.085, 0.008, 0.03);
  const bolt = parts.receiver.getObjectByName('bolt');
  return { model, A, parts: { mag: parts.magazine, bolt }, magHome: parts.magazine.position.clone() };
}

/* ------------------------------------------------------------------------------------------ */
/* Pistol-calibre carbines (9mm / 10mm)                                                        */
/* ------------------------------------------------------------------------------------------ */

/** AR-pattern upper + lower set up for a pistol magazine; returns bolt + charging handle. */
function arReceiver(model, A, upperMat, lowerMat, gripMat, { forwardAssist = false } = {}) {
  const parts = arUpper(model, upperMat, { x1: 0.125, fa: forwardAssist });
  arLower(model, lowerMat, { a: 0.032, b: 0.078, bot: -0.072, gripMat });
  // pistol-magazine block adapter inside the well
  box(model, gunMaterials().polymerG, 0.04, 0.006, 0.024, 0.055, -0.069, 0, 0.0008);
  A.grip = anchor(model, 'grip', -0.075, -0.07, 0);
  A.eject = anchor(model, 'eject', 0.03, 0.022, 0.022);
  A.charge = anchor(model, 'charge', -0.12, 0.04, 0);
  return parts;
}
/** Trigger guard + trigger for non-AR receivers. */
function trigger(p, mat, dx, y = 0) {
  const M = gunMaterials();
  prism(p, mat, [[-0.05 + dx, -0.03 + y], [0.026 + dx, -0.03 + y], [0.026 + dx, -0.066 + y], [-0.04 + dx, -0.068 + y], [-0.05 + dx, -0.062 + y]], 0.011,
    { holes: [[[-0.043 + dx, -0.034 + y], [0.021 + dx, -0.034 + y], [0.021 + dx, -0.062 + y], [-0.038 + dx, -0.064 + y]]], bevel: 0.0008 });
  prism(p, M.steel, [[-0.006 + dx, -0.03 + y], [-0.001 + dx, -0.03 + y], [-0.002 + dx, -0.042 + y], [-0.006 + dx, -0.052 + y], [-0.011 + dx, -0.055 + y], [-0.01 + dx, -0.051 + y], [-0.006 + dx, -0.042 + y]], 0.0055, { bevel: 0.0005 });
  pin(p, M.steel, -0.004 + dx, -0.026 + y, 0.026, 0.0012);
}
/** Skeleton folding brace / stock: hinge block, top strut, angled lower strut, butt pad. */
function skeletonStock(p, mat, x, len = 0.21, drop = 0.07) {
  const M = gunMaterials();
  box(p, mat, 0.03, 0.03, 0.036, x - 0.012, 0.012, 0, 0.0026);
  rodY(p, M.steelD, 0.0035, 0.034, x - 0.022, 0.012, 0.0, 8);
  box(p, M.steelD, 0.01, 0.008, 0.004, x - 0.012, 0.006, -0.0195, 0.0008);
  prism(p, mat, [[x - 0.03, 0.016], [x - len + 0.006, 0.016], [x - len + 0.004, 0.028], [x - 0.03, 0.028]], 0.02, { bevel: 0.0018 });
  for (let i = 0; i < 3; i++) box(p, M.slot, (len - 0.06) / 3 - 0.008, 0.005, 0.0012, x - 0.05 - i * (len - 0.06) / 3, 0.022, 0.0101, 0);
  const padH = 0.1 + drop * 0.4, padY = -0.016 - drop * 0.2;
  const ax = x - 0.004, ay = 0.004, bxp = x - len + 0.004, byp = padY - padH / 2 + 0.012;
  const sl = Math.hypot(ax - bxp, ay - byp) + 0.008;
  const low = box(p, mat, sl, 0.01, 0.018, (ax + bxp) / 2, (ay + byp) / 2, 0, 0.0018);
  low.rotation.z = Math.atan2(ay - byp, ax - bxp);
  prism(p, mat, [[x - len - 0.008, padY + padH / 2], [x - len + 0.008, padY + padH / 2 - 0.004], [x - len + 0.008, padY - padH / 2 + 0.004], [x - len - 0.008, padY - padH / 2]], 0.034,
    { bevel: 0.0024, holes: [[[x - len - 0.004, padY + padH * 0.3], [x - len + 0.004, padY + padH * 0.3], [x - len + 0.004, padY - padH * 0.1], [x - len - 0.004, padY - padH * 0.1]]] });
  box(p, M.rubber, 0.008, padH, 0.036, x - len - 0.011, padY, 0, 0.0018);
  serrY(p, M.slot, x - len - 0.0152, padY - padH * 0.35, 5, padH * 0.17, 0.0008, 0.0025, 0.034, 0);
  rodZ(p, M.steelD, 0.0045, 0.0028, x - len + 0.002, padY + padH * 0.38, -0.018, 8);
}
function pccResult(model, A, parts, magInfo) {
  A.magGrip = magInfo.grip;
  return { model, A, parts: { mag: magInfo.mag, ...parts }, magHome: magInfo.mag.position.clone(), magAxis: magInfo.axis };
}

function buildBanshee() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  const p = arReceiver(model, A, M.fdeAnod, M.fdeAnod, M.fde);
  mlok(model, M.fdeAnod, 0.131, 0.4, 0.025, 8);
  barrel(model, M.steelD, 0.0075, 0.4, 0.47);
  muzzleBrake(model, 0.47, 0.0105, 0.045);
  arStock(model, M.fde, -0.113);
  A.sight = ironSights(model, M.anod, -0.09, 0.38, 0.052);
  const mi = stickMag(model, M.polymer, 0.055, -0.03, 0.17, { w: 0.03, d: 0.024 });
  A.support = anchor(model, 'support', 0.28, -0.02, 0);
  A.muzzle = anchor(model, 'muzzle', 0.52, 0.012, 0);
  return pccResult(model, A, p, mi);
}

function buildMPX() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  const p = arReceiver(model, A, M.anod, M.anod, M.polymer);
  // short tapered handguard with a lower flare, slots and QD sockets
  prism(model, M.anod, [[0.128, 0.04], [0.29, 0.04], [0.305, 0.025], [0.305, -0.008], [0.29, -0.018], [0.2, -0.018], [0.15, -0.024], [0.128, -0.016]], 0.046, { bevel: 0.0022 });
  pic(model, M.anod, 0.13, 0.29, 0.044);
  for (let x = 0.15; x < 0.28; x += 0.035) for (const s of [-1, 1]) box(model, M.slot, 0.022, 0.008, 0.0016, x, 0.014, s * 0.0232, 0.0004);
  for (const s of [-1, 1]) rodZ(model, M.steelD, 0.005, 0.003, 0.14, 0.024, s * 0.024, 10);
  box(model, M.anodL, 0.03, 0.005, 0.034, 0.165, -0.022, 0, 0.0012);
  barrel(model, M.steelD, 0.0075, 0.305, 0.335);
  muzzleBrake(model, 0.335, 0.011, 0.035);
  skeletonStock(model, M.polymer, -0.113, 0.2, 0.06);
  A.sight = ironSights(model, M.anod, -0.09, 0.27, 0.052);
  const mi = stickMag(model, M.polymer, 0.055, -0.03, 0.165, { curve: 0.012, w: 0.028 });
  A.support = anchor(model, 'support', 0.22, -0.02, 0);
  A.muzzle = anchor(model, 'muzzle', 0.37, 0.012, 0);
  return pccResult(model, A, p, mi);
}

function buildRugerPC() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  // alloy receiver: rounded profile, top rail, ejection port, bolt, takedown collar
  prism(model, M.anod, [[-0.1, -0.005], [0.1, -0.005], [0.1, 0.032], [0.094, 0.037], [-0.094, 0.037], [-0.1, 0.03]], 0.032, { bevel: 0.0024 });
  pic(model, M.anod, -0.09, 0.09, 0.04);
  box(model, M.slot, 0.045, 0.016, 0.0016, 0.02, 0.02, 0.0161, 0);
  const bolt = new THREE.Group(); model.add(bolt);
  box(bolt, M.bright, 0.04, 0.012, 0.003, 0.02, 0.02, 0.0148, 0.0006);
  box(bolt, M.steelD, 0.008, 0.005, 0.0012, 0.036, 0.022, 0.0162, 0.0002);
  const charge = new THREE.Group(); model.add(charge);
  rodZ(charge, M.steel, 0.004, 0.03, 0.045, 0.016, 0.03, 8);
  knurl(charge, M.steelD, 0.007, 0.0, 0.012, 0, 0, 2).position.set(0.045, 0.016, 0.04);
  charge.children[charge.children.length - 1].rotation.set(0, -Math.PI / 2, 0);
  box(model, M.slot, 0.07, 0.005, 0.0016, 0.03, 0.016, 0.0161, 0);
  knurl(model, M.anodL, 0.019, 0.1, 0.12, 0.012, 0, 4);
  box(model, M.steelD, 0.008, 0.012, 0.006, 0.11, -0.006, 0, 0.0012);
  rodZ(model, M.steelD, 0.003, 0.036, -0.06, 0.004, 0, 8);
  // one-piece sporter stock: comb, butt, separate pistol-grip post and fore-end with sling studs
  prism(model, M.polymer, [[-0.43, 0.03], [-0.25, 0.02], [-0.1, 0.0], [-0.1, -0.03], [-0.16, -0.034], [-0.3, -0.07], [-0.43, -0.105]], 0.036, { bevel: 0.0032 });
  box(model, M.rubber, 0.012, 0.138, 0.038, -0.436, -0.036, 0, 0.003);
  serrY(model, M.slot, -0.4422, -0.09, 6, 0.022, 0.0008, 0.003, 0.034, 0);
  for (const s of [-1, 1]) box(model, M.polymerG, 0.1, 0.03, 0.0015, -0.31, -0.03, s * 0.0182, 0.0006, 0, 0, 0.2);
  prism(model, M.polymer, [[-0.045, -0.002], [-0.065, -0.12], [-0.1, -0.12], [-0.106, -0.11], [-0.09, -0.002]], 0.03, { bevel: 0.0032, curve: 2 });
  for (const s of [-1, 1]) prism(model, M.polymerG, [[-0.055, -0.02], [-0.07, -0.11], [-0.094, -0.11], [-0.082, -0.02]], 0.0012, { z: s * 0.0152, bevel: 0.0003 });
  prism(model, M.polymer, [[-0.1, -0.002], [0.33, -0.002], [0.33, -0.024], [0.11, -0.03], [0.1, -0.03], [-0.1, -0.03]], 0.04, { bevel: 0.0032 });
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) box(model, M.polymerG, 0.018, 0.012, 0.0014, 0.17 + i * 0.03, -0.014, s * 0.0202, 0.0005);
  rodY(model, M.steel, 0.0022, 0.008, 0.3, -0.032, 0, 6);
  rodY(model, M.steel, 0.0022, 0.008, -0.36, -0.087, 0, 6);
  trigger(model, M.polymer, -0.01, 0.005);
  rodZ(model, M.steel, 0.0034, 0.034, 0.012, -0.022, 0, 8);
  box(model, M.polymer, 0.036, 0.034, 0.032, 0.058, -0.045, 0, 0.0026);
  box(model, M.steelD, 0.006, 0.01, 0.034, 0.078, -0.052, 0, 0.0012);
  // fluted barrel, threaded muzzle with thread protector, fibre-optic front sight, ghost-ring rear
  barrel(model, M.blued, 0.0085, 0.1, 0.6);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    box(model, M.slot, 0.18, 0.0012, 0.0026, 0.42, 0.012 + Math.cos(a) * 0.0082, Math.sin(a) * 0.0082, 0, a, 0, 0);
  }
  knurl(model, M.blued, 0.0105, 0.585, 0.6, 0.012, 0, 3);
  prism(model, M.blued, [[0.566, 0.019], [0.584, 0.019], [0.582, 0.032], [0.57, 0.032]], 0.012, { bevel: 0.001 });
  box(model, M.steelD, 0.004, 0.013, 0.003, 0.575, 0.037, 0, 0.0004);
  rod(model, M.orange, 0.0012, 0.57, 0.58, 0.042, 0, 6);
  box(model, M.blued, 0.02, 0.012, 0.02, -0.06, 0.046, 0, 0.0016);
  for (const s of [-1, 1]) box(model, M.blued, 0.006, 0.012, 0.004, -0.06, 0.058, s * 0.007, 0.0008);
  ringX(model, M.steelD, 0.0055, 0.0022, 0.004, -0.06, 0.056, 0, 10);
  hexScrew(model, -0.06, 0.046, -0.01, -1, 0.0018);
  A.sight = anchor(model, 'sight', -0.06, 0.046, 0);
  const mi = stickMag(model, M.polymer, 0.058, -0.055, 0.13, { w: 0.026 });
  A.grip = anchor(model, 'grip', -0.072, -0.065, 0);
  A.support = anchor(model, 'support', 0.25, -0.03, 0);
  A.muzzle = anchor(model, 'muzzle', 0.6, 0.012, 0);
  A.eject = anchor(model, 'eject', 0.02, 0.02, 0.02);
  A.charge = anchor(model, 'charge', 0.045, 0.016, 0.046);
  return pccResult(model, A, { bolt, charge }, mi);
}

function buildScorpion() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  // aluminium upper with full-length rail, polymer lower with a flared magwell and hand stop
  prism(model, M.anod, [[-0.12, 0.006], [0.22, 0.006], [0.22, 0.038], [0.214, 0.042], [-0.114, 0.042], [-0.12, 0.036]], 0.034, { bevel: 0.0024 });
  pic(model, M.anod, -0.118, 0.218, 0.046);
  prism(model, M.odg, [[-0.12, 0.008], [0.22, 0.008], [0.22, -0.012], [0.2, -0.03], [0.17, -0.03], [0.16, -0.05], [0.14, -0.05], [0.12, -0.02], [0.09, -0.02], [0.088, -0.07],
    [0.084, -0.076], [0.03, -0.078], [0.03, -0.036], [-0.06, -0.036], [-0.1, -0.026], [-0.12, -0.01]], 0.044, { bevel: 0.003 });
  for (let x = -0.05; x < 0.22; x += 0.04) for (const s of [-1, 1]) box(model, M.slot, 0.026, 0.006, 0.0016, x, 0.0, s * 0.0222, 0.0004);
  for (const xx of [-0.1, 0.0, 0.2]) pin(model, M.steelD, xx, -0.004, 0.044, 0.0022);
  // ambidextrous selector + mag release paddle
  for (const s of [-1, 1]) {
    rodZ(model, M.steelD, 0.006, 0.0026, -0.055, -0.02, s * 0.0235, 10);
    box(model, M.steelD, 0.016, 0.004, 0.0024, -0.063, -0.016, s * 0.0248, 0.0006, 0, 0, 0.4);
  }
  box(model, M.odg, 0.006, 0.014, 0.034, 0.026, -0.05, 0, 0.0016, 0, 0, 0.2);
  trigger(model, M.odg, 0, 0.0);
  prism(model, M.odg, [[-0.045, -0.03], [-0.08, -0.13], [-0.112, -0.13], [-0.115, -0.12], [-0.078, -0.03]], 0.032, { bevel: 0.0036, curve: 2 });
  for (const s of [-1, 1]) prism(model, M.polymerG, [[-0.052, -0.042], [-0.08, -0.12], [-0.104, -0.12], [-0.08, -0.042]], 0.0012, { z: s * 0.0162, bevel: 0.0003 });
  box(model, M.slot, 0.04, 0.014, 0.0016, 0.03, 0.022, 0.0171, 0);
  const bolt = new THREE.Group(); model.add(bolt);
  box(bolt, M.steel, 0.036, 0.011, 0.003, 0.03, 0.022, 0.0158, 0.0006);
  const charge = new THREE.Group(); model.add(charge);
  box(charge, M.anod, 0.012, 0.012, 0.024, 0.14, 0.03, -0.026, 0.0016);
  box(charge, M.anod, 0.016, 0.014, 0.006, 0.14, 0.03, -0.038, 0.0016);
  box(model, M.slot, 0.12, 0.004, 0.0016, 0.08, 0.03, -0.0171, 0);
  barrel(model, M.steelD, 0.0075, 0.22, 0.29);
  muzzleBrake(model, 0.29, 0.011, 0.03);
  // triangular folding stock on a hinge block
  box(model, M.odg, 0.03, 0.034, 0.036, -0.13, 0.012, 0, 0.0026);
  rodY(model, M.steelD, 0.0035, 0.038, -0.142, 0.012, 0, 8);
  prism(model, M.odg, [[-0.14, 0.03], [-0.36, 0.022], [-0.37, 0.01], [-0.37, -0.085], [-0.355, -0.09], [-0.14, -0.006]], 0.03,
    { holes: [[[-0.18, 0.012], [-0.345, 0.006], [-0.345, -0.06]]], bevel: 0.003 });
  box(model, M.rubber, 0.01, 0.12, 0.034, -0.376, -0.03, 0, 0.0026);
  serrY(model, M.slot, -0.3812, -0.07, 6, 0.016, 0.0008, 0.0025, 0.032, 0);
  A.sight = ironSights(model, M.anod, -0.1, 0.2, 0.054);
  const mi = stickMag(model, M.smoke, 0.06, -0.03, 0.175, { curve: 0.018, w: 0.028, rake: -0.06, plate: M.polymer });
  A.grip = anchor(model, 'grip', -0.08, -0.075, 0);
  A.support = anchor(model, 'support', 0.13, -0.025, 0);
  A.muzzle = anchor(model, 'muzzle', 0.325, 0.012, 0);
  A.eject = anchor(model, 'eject', 0.03, 0.022, 0.022);
  A.charge = anchor(model, 'charge', 0.14, 0.03, -0.034);
  return pccResult(model, A, { bolt, charge }, mi);
}

function buildVector() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  // the off-axis receiver: a tall block that drops in front of the trigger guard
  prism(model, M.fde, [[-0.11, 0.04], [0.2, 0.04], [0.2, -0.01], [0.15, -0.1], [0.11, -0.1], [0.095, -0.06], [0.03, -0.045], [-0.06, -0.035], [-0.1, -0.03], [-0.11, -0.01]], 0.044, { bevel: 0.003 });
  pic(model, M.anod, -0.105, 0.195, 0.044);
  for (const s of [-1, 1]) {
    box(model, M.fdeAnod, 0.09, 0.012, 0.0036, 0.1, -0.03, s * 0.0235, 0.0012, 0, 0, 0.62);
    box(model, M.slot, 0.13, 0.0012, 0.0006, 0.04, 0.012, s * 0.0222, 0);
    for (const [px, py] of [[-0.09, 0.0], [0.04, 0.025], [0.17, 0.02], [0.13, -0.08]]) pin(model, M.steelD, px, py, 0.044, 0.0024);
    rodZ(model, M.steelD, 0.0058, 0.0024, -0.06, -0.018, s * 0.0232, 10);
    box(model, M.steelD, 0.014, 0.004, 0.0024, -0.067, -0.014, s * 0.0244, 0.0006, 0, 0, 0.45);
  }
  prism(model, M.fde, [[-0.05, -0.03], [0.03, -0.045], [0.03, -0.08], [0.015, -0.088], [-0.04, -0.075]], 0.012, { holes: [[[-0.035, -0.04], [0.018, -0.05], [0.018, -0.074], [-0.03, -0.066]]], bevel: 0.0014 });
  prism(model, M.steel, [[-0.01, -0.036], [-0.004, -0.038], [-0.005, -0.05], [-0.009, -0.06], [-0.014, -0.062], [-0.012, -0.05]], 0.0055, { bevel: 0.0005 });
  prism(model, M.fde, [[-0.05, -0.03], [-0.075, -0.13], [-0.107, -0.13], [-0.112, -0.12], [-0.085, -0.03]], 0.032, { bevel: 0.0036, curve: 2 });
  for (const s of [-1, 1]) prism(model, M.coyote, [[-0.058, -0.045], [-0.078, -0.12], [-0.1, -0.12], [-0.084, -0.045]], 0.0012, { z: s * 0.0162, bevel: 0.0003 });
  box(model, M.slot, 0.04, 0.012, 0.0016, 0.02, 0.016, 0.0222, 0);
  const bolt = new THREE.Group(); model.add(bolt);
  box(bolt, M.steel, 0.034, 0.01, 0.003, 0.02, 0.016, 0.0208, 0.0006);
  const charge = new THREE.Group(); model.add(charge);
  box(charge, M.anod, 0.014, 0.014, 0.022, 0.12, 0.024, -0.03, 0.0016);
  box(charge, M.anod, 0.02, 0.016, 0.005, 0.12, 0.024, -0.042, 0.0016);
  // barrel shroud with vent cuts, threaded muzzle
  rod(model, M.fde, 0.017, 0.2, 0.32, 0.012, 0, 8).rotation.x = Math.PI / 8;
  for (let x = 0.215; x < 0.31; x += 0.022) for (const a of [0, Math.PI / 4, -Math.PI / 4]) box(model, M.slot, 0.012, 0.0018, 0.008, x, 0.012 + Math.cos(a) * 0.0158, Math.sin(a) * 0.0158, 0.0004, a, 0, 0);
  barrel(model, M.steelD, 0.0075, 0.32, 0.345);
  // vertical foregrip with finger grooves on a rail clamp
  const fg = [[0, -0.09], [0.011, -0.09], [0.013, -0.084]];
  for (let i = 6; i >= 0; i--) fg.push([0.0128 + (i % 2 ? 0.0014 : 0), -0.008 - i * 0.012]);
  fg.push([0.015, 0.0], [0, 0.0]);
  const fgm = new THREE.Mesh(new THREE.LatheGeometry(fg.map(([r, y]) => new THREE.Vector2(r, y)), 8), M.polymer);
  fgm.position.set(0.235, 0, 0);
  model.add(fgm);
  box(model, M.polymer, 0.034, 0.008, 0.03, 0.235, -0.003, 0, 0.0016);
  rodZ(model, M.steelD, 0.003, 0.034, 0.235, -0.003, 0, 8);
  skeletonStock(model, M.fde, -0.11, 0.22, 0.06);
  A.sight = ironSights(model, M.anod, -0.085, 0.185, 0.052);
  const mi = stickMag(model, M.polymer, 0.13, -0.095, 0.12, { w: 0.028, d: 0.024 });
  A.grip = anchor(model, 'grip', -0.078, -0.075, 0);
  A.support = anchor(model, 'support', 0.235, -0.05, 0);
  A.muzzle = anchor(model, 'muzzle', 0.35, 0.012, 0);
  A.eject = anchor(model, 'eject', 0.02, 0.016, 0.026);
  A.charge = anchor(model, 'charge', 0.12, 0.024, -0.04);
  return pccResult(model, A, { bolt, charge }, mi);
}

function buildSub2000() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  // tubular receiver with end caps, buttstock tube, folding hinge
  rod(model, M.polymer, 0.02, -0.11, 0.09, 0.012, 0, 10);
  ringX(model, M.polymerG, 0.0212, 0.015, 0.006, -0.108, 0.012, 0, 10);
  ringX(model, M.polymerG, 0.0212, 0.015, 0.006, 0.087, 0.012, 0, 10);
  rod(model, M.steel, 0.0125, -0.37, -0.11, 0.016, 0, 10);
  box(model, M.polymer, 0.03, 0.03, 0.038, 0.09, -0.008, 0, 0.003);
  rodZ(model, M.steelD, 0.004, 0.042, 0.096, -0.016, 0, 8);
  prism(model, M.polymer, [[-0.35, 0.03], [-0.36, 0.045], [-0.4, 0.045], [-0.415, -0.095], [-0.38, -0.095], [-0.35, -0.01]], 0.036, { bevel: 0.0032 });
  box(model, M.rubber, 0.01, 0.13, 0.036, -0.418, -0.025, 0, 0.0026);
  serrY(model, M.slot, -0.4232, -0.075, 6, 0.02, 0.0008, 0.0025, 0.034, 0);
  // grip with the magazine inside it, guard + trigger, mag release
  prism(model, M.polymer, [[-0.03, -0.006], [-0.06, -0.13], [-0.105, -0.13], [-0.085, -0.006]], 0.034, { bevel: 0.0032 });
  for (const s of [-1, 1]) prism(model, M.polymerG, [[-0.042, -0.02], [-0.064, -0.12], [-0.096, -0.12], [-0.08, -0.02]], 0.0012, { z: s * 0.0172, bevel: 0.0003 });
  prism(model, M.polymer, [[-0.03, -0.006], [0.06, -0.006], [0.06, -0.028], [0.02, -0.03], [0.0, -0.06], [-0.03, -0.06]], 0.03, { holes: [[[-0.02, -0.03], [0.004, -0.03], [-0.01, -0.052], [-0.022, -0.052]]], bevel: 0.002 });
  prism(model, M.steel, [[-0.012, -0.028], [-0.007, -0.028], [-0.008, -0.04], [-0.012, -0.048], [-0.016, -0.046], [-0.012, -0.04]], 0.005, { bevel: 0.0005 });
  rodZ(model, M.steelD, 0.0035, 0.038, -0.028, -0.016, 0, 8);
  box(model, M.slot, 0.04, 0.012, 0.0016, 0.02, 0.016, 0.0201, 0);
  const bolt = new THREE.Group(); model.add(bolt);
  box(bolt, M.steel, 0.034, 0.01, 0.003, 0.02, 0.016, 0.0188, 0.0006);
  const charge = new THREE.Group(); model.add(charge);
  box(charge, M.steel, 0.01, 0.016, 0.008, -0.15, -0.002, 0, 0.0016);
  rodY(charge, M.steelD, 0.0026, 0.012, -0.15, -0.014, 0, 8);
  // hexagonal M-LOK handguard sleeve, barrel, tall folding front sight
  mlok(model, M.grey, 0.092, 0.36, 0.024, 6);
  barrel(model, M.steelD, 0.0075, 0.36, 0.43);
  knurl(model, M.steelD, 0.01, 0.43, 0.445, 0.012, 0, 3);
  prism(model, M.polymer, [[0.333, 0.04], [0.347, 0.04], [0.345, 0.082], [0.335, 0.082]], 0.02, { bevel: 0.0014 });
  for (const s of [-1, 1]) box(model, M.polymer, 0.012, 0.014, 0.003, 0.34, 0.08, s * 0.008, 0.0006);
  rodY(model, M.steelD, 0.0014, 0.012, 0.34, 0.086, 0, 6);
  rod(model, M.red, 0.0011, 0.337, 0.343, 0.091, 0, 6);
  prism(model, M.polymer, [[-0.079, 0.03], [-0.061, 0.03], [-0.062, 0.068], [-0.078, 0.068]], 0.022, { bevel: 0.0014 });
  for (const s of [-1, 1]) box(model, M.polymer, 0.006, 0.014, 0.004, -0.07, 0.07, s * 0.006, 0.0008);
  for (const s of [-1, 1]) rod(model, M.green, 0.0011, -0.073, -0.067, 0.07, s * 0.006, 6);
  A.sight = anchor(model, 'sight', -0.07, 0.077, 0);
  // pistol magazine runs straight up the raked-back grip; its baseplate closes the bottom of the grip
  const mi = stickMag(model, M.polymer, -0.0605, -0.02, 0.113, { w: 0.024, rake: -0.199 });
  A.grip = anchor(model, 'grip', -0.068, -0.07, 0);
  A.support = anchor(model, 'support', 0.22, -0.016, 0);
  A.muzzle = anchor(model, 'muzzle', 0.45, 0.012, 0);
  A.eject = anchor(model, 'eject', 0.02, 0.016, 0.022);
  A.charge = anchor(model, 'charge', -0.15, -0.002, 0);
  return pccResult(model, A, { bolt, charge }, mi);
}

function buildAPC9() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  // bronze upper with full-length rail, side slots and the non-reciprocating side handle
  prism(model, M.bronze, [[-0.12, -0.005], [0.2, -0.005], [0.2, 0.04], [0.194, 0.045], [-0.114, 0.045], [-0.12, 0.038]], 0.038, { bevel: 0.0026 });
  pic(model, M.anod, -0.115, 0.195, 0.045);
  for (let x = 0.08; x < 0.19; x += 0.035) for (const s of [-1, 1]) box(model, M.slot, 0.024, 0.009, 0.0016, x, 0.02, s * 0.0192, 0.0004);
  prism(model, M.polymer, [[-0.11, -0.004], [0.1, -0.004], [0.1, -0.02], [0.08, -0.026], [0.078, -0.07], [0.032, -0.07], [0.032, -0.034], [-0.06, -0.034], [-0.1, -0.03], [-0.11, -0.016]], 0.032, { bevel: 0.0022 });
  for (const xx of [-0.098, 0.09]) pin(model, M.steelD, xx, -0.01, 0.032, 0.0024);
  for (const s of [-1, 1]) {
    rodZ(model, M.steelD, 0.006, 0.0026, -0.06, -0.018, s * 0.0168, 10);
    box(model, M.steelD, 0.015, 0.004, 0.0024, -0.067, -0.014, s * 0.018, 0.0006, 0, 0, 0.45);
  }
  trigger(model, M.polymer, 0);
  prism(model, M.bronze, [[-0.047, -0.028], [-0.072, -0.128], [-0.104, -0.128], [-0.108, -0.12], [-0.078, -0.028]], 0.031, { bevel: 0.0032, curve: 2 });
  for (const s of [-1, 1]) prism(model, M.polymerG, [[-0.056, -0.04], [-0.078, -0.118], [-0.098, -0.118], [-0.08, -0.04]], 0.0012, { z: s * 0.0157, bevel: 0.0003 });
  box(model, M.slot, 0.04, 0.014, 0.0016, 0.02, 0.022, 0.0191, 0);
  const bolt = new THREE.Group(); model.add(bolt);
  box(bolt, M.steel, 0.036, 0.011, 0.003, 0.02, 0.022, 0.0178, 0.0006);
  const charge = new THREE.Group(); model.add(charge);
  box(charge, M.anod, 0.022, 0.008, 0.052, -0.12, 0.036, 0, 0.0016);
  prism(charge, M.anod, [[-0.132, 0.032], [-0.126, 0.032], [-0.126, 0.04], [-0.132, 0.041]], 0.056, { bevel: 0.001 });
  barrel(model, M.steelD, 0.0075, 0.2, 0.25);
  muzzleBrake(model, 0.25, 0.011, 0.035);
  // angled foregrip on a short rail
  const rg = new THREE.Group(); rg.rotation.x = Math.PI; rg.position.y = -0.006; model.add(rg);
  pic(rg, M.anod, 0.12, 0.19, 0.0, 0.02);
  prism(model, M.polymer, [[0.13, -0.014], [0.185, -0.014], [0.17, -0.034], [0.146, -0.034]], 0.026, { bevel: 0.002 });
  prism(model, M.polymer, [[0.142, -0.016], [0.168, -0.016], [0.172, -0.085], [0.144, -0.088], [0.138, -0.08]], 0.026, { bevel: 0.003 });
  serrY(model, M.polymerG, 0.1418, -0.075, 4, 0.014, 0.0016, 0.004, 0.024, 0);
  // side-folding tube stock
  box(model, M.polymer, 0.026, 0.036, 0.04, -0.125, 0.014, 0, 0.0026);
  rodY(model, M.steelD, 0.004, 0.04, -0.13, 0.014, -0.012, 8);
  rod(model, M.steel, 0.0085, -0.33, -0.13, 0.016, 0, 8);
  rod(model, M.steel, 0.0085, -0.33, -0.18, -0.03, 0, 8);
  box(model, M.steel, 0.012, 0.05, 0.012, -0.18, -0.007, 0, 0.0016, 0, 0, 0.3);
  box(model, M.polymer, 0.016, 0.11, 0.034, -0.335, -0.012, 0, 0.0026);
  box(model, M.rubber, 0.008, 0.11, 0.036, -0.347, -0.012, 0, 0.0018);
  serrY(model, M.slot, -0.3512, -0.05, 5, 0.019, 0.0008, 0.0025, 0.034, 0);
  A.sight = ironSights(model, M.anod, -0.09, 0.18, 0.053);
  const mi = stickMag(model, M.polymer, 0.055, -0.03, 0.16, { w: 0.028 });
  A.grip = anchor(model, 'grip', -0.075, -0.07, 0);
  A.support = anchor(model, 'support', 0.155, -0.06, 0);
  A.muzzle = anchor(model, 'muzzle', 0.285, 0.012, 0);
  A.eject = anchor(model, 'eject', 0.02, 0.022, 0.024);
  A.charge = anchor(model, 'charge', -0.12, 0.04, 0);
  return pccResult(model, A, { bolt, charge }, mi);
}

function buildSaintVictor() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  const p = arReceiver(model, A, M.anod, M.anod, M.coyote, { forwardAssist: true });
  mlok(model, M.fdeAnod, 0.131, 0.39, 0.026, 10);
  barrel(model, M.steelD, 0.0078, 0.39, 0.46);
  muzzleBrake(model, 0.46, 0.0115, 0.045);
  arStock(model, M.fde, -0.113);
  A.sight = ironSights(model, M.anod, -0.09, 0.37, 0.052);
  const mi = stickMag(model, M.polymer, 0.055, -0.03, 0.165, { w: 0.028 });
  A.support = anchor(model, 'support', 0.28, -0.02, 0);
  A.muzzle = anchor(model, 'muzzle', 0.505, 0.012, 0);
  return pccResult(model, A, p, mi);
}

function buildAKV() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  // stamped receiver with dimples and rivets, ribbed dust cover, front trunnion
  prism(model, M.blued, [[-0.135, -0.018], [0.125, -0.018], [0.125, 0.03], [-0.135, 0.03]], 0.032, { bevel: 0.0014 });
  for (const s of [-1, 1]) {
    for (const [px, py] of [[0.105, 0.012], [0.105, -0.008], [0.118, 0.012], [0.118, -0.008], [-0.06, 0.0], [-0.04, 0.0], [-0.115, 0.004]]) rodZ(model, M.steelD, 0.0017, 0.0008, px, py, s * 0.0164, 6);
    box(model, M.steelD, 0.016, 0.01, 0.0008, 0.06, -0.002, s * 0.0162, 0.0004);
  }
  const dc = rod(model, M.blued, 0.0165, -0.13, 0.1, 0.03, 0, 10);
  dc.scale.set(1, 1, 0.95);
  for (let x = -0.11; x < 0.09; x += 0.04) box(model, M.blued, 0.003, 0.003, 0.03, x, 0.047, 0, 0.0006);
  box(model, M.blued, 0.012, 0.014, 0.01, -0.134, 0.034, 0, 0.0014);
  box(model, M.slot, 0.06, 0.012, 0.0016, 0.03, 0.016, 0.0161, 0);
  const bolt = new THREE.Group(); model.add(bolt);
  box(bolt, M.steel, 0.05, 0.01, 0.003, 0.03, 0.016, 0.0148, 0.0006);
  const charge = new THREE.Group(); model.add(charge);
  box(charge, M.steel, 0.012, 0.006, 0.03, 0.07, 0.018, 0.026, 0.0012);
  rodZ(charge, M.steel, 0.005, 0.012, 0.07, 0.018, 0.045, 8);
  // safety lever on the right
  prism(model, M.steelD, [[-0.12, 0.012], [0.02, 0.012], [0.024, 0.004], [-0.07, 0.006], [-0.12, 0.008]], 0.0016, { z: 0.0168, bevel: 0.0003 });
  box(model, M.steelD, 0.006, 0.012, 0.003, 0.02, -0.004, 0.0172, 0.0006, 0, 0, -0.3);
  box(model, M.blued, 0.04, 0.03, 0.03, 0.14, 0.02, 0, 0.0016);
  // rear tangent sight block and leaf with slider
  box(model, M.blued, 0.06, 0.018, 0.024, 0.15, 0.04, 0, 0.0016);
  box(model, M.blued, 0.05, 0.004, 0.018, 0.15, 0.051, 0, 0.0006);
  box(model, M.steelD, 0.01, 0.006, 0.022, 0.165, 0.054, 0, 0.0008);
  box(model, M.blued, 0.006, 0.01, 0.018, 0.128, 0.058, 0, 0.0006);
  box(model, M.slot, 0.0065, 0.004, 0.003, 0.128, 0.062, 0, 0);
  A.sight = anchor(model, 'sight', 0.128, 0.064, 0);
  // plum polymer handguards with retainer and steel ferrule
  box(model, M.plum, 0.17, 0.036, 0.036, 0.25, 0.006, 0, 0.005);
  box(model, M.plum, 0.14, 0.022, 0.03, 0.245, 0.038, 0, 0.005);
  for (let x = 0.19; x < 0.31; x += 0.022) box(model, M.plum, 0.004, 0.03, 0.037, x, 0.004, 0, 0.0008);
  box(model, M.blued, 0.012, 0.04, 0.038, 0.17, 0.008, 0, 0.0016);
  rodZ(model, M.steel, 0.0026, 0.04, 0.17, 0.016, 0, 8);
  box(model, M.blued, 0.008, 0.04, 0.038, 0.337, 0.008, 0, 0.0016);
  // gas-less barrel, front sight post block with hood, slant brake
  barrel(model, M.blued, 0.0085, 0.33, 0.47);
  box(model, M.blued, 0.02, 0.026, 0.02, 0.43, 0.022, 0, 0.0016);
  prism(model, M.blued, [[0.425, 0.034], [0.435, 0.034], [0.44, 0.07], [0.42, 0.07]], 0.016, { holes: [[[0.426, 0.04], [0.434, 0.04], [0.436, 0.064], [0.424, 0.064]]], bevel: 0.0008 });
  rodY(model, M.steel, 0.0014, 0.022, 0.43, 0.051, 0, 6);
  rodY(model, M.steelD, 0.0022, 0.004, 0.43, 0.04, 0, 6);
  rodY(model, M.steel, 0.002, 0.008, 0.43, 0.004, 0, 6);
  lathe(model, M.blued, [[0, 0], [0.011, 0], [0.012, 0.004], [0.012, 0.041], [0.01, 0.045], [0, 0.045]], 0.47, 0.012, 0, 10);
  prism(model, M.slot, [[0.5, 0.018], [0.514, 0.018], [0.514, 0.0245], [0.505, 0.0245]], 0.012, { bevel: 0.0003 });
  box(model, M.slot, 0.006, 0.006, 0.0016, 0.49, 0.014, -0.0114, 0);
  // trigger guard, AK grip and stock in plum
  prism(model, M.blued, [[-0.018, -0.018], [0.06, -0.018], [0.06, -0.062], [-0.018, -0.062]], 0.01,
    { holes: [[[-0.014, -0.022], [0.056, -0.022], [0.056, -0.058], [-0.014, -0.058]]], bevel: 0.0008 });
  prism(model, M.steel, [[0.016, -0.018], [0.022, -0.018], [0.022, -0.03], [0.018, -0.044], [0.013, -0.046], [0.015, -0.03]], 0.0055, { bevel: 0.0005 });
  box(model, M.steelD, 0.014, 0.006, 0.01, 0.06, -0.022, 0, 0.0012, 0, 0, 0.5);
  prism(model, M.plum, [[-0.04, -0.016], [-0.07, -0.125], [-0.1, -0.125], [-0.1, -0.112], [-0.075, -0.016]], 0.03, { bevel: 0.0032, curve: 2 });
  for (let i = 0; i < 6; i++) { const yy = -0.035 - i * 0.014; box(model, M.plum, 0.004, 0.0034, 0.026, -0.04 + (yy + 0.016) * (0.03 / 0.109) - 0.0012, yy, 0, 0.0008, 0, 0, -0.27); }
  prism(model, M.plum, [[-0.13, 0.03], [-0.41, 0.012], [-0.42, 0.0], [-0.42, -0.105], [-0.4, -0.11], [-0.24, -0.06], [-0.13, -0.022]], 0.034, { bevel: 0.004 });
  for (const s of [-1, 1]) box(model, M.slot, 0.18, 0.003, 0.0008, -0.28, -0.024, s * 0.0168, 0.0003, 0, 0, 0.15);
  box(model, M.blued, 0.008, 0.12, 0.036, -0.425, -0.046, 0, 0.0016);
  for (const yy of [-0.01, -0.09]) rodY(model, M.screw, 0.002, 0.001, -0.4295, yy, 0, 6).rotation.z = Math.PI / 2;
  // magazine seated up inside the receiver (front lug hooked, rear caught by the paddle release)
  const mi = stickMag(model, M.polymer, 0.094, 0.002, 0.2, { curve: 0.03, w: 0.03, rake: -0.12 });
  box(mi.mag, M.polymer, 0.006, 0.006, 0.016, 0.018, -0.006, 0, 0.0012);
  // paddle magazine release behind the well, pivoting in the trigger-guard tang
  box(model, M.steelD, 0.006, 0.022, 0.012, 0.071, -0.028, 0, 0.0012, 0, 0, -0.25);
  box(model, M.steelD, 0.012, 0.004, 0.016, 0.066, -0.04, 0, 0.0012, 0, 0, -0.25);
  pin(model, M.steel, 0.074, -0.02, 0.012);
  A.grip = anchor(model, 'grip', -0.072, -0.07, 0);
  A.support = anchor(model, 'support', 0.25, -0.012, 0);
  A.muzzle = anchor(model, 'muzzle', 0.515, 0.012, 0);
  A.eject = anchor(model, 'eject', 0.03, 0.016, 0.02);
  A.charge = anchor(model, 'charge', 0.07, 0.018, 0.045);
  return pccResult(model, A, { bolt, charge }, mi);
}

function buildCX4() {
  const M = pccMaterials();
  const model = new THREE.Group();
  const A = {};
  // one sculpted polymer shell: thumbhole stock, grip, guard loop and fore-end
  prism(model, M.polymer, [
    [-0.43, 0.026], [-0.3, 0.032], [-0.15, 0.04], [0.16, 0.04], [0.19, 0.022], [0.19, -0.022], [0.06, -0.032], [0.03, -0.04],
    [0.028, -0.085], [0.0, -0.092], [-0.04, -0.088], [-0.065, -0.15], [-0.11, -0.15], [-0.1, -0.09], [-0.15, -0.075], [-0.43, -0.12],
  ], 0.042, {
    holes: [
      [[-0.035, -0.04], [0.016, -0.04], [0.016, -0.078], [-0.03, -0.078]],
      [[-0.15, -0.03], [-0.32, -0.006], [-0.33, -0.05], [-0.16, -0.06]],
    ],
    bevel: 0.005,
  });
  // shell seam, texture panels, cheek riser, sling loop, takedown button
  box(model, M.slot, 0.6, 0.0008, 0.0428, -0.12, 0.012, 0, 0);
  for (const s of [-1, 1]) {
    prism(model, M.polymerG, [[-0.055, -0.095], [-0.068, -0.14], [-0.1, -0.14], [-0.094, -0.095]], 0.0014, { z: s * 0.0212, bevel: 0.0004 });
    prism(model, M.polymerG, [[0.05, 0.02], [0.17, 0.02], [0.17, -0.016], [0.06, -0.024]], 0.0014, { z: s * 0.0212, bevel: 0.0004 });
    for (const xx of [-0.2, -0.05, 0.12]) hexScrew(model, xx, 0.026, s * 0.021, s, 0.0022);
  }
  box(model, M.polymerG, 0.12, 0.008, 0.03, -0.3, 0.033, 0, 0.003, 0, 0, 0.05);
  rodZ(model, M.steelD, 0.005, 0.044, -0.39, -0.098, 0, 8);
  box(model, M.rubber, 0.014, 0.15, 0.044, -0.436, -0.046, 0, 0.0036);
  serrY(model, M.slot, -0.4434, -0.1, 7, 0.018, 0.0008, 0.003, 0.04, 0);
  pic(model, M.anod, -0.1, 0.16, 0.044);
  prism(model, M.steel, [[-0.008, -0.04], [-0.002, -0.04], [-0.003, -0.052], [-0.007, -0.062], [-0.012, -0.064], [-0.01, -0.052]], 0.0055, { bevel: 0.0005 });
  rodZ(model, M.steelD, 0.0036, 0.046, 0.012, -0.03, 0, 8);
  box(model, M.slot, 0.04, 0.012, 0.0016, 0.03, 0.016, 0.0211, 0);
  const bolt = new THREE.Group(); model.add(bolt);
  box(bolt, M.steel, 0.034, 0.01, 0.003, 0.03, 0.016, 0.0198, 0.0006);
  const charge = new THREE.Group(); model.add(charge);
  box(charge, M.steel, 0.01, 0.01, 0.02, 0.1, 0.0, 0.028, 0.0016);
  rodZ(charge, M.steelD, 0.0055, 0.008, 0.1, 0.0, 0.04, 8);
  box(model, M.slot, 0.08, 0.004, 0.0016, 0.07, 0.0, 0.0211, 0);
  // barrel shroud with vents, short rails, muzzle
  rod(model, M.polymer, 0.017, 0.19, 0.27, 0.012, 0, 10);
  for (let x = 0.2; x < 0.26; x += 0.016) for (const s of [-1, 1]) box(model, M.slot, 0.009, 0.006, 0.0016, x, 0.012, s * 0.0166, 0.0004);
  const rg = new THREE.Group(); rg.rotation.x = Math.PI; rg.position.y = -0.008; model.add(rg);
  pic(rg, M.anod, 0.2, 0.262, 0.0, 0.016);
  barrel(model, M.steelD, 0.0075, 0.27, 0.31);
  A.sight = ironSights(model, M.anod, -0.08, 0.15, 0.052);
  // magazine inserts up through the pistol grip along its rake, baseplate flush under the grip
  const mi = stickMag(model, M.polymer, -0.0532, -0.03, 0.1255, { w: 0.024, rake: -0.28 });
  A.grip = anchor(model, 'grip', -0.078, -0.1, 0);
  A.support = anchor(model, 'support', 0.13, -0.03, 0);
  A.muzzle = anchor(model, 'muzzle', 0.31, 0.012, 0);
  A.eject = anchor(model, 'eject', 0.03, 0.016, 0.024);
  A.charge = anchor(model, 'charge', 0.1, 0.0, 0.03);
  return pccResult(model, A, { bolt, charge }, mi);
}

export const GUN_BUILDERS = {
  carbine: buildCarbine, pump: buildPump, bullpup: buildBullpup, smg: buildSMG,
  striker: buildStriker, hipower: buildHiPower, m1911: build1911, p226: buildP226, beretta: buildOpenSlide, p38: buildP38,
  snub: buildSnub, magnum: buildMagnum, frontier: buildFrontier, singlesix: buildSingleSix,
  banshee: buildBanshee, mpx: buildMPX, rugerpc: buildRugerPC, scorpion: buildScorpion, vector: buildVector,
  sub2000: buildSub2000, apc9: buildAPC9, saintvictor: buildSaintVictor, akv: buildAKV, cx4: buildCX4,
};
/** Rifles that exist only as Blender models (blender/rifles.py); this stands in if the GLB can't load. */
export const RIFLE_FALLBACK = buildAKV;
