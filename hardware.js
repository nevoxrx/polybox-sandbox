// hardware.js - the older machines: PlayStation 2 (both shapes), iBook G4, iMac G5 and its remote, the
// 2002 Dimension tower and its flat monitor, all with drives that take real disc props.
import * as THREE from 'three';
import { Lid } from './hinge.js';
import { Device, ScreenDevice, Monitor, KINDS, Runner, consolePicture } from './devices.js';
import { Drive, Drifter, movie, visual, hear, discKind } from './discs.js';
import { assetDef, makeAssetGroup } from './assets.js';
import { rand } from './map.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), _z = V(0, 0, 1), TAU = Math.PI * 2;
const F = (px, w = 'normal') => `${w} ${Math.round(px * 10) / 10}px "Lucida Grande", "Helvetica Neue", Arial, sans-serif`;
const T = (g, s, x, y, px, c = '#000', al = 'left', w = 'normal') => { g.font = F(px, w); g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, x, y); };
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const NAMES = { xbox: 'Skyline Runner', ps2: 'Neon Drifter', movie: 'The Last Train Home', music: 'Night Tapes', osx: 'Mac OS X Install Disc 1', drivers: 'Dimension Drivers', blank: 'Untitled CD' };

/* ------------------------------------------------------------------------------------------ */

class PS2 extends Device {
  constructor(s, p) {
    super(s, p); this.kind = 'ps2'; this.vital = ['mainboard', 'board', 'psu']; this.pl = this.led('power', '#ff3a22'); this.el = this.led('eject', '#3a7aff'); this.drive = new Drive(this, p.meta.disc); this.game = new Drifter(); this.disc = null; this.play = 0; this.pl.emissiveIntensity = 0.9;
  }
  label(l) { if (this.dead) return null; return this.drive.label(l) || (this.on ? (this.disc === 'ps2' && this.boot > 3.4 ? 'Steer' : 'Power off') : 'Power on'); }
  use(l) {
    if (!this.dead && l && this.drive.use(l)) return; if (!this.on) return this.toggle(true); const tv = this.screen();
    if (this.disc === 'ps2' && tv && tv.on && this.boot > 3.4) { this.game.press(); this.noise('bandpass', 1300, 1.4, 0.12, 0.12); return; } this.toggle(false);
  }
  onToggle(v) { this.boot = 0; this.pl.emissive.set(v ? '#3aff5a' : '#ff3a22'); this.pl.emissiveIntensity = this.dead ? 0 : 1.1; this.el.emissiveIntensity = v ? 0.9 : 0; this.snd = null; this.play = 0; if (v) { this.sound('sine', 110, 82, 0.16, 2.2); this.sound('triangle', 660, 990, 0.05, 1.6, 0.7); this.sound('triangle', 880, 1320, 0.04, 1.4, 1.3); consolePicture(this); } }
  onDisc(k) { this.disc = k; this.play = 0; this.boot = Math.min(this.boot || 0, 1.2); this.game.reset(); this.snd = null; }
  update(dt) {
    this.drive.tick(dt); this.boot = (this.boot || 0) + dt; this.sys.hum(this, this.on, 132, 0.020); if (!this.on) return; if (this.prop.meta.pieces.fan && !this.lost.has('fan') && this.prop.meta.fan) this.turn('fan', this.prop.meta.fan, _z, this.t * 25);
    if (this.boot > 3.4 && this.disc) { this.play += dt; if (this.disc === 'ps2') { const o = this.game.over; this.game.update(dt); if (!o && this.game.over) { this.noise('lowpass', 500, 0.8, 0.5, 0.4); } } else hear(this, this.disc, this.play, dt); }
  }
  paint(g, W, H) {
    const b = this.boot;
    if (b < 3.4) { g.fillStyle = '#02030a'; g.fillRect(0, 0, W, H); for (let i = 0; i < 46; i++) { const a = i * 2.4 + b * 0.25, r = (0.08 + (i * 0.137 % 0.42)) * H, k = 1 / (1.6 - Math.sin(a) * 0.5), x = W / 2 + Math.cos(a) * r * 1.7 * k, y = H * 0.6 + (i % 7 - 3) * H * 0.05 * k, s = H * 0.03 * k; g.fillStyle = `rgba(${70 + i % 5 * 20},${110 + i % 4 * 24},230,${0.25 * Math.min(1, b)})`; g.fillRect(x, y - s * (1 + i % 5), s, s * (1 + i % 5)); } T(g, 'PlayStation 2', W / 2, H * 0.36, H * 0.10, `rgba(214,226,255,${Math.max(0, Math.min(1, b - 1))})`, 'center'); return; }
    if (this.disc === 'ps2') return this.game.draw(g, W, H); if (this.disc === 'movie') return movie(g, W, H, this.play); if (this.disc === 'music') return visual(g, W, H, this.play);
    const q = g.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, W * 0.7); q.addColorStop(0, '#5a6478'); q.addColorStop(1, '#141822'); g.fillStyle = q; g.fillRect(0, 0, W, H); for (let i = 0; i < 9; i++) { const x = W * (0.12 + 0.095 * i), y = H * (0.30 + 0.05 * Math.sin(this.t * 0.8 + i)), s = H * 0.035; g.fillStyle = 'rgba(190,205,235,.35)'; g.fillRect(x, y, s, s); g.fillStyle = 'rgba(230,240,255,.4)'; g.fillRect(x, y, s, s * 0.3); }
    if (this.disc) { T(g, 'Please insert a PlayStation', W / 2, H * 0.52, H * 0.06, '#ff8a7a', 'center'); T(g, 'or PlayStation 2 format disc.', W / 2, H * 0.60, H * 0.06, '#ff8a7a', 'center'); } else { T(g, 'Browser', W / 2, H * 0.52, H * 0.07, '#7fd0ff', 'center'); T(g, 'System Configuration', W / 2, H * 0.62, H * 0.06, '#c4ccd8', 'center'); T(g, 'no disc', W / 2, H * 0.86, H * 0.045, '#8a94a6', 'center'); }
  }
  onKnock(E) { if (E > 90) this.hurt(E / 420); }
  dispose() { this.drive.dispose(); super.dispose(); }
}

