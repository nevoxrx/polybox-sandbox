// cars.js - road vehicles you can drive: springs at every wheel, tyres that grip and slide, and bodywork that is a soft
// body. A cage of points carries the metal. Whatever touches the skin is felt by a few hundred feelers; each one can only
// push back as hard as the sheet metal behind it holds, and past that the metal folds, there and then, step by step.
import * as THREE from 'three';
import { GROUP, igroups, rand, clamp, ragNames, MAP } from './map.js';
import { Device } from './devices.js';
import { carReady, CarSkin } from './carmodels.js';
import { carLivery } from './carlivery.js';
import { CARLIST } from './carlist.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), _a = V(), _b = V(), _c = V(), _g = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4();
const near = (a, b, m) => a + clamp(b - a, -m, m), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const G = 9.81, ALL = 0xffff, WORLD = igroups(ALL, GROUP.STATIC | GROUP.PROP), HOOK = 1;
for (const [id, c] of Object.entries(CARLIST)) ragNames.set(id, c.name);

/* ------------------------------------------- what is under the bonnet ------------------------------------------- */
// kW, top speed (km/h), driven wheels (f, r, 4), engine sound (p petrol, v big V8, d diesel, t two-stroke)
const TUNE = {
  ford_contour: [125, 209, 'f', 'p'], ford_svt: [145, 230, 'f', 'p'], ford_falcon_gt: [185, 235, 'r', 'v'], ford_falcon_gt_rhd: [185, 235, 'r', 'v'], ford_windstar: [147, 185, 'f', 'p'], ford_escort_gti: [85, 195, 'f', 'p'], ford_escort_wrc: [220, 225, '4', 'p'], ford_escort_wagon: [66, 175, 'f', 'p'], ford_falcon_ute: [157, 195, 'r', 'v'], ford_laser: [75, 180, 'f', 'p'], ford_galaxy: [100, 185, 'f', 'p'], ford_econovan: [60, 145, 'r', 'd'], ford_festiva_trio: [47, 160, 'f', 'p'], ford_festiva_glxi: [54, 165, 'f', 'p'], ford_festiva_demon: [54, 165, 'f', 'p'], ford_transit: [63, 145, 'r', 'd'],
  lada_granta: [66, 175, 'f', 'p'], gaz_gazelle: [78, 130, 'r', 'p'], uaz_patriot: [99, 155, '4', 'p'], kamaz_6520: [294, 95, 'r', 'd'], maz_5440: [300, 105, 'r', 'd'], zil_130: [110, 95, 'r', 'v'], ural_4320: [176, 90, '4', 'd'], liaz_5292: [206, 85, 'r', 'd'], sollers_atlant: [110, 150, 'f', 'd'], paz_3205: [96, 90, 'r', 'd'], vis_2349: [60, 150, 'f', 'p'], moskvich_3: [110, 195, 'f', 'p'], smz_s3d: [10, 60, 'r', 't'], tagaz_c190: [96, 170, '4', 'p'], zaz_tavria: [39, 145, 'f', 'p'], izh_oda: [55, 150, 'r', 'p'], luaz_969: [30, 90, '4', 'p'], umz_4216: [78, 105, 'r', 'p'], avtodor_dump: [221, 95, 'r', 'd'], tonar_dump: [309, 95, 'r', 'd'], sarz_372: [52, 110, 'r', 'p'], bogdan_2110: [66, 172, 'f', 'p'], russkiy_avtobus: [150, 90, 'r', 'd'], smolensk_tp1: [150, 90, 'r', 'd'], lada_vesta_sport: [107, 195, 'f', 'p'],
  jaguar_ftype: [404, 300, 'r', 'v'], mclaren_senna: [588, 335, 'r', 'v'], bmw_m4gts: [368, 305, 'r', 'p'], porsche_918: [652, 345, '4', 'v'], alfa_4c: [177, 258, 'r', 'p'], lambo_centenario: [566, 350, '4', 'v'], nissan_gtr: [419, 315, '4', 'p'], acura_nsx: [427, 307, '4', 'p'], dodge_hellcat: [527, 320, 'r', 'v'], venom_gt: [928, 435, 'r', 'v'], renault_alpine: [185, 250, 'r', 'p'], bugatti_chiron: [1103, 420, '4', 'v'],
  mil_jeep: [45, 105, '4', 'p'], mil_luv: [142, 113, '4', 'd'], mil_pickup: [97, 135, '4', 'd'], mil_guntruck: [103, 155, '4', 'd'], mil_desertpatrol: [134, 135, '4', 'd'], mil_cargo: [290, 100, '4', 'd'], mil_troop: [290, 100, '4', 'd'], mil_fuel: [330, 95, '4', 'd'], mil_water: [290, 95, '4', 'd'], mil_ambulance: [220, 100, '4', 'd'], mil_radar: [330, 95, '4', 'd'], mil_comms: [220, 100, '4', 'd'], mil_command: [290, 100, '4', 'd'], mil_transporter: [400, 85, '4', 'd'], mil_wrecker: [330, 90, '4', 'd'], mil_bridge: [330, 85, '4', 'd'], mil_crane: [300, 85, '4', 'd'], mil_tractor: [250, 60, '4', 'd'], mil_snow: [210, 60, '4', 'd'], mil_bulldozer: [260, 22, '4', 'd'],
  wh_truck: [130, 95, 'r', 'd'], wh_forklift: [38, 21, 'r', 'd'],
  ems_ambulance: [140, 160, 'r', 'd'], ems_neonatal: [140, 160, 'r', 'd'], ems_patient: [140, 150, 'r', 'd'], ems_hazmat: [220, 120, 'r', 'd'], fire_engine: [300, 125, 'r', 'd'], fire_truck: [240, 120, 'r', 'd'], fire_ladder: [300, 110, 'r', 'd'], fire_tanker: [300, 110, 'r', 'd'], fire_rescue: [260, 115, 'r', 'd'], fire_airport: [522, 125, '4', 'd'], fire_brush: [200, 130, '4', 'd'], fire_crane: [300, 95, 'r', 'd'], ems_motorcycle: [98, 225, 'r', 'p'], fire_boat: [1250, 58, 'r', 'd'], pol_car: [272, 230, 'r', 'v'], pol_suv: [298, 215, '4', 'v'], pol_swat: [260, 120, '4', 'd'],
};
function tune(id, c) { const t = TUNE[id] || (/^torsus/.test(id) ? [213, 117, '4', 'd'] : [55 + (c.mass - 1100) * 0.03, 158, 'f', 'd']); return { kw: t[0] * (c.mass > 6000 ? 1.15 : 1.1), vmax: t[1] / 3.6, drive: t[2], snd: t[3], truck: c.mass > 3400 }; }

/* ------------------------------------------- what the skin of a model feels like ------------------------------------------- */
const LOOSE = /^(wh\d|seat|dash|console|steer|engine|radiator|cargo|axle|exhaust|antenna|mir|flagpole|snorkel|wiper|mast|poles|dish|plate|chair|table|kitchen|bedding|stretcher|desk|cabinet|hoses|awning|horns|ladder|ram|beacon|spots|sign|stand|pegs|fork|prop|rail|reel|radar)/;
const FACE = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]], SOFT = [1, 0.9, 0.62, 0.62, 0.55, 1.6], SHAPES = new Map();
function skinOf(id, model) {
  let S = SHAPES.get(id); if (S) return S; const P = model.at.position.array, I = model.at.aInfo.array, { lo, hi } = model, W = hi[0] - lo[0], H = hi[1], L = hi[2] - lo[2], ny = clamp(Math.round(H / 0.33), 4, 8), nx = clamp(Math.round(W / 0.34), 5, 7), nz = clamp(Math.round(L / 0.42), 7, 18), dims = [[nx, ny], [nx, ny], [nz, ny], [nz, ny], [nx, nz], [nx, nz]], best = dims.map(([a, b]) => new Float32Array(a * b * 5).fill(NaN));
  const skip = model.list.map((p) => LOOSE.test(p.name)), mid = (lo[2] + hi[2]) / 2, put = (x, y, z, own) => {
    const u = (x - lo[0]) / W, v = y / H, w = (z - lo[2]) / L, cx = Math.min(nx - 1, u * nx | 0), cy = clamp(v * ny | 0, 0, ny - 1), cz = clamp(w * nz | 0, 0, nz - 1);
    const t = (f, i, val) => { const B = best[f], o = i * 5; if (!(B[o + 3] >= val)) { B[o] = x; B[o + 1] = y; B[o + 2] = z; B[o + 3] = val; B[o + 4] = own; } };
    if (z > mid + L * 0.08) t(0, cx + nx * cy, z); if (z < mid - L * 0.08) t(1, cx + nx * cy, -z); if (x > W * 0.2) t(2, cz + nz * cy, x); if (x < -W * 0.2) t(3, cz + nz * cy, -x); if (y > H * 0.3) t(4, cx + nx * cz, y); if (y < H * 0.5) t(5, cx + nx * cz, -y);
  };
  for (const ix of [[model.solid.array, model.near], [model.glass.array, model.glass.count]]) for (let i = 0; i < ix[1]; i += 3) {
    const a = ix[0][i] * 3, b = ix[0][i + 1] * 3, c = ix[0][i + 2] * 3; const own = I[ix[0][i] * 2 + 1]; if (skip[own]) continue; const e = Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), Math.hypot(P[a] - P[c], P[a + 1] - P[c + 1], P[a + 2] - P[c + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2])), n = Math.min(40, Math.ceil(e / 0.15));
    for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) { const s = j / n, t = k / n, r = 1 - s - t; put(P[a] * r + P[b] * s + P[c] * t, P[a + 1] * r + P[b + 1] * s + P[c + 1] * t, P[a + 2] * r + P[b + 2] * s + P[c + 2] * t, own); }
  }
  const pts = [], anc = [], face = [], area = [], own = [], idx = Math.min(0.26 * L, 1.7); let sole = 9;
  best.forEach((B, f) => { const cell = f < 2 ? W * H / nx / ny : f < 4 ? L * H / nz / ny : W * L / nx / nz; for (let o = 0; o < B.length; o += 5) { if (Number.isNaN(B[o + 3])) continue; const x = B[o], y = B[o + 1], z = B[o + 2]; pts.push(x, y, z); face.push(f); area.push(cell); own.push(B[o + 4]); if (f === 5) sole = Math.min(sole, y); if (f < 2) anc.push(x * 0.8, y * 0.9 + H * 0.04, z - (f ? -1 : 1) * idx); else if (f < 4) anc.push(x * 0.3, y, z); else if (f === 4) anc.push(x * 0.9, y > H * 0.62 ? H * 0.42 : Math.max(0.3, y - 0.35), z); else anc.push(x * 0.9, y + 0.4, z); } });
  S = { n: face.length, pts: new Float32Array(pts), anc: new Float32Array(anc), face, area, own, sole: Math.max(0.05, sole), W, H, L, mid, core: { x: W * 0.30, y0: Math.max(0.05, sole) + 0.10, y1: Math.max(H * 0.40, Math.max(0.05, sole) + 0.3), z0: lo[2] + Math.min(L * 0.21, 1.35), z1: hi[2] - Math.min(L * 0.21, 1.35) }, bands: clamp(Math.round(L / 1.05), 4, 10) };
  // the steering column: the rim lies in a plane, and that plane's normal is the axis
  { const st = model.parts.get('steer'); if (st) { let yy = 0, zz = 0, yz = 0; for (const [a, k] of st.v) for (let i = a; i < a + k; i++) { const y = P[i * 3 + 1] - st.c[1], z = P[i * 3 + 2] - st.c[2]; yy += y * y; zz += z * z; yz += y * z; } const t = 0.5 * Math.atan2(2 * yz, yy - zz); S.column = [0, -Math.sin(t), Math.cos(t)]; if (S.column[2] < 0) S.column = S.column.map((v) => -v); } }
  if (model.h.bike) S.core = { ...S.core, x: 0.11, y0: 0.30, y1: 0.62, z0: -0.45, z1: 0.35 }; if (model.h.boat) S.core = { x: 1.1, y0: 0.35, y1: 1.6, z0: -6.2, z1: 4.2 };
  SHAPES.set(id, S); return S;
}

