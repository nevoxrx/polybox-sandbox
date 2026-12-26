// maker.js - turns a written description of an object into a real prop: solid parts, printed labels, insides, colliders,
// weight and pieces that come apart. The description is a list of small lines (one JSON object each), in centimetres:
// x to the right as seen from the front, y up from the surface it stands on, z towards the person looking at it.
import * as THREE from 'three';
import { crease } from './parts.js';
import { putDef, dropAsset, putTexture, putMaterial, texTone, assetMaterial, setAssetIcon, assetDef } from './assets.js';

const PI = Math.PI, TAU = PI * 2, C = Math.cos, S = Math.sin, CM = 0.01;
const num = (v, d = 0, a = -2000, b = 2000) => { v = typeof v === 'string' ? parseFloat(v) : v; return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
const vec = (v, d = [0, 0, 0], a, b) => (Array.isArray(v) ? d.map((q, i) => num(v[i], q, a, b)) : d.slice());
const str = (v, n = 60) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v)).replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
const hex = (v, d = '#8a8d92') => { const s = str(v, 9).trim(); return /^#[0-9a-f]{6}$/i.test(s) ? s : /^#[0-9a-f]{3}$/i.test(s) ? '#' + s.slice(1).split('').map((c) => c + c).join('') : d; };

/* what each kind of material is to the physics, and how strongly its pieces are fixed on */
export const KIND = {
  plastic: ['plastic', 'plastic', 'plastic_', 0.45, 0, 1050], metal: ['metal', 'metal', 'metal_', 0.34, 0.9, 5200], wood: ['wood', 'wood', 'wood_', 0.7, 0, 650], glass: ['glass', 'glass', 'glass_', 0.06, 0, 2500],
  ceramic: ['ceramic', 'ceramic', 'ceramic_', 0.22, 0, 2300], stone: ['stone', 'concrete', 'concrete_', 0.85, 0, 2400], fabric: ['cloth', 'fabric', 'fabric_', 0.95, 0, 300], leather: ['cloth', 'leather', 'leather_', 0.55, 0, 850],
  foam: ['foam', 'fabric', 'stuffing_', 0.95, 0, 60], rubber: ['rubber', 'rubber', 'rubber_', 0.85, 0, 1150], paper: ['card', 'paper', 'paper_', 0.85, 0, 700], card: ['card', 'cardboard', 'cardboard_', 0.85, 0, 350],
  food: ['food', 'food', 'food_', 0.6, 0, 900], circuit: ['pcb', 'plastic', 'pcb_', 0.5, 0.05, 1900], screen: ['lcd', 'glass', 'display_', 0.12, 0, 2200], tube: ['crt', 'glass', 'display_t', 0.12, 0, 2600], film: ['film', 'paper', 'film_', 0.4, 0, 900], wire: ['rubber', 'rubber', 'w_', 0.6, 0, 1600],
};
const ALSO = { steel: 'metal', aluminium: 'metal', aluminum: 'metal', brass: 'metal', copper: 'metal', iron: 'metal', cardboard: 'card', cloth: 'fabric', textile: 'fabric', silicone: 'rubber', pcb: 'circuit', lcd: 'screen', crt: 'tube', porcelain: 'ceramic', concrete: 'stone', marble: 'stone', sponge: 'foam', cable: 'wire', vinyl: 'plastic', resin: 'plastic', bamboo: 'wood', cork: 'wood' };
export const kindOf = (k, d = 'plastic') => { k = str(k, 20).toLowerCase(); return KIND[k] ? k : ALSO[k] || d; };
const HOLDS = [0, 14, 26, 44, 72, 130];
const GRAIN = { brushed: [['brushed'], 0.5], wood: [['wood_light', 'wood', 'walnut', 'wood_dark'], 0.7], painted: [['painted'], 0.7], fabric: [['fabric'], 0.2], knit: [['knit'], 0.15], leather: [['leather'], 0.26], rubber: [['rubber'], 0.3], plastic: [['plastic'], 0.4], rust: [['rust'], 0.7], concrete: [['concrete'], 1.2], marble: [['marble'], 0.8], cardboard: [['cardboard'], 0.7], circuit: [['pcb'], 0.075], worn: [['worn'], 0.2] };
const GRAIN_OF = { wood: 'wood', fabric: 'fabric', leather: 'leather', card: 'cardboard', rubber: 'rubber', circuit: 'circuit' };

/* ------------------------------------------------ reading the lines ------------------------------------------------ */
/** Read whatever part of the text is complete: one JSON object per line, with or without a code fence or commas round it. */
export function readLines(text) {
  const out = []; let depth = 0, from = -1, q = false, esc = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') q = false; continue; } if (c === '"') { if (depth) q = true; } else if (c === '{') { if (!depth++) from = i; } else if (c === '}') { if (depth && !--depth) { try { out.push(JSON.parse(text.slice(from, i + 1))); } catch { /* a broken line is left out */ } } } }
  return out;
}
export const blank = () => ({ o: null, mats: {}, pieces: {}, parts: [], pics: {}, doors: [] });
/** Put lines into a blueprint; later lines about the same thing win. Corrections: {"fix":n,...}, {"drop":[n]}. */
export function addLines(bp, lines, inside = false) {
  for (const l of lines) {
    if (!l || typeof l !== 'object') continue;
    if (l.object !== undefined || l.size_cm && !l.part) { bp.o = { ...(bp.o || {}), ...l }; continue; }
    if (l.fix !== undefined) { const i = num(l.fix, -1), p = bp.parts[i]; if (p) { const { fix, ...rest } = l; void fix; bp.parts[i] = { ...p, ...rest }; } continue; }
    if (l.drop !== undefined) { for (const i of [].concat(l.drop)) if (typeof i === 'string') { bp.parts = bp.parts.map((p) => (p.piece === i ? { ...p, gone: true } : p)); if (bp.doors) bp.doors = bp.doors.filter((d) => [].concat(d.hinge || d.slide)[0] !== i); } else if (bp.parts[i]) bp.parts[i] = { ...bp.parts[i], gone: true }; continue; }
    if (l.hinge !== undefined || l.slide !== undefined) { const D = bp.doors ||= [], w = [].concat(l.hinge || l.slide).map((s) => str(s, 32)), i = D.findIndex((d) => [].concat(d.hinge || d.slide).some((s) => w.includes(s))); if (i >= 0) D[i] = l; else if (D.length < 14) D.push(l); continue; }
    if (l.part !== undefined) { if (bp.parts.length < 420) bp.parts.push(inside && !bp.pieces[l.piece] ? { ...l } : l); continue; }
    if (l.mat !== undefined && l.piece === undefined) { if (Object.keys(bp.mats).length < 60 || bp.mats[l.mat]) bp.mats[str(l.mat, 24)] = { ...(bp.mats[str(l.mat, 24)] || {}), ...l }; continue; }
    if (l.piece !== undefined) { const k = str(l.piece, 32); if (Object.keys(bp.pieces).length < 48 || bp.pieces[k]) bp.pieces[k] = { ...(bp.pieces[k] || {}), ...l, ...(inside ? { inside: true } : {}) }; }
  }
  return bp;
}

/* ------------------------------------------------ shapes, in metres, depth along z ------------------------------------------------ */
/** Rounded rectangle with a fixed number of points, anticlockwise. */
function rr(w, h, r, k) { r = Math.max(0, Math.min(r, w / 2, h / 2)); const l = []; for (let q = 0; q < 4; q++) { const cx = (q === 0 || q === 3 ? 1 : -1) * (w / 2 - r), cy = (q < 2 ? 1 : -1) * (h / 2 - r); for (let i = 0; i <= k; i++) { const a = (q + i / k) * PI / 2; l.push([cx + C(a) * r, cy + S(a) * r]); } } return l; }
const oval = (w, h, e, n) => { const l = [], p = 2 / Math.max(1, e); for (let i = 0; i < n; i++) { const a = i / n * TAU, c = C(a), s = S(a); l.push([Math.sign(c) * Math.abs(c) ** p * w / 2, Math.sign(s) * Math.abs(s) ** p * h / 2]); } return l; };
/** Skin over a row of loops [{ p: [[x, y]...], z, x, y }], with the ends closed if asked. */
function skin(L, a = true, b = true, ring = false) {
  const P = [], v = (l, i) => { const q = l.p[i]; return [q[0] + (l.x || 0), q[1] + (l.y || 0), l.z]; }, n = L[0].p.length, tri = (x, y, z) => { const u = [y[0] - x[0], y[1] - x[1], y[2] - x[2]], w = [z[0] - x[0], z[1] - x[1], z[2] - x[2]], c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; if (c[0] * c[0] + c[1] * c[1] + c[2] * c[2] > 1e-18) P.push(...x, ...y, ...z); };
  const m = ring ? L.length : L.length - 1; for (let j = 0; j < m; j++) { const A = L[j], B = L[(j + 1) % L.length]; for (let i = 0; i < n; i++) { const k = (i + 1) % n, p = v(A, i), q = v(A, k), r = v(B, k), s = v(B, i); tri(p, q, r); tri(p, r, s); } }
  const cap = (l, up) => { let x = 0, y = 0; for (const q of l.p) { x += q[0]; y += q[1]; } const o = [x / n + (l.x || 0), y / n + (l.y || 0), l.z]; for (let i = 0; i < n; i++) { const p = v(l, i), q = v(l, (i + 1) % n); if (up) tri(o, p, q); else tri(o, q, p); } };
  if (!ring) { if (a) cap(L[0], false); if (b) cap(L[L.length - 1], true); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g;
}
/** The profile of a body with softened end edges: [how far in, z]. */
const ends = (d, e) => { const n = e > 0.0035 ? 3 : e > 0.0004 ? 2 : 0, l = []; if (!n) return [[0, -d / 2], [0, d / 2]]; for (let i = 0; i <= n; i++) { const a = i / n * PI / 2; l.push([e * (1 - S(a)), -d / 2 + e * (1 - C(a))]); } for (let i = n; i >= 0; i--) { const a = i / n * PI / 2; l.push([e * (1 - S(a)), d / 2 - e * (1 - C(a))]); } return l; };
/** Body from an outline that can be drawn in by an amount: solid, hollow, or open at either end. */
function body(out, d, e, wall, open0, open1, taper) {
  const mk = (i, z, dep = 0) => { const t = z / d + 0.5, k = taper ? [1 + (taper[0] - 1) * t, 1 + (taper[1] - 1) * t] : null, p = out(i + dep, k); return { p, z, x: taper ? (taper[2] || 0) * t : 0, y: taper ? (taper[3] || 0) * t : 0 }; };
  const E = ends(d, e), O = E.map(([i, z]) => mk(i, z)); if (!wall) return skin(O);
  const t = wall, z0 = open0 ? -d / 2 : -d / 2 + t, z1 = open1 ? d / 2 : d / 2 - t, I = [mk(t, z1), mk(t, z0)];
  if (open0 && open1) return skin([...O, ...I], false, false, true);
  if (open1) return skin([...O, ...I], true, true); // over the rim and down to the floor
  if (open0) { const A = [mk(t, z1), mk(t, z0), ...O]; return skin(A, true, true); }
  const a = skin(O), b = skin(I), P = new Float32Array(a.attributes.position.count * 3 + b.attributes.position.count * 3); P.set(a.attributes.position.array); P.set(b.attributes.position.array, a.attributes.position.count * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); return g;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const TURN = { x: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, PI / 2, 0)), y: new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, 0)), z: new THREE.Quaternion() };
