// softbody.js - what a blow does to a thing as a whole. destruction.js deals with the spot that was
// hit (dents, tears, splinters); here the rest of it gives way too: the whole body is driven in, leans
// over, is squashed down, its joints are strained by the new shape, sheet metal that has been worked
// too often comes in two, and for a moment everything shudders.
import * as THREE from 'three';
import * as M from './meshops.js';
import { clamp } from './map.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), _q = new THREE.Quaternion(), _p = V(), _o = V();
/** How far each stuff can be pushed out of shape before it is pointless: share of the height it may lean, and how well it caves in. */
const GIVE = { metal: [0.28, 1], plastic: [0.2, 0.85], card: [0.3, 1.2], wood: [0.15, 0], cloth: [0.1, 0.3], foam: [0.1, 0.5], rubber: [0.1, 0.5], film: [0.1, 0.5] };
/** These do not bend: they are carried along as they are. */
const STIFF = /^(glass|lcd|crt|ceramic|stone|pcb|food)$/;
const rigid = (m) => !!(m.ware || m.ofWare || m.hidden || STIFF.test(m.cls));

/** What a thing stands up to as a whole, in the units of destruction.js. */
export const sturdy = (mass) => 240 + 24 * mass;

/** The shudder that runs through a thing when it is struck: seen, not felt by anything else. */
export function jolt(prop, dir, a, soft = false) {
  const J = prop.jolt, t = J ? J.g.simTime - J.t0 : 9; if (J && J.a * Math.exp(-J.k * t) > a) return;
  prop.jolt = { g: prop.game || jolt.game, t0: jolt.game.simTime, a: Math.min(a, soft ? 0.09 : 0.055), x: Math.abs(dir.x), y: Math.abs(dir.y), z: Math.abs(dir.z), w: soft ? 34 : 68, k: soft ? 7 : 12 };
}
/** Called for every prop that is still shuddering, once a frame. */
export function shudder(p) {
  const J = p.jolt, t = J.g.simTime - J.t0, e = J.a * Math.exp(-J.k * t), s = e * Math.cos(J.w * t);
  if (e < 0.0012 || t > 1.2 || t < 0) { p.jolt = null; p.group.scale.set(1, 1, 1); return; }
  p.group.scale.set(1 - s * (J.x - 0.35), 1 - s * (J.y - 0.35), 1 - s * (J.z - 0.35));
}

const span = (ms) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const m of ms) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.lo[k]); hi[k] = Math.max(hi[k], m.hi[k]); } return [lo, hi]; };
/** Where something that reaches from lo to hi begins and ends along v. */
const along = (lo, hi, v) => { const c = [v.x, v.y, v.z]; let a = 0, b = 0; for (let k = 0; k < 3; k++) { a += c[k] * (c[k] > 0 ? lo[k] : hi[k]); b += c[k] * (c[k] > 0 ? hi[k] : lo[k]); } return [a, b]; };

