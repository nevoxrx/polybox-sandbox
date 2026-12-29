// weapons.js - firearm definitions, first-person viewmodel with player-model hands,
// sway / bob / recoil springs, ADS, hitscan ballistics, physical shell & magazine ejection,
// muzzle flash / smoke / sparks / tracers and procedural Web Audio gun sounds.
import { ownShot } from './inspect.js';
import * as THREE from 'three';
import {
  roundedBox, mergeGeometries, mtx, makeCanvas, canvasTexture, GROUP, igroups, MAP, poolAt, waterTop, rand, clamp, smooth,
} from './map.js';
import { getArchetypeLook } from './characters.js';

import {
  gunMaterials, bakeGun, GUN_BUILDERS, RIFLE_FALLBACK, buildSMGParts as buildSMGPartsProc, SMG_PART_ORDER, SMG_PART_INFO, SMG_SCREWS, makeScrew as makeScrewProc,
} from './gunmodels.js';
import { gunFromAsset, smgPartsFromAsset, screwFromAsset } from './gunassets.js';
import { artTool } from './arttools.js';
import { makeAssetGroup, assetDef } from './assets.js';

export { SMG_PART_ORDER, SMG_PART_INFO, SMG_SCREWS };

/** Workbench SMG parts: Blender models when loaded, procedural otherwise. */
export function buildSMGParts() {
  return smgPartsFromAsset(SMG_PART_ORDER) || buildSMGPartsProc();
}
export function makeScrew() {
  return screwFromAsset() || makeScrewProc();
}

/** A gun model: the Blender-built one from guns.glb, or the procedural build merged per material. */
function buildBaked(id) {
  const asset = gunFromAsset(id);
  if (asset) return asset;
  const built = (GUN_BUILDERS[id] || RIFLE_FALLBACK)();
  bakeGun(built.model);
  return built;
}

/**
 * Tool viewmodels (physics gun, tool gun) from the Blender asset library: anchors become empties
 * the hands and FX attach to. Falls back to a plain block when the library is unavailable.
 */
function buildTool(id) {
  const model = new THREE.Group();
  const def = assetDef(id);
  const A = {};
  const g = def ? makeAssetGroup(id, { shadows: false }) : null;
  if (g) model.add(...g.children.slice());
  else model.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.05), new THREE.MeshStandardMaterial({ color: id === 'physgun' ? '#3d4450' : '#c9a23a' })));
  const anchors = def ? def.meta.anchors : {};
  for (const k of ['sight', 'grip', 'support', 'magGrip', 'charge', 'muzzle', 'eject', 'beam', 'screen']) {
    const o = new THREE.Object3D();
    const a = anchors[k];
    if (a) { o.position.set(a.p[0], a.p[1], a.p[2]); o.rotation.set(a.r[0], a.r[1], a.r[2]); }
    else if (k === 'sight') o.position.set(0, 0.08, 0);
    else if (k === 'muzzle' || k === 'beam') o.position.set(0.17, 0.02, 0);
    else if (k === 'grip') o.position.set(-0.05, -0.05, 0);
    else o.position.set(0.1, -0.04, 0);
    model.add(o);
    A[k] = o;
  }
  return { model, A, parts: {}, tool: id };
}

const _offHand = new THREE.Vector3(-0.34, -0.62, -0.05);

const AK_BASE = {
  cat: 'Kalashnikov Rifles', cap: 30, reserve: 210, pellets: 1, auto: true, modes: true, action: 'gas', reload: 'mag', rock: true,
  shell: 'rifle', sound: 'rifle', hip: [0.155, -0.128, -0.400], adsZ: -0.19, reloadTime: 2.2,
};
const AR_BASE = {
  cat: 'AR-15 Family', cap: 30, reserve: 210, pellets: 1, auto: true, modes: true, action: 'gas', reload: 'mag',
  shell: 'rifle', sound: 'rifle', hip: [0.155, -0.134, -0.400], adsZ: -0.19, reloadTime: 2.0, rpm: 800,
};
/** Joules in one projectile as it leaves the barrel: buckshot 210 a pellet, 9 mm about 480, 5.56 about 1750, .308 about 3500. */
const muzzleEnergy = (d) => d.joules || (d.pellets > 1 ? 210 : d.shell === 'rifle' ? 1700 * Math.pow(d.damage / 30, 0.75) : d.shell === 'magnum' ? 560 * Math.pow(d.damage / 40, 1.25) : 480 * Math.pow(d.damage / 26, 1.4));
const ar556 = (id, name, short, o = {}) => ({ ...AR_BASE, name, short, build: () => buildBaked(id), spread: 0.014, adsSpread: 0.0013, impulse: 23, power: 1.0, damage: 30,
  recoil: { pitch: 0.012, yaw: 0.006, kick: 0.025, rot: 0.033 }, ...o });
const ak762 = (id, name, short, o = {}) => ({ ...AK_BASE, name, short, build: () => buildBaked(id), rpm: 600, spread: 0.017, adsSpread: 0.0021, impulse: 28, power: 1.12, damage: 36,
  recoil: { pitch: 0.019, yaw: 0.009, kick: 0.034, rot: 0.048 }, ...o });
const ak545 = (id, name, short, o = {}) => ({ ...AK_BASE, name, short, build: () => buildBaked(id), rpm: 650, spread: 0.014, adsSpread: 0.0014, impulse: 22, power: 0.98, damage: 29,
  recoil: { pitch: 0.012, yaw: 0.006, kick: 0.024, rot: 0.032 }, ...o });

const TOOL_BASE = {
  cap: 0, reserve: 0, rpm: 600, pellets: 1, spread: 0.008, adsSpread: 0.008, auto: false, action: 'tool', reload: 'none',
  impulse: 0, power: 0, damage: 0, recoil: { pitch: 0, yaw: 0, kick: 0, rot: 0 }, sound: 'none', shell: 'none', adsZ: -0.2,
};

// Hand tools: m kg moving at the point of contact, v its speed (m/s), E the energy that makes, swing seconds, style 'over' (overhead chop) or 'side' (flat swing).
// Secondary attack uses the claw or the tip where there is one.
const buildMelee = (id, head, support = null) => {
  const m = buildTool(id);
  m.A.sight.position.set(0, 0, 0); m.A.grip.position.set(0, 0, 0); m.A.muzzle.position.set(0, head, 0); m.A.support.position.set(0, support === null ? -0.05 : support, 0);
  m.melee = true; return m;
};
const MELEE_BASE = {
  cat: 'Melee', melee: true, cap: 1, reserve: 0, rpm: 60, pellets: 1, spread: 0, adsSpread: 0, auto: true, action: 'melee', reload: 'none',
  recoil: { pitch: 0, yaw: 0, kick: 0, rot: 0 }, sound: 'none', shell: 'none', adsZ: -0.4, power: 0.8,
};

