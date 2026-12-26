// The scrapyard: junk aircraft put together from their sections, junk cars, and the machines that eat them.
import * as THREE from 'three';
import { loadMoreAssets, aliasAsset, assetDef, assetIds, assetMaterial, assetTexture, dsMaterial, makeAssetGroup, isInside, isSeeThrough } from './assets.js';
import { MAP, GROUP, igroups, rand, clamp } from './map.js';
import { Device, KINDS } from './devices.js';
import * as M from './meshops.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), _a = V(), _b = V(), _q = new THREE.Quaternion();
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

/* ---------------------------------------- liveries ---------------------------------------- */

const SERIF = 'Georgia, "Times New Roman", serif', SANS = 'Arial, Helvetica, sans-serif';
/** top / belly: hull colours; split: height of the belly line (0..1); bands: [from, to, colour] up the hull; fin: colour; mark: what is on it. */
const LIV = {
  ba: { n: 'BRITISH AIRWAYS', top: '#eceef0', belly: '#142a55', split: 0.40, fin: '#142a55', mark: 'waves', ink: '#142a55', font: SERIF },
  anz: { n: 'AIR NEW ZEALAND', top: '#f0f1ee', belly: '#c9cdcf', split: 0.30, bands: [[0.30, 0.335, '#0d7f86']], fin: '#0d6f7b', mark: 'curl', ink: '#0b3c5a' },
  sq: { n: 'SINGAPORE AIRLINES', top: '#f1f1ee', belly: '#b9bec4', split: 0.32, bands: [[0.40, 0.47, '#14264f'], [0.475, 0.50, '#e3a72f'], [0.505, 0.53, '#d9812c']], fin: '#14264f', mark: 'gold', ink: '#14264f' },
  white: { n: '', top: '#eceae4', belly: '#d4d3cf', split: 0.3, fin: '#e8e6e0' },
  fedex: { n: 'FedEx', top: '#4b2a86', belly: '#ecebe8', split: 0.52, bands: [[0.52, 0.55, '#e8741c']], fin: '#4b2a86', mark: 'text', ink: '#ffffff', big: 1.5 },
  lhc: { n: 'Lufthansa Cargo', top: '#f0f0ec', belly: '#9a9ea3', split: 0.33, fin: '#12234f', mark: 'disc', ink: '#12234f' },
  lh: { n: 'Lufthansa', top: '#f0f0ec', belly: '#9a9ea3', split: 0.33, fin: '#12234f', mark: 'disc', ink: '#12234f' },
  evergreen: { n: 'EVERGREEN INTERNATIONAL', top: '#eef0ea', belly: '#1f6b3a', split: 0.42, bands: [[0.42, 0.46, '#8fbf3f']], fin: '#1f6b3a', mark: 'bar', ink: '#1f6b3a' },
  atlas: { n: 'ATLAS AIR', top: '#eff0ee', belly: '#aeb3b8', split: 0.3, fin: '#1d3f8c', mark: 'globe', ink: '#1d3f8c' },
  southern: { n: 'SOUTHERN AIR', top: '#eeeeea', belly: '#c9cac8', split: 0.3, bands: [[0.3, 0.33, '#1a1b1e']], fin: '#1a1b1e', mark: 'chev', ink: '#1a1b1e' },
  eva: { n: 'EVA AIR CARGO', top: '#f0f1ec', belly: '#0f6a45', split: 0.40, bands: [[0.40, 0.43, '#e58a25']], fin: '#0f6a45', mark: 'globe', ink: '#0f6a45' },
  klm: { n: 'KLM', top: '#2a93cf', belly: '#d8dcde', split: 0.43, bands: [[0.43, 0.48, '#17407c'], [0.48, 0.505, '#f2f2f0']], fin: '#f0f1f0', mark: 'text', ink: '#ffffff', markInk: '#2a93cf', big: 1.4 },
  ana: { n: 'ANA', top: '#f0f1f0', belly: '#b9bfc6', split: 0.34, bands: [[0.36, 0.45, '#15307c'], [0.46, 0.485, '#2d86c9']], fin: '#15307c', mark: 'text', ink: '#15307c', markInk: '#ffffff' },
  thai: { n: 'THAI', top: '#f1f0ec', belly: '#bcbec4', split: 0.32, bands: [[0.38, 0.43, '#5a2a82'], [0.435, 0.46, '#c04a8f'], [0.465, 0.485, '#d9a53a']], fin: '#5a2a82', mark: 'curl', ink: '#5a2a82' },
  martin: { n: 'MARTINAIR CARGO', top: '#f1f0ec', belly: '#c3c6c8', split: 0.3, bands: [[0.36, 0.40, '#c8202a']], fin: '#f1f0ec', mark: 'stripes', ink: '#c8202a' },
  world: { n: 'WORLD', top: '#eef0f0', belly: '#1b3f77', split: 0.36, bands: [[0.36, 0.385, '#c8202a']], fin: '#1b3f77', mark: 'globe', ink: '#1b3f77' },
  delta: { n: 'DELTA', top: '#efeeea', belly: '#b4b8bc', split: 0.3, bands: [[0.34, 0.41, '#16265c'], [0.415, 0.435, '#c0212f']], fin: '#efeeea', mark: 'tri', ink: '#16265c' },
  tristar: { n: '', top: '#efece4', belly: '#a9adb1', split: 0.3, bands: [[0.36, 0.40, '#b5642a'], [0.41, 0.44, '#d9a044'], [0.45, 0.47, '#7a2f22']], fin: '#efece4', mark: 'stripes', markInk: '#b5642a' },
  twa: { n: 'TWA', top: '#f0eee8', belly: '#b9bcc0', split: 0.3, bands: [[0.36, 0.43, '#b31f28'], [0.45, 0.47, '#b31f28']], fin: '#b31f28', mark: 'text', ink: '#b31f28', markInk: '#f3f1ec' },
  united: { n: 'UNITED', top: '#59616d', belly: '#1b2b52', split: 0.44, bands: [[0.44, 0.455, '#c8323a'], [0.46, 0.47, '#d9882c']], fin: '#1b2b52', mark: 'bar', ink: '#f1f1f1' },
  navy: { n: '', top: '#eceeee', belly: '#c5c9cc', split: 0.3, fin: '#13233f', mark: 'leaf' },
  usaf: { n: 'U.S. AIR FORCE', top: '#7d858c', belly: '#737b82', split: 0.35, fin: '#7d858c', mark: 'code', ink: '#3b4148', old: 1 },
  gold: { n: '', top: '#efede6', belly: '#d9d7d0', split: 0.3, bands: [[0.44, 0.49, '#a8842f'], [0.50, 0.52, '#22345a']], fin: '#efede6', mark: 'bar', markInk: '#a8842f' },
  red: { n: 'AIR CARGO', top: '#efeee9', belly: '#aeb2b5', split: 0.32, bands: [[0.32, 0.36, '#a5261f']], fin: '#a5261f', mark: 'chev', ink: '#a5261f' },
};

