// cityfolk.js - the people of the city. Everybody has a walk that comes back to where it began, worked out from a number and the
// clock of the city alone, so all players see the same person in the same place without a word being sent. Whoever is shot at, run
// over, blown up or walked up to turns into a real person with a body, and the drawn one is gone for a while.
import * as THREE from 'three';
import { clamp, rand } from './map.js';
import { V, UP } from './scene.js';
import { Crowd, SIZES } from './crowd.js';
import { crowdLook } from './outfits.js';
import { loadNPCLow } from './npcparts.js';
import { playVoice } from './characters.js';
import { WEAPONS } from './weapons.js';
import { NX, NZ, blockX, blockZ, toWorld, yOf, hOf, rng, BASE } from './cityplan.js';
import { ROUND, hasLights, HX, HZ } from './citystreets.js';
import { fitOf } from './cityfurn.js';

const _m = new THREE.Matrix4(), _p = V(), _q = new THREE.Quaternion(), _s = V(1, 1, 1), _f = V(), frac = (x) => x - Math.floor(x), pick = (L, r = Math.random()) => L[Math.floor(r * L.length)], turn = (a, b, d) => { const e = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + clamp(e, -d, d); }, hash = (a, b) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453), r2 = (v) => Math.round(v * 100) / 100, num = (v, a = -1e6, b = 1e6, d = 0) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d);
const CIV = ['casual', 'hoodie', 'ct_commuter', 'student', 'cu_commuterf', 'business', 'flannel', 'grandma', 'officeworker', 'ct_headphones', 'jogger', 'sundress', 'grandpa', 'ct_college', 'sweater', 'tourist', 'skater', 'punk', 'biker', 'executive'], SOLO = [2, 7, 15, 21, 26, 29];
const WORK = ['police', 'firefighter', 'nurse', 'doctor', 'chef', 'waiter', 'barista', 'receptionist', 'janitor', 'manager', 'intern', 'prisoner', 'programmer'];
const JOB = { cop: ['police'], fire: ['firefighter'], doctor: ['doctor'], nurse: ['nurse'], pupil: ['student', 'ct_college', 'casual', 'hoodie'] }, SHOP = { cafe: ['barista', 'waiter'], diner: ['chef', 'waiter'], pizza: ['chef', 'waiter'], bar: ['waiter', 'barista'], icecream: ['barista'], canteen: ['chef'], lobby: ['receptionist'], frontdesk: ['police'], cell: ['prisoner'], cellhall: ['police'], desks: ['officeworker', 'programmer', 'intern', 'business'], boss: ['business', 'executive', 'manager'], meet: ['business', 'officeworker', 'manager'], gear: ['firefighter'], dorm: ['firefighter'], mess: ['firefighter'] };
const TOPS = ['#8d2f2a', '#2f5380', '#d9d5ca', '#2c2f36', '#3c6a48', '#b98a35', '#5e4378', '#9c5a34', '#4f7690', '#7b8087'], LEGS = ['#2b3a55', '#23252b', '#4e5358', '#6d6250'], HEX = (c) => parseInt(c.slice(1), 16), PLAIN = new Set(['casual', 'hoodie', 'ct_commuter', 'cu_commuterf', 'grandpa', 'student', 'ct_college', 'ct_headphones', 'sweater', 'random_man', 'random_woman']);
const HOME = 1e5, BACK = 300;

export class CityFolk {
  constructor(city) { this.city = city; this.g = city.g; this.phone = !!this.g.isMobile; this.root = new THREE.Group(); this.root.name = 'citizens'; this.g.map.land.add(this.root); this.W = []; this.homes = new Map(); this.by = new Map(); this.away = new Map(); this.real = new Set(); this.fr = 0; this.K = null; this.drawn = []; }
  /** How many of all the people are out: the setting for crowds. */
  get k() { const s = SIZES[this.g.settings.crowd]; return s ? s[1] : 0.55; }
  /** Whoever decides what happens: this player alone, or the one everybody is a guest of. */
  get lead() { const N = this.g.net; return !N.on || N.host; }
  async ready(step) {
    this.graph(); if (!(await loadNPCLow())) return; const K = new Crowd(this.g), ph = this.phone; K.looks = { all: [] }; K.all = ph ? 150 : 260; this.of = new Map(); const list = [...CIV.slice(0, ph ? 9 : 20).map((i) => [i, 3]), ...SOLO.slice(0, ph ? 3 : 6).map((s) => [s % 2 ? 'random_man' : 'random_woman', s]), ...WORK.map((i) => [i, 3])]; for (const [id, seed] of list) { const l = crowdLook(id, seed, true); if (l) { l.i = K.looks.all.length; K.looks.all.push(l); if (!this.of.has(id)) this.of.set(id, l.i); if (!WORK.includes(id)) this.civ = K.looks.all.length; } if (K.looks.all.length % 3 === 0) await new Promise((r) => setTimeout(r)); }
    if (!this.civ) return; K.kit(); for (const l of K.looks.all) this.root.add(l.troop.mesh); this.root.add(K.far.mesh, K.faces.mesh); this.root.traverse((o) => { o.castShadow = false; }); this.K = K; if (step) await step(0.87, 'Waking the city'); const n = ph ? 90 : 170; for (let i = 0; i < n; i++) { this.route(i); if (i % 30 === 29) await new Promise((r) => setTimeout(r)); } this.places(); for (const s of this.W) this.by.set(s.id, s);
  }
  gone() { this.root.removeFromParent(); this.K = null; this.W = []; this.homes.clear(); this.by.clear(); this.real.clear(); this.away.clear(); }
  person(id, look, r) { const l = this.K.looks.all[look]; return { id, look, r, v: 0, yaw: 0, yawT: 0, P: new Float32Array(16), drop: 0.014, ph: r, pose: 'stand', idle: 'stand', mix: 0, case: false, sat: false, side: r < 0.5 ? 1 : -1, x: 0, y: BASE, z: 0, cur: 0, dye: PLAIN.has(l.id) ? [HEX(TOPS[Math.floor(frac(r * 91.3) * TOPS.length)]), r < 0.6 ? HEX(LEGS[Math.floor(frac(r * 53.1) * LEGS.length)]) : -1] : null }; }

