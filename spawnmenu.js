// spawnmenu.js - two framed panels side by side, small tabs on top.
// Left: Props / Browse / NPCs / Weapons / Entities. Each tab stacks a sortable Name / Count table
// over a thin tool strip (save, icon size, search) over a dense grid of square icon tiles.
// Browse lists the same props by what they are made of. Names show in tooltips or the large view.
// Right: Tools (plain text list by section, settings pane beside it), Post Processing, Utilities, Options.
// Picking a prop closes the menu and hands the player the tool gun loaded with that prop.
// Closes with Q, Esc, the buttons at the end of either tab row, or a click on the backdrop.
import { WINDS } from './airphys.js';
import { SIZES } from './crowd.js';
import { GORE } from './gore.js';
import { LOOKS, RATES, lookOf } from './perf.js';
import * as THREE from 'three';
import { ARCHETYPES, NPC_CATEGORIES, buildCharacter, isUnlocked, redeemCode } from './characters.js';
import { WEAPONS, WEAPON_ORDER, WEAPON_CATS, buildWeaponModel } from './weapons.js';
import { propTypes, makeProp, ragNames } from './map.js';
import { assetIcon, assetMaterial } from './assets.js';
import { vehicleItems } from './vehicles.js';
import { CAR_ICONS } from './caricons.js';
import { ICONS as VEHICLE_ICONS } from './vehicleicons.js';
import { AIR_ICONS } from './airicons.js';
import { LiveryPane } from './liveryui.js';
import { TOOL_DEFS, TOOL_CATS, GLOW_PRESETS } from './tools.js';

const ICON_WRENCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 6.5a5 5 0 0 1-6.6 4.7L6 19.6a2 2 0 0 1-2.8-2.8l8.4-8.4A5 5 0 0 1 17.5 3l-3 3 .5 3 3 .5 3-3z" fill="currentColor"/></svg>';

const ICON_SAVED = '<svg class="saved" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.500l3.200 7 7.600.8-5.700 5.100 1.600 7.500L12 18l-6.700 3.900 1.600-7.500L1.200 9.300l7.600-.8z" fill="currentColor"/></svg>';

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function envForRenderer(renderer) {
  const s = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; void main(){ float h = vP.y; vec3 c = mix(vec3(0.35,0.32,0.3), vec3(0.85,0.9,1.0), smoothstep(-0.4, 0.8, h)); gl_FragColor = vec4(c, 1.0); }',
  }));
  s.add(sky);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4) }));
  panel.position.set(-3, 5, 4);
  panel.lookAt(0, 0, 0);
  s.add(panel);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.04);
  pm.dispose();
  return rt.texture;
}
function weaponTip(W) {
  if (W.art) return W.art === 'spray' ? 'Take the cap off, shake, hold fire to spray' : W.art === 'marker' ? 'Take the cap off, hold fire to draw' : 'Take the cap off, hold fire to squeeze: it drips';
  if (W.melee) return `Melee · ${W.E} J per swing${W.alt ? ' · aim button uses the claw' : ''}`;
  const bits = [`${W.cat}`, `${W.cap} rounds`, W.auto ? `${W.rpm} rpm automatic` : 'semi / manual'];
  if (W.pellets > 1) bits.push(`${W.pellets} pellets`);
  return bits.join(' · ');
}

/** Item catalogues for the left window, one per tab. */
const MADE_OF = { wood: 'Wood', metal: 'Metal', concrete: 'Stone and Concrete', plastic: 'Plastic', rubber: 'Rubber', glass: 'Glass', flesh: 'Organic', cloth: 'Cloth', fabric: 'Cloth', food: 'Food', paper: 'Paper and Card', cardboard: 'Paper and Card', ceramic: 'Ceramic', bouncy: 'Rubber', leather: 'Leather' };
/** The size part of a building part's name, for the corner of its tile. */
const sizeOf = (n) => { const m = n.match(/(\d[\d.]* x [\d.]+(?: x [\d.]+)?$)|(\d+ x \d+ cm, .*$)|(\d[\d.]* (?:cm|mm|m)(?: x [\d.]+ (?:cm|m))?$)|(\d+ Teeth$)|(M\d+$)|(\d+$)/); return m ? m[0].replace(/ x /g, '×').replace(/ (cm|mm|m)\b/g, '$1').replace(' Teeth', 'T') : ''; };
let RAGS = null;
const ragItems = () => { if (!RAGS) { for (const a of ARCHETYPES) ragNames.set(a.id, a.name); RAGS = ARCHETYPES.filter((a) => !a.locked).map((a) => ({ id: 'rag:' + a.id, name: a.name, cat: 'Ragdolls', sec: a.cat, thumb: 'npcs:' + a.id, tip: 'Posable ragdoll · freeze any limb with the physics gun' })); } return RAGS; };
const CACHE = {};
let saved = () => [];
/** Where the saved characters come from. */
export function savedFriends(f) { saved = f; }
export function forgetCatalogue(all = false) { delete CACHE.npcs; if (all) for (const k in CACHE) delete CACHE[k]; }
export function catalogue(tab) {
  const n = propTypes().length; if (CACHE[tab] && CACHE[tab].n === n) return CACHE[tab];
  const c = makeCatalogue(tab); c.n = n; return CACHE[tab] = c;
}
function makeCatalogue(tab) {
  const tip = (p) => `${p.cat}${p.sec ? ` · ${p.sec}` : ''}${p.mass ? ` · ${p.mass} kg` : ''} · click to load the tool gun`;
  if (tab === 'browse') {
    const items = propTypes().map((p) => ({ id: p.id, name: p.name, cat: MADE_OF[p.phys] || 'Other', sec: p.part ? `${p.sec}` : p.cat, icon: assetIcon(p.id), part: p.part, tip: tip(p) }));
    return { cats: [...new Set(items.map((i) => i.cat))], items };
  }
  if (tab === 'props' || tab === 'entities') {
    const all = propTypes().filter((p) => !!p.entity === (tab === 'entities'));
    const items = all.map((p) => ({ id: p.id, name: p.name, cat: p.cat, sec: p.sec, icon: assetIcon(p.id), part: p.part, tip: tip(p) }));
    if (tab === 'props') items.push(...ragItems());
    return { cats: [...new Set(items.map((p) => p.cat))], items };
  }
  if (tab === 'vehicles') { const items = vehicleItems().map((v) => ({ ...v, icon: VEHICLE_ICONS[v.id] || CAR_ICONS[v.id] || AIR_ICONS[v.id] })); return { cats: [...new Set(items.map((v) => v.cat))], items }; }
  if (tab === 'npcs') { const F = saved().map((s) => ({ id: 'friend:' + s.id, name: s.name, cat: 'My Friends', thumb: `npcs:${s.arch}`, tip: `${s.best ? 'Best friend' : s.friend ? 'Friend' : 'Saved character'} · click to bring them here` })).reverse(); return { cats: F.length ? ['My Friends', ...NPC_CATEGORIES] : NPC_CATEGORIES, items: [...F, ...ARCHETYPES.filter((a) => isUnlocked(a.id)).map((a) => ({ id: a.id, name: a.name, cat: a.cat, tip: a.cat === 'Main' ? 'Main character · default player model' : `${a.cat} · balancing ragdoll NPC`, main: a.cat === 'Main' }))] }; }
  return { cats: WEAPON_CATS, items: WEAPON_ORDER.map((id) => ({ id, name: WEAPONS[id].name, cat: WEAPONS[id].cat, tip: WEAPONS[id].tool ? 'Tool' : weaponTip(WEAPONS[id]), bench: !!WEAPONS[id].needsAssembly, tool: !!WEAPONS[id].tool })) };
}
const TAB_LABEL = { props: 'Props', browse: 'Materials', npcs: 'NPCs', weapons: 'Weapons', entities: 'Entities', vehicles: 'Vehicles' };