const FACE = { front: [0, 0, 0], back: [0, PI, 0], right: [0, PI / 2, 0], left: [0, -PI / 2, 0], top: [-PI / 2, 0, 0], bottom: [PI / 2, 0, 0] };
const axisOf = (v, d) => (v === 'x' || v === 'y' || v === 'z' ? v : d), D2R = PI / 180;
const OPEN = { front: ['z', 1], back: ['z', 0], top: ['y', 1], bottom: ['y', 0], right: ['x', 1], left: ['x', 0] };

/** One part: its mesh and what the physics needs to know, both about its own middle. */
function shape(p, det) {
  const seg = (r) => Math.max(12, Math.min(det > 0.8 ? 48 : 30, Math.round((14 + r * 260) * det))), k = str(p.part, 16).toLowerCase(), wall = num(p.wall, 0, 0, 200) * CM; let ax, open = [].concat(p.open || []).map((o) => OPEN[str(o, 8)]).filter(Boolean);
  if (k === 'box') {
    const [w, h, d] = vec(p.size, [10, 10, 10], 0.02, 3000).map((v) => v * CM); ax = open.length ? open[0][0] : axisOf(p.axis, 'z'); open = open.filter((o) => o[0] === ax);
    const [a, b, n] = ax === 'z' ? [w, h, d] : ax === 'y' ? [w, d, h] : [d, h, w], r = Math.min(num(p.round, 0, 0) * CM, a / 2, b / 2), e = Math.min(num(p.edge, Math.min(a, b, n) > 0.02 ? 0.08 : 0, 0) * CM, a * 0.45, b * 0.45, n * 0.45), kk = r > 0.0008 ? Math.max(2, Math.round((r > 0.02 ? 7 : 4) * det)) : 1;
    const s2 = Array.isArray(p.size2) ? vec(p.size2, [a / CM, b / CM], 0.02) : null, sh = vec(p.shift2, [0, 0]).map((v) => v * CM), T = s2 || sh[0] || sh[1] ? [s2 ? s2[0] * CM / a : 1, s2 ? s2[1] * CM / b : 1, ax === 'x' ? -sh[0] : sh[0], ax === 'y' ? -sh[1] : sh[1]] : null, flip = T && ax === 'z';
    // for z the second size is the back, for the others the top or the right
    const TT = flip ? [1 / T[0], 1 / T[1], -T[2], -T[3]] : T, A = flip ? a * T[0] : a, B = flip ? b * T[1] : b, out = (i, q) => rr(Math.max(1e-4, (A - 0) * (q ? q[0] : 1) - 2 * i), Math.max(1e-4, B * (q ? q[1] : 1) - 2 * i), Math.max(kk > 1 ? 1e-5 : 0, r - i), kk);
    const W = Math.min(wall, a * 0.45, b * 0.45, n * 0.45), g = body(out, n, e, W, open.some((o) => !o[1]), open.some((o) => o[1]), TT); if (flip) g.translate(T[2], T[3], 0);
    return { g, ax, t: T ? 'hull' : 'box', half: [w / 2, h / 2, d / 2], wall: W, open, vol: W ? (a * b * n - (a - 2 * W) * (b - 2 * W) * (n - 2 * W)) : a * b * n * (T ? (1 + T[0] * T[1]) / 2 : 1), box: [w, h, d] };
  }
  if (k === 'cyl' || k === 'cylinder' || k === 'cone' || k === 'tube') {
    const r = num(p.r, 5, 0.02) * CM, r2 = p.r2 === undefined ? r : num(p.r2, 5, 0) * CM, h = num(p.h, 10, 0.02) * CM; ax = open.length ? open[0][0] : axisOf(p.axis, 'y'); open = open.filter((o) => o[0] === ax); const flip = ax === 'z' && r2 !== r, a = flip ? r2 : r, b = flip ? r : r2;
    const n = p.sides ? Math.round(num(p.sides, 6, 3, 40)) : seg(Math.max(r, r2)), R = Math.max(a, 1e-5), W = Math.min(wall, r * 0.92, h * 0.45), e = Math.min(num(p.edge, r > 0.01 ? 0.06 : 0, 0) * CM, r * 0.5, h * 0.45), off = p.sides ? PI / n : 0;
    const g = body((i, q) => { const x = Math.max(1e-5, R * (q ? q[0] : 1) - i), l = []; for (let j = 0; j < n; j++) { const t = j / n * TAU + off; l.push([C(t) * x, S(t) * x]); } return l; }, h, e, W, open.some((o) => !o[1]), open.some((o) => o[1]), a === b ? null : [Math.max(b, 1e-5) / R, Math.max(b, 1e-5) / R]);
    return { g, ax, t: r === r2 && !p.sides ? 'cyl' : 'hull', r: Math.max(r, r2), h, wall: W, open, vol: PI * h * (r * r + r * r2 + r2 * r2) / 3 - (W ? PI * Math.max(0, r - W) ** 2 * (h - 2 * W) : 0), box: ax === 'y' ? [2 * r, h, 2 * r] : ax === 'x' ? [h, 2 * r, 2 * r] : [2 * r, 2 * r, h] };
  }
  if (k === 'ball' || k === 'sphere' || k === 'dome') {
    const s = Array.isArray(p.size) ? vec(p.size, [10, 10, 10], 0.05).map((v) => v * CM) : Array(3).fill(num(p.r, 5, 0.03) * 2 * CM), c = Array.isArray(p.cut) ? vec(p.cut, [0, 1], 0, 1) : k === 'dome' ? [0.5, 1] : [0, 1], n = seg(Math.max(...s) / 2), m = Math.max(4, Math.round(n / 2)), L = []; ax = axisOf(p.axis, 'y');
    const [a, b, d] = ax === 'z' ? s : ax === 'y' ? [s[0], s[2], s[1]] : [s[2], s[1], s[0]]; for (let i = 0; i <= m; i++) { const t0 = -PI / 2 + PI * c[0], t = t0 + (c[1] - c[0]) * PI * i / m; L.push({ p: oval(Math.max(1e-5, a * C(t)), Math.max(1e-5, b * C(t)), num(p.square, 2, 1.2, 12), n), z: S(t) * d / 2 }); }
    return { g: skin(L), ax, t: s[0] === s[1] && s[1] === s[2] && c[0] === 0 && c[1] === 1 ? 'ball' : 'hull', r: s[0] / 2, vol: PI / 6 * s[0] * s[1] * s[2] * (c[1] - c[0]), box: s };
  }
  if (k === 'loft') {
    ax = axisOf(p.axis, 'z'); let R = (p.rings || []).filter(Array.isArray).map((q) => [num(q[0]) * CM, Math.max(1e-5, num(q[1], 1, 0) * CM), Math.max(1e-5, num(q[2], 1, 0) * CM), num(q[3]) * CM * (ax === 'x' ? -1 : 1), num(q[4]) * CM * (ax === 'y' ? -1 : 1), num(q[5], 2.4, 1, 14)]).sort((a, b) => a[0] - b[0]); if (R.length < 2) return null;
    const n = Math.round(36 * det), st = p.straight ? 1 : R.length > 7 ? 2 : 3, F = []; for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < st; j++) { const t = j / st, A = R[Math.max(0, i - 1)], B = R[i], D = R[i + 1], E = R[Math.min(R.length - 1, i + 2)]; F.push(B.map((_, q) => { if (!j) return B[q]; const m1 = (D[q] - A[q]) / Math.max(1e-6, D[0] - A[0]) * (D[0] - B[0]), m2 = (E[q] - B[q]) / Math.max(1e-6, E[0] - B[0]) * (D[0] - B[0]), t2 = t * t, t3 = t2 * t; const o = (2 * t3 - 3 * t2 + 1) * B[q] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * D[q] + (t3 - t2) * m2; return q === 0 ? B[0] + (D[0] - B[0]) * t : q === 1 || q === 2 ? Math.max(1e-5, o) : o; })); } F.push(R[R.length - 1]);
    const lp = (q, i) => ({ p: oval(Math.max(1e-5, q[1] - 2 * i), Math.max(1e-5, q[2] - 2 * i), q[5], n), z: q[0], x: q[3], y: q[4] }), W = wall, z0 = open.some((o) => !o[1]), z1 = open.some((o) => o[1]), e0 = z0 ? 0 : num(p.edge, Math.min(F[0][1], F[0][2]) * 14, 0) * CM, e1 = z1 ? 0 : num(p.edge, Math.min(F[F.length - 1][1], F[F.length - 1][2]) * 14, 0) * CM, O = []; for (let i = 0; e0 > 3e-4 && i < 3; i++) { const a = i / 3 * PI / 2; O.push(lp([F[0][0] + e0 * (1 - C(a)) * 0.6, ...F[0].slice(1)], e0 * (1 - S(a)))); } for (const q of F) if ((q[0] > F[0][0] + e0 * 0.6 || !(e0 > 3e-4)) && (q[0] < F[F.length - 1][0] - e1 * 0.6 || !(e1 > 3e-4))) O.push(lp(q, 0)); for (let i = 2; e1 > 3e-4 && i >= 0; i--) { const a = i / 3 * PI / 2, q = F[F.length - 1]; O.push(lp([q[0] - e1 * (1 - C(a)) * 0.6, ...q.slice(1)], e1 * (1 - S(a)))); } let g; if (W && (z1 || !z0)) { const I = F.map((q) => lp(q, W)).reverse(); if (!z0) I[I.length - 1] = { ...I[I.length - 1], z: I[I.length - 1].z + W }; if (!z1) { g = skin(O); } else g = skin([...O, ...I], !z0, !z0, z0); } else g = skin(O);
    let v = 0; for (let i = 1; i < F.length; i++) v += (F[i][1] * F[i][2] + F[i - 1][1] * F[i - 1][2]) / 2 * 0.82 * (F[i][0] - F[i - 1][0]); return { g, ax, t: 'hull', vol: W ? v * 0.3 : v, wall: W && z1 ? W : 0, soft: true };
  }
  if (k === 'lathe') {
    ax = axisOf(p.axis, 'y'); const L = (p.profile || []).filter(Array.isArray).map((q) => [Math.max(0, num(q[0])) * CM, num(q[1]) * CM]); if (L.length < 2) return null; let R = 0; for (const q of L) R = Math.max(R, q[0]); if (R < 1e-4) return null; const n = seg(R);
    let P = L; if (p.smooth) { const c = new THREE.CatmullRomCurve3(L.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal'); P = c.getPoints(Math.min(60, L.length * 4)).map((q) => [Math.max(0, q.x), q.y]); }
    let ar = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; ar += a[0] * b[1] - b[0] * a[1]; } if (ar < 0) P = P.slice().reverse(); // the solid lies on the left of the line
    const g = skin(P.map(([r, y]) => ({ p: Array.from({ length: n }, (_, i) => { const a = i / n * TAU, q = Math.max(r, 1e-6); return [C(a) * q, S(a) * q]; }), z: y })), P[0][0] > 1e-5, P[P.length - 1][0] > 1e-5); let v = 0, y0 = 1e9, y1 = -1e9; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; v += (a[0] * a[0] + a[0] * b[0] + b[0] * b[0]) / 3 * (b[1] - a[1]); y0 = Math.min(y0, a[1]); y1 = Math.max(y1, a[1]); }
    return { g, ax, t: 'hull', r: R, h: y1 - y0, vol: Math.abs(v) * PI };
  }
  if (k === 'plate') {
    ax = axisOf(p.axis, 'z'); let O = (p.outline || []).filter(Array.isArray).map((q) => new THREE.Vector2(num(q[0]) * CM, num(q[1]) * CM * (1))); if (O.length < 3) return null; const d = num(p.depth, 1, 0.02) * CM; if (ax === 'x') O.forEach((q) => { q.x = -q.x; }); if (ax === 'y') O.forEach((q) => { q.y = -q.y; });
    if (p.smooth) O = new THREE.CatmullRomCurve3(O.map((q) => new THREE.Vector3(q.x, q.y, 0)), true, 'centripetal').getPoints(Math.min(90, O.length * 5)).slice(0, -1).map((q) => new THREE.Vector2(q.x, q.y)); if (THREE.ShapeUtils.area(O) < 0) O.reverse();
    const s = new THREE.Shape(O); for (const h of (p.holes || []).slice(0, 60)) { let H = null; if (Array.isArray(h) && Array.isArray(h[0])) H = h.map((q) => new THREE.Vector2(num(q[0]) * CM * (ax === 'x' ? -1 : 1), num(q[1]) * CM * (ax === 'y' ? -1 : 1))); else if (Array.isArray(h) && h.length >= 3) { const r = num(h[2], 0.2, 0.02) * CM; H = Array.from({ length: 14 }, (_, i) => new THREE.Vector2(num(h[0]) * CM * (ax === 'x' ? -1 : 1) + C(i / 14 * TAU) * r, num(h[1]) * CM * (ax === 'y' ? -1 : 1) + S(i / 14 * TAU) * r)); } if (H && H.length > 2) { if (THREE.ShapeUtils.area(H) > 0) H.reverse(); s.holes.push(new THREE.Path(H)); } }
    const e = Math.min(num(p.edge, 0.05, 0) * CM, d * 0.3, 0.02), g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-5, d - 2 * e), bevelEnabled: e > 1e-5, bevelSize: e, bevelThickness: e, bevelOffset: -e, bevelSegments: e > 0.003 ? 3 : 1, curveSegments: 1 }); g.translate(0, 0, -d / 2 + (e > 1e-5 ? e : 0)); return { g: bare(g), ax, t: 'hull', vol: Math.abs(THREE.ShapeUtils.area(O)) * d };
  }
  if (k === 'ring' || k === 'torus') { ax = axisOf(p.axis, 'y'); const R = num(p.r, 5, 0.05) * CM, t = Math.min(num(p.tube, 0.5, 0.01) * CM, R), arc = num(p.arc, 360, 5, 360) * D2R, g = new THREE.TorusGeometry(R, t, Math.max(8, Math.round(12 * det)), Math.max(8, Math.round(seg(R) * arc / TAU)), arc); return { g: bare(g), ax, t: 'ring', r: R, tube: t, arc, vol: PI * t * t * R * arc }; }
  if (k === 'wire' || k === 'pipe') { const P = (p.path || []).filter(Array.isArray).slice(0, 40).map((q) => new THREE.Vector3(num(q[0]) * CM, num(q[1]) * CM, num(q[2]) * CM)); if (P.length < 2) return null; const r = num(p.r, 0.3, 0.02) * CM; let cv; if (p.sharp) { cv = new THREE.CurvePath(); for (let i = 1; i < P.length; i++) cv.add(new THREE.LineCurve3(P[i - 1], P[i])); } else cv = new THREE.CatmullRomCurve3(P, false, 'centripetal'); const n = Math.min(80, (P.length - 1) * (p.sharp ? 4 : 8)), sd = r > 0.004 ? 12 : 7, T = [bare(new THREE.TubeGeometry(cv, n, r, sd, false))]; for (const [t, s] of [[0, -1], [1, 1]]) { const c = new THREE.CircleGeometry(r, sd), d = cv.getTangentAt(t).multiplyScalar(s); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d)); const o = cv.getPointAt(t); c.translate(o.x, o.y, o.z); T.push(bare(c)); } return { g: join(T.map((g) => ({ g }))), ax: 'z', t: 'wire', pts: P, r, vol: PI * r * r * cv.getLength(), soft: true }; }
  return null;
}
function bare(g) { g = g.index ? g.toNonIndexed() : g; const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); return o; }
function join(L) { let n = 0; for (const { g } of L) n += g.attributes.position.count; const o = new THREE.BufferGeometry(); for (const [k, z] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) { if (!L.every(({ g }) => g.attributes[k])) continue; const a = new Float32Array(n * z); let i = 0; for (const { g } of L) { a.set(g.attributes[k].array, i); i += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, z)); } return o; }

