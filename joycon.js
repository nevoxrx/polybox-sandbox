// joycon.js - Joy-Cons over WebHID (Chrome and Edge on a computer): buttons, sticks, the six motion axes and vibration. A Joy-Con
// has three accelerometers and three gyroscopes. That tells exactly how it is turned and how hard it is swung, but not where it is
// in the room, so the hand it stands for hangs on an arm that turns with it.
import * as THREE from 'three';

const NIN = 0x057e, IDS = { 0x2006: 'L', 0x2007: 'R', 0x2009: 'P' };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const RAD = Math.PI / 180 / 14.247, G1 = 1 / 4096, _q = new THREE.Quaternion(), _v = V(), _u = V(), UP = V(0, 1, 0);

/** The two frequencies and one strength of the linear motor, packed into four bytes. */
export function rumbleBytes(low, high, amp) {
  const a = clamp(amp, 0, 1); if (a < 0.01) return [0x00, 0x01, 0x40, 0x40]; const hf = (Math.round(Math.log2(clamp(high, 82, 1252) / 10) * 32) - 0x60) * 4, lf = Math.round(Math.log2(clamp(low, 41, 626) / 10) * 32) - 0x40, l = Math.log2(a * 1000) * 32;
  const e = Math.round(clamp(a < 0.117 ? (l - 0x60) / (5 - a * a) - 1 : a < 0.23 ? l - 0x60 - 0x5c : (l - 0x60) * 2 - 0xf6, 0, 100)), odd = e % 2, k = (e - odd) / 2; return [hf & 0xff, ((e * 2) & 0xfe) + ((hf >> 8) & 1), (lf & 0x7f) + (odd ? 0x80 : 0), (0x40 + k) & 0xff];
}