/** Right-window sidebar sections per tab: [header] rows, then [key, label] rows. */
const RIGHT = {
  post: [['Post Processing'], ['colormod', 'Colour Modify'], ['ppfx', 'Effects']],
  utilities: [['Player'], ['model', 'Model'], ['physgun', 'Physics Gun'], ['loadout', 'Loadout'], ['World'], ['cleanup', 'Cleanup']],
  options: [['Player'], ['view', 'View'], ['Simulation'], ['time', 'Time'], ['ai', 'NPC Behaviour'], ['About'], ['credits', 'Sound Credits']],
};
const PP_PRESETS = [
  ['none', 'Normal', ''], ['bw', 'Black & White', 'grayscale(1) contrast(1.1)'], ['sepia', 'Old Film', 'sepia(0.85) contrast(1.1) brightness(0.95)'],
  ['warm', 'Warm', 'sepia(0.25) saturate(1.3) hue-rotate(-8deg)'], ['cold', 'Cold', 'saturate(0.8) hue-rotate(18deg) brightness(1.03)'],
  ['night', 'Night Vision', 'grayscale(1) sepia(1) hue-rotate(60deg) saturate(4) brightness(1.15) contrast(1.2)'], ['vivid', 'Vivid', 'saturate(1.8) contrast(1.15)'],
  ['invert', 'Inverted', 'invert(1) hue-rotate(180deg)'],
];