export const WEAPONS = {
  sledge: { ...MELEE_BASE, name: 'Sledgehammer', short: 'SLEDGEHAMMER', prop: 'w_sledge', build: () => buildMelee('w_sledge', 0.545, 0.26), m: 4.5, v: 11.5, E: 770, swing: 1.02, strikeAt: 0.5, reach: 2.1, style: 'over', damage: 130, impulse: 95, hip: [0.20, -0.36, -0.50], two: true },
  crowbar: { ...MELEE_BASE, name: 'Crowbar', short: 'CROWBAR', prop: 'w_crowbar', build: () => buildMelee('w_crowbar', 0.39), m: 1.15, v: 12.0, E: 215, swing: 0.56, strikeAt: 0.42, reach: 1.9, style: 'side', alt: 'claw', altV: 11, damage: 48, impulse: 34, hip: [0.24, -0.20, -0.52] },
  hammer: { ...MELEE_BASE, name: 'Claw Hammer', short: 'CLAW HAMMER', prop: 'w_hammer', build: () => buildMelee('w_hammer', 0.205), m: 0.57, v: 11.0, E: 90, swing: 0.44, strikeAt: 0.42, reach: 1.7, style: 'over', alt: 'claw', altV: 10, damage: 42, impulse: 20, hip: [0.22, -0.19, -0.44] },
  bat: { ...MELEE_BASE, name: 'Baseball Bat', short: 'BASEBALL BAT', prop: 'w_bat', build: () => buildMelee('w_bat', 0.60, -0.085), m: 0.80, v: 17.0, E: 300, swing: 0.68, strikeAt: 0.42, reach: 2.0, style: 'side', damage: 62, impulse: 42, hip: [0.18, -0.30, -0.50], two: true },
  pipeclub: { ...MELEE_BASE, name: 'Slim Steel Pipe', short: 'STEEL PIPE', prop: 'w_pipe', build: () => buildMelee('w_pipe', 0.62), m: 0.90, v: 13.5, E: 213, swing: 0.60, strikeAt: 0.42, reach: 2.0, style: 'side', damage: 54, impulse: 38, hip: [0.24, -0.24, -0.52] },
  axe: { ...MELEE_BASE, name: 'Felling Axe', short: 'FELLING AXE', prop: 'w_axe', build: () => buildMelee('w_axe', 0.50, 0.20), m: 1.70, v: 12.5, E: 345, swing: 0.80, strikeAt: 0.48, reach: 2.0, style: 'over', edge: true, damage: 118, impulse: 58, hip: [0.20, -0.32, -0.50], two: true },
  physgun: { ...TOOL_BASE, name: 'Physics Gun', short: 'PHYSICS GUN', cat: 'Tools', tool: 'physgun', build: () => buildTool('physgun'), hip: [0.165, -0.125, -0.60] },
  toolgun: { ...TOOL_BASE, name: 'Tool Gun', short: 'TOOL GUN', cat: 'Tools', tool: 'toolgun', build: () => buildTool('toolgun'), hip: [0.150, -0.105, -0.42] },
  bullpup: {
    name: 'Bullpup Tactical Shotgun', short: 'BULLPUP 12GA', cat: 'Shotguns', build: () => buildBaked('bullpup'), cap: 14, reserve: 56, rpm: 85, pellets: 9,
    spread: 0.045, adsSpread: 0.034, auto: false, action: 'pump', reload: 'shell', impulse: 9, power: 0.55, damage: 15,
    recoil: { pitch: 0.085, yaw: 0.025, kick: 0.08, rot: 0.16 }, sound: 'shotgun', shell: 'shotshell',
    hip: [0.160, -0.144, -0.430], adsZ: -0.2, pumpTime: 0.46, shellTime: 0.46,
  },
  carbine: {
    name: 'Tactical Carbine', short: 'CARBINE 5.56', cat: 'Rifles', build: () => buildBaked('carbine'), cap: 30, reserve: 210, rpm: 780, pellets: 1,
    spread: 0.014, adsSpread: 0.0012, auto: true, action: 'gas', reload: 'mag', impulse: 24, power: 1.0, damage: 30, modes: true,
    recoil: { pitch: 0.013, yaw: 0.006, kick: 0.026, rot: 0.035 }, sound: 'rifle', shell: 'rifle',
    hip: [0.155, -0.122, -0.410], adsZ: -0.19, reloadTime: 2.1,
  },
  ak47: ak762('ak47', 'AK-47', 'AK-47 7.62'),
  akm: ak762('akm', 'AKM', 'AKM 7.62', { recoil: { pitch: 0.018, yaw: 0.008, kick: 0.032, rot: 0.045 } }),
  ak74: ak545('ak74', 'AK-74', 'AK-74 5.45'),
  aks74u: ak545('aks74u', 'AKS-74U', 'AKS-74U 5.45', { rpm: 700, spread: 0.021, adsSpread: 0.0030, damage: 25, flash: 1.3, hip: [0.150, -0.124, -0.370], recoil: { pitch: 0.015, yaw: 0.009, kick: 0.028, rot: 0.04 } }),
  ak74m: ak545('ak74m', 'AK-74M', 'AK-74M 5.45', { adsSpread: 0.0012 }),
  ak103: ak762('ak103', 'AK-103', 'AK-103 7.62', { adsSpread: 0.0016, recoil: { pitch: 0.016, yaw: 0.007, kick: 0.03, rot: 0.04 } }),
  ak12: ak545('ak12', 'AK-12', 'AK-12 5.45', { rpm: 700, adsSpread: 0.0010, recoil: { pitch: 0.010, yaw: 0.005, kick: 0.022, rot: 0.028 }, hip: [0.155, -0.136, -0.400] }),
  // AR-15 family
  ar_standard: ar556('ar_standard', 'AR-15 Standard', 'AR-15 5.56', { rpm: 760, adsSpread: 0.0011, damage: 32 }),
  ar_m4: ar556('ar_m4', 'M4 Carbine', 'M4 5.56', {}),
  ar_spr: ar556('ar_spr', 'AR-15 SPR', 'SPR 5.56', { auto: false, modes: false, rpm: 420, spread: 0.022, adsSpread: 0.0003, damage: 44, power: 1.15, impulse: 28, scope: 4, recoil: { pitch: 0.016, yaw: 0.005, kick: 0.03, rot: 0.04 } }),
  ar_pdw: ar556('ar_pdw', 'AR-15 PDW Pistol', 'AR PISTOL 5.56', { rpm: 840, spread: 0.020, adsSpread: 0.0022, damage: 26, flash: 1.35, hip: [0.150, -0.130, -0.370], recoil: { pitch: 0.015, yaw: 0.009, kick: 0.028, rot: 0.04 } }),
  ar_sbr: ar556('ar_sbr', 'AR-15 SBR Suppressed', 'SBR 5.56', { rpm: 820, spread: 0.017, adsSpread: 0.0016, damage: 27, flash: 0.22, quiet: true, sound: 'quiet', hip: [0.155, -0.130, -0.390], recoil: { pitch: 0.011, yaw: 0.006, kick: 0.022, rot: 0.03 } }),
  ar_retro: ar556('ar_retro', 'Retro Commando', 'COMMANDO 5.56', { cap: 20, reserve: 160, rpm: 720, spread: 0.018, adsSpread: 0.0018, flash: 1.2 }),
  ar_blk: ar556('ar_blk', 'Quiet Carbine .300', 'QUIET .300', { rpm: 700, damage: 34, spread: 0.016, adsSpread: 0.0016, flash: 0.15, quiet: true, sound: 'quiet', hip: [0.155, -0.130, -0.380], recoil: { pitch: 0.012, yaw: 0.006, kick: 0.024, rot: 0.03 } }),
  ar_comp: ar556('ar_comp', 'Competition Rifle', 'COMP 5.56', { auto: false, modes: false, cap: 40, reserve: 240, rpm: 900, spread: 0.012, adsSpread: 0.0008, recoil: { pitch: 0.007, yaw: 0.003, kick: 0.018, rot: 0.02 } }),
  ar_dmr: ar556('ar_dmr', 'Marksman Rifle 7.62', 'MARKSMAN 7.62', { cat: 'Precision Rifles', auto: false, modes: false, cap: 20, reserve: 120, rpm: 330, spread: 0.026, adsSpread: 0.0002, damage: 62, power: 1.5, impulse: 40, scope: 5, sound: 'rifle762', flash: 1.2, hip: [0.160, -0.132, -0.410], recoil: { pitch: 0.034, yaw: 0.009, kick: 0.05, rot: 0.08 } }),
  boltgun: { ...AR_BASE, name: 'Bolt-Action Hunting Rifle', short: 'BOLT .308', cat: 'Precision Rifles', build: () => buildBaked('boltgun'), cap: 5, reserve: 40, auto: false, modes: false, action: 'pump', bolt: true, pumpTime: 0.95,
    rpm: 60, spread: 0.028, adsSpread: 0.0001, damage: 95, power: 1.9, impulse: 52, scope: 6, sound: 'rifle762', flash: 1.25, hip: [0.150, -0.110, -0.360], reloadTime: 2.3, recoil: { pitch: 0.055, yaw: 0.012, kick: 0.07, rot: 0.12 } },
  banshee: {
    name: '10mm AR Carbine', short: 'AR 10MM', cat: 'Pistol Carbines', build: () => buildBaked('banshee'), cap: 20, reserve: 140, rpm: 560, pellets: 1,
    spread: 0.015, adsSpread: 0.0014, auto: false, action: 'gas', reload: 'mag', impulse: 18, power: 0.88, damage: 34,
    recoil: { pitch: 0.022, yaw: 0.008, kick: 0.03, rot: 0.05 }, sound: 'pistol45', shell: 'pistol',
    hip: [0.155, -0.122, -0.410], adsZ: -0.19, reloadTime: 2.0, flash: 0.9,
  },
  mpx: {
    name: 'Piston 9mm PDW', short: 'PDW 9MM', cat: 'Pistol Carbines', build: () => buildBaked('mpx'), cap: 30, reserve: 210, rpm: 850, pellets: 1,
    spread: 0.018, adsSpread: 0.002, auto: true, action: 'gas', reload: 'mag', impulse: 14, power: 0.72, damage: 26, modes: true,
    recoil: { pitch: 0.01, yaw: 0.007, kick: 0.02, rot: 0.028 }, sound: 'smg', shell: 'pistol',
    hip: [0.145, -0.117, -0.380], adsZ: -0.2, reloadTime: 2.0, flash: 0.8,
  },
  rugerpc: {
    name: 'Takedown 9mm Carbine', short: 'TAKEDOWN 9MM', cat: 'Pistol Carbines', build: () => buildBaked('rugerpc'), cap: 17, reserve: 119, rpm: 500, pellets: 1,
    spread: 0.013, adsSpread: 0.0012, auto: false, action: 'gas', reload: 'mag', impulse: 14, power: 0.74, damage: 28,
    recoil: { pitch: 0.014, yaw: 0.006, kick: 0.022, rot: 0.03 }, sound: 'pistol', shell: 'pistol',
    hip: [0.155, -0.122, -0.410], adsZ: -0.19, reloadTime: 1.9, flash: 0.7,
  },
  scorpion: {
    name: 'Polymer 9mm Carbine', short: 'POLYMER 9MM', cat: 'Pistol Carbines', build: () => buildBaked('scorpion'), cap: 30, reserve: 210, rpm: 1150, pellets: 1,
    spread: 0.019, adsSpread: 0.0022, auto: true, action: 'gas', reload: 'mag', impulse: 14, power: 0.7, damage: 25, modes: true,
    recoil: { pitch: 0.011, yaw: 0.009, kick: 0.02, rot: 0.03 }, sound: 'smg', shell: 'pistol',
    hip: [0.145, -0.117, -0.380], adsZ: -0.2, reloadTime: 2.0, flash: 0.8,
  },
  vector: {
    name: 'Off-Axis 10mm Carbine', short: 'OFF-AXIS 10MM', cat: 'Pistol Carbines', build: () => buildBaked('vector'), cap: 30, reserve: 210, rpm: 1100, pellets: 1,
    spread: 0.017, adsSpread: 0.0018, auto: true, action: 'gas', reload: 'mag', impulse: 17, power: 0.85, damage: 32, modes: true,
    recoil: { pitch: 0.007, yaw: 0.005, kick: 0.018, rot: 0.02 }, sound: 'pistol45', shell: 'pistol',
    hip: [0.145, -0.117, -0.380], adsZ: -0.2, reloadTime: 2.2, flash: 0.85,
  },
  sub2000: {
    name: 'Folding 9mm Carbine', short: 'FOLDER 9MM', cat: 'Pistol Carbines', build: () => buildBaked('sub2000'), cap: 17, reserve: 119, rpm: 460, pellets: 1,
    spread: 0.014, adsSpread: 0.0016, auto: false, action: 'gas', reload: 'mag', impulse: 14, power: 0.72, damage: 27,
    recoil: { pitch: 0.016, yaw: 0.007, kick: 0.024, rot: 0.035 }, sound: 'pistol', shell: 'pistol',
    hip: [0.155, -0.122, -0.410], adsZ: -0.19, reloadTime: 1.9, flash: 0.7,
  },
  apc9: {
    name: 'Modular 9mm PDW', short: 'MOD-PDW 9MM', cat: 'Pistol Carbines', build: () => buildBaked('apc9'), cap: 30, reserve: 210, rpm: 1000, pellets: 1,
    spread: 0.018, adsSpread: 0.002, auto: true, action: 'gas', reload: 'mag', impulse: 14, power: 0.72, damage: 26, modes: true,
    recoil: { pitch: 0.01, yaw: 0.008, kick: 0.02, rot: 0.028 }, sound: 'smg', shell: 'pistol',
    hip: [0.145, -0.117, -0.380], adsZ: -0.2, reloadTime: 2.0, flash: 0.8,
  },
  saintvictor: {
    name: 'AR 9mm Carbine', short: 'AR 9MM', cat: 'Pistol Carbines', build: () => buildBaked('saintvictor'), cap: 31, reserve: 217, rpm: 540, pellets: 1,
    spread: 0.013, adsSpread: 0.0012, auto: false, action: 'gas', reload: 'mag', impulse: 14, power: 0.74, damage: 27,
    recoil: { pitch: 0.013, yaw: 0.006, kick: 0.022, rot: 0.03 }, sound: 'pistol', shell: 'pistol',
    hip: [0.155, -0.122, -0.410], adsZ: -0.19, reloadTime: 2.0, flash: 0.7,
  },
  akv: {
    name: 'Kalash 9mm Carbine', short: 'AK 9MM', cat: 'Pistol Carbines', build: () => buildBaked('akv'), cap: 33, reserve: 231, rpm: 560, pellets: 1,
    spread: 0.015, adsSpread: 0.0016, auto: false, action: 'gas', reload: 'mag', impulse: 15, power: 0.75, damage: 27,
    recoil: { pitch: 0.014, yaw: 0.007, kick: 0.024, rot: 0.032 }, sound: 'pistol', shell: 'pistol',
    hip: [0.155, -0.122, -0.410], adsZ: -0.19, reloadTime: 2.1, flash: 0.75,
  },
  cx4: {
    name: 'Swept 9mm Carbine', short: 'SWEPT 9MM', cat: 'Pistol Carbines', build: () => buildBaked('cx4'), cap: 17, reserve: 119, rpm: 480, pellets: 1,
    spread: 0.014, adsSpread: 0.0016, auto: false, action: 'gas', reload: 'mag', impulse: 14, power: 0.72, damage: 27,
    recoil: { pitch: 0.015, yaw: 0.006, kick: 0.022, rot: 0.032 }, sound: 'pistol', shell: 'pistol',
    hip: [0.145, -0.117, -0.380], adsZ: -0.2, reloadTime: 1.9, flash: 0.7,
  },
  pump: {
    name: 'Pump-Action Shotgun', short: 'PUMP 12GA', cat: 'Shotguns', build: () => buildBaked('pump'), cap: 8, reserve: 48, rpm: 80, pellets: 8,
    spread: 0.05, adsSpread: 0.04, auto: false, action: 'pump', reload: 'shell', impulse: 10, power: 0.6, damage: 16,
    recoil: { pitch: 0.1, yaw: 0.03, kick: 0.09, rot: 0.19 }, sound: 'shotgun2', shell: 'shotshell',
    hip: [0.165, -0.12, -0.46], adsZ: -0.17, pumpTime: 0.5, shellTime: 0.5,
  },
  smg: {
    name: 'Luty SMG', short: 'LUTY 9MM', cat: 'Homemade', build: () => buildBaked('smg'), cap: 32, reserve: 224, rpm: 900, pellets: 1,
    spread: 0.02, adsSpread: 0.005, auto: true, action: 'openbolt', reload: 'mag', impulse: 15, power: 0.75, damage: 26,
    recoil: { pitch: 0.011, yaw: 0.009, kick: 0.022, rot: 0.03 }, sound: 'smg', shell: 'pistol',
    hip: [0.145, -0.117, -0.380], adsZ: -0.2, reloadTime: 2.3, needsAssembly: true,
  },
  striker: {
    name: 'Striker 9mm Custom', short: 'STRIKER 9MM', cat: 'Pistols', build: () => buildBaked('striker'), cap: 17, reserve: 119, rpm: 480, pellets: 1,
    spread: 0.016, adsSpread: 0.0018, auto: false, action: 'slide', reload: 'mag', impulse: 13, power: 0.7, damage: 26,
    recoil: { pitch: 0.02, yaw: 0.008, kick: 0.035, rot: 0.11 }, sound: 'pistol', shell: 'pistol',
    hip: [0.108, -0.086, -0.44], adsZ: -0.40, reloadTime: 1.5, flash: 0.75,
  },
  p226: {
    name: 'Service 9mm DA/SA', short: 'SERVICE 9MM', cat: 'Pistols', build: () => buildBaked('p226'), cap: 15, reserve: 105, rpm: 450, pellets: 1,
    spread: 0.017, adsSpread: 0.0022, auto: false, action: 'slide', reload: 'mag', impulse: 13, power: 0.7, damage: 26,
    recoil: { pitch: 0.022, yaw: 0.008, kick: 0.036, rot: 0.12 }, sound: 'pistol', shell: 'pistol',
    hip: [0.108, -0.086, -0.44], adsZ: -0.40, reloadTime: 1.5, flash: 0.75,
  },
  beretta: {
    name: 'Open-Slide 9mm', short: 'OPEN-SLIDE 9MM', cat: 'Pistols', build: () => buildBaked('beretta'), cap: 15, reserve: 105, rpm: 450, pellets: 1,
    spread: 0.017, adsSpread: 0.0022, auto: false, action: 'slide', reload: 'mag', impulse: 13, power: 0.7, damage: 26,
    recoil: { pitch: 0.021, yaw: 0.008, kick: 0.036, rot: 0.115 }, sound: 'pistol', shell: 'pistol',
    hip: [0.108, -0.086, -0.44], adsZ: -0.40, reloadTime: 1.55, flash: 0.75,
  },
  m1911: {
    name: 'Government .45 Auto', short: 'GOV .45', cat: 'Pistols', build: () => buildBaked('m1911'), cap: 7, reserve: 63, rpm: 400, pellets: 1,
    spread: 0.017, adsSpread: 0.0022, auto: false, action: 'slide', reload: 'mag', impulse: 17, power: 0.85, damage: 33,
    recoil: { pitch: 0.032, yaw: 0.01, kick: 0.045, rot: 0.16 }, sound: 'pistol45', shell: 'pistol',
    hip: [0.108, -0.086, -0.45], adsZ: -0.41, reloadTime: 1.45, flash: 0.85,
  },
  hipower: {
    name: 'High-Capacity 9mm', short: 'HI-CAP 9MM', cat: 'Pistols', build: () => buildBaked('hipower'), cap: 13, reserve: 91, rpm: 440, pellets: 1,
    spread: 0.017, adsSpread: 0.0024, auto: false, action: 'slide', reload: 'mag', impulse: 13, power: 0.7, damage: 26,
    recoil: { pitch: 0.022, yaw: 0.009, kick: 0.036, rot: 0.12 }, sound: 'pistol', shell: 'pistol',
    hip: [0.108, -0.086, -0.44], adsZ: -0.40, reloadTime: 1.45, flash: 0.75,
  },
  p38: {
    name: 'Wartime 9mm DA', short: 'WARTIME 9MM', cat: 'Pistols', build: () => buildBaked('p38'), cap: 8, reserve: 64, rpm: 400, pellets: 1,
    spread: 0.019, adsSpread: 0.003, auto: false, action: 'slide', reload: 'mag', impulse: 13, power: 0.7, damage: 25,
    recoil: { pitch: 0.024, yaw: 0.01, kick: 0.038, rot: 0.13 }, sound: 'pistol', shell: 'pistol',
    hip: [0.108, -0.086, -0.45], adsZ: -0.41, reloadTime: 1.5, flash: 0.8,
  },
  snub: {
    name: 'Snub-Nose .38 Special', short: 'SNUB .38', cat: 'Revolvers', build: () => buildBaked('snub'), cap: 5, reserve: 50, rpm: 300, pellets: 1,
    spread: 0.022, adsSpread: 0.005, auto: false, action: 'revDA', reload: 'swing', impulse: 14, power: 0.75, damage: 28,
    recoil: { pitch: 0.03, yaw: 0.012, kick: 0.04, rot: 0.15 }, sound: 'revolver', shell: 'magnum',
    hip: [0.108, -0.086, -0.43], adsZ: -0.39, reloadTime: 2.6, flash: 0.9,
  },
  magnum: {
    name: '.44 Magnum Revolver', short: '.44 MAGNUM', cat: 'Revolvers', build: () => buildBaked('magnum'), cap: 6, reserve: 48, rpm: 160, pellets: 1,
    spread: 0.016, adsSpread: 0.0015, auto: false, action: 'revDA', reload: 'swing', impulse: 34, power: 1.6, damage: 72,
    recoil: { pitch: 0.075, yaw: 0.02, kick: 0.07, rot: 0.34 }, sound: 'magnum', shell: 'magnum',
    hip: [0.108, -0.086, -0.47], adsZ: -0.43, reloadTime: 2.8, flash: 1.3,
  },
  frontier: {
    name: 'Frontier .45 Single-Action', short: 'FRONTIER .45', cat: 'Revolvers', build: () => buildBaked('frontier'), cap: 6, reserve: 48, rpm: 300, pellets: 1,
    spread: 0.018, adsSpread: 0.003, auto: false, action: 'revSA', reload: 'gate', impulse: 22, power: 1.0, damage: 40,
    recoil: { pitch: 0.05, yaw: 0.014, kick: 0.05, rot: 0.24 }, sound: 'pistol45', shell: 'magnum',
    hip: [0.108, -0.086, -0.46], adsZ: -0.42, pumpTime: 0.34, shellTime: 0.62, flash: 1.0,
  },
  singlesix: {
    name: 'Rimfire Single-Six', short: 'RIMFIRE .22', cat: 'Revolvers', build: () => buildBaked('singlesix'), cap: 6, reserve: 90, rpm: 300, pellets: 1,
    spread: 0.015, adsSpread: 0.0018, auto: false, action: 'revSA', reload: 'gate', impulse: 6, power: 0.4, damage: 14,
    recoil: { pitch: 0.01, yaw: 0.004, kick: 0.02, rot: 0.05 }, sound: 'rimfire', shell: 'pistol',
    hip: [0.108, -0.086, -0.46], adsZ: -0.42, pumpTime: 0.3, shellTime: 0.55, flash: 0.45,
  },
};
Object.assign(WEAPONS, {
  art_marker: artTool('marker', 'Brush Marker', 'BRUSH MARKER', [0.17, -0.17, -0.42]),
  art_spray: artTool('spray', 'Spray Can', 'SPRAY CAN', [0.17, -0.20, -0.44]),
  art_squeezer: artTool('squeezer', 'Squeezer', 'SQUEEZER', [0.17, -0.18, -0.42]),
});
export const WEAPON_ORDER = ['physgun', 'toolgun', 'carbine', 'ar_standard', 'ar_m4', 'ar_spr', 'ar_pdw', 'ar_sbr', 'ar_retro', 'ar_blk', 'ar_comp', 'ar_dmr', 'boltgun', 'ak47', 'akm', 'ak74', 'aks74u', 'ak74m', 'ak103', 'ak12', 'bullpup', 'pump', 'striker', 'p226', 'beretta', 'm1911', 'hipower', 'p38', 'snub', 'magnum', 'frontier', 'singlesix',
  'banshee', 'mpx', 'rugerpc', 'scorpion', 'vector', 'sub2000', 'apc9', 'saintvictor', 'akv', 'cx4', 'smg', 'sledge', 'crowbar', 'hammer', 'bat', 'pipeclub', 'axe', 'art_marker', 'art_spray', 'art_squeezer'];
export const WEAPON_CATS = ['Tools', 'Drawing', 'Melee', 'Rifles', 'AR-15 Family', 'Kalashnikov Rifles', 'Precision Rifles', 'Pistol Carbines', 'Shotguns', 'Pistols', 'Revolvers', 'Homemade'];

/** Build a weapon's model for thumbnails / previews (X forward). */
export function buildWeaponModel(id) {
  return WEAPONS[id].build().model;
}

/* ------------------------------------------------------------------------------------------ */
/* Shell casings & dropped magazines                                                           */
/* ------------------------------------------------------------------------------------------ */

