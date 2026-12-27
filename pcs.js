/**
 * The computers of the sandbox: a gaming PC, a gaming monitor or a laptop gets its desktop here the first time it runs, the
 * other players see the same windows on it, and the whole desk can be put into the world in one go.
 */
import * as THREE from 'three';
import { Win12 } from './win12.js';
import { View } from './winapps.js';
import './camweb.js';
import './wingames.js';
import { KINDS } from './devices.js';
import { IpCam } from './ipcam.js';
import { addAsset, assetIcon, setAssetIcon, assetDef } from './assets.js';
import { propTypes } from './map.js';

KINDS.ipcam = (s, p) => new IpCam(s, p);
const real = () => performance.now() / 1000, SCREENS = new Set(['monitor', 'pc', 'laptop', 'tv']), MOST = 6000;
export const SETUP = 'set_gaming';
export const isSetup = (kind) => kind === SETUP;
/** What stands on the desk: which thing, how far to the right, how far to the back, turned how much. */
const DESK = [['monitor_wide', 0, -0.17, 0], ['pc_gaming', 0.62, -0.10, 0], ['keyboard', 0, 0.20, 0], ['ipcam', -0.58, -0.16, 0.5]];

/** The desk as one thing in the spawn menu. Its picture is put together from those of its parts. */
export async function addSetup() {
  if (!assetDef('monitor_wide')) return; addAsset({ id: SETUP, kind: 'prop', name: 'Gaming Setup', cat: 'Electronics', sec: null, phys: 'plastic', mass: 30, buoy: 0.8, half: 0.4, entity: false, sheet: true, cols: [{ t: 'box', a: [0.6, 0.4, 0.35] }], lo: [-0.6, -0.4, -0.35], hi: [0.6, 0.4, 0.35] }, () => [{ key: 'card_white', geo: new THREE.BoxGeometry(1.2, 0.8, 0.7).toNonIndexed() }]);
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 128; for (const [id, x, y, s] of [['table', 8, 38, 112], ['pc_gaming', 74, 14, 50], ['monitor_wide', 12, 2, 74], ['keyboard', 22, 48, 44]]) { const u = assetIcon(id); if (!u) continue; const im = new Image(); im.src = u; try { await im.decode(); } catch { continue; } g.drawImage(im, x, y, s, s); } setAssetIcon(SETUP, c.toDataURL('image/png'));
}

export class PCs {
  constructor(game) {
    this.g = game; this.wait = new Map(); this.icons = new Map(); game.makeOS = (d) => this.make(d); game.iconOf = (k) => this.icon(k); game.deliver = (k) => this.deliver(k); const N = game.net; N.tap('os', (P, d) => this.told(P, d)); N.tap('whole', (to) => this.whole(to));
  }
  make(d) { const g = this.g, os = new Win12(g, d, { user: g.net.on ? g.net.myName : g.net.nick || 'Player' }); os.files = new View(g.disk, os); os.pic = 0; os.onChange = (soft) => this.changed(d, soft); os.onVol = (v) => { if (os.mine !== false) g.board.pcVol = v; }; os.onOff = () => { if (g.desk.dev && g.desk.os === os) g.desk.leave(); this.power(d, false); }; return os; }
  /** Whether a device can have a desktop of its own. */
  owns(d) { return d.kind === 'pc' ? !!d.win : d.kind === 'monitor' ? !!d.smart : d.kind === 'laptop'; }

