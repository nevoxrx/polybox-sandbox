/**
 * The connection between players. Two ways, one face:
 *  - RoomLink: the shared room of the Claude viewer this page is open in (signed-in people the page was shared with);
 *  - PeerLink: PeerJS (WebRTC), for the same page hosted on any ordinary website.
 * Both give: send(type, data, to) for things that must arrive in order, state(obj) for "how it is right now",
 * voice(data) for a piece of somebody's voice, which is worth nothing when it is late,
 * and the callbacks onMsg(from, type, data), onState(from, obj), onVoice(from, data), onJoin(id), onLeave(id), onEnd(reason).
 * Everything that arrives was written by somebody else's browser: whoever reads it checks every field.
 */
const SIZE = new TextEncoder(), bytes = (s) => SIZE.encode(s).length;
const PRE = 'polybox2-', SLOTS = 60, ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => { const r = crypto.getRandomValues(new Uint8Array(5)); return [...r].map((v) => ABC[v % ABC.length]).join(''); };
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
export const MAX = 40;
const slot = (i) => 'S' + String(i).padStart(2, '0');
/** A short name for a long one: enough to tell some dozens of players, or two pictures, apart. */
export const tiny = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36).slice(-5).padStart(5, '0'); };
const T0 = performance.now(), now = () => (performance.now() - T0) / 1000;

class Link {
  constructor(code, host) { this.code = code; this.host = host; this.id = null; this.hostId = null; this.open = false; this.done = false; this.max = MAX; this.pic = null; this.every = () => 1; this.skip = () => false; this.deaf = () => false; this.onMsg = this.onState = this.onVoice = this.onJoin = this.onLeave = this.onEnd = this.onCode = () => {}; }
  end(why) { if (this.done) return; this.close(); this.onEnd(why); }
  voice() {}
}
/** A lane that is open and not already full of old sound. */
const flows = (s, most = 40000) => s && s.readyState === 'open' && s.bufferedAmount < most;

/* ------------------------------------------------ PeerJS ------------------------------------------------ */
let lib = null;
/** The PeerJS library, loaded the first time somebody wants to play with others. */
function peerjs() {
  return lib ||= new Promise((ok, no) => { if (window.Peer) { ok(window.Peer); return; } const s = document.createElement('script'); s.src = './vendor/peerjs.min.js'; s.onload = () => (window.Peer ? ok(window.Peer) : no(new Error('PeerJS did not start'))); s.onerror = () => { lib = null; no(new Error('PeerJS did not load')); }; document.head.append(s); });
}
/** How to find a way to each other: two places that tell a player their own outside address, and the relays of PeerJS for networks that let nothing direct through. */
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478', 'turn:eu-0.turn.peerjs.com:3478?transport=tcp'], username: 'peerjs', credential: 'peerjsp' }];
/** Which introduction server to use: the public PeerJS one, or your own through ?peer=host:port/path. */
function broker() {
  const o = { debug: 0, config: { iceServers: ICE, sdpSemantics: 'unified-plan' } }, q = new URLSearchParams(location.search).get('peer'); if (!q) return o;
  const m = /^([\w.-]+)(?::(\d+))?(\/[\w/-]*)?$/.exec(q); if (m) { o.host = m[1]; if (m[2]) o.port = +m[2]; o.path = m[3] || '/'; o.secure = !/^(localhost|127\.)/.test(m[1]); if (!o.secure) o.config = { iceServers: [] }; } return o;
}
/**
 * Small notes that travel through the introduction service itself. They arrive where no direct connection gets through
 * (most mobile networks), so the server list is made of them. A note is the request for a connection with something
 * written on it: that is the one thing the public service passes on, it hangs up on anything else and on more than some
 * kilobytes at once. notes() takes them out before PeerJS answers them with a real connection.
 */
