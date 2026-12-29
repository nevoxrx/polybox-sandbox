// gestures.js - from 21 points of a hand to what it shows: a gesture, how far each finger is bent, and where the palm is and points.
// The points come from the fingers a headset tracks or from a camera; the rules are the same for both.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** wrist, then four points per finger from the root to the tip: thumb, index, middle, ring, little. */
const ROOT = [1, 5, 9, 13, 17], _a = V(), _b = V(), _c = V(), _m = new THREE.Matrix4();
export const XR_JOINTS = ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip', ...['index', 'middle', 'ring', 'pinky'].flatMap((f) => ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => `${f}-finger-${j}`))];

/** P: 21 points, UP: which way is up, for the thumb. Returns { name, bend[5], pinch, spread } */
export function read(P, up = V(0, 1, 0)) {
  const palm = Math.max(1e-6, P[0].distanceTo(P[9])), bend = [0, 0, 0, 0, 0];
  for (let i = 1; i < 5; i++) { const r = ROOT[i], a = _a.copy(P[r]).sub(P[0]).normalize(), b = _b.copy(P[r + 1]).sub(P[r]).normalize(), c = _c.copy(P[r + 3]).sub(P[r + 1]).normalize(), k = (1 - b.dot(c)) * 0.62 + (1 - a.dot(b)) * 0.42, near = P[r + 3].distanceTo(P[0]) / palm; bend[i] = clamp(k * 0.75 + clamp((1.75 - near) * 0.55, -0.2, 0.6), 0, 1); }
  // the thumb is out when its tip is far from the root of the index finger and from the middle finger
  const side = P[5].distanceTo(P[17]) / palm, out = Math.min(P[4].distanceTo(P[5]), P[4].distanceTo(P[10])) / palm; bend[0] = clamp(1.25 - out * 1.5, 0, 1); const straight = _a.copy(P[4]).sub(P[2]).normalize(), thumb = bend[0] < 0.42;
  const gap = P[4].distanceTo(P[8]) / palm, tip = P[8].distanceTo(P[0]) / palm, pinch = clamp((0.62 - gap) / 0.34, 0, 1), o = bend.map((b, i) => (i ? b < 0.42 : thumb)), shut = bend.map((b) => b > 0.52); let name = '';
  const four = shut[1] && shut[2] && shut[3] && shut[4], u = straight.dot(up);
  if (gap < 0.36 && tip > 1.12 && !(shut[2] && shut[3] && shut[4] && bend[1] > 0.8)) name = 'pinch';
  else if (four) name = thumb && u > 0.62 ? 'up' : thumb && u < -0.62 ? 'down' : 'fist';
  else if (o[1] && shut[2] && shut[3] && o[4]) name = 'rock'; else if (o[1] && shut[2] && shut[3] && shut[4]) name = thumb ? 'gun' : 'point'; else if (o[1] && o[2] && shut[3] && shut[4]) name = 'two'; else if (o[1] && o[2] && o[3] && shut[4]) name = 'three';
  else if (thumb && shut[1] && shut[2] && shut[3] && o[4]) name = 'call'; else if (o[1] && o[2] && o[3] && o[4]) name = 'palm';
  return { name, bend, pinch, side };
}

/** Fingers forward (-z), thumb side up (+y): the frame every hand in the game uses. right: whether it is a right hand. */
export function frame(P, p, q) {
  const f = _a.copy(P[9]).sub(P[0]).normalize(), y = _b.copy(P[5]).sub(P[17]); y.addScaledVector(f, -y.dot(f)).normalize(); const z = f.clone().negate(), x = _c.crossVectors(y, z); _m.makeBasis(x, y, z); q.setFromRotationMatrix(_m); p.copy(P[0]).lerp(P[9], 0.72); return p;
}

/** Two hands as an input device for the controls: 'R:fist' and so on, and a stick from dragging one hand. */
export class GestureDevice {
  constructor(id, name) { this.kind = 'hands'; this.id = id; this.name = name; this.style = 'hands'; this.v = {}; this.lx = this.ly = this.rx = this.ry = 0; this.eaten = new Set(); this.mod = {}; this.hit = new Set(); this.old = {}; this.H = { L: this.one(), R: this.one() }; this.t = 0; }
  one() { return { name: '', want: '', t: 0, on: false, p: V(), from: null, r: null }; }
  /** r: what read() said, p: where the hand is in metres in front of the player (x right, y up, z back). null when it is out of sight. */
  hand(s, r, p, dt, hold = 0.09) { const h = this.H[s]; h.on = !!r; h.r = r; if (!r) { h.t += dt; if (h.t > 0.25) h.name = h.want = ''; return; } h.p.copy(p); if (r.name === h.want) h.t += dt; else { h.want = r.name; h.t = 0; } if (h.want !== h.name && h.t >= (h.want === 'pinch' || h.name === 'pinch' ? hold * 0.6 : hold)) h.name = h.want; }
  /** g: the controls, for which gesture walks. */
  frame(ctl, dt) {
    this.t += dt; for (const s of ['R', 'L']) { const h = this.H[s]; for (const n of ['pinch', 'fist', 'point', 'gun', 'two', 'three', 'rock', 'call', 'up', 'down', 'palm']) this.v[`${s}:${n}`] = h.name === n ? 1 : 0; }
    const ctx = ctl.ctx === 'car' || ctl.ctx === 'air' ? ctl.ctx : 'foot', w = ctl.get('hands', ctx, 'walk'), s = w && w[0], h = s && this.H[s]; this.lx = this.ly = 0; for (const k of ['L', 'R']) if (k !== s || !h.on || this.v[w] < 0.5) this.H[k].from = null; if (!h || !h.on || this.v[w] < 0.5) return; if (!h.from) h.from = h.p.clone();
    const dx = (h.p.x - h.from.x) / 0.13, dy = Math.abs(h.p.y - h.from.y) > Math.abs(h.p.z - h.from.z) ? -(h.p.y - h.from.y) / 0.11 : (h.p.z - h.from.z) / 0.13; this.lx = clamp(dx, -1, 1); this.ly = clamp(dy, -1, 1); if (Math.abs(dx) > 1.6) h.from.x += (dx - Math.sign(dx) * 1.6) * 0.13; 
  }
}
