// main.js - boot, renderer, Rapier world, audio engine, first-person physics player controller,
// desktop + touch input, game loop with slow-motion stepping and HUD glue.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  buildMap, waterStep, DecalSystem, ParticleSystem, StreakSystem, softDotTexture, smokeTexture,
  GROUP, igroups, MAP, inCanal, poolAt, waterTop, rand, clamp, propName,
} from './map.js';
import { Voices } from './voice.js';
import { Atc } from './atc.js';
import { geared } from './outfits.js';
import { CharacterManager, ARCHETYPES, isUnlocked, PlayerBody, SHADOW_ONLY_LAYER, playVoice, loadVoices, fleshSound } from './characters.js';
import { WeaponSystem, WEAPONS, WEAPON_ORDER, buildWeaponModel } from './weapons.js';
import { Workbench } from './workbench.js';
import { SpawnMenu, savedFriends, forgetCatalogue } from './spawnmenu.js';
import { Finder } from './finder.js';
import { Friends } from './friends.js';
import { Pointer } from './point.js';
import { Aftermath } from './aftermath.js';
import { loadNPCParts } from './npcparts.js';
import { loadGunAssets } from './gunassets.js';
import { loadAssets, loadMoreAssets } from './assets.js';
import { ToolSystem } from './tools.js';
import { addParts } from './parts.js';
import { DestructionSystem } from './destruction.js';
import { Yard } from './yard.js';
import { Airport } from './airport.js';
import { Harbour, Dishes, Polar } from './places1.js';
import { Neon, Mall, Station } from './places2.js';
import { Fires } from './burn.js';
import { Volcano } from './volcano.js';
import { Waterpark } from './waterpark.js';
import { openStock } from './stock.js';
import { Warehouse } from './warehouse.js';
import { Rail } from './rail.js';
import { City } from './city.js';
import { Rage } from './rage.js';
import { RoomDesign } from './roomdesign.js';
import { Studio } from './studio.js';
import { Ordnance } from './airarm.js';
import './aircab.js';
import './cargo.js';
import { Air, Pilot } from './airphys.js';
import { Plumes, plumeSet } from './fx.js';
import { Flora } from './flora.js';
import { Legs } from './legs.js';
import { Blackout, woundOf } from './inspect.js';
import { Tracks } from './tracks.js';
import { Snow } from './snow.js';
import { AirSound } from './airsnd.js';
import './alarms.js';
import { Failures } from './failures.js';
import { Crew } from './crew.js';
import { Cabin } from './cabin.js';
import { carReady } from './carmodels.js';
import { Wrecks } from './wreck.js';
import { VehicleSystem, VEHICLES } from './vehicles.js';
import { Ride } from './ride.js';
import { CARLIST } from './carlist.js';
import { AIRLIST } from './airlist.js';
import { AirHud } from './airhud.js';
import { splash, MainMenu, mapLoading, calmSliders } from './menu.js';
import { SheetSystem, addPaper, isPaper } from './sheets.js';
import { DeviceSystem, testPage } from './devices.js';
import './hardware.js';
import { PaintSystem } from './paint.js';
import { ArtSystem, addArt, addArtIcons } from './arttools.js';
import { CarrySystem } from './carry.js';
import { Hands } from './hands.js';
import { VR } from './vr.js';
import { HandCam } from './handcam.js';
import { PhotoMode } from './photo.js';
import { phoneLayout } from './phone.js';
import { Net } from './net.js';
import { Rp } from './rp.js';
import { Lobby } from './lobby.js';
import { VoiceChat } from './voicechat.js';
import { Cams } from './ipcam.js';
import { Disk, Board } from './winapps.js';
import { PCs, addSetup, isSetup } from './pcs.js';
import { Desk } from './desk.js';
import { Perf, lightShadows, glow } from './perf.js';
import { Controllers } from './controllers.js';
import { ControlPanel } from './ctlpanel.js';

const $ = (id) => document.getElementById(id);
/** ?quick skips the splash and the menus and goes straight to the first map. */
const QUICK = new URLSearchParams(location.search).has('quick');
window.__up = true; // every module has arrived: index.html stops watching
const loadBar = $('load-bar');
const loadText = $('load-text');
const setLoad = (p, t) => { loadBar.style.width = `${Math.round(p * 100)}%`; if (t) loadText.textContent = t; };

/* ------------------------------------------------------------------------------------------ */
/* Audio engine                                                                                */
/* ------------------------------------------------------------------------------------------ */

// the recordings differ a lot in loudness, and the tool gun one starts with a moment of silence
const CLIP = { death: { vol: 4.6, solo: true }, spawn: { vol: 1.0, from: 0.09 }, select: { vol: 0.34, solo: true } };
const DEATH = { red: 2.0, fade: 1.6, respawn: 5.5, dist: 2.6 };   // seconds at full red, seconds to fade, respawn, camera distance

