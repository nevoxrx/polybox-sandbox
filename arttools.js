// arttools.js - brush markers, spray cans and squeezers: colours, caps, shaking, squeezing and the way
// each of them puts paint down. The models come from Blender; the paint itself lives in paint.js.
import * as THREE from 'three';
import { clamp, rand } from './map.js';
import { addAsset, assetDef, assetIcon, assetMaterial, assetSpec, addMaterials, setAssetIcon, makeAssetGroup } from './assets.js';
import { Device, KINDS } from './devices.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const mm = (r) => `${+(r * 2000).toFixed(1)} mm`;

export const ART = {
  marker: { base: 'marker', sec: 'Brush Markers', item: 'Brush Marker', reach: 1.95, sizes: [['Fine', 0.0022], ['Medium', 0.0045], ['Broad', 0.0085]], size: 1, colors: [['Orange Yellow', 'f0a01e'], ['Light Orange', 'f58a55'], ['Brown', 'b5622a'], ['Burgundy', '9c1836'], ['Light Pink', 'f3a9cb'], ['Magenta Pink', 'c43f9c'], ['Purple', '6b3fa0'], ['Light Blue', '74b0df'], ['Turquoise Green', '10a58a'], ['Grey Green', '62805f'], ['Taupe', 'a8957f'], ['Dusty Pink', 'd9aea6'], ['Black', '17171a'], ['White', 'f6f6f2']] },
  spray: { base: 'spray_can', sec: 'Spray Paint', item: 'Spray Can', reach: 3.0, sizes: [['Skinny cap', 0.075], ['Standard cap', 0.135], ['Fat cap', 0.24]], size: 1, colors: [['Black', '151518'], ['White', 'f4f4f0'], ['Red', 'd8202c'], ['Wine Red', '6d1a2e'], ['Orange', 'f0701c'], ['Yellow', 'f8cf1a'], ['Green', '1f9a4c'], ['Blue', '1f56b8'], ['Violet', '6a3f9e'], ['Magenta', 'd62a86'], ['Brown', '6e4428'], ['Grey', '8d9196']] },
  squeezer: { base: 'squeezer', sec: 'Squeezers', item: 'Squeezer', reach: 1.95, sizes: [['Light press', 0.0038], ['Normal press', 0.0055], ['Hard press', 0.0080]], size: 1, colors: [['Black', '141417'], ['White', 'f5f5f2'], ['Yellow', 'fbd61c'], ['Ochre', 'e0a21c'], ['Orange', 'f47b20'], ['Coral', 'f2604e'], ['Red', 'd91f2a'], ['Magenta', 'c42484'], ['Hot Pink', 'ee3f96'], ['Light Pink', 'f6a5c6'], ['Purple', '6c3a9a'], ['Blue', '1d4fae'], ['Light Blue', '57b3e4'], ['Mint', '8fd8c0'], ['Teal Green', '0f8f7c'], ['Light Green', '7cc243'], ['Neon Green', 'b5ee2a'], ['Silver', 'b9bdc2'], ['Bronze', '8e6a35']] },
};
const RGB = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
const KEYS = ['ink', 'ink_tip', 'ink_wet'];

/** Every colour as its own thing in the spawn menu. */
export function addArt() {
  for (const [kind, K] of Object.entries(ART)) {
    const b = assetDef(K.base); if (!b) continue; b.meta.hidden = true;
    K.colors.forEach(([name, hex], i) => { const id = `${K.base}_${i}`, sp = {}; for (const k of KEYS) sp[k + '_' + hex] = { ...assetSpec(k), color: '#' + hex }; for (const s of Object.values(sp)) if ('hex' in s) s.hex = hex; addMaterials(sp); addAsset({ ...b.meta, id, name: `${K.item}, ${name}`, sec: K.sec, hidden: false, art: kind, ink: i }, () => b.parts.map((p) => ({ ...p, key: KEYS.includes(p.key) ? p.key + '_' + hex : p.key }))); for (const k of KEYS) { const m = assetMaterial(k + '_' + hex); if (m) m.color.set('#' + hex); } KINDS[id] = (s, p) => new ArtItem(s, p); });
  }
  if (assetDef('marker_set')) KINDS.marker_set = (s, p) => new ArtItem(s, p);
}
/** The red of the base picture is turned into each colour. */
export async function addArtIcons() {
  for (const K of Object.values(ART)) {
    const url = assetIcon(K.base); if (!url) continue; const im = new Image(); im.src = url; try { await im.decode(); } catch { continue; } const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const src = g.getImageData(0, 0, c.width, c.height);
    K.colors.forEach(([, hex], i) => { const [r, gg, b] = RGB(hex), d = new ImageData(new Uint8ClampedArray(src.data), c.width, c.height), D = d.data; for (let o = 0; o < D.length; o += 4) { const m = Math.min(D[o + 1], D[o + 2]), s = D[o] - m; if (s < 8) continue; const k = s / 235; D[o] = m + r * k; D[o + 1] = m + gg * k; D[o + 2] = m + b * k; } g.putImageData(d, 0, 0); setAssetIcon(`${K.base}_${i}`, c.toDataURL('image/png')); });
  }
}