function shellTemplate(type) {
  const M = gunMaterials();
  const g = new THREE.Group();
  if (type === 'rifle') {
    const pts = [[0, 0], [0.0048, 0], [0.0048, 0.0012], [0.004, 0.0016], [0.004, 0.0024], [0.0048, 0.0028], [0.0047, 0.034], [0.0032, 0.038], [0.0029, 0.0386], [0.0029, 0.045], [0.0, 0.045]];
    const geo = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1] - 0.0225)), 14);
    g.add(new THREE.Mesh(geo, M.brass));
  } else if (type === 'pistol') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0049, 0.019, 14), M.brass);
    g.add(m);
  } else if (type === 'magnum') {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0057, 0.0058, 0.03, 14), M.brass));
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.0066, 0.0066, 0.0014, 14), M.brass);
    rim.position.y = -0.0153;
    g.add(rim);
  } else if (type === 'round') {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0057, 0.0058, 0.03, 14), M.brass));
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.0066, 0.0066, 0.0014, 14), M.brass);
    rim.position.y = -0.0153;
    g.add(rim);
    const lead = new THREE.Mesh(new THREE.SphereGeometry(0.0054, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8f8c88', roughness: 0.5, metalness: 0.6 }));
    lead.scale.y = 1.5;
    lead.position.y = 0.015;
    g.add(lead);
  } else {
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.0103, 0.0103, 0.056, 16), M.hull);
    hull.position.y = 0.007;
    g.add(hull);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.0109, 0.0109, 0.014, 16), M.brass);
    base.position.y = -0.028;
    g.add(base);
  }
  return g;
}
const SHELL_SPEC = {
  rifle: { hh: 0.0225, r: 0.0048, density: 7000, rest: 0.35, metal: true },
  pistol: { hh: 0.0095, r: 0.0049, density: 7000, rest: 0.35, metal: true },
  magnum: { hh: 0.015, r: 0.0058, density: 7000, rest: 0.3, metal: true },
  shotshell: { hh: 0.035, r: 0.0106, density: 2000, rest: 0.2, metal: false },
};

class ShellSystem {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.templates = { rifle: shellTemplate('rifle'), pistol: shellTemplate('pistol'), magnum: shellTemplate('magnum'), shotshell: shellTemplate('shotshell') };
    this.max = game.isMobile ? 50 : 110;
    this.clinkBudget = 0;
  }
  _add(obj, body, col, floater, kind, metal) {
    this.list.push({ obj, body, col, floater, kind, metal, prev: new THREE.Vector3(), cd: 0, age: 0 });
    while (this.list.length > this.max) this._remove(this.list[0]);
  }
  _remove(s) {
    const g = this.game;
    g.scene.remove(s.obj);
    g.floaters.delete(s.floater);
    g.colliderInfo.delete(s.col.handle);
    g.world.removeRigidBody(s.body);
    const i = this.list.indexOf(s);
    if (i >= 0) this.list.splice(i, 1);
  }
  eject(type, pos, vel, axis) {
    const g = this.game;
    const { RAPIER, world } = g;
    const S = SHELL_SPEC[type];
    const obj = this.templates[type].clone();
    g.scene.add(obj);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinvel(vel.x, vel.y, vel.z)
      .setAngvel({ x: rand(-25, 25), y: rand(-10, 10), z: rand(-25, 25) })
      .setCcdEnabled(true).setLinearDamping(0.05).setAngularDamping(0.35));
    const col = world.createCollider(RAPIER.ColliderDesc.cylinder(S.hh, S.r).setDensity(S.density).setFriction(0.45).setRestitution(S.rest)
      .setCollisionGroups(igroups(GROUP.DEBRIS, GROUP.STATIC | GROUP.PROP | GROUP.RAGDOLL | GROUP.NPC | GROUP.DEBRIS)), body);
    g.colliderInfo.set(col.handle, { type: 'debris' });
    const floater = { body, half: S.r, buoy: S.metal ? 0.35 : 0.8, drag: 5, wasIn: false, splash: 0.25 };
    g.floaters.add(floater);
    this._add(obj, body, col, floater, type, S.metal);
  }
  dropMag(src, pos, quat, vel) {
    const g = this.game;
    const { RAPIER, world } = g;
    const obj = src.clone();
    obj.position.set(0, 0, 0);
    obj.quaternion.identity();
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const ctr = box.getCenter(new THREE.Vector3());
    const holder = new THREE.Group();
    obj.position.copy(ctr).negate();
    holder.add(obj);
    g.scene.add(holder);
    const p = ctr.clone().applyQuaternion(quat).add(pos);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }).setLinvel(vel.x, vel.y, vel.z)
      .setAngvel({ x: rand(-3, 3), y: rand(-3, 3), z: rand(-3, 3) }).setCcdEnabled(true));
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(Math.max(0.004, size.x / 2), Math.max(0.004, size.y / 2), Math.max(0.004, size.z / 2))
      .setDensity(1800).setFriction(0.6).setRestitution(0.2)
      .setCollisionGroups(igroups(GROUP.DEBRIS, GROUP.STATIC | GROUP.PROP | GROUP.RAGDOLL | GROUP.NPC | GROUP.DEBRIS)), body);
    g.colliderInfo.set(col.handle, { type: 'debris' });
    const floater = { body, half: Math.max(size.x, size.y, size.z) / 2, buoy: 0.5, drag: 4, wasIn: false, splash: 0.6 };
    g.floaters.add(floater);
    this._add(holder, body, col, floater, 'mag', true);
  }
  update(dt) {
    const g = this.game;
    this.clinkBudget = Math.min(10, this.clinkBudget + dt * 14);
    for (const s of this.list) {
      const t = s.body.translation(), r = s.body.rotation();
      s.obj.position.set(t.x, t.y, t.z);
      s.obj.quaternion.set(r.x, r.y, r.z, r.w);
      const v = s.body.linvel();
      const dv = Math.hypot(v.x - s.prev.x, v.y - s.prev.y, v.z - s.prev.z);
      s.cd -= dt;
      s.age += dt;
      if (dv > 0.65 && s.cd <= 0 && s.age > 0.05 && this.clinkBudget >= 1 && t.y > waterTop(t.x, t.z) - 0.05) {
        s.cd = 0.06;
        this.clinkBudget -= 1;
        g.audio.clink(t, Math.min(1, dv / 4), s.kind === 'shotshell' ? 'plastic' : s.kind === 'mag' ? 'mag' : 'brass');
      }
      s.prev.set(v.x, v.y, v.z);
    }
  }
  clear() { for (const s of [...this.list]) this._remove(s); }
}

/* ------------------------------------------------------------------------------------------ */
/* Procedural gun audio                                                                        */
/* ------------------------------------------------------------------------------------------ */

const SOUND = {
  rifle: { crack: 1.0, crackF: 3200, body: 0.85, bodyDur: 0.2, thump: 0.75, thF: [150, 48], thDur: 0.16, tail: 0.5 },
  smg: { crack: 0.65, crackF: 2500, body: 0.65, bodyDur: 0.13, thump: 0.55, thF: [170, 60], thDur: 0.11, tail: 0.35 },
  shotgun: { crack: 0.75, crackF: 2000, body: 1.0, bodyDur: 0.34, thump: 1.0, thF: [95, 34], thDur: 0.3, tail: 0.75 },
  shotgun2: { crack: 0.7, crackF: 1800, body: 1.0, bodyDur: 0.4, thump: 1.05, thF: [85, 30], thDur: 0.34, tail: 0.85 },
  pistol: { crack: 0.85, crackF: 2900, body: 0.72, bodyDur: 0.13, thump: 0.55, thF: [200, 70], thDur: 0.1, tail: 0.4, mech: 3200 },
  pistol45: { crack: 0.7, crackF: 2200, body: 0.85, bodyDur: 0.17, thump: 0.8, thF: [150, 52], thDur: 0.14, tail: 0.5, mech: 2800 },
  revolver: { crack: 0.9, crackF: 2600, body: 0.8, bodyDur: 0.16, thump: 0.7, thF: [170, 60], thDur: 0.12, tail: 0.5, mech: 0 },
  magnum: { crack: 1.0, crackF: 2400, body: 1.0, bodyDur: 0.28, thump: 1.1, thF: [120, 38], thDur: 0.22, tail: 0.85, mech: 0 },
  rifle762: { crack: 1.0, crackF: 2700, body: 1.0, bodyDur: 0.28, thump: 1.0, thF: [125, 40], thDur: 0.22, tail: 0.8, mech: 2200 },
  quiet: { crack: 0.16, crackF: 3600, body: 0.34, bodyDur: 0.09, thump: 0.5, thF: [120, 46], thDur: 0.08, tail: 0.10, mech: 3100 },
  rimfire: { crack: 0.45, crackF: 4200, body: 0.32, bodyDur: 0.06, thump: 0.22, thF: [260, 120], thDur: 0.05, tail: 0.18, mech: 0 },
};

function gunshotSound(game, kind, pos = null) {
  const A = game.audio;
  if (!A.ready) return;
  const ac = A.ctx;
  const P = SOUND[kind];
  const t = ac.currentTime + 0.001;
  const out = A.dest(pos, { reverb: 0.45, echo: 0.6 });
  const v = pos ? 1.2 : 0.9;
  // supersonic crack
  const n1 = A.noiseSource();
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass'; hp.frequency.value = P.crackF * rand(0.9, 1.1);
  const g1 = ac.createGain();
  g1.gain.setValueAtTime(P.crack * v, t);
  g1.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  n1.connect(hp); hp.connect(g1); g1.connect(out);
  n1.start(t, Math.random()); n1.stop(t + 0.08);
  // muzzle blast body
  const n2 = A.noiseSource();
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(4200, t);
  lp.frequency.exponentialRampToValueAtTime(260, t + P.bodyDur);
  const g2 = ac.createGain();
  g2.gain.setValueAtTime(P.body * v * 1.4, t);
  g2.gain.exponentialRampToValueAtTime(0.001, t + P.bodyDur * 1.6);
  const sh = ac.createWaveShaper();
  sh.curve = A.hardClip;
  n2.connect(lp); lp.connect(sh); sh.connect(g2); g2.connect(out);
  n2.start(t, Math.random()); n2.stop(t + P.bodyDur * 1.7);
  // low thump
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(P.thF[0], t);
  o.frequency.exponentialRampToValueAtTime(P.thF[1], t + P.thDur);
  const g3 = ac.createGain();
  g3.gain.setValueAtTime(P.thump * v * 1.6, t);
  g3.gain.exponentialRampToValueAtTime(0.001, t + P.thDur * 1.4);
  o.connect(g3); g3.connect(out);
  o.start(t); o.stop(t + P.thDur * 1.5);
  // distant rolling tail
  const n3 = A.noiseSource();
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.7;
  const g4 = ac.createGain();
  g4.gain.setValueAtTime(0.0001, t);
  g4.gain.exponentialRampToValueAtTime(P.tail * v * 0.5, t + 0.04);
  g4.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
  n3.connect(bp); bp.connect(g4); g4.connect(out);
  n3.start(t, Math.random()); n3.stop(t + 1.0);
  // mechanical action
  if (P.mech !== 0) mechClick(game, P.mech || 2600, 0.018, 0.12, 0.03);
}

function mechClick(game, freq = 2000, dur = 0.03, vol = 0.3, delay = 0, pos = null) {
  const A = game.audio;
  if (!A.ready) return;
  const ac = A.ctx;
  const t = ac.currentTime + delay;
  const out = A.dest(pos, { reverb: 0.06 });
  const n = A.noiseSource();
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 3;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  n.connect(bp); bp.connect(g); g.connect(out);
  n.start(t, Math.random()); n.stop(t + dur + 0.02);
  const o = ac.createOscillator();
  o.type = 'square';
  o.frequency.value = freq * 0.42;
  const og = ac.createGain();
  og.gain.setValueAtTime(vol * 0.18, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.7);
  o.connect(og); og.connect(out);
  o.start(t); o.stop(t + dur);
}
function slideSound(game, f0, f1, dur, vol = 0.25, delay = 0) {
  const A = game.audio;
  if (!A.ready) return;
  const ac = A.ctx;
  const t = ac.currentTime + delay;
  const out = A.dest(null, { reverb: 0.05 });
  const n = A.noiseSource();
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass'; bp.Q.value = 2.5;
  bp.frequency.setValueAtTime(f0, t);
  bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  n.connect(bp); bp.connect(g); g.connect(out);
  n.start(t, Math.random()); n.stop(t + dur + 0.02);
}

/* ------------------------------------------------------------------------------------------ */
/* Viewmodel arms                                                                              */
/* ------------------------------------------------------------------------------------------ */

function buildArmRig(look, side) {
  const skin = new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.75 });
  const handMat = look.glove ? new THREE.MeshStandardMaterial({ color: look.glove, roughness: 0.6 }) : skin;
  let sleeveMat = skin;
  if (look.sleeve) {
    sleeveMat = new THREE.MeshStandardMaterial({ color: look.sleeve, roughness: 0.82 });
    if (look.sleeveTex) {
      const c = makeCanvas(32, 128);
      const g = c.getContext('2d');
      const a = look.sleeveTex === 'turnout' ? '#d6ae3a' : look.sleeveTex === 'stripesInmate' ? '#1f2228' : '#2e3239';
      const b = look.sleeveTex === 'turnout' ? '#cfd6dc' : look.sleeveTex === 'stripesInmate' ? '#a3a9b2' : '#545a64';
      g.fillStyle = a; g.fillRect(0, 0, 32, 128);
      g.fillStyle = b;
      if (look.sleeveTex === 'turnout') { g.fillRect(0, 40, 32, 12); g.fillRect(0, 90, 32, 12); } else for (let i = 0; i < 8; i += 2) g.fillRect(0, i * 16, 32, 16);
      const t = canvasTexture(c, { nearest: true });
      t.repeat.set(1, 2);
      sleeveMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.82 });
    }
  }
  const upperMat = new THREE.MeshStandardMaterial({ color: look.shirt || look.skin, roughness: 0.82 });
  const rig = { side };
  const fore = new THREE.Group();
  const fg = roundedBox(0.084, 0.084, 0.36, 0.012).clone();
  fg.translate(0, 0, 0.18);
  fore.add(new THREE.Mesh(fg, sleeveMat));
  if (look.cuff) {
    const cg = roundedBox(0.09, 0.09, 0.025, 0.008).clone();
    cg.translate(0, 0, 0.03);
    fore.add(new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: look.cuff, roughness: 0.7 })));
  }
  const upper = new THREE.Group();
  const ug = roundedBox(0.1, 0.1, 0.34, 0.014).clone();
  ug.translate(0, 0, 0.17);
  upper.add(new THREE.Mesh(ug, upperMat));
  if (look.shortSleeve) {
    // bare upper arm with a short sleeve over the shoulder end and an open, slightly flared cuff
    const sm = new THREE.MeshStandardMaterial({ color: look.shortSleeve, roughness: 0.9 });
    const sg = roundedBox(0.128, 0.128, 0.16, 0.02).clone();
    sg.translate(0, 0, 0.28);
    upper.add(new THREE.Mesh(sg, sm));
    const cg = roundedBox(0.138, 0.138, 0.024, 0.008).clone();
    cg.translate(0, 0, 0.2);
    upper.add(new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: '#' + new THREE.Color(look.shortSleeve).multiplyScalar(1.7).getHexString(), roughness: 0.9 })));
  }
  const hand = new THREE.Group();
  hand.add(new THREE.Mesh(roundedBox(0.078, 0.07, 0.1, 0.012), handMat));
  const th = new THREE.Mesh(roundedBox(0.026, 0.026, 0.055, 0.006), handMat);
  th.position.set(side === 'R' ? -0.042 : 0.042, 0.02, -0.02);
  th.rotation.y = side === 'R' ? 0.4 : -0.4;
  hand.add(th);
  const fingers = new THREE.Mesh(roundedBox(0.074, 0.03, 0.05, 0.008), handMat);
  fingers.position.set(0, -0.035, -0.035);
  hand.add(fingers);
  rig.fore = fore; rig.upper = upper; rig.hand = hand;
  rig.shellInHand = shellTemplate('shotshell');
  rig.shellInHand.rotation.z = Math.PI / 2;
  rig.shellInHand.position.set(0, -0.03, -0.04);
  rig.shellInHand.visible = false;
  hand.add(rig.shellInHand);
  rig.roundInHand = shellTemplate('round');
  rig.roundInHand.rotation.z = Math.PI / 2;
  rig.roundInHand.position.set(0, -0.03, -0.045);
  rig.roundInHand.visible = false;
  hand.add(rig.roundInHand);
  // revolver speed loader: six rounds held in a knurled ring
  const sl = new THREE.Group();
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 14), new THREE.MeshStandardMaterial({ color: '#1a1a1c', roughness: 0.5, metalness: 0.5 }));
  knob.position.y = -0.02;
  sl.add(knob);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.008, 18), knob.material);
  ring.position.y = -0.01;
  sl.add(ring);
  for (let i = 0; i < 6; i++) {
    const r = shellTemplate('round');
    const a = i / 6 * Math.PI * 2;
    r.position.set(Math.cos(a) * 0.0115, 0.008, Math.sin(a) * 0.0115);
    sl.add(r);
  }
  sl.rotation.x = Math.PI / 2;
  sl.position.set(0, -0.02, -0.06);
  sl.visible = false;
  hand.add(sl);
  rig.speedloader = sl;
  return rig;
}

