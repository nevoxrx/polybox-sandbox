/**
 * Playing together. One player hosts: their game runs the people and answers for everything nobody else is touching.
 * Every player runs their own character, the vehicle they drive and the things they hold, hit or stand next to, and
 * tells the others where those are. Everything that comes in was written by another browser, so every field is checked.
 */
import * as THREE from 'three';
import { best, newCode, cleanCode, MAX } from './link.js';
import { WEAPONS } from './weapons.js';
import { Acts } from './acts.js';
import { ARCHETYPES } from './characters.js';
import { geared } from './outfits.js';
import { propTypes } from './map.js';
import { VoiceChat } from './voicechat.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), _a = V(), _b = V(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _m = new THREE.Matrix4(), UP = V(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), rand = (a, b) => a + Math.random() * (b - a);
const num = (v, lo = -2e4, hi = 2e4, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d), txt = (v, n = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').slice(0, n) : ''), id0 = (v) => (typeof v === 'string' && v.length < 90 ? v : null);
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, real = () => performance.now() / 1000, on3 = (a) => Array.isArray(a) && a.length >= 3;
const isGun = (d) => !!d && !d.tool && !d.melee && !d.art;
export const PROTO = 3;
const MIC = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500a3.700 3.700 0 0 0-3.700 3.700v5.600a3.700 3.700 0 0 0 7.400 0V6.200A3.700 3.700 0 0 0 12 2.500z" fill="currentColor"/><path d="M5.200 11.200v.8a6.800 6.800 0 0 0 13.600 0v-.8M12 18.800v2.800M8.200 21.600h7.600" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linecap="round"/></svg>`;
const ARCH = new Map(ARCHETYPES.map((a) => [a.id, a])), TOOLS = ['blunt', 'claw', 'edge', 'bullet', 'impact', 'blast'];
const ORDER = new Set(['new', 'gone', 'rest', 'pin', 'clear', 'look', 'hits', 'boom', 'wreck', 'skin', 'shelf', 'dev']), AFTER = new Set(['os', 'cam', 'ink']), SCREEN = /^(monitor|pc|laptop|tv)$/;
const F = { crouch: 1, dead: 2, aim: 4, talk: 8, fly: 16, foe: 32 }, NF = { aim: 1, panic: 2, crouch: 4, swing: 8, hands: 16, talk: 32 };
const pose = (b) => { const t = b.translation(), q = b.rotation(); return [r3(t.x), r3(t.y), r3(t.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; };
const quat = (a, i, o = new THREE.Quaternion()) => { o.set(num(a[i], -1, 1), num(a[i + 1], -1, 1), num(a[i + 2], -1, 1), num(a[i + 3], -1, 1, 1)); return o.lengthSq() < 0.2 ? o.identity() : o.normalize(); };

/** Where something is heard to be: glides towards the newest word and carries on for a moment when words are late. */
class Track {
  constructor() { this.t = -1; this.p = V(); this.v = V(); this.cur = V(); this.yaw = 0; this.y = 0; }
  /** On a train: r = [which one, where in it, which way they face there]. They stay on it however fast it goes. */
  board(R, r) { const T = R && Array.isArray(r) ? R.trains[num(r[0], 0, 40) | 0] : null; if (!T) { if (this.on) { this.on = null; this.cur.copy(this.p); this.v.set(0, 0, 0); } return; } const x = num(r[1], -6, 6), y = num(r[2], -3, 12), z = num(r[3], -260, 260); if (!this.on || this.on.T !== T) this.on = { T, p: V(x, y, z), to: V(x, y, z), yaw: 0 }; this.on.to.set(x, y, z); this.on.yaw = num(r[4], -7, 7); }
  ride(dt) { const o = this.on, T = o.T, l = o.p; if (l.distanceToSquared(o.to) > 30) l.copy(o.to); else l.lerp(o.to, Math.min(1, dt * 10)); const j = T.carAt(l.z); if (T.far > 120) T.pose(T.s, j); const y = T.out(l, this.cur); this.y += wrap(y + o.yaw - this.y) * Math.min(1, dt * 14); this.v.set(Math.sin(y) * T.v, 0, Math.cos(y) * T.v); return this.cur; }
  put(x, y, z, yaw) { if (this.on) { this.p.set(x, y, z); this.yaw = yaw; this.t = real(); return; } const t = real(), d = t - this.t; if (this.t < 0 || d > 1.5) this.v.set(0, 0, 0); else if (d > 0.012) { _a.set((x - this.p.x) / d, (y - this.p.y) / d, (z - this.p.z) / d); if (_a.length() > 60) _a.set(0, 0, 0); this.v.lerp(_a, 0.7); } this.p.set(x, y, z); this.yaw = yaw; if (this.t < 0) { this.cur.copy(this.p); this.y = yaw; } this.t = t; }
  step(dt) { if (this.on) return this.ride(dt); const age = Math.min(0.3, real() - this.t), g = _a.copy(this.p).addScaledVector(this.v, age); if (g.distanceToSquared(this.cur) > 20) this.cur.copy(g); else { if (real() - this.t < 0.45) this.cur.addScaledVector(this.v, dt); this.cur.lerp(g, Math.min(1, dt * 10)); } this.y += wrap(this.yaw - this.y) * Math.min(1, dt * 12); return this.cur; }
}

/** Another player, seen from here. */
class Player {
  constructor(net, id) { this.net = net; this.id = id; this.name = 'Player'; this.model = 'kodii'; this.tr = new Track(); this.hp = 100; this.flags = 0; this.w = null; this.pitch = 0; this.map = null; this.npc = null; this.seat = null; this.role = null; this.heard = real(); this.ready = false; }
  get dead() { return !!(this.flags & F.dead); }
  /** Stands in for the local player wherever an NPC looks for one. */
  get stand() { const me = this; return this._s ||= { remote: this, position: this.tr.cur, velocity: this.tr.v, get yaw() { return me.tr.y - Math.PI; }, get pitch() { return me.pitch; }, get speed() { return Math.hypot(me.tr.v.x, me.tr.v.z); }, get health() { return me.hp; }, get dead() { return me.dead || !me.npc; }, get crouch() { return !!(me.flags & F.crouch); }, get puppet() { return me.npc; }, grounded: true, inWater: false, fly: false, hurt(d, from, kind) { me.net.send('hurt', [Math.round(num(d, 0, 500)), kind || 'gunshot', from ? [r2(from.x), r2(from.y || 0), r2(from.z)] : null, 0], me.id); } }; }
}

/** Keeps a vehicle on the path another player drives it along. */
class NetRail {
  constructor(net, c, by) { this.net = net; this.c = c; this.by = by; this.t = real(); this.p = V().copy(c.body.translation()); this.q = new THREE.Quaternion().copy(c.body.rotation()); this.v = V(); this.cur = this.p.clone(); this.cq = this.q.clone(); this.v0 = 0; c.rail = this; c.prop.rail = true; c.body.setBodyType(net.g.RAPIER.RigidBodyType.KinematicPositionBased, true); }
  put(p, q, v) { this.p.copy(p); this.q.copy(q); this.v.copy(v); this.t = real(); if (this.cur.distanceToSquared(p) > Math.max(100, v.lengthSq() * 0.6)) { this.cur.copy(p); this.cq.copy(q); } }
  step(h) {
    const c = this.c, far = c.isAir && c.agl > 30 ? 1.6 : 0.35, age = Math.min(far, real() - this.t), late = real() - this.t > far + 0.15; if (!late) this.cur.addScaledVector(this.v, h); this.cur.lerp(_a.copy(this.p).addScaledVector(this.v, age), Math.min(1, h * 9)); this.cq.slerp(this.q, Math.min(1, h * 10));
    c.body.setNextKinematicTranslation(this.cur); c.body.setNextKinematicRotation(this.cq); const v = late ? _b.set(0, 0, 0) : this.v; if (c.load) c.load(0); c.lv && c.lv.copy(v); const f = _a.set(0, 0, 1).applyQuaternion(this.cq), fw = v.dot(f); c.v = fw; if (!c.st) return; c.st[0] = v.x; c.st[1] = v.y; c.st[2] = v.z; if (c.isAir) { c.air = v.length(); if (c.tx !== undefined) { c.tx = this.cur.x; c.ty = this.cur.y; c.tz = this.cur.z; } if (c.npc && c.npc.net) c.npc.v = v.length(); if (c.height) c.agl = clamp(this.cur.y - c.height(this.cur.x, this.cur.z), 0, 2000); if (c.spools) try { c.spools(h); } catch { /* a type without engines */ } }
    for (const w of c.wheels || []) if (!w.off && w.r) { w.om = c.isAir && !c.onG ? w.om * 0.99 : fw / w.r; w.roll += w.om * h; }
  }
  /** Bumped or grabbed by somebody here: a vehicle nobody sits in is taken over, one that is being driven stays with its driver. */
  free() { if (this.c.rail === this && !this.manned && !this.net.replay) this.net.claim(this.c.prop, 3); }
  /** In the air, or rolling fast enough to break something. */
  get aloft() { const c = this.c; return !!c.isAir && c.body.isValid() && ((c.agl ?? 0) > (c.S ? Math.max(2.5, c.S.L * 0.16) : 2.5) || this.v.lengthSq() > 144); }
  /** Whether it is time to let the physics here have it. A bad line, or a phone that froze for a moment, never drops an aircraft that somebody else is flying. */
  stale(now) {
    const q = now - this.t, man = this.manned; if (q < (man ? 4 : 1.5)) return false; if (man) return false; if (!this.aloft) return true;
    const P = this.net.players.get(this.by); if (!this.net.host) return q > 60; return !P || now - P.heard < 1; // the host takes over what nobody flies any more, once its pilot is known to be there and silent about it
  }
  get manned() { const p = this.net.players.get(this.by); return !!(p && p.seat && p.seat.c === this.c && p.seat.s && p.seat.s.drive); }
  off() { const c = this.c; if (c.rail !== this) return; c.rail = null; c.prop.rail = false; if (c.npc && c.npc.net) c.npc = null; if (!c.body.isValid()) return; c.body.setBodyType(this.net.g.RAPIER.RigidBodyType.Dynamic, true); const v = real() - this.t < 0.6 || this.aloft ? this.v : _b.set(0, 0, 0); c.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true); c.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }
}

/** At most so many at once, and so many a second after that. */
class Purse { constructor(most, per) { this.most = most; this.per = per; this.n = most; this.t = real(); } take() { const t = real(); this.n = Math.min(this.most, this.n + (t - this.t) * this.per); this.t = t; if (this.n < 1) return false; this.n--; return true; } }

export class Net {
  constructor(game) {
    this.g = game; this.on = false; this.host = false; this.link = null; this.code = ''; this.title = ''; this.mode = 'sandbox'; this.pvp = true; this.players = new Map(); this.ids = new Map(); this.n = 0; this.nn = 0; this.replay = 0; this.quiet = 0; this.booming = 0; this.told = new Purse(24, 6); this.felt = new Purse(20, 5); this.live = false; this.moving = new Set(); this.fresh = []; this.hits = []; this.people = new Map(); this.boomed = new Set(); this.lastBoom = []; this.known = new Map(); this.pile = []; this.busy = false; this.t = 0; this.npcAt = 0; this.propAt = 0; this.taps = new Map(); this.home = [];
    try { this.nick = txt(localStorage.getItem('polybox.nick') || '', 16); } catch { this.nick = ''; }
    const el = document.createElement('div'); el.id = 'nametags'; (document.getElementById('hud') || document.body).append(el); this.layer = el; this.tags = new Map();
    this.wrap(); document.addEventListener('visibilitychange', () => { clearInterval(this.hidden); if (document.hidden && this.on) this.hidden = setInterval(() => this.tick(1), 1000); this.awake(); }); this.tag();
  }
  get guest() { return this.on && !this.host; }
  get me() { return this.link ? this.link.id : null; }
  get myName() { return this.nick || this.g.friends?.playerName || 'Player'; }
  setNick(s) { this.nick = txt(s, 16).trim(); try { localStorage.setItem('polybox.nick', this.nick); } catch { /* no storage here */ } if (this.on) this.send('who', this.card()); }
  card() { const s = this.g.settings; return { name: this.myName, model: this.g.look || 'kodii', role: this.role || null, op: this.g.voicechat && this.g.voicechat.canHear ? 1 : 0 }; }
  /** Listen for one kind of message. Several parts of the game may listen to the same one. */
  /** A guest's hit on somebody who had no number yet when it was fired. */
  hitFor(P, d) { HEAR.nh.call(this, P, d); }
  tap(type, f) { const was = this.taps.get(type); this.taps.set(type, was ? (...a) => { was(...a); f(...a); } : f); }
  send(type, data, to = null) { if (this.on || this.link) this.link && this.link.send(type, data, to); }
  /** Do something because another player did it: nothing of it is told onwards. */
  act(f) { this.replay++; try { return f(); } catch (e) { console.warn('replay', e); return null; } finally { this.replay--; } }
  /** Do something this player asked for by hand: it counts for everybody, whoever the thing is next to. */
  mine(f) { this.own = (this.own || 0) + 1; try { return f(); } finally { this.own--; } }

  /* ------------------------------------------------ opening, joining, leaving ------------------------------------------------ */
  async open(o = {}) {
    const K = await best(); if (!K) throw new Error('This page cannot connect to other players here'); if (this.link) this.leave();
    const L = new K(newCode(), true); L.max = clamp(Math.round(o.max || MAX), 2, MAX); L.pic = o.pic || null; this.since = real(); this.title = txt(o.title, 28).trim() || `${this.myName}'s server`; this.mode = o.mode === 'rp' ? 'rp' : 'sandbox'; this.pvp = o.pvp !== false; const map = o.map || this.g.map.id;
    L.card = () => ({ code: L.code, name: this.title, by: this.myName, map: this.live ? this.g.map.id : map, n: this.players.size + 1, max: L.max, mode: this.mode, up: Math.round(real() - this.since) }); this.hook(L); L.onCode = (c) => { if (this.link === L) this.code = c; }; this.link = L; try { await L.start(); } catch (e) { this.link = null; throw e; }
    this.host = true; this.code = L.code; this.begin(); if (!(await this.g.loadMap(map))) { this.leave(); throw new Error('That map could not be loaded'); } this.live = true; if (!this.on) throw new Error('The connection was lost'); this.g.onNet && this.g.onNet('open'); return this.code;
  }
  async join(code) {
    const K = await best(); if (!K) throw new Error('This page cannot connect to other players here'); if (this.link) this.leave(); const L = new K(cleanCode(code), false); this.hook(L); this.link = L; this.host = false; this.live = false;
    try { await L.start(); const w = await new Promise((ok, no) => { const late = setTimeout(() => no(new Error('The server did not answer')), 20000); this.welcome = (d) => { clearTimeout(late); ok(d); }; this.refused = (s) => { clearTimeout(late); no(new Error(s)); }; L.send('hello', { v: PROTO, ...this.card() }, L.hostId); });
      this.code = L.code; this.title = txt(w.title, 28); this.mode = w.mode === 'rp' ? 'rp' : 'sandbox'; this.pvp = !!w.pvp; this.begin(); for (const p of Array.isArray(w.who) ? w.who.slice(0, 64) : []) if (p && id0(p.id) && p.id !== this.me) this.meet(p.id, p);
      await this.arrive(txt(w.map, 20)); this.g.onNet && this.g.onNet('open');
    } catch (e) { const l = this.link; this.link = null; this.on = false; this.players.clear(); if (l) l.close(); throw e; }
  }
  /** The screen stays on during a game with others: a phone that falls asleep takes its server with it. */
  async awake() { if (!this.on || document.hidden || !navigator.wakeLock || (this.lock && !this.lock.released)) return; try { const l = await navigator.wakeLock.request('screen'); if (this.on) this.lock = l; else l.release(); } catch { /* not allowed here, or the battery is low */ } }
  begin() { this.on = true; this.acts ||= new Acts(this, WEAPONS); this.acts.fresh(); this.awake(); this.boomed.clear(); this.sentModel = this.g.look; this.people.clear(); this.known.clear(); this.moving.clear(); this.fresh.length = 0; this.hits.length = 0; this.n = 0; for (const p of this.g.map.props) { if (p.nid && !this.ids.has(p.nid)) p.nid = null; if (p.nid && p.nid[0] !== 'm' && p.nid[0] !== 's' && !p.rid) { this.ids.delete(p.nid); p.nid = null; } if (this.host && p.spawned && !p.frag && !p.nid) this.fresh.push(p); } document.body.classList.add('online'); }
  async arrive(map) { this.live = false; this.coming = true; try { if (!(await this.g.loadMap(map))) throw new Error('That map could not be loaded'); } finally { this.coming = false; } if (!this.on) return; for (const p of this.players.values()) { p.npc = null; p.seat = null; } this.people.clear(); this.boomed.clear(); this.moving.clear(); this.fresh.length = 0; this.pile.length = 0; this.live = true; this.send('ready', { map }, this.link.hostId); }
  leave(why = null) {
    const L = this.link; if (!L) return; this.link = null; const was = this.on; this.on = false; this.live = false; if (this.lock) { this.lock.release().catch(() => {}); this.lock = null; } L.onMsg = L.onState = L.onVoice = L.onLeave = L.onJoin = L.onEnd = () => {}; if (was && this.host) { L.send('bye', 1); setTimeout(() => L.close(), 450); } else L.close(); document.body.classList.remove('online'); for (const p of this.players.values()) this.unplay(p); this.players.clear(); for (const n of [...this.people.values()]) if (this.g.characters.npcs.includes(n)) this.g.characters.remove(n); this.people.clear();
    for (const c of this.g.vehicles.cars.list.slice()) if (c.rail instanceof NetRail && !(c.rail.aloft && this.empty(c))) c.rail.off(); this.layer.textContent = ''; this.tags.clear(); this.moving.clear(); for (const p of this.g.map.props) p.nOwn = p.nIn = null; this.host = false; if (was) { if (why) { this.g.ui.toast(why); this.g.friends.print('Server', why, '#ffb0a0'); } this.g.onNet && this.g.onNet('close', why); }
  }
  hook(L) {
    L.every = (a, b) => { const d = this.apart(a, b), m = this.players.size > 14 ? 2 : 1; return d < 22 ? 1 : d < 60 ? m : d < 180 ? 2 * m : 5 * m; }; L.skip = (t, a, b) => (t === 'shot' || t === 'swing' || t === 'nf') && this.apart(a, b) > 320;
    L.onEnd = (why) => { if (this.link === L) this.leave(why); }; L.onJoin = () => {}; L.onLeave = (id) => this.part(id); L.onMsg = (f, t, d) => { if (this.link !== L) return; try { this.hear(f, t, d); } catch (e) { console.warn('message', t, e); } };
    L.deaf = (a, b, d) => this.players.size > 12 && d[3] === 1 && this.apart(a, b) > 90; L.onVoice = (f, d) => { const P = this.players.get(f); if (this.link !== L || !this.live || !P || !this.onVoice) return; P.heard = real(); try { this.onVoice(P, d); } catch (e) { console.warn('voice', e); } };
    L.onState = (f, s) => { if (this.link !== L || !this.live) return; try { this.state(f, s); } catch (e) { console.warn('state', e); } };
  }
  meet(id, c) { let p = this.players.get(id); const neu = !p; if (!p) this.players.set(id, p = new Player(this, id)); const m = txt(c && c.model, 40); p.name = txt(c && c.name, 16).trim() || 'Player'; if (geared(m) && m !== p.model) { p.model = m; if (p.npc) this.unplay(p); } p.role = txt(c && c.role, 24) || null; p.op = !!(c && c.op); if (p.npc) p.npc.mind && (p.npc.mind.name = p.name); this.g.onNet && this.g.onNet('players'); return neu ? p : null; }
  part(id) { const p = this.players.get(id); if (!p) return; this.unplay(p); this.players.delete(id); for (const q of this.g.map.props) if (q.nOwn && q.nOwn.id === id) q.nOwn = null; for (const c of this.g.vehicles.cars.list.slice()) if (c.rail instanceof NetRail && c.rail.by === id) { if (c.rail.aloft) { if (this.host) { const n = c.prop.nid; if (this.empty(c)) this.send('gone', [n]); else c.rail.off(); } } else c.rail.off(); } this.note(`${p.name} left`); this.g.onNet && this.g.onNet('players'); }
  /** How far two players are from each other. */
  apart(a, b) { const at = (id) => { if (id === this.me) return this.g.player.position; const p = this.players.get(id); return p && p.tr.t > 0 ? p.tr.p : null; }, p = at(a), q = at(b); return p && q ? p.distanceTo(q) : 0; }
  /** The host asks somebody to leave. */
  kick(id) { const p = this.players.get(id); if (!this.host || !p) return; this.send('out', 1, id); this.note(`${p.name} was removed`); }
  note(s) { this.g.friends.print('Server', s, '#cfd6de'); this.g.ui.toast(s); }

  /* ------------------------------------------------ messages ------------------------------------------------ */
  hear(f, t, d) {
    const P = this.players.get(f), g = this.g, fromHost = f === this.link.hostId;
    if (t === 'hello') { if (!this.host || !d) return; if (d.v !== PROTO) { this.send('no', 'Your game and this server are different versions. Reload the page.', f); return; } const who = [{ id: this.me, ...this.card() }, ...[...this.players.values()].map((p) => ({ id: p.id, name: p.name, model: p.model, role: p.role, op: p.op ? 1 : 0 }))]; this.meet(f, d); this.send('world', { v: PROTO, title: this.title, map: g.map.id, mode: this.mode, pvp: this.pvp, who }, f); const p = this.players.get(f); for (const q of this.players.values()) if (q !== p) this.send('meet', { id: f, name: p.name, model: p.model, role: p.role, op: p.op ? 1 : 0 }, q.id); return; }
    if (t === 'world') { if (fromHost && this.welcome && d) { this.welcome(d); this.welcome = null; } return; } if (t === 'out') { if (fromHost) this.leave('The host removed you from the server'); return; } if (t === 'bye') { if (fromHost) this.leave('The host closed the server'); return; } if (t === 'no') { if (fromHost && this.refused) this.refused(txt(d, 120)); return; }
    if (t === 'meet') { if (fromHost && d && id0(d.id) && d.id !== this.me && this.meet(d.id, d)) this.note(`${this.players.get(d.id).name} joined`); return; }
    if (t === 'map') { if (fromHost && d) this.arrive(txt(d.map, 20)).then(() => { g.setMode('play'); }).catch((e) => this.leave(e.message)); return; }
    if (!P) return; P.heard = real(); if (this.live && (ORDER.has(t) || (AFTER.has(t) && (this.busy || this.pile.length)))) { this.pile.push([P, t, d, fromHost]); this.work(); return; } if (t === 'who') { this.meet(f, d); return; } if (t === 'ready') { P.ready = true; if (this.host) { this.whole(f); this.note(`${P.name} joined`); } if (this.taps.has('ready')) this.taps.get('ready')(P); return; }
    if (t === 'say') { this.talk(P, txt(d && d.s, 200), !!(d && d.a)); return; } if (!this.live) return; const H = HEAR[t]; if (H) H.call(this, P, d, fromHost); else if (this.taps.has(t)) this.taps.get(t)(P, d, fromHost);
  }
  /** What happens to things is played back in the order it happened, also when one of them still has to be loaded. */
  work() { while (this.pile.length && !this.busy) { const [P, t, d, h] = this.pile.shift(); let r = null; try { r = (HEAR[t] || this.taps.get(t)).call(this, P, d, h); } catch (e) { console.warn('message', t, e); } if (r && r.then) { this.busy = true; const go = () => { this.busy = false; this.work(); }; r.then(go, (e) => { console.warn('message', t, e); go(); }); } } }
  /** What this player says out loud. */
  said(text) { if (this.on) this.send('say', { s: text }); }
  /** What this player says on the radio. */
  aired(text) { if (this.on) this.send('say', { s: text, a: 1 }); }
  talk(P, s, air) { if (!s) return; const g = this.g, n = P.npc, again = P.word === s && real() - P.wordT < 1; P.word = s; P.wordT = real(); if (air) { if (!again) g.friends.print(`${P.name} (radio)`, s, '#ffe08a', true); const c = g.atc.craft(); if (c) g.voices && g.voices.say(s, n ? g.voices.of(n) : g.voices.me(), { radio: true, tag: 'net' + P.id }); return; } g.friends.other(P, s); if (this.host) g.friends.hearFrom(P, s); }

  /* ------------------------------------------------ everything has a name both sides know ------------------------------------------------ */
  /** Names for what the map itself put there. Called whenever a map has been built. */
  tag() {
    this.ids.clear(); this.home.length = 0; const seen = new Map(); for (const p of this.g.map.props) { if (p.stock) { this.stocked(p); continue; } if (p.rid) { p.nid = p.rid; this.ids.set(p.rid, p); this.home.push(p.rid); continue; } if (p.frag || p.spawned || p.asChild || p.rail || !p.body.isValid() || (p.car && p.car.auto)) { p.nid = null; continue; } if (!p.nid || p.nid[0] !== 'm' || !p.nAt) { const t = p.body.translation(), h = p.home, x = h ? h.x : t.x, z = h ? h.z : t.z, k = `m${p.kind}@${Math.round(x * 5)},${Math.round(z * 5)}`, n = (seen.get(k) || 0) + 1; seen.set(k, n); p.nid = n > 1 ? `${k}#${n}` : k; p.nAt = pose(p.body); } this.ids.set(p.nid, p); this.home.push(p.nid); }
  }
  /** A thing just taken off a warehouse shelf. */
  stocked(p) { const s = p.stock; if (!s) return; p.nid = `s${s.e.i}.${s.i}`; p.nAt = pose(p.body); this.ids.set(p.nid, p); }
  find(id) { if (!id) return null; if (id[0] === 'r' && !this.ids.has(id) && this.g.map.hurry) this.g.map.hurry(id); const p = this.ids.get(id); if (p) { if (p.body.isValid() && this.g.map.props.includes(p)) return p; this.ids.delete(id); return null; } const m = /^s(\d+)\.(\d+)$/.exec(id), S = this.g.stock; if (m && S && S.H && S.H[+m[1]] && S.H[+m[1]].L[+m[2]]) { const o = this.act(() => S.wake(S.H[+m[1]], +m[2])); if (o) { this.stocked(o); return o; } } return null; }
  /** Called by the map for every new prop. */
  born(p) { if (!this.on || this.replay || !this.live || !p) return; if (p.spawned && !p.frag) this.fresh.push(p); }
  /** Called by the map for every prop that goes. */
  lost(p) { if (!p.nid) return; const id = p.nid; this.ids.delete(id); p.nid = null; this.moving.delete(p); if (!this.on || this.replay || !this.live || this.quiet || (p.stock === null && id[0] === 's' && !this.own && !p.ds)) return; if (this.own || p.car || this.owner(p) === this.me) this.send('gone', [id]); }
  /** Who answers for a thing right now: whoever took it last, else the player standing nearest. */
  owner(p) {
    const now = real(), c = p.car || null; if (c) { const d = this.g.vehicles.driving; if (d === c) { if (!this.g.vehicles.place || this.g.vehicles.place.drive) return this.me; } for (const q of this.players.values()) if (q.seat && q.seat.c === c && q.seat.s && q.seat.s.drive) return q.id; } if (p.veh && this.g.vehicles.driving === p.veh) return this.me;
    if (p.nPin) return p.nPin === this.me || this.players.has(p.nPin) ? p.nPin : (p.nPin = null, this.me); if (p.nOwn && now < p.nOwn.t) return p.nOwn.id; if (c) return this.host ? this.me : this.link.hostId;
    const t = p.body.translation(); let who = this.me, bd = this.g.player.position.distanceToSquared(t); for (const q of this.players.values()) { if (!q.npc) continue; const d = q.tr.p.distanceToSquared(t); if (d < bd - 1 || (Math.abs(d - bd) <= 1 && q.id < who)) { bd = Math.min(d, bd); who = q.id; } } return who;
  }
  claim(p, s = 3) { if (!this.on || !p || !p.nid) return; const c = p.car; if (c && c.rail instanceof NetRail) { if (c.rail.manned) return; c.rail.off(); } p.nIn = null; this.moving.delete(p); p.nOwn = { id: this.me, t: real() + s }; }

  /* ------------------------------------------------ the first look at a world already in use ------------------------------------------------ */
  whole(to) {
    if (this.taps.has('first')) this.taps.get('first')(to); const g = this.g, L = g.map.props, gone = this.home.filter((id) => !this.ids.has(id)); for (let i = 0; i < gone.length; i += 40) this.send('gone', gone.slice(i, i + 40), to); const rows = [];
    for (const p of L) { if (!p.nid || p.frag || !p.body.isValid()) continue; if (p.nid[0] === 'm' || p.nid[0] === 's' || p.rid) { if (p.rid && p.kind.startsWith('found_')) { const n = this.describe(p); if (n) this.send('new', n, to); } const a = p.nAt, b = pose(p.body); if (a && (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.06 || Math.abs(a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6]) < 0.995)) rows.push([p.nid, ...b, p.frozen ? 1 : 0]); } else { const n = this.describe(p); if (n) this.send('new', n, to); } if (p.nHits) this.send('hits', p.nHits, to); if (p.nLook) this.send('look', [p.nid, ...p.nLook], to); }
    for (let i = 0; i < rows.length; i += 16) this.send('rest', rows.slice(i, i + 16), to); const S = g.stock; if (S && S.H) { const off = []; for (const e of S.H) if (e.off) for (let i = 0; i < e.L.length; i++) if (e.off[i] && !S.act.has(e.i * 256 + i) && !this.ids.has(`s${e.i}.${i}`)) off.push(e.i * 256 + i); for (let i = 0; i < off.length; i += 200) this.send('shelf', off.slice(i, i + 200), to); }
    for (const n of g.characters.npcs) if (n.nid) { this.send('n+', this.person(n), to); if (!n.alive) this.send('nd', [n.nid, n.living ? 1 : 0, ...this.lie(n)], to); } if (this.taps.has('whole')) this.taps.get('whole')(to); if (g.map.rail) this.send('rail', g.map.rail.clock(), to); if (g.map.mountain) g.map.mountain.news(to);
  }
  lie(n) { const t = this.g.friends.pos(n); return [r2(t.x), r2(t.y), r2(t.z), 0, 0, 0]; }

  /* ------------------------------------------------ things made by hand ------------------------------------------------ */
  describe(p) {
    if (!p.body.isValid()) return null; const o = { i: p.nid, k: p.kind, p: pose(p.body), f: p.frozen ? 1 : 0 }; if (p.car) { const c = p.car; if (c.isPiece || c.nLoose) return null; o.c = 1; if (c.isAir && (c.agl > 4 || c.air > 12)) o.a = 1; o.y = r3(c.yaw || 0); if (typeof c.livery === 'string') o.l = c.livery; if (c.skin && typeof c.skin.paint === 'string') o.t = c.skin.paint; } else if (p.veh) { o.k = p.veh.id; o.c = 1; o.y = r3(p.veh.yaw); } else { if (p.tint) o.t = p.tint; if (p.matOverride) o.m = p.matOverride; if (p.kind.startsWith('found_')) { const b = this.g.finder && this.g.finder.share && this.g.finder.share(p.kind); if (b) o.b = b; else return null; } if (p.dev && p.dev.on && SCREEN.test(p.dev.kind)) o.n = 1; } return o;
  }
  flushFresh() { for (const p of this.fresh.splice(0)) { if (p.asChild || p.nid || !p.body.isValid() || !this.g.map.props.includes(p)) continue; p.nid = `${this.me}~${this.n++}`; this.ids.set(p.nid, p); const o = this.describe(p); if (!o) { this.ids.delete(p.nid); p.nid = null; continue; } p.nOwn = { id: this.me, t: real() + 3 }; this.send('new', o); } }
  async make(P, o) {
    const g = this.g, id = id0(o && o.i), k = txt(o && o.k, 60); if (!id || !k || this.ids.has(id) || !Array.isArray(o.p)) return; const q = quat(o.p, 3), x = num(o.p[0]), y = num(o.p[1]), z = num(o.p[2]), map = g.map.id; let p = null; if (!o.c && g.more && !k.startsWith('found_') && !propTypes().some((q) => q.id === k)) { await g.more(); if (!this.on || g.map.id !== map) return; }
    if (o.c) { if (!g.vehicles.is(k)) return; try { await g.vehicles.ensure(k); } catch { return; } if (!this.on || g.map.id !== map || this.ids.has(id)) return; p = this.act(() => g.vehicles.spawn(k, x, y, z, num(o.y, -10, 10), true, typeof o.t === 'string' && /^#[0-9a-f]{6}$/i.test(o.t) ? { paint: o.t } : {})); const c = p && p.car; if (c) { if (typeof o.l === 'string' && c.dress) this.act(() => c.dress(txt(o.l, 60), false, true)); c.body.setTranslation({ x, y, z }, true); c.body.setRotation(q, true); if (o.a === 1 && c.isAir) { const R = new NetRail(this, c, P.id); c.agl = Math.max(c.agl || 0, 40); R.put(V(x, y, z), q, V()); } } }
    else { if (k.startsWith('found_') && o.b && g.finder && g.finder.take) { const ok = await g.finder.take(k, o.b).catch(() => false); if (!ok || !this.on || g.map.id !== map || this.ids.has(id)) return; } p = this.act(() => g.map.addProp(k, x, y, z, 0, true, q)); if (p) { if (typeof o.t === 'string' && /^#[0-9a-f]{6}$/i.test(o.t)) this.act(() => g.tools.paint(p, o.t)); if (typeof o.m === 'string') this.act(() => g.tools.setMaterial(p, txt(o.m, 30))); if (o.f) this.act(() => g.tools.freezeBody(p.body, true)); if (o.n && p.dev && !p.dev.on && !p.dev.dead) this.act(() => p.dev.toggle(true)); } }
    if (!p) return; p.nid = id; p.nBy = P.id; this.ids.set(id, p); p.nOwn = { id: P.id, t: real() + 3 };
  }
  /** Something came to rest, or was told where it is. */
  settle(P, r) {
    if (!Array.isArray(r)) return; const p = this.find(id0(r[0])); if (!p || !p.body.isValid() || p.held) return; const c = p.car, x = num(r[1]), y = num(r[2]), z = num(r[3]), q = quat(r, 4), b = p.body, froz = r[8] === 1; if (this.owner(p) === this.me && p.nOwn && p.nOwn.id === this.me && real() < p.nOwn.t) return; p.nIn = null; this.moving.delete(p); if (c) { if (c === this.g.vehicles.driving && this.owner(p) === this.me) return; if (c.rail instanceof NetRail) c.rail.off(); else if (c.rail) return; } if (froz !== !!p.frozen && !c) this.act(() => this.g.tools.freezeBody(b, froz));
    b.setTranslation({ x, y, z }, true); b.setRotation(q, true); if (b.isDynamic()) { b.setLinvel({ x: 0, y: 0, z: 0 }, false); b.setAngvel({ x: 0, y: 0, z: 0 }, false); if (!froz && !c) b.sleep(); } p.nLive = 0;
  }

  /* ------------------------------------------------ blows, shots, blasts ------------------------------------------------ */
  /** Put this module's ears on the few places where things happen to things. */
  wrap() {
    const g = this.g, me = this, D = g.destruction, T = g.tools, over = (o, k, f) => { const was = o[k]; if (typeof was === 'function') o[k] = function (...a) { return f.call(this, was.bind(this), ...a); }; };
    over(D, 'hit', (was, p, h) => {
      if (!me.on || !p.nid || me.replay || me.booming || !me.live) return was(p, h); const imp = h.tool === 'impact' || h.tool === 'blast', own = me.owner(p) === me.me; if (imp && !own) return null;
      const t = p.body.translation(), q = _q.copy(p.body.rotation()).invert(), l = V(h.point.x - t.x, h.point.y - t.y, h.point.z - t.z).applyQuaternion(q), d = V().copy(h.dir).applyQuaternion(q), sw = h.sweep ? V().copy(h.sweep).applyQuaternion(q) : null, J = h.joules, r = was(p, h);
      if (!imp || h.energy > 9) { const row = [p.nid, r2(l.x), r2(l.y), r2(l.z), r2(d.x), r2(d.y), r2(d.z), J ? Math.round(J) : Math.round(h.energy || 0), J ? 3 : Math.max(0, TOOLS.indexOf(h.tool || 'blunt')), (h.pellet ? 1 : 0) | (h.foot ? 2 : 0) | (h.soft ? 4 : 0) | (own || p.nPin ? 0 : 8)]; if (sw) row.push(r2(sw.x), r2(sw.y), r2(sw.z)); me.hits.push(row); if (me.host) me.keepHit(p, row); } if (!imp) me.claim(p, 3); return r;
    });
    over(T, 'explode', (was, pos, pow = 1, rad = 7, src = null) => {
      if (!me.on || !me.live) return was(pos, pow, rad, src); const id = src && src.nid; if (id) { if (me.boomed.has(id)) { if (g.map.props.includes(src)) me.act(() => g.map.removeProp(src)); return undefined; } me.boomed.add(id); } if (!me.replay && (!src || id)) { if (me.told.take()) me.send('boom', [r2(pos.x), r2(pos.y), r2(pos.z), r2(pow), r2(rad), id || 0]); else if (id) me.send('gone', [id]); } me.lastBoom.push([real(), pos.clone()]); if (me.lastBoom.length > 12) me.lastBoom.shift(); me.booming++; try { return was(pos, pow, rad, src); } finally { me.booming--; }
    });
    for (const k of ['primary', 'secondary']) over(T, k, (was, ...a) => me.mine(() => was(...a))); over(g.map, 'clearSpawnedProps', (was) => { if (me.on && me.live && !me.replay) { if (!me.host) { me.act(was); return; } me.send('clear', 1); me.act(was); return; } was(); });
    over(T, 'paint', (was, p, c) => { const r = was(p, c); me.dressed(p); return r; }); over(T, 'setMaterial', (was, p, k) => { const r = was(p, k); me.dressed(p); return r; });
    over(T, 'freezeBody', (was, b, f) => { const r = was(b, f), p = T.propOfBody(b); if (me.on && me.live && !me.replay && p && p.nid && b.isValid()) { me.claim(p, 2); me.send('rest', [[p.nid, ...pose(b), f ? 1 : 0]]); } return r; });
    over(g.vehicles.cars, 'spawn', (was, id, x, y, z, yaw, spawned, o) => { const c = was(id, x, y, z, yaw, spawned, o); if (c && spawned) me.born(c.prop); return c; });
    over(g.friends, 'say', (was, n, text, o = {}) => { if (me.on && me.live && !me.replay && n) { if (me.host && n.nid) me.send('ns', [n.nid, txt(text, 200), o.loud ? 1 : 0]); else if (me.guest && n.net && !n.net.player) return undefined; } return was(n, text, o); });
  }
  dressed(p) { if (!this.on || !p.nid || this.replay) return; const l = [p.tint || 0, p.matOverride || 0]; p.nLook = l; this.send('look', [p.nid, ...l]); }
  keepHit(p, row) { if (p.car) return; const L = p.nHits ||= []; L.push(row); if (L.length > 10) { let k = 0; L.forEach((r, i) => { if (r[7] < L[k][7]) k = i; }); L.splice(k, 1); } }
  struckProp(P, r) {
    if (!Array.isArray(r)) return; const g = this.g, p = this.find(id0(r[0])); if (!p) return; const q = _q.copy(p.body.rotation()), t = p.body.translation(), at = V(num(r[1], -60, 60), num(r[2], -60, 60), num(r[3], -60, 60)).applyQuaternion(q).add(t), dir = V(num(r[4], -1, 1), num(r[5], -1, 1), num(r[6], -1, 1)).applyQuaternion(q); if (dir.lengthSq() < 0.1) dir.set(0, -1, 0); dir.normalize(); const E = num(r[7], 0, 30000), tool = TOOLS[num(r[8], 0, 5)] || 'blunt', f = num(r[9], 0, 15), sw = r.length > 12 ? V(num(r[10], -1, 1), num(r[11], -1, 1), num(r[12], -1, 1)).applyQuaternion(q) : null;
    const h = { raged: true, point: at, dir, pellet: !!(f & 1), foot: !!(f & 2), soft: f & 4 ? 'wood' : null, sweep: sw || dir }; if (tool === 'bullet') h.joules = E; else { h.energy = E; h.tool = tool; } this.act(() => g.destruction.hit(p, h)); if (this.host) this.keepHit(p, r.slice(0, 13)); if (P && !(f & 8) && p.nPin === this.me && p.body.isDynamic()) p.body.applyImpulseAtPoint({ x: dir.x * 20, y: dir.y * 20, z: dir.z * 20 }, at, true); if (P && !p.nPin && tool !== 'impact' && !p.held) p.nOwn = { id: P.id, t: real() + 2.5 };
  }
  /** A shot of this player's, for the others to see and hear. */
  shot(id, from, L) { if (!this.on || !this.live) return; this.send('shot', [id, r2(from.x), r2(from.y), r2(from.z), ...L.slice(0, 6).flatMap((h) => [r2(h.point.x), r2(h.point.y), r2(h.point.z)])]); }
  /** The same for one of the host's people. */
  npcShot(n, sound, from, to) { if (this.host && n.nid && this.on) this.send('nf', [n.nid, sound, r2(from.x), r2(from.y), r2(from.z), r2(to.x), r2(to.y), r2(to.z)]); }
  /** A switch pressed, a door opened, a channel changed. */
  /** A lid or door moved with the lid key. k: true shut, false open, or how far. */
  lid(L, k) { const p = L.prop; if (!this.on || !this.live || this.replay || !p || !p.nid) return; this.send('dev', [p.nid, 'l', L.i || 0, k === true ? 1 : k === false ? 0 : r3(k)]); }
  used(a) { if (a && a.dev && a.dev.echo === false) return; const p = a && a.dev && (a.dev.car ? a.dev.car.prop : a.dev.prop); if (!this.on || !this.live || this.replay || !p || !p.nid || !a.l) return; this.send('dev', [p.nid, 'u', [r3(a.l.x), r3(a.l.y), r3(a.l.z)], typeof a.part === 'string' ? a.part : 0]); }
  /** A hit on something another player drives: they are told, and theirs is the one that breaks. True when that is so. */
  theirs(c, at, pow, rad) { if (!(c.rail instanceof NetRail) || !c.rail.manned) return false; const t = c.body.translation(), l = V(at.x - t.x, at.y - t.y, at.z - t.z).applyQuaternion(_q.copy(c.body.rotation()).invert()); this.send('shell', [c.prop.nid, r2(l.x), r2(l.y), r2(l.z), r2(pow), r2(rad)], c.rail.by); return true; }
  nuked(p) { if (this.on && this.live && !this.replay) this.send('nuke', [r2(p.x), r2(p.y), r2(p.z)]); }
  swing(kind) { if (this.on && this.live) this.send('swing', kind); }

  /* ------------------------------------------------ people ------------------------------------------------ */
  person(n) { const m = n.mind || this.g.friends.mind(n), t = this.g.friends.pos(n); return { i: n.nid, a: n.archId, s: n.seed, d: n.dye || undefined, n: m.name, w: m.gun || undefined, p: [r2(t.x), r2(t.y), r2(t.z), r2(n.yaw)], b: n.boss ? 1 : undefined }; }
  /** Which of the people here the others should see as well. */
  shared(n) { return !n.net && !n.soul && !n.isPlayer && !n.nonliving && !(n.seat && !(n.seat.q.prop && n.seat.q.prop.nid)); }
  /** The player this one of the host's people should be busy with, when it is not the host. */
  eyes(n) {
    if (!this.host || !this.players.size || !n.alive || n.net || n.seat) return null; const m = n.mind; if (m && m.lead) { const p = this.players.get(m.lead); if (p && p.npc) return p.stand; m.lead = null; } if (m && m.friend) return null; if (n.nEye && this.g.simTime < n.nEye.t) return n.nEye.p && n.nEye.p.npc && !n.nEye.p.dead ? n.nEye.p.stand : null;
    const t = n.body.translation(), me = this.g.player; let bd = me.dead ? 1e9 : me.position.distanceToSquared(t), w = null; for (const p of this.players.values()) { if (!p.npc || p.dead) continue; const d = p.tr.cur.distanceToSquared(t); if (d < bd) { bd = d; w = p; } } n.nEye = { t: this.g.simTime + 0.8, p: w }; return w ? w.stand : null;
  }
  /** Bullets, blows and blasts that land on somebody another machine answers for. True: dealt with. */
  struck(info, hit) {
    const n = info.npc, N = n.net; if (!N) return false; if (this.booming || this.replay) return true; const C = this.g.characters; const at = hit.point, part = info.type === 'ragdoll' ? info.part : n.alive && info.part ? info.part : n.classify(at), d = num(hit.damage ?? 30, 0, 900), head = part === 'head';
    if (!n.alive && !n.living && !N.player) { if (!hit.byNPC) this.tellHit(n, part, hit, at, d); return false; } // a dead one: it moves here as well, and the wound is told by the host
    if (N.player) { if (hit.byNPC && !this.host) return true; if (!this.pvp && !hit.byNPC && !this.g.rp.versus(N.player.id)) { this.g.ui.hitmarker(false); return true; } if (N.player.dead) return false; }
    if (!hit.foot && (!hit.blunt || hit.edge || head)) C.blood.hit(at, hit.dir, hit.normal, (hit.power || 1) * 0.8, { x: 0, y: 0, z: 0 }, { type: hit.blast ? 'explosive' : hit.edge ? 'slash' : hit.blunt ? 'blunt' : 'piercing', damage: d, sweep: hit.sweep, part }); if (!hit.byNPC) this.g.ui.hitmarker(head); const z = head ? 3 : /arm|thigh|shin/i.test(part) ? 0.35 : 1; if (n.alive) { n.stun = Math.max(n.stun, 0.2); }
    if (N.player) this.send('hurt', [Math.round(d * z), hit.blunt ? 'melee' : 'gunshot', [r2(at.x - hit.dir.x * 3), r2(at.y), r2(at.z - hit.dir.z * 3)], hit.byNPC ? 0 : 1, head ? 1 : 0], N.player.id), this.g.gore.hit(n, part, hit); else this.tellHit(n, part, hit, at, d);
    return true;
  }
  /** The host works out what a hit on one of its people does. The place is also given on the body itself: by the time the message is there, they have moved on. */
  tellHit(n, part, hit, at, d) {
    const G = n.parts[part]; let on = 0; if (G) { G.updateWorldMatrix(true, false); const M = _m.copy(G.matrixWorld).invert(), p = V(at.x, at.y, at.z).applyMatrix4(M), v = V(hit.dir.x, hit.dir.y, hit.dir.z).transformDirection(M); on = [r3(p.x), r3(p.y), r3(p.z), r2(v.x), r2(v.y), r2(v.z)]; if (hit.sweep) { v.set(hit.sweep.x, hit.sweep.y, hit.sweep.z).transformDirection(M); on.push(r2(v.x), r2(v.y), r2(v.z)); } }
    this.send('nh', [n.nid, part, r2(at.x), r2(at.y), r2(at.z), r2(hit.dir.x), r2(hit.dir.y), r2(hit.dir.z), Math.round(d), Math.round(num(hit.impulse, 0, 400)), r2(num(hit.power, 0, 5, 1)), hit.blunt ? 1 : 0, hit.foot ? 1 : hit.edge ? 2 : 0, hit.pellets || 1, r2(num(hit.reach, 0, 900)), hit.sweep ? [r2(hit.sweep.x), r2(hit.sweep.y), r2(hit.sweep.z)] : 0, on], this.link.hostId);
  }
  /** Somebody else's character was pushed over here (kicked, rammed, grabbed): ask its owner. */
  topple(n, why) { if (this.replay) return; if (n.net.player) { const t = this.g.simTime; if (this.pvp && t > (n.net.push || 0)) { n.net.push = t + 0.5; this.send('hurt', [why === 'ram' ? 18 : 6, 'melee', null, 1, 0], n.net.player.id); } return; } if (this.guest) this.send('nk', [n.nid, txt(why, 12)], this.link.hostId); }
  play(p) {
    const g = this.g, n = g.characters.spawn(p.model, p.tr.cur.clone(), p.tr.y, { seed: 7 }); if (!n) return; n.net = { player: p }; n.body.setBodyType(g.RAPIER.RigidBodyType.KinematicPositionBased, true); const m = g.friends.mind(n); m.name = p.name; m.greeted = true; m.offered = 9; n.armedType = null; if (n.gun) { n.gun.holder.removeFromParent(); n.gun = null; } n.behavior = null; p.npc = n; p.wOn = null; p.down = false; p.sat = null;
  }
  unplay(p) { const n = p.npc; if (this.acts) this.acts.drop(n); p.npc = null; p.seat = null; if (n && this.g.characters.npcs.includes(n)) this.g.characters.remove(n); }
  /** Once per step for everyone who is only shown here. */
  steer(n, h) { if (n.seat) return; const N = n.net, T = N.player ? N.player.tr : N.tr, c = T.step(h); n.body.setNextKinematicTranslation({ x: c.x, y: c.y, z: c.z }); _q.setFromAxisAngle(UP, T.y); n.body.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }); n.yaw = n.yawTarget = T.y; n.moveSpeed = 0; }
  /** What they do with their hands and heads. */
  pose(n) {
    const N = n.net, P = N.player, f = P ? 0 : N.f; n.base = P && P.tr.on ? P.tr.v : null; n.yaw = n.yawTarget = P ? P.tr.y : N.tr.y; n.crouchK = (n.crouchK || 0) + ((P ? (P.flags & F.crouch ? 1 : 0) : f & NF.crouch ? 1 : 0) - (n.crouchK || 0)) * 0.2; const aim = P ? !!(P.w && WEAPONS[P.w] && isGun(WEAPONS[P.w])) : !!(f & NF.aim), pitch = P ? P.pitch : N.pitch || 0, y = n.yaw; n.drawGoal = aim ? 1 : 0; const t = n.root.position;
    if (aim) { n.state = 'respond'; n.aimPos.set(t.x + Math.sin(y) * Math.cos(pitch) * 12, t.y + 1.45 + Math.sin(pitch) * 12, t.z + Math.cos(y) * Math.cos(pitch) * 12); } else n.state = f & NF.panic ? 'flee' : 'idle'; if (n.club) { const S = N.swing; if (S !== undefined) { const k = (real() - S) / (N.swingT || 0.55); n.club.swing = k < 1 ? k : -1; n.club.up = k < 2.5; if (k > 2.5) N.swing = undefined; } } if (!P) { const m = n.mind; if (m) m.handsT = f & NF.hands ? this.g.simTime + 0.4 : 0; }
  }
  /** The train has moved on since the last step: stand where its floor is now. */
  aboard(n) { const o = n.net.player.tr.on; if (!o) return; const T = o.T; if (T.far > 120) T.pose(T.s, T.carAt(o.p.z)); T.out(o.p, n.root.position); }
  /** What a player carries in their hands. */
  arm(p) { const n = p.npc, w = p.w; if (!n || !n.alive || p.wOn === w) return; const F_ = this.g.friends; if (p.wOn) this.act(() => F_.disarm(n)); p.wOn = w; const d = w && WEAPONS[w]; if (this.acts) this.acts.take(n); if (d && (d.melee || isGun(d))) this.act(() => F_.arm(n, w)); else if (d && this.acts) this.acts.give(n, w); }

  /* ------------------------------------------------ how it is right now ------------------------------------------------ */
  tick(dt) {
    if (!this.on || !this.link) return; if (this.acts) this.acts.tick(dt); const L = this.link; L.crowd = this.players.size + 1; if (this.g.look !== this.sentModel) { this.sentModel = this.g.look; this.send('who', this.card()); } if (this.live) { this.flushFresh(); if (this.hits.length) { this.send('hits', this.hits.splice(0, 24)); } } if ((this.t -= dt) > 0) return; this.t = Math.min(this.t + 1 / L.rate, 1 / L.rate); if (this.host) this.census(); else if (this.live) this.clean(); const hand = this.live && this.acts ? this.acts.mine() : null;
    const s = { m: this.live ? this.g.map.id : 0 }; let left = L.budget(); const add = (k, r) => { const n = JSON.stringify(r).length + 1; if (n > left) return false; left -= n; (s[k] ||= []).push(r); return true; }; if (s.m) { s.p = this.self(); left -= 90; if (hand) { s.h = hand; left -= 50; } const R = this.g.map.rail; if (R && R.on) { s.r = [R.on.T.i, r2(R.p.x), r2(R.p.y), r2(R.p.z), r2(wrap(this.g.player.yaw + Math.PI - R.yaw))]; left -= 44; } if (R && this.host && real() - (this.railT || 0) > 3) { this.railT = real(); this.send('rail', R.clock()); } if (this.extra) { const e = this.extra(); if (e) { s.x = e; left -= JSON.stringify(e).length + 6; } } this.carRows(add); if (this.host) this.npcRows(add, L.rate > 15 ? 48 : 22); this.propRows(add, L.rate > 15 ? 22 : 10); } L.state(s);
  }
  self() { const g = this.g, P = g.player, V_ = g.vehicles, d = V_.driving, w = g.weapons, f = (P.crouch || P.duck ? F.crouch : 0) | (P.dead ? F.dead : 0) | (w.adsT > 0.4 ? F.aim : 0) | (P.fly ? F.fly : 0) | (g.carry.busy ? F.foe : 0), r = [r2(P.position.x), r2(P.position.y), r2(P.position.z), r2(wrap(P.yaw + Math.PI)), r2(P.pitch), f, Math.round(P.health), g.carry.busy || d ? 0 : w.cur]; const c = d && (d.prop || null); if (c && c.nid) { r.push(c.nid, d.isCar && V_.place ? d.seats.indexOf(V_.place) : 0); } else if (g.ride && g.ride.car && g.ride.car.prop.nid) { r.push(g.ride.car.prop.nid, -1); } return r; }
  state(f, s) {
    const P = this.players.get(f); if (!P || !s || typeof s !== 'object') return; P.heard = real(); P.map = s.m === this.g.map.id ? s.m : null; if (!P.map) { if (P.npc) this.unplay(P); return; }
    if (Array.isArray(s.p)) { const p = s.p; P.tr.board(this.g.map.rail, s.r); P.tr.put(num(p[0]), num(p[1], -500), num(p[2]), num(p[3], -7, 7)); P.pitch = num(p[4], -1.6, 1.6); P.flags = num(p[5], 0, 255) | 0; P.hp = num(p[6], 0, 9999); P.w = typeof p[7] === 'string' && WEAPONS[p[7]] ? p[7] : null; const v = id0(p[8]); P.ride = v ? [v, num(p[9], -1, 700) | 0] : null; }
    if (this.acts) this.acts.got(P, s.h); if (s.x && this.taps.has('extra')) this.taps.get('extra')(P, s.x); if (Array.isArray(s.c)) for (const r of s.c.slice(0, 40)) this.carRow(P, r); if (Array.isArray(s.q)) for (const r of s.q.slice(0, 60)) this.propRow(P, r); if (Array.isArray(s.n) && f === this.link.hostId) for (const r of s.n.slice(0, 80)) this.npcRow(r);
  }
  /** Host: who has come, gone, fallen or got up since the last look. */
  census() {
    if (!this.live) return; const C = this.g.characters, now = new Set(); for (const n of C.npcs) { if (!this.shared(n)) continue; now.add(n); if (!n.nid) { n.nid = ++this.nn; n.nWas = { alive: true, living: true, gun: null }; this.known.set(n.nid, n); this.send('n+', this.person(n)); } const W = n.nWas, m = n.mind, gun = (m && m.gun) || null; if (gun !== W.gun) { W.gun = gun; this.send('nw', [n.nid, gun || 0]); }
      if (n.alive !== W.alive) { W.alive = n.alive; if (!n.alive) { const b = n.ragdoll && n.ragdoll.parts.torso.body, v = b && b.isValid() ? b.linvel() : { x: 0, y: 0, z: 0 }, t = this.g.friends.pos(n); this.send('nd', [n.nid, n.living ? 1 : 0, r2(t.x), r2(t.y), r2(t.z), r2(v.x), r2(v.y), r2(v.z)]); W.living = n.living; } else { const t = n.body.translation(); this.send('nu', [n.nid, r2(t.x), r2(t.y), r2(t.z), r2(n.yaw)]); n.nSent = null; } } else if (!n.alive && W.living && !n.living) { W.living = false; this.send('nx', n.nid); } }
    for (const [id, n] of this.known) if (!now.has(n)) { this.known.delete(id); this.send('n-', id); if (!C.npcs.includes(n)) n.nid = null; }
  }
  npcRows(add, max) {
    const L = [], t = real(); for (const n of this.known.values()) if (n.alive && n.body && !n.seat) L.push(n); for (let k = 0, m = 0; k < L.length && m < max; k++) { const n = L[(this.npcAt + k) % L.length], b = n.body.translation(), P = n.state === 'respond' && n.drawT > 0.2, f = (P ? NF.aim : 0) | (n.state === 'flee' ? NF.panic : 0) | (n.club && n.club.swing > 0 ? NF.swing : 0) | (n.mind && n.mind.handsT > this.g.simTime ? NF.hands : 0), r = [n.nid, r2(b.x), r2(b.y), r2(b.z), r2(wrap(n.yaw)), f, P ? r2(n.aimPitch) : 0], S = n.nSent; if (S && t - S.t < 1.6 + (n.nid % 7) * 0.1 && Math.abs(S.r[1] - r[1]) + Math.abs(S.r[2] - r[2]) + Math.abs(S.r[3] - r[3]) < 0.02 && Math.abs(S.r[4] - r[4]) < 0.03 && S.r[5] === f) continue; if (!add('n', r)) { this.npcAt = (this.npcAt + k) % L.length; return; } n.nSent = { t, r }; m++; if (m === max) this.npcAt = (this.npcAt + k + 1) % L.length; }
    for (const n of this.known.values()) if (n.alive && n.seat && n.seat.q.prop.nid && t - (n.nSeatT || 0) > 1.4) { if (!add('n', [n.nid, n.seat.q.prop.nid, n.seat.q.seats.indexOf(n.seat.s)])) return; n.nSeatT = t; }
  }
  npcRow(r) {
    if (!Array.isArray(r)) return; const n = this.people.get(r[0]); if (!n || !n.alive || !n.net) return; if (typeof r[1] === 'string') { const p = this.find(r[1]), c = p && p.car, s = c && c.seats[num(r[2], -1, 700)]; if (s && !n.seat && !s.who) this.g.ride.seat(n, c, s); if (n.seat) n.seat.keep = true; return; } if (n.seat) this.g.ride.unseat(n), n.body.setBodyType(this.g.RAPIER.RigidBodyType.KinematicPositionBased, true);
    n.net.tr.put(num(r[1]), num(r[2], -500), num(r[3]), num(r[4], -7, 7)); const f = num(r[5], 0, 255) | 0; if (f & NF.swing && !(n.net.f & NF.swing)) n.net.swing = real(); n.net.f = f; n.net.pitch = num(r[6], -1.6, 1.6);
  }
  /** Guests keep no people of their own, apart from the crowd and whoever sits in what only they can see. */
  clean() { const C = this.g.characters; for (const n of C.npcs.slice()) if (!n.net && !n.soul && !n.isPlayer && !n.nonliving && !n.seat && !(n.mind && n.mind.job && !n.mind.friend)) C.remove(n); }
  person2(o) {
    const g = this.g, i = num(o && o.i, 1, 1e9), a = txt(o && o.a, 40); if (!i || !ARCH.has(a) || !Array.isArray(o.p)) return null; const old = this.people.get(i); if (old && g.characters.npcs.includes(old)) return old; const n = this.act(() => g.characters.spawn(a, V(num(o.p[0]), num(o.p[1], -500), num(o.p[2])), num(o.p[3], -7, 7), { seed: num(o.s, 1, 1e9) | 0, dye: o.d && typeof o.d === 'object' ? o.d : null })); if (!n) return null;
    n.net = { tr: new Track(), f: 0 }; n.net.tr.put(num(o.p[0]), num(o.p[1], -500), num(o.p[2]), num(o.p[3], -7, 7)); n.nid = i; n.net.o = o; n.boss = o.b ? n.boss || { puppet: true } : null; n.body.setBodyType(g.RAPIER.RigidBodyType.KinematicPositionBased, true); const m = g.friends.mind(n); m.name = txt(o.n, 24) || m.name; m.greeted = true; this.people.set(i, n); if (typeof o.w === 'string' && WEAPONS[o.w]) this.act(() => g.friends.arm(n, o.w)); return n;
  }

  /* ------------------------------------------------ loose things ------------------------------------------------ */
  propRows(add, max) {
    const g = this.g, L = [], now = real(), hold = [g.carry.held && g.carry.held.prop, g.tools.held && g.tools.held.prop, ...(g.hands ? g.hands.props() : [])]; for (const p of hold) if (p && p.nid) { this.claim(p, 1.2); p.nHold = now; } const tied = this.tied(); const rest = [];
    for (const p of g.map.props) { if (!p.nid || p.car || p.still || p.frag || p.asChild || !p.body.isValid()) continue; const b = p.body, up = b.isDynamic() && !b.isSleeping(); if (!up && !p.nLive) continue; if (tied.has(p) && p.nPin !== this.me) { p.nPin = this.me; this.send('pin', p.nid); } else if (!tied.has(p) && p.nPin === this.me) { p.nPin = null; this.send('pin', p.nid + '!'); } if (this.owner(p) !== this.me) { p.nLive = 0; continue; } const t = b.translation(), a = p.nSent, d = a ? Math.hypot(t.x - a[0], t.y - a[1], t.z - a[2]) : 1, q = b.rotation(), tw = a ? Math.abs(q.x * a[3] + q.y * a[4] + q.z * a[5] + q.w * a[6]) : 0; if (!up || (p.nLive && d < 0.004 && tw > 0.9998 && now - p.nT > 0.7)) { p.nLive = 0; rest.push([p.nid, ...pose(b), p.frozen ? 1 : 0]); p.nSent = pose(b); continue; } if (d < 0.006 && tw > 0.9997 && !hold.includes(p)) continue; L.push([hold.includes(p) ? -1 : g.player.position.distanceToSquared(t), p]); }
    if (rest.length) this.send('rest', rest.slice(0, 40)); if (!L.length) return; L.sort((x, y) => x[0] - y[0]); const k0 = L.length > max ? this.propAt % L.length : 0; for (let i = 0; i < Math.min(max, L.length); i++) { const p = L[i === 0 ? 0 : (k0 + i) % L.length][1], b = p.body, v = b.linvel(), P = pose(b); if (!add('q', [p.nid, ...P.map((x, j) => (j < 3 ? r2(x) : r2(x))), r2(v.x), r2(v.y), r2(v.z), p.nOwn && p.nOwn.id === this.me ? 1 : 0])) break; p.nSent = P; p.nLive = 1; p.nT = now; } if (L.length > max) this.propAt += max - 1;
  }
  /** People who are held by a hand or by the physics gun: where the part that is held is, told to all while it lasts, and how fast it was let go. */
  pulls(now) {
    if (now - (this.pullT || 0) < (this.link.rate < 15 ? 0.2 : 0.1)) return; this.pullT = now; const g = this.g, L = [], T = g.tools.held, on = new Map(); if (g.hands) for (const h of g.hands.list) if (h.held && h.held.kind === 'rag') L.push([h.held.npc, h.held.part, h.held.body]); if (T && T.ragdoll && T.info && T.info.npc) L.push([T.info.npc, T.info.part, T.body]);
    for (const [n, part, b] of L) { if (!n.nid || on.has(n) || !b.isValid() || (n.net && n.net.player)) continue; const t = b.translation(), v = b.linvel(); on.set(n, b); this.send('np', [n.nid, part, r2(t.x), r2(t.y), r2(t.z), r2(v.x), r2(v.y), r2(v.z)]); }
    for (const [n, b] of this.pulled || []) if (!on.has(n) && n.nid && b.isValid()) { const v = b.linvel(); this.send('np', [n.nid, 0, 0, 0, 0, r2(v.x), r2(v.y), r2(v.z)]); } this.pulled = on;
  }
  /** Another player's hand pulls at somebody here. */
  tug(n, h, now) {
    const I = n.nPull, R = n.ragdoll, q = I && R && R.parts[I.part], b = q && q.body; if (!b || !b.isValid() || now - I.t > 0.7 || !this.g.characters.npcs.includes(n) || (this.g.hands && this.g.hands.holds(n))) { n.nPull = null; this.tugs.delete(n); return; } const t = b.translation(), d = _a.copy(I.p).addScaledVector(I.v, Math.min(0.2, now - I.t)); d.x -= t.x; d.y -= t.y; d.z -= t.z;
    if (d.length() > 2.5) { for (const k of [...Object.values(R.parts).map((x) => x.body), ...(R.links || [])]) if (k && k.isValid()) { const u = k.translation(); k.setTranslation({ x: u.x + d.x, y: u.y + d.y, z: u.z + d.z }, true); } return; } d.multiplyScalar(Math.min(16, 0.7 / h)); if (d.length() > 11) d.setLength(11); b.setLinvel({ x: d.x, y: d.y, z: d.z }, true);
  }
  /** Everything that hangs together by welds, ropes or axles of this player's moves as one here, so it is told from here. */
  tied() { const S = new Set(), T = this.g.tools; for (const c of T.constraints) for (const b of [c.a, c.b]) if (b && b !== T.worldBody && b.isValid()) { const p = T.propOfBody(b); if (p && p.nid && (!p.nPin || p.nPin === this.me)) S.add(p); } return S; }
  propRow(P, r) {
    if (!Array.isArray(r)) return; const p = this.find(id0(r[0])); if (!p || p.car || p.still || !p.body.isValid()) return; const mine = this.owner(p) === this.me, now = real(); if (p.held || (this.g.carry.held && this.g.carry.held.prop === p) || (this.g.tools.held && this.g.tools.held.prop === p)) return; if (r[11] === 1) { if (mine && p.nOwn && p.nOwn.id === this.me && now < p.nOwn.t - 1.5) return; p.nOwn = { id: P.id, t: now + 1.2 }; } else if (mine && p.nOwn && now < p.nOwn.t) return;
    if (p.frozen) this.act(() => this.g.tools.freezeBody(p.body, false)); const I = p.nIn ||= { p: V(), q: new THREE.Quaternion(), v: V() }; I.p.set(num(r[1]), num(r[2], -500), num(r[3])); quat(r, 4, I.q); I.v.set(num(r[8], -200, 200), num(r[9], -200, 200), num(r[10], -200, 200)); I.t = now; I.by = P.id; p.nLive = 0; this.moving.add(p);
  }
  /** This device stood still for a while (a long load, the browser in the background): what the others said in the meantime is only now being read, so nobody counts as silent. */
  froze(gap, now) { const on = (o, k) => { o[k] = Math.min(now, o[k] + gap); }; for (const c of this.g.vehicles.cars.list) if (c.rail instanceof NetRail) on(c.rail, 't'); for (const p of this.moving) if (p.nIn) on(p.nIn, 't'); for (const v of this.g.vehicles.list) if (v.nIn) on(v.nIn, 't'); for (const P of this.players.values()) on(P, 'heard'); }
  /** Whether somebody else answers for this thing at the moment. */
  others(p) { return this.on && this.live && !!p.nid && this.owner(p) !== this.me; }
  /** A copy of an aircraft whose player is gone: nobody flies it, so it leaves with them instead of falling on everybody. */
  empty(c) { const V_ = this.g.vehicles; if (V_.driving === c || [...this.players.values()].some((q) => q.seat && q.seat.c === c)) return false; this.act(() => this.g.map.removeProp(c.prop)); return true; }
  /** Before every step: put what others move where they say it is. */
  step(h) {
    if (!this.on) return; const now = real(), gap = now - (this.stepT || now); this.stepT = now; if (gap > 0.3) this.froze(gap, now); for (const p of this.moving) { const I = p.nIn, b = p.body; if (!I || !b.isValid() || now - I.t > 0.7) { this.moving.delete(p); p.nIn = null; continue; } if (!b.isDynamic()) continue; const t = b.translation(), g = _a.copy(I.p).addScaledVector(I.v, Math.min(0.25, now - I.t)), d = Math.hypot(g.x - t.x, g.y - t.y, g.z - t.z), k = d > 2.5 ? 1 : Math.min(1, h * 14); b.setTranslation({ x: t.x + (g.x - t.x) * k, y: t.y + (g.y - t.y) * k, z: t.z + (g.z - t.z) * k }, true); _q.copy(b.rotation()).slerp(I.q, k); b.setRotation(_q, true); b.setLinvel(I.v, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); }
    if (this.tugs) for (const n of this.tugs) this.tug(n, h, now); for (const c of this.g.vehicles.cars.list) if (c.rail instanceof NetRail) { if (!c.body.isValid()) continue; if (c.rail.stale(now)) c.rail.off(); else c.rail.step(h); } for (const v of this.g.vehicles.list) if (v.nIn) this.machine(v, h, now);
  }

  /* ------------------------------------------------ vehicles ------------------------------------------------ */
  carRows(add) {
    const g = this.g, now = real(); for (const c of g.vehicles.cars.list) {
      const p = c.prop; if (!p.nid || c.isPiece || !c.body.isValid() || c.nLoose) continue; if (c.rail instanceof NetRail && (c.rail.manned || c.rail.aloft)) { c.wreckT = 0; continue; } if (c.isAir && (c.breakAt || c.wreckT || c.wasted)) { c.nLoose = true; if (this.owner(p) === this.me) { const v = c.body.linvel(), w = c.body.angvel(); this.send('wreck', [p.nid, ...pose(c.body), r2(v.x), r2(v.y), r2(v.z), r2(w.x), r2(w.y), r2(w.z)]); } if (c.rail instanceof NetRail) c.rail.off(); continue; } if (c.rail instanceof NetRail || c.rail || this.owner(p) !== this.me) continue; const drv = g.vehicles.driving === c, up = !c.body.isSleeping(); if (!up && !drv) { if (c.nLive) { c.nLive = 0; this.send('rest', [[p.nid, ...pose(c.body), 0]]); this.skin(c); } continue; }
      const v = c.body.linvel(), f = (c.on ? 1 : 0) | (c.hand ? 2 : 0) | (c.onG ? 4 : 0) | (c.honk ? 8 : 0), r = [p.nid, ...pose(c.body), r2(v.x), r2(v.y), r2(v.z), f, r2(c.steer || 0), r2(c.thr || 0), Math.round(c.rpm || 0), c.lights | 0]; if (c.isAir) r.push(r2(c.pwr || 0), r2(c.gearTo ?? 1), r2(c.flapTo || 0), r2(c.eng && c.eng[0] ? c.eng[0].sp : 0)); else if (c.isLift) r.push(r2(c.fork || 0), r2(c.tilt || 0)); if (!add('c', r)) return; c.nLive = 1; if (now - (c.nSkinT || 0) > (this.link.rate < 15 ? 3 : 1.2)) { c.nSkinT = now; this.skin(c); }
    }
    for (const v of g.vehicles.list) { const p = v.prop; if (!p.nid || !v.body.isValid() || g.vehicles.driving !== v) { if (v.nLive && p.nid && v.body.isValid()) { v.nLive = 0; this.send('rest', [[p.nid, ...pose(v.body), 0]]); } continue; } v.nLive = 1; const u = v.body.linvel(); if (!add('c', [p.nid, ...pose(v.body), r2(u.x), r2(u.y), r2(u.z), 16, ...(v.loader ? [r3(v.la), r3(v.lt), r2(v.claw)] : [r3(v.slew), r2(v.reach), r2(v.h), r2(v.claw)])])) return; }
  }
  carRow(P, r) {
    if (!Array.isArray(r)) return; const g = this.g, p = this.find(id0(r[0])); if (!p) return; const pos = V(num(r[1], -1e5, 1e5), num(r[2], -500, 3e4), num(r[3], -1e5, 1e5)), q = quat(r, 4), v = V(num(r[8], -900, 900), num(r[9], -900, 900), num(r[10], -900, 900)), f = num(r[11], 0, 255) | 0;
    if (p.veh) { const m = p.veh; if (g.vehicles.driving === m) return; m.nIn = { p: pos, q, v, t: real(), a: r.slice(12, 16).map((x) => num(x, -50, 50)) }; return; } const c = p.car; if (!c || c.nLoose || (this.owner(p) === this.me && p.nOwn)) return; if (g.vehicles.driving === c && (!g.vehicles.place || g.vehicles.place.drive)) return; if (c.rail && !(c.rail instanceof NetRail)) return;
    const R = c.rail || new NetRail(this, c, P.id); R.by = P.id; R.put(pos, q, v); p.nOwn = { id: P.id, t: real() + 1.5 }; c.on = !!(f & 1) && !c.dead; c.hand = !!(f & 2); c.onG = c.isAir ? !!(f & 4) : f & 4 ? 4 : 0; c.steer = num(r[12], -1.2, 1.2); c.thr = num(r[13], -1, 1); c.rpm = num(r[14], 0, 2e4); c.lights = num(r[15], 0, 9) | 0; if (f & 8 && !c.honk && c.horn) try { c.horn(); } catch { /* no horn */ }
    if (c.isAir) { c.pwr = num(r[16], -1, 1.5); if (c.gears) c.gearTo = num(r[17], 0, 1); c.flapTo = num(r[18], 0, 1); if (!c.npc) c.npc = { net: true, v: 0, want: () => null }; const sp = num(r[19], 0, 1.4); for (const e of c.eng || []) e.sp += (sp - e.sp) * 0.3; } else if (c.isLift) { c.fork = num(r[16], 0, 12); c.tilt = num(r[17], -1, 1); }
  }
  machine(v, h, now) { const I = v.nIn, b = v.body; if (!b.isValid() || now - I.t > 1.2 || this.g.vehicles.driving === v) { v.nIn = null; return; } const t = b.translation(), k = Math.min(1, h * 12); b.setTranslation({ x: t.x + (I.p.x - t.x) * k + I.v.x * h, y: t.y + (I.p.y - t.y) * k, z: t.z + (I.p.z - t.z) * k + I.v.z * h }, true); _q.copy(b.rotation()).slerp(I.q, k); b.setRotation(_q, true); b.setLinvel(I.v, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); const a = I.a, e = (x, y) => x + (y - x) * k; if (v.loader) { v.la = e(v.la, a[0]); v.lt = e(v.lt, a[1]); v.claw = v.clawTo = e(v.claw, a[2] || 0); } else { v.slew += wrap(a[0] - v.slew) * k; v.reach = e(v.reach, a[1]); v.h = e(v.h, a[2]); v.claw = v.clawTo = e(v.claw, a[3] || 0); } v.place(); }
  /** The dents of a car, a small whole number per point of its skin, and which parts it has lost. */
  skin(c, to = null) { if (c.isAir || !c.P || !c.gone) return; let s = 0; const n = c.P.length; for (let i = 0; i < n; i++) s += Math.abs(c.P[i]); const g = c.gone.size; if (Math.abs(s - (c.nSum || 0)) < 0.15 && g === (c.nGone || 0) && !to) return; c.nSum = s; c.nGone = g; const slow = this.link.rate < 15, k = slow ? 30 : 60, L = []; let at = 0; for (let i = 0; i < n; i++) { const v = Math.round(clamp(c.P[i], -1.2, 1.2) * k); if (v) { L.push(i - at, v); at = i; } } this.send('skin', [c.prop.nid, L.length < (slow ? 7000 : 24000) ? L : 0, [...c.gone].map((q) => q.name).slice(0, 80), k], to); }
  bend(r) {
    if (!Array.isArray(r)) return; const p = this.find(id0(r[0])), c = p && p.car; if (!c || c.isAir || !c.P || c === this.g.vehicles.driving || this.owner(p) === this.me) return; if (Array.isArray(r[1])) { const k = r[3] === 60 ? 60 : 30; c.P.fill(0); let at = 0; for (let i = 0; i + 1 < r[1].length; i += 2) { at += num(r[1][i], 0, 1e6) | 0; if (at >= c.P.length) break; c.P[at] = num(r[1][i + 1], -72, 72) / k; } c.dirty = true; this.act(() => { c.rebuild(); }); }
    if (Array.isArray(r[2])) for (const name of r[2].slice(0, 80)) { const q = c.parts.get(name) || c.model.parts.get(name); if (q && !c.gone.has(q)) this.act(() => c.detach(q, V(0, 1, 0))); }
  }

  /* ------------------------------------------------ every frame ------------------------------------------------ */
  update(dt) {
    if (!this.on) return; const g = this.g, now = real(), taken = new Set(); if (this.live) this.pulls(now);
    for (const P of this.players.values()) {
      if (!P.map || !this.live) continue; if (!P.npc && P.tr.t > 0 && now - P.tr.t < 3 && !P.dead) this.play(P); const n = P.npc; if (!n) continue; if (!g.characters.npcs.includes(n)) { P.npc = null; P.seat = null; continue; } if (P.dead) { if (n.alive) { P.down = true; this.act(() => { n.net.fall = true; n.toRagdoll('player'); n.net.fall = false; }); if (n.ragdoll) for (const q of Object.values(n.ragdoll.parts)) if (q.body.isValid()) q.body.setLinvel({ x: P.tr.v.x, y: P.tr.v.y, z: P.tr.v.z }, true); } P.seat = null; continue; } if (!n.alive) { this.unplay(P); continue; }
      const R = P.ride; if (R && R[1] >= 0) { const p = this.find(R[0]), c = p && (p.car || p.veh); if (c && c.seats) { const s = c.seats[R[1]] || c.seats.find((q) => q.drive); if (s && (!P.seat || P.seat.s !== s)) { if (n.seat) g.ride.unseat(n); if (s.who && s.who !== n && !s.who.net) g.ride.unseat(s.who); if (!s.who || s.who === n) { g.ride.seat(n, c, s); if (n.seat) n.seat.keep = true; P.seat = { c, s }; } } n.root.visible = !c.isBike || true; } else if (c) P.seat = { c, s: { drive: true } }; n.root.visible = !(c && !c.seats); } else { if (P.seat) { P.seat = null; if (n.seat) g.ride.unseat(n); n.body.setBodyType(g.RAPIER.RigidBodyType.KinematicPositionBased, true); P.tr.cur.copy(P.tr.p); } n.root.visible = true; } if (!n.seat) this.arm(P); else if (P.wOn) { P.w = null; this.arm(P); }
    }
    for (const n of [...this.people.values()]) if (!g.characters.npcs.includes(n)) this.people.delete(n.nid); void taken;
  }
  frame(show) {
    if (!this.on) return; const cam = this.g.camera, W = innerWidth, H = innerHeight, seen = new Set(); if (show) for (const P of this.players.values()) { const n = P.npc; if (!n) continue; const t = n.alive ? n.root.position : n.ragdoll && n.ragdoll.parts.torso.body.isValid() ? n.ragdoll.parts.torso.body.translation() : null; if (!t) continue; _a.set(t.x, t.y + (n.alive ? 2.05 - (n.crouchK || 0) * 0.35 : 0.6), t.z); const d = _a.distanceTo(cam.position); if (d > 400) continue; _a.project(cam); if (_a.z > 1 || Math.abs(_a.x) > 1.05 || Math.abs(_a.y) > 1.1) continue; let e = this.tags.get(P.id); if (!e) { e = document.createElement('div'); e.append(document.createElement('b'), document.createElement('small'), document.createElement('i')); const m = document.createElement('u'); m.innerHTML = MIC; e.append(m); this.layer.append(e); this.tags.set(P.id, e); } seen.add(P.id); const key = `${P.name}|${P.role || ''}|${Math.ceil(P.hp / 5)}|${P.dead}`; if (e._k !== key) { e._k = key; e.children[0].textContent = P.name; e.children[1].textContent = P.role || ''; e.children[2].style.width = `${clamp(P.hp, 0, 100) * 0.5}px`; e.classList.toggle('dead', P.dead); } const spk = VoiceChat.speaks(P); if (e._s !== spk) { e._s = spk; e.classList.toggle('talks', spk); } const k = clamp(1.15 - d / 90, 0.62, 1); e.style.transform = `translate(${((_a.x + 1) / 2 * W).toFixed(1)}px,${((1 - _a.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%) scale(${k.toFixed(2)})`; e.style.opacity = d > 120 ? 0.55 : 1; }
    for (const [id, e] of this.tags) if (!seen.has(id)) { e.remove(); this.tags.delete(id); }
  }
  /** A map has just been built. When the host opens another one, everybody comes along. */
  moved(map) { this.tag(); if (this.acts) this.acts.fresh(); if (!this.on || !this.host) return; this.people.clear(); this.known.clear(); this.fresh.length = 0; this.boomed.clear(); for (const p of this.players.values()) { p.npc = null; p.seat = null; } this.live = true; this.send('map', { map }); }
  /** Guests ask the host for people; the host simply makes them. */
  wantNPC(id, p, yaw, o = {}) { this.send('ask', { a: id, p: [r2(p.x), r2(p.y), r2(p.z), r2(yaw)], s: o.seed || undefined, d: o.dye || undefined, w: o.gun || undefined, n: o.name || undefined, c: o.car && o.car.prop.nid ? [o.car.prop.nid, o.seat] : undefined }, this.link.hostId); }
}

/* ------------------------------------------------ what the others tell us ------------------------------------------------ */
const HEAR = {
  new(P, d) { return this.make(P, d); },
  gone(P, d) { if (!Array.isArray(d)) return; for (const x of d.slice(0, 60)) { const p = this.find(id0(x)); if (!p) continue; const v = this.g.vehicles.driving; if (v && (v === p.car || v === p.veh)) this.g.vehicles.exit(true); this.act(() => this.g.map.removeProp(p)); this.ids.delete(x); } },
  rest(P, d) { if (Array.isArray(d)) for (const r of d.slice(0, 60)) this.settle(P, r); },
  pin(P, d) { const s = id0(d); if (!s) return; const off = s.endsWith('!'), p = this.find(off ? s.slice(0, -1) : s); if (!p) return; if (off) { if (p.nPin === P.id) p.nPin = null; } else if (!p.nPin) p.nPin = P.id; },
  /** The host's railway clock. */
  rail(P, d, h) { const R = this.g.map.rail; if (h && R && Array.isArray(d)) R.sync(d.slice(0, 40).map((q) => (Array.isArray(q) ? [num(q[0], 0, 1e5), num(q[1], 0, 1e5)] : null))); },
  clear(P, d, h) { if (h) this.act(() => this.g.map.clearSpawnedProps()); },
  look(P, d) { if (!Array.isArray(d)) return; const p = this.find(id0(d[0])); if (!p || p.car) return; this.act(() => { if (typeof d[1] === 'string' && /^#[0-9a-f]{6}$/i.test(d[1])) this.g.tools.paint(p, d[1]); if (typeof d[2] === 'string') this.g.tools.setMaterial(p, txt(d[2], 30)); }); p.nLook = [d[1], d[2]]; },
  hits(P, d) { if (Array.isArray(d)) for (const r of d.slice(0, 40)) this.struckProp(P, r); },
  boom(P, d) { if (!Array.isArray(d)) return; const p = V(num(d[0], -1e5, 1e5), num(d[1], -500, 3e4), num(d[2], -1e5, 1e5)), id = d[5] ? id0(d[5]) : null; if (id) { if (this.boomed.has(id)) return; } else if (this.lastBoom.some(([t, q]) => real() - t < 1.2 && q.distanceTo(p) < 4)) return; const src = id ? this.find(id) : null; if (document.hidden || !(P.bang ||= new Purse(18, 4)).take() || !this.felt.take()) { if (id) this.boomed.add(id); if (src) this.act(() => this.g.map.removeProp(src)); return; } /* never a flood, whoever or whatever makes it */ this.act(() => (src || d[3] < 2 ? this.g.tools.explode(p, num(d[3], 0, 12), num(d[4], 0.5, 90), src) : this.g.ordnance.blast(p, num(d[3], 0, 12), num(d[4], 0.5, 90), null))); },
  vol(P, d, h) { const m = this.g.map.mountain; if (h && m && Array.isArray(d)) m.told(num(d[0], 0, 60), num(d[1], 1, 1.5), num(d[2], 0, 300)); },
  vb(P, d, h) { const m = this.g.map.mountain; if (h && m && m.er > 0 && Array.isArray(d) && !document.hidden) m.hurl([num(d[0], -3000, 3000), num(d[1], -3000, 3000), num(d[2], 5, 14), num(d[3], 0.2, 2.2), num(d[4], 0, 7)]); },
  vask() { const m = this.g.map.mountain; if (this.host && m) m.erupt(); },
  shell(P, d) { if (!Array.isArray(d) || !(P.guns ||= new Purse(20, 12)).take()) return; const p = this.find(id0(d[0])), c = p && p.car; if (!c || c.rail || !c.blown || !c.body.isValid() || this.owner(p) !== this.me) return; const t = p.body.translation(); this.act(() => c.blown(V(num(d[1], -90, 90), num(d[2], -90, 90), num(d[3], -90, 90)).applyQuaternion(_q.copy(p.body.rotation())).add(t), num(d[4], 0, 2.5), num(d[5], 1, 5))); },
  nuke(P, d) { if (on3(d) && (P.bomb ||= new Purse(2, 0.05)).take()) this.act(() => this.g.ordnance.burst({ K: { nuke: true }, p: V(num(d[0], -1e5, 1e5), num(d[1], -500, 3e4), num(d[2], -1e5, 1e5)), mesh: new THREE.Object3D() })); },
  wreck(P, d) { if (!Array.isArray(d)) return; const p = this.find(id0(d[0])), c = p && p.car; if (!c || c.nLoose || !c.body.isValid()) return; c.nLoose = true; if (c.rail instanceof NetRail) c.rail.off(); if (!c.body.isDynamic()) return; c.body.setTranslation({ x: num(d[1], -1e5, 1e5), y: num(d[2], -500, 3e4), z: num(d[3], -1e5, 1e5) }, true); c.body.setRotation(quat(d, 4), true); c.body.setLinvel({ x: num(d[8], -900, 900), y: num(d[9], -900, 900), z: num(d[10], -900, 900) }, true); c.body.setAngvel({ x: num(d[11], -9, 9), y: num(d[12], -9, 9), z: num(d[13], -9, 9) }, true); },
  skin(P, d) { this.bend(d); },
  shelf(P, d) { const S = this.g.stock; if (!S || !S.H || !Array.isArray(d)) return; for (const k of d.slice(0, 260)) { const e = S.H[num(k, 0, 1e7) >> 8], i = num(k, 0, 1e7) & 255; if (e && e.L[i] && !S.act.has(e.i * 256 + i)) S.hide(e, i, true); } },
  shot(P, d) { if (!Array.isArray(d) || !WEAPONS[d[0]]) return; const g = this.g, w = WEAPONS[d[0]], n = P.npc; let from = V(num(d[1]), num(d[2], -500, 3e4), num(d[3])); if (n && n.gun && n.drawT > 0.5) { n.root.updateMatrixWorld(true); from = n.gun.muzzle.getWorldPosition(V()); n.gunKick = 1; } let dir = null; for (let i = 4; i + 2 < d.length && i < 22; i += 3) { const to = V(num(d[i]), num(d[i + 1], -500, 3e4), num(d[i + 2])); dir ||= to.clone().sub(from).normalize(); g.weapons.tracer(from, to); } g.weapons.npcShotFX(w.sound, from, dir || V(0, 0, 1)); if (this.host) this.g.characters.onGunfire(from, !!w.quiet); },
  swing(P, d) { const n = P.npc; if (!n || !n.net) return; n.net.swing = real(); n.net.swingT = Array.isArray(d) ? num(d[1], 0.2, 2) : 0.55; if (n.club && Array.isArray(d)) n.club.over = d[2] === 1; },
  hurt(P, d, h) { if (!Array.isArray(d)) return; const pl = this.g.player, byPlayer = d[3] === 1; if (byPlayer && !this.pvp && !this.g.rp.versus(P.id)) return; if (!byPlayer && !h) return; const at = on3(d[2]) ? V(num(d[2][0]), num(d[2][1]), num(d[2][2])) : P.tr.cur.clone(), kind = ['gunshot', 'melee', 'burn'].includes(d[1]) ? d[1] : 'gunshot', a = num(d[0], 0, 900); const was = pl.dead; this.hitBy = byPlayer ? P.id : null; pl.hurt(a, at, kind); this.hitBy = null; if (!was && pl.dead && byPlayer) this.send('kill', P.name); },
  kill(P, d) { this.g.friends.print('Server', `${txt(d, 16)} took out ${P.name}`, '#ffb0a0'); },
  // people of the host's
  'n+'(P, d, h) { if (h) this.person2(d); },
  'n-'(P, d, h) { const n = h && this.people.get(d); if (n) { this.people.delete(d); if (this.g.characters.npcs.includes(n)) this.g.characters.remove(n); } },
  nd(P, d, h) { const n = h && Array.isArray(d) && this.people.get(d[0]); if (!n || !n.alive) return; if (n.seat) this.g.ride.unseat(n, true); n.net.fall = true; this.act(() => n.toRagdoll('shot', { living: d[1] === 1 })); n.net.fall = false; if (n.ragdoll) for (const q of Object.values(n.ragdoll.parts)) if (q.body.isValid()) q.body.setLinvel({ x: num(d[5], -60, 60), y: num(d[6], -60, 60), z: num(d[7], -60, 60) }, true); },
  nx(P, d, h) { const n = h && this.people.get(d); if (n) { n.living = false; n.health = 0; } },
  nu(P, d, h) { const n = h && Array.isArray(d) && this.people.get(d[0]); if (!n) return; const o = { ...n.net.o, p: d.slice(1, 5), w: (n.mind && n.mind.gun) || n.net.o.w }; this.people.delete(d[0]); if (this.g.characters.npcs.includes(n)) this.g.characters.remove(n); const m = this.person2(o); if (m && n.boss) m.boss = n.boss; },
  nw(P, d, h) { const n = h && Array.isArray(d) && this.people.get(d[0]); if (!n) return; n.net.o.w = typeof d[1] === 'string' ? d[1] : undefined; if (!n.alive) return; this.act(() => { this.g.friends.disarm(n); if (typeof d[1] === 'string' && WEAPONS[d[1]]) this.g.friends.arm(n, d[1]); }); },
  ns(P, d, h) { const n = h && Array.isArray(d) && this.people.get(d[0]); if (n) this.act(() => this.g.friends.say(n, txt(d[1], 200), { loud: d[2] === 1 })); },
  nf(P, d, h) { if (!h || !Array.isArray(d)) return; const n = this.people.get(d[0]), from = V(num(d[2]), num(d[3], -500, 3e4), num(d[4])), to = V(num(d[5]), num(d[6], -500, 3e4), num(d[7])); if (n) n.gunKick = 1; this.g.weapons.tracer(from, to); this.g.weapons.npcShotFX(txt(d[1], 24), from, to.sub(from).normalize()); },
  // the host hears about its people from the guests
  nh(P, d) { if (!this.host || !Array.isArray(d)) return; const n = this.known.get(d[0]), C = this.g.characters; if (!n || !C.npcs.includes(n)) return; const part = txt(d[1], 12), dir = V(num(d[5], -1, 1), num(d[6], -1, 1), num(d[7], -1, 1)); if (dir.lengthSq() < 0.1) return; dir.normalize(); const q = n.ragdoll && !n.ragdoll.parts[part] ? 'torso' : n.parts[part] ? part : 'torso', at = V(num(d[2]), num(d[3], -500, 3e4), num(d[4])), o = d[16]; let sw = Array.isArray(d[15]) ? V(num(d[15][0], -1, 1), num(d[15][1], -1, 1), num(d[15][2], -1, 1)) : null; if (q === part && Array.isArray(o) && o.length >= 6) { const G = n.parts[q], e = V(num(o[3], -1, 1), num(o[4], -1, 1), num(o[5], -1, 1)); G.updateWorldMatrix(true, false); at.set(num(o[0], -1.5, 1.5), num(o[1], -1.5, 1.5), num(o[2], -1.5, 1.5)).applyMatrix4(G.matrixWorld); if (e.lengthSq() > 0.1) dir.copy(e.transformDirection(G.matrixWorld)); if (sw && o.length >= 9) sw = V(num(o[6], -1, 1), num(o[7], -1, 1), num(o[8], -1, 1)).transformDirection(G.matrixWorld); } C.onBulletHit({ type: n.alive ? 'npc' : 'ragdoll', npc: n, part: q }, { point: at, dir, normal: dir.clone().negate(), impulse: num(d[9], 0, 400), power: num(d[10], 0, 5), damage: num(d[8], 0, 900), peer: P, blunt: d[11] === 1, foot: d[12] === 1 ? 'kick' : null, edge: d[12] === 2, pellets: num(d[13], 1, 20, 1), reach: num(d[14], 0, 900), sweep: sw, from: P.tr.cur.clone() }); },
  /** Somebody was wounded on the host's side: the same wound here. */
  ng(P, d, h) { const n = h && Array.isArray(d) && this.people.get(d[0]); if (!n || !n.net) return; const q = V(num(d[3], -2, 2), num(d[4], -2, 2), num(d[5], -2, 2)), v = V(num(d[6], -1, 1), num(d[7], -1, 1), num(d[8], -1, 1)); if (v.lengthSq() < 0.05) return; this.act(() => this.g.gore.told(n, txt(d[1], 1), txt(d[2], 12), q, v.normalize(), num(d[9], 0, 1e6), d[10] && typeof d[10] === 'object' ? d[10] : {})); },
  /** A player was wounded: the same wound on their figure here, or on the own body once it falls. */
  pg(P, d, h) {
    const id = Array.isArray(d) && id0(d[0]); if (!id || (id !== P.id && !h && !this.pvp && this.mode !== 'rp')) return; const q = V(num(d[3], -2, 2), num(d[4], -2, 2), num(d[5], -2, 2)), v = V(num(d[6], -1, 1), num(d[7], -1, 1), num(d[8], -1, 1)); if (v.lengthSq() < 0.05) return; const T = id === this.me ? null : this.players.get(id), k = txt(d[1], 1), x = d[10] && typeof d[10] === 'object' ? d[10] : {}, put = (n) => this.act(() => this.g.gore.told(n, k, txt(d[2], 12), q, v.normalize(), num(d[9], 0, 1e6), x));
    if (T) { if (T.npc) put(T.npc); } else if (id === this.me) this.g.player.wound(put, k);
  },
  np(P, d) {
    if (!Array.isArray(d)) return; const n = (this.host ? this.known : this.people).get(d[0]); if (!n || n.boss) return; const v = V(num(d[5], -25, 25), num(d[6], -25, 25), num(d[7], -25, 25));
    if (d[1] === 0) { n.nPull = null; const R = n.ragdoll; if (R && !n.alive) { n.daze = Math.max(n.daze || 0, this.g.simTime + 0.8); if (v.length() > 1.5) for (const k of [...Object.values(R.parts).map((x) => x.body), ...(R.links || [])]) if (k && k.isValid() && k.isDynamic()) k.setLinvel({ x: v.x, y: v.y, z: v.z }, true); } return; }
    const part = txt(d[1], 14); if (this.host && n.alive) n.toRagdoll('grabbed', { living: true }); if (!n.ragdoll || !Object.hasOwn(n.ragdoll.parts, part)) return; n.nPull = { part, p: V(num(d[2]), num(d[3], -500), num(d[4])), v, t: real() }; (this.tugs ||= new Set()).add(n);
  },
  nk(P, d) { if (!this.host || !Array.isArray(d)) return; const n = this.known.get(d[0]); if (n && n.alive && !n.boss) n.toRagdoll(txt(d[1], 12), { living: true }); },
  ask(P, d) { if (!this.host || !d || !Array.isArray(d.p)) return; const a = ARCH.get(txt(d.a, 40)), g = this.g; if (!a || a.locked) return; const t = real(); if (t < (P.askT || 0)) return; P.askT = t + 0.15; const n = g.characters.spawn(a.id, V(num(d.p[0]), num(d.p[1], -500), num(d.p[2])), num(d.p[3], -7, 7), { seed: num(d.s, 0, 1e9) | 0 || undefined, dye: d.d && typeof d.d === 'object' ? d.d : undefined }); if (!n) return; n.nBy = P.id; if (typeof d.n === 'string') g.friends.mind(n).name = txt(d.n, 24); if (typeof d.w === 'string' && WEAPONS[d.w]) g.friends.arm(n, d.w); if (Array.isArray(d.c)) { const p = this.find(id0(d.c[0])), c = p && p.car, s = c && c.seats && c.seats[num(d.c[1], 0, 2000) | 0]; if (s && !s.who && s.eye) g.crew.put(n, c, { s, k: s.drive ? 'pilot' : s.gun ? 'gun' : s.cabin ? 'cabin' : 'co' }); } },
  unask(P) { if (!this.host) return; const C = this.g.characters, L = C.npcs.filter((n) => n.nBy === P.id); if (L.length) C.remove(L[L.length - 1]); },
  rmn(P, d) { if (!this.host) return; const n = this.known.get(d); if (n && !n.boss && this.g.characters.npcs.includes(n)) this.g.characters.remove(n); },
  dev(P, d) { if (!Array.isArray(d)) return; const p = this.find(id0(d[0])), v = p && p.dev; if (!v) return; if (d[1] === 'l') { const L = v.lid && (v.lid.list ? v.lid.list[num(d[2], 0, 40) | 0] : v.lid), k = num(d[3], 0, 1); if (L && !L.gone) { if (k > 0.999 || k < 0.001) L.fold(k > 0.5); else { L.goal = L.shutAt * k; L.go(); } } return; } const L = this.g.map.props, was = new Set(L), C = this.g.carry, held = C.held; this.act(() => { const l = on3(d[2]) ? V(num(d[2][0], -90, 90), num(d[2][1], -90, 90), num(d[2][2], -90, 90)) : V(); if (p.car) { const t = p.car.touch(l); if (t && t.d && !t.drive) p.car.swingDoor(t.d); return; } if (held) C.held = null; try { v.use(l, d[3] ? txt(d[3], 30) : undefined); } finally { if (held) C.held = held; } for (const q of L.slice()) if (!was.has(q)) this.g.map.removeProp(q); }); },
};