/** One of them lying about: pick it up with "use". A shot can bursts. */
class ArtItem extends Device {
  constructor(s, p) { super(s, p); this.kind = 'art'; this.next = 0; }
  label() { const m = this.prop.meta; return m.art === 'set' ? 'Take marker' : m.art === 'spray' ? 'Take spray can' : m.art === 'squeezer' ? 'Take squeezer' : 'Take marker'; }
  use() { const g = this.g, m = this.prop.meta; if (m.art === 'set') { g.art.take('marker', this.next); this.next = (this.next + 1) % 12; return; } if (g.carry && g.carry.held && g.carry.held.prop === this.prop) g.carry.drop(true); g.art.take(m.art, m.ink); g.map.removeProp(this.prop); }
  soak() {}
  onBreak() {
    const m = this.prop.meta; if (this.burst || (m.art !== 'spray' && m.art !== 'squeezer')) return; this.burst = true; const g = this.g, col = RGB(ART[m.art].colors[m.ink][1]), p = this.pos.clone(), n = m.art === 'spray' ? 22 : 12; if (g.audio.ready && m.art === 'spray') { g.audio.noiseHit(p, 'highpass', 2600, 0.7, 0.7, 0.5, { sweep: 0.4 }); g.audio.noiseHit(p, 'lowpass', 600, 0.8, 0.7, 0.12); }
    for (let i = 0; i < n; i++) { const v = V(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1.2, m.art === 'spray' ? 5.5 : 2.4)); g.paint.fall(p.clone().addScaledVector(v, 0.02).add(V(0, 0.03, 0)), v, rand(0.004, 0.011), col); } if (m.art === 'spray') mist(g, p, V(), col, 14, 0.5);
  }
}
function mist(g, p, v, col, n, s) { const c = new THREE.Color().setRGB(col[0] / 255, col[1] / 255, col[2] / 255, THREE.SRGBColorSpace); for (let i = 0; i < n; i++) g.fx.smoke.spawn({ x: p.x, y: p.y, z: p.z, vx: v.x + rand(-1, 1) * s, vy: v.y + rand(-1, 1) * s, vz: v.z + rand(-1, 1) * s, life: rand(0.35, 0.8), s0: 0.02, s1: 0.12 + s * 0.6, a0: 0.16, a1: 0, drag: 2.5, grav: 0.1, color: [c.r, c.g, c.b], rotV: rand(-1, 1) }); }

/* ------------------------------------------------------------------------------------------ */
/* In the hand                                                                                 */
/* ------------------------------------------------------------------------------------------ */

/** View model with the cap, the button and the squeezable body as parts of their own. */
export function buildArt(kind) {
  const K = ART[kind], model = new THREE.Group(), inner = new THREE.Group(), g = makeAssetGroup(K.base, { shadows: false }), pieces = {}, A = {}, d = assetDef(K.base), tip = d ? d.meta.tip : [0, 0.06, 0]; inner.rotation.y = Math.PI / 2; const S = kind === 'spray' ? 1.25 : 1.4; inner.scale.setScalar(S); model.add(inner);
  for (const m of g ? g.children.slice() : []) { const k = m.userData.piece || 'body'; if (!pieces[k]) inner.add(pieces[k] = new THREE.Group()); pieces[k].add(m); }
  for (const k of ['sight', 'grip', 'support', 'muzzle', 'eject']) { const o = new THREE.Object3D(); if (k === 'grip') o.position.set(0, kind === 'spray' ? -0.040 : kind === 'marker' ? -0.050 : -0.046, 0); if (k === 'muzzle') o.position.set(...tip); inner.add(o); A[k] = o; }
  return { model, A, parts: {}, art: kind, pieces, inner, tip: V(...tip).multiplyScalar(S) };
}
export const artTool = (kind, name, short, hip) => ({ cat: 'Drawing', art: kind, name, short, build: () => buildArt(kind), hip, cap: 0, reserve: 0, rpm: 60, pellets: 1, spread: 0, adsSpread: 0, auto: true, action: 'art', reload: 'none', impulse: 0, power: 0, damage: 0, recoil: { pitch: 0, yaw: 0, kick: 0, rot: 0 }, sound: 'none', shell: 'none', adsZ: -0.4 });

