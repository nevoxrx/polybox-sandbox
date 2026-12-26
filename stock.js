// stock.js - racks full of goods. There are far too many things on the shelves to have a body each, so they are drawn as light
// stand-ins: single ones close by, whole racks further off, and pictures of racks in the distance. Whatever somebody comes near to,
// shoots at or drives into turns into the real thing, with its real weight, insides and electronics, and goes back when it is left alone.
import * as THREE from 'three';
import { seededRandom, clamp, rand, igroups, GROUP } from './map.js';
import { merged } from './build.js';
import { addAsset, addMaterials, assetDef, assetMaterial, assetSpec, setAssetIcon } from './assets.js';
import { SIZE, KINDS, BIN, ATLAS } from './stockdata.js';

export const BAY = 2.8, CELL = 11.2, DEEP = 1.06, SPLIT = 6.90, TOP = 14.5;
export const LEVELS = [[0.12, 2.12, 2.95, 3.78, 4.66, 5.70], [6.90, 8.05, 9.20, 10.45, 11.70, 13.00]];
const MAXI = 224, BX = [11.6, 7.9, 1.5], P2 = Math.PI / 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = V(), _s = V(), _c = new THREE.Color();
let BUF = null, READY = null, TEX = null;

/* ------------------------------------------- the goods ------------------------------------------- */
/** Unpack the light shapes and make the printed boxes known to the rest of the game. */
export async function openStock() {
  if (READY) return READY; const raw = atob(BIN), u8 = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i); BUF = u8.buffer;
  const im = new Image(); im.src = ATLAS; await im.decode(); TEX = new THREE.Texture(im); TEX.colorSpace = THREE.SRGBColorSpace; TEX.flipY = false; TEX.anisotropy = 4; TEX.needsUpdate = true;
  addMaterials({ stock_art: { tint: 'ffffff', color: '#ffffff', rough: 0.72, metal: 0 } }); { const m = assetMaterial('stock_art'); if (m) { m.map = TEX; m.needsUpdate = true; } } const NAMES = { bx_tv: 'Boxed Television', bx_vcr: 'Boxed Video Recorder', bx_vac: 'Boxed Vacuum Cleaner', bx_laptop: 'Boxed Laptop', bx_cam: 'Boxed Camera', bx_phones: 'Boxed Headphones', bx_micro: 'Boxed Microwave', bx_drill: 'Boxed Drill', bx_speak: 'Boxed Speakers', bx_print: 'Boxed Printer', bx_phone: 'Boxed Phone', bx_kettle: 'Boxed Kettle', ct_0: 'Carton of Laptops', ct_1: 'Television Carton', ct_2: 'Vacuum Carton', ct_3: 'Kitchen Goods Carton', ct_4: 'Parts Carton', ct_5: 'Returns Carton' }, GOODS = { bx_tv: ['tv_flat'], bx_vcr: ['vcr'], bx_vac: ['robot_vac'], bx_laptop: ['laptop'], bx_cam: ['camera_slr'], bx_phones: ['headphones'], bx_micro: ['microwave'], bx_drill: ['drill'], bx_speak: ['smart_speaker', 'smart_speaker'], bx_print: ['printer_inkjet'], bx_phone: ['smartphone'], bx_kettle: ['kettle'], ct_0: ['laptop', 'laptop'], ct_1: ['tv_flat'], ct_2: ['vacuum'], ct_3: ['rice_cooker'], ct_4: ['motherboard', 'graphics_card', 'pc_psu'], ct_5: ['dvd_player', 'radio_vintage'] };
  const rest = () => new Promise((r) => setTimeout(r)); const wait = []; let i = -1; for (const k of KINDS) { i++; if (i % 5 === 4) await rest();
    k.i = i; k.w = k.hi[0] - k.lo[0]; k.h = k.hi[1] - k.lo[1]; k.d = k.hi[2] - k.lo[2]; if (!k.made || assetDef(k.id)) continue; const a = [k.w / 2, k.h / 2, k.d / 2];
    addAsset({ id: k.id, kind: 'prop', name: NAMES[k.id] || 'Carton', cat: 'Warehouse', sec: null, phys: 'cardboard', mass: k.kg || 6, goods: GOODS[k.id], buoy: 1.6, half: a[1], entity: false, cols: [{ t: 'box', a }], lo: a.map((v) => -v), hi: a, iconDir: [0.7, 0.5, 1] }, () => { const s = shape(k, 9), g = new THREE.BufferGeometry(), P = [], U = [], N = []; for (const j of s.I) { P.push(s.P[j * 3], s.P[j * 3 + 1], s.P[j * 3 + 2]); U.push(s.U[j * 2], s.U[j * 2 + 1]); N.push(s.N[j * 3], s.N[j * 3 + 1], s.N[j * 3 + 2]); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return [{ key: 'stock_art', geo: g }]; });
    { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), r = k.r[0], f = Math.min(112 / r[2], 112 / r[3]); x.drawImage(im, r[0], r[1], r[2], r[3], 64 - r[2] * f / 2, 64 - r[3] * f / 2, r[2] * f, r[3] * f); wait.push(new Promise((ok) => c.toBlob((b) => { if (b) setAssetIcon(k.id, URL.createObjectURL(b)); ok(); }, 'image/webp', 0.8))); }
  }
  await Promise.all(wait);
  i = 0; for (const k of KINDS) { if (++i % 3 === 0) await rest(); if (k.box || !k.g || !k.g.length) { k.mid = 2; continue; } const a = cover(k, 0), b = cover(k, 2); k.cov = [a, b]; k.mid = a > 0.86 ? 8 : b > a * 0.86 ? 2 : 1; } return READY = { KINDS, tex: TEX };
}
/** How much of its front a stand-in covers, on a coarse grid. */
function cover(k, lod) { const n = 22, G = new Uint8Array(n * n), s = shape(k, lod), X = (i) => (s.P[i * 3] - k.lo[0]) / k.w * n, Y = (i) => (s.P[i * 3 + 1] - k.lo[1]) / k.h * n; for (let t = 0; t < s.I.length; t += 3) { const a = s.I[t], b = s.I[t + 1], c = s.I[t + 2], ax = X(a), ay = Y(a), bx = X(b), by = Y(b), cx = X(c), cy = Y(c), A = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (A < 1e-6) continue; for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy) - 0.5)); y < Math.min(n, Math.max(ay, by, cy) + 0.5); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5)); x < Math.min(n, Math.max(ax, bx, cx) + 0.5); x++) { const px = x + 0.5, py = y + 0.5; if ((bx - ax) * (py - ay) - (by - ay) * (px - ax) >= 0 && (cx - bx) * (py - by) - (cy - by) * (px - bx) >= 0 && (ax - cx) * (py - cy) - (ay - cy) * (px - cx) >= 0) G[y * n + x] = 1; } } let q = 0; for (const v of G) q += v; return q / (n * n); }
const SH = new Map();
/** A stand-in: positions, picture coordinates, normals and triangles. lod 0 fine, 1 middling, 2 coarse, 9 a closed box. */
function shape(k, lod) {
  const key = k.i * 10 + lod; let s = SH.get(key); if (s) return s; const { lo, hi, r } = k, P = [], U = [], N = [], I = [], [W, H] = SIZE, seen = new Map();
  const uv = (ax, sg, p) => { const q = r[ax === 2 ? (sg > 0 ? 0 : 3) : ax === 0 ? 1 : 2], cx = clamp((p[0] - lo[0]) / k.w, 0, 1), cy = clamp((hi[1] - p[1]) / k.h, 0, 1), cz = clamp((hi[2] - p[2]) / k.d, 0, 1), a = ax === 0 ? (sg > 0 ? cz : 1 - cz) : ax === 2 && sg < 0 ? 1 - cx : cx, b = ax === 1 ? 1 - cz : cy; return [(q[0] + 0.7 + a * (q[2] - 1.4)) / W, (q[1] + 0.7 + b * (q[3] - 1.4)) / H]; };
  const vert = (p, ax, sg, id) => { const h = id * 6 + ax * 2 + (sg > 0 ? 1 : 0); let v = seen.get(h); if (v !== undefined && id >= 0) return v; v = P.length / 3; P.push(...p); U.push(...uv(ax, sg, p)); N.push(ax === 0 ? sg : 0, ax === 1 ? sg : 0, ax === 2 ? sg : 0); if (id >= 0) seen.set(h, v); return v; };
  const none = !k.g || !k.g.length; if (lod > 7 || none || (lod === 2 && (k.box || k.g.length < 3))) { const F = [[2, 1], [0, 1], [0, -1], [1, 1]]; if (lod === 9 || (none && lod < 2)) F.push([2, -1], [1, -1]); for (const [ax, sg] of F) { const u = (ax + 1) % 3, w = (ax + 2) % 3, c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => { const p = [0, 0, 0]; p[ax] = sg > 0 ? hi[ax] : lo[ax]; p[u] = a ? hi[u] : lo[u]; p[w] = b ? hi[w] : lo[w]; return vert(p, ax, sg, -1); }); if (sg > 0) I.push(c[0], c[1], c[2], c[0], c[2], c[3]); else I.push(c[0], c[2], c[1], c[0], c[3], c[2]); } }
  else {
    const [o, nv, nt] = k.g[Math.min(lod, k.g.length - 1)], Q = new Uint16Array(BUF, o, nv * 3), T = new Uint16Array(BUF, o + nv * 6, nt * 3), pt = (i) => [0, 1, 2].map((a) => lo[a] + Q[i * 3 + a] / 65535 * (hi[a] - lo[a]));
    for (let t = 0; t < nt * 3; t += 3) { const a = pt(T[t]), b = pt(T[t + 1]), c = pt(T[t + 2]), e = [0, 1, 2].map((x) => b[x] - a[x]), f = [0, 1, 2].map((x) => c[x] - a[x]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], A = n.map(Math.abs), ax = A[2] >= A[0] && A[2] >= A[1] ? 2 : A[0] >= A[1] ? 0 : 1, sg = n[ax] < 0 ? -1 : 1; if (A[ax] < 1e-10) continue; I.push(vert(a, ax, sg, T[t]), vert(b, ax, sg, T[t + 1]), vert(c, ax, sg, T[t + 2])); }
  }
  SH.set(key, s = { P, U, N, I }); return s;
}

