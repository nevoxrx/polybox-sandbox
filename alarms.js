// alarms.js - the horns, bells, chimes and voices of each kind of flight deck, and the autopilot that sets some of them off.
// The sounds are made here from scratch after published descriptions of the real warning systems; none is a recording.
import * as THREE from 'three';
import { clamp, rand } from './map.js';
import { V, near } from './cars.js';
import { Craft } from './aircore.js';
import './airphys.js';
import { AirSound } from './airsnd.js';
import { KT, FT } from './airfly.js';

const mix = (o, d) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)), wrap = (a) => ((a + Math.PI) % 6.283185 + 6.283185) % 6.283185 - Math.PI;

/* ------------------------------------------------ the sounds ------------------------------------------------ */
function kit(A, t, to) {
  const ac = A.ctx;
  return {
    /** One held note, bent to f2 on the way, with soft edges. */
    n(type, f, a, b, v, f2) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t + a); if (f2) o.frequency.linearRampToValueAtTime(f2, t + b); g.gain.setValueAtTime(0, t + a); g.gain.linearRampToValueAtTime(v, t + a + 0.008); g.gain.setValueAtTime(v, t + Math.max(a + 0.009, b - 0.014)); g.gain.linearRampToValueAtTime(0, t + b); o.connect(g); g.connect(to); o.start(t + a); o.stop(t + b + 0.02); },
    /** Something struck that rings out. */
    d(f, a, v, dec, over = [[1, 1], [2.76, 0.32], [5.4, 0.1]]) { for (const [m, k] of over) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t + a); g.gain.linearRampToValueAtTime(v * k, t + a + 0.004); g.gain.exponentialRampToValueAtTime(0.0004, t + a + dec / m); o.connect(g); g.connect(to); o.start(t + a); o.stop(t + a + dec + 0.02); } },
    /** A dry knock. */
    k(f, a, v, q = 3, len = 0.03) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = A.noiseBuf; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.001, t + a + len); s.connect(b); b.connect(g); g.connect(to); s.start(t + a, Math.random()); s.stop(t + a + len + 0.02); },
  };
}
const SOFT = [[1, 1], [2, 0.18], [3, 0.06]];
const TONES = {
  // Airbus and the small jets: the bugle call
  cavalry: (k) => { for (const [i, f] of [523, 659, 784, 1047, 784, 1047].entries()) { const a = [0, 0.1, 0.2, 0.3, 0.5, 0.6][i], b = [0.09, 0.19, 0.29, 0.48, 0.59, 0.95][i]; k.n('square', f, a, b, 0.045); k.n('triangle', f, a, b, 0.10); } return 1.0; },
  // 737: a wail that rises and falls, about a second long
  wailer: (k) => { for (let i = 0; i < 2; i++) { k.n('sawtooth', 420, i * 0.5, i * 0.5 + 0.25, 0.075, 1080); k.n('sawtooth', 1080, i * 0.5 + 0.25, i * 0.5 + 0.5, 0.075, 420); } return 1.02; },
  // 747-400, 757, 767, 777: high, low, high, low
  siren7: (k) => { for (let i = 0; i < 4; i++) { const f = i % 2 ? 620 : 930; k.n('square', f, i * 0.23, i * 0.23 + 0.225, 0.045); k.n('triangle', f, i * 0.23, i * 0.23 + 0.225, 0.11); } return 0.95; },
  beeper: (k) => { for (let i = 0; i < 4; i++) k.n('square', 1000, i * 0.24, i * 0.24 + 0.11, 0.05); return 0.95; },
  cchord: (k) => { for (const f of [523.25, 659.25, 783.99]) { k.d(f, 0, 0.13, 1.5, SOFT); } return 1.1; },
  single: (k) => { k.d(784, 0, 0.24, 0.9, SOFT); return 0.7; },
  triple: (k) => { for (let i = 0; i < 3; i++) k.d(740, i * 0.28, 0.2, 0.5, SOFT); return 0.95; },
  click3: (k) => { for (let i = 0; i < 3; i++) { k.k(2300, i * 0.16, 1.3); k.k(900, i * 0.16 + 0.004, 0.7); } return 0.5; },
  click: (k) => { k.k(1700, 0, 0.9); k.k(700, 0.03, 0.8); return 0.1; },
  inthorn: (k) => { for (let i = 0; i < 3; i++) { k.n('sawtooth', 250, i * 0.36, i * 0.36 + 0.2, 0.12); k.n('square', 253, i * 0.36, i * 0.36 + 0.2, 0.05); } return 1.08; },
  warbler: (k) => { for (let i = 0; i < 10; i++) k.n('square', i % 2 ? 1450 : 1850, i * 0.06, i * 0.06 + 0.058, 0.05); return 0.62; },
  trim: (k) => { for (let i = 0; i < 9; i++) { k.k(1250, i * 0.07, 0.5); k.k(420, i * 0.07 + 0.02, 0.5); } return 0.65; },
  // measured on Airbus recorders by the French accident bureau: 392 Hz, 440 ms on, 440 ms off, three times
  lav: (k) => { for (let i = 0; i < 3; i++) { k.n('sine', 392, i * 0.88, i * 0.88 + 0.44, 0.2); k.n('sine', 784, i * 0.88, i * 0.88 + 0.44, 0.04); } return 2.6; },
  apbeep: (k) => { for (let i = 0; i < 8; i++) k.n('square', 1150, i * 0.12, i * 0.12 + 0.07, 0.045); return 1.0; },
  gearreed: (k) => { for (let i = 0; i < 3; i++) { k.n('sawtooth', 640, i * 0.32, i * 0.32 + 0.18, 0.06); k.n('sawtooth', 647, i * 0.32, i * 0.32 + 0.18, 0.05); } return 0.95; },
  slowtone: (k) => { for (let i = 0; i < 4; i++) k.n('triangle', 400, i * 0.25, i * 0.25 + 0.16, 0.15); return 1.0; },
  rusbell: (k) => { for (let i = 0; i < 16; i++) k.d(1720, i * 0.055, 0.09, 0.09); return 0.95; },
  rushorn: (k) => { for (let i = 0; i < 4; i++) { k.n('square', 400, i * 0.25, i * 0.25 + 0.14, 0.06); k.n('square', 806, i * 0.25, i * 0.25 + 0.14, 0.025); } return 1.0; },
  hilo: (k) => { k.d(740, 0, 0.17, 1.0, SOFT); k.d(587, 0.42, 0.17, 1.2, SOFT); return 1.3; },
  sel: (k) => { k.d(587, 0, 0.17, 1.1, SOFT); return 0.7; },
  klaxon: (k) => { k.n('sawtooth', 330, 0, 0.55, 0.11, 300); k.n('square', 336, 0, 0.55, 0.06, 304); return 0.7; },
  knocker: (k) => { for (let i = 0; i < 6; i++) k.k(180, i * 0.17 + rand(-0.03, 0.03), 2.2, 1.2, 0.09); return 1.1; },
  bang: (k) => { k.k(120, 0, 5, 0.7, 0.5); k.k(600, 0, 2, 0.6, 0.2); return 0.6; },
  owl: (k) => { k.n('sine', 1000, 0, 0.12, 0.14); k.n('sine', 1400, 0.14, 0.3, 0.14); return 0.35; },
};
{ const was = AirSound.prototype.tone; AirSound.prototype.tone = function (name, when = 0, out = null) { const T = TONES[name]; if (!T) return was.call(this, name, when, out); if (!this.A.ready) return 0; return T(kit(this.A, this.A.ctx.currentTime + when, out || this.A.master)); }; }