/* ------------------------------------------------ printing: labels, screens, cut-outs of a photo ------------------------------------------------ */
const FONT = { sans: 'Arial, Helvetica, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: '"Courier New", monospace', narrow: '"Arial Narrow", "Roboto Condensed", Arial, sans-serif', round: '"Arial Rounded MT Bold", "Nunito", Arial, sans-serif', wide: 'Verdana, Arial, sans-serif', script: '"Brush Script MT", "Segoe Script", cursive' };
/** Cut a four-cornered area out of a picture and lay it flat. q: corners as fractions, top left first, clockwise. */
export function flatten(img, q, W, H) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, c0 = document.createElement('canvas'); c0.width = iw; c0.height = ih; const x0 = c0.getContext('2d', { willReadFrequently: true }); x0.drawImage(img, 0, 0); const D = x0.getImageData(0, 0, iw, ih).data;
  const [a, b, c, d] = q.map(([x, y]) => [x * iw, y * ih]), dx1 = b[0] - c[0], dx2 = d[0] - c[0], sx = a[0] - b[0] + c[0] - d[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], sy = a[1] - b[1] + c[1] - d[1], den = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den, A = b[0] - a[0] + g * b[0], B = d[0] - a[0] + h * d[0], E = b[1] - a[1] + g * b[1], F = d[1] - a[1] + h * d[1];
  const o = document.createElement('canvas'); o.width = W; o.height = H; const x = o.getContext('2d'), I = x.createImageData(W, H), O = I.data, step = Math.max(1, Math.min(3, Math.round(Math.hypot(A, E) / W))); let k = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++, k += 4) { let r = 0, gg = 0, bb = 0, n = 0; for (let s = 0; s < step; s++) for (let t = 0; t < step; t++) { const u = (i + (s + 0.5) / step) / W, v = (j + (t + 0.5) / step) / H, w = g * u + h * v + 1, px = Math.min(iw - 1, Math.max(0, ((A * u + B * v + a[0]) / w) | 0)), py = Math.min(ih - 1, Math.max(0, ((E * u + F * v + a[1]) / w) | 0)), m = (py * iw + px) * 4; r += D[m]; gg += D[m + 1]; bb += D[m + 2]; n++; } O[k] = r / n; O[k + 1] = gg / n; O[k + 2] = bb / n; O[k + 3] = 255; }
  x.putImageData(I, 0, 0); return o;
}
/** Draw a label. Coordinates in centimetres from its top left corner, y down. */
function drawLabel(x, p, w, h, X, Y, k, pics) {
  x.save(); x.beginPath(); const r = num(p.round, 0, 0) * k, W = w * k, H = h * k; if (r > 0.5 && x.roundRect) x.roundRect(X, Y, W, H, Math.min(r, W / 2, H / 2)); else x.rect(X, Y, W, H); x.clip(); if (p.bg) { x.fillStyle = hex(p.bg, '#ffffff'); x.fillRect(X, Y, W, H); } x.translate(X, Y); x.scale(k, k);
  for (const o of (Array.isArray(p.draw) ? p.draw : []).slice(0, 160)) { if (!Array.isArray(o)) continue; const n = (i, d = 0) => num(o[i], d), col = (i, d = '#111111') => hex(o[i], d); x.beginPath();
    switch (o[0]) {
      case 'rect': x.fillStyle = col(5); if (n(6) > 0 && x.roundRect) x.roundRect(n(1), n(2), n(3), n(4), Math.min(n(6), Math.abs(n(3)) / 2, Math.abs(n(4)) / 2)); else x.rect(n(1), n(2), n(3), n(4)); x.fill(); break;
      case 'frame': x.strokeStyle = col(5); x.lineWidth = n(6, 0.1); if (n(7) > 0 && x.roundRect) x.roundRect(n(1), n(2), n(3), n(4), n(7)); else x.rect(n(1), n(2), n(3), n(4)); x.stroke(); break;
      case 'circle': x.fillStyle = col(4); x.arc(n(1), n(2), Math.max(0, n(3)), 0, TAU); x.fill(); break;
      case 'circleline': x.strokeStyle = col(4); x.lineWidth = n(5, 0.1); x.arc(n(1), n(2), Math.max(0, n(3)), 0, TAU); x.stroke(); break;
      case 'oval': x.fillStyle = col(5); x.ellipse(n(1), n(2), Math.max(0, n(3)), Math.max(0, n(4)), n(6) * D2R, 0, TAU); x.fill(); break;
      case 'line': x.strokeStyle = col(6); x.lineWidth = n(5, 0.1); x.lineCap = 'round'; x.moveTo(n(1), n(2)); x.lineTo(n(3), n(4)); x.stroke(); break;
      case 'poly': if (Array.isArray(o[1]) && o[1].length > 2) { x.fillStyle = col(2); o[1].slice(0, 80).forEach((q, i) => { if (i) x.lineTo(num(q[0]), num(q[1])); else x.moveTo(num(q[0]), num(q[1])); }); x.closePath(); x.fill(); } break;
      case 'dots': { const nx = Math.min(80, Math.max(1, n(5, 1))), ny = Math.min(80, Math.max(1, n(6, 1))); x.fillStyle = col(8); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const u = n(1) + (nx > 1 ? n(3) * i / (nx - 1) : 0), v = n(2) + (ny > 1 ? n(4) * j / (ny - 1) : 0); x.moveTo(u + n(7, 0.05), v); x.arc(u, v, Math.max(0.005, n(7, 0.05)), 0, TAU); } x.fill(); break; }
      case 'lines': { const m = Math.min(120, Math.max(1, n(5, 1))), across = o[8] === 'x'; x.fillStyle = col(7); for (let i = 0; i < m; i++) { const t = m > 1 ? i / (m - 1) : 0; if (across) x.rect(n(1) + (n(3) - n(6, 0.1)) * t, n(2), n(6, 0.1), n(4)); else x.rect(n(1), n(2) + (n(4) - n(6, 0.1)) * t, n(3), n(6, 0.1)); } x.fill(); break; }
      case 'fade': { const g = o[7] === 'x' ? x.createLinearGradient(n(1), 0, n(1) + n(3), 0) : x.createLinearGradient(0, n(2), 0, n(2) + n(4)); g.addColorStop(0, col(5)); g.addColorStop(1, col(6)); x.fillStyle = g; x.fillRect(n(1), n(2), n(3), n(4)); break; }
      case 'text': { const z = Math.max(0.02, n(3, 1)), t = str(o[4], 90), al = ['left', 'center', 'right'].includes(o[6]) ? o[6] : 'center', st = str(o[7], 30); x.fillStyle = col(5); x.textAlign = al; x.textBaseline = 'middle'; const f = Object.keys(FONT).find((q) => st.includes(q)) || 'sans', q = 100 / k; void q; x.save(); x.translate(n(1), n(2)); if (n(9)) x.rotate(n(9) * D2R); x.scale(z / 72, z / 72); x.font = `${st.includes('italic') ? 'italic ' : ''}${st.includes('black') ? '900' : st.includes('bold') ? '700' : '400'} 100px ${FONT[f]}`; const room = al === 'left' ? w - n(1) : al === 'right' ? n(1) : 2 * Math.min(n(1), w - n(1)), lim = (n(8) || Math.max(0.1, room * 0.98)) * 72 / z; x.fillText(t, 0, 4, lim); x.restore(); break; }
      case 'pic': { const im = pics && pics[o[1]]; if (im) x.drawImage(im, n(2), n(3), n(4, w), n(5, h)); break; }
      default: }
  }
  x.restore();
}
/** Pack all labels of one object into one picture. */
function printAll(L, pics, big) {
  const N = big ? 1536 : 1024, sizes = L.map((l) => [l.w, l.h]); let k = 90; const place = (k) => { const o = sizes.map(([w, h], i) => ({ i, w: Math.max(2, Math.ceil(w * k)) + 4, h: Math.max(2, Math.ceil(h * k)) + 4 })).sort((a, b) => b.h - a.h); let x = 0, y = 0, row = 0; for (const c of o) { if (c.w > N || c.h > N) return null; if (x + c.w > N) { x = 0; y += row; row = 0; } if (y + c.h > N) return null; c.x = x + 2; c.y = y + 2; x += c.w; row = Math.max(row, c.h); } o.H = y + row; return o; };
  let o = null; for (let i = 0; i < 60 && !(o = place(k)); i++) k *= 0.88; if (!o) return null; const cv = document.createElement('canvas'); let H = 32; while (H < o.H) H *= 2; H = Math.min(N, H); cv.width = N; cv.height = H; const x = cv.getContext('2d');
  for (const c of o) { const l = L[c.i]; try { drawLabel(x, l.p, l.w, l.h, c.x, c.y, k, pics); } catch (e) { console.warn('label', e && e.message); } l.uv = [c.x / N, 1 - (c.y + l.h * k) / H, (c.x + l.w * k) / N, 1 - c.y / H]; }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/* ------------------------------------------------ putting it together ------------------------------------------------ */
let SERIAL = 0;
/** Which copies of a part there are: rows, circles and a mirrored twin. */
function copies(p) {
  let L = [new THREE.Matrix4()]; const add = (f) => { const o = []; for (const m of L) for (const q of f) o.push(new THREE.Matrix4().multiplyMatrices(q, m)); L = o.slice(0, 160); };
  if (p.rep && typeof p.rep === 'object') { const n = vec(p.rep.n, [1, 1, 1], 1, 60).map(Math.round), s = vec(p.rep.step, [0, 0, 0]), M = []; for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) M.push(new THREE.Matrix4().makeTranslation(i * s[0] * CM, j * s[1] * CM, k * s[2] * CM)); add(M.slice(0, 160)); }
  if (p.spin && typeof p.spin === 'object') { const n = Math.round(num(p.spin.n, 4, 1, 80)), c = vec(p.spin.about, vec(p.at)).map((v) => v * CM), a = axisOf(p.spin.axis, 'y'), full = num(p.spin.arc, 360, 1, 360) * D2R, M = []; for (let i = 0; i < n; i++) { const t = full >= TAU - 0.01 ? i / n * TAU : n > 1 ? i / (n - 1) * full : 0; _q.setFromAxisAngle(_v.set(+(a === 'x'), +(a === 'y'), +(a === 'z')), t); M.push(new THREE.Matrix4().makeTranslation(...c).multiply(new THREE.Matrix4().makeRotationFromQuaternion(_q)).multiply(new THREE.Matrix4().makeTranslation(-c[0], -c[1], -c[2]))); } add(M); }
  if (p.mirror === 'x' || p.mirror === 'z' || p.mirror === true) add([new THREE.Matrix4(), new THREE.Matrix4().makeScale(p.mirror === 'z' ? 1 : -1, 1, p.mirror === 'z' ? -1 : 1)]);
  return L;
}
const HULL_DIRS = (() => { const l = []; for (let i = 0; i < 34; i++) { const y = 1 - (i + 0.5) / 17, r = Math.sqrt(1 - y * y), a = i * 2.399963; l.push([C(a) * r, y, S(a) * r]); } for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) l.push([x, y, z]); return l; })();
function hullOf(P) { const o = [], seen = new Set(); for (const d of HULL_DIRS) { let b = 0, bd = -1e9; for (let i = 0; i < P.length; i += 3) { const q = P[i] * d[0] + P[i + 1] * d[1] + P[i + 2] * d[2]; if (q > bd + 1e-7) { bd = q; b = i; } } if (!seen.has(b)) { seen.add(b); o.push(P[b], P[b + 1], P[b + 2]); } } return o; }