/** What the driver, or anybody else, can do at a car. */
export class CarDevice extends Device {
  constructor(sys, prop, car) { super(sys, prop); this.car = car; this.kind = 'vehicle'; this.keepColliders = true; }
  label(l) { const c = this.car, t = c.touch(l); this.t = t; if (!t) return null; if (t.drive) return c.g.vehicles.driving ? null : `${c.isBike ? 'Ride' : 'Drive'} the ${c.def.name}`; return `${t.d.want > 0.5 ? 'Close' : 'Open'} the ${t.d.title}`; }
  use(l) { const c = this.car, t = c.touch(l); if (!t) return; if (t.drive) c.g.vehicles.enter(c); else c.swingDoor(t.d); }
  onHit() { return true; } hurt() {} kill() {} tick() {}
}

const TITLES = [[/^d[FRP]|^kdoor/, 'door'], [/^sd/, 'sliding door'], [/^bd/, 'back door'], [/^hood/, 'bonnet'], [/^hatch/, 'boot'], [/^gate/, 'tailgate'], [/^side/, 'side panel'], [/^p[ABC]/, 'door'], [/^shut/, 'shutter'], [/^(boom|crane)/, 'boom'], [/^bridge/, 'bridge'], [/^blade/, 'blade']];
/** How firmly a part is held on: [metres of folding it stands, kg]. */
const HOLD = [[/^mir/, [0.10, 1.5]], [/^bumper/, [0.20, 9]], [/^d[FRP]/, [0.34, 24]], [/^sd|^bd|^kdoor|^p[ABC]/, [0.34, 26]], [/^hood/, [0.34, 15]], [/^hatch|^gate/, [0.32, 18]], [/^grille/, [0.18, 2]], [/^(head|tail)/, [0.22, 2]], [/^fender/, [0.42, 6]], [/^spoiler/, [0.2, 4]], [/^(lightbar|beacon|spots|sign|dish|mast|antenna|flagpole|snorkel|horns)/, [0.14, 4]], [/^(clad|flare|guard|rub|strake|skirt|step|rail|ladder|rack|bullbar|plow|cannon|skibox|sidebox|spare|awning|canopy|fairing|pan|topbox|nose|fair|rack|rail|reel)/, [0.24, 14]], [/^plate/, [0.12, 0.4]], [/^side/, [0.34, 30]], [/^shut/, [0.3, 12]], [/^(radar|gun|bridge|boom|blade|turret)/, [0.4, 60]]];