/* ------------------------------------------------ who makes which ------------------------------------------------ */
const D = {
  b737: { ap: ['~wailer'], fire: ['~bell'], cabin: ['~inthorn'], config: ['~inthorn'], gear: ['~horn'], over: ['~clacker'], stall: ['~shaker'], low: [], alt: ['~cchord'], trim: ['~trim'], hyd: [], caution: [], lav: ['~hilo'] },
  b7x7: { ap: ['~siren7'], fire: ['~bell'], cabin: ['~siren7'], config: ['~siren7'], gear: ['~siren7'], over: ['~siren7'], stall: ['~shaker'], low: ['~beeper'], alt: ['~cchord'], trim: ['~trim'], hyd: ['~beeper'], caution: ['~beeper'], lav: ['~hilo'] },
  b7old: { ap: ['~wailer'], fire: ['~bell'], cabin: ['~inthorn'], config: ['~inthorn'], gear: ['~horn'], over: ['~clacker'], stall: ['~shaker'], low: [], alt: ['~cchord'], trim: ['~trim'], hyd: [], caution: [], lav: ['~hilo'] },
  airbus: { ap: ['~cavalry'], fire: ['~crc', '~crc'], cabin: ['~crc', '~crc'], config: ['~crc', 'config'], gear: ['~crc', '~crc'], over: ['~crc'], stall: ['~cricket', 'stall'], low: ['speedlow'], alt: ['~cchord'], trim: [], hyd: ['~single'], caution: ['~single'], lav: ['~lav'], mode: ['~click3'] },
  mdd: { ap: ['mdd:autopilot', 'mdd:autopilot'], fire: ['~bell', 'mdd:fire'], cabin: ['~horn', 'mdd:cabin'], config: ['~horn', 'mdd:flaps'], gear: ['~horn', 'mdd:gear'], over: ['~clacker', 'mdd:overspeed'], stall: ['~shaker', 'mdd:stall'], low: [], alt: ['~cchord', 'mdd:altitude'], trim: ['mdd:stab'], hyd: ['~single'], caution: ['~single'], lav: ['~hilo'] },
  emb: { ap: ['emb:autopilot', 'emb:autopilot'], fire: ['~bell', 'emb:fire'], cabin: ['~triple', 'emb:cabin'], config: ['emb:flaps'], gear: ['emb:gear'], over: ['emb:speed'], stall: ['~shaker'], low: ['emb:lowspeed'], alt: ['~cchord'], trim: ['emb:trim'], hyd: ['~single'], caution: ['~single'], lav: ['~triple'] },
  bizjet: { ap: ['~cavalry'], fire: ['~bell'], cabin: ['~triple'], config: ['~triple'], gear: ['~gearreed'], over: ['~clacker'], stall: ['~shaker'], low: ['~warbler'], alt: ['~cchord'], trim: ['~trim'], hyd: ['~single'], caution: ['~single'], lav: ['~triple'] },
  prop: { ap: ['~apbeep'], fire: ['~bell'], cabin: ['~inthorn'], config: ['~horn'], gear: ['~horn'], over: ['~clacker'], stall: ['~shaker'], low: [], alt: ['~single'], trim: ['~trim'], hyd: ['~single'], caution: ['~single'], lav: ['~hilo'] },
  old: { ap: ['~click', '~gong'], fire: ['~bell'], cabin: ['~horn'], config: ['~horn'], gear: ['~horn'], over: ['~horn'], stall: ['~shaker'], low: [], alt: [], trim: ['~trim'], hyd: ['~gong'], caution: ['~gong'], lav: ['~hilo'] },
  concorde: { ap: ['~cavalry'], fire: ['~bell'], cabin: ['~klaxon'], config: ['~klaxon'], gear: ['~klaxon'], over: ['~clacker'], stall: ['~shaker', '~klaxon'], low: [], alt: ['~cchord'], trim: ['~trim'], hyd: ['~gong'], caution: ['~gong'], lav: ['~hilo'] },
  rus: { ap: ['~rushorn', 'rus:autopilot'], fire: ['~rusbell', 'rus:enginefire'], cabin: ['~rushorn', 'rus:cabin'], config: ['~rushorn'], gear: ['~rushorn', 'rus:gear'], over: ['rus:speed'], stall: ['~shaker', 'rus:aoa'], low: ['~rushorn'], alt: ['~single'], trim: ['~trim'], hyd: ['~rushorn', 'rus:hyd'], caution: ['~single'], lav: ['~rusbell'] },
  usf: { ap: ['~owl', 'usj:autopilot'], fire: ['usj:enginefire'], cabin: ['usj:cabin'], config: [], gear: ['~slowtone', 'usj:gear'], over: ['usj:speed'], stall: ['~warbler', 'usj:speed'], low: ['~slowtone'], alt: ['~owl'], trim: [], hyd: ['usj:hyd'], caution: ['usj:caution'], lav: ['usj:warning'] },
  heli: { ap: ['~apbeep', 'hel:autopilot'], fire: ['hel:warning', '~bell'], cabin: [], config: [], gear: ['~gearreed'], over: ['~horn'], stall: [], low: [], alt: ['~owl'], trim: [], hyd: ['~single', 'hel:hyd'], caution: ['~single'], lav: ['~single'] },
  light: { ap: ['~apbeep'], fire: ['~reed'], cabin: ['~reed'], config: [], gear: ['~gearreed'], over: ['~horn'], stall: ['~reed'], low: [], alt: ['~owl'], trim: [], hyd: [], caution: ['~owl'], lav: ['~owl'] },
};
const WHO = { b737: 'b733 b738 e7', b7x7: 'b744 b748 b757 b762 b777 dreamlifter c17 roc y20', b7old: 'b732 b707 b727 b741 b742 b743 b74s cv990 dc85 dc86 e3 rc135 b52h b52n c5', airbus: 'a320 a310 a306 a380 a319 beluga a400m c295', mdd: 'dc91 dc93 md83 dc10', emb: 'e190 erj145 r99 legacy praetor emb120', bizjet: 'hawker lear35 c500', prop: 'f27 dhc7 dhc6 bandeirante p95 caravan kc130 p3 airlander', old: 'dc3 dc4 dc6 dc7 connie guppy bristol beech18 anson oxford', concorde: 'concorde', usf: 'b1b b2 b21 a29 t27' };
const BYID = {}; for (const k in WHO) for (const id of WHO[k].split(' ')) BYID[id] = k;
const BYFAM = { boeing: 'b7x7', airbus: 'airbus', classic: 'old', concorde: 'concorde', us_jet: 'usf', eu_jet: 'usf', jet: 'usf', ru_jet: 'rus', russian: 'rus', heli_eu: 'heli', heli_us: 'heli', light: 'light', mil: 'b7x7', citation: 'bizjet' };
/** The set of warnings an aircraft of this kind has, or null when it has nobody on board to warn. */
export const deckOf = (c) => D[BYID[c.id] || BYFAM[c.A.fam]] || null;
export const DECKS = D;
/** Aircraft with a pressurised cabin, and what a cabin holds against the air outside. */
const OPEN = /^(dc3|bristol|dhc6|dhc7|bandeirante|p95|caravan|beech18|anson|oxford|apache|c150|c172|c182|c206|c400|c310|emb7\d+|emb8\d+|t27|t25|auster|airlander)$/;
export const pressurised = (c) => c.isAir && c.kind === 'plane' && !c.remote && !OPEN.test(c.id);

