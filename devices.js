// devices.js - props that do something: screens, computers, the copier, the console, the washing
// machine, appliances and the switchable parts for wired contraptions. A device hangs off its prop
// (prop.dev), reacts to the use key, to signals on its wires and to being broken.
import { XP } from './xp.js';
import { Drive, discKind, movie, visual, hear } from './discs.js';
import * as THREE from 'three';
import { Lid, Doors } from './hinge.js';
import { Playback } from './aftermath.js';
import { rand, clamp } from './map.js';
import { assetMaterial } from './assets.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const TAU = Math.PI * 2;
const pick = (l) => l[Math.floor(Math.random() * l.length)];

/* ------------------------------------------------------------------------------------------ */
/* Screens: a canvas behind glass, and what breaking a liquid crystal panel really does to it   */
/* ------------------------------------------------------------------------------------------ */

function rng(seed) { let s = (seed * 16807 + 11) % 2147483647; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/** Add one blow to the damage layers: ink (what it does to the picture) and glass (fine cracks). */
function crackPanel(ink, glass, W, H, u, v, power, seed) {
  const R = rng(seed + 3), x = u * W, y = v * H, s = clamp(power, 0.25, 2.2) * Math.min(W, H);
  // dead columns and rows: drivers torn off the edge of the panel
  const lines = 3 + Math.floor(R() * 7 * power);
  for (let i = 0; i < lines; i++) {
    const vert = R() < 0.72, p = (vert ? x : y) + (R() - 0.5) * s * 0.9, w = R() < 0.75 ? 1 : 2 + R() * 3; ink.fillStyle = pick2(R, ['#ff2a2a', '#2aff5a', '#3a62ff', '#ffffff', '#ffffff', '#000000', '#e03aff', '#28e8ff']); ink.globalAlpha = 0.55 + R() * 0.45;
    if (vert) ink.fillRect(p, 0, w, H); else ink.fillRect(0, p, W, w);
  }
  if (power > 0.9 && R() < 0.7) { const left = R() < 0.5, p = x + (R() - 0.5) * s * 0.3; ink.globalAlpha = 0.92; ink.fillStyle = R() < 0.6 ? '#000' : '#e9ecf2'; const bw = W * (0.06 + R() * 0.2); ink.fillRect(left ? p - bw : p, 0, bw, H); }
  ink.globalAlpha = 1;
  // liquid crystal bleeding out: black pools with violet edges, spreading along the cracks
  const pool = (px, py, r) => {
    const n = 26, off = R() * 9, pts = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, k = 0.62 + 0.24 * Math.sin(a * 3 + off) + 0.16 * Math.sin(a * 7 + off * 2) + R() * 0.12; pts.push([px + Math.cos(a) * r * k, py + Math.sin(a) * r * k * 0.86]); }
    const draw = (k, f) => { ink.beginPath(); pts.forEach(([a, b], i) => { const q = [px + (a - px) * k, py + (b - py) * k]; if (i) ink.lineTo(...q); else ink.moveTo(...q); }); ink.closePath(); ink.fillStyle = f; ink.fill(); };
    draw(1.13, 'rgba(96,40,170,.38)'); draw(1.05, 'rgba(30,18,80,.72)'); draw(1, '#020205');
  };
  pool(x, y, s * 0.085 * (0.7 + power * 0.5));
  // cracks: a few long ones that wander to the edge, forking; a dense crushed spot where it was hit
  const main = 4 + Math.floor(R() * 4 * power), paths = [];
  const run = (px, py, a, len, w, depth) => {
    const pts = [[px, py]]; let d = 0;
    while (d < len) { const st = s * (0.015 + R() * 0.05); a += (R() - 0.5) * 0.34; px += Math.cos(a) * st; py += Math.sin(a) * st; d += st; pts.push([px, py]); if (px < 0 || py < 0 || px > W || py > H) break; if (depth && R() < 0.10) paths.push(...run(px, py, a + (R() < 0.5 ? -1 : 1) * (0.35 + R() * 0.7), len * (0.2 + R() * 0.35), w * 0.6, depth - 1)); }
    return [{ pts, w }];
  };
  const a0 = R() * TAU; for (let i = 0; i < main; i++) paths.push(...run(x, y, a0 + i / main * TAU + (R() - 0.5) * 0.6, s * (0.35 + R() * 0.9), 1.2, 2));
  for (let i = 0; i < 16; i++) { const a = R() * TAU, r = s * 0.02 + R() * s * 0.05; paths.push(...run(x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4, a + (R() - 0.5) * 2, r, 0.8, 0)); }
  for (const { pts, w } of paths) {
    const line = (c, col, lw, dx = 0) => { c.beginPath(); pts.forEach(([a, b], i) => (i ? c.lineTo(a + dx, b + dx) : c.moveTo(a + dx, b + dx))); c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'bevel'; c.stroke(); };
    line(ink, 'rgba(4,3,12,.9)', w * 2.3); line(ink, 'rgba(255,255,255,.5)', w * 0.6, 0.8);
    line(glass, 'rgba(205,222,230,.62)', w * 0.8); line(glass, 'rgba(255,255,255,.25)', w * 0.4, 1);
  }
  // black beads that crept along the long cracks
  for (const { pts } of paths.slice(0, main)) for (let i = 2; i < pts.length; i += 3) if (R() < 0.35) pool(pts[i][0], pts[i][1], s * (0.008 + R() * 0.018));
  glass.fillStyle = 'rgba(235,242,245,.5)'; for (let i = 0; i < 30; i++) { const a = R() * TAU, r = Math.pow(R(), 2) * s * 0.05; glass.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r, 1 + R() * 2, 1 + R() * 2); }
}
const pick2 = (R, l) => l[Math.floor(R() * l.length)];

class Screen {
  constructor(W, H, base = '#0a0d11') {
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    this.W = W; this.H = H; this.cv = mk(); this.ctx = this.cv.getContext('2d'); this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.2, metalness: 0, emissive: '#ffffff', emissiveMap: this.tex, emissiveIntensity: 0, side: THREE.DoubleSide }); this.mat.color.set(base); this.base = base; this.hurt = false; this.last = -1; this.mk = mk;
  }
  /** A flat panel shows its picture on the front face. n: which way that is, in the prop's own frame. */
  front(n) {
    if (this.fr) { this.fr.value.copy(n); return; } const F = this.fr = { value: V().copy(n) }, m = this.mat; m.polygonOffset = false; m.customProgramCacheKey = () => 'panel'; m.onBeforeCompile = (s) => {
      s.uniforms.uFr = F; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uFr; varying float vFr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFr = dot(objectNormal, uFr); { vec3 ce_ = (modelViewMatrix * vec4(position, 1.0)).xyz; if (dot(normalMatrix * uFr, ce_) < 0.0) transformed += uFr * min(0.0036, 0.0007 + length(ce_) * 0.0002); }');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFr;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vFr < 0.3) { totalEmissiveRadiance = vec3(0.0); diffuseColor.rgb = vec3(0.50, 0.51, 0.53); }');
    }; m.needsUpdate = true;
  }
  power(on, k = 1.15) { this.mat.emissiveIntensity = on ? k : 0; }
  damage(u, v, power) {
    if (!this.hurt) { this.hurt = true; this.ink = this.mk(); this.gl = this.mk(); const g = this.gl.getContext('2d'); g.fillStyle = this.base; g.fillRect(0, 0, this.W, this.H); this.gtex = new THREE.CanvasTexture(this.gl); this.gtex.colorSpace = THREE.SRGBColorSpace; this.mat.map = this.gtex; this.mat.color.set('#ffffff'); this.mat.needsUpdate = true; }
    crackPanel(this.ink.getContext('2d'), this.gl.getContext('2d'), this.W, this.H, clamp(u, 0, 1), 1 - clamp(v, 0, 1), power, Math.random() * 9999 | 0); this.gtex.needsUpdate = true;
  }
  present(washed = false) { const g = this.ctx; if (washed) { g.globalAlpha = 0.9; g.fillStyle = '#eef2f6'; g.fillRect(0, 0, this.W, this.H); g.globalAlpha = 1; } if (this.hurt) g.drawImage(this.ink, 0, 0); this.tex.needsUpdate = true; }
  dispose() { this.tex.dispose(); if (this.gtex) this.gtex.dispose(); this.mat.dispose(); }
}

/* ------------------------------------------------------------------------------------------ */
/* Pictures                                                                                    */
/* ------------------------------------------------------------------------------------------ */

