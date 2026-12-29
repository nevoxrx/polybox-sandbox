// destruction.js - everything breakable. A prop's mesh is read once as a set of solid members (the
// boards of a crate, the panels of a fridge, the pieces of a monitor) held together by bonds. Hits,
// falls, bullets and blasts then act on the member that was struck, each material in its own way:
//   metal dents, crumples, bends, and rips open when overloaded; wood splinters and snaps across the
//   grain; glass, ceramic and stone shatter; plastic cracks into plates; upholstery tears and spills
//   its stuffing; circuit boards snap. Members whose bonds give way come off as loose props of their own.
import * as THREE from 'three';
import * as M from './meshops.js';
import { rand, clamp, GROUP, igroups } from './map.js';
import { assetDef, assetMaterial, assetSpec, addMaterials, dsMaterial, isSeeThrough, detailUV, weld } from './assets.js';
import { stamp, deal, Cables } from './marks.js';
import { cave, worn, jolt } from './softbody.js';
import { Litter, whole, knocked, rattle, struck, scatter, parting } from './shards.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _v = V(), _w = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();

/* ------------------------------------------------------------------------------------------ */
/* Material classes                                                                            */
/* ------------------------------------------------------------------------------------------ */

// dv: speed change (m/s) below which a knock does nothing; rho: relative weight per area; bond: J to part a joint
export const CLS = {
  wood: { dv: 7.2, rho: 1.2, bond: 78, phys: 'wood', cap: 'wood_raw' },
  metal: { dv: 4.6, rho: 3, bond: 340, phys: 'metal', cap: null },
  glass: { dv: 3.0, rho: 2, bond: 14, phys: 'glass', cap: 'same' },
  stone: { dv: 6.8, rho: 4, bond: 200, phys: 'concrete', cap: 'concrete' },
  ceramic: { dv: 3.4, rho: 2.6, bond: 60, phys: 'ceramic', cap: 'ceramic_raw' },
  plastic: { dv: 5.8, rho: 1, bond: 58, phys: 'plastic', cap: null },
  cloth: { dv: 40, rho: 0.6, bond: 75, phys: 'fabric', cap: 'stuffing' },
  foam: { dv: 40, rho: 0.3, bond: 40, phys: 'fabric', cap: 'stuffing' },
  card: { dv: 4.2, rho: 0.3, bond: 14, phys: 'cardboard', cap: null },
  rubber: { dv: 40, rho: 1.4, bond: 130, phys: 'rubber', cap: 'same' },
  food: { dv: 3.4, rho: 2, bond: 20, phys: 'food', cap: 'food_flesh' },
  pcb: { dv: 6.5, rho: 0.8, bond: 26, phys: 'plastic', cap: 'pcb_core' },
  lcd: { dv: 3.2, rho: 1.6, bond: 30, phys: 'glass', cap: 'glass_edge' },
  crt: { dv: 3.6, rho: 4, bond: 90, phys: 'glass', cap: 'glass_edge' },
  film: { dv: 40, rho: 0.2, bond: 24, phys: 'paper', cap: null },
};
/** Material strengths below are in their own unit: this many of them to a real joule. */
const GAIN = 2.6;
/**
 * How much of a blow stays in the thing that is hit. A rubber sole, a fist and a wooden bat give way themselves, spread the
 * blow over a hand's breadth and spring back: the thing is shoved about more than it is broken. A steel edge gives nothing away.
 */
const HARD = { shoe: 0.21, fist: 0.12, wood: 0.37 };
/** Screws, clips and thick mouldings: how much more a made appliance stands than the bare sheet it is made of. */
const GRIT = { bond: 2.1, plastic: 1.9, lcd: 1.4, crt: 2.0, pcb: 1.6, glass: 1.8, film: 1.3, wood: 1.25, ceramic: 1.1, card: 1, foam: 1.2, cloth: 1.2, food: 1, stone: 1.1 };
/** The share of a blow that a soft striker leaves behind. */
const W0 = (h) => (h.tool && h.tool !== 'blunt' ? 1 : h.foot ? HARD.shoe : HARD[h.soft] || 1);
const RULES = [
  [/^(wood|walnut|bark|hay)/, 'wood'], [/^(paint_|steel|chrome|gold|copper|brass|rust|diamond|iron|galv|od_green|olive|hazard|t_(steel|gun|dark|paint|ochre|brass)|metal|alu)/, 'metal'],
  [/^(concrete|brick|rock|soil|granite)/, 'stone'], [/^(ceramic|terra|tiles|marble)/, 'ceramic'], [/^(glass|bulb|screen|water|display|mirror)/, 'glass'],
  [/^(fabric|burlap|leather|foliage|skin|knit)/, 'cloth'], [/^stuffing/, 'foam'], [/^(cardboard|paper|cork)/, 'card'], [/^(rubber|t_rubber|w_)/, 'rubber'],
  [/^(car_(paint|red|blue|white|green|yellow|brown|black|teal|rust|orange|under|chrome|iron)|mc_(yellow|orange|green|blue|dark|steel|worn)|yd_corrug|yd_junk|liv|ac_(wing|cowl|pol|hot|zinc|floor|mil|green|tan|white|orange|camo|navy|paint|ink|radome|red))/, 'metal'], [/^(car_seat|ac_(ins|seat|carpet)|yd_(bush|cactus))/, 'cloth'], [/^(car_glass|ac_glass|ac_tint|mc_glass|car_lamp|car_tail|car_amber|mc_lamp)/, 'glass'], [/^(mc_rubber|ac_tire)/, 'rubber'], [/^yd_wood/, 'wood'],
  [/^(food|bread)/, 'food'], [/^(pcb|t_chip|chip_)/, 'pcb'], [/^film/, 'film'], [/^enamel/, 'metal'],
];
const clsCache = {};
export function classOf(key) {
  key = key.split('@')[0];
  if (clsCache[key]) return clsCache[key];
  let c = null; for (const [re, k] of RULES) if (re.test(key)) { c = k; break; }
  if (!c) { const s = assetSpec(key); c = s && s.metal > 0.5 ? 'metal' : 'plastic'; }
  return (clsCache[key] = c);
}

/** Surfaces that only ever show once something is broken open. */
export const BREAK_MATS = {
  wood_raw: { tex: 'wood_light', tint: 'f3d9a4', rough: 0.95, metal: 0, tile: 0.35 },
  stuffing: { tex: 'fabric', tint: 'fbfaf4', rough: 1, metal: 0, tile: 0.16 },
  ceramic_raw: { tex: 'concrete', tint: 'efe8da', rough: 0.95, metal: 0, tile: 0.4 },
  glass_edge: { tex: null, tint: 'a9d4c4', rough: 0.12, metal: 0, tile: 1 },
  pcb: { tex: 'plastic', tint: '1f6b3a', rough: 0.5, metal: 0.05, tile: 0.2 },
  pcb_blue: { tex: 'plastic', tint: '1d4f86', rough: 0.5, metal: 0.05, tile: 0.2 },
  pcb_core: { tex: 'plastic', tint: 'c7b27a', rough: 0.9, metal: 0, tile: 0.2 },
  chip_black: { tex: 'plastic', tint: '1a1b1e', rough: 0.55, metal: 0, tile: 0.2 },
  chip_cap: { tex: 'plastic', tint: '24306a', rough: 0.35, metal: 0.1, tile: 0.2 },
  chip_cap2: { tex: 'plastic', tint: '1f1f22', rough: 0.35, metal: 0.1, tile: 0.2 },
  chip_top: { tex: 'brushed', tint: 'd6d9dc', rough: 0.3, metal: 0.95, tile: 0.2 },
  chip_coil: { tex: 'brushed', tint: 'c8743c', rough: 0.4, metal: 0.8, tile: 0.1 },
  chip_yellow: { tex: 'plastic', tint: 'd9b334', rough: 0.4, metal: 0, tile: 0.2 },
};

/* ------------------------------------------------------------------------------------------ */
/* Small debris: instanced splinters, shards, stuffing and scraps with their own light physics  */
/* ------------------------------------------------------------------------------------------ */

const BIT_KINDS = {
  shard: { geo: () => tetra(1, 1, 0.12), mat: { color: '#d4ece8', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.55, side: THREE.DoubleSide }, g: 9.8, drag: 0.2, b: 0.28 },
  dice: { geo: () => { const g = new THREE.BoxGeometry(1, 0.8, 0.72), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + 0.3 * Math.sin(p.getY(i) * 9 + 1)), p.getY(i) * (1 + 0.25 * Math.sin(p.getZ(i) * 11)), p.getZ(i) * (1 + 0.3 * Math.sin(p.getX(i) * 7 + 2))); g.computeVertexNormals(); return g; }, mat: { color: '#e4f3ef', roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.72, flatShading: true, emissive: '#5d7772', emissiveIntensity: 0.22 }, g: 9.8, drag: 0.12, b: 0.22, max: [520, 1400] },
  chip: { geo: () => tetra(0.32, 2.6, 0.24), mat: { color: '#ffffff', roughness: 0.95 }, g: 9.8, drag: 0.9, b: 0.2 },
  fluff: { geo: () => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.45 * M.noise3(p.getX(i) * 2.4, p.getY(i) * 2.4, p.getZ(i) * 2.4, 3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k); } g.computeVertexNormals(); return g; }, mat: { color: '#fdfcf6', roughness: 1 }, g: 2.4, drag: 2.6, b: 0.05 },
  scrap: { geo: () => tetra(1, 1.1, 0.1), mat: { color: '#ffffff', roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide }, g: 9.8, drag: 0.4, b: 0.25 },
  crumb: { geo: () => new THREE.IcosahedronGeometry(1, 0), mat: { color: '#ffffff', roughness: 0.95 }, g: 9.8, drag: 0.3, b: 0.18 },
  cap: { geo: () => new THREE.CylinderGeometry(0.42, 0.42, 1.3, 9), mat: { color: '#ffffff', roughness: 0.35, metalness: 0.2 }, g: 9.8, drag: 0.3, b: 0.35 },
};
function tetra(w, h, t) {
  const p = [[-w * 0.6, -h / 2, 0], [w * 0.6, -h * 0.35, t / 2], [w * 0.1, h / 2, 0], [0, -h * 0.1, t], [0, -h * 0.1, -t]].map((a) => V(...a)), B = new M.SoupBuilder(36);
  for (const [a, b, c] of [[0, 1, 3], [1, 2, 3], [2, 0, 3], [1, 0, 4], [2, 1, 4], [0, 2, 4]]) B.tri(p[a], p[b], p[c], 1);
  const g = M.geometryOf([B.done()]); g.deleteAttribute('color'); return g;
}
class Bits {
  constructor(game) {
    this.game = game; this.k = {};
    const most = game.isMobile ? 130 : 300;
    for (const [id, d] of Object.entries(BIT_KINDS)) {
      const max = d.max ? d.max[game.isMobile ? 0 : 1] : most, mesh = new THREE.InstancedMesh(d.geo(), new THREE.MeshStandardMaterial(d.mat), max);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = id !== 'shard' && id !== 'dice'; mesh.receiveShadow = true;
      mesh.setColorAt(0, new THREE.Color('#fff')); game.scene.add(mesh);
      this.k[id] = { d, mesh, list: [], max, dirty: false };
    }
    this.ray = new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.groups = igroups(GROUP.DEBRIS, GROUP.STATIC | GROUP.PROP);
  }
  spawn(kind, p, v, size, color = null, life = 0) {
    const K = this.k[kind]; if (!K) return;
    if (K.list.length >= K.max) K.list.shift();
    K.list.push({ p: V(p.x, p.y, p.z), v: V(v.x, v.y, v.z), q: new THREE.Quaternion().set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), w: V(rand(-14, 14), rand(-14, 14), rand(-14, 14)), s: size * rand(0.55, 1.35), c: new THREE.Color(color || '#ffffff'), t: 0, life: life || rand(26, 48), rest: false, bounce: 0 });
    K.dirty = true;
  }
  burst(kind, n, p, v, spread, size, color, jitter = 0.05) { if (this.game.isMobile) n = Math.ceil(n * 0.6); for (let i = 0; i < n; i++) this.spawn(kind, _v.set(p.x + rand(-jitter, jitter), p.y + rand(-jitter, jitter), p.z + rand(-jitter, jitter)), _w.set(v.x + rand(-spread, spread), v.y + rand(-spread * 0.4, spread), v.z + rand(-spread, spread)), size, color); }
  update(dt) {
    const W = this.game.world, up = V();
    for (const K of Object.values(this.k)) {
      if (!K.list.length && !K.mesh.count) continue;
      let live = K.dirty; const L = K.list;
      for (let i = L.length - 1; i >= 0; i--) {
        const b = L[i]; b.t += dt;
        if (b.t > b.life) { L.splice(i, 1); live = true; continue; }
        if (b.t > b.life - 1) live = true;
        if (b.rest) continue;
        live = true;
        b.v.y -= K.d.g * dt; b.v.multiplyScalar(Math.max(0, 1 - K.d.drag * dt));
        const l = b.v.length() * dt;
        if (l > 1e-5) {
          this.ray.origin.x = b.p.x; this.ray.origin.y = b.p.y; this.ray.origin.z = b.p.z; const s = dt / l; this.ray.dir.x = b.v.x * s; this.ray.dir.y = b.v.y * s; this.ray.dir.z = b.v.z * s;
          const h = W.castRayAndGetNormal(this.ray, l + b.s * 0.3, true, undefined, this.groups);
          if (h) {
            const n = up.set(h.normal.x, h.normal.y, h.normal.z), d = b.v.dot(n);
            b.v.addScaledVector(n, -d * (1 + K.d.b)).multiplyScalar(0.62); b.w.multiplyScalar(0.5); b.bounce++;
            if (n.y > 0.6 && (Math.abs(d) < 0.9 || b.bounce > 6)) {
              // settle flat on whatever is below
              b.p.addScaledVector(b.v, 0); const t = h.timeOfImpact ?? h.toi; b.p.set(this.ray.origin.x + this.ray.dir.x * t, this.ray.origin.y + this.ray.dir.y * t + b.s * 0.12, this.ray.origin.z + this.ray.dir.z * t);
              b.q.setFromUnitVectors(_v.set(0, 0, 1), n).multiply(_q.setFromAxisAngle(_w.set(0, 0, 1), b.w.x)); b.rest = true; continue;
            }
          } else b.p.addScaledVector(b.v, dt);
        }
        const a = b.w.length() * dt; if (a > 1e-5) b.q.premultiply(_q.setFromAxisAngle(_v.copy(b.w).normalize(), a));
        if (b.p.y < -8) { L.splice(i, 1); }
      }
      if (!live) continue;
      K.dirty = false; K.mesh.count = L.length;
      for (let i = 0; i < L.length; i++) { const b = L[i], s = b.s * Math.min(1, b.life - b.t); K.mesh.setMatrixAt(i, _m.compose(b.p, b.q, _v.set(s, s, s))); K.mesh.setColorAt(i, b.c); }
      K.mesh.instanceMatrix.needsUpdate = true; if (K.mesh.instanceColor) K.mesh.instanceColor.needsUpdate = true;
    }
  }
  clear() { for (const K of Object.values(this.k)) { K.list.length = 0; K.mesh.count = 0; } }
  /** Everything in one box goes: x0, x1, y0, y1, z0, z1. */
  clean(b) { for (const K of Object.values(this.k)) { const n = K.list.length; K.list = K.list.filter(({ p }) => !(p.x > b[0] && p.x < b[1] && p.y > b[2] && p.y < b[3] && p.z > b[4] && p.z < b[5])); if (K.list.length !== n) K.dirty = true; } }
}

/* ------------------------------------------------------------------------------------------ */
/* Structure: members and bonds                                                                */
/* ------------------------------------------------------------------------------------------ */

let CID = 1;
function finishMember(c) {
  c.lo = [Infinity, Infinity, Infinity]; c.hi = [-Infinity, -Infinity, -Infinity]; c.area = 0; let best = 0; const by = {};
  for (const [k, s] of c.parts) { M.boundsOf(s, c.lo, c.hi); const a = M.areaOf(s); c.area += a; const cl = classOf(k); by[cl] = (by[cl] || 0) + a; if (a > best) { best = a; c.key = k; } }
  if (!c.cls) c.cls = Object.entries(by).sort((a, b) => b[1] - a[1])[0]?.[0] || 'plastic';
  c.mid = V((c.lo[0] + c.hi[0]) / 2, (c.lo[1] + c.hi[1]) / 2, (c.lo[2] + c.hi[2]) / 2);
  c.diag = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]);
  c.hull = null; c.pr = null;
  return c;
}
const frame = (c) => c.pr || (c.pr = M.principal([...c.parts.values()]));
/** Joules a member soaks up before it fails. */
function toughness(c) {
  const e = [c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]], vol = Math.max(1e-6, (e[0] + 0.004) * (e[1] + 0.004) * (e[2] + 0.004)), v3 = Math.pow(vol, 2 / 3);
  switch (c.cls) {
    case 'wood': { const f = frame(c); return Math.min(1500, 34 + 10500 * f.ax[1].e * f.ax[2].e); }
    case 'stone': return 55 + 2400 * v3; case 'ceramic': return 9 + 380 * v3; case 'glass': return 5 + 130 * v3;
    case 'plastic': return 26 + 850 * v3; case 'card': return 22; case 'pcb': return 30; case 'food': return 8 + 500 * v3;
    case 'lcd': return 90; case 'crt': return 150; case 'film': return 40; case 'cloth': return 150 + 700 * v3; case 'foam': return 90; case 'rubber': return 1e6;
    default: return 1e6;
  }
}

