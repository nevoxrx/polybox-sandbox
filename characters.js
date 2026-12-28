// characters.js - multi-part voxel characters, physics-balanced NPCs (no keyframed walking),
// Rapier ragdolls, ballistic blood fluid (spray, viscous droplets, decal splats, drips, pools)
// and Web Audio formant-synthesised vocal groans.
import * as THREE from 'three';
import {
  GROUP, igroups, MAP, inCanal, waterTop, rand, clamp, ParticleSystem, softDotTexture,
} from './map.js';

import { Gore } from './gore.js';
import {
  PARTS, LEG, BODY, PART_NAMES, ARCHETYPES, NPC_CATEGORIES, ARCH_BY_ID, isUnlocked, unlockCharacter, redeemCode, LINEUP, resolveLook, getArchetypeLook, buildCharacter, freeBuilt } from './outfits.js';

export { PARTS, LEG, BODY, ARCHETYPES, NPC_CATEGORIES, ARCH_BY_ID, isUnlocked, unlockCharacter, redeemCode, LINEUP, resolveLook, getArchetypeLook, buildCharacter, NPC };

/* ------------------------------------------------------------------------------------------ */
/* Audio: recorded voices (voicedata.js), flesh impacts                                        */
/* ------------------------------------------------------------------------------------------ */

const voiceBanks = {};
let voiceLoad = null;
/** Decode the recordings once the audio engine is running. */
export function loadVoices(audio) {
  if (voiceLoad || !audio || !audio.ready) return voiceLoad;
  voiceLoad = import('./voicedata.js').then(({ VOICES }) => Promise.all(Object.entries(VOICES).map(async ([bank, list]) => {
    const bufs = await Promise.all(list.map((b64) => {
      const raw = atob(b64), bin = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
      return new Promise((ok) => audio.ctx.decodeAudioData(bin.buffer, ok, () => ok(null)));
    }));
    voiceBanks[bank] = { bufs: bufs.filter(Boolean), last: -1 };
  }))).catch((err) => console.warn('voice recordings unavailable:', err && err.message));
  return voiceLoad;
}
export const voicesReady = () => Object.keys(voiceBanks).length;

const VOICE_LEVEL = { scream: 1.15, hit: 0.95, grunt: 0.8, groan: 0.75, huh: 0.8 };
/** Which recordings a voice uses for a kind of sound. */
function voiceBank(voice, kind) {
  if (voice.type === 'z') return kind === 'groan' ? 'zombie' : 'zombie_hit';
  const f = voice.type === 'f';
  if (kind === 'scream') return f ? 'scream_f' : 'scream_m';
  if (kind === 'huh') return f ? 'huh_f' : 'huh_m';
  if (kind === 'groan') return f ? 'hit_f' : 'groan_m';
  return f ? 'hit_f' : 'hit_m';
}

/** Play one recorded voice line. Every character has a slightly different pitch, one mouth, and never repeats a take back to back. */
export function playVoice(game, pos, voice, kind = 'hit', vol = 1, o = null) {
  if (!voice) return;
  const A = game.audio;
  if (!A || !A.ready) return;
  loadVoices(A);
  const bank = voiceBanks[voiceBank(voice, kind)];
  if (!bank || !bank.bufs.length) return;
  const ac = A.ctx, t = ac.currentTime;
  // a scream is not cut off by a grunt; anything louder takes over the mouth
  const rank = kind === 'scream' ? 2 : kind === 'hit' ? 1 : 0;
  if (voice.src && t < voice.until && voice.rank > rank && !(o && o.force)) return;
  if (voice.src && t < voice.until) {
    voice.env.gain.cancelScheduledValues(t); voice.env.gain.setTargetAtTime(0.0001, t, 0.02);
    try { voice.src.stop(t + 0.1); } catch (e) { /* already finished */ }
  }
  let i = Math.floor(Math.random() * bank.bufs.length);
  if (i === bank.last) i = (i + 1) % bank.bufs.length;
  bank.last = i;
  const src = ac.createBufferSource(), env = ac.createGain();
  src.buffer = bank.bufs[i];
  const slow = 0.45 + 0.55 * Math.sqrt(clamp(game.timeScale, 0.02, 1));
  const rate = (voice.rate || 1) * rand(0.96, 1.05) * (kind === 'groan' ? (voice.type === 'f' ? 0.8 : 0.92) : 1) * slow;
  src.playbackRate.value = rate;
  env.gain.value = VOICE_LEVEL[kind] * vol;
  if (o && o.pain) { // raw agony: the voice breaks upwards, tears and sags again
    const D = src.buffer.duration / rate, p = o.pain; src.playbackRate.setValueAtTime(rate * (1.02 + 0.10 * p), t); src.playbackRate.linearRampToValueAtTime(rate * (1.10 + 0.16 * p), t + D * 0.3); src.playbackRate.linearRampToValueAtTime(rate * (0.98 - 0.14 * p), t + D);
    const sh = ac.createWaveShaper(), n = 512, c = new Float32Array(n), k = 1.5 + p * 9; for (let j = 0; j < n; j++) { const x = j / (n - 1) * 2 - 1; c[j] = Math.tanh(x * k) / Math.tanh(k) * (1 + 0.12 * p * Math.sin(x * 40)); } sh.curve = c; const hp = ac.createBiquadFilter(); hp.type = 'peaking'; hp.frequency.value = 2300; hp.Q.value = 0.8; hp.gain.value = 7 * p;
    const rough = ac.createGain(), lfo = ac.createOscillator(), dep = ac.createGain(); rough.gain.value = 1 - 0.28 * p; lfo.type = 'sawtooth'; lfo.frequency.value = rand(48, 78); dep.gain.value = 0.28 * p; lfo.connect(dep); dep.connect(rough.gain); lfo.start(t); lfo.stop(t + D + 0.1); src.connect(sh); sh.connect(hp); hp.connect(rough); rough.connect(env); env.gain.value *= 0.8;
  } else src.connect(env);
  env.connect(A.dest(pos, { reverb: kind === 'scream' ? (o && o.pain ? 0.4 : 0.28) : 0.16 }));
  src.start(t);
  voice.src = src; voice.env = env; voice.rank = rank; voice.until = t + src.buffer.duration / rate;
  const len = src.buffer.duration / rate;
  game.voiceLog = { kind, pain: o ? o.pain : 0, bank: voiceBank(voice, kind), take: i, n: ((game.voiceLog && game.voiceLog.n) || 0) + 1 };
  return len;
}

export function fleshSound(game, pos, power = 1) {
  const A = game.audio;
  if (!A || !A.ready) return;
  const ac = A.ctx;
  const t = ac.currentTime + 0.002;
  const out = A.dest(pos, { reverb: 0.08 });
  const n = A.noiseSource();
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2400, t);
  lp.frequency.exponentialRampToValueAtTime(300, t + 0.09);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.7 * power, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  n.connect(lp); lp.connect(g); g.connect(out);
  n.start(t, Math.random()); n.stop(t + 0.15);
  const o = ac.createOscillator();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(50, t + 0.1);
  const og = ac.createGain();
  og.gain.setValueAtTime(0.6 * power, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  o.connect(og); og.connect(out);
  o.start(t); o.stop(t + 0.14);
  // wet squelch
  const n2 = A.noiseSource();
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass'; bp.Q.value = 4;
  bp.frequency.setValueAtTime(900, t + 0.02);
  bp.frequency.exponentialRampToValueAtTime(380, t + 0.16);
  const g2 = ac.createGain();
  g2.gain.setValueAtTime(0.0001, t + 0.015);
  g2.gain.exponentialRampToValueAtTime(0.35 * power, t + 0.03);
  g2.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  n2.connect(bp); bp.connect(g2); g2.connect(out);
  n2.start(t + 0.015, Math.random()); n2.stop(t + 0.2);
}

/* ------------------------------------------------------------------------------------------ */
/* Blood fluid system                                                                          */
/* ------------------------------------------------------------------------------------------ */

const BLOOD = [0.32, 0.012, 0.02];
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

class BloodSystem {
  constructor(game) {
    this.game = game;
    const dot = softDotTexture(0.15, true);
    this.mist = new ParticleSystem(game.scene, { max: 2500, texture: dot });
    this.cloud = new ParticleSystem(game.scene, { max: 500, texture: softDotTexture(0.0) });
    this.MAX = 900;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    this.dropMat = new THREE.MeshStandardMaterial({ color: '#5a0207', roughness: 0.12, metalness: 0.0, envMapIntensity: 1.4 });
    this.inst = new THREE.InstancedMesh(geo, this.dropMat, this.MAX);
    this.inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.inst.count = 0;
    this.inst.frustumCulled = false;
    this.inst.castShadow = false;
    game.scene.add(this.inst);
    this.n = 0;
    this.p = new Float32Array(this.MAX * 3);
    this.v = new Float32Array(this.MAX * 3);
    this.r = new Float32Array(this.MAX);
    this.life = new Float32Array(this.MAX);
    this.gore = game.gore = new Gore(game);
  }
  drop(x, y, z, vx, vy, vz, r) {
    if (!this.gore.on) return;
    if (this.n >= this.MAX) {
      // recycle a random old droplet
      const i = Math.floor(Math.random() * this.MAX);
      this._set(i, x, y, z, vx, vy, vz, r);
      return;
    }
    this._set(this.n++, x, y, z, vx, vy, vz, r);
  }
  _set(i, x, y, z, vx, vy, vz, r) {
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.r[i] = r; this.life[i] = 0;
  }
  _kill(i) {
    this.n--;
    if (i !== this.n) {
      const s = this.n;
      for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[s * 3 + k]; this.v[i * 3 + k] = this.v[s * 3 + k]; }
      this.r[i] = this.r[s]; this.life[i] = this.life[s];
    }
  }
  /** Ballistic hit spray: exit spray along bullet direction, back-spatter along the surface normal. */
  hit(point, dir, normal, power = 1, bodyVel = null) {
    if (!this.gore.on || !(power > 0)) return;
    const bv = bodyVel || { x: 0, y: 0, z: 0 };
    const mistN = Math.round(26 * power + 10);
    for (let i = 0; i < mistN; i++) {
      const exit = Math.random() < 0.65;
      _v1.copy(exit ? dir : normal).normalize();
      _v1.x += rand(-0.45, 0.45); _v1.y += rand(-0.3, 0.5); _v1.z += rand(-0.45, 0.45);
      _v1.normalize().multiplyScalar(rand(0.6, exit ? 5.5 : 2.8) * (0.7 + power * 0.3));
      const off = exit ? 0.12 : 0.0;
      this.mist.spawn({
        x: point.x + dir.x * off, y: point.y + dir.y * off, z: point.z + dir.z * off,
        vx: _v1.x + bv.x, vy: _v1.y + bv.y, vz: _v1.z + bv.z,
        life: rand(0.35, 0.9), s0: rand(0.008, 0.02), s1: rand(0.05, 0.14), a0: rand(0.55, 0.85), a1: 0,
        drag: rand(3, 6), grav: rand(2.5, 5), color: [BLOOD[0] * rand(0.45, 0.8), BLOOD[1] * 0.6, BLOOD[2] * 0.6],
      });
    }
    const dropN = Math.round(24 * power + 10);
    for (let i = 0; i < dropN; i++) {
      const exit = Math.random() < 0.7;
      _v1.copy(exit ? dir : normal).normalize();
      const spread = exit ? 0.35 : 0.6;
      _v1.x += rand(-spread, spread); _v1.y += rand(-spread * 0.6, spread); _v1.z += rand(-spread, spread);
      _v1.normalize().multiplyScalar(rand(1.5, exit ? 7.5 : 3.5) * (0.7 + power * 0.3));
      const off = exit ? 0.1 : 0.01;
      this.drop(point.x + dir.x * off, point.y + dir.y * off, point.z + dir.z * off,
        _v1.x + bv.x, _v1.y + bv.y, _v1.z + bv.z, rand(0.0024, 0.0065) * (Math.random() < 0.2 ? 2 : 1));
    }
  }
  /** A drop lands: round when it falls straight, drawn out when it comes in flat, running when it hits a wall. */
  splat(px, py, pz, nx, ny, nz, vx, vy, vz, r) {
    const S = this.gore.stains, sp = Math.hypot(vx, vy, vz), flat = 1 - Math.abs(vx * nx + vy * ny + vz * nz) / Math.max(sp, 1e-4);
    if (r < 0.004 && Math.random() < (this.game.isMobile ? 0.7 : 0.5)) return; if (S.quota < 1) return; S.quota--;
    if (ny > 0.7) for (const q of S.pools) if (Math.hypot(q.p.x - px, q.p.z - pz) < q.r && Math.abs(q.p.y - py) < 0.1) { q.ml += 1; return; } // it falls into a pool
    const R = r * (4 + sp * 0.75) * 3.4; _v2.set(px, py, pz); _v3.set(nx, ny, nz);
    if (flat > 0.5 && sp > 1.5) S.add(_v2, _v3, R, 4 + (Math.random() * 2 | 0), { dir: _v1.set(vx, vy, vz), len: 1.2 + flat * 1.2, dur: 0.07 });
    else S.add(_v2, _v3, R * 0.9, Math.random() < 0.3 ? 14 : Math.random() * 3 | 0, { dur: 0.1 });
    if (Math.abs(ny) < 0.5 && r > 0.003 && Math.random() < 0.45) { const w = Math.min(0.09, R * 0.8), l = rand(2.5, 6); S.add(_v2.set(px, py - w * l * 0.38, pz), _v3, w, 6, { dir: UP, len: l, dur: rand(3, 9), kind: 3 }); }
  }
  waterCloud(x, z, size = 1) {
    const y = waterTop(x, z) + 0.012;
    this.cloud.spawn({
      x, y, z, vx: rand(-0.08, 0.08), vz: rand(-0.08, 0.08), life: rand(5, 10), s0: 0.1 * size, s1: rand(0.7, 1.5) * size,
      a0: 0.55, a1: 0, color: [0.26, 0.008, 0.015], lockY: y, drag: 0.4,
    });
  }
  update(dt) {
    const S = this.gore.stains;
    let i = 0;
    while (i < this.n) {
      const j = i * 3;
      this.life[i] += dt;
      if (this.life[i] > 5) { this._kill(i); continue; }
      const drag = Math.exp(-0.25 * dt);
      this.v[j] *= drag; this.v[j + 1] = this.v[j + 1] * drag - 9.81 * dt; this.v[j + 2] *= drag;
      const vx = this.v[j], vy = this.v[j + 1], vz = this.v[j + 2];
      const len = Math.hypot(vx, vy, vz) * dt;
      const x = this.p[j], y = this.p[j + 1], z = this.p[j + 2];
      let dead = false;
      if (len > 1e-5) {
        const k = dt / len, hit = S.cast({ x, y, z }, { x: vx * k, y: vy * k, z: vz * k }, len);
        if (hit) { if (hit.still) this.splat(hit.p.x, hit.p.y, hit.p.z, hit.n.x, hit.n.y, hit.n.z, vx, vy, vz, this.r[i]); dead = true; }
      }
      const ny = y + vy * dt;
      if (!dead && inCanal(x, z) && y >= waterTop(x, z) && ny < waterTop(x, z)) {
        if (Math.random() < 0.35) this.waterCloud(x, z, 0.4 + this.r[i] * 80);
        dead = true;
      }
      if (dead || ny < -6) { this._kill(i); continue; }
      this.p[j] += vx * dt; this.p[j + 1] = ny; this.p[j + 2] += vz * dt;
      i++;
    }
    // instance matrices (velocity-stretched glossy droplets)
    for (let k = 0; k < this.n; k++) {
      const j = k * 3;
      const vx = this.v[j], vy = this.v[j + 1], vz = this.v[j + 2];
      const sp = Math.hypot(vx, vy, vz);
      _v1.set(vx, vy, vz).divideScalar(Math.max(sp, 1e-4));
      _qa.setFromUnitVectors(UP, _v1);
      const r = this.r[k];
      _v2.set(this.p[j], this.p[j + 1], this.p[j + 2]);
      _v3.set(r, r * (1 + Math.min(sp * 0.22, 3.5)), r);
      _m.compose(_v2, _qa, _v3);
      this.inst.setMatrixAt(k, _m);
    }
    this.inst.count = this.n;
    this.inst.instanceMatrix.needsUpdate = true;
    this.mist.update(dt);
    this.cloud.update(dt);
    this.gore.update(dt);
  }
  clear() {
    this.n = 0;
    this.inst.count = 0;
    this.mist.clear();
    this.cloud.clear();
  }
}

/* ------------------------------------------------------------------------------------------ */
/* NPC                                                                                         */
/* ------------------------------------------------------------------------------------------ */