const txt = (g, s, x, y, size, col, al = 'left', w = 'bold') => { g.font = `${w} ${size}px sans-serif`; g.fillStyle = col; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(s, x, y); };
let NOISE = null;
function snow(g, W, H, k = 1) {
  if (!NOISE) { NOISE = document.createElement('canvas'); NOISE.width = 128; NOISE.height = 96; }
  const n = NOISE.getContext('2d'), im = n.createImageData(128, 96); for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = v; im.data[i + 2] = Math.min(255, v * 1.08); im.data[i + 3] = 255 * k; } n.putImageData(im, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(NOISE, 0, 0, W, H); g.imageSmoothingEnabled = true;
}
const CHANNELS = [
  { name: '1 NEWS', draw(g, W, H, t) {
    const q = g.createLinearGradient(0, 0, W, H); q.addColorStop(0, '#0d2c5c'); q.addColorStop(1, '#2a6cb0'); g.fillStyle = q; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(W * 0.7, H * 0.36, W * 0.24 * Math.abs(Math.cos(i * 0.35 + t * 0.4)), H * 0.30, 0, 0, TAU); g.stroke(); }
    g.fillStyle = '#26282e'; g.fillRect(W * 0.18, H * 0.46, W * 0.26, H * 0.3); g.fillStyle = '#d9a982'; g.fillRect(W * 0.25, H * 0.2, W * 0.12, H * 0.24); g.fillStyle = '#3b2a20'; g.fillRect(W * 0.245, H * 0.17, W * 0.13, H * 0.08); g.fillStyle = '#8c2f2f'; g.fillRect(W * 0.295, H * 0.46, W * 0.03, H * 0.2);
    g.fillStyle = '#1a1a1a'; g.fillRect(W * 0.275, H * 0.30, W * 0.015, H * 0.02); g.fillRect(W * 0.33, H * 0.30, W * 0.015, H * 0.02); g.fillRect(W * 0.29, H * 0.375, W * 0.045, H * (0.012 + 0.02 * Math.abs(Math.sin(t * 9)))); g.fillStyle = '#6b4a2f'; g.fillRect(0, H * 0.74, W, H * 0.1);
    g.fillStyle = '#c81e1e'; g.fillRect(0, H * 0.80, W, H * 0.09); txt(g, 'BREAKING', W * 0.02, H * 0.846, H * 0.06, '#fff'); g.fillStyle = '#f2f2f2'; g.fillRect(0, H * 0.89, W, H * 0.11); g.save(); g.beginPath(); g.rect(0, H * 0.89, W, H * 0.11); g.clip(); txt(g, 'GRAVITY STILL WORKING, SCIENTISTS SAY   +++   CRATE PRICES FALL AFTER SURPLUS   +++   LOCAL WASHING MACHINE FOUND WALKING', W - (t * W * 0.16) % (W * 4.4), H * 0.947, H * 0.06, '#111'); g.restore(); } },
  { name: '2 NATURE', draw(g, W, H, t) {
    const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, '#f0803c'); q.addColorStop(0.55, '#f7c777'); q.addColorStop(1, '#f7c777'); g.fillStyle = q; g.fillRect(0, 0, W, H); g.fillStyle = '#fff0c0'; g.beginPath(); g.arc(W * 0.62, H * 0.44, H * 0.09, 0, TAU); g.fill();
    for (const [c, y, a] of [['#8a5a6a', 0.5, 0.10], ['#5b4560', 0.56, 0.07]]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += W / 40) g.lineTo(x, H * (y - a * Math.abs(Math.sin(x / W * 7 + y * 30)) - 0.02 * Math.sin(x / W * 31))); g.lineTo(W, H); g.fill(); }
    g.fillStyle = '#3f5f86'; g.fillRect(0, H * 0.6, W, H); for (let i = 0; i < 40; i++) { const y = 0.61 + (i * 0.0097) % 0.39; g.fillStyle = `rgba(255,214,150,${0.35 - (y - 0.6) * 0.6})`; g.fillRect(W * (0.62 + Math.sin(i * 7 + t) * 0.08 * (y * 2)), H * y, W * 0.05, 2); } const bx = (t * 0.02 % 1.3 - 0.15) * W; g.fillStyle = '#20242e'; g.beginPath(); g.moveTo(bx, H * 0.70); g.lineTo(bx + W * 0.09, H * 0.70); g.lineTo(bx + W * 0.075, H * 0.735); g.lineTo(bx + W * 0.015, H * 0.735); g.fill(); g.fillStyle = '#f6efe0'; g.beginPath(); g.moveTo(bx + W * 0.045, H * 0.56); g.lineTo(bx + W * 0.045, H * 0.69); g.lineTo(bx + W * 0.085, H * 0.69); g.fill(); } },
  { name: '3 CARTOONS', draw(g, W, H, t) {
    g.fillStyle = '#7ed0f0'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { const x = ((i * 0.4 + t * 0.03) % 1.2 - 0.1) * W; g.beginPath(); g.arc(x, H * 0.2, H * 0.06, 0, TAU); g.arc(x + H * 0.07, H * 0.18, H * 0.08, 0, TAU); g.arc(x + H * 0.15, H * 0.2, H * 0.06, 0, TAU); g.fill(); } g.fillStyle = '#6cc04a'; g.fillRect(0, H * 0.72, W, H);
    const b = Math.abs(Math.sin(t * 4)), x = W * (0.5 + 0.32 * Math.sin(t * 0.9)), y = H * (0.66 - 0.34 * b), sq = 1 + 0.22 * (1 - b) * (b < 0.25 ? 1 : 0); g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x, H * 0.78, H * 0.1, H * 0.02, 0, 0, TAU); g.fill(); g.fillStyle = '#f0a020'; g.fillRect(x - H * 0.1 * sq, y - H * 0.1 / sq, H * 0.2 * sq, H * 0.2 / sq); g.fillStyle = '#fff'; g.fillRect(x - H * 0.06, y - H * 0.05, H * 0.04, H * 0.05); g.fillRect(x + H * 0.02, y - H * 0.05, H * 0.04, H * 0.05); g.fillStyle = '#111'; g.fillRect(x - H * 0.045, y - H * 0.03, H * 0.02, H * 0.03); g.fillRect(x + H * 0.03, y - H * 0.03, H * 0.02, H * 0.03); g.fillRect(x - H * 0.05, y + H * 0.04, H * 0.1, H * 0.02); } },
  { name: '4 WEATHER', draw(g, W, H, t) { g.fillStyle = '#134a78'; g.fillRect(0, 0, W, H); g.fillStyle = '#4c9a52'; g.beginPath(); for (let i = 0; i < 30; i++) { const a = i / 30 * TAU, r = H * (0.3 + 0.07 * Math.sin(a * 5) + 0.03 * Math.sin(a * 11)); g.lineTo(W * 0.36 + Math.cos(a) * r * 1.2, H * 0.5 + Math.sin(a) * r); } g.fill(); [['21', 0.28, 0.4], ['17', 0.42, 0.55], ['24', 0.34, 0.7]].forEach(([n, x, y]) => { g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(W * x, H * y, H * 0.045, 0, TAU); g.fill(); txt(g, n, W * x + H * 0.06, H * y, H * 0.06, '#fff'); }); txt(g, 'TODAY', W * 0.66, H * 0.2, H * 0.08, '#fff'); ['MON', 'TUE', 'WED', 'THU'].forEach((d, i) => { g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(W * 0.64, H * (0.3 + i * 0.15), W * 0.32, H * 0.12); txt(g, d, W * 0.66, H * (0.36 + i * 0.15), H * 0.06, '#cfe6ff'); txt(g, `${18 + (i * 5) % 9}`, W * 0.93, H * (0.36 + i * 0.15), H * 0.06, '#ffe27a', 'right'); }); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.beginPath(); for (let x = 0; x < W * 0.6; x += 6) g.lineTo(x, H * (0.3 + 0.05 * Math.sin(x * 0.02 + t * 2))); g.stroke(); } },
  { name: '5 TEST CARD', draw(g, W, H, t) { ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * W / 7, 0, W / 7 + 1, H * 0.68); }); for (let i = 0; i < 12; i++) { const v = Math.round(i / 11 * 255); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * W / 12, H * 0.68, W / 12 + 1, H * 0.32); } g.fillStyle = '#111'; g.fillRect(W * 0.32, H * 0.78, W * 0.36, H * 0.13); txt(g, new Date().toLocaleTimeString(), W / 2, H * 0.848, H * 0.08, '#fff', 'center'); void t; } },
  { name: '6', draw(g, W, H) { snow(g, W, H); } },
];
function desktop(g, W, H, t, d) {
  const q = g.createLinearGradient(0, 0, W, H); q.addColorStop(0, '#123a5c'); q.addColorStop(1, '#3f8a8c'); g.fillStyle = q; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(0, H * 0.8); g.quadraticCurveTo(W * 0.5, H * 0.3, W, H * 0.7); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  [['#f0c04a', 'Files'], ['#4aa0f0', 'Mail'], ['#e0604a', 'Paint'], ['#6ac46a', 'Game']].forEach(([c, n], i) => { g.fillStyle = c; g.fillRect(W * 0.03, H * (0.05 + i * 0.17), H * 0.09, H * 0.08); txt(g, n, W * 0.03 + H * 0.045, H * (0.155 + i * 0.17), H * 0.032, '#fff', 'center', 'normal'); });
  const win = (x, y, w, h, title) => { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 4, y + 5, w, h); g.fillStyle = '#f3f4f6'; g.fillRect(x, y, w, h); g.fillStyle = '#2b3440'; g.fillRect(x, y, w, H * 0.055); txt(g, title, x + 8, y + H * 0.028, H * 0.034, '#fff', 'left', 'normal'); g.fillStyle = '#d9534a'; g.fillRect(x + w - H * 0.05, y + H * 0.012, H * 0.035, H * 0.03); };
  win(W * 0.2, H * 0.1, W * 0.5, H * 0.62, 'notes.txt'); const lines = (d.typed || 'Shopping list\n- crates (x40)\n- weld rods\n- one new sofa\n- another new sofa').split('\n').slice(-9); lines.forEach((l, i) => txt(g, l + (i === lines.length - 1 && t % 1 < 0.5 ? '|' : ''), W * 0.22, H * (0.2 + i * 0.055), H * 0.04, '#222', 'left', 'normal'));
  win(W * 0.56, H * 0.42, W * 0.38, H * 0.40, 'Monitor'); g.strokeStyle = '#2a9a5a'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 60; i++) g.lineTo(W * (0.58 + i * 0.0057), H * (0.70 - 0.09 * (0.5 + 0.5 * Math.sin(i * 0.4 + t * 3) * Math.sin(i * 0.13 + t)))); g.stroke();
  g.fillStyle = '#141a22'; g.fillRect(0, H * 0.94, W, H * 0.06); g.fillStyle = '#4aa0f0'; g.fillRect(W * 0.008, H * 0.95, H * 0.04, H * 0.04); txt(g, new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), W * 0.985, H * 0.97, H * 0.036, '#fff', 'right', 'normal');
  const mx = W * (0.5 + 0.3 * Math.sin(t * 0.7)), my = H * (0.5 + 0.25 * Math.sin(t * 0.9 + 1)); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1; g.beginPath(); g.moveTo(mx, my); g.lineTo(mx, my + H * 0.05); g.lineTo(mx + H * 0.014, my + H * 0.037); g.lineTo(mx + H * 0.034, my + H * 0.036); g.closePath(); g.fill(); g.stroke();
}
function dash(g, W, H, t, sel, tray = 'Open Tray') {
  const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, '#eef2ea'); q.addColorStop(1, '#b7c9a4'); g.fillStyle = q; g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(110,170,40,.35)'; g.lineWidth = H * 0.012; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(W * 1.02, H * 0.5, H * (0.4 + i * 0.16 + 0.02 * Math.sin(t + i)), 0, TAU); g.stroke(); }
  txt(g, 'games      media      system', W * 0.06, H * 0.11, H * 0.062, '#5b6a48'); ['Star Runner', tray, 'Video Player', 'Settings'].forEach((n, i) => { const on = i === sel; g.fillStyle = on ? '#76b82a' : 'rgba(255,255,255,.75)'; g.fillRect(W * (on ? 0.05 : 0.06), H * (0.22 + i * 0.16), W * (on ? 0.52 : 0.48), H * 0.13); txt(g, n, W * 0.09, H * (0.285 + i * 0.16), H * 0.06, on ? '#fff' : '#3c4632'); }); txt(g, 'XBOX 360', W * 0.94, H * 0.92, H * 0.06, '#5b8a1e', 'right'); txt(g, new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), W * 0.94, H * 0.11, H * 0.055, '#5b6a48', 'right');
}
/** One-button game: keep running, jump the crates. */
export class Runner {
  constructor() { this.reset(); this.best = 0; }
  reset() { this.y = 0; this.vy = 0; this.ob = [1.4, 2.1, 3.0]; this.t = 0; this.score = 0; this.over = 0; this.sp = 0.62; this.auto = true; this.title ||= 'STAR RUNNER'; }
  press() { if (this.over > 0.6) { this.reset(); this.auto = false; return; } this.auto = false; if (this.y <= 0.001) this.vy = 1.75; }
  update(dt) {
    this.t += dt; if (this.over) { this.over += dt; if (this.over > 5) this.reset(); return; }
    this.sp += dt * 0.012; this.vy -= 5.2 * dt; this.y = Math.max(0, this.y + this.vy * dt); if (!this.y && this.vy < 0) this.vy = 0; this.score += dt * 10;
    this.ob = this.ob.map((o) => o - dt * this.sp); if (this.ob[0] < -0.1) { this.ob.shift(); this.ob.push(this.ob[this.ob.length - 1] + rand(0.55, 1.05)); }
    for (const o of this.ob) { const d = o - 0.2; if (this.auto && d > 0.03 && d < 0.10 && this.y <= 0.001) this.vy = 1.75; if (Math.abs(d) < 0.045 && this.y < 0.105) { this.over = 0.01; this.best = Math.max(this.best, Math.floor(this.score)); } }
  }
  draw(g, W, H) {
    g.fillStyle = '#0a0a24'; g.fillRect(0, 0, W, H); for (let i = 0; i < 40; i++) { const x = ((i * 0.137 - this.t * 0.03 * (1 + i % 3)) % 1 + 1) % 1; g.fillStyle = i % 3 ? '#8a8ad0' : '#fff'; g.fillRect(x * W, (i * 0.0731 % 0.6) * H, 2, 2); }
    if (this.city) for (let k = 0; k < 2; k++) for (let i = 0; i < 11; i++) { const x = ((i / 9 - this.t * (0.05 + k * 0.10)) % 1.22 + 1.22) % 1.22 - 0.12, h = 0.16 + ((i * 7 + k * 3) % 5) * 0.055 - k * 0.05; g.fillStyle = k ? '#2c1c52' : '#1b1440'; g.fillRect(x * W, H * (0.78 - h), W * 0.10, H * h); g.fillStyle = '#ffb04a'; for (let q = 0; q < 6; q++) if ((q * 5 + i * 3 + k) % 4) g.fillRect((x + 0.018 + (q % 3) * 0.026) * W, H * (0.80 - h + Math.floor(q / 3) * 0.045), W * 0.010, H * 0.016); }
    g.fillStyle = '#d8308a'; for (let i = 0; i < 12; i++) { const x = ((i / 10 - this.t * this.sp * 0.5) % 1.2 + 1.2) % 1.2 - 0.1; g.fillRect(x * W, H * 0.8, W * 0.05, H * 0.012); } g.fillStyle = '#28d0e8'; g.fillRect(0, H * 0.78, W, H * 0.012);
    for (const o of this.ob) { g.fillStyle = '#e0953a'; g.fillRect((o - 0.03) * W, H * 0.68, W * 0.06, H * 0.10); g.strokeStyle = '#7a4416'; g.lineWidth = 2; g.strokeRect((o - 0.03) * W, H * 0.68, W * 0.06, H * 0.10); }
    const y = H * (0.78 - this.y), x = W * 0.2, f = Math.sin(this.t * 18) * (this.y ? 0 : 1); g.fillStyle = '#ffe14a'; g.fillRect(x - W * 0.018, y - H * 0.13, W * 0.036, H * 0.09); g.fillStyle = '#fff'; g.fillRect(x - W * 0.014, y - H * 0.17, W * 0.03, H * 0.045); g.fillStyle = '#3a6af0'; g.fillRect(x - W * 0.016 + f * W * 0.008, y - H * 0.045, W * 0.012, H * 0.045); g.fillRect(x + W * 0.004 - f * W * 0.008, y - H * 0.045, W * 0.012, H * 0.045);
    txt(g, `SCORE ${Math.floor(this.score)}`, W * 0.03, H * 0.07, H * 0.065, '#fff'); txt(g, `BEST ${this.best}`, W * 0.97, H * 0.07, H * 0.065, '#ffe14a', 'right'); if (this.over) { txt(g, 'GAME OVER', W / 2, H * 0.4, H * 0.14, '#ff4a4a', 'center'); txt(g, 'USE TO PLAY AGAIN', W / 2, H * 0.53, H * 0.06, '#fff', 'center'); } else if (this.auto) { txt(g, this.title, W / 2, H * 0.3, H * 0.13, '#28d0e8', 'center'); if (this.t % 1 < 0.6) txt(g, 'USE TO PLAY', W / 2, H * 0.43, H * 0.06, '#fff', 'center'); }
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Device base                                                                                 */
/* ------------------------------------------------------------------------------------------ */

// moving parts and controls potted against water, so that boats and pumps can be built
const SEALED = new Set(['recorder', 'motor', 'piston', 'thruster', 'button', 'switch', 'battery', 'timer', 'sensor', 'sleeve', 'washer', 'art']);
/** Switch a television that is on over to the console that was just started. */
const SCREENS = new Set(['tv', 'monitor']), SOURCES = new Set(['xbox', 'ps2', 'pc']);
/** Which way round a picture cable runs: [source, screen], or null if it is not one. */
export const pictureLink = (a, b) => (!a || !b || (a.kind === 'pc' && b.kind === 'tv') || (b.kind === 'pc' && a.kind === 'tv') ? null : SOURCES.has(a.kind) && SCREENS.has(b.kind) ? [a, b] : SOURCES.has(b.kind) && SCREENS.has(a.kind) ? [b, a] : null);
export function consolePicture(d) {
  const w = d.linked(SCREENS); if (w) return w.feed(d); const tv = d.near('tv', 5); if (tv && tv.on) return tv.feed(d); const m = d.near('monitor', 3); if (m && m.on && !(m.host && m.host.on) && !m.linked(SOURCES)) m.feed(d);
}

const CONSOLES = new Set(['xbox', 'ps2']), NONE = [];

/** Things with no supply of their own that can arc: signals, clockwork, a clock's one small cell. */
const TAME = new Set(['recorder', 'keyboard', 'remote', 'button', 'switch', 'timer', 'sensor', 'clock', 'sleeve', 'art', 'music', 'piston', 'toaster']);
/** Lithium cells: hurt one badly enough and it vents, whether the machine is on or not. */
const LITHIUM = new Set(['laptop', 'mac']);
export class Device {
  constructor(sys, prop) { this.sys = sys; this.g = sys.game; this.prop = prop; this.on = false; this.dead = false; this.kids = []; this.t = 0; this.smoke = 0; this.power = 0; this.health = 1; this.lost = new Set(); }
  get pos() { return this.prop.group.position; }
  /** Current is flowing in it. */
  get powered() { return this.on && !TAME.has(this.kind); }
  /** A cut or crushed lithium cell: thick smoke, a few seconds of flame, sparks. */
  vent() { if (this.vented) return; this.vented = true; this.burn = 3; const p = this.pos; this.noise('highpass', 3200, 0.8, 0.9, 0.7); this.zap(10); this.g.destruction.fire(p, V(0, 1, 0), 0.5); this.kill(); }
  cell(piece, W) { if (LITHIUM.has(this.kind) && this.prop.meta.pieces.battery && (piece || '').startsWith('battery') && W.E > (W.tool === 'bullet' || W.tool === 'edge' || W.tool === 'claw' ? 45 : 260)) this.vent(); }
  get out() { return this.on && !this.dead ? 1 : 0; }
  world(x, y, z, o = V()) { const d = this.prop.dmg; o.set(x, y, z); if (d) o.sub(d.off); return o.applyQuaternion(this.prop.group.quaternion).add(this.pos); }
  meshes(piece) { return this.prop.group.children.filter((o) => o.isMesh && (o.userData.piece === piece || (o.userData.full || '').endsWith('@' + piece))); }
  /** Give one named piece its own material. */
  skin(piece, key, mat) { const c = (this.prop.custom ||= {}); c[key + '@' + piece] = mat; for (const o of this.prop.group.children) if (o.userData.piece === piece && o.userData.matKey === key) { o.material = mat; o.userData.full = key + '@' + piece; } return mat; }
  led(piece, color = '#3aff6a', key = 'led_btn') { const m = assetMaterial(key).clone(); m.emissive = new THREE.Color(color); m.emissiveIntensity = 0; m.side = THREE.DoubleSide; return this.skin(piece, key, m); }
  /** Turn a piece about an axis through c (asset space). */
  turn(piece, c, axis, a) { const off = this.prop.dmg ? this.prop.dmg.off : V(), p = _a.set(...c).sub(off); _q.setFromAxisAngle(axis, a); for (const m of this.meshes(piece)) { m.quaternion.copy(_q); m.position.copy(p).sub(_b.copy(p).applyQuaternion(_q)); } }
  shift(piece, x, y, z) { for (const m of this.meshes(piece)) m.position.set(x, y, z); }
  /** Middle of a named piece in the model's own space. */
  centre(piece) { const b = new THREE.Box3(), o = V(); let n = 0; for (const m of this.meshes(piece)) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox); n++; } return n ? b.getCenter(o).add(this.prop.dmg ? this.prop.dmg.off : _c.set(0, 0, 0)) : null; }
  /** The games console a screen would show: one that is on wins over one that is only near. */
  console(r) { const w = this.linked(CONSOLES); if (w) return w; const a = [this.near('xbox', r), this.near('ps2', r)].filter((d) => d && !d.linked(SCREENS)); return a.find((d) => d.on) || a[0] || null; }
  /** The machine of one of these kinds at the other end of a picture cable; one that is on goes first. */
  linked(kinds) { let b = null; for (const w of this.sys.wires) if (w.av) { const o = w.a.dev === this ? w.b.dev : w.b.dev === this ? w.a.dev : null; if (o && !o.dead && kinds.has(o.kind) && (!b || (o.on && !b.on))) b = o; } return b; }
  /** Where a console's picture goes. */
  screen() { const w = this.linked(SCREENS); if (w) return w; const tv = this.near('tv', 5), m = this.near('monitor', 3); return tv && tv.on ? tv : m && m.on ? m : tv || m; }
  get trays() { return this.drives || (this.drive ? [this.drive] : NONE); }
  onTray(point) { if (!this.trays.length) return false; const p = point.clone().sub(this.pos).applyQuaternion(_q.copy(this.prop.group.quaternion).invert()); if (this.prop.dmg) p.add(this.prop.dmg.off); return this.trays.some((t) => t.onFlap(p)); }
  onDisc() {}
  near(kind, r) { let b = null, bd = r; for (const d of this.sys.list) if (d.kind === kind && !d.dead) { const l = d.pos.distanceTo(this.pos); if (l < bd) { bd = l; b = d; } } return b; }
  child(kind, local, quat = null) {
    const p = this.world(...local), q = this.prop.group.quaternion.clone(); if (quat) q.multiply(quat);
    const k = this.g.map.addProp(kind, p.x, p.y, p.z, 0, true, q); if (!k) return null; k.devPart = this; k.asChild = true; this.kids.push(k); return k;
  }
  sound(...a) { if (this.g.audio.ready) this.g.audio.tone(this.pos, ...a); }
  noise(...a) { if (this.g.audio.ready) this.g.audio.noiseHit(this.pos, ...a); }
  toggle(v = !this.on) { if (this.dead) { this.noise('highpass', 3000, 1, 0.15, 0.02); return; } if (v === this.on) return; this.on = v; this.noise('bandpass', 2600, 3, 0.35, 0.02); this.onToggle(v); }
  onToggle() {}
  use() { this.toggle(); }
  label() { return this.dead ? null : (this.on ? 'Turn off' : 'Turn on'); }
  signal(v) { this.toggle(!!v); }
  update() {}
  onHit() { return false; }
  onKnock(E) { if (this.lid) this.lid.jolt(E); if (E > 260) this.hurt(E / 1500); }
  /** A loose contact: the power drops out for a moment and comes back. */
  falter() { if (this.dead || !this.on || this.faint) return; this.faint = rand(0.12, 0.7); this.onToggle(false); this.zap(3); this.noise('bandpass', 3200, 4, 0.3, 0.03); }
  hurt(k) { this.health -= k; if (this.health <= 0) this.kill(); }
  onBreak(lost) { for (const p of lost) this.lost.add(p.replace(/\*+$/, '')); for (const t of this.trays) t.check(); if ((this.vital || ['mainboard', 'powerboard', 'board0', 'chassis']).some((v) => this.lost.has(v))) this.kill(); }
  /** Broken for good. Only a machine with the power on sparks and smokes; one that is off just breaks. */
  kill(boom = 0.4) { if (this.dead) return; const was = this.powered; this.on = false; this.dead = true; this.onToggle(false); this.smoke = was && !this.lid ? 2 + boom * 2 : 0; if (was) { this.zap(this.lid ? 4 : 12); if (!this.lid) this.g.destruction.puff(this.pos, 4); if (this.kind === 'generator' || this.kind === 'stove') this.g.destruction.fire(this.pos, V(0, 1, 0), boom); } }
  /** Water gets in: live circuits arc and burn out at once, switched off ones fail a little later. */
  soak(dt) {
    const p = this.pos, f = this.prop.floater, low = p.y - (f ? f.half * 0.35 : 0); if (this.dead || SEALED.has(this.kind) || !this.g.map.inWaterVolume(p.x, low, p.z)) { this.wet = Math.max(0, (this.wet || 0) - dt * 0.2); return; }
    const first = !this.wet; this.wet = (this.wet || 0) + dt; if (this.on) { if (first) { this.zap(16); this.noise('highpass', 2600, 0.7, 0.8, 0.22); this.sound('sawtooth', 120, 48, 0.25, 0.35); } else if (Math.random() < dt * 14) this.zap(6); if (this.wet > 0.7) this.drown(true); } else if (this.wet > 3.5) this.drown(false);
  }
  drown(live) {
    if (this.dead) return; if (live) { this.zap(22); this.noise('bandpass', 700, 0.8, 0.9, 0.3); this.sound('square', 90, 30, 0.2, 0.25); } this.on = false; this.dead = true; this.drowned = true; this.health = 0; this.onToggle(false); this.smoke = 0; this.bub = 6; if (this.ledm) this.ledm.emissiveIntensity = 0; if (this.sys.eye.distanceTo(this.pos) < 14) this.g.ui.toast(`${this.prop.meta.name}: water damage`);
  }
  zap(n) { const W = { world: this.pos.clone(), wn: V(0, 1, 0) }; this.g.destruction.electrics(W, n); }
  tick(dt) {
    this.t += dt; if (this.faint) { this.faint -= dt; if (this.faint <= 0) { this.faint = 0; if (this.on && !this.dead) this.onToggle(true); } } if (this.smoke > 0) { this.smoke -= dt; if (Math.random() < dt * 7) { const p = this.pos; this.g.fx.smoke.spawn({ x: p.x + rand(-0.1, 0.1), y: p.y + 0.1, z: p.z + rand(-0.1, 0.1), vx: rand(-0.1, 0.1), vy: rand(0.4, 0.9), vz: rand(-0.1, 0.1), life: rand(1.5, 3), s0: 0.08, s1: rand(0.4, 0.8), a0: 0.42, a1: 0, color: [0.24, 0.23, 0.22], drag: 0.8, grav: -0.3, rotV: rand(-0.5, 0.5) }); } }
    if (this.burn > 0) { this.burn -= dt; const p = this.pos; if (Math.random() < dt * 16) this.g.fx.fire.spawn({ x: p.x + rand(-0.05, 0.05), y: p.y + 0.02, z: p.z + rand(-0.05, 0.05), vx: rand(-0.1, 0.1), vy: rand(0.4, 1), vz: rand(-0.1, 0.1), life: rand(0.2, 0.45), s0: 0.04, s1: 0.14, a0: 0.9, a1: 0, color: [1, 0.6, 0.25], drag: 1.5, grav: -1, rotV: rand(-2, 2) }); if (Math.random() < dt * 8) this.g.destruction.puff(p, 1); }
    if (this.bub > 0) { this.bub -= dt; if (Math.random() < dt * 9) { const p = this.pos; this.g.fx.splash.spawn({ x: p.x + rand(-0.12, 0.12), y: p.y + 0.05, z: p.z + rand(-0.12, 0.12), vx: 0, vy: rand(0.4, 0.8), vz: 0, life: rand(0.5, 1), s0: 0.015, s1: 0.04, a0: 0.7, a1: 0.2, color: [0.85, 0.95, 1], drag: 0.5, grav: -0.5 }); } }
    if (this.lid) this.lid.tick(dt); this.soak(dt); this.update(dt);
  }
  dispose() { for (const k of this.kids.splice(0)) if (this.g.map.props.includes(k)) { k.devPart = null; this.g.map.removeProp(k); } this.sys.detach(this); }
}