/* ------------------------------------------------------------------------------------------ */
/* Weapon system                                                                               */
/* ------------------------------------------------------------------------------------------ */

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _u = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m4 = new THREE.Matrix4();

class Spring {
  constructor(k, d) { this.k = k; this.d = d; this.x = 0; this.v = 0; }
  step(dt) { this.v += (-this.k * this.x - this.d * this.v) * dt; this.x += this.v * dt; return this.x; }
}

export class WeaponSystem {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.environment = game.envMap;
    this.camera = new THREE.PerspectiveCamera(56, 1, 0.008, 10);
    this.scene.add(new THREE.HemisphereLight('#dfe9ff', '#6b4a33', 1.1));
    const key = new THREE.DirectionalLight('#fff2dd', 2.4);
    key.position.set(-0.6, 1.2, 0.6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#b8d4ff', 0.9);
    rim.position.set(0.8, 0.3, -1);
    this.scene.add(rim);
    this.flashLightVM = new THREE.PointLight('#ffb45a', 0, 1.6, 2);
    this.scene.add(this.flashLightVM);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.gunRoot = new THREE.Group();
    this.root.add(this.gunRoot);
    this.models = {};
    this.ammo = {};
    for (const id of WEAPON_ORDER) this.ammo[id] = { mag: WEAPONS[id].cap, reserve: WEAPONS[id].reserve };
    this.unlocked = Object.fromEntries(WEAPON_ORDER.map((id) => [id, !WEAPONS[id].needsAssembly]));
    this.cylAngle = 0; this.cylTarget = 0; this.cocked = true; this.slideLocked = false; this.hammerT = 0;
    this.shells = new ShellSystem(game);
    this.cur = null;
    this.state = 'idle';
    this.stateT = 0;
    this.cooldown = 0;
    this.semi = false;
    this.adsT = 0;
    this.sprintT = 0;
    this.bob = 0;
    this.boltKick = 0;
    this.pumpQueued = -1;
    this.stopReload = false;
    this.needPump = false;
    this.heat = 0;
    this.flashT = 0;
    this.swayX = 0; this.swayY = 0;
    this.kickZ = new Spring(260, 22);
    this.kickRot = new Spring(220, 18);
    this.kickRoll = new Spring(180, 14);
    this.land = new Spring(120, 12);
    this.lh = new THREE.Vector3();
    this.rh = new THREE.Vector3();
    this.magDropped = false;
    this.shellShown = false;
    // muzzle flash
    const fc = makeCanvas(128);
    const fg = fc.getContext('2d');
    const gr = fg.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.2, 'rgba(255,220,120,0.95)');
    gr.addColorStop(0.5, 'rgba(255,140,40,0.5)'); gr.addColorStop(1, 'rgba(255,90,10,0)');
    fg.fillStyle = gr; fg.fillRect(0, 0, 128, 128);
    fg.fillStyle = 'rgba(255,230,160,0.9)';
    for (let i = 0; i < 7; i++) {
      fg.save(); fg.translate(64, 64); fg.rotate(i / 7 * Math.PI * 2 + rand(-0.2, 0.2));
      fg.beginPath(); fg.moveTo(0, -4); fg.lineTo(rand(48, 62), 0); fg.lineTo(0, 4); fg.fill(); fg.restore();
    }
    const flashMat = new THREE.MeshBasicMaterial({ map: canvasTexture(fc, { repeat: false }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.flash = new THREE.Group();
    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.14), flashMat);
    f1.rotation.y = Math.PI / 2;
    this.flash.add(f1);
    for (let i = 0; i < 2; i++) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.09), flashMat);
      f.position.x = 0.09;
      f.rotation.x = i * Math.PI / 2;
      this.flash.add(f);
    }
    this.flash.visible = false;
    this.flash.renderOrder = 30;
    this.setPlayerModel(game.settings.playerModel);
    this.raycastRay = new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    this.rayGroups = igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP);
  }

  setPlayerModel(id) {
    const look = getArchetypeLook(id);
    look.shirt = look.sleeve || null;
    if (this.arms) for (const r of this.arms) { this.scene.remove(r.fore, r.upper, r.hand); }
    this.arms = [buildArmRig(look, 'R'), buildArmRig(look, 'L')];
    for (const r of this.arms) this.scene.add(r.fore, r.upper, r.hand);
  }

  getModel(id) {
    if (!this.models[id]) {
      const built = WEAPONS[id].build();
      const holder = new THREE.Group();
      built.model.rotation.y = Math.PI / 2;
      holder.add(built.model);
      const s = built.A.sight.position.clone();
      built.sightLocal = new THREE.Vector3(s.z, s.y, -s.x);
      built.holder = holder;
      this.models[id] = built;
      if (built.tool && this.game.tools) this.game.tools.attachViewmodel(built.tool, built);
    }
    return this.models[id];
  }

  equip(id) {
    if (this.game.hands) this.game.hands.bare = false;
    this.isp = null;
    if (!WEAPONS[id] || (WEAPONS[id].needsAssembly && !this.unlocked[id])) return false;
    if (this.cur === id && this.state !== 'equip') return true;
    if (this.cur) {
      const old = this.models[this.cur];
      this.gunRoot.remove(old.holder);
      this.resetParts(old);
    }
    this.cur = id;
    this.reloadQueued = false;
    this.def = WEAPONS[id];
    this.gm = this.getModel(id);
    this.gunRoot.add(this.gm.holder);
    this.gm.A.muzzle.add(this.flash);
    const am = this.ammo[id];
    this.slideLocked = this.def.action === 'slide' && am.mag === 0;
    this.cocked = this.def.action !== 'revSA' || am.mag > 0;
    this.cylAngle = this.cylTarget = 0;
    this.setState('equip', 0.45);
    this.semi = false;
    if (this.game.audio.sfx('select')) { /* the recorded click covers every weapon and tool */ } else if (this.def.art) { mechClick(this.game, 2600, 0.03, 0.12); } else if (this.def.tool) {
      const au = this.game.audio;
      if (au.ready) { au.tone(null, 'sine', 300, 900, 0.08, 0.18, 0, 0.05); au.tone(null, 'triangle', 1200, 1600, 0.04, 0.12, 0.08, 0); }
    } else {
      mechClick(this.game, 1400, 0.05, 0.25);
      slideSound(this.game, 900, 2400, 0.18, 0.12, 0.05);
    }
    if (this.game.tools) this.game.tools.updateHud();
    if (this.game.art) { this.game.art.equipped(this.def, this.gm); if (this.def.art) this.game.art.info(); }
    this.game.ui.weaponChanged(this);
    return true;
  }

  resetParts(gm) {
    if (gm.parts.mag && gm.magHome) { gm.parts.mag.position.copy(gm.magHome); gm.parts.mag.rotation.z = 0; gm.parts.mag.visible = true; }
    if (gm.parts.pump) gm.parts.pump.position.x = 0;
    if (gm.parts.slide) gm.parts.slide.position.x = 0;
    if (gm.parts.crane) gm.parts.crane.rotation.x = 0;
    if (gm.parts.gate) gm.parts.gate.rotation.x = 0;
  }

  setState(s, dur) {
    this.state = s;
    this.stateT = 0;
    this.stateDur = dur;
  }

  reload() {
    const d = this.def;
    if (!d) return;
    // R pressed mid pump-cycle / draw: remember it and start as soon as the action is free
    if (this.state === 'pump' || this.state === 'equip' || this.pumpQueued >= 0) { this.reloadQueued = true; return; }
    if (this.state !== 'idle') return;
    this.reloadQueued = false;
    const a = this.ammo[this.cur];
    if (a.mag >= d.cap || a.reserve <= 0) return;
    if (d.reload === 'swing') {
      this.setState('reloadSwing', d.reloadTime);
      this.reloadSfx = {};
    } else if (d.reload === 'mag') {
      this.emptyReload = a.mag === 0;
      this.setState('reloadMag', d.reloadTime + (this.emptyReload ? 0.45 : 0));
      this.magDropped = false;
      this.reloadSfx = {};
    } else {
      this.needPump = d.action === 'revSA' ? !this.cocked : a.mag === 0;
      this.stopReload = false;
      this.setState('reloadStart', d.action === 'revSA' ? 0.4 : 0.32);
    }
  }

  /** Map a viewmodel-space point to the world so world FX line up with the rendered viewmodel. */
  vmToWorld(p, out) {
    if (this.vr) return out.copy(p); /* in VR the gun is in the world already */
    const cam = this.game.camera;
    const d = Math.max(0.05, -p.z);
    const tv = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const tw = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    const k = tv > 1e-4 ? tw / tv : 1;
    out.set(p.x * k, p.y * k, -d);
    return out.applyMatrix4(cam.matrixWorld);
  }
  anchorVM(obj, out) { return obj.getWorldPosition(out); }

  fire() {
    const g = this.game;
    const d = this.def;
    const a = this.ammo[this.cur];
    if (a.mag <= 0) {
      mechClick(g, 3200, 0.03, 0.35);
      this.cooldown = 0.25;
      if (a.reserve > 0) this.reload();
      return;
    }
    a.mag--;
    this.cooldown = 60 / d.rpm;
    this.heat = Math.min(3, this.heat + (d.pellets > 1 ? 1.2 : 0.35));
    const cam = g.camera;
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const right = _u.set(1, 0, 0).applyQuaternion(cam.quaternion).clone();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const moving = Math.min(1, g.player.speed / 5);
    const spread = THREE.MathUtils.lerp(d.spread, d.adsSpread, this.vr ? this.vr.steady() : this.adsT) * (1 + moving * 0.8) + (d.pellets === 1 ? this.heat * 0.002 : 0);
    const hits = [];
    const C = MAP.canal;
    for (let p = 0; p < d.pellets; p++) {
      const r = spread * Math.sqrt(Math.random());
      const th = Math.random() * Math.PI * 2;
      const dir = fwd.clone().addScaledVector(right, Math.cos(th) * r).addScaledVector(up, Math.sin(th) * r).normalize();
      const ray = this.raycastRay;
      ray.origin.x = origin.x; ray.origin.y = origin.y; ray.origin.z = origin.z;
      ray.dir.x = dir.x; ray.dir.y = dir.y; ray.dir.z = dir.z;
      // Through whatever is light or soft (the back of a chair, a box, a screen) a bullet goes on, weaker, into what is behind it.
      const skip = new Set(), E = muzzleEnergy(d), past = (c) => { const q = g.colliderInfo.get(c.handle); return !(q && q.prop && skip.has(q.prop)); }, cast = () => g.world.castRayAndGetNormal(ray, 400, true, undefined, this.rayGroups, g.player.collider, undefined, skip.size ? past : undefined), len = () => (hit ? hit.timeOfImpact ?? hit.toi : 400);
      let hit = cast(), weak = 1;
      for (let n = 0; ; n++) {
        if (g.map.folk && g.map.folk.pierce) hit = g.map.folk.pierce(origin, dir, hit, cast); // a pane of glass does not stop it
        if (g.stock && g.stock.ray(origin, dir, len())) hit = cast();
        let who = g.crowd && g.crowd.on ? g.crowd.shot(origin, dir, len()) : null; if (who) { hit = cast(); hit = this.onto(who, hit, origin, dir); }
        who = g.map.folk ? g.map.folk.shot(origin, dir, len()) : null; if (who) { hit = cast(); hit = this.onto(who, hit, origin, dir); }
        const info = hit && n < 2 && g.colliderInfo.get(hit.collider.handle), k = info && info.prop ? this.passes(info.prop, E) : 0; if (!k) break;
        const t = len(); hits.push({ dir, point: origin.clone().addScaledVector(dir, t), water: false, collider: hit.collider, normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z), toi: t, weak, thru: true }); weak *= k; skip.add(info.prop); hit = cast();
      }
      let toi = hit ? (hit.timeOfImpact ?? hit.toi) : 400;
      { // people inside a train or an aircraft: a window does not stop the bullet, and whoever is only drawn there gets a body
        const F = g.map.folk, info = hit && g.colliderInfo.get(hit.collider.handle), from = (t, l) => { const at = origin.clone().addScaledVector(dir, t); ray.origin.x = at.x; ray.origin.y = at.y; ray.origin.z = at.z; const q = g.world.castRayAndGetNormal(ray, l, true, undefined, igroups(GROUP.PLAYER, GROUP.NPC | GROUP.RAGDOLL), g.player.collider); if (q) { hit = q; toi = t + (q.timeOfImpact ?? q.toi); } return !!q; };
        let wall = !hit || !!(info && info.train); if (F && info && info.train) { const t = F.glass(origin, dir, toi); if (t && from(t, 3.4)) wall = false; } const on = (F && F.rider(origin, dir, toi, wall)) || (g.cabin && g.cabin.shot(origin, dir, toi)) || 0; if (on) from(on, 1.6);
      }
      let water = false;
      if (dir.y < -1e-3) for (const q of [C, ...MAP.pools]) {
        if (origin.y <= q.surface) continue;
        const tw = (q.surface - origin.y) / dir.y;
        if (tw < toi) {
          const wx = origin.x + dir.x * tw, wz = origin.z + dir.z * tw;
          if (poolAt(wx, wz) === q) { toi = tw; water = true; }
        }
      }
      const point = origin.clone().addScaledVector(dir, toi);
      hits.push({ dir, point, water, collider: !water && hit ? hit.collider : null, normal: hit && !water ? new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z) : new THREE.Vector3(0, 1, 0), toi, weak });
    }
    // muzzle position in world for FX
    const muzzleVM = this.gm.A.muzzle.getWorldPosition(new THREE.Vector3());
    const muzzleW = this.vmToWorld(muzzleVM, new THREE.Vector3());
    let tracerDone = false;
    for (const h of hits) {
      if (g.flora && h.dir && h.point) g.flora.shot(muzzleW, h.point);
      if (g.sheets && g.sheets.list.length && h.dir) { const o = g.camera.getWorldPosition(new THREE.Vector3()), sh = g.sheets.pick(o, h.dir, h.point ? h.point.distanceTo(o) + 0.02 : 60); if (sh) sh.sheet.strike(sh.node, h.dir, d.pellets > 1 ? 0.012 : 0.017, 2.2); }
      this.processHit(h);
      if (!h.thru && (!tracerDone || d.pellets > 1)) {
        if (Math.random() < (d.pellets > 1 ? 0.35 : 0.75)) this.tracer(muzzleW, h.point);
        tracerDone = true;
      }
    }
    // recoil
    const R = d.recoil;
    const adsK = 1 - this.adsT * 0.35;
    g.player.addRecoil(R.pitch * rand(0.85, 1.15) * adsK, R.yaw * rand(-1, 1) * adsK);
    this.kickZ.v += R.kick * 30 * rand(0.85, 1.15);
    this.kickRot.v += R.rot * 30 * rand(0.8, 1.2);
    this.kickRoll.v += R.rot * 8 * rand(-1, 1);
    this.boltKick = 1;
    // flash, light, smoke, sparks
    this.flashT = 0.045;
    this.flash.visible = true;
    this.flash.rotation.x = Math.random() * Math.PI;
    const fs = d.pellets > 1 ? rand(1.1, 1.5) : rand(0.7, 1.0);
    this.flash.scale.setScalar(fs * (this.adsT > 0.5 ? 0.7 : 1) * (d.flash || 1));
    this.flashLightVM.intensity = 3.5;
    g.muzzleLight.position.copy(muzzleW);
    g.muzzleLight.intensity = d.quiet ? 5 : d.pellets > 1 ? 70 : 40;
    g.net.shot(this.cur, muzzleW, hits.filter((h) => !h.thru)); this.muzzleSmoke(muzzleW, fwd, d.pellets > 1 ? 2 : 1);
    if (!d.quiet) this.muzzleSparks(muzzleW, fwd, d.pellets > 1 ? 14 : 6);
    gunshotSound(g, d.sound);
    // casings (revolvers keep their empties in the cylinder until reloaded)
    if (this.gm.revolver) {
      a.spent = (a.spent || 0) + 1;
      if (d.action === 'revDA') this.cylTarget += Math.PI * 2 / this.gm.shots;
      this.hammerT = 1;
      if (d.action === 'revSA') { this.cocked = false; if (a.mag > 0) this.pumpQueued = 0.12; }
    } else if (d.action !== 'pump') this.ejectCasing();
    if (d.action === 'slide' && a.mag === 0) this.slideLocked = true;
    if (d.action === 'pump' && a.mag > 0) this.pumpQueued = 0.14;
    g.characters.onGunfire(g.player.position, !!d.quiet);
  }

  /** A fresh world-space model of a weapon, for NPCs to carry. */
  /** A handed-over weapon keeps its own sound and punch in somebody else's hands. */
  npcGunStats(id, base) {
    const d = WEAPONS[id], v = 60 / (d.rpm || 400);
    return { ...base, model: id, sound: d.sound || base.sound, npcDamage: d.damage || base.npcDamage, pellets: d.pellets || 1, joules: muzzleEnergy(d), rof: Math.max(0.07, v), burst: d.auto ? base.burst : [1, 2] };
  }

  buildNPCGun(id) {
    return WEAPONS[id].build();
  }

  /** Report, flash, smoke and sparks of a shot fired by an NPC. */
  npcShotFX(kind, pos, dir) {
    const g = this.game;
    gunshotSound(g, kind, pos);
    const big = kind === 'shotgun' || kind === 'shotgun2';
    g.muzzleLight.position.copy(pos);
    g.muzzleLight.intensity = Math.max(g.muzzleLight.intensity, big ? 60 : 35);
    this.muzzleSmoke(pos, dir, big ? 1.6 : 0.8);
    this.muzzleSparks(pos, dir, big ? 12 : 6);
  }

  ejectCasing() {
    const g = this.game;
    const d = this.def;
    const cam = g.camera;
    const vmp = this.gm.A.eject.getWorldPosition(new THREE.Vector3());
    const wp = this.vmToWorld(vmp, new THREE.Vector3());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const pv = g.player.velocity;
    const vel = new THREE.Vector3(pv.x, pv.y * 0.5, pv.z);
    if (this.cur === 'bullpup') {
      vel.addScaledVector(up, -rand(1.2, 2)).addScaledVector(right, rand(-0.3, 0.3)).addScaledVector(fwd, rand(-0.4, 0.1));
    } else {
      vel.addScaledVector(right, rand(2.4, 3.6)).addScaledVector(up, rand(1.2, 2.4)).addScaledVector(fwd, rand(-0.8, 0.2));
    }
    this.shells.eject(d.shell, wp, vel, fwd.clone().addScaledVector(right, rand(-0.2, 0.2)).normalize());
  }

  /** How much of its strength a bullet of E joules keeps behind this thing: 0 when it does not come out again. */
  passes(p, E) {
    const b = p.body, z = p.size; if (!z || !b || !b.isValid() || !b.isDynamic() || p.sheet || (p.meta && p.meta.explosive)) return 0; const m = b.mass(), thick = Math.min(z.x, z.z, z.y * 1.5), area = m / Math.max(1e-4, z.x * z.y * z.z) * Math.max(0.01, thick) * (p.surface === 'metal' ? 2.2 : 1), lim = 60 + 8 * Math.sqrt(E); return area > lim ? 0 : 1 - 0.65 * area / lim;
  }
  /** Somebody who has just been given a body where the bullet goes: it must meet that body, not the gap between two limbs. */
  onto(n, hit, o, d) {
    const g = this.game, info = hit && g.colliderInfo.get(hit.collider.handle); if (info && info.npc === n) return hit; const L = n.ragdoll ? Object.values(n.ragdoll.parts).map((q) => q.body.isValid() && q.body.numColliders() && q.body.collider(0)) : (n.hitboxes || []).filter((q) => !q.off).map((q) => q.col); let b = null, bd = 0.42, bt = 0;
    for (const c of L) { if (!c) continue; const t = c.translation(), x = t.x - o.x, y = t.y - o.y, z = t.z - o.z, k = x * d.x + y * d.y + z * d.z, e = Math.hypot(x - d.x * k, y - d.y * k, z - d.z * k); if (k > 0.05 && e < bd) { bd = e; b = c; bt = k; } }
    return b ? { collider: b, timeOfImpact: Math.max(0.05, bt - 0.09), normal: { x: -d.x, y: -d.y, z: -d.z } } : hit;
  }
  processHit(h) {
    const g = this.game;
    const d = this.def;
    if (h.water) {
      g.map.splash(h.point.x, h.point.z, d.pellets > 1 ? 0.25 : 0.4, { silent: d.pellets > 1 && Math.random() < 0.7 });
      return;
    }
    if (!h.collider) return;
    const info = g.colliderInfo.get(h.collider.handle);
    if (!info) return;
    if (info.type === 'npc' || info.type === 'ragdoll') {
      // pellets lose energy over distance; single projectiles keep full damage at these ranges
      const fall = d.pellets > 1 ? clamp(1.35 - (h.toi || 0) / 14, 0.3, 1) : clamp(1.15 - (h.toi || 0) / 220, 0.7, 1);
      g.characters.onBulletHit(info, { point: h.point, dir: h.dir, normal: h.normal, impulse: d.impulse * (h.weak ?? 1), power: d.power * (h.weak ?? 1), damage: d.damage * fall * (h.weak ?? 1), silentVoice: d.pellets > 1, pellets: d.pellets || 1, reach: h.toi || 0 });
      return;
    }
    if (info.type === 'prop') {
      const b = info.prop.body;
      b.applyImpulseAtPoint({ x: h.dir.x * d.impulse * 1.6, y: h.dir.y * d.impulse * 1.6, z: h.dir.z * d.impulse * 1.6 }, { x: h.point.x, y: h.point.y, z: h.point.z }, true);
      const D = g.destruction, done = D && D.on && !info.prop.meta?.explosive && D.hit(info.prop, { point: h.point, dir: h.dir, joules: muzzleEnergy(d) * (h.weak ?? 1) * (d.pellets > 1 ? clamp(1.25 - (h.toi || 0) / 30, 0.35, 1) : 1), pellet: d.pellets > 1 });
      if (!done || Math.random() < 0.5) this.impactFX(h.point, h.normal, h.dir, info.prop.surface || 'wood');
      if (g.tools) g.tools.damageProp(info.prop, d.damage, h.point);
      if (g.friends) g.friends.playerHit(info.prop);
      return;
    }
    if (info.type === 'static' && info.tree) { this.impactFX(h.point, h.normal, h.dir, info.surface); g.flora.struck(info.tree, h.point, h.dir, muzzleEnergy(d), 'bullet'); return; }
    if (info.run !== undefined && g.map.folk && g.map.folk.window && g.map.folk.window(info, h.point, h.dir)) { this.impactFX(h.point, h.normal, h.dir, 'glass'); return; }
    if (info.type === 'static') {
      this.bulletHole(h.point, h.normal, info.surface);
      this.impactFX(h.point, h.normal, h.dir, info.surface);
    }
  }

  bulletHole(point, normal, surface) {
    const decals = this.game.decals, sn = this.game.snow; if (sn && sn.on && normal.y > 0.6 && sn.bullet(point.x, point.y, point.z)) return;
    const s = decals.surfaceAt(point, normal);
    if (!s) return;
    const [u, v] = decals.uvOf(s, point);
    const light = surface === 'plaster' ? 'rgba(255,255,255,0.75)' : 'rgba(255,214,170,0.6)';
    const big = (this.def?.pellets ?? 1) > 1 ? 0.75 : 1;
    decals.paint(s, u, v, 0.06, (g, x, y, ppm) => {
      const R = 0.0105 * ppm * big;
      const sc = g.createRadialGradient(x, y, 0, x, y, R * 4.2);
      sc.addColorStop(0, 'rgba(25,18,12,0.6)');
      sc.addColorStop(0.35, 'rgba(45,32,22,0.28)');
      sc.addColorStop(1, 'rgba(45,32,22,0)');
      g.fillStyle = sc;
      g.beginPath(); g.arc(x, y, R * 4.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = light;
      for (let i = 0; i < 6; i++) {
        const a = rand(0, Math.PI * 2), r = R * rand(1.2, 2.4);
        g.beginPath(); g.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, R * rand(0.3, 0.8), R * rand(0.2, 0.5), a, 0, Math.PI * 2); g.fill();
      }
      g.strokeStyle = 'rgba(20,14,10,0.55)';
      g.lineWidth = Math.max(0.6, R * 0.18);
      for (let i = 0; i < 4; i++) {
        const a = rand(0, Math.PI * 2);
        g.beginPath(); g.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R);
        g.lineTo(x + Math.cos(a + rand(-0.3, 0.3)) * R * rand(2, 3.4), y + Math.sin(a + rand(-0.3, 0.3)) * R * rand(2, 3.4));
        g.stroke();
      }
      g.fillStyle = 'rgba(14,10,8,0.97)';
      g.beginPath(); g.ellipse(x, y, R, R * rand(0.8, 1), rand(0, 3), 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(0,0,0,1)';
      g.beginPath(); g.arc(x, y, R * 0.55, 0, Math.PI * 2); g.fill();
    });
  }

  impactFX(point, normal, dir, surface) {
    const g = this.game;
    const fx = g.fx;
    const col = surface === 'plaster' ? [0.92, 0.93, 0.95] : surface === 'wood' ? [0.55, 0.38, 0.22] : surface === 'metal' ? [0.6, 0.62, 0.66] : surface === 'rubber' ? [0.22, 0.22, 0.24] : [0.88, 0.55, 0.3];
    const refl = dir.clone().reflect(normal);
    const shot = (this.def?.pellets ?? 1) > 1;
    const n = shot ? 3 : 7;
    for (let i = 0; i < n; i++) {
      _v.copy(normal).multiplyScalar(rand(0.6, 2.2)).addScaledVector(refl, rand(0, 0.8));
      _v.x += rand(-0.5, 0.5); _v.y += rand(-0.2, 0.6); _v.z += rand(-0.5, 0.5);
      fx.dust.spawn({
        x: point.x + normal.x * 0.02, y: point.y + normal.y * 0.02, z: point.z + normal.z * 0.02, vx: _v.x, vy: _v.y, vz: _v.z,
        life: rand(0.6, 1.6), s0: rand(0.02, 0.05), s1: rand(0.18, 0.42), a0: 0.5, a1: 0, drag: 3.2, grav: -0.15, color: col, rotV: rand(-1, 1),
      });
    }
    const chips = shot ? 2 : 6;
    for (let i = 0; i < chips; i++) {
      _v.copy(normal).multiplyScalar(rand(1.5, 4.5)).addScaledVector(refl, rand(0.5, 3));
      _v.x += rand(-1, 1); _v.z += rand(-1, 1);
      fx.debris.spawn({ x: point.x, y: point.y, z: point.z, vx: _v.x, vy: _v.y, vz: _v.z, life: rand(0.4, 0.9), color: col.map((c) => c * 0.8), stretch: 0.012, maxLen: 0.05, grav: 9.8, drag: 0.4, bounce: true });
    }
    const sparkChance = surface === 'metal' ? 1 : surface === 'rubber' ? 0 : 0.35;
    if (Math.random() < sparkChance) {
      const k = surface === 'metal' ? 12 : 5;
      for (let i = 0; i < k; i++) {
        _v.copy(refl).multiplyScalar(rand(3, 9)).addScaledVector(normal, rand(0.5, 3));
        _v.x += rand(-2, 2); _v.y += rand(-1, 2); _v.z += rand(-2, 2);
        fx.sparks.spawn({ x: point.x, y: point.y, z: point.z, vx: _v.x, vy: _v.y, vz: _v.z, life: rand(0.15, 0.5), color: [1.0, rand(0.55, 0.8), 0.25], stretch: 0.025, maxLen: 0.25, grav: 9.8, drag: 1.2, bounce: true });
      }
    }
    g.audio.impact(point, surface, shot ? 0.45 : 1);
  }

  tracer(from, to) {
    const fx = this.game.fx;
    _v.copy(to).sub(from);
    const dist = _v.length();
    if (dist < 2) return;
    _v.divideScalar(dist);
    const speed = 380;
    fx.tracers.spawn({
      x: from.x + _v.x * 0.5, y: from.y + _v.y * 0.5, z: from.z + _v.z * 0.5, vx: _v.x * speed, vy: _v.y * speed, vz: _v.z * speed,
      life: (dist - 0.5) / speed, color: [1.0, 0.82, 0.5], stretch: 0.012, maxLen: 4, grav: 0, drag: 0, alpha: 0.9,
    });
  }

  muzzleSmoke(p, fwd, k) {
    const fx = this.game.fx;
    const n = Math.round(4 * k);
    for (let i = 0; i < n; i++) {
      fx.smoke.spawn({
        x: p.x + fwd.x * rand(0, 0.2), y: p.y + fwd.y * rand(0, 0.2), z: p.z + fwd.z * rand(0, 0.2),
        vx: fwd.x * rand(0.6, 2.6) + rand(-0.15, 0.15), vy: fwd.y * rand(0.6, 2.6) + rand(0.05, 0.3), vz: fwd.z * rand(0.6, 2.6) + rand(-0.15, 0.15),
        life: rand(0.9, 1.9), s0: rand(0.04, 0.09), s1: rand(0.30, 0.62) * k, a0: rand(0.09, 0.17), a1: 0, drag: 2.4, grav: -0.25,
        color: [0.78, 0.78, 0.8], rotV: rand(-0.6, 0.6),
      });
    }
  }
  muzzleSparks(p, fwd, n) {
    const fx = this.game.fx;
    for (let i = 0; i < n; i++) {
      _v.copy(fwd).multiplyScalar(rand(8, 26));
      _v.x += rand(-3, 3); _v.y += rand(-2, 3); _v.z += rand(-3, 3);
      fx.sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: _v.x, vy: _v.y, vz: _v.z, life: rand(0.06, 0.25), color: [1.0, rand(0.6, 0.85), 0.3], stretch: 0.02, maxLen: 0.35, grav: 6, drag: 2.5 });
    }
  }

  /* --------------------------------- per-frame viewmodel ----------------------------------- */
  update(dt, input) {
    const g = this.game;
    if (!this.cur) return;
    const d = this.def;
    const a = this.ammo[this.cur];
    const gm = this.gm;
    this.stateT += dt;
    this.cooldown -= dt;
    this.heat = Math.max(0, this.heat - dt * 1.5);
    const busy = this.state !== 'idle';
    const isTool = !!d.tool;
    const wantAds = !isTool && !d.melee && !d.art && input.ads && !input.menu && this.state !== 'reloadMag' && this.state !== 'equip';
    this.adsT = clamp(this.adsT + (wantAds ? dt * 7 : -dt * 6), 0, 1);
    const sprinting = input.sprint && input.speed > 4 && !wantAds;
    this.sprintT = clamp(this.sprintT + (sprinting && !input.fire ? dt * 5 : -dt * 7), 0, 1);
    if (!this.vr) this.inspect(input, wantAds || sprinting || d.art, dt); else { this.isp = null; this.ispK = 0; } input.modeToggle = this.isp ? false : input.modeToggle;
    if (input.modeToggle && d.modes && !isTool) {
      this.semi = !this.semi;
      mechClick(g, 2200, 0.03, 0.3);
      g.ui.weaponChanged(this);
    }
    // firing logic
    if (this.pumpQueued >= 0) {
      this.pumpQueued -= dt;
      if (this.pumpQueued < 0 && this.state === 'idle') this.setState(d.action === 'revSA' ? 'cock' : 'pump', d.pumpTime);
    }
    if (!input.menu && d.melee) {
      if (input.swipe) { if (!busy && this.cooldown <= 0) { this.swing(false, input.swipe); input.swipe = null; } else if ((input.swipe.t += dt) > 0.35) input.swipe = null; }
      else if ((input.fire || input.adsPressed || (input.ads && d.alt)) && !busy && this.cooldown <= 0) this.swing(!input.fire && !!d.alt);
    } else if (!input.menu && !isTool && !d.art) {
      if (this.state === 'reloadShell' && input.firePressed && a.mag > 0) this.stopReload = true;
      const auto = d.auto && !this.semi;
      const trigger = auto ? input.fire : input.firePressed;
      const needCock = d.action === 'revSA' && !this.cocked;
      if (trigger && !busy && needCock && a.mag > 0 && this.pumpQueued < 0) this.setState('cock', d.pumpTime);
      else if (trigger && !busy && !needCock && this.cooldown <= 0 && this.pumpQueued < 0 && this.sprintT < 0.5) this.fire();
      if (input.reload || (this.reloadQueued && this.state === 'idle' && this.pumpQueued < 0)) this.reload();
      if (input.firePressed && this.reloadQueued) this.reloadQueued = false;
    }
    this.boltKick = Math.max(0, this.boltKick - dt / 0.06);
    // state machine animation outputs
    const P = { pos: _v.set(0, 0, 0), rot: _e.set(0, 0, 0), lh: null, lift: 0, rh: 0, magY: 0, magVis: true, pump: 0, bolt: 0, charge: 0, shell: false, round: false, loader: false, crane: 0, gate: 0, hammer: null };
    let lhA = gm.A.support, lhB = null, lhK = 0;
    const T = this.stateT;
    const ease = smooth;
    if (this.state === 'equip') {
      const e = ease(T / this.stateDur);
      P.pos.y -= 0.28 * (1 - e);
      P.rot.x -= 0.7 * (1 - e);
      if (T >= this.stateDur) this.setState('idle', 0);
    } else if (this.state === 'swing') {
      this.poseSwing(P, T / this.stateDur, ease);
      if (!this.struck && T >= this.stateDur * (this.strikeF || d.strikeAt)) { this.struck = true; this.strike(); }
      if (T >= this.stateDur) { this.setState('idle', 0); gm.holder.rotation.y = 0; }
    } else if (this.state === 'pump') {
      const k = T / this.stateDur;
      const back = ease(k / 0.42) * (1 - ease((k - 0.55) / 0.4));
      P.pump = -0.075 * back;
      if (d.bolt) {
        // lift the handle, draw it back, push home, turn it down: the firing hand leaves the grip to do it
        P.lift = 1.15 * ease((k - 0.12) / 0.12) * (1 - ease((k - 0.82) / 0.1));
        P.rh = ease(k / 0.14) * (1 - ease((k - 0.88) / 0.12));
        P.pump = -0.075 * ease((k - 0.24) / 0.2) * (1 - ease((k - 0.56) / 0.24));
        P.rot.z += 0.10 * P.rh; P.rot.y += 0.05 * P.rh;
      }
      P.rot.x += 0.05 * back;
      P.pos.z += 0.01 * back;
      if (!this.reloadSfxPump) { slideSound(g, 2600, 900, 0.12, 0.3); this.reloadSfxPump = true; }
      if (k > 0.4 && !this.pumpEjected) { this.pumpEjected = true; this.ejectCasing(); }
      if (k > 0.58 && !this.pumpFwdSfx) { this.pumpFwdSfx = true; slideSound(g, 900, 2800, 0.1, 0.3); mechClick(g, 1700, 0.04, 0.35, 0.08); }
      if (T >= this.stateDur) { this.setState('idle', 0); this.reloadSfxPump = this.pumpEjected = this.pumpFwdSfx = false; }
    } else if (this.state === 'cock') {
      // single action: thumb rolls the hammer back, the cylinder indexes to the next chamber
      const k = T / this.stateDur;
      const lift = Math.sin(Math.min(1, k) * Math.PI);
      P.rot.x += 0.1 * lift;
      P.rot.z -= 0.06 * lift;
      P.hammer = 0.8 * ease(k / 0.7);
      if (k > 0.15 && !this.cockSfx) { this.cockSfx = true; mechClick(g, 2400, 0.03, 0.3); this.cylTarget += Math.PI * 2 / gm.shots; }
      if (k > 0.65 && !this.cockSfx2) { this.cockSfx2 = true; mechClick(g, 3400, 0.025, 0.4); mechClick(g, 1600, 0.04, 0.25, 0.02); }
      if (T >= this.stateDur) { this.cocked = true; this.cockSfx = this.cockSfx2 = false; this.setState('idle', 0); }
    } else if (this.state === 'reloadSwing') {
      // double-action revolver: swing out, dump the empties, speed-load, close
      const sfx = this.reloadSfx;
      const D = this.stateDur, f = T / D;
      const pouch = new THREE.Vector3(-0.24, -0.5, -0.2);
      const open = ease(f / 0.16) * (1 - ease((f - 0.8) / 0.08));
      P.crane = 1.25 * open;
      P.rot.z += 0.5 * ease(f / 0.12) * (1 - ease((f - 0.86) / 0.12));
      const muzzleUp = ease((f - 0.18) / 0.08) * (1 - ease((f - 0.32) / 0.08));
      const muzzleDown = ease((f - 0.42) / 0.1) * (1 - ease((f - 0.78) / 0.1));
      P.rot.x += 0.9 * muzzleUp - 0.35 * muzzleDown;
      P.pos.y += 0.04 * muzzleUp;
      if (f < 0.14) { lhB = gm.A.cylGrip; lhK = ease(f / 0.14); }
      else if (f < 0.36) { lhA = gm.A.cylGrip; lhK = 0; }
      else if (f < 0.56) { lhA = gm.A.cylGrip; lhB = pouch; lhK = ease((f - 0.36) / 0.2); P.loader = f > 0.48; }
      else if (f < 0.7) { lhA = pouch; lhB = gm.A.loadPort; lhK = ease((f - 0.56) / 0.14); P.loader = true; }
      else if (f < 0.78) { lhA = gm.A.loadPort; lhK = 0; P.loader = f < 0.75; }
      else { lhA = gm.A.cylGrip; lhB = gm.A.support; lhK = ease((f - 0.8) / 0.2); }
      if (f > 0.12 && !sfx.open) { sfx.open = true; mechClick(g, 1800, 0.05, 0.4); slideSound(g, 2200, 900, 0.1, 0.18); }
      if (f > 0.27 && !sfx.dump) {
        sfx.dump = true;
        slideSound(g, 3000, 1500, 0.08, 0.2);
        const a2 = this.ammo[this.cur];
        this.dumpCasings(gm.A.eject, Math.max(0, Math.min(a2.spent || 0, d.cap)));
        a2.spent = 0;
      }
      if (f > 0.74 && !sfx.load) {
        sfx.load = true;
        const take = Math.min(d.cap - a.mag, a.reserve);
        a.mag += take; a.reserve -= take;
        mechClick(g, 1300, 0.05, 0.4); slideSound(g, 1600, 900, 0.08, 0.16);
        g.ui.weaponChanged(this);
      }
      if (f > 0.84 && !sfx.close) { sfx.close = true; mechClick(g, 1500, 0.06, 0.55); this.kickZ.v -= 0.3; }
      if (T >= D) this.setState('idle', 0);
    } else if (this.state === 'reloadMag') {
      const empty = this.emptyReload;
      const tilt = ease(T / 0.25) * (1 - ease((T - (this.stateDur - 0.3)) / 0.3));
      P.rot.z += 0.42 * tilt;
      P.rot.x += 0.14 * tilt;
      P.pos.y += 0.015 * tilt;
      P.pos.x -= 0.03 * tilt;
      const sfx = this.reloadSfx;
      const pouch = new THREE.Vector3(-0.26, -0.55, -0.2);
      if (T < 0.2) { lhB = gm.A.magGrip; lhK = ease(T / 0.2); }
      else if (T < 0.32) {
        lhA = gm.A.magGrip; lhK = 0;
        P.magY = -0.22 * ease((T - 0.2) / 0.12) ** 2;
        if (!sfx.out) { sfx.out = true; mechClick(g, 1500, 0.06, 0.4); slideSound(g, 1800, 700, 0.12, 0.2); }
      } else if (T < 0.58) {
        if (!this.magDropped) {
          this.magDropped = true;
          gm.parts.mag.updateMatrixWorld(true);
          const mp = gm.parts.mag.getWorldPosition(new THREE.Vector3());
          const wq = gm.parts.mag.getWorldQuaternion(new THREE.Quaternion());
          const wpos = this.vmToWorld(mp, new THREE.Vector3());
          const cq = g.camera.quaternion.clone().multiply(wq);
          const pv = g.player.velocity;
          this.shells.dropMag(gm.parts.mag, wpos, cq, { x: pv.x, y: -1.5, z: pv.z });
        }
        P.magVis = false;
        lhA = gm.A.magGrip; lhB = pouch; lhK = ease((T - 0.32) / 0.26);
        P.magY = -0.3;
      } else if (T < 0.95) {
        const k = ease((T - 0.58) / 0.37);
        P.magY = THREE.MathUtils.lerp(-0.36, -0.05, k);
        lhA = pouch; lhB = gm.A.magGrip; lhK = k;
      } else if (T < 1.08) {
        const k = ease((T - 0.95) / 0.13);
        P.magY = -0.05 * (1 - k);
        lhA = gm.A.magGrip; lhK = 0;
        if (k > 0.8 && !sfx.in) { sfx.in = true; mechClick(g, 1200, 0.07, 0.55); mechClick(g, 2600, 0.03, 0.3, 0.03); this.kickZ.v -= 0.4; }
      } else if (empty && !d.bolt && T < 1.55) {
        const chargeAnchor = gm.A.charge || gm.A.support;
        if (T < 1.25) { lhA = gm.A.magGrip; lhB = chargeAnchor; lhK = ease((T - 1.08) / 0.17); }
        else {
          lhA = chargeAnchor;
          const k = (T - 1.25) / 0.3;
          P.charge = -0.06 * Math.sin(Math.min(1, k) * Math.PI);
          if (k > 0.45) this.slideLocked = false;
          if (!sfx.ch) { sfx.ch = true; slideSound(g, 3000, 1200, 0.1, 0.3); mechClick(g, 1900, 0.05, 0.45, 0.14); }
        }
      } else {
        const start = empty && !d.bolt ? 1.55 : 1.08;
        lhA = empty && !d.bolt ? (gm.A.charge || gm.A.support) : gm.A.magGrip;
        lhB = gm.A.support;
        lhK = ease((T - start) / 0.35);
      }
      if (T >= this.stateDur) {
        const need = d.cap - a.mag;
        const take = Math.min(need, a.reserve);
        a.mag += take; a.reserve -= take;
        gm.parts.mag.visible = true;
        this.setState('idle', 0);
        if (d.bolt && this.emptyReload) this.setState('pump', d.pumpTime);
        g.ui.weaponChanged(this);
      }
    } else if (this.state === 'reloadStart' || this.state === 'reloadShell' || this.state === 'reloadEnd') {
      const port = gm.A.loadPort;
      const pouch = new THREE.Vector3(-0.12, -0.5, -0.22);
      const tiltIn = this.state === 'reloadStart' ? ease(T / this.stateDur) : this.state === 'reloadEnd' ? 1 - ease(T / this.stateDur) : 1;
      P.gate = 1.4 * tiltIn;
      if (gm.revolver) { P.rot.z += 0.85 * tiltIn; P.rot.y += 0.55 * tiltIn; P.rot.x -= 0.1 * tiltIn; }
      P.rot.z -= 0.5 * tiltIn;
      P.rot.x += 0.18 * tiltIn;
      P.pos.y += 0.03 * tiltIn;
      if (this.state === 'reloadStart') {
        lhB = port; lhK = ease(T / this.stateDur);
        if (T >= this.stateDur) { this.setState('reloadShell', d.shellTime); this.shellInserted = false; this.gateEjected = false; }
      } else if (this.state === 'reloadShell') {
        const k = T / this.stateDur;
        if (gm.revolver && !this.gateEjected) {
          this.gateEjected = true;
          if ((a.spent || 0) > 0) { a.spent--; this.dumpCasings(gm.A.loadPort, 1); slideSound(g, 2600, 1400, 0.06, 0.15); }
        }
        if (k < 0.4) { lhA = port; lhB = pouch; lhK = ease(k / 0.4); }
        else if (k < 0.78) { lhA = pouch; lhB = port; lhK = ease((k - 0.4) / 0.38); P.shell = true; }
        else {
          lhA = port; lhK = 0; P.shell = k < 0.86;
          P.pos.z -= 0.006 * Math.sin((k - 0.78) / 0.22 * Math.PI);
          if (!this.shellInserted && k > 0.84) {
            this.shellInserted = true;
            this.gateEjected = false;
            if (gm.revolver) this.cylTarget += Math.PI * 2 / gm.shots;
            if (a.reserve > 0 && a.mag < d.cap) { a.mag++; a.reserve--; }
            mechClick(g, 1100, 0.05, 0.4); slideSound(g, 1500, 800, 0.07, 0.15);
            g.ui.weaponChanged(this);
          }
        }
        if (T >= this.stateDur) {
          if (a.mag >= d.cap || a.reserve <= 0 || this.stopReload) this.setState('reloadEnd', 0.3);
          else { this.setState('reloadShell', d.shellTime); this.shellInserted = false; this.gateEjected = false; }
        }
      } else {
        lhA = port; lhB = gm.A.support; lhK = ease(T / this.stateDur);
        if (T >= this.stateDur) {
          this.setState('idle', 0);
          if (this.needPump && a.mag > 0) { this.needPump = false; this.setState(d.action === 'revSA' ? 'cock' : 'pump', d.pumpTime); }
        }
      }
    }
    { const L = g.legs, w = L && L.busy ? 1 : 0; this.legK = clamp((this.legK || 0) + (w ? dt * 7 : -dt * 4), 0, 1); const q = smooth(this.legK), h = smooth(g.pointer ? g.pointer.k : 0); P.pos.x += 0.05 * q + 0.07 * h; P.pos.y -= 0.05 * q + 0.17 * h; P.rot.x += 0.16 * q - 0.30 * h; P.rot.z -= 0.12 * q + 0.10 * h; }
    if (this.isp) { const r = this.poseInspect(P, gm, ease, dt); if (r) { lhA = r.a; lhB = r.b; lhK = r.k; } }
    if (d.melee) {
      // carried upright, leaning in; the free hand rides on a long handle or stays out of the way
      const k = this.state === 'swing' ? this.swingBlend : 0; { const K = (1 - k) * (1 - (this.ispK || 0)); P.rot.x += -0.42 * K; P.rot.z += 0.30 * K; P.rot.y += 0.12 * K; }
      { const D = input.drag, s = this.dragS ||= { x: 0, y: 0 }, e = Math.min(1, dt * 16); s.x += ((D ? D.x : 0) - s.x) * e; s.y += ((D ? D.y : 0) - s.y) * e; const q = 1 - k; P.rot.y -= s.x * 0.5 * q; P.rot.x -= s.y * 0.45 * q; P.pos.x += s.x * 0.10 * q; P.pos.y -= s.y * 0.08 * q; } // the tool leans after the finger
      if (!d.two && !this.ispK) lhA = _offHand;
    }
    // moving parts
    if (gm.parts.mag && gm.magHome) {
      gm.parts.mag.position.copy(gm.magHome);
      if (gm.magAxis) gm.parts.mag.position.addScaledVector(gm.magAxis, P.magY);
      else gm.parts.mag.position.y += P.magY;
      // Kalashnikov magazines hook the front lug and rock into place about it
      if (d.rock) gm.parts.mag.rotation.z = 0.42 * smooth(clamp(-P.magY / 0.05, 0, 1));
      gm.parts.mag.visible = P.magVis;
    }
    if (gm.parts.slide) {
      let sx = this.slideLocked ? -0.034 : -0.034 * Math.min(1, this.boltKick * 1.6);
      if (P.charge < 0) sx = Math.min(sx, P.charge * 0.65);
      gm.parts.slide.position.x = sx;
    }
    this.hammerT = Math.max(0, this.hammerT - dt / 0.09);
    if (gm.parts.hammer) {
      let ha;
      if (d.action === 'slide') ha = this.boltKick > 0.65 && !this.slideLocked ? 0.08 : 0.75;
      else if (d.action === 'revSA') ha = P.hammer !== null ? P.hammer : this.cocked ? 0.8 : 0;
      else ha = 0.75 * Math.sin(Math.PI * this.hammerT);
      gm.parts.hammer.rotation.z = ha;
    }
    if (gm.parts.cyl) {
      this.cylAngle += (this.cylTarget - this.cylAngle) * Math.min(1, dt * 22);
      gm.parts.cyl.rotation.x = -this.cylAngle;
    }
    if (gm.parts.crane) gm.parts.crane.rotation.x = -P.crane;
    if (gm.parts.gate) gm.parts.gate.rotation.x = P.gate;
    if (gm.parts.pump) gm.parts.pump.position.x = P.pump;
    if (gm.parts.bolt) {
      if (d.action === 'openbolt') gm.parts.bolt.position.x = this.boltKick > 0 ? 0.06 * this.boltKick : 0;
      else gm.parts.bolt.position.x = d.bolt ? P.pump : d.action === 'pump' ? P.pump * 0.9 : -0.028 * this.boltKick;
      if (d.bolt) gm.parts.bolt.rotation.x = -P.lift;
    }
    if (gm.parts.charge) gm.parts.charge.position.x = P.charge;
    // sway / bob / recoil springs
    const swayAmt = 1 - this.adsT * 0.8;
    this.swayX = THREE.MathUtils.lerp(this.swayX, clamp(-input.mouseDX * 0.0016, -0.09, 0.09), Math.min(1, dt * 9));
    this.swayY = THREE.MathUtils.lerp(this.swayY, clamp(input.mouseDY * 0.0016, -0.09, 0.09), Math.min(1, dt * 9));
    const moveK = clamp(input.speed / 5, 0, 1.6) * (input.grounded ? 1 : 0.2);
    this.bob += dt * (5 + input.speed * 1.15) * (moveK > 0.05 ? 1 : 0);
    const bobAmp = moveK * (1 - this.adsT * 0.85);
    if (input.landed) this.land.v -= 1.2 + input.landed * 2.4;
    if (input.jumped) { this.land.v -= 1.5; input.jumped = 0; }
    // airborne: the weapon is carried up and muzzle-high on the way up, then floats as the body drops away
    const airK = (input.air || 0) * (1 - this.adsT * 0.6);
    this.airV = THREE.MathUtils.lerp(this.airV || 0, clamp((input.vy || 0) / 6.4, -1.3, 1), Math.min(1, dt * 9));
    const airY = airK * (0.016 - this.airV * 0.030), airR = airK * (0.035 + this.airV * 0.075);
    const kz = this.kickZ.step(dt), kr = this.kickRot.step(dt), kroll = this.kickRoll.step(dt), ld = this.land.step(dt);
    const adsPos = _w.set(0, 0, d.adsZ);
    const hip = _u.set(d.hip[0], d.hip[1], d.hip[2]);
    const sight = hip.lerp(adsPos, smooth(this.adsT));
    const rot = new THREE.Euler(
      P.rot.x + kr * (1 - this.adsT * 0.5) + this.swayY * swayAmt - this.sprintT * 0.35 + airR + ld * 0.05 + Math.abs(Math.cos(this.bob)) * 0.01 * bobAmp,
      P.rot.y + this.swayX * swayAmt + this.sprintT * 0.62 + 0.035 * (1 - smooth(this.adsT)),
      P.rot.z + kroll * 0.1 + this.swayX * 0.6 * swayAmt + Math.sin(this.bob) * 0.025 * bobAmp - input.strafe * 0.018 * swayAmt + this.sprintT * 0.28 + airK * 0.05, d.melee ? 'YXZ' : 'XYZ',
    );
    this.gunRoot.quaternion.setFromEuler(rot);
    const off = _q.copy(this.gunRoot.quaternion);
    const sl = gm.sightLocal.clone().applyQuaternion(off);
    this.gunRoot.position.set(
      sight.x + P.pos.x + Math.sin(this.bob) * 0.011 * bobAmp + this.swayX * 0.12 * swayAmt + this.sprintT * 0.04,
      sight.y + P.pos.y - Math.abs(Math.cos(this.bob)) * 0.009 * bobAmp + ld * 0.045 + airY - this.sprintT * 0.06 - this.swayY * 0.05 * swayAmt,
      sight.z + P.pos.z + kz * 0.25 * (1 - this.adsT * 0.4),
    ).sub(sl);
    if (this.ispK > 0) { const m = this.middle(gm), c = _w.copy(m.c).applyQuaternion(off); this.gunRoot.position.lerp(_u.set(m.x + P.pos.x, m.y + P.pos.y, m.z + P.pos.z + kz * 0.2).sub(c), this.ispK); }
    if (this.vr) this.vr.pose(this, P, kz, kr, kroll);
    this.gunRoot.updateMatrixWorld(true);
    if (d.art && g.art) { g.art.update(dt, input); if (!this.vr) g.art.pose(this, dt, input); lhA = g.art.lh; lhB = null; }
    // muzzle flash timer
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) { this.flash.visible = false; this.flashLightVM.intensity = 0; }
    }
    // looking through a scope: the weapon gives way to the scope picture
    this.scoped = !!d.scope && this.adsT > 0.82 && !g.player.dead && !this.vr;
    this.gunRoot.visible = this.vr ? this.vr.armed : !this.scoped;
    for (const arm of this.arms) for (const o of [arm.hand, arm.fore, arm.upper]) o.visible = !this.scoped;
    g.muzzleLight.intensity = Math.max(0, g.muzzleLight.intensity - dt * 900);
    if (!isTool && !d.melee && !d.art && this.heat > 0.6 && Math.random() < dt * this.heat * 5) {
      const mp = gm.A.muzzle.getWorldPosition(new THREE.Vector3());
      const wp = this.vmToWorld(mp, new THREE.Vector3());
      g.fx.smoke.spawn({ x: wp.x, y: wp.y, z: wp.z, vx: rand(-0.05, 0.05), vy: rand(0.2, 0.5), vz: rand(-0.05, 0.05), life: rand(1.2, 2.2), s0: 0.02, s1: rand(0.12, 0.25), a0: 0.18, a1: 0, drag: 1, grav: -0.3, color: [0.85, 0.85, 0.88], rotV: rand(-1, 1) });
    }
    // hands
    const rhTarget = gm.A.grip.getWorldPosition(this.rh);
    if (P.rh > 0 && gm.A.boltHandle) rhTarget.lerp(gm.A.boltHandle.getWorldPosition(new THREE.Vector3()), P.rh);
    const pa = lhA instanceof THREE.Vector3 ? _w.copy(this.vr ? this.vr.fromView(lhA) : lhA) : lhA.getWorldPosition(_w);
    if (lhB) {
      const pb = lhB instanceof THREE.Vector3 ? (this.vr ? this.vr.fromView(lhB) : lhB).clone() : lhB.getWorldPosition(new THREE.Vector3());
      this.lh.copy(pa).lerp(pb, lhK);
    } else this.lh.copy(pa);
    if (this.vr) this.vr.arms(this, rhTarget, this.lh);
    else this.placeArm(this.arms[0], rhTarget, new THREE.Vector3(0.24, -0.46, 0.25), new THREE.Vector3(0.07, -0.19, 0.24));
    if (this.vr) { /* placed already */ } else if (d.art) this.placeArm(this.arms[1], this.lh, new THREE.Vector3(-0.36, -0.40, 0.05), new THREE.Vector3(-0.27, -0.10, 0.06));
    else this.placeArm(this.arms[1], this.lh, new THREE.Vector3(-0.26, -0.46, 0.2), new THREE.Vector3(-0.11, -0.2, 0.2));
    this.arms[1].shellInHand.visible = P.shell && !gm.revolver;
    this.arms[1].roundInHand.visible = P.shell && !!gm.revolver;
    this.arms[1].speedloader.visible = P.loader;
  }

  /* ------------------------------------------ looking a gun over ------------------------------------------ */
  /** The middle of a gun as it lies in the hands, and where to hold it up to see all of it. */
  middle(gm) {
    if (gm.mid) return gm.mid; const b = new THREE.Box3(), q = gm.holder.quaternion.clone(), p = gm.holder.position.clone(), par = gm.holder.parent; if (par) par.remove(gm.holder); gm.holder.quaternion.identity(); gm.holder.position.set(0, 0, 0); gm.holder.updateMatrixWorld(true); gm.holder.traverse((o) => { if (o.isMesh && o.visible && !this.inFlash(o)) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } }); gm.holder.quaternion.copy(q); gm.holder.position.copy(p); if (par) par.add(gm.holder);
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), L = Math.max(s.y, s.z); return (gm.mid = { c, L, x: 0.02, y: -0.045, z: -Math.max(0.36, 0.16 + L * 0.62) });
  }
  inFlash(o) { for (let q = o; q; q = q.parent) if (q === this.flash) return true; return false; }
  /** The inspect button: a tap turns the gun over and checks it, holding it keeps it up and lets the look turn it by hand. */
  inspect(input, stop, dt) {
    if (this.isp && this.isp.free && input.firePressed && ownShot(this)) { input.firePressed = false; input.fire = false; }
    if (this.isp && this.isp.keep) { if (input.inspect || input.firePressed || input.speed > 1.2 || input.mouseDX || input.mouseDY || stop) this.isp.keep = false; else { this.ispK = 1; return; } } /* put down again once the player does something: photo mode was open */
    const d = this.def; this.ispK = clamp((this.ispK || 0) + (this.isp ? dt * 4.2 : -dt * 5), 0, 1);
    if (input.inspect && !this.isp && this.state === 'idle' && this.pumpQueued < 0 && !stop && !input.menu && !this.game.carry.busy) { this.isp = { t: 0, free: false, y: 0.75, x: 0.1, vy: 0, vx: 0, s: {} }; this.held = 0; if (d.action) slideSound(this.game, 900, 1900, 0.16, 0.10); }
    const I = this.isp; if (!I) return; I.t += dt; if (input.inspect) I.hold = true; if (input.inspectHeld) this.held += dt; else { if (I.free) this.isp = null; I.hold = false; } if (this.held > 0.38 && input.inspectHeld && !I.free) I.free = true;
    if (stop || (this.game.legs && this.game.legs.busy) || input.firePressed || input.adsPressed || input.reload || input.menu || this.state !== 'idle' || this.game.player.dead || (I.t > this.inspectTime() && !I.free)) this.isp = null; if (!this.isp) { this.gm.parts.mag && (this.gm.parts.mag.visible = true); }
  }
  /** The report alone, for a shot that is not aimed at the world. */
  report() { gunshotSound(this.game, this.def.sound); }
  inspectTime() { const d = this.def; return d.tool || d.melee ? 3.3 : 4.6; }
  /** Left side, right side, then the part that matters: magazine, cylinder, bolt or action. */
  poseInspect(P, gm, ease, dt) {
    const I = this.isp, d = this.def, g = this.game, T = I.t, a = this.ammo[this.cur], span = (from, len) => ease((T - from) / len), win = (from, to, r = 0.3) => span(from, r) * (1 - span(to - r, r));
    if (I.free) { // turned over by hand
      const m = I.turn; if (m) { I.vy += m.x; I.vx += m.y; I.turn = null; } const q = Math.min(1, dt * 14); I.y += I.vy * q; I.x = clamp(I.x + I.vx * q, -1.5, 1.5); I.vy *= 1 - q; I.vx *= 1 - q; P.rot.y += I.y; P.rot.x += I.x; return null;
    }
    const end = this.inspectTime(), fire = d.action && !d.tool && !d.melee, show = 1 - span(end - 0.45, 0.4);
    // the muzzle comes round to the left, then over to the right, and back up for a look at the action
    const L = win(0, 1.65, 0.45), R = win(1.45, 3.05, 0.5), C = fire ? win(2.85, end, 0.4) : 0;
    P.rot.y += (1.12 * L - 1.05 * R + (d.action === 'revSA' ? -0.6 : 0.55) * C); P.rot.x += (0.16 * L + 0.12 * R + 0.20 * C); P.rot.z += (0.22 * Math.sin(Math.min(1, T / 1.6) * Math.PI) * L - 0.34 * R + 0.30 * C); P.pos.y += 0.012 * Math.sin(T * 1.7) * show; if (d.melee) { P.rot.x += 6.283 * ease((T - 1.35) / 0.75) + 0.5 * (L + R); }
    if (!fire) return null; const t = T - 3.02; if (t < 0) return this.middle(gm).L < 0.42 ? { a: gm.A.support, b: _offHand, k: span(0.05, 0.4) * (1 - span(2.6, 0.4)) } : null; /* a handgun is shown in one hand */ const s = I.s, two = (A, k) => ({ a: gm.A.support, b: A, k }), D = end - 3.02 - 0.12, go = ease(t / 0.22) * (1 - ease((t - (D - 0.28)) / 0.26)), act = ease((t - 0.24) / 0.22) * (1 - ease((t - 0.88) / 0.2));
    const click = (id, at, f) => { if (t > at && !s[id]) { s[id] = true; f(); } };
    if (d.action === 'revDA' && gm.parts.crane) { P.crane = 1.25 * act; click('o', 0.26, () => { mechClick(g, 1800, 0.05, 0.4); slideSound(g, 2200, 900, 0.1, 0.18); }); click('sp', 0.5, () => { this.cylTarget += Math.PI * 4 / 3; slideSound(g, 3000, 1600, 0.3, 0.12); }); click('c', 1.02, () => mechClick(g, 1500, 0.06, 0.5)); return two(gm.A.cylGrip || gm.A.support, go); }
    if (d.action === 'revSA') { P.gate = 1.1 * act; click('o', 0.26, () => mechClick(g, 2100, 0.04, 0.35)); click('sp', 0.45, () => { this.cylTarget += Math.PI * 2 / Math.max(5, d.cap); mechClick(g, 1700, 0.03, 0.3); }); click('sp2', 0.7, () => { this.cylTarget += Math.PI * 2 / Math.max(5, d.cap); mechClick(g, 1700, 0.03, 0.3); }); click('c', 1.02, () => mechClick(g, 1500, 0.05, 0.4)); return two(_offHand, go); } // the thumb works the gate
    if (d.bolt) { P.lift = 1.15 * ease((t - 0.2) / 0.1) * (1 - ease((t - 1.0) / 0.1)); P.pump = -0.034 * ease((t - 0.34) / 0.16) * (1 - ease((t - 0.82) / 0.16)); P.rh = go; click('o', 0.3, () => slideSound(g, 2600, 1100, 0.12, 0.25)); click('c', 0.9, () => { slideSound(g, 900, 2400, 0.1, 0.25); mechClick(g, 1700, 0.04, 0.35, 0.08); }); return null; }
    if (d.action === 'pump') { P.pump = -0.03 * act; click('o', 0.26, () => slideSound(g, 2600, 1200, 0.1, 0.25)); click('c', 0.94, () => { slideSound(g, 900, 2600, 0.08, 0.25); mechClick(g, 1700, 0.04, 0.3, 0.06); }); return null; }
    if (gm.parts.mag && gm.A.magGrip) { P.magY = -0.055 * act; click('o', 0.28, () => mechClick(g, 1500, 0.06, 0.35)); click('c', 0.98, () => { mechClick(g, 1200, 0.07, 0.5); this.kickZ.v -= 0.25; }); return two(gm.A.magGrip, go); }
    void a; return null;
  }

  /** Start a swing. claw: use the claw or tip (secondary attack). */
  /** swipe {x, y, k}: the way a finger swept across the button and how fast; k 1 is a full-strength blow, 0.1 a nudge. */
  swing(claw = false, swipe = null) {
    const g = this.game, d = this.def; if (!d || !d.melee) return;
    this.sw = swipe; this.power = swipe ? swipe.k : 1; if (swipe && !swipe.x && !swipe.y) this.sw = null; this.claw = claw; this.struck = false; this.swingSide = d.style === 'side' ? (this.swingSide === 1 ? -1 : 1) : 1; this.swingBlend = 0;
    if (this.sw) { // the finger has done the winding up: straight into the stroke, as quick as it was drawn
      const s = this.sw; this.swingSide = s.x > 0 ? -1 : 1; this.strikeF = 0.30; const T = d.swing * 0.72 / clamp(0.35 + s.k * 0.75, 0.42, 1.25); this.setState('swing', T); this.cooldown = T * 0.96; const S = g.vehicles && g.vehicles.cars && g.vehicles.cars.snd, at = g.camera.position; if (S) S.ensure(); if (s.k > 0.2 && !(S && S.play('swing' + (1 + Math.floor(Math.random() * 3)), at, clamp(s.k * 0.9, 0.15, 1), (d.E > 400 ? 0.72 : 1) * (0.7 + s.k * 0.4))) && g.audio.ready) g.audio.noiseHit(null, 'bandpass', d.E > 400 ? 340 : 720, 0.9, 0.28 * s.k, 0.16, { delay: 0, reverb: 0.02, sweep: 1.9 }); return; }
    this.strikeF = d.strikeAt; this.setState('swing', d.swing * (claw ? 1.08 : 1)); this.cooldown = d.swing * 0.98;
    if (g.audio.ready) g.audio.noiseHit(null, 'bandpass', d.E > 400 ? 340 : 720, 0.9, 0.28, 0.2, { delay: d.swing * (d.strikeAt - 0.16), reverb: 0.02, sweep: 1.9 });
  }
  poseSwing(P, f, ease) {
    const d = this.def, h = this.strikeF || d.strikeAt, way = this.sw ? (Math.abs(this.sw.x) > Math.abs(this.sw.y) ? 'side' : this.sw.y > 0 ? 'over' : 'up') : null, over = way ? way === 'over' : d.style === 'over' || this.claw, wind = ease(f / (h * 0.62)), hit = ease((f - h * 0.62) / (h * 0.42)), back = ease((f - h - 0.10) / (0.88 - h));
    this.swingBlend = Math.min(1, f / (h * 0.5)) * (1 - back);
    const soft = this.sw ? 0.35 + 0.65 * Math.min(1, this.power) : 1, A = wind * (1 - hit) * soft, B = hit * (1 - back) * soft, big = d.E > 400 ? 1.15 : 1;
    if (way === 'up') { P.rot.x += -1.15 * A + 0.55 * B; P.rot.z += 0.25 * A - 0.12 * B; P.pos.y += -0.20 * A + 0.26 * B; P.pos.z += 0.04 * A - 0.26 * B; P.pos.x += -0.05 * A - 0.12 * B; return; }
    if (over) {
      P.rot.x += 0.95 * big * A - 1.72 * B; P.rot.z += -0.22 * A + 0.10 * B; 
      this.gm.holder.rotation.y = this.claw ? Math.PI * ease(f / (h * 0.5)) * (1 - ease((f - 0.86) / 0.14)) : 0;
      P.pos.y += 0.22 * big * A + 0.12 * B; P.pos.z += 0.10 * A - 0.24 * B; P.pos.x += -0.02 * A - 0.13 * B;
    } else {
      const s = this.swingSide;
      P.rot.x += 0.25 * A - 1.42 * B - 0.25 * A; P.rot.y += (-0.95 * A + 0.62 * B) * s; P.rot.z += -0.85 * A * s + 0.10 * B;
      P.pos.y += 0.12 * A + 0.16 * B; P.pos.x += (s > 0 ? 0.08 : -0.26) * A - 0.13 * B; P.pos.z += 0.06 * A - 0.18 * B;
    }
  }
  /** The head arrives: look for whatever is in front of it. */
  /** What the head of a hand tool meets on its way: the closest thing before the player, a small bottle beside the crosshair as well. */
  nearest(o, f, reach, wall) {
    const g = this.game, ray = this.raycastRay, C = [], c = new THREE.Vector3(), s = new THREE.Vector3(), B = new THREE.Box3(), all = [];
    for (const p of g.map.props) { if (p.away || p.paper || p.held || !p.group || !p.body.isValid()) continue; const t = p.body.translation(), d = Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z); if (d < reach + 2.5) all.push([d, p]); }
    all.sort((a, b) => a[0] - b[0]);
    for (const [, p] of all.slice(0, 70)) {
      p.group.position.copy(p.body.translation()); p.group.quaternion.copy(p.body.rotation()); B.setFromObject(p.group); if (B.isEmpty()) continue; let bd = 9, bs = 0; const at = new THREE.Vector3();
      for (let k = 0.3; k <= reach; k += 0.1) { s.copy(o).addScaledVector(f, k); B.clampPoint(s, c); const e = c.distanceTo(s); if (e < bd - 0.01) { bd = e; bs = k; at.copy(c); } }
      if (bd < 0.2 + bs * 0.12 && bs < wall + 0.35) C.push([bs + bd * 2 + (p.frag ? 0.5 : 0), p, at.lerp(B.getCenter(c), 0.35)]);
    }
    C.sort((a, b) => a[0] - b[0]);
    for (const [, , at] of C.slice(0, 4)) {
      const v = at.sub(o), L = v.length(); if (L > reach + 0.3) continue; v.divideScalar(L); ray.origin.x = o.x; ray.origin.y = o.y; ray.origin.z = o.z; ray.dir.x = v.x; ray.dir.y = v.y; ray.dir.z = v.z;
      const h = g.world.castRayAndGetNormal(ray, L + 0.3, true, undefined, this.rayGroups, g.player.collider); if (!h) continue; const info = g.colliderInfo.get(h.collider.handle); if (!info || info.type === 'static') continue; const t = h.timeOfImpact ?? h.toi; if (t > reach) continue;
      return { t, info, live: true, point: o.clone().addScaledVector(v, t), normal: new THREE.Vector3(h.normal.x, h.normal.y, h.normal.z) };
    }
    return null;
  }
  strike() {
    const g = this.game, d = this.def, cam = g.camera, o = cam.getWorldPosition(new THREE.Vector3()), f = cam.getWorldDirection(new THREE.Vector3()), r = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), ray = this.raycastRay;
    const k = this.power ?? 1, k2 = k * k, way = this.sw ? (Math.abs(this.sw.x) > Math.abs(this.sw.y) ? 'side' : this.sw.y > 0 ? 'over' : 'up') : null;
    let best = null; if (g.map.folk && g.map.folk.swing) g.map.folk.swing(o, f, d.reach);
    for (const [a, b] of [[0, 0], [0.09, 0], [-0.09, 0], [0, -0.10], [0, 0.10], [0.18, -0.05], [-0.18, -0.05], [0, -0.22], [0.3, 0], [-0.3, 0]]) {
      const v = f.clone().addScaledVector(r, a).addScaledVector(u, b).normalize(); ray.origin.x = o.x; ray.origin.y = o.y; ray.origin.z = o.z; ray.dir.x = v.x; ray.dir.y = v.y; ray.dir.z = v.z;
      const h = g.world.castRayAndGetNormal(ray, d.reach, true, undefined, this.rayGroups, g.player.collider); if (!h) continue;
      const t = h.timeOfImpact ?? h.toi, info = g.colliderInfo.get(h.collider.handle); if (!info) continue; const live = info.type !== 'static';
      if (!best || (live && !best.live)) best = { t, info, live, point: o.clone().addScaledVector(v, t), normal: new THREE.Vector3(h.normal.x, h.normal.y, h.normal.z) };
      if (live && a === 0 && b === 0) break;
    }
    if (!best || !best.live) { const n = this.nearest(o, f, d.reach + 0.45, best ? best.t : 9); if (n) best = n; }
    if (g.sheets) { const sh = g.sheets.pick(o, f, best ? best.t + 0.04 : d.reach); if (sh) { if (this.claw) sh.sheet.ripThrough(sh.node); else sh.sheet.strike(sh.node, f, 0.03, 5); } }
    this.kickRot.v += (best ? 1.6 : 0.4) * Math.min(1, k); g.player.addRecoil((best ? -0.012 - d.E * 1.2e-5 : -0.004) * Math.min(1, k), 0);
    if (!best) return;
    const over = way ? way === 'over' : d.style === 'over' || this.claw, dir = way === 'up' ? f.clone().addScaledVector(u, 0.7).normalize() : over ? f.clone().addScaledVector(u, -0.55).normalize() : f.clone().addScaledVector(r, -0.55 * this.swingSide).normalize(), sweep = way === 'up' ? u.clone() : over ? u.clone().negate() : r.clone().multiplyScalar(-this.swingSide);
    if (k > 0.3) this.shakeT = 0.12;
    this.blow(best, { k, m: d.m, v: (this.claw ? d.altV || d.v : d.v) * k, E: d.E * k2, dir, sweep, damage: d.damage, impulse: d.impulse, claw: this.claw, edge: d.edge, bat: this.cur === 'bat', swiped: !!this.sw });
  }
  /**
   * A blow arrives. o: k strength 0..1, m and v the mass and speed behind it, dir the way it goes, sweep the way it follows
   * through, damage and impulse for people, foot 'kick' or 'stomp' when it is a shoe and not a tool.
   */
  blow(best, o) {
    const g = this.game, { k, dir, sweep, claw = false, foot = null } = o, k2 = k * k, { info, point, normal } = best;
    if (k < 0.2) { // pushed, not struck: a tap and a nudge
      const b = info.prop && info.prop.body; if (b && b.isValid() && b.isDynamic()) { const J = foot ? Math.min(o.m, b.mass()) * o.v * 0.55 : Math.min(o.m, b.mass()) * k * 3; b.applyImpulseAtPoint({ x: sweep.x * J + dir.x * J * 0.3, y: sweep.y * J, z: sweep.z * J + dir.z * J * 0.3 }, { x: point.x, y: point.y, z: point.z }, true); }
      if (foot && info.npc && g.friends) g.friends.nudged(info.npc, dir); if (g.destruction) g.destruction.sound(info.type === 'npc' ? 'cloth' : info.surface === 'metal' ? 'metal' : info.surface === 'glass' ? 'glasstap' : foot ? 'rubber' : 'stone', point, 0.12 + k * 0.5); return;
    }
    if (info.pane && g.map.folk && g.map.folk.struck && g.map.folk.struck(info, point, dir)) return;
    if (info.type === 'npc' || info.type === 'ragdoll') {
      const ed = info.npc && info.npc.nonliving;
      g.characters.onBulletHit(info, { point, dir, normal, impulse: o.impulse * k, power: ed ? 0 : (foot ? 0.45 : 0.75) * Math.min(1, k), damage: ed ? 0 : o.damage * Math.min(1.35, k2), blunt: !claw, edge: !!(o.edge || claw), foot, sweep });
      if (foot && k > 0.5 && info.npc && !ed) { const n = info.npc; if (n.alive && n.health > 0) n.toRagdoll('kick', { living: true }); const R_ = n.ragdoll && n.ragdoll.parts.torso; if (R_ && R_.body.isValid()) { const J = 210 * k; R_.body.applyImpulse({ x: dir.x * J, y: (foot === 'kick' ? 0.22 : dir.y * 0.5) * J, z: dir.z * J }, true); } }
      if (g.audio.ready) { g.audio.noiseHit(point, 'lowpass', 520, 0.8, 0.9, 0.09); g.audio.tone(point, 'sine', 120, 55, 0.6, 0.1); }
      if (o.bat && g.audio.ready) g.audio.tone(point, 'triangle', 620, 480, 0.35, 0.07); return;
    }
    if (info.type === 'prop') {
      const p = info.prop, b = p.body, m = b.isValid() ? b.mass() : 1, J = Math.min(1.25 * o.v * o.m * m / (o.m + m), m * 6.5);
      if (g.destruction && !(p.meta && p.meta.explosive)) g.destruction.hit(p, { point, dir, mass: o.m, speed: o.v, tool: claw ? 'claw' : o.edge ? 'edge' : 'blunt', sweep, foot, soft: o.bat ? 'wood' : null });
      if (g.friends) g.friends.playerHit(p);
      if (p.meta && p.meta.explosive) { g.tools.damageProp(p, o.damage * 0.8 * k2, point); g.audio.impact(point, p.surface || 'metal', 1); }
      if (b.isValid()) b.applyImpulseAtPoint(o.swiped ? { x: dir.x * J * 0.5 + sweep.x * J * 0.7, y: dir.y * J * 0.3 + sweep.y * J * 0.7, z: dir.z * J * 0.5 + sweep.z * J * 0.7 } : { x: dir.x * J, y: dir.y * J * (foot ? 0.9 : 0.5), z: dir.z * J }, { x: point.x, y: point.y, z: point.z }, true);
      if (claw && b.isValid()) b.applyImpulse({ x: -dir.x * J * 1.4, y: 0.4 * J, z: -dir.z * J * 1.4 }, true);
      if (o.bat && g.audio.ready) g.audio.tone(point, 'triangle', 640, 500, 0.4, 0.08);
      return;
    }
    if (foot) { for (let i = 0; i < 4 + 8 * k; i++) { const a = Math.random() * 6.283, q = Math.random() * (0.4 + 1.3 * k); g.fx.dust.spawn({ x: point.x, y: point.y + 0.02, z: point.z, vx: Math.cos(a) * q + normal.x * 0.6, vy: 0.15 + normal.y * 0.4 * k, vz: Math.sin(a) * q + normal.z * 0.6, life: rand(0.5, 1.2), s0: 0.03, s1: rand(0.14, 0.3) * (0.6 + k * 0.6), a0: 0.28, a1: 0, drag: 3.4, grav: -0.05, color: [0.7, 0.67, 0.62], rotV: rand(-1, 1) }); } }
    else this.impactFX(point, normal, dir, info.surface);
    if (info.tree) { g.flora.struck(info.tree, point, dir, (0.5 * o.m * o.v ** 2) || o.E, o.edge ? 'edge' : 'blunt'); return; }
    if (g.destruction) g.destruction.sound(info.surface === 'metal' ? 'metal' : info.surface === 'glass' ? 'glasstap' : 'stone', point, foot ? 0.25 + 0.5 * k : 0.8);
  }

  placeArm(rig, hand, shoulder, elbowOff) {
    const elbow = hand.clone().add(elbowOff);
    elbow.lerp(shoulder, 0.25);
    rig.hand.position.copy(hand);
    rig.hand.quaternion.copy(this.gunRoot.quaternion);
    rig.fore.position.copy(hand);
    rig.fore.lookAt(elbow);
    const fl = hand.distanceTo(elbow);
    rig.fore.scale.set(1, 1, Math.max(0.5, fl / 0.36));
    rig.upper.position.copy(elbow);
    rig.upper.lookAt(shoulder);
    rig.upper.scale.set(1, 1, Math.max(0.5, elbow.distanceTo(shoulder) / 0.34));
  }

  updateWorld(dt) {
    this.shells.update(dt);
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  render(renderer) {
    if (!this.cur) return;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }

  clearDebris() { this.shells.clear(); }

  hudInfo() {
    if (!this.cur) return null;
    const a = this.ammo[this.cur];
    if (this.def.melee) return { name: this.def.short, mag: '', reserve: '', mode: this.def.alt ? 'SWING / CLAW' : 'SWING', tool: true };
    if (this.def.art) return { name: this.def.short, mag: '', reserve: '', mode: this.game.art && this.game.art.kind ? this.game.art.mode() : '', tool: true };
    if (this.def.tool) return { name: this.def.short, mag: '', reserve: '', mode: this.game.tools ? this.game.tools.modeLabel() : '', tool: true };
    return { name: this.def.short, mag: a.mag, reserve: a.reserve, mode: this.def.modes ? (this.semi ? 'SEMI' : 'AUTO') : this.def.auto ? 'AUTO' : this.def.bolt ? 'BOLT' : this.def.action === 'pump' ? 'PUMP' : this.def.action === 'revDA' ? 'DOUBLE ACTION' : this.def.action === 'revSA' ? 'SINGLE ACTION' : 'SEMI' };
  }

  refill() {
    for (const id of WEAPON_ORDER) this.ammo[id] = { mag: WEAPONS[id].cap, reserve: WEAPONS[id].reserve, spent: 0 };
    this.slideLocked = false;
    this.cocked = true;
  }

  /** Drop spent revolver cases from a viewmodel anchor into the world. */
  dumpCasings(anchorObj, n) {
    if (n <= 0) return;
    const g = this.game;
    const cam = g.camera;
    const vmp = anchorObj.getWorldPosition(new THREE.Vector3());
    const wp = this.vmToWorld(vmp, new THREE.Vector3());
    const pv = g.player.velocity;
    for (let i = 0; i < n; i++) {
      const p = wp.clone().add(new THREE.Vector3(rand(-0.012, 0.012), rand(-0.01, 0.01), rand(-0.012, 0.012)));
      const vel = new THREE.Vector3(pv.x + rand(-0.3, 0.3), rand(-1.2, -0.3), pv.z + rand(-0.3, 0.3));
      const axis = new THREE.Vector3(0, -1, 0).applyQuaternion(cam.quaternion).add(new THREE.Vector3(rand(-0.3, 0.3), 0, rand(-0.3, 0.3))).normalize();
      this.shells.eject(this.def.shell, p, vel, axis);
    }
  }
}