/* ------------------------------------------- what stands where ------------------------------------------- */
const FLOOR = /^(fridge|washer|stove|copier|vending|arcade|generator|tv_wood|tv_crt|radiator|wh_load_[abc]|guitar_amp|air_con|printer_3d)$/, PACK = /^(bx_|ct_|cardboard|wh_tote)/, FLATISH = /^(server_1u|power_strip|router|soundbar|scanner|motherboard|graphics_card)$/;
/** Fill four bays of one half of a rack. Every kind gets its turn, so no two racks look alike. */
function fill(R, half, used) {
  const L = [], lv = LEVELS[half], put = (k, x, y, z, ry = 0) => { if (L.length < MAXI) L.push({ k, x: x - (k.lo[0] + k.hi[0]) / 2, y: y - k.lo[1], z, ry }); };
  lv.forEach((y, l) => {
    const next = l + 1 < lv.length ? lv[l + 1] : half ? 14.35 : SPLIT, H = next - y - 0.17, deck = y + 0.002;
    for (let b = 0; b < 4; b++) {
      let x = -CELL / 2 + b * BAY + 0.10; const end = x + BAY - 0.20, mood = R(), floor = !half && !l, eye = !half && l > 0 && l < 4; let guard = 0;
      while (end - x > 0.10 && guard++ < 14) {
        const left = end - x, fit = KINDS.filter((k) => k.h <= H && k.w <= left && k.d <= 1.0 && (floor ? FLOOR.test(k.id) || (mood < 0.45 && k.h > 0.4) : !/^(fridge|vending|arcade|wh_load_[ab])$/.test(k.id)) && (floor || eye ? floor || !PACK.test(k.id) || mood > 0.72 : half ? (mood < 0.55 ? PACK.test(k.id) || k.id === 'wh_load_c' : k.w > 0.38) : k.w > 0.2)); if (!fit.length) break;
        let k = null, bu = 1e9; for (let t = 0; t < 5; t++) { const q = fit[R() * fit.length | 0], u = used[q.i] + R() * 0.8 + (L.length && L[L.length - 1].k === q ? 3 : 0); if (u < bu) { bu = u; k = q; } }
        const gap = k.w > 0.5 ? 0.05 : 0.030, n = Math.max(1, Math.min(Math.floor((left + gap) / (k.w + gap)), k.w < 0.14 ? 3 + (R() * 3 | 0) : k.w < 0.28 ? 2 + (R() * 2 | 0) : k.w < 0.5 ? 1 + (R() * 2 | 0) : 1)), pack = k.box && k.h < 0.5, flat = FLATISH.test(k.id), tall = pack ? 1 + (R() * Math.min(half ? 3 : 4, Math.floor(H / (k.h + 0.004))) | 0) : flat ? Math.min(3, Math.floor(H / (k.h + 0.004))) : 1, deep = L.length < 190 && k.d < 0.30 && !floor && R() < 0.45 ? 2 : 1; used[k.i] += 0.6 + n * 0.4;
        for (let i = 0; i < n; i++) { const cx = x + k.w / 2; for (let d = 0; d < deep; d++) for (let t = 0; t < tall - d; t++) put(k, cx, deck + t * (k.h + 0.003), 0.485 - k.hi[2] - d * (k.d + 0.05) - (k.d > 0.9 ? 0 : 0.02 * R()), pack || k.d > 0.85 || k.w > 0.5 ? 0 : (R() - 0.5) * 0.09); x += k.w + gap; }
        x += R() * (floor ? 0.10 : 0.07); if (!floor && R() < 0.05) x += 0.35;
      }
    }
  }); return L;
}