/** Anything with a flat panel or a picture tube. */
export class ScreenDevice extends Device {
  constructor(sys, prop, { piece = 'lcd', key = 'lcd_panel', res = [512, 330], fps = 12 } = {}) {
    super(sys, prop); const k = sys.game.isMobile ? 0.75 : 1; this.piece = piece; this.scr = new Screen(Math.round(res[0] * k), Math.round(res[1] * k), piece === 'tube' ? '#141b19' : '#0a0d11'); this.fps = fps; this.skin(piece, key, this.scr.mat); this.fr = 0; this.warm = 0; if (piece !== 'tube') { this.nFront = this.facing(); if (this.nFront) this.scr.front(this.nFront); }
    prop.custom[key + '@' + piece] = this.scr.mat; this.ledm = prop.meta.pieces.power ? this.led('power', '#3aff6a') : null; if (this.ledm) { this.ledm.emissive.set('#ff3a2a'); this.ledm.emissiveIntensity = 1; }
  }
  /** Which way the panel looks: the way most of its forward surface points. */
  facing() { let best = null, most = 0; const L = new Map(), a = V(), b = V(), c = V(); for (const m of this.meshes(this.piece)) { const P = m.geometry.attributes.position, I = m.geometry.index, n = I ? I.count : P.count, at = (i) => (I ? I.getX(i) : i); for (let i = 0; i + 2 < n; i += 3) { a.fromBufferAttribute(P, at(i)); b.fromBufferAttribute(P, at(i + 1)).sub(a); c.fromBufferAttribute(P, at(i + 2)).sub(a); b.cross(c); const A = b.length(); if (A < 1e-9 || b.z <= 0) continue; b.divideScalar(A); const k = `${Math.round(b.x * 9)},${Math.round(b.y * 9)},${Math.round(b.z * 9)}`, e = L.get(k) || { n: b.clone(), A: 0 }; e.A += A; L.set(k, e); if (e.A > most) { most = e.A; best = e.n; } } } return best; }
  /** The lid has been folded: the panel looks another way now. */
  face(M) { if (this.nFront) this.scr.front(V().copy(this.nFront).transformDirection(M)); }
  onToggle(v) { this.warm = 0; if (this.ledm) { this.ledm.emissive.set(v ? '#3aff6a' : '#ff3a2a'); this.ledm.emissiveIntensity = this.dead ? 0 : 1.2; } if (!v) this.scr.power(false); }
  uv(W) { if (this.lid && this.box) W = { ...W, at: this.lid.flat(W.at) }; let b = null; const ms = W.D.members.filter((m) => (m.piece || '').startsWith(this.piece) || m.piece === 'polarizer'); for (const m of ms) if (!b || m.diag > b.diag) b = m; if (!this.box) { if (!b) return [0.5, 0.5]; this.box = [b.lo.slice(), b.hi.slice()]; } const [lo, hi] = this.box; return [(W.at.x - lo[0]) / (hi[0] - lo[0]), (W.at.y - lo[1]) / Math.max(1e-4, hi[1] - lo[1])]; }
  onHit(piece, W) { this.cell(piece, W); if (this.lid) this.lid.struck(piece, W); if (this.piece !== 'tube' && (piece === 'polarizer' || (piece || '').startsWith('lcd')) && !(W.deep && piece === 'polarizer')) { if (!this.cT || this.t - this.cT > 0.05) { this.cT = this.t; const [u, v] = this.uv(W); this.scr.damage(u, v, clamp(W.E / 130, 0.35, 2)); this.wear = (this.wear || 0) + W.E; if (this.wear > 230) this.dim = true; if (this.wear > 420) { this.gone = true; this.kill(0.2); } } } return false; }
  onBreak(lost, left) {
    super.onBreak(lost, left); const has = left.some((p) => p.startsWith(this.piece));
    if (!has || (this.piece === 'tube' && this.prop.dmg.boom)) { this.gone = true; this.kill(1); }
    if (['ledstrip', 'lightguide'].some((p) => this.lost.has(p))) this.dim = true;
  }
  update(dt) {
    if (!this.on) return; if (this.lid && this.lid.shut) { this.scr.power(false); this.warm = 0; return; } this.warm = Math.min(1, this.warm + dt * (this.piece === 'tube' ? 0.8 : 1.6)); this.fr -= dt; const far = this.sys.eye.distanceTo(this.pos); if (this.fr > 0 || far > 26) return; this.fr = 1 / (this.fps * (far > 9 ? 0.4 : 1));
    this.scr.power(true, (this.dim ? 0.16 : 1.05) * (this.warm < 0.15 ? 0 : this.warm)); const D = this.g.desk; if (D && D.dev === this && D.cover && !this.os12()) return; if (this.paint(this.scr.ctx, this.scr.W, this.scr.H, this.t) === false) return; this.scr.present(this.lost.has('polarizer') && this.piece === 'lcd');
  }
  paint() {}
  /** Where the picture is, in the prop's own frame: middle, right, up, out of the glass, width and height. Worked out from the way the picture is laid over the panel. */
  panel() {
    const t = performance.now(); if (this.pnl && t - this.pnl.at < 400) return this.pnl; const S = new Float64Array(20), p = V(), n = this.lid && this.lid.shut ? null : this.nFront, a = V(), b = V(), c = V(); let N = 0; for (const m of this.meshes(this.piece)) {
      const g = m.geometry, P = g.attributes.position, U = g.attributes.uv, I = g.index, k = I ? I.count : P.count; if (!U) continue; m.updateMatrix(); for (let i = 0; i + 2 < k; i += 3) { const e = [0, 1, 2].map((j) => (I ? I.getX(i + j) : i + j)); a.fromBufferAttribute(P, e[0]); b.fromBufferAttribute(P, e[1]).sub(a); c.fromBufferAttribute(P, e[2]).sub(a); b.cross(c); const A = b.length(); if (A < 1e-10 || (n ? b.dot(this.scr.fr ? this.scr.fr.value : n) / A < 0.6 : b.z / A < 0.3)) continue; for (const j of e) { p.fromBufferAttribute(P, j).applyMatrix4(m.matrix); const u = U.getX(j), v = U.getY(j); N += A; const w = [1, u, v]; for (let x = 0; x < 3; x++) { for (let y = 0; y < 3; y++) S[x * 3 + y] += A * w[x] * w[y]; S[9 + x] += A * w[x] * p.x; S[12 + x] += A * w[x] * p.y; S[15 + x] += A * w[x] * p.z; } } }
    }
    if (!N) return this.pnl || null; const M = new THREE.Matrix3().set(S[0], S[1], S[2], S[3], S[4], S[5], S[6], S[7], S[8]); if (Math.abs(M.determinant()) < 1e-30) return this.pnl || null; M.invert(); const R = [9, 12, 15].map((o) => V(S[o], S[o + 1], S[o + 2]).applyMatrix3(M)), O = V(R[0].x, R[1].x, R[2].x), X = V(R[0].y, R[1].y, R[2].y), Y = V(R[0].z, R[1].z, R[2].z), w = X.length(), h = Y.length(); if (!(w > 0.02 && h > 0.02)) return this.pnl || null;
    return this.pnl = { at: t, c: O.addScaledVector(X, 0.5).addScaledVector(Y, 0.5), x: X.divideScalar(w), y: Y.divideScalar(h), n: V().crossVectors(X, Y).normalize(), w, h };
  }
  /** A place on the prop as a place on the picture: 0, 0 is its top left corner. */
  onPanel(l) { const P = this.panel(); if (!P || !l) return null; _a.copy(l).sub(P.c); return Math.abs(_a.dot(P.n)) > 0.05 ? null : [_a.dot(P.x) / P.w + 0.5, 0.5 - _a.dot(P.y) / P.h]; }
  looksAt(l) { const q = this.onPanel(l); return !!q && q[0] > -0.02 && q[0] < 1.02 && q[1] > -0.03 && q[1] < 1.03; }
  /** The same picture again, as sharp as wanted. */
  glass(g, w, h) { const W = this.scr.W / (this.g.isMobile ? 0.75 : 1), H = this.scr.H / (this.g.isMobile ? 0.75 : 1); g.save(); g.setTransform(w / W, 0, 0, h / H, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); this.paint(g, W, H, this.t); g.restore(); }
  /** The new desktop on this screen, if that is what it shows. */
  os12() { return null; }
  /** Put it on the panel. False when nothing on it has changed. */
  show12(os, g, W, H) { const D = this.g.desk; if (D && D.dev && D.os === os && D.drew) { if (this.saw === 'd' + D.drew) return false; this.saw = 'd' + D.drew; g.drawImage(D.cv, 0, 0, W, H); return true; } if (!os.busy && this.saw === os.pic) return false; if (os.busy) os.pic = (os.pic || 0) + 1; os.paint(g, W, H); this.saw = os.pic; return true; }
  dispose() { super.dispose(); this.scr.dispose(); }
}
/** The desktop of one machine, made the first time it is needed. */
const OS = (d) => d._os || (d.g.makeOS ? (d._os = d.g.makeOS(d)) : null);