const NOTE = 'n', SDP = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n', PICE = 7000;
const note = (p, to, d) => { try { if (p.open) p.socket.send({ type: 'OFFER', dst: to, payload: { sdp: { type: 'offer', sdp: SDP }, type: 'data', connectionId: 'dc_' + Math.random().toString(36).slice(2, 12), label: NOTE, metadata: d, serialization: 'raw', reliable: true } }); } catch { /* the service hung up: keep() calls it again */ } };
const notes = (p, hear, gone) => { const was = p._handleMessage; p._handleMessage = function (m) { const q = m && m.payload; if (m && m.type === 'OFFER' && q && q.label === NOTE) { if (typeof m.src === 'string' && q.metadata && typeof q.metadata === 'object') hear(m.src, q.metadata); return; } if (m && m.type === 'EXPIRE' && gone && typeof m.src === 'string') gone(m.src); was.call(this, m); }; };
/** The relay of this game (the folder relay/ of the repository), for players whose networks let nothing direct through. Empty: there is none. */
const RELAY = 'wss://polybox-sandbox.ahhtornado9.workers.dev';
/** ?relay=localhost:port tries one on this computer. */
const relay = () => { const q = new URLSearchParams(location.search).get('relay'); return q && /^localhost:\d+$/.test(q) ? 'ws://' + q : RELAY; };
/** One player at the other end of the relay, with the same face as a connection of PeerJS. */
class Far {
  constructor(line, n) { this.line = line; this.n = n; this.label = 'e'; this.open = false; this.shut = false; this.h = {}; const c = this, lane = (k) => ({ onmessage: null, get readyState() { return c.open ? 'open' : 'closed'; }, get bufferedAmount() { return line.ws.bufferedAmount; }, send: (s) => line.put(n, k, s) }); this.fast = lane('s'); this.talk = lane('v'); }
  on(t, f) { (this.h[t] ||= []).push(f); }
  fire(t, v) { for (const f of this.h[t] || []) f(v); }
  up() { if (this.open || this.shut) return; this.open = true; this.fire('open'); }
  send(s) { this.line.put(this.n, 'e', s); }
  hear(s) { let i = 0; while (i < s.length && !this.shut) { const b = s.indexOf(':', i), len = +s.slice(i + 1, b); if (b < 0 || !(len >= 0)) return; const m = s.slice(b + 1, b + 1 + len); if (s[i] === 'e') this.fire('data', m); else { const l = s[i] === 's' ? this.fast : s[i] === 'v' ? this.talk : null; if (l && l.onmessage) l.onmessage({ data: m }); } i = b + 1 + len; } }
  over() { if (this.shut) return; this.shut = true; this.open = false; this.fire('close'); }
  close() { if (this.shut) return; this.line.flush(); this.over(); this.line.drop(this.n); }
}
/** The wire to the relay. The host has all its far players on one, everybody else only the host (number 0). What is said within some hundredths of a second goes together. */
class Line {
  constructor(room, host) {
    this.host = host; this.room = room; this.far = new Map(); this.out = new Map(); this.t = 0; this.onGuest = () => {}; const w = this.ws = new WebSocket(`${relay()}/r/${room}?as=${host ? 'host' : 'guest'}`); if (!host) this.one = this.add(0);
    this.ready = new Promise((ok) => { const late = setTimeout(() => { ok(false); this.end(); }, 9000); w.onopen = () => { clearTimeout(late); ok(true); if (this.one) this.one.up(); }; w.onclose = w.onerror = () => { clearTimeout(late); ok(false); this.end(); }; }); w.onmessage = (e) => { if (typeof e.data === 'string') this.hear(e.data); };
  }
  add(n) { const c = new Far(this, n); this.far.set(n, c); return c; }
  hear(s) {
    if (!this.host) { if (s === '!') this.end(); else this.one.hear(s); return; } if (s[0] === '+') { const c = this.add(+s.slice(1)); this.onGuest(c); c.up(); return; } if (s[0] === '-') { const c = this.far.get(+s.slice(1)); if (c) { this.far.delete(c.n); c.over(); } return; }
    const i = s.indexOf(','), c = this.far.get(+s.slice(0, i)); if (c) c.hear(s.slice(i + 1));
  }
  put(n, lane, s) { if (this.done) return; const was = this.out.get(n) || ''; this.out.set(n, `${was}${lane}${s.length}:${s}`); if (was.length + s.length > 60000) this.flush(); else this.t ||= setTimeout(() => this.flush(), 45); }
  flush() {
    clearTimeout(this.t); this.t = 0; if (this.ws.readyState !== 1 || !this.out.size) return; const go = (s) => { try { this.ws.send(s); } catch { /* it is closing */ } }; if (!this.host) { go(this.out.get(0)); this.out.clear(); return; }
    let a = ''; for (const [n, s] of this.out) { if (a.length + s.length > 200000 && a) { go(a); a = ''; } a += `${n},${s.length};${s}`; } this.out.clear(); if (a) go(a);
  }
  drop(n) { this.far.delete(n); this.out.delete(n); if (!this.host) this.end(); else if (this.ws.readyState === 1) try { this.ws.send('x' + n); } catch { /* it is closing */ } }
  end() { if (this.done) return; this.flush(); this.done = true; clearTimeout(this.t); for (const c of [...this.far.values()]) c.over(); this.far.clear(); try { this.ws.close(1000); } catch { /* already closed */ } }
}
const WHY = { 'browser-incompatible': 'This browser cannot connect to other players', network: 'The connection service cannot be reached', 'server-error': 'The connection service cannot be reached', 'socket-error': 'The connection service cannot be reached', 'socket-closed': 'The connection service cannot be reached', 'peer-unavailable': 'No server with that code is open', 'ssl-unavailable': 'The connection service cannot be reached', webrtc: 'Your network and the one of the host let no direct connection through. Switch one of you between Wi-Fi and mobile data, then try again' };
const PART = 11000, LATE = 'The connection to the server was lost';