function paintLivery(id, air, w, seed) {
  const L = LIV[id], h = w / 2, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), R = seeded(seed * 7919 + 13), row = h / 4;
  for (let s = 0; s < 2; s++) { // the left side is the lowest strip of the picture, the right side lies above it
    const y0 = h - row * (s + 1), Y = (v) => y0 + row * (1 - v), left = s === 0, X = (u) => (left ? u : 1 - u) * w;
    x.save(); x.beginPath(); x.rect(0, y0, w, row); x.clip();
    x.fillStyle = L.top; x.fillRect(0, y0, w, row); x.fillStyle = L.belly; x.fillRect(0, Y(L.split), w, row); for (const [a, b, col] of L.bands || []) { x.fillStyle = col; x.fillRect(0, Y(b), w, (b - a) * row + 0.7); }
    // the colour of the fin sweeps down over the tail
    if (L.fin !== L.top) { const f0 = air.fin[0] / air.L, g = [X(f0 - 0.015), X(f0 + 0.09)]; x.fillStyle = L.fin; x.beginPath(); x.moveTo(g[0], y0 - 1); x.lineTo(X(1.01), y0 - 1); x.lineTo(X(1.01), Y(0.42)); x.lineTo(g[1], Y(0.5)); x.closePath(); x.fill(); }
    if (L.n) { const px = row * 0.21 * (L.big || 1) * (air.type.startsWith('b74') ? 0.8 : 1), at = air.type.startsWith('b74') ? 0.30 : 0.16; x.fillStyle = L.ink || '#223'; x.font = `${L.font === SERIF ? '' : 'bold '}${px}px ${L.font || SANS}`; x.textBaseline = 'middle'; x.textAlign = left ? 'left' : 'right'; const ty = Y(air.type.startsWith('b74') ? 0.70 : 0.83); x.fillText(L.n, X(at), ty, w * 0.42); }
    x.fillStyle = L.ink || '#333'; x.font = `bold ${row * 0.085}px ${SANS}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(`N${100 + Math.floor(R() * 800)}${'KSTUW'[Math.floor(R() * 5)]}`, X(0.80), Y(0.58));
    const Z = (z) => X(z / air.L), H = (y) => Y((y - air.y0) / (air.y1 - air.y0)); x.lineWidth = Math.max(1, w / 1100); if (air.rad) { x.fillStyle = 'rgba(70,74,80,.13)'; x.fillRect(Math.min(X(0), Z(air.rad)), y0, Math.abs(Z(air.rad) - X(0)), row); x.strokeStyle = 'rgba(40,42,46,.55)'; x.beginPath(); x.moveTo(Z(air.rad), y0); x.lineTo(Z(air.rad), y0 + row); x.stroke(); }
    for (const [a, b] of air.dr || []) { const p = Math.min(Z(a), Z(b)) + w * 0.0006, q = Math.abs(Z(b) - Z(a)) - w * 0.0012, t = H(air.fl + 1.92), u = H(air.fl - 0.02); x.strokeStyle = 'rgba(44,46,52,.8)'; x.beginPath(); x.roundRect(p, t, q, u - t, q * 0.18); x.stroke(); x.strokeStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.roundRect(p - x.lineWidth * 1.2, t - x.lineWidth * 1.2, q + x.lineWidth * 2.4, u - t + x.lineWidth * 2.4, q * 0.22); x.stroke(); x.fillStyle = 'rgba(60,62,68,.8)'; x.fillRect(p + q * 0.68, H(air.fl + 1.02), q * 0.18, x.lineWidth * 1.5); }
    // years in the sun: washed-out patches, streaks under the seams, dust along the belly
    for (let i = 0; i < 26; i++) { const u = R() * w, v = y0 + R() * row, r = row * (0.1 + R() * 0.4), g = x.createRadialGradient(u, v, 0, u, v, r); g.addColorStop(0, `rgba(238,230,212,${0.05 + R() * 0.09})`); g.addColorStop(1, 'rgba(238,230,212,0)'); x.fillStyle = g; x.fillRect(u - r, v - r, r * 2, r * 2); }
    for (let i = 0; i < 90; i++) { const u = R() * w, v = Y(0.2 + R() * 0.7), l = row * (0.05 + R() * 0.3), g = x.createLinearGradient(0, v, 0, v + l); g.addColorStop(0, `rgba(62,52,40,${0.10 + R() * 0.16})`); g.addColorStop(1, 'rgba(62,52,40,0)'); x.fillStyle = g; x.fillRect(u, v, 0.8 + R() * 2.4, l); }
    const g = x.createLinearGradient(0, Y(0.34), 0, Y(0)); g.addColorStop(0, 'rgba(150,120,84,0)'); g.addColorStop(1, 'rgba(150,120,84,.42)'); x.fillStyle = g; x.fillRect(0, y0, w, row); x.restore();
  }
  for (let s = 0; s < 2; s++) {
    const left = s === 0, x0 = left ? 0 : w / 2, W = w / 2, H = h / 2, X = (u) => x0 + (left ? u : 1 - u) * W, ink = L.markInk || (L.fin === '#f0f1f0' || L.fin === L.top ? L.ink || '#345' : '#f2f1ec');
    x.save(); x.beginPath(); x.rect(x0, 0, W, H); x.clip(); x.fillStyle = L.fin; x.fillRect(x0, 0, W, H); const cx = X(0.60), cy = H * 0.42, r = H * 0.17; x.fillStyle = x.strokeStyle = ink;
    switch (L.mark) {
      case 'disc': x.fillStyle = '#e8a91c'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.strokeStyle = '#12234f'; x.lineWidth = r * 0.1; for (const k of [0.78]) { x.beginPath(); x.arc(cx, cy, r * k, 0, 7); x.stroke(); } break;
      case 'globe': x.fillStyle = '#d9a72c'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.strokeStyle = L.fin; x.lineWidth = r * 0.07; for (const k of [0.35, 0.72]) { x.beginPath(); x.ellipse(cx, cy, r * k, r, 0, 0, 7); x.stroke(); } for (const k of [-0.45, 0, 0.45]) { x.beginPath(); x.moveTo(cx - r, cy + r * k); x.lineTo(cx + r, cy + r * k); x.stroke(); } break;
      case 'waves': for (let i = 0; i < 4; i++) { x.fillStyle = ['#c22330', '#f0f0ee', '#24468c', '#f0f0ee'][i]; x.beginPath(); const y = H * (0.18 + i * 0.13); x.moveTo(x0, y); x.bezierCurveTo(x0 + W * 0.35, y - H * 0.12, x0 + W * 0.65, y + H * 0.14, x0 + W, y - H * 0.04); x.lineTo(x0 + W, y + H * 0.09); x.bezierCurveTo(x0 + W * 0.65, y + H * 0.22, x0 + W * 0.35, y - H * 0.03, x0, y + H * 0.1); x.fill(); } break;
      case 'curl': x.lineWidth = r * 0.26; x.lineCap = 'round'; x.beginPath(); for (let a = 0; a < 9; a += 0.2) { const q = r * (0.15 + a * 0.11), px = cx + Math.cos(a) * q * (left ? 1 : -1), py = cy + Math.sin(a) * q; if (a) x.lineTo(px, py); else x.moveTo(px, py); } x.stroke(); break;
      case 'gold': x.fillStyle = '#e3a72f'; x.beginPath(); x.moveTo(X(0.35), H * 0.62); x.quadraticCurveTo(X(0.55), H * 0.2, X(0.85), H * 0.16); x.quadraticCurveTo(X(0.66), H * 0.34, X(0.72), H * 0.6); x.quadraticCurveTo(X(0.58), H * 0.46, X(0.35), H * 0.62); x.fill(); break;
      case 'stripes': for (let i = 0; i < 4; i++) { x.fillStyle = L.markInk || '#c8202a'; x.fillRect(x0, H * (0.12 + i * 0.12), W, H * (0.075 - i * 0.013)); } break;
      case 'chev': x.beginPath(); x.moveTo(X(0.2), H * 0.62); x.lineTo(X(0.95), H * 0.2); x.lineTo(X(0.95), H * 0.36); x.lineTo(X(0.2), H * 0.78); x.fill(); break;
      case 'bar': x.fillRect(x0, H * 0.40, W, H * 0.07); x.fillRect(x0, H * 0.50, W, H * 0.03); break;
      case 'tri': x.fillStyle = '#16265c'; x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy + r * 0.8); x.lineTo(cx, cy + r * 0.3); x.fill(); x.fillStyle = '#c0212f'; x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx - r, cy + r * 0.8); x.lineTo(cx, cy + r * 0.3); x.fill(); break;
      case 'leaf': x.fillStyle = 'rgba(170,52,52,.55)'; x.beginPath(); for (let i = 0; i <= 22; i++) { const a = i / 22 * Math.PI * 2, q = r * 1.2 * (i % 2 ? 0.5 : 1); const px = cx + Math.sin(a) * q, py = cy - Math.cos(a) * q; if (i) x.lineTo(px, py); else x.moveTo(px, py); } x.fill(); break;
      case 'code': x.fillStyle = '#3b4148'; x.font = `bold ${H * 0.10}px ${SANS}`; x.textAlign = 'center'; x.fillText(`${60 + Math.floor(R() * 30)}-0${100 + Math.floor(R() * 800)}`, cx, cy); x.strokeStyle = '#3b4148'; break;
      case 'text': x.font = `bold ${H * 0.16}px ${SANS}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(L.n, cx, cy, W * 0.5); break;
      default: }
    for (let i = 0; i < 40; i++) { const u = x0 + R() * W, v = R() * H * 0.8, l = H * (0.05 + R() * 0.3), g = x.createLinearGradient(0, v, 0, v + l); g.addColorStop(0, `rgba(70,60,48,${0.08 + R() * 0.14})`); g.addColorStop(1, 'rgba(70,60,48,0)'); x.fillStyle = g; x.fillRect(u, v, 1 + R() * 3, l); }
    x.restore();
  }
  return c;
}
/** Airline colours with rivets, seams and grime laid over them on their own coordinates. */
function liveryMaterial(canvas, aniso, rough = 0.42) {
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = aniso; map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const T = assetTexture('aero'), n = T.n.clone(); n.channel = 1; n.wrapS = n.wrapT = THREE.RepeatWrapping; n.needsUpdate = true;
  const make = (side) => { const m = new THREE.MeshStandardMaterial({ map, normalMap: n, normalScale: new THREE.Vector2(0.7, 0.7), roughness: rough, metalness: 0.2, vertexColors: true, side }); m.shadowSide = THREE.DoubleSide;
    m.onBeforeCompile = (sh) => { sh.uniforms.uAero = { value: T.c }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uAero;').replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(vec3(1.0), texture2D(uAero, vNormalMapUv).rgb * 1.18, 0.75);'); }; m.customProgramCacheKey = () => 'livery'; return m; };
  const m = make(THREE.FrontSide); m.userData.ds = make(THREE.DoubleSide); return m;
}

/* ---------------------------------------- aircraft ---------------------------------------- */

const CARS = ['ford_contour', 'ford_escort_wagon', 'ford_laser', 'ford_windstar', 'ford_festiva_glxi', 'ford_escort_gti', 'ford_falcon_ute', 'ford_galaxy', 'ford_transit', 'ford_econovan', 'ford_falcon_gt', 'ford_festiva_trio'];
const JUNK = ['#6d2f28', '#3f5872', '#7c7a70', '#2f4a39', '#8c6b34', '#9da3a6', '#3a3c40', '#74464a', '#4b6d74', '#b0a58c'];
const PAINTS = ['car_paint', 'car_red', 'car_blue', 'car_white', 'car_green', 'car_yellow', 'car_brown', 'car_black', 'car_teal', 'car_rust', 'car_orange'];
const SKIN = /^(crown|left|belly|right)(\d+)/;
/** Bites a seam takes before it goes, and roughly how many of its own weights it can hold out on a lever. */
const JOINT = { nose: 3, s0: 4, s1: 4, tail: 4, fin: 3, stab: 2, wing0: 4, wing1: 3, eng: 2, teng: 2, intake: 2 }, HOLD = { nose: 2.4, s0: 2.6, s1: 2.6, tail: 2.4, fin: 5, stab: 4, wing0: 4, wing1: 3.2, eng: 7, teng: 6, intake: 5 };
const stem = (n) => n.replace(/^(wing\d)[LR]$/, '$1').replace(/^(t?eng)\d[LR]?$/, '$1').replace(/^(stab)[LR]$/, '$1');