  /* ------------------------------------------------ the same for everybody ------------------------------------------------ */
  get up() { const N = this.g.net; return N.on && N.live && !N.replay; }
  power(d, v) { if (d.dead || d.on === !!v) return; d.toggle(!!v); if (this.up && d.prop.nid) this.g.net.send('os', [d.prop.nid, d.on ? 1 : 0]); }
  changed(d, soft) { const os = d._os; if (!os || !os.mine || this.hush || !this.up || !d.prop.nid || !this.g.net.players.size) return; const t = real(), at = Math.max(t + (soft ? 0.45 : 0.12), (os.sentT || 0) + 0.5), was = this.wait.get(d); if (!was || at < was) this.wait.set(d, at); }
  /** The picture of a desktop in words, small enough to travel. */
  words(os) { const o = os.save(); let s = JSON.stringify(o); while (s.length > MOST) { let b = null, n = 40; for (const w of o.w) { const k = JSON.stringify(w[9]).length; if (k > n) { n = k; b = w; } } if (!b) return null; b[9] = 0; s = JSON.stringify(o); } return s; }
  tell(d, to = null) { const os = d._os; if (!os || !d.prop.nid || !d.on) return; const s = this.words(os); if (!s || (!to && s === os.said)) return; if (!to) { os.said = s; os.sentT = real(); } this.g.net.send('os', [d.prop.nid, 1, s], to); }
  told(P, d) {
    if (!Array.isArray(d) || typeof d[0] !== 'string') return; const p = this.g.net.find(d[0]), v = p && p.dev; if (!v || v.dead || !SCREENS.has(v.kind)) return; const on = !!d[1]; this.hush = true; try { if (v.on !== on) this.g.net.act(() => v.toggle(on)); if (!on || typeof d[2] !== 'string' || d[2].length > MOST + 200 || !this.owns(v)) return; const os = v._os || (v._os = this.make(v)); let o = null; try { o = JSON.parse(d[2]); } catch { return; } if (this.g.desk.os === os && this.g.desk.on && os.press) return; os.mine = false; os.owner = P.name; if (os.locked) os.user = P.name; os.load(o); os.said = null; } finally { this.hush = false; }
  }
  whole(to) { if (!this.g.net.host) return; let n = 0; for (const d of this.g.devices.list) { if (!SCREENS.has(d.kind) || d.dead || !d.prop.nid || n > 90) continue; if (d._os && d.on) this.tell(d, to); else if (d.on) this.g.net.send('os', [d.prop.nid, 1], to); else continue; n++; } }
  frame() { if (!this.wait.size) return; const t = real(); for (const [d, at] of this.wait) if (t >= at) { this.wait.delete(d); if (this.up && this.g.devices.list.includes(d) && d._os && d._os.mine) this.tell(d); } }

  /* ------------------------------------------------ the shop ------------------------------------------------ */
  icon(k) { let i = this.icons.get(k); if (!i) { const u = assetIcon(k); if (!u) return null; i = new Image(); i.src = u; this.icons.set(k, i); } return i.complete && i.naturalWidth ? i : null; }
  /** Something bought on the computer lands beside the player. */
  deliver(k) {
    const g = this.g; if (!propTypes().some((q) => q.id === k)) { if (!g.more) return false; g.more().then((ok) => { if (ok && propTypes().some((q) => q.id === k)) this.deliver(k); }); return true; }
    const P = g.player, y = P.yaw, s = (this.side = -(this.side || 1)), b = 0.75 + Math.random() * 0.5, x = P.position.x + Math.sin(y) * b + Math.cos(y) * s * 1.15, z = P.position.z + Math.cos(y) * b - Math.sin(y) * s * 1.15, p = g.map.addProp(k, x, P.position.y + 1.15 + g.map.propBottom(k), z, y + Math.PI, true); if (!p) return false; g.pushUndo({ type: 'prop', obj: p }); return true;
  }
  /** The desk with everything on it, standing at a place on the floor and facing the player. */
  async setup(at, yaw) {
    const g = this.g, map = g.map.id; if (!DESK.every(([k]) => assetDef(k)) && g.more) await g.more(); if (g.map.id !== map) return null; const M = g.map, L = [], put = (k, r, f, t, y) => { const c = Math.cos(yaw), s = Math.sin(yaw), p = M.addProp(k, at.x + r * c + f * s, y + M.propBottom(k) + 0.004, at.z - r * s + f * c, yaw + t, true); if (p) L.push(p); return p; };
    const T = put('table', 0, 0, 0, at.y); if (!T) return null; const W = assetDef('table').meta, top = at.y + 0.004 + M.propBottom('table') + W.hi[1], k = Math.min(1, (W.hi[0] - 0.16) / 0.66); for (const [id, r, f, t] of DESK) if (assetDef(id)) put(id, r * k, f, t, top);
    for (const p of L) if (p.dev && (p.dev.kind === 'pc' || p.dev.kind === 'monitor')) p.dev.toggle(true); g.pushUndo({ type: 'fn', undo: () => { let n = 0; for (const p of L) if (M.props.includes(p)) { M.removeProp(p); n++; } return n > 0; } }); return L;
  }
}