/* ------------------------------------------------------------------------------------------ */
/* The Macs' desktop                                                                           */
/* ------------------------------------------------------------------------------------------ */

let WALL = {};
function aqua(W, H) {
  const k = W + 'x' + H; if (WALL[k]) return WALL[k]; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); let q = g.createLinearGradient(0, 0, W * 0.4, H); q.addColorStop(0, '#1d4f9c'); q.addColorStop(0.5, '#4b8fd6'); q.addColorStop(1, '#17407f'); g.fillStyle = q; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 16; i++) { const a = i / 16, y0 = H * (0.10 + a * 0.75), am = H * (0.30 - a * 0.22); q = g.createLinearGradient(0, 0, W, 0); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.3 + a * 0.4, `rgba(214,236,255,${0.16 - a * 0.06})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, y0); g.bezierCurveTo(W * 0.3, y0 - am, W * 0.6, y0 + am, W, y0 - am * 0.5); g.lineTo(W, y0 - am * 0.5 + H * 0.12); g.bezierCurveTo(W * 0.6, y0 + am * 1.25, W * 0.3, y0 - am * 0.6, 0, y0 + H * 0.05); g.fill(); }
  return (WALL[k] = c);
}
function apple(g, x, y, s, c) { g.fillStyle = c; g.beginPath(); g.moveTo(x, y - s * 0.22); g.bezierCurveTo(x + s * 0.16, y - s * 0.36, x + s * 0.40, y - s * 0.30, x + s * 0.44, y - s * 0.18); g.bezierCurveTo(x + s * 0.22, y - s * 0.02, x + s * 0.26, y + s * 0.22, x + s * 0.48, y + s * 0.28); g.bezierCurveTo(x + s * 0.40, y + s * 0.52, x + s * 0.24, y + s * 0.66, x + s * 0.10, y + s * 0.56); g.bezierCurveTo(x + s * 0.02, y + s * 0.52, x - s * 0.02, y + s * 0.52, x - s * 0.10, y + s * 0.56); g.bezierCurveTo(x - s * 0.34, y + s * 0.70, x - s * 0.66, y - s * 0.04, x - s * 0.40, y - s * 0.24); g.bezierCurveTo(x - s * 0.26, y - s * 0.36, x - s * 0.12, y - s * 0.28, x, y - s * 0.22); g.fill(); g.beginPath(); g.ellipse(x + s * 0.10, y - s * 0.42, s * 0.07, s * 0.15, 0.6, 0, TAU); g.fill(); }
const DOCK = {
  finder(g, x, y, s) { g.fillStyle = '#5aa0ea'; rr(g, x, y, s, s, s * 0.12); g.fill(); g.fillStyle = '#cfe4fa'; g.beginPath(); g.moveTo(x + s * 0.56, y); g.quadraticCurveTo(x + s * 0.38, y + s * 0.5, x + s * 0.52, y + s * 0.56); g.lineTo(x + s * 0.56, y + s); g.lineTo(x + s, y + s); g.lineTo(x + s, y); g.fill(); g.strokeStyle = '#1b3252'; g.lineWidth = s * 0.05; g.beginPath(); g.moveTo(x + s * 0.28, y + s * 0.26); g.lineTo(x + s * 0.28, y + s * 0.40); g.moveTo(x + s * 0.74, y + s * 0.26); g.lineTo(x + s * 0.74, y + s * 0.40); g.moveTo(x + s * 0.20, y + s * 0.66); g.quadraticCurveTo(x + s * 0.5, y + s * 0.88, x + s * 0.82, y + s * 0.66); g.stroke(); },
  note(g, x, y, s) { g.fillStyle = '#fff'; g.fillRect(x + s * 0.14, y + s * 0.06, s * 0.66, s * 0.88); g.fillStyle = '#9ab'; for (let i = 0; i < 6; i++) g.fillRect(x + s * 0.22, y + s * (0.18 + i * 0.12), s * 0.5, s * 0.03); g.strokeStyle = '#333'; g.lineWidth = s * 0.07; g.beginPath(); g.moveTo(x + s * 0.92, y + s * 0.2); g.lineTo(x + s * 0.5, y + s * 0.84); g.stroke(); },
  web(g, x, y, s) { g.fillStyle = '#dfe6ee'; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.48, 0, TAU); g.fill(); g.fillStyle = '#3f8fe0'; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.40, 0, TAU); g.fill(); g.fillStyle = '#e8402a'; g.beginPath(); g.moveTo(x + s * 0.76, y + s * 0.22); g.lineTo(x + s * 0.56, y + s * 0.56); g.lineTo(x + s * 0.44, y + s * 0.44); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + s * 0.24, y + s * 0.78); g.lineTo(x + s * 0.44, y + s * 0.44); g.lineTo(x + s * 0.56, y + s * 0.56); g.fill(); },
  photo(g, x, y, s) { g.fillStyle = '#fff'; g.fillRect(x + s * 0.06, y + s * 0.12, s * 0.88, s * 0.7); g.fillStyle = '#5ab0e8'; g.fillRect(x + s * 0.12, y + s * 0.18, s * 0.76, s * 0.58); g.fillStyle = '#e8c070'; g.fillRect(x + s * 0.12, y + s * 0.56, s * 0.76, s * 0.2); g.fillStyle = '#2a7a3a'; g.beginPath(); g.arc(x + s * 0.62, y + s * 0.40, s * 0.13, 0, TAU); g.fill(); g.fillStyle = '#7a5020'; g.fillRect(x + s * 0.6, y + s * 0.44, s * 0.04, s * 0.2); },
  music(g, x, y, s) { g.fillStyle = '#e2e6ea'; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.48, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.12, 0, TAU); g.fill(); g.fillStyle = '#2a9a4a'; g.fillRect(x + s * 0.40, y + s * 0.2, s * 0.06, s * 0.5); g.fillRect(x + s * 0.68, y + s * 0.16, s * 0.06, s * 0.46); g.fillRect(x + s * 0.40, y + s * 0.16, s * 0.34, s * 0.09); g.beginPath(); g.ellipse(x + s * 0.35, y + s * 0.70, s * 0.11, s * 0.08, 0, 0, TAU); g.ellipse(x + s * 0.63, y + s * 0.62, s * 0.11, s * 0.08, 0, 0, TAU); g.fill(); },
  gear(g, x, y, s) { g.fillStyle = '#8f98a2'; for (let i = 0; i < 9; i++) { g.save(); g.translate(x + s / 2, y + s / 2); g.rotate(i * TAU / 9); g.fillRect(-s * 0.07, -s * 0.48, s * 0.14, s * 0.2); g.restore(); } g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.36, 0, TAU); g.fill(); g.fillStyle = '#dfe4ea'; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.15, 0, TAU); g.fill(); },
  trash(g, x, y, s) { g.fillStyle = 'rgba(228,234,240,.9)'; g.beginPath(); g.moveTo(x + s * 0.18, y + s * 0.12); g.lineTo(x + s * 0.82, y + s * 0.12); g.lineTo(x + s * 0.72, y + s * 0.94); g.lineTo(x + s * 0.28, y + s * 0.94); g.fill(); g.strokeStyle = '#8a96a4'; g.lineWidth = s * 0.02; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(x + s * (0.22 + i * 0.11), y + s * 0.14); g.lineTo(x + s * (0.31 + i * 0.075), y + s * 0.92); g.stroke(); } },
  disc(g, x, y, s) { const q = g.createLinearGradient(x, y, x + s, y + s); q.addColorStop(0, '#f4f7fa'); q.addColorStop(0.45, '#b8c4d8'); q.addColorStop(0.6, '#e8d8ec'); q.addColorStop(1, '#a8c0b8'); g.fillStyle = q; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.48, 0, TAU); g.arc(x + s / 2, y + s / 2, s * 0.10, 0, TAU, true); g.fill(); },
  disk(g, x, y, s) { g.fillStyle = '#b9c1ca'; rr(g, x + s * 0.12, y + s * 0.10, s * 0.76, s * 0.8, s * 0.08); g.fill(); g.fillStyle = '#8d97a3'; g.fillRect(x + s * 0.12, y + s * 0.72, s * 0.76, s * 0.12); apple(g, x + s * 0.5, y + s * 0.38, s * 0.3, '#66707c'); },
};
const APPS = [['Finder', 'finder'], ['TextEdit', 'note'], ['Safari', 'web'], ['iPhoto', 'photo'], ['iTunes', 'music'], ['System Preferences', 'gear']];

export class Tiger {
  constructor(model) { this.model = model; this.reset(); }
  reset() { this.t = 0; this.app = -1; this.at = 0; this.disc = null; this.typed = ''; this.mx = this.my = 0.5; }
  get ready() { return this.t > 6; }
  next() { if (!this.ready) { this.t = Math.max(this.t, 5.2); return; } this.app = this.app >= APPS.length - 1 ? -1 : this.app + 1; this.at = this.t; }
  type(s) { if (!this.ready) return; this.typed = (this.typed ? this.typed + '\n' : '') + s; this.typed = this.typed.split('\n').slice(-10).join('\n'); this.app = 1; this.at = this.t - 9; }
  insert(k) { this.disc = k; this.dt = this.t; if (k) { this.app = 9; this.at = this.t; } else if (this.app === 9) this.app = -1; }
  win(g, u, x, y, w, h, title, metal) {
    g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 16 * u; g.shadowOffsetY = 7 * u; g.fillStyle = metal ? '#b6b9bd' : '#ececec'; rr(g, x, y, w, h, 7 * u); g.fill(); g.restore(); const q = g.createLinearGradient(0, y, 0, y + 22 * u); q.addColorStop(0, metal ? '#d2d4d7' : '#fbfbfb'); q.addColorStop(1, metal ? '#a9acb0' : '#d2d2d2'); g.fillStyle = q; rr(g, x, y, w, 22 * u, 7 * u); g.fill(); g.fillRect(x, y + 12 * u, w, 10 * u);
    ['#fc5b52', '#f8b83a', '#4cc23c'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(x + (14 + i * 20) * u, y + 11 * u, 6 * u, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(x + (14 + i * 20) * u, y + 8 * u, 3.6 * u, 2.2 * u, 0, 0, TAU); g.fill(); }); T(g, title, x + w / 2, y + 11 * u, 12.5 * u, '#222', 'center'); return [x, y + 22 * u, w, h - 22 * u];
  }
  body(g, W, H, u, a) {
    const cx = W * 0.16, cy = H * 0.12, w = W * 0.62, h = H * 0.60, name = this.app === 9 ? NAMES[this.disc] : this.app >= 0 ? APPS[this.app][0] : '';
    if (this.app === 9) {
      if (this.disc === 'movie') { const r = this.win(g, u, cx, cy, w, w * 0.56 + 22 * u, 'DVD Player'); g.save(); g.beginPath(); g.rect(...r); g.clip(); g.translate(r[0], r[1]); movie(g, r[2], r[3], a); g.restore(); return; }
      if (this.disc === 'music') return this.tunes(g, W, H, u, a, true);
      if (this.disc === 'osx') { const r = this.win(g, u, cx, cy, w, h, 'Mac OS X Install Disc 1'); g.fillStyle = '#fff'; g.fillRect(r[0], r[1], r[2], r[3] - 6 * u); g.fillStyle = 'rgba(120,140,170,.18)'; g.font = F(r[3] * 0.75, 'bold'); g.textAlign = 'center'; g.fillText('X', r[0] + r[2] / 2, r[1] + r[3] * 0.5); DOCK.disk(g, r[0] + r[2] * 0.12, r[1] + r[3] * 0.2, 60 * u); T(g, 'Install Mac OS X', r[0] + r[2] * 0.12 + 30 * u, r[1] + r[3] * 0.2 + 72 * u, 12 * u, '#222', 'center'); DOCK.note(g, r[0] + r[2] * 0.62, r[1] + r[3] * 0.2, 60 * u); T(g, 'Read Before You Install', r[0] + r[2] * 0.62 + 30 * u, r[1] + r[3] * 0.2 + 72 * u, 12 * u, '#222', 'center'); const k = Math.min(1, a / 40); g.fillStyle = '#d8dce2'; rr(g, r[0] + r[2] * 0.12, r[1] + r[3] * 0.78, r[2] * 0.76, 13 * u, 6 * u); g.fill(); g.fillStyle = '#4a94e8'; rr(g, r[0] + r[2] * 0.12, r[1] + r[3] * 0.78, Math.max(12 * u, r[2] * 0.76 * k), 13 * u, 6 * u); g.fill(); T(g, k < 1 ? `Checking installation disc... ${Math.floor(k * 100)}%` : 'The disc is fine. This Mac already has Mac OS X.', r[0] + r[2] / 2, r[1] + r[3] * 0.70, 12 * u, '#333', 'center'); return; }
      const r = this.win(g, u, W * 0.27, H * 0.26, W * 0.46, H * 0.26, name); g.fillStyle = '#ececec'; g.fillRect(r[0], r[1], r[2], r[3] - 7 * u); DOCK.disc(g, r[0] + 16 * u, r[1] + 18 * u, 58 * u); const m = { blank: ['You inserted a blank CD.', 'Choose what to do with it from the pop-up menu.'], xbox: ['This disc is made for another machine.', 'Put it in an Xbox 360 to play it.'], ps2: ['This disc is made for another machine.', 'Put it in a PlayStation 2 to play it.'], drivers: ['Drivers for a Dell Dimension 4400.', 'There is nothing on it for this Mac.'] }[this.disc] || ['', '']; T(g, m[0], r[0] + 88 * u, r[1] + 32 * u, 13 * u, '#111', 'left', 'bold'); T(g, m[1], r[0] + 88 * u, r[1] + 54 * u, 11 * u, '#333'); g.fillStyle = '#5aa0f0'; rr(g, r[0] + r[2] - 92 * u, r[1] + r[3] - 38 * u, 76 * u, 21 * u, 10 * u); g.fill(); T(g, 'OK', r[0] + r[2] - 54 * u, r[1] + r[3] - 27 * u, 12.5 * u, '#fff', 'center'); return;
    }
    if (this.app === 4) return this.tunes(g, W, H, u, a, false);
    const r = this.win(g, u, cx, cy, w, h, { 0: 'user', 1: 'Untitled', 2: 'Weather for the weekend', 3: 'iPhoto', 5: 'System Preferences' }[this.app], this.app === 0 || this.app === 2 || this.app === 3), [x, y, ww, hh] = r;
    if (this.app === 0) { g.fillStyle = '#e4e9f0'; g.fillRect(x + 6 * u, y + 30 * u, 104 * u, hh - 38 * u); g.fillStyle = '#fff'; g.fillRect(x + 110 * u, y + 30 * u, ww - 116 * u, hh - 38 * u); [['Macintosh HD', 'disk'], ...(this.disc ? [[NAMES[this.disc], 'disc']] : []), ['Desktop', 'photo'], ['Applications', 'gear'], ['Music', 'music']].forEach(([n, i], k) => { DOCK[i](g, x + 12 * u, y + (36 + k * 21) * u, 16 * u); T(g, n, x + 33 * u, y + (44 + k * 21) * u, 10 * u, '#222'); }); ['Desktop', 'Documents', 'Library', 'Movies', 'Music', 'Pictures', 'Public', 'Sites'].forEach((n, k) => { const X = x + (142 + (k % 4) * 82) * u, Y = y + (48 + Math.floor(k / 4) * 84) * u; if (X + 40 * u > x + ww) return; g.fillStyle = '#5f9fd8'; rr(g, X, Y, 22 * u, 10 * u, 3 * u); g.fill(); g.fillStyle = '#8cc0ec'; rr(g, X, Y + 6 * u, 46 * u, 34 * u, 4 * u); g.fill(); T(g, n, X + 23 * u, Y + 52 * u, 11 * u, '#111', 'center'); }); T(g, '8 items, 21.4 GB available', x + ww / 2, y + 17 * u, 10.5 * u, '#444', 'center'); }
    if (this.app === 1) { g.fillStyle = '#fff'; g.fillRect(x, y + 22 * u, ww, hh - 28 * u); T(g, 'Styles     Spacing     Lists', x + 12 * u, y + 11 * u, 10.5 * u, '#444'); const s = (this.typed || 'Dear diary,\n\nsomebody keeps drawing on the iMac.\nIt was me.').slice(0, Math.floor(a * 13)); s.split('\n').forEach((l, i, L) => T(g, l + (i === L.length - 1 && this.t % 1 < 0.5 ? '|' : ''), x + 14 * u, y + (42 + i * 20) * u, 14 * u, '#111')); }
    if (this.app === 2) { g.fillStyle = '#eef0f3'; rr(g, x + 60 * u, y + 5 * u, ww - 76 * u, 17 * u, 8 * u); g.fill(); T(g, 'http://weather.example/weekend', x + 70 * u, y + 14 * u, 10.5 * u, '#333'); g.fillStyle = '#fff'; g.fillRect(x + 5 * u, y + 28 * u, ww - 10 * u, hh - 34 * u); T(g, 'The weekend in the test yard', x + 20 * u, y + 52 * u, 19 * u, '#1c4a86', 'left', 'bold'); ['Sat', 'Sun', 'Mon'].forEach((d, i) => { const X = x + (60 + i * 105) * u; T(g, d, X, y + 86 * u, 14 * u, '#333', 'center', 'bold'); g.fillStyle = i === 1 ? '#a8b4c0' : '#f8c030'; g.beginPath(); g.arc(X, y + 122 * u, 20 * u, 0, TAU); if (i === 1) { g.arc(X + 20 * u, y + 126 * u, 15 * u, 0, TAU); g.arc(X - 18 * u, y + 128 * u, 13 * u, 0, TAU); } g.fill(); T(g, ['24', '17', '22'][i] + '\u00B0', X, y + 162 * u, 18 * u, '#222', 'center'); }); }
    if (this.app === 3) { g.fillStyle = '#fff'; g.fillRect(x + 100 * u, y + 6 * u, ww - 106 * u, hh - 40 * u); ['Library', 'Last Roll', 'Yard, spring', 'Crates'].forEach((n, i) => T(g, n, x + 12 * u, y + (18 + i * 19) * u, 11 * u, i === 2 ? '#0a50c8' : '#222', 'left', i === 2 ? 'bold' : 'normal')); for (let k = 0; k < 9; k++) { const X = x + (114 + (k % 3) * 102) * u, Y = y + (16 + Math.floor(k / 3) * 74) * u, w2 = 90 * u, h2 = 62 * u; if (X + w2 > x + ww - 8 * u || Y + h2 > y + hh - 36 * u) continue; const q = g.createLinearGradient(0, Y, 0, Y + h2); q.addColorStop(0, ['#6ab0e8', '#f0a060', '#304878'][k % 3]); q.addColorStop(1, ['#cfe6f4', '#f8dca0', '#8088a8'][k % 3]); g.fillStyle = q; g.fillRect(X, Y, w2, h2); g.fillStyle = ['#3f7a3a', '#5a4038', '#1c2438'][k % 3]; g.beginPath(); g.moveTo(X, Y + h2); for (let i = 0; i <= 10; i++) g.lineTo(X + w2 * i / 10, Y + h2 * (0.66 + 0.12 * Math.sin(i * 0.9 + k * 2.1))); g.lineTo(X + w2, Y + h2); g.fill(); } }
    if (this.app === 5) { g.fillStyle = '#ececec'; g.fillRect(x, y, ww, hh - 7 * u); ['Personal', 'Hardware', 'Internet & Network'].forEach((n, i) => { const Y = y + i * hh * 0.31; T(g, n, x + 14 * u, Y + 14 * u, 12 * u, '#222', 'left', 'bold'); for (let k = 0; k < 5; k++) DOCK[['finder', 'photo', 'gear', 'disc', 'web', 'disk', 'music'][(i * 3 + k) % 7]](g, x + (22 + k * 68) * u, Y + 27 * u, 30 * u); }); }
  }
  tunes(g, W, H, u, a, cd) {
    const [x, y, w, h] = this.win(g, u, W * 0.14, H * 0.12, W * 0.68, H * 0.60, 'iTunes', true); g.fillStyle = '#e3ead2'; rr(g, x + w * 0.30, y + 6 * u, w * 0.40, 34 * u, 6 * u); g.fill(); const tr = Math.floor(a / 40) % 6, N = ['Rooftop', 'Low Battery', 'Rain on the Aerial', 'Third Floor', 'Tape Hiss', 'Morning Bus']; T(g, cd ? N[tr] : 'Nothing playing', x + w / 2, y + 16 * u, 11 * u, '#222', 'center', 'bold'); g.fillStyle = '#8f9a78'; g.fillRect(x + w * 0.34, y + 29 * u, w * 0.32, 3 * u); g.fillStyle = '#333'; g.fillRect(x + w * (0.34 + (cd ? 0.32 * (a % 40) / 40 : 0)), y + 26 * u, 5 * u, 9 * u);
    for (const [i, s] of [[0, '\u25C0\u25C0'], [1, cd ? '\u2759\u2759' : '\u25B6'], [2, '\u25B6\u25B6']]) { g.fillStyle = '#f4f5f6'; g.beginPath(); g.arc(x + (24 + i * 34) * u, y + 23 * u, (i === 1 ? 15 : 12) * u, 0, TAU); g.fill(); T(g, s, x + (24 + i * 34) * u, y + 23 * u, 9 * u, '#333', 'center'); }
    g.fillStyle = '#e4e9f0'; g.fillRect(x + 5 * u, y + 47 * u, w * 0.2, h - 60 * u); ['Library', 'Party Shuffle', 'Radio', ...(cd ? ['Night Tapes'] : [])].forEach((n, i) => T(g, n, x + 12 * u, y + (60 + i * 18) * u, 10.5 * u, i === 3 ? '#0a50c8' : '#222')); const lx = x + w * 0.2 + 8 * u; for (let i = 0; i < 9; i++) { const Y = y + (47 + i * 20) * u; if (Y + 20 * u > y + h - 12 * u) break; g.fillStyle = cd && i === tr ? '#3a78d8' : i % 2 ? '#fff' : '#edf3fb'; g.fillRect(lx, Y, x + w - 6 * u - lx, 20 * u); if (cd && i < 6) { const c = i === tr ? '#fff' : '#222'; T(g, `${i + 1}   ${N[i]}`, lx + 10 * u, Y + 10 * u, 11 * u, c); T(g, '0:40', x + w - 16 * u, Y + 10 * u, 11 * u, c, 'right'); } }
  }
  paint(g, W, H) {
    const t = this.t, u = H / 480; if (t < 2.6) { g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, W, H); if (t > 0.5) { apple(g, W / 2, H * 0.42, 76 * u, '#8c8c8c'); for (let i = 0; i < 12; i++) { g.save(); g.translate(W / 2, H * 0.68); g.rotate(i * TAU / 12); g.fillStyle = `rgba(80,80,80,${0.15 + 0.75 * (((i - Math.floor(t * 12)) % 12 + 12) % 12) / 12})`; g.fillRect(-1.4 * u, -14 * u, 2.8 * u, 7 * u); g.restore(); } } return; }
    g.drawImage(aqua(W, H), 0, 0); if (t < 5) { const [x, y, w] = this.win(g, u, W * 0.29, H * 0.26, W * 0.42, H * 0.42, ''); apple(g, x + w / 2, y + 60 * u, 54 * u, '#4a78b8'); T(g, 'Mac OS X', x + w / 2, y + 116 * u, 22 * u, '#222', 'center'); g.fillStyle = '#d4d8de'; rr(g, x + w * 0.16, y + 138 * u, w * 0.68, 10 * u, 5 * u); g.fill(); g.fillStyle = '#4a94e8'; rr(g, x + w * 0.16, y + 138 * u, Math.max(10 * u, w * 0.68 * (t - 2.6) / 2.4), 10 * u, 5 * u); g.fill(); T(g, 'Starting Mac OS X...', x + w / 2, y + 162 * u, 11 * u, '#444', 'center'); return; }
    const app = this.app, a = t - this.at; DOCK.disk(g, W - 58 * u, 32 * u, 38 * u); T(g, 'Macintosh HD', W - 39 * u, 78 * u, 10.5 * u, '#fff', 'center'); if (this.disc) { DOCK.disc(g, W - 58 * u, 98 * u, 38 * u); T(g, NAMES[this.disc].slice(0, 16), W - 42 * u, 145 * u, 10 * u, '#fff', 'center'); } if (app >= 0) this.body(g, W, H, u, a);
    const s = 34 * u, n = APPS.length + 1, dw = n * (s + 9 * u) + 14 * u, dx = (W - dw) / 2, dy = H - s - 12 * u; g.fillStyle = 'rgba(235,242,250,.32)'; g.fillRect(dx, dy - 5 * u, dw, H); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = u; g.strokeRect(dx, dy - 5 * u, dw, H); APPS.forEach(([, i], k) => { const X = dx + 9 * u + k * (s + 9 * u); DOCK[i](g, X, dy - (k === app && a < 1.2 ? Math.abs(Math.sin(a * 7)) * 14 * u : 0), s); if (k === app || !k) { g.fillStyle = '#111'; g.beginPath(); g.moveTo(X + s / 2 - 4 * u, H); g.lineTo(X + s / 2 + 4 * u, H); g.lineTo(X + s / 2, H - 5 * u); g.fill(); } }); DOCK.trash(g, dx + dw - s - 7 * u, dy, s);
    const q = g.createLinearGradient(0, 0, 0, 21 * u); q.addColorStop(0, '#fff'); q.addColorStop(1, '#dfe2e6'); g.fillStyle = q; g.fillRect(0, 0, W, 21 * u); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 21 * u, W, u); apple(g, 17 * u, 10 * u, 14 * u, '#2a62b8'); const nm = app === 9 ? { movie: 'DVD Player', music: 'iTunes' }[this.disc] || 'Finder' : app >= 0 ? APPS[app][0] : 'Finder'; T(g, nm, 34 * u, 10.5 * u, 12.5 * u, '#111', 'left', 'bold'); g.font = F(12.5 * u, 'bold'); T(g, 'File   Edit   View   Window   Help', 46 * u + g.measureText(nm).width, 10.5 * u, 12.5 * u, '#111'); T(g, new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), W - 10 * u, 10.5 * u, 12 * u, '#111', 'right');
    this.mx += ((app >= 0 ? 0.48 + 0.16 * Math.sin(t * 0.5) : 0.6 + 0.2 * Math.sin(t * 0.4)) - this.mx) * 0.3; this.my += (0.42 + 0.14 * Math.cos(t * 0.7) - this.my) * 0.3; const X = this.mx * W, Y = this.my * H, k = 1.1 * u; g.beginPath(); [[0, 0], [0, 15], [3.6, 12], [6, 17.5], [8.6, 16.4], [6.2, 11], [11, 11]].forEach(([p, r], i) => (i ? g.lineTo(X + p * k, Y + r * k) : g.moveTo(X, Y))); g.closePath(); g.fillStyle = '#000'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = u; g.stroke();
  }
}

class Mac extends ScreenDevice {
  constructor(s, p, o) { super(s, p, o); this.kind = 'mac'; this.vital = ['mainboard', 'logicboard', 'battery', 'psu']; this.os = new Tiger(o.name); this.drive = new Drive(this, p.meta.disc); this.ledm = this.led('sleep', '#ffffff', 'ap_led'); this.disc = null; if (p.kind === 'ibook_g4') this.lid = new Lid(this, ['lid', 'bezel', 'lcd', 'polarizer', 'lightguide', 'mirror']); }
  label(l) { const t = this.lid && this.lid.label(l); if (t) return t; return this.dead ? null : this.drive.label(l) || (!this.on ? 'Turn on' : this.atPower(l) ? 'Turn off' : !this.os.ready ? 'Skip' : this.os.app >= 5 && this.os.app < 9 ? 'Close' : 'Next program'); }
  /** The power button is where its modelled piece is. */
  atPower(l) { const c = this.btn || (this.btn = this.centre('power')); if (!l || !c) return false; const o = this.prop.dmg ? this.prop.dmg.off : V(); return l.clone().add(o).distanceTo(c) < 0.028; }
  use(l) { if (this.lid && (this.dead || !this.drive.label(l)) && this.lid.use(l)) return; if (!this.dead && l && this.drive.use(l)) return; if (this.dead) return this.toggle(); if (!this.on) return this.toggle(true); if (this.atPower(l)) return this.toggle(false); this.noise('bandpass', 3000, 3, 0.15, 0.015); this.os.next(); }
  onToggle(v) { super.onToggle(v); if (this.ledm) { this.ledm.emissive.set('#ffffff'); this.ledm.emissiveIntensity = 0; } if (v) { this.os.reset(); this.ins = false; [[208, 0.10], [262, 0.08], [311, 0.08], [415, 0.09], [523, 0.06]].forEach(([f, a]) => { this.sound('triangle', f, f, a, 1.9); this.sound('sine', f / 2, f / 2, a, 2.2); }); } }
  onDisc(k) { this.disc = k; if (this.on && this.os.ready) { this.os.insert(k); this.ins = true; } else this.ins = false; this.snd = null; }
  update(dt) { this.drive.tick(dt); if (this.on) { this.os.t += dt; if (this.os.ready && !this.ins && this.disc) { this.ins = true; this.os.insert(this.disc); } if (this.os.app === 9 && this.os.disc) hear(this, this.os.disc, this.os.t - this.os.at, dt); } else if (this.ledm && !this.dead) this.ledm.emissiveIntensity = 0; this.sys.hum(this, this.on && !this.prop.meta.lap, 104, 0.010); super.update(dt); }
  paint(g, W, H) { this.os.paint(g, W, H); }
  dispose() { this.drive.dispose(); super.dispose(); }
}
class Remote extends Device { constructor(s, p) { super(s, p); this.kind = 'remote'; } label() { return 'Menu'; } use() { this.noise('bandpass', 3400, 3, 0.15, 0.012); const m = this.near('mac', 8); if (m) { if (!m.on) m.toggle(true); else m.os.next(); } } signal() {} }

/* ------------------------------------------------------------------------------------------ */

class Dimension extends Device {
  constructor(s, p) {
    super(s, p); this.kind = 'pc'; this.vital = ['mainboard', 'psu']; this.pl = this.led('power', '#4aff5a', 'dm_led'); this.hd = this.led('hdd_led', '#ffb02a', 'dm_led'); this.drives = [p.meta.disc, p.meta.disc2].filter(Boolean).map((m) => new Drive(this, m)); this.game = new Runner(); this.typed = ''; this.boot = 0; this.spin = 0; this.ang = 0; this.disc = null; this.at = 0;
  }
  label(l) { if (this.dead) return null; for (const d of this.drives) { const t = d.label(l); if (t) return t; } return this.on ? (this.disc ? 'Close program / turn off' : 'Turn off') : 'Turn on'; }
  use(l) { if (!this.dead && l) for (const d of this.drives) if (d.use(l)) return; this.toggle(); }
  onToggle(v) { this.boot = 0; this.at = 0; this.pl.emissiveIntensity = v ? 1.4 : 0; this.hd.emissiveIntensity = 0; if (v) { this.sound('square', 1000, 1000, 0.06, 0.12, 0.9); for (let i = 0; i < 8; i++) this.noise('bandpass', rand(700, 1300), 5, 0.10, 0.02, { delay: 1 + i * rand(0.1, 0.24) }); } }
  onDisc(k, d) { void d; const o = this.drives.find((q) => q.loaded); this.disc = o ? discOf(o) : k; this.at = 0; this.snd = null; if (k) this.busy = 2; }
  update(dt) {
    for (const d of this.drives) d.tick(dt); this.boot += dt; this.at += dt; this.spin += ((this.on ? 24 : 0) - this.spin) * Math.min(1, dt * 1.2); this.ang += this.spin * dt; if (this.spin > 0.1 && !this.lost.has('fan') && this.prop.meta.fan) this.turn('fan', this.prop.meta.fan, _z, this.ang);
    this.busy = Math.max(0, (this.busy || 0) - dt); if (this.on) this.hd.emissiveIntensity = (this.boot < 9 || this.busy > 0 || Math.sin(this.t * 1.7) > 0.8) && Math.random() < 0.6 ? 1.5 : 0; this.sys.hum(this, this.on, 98, 0.024); if (this.on && this.disc && this.boot > 7) hear(this, this.disc, this.at, dt);
  }
  paint(g, W, H) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#1a5fb0'; g.font = `bold ${H * 0.11}px sans-serif`; g.textAlign = 'center'; g.fillText('DELL', W / 2, H * 0.30); ['Dimension 4400 Series   BIOS Revision A05', 'Intel Pentium 4 CPU 1.80GHz', '256 MB System Memory (DDR-SDRAM)', 'Drive 0: 40 GB   CD-ROM: ' + (this.drives[0] && this.drives[0].id ? 'disc present' : 'empty'), 'F2 = Setup   F12 = Boot Menu'].forEach((l, i) => { if (this.boot > 0.25 + i * 0.35) { g.font = `${H * 0.040}px monospace`; g.textAlign = 'left'; g.fillStyle = '#c8c8c8'; g.fillText(l, W * 0.06, H * (0.46 + i * 0.07)); } }); }
  /** A disc opens a window of its own over the desktop. */
  over(g, W, H, xp) {
    const k = this.disc, u = H / 512; if (!k || !xp.ready) return; const name = { movie: 'DVD Player - The Last Train Home', music: 'Media Player - Night Tapes', drivers: 'Dell ResourceCD', blank: 'CD Drive (D:)', osx: 'CD Drive (D:)', xbox: 'CD Drive (D:)', ps2: 'CD Drive (D:)' }[k], [x, y, w, h] = xp.window(g, W, H, W * 0.18, H * 0.10, W * 0.72, H * 0.72, name, k === 'music' || k === 'movie' ? 'music' : 'computer');
    if (k === 'movie' || k === 'music') { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); (k === 'movie' ? movie : visual)(g, w, h, this.at); g.restore(); return; } g.fillStyle = '#fff'; g.fillRect(x, y, w, h); const X = (s, a, b, px, c = '#222', f = 'normal') => { g.font = `${f} ${px * u}px Tahoma, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, x + a * u, y + b * u); };
    if (k === 'drivers') { g.fillStyle = '#0a4a9a'; g.fillRect(x, y, w, 44 * u); X('Dell Dimension ResourceCD', 14, 23, 18, '#fff', 'bold'); ['Chipset', 'Video - ATI RAGE 128', 'Sound - Turtle Beach', 'Network - 3Com', 'Modem'].forEach((n, i) => { const d = Math.max(0, Math.min(1, (this.at - i * 5) / 5)); X(n, 18, 72 + i * 34, 13); g.fillStyle = '#e0e0e0'; g.fillRect(x + w * 0.55, y + (64 + i * 34) * u, w * 0.38, 14 * u); g.fillStyle = d < 1 ? '#3aa03a' : '#2a6ad0'; g.fillRect(x + w * 0.55, y + (64 + i * 34) * u, w * 0.38 * d, 14 * u); }); X(this.at > 25 ? 'All drivers installed.' : 'Installing...', 18, 256, 13, '#0a4a9a', 'bold'); return; }
    X({ blank: 'This CD is blank.', osx: 'Mac OS X Install Disc 1', xbox: 'SKYLINE_RUNNER', ps2: 'NEON_DRIFTER' }[k], 18, 28, 16, '#111', 'bold'); X(k === 'blank' ? 'Drag files here to write them to the CD.' : 'Windows cannot run the programs on this disc.', 18, 56, 13); if (k !== 'blank') ['SYSTEM', 'DATA', 'README.TXT'].forEach((n, i) => { g.fillStyle = i < 2 ? '#f4d060' : '#dfe8f4'; g.fillRect(x + (24 + i * 96) * u, y + 88 * u, 40 * u, 32 * u); X(n, 20 + i * 96, 134, 11.5); });
  }
  dispose() { for (const d of this.drives) d.dispose(); super.dispose(); }
}
const discOf = (d) => (d.id ? assetDef(d.id).meta.disc : null);