class AudioEngine {
  constructor() { this.ready = false; this.ctx = null; this.underwater = false; this.slow = 1; this.volume = 1; }
  /** Silence, once the last sound is over; and back again. */
  hush(v) { if (!this.master || !this.ctx) return; const t = this.ctx.currentTime, q = this.master.gain; q.cancelScheduledValues(t); if (v) { q.setValueAtTime(q.value, t + 0.18); q.linearRampToValueAtTime(0, t + 0.7); } else { q.setValueAtTime(0, t); q.linearRampToValueAtTime(0.75 * (this.volume ?? 1), t + 0.6); } }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = 0.75 * v; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    this.ctx = ac;
    const curve = (k) => { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return c; };
    this.softClip = curve(2);
    this.hardClip = curve(4);
    this.master = ac.createGain();
    this.master.gain.value = 0.75 * this.volume;
    this.lp = ac.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 20000;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.25;
    this.master.connect(this.lp); this.lp.connect(comp); comp.connect(ac.destination);
    // convolution reverb (generated outdoor-courtyard impulse)
    const len = Math.floor(ac.sampleRate * 1.8);
    const ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / ac.sampleRate;
        const early = (Math.abs(t - 0.045) < 0.004 || Math.abs(t - 0.11) < 0.005 || Math.abs(t - 0.19) < 0.006) ? 2.2 : 1;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) * early * 0.6;
      }
    }
    this.revIn = ac.createGain();
    const conv = ac.createConvolver();
    conv.buffer = ir;
    const revOut = ac.createGain();
    revOut.gain.value = 0.55;
    this.revIn.connect(conv); conv.connect(revOut); revOut.connect(this.lp);
    // slap-back echo off the courtyard walls
    this.echoIn = ac.createGain();
    const dl = ac.createDelay(1);
    dl.delayTime.value = 0.14;
    const fb = ac.createGain();
    fb.gain.value = 0.3;
    const ef = ac.createBiquadFilter();
    ef.type = 'lowpass'; ef.frequency.value = 1800;
    const eo = ac.createGain();
    eo.gain.value = 0.32;
    this.echoIn.connect(dl); dl.connect(ef); ef.connect(fb); fb.connect(dl); ef.connect(eo); eo.connect(this.lp);
    const nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    this.ready = true;
    loadVoices(this);
    this.loadSfx();
  }
  /** Recorded effects (sfxdata.js): death, tool gun spawn, weapon select. */
  loadSfx() {
    this.clips = {};
    import('./sfxdata.js').then(({ SFX }) => Promise.all(Object.entries(SFX).map(([k, b64]) => {
      const raw = atob(b64), bin = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
      return new Promise((ok) => this.ctx.decodeAudioData(bin.buffer, (b) => { this.clips[k] = b; ok(); }, () => ok()));
    }))).catch((err) => console.warn('sound effects unavailable:', err && err.message));
  }
  /** Play a recorded effect. False if it is not loaded, so the caller can fall back to a generated sound. */
  sfx(name) {
    const b = this.ready && this.clips[name], C = CLIP[name];
    if (!b) return false;
    // choosing quickly through a list restarts the click instead of piling copies up
    if (C.solo && this.solo && this.solo[name]) { try { this.solo[name].stop(); } catch (e) { /* already over */ } }
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = b; g.gain.value = C.vol; s.connect(g); g.connect(this.master); s.start(0, C.from || 0);
    if (C.solo) (this.solo || (this.solo = {}))[name] = s;
    this.lastSfx = name; this.sfxCount = (this.sfxCount || 0) + 1;
    return true;
  }
  noiseSource() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    return s;
  }
  dest(pos, { reverb = 0.2, echo = 0 } = {}) {
    const ac = this.ctx;
    const g = ac.createGain();
    let out = g;
    if (pos) {
      const p = ac.createPanner();
      p.panningModel = 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = 2.5;
      p.maxDistance = 300;
      p.rolloffFactor = 1.1;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p);
      out = p;
    }
    out.connect(this.master);
    if (reverb > 0) { const r = ac.createGain(); r.gain.value = reverb; out.connect(r); r.connect(this.revIn); }
    if (echo > 0) { const e = ac.createGain(); e.gain.value = echo; out.connect(e); e.connect(this.echoIn); }
    if (pos && this.ears) this.ears(g, pos);
    return g;
  }
  updateListener(cam) {
    if (!this.ready) return;
    const L = this.ctx.listener;
    const p = cam.position; if (!Number.isFinite(p.x + p.y + p.z + cam.quaternion.x)) return;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    if (L.positionX) {
      const t = this.ctx.currentTime;
      L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t);
      L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t);
      L.upX.setValueAtTime(u.x, t); L.upY.setValueAtTime(u.y, t); L.upZ.setValueAtTime(u.z, t);
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
    }
  }
  /** Ear defenders on or off. */
  muffle(on) { this.ears = !!on; const s = this.slow ?? 1, u = this.underwater; this.slow = -1; this.setFilters(s < 0 ? 1 : s, u); }
  setFilters(slow, underwater) {
    if (!this.ready) return;
    if (slow === this.slow && underwater === this.underwater) return;
    this.slow = slow; this.underwater = underwater;
    const f = underwater ? 520 : Math.min(this.ears ? 1500 : 20000, slow < 0.99 ? 1500 + slow * 9000 : 20000);
    this.lp.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.08);
  }
  env(gain, t, a, d) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(a, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + d);
  }
  noiseHit(pos, type, freq, q, vol, dur, { delay = 0, reverb = 0.15, sweep = 0 } = {}) {
    const ac = this.ctx;
    const t = ac.currentTime + delay;
    const out = this.dest(pos, { reverb });
    const n = this.noiseSource();
    const f = ac.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    const g = ac.createGain();
    this.env(g, t, vol, dur);
    n.connect(f); f.connect(g); g.connect(out);
    n.start(t, Math.random()); n.stop(t + dur + 0.05);
  }
  tone(pos, type, f0, f1, vol, dur, delay = 0, reverb = 0.1) {
    const ac = this.ctx;
    const t = ac.currentTime + delay;
    const out = this.dest(pos, { reverb });
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain();
    this.env(g, t, vol, dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }
  ui() { if (this.ready) this.tone(null, 'triangle', 1800, 1300, 0.08, 0.05, 0, 0); }
  splash(pos, s) {
    if (!this.ready) return;
    const v = Math.min(1, 0.25 + s * 0.35);
    this.noiseHit(pos, 'bandpass', 1400, 0.8, v, 0.25 + s * 0.2, { sweep: 0.35, reverb: 0.2 });
    this.noiseHit(pos, 'lowpass', 500, 0.7, v * 0.8, 0.4 + s * 0.25, { delay: 0.03 });
    for (let i = 0; i < 4; i++) this.tone(pos, 'sine', rand(700, 1400), rand(1500, 2600), v * 0.12, 0.05, rand(0.05, 0.4));
  }
  clink(pos, vol, kind) {
    if (!this.ready) return;
    if (kind === 'brass') {
      const b = rand(0.9, 1.15);
      for (const [f, a, d] of [[3400, 0.22, 0.22], [5150, 0.14, 0.16], [7800, 0.09, 0.1], [2050, 0.08, 0.12]]) this.tone(pos, 'sine', f * b, f * b * 0.995, a * vol, d * rand(0.7, 1.2), 0, 0.06);
      this.noiseHit(pos, 'highpass', 5000, 0.7, 0.1 * vol, 0.02);
    } else if (kind === 'mag') {
      this.noiseHit(pos, 'bandpass', 900, 1.5, 0.45 * vol, 0.09);
      this.tone(pos, 'triangle', 1300, 1200, 0.12 * vol, 0.1);
    } else {
      this.noiseHit(pos, 'lowpass', 900, 1, 0.35 * vol, 0.06);
      this.tone(pos, 'sine', 420 * rand(0.9, 1.1), 380, 0.18 * vol, 0.06);
    }
  }
  impact(pos, surface, vol = 1) {
    if (!this.ready) return;
    if (surface === 'metal') {
      this.tone(pos, 'triangle', 2600 * rand(0.9, 1.1), 2400, 0.25 * vol, 0.25);
      this.noiseHit(pos, 'highpass', 3000, 0.7, 0.35 * vol, 0.05);
    } else if (surface === 'wood') {
      this.noiseHit(pos, 'bandpass', 800, 1.2, 0.5 * vol, 0.08);
      this.tone(pos, 'sine', 300, 150, 0.25 * vol, 0.07);
    } else if (surface === 'rubber') {
      this.noiseHit(pos, 'lowpass', 420, 0.9, 0.5 * vol, 0.07);
      this.tone(pos, 'sine', 160, 70, 0.3 * vol, 0.09);
      return;
    } else {
      this.noiseHit(pos, 'bandpass', 2600, 1.1, 0.42 * vol, 0.045);
      this.noiseHit(pos, 'lowpass', 700, 0.8, 0.28 * vol, 0.12, { delay: 0.005 });
    }
    if (Math.random() < 0.14 * vol) {
      const ac = this.ctx;
      const t = ac.currentTime + 0.02;
      const out = this.dest(pos, { reverb: 0.25 });
      const o = ac.createOscillator();
      o.frequency.setValueAtTime(rand(2600, 3600), t);
      o.frequency.exponentialRampToValueAtTime(rand(900, 1400), t + 0.35);
      const v = ac.createOscillator(); v.frequency.value = 35;
      const vg = ac.createGain(); vg.gain.value = 120;
      v.connect(vg); vg.connect(o.frequency);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.38);
      o.connect(g); g.connect(out);
      o.start(t); v.start(t); o.stop(t + 0.4); v.stop(t + 0.4);
    }
  }
  benchSnap(final = false) {
    if (!this.ready) return;
    this.noiseHit(null, 'bandpass', final ? 1600 : 2400, 2, 0.5, 0.05, { reverb: 0.05 });
    this.tone(null, 'square', final ? 600 : 900, final ? 500 : 800, 0.08, 0.05, 0.01, 0);
    if (final) this.tone(null, 'sine', 880, 880, 0.12, 0.25, 0.08, 0.1);
  }
  benchScrew(turn) {
    if (!this.ready) return;
    this.noiseHit(null, 'bandpass', 3200 + turn * 300, 4, 0.3, 0.03, { reverb: 0 });
    this.noiseHit(null, 'bandpass', 1800, 3, 0.18, 0.06, { delay: 0.03, reverb: 0 });
  }
  /** Snow giving way under a shoe: a dull thump and a handful of grains. */
  crunch(pos, vol) { if (!this.ready) return; const k = 0.9 + Math.random() * 0.25; this.noiseHit(pos, 'lowpass', 300 * k, 0.8, vol * 0.42, 0.10, { reverb: 0.02 }); for (let i = 0; i < 5; i++) this.noiseHit(pos, 'bandpass', (1500 + i * 420 + Math.random() * 500) * k, 2.4, vol * (0.26 - i * 0.03), 0.035 + Math.random() * 0.03, { delay: 0.012 + i * 0.026 + Math.random() * 0.012, sweep: -0.25, reverb: 0 }); }
  footstep(vol, wet) {
    if (!this.ready) return; if (this.onSnow && !wet) { this.crunch(null, vol); return; }
    if (wet) this.noiseHit(null, 'bandpass', 900, 0.9, vol * 0.5, 0.2, { sweep: 0.5, reverb: 0.05 });
    else {
      this.noiseHit(null, 'lowpass', 420, 0.9, vol * 0.5, 0.09, { reverb: 0.05 });
      this.noiseHit(null, 'bandpass', 2400, 1.2, vol * 0.12, 0.03, { reverb: 0 });
    }
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Environment map for metal / wet reflections                                                 */
/* ------------------------------------------------------------------------------------------ */

function makeEnvMap(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; void main(){ float h = vP.y;
      vec3 sky = mix(vec3(0.62,0.78,1.0), vec3(0.18,0.42,0.95), pow(max(h,0.0),0.6));
      vec3 grd = mix(vec3(0.75,0.45,0.25), vec3(0.45,0.3,0.2), clamp(-h*3.0,0.0,1.0));
      gl_FragColor = vec4(h > 0.0 ? sky : grd, 1.0); }`,
  })));
  const sun = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(30, 27, 22) }));
  sun.position.set(-18, 34, 20);
  s.add(sun);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.35, 1.4) }));
  wall.position.set(0, 4, -40);
  s.add(wall);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return tex;
}

/* ------------------------------------------------------------------------------------------ */
/* Boot                                                                                        */
/* ------------------------------------------------------------------------------------------ */

function loadSettings() {
  const d = { fov: 90, slowmo: 1, sens: 1.0, wind: 1, crowd: 3, gore: 3, playerModel: 'kodii', npcWander: true, npcFlee: true, playerDamage: true, npcReturnFire: true, crosshair: true, voices: true, rev: 5, volume: 1, destruction: true, physColor: '#4ac8ff', tool: 'spawner', spawnKind: 'crate', voiceVol: 1.3, micGain: 1.2, voiceNear: false, micClean: true, tools: {} };
  try {
    const s = JSON.parse(localStorage.getItem('devsandbox.settings') || '{}');
    // settings saved before Kodii became the main character get the new default model
    if (!s.rev || s.rev < 2) { s.playerModel = 'kodii'; s.rev = 2; }
    // scrolling through the options on a phone used to drag the sliders along, down to no blood at all: that one goes back to where it was
    if (s.rev < 3) { delete s.gore; s.rev = 3; }
    // off, blood only, realistic became off, low, medium, high of the wrathblood engine
    if (s.rev < 4) { if (s.gore === 2) s.gore = 3; s.rev = 4; }
    // a tap while scrolling could switch breaking off, and from then on every object stood there like a rock
    if (s.rev < 5) { delete s.destruction; s.rev = 5; }
    if (s.playerModel && !isUnlocked(s.playerModel)) s.playerModel = 'kodii';
    return { ...d, ...s, slowmo: 1 };
  } catch (e) { return d; }
}
function saveSettings(s) {
  try {
    localStorage.setItem('devsandbox.settings', JSON.stringify({
      fov: s.fov, sens: s.sens, wind: s.wind, playerModel: s.playerModel, npcWander: s.npcWander, npcFlee: s.npcFlee, playerDamage: s.playerDamage, npcReturnFire: s.npcReturnFire, crosshair: s.crosshair, voices: s.voices, crowd: s.crowd, gore: s.gore, quality: s.quality, fps: s.fps, rev: 5,
      physColor: s.physColor, tool: s.tool, spawnKind: s.spawnKind, tools: s.tools, volume: s.volume, destruction: s.destruction, voiceVol: s.voiceVol, micGain: s.micGain, voiceNear: s.voiceNear, micClean: s.micClean,
    }));
  } catch (e) { /* storage unavailable */ }
}

async function boot() {
  setLoad(0.02, 'Loading Blender props and textures');
  const assetsReady = loadAssets(null, (f) => setLoad(0.02 + f * 0.06, 'Loading Blender props and textures'));
  const rapierReady = RAPIER.init();
  await assetsReady;
  const intro = splash(QUICK);
  await loadMoreAssets('./assetsdata2.js', (f) => setLoad(0.08 + f * 0.02, 'Loading machines and hand tools')); await loadMoreAssets('./assetsdata5.js'); await loadMoreAssets('./assetsdata6.js'); await loadMoreAssets('./assetsdata10.js'); await loadMoreAssets('./assetsdata11.js'); await loadMoreAssets('./assetsdata12.js');
  addParts(); addPaper(); addArt(); await addArtIcons(); await addSetup();
  setLoad(0.08, 'Loading Blender gun models');
  const npcReady = loadNPCParts();
  await loadGunAssets((f) => setLoad(0.08 + f * 0.07, 'Loading Blender gun models'));
  setLoad(0.15, 'Loading Blender characters');
  await npcReady;
  await rapierReady;
  setLoad(0.16, 'Initializing Rapier physics');
  setLoad(0.2, 'Building renderer');
  const isMobile = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const renderer = new THREE.WebGLRenderer({ stencil: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = isMobile && lightShadows() ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.autoClear = false;
  $('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(90, window.innerWidth / window.innerHeight, 0.03, 1500);
  camera.rotation.order = 'YXZ';
  const envMap = makeEnvMap(renderer);
  scene.environment = envMap;
  scene.environmentIntensity = 0.45;

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  if ('numSolverIterations' in world) world.numSolverIterations = 8;
  // A ray without a direction (or from nowhere) stops the engine for good, so it hits nothing instead.
  { const ok = (r) => { const d = r.dir, o = r.origin, n = d.x * d.x + d.y * d.y + d.z * d.z; return n > 1e-12 && n < 1e12 && Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.z) < 1e7; }; for (const [P, names, none] of [[RAPIER.World.prototype, ['castRay', 'castRayAndGetNormal', 'intersectionsWithRay'], null], [RAPIER.Collider.prototype, ['castRay', 'castRayAndGetNormal', 'intersectsRay'], null]]) for (const k of names) { const f = P[k]; if (!f || f.safe) continue; P[k] = function (r, ...a) { return ok(r) ? f.call(this, r, ...a) : k === 'castRay' && P === RAPIER.Collider.prototype ? -1 : k === 'intersectsRay' ? false : none; }; P[k].safe = true; } }
  // A shape that is put on a switched-off body has to be switched off too: the engine would push some other body with its forces.
  { const make = world.createCollider.bind(world); world.createCollider = (d, b) => { const c = make(d, b); if (b && !b.isEnabled()) { c.setEnabled(false); (b.late ||= []).push(c); } return c; }; }
  // Ragdoll self-contacts: arms skip their own torso/head (prevents limbs wedged under the
  // body from being pumped full of energy); every other pair resolves normally.
  const eventQueue = new RAPIER.EventQueue(true);
  // ragdoll parts of the same body only ignore the neighbour they are jointed to; every other
  // pair (forearm vs torso, shin vs shin, hand vs head...) collides normally
  const ADJ = new Set(['torso|head', 'torso|upperArmL', 'torso|upperArmR', 'torso|thighL', 'torso|thighR',
    'upperArmL|foreArmL', 'upperArmR|foreArmR', 'thighL|shinL', 'thighR|shinR', 'thighL|thighR']);
  const physicsHooks = {
    filterContactPair: (c1, c2) => {
      const a = game.colliderInfo.get(c1), b = game.colliderInfo.get(c2);
      if (game.tools && game.tools.ignorePair(a, b)) return null;
      if (game.wrecks && game.wrecks.ignore(a, b)) return null;
      if (game.vehicles && game.vehicles.ignore(a, b)) return null;
      if (a && b && a.type === 'ragdoll' && b.type === 'ragdoll' && a.npc === b.npc) {
        if (ADJ.has(a.part + '|' + b.part) || ADJ.has(b.part + '|' + a.part)) return null;
      }
      return RAPIER.SolverFlags.COMPUTE_IMPULSE;
    },
    filterIntersectionPair: () => true,
  };
  world.timestep = 1 / 60;

  const settings = loadSettings(); if (VEHICLES[settings.spawnKind] || CARLIST[settings.spawnKind] || AIRLIST[settings.spawnKind]) settings.spawnKind = 'crate'; // those models are not there yet
  const game = {
    THREE, RAPIER, renderer, scene, camera, world, envMap, isMobile, settings,
    colliderInfo: new Map(), floaters: new Set(), timeScale: 1, simTime: 0,
    /** What the player looks like right now: the chosen character with whatever is worn over it. */
    get look() { const id = settings.playerModel || 'kodii', G = this.gear; return (G && G.on.size && geared(id + G.tail)) || id; },
    audio: new AudioEngine(), ui: null, player: null,
  };
  game.physicsHooks = physicsHooks;
  game.decals = new DecalSystem(scene, { tile: 2.5, res: 512, maxTiles: isMobile ? 70 : 160 });
  game.audio.setVolume(settings.volume ?? 1);
  const dot = softDotTexture(0.0);
  const smoke = smokeTexture();
  game.fx = {
    splash: new ParticleSystem(scene, { max: 1500, texture: softDotTexture(0.2, true) }),
    sparks: new StreakSystem(scene, { max: 900 }),
    tracers: new StreakSystem(scene, { max: 200 }),
    debris: new StreakSystem(scene, { max: 500, blending: THREE.NormalBlending }),
  }; game.plumes = new Plumes(game); Object.assign(game.fx, plumeSet(game.plumes)); const plumesReady = game.plumes.load().catch((e) => console.warn('No smoke pictures', e)); void smoke;
  void dot;
  game.perf = new Perf(game, renderer); game.gunModel = (id) => (WEAPONS[id] ? buildWeaponModel(id) : null); game.muzzleLight = glow(game, '#ffb45a', 0, 9, 2); game.fireLight = glow(game, '#ff8a3a', 0, 12, 2); scene.add(game.fireLight);
  scene.add(game.muzzleLight);

  setLoad(0.3, 'Building dev courtyard');
  game.map = buildMap(game);
  game.yard = new Yard(game);
  game.snow = new Snow(game); game.vehicles = new VehicleSystem(game); game.ride = new Ride(game); game.fires = new Fires(game); game.airport = new Airport(game); game.design = new RoomDesign(game, { setMode: (k) => setMode(k) }); game.studio = new Studio(game, { setMode: (k) => setMode(k), step: (dt) => photo.o.step(dt) }); game.places = [Harbour, Dishes, Polar, Neon, Mall, Station, Volcano, Waterpark, Warehouse, Rail, City, Rage].map((P) => new P(game)); game.ordnance = new Ordnance(game); game.airsnd = new AirSound(game); game.air = new Air(game); game.pilot = new Pilot(game); game.flora = new Flora(game); game.tracks = new Tracks(game); const floraReady = game.flora.load().catch((e) => console.warn('No trees', e));
  let shakeK = 0, shakeT = 0; game.shake = (k) => { shakeK = Math.min(3, Math.max(shakeK, k)); }; game.shakeCam = (dt) => { if (shakeK < 0.01) return; shakeT += dt * 38; shakeK *= Math.exp(-dt * 2.6); camera.rotation.x += Math.sin(shakeT * 1.13) * 0.012 * shakeK; camera.rotation.y += Math.sin(shakeT * 0.91 + 2) * 0.010 * shakeK; camera.rotation.z += Math.sin(shakeT * 0.77 + 1) * 0.014 * shakeK; };
  // a parachute: opens a moment after leaving the aircraft and swings the player down gently
  let canopy = null; game.chute = (at, v) => { const p = player.position; game.nudge(at.x - p.x, at.y - p.y, at.z - p.z); player.velocity.copy(v); player.grounded = false; player.chute = 0.001; if (!canopy) { const m = new THREE.MeshStandardMaterial({ color: '#d8703a', side: THREE.DoubleSide, roughness: 0.9 }), g = new THREE.SphereGeometry(3.4, 18, 7, 0, 6.2832, 0, 1.25), L = []; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; L.push(0, -5.2, 0, Math.cos(a) * 3.2, 1.1, Math.sin(a) * 3.2); } canopy = new THREE.Group(); canopy.add(new THREE.Mesh(g, m), new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L, 3)), new THREE.LineBasicMaterial({ color: '#e8e4d8' }))); canopy.traverse((o) => { o.castShadow = true; }); scene.add(canopy); } };
  game.chuteStep = (dt) => { if (!player.chute) { if (canopy) canopy.visible = false; return; } player.chute += dt; const k = clamp((player.chute - 0.7) / 1.1, 0, 1), v = player.velocity; if (k > 0) { v.y = Math.max(v.y, -60 + 54.5 * k); if (v.y < -5.5) v.y += (-5.5 - v.y) * Math.min(1, dt * 3 * k); v.x *= Math.exp(-dt * 0.8 * k); v.z *= Math.exp(-dt * 0.8 * k); } canopy.visible = k > 0; canopy.position.set(player.position.x, player.position.y + 6.8, player.position.z); canopy.scale.set(0.25 + 0.75 * k, 0.6 + 0.4 * k, 0.25 + 0.75 * k); canopy.rotation.set(Math.sin(player.chute * 1.1) * 0.12, 0, Math.cos(player.chute * 0.9) * 0.12); if (player.grounded || player.dead) { player.chute = 0; canopy.visible = false; } };
  game.nudge = (x, y, z) => { const p = player.position; p.x += x; p.y += y; p.z += z; pBody.setTranslation({ x: p.x, y: p.y + (player.duck || player.crouch ? 0.78 : 0.92), z: p.z }, true); if (y) { player.velocity.y = Math.max(0, player.velocity.y); player.grounded = true; } };

  // ---------------- UI helpers
  const toastEl = $('toast');
  let toastT = 0;
  const hit = $('hitmarker');
  game.ui = {
    toast(msg, ms = 1800) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), ms); },
    hitmarker(head) {
      hit.classList.remove('show', 'head'); void hit.offsetWidth;
      hit.classList.add('show'); if (head) hit.classList.add('head');
    },
    weaponChanged(ws) {
      const info = ws.hudInfo();
      if (!info) return;
      $('w-name').textContent = info.name;
      $('w-mode').textContent = info.mode;
      $('ammo-mag').textContent = info.mag;
      $('ammo-res').textContent = info.reserve;
      menu?.markWeapons(ws);
    },
  };

  // ---------------- player
  const pBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(MAP.spawn.x, MAP.spawn.y + 0.92, MAP.spawn.z));
  const pCol = world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.32).setCollisionGroups(igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP)), pBody);
  const solidFor = (c) => { const i = game.colliderInfo.get(c.handle); return !(i && i.flap && !i.flap.calm); };
  game.pCol = pCol;   game.colliderInfo.set(pCol.handle, { type: 'player' });
  const cc = world.createCharacterController(0.02);
  cc.setUp({ x: 0, y: 1, z: 0 });
  cc.enableAutostep(0.42, 0.22, true);
  cc.enableSnapToGround(0.35);
  cc.setMaxSlopeClimbAngle(50 * Math.PI / 180);
  cc.setApplyImpulsesToDynamicBodies(true);
  cc.setCharacterMass(80);
  const player = {
    position: new THREE.Vector3(MAP.spawn.x, MAP.spawn.y, MAP.spawn.z),
    velocity: new THREE.Vector3(), yaw: MAP.spawn.yaw, pitch: 0, recoilPitch: 0,
    speed: 0, grounded: false, moveVel: new THREE.Vector3(), body: pBody, collider: pCol, inWater: false, stepDist: 0, eyeOffset: 0,
    knee: { x: 0, v: 0 }, crouch: false, crouchK: 0, duck: false, duckK: 0, air: 0, airT: 0, jumpT: 9, landT: 9, leadLeg: 1,
    addRecoil(p, y) { if (game.vr && game.vr.on) return; /* the real hand holds it */ this.pitch += p * 0.55; this.recoilPitch += p * 0.45; this.yaw += y; },
    health: 100, dead: false, hurtAt: -10, deadAt: 0, roll: 0,
    voice: { type: 'm', rate: 1.0 },
    /** Take damage from an attacker at world position `from` ('melee' or 'gunshot'). */
    hurt(amount, from, kind = 'gunshot') {
      if (this.dead || game.vehicles.driving || (!settings.playerDamage && !game.net.on) || (mode !== 'play' && mode !== 'menu' && mode !== 'desk')) return; if (game.rp.soak(amount)) amount = 0;
      this.health = Math.max(0, this.health - amount);
      this.hurtAt = clock;
      game.friends.defend(from);
      const dx = this.position.x - from.x, dz = this.position.z - from.z;
      const d = Math.max(1e-3, Math.hypot(dx, dz));
      if (kind === 'burn') { hurtFlash = Math.min(1, hurtFlash + 0.25); if (this.health <= 0) { this.die(from, false, 'burn'); return; } if (clock - lastPain > 1.1) { lastPain = clock; playVoice(game, { x: this.position.x, y: this.position.y + 1.5, z: this.position.z }, this.voice, 'scream', 0.9, { pain: 0.5 }); } return; }
      const blast = kind === 'blast', melee = kind === 'melee' || blast; this.blow = amount / 60;
      // shoved away from the hit, view knocked off target
      this.velocity.x += (dx / d) * (melee ? 3.4 : 1.1);
      this.velocity.z += (dz / d) * (melee ? 3.4 : 1.1);
      if (melee && this.grounded) this.velocity.y = Math.max(this.velocity.y, 1.6);
      this.recoilPitch += rand(0.03, 0.08) * (melee ? 1.6 : 1);
      this.yaw += rand(-0.03, 0.03) * (melee ? 2 : 1);
      hurtFlash = Math.min(1, hurtFlash + 0.35 + amount / 40);
      hurtFrom.set(from.x, 0, from.z);
      hurtDirT = 1.2;
      const head = { x: this.position.x, y: this.position.y + 1.5, z: this.position.z };
      if (!melee) fleshSound(game, head, 0.7);
      if (this.health <= 0) { this.die(from, melee, kind); return; }
      if (clock - lastPain > 0.45) { lastPain = clock; playVoice(game, head, this.voice, Math.random() < 0.6 ? 'hit' : 'grunt', 0.55); }
    },
    /** What the others see on this player: kept for the body that falls. A limb or a head only comes off with the shot that kills. */
    wound(put, k) { const c = this.corpse; if (this.dead) { if (c && game.characters.npcs.includes(c)) put(c); return; } this.marks.push([game.simTime, put, k]); if (this.marks.length > 12) this.marks.shift(); },
    /** A small cut from a splinter: it hurts, but it neither pushes nor kills. */
    sting(amount) { if (this.dead || game.vehicles.driving || (!settings.playerDamage && !game.net.on) || mode !== 'play' || this.health <= 12) return false; this.health = Math.max(12, this.health - amount); this.hurtAt = clock; hurtFlash = Math.min(1, hurtFlash + 0.22); this.recoilPitch += rand(0.004, 0.012); if (clock - lastPain > 1.4) { lastPain = clock; playVoice(game, { x: this.position.x, y: this.position.y + 1.5, z: this.position.z }, this.voice, 'grunt', 0.4); } return true; },
    marks: [], lame: 0,
    /** The gun went off while it pointed at its owner. */
    ownWound(hit, d) {
      if (this.dead) return; if (!settings.playerDamage && !game.net.on) { game.ui.toast('Player damage is switched off in the options'); return; } if (hit.part === 'head') { this.health = 0; this.hurtAt = clock; blackout.start(); game.hush(true); this.die(hit.from, false, 'self'); return; }
      const amount = Math.min(woundOf(hit.part, d), Math.max(12, this.health - 1)), leg = /thigh|shin|foot/.test(hit.part), back = this.position.clone().addScaledVector(hit.dir, -1); this.hurt(amount, back, 'gunshot'); if (this.dead) return; const D = hit.dir; game.characters.blood.hit(hit.point, D, D.clone().negate(), 0.8, { x: 0, y: 0, z: 0 }); if (game.gore) game.gore.own(hit.part.replace('foot', 'shin').replace('mouth', 'torso'), hit.point, D); if (leg) this.lame = clock + 9;
    },
    die(from, melee, how = melee ? 'melee' : 'gunshot') {
      if (this.fly && game.setFly) game.setFly(false);
      this.dead = true;
      this.deadAt = clock;
      this.roll = 0;
      hurtFlash = hurtDirT = 0;
      input.fire = false; input.ads = false; touch.fire = false;
      // whoever was shooting at the player stands down
      game.characters.playerHostileUntil = -1;
      if (!game.audio.sfx('death')) playVoice(game, { x: this.position.x, y: this.position.y + 1.5, z: this.position.z }, this.voice, 'hit', 0.8);
      // the body falls as a ragdoll and the camera pulls out behind it; only the ground stops the player's own capsule now
      if (game.carry.busy) game.carry.drop(true);
      if (game.tools.held) game.tools.release(false);
      if (this.corpse && game.characters.npcs.includes(this.corpse)) game.characters.remove(this.corpse);
      this.corpse = game.characters.spawnPlayerBody(game.look, this.position, this.yaw + Math.PI, this.velocity);
      const W = this.marks; this.marks = []; for (const [t, put, k] of W) if (!/[hs]/.test(k) || game.simTime - t < 1) put(this.corpse); if (!game.net.hitBy && how !== 'self') game.gore.slain(this.corpse, from, how, this.blow);
      const d = new THREE.Vector3(this.position.x - from.x, 0, this.position.z - from.z); if (d.lengthSq() < 1e-6) d.z = 1; d.normalize();
      if (!melee && how !== 'self') game.characters.blood.hit(new THREE.Vector3(this.position.x, this.position.y + 1.2, this.position.z).addScaledVector(d, 0.14), d, d.clone().negate(), 1, { x: 0, y: 0, z: 0 });
      pCol.setCollisionGroups(igroups(GROUP.PLAYER, GROUP.STATIC));
      this.velocity.x = this.velocity.z = 0;
      deathCam.k = 0; deathCam.eye.copy(camera.position); deathCam.at.set(this.position.x, this.position.y + 1.1, this.position.z);
      // back to a wall: swing round to the nearest side with room
      deathCam.turn = 0; let best = -1;
      for (const a of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6]) { const w = deathRoom(-0.42, this.yaw + a); if (w > best + 0.3) { best = w; deathCam.turn = a; } if (w >= DEATH.dist - 0.4) break; }
    },
    respawn() {
      this.dead = false; this.marks.length = 0; this.lame = 0;
      if (blackout.on) { blackout.end(); game.hush(false); } if (game.gore) game.gore.own(null);
      this.health = 100;
      this.roll = 0; this.eyeOffset = 0;
      deathEl.style.opacity = 0;
      pCol.setCollisionGroups(igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP));
      this.reset();
      game.ui.toast('Respawned');
    },
    reset() {
      if (this.crouch && game.setCrouch) { this.crouch = false; pCol.setHalfHeight(0.6); for (const b of document.querySelectorAll('.tbtn.crouch')) b.classList.remove('on'); }
      this.position.set(MAP.spawn.x, MAP.spawn.y, MAP.spawn.z);
      this.velocity.set(0, 0, 0);
      this.yaw = MAP.spawn.yaw; this.pitch = 0; this.recoilPitch = 0;
      pBody.setTranslation({ x: this.position.x, y: this.position.y + 0.92, z: this.position.z }, true);
    },
  };
  game.player = player;
  // health, damage feedback and death
  let clock = 0, lastPain = -10, hurtFlash = 0, hurtDirT = 0;
  const hurtFrom = new THREE.Vector3();
  const deathEl = $('death'), hurtEl = $('hurt'), hurtDirEl = $('hurt-dir');
  const healthEl = $('health'), hpNum = $('hp-num'), hpFill = $('hp-fill');
  const blackout = game.blackout = new Blackout(game);
  /** Nothing to hear while the screen is black. */
  game.hush = (v) => game.audio.hush && game.audio.hush(v);
  const deathCam = { k: 0, d: 0, turn: 0, pitch: 0, eye: new THREE.Vector3(), at: new THREE.Vector3(), out: new THREE.Vector3(), ray: new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }) };
  /** How far the camera can stand back from the body, looking along this pitch and yaw. */
  function deathRoom(pitch, yaw) {
    const D = deathCam, c = Math.cos(pitch); D.ray.origin = D.at; D.ray.dir = { x: Math.sin(yaw) * c, y: -Math.sin(pitch), z: Math.cos(yaw) * c };
    const h = world.castRay(D.ray, DEATH.dist + 0.3, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.PROP), pCol);
    return h ? h.timeOfImpact - 0.3 : DEATH.dist;
  }
  /** Third person after death: swings out of the head to a spot behind the body, looking around still turns it. */
  function updateDeathCam(dt) {
    const D = deathCam, body = player.corpse && player.corpse.ragdoll && player.corpse.ragdoll.parts.torso.body;
    if (body && body.isValid()) { const t = body.translation(); _dt.set(t.x, t.y + 0.22, t.z); D.at.lerp(_dt, 1 - Math.exp(-dt * 9)); }
    if (D.k < 1) { player.pitch += (-0.42 - player.pitch) * Math.min(1, dt * 6); const s = Math.min(1, dt * 7); player.yaw += D.turn * s; D.turn *= 1 - s; }
    D.k = Math.min(1, D.k + dt / 0.55);
    // walls, floors and props keep the camera on this side of them; with no room behind the body it looks from higher up
    let want = 0, pitch = player.pitch;
    for (let p = player.pitch, i = 0; i < 6 && want < 1.7; i++, p = Math.max(-1.5, p - 0.26)) { const w = deathRoom(p, player.yaw); if (w > want + 0.05) { want = w; pitch = p; } if (p <= -1.5) break; }
    D.pitch = D.k < 0.2 ? player.pitch : D.pitch + (pitch - D.pitch) * Math.min(1, dt * 8); want = Math.max(0.35, deathRoom(D.pitch, player.yaw));
    camera.rotation.set(D.pitch, player.yaw, 0); D.out.set(0, 0, 1).applyQuaternion(camera.quaternion);
    D.d = D.k < 1 || want < D.d ? want : D.d + (want - D.d) * Math.min(1, dt * 5);
    const e = D.k * D.k * (3 - 2 * D.k);
    camera.position.copy(D.at).addScaledVector(D.out, D.d).lerp(D.eye, 1 - e);
  }
  const _dt = new THREE.Vector3();
  function updateHealth(dt) {
    clock += dt; blackout.frame(dt);
    if (!settings.playerDamage && !game.net.on && (player.health < 100 || player.dead)) { if (player.dead) player.respawn(); player.health = 100; }
    if (player.dead) {
      const t = clock - player.deadAt, k = clamp((t - DEATH.red) / DEATH.fade, 0, 1);
      deathEl.style.opacity = (Math.min(1, t * 8) * (1 - k * k * (3 - 2 * k))).toFixed(3);
      if (t >= DEATH.respawn && game.rp.mayRise()) player.respawn();
    } else if (clock - player.hurtAt > 5 && player.health < 100) {
      player.health = Math.min(100, player.health + 9 * dt);
    }
    hurtFlash = Math.max(0, hurtFlash - dt * 1.4);
    const low = player.health < 30 && !player.dead ? 0.25 + 0.12 * Math.sin(clock * 5) : 0;
    hurtEl.style.opacity = (game.hurtK = Math.min(1, Math.max(hurtFlash, low))).toFixed(3);
    hurtDirT = Math.max(0, hurtDirT - dt);
    if (hurtDirT > 0) {
      // arrow around the crosshair pointing toward the attacker
      const a = Math.atan2(hurtFrom.x - player.position.x, hurtFrom.z - player.position.z);
      const rel = a - (player.yaw + Math.PI);
      hurtDirEl.style.transform = `rotate(${-rel}rad)`;
    }
    hurtDirEl.style.opacity = Math.min(1, hurtDirT * 1.5).toFixed(3);
    healthEl.classList.toggle('off', !settings.playerDamage);
    const hp = Math.ceil(player.health);
    if (hpNum.textContent !== String(hp)) hpNum.textContent = hp;
    hpFill.style.transform = `scaleX(${(player.health / 100).toFixed(3)})`;
    healthEl.classList.toggle('low', player.health < 30);
  }

  setLoad(0.4, 'Spawning voxel roster');
  game.characters = new CharacterManager(game);
  game.characters.spawnLineup();

  const playerBody = new PlayerBody(game);
  /** The figure shown in the mirror, in the hands and to the others, after a change of clothes. */
  game.dressUp = () => { const id = game.look; weapons.setPlayerModel(id); playerBody.set(id); };
  game.playerBody = playerBody; game.legs = new Legs(game);
  game.map.sun.shadow.camera.layers.enable(SHADOW_ONLY_LAYER);

  setLoad(0.5, 'Machining firearms');
  game.paint = new PaintSystem(game);
  game.art = new ArtSystem(game);
  const weapons = new WeaponSystem(game);
  game.weapons = weapons;
  game.tools = new ToolSystem(game);
  game.destruction = new DestructionSystem(game); game.wrecks = new Wrecks(game);
  game.sheets = new SheetSystem(game);
  game.destruction.sheets = game.sheets;
  game.devices = new DeviceSystem(game);
  game.carry = new CarrySystem(game); game.hands = new Hands(game);
  game.voices = new Voices(game); game.atc = new Atc(game); game.friends = new Friends(game); game.pointer = new Pointer(game); game.aftermath = new Aftermath(game); game.airlist = AIRLIST; game.carModelOf = carReady; game.fail = new Failures(game); game.cabin = new Cabin(game); game.crew = new Crew(game); savedFriends(() => game.friends.saved);
  game.friends.onSaved = () => { forgetCatalogue(); if (menu && menu.tab === 'npcs') menu.renderLeft(); };
  // while something is typed the keys belong to the text field, and the mouse is free
  game.onChat = (on) => { keys.clear(); input.fire = input.ads = false; touch.fire = false; if (on) { if (document.pointerLockElement) document.exitPointerLock(); } else if (mode === 'play') requestLock(); };
  game.saveSettings = game.keepSettings = () => saveSettings(settings);
  game.devices.start();

  let mode = 'start', mainPanel = null, photo = null;
  let menu = null, main = null;

  const bench = new Workbench(game, {
    onComplete: () => {
      weapons.unlocked.smg = true;
      weapons.equip('smg');
      game.ui.toast('Luty SMG assembled and equipped');
      setMode('play');
    },
    onCancel: () => setMode('play'),
  });
  game.bench = bench;

  // ---------------- input state
  const keys = new Set();
  const input = game.input = {
    fire: false, firePressed: false, ads: false, adsPressed: false, rotate: false, snap: false, reload: false, modeToggle: false, jump: false,
    mouseDX: 0, mouseDY: 0, speed: 0, sprint: false, grounded: true, strafe: 0, landed: 0, menu: false,
  };
  const touch = { move: { x: 0, y: 0 }, adsToggle: false, fire: false, sprint: false, hold: new Set() }, drive = { wheel: 0, view: false };
  let locked = false;
  // Free-look fallback for embeds that refuse pointer lock: the cursor is hidden over the
  // canvas and raw mouse movement steers the camera; Esc pauses.
  let freeLook = false;
  function enableFreeLook() {
    if (freeLook || isMobile) return;
    freeLook = true;
    document.body.classList.add('freelook');
    if (mode === 'play') game.ui.toast('Mouse capture unavailable here: move the mouse to look, Esc pauses');
  }

  /** A controller needs no captured mouse; the first real mouse movement gives the mouse its place back. */
  function quietLook(on = true) { if (isMobile || locked) return; freeLook = on; document.body.classList.toggle('freelook', on); }

  function requestLock() {
    if (isMobile || (game.vr && game.vr.on)) return; if (game.ctl && game.ctl.on) { quietLook(); return; }
    const el = renderer.domElement;
    if (!el.requestPointerLock) { enableFreeLook(); return; }
    freeLook = false;
    document.body.classList.remove('freelook');
    try {
      const r = el.requestPointerLock({ unadjustedMovement: false });
      if (r && r.catch) r.catch(() => enableFreeLook());
    } catch (e) { enableFreeLook(); }
    setTimeout(() => { if (mode === 'play' && !locked) enableFreeLook(); }, 900);
  }

  /**
   * The world is drawn in two slices, far and then near, each with the full depth range to itself. One range from a few
   * centimetres to the horizon leaves so little for the distance that paint, doors and markings flicker through each other.
   */
  game.drawWorld = (cam = camera) => {
    game.studio.before(cam); game.snow.frame(cam); game.plumes.fill(cam); game.flora.fill(cam); game.perf.frame(cam);
    renderer.clear(); const n = cam.near, f = cam.far, mid = f > 2000 ? 55 : 24, sm = renderer.shadowMap, auto = sm.autoUpdate, world = scene.matrixWorldAutoUpdate; if (n > mid * 0.5 || f < mid * 3 || (isMobile && f <= 500)) { renderer.render(scene, cam); return; }
    cam.near = mid; cam.updateProjectionMatrix(); renderer.render(scene, cam); renderer.clearDepth(); cam.near = n; cam.far = mid * 1.002; cam.updateProjectionMatrix(); sm.autoUpdate = false; scene.matrixWorldAutoUpdate = false; const sky = game.map.sky, on = sky.visible; sky.visible = false; game.flora.close(true); const rl = game.map.rail; if (rl) rl.close(true); try { renderer.render(scene, cam); } finally { game.flora.close(false); if (rl) rl.close(false); sm.autoUpdate = auto; scene.matrixWorldAutoUpdate = world; sky.visible = on; cam.far = f; cam.updateProjectionMatrix(); }
  };
  game.setMode = (m) => setMode(m);
  game.getMode = () => mode;
  function setMode(m) {
    if (m === 'play' && game.studio && game.studio.on) { if (mode === 'studio' || mode === 'loading') { mode = 'studio'; return; } m = 'studio'; } // menus and photo mode lead back to it
    if (m === 'photo' && (mode === 'photo' || !photo || player.dead || mode === 'bench' || mode === 'main' || mode === 'loading')) return;
    const was = mode; mode = m;
    if (was === 'photo') { photo.leave(); game.studio.back(); }
    $('start').classList.toggle('show', m === 'start' || m === 'paused');
    $('start').classList.toggle('paused', m === 'paused');
    if (m === 'main') { keys.clear(); input.fire = false; input.ads = false; touch.fire = false; if (document.pointerLockElement) document.exitPointerLock(); game.vehicles.driving && game.vehicles.exit(true); main.open(mainPanel); mainPanel = null; } else if (main && main.on) main.close();
    $('hud').classList.toggle('hide', m === 'bench' || m === 'main' || m === 'design' || m === 'studio');
    $('copier').classList.toggle('show', m === 'copier');
    if (m === 'copier') { keys.clear(); input.fire = false; input.ads = false; touch.fire = false; if (document.pointerLockElement) document.exitPointerLock(); }
    document.body.classList.toggle('playing', m === 'play'); $('touch').classList.toggle('hide', m !== 'play' && m !== 'menu'); $('zoomer').classList.toggle('hide', m !== 'play');
    $('touch').classList.toggle('menu-open', m === 'menu');
    const spawnLbl = document.querySelector('#touch .spawn .lbl');
    if (spawnLbl) spawnLbl.textContent = m === 'menu' ? 'CLOSE' : 'SPAWN';
    if (m === 'menu') { keys.clear(); input.fire = false; input.ads = false; touch.fire = false; menu.open(); if (document.pointerLockElement) document.exitPointerLock(); }
    else { menu?.close(); game.finder?.close(); }
    if (m === 'desk' || m === 'design' || m === 'studio') { keys.clear(); for (const k of ['fire', 'firePressed', 'ads', 'adsPressed', 'reload', 'rotate', 'snap', 'jump', 'modeToggle', 'inspect', 'inspectHeld']) input[k] = false; touch.fire = touch.adsToggle = touch.sprint = false; touch.move.x = touch.move.y = 0; touch.hold.clear(); pad.reset(); game.friends.close(); document.body.classList.remove('scoped'); if (document.pointerLockElement) document.exitPointerLock(); }
    if (m === 'bench') { if (document.pointerLockElement) document.exitPointerLock(); bench.open(); }
    if (m === 'photo') { keys.clear(); for (const k of ['fire', 'firePressed', 'ads', 'adsPressed', 'reload', 'rotate', 'snap', 'jump', 'modeToggle']) input[k] = false; touch.fire = touch.adsToggle = touch.sprint = false; touch.move.x = touch.move.y = 0; touch.hold.clear(); pad.reset(); game.friends.close(); document.body.classList.remove('scoped'); photo.enter(); }
    if (m === 'play') requestLock();
  }

  const FREE = ARCHETYPES.filter((a) => !a.locked);
  function spawnNPC(id) {
    const saved = id.startsWith('friend:') ? id.slice(7) : null; if (!saved && !isUnlocked(id)) return;
    const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    const p = player.position.clone().addScaledVector(fwd, 3.2);
    p.x = clamp(p.x, MAP.minX + 1, MAP.maxX - 1);
    p.z = clamp(p.z, MAP.minZ + 1, MAP.maxZ - 1);
    const ray = new RAPIER.Ray({ x: p.x, y: p.y + 3, z: p.z }, { x: 0, y: -1, z: 0 });
    const h = world.castRay(ray, 8, true, undefined, igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.PROP));
    if (h) p.y = p.y + 3 - (h.timeOfImpact ?? h.toi) + 0.02;
    const yaw = Math.atan2(player.position.x - p.x, player.position.z - p.z);
    const T = game.crew.target(), into = T && (game.crew.mode || (T.in ? 'auto' : 'ground')) !== 'ground' ? game.crew.seatOf(T.q, game.crew.mode) : null;
    if (T && T.in && !into && (game.vehicles.driving || !T.q.onG)) { game.ui.toast('Every seat is taken'); return; }
    if (into && !game.net.guest) { const w = T.q.world(into.s.eye.clone().setY(into.s.seat - 0.47), new THREE.Vector3()), n = saved ? game.friends.spawnSaved(saved, w, T.q.yaw) : game.characters.spawn(id, w, T.q.yaw); if (!n) return; undoStack.push({ type: 'npc', obj: n }); if (n.behavior === 'entity' || !game.crew.put(n, T.q, into)) game.ui.toast('They do not fit into that seat'); else game.ui.toast(`${game.friends.mind(n).name} sits in the ${{ co: 'co-pilot seat', pilot: 'pilot seat', gun: 'gunner seat', cabin: T.q.isAir ? 'cabin' : 'passenger seat' }[into.k]}`); if (menu) menu.seats(); return; }
    if (game.net.guest) { const s = saved && game.friends.saved.find((q) => q.id === saved); game.net.wantNPC(s ? s.arch : id, p, yaw, { ...(s ? { seed: s.seed, dye: s.dye, gun: s.gun, name: s.name } : {}), ...(into ? { car: T.q, seat: T.q.seats.indexOf(into.s) } : {}) }); return; }
    const npc = saved ? game.friends.spawnSaved(saved, p, yaw) : game.characters.spawn(id, p, yaw);
    if (saved) { if (npc) undoStack.push({ type: 'npc', obj: npc }); return; }
    if (npc) undoStack.push({ type: 'npc', obj: npc });
    const a = ARCHETYPES.find((x) => x.id === id);
    game.ui.toast(`Spawned ${a ? a.name : id}`);
  }

  // One undo stack for everything the player spawns (props, NPCs, constraints...), newest last.
  const undoStack = [];
  game.pushUndo = (u) => { undoStack.push(u); if (undoStack.length > 400) undoStack.shift(); };
  const spawnPaper = game.spawnPaper = (kind, p, n, yaw) => { const s = game.sheets.spawn(kind, p, n, yaw); undoStack.push({ type: 'fn', undo: () => { if (!game.sheets.list.includes(s)) return false; if (game.sheets.hand && game.sheets.hand.sheet === s) game.sheets.letGo(true); game.sheets.remove(s); return true; } }); return s; };
  function spawnPropAhead(kind) {
    const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    const p = player.position.clone().addScaledVector(fwd, 2.6);
    p.x = clamp(p.x, MAP.minX + 0.8, MAP.maxX - 0.8);
    p.z = clamp(p.z, MAP.minZ + 0.8, MAP.maxZ - 0.8);
    if (isSetup(kind)) { const s = new THREE.Vector3(p.x, p.y + 0.02, p.z), h = world.castRay(new RAPIER.Ray({ x: p.x, y: p.y + 1.2, z: p.z }, { x: 0, y: -1, z: 0 }), 6, true, undefined, igroups(GROUP.PLAYER, GROUP.STATIC)); if (h) s.y = p.y + 1.2 - (h.timeOfImpact ?? h.toi); game.pcs.setup(s, player.yaw); game.ui.toast(`Spawned ${propName(kind)}`); return; }
    if (isPaper(kind)) { p.y += 0.02; spawnPaper(kind, p, null, player.yaw); game.ui.toast(`Spawned ${propName(kind)}`); return; }
    const prop = game.map.spawnProp(kind, p.x, p.z, player.yaw + (Math.random() - 0.5) * 0.6);
    if (prop) undoStack.push({ type: 'prop', obj: prop });
    game.ui.toast(`Spawned ${propName(kind)}`);
  }

  /** Set an object from the finder down in front of the player. */
  game.placeFound = (id) => { spawnPropAhead(id); setMode('play'); };

  function selectWeapon(id) {
    game.carry.drop();
    if (WEAPONS[id].needsAssembly && !weapons.unlocked[id]) { setMode('bench'); return; }
    if (weapons.cur === id) game.audio.sfx('select'); weapons.equip(id);
    game.ui.toast(`Equipped ${WEAPONS[id].name}`);
  }

  function cycleWeapon(dir) {
    game.carry.drop();
    const list = WEAPON_ORDER.filter((id) => !WEAPONS[id].needsAssembly || weapons.unlocked[id]);
    const i = list.indexOf(weapons.cur);
    weapons.equip(list[(i + dir + list.length) % list.length]);
  }

  /** Go to a map: its models are fetched first, then it is built behind a loading screen. */
  /** Look round once behind the loading screen, so every picture and shape is already on the graphics card when the map is shown. */
  async function warmUp() {
    const q = camera.quaternion.clone(), p = camera.position.clone(); try { for (let i = 0; i < 4; i++) { camera.position.copy(p); camera.rotation.set(-0.05, i * Math.PI / 2 + 0.4, 0); camera.updateMatrixWorld(); if (game.airport.T && game.map.id === 'airport') game.airport.T.tick(0.001, camera); game.drawWorld(camera); await new Promise((r) => setTimeout(r)); } } catch (e) { console.warn('Warm-up', e); } camera.position.copy(p); camera.quaternion.copy(q); camera.updateMatrixWorld();
  }
  async function loadMap(id) {
    if (game.net.guest && !game.net.coming) game.net.leave('You left the server');
    game.studio.moving(); const was = mode, yard = id === 'yard'; mapLoading.show(id); mode = 'loading'; await new Promise((r) => setTimeout(r, 60));
    try {
      if (yard) await game.yard.ensure((f) => mapLoading.set(f * 0.45, 'Loading aircraft, cars and machines'));
      if (game.vehicles.driving) game.vehicles.exit(true); game.ride.clear(); if (game.map.rail && game.map.rail.on) game.map.rail.drop(); if (player.dead) player.respawn(); if (player.corpse && game.characters.npcs.includes(player.corpse)) game.characters.remove(player.corpse);
      if (game.carry.busy) game.carry.drop(true); game.aftermath.clear(); game.fail.clear(); game.cabin.clear(); game.crew.clear(); game.atc.clear(); game.voices.stop(); game.fires.clear(); game.glide = null; game.characters.removeAll(); game.characters.clearBlood(); game.paint.clear(); weapons.clearDebris(); game.ordnance.clear(); game.airsnd.clear(); player.chute = 0; for (const k of Object.keys(game.fx)) game.fx[k].clear(); undoStack.length = 0;
      game.yard.onStep = (f, t) => mapLoading.set(yard ? 0.45 + f * 0.55 : f, t); await game.map.load(id); game.yard.onStep = null; game.net.moved(id); lineup(); player.reset(); game.friends.arrive(); weapons.refill(); game.ui.weaponChanged(weapons); updatePlayer(1 / 60); game.map.update(1 / 60, game.simTime, camera); await game.perf.warm(scene, camera); await warmUp(); if (menu) menu.renderGrid();
      return true;
    } catch (err) { console.error(err); game.ui.toast('That map could not be loaded'); if (game.map.id === undefined || (yard && !game.map.props.length)) await game.map.load('grid'); return false; } finally { mapLoading.hide(); if (mode === 'loading') mode = was; }
  }
  game.loadMap = loadMap; Object.defineProperty(game, 'alone', { get: () => !(game.net && game.net.link) }); // on a server nobody shows up unless a player spawns them
  function lineup() { if (!game.alone || !settings.crowd) return; const L = game.map.lineup; if (!L) { game.characters.spawnLineup(); return; } for (const [id, x, z, y = 0] of L) game.characters.spawn(id, new THREE.Vector3(x, y, z), Math.random() * 6); }

  async function resetMap() {
    if (game.net.guest) { game.ui.toast('Only the host can reset the map'); return; }
    if (game.map.id !== 'grid') { menu.close(); if (await loadMap(game.map.id)) game.ui.toast('Map reset'); setMode('play'); return; }
    if (player.dead) player.respawn();
    game.characters.removeAll();
    game.characters.clearBlood();
    game.decals.clear(); game.paint.clear();
    weapons.clearDebris();
    for (const k of Object.keys(game.fx)) game.fx[k].clear();
    game.map.resetProps(); game.net.moved('grid');
    game.characters.spawnLineup();
    player.reset(); game.friends.arrive();
    weapons.refill();
    game.ui.weaponChanged(weapons);
    game.ui.toast('Map reset');
  }

  game.finder = new Finder(game);
  game.net = new Net(game);
  game.rp = new Rp(game);
  game.voicechat = new VoiceChat(game); game.cams = new Cams(game); game.disk = new Disk(game); game.board = new Board(game); game.pcs = new PCs(game); game.desk = new Desk(game);
  game.openNPCs = () => { setMode('menu'); menu.setTab('npcs'); };
  menu = game.menu = new SpawnMenu(game, {
    onWeapon: (id) => {
      if (game.studio.on) { game.studio.ui.take('gun', id); return; }
      if (game.design.on) { game.design.refuse(); return; }
      if (WEAPONS[id].needsAssembly && !weapons.unlocked[id]) { menu.close(); setMode('bench'); return; }
      selectWeapon(id);
    },
    onNPC: (id) => { if (game.studio.on) { game.studio.ui.take('npc', id); return; } if (game.design.on) { game.design.refuse(); return; } spawnNPC(id); },
    // picking a prop closes the menu and hands over the tool gun loaded with it
    onProp: (id) => {
      if (game.studio.on) { game.studio.ui.take('prop', id); return; }
      if (game.design.on) { game.design.add(id); return; }
      game.tools.setSpawnKind(id);
      weapons.equip('toolgun');
      saveSettings(settings);
      setMode('play');
      game.ui.toast(`Tool gun: ${propName(id)}`);
    },
    // vehicle models only come down the wire the first time one is wanted
    onVehicle: async (id) => {
      if (game.studio.on) { game.studio.ui.take('car', id); return; }
      if (game.design.on) { game.design.refuse(); return; }
      if (!game.vehicles.ready(id)) { game.ui.toast('Loading the vehicle model'); try { await game.vehicles.ensure(id); } catch (err) { console.error(err); game.ui.toast('The vehicle models did not load'); return; } }
      game.tools.setSpawnKind(id); game.tools.setTool('spawner'); weapons.equip('toolgun'); setMode('play'); game.ui.toast(`Tool gun: ${game.vehicles.name(id)}`);
    },
    onTool: (id) => { if (game.studio.on) { game.studio.ui.take('tool', id); return; } if (game.design.on) { game.design.refuse(); return; } game.tools.setTool(id); if (weapons.cur === 'toolgun') game.audio.sfx('select'); weapons.equip('toolgun'); game.ui.weaponChanged(weapons); saveSettings(settings); },
    onToolSetting: (tool, k, v) => { game.tools.setSetting(tool, k, v); saveSettings(settings); },
    onGlow: (hex) => { game.tools.setGlowColor(hex); saveSettings(settings); },
    onClearProps: () => { game.map.clearSpawnedProps(); game.ui.toast('Spawned props removed'); },
    onClearConstraints: () => { game.tools.clearConstraints(); game.ui.toast('Constraints removed'); },
    onPhysgun: () => { if (game.studio.on) { game.studio.ui.take('tool', ''); return; } if (game.design.on) { game.design.refuse(); return; } selectWeapon('physgun'); },
    onToolgun: () => { if (game.studio.on) { game.studio.ui.take('tool', ''); return; } if (game.design.on) { game.design.refuse(); return; } selectWeapon('toolgun'); },
    onPlayerModel: (id) => { settings.playerModel = id; game.dressUp(); saveSettings(settings); },
    onFov: (v) => { settings.fov = v; saveSettings(settings); },
    onSlow: (v) => { settings.slowmo = v; },
    onSens: (v) => { settings.sens = v; saveSettings(settings); },
    onWind: (v) => { settings.wind = v; saveSettings(settings); },
    onLook: (k, v) => { settings[k] = v; saveSettings(settings); game.perf.apply(); }, onGore: (v) => { game.wrathblood.setIntensity(v); saveSettings(settings); if (!v) game.characters.clearBlood(); }, onGoreTest: () => { setMode('play'); game.wrathblood.test(); }, onCrowd: (v) => { settings.crowd = v; saveSettings(settings); if (game.crowd) game.crowd.resize(); },
    onToggle: (k, v) => { settings[k] = v; saveSettings(settings); if (k === 'crosshair') showCross(); if (k === 'gore' && !v) game.characters.clearBlood(); if (k === 'voices' && !v) game.voices.stop(); },
    onClearDecals: () => { game.decals.clear(); game.paint.clear(); game.characters.clearBlood(); game.ui.toast('Decals cleared'); },
    onClearRagdolls: () => { game.characters.clearRagdolls(); weapons.clearDebris(); game.ui.toast('Ragdolls and debris cleared'); },
    onRemoveNPCs: () => { game.characters.removeAll(); game.ui.toast('All NPCs removed'); },
    onRefill: () => { weapons.refill(); game.ui.weaponChanged(weapons); game.ui.toast('Ammo refilled'); },
    onReset: () => resetMap(),
    onClose: () => (game.studio.on ? game.studio.ui.menuBack() : game.design.on ? game.design.back() : setMode('play')),
  });

  game.onToolSettings = () => menu.refreshTool();
  weapons.equip('physgun');

  // ---------------- desktop input
  window.addEventListener('keydown', (e) => {
    if (e.repeat && e.code !== 'KeyW') { if (['KeyQ', 'KeyR', 'KeyB'].includes(e.code)) return; }
    game.audio.init();
    if (mode === 'bench') { if (e.code === 'Escape') bench.close(false); return; }
    if (mode === 'copier') { if (e.code === 'Escape' || e.code === 'KeyE') { setMode('play'); e.preventDefault(); } return; }
    if (game.finder && game.finder.isOpen) { if (e.code === 'Escape') { e.preventDefault(); game.finder.close(); } return; }
    if (e.code === 'Escape' && mode === 'menu') { setMode('play'); e.preventDefault(); return; }
    if (e.code === 'Escape' && freeLook && mode === 'play') { input.fire = false; input.ads = false; setMode('paused'); return; }
    if (e.code === 'KeyQ') {
      if (mode === 'menu') setMode('play');
      else if (mode === 'play' || mode === 'paused' || mode === 'start') setMode('menu');
      e.preventDefault();
      return;
    }
    if (mode !== 'play') return;
    if (e.code === 'KeyO' && !game.friends.open && !(game.vehicles.driving && game.vehicles.driving.isCar)) { if (!e.repeat) game.voicechat.down(); return; }
    if (e.code === 'KeyU' && !e.repeat && !game.friends.open) { hideUI(); return; }
    if (e.code === 'KeyY' && !e.repeat && !game.friends.open && !game.friends.chipL) { e.preventDefault(); game.rp.show(); return; }
    if (e.code === 'KeyK' && !e.repeat && !game.friends.open) { e.preventDefault(); if (e.shiftKey) game.studio.open(); else setMode('photo'); return; }
    if (game.friends.open) { if (e.code === 'Escape') game.friends.close(); return; }
    if (e.code === 'KeyJ' && !e.repeat && game.rp.see && game.rp.see.by === game.net.me && !game.friends.open && !game.friends.chipL && !game.rp.panel && mode === 'play' && !game.vehicles.driving) { e.preventDefault(); game.rp.strike(); return; }
    if (game.rp.panel) { if ((e.code === 'Escape' || e.code === 'KeyY') && !e.repeat) { e.preventDefault(); game.rp.hide(); } return; }
    if (game.fail.open) { if ((e.code === 'Escape' || e.code === 'KeyM') && !e.repeat) { e.preventDefault(); game.fail.close(); } return; }
    if (e.code === 'KeyM' && !e.repeat && !game.vehicles.driving && game.fail.c) { game.fail.show(); return; }
    if (!e.repeat && (e.code === 'Enter' || (e.code === 'KeyT' && !game.art.kind))) { e.preventDefault(); game.friends.openChat(); return; }
    if (!e.repeat && game.friends.key(e.code)) return;
    if (game.friends.cuffed && ['KeyE', 'KeyF', 'KeyV', 'KeyH'].includes(e.code)) return;
    keys.add(e.code);
    if (game.vehicles.driving) { if (e.repeat) return; const car = game.vehicles.driving.isCar && game.vehicles.driving; if (e.code === 'KeyE') game.vehicles.exit(); else if (car && car.isAir && game.airhud.key(e.code)) { /* gear, flaps, weapons */ } else if (car && e.code === 'KeyO') car.openSet(0); else if (car && e.code === 'KeyP') car.openSet(1); else if (car && /^Digit[1-9]$/.test(e.code)) game.ride.shift(+e.code.slice(5) - 1); else if (car && e.code === 'KeyX') game.ride.shift(); else if (e.code === 'KeyV') drive.view = true; else if (e.code === 'KeyL') { if (car && car.isAir) car.nextLights(); else input.adsPressed = input.lampPressed = true; } else if (e.code === 'KeyH') input.firePressed = true; if (e.code === 'Space') e.preventDefault(); return; }
    if (e.code === 'KeyE') { input.rotate = true; if (!e.repeat && !game.tools.held && !game.sheets.held) { e.preventDefault(); game.devices.use(); } }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.snap = true;
    if (e.code === 'KeyR') { if (game.carry.held) game.carry.turnKey = true; else input.reload = true; }
    if (e.code === 'KeyV' && !e.repeat) setFly(!player.fly);
    if (e.code === 'KeyB') input.modeToggle = true;
    if (e.code === 'KeyT' && !e.repeat && game.art.kind) game.art.nextColor(e.shiftKey ? -1 : 1);
    if (e.code === 'Space') { input.jump = true; e.preventDefault(); }
    if (e.code === 'KeyZ') {
      // Undo the most recent spawn, whether it was a prop or an NPC.
      game.net.mine(() => { let done = false;
      while (undoStack.length && !done) {
        const u = undoStack.pop();
        if (u.type === 'prop' && game.map.props.includes(u.obj)) { game.map.removeProp(u.obj); game.ui.toast('Undone: prop'); done = true; }
        else if (u.type === 'fn' && u.undo()) { game.ui.toast('Undone'); done = true; }
        else if (u.type === 'npc' && game.characters.npcs.includes(u.obj)) { game.characters.remove(u.obj); game.ui.toast('Undone: NPC'); done = true; }
      }
      if (!done && game.characters.undoLast()) game.ui.toast('Undone: NPC'); });
    }
    if (e.code === 'Equal' || e.code === 'NumpadAdd') zoom.set(zoom.want * 1.12); if (e.code === 'Minus' || e.code === 'NumpadSubtract') zoom.set(zoom.want / 1.12);
    if (e.code === 'KeyC' && !e.repeat && !player.fly) setCrouch(!player.crouch);
    if (e.code === 'KeyF' && !e.repeat) game.carry.toggle();
    if (e.code === 'KeyH' && !e.repeat) game.carry.swapHands();
    if (e.code === 'KeyL' && !e.repeat) game.carry.lidDown();
    if (e.code === 'KeyI' && !e.repeat) input.inspect = input.inspectHeld = true;
    if (e.code === 'KeyP' && !e.repeat) game.pointer.down(); if (e.code === 'KeyX' && !e.repeat) game.legs.down('kick'); if (e.code === 'KeyN' && !e.repeat) game.legs.down('stomp');
    if (e.code === 'F9' && !e.repeat) { e.preventDefault(); game.wrathblood.test(); } /* the test trigger of the wrathblood engine */
    if (e.code === 'KeyG') spawnNPC(FREE[Math.floor(Math.random() * FREE.length)].id);
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'].indexOf(e.code);
    if (n >= 0 && WEAPON_ORDER[n]) selectWeapon(WEAPON_ORDER[n]);
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'KeyO') game.voicechat.up(); if (e.code === 'KeyE') input.rotate = false; if (e.code === 'KeyR') game.carry.turnKey = false; if (e.code === 'KeyL') game.carry.lidUp(); if (e.code === 'KeyI') input.inspectHeld = false; if (e.code === 'KeyP') game.pointer.up(); if (e.code === 'KeyX') game.legs.up('kick'); if (e.code === 'KeyN') game.legs.up('stomp');
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.snap = false;
  });
  window.addEventListener('blur', () => { keys.clear(); input.fire = false; input.ads = false; input.rotate = false; input.snap = false; });
  renderer.domElement.addEventListener('mousedown', (e) => {
    game.audio.init();
    if (mode !== 'play') return;
    if (game.friends.open) { game.friends.close(); return; }
    if (!locked && !freeLook && !isMobile) { requestLock(); return; }
    if (e.button === 0 && !isMobile && game.desk.second()) return;
    if (e.button === 0 && game.carry.busy) { game.carry.startThrow(); return; }
    if (e.button === 0) { input.fire = true; input.firePressed = true; }
    if (e.button === 2) { input.ads = true; input.adsPressed = true; }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) { input.fire = false; game.carry.endThrow(); }
    if (e.button === 2) input.ads = false;
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('wheel', (e) => {
    if (mode !== 'play' || !(locked || freeLook)) return;
    if (game.vehicles.driving) { drive.wheel -= Math.sign(e.deltaY); return; }
    if (game.carry.turning) { game.carry.turn(0, 0, Math.sign(e.deltaY) * 0.2); return; }
    if (game.tools.wheel(e.deltaY)) return;
    cycleWeapon(e.deltaY > 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('mousemove', (e) => {
    if (!(locked || freeLook) || mode !== 'play') return;
    turnView(e.movementX, e.movementY);
  });
  /** So many points of mouse movement: turns the view, or what is being turned instead of it. */
  function turnView(dx, dy) {
    input.mouseDX += dx;
    input.mouseDY += dy;
    // E held with the physics gun: the mouse turns the held object instead of the view
    if (game.tools.rotating(input)) return;
    if (game.carry.turning) { game.carry.turn(dx * 0.007, dy * 0.007); return; }
    if (weapons.isp && weapons.isp.free) { turnGun(dx * 0.006, dy * 0.006); return; }
    const s = settings.sens * 0.0022 / zoom.now * (weapons.scoped ? 1.15 / weapons.def.scope : 1 - weapons.adsT * 0.35);
    player.yaw -= dx * s;
    player.pitch -= dy * s;
  }
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === renderer.domElement;
    if (!locked && mode === 'play' && !freeLook && !game.friends.open && !game.asking) { input.fire = false; input.ads = false; setMode('paused'); }
  });
  document.addEventListener('pointerlockerror', () => { if (mode === 'play') enableFreeLook(); });
  $('start-btn').addEventListener('click', () => {
    game.audio.init();
    setMode('play');
  });

  // ---------------- touch input
  const tMove = $('touch-move'), tKnob = $('touch-knob'), tLook = $('touch-look');
  let moveId = null, moveO = { x: 0, y: 0 };
  tMove.addEventListener('pointerdown', (e) => {
    game.audio.init();
    moveId = e.pointerId; moveO = { x: e.clientX, y: e.clientY };
    tMove.setPointerCapture(e.pointerId);
    tKnob.style.left = `${e.clientX}px`; tKnob.style.top = `${e.clientY}px`;
    tKnob.classList.add('on');
  });
  tMove.addEventListener('pointermove', (e) => {
    if (e.pointerId !== moveId) return;
    const dx = e.clientX - moveO.x, dy = e.clientY - moveO.y;
    const len = Math.hypot(dx, dy), R = 60;
    const k = len > R ? R / len : 1;
    touch.move.x = (dx * k) / R; touch.move.y = (dy * k) / R;
    touch.sprint = len > R * 1.35 && dy < 0;
    tKnob.style.setProperty('--kx', `${dx * k}px`); tKnob.style.setProperty('--ky', `${dy * k}px`);
  });
  const endMove = (e) => {
    if (e.pointerId !== moveId) return;
    moveId = null; touch.move.x = touch.move.y = 0; touch.sprint = false;
    tKnob.classList.remove('on');
    tKnob.style.setProperty('--kx', '0px'); tKnob.style.setProperty('--ky', '0px');
  };
  tMove.addEventListener('pointerup', endMove);
  tMove.addEventListener('pointercancel', endMove);
  // ---------------- driving a car by thumb: a wheel on the left, pedals on the right
  const pad = game.pad = {
    steer: 0, gas: 0, brake: 0, on: new Set(), ids: new Map(), t: 0,
    reset() { this.steer = this.gas = this.brake = 0; this.on.clear(); this.ids.clear(); for (const b of document.querySelectorAll('#carpad .down')) b.classList.remove('down'); $('cp-wheel').style.setProperty('--turn', '0deg'); },
    /** Speed, gear, revs and what is broken. */
    dash(v, dt) {
      this.t -= dt; if (this.t > 0) return; this.t = 0.08; const set = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; }; set('cd-speed', String(Math.round(Math.abs(v.v) * 3.6))); set('cd-gear', v.gearName ? v.gearName : !v.on ? 'OFF' : v.hand && Math.abs(v.v) < 1 ? 'P' : v.gear < 0 ? 'R' : Math.abs(v.v) < 0.3 && v.thr < 0.05 ? 'N' : String(v.gear));
      const d = $('cardash').style; d.setProperty('--rpm', (v.on ? clamp(v.rpm / (v.redline || 6000), 0, 1) : 0).toFixed(3)); d.setProperty('--hp', (v.hp / 100).toFixed(2)); $('cardash').classList.toggle('hurt', v.hp < 45); set('cp-act', v.actionName.toUpperCase()); $('cp-lights').classList.toggle('on', v.lights > 0); const flat = v.wheels.filter((w) => w.flat || w.off).length; set('cd-note', v.dead ? 'Engine dead' : flat ? `${flat} ${flat > 1 ? 'tyres' : 'tyre'} gone` : v.flipped ? 'Upside down' : '');
    },
  };
  { const w = $('cp-wheel'); let id = null, x0 = 0; const end = (e) => { if (e.pointerId !== id) return; id = null; pad.steer = 0; w.style.setProperty('--turn', '0deg'); w.classList.remove('down'); };
    $('cp-steer').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); game.audio.init(); id = e.pointerId; x0 = e.clientX; w.classList.add('down'); e.currentTarget.setPointerCapture(e.pointerId); });
    $('cp-steer').addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const k = clamp((e.clientX - x0) / 78, -1, 1); pad.steer = Math.sign(k) * Math.pow(Math.abs(k), 1.25); w.style.setProperty('--turn', `${k * 110}deg`); }); $('cp-steer').addEventListener('pointerup', end); $('cp-steer').addEventListener('pointercancel', end);
    for (const b of document.querySelectorAll('#carpad [data-car]')) { const a = b.dataset.car, down = (e) => { e.preventDefault(); e.stopPropagation(); game.audio.init(); b.classList.add('down'); b.setPointerCapture(e.pointerId); if (a === 'gas') pad.gas = 1; else if (a === 'brake') pad.brake = 1; else pad.on.add(a); if (a === 'lights') input.adsPressed = input.lampPressed = true; else if (a === 'cam') drive.view = true; else if (a === 'exit') game.vehicles.exit(); else if (a === 'say') game.friends.openChat(); else if (a === 'doorf' || a === 'doorr') { const c = game.vehicles.driving; if (c && c.isCar) c.openSet(a === 'doorf' ? 0 : 1); } else if (a === 'seat') game.ride.shift(); }, up = () => { b.classList.remove('down'); if (a === 'gas') pad.gas = 0; else if (a === 'brake') pad.brake = 0; else pad.on.delete(a); }; b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up); } }
  game.airhud = new AirHud(game, { view: () => { drive.view = true; }, menu: () => setMode('menu'), photo: () => setMode('photo') });
  // ---------------- photo mode: the world waits (or goes on slowly) while a free camera looks around
  photo = game.photo = new PhotoMode(game, {
    setMode, getMode: () => mode, locked: () => locked,
    lock() { const el = renderer.domElement; if (isMobile || !el.requestPointerLock) return; try { const p = el.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* then the mouse looks around by dragging */ } },
    /** Everything that moves, by dt seconds, with nobody at the controls. */
    step(dt) {
      game.timeScale = photo.rate; input.menu = true; if (game.vehicles.driving) updateDriver(dt); else updatePlayer(dt); updateHealth(dt); simulate(dt); weapons.updateWorld(dt); game.devices.frame(dt, false); game.friends.frame(false); for (const k of Object.keys(game.fx)) game.fx[k].update(dt); game.decals.update(isMobile ? 3 : 6); game.paint.flush(); input.jump = false; input.mouseDX = input.mouseDY = 0;
    },
    /** What follows the camera: sky, sun, sizes of smoke and sparks, water over the lens, ears. */
    follow(dt) {
      const st = game.studio.live; if (st) game.studio.pre(); game.map.update(dt, game.simTime, camera); if (st) game.studio.post(); const h = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)), under = camera.position.y < waterTop(camera.position.x, camera.position.z); for (const k of ['splash', 'smoke', 'dust', 'fire']) game.fx[k].setScale(h); game.characters.blood.cloud.setScale(h);
      water.classList.toggle('show', under); game.audio.setFilters(photo.rate || 1, under); game.audio.updateListener(camera);
    },
  });
  // ---------------- gamepads, Joy-Cons, VR controllers and hand gestures
  game.ctl = new Controllers(game, { keys, input, touch, pad, drive, turnView, cycle: cycleWeapon, setMode, getMode: () => mode, freeLook: quietLook }); game.ctl.feel(); game.vr = new VR(game, { scene, camera, renderer, input, crouchDrop: 0.64, setMode, getMode: () => mode, loadMap: (id) => loadMap(id), frame: (t, xf) => frame(t, xf), resize: () => resize(), again: () => requestAnimationFrame(frame) });
  game.handcam = new HandCam(game, { turnView, getMode: () => mode }); game.ctlPanel = new ControlPanel(game, { vr: game.vr, cam: game.handcam });
  $('to-photo').addEventListener('click', () => { game.audio.init(); setMode('photo'); }); $('to-studio').addEventListener('click', () => { game.audio.init(); game.studio.open(); });
  // ---------------- the picture zoom: enlarges what the camera sees, weapon and all; the field of view stays as it is
  const zoom = game.zoom = { want: 1, now: 1, max: 6, t: 0,
    set(v) { this.want = clamp(v, 1, this.max); this.show(); }, show() { const k = Math.log(this.want) / Math.log(this.max); $('zoomer').style.setProperty('--z', k.toFixed(4)); $('zm-n').textContent = `${this.want < 9.95 ? this.want.toFixed(1) : Math.round(this.want)}x`; $('zoomer').classList.toggle('on', this.want > 1.01); $('zoomer').setAttribute('aria-valuenow', this.want.toFixed(1)); },
    frame(dt) { if (player.dead) { if (this.want > 1) this.set(1); } if (Math.abs(this.now - this.want) < 0.002) { if (this.now === this.want) return; this.now = this.want; } else this.now += (this.want - this.now) * Math.min(1, dt * 14); for (const c of [camera, weapons.camera]) { c.zoom = this.now; c.updateProjectionMatrix(); } } };
  { const el = $('zoomer'), bar = $('zm-bar'); let id = null, y0 = 0, k0 = 0, moved = 0, tap = 0; const at = () => Math.log(zoom.want) / Math.log(zoom.max), put = (k) => { k = clamp(k, 0, 1); zoom.set(k < 0.03 ? 1 : Math.pow(zoom.max, k)); };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (id !== null) return; id = e.pointerId; el.setPointerCapture(id); el.classList.add('down'); y0 = e.clientY; k0 = at(); moved = 0; });
    el.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const d = y0 - e.clientY; moved = Math.max(moved, Math.abs(d)); if (moved > 3) put(k0 + d / Math.max(80, bar.clientHeight)); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; el.classList.remove('down'); if (moved <= 3) { const now = performance.now(); if (now - tap < 350) zoom.set(1); tap = now; } }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); put(at() - Math.sign(e.deltaY) * 0.08); }, { passive: false }); }
  // ---------------- a swipe across the fire button swings the hand tool that way, as hard as the finger was fast
  const swipe = { id: null, P: [], x0: 0, y0: 0, done: false,
    start(e) { this.id = e.pointerId; this.x0 = e.clientX; this.y0 = e.clientY; this.P = [[e.timeStamp, e.clientX, e.clientY]]; this.done = false; this.best = 0; e.currentTarget.setPointerCapture(e.pointerId); input.drag = { x: 0, y: 0 }; },
    /** Speed over the last few hundredths of a second, in screen points per millisecond. */
    speed() { const P = this.P, b = P[P.length - 1]; let a = P[0]; for (const p of P) if (b[0] - p[0] >= 36) a = p; const t = Math.max(8, b[0] - a[0]); return Math.hypot(b[1] - a[1], b[2] - a[2]) / t; },
    move(e) {
      if (e.pointerId !== this.id) return; const P = this.P; for (const q of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) P.push([q.timeStamp, q.clientX, q.clientY]); while (P.length > 2 && P[P.length - 1][0] - P[0][0] > 130) P.shift();
      const dx = e.clientX - this.x0, dy = e.clientY - this.y0, far = Math.hypot(dx, dy); input.drag = { x: clamp(dx / 90, -1, 1), y: clamp(dy / 90, -1, 1) }; const v = this.speed(); this.best = Math.max(this.best, v);
      if (this.done) { const a = this.away; if (dx * a[0] + dy * a[1] < this.top - 30) { this.done = false; this.x0 = e.clientX; this.y0 = e.clientY; this.best = 0; this.P = [P[P.length - 1]]; } else this.top = Math.max(this.top, dx * a[0] + dy * a[1]); return; } // swung: the way back is a new stroke
      if (far > 26 && (far > 62 || v < this.best * 0.8)) this.go(dx, dy);
    },
    go(dx, dy) { const L = Math.hypot(dx, dy) || 1, side = Math.abs(dx) > Math.abs(dy); this.done = true; this.away = [dx / L, dy / L]; this.top = L; input.swipe = { x: side ? Math.sign(dx) : 0, y: side ? 0 : Math.sign(dy), k: clamp(0.72 + (this.best - 0.15) * 0.55, 0.72, 1.3), t: 0 } /* an unhurried finger is a proper blow already; a fast one hits harder */; game.lastSwipe = { ...input.swipe, v: this.best }; },
    end(e, off) { if (e.pointerId !== this.id) return; this.id = null; input.drag = null; if (off || this.done) return; const dx = e.clientX - this.x0, dy = e.clientY - this.y0; if (Math.hypot(dx, dy) > 16) this.go(dx, dy); else input.swipe = { x: 0, y: 0, k: 1, t: 0 }; } }; // a plain tap is the ordinary swing
  const lookers = new Map(), gunTurn = { id: null, x: 0, y: 0 };
  const lookStart = (e) => { lookers.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.currentTarget.setPointerCapture(e.pointerId); };
  const lookMove = (e) => {
    const l = lookers.get(e.pointerId);
    if (!l || mode !== 'play') return;
    const dx = e.clientX - l.x, dy = e.clientY - l.y;
    l.x = e.clientX; l.y = e.clientY;
    if (game.carry.turning) { if (lookers.size > 1) game.carry.turn(0, 0, -dx * 0.007); else game.carry.turn(dx * 0.009, dy * 0.009); return; } // a second finger rolls it
    if (game.tools.turnMode && game.tools.held) { input.mouseDX += dx * 1.6; input.mouseDY += dy * 1.6; return; }
    const s = settings.sens * 0.0048 / zoom.now * (weapons.scoped ? 1.2 / weapons.def.scope : 1 - weapons.adsT * 0.4);
    player.yaw -= dx * s; player.pitch -= dy * s;
    input.mouseDX += dx * 1.5; input.mouseDY += dy * 1.5;
  };
  const lookEnd = (e) => lookers.delete(e.pointerId);
  // two quick taps on a screen bring it close
  const poke = { id: null, x: 0, y: 0, t: 0 };
  tLook.addEventListener('pointerdown', (e) => { game.audio.init(); lookStart(e); poke.id = e.pointerId; poke.x = e.clientX; poke.y = e.clientY; poke.t = e.timeStamp; });
  tLook.addEventListener('pointermove', lookMove);
  tLook.addEventListener('pointerup', (e) => { lookEnd(e); if (e.pointerId === poke.id && e.timeStamp - poke.t < 260 && Math.hypot(e.clientX - poke.x, e.clientY - poke.y) < 14) game.desk.second(e.clientX, e.clientY); });
  tLook.addEventListener('pointercancel', lookEnd);
  // The menu opens on press, so the click that ends the same tap would land on whatever part of the
  // menu is now under the finger (on phones, its close button). That one click is swallowed.
  // everything drawn over the picture goes, for a clean view or a video; the phone's buttons still work where they were
  const turnGun = (x, y) => { const I = weapons.isp; if (!I || !I.free) return; const T = I.turn ||= { x: 0, y: 0 }; T.x += x; T.y += y; };
  const hideUI = (on = !document.body.classList.contains('no-ui')) => { document.body.classList.toggle('no-ui', on); $('ui-eye').setAttribute('aria-pressed', on); game.ui.toast(on ? (isMobile ? 'UI hidden. The buttons still work. Tap the eye to show them' : 'UI hidden. Press U to show it') : 'UI shown'); }; game.hideUI = hideUI;
  $('ui-eye').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); hideUI(); }); $('to-hide').addEventListener('click', () => { game.audio.init(); hideUI(); setMode('play'); });
  const openTap = { id: -1, up: -Infinity };
  const openTapEnd = (e) => { if (e.pointerId === openTap.id && openTap.up === Infinity) openTap.up = e.timeStamp; };
  window.addEventListener('pointerup', openTapEnd, true);
  window.addEventListener('pointercancel', openTapEnd, true);
  $('spawnmenu').addEventListener('click', (e) => { if (e.timeStamp - openTap.up < 60) { openTap.up = -Infinity; e.stopPropagation(); e.preventDefault(); } }, true);
  document.querySelectorAll('#touch [data-act]').forEach((b) => {
    const act = b.dataset.act;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      game.audio.init();
      b.classList.add('down');
      if (game.vehicles.driving) { touch.hold.add(act); if (act === 'fire') { input.firePressed = true; lookStart(e); } else if (act === 'ads') input.adsPressed = true; else if (act === 'use') game.vehicles.exit(); else if (act === 'mode') drive.view = true; else if (act === 'spawn') { openTap.id = e.pointerId; openTap.up = Infinity; setMode(mode === 'menu' ? 'play' : 'menu'); } return; }
      if (act === 'throw' || (act === 'fire' && game.carry.busy)) { game.carry.startThrow(); if (act === 'fire') lookStart(e); }
      else if (act === 'fire' && weapons.def && weapons.def.melee) { if (swipe.id === null) swipe.start(e); }
      else if (act === 'fire') { touch.fire = true; input.firePressed = true; lookStart(e); }
      else if (act === 'ads') {
        // with a tool out the aim button is the secondary trigger (freeze, copy, cancel...)
        if (weapons.def && (weapons.def.tool || weapons.def.melee || weapons.def.art)) input.adsPressed = true;
        else { touch.adsToggle = !touch.adsToggle; b.classList.toggle('on', touch.adsToggle); }
      }
      else if (act === 'far') game.tools.nudge(1);
      else if (act === 'near') game.tools.nudge(-1);
      else if (act === 'turn') { if (game.carry.held) game.carry.toggleTurn(); else game.tools.toggleTurn(); }
      else if (act === 'fly') setFly(!player.fly);
      else if (act === 'snap') game.tools.toggleSnap();
      else if (act === 'board') { if (game.devices.nearCar) game.vehicles.enter(game.devices.nearCar); }
      else if (act === 'talk') game.friends.openChat();
      else if (act === 'people') game.rp.toggle();
      else if (game.friends.cuffed && (act === 'use' || act === 'grab' || act === 'fly')) return;
      else if (act === 'use') game.devices.use();
      else if (act === 'grab') game.carry.toggle();
      else if (act === 'hands') game.carry.swapHands();
      else if (act === 'lid') game.carry.lidDown();
      else if (act === 'inspect') { input.inspect = input.inspectHeld = true; gunTurn.id = e.pointerId; gunTurn.x = e.clientX; gunTurn.y = e.clientY; b.setPointerCapture(e.pointerId); }
      else if (act === 'kick' || act === 'stomp') { b.setPointerCapture(e.pointerId); game.legs.down(act); }
      else if (act === 'point') { b.setPointerCapture(e.pointerId); game.pointer.down(); }
      else if (act === 'crouch') { if (player.fly) touch.hold.add('down'); else setCrouch(!player.crouch); }
      else if (act === 'reload') input.reload = true;
      else if (act === 'jump') { if (player.fly) touch.hold.add('up'); else input.jump = true; }
      else if (act === 'spawn') { openTap.id = e.pointerId; openTap.up = Infinity; setMode(mode === 'menu' ? 'play' : 'menu'); }
      else if (act === 'swap') cycleWeapon(1);
      else if (act === 'mode') input.modeToggle = true;
    });
    const up = (e) => {
      b.classList.remove('down'); touch.hold.delete(act); if (act === 'jump') touch.hold.delete('up'); if (act === 'crouch') touch.hold.delete('down');
      if (act === 'throw' || act === 'fire') game.carry.endThrow(); if (act === 'lid') game.carry.lidUp(); if (act === 'inspect') { input.inspectHeld = false; gunTurn.id = null; } if (act === 'kick' || act === 'stomp') game.legs.up(act); if (act === 'point') game.pointer.up();
      if (act === 'fire') { touch.fire = false; if (e.pointerId === swipe.id) swipe.end(e, e.type !== 'pointerup'); else lookEnd(e); }
      if (act === 'far' || act === 'near') b.classList.remove('down');
    };
    b.addEventListener('pointermove', (e) => { if (act === 'inspect' && e.pointerId === gunTurn.id) { turnGun((e.clientX - gunTurn.x) * 0.016, (e.clientY - gunTurn.y) * 0.016); gunTurn.x = e.clientX; gunTurn.y = e.clientY; } if (act === 'fire') { if (e.pointerId === swipe.id) swipe.move(e); else lookMove(e); } });
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  });
  if (isMobile) { document.body.classList.add('mobile'); phoneLayout(game); }
  const downs = document.getElementsByClassName('down');
  const touchHold = () => {
    for (const b of downs) { const a = b.dataset && b.dataset.act; if (a === 'far' || a === 'near') game.tools.nudge(a === 'far' ? 0.4 : -0.4); }
  };

  // ---------------- copier: a picture from the device becomes a printed page
  {
    const cv = $('cp-page'), page = cv.getContext('2d'), S = { img: null, n: 1, mono: false, fit: true, by: 'test' }; let dev = null;
    const draw = () => {
      const big = isMobile ? 640 : 1024, land = S.img ? S.img.width > S.img.height : false, a = Math.round(big / 1.4142); cv.width = land ? big : a; cv.height = land ? a : big;
      page.fillStyle = '#fbfaf6'; page.fillRect(0, 0, cv.width, cv.height); const m = S.fit ? big * 0.035 : 0, W = cv.width - m * 2, H = cv.height - m * 2, im = S.img || testPage(), k = S.fit ? Math.min(W / im.width, H / im.height) : Math.max(W / im.width, H / im.height), w = im.width * k, h = im.height * k;
      page.save(); page.beginPath(); page.rect(m, m, W, H); page.clip(); page.imageSmoothingQuality = 'high'; page.drawImage(im, m + (W - w) / 2, m + (H - h) / 2, w, h); page.restore();
      const id = page.getImageData(0, 0, cv.width, cv.height), d = id.data; for (let i = 0; i < d.length; i += 4) { const g = (Math.random() - 0.5) * 7; if (S.mono) { let l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; l = 128 + (l - 128) * 1.25; d[i] = d[i + 1] = d[i + 2] = l + g; } else { d[i] = 8 + d[i] * 0.955 + g; d[i + 1] = 8 + d[i + 1] * 0.955 + g; d[i + 2] = 8 + d[i + 2] * 0.94 + g; } } page.putImageData(id, 0, 0);
      $('cp-count').textContent = S.n; $('cp-colour').textContent = S.mono ? 'Black and white' : 'Full colour'; $('cp-fit').textContent = S.fit ? 'Whole picture' : 'Fill the page'; $('cp-name').textContent = S.img ? 'Picture loaded' : 'Test page';
    };
    const load = async (file) => {
      if (!file) return; try { let im; try { im = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { im = await new Promise((ok, no) => { const r = new FileReader(); r.onerror = no; r.onload = () => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = r.result; }; r.readAsDataURL(file); }); }
        const k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); S.img = c; draw(); } catch { $('cp-name').textContent = 'That file is not a picture this browser can read'; }
    };
    game.ui.openCopier = (d) => { dev = d; draw(); setMode('copier'); };
    game.copierUI = { load, S, draw };
    $('cp-file').addEventListener('change', (e) => { load(e.target.files && e.target.files[0]); e.target.value = ''; });
    $('cp-test').addEventListener('click', () => { S.img = null; draw(); });
    $('cp-colour').addEventListener('click', () => { S.mono = !S.mono; draw(); });
    $('cp-fit').addEventListener('click', () => { S.fit = !S.fit; draw(); });
    $('cp-less').addEventListener('click', () => { S.n = Math.max(1, S.n - 1); draw(); });
    $('cp-more').addEventListener('click', () => { S.n = Math.min(9, S.n + 1); draw(); });
    $('cp-close').addEventListener('click', () => setMode('play'));
    $('copier').addEventListener('click', (e) => { if (e.target.id === 'copier') setMode('play'); });
    $('cp-print').addEventListener('click', () => { if (!dev || dev.dead) { setMode('play'); return; } const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); game.devices.lastPrint = c; dev.print(c, S.n); setMode('play'); });
  }

  // ---------------- resize
  function resize() {
    const w = window.innerWidth, h = window.innerHeight; if (game.vr && game.vr.xr) return; /* the headset decides */
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    weapons.resize(w / h);
    bench.resize(w / h);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------- player physics
  const UPV = new THREE.Vector3(0, 1, 0);
  const VM_TAN = Math.tan(THREE.MathUtils.degToRad(28));
  const wish = new THREE.Vector3();
  const C = MAP.canal;
  // crouching is a switch: the capsule really gets shorter, so low gaps can be walked through
  const CROUCH = { half: 0.27, mid: 0.59, drop: 0.64 }, standShape = new RAPIER.Capsule(0.58, 0.30);
  function setCrouch(on) {
    if (on === player.crouch || player.dead) return;
    if (!on) {
      const p = player.position, hit = world.intersectionWithShape({ x: p.x, y: p.y + 0.95, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, standShape, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.PROP), pCol);
      if (hit) { game.ui.toast('No room to stand up'); return; }
    }
    player.crouch = on; pCol.setHalfHeight(on ? CROUCH.half : 0.6); const y = player.position.y + (on ? CROUCH.mid : 0.92); pBody.setTranslation({ x: player.position.x, y, z: player.position.z }, true); pBody.setNextKinematicTranslation({ x: player.position.x, y, z: player.position.z });
    for (const b of document.querySelectorAll('.tbtn.crouch')) b.classList.toggle('on', on); game.audio.footstep(0.25, false);
  }
  game.setCrouch = setCrouch;
  /** Fly: no weight and nothing in the way, straight where you look. */
  function setFly(on) {
    if (player.dead || game.vehicles.driving) return; if (game.ride.on) game.ride.leave(player.position.clone()); if (game.map.rail && game.map.rail.on) game.map.rail.drop(); if (on && player.crouch) setCrouch(false); player.fly = on; player.velocity.set(0, 0, 0); player.knee.x = player.knee.v = 0; touch.hold.delete('up'); touch.hold.delete('down');
    pCol.setCollisionGroups(on ? 0 : igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP)); for (const b of document.querySelectorAll('.tbtn.fly')) b.classList.toggle('on', on); game.ui.toast(on ? 'Fly on' : 'Fly off');
  }
  game.setFly = setFly;
  // aircraft doors and cabins are low: the head dips by itself where only a hand's breadth is missing
  const headroom = (x, z, half, r) => !world.intersectionWithShape({ x, y: player.position.y + 0.06 + half + r, z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(half, r), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.PROP), pCol);
  function updateDuck(dt, dx, dz) {
    if (game.map.id === 'grid' || player.crouch || player.dead) { if (player.duck && !player.crouch) pCol.setHalfHeight(0.6); player.duck = false; } else {
      const L = Math.hypot(dx, dz), p = player.position, ax = L ? p.x + dx / L * 0.42 : p.x, az = L ? p.z + dz / L * 0.42 : p.z; let want = player.duck;
      if (!player.duck) want = L > 0 && player.grounded && !headroom(ax, az, 0.6, 0.32) && headroom(ax, az, 0.47, 0.32); else if (headroom(p.x, p.z, 0.62, 0.32) && headroom(ax, az, 0.62, 0.32)) want = false;
      if (want !== player.duck) { player.duck = want; pCol.setHalfHeight(want ? 0.46 : 0.6); pBody.setTranslation({ x: p.x, y: p.y + (want ? 0.78 : 0.92), z: p.z }, true); }
    }
    player.duckK += ((player.duck ? 1 : 0) - player.duckK) * Math.min(1, dt * 9);
  }
  /** In or out of a cab. */
  game.onDrive = (v, at) => {
    document.body.classList.toggle('driving', !!v); document.body.classList.toggle('in-car', !!(v && v.isCar && !v.isAir)); game.airhud.board(v); document.body.classList.toggle('in-rig', !!(v && !v.isCar)); pad.reset(); const lab = (s, t) => { for (const e of document.querySelectorAll(s)) e.dataset.lab = t || ''; }; if (v && !v.isCar) { lab('.tbtn.fire', { arm: 'CLAW', shear: 'CUT', crane: 'MAGNET', loader: 'CLAMP' }[v.def.kind] || 'CLAW'); lab('.tbtn.ads', { arm: 'TEAR', shear: 'OPEN', crane: 'DROP', loader: 'TIP' }[v.def.kind] || 'TEAR'); lab('.tbtn.jump', 'UP'); lab('.tbtn.crouch', 'DOWN'); } pCol.setEnabled(!v || !!v.remote); touch.hold.clear(); touch.adsToggle = false; for (const b of document.querySelectorAll('.tbtn.ads')) b.classList.remove('on'); input.fire = input.ads = input.firePressed = input.adsPressed = false; const D = v && v.def, use = document.querySelector('.tbtn.use span'); if (use) use.textContent = v ? 'EXIT' : 'USE';
    if (v) { setCrouch(false); if (game.tools.held) game.tools.release(false); const M = isMobile; if (v.isAir) return; if (v.isCar) { const P = game.vehicles.place, dr = !P || P.drive, S = v.doorSets(), bus = S[0][0] && S[0][0].p.name[0] === 'p', K = (k, t) => `<span><b>${k}</b> ${t}</span>`; $('cd-name').textContent = D.name; const C = document.body.classList; C.toggle('riding', !dr); C.toggle('gunning', !!(P && P.gun)); C.toggle('has-df', !!S[0].length); C.toggle('has-dr', !!S[1].length); C.toggle('has-seats', v.seats.length > 1); C.toggle('has-act', !!v.bedDoor || !!v.isLift); C.toggle('lifting', !!v.isLift && dr); for (const [k, t] of [['hand', v.isBoat ? 'HORN' : 'HAND'], ['horn', v.isBoat ? 'SPRAY' : 'HORN']]) document.querySelector(`#carpad [data-car="${k}"]`).textContent = t; $('cp-df').textContent = bus ? 'FRONT DOOR' : 'DOORS'; $('cp-dr').textContent = S[1][0] && /^shut/.test(S[1][0].p.name) ? 'SHUTTERS' : 'REAR DOOR'; if (P && P.gun) $('cp-gun').textContent = v.model.h.water ? 'SPRAY' : 'FIRE';
      $('vehhud').innerHTML = `<span class="n">${D.name}</span>` + (dr ? K('W S A D', v.isBike ? 'Ride' : v.isBoat ? 'Steer' : 'Drive') + K('Space', v.isBoat ? 'Horn' : 'Handbrake') + (v.isBoat ? K('Mouse, left click', 'Water cannons') : v.isLift ? K('Left, right click', 'Forks up, down') + K('H', 'Horn') : K('H', 'Horn')) + K('L', v.model.h.siren || v.flash ? 'Lights, siren' : 'Lights') + K('C', v.bedDoor ? v.actionName : v.isLift ? 'Tilt the forks' : v.isBike ? 'Engine, pick it up' : 'Engine, flip over') : P.gun ? K('Mouse', 'Aim') + K('Left click', v.model.h.water ? 'Spray' : 'Fire') : K('Mouse', 'Look around')) + (S[0].length ? K('O', bus ? 'Front doors' : 'Doors') : '') + (S[1].length ? K('P', S[1][0] && /^shut/.test(S[1][0].p.name) ? 'Shutters' : 'Rear doors') : '') + (v.seats.length > 1 ? K('X, 1-9', 'Change seat') : '') + K('V', 'View') + K('E', v.rooms ? 'Stand up' : v.isBike ? 'Get off' : 'Get out'); return; } $('vehhud').innerHTML = `<span class="n">${D.name}</span><span><b>${M ? 'Fire' : 'Left click'}</b> ${D.fire}</span>${D.kind === 'shear' ? '' : `<span><b>${M ? 'Aim' : 'Right click'}</b> ${D.ads}</span>`}<span><b>${M ? 'Arrows' : 'Space, C'}</b> ${D.kind === 'loader' ? 'Lift, lower' : 'Raise, lower'}</span>${D.kind === 'loader' ? '' : `<span><b>Look</b> Aim the arm</span>`}<span><b>${M ? 'Mode' : 'V'}</b> Seat view</span><span><b>${M ? 'Exit' : 'E'}</b> Get out</span>`; return; }
    if (!at) return; player.position.copy(at); player.velocity.set(0, 0, 0); player.pitch = 0; player.eyeOffset = 0; const y = at.y + 0.92; pBody.setTranslation({ x: at.x, y, z: at.z }, true); pBody.setNextKinematicTranslation({ x: at.x, y, z: at.z });
  };
  function updateDriver(dt) {
    const k = (c) => keys.has(c), H = touch.hold, V = game.vehicles; const x = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0) + touch.move.x + pad.steer, y = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0) - touch.move.y + pad.gas - pad.brake;
    const air = V.driving && V.driving.isAir ? V.driving : null; player.pitch = air ? clamp(player.pitch, -1.5, 1.5) : clamp(player.pitch, -1.35, 0.5); V.camera(camera, player.yaw, player.pitch, dt);
    if (air) { const a = game.airhud.read(k, input); V.control(dt, { x: clamp(a.x, -1, 1), y: clamp(a.y, -1, 1), sprint: a.sprint, up: a.up, down: a.down, fire: input.firePressed, fireHold: a.gun, ads: a.shoot, adsHold: a.hold, air: a.air, viewIn: V.view === 1, wheel: drive.wheel, view: drive.view, lights: input.lightsPressed }); input.lightsPressed = false; }
    else V.control(dt, { x: clamp(x, -1, 1), y: clamp(y, -1, 1), sprint: k('ShiftLeft') || k('ShiftRight') || touch.sprint, up: k('Space') || H.has('jump') || pad.on.has('hand'), down: k('KeyC') || H.has('crouch') || pad.on.has('act'), fire: input.firePressed, fireHold: V.driving && V.driving.isCar && (input.fire || k('KeyH') || pad.on.has('horn') || pad.on.has('gun')), ads: input.adsPressed, adsHold: isMobile ? H.has('ads') : input.ads, lift: ((input.fire && !isMobile) || pad.on.has('rise') ? 1 : 0) - ((input.ads && !isMobile) || pad.on.has('sink') ? 1 : 0), horn: k('KeyH') || pad.on.has('horn'), lamp: input.lampPressed, wheel: drive.wheel, view: drive.view }); input.lampPressed = false; drive.wheel = 0; drive.view = false;
    const v = V.driving; if (!v) return; { const q = v.body.translation(), low = game.map.ground ? game.map.ground(q.x, q.z) - 25 : -45; if (q.y < low && !v.remote) { V.exit(true); player.position.set(q.x, q.y, q.z); if (v.prop && v.prop.spawned) game.map.removeProp(v.prop); return; } } // out of the world
    if (v.isAir) game.airhud.frame(dt); else if (v.isCar) pad.dash(v, dt); const t = v.body.translation(); if (v.remote) { player.velocity.set(0, 0, 0); player.speed = 0; } else player.position.set(t.x, t.y + 0.3, t.z); player.velocity.set(0, 0, 0); player.grounded = true; player.speed = 0; player.moveVel.set(0, 0, 0); if (!v.remote) pBody.setNextKinematicTranslation({ x: t.x, y: t.y + 1.2, z: t.z });
    if (!(v.isAir && V.view === 1)) camera.rotation.set(player.pitch, player.yaw, 0); const f = Math.min(settings.fov, 80); if (Math.abs(camera.fov - f) > 0.05) { camera.fov += (f - camera.fov) * Math.min(1, dt * 8); camera.updateProjectionMatrix(); } input.speed = 0; input.sprint = false; input.strafe = 0;
  }
  function updateFov(dt, sprint) {
    let targetFov = settings.fov * (1 - 0.2 * weapons.adsT) + (sprint ? 4 : 0);
    if (weapons.scoped) targetFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(settings.fov) / 2) / weapons.def.scope));
    if (Math.abs(camera.fov - targetFov) > 0.01) { camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix(); }
    // the viewmodel follows the FOV slider: same projection ratio as the world camera, scaled so
    // the default 90 degrees frames the weapon the way it was modelled
    weapons.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * VM_TAN));
    weapons.camera.updateProjectionMatrix();
  }
  function updatePlayer(dt) {
    if (game.glide && !player.dead) { const p = game.glide.step(dt, input, touch, keys); if (p) { player.position.set(p.x, p.y, p.z); player.velocity.copy(game.glide.vel); pBody.setNextKinematicTranslation({ x: p.x, y: p.y + 0.92, z: p.z }); player.grounded = false; player.inWater = !!game.glide.wet; player.speed = 0; input.jump = false; input.speed = 0; input.sprint = false; input.grounded = true; input.strafe = 0; input.air = player.air = 0; player.pitch = clamp(player.pitch, -1.5, 1.5); camera.position.set(p.x, p.y + (p.eye ?? 0.8), p.z); if (p.quat) camera.quaternion.copy(p.quat); else camera.rotation.set(player.pitch, player.yaw, p.roll || 0); updateFov(dt, false); return; } }
    const k = (c) => keys.has(c);
    let fx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    let fz = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    fx += touch.move.x; fz -= touch.move.y;
    if (player.dead) { fx = 0; fz = 0; input.jump = false; }
    // a jump or a sprint gets you out of a crouch first, if there is room overhead
    if (player.crouch && (input.jump || ((k('ShiftLeft') || k('ShiftRight') || touch.sprint) && fz > 0.3))) { setCrouch(false); input.jump = false; }
    if (game.map.rail && game.map.rail.sit) { const R = game.map.rail; if (R.steer(fx, fz, dt)) { if (input.jump) R.horn(R.sit.T, 0.7); fx = fz = 0; } input.jump = false; } // hands on the controls of a train
    const mag = Math.hypot(fx, fz);
    if (mag > 1) { fx /= mag; fz /= mag; }
    const sprint = (k('ShiftLeft') || k('ShiftRight') || touch.sprint) && fz > 0.3 && weapons.adsT < 0.3 && !player.crouch && !(game.carry.held && game.carry.held.m > 24);
    const pool = poolAt(player.position.x, player.position.z), top = pool ? (pool.top ? pool.top(player.position.x, player.position.z) : pool.surface) : -900, inWater = !!pool && player.position.y < top - 0.1 && player.position.y > pool.bottom - 3, deepIn = inWater ? clamp((top - player.position.y) / 1.2, 0, 1) : 0;
    let maxSpeed = sprint ? 8.2 : 5.0;
    if (weapons.adsT > 0.5) maxSpeed = 2.8;
    if (player.crouch) maxSpeed = Math.min(maxSpeed, 2.1);
    if (game.friends.cuffed) maxSpeed = Math.min(maxSpeed, 1.4);
    maxSpeed *= game.carry.slow; if (player.lame > clock) maxSpeed *= 0.42;
    if (inWater) maxSpeed *= 1 - 0.45 * deepIn;
    const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
    wish.set(fx * cy - fz * sy, 0, -fx * sy - fz * cy).multiplyScalar(maxSpeed);
    const accel = player.grounded ? 14 : inWater ? 4 : 3;
    const v = player.velocity;
    if (player.fly) {
      const fast = k('ShiftLeft') || k('ShiftRight') || touch.sprint ? 34 : 11, cp = Math.cos(player.pitch), up = (k('Space') || touch.hold.has('up') ? 1 : 0) - (k('KeyC') || k('ControlLeft') || touch.hold.has('down') ? 1 : 0);
      wish.set(fx * cy - fz * sy * cp, fz * Math.sin(player.pitch) + up, -fx * sy - fz * cy * cp).multiplyScalar(fast); const q = Math.min(1, 9 * dt); v.x += (wish.x - v.x) * q; v.y += (wish.y - v.y) * q; v.z += (wish.z - v.z) * q;
      if (game.vr.on) { player.position.x += game.vr.step.x; player.position.z += game.vr.step.z; }
      player.position.x += v.x * dt; player.position.y = Math.max(-20, player.position.y + v.y * dt); player.position.z += v.z * dt; pBody.setNextKinematicTranslation({ x: player.position.x, y: player.position.y + 0.92, z: player.position.z });
      player.grounded = true; player.inWater = false; player.speed = 0; input.jump = false; input.landed = 0; input.speed = 0; input.sprint = false; input.grounded = true; input.strafe = 0; input.air = player.air = 0; input.vy = 0;
      player.pitch = clamp(player.pitch, -1.5, 1.5); player.recoilPitch *= Math.exp(-dt * 6); player.crouchK *= Math.exp(-dt * 9); player.duckK *= Math.exp(-dt * 9); player.eyeOffset = 0; camera.position.set(player.position.x, player.position.y + 1.62, player.position.z); camera.rotation.set(player.pitch + player.recoilPitch, player.yaw, 0); updateFov(dt, false); return;
    }
    if (player.chute) { v.x += (wish.x * 1.3 - v.x) * Math.min(1, dt * 0.5); v.z += (wish.z * 1.3 - v.z) * Math.min(1, dt * 0.5); } else { v.x += (wish.x - v.x) * Math.min(1, accel * dt); v.z += (wish.z - v.z) * Math.min(1, accel * dt); }
    if (inWater) {
      const eye = player.position.y + 1.62;
      const target = top + 0.28;
      const buoy = clamp((target - eye) * 14, -6, 22);
      // standing in shallow water keeps your weight on your feet; swimming starts where the water reaches the chest
      v.y += deepIn < 0.98 ? -20 * (1 - deepIn * 0.8) * dt : (buoy - 9.81 * 0.35) * dt;
      v.y *= Math.exp(-dt * 2.6 * deepIn);
      if (input.jump && (deepIn > 0.9 || player.grounded)) { v.y = Math.max(v.y, deepIn > 0.9 ? 3.8 : 6.4 - 2.2 * deepIn); }
      const F = pool.flow ? (typeof pool.flow === 'function' ? pool.flow(player.position.x, player.position.z) : pool.flow) : null; if (F) { const q = Math.min(1, dt * 4 * deepIn); v.x += (F[0] + wish.x - v.x) * q; v.z += (F[1] + wish.z - v.z) * q; }
      if (!player.inWater && v.y < -2) game.map.splash(player.position.x, player.position.z, Math.min(2.2, -v.y * 0.25));
    } else {
      v.y -= 20 * dt;
      if (input.jump && player.grounded) {
        v.y = 6.4; player.grounded = false;
        // push-off: the body dips into the legs and springs up
        input.jumped = 1; player.jumpT = 0; player.knee.v += 1.5;
        player.leadLeg = -player.leadLeg;
        game.audio.footstep(0.55, false);
      }
    }
    if (input.jump && inWater && deepIn > 0.9 && player.position.y > pool.bottom + 0.6) {
      // ledge climb when pushing against the canal wall
      const ahead = new THREE.Vector3(player.position.x - sy * 0.6, 0, player.position.z - cy * 0.6);
      if (!inCanal(ahead.x, ahead.z, -0.1)) v.y = 8.2;
    }
    player.inWater = inWater; game.chuteStep(dt);
    const real = game.vr.on && dt > 1e-4 ? game.vr.step : null; if (real) { v.x += real.x / dt; v.z += real.z / dt; } /* steps in the real room */
    const wasGrounded = player.grounded, rail = game.map.rail; let mv = rail && (rail.on || rail.tryBoard(v)) ? rail.walk(dt, v, input) : null; if (!mv && (game.ride.on || game.ride.tryEnter(v))) mv = game.ride.walk(dt, v, input); if (!mv) {
    player.low = 0; updateDuck(dt, v.x, v.z); const desired = { x: v.x * dt, y: v.y * dt, z: v.z * dt };
    cc.computeColliderMovement(pCol, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, igroups(GROUP.PLAYER, player.dead ? GROUP.STATIC : GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP), solidFor);
    mv = cc.computedMovement();
    player.grounded = cc.computedGrounded();
    // resting exactly on a floor or a ramp, rounding can make that surface itself look like an obstacle: then the feet are lifted by a hair
    if (wasGrounded && desired.y <= 0 && Math.hypot(desired.x, desired.z) > 1e-3 && Math.hypot(mv.x, mv.z) < 0.15 * Math.hypot(desired.x, desired.z) && cc.numComputedCollisions() > 2) {
      let N = null; for (let i = 0; i < cc.numComputedCollisions(); i++) { const q = cc.computedCollision(i), n = q && q.normal1; if (!n || n.y < 0.66) { N = null; break; } if (!N || n.y < N.y) N = { x: n.x, y: n.y, z: n.z }; }
      if (N) { const y = mv.y, e = 0.003 - Math.min(0, desired.x * N.x + desired.z * N.z); cc.computeColliderMovement(pCol, { x: desired.x + N.x * e, y: N.y * e, z: desired.z + N.z * e }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, igroups(GROUP.PLAYER, player.dead ? GROUP.STATIC : GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP), solidFor); const m = cc.computedMovement(); if (Math.hypot(m.x, m.z) > 1e-3) { mv = m; player.grounded = true; } else mv = { x: 0, y, z: 0 }; }
    }
    input.landed = 0;
    if (player.grounded) {
      if (!wasGrounded && v.y < -2.5) {
        input.landed = Math.min(1.5, -v.y / 8);
        player.knee.v += 1.1 + input.landed * 2.6;
        player.landT = 0;
        game.audio.footstep(0.5 + input.landed * 0.4, false);
      }
      if (v.y < 0) v.y = 0;
    }
    if (desired.y > 0 && mv.y < desired.y * 0.5) v.y = Math.min(v.y, 0);
    player.position.x += mv.x; player.position.y += mv.y; player.position.z += mv.z; }
    if (real) { v.x -= real.x / dt; v.z -= real.z / dt; }
    if (player.position.y < (game.map.ground ? game.map.ground(player.position.x, player.position.z) - 6 : -8)) { if (game.map.ground) { const p = player.position; game.nudge(0, Math.max(game.map.ground(p.x, p.z), game.map.sea ?? -1e9) + 0.5 - p.y, 0); } else player.reset(); }
    pBody.setNextKinematicTranslation({ x: player.position.x, y: player.position.y + (player.crouch ? CROUCH.mid : player.duck ? 0.78 : 0.92), z: player.position.z });
    player.speed = Math.hypot(mv.x, mv.z) / Math.max(dt, 1e-4);
    // footsteps
    if (player.grounded || inWater) {
      player.stepDist += Math.hypot(mv.x, mv.z);
      const stride = sprint ? 2.6 : 2.1;
      if (player.stepDist > stride) { player.stepDist = 0; game.audio.footstep(sprint ? 0.6 : 0.4, inWater); }
    }
    input.speed = player.speed;
    input.sprint = sprint;
    input.grounded = player.grounded;
    const right = new THREE.Vector3(cy, 0, -sy);
    input.strafe = v.x * right.x + v.z * right.z;
    // camera
    player.pitch = clamp(player.pitch, -1.5, 1.5);
    player.recoilPitch *= Math.exp(-dt * 6);
    // knees: a damped spring that gives at the push-off and folds on touchdown
    player.knee.v += (-190 * player.knee.x - 21 * player.knee.v) * dt;
    player.knee.x = clamp(player.knee.x + player.knee.v * dt, -0.05, 0.3);
    player.airT = player.grounded || inWater ? 0 : player.airT + dt;
    player.jumpT += dt; player.landT += dt;
    // 0 on the ground, 1 once properly airborne (small steps and ramps don't count)
    player.air += ((player.airT > 0.05 ? 1 : 0) - player.air) * Math.min(1, dt * (player.airT > 0 ? 13 : 16));
    input.air = player.air; input.vy = player.grounded ? 0 : v.y;
    player.crouchK += ((player.crouch ? 1 : 0) - player.crouchK) * Math.min(1, dt * 9);
    const eyeH = 1.62 - player.knee.x - (player.crouch ? CROUCH.drop : 0) - (player.crouch ? 0 : Math.max(player.duckK * 0.2, player.low || 0));
    player.roll -= player.roll * Math.min(1, dt * 8);
    player.eyeOffset += (eyeH - 1.62 - player.eyeOffset) * Math.min(1, dt * 10);
    player.moveVel.set(mv.x / Math.max(dt, 1e-4), 0, mv.z / Math.max(dt, 1e-4));
    camera.position.set(player.position.x, player.position.y + 1.62 + player.eyeOffset, player.position.z);
    const airPitch = -player.knee.x * 0.22 + clamp(v.y, -7, 7) * 0.0032 * player.air;
    camera.rotation.set(clamp(player.pitch + player.recoilPitch + airPitch, -1.55, 1.55), player.yaw, -input.strafe * 0.004 + player.roll);
    if (player.dead) updateDeathCam(dt);
    updateFov(dt, sprint);
  }

  // ---------------- thumbnails then start
  setLoad(0.6, 'Rendering spawn-menu previews');
  await menu.renderThumbs((p) => setLoad(0.6 + p * 0.38));

  calmSliders(); main = game.mainMenu = new MainMenu({
    click: () => { game.audio.init(); game.audio.ui(); }, get: (k) => settings[k],
    onOption: (k, v) => { settings[k] = v; if (k === 'volume') game.audio.setVolume(v); if (k === 'voiceVol') game.voicechat.volume(v); if (k === 'micGain' && game.voicechat.mic) game.voicechat.mic.gain.gain.value = v; if (k === 'crosshair') showCross(); if (k === 'gore' && !v) game.characters.clearBlood(); if (k === 'crowd' && game.crowd) game.crowd.resize(); saveSettings(settings); if (k === 'quality') game.perf.apply(); if (menu.syncOptions) menu.syncOptions(); },
    onPlay: async (id) => { const same = game.map.id === id && !main.played; if (!same && !(await loadMap(id))) return; main.played = true; setMode('play'); },
  });
  game.lobby = new Lobby(game, main);
  $('to-menu').addEventListener('click', () => setMode('main'));
  $('to-maps').addEventListener('click', () => { mainPanel = 'maps'; setMode('main'); });

  await plumesReady; await floraReady; setLoad(0.99, 'Preparing the graphics'); await game.perf.warm(scene, camera);
  setLoad(1, 'Ready');
  await intro; if (!QUICK) await main.ready;
  $('loading').classList.add('done');
  setMode(QUICK ? 'start' : 'main');
  { let a = null; try { a = sessionStorage.getItem('again'); sessionStorage.removeItem('again'); } catch { /* a private window */ } if (a && (a === 'grid' || (game.map.makers && game.map.makers[a]))) main.h.onPlay(a); } // back to where the physics stopped
  // sixty-seven more appliances and the warehouse goods come in the background, so nobody waits for them
  game.more = () => game.moreP ||= (async () => { const rest = () => new Promise((r) => setTimeout(r, 60)); await loadMoreAssets('./assetsdata8.js'); await rest(); await loadMoreAssets('./assetsdata9.js'); await rest(); await openStock(); if (game.menu && game.menu.catList) game.menu.renderLeft(); await game.finder.restore(); return true; })().catch((e) => { console.warn('more props', e && e.message); game.moreP = null; return false; });
  if (!QUICK) setTimeout(() => game.more(), isMobile ? 1500 : 500);
  game.ui.weaponChanged(weapons);
  if (isMobile) $('start-hint').textContent = 'Tap to play. Left thumb moves, right thumb looks, SPAWN opens the menu.';

  // ---------------- prop impact sounds (contact force events) and knocks on explosives
  const _kp = new THREE.Vector3(), _kn = new THREE.Vector3(), _kq = new THREE.Quaternion();
  /** Where two colliders touch: fills _kp / _kn (normal pointing out of the first one). */
  function contactOf(c1, c2) {
    let ok = false; const a = world.getCollider(c1), b = world.getCollider(c2); if (!a || !b) return false;
    world.contactPair(a, b, (m, flipped) => { const n = m.numSolverContacts(); if (ok || !n) return; _kp.set(0, 0, 0); for (let i = 0; i < n; i++) { const p = m.solverContactPoint(i); _kp.x += p.x / n; _kp.y += p.y / n; _kp.z += p.z / n; } const q = m.normal(); _kn.set(q.x, q.y, q.z).multiplyScalar(flipped ? -1 : 1); ok = true; });
    return ok;
  }
  /** True just after a prop broke: its pieces still overlap, so contact forces say nothing about a real blow. */
  const fresh = (p) => game.simTime - (p.brokeAt === undefined ? -9 : p.brokeAt) < 1.2;
  // The solver often reports only part of the force of a fast landing, so moving props are also
  // judged by how much speed they lose in a step (with gravity taken out).
  const movers = [];
  function beforeStep() {
    movers.length = 0;
    for (const p of game.map.props) {
      const b = p.body; if (p.car || p.frozen || p.held || !b.isValid() || b.isSleeping() || !b.isDynamic()) continue;
      const v = b.linvel(), s2 = v.x * v.x + v.y * v.y + v.z * v.z, f = fresh(p);
      if (f || s2 > 6.8) movers.push([p, v, s2, f ? b.angvel() : null]);
    }
  }
  function afterStep(h) {
    for (const [p, v, s2, w] of movers) {
      const b = p.body; if (!b.isValid()) continue; const u = b.linvel();
      if (s2 > 6.8 && game.destruction && !(p.lastKnock <= game.simTime && game.simTime - p.lastKnock <= 0.09)) {
        const x = u.x - v.x, y = u.y - v.y - world.gravity.y * h, z = u.z - v.z, d = Math.hypot(x, y, z);
        if (d > 2.6) {
          _kn.set(x / d, y / d, z / d); const c = b.worldCom(), q = b.rotation(), l = _kp.copy(_kn).applyQuaternion(_kq.set(-q.x, -q.y, -q.z, q.w)), S = p.size;
          const e = S ? Math.min(S.x / 2 / Math.max(1e-3, Math.abs(l.x)), S.y / 2 / Math.max(1e-3, Math.abs(l.y)), S.z / 2 / Math.max(1e-3, Math.abs(l.z))) : 0.1, J = d * b.mass();
          p.lastKnock = game.simTime; p.lastJ = J; game.destruction.onKnock(p, null, J, new THREE.Vector3(c.x, c.y, c.z).addScaledVector(_kn, -e), _kn.clone());
        }
      }
      // pieces that overlap right after a break drift apart instead of being fired out
      if (w) {
        const s = Math.hypot(u.x, u.y, u.z), m = Math.max(Math.hypot(v.x, v.y + world.gravity.y * h, v.z), 0.9); if (s > m) b.setLinvel({ x: u.x * m / s, y: u.y * m / s, z: u.z * m / s }, true);
        const a = b.angvel(), t = Math.hypot(a.x, a.y, a.z), n = Math.max(Math.hypot(w.x, w.y, w.z), 5); if (t > n) b.setAngvel({ x: a.x * n / t, y: a.y * n / t, z: a.z * n / t }, true);
      }
    }
  }
  function drainImpacts(h) {
    eventQueue.drainContactForceEvents((ev) => {
      const f = ev.totalForceMagnitude(), h1 = ev.collider1(), h2 = ev.collider2(), i1 = game.colliderInfo.get(h1), i2 = game.colliderInfo.get(h2); let known = null;
      for (const [info, other, sg] of [[i1, i2, -1], [i2, i1, 1]]) {
        if (!info || info.type !== 'prop') continue;
        const p = info.prop, m = p.body.isValid() ? p.body.mass() : 10; if (other && other.tree && !p.car && !p.log && p.body.isValid()) { const v = p.body.linvel(), t = p.body.translation(); game.flora.bump(other.tree, f * h, Math.hypot(v.x, v.y, v.z), { x: t.x, y: t.y, z: t.z, vx: v.x, vz: v.z }); } if (p.log) continue;
        game.tools.onLoad(p, f, h);
        if (game.destruction && !fresh(p) && !(other && other.type === 'prop' && fresh(other.prop)) && f * h / Math.max(0.02, m) > 2.6 && (game.simTime - (p.lastKnock || 0) > 0.09 || (p.lastKnock <= game.simTime && f * h > (p.lastJ || 0) * 1.3))) {
          if (known === null) known = contactOf(h1, h2);
          if (known) { p.lastKnock = game.simTime; p.lastJ = f * h; game.destruction.onKnock(p, other && other.type === 'prop' ? other.prop : null, f * h, _kp.clone(), _kn.clone().multiplyScalar(sg)); }
        }
        if (game.simTime - p.lastSound < 0.12) continue;
        p.lastSound = game.simTime;
        const vol = Math.min(1, f / (m * 900 + 400));
        if (vol > 0.06) game.audio.impact(p.body.translation(), p.surface || 'wood', vol);
        game.tools.onImpact(p, f);
      }
    });
    eventQueue.drainCollisionEvents(() => {});
  }

  /** Advance the world: fixed-size physics steps, then the characters that follow their bodies. */
  const nothing = () => {};
  /** The physics engine has stopped for good. Nobody should be left with a frozen picture: say so and offer the way back. */
  function halt(e) {
    if (game.halted) return; game.halted = true; console.error('The physics engine stopped', e); try { if (game.net.on) game.net.leave(); } catch { /* it goes with the page */ } try { document.exitPointerLock(); } catch { /* there was none */ }
    const d = document.createElement('div'), p = document.createElement('p'), b = document.createElement('button'); d.id = 'halted'; d.style.cssText = 'position:fixed;inset:0;z-index:999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;background:rgba(10,12,16,.86);color:#fff;font:600 17px/1.45 system-ui,sans-serif;text-align:center'; p.style.margin = '0'; p.textContent = 'Too much was squeezed together at once and the physics engine stopped.'; b.style.cssText = 'padding:14px 26px;border:0;border-radius:10px;background:#f08a24;color:#111;font:700 17px system-ui,sans-serif'; b.textContent = 'Load the map again';
    b.addEventListener('click', () => { try { sessionStorage.setItem('again', game.map.id); } catch { /* then the menu opens */ } location.reload(); }); d.append(p, b); document.body.append(d);
  }
  function simulate(simDt) {
    if (game.halted) return;
    const steps = Math.max(1, Math.ceil(simDt / (1 / 60) - 1e-6));
    const h = Math.max(1e-4, simDt / steps);
    world.timestep = h;
    const Q = world.queryPipeline, look = Q.update;
    for (let i = 0; i < steps; i++) {
      Q.update = i < steps - 1 ? nothing : look; // looking things up only needs the last of several small steps
      game.characters.prePhysics(h);
      game.tools.prePhysics(h);
      game.carry.prePhysics(h); game.hands.prePhysics(h);
      game.flora.before(h); game.vehicles.prePhysics(h); game.ordnance.step(h); game.fires.step(h); if (game.map.lava) game.map.lava.step(h); if (game.map.rail) game.map.rail.step(h);
      waterStep(game, h); game.net.step(h);
      beforeStep(); game.wrecks.before(); game.destruction.limits();
      try { world.step(eventQueue, physicsHooks); } catch (e) { halt(e); return; }
      game.wrecks.after(h); game.vehicles.after(h); afterStep(h);
      drainImpacts(h);
      game.tools.updateWelds();
    }
    game.simTime += simDt;
    game.friends.update(simDt); game.aftermath.update(simDt); game.fail.tick(simDt); game.crew.tick(simDt);
    game.characters.update(simDt);
    game.atc.tick(); game.destruction.update(simDt); game.wrecks.update();
    game.devices.update(simDt);
    game.vehicles.update(simDt); game.net.update(simDt); game.rp.update(simDt); game.ride.frame(simDt);
    game.sheets.update(simDt);
    game.paint.update(simDt, game.simTime); game.flora.update(simDt); game.tracks.update(simDt); game.snow.update(simDt);
  }
  /** Run the simulation ahead without drawing (used by the automated checks). */
  game.walkFor = (sec) => { for (let t = 0; t < sec; t += 1 / 30) { updatePlayer(1 / 30); simulate(1 / 30); } };
  game.advance = (sec, dt = 1 / 30) => { for (let t = 0; t < sec - 1e-6; t += dt) { game.legs.frame(dt); if (game.vehicles.driving) updateDriver(dt); else updatePlayer(dt); simulate(dt); if (game.vehicles.driving) game.vehicles.camera(camera, player.yaw, player.pitch, 0); game.map.update(dt, game.simTime, camera); game.vehicles.update(dt); game.shakeCam(dt); camera.updateMatrixWorld(); for (const k of Object.keys(game.fx)) game.fx[k].update(dt); } };
  game.fastForward = (sec) => { for (let t = 0; t < sec; t += 1 / 30) { simulate(1 / 30); game.map.update(1 / 30, game.simTime, camera); } };

  // ---------------- main loop
  let last = performance.now();
  let time = 0;
  const fpsEl = $('fps');
  let fpsAcc = 0, fpsN = 0;
  const water = $('water');
  const slowEl = $('slowmo');
  const xh = $('xhair'), showCross = () => document.body.classList.toggle('no-cross', settings.crosshair === false); showCross();
  function frame(now, xf) {
    if (game.halted) return; const VR_ = game.vr; if (VR_.loop) { if (!xf) return; } else { requestAnimationFrame(frame); if (!game.perf.pace(now)) return; } /* a headset has its own clock */ const t0 = performance.now();
    const rawDt = Math.max(0, (now - last) / 1000);
    const dt = Math.min(game.perf.slow ? 1 / 30 : 0.05, rawDt);
    last = now;
    time += dt; game.net.tick(rawDt); game.handcam.frame(dt); if (VR_.on) VR_.begin(dt, xf); game.ctl.frame(Math.min(0.05, rawDt)); game.hands.joy(dt, mode === 'play');
    fpsAcc += rawDt; fpsN++;
    if (fpsAcc > 0.5) { fpsEl.textContent = `${Math.round(fpsN / fpsAcc)} FPS`; fpsAcc = 0; fpsN = 0; }
    if (game.net.on && (mode === 'bench' || mode === 'main' || mode === 'design' || mode === 'studio' || (mode === 'photo' && !photo.rate))) simulate(dt); // the others do not wait
    if (mode === 'bench') {
      bench.update(dt, time);
      renderer.clear();
      bench.render(renderer);
      return;
    }
    if (mode === 'loading' && VR_.on) { VR_.wait(VR_.going || 'Loading'); return; }
    if (mode === 'main' || mode === 'loading') return; // the menu covers everything, so the world rests
    if (mode === 'photo') { photo.frame(dt); return; }
    if (mode === 'design') { game.design.frame(dt); return; }
    if (mode === 'studio') { game.studio.frame(dt); return; }
    if (mode === 'play' && game.map.id === 'studio' && !game.studio.on && !(game.vr && game.vr.on)) { game.studio.open(); return; } // the black room is nothing but the studio
    const ts = game.net.on ? 1 : settings.slowmo;
    game.timeScale = ts;
    const simDt = dt * ts;
    input.menu = mode !== 'play';
    if (mode === 'play' || mode === 'menu') {
      if (mode === 'play') {
        input.fire = input.fire || touch.fire;
        if (!touch.fire && isMobile) input.fire = input.fire && !isMobile;
      }
      input.ads = isMobile ? touch.adsToggle : input.ads;
      if (isMobile) { input.rotate = !!game.tools.turnMode; input.snap = !!game.tools.snapMode; }
      if (player.dead) { input.fire = false; input.firePressed = false; input.ads = false; input.reload = false; }
      if (game.vehicles.driving) updateDriver(dt); else updatePlayer(dt);
    }
    if (VR_.on) game.camera = VR_.aim;
    updateHealth(dt);
    simulate(simDt);
    playerBody.update(dt, player, player.pitch + player.recoilPitch, mode !== 'bench' && mode !== 'desk' && !player.dead && !game.vehicles.driving && !(game.glide && game.glide.ride));
    if (game.vehicles.driving) game.vehicles.camera(camera, player.yaw, player.pitch, 0);
    game.map.update(simDt, game.simTime, camera); game.cabin.update(simDt, camera); game.shakeCam(dt);
    game.desk.frame(dt); if (VR_.on) VR_.late(dt); camera.updateMatrixWorld(); game.voicechat.frame(dt); game.board.frame(); game.pcs.frame();
    // hands full: nothing else can be fired or used until it is put down
    if (player.dead && game.carry.busy) game.carry.drop(true);
    if (game.carry.busy || (game.hands.bare && !game.vehicles.driving) || game.vehicles.driving || game.friends.cuffed) { input.fire = input.firePressed = input.ads = input.adsPressed = input.reload = input.modeToggle = false; }
    if (VR_.on) { game.camera = camera; game.legs.frame(dt); game.camera = VR_.aim; } else game.legs.frame(dt); weapons.update(dt, input); if (VR_.on) VR_.swing(dt);
    weapons.updateWorld(simDt);
    if (isMobile) touchHold();
    game.tools.update(dt, input);
    game.devices.frame(dt, mode === 'play' && !player.dead && !game.vehicles.driving);
    game.carry.frame(dt, mode === 'play' && !game.vehicles.driving, game.devices.aim); game.pointer.frame(dt, mode === 'play'); game.friends.frame(mode === 'play'); game.net.frame(mode === 'play' || mode === 'menu');
    document.body.classList.toggle('tool-physgun', !!(weapons.def && weapons.def.tool === 'physgun'));
    document.body.classList.toggle('tool-out', !!(weapons.def && (weapons.def.tool || weapons.def.art)));
    for (const k of Object.keys(game.fx)) game.fx[k].update(simDt);
    const scale = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * zoom.now;
    for (const k of ['splash', 'smoke', 'dust', 'fire']) game.fx[k].setScale(scale);
    game.characters.blood.cloud.setScale(scale);
    game.decals.update(isMobile ? 3 : 6);
    game.paint.flush();
    // audio + hud
    const under = camera.position.y < waterTop(camera.position.x, camera.position.z);
    water.classList.toggle('show', under);
    game.audio.setFilters(ts, under);
    game.audio.updateListener(camera);
    slowEl.classList.toggle('show', ts < 0.99);
    slowEl.textContent = `SLOW-MO ${ts.toFixed(2)}x`;
    const info = weapons.hudInfo();
    if (info) { $('ammo-mag').textContent = info.mag; $('ammo-res').textContent = info.reserve; }
    const spread = (weapons.def ? THREE.MathUtils.lerp(weapons.def.spread, weapons.def.adsSpread, weapons.adsT) : 0.02) * (1 + Math.min(1, player.speed / 5) * 0.8);
    xh.style.setProperty('--gap', `${6 + spread * 420}px`);
    xh.classList.toggle('ads', weapons.adsT > 0.6);
    document.body.classList.toggle('scoped', !!weapons.scoped && !input.menu); document.body.classList.toggle('melee-out', !!(weapons.def && weapons.def.melee)); zoom.frame(dt);
    // render
    if (!VR_.xr) game.cams.frame(dt);
    if (VR_.on) VR_.draw(dt); else game.hands.frame(dt); if (VR_.on) { /* drawn */ } else if (!game.finder.isOpen && !(game.desk.on && game.desk.cover)) game.drawWorld(); // the world waits, still, behind the finder's window
    if (!VR_.on && !game.hands.bare && !player.dead && !game.carry.busy && !game.vehicles.driving && !game.friends.cuffed && !game.finder.isOpen && mode !== 'desk') weapons.render(renderer);
    xh.style.visibility = player.dead ? 'hidden' : '';
    // clear per-frame edges
    input.firePressed = false; input.adsPressed = false; input.reload = false; input.modeToggle = false; input.jump = false; input.inspect = false;
    input.mouseDX = 0; input.mouseDY = 0; game.perf.note(rawDt * 1000, performance.now() - t0);
  }
  requestAnimationFrame(frame);
  window.__sandbox = game;
}

boot().catch((err) => {
  console.error(err);
  loadText.textContent = `Failed to start: ${err && err.message ? err.message : err}`;
  $('loading').classList.add('error');
});