class TV extends ScreenDevice {
  constructor(s, p, crt) { super(s, p, crt ? { piece: 'tube', key: 'crt_glass', res: [360, 300], fps: 15 } : { res: [640, 372], fps: 12 }); this.kind = 'tv'; this.ch = Math.floor(Math.random() * 4); this.vital = ['mainboard', 'powerboard', 'chassis', 'tube']; this.osd = 0; this.crt = crt; }
  use() { if (this.dead) return this.toggle(); if (!this.on) { this.toggle(true); if (this.crt) this.sound('sine', 15000, 9000, 0.01, 0.3); return; } const n = CHANNELS.length + (this.console(5) ? 1 : 0); this.ch++; this.osd = 2; if (this.ch >= n) { this.ch = 0; this.toggle(false); } else this.noise('highpass', 2400, 0.7, 0.12, 0.10); }
  label() { return this.dead ? null : this.on ? 'Next channel' : 'Turn on'; }
  onToggle(v) { super.onToggle(v); this.osd = 2; const x = this.console(5); if (v && x && (x.on || this.linked(CONSOLES))) this.ch = CHANNELS.length; }
  feed() { if (this.dead) return; if (!this.on) this.toggle(true); this.ch = CHANNELS.length; this.osd = 2; }
  source() { const x = this.console(5); return x && x.on && this.ch >= CHANNELS.length ? x : null; }
  paint(g, W, H, t) {
    const x = this.source(); this.osd -= 0.09;
    if (x) x.paint(g, W, H); else if (this.ch >= CHANNELS.length) { g.fillStyle = '#081a3a'; g.fillRect(0, 0, W, H); txt(g, 'AV   NO SIGNAL', W / 2, H / 2, H * 0.08, '#fff', 'center'); } else CHANNELS[this.ch].draw(g, W, H, t);
    if (this.osd > 0) txt(g, x || this.ch >= CHANNELS.length ? 'AV' : CHANNELS[this.ch].name, W * 0.96, H * 0.08, H * 0.08, '#6aff6a', 'right');
    if (this.crt) { g.fillStyle = 'rgba(0,0,0,.20)'; for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1); if (Math.random() < 0.10) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, (t * 90) % H, W, 6); } }
    if (this.g.audio.ready && !x && Math.random() < 0.10 && this.sys.eye.distanceTo(this.pos) < 9) { if (this.ch === 5) this.noise('highpass', 1800, 0.5, 0.05, 0.12); else if (this.ch === 0) this.sound('triangle', rand(150, 230), rand(130, 200), 0.05, 0.10); else if (this.ch === 2) this.sound('square', pick([523, 659, 784, 880]), 500, 0.03, 0.09); }
  }
}
/** The office monitor: its own power and input buttons, and a desktop behind the glass. */
export class Monitor extends ScreenDevice {
  constructor(s, p, res = null) { const m = p.meta, smart = !res && NEW.has(p.kind) && Array.isArray(m.screen); super(s, p, { res: res || (smart ? [Math.round(576 * m.screen[0] / m.screen[1]), 576] : [640, 512]), fps: smart ? 14 : 11 }); this.kind = 'monitor'; this.host = null; this.vital = ['mainboard', 'powerboard']; this.smart = smart; this.xp = smart ? null : new XP(); this.src = 0; }
  /** The gaming screens show the new desktop: that of the PC beside them, or their own when there is none. An old screen at a new PC shows it as well. */
  os12() { return this.on && !this.src && !(this.noSig > 0) && this.sys.list.includes(this) ? this.o12 || null : null; }
  /** The tower next to it, running or not. */
  tower() { return this.host || this.near('pc', 4); }
  spot(l) { return this.smart ? '' : l && l.z > 0.015 && l.y < -0.030 && l.y > -0.062 ? (l.x > 0.168 ? 'power' : l.x > 0.112 && l.x < 0.142 ? 'input' : '') : ''; }
  /** The computer it shows: one on the end of a cable, else the nearest. Once shown, it stays the source. */
  findHost() { for (const w of this.sys.wires) { const o = w.a.dev === this ? w.b.dev : w.b.dev === this ? w.a.dev : null; if (o && o.kind === 'pc') return o; } if (this.host && this.sys.list.includes(this.host) && (this.host.dead || this.host.pos.distanceTo(this.pos) < 5)) return this.host; const n = this.near('pc', 4); return n && n.on ? n : null; }
  box360() { const x = this.console(3); return x && x.on ? x : null; }
  /** Show what a machine sends: its cable was plugged in, or it was switched on. */
  feed(d) { if (this.dead) return; if (!this.on) this.toggle(true); this.noSig = 0; this.src = CONSOLES.has(d.kind) ? 1 : 0; this.off0 = null; if (!this.src) this.host = d; }
  label(l) { if (this.dead) return null; if (!this.on) return 'Turn on'; const b = this.spot(l); if (b === 'power') return 'Turn off'; const x = this.box360(); if (b === 'input' && x) return 'Change input'; if (this.src) return 'Back to desktop'; if (x && this.off0 !== x) return 'Show ' + x.prop.meta.name; if (this.smart && !this.looksAt(l)) return 'Turn off'; if (this.os12()) return 'Use computer'; if (this.smart) return this.tower() ? 'Turn on the PC' : 'Turn off'; return this.xp.ready ? ['Start menu', 'My Computer', 'Notepad', 'Paint', 'Minesweeper', 'Media Player', 'Close'][this.xp.app] : 'Skip'; }
  use(l) { if (!this.on) return this.toggle(true); const b = this.spot(l); this.noise('bandpass', 3200, 3, 0.18, 0.015); if (b === 'power') return this.toggle(false); const x = this.box360(); if (b === 'input' && x) { this.src = this.src ? 0 : 1; this.off0 = this.src ? null : x; return; } if (this.src) { this.src = 0; this.off0 = x; return; } if (x && this.off0 !== x) { this.src = 1; return; } if (this.smart) { if (l && this.looksAt(l)) { if (this.os12()) return; const pc = this.tower(); if (pc && !pc.dead) { pc.toggle(true); return; } } return this.toggle(false); } if (this.os12()) return; this.xp.next(); }
  /** Whether pressing use here means sitting down at the computer. */
  sit(l) { const x = this.box360(); return this.on && !!this.os12() && !this.spot(l) && !(x && this.off0 !== x) && this.looksAt(l); }
  onToggle(v) { super.onToggle(v); this.saw = null; if (this._os) this._os.reset(); if (v) { if (this.xp) this.xp.reset(); this.src = this.linked(CONSOLES) || (this.box360() && !this.near('pc', 4)) ? 1 : 0; this.off0 = null; this.noSig = 0; this.ding = !!this.src; } }
  update(dt) {
    if (this.on) {
      const h = this.host = this.findHost(), gone = this.src ? !this.box360() && !!this.linked(CONSOLES) : !!h && (h.dead || (this.had === h && !h.on)); if (h && h.on) this.had = h; this.noSig = gone ? (this.noSig || 0) + dt : 0;
      // no picture any more: a box saying so, then it goes dark by itself
      if (this.noSig > 4.5) { this.noSig = 0; this.toggle(false); }
    }
    if (this.on) { const pc = this.tower(); this.o12 = pc ? (pc.on && pc.win) || null : this.smart ? OS(this) : null; if (this._os && this.o12 === this._os) this._os.update(dt); }
    if (this.on && this.xp) { this.xp.update(dt); if (this.o12) this.ding = true; if (!this.ding && this.xp.t > 4.7) { this.ding = true; if (!this.src) [[622, 0], [311, 0.18], [466, 0.36], [831, 0.60], [622, 0.95]].forEach(([f, d]) => { this.sound('sine', f, f, 0.08, 0.7, d); this.sound('triangle', f * 0.5, f * 0.5, 0.05, 0.9, d); }); } } super.update(dt); }
  lost0(g, W, H, t) { g.fillStyle = '#04060a'; g.fillRect(0, 0, W, H); const bx = W * (0.5 + 0.2 * Math.sin(t * 0.7)), by = H * (0.5 + 0.2 * Math.sin(t * 0.9)); g.fillStyle = '#c9ced6'; g.fillRect(bx - W * 0.19, by - H * 0.10, W * 0.38, H * 0.2); g.fillStyle = '#16305e'; g.fillRect(bx - W * 0.185, by - H * 0.093, W * 0.37, H * 0.186); txt(g, 'No Input Signal', bx, by - H * 0.025, H * 0.05, '#fff', 'center'); txt(g, 'Entering power save mode', bx, by + H * 0.042, H * 0.034, '#b8cbe8', 'center', 'normal'); }
  paint(g, W, H, t) { if (this.noSig > 0) { this.saw = null; return this.lost0(g, W, H, t); } const os = this.os12(); if (os) return this.show12(os, g, W, H); this.saw = null; const pc = this.host || this.near('pc', 4), x = this.src ? this.box360() : null; if (this.src && !x) { if (this.linked(CONSOLES)) return this.lost0(g, W, H, t); this.src = 0; } if (x) x.paint(g, W, H); else if (pc && pc.on && !pc.win && (pc.boot < 2.2 || pc.playing)) pc.paint(g, W, H); else if (this.xp) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.save(); g.translate(W * 0.014, H * 0.019); g.scale(0.972, 0.962); this.xp.paint(g, W, H); if (pc && pc.on && pc.over) pc.over(g, W, H, this.xp); g.restore(); } else { g.fillStyle = '#05070a'; g.fillRect(0, 0, W, H); const bx = W * (0.5 + 0.28 * Math.sin(t * 0.8)), by = H * (0.5 + 0.28 * Math.sin(t * 1.1)); g.fillStyle = '#17335c'; g.fillRect(bx - W * 0.17, by - H * 0.1, W * 0.34, H * 0.2); txt(g, 'NO SIGNAL', bx, by - H * 0.025, H * 0.055, '#fff', 'center'); txt(g, 'turn on the PC', bx, by + H * 0.045, H * 0.036, '#9fc0ea', 'center', 'normal'); } }
}
class PC extends Device {
  constructor(s, p) { super(s, p); this.kind = 'pc'; this.vital = ['mainboard', 'psu', 'cooler']; this.leds = [0, 1, 2].map((i) => this.led('fan' + i, ['#4ac8ff', '#a35cff', '#ff4ad8'][i])); this.pl = this.led('power', '#8ad8ff'); this.spin = 0; this.ang = 0; this.game = new Runner(); this.typed = ''; }
  onToggle(v) { this.boot = 0; this.pl.emissiveIntensity = v ? 1.4 : 0; if (this._os) this._os.reset(); if (v) this.sound('sine', 880, 880, 0.12, 0.09, 0.25); }
  /** Its desktop. */
  get win() { return OS(this); }
  /** Whoever hits a running computer gets a blue screen out of it. */
  bump(E) { if (this.on && !this.dead && this._os && E > 45) this._os.bang(E > 400 ? 'HAMMER_IS_NOT_A_DRIVER' : 'PLAYER_HIT_COMPUTER'); }
  onKnock(E) { super.onKnock(E); if (E > 150) this.bump(E); }
  onHit(p, W, c) { const r = super.onHit(p, W, c); this.bump(W.E); return r; }
  update(dt) {
    if (this.on && this._os) this._os.update(dt); this.boot = (this.boot || 0) + dt; this.spin += ((this.on ? 26 : 0) - this.spin) * Math.min(1, dt * 1.4); this.ang += this.spin * dt; if (this.spin > 0.1) for (let i = 0; i < 3; i++) if (!this.lost.has('fan' + i)) this.turn('fan' + i, [0, 0.125 - i * 0.130, 0.2120], _z, this.ang * (1 + i * 0.03));
    this.leds.forEach((m, i) => { m.emissiveIntensity = this.on ? 1.1 + 0.4 * Math.sin(this.t * 2 + i * 2) : 0; m.emissive.setHSL((this.t * 0.04 + i * 0.12) % 1, 0.9, 0.55); }); this.sys.hum(this, this.on, 118, 0.018); if (this.on && this.playing) this.game.update(dt);
  }
  use() { this.toggle(); }
  paint(g, W, H) { if (this.boot < 2.2) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); txt(g, 'VISTRO BIOS 2.11', W * 0.05, H * 0.1, H * 0.05, '#ddd', 'left', 'normal'); ['Memory test ... OK', 'Fans ... OK', 'Drive 0 ... OK', 'Starting desktop'].forEach((l, i) => { if (this.boot > 0.3 + i * 0.45) txt(g, l, W * 0.05, H * (0.2 + i * 0.07), H * 0.045, '#9ad89a', 'left', 'normal'); }); } else if (this.playing) this.game.draw(g, W, H); else desktop(g, W, H, this.t, this); }
}
class Laptop extends ScreenDevice {
  constructor(s, p) { super(s, p, { res: [768, 480], fps: 12 }); this.kind = 'laptop'; this.vital = ['mainboard', 'battery']; this.lid = new Lid(this, ['lid', 'polarizer', 'lcd', 'diffuser']); }
  label(l) { return this.lid.label(l) || (this.sit(l) ? 'Use computer' : super.label()); }
  use(l) { if (this.lid.use(l)) return; if (this.on && this.looksAt(l)) return; super.use(); }
  sit(l) { return this.on && !this.lid.shut && !this.lid.label(l) && this.looksAt(l); }
  os12() { return this.on && !this.lid.shut ? OS(this) : null; }
  onToggle(v) { super.onToggle(v); this.saw = null; if (this._os) this._os.reset(); }
  update(dt) { if (this.on && this._os) this._os.update(dt); super.update(dt); }
  paint(g, W, H, t) { const os = this.os12(); if (os) return this.show12(os, g, W, H); this.saw = null; desktop(g, W, H, t, this); }
}
class Xbox extends Device {
  constructor(s, p) { super(s, p); this.kind = 'xbox'; this.vital = ['mainboard', 'heatsink']; this.ring = this.led('ring', '#46e800', 'x_led'); this.sel = 0; this.game = new Runner(); this.drive = p.meta.disc ? new Drive(this, p.meta.disc) : null; this.disc = null; this.app = null; }
  label(l) { return this.dead && !this.red ? null : (!this.dead && this.drive && this.drive.label(l)) || (this.on ? (this.playing ? 'Jump' : this.app ? 'Dashboard' : 'Select') : 'Power on'); }
  use(l) {
    if (!this.dead && l && this.drive && this.drive.use(l)) return;
    if (!this.on) { this.toggle(true); return; }
    const tv = this.screen(); if (!tv || !tv.on) { this.toggle(false); return; }
    if (this.playing) { if (this.game.over > 1.5) { this.playing = false; return; } this.game.press(); this.sound('square', 420, 760, 0.05, 0.10); return; } if (this.app) { this.app = null; return; }
    this.sel = (this.sel + 1) % 4; if (this.sel === 1) this.run(false); this.sound('sine', 660, 880, 0.08, 0.07);
  }
  /** Start the game on the disc, or the small one that lives on the hard drive. */
  run(disc) { this.playing = true; this.game.title = disc ? 'SKYLINE RUNNER' : 'STAR RUNNER'; this.game.city = disc; this.game.reset(); this.game.auto = disc; }
  start() { this.playing = false; this.app = null; this.snd = null; this.at = 0; if (this.disc === 'xbox') this.run(true); else if (this.disc) this.app = this.disc; }
  onDisc(k) { this.disc = k; if (this.on && this.boot > 2.4) this.start(); else if (!k) this.playing = false; }
  onToggle(v) { this.playing = false; this.app = null; this.sel = 0; this.boot = 0; this.began = false; if (v) { [330, 494, 660].forEach((f, i) => this.sound('sine', f, f * 1.01, 0.10, 0.7, i * 0.16)); consolePicture(this); } }
  kill(b) { const w = this.on; super.kill(b); this.red = w || this.red; }
  onKnock(E) { if (E > 110) this.hurt(E / 420); }
  update(dt) {
    this.boot = (this.boot || 0) + dt; this.at = (this.at || 0) + dt; if (this.drive) this.drive.tick(dt); const r = this.ring; if (this.red && !this.drowned) { r.emissive.set('#ff2a1a'); r.emissiveIntensity = this.t % 1.1 < 0.6 ? 1.8 : 0; } else { r.emissive.set('#46e800'); r.emissiveIntensity = this.on ? (this.boot < 2 ? 0.4 + 0.4 * Math.sin(this.boot * 9) : 0.95) : 0; }
    if (this.on && !this.began && this.boot > 2.4) { this.began = true; if (this.disc) this.start(); } this.sys.hum(this, this.on, 164, 0.022); if (this.playing) this.game.update(dt); else if (this.on && this.app) hear(this, this.app, this.at, dt);
  }
  paint(g, W, H) {
    if (this.boot < 2.4) { g.fillStyle = '#f2f5ee'; g.fillRect(0, 0, W, H); const k = this.boot / 2.4; g.strokeStyle = '#76b82a'; g.lineWidth = H * 0.03; g.beginPath(); g.arc(W / 2, H * 0.42, H * 0.17, -Math.PI / 2, -Math.PI / 2 + TAU * k); g.stroke(); txt(g, 'XBOX 360', W / 2, H * 0.75, H * 0.1, `rgba(80,110,40,${k})`, 'center'); return; }
    if (this.playing) return this.game.draw(g, W, H); if (this.app === 'movie') return movie(g, W, H, this.at); if (this.app === 'music') return visual(g, W, H, this.at);
    dash(g, W, H, this.t, this.sel, this.drive && this.drive.want ? 'Close Tray' : 'Open Tray'); if (this.app) { g.fillStyle = 'rgba(30,38,26,.92)'; g.fillRect(W * 0.2, H * 0.34, W * 0.6, H * 0.3); txt(g, 'Cannot read this disc', W / 2, H * 0.45, H * 0.065, '#fff', 'center'); txt(g, 'It is made for another machine.', W / 2, H * 0.55, H * 0.045, '#c8d8b8', 'center', 'normal'); }
  }
  dispose() { if (this.drive) this.drive.dispose(); super.dispose(); }
}
class Arcade extends ScreenDevice {
  constructor(s, p) { super(s, p, { piece: 'tube', key: 'crt_glass', res: [360, 276], fps: 24 }); this.kind = 'arcade'; this.vital = ['mainboard', 'tube', 'psu']; this.mq = this.led('marquee', '#fff0d0', 'lamp_glass'); this.game = new Runner(); this.toggle(true); }
  label() { return this.dead ? null : this.on ? (this.game.auto ? 'Play' : 'Jump') : 'Turn on'; }
  use() { if (!this.on) return this.toggle(true); this.game.press(); this.sound('square', 420, 800, 0.08, 0.10); }
  onToggle(v) { super.onToggle(v); this.mq.emissiveIntensity = v ? 0.7 : 0; }
  update(dt) { if (this.on) { const o = this.game.over; this.game.update(dt); if (!o && this.game.over && !this.game.auto) [400, 300, 200].forEach((f, i) => this.sound('square', f, f * 0.9, 0.08, 0.14, i * 0.14)); } super.update(dt); }
  paint(g, W, H) { this.game.draw(g, W, H); g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1); }
}

