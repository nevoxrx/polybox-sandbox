// roomdesign.js - furnishing your own rage room: the room without its front wall, a camera that stays where it is, and things
// from the spawn menu that you put down, turn, stack and hang with a finger or the mouse.
import * as THREE from 'three';
import { assetDef } from './assets.js';
import { OWN, WALLS, FLOORS, LIGHTS, LAYS, STARTERS, rowOf, rowsOf } from './rage.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), plain = (v) => ({ x: v.x, y: v.y, z: v.z }), plainQ = (q) => ({ x: q.x, y: q.y, z: q.z, w: q.w });
const LIMIT = 60, KEY = 'polybox.rooms', MID = V((OWN.x0 + OWN.x1) / 2, 0, (OWN.z0 + OWN.z1) / 2), LIE = ['upright', 'on its side', 'upside down', 'on its back'];
const VIEWS = [['Front', V(0, 0.62, 1), ''], ['Left', V(-0.62, 0.62, 1), 'l'], ['Right', V(0.62, 0.62, 1), 'r'], ['Top', V(0, 1, 0.001), '']];
const CSS = `
#rd { position: fixed; inset: 0; z-index: 28; display: none; font: 700 13px/1.1 var(--font, system-ui, sans-serif); color: #fff; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
#rd.on { display: block; } #rd.away { visibility: hidden; }
#rd-pad { position: absolute; inset: 0; touch-action: none; cursor: default; } #rd-pad.over { cursor: grab; } #rd-pad.drag { cursor: grabbing; }
#rd button { min-height: 46px; padding: 4px 6px; border: 1.5px solid rgba(255,255,255,.85); border-radius: 13px; background: rgba(0,0,0,.78); color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; }
#rd button:focus-visible { outline: 3px solid #ffd23c; outline-offset: 1px; } #rd button[aria-pressed=true] { background: #fff; color: #000; } #rd button:disabled { opacity: .38; cursor: default; }
@media (hover: hover) { #rd button:not(:disabled):hover { background: #fff; color: #000; } #rd #rd-go:hover { background: #fff; color: #c60013; } }
#rd .col { position: absolute; top: max(8px, env(safe-area-inset-top)); display: grid; grid-template-columns: 66px 66px; gap: 5px; } #rd-l { left: max(8px, env(safe-area-inset-left)); } #rd-r { right: max(8px, env(safe-area-inset-right)); }
#rd .wide { grid-column: 1 / 3; } #rd #rd-go { background: #FF0018; border-color: #FF0018; font-size: 15px; } #rd-item { display: contents; } #rd-item[hidden] { display: none; }
#rd-say { position: absolute; left: 156px; right: 156px; top: max(8px, env(safe-area-inset-top)); display: grid; justify-items: center; gap: 4px; pointer-events: none; text-align: center; } #rd-say p { margin: 0; padding: 5px 12px; border-radius: 10px; background: rgba(0,0,0,.66); max-width: 100%; box-sizing: border-box; overflow-wrap: anywhere; } #rd-say p:empty { display: none; } #rd-note { font-weight: 600; color: #ffe08a; }
#rd-sheet { position: absolute; left: 156px; right: 156px; bottom: max(8px, env(safe-area-inset-bottom)); max-height: calc(100% - 60px); overflow: auto; overscroll-behavior: contain; touch-action: pan-y; padding: 10px 12px; border: 1.5px solid rgba(255,255,255,.85); border-radius: 16px; background: rgba(0,0,0,.90); box-sizing: border-box; } #rd-sheet[hidden] { display: none; }
#rd-sheet h3 { margin: 8px 0 5px; font-size: 13px; color: #c9ccd2; } #rd-sheet h3:first-child { margin-top: 0; } #rd-sheet .row { display: flex; justify-content: flex-start; flex-wrap: wrap; gap: 6px; } #rd-sheet .row button { padding: 4px 12px; } #rd-sheet .row button i { display: inline-block; width: 14px; height: 14px; margin-right: 7px; vertical-align: -2px; border-radius: 4px; box-shadow: 0 0 0 1px rgba(255,255,255,.55); }
#rd-sheet .slot { display: grid; grid-template-columns: 1fr auto auto; gap: 6px; align-items: center; margin-bottom: 5px; } #rd-sheet .slot button { min-width: 74px; }
@media (min-width: 1100px) and (min-height: 600px) { #rd { font-size: 14px; } #rd .col { grid-template-columns: 92px 92px; gap: 7px; } #rd-say, #rd-sheet { left: 220px; right: 220px; } #rd-sheet { left: 50%; right: auto; width: 620px; transform: translateX(-50%); } }
body.designing #touch, body.designing #zoomer, body.designing #ui-eye, body.designing #micbtn { display: none !important; }
`;
const SWATCH = { osb: '#c39a5f', block: '#b9bcbd', brick: '#96493a', tile: '#eef1f1', paper: '#d9cba6', black: '#26272b', con: '#8b8c8a', rub: '#2a2d31', wood: '#a87042', check: 'linear-gradient(135deg,#fff 50%,#1d1e21 50%)', carpet: '#7a2f2c' };

