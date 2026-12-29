// ctlpanel.js - the screen for controllers, Joy-Cons, VR and hand gestures: what is connected, how it feels, and which input does what.
import { ACTIONS, LABELS, MODS, KINDS, GESTURES } from './controllers.js';
const $ = (i) => document.getElementById(i);

const CSS = `
#ctlbox { position: fixed; inset: 0; z-index: 90; display: flex; flex-direction: column; background: rgba(0,0,0,.93); color: #fff; font: 500 15px/1.45 var(--font); } #ctlbox[hidden], #ctlbox [hidden] { display: none !important; }
#ctlbox header { flex: none; display: flex; align-items: center; gap: 14px; padding: max(12px, env(safe-area-inset-top)) max(22px, env(safe-area-inset-right)) 8px max(22px, env(safe-area-inset-left)); } #ctlbox h2 { flex: 1; margin: 0; font-size: 25px; font-weight: 900; letter-spacing: -.02em; }
.cb-b { padding: 9px 18px; border: 1.5px solid #fff; border-radius: 12px; background: #000; color: #fff; font: 700 14.5px var(--font); } .cb-b:hover, .cb-b:focus-visible, .cb-b.on, .cb-b[aria-pressed=true] { background: #fff; color: #000; outline: none; } .cb-b.red { background: #FF0018; border-color: #FF0018; } .cb-b.red:hover, .cb-b.red:focus-visible { background: #fff; color: #000; border-color: #fff; } .cb-b:disabled { opacity: .45; }
#cb-kinds, .cb-ctx { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; } #cb-kinds { flex: none; padding: 4px max(22px, env(safe-area-inset-right)) 10px max(22px, env(safe-area-inset-left)); } #cb-kinds .cb-b, .cb-ctx .cb-b { flex: none; white-space: nowrap; }
#cb-main { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 4px max(22px, env(safe-area-inset-right)) max(26px, env(safe-area-inset-bottom)) max(22px, env(safe-area-inset-left)); display: grid; grid-template-columns: minmax(260px, 380px) minmax(0, 1fr); gap: 14px 40px; align-content: start; align-items: start; }
#cb-main h3 { margin: 0 0 8px; font-size: 16px; font-weight: 800; } #cb-main p { margin: 0 0 12px; max-width: 60ch; } #cb-main .say { font-weight: 700; } #cb-main .btns { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 16px; }
.cb-set { display: grid; gap: 4px; margin: 0 0 12px; } .cb-set > span { display: flex; justify-content: space-between; } .cb-set input[type=range] { width: 100%; height: 26px; margin: 0; accent-color: #fff; } .cb-chk { display: flex; align-items: center; gap: 12px; padding: 7px 0; cursor: pointer; } .cb-chk input { width: 20px; height: 20px; margin: 0; accent-color: #FF0018; flex: none; }
#ctlbox select { height: 38px; min-width: 0; padding: 0 10px; border: 1.5px solid rgba(255,255,255,.55); border-radius: 10px; background: #000; color: #fff; font: 600 14px var(--font); } #ctlbox select:focus-visible, #ctlbox select:hover { border-color: #fff; outline: none; }
.cb-rows { display: grid; margin-top: 10px; } .cb-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 210px) auto; align-items: center; gap: 10px; padding: 5px 0; border-top: 1px solid rgba(255,255,255,.18); } .cb-row select { width: 100%; } .cb-row .cb-b { width: 82px; padding: 8px 0; text-align: center; } .cb-row.wait .cb-b { background: #FF0018; border-color: #FF0018; color: #fff; } .cb-row.lit { background: rgba(255,255,255,.2); } .cb-row.free select { color: rgba(255,255,255,.55); }
#cb-note { min-height: 22px; margin: 8px 0 0; font-weight: 700; } #cb-list { position: fixed; inset: 0; z-index: 95; display: grid; place-items: center; background: rgba(0,0,0,.7); } #cb-list > div { display: grid; gap: 4px; width: min(360px, 86vw); max-height: 84vh; overflow: auto; padding: 12px; border: 1.5px solid #fff; border-radius: 18px; background: #000; } #cb-list button { padding: 9px 14px; border: 0; border-radius: 9px; background: #1c1c1c; color: #fff; font: 600 14.5px var(--font); text-align: left; } #cb-list button:hover, #cb-list button.sel { background: #fff; color: #000; }
.cb-gest { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 10px; margin: 0 0 14px; } .cb-gest figure { margin: 0; text-align: center; font-size: 13px; line-height: 1.25; } .cb-gest svg { display: block; width: 100%; height: 74px; margin: 0 0 4px; }
@media (max-width: 760px) { #cb-main { grid-template-columns: minmax(0, 1fr); } .cb-row { grid-template-columns: minmax(0, 1fr) minmax(0, 150px) auto; } .cb-row .cb-b { width: 64px; } } @media (max-height: 520px) { #ctlbox header { padding-top: 8px; padding-bottom: 5px; } #ctlbox h2 { font-size: 20px; } .cb-b { padding: 7px 14px; font-size: 13.5px; } #cb-main { gap: 10px 26px; font-size: 14px; } }
`;
const TEXT = {
  pad: ['Xbox, PlayStation, Switch Pro and most other controllers work over cable or Bluetooth. Connect one and press any button on it.', 'In menus the left stick moves the round cursor, the direction buttons jump from button to button, and the right stick scrolls.'],
  joy: ['Pair the Joy-Cons with your phone or computer over Bluetooth. Their buttons and sticks work right away, as a pair or as one half.', 'For the motion sensors use Chrome or Edge on a computer and connect each half here once. Joy-Cons can feel how they are turned and swung, but not where they are in the room, so the game hangs each one on an arm.'],
  vr: ['Open the game in the browser of the Meta Quest and press Enter VR. Both controllers and bare hands work. Squeeze the grip to take hold of things and of people.', 'With a phone in a viewer the picture is split for both eyes and the phone follows your head. Use a controller, Joy-Cons or the camera for your hands.'],
  hands: ['The camera watches your hands and the game does what they show. The picture is worked out on your own device and never leaves it.', 'Hold your hands in front of you, where the camera sees them well. Pinch with the left hand and move it to walk. Move the right hand to the edge of the picture to turn.', 'With empty hands, hold your hand over a thing or a person and make a fist to take hold of it. Open the hand to let go, or flick it to throw. Thumb up takes out a weapon, then the right hand aims it.', 'With the phone in a viewer the back camera is used, so the viewer must leave it free.'],
};