/** One wire to one other player: what is said within the same moment travels as one piece, what is long travels in parts. */
class Pipe {
  constructor(c, hear) {
    this.c = c; this.q = []; this.half = new Map(); c.on('data', (s) => {
      if (typeof s !== 'string') return; let L = null; if (s[0] === '~') { const e = s.indexOf('~', 1), m = /^(\w{1,12}),(\d{1,4}),(\d{1,4})$/.exec(s.slice(1, e)); if (!m) return; const i = +m[2], n = +m[3]; if (!(n > 0 && n < 600 && i < n)) return; let h = this.half.get(m[1]); if (!h) { if (this.half.size > 6) this.half.clear(); this.half.set(m[1], h = { n, got: 0, s: [] }); } if (h.s[i] === undefined) { h.s[i] = s.slice(e + 1); h.got++; } if (h.got < h.n) return; this.half.delete(m[1]); s = '[' + h.s.join('') + ']'; }
      try { L = JSON.parse(s); } catch { return; } if (Array.isArray(L)) for (const m of L) if (Array.isArray(m) && typeof m[0] === 'string') hear(m);
    });
  }
  put(s) { this.q.push(s); }
  say(...m) { this.put(JSON.stringify(m)); }
  now(...m) { this.say(...m); this.flush(); }
  flush() {
    if (!this.q.length || !this.c.open) return; const L = this.q; this.q = []; let a = [], n = 0; const go = (s) => { try { this.c.send(s); } catch { /* it is closing */ } }, out = () => { if (a.length) go('[' + a.join(',') + ']'); a = []; n = 0; };
    for (let s of L) { if (s.length > PART) { out(); s = s.replace(/[\u0080-\uffff]/g, (x) => '\\u' + x.charCodeAt(0).toString(16).padStart(4, '0')); const id = Math.random().toString(36).slice(2, 9), m = Math.ceil(s.length / PART); for (let i = 0; i < m; i++) go(`~${id},${i},${m}~` + s.slice(i * PART, (i + 1) * PART)); continue; } if (n + s.length > PART) out(); a.push(s); n += s.length + 1; } out();
  }
}

/**
 * The host sits in the middle. Every server is public: it takes the first free one of a row of well-known names, and
 * whoever opens the server list asks all of those names who is there.
 */