const ELECTRONIC = /^(boombox|keyboard|pc_tower|tv_flat|microwave|vending|parking_meter|generator|wall_clock|laptop|toaster|phone|radio|router|printer|console|speaker|amp|vcr|camera|projector|arcade|scale|drone)/;

/** A generic circuit board for electronics that have no modelled insides. */
export function boardParts(w, h, blue = false, seed = 1) {
  const out = new Map(), R = (() => { let s = seed * 9301 + 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const add = (k, g, x, y, z) => { g.translate(x, y, z); const s = M.soupOf(g); g.dispose(); if (k.startsWith('chip') || k.startsWith('pcb')) for (let i = 0; i < s.n * 3; i++) s.C[i] = 0.95; out.set(k, out.has(k) ? M.joinSoups([out.get(k), s]) : s); };
  add(blue ? 'pcb_blue' : 'pcb', new THREE.BoxGeometry(w, h, 0.0022), 0, 0, 0);
  const n = Math.max(4, Math.round(w * h * 260));
  for (let i = 0; i < n; i++) {
    const x = (R() - 0.5) * w * 0.82, y = (R() - 0.5) * h * 0.82, k = R();
    if (k < 0.42) { const r = 0.004 + R() * 0.005, H = 0.012 + R() * 0.016; add(R() < 0.6 ? 'chip_cap' : 'chip_cap2', new THREE.CylinderGeometry(r, r, H, 10).rotateX(Math.PI / 2), x, y, H / 2); add('chip_top', new THREE.CylinderGeometry(r * 0.86, r * 0.86, 0.0006, 10).rotateX(Math.PI / 2), x, y, H + 0.0002); }
    else if (k < 0.72) { const a = 0.008 + R() * 0.022; add('chip_black', new THREE.BoxGeometry(a, a * (0.5 + R() * 0.5), 0.004), x, y, 0.003); add('chip_top', new THREE.BoxGeometry(a * 1.25, a * 0.3, 0.0009), x, y, 0.0014); }
    else if (k < 0.84) add('chip_coil', new THREE.TorusGeometry(0.008, 0.0032, 6, 12), x, y, 0.005);
    else if (k < 0.93) add('chip_yellow', new THREE.BoxGeometry(0.012, 0.008, 0.009), x, y, 0.005);
    else add('chip_top', new THREE.BoxGeometry(0.02, 0.016, 0.02), x, y, 0.011);
  }
  return out;
}

const TEMPLATES = new Map();
/** Read an asset's mesh as members and bonds (once per kind). */
function template(kind, def) {
  let T = TEMPLATES.get(kind); if (T) return T;
  const pieces = new Map(), comps = [], metaP = def.meta.pieces || {};
  for (const p of def.parts) {
    const s = M.soupOf(p.geo), key = p.key + (p.piece && metaP[p.piece] && metaP[p.piece].own ? '@' + p.piece : '');
    if (p.piece) { let c = pieces.get(p.piece); if (!c) pieces.set(p.piece, c = { parts: new Map(), piece: p.piece, cls: metaP[p.piece] && metaP[p.piece].cls }); c.parts.set(key, c.parts.has(key) ? M.joinSoups([c.parts.get(key), s]) : s); continue; }
    for (const tris of M.components(s)) { const q = M.pickTris(s, tris), b = M.boundsOf(q); comps.push({ key, s: q, lo: b.lo, hi: b.hi, area: M.areaOf(q), diag: Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) }); }
  }
  const members = [...pieces.values()];
  if (comps.length) {
    const lo = def.meta.lo, hi = def.meta.hi, D = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    comps.sort((a, b) => b.area - a.area); const total = comps.reduce((s, c) => s + c.area, 0);
    const cap = 30, major = [], minor = [];
    for (const c of comps) if (major.length < cap && (!major.length || c.area > total * 0.03 || (c.diag > D * 0.34 && c.area > total * 0.008))) major.push(c); else minor.push(c);
    for (const c of major) c.kids = [];
    for (const c of minor) {
      let b = null, bd = Infinity, cx = (c.lo[0] + c.hi[0]) / 2, cy = (c.lo[1] + c.hi[1]) / 2, cz = (c.lo[2] + c.hi[2]) / 2;
      for (const m of major) {
        let d = 0, vol = 1; const cc = [cx, cy, cz];
        for (let k = 0; k < 3; k++) { const e = Math.max(m.lo[k] - cc[k], 0, cc[k] - m.hi[k]); d += e * e; vol *= m.hi[k] - m.lo[k] + 0.01; }
        d = Math.sqrt(d) + Math.min(0.04, vol * 0.05); if (d < bd) { bd = d; b = m; }
      }
      b.kids.push(c);
    }
    for (const m of major) { const by = new Map(); for (const c of [m, ...m.kids]) { if (!by.has(c.key)) by.set(c.key, []); by.get(c.key).push(c.s); } members.push({ parts: new Map([...by].map(([k, l]) => [k, l.length > 1 ? M.joinSoups(l) : l[0]])), cls: classOf(m.key) }); }
  }
  if (ELECTRONIC.test(kind) && !pieces.size) {
    // the boards sit inside the casing, not inside the box round everything with its handle and aerial
    const body = comps.length && comps[0].diag > 0.45 * Math.hypot(def.meta.hi[0] - def.meta.lo[0], def.meta.hi[1] - def.meta.lo[1], def.meta.hi[2] - def.meta.lo[2]) ? comps[0] : def.meta, lo = body.lo, hi = body.hi, e = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], th = e.indexOf(Math.min(...e)), w = e[th === 0 ? 2 : 0] * 0.62, h = e[th === 1 ? 2 : 1] * 0.55, n = Math.max(e[0], e[1], e[2]) > 0.5 ? 2 : 1;
    for (let i = 0; i < n; i++) { const P = boardParts(w / n * 0.95, h, i > 0, i + 3), r = new THREE.Matrix4(); if (th === 0) r.makeRotationY(Math.PI / 2); else if (th === 1) r.makeRotationX(-Math.PI / 2); const g = new THREE.Matrix4().makeTranslation((lo[0] + hi[0]) / 2 + (th !== 0 ? (i - (n - 1) / 2) * w / n : 0), (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2 + (th === 0 ? (i - (n - 1) / 2) * w / n : 0)).multiply(r); for (const s of P.values()) xform(s, g); members.push({ parts: P, cls: 'pcb', piece: 'board' + i, hidden: true }); }
  }
  for (const c of members) { finishMember(c); const q = metaP[c.piece]; c.glue = q && q.glue; if (q && q.ware) c.ware = q.ware; if (q && q.b && q.b.length) c.boxes = def.meta.mirror ? q.b.map((b) => [-b[0], b[1], b[2], b[3], b[4], b[5], b[6], -b[7], -b[8], b[9]]) : q.b; }
  const tw = members.reduce((s, c) => s + c.area * CLS[c.cls].rho, 0) || 1; for (const c of members) c.w = c.area * CLS[c.cls].rho / tw;
  T = { members, bonds: bondsFor(members) }; TEMPLATES.set(kind, T);
  return T;
}
function xform(s, m) { const n = new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < s.n; i++) { _v.fromArray(s.P, i * 3).applyMatrix4(m).toArray(s.P, i * 3); _v.fromArray(s.N, i * 3).applyMatrix3(n).normalize().toArray(s.N, i * 3); } }

function touching(a, b, pad = 0.012) { for (let k = 0; k < 3; k++) if (a.lo[k] - pad > b.hi[k] || b.lo[k] - pad > a.hi[k]) return null; const p = V(), e = [0, 0, 0]; for (let k = 0; k < 3; k++) { const l = Math.max(a.lo[k], b.lo[k]), h = Math.min(a.hi[k], b.hi[k]); p.setComponent(k, (l + h) / 2); e[k] = Math.max(0, h - l); } e.sort((x, y) => y - x); return { p, size: Math.sqrt(e[0] * Math.max(e[1], 0.01)) }; }
/** Do the actual surfaces come within reach of each other, not just their boxes? */
function close(a, b, pad = 0.014) {
  const [s, l] = a.diag < b.diag ? [a, b] : [b, a]; let inn = 0;
  for (const q of s.parts.values()) { const st = Math.max(1, Math.floor(q.n / 240)); for (let i = 0; i < q.n; i += st) { let ok = true; for (let k = 0; k < 3; k++) { const v = q.P[i * 3 + k]; if (v < l.lo[k] - pad || v > l.hi[k] + pad) { ok = false; break; } } if (ok && ++inn > 1) return true; } }
  return false;
}
function bondHp(a, b, size) { const g = Math.min(a.glue || CLS[a.cls].bond, b.glue || CLS[b.cls].bond); return g * clamp(Math.sqrt(size / 0.12), 0.45, 2.4); }
function bondsFor(ms, near = null) {
  const out = []; const par = ms.map((_, i) => i), find = (x) => { while (par[x] !== x) x = par[x]; return x; };
  for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) { const t = touching(ms[i], ms[j]); if (!t || !close(ms[i], ms[j])) continue; out.push({ a: ms[i], b: ms[j], hp: bondHp(ms[i], ms[j], t.size), p: t.p }); par[find(j)] = find(i); }
  // nothing starts out floating: strays are tied to their nearest neighbour
  if (!near) for (let i = 1; i < ms.length; i++) if (find(i) !== find(0)) { let b = null, bd = Infinity, bj = 0; for (let j = 0; j < ms.length; j++) if (find(j) !== find(i)) { const d = ms[i].mid.distanceTo(ms[j].mid); if (d < bd) { bd = d; b = ms[j]; bj = j; } } if (b) { out.push({ a: ms[i], b, hp: bondHp(ms[i], b, 0.05), p: ms[i].mid.clone().lerp(b.mid, 0.5) }); par[find(i)] = find(bj); } }
  return out;
}

/* ------------------------------------------------------------------------------------------ */
/* The system                                                                                  */
/* ------------------------------------------------------------------------------------------ */

/** A thing's own paint, seen from both sides once it is broken. */
const skinOf = (prop, key) => { const m = prop.custom && prop.custom[key]; return m ? m.userData.ds || m : null; };

const REACH = [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, -1, 1], [-1, -1, 1], [1, -1, -1], [-1, -1, -1], [1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1]];
export class DestructionSystem {
  constructor(game) {
    this.game = game;
    addMaterials(BREAK_MATS);
    this.bits = new Bits(game);
    this.dirty = new Set(); this.cables = new Cables(game);
    this.queue = [];
    jolt.game = game;
    this.maxFrags = game.isMobile ? 90 : 190; this.litter = new Litter(this); this.crowd = 1;
    this.sndT = 0;
    this.sheets = null;      // cloth sheets (sheets.js), set by main
  }
  /** The switch in the options counts for the sandbox maps alone: a rage room exists to be broken, and with friends everybody must see the same. */
  get on() { const g = this.game; return g.settings.destruction !== false || !!(g.map && g.map.id === 'rage') || !!(g.net && g.net.on); }

  /** The breakable structure of a prop, built on first use. */
  structure(prop) {
    if (prop.dmg) return prop.dmg;
    const def = assetDef(prop.kind); if (!def) return null;
    const T = template(prop.kind, def), map = new Map(), mass = Math.max(0.05, prop.fixedMass || prop.body.mass()), made = !prop.sect && this.gadget(prop), grit = made ? GRIT.bond * clamp(0.62 + mass * 0.02, 0.62, 1.15) : prop.sect ? 1 : 1.35;
    const members = T.members.map((c) => { const n = { ...c, id: CID++, own: false, parts: new Map(c.parts), hp: 0, m: c.w * mass, dents: [], rips: 0 }; if (c.boxes) n.boxes = c.boxes.map((b) => b.slice()); n.hp = n.full = toughness(c) * (made ? GRIT[c.cls] || 1 : c.cls === 'wood' ? 1.35 : 1); n.marks = null; map.set(c, n); return n; });
    prop.dmg = { members, bonds: T.bonds.map((b) => ({ a: map.get(b.a), b: map.get(b.b), hp: b.hp * grit, p: b.p })), off: V(), full: mass, grit, changed: false, split: false };
    return prop.dmg;
  }
  own(c) { if (c.own) return c; for (const [k, s] of c.parts) c.parts.set(k, { n: s.n, P: s.P.slice(), N: s.N.slice(), C: s.C.slice(), U: s.U.slice() }); c.own = true; return c; }

  finish(c) { finishBounds(c); }
  /** How many more triangles a thing may be cut into: beaten for ever, it would grow heavier to draw with every blow. */
  room(D) { let n = 0; for (const c of D.members) for (const s of c.parts.values()) n += s.n; n /= 3; D.first ||= n; return Math.max(0, D.first + (this.game.isMobile ? 7000 : 20000) - n) * 0.5; }
  /** Break members away from the rest as they stand, after `move` has put their mesh where it really is. */
  tearOff(prop, ms, move, h) {
    const D = this.structure(prop); for (const m of ms) { this.own(m); for (const s of [...m.parts.values(), ...(m.marks || []).map((q) => q.soup)]) for (let i = 0; i < s.n; i++) { move(_v.fromArray(s.P, i * 3), false); _v.toArray(s.P, i * 3); move(_v.fromArray(s.N, i * 3), true); _v.toArray(s.N, i * 3); } m.hull = null; m.boxes = null; m.pr = null; finishBounds(m); }
    D.bonds = D.bonds.filter((b) => ms.includes(b.a) === ms.includes(b.b)); D.last = { prop, D, h: {}, d: V(), at: ms[0].mid.clone(), n: V(0, 1, 0), wn: V(0, 1, 0), ...h }; D.changed = D.split = true; this.mark(prop);
  }

  /**
   * Machine strength: rip whole panels and parts away round a point. o: { r reach, n most pieces, push speed,
   * dir which way they go, joined: come off as one lump }. Returns the loose pieces.
   */
  rip(prop, point, o = {}) {
    if (!this.on || !prop.body.isValid() || prop.paper || prop.machine || prop.veh || prop.carBit) return []; if (prop.car) return prop.car.tear(point, o); const D = this.structure(prop); if (!D || D.members.length < 2) return [];
    prop.group.position.copy(prop.body.translation()); prop.group.quaternion.copy(prop.body.rotation()); const inv = prop.group.quaternion.clone().invert(), p = V().copy(point).sub(prop.group.position).applyQuaternion(inv).add(D.off), r = o.r || 0.8, L = [];
    for (const c of D.members) { if (!ballBox(p, r, c.lo, c.hi)) continue; let d = Infinity; for (const s of c.parts.values()) { const q = M.closest(s, p); if (q.d < d) d = q.d; } if (d < r) L.push([d, c]); }
    L.sort((a, b) => a[0] - b[0]); let ms = L.slice(0, o.n || 1).map((x) => x[1]); if (ms.length >= D.members.length) ms.pop(); if (!ms.length) return []; const set = new Set(ms); if (prop.dev && prop.dev.lid) prop.dev.lid.gone = true;
    D.bonds = D.bonds.filter((b) => (o.joined ? set.has(b.a) === set.has(b.b) : !set.has(b.a) && !set.has(b.b))); const d = o.dir ? V().copy(o.dir).normalize() : V(rand(-0.3, 0.3), 1, rand(-0.3, 0.3)).normalize(), wp = V().copy(point), E = (o.push || 0.5) * 40;
    D.last = { prop, D, h: {}, d: d.clone().applyQuaternion(inv), E, at: p, n: V(0, 1, 0), tool: o.tool || 'claw', world: wp, wdir: d, wn: d.clone().negate() }; D.changed = D.split = true; const had = new Set(this.game.map.props);
    this.sound('rip', wp, 1); this.sndT = 0; this.sound('groan', wp, 0.8); this.sparks(wp, V(0, 1, 0), 10); this.bits.burst('scrap', 8, wp, V(0, 1.4, 0), 2.2, 0.03, this.colorOf(ms[0].key), 0.3);
    this.dirty.delete(prop); prop._bondsAll = D.bonds; this.commit(prop); prop._bondsAll = null; return this.game.map.props.filter((q) => !had.has(q) && q.dmg && q.dmg.members.some((m) => set.has(m)));
  }
  /** Shears closing on something: every sheet between the blades is cut right through. dir: the way across the cut. */
  snip(prop, point, dir, r = 0.7) {
    if (!this.on || !prop.body.isValid() || prop.paper || prop.machine || prop.veh || prop.carBit) return 0; if (prop.car) return prop.car.tear(point, { r, n: 2, push: 1 }).length; const D = this.structure(prop); if (!D) return 0;
    prop.group.position.copy(prop.body.translation()); prop.group.quaternion.copy(prop.body.rotation()); const inv = prop.group.quaternion.clone().invert(), p = V().copy(point).sub(prop.group.position).applyQuaternion(inv).add(D.off), d = V().copy(dir).applyQuaternion(inv).normalize(); let n = 0;
    for (const c of D.members.slice()) {
      if (n > 4 || !ballBox(p, r, c.lo, c.hi)) continue; let near = Infinity; for (const s of c.parts.values()) near = Math.min(near, M.closest(s, p).d); if (near > r) continue; n++;
      const W = { prop, D, h: {}, d: V(0, -1, 0).applyQuaternion(inv), E: 120, at: p.clone(), n: V(0, 1, 0), tool: 'edge', world: V().copy(point), wdir: V(0, -1, 0), wn: V(0, 1, 0) }; D.last = W;
      if (c.cls === 'glass' || c.cls === 'lcd') { this.shatterMember(c, W, 7); continue; } const lo = Math.min(...[c.lo, c.hi].map((q) => 0)), span = M.spanOf([...c.parts.values()], d), at = p.dot(d); void lo; if (c.diag < 0.5 || at < span[0] + 0.12 || at > span[1] - 0.12) { for (const b of D.bonds) if ((b.a === c || b.b === c) && b.p.distanceTo(p) < r * 1.6) b.hp = 0; D.changed = D.split = true; continue; }
      this.part(c, W, d, at, 0.03);
    }
    if (n) { this.sndT = 0; this.sound('groan', V().copy(point), 1); this.sparks(V().copy(point), V(0, 1, 0), 22); for (const b of D.bonds) if (b.p.distanceTo(p) < r * 0.8) b.hp -= 260; this.dirty.delete(prop); prop._bondsAll = D.bonds; if (D.changed) this.commit(prop); prop._bondsAll = null; } return n;
  }