export class ControlPanel {
  /** o: { vr, cam } the parts that can start VR and the camera; either may be missing in this browser. */
  constructor(game, o = {}) {
    this.g = game; this.c = game.ctl; this.o = o; this.kind = 'pad'; this.ctx = 'foot'; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); const e = this.el = document.createElement('div'); e.id = 'ctlbox'; e.hidden = true; e.setAttribute('role', 'dialog'); e.setAttribute('aria-label', 'VR and controllers');
    e.innerHTML = `<header><h2>VR and controllers</h2><button class="cb-b" id="cb-back" type="button">Back</button></header><div id="cb-kinds">${Object.entries(KINDS).map(([k, n]) => `<button class="cb-b" type="button" data-kind="${k}">${k === 'vr' ? 'VR' : n}</button>`).join('')}</div><div id="cb-main"><section id="cb-left"></section><section id="cb-map"><h3>What each button does</h3><div class="cb-ctx" id="cb-ctx"></div><p id="cb-note" role="status"></p><div class="cb-rows" id="cb-rows"></div></section></div>`; document.body.append(e);
    $('cb-back').addEventListener('click', () => { this.g.audio.ui(); this.close(); }); $('cb-kinds').addEventListener('click', (v) => { const b = v.target.closest('[data-kind]'); if (b) { this.g.audio.ui(); this.show(b.dataset.kind); } }); $('cb-ctx').addEventListener('click', (v) => { const b = v.target.closest('[data-ctx]'); if (b) { this.g.audio.ui(); this.ctx = b.dataset.ctx; this.rows(); } });
    $('cb-rows').addEventListener('change', (v) => { const t = v.target; if (t.dataset.a) this.put(t.dataset.a, t.value); }); $('cb-rows').addEventListener('click', (v) => { const b = v.target.closest('[data-press]'); if (b) this.press(b.dataset.press); });
    $('cb-left').addEventListener('input', (v) => this.setting(v.target)); $('cb-left').addEventListener('change', (v) => this.setting(v.target)); $('cb-left').addEventListener('click', (v) => { const b = v.target.closest('[data-do]'); if (b) this.act(b.dataset.do, b); });
    for (const t of ['keydown', 'keyup']) window.addEventListener(t, (v) => { if (this.el.hidden) return; if (t === 'keydown' && v.code === 'Escape') { v.preventDefault(); v.stopImmediatePropagation(); this.back(); } else if (!/^(Tab|Enter|Space|Arrow|Home|End|Page)/.test(v.code)) v.stopImmediatePropagation(); }, true);
    this.c.onChange = () => { if (!this.el.hidden) this.left(); }; this.c.pickList = (sel) => this.list(sel); document.addEventListener('click', (v) => { if (v.target.closest && v.target.closest('[data-ctlbox]')) { this.g.audio.init(); this.g.audio.ui(); this.open(); } });
  }
  get isOpen() { return !this.el.hidden; }
  open(kind) { const k = kind || (this.c.on ? this.c.kind : this.kind); this.el.hidden = false; this.c.panelOpen = true; this.c.panelBack = () => this.back(); this.show(k); clearInterval(this.iv); this.iv = setInterval(() => this.lights(), 80); if (this.o.vr && this.o.vr.check) this.o.vr.check().then(() => { if (this.isOpen && this.kind === 'vr') this.left(); }); }
  back() { const l = $('cb-list'); if (l) { l.remove(); return; } if (this.c.waiting) { const w = this.c.waiting; this.c.waiting = null; w.f(null); return; } this.close(); }
  close() { this.el.hidden = true; this.c.panelOpen = false; this.c.panelBack = null; this.c.waiting = null; clearInterval(this.iv); const l = $('cb-list'); if (l) l.remove(); }
  show(kind) { this.kind = kind; for (const b of $('cb-kinds').children) b.setAttribute('aria-pressed', b.dataset.kind === kind); if (!ACTIONS[this.ctx] || (kind === 'vr' && (this.ctx === 'photo' || this.ctx === 'menu'))) this.ctx = 'foot'; this.left(); this.rows(); $('cb-main').scrollTop = 0; }

  /* ------------------------------ the left side: state and feeling ------------------------------ */
  range(id, name, min, max, step, val, say) { return `<label class="cb-set"><span>${name}<b data-v="${id}">${say(val)}</b></span><input type="range" data-s="${id}" min="${min}" max="${max}" step="${step}" value="${val}" aria-label="${name}"></label>`; }
  check(id, name, on) { return `<label class="cb-chk"><input type="checkbox" data-s="${id}"${on ? ' checked' : ''}>${name}</label>`; }
  pick(id, name, opts, val) { return `<label class="cb-set"><span>${name}</span><select data-s="${id}" aria-label="${name}">${opts.map(([v, t]) => `<option value="${v}"${v === String(val) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`; }
  left() {
    const c = this.c, S = c.S, k = this.kind, d = c.device(k), vr = this.o.vr, cam = this.o.cam, el = $('cb-left'); let h = ''; const times = (v) => `${(+v).toFixed(1)}x`, per = (v) => `${Math.round(v * 100)}%`;
    if (k === 'pad' || k === 'joy') h += `<p class="say" data-say></p>`;
    if (k === 'joy') h += `<div class="btns"><button class="cb-b red" type="button" data-do="joy"${c.joy.can ? '' : ' hidden'}>Connect a Joy-Con with motion</button></div>`;
    if (k === 'vr') h += `<p class="say">${vr ? vr.state() : 'VR is not available here.'}</p><div class="btns">${vr && vr.quest ? '<button class="cb-b red" type="button" data-do="vr">Enter VR</button>' : ''}${vr && vr.canPhone ? '<button class="cb-b" type="button" data-do="phone">Phone in a viewer</button>' : ''}</div>`;
    if (k === 'hands') h += `<p class="say">${cam ? cam.state() : 'The camera cannot be used here.'}</p><div class="btns">${cam && cam.can ? `<button class="cb-b red" type="button" data-do="cam">${cam.on ? 'Stop the camera' : 'Start the camera'}</button>` : ''}</div>`;
    h += TEXT[k].map((t) => `<p>${t}</p>`).join('');
    if (k === 'pad' || k === 'joy') h += this.range('look', 'Look speed', 0.3, 3, 0.1, S.look, times) + this.range('dead', 'Dead zone of the sticks', 0.04, 0.4, 0.02, S.dead, per) + this.check('swap', 'Swap the two sticks', S.swap) + this.check('invert', 'Look up by pulling down', S.invert) + this.check('rumble', 'Vibration', S.rumble);
    if (k === 'joy') h += this.pick('motion', 'Motion sensors', [['aim', 'Aim while the aim button is held'], ['always', 'Always aim'], ['hands', 'Two hands in the game'], ['off', 'Off']], S.motion) + this.range('gyro', 'Motion speed', 0.3, 4, 0.1, S.gyro, times);
    if (k === 'vr') h += this.pick('turn', 'Turning with the stick', [['snap', 'In steps of 30 degrees'], ['snap45', 'In steps of 45 degrees'], ['smooth', 'Smooth']], S.turn) + this.check('comfort', 'Dark edges while moving, against dizziness', S.comfort !== false) + this.check('seated', 'I play sitting down', !!S.seated) + this.check('twohand', 'Steady long guns with the second hand', S.twohand !== false) + this.check('rumble', 'Vibration', S.rumble);
    if (k === 'hands') h += this.range('handLook', 'Turning speed', 0.3, 2.5, 0.1, S.handLook ?? 1, times) + this.check('handView', 'Show the camera picture in the corner', S.handView !== false) + `<h3>The gestures</h3><div class="cb-gest">${Object.entries(GESTURES).map(([g, t]) => `<figure>${drawHand(g)}${t[0].toUpperCase()}${t.slice(1)}</figure>`).join('')}</div>`;
    h += `<div class="btns"><button class="cb-b" type="button" data-do="reset">Put everything back to standard</button></div>`; el.innerHTML = h; const say = el.querySelector('[data-say]'); if (say) say.textContent = d ? `${d.name.replace(/\s*\(.*(vendor|standard).*\)/i, '')} is connected.` : k === 'joy' ? 'No Joy-Con connected yet.' : 'No controller connected yet.';
  }
  setting(t) {
    const id = t.dataset.s; if (!id) return; const c = this.c; c.S[id] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value; const v = this.el.querySelector(`[data-v="${id}"]`); if (v) v.textContent = id === 'dead' ? `${Math.round(t.value * 100)}%` : `${(+t.value).toFixed(1)}x`; c.save(); if (this.o.changed) this.o.changed(id);
  }
  async act(a, b) {
    this.g.audio.init(); if (a === 'reset') { if (b.dataset.sure) { this.c.reset(this.kind); delete b.dataset.sure; this.left(); this.rows(); this.note('Everything is back to standard'); } else { b.dataset.sure = 1; b.textContent = 'Press again to put it all back'; setTimeout(() => { if (b.isConnected && b.dataset.sure) { delete b.dataset.sure; b.textContent = 'Put everything back to standard'; } }, 3000); } return; }
    if (a === 'joy') { try { const n = await this.c.joy.ask(); this.note(n ? 'Connected. Lay it flat for a second so it can settle' : 'Nothing was chosen'); } catch (e) { this.note('The browser did not let the game use it'); console.warn('Joy-Con', e && e.message); } this.left(); this.rows(); return; }
    if (a === 'vr' || a === 'phone') { const r = await (a === 'vr' ? this.o.vr.enter() : this.o.vr.enterPhone()); if (r === true) this.close(); else if (r) this.note(r); return; }
    if (a === 'cam') { b.disabled = true; const r = this.o.cam.on ? (this.o.cam.stop(), '') : await this.o.cam.start((t) => { b.textContent = t; }); if (typeof r === 'string' && r) this.note(r); this.left(); }
  }

  /* ------------------------------ the right side: the table ------------------------------ */
  use(q) { const cam = this.o.cam, k = this.kind; return !(q === 'hand' && !(k === 'vr' || k === 'hands' || k === 'joy')) && !(q === 'gest' && k !== 'hands') && !(q === 'flat' && k === 'vr') && !(q === 'gyro' && k !== 'joy') && (cam || true); }
  options(cur) {
    const k = this.kind, d = this.c.device(k), L = LABELS[k === 'pad' ? (d && d.style) || 'xbox' : k], out = ['<option value="">Nothing</option>'], one = (v, t) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`, plain = Object.keys(L); out.push(plain.map((n) => one(n, L[n])).join(''));
    for (const m of MODS[k]) out.push(`<optgroup label="Hold ${L[m]} and press">${plain.filter((n) => n !== m && !/^[LR][<>v^]$/.test(n)).concat(k === 'vr' ? ['R^', 'Rv'] : []).map((n) => one(`${m}+${n}`, `${L[m]} + ${L[n]}`)).join('')}</optgroup>`); return out.join('');
  }
  rows() {
    const k = this.kind, tabs = Object.entries(ACTIONS).filter(([c]) => !(k === 'vr' && (c === 'photo' || c === 'menu'))); $('cb-ctx').innerHTML = tabs.map(([c, a]) => `<button class="cb-b" type="button" data-ctx="${c}" aria-pressed="${c === this.ctx}">${a.name}</button>`).join(''); $('cb-map').querySelector('h3').textContent = k === 'hands' ? 'What each gesture does' : 'What each button does';
    const can = (k === 'pad' || k === 'joy') || (k === 'hands' && this.o.cam && this.o.cam.on); $('cb-rows').innerHTML = ACTIONS[this.ctx].list.filter((a) => this.use(a[2])).map(([a, n]) => { const i = this.c.get(k, this.ctx, a); return `<div class="cb-row${i ? '' : ' free'}" data-row="${a}"><span>${n}</span><select data-a="${a}" aria-label="${n}">${this.options(i)}</select>${can ? `<button class="cb-b" type="button" data-press="${a}">Press</button>` : ''}</div>`; }).join(''); this.note('');
  }
  name(a) { const r = ACTIONS[this.ctx].list.find((q) => q[0] === a); return r ? r[1] : a; }
  put(a, i) { const lost = this.c.bind(this.kind, this.ctx, a, i); const t = $('cb-main').scrollTop; this.rows(); $('cb-main').scrollTop = t; this.note(lost ? `"${this.name(lost)}" has no button now` : i ? 'Saved' : 'Nothing does this any more'); }
  press(a) {
    const r = $('cb-rows').querySelector(`[data-row="${a}"]`), b = r && r.querySelector('[data-press]'); if (!r) return; if (!this.c.device(this.kind)) { this.note(this.kind === 'hands' ? 'Start the camera first' : 'Connect it and press any button first'); return; } if (this.c.waiting) { const w = this.c.waiting; this.c.waiting = null; w.f(null); }
    r.classList.add('wait'); b.textContent = 'Now'; this.note(this.kind === 'hands' ? `Show the gesture for "${this.name(a)}"` : `Press the button for "${this.name(a)}"`); this.c.listen(this.kind, (i) => { if (!r.isConnected) return; r.classList.remove('wait'); b.textContent = 'Press'; if (i) this.put(a, i); else this.note('Nothing changed'); });
  }
  note(t) { $('cb-note').textContent = t; }
  /** A row lights up while its button is held, so it is easy to see which one is which. */
  lights() { const d = this.c.device(this.kind); if (!d || this.c.waiting) return; const m = this.c.table(this.kind, this.ctx).m; for (const r of $('cb-rows').children) { const i = m[r.dataset.row], on = !!i && i.split('+').every((n) => (d.v[n] || 0) > 0.45); if (on !== r.classList.contains('lit')) r.classList.toggle('lit', on); } }
  /** A drop-down list the round cursor can use. */
  list(sel) {
    const o = $('cb-list'); if (o) o.remove(); const e = document.createElement('div'); e.id = 'cb-list'; const box = document.createElement('div'); e.append(box); for (const q of sel.options) { const b = document.createElement('button'); b.type = 'button'; b.textContent = q.textContent; b.classList.toggle('sel', q.selected); b.addEventListener('click', () => { e.remove(); sel.value = q.value; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); }); box.append(b); }
    e.addEventListener('click', (v) => { if (v.target === e) e.remove(); }); document.body.append(e); const s = box.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'center' });
  }
}