/** One change of shape for the whole thing. F: { at, d, R, a: driven in; up, base, H, s: leaning; q, mid: squashed }. */
class Field {
  constructor(F) { Object.assign(this, F); this.R2 = F.R * F.R; }
  /** Move the points of a soup, and turn their normals with them. */
  run(P, N, n) {
    const { at, d, a, R2, up, base, H, s, q, mid } = this, f = 6 / this.R;
    for (let i = 0; i < n; i++) {
      const j = i * 3; let x = P[j], y = P[j + 1], z = P[j + 2], nx = 0, ny = 0, nz = 0; if (N) { nx = N[j]; ny = N[j + 1]; nz = N[j + 2]; }
      if (a) {
        const rx = x - at.x, ry = y - at.y, rz = z - at.z, h = rx * d.x + ry * d.y + rz * d.z, r2 = rx * rx + ry * ry + rz * rz + h * h * 0.7;
        if (r2 < R2) {
          const u = 1 - r2 / R2, w = u * u * a, b = this.crease ? (0.5 - Math.abs(M.noise3(x * f, y * f, z * f, this.seed))) * u * a * this.crease : 0;
          if (N) { const g = -4 * u * a / R2, gx = g * (rx + h * d.x * 0.7), gy = g * (ry + h * d.y * 0.7), gz = g * (rz + h * d.z * 0.7), k = (d.x * nx + d.y * ny + d.z * nz) / Math.max(0.3, 1 + d.x * gx + d.y * gy + d.z * gz); nx -= gx * k; ny -= gy * k; nz -= gz * k; }
          x += d.x * (w + b); y += d.y * (w + b); z += d.z * (w + b);
        }
      }
      if (s || q) {
        const t = x * up.x + y * up.y + z * up.z - base;
        if (q) { const l = t * q, wx = x - mid.x, wy = y - mid.y, wz = z - mid.z, v = wx * up.x + wy * up.y + wz * up.z, e = q * 0.3 * Math.min(1, Math.max(0, 4 * (t / H) * (1 - t / H))); x += (wx - up.x * v) * e - up.x * l; y += (wy - up.y * v) * e - up.y * l; z += (wz - up.z * v) * e - up.z * l; if (N) { const k = (nx * up.x + ny * up.y + nz * up.z) * q; nx += up.x * k; ny += up.y * k; nz += up.z * k; } }
        if (s) { const k = t / H; x += s.x * k; y += s.y * k; z += s.z * k; if (N) { const c = (s.x * nx + s.y * ny + s.z * nz) / H; nx -= up.x * c; ny -= up.y * c; nz -= up.z * c; } }
      }
      P[j] = x; P[j + 1] = y; P[j + 2] = z; if (N) { const l = Math.hypot(nx, ny, nz) || 1; N[j] = nx / l; N[j + 1] = ny / l; N[j + 2] = nz / l; }
    }
  }
  point(v) { const P = [v.x, v.y, v.z]; this.run(P, null, 1); v.set(P[0], P[1], P[2]); return v; }
}

/**
 * The whole thing gives way round a blow. Returns how hard it was hit, as a share of what it stands up to.
 * W is the blow as destruction.js describes it: { prop, D, d, E, at, tool }.
 */