/* ------------------------------------------------------------------------------------------ */
/* Sound makers, lamps, small appliances                                                       */
/* ------------------------------------------------------------------------------------------ */

const SCALE = [0, 3, 5, 7, 10, 12, 15];
class Music extends Device {
  constructor(s, p) { super(s, p); this.kind = 'music'; this.vital = ['board0', 'crossover', 'magnet']; this.st = 0; this.n = 0; this.nx = 0; this.styles = [{ b: 0.24, r: 110 }, { b: 0.19, r: 98 }, { b: 0.30, r: 131 }]; }
  label() { return this.dead ? null : this.on ? 'Next station' : 'Turn on'; }
  use() { if (!this.on) { this.st = 0; return this.toggle(true); } this.st++; this.n = 0; this.noise('bandpass', 1800, 0.6, 0.2, 0.18); if (this.st >= 3) this.toggle(false); }
  onToggle() { this.nx = 0; this.n = 0; }
  update(dt) {
    if (!this.on) return; const S = this.styles[this.st % 3]; this.nx -= dt; this.beat = Math.max(0, (this.beat || 0) - dt * 7); if (this.lost.size === 0 && this.prop.kind === 'speaker') this.shift('woofer', 0, 0, this.beat * 0.007);
    if (this.nx > 0 || !this.g.audio.ready || this.sys.eye.distanceTo(this.pos) > 32) return; this.nx += S.b; const i = this.n++ % 16, bar = Math.floor(this.n / 16) % 4, root = S.r * [1, 0.794, 0.891, 1.189][bar], hurt = this.health < 0.6 ? rand(0.92, 1.08) : 1, v = 0.55;
    if (i % 4 === 0) { this.sound('sine', 150, 42, 0.7 * v, 0.16); this.beat = 1; } if (i % 8 === 4) this.noise('bandpass', 1900, 0.8, 0.4 * v, 0.10); if (i % 2 || this.st === 1) this.noise('highpass', 7000, 0.7, 0.12 * v, 0.03);
    if ([0, 3, 6, 8, 11, 14].includes(i)) this.sound('sawtooth', root / 2 * hurt, root / 2 * hurt, 0.18 * v, S.b * 1.3); const R = Math.sin((this.n * 12.9898 + this.st * 78.2) % 6.28) * 43758.5, k = R - Math.floor(R); if (k > 0.42) { const f = root * 2 * Math.pow(2, SCALE[Math.floor(k * 97) % 7] / 12) * hurt; this.sound(this.st === 2 ? 'triangle' : 'square', f, f, 0.07 * v, S.b * 1.6); }
  }
}
class Lamp extends Device {
  constructor(s, p) { super(s, p); this.kind = 'light'; this.on = !!(p.light && p.light.on); this.vital = ['bulb', 'dome', 'board0']; }
  onToggle(v) { if (this.prop.light) this.prop.light.on = v; for (const o of this.prop.group.children) if (o.userData.matKey === 'bulb') o.material = v ? assetMaterial('bulb') : this.sys.offBulb; }
  onHit(piece, W, c) { if (c && c.key === 'bulb') this.kill(0.1); return false; }
}
class Fan extends Device {
  constructor(s, p) { super(s, p); this.kind = 'fan'; this.vital = ['motor', 'blades']; this.w = 0; this.a = 0; }
  update(dt) {
    this.w += ((this.on ? 34 : 0) - this.w) * Math.min(1, dt * 1.2); this.a += this.w * dt; if (this.w < 0.1) return; if (!this.lost.has('blades')) this.turn('blades', [0, 0.03, 0.044], _z, -this.a); this.sys.hum(this, this.w > 6, 96, 0.03);
    // moving air pushes light things in front
    if (this.w > 15) { const f = _c.set(0, 0, 1).applyQuaternion(this.prop.group.quaternion).clone(); for (const q of this.g.map.props) { if (q === this.prop || q.body.isFixed() || q.asChild) continue; const d = _a.copy(q.group.position).sub(this.pos), l = d.dot(f); if (l < 0.1 || l > 3.2) continue; const m = q.body.mass(); if (m > 6 || d.addScaledVector(f, -l).length() > 0.25 + l * 0.22) continue; q.body.applyImpulse({ x: f.x * dt * 1.4 / (1 + l), y: f.y * dt * 1.4, z: f.z * dt * 1.4 / (1 + l) }, true); }
      for (const s2 of this.g.sheets ? this.g.sheets.list : []) { const d = s2.center(_a).sub(this.pos), l = d.dot(f); if (l > 0.05 && l < 3 && d.addScaledVector(f, -l).length() < 0.5 + l * 0.2) { s2.wake(); for (const o of s2.O) o.addScaledVector(f, -dt * 0.05 / (0.6 + l)); } } }
  }
}
class Timed extends Device {      // microwave, toaster: runs for a while, then rings
  constructor(s, p, secs) { super(s, p); this.kind = 'timed'; this.secs = secs; if (p.meta.pieces && p.meta.pieces.elements) this.el = this.led('elements', '#ff5a1a'); this.vital = ['board0', 'elements', 'board']; }
  label() { return this.dead ? null : this.on ? 'Stop' : 'Start'; }
  onToggle(v) { this.left = this.secs; if (this.el) { this.el.emissiveIntensity = v ? 1.6 : 0; this.shift('lever', 0, v ? -0.07 : 0, 0); } }
  update(dt) { this.sys.hum(this, this.on && !this.el, 120, 0.035); if (!this.on) return; this.left -= dt; if (this.left <= 0) { this.toggle(false); if (this.el) { this.noise('bandpass', 1100, 1, 0.7, 0.06); this.prop.body.applyImpulse({ x: 0, y: this.prop.body.mass() * 0.7, z: 0 }, true); } else [0, 0.3, 0.6].forEach((d) => this.sound('sine', 1980, 1980, 0.25, 0.16, d)); } }
}
class Stove extends Device {
  constructor(s, p) { super(s, p); this.kind = 'stove'; }
  label() { return this.on ? 'Turn burners off' : 'Light the burners'; }
  onToggle(v) { if (v) { [0, 0.09, 0.18].forEach((d) => this.g.audio.ready && this.g.audio.noiseHit(this.pos, 'highpass', 5000, 1, 0.25, 0.015, { delay: d })); this.noise('lowpass', 500, 0.7, 0.3, 0.25, { delay: 0.25 }); } }
  update(dt) { if (!this.on || this.sys.eye.distanceTo(this.pos) > 18) return; for (const x of [-0.14, 0.14]) for (const z of [-0.13, 0.13]) if (Math.random() < dt * 26) { const a = rand(0, TAU), p = this.world(x + Math.cos(a) * 0.036, 0.485, z + Math.sin(a) * 0.036); this.g.fx.fire.spawn({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 0.22, vz: 0, life: 0.18, s0: 0.03, s1: 0.012, a0: 0.8, a1: 0, color: [0.35, 0.55, 1], drag: 1, grav: -0.4, rotV: 0 }); } }
}
class Vending extends Device {
  constructor(s, p) { super(s, p); this.kind = 'vending'; this.on = true; }
  label() { return this.dead ? null : 'Buy a drink'; }
  use() { if (this.dead || this.busy > 0) return; this.busy = 1.3; this.sound('sine', 1400, 1400, 0.15, 0.06); this.sound('sine', 1800, 1800, 0.15, 0.08, 0.1); }
  signal(v) { if (v) this.use(); }
  update(dt) { this.sys.hum(this, !this.dead, 100, 0.012); if (this.busy > 0) { const b = this.busy; this.busy -= dt; if (b > 0.5 && this.busy <= 0.5) { const h = this.prop.meta.hi, l = this.prop.meta.lo; const p = this.world(0, l[1] + (h[1] - l[1]) * 0.17, h[2] + 0.09), c = this.g.map.addProp('soda_can', p.x, p.y, p.z, 0, true, this.prop.group.quaternion); if (c) { const f = V(0, 0, 1).applyQuaternion(this.prop.group.quaternion); c.body.setLinvel({ x: f.x * 0.9, y: 0.4, z: f.z * 0.9 }, true); this.g.pushUndo({ type: 'prop', obj: c }); } this.noise('lowpass', 420, 0.9, 0.8, 0.12); } } }
}
class Generator extends Device {
  constructor(s, p) { super(s, p); this.kind = 'generator'; this.k = 0; }
  label() { return this.dead ? null : this.on ? 'Stop engine' : 'Start engine'; }
  update(dt) { this.sys.hum(this, this.on, 62, 0.10, 'sawtooth'); if (!this.on) return; this.k -= dt; if (this.k < 0) { this.k = 0.09; const m = this.prop.body.mass(); if (!this.prop.body.isFixed()) this.prop.body.applyImpulse({ x: rand(-1, 1) * m * 0.02, y: rand(0, 1) * m * 0.03, z: rand(-1, 1) * m * 0.02 }, true); const h = this.prop.meta.hi, p = this.world(h[0] * 0.7, h[1] * 0.4, 0); this.g.fx.smoke.spawn({ x: p.x, y: p.y, z: p.z, vx: rand(-0.1, 0.4), vy: rand(0.3, 0.6), vz: rand(-0.1, 0.1), life: rand(0.8, 1.6), s0: 0.03, s1: 0.25, a0: 0.2, a1: 0, color: [0.4, 0.4, 0.42], drag: 1, grav: -0.3, rotV: 0 }); } }
}
class Keyboard extends Device {
  constructor(s, p) { super(s, p); this.kind = 'keyboard'; }
  label() { return 'Type'; }
  use() { const L = ['hello world', 'why is the sofa flying', 'weld EVERYTHING', 'brb washing machine is walking', 'all work and no play', 'rm crates']; const pc = this.near('pc', 4), mo = this.near('monitor', 3), mac = this.near('mac', 2.5), s = pick(L), W = (mo && mo.os12()) || (pc && pc.on && pc._os) || null; if (W) W.typed(s); if (mac && mac.on && (!mo || mac.pos.distanceTo(this.pos) < mo.pos.distanceTo(this.pos))) mac.os.type(s); else if (mo && mo.on && mo.xp && !mo.src && !(pc && pc.on && pc.playing)) mo.xp.type((mo.xp.typed ? mo.xp.typed + '\n' : '') + s); for (let i = 0; i < 9; i++) if (this.g.audio.ready) this.g.audio.noiseHit(this.pos, 'bandpass', rand(2200, 3400), 2, 0.2, 0.018, { delay: i * 0.07 + rand(0, 0.03) }); if (pc && pc.on) { if (pc.playing) pc.game.press(); else pc.typed = (pc.typed ? pc.typed + '\n' : '') + s; } }
  signal() {}
}
class Clock extends Device {
  constructor(s, p) { super(s, p); this.kind = 'clock'; this.on = true; this.vital = ['works']; }
  label() { return null; }
  update(dt) { if (this.dead) return; const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, h = d.getHours() % 12 + m / 60; if (s !== this.ls) { this.ls = s; this.turn('sec', [0, 0, 0], _z, -s / 60 * TAU); this.turn('min', [0, 0, 0], _z, -m / 60 * TAU); this.turn('hour', [0, 0, 0], _z, -h / 12 * TAU); if (this.sys.eye.distanceTo(this.pos) < 3) this.noise('bandpass', 3200, 4, 0.06, 0.012); } }
}

/* ------------------------------------------------------------------------------------------ */
/* Washing machine                                                                             */
/* ------------------------------------------------------------------------------------------ */