class Plane {
  constructor(yard, o) {
    this.Y = yard; this.g = yard.game; Object.assign(this, { type: o.type, liv: o.liv, x: o.x, z: o.z, yaw: o.yaw || 0 }); this.q = new THREE.Quaternion().setFromAxisAngle(UP, this.yaw); this.S = new Map(); this.links = []; this.ready = false; this.touched = false; this.queue = [];
    const P = assetIds(), t = o.type, skip = new Set(o.skip || []), get = (n) => { for (const k of t === 'b742' ? ['b742', 'b744'] : [t]) if (P.includes(`${k}_${n}`)) return `${k}_${n}`; return null; };
    const add = (name, id) => { if (!id || skip.has(name)) return false; const a = assetDef(id).meta.air, off = V(...a.off); this.S.set(name, { name, id, pos: off.clone().applyQuaternion(this.q).add(_a.set(this.x, 0, this.z)), prop: null, plane: this, down: false, lost: (m) => this.lost(name, m) }); return true; };
    for (const n of ['nose', 's0', 's1', 's2', 'tail', 'fin', 'teng0', 'teng1', 'teng2', 'intake']) add(n, get(n));
    for (const n of ['stab', 'wing0', 'wing1', 'eng0', 'eng1']) { const id = get(n); if (!id) continue; add(n + 'R', id); add(n + 'L', yard.mirror(id)); }
    const box = (s) => { const m = assetDef(s.id).meta, o = m.air.off; return [m.lo.map((v, k) => v + o[k]), m.hi.map((v, k) => v + o[k])]; }, meet = (a, b) => { const A = box(a), B = box(b), lo = A[0].map((v, k) => Math.max(v, B[0][k])), hi = A[1].map((v, k) => Math.min(v, B[1][k])); return { lo, hi, gap: Math.hypot(...lo.map((v, k) => Math.max(0, v - hi[k]))), A, B }; };
    const link = (a, ...to) => {
      const s = this.S.get(a), L = to.map((n) => this.S.get(n)).filter(Boolean); if (!s || !L.length) return; const [b, g] = L.map((x) => [x, meet(s, x)]).sort((x, y) => x[1].gap - y[1].gap)[0], k = stem(a), axial = /^(nose|s\d|tail)$/.test(a), p = V(...g.lo).add(V(...g.hi)).multiplyScalar(0.5), hp = JOINT[k] || 2; let half = Math.max(0.12, Math.abs(g.hi[1] - g.lo[1]) / 2);
      if (axial) { p.set(0, assetDef(s.id).meta.air.off[1], (g.lo[2] + g.hi[2]) / 2); half = Math.max(0.6, Math.min(g.A[1][1], g.B[1][1]) - p.y); } else half = Math.min(half, 1.2); const m = assetDef(s.id).meta, ext = Math.max(...m.lo.map((v, i) => m.hi[i] - v));
      this.links.push({ a, b: b.name, hp, hp0: hp, half, axial, p: p.applyQuaternion(this.q).add(_a.set(this.x, 0, this.z)), dir: axial ? V(0, 0, 1).applyQuaternion(this.q) : k === 'wing0' || k === 'wing1' || k === 'stab' ? V(1, 0, 0).applyQuaternion(this.q) : null, cap: (HOLD[k] || 3) * 9.81 * m.mass * ext * 0.5 });
    };
    link('nose', 's0'); link('s0', 's1'); link('s1', 's2'); const back = this.S.has('s2') ? 's2' : this.S.has('s1') ? 's1' : 's0'; link('tail', back); for (const n of ['teng0', 'teng1', 'teng2', 'intake']) link(n, 'tail', back); link('fin', 'tail', 'teng2');
    for (const s of 'LR') { link('stab' + s, 'tail', 'fin'); link('wing0' + s, 's1', 's2', 's0'); link('wing1' + s, 'wing0' + s); link('eng0' + s, 'wing0' + s, 'wing1' + s); link('eng1' + s, 'wing1' + s, 'wing0' + s); }
    this.trim = this.trimX = 0; { const all = [...this.S.values()], c = this.balance(all), F = this.feet(all), z = F.map((f) => f.z); if (z.length) { const main = F.filter((f) => f.main).map((f) => f.z), a = main.length ? main.reduce((u, v) => u + v, 0) / main.length : Math.max(...z), n = Math.min(...z); this.trim = a - (a - n) * 0.09 - c.z; this.trimX = -c.x; } this.mass = c.m; this.boxes = new Map(all.map((s) => [s.name, box(s)])); }
    const any = [...this.S.values()][0], air = assetDef(any.id).meta.air; this.L = air.L; this.mid = V(0, 5, this.L / 2).applyQuaternion(this.q).add(_a.set(this.x, 0, this.z)); this.R = this.L * 0.62;
    this.mat = liveryMaterial(paintLivery(o.liv, air, yard.game.isMobile ? 1024 : 1536, o.seed), yard.aniso, o.liv === 'usaf' ? 0.62 : 0.42); this.custom = { liv: this.mat, livt: this.mat };
    this.makeFar();
  }
  makeFar() {
    const skin = [], rest = [], tint = [], m = new THREE.Matrix4(); this.far = new THREE.Group();
    const at = (g, s) => { const c = g.clone(); c.applyMatrix4(m.makeTranslation(...assetDef(s.id).meta.air.off)); return c; };
    for (const s of this.S.values()) { const f = assetDef(s.id).far; if (f.skin) skin.push(at(f.skin, s)); if (f.rest) { rest.push(at(f.rest, s)); tint.push(null); } }
    for (const [l, mat, uv1] of [[skin, this.mat, true], [rest, this.Y.farMat, false]]) { if (!l.length) continue; const g = this.Y.join(l, uv1); for (const q of l) q.dispose(); const me = new THREE.Mesh(g, mat); me.castShadow = me.receiveShadow = true; this.far.add(me); if (uv1 && this.S.size && !this.S.has('nose')) { const b = new THREE.Mesh(g, this.Y.backMat); this.far.add(b); } }
    this.far.position.set(this.x, 0, this.z); this.far.quaternion.copy(this.q); this.far.updateMatrixWorld(true); this.g.map.land.add(this.far);
  }
  /** Coming near turns the picture of an aircraft into the real sections, one at a time. */
  tick(d) {
    if (!this.ready) { if (d < this.R + 70) { let b = null, bd = 1e9; const c = this.g.camera.position; for (const s of this.S.values()) if (!s.prop && !s.gone) { const e = s.pos.distanceToSquared(c); if (e < bd) { bd = e; b = s; } } if (b) this.real(b); else { this.ready = true; this.far.visible = false; for (const s of this.S.values()) if (s.prop) s.prop.group.visible = true; } } }
    else if (!this.touched && d > this.R + 110) { this.ready = false; this.far.visible = true; for (const s of this.S.values()) if (s.prop) { const p = s.prop; s.prop = null; this.g.map.removeProp(p); } }
    for (let i = this.queue.length - 1; i >= 0; i--) { const q = this.queue[i]; if (this.g.simTime > q.t) { this.queue.splice(i, 1); this.drop(q.s); } }
  }
  solid() { while (!this.ready) this.tick(0); }
  real(s) {
    const p = this.g.map.addProp(s.id, s.pos.x, s.pos.y, s.pos.z, 0, false, this.q); p.custom = this.custom; p.sect = s; p.meshy = true; p.shown = undefined; for (const m of p.group.children) if (this.custom[m.userData.matKey]) m.material = this.mat; s.prop = p; if (!this.ready) p.group.visible = false; this.Y.lodify(p);
    p.onRemove = () => { if (s.prop === p) { s.prop = null; s.gone = true; if (this.ready) { this.touched = true; this.cut(s.name); } } }; return p;
  }
  cut(name) { for (const l of this.links) if (l.a === name || l.b === name) { l.hp = 0; l.done = true; } this.check(); }
  /** Weaken the joint nearest to a point. When it has had enough the seam starts to tear. hard: blown apart, not cut. */
  chop(s, point, k = 1, hard = false) {
    const W = this.g.wrecks; let b = null, bd = 1e9; this.touched = true; if (!this.ready) this.solid();
    if (s.down) { // it already lies about: work on whatever still joins it to its neighbours
      for (const o of [...W.ties, ...W.tears]) { if (o.a !== s.prop && o.b !== s.prop) continue; const d = _a.copy(o.pb).applyQuaternion(_q.copy(o.b.body.rotation())).add(o.b.body.translation()).distanceTo(point); if (d < bd) { bd = d; b = o; } } if (!b || bd > 7) return false; if (b.th !== undefined) { W.part(b); return true; } b.link.hp -= k; if (b.link.hp > 0) return false; W.fail(b); return true;
    }
    for (const l of this.links) { if (l.hp <= 0 || (l.a !== s.name && l.b !== s.name)) continue; const d = l.p.distanceTo(point); if (d < bd) { bd = d; b = l; } }
    if (!b) return false; b.hp -= k; if (b.hp <= 0) { b.hard = hard; b.at = this.g.simTime; this.g.destruction.sound('groan', point, 1); this.check(); return true; } if (b.hp <= 1) this.g.destruction.sound('groan', point, 0.6); return false;
  }
  /** Everything reached from a section through whole joints. */
  group(from) { const seen = new Set(), go = [from]; while (go.length) { const n = go.pop(), s = this.S.get(n); if (seen.has(n) || !s || s.down || (!s.prop && this.ready)) continue; seen.add(n); for (const l of this.links) if (l.hp > 0) { if (l.a === n) go.push(l.b); else if (l.b === n) go.push(l.a); } } return [...seen].map((n) => this.S.get(n)); }
  /** Centre of mass of some sections and the wheels under them, in the aircraft's own axes. */
  balance(list) { let m = 0, x = 0, z = 0; for (const s of list) { const d = assetDef(s.id).meta, k = s.prop && s.prop.dmg ? s.prop.dmg.members.reduce((q, c) => q + c.m, 0) : d.mass; m += k; x += k * (d.air.off[0] + (d.lo[0] + d.hi[0]) / 2); z += k * (d.air.off[2] + (d.lo[2] + d.hi[2]) / 2); } return { m, x: x / m, z: z / m }; }
  feet(list) { const out = []; for (const s of list) for (const f of this.Y.feet(s.id)) if (!s.prop || !s.prop.dmg || s.prop.dmg.members.some((c) => (c.piece || '').startsWith(f.piece))) out.push(f); return out; }
  stands(list) { const F = this.feet(list); if (F.length < 2) return false; const c = this.balance(list), k = c.m / this.mass, x = c.x + this.trimX * k, z = c.z + this.trim * k; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283, u = Math.cos(a), v = Math.sin(a); let e = -1e9; for (const f of F) e = Math.max(e, f.x * u + f.z * v + Math.abs(u) * f.hx + Math.abs(v) * f.hz); if (x * u + z * v > e + 0.25) return false; } return true; }
  /** Whatever can no longer stand on its wheels comes down. */
  check() {
    this.touched = true; if (!this.ready) this.solid(); const seen = new Set();
    for (const s of this.S.values()) { if (s.down || !s.prop || seen.has(s.name)) continue; const L = this.group(s.name); for (const q of L) seen.add(q.name); if (L.length && !this.stands(L) && !this.queue.some((q) => L.some((x) => x.name === q.s.name))) this.queue.push({ s, t: this.g.simTime + rand(0.05, 0.3) }); }
  }
  /** A whole group comes away together: joints inside it hold until the ground breaks them, and the cut seam hinges before it lets go. */
  drop(s) {
    if (s.down || !s.prop) return; const g = this.g, W = g.wrecks, L = this.group(s.name).filter((q) => q.prop); if (!L.length) return; const N = new Set(L.map((q) => q.name)); for (const q of L) { q.down = true; g.map.release(q.prop); }
    const by = (n) => { const q = this.S.get(n); return q && q.prop && q.prop.body.isValid() ? q.prop : null; }; let hung = null;
    for (const l of this.links) if (l.hp > 0 && N.has(l.a) && N.has(l.b)) W.tie({ a: by(l.a), b: by(l.b), p: l.p, half: l.half, axial: l.axial, dir: l.dir, cap: l.cap, link: l });
    for (const q of L) for (const r of this.S.values()) { if (r === q || !r.prop || !r.prop.body.isValid() || (r.down && !N.has(r.name))) continue; const A = this.boxes.get(q.name), B = this.boxes.get(r.name); if ([0, 1, 2].every((k) => A[0][k] < B[1][k] + 0.12 && B[0][k] < A[1][k] + 0.12)) W.apart(q.prop, r.prop, 0.4); }
    const cuts = this.links.filter((l) => l.hp <= 0 && !l.done && N.has(l.a) !== N.has(l.b)).sort((x, y) => (y.at || 0) - (x.at || 0));
    for (const l of cuts) { l.done = true; const a = by(N.has(l.a) ? l.a : l.b), b = by(N.has(l.a) ? l.b : l.a); if (!a || !b) continue; const k = stem(l.a), o = { a, b, p: l.p, half: l.half, axial: l.axial, dir: l.dir, max: l.hard ? 0.12 : /eng|intake/.test(k) ? 0.3 : l.axial ? 0.40 : 0.55, rate: /eng|intake/.test(k) ? 1.6 : k === 'fin' ? 0.8 : 0.45 }; if (!hung) hung = W.tear(o); else W.snap(o); }
    g.destruction.sound('groan', s.pos, 1); if (!hung) this.Y.boom(_a.copy(s.pos).setY(0.2), 0.3); this.check();
  }
  lost(name) {
    const s = this.S.get(name), p = s.prop; this.touched = true; if (!p || !p.dmg || s.down) return; if (Object.keys(assetDef(s.id).meta.pieces || {}).some((k) => /^n?gear/.test(k))) this.check(); if (s.down) return; const T = this.Y.areas(s.id), now = new Map(); let all = 0; for (const c of p.dmg.members) { all += c.area; const m = SKIN.exec(c.piece || ''); if (m) now.set(+m[2], (now.get(+m[2]) || 0) + c.area); }
    if (all < T.all * 0.42) { for (const l of this.links) if (l.a === name || l.b === name) { l.hp = 0; l.hard = true; l.at = this.g.simTime; } this.check(); return; }
    const ks = [...T.bay.keys()].sort((a, b) => a - b); if (!ks.length) return; const gone = (k) => (now.get(k) || 0) < T.bay.get(k) * 0.36, i = ['nose', 's0', 's1', 's2', 'tail'].indexOf(name); if (i < 0) return;
    const side = (o) => { for (const l of this.links) if (((l.a === name && l.b === o) || (l.b === name && l.a === o)) && l.hp > 0) { l.hp = 0; l.at = this.g.simTime; } }; const O = ['nose', 's0', 's1', 's2', 'tail']; if (gone(ks[0]) && i > 0) side(O[i - 1]); if (gone(ks[ks.length - 1]) && i < 4) side(O[i + 1]); this.check();
  }
}