export class PeerLink extends Link {
  static kind = 'peer'; static busy = new Set(); /** The direct way did not work from here: do not wait long for it again. */ static hard = false;
  /** Can this page reach the outside at all? The Claude viewer blocks it, an ordinary website does not. */
  static async available() { return !(window.claude && window.claude.use) && typeof RTCPeerConnection === 'function'; }
  async start() {
    this.Peer = await peerjs(); this.conns = new Map(); this.next = 2; this.sn = 0; this.k = 0; this.last = new Map(); if (this.host) await this.stand(); else await this.come();
    this.open = true; this.heard = now(); this.beat = setInterval(() => this.pulse(), 2500); this.pump = setInterval(() => { if (this.host) for (const q of this.conns.values()) q.p.flush(); else this.p.flush(); }, 40);
  }
  /** Open the server under the first name nobody uses. */
  async stand() { const r = await this.claim(); if (typeof r === 'string') { this.close(); throw Object.assign(new Error(r === 'full' ? 'All public servers are taken right now' : WHY[r] || WHY.network), { type: r }); } this.take(r); }
  async claim() {
    for (let i = 1; i <= SLOTS && !this.done; i++) {
      const code = slot(i); if (PeerLink.busy.has(code)) continue; const r = await new Promise((ok) => { const p = new this.Peer(PRE + code, broker()), late = setTimeout(() => { p.destroy(); ok('network'); }, 15000); let up = false; p.on('open', () => { clearTimeout(late); if (!up) { up = true; ok({ p, code }); } }); p.on('error', (e) => { if (up) { if (e.type === 'unavailable-id' && this.peer === p) this.move(); return; } clearTimeout(late); p.destroy(); ok(e.type || 'network'); }); });
      if (r !== 'unavailable-id') return r; PeerLink.busy.add(code);
    }
    return 'full';
  }
  take({ p, code }) { this.code = code; this.peer = p; this.id = this.hostId = 'p1'; this.keep(p); p.on('connection', (c) => this.guest(c)); notes(p, (from, d) => this.asked(from, d)); this.onCode(code); }
  /** Somebody took the name while this phone was asleep: go on under another one. Whoever is already here stays. */
  async move() { if (this.moving || this.done) return; this.moving = true; (this.old ||= []).push(this.peer); PeerLink.busy.add(this.code); let r = 'network'; for (let i = 0; i < 40 && !this.done && typeof r === 'string'; i++) { if (i) await new Promise((k) => setTimeout(k, 4000)); r = await this.claim(); } this.moving = false; if (typeof r === 'string') return; if (this.done) r.p.destroy(); else this.take(r); }
  /** Somebody looks at the server list: tell them what is on here, and show them the picture if they do not have it yet. */
  asked(from, d) {
    if (this.done) return; if (d.q === 'me') { if (from === this.peer.id) this.echo = now(); return; } if (d.q !== 'who' && d.q !== 'relay') return; const t = now(); if (!(t - this.qt < 1)) { this.qt = t; this.qn = 0; } if (++this.qn > 40) return; if (d.q === 'relay') { this.meet().then((id) => { if (!this.done) note(this.peer, from, { q: 'room', id }); }); return; }
    const k = this.card ? this.card() : {}; if (this.pic) k.pid = this.pid ||= tiny(this.pic); note(this.peer, from, { q: 'card', k }); if (this.pic && d.have !== k.pid) for (let i = 0, n = Math.ceil(this.pic.length / PICE); i < n; i++) note(this.peer, from, { q: 'pic', pid: k.pid, i, n, s: this.pic.slice(i * PICE, (i + 1) * PICE) });
  }
  /** Somebody cannot reach this host directly: open a room at the relay, once, and tell them its name. */
  async meet() { if (!relay()) return null; if (!this.wire || this.wire.done) { const id = [...crypto.getRandomValues(new Uint8Array(20))].map((v) => v.toString(16).padStart(2, '0')).join(''), L = this.wire = new Line(id, true); L.onGuest = (c) => this.guest(c); } const L = this.wire; return (await L.ready) ? L.room : null; }
  /**
   * Stay known to the introduction service. Phones cut the line without a word when the player looks at another app, so
   * the host now and then writes to itself: when that does not come back, it hangs up and calls again.
   */
  keep(p) {
    const mine = () => !this.done && !p.destroyed && this.peer === p, up = () => { try { if (mine() && p.disconnected) p.reconnect(); } catch { /* the players stay connected without it */ } }; p.on('disconnected', () => setTimeout(up, 1500)); if (!this.host) return;
    let late = 0; const ask = (ms) => { if (!mine()) return; if (p.disconnected) { up(); return; } const t = now(); note(p, p.id, { q: 'me' }); clearTimeout(late); late = setTimeout(() => { if (mine() && !p.disconnected && !(this.echo >= t)) p.disconnect(); }, ms); }, look = () => { if (!document.hidden) ask(4000); }, sure = setInterval(() => ask(8000), 20000);
    document.addEventListener('visibilitychange', look); addEventListener('online', look); (this.undo ||= []).push(() => { clearInterval(sure); clearTimeout(late); document.removeEventListener('visibilitychange', look); removeEventListener('online', look); });
  }
  /** Join: the direct way first, and when that is not there after some seconds, through the relay. */
  come() {
    return new Promise((ok, no) => {
      let up = false, out = null, far = false, dead = !relay(), soon = 0, told = null; const ways = new Set(), host = PRE + this.code, none = () => `${WHY.webrtc} (own address: ${ways.has('srflx') ? 'yes' : 'no'}, relay: ${ways.has('relay') ? 'yes' : 'no'}${relay() ? `, own relay: ${dead ? 'no' : 'yes'}` : ''})`, p = this.peer = new this.Peer(broker());
      const fail = (m, t) => { if (up) return; clearTimeout(late); clearTimeout(soon); this.close(); no(Object.assign(new Error(m), { type: t })); }, late = setTimeout(() => fail(none()), relay() ? 30000 : 16000); this.keep(p); p.on('error', (e) => { if (out || far) return; fail(e && e.type !== 'webrtc' && WHY[e.type] || none(), e && e.type); }); notes(p, (from, d) => { if (from === host && d.q === 'room' && told) told(typeof d.id === 'string' && /^[a-z0-9]{20,40}$/.test(d.id) ? d.id : null); }, (id) => { if (id === host && !up) fail(WHY['peer-unavailable'], 'peer-unavailable'); });
      const take = (c) => {
        out = c; const P = this.p = new Pipe(c, ([t, d, f]) => {
          if (out !== c) return; this.heard = now(); if (t === '!you' && !up) { up = true; clearTimeout(late); clearTimeout(soon); this.id = String(d); this.hostId = 'p1'; this.quick(c); if (!c.line) PeerLink.hard = false; ok(); return; }
          if (t === '!full') { fail('That server is full'); return; } if (!up || t === '!ping') return; if (t === '!in') this.onJoin(String(d)); else if (t === '!out') { this.last.delete(String(d)); this.onLeave(String(d)); } else if (t[0] !== '!') this.onMsg(String(f || 'p1'), t, d);
        }), lost = () => { if (out !== c || this.done) return; if (up) { this.end(LATE); return; } if (dead) { fail(none()); return; } out = null; if (!far) round(); else if (c.line) fail(none()); }; c.on('close', lost); c.on('error', lost); return P;
      };
      const round = async () => {
        if (far || up || this.done) return; if (out && out.open && !this.slow) { this.slow = true; soon = setTimeout(round, 4000); return; } far = true;
        const id = await new Promise((k) => { told = k; const ask = () => { if (!up && !this.done) note(p, host, { q: 'relay' }); }; ask(); setTimeout(ask, 3000); setTimeout(() => k(null), 11000); }), L = id && !up && !this.done ? this.wire = new Line(id, false) : null, there = L && await L.ready;
        if (up || this.done || !there) { if (L) { this.wire = null; L.end(); } if (!up && !this.done) { dead = true; if (!out) fail(none()); } return; } // the direct way may still work out
        const was = out; out = null; PeerLink.hard = true; if (was) try { was.close(); } catch { /* it never opened */ } take(L.one);
      };
      p.on('open', () => { if (out || far) return; const c = p.connect(host, { label: 'e', reliable: true, serialization: 'raw' }); take(c); try { c.peerConnection.addEventListener('icecandidate', (e) => { if (e.candidate && e.candidate.type) ways.add(e.candidate.type); }); } catch { /* only for the message */ } if (relay()) soon = setTimeout(round, PeerLink.hard ? 900 : 3500); });
    });
  }
  /** A second, faster lane beside the first: what gets lost there is not repeated, because something newer is on its way. */
  quick(c) { try { const s = this.s = c.fast || c.peerConnection.createDataChannel('s', { ordered: false, maxRetransmits: 0 }); s.onmessage = (e) => { this.heard = now(); if (typeof e.data === 'string') for (const l of e.data.split('\n')) this.line(l); }; } catch { this.s = null; }
    try { const v = this.v = c.talk || c.peerConnection.createDataChannel('v', { ordered: false, maxRetransmits: 0 }); v.onmessage = (e) => { this.heard = now(); let m = null; try { m = typeof e.data === 'string' && e.data.length < 6000 ? JSON.parse(e.data) : null; } catch { return; } if (Array.isArray(m) && typeof m[0] === 'string') this.onVoice(m[0], m[1]); }; } catch { this.v = null; } }
  /** A piece of voice. The host passes it on to everybody who can hear it. */
  voice(d) { if (!this.open) return; try { if (!this.host) { if (flows(this.v)) this.v.send(JSON.stringify(d)); } else this.spread('p1', d); } catch { /* it is closing */ } }
  spread(from, d) { let s = null; for (const o of this.conns.values()) if (o.id !== from && flows(o.v) && !this.deaf(from, o.id, d)) try { o.v.send(s ||= JSON.stringify([from, d])); } catch { /* it is closing */ } }
  /** One player as they are right now: who, which count, what. */
  line(l) { const a = l.indexOf('|'), b = l.indexOf('|', a + 1); if (a < 1 || b < 0) return; const id = l.slice(0, a), n = +l.slice(a + 1, b), was = this.last.get(id); if (!(n >= 0) || (was !== undefined && n <= was && was - n < 400)) return; this.last.set(id, n); let o = null; try { o = JSON.parse(l.slice(b + 1)); } catch { return; } if (o && typeof o === 'object') this.onState(id, o); }
  guest(c) {
    if (this.done) { c.close(); return; } if (c.label === 'i') { const p = new Pipe(c, () => {}); c.on('open', () => { const have = c.metadata && c.metadata.have, k = this.card ? this.card() : {}; if (this.pic) { k.pid = tiny(this.pic); if (have !== k.pid) k.pic = this.pic; } p.now('card', k); setTimeout(() => c.close(), 4000); }); return; } if (c.label !== 'e') { c.close(); return; }
    let q = null; const p = new Pipe(c, ([t, d, f, to]) => { if (!q) return; q.heard = now(); if (t[0] === '!') return; if (!to || to === 'p1') this.onMsg(q.id, t, d); if (to !== 'p1') { let s = null; for (const o of this.conns.values()) if (o !== q && (!to || to === o.id) && !this.skip(t, q.id, o.id)) o.p.put(s ||= JSON.stringify([t, d, q.id])); } });
    c.on('open', () => {
      if (this.conns.size + 1 >= this.max) { p.now('!full', 1); setTimeout(() => c.close(), 800); return; } q = { id: 'p' + this.next++, e: c, p, s: null, heard: now(), sn: -1, raw: null, got: new Map(), k: this.next };
      const lane = (s) => { q.s = s; s.onmessage = (m) => { q.heard = now(); const t = m.data; if (typeof t !== 'string' || t.length > 24000) return; const i = t.indexOf('|'), n = +t.slice(0, i); if (!(n >= 0) || (n <= q.sn && q.sn - n < 400)) return; q.sn = n; q.raw = t.slice(i + 1); let o = null; try { o = JSON.parse(q.raw); } catch { q.raw = null; return; } if (o && typeof o === 'object') this.onState(q.id, o); }; }; const talk = (v) => { q.v = v; let n = 60, t0 = now(); v.onmessage = (m) => { const t = q.heard = now(); n = Math.min(90, n + (t - t0) * 45); t0 = t; if (n < 1 || typeof m.data !== 'string' || m.data.length > 6000) return; n--; let d = null; try { d = JSON.parse(m.data); } catch { return; } if (!Array.isArray(d)) return; this.onVoice(q.id, d); this.spread(q.id, d); }; };
      if (c.fast) { lane(c.fast); talk(c.talk); } else c.peerConnection.ondatachannel = (e) => { if (e.channel.label === 's') lane(e.channel); else if (e.channel.label === 'v') talk(e.channel); };
      this.conns.set(q.id, q); p.now('!you', q.id); for (const o of this.conns.values()) if (o !== q) { o.p.say('!in', q.id); p.say('!in', o.id); } const gone = () => this.drop(q); c.on('close', gone); c.on('error', gone); this.onJoin(q.id);
    });
  }
  drop(q) { if (this.conns.get(q.id) !== q) return; this.conns.delete(q.id); try { q.e.close(); } catch { /* already closed */ } for (const o of this.conns.values()) { o.got.delete(q.id); o.p.say('!out', q.id); } this.onLeave(q.id); }
  send(t, d, to = null) { if (!this.open) return; if (!this.host) { this.p.put(JSON.stringify(to ? [t, d, 0, to] : [t, d])); return; } const s = JSON.stringify([t, d]); for (const o of this.conns.values()) if (!to || to === o.id) { if (to || !this.skip(t, 'p1', o.id)) o.p.put(s); } }
  /** How many are playing: the more there are, the less often and the less each of them tells. */
  get many() { return this.host ? this.conns.size + 1 : this.crowd || 2; }
  get rate() { const n = this.many; return n <= 8 ? 20 : n <= 16 ? 15 : n <= 26 ? 12 : 10; }
  budget() { const n = this.many; return n <= 8 ? 9000 : n <= 16 ? 5500 : 3600; }
  state(o) {
    if (!this.open) return; const free = (s) => s && s.readyState === 'open' && s.bufferedAmount < 90000, go = (s, t) => { try { s.send(t); } catch { /* it is closing */ } }, me = JSON.stringify(o), n = ++this.sn; if (!this.host) { if (free(this.s)) go(this.s, `${n}|${me}`); return; }
    this.k++; for (const q of this.conns.values()) { if (!free(q.s)) continue; let L = `p1|${n}|${me}`; for (const a of this.conns.values()) { if (a === q || !a.raw || q.got.get(a.id) === a.sn) continue; const e = this.every(a.id, q.id); if (e > 1 && (this.k + a.k) % e) continue; q.got.set(a.id, a.sn); const s = `${a.id}|${a.sn}|${a.raw}`; if (L.length + s.length > 14000) { go(q.s, L); L = s; } else L += '\n' + s; } go(q.s, L); }
  }
  pulse() { const t = now(); if (this.host) { for (const q of [...this.conns.values()]) if (t - q.heard > 15) this.drop(q); else q.p.say('!ping'); return; } this.p.say('!ping'); if (t - this.heard > 15) this.end('The server stopped answering'); }
  close() { if (this.done) return; this.done = true; this.open = false; clearInterval(this.beat); clearInterval(this.pump); if (this.host && this.conns) for (const q of this.conns.values()) q.p.flush(); for (const u of this.undo || []) u(); if (this.wire) this.wire.end(); for (const p of [this.peer, ...(this.old || [])]) if (p) try { p.destroy(); } catch { /* already gone */ } if (this.conns) this.conns.clear(); }
  /** Keep asking every well-known name who is there. tell(list, note, looking) is called whenever something changed. */
  static watch(tell) {
    const W = { list: new Map(), at: new Map(), half: new Map(), off: false, on: false, timer: 0, peer: null, word: 0, sent: 0 }, name = (id) => { const c = id.startsWith(PRE) ? id.slice(PRE.length) : ''; return /^S\d\d$/.test(c) ? c : null; }, rest = (ms) => new Promise((k) => setTimeout(k, ms)), drop = (c) => { W.list.delete(c); W.at.delete(c); W.half.delete(c); };
    const hear = (id, d) => {
      const c = name(id), old = W.list.get(c); if (W.off || !c) return; if (d.q === 'card' && d.k && typeof d.k === 'object') { const k = d.k; k.code = c; delete k.pic; if (old && old.pic && old.pid === k.pid) k.pic = old.pic; W.list.set(c, k); W.at.set(c, now()); tell(W.list, null, W.on); } else if (d.q === 'pic' && old && !old.pic && d.pid === old.pid && typeof d.s === 'string' && d.s.length <= PICE && d.n > 0 && d.n < 12 && d.i >= 0 && d.i < d.n) { let h = W.half.get(c); if (!h || h.pid !== d.pid || h.n !== d.n) W.half.set(c, h = { pid: d.pid, n: d.n, s: [] }); h.s[d.i] = d.s; for (let i = 0; i < h.n; i++) if (h.s[i] === undefined) return; W.half.delete(c); old.pic = h.s.join(''); tell(W.list, null, W.on); }
    }, gone = (id) => { const c = name(id); if (c && !W.off && W.list.has(c) && now() - W.at.get(c) > 1.5) { drop(c); tell(W.list, null, W.on); } };
    const call = async () => { const Peer = await peerjs(); return new Promise((ok, no) => { const p = new Peer(broker()), late = setTimeout(() => { p.destroy(); no(new Error(WHY.network)); }, 12000); p.socket.on('message', () => { W.word = now(); }); notes(p, hear, gone); p.on('open', () => { clearTimeout(late); ok(p); }); p.on('error', (e) => { if (e.type === 'peer-unavailable') return; clearTimeout(late); if (!p.open) p.destroy(); no(new Error(WHY[e.type] || WHY.network)); }); }); };
    const round = async () => {
      clearTimeout(W.timer); if (W.off || W.on) return; W.on = true; tell(W.list, null, true); let bad = null;
      // nothing at all came back since the last round, not even that nobody is there: the line is dead
      const P = W.peer; if (P && (P.destroyed || P.disconnected || (W.sent && W.word < W.sent && now() - W.sent > 5.5))) { P.destroy(); W.peer = null; } try { W.peer ||= await call(); } catch (e) { bad = e.message; }
      if (W.off) { if (W.peer) W.peer.destroy(); return; } if (bad) { W.on = false; tell(W.list, bad, false); W.timer = setTimeout(round, 9000); return; }
      const most = () => Math.min(SLOTS, 14 + Math.max(0, ...[...W.list.keys()].map((k) => +k.slice(1)))); let i = 1; W.sent = now(); for (let k = 0; k < 2 && !W.off; k++) { while (i <= most() && !W.off) { for (let n = 0; n < 4 && i <= most(); n++, i++) { const c = slot(i), old = W.list.get(c); note(W.peer, PRE + c, { q: 'who', have: old && old.pic ? old.pid : 0 }); } await rest(90); } await rest(k ? 700 : 2200); }
      W.on = false; if (W.off) { W.peer.destroy(); return; } for (const c of [...W.list.keys()]) if (now() - W.at.get(c) > 17) drop(c); PeerLink.busy = new Set(W.list.keys()); tell(W.list, null, false); W.timer = setTimeout(round, 6000);
    }, look = () => { if (!document.hidden) round(); };
    document.addEventListener('visibilitychange', look); round(); return { again: round, stop() { W.off = true; clearTimeout(W.timer); document.removeEventListener('visibilitychange', look); if (W.peer) W.peer.destroy(); } };
  }
}

