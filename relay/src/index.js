/**
 * PolyBox relay: passes the messages of a game on between players whose networks let no direct connection through.
 * Every game has its own room. The host sits in the middle, everybody else talks to the host only. Nothing is stored.
 *
 * Room names are long random words that the host tells the players it lets in, so nobody can guess their way into one.
 * What is said:
 *   guest -> relay    anything                       relay -> host   "3,anything" (from guest 3)
 *   host  -> relay    "3,8;anything5,4;more" (to 3 and to 5, with the length)   relay -> guest   "anything"; "!" when the host is gone
 *   host  -> relay    "x3" (guest 3 has to go)       relay -> host   "+3" came, "-3" left
 */
import { DurableObject } from 'cloudflare:workers';

const NAME = /^\/r\/([a-z0-9]{20,40})$/, GUESTS = 40, BIG = 400000;
/** Only the pages named in ORIGINS may use this relay. */
const welcome = (origin, list) => String(list || '').split(/[\s,]+/).filter(Boolean).some((o) => o === '*' || o === origin);

export default {
  async fetch(req, env) {
    const url = new URL(req.url); if (url.pathname === '/') return new Response('The PolyBox relay is running.\n', { headers: { 'access-control-allow-origin': '*' } });
    const m = NAME.exec(url.pathname); if (!m) return new Response('Not found\n', { status: 404 });
    if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return new Response('This address is for the game\n', { status: 426 });
    if (!welcome(req.headers.get('origin'), env.ORIGINS)) return new Response('This page may not use the relay. Add its address to ORIGINS\n', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.last = 0; this.pace = new WeakMap(); }
  host() { return this.ctx.getWebSockets('host').find((w) => w.readyState === 1); }
  guest(n) { return this.ctx.getWebSockets('g' + n).find((w) => w.readyState === 1); }
  async fetch(req) {
    const [mine, theirs] = Object.values(new WebSocketPair()), as = new URL(req.url).searchParams.get('as'), refuse = (code, why) => { theirs.accept(); theirs.close(code, why); return new Response(null, { status: 101, webSocket: mine }); };
    if (as === 'host') { if (this.host()) return refuse(4005, 'taken'); this.ctx.acceptWebSocket(theirs, ['host']); theirs.serializeAttachment(0); return new Response(null, { status: 101, webSocket: mine }); }
    const H = this.host(); if (!H) return refuse(4004, 'nobody here'); const G = this.ctx.getWebSockets('guest').filter((w) => w.readyState === 1); if (G.length >= GUESTS) return refuse(4003, 'full');
    const n = this.last = Math.max(this.last, ...G.map((w) => w.deserializeAttachment())) + 1; this.ctx.acceptWebSocket(theirs, ['guest', 'g' + n]); theirs.serializeAttachment(n); this.say(H, '+' + n); return new Response(null, { status: 101, webSocket: mine });
  }
  say(w, s) { try { w.send(s); } catch { /* it is closing */ } }
  /** Nobody gets to flood the others: so many messages and so many letters a second, with some room for a full start. */
  calm(w, len, host) { const t = Date.now(), p = this.pace.get(w) || { t, n: 0, b: 0 }; const s = (t - p.t) / 1000; p.t = t; p.n = Math.max(0, p.n - s * 60) + 1; p.b = Math.max(0, p.b - s * (host ? 3e6 : 4e5)) + len; this.pace.set(w, p); return p.n < 400 && p.b < (host ? 3e7 : 6e6); }
  webSocketMessage(w, s) {
    const n = w.deserializeAttachment(), host = n === 0; if (n < 0) return; if (typeof s !== 'string' || s.length > BIG) { w.close(1009, 'too big'); this.gone(w); return; } if (!this.calm(w, s.length, host)) { w.close(1008, 'too much'); this.gone(w); return; }
    if (!host) { const H = this.host(); if (H) this.say(H, n + ',' + s); return; }
    if (s[0] === 'x') { const g = this.guest(+s.slice(1)); if (g) g.close(4002, 'the host closed it'); return; }
    let i = 0; while (i < s.length) { const a = s.indexOf(',', i), b = s.indexOf(';', a); if (a < 0 || b < 0 || a - i > 9 || b - a > 9) return; const to = +s.slice(i, a), len = +s.slice(a + 1, b); if (!(len >= 0)) return; const g = this.guest(to); if (g) this.say(g, s.slice(b + 1, b + 1 + len)); i = b + 1 + len; }
  }
  gone(w) { const n = w.deserializeAttachment(); if (n < 0) return; w.serializeAttachment(-1); if (n === 0) { for (const g of this.ctx.getWebSockets('guest')) { this.say(g, '!'); try { g.close(4001, 'the host left'); } catch { /* already closed */ } } return; } const H = this.host(); if (H) this.say(H, '-' + n); }
  webSocketClose(w, code) { try { w.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch { /* already closed */ } this.gone(w); }
  webSocketError(w) { this.gone(w); }
}