const HOLD = { // resting, uncapping and writing poses: where the middle of the tool is, and how it is turned
  marker: { rest: [-0.75, 0.10, 0.50], cap: [0.055, -0.075, -0.42], capR: [-0.25, 0.1, 0.42], axis: [-0.60, 0.60, -0.53], capAt: 0.082, pull: 0.055, near: 0.36, far: 0.52 },
  squeezer: { rest: [-0.75, 0.10, 0.50], cap: [0.055, -0.075, -0.42], capR: [-0.25, 0.1, 0.42], axis: [-0.58, 0.62, -0.53], capAt: 0.074, pull: 0.045, near: 0.38, far: 0.54 },
  spray: { rest: [-0.10, 0.12, 0.10], cap: [0.065, -0.135, -0.46], capR: [0.10, 0.2, 0.18], axis: [0, 1, 0], capAt: 0.090, pull: 0.065, near: 0.4, far: 0.4 },
};

export class ArtSystem {
  constructor(game) {
    this.g = game; const s = (game.settings.art ||= {}); this.color = { marker: 7, spray: 2, squeezer: 0, ...(s.color || {}) }; this.size = { marker: 1, spray: 1, squeezer: 1, ...(s.size || {}) }; s.color = this.color; s.size = this.size;
    this.kind = null; this.open = new Set(); this.mixed = new Map(); this.off = 0; this.capT = 0; this.capDir = 0; this.touch = 0; this.press = 0; this.shakeT = 0; this.flow = 0; this.lh = V(-0.34, -0.62, -0.05); this.prev = []; this.last = null; this.pool = 0; this.load = 0; this.acc = 0; this.hint = 0; this.swap = 0; this.speed = 0; this.wasFire = false; this.lean = V(); this.buildBar();
  }
  get K() { return ART[this.kind]; }
  get idx() { return this.color[this.kind] % this.K.colors.length; }
  get rgb() { return RGB(this.K.colors[this.idx][1]); }
  get key() { return this.kind + this.idx; }
  get capOff() { return this.open.has(this.key); }
  get mix() { return this.mixed.get(this.key) || 0; }