/* ------------------------------------------------ the Claude viewer's room ------------------------------------------------ */
let lobbyP = null; const lobby = () => lobbyP ||= (window.claude && window.claude.use ? window.claude.use('room').catch(() => null) : Promise.resolve(null));
const MAXP = 3900;

/**
 * In a room only one small object per player travels ("presence"): the newest one always arrives, the ones in between may not.
 * So the messages that must arrive ride along in it, numbered, until every other player has confirmed them.
 */
/** Calls into the room may answer with a promise or not at all; either way a refusal must not stop the game. */
const soft = (f) => { try { return Promise.resolve(f()); } catch (e) { return Promise.reject(e); } };
export class RoomLink extends Link {
  static kind = 'room';
  static async available() { return !!(await lobby()); }
  async start() {
    const L = this.lobby = await lobby(); if (!L) throw new Error('This page cannot connect to other players here'); this.out = []; this.seq = 0; this.ack = {}; this.last = {}; this.buf = {}; this.seen = new Map(); this.st = null; this.dirty = false; this.queued = 0;
    const R = this.room = await soft(() => L.join('pb-' + this.code.toLowerCase())).catch((e) => { throw new Error(e && e.code === 'not_permitted' ? 'You are not allowed to join players here' : 'The room could not be opened'); });
    this.stop = [R.onPeers((c) => this.look(c), (e) => this.end(e && e.code === 'not_granted' ? 'You cannot connect to other players here' : 'The room was closed')), R.onConnection((on) => { this.up = on; if (!on) { clearTimeout(this.lost); this.lost = setTimeout(() => { if (!this.up) this.end('The connection was lost'); }, 15000); } }, () => {})];
    this.timer = setInterval(() => this.flush(), 80); this.myKey = null;
    await new Promise((ok, no) => {
      const t0 = now(), t = setInterval(() => { if (this.done) { clearInterval(t); no(new Error('The room was closed')); return; } const me = R.peers().find((p) => p.sameTab); if (me && !this.id) { this.id = me.peer; this.dirty = true; } const h = this.id && (this.host ? this.id : (R.peers().find((p) => !p.sameTab && p.presence && p.presence.v === 1 && p.presence.h === 1) || {}).peer);
        if (h) { clearInterval(t); this.hostId = h; ok(); } else if (now() - t0 > 14) { clearInterval(t); this.close(); no(new Error(this.host ? 'The room did not open' : 'No server with that code is open')); } }, 150);
    });
    this.open = true; for (const id of this.seen.keys()) this.onJoin(id); this.look({ peers: R.peers(), left: [], updated: [], joined: [] });
    if (this.host) { this.tell(); this.sign = setInterval(() => this.tell(), 500); }
  }
  /** The lobby shows which servers are open. While somebody looks, the picture goes out as well, one part after the other. */
  tell() {
    if (this.done) return; const t = now(), k = this.card ? this.card() : {}, eyes = this.pic && this.lobby.peers().some((p) => !p.sameTab && p.presence && p.presence.look); if (!eyes && t - (this.told || -9) < 3) return; this.told = t; k.v = 2; if (this.pic) { k.pid = this.pid ||= tiny(this.pic); if (eyes) { const n = Math.ceil(this.pic.length / 3000), i = this.part = ((this.part ?? -1) + 1) % n; k.part = [i, n, this.pic.slice(i * 3000, (i + 1) * 3000)]; } }
    soft(() => this.lobby.presence({ srv: k })).catch(() => {});
  }
  look(c) {
    if (this.done) return; for (const p of c.left) if (this.seen.has(p.peer)) this.gone(p.peer);
    for (const p of c.peers) {
      if (p.sameTab || p.kind !== 'viewer') continue; const P = p.presence; if (!P || P.v !== 1) continue; const id = p.peer; let s = this.seen.get(id);
      if (!s) { if (this.host && this.seen.size + 1 >= this.max) continue; this.seen.set(id, s = { at: now(), P: null }); const r = Array.isArray(P.r) ? P.r : [], z = r.length ? r[r.length - 1] : null; this.last[id] = z && Array.isArray(r[0]) && r[0][0] > 0 && typeof z[0] === 'number' ? z[0] : -1; /* what was said before you came is not for you */ this.buf[id] = null; this.dirty = true; if (this.open) this.onJoin(id); }
      if (P === s.P) continue; s.at = now(); if (this.id && P.k && typeof P.k === 'object') { const a = P.k[this.myKey ||= tiny(this.id)]; if (typeof a === 'number') s.ack = a; }
      if (!this.open) continue; s.P = P; this.read(id, P.r); if (P.s && typeof P.s === 'object' && P.s !== s.S) { s.S = P.s; this.onState(id, P.s); }
    }
    this.prune();
  }
  read(id, r) {
    if (!Array.isArray(r)) return; for (const e of r) {
      if (!Array.isArray(e)) continue; const [q, to, kind, body] = e; if (typeof q !== 'number' || (this.last[id] >= 0 && q <= this.last[id])) continue; if (this.last[id] >= 0 && q !== this.last[id] + 1) this.buf[id] = null; this.last[id] = q; this.dirty = true; if (to && to !== this.id) continue;
      if (kind === 0) { if (Array.isArray(body)) this.hear(id, body); } else { this.buf[id] = kind === 1 ? String(body) : this.buf[id] === null ? null : this.buf[id] + String(body); if (kind === 3 && this.buf[id] !== null) { let v = null; try { v = JSON.parse(this.buf[id]); } catch { /* a part is missing */ } this.buf[id] = null; if (Array.isArray(v)) this.hear(id, v); } if (this.buf[id] && this.buf[id].length > 4e5) this.buf[id] = null; }
      if (this.done) return;
    }
  }
  hear(id, v) { if (v[0] === '!v') this.onVoice(id, v[1]); else if (typeof v[0] === 'string') this.onMsg(id, v[0], v[1]); }
  /** The room carries little: voice only goes along while nothing else is waiting. */
  voice(d) { if (this.open && this.queued < 1500) this.send('!v', d); }
  gone(id) { this.seen.delete(id); delete this.last[id]; delete this.buf[id]; this.dirty = true; this.onLeave(id); if (id === this.hostId) this.end('The host left, so the server is closed'); }
  /** Forget what everybody has confirmed, and stop waiting for somebody who is not answering. */
  prune() { let a = Infinity; const t = now(); for (const s of this.seen.values()) { if (t - s.at > 8) continue; a = Math.min(a, s.ack ?? -1); } if (this.seen.size === 0) a = Infinity; while (this.out.length && this.out[0][0] <= a) { this.queued -= this.out.shift().n; this.dirty = true; } }
  send(t, d, to = null) {
    if (this.done) return; const v = [t, d], s = JSON.stringify(v), put = (k, b, n) => { const e = [this.seq++, to || 0, k, b]; e.n = n; this.out.push(e); this.queued += n; }; const n = bytes(s) + 14; this.dirty = true;
    if (n < 1100) { put(0, v, n); return; } const step = 700, m = Math.ceil(s.length / step); for (let i = 0; i < m; i++) { const b = s.slice(i * step, (i + 1) * step); put(i === 0 ? 1 : i === m - 1 ? 3 : 2, b, bytes(JSON.stringify(b)) + 14); }
  }
  get rate() { const n = this.seen.size + 1; return n <= 8 ? 11 : n <= 16 ? 8 : n <= 26 ? 6 : 5; }
  budget() { const n = 13 * this.seen.size; return (this.queued > 300 ? 1500 : 2900) - n; }
  state(o) { this.st = o; this.dirty = true; }
  flush() {
    if (!this.id || this.done) return; const t = now(); this.prune(); if (!this.dirty && t - (this.sent || 0) < 2) return; this.dirty = false; this.sent = t;
    const k = {}; for (const id of this.seen.keys()) k[tiny(id)] = this.last[id]; const o = { v: 1, h: this.host ? 1 : 0, k, s: this.st || 0, b: Math.floor(t / 2) }; let room = MAXP - bytes(JSON.stringify(o)) - 10; const r = []; for (const e of this.out) { if (room - e.n < 0 || r.length > 40) break; room -= e.n; r.push(e); } o.r = r;
    soft(() => this.room.presence(o)).catch(() => { this.st = null; this.dirty = true; });
  }
  close() { if (this.done) return; this.done = true; this.open = false; clearInterval(this.timer); clearInterval(this.sign); clearTimeout(this.lost); for (const f of this.stop || []) f(); if (this.lobby && this.host) soft(() => this.lobby.presence({ srv: null })).catch(() => {}); if (this.room) soft(() => this.room.leave()).catch(() => {}); if (this.seen) this.seen.clear(); }
  /** Who is there right now, and from then on every change. */
  static watch(tell) {
    const W = { list: new Map(), pics: new Map(), off: false, stop: null, L: null }, read = () => {
      if (W.off) return; W.list.clear(); for (const p of W.L.peers()) { const k = !p.sameTab && p.presence && p.presence.srv; if (!k || typeof k !== 'object' || k.v !== 2 || typeof k.code !== 'string') continue; const pid = typeof k.pid === 'string' ? k.pid : null, P = k.part; let q = W.pics.get(k.code); if (!q || q.pid !== pid) W.pics.set(k.code, q = { pid, s: [], n: 0 }); if (Array.isArray(P) && P[1] > 0 && P[1] < 40 && P[0] >= 0 && P[0] < P[1] && typeof P[2] === 'string') { q.n = P[1]; q.s[P[0]] = P[2].slice(0, 3000); if (!q.pic && Array.from({ length: q.n }, (_, i) => q.s[i]).every(Boolean)) q.pic = q.s.join(''); } W.list.set(k.code, { ...k, part: undefined, pic: q.pic }); } tell(W.list, null, false);
    };
    (async () => { tell(W.list, null, true); W.L = await lobby(); if (W.off) return; if (!W.L) { tell(W.list, 'This page cannot connect to other players here', false); return; } soft(() => W.L.presence({ look: 1 })).catch(() => {}); W.stop = W.L.onPeers(read, () => {}); setTimeout(read, 900); })();
    return { again: () => { if (W.L) read(); }, stop() { W.off = true; if (W.stop) W.stop(); if (W.L) soft(() => W.L.presence({ look: null })).catch(() => {}); } };
  }
}
export async function best() { if (await RoomLink.available()) return RoomLink; return (await PeerLink.available()) ? PeerLink : null; }

/** Why nobody can be reached from here: 'invite' inside Claude without an invitation, 'browser' where the browser cannot do it. */
export const whyNot = () => (window.claude && window.claude.use ? 'invite' : 'browser');