/** A section lying about on its own. It stands until something heavy moves it. */
class Loose {
  constructor(prop, yard) { this.prop = prop; this.Y = yard; this.pos = prop.group.position; this.name = 'loose'; this.down = false; this.id = prop.kind; }
  lost() { const p = this.prop, T = this.Y.areas(p.kind); if (this.down) return; const legs = Object.keys(p.meta.pieces || {}).filter((k) => /^gear[lrn]$/.test(k)); if (legs.length && legs.some((k) => !p.dmg.members.some((c) => (c.piece || '').startsWith(k)))) { this.fall(); return; } if (p.dmg.members.reduce((s, c) => s + c.area, 0) < T.all * 0.6) this.fall(); }
  fall() { if (this.down) return; this.down = true; this.Y.game.map.release(this.prop); }
}

/* ---------------------------------------- machines ---------------------------------------- */

export class Machine extends Device {
  constructor(sys, prop) { super(sys, prop); prop.machine = this; this.keepColliders = true; this.kind = 'machine'; }
  hurt() {} kill() {} onHit() { return true; }
  /** Every breakable thing with a part inside a box given in the machine's own space. */
  inside(c, h) {
    const R = this.g.RAPIER, p = this.world(...c), q = this.prop.group.quaternion, out = new Map(); this.g.world.intersectionsWithShape(p, q, new R.Cuboid(...h), (col) => { const i = this.g.colliderInfo.get(col.handle); if (i && i.type === 'prop' && !i.prop.machine && !i.prop.veh) out.set(i.prop, col); else if (i && (i.type === 'player' || i.npc)) out.set(i, col); return true; }, undefined, undefined); return out;
  }
}

/** What differs between the big one in the yard and smaller ones. */
const BIG = { rotor: 'mach_rotor', y: 3.85, z: 0.72, shelf: [2.35, 0.35, 1.5, 4.05], mid: [0, 4.95, 0], half: [2.4, 0.72, 1.45], at: [1.6, 4.5, 0.5], whole: 0.9, vol: 1, tip: 'Shredder running: drop wrecks in from above' };
export class Shredder extends Machine {
  constructor(sys, prop, o = BIG) {
    super(sys, prop); this.o = o; this.spin = 0; this.t = 0; this.eaten = 0; this.R = [0, 1].map((i) => { const g = makeAssetGroup(o.rotor); g.position.set(0, o.y, i ? o.z : -o.z); g.rotation.y = i ? Math.PI : 0; for (const m of g.children) m.userData.keep = true; g.userData.keep = true; prop.group.add(g); return g; });
    const D = this.g.RAPIER, c = this.g.world.createCollider(D.ColliderDesc.cuboid(o.shelf[0], o.shelf[1], o.shelf[2]).setTranslation(0, o.shelf[3], 0).setFriction(1).setDensity(0).setCollisionGroups(igroups(GROUP.PROP, 0xffff)), prop.body); this.g.colliderInfo.set(c.handle, { type: 'prop', prop }); prop.cols.push(c); this.scraps = null; this.tons = 0;
  }
  label() { return this.on ? 'Stop the shredder' : 'Start the shredder'; }
  onToggle(v) { if (v && this.o.tip) this.g.ui.toast(this.o.tip); this.sound('sawtooth', v ? 30 : 60, v ? 70 : 20, 0.3, 1.2); }
  tick(dt) {
    this.spin += ((this.on ? 1 : 0) - this.spin) * Math.min(1, dt * 1.2); if (this.spin < 0.01) { this.sys.hum(this, false); return; } this.bog = Math.max(0, (this.bog || 0) - dt * 2); const w = this.spin * (1.9 - Math.min(1, this.bog) * 1.1); this.R[0].rotation.x += dt * w; this.R[1].rotation.x += dt * w; // the second rotor is turned round, so both bite inwards
    this.sys.hum(this, true, (34 + 22 * this.spin - this.bog * 7) * (this.o.pitch || 1), (0.10 * this.spin + 0.05 * this.bog) * this.o.vol, 'sawtooth'); if (this.scraps) this.scraps.run(this.on);
    this.t -= dt; if (!this.on || this.t > 0) return; this.t = 0.15;
    for (const [p, col] of this.inside(this.o.mid, this.o.half)) { if (p.type) { this.g.yard.maul(p, 34); void col; continue; } if (!p.body || !p.body.isDynamic() || p.frozen) continue; this.bite(p); }
  }
  /** The teeth take the lowest piece first, and the rest sinks after it. */
  bite(p) {
    const g = this.g, X = g.destruction, D = p.car ? null : X.structure(p), b = p.body, m = b.mass(), A = this.o.at, at = this.world(rand(-A[0], A[0]), A[1], rand(-A[2], A[2])); this.bog = Math.min(1.4, (this.bog || 0) + Math.min(0.5, m / 4000)); if (p.held && g.tools.release) g.tools.release();
    X.sound(Math.random() < 0.6 ? 'rip' : 'groan', at, 0.9 * this.o.vol); X.sparks(at, UP, 7); g.fx.dust.spawn({ x: at.x, y: at.y + 0.3, z: at.z, vx: rand(-0.6, 0.6), vy: rand(0.6, 1.6), vz: rand(-0.6, 0.6), life: rand(0.8, 1.8), s0: 0.2, s1: rand(0.8, 1.5), a0: 0.4, a1: 0, color: [0.55, 0.48, 0.4], drag: 1.6, grav: -0.1, rotV: rand(-1, 1) });
    if (p.car) { const c = p.car, r = c.shred(at); X.bits.burst('scrap', 8, at, V(0, 2.2, 0), 2, 0.06, r.col, 0.5); this.out(r.kg, r.col); this.g.vehicles.cars.snd.play('crash' + (Math.random() * 2 | 0), at, 0.7, rand(0.7, 0.9)); this.g.vehicles.cars.snd.bed('crunch', 1, at, 0.8); if (r.done) { this.out(m * 0.3, r.col); g.map.removeProp(p); return; } b.wakeUp(); b.setLinvel({ x: rand(-0.5, 0.5), y: -1.3, z: rand(-0.5, 0.5) }, true); b.setAngvel({ x: rand(-0.6, 0.6), y: rand(-0.5, 0.5), z: rand(-0.6, 0.6) }, true); return; }
    if (!D || D.members.length < 2 || (p.size && p.size.length() < this.o.whole)) { const col = D && D.members[0] ? X.colorOf(D.members[0].key) : p.carBit ? p.carBit.M.h.paint : '#8b8f94'; X.bits.burst('scrap', 9, at, V(0, 2.4, 0), 2, 0.05, col, 0.4); this.out(m, col); g.map.removeProp(p); return; }
    let low = null, ly = 1e9; const q = _q.copy(b.rotation()), t = b.translation(); for (const c of D.members) { const y = _a.copy(c.mid).sub(D.off).applyQuaternion(q).y + t.y - c.diag * 0.15; if (y < ly) { ly = y; low = c; } }
    const n = D.members.length > 40 ? 3 : 1; for (let i = 0; i < n; i++) { const c = i ? D.members[Math.floor(Math.random() * D.members.length)] : low; if (!c || D.members.length < 2) break; const col = X.colorOf(c.key), k = c.cls === 'glass' ? 'shard' : c.cls === 'cloth' || c.cls === 'foam' ? 'fluff' : 'scrap'; X.bits.burst(k, 6, at, V(0, 2.2, 0), 1.8, k === 'fluff' ? 0.04 : 0.06, k === 'shard' || k === 'fluff' ? null : col, 0.5); this.out(c.m, col); D.members.splice(D.members.indexOf(c), 1); D.bonds = D.bonds.filter((o) => o.a !== c && o.b !== c); }
    D.last = null; D.changed = D.split = true; X.mark(p); b.wakeUp(); b.setLinvel({ x: rand(-0.7, 0.7), y: -1.6, z: rand(-0.7, 0.7) }, true); b.setAngvel({ x: rand(-0.8, 0.8), y: rand(-0.6, 0.6), z: rand(-0.8, 0.8) }, true);
  }
  out(kg, col) { this.tons += kg / 1000; if (this.scraps) this.scraps.feed(kg, col); }
}