const WASH = [{ n: 'COTTON', t: 40, w: 5.5, spin: 14 }, { n: 'QUICK', t: 18, w: 7, spin: 14 }, { n: 'SPIN', t: 25, w: 14, spin: 14 }, { n: 'TURBO', t: 45, w: 15, spin: 15 }];
class Washer extends Device {
  constructor(sys, prop) {
    super(sys, prop); this.kind = 'washer'; this.inside = new Set(); this.keepColliders = true; this.vital = ['motor', 'board', 'panel']; const R = this.g.RAPIER, w = this.g.world, cy = -0.05, F = 0.29;
    this.scr = new Screen(160, 64, '#0a100c'); this.skin('display', 'touch_panel', this.scr.mat); this.ring = this.led('start', '#6affb0'); this.prog = 0; this.left = WASH[0].t; this.stress = 0; this.stage = 0; this.w = 0; this.phase = 0;
    const d = this.drum = this.child('washer_drum', [0, cy, -0.005]), o = this.door = this.child('washer_door', [0, cy, F + 0.002]); if (!d || !o) return;
    d.devRole = 'drum'; o.devRole = 'door'; const fix = (b, m) => { b.setAdditionalMassProperties(m, { x: 0, y: 0, z: 0 }, { x: 0.25, y: 0.25, z: 0.25 }, { x: 0, y: 0, z: 0, w: 1 }, true); }; fix(d.body, 3);
    d.body.setAngularDamping(0.05); d.body.setCanSleep?.(false);
    this.jd = w.createImpulseJoint(R.JointData.revolute({ x: 0, y: cy, z: -0.005 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), prop.body, d.body, true); this.jd.setContactsEnabled(false); this.jd.configureMotorModel(R.MotorModel.ForceBased);
    this.jo = w.createImpulseJoint(R.JointData.revolute({ x: -0.222, y: cy, z: F + 0.002 }, { x: -0.222, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), prop.body, o.body, true); this.jo.setContactsEnabled(false); this.jo.setLimits(-2.3, 0.0); this.jo.configureMotorModel(R.MotorModel.ForceBased); this.open = false; this.jo.configureMotorPosition(0, 90, 8);
    this.g.tools.setNoCollide(d, o, true); this.draw();
  }
  label(l, part) { if (part === 'door' || (l && l.z > 0.27 && l.y < 0.2)) return this.jo ? (this.open ? 'Close door' : 'Open door') : null; if (this.dead) return null; if (l && l.y > 0.27 && l.x < 0.09 && l.x > -0.07) return `Program: ${WASH[this.prog].n}`; return this.on ? 'Stop' : 'Start washing'; }
  use(l, part) {
    if (part === 'door' || part === 'drum' || (l && l.z > 0.27 && l.y < 0.2)) { if (!this.jo) return; if (this.on || Math.abs(this.w) > 1.5) { this.g.ui.toast('The door is locked while it runs'); this.noise('bandpass', 1400, 2, 0.4, 0.03); return; } this.swing(!this.open); return; }
    if (l && l.y > 0.27 && l.x < 0.09 && l.x > -0.07 && !this.dead) { if (!this.on) { this.prog = (this.prog + 1) % WASH.length; this.left = WASH[this.prog].t; this.turn('dial', [0.02, 0.341, 0.29], _z, -this.prog * 1.2); this.noise('bandpass', 2800, 3, 0.35, 0.02); this.draw(); } return; }
    if (!this.on && this.open) { this.swing(false); }
    this.toggle();
  }
  signal(v) { if (v && this.open) this.swing(false); this.toggle(!!v); }
  swing(o) { this.open = o; this.jo.configureMotorPosition(o ? -2.0 : 0, o ? 7 : 26, o ? 2.2 : 3.4); this.door.body.wakeUp(); this.shutT = o ? 0 : 0.8; this.noise('bandpass', o ? 1700 : 900, 1.5, 0.5, 0.05); }
  onToggle(v) { this.ring.emissiveIntensity = v ? 1.4 : 0; if (v) { this.left = WASH[this.prog].t; this.t0 = this.t; [660, 880].forEach((f, i) => this.sound('sine', f, f, 0.15, 0.1, i * 0.12)); } this.draw(); }
  draw() { const g = this.scr.ctx; g.fillStyle = '#04110a'; g.fillRect(0, 0, 160, 64); const s = Math.max(0, Math.ceil(this.left)); txt(g, this.stage > 2 ? 'ERR' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 80, 24, 34, '#5affa0', 'center'); txt(g, this.stage && this.on ? 'UNBALANCED' : WASH[this.prog].n, 80, 52, 14, '#5affa0', 'center'); this.scr.power(!this.dead, 1.1); this.scr.present(); }
  /** With the door shut, whatever is in the drum stays in it: at spin speed a brick would slip straight through the thin steel wall. */
  hold() {
    const S = this.inside, map = this.g.map, held = this.g.tools.held && this.g.tools.held.prop; if (this.open || !this.jd) { S.clear(); return; }
    const hub = this.world(0, -0.05, -0.005), ax = V(0, 0, 1).applyQuaternion(this.prop.group.quaternion), d = V(), v = V(), pv = this.prop.body.linvel();
    for (const p of S) if (!map.props.includes(p) || p === held || p.body.isFixed()) S.delete(p);
    for (const p of map.props) { if (S.has(p) || p === this.prop || p.asChild || p.paper || p === held || p.body.isFixed()) continue; d.copy(p.body.translation()).sub(hub); const z = d.dot(ax); if (z < -0.17 || z > 0.17) continue; d.addScaledVector(ax, -z); if (d.length() < 0.228) S.add(p); }
    for (const p of S) {
      p.lastKnock = this.g.simTime + 0.4; const h = p.size ? Math.min(0.10, Math.min(p.size.x, p.size.y, p.size.z) / 2) : 0.03, R = 0.226 - h, lo = -0.148 + h, hi = Math.max(lo + 0.02, 0.17 - h);
      d.copy(p.body.translation()).sub(hub); const z = d.dot(ax); d.addScaledVector(ax, -z); const r = d.length(), z2 = clamp(z, lo, hi), out = r > R + 0.004; if (!out && Math.abs(z2 - z) < 0.004) continue;
      v.copy(p.body.linvel()).sub(pv); if (Math.abs(z2 - z) >= 0.004) v.addScaledVector(ax, -v.dot(ax));
      if (out) { d.multiplyScalar(1 / r); const k = v.dot(d); if (k > 0) v.addScaledVector(d, -k * 1.15); d.multiplyScalar(R); }
      const t = hub.clone().add(d).addScaledVector(ax, z2); p.body.setTranslation(t, true); v.add(pv); p.body.setLinvel(v, true);
    }
  }
  /** Everything riding inside the drum: total mass and how lopsided it sits. */
  load() {
    let m = 0, hard = 0; const c = V(), hub = this.world(0, -0.05, 0.02), ax = _c.set(0, 0, 1).applyQuaternion(this.prop.group.quaternion).clone();
    for (const p of this.inside) { const d = _a.copy(p.body.translation()).sub(hub); d.addScaledVector(ax, -d.dot(ax)); const k = p.body.mass(); m += k; c.addScaledVector(d, k); if (!/fabric|rubber|leather|paper|food/.test(p.meta ? p.meta.phys : p.physCls)) hard += k; }
    if (m) c.multiplyScalar(1 / m); return { m, c, hard, ax };
  }
  update(dt) {
    if (this.shutT > 0) { this.shutT -= dt; if (this.shutT <= 0 && !this.open && this.jo) { this.jo.configureMotorPosition(0, 90, 8); this.noise('bandpass', 1500, 2, 0.5, 0.03); this.noise('lowpass', 400, 1, 0.5, 0.06); } }
    if (!this.jd) return; if (this.shutT <= 0 || !this.shutT) this.hold(); const P = WASH[this.prog]; let tgt = 0;
    if (this.on) {
      this.left -= dt; const e = this.t - this.t0; tgt = this.left < 10 || P.n === 'SPIN' || P.n === 'TURBO' ? P.spin * Math.min(1, e / 4) : (Math.floor(e / 5) % 2 ? -1 : 1) * P.w * (e % 5 < 4 ? 1 : 0); if (Math.floor(this.left) !== this.ld) { this.ld = Math.floor(this.left); this.draw(); } if (this.left <= 0) { this.toggle(false); [0, 0.4, 0.8].forEach((q) => this.sound('sine', 1200, 1200, 0.2, 0.22, q)); }
    }
    this.w += (tgt - this.w) * Math.min(1, dt * 1.3); this.jd.configureMotorVelocity(this.w, this.on ? 14 : 0.6); if (Math.abs(this.w) > 0.3) { this.drum.body.wakeUp(); }
    this.sys.hum(this, Math.abs(this.w) > 1, 46 + Math.abs(this.w) * 9, 0.03 + Math.abs(this.w) * 0.004, 'triangle'); if (Math.abs(this.w) < 2) { this.stress = Math.max(0, this.stress - dt * 0.1); return; }
    // the real drum turns far faster than the picture of it: throw is worked out at full spin speed
    const L = this.load(), sp = Math.abs(this.w) / 15; this.phase += dt * (14 + 26 * sp); const b = this.prop.body;
    if (L.m > 0.05 && !b.isFixed()) { const un = Math.min(1, L.c.length() / 0.12) * 0.75 + 0.25, om = 9 + 30 * sp * sp, Fm = Math.min(L.m, 14) * om * om * 0.62 * un * (0.3 + 0.7 * sp), J = Math.min(Fm * dt, b.mass() * 0.42), r = V(1, 0, 0).applyQuaternion(this.prop.group.quaternion); b.applyImpulseAtPoint({ x: r.x * Math.cos(this.phase) * J, y: Math.sin(this.phase) * J * 0.8, z: r.z * Math.cos(this.phase) * J }, this.world(0, 0.18, rand(-0.1, 0.1)), true); this.shake = J / b.mass();
      this.kT = (this.kT || 0) - dt * (0.5 + sp * 1.6); if (this.kT < 0 && L.hard > 0.3) { this.kT = 0.16; this.g.destruction.sound('metal', this.pos, Math.min(1, 0.3 + L.hard * 0.12), 0.8); if (Math.random() < 0.3 && this.stage) this.g.destruction.sound('groan', this.pos, 0.7); }
      if (sp > 0.55) this.stress += dt * Math.min(1.4, L.hard * 0.16 * un + L.m * 0.01) * (P.n === 'TURBO' ? 1.5 : 1); }
    else this.shake = 0;
    if (this.stress > 3 && this.stage < 1) { this.stage = 1; this.draw(); this.pop(['soap', 'modes', 'dial'], 1.5); this.g.destruction.sound('metal', this.pos, 1, 1); }
    if (this.stress > 5.5 && this.stage < 2) { this.stage = 2; const c = this.door.group.position.clone(), n = V(0, 0, 1).applyQuaternion(this.prop.group.quaternion); this.g.destruction.hit(this.door, { point: c, dir: n, energy: 200, tool: 'blunt' }); this.pop(['top', 'gasket'], 3); }
    if (this.stress > 8 && this.stage < 3) this.burst();
  }
  /** Shake named pieces loose. */
  pop(names, v) { const Ds = this.g.destruction, D = Ds.structure(this.prop); if (!D) return; for (const b of D.bonds) if (names.includes(b.a.piece) || names.includes(b.b.piece)) b.hp = 0; D.changed = D.split = true; D.last = { E: 60 * v * v, tool: 'impact', world: this.pos.clone(), wdir: V(0, 0.4, 0.2), at: V(), h: {}, D, prop: this.prop }; Ds.mark(this.prop); }
  burst() {
    this.stage = 3; const Ds = this.g.destruction; if (this.powered) { this.zap(14); Ds.puff(this.pos, 5); } Ds.sound('rip', this.pos, 1); setTimeout(() => Ds.sound('metal', this.pos, 1, 1), 60); setTimeout(() => Ds.sound('glass', this.pos, 1), 90);
    const f = V(0, 0, 1).applyQuaternion(this.prop.group.quaternion), w = this.w; this.free(); this.drum.body.setLinvel({ x: f.x * 4 + rand(-1, 1), y: 3.6, z: f.z * 4 + rand(-1, 1) }, true); this.drum.body.setAngvel({ x: f.x * w, y: rand(-2, 2), z: f.z * w }, true);
    const m = this.prop.body.mass(); this.prop.body.applyImpulse({ x: rand(-1, 1) * m, y: m * 2.4, z: rand(-1, 1) * m }, true); this.kill(1); this.pop(['front', 'left', 'right', 'rear', 'top', 'panel', 'weight', 'pulley', 'springs', 'hoses', 'soap', 'board'], 6); this.g.ui.toast('The washing machine broke apart');
  }
  free() { this.inside.clear(); const w = this.g.world; for (const k of ['jd', 'jo']) if (this[k]) { if (this[k].isValid()) w.removeImpulseJoint(this[k], true); this[k] = null; } for (const p of this.kids.splice(0)) { p.devPart = null; p.asChild = false; } }
  onBreak(l, left) { super.onBreak(l, left); if (this.lost.has('front') && this.jo) { if (this.jo.isValid()) this.g.world.removeImpulseJoint(this.jo, true); this.jo = null; this.kids = this.kids.filter((k) => k !== this.door); this.door.devPart = null; } if (['left', 'right', 'rear', 'front', 'tub'].filter((p) => this.lost.has(p)).length >= 2 && !this.dead) this.kill(); if (this.dead && (this.lost.has('rear') || this.lost.has('tub'))) this.free(); }
  kill(b) { super.kill(b); this.scr.power(false); this.ring.emissiveIntensity = 0; }
  dispose() { this.scr.dispose(); super.dispose(); }
}

/* ------------------------------------------------------------------------------------------ */
/* Copier                                                                                      */
/* ------------------------------------------------------------------------------------------ */

class Copier extends Device {
  constructor(s, p) { super(s, p); this.kind = 'copier'; this.vital = ['mainboard', 'touch', 'drums']; this.scr = new Screen(320, 164, '#0a0f14'); this.skin('touch', 'touch_panel', this.scr.mat); this.lampM = this.led('scanlamp', '#d8ffe8'); this.st = this.led('start', '#5aff6a'); this.queue = []; this.busy = 0; this.on = true; this.draw(); }
  label() { return this.dead ? null : this.busy > 0 ? 'Printing...' : 'Use copier'; }
  use() { if (this.dead) return this.toggle(); this.sound('sine', 1500, 1500, 0.12, 0.06); this.sys.openCopier(this); }
  signal(v) { if (v && !this.dead) this.print(this.sys.lastPrint || testPage(), 1); }
  draw() {
    const g = this.scr.ctx, W = 320, H = 164; g.fillStyle = '#dfe7ee'; g.fillRect(0, 0, W, H); g.fillStyle = '#1d3f73'; g.fillRect(0, 0, W, 26); txt(g, this.busy > 0 ? 'Printing' : 'Ready to copy', 10, 14, 15, '#fff'); txt(g, `${this.queue.length + (this.busy > 0 ? 1 : 0)}`, W - 12, 14, 15, '#fff', 'right');
    [['#5a8fd0', 'Copy'], ['#60a860', 'Picture'], ['#d09040', 'Colour'], ['#a060a8', 'Quantity']].forEach(([c, n], i) => { g.fillStyle = c; g.fillRect(12 + i * 76, 40, 66, 52); txt(g, n, 45 + i * 76, 80, 12, '#fff', 'center'); g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(36 + i * 76, 48, 18, 20); });
    [['C', '#20a0d0'], ['M', '#d03080'], ['Y', '#e0c020'], ['K', '#222']].forEach(([n, c], i) => { g.fillStyle = '#b4bec8'; g.fillRect(16 + i * 40, 108, 12, 40); g.fillStyle = c; g.fillRect(16 + i * 40, 118 + i * 3, 12, 30 - i * 3); txt(g, n, 34 + i * 40, 142, 11, '#333'); }); if (this.busy > 0) { g.fillStyle = '#b4bec8'; g.fillRect(190, 118, 116, 14); g.fillStyle = '#3a9a4a'; g.fillRect(190, 118, 116 * (1 - this.busy / 3.4), 14); } this.scr.power(!this.dead, 1); this.scr.present();
  }
  print(canvas, n = 1) { for (let i = 0; i < n; i++) this.queue.push(canvas); this.draw(); }
  update(dt) {
    if (this.dead) return; this.sys.hum(this, this.busy > 0, 210, 0.03);
    if (this.busy <= 0) { if (!this.queue.length) return; this.cur = this.queue.shift(); this.busy = 3.4; this.st.emissiveIntensity = 1.4; this.noise('bandpass', 700, 1, 0.4, 0.12); }
    const b = this.busy; this.busy -= dt; const e = 3.4 - this.busy, k = clamp(e / 1.7, 0, 1); this.lampM.emissiveIntensity = e < 1.8 ? 2.6 : 0; this.shift('scanlamp', 0.36 * (k < 0.5 ? k * 2 : 2 - k * 2), 0, 0); if (Math.floor(e * 9) !== this.cl) { this.cl = Math.floor(e * 9); if (this.g.audio.ready) this.g.audio.noiseHit(this.pos, 'bandpass', 900 + (this.cl % 3) * 260, 2, 0.14, 0.05); this.draw(); }
    if (b > 0.7 && this.busy <= 0.7) this.eject(); if (this.busy <= 0) { this.st.emissiveIntensity = 0; this.busy = 0; this.draw(); }
  }
  /** The sheet slides out over the tray, face up, and is a loose piece of paper from then on. */
  eject() {
    if (!this.g.sheets) return; const q = this.prop.group.quaternion, land = this.cur.width > this.cur.height, flat = q.clone().multiply(_q2.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))).multiply(_q.setFromAxisAngle(_z, land ? 0 : Math.PI / 2)); const s = this.g.sheets.paper(this.cur, this.world(0.0, 0.094 + (this.pile = ((this.pile || 0) + 1) % 8) * 0.0012, -0.06), flat); s.tray = { prop: this.prop, at: this.world(0, 0, 0, V()).sub(_a.copy(this.prop.dmg ? this.prop.dmg.off : V()).negate().applyQuaternion(q)), v: V(0, 0, 0.27).applyQuaternion(q), left: 0.75, from: this.world(0, 0.09, 0.14) }; s.tray.at.copy(this.prop.body.translation()); this.noise('highpass', 2400, 0.8, 0.3, 0.3);
  }
  onHit(piece, W) { if (piece === 'touch') this.scr.damage(0.5 + rand(-0.3, 0.3), 0.5 + rand(-0.3, 0.3), clamp(W.E / 150, 0.4, 1.6)), this.draw(); return false; }
  kill(b) { super.kill(b); this.scr.power(false); }
  dispose() { this.scr.dispose(); super.dispose(); }
}
export function testPage() {
  const c = document.createElement('canvas'); c.width = 362; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, 362, 512); txt(g, 'TEST PAGE', 181, 50, 34, '#1d2b4a', 'center'); ['#20a0d0', '#d03080', '#e0c020', '#222222', '#c03028', '#309048', '#3050b0'].forEach((k, i) => { g.fillStyle = k; g.fillRect(30 + i * 44, 86, 40, 60); }); for (let i = 0; i < 300; i++) { const v = i / 300 * 255; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(31 + i, 160, 1.4, 26); } for (let i = 0; i < 14; i++) { g.fillStyle = '#555'; g.fillRect(32, 220 + i * 18, 200 + (i * 53) % 96, 5); } g.strokeStyle = '#1d2b4a'; g.lineWidth = 3; g.strokeRect(14, 14, 334, 484); return c;
}