export function cave(sys, c, W, gentle = false) {
  const { prop, D } = W, g = sys.game; if (W.tool === 'bullet' || prop.sect || prop.wreck || prop.debris || prop.carBit || prop.car || !D.members.length) return 0;
  if (prop.dev && prop.dev.lid && !prop.dev.lid.gone) return 0; // the lid of a laptop has a way of its own to bend
  const S = sturdy(prop.fixedMass || prop.body.mass()), x = clamp(gentle ? W.E / S : Math.max(W.E / S, W.E > 45 ? (c.cls === 'metal' || D.full > 25 ? 0.12 : 0.06) : 0), 0, 1.1); if (x < 0.012) return 0;
  const [lo, hi] = span(D.members), diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  jolt(prop, W.d, 0.008 + x * 0.06, c.cls === 'cloth' || c.cls === 'foam');
  if (diag < 0.14 || (prop.frag && diag < 0.35)) return x;
  // what it is mostly made of decides how it gives
  let lean = 0, soft = 0, all = 0; for (const m of D.members) { if (m.hidden) continue; const G = GIVE[m.cls]; all += m.area; if (!G) continue; lean += G[0] * m.area; soft += G[1] * m.area; } if (!all) return x; lean /= all; soft /= all;
  const own = Math.min(GIVE[c.cls] ? GIVE[c.cls][1] : soft * 0.5, soft * 1.6), tired = 1 / (1 + (D.cave || 0) * 0.3), up = V(0, 1, 0).applyQuaternion(_q.copy(prop.group.quaternion).invert());
  const [base, top] = along(lo, hi, up), H = Math.max(0.05, top - base), [, far] = along(lo, hi, W.d), room = Math.max(0, far - W.at.dot(W.d));
  // driven in: a wide hollow round the blow, never deeper than there is something left to give
  const R = clamp(diag * 0.42, 0.1, 0.95), a = own ? Math.min(diag * 0.17 * x * own * tired, room * 0.32) : 0;
  // leaning over, away from the blow, and squashed by one from above
  const dv = W.d.dot(up), side = W.d.clone().addScaledVector(up, -dv), h01 = clamp((W.at.dot(up) - base) / H, 0, 1), rack = D.rack ||= V(), s = side.multiplyScalar(0.3 * x * H * (0.25 + 0.75 * h01) * tired * Math.min(1, lean * 6) * (prop.still ? 0.4 : 1));
  const lim = lean * H, next = rack.clone().add(s); let over = 0; if (next.length() > lim) { over = next.length() - lim; next.setLength(lim); s.subVectors(next, rack); } rack.copy(next);
  const q = dv < -0.45 ? Math.min(0.2, 0.22 * x * soft * -dv * tired) * ((D.flat || 0) < 0.5 ? 1 : 0) : 0; if (q) D.flat = (D.flat || 0) + q;
  D.cave = (D.cave || 0) + x;
  if (a > 0.003 || s.length() > 0.003 || q > 0.003) {
    const F = new Field({ at: W.at.clone(), d: W.d, R, a: a > 0.003 ? a : 0, up, base, H, s: s.length() > 0.003 ? s : null, q, mid: V((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), crease: 0, seed: c.id }), room3 = g.isMobile ? 1100 : 2600;
    for (const m of D.members) {
      sys.own(m);
      if (rigid(m)) { _o.copy(F.point(_p.copy(m.mid))).sub(m.mid); if (_o.lengthSq() < 1e-7) continue; const mv = (P, n) => { for (let i = 0; i < n; i++) { P[i * 3] += _o.x; P[i * 3 + 1] += _o.y; P[i * 3 + 2] += _o.z; } }; for (const o of m.parts.values()) mv(o.P, o.n); if (m.marks) for (const k of m.marks) mv(k.soup.P, k.soup.n); }
      else {
        const near = F.a && reaches(F.at, R, m), sheet = near && GIVE[m.cls] && GIVE[m.cls][1] > 0.3 && m.diag > R * 0.45, fold = sheet && m === c; F.crease = fold ? 0.3 : 0; const A = F.a; if (!near || (GIVE[m.cls] && !GIVE[m.cls][1])) F.a = near ? A * 0.35 : 0;
        for (const [k, o] of m.parts) { const r = sheet ? M.refine(o, R * (fold ? 0.24 : 0.36), M.nearPoint(F.at, R), o.n / 3 + Math.min(room3, sys.room(D)), 4) : o; F.run(r.P, r.N, r.n); if (fold) M.relight(r, F.at, R * 0.66); m.parts.set(k, r); }
        if (m.marks) for (const k of m.marks) F.run(k.soup.P, k.soup.N, k.soup.n); F.a = A; F.crease = 0;
      }
      if (m.boxes) for (const b of m.boxes) { F.point(_p.set(b[0], b[1], b[2])); b[0] = _p.x; b[1] = _p.y; b[2] = _p.z; }
      m.pr = null; m.hull = null; m.shape = (m.shape || 0) + a * 0.5 + s.length() * 0.5; sys.finish(m);
    }
    for (const b of D.bonds) F.point(b.p); for (const m of D.members) for (const k of m.dents || []) F.point(k.p); D.changed = true;
  }
  if (gentle) return x;
  // the frame is out of true: hinges, screws and dowels near the blow are strained by it
  const strain = x * 0.6 + (over > 0 ? 0.12 + over / H : 0);
  for (const b of D.bonds) { if (b.hp <= 0 || b.a.ware || b.b.ware || b.a.ofWare || b.b.ofWare) continue; b.max = Math.max(b.max || 0, b.hp); const l = b.p.distanceTo(W.at) / R; b.hp -= b.max * strain / (1 + l * l * 1.4); if (b.hp <= 0) D.changed = D.split = true; else if (b.hp < b.max * 0.55 && !b.loose) { b.loose = true; (D.slack ||= []).push(b); } }
  return x;
}
const reaches = (p, r, m) => { let d = 0; const q = [p.x, p.y, p.z]; for (let k = 0; k < 3; k++) { const e = Math.max(m.lo[k] - q[k], 0, q[k] - m.hi[k]); d += e * e; } return d < r * r; };

/** Sheet metal that has been beaten out of shape again and again finally comes in two, right where it was hit last. */
export function worn(sys, c, W, x, frame) {
  if (c.cls !== 'metal' || !W.D.members.includes(c) || c.diag < 0.24) return; c.work = (c.work || 0) + x; const big = clamp(Math.sqrt(c.area / 1.5), 0.55, 1.35); if (c.work < 1.45 * big) return;
  c.work = 0; const A = frame.ax[0], s0 = clamp(W.at.dot(A.v), A.l + A.e * 0.28, A.h - A.e * 0.28); sys.part(c, W, A.v, s0, Math.min(0.07, c.diag * 0.06));
}