/** Shredded metal riding up the conveyor and dropping on the heap at its end. */
export class Scraps {
  constructor(yard, from, to, heap, o = {}) {
    this.o = { r: 3.6, h: 2.8, base: 0.05, size: 1, wide: 0.6, ...o }; this.Y = yard; this.a = from; this.b = to; this.heap = heap; this.list = []; this.wait = 0; const g = new THREE.TetrahedronGeometry(1, 0); g.scale(1, 0.35, 0.7); this.max = 90; this.me = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.45 }), this.max); this.me.count = 0; this.me.frustumCulled = false; this.me.castShadow = true; this.me.setColorAt(0, new THREE.Color('#fff')); yard.game.map.land.add(this.me); this.m = new THREE.Matrix4(); this.k = 0.32; this.q = []; heap.scale.setScalar(this.k); this.on = false;
  }
  run(on) { this.on = on; }
  feed(kg, col) { for (let i = 0; i < Math.min(7, 1 + kg / 14); i++) this.q.push(col); if (this.q.length > 160) this.q.splice(0, 40); this.k = Math.min(1.15, this.k + kg * 0.000045); }
  tick(dt) {
    if (this.on) { this.wait -= dt; while (this.wait < 0) { this.wait += 0.06; if (this.q.length && this.list.length < this.max) this.list.push({ t: rand(-0.03, 0), s: rand(0.05, 0.15) * this.o.size, c: new THREE.Color(this.q.shift()), x: rand(-this.o.wide, this.o.wide), r: rand(0, 6), v: null, p: V() }); } }
    if (!this.list.length && !this.me.count) return; const d = _b.copy(this.b).sub(this.a), L = d.length(), side = V().crossVectors(UP, d).normalize(), e = new THREE.Euler();
    for (let i = this.list.length - 1; i >= 0; i--) { const s = this.list[i]; if (!s.v) { if (this.on) s.t += dt * 1.5 / L; s.p.copy(this.a).addScaledVector(d, Math.max(0, s.t)).addScaledVector(side, s.x); s.p.y += s.s * 0.4; if (s.t >= 1) s.v = d.clone().multiplyScalar(1.9 / L); } else { s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.r += dt * 6; const hx = s.p.x - this.heap.position.x, hz = s.p.z - this.heap.position.z; if (s.p.y < Math.max(this.o.base, this.o.base + this.o.h * this.k * (1 - Math.hypot(hx, hz) / (this.o.r * this.k + 0.01)))) { this.list.splice(i, 1); } } }
    this.me.count = this.list.length; this.list.forEach((s, i) => { this.m.makeRotationFromEuler(e.set(s.r, s.r * 1.7, s.r * 0.6)); this.m.scale(_a.set(s.s, s.s, s.s)); this.m.setPosition(s.p); this.me.setMatrixAt(i, this.m); this.me.setColorAt(i, s.c); }); this.me.instanceMatrix.needsUpdate = true; if (this.me.instanceColor) this.me.instanceColor.needsUpdate = true;
    const k = this.heap.scale.x; if (Math.abs(k - this.k) > 1e-4) this.heap.scale.setScalar(k + (this.k - k) * Math.min(1, dt * 1.5));
  }
}

const PRESS = { top: 4.05, low: 0.95, floor: 0.35 };
class Crusher extends Machine {
  constructor(sys, prop) {
    super(sys, prop); this.y = PRESS.top; this.v = 0; this.st = 0; const g = this.plate = makeAssetGroup('mach_plate'); g.userData.keep = true; prop.group.add(g); this.rods = [-2, 2].map((z) => { const r = makeAssetGroup('mach_rod'); r.position.set(0, this.y + 0.3, z); r.userData.keep = true; prop.group.add(r); return r; });
    const R = this.g.RAPIER, p = this.world(0, this.y, 0), q = prop.group.quaternion; this.body = this.g.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation(q)); const c = this.col = this.g.world.createCollider(R.ColliderDesc.cuboid(1.46, 0.16, 3.08).setCollisionGroups(igroups(GROUP.STATIC, 0xffff & ~GROUP.PROP)), this.body); this.g.colliderInfo.set(c.handle, { type: 'static', surface: 'metal' }); prop.onRemove = () => { this.g.colliderInfo.delete(c.handle); this.g.world.removeRigidBody(this.body); }; this.place();
  }
  label() { return this.st ? null : 'Crush'; }
  use() { if (this.st) return; this.st = 1; this.on = true; this.hot = new Map(); this.sound('sawtooth', 70, 45, 0.4, 0.8); this.g.ui.toast('Press coming down'); }
  place() { this.plate.position.y = this.y; for (const r of this.rods) r.position.y = this.y + 0.3; this.body.setNextKinematicTranslation(this.world(0, this.y, 0)); }
  tick(dt) {
    this.sys.hum(this, this.st > 0, this.st === 1 ? 58 : 82, 0.12, 'sawtooth'); if (!this.st) return;
    if (this.st === 1) {
      const load = this.hot.size ? 0.62 : 1.5; this.y = Math.max(PRESS.low, this.y - load * dt); for (const p of this.hot.keys()) if (p.car && p.body.isValid()) p.car.under(this.world(0, this.y - 0.17, 0).y, this.world(0, PRESS.floor, 0).y); this.t = (this.t || 0) - dt; if (this.t <= 0) { this.t = 0.10; const list = this.inside([0, (this.y + PRESS.floor) / 2, 0], [1.42, Math.max(0.05, (this.y - PRESS.floor) / 2 + 0.12), 3.0]); for (const [p] of list) { if (p.type) this.g.yard.maul(p, 60, this.y < 1.8); else if (p.body && p.body.isDynamic()) this.squash(p); } }
      if (this.y <= PRESS.low) { this.st = 2; this.hold = 0.7; for (const p of this.hot.keys()) this.finish(p); this.g.yard.boom(this.world(0, 0.6, 0), 0.8); }
    } else if (this.st === 2) { this.hold -= dt; if (this.hold < 0) this.st = 3; } else { this.y += 1.7 * dt; if (this.y >= PRESS.top) { this.y = PRESS.top; this.st = 0; this.on = false; } }
    this.place();
  }
  /** Press the real model flat: its own panels buckle, glass goes first. */
  squash(p) {
    if (p.car) { const y = this.world(0, this.y - 0.17, 0).y; this.hot.set(p, 1); if (p.car.under(y, this.world(0, PRESS.floor, 0).y)) this.g.destruction.sparks(this.world(rand(-1, 1), this.y - 0.2, rand(-2, 2)), V(0, -0.4, 0), 5); this.g.vehicles.cars.snd.bed('crunch', 1, this.world(0, this.y, 0), 0.8); return; } if (p.carBit) { this.hot.set(p, 1); p.carBit.flatten(this.world(0, this.y - 0.17, 0).y); return; }
    const g = this.g, X = g.destruction, D = X.structure(p); if (!D) return; const b = p.body, q = _q.copy(b.rotation()).clone(), qi = q.clone().invert(), t = V().copy(b.translation()), base = this.world(0, PRESS.floor, 0).y, top = this.world(0, this.y - 0.17, 0).y; let hi = -1e9, lo = 1e9;
    for (const c of D.members) for (let i = 0; i < 8; i++) { const y = _a.set(i & 1 ? c.hi[0] : c.lo[0], i & 2 ? c.hi[1] : c.lo[1], i & 4 ? c.hi[2] : c.lo[2]).sub(D.off).applyQuaternion(q).y + t.y; hi = Math.max(hi, y); lo = Math.min(lo, y); }
    lo = Math.max(lo, base); if (hi <= top + 0.02 || hi - lo < 0.05) return; const k = clamp((top - lo) / (hi - lo), 0.35, 1), first = !this.hot.has(p); this.hot.set(p, (this.hot.get(p) || 0) + 1); const n = this.hot.get(p), at = V(t.x + rand(-1, 1), top, t.z + rand(-1.5, 1.5)), bow = (1 - k) * 0.30;
    if (first) p.group.position.copy(t), p.group.quaternion.copy(q);
    for (const c of D.members.slice()) if (c.cls === 'glass' && D.members.length > 1) { X.bits.burst('shard', 14, c.mid.clone().sub(D.off).applyQuaternion(q).add(t), V(0, 1, 0), 2.4, 0.03, null, 0.4); D.members.splice(D.members.indexOf(c), 1); D.bonds = D.bonds.filter((o) => o.a !== c && o.b !== c); X.sound('glass', at, 1); }
    for (const c of D.members) {
      X.own(c); for (const s of c.parts.values()) { const P = s.P; for (let i = 0; i < s.n * 3; i += 3) { _a.set(P[i] - D.off.x, P[i + 1] - D.off.y, P[i + 2] - D.off.z).applyQuaternion(q); const y = _a.y + t.y, r = (y - lo) / (hi - lo), w = M.noise3(_a.x * 3.1, y * 5 + n * 0.3, _a.z * 3.1, 4); _a.x += w * bow * Math.sin(r * 3.14) * 0.9; _a.z += M.noise3(_a.x * 2.7 + 9, y * 5, _a.z * 2.7, 9) * bow * Math.sin(r * 3.14) * 0.9; _a.y = lo + (y - lo) * k + w * bow * 0.16 * r - t.y; _a.applyQuaternion(qi); P[i] = _a.x + D.off.x; P[i + 1] = _a.y + D.off.y; P[i + 2] = _a.z + D.off.z; } M.relight(s, c.mid, 50, 0.0); }
      c.hull = null; c.pr = null; M.rebound(c);
    }
    for (const o of D.bonds) { _a.copy(o.p).sub(D.off).applyQuaternion(q); _a.y = lo + (_a.y + t.y - lo) * k - t.y; o.p.copy(_a.applyQuaternion(qi)).add(D.off); o.hp = Math.max(o.hp, 400); }
    D.changed = true; p.ds = true; X.redraw(p); X.recollide(p, D.members); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); X.sound(n % 3 ? 'metal' : 'groan', at, 0.9, 0.8); X.sparks(at, V(0, -0.4, 0), 6);
  }
  finish(p) { if (p.car) { const c = p.car; for (const G of c.glass) c.shatter(G); for (const w of c.wheels) if (!w.off) w.loose = true; c.ache(200); c.check(true); p.baled = true; return; } if (!p.dmg) return; for (const o of p.dmg.bonds) o.hp = 1800; p.baled = true; this.g.destruction.sound('groan', p.group.position, 1); }
}
KINDS.mach_shredder = (s, p) => new Shredder(s, p);
KINDS.mach_crusher = (s, p) => new Crusher(s, p);

/* ---------------------------------------- the yard ---------------------------------------- */