/** One half (or a Pro Controller): turns raw reports into buttons, a stick and an orientation. */
export class Half {
  constructor(dev, side) {
    this.dev = dev; this.side = side; this.n = 0; this.btn = 0; this.q = new THREE.Quaternion(); this.fix = new THREE.Quaternion(); this.w = V(); this.acc = V(0, 1, 0); this.bias = V(); this.still = 0; this.sum = V(); this.st = { L: this.stick(), R: this.stick() }; this.t = 0; this.turned = { yaw: 0, pitch: 0 }; this.seen = 0;
  }
  stick() { return { x: 0, y: 0, cx: 2048, cy: 2048, rx: 1150, ry: 1150, n: 0 }; }
  async open() {
    if (!this.dev.opened) await this.dev.open(); this.dev.oninputreport = (e) => this.report(e.reportId, e.data); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await this.sub(0x40, [1]); await wait(60); await this.sub(0x48, [1]); await wait(60); await this.sub(0x03, [0x30]); await wait(60); await this.sub(0x30, [1]);
  }
  async sub(cmd, args) { const [a, b, c, d] = [0x00, 0x01, 0x40, 0x40]; try { await this.dev.sendReport(0x01, new Uint8Array([this.n++ & 15, a, b, c, d, a, b, c, d, cmd, ...args])); } catch { /* it went to sleep */ } }
  async pulse(k, ms) { const B = rumbleBytes(150, 280, k), send = (b) => this.dev.sendReport(0x10, new Uint8Array([this.n++ & 15, ...b, ...b])).catch(() => {}); const now = performance.now(); if (now < this.pt && k <= this.pk) return; this.pt = now + ms; this.pk = k; send(B); clearTimeout(this.pe); this.pe = setTimeout(() => send(rumbleBytes(160, 320, 0)), ms); }
  axis(s, a, b) { if (!a && !b) return; if (s.n < 12) { if (Math.abs(a - 2048) < 520 && Math.abs(b - 2048) < 520) { s.cx += (a - s.cx) / (s.n + 1); s.cy += (b - s.cy) / (s.n + 1); s.n++; } } const x = a - s.cx, y = b - s.cy; s.rx = Math.max(s.rx, Math.abs(x)); s.ry = Math.max(s.ry, Math.abs(y)); s.x = clamp(x / s.rx, -1, 1); s.y = clamp(-y / s.ry, -1, 1); }
  /** Layout of report 0x30: timer, battery, three button bytes, two sticks of 12 + 12 bits, vibration, then three motion samples. */
  report(id, d) {
    if (id !== 0x30 && id !== 0x21) return; this.seen = performance.now(); this.bat = d.getUint8(1) >> 5; this.btn = d.getUint8(2) | (d.getUint8(3) << 8) | (d.getUint8(4) << 16);
    for (const [k, o] of [['L', 5], ['R', 8]]) if (this.side === 'P' || this.side === k) this.axis(this.st[k], d.getUint8(o) | ((d.getUint8(o + 1) & 15) << 8), (d.getUint8(o + 1) >> 4) | (d.getUint8(o + 2) << 4)); if (id !== 0x30 || d.byteLength < 48) return;
    for (let i = 0; i < 3; i++) { const o = 12 + i * 12, r = (n) => d.getInt16(o + n * 2, true); this.sample(r(0), r(1), r(2), r(3), r(4), r(5), 0.005); }
  }
  /** x towards the triggers, y to the left, z out of the buttons; on the right half y and z are the other way round. */
  sample(ax, ay, az, gx, gy, gz, h) {
    const f = this.side === 'R' ? -1 : 1, A = _u.set(-ay * f, az * f, -ax).multiplyScalar(G1), W = this.sum.set(-gy * f, gz * f, -gx).multiplyScalar(RAD), g = A.length(); this.acc.copy(A);
    // lying still, whatever the gyroscopes still say is their own error
    const d = _v.copy(W).sub(this.bias).length(); if (d < 0.06 && Math.abs(g - 1) < 0.05) { if ((this.still += h) > 0.6) this.bias.lerp(W, 0.02); } else this.still = 0; W.sub(this.bias); this.w.copy(W);
    const a = W.length() * h; if (a > 1e-7) this.q.multiply(_q.setFromAxisAngle(_v.copy(W).normalize(), a)).normalize();
    // down is always down: gravity pulls the estimate back, and only when nothing else pulls
    if (g > 0.75 && g < 1.25) { const up = A.normalize().applyQuaternion(this.q), k = this.still > 0.2 ? 0.05 : 0.012; _q.setFromUnitVectors(up, UP); if (Math.abs(_q.w) < 0.9999999) { const an = 2 * Math.acos(clamp(_q.w, -1, 1)), s = Math.sqrt(Math.max(1e-12, 1 - _q.w * _q.w)); this.q.premultiply(_q.setFromAxisAngle(_v.set(_q.x / s, _q.y / s, _q.z / s), an * k)); } }
    // for aiming: turning about the real vertical, and nodding about the side of the hand
    _v.copy(W).applyQuaternion(this.q); this.turned.yaw += _v.y * h; const side = V(1, 0, 0).applyQuaternion(this.q); side.y = 0; if (side.lengthSq() > 0.05) this.turned.pitch += _v.dot(side.normalize()) * h;
  }
  centre() { const f = V(0, 0, -1).applyQuaternion(this.q); this.fix.setFromAxisAngle(UP, -Math.atan2(-f.x, -f.z)); }
  /** How it is turned, with straight ahead where it was centred. */
  pose(out) { return out.copy(this.fix).multiply(this.q); }
}

const BITS = { R: { X: 0, Y: 1, A: 2, B: 3, SRr: 4, SLr: 5, RB: 6, RT: 7, Start: 9, RS: 10, Home: 12 }, L: { Back: 8, LS: 11, Cap: 13, Down: 16, Up: 17, Right: 18, Left: 19, SRl: 20, SLl: 21, LB: 22, LT: 23 } };