/**
 * Build the prop. bp: a blueprint from addLines. o: { id, pics: { name: image }, phone }.
 * Returns { id, meta, notes, tris, pieces } or null if there is nothing solid in it.
 */
export function make(bp, o = {}) {
  const det = o.phone ? 0.72 : 1, H = bp.o || {}, notes = [], id = o.id || 'found_' + (Date.now().toString(36) + (SERIAL++).toString(36)), tag = id.replace(/[^a-z0-9]/gi, '');
  const mats = new Map(), matKey = (n) => {
    const name = str(n, 24) || 'body'; if (mats.has(name)) return mats.get(name); const m = bp.mats[name] || {}, k = kindOf(m.kind, kindOf(H.kind)), K = KIND[k], glass = num(m.see_through, k === 'glass' && m.see_through === undefined ? 0.65 : 0, 0, 1), key = `${K[2]}${tag}_${mats.size}`, col = hex(m.color, '#8a8d92'), glow = num(m.glow, 0, 0, 1);
    const g = str(m.grain, 12).toLowerCase(), gr = GRAIN[g] ? g : g === 'none' ? null : m.see_through ? null : GRAIN_OF[k], s = { tint: col.slice(1), rough: num(m.rough, K[3], 0.03, 1), metal: num(m.metal, K[4], 0, 1), tex: null, tile: 1 };
    if (gr) { const want = new THREE.Color(col); let best = null, bd = 1e9; for (const t of GRAIN[gr][0]) { const c = texTone(t), r = [want.r / Math.max(0.02, c.r), want.g / Math.max(0.02, c.g), want.b / Math.max(0.02, c.b)], e = r.reduce((q, v) => q + Math.max(0, v - 1) * 3 + Math.abs(1 - v) * 0.2, 0); if (e < bd) { bd = e; best = [t, r]; } } s.tex = best[0]; s.tile = GRAIN[gr][1]; s.tint = new THREE.Color(...best[1].map((v) => Math.min(1, v))).getHexString(); if (gr === 'wood') s.grain = 0; }
    if (glass > 0.05) { s.alpha = Math.max(0.12, 1 - glass); s.tex = null; } if (glow > 0) { s.emissive = hex(m.glow_color || m.color).slice(1); }
    putMaterial(key, s, (q) => { if (glow > 0) q.emissiveIntensity = 0; }); const e = { key, k, glow: glow * 2.4, name }; mats.set(name, e); return e;
  };
  // every part, with its copies, in one frame
  const solids = [], labels = [], P = bp.parts, pieceKind = (n) => { const q = bp.pieces[n]; return q && q.kind ? kindOf(q.kind) : null; }; let tris = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i]; if (!p || p.gone) continue; const piece = str(p.piece, 32) || 'body', kind = str(p.part, 16).toLowerCase(), inside = !!((bp.pieces[piece] || {}).inside || p.inside); if (tris > (o.phone ? 45000 : 90000)) { notes.push('too detailed: the last parts were left out'); break; }
    _q.setFromEuler(_e.set(...vec(p.rot).map((v) => v * D2R), 'XYZ')); const at = vec(p.at).map((v) => v * CM);
    if (kind === 'label' || kind === 'screen' || kind === 'text' || kind === 'wrap') {
      let [w, h] = vec(p.size, kind === 'text' ? [0, 0] : [5, 3], 0, 1000), q = p; const wrap = kind === 'wrap'; if (wrap) { h = num(p.h, 5, 0.1); w = num(p.r, 3, 0.1) * num(p.arc, 180, 5, 360) * D2R; }
      if (kind === 'text') { const z = num(p.high, 1, 0.05), t = str(p.text, 60); w = w || z * 0.78 * Math.max(1, t.length); h = h || z * 1.5; q = { ...p, draw: [['text', p.align === 'left' ? 0 : p.align === 'right' ? w : w / 2, h / 2, z, t, p.color, p.align || 'center', p.style || 'bold', w]] }; } if (w < 0.05 || h < 0.05) continue;
      labels.push({ p: q, w, h, i, piece, inside, screen: kind === 'screen' || !!p.lit, at, q: _q.clone(), face: FACE[str(p.face, 8)] || FACE.front, wrap: wrap ? { r: num(p.r, 3, 0.1) * CM, arc: num(p.arc, 180, 5, 360) * D2R, turn: num(p.turn, 0, -360, 360) * D2R, axis: axisOf(p.axis, 'y') } : null, M: copies(p), D: null }); continue;
    }
    let s = null; try { s = shape(p, inside ? det * 0.75 : det); } catch (e) { notes.push(`part ${i}: ${e && e.message}`); } if (!s) { notes.push(`part ${i} (${kind}) could not be built`); continue; }
    const g0 = s.t === 'wire' ? s.g : s.g.applyQuaternion(TURN[s.ax]), base = new THREE.Matrix4().compose(_v.set(...at), _q, ONE), m = matKey(p.mat), g1 = crease(g0, s.soft ? 50 : 34);
    for (const M of copies(p)) { const T = new THREE.Matrix4().multiplyMatrices(M, base), g = g1.clone(); let G = g; G.applyMatrix4(T); if (T.determinant() < 0) { for (const k of ['position', 'normal']) { const a = G.attributes[k].array; for (let j = 0; j < a.length; j += 9) for (let c = 0; c < 3; c++) { const t = a[j + 3 + c]; a[j + 3 + c] = a[j + 6 + c]; a[j + 6 + c] = t; } } } solids.push({ g: G, m, piece, inside, s, T, i, vol: s.vol }); tris += G.attributes.position.count / 3; }
  }
  if (!solids.length) return null;
  const doors = hang(bp.doors, solids, labels);
  // the real size: measured off the outside, then brought to what the thing measures in life
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], reach = (A, l, h) => { for (let j = 0; j < A.length; j++) { const k = j % 3; if (A[j] < l[k]) l[k] = A[j]; if (A[j] > h[k]) h[k] = A[j]; } }; const some = solids.some((s) => !s.inside);
  for (const s of solids) if (!some || !s.inside && s.s.t !== 'wire') reach(s.g.attributes.position.array, lo, hi); if (lo[0] > hi[0]) for (const s of solids) reach(s.g.attributes.position.array, lo, hi);
  const real = Array.isArray(H.size_cm) ? vec(H.size_cm, [0, 0, 0], 0, 3000).map((v) => v * CM) : [0, 0, 0], K = [0, 1, 2].map((k) => { const e = hi[k] - lo[k], r = real[k] && e > 1e-5 ? real[k] / e : 1; return o.force || r > 0.72 && r < 1.4 ? r : 1; }); let mid = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
  { // if every direction is off by about the same amount the whole thing was drawn to another scale
    const r = [0, 1, 2].map((k) => (real[k] ? real[k] / Math.max(1e-5, hi[k] - lo[k]) : 1)), a = (r[0] * r[1] * r[2]) ** (1 / 3); if (r.every((v) => v / a > 0.75 && v / a < 1.33)) for (let k = 0; k < 3; k++) K[k] = r[k]; const u = num(o.scale, 1, 0.05, 20); for (let k = 0; k < 3; k++) K[k] *= u; }
  const FIT = new THREE.Matrix4().makeScale(...K).multiply(new THREE.Matrix4().makeTranslation(-mid[0], -mid[1], -mid[2])); for (const s of solids) { s.g.applyMatrix4(FIT); s.C = new THREE.Matrix4().multiplyMatrices(FIT, s.T); s.vol *= K[0] * K[1] * K[2]; }
  // printing
  const parts = [], bySlot = new Map(), put = (key, piece, inside, g, extra) => { const k = key + '|' + piece; if (!bySlot.has(k)) { const e = { key, piece, inside, L: [], ...extra }; bySlot.set(k, e); parts.push(e); } bySlot.get(k).L.push({ g }); };
  for (const s of solids) put(s.m.key, s.piece, s.inside, s.g); let art = null, scr = null, cv = null;
  if (labels.length && (cv = printAll(labels, o.pics || {}, !o.phone))) {
    const nm = 'art_' + tag; putTexture(nm, cv); const flat = (m) => { m.map = cv; m.transparent = true; m.alphaTest = 0.02; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; m.needsUpdate = true; }; art = 'plastic_art' + tag; putMaterial(art, { tint: 'ffffff', rough: num(H.print_rough, 0.5, 0.05, 1), metal: 0, tex: null, print: true }, flat);
    if (labels.some((l) => l.screen)) { scr = 'display_scr' + tag; putMaterial(scr, { tint: '1a1c20', rough: 0.12, metal: 0, tex: null, print: true }, (m) => { flat(m); m.emissiveMap = cv; m.emissive = new THREE.Color('#ffffff'); m.emissiveIntensity = 0; }); }
    for (const l of labels) { if (!l.uv) continue; const [u0, v0, u1, v1] = l.uv; let g; if (l.wrap) { const { r, arc, turn, axis } = l.wrap, n = Math.max(4, Math.round(arc / TAU * 40)), P = [], N = [], U = [], h = l.h * CM / 2, R = r + 0.0004, v = (i, y) => { const t = i / n, a = (t - 0.5) * arc + turn; P.push(S(a) * R, y, C(a) * R); N.push(S(a), 0, C(a)); U.push(u0 + (u1 - u0) * t, y < 0 ? v0 : v1); }; for (let i = 0; i < n; i++) { v(i, -h); v(i + 1, -h); v(i + 1, h); v(i, -h); v(i + 1, h); v(i, h); } g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (axis === 'x') g.rotateZ(-PI / 2); else if (axis === 'z') g.rotateX(PI / 2); }
      else { g = new THREE.PlaneGeometry(l.w * CM, l.h * CM).toNonIndexed(); const U = g.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, u0 + (u1 - u0) * U.getX(i), v0 + (v1 - v0) * U.getY(i)); g.translate(0, 0, 0.0004); g.applyMatrix4(_m.makeRotationFromEuler(_e.set(...l.face, 'XYZ'))); }
      const base = new THREE.Matrix4().compose(_v.set(...l.at), l.q, ONE); for (const M of l.M) { const T = new THREE.Matrix4().multiplyMatrices(FIT, new THREE.Matrix4().multiplyMatrices(M, base)); if (l.D) T.copy(FIT).multiply(l.D).multiply(M).multiply(base); const q = g.clone().applyMatrix4(T); if (T.determinant() < 0) for (const k of ['position', 'normal', 'uv']) { const a = q.attributes[k], z = a.itemSize; for (let j = 0; j < a.count; j += 3) for (let c = 0; c < z; c++) { const t = a.array[(j + 1) * z + c]; a.array[(j + 1) * z + c] = a.array[(j + 2) * z + c]; a.array[(j + 2) * z + c] = t; } } put(l.screen ? scr : art, l.piece, l.inside, q, { print: true, lit: l.screen }); } }
  }
  for (const e of parts) { const g = join(e.L); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); e.geo = g; e.L = null; }
  shade(parts, solids);
  // pieces that come apart
  const pieces = {}, area = new Map(); for (const s of solids) { const q = (pieces[s.piece] ||= { cls: 'plastic', glue: 44 }), a = area.get(s.piece) || {}; a[s.m.k] = (a[s.m.k] || 0) + s.vol; area.set(s.piece, a); if (s.inside) q.in = 1; }
  for (const [n, q] of Object.entries(pieces)) { const a = area.get(n), k = pieceKind(n) || Object.entries(a).sort((x, y) => y[1] - x[1])[0][0]; q.cls = KIND[k][0]; const h = Math.round(num((bp.pieces[n] || {}).holds, 3, 1, 5)); q.glue = HOLDS[h]; if ((bp.pieces[n] || {}).loose || (Array.isArray(H.turns) && H.turns.some((t) => t && t.piece === n)) || doors.some((d) => d.pieces.includes(n))) q.own = 1; } for (const l of labels) if (!pieces[l.piece]) pieces[l.piece] = { cls: 'film', glue: 26 };
  let core = null, cb = -1; for (const s of solids) if (!s.inside) { const v = s.s.box ? s.s.box[0] * s.s.box[1] * s.s.box[2] : s.vol; if (v > cb) { cb = v; core = s.piece; } }
  const L = [1e9, 1e9, 1e9], U = [-1e9, -1e9, -1e9]; for (const s of solids) if (!some || !s.inside) reach(s.g.attributes.position.array, L, U); const cols = colliders(solids.filter((s) => !some || !s.inside), L, U, K, (s) => doors.findIndex((d) => d.pieces.includes(s.piece)));
  const vol = solids.reduce((q, s) => q + s.vol * KIND[s.m.k][5], 0), mass = Math.max(0.02, num(H.mass_kg, 0, 0, 20000) || +vol.toFixed(3)), bulk = Math.max(1e-6, (U[0] - L[0]) * (U[1] - L[1]) * (U[2] - L[2]) * 0.7), main = area.get(core) ? pieceKind(core) || Object.entries(area.get(core)).sort((a, b) => b[1] - a[1])[0][0] : 'plastic';
  const lights = [...mats.values()].filter((m) => m.glow > 0).map((m) => [m.key, m.glow]), turns = (Array.isArray(H.turns) ? H.turns : []).filter((t) => t && pieces[str(t.piece, 32)]).slice(0, 4).map((t) => ({ piece: str(t.piece, 32), at: vec(t.at).map((v, k) => (v * CM - mid[k]) * K[k]), axis: axisOf(t.axis, 'z'), rpm: num(t.rpm, 600, -6000, 6000) }));
  const meta = { id, kind: 'prop', name: str(H.object || H.name, 48) || 'Found object', cat: 'Found Objects', sec: str(H.category, 28) || null, phys: KIND[main][1], mass: +(mass * num(o.scale, 1) ** 3).toFixed(3), buoy: Math.min(H.power ? 0.8 : 2.4, Math.max(0.12, 1000 / (mass / bulk))), pieces, core: core || 'body', cols, lo: L, hi: U, anchors: {}, half: (U[1] - L[1]) / 2, entity: false, found: true, as_: 'found', upright: !!H.upright, power: !!H.power || !!lights.length || !!turns.length || !!scr, lights, scr, turns, doors: doors.map((d) => ({ ...d, at: d.at.map((v, k) => (v - mid[k]) * K[k]), dir: d.dir && d.dir.map((v, k) => v * K[k]) })), noise: str(H.sound, 12), about: str(H.about, 240) };
  const all = parts.map(({ key, geo, piece }) => ({ key, geo, piece })); let whole = null; for (const e of all) e.geo.computeBoundingSphere(); const hide = new Set(parts.filter((e) => e.inside && !bpSeen(bp, e.piece)).map((e) => e.piece)), own = (e) => pieces[e.piece] && pieces[e.piece].own;
  putDef(meta, { joined: true, parts: all, get whole() { if (!whole) { const by = new Map(); whole = []; for (const e of all) { if (hide.has(e.piece)) continue; if (own(e)) { whole.push(e); continue; } if (!by.has(e.key)) by.set(e.key, []); by.get(e.key).push({ g: e.geo }); } for (const [key, l] of by) { const geo = l.length > 1 ? join(l) : l[0].g; geo.computeBoundingSphere(); whole.push({ key, geo }); } } return whole; } });
  return { id, meta, notes, tris: Math.round(tris), n: { parts: P.filter((p) => !p.gone).length, pieces: Object.keys(pieces).length, inside: Object.values(pieces).filter((q) => q.in).length }, art: cv, size: [0, 1, 2].map((k) => (hi[k] - lo[k]) * K[k] * 100), tag };
}
/**
 * Work out the hinges and slides. { hinge: [pieces], side: edge the hinge is on } or { at, axis } for one that is drawn where
 * it really sits; now: how far open it is drawn, start: how far open it should stand, open: how far it goes (degrees).
 * Which way round it turns is found out here: a door swings away from the thing it belongs to.
 */