/** A small drawing of each gesture: which fingers are out. */
export function drawHand(g) {
  const F = { pinch: [2, 2, 1, 1, 1], fist: [0, 0, 0, 0, 0], point: [0, 1, 0, 0, 0], gun: [1, 1, 0, 0, 0], two: [0, 1, 1, 0, 0], three: [0, 1, 1, 1, 0], rock: [0, 1, 0, 0, 1], call: [1, 0, 0, 0, 1], up: [3, 0, 0, 0, 0], down: [4, 0, 0, 0, 0], palm: [1, 1, 1, 1, 1] }[g], L = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#fff" stroke-width="8" stroke-linecap="square"/>`; let s = '<rect x="30" y="40" width="40" height="30" fill="#fff"/>';
  for (let i = 1; i < 5; i++) { const x = 34 + (i - 1) * 10.6; if (F[i] === 1) s += L(x, 40, x, [0, 13, 9, 12, 19][i]); else if (F[i] === 2) s += L(x, 40, x - 9, 27); else s += L(x, 40, x, 36); }
  s += F[0] === 1 ? L(30, 58, 15, 44) : F[0] === 2 ? L(30, 54, 24, 32) : F[0] === 3 ? L(33, 40, 33, 14) : F[0] === 4 ? L(33, 70, 33, 88) : L(31, 54, 42, 54).replace('#fff', '#000'); return `<svg viewBox="0 ${g === 'down' ? 16 : 4} 100 74" aria-hidden="true">${s}</svg>`;
}