/* ------------------------------------------- the steel ------------------------------------------- */
function steelTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d'), R = seededRandom(5); x.fillStyle = '#8f969c'; x.fillRect(0, 0, 512, 512);
  // blue upright with its rows of holes
  x.fillStyle = '#1f4f8f'; x.fillRect(0, 0, 64, 512); x.fillStyle = 'rgba(255,255,255,.10)'; x.fillRect(4, 0, 6, 512); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(54, 0, 10, 512); for (let i = 0; i < 16; i++) for (const q of [18, 40]) { x.fillStyle = '#0b1420'; x.beginPath(); x.moveTo(q - 5, i * 32 + 8); x.lineTo(q + 5, i * 32 + 8); x.lineTo(q + 3, i * 32 + 24); x.lineTo(q - 3, i * 32 + 24); x.fill(); }
  // orange beam with a location label
  x.fillStyle = '#d9661c'; x.fillRect(64, 0, 448, 64); x.fillStyle = 'rgba(255,255,255,.14)'; x.fillRect(64, 4, 448, 7); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(64, 26, 448, 12); x.fillStyle = 'rgba(0,0,0,.30)'; x.fillRect(64, 56, 448, 8); for (const q of [150, 330]) { x.fillStyle = '#f4f4ee'; x.fillRect(q, 14, 78, 36); x.fillStyle = '#111'; for (let i = 0; i < 26; i++) if (R() < 0.6) x.fillRect(q + 6 + i * 1.6, 20, 1.2, 24); x.font = 'bold 17px Arial'; x.fillText('B4', q + 51, 38); } x.fillStyle = '#e3b31a'; x.fillRect(262, 22, 34, 18);
  // galvanised deck, seen from above and below as a grid
  x.fillStyle = '#3f464b'; x.fillRect(64, 64, 448, 256); for (let i = 0; i <= 44; i++) { x.fillStyle = '#a9b1b6'; x.fillRect(64 + i * 10.18, 64, 3, 256); } for (let i = 0; i <= 10; i++) { x.fillStyle = '#c0c8cc'; x.fillRect(64, 64 + i * 25.2, 448, 5); }
  // braces
  x.fillStyle = '#2a5fa6'; x.fillRect(64, 330, 200, 60); x.fillStyle = '#12161a'; x.fillRect(280, 330, 200, 60); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapT = THREE.RepeatWrapping; return t;
}
/** One half of four bays of steel: uprights, braces, beams and decks. ends: also the last upright. */
function steel(half, only) {
  const P = [], N = [], U = [], I = [], y0 = half ? SPLIT : 0, y1 = half ? TOP : SPLIT; const quad = (a, b, c, d, n, r) => { const o = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) N.push(...n); U.push(r[0], 1 - r[3], r[2], 1 - r[3], r[2], 1 - r[1], r[0], 1 - r[1]); I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const box = (x0, x1, a, b, z0, z1, r, f = 'xXyYzZ') => { if (f.includes('Z')) quad([x0, a, z1], [x1, a, z1], [x1, b, z1], [x0, b, z1], [0, 0, 1], r); if (f.includes('z')) quad([x1, a, z0], [x0, a, z0], [x0, b, z0], [x1, b, z0], [0, 0, -1], r); if (f.includes('X')) quad([x1, a, z1], [x1, a, z0], [x1, b, z0], [x1, b, z1], [1, 0, 0], r); if (f.includes('x')) quad([x0, a, z0], [x0, a, z1], [x0, b, z1], [x0, b, z0], [-1, 0, 0], r); if (f.includes('Y')) quad([x0, b, z1], [x1, b, z1], [x1, b, z0], [x0, b, z0], [0, 1, 0], r); if (f.includes('y')) quad([x0, a, z0], [x1, a, z0], [x1, a, z1], [x0, a, z1], [0, -1, 0], r); };
  const k = 512, blue = (h) => [2 / k, 0, 62 / k, h / 0.8], beam = [66 / k, 1 / k, 510 / k, 62 / k], deck = [66 / k, 66 / k, 510 / k, 318 / k], br = [70 / k, 335 / k, 250 / k, 385 / k], upright = (x) => {
    for (const z of [-0.47, 0.47]) box(x - 0.05, x + 0.05, y0, y1, z - 0.035, z + 0.035, blue(y1 - y0), 'xXzZ' + (half ? 'Y' : '')); if (!half) for (const z of [-0.47, 0.47]) box(x - 0.09, x + 0.09, 0, 0.012, z - 0.07, z + 0.07, br, 'xXYzZ');
    const n = 5, d = (y1 - y0 - 0.3) / n; for (let i = 0; i < n; i++) { const a = y0 + 0.15 + i * d, s = i % 2 ? -1 : 1, w = 0.024; quad([x + w, a, -0.44 * s], [x + w, a + 0.06, -0.44 * s], [x + w, a + d, 0.44 * s], [x + w, a + d - 0.06, 0.44 * s], [1, 0, 0], br); quad([x - w, a, -0.44 * s], [x - w, a + d - 0.06, 0.44 * s], [x - w, a + d, 0.44 * s], [x - w, a + 0.06, -0.44 * s], [-1, 0, 0], br); quad([x + w, a, -0.44 * s], [x + w, a + d - 0.06, 0.44 * s], [x + w, a + d, 0.44 * s], [x + w, a + 0.06, -0.44 * s], [1, 0, 0], br); quad([x - w, a, -0.44 * s], [x - w, a + 0.06, -0.44 * s], [x - w, a + d, 0.44 * s], [x - w, a + d - 0.06, 0.44 * s], [-1, 0, 0], br); }
  };
  if (only) upright(0); else for (let b = 0; b < 4; b++) { const x = -CELL / 2 + b * BAY; upright(x); for (const y of LEVELS[half]) { for (const s of [1, -1]) box(x + 0.05, x + BAY - 0.05, y - 0.115, y, s * 0.48 - 0.024, s * 0.48 + 0.024, beam, s > 0 ? 'yYZz' : 'yYz'); box(x + 0.05, x + BAY - 0.05, y - 0.03, y, -0.456, 0.456, deck, 'yY'); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}

/* ------------------------------------------- the racks of one map ------------------------------------------- */
export class Stock {
  /** runs: [{ x0, cells, z, face }] - face 1 looks to +z, -1 to -z. */
  constructor(scene, runs) {
    this.S = scene; this.g = scene.g; this.runs = runs; const mob = this.mob = !!this.g.isMobile; this.H = []; this.act = new Map(); this.free = []; this.loose = []; this.t = 0; this.q = []; this.cap = mob ? 24 : 44; this.near = mob ? 8 : 13; this.mid = mob ? 27 : 50; this.slotN = mob ? 6 : 12; this.tick = 0; this.cams = V(1e9); this.own = []; this.sub = new Map(); this.subT = 0;
  }
  build() {
    const g = this.g, mob = this.mob, NP = this.NP = mob ? 14 : 24, used = new Float32Array(KINDS.length), R = seededRandom(4711); this.pats = [0, 1].map((h) => Array.from({ length: NP }, () => fill(R, h, used)));
    let c = 0; for (const r of this.runs) for (let i = 0; i < r.cells; i++, c++) for (let h = 0; h < 2; h++) { const p = (c * 7 + (c / NP | 0) * 3 + h * 5) % NP, x = r.x0 + CELL * (i + 0.5), e = { i: this.H.length, h, p, L: this.pats[h][p], x, z: r.z, f: r.face, last: r.face > 0 ? i === r.cells - 1 : i === 0, y0: h ? SPLIT : 0, y1: h ? TOP : SPLIT, off: null, lod: -1, slot: -1, d: 1e9 }; this.H.push(e); }
    this.count = this.H.reduce((a, e) => a + e.L.length, 0); this.art(); this.solids(); this.g.stock = this; return this;
  }
  /** World place of thing i in half-rack e. */
  at(e, i, o = V()) { const q = e.L[i]; return o.set(e.x + q.x * e.f, q.y, e.z + q.z * e.f); }
  yaw(e, i) { return e.L[i].ry + (e.f > 0 ? 0 : Math.PI); }

  solids() {
    const g = this.g, R = g.RAPIER, stat = (d, x, y, z) => { const c = g.map.stat(d.setTranslation(x, y, z).setFriction(0.8).setCollisionGroups(igroups(GROUP.STATIC, 0xffff))); g.colliderInfo.set(c.handle, { type: 'static', surface: 'metal' }); };
    // one long board for every level of a row, and all uprights of a row as one shape: thousands of single boxes would slow every step
    for (const r of this.runs) { const W = CELL * r.cells, P = [], I = []; for (const L of LEVELS) for (const y of L) stat(R.ColliderDesc.cuboid(W / 2, 0.055, 0.505), r.x0 + W / 2, y - 0.055, r.z);
      for (let b = 0; b <= r.cells * 4; b++) { const q = new THREE.BoxGeometry(0.1, TOP, 1.01).toNonIndexed(), p = q.attributes.position, n0 = P.length / 3; for (let i = 0; i < p.count; i++) { P.push(p.getX(i) + b * BAY, p.getY(i), p.getZ(i)); I.push(n0 + i); } q.dispose(); } stat(R.ColliderDesc.trimesh(new Float32Array(P), new Uint32Array(I)), r.x0, TOP / 2, r.z); }
  }

  /* ------ what is drawn ------ */
  /** The stand-ins' material: shaded by depth, and able to leave out what has been taken from the shelf. */
  matter(mask) {
    const m = new THREE.MeshStandardMaterial({ map: TEX, roughness: 0.62, metalness: 0.04, flatShading: true, envMapIntensity: 0.8 }); if (!mask) return m; m.onBeforeCompile = (s) => { s.uniforms.uMask = { value: mask }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aI; uniform highp sampler2D uMask; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo=aI.y/255.; if(texelFetch(uMask,ivec2(int(aI.x+.5),int(getIndirectIndex(gl_DrawID)+.5)),0).r>.5) transformed=vec3(0.);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=vAo;'); }; m.customProgramCacheKey = () => 'stock1'; return m;
  }
  /** Darker towards the back and right under the shelf above. */
  static ao(z) { return clamp(0.50 + 0.52 * (z + 0.5), 0.34, 1); }
  art() {
    const g = this.g, land = g.map.land, n = this.H.length, mask = this.mask = new THREE.DataTexture(new Uint8Array(256 * n), 256, n, THREE.RedFormat, THREE.UnsignedByteType); mask.unpackAlignment = 1; mask.needsUpdate = true;
    // whole half-racks
    const geos = [0, 1].map((h) => this.pats[h].map((L) => this.pack(L, h))), nv = geos.flat().reduce((a, q) => a + q.attributes.position.count, 0), ni = geos.flat().reduce((a, q) => a + q.index.count, 0), M = this.mass = new THREE.BatchedMesh(n, nv, ni, this.matter(mask)); M.sortObjects = false; M.frustumCulled = false; const ids = geos.map((L) => L.map((q) => M.addGeometry(q)));
    for (const e of this.H) { const id = M.addInstance(ids[e.h][e.p]); if (id !== e.i) throw new Error('stock order'); _m.compose(_p.set(e.x - e.f * BX[0] / 2, e.y0 - 0.1, e.z - e.f * BX[2] / 2), _q.setFromAxisAngle(UP, e.f > 0 ? 0 : Math.PI), _s.set(...BX)); M.setMatrixAt(id, _m); M.setVisibleAt(id, false); } M.receiveShadow = true; land.add(M);
    // single things close by
    { const parts = KINDS.map((k) => [0, 1].map((l) => this.single(k, l))), all = parts.flat(), B = this.one = new THREE.BatchedMesh(this.slotN * MAXI, all.reduce((a, q) => a + q.attributes.position.count, 0), all.reduce((a, q) => a + q.index.count, 0), this.matter(null)); B.sortObjects = false; B.frustumCulled = false; B.receiveShadow = true; this.gid = parts.map((l) => l.map((q) => B.addGeometry(q))); for (let i = 0; i < this.slotN * MAXI; i++) { B.addInstance(this.gid[0][1]); B.setVisibleAt(i, false); B.setColorAt(i, _c.setScalar(1)); } land.add(B); this.slots = Array.from({ length: this.slotN }, (_, i) => ({ i, e: null, lod: new Uint8Array(MAXI).fill(9) })); }
    // the steel
    const st = this.steelTex = steelTexture(), sm = this.sm = new THREE.MeshStandardMaterial({ map: st, roughness: 0.48, metalness: 0.35, side: THREE.FrontSide }); this.fr = [0, 1].map((h) => { const q = new THREE.InstancedMesh(steel(h), sm, n / 2); q.count = 0; q.castShadow = q.receiveShadow = true; q.frustumCulled = false; land.add(q); return q; }); this.en = [0, 1].map((h) => { const q = new THREE.InstancedMesh(steel(h, true), sm, this.runs.length); q.count = 0; q.castShadow = q.receiveShadow = true; q.frustumCulled = false; land.add(q); return q; });
    this.far(ids); this.own.push(M.material, this.one.material, sm, st, mask);
  }
  /** One half-rack of goods in one piece, squeezed into small numbers. */
  pack(L, h, fine) {
    const P = [], U = [], A = [], I = [], y0 = (h ? SPLIT : 0) - 0.1; L.forEach((q, j) => { const s = shape(q.k, fine ? 0 : this.mob && q.k.mid === 1 && Math.max(q.k.w, q.k.h, q.k.d) < 0.3 ? 2 : q.k.mid), c = Math.cos(q.ry), d = Math.sin(q.ry), o = P.length / 4; for (let i = 0; i < s.P.length; i += 3) { const x = q.x + s.P[i] * c + s.P[i + 2] * d, z = q.z - s.P[i] * d + s.P[i + 2] * c, y = q.y + s.P[i + 1]; P.push(clamp(x / BX[0] + 0.5, 0, 1) * 65535, clamp((y - y0) / BX[1], 0, 1) * 65535, clamp(z / BX[2] + 0.5, 0, 1) * 65535, 0); A.push(j, Math.round(Stock.ao(z) * 255)); } for (const u of s.U) U.push(Math.round(u * 65535)); for (const i of s.I) I.push(o + i); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(P), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(U), 2, true)); g.setAttribute('aI', new THREE.BufferAttribute(new Uint16Array(A), 2)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1)); g.boundingBox = new THREE.Box3(V(0, 0, 0), V(1, 1, 1)); g.boundingSphere = new THREE.Sphere(V(0.5, 0.5, 0.5), 0.87); return g;
  }
  single(k, l) { const s = shape(k, l), g = new THREE.BufferGeometry(), P = new Uint16Array(s.P.length / 3 * 4); for (let i = 0, j = 0; i < s.P.length; i += 3, j += 4) { P[j] = (s.P[i] - k.lo[0]) / k.w * 65535; P[j + 1] = (s.P[i + 1] - k.lo[1]) / k.h * 65535; P[j + 2] = (s.P[i + 2] - k.lo[2]) / k.d * 65535; } g.setAttribute('position', new THREE.BufferAttribute(P, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(s.U.map((u) => Math.round(u * 65535))), 2, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(s.I), 1)); g.boundingBox = new THREE.Box3(V(0, 0, 0), V(1, 1, 1)); g.boundingSphere = new THREE.Sphere(V(0.5, 0.5, 0.5), 0.87); return g; }

  /** Photograph every pattern once; from far away a rack is that picture on a box. */
  far(ids) {
    const g = this.g, rn = g.renderer, W = 2048, cols = 6, tw = 336, th = Math.round(tw * 7.6 / CELL), n = this.NP * 2, rows = Math.ceil(n / cols), HH = Math.min(2048, Math.ceil(rows * th / 64) * 64), rt = this.rt = new THREE.WebGLRenderTarget(W, HH, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, anisotropy: 4 }), sc = new THREE.Scene(), bm = this.matter(null), basic = new THREE.MeshBasicMaterial({ map: TEX }), sb = new THREE.MeshBasicMaterial({ map: this.steelTex }), back = new THREE.Mesh(new THREE.PlaneGeometry(CELL + 1, 9), new THREE.MeshBasicMaterial({ color: '#5b6166' })), cam = new THREE.OrthographicCamera(-CELL / 2, CELL / 2, 3.8, -3.8, 0.1, 9); bm.dispose(); basic.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aI; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo=aI.y/255.;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=vAo;'); };
    back.position.z = -0.52; sc.add(back); const sv = { t: rn.getRenderTarget(), a: rn.autoClear, tm: rn.toneMapping, vp: rn.getViewport(new THREE.Vector4()), sc: rn.getScissor(new THREE.Vector4()), st: rn.getScissorTest(), sh: rn.shadowMap.enabled, c: rn.getClearColor(new THREE.Color()), al: rn.getClearAlpha() }; rn.setRenderTarget(rt); rn.toneMapping = THREE.NoToneMapping; rn.shadowMap.autoUpdate = false; rn.setClearColor('#5b6166', 1); rn.clear(); rn.autoClear = false;
    const fr = [0, 1].map((h) => new THREE.Mesh(this.fr[h].geometry, sb)), tile = []; for (let h = 0; h < 2; h++) for (let p = 0; p < this.NP; p++) { const j = h * this.NP + p, cx = (j % cols) * tw + 8, cy = (j / cols | 0) * th, me = new THREE.Mesh(this.pack(this.pats[h][p], h, true), basic), y0 = h ? SPLIT : 0; me.frustumCulled = false; me.scale.set(...BX); me.position.set(-BX[0] / 2, y0 - 0.1, -BX[2] / 2); sc.add(me, fr[h]); cam.position.set(0, y0 + 3.8 - 0.0, 5); back.position.y = y0 + 3.8; rt.viewport.set(cx, cy, tw, th); rt.scissor.set(cx, cy, tw, th); rt.scissorTest = true; rn.setRenderTarget(rt); rn.render(sc, cam); sc.remove(me, fr[h]); me.geometry.dispose(); tile.push([(cx + 1) / W, (cy + 1) / HH, (tw - 2) / W, (th - 2) / HH]); }
    rt.scissorTest = false; rt.viewport.set(0, 0, W, HH); rn.setRenderTarget(sv.t); rn.autoClear = sv.a; rn.toneMapping = sv.tm; rn.setClearColor(sv.c, sv.al); rn.shadowMap.autoUpdate = true; void sv.vp; basic.dispose(); sb.dispose(); back.geometry.dispose(); back.material.dispose(); void ids;
    const geo = (h) => { const y0 = h ? SPLIT : 0, y1 = h ? TOP : SPLIT, c = CELL / 2, P = [], N = [], U = [], I = [], q = (a, b, cc, d, nn, u) => { const o = P.length / 3; P.push(...a, ...b, ...cc, ...d); for (let i = 0; i < 4; i++) N.push(...nn); U.push(...u); I.push(o, o + 1, o + 2, o, o + 2, o + 3); }, v = (y1 - y0) / 7.6, dk = [0.002, 0.02, 0.006, 0.02, 0.006, v * 0.98, 0.002, v * 0.98]; q([-c, y0, 0.47], [c, y0, 0.47], [c, y1, 0.47], [-c, y1, 0.47], [0, 0, 1], [0, 0, 1, 0, 1, v, 0, v]); q([c, y0, 0.47], [c, y0, -0.5], [c, y1, -0.5], [c, y1, 0.47], [1, 0, 0], dk); q([-c, y0, -0.5], [-c, y0, 0.47], [-c, y1, 0.47], [-c, y1, -0.5], [-1, 0, 0], dk); q([-c, y1, 0.47], [c, y1, 0.47], [c, y1, -0.5], [-c, y1, -0.5], [0, 1, 0], [0, v * 0.97, 1, v * 0.97, 1, v, 0, v]); const G = new THREE.InstancedBufferGeometry(), B = new THREE.BufferGeometry(); void G; B.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); B.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); B.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); B.setIndex(I); return B; };
    this.tile = tile; this.im = [0, 1].map((h) => { const G = geo(h), n2 = this.H.length / 2, a = new THREE.InstancedBufferAttribute(new Float32Array(n2 * 4), 4); G.setAttribute('aT', a); const m = new THREE.MeshStandardMaterial({ map: rt.texture, roughness: 0.7, metalness: 0.05 }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aT;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv=aT.xy+uv*aT.zw;'); }; m.customProgramCacheKey = () => 'stock2'; const q = new THREE.InstancedMesh(G, m, n2); q.count = 0; q.frustumCulled = false; q.receiveShadow = true; g.map.land.add(q); this.own.push(m); return q; });
  }
  /** Which racks are drawn how, as seen from here. */
  sort(cam) {
    const c = cam.position, out = c.y < -2.5; this.show(!out); if (out) return; const L = []; for (const e of this.H) { const dx = Math.max(0, Math.abs(c.x - e.x) - CELL / 2), dy = Math.max(0, e.y0 - c.y, c.y - e.y1), dz = Math.abs(c.z - e.z) - 0.5; e.d = Math.hypot(dx, dy, Math.max(0, dz)); const front = (c.z - e.z) * e.f > 0; e.front = front; const k = e.d < this.near * (e.slot >= 0 ? 1.12 : 1) && front ? 0 : e.d < this.mid * (e.lod === 1 ? 1.06 : 1) || (e.off && e.d < this.mid * 2.2) ? 1 : 2; if (k === 0) L.push(e); e.want = k; }
    L.sort((a, b) => a.d - b.d); for (let i = this.slotN; i < L.length; i++) L[i].want = 1; for (const s of this.slots) if (s.e && s.e.want !== 0) this.drop(s); let budget = 2; for (const e of L.slice(0, this.slotN)) { if (e.slot >= 0) continue; const s = this.slots.find((q) => !q.e); if (!s || budget-- <= 0) { e.want = 1; continue; } this.take(s, e); }
    let dirty = false; for (const e of this.H) { if (e.lod === e.want) continue; if ((e.lod === 1) !== (e.want === 1)) this.mass.setVisibleAt(e.i, e.want === 1); e.lod = e.want; dirty = true; } if (dirty) this.lay(); for (const s of this.slots) if (s.e) this.fine(s, c);
  }
  lay() {
    const n = [0, 0], f = [0, 0], w = [0, 0]; for (const e of this.H) { _m.makeRotationY(e.f > 0 ? 0 : Math.PI); _m.setPosition(e.x, 0, e.z); if (e.lod === 2) { const q = this.im[e.h]; q.setMatrixAt(n[e.h], _m); q.geometry.attributes.aT.setXYZW(n[e.h]++, ...this.tile[e.h * this.NP + e.p]); } else { this.fr[e.h].setMatrixAt(f[e.h]++, _m); if (e.last) { _m.setPosition(e.x + e.f * CELL / 2, 0, e.z); this.en[e.h].setMatrixAt(w[e.h]++, _m); } } }
    for (let h = 0; h < 2; h++) { this.im[h].count = n[h]; this.im[h].instanceMatrix.needsUpdate = this.im[h].geometry.attributes.aT.needsUpdate = true; this.fr[h].count = f[h]; this.fr[h].instanceMatrix.needsUpdate = true; this.en[h].count = w[h]; this.en[h].instanceMatrix.needsUpdate = true; }
  }
  show(v) { if (this.vis === v) return; this.vis = v; for (const m of [this.mass, this.one, ...this.fr, ...this.en, ...this.im]) m.visible = v; }
  take(s, e) { s.e = e; e.slot = s.i; s.lod.fill(9); const B = this.one, o = s.i * MAXI; for (let i = 0; i < MAXI; i++) { const q = e.L[i], on = !!q && !(e.off && e.off[i]); if (q) { this.at(e, i, _p); _q.setFromAxisAngle(UP, this.yaw(e, i)); const k = q.k; _m.compose(_p, _q, _s.set(k.w, k.h, k.d)); _n.makeTranslation(k.lo[0] / k.w, k.lo[1] / k.h, k.lo[2] / k.d); B.setMatrixAt(o + i, _m.multiply(_n)); B.setColorAt(o + i, _c.setScalar(Stock.ao(q.z + 0.1))); } B.setVisibleAt(o + i, on); } }
  drop(s) { const B = this.one, o = s.i * MAXI; for (let i = 0; i < MAXI; i++) B.setVisibleAt(o + i, false); s.e.slot = -1; s.e = null; }
  fine(s, c) { const e = s.e, B = this.one, o = s.i * MAXI, r = this.mob ? 3.6 : 6; for (let i = 0; i < e.L.length; i++) { const q = e.L[i], x = e.x + q.x * e.f - c.x, y = q.y - c.y, z = e.z + q.z * e.f - c.z, l = x * x + y * y + z * z < r * r ? 0 : 1; if (l !== s.lod[i]) { s.lod[i] = l; B.setGeometryIdAt(o + i, this.gid[q.k.i][l]); } } }
  /** Take thing i off the shelf, or put it back. */
  hide(e, i, v) { (e.off ||= new Uint8Array(MAXI))[i] = v ? 1 : 0; this.mask.image.data[e.i * 256 + i] = v ? 255 : 0; this.mask.needsUpdate = true; if (e.slot >= 0) this.one.setVisibleAt(e.slot * MAXI + i, !v); }

  /* ------ turning into the real thing ------ */
  /** Bring thing i of half-rack e to life. */
  wake(e, i) {
    if (e.off && e.off[i]) return null; const g = this.g, q = e.L[i], p = this.at(e, i, V()); let o = null; try { o = g.map.addProp(q.k.id, p.x, p.y + 0.001, p.z, this.yaw(e, i), false); } catch (err) { console.warn('stock', q.k.id, err); } if (!o) return null; o.home = null; o.stock = { on: !!(o.dev && o.dev.on), e, i, p, t: g.simTime, q: { ...o.body.rotation() } }; o.body.sleep(); this.hide(e, i, true); this.act.set(e.i * 256 + i, o); if (g.net) g.net.stocked(o); return o;
  }
  /** Whatever nobody touched goes back to being a stand-in. */
  rest(o) { const { e, i } = o.stock; this.act.delete(e.i * 256 + i); o.stock = null; this.g.map.removeProp(o); this.hide(e, i, false); }
  still(o) { const s = o.stock, b = o.body; if (!b.isValid() || o.ds || o.decals || o.held || o.heldBy || o.frozen || (o.dev && ((o.dev.on && !o.stock.on) || o.dev.used))) return false; const t = b.translation(), r = b.rotation(); return Math.hypot(t.x - s.p.x, t.y - s.p.y, t.z - s.p.z) < 0.02 && Math.abs(r.x * s.q.x + r.y * s.q.y + r.z * s.q.z + r.w * s.q.w) > 0.9995; }
  /** How far the camera can be from o along d before it is inside a rack. */
  room(o, d, max) { let best = max; for (const r of this.runs) { let a = 0, b = best; for (const [l, h, p, q] of [[r.x0 - 0.1, r.x0 + CELL * r.cells + 0.1, o.x, d.x], [0, TOP, o.y, d.y], [r.z - 0.62, r.z + 0.62, o.z, d.z]]) { if (Math.abs(q) < 1e-6) { if (p < l || p > h) { a = 2; b = 1; } continue; } let t0 = (l - p) / q, t1 = (h - p) / q; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); } if (a < b && a > 0) best = Math.min(best, a); } return best; }
  /** What stood on top of something that is gone falls. */
  over(k) { const e = this.H[k >> 8], a = e && e.L[k & 255]; if (!a) return; const top = a.y + a.k.hi[1]; e.L.forEach((q, i) => { if (q === a || Math.abs(q.y + q.k.lo[1] - top) > 0.06 || Math.abs(q.x - a.x) > (q.k.w + a.k.w) * 0.48 || Math.abs(q.z - a.z) > (q.k.d + a.k.d) * 0.48) return; const o = this.act.get(e.i * 256 + i) || this.wake(e, i); if (o && o.body.isValid()) o.body.wakeUp(); }); }
  /** What stands within r of a point, nearest first. */
  around(p, r, max = 40) {
    const L = []; for (const e of this.H) { if (Math.abs(p.x - e.x) > CELL / 2 + r || Math.abs(p.z - e.z) > 0.55 + r || p.y < e.y0 - r || p.y > e.y1 + r) continue; for (let i = 0; i < e.L.length; i++) { if (e.off && e.off[i]) continue; const q = e.L[i], x = Math.max(0, Math.abs(e.x + q.x * e.f - p.x) - q.k.w / 2), y = Math.max(0, q.y + q.k.lo[1] - p.y, p.y - q.y - q.k.hi[1]), z = Math.max(0, Math.abs(e.z + q.z * e.f - p.z) - q.k.d / 2), d = Math.hypot(x, y, z); if (d < r) L.push([d, e, i]); } } L.sort((a, b) => a[0] - b[0]); return L.length > max ? L.slice(0, max) : L;
  }
  /** Before a shot or a grab: anything on the shelves in its way has to be there. True if something changed. */
  ray(o, d, max = 400) {
    if (!this.ready) return false; for (const [p] of [...this.sub]) { const t = p.group.position, x = t.x - o.x, y = t.y - o.y, z = t.z - o.z, k = Math.max(0, x * d.x + y * d.y + z * d.z), q = p.size.length() / 2 + 0.1; if (k < max && Math.hypot(x - d.x * k, y - d.y * k, z - d.z * k) < q) this.swap(p, false); } const inv = [1 / d.x, 1 / d.y, 1 / d.z], slab = (x0, x1, y0, y1, z0, z1) => { let a = 0, b = max; for (const [l, h, oo, iv] of [[x0, x1, o.x, inv[0]], [y0, y1, o.y, inv[1]], [z0, z1, o.z, inv[2]]]) { let t0 = (l - oo) * iv, t1 = (h - oo) * iv; if (t0 !== t0 || t1 !== t1) { if (oo < l || oo > h) return -1; continue; } if (t0 > t1) { const t = t0; t0 = t1; t1 = t; } if (t0 > a) a = t0; if (t1 < b) b = t1; if (a > b) return -1; } return a; }; const hit = [];
    for (const e of this.H) { if (slab(e.x - CELL / 2, e.x + CELL / 2, e.y0, e.y1, e.z - 0.55, e.z + 0.55) < 0) continue; for (let i = 0; i < e.L.length; i++) { if (e.off && e.off[i]) continue; const q = e.L[i], k = q.k, x = e.x + q.x * e.f, z = e.z + q.z * e.f, cx = (k.lo[0] + k.hi[0]) / 2 * e.f, cz = (k.lo[2] + k.hi[2]) / 2 * e.f, t = slab(x + cx - k.w / 2, x + cx + k.w / 2, q.y + k.lo[1], q.y + k.hi[1], z + cz - k.d / 2, z + cz + k.d / 2); if (t >= 0) hit.push([t, e, i]); } }
    if (!hit.length) return false; hit.sort((a, b) => a[0] - b[0]); for (const [, e, i] of hit.slice(0, 2)) this.wake(e, i); this.g.world.updateSceneQueries ? this.g.world.updateSceneQueries() : this.g.world.propagateModifiedBodyPositionsToColliders(); return true;
  }
  blast(p, power, r) {
    if (!this.ready) return; for (const [q] of [...this.sub]) if (q.group.position.distanceTo(p) < r + 1) this.swap(q, false); const X = this.g.destruction, n = this.mob ? 14 : 34; this.around(p, r, 400).forEach(([d, e, i], k) => { if (k < n) { const o = this.wake(e, i); if (o) o.body.wakeUp(); } else if (d < r * 0.7) { const at = this.at(e, i); this.hide(e, i, true); if (k < n + 24 && X && X.bits) X.bits.burst('scrap', 4, at, V(at.x - p.x, at.y - p.y + 1, at.z - p.z).normalize().multiplyScalar(3 + power * 2), 2, 0.05, PACK.test(e.L[i].k.id) ? '#a98455' : '#6d7278', 0.6); } });
  }

  /* ------ loose things far off ------ */
  /** One light mesh for a whole prop: from the picture of the goods, or its parts in plain colours. */
  light(kind) {
    this.lg ||= new Map(); if (this.lg.has(kind)) return this.lg.get(kind); const k = KINDS.find((q) => q.id === kind); let o = null; if (k) { const s = shape(k, 1), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(s.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(s.U, 2)); g.setIndex(s.I); o = [g, this.lm ||= this.matter(null)]; }
    else { const d = merged(kind); if (d) { const P = [], N = [], C = [], c = new THREE.Color(); for (const p of d.parts) { const m = assetMaterial(p.key), sp = assetSpec(p.key), g = p.geo, a = g.attributes, n = g.index ? g.index.count : a.position.count; if (!m || (sp && sp.alpha !== undefined)) continue; c.copy(m.color); if (m.map) c.multiplyScalar(0.72); for (let i = 0; i < n; i++) { const j = g.index ? g.index.getX(i) : i, w = a.color ? a.color.getX(j) : 1; P.push(a.position.getX(j), a.position.getY(j), a.position.getZ(j)); N.push(a.normal.getX(j), a.normal.getY(j), a.normal.getZ(j)); C.push(c.r * w, c.g * w, c.b * w); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); o = [g, this.lc ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 })]; } }
    this.lg.set(kind, o); return o;
  }
  swap(p, on) { const m = this.sub.get(p); if (on) { if (m) return; const o = this.light(p.kind); if (!o) return; const e = new THREE.Mesh(o[0], o[1]); e.position.copy(p.group.position); e.quaternion.copy(p.group.quaternion); e.receiveShadow = true; this.g.map.land.add(e); p.group.visible = false; this.sub.set(p, e); } else if (m) { m.removeFromParent(); this.sub.delete(p); p.group.visible = true; } }
  thin(cam) {
    const c = cam.position, a = this.mob ? 7 : 12, b = this.mob ? 5 : 8, P = this.g.map.props, now = this.g.simTime; for (const [p] of this.sub) if (!p.body.isValid() || !P.includes(p)) this.swap(p, false); for (const p of P) { const w = this.sub.has(p); if (!p.meta || p.veh || p.car || p.machine || p.frag || p.carBit || p.paper || p.sheet || p.still) continue; const t = p.group.position, d = Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z), ok = d > (a + b * p.size.length()) * (w ? 0.93 : 1) && !p.ds && !p.held && !p.heldBy && !p.decals && !(p.dev && p.dev.on) && p.body.isValid() && p.body.isSleeping(); if (ok !== w) this.swap(p, ok); } void now;
  }

  /* ------ every frame ------ */
  update(dt, cam) {
    if (!this.ready) return; const g = this.g; this.tick -= dt; const moved = cam.position.distanceToSquared(this.cams) > 1.2; if (this.tick <= 0 || moved) { this.tick = 0.3; this.cams.copy(cam.position); this.sort(cam); } this.t -= dt; if (this.t > 0) return; this.t = this.mob ? 0.12 : 0.08; if ((this.subT -= 1) <= 0) { this.subT = 3; this.thin(cam); }
    // who is near enough to touch something
    const Q = [], P = g.player.position, V_ = g.vehicles; if (!V_.driving) Q.push([_p.set(P.x, P.y + 1.0, P.z).clone(), 2.15]); for (const c of V_.cars.list) if (c.body.isValid() && !c.body.isSleeping()) { const l = c.S.L / 2, f = c.fw || [0, 0, 1], t = c.body.translation(); if (Math.abs(t.z) < 13 && Math.abs(t.x) < 66) continue; for (const s of [1, 0, -1]) Q.push([V(t.x + f[0] * l * s * 0.8, t.y + 1 + (s > 0 && c.isLift ? c.up1 : 0), t.z + f[2] * l * s * 0.8), 1.5]); } if (g.tools && g.tools.held && g.tools.held.body) { const b = g.tools.held.body; if (b.isValid && b.isValid()) { const t = b.translation(); Q.push([V(t.x, t.y, t.z), 1.0]); } }
    for (const o of this.act.values()) { if (Q.length > (this.mob ? 6 : 12)) break; if (o.body.isValid() && !o.body.isSleeping() && o.stock) { const v = o.body.linvel(); if (Math.hypot(v.x, v.y, v.z) > 0.7) { const t = o.body.translation(); Q.push([V(t.x, t.y, t.z), Math.max(o.size.x, o.size.y, o.size.z) * 0.6 + 0.1]); } } }
    this.Q = Q; let budget = this.mob ? 1 : 2; if (this.act.size >= this.cap) this.retire(true); for (const [p, r] of Q) { if (budget <= 0 || this.act.size >= this.cap + 12) break; for (const [, e, i] of this.around(p, r, budget)) { this.wake(e, i); if (--budget <= 0) break; } }
    this.retire(false);
  }
  /** Send a few forgotten things back to the shelf; what fell off it is loose from now on. */
  retire(hard) {
    const g = this.g, c = g.camera.position; let n = hard ? 6 : 2, far = null, fd = 0; for (const [k, o] of this.act) { if (!o.body.isValid() || !g.map.props.includes(o)) { this.act.delete(k); this.over(k); continue; } const t = o.body.translation(); let d = 1e9; for (const [p, r] of this.Q || []) d = Math.min(d, Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) - r); const ok = this.still(o); if (!ok && Math.hypot(t.x - o.stock.p.x, t.y - o.stock.p.y, t.z - o.stock.p.z) > 0.6) { this.act.delete(k); o.stock = null; this.loose.push(o); this.over(k); continue; } if (ok && d > 1.6 && g.simTime - o.stock.t > 1.5 && n > 0) { this.rest(o); n--; } else if (ok && d > fd) { fd = d; far = o; } } if (hard && far && this.act.size >= this.cap) this.rest(far);
    const lim = this.mob ? 40 : 90; if (this.loose.length > lim) { let b = -1, bd = 14; this.loose.forEach((o, i) => { if (!o.body.isValid()) { b = i; bd = 1e9; return; } const d = Math.hypot(o.body.translation().x - c.x, o.body.translation().z - c.z); if (d > bd && !o.held && !o.heldBy) { bd = d; b = i; } }); if (b >= 0) { const o = this.loose.splice(b, 1)[0]; if (o.body.isValid() && g.map.props.includes(o)) g.map.removeProp(o); } }
  }
  /** New goods arrive: fill gaps nobody is looking at. */
  refill(n = 30) { const c = this.g.camera.position; for (const e of this.H) { if (!e.off || e.d < 26 || (e.front && e.d < 45 && Math.abs(c.z - e.z) < 6)) continue; for (let i = 0; i < e.L.length && n > 0; i++) if (e.off[i] && !this.act.has(e.i * 256 + i)) { this.hide(e, i, false); n--; } if (!e.off.some((v) => v)) e.off = null; if (n <= 0) return; } }
  /** A random kind that somebody could carry. */
  static pick(max = 0.7, re = null) { for (let t = 0; t < 60; t++) { const k = KINDS[Math.random() * KINDS.length | 0]; if (Math.max(k.w, k.h, k.d) < max && (!re || !re.test(k.id))) return k.id; } return 'vcr'; }
  dispose() { this.ready = false; if (this.g.stock === this) this.g.stock = null; for (const [p] of [...this.sub]) this.swap(p, false); for (const o of (this.lg || new Map()).values()) if (o) o[0].dispose(); for (const m of [this.lm, this.lc]) if (m) m.dispose(); this.act.clear(); this.loose = []; for (const m of [this.mass, this.one, ...this.fr, ...this.en, ...this.im]) { m.removeFromParent(); if (m.dispose) m.dispose(); m.geometry.dispose(); } this.rt.dispose(); for (const o of this.own) o.dispose(); }
}
void P2; void rand; void assetSpec;
