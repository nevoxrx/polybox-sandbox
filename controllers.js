// controllers.js - gamepads, Joy-Cons, VR controllers and hand gestures. Every input has a name and every action has a row; the
// table that joins the two belongs to the player and can be changed button by button. Keyboard and mouse stay exactly as they are.
import { clamp } from './map.js';
import { JoyCons } from './joycon.js';

const KEY = 'polybox.controls';
/** The gamepads, or none where the page is not allowed to see them. */
const gamepads = () => { try { return (navigator.getGamepads && navigator.getGamepads()) || []; } catch { return []; } };

/* ------------------------------------------------- what can be done ------------------------------------------------- */
/** [id, name]. The same words are shown in the settings. */
export const ACTIONS = {
  foot: { name: 'On foot', list: [
    ['fire', 'Fire, grab with a tool, throw'], ['aim', 'Aim, second function of a tool'], ['jump', 'Jump, up when flying'], ['crouch', 'Crouch, down when flying'], ['sprint', 'Sprint'], ['reload', 'Reload, unfreeze'], ['use', 'Use, open, get in'], ['grab', 'Pick up, put down'],
    ['grabR', 'Right hand grabs', 'hand'], ['grabL', 'Left hand grabs', 'hand'], ['bare', 'Put the weapon away', 'hand'], ['walk', 'Walk by moving this hand', 'gest'], ['next', 'Next weapon'], ['prev', 'Previous weapon'], ['mode', 'Fire mode'], ['kick', 'Kick'], ['stomp', 'Stomp'], ['inspect', 'Look at the weapon'], ['turn', 'Turn what you hold'], ['far', 'Push it away'], ['near', 'Pull it closer'], ['hands', 'One hand or two'], ['lid', 'Open or close a lid'], ['point', 'Point at something'],
    ['fly', 'Fly'], ['spawn', 'Spawn menu'], ['pause', 'Pause'], ['photo', 'Photo mode', 'flat'], ['undo', 'Undo'], ['person', 'Random person'], ['chat', 'Chat', 'flat'], ['voice', 'Talk in voice chat (hold)'], ['rp', 'Role play list', 'flat'], ['hide', 'Hide the UI', 'flat'], ['zoomin', 'Zoom in', 'flat'], ['zoomout', 'Zoom out', 'flat'], ['gyro', 'Aim by moving the controller (hold)', 'gyro'], ['centre', 'Centre the motion', 'gyro'],
  ] },
  car: { name: 'In a vehicle', list: [
    ['gas', 'Accelerate'], ['brakeC', 'Brake, reverse'], ['walk', 'Steer by moving this hand', 'gest'], ['hand', 'Handbrake, raise'], ['act', 'Special function, lower'], ['boost', 'More speed'], ['fire', 'Claw, gun, first tool'], ['aim', 'Second tool'], ['horn', 'Horn'], ['view', 'Camera'], ['lights', 'Lights'], ['exit', 'Get out'], ['seat', 'Other seat'], ['doorf', 'Front doors'], ['doorr', 'Rear doors'],
    ['spawn', 'Spawn menu'], ['pause', 'Pause'], ['photo', 'Photo mode', 'flat'], ['chat', 'Chat', 'flat'], ['voice', 'Talk in voice chat (hold)'], ['hide', 'Hide the UI', 'flat'],
  ] },
  air: { name: 'In an aircraft', list: [
    ['thrU', 'More power, up'], ['thrD', 'Less power, down'], ['walk', 'Steer by moving this hand', 'gest'], ['rudL', 'Rudder left'], ['rudR', 'Rudder right'], ['fire', 'Gun'], ['aim', 'Fire the weapon'], ['nextw', 'Next weapon'], ['brake', 'Brakes'], ['ab', 'Afterburner'], ['gear', 'Landing gear'], ['flaps', 'Flaps'], ['nose', 'Nose or tilt'], ['engine', 'Engines'], ['ap', 'Autopilot'], ['lights', 'Lights'], ['doors', 'Doors'], ['view', 'Camera'], ['exit', 'Get out'], ['eject', 'Ejection seat'], ['fail', 'Failures', 'flat'], ['crew', 'Crew', 'flat'],
    ['spawn', 'Spawn menu'], ['pause', 'Pause'], ['photo', 'Photo mode', 'flat'], ['chat', 'Chat', 'flat'], ['voice', 'Talk in voice chat (hold)'],
  ] },
  photo: { name: 'Photo mode', list: [
    ['shot', 'Take the picture'], ['leave', 'Leave photo mode'], ['up', 'Camera up'], ['down', 'Camera down'], ['zoomin', 'Zoom in'], ['zoomout', 'Zoom out'], ['tabP', 'Setting before'], ['tabN', 'Next setting'], ['less', 'Less of it'], ['more', 'More of it'], ['rollL', 'Tilt left'], ['rollR', 'Tilt right'], ['focus', 'Focus here'], ['clock', 'Freeze, slow, run'], ['clean', 'Hide the buttons'],
  ] },
  menu: { name: 'In menus', list: [['select', 'Select'], ['back', 'Back'], ['close', 'Close the menu'], ['tabP', 'Tab before'], ['tabN', 'Next tab'], ['spawn', 'Close the spawn menu']] },
};