class E153 extends Monitor {
  constructor(s, p) { super(s, p, [640, 480]); }
  spot(l) { const c = this.btn || (this.btn = this.centre('power')); if (!l || !c) return ''; const o = this.prop.dmg ? this.prop.dmg.off : V(), d = l.clone().add(o).sub(c); return d.length() < 0.022 ? 'power' : Math.abs(d.y) < 0.018 && Math.abs(d.x) < 0.10 && l.z > 0 ? 'input' : ''; }
}

/** The 17 inch one: the picture is sharper, the four round keys sit on the right under it. */
class D1704 extends Monitor {
  constructor(s, p) { super(s, p, s.game && s.game.isMobile ? [640, 512] : [800, 640]); }
  spot(l) { const c = this.btn || (this.btn = this.centre('power')); if (!l || !c) return ''; const d = l.clone().add(this.prop.dmg ? this.prop.dmg.off : V()).sub(c); return d.length() < 0.016 ? 'power' : Math.abs(d.y) < 0.014 && d.x < 0 && d.x > -0.068 && l.z > 0 ? 'input' : ''; }
}

/** The paper sleeve gives its disc and takes one back. */
class Sleeve extends Device {
  constructor(s, p) { super(s, p); this.kind = 'sleeve'; this.id = p.meta.sleeve; }
  held() { const H = this.g.carry && this.g.carry.held; return H && discKind(H.prop) ? H.prop : null; }
  label() { return this.id ? 'Take out disc' : this.held() ? 'Put disc in sleeve' : null; }
  use() { const g = this.g; if (this.id) { const p = this.world(0, 0.03, 0), o = g.map.addProp(this.id, p.x, p.y, p.z, 0, true, this.prop.group.quaternion); this.id = null; if (o) { g.pushUndo({ type: 'prop', obj: o }); if (!g.carry.busy) g.carry.grab(o, 1); } } else { const h = this.held(); if (!h) return; this.id = h.kind; g.carry.drop(true); g.map.removeProp(h); } this.noise('highpass', 2600, 0.8, 0.25, 0.12); this.sync(); }
  sync() { const own = this.id === this.prop.meta.sleeve; for (const m of this.meshes('disc')) m.visible = own; if (this.other) { this.other.removeFromParent(); this.other = null; } if (this.id && !own) { this.other = makeAssetGroup(this.id, { shadows: false }); this.prop.group.add(this.other); } }
  signal() {}
}

KINDS.ps2 = KINDS.ps2_slim = (s, p) => new PS2(s, p);
KINDS.ibook_g4 = (s, p) => new Mac(s, p, { res: [640, 480], fps: 10 });
KINDS.imac_g5 = (s, p) => new Mac(s, p, { res: [768, 480], fps: 10 });
KINDS.imac_remote = (s, p) => new Remote(s, p);
KINDS.imac_keyboard = KINDS.keyboard;
KINDS.dimension_4400 = (s, p) => new Dimension(s, p);
KINDS.dell_e153 = (s, p) => new E153(s, p);
KINDS.dell_1704 = (s, p) => new D1704(s, p);
KINDS.disc_sleeve = (s, p) => new Sleeve(s, p);