const _q = new THREE.Quaternion();
const _qi = new THREE.Quaternion();
const _eu = new THREE.Euler();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const FWD = new THREE.Vector3(0, 0, 1);
const DOWN = new THREE.Vector3(0, -1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const ARM_LIMBS = ['upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'head'];
/** Body part -> damage zone. */
export const ZONE_OF = {
  head: 'head', torso: 'torso',
  upperArmL: 'leftArm', foreArmL: 'leftArm', upperArmR: 'rightArm', foreArmR: 'rightArm',
  thighL: 'leftLeg', shinL: 'leftLeg', thighR: 'rightLeg', shinR: 'rightLeg',
};
/** Damage multipliers per zone (applied to the vital health pool). */
export const ZONE_MULT = { head: 3.0, torso: 1.0, leftArm: 0.35, rightArm: 0.35, leftLeg: 0.35, rightLeg: 0.35 };
const VITAL_HP = 100;
const LIMB_HP = { leftArm: 60, rightArm: 60, leftLeg: 70, rightLeg: 70 };
/** Radius of the NPC body capsule. */
const CAP_R = 0.17;
const _hm = new THREE.Matrix4();
const _hm2 = new THREE.Matrix4();
const _hp = new THREE.Vector3();
const _hq = new THREE.Quaternion();
const _hs = new THREE.Vector3();
const _hc = new THREE.Vector3();
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smoothstep = (t) => t * t * (3 - 2 * t);

/* ------------------------------------------------------------------------------------------ */
/* Procedural gait: planted feet, alternating steps, two-bone leg IK                           */
/* ------------------------------------------------------------------------------------------ */

const _gv = new THREE.Vector3();
const _gt = new THREE.Vector3();
const _gq = new THREE.Quaternion();
const _gq2 = new THREE.Quaternion();
const _gq3 = new THREE.Quaternion();
const _ge = new THREE.Euler(0, 0, 0, 'ZXY');

/**
 * Drives the legs of a character from its root transform and velocity. Feet stay planted in
 * world space until they drift too far from where they should be, then swing on an arc to a
 * predicted landing spot; knees and hips are solved analytically every frame, so the legs
 * bend correctly on any stride, turn or shove instead of playing back a canned animation.
 */
export class Gait {
  constructor(parts, { stance = 0.115, maxStride = 0.8 } = {}) {
    this.parts = parts;
    this.stance = stance;
    this.maxStride = maxStride;
    const mk = (side, s) => ({ side, s, plant: new THREE.Vector3(), from: new THREE.Vector3(), pos: new THREE.Vector3(), target: new THREE.Vector3(), swing: false, t: 0, dur: 0.35, lift: 0, planted: 1, z: 0 });
    this.feet = [mk(1, 'L'), mk(-1, 'R')];
    this.ready = false;
    this.drop = 0;
    this.limpDip = 0;
    this.lastSwing = -1;
    this.speed = 0;
    this.swingT = 0;
    this.onStep = null;
  }
  reset() { this.ready = false; }
  /** The floor itself has moved. */
  carry(x, z) { for (const f of this.feet) for (const v of [f.plant, f.from, f.pos, f.target]) { v.x += x; v.z += z; } }
  footTarget(f, root, yaw, vel, lead, out) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return out.set(root.position.x + c * f.side * this.stance + vel.x * lead, root.position.y, root.position.z - s * f.side * this.stance + vel.z * lead);
  }
  update(dt, root, yaw, vel, { maxLift = 1, limp = 0, limpSide = 0, extraDrop = 0 } = {}) {
    const P = this.parts;
    const speed = Math.hypot(vel.x, vel.z);
    this.speed += (speed - this.speed) * Math.min(1, dt * 8);
    const moving = speed > 0.18;
    let dur = clamp(0.42 - speed * 0.07, 0.19, 0.42);
    if (speed > 0.2) dur = Math.max(0.1, Math.min(dur, this.maxStride / speed));
    const lead = moving ? dur * 0.5 : 0;
    if (!this.ready) {
      for (const f of this.feet) { this.footTarget(f, root, yaw, vel, 0, f.plant); f.pos.copy(f.plant); f.swing = false; }
      this.ready = true;
    }
    const swinging = this.feet.find((f) => f.swing);
    if (!swinging) {
      let pick = null, best = 0;
      const thr = moving ? 0.05 : 0.13;
      for (const f of this.feet) {
        this.footTarget(f, root, yaw, vel, lead, _gt);
        const err = Math.hypot(_gt.x - f.plant.x, _gt.z - f.plant.z);
        if (err > 1.3) { f.plant.copy(_gt); f.pos.copy(_gt); continue; }
        let score = err;
        if (moving && f.side === this.lastSwing) score *= 0.35;
        if (err > thr && score > best) { best = score; pick = f; }
      }
      const other = pick && this.feet[pick.side > 0 ? 1 : 0];
      if (pick && other.planted > (moving ? 0.0 : 0.12)) {
        // antalgic gait: the injured leg swings slowly; the healthy one hurries through so the
        // weight spends as little time as possible on the hurt side
        const lk = limp > 0 ? (pick.side === limpSide ? 1 + 0.35 * limp : 1 - 0.4 * limp) : 1;
        pick.swing = true; pick.t = 0; pick.dur = (moving ? dur : 0.3) * lk; pick.from.copy(pick.plant);
        this.lastSwing = pick.side;
      }
    }
    this.swingT = 0;
    for (const f of this.feet) {
      if (f.swing) {
        f.t = Math.min(1, f.t + dt / f.dur);
        const hurt = limp > 0 && f.side === limpSide;
        this.footTarget(f, root, yaw, vel, hurt ? lead * (1 - 0.45 * limp) : lead, f.target);
        const k = smoothstep(f.t);
        f.pos.lerpVectors(f.from, f.target, k);
        f.lift = Math.sin(Math.PI * f.t) * (0.06 + Math.min(speed, 4) * 0.035) * maxLift * (hurt ? 1 - 0.6 * limp : 1);
        this.swingT = f.t;
        if (f.t >= 1) {
          f.swing = false; f.plant.copy(f.target); f.planted = 0; f.lift = 0;
          if (this.onStep) this.onStep(f, speed);
        }
      } else {
        f.planted += dt; if (Math.abs(root.position.y - f.plant.y) < 0.35) f.plant.y += (root.position.y - f.plant.y) * Math.min(1, dt * 10);
        f.pos.copy(f.plant);
        f.lift = 0;
      }
    }
    // pelvis height: knees soften with speed, lowest during double support
    const bob = moving ? 0.026 * Math.min(1, speed / 1.2) * (1 - Math.sin(Math.PI * this.swingT)) : 0;
    // limp: the pelvis dips while the injured leg carries the weight (healthy foot in the air)
    let dip = 0;
    if (limp > 0) {
      const sw = this.feet.find((f) => f.swing);
      if (sw && sw.side !== limpSide) dip = limp * 0.075 * Math.sin(Math.PI * sw.t);
      else if (!moving) dip = limp * 0.02;
    }
    this.limpDip += (dip - this.limpDip) * Math.min(1, dt * 16);
    const dropT = (moving ? 0.03 + Math.min(speed, 4) * 0.021 : 0.014) + bob + this.limpDip + extraDrop;
    this.drop += (dropT - this.drop) * Math.min(1, dt * 14);
    const hipY = LEG.hip - this.drop;
    P.torso.position.y = BODY.torsoY - this.drop;
    root.updateMatrixWorld(true);
    _gq3.setFromAxisAngle(UP, yaw);
    const L1 = LEG.thigh, L2 = LEG.shin;
    for (const f of this.feet) {
      const th = P['thigh' + f.s], sh = P['shin' + f.s], ft = P['foot' + f.s];
      th.position.y = hipY;
      _gv.set(f.pos.x, f.pos.y + LEG.ankle + f.lift, f.pos.z);
      root.worldToLocal(_gv);
      const dx = _gv.x - f.side * BODY.hipX, dy = _gv.y - hipY, dz = _gv.z;
      f.z = dz;
      const phi = clamp(Math.atan2(dx, -dy), -0.5, 0.5);
      const dyp = -Math.hypot(dx, dy);
      const D = clamp(Math.hypot(dyp, dz), 0.15, L1 + L2 - 0.003);
      const base = Math.atan2(-dz, -dyp);
      const alpha = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
      const gamma = Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
      th.rotation.set(base - alpha, 0, phi);
      sh.rotation.set(Math.PI - gamma, 0, 0);
      // foot stays flat on the ground (yaw only), with toe-off and heel-strike during the swing
      const pitch = f.swing ? 0.42 * Math.sin(Math.PI * 2 * f.t) * Math.min(1, speed / 1.4) : 0;
      _gq.copy(root.quaternion).multiply(th.quaternion).multiply(sh.quaternion).invert();
      _gq2.setFromAxisAngle(X_AXIS, pitch);
      ft.quaternion.copy(_gq).multiply(_gq3).multiply(_gq2);
    }
  }
}

/* ------------------------------------------------------------------------------------------ */
/* NPC                                                                                         */
/* ------------------------------------------------------------------------------------------ */

const PHYS_PARTS = PART_NAMES.filter((n) => !PARTS[n].visual);
let NPC_SEED = 11;

/** Outfits whose wearer carries a firearm and draws it when the player opens fire. */
export const ARMED_OUTFITS = { police: 'pistol', swat: 'smg', riot: 'shotgun', security: 'pistol', prisonguard: 'shotgun', soldier: 'rifle', cbrn: 'rifle',
  sheriff: 'pistol', detective: 'pistol', coastguard: 'pistol', bodyguard: 'pistol', specops: 'rifle', desertsoldier: 'rifle', sniper: 'rifle', royalguard: 'rifle', swatmedic: 'smg', gastrooper: 'shotgun',
  paratrooper: 'rifle', machinegunner: 'rifle', sapper: 'rifle', nightops: 'smg', snowtrooper: 'rifle', junglescout: 'rifle', marine: 'rifle', milpolice: 'pistol', helipilot: 'pistol', tankcrew: 'smg', trenchsoldier: 'rifle', trenchgas: 'rifle', peacekeeper: 'rifle', honourguard: 'rifle', mortarman: 'rifle', combatmedic: 'pistol', signaller: 'rifle' };
/** How NPCs handle each firearm: model, report, damage per hit on the player, cadence. */
const NPC_GUNS = {
  pistol: { model: 'p226', sound: 'pistol', damage: 8, npcDamage: 26, pellets: 1, spread: 0.03, burst: [1, 2], gap: [0.45, 0.9], rof: 0.28, long: false },
  smg: { model: 'mpx', sound: 'smg', damage: 6, npcDamage: 22, pellets: 1, spread: 0.04, burst: [3, 5], gap: [0.7, 1.2], rof: 0.085, long: true },
  shotgun: { model: 'pump', sound: 'shotgun2', damage: 4, npcDamage: 12, pellets: 7, spread: 0.07, burst: [1, 1], gap: [1.0, 1.5], rof: 0.9, long: true },
  rifle: { model: 'carbine', sound: 'rifle', damage: 10, npcDamage: 30, pellets: 1, spread: 0.025, burst: [2, 3], gap: [0.6, 1.1], rof: 0.11, long: true },
};
const _hd = new THREE.Vector3(), _hu = new THREE.Vector3(), _hsR = new THREE.Vector3(), _hsL = new THREE.Vector3(), _hg = new THREE.Vector3(), _hs2 = new THREE.Vector3(), _hpole = new THREE.Vector3(), _hx = new THREE.Vector3(), _hv1 = new THREE.Vector3(), _hv2 = new THREE.Vector3(), _hv3 = new THREE.Vector3(), _hv4 = new THREE.Vector3();
const _ha1 = new THREE.Quaternion(), _ha2 = new THREE.Quaternion();
/** Ball-joint cone limits (abduction about Z, then flexion about X) shared by ragdolls and loose arms. */
const LIM = {
  head: { z: [-0.45, 0.45], x: [-0.6, 0.85], up: true },
  upperArmL: { z: [-0.2, 2.6], x: [-2.8, 0.9] },
  upperArmR: { z: [-2.6, 0.2], x: [-2.8, 0.9] },
  thighL: { z: [-0.3, 0.85], x: [-1.9, 0.45] },
  thighR: { z: [-0.85, 0.3], x: [-1.9, 0.45] },
};
const HINGE = { foreArmL: [-2.4, 0.02], foreArmR: [-2.4, 0.02], shinL: [-0.02, 2.3], shinR: [-0.02, 2.3] };
const FRIC = { head: [0.25, 0.25], upperArmL: [0.08, 0.08], upperArmR: [0.08, 0.08], thighL: [0.45, 0.6], thighR: [0.45, 0.6], foreArmL: 0.05, foreArmR: 0.05, shinL: 0.25, shinR: 0.25 };
/** Joint angles a conscious, downed body's muscles pull toward: curled up, limbs drawn in. */
const TONE = {
  head: { z: 0, x: 0.35 },
  upperArmL: { z: 0.3, x: -0.85 }, upperArmR: { z: -0.3, x: -0.85 },
  thighL: { z: 0.06, x: -0.7 }, thighR: { z: -0.06, x: -0.7 },
  foreArmL: -1.3, foreArmR: -1.3, shinL: 1.05, shinR: 1.05,
};
const ZERO = { x: 0, y: 0, z: 0 };
const STEER_OFFSETS = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 1.95, -1.95, 2.6, -2.6];
const STEER_LEN = 3.2;
const _hm3 = new THREE.Matrix4();
const _lq = new THREE.Quaternion();
const _lq2 = new THREE.Quaternion();
const _lv = new THREE.Vector3();
const randi = (a, b) => Math.floor(rand(a, b + 1));
const MOTOR = { accel: 0, force: 1 };
/** Joint stiffness (N m / rad) of a conscious body's muscles, per part. */
const MUSCLE = { head: 20, upperArmL: 14, upperArmR: 14, foreArmL: 5, foreArmR: 5, thighL: 55, thighR: 55, shinL: 25, shinR: 25 };

class NPC {
  constructor(mgr, archId, pos, yaw, opts = {}) {
    this.mgr = mgr;
    this.game = mgr.game;
    this.archId = archId;
    this.seed = opts.seed || NPC_SEED++;
    this.dye = opts.dye || null;
    const built = buildCharacter(archId, this.seed, this.dye);
    this.root = built.root;
    this.parts = built.parts;
    this.look = built.look;
    this.voice = built.look.voice;
    this.game.scene.add(this.root);
    // alive: standing under its own control; living: conscious (standing or down on the ground)
    this.alive = true;
    this.living = true;
    this.ragdoll = null;
    this.home = pos.clone();
    this.state = 'idle';
    this.timer = rand(1, 5);
    this.target = new THREE.Vector3();
    this.yawTarget = yaw;
    this.yaw = yaw;
    this.moveDir = new THREE.Vector3();
    this.moveSpeed = 0;
    this.limb = {};
    for (const n of ARM_LIMBS) this.limb[n] = { a: 0, w: 0, r: 0, rw: 0 };
    this.gait = new Gait(this.parts);
    this.lookYaw = 0;
    this.prevVel = new THREE.Vector3();
    this.wounds = [];
    this.deathTime = 0;
    this.groanAt = 0;
    this.groansLeft = 0;
    this.stun = 0;
    this.lastScream = -10;
    this.health = VITAL_HP;
    this.limbHp = { ...LIMB_HP };
    this.threat = new THREE.Vector3();
    this.lastHitTime = -1;
    this.behavior = built.look.behavior || null;
    // physically simulated limbs: loose (shot) arms, and the set of parts with no muscle tone
    this.limpArm = { L: null, R: null };
    this.limp = new Set();
    this.shoulderRel = { L: new THREE.Matrix4(), R: new THREE.Matrix4() };
    // obstacle-aware steering
    this.steerDir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    this.escape = new THREE.Vector3();
    this.steerT = 0;
    this.stuckT = 0;
    this.escapeT = 0;
    // zombie melee
    this.nextMoan = rand(1, 5);
    this.nextAttack = 0;
    this.swingAt = -1;
    // armed responders
    this.armedType = ARMED_OUTFITS[archId] || null;
    this.gun = null;
    this.gunDropped = false;
    this.drawT = 0;
    this.drawGoal = 0;
    this.alertUntil = -1;
    this.fireCd = 0;
    this.burstLeft = 0;
    this.los = false;
    this.losT = 0;
    this.aimPitch = 0;
    // current shooting target: a zombie (NPC) or, failing that, the player
    this.foe = null;
    this.foeT = rand(0, 0.4);
    this.aimPos = new THREE.Vector3();
    this.wasHostile = false;
    this.colliders = [];
    this.createBody(pos, yaw);
    this.syncRoot();
    this.gait.update(0.016, this.root, yaw, _a.set(0, 0, 0));
    this.syncColliders();
  }