/* ------------------------------------------------- what can be pressed ------------------------------------------------- */
const PADN = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', 'Up', 'Down', 'Left', 'Right', 'Home', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
const DIRS = { 'L^': 'Left stick up', Lv: 'Left stick down', 'L<': 'Left stick left', 'L>': 'Left stick right', 'R^': 'Right stick up', Rv: 'Right stick down', 'R<': 'Right stick left', 'R>': 'Right stick right' };
const DPAD = { Up: 'D-pad up', Down: 'D-pad down', Left: 'D-pad left', Right: 'D-pad right', LS: 'Left stick press', RS: 'Right stick press', P1: 'Extra 1', P2: 'Extra 2', P3: 'Extra 3', P4: 'Extra 4', P5: 'Extra 5', P6: 'Extra 6', ...DIRS };
export const LABELS = {
  xbox: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', Back: 'View', Start: 'Menu', Home: 'Guide', ...DPAD },
  ps: { A: 'Cross', B: 'Circle', X: 'Square', Y: 'Triangle', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', Back: 'Create', Start: 'Options', Home: 'PS', ...DPAD, P1: 'Touchpad' },
  joy: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR', Back: 'Minus', Start: 'Plus', Home: 'Home', Cap: 'Capture', SLl: 'Left SL', SRl: 'Left SR', SLr: 'Right SL', SRr: 'Right SR', ...DPAD },
  vr: { RT: 'Right trigger', RG: 'Right grip', LT: 'Left trigger', LG: 'Left grip', A: 'A', B: 'B', X: 'X', Y: 'Y', LS: 'Left stick press', RS: 'Right stick press', ...DIRS },
  hands: {},
};
export const GESTURES = { pinch: 'pinch', fist: 'fist', point: 'point', gun: 'finger gun', two: 'two fingers', three: 'three fingers', rock: 'index and little finger', call: 'thumb and little finger', up: 'thumb up', down: 'thumb down', palm: 'open palm' };
for (const [s, n] of [['R', 'Right'], ['L', 'Left']]) for (const [k, t] of Object.entries(GESTURES)) LABELS.hands[`${s}:${k}`] = `${n} hand: ${t}`;
/** The buttons that can be held to give the others a second meaning. */
export const MODS = { pad: ['LB', 'Back'], joy: ['LB', 'Back'], vr: ['X'], hands: [] };
export const KINDS = { pad: 'Gamepad', joy: 'Joy-Con', vr: 'VR controllers', hands: 'Hand gestures' };

const PAD = {
  foot: { fire: 'RT', aim: 'LT', jump: 'A', crouch: 'B', reload: 'X', use: 'Y', prev: 'LB', next: 'RB', sprint: 'LS', kick: 'RS', grab: 'Up', stomp: 'Down', mode: 'Left', inspect: 'Right', spawn: 'Back', pause: 'Start', fly: 'LB+A', lid: 'LB+B', hands: 'LB+X', turn: 'LB+Y', far: 'LB+RT', near: 'LB+LT', photo: 'LB+Up', undo: 'LB+Down', hide: 'LB+Left', person: 'LB+Right', point: 'LB+RB', centre: 'LB+RS', chat: 'LB+Start', rp: 'LB+Back', voice: 'Back+A', zoomin: 'Back+RB', zoomout: 'Back+LB' },
  car: { gas: 'RT', brakeC: 'LT', hand: 'A', act: 'X', boost: 'B', exit: 'Y', fire: 'RB', aim: 'LB', horn: 'LS', view: 'RS', lights: 'Up', seat: 'Down', doorf: 'Left', doorr: 'Right', spawn: 'Back', pause: 'Start', photo: 'Back+Up', chat: 'Back+Start', hide: 'Back+Left', voice: 'Back+A' },
  air: { thrU: 'RT', thrD: 'LT', rudL: 'LB', rudR: 'RB', fire: 'A', aim: 'X', brake: 'B', exit: 'Y', nextw: 'LS', view: 'RS', engine: 'Up', gear: 'Down', flaps: 'Left', nose: 'Right', spawn: 'Back', pause: 'Start', ap: 'Back+A', ab: 'Back+RT', lights: 'Back+B', doors: 'Back+X', eject: 'Back+Y', fail: 'Back+Up', crew: 'Back+Down', photo: 'Back+Left', chat: 'Back+Start' },
  photo: { shot: 'A', leave: 'B', clock: 'X', focus: 'Y', up: 'RB', down: 'LB', zoomin: 'RT', zoomout: 'LT', tabP: 'Up', tabN: 'Down', less: 'Left', more: 'Right', rollL: 'LS', rollR: 'RS', clean: 'Back' },
  menu: { select: 'A', back: 'B', close: 'Start', tabP: 'LB', tabN: 'RB', spawn: 'Back' },
};
export const DEFAULTS = {
  pad: PAD,
  joy: { ...PAD, foot: { ...PAD.foot, centre: 'Home', gyro: 'SLr' } },
  vr: {
    foot: { fire: 'RT', aim: 'LT', grabR: 'RG', grabL: 'LG', jump: 'A', reload: 'B', use: 'Y', spawn: 'X', sprint: 'LS', kick: 'RS', next: 'R^', prev: 'Rv', fly: 'X+A', inspect: 'X+B', undo: 'X+Y', mode: 'X+RT', stomp: 'X+RS', crouch: 'X+LS', lid: 'X+RG', point: 'X+LT', far: 'X+R^', near: 'X+Rv', turn: 'X+LG' },
    car: { gas: 'RT', brakeC: 'LT', hand: 'A', act: 'X+A', boost: 'B', exit: 'Y', fire: 'RG', aim: 'LG', horn: 'LS', view: 'RS', lights: 'R^', seat: 'Rv', doorf: 'X+RG', doorr: 'X+LG', spawn: 'X' },
    air: { thrU: 'RT', thrD: 'LT', rudL: 'R<', rudR: 'R>', fire: 'RG', aim: 'A', brake: 'B', exit: 'Y', nextw: 'R^', view: 'RS', lights: 'Rv', gear: 'X+A', flaps: 'X+B', engine: 'X+RT', nose: 'X+RG', ap: 'X+LG', doors: 'X+Y', ab: 'X+LT', spawn: 'X' },
    photo: { leave: 'B' }, menu: { select: 'RT', back: 'B', close: 'X', tabP: 'LG', tabN: 'RG' },
  },
  hands: {
    foot: { fire: 'R:pinch', grabR: 'R:fist', grabL: 'L:fist', walk: 'L:pinch', jump: 'L:two', kick: 'R:two', reload: 'R:three', use: 'L:three', next: 'R:up', prev: 'R:down', spawn: 'L:rock', inspect: 'R:rock', crouch: 'L:call', bare: 'R:call', fly: 'L:up', undo: 'L:down', point: 'R:point', sprint: 'L:gun', aim: 'R:gun' },
    car: { gas: 'R:pinch', brakeC: 'R:fist', walk: 'L:pinch', hand: 'L:fist', exit: 'L:three', view: 'R:two', horn: 'R:point', lights: 'R:three', act: 'L:two', spawn: 'L:rock', fire: 'R:gun', aim: 'L:gun' },
    air: { thrU: 'R:up', thrD: 'R:down', walk: 'L:pinch', fire: 'R:pinch', aim: 'R:gun', brake: 'L:fist', exit: 'L:three', view: 'R:two', gear: 'R:three', flaps: 'L:two', engine: 'R:rock', spawn: 'L:rock' },
    photo: { shot: 'R:pinch', leave: 'L:three' }, menu: { select: 'R:pinch', back: 'L:three', close: 'L:rock' },
  },
};

/* actions that are nothing but a key on the keyboard */
const KEYS = {
  jump: 'Space', crouch: 'KeyC', reload: 'KeyR', use: 'KeyE', grab: 'KeyF', mode: 'KeyB', kick: 'KeyX', stomp: 'KeyN', inspect: 'KeyI', hands: 'KeyH', lid: 'KeyL', point: 'KeyP', fly: 'KeyV', photo: 'KeyK', undo: 'KeyZ', person: 'KeyG', chat: 'Enter', voice: 'KeyO', rp: 'KeyY', hide: 'KeyU', zoomin: 'Equal', zoomout: 'Minus',
  hand: 'Space', act: 'KeyC', boost: 'ShiftLeft', horn: 'KeyH', view: 'KeyV', lights: 'KeyL', exit: 'KeyE', seat: 'KeyX', doorf: 'KeyO', doorr: 'KeyP',
  brake: 'Space', ab: 'ShiftLeft', nextw: 'KeyR', gear: 'KeyG', flaps: 'KeyF', nose: 'KeyN', engine: 'KeyB', ap: 'KeyZ', eject: 'KeyJ', fail: 'KeyM', crew: 'KeyI',
};
const PHOTO = { shot: 'Enter', leave: 'Escape', up: 'Space', down: 'KeyC', tabP: 'ArrowUp', tabN: 'ArrowDown', less: 'ArrowLeft', more: 'ArrowRight', rollL: 'KeyQ', rollR: 'KeyE', focus: 'KeyF', clock: 'KeyX', clean: 'KeyH' };
const REPEAT = new Set(['less', 'more', 'zoomin', 'zoomout', 'far', 'near']);

/** A dead zone in the middle, then a curve that leaves small movements small. */
export function curve(x, y, dead, pow = 1.7) { const l = Math.hypot(x, y); if (l <= dead) return [0, 0]; const k = Math.pow(Math.min(1, (l - dead) / (0.96 - dead)), pow) / l; return [x * k, y * k]; }

/** One device: a value 0..1 for every named input, and two sticks. */
export class Device {
  constructor(kind, id, name, style) { this.kind = kind; this.id = id; this.name = name; this.style = style; this.v = {}; this.lx = this.ly = this.rx = this.ry = 0; this.eaten = new Set(); this.mod = {}; this.hit = new Set(); this.old = {}; }
  set(n, x) { this.v[n] = x; }
  dirs() { for (const [n, x] of [['L<', -this.lx], ['L>', this.lx], ['L^', -this.ly], ['Lv', this.ly], ['R<', -this.rx], ['R>', this.rx], ['R^', -this.ry], ['Rv', this.ry]]) this.v[n] = x > 0.62 ? x : 0; }
}

/** With two hands in the game the shoulder buttons take hold of things. */
const HOLDS = { grabR: 'RB', grabL: 'LT', aim: '', next: 'LB+RB', point: '', near: '', bare: 'LB+LT' };

export class Controllers {
  /** h: { keys, input, touch, pad, drive, turnView(dx, dy), cycle(dir), setMode, getMode, freeLook() } */
  constructor(game, h) {
    this.g = game; this.h = h; this.dev = new Map(); this.S = { swap: false, invert: false, dead: 0.14, look: 1, rumble: true, motion: 'aim', gyro: 1, turn: 'snap', assist: true, maps: {}, ...this.load() }; this.act = new Map(); this.ctx = 'menu'; this.on = false; this.kind = 'pad'; this.run = false; this.moved = false; this.rep = {}; this.fly = { on: false, x: 0, y: 0, rud: 0 }; this.stick = [0, 0]; this.T = 0;
    this.cur = { x: innerWidth / 2, y: innerHeight / 2, el: null, down: null, show: false, vx: 0, vy: 0 }; this.joy = new JoyCons(this); this.cursor();
    addEventListener('gamepadconnected', () => { this.seen = true; }); addEventListener('gamepaddisconnected', (e) => { for (const [k, d] of this.dev) if (d.src === e.gamepad.index || (d.srcs && d.srcs.includes(e.gamepad.index))) this.dev.delete(k); this.letGo(); });
    for (const t of ['mousemove', 'mousedown', 'touchstart']) addEventListener(t, (e) => { if (e.isTrusted && (t !== 'mousemove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 3)) this.idle(); }, { passive: true, capture: true });
    this.seen = !!navigator.getGamepads; this.joy.back();
  }
  /** Some pages, such as the one inside Claude, may not see controllers at all. */
  get refused() { try { navigator.getGamepads(); return false; } catch { return true; } }
  load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.S)); } catch { /* storage unavailable */ } this.tables = null; }

  /* ------------------------------------------- the table ------------------------------------------- */
  table(kind, ctx) { const T = this.tables ||= {}, k = `${kind}.${ctx}`; if (T[k]) return T[k]; const m = { ...(DEFAULTS[kind][ctx] || {}), ...(kind === 'joy' && ctx === 'foot' && this.S.motion === 'hands' ? HOLDS : {}), ...((this.S.maps[kind] || {})[ctx] || {}) }, mods = new Set(), combo = {}; for (const [a, i] of Object.entries(m)) { if (!i) { delete m[a]; continue; } const p = i.split('+'); if (p.length === 2) { mods.add(p[0]); (combo[p[1]] ||= []).push(p[0]); } } return (T[k] = { m, mods, combo }); }
  get(kind, ctx, action) { return this.table(kind, ctx).m[action] || ''; }
  /** Give an action an input. Whatever used that input in the same place loses it; its name comes back so it can be said. */
  bind(kind, ctx, action, inp) {
    const M = (this.S.maps[kind] ||= {}), C = (M[ctx] ||= {}); let lost = null; if (inp) for (const [a, i] of Object.entries(this.table(kind, ctx).m)) if (i === inp && a !== action) { C[a] = ''; lost = a; } C[action] = inp || ''; this.save(); return lost;
  }
  reset(kind, ctx) { if (this.S.maps[kind]) { if (ctx) delete this.S.maps[kind][ctx]; else delete this.S.maps[kind]; } this.save(); }
  label(inp, kind = this.kind) { if (!inp) return ''; const d = this.device(kind), L = LABELS[kind === 'pad' ? (d && d.style) || 'xbox' : kind]; return inp.split('+').map((p) => L[p] || p).join(' + '); }
  device(kind) { for (const d of this.dev.values()) if (d.kind === kind) return d; return null; }
  /** The label of the button that does what this key does, for the hints on the screen. */
  hint(key) { const a = { E: 'use', F: 'grab', L: 'lid', R: 'turn', H: 'hands', Click: 'fire' }[key], i = a && this.get(this.kind, 'foot', a); return i ? this.label(i) : key; }

  /** What this input does right now, in words. */
  says(kind, inp) { const T = this.table(kind, this.ctx).m, a = Object.keys(T).find((k) => T[k] === inp), q = a && ACTIONS[this.ctx] && ACTIONS[this.ctx].list.find((x) => x[0] === a); return q ? q[1] : ''; }
  /** The cursor goes to a place of the screen given from 0 to 1. A closed pinch holds it still, so it does not slip while pressing. */
  spot(u, v, still) { const c = this.cur, x = u * innerWidth, y = v * innerHeight, d = Math.hypot(x - c.x, y - c.y); if (this.ctx !== 'menu' || d < (still ? 26 : 1.5)) return; this.home = 0; c.x = clamp(x, 1, innerWidth - 2); c.y = clamp(y, 1, innerHeight - 2); if (c.down) this.drag(); else { const e = this.under().e; if (e) this.fire('pointermove', c.cap || e); } }

  /* ------------------------------------------- reading the devices ------------------------------------------- */
  poll() {
    const pads = gamepads(); let L = null, R = null; const live = new Set();
    for (const p of pads || []) {
      if (!p || !p.connected || p.mapping === 'xr-standard') continue; const id = p.id || '', jl = /joy-?con.*\(?\bl(eft)?\b\)?/i.test(id) && !/l\s*[+&\/]\s*r/i.test(id), jr = /joy-?con.*\(?\br(ight)?\b\)?/i.test(id) && !/l\s*[+&\/]\s*r/i.test(id), nin = /joy-?con|nintendo|057e|pro controller/i.test(id); if ((jl || jr || nin) && this.joy.has(jl ? 'L' : jr ? 'R' : 'any')) continue;
      if (jl && !L) { L = p; continue; } if (jr && !R) { R = p; continue; }
      const k = `g${p.index}`; let d = this.dev.get(k); if (!d) { d = new Device(nin ? 'joy' : 'pad', k, id, nin ? 'joy' : /054c|playstation|dualshock|dualsense|wireless controller/i.test(id) && !/xbox/i.test(id) ? 'ps' : 'xbox'); d.src = p.index; this.dev.set(k, d); this.hello(d); } live.add(k); this.read(d, p); d.gp = p;
    }
    if (L || R) { let d = this.dev.get('joy'); const n = `${L ? 'L' : ''}${R ? 'R' : ''}`; if (!d || d.half !== n) { d = new Device('joy', 'joy', L && R ? 'Joy-Cons' : `Joy-Con (${n})`, 'joy'); d.half = n; this.dev.set('joy', d); this.hello(d); } live.add('joy'); d.srcs = [L && L.index, R && R.index]; this.pair(d, L, R); d.gp = R || L; }
    const j = this.joy.device(); if (j) { live.add('hid'); if (this.dev.get('hid') !== j) { this.dev.set('hid', j); this.hello(j); } }
    for (const k of [...this.dev.keys()]) if ((k[0] === 'g' || k === 'joy' || k === 'hid') && !live.has(k)) this.dev.delete(k);
  }
  read(d, p) { for (let i = 0; i < p.buttons.length && i < PADN.length; i++) d.v[PADN[i]] = p.buttons[i].value || (p.buttons[i].pressed ? 1 : 0); const a = p.axes; d.lx = a[0] || 0; d.ly = a[1] || 0; if (p.mapping === 'standard' || a.length === 4) { d.rx = a[2] || 0; d.ry = a[3] || 0; } else { d.rx = a[2] || 0; d.ry = a[5] ?? a[3] ?? 0; } d.dirs(); }
  /** Two halves that the browser reports as two gamepads. The side buttons of each half would otherwise look like shoulder buttons. */
  pair(d, L, R) {
    const b = (p, i) => (p && p.buttons[i] ? p.buttons[i].value || (p.buttons[i].pressed ? 1 : 0) : 0), v = d.v; for (const i of [4, 6, 8, 10, 12, 13, 14, 15]) v[PADN[i]] = b(L, i); for (const i of [0, 1, 2, 3, 5, 7, 9, 11, 16]) v[PADN[i]] = b(R, i); v.SLl = b(L, 5); v.SRl = b(L, 7); v.SLr = b(R, 4); v.SRr = b(R, 6);
    const ax = (p, i) => (p && p.axes[i]) || 0; d.lx = ax(L, 0); d.ly = ax(L, 1); d.rx = ax(R, 2) || ax(R, 0); d.ry = ax(R, 3) || ax(R, 1); d.dirs();
  }
  hello(d) { if (this.g.ui && this.g.getMode && this.g.getMode() !== 'loading') this.g.ui.toast(`${d.kind === 'joy' ? 'Joy-Con' : d.kind === 'pad' ? 'Controller' : 'Device'} connected`); if (this.onChange) this.onChange(); }

  /* ------------------------------------------- from inputs to actions ------------------------------------------- */
  where() {
    const g = this.g, m = this.h.getMode(); if (m === 'loading') return 'none'; if (this.panelOpen) return 'menu'; if (m === 'photo') return g.photo.book ? 'menu' : 'photo';
    if (m !== 'play') return 'menu'; if ((g.friends && g.friends.open) || (g.rp && g.rp.panel) || (g.fail && g.fail.open) || (g.finder && g.finder.isOpen)) return 'menu'; const v = g.vehicles.driving; return !v ? 'foot' : v.isAir ? 'air' : 'car';
  }
  step(d, ctx, out) {
    const { m, mods, combo } = this.table(d.kind, ctx), v = d.v; let any = false;
    for (const n in v) { const x = v[n], o = d.old[n] || 0; if (x > 0.5 && !(o > 0.5)) { d.hit.add(n); any = true; } else if (x < 0.3) d.eaten.delete(n); }
    for (const n of mods) { const M = (d.mod[n] ||= { t: 0, used: false, tap: false }); M.tap = false; const x = v[n] || 0; if (x > 0.5) { if (!(d.old[n] > 0.5)) { M.t = this.T; M.used = false; } } else if (d.old[n] > 0.5 && !M.used && this.T - M.t < 0.5 && !d.eaten.has(n)) M.tap = true; }
    for (const [a, i] of Object.entries(m)) {
      const p = i.split('+'); let x; if (p.length === 2) { x = (v[p[0]] || 0) > 0.5 && !d.eaten.has(p[0]) ? v[p[1]] || 0 : 0; if (d.eaten.has(p[1]) && !(d.held && d.held[i])) x = 0; if (x > 0.5) { d.mod[p[0]].used = true; d.eaten.add(p[1]); (d.held ||= {})[i] = 1; } else if (d.held) delete d.held[i]; }
      else if (mods.has(i)) x = d.mod[i].tap ? 1 : 0; else x = d.eaten.has(i) || (combo[i] && combo[i].some((q) => (v[q] || 0) > 0.5 && !d.eaten.has(q))) ? 0 : v[i] || 0; if (x > (out[a] || 0)) out[a] = x;
    }
    for (const n in v) d.old[n] = v[n]; return any;
  }
  /** Everything that was held is let go; what is still pressed counts again only after it was released. */
  letGo() { for (const a of [...this.act.keys()]) this.up(a); this.act.clear(); for (const d of this.dev.values()) { for (const n in d.v) if (d.v[n] > 0.3) d.eaten.add(n); d.held = null; } this.stop(); }
  stop() { const t = this.h.touch; if (this.moved) { t.move.x = t.move.y = 0; this.moved = false; } t.sprint = false; this.run = false; const P = this.h.pad; if (P && this.drove) { P.steer = P.gas = P.brake = 0; this.drove = false; } this.fly.on = false; this.fly.x = this.fly.y = this.fly.rud = 0; }

  frame(dt) {
    this.T += dt; this._dt = dt; this.poll(); this.joy.frame(dt); if (!this.dev.size) { if (this.act.size) this.letGo(); if (this.on) this.idle(); return; }
    const ctx = this.where(); if (ctx !== this.ctx) { this.letGo(); this.ctx = ctx; this.cur.down = null; }
    if (this.waiting) { this.hear(); return; }
    const out = {}; let lx = 0, ly = 0, rx = 0, ry = 0, busy = null; const dead = this.S.dead;
    for (const d of this.dev.values()) {
      if (d.off) continue; const hit = ctx === 'none' ? (this.step(d, 'menu', {}), false) : this.step(d, ctx, out); const mag = Math.hypot(d.lx, d.ly), mag2 = Math.hypot(d.rx, d.ry); if (hit || mag > 0.3 || mag2 > 0.3) busy = d; const sw = this.S.swap && d.kind !== 'vr' && d.kind !== 'hands'; const [a, b, c, e] = sw ? [d.rx, d.ry, d.lx, d.ly] : [d.lx, d.ly, d.rx, d.ry]; if (Math.hypot(a, b) > Math.hypot(lx, ly)) { lx = a; ly = b; } if (Math.hypot(c, e) > Math.hypot(rx, ry)) { rx = c; ry = e; }
    }
    if (busy) this.wake(busy); if (ctx === 'none') return; this.val = out;
    for (const [a, x] of Object.entries(out)) { const was = this.act.has(a); if (!was && x > 0.45) { this.act.set(a, x); this.rep[a] = this.T + 0.42; this.down(a); } else if (was) { if (x < 0.3) { this.act.delete(a); this.up(a); } else { this.act.set(a, x); if (REPEAT.has(a) && this.T > this.rep[a]) { this.rep[a] = this.T + 0.09; this.down(a, true); } } } } for (const a of [...this.act.keys()]) if (!(a in out)) { this.act.delete(a); this.up(a); }
    if (ctx !== this.where()) return; // one of them opened or closed something
    const [mx, my] = curve(lx, ly, dead, 1.15), [vx, vy] = curve(rx, ry, dead), inv = this.S.invert ? -1 : 1, px = 1250 * dt * this.S.look; this.stick = [mx, my];
    if (ctx === 'menu') { this.point(dt, mx, my, vx, vy); return; } this.hide(); if (this.vr) { this.vr.sticks(mx, my, rx, ry, dt); return; } if (!this.on) { if (this.moved || this.drove) this.stop(); return; }
    if (ctx === 'photo') { const P = this.g.photo; if (mx || my || this.moved) { P.mv.x = mx; P.mv.y = my; this.moved = !!(mx || my); } if (vx || vy) P.look(vx * px * 0.9, vy * inv * px * 0.75, 0.0022); this.motion(dt); return; }
    this.go(mx, my); if (vx || vy) this.h.turnView(vx * px * (this.act.has('aim') ? 0.62 : 1), vy * inv * px * 0.72 * (this.act.has('aim') ? 0.62 : 1)); this.motion(dt);
  }
  /** Where the left stick goes: feet, a steering wheel or a control column. */
  go(mx, my) {
    const t = this.h.touch, P = this.h.pad, o = this.val || {}, H = this.g.airhud;
    if (this.ctx === 'foot') { if (mx || my || this.moved) { t.move.x = mx; t.move.y = my; this.moved = !!(mx || my); } if (this.run && Math.hypot(mx, my) < 0.25) this.run = false; if (this.run) t.sprint = true; else if (this.ran) t.sprint = false; this.ran = this.run; }
    else if (this.ctx === 'car') { P.steer = mx; P.gas = Math.max(0, o.gas || 0); P.brake = Math.max(0, o.brakeC || 0); if (Math.abs(my) > 0.5 && !P.gas && !P.brake && (this.vr || this.kind === 'hands')) { P.gas = Math.max(0, -my); P.brake = Math.max(0, my); } this.drove = true; }
    else if (this.ctx === 'air') {
      const F = this.fly, c = this.g.vehicles.driving, up = o.thrU || 0, dn = o.thrD || 0; F.x = mx; F.y = my; F.rud = (o.rudR || 0) - (o.rudL || 0); F.on = this.on; if (c.hover) { this.hold('Space', up > 0.35, 'up'); this.hold('KeyC', dn > 0.35, 'dn'); } else { this.hold('Space', false, 'up'); this.hold('KeyC', false, 'dn'); if (H.thr === null || H.was !== c) { H.thr = c.pwr; H.was = c; } H.thr = clamp(H.thr + (up - dn) * this.dt * 0.55, 0, 1.1); }
    }
  }
  hold(code, on, k) { const q = (this.hk ||= {}); if (!!q[k] === on) return; q[k] = on; this.key(code, on); }
  get dt() { return this._dt || 1 / 60; }
  key(code, on = true) { const K = { Space: ' ', Enter: 'Enter', Escape: 'Escape' }; (document.body || window).dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: K[code] || code.replace(/^(Key|Digit)/, '').toLowerCase(), bubbles: true, cancelable: true })); }

  down(a, again = false) {
    const g = this.g, h = this.h, i = h.input, ctx = this.ctx; g.audio.init();
    if (ctx === 'menu') { this.menu(a); return; }
    if (ctx === 'photo') { if (a === 'zoomin' || a === 'zoomout') { window.dispatchEvent(new WheelEvent('wheel', { deltaY: a === 'zoomin' ? -100 : 100 })); return; } if (PHOTO[a]) this.key(PHOTO[a]); return; }
    if (this.vr ? this.vr.act(a, true) : ctx === 'foot' && g.hands.act(a, true)) return;
    if (a === 'pause') { i.fire = i.ads = false; h.touch.fire = false; h.setMode('paused'); return; } if (a === 'spawn') { this.key('KeyQ'); return; }
    if (a === 'fire') { if (ctx === 'foot' && g.carry.busy) { g.carry.startThrow(); return; } if (ctx === 'foot' && !this.vr && g.desk.second()) return; i.fire = i.firePressed = true; if (g.isMobile) { h.touch.fire = true; if (ctx !== 'foot') h.touch.hold.add('fire'); } return; }
    if (a === 'aim') { i.ads = i.adsPressed = true; if (g.isMobile) { const d = g.weapons.def; if (ctx === 'foot' && !(d && (d.tool || d.melee || d.art))) h.touch.adsToggle = true; h.touch.hold.add('ads'); } return; }
    if (a === 'sprint') { this.run = !this.run; return; } if (a === 'next' || a === 'prev') { h.cycle(a === 'next' ? 1 : -1); this.buzz(0, 0.2, 25); return; }
    if (a === 'far' || a === 'near') { g.tools.nudge(a === 'far' ? 1 : -1); return; } if (a === 'doors') { this.key('KeyO'); this.key('KeyO', false); this.key('KeyP'); this.key('KeyP', false); return; }
    if (a === 'turn') { if (g.carry.held) g.carry.turnKey = true; else if (g.tools.held) { if (g.isMobile) { if (!g.tools.turnMode) g.tools.toggleTurn(); } else i.rotate = true; } return; }
    if (a === 'centre') { this.joy.centre(); g.ui.toast('Motion centred'); return; } if (KEYS[a]) this.key(KEYS[a]); void again;
  }
  up(a) {
    const g = this.g, h = this.h, i = h.input, ctx = this.ctx; if (ctx === 'menu') { if (a === 'select') this.release(); return; } if (ctx === 'photo') { if (PHOTO[a]) this.key(PHOTO[a], false); return; } if (this.vr ? this.vr.act(a, false) : ctx === 'foot' && g.hands.act(a, false)) return;
    if (a === 'fire') { i.fire = false; h.touch.fire = false; h.touch.hold.delete('fire'); g.carry.endThrow(); } else if (a === 'aim') { i.ads = false; h.touch.adsToggle = false; h.touch.hold.delete('ads'); } else if (a === 'turn') { g.carry.turnKey = false; if (!g.isMobile) i.rotate = false; else if (g.tools.turnMode) g.tools.toggleTurn(); } else if (KEYS[a]) this.key(KEYS[a], false);
  }

  /* ------------------------------------------- moving the controller itself ------------------------------------------- */
  motion(dt) {
    const J = this.joy; if (!J.live || this.S.motion === 'off') return; const G = J.turn(dt); if (!G) return; const how = this.S.motion; const aim = how === 'always' || (how === 'hands' && !this.g.hands.bare && !this.g.hands.any) || this.act.has('gyro') || (how === 'aim' && this.act.has('aim'));
    if (this.ctx === 'photo' ? how === 'always' : aim) { const k = this.S.gyro / 0.0022; const s = Math.max(0.2, this.g.settings.sens); if (this.ctx === 'photo') this.g.photo.look(-G.yaw * k / s, -G.pitch * k / s, 0.0022); else this.h.turnView(-G.yaw * k / s, -G.pitch * k / s); }
    // a real swing of the right half swings the hand tool that way
    const d = this.g.weapons.def; if (this.ctx === 'foot' && d && d.melee && !this.g.carry.busy) { const w = Math.hypot(G.wy, G.wx); if (w > 7.5 && !(this.swingT > this.T)) { this.swingT = this.T + 0.45; const side = Math.abs(G.wy) > Math.abs(G.wx); this.h.input.swipe = { x: side ? -Math.sign(G.wy) : 0, y: side ? 0 : -Math.sign(G.wx), k: clamp((w - 5) / 11, 0.2, 1.25), t: 0 }; } }
  }

  /* ------------------------------------------- shaking ------------------------------------------- */
  /** Felt in one hand only, where there are two. */
  touch(side, k, ms) { if (this.vr) this.vr.pulse(side, k, ms); else this.buzz(0, k, ms); }
  buzz(strong, weak, ms) {
    if (!this.S.rumble || !this.on) return; const d = this.last; if (!d) return; if (d.pulse) { d.pulse(Math.max(strong, weak), ms); return; } const v = d.gp && gamepads()[d.gp.index], A = v && v.vibrationActuator; if (!A || !A.playEffect) return;
    const now = performance.now(), k = Math.max(strong, weak); if (now < this.buzzT && k <= this.buzzK) return; this.buzzT = now + ms * 0.7; this.buzzK = k; A.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }).catch(() => {});
  }
  /** Shots, blows, blasts and wounds can be felt. */
  feel() {
    const g = this.g, W = g.weapons, me = this, wrap = (o, n, f) => { const q = o[n]; o[n] = function (...a) { const r = q.apply(this, a); f.apply(this, a); return r; }; };
    { const q = W.fire; W.fire = function () { const a = this.ammo[this.cur], n = a && a.mag; const r = q.apply(this); if (a && a.mag < n) { const d = this.def, k = clamp((d.pellets > 1 ? 1 : 0) * 0.5 + (d.recoil || 0.02) * 8, 0.25, 1); me.buzz(k, 0.6 * k, d.pellets > 1 ? 160 : 75); } return r; }; }
    wrap(W, 'blow', (b, o) => { if (b && o) me.buzz(clamp(o.k * 0.9, 0.2, 1), 0.4, 110); }); wrap(g, 'shake', (k) => me.buzz(clamp(k * 0.5, 0, 1), clamp(k * 0.4, 0, 1), 120 + 180 * Math.min(1, k))); wrap(g.player, 'hurt', (n) => { if (n > 0) me.buzz(0.7, 0.9, 170); });
  }

  /* ------------------------------------------- in use or not ------------------------------------------- */
  wake(d) { this.last = d; this.kind = d.kind; if (this.on) return; this.on = true; document.body.classList.add('ctl-on'); this.h.freeLook(); if (this.onChange) this.onChange(); }
  idle() { if (!this.on || this.vr) return; this.on = false; this.h.freeLook(false); document.body.classList.remove('ctl-on'); this.hide(); this.fly.on = false; }

  /* ------------------------------------------- a cursor for the menus ------------------------------------------- */
  cursor() {
    const s = document.createElement('style'); s.textContent = `#ctl-cur { position: fixed; left: 0; top: 0; z-index: 2147483000; width: 30px; height: 30px; margin: -15px 0 0 -15px; border: 3px solid #fff; border-radius: 50%; box-shadow: 0 0 0 2px #000, inset 0 0 0 2px #000; pointer-events: none; display: none; will-change: transform; } #ctl-cur::after { content: ""; position: absolute; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1.5px #000; } #ctl-cur.on { display: block; } #ctl-cur.over { border-color: #FF0018; } #ctl-cur.down { width: 24px; height: 24px; margin: -12px 0 0 -12px; } .ctl-at { outline: 3px solid #fff !important; outline-offset: 2px; }`; document.head.append(s);
    const e = this.dot = document.createElement('div'); e.id = 'ctl-cur'; e.setAttribute('aria-hidden', 'true'); document.body.append(e);
    // fingers and mice can be captured by an element; so can this cursor
    const P = Element.prototype, set = P.setPointerCapture, rel = P.releasePointerCapture, has = P.hasPointerCapture, me = this; if (!set) return; P.setPointerCapture = function (id) { if (id === ID) { me.cur.cap = this; return undefined; } return set.call(this, id); }; P.releasePointerCapture = function (id) { if (id === ID) { me.cur.cap = null; return undefined; } return rel.call(this, id); }; P.hasPointerCapture = function (id) { return id === ID ? me.cur.cap === this : has.call(this, id); };
  }
  hide() { if (!this.cur.show) return; this.cur.show = false; this.dot.classList.remove('on'); this.mark(null); }
  mark(e) { if (this.at === e) return; if (this.at) this.at.classList.remove('ctl-at'); this.at = e; if (e) e.classList.add('ctl-at'); this.dot.classList.toggle('over', !!e); }
  /** What at this point can be pressed, if anything. */
  under(x = this.cur.x, y = this.cur.y) { const e = document.elementFromPoint(x, y); return e ? { e, b: e.closest('button, a[href], input, select, textarea, label, [role=button], [role=tab], [role=option], [data-id], [data-go], .cell, .tile, summary') } : { e: null, b: null }; }
  point(dt, x, y, sx, sy) {
    const c = this.cur; if (!this.on) return; if (!c.show) { c.show = true; this.dot.classList.add('on'); c.x = clamp(c.x, 8, innerWidth - 8); c.y = clamp(c.y, 8, innerHeight - 8); this.home = this.T + 0.12; } if (this.home && this.T > this.home) { this.home = 0; if (!this.under().b) this.nearest(); }
    const u = this.under(), slow = u.b && !c.down ? 0.55 : 1, v = Math.max(innerHeight, 420) * 1.5 * slow; const mx = x * v * dt, my = y * v * dt; if (mx || my) { c.x = clamp(c.x + mx, 1, innerWidth - 2); c.y = clamp(c.y + my, 1, innerHeight - 2); if (c.down) this.drag(); else if (u.e) this.fire('pointermove', c.cap || u.e); }
    this.dot.style.transform = `translate(${c.x}px, ${c.y}px)`; this.dot.classList.toggle('down', !!c.down); this.mark(u.b && u.b.isConnected ? u.b : null);
    if (sx || sy) { const q = this.scroller(u.e, sy ? 'y' : 'x'); if (q) { q.scrollTop += sy * 900 * dt; q.scrollLeft += sx * 900 * dt; } else if (u.e && Math.abs(sy) > 0.4 && this.T > (this.whT || 0)) { this.whT = this.T + 0.12; u.e.dispatchEvent(new WheelEvent('wheel', { deltaY: Math.sign(sy) * 100, clientX: c.x, clientY: c.y, bubbles: true, cancelable: true })); } }
    for (const d of this.dev.values()) for (const [n, ax, ay] of [['Up', 0, -1], ['Down', 0, 1], ['Left', -1, 0], ['Right', 1, 0]]) { const k = d.id + n, on = (d.v[n] || 0) > 0.5; if (!on) { this.rep[k] = 0; continue; } if (!this.rep[k] || this.T > this.rep[k]) { this.rep[k] = this.T + (this.rep[k] ? 0.12 : 0.38); this.jump(ax, ay); } }
  }
  scroller(e, w) { for (; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (w === 'y' ? /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2 : /auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 2) return e; } return null; }
  /** Everything that can be pressed and can really be seen right now. */
  spots() {
    const out = []; for (const e of document.querySelectorAll('button, a[href], input, select, textarea, [role=button], [role=tab], .cell, .tile, summary')) { if (e.disabled || e.type === 'hidden' || e.type === 'file') continue; const r = e.getBoundingClientRect(); if (r.width < 6 || r.height < 6 || r.right < 2 || r.bottom < 2 || r.left > innerWidth - 2 || r.top > innerHeight - 2) continue; const x = clamp(r.left + r.width / 2, 2, innerWidth - 3), y = clamp(r.top + r.height / 2, 2, innerHeight - 3), t = document.elementFromPoint(x, y); if (!t || !(t === e || e.contains(t) || (t.closest('label') && t.closest('label').contains(e)))) continue; out.push({ e, x, y, r }); } return out;
  }
  nearest() { const c = this.cur; let b = null, bd = 1e9; for (const s of this.spots()) { const d = Math.hypot(s.x - c.x, s.y - c.y); if (d < bd) { bd = d; b = s; } } if (b) { c.x = b.x; c.y = b.y; } }
  jump(ax, ay) {
    const c = this.cur, u = this.under(); if (u.b && u.b.type === 'range' && ax) { this.slide(u.b, ax); return; } let b = null, bs = 1e9; for (const s of this.spots()) { const dx = s.x - c.x, dy = s.y - c.y, f = dx * ax + dy * ay, p = Math.abs(dx * ay) + Math.abs(dy * ax); if (f < 6 || (u.b && (s.e === u.b || u.b.contains(s.e)))) continue; const k = f + p * 2.2; if (k < bs) { bs = k; b = s; } }
    const q = this.scroller(u.e, ay ? 'y' : 'x'); if (q && ay && (!b || !q.contains(b.e))) { const t = q.scrollTop; q.scrollTop += ay * 130; if (Math.abs(q.scrollTop - t) > 2) return; } if (b) { c.x = b.x; c.y = b.y; this.g.audio.ui && this.g.audio.ui(); }
  }
  slide(el, dir) { const st = +el.step || (el.max - el.min) / 20, n = Math.max(st, (el.max - el.min) / 24); el.value = +el.value + dir * Math.ceil(n / st - 1e-9) * st; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
  fire(type, el, more = {}) { const c = this.cur, o = { bubbles: true, cancelable: true, composed: true, clientX: c.x, clientY: c.y, view: window, button: type === 'pointermove' ? -1 : 0, buttons: c.down ? 1 : 0, ...more }; return el.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, { pointerId: ID, pointerType: 'mouse', isPrimary: true, ...o }) : new MouseEvent(type, o)); }
  press() {
    const c = this.cur, u = this.under(); if (!u.e) return; c.down = u.e; this.g.audio.init(); const b = u.b; if (b && b.type === 'range') { c.range = b; this.drag(); return; } if (b && b.tagName === 'SELECT') return; this.fire('pointerdown', u.e); this.fire('mousedown', u.e);
  }
  drag() { const c = this.cur; if (c.range) { const e = c.range, r = e.getBoundingClientRect(), k = clamp((c.x - r.left - 8) / Math.max(1, r.width - 16), 0, 1), st = +e.step || 0.01, v = +e.min + Math.round(k * (e.max - e.min) / st) * st; if (+e.value !== v) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } return; } this.fire('pointermove', c.cap || this.under().e || document.body); }
  release() {
    const c = this.cur, d = c.down; if (!d) return; c.down = null; if (c.range) { c.range.dispatchEvent(new Event('change', { bubbles: true })); c.range = null; return; } const u = this.under(), b = u.b, to = c.cap || u.e || document.body;
    if (b && b.tagName === 'SELECT') { if (this.pickList) this.pickList(b); else { b.selectedIndex = (b.selectedIndex + 1) % b.options.length; b.dispatchEvent(new Event('change', { bubbles: true })); } return; }
    this.fire('pointerup', to); this.fire('mouseup', to); c.cap = null; if (u.e && (u.e === d || d.contains(u.e) || u.e.contains(d) || (b && b.contains(d)))) { this.fire('click', u.e, { detail: 1 }); if (b && /^(INPUT|TEXTAREA)$/.test(b.tagName) && !/checkbox|radio|range|button|file/.test(b.type)) b.focus(); }
  }
  menu(a) {
    if (a === 'spawn') { if (!this.panelOpen && this.h.getMode() === 'menu') this.key('KeyQ'); return; } if (a === 'select') { this.press(); return; } if (a === 'back' || a === 'close') { if (this.panelBack) { this.panelBack(); return; } const m = this.h.getMode(); if (m === 'paused' || m === 'start') this.h.setMode('play'); else if (m === 'menu' || a === 'back') { const t = document.activeElement; if (t && t !== document.body && t.blur) t.blur(); this.key('Escape'); } return; }
    if (a === 'tabP' || a === 'tabN') { const L = [...document.querySelectorAll('#spawnmenu.show .ltab, #spawnmenu .wtab:not([data-rtab]), #ctlbox:not([hidden]) [data-kind]')].filter((e) => e.offsetParent); if (!L.length) return; const i = L.findIndex((e) => e.classList.contains('active') || e.getAttribute('aria-pressed') === 'true'); L[(i + (a === 'tabN' ? 1 : -1) + L.length) % L.length].click(); }
  }

  /* ------------------------------------------- "press a button" ------------------------------------------- */
  /** The next button pressed on a device of this kind goes to f; two at once make a combination. f(null) when nothing came. */
  listen(kind, f) { this.waiting = { kind, f, t: this.T, held: [] }; for (const d of this.dev.values()) for (const n in d.v) if (d.v[n] > 0.4) d.eaten.add(n); }
  hear() {
    const w = this.waiting; if (this.T - w.t > 8) { this.waiting = null; w.f(null); return; }
    for (const d of this.dev.values()) { if (d.kind !== w.kind) { for (const n in d.v) d.old[n] = d.v[n]; continue; } for (const n in d.v) { const x = d.v[n]; if (x < 0.3) d.eaten.delete(n); if (d.eaten.has(n)) continue; const i = w.held.indexOf(n); if (x > 0.6 && i < 0) w.held.push(n); if (x < 0.3 && i >= 0) { const [a, b] = w.held, mod = b && MODS[w.kind].includes(a); this.waiting = null; for (const k in d.v) { d.old[k] = d.v[k]; if (d.v[k] > 0.3) d.eaten.add(k); } w.f(mod ? `${a}+${b}` : a); return; } } }
  }
}
const ID = 7717;