  /* ---------------------------------------- hits ---------------------------------------- */

  /**
   * Strike a prop. h: { point, dir (world), energy (J), tool, r } where tool is one of
   * blunt, claw, edge, bullet, impact, blast.
   */
  /** In the rage room everybody hits harder than in life: that is what it is for. */
  get rage() { return this.game.map && this.game.map.id === 'rage' ? 1 : 0; }
  hit(prop, h) {
    if (this.rage && !h.raged && h.tool !== 'blast' && !h.gentle) { h.raged = true; const big = clamp(prop.body.mass() / 28, 0, 1); if (h.mass) h.speed *= h.foot ? 1.5 + big : 1.7 + 1.5 * big; else if (h.tool === 'impact') h.energy *= 2.6; }
    if (!this.on && h.tool !== 'impact' && !(this.saidT > performance.now())) { this.saidT = performance.now() + 20000; this.game.ui.toast('Breaking things is switched off in the options', 2600); }
    if (!this.on || prop.away || !prop.body.isValid() || prop.paper) return null; if (h.tool !== 'impact' && h.tool !== 'blast') this.lastHit = prop; if (prop.hung) { prop.hung = false; const T = this.game.tools; this.game.net.act(() => T.freezeBody(prop.body, false)); } if (prop.log) return this.game.flora.hitLog(prop, h); if (prop.car) return prop.car.struck(h); if (prop.carBit) return prop.carBit.struck(h);
    if (prop.veh || prop.machine) { const n = V().copy(h.dir).negate(), W = { world: V().copy(h.point), wn: n }; this.sparks(W.world, n, 5); this.sound('metal', W.world, 0.5, 1); return null; }
    prop.group.position.copy(prop.body.translation()); prop.group.quaternion.copy(prop.body.rotation());
    const D = this.structure(prop); if (!D) return null; prop.took = (prop.took || 0) + (h.mass ? h.mass * h.speed * h.speed / 2 : h.joules ? h.joules * 0.4 : h.energy || 0); // J put into it so far
    const inv = _q.copy(prop.group.quaternion).invert();
    const p = V().copy(h.point).sub(prop.group.position).applyQuaternion(inv).add(D.off), d = V().copy(h.dir).applyQuaternion(inv).normalize();
    if (prop.dev && prop.dev.trays.length) { const E = h.mass ? this.blowEnergy(prop, h) * W0(h) : h.joules ? 2.1 * Math.pow(h.joules, 0.53) : h.energy * W0(h); for (const t of prop.dev.trays) if (t.struck && t.struck(p, V().copy(h.dir), E, V().copy(h.point), h.tool || 'blunt')) return null; }
    let c = null, at = null, n = null, best = null;
    const o = p.clone().addScaledVector(d, -0.25), one = h.member && D.members.includes(h.member) ? h.member : null; if (one && p.distanceTo(one.mid) > one.diag) p.copy(one.mid).addScaledVector(d, -one.diag * 0.4);
    if (h.joules) { h.energy = 2.1 * Math.pow(h.joules, 0.53); h.tool = 'bullet'; } // hurt grows slower than muzzle energy: a fast round spends less of it here
    if (h.tool !== 'blast' && !one) for (const m of D.members) {
      if (!rayBox(o, d, m.lo, m.hi, 0.9)) continue;
      for (const s of m.parts.values()) { const r = M.rayHit(s, o, d, 0.9, best); if (r && r !== best) { best = r; c = m; } }
    }
    if (best && best.t < 0.6) { at = o.clone().addScaledVector(d, best.t); n = best.n; }
    else {
      let bd = Infinity;
      for (const m of one ? [one] : D.members) { if (m.hidden && D.members.length > 1) continue; const q = V(clamp(p.x, m.lo[0], m.hi[0]), clamp(p.y, m.lo[1], m.hi[1]), clamp(p.z, m.lo[2], m.hi[2])), e = q.distanceTo(p); if (e < bd) { bd = e; c = m; } }
      if (!c) return null;
      bd = Infinity; for (const s of c.parts.values()) { const q = M.closest(s, p); if (q.d < bd) { bd = q.d; at = V().fromArray(s.P, q.i * 3); n = V().fromArray(s.N, q.i * 3); } }
      if (!at) return null; if (n.dot(d) > 0) n.negate();
    }
    if (h.mass) h.energy = this.blowEnergy(prop, h);
    if (h.energy > 8 && this.game.tools.weldCount) this.game.tools.shock(prop, Math.sqrt(2 * h.energy * Math.min(60, prop.body.mass())) * 0.9);
    const soft = W0(h), W = { prop, D, h, d, E: h.energy * soft, push: h.energy, soft: soft < 1, at, n, tool: h.tool || 'blunt', world: at.clone().sub(D.off).applyQuaternion(prop.group.quaternion).add(prop.group.position), wdir: V().copy(h.dir).normalize(), wn: n.clone().applyQuaternion(prop.group.quaternion) };
    D.last = W;
    if (h.gentle) { if (!whole(c)) this.nudged(c, W); if (D.changed) this.mark(prop); return c; }
    if (prop.dev && prop.dev.onHit(c.piece || null, W, c) === true) { this.mark(prop); return c; }
    if (W.tool !== 'bullet' && W.tool !== 'blast') { this.print(c, W); this.cables.jerk(prop, W.E); }
    const gave = h.foot ? this.crease(c, { ...W, E: W.push }) : 0; if (gave) W.E *= 1 - 0.62 * Math.min(1, gave); // what went into folding it is not there to smash it
    if (W.tool === 'bullet') this.pierce(c, W, o); else this.strike(c, W);
    this.follow(c, W, 0);
    if (!whole(c)) { const x = cave(this, c, W); if (x) worn(this, c, W, x, frame(c)); }
    this.shake(W, c); this.settle(W, c);
    if (D.changed) this.mark(prop);
    return c;
  }
  /** A bullet goes on through what cannot stop it, losing a share of itself in every layer. */
  pierce(c, W, o) {
    const { D, prop } = W, L = [];
    const deep = W.h.pellet ? (this.game.isMobile ? 1 : 2) : this.game.isMobile ? 4 : 6;
    if (deep > 1) for (const m of D.members) { if (m === c || !rayBox(o, W.d, m.lo, m.hi, 3)) continue; let b = null; for (const s of m.parts.values()) { const q = M.rayHit(s, o, W.d, 3, b); if (q) b = q; } if (b) L.push([m, b]); }
    const loss = (m) => { const f = m.cls === 'metal' ? clamp((m.m / Math.max(0.02, m.area)) / 22, 0.12, 1) : { wood: clamp(frame(m).ax[2].e * 6, 0.1, 0.9), stone: 0.95, ceramic: 0.35, rubber: 0.4, plastic: 0.12, cloth: 0.12, food: 0.2, crt: 0.3 }[m.cls] ?? 0.05; return f; };
    let E = W.E * (1 - loss(c)); this.strike(c, W); let n = 1;
    L.sort((a, b) => a[1].t - b[1].t);
    for (const [m, b] of L) {
      if (n >= deep || E < 9) break; n++; if (!D.members.includes(m)) continue;
      const at = o.clone().addScaledVector(W.d, b.t), W2 = { ...W, at, n: b.n, E, deep: true, world: at.clone().sub(D.off).applyQuaternion(prop.group.quaternion).add(prop.group.position), wn: b.n.clone().applyQuaternion(prop.group.quaternion) };
      E *= 1 - loss(m); if (!(prop.dev && prop.dev.onHit(m.piece || null, W2, m) === true)) this.strike(m, W2);
    }
  }
  /** A knock too light to break anything still leaves its mark: thin metal is pushed in, a corner of wood is bruised, and the whole thing shudders. */
  nudged(c, W) {
    const E = W.E; cave(this, c, W, true); if (c.cls === 'metal') { const k = clamp(Math.pow(8 / (c.m / Math.max(0.02, c.area)), 0.85), 0.03, 1.4), r = clamp(0.06 + E * 3e-4, 0.05, 0.26), depth = Math.min(r * 0.45, 0.0042 * Math.sqrt(E) * k); if (depth > 0.002 && c.dents.length < 40) { this.own(c); this.dentAt(c, W, r, depth, 0.4); c.dents.push({ p: W.at.clone(), e: 0 }); } this.sound('metal', W.world, Math.min(0.7, 0.2 + E / 500), 0.4); }
    else if (c.cls === 'wood' && E > 20 && (c.rips || 0) < 10) { c.rips = (c.rips || 0) + 1; this.own(c); this.dentAt(c, W, 0.045, Math.min(0.01, 0.002 + E * 3e-5), 0.8); }
  }
  mark(prop) { this.dirty.add(prop); }
  /**
   * What a swung tool can put into a prop. Two bodies meet: only the energy of their relative motion can
   * do damage, 1/2 mu v^2 with mu = m1 m2 / (m1 + m2), so a light thing standing free is knocked away
   * more than it is broken, while one pressed against the floor or frozen in place takes it all.
   */
  blowEnergy(prop, h) {
    const m1 = h.mass, brace = clamp(-h.dir.y * 1.5, 0, 1), m2 = prop.body.isFixed() || prop.frozen ? 1e6 : prop.body.mass() * (1 + brace * 30), mu = m1 * m2 / (m1 + m2);
    return GAIN * 0.5 * mu * h.speed * h.speed;
  }
  /** Spend a fixed amount of energy on the joints round a point: near ones take most, and a share too small to strain a joint does nothing. */
  spend(D, E, at, R, mine = null) {
    const L = []; let sum = 0; for (const b of D.bonds) { if (b.hp <= 0) continue; const own = mine && (b.a === mine || b.b === mine), q = b.p.distanceTo(at) / R; if (q > 2.2 && !own) continue; const w = (own ? 1 : 0.4) / (1 + q * q * 2.5); L.push([b, w]); sum += w; }
    if (!sum) return; L.sort((a, b) => b[1] - a[1]);
    for (const [b, w] of L) { const f = E * w / Math.max(sum, 1.4); b.max = Math.max(b.max || 0, b.hp); if (f < b.max * 0.10) continue; b.hp -= f; if (b.hp <= 0) D.changed = D.split = true; else if (b.hp < b.max * 0.55 && !b.loose) { b.loose = true; (D.slack ||= []).push(b); } }
  }