  createBody(pos, yaw) {
    const { RAPIER, world } = this.game;
    _q.setFromAxisAngle(UP, yaw);
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y + 0.03, pos.z)
      .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
      .setLinearDamping(0.15).setAngularDamping(0.8).setCanSleep(false));
    const groups = igroups(GROUP.NPC, GROUP.STATIC | GROUP.PLAYER | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP | GROUP.DEBRIS);
    // one solid capsule carries the body's mass and all contacts
    const top = BODY.torsoTop;
    this.capTop = top;
    const cap = world.createCollider(RAPIER.ColliderDesc.capsule(top / 2 - CAP_R, CAP_R).setTranslation(0, top / 2, 0)
      .setDensity(580).setFriction(0.32).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(0)
      .setCollisionGroups(groups), this.body);
    this.game.colliderInfo.set(cap.handle, { type: 'npc', npc: this });
    this.colliders.push(cap);
    this.capsule = cap;
    // massless sensor hitboxes follow every animated part, so a bullet registers on the limb
    // that is actually drawn there
    const hbGroups = igroups(GROUP.NPC, GROUP.PLAYER);
    this.hitboxes = [];
    for (const n of PHYS_PARTS) {
      const P = PARTS[n];
      const col = world.createCollider(RAPIER.ColliderDesc.cuboid(P.s[0] / 2, P.s[1] / 2, P.s[2] / 2)
        .setSensor(true).setDensity(0).setCollisionGroups(hbGroups), this.body);
      this.game.colliderInfo.set(col.handle, { type: 'npc', npc: this, part: n });
      this.colliders.push(col);
      this.hitboxes.push({ part: n, col, c: new THREE.Vector3(...P.c), off: false });
    }
  }

  /** Move the hitboxes onto the current pose. */
  syncColliders() {
    this.root.updateMatrixWorld(true);
    _hm.copy(this.root.matrixWorld).invert();
    for (const hb of this.hitboxes) {
      if (hb.off) continue;
      _hm2.multiplyMatrices(_hm, this.parts[hb.part].matrixWorld);
      _hm2.decompose(_hp, _hq, _hs);
      _hp.add(_hc.copy(hb.c).applyQuaternion(_hq));
      hb.col.setTranslationWrtParent({ x: _hp.x, y: _hp.y, z: _hp.z });
      hb.col.setRotationWrtParent({ x: _hq.x, y: _hq.y, z: _hq.z, w: _hq.w });
    }
  }

  /** Which body part a world-space hit point corresponds to. */
  classify(point) {
    if (!this.alive) return this.nearestPart(point);
    return this.nearestVisualPart(point);
  }
  /** Closest posed part, measured to each part's box (not its centre). */
  nearestVisualPart(point) {
    let best = 'torso', bd = 1e9;
    this.root.updateMatrixWorld(true);
    for (const n of PHYS_PARTS) {
      const P = PARTS[n];
      _c.set(point.x, point.y, point.z);
      this.parts[n].worldToLocal(_c);
      const lx = _c.x - P.c[0], ly = _c.y - P.c[1], lz = _c.z - P.c[2];
      const ex = Math.max(0, Math.abs(lx) - P.s[0] / 2);
      const ey = Math.max(0, Math.abs(ly) - P.s[1] / 2);
      const ez = Math.max(0, Math.abs(lz) - P.s[2] / 2);
      const d = ex * ex + ey * ey + ez * ez + 0.002 * ((lx / P.s[0]) ** 2 + (ly / P.s[1]) ** 2 + (lz / P.s[2]) ** 2);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
  nearestPart(point) {
    let best = 'torso', bd = 1e9;
    for (const n of PHYS_PARTS) {
      const t = this.ragdoll.parts[n].body.translation();
      const d = (t.x - point.x) ** 2 + (t.y - point.y) ** 2 + (t.z - point.z) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  prePhysics(dt) {
    if (!this.alive || this.satOn) return; if (this.net) { this.game.net.steer(this, dt); return; }
    const b = this.body;
    const r = b.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    _a.copy(UP).applyQuaternion(_q);
    // knocked past the point of balance: the body goes down under physics, still conscious
    if (_a.y < 0.5) { this.toRagdoll('fall', { living: this.health > 0 }); return; }
    const w = b.angvel();
    // blood loss weakens the balance reflex until the legs give way
    const blood = this.behavior ? 1 : clamp(this.health / 45, 0.3, 1);
    const gain = (this.stun > 0 ? 0.4 : 1) * blood;
    const kp = 1500 * gain, kd = 260 * gain;
    const tx = -_a.z * kp - w.x * kd;
    const tz = _a.x * kp - w.z * kd;
    _b.copy(FWD).applyQuaternion(_q);
    const cy = Math.atan2(_b.x, _b.z);
    const turnRate = this.moveSpeed > 2 ? 260 : 180;
    const err = wrapAngle(this.yawTarget - cy);
    const ty = (clamp(err, -1, 1) * turnRate - w.y * 55) * (this.stun > 0 ? 0.3 : 1);
    b.applyTorqueImpulse({ x: tx * dt, y: ty * dt, z: tz * dt }, true);
    const v = b.linvel();
    const m = b.mass();
    const facing = Math.max(0, Math.cos(err));
    const sp = Math.min(this.moveSpeed, this.maxSpeed()) * (0.25 + 0.75 * facing * facing);
    const dx = this.moveDir.x * sp, dz = this.moveDir.z * sp;
    const acc = sp > 2 ? 9 : 5;
    const ax = clamp((dx - v.x) * 5, -acc, acc), az = clamp((dz - v.z) * 5, -acc, acc);
    b.applyImpulse({ x: m * ax * dt * gain, y: 0, z: m * az * dt * gain }, true);
    // loose arms hang from shoulder anchors that ride along with the torso
    for (const side of ['L', 'R']) {
      const la = this.limpArm[side];
      if (!la) continue;
      const t = b.translation();
      _hm3.compose(_lv.set(t.x, t.y, t.z), _lq.set(r.x, r.y, r.z, r.w), _hs.set(1, 1, 1)).multiply(this.shoulderRel[side]);
      _hm3.decompose(_lv, _lq, _hs);
      la.anchor.setNextKinematicTranslation({ x: _lv.x, y: _lv.y, z: _lv.z });
      la.anchor.setNextKinematicRotation({ x: _lq.x, y: _lq.y, z: _lq.z, w: _lq.w });
    }
  }

  /** Top speed: slowed by blood loss. */
  maxSpeed() {
    if (this.behavior) return 3.4;
    return this.health < 50 ? 3.4 * (0.45 + this.health / 90) : 3.4;
  }

  /* ----------------------------------- steering ------------------------------------------ */

  /** Head toward (dx, dz) while feeling around walls, props, people and the canal. */
  steer(dx, dz, dt) {
    const v = this.body.linvel();
    const spd = Math.hypot(v.x, v.z);
    if (this.moveSpeed > 0.8 && spd < 0.3) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt * 2);
    if (this.stuckT > 0.6) {
      // pressing into something and not moving: commit to a sideways escape for a moment
      this.stuckT = 0;
      const a = Math.atan2(this.steerDir.x, this.steerDir.z) + (Math.random() < 0.5 ? 1 : -1) * rand(1.6, 2.4);
      this.escape.set(Math.sin(a), 0, Math.cos(a));
      this.escapeT = rand(0.8, 1.3);
    }
    if (this.escapeT > 0) {
      this.escapeT -= dt;
      this.steerDir.copy(this.escape);
      this.moveDir.copy(this.escape);
      return;
    }
    this.steerT -= dt;
    if (this.steerT <= 0) { this.steerT = rand(0.18, 0.28); this.pickSteer(dx, dz); }
    this.moveDir.copy(this.steerDir);
  }

  pickSteer(dx, dz) {
    const g = this.game;
    const t = this.body.translation();
    const base = Math.atan2(dx, dz);
    const ray = this.mgr.steerRay;
    let best = -1e9, bx = dx, bz = dz;
    for (const off of STEER_OFFSETS) {
      const a = base + off;
      const sx = Math.sin(a), sz = Math.cos(a);
      let clear = STEER_LEN;
      for (const h of [1.0, 0.35]) {
        ray.origin.x = t.x; ray.origin.y = t.y + h; ray.origin.z = t.z;
        ray.dir.x = sx; ray.dir.y = 0; ray.dir.z = sz;
        const hit = g.world.castRay(ray, STEER_LEN, true, undefined, this.mgr.steerGroups, undefined, this.body);
        if (hit) clear = Math.min(clear, hit.timeOfImpact ?? hit.toi);
      }
      for (const d of [1.0, 2.0, 3.0]) {
        const x = t.x + sx * d, z = t.z + sz * d;
        if (inCanal(x, z, 0.7) || x < MAP.minX + 1 || x > MAP.maxX - 1 || z < MAP.minZ + 1 || z > MAP.maxZ - 1) { clear = Math.min(clear, d - 0.6); break; }
      }
      let score = (clear / STEER_LEN) * 1.6 + Math.cos(off) + (sx * this.steerDir.x + sz * this.steerDir.z) * 0.35;
      if (clear < 1.0) score -= 3;
      if (score > best) { best = score; bx = sx; bz = sz; }
    }
    this.steerDir.set(bx, 0, bz);
  }

  /* ----------------------------------- decisions ----------------------------------------- */

  think(dt) {
    const g = this.game; if (this.boss && this.boss.think) { this.boss.think(this, dt); return; }
    const t = this.body.translation();
    const now = g.simTime;
    this.timer -= dt;
    const p = g.player.position;
    const pdx = p.x - t.x, pdz = p.z - t.z;
    const pd = Math.max(1e-3, Math.hypot(pdx, pdz));
    if (g.friends && !this.hunt && g.friends.think(this, dt, now, pdx, pdz, pd)) return;
    const pal = this.mind && this.mind.friend;
    if (this.state === 'social' || this.state === 'talk') { this.state = 'idle'; this.timer = rand(1, 3); this.moveSpeed = 0; }
    if (!pal && this.behavior === 'zombie' && this.thinkZombie(dt, now, pdx, pdz, pd)) return;
    if (this.behavior === 'entity') { this.thinkEntity(dt, pdx, pdz, pd); return; }
    if (this.armedType && !pal && this.thinkResponder(dt, now, pdx, pdz, pd)) return;
    const S = g.settings;
    if (this.state === 'flee') {
      _a.set(t.x - this.target.x, 0, t.z - this.target.z);
      if (_a.lengthSq() < 0.01) _a.set(rand(-1, 1), 0, rand(-1, 1));
      _a.normalize();
      this.steer(_a.x, _a.z, dt);
      this.moveSpeed = 3.3;
      this.yawTarget = Math.atan2(this.moveDir.x, this.moveDir.z);
      if (this.timer <= 0) {
        // the wounded keep going until they are well clear of the shooter
        if (this.health < 70 && pd < 14) { this.timer = rand(2, 4); return; }
        this.state = 'idle'; this.timer = rand(2, 5); this.home.set(t.x, 0, t.z);
      }
      return;
    }
    if (this.state === 'walk') {
      _a.set(this.target.x - t.x, 0, this.target.z - t.z);
      const d = _a.length();
      if (d < 0.35 || this.timer <= 0 || !S.npcWander) {
        this.state = 'idle';
        this.timer = rand(2.5, 7);
        this.moveSpeed = 0;
      } else {
        this.steer(_a.x / d, _a.z / d, dt);
        this.moveSpeed = Math.min(this.behavior === 'zombie' ? 0.6 : 1.25, d * 1.5);
        this.yawTarget = Math.atan2(this.moveDir.x, this.moveDir.z);
      }
      return;
    }
    // idle
    this.state = 'idle';
    this.moveSpeed = 0;
    if (this.timer <= 0) {
      const wander = this.health < 60 ? 0.25 : 0.7;
      if (S.npcWander && Math.random() < wander) {
        for (let k = 0; k < 8; k++) {
          const a = Math.random() * Math.PI * 2, r = rand(1.2, 4.5);
          const x = clamp(this.home.x + Math.cos(a) * r, MAP.minX + 2, MAP.maxX - 2);
          const z = clamp(this.home.z + Math.sin(a) * r, MAP.minZ + 2, MAP.maxZ - 2);
          if (inCanal(x, z, 1.2) || (this.game.map.id === 'grid' && Math.sign(z) !== Math.sign(this.home.z || 1))) continue;
          this.target.set(x, 0, z);
          this.state = 'walk';
          this.timer = 9;
          break;
        }
        if (this.state !== 'walk') this.timer = rand(1, 3);
      } else {
        if (pd < 12 && Math.random() < 0.6) this.yawTarget = Math.atan2(pdx, pdz);
        else this.yawTarget += rand(-0.8, 0.8);
        this.timer = rand(2, 6);
      }
    }
  }

  /** Zombies shamble at the player, swing when in reach and moan. Returns true when handled. */
  thinkZombie(dt, now, dx, dz, d) {
    const g = this.game, pl = g.player;
    if (now > this.nextMoan && this.voice) {
      this.nextMoan = now + rand(3, 7);
      this.parts.head.getWorldPosition(_c);
      playVoice(g, _c, this.voice, 'groan', d < 14 ? 0.55 : 0.3);
    }
    // a swing in progress lands (or whiffs) at the end of its wind-up
    if (this.swingAt > 0 && now >= this.swingAt) {
      this.swingAt = -1;
      const fwd = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / d;
      if (d < 1.4 && fwd > 0.35 && !pl.dead) {
        this.parts.head.getWorldPosition(_c);
        pl.hurt(rand(11, 17), _c, 'melee');
        fleshSound(g, { x: pl.position.x, y: pl.position.y + 1.3, z: pl.position.z }, 0.9);
      }
    }
    if (d > 15 || pl.dead) {
      if (this.state === 'chase' || this.state === 'attack' || this.state === 'flee') { this.state = 'idle'; this.timer = rand(1, 3); }
      return false;
    }
    if (d > 1.05) {
      this.state = 'chase';
      this.steer(dx / d, dz / d, dt);
      this.moveSpeed = 1.0;
      this.yawTarget = Math.atan2(this.moveDir.x, this.moveDir.z);
    } else {
      this.state = 'attack';
      this.moveSpeed = 0;
      this.yawTarget = Math.atan2(dx, dz);
      if (now >= this.nextAttack && this.swingAt < 0) {
        this.nextAttack = now + rand(1.1, 1.6);
        this.swingAt = now + 0.32;
        this.parts.head.getWorldPosition(_c);
        playVoice(g, _c, this.voice, 'grunt', 0.8);
      }
    }
    return true;
  }

  /** Entities never flee: they stand and stare, drifting closer when far away. */
  thinkEntity(dt, dx, dz, d) {
    this.state = 'stare';
    this.yawTarget = Math.atan2(dx, dz);
    if (d > 9) {
      this.steer(dx / d, dz / d, dt);
      this.moveSpeed = 0.55;
    } else {
      this.moveSpeed = 0;
    }
  }

  /** Nearest standing zombie within range, preferring ones already close. */
  pickFoe() {
    const t = this.body.translation();
    let best = null, bd = 28 * 28;
    for (const n of this.mgr.npcs) {
      if (n === this || !n.alive || n.behavior !== 'zombie' || (n.mind && n.mind.friend)) continue;
      const z = n.body.translation();
      const d2 = (z.x - t.x) ** 2 + (z.z - t.z) ** 2;
      if (d2 < bd) { bd = d2; best = n; }
    }
    return best;
  }

  /**
   * Armed responders: zombies nearby are shot on sight; otherwise, after the player fires, the
   * weapon comes out and they face the shooter, holding a working distance.
   */
  thinkResponder(dt, now, dx, dz, d) {
    const g = this.game;
    const armed = !this.limpArm.R && !this.gunDropped;
    if (!armed) { this.foe = null; this.drawGoal = 0; if (this.state === 'respond') { this.state = 'idle'; this.timer = rand(2, 4); } return false; }
    this.foeT -= dt;
    if (this.foe && !this.foe.alive) { this.foe = null; this.foeT = 0; }
    if (this.foeT <= 0) { this.foeT = 0.4; this.foe = this.pickFoe(); }
    const t = this.body.translation();
    if (this.foe) {
      const z = this.foe.body.translation();
      const fx = z.x - t.x, fz = z.z - t.z;
      const fd = Math.max(1e-3, Math.hypot(fx, fz));
      this.aimPos.set(z.x, z.y + 1.2, z.z);
      this.drawGoal = 1;
      this.state = 'respond';
      this.yawTarget = Math.atan2(fx, fz);
      // keep the dead at arm's length: back off when one closes in, close up when they are far
      if (fd < 4) { this.steer(-fx / fd, -fz / fd, dt); this.moveSpeed = 1.5; }
      else if (fd > 18) { this.steer(fx / fd, fz / fd, dt); this.moveSpeed = 1.6; }
      else this.moveSpeed = 0;
      return true;
    }
    const active = now < this.alertUntil && !g.player.dead;
    this.drawGoal = active ? 1 : 0;
    if (!active) {
      if (this.state === 'respond') { this.state = 'idle'; this.timer = rand(2, 4); this.moveSpeed = 0; }
      return false;
    }
    const p = g.player.position;
    this.aimPos.set(p.x, p.y + 1.25, p.z);
    this.state = 'respond';
    this.yawTarget = Math.atan2(dx, dz);
    const keep = this.armedType === 'shotgun' ? [3.5, 11] : this.armedType === 'pistol' ? [5, 15] : [7, 22];
    if (d > keep[1]) { this.steer(dx / d, dz / d, dt); this.moveSpeed = 1.7; }
    else if (d < keep[0]) { this.steer(-dx / d, -dz / d, dt); this.moveSpeed = 1.1; }
    else this.moveSpeed = 0;
    return true;
  }

  alert(point) {
    if (!this.alive || !this.game.settings.npcFlee) return;
    if (this.behavior === 'zombie' || this.behavior === 'entity' || (this.mind && this.mind.friend)) return;
    if (this.armedType && !this.limpArm.R && !this.gunDropped) return;
    this.state = 'flee';
    this.target.copy(point);
    this.timer = Math.max(this.timer, rand(3, 6));
    this.stun = Math.max(this.stun, 0.2);
    this.mgr.tryScream(this);
  }

  syncRoot() {
    const t = this.body.translation(), r = this.body.rotation();
    this.root.position.set(t.x, t.y, t.z);
    this.root.quaternion.set(r.x, r.y, r.z, r.w);
    _b.copy(FWD).applyQuaternion(this.root.quaternion);
    this.yaw = Math.atan2(_b.x, _b.z);
  }

  /* ------------------------------------ standing ----------------------------------------- */

  updateAlive(dt) {
    const b = this.body;
    const g = this.game;
    const now = g.simTime;
    if (this.seat) { g.ride.posed(this, dt); return; }
    if (this.satOn) { g.crowd.sitting(this, dt); return; }
    if (this.net) g.net.pose(this); else this.think(dt);
    this.stun = Math.max(0, this.stun - dt);
    const t = b.translation();
    if (this.net) { /* its own machine knows where it stands */ } else if ((t.y < -0.4 && !g.map.ground && !g.map.deep) || (inCanal(t.x, t.z, -0.15) && t.y < waterTop(t.x, t.z) + 0.12)) { this.toRagdoll('water'); return; }
    const v = b.linvel();
    this.syncRoot(); if (this.base) g.net.aboard(this);
    _qi.copy(this.root.quaternion).invert();
    // body-local acceleration, used for secondary arm and head motion
    const idt = 1 / Math.max(dt, 1e-3);
    _a.set((v.x - this.prevVel.x) * idt, (v.y - this.prevVel.y) * idt, (v.z - this.prevVel.z) * idt).applyQuaternion(_qi);
    this.prevVel.set(v.x, v.y, v.z);
    // legs
    _c.set(v.x, 0, v.z); if (this.base) { _c.x -= this.base.x; _c.z -= this.base.z; this.gait.carry(this.base.x * dt, this.base.z * dt); }
    this.gait.update(dt, this.root, this.yaw, _c, this.soul ? { extraDrop: g.crowd.crouch(this) } : this.net && this.crouchK > 0.02 ? { extraDrop: 0.34 * this.crouchK } : undefined);
    const G = this.gait, P = this.parts;
    const speed = G.speed;
    const run = clamp((speed - 1.7) / 1.4, 0, 1);
    const zL = G.feet[0].z, zR = G.feet[1].z;
    const zombie = this.behavior === 'zombie', entity = this.behavior === 'entity';
    const aimK = smoothstep(this.drawT);
    // long guns are shouldered with the support side turned toward the target
    const blade = this.armedType && NPC_GUNS[this.armedType].long ? -0.42 : -0.08;
    const twist = clamp((zL - zR) * (0.32 + run * 0.15), -0.32, 0.32) * (1 - aimK * 0.8) + blade * aimK;
    P.torso.rotation.set(
      Math.min(0.3, speed * 0.03 + run * 0.1) + clamp(-_a.z * 0.006, -0.12, 0.12) + (zombie ? 0.16 : 0),
      twist,
      clamp(_a.x * 0.006, -0.1, 0.1) + (zombie ? 0.07 : 0));
    // head: looks at the player when idle (entities, zombies and responders always), ahead when moving
    const p = g.player.position;
    const pdx = p.x - t.x, pdz = p.z - t.z;
    let lookT = 0;
    const responding = this.state === 'respond';
    if (responding) {
      lookT = clamp(wrapAngle(Math.atan2(this.aimPos.x - t.x, this.aimPos.z - t.z) - this.yaw), -1.1, 1.1);
    } else if ((this.state === 'idle' || this.state === 'social' || zombie || entity) && !(this.soul && !this.soul.held)) {
      if (zombie || entity || pdx * pdx + pdz * pdz < 100) lookT = clamp(wrapAngle(Math.atan2(pdx, pdz) - this.yaw), -1.1, 1.1);
    }
    this.lookYaw += (lookT - this.lookYaw) * Math.min(1, dt * 4);
    // aim elevation from the shoulder line to the target's chest
    if (responding) {
      const ad = Math.max(0.5, Math.hypot(this.aimPos.x - t.x, this.aimPos.z - t.z));
      this.aimPitch = Math.atan2(this.aimPos.y - (t.y + BODY.shoulderY), ad);
    } else {
      this.aimPitch = Math.atan2(p.y + 1.25 - (t.y + BODY.shoulderY), Math.max(0.5, Math.hypot(pdx, pdz)));
    }
    // arms: swing opposite the legs, elbows bend more as the pace rises
    const panic = this.state === 'flee';
    const armK = (1.25 + run * 1.1) * (entity ? 0.1 : 1);
    const tgt = {
      upperArmL: { a: clamp(-zR * armK, -1.2, 0.9) - run * 0.15, r: 0.07 + run * 0.1 },
      upperArmR: { a: clamp(-zL * armK, -1.2, 0.9) - run * 0.15, r: -0.07 - run * 0.1 },
      foreArmL: { a: -(0.14 + Math.min(speed, 1.5) * 0.2 + run * 1.05) * (entity ? 0 : 1) + Math.min(0, zR * 0.6), r: 0 },
      foreArmR: { a: -(0.14 + Math.min(speed, 1.5) * 0.2 + run * 1.05) * (entity ? 0 : 1) + Math.min(0, zL * 0.6), r: 0 },
      head: { a: -P.torso.rotation.x * 0.7 + (zombie ? 0.2 : 0) - this.aimPitch * aimK * 0.6, r: this.lookYaw - twist },
    };
    if (zombie) {
      // arms reach out in front; a swing raises them and rakes down
      const wind = this.swingAt > 0 ? clamp(1 - (this.swingAt - now) / 0.32, 0, 1) : 0;
      const claw = this.state === 'attack' ? Math.sin(now * 8) * 0.25 : 0;
      tgt.upperArmL.a = -1.35 + claw + zR * 0.3 - wind * 0.6; tgt.upperArmL.r = 0.12;
      tgt.upperArmR.a = -1.35 - claw + zL * 0.3 - wind * 0.6; tgt.upperArmR.r = -0.12;
      tgt.foreArmL.a = -0.25 - wind * 0.4; tgt.foreArmR.a = -0.25 - wind * 0.4;
    }
    if (this.mind && g.friends) g.friends.pose(this, tgt, now);
    for (const n of ARM_LIMBS) {
      const L = this.limb[n];
      const T = tgt[n];
      const K = n === 'head' ? 80 : n.startsWith('fore') ? 120 : 90;
      const Cd = n === 'head' ? 12 : 11;
      if (n.startsWith('upper')) {
        L.w += _a.z * 0.04;
        L.rw -= _a.x * 0.04 * (n === 'upperArmL' ? 1 : -1);
        if (panic && Math.random() < dt * 3) { L.w -= rand(2, 6); L.rw += (n === 'upperArmL' ? 1 : -1) * rand(1, 4); }
      }
      L.w += (K * (T.a - L.a) - Cd * L.w) * dt;
      L.rw += (K * (T.r - L.r) - Cd * L.rw) * dt;
      L.a = clamp(L.a + L.w * dt, -2.6, 2.6);
      L.r = clamp(L.r + L.rw * dt, -2.95, 2.95);
    }
    if (!this.limpArm.L) {
      P.upperArmL.rotation.set(this.limb.upperArmL.a, 0, Math.max(0.02, this.limb.upperArmL.r));
      P.foreArmL.rotation.set(Math.min(0, this.limb.foreArmL.a), 0, 0);
    }
    if (!this.limpArm.R) {
      P.upperArmR.rotation.set(this.limb.upperArmR.a, 0, Math.min(-0.02, this.limb.upperArmR.r));
      P.foreArmR.rotation.set(Math.min(0, this.limb.foreArmR.a), 0, 0);
    }
    if (this.behavior === 'tpose') {
      for (const side of ['L', 'R']) {
        if (this.limpArm[side]) continue;
        P['upperArm' + side].rotation.set(0, 0, (side === 'L' ? 1 : -1) * Math.PI / 2);
        P['foreArm' + side].rotation.set(0, 0, 0);
      }
    }
    P.head.rotation.set(this.limb.head.a, this.limb.head.r, this.look.headTilt || 0);
    if (aimK > 0.001) this.holdGun(aimK, dt); else if (this.club && this.club.h.parent) this.holdClub(dt);
    if (this.poseBlend) this.applyPoseBlend(dt);
    this.root.updateMatrixWorld(true);
    this.updateLimpArms();
    this.syncColliders();
    this.updateGun(dt);
    // open wounds keep bleeding (and draining health) while the NPC is on its feet
    if (this.wounds.length) this.updateWounds(dt);
    if (this.health <= 0) {
      this.groansLeft = Math.floor(rand(1, 3));
      this.groanAt = now + rand(0.6, 1.4);
      this.toRagdoll('bleed');
      return;
    }
    // too much blood lost to stay standing: the legs fold and the body drops, still conscious
    if (!this.behavior && this.health < 14 && this.wounds.some((w) => w.bleed > 0)) {
      this.toRagdoll('faint', { living: true });
      return;
    }
    if (this.groansLeft > 0 && now > this.groanAt) {
      this.groansLeft--;
      this.groanAt = now + rand(1.8, 3.6);
      P.head.getWorldPosition(_c);
      playVoice(g, _c, this.voice, 'groan', 0.6);
    }
  }

  /* ------------------------------- loose (shot) arms ------------------------------------- */

  /** Shoulder frame (torso orientation at the shoulder pivot) relative to the root. */
  shoulderFrame(side, out) {
    _hm.copy(this.root.matrixWorld).invert();
    const U = this.parts['upperArm' + side];
    out.multiplyMatrices(_hm, this.parts.torso.matrixWorld).multiply(_hm3.makeTranslation(U.position.x, U.position.y, U.position.z));
    return out;
  }

  /** Turn an arm into two jointed rigid bodies hanging from the shoulder: it swings, flops and collides for real. */
  makeLimpArm(side) {
    if (this.limpArm[side]) return this.limpArm[side];
    const g = this.game;
    const { RAPIER, world } = g;
    const P = this.parts;
    const Un = 'upperArm' + side, Fn = 'foreArm' + side;
    this.root.updateMatrixWorld(true);
    const tq = P.torso.getWorldQuaternion(new THREE.Quaternion());
    const pivot = P[Un].getWorldPosition(new THREE.Vector3());
    const lim = side === 'L' ? { z: [-0.05, 1.7], x: [-2.6, 0.8] } : { z: [-1.7, 0.05], x: [-2.6, 0.8] };
    const az = clamp(P[Un].rotation.z, lim.z[0] + 0.02, lim.z[1] - 0.02);
    const ax = clamp(P[Un].rotation.x, lim.x[0] + 0.02, lim.x[1] - 0.02);
    const ek = clamp(P[Fn].rotation.x, -2.3, 0.0);
    const linkQ = tq.clone().multiply(_lq.setFromAxisAngle(Z_AXIS, az));
    const upQ = linkQ.clone().multiply(_lq.setFromAxisAngle(X_AXIS, ax));
    const foQ = upQ.clone().multiply(_lq.setFromAxisAngle(X_AXIS, ek));
    const elbow = new THREE.Vector3(0, PARTS[Fn].pivot[1] - PARTS[Un].pivot[1], 0).applyQuaternion(upQ).add(pivot);
    const v = this.body.linvel();
    const groups = igroups(GROUP.RAGDOLL, GROUP.STATIC | GROUP.PROP | GROUP.PLAYER | GROUP.DEBRIS);
    const mk = (n, q, at) => {
      const D = PARTS[n];
      const c = new THREE.Vector3(...D.c).applyQuaternion(q).add(at);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(c.x, c.y, c.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setLinvel(v.x, v.y, v.z).setLinearDamping(0.2).setAngularDamping(1.0));
      const hx = D.s[0] * 0.47, hy = D.s[1] * 0.47, hz = D.s[2] * 0.47;
      const col = world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setDensity(D.mass / (8 * hx * hy * hz))
        .setFriction(0.6).setRestitution(0.05).setCollisionGroups(groups), body);
      g.colliderInfo.set(col.handle, { type: 'npc', npc: this, part: n });
      return { body, col };
    };
    const up = mk(Un, upQ, pivot);
    const fo = mk(Fn, foQ, elbow);
    const anchor = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(pivot.x, pivot.y, pivot.z).setRotation({ x: tq.x, y: tq.y, z: tq.z, w: tq.w }));
    const link = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pivot.x, pivot.y, pivot.z).setRotation({ x: linkQ.x, y: linkQ.y, z: linkQ.z, w: linkQ.w })
      .setLinvel(v.x, v.y, v.z)
      .setAdditionalMassProperties(0.3, ZERO, { x: 0.004, y: 0.004, z: 0.004 }, { x: 0, y: 0, z: 0, w: 1 }));
    const local = (body, q, w) => {
      const tr = body.translation();
      const l = new THREE.Vector3(w.x - tr.x, w.y - tr.y, w.z - tr.z).applyQuaternion(q.clone().invert());
      return { x: l.x, y: l.y, z: l.z };
    };
    const rev = (A, B, a1, a2, axis, lo, hi) => {
      const j = world.createImpulseJoint(RAPIER.JointData.revolute(a1, a2, axis), A, B, true);
      j.setContactsEnabled(false);
      j.setLimits(lo, hi);
      j.configureMotorVelocity(0, 0.04);
      return j;
    };
    rev(anchor, link, ZERO, ZERO, { x: 0, y: 0, z: 1 }, lim.z[0], lim.z[1]);
    rev(link, up.body, ZERO, local(up.body, upQ, pivot), { x: 1, y: 0, z: 0 }, lim.x[0], lim.x[1]);
    rev(up.body, fo.body, local(up.body, upQ, elbow), local(fo.body, foQ, elbow), { x: 1, y: 0, z: 0 }, -2.3, 0.02);
    for (const hb of this.hitboxes) if (hb.part === Un || hb.part === Fn) { hb.off = true; hb.col.setEnabled(false); }
    this.limp.add(Un); this.limp.add(Fn);
    const la = { anchor, link, upper: up.body, fore: fo.body, cols: [up.col, fo.col] };
    this.limpArm[side] = la;
    this.shoulderFrame(side, this.shoulderRel[side]);
    if (side === 'R' && this.gun) this.dropGun();
    return la;
  }

  /** Record the shoulder frames for the anchors and pose the visual arms from their rigid bodies. */
  updateLimpArms() {
    const P = this.parts;
    for (const side of ['L', 'R']) {
      const la = this.limpArm[side];
      if (!la) continue;
      this.shoulderFrame(side, this.shoulderRel[side]);
      P.torso.getWorldQuaternion(_lq2).invert();
      const ur = la.upper.rotation();
      _lq.set(ur.x, ur.y, ur.z, ur.w);
      P['upperArm' + side].quaternion.copy(_lq2).multiply(_lq);
      const fr = la.fore.rotation();
      _lq2.set(fr.x, fr.y, fr.z, fr.w);
      P['foreArm' + side].quaternion.copy(_lq.invert()).multiply(_lq2);
    }
  }

  removeLimpArms() {
    const g = this.game;
    for (const side of ['L', 'R']) {
      const la = this.limpArm[side];
      if (!la) continue;
      for (const c of la.cols) g.colliderInfo.delete(c.handle);
      for (const b of [la.fore, la.upper, la.link, la.anchor]) if (b.isValid()) g.world.removeRigidBody(b);
      this.limpArm[side] = null;
    }
  }

  /* ----------------------------------- firearms ------------------------------------------ */

  /**
   * Both hands on the weapon. The gun is placed first (pistol pushed out on the centre line, long
   * gun shouldered on the right), then each arm is solved to its own grip: trigger hand on the
   * grip, support hand wrapped round the pistol hand or under the handguard.
   */
  holdGun(k, dt) {
    const P = this.parts, W = NPC_GUNS[this.armedType], gun = this.gun;
    this.gunKick = (this.gunKick || 0) * Math.exp(-dt * 14);
    const T = P.torso;
    const pitch = clamp(this.aimPitch, -0.9, 0.9);
    const fwd = _hd.set(0, Math.sin(pitch), Math.cos(pitch)), up = _hu.set(0, Math.cos(pitch), -Math.sin(pitch));
    // shoulder line in root space
    const SR = _hsR.copy(P.upperArmR.position).applyQuaternion(T.quaternion).add(T.position);
    const SL = _hsL.copy(P.upperArmL.position).applyQuaternion(T.quaternion).add(T.position);
    const kick = this.gunKick;
    const grip = _hg.addVectors(SR, SL).multiplyScalar(0.5);
    if (W.long) { grip.x = SR.x * 0.50; grip.addScaledVector(up, -0.055).addScaledVector(fwd, 0.31 - kick * 0.05); grip.z += SR.z * 0.4; }
    else { grip.x = -0.035; grip.addScaledVector(up, 0.03 + kick * 0.035).addScaledVector(fwd, 0.565 - kick * 0.05); }
    // support hand
    const sup = _hs2.copy(grip);
    if (W.long) {
      sup.addScaledVector(fwd, gun ? gun.support : 0.3).addScaledVector(up, (gun ? gun.supportY : 0) - 0.035); sup.x += 0.012;
      const reach = sup.distanceTo(SL);
      if (reach > 0.655) sup.addScaledVector(fwd, -Math.min(0.14, (reach - 0.655) * 1.35));
    } else { sup.x += 0.082; sup.addScaledVector(up, -0.022).addScaledVector(fwd, 0.012); }
    if (!this.limpArm.R) this.solveArm('R', SR, grip, _hpole.set(-0.35, -1, -0.1), k);
    if (!this.limpArm.L) this.solveArm('L', SL, sup, _hpole.set(0.35, -1, -0.1), k);
    if (gun && !this.limpArm.R) {
      _hm3.makeBasis(fwd, up, _hx.crossVectors(fwd, up));
      _ha1.setFromRotationMatrix(_hm3);
      if (kick > 0.01) _ha1.multiply(_ha2.setFromAxisAngle(Z_AXIS, kick * (W.long ? 0.05 : 0.16)));
      _ha2.copy(T.quaternion).multiply(P.upperArmR.quaternion).multiply(P.foreArmR.quaternion).invert().multiply(_ha1);
      gun.holder.quaternion.copy(gun.rest).slerp(_ha2, k);
    }
  }

  /**
   * A bat, hammer or axe in both hands. The tool is laid out first: carried slanted across the chest, drawn back over
   * the right shoulder, then swung through to where the target is. Each arm is then solved to its own place on the handle.
   */
  holdClub(dt) {
    const P = this.parts, T = P.torso, C = this.club, SR = _hsR.copy(P.upperArmR.position).applyQuaternion(T.quaternion).add(T.position), SL = _hsL.copy(P.upperArmL.position).applyQuaternion(T.quaternion).add(T.position), my = (SR.y + SL.y) / 2, mz = (SR.z + SL.z) / 2;
    const want = C.swing ?? -1, low = clamp(C.low || 0, 0, 1), over = C.over; C.k ??= -1; C.ready = (C.ready || 0) + ((C.up ? 1 : 0) - (C.ready || 0)) * Math.min(1, dt * 7);
    // where the upper hand is and which way the head of the tool points, at each moment of the blow
    const at = (p, d) => { C.p ||= new THREE.Vector3(); C.d ||= new THREE.Vector3(0, 1, 0); return [p, d]; }, A = at([-0.07, -0.30, 0.27], [-0.34, 0.86, 0.38]), B = at([-0.17, -0.10, 0.25], [-0.30, 0.92, -0.25]), W = over ? at([-0.08, 0.16, 0.16], [-0.16, 0.42, -0.89]) : at([-0.26, 0.02, 0.10], [-0.52, 0.36, -0.77]), H = over ? at([-0.01, -0.12 - low * 0.26, 0.46], [0.02, 0.10 - low * 0.72, 0.99]) : at([0.02, -0.12 - low * 0.28, 0.44], [0.14, -0.08 - low * 0.62, 0.98]), F = over ? at([0.02, -0.40 - low * 0.12, 0.36], [0.06, -0.86, 0.50]) : at([0.17, -0.24 - low * 0.12, 0.30], [0.86, -0.20 - low * 0.2, 0.46]);
    const mix = (a, b, t) => { const s = t * t * (3 - 2 * t); return [a[0].map((v, i) => v + (b[0][i] - v) * s), a[1].map((v, i) => v + (b[1][i] - v) * s)]; }, idle = mix(A, B, C.ready);
    let Q; if (want < 0) Q = idle; else if (want < 0.38) Q = mix(idle, W, want / 0.38); else if (want < 0.54) Q = mix(W, H, (want - 0.38) / 0.16); else if (want < 0.70) Q = mix(H, F, (want - 0.54) / 0.16); else Q = mix(F, idle, Math.min(1, (want - 0.70) / 0.30));
    const g = _hg.set((SR.x + SL.x) / 2 + Q[0][0], my + Q[0][1], mz + Q[0][2]), d = _hd.set(Q[1][0], Q[1][1], Q[1][2]).normalize(), s2 = _hs2.copy(g).addScaledVector(d, -C.gap);
    // short arms: pull the grip in until both hands reach
    for (let i = 0; i < 3; i++) { for (const S of [SR, SL]) { const h = S === SR ? g : s2, v = _hv1.subVectors(h, S), L = v.length(); if (L > 0.645) { const m = 0.645 / L - 1; v.multiplyScalar(m); g.add(v); s2.add(v); } } }
    const R = !this.limpArm.R, Lf = !this.limpArm.L; if (R) this.solveArm('R', SR, g, _hpole.set(-0.55, -0.8, -0.2), 1); if (Lf) this.solveArm('L', SL, s2, _hpole.set(0.55, -0.8, -0.1), 1);
    // the tool: its handle along d, its striking face turned into the swing
    const fx = _hx.set(over ? 0 : 1, over ? -1 : -0.1, over ? 0.15 : 0.35); fx.addScaledVector(d, -fx.dot(d)); if (fx.lengthSq() < 1e-4) fx.set(1, 0, 0).addScaledVector(d, -d.x); fx.normalize(); const fz = _hv2.crossVectors(fx, d).normalize(); _hm3.makeBasis(fx, d, fz); _ha1.setFromRotationMatrix(_hm3);
    _ha2.copy(T.quaternion).multiply(P.upperArmR.quaternion).multiply(P.foreArmR.quaternion).invert().multiply(_ha1); C.h.quaternion.copy(_ha2);
  }

  /** Two-bone arm: palm to a point in root space, elbow toward the pole, blended in by k. */
  solveArm(side, S, target, pole, k) {
    const U = 0.33, F = 0.342;
    const Up = this.parts['upperArm' + side], Fo = this.parts['foreArm' + side];
    const dir = _hv1.subVectors(target, S);
    const d = clamp(dir.length(), 0.18, U + F - 0.004);
    dir.normalize();
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const ca = clamp((U * U + d * d - F * F) / (2 * U * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
    const u = _hv2.copy(dir).multiplyScalar(ca).addScaledVector(pole, sa);          // upper arm direction
    const f = _hv3.copy(dir).multiplyScalar(d).addScaledVector(u, -U).normalize();  // forearm direction
    const bend = Math.acos(clamp(u.dot(f), -1, 1));
    const z = _hv4.copy(f).addScaledVector(u, -f.dot(u));
    if (z.lengthSq() < 1e-8) z.copy(pole).negate();
    z.normalize();
    const y = u.negate();
    _hm3.makeBasis(_hx.crossVectors(y, z), y, z);
    _ha1.setFromRotationMatrix(_hm3);
    _ha2.copy(this.parts.torso.quaternion).invert().multiply(_ha1);
    Up.quaternion.slerp(_ha2, k);
    Fo.rotation.set(Fo.rotation.x + (-bend - Fo.rotation.x) * k, 0, 0);
  }

  equipGun() {
    const ws = this.game.weapons;
    if (!ws) return;
    let W = NPC_GUNS[this.armedType];
    if (this.customGun) W = ws.npcGunStats(this.customGun, W);
    const built = ws.buildNPCGun(W.model);
    const holder = new THREE.Group();
    const inner = new THREE.Group();
    holder.add(inner);
    inner.add(built.model);
    // hold the pistol grip in the hand: muzzle along the forearm, top of the gun facing up
    built.model.position.copy(built.A.grip.position).negate();
    _hm3.makeBasis(_lv.set(0, -1, 0), _hp.set(0, 0, 1), _hc.set(-1, 0, 0));
    holder.quaternion.setFromRotationMatrix(_hm3);
    holder.position.set(0, -0.342, 0.0);
    holder.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    holder.visible = false;
    this.parts.foreArmR.add(holder);
    const sup = built.A.support ? built.A.support.position : null, gp = built.A.grip.position;
    this.gun = { holder, muzzle: built.A.muzzle, W, rest: holder.quaternion.clone(), support: sup ? sup.x - gp.x : 0.3, supportY: sup ? sup.y - gp.y : 0 };
  }

  dropGun() {
    const gun = this.gun;
    if (!gun) return;
    this.gun = null;
    this.gunDropped = true;
    if (!gun.holder.visible) { gun.holder.removeFromParent(); return; }
    const v = this.body ? this.body.linvel() : { x: 0, y: 0, z: 0 };
    this.mgr.dropGun(gun.holder, v);
  }

  updateGun(dt) {
    if (!this.armedType) return;
    const g = this.game;
    const now = g.simTime;
    const goal = this.limpArm.R || this.gunDropped ? 0 : this.drawGoal;
    if (goal > 0 && !this.gun) {
      this.equipGun();
      if (!this.net) { this.parts.head.getWorldPosition(_c); playVoice(g, _c, this.voice, 'grunt', 0.9); }
    }
    this.drawT = clamp(this.drawT + (goal ? dt / 0.55 : -dt / 0.8), 0, 1);
    if (!this.gun) return;
    this.gun.holder.visible = this.drawT > 0.3;
    if (this.drawT < 0.97 || this.net) return;
    // zombies are fair game; the player only once they have shot someone
    const foe = this.foe;
    const hostile = foe ? true : this.hunt ? !g.player.dead : !(this.mind && (this.mind.friend || this.mind.standoff)) && now < this.mgr.playerHostileUntil && g.settings.npcReturnFire !== false && !g.player.dead;
    const key = foe || (hostile ? 'player' : null);
    if (key && key !== this.wasHostile) { this.fireCd = Math.max(this.fireCd, foe ? rand(0.3, 0.7) : rand(0.8, 1.6)); this.losT = 0; }
    this.wasHostile = key;
    this.fireCd -= dt;
    if (!hostile || (foe && (!foe.body || !foe.body.isValid()))) return;
    this.losT -= dt;
    if (this.losT <= 0) { this.losT = 0.3; this.los = this.checkLOS(foe); }
    if (!this.los || this.fireCd > 0) return;
    if (Math.abs(wrapAngle(this.yawTarget - this.yaw)) > 0.3) return;
    const W = this.gun.W;
    this.fireAt(foe);
    if (this.burstLeft > 1) { this.burstLeft--; this.fireCd = W.rof; }
    else { this.burstLeft = randi(W.burst[0], W.burst[1]); this.fireCd = rand(W.gap[0], W.gap[1]); }
  }

  /** Clear line from the eyes to the target (a zombie NPC, or the player when foe is null). */
  checkLOS(foe = null) {
    const g = this.game;
    const t = this.body.translation();
    const ray = this.mgr.shotRay;
    ray.origin.x = t.x; ray.origin.y = t.y + 1.55; ray.origin.z = t.z;
    let tx, ty, tz;
    const far = !foe && g.player.puppet;
    if (foe) { const z = foe.body.translation(); tx = z.x; ty = z.y + (foe.prop ? 0 : 1.1); tz = z.z; }
    else { const p = g.player.position; tx = p.x; ty = p.y + 1.3; tz = p.z; }
    _lv.set(tx - t.x, ty - (t.y + 1.55), tz - t.z);
    const d = _lv.length();
    _lv.divideScalar(d);
    ray.dir.x = _lv.x; ray.dir.y = _lv.y; ray.dir.z = _lv.z;
    const hit = g.world.castRay(ray, d + 1, true, undefined, foe || far ? this.mgr.shotGroups : this.mgr.losGroups, undefined, this.body);
    if (!hit) return false;
    const info = g.colliderInfo.get(hit.collider.handle);
    if (foe && foe.prop) return !!info && info.prop === foe.prop;
    return foe ? !!info && info.npc === foe : far ? !!info && info.npc === far : info?.type === 'player';
  }

  fireAt(foe = null) {
    const g = this.game;
    const ws = g.weapons;
    const W = this.gun.W;
    this.gunKick = 1;
    this.root.updateMatrixWorld(true);
    const m = this.gun.muzzle.getWorldPosition(new THREE.Vector3());
    let p, tSpeed;
    if (foe) {
      const z = foe.body.translation(), zv = foe.body.linvel();
      p = { x: z.x, y: z.y, z: z.z };
      tSpeed = Math.hypot(zv.x, zv.z);
    } else {
      p = g.player.position;
      tSpeed = g.player.speed;
    }
    // aiming error grows with range: a fair share of rounds go past (steadier against slow zombies)
    const dist0 = m.distanceTo(_lv.set(p.x, p.y, p.z));
    const err = (foe ? 0.1 : 0.18) + dist0 * (foe ? 0.012 : 0.022);
    const aimAt = new THREE.Vector3(p.x + rand(-err, err), p.y + (foe && foe.prop ? 0 : rand(foe ? 1.0 : 0.9, foe ? 1.6 : 1.5)) + rand(-err, err) * 0.5, p.z + rand(-err, err));
    const base = aimAt.sub(m);
    const dist = base.length();
    base.normalize();
    const spread = W.spread + Math.min(0.05, tSpeed * 0.006) + dist * 0.0012;
    const right = new THREE.Vector3(-base.z, 0, base.x).normalize();
    const up = new THREE.Vector3().crossVectors(right, base);
    const ray = this.mgr.shotRay;
    for (let k = 0; k < W.pellets; k++) {
      const r = spread * Math.sqrt(Math.random()), th = Math.random() * Math.PI * 2;
      const dir = base.clone().addScaledVector(right, Math.cos(th) * r).addScaledVector(up, Math.sin(th) * r).normalize();
      ray.origin.x = m.x; ray.origin.y = m.y; ray.origin.z = m.z;
      ray.dir.x = dir.x; ray.dir.y = dir.y; ray.dir.z = dir.z;
      const hit = g.world.castRayAndGetNormal(ray, 150, true, undefined, this.mgr.shotGroups, undefined, this.body);
      const toi = hit ? (hit.timeOfImpact ?? hit.toi) : 150;
      const point = m.clone().addScaledVector(dir, toi);
      if (k === 0 || Math.random() < 0.35) ws.tracer(m, point);
      if (!hit) continue;
      const info = g.colliderInfo.get(hit.collider.handle);
      const normal = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z);
      if (!info) continue;
      if (info.type === 'player') {
        g.player.hurt(W.damage * clamp(1.25 - toi / 60, 0.5, 1), m, 'gunshot');
      } else if (info.type === 'npc' || info.type === 'ragdoll') {
        this.mgr.onBulletHit(info, { point, dir, normal, impulse: 12, power: 0.7, damage: W.npcDamage * clamp(1.2 - toi / 80, 0.6, 1), byNPC: true, from: m, silentVoice: W.pellets > 1, pellets: W.pellets || 1, reach: toi });
      } else if (info.type === 'prop') {
        info.prop.body.applyImpulseAtPoint({ x: dir.x * 14, y: dir.y * 14, z: dir.z * 14 }, { x: point.x, y: point.y, z: point.z }, true);
        const D = g.destruction, pr = info.prop;
        if (!(D && D.on && !pr.meta?.explosive && D.hit(pr, { point, dir, joules: W.joules || W.npcDamage * 26, pellet: W.pellets > 1 }))) ws.impactFX(point, normal, dir, pr.surface || 'wood');
        if (g.tools) g.tools.damageProp(pr, W.npcDamage, point);
      } else if (info.type === 'static') {
        ws.bulletHole(point, normal, info.surface);
        ws.impactFX(point, normal, dir, info.surface);
      }
    }
    ws.npcShotFX(W.sound, m, base); if (g.net.on) g.net.npcShot(this, W.sound, m, _lv.copy(m).addScaledVector(base, foe || g.player ? Math.min(120, dist0 + 3) : 40));
  }

  /* --------------------------------- damage & reactions ---------------------------------- */

  /**
   * Apply a bullet's damage to the hit zone. Returns true if the hit is fatal.
   * Head: always lethal. Torso: full damage to the vital pool. Limbs: 0.35x to the vital pool
   * and never fatal on impact (bleeding can still finish the NPC), full damage to the limb pool.
   */
  takeDamage(part, hit) {
    if (this.boss && this.boss.damage) return this.boss.damage(part, hit);
    const zone = ZONE_OF[part] || 'torso';
    const dmg = hit.damage ?? 30;
    const dull = hit.blunt && !hit.edge;
    if (zone === 'head') { this.health -= dmg * ZONE_MULT.head; return !dull || this.health <= 0; }
    if (zone === 'torso') { this.health -= dmg; return this.health <= 0; }
    this.limbHp[zone] -= dmg;
    this.health = Math.max(Math.min(this.health, 1), this.health - dmg * ZONE_MULT[zone]);
    return false;
  }

  /**
   * Non-lethal hit on a standing NPC. Nothing is animated: the bullet's momentum goes into the
   * body at the point of impact, a shot arm becomes a loose physical limb, and a shot leg drops
   * the body to the ground as a conscious ragdoll.
   */
  reactToHit(part, hit) {
    const cut = !hit.blunt || !!hit.edge, hard = (hit.power || 0) > 0.95;
    const g = this.game; if (this.boss) { this.stun = Math.max(this.stun, 0.06); if (g.simTime - this.lastHitTime > 0.5) playVoice(g, hit.point, this.voice, 'grunt', 0.5); this.lastHitTime = g.simTime; return; }
    const now = g.simTime;
    const zone = ZONE_OF[part] || 'torso';
    const dmg = hit.damage ?? 30;
    const first = now !== this.lastHitTime;
    this.lastHitTime = now;
    const k = (first ? 1 : 0.35) * clamp(dmg / 30, 0.5, 2);
    const b = this.body;
    const m = b.mass();
    this.threat.copy(hit.from || g.player.position);
    const side = part.endsWith('L') ? 'L' : 'R';
    const undead = this.behavior === 'zombie' || this.behavior === 'entity';
    const d = hit.dir;
    const P = { x: hit.point.x, y: hit.point.y, z: hit.point.z };
    if (zone === 'leftArm' || zone === 'rightArm') {
      if (cut || this.limbHp[zone] <= 0) {
        const la = this.makeLimpArm(side);
        const tb = part.startsWith('upper') ? la.upper : la.fore;
        const J = hit.impulse * 0.4 * (first ? 1 : 0.5);
        tb.applyImpulseAtPoint({ x: d.x * J, y: d.y * J, z: d.z * J }, P, true);
      }
      const Jb = 0.3 * m * k;
      b.applyImpulseAtPoint({ x: d.x * Jb, y: 0, z: d.z * Jb }, P, true);
      this.stun = Math.max(this.stun, 0.35);
      if (cut) this.addWound(part, hit.point, 1.0);
    } else if (zone === 'leftLeg' || zone === 'rightLeg') {
      if (!undead || this.limbHp[zone] <= 0) {
        // the leg is knocked out from under them: the body drops under gravity
        // a blow that does not break it only takes it away for a moment
        if (cut || this.limbHp[zone] <= 0) { this.limp.add('thigh' + side); this.limp.add('shin' + side); } else this.daze = now + rand(1.5, 3);
        this.toRagdoll('leg', { living: true });
        const rb = this.ragdoll.parts[part].body;
        const J = hit.impulse * 1.3;
        rb.applyImpulseAtPoint({ x: d.x * J, y: d.y * J * 0.5, z: d.z * J }, P, true);
        if (cut) this.addWound(part, hit.point, 1.0);
      } else {
        const Jb = 0.4 * m * k;
        b.applyImpulseAtPoint({ x: d.x * Jb, y: 0, z: d.z * Jb }, P, true);
        this.stun = Math.max(this.stun, 0.5);
        if (cut) this.addWound(part, hit.point, 1.0);
      }
    } else {
      // centre mass: the full shove at the impact point; the balance reflex is briefly knocked out
      const Jb = 0.6 * m * k;
      b.applyImpulseAtPoint({ x: d.x * Jb, y: 0, z: d.z * Jb }, P, true);
      this.stun = Math.max(this.stun, zone === 'head' ? 1.2 : 0.6);
      if (cut || hard || zone === 'head') this.addWound(part, hit.point, cut ? 1.6 : 0.5);
    }
    if (first) {
      fleshSound(g, hit.point, Math.min(1.2, 0.5 + hit.power * 0.4));
      { const k = Math.random(); playVoice(g, hit.point, this.voice, k < 0.35 ? 'scream' : k < 0.8 ? 'hit' : 'grunt', 1); }
      if (this.behavior !== 'entity') {
        this.groansLeft = Math.min(5, this.groansLeft + (zone === 'torso' ? 2 : 1) + (Math.random() < 0.6 ? 1 : 0));
        this.groanAt = Math.min(this.groanAt > now ? this.groanAt : Infinity, now + rand(0.5, 1.1));
      }
    }
  }

  /** Hit on a downed, still-conscious NPC. Returns true if it was fatal. */
  hitWhileDown(part, hit) {
    const fatal = this.takeDamage(part, hit);
    const zone = ZONE_OF[part];
    if ((zone === 'leftArm' || zone === 'rightArm' || zone === 'leftLeg' || zone === 'rightLeg') && (!hit.blunt || hit.edge || this.limbHp[zone] <= 0)) {
      const s = part.endsWith('L') ? 'L' : 'R';
      for (const n of zone.endsWith('Arm') ? ['upperArm' + s, 'foreArm' + s] : ['thigh' + s, 'shin' + s]) this.limp.add(n);
    }
    if (fatal || this.health <= 0) this.die();
    return fatal;
  }

  /* ------------------------------------ ragdoll ------------------------------------------ */

  /**
   * Hand the body over to physics. With living = true the joints keep muscle tone (position
   * motors) and the NPC stays conscious on the ground, bleeding, until it dies.
   */
  toRagdoll(reason, { living = false } = {}) {
    if (!this.alive) return;
    const g = this.game; if (this.net && !this.net.fall) { g.net.topple(this, reason); return; } if (this.boss && this.boss.knock) { this.boss.knock(reason); return; }
    const { RAPIER, world } = g;
    if (this.seat) g.ride.unseat(this, true);
    if (this.satOn) g.crowd.rise(this, true);
    this.alive = false;
    this.living = living;
    this.deathTime = g.simTime;
    if (this.gun) this.dropGun();
    this.root.updateMatrixWorld(true);
    this.updateLimpArms();
    this.root.updateMatrixWorld(true);
    const lin = this.body.linvel(), ang = this.body.angvel();
    const bt = this.body.translation(), br = this.body.rotation();
    _q.set(br.x, br.y, br.z, br.w);
    const com = _c.set(0, BODY.torsoY, 0).applyQuaternion(_q).add(_a.set(bt.x, bt.y, bt.z)).clone();
    // loose arms hand over their own motion
    const armVel = {};
    for (const side of ['L', 'R']) {
      const la = this.limpArm[side];
      if (!la) continue;
      for (const [n, body] of [['upperArm' + side, la.upper], ['foreArm' + side, la.fore]]) armVel[n] = { l: { ...body.linvel() }, a: { ...body.angvel() } };
    }
    this.removeLimpArms();
    for (const c of this.colliders) g.colliderInfo.delete(c.handle);
    this.colliders.length = 0;
    world.removeRigidBody(this.body);
    this.body = null;
    const rd = { parts: {}, joints: [], links: [], motors: [], home: {} };
    this.ragdoll = rd;
    this.reason = reason;
    this.rise = null; this.riseWait = 0; this.riseTries = 0; this.poseBlend = null;
    const groups = igroups(GROUP.RAGDOLL, GROUP.STATIC | GROUP.PLAYER | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP | GROUP.DEBRIS);
    // world pose of every part, then orientations re-expressed through the joint chains so each
    // joint starts exactly inside its limits (no snapping on the first step)
    const W = {};
    for (const n of PHYS_PARTS) {
      const grp = this.parts[n];
      W[n] = { p: grp.getWorldPosition(new THREE.Vector3()), q: grp.getWorldQuaternion(new THREE.Quaternion()) };
    }
    const Q = { torso: W.torso.q.clone() };
    const swing = {};
    const ball = (n) => {
      const lim = LIM[n];
      _qi.copy(Q.torso).invert().multiply(W[n].q);
      let ax, az;
      if (lim.up) {
        _b.set(0, 1, 0).applyQuaternion(_qi);
        ax = Math.asin(clamp(_b.z, -1, 1)); az = Math.atan2(-_b.x, _b.y);
      } else {
        _b.set(0, -1, 0).applyQuaternion(_qi);
        ax = Math.asin(clamp(-_b.z, -1, 1)); az = Math.atan2(_b.x, -_b.y);
      }
      az = clamp(az, lim.z[0] + 0.01, lim.z[1] - 0.01);
      ax = clamp(ax, lim.x[0] + 0.01, lim.x[1] - 0.01);
      const link = Q.torso.clone().multiply(_gq.setFromAxisAngle(Z_AXIS, az));
      Q[n] = link.clone().multiply(_gq.setFromAxisAngle(X_AXIS, ax));
      swing[n] = link;
    };
    const hinge = (parent, n, lo, hi) => {
      _qi.copy(W[parent].q).invert().multiply(W[n].q);
      _b.set(0, -1, 0).applyQuaternion(_qi);
      const k = clamp(Math.atan2(-_b.z, -_b.y), lo + 0.01, hi - 0.01);
      Q[n] = Q[parent].clone().multiply(_gq.setFromAxisAngle(X_AXIS, k));
    };
    for (const n of ['head', 'upperArmL', 'upperArmR', 'thighL', 'thighR']) ball(n);
    hinge('upperArmL', 'foreArmL', ...HINGE.foreArmL);
    hinge('upperArmR', 'foreArmR', ...HINGE.foreArmR);
    hinge('thighL', 'shinL', ...HINGE.shinL);
    hinge('thighR', 'shinR', ...HINGE.shinR);
    const velAt = (p) => {
      _b.copy(p).sub(com);
      return { x: lin.x + ang.y * _b.z - ang.z * _b.y, y: lin.y + ang.z * _b.x - ang.x * _b.z, z: lin.z + ang.x * _b.y - ang.y * _b.x };
    };
    for (const n of PHYS_PARTS) {
      const P = PARTS[n];
      const grp = this.parts[n];
      const q = Q[n];
      const cOff = new THREE.Vector3(...P.c);
      const center = cOff.clone().applyQuaternion(q).add(W[n].p);
      const av = armVel[n];
      const lv = av ? av.l : velAt(center);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(center.x, center.y, center.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setLinvel(lv.x, lv.y, lv.z).setAngvel(av ? av.a : { x: ang.x, y: ang.y, z: ang.z })
        .setLinearDamping(0.08).setAngularDamping(n === 'torso' ? 0.6 : n === 'head' ? 1.2 : 0.9)
        .setCcdEnabled(true));
      const hx = P.s[0] * 0.47, hy = P.s[1] * 0.47, hz = P.s[2] * 0.47;
      const col = world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setDensity(P.mass / (8 * hx * hy * hz)).setFriction(0.85).setRestitution(0.05)
        .setCollisionGroups(groups).setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS), body);
      g.colliderInfo.set(col.handle, { type: 'ragdoll', npc: this, part: n });
      rd.home[n] = { parent: grp.parent, pos: grp.position.clone(), scale: grp.scale.clone() };
      g.scene.attach(grp);
      const floater = { body, half: Math.max(hx, hy, hz) * 0.7, buoy: n === 'torso' ? 1.45 : n === 'head' ? 1.2 : 1.1, drag: 1.6, wasIn: false, splash: P.mass / 12 };
      g.floaters.add(floater);
      rd.parts[n] = { body, grp, c: cOff, col, floater, q };
    }
    const anchorIn = (n, pivot) => {
      const B = rd.parts[n].body, t = B.translation();
      _qi.copy(rd.parts[n].q).invert();
      const v = new THREE.Vector3(pivot.x - t.x, pivot.y - t.y, pivot.z - t.z).applyQuaternion(_qi);
      return { x: v.x, y: v.y, z: v.z };
    };
    const rev = (A, B, a1, a2, axis, lo, hi, friction, part, ax) => {
      const j = world.createImpulseJoint(RAPIER.JointData.revolute(a1, a2, axis), A, B, true);
      j.setContactsEnabled(false);
      j.setLimits(lo, hi);
      if (friction > 0) j.configureMotorVelocity(0, friction);
      rd.joints.push(j);
      rd.motors.push({ j, part, ax, lo, hi, fric: friction, forced: false, f: rand(0.5, 1.3), ph: rand(0, 6.3) });
      return j;
    };
    // ball-and-socket joints with real cone limits: two hinges (abduction, then flexion)
    // chained through a tiny massive link body without a collider
    for (const n of ['head', 'upperArmL', 'upperArmR', 'thighL', 'thighR']) {
      const pivot = W[n].p, lq = swing[n], lim = LIM[n];
      const link = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pivot.x, pivot.y, pivot.z).setRotation({ x: lq.x, y: lq.y, z: lq.z, w: lq.w })
        .setLinvel(...Object.values(velAt(pivot)))
        .setAdditionalMassProperties(0.35, ZERO, { x: 0.004, y: 0.004, z: 0.004 }, { x: 0, y: 0, z: 0, w: 1 }));
      rd.links.push(link);
      rev(rd.parts.torso.body, link, anchorIn('torso', pivot), ZERO, { x: 0, y: 0, z: 1 }, lim.z[0], lim.z[1], FRIC[n][0], n, 'z');
      rev(link, rd.parts[n].body, ZERO, anchorIn(n, pivot), { x: 1, y: 0, z: 0 }, lim.x[0], lim.x[1], FRIC[n][1], n, 'x');
    }
    const hingeJoint = (a, b) => rev(rd.parts[a].body, rd.parts[b].body, anchorIn(a, W[b].p), anchorIn(b, W[b].p), { x: 1, y: 0, z: 0 }, HINGE[b][0], HINGE[b][1], FRIC[b], b, 'h');
    hingeJoint('upperArmL', 'foreArmL');
    hingeJoint('upperArmR', 'foreArmR');
    hingeJoint('thighL', 'shinL');
    hingeJoint('thighR', 'shinR');
    // the legs give: knees buckle forward and the torso tips, so the body folds instead of
    // balancing on locked legs (weaker when the muscles are still working)
    const fwd = _b.set(0, 0, 1).applyQuaternion(_q);
    const kk = living ? 0.6 : 1;
    const side = rand(-0.6, 0.6);
    for (const n of ['shinL', 'shinR']) {
      const tb = rd.parts[n].body.translation();
      rd.parts[n].body.applyImpulseAtPoint({ x: fwd.x * rand(1.2, 2.0) * kk, y: 0, z: fwd.z * rand(1.2, 2.0) * kk }, { x: tb.x, y: tb.y + 0.15, z: tb.z }, true);
    }
    const tt = rd.parts.torso.body;
    tt.applyImpulse({ x: (-fwd.x * rand(1, 3) + fwd.z * side * 2) * kk, y: -2 * kk, z: (-fwd.z * rand(1, 3) - fwd.x * side * 2) * kk }, true);
    // wounds taken while standing keep bleeding from the same spots on the ragdoll
    for (const w of this.wounds) {
      if (!w.alive) continue;
      w.alive = false;
      w.local.sub(rd.parts[w.part].c);
    }
    this.toneT = 0;
    this.nextStruggle = g.simTime + rand(1.2, 2.5);
    if (living) {
      this.groansLeft = Math.max(this.groansLeft, 2);
      this.groanAt = Math.min(this.groanAt, g.simTime + rand(0.4, 1));
    }
    g.scene.remove(this.root);
    this.mgr.onRagdoll(this);
    if (this.goreWait) { const L = this.goreWait; this.goreWait = null; for (const f of L) f(); }
  }

  /** Lose consciousness for good: the muscles let go and only joint friction remains. */
  die() {
    if (!this.living) return;
    this.living = false; if (this.game.friends && this.mind && this.mind.who !== 'zombie') this.game.friends.note('dead', { what: `It was ${this.mind.name}`, at: this.root.position.clone() });
    this.deathTime = this.game.simTime;
    if (this.ragdoll) for (const m of this.ragdoll.motors) this.relax(m);
    this.groansLeft = Math.random() < 0.5 ? 1 : 0;
    this.groanAt = this.game.simTime + rand(0.3, 0.9);
  }

  /** Let a joint go slack: back to plain friction. */
  relax(M) {
    if (M.forced) { M.j.configureMotorModel(MOTOR.accel); M.forced = false; }
    M.j.configureMotorVelocity(0, M.fric);
  }

  /** Muscle tone of a conscious body on the ground: joint motors pull toward a curled pose, with tremor and struggling. */
  updateMuscles(dt) {
    const g = this.game;
    const now = g.simTime;
    const rd = this.ragdoll;
    // shock: a wounded body down on the ground keeps fading even once the wounds clot. Who was only knocked over gets their breath back.
    if (this.behavior !== 'entity' && this.hurt && (this.wounds.length || this.health < 45)) this.health -= dt * 0.6;
    else if (!this.hurt && this.health < 70) this.health += dt * 3;
    if (this.health <= 0) { this.die(); return; }
    if (this.updateRise(dt)) return;
    const tone = clamp(this.health / 60, 0.15, 1) * (this.behavior === 'zombie' ? 1.25 : 1);
    this.toneT -= dt;
    if (this.toneT <= 0) {
      this.toneT = 0.08;
      for (const M of rd.motors) {
        if (this.limp.has(M.part)) { this.relax(M); continue; }
        if (!M.forced) { M.j.configureMotorModel(MOTOR.force); M.forced = true; }
        const T = TONE[M.part];
        const base = M.ax === 'h' ? T : T[M.ax];
        const tremor = Math.sin(now * M.f + M.ph) * 0.22 + Math.sin(now * M.f * 2.3 + M.ph * 1.7) * 0.08;
        const target = clamp(base + tremor * tone, M.lo + 0.05, M.hi - 0.05);
        const k = MUSCLE[M.part] * tone;
        M.j.configureMotorPosition(target, k, k * 0.15);
      }
    }
    // now and then a heave: rolling over, trying to push up off the ground
    if (now > this.nextStruggle) {
      this.nextStruggle = now + rand(2.5, 6) / Math.max(0.35, tone);
      const tb = rd.parts.torso.body;
      const m = tb.mass();
      tb.applyTorqueImpulse({ x: rand(-1, 1) * m * 0.22 * tone, y: rand(-1, 1) * m * 0.12 * tone, z: rand(-1, 1) * m * 0.22 * tone }, true);
      tb.applyImpulse({ x: 0, y: m * rand(0.6, 1.4) * tone, z: 0 }, true);
    }
    if (now > this.groanAt && this.voice) {
      this.groanAt = now + rand(2.2, 4.5) / Math.max(0.4, tone);
      const t = rd.parts.head.body.translation();
      playVoice(g, t, this.voice, 'groan', 0.35 + 0.35 * tone);
    }
  }

  /** Unhurt enough to stand: conscious, both legs working, not bleeding out, and nobody holding on. */
  canRise() {
    if (this.net) return false;
    if (!this.living || this.severed || this.health < (this.hurt ? 38 : 10) || this.game.simTime < this.daze) return false;
    for (const n of ['thighL', 'thighR', 'shinL', 'shinR']) if (this.limp.has(n)) return false;
    if (this.wounds.some((w) => w.bleed > 0)) return false;
    const T = this.game.tools, rd = this.ragdoll;
    if (T) {
      if (T.held && T.held.info && T.held.info.npc === this) return false;
      for (const n of PHYS_PARTS) if (T.frozen.has(rd.parts[n].body) || T.isConstrained(rd.parts[n].body)) return false;
    }
    const t = rd.parts.torso.body.translation();
    return !(inCanal(t.x, t.z, 0.1) && t.y < waterTop(t.x, t.z) + 0.55);
  }

  /**
   * Getting back up, driven through the ragdoll itself: the leg and arm motors gather the body into
   * a crouch and then push it straight while the balance reflex holds the torso over the feet. Once it
   * is upright the standing controller takes over again. Returns true while the body is rising.
   */
  updateRise(dt) {
    const rd = this.ragdoll, g = this.game;
    if (!this.rise) {
      const v = rd.parts.torso.body.linvel();
      if (!this.canRise() || Math.hypot(v.x, v.y, v.z) > 0.7) { this.riseWait = 0; return false; }
      this.riseWait += dt;
      if (this.riseWait < 1.1 + (this.seed % 7) * 0.12 + this.riseTries * 0.8) return false;
      const q = rd.parts.torso.body.rotation();
      // face the way the chest (or, lying on the back, the head) already points
      _b.set(0, 0, 1).applyQuaternion(_q.set(q.x, q.y, q.z, q.w));
      if (_b.x * _b.x + _b.z * _b.z < 0.15) _b.set(0, 1, 0).applyQuaternion(_q);
      this.rise = { t: 0, yaw: Math.atan2(_b.x, _b.z), ground: null };
      if (this.voice) playVoice(g, rd.parts.head.body.translation(), this.voice, 'grunt', 0.35);
    }
    const R = this.rise;
    R.t += dt;
    if (!this.canRise() || R.t > 4.5) { this.rise = null; this.riseWait = 0; this.riseTries++; for (const M of rd.motors) this.relax(M); return false; }
    const tb = rd.parts.torso.body, tt = tb.translation();
    const ray = this.mgr.steerRay;
    ray.origin.x = tt.x; ray.origin.y = tt.y + 0.1; ray.origin.z = tt.z; ray.dir.x = 0; ray.dir.y = -1; ray.dir.z = 0;
    const hit = g.world.castRay(ray, 2.2, true, undefined, igroups(GROUP.NPC, GROUP.STATIC | GROUP.PROP));
    R.ground = hit ? tt.y + 0.1 - (hit.timeOfImpact ?? hit.toi) : tt.y - 1;
    R.k = smoothstep(clamp(R.t / 0.75, 0, 1)); R.up = smoothstep(clamp((R.t - 0.6) / 1.0, 0, 1));
    const u = R.up, pose = {
      thighL: { z: 0.05, x: -1.75 + 1.72 * u }, thighR: { z: -0.05, x: -1.55 + 1.52 * u }, shinL: 2.1 - 2.05 * u, shinR: 1.95 - 1.9 * u,
      upperArmL: { z: 0.12, x: -0.9 + 0.85 * u }, upperArmR: { z: -0.12, x: -0.9 + 0.85 * u }, foreArmL: -0.5 + 0.35 * u, foreArmR: -0.5 + 0.35 * u, head: { z: 0, x: 0.1 } };
    for (const M of rd.motors) {
      if (this.limp.has(M.part)) { this.relax(M); continue; }
      if (!M.forced) { M.j.configureMotorModel(MOTOR.force); M.forced = true; }
      const T = pose[M.part], base = M.ax === 'h' ? T : T[M.ax], k = MUSCLE[M.part] * 2.2;
      M.j.configureMotorPosition(clamp(base, M.lo + 0.03, M.hi - 0.03), k, k * 0.12);
    }
    const q = tb.rotation();
    _q.set(q.x, q.y, q.z, q.w);
    _a.set(0, 1, 0).applyQuaternion(_q);
    const tall = tt.y - R.ground;
    if (R.up >= 1 && _a.y > 0.93 && tall > BODY.torsoY * 0.8) { this.getUp(R.ground, R.yaw); return true; }
    return true;
  }

  /** Balance and push-off forces of a rising body, applied every physics step. */
  risePhysics(dt) {
    const R = this.rise, rd = this.ragdoll;
    if (!R || R.ground === null || !rd) return;
    const tb = rd.parts.torso.body, t = tb.translation(), v = tb.linvel(), w = tb.angvel(), q = tb.rotation();
    if (!rd.mass) { rd.mass = 0; for (const n of PHYS_PARTS) rd.mass += rd.parts[n].body.mass(); }
    const M = rd.mass, goal = R.ground + 0.5 + (BODY.torsoY + PARTS.torso.c[1] + 0.02 - 0.5) * R.up;
    const F = clamp(M * 9.81 * (0.55 + 0.4 * R.k) + (goal - t.y) * M * 38 * R.k - v.y * M * 9, -M * 4, M * 26);
    tb.applyImpulse({ x: -v.x * M * 3.2 * dt, y: F * dt, z: -v.z * M * 3.2 * dt }, true);
    _q.set(q.x, q.y, q.z, q.w);
    // torso leans forward out of the crouch, then straightens
    _gq2.setFromAxisAngle(UP, R.yaw).multiply(_gq.setFromAxisAngle(X_AXIS, 0.65 * (1 - R.up)));
    _gq2.multiply(_q.invert());
    if (_gq2.w < 0) _gq2.set(-_gq2.x, -_gq2.y, -_gq2.z, -_gq2.w);
    const an = 2 * Math.acos(clamp(_gq2.w, -1, 1)), s = Math.sqrt(Math.max(1e-6, 1 - _gq2.w * _gq2.w));
    const k = an / s * 190 * R.k, d = 34;
    tb.applyTorqueImpulse({ x: (_gq2.x * k - w.x * d) * dt, y: (_gq2.y * k - w.y * d) * dt, z: (_gq2.z * k - w.z * d) * dt }, true);
  }

  /** Swap the ragdoll back for the standing body, blending out of the pose it rose into. */
  getUp(ground, yaw) {
    const g = this.game, rd = this.ragdoll;
    const tt = rd.parts.torso.body.translation(), from = {};
    for (const n of PHYS_PARTS) from[n] = { p: rd.parts[n].grp.position.clone(), q: rd.parts[n].grp.quaternion.clone() };
    for (const n of PHYS_PARTS) {
      const P = rd.parts[n];
      g.colliderInfo.delete(P.col.handle);
      g.floaters.delete(P.floater);
      g.world.removeRigidBody(P.body);
    }
    for (const l of rd.links) if (l.isValid()) g.world.removeRigidBody(l);
    this.ragdoll = null; this.rise = null;
    for (const w of this.wounds) { w.local.add(rd.parts[w.part].c); w.alive = true; }
    this.root.position.set(tt.x, ground, tt.z);
    this.root.quaternion.setFromAxisAngle(UP, yaw);
    g.scene.add(this.root);
    for (const n of PHYS_PARTS) { const h = rd.home[n], G = rd.parts[n].grp; h.parent.add(G); G.position.copy(h.pos); G.scale.copy(h.scale); }
    this.alive = true;
    this.yaw = this.yawTarget = yaw;
    this.createBody(_c.set(tt.x, ground, tt.z).clone(), yaw);
    const limpArms = ['L', 'R'].filter((s) => this.limp.has('upperArm' + s));
    this.gait.reset();
    this.syncRoot();
    this.gait.update(0.016, this.root, yaw, _a.set(0, 0, 0));
    this.poseBlend = { t: 0, from };
    this.applyPoseBlend(0);
    this.syncColliders();
    for (const s of limpArms) this.makeLimpArm(s);
    this.prevVel.set(0, 0, 0);
    this.stun = 0.25;
    this.home.set(tt.x, 0, tt.z);
    // shaken: people who were just thrown around back off; everyone else carries on
    if (!this.behavior && !this.armedType) { this.target.copy(g.player.position); this.state = 'flee'; this.timer = rand(1.5, 3.5); } else { this.state = 'idle'; this.timer = rand(1, 2); }
  }

  applyPoseBlend(dt) {
    const B = this.poseBlend;
    B.t += dt / 0.35;
    if (B.t >= 1) { this.poseBlend = null; return; }
    const k = 1 - smoothstep(B.t);
    this.root.updateMatrixWorld(true);
    for (const n of PHYS_PARTS) {
      if (this.limp.has(n)) continue;
      const G = this.parts[n], par = G.parent;
      par.updateWorldMatrix(true, false);
      G.quaternion.slerp(_gq.copy(par.getWorldQuaternion(_gq2)).invert().multiply(B.from[n].q), k);
      if (par === this.root) G.position.lerp(par.worldToLocal(_gv.copy(B.from[n].p)), k * 0.8);
    }
  }

  /** An open wound. art: how hard an artery behind it pumps (0: it only seeps), up: the way it points, flow: millilitres a second. */
  addWound(part, point, bleed = 0, { art = 0, up = null, flow = null } = {}) {
    const w = { part, bleed, t: 0, dur: art ? rand(24, 32) : rand(12, 20), rate: art ? 7 : rand(6, 11), acc: 0, art, up, flow: flow ?? (art ? 34 + art * 5 : bleed ? 9 + bleed * 9 : 7), pour: 0, ph: rand(0, 1) }; if (bleed) this.hurt = true;
    if (!this.ragdoll) { // standing: it sits on the visible part and drains health while it bleeds
      const grp = this.parts[part]; if (!grp) return; grp.updateWorldMatrix(true, false); w.local = grp.worldToLocal(new THREE.Vector3(point.x, point.y, point.z)); w.alive = true;
    } else {
      const pb = this.ragdoll.parts[part].body, t = pb.translation(), r = pb.rotation(); _qi.set(r.x, r.y, r.z, r.w).invert(); w.local = new THREE.Vector3(point.x - t.x, point.y - t.y, point.z - t.z).applyQuaternion(_qi);
    }
    this.wounds.push(w); if (this.wounds.length > 8) { const i = this.wounds.findIndex((q) => !q.art); this.wounds.splice(i < 0 ? 0 : i, 1); }
  }

  updateWounds(dt) {
    const g = this.game, blood = this.mgr.blood, S = g.gore.stains, since = g.simTime - this.deathTime;
    // the heart races as the blood runs out, and goes on for a few beats after it is over
    this.lost ??= 0; const press = this.living || this.alive ? clamp(1.1 - this.lost / 3600, 0.25, 1) : clamp(1 - since / 8, 0, 1); this.beat = (this.beat || 0) + dt * (this.living || this.alive ? 1.7 + Math.min(1, this.lost / 1800) : 1.5 * press + 0.2); const pulse = Math.max(0, Math.sin(this.beat * Math.PI * 2)) ** 1.5;
    for (let k = this.wounds.length - 1; k >= 0; k--) {
      const w = this.wounds[k];
      w.t += dt;
      if (w.t > w.dur) { this.wounds.splice(k, 1); continue; }
      let v;
      if (w.alive) {
        const grp = this.parts[w.part];
        _a.copy(w.local).applyMatrix4(grp.matrixWorld);
        grp.getWorldQuaternion(_q);
        v = this.body.linvel();
      } else {
        const P = this.ragdoll.parts[w.part];
        const t = P.body.translation(), r = P.body.rotation();
        _q.set(r.x, r.y, r.z, r.w);
        _a.copy(w.local).applyQuaternion(_q).add(_b.set(t.x, t.y, t.z));
        v = P.body.linvel();
      }
      const inten = 1 - w.t / w.dur;
      if (this.living && w.bleed) this.health -= w.bleed * inten * dt;
      if (!g.gore.on) continue;
      const underwater = _a.y < waterTop(_a.x, _a.z), spd = Math.hypot(v.x, v.y, v.z);
      if (w.art && !underwater && press > 0.05) { // in jets, with the heartbeat
        w.acc += dt * 95 * pulse * press * (g.isMobile ? 0.55 : 1) * (0.4 + 0.6 * inten); while (w.acc >= 1) { w.acc--; const s = w.art * 0.34 * (0.35 + 0.65 * pulse) * press * rand(0.75, 1.1); _c.copy(w.up || UP).applyQuaternion(_q); blood.drop(_a.x + rand(-0.01, 0.01), _a.y, _a.z + rand(-0.01, 0.01), v.x + _c.x * s + rand(-0.16, 0.16), v.y + _c.y * s + rand(-0.05, 0.25), v.z + _c.z * s + rand(-0.16, 0.16), rand(0.003, 0.0068)); }
      } else {
        w.acc += dt * w.rate * inten * (this.living || this.alive || since < 6 ? 1 : 0.4); while (w.acc >= 1) { w.acc--; if (underwater) { if (Math.random() < 0.3) blood.waterCloud(_a.x + rand(-0.1, 0.1), _a.z + rand(-0.1, 0.1), 0.8); } else { _c.copy(w.local).normalize().applyQuaternion(_q); blood.drop(_a.x, _a.y, _a.z, v.x + _c.x * rand(0.1, 0.5) + rand(-0.1, 0.1), v.y + _c.y * rand(0.1, 0.4), v.z + _c.z * rand(0.1, 0.5) + rand(-0.1, 0.1), rand(0.0025, 0.005)); } }
      }
      // what runs out gathers underneath, and whoever drags themselves through it leaves a trail
      const ml = w.flow * inten * (0.25 + 0.75 * press) * dt; this.lost += ml; w.pour += ml; w.wait = (w.wait || 0) - dt; if (w.wait > 0 || underwater) continue; w.wait = 0.22; const h = S.cast(_b.set(_a.x, _a.y + 0.06, _a.z), DOWN, 1.9); if (!h || !h.still || h.n.y < 0.7) { w.pour = 0; continue; }
      if (spd < 0.9) S.pour(h.p, h.n, w.pour); w.pour = 0; if (w.alive || h.t > 0.42) { w.last = null; continue; } if (!w.last) { w.last = h.p.clone(); continue; } const m = _c.copy(h.p).sub(w.last), L = m.length(); if (L > 0.16 && w.t > 0.5) { if (L < 0.75) S.add(_b.copy(w.last).lerp(h.p, 0.5), h.n, 0.15 + 0.07 * inten, 8 + (Math.random() * 2 | 0), { dir: m.clone(), len: Math.max(1.1, L / 0.13), dur: 0.2, deep: 0.45 }); w.last.copy(h.p); }
    }
  }

  updateRagdoll(dt) {
    for (const n of PHYS_PARTS) {
      const P = this.ragdoll.parts[n];
      const t = P.body.translation(), r = P.body.rotation();
      P.grp.quaternion.set(r.x, r.y, r.z, r.w);
      _a.copy(P.c).applyQuaternion(P.grp.quaternion);
      P.grp.position.set(t.x - _a.x, t.y - _a.y, t.z - _a.z);
    }
    if (this.wounds.length) this.updateWounds(dt);
    if (this.living) { this.updateMuscles(dt); return; }
    if (this.groansLeft > 0 && this.game.simTime > this.groanAt) {
      this.groansLeft--;
      this.groanAt = this.game.simTime + rand(1.2, 3);
      const t = this.ragdoll.parts.head.body.translation();
      playVoice(this.game, t, this.voice, 'groan', 0.55);
    }
  }

  destroy() {
    const g = this.game; g.gore.drop(this);
    if (this.gun) { this.gun.holder.removeFromParent(); this.gun = null; }
    this.removeLimpArms();
    if (this.body) {
      for (const c of this.colliders) g.colliderInfo.delete(c.handle);
      g.world.removeRigidBody(this.body);
      this.body = null;
    }
    if (this.ragdoll) {
      for (const n of PHYS_PARTS) {
        const P = this.ragdoll.parts[n];
        g.colliderInfo.delete(P.col.handle);
        g.floaters.delete(P.floater);
        g.world.removeRigidBody(P.body);
        g.scene.remove(P.grp);
      }
      for (const l of this.ragdoll.links) if (l.isValid()) g.world.removeRigidBody(l);
      this.ragdoll = null;
    }
    g.scene.remove(this.root);
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Player body: the chosen player model, visible below the camera                              */
/* ------------------------------------------------------------------------------------------ */

/** Layer used for meshes that only show up in shadows (the player's own head and arms). */
export const SHADOW_ONLY_LAYER = 1;

export class PlayerBody {
  constructor(game) {
    this.game = game;
    this.root = null;
    this.set(game.settings.playerModel);
  }
  set(id) {
    if (this.root) this.game.scene.remove(this.root);
    const b = buildCharacter(id, 3);
    this.root = b.root;
    this.parts = b.parts;
    // the camera sits inside the head; the arms are drawn by the first-person viewmodel
    for (const n of ['head', 'upperArmL', 'upperArmR']) this.parts[n].traverse((o) => { if (o.isMesh) o.layers.set(SHADOW_ONLY_LAYER); });
    this.root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    this.gait = new Gait(this.parts, { maxStride: 0.95, stance: 0.11 });
    this.game.scene.add(this.root);
  }
  update(dt, player, pitch, visible = true) {
    this.root.visible = visible;
    if (!visible) return;
    const yaw = player.yaw + Math.PI;
    // stand slightly behind the eye so looking down shows the chest, belt, legs and feet
    const back = 0.14 + Math.max(0, -pitch) * 0.22 + 0.24 * player.crouchK;
    const L = this.game.legs, H = this.hip ||= new THREE.Vector3(), sy = Math.sin(player.yaw), cy = Math.cos(player.yaw), leg = L && L.busy ? L.pose(H, player.yaw) : null;
    // the hips go with a kick: as far forward as the shoe needs them to
    { const l = this.lunge || 0, hx = H.x + sy * l, hz = H.z + cy * l, dy = H.y - (leg ? leg.at.y : 0), out = leg && L.st !== 'wind' ? Math.hypot(leg.at.x - hx, leg.at.z - hz) - Math.sqrt(Math.max(0.01, (LEG.thigh + LEG.shin) ** 2 * 0.97 - dy * dy)) : 0; this.lunge = l + (clamp(out, 0, 0.48) * (leg ? leg.w : 0) - l) * Math.min(1, dt * 26); }
    this.root.position.set(player.position.x + sy * (back - this.lunge), player.position.y, player.position.z + cy * (back - this.lunge));
    this.root.quaternion.setFromAxisAngle(UP, yaw);
    const v = player.grounded ? player.moveVel : _c.set(0, 0, 0);
    if (!player.grounded && !player.inWater) this.gait.reset();
    const P = this.parts;
    this.gait.update(dt, this.root, yaw, v, { extraDrop: player.grounded ? clamp(player.knee.x, 0, 0.28) + player.crouchK * 0.60 : 0 });
    if (player.air > 0.001) this.airPose(player);
    if (leg) this.legPose(leg, player); P.thighR.getWorldPosition(H);
    // arms (shadow only) hold the weapon up in front
    P.upperArmL.rotation.set(-1.15, 0, 0.35);
    P.foreArmL.rotation.set(-0.9, 0, 0);
    P.upperArmR.rotation.set(-0.85, 0, -0.2);
    P.foreArmR.rotation.set(-1.2, 0, 0);
    P.torso.rotation.set(Math.min(0.15, this.gait.speed * 0.012) + clamp(player.knee.x, 0, 0.3) * 0.9 + 0.1 * player.air + 0.30 * player.crouchK - Math.asin(clamp(this.lunge / 0.56, 0, 0.95)), 0, 0); // hips forward, shoulders back
    P.head.rotation.set(clamp(-pitch, -0.8, 0.8), 0, 0);
  }

  /** The right leg leaves its stride and puts the foot at a point in the world. */
  legPose({ w, at }, player) {
    const P = this.parts, th = P.thighR, sh = P.shinR, ft = P.footR, L1 = LEG.thigh, L2 = LEG.shin; this.root.updateMatrixWorld(true); _gv.copy(at); this.root.worldToLocal(_gv); _gv.y += LEG.ankle * 0.5;
    const d = _gv.sub(th.position), l = clamp(d.length(), 0.2, L1 + L2 - 0.004), u = d.clone().normalize(), side = new THREE.Vector3(1, 0, 0).addScaledVector(u, -u.x).normalize(), a = Math.acos(clamp((L1 * L1 + l * l - L2 * L2) / (2 * L1 * l), -1, 1)), c = Math.acos(clamp((L1 * L1 + L2 * L2 - l * l) / (2 * L1 * L2), -1, 1));
    const t = u.clone().applyAxisAngle(side, -a), y = t.clone().negate(), z = new THREE.Vector3().crossVectors(side, y), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, y, z)), q2 = new THREE.Quaternion().setFromAxisAngle(X_AXIS, Math.PI - c);
    th.quaternion.slerp(q, w); sh.quaternion.slerp(q2, w); ft.quaternion.slerp(_gq.setFromAxisAngle(X_AXIS, -0.12), w); void player;
  }
  /**
   * Legs in the air, driven by the vertical speed: a straight push-off, the leading knee driven up
   * and the trailing leg tucked back over the top of the jump, then both legs reaching for the ground.
   */
  airPose(player) {
    const P = this.parts, k = player.air, vy = player.velocity.y;
    const fwd = -(player.velocity.x * Math.sin(player.yaw) + player.velocity.z * Math.cos(player.yaw));
    const run = clamp(Math.abs(fwd) / 5, 0, 1.3) * (fwd < 0 ? -0.5 : 1);
    const up = clamp(vy / 6.4, 0, 1), tuck = Math.exp(-((vy - 0.4) ** 2) / 16), fall = clamp(-vy / 6, 0, 1);
    for (const [s, side] of [['L', 1], ['R', -1]]) {
      const lead = side === player.leadLeg;
      const hip = lead ? -(0.25 + 0.55 * tuck + 0.45 * Math.abs(run) * tuck) - 0.12 * fall : 0.28 * up - 0.22 * tuck + 0.3 * run * tuck - 0.16 * fall;
      const knee = lead ? 0.2 + 1.05 * tuck + 0.1 * fall : 0.12 + 0.75 * tuck + 0.45 * run * tuck + 0.14 * fall;
      const toe = 0.5 * up + 0.35 * tuck - 0.12 * fall;
      const th = P['thigh' + s].rotation, sh = P['shin' + s].rotation, ft = P['foot' + s];
      th.set(th.x + (hip - th.x) * k, 0, side * 0.05);
      sh.set(sh.x + (Math.max(0.05, knee) - sh.x) * k, 0, 0);
      _gq.setFromAxisAngle(X_AXIS, toe);
      ft.quaternion.slerp(_gq, k);
    }
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Manager                                                                                     */
/* ------------------------------------------------------------------------------------------ */

export class CharacterManager {
  constructor(game) {
    this.game = game;
    this.npcs = [];
    this.blood = new BloodSystem(game);
    this.maxRagdolls = game.isMobile ? 12 : 22;
    this.maxNPCs = game.isMobile ? 32 : 44;
    const R = game.RAPIER;
    this.steerRay = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.shotRay = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.steerGroups = igroups(GROUP.NPC, GROUP.STATIC | GROUP.PROP | GROUP.NPC | GROUP.RAGDOLL);
    this.losGroups = igroups(GROUP.NPC, GROUP.STATIC | GROUP.PROP | GROUP.PLAYER);
    this.shotGroups = igroups(GROUP.NPC, GROUP.STATIC | GROUP.PROP | GROUP.PLAYER | GROUP.NPC | GROUP.RAGDOLL);
    this.playerHostileUntil = -1;
    this.lastScream = -10;
    this.dropped = [];
  }
  /** A posable dummy: the body of an NPC with nobody in it. No voice, no blood, never gets up; stiff joints hold a pose. */
  spawnDummy(archId, pos, yaw) {
    const npc = new NPC(this, archId, pos, yaw); npc.nonliving = true; if (npc.gun) { npc.gun.holder.removeFromParent(); npc.gun = null; }
    npc.toRagdoll('dummy'); npc.living = false; npc.groansLeft = 0; npc.voice = null; npc.wounds.length = 0;
    for (const m of npc.ragdoll.motors) m.j.configureMotorVelocity(0, m.fric * 9);
    this.npcs.push(npc); const l = this.npcs.filter((n) => n.nonliving); if (l.length > this.maxNPCs) this.remove(l[0]); return npc;
  }
  /** The player's own body after death: limp from the start, carrying on with the speed the player had. */
  spawnPlayerBody(archId, pos, yaw, vel) {
    const npc = new NPC(this, archId, pos, yaw); npc.isPlayer = true; if (npc.gun) { npc.gun.holder.removeFromParent(); npc.gun = null; }
    npc.body.setLinvel({ x: vel.x, y: vel.y, z: vel.z }, true);
    npc.toRagdoll('player'); npc.voice = null; npc.groansLeft = 0; this.npcs.push(npc); npc.updateRagdoll(0); return npc;
  }
  /** Everybody is out already and one more has to be real: whoever is far away or behind the player goes, friends and people with a job stay. */
  room() {
    const L = this.npcs.filter((n) => n.alive && !n.net && !n.boss && !n.isPlayer); if (L.length < this.maxNPCs - 1) return; const c = this.game.camera, f = c.getWorldDirection(new THREE.Vector3()), v = new THREE.Vector3(); let b = null, bs = -1e9;
    for (const n of L) { const m = n.mind, s = n.soul; if ((m && (m.friend || m.order || m.job || m.saved)) || (s && (s.held || s.hot > this.game.simTime))) continue; v.copy(n.root.position).sub(c.position); const d = v.length(), k = Math.min(d, 80) + (v.dot(f) < d * 0.35 ? 60 : 0) + (n.stray ? 25 : 0) + (s ? 15 : 0) - (n.seat ? 20 : 0); if (k > bs) { bs = k; b = n; } } if (b) this.remove(b);
  }
  /** Somebody of a crowd that is only drawn becomes a body that sits: seat is the height of the seat. Limp, but alive. */
  slump(id, pos, yaw, opts, vel = null) {
    this.room(); const n = this.spawn(id, pos, yaw, opts); if (!n) return null; const P = n.parts; P.torso.rotation.set(-0.06, 0, 0); for (const s of ['L', 'R']) { P['thigh' + s].rotation.set(-1.42, 0, s === 'L' ? 0.06 : -0.06); P['shin' + s].rotation.set(1.36, 0, 0); P['upperArm' + s].rotation.set(-0.42, 0, s === 'L' ? 0.1 : -0.1); P['foreArm' + s].rotation.set(-0.95, 0, 0); } n.stray = this.game.simTime; n.root.updateMatrixWorld(true);
    if (vel) n.body.setLinvel(vel, true); n.toRagdoll('shot', { living: true }); if (n.ragdoll && vel) for (const b of [...Object.values(n.ragdoll.parts).map((q) => q.body), ...n.ragdoll.links]) if (b.isValid()) { b.enableCcd(false); b.setLinvel(vel, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); } const w = this.game.world; if (w.propagateModifiedBodyPositionsToColliders) w.propagateModifiedBodyPositionsToColliders(); if (w.updateSceneQueries) w.updateSceneQueries(); return n;
  }
  spawn(archId, pos, yaw, opts) {
    const alive = this.npcs.filter((n) => n.alive && !n.net && !n.boss);
    if (alive.length >= this.maxNPCs) this.remove(alive.find((n) => n.soul && !n.soul.held && !(n.soul.hot > this.game.simTime)) || alive.find((n) => n.stray && !(n.mind && n.mind.friend)) || alive.find((n) => !n.seat && !(n.mind && n.mind.friend)) || alive.find((n) => !(n.mind && n.mind.friend)) || alive[0]);
    const npc = new NPC(this, archId, pos, yaw, opts);
    this.npcs.push(npc);
    return npc;
  }
  spawnLineup() {
    const ids = this.game.isMobile ? LINEUP.slice(0, 14) : LINEUP;
    ids.forEach((id, i) => this.spawn(id, new THREE.Vector3(-12.6 + (i % 13) * 2.1, 0.0, -12.4 - Math.floor(i / 13) * 2.4), 0));
  }
  onRagdoll() {
    this.needCull = true;
  }
  /** Too many bodies on the ground: the dead go first, then the oldest of the downed. */
  cull() {
    this.needCull = false;
    const dead = this.npcs.filter((n) => !n.alive && !n.living && !n.nonliving && !n.isPlayer && !(n.net && n.net.player));
    const down = this.npcs.filter((n) => !n.alive && n.living);
    while (dead.length + down.length > this.maxRagdolls) this.remove(dead.length ? dead.shift() : down.shift());
  }
  remove(npc) {
    const net = this.game.net; if (npc.net && net && net.own && net.on) { if (npc.net.player) return; net.send('rmn', npc.nid, net.link.hostId); } if (npc.boss && net && net.own) return;
    // the printed face belongs to this one person; anything shared is simply uploaded again
    if (npc.root) npc.root.traverse((o) => { if (o.isMesh && o.geometry.type === 'PlaneGeometry') { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); } });
    npc.destroy();
    const i = this.npcs.indexOf(npc);
    if (i >= 0) this.npcs.splice(i, 1);
  }
  undoLast() {
    if (this.game.net.guest) { this.game.net.send('unask', 1, this.game.net.link.hostId); return true; }
    const n = this.npcs.filter((q) => !q.net && !q.boss).pop();
    if (n) this.remove(n);
    return !!n;
  }
  prePhysics(dt) {
    for (const n of this.npcs) if (n.away) continue; else if (n.alive) n.prePhysics(dt); else if (n.rise) n.risePhysics(dt);
  }
  update(dt) {
    if (this.needCull) this.cull();
    const me = this.game.player, net = this.game.net; for (const n of this.npcs) {
      if (n.away) continue; const eye = net.on && net.eyes(n); if (eye) { this.game.player = eye; try { n.updateAlive(dt); } finally { this.game.player = me; } continue; }
      if (n.alive) n.updateAlive(dt);
      else if (n.ragdoll) n.updateRagdoll(dt);
    }
    for (const d of this.dropped) {
      const t = d.body.translation(), r = d.body.rotation();
      d.obj.position.set(t.x, t.y, t.z);
      d.obj.quaternion.set(r.x, r.y, r.z, r.w);
    }
    this.blood.update(dt);
  }
  /** One scream at a time, and not from everyone: a crowd panics without a wall of noise. */
  tryScream(npc) {
    const now = this.game.simTime;
    if (!npc.voice || now - npc.lastScream < 3.5 || now - this.lastScream < 0.35 || Math.random() > 0.5) return;
    npc.lastScream = now;
    this.lastScream = now;
    const t = npc.body.translation();
    playVoice(this.game, { x: t.x, y: t.y + 1.65, z: t.z }, npc.voice, 'scream', 0.9);
  }
  /** Gunfire nearby makes living NPCs flinch and flee. */
  alert(point, radius = 12) {
    const r2 = radius * radius;
    for (const n of this.npcs) {
      if (!n.alive) continue;
      const t = n.body.translation();
      const d2 = (t.x - point.x) ** 2 + (t.z - point.z) ** 2;
      if (d2 < r2) n.alert(point);
    }
  }
  /** The player fired: bystanders nearby flee, armed responders within earshot draw their weapons. */
  onGunfire(point, quiet = false) {
    this.alert(point, quiet ? 4 : 9);
    if (this.game.friends) this.game.friends.fired();
    const heard = quiet ? 16 : 55;
    const now = this.game.simTime;
    for (const n of this.npcs) {
      if (!n.alive || !n.armedType || n.gunDropped || n.limpArm.R) continue;
      const t = n.body.translation();
      if ((t.x - point.x) ** 2 + (t.z - point.z) ** 2 < heard * heard) n.alertUntil = now + 18;
    }
  }
  /** A dropped firearm becomes a loose physics object. */
  dropGun(holder, vel) {
    const g = this.game;
    const { RAPIER, world } = g;
    holder.updateMatrixWorld(true);
    g.scene.attach(holder);
    holder.visible = true;
    holder.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(holder.matrixWorld).invert();
    const box = new THREE.Box3();
    const tmp = new THREE.Matrix4();
    holder.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(o.geometry.boundingBox.clone().applyMatrix4(tmp.multiplyMatrices(inv, o.matrixWorld)));
    });
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const hx = Math.max(0.012, s.x / 2), hy = Math.max(0.012, s.y / 2), hz = Math.max(0.012, s.z / 2);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(holder.position.x, holder.position.y, holder.position.z)
      .setRotation({ x: holder.quaternion.x, y: holder.quaternion.y, z: holder.quaternion.z, w: holder.quaternion.w })
      .setLinvel(vel.x + rand(-0.4, 0.4), vel.y + rand(0.2, 1), vel.z + rand(-0.4, 0.4))
      .setAngvel({ x: rand(-3, 3), y: rand(-3, 3), z: rand(-3, 3) })
      .setAngularDamping(0.5).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(c.x, c.y, c.z)
      .setDensity(2.5 / (8 * hx * hy * hz)).setFriction(0.7).setRestitution(0.15)
      .setCollisionGroups(igroups(GROUP.DEBRIS, GROUP.STATIC | GROUP.PROP | GROUP.RAGDOLL | GROUP.DEBRIS)), body);
    this.dropped.push({ body, obj: holder });
    while (this.dropped.length > 10) this.removeDropped(this.dropped.shift());
  }
  removeDropped(d) {
    if (d.body.isValid()) this.game.world.removeRigidBody(d.body);
    this.game.scene.remove(d.obj);
  }
  /** Handle a bullet / pellet striking an NPC or ragdoll collider. */
  onBulletHit(info, hit) {
    const npc = info.npc;
    if (!npc || (!npc.alive && !npc.ragdoll)) return;
    const g = this.game;
    if (npc.nonliving) {     // a posable dummy: it takes the blow and nothing else
      const P = npc.ragdoll.parts[info.type === 'ragdoll' ? info.part : 'torso'];
      P.body.applyImpulseAtPoint({ x: hit.dir.x * hit.impulse, y: hit.dir.y * hit.impulse, z: hit.dir.z * hit.impulse }, { x: hit.point.x, y: hit.point.y, z: hit.point.z }, true);
      fleshSound(g, hit.point, 0.5); return;
    }
    const now = g.simTime; if (npc.net && g.net.struck(info, hit)) return;
    if (g.friends) g.friends.hurt(npc, hit);
    if (npc.alive || npc.ragdoll) hit.normal ||= hit.dir.clone().negate();
    let part;
    if (info.type === 'ragdoll') part = npc.ragdoll ? info.part : 'torso';
    else part = npc.alive && info.part ? info.part : npc.classify(hit.point);
    // shooting people (not zombies or entities) turns armed responders hostile
    if (!hit.byNPC && npc.living && npc.behavior !== 'zombie' && npc.behavior !== 'entity') this.playerHostileUntil = now + 30;
    if (hit.foot && !npc.boss) { this.kicked(npc, part, hit); return; }
    // a fist, a pipe or a bumper breaks bones and bruises; it only draws blood on the scalp or when it is a real crash
    const cut = !hit.blunt || !!hit.edge, wet = cut ? 1 : part === 'head' ? 0.7 : hit.power > 0.95 ? 0.4 : 0;
    if (npc.alive && !npc.takeDamage(part, hit)) {
      // non-lethal on a standing NPC: momentum, a loose limb or a fall, bleeding
      const v = npc.body.linvel();
      if (wet) this.blood.hit(hit.point, hit.dir, hit.normal, wet * hit.power * (ZONE_OF[part] === 'torso' ? 1 : 0.8), { x: v.x * 0.5, y: v.y * 0.5, z: v.z * 0.5 });
      npc.reactToHit(part, hit); g.gore.hit(npc, part, hit);
      this.alert(hit.point, 14);
      if (!hit.byNPC && !hit.peer) g.ui.hitmarker(false);
      return;
    }
    const wasAlive = npc.alive;
    const wasLiving = npc.living;
    if (wasAlive) npc.toRagdoll('shot');
    else if (npc.living) npc.hitWhileDown(part, hit);
    const P = npc.ragdoll.parts[part];
    const mult = part === 'head' ? 1.25 : 1;
    P.body.applyImpulseAtPoint(
      { x: hit.dir.x * hit.impulse * mult, y: hit.dir.y * hit.impulse * mult + hit.impulse * 0.08, z: hit.dir.z * hit.impulse * mult },
      { x: hit.point.x, y: hit.point.y, z: hit.point.z }, true);
    if (wasAlive) {
      const torso = npc.ragdoll.parts.torso.body;
      torso.applyImpulse({ x: hit.dir.x * hit.impulse * 0.5, y: 0, z: hit.dir.z * hit.impulse * 0.5 }, true);
    }
    const bv = P.body.linvel();
    if (wet) this.blood.hit(hit.point, hit.dir, hit.normal, wet * hit.power * (part === 'head' ? 1.4 : 1), { x: bv.x * 0.3, y: bv.y * 0.3, z: bv.z * 0.3 });
    if (cut || part === 'head' || hit.power > 0.95) npc.addWound(part, hit.point, npc.living ? (cut ? (ZONE_OF[part] === 'torso' ? 1.6 : 1.0) : 0.5) : 0);
    g.gore.hit(npc, part, hit);
    fleshSound(g, hit.point, Math.min(1.2, 0.5 + hit.power * 0.4));
    const sinceDeath = now - npc.deathTime;
    if (wasAlive) {
      playVoice(g, hit.point, npc.voice, part === 'head' ? 'hit' : Math.random() < 0.5 ? 'hit' : 'grunt', 1);
      npc.groansLeft = part === 'head' ? 0 : Math.floor(rand(1, 4));
      npc.groanAt = now + rand(0.9, 2.2);
    } else if (npc.living && now !== npc.lastHitTime) {
      npc.lastHitTime = now;
      playVoice(g, hit.point, npc.voice, 'hit', 0.9);
    } else if (!wasLiving && sinceDeath < 8 && npc.groansLeft >= 0 && Math.random() < 0.35 && !hit.silentVoice) {
      playVoice(g, hit.point, npc.voice, 'grunt', 0.6);
    }
    this.alert(hit.point, 14);
    if (!hit.byNPC && !hit.peer) g.ui.hitmarker(part === 'head');
  }
  /** A shoe: it winds, bruises and knocks over. Nobody bleeds or dies from it, and after a while they get back on their feet. */
  kicked(npc, part, hit) {
    const g = this.game, now = g.simTime, zone = ZONE_OF[part] || 'torso', d = hit.dir, P = { x: hit.point.x, y: hit.point.y, z: hit.point.z }, was = npc.alive || npc.living;
    if (was) { npc.health = Math.max(Math.min(npc.health, 14), npc.health - (hit.damage || 0) * (zone === 'head' ? 0.5 : zone === 'torso' ? 0.32 : 0.14)); npc.daze = Math.max(npc.daze || 0, now + (zone === 'head' ? rand(2.5, 5) : rand(0.5, 1.4)) * clamp((hit.power || 0) / 0.45, 0.2, 1.2) + (npc.health < 30 ? 2.5 : 0)); }
    if (npc.alive) { const m = npc.body.mass(), J = 1.1 * m * clamp((hit.impulse || 0) / 60, 0.3, 1.8); npc.body.applyImpulseAtPoint({ x: d.x * J, y: 0, z: d.z * J }, P, true); npc.stun = Math.max(npc.stun, 0.7); npc.threat.copy(hit.from || g.player.position); }
    else { if (npc.rise) { npc.rise = null; npc.riseWait = 0; for (const M of npc.ragdoll.motors) npc.relax(M); } npc.ragdoll.parts[part].body.applyImpulseAtPoint({ x: d.x * hit.impulse, y: d.y * hit.impulse + hit.impulse * 0.1, z: d.z * hit.impulse }, P, true); }
    fleshSound(g, hit.point, 0.55); g.gore.hit(npc, part, hit); if (was && now - npc.lastHitTime > 0.25) { playVoice(g, hit.point, npc.voice, Math.random() < 0.6 ? 'grunt' : 'hit', 0.9); npc.lastHitTime = now; } this.alert(hit.point, 9); if (!hit.byNPC && !hit.peer) g.ui.hitmarker(false);
  }
  clearRagdolls() {
    for (const n of this.npcs.filter((x) => !x.alive)) this.remove(n);
    for (const d of this.dropped) this.removeDropped(d);
    this.dropped.length = 0;
  }
  removeAll() {
    for (const n of [...this.npcs]) this.remove(n);
    freeBuilt();
    for (const d of this.dropped) this.removeDropped(d);
    this.dropped.length = 0;
  }
  clearBlood() {
    this.blood.clear(); this.game.gore.clear(); for (const n of this.npcs) this.game.gore.wash(n);
  }
}