function hang(list, solids, labels) {
  const out = []; for (const d of (Array.isArray(list) ? list : []).slice(0, 14)) {
    if (!d || typeof d !== 'object') continue; const names = [].concat(d.hinge || d.slide || []).map((s) => str(s, 32)), mine = solids.filter((s) => names.includes(s.piece)), rest = solids.filter((s) => !names.includes(s.piece) && !s.inside); if (!mine.length || !rest.length) continue;
    const span = (L) => { const b = new THREE.Box3(); for (const s of L) { s.g.computeBoundingBox(); b.union(s.g.boundingBox); } return b; }, B = span(mine.filter((s) => s.piece === names[0]).length ? mine.filter((s) => s.piece === names[0]) : mine), R = span(rest), c = B.getCenter(V3()), m = R.getCenter(V3()), sz = B.getSize(V3()), side = str(d.side, 8).toLowerCase(), pieces = [...new Set(mine.map((s) => s.piece))], name = str(d.name, 20) || (d.slide ? 'drawer' : 'door');
    if (d.slide) { const F = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, 0], bottom: [0, -1, 0] }[str(d.to, 8)] || [0, 0, 1], by = num(d.by, 10, 0.2, 300) * CM; out.push({ slide: true, pieces, name, at: [0, 0, 0], dir: F.map((v) => v * by), shut: 0, open: 1 }); continue; }
    let at, ax; if (Array.isArray(d.at)) { at = vec(d.at).map((v) => v * CM); ax = axisOf(d.axis, 'y'); }
    else { const own = { left: 'x', right: 'x', top: 'y', bottom: 'y', front: 'z', back: 'z' }[side], rs = R.getSize(V3()), out_ = ['x', 'y', 'z'].filter((q) => q !== own).sort((a, b) => Math.abs(c[b] - m[b]) / (rs[b] + 1e-4) - Math.abs(c[a] - m[a]) / (rs[a] + 1e-4)), thin = own ? out_[0] : sz.y <= sz.x && sz.y <= sz.z ? 'y' : sz.x < sz.z ? 'x' : 'z', lo = B.min, hi = B.max, in_ = (k) => (Math.abs(lo[k] - m[k]) < Math.abs(hi[k] - m[k]) ? lo[k] : hi[k]), W = { left: ['x', lo.x], right: ['x', hi.x], top: ['y', hi.y], bottom: ['y', lo.y], front: ['z', hi.z], back: ['z', lo.z] }[side] || (thin === 'y' ? ['z', lo.z] : ['x', lo.x]); const [k, v] = W; ax = ['x', 'y', 'z'].find((q) => q !== thin && q !== k); const p = c.clone(); p[k] = v; p[thin] = in_(thin); at = p.toArray(); }
    const A = V3(+(ax === 'x'), +(ax === 'y'), +(ax === 'z')), P = V3(...at), now = num(d.now, 0, 0, 360), open = num(d.open, 100, 5, 360), start = num(d.start, 0, 0, open), far = (a) => c.clone().sub(P).applyAxisAngle(A, a).add(P).distanceTo(m); // swinging it a little either way shows which way is out
    const s = now > 20 ? (far(-0.5) < far(0.5) ? 1 : -1) : (far(0.5) > far(-0.5) ? 1 : -1), turn = (start - now) * D2R * s; if (Math.abs(turn) > 1e-4) { const M = new THREE.Matrix4().makeTranslation(...at).multiply(_m.makeRotationAxis(A, turn)).multiply(new THREE.Matrix4().makeTranslation(-at[0], -at[1], -at[2])); for (const q of mine) { q.g.applyMatrix4(M); q.g.boundingBox = null; q.T = new THREE.Matrix4().multiplyMatrices(M, q.T); } for (const l of labels) if (names.includes(l.piece)) l.D = M.clone(); }
    out.push({ pieces, name, at, axis: ax, shut: -start * D2R * s, open: (open - start) * D2R * s });
  } return out;
}
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const bpSeen = (bp, n) => !!(bp.pieces[n] && bp.pieces[n].seen);
/** Soft shading where parts meet and towards the ground, kept in the vertex colours like the models from Blender. */
function shade(parts, solids) {
  const B = solids.map((s) => { s.g.computeBoundingBox(); return s.g.boundingBox; }), n = Math.min(B.length, 90), big = B.map((b, i) => [b, i, (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z)]).sort((a, b) => b[2] - a[2]).slice(0, n).map((q) => q[0]); let y0 = 1e9, y1 = -1e9; for (const b of B) { y0 = Math.min(y0, b.min.y); y1 = Math.max(y1, b.max.y); }
  for (const e of parts) { const P = e.geo.attributes.position, N = e.geo.attributes.normal, A = new Float32Array(P.count * 3).fill(1); if (!e.print) for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i); let v = 1; const r = Math.max(0.004, (y1 - y0) * 0.05), px = x + nx * r, py = y + ny * r, pz = z + nz * r; for (const b of big) if (px > b.min.x && px < b.max.x && py > b.min.y && py < b.max.y && pz > b.min.z && pz < b.max.z) { v -= 0.16; if (v < 0.6) break; } if (ny < -0.5) v *= 0.86; v *= 0.93 + 0.07 * Math.min(1, (y - y0) / Math.max(0.01, (y1 - y0) * 0.35)); A[i * 3] = A[i * 3 + 1] = A[i * 3 + 2] = Math.max(0.5, v); } e.geo.setAttribute('color', new THREE.BufferAttribute(A, 3)); }
}
/** What it collides with: the big parts as they are, everything else left to them. */
function colliders(solids, L, U, K, door = () => -1) {
  const all = (U[0] - L[0]) * (U[1] - L[1]) * (U[2] - L[2]) || 1e-9, D = Math.max(U[0] - L[0], U[1] - L[1], U[2] - L[2]), out = [], had = [], bx = (s) => { const b = s.g.boundingBox; return [[b.min.x, b.min.y, b.min.z], [b.max.x, b.max.y, b.max.z]]; }, size = ([a, b]) => (b[0] - a[0] + 0.002) * (b[1] - a[1] + 0.002) * (b[2] - a[2] + 0.002);
  const list = solids.map((s) => ({ s, b: bx(s) })).sort((a, b) => size(b.b) - size(a.b)), uni = Math.abs(K[0] - K[1]) < 0.02 && Math.abs(K[1] - K[2]) < 0.02, kg = (s) => s.vol * KIND[s.m.k][5], box = (p, q, a) => out.push({ t: 'box', p, q, a: a.map((v) => Math.max(0.002, v)) }), pq = new THREE.Vector3(), qq = new THREE.Quaternion(), ss = new THREE.Vector3();
  for (const { s, b } of list) {
    if (out.length >= 26) break; const n0 = out.length; const done = () => { const n = out.length - n0; for (let i = n0; i < out.length; i++) { out[i].w = kg(s) / n; const q = door(s); if (q >= 0) out[i].door = q; } }; const v = size(b); if (v < all * 0.0012 && had.length && [0, 1, 2].every((k) => L[k] > b[0][k] - D * 0.02 ? b[0][k] > L[k] + D * 0.03 : true) && Math.max(...[0, 1, 2].map((k) => b[1][k] - b[0][k])) < D * 0.12) continue; const dn = door(s); if (had.some((h) => h.dn === dn && [0, 1, 2].every((k) => b[0][k] >= h[0][k] - D * 0.012 && b[1][k] <= h[1][k] + D * 0.012))) continue;
    const S0 = s.s, M = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().makeScale(...K), s.T); M.decompose(pq, qq, ss); const c = [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, (b[0][2] + b[1][2]) / 2], turned = s.T.determinant() < 0;
    if (S0.wall && S0.open && S0.open.length && D > 0.05 && S0.half) { const own = uni && !turned && S0.t === 'box', e = own ? S0.half.map((v) => v * K[0]) : [0, 1, 2].map((k) => (b[1][k] - b[0][k]) / 2), w = Math.max(S0.wall / 2, 0.0025), Q = own ? qq.toArray() : [0, 0, 0, 1]; if (Math.min(...e) < 0.011) { box(c, Q, e); done(); continue; } for (const [nm, k, sg] of [['right', 0, 1], ['left', 0, -1], ['top', 1, 1], ['bottom', 1, -1], ['front', 2, 1], ['back', 2, -1]]) { const o = OPEN[nm]; if (S0.open.some((q) => q[0] === o[0] && q[1] === o[1])) continue; const a = e.slice(), o3 = new THREE.Vector3(); o3.setComponent(k, sg * (e[k] - w)); if (own) o3.applyQuaternion(qq); a[k] = w; box([c[0] + o3.x, c[1] + o3.y, c[2] + o3.z], Q, a); } }
    else if (S0.wall && S0.open && S0.open.length && S0.r > 0.025 && S0.t === 'cyl') { const n = 10, w = Math.max(S0.wall / 2, 0.003), R = S0.r * K[0], h = S0.h / 2 * K[1], Q = qq.clone().multiply(TURN[S0.ax]); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, p = new THREE.Vector3(C(a) * (R - w), S(a) * (R - w), 0).applyQuaternion(Q); const q = Q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(_v.set(0, 0, 1), a)); box([c[0] + p.x, c[1] + p.y, c[2] + p.z], q.toArray(), [w, R * Math.tan(PI / n) + 0.001, h]); } if (S0.open.length < 2) { const f = S0.open[0][1] ? -1 : 1, p = new THREE.Vector3(0, 0, f * (h - w)).applyQuaternion(Q), q = Q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(PI / 2, 0, 0))); out.push({ t: 'cyl', p: [c[0] + p.x, c[1] + p.y, c[2] + p.z], q: q.toArray(), a: [w, R * 0.96] }); } }
    else if (S0.t === 'box' && uni && !turned) box(c, qq.toArray(), S0.half.map((v) => v * K[0]));
    else if (S0.t === 'ball' && uni) out.push({ t: 'ball', p: c, a: [S0.r * K[0]] });
    else if (S0.t === 'cyl' && uni && !turned) { const q = qq.clone().multiply(TURN[S0.ax]).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(PI / 2, 0, 0))); out.push({ t: 'cyl', p: c, q: q.toArray(), a: [S0.h / 2 * K[0], S0.r * K[0]] }); }
    else if (S0.t === 'ring' && S0.r > 0.02) { ringBoxes(s, Math.max(4, Math.round(10 * S0.arc / TAU)), qq.clone().multiply(TURN[S0.ax]), K, out); }
    else if (S0.t === 'wire') { if (S0.r * K[0] < 0.004 && had.length) continue; wireBoxes(s, Math.max(1, Math.ceil((S0.pts.length - 1) / 6)), K, out); }
    else { const pts = hullOf(s.g.attributes.position.array); const e = [0, 1, 2].map((k) => b[1][k] - b[0][k]); if (Math.min(...e) < 0.0015) box(c, [0, 0, 0, 1], e.map((v) => v / 2)); else out.push({ t: 'hull', pts }); }
    done(); if (!S0.open || !S0.open.length) { b.dn = dn; had.push(b); }
  }
  if (!out.length) out.push({ t: 'box', p: [0, 0, 0], q: [0, 0, 0, 1], a: [0, 1, 2].map((k) => Math.max(0.003, (U[k] - L[k]) / 2)), w: 1 });
  // what has no shape of its own (insides, trim) is shared out over the rest, so nothing is weightless
  const sum = out.reduce((q, c) => q + c.w, 0) || 1; for (const c of out) c.w = 0.75 * c.w / sum + 0.25 / out.length; return out;
}
/** Boxes along a ring, taken from its finished mesh so that every turn and stretch is already in them. */
function ringBoxes(s, n, Q, K, out) { const c = new THREE.Vector3(), b = s.g.boundingBox; if (s.s.arc > 6.2) b.getCenter(c); else c.setFromMatrixPosition(s.C); const R = s.s.r * K[0], t = s.s.tube * K[0]; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * s.s.arc, p = new THREE.Vector3(C(a) * R, S(a) * R, 0).applyQuaternion(Q).add(c), q = Q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(_v.set(0, 0, 1), a)); out.push({ t: 'box', p: p.toArray(), q: q.toArray(), a: [t * 0.92, R * Math.tan(s.s.arc / n / 2) + t * 0.3, t * 0.92] }); } }
function wireBoxes(s, st, K, out) { const P = s.s.pts, M = s.C, r = Math.max(0.0025, s.s.r * K[0] * 0.92), y = new THREE.Vector3(0, 1, 0); for (let i = 0; i < P.length - 1 && out.length < 26; i += st) { const a = P[i].clone().applyMatrix4(M), b = P[Math.min(P.length - 1, i + st)].clone().applyMatrix4(M), d = b.clone().sub(a), l = d.length(); if (l < 1e-4) continue; _q.setFromUnitVectors(y, d.normalize()); out.push({ t: 'box', p: a.add(b).multiplyScalar(0.5).toArray(), q: _q.toArray(), a: [r, l / 2, r] }); } }
/** Free everything an object used. */
export function unmake(r) { if (!r) return; const d = assetDef(r.id); if (d) for (const p of d.parts) p.geo.dispose(); if (r.art) r.art.dispose(); dropAsset(r.id); }
export { setAssetIcon, assetMaterial };