/* ------------------------------------------------------------------------------------------ */
/* Wired parts                                                                                 */
/* ------------------------------------------------------------------------------------------ */

class Button extends Device { constructor(s, p) { super(s, p); this.kind = 'button'; this.src = true; this.cap = this.skin('cap', 'plastic_red', assetMaterial('plastic_red').clone()); this.hold = 0; }
  label() { return 'Press'; } use() { this.hold = 0.45; this.shift('cap', 0, -0.012, 0); this.cap.emissive.set('#ff2010'); this.cap.emissiveIntensity = 0.6; this.noise('bandpass', 1500, 2, 0.5, 0.03); } get out() { return this.hold > 0 && this.sys.fed(this) ? 1 : 0; } signal() {} update(dt) { if (this.hold > 0) { this.hold -= dt; if (this.hold <= 0) { this.shift('cap', 0, 0, 0); this.cap.emissiveIntensity = 0; this.noise('bandpass', 2100, 2, 0.35, 0.02); } } } }
class Switch extends Device { constructor(s, p) { super(s, p); this.kind = 'switch'; this.src = true; } label() { return this.on ? 'Switch off' : 'Switch on'; } onToggle(v) { this.turn('lever', [0, 0.040, 0], _x, v ? -1.2 : 0); this.noise('bandpass', 900, 1.5, 0.7, 0.04); } get out() { return this.on && this.sys.fed(this) ? 1 : 0; } signal() {} }
class Battery extends Device { constructor(s, p) { super(s, p); this.kind = 'battery'; this.on = true; this.src = true; this.l = this.led('led', '#5aff6a'); this.l.emissiveIntensity = 1.4; } label() { return null; } onToggle(v) { this.l.emissiveIntensity = v ? 1.4 : 0; } signal() {} }
class Bulb extends Device { constructor(s, p) { super(s, p); this.kind = 'lamp'; this.vital = ['bulb']; this.b = this.led('bulb', '#ffd890', 'lamp_glass'); p.light = { off: V(0, 0.08, 0), color: new THREE.Color('#ffdca0'), intensity: 5, dist: 7, on: false }; s.game.map.lightProps.add(p); } onToggle(v) { this.b.emissiveIntensity = v ? 1.9 : 0; this.prop.light.on = v; } }
class Beacon extends Device { constructor(s, p) { super(s, p); this.kind = 'beacon'; this.vital = ['dome']; this.b = this.led('dome', '#ff7a10', 'lamp_glass'); p.light = { off: V(0, 0.08, 0), color: new THREE.Color('#ff8a20'), intensity: 6, dist: 9, on: false }; s.game.map.lightProps.add(p); } onToggle(v) { this.prop.light.on = v; if (!v) this.b.emissiveIntensity = 0; } update() { if (this.on) { const k = Math.pow(Math.max(0, Math.sin(this.t * 7)), 3); this.b.emissiveIntensity = 0.25 + 2.4 * k; this.prop.light.on = k > 0.2; } } }
class Siren extends Device { constructor(s, p) { super(s, p); this.kind = 'siren'; this.nx = 0; } update(dt) { if (!this.on) return; this.nx -= dt; if (this.nx < 0 && this.g.audio.ready) { this.nx = 0.62; this.up = !this.up; this.sound('sawtooth', this.up ? 560 : 1050, this.up ? 1050 : 560, 0.16, 0.62); } } }
class Timer extends Device { constructor(s, p) { super(s, p); this.kind = 'timer'; this.src = true; this.on = true; this.per = 1; this.scr = new Screen(128, 72, '#0a100c'); this.skin('display', 'touch_panel', this.scr.mat); this.ph = 0; this.scr.power(true); } label() { return `Interval ${this.per} s`; } use() { this.per = { 0.5: 1, 1: 2, 2: 5, 5: 10, 10: 0.5 }[this.per] || 1; this.ph = 0; this.noise('bandpass', 2600, 3, 0.3, 0.02); } signal() {} get out() { return !this.dead && this.hi && this.sys.fed(this) ? 1 : 0; } update(dt) { if (this.dead) return; this.ph += dt; if (this.ph >= this.per) { this.ph = 0; this.hi = !this.hi; } this.fr = (this.fr || 0) - dt; if (this.fr < 0 && this.sys.eye.distanceTo(this.pos) < 8) { this.fr = 0.1; const g = this.scr.ctx; g.fillStyle = '#04110a'; g.fillRect(0, 0, 128, 72); txt(g, (this.per - this.ph).toFixed(1), 64, 30, 38, this.hi ? '#5affa0' : '#2a7a50', 'center'); txt(g, this.hi ? 'ON' : 'OFF', 64, 60, 14, '#5affa0', 'center'); this.scr.present(); } } dispose() { this.scr.dispose(); super.dispose(); } }
class Sensor extends Device { constructor(s, p) { super(s, p); this.kind = 'sensor'; this.src = true; this.l = this.led('led', '#ff4a3a'); this.k = 0; } label() { return null; } signal() {} get out() { return this.act && this.sys.fed(this) ? 1 : 0; }
  update(dt) { this.k -= dt; if (this.k > 0) return; this.k = 0.08; const c = this.world(0, 0.10, 0), g = this.g; let a = _a.copy(g.player.position).distanceTo(c) < 0.5; if (!a) for (const p of g.map.props) if (p !== this.prop && !p.asChild && _a.copy(p.group.position).sub(c).length() < 0.13 + (p.size ? Math.min(p.size.x, p.size.y, p.size.z) * 0.5 : 0.1)) { a = true; break; } if (!a) for (const n of g.characters.npcs) { const q = n.alive ? n.root.position : n.ragdoll && n.ragdoll.parts.torso.body.translation(); if (q && _b.set(q.x, q.y, q.z).distanceTo(c) < 0.5) { a = true; break; } } if (a !== this.act) { this.act = a; this.l.emissiveIntensity = a ? 1.8 : 0; this.sound('sine', a ? 900 : 600, a ? 1200 : 500, 0.1, 0.05); } } }