export class RoomDesign {
  /** o: { setMode, equip } */
  constructor(g, o) { this.g = g; this.o = o; this.on = false; this.items = []; this.sel = null; this.undoL = []; this.view = 0; this.close = false; this.uid = 1; this.cam = new THREE.PerspectiveCamera(38, 1, 0.1, 220); this.from = V(); this.at = V(); this.boxes = new Map(); }
  build() {
    if (this.el) return; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); const e = this.el = document.createElement('div'); e.id = 'rd'; const b = (a, t, c = '') => `<button type="button" data-a="${a}"${c ? ` class="${c}"` : ''}>${t}</button>`;
    e.innerHTML = `<div id="rd-pad"></div><div class="col" id="rd-l">${b('leave', 'Back')}${b('undo', 'Undo')}${b('add', 'Add an object', 'wide')}${b('look', 'Walls and light')}${b('rooms', 'My rooms')}${b('view', 'View')}${b('zoom', 'Zoom in')}</div><div class="col" id="rd-r"><button type="button" data-a="start" class="wide" id="rd-go">Smash it</button><div id="rd-item" hidden>${b('left', 'Turn left')}${b('right', 'Turn right')}${b('lay', 'Lay down')}${b('copy', 'Copy')}${b('up', 'Higher')}${b('down', 'Lower')}${b('hang', 'Hold in place')}${b('del', 'Remove')}</div></div><div id="rd-say" aria-live="polite"><p id="rd-what"></p><p id="rd-note"></p></div><div id="rd-sheet" hidden></div>`; document.body.append(e);
    const q = (i) => e.querySelector(i); this.pad = q('#rd-pad'); this.sheet = q('#rd-sheet'); this.what = q('#rd-what'); this.noteEl = q('#rd-note'); this.itemEl = q('#rd-item'); this.btn = {}; for (const x of e.querySelectorAll('[data-a]')) this.btn[x.dataset.a] = x;
    const HOLD = new Set(['left', 'right', 'up', 'down']); for (const [a, x] of Object.entries(this.btn)) { if (HOLD.has(a)) { let t = 0; const stop = () => { clearTimeout(t); t = 0; }; x.addEventListener('pointerdown', (ev) => { if (ev.button) return; ev.preventDefault(); this.g.audio.init(); this.act(a); const go = () => { this.act(a, true); t = setTimeout(go, 90); }; t = setTimeout(go, 420); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) x.addEventListener(n, stop); x.addEventListener('click', (ev) => { if (!ev.detail) this.act(a); }); } else x.addEventListener('click', () => { this.g.audio.init(); this.g.audio.ui && this.g.audio.ui(); this.act(a); }); }
    this.sheet.addEventListener('click', (ev) => { const x = ev.target.closest('button'); if (x) this.pick(x.dataset.k, x.dataset.v, x); });
    const P = this.pad; P.addEventListener('pointerdown', (ev) => { if (this.ptr || ev.button) return; ev.preventDefault(); this.g.audio.init(); this.shut(); this.ptr = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, moved: false }; try { P.setPointerCapture(ev.pointerId); } catch { /* already gone */ } const it = this.hitAt(ev.clientX, ev.clientY); this.ptr.it = it; if (it) this.select(it); });
    P.addEventListener('pointermove', (ev) => { const p = this.ptr; if (!p) { this.hover = [ev.clientX, ev.clientY]; return; } if (ev.pointerId !== p.id) return; p.x = ev.clientX; p.y = ev.clientY; if (!p.moved && Math.hypot(p.x - p.x0, p.y - p.y0) > 7) { p.moved = true; if (p.it) this.grab(p); } p.dirty = true; });
    const up = (ev) => { const p = this.ptr; if (!p || ev.pointerId !== p.id) return; if (p.drag && ev.type === 'pointerup') this.pull(); this.ptr = null; P.classList.remove('drag'); if (p.drag) this.settle(); else if (!p.it && !p.moved) this.select(null); }; P.addEventListener('pointerup', up); P.addEventListener('pointercancel', up);
    P.addEventListener('wheel', (ev) => { ev.preventDefault(); if (this.sel) this.turn(-Math.sign(ev.deltaY) * Math.PI / 12, true); }, { passive: false }); P.addEventListener('contextmenu', (ev) => ev.preventDefault());
    window.addEventListener('keydown', (ev) => this.key(ev));
    { const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)); this.frameBox = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffd23c', transparent: true, depthTest: false, fog: false, toneMapped: false })); this.frameBox.renderOrder = 50; this.frameBox.frustumCulled = false; }
  }
  key(e) {
    if (!this.on || this.busy) return; const M = this.g.menu; if (M && M.isOpen) { if (e.code === 'Escape' && !M.search.value) { e.preventDefault(); this.back(); } return; } if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; const z = (e.ctrlKey || e.metaKey) && e.code === 'KeyZ', K = { Escape: 'leave', KeyQ: 'add', KeyR: e.shiftKey ? 'left' : 'right', KeyF: 'lay', KeyC: 'copy', KeyD: 'copy', KeyH: 'hang', Delete: 'del', Backspace: 'del', PageUp: 'up', PageDown: 'down', KeyV: 'view', KeyZ: 'zoom' };
    const a = z ? 'undo' : e.ctrlKey || e.metaKey || e.altKey ? null : K[e.code]; if (!a || (e.repeat && !/left|right|up|down/.test(a))) return; e.preventDefault(); e.stopPropagation(); if (a === 'leave' && (!this.sheet.hidden || this.sel)) { if (!this.sheet.hidden) this.shut(); else this.select(null); return; } this.act(a, e.repeat);
  }
  act(a, more) {
    const s = this.sel; switch (a) {
      case 'leave': this.finish(false); break; case 'start': this.finish(true); break; case 'undo': this.undo(); break; case 'add': this.menu(); break; case 'look': this.openSheet('look'); break; case 'rooms': this.openSheet('rooms'); break;
      case 'view': this.view = (this.view + 1) % VIEWS.length; this.show(); break; case 'zoom': this.close = !this.close; this.show(); break;
      case 'left': case 'right': if (s) this.turn((a === 'left' ? 1 : -1) * Math.PI / (more ? 24 : 8), more); break;
      case 'lay': if (s) { this.mark(); const S = this.riders(s); s.lay = (s.lay + 1) % LAYS.length; this.pose(s); const r = this.rest([s, ...S], s, s.pos.x, s.pos.z, Math.max(0, this.foot(s) - 0.05)); if (r) this.move([s], r); this.settle(); this.select(s); } break;
      case 'up': case 'down': if (s) this.lift(a === 'up' ? 0.05 : -0.05, more); break; case 'hang': if (s) { this.mark(); s.hang = !s.hang; if (!s.hang) this.settle(); this.select(s); this.note(s.hang ? 'It stays where it is until something hits it' : ''); } break;
      case 'copy': if (s) this.copy(); break; case 'del': if (s) { this.mark(); this.drop(s); this.select(null); this.settle(); } break; default:
    }
  }
  note(t, ms = 3200) { this.noteEl.textContent = t; clearTimeout(this.nt); if (t) this.nt = setTimeout(() => { this.noteEl.textContent = ''; }, ms); }

  /* ------------------------------------------- in and out ------------------------------------------- */
  open(scene) {
    const g = this.g; if (this.on || !scene || !scene.rooms || scene.taken) return; this.build(); this.scene = scene; this.on = true; const r = scene.rooms[4]; r.gen++; r.work = false; scene.queue.length = 0; scene.sweep(4, true); r.made = 0; r.done = 0; this.look = { ...r.look }; this.items = []; this.undoL = []; this.sel = null; this.view = 0; this.close = false; this.o.setMode('design'); document.body.classList.add('designing'); this.el.classList.add('on'); this.shut();
    for (const row of r.L) if (row) this.make(row); this.sync(); scene.only(true); this.sky = g.map.sky.visible; g.map.sky.visible = false; if (g.playerBody.root) g.playerBody.root.visible = false; scene.light('own'); g.scene.add(this.frameBox); this.frameBox.visible = false; this.fit(true); this.select(null); if (g.net.on) g.net.send('rr', ['o', 1]);
    this.note(g.isMobile ? 'Add objects, then drag them where you want them' : 'Add objects with Q, drag them with the mouse, turn them with the wheel', 6000);
  }
  /** The room is kept and put together for real. */
  finish(go) {
    if (!this.on) return; const S = this.scene, L = this.rows(), look = { ...this.look }; this.shutDown(); S.setDesign({ L, look }); const g = this.g, P = g.player; if (go) { g.nudge(3.45 - P.position.x, 0.05 - P.position.y, -23.0 - P.position.z); P.yaw = 0.6; P.pitch = -0.1; P.velocity.set(0, 0, 0); if (/^(toolgun|physgun)$/.test(g.weapons.cur)) g.weapons.equip('sledge'); g.ui.toast(L.length ? 'Your room is ready. Smash it' : 'The room is empty. Design it first'); } else g.ui.toast('Your room is saved'); this.o.setMode('play');
  }
  quit(why) { if (!this.on) return; const S = this.scene; this.shutDown(); if (S.rooms) S.fill(4); if (why) this.g.ui.toast(why); if (this.g.getMode() === 'design') this.o.setMode('play'); }
  shutDown() { const g = this.g, S = this.scene; if (g.menu && g.menu.isOpen) g.menu.close(); for (const it of this.items) g.net.act(() => g.map.removeProp(it.p)); this.items = []; this.sel = null; this.ptr = null; g.scene.remove(this.frameBox); S.only(false); S.sides && S.sides(''); g.map.sky.visible = this.sky; this.on = false; S.light(null); document.body.classList.remove('designing'); this.el.classList.remove('on', 'away'); if (g.playerBody.root) g.playerBody.root.visible = true; if (g.net.on) g.net.send('rr', ['o', 0]); }

  /* ------------------------------------------- the spawn menu ------------------------------------------- */
  menu() { const M = this.g.menu; this.shut(); if (this.items.length >= LIMIT) { this.note(`${LIMIT} objects is the limit for one room`); return; } M.setTab('props'); M.open(); this.el.classList.add('away'); }
  /** The menu was closed without choosing anything. */
  back() { this.g.menu.close(); this.el.classList.remove('away'); }
  refuse() { this.back(); this.note('Only objects can go in the room: pick something from Props'); }
  add(kind) {
    this.back(); if (this.items.length >= LIMIT) { this.note(`${LIMIT} objects is the limit for one room`); return; } const d = assetDef(kind); if (d && d.meta && d.meta.fixed) { this.note('That one cannot be put in a room'); return; }
    this.mark(); const it = this.make(rowOf(kind, MID.x, 40, MID.z, 0, 0, 0, 0)); if (!it) { this.undoL.pop(); this.note('That one cannot be put in a room'); return; } const B = it.box; if (B.max.x - B.min.x > OWN.x1 - OWN.x0 - 0.4 || B.max.z - B.min.z > OWN.z1 - OWN.z0 - 0.4 || B.max.y - B.min.y > OWN.h - 0.1) { this.drop(it); this.undoL.pop(); this.note('That is too big for the room'); return; }
    // the middle of the view first, then ever further out, on the floor
    const c = this.close ? this.at : V(MID.x, 0, MID.z + 1.4); let r = null; for (let i = 0; i < 90 && !r; i++) { const a = i * 2.4, q = 0.42 * Math.sqrt(i), x = c.x + Math.cos(a) * q, z = c.z + Math.sin(a) * q; r = this.rest([it], it, x, z, 0, true); } if (!r) r = this.rest([it], it, c.x, c.z, 0); if (!r) { this.drop(it); this.undoL.pop(); this.note('There is no room left for it'); return; }
    this.move([it], r); this.select(it); this.thud(it); this.note('Drag it where you want it');
  }

  /* ------------------------------------------- the things ------------------------------------------- */
  name(k) { const d = assetDef(k); return (d && d.meta && d.meta.name) || k.replace(/^found_.*/, 'Found object').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()); }
  make(row, uid = this.uid++) {
    const g = this.g, [k, x, y, z, yaw, lay, hang, tint] = row; let p = null; g.net.act(() => { try { p = g.map.addProp(k, x, y, z, yaw, false, this.scene.quat(yaw, lay)); } catch { p = null; } }); if (!p) return null; if (p.still || p.car || p.veh) { g.net.act(() => g.map.removeProp(p)); return null; } p.home = null; p.body.setBodyType(g.RAPIER.RigidBodyType.Fixed, false); if (tint) g.net.act(() => g.tools.paint(p, tint));
    if (!this.boxes.has(k)) { const t = p.group.position.clone(), q = p.group.quaternion.clone(), par = p.group.parent; p.group.position.set(0, 0, 0); p.group.quaternion.identity(); p.group.removeFromParent(); p.group.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(p.group); p.group.position.copy(t); p.group.quaternion.copy(q); par.add(p.group); p.group.updateMatrixWorld(true); this.boxes.set(k, b); }
    const it = { u: uid, k, p, yaw, lay, hang: !!hang, tint, pos: V(x, y, z), q: new THREE.Quaternion(), local: this.boxes.get(k), box: new THREE.Box3(), cols: [] }; const bi = this.scene.quat(yaw, lay).clone().invert(), bt = p.body.translation(); p.body.wakeUp && p.body.setTranslation(plain(it.pos), false); g.world.propagateModifiedBodyPositionsToColliders();
    for (const c of p.cols) if (c.isValid() && !c.isSensor()) { const t = c.translation(), r = c.rotation(); it.cols.push({ s: c.shape, t: V(t.x - bt.x, t.y - bt.y, t.z - bt.z).applyQuaternion(bi), q: bi.clone().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w)) }); } this.pose(it); this.items.push(it); return it;
  }
  drop(it) { const g = this.g, i = this.items.indexOf(it); if (i >= 0) this.items.splice(i, 1); g.net.act(() => g.map.removeProp(it.p)); if (this.sel === it) this.sel = null; }
  /** Body, picture and measures follow pos, yaw and the way it lies. */
  pose(it) { it.q.copy(this.scene.quat(it.yaw, it.lay)); it.p.body.setTranslation(plain(it.pos), false); it.p.body.setRotation(plainQ(it.q), false); it.p.group.position.copy(it.pos); it.p.group.quaternion.copy(it.q); it.box.makeEmpty(); const b = it.local; for (let i = 0; i < 8; i++) it.box.expandByPoint(_v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyQuaternion(it.q)); this.stale = true; }
  foot(it) { return it.pos.y + it.box.min.y; }
  sync() { const w = this.g.world; w.propagateModifiedBodyPositionsToColliders(); w.updateSceneQueries(); this.stale = false; }
  rows() { return this.items.map((it) => rowOf(it.k, it.pos.x, it.pos.y + (it.hang ? 0 : 0.002), it.pos.z, it.yaw, it.lay, it.hang ? 1 : 0, it.tint || 0)); }
  itemOf(c) { const i = this.g.colliderInfo.get(c.handle); return i && i.prop ? this.byProp(i.prop) : null; }
  byProp(p) { return this.items.find((i) => i.p === p) || null; }
  /** What counts as solid while the things in `skip` move: the shell of the room and everything else in it. */
  sees(skip) { const set = new Set(skip.map((i) => i.p)); return (c) => { const i = this.g.colliderInfo.get(c.handle); if (!i) return false; if (i.type === 'prop') return !!i.prop && !set.has(i.prop) && !!this.byProp(i.prop); return i.type === 'static'; }; }
  each(it, pos, f) { for (const c of it.cols) { _v.copy(c.t).applyQuaternion(it.q).add(pos); _q.copy(it.q).multiply(c.q); const r = f(plain(_v), plainQ(_q), c.s); if (r) return r; } return null; }
  free(it, pos, sees) { const w = this.g.world, F = this.g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS; return !this.each(it, pos, (t, r, s) => w.intersectionWithShape(t, r, s, F, undefined, undefined, undefined, sees)); }
  /** How far it falls from here, and onto what. */
  fall(it, pos, sees, max = 6) { const w = this.g.world, F = this.g.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, D = { x: 0, y: -1, z: 0 }, best = { d: max, on: null }; this.each(it, pos, (t, r, s) => { const h = w.castShape(t, r, D, s, 0, best.d, true, F, undefined, undefined, undefined, sees); if (h && h.time_of_impact < best.d) { best.d = h.time_of_impact; best.on = this.itemOf(h.collider); } return null; }); return best; }
  /** Only what can carry it: the room, and things that stand lower. What stands on it does not hold it up. */
  under(it) { const S = this.sees([it]), y = this.foot(it) - 0.004; return (c) => { if (!S(c)) return false; const o = this.itemOf(c); return !o || this.foot(o) < y; }; }
  /** Where it comes to rest at x, z when it is let go a little above y. floor: only if that is the floor. */
  rest(M, it, x, z, y, floor) {
    if (this.stale) this.sync(); const b = it.box, g = 0.012, sees = this.sees(M); x = clamp(x, OWN.x0 + g - b.min.x, OWN.x1 - g - b.max.x); z = clamp(z, OWN.z0 + g - b.min.z, OWN.z1 - 0.06 - g - b.max.z); const h = b.max.y - b.min.y, P = V(x, 0, z);
    if (!floor && Math.max(b.max.x - b.min.x, b.max.z - b.min.z) < 0.35 && y > 0.05) for (const s of [0, 0.05, 0.10, 0.15]) for (let k = 0; k < (s ? 8 : 1); k++) { // a little to the side, before it goes on top of a glass
      P.set(clamp(x + Math.cos(k * 0.7854) * s, OWN.x0 + g - b.min.x, OWN.x1 - g - b.max.x), y + 0.03 - b.min.y, clamp(z + Math.sin(k * 0.7854) * s, OWN.z0 + g - b.min.z, OWN.z1 - 0.06 - g - b.max.z)); if (P.y + b.max.y > OWN.h - 0.01 || !this.free(it, P, sees)) continue; const f = this.fall(it, P, sees); if (f.d > 0.12 || f.d < 0.012) continue; /* leans on something beside it */ P.y -= Math.max(0, f.d - 0.002); return P;
    }
    P.set(x, 0, z); for (const up of floor ? [0.04] : [0.03, 0.10, 0.22, 0.4, 0.65, 0.95, 1.3, 1.7, 2.1, 2.6, 3.1]) { const base = y + up; if (base + h > OWN.h - 0.01) break; P.y = base - b.min.y; if (!this.free(it, P, sees)) continue; const f = this.fall(it, P, sees); if (floor && f.on) return null; P.y -= Math.max(0, f.d - 0.002); return P; } return null;
  }
  /** M[0] goes to P, the others with it. */
  move(M, P) { const d = P.clone().sub(M[0].pos); for (const it of M) { it.pos.add(d); this.pose(it); } }
  /** Everything that stands on this, and on that, and so on. */
  riders(it) { if (this.stale) this.sync(); const on = new Map(); for (const o of this.items) if (o !== it && !o.hang) { const f = this.fall(o, _w.copy(o.pos).setY(o.pos.y + 0.01), this.under(o), 0.04); if (f.on) on.set(o, f.on); } const S = [], Q = [it]; while (Q.length) { const a = Q.pop(); for (const [o, b] of on) if (b === a && !S.includes(o)) { S.push(o); Q.push(o); } } return S; }
  /** Whatever has lost its support comes down. */
  settle() { for (let n = 0; n < 2; n++) { let any = false; for (const it of [...this.items].sort((a, b) => this.foot(a) - this.foot(b))) { if (it.hang) continue; if (this.stale) this.sync(); const sees = this.under(it), P = _w.copy(it.pos); P.y += 0.006; if (!this.free(it, P, sees)) continue; const f = this.fall(it, P, sees), d = f.d - 0.006; if (d > 0.006) { it.pos.y -= d - 0.002; this.pose(it); any = true; } } if (!any) break; } if (this.stale) this.sync(); }

  /* ------------------------------------------- finger and mouse ------------------------------------------- */
  ray(x, y) { const c = this.cam; _v.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, 0.5).unproject(c); const o = c.position.clone(), d = _v.sub(o).normalize().clone(), B = OWN; let a = 0, b = 90; for (const [k, lo, hi] of [['x', B.x0 + 0.01, B.x1 - 0.01], ['y', 0.013, B.h - 0.01], ['z', B.z0 + 0.01, B.z1 - 0.01]]) { if (k === 'y') { if (d.y < -1e-6) a = Math.max(a, (hi - o.y) / d.y); else if (o.y > hi) return null; continue; } if (Math.abs(d[k]) < 1e-6) { if (o[k] < lo || o[k] > hi) return null; continue; } const p = (lo - o[k]) / d[k], q = (hi - o[k]) / d[k]; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q) + 0.05); } if (a > b) return null; return { o: o.addScaledVector(d, a), d, a }; }
  cast(x, y, sees) { const r = this.ray(x, y); if (!r) return null; const R = this.g.RAPIER, h = this.g.world.castRayAndGetNormal(new R.Ray(plain(r.o), plain(r.d)), 60, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, sees); if (!h) return null; const t = h.timeOfImpact ?? h.toi; return { at: r.o.clone().addScaledVector(r.d, t), n: V(h.normal.x, h.normal.y, h.normal.z), it: this.itemOf(h.collider), far: r.a + t }; }
  /** Which thing is meant here? Small ones count from further away, since a bottle is only a few points wide. */
  hitAt(x, y) {
    if (this.stale) this.sync(); const h = this.cast(x, y, this.sees([])), px = innerHeight / (2 * Math.tan(this.cam.fov * Math.PI / 360)); let best = null, bs = 1e9; for (const it of this.items) { const c = it.box.getCenter(_w).add(it.pos), d = c.distanceTo(this.cam.position), size = it.box.getSize(_v).length() * 0.5 / d * px; if (size > 30) continue; if (h && h.it !== it && d > h.far + 0.9) continue; c.project(this.cam); const s = Math.hypot((c.x + 1) / 2 * innerWidth - x, (1 - c.y) / 2 * innerHeight - y); if (s < Math.max(size * 0.9, this.g.isMobile ? 24 : 11) && s < bs) { bs = s; best = it; } } if (best && (!h || !h.it || h.it.box.getSize(_v).length() > best.box.getSize(_w).length())) return best; return h ? h.it : null;
  }
  /** The foot of the thing keeps its distance to the finger, so it lands where it is seen to stand. */
  grab(p) { const it = p.it; this.mark(); p.drag = [it, ...this.riders(it)]; const f = _v.copy(it.pos).setY(this.foot(it)).project(this.cam); p.dx = (f.x + 1) / 2 * innerWidth - p.x0; p.dy = (1 - f.y) / 2 * innerHeight - p.y0; this.pad.classList.add('drag'); }
  pull() {
    const p = this.ptr, M = p.drag, it = M[0]; if (!p.dirty) return; p.dirty = false; if (this.stale) this.sync(); let h = this.cast(p.x + p.dx, p.y + p.dy, this.sees(M)); if (it.hang) { const w = this.cast(p.x, p.y, this.sees(M)); if (w && !w.it && Math.abs(w.n.y) < 0.6) h = w; } else if ((!h || !h.it) && it.box.max.y - it.box.min.y < 0.55 && it.box.max.x - it.box.min.x < 0.6) { const w = this.cast(p.x, p.y, this.sees(M)); if (w && w.it && w.n.y > 0.6) h = w; } // a vase held over the front edge of a table belongs on it
    if (!h) return; let r = null; const b = it.box, side = h.n.y < 0.6;
    if (side && !h.it && it.hang) { // onto the wall, with its back to it
      const yaw = Math.atan2(h.n.x, h.n.z); if (Math.abs(it.yaw - yaw) > 1e-4) { it.yaw = yaw; this.pose(it); this.sync(); } const c = it.box, m = 0.012, P = V(h.at.x, h.at.y - (c.min.y + c.max.y) / 2, h.at.z); P.x = clamp(P.x, OWN.x0 + m - c.min.x, OWN.x1 - m - c.max.x); P.z = clamp(P.z, OWN.z0 + m - c.min.z, OWN.z1 - 0.06 - m - c.max.z); P.y = clamp(P.y, 0.03 - c.min.y, OWN.h - m - c.max.y); if (this.free(it, P, this.sees(M))) r = P;
    } else { let x = h.at.x, z = h.at.z, y = h.at.y; if (side) { const top = h.it ? h.it.pos.y + h.it.box.max.y : 9; if (h.it && top - y < 0.28) y = top; else { y = h.it ? Math.max(0, this.foot(h.it)) : 0; x = h.at.x + h.n.x * (b.max.x - b.min.x) / 2; z = h.at.z + h.n.z * (b.max.z - b.min.z) / 2; } } r = this.rest(M, it, x, z, y); if (r && it.hang) r.y = Math.max(r.y, it.pos.y); }
    if (r) this.move(M, r);
  }
  select(it) {
    this.sel = it; this.itemEl.hidden = !it; const n = this.items.length; this.what.textContent = it ? `${this.name(it.k)}${it.lay ? `, ${LIE[it.lay]}` : ''}` : `${n} of ${LIMIT} objects`; if (it) { this.btn.hang.setAttribute('aria-pressed', it.hang); this.btn.lay.textContent = it.lay === LAYS.length - 1 ? 'Stand up' : it.lay ? 'Roll over' : 'Lay down'; } this.btn.undo.disabled = !this.undoL.length;
  }
  turn(a, quiet) { const it = this.sel; if (!it) return; const now = performance.now(); if (!quiet || now - (this.tm || 0) > 700) this.mark(); this.tm = now; const M = [it, ...this.riders(it)], q = _q.setFromAxisAngle(UP, a).clone(); for (const o of M) { if (o !== it) o.pos.sub(it.pos).applyQuaternion(q).add(it.pos); o.yaw = Math.atan2(Math.sin(o.yaw + a), Math.cos(o.yaw + a)); this.pose(o); } const b = it.box, m = 0.012, P = it.pos.clone(); P.x = clamp(P.x, OWN.x0 + m - b.min.x, OWN.x1 - m - b.max.x); P.z = clamp(P.z, OWN.z0 + m - b.min.z, OWN.z1 - 0.06 - m - b.max.z); this.move(M, P); this.sync(); if (!it.hang && !this.free(it, _w.copy(it.pos).setY(it.pos.y + 0.01), this.sees(M))) { const r = this.rest(M, it, it.pos.x, it.pos.z, this.foot(it)); if (r) this.move(M, r); } }
  lift(d, quiet) { const it = this.sel, now = performance.now(); if (!quiet || now - (this.tm || 0) > 700) this.mark(); this.tm = now; const M = [it, ...this.riders(it)], P = it.pos.clone(); if (this.stale) this.sync(); P.y += d; if (P.y + it.box.max.y > OWN.h - 0.01) return; if (d > 0 ? !this.free(it, P, this.sees(M)) : false) { this.note('Something is in the way'); return; } if (d < 0) { const f = this.fall(it, _w.copy(it.pos).setY(it.pos.y + 0.004), this.sees(M), 0.06); P.y = it.pos.y - Math.min(-d, Math.max(0, f.d - 0.006)); if (f.on || f.d < 0.05) { it.hang = false; this.move(M, P); this.select(it); return; } } this.move(M, P); if (!it.hang) { it.hang = true; this.note('It stays up there until something hits it'); } this.select(it); }
  copy() {
    const s = this.sel; if (this.items.length >= LIMIT) { this.note(`${LIMIT} objects is the limit for one room`); return; } this.mark(); const it = this.make(rowOf(s.k, s.pos.x, 40, s.pos.z, s.yaw, s.lay, s.hang ? 1 : 0, s.tint)); if (!it) { this.undoL.pop(); return; } const w = s.box.max.x - s.box.min.x + 0.03, d = s.box.max.z - s.box.min.z + 0.03, f = this.foot(s); let r = null, low = null; if (s.hang) { for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const P = V(clamp(s.pos.x + i * w, OWN.x0 + 0.012 - it.box.min.x, OWN.x1 - 0.012 - it.box.max.x), s.pos.y, clamp(s.pos.z + j * d, OWN.z0 + 0.012 - it.box.min.z, OWN.z1 - 0.07 - it.box.max.z)); this.sync(); if (this.free(it, P, this.sees([it]))) { r = P; break; } } }
    for (let n = 1; n < 4 && !r; n++) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = this.rest([it], it, s.pos.x + i * w * n, s.pos.z + j * d * n, f); if (!q) continue; if (Math.abs(q.y - s.pos.y) < 0.02) { r = q; break; } low ||= q; } r ||= low; if (!r) { this.drop(it); this.undoL.pop(); this.note('There is no room left for it'); return; } this.move([it], r); this.select(it); this.thud(it);
  }
  thud(it) { const a = this.g.audio; if (a.ready) a.noiseHit(plain(it.pos), 'lowpass', 420, 0.8, 0.4, 0.08, { reverb: 0.1 }); }

  /* ------------------------------------------- one step back ------------------------------------------- */
  snap() { return { L: this.items.map((it) => [it.u, rowOf(it.k, it.pos.x, it.pos.y, it.pos.z, it.yaw, it.lay, it.hang ? 1 : 0, it.tint || 0)]), look: { ...this.look } }; }
  mark() { this.undoL.push(this.snap()); if (this.undoL.length > 40) this.undoL.shift(); this.btn.undo.disabled = false; }
  undo() { const s = this.undoL.pop(); if (!s) return; const keep = this.sel && this.sel.u; this.put(s.L, s.look); this.select(this.items.find((i) => i.u === keep) || null); }
  put(L, look) { const M = new Map(L); for (const it of this.items.slice()) if (!M.has(it.u)) this.drop(it); for (const [u, r] of L) { const it = this.items.find((i) => i.u === u); if (!it) this.make(r, u); else { it.pos.set(r[1], r[2], r[3]); it.yaw = r[4]; it.lay = r[5]; it.hang = !!r[6]; this.pose(it); } } this.sync(); if (look) this.wear(look); }
  wear(look) { this.look = { ...look }; this.scene.dress(this.look); this.scene.light(null); this.scene.light('own'); }

  /* ------------------------------------------- the two sheets ------------------------------------------- */
  shut() { this.sheet.hidden = true; this.sheet.dataset.s = ''; for (const a of ['look', 'rooms']) this.btn[a].setAttribute('aria-pressed', 'false'); }
  openSheet(s) { if (this.sheet.dataset.s === s && !this.sheet.hidden) { this.shut(); return; } this.shut(); this.sheet.dataset.s = s; this.sheet.hidden = false; this.btn[s].setAttribute('aria-pressed', 'true'); this.sheet.scrollTop = 0; this.fill(); }
  fill() {
    const S = this.sheet, el = (t, x, p = {}) => { const e = document.createElement(t); if (x) e.textContent = x; for (const k in p) k in e ? (e[k] = p[k]) : e.setAttribute(k, p[k]); return e; }, bt = (t, k, v, on, sw) => { const b = el('button', '', { type: 'button' }); b.dataset.k = k; b.dataset.v = v; if (on !== undefined) b.setAttribute('aria-pressed', on); if (sw) { const i = el('i'); i.style.background = sw; b.append(i); } b.append(t); return b; }, top = S.scrollTop; S.textContent = '';
    if (S.dataset.s === 'look') for (const [t, set, k] of [['Walls', WALLS, 'w'], ['Floor', FLOORS, 'f'], ['Light', LIGHTS, 'l']]) { S.append(el('h3', t)); const r = el('div', '', { className: 'row' }); for (const d of set) r.append(bt(d[1], k, d[0], this.look[k] === d[0], k === 'l' ? d[2] : SWATCH[d[0]])); S.append(r); }
    else { S.append(el('h3', 'Start from a ready room')); const r = el('div', '', { className: 'row' }); for (const n of Object.keys(STARTERS)) r.append(bt(n, 'start', n)); S.append(r, el('h3', 'Rooms you kept on this device')); const L = this.saved(); for (let i = 0; i < 5; i++) { const q = L[i], d = el('div', '', { className: 'slot' }); d.append(el('span', q ? `Room ${i + 1}: ${q.L.length} ${q.L.length === 1 ? 'object' : 'objects'}` : `Room ${i + 1}: empty`)); const o = bt('Open', 'open', i); o.disabled = !q; d.append(o, bt(q ? 'Replace' : 'Keep', 'keep', i)); S.append(d); } }
    S.scrollTop = top;
  }
  saved() { try { const L = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(L) ? L.slice(0, 5).map((q) => { const c = this.scene.check(q); return c && { L: c.L.filter(Boolean), look: c.look }; }) : []; } catch { return []; } }
  pick(k, v, b) {
    this.g.audio.ui && this.g.audio.ui(); if (k === 'w' || k === 'f' || k === 'l') { this.mark(); this.wear({ ...this.look, [k]: v }); this.fill(); return; } if (k === 'start') { if (!Object.hasOwn(STARTERS, v)) return; this.mark(); this.put(rowsOf(STARTERS[v](), this.g).map((r) => [this.uid++, r]), null); this.settle(); this.select(null); this.shut(); return; }
    const L = this.saved(), i = +v; if (k === 'open' && L[i]) { this.mark(); this.put(L[i].L.map((r) => [this.uid++, r]), L[i].look); this.select(null); this.shut(); return; }
    if (k === 'keep') { if (L[i] && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again'; return; } while (L.length < i) L.push(null); L[i] = { L: this.rows(), look: { ...this.look } }; try { localStorage.setItem(KEY, JSON.stringify(L)); this.fill(); this.note(`Kept as room ${i + 1}`); } catch { this.note('This browser does not let the game keep anything'); } }
  }

  /* ------------------------------------------- the camera ------------------------------------------- */
  show() { this.fit(false); this.btn.zoom.textContent = this.close ? 'Zoom out' : 'Zoom in'; this.btn.zoom.setAttribute('aria-pressed', this.close); this.btn.view.textContent = this.view ? `View: ${VIEWS[this.view][0].toLowerCase()}` : 'View'; }
  /** The camera stands where the whole room just fits between the buttons, or close to what is selected. */
  fit(now) {
    const c = this.cam, W = innerWidth, H = innerHeight, [, dir, side] = VIEWS[this.view], d = dir.clone().normalize(); this.size = `${W}x${H}`; c.aspect = W / H; c.updateProjectionMatrix(); this.scene.sides && this.scene.sides(side); const T = V(), E = V(), bar = W >= 1100 && H >= 600 ? 214 : 150;
    if (this.close) { if (this.sel) this.sel.box.getCenter(T).add(this.sel.pos); else T.set(MID.x, 0.7, MID.z); E.copy(T).addScaledVector(d, this.view === 3 ? 3.9 : 4.2); } else {
      const P = []; for (const x of [OWN.x0, OWN.x1]) for (const z of [OWN.z0, OWN.z1]) for (const y of z === OWN.z1 && this.view !== 3 ? [0] : [0, H < 420 ? 1.9 : OWN.h]) P.push(V(x, y, z)); /* on a small screen the walls may run out of the picture */ T.set(MID.x, this.view === 3 ? 0 : 1.1, MID.z); const mx = 1 - 2 * bar / W, my = 1 - 2 * 10 / H; let a = 3, b = 90; const q = new THREE.PerspectiveCamera(c.fov, c.aspect, 0.1, 300), look = (k) => { q.position.copy(T).addScaledVector(d, k); q.up.set(0, this.view === 3 ? 0 : 1, this.view === 3 ? -1 : 0); q.lookAt(T); q.updateMatrixWorld(true); };
      const box = (k) => { look(k); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of P) { _v.copy(p).project(q); if (_v.z > 1) return null; x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); } return [x0, x1, y0, y1]; }; for (let i = 0; i < 24; i++) { const k = (a + b) / 2, r = box(k); if (r && r[1] - r[0] <= 2 * mx && r[3] - r[2] <= 2 * my) b = k; else a = k; }
      const r = box(b), t = Math.tan(c.fov * Math.PI / 360) * b, sx = (r[0] + r[1]) / 2 * t * c.aspect, sy = (r[2] + r[3]) / 2 * t; const X = V(1, 0, 0).applyQuaternion(q.quaternion), Y = V(0, 1, 0).applyQuaternion(q.quaternion); T.addScaledVector(X, sx).addScaledVector(Y, sy); E.copy(T).addScaledVector(d, b); }
    this.toE = E; this.toT = T; if (now) { this.from.copy(E); this.at.copy(T); } this.aim();
  }
  aim() { const c = this.cam, top = this.view === 3; c.position.copy(this.from); c.up.set(0, top ? 0 : 1, top ? -1 : 0); c.lookAt(this.at); c.updateMatrixWorld(true); }
  frame(dt) {
    const g = this.g, k = 1 - Math.exp(-dt * 11); if (this.size !== `${innerWidth}x${innerHeight}`) this.fit(true); if (this.toE && this.from.distanceToSquared(this.toE) + this.at.distanceToSquared(this.toT) > 1e-6) { this.from.lerp(this.toE, k); this.at.lerp(this.toT, k); this.aim(); }
    const p = this.ptr; if (p && p.drag) this.pull(); else if (this.hover && !p) { this.pad.classList.toggle('over', !!this.hitAt(...this.hover)); this.hover = null; } if (this.stale) this.sync();
    const s = this.sel, F = this.frameBox; F.visible = !!s; if (s) { s.local.getCenter(_v); s.local.getSize(_w).addScalar(0.02); F.position.copy(_v).applyQuaternion(s.q).add(s.pos); F.quaternion.copy(s.q); F.scale.copy(_w); }
    if (g.playerBody.root) g.playerBody.root.visible = false; g.map.update(dt, g.simTime, this.cam); g.audio.updateListener(this.cam); g.renderer.shadowMap.autoUpdate = true; g.drawWorld(this.cam);
  }
}
const _v = V(), _w = V(), _q = new THREE.Quaternion();