  /** Bonds near the hit take their share of it. */
  shake(W, c) {
    const D = W.D, k = (W.tool === 'bullet' ? 0.75 : W.tool === 'claw' ? 1.35 : 1), blast = W.tool === 'blast';
    if (!D.reach) { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const m of D.members) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], m.lo[i]); hi[i] = Math.max(hi[i], m.hi[i]); } D.reach = clamp(Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 0.3, 0.07, 0.4); }
    const R = blast ? 0.4 : D.reach; // on a small thing a knock stays near where it landed, just as it does on a big one
    if (!blast) { this.spend(D, W.E * k * 0.4, W.at, R, c); return; }
    for (const b of D.bonds) {
      const mine = b.a === c || b.b === c; if (!mine && !blast && b.p.distanceTo(W.at) > 0.45) continue;
      const f = (mine ? 1 : 0.45) / (1 + (b.p.distanceTo(W.at) / R) ** 2); b.hp -= W.E * k * f; if (b.hp <= 0) D.changed = D.split = true;
    }
  }

  /** What a blow has left after breaking something carries on: it tears the joints around the hole and lands on what is behind. */
  follow(c, W, depth) {
    const over = -c.hp; if (!(over > 45) || depth > 3 || W.tool === 'bullet' || W.tool === 'blast' || c.cls === 'metal' || c.cls === 'cloth') return;
    const { D } = W; this.spend(D, over * 0.45, W.at, Math.min(0.40, 0.05 + over * 3e-4));
    const o = W.at.clone().addScaledVector(W.d, 0.012); let best = null, m2 = null;
    for (const m of D.members) { if (m === c || !rayBox(o, W.d, m.lo, m.hi, 0.9)) continue; for (const s of m.parts.values()) { const q = M.rayHit(s, o, W.d, 0.9, best); if (q && q !== best && q.t > 0.02) { best = q; m2 = m; } } }
    if (!m2) return; const at = o.addScaledVector(W.d, best.t), W2 = { ...W, at, n: best.n, E: over * 0.55, deep: true, world: at.clone().sub(D.off).applyQuaternion(W.prop.group.quaternion).add(W.prop.group.position) };
    if (!(W.prop.dev && W.prop.dev.onHit(m2.piece || null, W2, m2) === true)) { this.strike(m2, W2); this.follow(m2, W2, depth + 1); }
  }
  strike(c, W) {
    if (whole(c)) { struck(this, c, W); rattle(this, W, c); return; }
    if (c.ofWare) { W.fly = clamp(Math.sqrt(2 * W.E / GAIN / Math.max(0.03, c.m)) * 0.2, 0.8, 6); W.floor = false; }
    const thin = !W.deep && W.tool !== 'blast' && W.tool !== 'bullet' && (c.cls === 'film' || c.cls === 'lcd' || c.cls === 'cloth' || c.cls === 'glass' || c.cls === 'plastic' || c.cls === 'crt'), full = W.E;
    if (thin) W = { ...W, E: W.E * 0.68 };
    const { E, tool, D } = W; const col = this.colorOf(c.key);
    switch (c.cls) {
      case 'metal': this.metal(c, W); break;
      case 'wood': {
        c.hp -= E * (tool === 'edge' ? 1.3 : 1);
        this.chips(W, col, tool === 'bullet' ? 5 : 3 + Math.min(12, E / 22));
        this.sound('wood', W.world, Math.min(1, 0.3 + E / 260));
        if (c.hp <= 0) this.snap(c, W);
        else if (tool === 'bullet') { if (c.rips++ < 14) this.hole(c, W, 0.0068); }
        else if (E > 25) { this.own(c); this.dentAt(c, W, 0.05, Math.min(0.012, 0.002 + E * 3e-5), 0.8); if (c.hp < c.full * 0.75) { this.crackAt(c, W, E, 'mk_split'); if (c.hp < c.full * 0.4) this.sound('groan', W.world, 0.25); } }
        break;
      }
      case 'glass': c.hp -= E; if (c.hp <= 0 || tool === 'bullet') this.shatterMember(c, W, tool === 'bullet' ? 8 : 11); else { this.sound('glasstap', W.world, 0.5); if (c.hp < c.full * 0.7) this.crackAt(c, W, E, 'mk_star'); } break;
      case 'stone': case 'ceramic': {
        c.hp -= E * (tool === 'bullet' ? 0.9 : 1); this.dustPuff(W, c.cls === 'stone' ? [0.66, 0.64, 0.6] : [0.9, 0.88, 0.84], 4);
        this.bits.burst('crumb', 3 + Math.min(10, E / 40), W.world, W.wn.clone().multiplyScalar(2), 1.6, 0.012, col);
        this.sound(c.cls, W.world, Math.min(1, 0.4 + E / 300)); if (c.hp <= 0) this.shatterMember(c, W, c.cls === 'stone' ? 6 : 9); else if (E > 12 && c.hp < c.full * 0.8) this.crackAt(c, W, E); if (c.hp > 0 && c.cls === 'stone' && (E > 60 || tool === 'bullet')) this.spall(c, W); break;
      }
      case 'plastic': {
        c.hp -= E * (tool === 'bullet' ? 0.75 : 1); this.sound('plastic', W.world, Math.min(1, 0.3 + E / 200));
        if (E > 40 || tool === 'bullet') this.bits.burst('scrap', 1 + Math.min(8, E / 40), W.world, W.wn.clone().multiplyScalar(1.5), 1.5, 0.010, col);
        if (tool === 'bullet') { if (c.hp <= 0) this.shatterMember(c, W, 7); else if (c.rips++ < 16) this.hole(c, W, 0.007); break; }
        if (c.hp <= 0) { this.fracture(c, W, 7); break; } if (E > 14) this.crackAt(c, W, E); if (E > 60 && !W.soft) { this.own(c); this.dentAt(c, W, 0.07, Math.min(0.012, E * 6e-5), 0.35); if (E > 170) this.gash(c, W, 0.014 + E * 6e-5, 0.04 + E * 1.4e-4, 0.01); } break;
      }
      case 'card': this.own(c); this.sound('card', W.world, Math.min(1, 0.3 + E / 200)); if (tool === 'bullet') { c.shot = (c.shot || 0) + E; if (c.rips++ < 22) this.hole(c, W, 0.008); if (c.shot > 420) { c.shot = 0; this.gash(c, W, 0.03, 0.14, 0.02); c.tears = (c.tears || 0) + 1; if (c.tears > 1 && c.diag > 0.15) { c.tears = 0; const f = frame(c); this.part(c, W, f.ax[0].v, W.at.dot(f.ax[0].v), 0.04); } } break; } this.dentAt(c, W, 0.12 + Math.min(0.12, E * 6e-4), Math.min(0.12, 0.02 + E * 5e-4), 0.7); c.hp -= E * 0.25; if (E > 90 || tool !== 'blunt') this.gash(c, W, 0.03, 0.12, 0.02); break;
      case 'cloth': this.upholstery(c, W); break;
      case 'foam': c.hp -= E; this.fluff(W, 5 + E / 25); this.sound('cloth', W.world, 0.5); if (c.hp <= 0) this.shatterMember(c, W, 4); break;
      case 'food': c.hp -= E; this.sound('splat', W.world, 0.8); this.bits.burst('crumb', 10, W.world, W.wn.clone().multiplyScalar(1.4), 1.8, 0.012, '#d8343a'); if (c.hp <= 0) this.shatterMember(c, W, 7); break;
      case 'pcb': c.hp -= E * 1.2; if (this.live(W.prop)) this.electrics(W, 4); this.sound('plastic', W.world, 0.6); this.bits.burst('cap', 3, W.world, W.wn.clone().multiplyScalar(2), 1.6, 0.008, Math.random() < 0.5 ? '#24306a' : '#1d1d20'); if (c.hp <= 0) this.snap(c, W, 0.35); else if (E > 20) this.crackAt(c, W, E); break;
      case 'lcd': c.hp -= E * (tool === 'bullet' ? 1.6 : 1); this.sound('glass', W.world, 0.55); this.bits.burst('shard', 4 + Math.min(10, E / 14), W.world, W.wn.clone().multiplyScalar(1.4), 1.0, 0.008); if (c.hp <= 0) this.shatterMember(c, W, 12); break;
      case 'crt': c.hp -= E * (tool === 'bullet' ? 2 : 1); if (c.hp <= 0) this.implode(c, W); else { this.sound('glasstap', W.world, 0.9); if (E > 30 && c.hp < c.full * 0.72) this.crackAt(c, W, E, 'mk_star'); } break;
      case 'film': c.hp -= E * (tool === 'claw' || tool === 'edge' ? 3 : W.soft ? 0.12 : 0.6); if (c.hp <= 0 || tool === 'claw') this.peel(c, W); break;
      default: this.sound('rubber', W.world, 0.5);
        if (tool === 'bullet') { // tyres and pads: pocked, then torn through
          if (c.rips++ < 14) this.hole(c, W, 0.007); this.bits.burst('scrap', 2, W.world, W.wn.clone().multiplyScalar(1.5), 1.4, 0.010, col);
          c.shot = (c.shot || 0) + E; if (c.shot > 420 + c.m * 45) { c.shot = 0; const L = frame(c).ax[0]; if (c.diag < 0.09) this.crumble(c, W); else this.part(c, W, L.v, clamp(W.at.dot(L.v), L.l + L.e * 0.15, L.h - L.e * 0.15), 0.03); }
        }
    }
    // a soft or thin skin passes most of the blow on to whatever lies right behind it
    if (thin) {
      const o = W.at.clone().addScaledVector(W.d, 0.004); let b = null, m2 = null;
      for (const m of D.members) { if (m === c || !rayBox(o, W.d, m.lo, m.hi, 0.12)) continue; for (const s of m.parts.values()) { const r = M.rayHit(s, o, W.d, 0.1, b); if (r && r !== b) { b = r; m2 = m; } } }
      if (m2) { const at = o.addScaledVector(W.d, b.t); const W2 = { ...W, at, n: b.n, E: full * 0.32, deep: true, world: at.clone().sub(D.off).applyQuaternion(W.prop.group.quaternion).add(W.prop.group.position) }; if (!(W.prop.dev && W.prop.dev.onHit(m2.piece || null, W2, m2) === true)) this.strike(m2, W2); }
    }
  }

  /* ---------------------------------------- metal ----------------------------------------- */

  /** kg of metal behind each square metre of surface: thin sheet gives, castings barely mark. */
  metal(c, W) {
    const { tool, D } = W, E = W.E * (W.soft && !W.h.foot ? 1.7 : 1), heavy = c.m / Math.max(0.02, c.area), k = clamp(Math.pow(8 / heavy, 0.85), 0.03, 1.4);
    const col = this.colorOf(c.key); this.sound('metal', W.world, Math.min(1, 0.35 + E / 300), clamp(heavy / 30, 0.1, 1));
    // a steel edge glancing off something solid strikes sparks; thin sheet and wood or rubber do not
    if (tool === 'bullet' ? !this.gadget(W.prop) : tool !== 'blast' && heavy > 14 && E > 90 && !this.gadget(W.prop)) this.sparks(W.world, W.wn, tool === 'bullet' ? 5 : Math.min(8, E / 60));
    if (tool === 'bullet') { if (k > 0.45 && c.rips < 26) { c.rips++; this.hole(c, W, 0.0075); } else if (c.dents.length < 40) { this.own(c); this.dentAt(c, W, 0.024, 0.004, 0.4); }
      // riddled sheet has less and less left holding it: it rips open, then comes apart
      c.shot = (c.shot || 0) + E; const lim = 380 / k; if (c.shot < lim) return; const f = frame(c), L = f.ax[0];
      if (!c.tornBy) { c.tornBy = 1; c.shot = lim * 0.45; this.gash(c, W, 0.022, Math.min(0.13, c.diag * 0.3), 0.02); this.sound('rip', W.world, 0.8); return; }
      c.tornBy = 0; c.shot = 0; this.bits.burst('scrap', 6, W.world, W.wn.clone().multiplyScalar(2), 2, 0.016, col);
      if (L.e > 0.12) this.part(c, W, L.v, clamp(W.at.dot(L.v), L.l + L.e * 0.15, L.h - L.e * 0.15), 0.05); else if (c.diag < 0.09) this.crumble(c, W); return; }
    const f = frame(c), L = f.ax[0].e, T = Math.max(f.ax[1].e, 0.012);
    // long and slender: it folds at the hit
    if (L / T > 4.2 && L > 0.35) {
      const along = f.ax[0].v, lat = W.d.clone().addScaledVector(along, -W.d.dot(along)), side = lat.length(); lat.normalize();
      const s0 = W.at.dot(along), rel = clamp((s0 - f.ax[0].l) / L, 0, 1), lever = Math.min(rel, 1 - rel) * 2, perM = c.m / L;
      const ang = clamp(E * side * (0.35 + lever) / (120 + perM * perM * 9 + perM * 42), 0, 0.85);
      if (ang > 0.02 && lever > 0.1) { this.fold(c, W, along, lat, s0, ang, T); c.fold = (c.fold || 0) + ang; c.foldAt = s0; if (c.fold > 1.75 && L > 0.3) { c.fold = 0; this.part(c, W, along, s0, T * 0.6); } D.changed = true; return; }
    }
    const r = clamp(0.07 + E * 3.2e-4, 0.05, 0.34) * (tool === 'impact' ? 1.35 : 1), depth = Math.min(r * 0.62, 0.0052 * Math.sqrt(E) * k, 0.6 * this.thickness(c, W));
    if (depth < 0.0015) return;
    this.own(c); this.dentAt(c, W, r, depth, 0.42);
    if (tool === 'impact' && (W.prop.debris || W.prop.sect)) return; // sheet that tumbles about gets a dent, no more
    // panels fixed around the same spot are driven in with it
    for (const o of D.members) if (o !== c && !o.hidden && (o.cls === 'metal' || o.cls === 'plastic') && ballBox(W.at, r, o.lo, o.hi)) { this.own(o); this.dentAt(o, W, r, depth, 0.42, false); }
    let sum = E * k; for (const q of c.dents) if (q.p.distanceTo(W.at) < r * 0.9) sum += q.e * 0.6;
    c.dents.push({ p: W.at.clone(), e: E * k }); if (c.dents.length > 40) c.dents.shift();
    const lim = tool === 'claw' ? 95 : tool === 'edge' ? 160 : 330;
    if (sum > lim && k > 0.2) {
      const q = clamp(sum / lim, 1, 2.6); this.gash(c, W, 0.018 * q, 0.06 * q * (tool === 'claw' ? 1.8 : 1), depth * 0.5 + 0.02); c.rips++;
      this.bits.burst('scrap', 5, W.world, W.wn.clone().multiplyScalar(2), 2, 0.016, col); this.sound('rip', W.world, 0.8);
      // torn often enough, a panel comes apart
      if (c.rips > 3 && sum > lim * 2 && L > 0.4) { c.rips = 0; this.part(c, W, f.ax[0].v, W.at.dot(f.ax[0].v), 0.05); }
    }
  }
  thickness(c, W) { let t = 0; for (const s of c.parts.values()) { const r = M.rayHit(s, _w.copy(W.at).addScaledVector(W.d, 0.004), W.d, 3); if (r && (!t || r.t < t)) t = r.t; } return t || 0.4; }

  dentAt(c, W, r, depth, crumple, relit = true) {
    // the layers of a laptop's lid lie on each other: a dent goes through all of them alike, or the case would come out through the screen
    const L = W.prop && W.prop.dev && W.prop.dev.lid, sheet = !!(L && !L.gone && L.set.has((c.piece || '').replace(/\*+$/, ''))); if (sheet && !W.along) { depth = Math.min(depth, 0.016); crumple = Math.min(crumple, 0.12); const W2 = { ...W, along: true }; for (const m of W.D.members) if (m !== c && L.set.has((m.piece || '').replace(/\*+$/, ''))) { this.own(m); this.dentAt(m, W2, r, depth, crumple, relit); } }
    const seed = c.id * 7 + c.dents.length, lim = Math.min(this.game.isMobile ? 1500 : 3200, this.room(W.D)); let any = false;
    for (const [k, s] of c.parts) {
      if (k.startsWith('stuffing')) continue;
      const o = M.refine(s, r * 0.3, M.nearPoint(W.at, r * 1.05), s.n / 3 + lim); if (M.dent(o, W.at, W.d, r, depth, crumple, sheet ? 7 : seed, sheet)) { M.relight(o, W.at, r); any = true; } c.parts.set(k, o);
    }
    if (any) { if (c.marks) for (const q of c.marks) if (M.dent(q.soup, W.at, W.d, r, depth, crumple, sheet ? 7 : seed, sheet)) M.relight(q.soup, W.at, r); c.hull = null; c.shape = (c.shape || 0) + depth; W.D.changed = true; finishBounds(c); }
    void relit;
  }
  fold(c, W, along, lat, s0, ang, T) {
    this.own(c); const piv = new THREE.Vector3().crossVectors(along, lat).normalize(), f = frame(c), p0 = f.c.clone(); p0.addScaledVector(along, s0 - p0.dot(along));
    const w = clamp(T * 1.1, 0.02, 0.16), seed = c.id + (c.fold || 0) * 10;
    // everything fixed to a long member bends along with it
    const group = [c, ...W.D.members.filter((o) => o !== c && W.D.bonds.some((b) => b.hp > 0 && ((b.a === c && b.b === o) || (b.b === c && b.a === o))) && o.diag < c.diag * 0.6)];
    for (const m of group) { this.own(m); for (const [k, s] of m.parts) { const o = M.refine(s, w * 0.42, M.nearPlane(along, s0, w), s.n / 3 + (this.game.isMobile ? 1400 : 3000)); if (m === c) { M.dent(o, W.at, W.d, T * 1.15, T * Math.min(0.42, ang * 0.7), 0.5, seed); } M.bend(o, along, piv, p0, -ang, w); M.relight(o, p0, Math.max(T * 2, w * 2)); m.parts.set(k, o); } if (m.marks) for (const q of m.marks) M.bend(q.soup, along, piv, p0, -ang, w); m.pr = null; m.hull = null; m.boxes = null; m.bent = true; finishBounds(m); }
    for (const b of W.D.bonds) if (group.includes(b.a) || group.includes(b.b)) { const t = b.p.dot(along) - s0; if (Math.abs(t) > w) b.p.sub(p0).applyAxisAngle(piv, -ang / 2 * Math.sign(t)).add(p0); }
    this.sound('groan', W.world, Math.min(1, ang * 1.6));
  }
  /**
   * A shoe comes down on something flat that is propped up (a screen or a laptop leaning on a wall, a panel across two
   * boxes): with only air behind it the whole thing folds along a line through the shoe, layers, keys, screen and all.
   */
  crease(c, W) {
    const { D, prop, E } = W; if (E < 70 || !D.members.includes(c)) return 0; const lid = prop.dev && prop.dev.lid && !prop.dev.lid.gone && !prop.dev.lid.shut ? prop.dev.lid : null, bare = (m) => (m.piece || '').replace(/\*+$/, '');
    const set = D.members.filter((m) => !lid || lid.set.has(bare(m)) === lid.set.has(bare(c))); if (!set.length || set.length > 60) return 0; let soft = 0, all = 0, mass = 0; for (const m of set) { all += m.area; mass += m.m; if (/^(metal|plastic|lcd|film|pcb|card|rubber|cloth)$/.test(m.cls)) soft += m.area; } if (soft < all * 0.75) return 0;
    const soups = []; for (const m of set) for (const s of m.parts.values()) soups.push(s); const f = M.principal(soups), [A, B, N] = f.ax; if (A.e < 0.16 || N.e > B.e * 0.34 || N.e > 0.14) return 0; const side = Math.abs(W.d.dot(N.v)); if (side < 0.3) return 0;
    // is there room to give? feel behind the thing, past its own thickness
    const g = this.game, R = g.RAPIER, o = W.world, d = W.wdir, hit = g.world.castRay(new R.Ray(o, d), N.e / side + 0.03, true, undefined, ((GROUP.PROP & 0xffff) << 16) | GROUP.STATIC | GROUP.PROP, null, prop.body); if (hit) return 0;
    const up = V(0, 1, 0).applyQuaternion(_q.copy(prop.group.quaternion).invert()), ua = Math.abs(up.dot(A.v)), ub = Math.abs(up.dot(B.v)), L = Math.max(ua, ub) < 0.3 ? A : ub > ua ? B : A, along = L.v.clone(), s0 = clamp(W.at.dot(along), L.l + L.e * 0.22, L.h - L.e * 0.22), rel = (s0 - L.l) / L.e, lever = Math.min(rel, 1 - rel) * 2;
    const ang = Math.min(clamp((E - 55) * side * (0.45 + lever) / (240 + mass * 60 + mass * mass * 6), 0, 1.15), 1.9 - (c.creased || 0)); if (ang < 0.05) return 0;
    const lat = W.d.clone().addScaledVector(along, -W.d.dot(along)).normalize(), piv = new THREE.Vector3().crossVectors(along, lat).normalize(), p0 = f.c.clone(); p0.addScaledVector(along, s0 - p0.dot(along)); const w = clamp(N.e * 1.3, 0.018, 0.09), in_ = new Set(set);
    for (const m of set) { this.own(m); m.creased = (m.creased || 0) + ang; for (const [k, s] of m.parts) { const q = M.refine(s, w * 0.5, M.nearPlane(along, s0, w), s.n / 3 + (g.isMobile ? 700 : 1600)); M.bend(q, along, piv, p0, -ang, w); M.relight(q, p0, L.e); m.parts.set(k, q); } if (m.marks) for (const q of m.marks) M.bend(q.soup, along, piv, p0, -ang, w); m.pr = null; m.hull = null; m.boxes = null; m.bent = true; m.shape = (m.shape || 0) + 0.02; finishBounds(m); }
    for (const b of D.bonds) if (in_.has(b.a) && in_.has(b.b)) { const t = b.p.dot(along) - s0; if (Math.abs(t) > w) b.p.sub(p0).applyAxisAngle(piv, -ang / 2 * Math.sign(t)).add(p0); if (Math.abs(t) < w * 1.6) { b.max = Math.max(b.max || 0, b.hp); b.hp -= E * 0.25 * ang; if (b.hp <= 0) D.split = true; } }
    // glass does not bend: the panel cracks right across, and keys jump out along the fold
    if (ang > 0.12) for (const m of set) if (m.cls === 'lcd' && m !== c && prop.dev) prop.dev.onHit(m.piece || null, { ...W, at: W.at.clone(), E: E * 0.5, deep: true }, m);
    this.bits.burst('scrap', 4 + Math.round(ang * 10), W.world, W.wn.clone().multiplyScalar(1.5), 1.5, 0.010, this.colorOf(c.key), 0.09); this.sndT = 0; this.sound('plastic', W.world, Math.min(1, 0.5 + ang)); this.sound('groan', W.world, Math.min(1, ang)); D.changed = true; return ang;
  }
  /** Overworked metal parts along a ragged line. */
  part(c, W, along, s0, amp) {
    const cell = 26, f = (x, y, z) => x * along.x + y * along.y + z * along.z - s0 - amp * M.noise3(x * cell + 3, y * cell, z * cell, c.id);
    const src = new Map(); for (const [k, s] of c.parts) src.set(k, M.refine(s, Math.max(0.012, amp * 0.5), M.nearPlane(along, s0, amp * 1.2), s.n / 3 + 1600));
    const [a, b] = M.cut(src, f, along, {}); this.replace(c, [a, b], W); this.sound('rip', W.world, 1); if (!this.gadget(W.prop)) this.sparks(W.world, W.wn, 6);
  }
  hole(c, W, r) {
    this.own(c); const push = W.d.clone().multiplyScalar(r * 1.1);
    for (const [k, s] of c.parts) { const o = M.refine(s, r * 0.75, M.nearPoint(W.at, r * 1.7), s.n / 3 + 420, 8), t = M.tear(o, W.at, W.n, _w.set(0.3, 1, 0.2), r, r, push, c.rips + 1, 0.9); M.relight(t.soup, W.at, r * 3); c.parts.set(k, t.soup); }
    W.D.changed = true;
  }
  /** Rip the skin open: a ragged slit with its edges peeled back. */
  gash(c, W, r, len, curl) {
    this.own(c); const along = W.h.sweep ? V().copy(W.h.sweep).applyQuaternion(_q.copy(W.prop.group.quaternion).invert()) : V(rand(-1, 1), rand(-1, 1), rand(-1, 1)); let lost = 0;
    const push = W.d.clone().multiplyScalar(W.tool === 'claw' ? -curl * 1.4 : curl); if (c.cls === 'cloth') push.copy(W.n).multiplyScalar(curl);
    for (const [k, s] of c.parts) { if (k.startsWith('stuffing')) continue; const o = M.refine(s, Math.max(0.006, r * 0.5), M.nearPoint(W.at, len * 1.25), s.n / 3 + (this.game.isMobile ? 1200 : 2600)), t = M.tear(o, W.at, W.n, along, r, len, push, c.id + c.rips * 3, 1); lost += t.lost; M.relight(t.soup, W.at, len * 1.4); c.parts.set(k, t.soup); }
    W.D.changed = true; c.hull = null; return { lost, along };
  }

  /* ---------------------------------------- wood, glass, stone ------------------------------ */

  /** Break a member across its grain: a jagged fracture with fibres torn out of both ends. */
  snap(c, W, jag = 1) {
    const f = frame(c), L = f.ax[0], B = f.ax[1], T = f.ax[2]; const cap = CLS[c.cls].cap === 'same' ? c.key : CLS[c.cls].cap;
    this.sound(c.cls === 'wood' ? 'snap' : 'plastic', W.world, 1); this.chips(W, this.colorOf(c.key), 10);
    if (L.e < 0.1) { this.crumble(c, W); return; }
    let along = L.v, s0 = clamp(W.at.dot(along), L.l + L.e * 0.16, L.h - L.e * 0.16), wide = B.e, amp = clamp(wide * 0.75, 0.012, 0.13) * jag;
    const chunky = L.e / Math.max(B.e, 0.001) < 1.35 && T.e > B.e * 0.4 && c.cls === 'wood';
    // a thick block splits along its grain instead of across it
    if (chunky) { along = B.v; s0 = clamp(W.at.dot(along), B.l + B.e * 0.3, B.h - B.e * 0.3); amp = B.e * 0.07; wide = L.e; }
    const cu = 3.2 / Math.max(0.02, wide * 0.55), seed = c.id, ax = along, tr = M.nearPlane(ax, s0, amp * 1.1);
    const jagged = (x, y, z) => { const u = x * cu + 11, v = y * cu, w = z * cu, g = x * ax.x + y * ax.y + z * ax.z, kx = u - g * ax.x * cu, ky = v - g * ax.y * cu, kz = w - g * ax.z * cu; const a = M.noise3(kx * 1.1, ky * 1.1, kz * 1.1, seed), b = M.noise3(kx * 3.7, ky * 3.7, kz * 3.7, seed + 1); return g - s0 - amp * (a * 0.55 + Math.sign(b) * Math.pow(Math.abs(b), 0.6) * 0.5); };
    const src = new Map(); for (const [k, s] of c.parts) src.set(k, M.refine(s, Math.max(0.006, wide * 0.14), tr, s.n / 3 + (this.game.isMobile ? 700 : 1500), 7));
    const spike = c.cls === 'wood' ? { count: Math.min(22, 7 + Math.round(wide * 60)), len: clamp(amp * 1.5, 0.02, 0.17), w: clamp(T.e * 0.12, 0.0015, 0.006) } : null;
    const [a, b] = M.cut(src, jagged, ax, { capKey: cap, shade: 0.95, tile: 0.35, spike });
    this.replace(c, [a, b], W);
  }
  shatterMember(c, W, n) {
    const f = frame(c), cap = CLS[c.cls].cap === 'same' ? c.key : CLS[c.cls].cap, glass = c.cls === 'glass' || c.cls === 'lcd', L = f.ax[0].e;
    if (glass) { this.sound('glass', W.world, clamp(0.4 + L, 0.4, 1)); this.bits.burst('shard', Math.round(clamp(L * 40, 8, 34)), W.world, W.wdir.clone().multiplyScalar(1.2), 1.7, clamp(L * 0.02, 0.006, 0.018), null, Math.min(0.2, L * 0.2)); }
    else if (c.cls === 'ceramic') { this.sound('glass', W.world, 0.6); this.bits.burst('crumb', 14, W.world, W.wn.clone().multiplyScalar(1.6), 1.8, 0.011, this.colorOf(c.key)); }
    else if (c.cls === 'stone') { this.sound('crumble', W.world, 1); this.dustPuff(W, [0.62, 0.6, 0.56], 14); this.bits.burst('crumb', 18, W.world, W.wn.clone().multiplyScalar(2), 2.2, 0.018, this.colorOf(c.key)); }
    else if (c.cls === 'plastic') this.sound('snapplastic', W.world, 0.9);
    if (c.ofWare ? c.diag < 0.035 : c.diag < (glass ? 0.12 : 0.085)) { this.crumble(c, W); return; } if (c.ofWare) n = c.diag < 0.09 ? 4 : 6;
    // enough pieces already: what is broken again goes to bits rather than into still smaller plates
    const many = W.D.members.length, cap2 = this.game.isMobile ? 26 : 40; if (many > cap2 && c.shard) { if (c.diag < 0.3) { this.crumble(c, W); return; } n = 3; } else if (many > cap2) n = Math.min(n, 5);
    if (this.game.isMobile) n = Math.max(4, Math.round(n * 0.55));
    // seeds crowd round the point of impact, so pieces are small there and large further out
    const seeds = [], [a, b, d] = f.ax, ctr = W.at.clone(); let guard = 0;
    while (seeds.length < n && guard++ < 200) { const q = Math.pow(Math.random(), 1.7) * 0.9 + 0.05, an = seeds.length * 2.4 + rand(-0.5, 0.5), p = ctr.clone().addScaledVector(a.v, Math.cos(an) * q * a.e * 0.6).addScaledVector(b.v, Math.sin(an) * q * b.e * 0.6).addScaledVector(d.v, rand(-0.4, 0.4) * d.e); const pa = p.dot(a.v), pb = p.dot(b.v); if (pa < a.l || pa > a.h || pb < b.l || pb > b.h) { if (guard % 3) continue; } seeds.push(p); }
    const big = [...c.parts.values()].reduce((s, q) => s + q.n, 0) / 3 > 2400, list = M.shatter(c.parts, big ? seeds.slice(0, 5) : seeds, { capKey: cap, shade: 0.95, tile: 0.4 });
    // a thing that is mostly glass or china goes to pieces; a pane in a frame leaves shards standing in it
    const all = W.D.members.reduce((s, m) => s + m.area, 0), loose = (glass || c.cls === 'ceramic') && c.cls !== 'lcd' && c.area > all * 0.38;
    this.replace(c, list, W, loose ? 0 : glass ? (W.D.members.length > 1 && !c.shard ? 0.35 : 0) : c.cls === 'plastic' ? 1.5 : c.cls === 'crt' ? 0.1 : c.cls === 'ceramic' ? 0 : 0.5, loose);
  }
  /** Too small to be worth a body of its own: it goes to bits. */
  crumble(c, W) {
    const kind = { wood: 'chip', glass: 'shard', lcd: 'shard', crt: 'shard', cloth: 'fluff', foam: 'fluff', plastic: 'scrap', metal: 'scrap', card: 'scrap' }[c.cls] || 'crumb';
    this.bits.burst(kind, 6, W.world, W.wdir.clone().multiplyScalar(1.5), 1.4, clamp(c.diag * 0.12, 0.006, 0.02), kind === 'fluff' || kind === 'shard' ? null : this.colorOf(c.key), 0.03); this.replace(c, [], W);
  }
  /** A corner of concrete spalls off under repeated blows. */
  spall(c, W) { if (c.diag < 0.25 || (c.spalls = (c.spalls || 0) + 1) > 6) return; this.own(c); this.dentAt(c, W, 0.06, 0.018, 1.4); }

  /** What the thing that struck leaves on the surface: a shoe print, wood rubbed off, bright scratches. */
  print(c, W) {
    if (c.cls === 'lcd' || c.cls === 'film' || c.cls === 'food' || c.cls === 'rubber' || c.hidden || W.tool === 'impact' && W.E < 40 || W.push < 25 || W.prop.sect) return; const L = (c.marks ||= []); if (L.filter((m) => !m.crack).length >= (this.game.isMobile ? 4 : 7)) return;
    const kind = W.h.foot ? 'mk_shoe' : W.h.soft === 'wood' ? 'mk_rub' : W.h.soft === 'fist' ? null : c.cls === 'cloth' || c.cls === 'glass' || c.cls === 'crt' ? null : 'mk_scr'; if (!kind) return;
    const inv = _q.copy(W.prop.group.quaternion).invert(), sw = W.h.sweep ? V().copy(W.h.sweep).applyQuaternion(inv) : V(rand(-1, 1), rand(-1, 1), rand(-1, 1)), up = kind === 'mk_shoe' ? (W.h.foot === 'stomp' ? sw : V(rand(-0.2, 0.2), 1, rand(-0.2, 0.2)).applyQuaternion(inv)) : V().crossVectors(sw, W.n); if (up.lengthSq() < 1e-4) up.set(0.3, 1, 0.2);
    const m = stamp(c, W.at, W.n, up, kind === 'mk_shoe' ? 0.29 : kind === 'mk_rub' ? 0.15 : clamp(0.05 + W.E * 2e-4, 0.05, 0.12), kind, this.game.isMobile); if (m) { L.push(m); W.D.changed = true; }
  }
  /** A crack opens where it was hit, or an old one close by runs on. */
  crackAt(c, W, E, kind = null) {
    if (W.prop.sect) return; const L = (c.marks ||= []), near = L.find((m) => m.crack && m.at.distanceTo(W.at) < m.size * 0.45), k = clamp(1 - c.hp / (c.full || c.hp || 1), 0, 1), lim = Math.max(0.05, c.diag * 0.9);
    const size = Math.min(lim, near ? near.size * (1.18 + k * 0.4) : clamp(0.05 + E * 7e-4 + k * 0.08, 0.05, 0.3)); if (near && (size < near.size * 1.04 || !near.up)) return; if (!near && L.filter((m) => m.crack).length > 3) return;
    const up = near ? near.up : kind === 'mk_split' ? V().crossVectors(W.n, frame(c).ax[0].v) : V(rand(-1, 1), rand(-1, 1), rand(-1, 1)); if (up.lengthSq() < 1e-4) up.set(0.2, 1, 0.3); const m = stamp(c, near ? near.at : W.at, near ? near.nn : W.n, up, size, near ? near.key : kind || 'mk_crack' + (1 + (Math.random() * 3 | 0)), this.game.isMobile); if (!m) return;
    m.crack = true; m.up = up.clone(); m.nn = (near ? near.nn : W.n).clone(); if (near) L.splice(L.indexOf(near), 1); L.push(m); W.D.changed = true; const A = this.game.audio; if (A.ready) for (let i = 0; i < 3; i++) A.noiseHit(W.world, 'bandpass', rand(2200, 5200), 3, 0.35, 0.018, { delay: rand(0.01, 0.09) });
  }
  /** A casing gives way: it is in pieces, but they still sit in their places, held by ribs and clips, until they are knocked out one by one. */
  fracture(c, W, n) {
    const over = -c.hp; if (c.shard || W.tool === 'blast' || over > (c.full || 100) * 1.6) { this.shatterMember(c, W, n); return; }
    this.shatterMember(c, { ...W, tight: over < (c.full || 100) * 0.5 ? 1.5 : 0.8 }, n);
  }
  /** A broken piece slips a little out of line, more so close to the blow. */
  jog(m, W, span) {
    const q = 1 / (1 + (m.mid.distanceTo(W.at) / Math.max(0.06, span * 0.25)) ** 2), ax = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), a = Math.min(rand(0.004, 0.016) + q * rand(0.01, 0.04), 0.004 / Math.max(0.03, m.diag)), mv = W.n.clone().multiplyScalar(0.0006 + q * rand(0.0006, 0.0022)).add(V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.0009)); this.shiftBit(m, m.mid.clone(), ax, a, mv);
  }
  shiftBit(m, about, ax, a, mv) {
    this.own(m); _q2.setFromAxisAngle(ax, a); for (const s of [...m.parts.values(), ...(m.marks || []).map((q) => q.soup)]) for (let i = 0; i < s.n; i++) { _v.fromArray(s.P, i * 3).sub(about).applyQuaternion(_q2).add(about).add(mv).toArray(s.P, i * 3); _v.fromArray(s.N, i * 3).applyQuaternion(_q2).toArray(s.N, i * 3); } finishBounds(m);
  }
  /** Screws have worked loose: the part on the lighter side sags out of line and rattles from now on. */
  settle(W, c) {
    const { D, prop } = W; let n = 0;
    if (D.slack && D.slack.length) for (const b of D.slack.splice(0)) {
      if (b.hp <= 0 || !D.members.includes(b.a) || !D.members.includes(b.b) || n > 2) continue; const m = b.a.m < b.b.m ? b.a : b.b; if (m.sag > 2 || m.diag < 0.05 || m.cls === 'glass' || m.cls === 'crt' || m.cls === 'cloth' || prop.sect || (prop.dev && prop.dev.lid && prop.dev.lid.set.has((m.piece || '').replace(/\*+$/, '')))) continue; m.sag = (m.sag || 0) + 1; n++; D.rattle = (D.rattle || 0) + 1;
      const hold = V(); let k = 0; for (const q of D.bonds) if ((q.a === m || q.b === m) && q.hp > 0 && q !== b) { hold.addScaledVector(q.p, q.hp); k += q.hp; } if (k) hold.divideScalar(k); else hold.copy(m.mid); const arm = b.p.clone().sub(hold), out = m.mid.clone().sub((b.a === m ? b.b : b.a).mid); if (out.lengthSq() < 1e-6) out.copy(W.n); out.normalize(); const ax = V().crossVectors(arm.lengthSq() > 1e-6 ? arm : W.n, out); if (ax.lengthSq() < 1e-8) ax.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)); this.shiftBit(m, hold, ax.normalize(), clamp(0.006 / Math.max(0.05, m.diag), 0.01, 0.045), out.multiplyScalar(rand(0.0006, 0.0022))); D.changed = true;
    }
    if (D.rattle && W.push > 20) { const A = this.game.audio; if (A.ready) for (let i = 0; i < Math.min(6, 2 + D.rattle); i++) A.noiseHit(W.world, 'bandpass', rand(1500, 4200), 5, 0.22, 0.02, { delay: 0.03 + i * rand(0.03, 0.07) }); }
    const v = prop.dev; if (v && v.on && !v.dead && D.rattle > 1 && W.E > 22 && !v.lid && Math.random() < 0.25 + D.rattle * 0.06) v.falter();
  }
  /** A part torn out of a machine may still be on its cable. */
  hang(prop, f, I, main, torn, W, diag) {
    if (!W || W.tool === 'blast' || W.tool === 'bullet' || diag < 0.08 || diag > 0.95 || I.m > 9 || prop.sect || prop.frag || !this.gadget(prop) || (prop.dev && prop.dev.lid) || this.cables.count(prop) >= 3) return; const L = torn.filter((b) => (I.ms.includes(b.a) && main.ms.includes(b.b)) || (I.ms.includes(b.b) && main.ms.includes(b.a))), wired = I.ms.some((c) => c.cls === 'pcb' || c.cls === 'lcd' || /fan|drive|psu|speaker|disk|board|cone|motor|button|panel/.test(c.piece || '')); if (!L.length || Math.random() > (wired ? 0.8 : 0.3)) return;
    const p = L[0].p; this.cables.tie(prop, f, p.clone().sub(prop.dmg.off), p.clone().sub(I.o).clampLength(0, diag * 0.45), clamp(diag * 0.6, 0.07, 0.26));
  }

  /** Swap a member for the pieces it broke into. */
  replace(c, list, W, keep = 0, loose = false, raw = false) {
    const D = W.D, i = D.members.indexOf(c); if (i < 0) return;
    const made = [], tot = c.area || 1;
    for (const parts of list) {
      let n = 0; for (const s of parts.values()) n += s.n; if (n < 9) continue;
      const solids = raw ? [parts] : this.islandsOf(parts);
      for (const p of solids) { const m = finishMember({ parts: p, cls: c.cls, piece: made.length || !c.piece ? (c.piece ? c.piece + '*' : null) : c.piece, glue: c.glue, own: true, id: CID++, dents: [], rips: 0, bent: c.bent }); m.m = Math.max(0.002, c.m * Math.min(1, m.area / tot)); m.hp = toughness(m) * 1.1; m.shard = true; if (c.ofWare) { m.ofWare = c.ofWare; m.thin = c.thin; } m.from = W; made.push(m); }
    }
    const sum = made.reduce((s, m) => s + m.m, 0) || 1; for (const m of made) { m.m *= c.m / sum; m.full = m.hp; } deal(c.marks, made); const grit = D.grit || 1, tight = W.tight || 0;
    D.members.splice(i, 1, ...made);
    const old = D.bonds.filter((b) => b.a === c || b.b === c); D.bonds = D.bonds.filter((b) => b.a !== c && b.b !== c);
    // the pieces keep hold of whatever they still touch, less so near the blow
    if (!loose) for (const m of made) for (const b of old) { const o = b.a === c ? b.b : b.a; if (!D.members.includes(o)) continue; const t = touching(m, o); if (t && close(m, o)) { const near = 1 / (1 + (t.p.distanceTo(W.at) / (0.6 * (D.reach || 0.4))) ** 2); const hp = b.hp * (1 - (tight ? 0.35 : 0.6) * near) - Math.min(W.E * 0.2, 60) * near; if (hp > 0) D.bonds.push({ a: m, b: o, hp, p: t.p }); } }
    if (keep) for (let a = 0; a < made.length; a++) for (let b = a + 1; b < made.length; b++) { const t = touching(made[a], made[b], 0.004); if (!t) continue; const far = t.p.distanceTo(W.at) / Math.max(0.05, c.diag); const hp = tight ? bondHp(made[a], made[b], t.size) * tight * grit * (0.35 + far * 1.6) : bondHp(made[a], made[b], t.size) * keep * grit * (far * 2.6) - Math.min(W.E * (c.cls === 'glass' ? 0.4 : 0.2), 80) / (1 + far * 9); if (hp > 0) D.bonds.push({ a: made[a], b: made[b], hp, p: t.p }); }
    if (tight) for (const m of made) this.jog(m, W, c.diag);
    D.changed = D.split = true; W.D.broke = (W.D.broke || 0) + 1;
  }
  /** A cut can leave several separate solids on one side. */
  islandsOf(parts) {
    let n = 0; for (const s of parts.values()) n += s.n; if (n > 9000) return [parts];
    const keys = [...parts.keys()], all = M.joinSoups([...parts.values()]), comps = M.components(all); if (comps.length < 2) return [parts];
    const start = []; let o = 0; for (const s of parts.values()) { start.push(o); o += s.n / 3; }
    const keyAt = (t) => { let k = 0; while (k + 1 < start.length && t >= start[k + 1]) k++; return k; };
    const groups = comps.map((tris) => { const s = M.pickTris(all, tris), b = M.boundsOf(s); return { tris, b, area: M.areaOf(s) }; }).sort((a, b) => b.area - a.area), out = [];
    for (const g of groups) { const host = out.find((h) => { let ok = true; for (let k = 0; k < 3; k++) if (g.b.lo[k] > h.b.hi[k] + 0.006 || g.b.hi[k] < h.b.lo[k] - 0.006) ok = false; return ok; }); if (host) host.tris.push(...g.tris); else out.push({ tris: [...g.tris], b: g.b }); }
    return out.map((g) => { const by = new Map(); for (const t of g.tris) { const k = keys[keyAt(t)]; if (!by.has(k)) by.set(k, []); by.get(k).push(t); } const m = new Map(); for (const [k, l] of by) m.set(k, M.pickTris(all, l)); return m; });
  }

  /* ---------------------------------------- upholstery ------------------------------------- */

  upholstery(c, W) {
    const { E, tool } = W, thick = Math.min(...[0, 1, 2].map((k) => c.hi[k] - c.lo[k])); this.own(c); this.sound('cloth', W.world, Math.min(1, 0.3 + E / 250));
    this.dustPuff(W, [0.85, 0.83, 0.78], 2); if (tool !== 'bullet') this.dentAt(c, W, clamp(0.13 + E * 3e-4, 0.1, 0.26), Math.min(0.035, thick * 0.25), 0.25);
    c.hp -= E * (tool === 'claw' ? 1.4 : tool === 'edge' ? 1.5 : tool === 'bullet' ? 0.5 : 0.7); c.wear = (c.wear || 0) + E * (tool === 'claw' || tool === 'edge' ? 3 : 1);
    if (tool === 'claw' || tool === 'edge' || tool === 'bullet' || c.wear > 260 || E > 260) {
      c.wear = Math.max(0, (c.wear || 0) - 200); c.rips++; const s = tool === 'bullet' ? 0.25 : clamp(0.6 + E / 260, 0.7, 1.7), r = 0.036 * s, len = Math.min(0.11 * s * (tool === 'claw' || tool === 'edge' ? 1.6 : 1), c.diag * 0.35);
      const g = this.gash(c, W, r, len, 0.016 * s);
      if (g.lost && thick > 0.04) {
        // the filling wells up through the slit
        const e1 = g.along.addScaledVector(W.n, -g.along.dot(W.n)).normalize(), e2 = V().crossVectors(W.n, e1), ctr = W.at.clone().addScaledVector(W.n, -0.012);
        const b = M.blob(ctr, [e1.multiplyScalar(len * 1.05), W.n.clone().multiplyScalar(0.026 + 0.022 * s), e2.multiplyScalar(r * 1.35)], 0.42, c.id + c.rips, 3); c.parts.set('stuffing', c.parts.has('stuffing') ? M.joinSoups([c.parts.get('stuffing'), b]) : b);
      }
      this.fluff(W, tool === 'bullet' ? 3 : 7 + E / 25); this.sound('ripcloth', W.world, Math.min(1, 0.5 + s * 0.3)); finishBounds(c);
    }
    if (c.hp <= 0) this.flay(c, W);
  }
  /** The cover lets go: it hangs and falls away as loose cloth, and only the filling is left. */
  flay(c, W) {
    const key = c.key, shell = new Map([...c.parts].filter(([k]) => !k.startsWith('stuffing'))); const src = shell.get(key); if (!src) return;
    this.fluff(W, 22); this.sound('ripcloth', W.world, 1);
    const f = frame(c), [A, B] = f.ax, mid = f.c;
    if (this.sheets) for (let i = 0; i < (this.game.isMobile ? 1 : 2); i++) { const p = W.at.clone().addScaledVector(W.n, 0.03 + i * 0.03).sub(W.D.off).applyQuaternion(W.prop.group.quaternion).add(W.prop.group.position); this.sheets.cloth(key, p, W.prop.group.quaternion, clamp(A.e * 0.55, 0.15, 0.6), clamp(B.e * 0.6, 0.12, 0.5), W.wn.clone().multiplyScalar(1.5)); }
    const core = { n: src.n, P: src.P.slice(), N: src.N.slice(), C: src.C.slice(), U: src.U.slice() };
    for (let i = 0; i < core.n; i++) { const x = core.P[i * 3], y = core.P[i * 3 + 1], z = core.P[i * 3 + 2], q = 0.9 + 0.07 * M.noise3(x * 11, y * 11, z * 11, c.id) + 0.03 * M.noise3(x * 31, y * 31, z * 31, c.id); core.P[i * 3] = mid.x + (x - mid.x) * q; core.P[i * 3 + 1] = mid.y + (y - mid.y) * q; core.P[i * 3 + 2] = mid.z + (z - mid.z) * q; const s = 0.8 + 0.2 * M.noise3(x * 26, y * 26, z * 26, 2); core.C[i * 3] = core.C[i * 3 + 1] = core.C[i * 3 + 2] = s; }
    M.relight(core, mid, c.diag * 2, 0.2); c.parts = new Map([['stuffing', c.parts.has('stuffing') ? M.joinSoups([core, c.parts.get('stuffing')]) : core]]); c.cls = 'foam'; c.hp = 90; c.key = 'stuffing'; finishBounds(c); W.D.changed = true;
  }
  fluff(W, n) { this.bits.burst('fluff', n, W.world, W.wn.clone().multiplyScalar(1.3), 1.1, 0.018, null, 0.06); }

  /* ---------------------------------------- electronics ------------------------------------- */

  /** A picture tube goes in on itself, then throws the glass back out. */
  implode(c, W) {
    this.sound('implode', W.world, 1); if (this.live(W.prop)) { this.electrics(W, 16); }
    this.bits.burst('shard', 40, W.world, W.wn.clone().multiplyScalar(2.6), 2.6, 0.017, null, 0.12); this.shatterMember(c, W, 14); W.D.boom = true;
  }
  peel(c, W) {
    const f = frame(c), [A, B] = f.ax, m = c.mid.clone().addScaledVector(W.n, 0.012).sub(W.D.off).applyQuaternion(W.prop.group.quaternion).add(W.prop.group.position);
    this.sound('ripcloth', W.world, 0.6);
    if (this.sheets) this.sheets.film(c.key, m, W.prop.group.quaternion, A.v.x > 0.5 || A.v.x < -0.5 ? A.e : B.e, A.v.x > 0.5 || A.v.x < -0.5 ? B.e : A.e, W.wn.clone().multiplyScalar(0.8), W.at.clone().sub(c.mid));
    this.replace(c, [], W);
  }
  electrics(W, n) { const p = W.world, g = this.game; for (let i = 0; i < n; i++) g.fx.sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: W.wn.x * rand(0.5, 3) + rand(-2, 2), vy: W.wn.y * 2 + rand(0, 3), vz: W.wn.z * rand(0.5, 3) + rand(-2, 2), life: rand(0.2, 0.8), color: i % 3 ? [1, rand(0.6, 0.85), 0.35] : [0.6, 0.8, 1], grav: 9.8, stretch: 0.03, maxLen: 0.18, bounce: true }); if (g.audio.ready && n > 3) g.audio.noiseHit(p, 'bandpass', 5200, 2, 0.3, 0.05); }
  /** An appliance or gadget, or a piece of one: thin sheet and plastic, nothing that strikes sparks. */
  gadget(prop) { if (prop.dev || /^(boombox|desk_lamp|floor_lamp|fridge|kettle|stove|coffee_machine)$/.test(prop.kind)) return true; const d = assetDef(prop.kind); return !!(d && (d.dev || (d.meta && d.meta.dev))); }
  /** Is there current in it right now? Only then can breaking it make sparks. */
  live(prop) { const d = prop && prop.dev; return !!(d && !d.dead && d.powered); }
  /** A little smoke and nothing else. */
  puff(p, n) { for (let i = 0; i < n; i++) this.game.fx.smoke.spawn({ x: p.x + rand(-0.06, 0.06), y: p.y + 0.04, z: p.z + rand(-0.06, 0.06), vx: rand(-0.15, 0.15), vy: rand(0.3, 0.8), vz: rand(-0.15, 0.15), life: rand(1, 2.2), s0: 0.05, s1: rand(0.25, 0.5), a0: 0.32, a1: 0, color: [0.42, 0.41, 0.40], drag: 1, grav: -0.3, rotV: rand(-0.6, 0.6) }); }
  fire(p, n, k = 1) {
    const fx = this.game.fx;
    for (let i = 0; i < 10 * k; i++) fx.fire.spawn({ x: p.x + rand(-0.08, 0.08), y: p.y + rand(-0.06, 0.08), z: p.z + rand(-0.08, 0.08), vx: n.x + rand(-0.6, 0.6), vy: rand(0.4, 1.6), vz: n.z + rand(-0.6, 0.6), life: rand(0.25, 0.6), s0: 0.08, s1: 0.34, a0: 0.9, a1: 0, color: [1, 0.55, 0.2], drag: 2, grav: -1.4, rotV: rand(-2, 2) });
    for (let i = 0; i < 9 * k; i++) fx.smoke.spawn({ x: p.x + rand(-0.1, 0.1), y: p.y + 0.05, z: p.z + rand(-0.1, 0.1), vx: rand(-0.3, 0.3), vy: rand(0.4, 1.1), vz: rand(-0.3, 0.3), life: rand(1.4, 3.2), s0: 0.12, s1: rand(0.6, 1.1), a0: 0.5, a1: 0, color: [0.2, 0.19, 0.18], drag: 1.2, grav: -0.3, rotV: rand(-0.6, 0.6) });
  }

  /* ---------------------------------------- after the blow ----------------------------------- */

  commit(prop) {
    const D = prop.dmg; if (!D || !prop.body.isValid() || !this.game.map.props.includes(prop)) return;
    D.changed = false; prop.ds = true;
    const torn = D.bonds.filter((b) => b.hp <= 0); D.bonds = D.bonds.filter((b) => b.hp > 0);
    if (!D.members.length) { this.game.map.removeProp(prop); return; }
    if (!D.split) { this.redraw(prop); if (D.members.some((c) => c.shape > 0.03 || c.bent)) this.recollide(prop, D.members); return; }
    D.split = false; if (prop.dev && prop.dev.lid) prop.dev.lid.tie();
    // which members still hang together
    const idx = new Map(D.members.map((m, i) => [m, i])), par = D.members.map((_, i) => i), find = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
    for (const b of D.bonds) { const i = idx.get(b.a), j = idx.get(b.b); if (i !== undefined && j !== undefined) par[find(i)] = find(j); }
    const isl = new Map(); for (const m of D.members) { const r = find(idx.get(m)); if (!isl.has(r)) isl.set(r, []); isl.get(r).push(m); }
    const list = [...isl.values()].map((ms) => ({ ms, m: ms.reduce((s, c) => s + c.m, 0), core: ms.some((c) => c.piece && prop.meta && prop.meta.core === c.piece) })).sort((a, b) => b.core - a.core || b.m - a.m);
    const main = list.shift(), W = D.last, B = prop.body, lv = B.linvel(), av = B.angvel(), com = B.worldCom();
    const lost = list.flatMap((i) => i.ms.map((c) => c.piece).filter(Boolean));
    D.members = main.ms; D.bonds = D.bonds.filter((b) => main.ms.includes(b.a) && main.ms.includes(b.b));
    this.redraw(prop); this.recollide(prop, main.ms); if (prop.sect) prop.sect.lost(main);
    const E = W ? W.E : 0, sibs = []; let place = 0, left = prop.sect && W && W.tool === 'blast' ? (this.game.isMobile ? 4 : 8) : this.game.isMobile ? 9 : 18;
    for (const I of list) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const c of I.ms) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c.lo[k]); hi[k] = Math.max(hi[k], c.hi[k]); }
      const o = V((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), wp = o.clone().sub(D.off).applyQuaternion(prop.group.quaternion).add(prop.group.position), diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
      const r = wp.clone().sub(com), v = V(lv.x + av.y * r.z - av.z * r.y, lv.y + av.z * r.x - av.x * r.z, lv.z + av.x * r.y - av.y * r.x);
      const Wc = I.ms[0].ofWare && I.ms[0].from; if (Wc && Wc.fly) { parting(Wc, wp, com, v, I.m); if (scatter(this, prop, I, wp, v, Wc, place)) continue; place++; left++; } else if (whole(I.ms[0])) { v.x += rand(-0.35, 0.35); v.y += rand(0, 0.5); v.z += rand(-0.35, 0.35); if (W && W.tool === 'blast') v.addScaledVector(wp.clone().sub(W.world).normalize(), 6); } else if (W) { const near = 1 / (1 + (wp.distanceTo(W.world) / 0.3) ** 2), s = Math.min(W.tool === 'blast' ? 13 : 6.5, Math.sqrt(0.24 * E / Math.max(0.05, I.m))) * (0.2 + 0.8 * near); const away = wp.clone().sub(W.world).normalize(); v.addScaledVector(W.wdir, s * 0.62).addScaledVector(away, s * 0.5).add(_w.set(rand(-0.4, 0.4), rand(0, 0.8), rand(-0.4, 0.4))); }
      if (!I.ms.some((c) => c.ware || c.ofWare) && (diag < 0.06 || left-- <= 0)) { this.toBits(I.ms, wp, v); continue; }
      const f = this.fragment(prop, I.ms, { lo, hi, o, wp, v, av, m: I.m, diag }); if (prop.wreck || prop.sect || prop.debris) { this.game.wrecks.born(f, prop, sibs); sibs.push(f); } else { this.hang(prop, f, { ms: I.ms, m: I.m, o }, main, torn, W, diag); const K = this.game.wrecks; if (!(I.ms.every((c) => c.ware || c.ofWare) && main.ms.some((c) => !c.ware && !c.ofWare))) K.apart(f, prop); for (const q of sibs) K.apart(f, q); sibs.push(f); }
    }
    if (prop.dev) prop.dev.onBreak(lost, main.ms.map((c) => c.piece).filter(Boolean));
    this.game.tools.reapply?.(prop);
    this.prune(); if (prop.meta && prop.meta.goods && !prop.frag && this.game.map.props.includes(prop)) this.unpack(prop);
  }
  /** A packed box has burst: what was in it lies there now, whole or not. */
  unpack(prop) {
    const g = this.game, t = prop.body.translation(), v = prop.body.linvel(), at = V(t.x, t.y, t.z), col = '#b08a58', L = prop.meta.goods, yaw = Math.atan2(2 * (prop.group.quaternion.w * prop.group.quaternion.y + prop.group.quaternion.x * prop.group.quaternion.z), 1 - 2 * (prop.group.quaternion.y ** 2 + prop.group.quaternion.x ** 2)), low = t.y - prop.size.y / 2; this.bits.burst('scrap', 16, at, V(v.x, v.y + 1.2, v.z), 1.8, 0.05, col, 0.5); if (prop.held && g.tools.release) g.tools.release(); g.map.removeProp(prop);
    let y = low; for (const id of L) { const h = g.map.propBottom(id); const p = g.map.addProp(id, at.x + rand(-0.03, 0.03), y + h + 0.01, at.z + rand(-0.03, 0.03), yaw + rand(-0.1, 0.1), false); if (!p) continue; p.home = null; y += p.size.y + 0.01; if (p.body.isDynamic()) p.body.setLinvel({ x: v.x * 0.7, y: v.y * 0.7, z: v.z * 0.7 }, true); }
  }
  toBits(ms, p, v) { for (const c of ms) { const k = { wood: 'chip', glass: 'shard', lcd: 'shard', crt: 'shard', cloth: 'fluff', foam: 'fluff', plastic: 'scrap', metal: 'scrap', card: 'scrap' }[c.cls] || 'crumb'; this.bits.burst(k, 3, p, v, 0.8, clamp(c.diag * 0.16, 0.006, 0.03), k === 'fluff' || k === 'shard' ? null : this.colorOf(c.key), 0.02); } }

  /** Rebuild the visible meshes from the members. */
  redraw(prop) {
    const D = prop.dmg, g = prop.group, by = new Map();
    for (const c of D.members) for (const [k, s] of c.parts) { if (!s.n) continue; if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
    for (const c of D.members) if (c.marks) { const k0 = [...c.parts.keys()][0] || '', tail = k0.includes('@') ? k0.slice(k0.indexOf('@')) : ''; for (const q of c.marks) { const k = q.key + tail; if (!by.has(k)) by.set(k, []); by.get(k).push(q.soup); } }
    const keepers = g.children.filter((o) => o.userData.keep || o.userData.shell);
    for (const o of g.children.slice()) { if (keepers.includes(o)) continue; g.remove(o); if (prop.ownGeo && o.geometry) o.geometry.dispose(); }
    prop.ownGeo = true; prop.ds = true;
    for (const [key, list] of by) {
      const base = key.split('@')[0], mesh = new THREE.Mesh(M.geometryOf(list, D.off.x, D.off.y, D.off.z), skinOf(prop, key) || dsMaterial(base));
      if (base.startsWith('liv')) detailUV(mesh.geometry); if (!base.startsWith('mk_')) mesh.userData.matKey = base; mesh.userData.full = key; const see = isSeeThrough(base); mesh.castShadow = !see; mesh.receiveShadow = true; if (see) mesh.renderOrder = 2; g.add(mesh);
    }
    if (prop.tint || prop.matOverride) this.game.tools.applyLook(prop);
    if (this.game.paint) this.game.paint.changed(prop);
    if (this.game.tools.held && this.game.tools.held.prop === prop) this.game.tools.reshell();
  }
  collidersOf(ms, off, most = 14) {
    const R = this.game.RAPIER, out = [], flat = ms.some((c) => c.boxes), big = (flat ? ms.filter((c) => c.boxes || c.shard || c.bent) : [...ms]).sort((a, b) => b.diag - a.diag).slice(0, most);
    // whatever sticks out furthest is what it stands and lands on: that has to be in, however small the piece
    if (big.length < ms.length) {
      const have = new Set(big), pool = flat ? ms.filter((c) => !have.has(c) && !c.boxes) : ms.filter((c) => !have.has(c));
      for (const [x, y, z] of REACH) { const sup = (c) => Math.max(x * c.lo[0], x * c.hi[0]) + Math.max(y * c.lo[1], y * c.hi[1]) + Math.max(z * c.lo[2], z * c.hi[2]); let b = -Infinity; for (const c of ms) if (have.has(c) || (flat && c.boxes)) b = Math.max(b, sup(c)); let w = null, bd = b + 0.004; for (const c of pool) if (!have.has(c)) { const v = sup(c); if (v > bd) { bd = v; w = c; } } if (w) { have.add(w); big.push(w); } }
    }
    // hollow things are plates, not lumps: their sheets carry flat boxes of their own
    if (flat) { const L = big.flatMap((c) => (c.boxes || []).map((b) => [b, c])); if (L.length > 72) L.sort((a, b) => b[0][3] * b[0][4] * b[0][5] - a[0][3] * a[0][4] * a[0][5]).length = 72; for (const [b, c] of L) { const d = R.ColliderDesc.cuboid(b[3], b[4], b[5]).setTranslation(b[0] - off.x, b[1] - off.y, b[2] - off.z).setRotation({ x: b[6], y: b[7], z: b[8], w: b[9] }); d.mem = c; out.push(d); } }
    for (const c of big) {
      if (c.boxes) continue;
      if (!c.hull) {
        const soups = [...c.parts.values()], f = frame(c), slabs = c.bent && f.ax[0].e / Math.max(0.01, f.ax[1].e) > 1.4 ? 5 : 1; c.hull = [];
        if (slabs === 1) c.hull.push(M.hullPoints(soups)); else for (let i = 0; i < slabs; i++) c.hull.push(M.hullPoints(soups, { v: f.ax[0].v, l: f.ax[0].l + f.ax[0].e * i / slabs - 0.01, h: f.ax[0].l + f.ax[0].e * (i + 1) / slabs + 0.01 }));
        // a sheet with no thickness would slip through the floor
        if (f.ax[2].e < 0.006) { const n = f.ax[2].v, t = 0.0035; c.hull = c.hull.map((h) => { const o = []; for (let i = 0; i + 2 < h.length; i += 3) o.push(h[i] + n.x * t, h[i + 1] + n.y * t, h[i + 2] + n.z * t, h[i] - n.x * t, h[i + 1] - n.y * t, h[i + 2] - n.z * t); return o; }); }
      }
      for (const h of c.hull) {
        if (h.length < 12) continue; const p = new Float32Array(h.length); for (let i = 0; i < p.length; i += 3) { p[i] = h[i] - off.x; p[i + 1] = h[i + 1] - off.y; p[i + 2] = h[i + 2] - off.z; }
        let d = null; try { d = R.ColliderDesc.convexHull(p); } catch (e) { d = null; }
        if (!d) { const e = [0, 1, 2].map((k) => Math.max(0.004, (c.hi[k] - c.lo[k]) / 2)); d = R.ColliderDesc.cuboid(...e).setTranslation(c.mid.x - off.x, c.mid.y - off.y, c.mid.z - off.z); }
        d.mem = c; out.push(d);
      }
    }
    if (!out.length && ms[0]) { const c = ms[0], e = [0, 1, 2].map((k) => Math.max(0.006, (c.hi[k] - c.lo[k]) / 2)); out.push(R.ColliderDesc.cuboid(...e).setTranslation(c.mid.x - off.x, c.mid.y - off.y, c.mid.z - off.z)); }
    return out;
  }
  /** Lowest point of a prop's collision shape in the world. */
  lowest(prop) {
    let low = Infinity; for (const c of prop.cols) { if (!c.isValid()) continue; const h = c.shape, q = c.rotation(), y = c.translation().y, a = 2 * (q.x * q.y + q.w * q.z), b = 1 - 2 * (q.x * q.x + q.z * q.z), d = 2 * (q.y * q.z - q.w * q.x); let e = 0;
      if (h.halfExtents) e = Math.abs(a) * h.halfExtents.x + Math.abs(b) * h.halfExtents.y + Math.abs(d) * h.halfExtents.z; else if (h.vertices) { const v = h.vertices; e = -Infinity; for (let i = 0; i < v.length; i += 3) e = Math.max(e, -(a * v[i] + b * v[i + 1] + d * v[i + 2])); } else if (h.radius !== undefined) { e = h.radius + (h.halfHeight || 0) * Math.abs(b); if (h.halfHeight !== undefined && h.borderRadius === undefined && h.type === this.game.RAPIER.ShapeType.Cylinder) e = Math.abs(b) * h.halfHeight + h.radius * Math.sqrt(Math.max(0, 1 - b * b)); }
      low = Math.min(low, y - e); } return low;
  }
  recollide(prop, ms) {
    if (prop.dev && prop.dev.keepColliders && !prop.dev.dead) return;
    const was = prop.still || prop.held || prop.heldBy || prop.frozen ? null : this.lowest(prop);
    this.reshape(prop, ms); if (prop.skip && prop.skip.size) this.game.wrecks.hook(prop);
    // the new shape may reach lower than the old one did: lift it clear, or the floor would throw it out
    if (was !== null) { const d = was - this.lowest(prop); if (d > 0.001 && d < 0.5) { const t = prop.body.translation(); prop.body.setTranslation({ x: t.x, y: t.y + d, z: t.z }, true); } }
  }
  reshape(prop, ms) {
    const D = prop.dmg, mass = ms.reduce((s, c) => s + c.m, 0); this.game.map.setColliders(prop, prop.still && prop.meshy ? [this.meshOf(ms, D.off)] : this.collidersOf(ms, D.off, prop.sect ? 60 : 14), Math.max(0.03, mass)); for (const c of ms) c.shape = 0; prop.body.wakeUp(); prop.brokeAt = this.game.simTime;
  }
  /** The surface of a standing hulk, for things to land on and people to walk in. */
  meshOf(ms, off) {
    const V3 = []; for (const c of ms) { const boxed = /^(seats|upseat|pilot|bin|galley|dash|gear|ngear|wheel)/.test(c.piece || ''); if (boxed) { const [a, b] = [c.lo, c.hi], q = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map((k) => k.map((e, i) => (e ? b[i] : a[i]) - [off.x, off.y, off.z][i])); for (const t of [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [0, 4, 7], [0, 7, 3]]) for (const i of t) V3.push(...q[i]); continue; }
      for (const [k, s] of c.parts) { if (/^(ac_(liner|ins|zinc)|fabric_white)/.test(k)) continue; for (let i = 0; i < s.n; i++) V3.push(s.P[i * 3] - off.x, s.P[i * 3 + 1] - off.y, s.P[i * 3 + 2] - off.z); } }
    if (V3.length < 9) V3.push(0, 0, 0, 0.1, 0, 0, 0, 0.1, 0); const w = weld(V3); return this.game.RAPIER.ColliderDesc.trimesh(w.P, w.I);
  }
  fragment(prop, ms, I) {
    if (prop.wasDev === undefined) prop.wasDev = this.gadget(prop);
    const D = prop.dmg, set = new Set(ms), big = [...ms].sort((a, b) => b.area - a.area)[0], C = CLS[big.cls];
    const half = [0, 1, 2].map((k) => (I.hi[k] - I.lo[k]) / 2), f = this.game.map.addFragment({ from: prop, descs: this.collidersOf(ms, I.o), mass: Math.max(0.02, I.m), phys: C.phys, pos: I.wp, quat: prop.group.quaternion, lin: I.v, ang: V(I.av.x + rand(-3, 3), I.av.y + rand(-3, 3), I.av.z + rand(-3, 3)), size: V(half[0] * 2, half[1] * 2, half[2] * 2) });
    f.custom = prop.custom; f.tint = prop.tint; f.matOverride = prop.matOverride; f.fragBorn = f.brokeAt = this.game.simTime; f.diag = I.diag;
    f.kin = prop.kin ||= { t: this.game.simTime, n: 0, till: 0, was: 0 };
    f.dmg = { members: ms, bonds: this.allBonds(prop, set), off: I.o, changed: false, split: false, full: I.m };
    f.wasDev = prop.wasDev; f.skin = prop.skin; f.shards = ms.every((c) => c.ofWare); this.redraw(f); return f;
  }
  allBonds(prop, set) { return (prop._bondsAll || []).filter((b) => b.hp > 0 && set.has(b.a) && set.has(b.b)); }
  /** Old loose scraps make room for new ones; the smallest and oldest go first. */
  prune() {
    const fr = this.game.map.props.filter((p) => p.frag && !p.frozen && !p.held); if (fr.length <= this.maxFrags) return;
    fr.sort((a, b) => (a.fragBorn + a.diag * 40) - (b.fragBorn + b.diag * 40)); for (let i = 0; i < fr.length - this.maxFrags; i++) this.game.map.removeProp(fr[i]);
  }

  /* ---------------------------------------- knocks, blasts, bullets --------------------------- */

  /** Splinters wedged into each other push and knock for ever: after a while they only lie there, until somebody really hits them. */
  jammed(p) { const now = this.game.simTime, k = p.kin ||= { t: now, n: 0, till: 0, was: 0 }; if (now < k.till) { const b = p.body, v = b.linvel(), w = b.angvel(); b.setLinvel({ x: v.x * 0.5, y: Math.min(v.y, 0.5), z: v.z * 0.5 }, false); b.setAngvel({ x: w.x * 0.4, y: w.y * 0.4, z: w.z * 0.4 }, false); return true; } if (now - k.t > 2.5) { k.t = now; k.n = 0; } if (++k.n > 36) { k.n = 0; k.till = ++k.was > 2 ? 1e12 : now + 5; } return false; }
  /** A loose piece squeezed between heavy things is spun faster and faster until it shoots out of the world, and the engine does not survive that. */
  limits() {
    const g = this.game; for (const p of g.map.props) { if (!p.frag || p.away) continue; const b = p.body; if (!b.isValid() || b.isSleeping()) continue; const w = b.angvel(), v = b.linvel(), W = w.x * w.x + w.y * w.y + w.z * w.z, S = v.x * v.x + v.y * v.y + v.z * v.z; if (W < 14400 && S < 160000) { if (p.hot) p.hot *= 0.995; continue; } const a = W < 14400 ? 1 : 120 / Math.sqrt(W) || 0, q = S < 160000 ? 1 : 400 / Math.sqrt(S) || 0, z = (x, k) => (Number.isFinite(x) ? x * k : 0); b.setAngvel({ x: z(w.x, a), y: z(w.y, a), z: z(w.z, a) }, true); b.setLinvel({ x: z(v.x, q), y: z(v.y, q), z: z(v.z, q) }, true); p.hot = (p.hot || 0) + 1; if (p.hot > 25 && !p.meek) { p.meek = true; for (const c of p.cols || [p.col]) if (c && c.isValid()) c.setCollisionGroups(igroups(GROUP.DEBRIS, GROUP.STATIC)); } }
    for (const c of g.vehicles.cars.list) { const b = c.body; if (!b.isValid() || !b.isDynamic() || b.isSleeping()) continue; const w = b.angvel(), W = w.x * w.x + w.y * w.y + w.z * w.z; if (W < 3600) continue; const a = 60 / Math.sqrt(W) || 0; b.setAngvel({ x: w.x * a || 0, y: w.y * a || 0, z: w.z * a || 0 }, true); }
  }
  /** Two things collided. J is the impulse (N s), point/dir in world space (dir points into `prop`). */
  onKnock(prop, other, J, point, dir) {
    if (!this.on || prop.away || this.game.simTime - (prop.born || 0) < 0.35 || this.game.simTime - (prop.brokeAt === undefined ? -9 : prop.brokeAt) < 0.3 || prop.paper) return;
    if (other && other.car && other.car.isLift && !prop.car && Math.abs(other.car.v || 0) < 2.2) return; if (prop.lifted && this.game.simTime - prop.lifted < 0.4 && !prop.car) { const v = prop.body.linvel(); if (v.x * v.x + v.y * v.y + v.z * v.z < 4 && J / prop.body.mass() < 3) return; } // forks lift, they do not hit
    if (prop.car) { prop.car.knocked(other, J, point, dir); return; } if (prop.carBit) { const E = J * J / (2 * Math.max(1, prop.body.mass())) * 0.6; if (E > 12 && this.game.simTime > (prop.knockT || 0)) { prop.knockT = this.game.simTime + 0.25; prop.carBit.struck({ point, dir, energy: Math.min(700, E), tool: 'impact' }); } return; }
    if (prop.veh || prop.machine || (prop.wreck && !(prop.wreck === 'car' && other && other.body.mass() < 300))) return;
    if (prop.china === undefined) prop.china = prop.dmg ? prop.dmg.members.some(whole) : Object.values((assetDef(prop.kind) || { meta: {} }).meta.pieces || {}).some((q) => q.ware); if (prop.china && knocked(this, prop, other, J, point, dir)) return;
    if (prop.sect && prop.still) { if (this.game.simTime < (prop.knockT || 0)) return; prop.knockT = this.game.simTime + 0.8; }
    if (prop.debris || prop.sect) { if (this.game.simTime < (this.airT || 0)) return; this.airT = this.game.simTime + (this.game.isMobile ? 0.2 : 0.1); }
    if (prop.debris) { if (this.game.simTime < prop.debris || (prop.spd || 0) < 1.6) return; prop.debris = this.game.simTime + 0.9; } // scraps of a wreck clatter down in their dozens: a few dents say enough
    const m = prop.fixedMass && prop.still ? 900 : prop.body.mass(), made = !prop.sect && !prop.wreck && this.gadget(prop), dv = J / Math.max(0.02, m) / (made ? 1.25 : 1), om = other && !other.still && !other.veh ? other.body.mass() : 1e9, C = CLS[this.softest(prop)] || CLS.wood;
    if (dv < C.dv / (this.rage ? 1.6 : 1) && J / Math.max(0.02, Math.min(m, om)) / (made ? 1.25 : 1) < C.dv / (this.rage ? 1.6 : 1)) { const now = this.game.simTime; if (m > 1.5 && !prop.sect && !prop.debris && !prop.wreck && !prop.china && now > (prop.bumpT || 0) && now > (this.bumpT || 0) && !(prop.frag && this.jammed(prop))) { prop.bumpT = now + 0.4; this.bumpT = now + (this.game.isMobile ? 0.12 : 0.05); this.queue.push({ prop, h: { point, dir, energy: Math.min(900, J * J / (2 * Math.max(0.05, Math.min(m, om * 1.5))) * 0.6 * GAIN * (made ? 0.5 : 0.7)), tool: 'impact', gentle: true } }); } return; }
    const E = Math.min(2600, J * J / (2 * Math.max(0.05, Math.min(m, om * 1.5)))) * (other ? 0.6 : 0.8);
    if (E < 3) return; if (prop.frag && this.jammed(prop)) return;
    this.queue.push({ prop, h: { point, dir, energy: E * GAIN * (made ? 0.42 : 0.7), tool: 'impact' } });
    if (prop.dev && !prop.dev.onTray(point)) prop.dev.onKnock(E);
  }
  softest(prop) { if (prop.soft) return prop.soft; const D = prop.dmg || (assetDef(prop.kind) && template(prop.kind, assetDef(prop.kind))); if (!D) return 'wood'; let b = 'rubber', v = 99; for (const c of D.members) if (!c.hidden && c.area > 0.02 && CLS[c.cls].dv < v) { v = CLS[c.cls].dv; b = c.cls; } if (!prop.dmg) prop.soft = b; return b; }
  blast(prop, pos, power, radius) {
    if (!this.on || prop.away || prop.meta?.explosive || prop.veh || prop.machine || prop.carBit || prop.log) return; if (prop.car) { prop.car.blown(pos, power, radius); return; } if (prop.sect && prop.still) { this.game.yard.blast(prop, pos, power, radius); return; } const t = V().copy(prop.body.translation()), d = Math.max(0.2, t.distanceTo(pos) - (prop.size ? prop.size.length() * 0.25 : 0.2)); if (d > radius) return;
    const E = power * 2600 * (1 - d / radius) ** 2 / (0.4 + d); if (E < 25) return; const dir = t.clone().sub(pos).normalize();
    for (let i = 0; i < (E > 500 ? 3 : 1); i++) this.queue.push({ prop, h: { point: t.clone().addScaledVector(dir, -0.4).add(V(rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3)).multiplyScalar(prop.size ? prop.size.length() * 0.5 : 0.3)), dir, energy: E / (i + 1), tool: i ? 'impact' : 'blast' } });
  }

  /** A scrap that has stopped going anywhere but still twitches is brought to rest. */
  calm(p) {
    const b = p.body, now = this.game.simTime; if (b.isSleeping()) return; const v = b.linvel(), w = b.angvel(), s = Math.hypot(v.x, v.y, v.z), q = Math.hypot(w.x, w.y, w.z), t = b.translation();
    if (!p.restAt || s > 0.8 || Math.abs(t.x - p.restX) + Math.abs(t.y - p.restY) + Math.abs(t.z - p.restZ) > 0.05) { if (p.eased) { p.eased = false; b.setLinearDamping(0.06); b.setAngularDamping(0.5); } p.restAt = now; p.restX = t.x; p.restY = t.y; p.restZ = t.z; return; }
    const f = now - p.restAt; if (f > 0.8 && !p.eased) { p.eased = true; b.setLinearDamping(2.5); b.setAngularDamping(9); } if (f > 2 && s < 0.25 && q < 2.5) { b.setLinvel({ x: 0, y: 0, z: 0 }, false); b.setAngvel({ x: 0, y: 0, z: 0 }, false); b.sleep(); p.restAt = 0; p.eased = false; b.setLinearDamping(0.06); b.setAngularDamping(0.5); }
  }
  /** A piece that was driven under the floor comes back up. A few are looked at each frame. */
  rescue() {
    const L = this.game.map.props, g = this.game, R = g.RAPIER; if (!L.length) return;
    for (let k = 0; k < 14 && k < L.length; k++) { const p = L[this.eye = ((this.eye || 0) + 1) % L.length]; const kid = p && p.asChild && (!p.devPart || p.devPart.dead); if (!p || !(p.frag || p.ds || kid) || p.sect || p.held || p.still || !p.body.isValid() || !p.body.isDynamic()) continue; if ((p.frag || kid) && !p.wreck) this.calm(p); const t = p.body.translation(); if (t.y > -0.02) continue;
      const h = g.world.castRay(new R.Ray({ x: t.x, y: t.y + 0.9, z: t.z }, { x: 0, y: -1, z: 0 }), 0.88, true, R.QueryFilterFlags.ONLY_FIXED); if (!h) continue; const y = t.y + 0.9 - (h.timeOfImpact ?? h.toi), low = this.lowest(p); if (y < low + 0.004) continue; p.body.setTranslation({ x: t.x, y: t.y + y - low + 0.002, z: t.z }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
  }
  update(dt) {
    // heavy work is spread over frames so a big smash does not stall the game
    let n = this.game.isMobile ? 3 : 7; const t0 = performance.now(), most = 6;
    while (this.queue.length && n-- > 0 && performance.now() - t0 < most) { const q = this.queue.shift(); if (q.ware) { this.crowd = Math.max(this.crowd * 0.98, 1 + this.queue.reduce((s, x) => s + (x.ware ? 1 : 0), 0)); if (!whole(q.ware)) continue; if (!q.prop.dmg || !q.prop.dmg.members.includes(q.ware)) { q.prop = this.game.map.props.find((p) => p.dmg && p.dmg.members.includes(q.ware)); if (!q.prop) continue; } q.h.member = q.ware; } else this.crowd = Math.max(1, this.crowd - 1);
      if (this.game.map.props.includes(q.prop) && q.prop.body.isValid()) this.hit(q.prop, q.h); }
    if (this.queue.length > 60) this.queue.splice(0, this.queue.length - 60);
    this.rescue();
    n = this.game.isMobile ? 2 : 4; const n0 = n; // at least one change is shown in every picture, however busy it is: damage that is only on paper feels like a rigid thing
    const L = [...this.dirty], i0 = L.indexOf(this.lastHit); if (i0 > 0) { L.splice(i0, 1); L.unshift(this.lastHit); } // what the player just struck comes first
    for (const p of L) { if (n-- <= 0 || (n < n0 - 1 && performance.now() - t0 > most * 1.6)) break; this.dirty.delete(p); if (p.dmg) { p._bondsAll = p.dmg.bonds; this.commit(p); p._bondsAll = null; } }
    this.bits.update(dt); this.cables.update(); this.litter.update(dt);
  }
  clear() { this.cables.clear(); this.bits.clear(); this.litter.clean(); this.airT = 0; this.queue.length = 0; this.dirty.clear(); }

  /* ---------------------------------------- effects ------------------------------------------ */

  colorOf(key) { const s = assetSpec(key.split('@')[0]); return s ? '#' + ({ wood: 'b58a54', wood_light: 'cfa973', wood_dark: '6f4a2c', walnut: '5b3a24', rust: '8a4b2a', brick: '9a4a38' }[key.replace(/_[yz]$/, '')] || s.tint) : '#999999'; }
  chips(W, col, n) { this.bits.burst('chip', n, W.world, W.wn.clone().multiplyScalar(1.7), 1.7, 0.014, Math.random() < 0.6 ? '#e2bf86' : col, 0.03); this.dustPuff(W, [0.72, 0.6, 0.44], 2); }
  dustPuff(W, c, n) { if (W.prop && (W.prop.wasDev ??= this.gadget(W.prop))) return; /* a grey cloud over a television reads as smoke */ const p = W.world; for (let i = 0; i < n; i++) this.game.fx.dust.spawn({ x: p.x, y: p.y, z: p.z, vx: W.wn.x * rand(0.2, 1.2) + rand(-0.6, 0.6), vy: W.wn.y * 0.6 + rand(0, 0.8), vz: W.wn.z * rand(0.2, 1.2) + rand(-0.6, 0.6), life: rand(0.6, 1.8), s0: 0.05, s1: rand(0.25, 0.6), a0: 0.45, a1: 0, color: c, drag: 2.4, grav: -0.1, rotV: rand(-1, 1) }); }
  sparks(p, n, k) { for (let i = 0; i < k; i++) this.game.fx.sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: n.x * rand(1, 4) + rand(-2.4, 2.4), vy: n.y * rand(1, 4) + rand(-0.5, 2.8), vz: n.z * rand(1, 4) + rand(-2.4, 2.4), life: rand(0.12, 0.5), color: [1, rand(0.6, 0.85), 0.4], grav: 9.8, stretch: 0.025, maxLen: 0.16, bounce: true }); }
  sound(kind, p, v = 1, heavy = 0.4) {
    const A = this.game.audio; if (!A.ready || v < 0.05) return; const now = performance.now(); if (now - this.sndT < 16) return; this.sndT = now; const r = rand(0.88, 1.14);
    switch (kind) {
      case 'wood': A.noiseHit(p, 'bandpass', 620 * r, 1.4, 0.7 * v, 0.09); A.tone(p, 'sine', 210 * r, 110, 0.5 * v, 0.1); break;
      case 'snap': A.noiseHit(p, 'bandpass', 1500 * r, 0.8, 1.0, 0.05); A.noiseHit(p, 'highpass', 2600, 0.6, 0.6, 0.03, { delay: 0.012 }); for (let i = 0; i < 5; i++) A.noiseHit(p, 'bandpass', rand(900, 3400), 2.2, 0.4, 0.025, { delay: 0.02 + i * rand(0.012, 0.03) }); A.tone(p, 'triangle', 340 * r, 90, 0.5, 0.09); break;
      case 'metal': { const f = (heavy > 0.5 ? 210 : 330) * r; A.noiseHit(p, 'bandpass', heavy > 0.5 ? 900 : 1700, 0.7, 0.8 * v, 0.07); for (const [m, g, d] of [[1, 0.42, 0.34], [2.31, 0.25, 0.3], [3.87, 0.17, 0.22], [6.1, 0.1, 0.16]]) A.tone(p, 'sine', f * m, f * m * 0.985, g * v, d * (heavy > 0.5 ? 1.6 : 1)); break; }
      case 'groan': A.tone(p, 'sawtooth', 190 * r, 95, 0.16 * v, 0.34); A.tone(p, 'triangle', 420 * r, 240, 0.22 * v, 0.28); A.noiseHit(p, 'bandpass', 700, 3, 0.4 * v, 0.2); break;
      case 'rip': A.noiseHit(p, 'bandpass', 3200 * r, 1.1, 0.75 * v, 0.22, { sweep: 0.45 }); A.tone(p, 'sawtooth', 900 * r, 260, 0.13 * v, 0.2); break;
      case 'glass': A.noiseHit(p, 'highpass', 4200, 0.6, 0.9 * v, 0.08); for (let i = 0; i < 9; i++) A.tone(p, 'sine', rand(2400, 7600), rand(2200, 6800), 0.13 * v, rand(0.06, 0.28), rand(0, 0.22)); A.noiseHit(p, 'bandpass', 6500, 2, 0.35 * v, 0.25, { delay: 0.05 }); break;
      case 'glasstap': A.tone(p, 'sine', 1900 * r, 1700, 0.3 * v, 0.12); A.noiseHit(p, 'bandpass', 2600, 3, 0.4 * v, 0.03); break;
      case 'ceramic': A.tone(p, 'sine', 1300 * r, 1100, 0.35 * v, 0.09); A.noiseHit(p, 'highpass', 3000, 0.8, 0.5 * v, 0.04); break;
      case 'stone': A.noiseHit(p, 'lowpass', 900 * r, 0.8, 0.9 * v, 0.09); A.noiseHit(p, 'bandpass', 2600, 1.4, 0.4 * v, 0.04); break;
      case 'crumble': A.noiseHit(p, 'lowpass', 520, 0.7, 1, 0.3); for (let i = 0; i < 7; i++) A.noiseHit(p, 'bandpass', rand(500, 2200), 1.6, 0.4, 0.05, { delay: rand(0.03, 0.4) }); break;
      case 'plastic': A.noiseHit(p, 'bandpass', 1300 * r, 1.6, 0.6 * v, 0.05); A.tone(p, 'triangle', 520 * r, 260, 0.25 * v, 0.05); break;
      case 'snapplastic': A.noiseHit(p, 'bandpass', 2400 * r, 1.1, 0.9 * v, 0.04); A.noiseHit(p, 'bandpass', 3600, 1.6, 0.5 * v, 0.04, { delay: 0.03 }); A.tone(p, 'square', 700 * r, 220, 0.1 * v, 0.05); break;
      case 'cloth': A.noiseHit(p, 'lowpass', 360 * r, 0.8, 0.7 * v, 0.1); break;
      case 'ripcloth': A.noiseHit(p, 'bandpass', 2300 * r, 0.8, 0.6 * v, 0.26, { sweep: 1.6 }); for (let i = 0; i < 6; i++) A.noiseHit(p, 'bandpass', rand(1800, 3800), 2, 0.2 * v, 0.02, { delay: i * 0.035 }); break;
      case 'card': A.noiseHit(p, 'bandpass', 900 * r, 0.9, 0.6 * v, 0.1); break;
      case 'splat': A.noiseHit(p, 'lowpass', 900 * r, 0.8, 0.9 * v, 0.14); A.tone(p, 'sine', 200, 70, 0.4 * v, 0.12); break;
      case 'implode': A.noiseHit(p, 'lowpass', 600, 0.6, 1, 0.3); A.tone(p, 'sine', 130, 34, 0.9, 0.3); A.noiseHit(p, 'highpass', 3600, 0.6, 0.9, 0.12, { delay: 0.03 }); for (let i = 0; i < 12; i++) A.tone(p, 'sine', rand(2000, 7000), rand(1800, 6000), 0.14, rand(0.08, 0.3), rand(0.03, 0.4)); break;
      default: A.noiseHit(p, 'lowpass', 420 * r, 0.9, 0.6 * v, 0.08);
    }
  }
}

function finishBounds(c) { c.lo = [Infinity, Infinity, Infinity]; c.hi = [-Infinity, -Infinity, -Infinity]; for (const s of c.parts.values()) M.boundsOf(s, c.lo, c.hi); c.mid = V((c.lo[0] + c.hi[0]) / 2, (c.lo[1] + c.hi[1]) / 2, (c.lo[2] + c.hi[2]) / 2); c.diag = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]); }
function ballBox(p, r, lo, hi) { let d = 0; const q = [p.x, p.y, p.z]; for (let k = 0; k < 3; k++) { const e = Math.max(lo[k] - q[k], 0, q[k] - hi[k]); d += e * e; } return d < r * r; }
function rayBox(o, d, lo, hi, max) { let a = 0, b = max; const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z]; for (let k = 0; k < 3; k++) { if (Math.abs(D[k]) < 1e-9) { if (O[k] < lo[k] - 0.002 || O[k] > hi[k] + 0.002) return false; continue; } let t0 = (lo[k] - 0.002 - O[k]) / D[k], t1 = (hi[k] + 0.002 - O[k]) / D[k]; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); if (a > b) return false; } return true; }