  /* ------------------------------ selection ------------------------------ */
  equipped(def, gm) { this.lift(); this.sound(0); this.kind = def ? def.art || null : null; this.open.clear(); this.mixed.clear(); this.capT = this.capDir = this.touch = this.press = this.flow = this.shakeT = 0; document.body.classList.toggle('art-out', !!this.kind); document.body.classList.toggle('art-spray', this.kind === 'spray'); if (this.kind) { this.gm = gm; this.tint(); } this.bar(); }
  /** Taken from the floor, the box or the menu. */
  take(kind, i) { this.color[kind] = i; const w = this.g.weapons; if (w.cur === ({ marker: 'art_marker', spray: 'art_spray', squeezer: 'art_squeezer' })[kind]) { this.swap = 1; this.tint(); this.bar(); this.info(); } else w.equip('art_' + kind); if (this.g.audio.ready) this.g.audio.noiseHit(null, 'bandpass', 1900, 2, 0.2, 0.04); }
  setColor(i) { if (!this.kind) return; this.lift(); const n = this.K.colors.length; this.color[this.kind] = ((i % n) + n) % n; this.swap = 1; this.capT = this.capDir = 0; this.tint(); this.bar(); this.info(); if (this.g.audio.ready) this.g.audio.noiseHit(null, 'bandpass', 2300, 2, 0.12, 0.03); this.g.saveSettings?.(); }
  nextColor(d = 1) { this.setColor(this.idx + d); }
  nextSize() { const s = this.K.sizes; this.size[this.kind] = (this.size[this.kind] + 1) % s.length; this.info(); this.g.ui.toast(`${s[this.size[this.kind]][0]}${this.kind === 'spray' ? '' : ', ' + mm(s[this.size[this.kind]][1])}`); if (this.g.audio.ready) this.g.audio.noiseHit(null, 'bandpass', 3000, 3, 0.15, 0.02); this.g.saveSettings?.(); }
  tint() { if (!this.gm) return; const hex = this.K.colors[this.idx][1]; for (const p of Object.values(this.gm.pieces)) for (const m of p.children) { const k = m.userData.matKey; if (KEYS.includes(k)) m.material = assetMaterial(k + '_' + hex) || m.material; } }
  buildBar() { this.el = document.createElement('div'); this.el.id = 'inkbar'; (document.getElementById(this.g.isMobile ? 'touch' : 'hud') || document.body).appendChild(this.el); if (this.g.isMobile) this.el.addEventListener('pointerdown', (e) => e.stopPropagation()); this.el.addEventListener(this.g.isMobile ? 'click' : 'pointerdown', (e) => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); e.stopPropagation(); this.setColor(+b.dataset.i); } }); }
  bar() { if (!this.kind) { this.el.classList.remove('show'); return; } this.el.classList.add('show'); this.el.innerHTML = this.K.colors.map(([n, h], i) => `<button type="button" data-i="${i}" aria-label="${n}"${i === this.idx ? ' class="on"' : ''} style="--c:#${h}"></button>`).join('') + `<em>${this.K.colors[this.idx][0]}</em>`; const on = this.el.querySelector('.on'); if (on && this.g.isMobile) this.el.scrollLeft = on.offsetLeft - this.el.clientWidth / 2 + 15; }
  mode() { const s = this.K.sizes[this.size[this.kind]][0].toUpperCase(); if (this.kind === 'spray') return `${this.capOff ? s : 'CAP ON'} · ${this.mix > 0.85 ? 'MIXED' : `SHAKEN ${Math.round(this.mix * 100)}%`}`; return this.capOff ? s : 'CAP ON'; }
  info() {
    const w = this.g.weapons, el = this.g.tools && this.g.tools.hud; this.g.ui.weaponChanged(w); if (!el || !this.kind) return; const m = this.g.isMobile, sp = this.kind === 'spray', b = (t) => `<i>${t}</i>`; el.classList.add('show');
    const use = !this.capOff ? `${b(m ? 'CAP' : 'Right click')}: take the cap off` : sp && this.mix < 0.6 ? `${b(m ? 'SHAKE' : 'R')}: shake the can` : `Hold ${b(m ? 'the red button' : 'left click')}: ${sp ? 'spray' : this.kind === 'squeezer' ? 'squeeze and draw' : 'draw'}`;
    this.g.tools.tip(`<b>${this.K.colors[this.idx][0]}</b><span>${use}<br>${m ? 'SIZE: width' + (sp ? '' : '') + ' &middot; tap a colour to change' : `B: width &middot; T: colour${sp ? ' &middot; R: shake' : ''} &middot; Right click: cap`}</span>`);
  }

  /* ------------------------------ handling ------------------------------ */
  tell(t) { if (this.hint > 0) return; this.hint = 1.4; this.g.ui.toast(t); }
  cap() { if (this.capDir) return; this.lift(); this.capDir = this.capOff ? -1 : 1; this.capT = 0; this.click = false; }
  shake() { if (this.kind !== 'spray') return; this.shakeT = Math.min(1.6, this.shakeT + 0.75); }
  update(dt, input) {
    const g = this.g, a = g.audio; this.hint -= dt; this.swap = Math.max(0, this.swap - dt * 4); if (!this.kind) return; const spray = this.kind === 'spray';
    if (this.hid !== input.menu) { this.hid = input.menu; this.el.style.visibility = input.menu ? 'hidden' : ''; }
    if (!input.menu) { if (input.adsPressed) this.cap(); if (input.reload && spray) this.shake(); if (input.modeToggle) this.nextSize(); }
    if (this.capDir) {
      this.capT += dt / (spray ? 0.75 : 0.62); const k = this.capDir > 0 ? this.capT : 1 - this.capT; if (!this.click && (this.capDir > 0 ? k > 0.36 : k < 0.36)) { this.click = true; if (a.ready) { a.noiseHit(null, 'bandpass', spray ? 1300 : 2600, 2.2, 0.5, 0.03, { reverb: 0.04 }); a.tone(null, 'triangle', spray ? 420 : 980, spray ? 260 : 620, 0.16, 0.05, 0.004, 0.03); } }
      if (this.capT >= 1) { if (this.capDir > 0) this.open.add(this.key); else this.open.delete(this.key); this.capDir = 0; this.capT = 0; this.info(); }
    }
    if (this.shakeT > 0) {
      const o = Math.sin(this.shakeP = (this.shakeP || 0) + dt * 34); if ((o > 0) !== (this.shakeS > 0)) { this.shakeS = o; if (a.ready) { a.noiseHit(null, 'bandpass', rand(3200, 4300), 7, 0.55, 0.022, { reverb: 0.05 }); a.tone(null, 'sine', rand(2300, 2700), 1900, 0.10, 0.035, 0, 0.04); } } this.shakeT -= dt; const was = this.mix, now = Math.min(1, was + dt * 0.42); this.mixed.set(this.key, now); this.mixUI = (this.mixUI || 0) - dt; if (this.mixUI < 0 || (was < 0.6) !== (now < 0.6) || this.shakeT <= 0) { this.mixUI = 0.15; this.info(); }
    }
    const want = input.fire && !input.menu && !g.player.dead; if (input.firePressed && !input.menu) { if (!this.capOff && !this.capDir) { this.tell(`The cap is still on. ${g.isMobile ? 'Press CAP' : 'Right click'} to take it off`); if (a.ready) a.noiseHit(null, 'bandpass', 1500, 2, 0.2, 0.03); } else if (spray && this.capOff && this.mix < 0.6) this.tell(`Shake the can first${g.isMobile ? ' (SHAKE)' : ' (R)'}`); }
    const on = want && this.capOff && !this.capDir && this.shakeT <= 0 && !g.carry.busy; if (!on) this.lift(); this.on = on;
    const cam = g.camera, ray = { o: cam.getWorldPosition(V()), d: cam.getWorldDirection(V()) }; this.aimK = (this.aimK || 0) - dt; let hit = null; if (on) hit = g.paint.cast(ray.o, ray.d, this.K.reach); this.dist = hit ? hit.t : 9;
    if (spray) this.spray(dt, on, ray, hit); else this.draw(dt, on, ray, hit);
    const c = on && hit && !spray; this.touch = clamp(this.touch + (c ? dt * 11 : -dt * 6), 0, 1); if (on && hit && !spray) this.depth = this.depth ? this.depth + (hit.t - this.depth) * Math.min(1, dt * 20) : hit.t; this.press = clamp(this.press + (on ? dt * 14 : -dt * 10), 0, 1); document.body.classList.toggle('art-draw', !!c);
    if (on && !hit && !spray && !this.miss) { this.miss = true; if (this.kind === 'marker') this.tell('Too far away to draw, step closer'); } if (!on) this.miss = false; this.wasFire = on;
  }
  /** The pen leaves the surface: finish the line with a taper. */
  lift() { if (this.prev.length && this.last && this.kind && this.kind !== 'spray') { const e = this.prev[this.prev.length - 1]; const h = this.g.paint.cast(e.o, e.d, this.K.reach); if (h && this.linked(this.last, h, 0.08)) this.g.paint.stroke(this.last, h, { ...this.brush(), r: this.w, r2: this.w * 0.45 }); } this.prev.length = 0; this.last = null; this.mid = null; }
  brush() { return { r: this.w, r2: this.w, col: this.rgb, op: 1, mix: this.kind === 'marker' ? 0.75 : 1, dry: this.dry || 0, seed: this.seed || 0 }; }
  /** Where a hit is now: things move while they are being drawn on. */
  now(h) { if (h.mesh) { h.mesh.updateWorldMatrix(true, false); h.point = h.local.clone().applyMatrix4(h.mesh.matrixWorld); } return h; }
  linked(a, b, slack) { if (a.sheet || b.sheet) return a.sheet === b.sheet; return a.point.distanceTo(b.point) < slack; }
  /** Follow the path of the aim since the last frame in small steps along a smooth curve. */
  path(ray, step, max, each) {
    const P = this.prev, last = P[P.length - 1]; if (!last) { P.push(ray); this.mid = ray; each(ray, true, 0); return; } P.push(ray); if (P.length > 2) P.shift(); const A = this.mid, C = last, B = { o: C.o.clone().lerp(ray.o, 0.5), d: C.d.clone().add(ray.d).normalize() }, t = this.last ? this.last.t || 0.5 : 0.5, len = (A.d.angleTo(C.d) + C.d.angleTo(B.d)) * t + A.o.distanceTo(B.o), n = clamp(Math.ceil(len / step), 1, max); this.mid = B;
    for (let i = 1; i <= n; i++) { const k = i / n, a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k; each({ o: V().addScaledVector(A.o, a).addScaledVector(C.o, b).addScaledVector(B.o, c), d: V().addScaledVector(A.d, a).addScaledVector(C.d, b).addScaledVector(B.d, c).normalize() }, false, len / n); }
  }
  draw(dt, on, ray, hit) {
    const g = this.g, base = this.K.sizes[this.size[this.kind]][1], sq = this.kind === 'squeezer', a = g.audio; this.flow = clamp(this.flow + (on && sq ? dt * 2.1 : -dt * 3.2), 0, 1); if (!on) { if (sq && this.wasFire && a.ready) a.noiseHit(null, 'bandpass', 500, 2.5, 0.16, 0.16, { sweep: 2.4, reverb: 0.02 }); this.speed *= Math.exp(-dt * 10); this.sound(0); return; }
    if (!this.wasFire) { this.seed = Math.random() * 90; this.w = base * 0.5; this.pool = 0; this.need = 0.5; this.age = 0; if (sq && a.ready) a.noiseHit(null, 'lowpass', 700, 3, 0.28, 0.18, { sweep: 0.5, reverb: 0.02 }); } this.age += dt; let moved = 0;
    this.path(ray, Math.max(0.004, base * 1.6), g.isMobile ? 10 : 16, (r, first, st) => {
      const h = g.paint.cast(r.o, r.d, this.K.reach); if (!h) { this.last = null; return; } if (this.last) this.now(this.last); const link = this.last && this.linked(this.last, h, st * 3.5 + base * 3 + 0.015), len = link && !h.sheet ? this.last.point.distanceTo(h.point) : st; moved += len;
      const fast = clamp(this.speed / 2.2, 0, 1), goal = base * (sq ? 0.85 + 0.5 * this.flow : (0.72 + 0.34 * Math.min(1, this.age * 6)) * (1 - 0.38 * fast)); const w0 = this.w; this.w += (goal - this.w) * (first ? 0.6 : clamp(len / (base * 5) + dt * 5, 0, 1)); this.dry = sq ? 0 : clamp((this.speed - 1.9) / 5, 0, 0.45); const b = this.brush(); b.r = w0; b.r2 = this.w; g.paint.stroke(link ? this.last : null, h, b); this.last = h;
      if (sq) this.bleed(h, len, dt);
    });
    this.speed += (moved / Math.max(dt, 1e-3) - this.speed) * Math.min(1, dt * 12); if (sq) { if (this.last) this.pool += dt * this.flow * 0.9; else { this.free = (this.free || 0) + dt * this.flow; if (this.free > 0.34) { this.free = 0; const w = g.weapons, tip = this.gm.A.muzzle.getWorldPosition(V()), p = w.vmToWorld(tip, V()); g.paint.fall(p, V(0, -0.2, 0), rand(0.0032, 0.005), this.rgb); if (a.ready) a.tone(null, 'sine', 900, 1500, 0.05, 0.04); } } }
    this.sound(this.last ? clamp(this.speed * (sq ? 0.4 : 0.55), 0, 1) * (sq ? 0.05 : 0.10) + (sq ? 0.02 * this.flow : 0) : 0, sq ? 520 : 2300 + this.speed * 900, sq ? 1.2 : 1.6); void hit;
  }
  /** A squeezer leaves far more ink than the wall can hold, so beads gather under the line and run. */
  bleed(h, len, dt) { void dt; this.pool += len * 9 * this.flow; if (this.pool < this.need) return; const v = this.pool; this.pool = 0; this.need = rand(0.22, 0.75); const slow = 1 - clamp(this.speed / 1.4, 0, 0.75), h2 = { ...h }; if (h.mesh) h2.local = h.local.clone(); this.g.paint.drip(h2, this.w * rand(0.42, 0.72), (0.5 + v * 2.2) * rand(0.5, 1.7) * (0.4 + slow) * (0.5 + this.flow * 0.7), this.rgb); }
  spray(dt, on, ray, hit) {
    const g = this.g, a = g.audio, k = this.K.sizes[this.size.spray][1], mix = this.mix, bad = mix < 0.6 ? 1 - mix / 0.6 : 0; if (!on) { this.load *= Math.exp(-dt * 3); this.sound(0); return; } if (!this.wasFire && a.ready) a.noiseHit(null, 'highpass', 4200, 0.8, 0.22, 0.05);
    if (bad) { this.spitT = (this.spitT || 0) - dt; if (this.spitT < 0) { this.spitT = rand(0.04, 0.22); this.spit = Math.random() > bad * 0.75; } } else this.spit = true; this.mixed.set(this.key, Math.max(0, mix - dt * 0.012)); this.sound(this.spit ? 0.20 + k * 0.2 : 0.03, 5200 - k * 6000, 0.6);
    const nz = this.gm.A.muzzle.getWorldPosition(V()), p = g.weapons.vmToWorld(nz, V()); this.mistT = (this.mistT || 0) + dt; if (this.mistT > 0.045 && this.spit) { this.mistT = 0; mist(g, p, ray.d.clone().multiplyScalar(4.5), this.rgb, 1, 0.12 + k); }
    this.acc += dt; if (this.acc < (g.isMobile ? 1 / 32 : 1 / 62)) return; const T = Math.min(0.06, this.acc); this.acc = 0; if (!this.spit) { this.prev.length = 0; this.last = null; return; }
    const R0 = 0.007 + Math.max(0.03, (hit ? hit.t : 1) - 0.38) * k; let n = 0; const hits = []; this.path(ray, Math.max(0.02, R0 * 0.7), 12, (r) => { n++; hits.push(g.paint.cast(r.o, r.d, this.K.reach)); });
    for (const h of hits) {
      if (!h) { this.last = null; continue; } const R = 0.007 + Math.max(0.03, h.t - 0.38) * k; if (this.last) this.now(this.last); const link = this.last && this.linked(this.last, h, R * 2.5 + 0.05), len = link && !h.sheet ? this.last.point.distanceTo(h.point) : 0, rate = Math.min(140, 46 * (0.045 / R) ** 2 * (0.6 + k * 3.2)) * (1 - bad * 0.6), op = rate * (T / n) / (1 + len / (1.1 * R)), col = bad ? this.rgb.map((c) => c + (205 - c) * bad * 0.45) : this.rgb;
      g.paint.stroke(link ? this.last : null, h, { r: R, col, op, mix: 1, soft: true, grit: 0.04 + bad * 0.2 }); this.last = h; this.load = (this.load + op) * Math.exp(-len / (R * 0.9));
      if (Math.random() < T / n * (5 + bad * 45)) { const s = this.near(h, R * rand(0.6, 1.5)); if (s) g.paint.stroke(null, s, { r: rand(0.0006, 0.0018) * (1 + bad), col, op: 1, mix: 1 }); }
      if (this.load > 11) { this.load -= rand(1.4, 3.2); const s = this.near(h, R * rand(0, 0.45)); if (s) g.paint.drip(s, clamp(R * rand(0.05, 0.09), 0.0018, 0.0042), rand(0.8, 3.6), col); }
    }
  }
  /** A point on the same surface a little way off. */
  near(h, r) { if (h.sheet) return null; const n = h.normal, t = V(n.z, 0, -n.x); if (t.lengthSq() < 0.01) t.set(1, 0, 0); t.normalize(); const b = V().crossVectors(n, t), a = rand(0, 6.28), o = h.point.clone().addScaledVector(t, Math.cos(a) * r).addScaledVector(b, Math.sin(a) * r).addScaledVector(n, 0.03); return this.g.paint.cast(o, n.clone().negate(), 0.08, h.target); }

  /* ------------------------------ sound and pose ------------------------------ */
  sound(v, f = 2000, q = 1) {
    const a = this.g.audio; if (!a.ready) return; if (!this.loop) { if (v <= 0) return; const s = a.noiseSource(), bp = a.ctx.createBiquadFilter(), gn = a.ctx.createGain(); bp.type = 'bandpass'; gn.gain.value = 0; s.connect(bp); bp.connect(gn); gn.connect(a.dest(null, { reverb: 0.03 })); s.start(0, Math.random()); this.loop = { bp, gn }; } const t = a.ctx.currentTime; this.loop.gn.gain.setTargetAtTime(v, t, v > 0 ? 0.02 : 0.03); if (v > 0) { this.loop.bp.frequency.setTargetAtTime(f, t, 0.03); this.loop.bp.Q.value = q; }
  }
  /** Turn and place the view model, its cap and both hands. */
  pose(W, dt, input) {
    const gm = this.gm, k = this.kind, H = HOLD[k], R = W.gunRoot, q0 = R.quaternion.clone(), p0 = R.position.clone(), E = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')), pc = gm.pieces, spray = k === 'spray'; q0.multiply(E(H.rest)); p0.y -= this.swap * 0.16; p0.x *= clamp(W.camera.aspect * 0.95, 0.42, 1); /* on a narrow, upright screen too */
    // uncapping: both hands come together in front of the chest
    const c = this.capDir ? this.capT : 0, u = this.capDir > 0 ? c : 1 - c, inn = this.capDir ? sm(c / 0.26) * (1 - sm((c - 0.72) / 0.28)) : 0; if (inn > 0) { p0.lerp(V(...H.cap), inn); q0.slerp(E(H.capR), inn); }
    if (this.shakeT > 0 || this.shK > 0.01) { this.shK = clamp((this.shK || 0) + (this.shakeT > 0 ? dt * 9 : -dt * 7), 0, 1); const s = Math.sin(this.shakeP || 0); p0.lerp(V(0.13, -0.10 + s * 0.045, -0.46), this.shK); q0.slerp(E([-0.15 + s * 0.35, 0.3, 0.25 + s * 0.12]), this.shK); }
    // writing: the tip meets the spot in the middle of the view, the tool leans the way the hand drags it
    const t = sm(this.touch); this.lean.lerp(V(clamp(input.mouseDX * 0.004, -0.16, 0.16), clamp(input.mouseDY * 0.004, -0.16, 0.16), 0), Math.min(1, dt * 10));
    if (!spray && t > 0) { const ax = V(...H.axis).add(V(this.lean.x, -this.lean.y, 0)).normalize(), D = clamp((this.depth || 0.5) * 0.9, H.near, H.far), q = new THREE.Quaternion().setFromUnitVectors(UP, ax), tip = V(0, 0, -D).addScaledVector(ax, (1 - Math.min(1, this.press)) * -0.03), p = tip.addScaledVector(ax, -gm.tip.y); p0.lerp(p, t); q0.slerp(q, t); }
    if (spray) { const s = sm(this.press); p0.lerp(V(0.10, -0.135, -0.44), s); q0.slerp(E([0.04, 0.16, 0.05]), s); if (this.on && this.spit) p0.add(V(rand(-1, 1), rand(-1, 1), 0).multiplyScalar(0.0006)); if (pc.nozzle) pc.nozzle.position.y = -0.0016 * s; }
    if (k === 'squeezer' && pc.body) { const f = this.flow; pc.body.scale.set(1 + f * 0.10, 1 - f * 0.012, 1 - f * 0.30); pc.body.rotation.y = -Math.PI / 2 * 0; }
    R.position.copy(p0); R.quaternion.copy(q0); R.updateMatrixWorld(true);
    // the left hand takes the cap away with it
    const rest = V(-0.34, -0.62, -0.05), at = (y) => V(0, y, 0).applyMatrix4(gm.inner.matrixWorld); if (pc.cap) {
      pc.cap.visible = this.capDir ? u < 0.93 : !this.capOff; pc.cap.position.set(0, 0, 0); pc.cap.rotation.set(0, 0, 0); this.lh.copy(rest); if (this.capDir) { const pull = sm((u - 0.30) / 0.26), home = at(H.capAt), away = at(H.capAt + H.pull), hand = home.clone().lerp(away, pull); if (u < 0.30) this.lh.copy(rest).lerp(home, sm(u / 0.26)); else if (u < 0.6) this.lh.copy(hand); else this.lh.copy(hand).lerp(V(-0.26, -0.42, -0.22), sm((u - 0.6) / 0.36)); if (u >= 0.30) { pc.cap.rotation.y = pull * 0.7; pc.cap.position.copy(this.lh.clone().applyMatrix4(gm.inner.matrixWorld.clone().invert())).sub(V(0, H.capAt, 0)); } }
    }
  }
}