const P2 = Math.PI / 2, B = { minX: -262, maxX: 262, minZ: -206, maxZ: 150 };
/** Where every aircraft stands: x and z of its nose, and which way it is turned (0 = nose to the north). */
const FLEET = [
  ['b744', 'ba', -226, -34], ['b742', 'eva', -160, -30], ['dc10', 'martin', -100, -36], ['b742', 'atlas', -36, -30], ['md11', 'fedex', 30, -34], ['b767', 'navy', 88, -38], ['b744', 'anz', 148, -32], ['b742', 'southern', 216, -34],
  ['md11', 'lhc', -222, -122], ['b744', 'lh', -158, -124], ['l1011', 'tristar', -98, -128], ['b742', 'evergreen', -36, -122], ['b767', 'ana', 24, -130], ['b742', 'klm', 82, -122], ['md11', 'world', 146, -124], ['b744', 'white', 214, -126],
].map(([type, liv, x, z], i) => ({ type, liv, x, z, yaw: Math.PI + ((i * 37) % 7 - 3) * 0.012, seed: i + 1 })).concat([
  { type: 'b744', liv: 'sq', x: 61, z: 60, yaw: Math.PI - 0.05 },
  { type: 'b727', liv: 'twa', x: -112, z: 8, yaw: -P2 + 0.03 }, { type: 'b737', liv: 'white', x: -108, z: 46, yaw: -P2 }, { type: 'md80', liv: 'delta', x: -106, z: 82, yaw: -P2 - 0.04 }, { type: 'b727', liv: 'united', x: -108, z: 120, yaw: -P2 },
  { type: 'dc8', liv: 'red', x: -172, z: 116, yaw: -P2 + 0.05 }, { type: 'b707', liv: 'white', x: -176, z: 14, yaw: -P2 }, { type: 'l1011', liv: 'delta', x: -166, z: 66, yaw: -P2 - 0.02 }, { type: 'b737', liv: 'ba', x: -40, z: 14, yaw: -P2 - 0.12 },
  { type: 'c5', liv: 'usaf', x: 130, z: 22, yaw: P2 }, { type: 'c5', liv: 'usaf', x: 130, z: 102, yaw: P2 + 0.02 }, { type: 'bizjet', liv: 'gold', x: 84, z: 116, yaw: 0.5 }, { type: 'bizjet', liv: 'white', x: 100, z: 124, yaw: 0.42 },
].map((o, i) => ({ seed: 40 + i, ...o })));
const JETS = [['f15', 101, 0], ['f14', 101, 22], ['f4', 101, 43], ['t37', 101, 60], ['t34', 101, 73], ['f15', 206, 0], ['f4', 206, 20], ['f15', 206, 40], ['t37', 206, 58], ['t37', 206, 72], ['t34', 206, 86], ['t34_g', 206, 100], ['t34_g', 206, 114]];