export class JoyCons {
  constructor(ctl) { this.c = ctl; this.H = new Map(); this.dev = null; if (this.can) navigator.hid.addEventListener('disconnect', (e) => { for (const [k, h] of this.H) if (h.dev === e.device) this.H.delete(k); this.make(); }); }
  get can() { return typeof navigator !== 'undefined' && !!navigator.hid; }
  get live() { return this.H.size > 0; }
  has(s) { return s === 'any' ? this.H.size > 0 : this.H.has(s); }
  /** Halves the player has allowed before connect by themselves. */
  async back() { if (!this.can) return; try { for (const d of await navigator.hid.getDevices()) if (d.vendorId === NIN && IDS[d.productId]) await this.add(d); } catch (e) { console.warn('Joy-Con', e && e.message); } }
  /** Must come from a click: the browser shows its own list. One half at a time. */
  async ask() { if (!this.can) return 0; const L = await navigator.hid.requestDevice({ filters: Object.keys(IDS).map((p) => ({ vendorId: NIN, productId: +p })) }); let n = 0; for (const d of L) if (await this.add(d)) n++; return n; }
  async add(d) { const s = IDS[d.productId]; if (!s) return false; const h = new Half(d, s); try { await h.open(); } catch (e) { console.warn('Joy-Con', e && e.message); return false; } this.H.set(s, h); this.make(); setTimeout(() => h.centre(), 900); return true; }
  make() { this.dev = null; if (!this.H.size) return; const n = [...this.H.keys()].sort().join(''); this.half = n; }
  device() {
    if (!this.H.size) return null; if (!this.dev) { const D = this.dev = { kind: 'joy', id: 'hid', style: 'joy', name: this.H.has('P') ? 'Pro Controller' : this.H.size > 1 ? 'Joy-Cons with motion' : `Joy-Con (${this.half}) with motion`, v: {}, lx: 0, ly: 0, rx: 0, ry: 0, eaten: new Set(), mod: {}, hit: new Set(), old: {}, half: this.half }; D.pulse = (k, ms) => { for (const h of this.H.values()) h.pulse(k, ms); }; }
    const D = this.dev, L = this.H.get('L') || this.H.get('P'), R = this.H.get('R') || this.H.get('P'); for (const [s, h] of [['L', L], ['R', R]]) for (const [n, b] of Object.entries(BITS[s])) D.v[n] = h && (h.btn >> b) & 1 ? 1 : 0; D.lx = L ? L.st.L.x : 0; D.ly = L ? L.st.L.y : 0; D.rx = R ? R.st.R.x : 0; D.ry = R ? R.st.R.y : 0;
    // a single half has a single stick: it walks, and looks while one of its side buttons is held
    if (this.H.size === 1 && !this.H.has('P')) { const one = L ? 'L' : 'R', x = one === 'L' ? D.lx : D.rx, y = one === 'L' ? D.ly : D.ry, look = D.v[one === 'L' ? 'SRl' : 'SRr']; D.lx = look ? 0 : x; D.ly = look ? 0 : y; D.rx = look ? x : 0; D.ry = look ? y : 0; }
    for (const [n, x] of [['L<', -D.lx], ['L>', D.lx], ['L^', -D.ly], ['Lv', D.ly], ['R<', -D.rx], ['R>', D.rx], ['R^', -D.ry], ['Rv', D.ry]]) D.v[n] = x > 0.62 ? x : 0; return D;
  }
  frame() {}
  /** Where the hand would be: the elbow rests beside the body, the forearm points where the controller points. head: where the eyes are. */
  arm(s, p, q, head = null) { const h = this.H.get(s); if (!h) return false; const k = s === 'R' ? 1 : -1; h.pose(q); p.set(0, 0, -0.34).applyQuaternion(q); p.x += k * 0.2; p.y -= 0.32; p.z -= 0.14; if (head) p.add(head); return true; }
  centre() { for (const h of this.H.values()) h.centre(); }
  /** How far the aiming half was turned since the last picture, in radians, and how fast it turns now. */
  turn() { const h = this.H.get('R') || this.H.get('P') || this.H.get('L'); if (!h) return null; const o = { yaw: h.turned.yaw, pitch: h.turned.pitch, wx: h.w.x, wy: h.w.y, wz: h.w.z }; h.turned.yaw = h.turned.pitch = 0; return o; }
}