/** A small swatch for a material choice: its baked texture tinted by its colour. */
const swatchCache = {};
function materialSwatch(key) {
  if (swatchCache[key] !== undefined) return swatchCache[key];
  const m = assetMaterial(key);
  let url = '';
  if (m) {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const x = c.getContext('2d');
      const col = '#' + m.color.getHexString(THREE.SRGBColorSpace);
      x.fillStyle = col; x.fillRect(0, 0, 64, 64);
      const img = m.map && m.map.image;
      if (img && (img.width || img.videoWidth)) {
        x.globalCompositeOperation = 'multiply';
        x.drawImage(img, 0, 0, Math.min(img.width, 256), Math.min(img.height, 256), 0, 0, 64, 64);
        x.globalCompositeOperation = 'source-over';
      }
      if (m.emissive && m.emissive.getHex()) { x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(0, 0, 64, 64); }
      if (m.metalness > 0.6) { const g = x.createLinearGradient(0, 0, 64, 64); g.addColorStop(0, 'rgba(255,255,255,.45)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.3)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
      url = c.toDataURL('image/png');
    } catch (err) { url = ''; }
  }
  swatchCache[key] = url;
  return url;
}
const hexToHsl = (hex) => { const c = new THREE.Color(hex); const o = {}; c.getHSL(o, THREE.SRGBColorSpace); return o; };

export class SpawnMenu {
  constructor(game, h) {
    this.game = game;
    this.h = h;
    this.el = document.getElementById('spawnmenu');
    this.isOpen = false;
    this.tab = 'props';
    this.cat = { props: 'All', browse: 'All', npcs: 'All', weapons: 'All', entities: 'All', vehicles: 'All' };
    this.query = '';
    this.sort = { by: 'count', dir: -1 };
    this.last = null;
    try { this.saved = new Set(JSON.parse(localStorage.getItem('sm-saved') || '[]')); this.view = localStorage.getItem('sm-view') || 'small'; } catch (err) { this.saved = new Set(); this.view = 'small'; }
    this.rtab = 'tools';
    this.rsel = { tools: game.settings.tool || 'spawner', post: 'colormod', utilities: 'physgun', options: 'view' };
    this.pp = { bri: 100, con: 100, sat: 100, hue: 0, preset: 'none' };
    this.thumbs = {};
    this.ws = null;
    this.build();
  }

  build() {
    this.catList = document.getElementById('cat-list');
    this.grid = document.getElementById('sm-grid');
    this.crumb = document.getElementById('sm-crumb');
    this.search = document.getElementById('sm-search');
    this.rcatList = document.getElementById('rcat-list');
    this.pmGrid = document.getElementById('pm-grid');
    this.tip = document.getElementById('sm-tip');

    this.el.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => { this.game.audio.ui(); this.setTab(t.dataset.tab); }));
    this.el.querySelectorAll('[data-rtab]').forEach((t) => t.addEventListener('click', () => { this.game.audio.ui(); this.setRTab(t.dataset.rtab); }));
    this.el.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); this.h.onClose(); }));
    document.getElementById('spawn-close').addEventListener('click', () => this.h.onClose());

    this.catList.addEventListener('click', (e) => {
      const li = e.target.closest('li[data-cat]');
      if (!li) return;
      this.game.audio.ui();
      this.cat[this.tab] = li.dataset.cat;
      this.query = ''; this.search.value = '';
      this.renderLeft();
    });
    for (const by of ['name', 'count']) {
      document.getElementById(`sort-${by}`).addEventListener('click', () => {
        this.game.audio.ui();
        this.sort = this.sort.by === by ? { by, dir: -this.sort.dir } : { by, dir: by === 'name' ? 1 : -1 };
        this.renderLeft();
      });
    }
    this.el.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { this.game.audio.ui(); this.setView(b.dataset.view); }));
    this.setView(this.view);
    document.getElementById('sm-save').addEventListener('click', () => { this.game.audio.ui(); if (this.last) this.toggleSaved(this.last); });
    document.getElementById('sm-clear').addEventListener('click', () => { this.game.audio.ui(); this.query = ''; this.search.value = ''; this.renderGrid(); });
    document.getElementById('sm-find').addEventListener('click', () => { this.game.audio.ui(); this.game.finder.open(this.query); });
    document.getElementById('sm-refresh').addEventListener('click', () => { this.game.audio.ui(); this.query = ''; this.search.value = ''; this.cat[this.tab] = 'All'; this.renderLeft(); this.grid.scrollTop = 0; this.catList.scrollTop = 0; });
    this.search.addEventListener('input', () => { this.query = this.search.value.trim().toLowerCase(); this.renderGrid(); });
    this.search.addEventListener('keydown', (e) => {
      // Typing in the search box must not trigger game hotkeys, but Esc still closes the menu.
      if (e.code === 'Escape') { if (this.search.value) { this.search.value = ''; this.query = ''; this.renderGrid(); } else this.h.onClose(); }
      e.stopPropagation();
    });

    this.grid.addEventListener('click', (e) => {
      const b = e.target.closest('.tile');
      if (!b) return;
      const { kind, id } = b.dataset, w = kind === 'weapons' && WEAPONS[id];
      if (!w || (w.needsAssembly && !this.game.weapons.unlocked[id])) this.game.audio.ui();
      this.last = `${kind}:${id}`;
      if (kind === 'weapons') this.h.onWeapon(id);
      else if (kind === 'npcs') this.h.onNPC(id);
      else if (kind === 'vehicles') this.h.onVehicle(id);
      else if (kind === 'props' || kind === 'browse' || kind === 'entities') this.h.onProp(id);
      b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse');
    });
    this.grid.addEventListener('contextmenu', (e) => {
      const b = e.target.closest('.tile');
      if (!b) return;
      e.preventDefault();
      this.game.audio.ui();
      this.toggleSaved(`${b.dataset.kind}:${b.dataset.id}`);
    });
    const hideTip = () => { this.tip.style.display = 'none'; };
    this.el.addEventListener('pointermove', (e) => {
      const t = e.pointerType === 'mouse' && e.target.closest('[data-tip]');
      if (!t) { hideTip(); return; }
      this.tip.innerHTML = t.dataset.tip;
      this.tip.style.display = 'block';
      const w = this.tip.offsetWidth, hgt = this.tip.offsetHeight;
      this.tip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - w - 6)}px`;
      this.tip.style.top = `${Math.min(e.clientY + 18, window.innerHeight - hgt - 6)}px`;
    });
    this.el.addEventListener('pointerleave', hideTip);
    this.el.addEventListener('pointerdown', hideTip);

    this.rcatList.addEventListener('click', (e) => {
      const li = e.target.closest('li[data-rsec]');
      if (!li) return;
      if (this.rtab !== 'tools') this.game.audio.ui();
      this.rsel[this.rtab] = li.dataset.rsec;
      if (this.rtab === 'tools') this.h.onTool(li.dataset.rsec);
      this.renderRight();
    });
    this.toolPane = document.getElementById('tool-pane');
    this.toolPane.addEventListener('input', (e) => this.toolInput(e));
    this.toolPane.addEventListener('change', (e) => this.toolInput(e));
    this.toolPane.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tchoice]');
      if (!b) return;
      this.game.audio.ui();
      this.h.onToolSetting(this.rsel.tools, b.dataset.tchoice, b.dataset.v);
      this.renderToolPane();
    });
    this.buildGlow();
    this.buildPost();
    this.pmGrid.innerHTML = [...ARCHETYPES].sort((a, b) => !!b.locked - !!a.locked).map((a) => `<button class="pm${isUnlocked(a.id) ? '' : ' locked'}" data-pm="${a.id}" data-tip="<b>${esc(a.name)}</b>${isUnlocked(a.id) ? 'Use as player model' : 'Locked · beat this character in RP mode, or enter its code'}"><span class="thumb" data-need="pm:${a.id}"></span></button>`).join('');
    this.pmGrid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pm]');
      if (!b) return; this.game.audio.ui();
      if (!isUnlocked(b.dataset.pm)) { this.game.ui.toast('Locked. Beat this character as the boss of RP mode, or enter its code below.', 3500); document.getElementById('pm-code').focus(); return; }
      this.h.onPlayerModel(b.dataset.pm); this.markPM(b.dataset.pm);
    });
    const code = document.getElementById('pm-code'), redeem = async () => {
      const a = code.value.trim() && await redeemCode(code.value); if (!a) { if (code.value.trim()) this.game.ui.toast('That code does not open anything.'); return; }
      code.value = ''; code.blur(); this.pmGrid.querySelector(`[data-pm="${a.id}"]`).classList.remove('locked'); forgetCatalogue(); this.h.onPlayerModel(a.id); this.markPM(a.id); this.game.ui.toast(`${a.name} unlocked`, 3000);
    };
    document.getElementById('pm-redeem').addEventListener('click', redeem); code.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') redeem(); });

    const fov = document.getElementById('opt-fov');
    const fovV = document.getElementById('opt-fov-v');
    fov.addEventListener('input', () => { fovV.textContent = `${fov.value}°`; this.h.onFov(+fov.value); });
    const sm = document.getElementById('opt-slow');
    const smV = document.getElementById('opt-slow-v');
    sm.addEventListener('input', () => { smV.textContent = `${(+sm.value).toFixed(2)}x`; this.h.onSlow(+sm.value); });
    const sens = document.getElementById('opt-sens');
    const sensV = document.getElementById('opt-sens-v');
    sens.addEventListener('input', () => { sensV.textContent = (+sens.value).toFixed(1); this.h.onSens(+sens.value); });
    { const w = document.getElementById('opt-wind'), v = document.getElementById('opt-wind-v'); w.addEventListener('input', () => { v.textContent = WINDS[+w.value][0]; this.h.onWind(+w.value); }); }
    { const q = document.getElementById('opt-qual'), r = document.getElementById('opt-fps'); q.addEventListener('input', () => { document.getElementById('opt-qual-v').textContent = LOOKS[+q.value][1]; this.h.onLook('quality', LOOKS[+q.value][0]); }); r.addEventListener('input', () => { document.getElementById('opt-fps-v').textContent = RATES[+r.value][1]; this.h.onLook('fps', RATES[+r.value][0]); }); }
    { const w = document.getElementById('opt-crowd'), v = document.getElementById('opt-crowd-v'); w.addEventListener('input', () => { v.textContent = SIZES[+w.value][0]; this.h.onCrowd(+w.value); }); const b = document.getElementById('opt-gore'), t = document.getElementById('opt-gore-v'); b.addEventListener('input', () => { t.textContent = GORE[+b.value][0]; this.h.onGore(+b.value); }); }
    document.getElementById('opt-wander').addEventListener('change', (e) => this.h.onToggle('npcWander', e.target.checked));
    document.getElementById('opt-cross').addEventListener('change', (e) => this.h.onToggle('crosshair', e.target.checked)); document.getElementById('opt-voices').addEventListener('change', (e) => this.h.onToggle('voices', e.target.checked));
    document.getElementById('opt-flee').addEventListener('change', (e) => this.h.onToggle('npcFlee', e.target.checked));
    document.getElementById('opt-destroy').addEventListener('change', (e) => this.h.onToggle('destruction', e.target.checked));
    document.getElementById('opt-pdmg').addEventListener('change', (e) => this.h.onToggle('playerDamage', e.target.checked));
    document.getElementById('opt-retfire').addEventListener('change', (e) => this.h.onToggle('npcReturnFire', e.target.checked));
    for (const [id, fn] of [['btn-decals', 'onClearDecals'], ['btn-gore', 'onGoreTest'], ['btn-ragdolls', 'onClearRagdolls'], ['btn-npcs', 'onRemoveNPCs'], ['btn-props', 'onClearProps'], ['btn-ammo', 'onRefill'], ['btn-reset', 'onReset'], ['btn-constraints', 'onClearConstraints'], ['btn-physgun', 'onPhysgun'], ['btn-toolgun', 'onToolgun']]) {
      document.getElementById(id).addEventListener('click', () => { this.game.audio.ui(); if (this.h[fn]) this.h[fn](); });
    }
    this.setTab(this.tab);
    this.setRTab(this.rtab);
    this.syncOptions();
  }

  // ---------------- left window
  setTab(t) {
    this.tab = t;
    this.el.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    this.query = ''; this.search.value = '';
    this.search.setAttribute('aria-label', `Search ${TAB_LABEL[t].toLowerCase()}`);
    this.renderLeft();
  }

  /** Tile size: dense icons only, or fewer, larger tiles with their names. */
  setView(v) {
    this.view = v === 'big' ? 'big' : 'small';
    this.grid.classList.toggle('big', this.view === 'big');
    this.el.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === this.view));
    try { localStorage.setItem('sm-view', this.view); } catch (err) { /* storage unavailable */ }
  }

  toggleSaved(key) {
    if (this.saved.has(key)) this.saved.delete(key); else this.saved.add(key);
    try { localStorage.setItem('sm-saved', JSON.stringify([...this.saved])); } catch (err) { /* storage unavailable */ }
    this.renderLeft();
  }

  isSaved(id) { return this.saved.has(`${this.tab}:${id}`); }

  renderLeft() {
    const { cats, items } = catalogue(this.tab);
    const nSaved = items.filter((i) => this.isSaved(i.id)).length;
    if (this.cat[this.tab] === 'Saved' && !nSaved) this.cat[this.tab] = 'All';
    const sel = this.cat[this.tab];
    const rows = cats.map((c) => [c, items.filter((i) => i.cat === c).length]);
    const { by, dir } = this.sort;
    rows.sort((a, b) => (by === 'name' ? a[0].localeCompare(b[0]) * dir : (a[1] - b[1]) * dir || a[0].localeCompare(b[0])));
    for (const k of ['name', 'count']) { const b = document.getElementById(`sort-${k}`); b.className = by === k ? (dir > 0 ? 'asc' : 'desc') : ''; }
    const row = (key, label, n) => `<li data-cat="${esc(key)}"${sel === key ? ' class="sel"' : ''}><span>${esc(label)}</span><span class="cnt">${n}</span></li>`;
    this.catList.innerHTML = row('All', `All ${TAB_LABEL[this.tab]}`, items.length) + (nSaved ? row('Saved', 'Saved', nSaved) : '') + rows.map(([c, n]) => row(c, c, n)).join('');
    this.renderGrid();
  }

  /** In an aircraft or pointing at one: where a new character should sit. */
  seats() {
    const el = this.seatEl ||= document.getElementById('sm-seat'), C = this.game.crew, T = this.tab === 'npcs' && this.isOpen && C ? C.target() : null, L = T ? C.places(T.q) : []; if (!T || (!L.length && !T.in)) { el.hidden = true; this.seatQ = null; if (C) C.mode = null; return; }
    if (this.seatQ !== T.q) { this.seatQ = T.q; C.mode = null; } const free = !T.in || (T.q.onG !== false && !this.game.vehicles.driving), now = C.mode && (C.mode === 'ground' || L.some((p) => p[0] === C.mode)) ? C.mode : T.in && L.length ? L[0][0] : 'ground'; if (C.mode && C.mode !== now) C.mode = null;
    el.hidden = false; el.textContent = ''; const h = document.createElement('span'); h.textContent = T.q.def.name; el.append(h); for (const [k, n, c] of [...L, ...(free ? [['ground', 'On the ground', 0]] : [])]) { const b = document.createElement('button'); b.type = 'button'; b.dataset.seat = k; b.className = k === now ? 'on' : ''; b.textContent = c > 1 ? `${n} (${c})` : n; b.setAttribute('aria-pressed', k === now); b.onclick = () => { this.game.audio.ui(); C.mode = k; this.seats(); }; el.append(b); } if (!L.length) { const s = document.createElement('i'); s.textContent = 'Every seat is taken'; el.append(s); }
  }
  renderGrid() {
    this.seats();
    const { items } = catalogue(this.tab);
    const sel = this.cat[this.tab];
    const q = this.query;
    const list = items.filter((i) => (q ? i.name.toLowerCase().includes(q) || i.cat.toLowerCase().includes(q) || (i.sec && i.sec.toLowerCase().includes(q)) : sel === 'All' || (sel === 'Saved' ? this.isSaved(i.id) : i.cat === sel)));
    this.crumb.textContent = q ? `${list.length} found` : '';
    if (!list.length) { this.grid.innerHTML = `<div class="empty-note">Nothing matches that search.${q && (this.tab === 'props' || this.tab === 'browse' || this.tab === 'entities') ? '<br><button type="button" class="find-it">Look for it on eBay or Google</button>' : ''}</div>`; const b = this.grid.querySelector('.find-it'); if (b) b.onclick = () => this.game.finder.open(q); return; }
    // plain text headings between the groups: sections inside a category, categories in the full list
    const head = q || sel === 'Saved' ? null : sel === 'All' ? (i) => i.cat : (i) => i.sec || null;
    if (head) { const order = new Map(); for (const i of list) { const h = head(i); if (!order.has(h)) order.set(h, order.size); } if (order.size > 1) list.sort((a, b) => order.get(head(a)) - order.get(head(b))); }
    let lastHead = null;
    const cells = list.map((i) => {
      let pre = ''; if (head) { const h = head(i); if (h && h !== lastHead) pre = `<h6 class="sech">${esc(h)}</h6>`; lastHead = h; }
      const key = i.thumb || (this.tab === 'npcs' || this.tab === 'weapons' ? `${this.tab}:${i.id}` : `props:${i.id}`);
      const url = i.icon || this.thumbs[key];
      const img = url ? ` style="background-image:url(${url})"` : '';
      const tip = `<b>${esc(i.name)}</b>${esc(i.tip)}${i.bench ? '<br>Assemble on the workbench first' : ''}`;
      const data = this.tab === 'npcs' ? `data-npc="${i.id}"` : this.tab === 'weapons' ? `data-weapon="${i.id}"` : `data-prop="${i.id}"`;
      const cls = this.tab === 'props' || this.tab === 'browse' || this.tab === 'entities' || this.tab === 'vehicles' ? (this.game.tools && this.game.tools.spawnKind === i.id ? ' sel' : '') : '';
      return `${pre}<button class="tile${cls}" data-kind="${this.tab}" data-id="${i.id}" ${data} data-tip="${esc(tip)}" aria-label="${esc(i.name)}"><span class="thumb"${url ? img : ` data-need="${esc(key)}"`}></span><span class="nm">${esc(i.name)}</span>${i.part ? `<span class="sz">${esc(sizeOf(i.name))}</span>` : ''}${i.bench ? `<span class="badge">${ICON_WRENCH}<b>BENCH</b></span>` : ''}${i.main ? '<span class="badge main"><b>MAIN</b></span>' : ''}${this.isSaved(i.id) ? ICON_SAVED : ''}</button>`;
    }), STEP = this.game.isMobile ? 36 : 90, turn = this.turn = (this.turn || 0) + 1; let at = STEP; this.grid.innerHTML = cells.slice(0, STEP).join('');
    // the rest of a long list follows a handful at a time, so opening the menu does not hold the game up
    const more = () => { if (turn !== this.turn || at >= cells.length) return; this.grid.insertAdjacentHTML('beforeend', cells.slice(at, at + STEP).join('')); at += STEP; if (this.tab === 'weapons' && this.ws) this.markWeapons(this.ws); this.watchThumbs(this.grid); if (at < cells.length) setTimeout(more, 8); }; if (at < cells.length) setTimeout(more, 8);
    if (this.tab === 'weapons' && this.ws) this.markWeapons(this.ws);
    this.watchThumbs(this.grid);
  }

  // ---------------- right window
  setRTab(t) {
    this.rtab = t;
    this.el.querySelectorAll('[data-rtab]').forEach((b) => b.classList.toggle('active', b.dataset.rtab === t));
    this.renderRight();
  }

  renderRight() {
    const sel = this.rsel[this.rtab];
    if (this.rtab === 'tools') {
      let html = '';
      for (const c of TOOL_CATS) {
        html += `<li class="hdr"><span>${c}</span></li>`;
        for (const t of TOOL_DEFS.filter((x) => x.cat === c)) html += `<li data-rsec="${t.id}" data-tool="${t.id}" class="${t.id === sel ? 'sel' : ''}" data-tip="<b>${esc(t.name)}</b>${esc(t.desc)}"><span>${esc(t.name)}</span></li>`;
      }
      this.rcatList.innerHTML = html;
      this.el.querySelectorAll('[data-rpane]').forEach((p) => p.classList.toggle('show', p.dataset.rpane === 'tool'));
      this.renderToolPane();
      return;
    }
    this.rcatList.innerHTML = RIGHT[this.rtab].map((r) => (r.length === 1
      ? `<li class="hdr"><span>${r[0]}</span></li>`
      : `<li data-rsec="${r[0]}" class="${r[0] === sel ? 'sel' : ''}"><span>${r[1]}</span></li>`)).join('');
    this.el.querySelectorAll('[data-rpane]').forEach((p) => p.classList.toggle('show', p.dataset.rpane === sel));
    if (sel === 'credits') this.renderCredits();
  }

  /** Who recorded the voices, and under which licence. */
  async renderCredits() {
    const ul = this.el.querySelector('#voice-credits');
    if (ul.childElementCount) return;
    const { VOICE_CREDITS } = await import('./voicedata.js');
    ul.innerHTML = VOICE_CREDITS.map(([title, by, lic, url]) => `<li><b>${esc(title)}</b><br>${esc(by)}, ${esc(lic)}<br><span>${esc(url)}</span></li>`).join('');
  }

  /** Settings pane for the selected tool, built from its settings definitions. */
  renderToolPane() {
    const id = this.rsel.tools;
    const t = TOOL_DEFS.find((x) => x.id === id);
    if (!t) { this.toolPane.innerHTML = ''; return; }
    if (id === 'livery') { (this.liv ||= new LiveryPane(this.game)).mount(this.toolPane); return; }
    const cur = this.game.settings.tools[id] || {};
    let html = `<h5>${esc(t.name)}</h5><p class="note">${esc(t.desc)}</p><div class="hint">${esc(t.hint).replace(/ {3}/g, '\n')}</div>`;
    if (id === 'spawner') {
      const kind = this.game.tools ? this.game.tools.spawnKind : null;
      const p = propTypes().find((x) => x.id === kind);
      const icon = kind && assetIcon(kind);
      html += `<div class="sel-prop"><i${icon ? ` style="background-image:url(${icon})"` : ''}></i><div><b>${esc(p ? p.name : 'No prop')}</b><br><span class="note">Pick another prop in the Props or Entities tab.</span></div></div>`;
    }
    for (const s of t.settings || []) {
      const v = cur[s.k];
      if (s.type === 'slider') {
        const dec = s.step < 0.01 ? 3 : s.step < 1 ? 2 : 0;
        html += `<div class="row"><span>${esc(s.label)}</span><b data-tval="${s.k}">${(+v).toFixed(dec)}</b></div><input type="range" data-tset="${s.k}" data-dec="${dec}" min="${s.min}" max="${s.max}" step="${s.step}" value="${v}">${s.ends ? `<div class="ends"><span>${esc(s.ends[0])}</span><span>${esc(s.ends[1])}</span></div>` : ''}`;
      } else if (s.type === 'check') {
        html += `<label class="check"><input type="checkbox" data-tset="${s.k}"${v ? ' checked' : ''}> ${esc(s.label)}</label>`;
      } else if (s.type === 'color') {
        html += `<div class="row"><span>${esc(s.label)}</span></div><div class="swatches">${['#d8342c', '#ff8a1f', '#f4d23c', '#3fb34f', '#2bb3c9', '#3d7fe0', '#7f4ad8', '#e04ab0', '#ffffff', '#9a9a9a', '#4a4a4a', '#111111'].map((c) => `<button class="sw${c === v ? ' sel' : ''}" style="background:${c}" data-tchoice="${s.k}" data-v="${c}" aria-label="${c}"></button>`).join('')}</div><div class="colorrow"><input type="color" data-tset="${s.k}" value="${v}"><span class="note" style="margin:0">Custom colour</span></div>`;
      } else if (s.type === 'choice') {
        if (s.k === 'mat') {
          html += `<div class="row"><span>${esc(s.label)}</span></div><div class="mats">${s.options.map(([k, l]) => { const sw = materialSwatch(k); return `<button class="mat${k === v ? ' sel' : ''}" data-tchoice="${s.k}" data-v="${k}"${sw ? ` style="background-image:url(${sw})"` : ''}><span>${esc(l)}</span></button>`; }).join('')}</div>`;
        } else {
          html += `<div class="row"><span>${esc(s.label)}</span></div><div class="choice">${s.options.map(([k, l]) => `<button class="gbtn${k === v ? ' on' : ''}" data-tchoice="${s.k}" data-v="${k}">${esc(l)}</button>`).join('')}</div>`;
        }
      }
    }
    this.toolPane.innerHTML = html;
  }

  toolInput(e) {
    const el = e.target.closest('[data-tset]');
    if (!el) return;
    const k = el.dataset.tset;
    const id = this.rsel.tools;
    let v;
    if (el.type === 'checkbox') { if (e.type !== 'change') return; v = el.checked; }
    else if (el.type === 'range') { v = +el.value; const out = this.toolPane.querySelector(`[data-tval="${k}"]`); if (out) out.textContent = v.toFixed(+el.dataset.dec); }
    else v = el.value;
    this.h.onToolSetting(id, k, v);
    if (el.type === 'color' && e.type === 'change') this.renderToolPane();
  }

  /** Physics gun glow colour: preset swatches, HSL sliders and a free colour picker. */
  buildGlow() {
    const sw = document.getElementById('glow-swatches');
    sw.innerHTML = GLOW_PRESETS.map((c) => `<button class="sw" style="background:${c}" data-glow="${c}" aria-label="Glow ${c}"></button>`).join('');
    sw.addEventListener('click', (e) => { const b = e.target.closest('[data-glow]'); if (b) { this.game.audio.ui(); this.setGlow(b.dataset.glow); } });
    const H = document.getElementById('glow-h'), S = document.getElementById('glow-s'), L = document.getElementById('glow-l');
    const fromSliders = () => {
      const c = new THREE.Color().setHSL(+H.value / 360, +S.value / 100, +L.value / 100 * 0.62, THREE.SRGBColorSpace);
      this.setGlow('#' + c.getHexString(THREE.SRGBColorSpace), true);
    };
    for (const el of [H, S, L]) el.addEventListener('input', fromSliders);
    const pick = document.getElementById('glow-pick');
    pick.addEventListener('input', () => this.setGlow(pick.value));
  }

  setGlow(hex, fromSliders = false) {
    this.h.onGlow(hex);
    this.syncGlow(hex, fromSliders);
  }

  syncGlow(hex, fromSliders = false) {
    const H = document.getElementById('glow-h'), S = document.getElementById('glow-s'), L = document.getElementById('glow-l');
    if (!fromSliders) {
      const o = hexToHsl(hex);
      H.value = Math.round(o.h * 360); S.value = Math.round(o.s * 100); L.value = Math.round(Math.min(100, o.l / 0.62 * 100));
    }
    document.getElementById('glow-h-v').textContent = H.value;
    document.getElementById('glow-s-v').textContent = `${S.value}%`;
    document.getElementById('glow-l-v').textContent = `${L.value}%`;
    document.getElementById('glow-pick').value = hex;
    const bar = document.querySelector('#glow-preview i');
    bar.style.background = `linear-gradient(90deg, ${hex}00, ${hex} 20%, #fff 50%, ${hex} 80%, ${hex}00)`;
    bar.style.boxShadow = `0 0 10px 3px ${hex}, 0 0 22px 6px ${hex}88`;
    document.querySelectorAll('#glow-swatches .sw').forEach((b) => b.classList.toggle('sel', b.dataset.glow.toLowerCase() === hex.toLowerCase()));
  }

  /** Post processing: CSS filters on the game canvas (no extra render passes). */
  buildPost() {
    const bind = (k, fmt) => {
      const el = document.getElementById(`pp-${k}`), out = document.getElementById(`pp-${k}-v`);
      el.addEventListener('input', () => { this.pp[k] = +el.value; out.textContent = fmt(+el.value); this.applyPost(); });
    };
    bind('bri', (v) => `${v}%`); bind('con', (v) => `${v}%`); bind('sat', (v) => `${v}%`); bind('hue', (v) => `${v}`);
    const pr = document.getElementById('pp-presets');
    pr.innerHTML = PP_PRESETS.map(([k, l]) => `<button class="gbtn${k === 'none' ? ' on' : ''}" data-pp="${k}">${l}</button>`).join('');
    pr.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pp]');
      if (!b) return;
      this.game.audio.ui();
      this.pp.preset = b.dataset.pp;
      pr.querySelectorAll('[data-pp]').forEach((x) => x.classList.toggle('on', x === b));
      this.applyPost();
    });
  }

  applyPost() {
    const p = this.pp;
    const preset = (PP_PRESETS.find((x) => x[0] === p.preset) || PP_PRESETS[0])[2];
    const base = [p.bri !== 100 ? `brightness(${p.bri / 100})` : '', p.con !== 100 ? `contrast(${p.con / 100})` : '', p.sat !== 100 ? `saturate(${p.sat / 100})` : '', p.hue ? `hue-rotate(${p.hue}deg)` : ''].join(' ');
    const f = `${base} ${preset}`.trim();
    if (this.game.renderer) this.game.renderer.domElement.style.filter = f;
  }

  /** Refresh the tool pane when a tool changes a setting itself (colour picker on right click). */
  refreshTool() { if (this.isOpen && this.rtab === 'tools') this.renderToolPane(); }

  syncOptions() {
    const s = this.game.settings;
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    set('opt-fov', s.fov);
    set('opt-slow', s.slowmo);
    { const [q, r] = lookOf(s.quality, s.fps); set('opt-qual', q); document.getElementById('opt-qual-v').textContent = LOOKS[q][1]; set('opt-fps', r); document.getElementById('opt-fps-v').textContent = RATES[r][1]; }
    set('opt-sens', s.sens); set('opt-wind', s.wind ?? 1); document.getElementById('opt-wind-v').textContent = WINDS[s.wind ?? 1][0]; set('opt-gore', s.gore ?? 3); document.getElementById('opt-gore-v').textContent = GORE[s.gore ?? 3][0]; set('opt-crowd', s.crowd ?? 3); document.getElementById('opt-crowd-v').textContent = SIZES[s.crowd ?? 3][0];
    document.getElementById('opt-fov-v').textContent = `${s.fov}°`;
    document.getElementById('opt-slow-v').textContent = `${s.slowmo.toFixed(2)}x`;
    document.getElementById('opt-sens-v').textContent = s.sens.toFixed(1);
    document.getElementById('opt-wander').checked = s.npcWander;
    document.getElementById('opt-flee').checked = s.npcFlee; document.getElementById('opt-cross').checked = s.crosshair !== false; document.getElementById('opt-voices').checked = s.voices !== false;
    document.getElementById('opt-destroy').checked = s.destruction !== false;
    document.getElementById('opt-pdmg').checked = s.playerDamage;
    document.getElementById('opt-retfire').checked = s.npcReturnFire;
    this.markPM(s.playerModel);
    this.syncGlow(s.physColor || '#4ac8ff');
  }

  markPM(id) {
    this.pmGrid.querySelectorAll('.pm').forEach((b) => b.classList.toggle('sel', b.dataset.pm === id));
    const a = ARCHETYPES.find((x) => x.id === id);
    document.getElementById('pm-name').textContent = a ? a.name : '';
  }

  markWeapons(ws) {
    this.ws = ws;
    this.grid.querySelectorAll('[data-weapon]').forEach((b) => {
      const id = b.dataset.weapon;
      b.classList.toggle('sel', ws.cur === id);
      const badge = b.querySelector('.badge b');
      if (badge) badge.textContent = ws.unlocked[id] ? 'ASSEMBLED' : 'BENCH';
    });
  }

  open() {
    this.isOpen = true;
    this.el.classList.add('show');
    this.syncOptions();
    if (this.game.tools && this.rsel.tools !== this.game.tools.tool) { this.rsel.tools = this.game.tools.tool; }
    if (this.rtab === 'tools') this.renderRight();
    if (this.tab !== 'npcs' && this.tab !== 'weapons') this.renderGrid();
    if (this.ws) this.markWeapons(this.ws);
    this.seats();
  }

  close() {
    this.isOpen = false;
    this.el.classList.remove('show');
    this.tip.style.display = 'none';
    if (document.activeElement && this.el.contains(document.activeElement)) document.activeElement.blur();
  }

  /* Pictures are drawn when a tile first scrolls into view, a few per frame, so neither loading
     nor opening a long category has to wait for a thousand of them. */
  watchThumbs(root) {
    if (!this.io) this.io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { this.io.unobserve(e.target); this.want.push(e.target); this.pump(); } }, { rootMargin: '120px' });
    this.want ||= []; if (root === this.grid) this.want = this.want.filter((el) => el.isConnected);
    for (const el of root.querySelectorAll('.thumb[data-need]')) this.io.observe(el);
  }
  pump() { if (this.pumping || !this.want.length) return; this.pumping = true; requestAnimationFrame(() => { this.pumping = false; const t0 = performance.now(); while (this.want.length && performance.now() - t0 < 9) { const el = this.want.shift(); if (!el.isConnected || !el.dataset.need) continue; const url = this.thumb(el.dataset.need); if (url) { el.style.backgroundImage = `url(${url})`; delete el.dataset.need; } } this.pump(); }); }
  studio() {
    if (this.st !== undefined) return this.st; const S = 160; let r; try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch (err) { return (this.st = null); }
    r.setPixelRatio(1); r.setSize(S, S, false); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.setClearColor(0x000000, 0);
    r.domElement.addEventListener('webglcontextlost', () => { this.st = undefined; });
    const scene = new THREE.Scene(); scene.environment = envForRenderer(r); scene.add(new THREE.HemisphereLight('#eaf1ff', '#5a4636', 1.2)); const key = new THREE.DirectionalLight('#fff2e0', 2.2); key.position.set(-2, 3, 4); scene.add(key); const rim = new THREE.DirectionalLight('#bcd6ff', 1.0); rim.position.set(3, 1, -3); scene.add(rim);
    return (this.st = { r, scene, cam: new THREE.PerspectiveCamera(28, 1, 0.01, 50) });
  }
  thumb(key) {
    if (this.thumbs[key]) return this.thumbs[key]; const st = this.studio(); if (!st) return null; const { r, scene, cam } = st, V = (x, y, z) => new THREE.Vector3(x, y, z), n = key.indexOf(':'), kind = key.slice(0, n), id = key.slice(n + 1);
    const shot = (obj, { dir, target, size, tight }) => { scene.add(obj); obj.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(obj), c = target || box.getCenter(V(0, 0, 0)), sz = size || box.getSize(V(0, 0, 0)).length() * (tight || 1), dist = (sz / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.02; cam.near = dist * 0.02; cam.far = dist * 6; cam.updateProjectionMatrix(); cam.position.copy(c).addScaledVector(dir.normalize(), dist); cam.lookAt(c); r.render(scene, cam); scene.remove(obj); return r.domElement.toDataURL('image/png'); };
    try {
      if (kind === 'weapons') { const h = new THREE.Group(), W = WEAPONS[id], m = buildWeaponModel(id); if (W && W.art) { m.rotation.set(0, -Math.PI / 2, -0.6); const q = new THREE.Group(); q.add(m); h.add(q); this.thumbs[key] = shot(h, { dir: V(0.15, 0.1, 1), tight: 0.8 }); } else if (W && W.melee) { m.rotation.set(0, 0, -0.75); h.add(m); this.thumbs[key] = shot(h, { dir: V(0.15, 0.1, 1), tight: 0.86 }); } else { m.rotation.set(0.12, -0.42, 0.06); h.add(m); this.thumbs[key] = shot(h, { dir: V(0, 0.05, 1) }); } }
      else if (kind === 'props') { const g = makeProp(id).group, b = new THREE.Box3().setFromObject(g).getSize(V(0, 0, 0)), flat = b.y < Math.max(b.x, b.z) * 0.25; g.rotation.y = -0.6; this.thumbs[key] = shot(g, { dir: V(0.15, flat ? 1.1 : 0.55, 1), tight: flat ? 0.84 : 0.92 }); }
      else { const { root } = buildCharacter(id, 3); root.rotation.y = 0.5; this.thumbs[key] = kind === 'pm' ? shot(root, { dir: V(0.05, 0.05, 1), target: V(0, 1.6, 0), size: 0.66 }) : shot(root, { dir: V(0.1, 0.12, 1), target: V(0, 0.95, 0), size: 2.1 }); }
    } catch (err) { console.warn('thumb', key, err); this.thumbs[key] = 'data:,'; }
    return this.thumbs[key];
  }
  /** At load only the first pictures are made ready. */
  async renderThumbs(progress) {
    this.watchThumbs(this.pmGrid); const first = [...WEAPON_ORDER.slice(0, 12).map((id) => `weapons:${id}`), ...ARCHETYPES.slice(0, 12).map((a) => `npcs:${a.id}`)]; let i = 0;
    for (const k of first) { this.thumb(k); if (progress) progress(++i / first.length); await new Promise((r) => setTimeout(r, 0)); }
  }
}
