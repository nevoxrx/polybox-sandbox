// cityplan.js - the plan of the city: which building stands where, and for every floor its rooms, doors and windows.
// Everything follows from fixed numbers, so all players walk through the same city. Nothing in here is drawn.

/** Repeatable random numbers. */
export const rng = (s) => { let a = (s | 0) + 0x6d2b79f5; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const pickR = (R, L) => L[Math.floor(R() * L.length) % L.length];

/* ------------------------------------------- the grid ------------------------------------------- */
export const NX = 5, NZ = 4, BX = 60, BZ = 46, ROAD = 12, WALK = 4, GAP = ROAD + 2 * WALK, PX = BX + GAP, PZ = BZ + GAP, BASE = 0.15, BAY = 4;
export const EX = NX * PX / 2 + GAP / 2, EZ = NZ * PZ / 2 + GAP / 2, SHORE = 14;
export const blockX = (i) => (i - (NX - 1) / 2) * PX, blockZ = (j) => (j - (NZ - 1) / 2) * PZ;
/** Middle lines of the streets. */
export const roadX = (i) => (i - NX / 2) * PX, roadZ = (j) => (j - NZ / 2) * PZ;

/* ------------------------------------------- looks of the houses ------------------------------------------- */
/** wall: surface and colour; win: width, height, sill, how many in a bay; trim: colour of ledges and frames */
export const STYLES = {
  brick: { wall: ['brick', '#c98f7a'], win: [1.25, 1.75, 0.8, 2], trim: '#d8d0c0', frame: '#3a3a3a', ledge: 1 },
  brown: { wall: ['brick', '#8d6a58'], win: [1.5, 1.8, 0.75, 1], trim: '#c9b79c', frame: '#2c2a28', ledge: 1 },
  pale: { wall: ['brick', '#e9dccb'], win: [1.2, 1.8, 0.75, 2], trim: '#8b5f4b', frame: '#f2efe8', ledge: 1 },
  dark: { wall: ['brick', '#5e5250'], win: [2.4, 1.9, 0.7, 1], trim: '#2f2d2e', frame: '#161616', ledge: 0 },
  cream: { wall: ['plaster', '#e8dcc0'], win: [1.3, 1.9, 0.7, 2], trim: '#fbf5e6', frame: '#6b4a34', ledge: 1 },
  rose: { wall: ['plaster', '#d9a994'], win: [1.3, 1.9, 0.7, 2], trim: '#f4e7dc', frame: '#f4f0ea', ledge: 1 },
  mint: { wall: ['plaster', '#a9c4b4'], win: [1.5, 1.7, 0.8, 1], trim: '#eef3ee', frame: '#ffffff', ledge: 1 },
  ochre: { wall: ['plaster', '#d8ac5e'], win: [1.2, 1.9, 0.7, 2], trim: '#f0e2c2', frame: '#4b3a2a', ledge: 1 },
  sky: { wall: ['plaster', '#9fb7c9'], win: [1.4, 1.8, 0.75, 1], trim: '#f2f2ee', frame: '#ffffff', ledge: 1 },
  stone: { wall: ['stone', '#cfc5b2'], win: [1.3, 2.0, 0.7, 2], trim: '#ddd4c2', frame: '#40372e', ledge: 1 },
  grey: { wall: ['stone', '#a7a9aa'], win: [2.6, 1.9, 0.7, 1], trim: '#c4c6c7', frame: '#26292c', ledge: 1 },
  slab: { wall: ['concrete', '#bdb9b1'], win: [2.8, 1.6, 0.9, 1], trim: '#8f8b84', frame: '#4a4a4a', ledge: 0 },
  slabw: { wall: ['concrete', '#dcd8cf'], win: [2.6, 1.7, 0.8, 1], trim: '#b8b2a6', frame: '#e8e8e8', ledge: 0 },
  glass: { wall: ['panel', '#33414c'], win: [3.7, 2.75, 0.28, 1], trim: '#1d2329', frame: '#1a1f24', ledge: 0, sheen: 1 },
  silver: { wall: ['panel', '#c6ccd1'], win: [3.6, 2.2, 0.75, 1], trim: '#9fa7ad', frame: '#30363b', ledge: 0, sheen: 1 },
  bronze: { wall: ['panel', '#6a5140'], win: [3.6, 2.5, 0.45, 1], trim: '#4a382c', frame: '#2b211a', ledge: 0, sheen: 1 },
  white: { wall: ['tile', '#f1f1ec'], win: [2.4, 1.7, 0.8, 1], trim: '#d7d7d2', frame: '#2f3438', ledge: 0 },
  works: { wall: ['brick', '#8a4c3c'], win: [2.8, 2.4, 1.1, 1], trim: '#6d6a64', frame: '#2f3a34', ledge: 1 },
  bare: { wall: ['concrete', '#a9a59c'], win: [3.6, 2.6, 0.0, 1], trim: '#8f8b84', frame: '#777777', ledge: 0 },
};

/* ------------------------------------------- which house stands where ------------------------------------------- */
// a row: width in metres, what it is, floors, look, shops [left, right, small one beside the lift], more
const F = 'flats', O = 'office', H = 'hotel', X = { dead: 1 };
const ROWS = {
  '0,0': [[[20, F, 6, 'brick', ['cafe', 'books']], [16, F, 5, 'cream', ['barber', 'laundry']], [24, F, 7, 'brown', ['grocery', 'clothes', 'flowers']]], [[24, F, 6, 'pale', ['pizza', 'pawn', 'news']], [20, O, 6, 'grey', ['electronics', 'travel']], [16, F, 5, 'rose', ['bakery', 'toys']]]],
  '1,0': [[[16, F, 4, 'ochre', ['bar', 'video']], [24, F, 7, 'brick', ['void', 'void', 'void'], { ...X, name: 'Wexley Court' }], [20, F, 5, 'sky', ['pharmacy', 'cafe']]], [[20, F, 5, 'stone', ['diner', 'music']], [24, O, 7, 'slab', ['post', 'gym', 'phone']], [16, F, 4, 'mint', ['tattoo', 'books']]]],
  '3,0': [[[20, F, 6, 'cream', ['clothes', 'icecream']], [24, F, 8, 'brown', ['arcade', 'grocery', 'news']], [16, F, 5, 'pale', ['pets', 'barber']]], [[16, F, 5, 'brick', ['cafe', 'phone']], [20, O, 6, 'dark', ['furniture', 'electronics']], [24, F, 6, 'rose', ['pharmacy', 'pizza', 'flowers']]]],
  '0,1': [[[24, O, 8, 'bronze', ['gym', 'cafe', 'news']], [20, F, 6, 'pale', ['hardware', 'laundry']], [16, F, 4, 'ochre', ['bakery', 'video']]], [[16, F, 5, 'brown', ['bar', 'tattoo']], [20, F, 6, 'sky', ['toys', 'diner']], [24, F, 7, 'brick', ['electronics', 'books', 'phone']]]],
  '4,1': [[[20, F, 6, 'mint', ['clothes', 'cafe']], [16, F, 5, 'brick', ['pawn', 'barber']], [24, H, 7, 'stone', ['diner', 'bar', 'flowers'], { name: 'Hotel Marlow' }]], [[24, F, 6, 'cream', ['grocery', 'music', 'news']], [20, F, 5, 'dark', ['arcade', 'bikes']], [16, F, 6, 'rose', ['laundry', 'icecream']]]],
  '0,2': [[[20, F, 5, 'brown', ['hardware', 'pets']], [24, F, 7, 'cream', ['clothes', 'pharmacy', 'phone']], [16, F, 6, 'brick', ['pizza', 'cafe']]], [[16, F, 4, 'pale', ['books', 'barber']], [24, O, 7, 'silver', ['travel', 'post', 'news']], [20, F, 6, 'ochre', ['bar', 'bikes']]]],
  '4,2': [[[24, F, 7, 'brick', ['furniture', 'cafe', 'flowers']], [16, F, 5, 'sky', ['tattoo', 'bakery']], [20, O, 6, 'slabw', ['gym', 'electronics']]], [[20, F, 6, 'stone', ['diner', 'video']], [16, F, 4, 'rose', ['toys', 'laundry']], [24, F, 7, 'dark', ['grocery', 'pawn', 'phone']]]],
  '1,3': [[[16, F, 5, 'cream', ['cafe', 'music']], [20, F, 6, 'brick', ['clothes', 'hardware']], [24, F, 7, 'mint', ['pizza', 'arcade', 'news']]], [[24, F, 6, 'brown', ['bar', 'grocery', 'flowers']], [16, F, 4, 'pale', ['pharmacy', 'phone']], [20, F, 5, 'ochre', ['icecream', 'books']]]],
  '3,3': [[[24, O, 8, 'glass', ['cafe', 'travel', 'news']], [16, F, 6, 'brown', ['bikes', 'barber']], [20, F, 5, 'cream', ['pets', 'diner']]], [[20, F, 6, 'rose', ['bakery', 'video']], [16, F, 5, 'brick', ['laundry', 'tattoo']], [24, F, 6, 'sky', ['furniture', 'pharmacy', 'phone']]]],
};
// single houses: block, place inside it (middle), width, depth, quarter turns, kind, floors, look, shops, more
const SINGLE = [
  // two towers on a square of their own
  ['2,0', -15, 0, 28, 28, 0, O, 22, 'glass', ['bank2', 'cafe', 'news'], { name: 'Halden Tower', square: 1 }], ['2,0', 16, 0, 28, 24, 2, O, 15, 'silver', ['gym', 'travel', 'flowers'], { name: 'Corran House', square: 1 }],
  // the old quarter in the west: the works and the infirmary stand empty
  ['4,0', -14, -9, 32, 28, 2, 'garage', 5, 'slab', [], { name: 'Parkline Garage' }], ['4,0', 18, -10, 24, 26, 2, 'fire', 2, 'works', [], { name: 'Fire Station 7' }], ['4,0', 0, 16.5, 60, 13, 0, 'super', 1, 'white', [], { name: 'Fairlow Market' }],
  ['1,1', -12, 0, 36, 24, 0, 'police', 3, 'grey', [], { name: 'City Police' }], ['1,1', 20, 0, 20, 28, 0, 'bank', 3, 'stone', [], { name: 'Bank of Ellery' }],
  ['3,1', -14, 0, 32, 40, 0, 'mall', 3, 'white', [], { name: 'Ellery Arcade' }], ['3,1', 17, 0, 24, 36, 0, 'cinema', 1, 'dark', [], { name: 'Lumen Cinema' }],
  ['1,2', 0, -12, 56, 20, 2, 'hospital', 6, 'white', ['er', 'waiting', 'news'], { name: 'Ellery General' }], ['1,2', -14, 13, 28, 18, 0, F, 9, 'slabw', ['pharmacy', 'cafe', 'flowers']], ['1,2', 16, 13, 24, 18, 0, O, 5, 'mint', ['gym', 'phone', 'news']],
  ['3,2', -14, 0, 24, 28, 0, 'site', 11, 'bare', [], { dead: 1, name: 'Tallis Point' }], ['3,2', 15, 0, 28, 24, 0, H, 10, 'bronze', ['bar', 'diner', 'flowers'], { name: 'The Orrin', square: 1 }],
  ['0,3', -13, -8, 32, 28, 2, 'works', 3, 'works', [], { dead: 1, name: 'Brask Foundry' }], ['0,3', 17, -11, 20, 20, 2, F, 6, 'brown', ['void', 'void'], { dead: 1, name: 'Dorn Street 9' }], ['0,3', 0, 15.5, 56, 15, 0, 'hospital', 4, 'cream', ['er', 'waiting', 'void'], { dead: 1, name: 'Saint Alder Infirmary' }],
  ['2,3', -8, -10, 44, 22, 2, 'school', 3, 'pale', ['staff', 'canteen', 'void'], { name: 'Ellery School' }], ['2,3', 22, -4, 14, 34, 0, 'church', 1, 'stone', [], { name: 'Saint Orla' }], ['2,3', -10, 13.5, 36, 18, 0, H, 8, 'cream', ['void', 'void', 'void'], { dead: 1, name: 'Grand Meridian' }],
  ['4,3', -14, 0, 28, 28, 2, O, 18, 'bronze', ['bank2', 'cafe', 'news'], { name: 'Meridian One', square: 1 }], ['4,3', 16, 0, 24, 24, 0, O, 12, 'glass', ['gym', 'electronics', 'flowers'], { name: 'Kestrel Building', square: 1 }],
];
export const PARK = '2,2', PLAZA = '2,1';
const SPECIAL = { garage: { h0: 3.2, h: 3.2 }, fire: { h0: 5.0, h: 3.4 }, super: { h0: 5.0, h: 3 }, police: { h0: 4, h: 3.4 }, bank: { h0: 5, h: 3.4 }, mall: { h0: 4.6, h: 4.2 }, cinema: { h0: 8, h: 3 }, church: { h0: 11, h: 3 }, works: { h0: 5.2, h: 4.4 }, site: { h0: 4.2, h: 3.4 }, office: { h0: 4.4, h: 3.6 }, hospital: { h0: 4.2, h: 3.5 }, school: { h0: 4.0, h: 3.6 } };

let ALL = null;
/** Every house of the city. */
export function buildings() {
  if (ALL) return ALL; const L = []; const add = (o) => {
    o.i = L.length; o.seed = 4001 + o.i * 131; const H0 = SPECIAL[o.kind] || { h0: 4.2, h: 3.2 }; o.h0 = H0.h0; o.h = H0.h; o.nb = Math.round(o.w / BAY); o.md = Math.max(2, Math.round(o.d / BAY)); const s = STYLES[o.st]; o.style = s; o.top = yOf(o, o.n);
    core(o); o.q = ((o.q % 4) + 4) % 4; o.cs = [1, 0, -1, 0][o.q]; o.sn = [0, 1, 0, -1][o.q]; o.hw = o.q % 2 ? o.d / 2 : o.w / 2; o.hd = o.q % 2 ? o.w / 2 : o.d / 2; L.push(o); return o;
  };
  for (const [key, rows] of Object.entries(ROWS)) { const [i, j] = key.split(',').map(Number), cx = blockX(i), cz = blockZ(j); rows.forEach((row, s) => { let x = cx - BX / 2; row.forEach(([w, kind, n, st, shops, o = {}], k) => { const west = k === 0, east = k === row.length - 1, q = s ? 0 : 2; add({ x: x + w / 2, z: cz + (s ? 1 : -1) * (BZ / 2 - 10), w, d: 20, q, kind, n, st, shops, ...o, open: q ? [1, west ? 1 : 0, 1, east ? 1 : 0] : [1, east ? 1 : 0, 1, west ? 1 : 0], block: key }); x += w; }); }); }
  for (const [key, x, z, w, d, q, kind, n, st, shops, o = {}] of SINGLE) { const [i, j] = key.split(',').map(Number); add({ x: blockX(i) + x, z: blockZ(j) + z, w, d, q, kind, n, st, shops, ...o, open: [1, 1, 1, 1], block: key }); }
  // where two single houses touch there are no windows
  for (const a of L) for (const b of L) { if (a === b || a.block !== b.block) continue; const dx = Math.abs(a.x - b.x) - a.hw - b.hw, dz = Math.abs(a.z - b.z) - a.hd - b.hd; if (dx < 1.5 && dz < -1) shut(a, Math.sign(b.x - a.x), 0); if (dz < 1.5 && dx < -1) shut(a, 0, Math.sign(b.z - a.z)); }
  let fid = 0; for (const b of L) { b.fid = fid; fid += b.n + 1; } L.floors = fid; return ALL = L;
}
/** The side of a house that looks towards world direction x, z has no windows. */
function shut(b, x, z) { const lx = x * b.cs - z * b.sn, lz = x * b.sn + z * b.cs, s = Math.abs(lz) > Math.abs(lx) ? (lz > 0 ? 0 : 2) : lx > 0 ? 1 : 3; if (b.kind !== 'garage') b.open = b.open.map((v, i) => (i === s ? 0 : v)); }
/** Height of floor f above the pavement; f = n is the roof. */
export const yOf = (b, f) => (f <= 0 ? 0 : b.h0 + (f - 1) * b.h);
export const hOf = (b, f) => (f === 0 ? b.h0 : f >= b.n ? 2.7 : b.h);
/** Half flights of stairs from floor f to the next: two in an ordinary house, more in a high hall. */
export const flights = (b, f) => { const c = b.core, H = yOf(b, f + 1) - yOf(b, f); return 2 * Math.max(1, Math.ceil(H / 2 / ((c.zs - c.zl) * 0.86))); };
/** From the house's own axes to the city's. */
export const toWorld = (b, x, z) => [b.x + x * b.cs + z * b.sn, b.z - x * b.sn + z * b.cs];
export const toLocal = (b, x, z) => { const a = x - b.x, c = z - b.z; return [a * b.cs - c * b.sn, a * b.sn + c * b.cs]; };

/** Stairs and lift: always at the back wall. */
function core(b) {
  const D = b.d / 2, W = b.w / 2, nb = b.nb, lift = b.n >= 5 && b.kind !== 'site' && b.kind !== 'works'; let i = b.kind === 'garage' ? nb - 1 : b.kind === 'super' || b.kind === 'fire' || b.kind === 'church' || b.kind === 'cinema' || b.kind === 'works' ? 0 : lift ? Math.max(1, Math.floor((nb - 2) / 2)) : nb === 4 ? 1 : Math.floor((nb - 1) / 2);
  if (b.kind === 'garage') { b.core = { x0: W - 4, x1: W, zc: -1, zs: -4.9, zl: -D + 1.5, lift: null, i, cw: 1 }; b.core.lift = { x0: W - 4, x1: W - 1.8, z0: 1, z1: 3.4 }; b.core.zc = 1; return; }
  const zc = b.kind === 'church' ? -D + 8.4 : b.kind === 'cinema' ? -D + 9 : b.kind === 'super' ? 0.5 : b.kind === 'works' || b.kind === 'fire' || b.kind === 'mall' ? -D + 9 : -1;
  b.core = { x0: -W + i * BAY, x1: -W + (i + 1) * BAY, zc, zs: Math.max(zc - 3.7, -D + 4.0), zl: -D + 1.5, i, cw: lift ? 2 : 1, lift: lift ? { x0: -W + (i + 1) * BAY, x1: -W + (i + 1) * BAY + 2.2, z0: zc - 2.4, z1: zc } : null };
}

/* ------------------------------------------- the floors ------------------------------------------- */
class Plan {
  constructor(b, f) { this.b = b; this.f = f; this.rooms = []; this.doors = []; this.outs = []; this.holes = []; this.ramps = []; this.R = rng(b.seed * 31 + f * 977); this.side = [null, null, null, null]; }
  room(t, x0, x1, z0, z1, o = {}) { const r = { t, x0, x1, z0, z1, i: this.rooms.length, ...o }; this.rooms.push(r); return r; }
  /** A door in a wall that runs along x (at z = p) or along z (at x = p). c: its middle. k: wood, fire, glass, metal, bars, gap (just an opening) */
  door(ax, p, c, k = 'wood', w = 0.95, h = 2.08) { this.doors.push({ ax, p, c, k, w, h }); }
  /** A door to the street. side: 0 front, 1 right, 2 back, 3 left; u: metres from the left as seen from outside */
  out(side, bay, k = 'glass', w = k === 'glass' ? 1.9 : k === 'roll' ? 3.4 : 1.1, h = k === 'glass' ? 2.45 : k === 'roll' ? 3.4 : 2.15) { this.outs.push({ side, bay, k, w, h }); }
}
const WET = new Set(['bath', 'wc', 'shower']), BLIND = new Set(['shaft', 'cup', 'bath', 'vault', 'hallcinema', 'store', 'server', 'ramp']);

const CACHE = new Map();
/** Rooms, doors and windows of floor f. f = n is the roof. */
export function planOf(b, f) {
  const key = b.i * 64 + f; let p = CACHE.get(key); if (p) return p; p = new Plan(b, f); const c = b.core; if (f >= b.n) roof(p, b, c); else { spine(p, b, f, c); (KIND[b.kind] || slab)(p, b, f, c); } if (b.dead) derelict(p, b, f); glaze(p, b, f); CACHE.set(key, p); return p;
}
/** Stair room, lift shaft and what lies between them. */
function spine(p, b, f, c) {
  const D = b.d / 2; if (b.kind === 'garage') { p.room('stair', c.x0, c.x1, -D, c.zc); p.room('shaft', c.lift.x0, c.lift.x1, c.lift.z0, c.lift.z1); p.room('cup', c.lift.x1, c.x1, c.lift.z0, c.lift.z1); p.door('z', c.x0, c.zc - 1.2, 'fire', 1.1); p.door('x', c.lift.z1, c.lift.x1 + 0.95, 'metal', 0.85); p.door('x', c.lift.z1, c.lift.x0 + 1.1, 'lift', 1.1, 2.1); return; }
  p.room('stair', c.x0, c.x1, -D, c.zc); p.door('x', c.zc, c.x0 + 2.75, 'fire', 1.1); if (!c.lift) return; const L = c.lift; p.room('shaft', L.x0, L.x1, L.z0, L.z1); p.room('cup', L.x1, L.x0 + 4, L.z0, L.z1); p.door('x', c.zc, L.x1 + 0.9, 'metal', 0.8); p.door('x', L.z1, L.x0 + 1.1, 'lift', 1.1, 2.1); p.room(b.kind === O ? 'wc' : b.kind === 'hospital' ? 'store' : b.kind === H ? 'linen' : 'util', L.x0, L.x0 + 4, -D, L.z0); p.door('z', L.x0, L.z0 - 0.62, 'wood', 0.86);
}
function roof(p, b, c) { const D = b.d / 2, W = b.w / 2; if (b.kind === 'garage') { p.room('stair', c.x0, c.x1, -D, c.zc); p.room('shaft', c.lift.x0, c.lift.x1, c.lift.z0, c.lift.z1); p.room('cup', c.lift.x1, c.x1, c.lift.z0, c.lift.z1); p.room('deck', -W, c.x0, -D, D, { open: 1 }); p.room('deck', c.x0, W, c.lift.z1, D, { open: 1 }); p.door('z', c.x0, c.zc - 1.2, 'fire', 1.1); p.door('x', c.lift.z1, c.lift.x1 + 0.95, 'metal', 0.85); p.door('x', c.lift.z1, c.lift.x0 + 1.1, 'lift', 1.1, 2.1); parking(p, b, b.n, c); return; } p.room('stair', c.x0, c.x1, -D, c.zc); p.door('x', c.zc, c.x0 + 2.75, 'fire', 1.1); p.room('roof', -W, W, -D, D, { open: 1 }); }

/** The ramp for cars runs up along the back wall, one above the other; between two ramps one drives round the deck. */
function parking(p, b, f, c) { const D = b.d / 2, q = { x0: -10, x1: 6, z0: -D + 0.3, z1: -D + 5.8 }; p.door('z', c.x0, (c.lift.z1 + D) / 2, 'gap', D - c.lift.z1 - 0.5, 2.9); if (f < b.n) p.ramps.push({ ...q, h: hOf(b, f) }); if (f > 0) p.holes.push({ ...q, ramp: 1 }); }

/* ------ the usual house: corridor in the middle, rooms to the street and to the yard ------ */
function slab(p, b, f, c) {
  const W = b.w / 2, D = b.d / 2, cx = c.x0, cw = c.cw * BAY; if (f === 0) { ground(p, b, c); return; }
  p.room('corridor', -W, W, -1, 1); const nb = b.nb, left = c.i, right = nb - c.i - c.cw, fill = b.kind === O || b.kind === 'police' || b.kind === 'bank' ? offices : b.kind === H ? guests : b.kind === 'hospital' ? wards : b.kind === 'school' ? classes : homes;
  fill(p, b, f, -W, nb, 1, D); if (left) fill(p, b, f, -W, left, -1, D); if (right) fill(p, b, f, cx + cw, right, -1, D);
}
/** A box in a zone: z is measured from the corridor outwards. */
const zone = (dir, a, b2) => (dir > 0 ? [a, b2] : [-b2, -a]);
function homes(p, b, f, x0, n, dir, D) { const R = p.R; while (n > 0) { const k = n < 3 ? n : n === 3 ? (R() < 0.6 ? 3 : 2) : n === 4 ? 2 : R() < 0.4 ? 3 : 2; home(p, x0, k, dir, D, R() < 0.5); x0 += k * BAY; n -= k; } }
function home(p, x0, k, dir, D, mir) {
  const u = p.units = (p.units || 0) + 1, w = k * BAY, X = (a, c) => (mir ? [x0 + w - c, x0 + w - a] : [x0 + a, x0 + c]), Z = (a, c) => zone(dir, a, c), rm = (t, a, c, d, e, o) => p.room(t, ...X(a, c), ...Z(d, e), { u, dir, ...o }), at = (a) => (mir ? x0 + w - a : x0 + a), s = (v) => dir * v;
  if (k === 1) { rm('bath', 0, 2.05, 1, 3.4); rm('entry', 2.05, 4, 1, 3.4); rm('studio', 0, 4, 3.4, D); p.door('x', s(1), at(3.05)); p.door('z', at(2.05), s(2.4), 'wood', 0.82); p.door('x', s(3.4), at(3.05), 'gap', 1.3, 2.3); return; }
  if (k === 2) { rm('living', 0, 4.6, 1, D); rm('bath', 4.6, 8, 1, 4); rm('bed', 4.6, 8, 4, D); p.door('x', s(1), at(1.2)); p.door('z', at(4.6), s(3.1), 'wood', 0.82); p.door('z', at(4.6), s(5.0)); return; }
  rm('living', 0, 5, 1, D); rm('entry', 5, 12, 1, 2.5); rm('bath', 5, 8.2, 2.5, 5.1); rm('bed', 5, 8.2, 5.1, D, { small: 1 }); rm('bed', 8.2, 12, 2.5, D); p.door('x', s(1), at(3.0)); p.door('z', at(5), s(1.75), 'gap', 1.1, 2.3); p.door('x', s(2.5), at(6.2), 'wood', 0.82); p.door('z', at(5), s(6.2)); p.door('x', s(2.5), at(9.6));
}
function guests(p, b, f, x0, n, dir, D) { for (; n > 0; n--, x0 += BAY) { const mir = Math.round(x0 / BAY) % 2 !== 0, at = (a) => (mir ? x0 + 4 - a : x0 + a), X = (a, c) => (mir ? [x0 + 4 - c, x0 + 4 - a] : [x0 + a, x0 + c]), s = (v) => dir * v, u = p.units = (p.units || 0) + 1; p.room('bath', ...X(0, 2.15), ...zone(dir, 1, 3.6), { u, dir }); p.room('entry', ...X(2.15, 4), ...zone(dir, 1, 3.6), { u, dir }); p.room('guest', ...X(0, 4), ...zone(dir, 3.6, D), { u, dir }); p.door('x', s(1), at(3.1)); p.door('z', at(2.15), s(2.6), 'wood', 0.82); p.door('x', s(3.6), at(3.1), 'gap', 1.3, 2.3); } }
function offices(p, b, f, x0, n, dir, D) {
  const s = (v) => dir * v, Z = zone(dir, 1, D), at = (k) => x0 + k * BAY; if (dir > 0) { const half = n >= 6 ? n >> 1 : n, L = half < n ? [[0, half], [half, n]] : [[0, n]]; for (const [a, c] of L) { p.room('desks', at(a), at(c), ...Z, { dir }); p.door('x', 1, at(a) + 1.6, 'glass2', 1.1, 2.2); if (c - a > 2) p.door('x', 1, at(c) - 1.6, 'glass2', 1.1, 2.2); } if (L.length > 1) p.door('z', at(half), 3, 'glass2', 1.1, 2.2); return; }
  const kinds = x0 < 0 ? (f % 3 === 0 ? ['meet', 'boss'] : ['boss', 'meet']) : f % 4 === 1 ? ['server', 'pause'] : ['pause', 'boss']; let i = 0; while (n > 0) { const k = kinds[i++ % 2] === 'meet' && n > 1 ? 2 : 1, t = k === 1 && kinds[(i - 1) % 2] === 'meet' ? 'boss' : kinds[(i - 1) % 2]; p.room(t, x0, x0 + k * BAY, ...Z, { dir }); p.door('x', s(1), x0 + 1.3, t === 'server' ? 'metal' : 'glass2', 1.0, 2.15); x0 += k * BAY; n -= k; }
}
function wards(p, b, f, x0, n, dir, D) { let i = 0; const s = (v) => dir * v; while (n > 0) { const k = n >= 2 && !(dir < 0 && i === 0 && f % 2) ? 2 : 1, t = k === 1 ? (i % 2 ? 'exam' : 'nurse') : dir < 0 && f === b.n - 1 ? 'theatre' : 'ward'; p.room(t, x0, x0 + k * BAY, ...zone(dir, 1, D), { dir }); p.door('x', s(1), x0 + 1.4, 'fire', 1.3, 2.15); x0 += k * BAY; n -= k; i++; } }
function classes(p, b, f, x0, n, dir, D) { const s = (v) => dir * v; let i = 0; while (n > 0) { const k = Math.min(n, n === 4 ? 2 : 3), t = k === 1 ? 'store' : f === 2 && i === 0 && dir > 0 ? 'lab' : k === 2 && dir < 0 && f === 1 ? 'library' : 'class'; p.room(t, x0, x0 + k * BAY, ...zone(dir, 1, D), { dir }); p.door('x', s(1), x0 + 1.2, 'wood', 1.0); if (k > 2) p.door('x', s(1), x0 + k * BAY - 1.2, 'wood', 1.0); x0 += k * BAY; n -= k; i++; } }

/** The ground floor: a way in to the stairs, and shops left and right with their own doors. */
function ground(p, b, c) {
  const W = b.w / 2, D = b.d / 2, cx = c.x0, x2 = cx + c.cw * BAY, S = b.shops || [], back = Math.min(-4, -D + 5.4), big = b.kind === 'hospital' || b.kind === 'school' || b.kind === H; p.room('lobby', cx, cx + 4, 1, D, { lead: 1 }); p.room('hall', cx, x2, -1, 1); p.door('x', 1, cx + 2, 'gap', 2.0, 2.7); p.out(0, c.i, big || b.kind === O ? 'glass' : 'wood', big || b.kind === O ? 1.9 : 1.25, big || b.kind === O ? 2.45 : 2.3);
  if (c.lift) { p.room(S[2] || 'news', cx + 4, cx + 8, 1, D, { shop: 1 }); p.out(0, c.i + 1, 'glass', 1.9); p.door('x', 1, cx + 6.9, 'wood'); }
  const wing = (x0, x1, type, right) => { let n = Math.round((x1 - x0) / BAY); if (!n) return; const parts = n > 4 ? [[x0, x0 + (n >> 1) * BAY], [x0 + (n >> 1) * BAY, x1]] : [[x0, x1]]; parts.forEach(([a, e], k) => { const inner = right ? k === 0 : k === parts.length - 1, t = inner ? type : b.dead ? 'void' : b.kind === 'hospital' ? 'waiting' : b.kind === 'school' ? 'canteen' : pickR(p.R, ['cafe', 'clothes', 'books', 'electronics']), m = Math.round((e - a) / BAY), i0 = Math.round((a + W) / BAY); p.room(t, a, e, back, D, { shop: 1 }); p.room('back', a, e, -D, back, { of: t }); p.door('x', back, a + (right ? 1.2 : m * BAY - 1.2)); if (inner) p.door('z', right ? a : e, 0, 'wood'); p.out(0, i0 + (m > 2 ? 1 : right ? m - 1 : 0), 'glass', 1.9); p.out(2, b.nb - 1 - (i0 + (right ? m - 1 : 0)), 'metal', 1.05); }); };
  wing(-W, cx, S[0] || 'cafe', false); wing(x2, W, S[1] || 'books', true);
}

/* ------ houses with a plan of their own ------ */
const KIND = {
  garage(p, b, f, c) { const W = b.w / 2, D = b.d / 2, L = c.lift; p.room('deck', -W, c.x0, -D, D); p.room('deck', c.x0, W, L.z1, D); p.side = ['deck', 'deck', 'deck', 'deck']; parking(p, b, f, c); if (f === 0) { p.out(0, 1, 'way', 7.2, 2.9); p.out(0, 5, 'way', 7.2, 2.9); } },
  super(p, b, f, c) { const W = b.w / 2, D = b.d / 2; p.room('back', c.x1, c.x1 + 10, -D, c.zc, { of: 'grocery' }); p.room('market', c.x1 + 10, W, -D, c.zc, { join: 1 }); p.room('market', -W, W, c.zc, D, { shop: 1 }); p.door('x', c.zc, c.x1 + 5, 'gap', 2.2, 2.6); p.door('x', c.zc, c.x1 + 10 + (W - c.x1 - 10) / 2, 'gap', W - c.x1 - 10.6, 3.6); p.out(0, 4, 'glass', 2.8, 2.6); p.out(0, 10, 'glass', 2.8, 2.6); p.out(2, 12, 'metal', 1.2); },
  fire(p, b, f, c) { const W = b.w / 2, D = b.d / 2; if (f === 0) { p.room('engines', -W, W, c.zc, D); p.room('gear', c.x1, c.x1 + 8, -D, c.zc); p.room('office', c.x1 + 8, W, -D, c.zc); p.door('x', c.zc, c.x1 + 2, 'metal', 1.2); p.door('x', c.zc, W - 2, 'wood'); p.door('z', c.x1 + 8, c.zc - 2, 'wood'); p.out(0, 0, 'roll', 3.7, 4.0); p.out(0, 2, 'roll', 3.7, 4.0); p.out(0, 4, 'roll', 3.7, 4.0); p.out(3, 3, 'metal', 1.1); return; } p.room('corridor', -W, W, c.zc, c.zc + 2); p.room('dorm', -W, 0, c.zc + 2, D); p.room('mess', 0, W, c.zc + 2, D); p.room('shower', c.x1, c.x1 + 8, -D, c.zc); p.room('boss', c.x1 + 8, W, -D, c.zc, { dir: -1 }); p.door('x', c.zc + 2, -W + 2); p.door('x', c.zc + 2, 2); p.door('x', c.zc, c.x1 + 2); p.door('x', c.zc, W - 2); p.door('z', 0, D - 3); },
  police(p, b, f, c) { const W = b.w / 2, D = b.d / 2, cx = c.x0; if (f === 0) { p.room('frontdesk', cx - 4, cx + 8, 1, D, { lead: 1 }); p.room('corridor', -W, W, -1, 1); p.door('x', 1, cx + 2, 'gap', 2, 2.6); p.out(0, c.i, 'glass', 1.9); p.room('desks', cx + 8, W, 1, D, { dir: 1 }); p.door('x', 1, W - 2, 'glass2', 1.1, 2.2); p.door('z', cx + 8, 5, 'glass2', 1.1, 2.2); p.room('ask', -W, cx - 4, 1, 6); p.room('lockers', -W, cx - 4, 6, D); p.door('x', 1, -W + 2, 'metal'); p.door('z', cx - 4, 8, 'metal'); let x = cx + 4; p.room('cellhall', x, W, -4.4, -1); p.door('x', -1, x + 2, 'bars', 1.2); for (; x < W - 1; x += 4) { p.room('cell', x, x + 4, -D, -4.4); p.door('x', -4.4, x + 1.2, 'bars', 0.95); } p.room('armoury', -W, -W + 8, -D, -1); p.door('x', -1, -W + 2, 'metal'); if (cx > -W + 8) { p.room('evidence', -W + 8, cx, -D, -1); p.door('x', -1, cx - 1.5, 'metal'); } p.out(3, 2, 'metal', 1.1); p.out(2, 2, 'metal', 1.1); return; } slab(p, b, f, c); },
  bank(p, b, f, c) { const W = b.w / 2, D = b.d / 2; if (f === 0) { p.room('tellers', -W, W, -1, D, { lead: 1 }); p.room('vault', c.x1, W, -D, -5); p.room('vaulthall', c.x1, W, -5, -1); p.room('boss', -W, c.x0, -D, -1, { dir: -1 }); p.door('x', -1, c.x1 + 2, 'bars', 1.3); p.door('x', -5, c.x1 + 3, 'gap', 1.7, 2.3); p.door('x', -1, c.x0 - 2); p.out(0, 2, 'glass', 2.2, 2.6); return; } slab(p, b, f, c); },
  mall(p, b, f, c) { const W = b.w / 2, D = b.d / 2, S = [['clothes', 'electronics', 'toys', 'books', 'cafe', 'music'], ['furniture', 'arcade', 'pets', 'clothes', 'pizza', 'video'], ['gym', 'bikes', 'hardware', 'diner', 'icecream', 'phone']][f % 3], z1 = c.zc; p.room('gallery', -4, 4, z1, D, { lead: 1 }); [[z1, z1 + 10], [z1 + 10, z1 + 20], [z1 + 20, D]].forEach(([a, e], k) => { p.room(S[k * 2], -W, -4, a, e, { shop: 1, inner: 1 }); p.room(S[k * 2 + 1], 4, W, a, e, { shop: 1, inner: 1 }); p.door('z', -4, (a + e) / 2, 'gap', 4.2, 2.8); p.door('z', 4, (a + e) / 2, 'gap', 4.2, 2.8); }); p.room('back', c.x1, W, -D, z1, { of: 'grocery' }); p.room('wc', -W, c.x0, -D, z1); p.door('x', z1, Math.max(c.x1, -4) + 1.6 > 4 ? 6 : Math.max(c.x1, -4) + 2.2); if (c.x0 > -4) p.door('x', z1, -3.2, 'wood', 0.95); else p.door('x', z1, -8, 'wood', 0.95); if (f === 0) { p.out(0, 3, 'glass', 2.6, 2.7); p.out(0, 4, 'glass', 2.6, 2.7); p.out(2, 0, 'metal', 1.2); } },
  cinema(p, b, f, c) { const W = b.w / 2, D = b.d / 2, z1 = c.zc; p.room('foyer', -W, W, D - 9, D, { lead: 1 }); p.room('hallcinema', -W, 0, z1, D - 9, { screen: 1 }); p.room('hallcinema', 0, W, z1, D - 9, { screen: 2 }); p.room('corridor', -W, W, z1 - 2, z1); p.rooms[0].z1 = z1 - 2; p.doors[0].p = z1 - 2; p.room('store', c.x1, 2, -D, z1 - 2); p.room('wc', 2, W, -D, z1 - 2); p.door('x', D - 9, -2.2, 'fire', 1.6, 2.3); p.door('x', D - 9, 2.2, 'fire', 1.6, 2.3); p.door('x', z1, -W + 1.6, 'fire', 1.2); p.door('x', z1, W - 1.6, 'fire', 1.2); p.door('x', z1 - 2, c.x1 + 2, 'metal'); p.door('x', z1 - 2, 6); p.out(0, 2, 'glass', 2.6, 2.6); p.out(0, 3, 'glass', 2.6, 2.6); p.out(3, 7, 'metal', 1.2); },
  church(p, b, f, c) { const W = b.w / 2, D = b.d / 2, z1 = c.zc; p.room('nave', -W, W, z1, D, { lead: 1 }); p.room('vestry', c.x1, W, -D, z1); p.door('x', z1, W - 1.6); p.out(0, Math.floor(b.nb / 2), 'wood', 2.0, 2.9); p.out(1, b.md - 2, 'wood', 1.1); },
  works(p, b, f, c) { const W = b.w / 2, D = b.d / 2; p.room(f ? 'loft' : 'machines', -W, W, c.zc, D); p.room('boiler', c.x1, c.x1 + 12, -D, c.zc); p.room('office', c.x1 + 12, W, -D, c.zc); p.door('x', c.zc, c.x1 + 3, 'metal', 1.4); p.door('x', c.zc, W - 3); p.door('z', c.x1 + 12, -D + 3); if (f === 0) { p.out(0, 1, 'roll', 3.6, 3.8); p.out(0, 5, 'roll', 3.6, 3.8); p.out(1, 3, 'metal', 1.1); p.out(3, 1, 'metal', 1.1); } else p.holes.push({ x0: -4, x1: 4, z0: 1, z1: 7 }); },
  site(p, b, f, c) { const W = b.w / 2, D = b.d / 2; p.room('bare', -W, W, c.zc, D); p.room('bare', -W, c.x0, -D, c.zc); p.room('bare', c.x1, W, -D, c.zc); p.door('x', c.zc, -W + 3, 'gap', 3, 2.6); p.door('x', c.zc, W - 3, 'gap', 3, 2.6); if (f === 0) { p.out(0, 1, 'way', 3.4, 3.2); p.out(0, 4, 'way', 3.4, 3.2); p.out(1, 5, 'way', 3.2, 3); } if (f > b.n - 3) p.side = ['none', 'none', 'none', 'none']; },
};

/** What years without anybody have done: doors gone, walls knocked through, floors fallen in. */
function derelict(p, b, f) {
  const R = rng(b.seed * 7 + f * 53); if (f >= b.n) return; for (const d of p.doors) { if (d.k === 'gap' || d.k === 'lift') continue; const q = R(); d.k = q < 0.5 ? 'gap' : q < 0.82 ? 'ajar' : d.k; } if (b.kind === 'site') return; for (const o of p.outs) if (o.k === 'glass') o.k = 'broken'; else if (o.k !== 'way') o.k = R() < 0.5 ? 'ajar' : 'broken';
  // through the wall from one flat to the next
  const L = p.rooms.filter((r) => r.z1 - r.z0 > 4 && !['stair', 'shaft', 'corridor', 'lobby', 'hall'].includes(r.t)); for (const a of L) for (const c of L) { if (a.i >= c.i || Math.abs(a.x1 - c.x0) > 0.01 && Math.abs(c.x1 - a.x0) > 0.01) continue; const x = Math.abs(a.x1 - c.x0) < 0.01 ? a.x1 : a.x0, z0 = Math.max(a.z0, c.z0) + 1.2, z1 = Math.min(a.z1, c.z1) - 1.2; if (z1 - z0 < 1 || R() > 0.3 || p.doors.some((d) => d.ax === 'z' && Math.abs(d.p - x) < 0.01 && d.c > z0 - 1.4 && d.c < z1 + 1.4)) continue; p.door('z', x, z0 + R() * (z1 - z0), 'hole', 1.3, 2.1); }
  if (f > 0 && b.kind !== 'works') { const O2 = L.filter((r) => r.x1 - r.x0 > 3.6 && r.z1 - r.z0 > 5); if (O2.length && R() < 0.75) { const r = pickR(R, O2), w = Math.min(1.6 + R() * 1.0, r.x1 - r.x0 - 2.5), d = 1.8 + R() * 1.4, x = r.x0 + 0.9 + R() * Math.max(0, r.x1 - r.x0 - w - 1.8), z = r.z0 + 1.6 + R() * Math.max(0, r.z1 - r.z0 - d - 3.2); p.holes.push({ x0: x, x1: x + w, z0: z, z1: z + d, fell: 1 }); } }
}

/** Which bays have a window. A wall never ends in the middle of one. */
function glaze(p, b, f) {
  const W = b.w / 2, D = b.d / 2, st = b.style, win = st.win, hh = hOf(b, f), dead = !!b.dead, R = rng(b.seed * 13 + f * 401), out = []; p.faces = out;
  for (let s = 0; s < 4; s++) {
    const across = s % 2 === 0, len = across ? b.w : b.d, n = across ? b.nb : b.md, bw = len / n, u = (r) => (s === 0 ? [r.x0 + W, r.x1 + W] : s === 2 ? [W - r.x1, W - r.x0] : s === 1 ? [D - r.z1, D - r.z0] : [r.z0 + D, r.z1 + D]), on = p.rooms.filter((r) => !r.open && (s === 0 ? r.z1 > D - 0.01 : s === 2 ? r.z0 < -D + 0.01 : s === 1 ? r.x1 > W - 0.01 : r.x0 < -W + 0.01));
    const F2 = { s, n, bw, len, t: 'n', w: win[0], h: Math.min(win[1], hh - win[2] - 0.45), sill: win[2], two: win[3], mask: 0, doors: p.outs.filter((o) => o.side === s), brk: 0, board: 0, curt: 0, lit: 0 };
    const shop = f === 0 && (s === 0 || (b.open[s] && s !== 2)) && !['garage', 'police', 'church', 'works', 'fire', 'site', 'cinema'].includes(b.kind); if (shop) Object.assign(F2, { t: 's', w: bw - 0.6, h: b.h0 - 1.75, sill: 0.45, two: 1 }); else if (f === 0 && s === 2 && !['garage', 'church', 'works', 'site'].includes(b.kind)) Object.assign(F2, { t: 'h', w: 1.3, h: 0.8, sill: 1.9, two: 1 });
    if (b.kind === 'church' && f === 0) Object.assign(F2, { t: 'c', w: 1.5, h: 5.4, sill: 2.6, two: 1 }); if (b.kind === 'cinema') Object.assign(F2, { t: s ? 'h' : 's', w: s ? 1.2 : bw - 0.6, h: s ? 0.7 : 3.2, sill: s ? 2.2 : 0.45, two: 1 }); if (b.kind === 'fire' && f === 0 && s === 0) F2.t = 'x'; if (p.side[s] === 'deck') Object.assign(F2, { t: 'd', w: bw - 0.5, h: hh - 1.45, sill: 1.05, two: 1 }); if (p.side[s] === 'none' || b.kind === 'site') Object.assign(F2, { t: 'o', w: bw - 0.45, h: hh - 0.65, sill: 0, two: 1 });
    if (f < b.n && b.open[s] && F2.t !== 'x' && F2.h > 0.35) for (let i = 0; i < n; i++) {
      const m = (i + 0.5) * bw, half = F2.two === 2 ? bw * 0.25 + F2.w / 2 : F2.w / 2, lo = m - half - 0.09, hi = m + half + 0.09; if (F2.doors.some((o) => { const c = (o.bay + 0.5) * bw; return c + o.w / 2 > lo - 0.1 && c - o.w / 2 < hi + 0.1; })) continue; let ok = on.length > 0, held = false; for (const r of on) { const [a, e] = u(r); if (F2.t !== 'd' && F2.t !== 'o') { if ((a > lo && a < hi) || (e > lo && e < hi)) ok = false; } if (a <= lo && e >= hi) { held = true; if (BLIND.has(r.t) && F2.t !== 'd') ok = false; if (r.t === 'stair' && F2.t === 's') ok = false; if (WET.has(r.t) && r.t !== 'wc') ok = false; } } if (F2.t === 'd' || F2.t === 'o') held = true; if (!ok || !held) continue; F2.mask |= 1 << i;
      const q = R(); if (dead && F2.t !== 'o') { if (F2.t === 's' ? q < 0.7 : q < (f < 2 ? 0.45 : 0.18)) F2.board |= 1 << i; else if (q < 0.86) F2.brk |= 1 << i; } else if (F2.t === 'n') { if (R() < 0.55) F2.curt |= 1 << i; if (R() < 0.3) F2.lit |= 1 << i; } else F2.lit |= 1 << i;
    }
    out.push(F2);
  }
}