  /* ------------------------------------------- where one can walk ------------------------------------------- */
  /** Corners of the pavements round every block and along the water, joined by pavements and crossings. */
  graph() {
    const N = this.N = [], at = new Map(), add = (k, f) => { at.set(k, N.length); N.push({ f, to: [] }); }, join = (a, b, x = null) => { const i = at.get(a), j = at.get(b); if (i === undefined || j === undefined) return; N[i].to.push([j, x]); N[j].to.push([i, x]); }, RX = HX - 2.4, RZ = HZ - 2.4;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(`${i},${j},${sx},${sz}`, (o) => [blockX(i) + sx * (RX + o), blockZ(j) + sz * (RZ + o)]);
    for (const s of [-1, 1]) { for (let j = 0; j < NZ; j++) for (const sz of [-1, 1]) add(`X${s},${j},${sz}`, (o) => [s * (210 + o), blockZ(j) + sz * (RZ + o)]); for (let i = 0; i < NX; i++) for (const sx of [-1, 1]) add(`Z${s},${i},${sx}`, (o) => [blockX(i) + sx * (RX + o), s * (142 + o)]); }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) for (const s of [-1, 1]) { join(`${i},${j},${s},-1`, `${i},${j},${s},1`); join(`${i},${j},-1,${s}`, `${i},${j},1,${s}`); const J = s > 0 ? j + 1 : j, I = s > 0 ? i + 1 : i; if (i < NX - 1) join(`${i},${j},1,${s}`, `${i + 1},${j},-1,${s}`, [i + 1, J, 'z']); if (j < NZ - 1) join(`${i},${j},${s},1`, `${i},${j + 1},${s},-1`, [I, j + 1, 'x']); }
    for (const s of [-1, 1]) { for (let j = 0; j < NZ; j++) for (const sz of [-1, 1]) join(`${s < 0 ? 0 : NX - 1},${j},${s},${sz}`, `X${s},${j},${sz}`, [s < 0 ? 0 : NX, sz > 0 ? j + 1 : j, 'z']); for (let i = 0; i < NX; i++) for (const sx of [-1, 1]) join(`${i},${s < 0 ? 0 : NZ - 1},${sx},${s}`, `Z${s},${i},${sx}`, [sx > 0 ? i + 1 : i, s < 0 ? 0 : NZ, 'x']); for (let j = 0; j < NZ; j++) { join(`X${s},${j},-1`, `X${s},${j},1`); if (j < NZ - 1) join(`X${s},${j},1`, `X${s},${j + 1},-1`); } for (let i = 0; i < NX; i++) { join(`Z${s},${i},-1`, `Z${s},${i},1`); if (i < NX - 1) join(`Z${s},${i},1`, `Z${s},${i + 1},-1`); } for (const e of [-1, 1]) join(`X${s},${e < 0 ? 0 : NZ - 1},${e}`, `Z${e},${s < 0 ? 0 : NX - 1},${s}`); }
  }
  /** The way back to where a walk began. */
  home(a, b) { const N = this.N, from = new Map([[a, -1]]), Q = [a]; for (let q = 0; q < Q.length; q++) { const i = Q[q]; if (i === b) break; for (const [j] of N[i].to) if (!from.has(j)) { from.set(j, i); Q.push(j); } } const L = []; for (let i = b; i !== a && i >= 0; i = from.get(i)) L.unshift(i); return L; }
  /** Somebody's walk through the city: it takes whole rounds of the traffic lights, so they always cross when it is their turn. */
  route(i) {
    const R = rng(7001 + i * 131), N = this.N, s = this.person(i, Math.floor(R() * this.civ), R()), v = 1.08 + R() * 0.6, o = -0.35 + R() * 1.15, P = [Math.floor(R() * N.length)]; let prev = -1; for (let n = 5 + Math.floor(R() * 9); n > 0; n--) { const c = P[P.length - 1], T = N[c].to.filter((q) => q[0] !== prev), W = T.map((q) => (q[1] ? (hasLights(q[1][0], q[1][1]) ? 0.7 : 0.35) : 1)); let u = R() * W.reduce((a, b) => a + b, 0), k = 0; while (k < T.length - 1 && (u -= W[k]) > 0) k++; prev = c; P.push(T[k][0]); } P.push(...this.home(P[P.length - 1], P[0]));
    const L = []; let t = 0; const still = (d, x, z, yaw, pose) => { L.push({ t0: t, t1: t + d, x0: x, z0: z, x1: x, z1: z, yaw, pose, v: 0 }); t += d; }, go = (x0, z0, x1, z1, a, b) => { const d = Math.hypot(x1 - x0, z1 - z0) / v; if (d < 0.01) return; L.push({ t0: t, t1: t + d, x0, z0, x1, z1, yaw: Math.atan2(x1 - x0, z1 - z0), pose: null, v, a, b }); t += d; };
    for (let k = 0; k + 1 < P.length; k++) {
      const e = N[P[k]].to.find((q) => q[0] === P[k + 1]), [x0, z0] = N[P[k]].f(o), [x1, z1] = N[P[k + 1]].f(o), X = e && e[1], yaw = Math.atan2(x1 - x0, z1 - z0); if (X && hasLights(X[0], X[1])) { const w0 = X[2] === 'z' ? 13.6 : 25.6, s0 = (((t + X[0] * 7 + X[1] * 11 - w0) % ROUND) + ROUND) % ROUND; if (s0 > 2.4) still(ROUND - s0 + R() * 1.2, x0, z0, yaw, R() < 0.35 ? 'phone' : 'stand'); }
      if (!X && R() < 0.24 && Math.hypot(x1 - x0, z1 - z0) > 30) { const u = 0.2 + R() * 0.6, mx = x0 + (x1 - x0) * u, mz = z0 + (z1 - z0) * u, p = pick(['phone', 'call', 'up', 'hips', 'phone'], R()); go(x0, z0, mx, mz, P[k], P[k + 1]); still(7 + R() * 22, mx, mz, yaw + (p === 'up' ? (R() < 0.5 ? 1.57 : -1.57) : R() * 2 - 1), p); go(mx, mz, x1, z1, P[k], P[k + 1]); } else go(x0, z0, x1, z1, P[k], P[k + 1]);
    }
    const T = Math.ceil(t / ROUND + 0.01) * ROUND, [x, z] = N[P[0]].f(o); still(T - t, x, z, R() * 6, pick(['phone', 'stand', 'call'], R())); s.L = L; s.T = T; s.shift = ROUND * Math.floor(R() * T / ROUND); s.n0 = P[0]; this.W.push(s);
  }
  /** People who stay where they are: on benches, at the stalls, talking on the square. */
  places() {
    const R = rng(4242), st = this.city.streets; let id = 1000; const put = (x, z, ry, pose, o = {}) => { const s = this.person(id++, o.look ?? Math.floor(R() * this.civ), R()); Object.assign(s, { x, z, yaw: ry, yawT: ry, pose, idle: pose, still: [x, z, ry, pose], sat: /sit|nap/.test(pose), y: BASE, ...o.o }); this.W.push(s); };
    for (const [x, z, ry] of st.seats || []) { const far = Math.abs(x) > 205 || Math.abs(z) > 140; if (R() > (far ? 0.4 : 0.75)) continue; const two = R() < 0.4, c = Math.cos(ry), n = Math.sin(ry); for (const u of two ? [-0.42, 0.42] : [R() < 0.5 ? 0.3 : -0.3]) put(x + c * u + n * 0.02, z - n * u + c * 0.02, ry, two ? 'sittalk' : pick(['sit', 'sitphone', 'nap', 'sitphone'], R())); }
    for (const [x, z] of st.stalls || []) { put(x + R() - 0.5, z - 0.95, 0, pick(['stand', 'hips', 'give'], R())); if (R() < 0.8) put(x + R() * 1.6 - 0.8, z + 1.5, Math.PI, pick(['stand', 'up', 'talk'], R())); }
    for (let n = 0; n < (this.phone ? 6 : 12); n++) { const sq = R() < 0.6, x = (R() < 0.5 ? -1 : 1) * (sq ? 5 + R() * 18 : 15 + R() * 12), z = sq ? -55 + R() * 6 + (R() < 0.5 ? 0 : 38) : 16 + R() * 34, a = R() * 6.28, q = 2 + (R() < 0.35 ? 1 : 0); for (let k = 0; k < q; k++) { const b = a + k / q * 6.283; put(x + Math.sin(b) * 0.62, z + Math.cos(b) * 0.62, b + Math.PI, R() < 0.8 ? 'talk' : 'hips'); } }
  }
  /** Where somebody is at a time of the city's clock. */
  spot(s, c) { const t = (c + s.shift) % s.T, L = s.L; let i = s.cur; if (!L[i] || t < L[i].t0) i = 0; while (i < L.length - 1 && t >= L[i].t1) i++; s.cur = i; const l = L[i], k = clamp((t - l.t0) / Math.max(1e-3, l.t1 - l.t0), 0, 1); s.nx = l.x0 + (l.x1 - l.x0) * k; s.nz = l.z0 + (l.z1 - l.z0) * k; return l; }
  ground(x, z) { if (Math.abs(x) > 206 || Math.abs(z) > 138) return BASE; const u = Math.abs(((x + 200 + 400) % 80) - 40), w = Math.abs(((z + 132 + 330) % 66) - 33); return u < HX && w < HZ ? BASE : 0.01; }

  /* ------------------------------------------- the ones at home ------------------------------------------- */
  /** A floor is there now: who lives and works on it. */
  arrive(b, f) {
    if (!this.K) return; const key = b.fid + f, S = fitOf(b, f).spots, L = [], cap = this.phone ? 7 : 14, n0 = S.length; for (let i = 0; i < n0 && L.length < cap; i++) {
      const q = S[i], h = hash(key + 0.31, i * 1.7 + 0.13), p = b.dead ? 0.4 : q.job === 'staff' || q.job === 'cop' || q.job === 'nurse' || q.job === 'doctor' ? 0.92 : q.bed ? 0.4 : q.seat ? (n0 > 40 ? 0.14 : 0.5) : 0.6; if (h > p) continue; const h2 = hash(i + 0.77, key * 0.37), W = b.dead ? ['hoodie', 'punk', 'skater', 'casual'] : (q.r === 'cell' && SHOP.cell) || JOB[q.job] || (q.job === 'staff' || ['desks', 'boss', 'meet', 'cell'].includes(q.r) ? SHOP[q.r] || (q.job === 'staff' ? ['manager', 'intern'] : null) : null), have = (W || []).filter((k) => this.of.has(k)), look = have.length ? this.of.get(pick(have, h2)) : Math.floor(h2 * this.civ);
      const s = this.person(HOME + key * 256 + i, look, frac(h2 * 71.3)), [x, z] = toWorld(b, q.x, q.z), ry = q.ry + b.q * Math.PI / 2; Object.assign(s, { x, z, yaw: ry, yawT: ry, pose: q.pose, idle: q.pose, still: [x, z, ry, q.pose], sat: /sit|nap/.test(q.pose) || (q.pose === 'type' && q.seat > 0), lie: q.pose === 'lie', y: BASE + yOf(b, f) + (q.y || 0), at: key, seat: q.seat || 0, bed: q.bed || 0, room: q.r }); if (s.sat && s.pose === 'type') { s.pose = s.idle = 'sit'; } L.push(s); this.by.set(s.id, s);
    }
    this.homes.set(key, L);
  }
  leave(b, f) { const key = b.fid + f, L = this.homes.get(key); if (!L) return; for (const s of L) { if (s.npc) this.unbody(s); this.real.delete(s); this.by.delete(s.id); } this.homes.delete(key); }

  /* ------------------------------------------- drawn and real ------------------------------------------- */
  out(s) { const t = this.away.get(s.id); if (t === undefined) return false; if (this.city.clock < t) return true; this.away.delete(s.id); return false; }
  /** Somebody is not there for so long; everybody is told. */
  take(s, secs) { this.away.set(s.id, this.city.clock + secs); this.tell(['-', s.id, Math.round(secs)]); }
  tell(d, to) { const N = this.g.net; if (N.on && N.host) N.send('folk', d, to); }
  /** A free place to stand for somebody who gets up. */
  free(s) { const g = this.g, w = g.world; if (!s.sat && !s.lie) return V(s.x, s.y, s.z); const cap = this.cap ||= new g.RAPIER.Capsule(0.55, 0.26), R = { x: 0, y: 0, z: 0, w: 1 }; for (const [a, d] of [[0, 0.75], [1.3, 0.8], [-1.3, 0.8], [Math.PI, 0.9], [0.7, 1.1], [-0.7, 1.1], [0, 1.4]]) { const x = s.x + Math.sin(s.yaw + a) * d, z = s.z + Math.cos(s.yaw + a) * d; if (!w.intersectionWithShape({ x, y: s.y + 0.95, z }, R, cap)) return V(x, s.y, z); } return null; }
  promote(s, must = false, hit = false) {
    if (s.npc) return s.npc; const g = this.g, C = g.characters, l = this.K.looks.all[s.look]; if (must) C.room(); else if (C.npcs.length >= C.maxNPCs - 3) return null; let n = null; if (hit && (s.sat || s.lie)) { const p = V(s.x, s.y + (s.seat || s.bed || 0.45) - 0.43, s.z); n = C.slump(l.id, p, s.yaw, { seed: l.seed, dye: s.dye }); if (n) { this.take(s, BACK); return n; } return null; }
    const at = this.free(s); if (!at) return null; n = C.spawn(l.id, at, s.yaw, { seed: l.seed, dye: s.dye }); if (!n) return null; s.npc = n; s.run = null; this.real.add(s); this.take(s, 1e6); const F = g.friends; if (F) { const m = F.mind(n); m.duty = (q, dt) => this.drive(s, q, dt); m.does = s.at ? (s.room === 'desks' || s.room === 'boss' ? 'Working' : 'Just spending the day here') : 'Walking through the city'; } n.state = 'social'; if (s.v > 0.2) n.body.setLinvel({ x: Math.sin(s.yaw) * s.v, y: 0, z: Math.cos(s.yaw) * s.v }, true); return n;
  }
  /** A real person goes on with the walk they were on. */
  drive(s, n, dt) {
    if (s.npc !== n) return false; const g = this.g, F = g.friends, m = n.mind; if (m && (m.friend || m.fear || m.standoff)) return false; const t = n.body.translation(); if (m && m.talkT > g.simTime) { n.moveSpeed = 0; return false; }
    if (s.L) { const l = this.spot(s, this.city.clock + 0.5), d = Math.hypot(s.nx - t.x, s.nz - t.z); if (d > (l.v ? 0.35 : 0.6)) { F.go(n, s.nx, s.nz, dt, clamp((l.v || 1.1) + (d - 0.9) * 0.7, 0.7, 3.2), 0.3); return true; } } else if (!s.sat && !s.lie && Math.hypot(s.x - t.x, s.z - t.z) > 2.2) { F.go(n, s.x, s.z, dt, 1.3, 0.4); return true; }
    n.moveSpeed = 0; return false;
  }
  unbody(s) { const n = s.npc; s.npc = null; if (n && this.g.characters.npcs.includes(n)) this.g.characters.remove(n); }
  /** The nearest player to a place, how far. */
  far(x, z) { const g = this.g; let d = Math.hypot(g.player.position.x - x, g.player.position.z - z); if (g.net.on) for (const P of g.net.players.values()) if (P.tr && P.tr.cur) d = Math.min(d, Math.hypot(P.tr.cur.x - x, P.tr.cur.z - z)); return d; }
  follow(s) {
    const g = this.g, n = s.npc, C = g.characters; if (!n) { this.real.delete(s); return; } if (!C.npcs.includes(n) || !n.alive || n.ragdoll || n.health < 99 || (n.mind && n.mind.friend)) { if (n.mind) n.mind.duty = null; n.stray = g.simTime; s.npc = null; this.real.delete(s); this.take(s, BACK); return; }
    const t = n.body.translation(), d = this.far(t.x, t.z); if (d < 15 || (n.mind && n.mind.fear && d < 40)) return; if (s.L) this.spot(s, this.city.clock); else { s.nx = s.x; s.nz = s.z; } if (Math.hypot(s.nx - t.x, s.nz - t.z) > 2.6 && d < 45) return; this.unbody(s); this.real.delete(s); this.away.delete(s.id); this.tell(['=', s.id]);
  }
  /** Whoever a player walks up to gets a body, a few at a time. */
  close() {
    const g = this.g, p = g.player.position; if (g.simTime < (this.cT || 0) || (g.vehicles && g.vehicles.driving)) return; this.cT = g.simTime + 0.2; if (this.real.size >= (this.phone ? 4 : 8)) return; let b = null, bd = 9; for (const s of this.drawn) { if (s.npc || s.lie || Math.abs(s.y - p.y) > 1.5) continue; const d = Math.hypot(s.x - p.x, s.z - p.z), r = s.sat ? 1.5 : 3; if (d < r && d / r < bd) { bd = d / r; b = s; } } if (!b || b.asked > g.simTime) return; if (this.lead) { if (!this.promote(b)) b.asked = g.simTime + 3; } else this.ask(b);
  }
  /** A guest asks the host for a real person. */
  ask(s, hit = 0) { const g = this.g; if (!hit && s.asked > g.simTime) return; s.asked = g.simTime + 2.5; g.net.send('folk', ['+', s.id, r2(s.x), r2(s.y), r2(s.z), r2(s.yaw), hit], g.net.link.hostId); }

  /* ------------------------------------------- what the others tell ------------------------------------------- */
  heard(P, d) {
    if (!Array.isArray(d) || !this.K) return; const k = d[0], N = this.g.net; if (k === '-' && !N.host) { for (let i = 1; i + 1 < d.length && i < 600; i += 2) this.away.set(num(d[i], 0, 1e8) | 0, this.city.clock + num(d[i + 1], 0, 1e6)); return; } if (k === '=' && !N.host) { this.away.delete(num(d[1], 0, 1e8) | 0); return; } if (k !== '+' || !N.host) return;
    const s = this.by.get(num(d[1], 0, 1e8) | 0); if (!s) return; if (!s.npc && this.out(s)) return; const hit = Array.isArray(d[6]) ? d[6] : null; if (!s.npc) { if (!hit && this.real.size > 14) return; if (s.L) { this.spot(s, this.city.clock); s.x = s.nx; s.z = s.nz; s.y = this.ground(s.x, s.z); } const x = num(d[2]), y = num(d[3], -5, 200), z = num(d[4]); if (Math.hypot(x - s.x, z - s.z) < 45) { s.x = x; s.z = z; s.y = y; s.yaw = num(d[5], -9, 9); } }
    const n = s.npc || this.promote(s, !!hit, !!hit); if (!n || !hit) return; N.census(); if (n.nid) N.hitFor(P, [n.nid, hit[0], ...hit.slice(1, 7), hit[7], hit[8], hit[9], 0, 0, hit[10], hit[11], 0, 0]);
  }
  /** For somebody who has just come in. */
  whole(to) { const L = []; for (const [id, t] of this.away) if (t > this.city.clock) L.push(id, Math.round(t - this.city.clock)); for (let i = 0; i < L.length; i += 400) this.tell(['-', ...L.slice(i, i + 400)], to); }

  /* ------------------------------------------- frights ------------------------------------------- */
  /** Anything alarming: people outside run, the ones inside get down. */
  alarm(k, at) {
    if (!this.K || !at) return; const R = { shots: 45, explosion: 130, nuke: 4000, crash: 60, dead: 12 }[k], g = this.g, now = g.simTime; if (!R) return; const q = this.rang ||= {}; if (q[k] > now) return; q[k] = now + 0.4; for (const s of this.W) { if (s.npc || s.run || Math.hypot(s.x - at.x, s.z - at.z) > R || Math.abs((at.y || 0) - s.y) > R * 0.6 || this.out(s)) continue; this.flee(s, at, now); } for (const L of this.homes.values()) for (const s of L) if (!s.npc && !s.lie && Math.hypot(s.x - at.x, s.z - at.z) < Math.min(R, 60) && Math.abs(at.y - s.y - 1) < (k === 'shots' ? 7 : 25)) s.low = now + rand(18, 40);
  }
  flee(s, at, now) { let to = -1; const N = this.N, d = (i) => { const [x, z] = N[i].f(0); return Math.hypot(x - at.x, z - at.z); }; if (s.L) { const l = s.L[s.cur]; if (l && l.a !== undefined) to = d(l.a) > d(l.b) ? l.a : l.b; } if (to < 0) { let bd = 1e9; N.forEach((n, i) => { const [x, z] = n.f(0), e = Math.hypot(x - s.x, z - s.z); if (e < bd && d(i) > Math.hypot(s.x - at.x, s.z - at.z) - 4) { bd = e; to = i; } }); } if (to < 0) return; s.run = { to, from: -1, v: rand(3.3, 4.6), t: now + rand(22, 40), x: at.x, z: at.z, o: rand(-0.6, 0.9) }; s.sat = false; }
  /** Running away, from corner to corner; once nobody looks they are back on their walk. */
  running(s, dt, now, cam) {
    const r = s.run, N = this.N, [x, z] = N[r.to].f(r.o), dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz), v = now > r.t ? 1.4 : r.v; s.v += (v - s.v) * Math.min(1, dt * 5); if (d < s.v * dt + 0.2) { const T = N[r.to].to.filter((q) => q[0] !== r.from); T.sort((a, b) => { const [ax, az] = N[a[0]].f(0), [bx, bz] = N[b[0]].f(0); return Math.hypot(bx - r.x, bz - r.z) - Math.hypot(ax - r.x, az - r.z) + (Math.random() - 0.5) * 20; }); r.from = r.to; if (T.length) r.to = T[0][0]; } else { s.yaw = turn(s.yaw, Math.atan2(dx, dz), dt * 7); s.x += dx / d * s.v * dt; s.z += dz / d * s.v * dt; } s.pose = 'stand'; if (now > r.t) { const e = Math.hypot(s.x - cam.x, s.z - cam.z); if (e > 60 || (e > 22 && !this.seen(s, cam))) { s.run = null; if (s.still) { [s.x, s.z, s.yaw, s.pose] = s.still; s.yawT = s.yaw; s.sat = /sit|nap/.test(s.pose); s.v = 0; } } }
  }
  seen(s, e) { return (s.x - e.x) * _f.x + (s.y + 1 - e.y) * _f.y + (s.z - e.z) * _f.z > -1.5; }

  /* ------------------------------------------- shots, blasts, cars ------------------------------------------- */
  tall(s, now) { return s.lie ? 0 : s.low > now ? (s.sat ? 1.0 : 1.3) : s.sat ? 1.32 : 1.86; }
  shot(o, d, max = 300) {
    if (!this.K) return null; const now = this.g.simTime, h = d.x * d.x + d.z * d.z; let b = null, bd = max, by = 0; if (h < 1e-6) return null; for (const s of this.drawn) { if (s.npc || s.hid > now) continue; const x = s.x - o.x, z = s.z - o.z, t = (x * d.x + z * d.z) / h; if (s.sat && !s.lie) { const kx = x + Math.sin(s.yaw) * 0.36, kz = z + Math.cos(s.yaw) * 0.36, q = (kx * d.x + kz * d.z) / h, e = o.y + d.y * q - s.y; if (q > 0 && q < bd && Math.hypot(d.x * q - kx, d.z * q - kz) < 0.24 && e > 0 && e < (s.seat || 0.45) + 0.22) { bd = q; b = s; by = e; continue; } } if (t < 0 || t > bd || Math.hypot(d.x * t - x, d.z * t - z) > (s.lie ? 0.55 : 0.3)) continue; const y = o.y + d.y * t - s.y; if (s.lie ? y < (s.bed || 0.5) - 0.05 || y > (s.bed || 0.5) + 0.42 : y < (s.sat ? 0.35 : -0.05) || y > this.tall(s, now)) continue; bd = t; b = s; by = y; } if (!b) return null;
    if (!this.lead) { const g = this.g, D = WEAPONS[g.weapons.cur] || {}, top = this.tall(b, now), part = b.lie ? 'torso' : by > top - 0.4 ? 'head' : by > top - 1.0 ? 'torso' : (Math.random() < 0.5 ? 'thigh' : 'shin') + (Math.random() < 0.5 ? 'L' : 'R'), at = V(o.x + d.x * (bd - 0.15), o.y + d.y * bd, o.z + d.z * (bd - 0.15)), dir = V(d.x, d.y, d.z); g.characters.blood.hit(at, dir, dir.clone().negate(), (D.power || 1) * 0.8, { x: 0, y: 0, z: 0 }); g.ui.hitmarker(part === 'head'); if (!(b.hid > now)) { this.ask(b, [part, r2(at.x), r2(at.y), r2(at.z), r2(d.x), r2(d.y), r2(d.z), D.damage || 30, D.impulse || 5, D.power || 1, D.pellets || 1, r2(bd)]); b.hid = now + 3; b.hide = now + 0.25; } return null; }
    const n = this.promote(b, true, true), w = this.g.world; if (w.propagateModifiedBodyPositionsToColliders) w.propagateModifiedBodyPositionsToColliders(); if (w.updateSceneQueries) w.updateSceneQueries(); return n;
  }
  blast(p, power, r) { if (!this.K) return; if (this.lead) { let k = this.phone ? 4 : 8; const L = [...this.W, ...[...this.homes.values()].flat()].filter((s) => !s.npc && Math.hypot(s.x - p.x, s.y + 1 - p.y, s.z - p.z) < r && !this.out(s)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); for (const s of L) { if (k-- <= 0) break; this.promote(s, true, true); } } this.alarm('explosion', p); }
  /** Cars on the move: whoever stands before them gets a body in time, everybody near jumps aside. */
  sweep() {
    const g = this.g, L = g.vehicles && g.vehicles.cars ? g.vehicles.cars.list : [], now = g.simTime; for (const q of L) { if (!q.body || !q.body.isValid() || !q.S || q.auto) continue; if (!this.lead && g.vehicles.driving !== q) continue; const v = q.body.linvel(), sp = Math.hypot(v.x, v.z); if (sp < 2.5) continue; const t = q.body.translation(), hl = q.S.L / 2, hw = q.S.W / 2, fx = v.x / sp, fz = v.z / sp, lead = this.lead ? 5 + sp * 0.35 : 8 + sp * 0.9; let k = 6; for (const s of this.drawn) { if (s.npc || s.at || s.hid > now) continue; const x = s.x - t.x, z = s.z - t.z, a = x * fx + z * fz, c = Math.abs(x * fz - z * fx); if (a < -hl || a > hl + lead || c > hw + 1.1 || Math.abs(t.y - s.y) > 4) { if (sp > 7 && a > 0 && a < 26 && c < 5 && !s.run && s.L) this.flee(s, { x: t.x, z: t.z, y: t.y }, now); continue; } if (k-- <= 0) break; if (this.lead) this.promote(s, true); else this.ask(s); } }
  }
  /** Is anybody on the road at this place? The traffic asks. */
  onRoad(x, z, r) { for (const s of this.W) if (!s.npc && Math.abs(s.x - x) < r && Math.abs(s.z - z) < r && s.y < 0.1 && !this.out(s)) return true; return false; }
  /** People who were hurt and got away leave at some point. */
  tidy() { const g = this.g, now = g.simTime; if (now < (this.tT || 0) || !this.lead) return; this.tT = now + 1; const n = g.characters.npcs.find((q) => q.stray && q.alive && !q.seat && !q.net && now - q.stray > 45 && !(q.mind && (q.mind.friend || q.mind.order || q.mind.saved)) && this.far(q.root.position.x, q.root.position.z) > 55); if (n) g.characters.remove(n); }

  /* ------------------------------------------- every frame ------------------------------------------- */
  tick(dt, cam, w) {
    const K = this.K, g = this.g; if (!K) return; const k = this.k, now = g.simTime, c = this.city.clock, e = cam.position, D = this.drawn; if (dt > 0) { this.close(); if ((this.sT = (this.sT || 0) - dt) < 0) { this.sT = 0.08; this.sweep(); } } D.length = 0; this.fr++; this.root.visible = k > 0; if (k <= 0) return; cam.getWorldDirection(_f); const R = this.phone ? 85 : 150, R1 = this.phone ? 8 : 14; let n0 = 0, budget = this.phone ? 70 : 170; void w;
    if (dt > 0) { this.tidy(); for (const s of [...this.real]) this.follow(s); }
    for (const s of this.W) {
      if (s.npc || hash(s.id, 3.7) > k * 1.35 || this.out(s) || (s.hide && now > s.hide && now < s.hid)) continue; if (s.run) { if (dt > 0) this.running(s, dt, now, e); } else if (s.L) { const l = this.spot(s, c); s.x = s.nx; s.z = s.nz; s.v = l.v; s.yaw = dt > 0 ? turn(s.yaw, l.yaw, dt * 5) : s.yaw; s.pose = l.pose || 'stand'; } const d = Math.hypot(s.x - e.x, s.y + 1 - e.y, s.z - e.z); if (d > R) continue; const y = s.still && !s.run ? s.y : this.ground(s.x, s.z); s.y += (y - s.y) * (dt > 0 ? Math.min(1, dt * 9) : 1); if (!this.seen(s, e) && d > 6) { D.push(s); continue; } if (budget-- <= 0) continue; D.push(s); this.pose(s, now, dt, d, n0++); this.put(s, d < R1);
    }
    for (const L of this.homes.values()) for (const s of L) { if (Math.abs(s.y - e.y + 1.5) > 9 || s.npc || hash(s.id, 1.3) > k * 1.5 || this.out(s) || (s.hide && now > s.hide && now < s.hid)) continue; const d = Math.hypot(s.x - e.x, s.y + 1 - e.y, s.z - e.z); if (d > (this.phone ? 32 : 55)) continue; D.push(s); if ((!this.seen(s, e) && d > 6) || budget-- <= 0) continue; const low = s.low > now; s.pose = low ? (s.sat ? 'duck' : 'cower') : s.idle; this.pose(s, now, dt, d, n0++); this.put(s, d < R1); }
    for (const l of K.looks.all) l.troop.done(); K.far.done(); K.faces.done(); if (dt > 0) this.cry(now, e);
  }
  put(s, near) { const kk = s.sat || s.lie ? 0.94 : 1; if (s.lie) { _q.setFromAxisAngle(UP, s.yaw).multiply(FLAT); _m.compose(_p.set(s.x + Math.sin(s.yaw) * 0.82, s.y + (s.bed || 0.5) + 0.12, s.z + Math.cos(s.yaw) * 0.82), _q, _s.setScalar(kk)); } else _m.compose(_p.set(s.x, s.y + (s.sat && s.seat ? s.seat - 0.45 : 0) - s.drop * kk, s.z), _q.setFromAxisAngle(UP, s.yaw), _s.setScalar(kk)); this.draw(s, _m, near); }
  pose(s, t, dt, d, i) { s.lag = Math.min(0.3, (s.lag || 0) + dt); if (d < 9 || !s.set || (this.fr + i) % (d > 30 ? 5 : 3) === 0) { const p = s.pose; if (s.lie) s.pose = 'stand'; this.K.pose(s, t, s.set ? s.lag : 9); s.pose = p; s.set = true; s.lag = 0; } }
  draw(s, M, full) { const K = this.K, l = K.looks.all[s.look], it = full ? l.troop.add(M, s.P) : -1; if (it >= 0) { const Y = l.troop.more.dye.array; Y[it * 2] = s.dye ? s.dye[0] : -1; Y[it * 2 + 1] = s.dye ? s.dye[1] : -1; const f = K.faces.add(M, s.P); if (f >= 0) K.faces.more.cell.array.set(l.cell, f * 2); } else { const i = K.far.add(M, s.P); if (i >= 0) { const T = K.far.more.tone.array; T[i * 4] = s.dye ? s.dye[0] : l.tone[0]; T[i * 4 + 1] = s.dye && s.dye[1] >= 0 ? s.dye[1] : l.tone[1]; T[i * 4 + 2] = l.tone[2]; T[i * 4 + 3] = l.tone[3]; K.far.more.shoe.array[i] = l.tone[4]; } } }
  /** Somebody who runs cries out now and then. */
  cry(now, e) { if (now < (this.cryT || 0)) return; this.cryT = now + rand(0.5, 1.5); const L = this.drawn.filter((s) => s.run && s.run.t > now && Math.hypot(s.x - e.x, s.z - e.z) < 45); if (!L.length) return; const s = pick(L), l = this.K.looks.all[s.look].look; s.voice ||= l && l.voice ? { ...l.voice } : { type: l && l.female ? 'f' : 'm', pitch: rand(0.9, 1.1) }; playVoice(this.g, { x: s.x, y: s.y + 1.6, z: s.z }, s.voice, 'scream', 0.7); }
}
const FLAT = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
void hOf;