export class Car {
  constructor(...a) { this.init(...a); }
  init(sys, id, x, y, z, yaw, spawned, o = {}) {
    const g = this.g = sys.game, c = CARLIST[id], M = this.model = carReady(id), T = this.tune = tune(id, c), S = this.S = skinOf(id, M), R = g.RAPIER; this.sys = sys; this.id = id; this.def = { name: c.name, kind: 'car' }; this.isCar = true; this.mass = c.mass; this.truck = T.truck; this.junk = !!o.junk;
    const p = this.prop = this.makeProp(id, x, y, z, yaw, spawned); this.body = p.body; p.car = this;
    const seed = Math.floor(rand(0, 1e6)); this.skin = new CarSkin(M, { paint: o.paint || null, livery: M.h.livery ? carLivery(id, M) : null, dirt: o.dirt ?? (this.junk ? rand(0.5, 1) : rand(0.04, 0.2)) }); this.rough = sys.scruffy(seed); p.group.add(this.skin.solid, this.skin.glass);
    this.dim = this.skin.dim; const n = this.nn = this.skin.nodes; this.P = new Float32Array(n * 3); this.D = new Float32Array(n); this.E = null; this.pin = new Float32Array(n).fill(1); this.cell = [0, 1, 2].map((k) => (M.hi[k] - M.lo[k]) / (this.dim[k] - 1)); this.jit = new Float32Array(n * 3).map(() => rand(-1, 1));
    { const co = S.core, [a, b] = this.dim; for (let i = 0; i < n; i++) { const X = M.lo[0] + (i % a) * this.cell[0], Y = M.lo[1] + (Math.floor(i / a) % b) * this.cell[1], Z = M.lo[2] + Math.floor(i / a / b) * this.cell[2]; if (Math.abs(X) < co.x && Y < co.y1 && Z > co.z0 && Z < co.z1) this.pin[i] = 0.3; } }
    this.weigh(); this.cur = S.pts.slice(); this.anc = S.anc.slice(); this.wheels = this.axles(); this.parts = new Map(); this.doors = []; this.gone = new Set(); this.glass = []; this.hot = new Set(); this.nearBy = new Map(); this.hotC = []; this.rows = []; this.cracks = []; this.dirty = false; this.hullT = 0; this.folded = 0;
    // pressure the metal stands before it folds: about 25 g for a car, 11 g for a lorry
    this.press0 = this.mass * (this.truck ? 290 : 245) / (S.W * S.H * 0.6); this.rebuild(); this.fit();
    this.v = 0; this.steer = 0; this.thr = 0; this.brk = 0; this.hand = true; this.gear = 1; this.rpm = 0; this.on = false; this.hp = this.junk ? 0 : 100; this.dead = this.junk; this.fuel = 1; this.quiet = 0; this.lights = 0; this.t = 0; this.tip = 0; this.tipTo = 0; this.slew = 0; this.loader = false; this.lift = 0; this.wake = true; this.acc = V(); this.lv = V(); this.near = true; this.st = [0, 0, 0, 0, 0, 0];
    const dv = p.dev = new CarDevice(g.devices, p, this); g.devices.list.push(dv); p.onRemove = () => this.dispose(); this.tipTo = 0; if (this.junk) this.age(o.junk);
  }
  makeProp(id, x, y, z, yaw, spawned) {
    const g = this.g, R = g.RAPIER, S = this.S, q = _q.setFromAxisAngle(UP, yaw), body = g.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y + 0.06, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setGravityScale(0).setLinearDamping(0).setAngularDamping(0.05).setCcdEnabled(false)), group = new THREE.Group(); group.position.set(x, y + 0.06, z); group.quaternion.copy(q); g.map.root.add(group);
    const p = { kind: id, name: this.def.name, group, body, col: null, cols: [], home: null, floater: null, spawned, meta: null, physCls: 'metal', surface: 'metal', size: V(S.W, S.H, S.L), bottom: 0, frozen: false, hp: Infinity, lastSound: 0, born: g.simTime, big: true, ownGeo: true };
    p.floater = { body, half: S.H * 0.42, buoy: 0.86, drag: 1.1, wasIn: false, splash: 2.2, wade: (h, k) => this.wade(h, k) }; g.floaters.add(p.floater); g.map.props.push(p); return p;
  }
  /** Weight, its centre low between the axles, and how hard the body is to turn. */
  weigh() {
    const h = this.model.h, m = this.mass, S = this.S, w = h.wheels, n = w.length, f = this.tune.drive === 'f' ? 0.60 : n > 2 ? 0 : /^(smz|zaz)/.test(this.id) ? 0.46 : 0.54; this.share = w.map((_, i) => (n > 2 ? 1 / n : i ? 1 - f : f)); let z = 0; w.forEach((a, i) => { z += a[2] * this.share[i]; }); const y = this.truck ? 0.40 * S.H * 0.8 : Math.min(0.36 * S.H, 0.33 * S.W); this.com0 = [0, Math.max(this.id === 'mil_jeep' ? 0.36 : 0.42, y), z];
    this.I = [m * (S.H * S.H + S.L * S.L) / 12 * 1.05, m * (S.W * S.W + S.L * S.L) / 12 * 1.05, m * (S.W * S.W + S.H * S.H) / 12 * 1.25]; this.body.setAdditionalMassProperties(m, { x: 0, y: this.com0[1], z }, { x: this.I[0], y: this.I[1], z: this.I[2] }, { x: 0, y: 0, z: 0, w: 1 }, true);
  }
  axles() {
    const h = this.model.h, T = this.tune, out = [], n = h.wheels.length, f = this.truck ? (this.mass > 9000 ? 1.35 : 1.5) : /wrc|sport|gt|svt|jaguar|mclaren|bmw_|porsche|alfa|lambo|nissan|acura|dodge|alpine|chiron/.test(this.id) ? 1.95 : 1.55, D = this.truck ? 0.16 : T.drive === '4' && this.mass > 1050 && !/wrc|c190/.test(this.id) ? 0.14 : 0.09;
    h.wheels.forEach(([x, r, z, w], a) => { for (const s of [1, -1]) { const name = `wh${a}${s > 0 ? 'L' : 'R'}`, share = this.share[a] / 2 * this.mass, k = share * (6.283 * f) ** 2, part = this.model.parts.get(name); out.push({ name, part, a, s, x: x * s, r, r0: r, z, w, B: D, D, k, c: 2 * Math.sqrt(k * share), share, u: 0, up: 0, roll: 0, om: 0, on: false, N: 0, steer: a === 0 ? 1 : a === 1 && n === 4 ? 0.62 : 0, drive: T.drive === '4' || (T.drive === 'f' ? a === 0 : a >= (n > 3 ? 2 : 1)), rear: a > 0, jx: 0, jy: 0, off: false, flat: false, toe: 0, camber: 0, slip: 0, hub: [x * s, r, z], g: 0 }); } });
    this.nd = out.filter((w) => w.drive).length; this.wb = Math.abs(h.wheels[0][2] - h.wheels[n - 1][2]) || 2.4; return out;
  }

  /* ------ the cage ------ */
  /** How far the metal at a point has moved. */
  bend(x, y, z, o, src = this.P) {
    const lo = this.model.lo, [a, b, c] = this.dim, u = clamp((x - lo[0]) / this.cell[0], 0, a - 1), v = clamp((y - lo[1]) / this.cell[1], 0, b - 1), w = clamp((z - lo[2]) / this.cell[2], 0, c - 1), i = Math.min(u | 0, a - 2), j = Math.min(v | 0, b - 2), k = Math.min(w | 0, c - 2), fu = u - i, fv = v - j, fw = w - k; let X = 0, Y = 0, Z = 0, n0 = i + a * (j + b * k);
    for (let e = 0; e < 8; e++) { const t = (e & 1 ? fu : 1 - fu) * (e & 2 ? fv : 1 - fv) * (e & 4 ? fw : 1 - fw); if (!t) continue; const o3 = (n0 + (e & 1) + (e & 2 ? a : 0) + (e & 4 ? a * b : 0)) * 3; X += src[o3] * t; Y += src[o3 + 1] * t; Z += src[o3 + 2] * t; } o[0] = X; o[1] = Y; o[2] = Z; return o;
  }
  hurtAt(x, y, z) { const lo = this.model.lo, [a, b, c] = this.dim, i = clamp(Math.round((x - lo[0]) / this.cell[0]), 0, a - 1), j = clamp(Math.round((y - lo[1]) / this.cell[1]), 0, b - 1), k = clamp(Math.round((z - lo[2]) / this.cell[2]), 0, c - 1); return this.D[i + a * (j + b * k)]; }
  /** Fold the metal at a point of the skin by (dx, dy, dz), all in the car's own space. */
  /** Online, a vehicle is bent by whoever owns it at the moment; everybody else gets told. */
  get foreign() { const N = this.g.net; return !!(N && N.on && !N.replay && this.prop.nid && N.owner(this.prop) !== N.me); }
  push(x, y, z, dx, dy, dz) {
    if (this.foreign) return;
    const lo = this.model.lo, [a, b, c] = this.dim, u = clamp((x - lo[0]) / this.cell[0], 0, a - 1), v = clamp((y - lo[1]) / this.cell[1], 0, b - 1), w = clamp((z - lo[2]) / this.cell[2], 0, c - 1), i = Math.min(u | 0, a - 2), j = Math.min(v | 0, b - 2), k = Math.min(w | 0, c - 2), fu = u - i, fv = v - j, fw = w - k, n0 = i + a * (j + b * k), len = Math.hypot(dx, dy, dz); if (!(len > 1e-5)) return; let s2 = 0; const T = Car.T;
    for (let e = 0; e < 8; e++) { const t = (e & 1 ? fu : 1 - fu) * (e & 2 ? fv : 1 - fv) * (e & 4 ? fw : 1 - fw); T[e] = t; s2 += t * t; }
    for (let e = 0; e < 8; e++) { const t = T[e] / s2; if (T[e] < 0.02) continue; const q = n0 + (e & 1) + (e & 2 ? a : 0) + (e & 4 ? a * b : 0), o = q * 3, r = len * 0.30 * t; this.P[o] += dx * t + this.jit[o] * r; this.P[o + 1] += dy * t + this.jit[o + 1] * r; this.P[o + 2] += dz * t + this.jit[o + 2] * r; this.D[q] = Math.min(1, this.D[q] + len * t * 1.7); this.held[q] = 1; }
    // sheet metal that is shortened has to go somewhere: the next bay in rises, or bows out at the sides
    { const ks = Math.abs(dz) > Math.abs(dx) + Math.abs(dy) ? Math.sign(dz) : 0, kk = k + (ks > 0 ? 2 : -1); if (ks && kk > 0 && kk < c - 1) for (let e = 0; e < 4; e++) { const ii = i + (e & 1), jj = j + (e >> 1), f = T[(e & 1) | (e & 2) | 0] + T[((e & 1) | (e & 2)) + 4], o = (ii + a * (jj + b * kk)) * 3, r = Math.abs(dz) * f; if (f < 0.05) continue; const w = 0.55 + 0.35 * this.jit[o]; if (jj >= 2) this.P[o + 1] += r * 0.42 * w; else if (jj === 0) this.P[o + 1] -= r * 0.05; if (ii === 0 || ii === a - 1) this.P[o] += (ii ? 1 : -1) * r * 0.16 * w; } }
    this.folded += len; this.dirty = true;
  }
  get held() { return this._held ||= new Uint8Array(this.nn); }
  /** Sheet metal can only be squeezed, stretched and sheared so far before it drags its neighbours along. */
  relax(it = 3) {
    const [a, b, c] = this.dim, P = this.P, H = this.held, W = this.pin, step = [1, a, a * b], D = this.D;
    for (let r = 0; r < it; r++) for (let ax = 0; ax < 3; ax++) {
      const L = this.cell[ax], mn = 0.26 * L, mx = 1.18 * L, sh = 0.55 * L, st = step[ax], p1 = (ax + 1) % 3, p2 = (ax + 2) % 3, ni = ax === 0 ? a - 1 : a, nj = ax === 1 ? b - 1 : b, nk = ax === 2 ? c - 1 : c;
      for (let k = 0; k < nk; k++) for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
        const q = i + a * (j + b * k), s = q + st, o = q * 3, u = s * 3, d = L + P[u + ax] - P[o + ax], e1 = P[u + p1] - P[o + p1], e2 = P[u + p2] - P[o + p2], per = Math.hypot(e1, e2); if (d > mn && d < mx && per < sh) continue; const wq = H[q] ? 0.12 : W[q], ws = H[s] ? 0.12 : W[s], tw = 1 / (wq + ws); let m = 0;
        if (d <= mn || d >= mx) { const f = (d <= mn ? mn : mx) - d; P[o + ax] -= f * wq * tw; P[u + ax] += f * ws * tw; m = Math.abs(f); } if (per > sh) { const f = (per - sh) / per; P[o + p1] += e1 * f * wq * tw; P[o + p2] += e2 * f * wq * tw; P[u + p1] -= e1 * f * ws * tw; P[u + p2] -= e2 * f * ws * tw; m += per - sh; }
        D[q] = Math.min(1, D[q] + m * wq * tw * 0.9); D[s] = Math.min(1, D[s] + m * ws * tw * 0.9);
      }
    }
    H.fill(0);
  }
  /** Everything that hangs on the shape of the cage follows it. */
  follow() { this.bound();
    const S = this.S, o = Car.O, P = S.pts, A = S.anc; for (let i = 0; i < S.n * 3; i += 3) { this.bend(P[i], P[i + 1], P[i + 2], o); this.cur[i] = P[i] + o[0]; this.cur[i + 1] = P[i + 1] + o[1]; this.cur[i + 2] = P[i + 2] + o[2]; this.bend(A[i], A[i + 1], A[i + 2], o); this.anc[i] = A[i] + o[0]; this.anc[i + 1] = A[i + 1] + o[1]; this.anc[i + 2] = A[i + 2] + o[2]; }
    if (this.tip > 0.005 && this.bedS) this.tipPoints();
    for (const w of this.wheels) { if (w.off) continue; const u = Car.O2, v = Car.O3, x = w.s * (Math.abs(w.x) - w.w * 0.5); this.bend(x, w.r0, w.z, o); w.hub = [w.x + clamp(o[0], -0.4, 0.4), w.r0 + clamp(o[1], -0.3, 0.45), w.z + o[2]]; this.bend(x, w.r0, w.z + w.r0, u); this.bend(x, w.r0, w.z - w.r0, v); w.toe = clamp((u[0] - v[0]) / (2 * w.r0), -0.7, 0.7); this.bend(x, w.r0 * 1.9, w.z, u); this.bend(x, 0.1, w.z, v); w.camber = clamp(-(u[0] - v[0]) / (1.6 * w.r0), -1.2, 1.2); const far = Math.hypot(o[0], o[1] * 0.7, o[2] * 0.8); if (far > (this.truck ? 0.5 : 0.36)) w.loose = true; }
    // a wheel cannot stand proud of a nose that has been pushed in
    for (const w of this.wheels) { if (w.off || (w.a > 0 && w.a < this.wheels.length / 2 - 1)) continue; const f = w.a === 0 && this.wheels.length > 2 ? 0 : 1; let e = 0, n = 0; for (let i = 0; i < S.n; i++) if (S.face[i] === f && Math.abs(P[i * 3] - w.x) < 0.32 && P[i * 3 + 1] < w.r0 * 2.6) { const z = this.cur[i * 3 + 2]; e = n++ ? (f ? Math.min(e, z) : Math.max(e, z)) : z; } if (!n) continue; const room = f ? w.hub[2] - w.r0 * 0.96 - e : e - (w.hub[2] + w.r0 * 0.96); if (room < 0) { const m = Math.min(0.5, -room); w.hub[2] += f ? m : -m; w.toe = clamp(w.toe + w.s * m * 0.35 * (f ? -1 : 1), -0.7, 0.7); w.camber = clamp(w.camber + m * 0.4, -1.2, 1.2); if (m > (this.truck ? 0.48 : 0.42)) w.loose = true; } }
  }
  /** The shapes other things bump into: a row of hulls along the body, and a stiff core that never folds. */
  rebuild(keep) {
    if (keep !== undefined) this.keepS = keep; const pass = this.keepS; if (this.prop && this.prop.away) return;
    const g = this.g, R = g.RAPIER, S = this.S, p = this.prop, b = this.body, C = this.cur, old = p.cols, made = [], nb = S.bands, z0 = this.model.lo[2], dz = S.L / nb, add = (d, core) => { if (!d) return null; const c = g.world.createCollider(d.setDensity(0).setFriction(0.55).setRestitution(0.05).setCollisionGroups(igroups(GROUP.PROP, ALL)).setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(1200), b); g.colliderInfo.set(c.handle, { type: 'prop', prop: p, core }); made.push(c); return c; };
    const hull = (L) => { if (pass) L = L.filter(pass); if (L.length < 5) return; const a = new Float32Array(L.length * 3); L.forEach((i, k) => { a[k * 3] = C[i * 3]; a[k * 3 + 1] = C[i * 3 + 1]; a[k * 3 + 2] = C[i * 3 + 2]; }); try { const d = R.ColliderDesc.convexHull(a); if (d) add(d, false); } catch { /* a sliver: the neighbours cover it */ } };
    if (this.rooms && !pass) this.hollow(add); else for (let i = 0; i < nb; i++) {
      const a = z0 + i * dz - 0.24, e = z0 + (i + 1) * dz + 0.24, L = []; for (let s = 0; s < S.n; s++) { const z = S.pts[s * 3 + 2]; if (z >= a && z <= e) L.push(s); }
      // an open bed or cockpit is a floor between two walls, not a block
      let side = 0, mid = 0, ns = 0, nm = 0; for (const s of L) if (S.face[s] === 4) { const x = Math.abs(S.pts[s * 3]) / S.W; if (x > 0.36) { side += S.pts[s * 3 + 1]; ns++; } else if (x < 0.24) { mid += S.pts[s * 3 + 1]; nm++; } }
      if (ns && nm && side / ns - mid / nm > 0.24) { hull(L.filter((s) => S.pts[s * 3] > S.W * 0.36)); hull(L.filter((s) => S.pts[s * 3] < -S.W * 0.36)); hull(L.filter((s) => S.face[s] === 5 || (S.face[s] === 4 && Math.abs(S.pts[s * 3]) < S.W * 0.3))); } else hull(L);
    }
    { const k = S.core, a = new Float32Array(24), o = Car.O, top = this.rooms ? Math.max(k.y0 + 0.1, Math.min(k.y1, ...this.rooms.map((r) => r.y0 - 0.06))) : k.y1; for (let i = 0; i < 8; i++) { const x = i & 1 ? k.x : -k.x, y = i & 2 ? top : k.y0, z = i & 4 ? k.z1 : k.z0; this.bend(x, y, z, o); a[i * 3] = x + o[0]; a[i * 3 + 1] = y + o[1]; a[i * 3 + 2] = z + o[2]; } let d = null; try { d = R.ColliderDesc.convexHull(a); } catch { /* pressed flat */ } this.core = add(d || R.ColliderDesc.cuboid(k.x, 0.05, 0.5).setTranslation(0, 0.3, 0), true); }
    for (const c of old) { g.colliderInfo.delete(c.handle); if (c.isValid()) g.world.removeCollider(c, false); } p.cols = made; p.col = made[0]; this.hullT = 0;
  }
  /** Sort the parts of the model into doors, glass and lights. */
  fit() {
    const M = this.model, kids = new Map(); for (const p of M.list) if (p.meta && p.meta.on) { const b = M.parts.get(p.meta.on); if (b) (kids.get(b) || kids.set(b, []).get(b)).push(p); }
    this.kids = kids; for (const p of M.list) {
      if (p.meta && p.meta.k && !p.meta.gun && !p.meta.spin) { const L = [...kids.get(p) || []], d = { p, title: (TITLES.find(([r]) => r.test(p.name)) || [0, 'door'])[1], a: 0, v: 0, want: 0, broken: false, kids: L, base: p.meta.on ? M.parts.get(p.meta.on) : null, slide: p.meta.k === 'slide', glide: !!M.h.air && /^dP\d/.test(p.name) && Math.abs(p.meta.r) > 2.5 && Math.abs(p.meta.a[1]) > 0.9, max: p.meta.r, tip: !!p.meta.tip }; this.doors.push(d); this.parts.set(p, d); }
      if (/^g(W|B|F|R|P|Q|d|[ABC][ab])/.test(p.name) && p.gl) this.glass.push({ p, screen: p.name === 'gW', hp: p.name === 'gW' ? 260 : 60, n: 0 });
    }
    const s = M.h.seat, side = s[0] > 0 ? 'L' : 'R'; this.driverDoor = M.parts.get('dF' + side); this.eye = V(s[0], s[1] - 0.07, s[2]); this.bedDoor = this.doors.find((d) => d.tip) || null; this.front = M.parts.get('headL') ? M.hi[2] : M.hi[2]; const en = M.parts.get('engine'); this.engineAt = en ? en.c : [0, 0.6, M.hi[2] - 0.7]; for (const n of ['headL', 'headR', 'tailL', 'tailR', 'lightbar', 'beaconL', 'beaconR', 'beaconB', 'beaconC', 'beaconR2', 'spots']) { const p = M.parts.get(n); if (p) this.skin.glow(p.i, 1); } this.flash = ['lightbar', 'beaconL', 'beaconB'].some((n) => M.parts.has(n));
  }

  /* ------ where things are ------ */
  load(h) {
    const b = this.body, t = b.translation(), q = b.rotation(), v = b.linvel(), w = b.angvel(), S = this.st, R = this.R ||= new Float64Array(9), x2 = q.x + q.x, y2 = q.y + q.y, z2 = q.z + q.z; this.tx = t.x; this.ty = t.y; this.tz = t.z;
    R[0] = 1 - q.y * y2 - q.z * z2; R[1] = q.x * y2 - q.w * z2; R[2] = q.x * z2 + q.w * y2; R[3] = q.x * y2 + q.w * z2; R[4] = 1 - q.x * x2 - q.z * z2; R[5] = q.y * z2 - q.w * x2; R[6] = q.x * z2 - q.w * y2; R[7] = q.y * z2 + q.w * x2; R[8] = 1 - q.x * x2 - q.y * y2;
    const c = this.com0; this.cx = t.x + R[0] * c[0] + R[1] * c[1] + R[2] * c[2]; this.cy = t.y + R[3] * c[0] + R[4] * c[1] + R[5] * c[2]; this.cz = t.z + R[6] * c[0] + R[7] * c[1] + R[8] * c[2];
    S[0] = v.x; S[1] = v.y + (h ? this.g.world.gravity.y * h : 0); S[2] = v.z; S[3] = w.x; S[4] = w.y; S[5] = w.z; this.im = 1 / this.mass; this.gh = h ? this.g.world.gravity.y * h : 0;
  }
  /** Turn an angular push into spin: the body is much easier to roll than to pitch or yaw. */
  spin(x, y, z, o) { const R = this.R, I = this.I, a = (R[0] * x + R[3] * y + R[6] * z) / I[0], b = (R[1] * x + R[4] * y + R[7] * z) / I[1], c = (R[2] * x + R[5] * y + R[8] * z) / I[2]; o[0] = R[0] * a + R[1] * b + R[2] * c; o[1] = R[3] * a + R[4] * b + R[5] * c; o[2] = R[6] * a + R[7] * b + R[8] * c; }
  hit3(px, py, pz, jx, jy, jz) { const S = this.st, k = this.im, rx = px - this.cx, ry = py - this.cy, rz = pz - this.cz, o = Car.O4; S[0] += jx * k; S[1] += jy * k; S[2] += jz * k; this.spin(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx, o); S[3] += o[0]; S[4] += o[1]; S[5] += o[2]; }
  soft(px, py, pz, nx, ny, nz) { const rx = px - this.cx, ry = py - this.cy, rz = pz - this.cz, a = ry * nz - rz * ny, b = rz * nx - rx * nz, c = rx * ny - ry * nx, o = Car.O4; this.spin(a, b, c, o); return this.im + a * o[0] + b * o[1] + c * o[2]; }
  get yaw() { const q = this.body.rotation(); return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)); }
  get quat() { const q = this.body.rotation(); return new THREE.Quaternion(q.x, q.y, q.z, q.w); }
  local(p, o = V()) { const t = this.body.translation(); return o.copy(p).sub(_a.set(t.x, t.y, t.z)).applyQuaternion(_q.copy(this.body.rotation()).invert()); }
  /** How far a point is from the box around the whole machine (0 inside it). */
  offHull(p) { const l = this.local(p, _g), a = this.model.lo, b = this.model.hi; return Math.hypot(Math.max(a[0] - l.x, 0, l.x - b[0]), Math.max(a[1] - l.y, 0, l.y - b[1]), Math.max(a[2] - l.z, 0, l.z - b[2])); }
  world(p, o = V()) { return o.copy(p).applyQuaternion(_q.copy(this.body.rotation())).add(this.body.translation()); }
  /** A point of the finished car on the undamaged one. */
  rest(l, o = V()) { const d = Car.O; this.bend(l.x, l.y, l.z, d); this.bend(l.x - d[0], l.y - d[1], l.z - d[2], d); return o.set(l.x - d[0], l.y - d[1], l.z - d[2]); }

  /* ------ one step of the world ------ */
  begin(h) {
    this.load(h); const S = this.st, R = this.R, mine = this.auto || this.sys.driving === this; this.rows.length = 0; this.other = null; this.up = [R[1], R[4], R[7]]; this.fw = [R[2], R[5], R[8]]; this.v = S[0] * R[2] + S[1] * R[5] + S[2] * R[8]; if (!mine) { if (this.coast && Math.abs(this.v) < 0.6) this.coast = false; if (!this.coast) { this.thr = 0; this.brk = 0; this.hand = true; } this.steerTo = 0; } this.steer = near(this.steer, this.steerTo || 0, h * (this.truck ? 1.4 : 2.6)); this.springs(h); this.power(h); if (this.g.simTime - this.prop.born > 0.05) this.feel(h);
  }
  /** Springs, dampers and bump stops. Three rays per wheel stand in for the round of the tyre, so kerbs lift it smoothly. */
  springs(h) {
    const g = this.g, w3 = g.world, R = this.R, S = this.st, ray = this.sys.ray, [ux, uy, uz] = this.up; let on = 0; const pred = (c) => !(this.lightCols && this.lightCols.has(c.handle));
    for (const w of this.wheels) {
      w.on = false; w.N = 0; w.jx = w.jy = 0; if (w.off) continue; const H = w.hub, st = clamp(this.steer * w.steer, -0.75, 0.75), an = st + w.toe * 0.8, sn = Math.sin(an), cs = Math.cos(an); w.dir = st;
      const hx = R[0] * sn + R[2] * cs, hy = R[3] * sn + R[5] * cs, hz = R[6] * sn + R[8] * cs, up0 = w.B + 0.12, r = w.r * (w.flat ? 0.80 : 1), ox = this.tx + R[0] * H[0] + R[1] * H[1] + R[2] * H[2], oy = this.ty + R[3] * H[0] + R[4] * H[1] + R[5] * H[2], oz = this.tz + R[6] * H[0] + R[7] * H[1] + R[8] * H[2]; w.wx = ox; w.wy = oy; w.wz = oz; let u = -9, best = null; const max = up0 + r + w.D + 0.05;
      for (const f of [0, 0.62, -0.62]) {
        const d = f * r, o = ray.origin, q = ray.dir; o.x = ox + ux * up0 + hx * d; o.y = oy + uy * up0 + hy * d; o.z = oz + uz * up0 + hz * d; q.x = -ux; q.y = -uy; q.z = -uz; const hit = w3.castRayAndGetNormal(ray, max, true, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WORLD, undefined, this.body, this.lightCols ? pred : undefined); if (!hit) continue; const t = hit.timeOfImpact ?? hit.toi; if (t < 1e-3 && f) continue; const pen = Math.sqrt(r * r - d * d) - (t - up0); if (pen > u) { u = pen; best = hit; }
      }
      if (!best || u < -w.D) { w.u = near(w.u, -w.D, h * 2.2); w.du = 0; w.gr = null; w.om *= 1 - h * 0.4; continue; }
      const info = g.colliderInfo.get(best.collider.handle), op = info && info.type === 'prop' ? info.prop : null, du = clamp((u - w.u) / h, -3.2, 3.2); w.u = u; w.on = true; on++; const n = best.normal; w.nx = n.x; w.ny = n.y; w.nz = n.z; if (n.x * ux + n.y * uy + n.z * uz < 0.35) { w.nx = ux; w.ny = uy; w.nz = uz; } w.gr = op; w.gi = info || null;
      let F = w.share * G + w.k * u + w.c * du * (du > 0 ? 0.24 : 0.36) * (this.hurtT > 0 ? 2.3 : 1); if (u > w.B * 0.8) F += w.k * 9 * (u - w.B * 0.8) + (du > 0 ? w.c * du * 0.7 : 0); F = clamp(F, 0, w.share * G * 7); if (this.soaked) F *= 0.7; w.N = F; if (F > w.share * G * 4.6 && du > 2.4) this.jolt(w, du);
      this.hit3(ox - ux * r, oy - uy * r, oz - uz * r, ux * F * h, uy * F * h, uz * F * h); if (op) this.tread(w, op, F, h);
    }
    // anti-roll bars: axle by axle, the lower side lifts the higher one
    for (let i = 0; i < this.wheels.length; i += 2) { const a = this.wheels[i], b = this.wheels[i + 1]; if (!a.on && !b.on) continue; const j = clamp((a.u - b.u) * a.k * 0.45, -a.share * 5, a.share * 5) * h; if (a.on && b.on) { this.hit3(a.wx, a.wy, a.wz, ux * j, uy * j, uz * j); this.hit3(b.wx, b.wy, b.wz, -ux * j, -uy * j, -uz * j); } }
    this.onG = on; if (uy > 0.4) this.lastUp = this.g.simTime;
  }
  /** What the wheel stands on: small things burst, another car's roof gives way. */
  tread(w, p, F, h) {
    const at = _a.set(w.wx - this.up[0] * w.r, w.wy - this.up[1] * w.r, w.wz - this.up[2] * w.r); if (p.car && p.car !== this) { p.car.bear(at, F, h, this); return; } if (p.still || !p.body.isValid() || !p.body.isDynamic()) return; const m = p.body.mass(); w.tr = (w.tr || 0) + h; if (m < 260 && !p.carBit && w.tr > 0.10 && F > 1200) { w.tr = 0; this.g.destruction.queue.push({ prop: p, h: { point: V().copy(at), dir: V(0, -1, 0), energy: Math.min(1100, F * 0.07), tool: 'impact' } }); }
  }
  jolt(w, du) { this.sys.snd.play('thud' + (Math.random() * 3 | 0), _a.set(w.wx, w.wy, w.wz), Math.min(0.8, du * 0.16), 0.8); if (du > 3.1 && !this.truck && Math.random() < 0.1) { const o = [w.s * rand(-0.02, 0.01), rand(0.005, 0.02), rand(-0.02, 0.02)]; this.push(w.x, w.r0, w.z, ...o); } }
  /** Engine, gearbox and brakes: what each wheel is asked to do. */
  power(h) {
    const T = this.tune, v = this.v, av = Math.abs(v), alive = this.on && !this.dead, rev = this.gear < 0, gears = this.truck ? [0.12, 0.2, 0.32, 0.48, 0.70, 1.02] : [0.19, 0.35, 0.53, 0.75, 1.03], top = T.vmax * (rev ? 0.22 : gears[this.gear - 1] || 0.19), red = T.snd === 'd' ? 2600 : T.snd === 'v' ? 5600 : T.snd === 't' ? 5200 : 6300, idle = T.snd === 'd' ? 700 : 850; let ds = 0; for (const w of this.wheels) if (w.drive && !w.off) ds += Math.abs(w.om * w.r) / this.nd; const vs = Math.max(ds, 0);
    const r = clamp(vs / top, 0, 1.12), slip = alive ? this.thr * 0.34 * (1 - smooth(0, 0.35, r)) : 0, want = alive ? Math.max(idle, red * Math.max(r, slip) + idle * (1 - r) * 0.6) : 0; this.rpm += (want - this.rpm) * Math.min(1, h * (want > this.rpm ? 7 : 5)); this.shift = Math.max(0, (this.shift || 0) - h);
    if (alive && this.gear > 0 && !this.shift && !this.isLift) { const rv = av / top; if ((rv > 0.90 || (this.thr < 0.5 && rv > 0.62)) && this.gear < gears.length) { this.gear++; this.shift = this.truck ? 0.38 : 0.24; } else if (this.gear > 1 && v < T.vmax * gears[this.gear - 2] * (this.thr > 0.9 ? 0.72 : 0.48)) { this.gear--; this.shift = 0.16; } }
    const x = clamp(this.rpm / red, 0.1, 1.1), pw = T.kw * 1000 * (0.35 + this.hp / 100 * 0.65) * clamp(0.30 + 1.35 * x - 0.60 * x * x, 0, 1), F = alive && !this.shift && r < 1.08 ? this.thr * pw / Math.max(vs, top * 0.34, 1.6) * (rev ? -1 : 1) : 0, drag = v * av * (T.kw * 1000 / T.vmax ** 3) * 0.92 + (this.onG ? Math.sign(v) * Math.min(1, av) * this.mass * 0.09 : 0) + (alive && this.thr < 0.05 ? v * this.mass * 0.10 : 0);
    this.hit3(this.cx, this.cy, this.cz, -this.fw[0] * drag * h, -this.fw[1] * drag * h, -this.fw[2] * drag * h); this.engF = F; this.redline = red; for (const w of this.wheels) { w.drv = w.drive && !w.off ? F / this.nd * h : 0; w.brk = (this.brk * this.mass * 9.2 * (this.share[w.a] / 2) * (w.rear ? 0.85 : 1.15) + (this.hand && (w.rear || !this.on) ? this.mass * 9 / this.wheels.length : 0)) * h; w.jx = w.jy = 0; }
  }
  /** Which solid things are close enough to touch the bodywork, and where each feeler meets them. */
  feel(h) {
    const g = this.g, S = this.S, st = this.st, R = this.R, W = g.world, sp = Math.hypot(st[0], st[1], st[2]) + Math.hypot(st[3], st[4], st[5]) * 0.8, y0 = S.sole * 0.62, hx = S.W / 2 + 0.10 + sp * h, hy = (S.H - y0) / 2 + 0.05 + sp * h * 0.5, hz = S.L / 2 + 0.10 + sp * h, cy = (S.H + y0) / 2 + 0.05 + (sp * h * 0.5), cz = S.mid, q = this.body.rotation();
    this.box ||= new g.RAPIER.Cuboid(1, 1, 1); this.box.halfExtents = { x: hx, y: hy, z: hz }; const hot = this.hot, nb = this.nearBy, hc = this.hotC; hot.clear(); hc.length = 0; for (const [k, v] of nb) if (v.t < g.simTime - 0.3 || !k.body.isValid()) nb.delete(k); this.lightCols = null; let any = false;
    W.intersectionsWithShape({ x: this.tx + R[1] * cy + R[2] * cz, y: this.ty + R[4] * cy + R[5] * cz, z: this.tz + R[7] * cy + R[8] * cz }, q, this.box, (c) => {
      const i = g.colliderInfo.get(c.handle); if (!i || i.type === 'static') { hot.add(c.handle); hc.push(c); any = true; return true; } if (i.type !== 'prop') return true; const p = i.prop; if (i.flap) { (this.lightCols ||= new Set()).add(c.handle); if (p !== this.prop) (p.car.flapBy ||= new Set()).add(this); return true; } if (this.away(p)) return true; if (p.still || p.car || p.veh || p.machine) { hot.add(c.handle); hc.push(c); any = true; if (p.car) p.car.near2 = this; return true; }
      let e = nb.get(p); if (!e) nb.set(p, e = { hard: false }); e.t = g.simTime; const B = c.parent(); e.hard = !p.carBit && B && (!B.isDynamic() || B.mass() > Math.min(260, 80 + this.mass * 0.03)); if (e.hard) { hot.add(c.handle); hc.push(c); any = true; } else (this.lightCols ||= new Set()).add(c.handle); return true;
    }, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WORLD, undefined, this.body); if (!any) return;
    const ray = this.sys.ray, o = ray.origin, d = ray.dir, A = this.anc, C = this.cur, pred = (c) => hot.has(c.handle), step = this.sys.coarse && sp < 3 ? 1 : 1;
    for (let s = 0; s < S.n; s += step) {
      const i = s * 3; let ax = A[i], ay = A[i + 1], az = A[i + 2], bx = C[i], by = C[i + 1], bz = C[i + 2]; const wx = R[0] * bx + R[1] * by + R[2] * bz + this.tx, wy = R[3] * bx + R[4] * by + R[5] * bz + this.ty, wz = R[6] * bx + R[7] * by + R[8] * bz + this.tz; o.x = R[0] * ax + R[1] * ay + R[2] * az + this.tx; o.y = R[3] * ax + R[4] * ay + R[5] * az + this.ty; o.z = R[6] * ax + R[7] * ay + R[8] * az + this.tz;
      let dx = wx - o.x, dy = wy - o.y, dz = wz - o.z, L = Math.hypot(dx, dy, dz); if (!(L > 1e-4)) { const P = S.pts, ex = P[i] - ax, ey = P[i + 1] - ay, ez = P[i + 2] - az; dx = R[0] * ex + R[1] * ey + R[2] * ez; dy = R[3] * ex + R[4] * ey + R[5] * ez; dz = R[6] * ex + R[7] * ey + R[8] * ez; const l = Math.hypot(dx, dy, dz); if (!(l > 1e-4)) continue; dx /= l; dy /= l; dz /= l; L = 1e-4; } else { dx /= L; dy /= L; dz /= L; } // crushed right down to the core: feel the way it once pointed
      d.x = dx; d.y = dy; d.z = dz; const rx = wx - this.cx, ry = wy - this.cy, rz = wz - this.cz, ve = (st[0] + st[4] * rz - st[5] * ry) * dx + (st[1] + st[5] * rx - st[3] * rz) * dy + (st[2] + st[3] * ry - st[4] * rx) * dz, ahead = Math.max(0.015, ve * h * 1.2);
      let hit = null, hcol = null, t = L + ahead; if (hc.length <= 6) { for (const c of hc) { const q = c.castRayAndGetNormal(ray, t, true); if (q) { const e = q.timeOfImpact ?? q.toi; if (e <= t) { t = e; hit = q; hcol = c; } } } } else { hit = W.castRayAndGetNormal(ray, t, true, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WORLD, undefined, this.body, pred); if (hit) { t = hit.timeOfImpact ?? hit.toi; hcol = hit.collider; } } if (!hit) continue; const info = g.colliderInfo.get(hcol.handle); let nx = hit.normal.x, ny = hit.normal.y, nz = hit.normal.z; const deep = t < 1e-3; if (deep || nx * dx + ny * dy + nz * dz > -0.12) { nx = -dx; ny = -dy; nz = -dz; }
      this.rows.push(this.sys.row(this, s, info && info.type === 'prop' ? info.prop : null, hcol, o.x + dx * t, o.y + dy * t, o.z + dz * t, nx, ny, nz, dx, dy, dz, L - t, L, h));
    }
  }
  /** Things this car must pass through: whatever carries it, and parts that just came off it. */
  away(p) { return (this.prop.heldBy && p.veh === this.prop.heldBy) || (p.pass === this.prop && this.g.simTime < p.passT); }
  capAt(s, pen = 0) { const S = this.S, i = s * 3, d = Math.hypot(this.cur[i] - S.pts[i], this.cur[i + 1] - S.pts[i + 1], this.cur[i + 2] - S.pts[i + 2]), k = d / (S.face[s] < 2 ? S.L * 0.2 : S.face[s] < 4 ? S.W * 0.3 : 0.6); return this.press0 * S.area[s] * SOFT[S.face[s]] * (1 + 2.2 * k * k); }
  tyres(h, first) {
    const S = this.st; for (const w of this.wheels) {
      if (!w.on || w.off) continue; const an = w.dir + w.toe, R = this.R, sn = Math.sin(an), cs = Math.cos(an); let fx = R[0] * sn + R[2] * cs, fy = R[3] * sn + R[5] * cs, fz = R[6] * sn + R[8] * cs; const nx = w.nx, ny = w.ny, nz = w.nz, dn = fx * nx + fy * ny + fz * nz; fx -= nx * dn; fy -= ny * dn; fz -= nz * dn; const fl = 1 / (Math.hypot(fx, fy, fz) || 1); fx *= fl; fy *= fl; fz *= fl; const sx = ny * fz - nz * fy, sy = nz * fx - nx * fz, sz = nx * fy - ny * fx;
      const r = w.r, px = w.wx - this.up[0] * r, py = w.wy - this.up[1] * r, pz = w.wz - this.up[2] * r, rx = px - this.cx, ry = py - this.cy, rz = pz - this.cz, vx = S[0] + S[4] * rz - S[5] * ry, vy = S[1] + S[5] * rx - S[3] * rz, vz = S[2] + S[3] * ry - S[4] * rx, vl = vx * fx + vy * fy + vz * fz, vs = vx * sx + vy * sy + vz * sz;
      const mu = (w.flat ? 0.55 : this.truck ? 0.86 : 1.02) * (this.slick || 1), cap = mu * w.N * h; if (first) { w.kl = 1 / this.soft(px, py, pz, fx, fy, fz); w.ks = 1 / this.soft(px, py, pz, sx, sy, sz); w.lock = w.brk > cap * 0.98 && Math.abs(vl) > 1.5; w.vl = vl; w.vs = vs; }
      // along the wheel: the engine pushes, the brakes hold
      let jl; if (w.brk > 0 && Math.abs(w.drv) < 1e-6) { const t = clamp(w.jx - vl * w.kl * 0.5, -w.brk, w.brk); jl = clamp(t, -cap, cap) - w.jx; } else jl = clamp(clamp(w.drv - clamp(vl * w.kl, -w.brk, w.brk), -cap, cap), -cap, cap) - w.jx; w.jx += jl;
      // across it: grip builds up with the slip angle, then lets go
      const al = Math.abs(vs) / (Math.abs(vl) + 0.6), lim = Math.sqrt(Math.max(0, cap * cap - w.jx * w.jx * 0.9)) * (Math.abs(vl) > 2 ? Math.min(1, 0.12 + al / (w.rear ? 0.085 : 0.115)) : 1) * (w.lock && w.rear && this.hand ? 0.55 : 1) * (al > 0.5 ? 0.82 : 1) * (w.rear ? 1.06 : 1), t = clamp(w.jy - vs * w.ks * 0.55, -lim, lim), js = t - w.jy; w.jy = t;
      if (jl || js) this.hit3(px, py, pz, fx * jl + sx * js, fy * jl + sy * js, fz * jl + sz * js); w.over = Math.abs(w.drv) > cap ? Math.abs(w.drv) / Math.max(1, cap) - 1 : 0; w.al = al; w.sx = sx; w.sz = sz;
    }
  }
  finish(h) {
    const S = this.st, b = this.body, sp = Math.hypot(S[0], S[1], S[2]), an = Math.hypot(S[3], S[4], S[5]), mine = this.auto || this.sys.driving === this; for (const w of this.wheels) { if (w.off) continue; const roll = w.on ? w.vl / w.r : w.om + (w.drv ? Math.sign(w.drv) * 18 * h : 0); if (w.lock) w.om = near(w.om, 0, 90 * h); else if (w.on && w.over > 0.03 && this.on) w.om = near(w.om, (w.vl + Math.sign(w.drv) * Math.min(9, 2 + w.over * 6)) / w.r, 60 * h); else w.om = near(w.om, roll, 140 * h); w.roll += w.om * h; w.slip = w.on ? Math.max(w.lock ? Math.abs(w.vl) : 0, Math.abs(w.om * w.r - w.vl) * (w.over > 0 ? 1 : 0), Math.abs(w.vl) > 2.5 && w.al > 0.13 ? Math.abs(w.vs) * 1.4 : 0) : 0; }
    // bent metal soaks up what is left of a knock: the body rubs and creaks to a stop, it does not rock like a spring
    { let n = 0, load = 0; for (const r of this.rows) if (r.jn > 0) { n++; load += r.jn; } const press = load / (this.mass * G * h); if (this.crush > 0.6 || (press > 1.6 && sp > 1)) this.hurtT = 3.2; else this.hurtT = Math.max(0, (this.hurtT || 0) - h); const idle = !mine || (this.thr < 0.05 && !this.brk), on = clamp(press, 0, 1) * (n ? 1 : 0);
      if (idle && !this.prop.heldBy && !this.prop.held && (on > 0.05 || this.hurtT > 0)) { const k = 1 - smooth(1.2, 4.5, sp + an * 0.7), q = Math.max(on, this.hurtT > 0 && this.onG ? 0.6 : 0), t = Math.exp(-h * 13 * k * q), l = Math.exp(-h * 5.5 * k * q); S[3] *= t; S[4] *= t; S[5] *= t; S[0] *= l; S[2] *= l; if (S[1] > 0) S[1] *= t; } }
    this.acc.set((S[0] - this.lv.x) / h, (S[1] - this.gh - this.lv.y) / h, (S[2] - this.lv.z) / h); this.lv.set(S[0], S[1], S[2]); const slow = sp < 0.09 && an < 0.09 && !(mine && (this.thr || this.brk || Math.abs((this.steerTo || 0) - this.steer) > 0.01)) && !this.prop.heldBy && !this.prop.held && !this.near2busy; this.quiet = slow ? this.quiet + h : 0;
    // a heap that only trembles is a heap at rest: after a while the trembling is damped away and it goes to sleep
    const free = !mine && !this.prop.heldBy && !this.prop.held; this.sinceHit = sp > 2.5 || an > 2.6 || !free || this.crush > 2 ? 0 : (this.sinceHit || 0) + h; this.jam = sp < 1.25 && an < 1.25 && free ? (this.jam || 0) + h : 0; if (this.jam > 2.5 && this.crush > 0.3) { const k = this.jam > 4 ? 0.3 : 0.55; for (let i = 0; i < 6; i++) S[i] *= k; } const spent = this.sinceHit > 2, lim = spent ? 1.25 : 0.45, wait = spent ? 0.35 : 1;
    this.calm = sp < lim && an < lim && free && !(this.crush > 2) ? (this.calm || 0) + h : 0; if (this.calm > 1.6 * wait && this.quiet < 0.3) { for (let i = 0; i < 6; i++) S[i] *= 0.55; if (this.calm > 3 * wait) this.quiet = Math.max(this.quiet, 0.31); if (this.calm > 5 * wait) this.quiet = 1; }
    if (this.quiet > 0.7 && !mine) { b.setLinvel({ x: 0, y: 0, z: 0 }, false); b.setAngvel({ x: 0, y: 0, z: 0 }, false); b.sleep(); this.bed = this.rows.length; return; } if (this.quiet > 0.3) { S[0] *= 0.6; S[1] *= 0.6; S[2] *= 0.6; S[3] *= 0.6; S[4] *= 0.6; S[5] *= 0.6; }
    b.setLinvel({ x: S[0], y: S[1], z: S[2] }, true); b.setAngvel({ x: S[3], y: S[4], z: S[5] }, true);
  }
  /** After the world has moved: whatever still sticks into the bodywork folds it. */
  yield(h) {
    if (this.slab) { if (this.g.simTime < this.flatT) { const b = this.slab; this.body.setTranslation(b.t, true); this.body.setRotation(b.q, true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); this.hullT += h; if (this.dirty && this.hullT > 0.12) this.rebuild(); return; } this.slab = null; this.rebuild(); }
    if (!this.rows.length || !this.body.isValid()) { this.crush = (this.crush || 0) * 0.8; return; } this.load(0); const g = this.g, R = this.R, ray = this.sys.ray, o = ray.origin, d = ray.dir, A = this.anc, C = this.cur, before = this.folded, O = Car.O5; let far = 0, n = 0; const hot = this.hot, pred = (c) => hot.has(c.handle), at = this.lastHit ||= V();
    for (const r of this.rows) {
      const i = r.s * 3; if (r.pen < -0.25) continue; const wx = R[0] * C[i] + R[1] * C[i + 1] + R[2] * C[i + 2] + this.tx, wy = R[3] * C[i] + R[4] * C[i + 1] + R[5] * C[i + 2] + this.ty, wz = R[6] * C[i] + R[7] * C[i + 1] + R[8] * C[i + 2] + this.tz; o.x = R[0] * A[i] + R[1] * A[i + 1] + R[2] * A[i + 2] + this.tx; o.y = R[3] * A[i] + R[4] * A[i + 1] + R[5] * A[i + 2] + this.ty; o.z = R[6] * A[i] + R[7] * A[i + 1] + R[8] * A[i + 2] + this.tz;
      let dx = wx - o.x, dy = wy - o.y, dz = wz - o.z; const L = Math.hypot(dx, dy, dz); if (L < 0.02) continue; dx /= L; dy /= L; dz /= L; d.x = dx; d.y = dy; d.z = dz; let toi = -1; if (this.hotC.length <= 6) { for (const c of this.hotC) { if (!c.isValid()) continue; const e = c.castRay(ray, L, true); if (e >= 0 && (toi < 0 || e < toi)) toi = e; } } else { const q = g.world.castRay(ray, L, true, g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WORLD, undefined, this.body, pred); if (q) toi = q.timeOfImpact ?? q.toi; } if (toi < 0) continue; const pen = L - toi, full = r.jn >= r.cap * 0.97; if (pen < (full ? 0.012 : 0.05)) continue; let m = Math.min(pen - 0.008, 0.45); const c2 = r.op && r.op.car;
      if (c2 && c2.body.isValid()) { const p2 = this.press0 ** 2, k = p2 / (p2 + c2.press0 ** 2), u = this.body.linvel(), q = c2.body.linvel(), sp = Math.hypot(u.x - q.x, u.y - q.y, u.z - q.z); if (!full) m *= clamp((sp - 0.4) / 1.8, 0, 1); /* leaning on each other bends nothing; the weaker body gives first */ c2.dentFrom(o.x + dx * (L - pen), o.y + dy * (L - pen), o.z + dz * (L - pen), dx, dy, dz, m * k, 0.34); m *= 1 - k; }
      O[0] = -(R[0] * dx + R[3] * dy + R[6] * dz) * m; O[1] = -(R[1] * dx + R[4] * dy + R[7] * dz) * m; O[2] = -(R[2] * dx + R[5] * dy + R[8] * dz) * m; this.push(this.S.pts[i], this.S.pts[i + 1], this.S.pts[i + 2], O[0], O[1], O[2]); if (m > far) { far = m; at.set(wx, wy, wz); } n++;
    }
    const did = this.folded - before; this.crush = Math.max((this.crush || 0) * 0.86, did / Math.max(h, 1e-3)); if (did > 0) { this.relax(); this.follow(); this.bent(at, far, did, h); } this.hullT += h; if (this.dirty && this.hullT > (far > 0.03 ? 0.03 : 0.12)) this.rebuild();
  }
  /** Something hard came in at a point (another car, a claw, a hammer): the skin near it goes along. */
  dentFrom(wx, wy, wz, dx, dy, dz, m, r) {
    if (m < 5e-4) return; const R = this.R || (this.load(0), this.R), t = this.body.translation(), ax = wx - t.x, ay = wy - t.y, az = wz - t.z, x = R[0] * ax + R[3] * ay + R[6] * az, y = R[1] * ax + R[4] * ay + R[7] * az, z = R[2] * ax + R[5] * ay + R[8] * az, ex = R[0] * dx + R[3] * dy + R[6] * dz, ey = R[1] * dx + R[4] * dy + R[7] * dz, ez = R[2] * dx + R[5] * dy + R[8] * dz, C = this.cur; let b = -1, bd = 1e9; for (let i = 0; i < C.length; i += 3) { const e = (C[i] - x) ** 2 + (C[i + 1] - y) ** 2 + (C[i + 2] - z) ** 2; if (e < bd) { bd = e; b = i; } }
    if (b < 0) return; const P = this.S.pts; this.push(P[b], P[b + 1], P[b + 2], ex * m, ey * m, ez * m); this.hurtT = 1; this.touched = true;
  }
  /** Consequences of fresh folding: noise, dust, glass, lights, doors and parts. */
  bent(at, far, did, h) {
    const g = this.g, snd = this.sys.snd, sp = did / Math.max(h, 1e-3); this.jolted = Math.max(this.jolted || 0, far); this.wobble(at, far); if (far > 0.02 && g.simTime > (this.thudT || 0)) { const k = clamp(far * 7 + sp * 0.004, 0.15, 1); this.thudT = g.simTime + (k > 0.6 ? 0.42 : 0.16); if (k > 0.62) snd.play('crash' + (Math.random() * 2 | 0), at, k, rand(0.85, 1.05) * (this.truck ? 0.82 : 1)); snd.play((k > 0.4 ? 'thud' : 'dent') + (Math.random() * 3 | 0), at, 0.4 + k * 0.6, rand(0.82, 1.1) * (this.truck ? 0.8 : 1)); if (far > 0.05) { g.destruction.sparks(at, UP, Math.min(16, 4 + far * 60)); this.debris(at, Math.min(14, 2 + far * 40)); } if (this.sys.driving === this && g.shake) g.shake(Math.min(1, far * 4)); }
    this.checkT = 0;
  }
  debris(at, n) { const X = this.g.destruction, l = this.local(at, V()); void l; X.bits.burst('scrap', Math.ceil(n * 0.6), at, V(0, 1.6, 0), 2.4, 0.022, '#17181a', 0.2); X.bits.burst('scrap', Math.ceil(n * 0.4), at, V(0, 1.8, 0), 2.6, 0.016, this.model.h.paint, 0.2); }
  /** The whole body rings for a moment after a blow. */
  wobble(at, far) {
    if (!this.E) { this.E = new Float32Array(this.nn * 3); this.EV = new Float32Array(this.nn * 3); } const l = this.local(at, V()), [a, b] = this.dim, lo = this.model.lo, k = Math.min(2.4, 0.5 + far * 14), s = this.shake0 ||= V(); s.set(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).multiplyScalar(k);
    for (let i = 0; i < this.nn; i++) { const x = lo[0] + (i % a) * this.cell[0] - l.x, y = lo[1] + (Math.floor(i / a) % b) * this.cell[1] - l.y, z = lo[2] + Math.floor(i / a / b) * this.cell[2] - l.z, f = (1 - this.pin[i] * 0) * Math.exp(-(x * x + y * y + z * z) * 0.7) * (this.pin[i] < 1 ? 0.3 : 1), q = i * 3; this.EV[q] += s.x * f; this.EV[q + 1] += s.y * f; this.EV[q + 2] += s.z * f; } this.ring = 1;
  }
  /** Weight standing on the bodywork (a wheel, a track, a claw at rest). F in newtons. */
  bear(at, F, h, by) {
    const b = this.body; if (!b.isValid()) return; const still = by && (by.calm > 0.6 || by.quiet > 0.1) && this.calm !== 0; if (!still) { if (b.isSleeping()) b.wakeUp(); this.quiet = 0; } else if (b.isSleeping()) return; const y = this.press0 * 0.16 * SOFT[4]; if (by) b.applyImpulseAtPoint({ x: 0, y: -Math.min(F, this.mass * 60) * h, z: 0 }, at, true); if (F > y * 0.4) { this.dentFrom(at.x, at.y, at.z, 0, -1, 0, clamp(F / y, 0.4, by && by.truck ? 8 : 4) * 0.55 * h, by && by.truck ? 0.55 : 0.4); this.crush = Math.max(this.crush || 0, 1.5); this.lastHit = V().copy(at); }
  }
  /** A tool's flat face at a point, pushing along d: every bit of skin that is past the face, within r of its middle, goes back to it. */
  indent(at, d, r, most = 0.16, thick = 0.9) {
    const l = this.local(at, V()), e = _b.copy(d).normalize().applyQuaternion(_q.copy(this.body.rotation()).invert()).clone(), C = this.cur, S = this.S; let n = 0, deep = 0, sum = 0; this.gather(0);
    const far = this.floorOf(e); for (let i = 0; i < C.length; i += 3) { const x = C[i] - l.x, y = C[i + 1] - l.y, z = C[i + 2] - l.z, t = x * e.x + y * e.y + z * e.z; if (t > -0.004 || t < -thick) continue; if (Math.hypot(x - e.x * t, y - e.y * t, z - e.z * t) > r) continue; const f = FACE[S.face[i / 3]]; if (f[0] * e.x + f[1] * e.y + f[2] * e.z > -0.3) continue; const m = Math.min(-t, most, far - (C[i] * e.x + C[i + 1] * e.y + C[i + 2] * e.z)); if (m < 0.004) continue; this.gather(1, S.pts[i], S.pts[i + 1], S.pts[i + 2], m); n++; sum += m * S.area[i / 3]; deep = Math.max(deep, m); }
    if (!n) return 0; this.gather(2, e.x, e.y, e.z); this.relax(4); this.follow(); this.bent(V().copy(at), deep, sum * 2, 1 / 60); this.crush = Math.max(this.crush || 0, 3 + deep * 40); if (this.hullT > 0.03) this.rebuild(); this.wakeUp(); return deep;
  }
  /** How far along a direction the metal can go before it is a pancake: a fifth of the thickness is left. */
  floorOf(e) { const lo = this.model.lo, hi = this.model.hi; let a = 0, b = 0; for (let k = 0; k < 3; k++) { const c = e.getComponent(k); a += Math.min(c * lo[k], c * hi[k]); b += Math.max(c * lo[k], c * hi[k]); } return b - (b - a) * 0.2; }
  /** One tool pushes many points of the skin at once: each corner of the cage takes the largest push it is asked for, not their sum. */
  gather(what, x, y, z, m) {
    const A = this.shove ||= new Float32Array(this.nn), lo = this.model.lo, [a, b, c] = this.dim; if (!what) { A.fill(0); return; }
    if (what === 2) { for (let q = 0; q < this.nn; q++) { const v = A[q]; if (!(v > 1e-4)) continue; const o = q * 3, r = v * 0.22; this.P[o] += x * v + this.jit[o] * r; this.P[o + 1] += y * v + this.jit[o + 1] * r; this.P[o + 2] += z * v + this.jit[o + 2] * r; this.D[q] = Math.min(1, this.D[q] + v * 1.7); this.held[q] = 1; this.folded += v; } this.dirty = true; return; }
    const u = clamp((x - lo[0]) / this.cell[0], 0, a - 1), v = clamp((y - lo[1]) / this.cell[1], 0, b - 1), w = clamp((z - lo[2]) / this.cell[2], 0, c - 1), i = Math.min(u | 0, a - 2), j = Math.min(v | 0, b - 2), k = Math.min(w | 0, c - 2), fu = u - i, fv = v - j, fw = w - k;
    for (let e = 0; e < 8; e++) { const t = (e & 1 ? fu : 1 - fu) * (e & 2 ? fv : 1 - fv) * (e & 4 ? fw : 1 - fw), q = i + (e & 1) + a * (j + (e >> 1 & 1) + b * (k + (e >> 2))); A[q] = Math.max(A[q], m * Math.min(1, t * 2.4)); }
  }
  /** Steel jaws, plates and blasts: fold everything within r of a point along d by up to m metres. */
  press(at, d, m, r) {
    const l = this.local(at, V()), e = _b.copy(d).normalize().applyQuaternion(_q.copy(this.body.rotation()).invert()).clone(), S = this.S, C = this.cur, far = this.floorOf(e); let n = 0; this.gather(0); for (let i = 0; i < C.length; i += 3) { const x = Math.hypot(C[i] - l.x, C[i + 1] - l.y, C[i + 2] - l.z); if (x > r) continue; const f = FACE[S.face[i / 3]], k = f[0] * e.x + f[1] * e.y + f[2] * e.z; if (k > 0.35) continue; const q = Math.min(m * (1 - (x / r) ** 2) * (k < -0.3 ? 1 : 0.55), far - (C[i] * e.x + C[i + 1] * e.y + C[i + 2] * e.z)); if (q < 0.003) continue; this.gather(1, S.pts[i], S.pts[i + 1], S.pts[i + 2], q); n++; }
    if (n) { this.gather(2, e.x, e.y, e.z); this.relax(4); this.follow(); this.bent(V().copy(at), m, n * m, 1 / 60); if (this.hullT > 0.02) this.rebuild(); this.wakeUp(); } return n;
  }
  /** Metal does not leave the car: every corner of the cage stays inside the old outline and a little room to bulge. */
  bound() {
    const lo = this.model.lo, hi = this.model.hi, [a, b] = this.dim, P = this.P, L = this.cell, out = [0.42, 0.22, 0.45]; for (let q = 0, o = 0; q < this.nn; q++, o += 3) { const g = [q % a, Math.floor(q / a) % b, Math.floor(q / a / b)]; for (let k = 0; k < 3; k++) { const x = lo[k] + g[k] * L[k], v = P[o + k]; P[o + k] = Number.isFinite(v) ? clamp(v, lo[k] - out[k] - x, hi[k] + out[k] - x) : 0; } }
  }
  wakeUp() { this.feet = null; if (this.body.isValid() && this.body.isSleeping()) this.body.wakeUp(); this.quiet = 0; }
}
Object.assign(Car, { T: new Float64Array(8), O: [0, 0, 0], O2: [0, 0, 0], O3: [0, 0, 0], O4: [0, 0, 0], O5: [0, 0, 0] });
export { FACE, HOLD, TITLES, V, near, wrap, smooth, WORLD, UP };
void HOOK; void _c; void _m; void _n; void MAP;