/* ------------------------------------------------ what the computers watch ------------------------------------------------ */
mix(Craft.prototype, {
  get horns() { return this._horns === undefined ? (this._horns = this.pack ? deckOf(this) : null) : this._horns; },
  /** Everything beyond the ground proximity and traffic computers; called ten times a second from warn(). */
  alarms(say, show, { ft, vs, kt, k, mine }) {
    const d = this.horns; if (!d) return; const g = this.g, t = g.simTime, vk = this.vs * KT, X = this.trouble, air = !this.onG && this.air > 8;
    if (this.apWarn > t) { show('Autopilot off', false); say('ap', 8, d.ap, 0.15); }
    // the cabin
    if (this.cab !== undefined && this.cab > 10000 && !this.hover) { show('Cabin altitude', false); say('cabin', 7, d.cabin, 0.4); if (this.cab > 13500 && !k.mask) { k.mask = 1; this.crew('c decomp', 6); } } else if (this.cab < 9000) k.mask = 0;
    // not set up for take-off
    if (mine && this.onG && !this.hover && this.pwr > 0.72 && this.on && this.air > 3 && kt < vk * 0.72 && d.config.length && this.S.L > 16) { const why = this.C.flap > 0.3 && this.flapK < 0.12 && this.flapTo < 0.12 ? 'Take-off: flaps' : this.jam ? 'Take-off: controls' : null; if (why) { show(why, false); say('config', 7, d.config, 0.5); } }
    if (air && !this.hover) {
      if (this.gears && this.gearTo > 0.5 && this.gearK < 0.99 && X && X.has('gearjam')) { show('Gear not down', false); if (ft < 1500) say('gearx', 6, d.gear, 2.4); }
      if (d.low.length && kt < vk * (1.17 - 0.12 * this.flapK) && this.stalled < 0.2 && ft > 60 && vs > -900 && !(this.gearK > 0.5 && ft < 400)) { show('Speed low', true); say('low', 6, d.low, 2.2); }
      if (this.ap && !this.apEasy) { const off = Math.abs((this.ty - (g.map.level || 0)) * FT - this.ap.alt * FT); if (off < 60) this.ap.held = true; if (this.ap.held && off > 330) { this.ap.held = false; say('altd', 4, d.alt, 6); } if (!this.ap.held && !this.ap.near && off < 900 && off > 400) { this.ap.near = true; say('altd', 4, d.alt, 6); } if (off > 1100) this.ap.near = false; }
    }
    if (this.leakH && !k.hyd) { k.hyd = 1; say('hyd', 5, d.hyd.length ? d.hyd : d.caution, 30); this.crewT = Math.min(this.crewT || 0, t); this.crew('c hyd', 4); } else if (!this.leakH) k.hyd = 0; if (this.leakH && this.hyd < 0.5) show('Hydraulics', true);
    if (this.fuel !== undefined && this.fuel < 0.09 && this.fuel > 0 && this.full >= 60 && this.on) { show('Fuel low', true); if (!k.fl) { k.fl = 1; say('fuel', 5, this.pack === 'usj' ? ['fuel'] : this.pack === 'rus' ? ['fuel'] : this.pack === 'hel' ? ['hel:fuel'] : d.caution, 30); } } else if (this.fuel > 0.12) k.fl = 0;
    if (X) for (const [n, e] of X) if (e.show && (e.say === undefined || e.say-- > 0)) { show(e.show, e.amber !== false); if (e.tone && !e.toned) { e.toned = true; say('x' + n, 5, d[e.tone] && d[e.tone].length ? d[e.tone] : d.caution, 20); } }
    if (this.trimT > t) { if (d.trim.length && !this.apEasy) say('trim', 2, d.trim, this.trimT - t > 3 ? 0.8 : 4); }
    void vs;
  },
  /* ------------------------------------------ the autopilot ------------------------------------------ */
  /** Hold what the aircraft is doing now: heading, height and speed. */
  apOn(o = {}) {
    if (this.ap) return true; const g = this.g, mine = g.vehicles.driving === this, tell = (s) => { if (mine) g.ui.toast(s); }; if (this.kind === 'quad' || !this.R) return false; if (this.apDead) { tell('The autopilot has failed'); return false; } if (this.onG || this.air < (this.hover ? -1 : this.vs * 1.05)) { tell(this.onG ? 'The autopilot takes over once you are in the air' : 'Too slow for the autopilot'); return false; }
    if (!this.on || this.wreckT) { tell('The autopilot will not engage'); return false; } const R = this.R, head = Math.atan2(R[2], R[8]), lift = clamp(this.st[1] * (this.hover ? 1.5 : 7), -300, 300);
    this.ap = { yaw: wrap(head + Math.PI), alt: Math.round((this.ty + lift) * FT / 100) * 100 / FT, spd: clamp(this.air, (this.vs || 0) * 1.35, Math.max((this.vs || 0) * 1.4, (this.vtop || this.vc) * 0.94)), i: this.pwr, was: head, ...o }; if (this.hover) this.ap.spd = this.air > 6 ? this.air : 0; this.apWarn = 0; this.aim = null; this.stick[0] = this.stick[1] = this.stick[2] = 0; if (mine) { g.ui.toast('Autopilot on'); this.crew('c apon', 5); } const S = g.airsnd; if (S && g.audio.ready && mine) { S.tone('click'); this.log(null, '~click'); } return true;
  },
  /** Let go. why: what threw it out, or nothing when a hand did it. */
  apOff(why = null) {
    if (!this.ap) { if (this.apWarn > this.g.simTime) { this.apWarn = 0; if (this.alerts) this.alerts.ap = this.g.simTime + 1; return true; } return false; } this.ap = null; const g = this.g, t = g.simTime, mine = g.vehicles.driving === this, d = this.horns; if (this.alerts) this.alerts.ap = 0;
    this.apWarn = why ? t + 5.5 : t + 0.12; if (mine) { g.ui.toast(why ? `Autopilot off: ${why}` : 'Autopilot off'); this.aim = null; this.man = 0.4; } if (why) this.crew('c ap', 5); void d; return true;
  },
  apToggle() { if (this.ap || this.apWarn > this.g.simTime) this.apOff(); else this.apOn(); },
  /** Where the autopilot points the nose, and what it does with the power. */
  apFly(h, A = this.ap) {
    const own = A === this.ap, S = this.st, R = this.R, head = Math.atan2(R[2], R[8]), dy = A.alt - this.ty, fast = this.air, vs = this.vs * (1 - 0.17 * Math.min(1, this.C.flap || 0) * this.flapK), bank = Math.atan2(R[3], R[4]);
    if (A.bad) { A.badT = (A.badT || 0) + h; } // a failure is steering it somewhere else
    if (!own) { if (this.stalled > 0.5 || Math.abs(bank) > 1.4 || !this.on) return null; } else { if (this.stalled > 0.3) { this.apOff('stall'); return null; } if (Math.abs(bank) > 1.1 || Math.abs(R[5]) > 0.75) { this.apOff('attitude'); return null; } if (this.onG && this.agl < 2) { this.apOff('on the ground'); return null; } if (this.hyd < 0.3) { this.apOff('hydraulics'); return null; } if (!this.on) { this.apOff('no engines'); return null; } }
    A.i = clamp(A.i + (A.spd - fast) * h * 0.018, 0.05, 1); this.pwr = near(this.pwr, clamp(A.i + (A.spd - fast) * 0.05, 0.03, 1), h * 0.25); this.brk = 0; this.brakeTo = 0; this.ab = false;
    if (A.dive && dy > -90) { A.dive = false; A.spd = Math.min(A.spd, this.vc); } const lim = this.C.fighter ? 0.24 : 0.16, slow = clamp((fast / vs - 1.18) / 0.2, 0, 1), gam = A.gs ? clamp(-A.gs + dy / (fast * 5), -0.105, 0.05 * slow) : clamp(dy / (fast * 9), A.dive ? -0.2 : -0.1, lim * slow) + (slow <= 0 ? -0.05 : 0), he = clamp(wrap(A.yaw + Math.PI - head), -0.21, 0.21); { const g2 = Math.abs(gam - (A.g0 ?? gam)); A.g0 = (A.g0 ?? gam) + (gam - (A.g0 ?? gam)) * Math.min(1, h * 0.4); if (own && g2 > 0.03 && this.g.simTime > (this.trimQ || 0)) { this.trimQ = this.g.simTime + 9; this.trimT = this.g.simTime + 0.3; } } void S;
    return { yaw: wrap(head + he - Math.PI), pitch: gam + (A.bad ? A.bad * Math.min(0.5, A.badT * 0.06) : 0) };
  },
  /** The same for machines that hang from a rotor. */
  apHang() {
    const A = this.ap, R = this.R, S = this.st, head = Math.atan2(R[2], R[8]), vf = S[0] * Math.sin(head) + S[2] * Math.cos(head), top = Math.max(10, this.kind === 'tilt' ? 42 : this.vc * 0.95); if (Math.abs(Math.atan2(R[3], R[4])) > 1 || R[4] < 0.4) { this.apOff('attitude'); return null; } if (!this.on) { this.apOff('no engines'); return null; } if (this.onG) { this.apOff('on the ground'); return null; }
    const z = A.spd < 1 ? 0 : clamp(A.spd / top + (A.spd - vf) * 0.06, -1, 1); return { x: 0, z, y: clamp((A.alt - this.ty) * 0.12, -0.6, 0.8), yaw: A.yaw, pitch: 0, rud: 0 };
  },
});
/** Did a hand move the stick? Then the autopilot lets go; the lever only changes the speed it holds. */
{
  const was = Craft.prototype.control, wants = Craft.prototype.wants, rotors = Craft.prototype.rotors, warn = Craft.prototype.warn, tear = Craft.prototype.tear, blown = Craft.prototype.blown;
  Craft.prototype.control = function (dt, c) {
    const A = this.ap; if (!A) return was.call(this, dt, c); const k = c.air || {}, man = Math.abs(k.pitch || 0) + Math.abs(k.roll || 0) + Math.abs(k.yaw || 0), hv = this.hover, move = hv ? Math.abs(c.x) + (c.up || c.down ? 1 : 0) : 0; this.quiet = 0; this.trig = !!c.fireHold; if (c.fire) this.trigP = true; if (c.ads) this.launchP = true; this.adsHeld = !!c.adsHold; this.act2 = k; this.hand = false; this.assist = false;
    if (man + move > 0.3) { this.apOff(); return was.call(this, dt, c); } const y = hv ? c.y : k.thr !== undefined ? 0 : c.y; if (k.thr !== undefined && this.g.airhud) { const H = this.g.airhud; if (A.thr0 === undefined) A.thr0 = H.thr; else if (H.thr !== null && Math.abs(H.thr - A.thr0) > 0.02) { A.spd = clamp(A.spd + (H.thr - A.thr0) * this.vc * 0.8, (this.vs || 0) * 1.25, (this.vtop || this.vc) * 0.96); A.thr0 = H.thr; } }
    if (Math.abs(y) > 0.05) A.spd = clamp(A.spd + y * dt * (hv ? 6 : 9), hv ? 0 : this.vs * 1.25, Math.max(20, (this.vtop || this.vc) * 0.96)); const p = this.g.player, R = this.R; if (R) { const head = Math.atan2(R[2], R[8]); if (A.was !== undefined) p.yaw += wrap(head - A.was); A.was = head; } if (hv) { this.wish = { x: 0, y: 0, z: 0, yaw: A.yaw, pitch: 0, rud: 0 }; }
  };
  Craft.prototype.wants = function (h, w) { if (this.ap && !(this.npc && this.npc.want) && !this.hover) { const a = this.apFly(h); if (a) this.aim = a; } return wants.call(this, h, w); };
  Craft.prototype.rotors = function (h) { if (this.ap && !(this.npc && this.npc.want)) { const a = this.apHang(); if (a) Object.assign(this.wish ||= {}, a); } return rotors.call(this, h); };
  Craft.prototype.tear = function (i, k) { const f = tear.call(this, i, k); if (f && this.ap && !this.isPiece) this.apOff('damage'); return f; };
  Craft.prototype.blown = function (p, w, r) { const n = this.sec ? this.sec.reduce((q, s) => q + s.left, 0) : 0; const o = blown.call(this, p, w, r); if (this.ap && this.sec.reduce((q, s) => q + s.left, 0) < n) this.apOff('damage'); return o; };
  void warn;
}
void V; void THREE;
