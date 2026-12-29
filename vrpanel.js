// vrpanel.js - the menu inside the headset: a board that hangs in front of the player and is worked with the pointing hand. People,
// things, weapons, vehicles, tools, maps and settings, drawn on a canvas because a headset cannot show the page's own menus.
import * as THREE from 'three';
import { catalogue } from './spawnmenu.js';
import { TOOL_DEFS, TOOL_CATS } from './tools.js';
import { MAPS as ALL } from './menu.js';
const MAPS = ALL.filter((m) => m.id !== 'studio'); // the studio is worked with buttons on a flat screen
import { GORE } from './gore.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), FONT = 'Inter, system-ui, sans-serif', W = 1400, H = 940, WIDE = 1.26;
const round = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
function lines(c, t, w, n) { const out = []; let l = ''; for (const q of String(t).split(' ')) { const m = l ? `${l} ${q}` : q; if (c.measureText(m).width <= w || !l) l = m; else { out.push(l); l = q; } } out.push(l); if (out.length > n) { out.length = n; out[n - 1] += '…'; } for (let i = 0; i < out.length; i++) while (c.measureText(out[i]).width > w && out[i].length > 3) out[i] = out[i].slice(0, -2) + '…'; return out; }

/** A small board with one or two lines of text. */
export class Sign {
  constructor(scene, w, h, wide) { this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h; this.x = this.c.getContext('2d'); this.t = new THREE.CanvasTexture(this.c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 4; this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide * h / w), new THREE.MeshBasicMaterial({ map: this.t, transparent: true, toneMapped: false, depthTest: false, side: THREE.DoubleSide, fog: false })); this.mesh.renderOrder = 90020; this.mesh.visible = false; scene.add(this.mesh); this.s = null; }
  text(a, b = '') {
    const k = `${a}|${b}`; if (k === this.s) return; this.s = k; const c = this.x, w = this.c.width, h = this.c.height; c.clearRect(0, 0, w, h); if (!a && !b) { this.t.needsUpdate = true; return; } round(c, 3, 3, w - 6, h - 6, 26); c.fillStyle = '#000'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (b) { c.font = `800 ${h * 0.36}px ${FONT}`; c.fillText(a, w / 2, h * 0.38, w - 30); c.font = `600 ${h * 0.17}px ${FONT}`; c.fillText(b, w / 2, h * 0.74, w - 30); } else { c.font = `700 ${h * 0.34}px ${FONT}`; const L = lines(c, a, w - 40, 2); if (L.length > 1) c.font = `700 ${h * 0.29}px ${FONT}`; L.forEach((q, i) => c.fillText(q, w / 2, h / 2 + (i - (L.length - 1) / 2) * h * 0.36, w - 30)); } this.t.needsUpdate = true;
  }
}

const TABS = [['npcs', 'People'], ['props', 'Things'], ['weapons', 'Weapons'], ['vehicles', 'Vehicles'], ['entities', 'Entities'], ['tools', 'Tools'], ['maps', 'Maps'], ['settings', 'Settings']];