export class Yard {
  constructor(game) {
    this.game = game; this.loaded = false; this.planes = []; this.lods = new Set(); this.aniso = Math.min(4, game.renderer.capabilities.getMaxAnisotropy()); this.backMat = new THREE.MeshStandardMaterial({ color: '#8d8672', roughness: 0.95, side: THREE.BackSide }); this.farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.15 }); this.k = 0; this.R = seeded(4242); this._areas = new Map();
    game.map.makers.yard = { bounds: { ...B, spawn: { x: 0, y: 0.05, z: 122, yaw: 0 }, canal: null }, look: { top: '#2f6fc0', hor: '#d9dccb', low: '#c9b48e', sky: '#dfe8f2', ground: '#c49a68', hemi: 1.05, sun: '#ffe9c4', sunI: 3.1, fog: '#d3cdb8', near: 180, far: 760 }, build: () => this.build(), leave: () => this.leave(), tick: (dt, c) => this.tick(dt, c), lineup: [['construction', 8, 92], ['construction', -20, 78], ['mechanic', 34, 88], ['mechanic', -44, 96]] };
  }
  /** The scrapyard's models are a big download, so they only come when they are needed. */
  ensure(onProgress = () => {}) {
    if (!this.wait) this.wait = (async () => {
      const ok = await loadMoreAssets('./assetsdata3.js', (f) => onProgress(f * 0.5)) && await loadMoreAssets('./assetsdata4.js', (f) => onProgress(0.5 + f * 0.45)); if (!ok) { this.wait = null; throw new Error('The scrapyard models did not load'); } if (this.game.vehicles) await this.game.vehicles.ensure(CARS[0]); this.alias(); this.loaded = true; onProgress(1);
    })(); return this.wait;
  }
  mirror(id) { const a = assetDef(id).meta.air; aliasAsset(id + 'L', id, { mirror: true, air: { ...a, off: [-a.off[0], a.off[1], a.off[2]] } }); return id + 'L'; }
  alias() {
    { // the boarding stairs end level with an airliner's door sill
      const m = assetDef('yard_stairs').meta, k = m.squash = 0.885, H = 4.9 * k, L = Math.hypot(H, 6.2) / 2, q = [Math.sin(-Math.atan2(H, 6.2) / 2), 0, 0, Math.cos(-Math.atan2(H, 6.2) / 2)]; m.lo = [m.lo[0], m.lo[1] * k, m.lo[2]]; m.hi = [m.hi[0], m.hi[1] * k, m.hi[2]];
      m.cols = [{ t: 'box', a: [0.8, 0.05, L + 0.15], p: [0, 0.20 + H / 2 - 0.15 * H / L / 2, -0.15 * 6.2 / L / 2], q }, { t: 'box', a: [0.8, 0.05, 0.85], p: [0, H + 0.19, 3.9] }, { t: 'box', a: [0.75, 0.15, 2.5], p: [0, 0.15, 0.6] }]; for (const s of [-0.82, 0.82]) m.cols.push({ t: 'box', a: [0.03, 0.5, L], p: [s, 0.72 + H / 2, 0], q }, { t: 'box', a: [0.03, 0.5, 0.75], p: [s, H + 0.70, 3.85] });
    }
    const long = 9.144, own = assetDef('md11_s1').meta.air; for (const id of assetIds()) { const m = /^dc10_(nose|s0|tail|fin|stab|teng2)$/.exec(id); if (!m) continue; const a = assetDef(id).meta.air, back = /tail|fin|stab|teng2/.test(m[1]) ? long : 0; aliasAsset('md11_' + m[1], id, { air: { ...own, off: [a.off[0], a.off[1], a.off[2] + back] } }); }
  }
  join(list, uv1) {
    let n = 0; for (const g of list) n += g.attributes.position.count; const o = new THREE.BufferGeometry(); for (const [k, z, T, norm] of [['position', 3, Float32Array, false], ['normal', 4, Int8Array, true], ['color', 4, Uint8Array, true], ['uv', 2, Float32Array, false], ...(uv1 ? [['uv1', 2, Float32Array, false]] : [])]) { const A = new T(n * z); let i = 0; for (const g of list) { const a = g.attributes[k]; if (a) A.set(a.array, i); i += g.attributes.position.count * z; } o.setAttribute(k, new THREE.BufferAttribute(A, z, norm)); } o.computeBoundingSphere(); return o;
  }
  /** Where an undercarriage section touches the ground, in the aircraft's own axes. */
  feet(id) {
    this._feet ||= new Map(); let f = this._feet.get(id); if (f) return f; f = []; const d = assetDef(id), o = d.meta.air && d.meta.air.off; if (o && d.meta.pieces) { const by = new Map(); for (const p of d.parts) { if (!/^n?gear/.test(p.piece || '')) continue; const q = by.get(p.piece) || [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]], b = M.boundsOf(M.soupOf(p.geo)); for (let k = 0; k < 3; k++) { q[0][k] = Math.min(q[0][k], b.lo[k]); q[1][k] = Math.max(q[1][k], b.hi[k]); } by.set(p.piece, q); } for (const [piece, [lo, hi]] of by) if (lo[1] + o[1] < 0.3) f.push({ piece, main: !piece.startsWith('n'), x: (lo[0] + hi[0]) / 2 + o[0], z: (lo[2] + hi[2]) / 2 + o[2], hx: (hi[0] - lo[0]) * 0.35, hz: Math.min(1.2, (hi[2] - lo[2]) * 0.3) }); } this._feet.set(id, f); return f;
  }
  /** How much skin a section has when whole, bay by bay. */
  areas(id) { let a = this._areas.get(id); if (!a) { a = { all: 0, bay: new Map() }; const def = assetDef(id); for (const p of def.parts) { const s = M.areaOf(M.soupOf(p.geo)), m = SKIN.exec(p.piece || ''); a.all += s; if (m) a.bay.set(+m[2], (a.bay.get(+m[2]) || 0) + s); } this._areas.set(id, a); } return a; }

  /** Colours for a car as it appears. */
  dress(p) {
    if (!p.meta || !p.big || p.frag) return; if (p.meta.car) { const k = p.paint = this.nextPaint || PAINTS[Math.floor(Math.random() * PAINTS.length)]; if (k !== 'car_paint') { const m = assetMaterial(k); m.userData.ds = dsMaterial(k); p.custom = { car_paint: m }; for (const o of p.group.children) if (o.userData.matKey === 'car_paint') o.material = m; } }
    if (!p.meta.air) this.lodify(p); if (p.meta.car) this.game.wrecks.add(p, 'car');
  }
  lodify(p) {
    const f = assetDef(p.kind).far, g = p.group, near = g.children.filter((o) => o.isMesh), far = []; for (const [geo, mat, key] of [[f.skin, (p.custom && (p.custom.liv || p.custom.car_paint)) || assetMaterial('car_paint'), p.meta.car ? 'car_paint' : 'liv'], [f.rest, this.farMat, 'far']]) if (geo) { const m = new THREE.Mesh(geo, mat); m.userData.matKey = key; m.userData.far = true; m.castShadow = m.receiveShadow = true; m.visible = false; g.add(m); far.push(m); if (key === 'liv') { const b = new THREE.Mesh(geo, this.backMat); b.userData.matKey = 'far'; b.userData.far = true; b.visible = false; g.add(b); far.push(b); } }
    p.lod = { near, far, inn: near.filter((o) => isInside(o.userData.matKey)), r: p.size.length() / 2, st: 0 }; this.lods.add(p); const r = p.onRemove; p.onRemove = () => { this.lods.delete(p); if (r) r(); };
  }
  lod(c) {
    const D = this.game.isMobile ? 26 : 42;
    for (const p of this.lods) { if (p.ds) { this.lods.delete(p); p.lod = null; continue; } const L = p.lod, d = (p.group.position.distanceTo(c) - L.r) / this.game.camera.zoom, st = d > D ? 2 : d > 12 ? 1 : 0; if (st === L.st) continue; L.st = st; for (const m of L.near) m.visible = st < 2; for (const m of L.far) m.visible = st === 2; if (st === 1) for (const m of L.inn) m.visible = !!p.meta.car; }
  }

  async build() {
    const g = this.game, map = g.map, mob = g.isMobile, R = this.R = seeded(4242), pr = this.onStep || (() => {}); this.planes = []; this.lods.clear(); const pause = async (t, f) => { pr(f, t); await new Promise((r) => setTimeout(r, 0)); };
    const W = B.maxX - B.minX, H = B.maxZ - B.minZ, cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2;
    // ground: one flat slab for the physics; the picture of it carries tyre tracks and lighter, trodden paths
    const col = map.stat(g.RAPIER.ColliderDesc.cuboid(W / 2 + 60, 1, H / 2 + 60).setTranslation(cx, -1, cz).setFriction(0.95).setCollisionGroups(igroups(GROUP.STATIC, 0xffff))); g.colliderInfo.set(col.handle, { type: 'static', surface: 'dirt' }); g.decals.registerBox(cx, -1, cz, W / 2 + 60, 1, H / 2 + 60);
    { const n = 90, geo = new THREE.PlaneGeometry(1500, 1500, n, n); geo.rotateX(-P2); const P = geo.attributes.position, C = new Float32Array(P.count * 3), U = geo.attributes.uv; for (let i = 0; i < P.count; i++) { const x = P.getX(i) + cx, z = P.getZ(i) + cz, out = Math.max(0, Math.max(Math.abs(x - cx) - W / 2, Math.abs(z - cz) - H / 2) - 30); P.setXYZ(i, x, out > 0 ? out * 0.012 * (1 + M.noise3(x * 0.012, 0, z * 0.012, 5)) : 0, z); const v = 0.88 + 0.16 * M.noise3(x * 0.017, 1, z * 0.017, 2) + 0.08 * M.noise3(x * 0.07, 2, z * 0.07, 3); C[i * 3] = v; C[i * 3 + 1] = v * 0.985; C[i * 3 + 2] = v * 0.96; U.setXY(i, x / 3.4, z / 3.4); } geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.computeVertexNormals(); const m = assetMaterial('yd_dirt').clone(); m.color.set('#c9b8a0'); m.normalScale.set(0.55, 0.55); const me = new THREE.Mesh(geo, m); me.receiveShadow = true; map.land.add(me); this.tracks(); }
    this.hills(); this.fence(); await pause('Parking the aircraft', 0.02);
    const fleet = FLEET; for (let i = 0; i < fleet.length; i++) { this.planes.push(new Plane(this, fleet[i])); await pause('Parking the aircraft', 0.02 + 0.6 * (i + 1) / fleet.length); }
    for (const [k, x, z] of JETS) this.still(k, x + (R() - 0.5) * 2, z, P2 + (R() - 0.5) * 0.12, null, 0); await pause('Unloading the wrecks', 0.66);
    // sections cut from hulls, waiting on their cradles
    const cut = [['b744_nose', 'lh', 12, 44, 2.6], ['b744_s0', 'lh', 17, 26, 0.25], ['b767_nose', 'ba', -12, 26, 2.2], ['b767_s0', 'ba', -20, 10, 1.5], ['dc10_s0', 'martin', 4, 4, 1.35], ['l1011_tail', 'delta', -70, 68, 0.9], ['b727_s0', 'united', 100, 92, 0.2], ['b737_nose', 'white', 30, 70, 2.9], ['b767_s1', 'ana', -84, 54, 0.3]];
    for (let i = 0; i < cut.length; i++) { const [id, liv, x, z, ry] = cut[i]; this.section(id, liv, x, z, ry, 90 + i); } await pause('Unloading the wrecks', 0.72);
    for (const [id, x, z, ry] of [['b744_eng0', 60, 76, 0.4], ['b767_eng0', 66, 80, 0.5], ['dc10_eng0', 72, 77, 0.3], ['b737_eng0', 78, 82, 0.5], ['b744_eng0', 52, 82, 1.9], ['b707_eng0', 58, 88, 2.1]]) { const m = assetDef(id).meta; this.prop(map.addProp('yard_stand', x, 0.02, z, ry, false)); this.still(id, x, z, ry, 'white', 1.02 - m.lo[1] * 0.92); }
    { let y = 0.05; for (const [id, a] of [['b744_wing1', 0.1], ['b767_wing0', 0.16], ['b737_wing0', 0.05], ['dc10_wing1', 0.2]]) { const m = assetDef(id).meta; this.still(id, -58, 48, 1.2 + a, 'white', y - m.lo[1]); y += (m.hi[1] - m.lo[1]) * 0.62; } }
    await pause('Stacking the cars', 0.76);
    // cars: rows, and some piled on top of each other
    for (const id of CARS) await g.vehicles.ensure(id); const n = mob ? 18 : 30; for (let i = 0; i < n; i++) { const row = Math.floor(i / 10), x = -78 + (i % 10) * 3.1 + (R() - 0.5) * 0.4, z = row === 0 ? 92 : row === 1 ? 98.8 : row === 2 ? 92 : 110, y = row === 2 ? 1.6 : 0.03; this.car(row === 3 ? -72 + (i % 10) * 3.2 : x, y, z + (R() - 0.5) * 0.5, (R() - 0.5) * 0.14 + (row === 1 ? Math.PI : 0), CARS[Math.floor(R() * CARS.length)]); if (i % 6 === 5) await pause('Stacking the cars', 0.76 + 0.1 * i / n); }
    await pause('Starting the machines', 0.88);
    this.machines(); this.clutter(); for (const v of [['veh_grapple', 15, 100, 2.9], ['veh_shear', 25, 102, 3.0], ['veh_crane', 36, 100, 3.3], ['veh_wheelloader', -9, 104, 3.5]]) if (g.vehicles) g.vehicles.spawn(v[0], v[1], 0, v[2], v[3], false);
    await pause('Opening the gates', 0.95); const c = V(MAP.spawn.x, 1.6, MAP.spawn.z); for (const p of this.planes) if (p.mid.distanceTo(c) < p.R + 60) p.solid(); this.settle(); g.map.syncProps(); this.lod(c); pr(1, 'Ready');
  }
  still(id, x, z, ry, liv, y = 0) { const p = this.game.map.addProp(id, x, y, z, ry, false); p.meshy = true; if (liv) this.paint(p, liv, 7); p.sect = new Loose(p, this); if (p.meta.air) this.lodify(p); return p; }
  section(id, liv, x, z, ry, seed) { const m = assetDef(id).meta, y = 0.62 - (/(nose|s2)$/.test(id) ? Math.max(m.lo[1], -3.25) : m.lo[1]), p = this.game.map.addProp(id, x, y, z, ry, false); p.meshy = true; this.paint(p, liv, seed); p.sect = new Loose(p, this); this.lodify(p); const h = (m.hi[2] - m.lo[2]) * 0.3; for (const s of [-1, 1]) this.prop(this.game.map.addProp('yard_cradle', x + Math.sin(ry) * h * s, 0.01, z + Math.cos(ry) * h * s, ry, false)); return p; }
  /** Something that carries a wreck: it stands fixed and lets the load it props up touch it without a fight. */
  prop(p) { const m = p.body.mass(); p.still = true; p.fixedMass = m; p.floater = null; p.body.setBodyType(this.game.RAPIER.RigidBodyType.Fixed, true); for (const c of p.cols) c.setCollisionGroups(igroups(GROUP.PROP, 0xffff & ~GROUP.PROP)); p.group.position.copy(p.body.translation()); return p; }
  /** Let the piles sink into place unseen, then put everything to sleep until something touches it. */
  settle() {
    const g = this.game, w = g.world, dt = w.timestep; w.timestep = 1 / 60; for (let i = 0; i < 60; i++) { if (g.vehicles) g.vehicles.prePhysics(1 / 60); w.step(undefined, g.physicsHooks); if (g.vehicles) g.vehicles.after(1 / 60); } w.timestep = dt; for (const p of g.map.props) if (p.body.isDynamic()) { p.body.setLinvel({ x: 0, y: 0, z: 0 }, false); p.body.setAngvel({ x: 0, y: 0, z: 0 }, false); p.body.sleep(); }
  }
  paint(p, liv, seed) { const a = p.meta.air, k = liv + a.type; this.paints ||= new Map(); let m = this.paints.get(k); if (!m) this.paints.set(k, m = liveryMaterial(paintLivery(liv, a, this.game.isMobile ? 1024 : 1536, seed), this.aniso)); p.custom = { liv: m, livt: m }; for (const o of p.group.children) if (p.custom[o.userData.matKey]) o.material = m; }
  car(x, y, z, ry, kind) { return this.game.vehicles.spawn(kind, x, y, z, ry, false, { junk: 1 + Math.floor(this.R() * 1e6), paint: JUNK[Math.floor(this.R() * JUNK.length)] }); }
  machines() {
    const g = this.game, map = g.map; const s = map.addProp('mach_shredder', -30, 0, 60, 0, false); this.shredder = s.dev; map.addProp('mach_conveyor', -30, 0, 60.6, 0, false); const heap = makeAssetGroup('yard_heap0'); heap.position.set(-30, 0, 71.6); map.land.add(heap); for (const o of heap.children) o.userData.shared = true; const a = 0.36; if (this.shredder) this.shredder.scraps = this.scraps = new Scraps(this, V(-30, 1.05, 61.2), V(-30, 1.05 + Math.tan(a) * 7.6, 68.9), heap);
    const c = map.addProp('mach_crusher', -30, 0, 88, 0, false); this.crusher = c.dev; void c;
  }
  clutter() {
    const g = this.game, map = g.map, R = this.R, put = (k, x, z, ry = 0, y = 0.02) => map.addProp(k, x, y, z, ry, false);
    put('yard_office', 22, 124, -0.35); put('yard_container', -26, 118, 0.1); put('yard_container_r', -29.2, 118.4, 0.08); put('yard_container_g', -27.6, 118, 0.12, 2.65); put('yard_container_r', 52, 112, 1.5); put('yard_container', 52.4, 108.6, 1.55); this.prop(put('yard_stairs', 69.2, 50.35, -P2)); put('yard_stairs', -28, 30, 0.6); put('yard_steps', 92, 110, 0.4);
    for (const [x, z] of [[-22, 80], [44, 92], [-8, 52], [96, 60], [-88, 64], [84, 100]]) put('yard_tower', x, z, R() * 6);
    for (const [k, x, z] of [['yard_heap1', -64, 40], ['yard_heap2', -14, 40], ['yard_heap2', -46, 78], ['yard_heap1', -90, 28], ['yard_heap0', 98, 114], ['yard_heap2', 28, 52], ['yard_heap0', 4, -14]]) put(k, x, z, R() * 6);
    for (let i = 0; i < 9; i++) put('yard_bale', -24 + (i % 3) * 2.1, 90 + Math.floor(i / 3 % 2) * 2.8, (R() - 0.5) * 0.1, 0.06 + (i > 5 ? 0.98 : 0)); for (let i = 0; i < 12; i++) put('yard_tyre', -20 + (i % 3) * 0.72, 108 + Math.floor(i / 6) * 0.72, R() * 6, 0.02 + Math.floor((i % 6) / 3) * 0.24); for (let i = 0; i < 4; i++) put('yard_bigtyre', -16 + i * 0.6, 112, 0.05); for (let i = 0; i < 6; i++) put('yard_barrier', -8 + i * 2.9, 134, 0); for (const [x, z] of [[60, 132], [-60, 130], [-100, 26], [112, -14], [-20, 140]]) put('yard_cactus', x, z, R() * 6);
    // the gate sign
    { const s = put('yard_sign', 0, 142, 0), c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#e9e2cf'; x.fillRect(0, 0, 1024, 256); x.fillStyle = '#b3261d'; x.fillRect(0, 0, 1024, 30); x.fillRect(0, 226, 1024, 30); x.fillStyle = '#1c1d20'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `900 104px ${SANS}`; x.fillText('BONEYARD SCRAP', 512, 112); x.font = `bold 40px ${SANS}`; x.fillText('AIRCRAFT, CARS AND METAL', 512, 188); for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(110,70,40,${0.04 + R() * 0.1})`; x.fillRect(R() * 1024, R() * 256, 2 + R() * 5, 20 + R() * 90); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; for (const k of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.5), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })); m.position.set(0, 4.5, 0.14 * k); if (k < 0) m.rotation.y = Math.PI; m.userData.keep = true; s.group.add(m); } }
    // scrub: one instanced mesh per material
    const N = g.isMobile ? 260 : 620, d = assetDef('yard_bush'), ms = d.whole.map((p) => { const m = new THREE.InstancedMesh(p.geo, assetMaterial(p.key), N); m.castShadow = false; m.receiveShadow = true; m.userData.shared = true; map.land.add(m); return m; }), mt = new THREE.Matrix4(), e = new THREE.Euler(); let i = 0, guard = 0; while (i < N && guard++ < 6000) { const far = R() < 0.55, x = (R() - 0.5) * (far ? 960 : 520), z = -28 + (R() - 0.5) * (far ? 880 : 350); if (x > -84 && x < 54 && z > -4 && z < 140 && R() < 0.94) continue; const s = 0.6 + R() * 1.5; mt.makeRotationFromEuler(e.set(0, R() * 6, 0)); mt.scale(_a.set(s, s * (0.7 + R() * 0.5), s)); mt.setPosition(x, 0, z); for (const m of ms) m.setMatrixAt(i, mt); i++; } for (const m of ms) { m.count = i; m.computeBoundingSphere(); }
  }
  tracks() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d'); for (const u of [58, 198]) { for (let y = 0; y < 256; y += 9) { x.fillStyle = `rgba(74,52,32,${0.13 + Math.random() * 0.10})`; x.fillRect(u - 17 + Math.random() * 2, y, 34, 5); } const g = x.createLinearGradient(u - 26, 0, u + 26, 0); g.addColorStop(0, 'rgba(90,64,40,0)'); g.addColorStop(0.5, 'rgba(90,64,40,.2)'); g.addColorStop(1, 'rgba(90,64,40,0)'); x.fillStyle = g; x.fillRect(u - 26, 0, 52, 256); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.aniso; const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, color: '#d8c8b0' }), V3 = [], U = [], I = [];
    const road = (pts, w) => { const cv = new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z))), n = Math.ceil(cv.getLength() / 3), o = V3.length / 3; for (let i = 0; i <= n; i++) { const p = cv.getPointAt(i / n), d = cv.getTangentAt(i / n), sx = -d.z * w / 2, sz = d.x * w / 2; V3.push(p.x + sx, 0.012, p.z + sz, p.x - sx, 0.012, p.z - sz); U.push(0, i * 1.6, 1, i * 1.6); if (i) { const k = o + i * 2; I.push(k - 2, k, k - 1, k - 1, k, k + 1); } } };
    road([[0, 160], [-2, 118], [2, 70], [-2, 14], [-4, -22]], 3); road([[2, 112], [36, 92], [92, 100], [112, 60], [116, -22], [240, -24]], 3); road([[-2, 108], [-46, 104], [-90, 100], [-96, 40], [-100, -24], [-240, -24]], 2.6); road([[-240, -114], [-120, -115], [40, -114], [180, -115], [240, -114]], 3); road([[-4, -22], [-50, -24], [-100, -24]], 2.4); road([[-4, -22], [50, -24], [116, -22]], 2.8); road([[-30, 104], [-38, 88], [-38, 66], [-22, 54]], 2.8);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V3, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const me = new THREE.Mesh(g, m); me.renderOrder = 1; this.game.map.land.add(me);
  }
  /** Bare ridges round the edge of the desert, paler the further off they are. */
  hills() {
    for (const [rad, h, col, sd] of [[620, 46, '#a88f72', 1], [760, 92, '#b7a690', 7]]) { const n = 200, P = [], I = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = Math.max(0.05, 0.42 + 0.5 * M.noise3(c * 2.2, s * 2.2, sd, sd) + 0.24 * M.noise3(c * 7, s * 7, sd, sd + 1) + 0.09 * M.noise3(c * 22, s * 22, sd, 3)); P.push(c * rad, -6, s * rad - 40, c * (rad + 60), h * k, s * (rad + 60) - 40); if (i) { const j = i * 2; I.push(j - 2, j - 1, j, j, j - 1, j + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); this.game.map.land.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide, fog: true }))); }
  }
  /** A corrugated fence all the way round: instanced panels, four long walls to run into. */
  fence() {
    const g = this.game, map = g.map, list = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), R = this.R, W = B.maxX - B.minX, H = B.maxZ - B.minZ; const add = (x, z, a) => list.push(m.compose(_a.set(x, 0, z), q.setFromAxisAngle(UP, a + (R() - 0.5) * 0.02), _b.set(1, 0.94 + R() * 0.12, 1)).clone());
    for (let x = B.minX + 2; x < B.maxX; x += 4) { add(x, B.minZ, 0); if (Math.abs(x) > 5) add(x, B.maxZ, Math.PI); } for (let z = B.minZ + 2; z < B.maxZ; z += 4) { add(B.minX, z, P2); add(B.maxX, z, -P2); }
    for (const p of assetDef('yard_fence').whole) { const me = new THREE.InstancedMesh(p.geo, assetMaterial(p.key), list.length); list.forEach((x, i) => me.setMatrixAt(i, x)); me.receiveShadow = true; me.castShadow = !g.isMobile; me.userData.shared = true; me.frustumCulled = false; map.land.add(me); }
    const cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2; for (const [x, z, a, b] of [[cx, B.minZ, W / 2, 0.1], [cx, B.maxZ, W / 2, 0.1], [B.minX, cz, 0.1, H / 2], [B.maxX, cz, 0.1, H / 2]]) { const c = map.stat(g.RAPIER.ColliderDesc.cuboid(a, 6, b).setTranslation(x, 6, z).setCollisionGroups(igroups(GROUP.STATIC, 0xffff))); g.colliderInfo.set(c.handle, { type: 'static', surface: 'metal' }); }
  }
  leave() { for (const p of this.planes) { p.mat.map.dispose(); p.mat.dispose(); p.mat.userData.ds.dispose(); } if (this.paints) for (const m of this.paints.values()) { m.map.dispose(); m.dispose(); m.userData.ds.dispose(); } this.paints = null; this.planes = []; this.lods.clear(); this.scraps = this.shredder = this.crusher = null; if (this.game.vehicles) this.game.vehicles.clear(); }
  tick(dt, cam) { if (this.scraps) this.scraps.tick(dt); this.k -= dt; for (const p of this.planes) if (p.queue.length || this.k <= 0) p.tick(p.mid.distanceTo(cam.position)); if (this.k <= 0) { this.k = 0.05; this.lod(cam.position); } }

  /* ------ help for everything that wrecks ------ */
  boom(p, k = 1) {
    const g = this.game; for (let i = 0; i < 26 * k; i++) { const a = rand(0, 6.3), s = rand(1, 5) * k; g.fx.dust.spawn({ x: p.x + Math.cos(a) * 1.5, y: 0.2, z: p.z + Math.sin(a) * 1.5, vx: Math.cos(a) * s, vy: rand(0.2, 1.4), vz: Math.sin(a) * s, life: rand(1.4, 3.6), s0: 0.6, s1: rand(2, 4.2), a0: 0.42, a1: 0, color: [0.72, 0.6, 0.45], drag: 1.7, grav: -0.05, rotV: rand(-0.6, 0.6) }); }
    if (g.audio.ready) { g.audio.noiseHit(p, 'lowpass', 160, 0.7, 1.0 * k, 0.55); g.audio.tone(p, 'sine', 62, 28, 0.8 * k, 0.5); }
  }
  /** Caught in a machine: the usual wounds and bleeding, only a lot of it. */
  maul(i, n) {
    const g = this.game; if (i.type === 'player') { const p = g.player; if (!g.vehicles.driving) p.hurt(n, { x: p.position.x + 0.3, y: 1, z: p.position.z }, 'melee'); return; } const npc = i.npc; if (!npc || (!npc.alive && !npc.living) || (npc.mauled || -9) > g.simTime - 0.3) return; npc.mauled = g.simTime;
    const b = npc.alive ? npc.body : npc.ragdoll && npc.ragdoll.parts.torso.body; if (!b || !b.isValid()) return; const t = V().copy(b.translation()), d = V(rand(-1, 1), -0.4, rand(-1, 1)).normalize(); g.characters.onBulletHit({ type: npc.alive ? 'npc' : 'ragdoll', npc, part: 'torso' }, { point: t, dir: d, normal: d.clone().negate(), impulse: 4, power: 1, damage: n * 3, edge: true, byNPC: true, from: t });
  }
  /** An explosion next to a hulk: skin flies off, and joints close by let go. */
  blast(p, pos, power, radius) {
    const X = this.game.destruction, c = p.group.position, reach = Math.min(radius, 6), near = p.sect.plane ? 0 : 1; const D = X.structure(p), l = pos.clone().sub(c).applyQuaternion(_q.copy(p.group.quaternion).invert()).add(D.off); let d = 1e9; for (const m of D.members) d = Math.min(d, Math.hypot(...[0, 1, 2].map((k) => Math.max(m.lo[k] - l.getComponent(k), 0, l.getComponent(k) - m.hi[k])))); if (d > reach) return;
    const f = 1 - d / reach, W = this.game.wrecks; W.dish(p, pos, reach * 0.8, Math.min(0.9, 0.35 + power * 0.3) * f); if (!X.rip(p, pos, { r: reach * 0.75, n: Math.round(2 + power * 4 * f), push: 5 + power * 4, tool: 'blast' }).length) { D.changed = true; X.mark(p); }
    if (p.sect.plane && f > 0.35) p.sect.plane.chop(p.sect, pos, Math.ceil(power * 2 * f), true); else if (near && f > 0.5) p.sect.fall?.();
  }
}
void isSeeThrough;