class Motor extends Device {
  constructor(s, p) { super(s, p); this.kind = 'motor'; const R = this.g.RAPIER; this.speed = 12; this.hub = this.child('e_shaft', [0, 0, 0.105]); if (!this.hub) return; this.hub.body.setAdditionalMassProperties(1.5, { x: 0, y: 0, z: 0 }, { x: 0.08, y: 0.08, z: 0.08 }, { x: 0, y: 0, z: 0, w: 1 }, true); this.j = this.g.world.createImpulseJoint(R.JointData.revolute({ x: 0, y: 0, z: 0.105 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), p.body, this.hub.body, true); this.j.setContactsEnabled(false); this.j.configureMotorModel(R.MotorModel.ForceBased); this.w = 0; }
  update(dt) { if (!this.j || !this.j.isValid()) return; const t = this.on ? this.speed : 0; if (Math.abs(t - this.w) > 0.01 || this.on) { this.w += (t - this.w) * Math.min(1, dt * 2.5); this.j.configureMotorVelocity(this.w, this.on ? 90 : 1.2); this.hub.body.wakeUp(); this.prop.body.wakeUp(); } this.sys.hum(this, this.on, 70 + Math.abs(this.w) * 6, 0.05, 'sawtooth'); }
}
class Piston extends Device {
  constructor(s, p) { super(s, p); this.kind = 'piston'; const R = this.g.RAPIER; this.rod = this.child('e_rod', [0, 0.035, 0]); if (!this.rod) return; this.j = this.g.world.createImpulseJoint(R.JointData.prismatic({ x: 0, y: 0.035, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), p.body, this.rod.body, true); this.j.setContactsEnabled(false); this.j.setLimits(0, 0.26); this.j.configureMotorModel(R.MotorModel.ForceBased); this.j.configureMotorPosition(0, 6000, 420); }
  label() { return this.on ? 'Retract' : 'Extend'; } onToggle(v) { if (!this.j) return; this.j.configureMotorPosition(v ? 0.25 : 0, 9000, 620); this.rod.body.wakeUp(); this.prop.body.wakeUp(); this.noise('highpass', 2600, 0.6, 0.35, 0.25); }
}
class Thruster extends Device { constructor(s, p) { super(s, p); this.kind = 'thruster'; this.force = 320; } update(dt) { this.sys.hum(this, this.on, 90, 0.06, 'sawtooth'); if (!this.on) return; const d = V(0, 1, 0).applyQuaternion(this.prop.group.quaternion), b = this.prop.body, F = this.force * dt, p = this.world(0, 0.14, 0); if (!b.isFixed()) b.applyImpulse({ x: -d.x * F, y: -d.y * F, z: -d.z * F }, true); for (let i = 0; i < 2; i++) this.g.fx.fire.spawn({ x: p.x, y: p.y, z: p.z, vx: d.x * 5 + rand(-0.4, 0.4), vy: d.y * 5 + rand(-0.4, 0.4), vz: d.z * 5 + rand(-0.4, 0.4), life: 0.16, s0: 0.10, s1: 0.02, a0: 0.9, a1: 0, color: i ? [0.5, 0.7, 1] : [1, 0.6, 0.25], drag: 1, grav: 0, rotV: 2 }); } }

/** The flight recorder: an orange box with the last two minutes of a cockpit in it, and a beacon that clicks. */
class Recorder extends Device {
  constructor(s, p) { super(s, p); this.kind = 'recorder'; this.rec = p.rec || null; this.nx = 0; }
  label() { return this.dead ? null : this.on ? 'Beacon off' : 'Beacon on'; }
  update(dt) { if (!this.on || this.dead) return; this.nx -= dt; if (this.nx > 0) return; this.nx = 1; if (this.g.audio.ready && this.sys.eye.distanceTo(this.pos) < 90) { this.sound('sine', 2350, 2300, 0.32, 0.05); } }
}
/** The bench unit that reads it. */
class Reader extends ScreenDevice {
  constructor(s, p) { super(s, p, { res: [640, 450], fps: 12 }); this.kind = 'reader'; this.play = null; this.l = this.led('led', '#3aff6a'); this.box0 = null; }
  /** The nearest recorder with something on it. */
  found() { let b = null, bd = 3.2; for (const d of this.sys.list) if (d.kind === 'recorder' && d.rec && !d.dead) { const q = d.pos.distanceTo(this.pos); if (q < bd) { bd = q; b = d; } } return b; }
  label() { return this.dead ? null : this.play ? 'Stop the tape' : this.found() ? 'Play the flight recorder' : this.on ? 'Turn off' : 'Turn on'; }
  use() { if (this.dead) return; if (this.play) { this.play.stop(); this.play = null; return; } const r = this.found(); if (r) this.load(r); else this.toggle(!this.on); }
  load(r) { if (this.dead || !r || !r.rec) return; if (!this.on) this.toggle(true); if (this.play) this.play.stop(); this.rec = r.rec; this.play = this.last = new Playback(this.g, r.rec, this.pos); this.cut = false; }
  onToggle(v) { super.onToggle(v); if (!v && this.play) { this.play.stop(); this.play = null; } }
  update(dt) {
    if (!this.on || this.dead) { if (this.play) { this.play.stop(); this.play = null; } return; } if (this.play && !this.play.step(dt)) { this.play = null; } this.l.emissiveIntensity = this.play && Math.random() < 0.7 ? 2 : 0.3; this.fr -= dt; if (this.fr > 0 || this.gone || this.sys.eye.distanceTo(this.pos) > 25) return; this.fr = 1 / this.fps; const S = this.scr, g = S.ctx, W = S.W, H = S.H; S.power(true, this.dim ? 0.4 : 1.1);
    if (this.last) this.last.draw(g, W, H); else { g.fillStyle = '#0b1016'; g.fillRect(0, 0, W, H); txt(g, 'NO RECORDER CONNECTED', W / 2, H * 0.42, H * 0.065, '#ffb03a', 'center'); txt(g, 'Put a flight recorder next to this unit', W / 2, H * 0.55, H * 0.045, '#93a3b1', 'center', 'normal'); } S.present(false);
  }
  kill(...a) { if (this.play) { this.play.stop(); this.play = null; } return super.kill(...a); }
}

const _x = V(1, 0, 0), _y = V(0, 1, 0), _z = V(0, 0, 1);
/** An object from the finder: its lights and screen come on, its fans and motors turn, and it hums if the real one does. */
class Found extends Device {
  constructor(s, p) {
    super(s, p); this.kind = 'found'; const m = p.meta, c = (p.custom ||= {}); this.lit = []; this.vital = Object.keys(m.pieces).filter((k) => /board|circuit|motor|psu|power|chassis|bulb|heater|element|drive/i.test(k)); if (!this.vital.length) this.vital = [m.core];
    for (const [key, k] of [...m.lights, ...(m.scr ? [[m.scr, 1]] : [])]) { const q = assetMaterial(key).clone(); q.emissiveIntensity = 0; q.side = THREE.DoubleSide; c[key] = q; this.lit.push([q, k, key === m.scr]); for (const o of p.group.children) if (o.userData.matKey === key) o.material = q; }
    this.a = 0; this.w = 0; if (m.doors && m.doors.length && (this.doors = new Doors(this, m.doors)).list.length) this.lid = this.doors; else this.doors = null;
  }
  /** The door or drawer meant by this aim point: the one looked at, or any if there is nothing to switch on. */
  door(l) { if (!this.doors || this.doors.gone) return null; const d = this.doors.pick(l); return d && (!l || d.grab(l) || !this.prop.meta.power || (d.shut && this.prop.meta.upright)) ? d : null; }
  label(l) { const d = this.door(l); if (d) return d.label(); return this.dead || !this.prop.meta.power ? null : this.on ? 'Turn off' : 'Turn on'; }
  use(l) { const d = this.door(l); if (d) d.use(); else if (this.prop.meta.power) super.use(l); }
  onToggle(v) { for (const [q, k, s] of this.lit) { q.emissiveIntensity = v ? k * (s ? 0.95 : 1) : 0; if (s) q.color.set(v ? '#000000' : '#1a1c20'); } if (v) this.sound('sine', 880, 1180, 0.05, 0.06); }
  update(dt) {
    const m = this.prop.meta; this.w = clamp(this.w + (this.on ? dt : -dt) / 1.4, 0, 1); const dark = m.upright && this.doors && this.doors.shut; if (this.on) for (const [q, k, s] of this.lit) q.emissiveIntensity = dark && s ? 0 : k * (s ? 0.95 : 1) * (this.health < 0.6 && Math.random() < 0.12 ? 0.3 : 1);
    if (this.w > 0 && m.turns.length && this.sys.eye.distanceTo(this.pos) < 30) { this.a += dt * this.w; for (const t of m.turns) if (!this.lost.has(t.piece)) this.turn(t.piece, t.at, t.axis === 'x' ? _x : t.axis === 'y' ? _y : _z, (this.a * t.rpm / 60 * Math.PI * 2) % (Math.PI * 2)); }
    if (m.noise && m.noise !== 'none') this.sys.hum(this, this.on && !this.dead, m.noise === 'motor' ? 118 : m.noise === 'fan' ? 74 : 100, (m.noise === 'motor' ? 0.09 : m.noise === 'fan' ? 0.06 : 0.025) * this.w, m.noise === 'motor' ? 'sawtooth' : 'sine');
  }
}
/** Screens that come with the new desktop. */
const NEW = new Set(['monitor_wide', 'monitor_curved']);
export const KINDS = {
  found: (s, p) => new Found(s, p),
  e_recorder: (s, p) => new Recorder(s, p), e_reader: (s, p) => new Reader(s, p),
  monitor: (s, p) => new Monitor(s, p), tv_flat: (s, p) => new TV(s, p, false), tv_crt: (s, p) => new TV(s, p, true), pc_tower: (s, p) => new PC(s, p), laptop: (s, p) => new Laptop(s, p), xbox360: (s, p) => new Xbox(s, p), arcade: (s, p) => new Arcade(s, p),
  boombox: (s, p) => new Music(s, p), speaker: (s, p) => new Music(s, p), desk_lamp: (s, p) => new Lamp(s, p), floor_lamp: (s, p) => new Lamp(s, p), work_light: (s, p) => new Lamp(s, p), desk_fan: (s, p) => new Fan(s, p), microwave: (s, p) => new Timed(s, p, 9), toaster: (s, p) => new Timed(s, p, 6), stove: (s, p) => new Stove(s, p),
  vending: (s, p) => new Vending(s, p), generator: (s, p) => new Generator(s, p), keyboard: (s, p) => new Keyboard(s, p), wall_clock: (s, p) => (p.meta.pieces ? new Clock(s, p) : null), washer: (s, p) => (p.meta.pieces ? new Washer(s, p) : null), copier: (s, p) => new Copier(s, p),
  e_button: (s, p) => new Button(s, p), e_switch: (s, p) => new Switch(s, p), e_battery: (s, p) => new Battery(s, p), e_lamp: (s, p) => new Bulb(s, p), e_beacon: (s, p) => new Beacon(s, p), e_buzzer: (s, p) => new Siren(s, p), e_timer: (s, p) => new Timer(s, p), e_sensor: (s, p) => new Sensor(s, p), e_motor: (s, p) => new Motor(s, p), e_piston: (s, p) => new Piston(s, p), e_thruster: (s, p) => new Thruster(s, p),
};
const NEEDS_PIECES = new Set(['monitor', 'tv_flat', 'tv_crt', 'pc_tower']);

/* ------------------------------------------------------------------------------------------ */

const SEG = 9;
class Cable {
  constructor(sys, a, b, color) { this.a = a; this.b = b; this.geo = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array((SEG + 1) * 5 * 3), 3); this.pos.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('position', this.pos); const ix = []; for (let i = 0; i < SEG; i++) for (let k = 0; k < 5; k++) { const p = i * 5 + k, q = i * 5 + (k + 1) % 5; ix.push(p, q, p + 5, q, q + 5, p + 5); } this.geo.setIndex(ix); this.mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, side: THREE.DoubleSide }); this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false; sys.game.scene.add(this.mesh); this.pa = V(); this.pb = V(); }
  update() {
    const A = this.a.p.clone().applyQuaternion(this.a.dev.prop.group.quaternion).add(this.a.dev.pos), B = this.b.p.clone().applyQuaternion(this.b.dev.prop.group.quaternion).add(this.b.dev.pos); if (A.distanceToSquared(this.pa) < 1e-7 && B.distanceToSquared(this.pb) < 1e-7) return; this.pa.copy(A); this.pb.copy(B);
    const d = A.distanceTo(B), sag = Math.min(0.5, 0.08 + d * 0.12), P = [], arr = this.pos.array; for (let i = 0; i <= SEG; i++) { const t = i / SEG, p = A.clone().lerp(B, t); p.y = Math.max(0.006, p.y - sag * 4 * t * (1 - t)); P.push(p); }
    for (let i = 0; i <= SEG; i++) { const t = P[Math.min(SEG, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize(), u = _a.set(0, 1, 0).cross(t); if (u.lengthSq() < 1e-6) u.set(1, 0, 0); u.normalize(); const v = _b.copy(t).cross(u); for (let k = 0; k < 5; k++) { const c = Math.cos(k / 5 * TAU) * 0.0055, s = Math.sin(k / 5 * TAU) * 0.0055, o = (i * 5 + k) * 3; arr[o] = P[i].x + u.x * c + v.x * s; arr[o + 1] = P[i].y + u.y * c + v.y * s; arr[o + 2] = P[i].z + u.z * c + v.z * s; } } this.pos.needsUpdate = true; this.geo.computeVertexNormals();
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}
const WIRE_COL = ['#c32a20', '#2a5cb0', '#dcb820', '#2f8a42', '#1e1f21', '#dd7418'];

export class DeviceSystem {
  constructor(game) { this.game = game; this.list = []; this.wires = []; this.hums = new Map(); this.eye = V(); this.offBulb = new THREE.MeshStandardMaterial({ color: '#cfc9b8', roughness: 0.35 }); this.aim = null; this.k = 0; this.prompt = document.getElementById('useprompt'); }
  /** Devices for the furniture that was already on the map. */
  start() { for (const p of this.game.map.props.slice()) this.attach(p); }
  attach(prop) { const f = KINDS[prop.kind] || (prop.meta && KINDS[prop.meta.as_]); if (!f || prop.dev || !prop.meta || (NEEDS_PIECES.has(prop.kind) && !prop.meta.pieces)) return; const t = prop.body.translation(), q = prop.body.rotation(); prop.group.position.set(t.x, t.y, t.z); prop.group.quaternion.set(q.x, q.y, q.z, q.w); try { const d = f(this, prop); if (d) { prop.dev = d; this.list.push(d); } } catch (e) { console.warn('device', prop.kind, e); } }
  detach(d) { const i = this.list.indexOf(d); if (i >= 0) this.list.splice(i, 1); for (const w of this.wires.slice()) if (w.a.dev === d || w.b.dev === d) this.cut(w); this.stopHum(d); if (this.aim && this.aim.dev === d) this.aim = null; }
  cut(w) { const i = this.wires.indexOf(w); if (i < 0) return false; this.wires.splice(i, 1); w.dispose(); return true; }
  /** Run a cable from a's output to b's input. */
  connect(a, la, b, lb) { if (!a.dev || !b.dev || a === b) return null; const L = pictureLink(a.dev, b.dev); if (L) { if (L[0] !== a.dev) [a, la, b, lb] = [b, lb, a, la]; for (const o of this.wires.slice()) if (o.av && (o.a.dev === a.dev && o.b.dev === b.dev)) this.cut(o); } const w = new Cable(this, { dev: a.dev, p: la }, { dev: b.dev, p: lb }, WIRE_COL[this.wires.length % WIRE_COL.length]); w.av = !!L; this.wires.push(w); if (L && a.dev.on) b.dev.feed(a.dev); w.was = a.dev.on; if (this.game.audio.ready) this.game.audio.noiseHit(b.group.position, 'bandpass', 2400, 2, 0.4, 0.04); return w; }
  /** Why two machines cannot be joined, if they cannot. */
  refuse(a, b) { const k = [a.kind, b.kind], n = (x) => (a.kind === x ? a : b).prop.meta.name; if (k.includes('tv') && k.includes('pc')) return 'A television takes a console. Connect the PC to a monitor'; if (k.includes('mac') && (SOURCES.has(a.kind) || SOURCES.has(b.kind))) return `The ${n('mac')} has no video input`; return null; }
  /** A switch with a cable coming in only passes on what it is given; on its own it is a source. */
  fed(d) { let any = false; for (const w of this.wires) if (w.b.dev === d && !w.av) { any = true; if (w.a.dev.out > 0) return true; } return !any; }

  hum(d, on, f, vol, type = 'sine') {
    const A = this.game.audio; let h = this.hums.get(d); if (!A.ready) return; const near = this.eye.distanceTo(d.pos) < 16;
    if (!on || !near) { if (h) this.stopHum(d); return; }
    if (!h) { if (this.hums.size > 7) return; const o = A.ctx.createOscillator(), o2 = A.ctx.createOscillator(), g = A.ctx.createGain(); o.type = type; o2.type = 'triangle'; g.gain.value = 0; o.connect(g); o2.connect(g); const out = A.dest(d.pos, { reverb: 0.04 }); g.connect(out); o.start(); o2.start(); h = { o, o2, g, out }; this.hums.set(d, h); }
    const t = A.ctx.currentTime; h.o.frequency.setTargetAtTime(f, t, 0.1); h.o2.frequency.setTargetAtTime(f * 2.01, t, 0.1); h.g.gain.setTargetAtTime(vol, t, 0.15);
  }
  stopHum(d) { const h = this.hums.get(d); if (!h) return; this.hums.delete(d); const t = this.game.audio.ctx.currentTime; h.g.gain.setTargetAtTime(0, t, 0.08); h.o.stop(t + 0.5); h.o2.stop(t + 0.5); }

  /** What the player could use right now. */
  look() {
    const g = this.game, held = g.tools.held || (g.sheets && g.sheets.held); if (held) return null; if (g.sheets && g.sheets.hand) return { hand: true, text: g.sheets.hand.ripped ? 'Let go' : 'Rip paper' }; const c = g.tools.cast(2.7), cam = g.camera, o = cam.getWorldPosition(V()), d = cam.getWorldDirection(V());
    const s = g.sheets && g.sheets.pick(o, d, Math.min(2.4, c.hit ? c.toi + 0.03 : 2.4)); if (s) return { sheet: s, text: s.sheet.pins.size ? 'Unpin' : s.sheet.kind === 'paper' ? 'Take paper' : 'Rip' };
    const who = g.friends && g.friends.look(c); if (who) return who; const here = g.map.look && g.map.look(o, d, c); if (here) return here; const ride = g.ride && g.ride.look(c); if (ride) return ride;
    if (!c.hit || !c.info || c.info.type !== 'prop') return null; let p = c.info.prop, part = null, dev = p.dev; if (!dev && p.devPart) { dev = p.devPart; part = p.devRole || 'kid'; } if (!dev) return null;
    const l = c.point.clone().sub(dev.pos).applyQuaternion(_q.copy(dev.prop.group.quaternion).invert()); const text = dev.label(l, part); return text ? { dev, l, part, text, ...(dev.sit && !part && g.desk && dev.sit(l) ? { act: () => g.desk.open(dev) } : {}) } : null;
  }
  use() { const a = this.aim = this.look(); if (!a) return false; if (a.act) a.act(); else if (a.npc) this.game.friends.use(a); else if (a.ride) this.game.ride.use(a.ride); else if (a.hand) this.game.sheets.tearHeld(); else if (a.sheet) { const s = a.sheet; if (!this.game.sheets.unpin(s.sheet)) { if (s.sheet.kind === 'paper') this.game.sheets.take(s); else s.sheet.ripThrough(s.node); } } else { a.dev.use(a.l, a.part); if (a.dev.echo !== false) this.game.net.used(a); } this.k = 0; return true; }
  update(dt) {
    this.game.camera.getWorldPosition(this.eye);
    for (const d of this.list) { d.inp = 0; } for (const w of this.wires) if (w.av) { if (w.a.dev.on && !w.was && !w.b.dev.dead) w.b.dev.feed(w.a.dev); w.was = w.a.dev.on; } else if (w.a.dev.out > 0) w.b.dev.inp = 1;
    for (const d of this.list) { let wired = false; for (const w of this.wires) if (w.b.dev === d && !w.av) { wired = true; break; } if (wired && !d.src && d.inp !== d.pin) { d.pin = d.inp; d.signal(d.inp); } else if (!wired) d.pin = undefined; }
    for (const d of this.list.slice()) if (d.prop.body.isValid()) d.tick(dt);
  }
  /** Per frame, outside the simulation: cables and the on-screen prompt. */
  frame(dt, playing) {
    for (const w of this.wires) w.update(); this.k -= dt; if (this.k > 0) return; this.k = 0.1; const a = playing ? this.look() : null; this.aim = a; if (this.game.friends) this.game.friends.aimedAt = (a && a.npc) || null; const el = this.prompt; if (!el) return; document.body.classList.toggle('can-use', !!a); { const c = a && a.dev && a.dev.car, t = c && a.dev.t; this.nearCar = c && !(t && t.drive) && !c.g.vehicles.driving ? c : null; document.body.classList.toggle('car-near', !!this.nearCar); }
  }
  openCopier(c) { if (this.game.net.replay) return; this.copier = c; if (this.game.ui.openCopier) this.game.ui.openCopier(c); }
}