export class VRPanel {
  constructor(vr) {
    this.vr = vr; this.g = vr.g; this.on = false; this.near = false; this.tab = 'npcs'; this.cat = {}; this.pg = {}; this.img = new Map(); this.R = []; this.hot = null; this.cx = this.cy = 0; const c = this.c = document.createElement('canvas'); c.width = W; c.height = H; this.x = c.getContext('2d'); const t = this.t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, WIDE * H / W), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, side: THREE.DoubleSide, depthTest: false, fog: false })); this.mesh.renderOrder = 90000; this.mesh.visible = false; vr.h.scene.add(this.mesh); this.dot = new THREE.Mesh(new THREE.CircleGeometry(0.007, 20), new THREE.MeshBasicMaterial({ color: '#ff0018', toneMapped: false, depthTest: false, fog: false })); this.dot.renderOrder = 90030; this.dot.visible = false; vr.h.scene.add(this.dot); this.dist = 1;
  }
  toggle(tab) { if (this.on && !tab) this.close(); else if (this.on && tab === this.tab) this.close(); else this.open(tab); this.g.audio.ui(); }
  open(tab) { if (tab) this.tab = tab; const h = this.vr.head, f = V(0, 0, -1).applyQuaternion(h.q); f.y = 0; f.normalize(); this.on = true; this.mesh.visible = true; this.mesh.position.copy(h.p).addScaledVector(f, 1.12); this.mesh.position.y -= 0.12; this.mesh.lookAt(h.p.x, this.mesh.position.y + 0.12, h.p.z); this.rel = null; this.dirty = true; }
  close() { this.on = this.near = false; this.mesh.visible = this.dot.visible = false; this.hot = null; }

  /* ------------------------------------------- pointing ------------------------------------------- */
  frame() {
    if (!this.on) return; const g = this.g, m = this.mesh, h = g.hands.R, rig = this.vr.rig; if (!this.rel || g.vehicles.driving) { if (!this.rel) { rig.updateMatrixWorld(true); this.rel = m.position.clone().sub(this.vr.head.p); this.at0 = this.vr.head.p.clone(); } } // it stays where it was put, but comes along when the player walks away
    if (this.at0.distanceTo(this.vr.head.p) > (g.vehicles.driving ? 0.02 : 0.7)) { m.position.copy(this.vr.head.p).add(this.rel); this.at0.copy(this.vr.head.p); } m.updateMatrixWorld(true); let u = null; const o = h.p, d = V(0, 0, -1).applyQuaternion(h.q);
    if (h.on) { const n = V(0, 0, 1).applyQuaternion(m.quaternion), k = d.dot(n); if (k < -0.05) { const t = n.dot(m.position.clone().sub(o)) / k; if (t > 0.02 && t < 4) { const p = o.clone().addScaledVector(d, t), l = m.worldToLocal(p.clone()), x = (l.x / WIDE + 0.5) * W, y = (0.5 - l.y / (WIDE * H / W)) * H; if (x > -30 && x < W + 30 && y > -30 && y < H + 30) u = { p, x, y, t }; } } }
    this.near = !!u; this.dot.visible = this.near; const was = this.hot; this.hot = null; if (u) { this.dist = u.t; this.dot.position.copy(u.p); this.dot.quaternion.copy(m.quaternion); this.cx = u.x; this.cy = u.y; this.hot = this.R.find((r) => u.x >= r.x && u.x <= r.x + r.w && u.y >= r.y && u.y <= r.y + r.h) || null; } if ((was && was.id) !== (this.hot && this.hot.id)) { this.dirty = true; if (this.hot) this.vr.pulse('R', 0.12, 12); }
    if (this.drag && this.drag.slide && u) { this.drag.slide(clamp((u.x - this.drag.x - 14) / (this.drag.w - 28), 0, 1)); this.dirty = true; } this.icons(); if (this.dirty) { this.dirty = false; this.draw(); }
  }
  press(on, grab = false) { if (!on) { this.drag = null; return; } const r = this.hot; if (!r) return; this.g.audio.ui(); this.vr.pulse('R', 0.3, 20); if (r.slide) { this.drag = r; return; } r.f(grab); this.dirty = true; }
  page(d) { const k = this.key(); this.pg[k] = Math.max(0, Math.min(this.last || 0, (this.pg[k] || 0) + d)); this.dirty = true; }
  key() { return `${this.tab}.${this.cat[this.tab] || ''}`; }

  /* ------------------------------------------- pictures of the things ------------------------------------------- */
  pic(url) { if (!url) return null; let i = this.img.get(url); if (!i) { i = new Image(); i.onload = () => { i.ok = true; this.dirty = true; }; i.src = url; this.img.set(url, i); } return i.ok ? i : null; }
  /** Pictures that have to be taken first, one with every frame. */
  icons() { const q = this.need && this.need.shift(); if (!q || !this.g.menu.thumb) return; const xr = this.vr.h.renderer.xr; void xr; this.g.menu.thumb(q); this.dirty = true; }

  /* ------------------------------------------- what is on the board ------------------------------------------- */
  draw() {
    const c = this.x, t = this.tab; this.R = []; this.need = []; c.clearRect(0, 0, W, H); round(c, 3, 3, W - 6, H - 6, 40); c.fillStyle = 'rgba(0,0,0,0.94)'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke(); c.textBaseline = 'middle';
    TABS.forEach(([id, n], i) => this.button(`t${id}`, 26, 26 + i * 86, 218, 74, n, () => { this.tab = id; }, t === id)); this.button('hands', 26, 724, 218, 74, this.vr.bare ? 'Take weapon' : 'Empty hands', () => { this.vr.bare = !this.vr.bare; }); this.button('leave', 26, H - 100, 218, 74, 'Leave VR', () => this.vr.leave(), false, true);
    if (t === 'settings') this.settings(); else if (t === 'maps') this.maps(); else if (t === 'tools') this.tools(); else this.shelf(t); this.t.needsUpdate = true;
  }
  button(id, x, y, w, h, text, f, sel = false, red = false, size = 27) {
    const c = this.x, hot = this.hot && this.hot.id === id; this.R.push({ id, x, y, w, h, f }); round(c, x, y, w, h, 20); c.fillStyle = sel || hot ? '#fff' : red ? '#FF0018' : '#000'; c.fill(); c.lineWidth = 3; c.strokeStyle = red && !hot ? '#FF0018' : '#fff'; c.stroke(); c.fillStyle = sel || hot ? '#000' : '#fff'; c.font = `700 ${size}px ${FONT}`; c.textAlign = 'center'; const L = lines(c, text, w - 24, 2); L.forEach((q, i) => c.fillText(q, x + w / 2, y + h / 2 + (i - (L.length - 1) / 2) * size * 1.1));
  }
  /** Categories on top, tiles below, pages at the bottom. */
  shelf(tab) {
    const c = this.x, A = catalogue(tab), cats = ['All', ...A.cats], cur = this.cat[tab] || 'All'; let x = 276, y = 26; const G = this.cg ||= {}; c.font = `700 24px ${FONT}`; const rows = [[]]; let w0 = 0; for (const k of cats) { const w = Math.min(300, c.measureText(k).width + 44); if (w0 + w > W - 276 - 26 - 70) { rows.push([]); w0 = 0; } rows[rows.length - 1].push([k, w]); w0 += w + 10; }
    const n = G[tab] = Math.min(G[tab] || 0, rows.length - 1); for (const [k, w] of rows[n]) { this.button(`c${k}`, x, y, w, 62, k, () => { this.cat[tab] = k === 'All' ? null : k; }, k === cur || (k === 'All' && !this.cat[tab]), false, 24); x += w + 10; } if (rows.length > 1) this.button('cn', W - 88, y, 62, 62, '›', () => { G[tab] = (n + 1) % rows.length; }, false, false, 36);
    const list = this.cat[tab] ? A.items.filter((i) => i.cat === this.cat[tab]) : A.items, per = 15, last = this.last = Math.max(0, Math.ceil(list.length / per) - 1), p = this.pg[this.key()] = Math.min(this.pg[this.key()] || 0, last); const tw = 210, th = 236;
    list.slice(p * per, p * per + per).forEach((i, k) => {
      const X = 276 + (k % 5) * (tw + 10), Y = 104 + Math.floor(k / 5) * (th + 10), id = `i${i.id}`, hot = this.hot && this.hot.id === id; this.R.push({ id, x: X, y: Y, w: tw, h: th, f: (grab) => this.take(tab, i, grab) }); round(c, X, Y, tw, th, 18); c.fillStyle = hot ? '#fff' : '#161616'; c.fill(); const key = i.thumb || (tab === 'npcs' || tab === 'weapons' ? `${tab}:${i.id}` : `props:${i.id}`), url = i.icon || this.g.menu.thumbs[key], im = this.pic(url); if (!url) this.need.push(key);
      if (im) { const s = Math.min((tw - 24) / im.width, (th - 84) / im.height), a = im.width * s, b = im.height * s; c.drawImage(im, X + (tw - a) / 2, Y + 8 + (th - 84 - b) / 2, a, b); } c.fillStyle = hot ? '#000' : '#fff'; c.font = `600 21px ${FONT}`; c.textAlign = 'center'; const L = lines(c, i.name, tw - 18, 2); L.forEach((q, j) => c.fillText(q, X + tw / 2, Y + th - 42 + (j - (L.length - 1) / 2) * 24));
    });
    this.pager(p, last);
  }
  pager(p, last) { const c = this.x; if (!last) return; this.button('pp', 276, H - 84, 150, 60, '‹', () => this.page(-1), false, false, 34); this.button('pn', W - 176, H - 84, 150, 60, '›', () => this.page(1), false, false, 34); c.fillStyle = '#fff'; c.font = `600 24px ${FONT}`; c.textAlign = 'center'; c.fillText(`${p + 1} / ${last + 1}`, (276 + W - 26) / 2, H - 54); }
  tools() {
    const cur = this.g.tools.tool, L = TOOL_CATS.flatMap((k) => TOOL_DEFS.filter((q) => q.cat === k)), rest = TOOL_DEFS.filter((q) => !L.includes(q)), all = [...L, ...rest], per = 24, last = this.last = Math.ceil(all.length / per) - 1, p = this.pg[this.key()] = Math.min(this.pg[this.key()] || 0, last); all.slice(p * per, p * per + per).forEach((q, i) => this.button(`o${q.id}`, 276 + (i % 3) * 368, 26 + Math.floor(i / 3) * 98, 356, 86, q.name, () => { this.g.tools.setTool(q.id); this.g.weapons.equip('toolgun'); this.vr.bare = false; this.vr.say(`Tool: ${q.name}`); }, cur === q.id && this.g.weapons.cur === 'toolgun')); this.pager(p, last);
  }
  maps() {
    const c = this.x, per = 9, last = this.last = Math.ceil(MAPS.length / per) - 1, p = this.pg[this.key()] = Math.min(this.pg[this.key()] || 0, last); MAPS.slice(p * per, p * per + per).forEach((m, i) => { const X = 276 + (i % 3) * 368, Y = 26 + Math.floor(i / 3) * 272, id = `m${m.id}`, hot = this.hot && this.hot.id === id; this.R.push({ id, x: X, y: Y, w: 356, h: 258, f: () => this.travel(m) }); c.save(); round(c, X, Y, 356, 258, 20); c.clip(); c.fillStyle = '#161616'; c.fillRect(X, Y, 356, 258); const im = this.pic(`./menu/${m.img}`); if (im) { const s = Math.max(356 / im.width, 200 / im.height); c.drawImage(im, X + (356 - im.width * s) / 2, Y + (200 - im.height * s) / 2, im.width * s, im.height * s); } c.fillStyle = hot ? '#fff' : '#000'; c.fillRect(X, Y + 200, 356, 58); c.fillStyle = hot ? '#000' : '#fff'; c.font = `700 26px ${FONT}`; c.textAlign = 'center'; c.fillText(m.name, X + 178, Y + 230); c.restore(); if (this.g.map.id === m.id) { round(c, X, Y, 356, 258, 20); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); } }); this.pager(p, last);
  }
  async travel(m) { if (this.g.net.on && !this.g.net.host) { this.vr.say('Only the host changes the map'); return; } this.close(); this.vr.going = `Loading ${m.name}`; try { await this.vr.h.loadMap(m.id); } catch (e) { console.warn('map', e && e.message); } this.vr.going = ''; this.vr.fresh = true; if (this.vr.on && this.g.getMode() !== 'play') this.g.setMode('play'); }
  settings() {
    const g = this.g, h = g.menu.h, S = g.settings, C = g.ctl.S, vr = this.vr, save = () => g.ctl.save(), L = []; const add = (n, f, sel) => L.push([n, f, sel]);
    add(`Turning: ${C.turn === 'smooth' ? 'smooth' : C.turn === 'snap45' ? '45 degrees' : '30 degrees'}`, () => { C.turn = C.turn === 'snap' ? 'snap45' : C.turn === 'snap45' ? 'smooth' : 'snap'; save(); }); add('Dark edges', () => { C.comfort = C.comfort === false; save(); }, C.comfort !== false); add('Sitting down', () => { C.seated = !C.seated; save(); vr.lift(); }, !!C.seated); add('Centre me', () => vr.recentre()); add('Second hand on guns', () => { C.twohand = C.twohand === false; save(); }, C.twohand !== false); add('Vibration', () => { C.rumble = !C.rumble; save(); }, C.rumble);
    add(`Gore: ${GORE && GORE.names ? GORE.names[S.gore | 0] : ['off', 'low', 'medium', 'high'][S.gore | 0]}`, () => h.onGore((S.gore = ((S.gore | 0) + 1) % 4))); add(S.slowmo < 0.99 ? 'Slow motion' : 'Normal speed', () => h.onSlow(S.slowmo < 0.99 ? 1 : 0.35), S.slowmo < 0.99); add('Player damage', () => h.onToggle('playerDamage', !S.playerDamage), !!S.playerDamage); add('Fill ammunition', () => h.onRefill()); add('Fly', () => g.setFly(!g.player.fly), g.player.fly); add('Undo', () => g.ctl.key('KeyZ'));
    add('Remove things', () => h.onClearProps()); add('Remove people', () => h.onRemoveNPCs()); add('Remove bodies', () => h.onClearRagdolls()); add('Clean up blood', () => h.onClearDecals()); add('Remove joints', () => h.onClearConstraints()); add('Reset the map', () => h.onReset()); L.forEach(([n, f, sel], i) => this.button(`s${i}`, 276 + (i % 3) * 368, 26 + Math.floor(i / 3) * 104, 356, 90, n, f, !!sel));
    const c = this.x, y = 700; c.fillStyle = '#fff'; c.textAlign = 'left'; c.font = `700 26px ${FONT}`; c.fillText(`Volume ${Math.round((S.volume ?? 1) * 100)}%`, 276, y); const x = 520, w = W - x - 30; this.R.push({ id: 'vol', x, y: y - 34, w, h: 68, slide: (k) => { S.volume = Math.round(k * 100) / 100; g.audio.setVolume(S.volume); g.saveSettings(); } }); round(c, x, y - 7, w, 14, 7); c.fillStyle = 'rgba(255,255,255,.35)'; c.fill(); const k = clamp(S.volume ?? 1, 0, 1); round(c, x, y - 7, Math.max(14, w * k), 14, 7); c.fillStyle = '#fff'; c.fill(); c.beginPath(); c.arc(x + 14 + (w - 28) * k, y, 18, 0, 7); c.fill();
    c.font = `500 23px ${FONT}`; const T = g.ctl.kind === 'hands' ? 'Make a fist to take hold. The gestures are in the settings of the page.' : 'Grip takes hold of things and people, trigger shoots, X opens this board. Every button can be changed in the settings of the page.'; lines(c, T, W - 320, 2).forEach((q, i) => c.fillText(q, 276, 786 + i * 34));
  }
  /** Taken from the shelf: into the hand when it fits there and was gripped, otherwise in front of the player. */
  take(tab, i, grab) {
    const g = this.g, h = g.menu.h, vr = this.vr; if (tab === 'npcs') { h.onNPC(i.id); return; } if (tab === 'weapons') { vr.bare = false; if (i.bench && !g.weapons.unlocked[i.id]) { vr.say('This one is put together on the workbench'); return; } h.onWeapon(i.id); return; } if (tab === 'vehicles') { this.car(i); return; }
    g.net.mine(() => this.put(i, grab));
  }
  /** Beside the board, on the floor. */
  spot(far = 1.7) { const g = this.g, P = g.player, m = this.mesh, right = V(1, 0, 0).applyQuaternion(m.quaternion), f = V(0, 0, -1).applyQuaternion(m.quaternion).setY(0).normalize(), o = this.vr.head.p.clone().addScaledVector(f, far * 0.75).addScaledVector(right, far * 0.62); const r = g.weapons.raycastRay; r.origin.x = o.x; r.origin.y = o.y + 0.2; r.origin.z = o.z; r.dir.x = r.dir.z = 0; r.dir.y = -1; const k = g.world.castRayAndGetNormal(r, 12, true, undefined, g.weapons.rayGroups, P.collider); return { hit: !!k, point: k ? V(o.x, o.y + 0.2 - (k.timeOfImpact ?? k.toi), o.z) : V(o.x, P.position.y, o.z), normal: k ? V(k.normal.x, k.normal.y, k.normal.z) : V(0, 1, 0), dir: V(0, -1, 0), toi: 1 }; }
  put(i, grab) {
    const g = this.g, T = g.tools, keep = T.spawnKind, n = g.map.props.length; T.spawnKind = i.id; try { T.spawnAt(this.spot(1.7)); } finally { T.spawnKind = keep; } const p = g.map.props.length > n ? g.map.props[g.map.props.length - 1] : null; if (!grab || !p || !p.body.isValid()) return; const r = g.carry.rate(p), h = g.hands.R; if (!r.hands || h.held) return; const b = p.body, o = h.p.clone().addScaledVector(h.ahead(V()), 0.05); b.setTranslation({ x: o.x, y: o.y, z: o.z }, true); g.world.updateSceneQueries && g.world.updateSceneQueries(); const t = b.translation(); g.hands.take(h, { info: { type: 'prop', prop: p }, point: V(t.x, t.y, t.z), near: true });
  }
  async car(i) { const g = this.g; if (!g.vehicles.ready(i.id)) { this.vr.say('Loading the vehicle'); try { await g.vehicles.ensure(i.id); } catch (e) { console.warn('vehicle', e && e.message); this.vr.say('The vehicle did not load'); return; } } if (!this.vr.on) return; const T = g.tools, keep = T.spawnKind; T.spawnKind = i.id; try { g.net.mine(() => T.spawnAt(this.spot(i.id && /^(b7|a3|an|c5|747)/.test(i.id) ? 60 : 9))); } finally { T.spawnKind = keep; } this.vr.say(`${i.name} is here`); }
}
