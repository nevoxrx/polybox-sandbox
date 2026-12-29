/** The server browser of the main menu: every server is public, the fullest one with room left is recommended, and anybody can open their own. */
import { best, whyNot, tiny, MAX } from './link.js';
import { MAPS } from './menu.js';

const $ = (id) => document.getElementById(id), mk = (tag, cls = '', text = null) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== null) e.textContent = text; return e; };
const clean = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').trim().slice(0, n) : '');
const WHY = [[/peer-unavailable|No server/i, 'That server has just closed'], [/not_permitted|limit|upstream/i, 'Claude did not let this page connect. Try again in a moment'], [/network|server-error|socket|broker/i, 'The connection service cannot be reached from here'], [/browser-incompatible/i, 'This browser does not allow direct connections']];
const why = (e) => { const s = String((e && (e.message || e.code || e.type)) || e || 'It did not work'); if (/no direct connection/.test(s)) return s; for (const [r, t] of WHY) if (r.test(s)) return t; return s.slice(0, 160); };
const PIC = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/, PICMAX = 60000, KEEP = 'polybox.serverpic';
const age = (s) => (s < 60 ? 'just opened' : s < 3600 ? `${Math.floor(s / 60)} min` : s < 86400 ? `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min` : `${Math.floor(s / 86400)} d`);
const MODE = { rp: 'RP', sandbox: 'Sandbox' };
const int = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(+v) ? Math.floor(+v) : a));

/** A picture from the gallery, cut to the shape of a card and made small enough to send to everybody. */
export async function shrink(file) {
  const b = await createImageBitmap(file), W = 512, H = 288, c = document.createElement('canvas'), x = c.getContext('2d'), k = Math.max(W / b.width, H / b.height); c.width = W; c.height = H; x.imageSmoothingQuality = 'high'; x.drawImage(b, (W - b.width * k) / 2, (H - b.height * k) / 2, b.width * k, b.height * k); b.close && b.close();
  for (const q of [0.78, 0.64, 0.5, 0.36, 0.22]) for (const t of ['image/webp', 'image/jpeg']) { const s = c.toDataURL(t, q); if (s.startsWith(`data:${t}`) && s.length < PICMAX * 0.75) return s; } throw new Error('That picture could not be used');
}

export class Lobby {
  constructor(game, menu) {
    this.g = game; this.menu = menu; this.K = undefined; this.busy = false; this.cat = 'all'; this.list = new Map(); this.cards = new Map(); this.mode = 'sandbox'; this.pic = null; try { const s = localStorage.getItem(KEEP); if (s && PIC.test(s) && s.length < PICMAX) this.pic = s; } catch { /* no storage here */ }
    const S = $('mp-map'); for (const m of MAPS) if (m.id !== 'studio') { const o = mk('option', '', m.name); o.value = m.id; S.append(o); } $('mp-nick').value = game.net.nick; const on = (id, f) => $(id).addEventListener('click', () => { menu.h.click(); f(); });
    $('mp-nick').addEventListener('change', () => { game.net.setNick($('mp-nick').value); $('mp-nick').value = game.net.nick; }); on('mp-again', () => (this.K ? this.W && this.W.again() : this.enter())); on('mp-retry', () => this.enter()); on('mp-new', () => this.sheet(true)); on('mp-cancel', () => this.sheet(false)); on('mp-open', () => this.open()); on('mp-solo', () => this.solo()); on('mp-solo2', () => this.solo()); on('mp-back', () => this.go(false)); on('mp-leave', () => { game.net.leave(game.net.host ? 'You closed the server' : 'You left the server'); this.enter(); }); on('mp-pick', () => $('mp-file').click()); on('mp-nopic', () => { this.pic = null; this.store(); this.preview(); });
    for (const b of document.querySelectorAll('[data-cat-mp]')) b.addEventListener('click', () => { menu.h.click(); this.cat = b.dataset.catMp; this.draw(); }); for (const b of document.querySelectorAll('[data-mode-mp]')) b.addEventListener('click', () => { menu.h.click(); this.mode = b.dataset.modeMp; this.form(); });
    S.addEventListener('change', () => this.preview()); $('mp-max').addEventListener('input', () => this.form()); $('mp-file').addEventListener('change', async () => { const f = $('mp-file').files[0]; $('mp-file').value = ''; if (!f) return; try { this.pic = await shrink(f); this.store(); this.preview(); } catch { this.say('That picture could not be opened. Try another one', true); } });
    for (const el of document.querySelectorAll('[data-panel="multi"] input')) for (const t of ['keydown', 'keyup', 'keypress']) el.addEventListener(t, (e) => { if (e.code !== 'Escape') e.stopPropagation(); });
    const show = menu.show.bind(menu); menu.show = (p) => { const was = menu.panel; if (p === null && was === 'multi' && !$('mp-make').hidden && !this.busy) { this.sheet(false); return; } show(p); if (p === 'multi') this.enter(); else this.quit(); }; const close = menu.close && menu.close.bind(menu); if (close) menu.close = (...a) => { this.quit(); return close(...a); }; this.form();
  }
  store() { try { if (this.pic) localStorage.setItem(KEEP, this.pic); else localStorage.removeItem(KEEP); } catch { /* it is only remembered for now */ } }
  say(t, bad = false) { for (const e of [$('mp-say'), $('mp-say2')]) { e.textContent = t || ''; e.hidden = !t; e.classList.toggle('bad', bad); } }

  /* ------------------------------------------------ looking around ------------------------------------------------ */
  sync() { const N = this.g.net, no = !this.K && !N.on; $('mp-now').hidden = !N.on; $('mp-new').hidden = N.on || no; if (N.on) { $('mp-now-t').textContent = N.title || 'Server'; $('mp-leave').textContent = N.host ? 'Close the server' : 'Leave the server'; } }
  async enter() {
    this.sheet(false); this.say(''); this.sync(); $('mp-stop').hidden = true; if (this.K === undefined && !this.asking) { this.asking = true; this.look = true; this.draw(); try { this.K = await best(); } catch { this.K = null; } this.asking = false; } if (this.asking) return; const ok = !!this.K; this.sync(); $('mp-stop').hidden = ok || this.g.net.on; $('mp-found').hidden = !ok; if (!ok) { const inv = whyNot() === 'invite'; $('mp-stop-a').hidden = !inv; $('mp-stop-b').hidden = inv; this.K = undefined; return; }
    if (this.menu.panel !== 'multi') return; if (!this.W) this.W = this.K.watch((L, note, look) => this.heard(L, note, look)); else this.W.again();
  }
  quit() { if (this.W) { this.W.stop(); this.W = null; } clearInterval(this.clock); this.clock = 0; }
  /** Every word of a card was written by somebody else: only plain text of a sensible length and real pictures get through. */
  heard(L, note, look) {
    const N = this.g.net, t = performance.now(), was = this.list; this.list = new Map(); for (const s of L.values()) { if (!s || typeof s !== 'object' || typeof s.code !== 'string' || !/^[A-Z0-9]{3,8}$/.test(s.code) || (N.on && N.code === s.code && N.host)) continue; const m = MAPS.find((x) => x.id === s.map), max = int(s.max, 2, MAX), old = was.get(s.code), up = int(s.up, 0, 9e6); this.list.set(s.code, { code: s.code, name: clean(s.name, 28) || 'Server', by: clean(s.by, 16) || 'Player', map: m ? m.name : 'Unknown map', img: m ? `./menu/${m.img}` : './menu/map_grid.jpg', n: int(s.n, 1, max), max, mode: s.mode === 'rp' ? 'rp' : 'sandbox', t0: old && Math.abs(old.t0 - (t - up * 1000)) < 9000 ? old.t0 : t - up * 1000, pic: typeof s.pic === 'string' && s.pic.length < PICMAX && PIC.test(s.pic) ? s.pic : null }); if (this.list.size >= 80) break; }
    this.note = note; this.look = look; this.draw(); if (!this.clock) this.clock = setInterval(() => this.draw(), 20000);
  }
  /** The one with the most players that still has room; of two alike, the one that has been open longer. */
  top() { let b = null; for (const s of this.list.values()) if (s.n < s.max && (!b || s.n > b.n || (s.n === b.n && s.t0 < b.t0))) b = s; return b; }
  draw() {
    const T = this.top(), L = [...this.list.values()].filter((s) => this.cat === 'all' || s.mode === this.cat).sort((a, b) => (a.n >= a.max) - (b.n >= b.max) || b.n - a.n || a.t0 - b.t0); for (const b of document.querySelectorAll('[data-cat-mp]')) b.setAttribute('aria-pressed', String(b.dataset.catMp === this.cat));
    this.best(T); const G = $('mp-grid'), keep = new Set(); for (const s of L) { keep.add(s.code); let e = this.cards.get(s.code); if (!e) this.cards.set(s.code, e = this.card(s.code)); this.fill(e, s); G.append(e); } for (const [k, e] of this.cards) if (!keep.has(k)) { e.remove(); this.cards.delete(k); }
    const E = $('mp-empty'); E.hidden = !!L.length; E.textContent = this.note ? this.note : this.look && !this.list.size ? 'Looking for servers...' : this.cat === 'all' ? 'No servers are open right now. Create one and it shows up here for everybody.' : `No ${MODE[this.cat]} servers are open right now.`; $('mp-count').textContent = this.list.size ? `${this.list.size} ${this.list.size === 1 ? 'server' : 'servers'}, ${[...this.list.values()].reduce((a, s) => a + s.n, 0)} playing` : ''; $('mp-again').textContent = this.look ? 'Looking...' : 'Refresh';
  }
  image(e, s) { const u = s.pic || s.img, k = s.pic ? tiny(s.pic) : s.img; if (e.k !== k) { e.k = k; e.src = u; } }
  card(code) { const e = mk('button', 'sv-card'), f = mk('span', 'sv-pic'), i = mk('img'); e.type = 'button'; i.alt = ''; i.decoding = 'async'; const full = mk('em', '', 'Full'); f.append(i, full); const n = mk('b'), by = mk('span', 'by'), r = mk('span', 'row'), a = mk('span', 'n'), t = mk('span'), m = mk('span', 'm'); r.append(a, t, m); e.append(f, n, by, r); Object.assign(e, { i, full, nm: n, by, a, t, m }); e.addEventListener('click', () => this.join(code)); return e; }
  fill(e, s) { const full = s.n >= s.max, put = (x, v) => { if (x.textContent !== v) x.textContent = v; }; this.image(e.i, s); put(e.nm, s.name); put(e.by, `Hosted by ${s.by}`); put(e.a, `${s.n}/${s.max} players`); put(e.t, `Up ${age((performance.now() - s.t0) / 1000)}`.replace('Up just', 'Just')); put(e.m, MODE[s.mode]); e.full.hidden = !full; e.disabled = full || this.busy; e.classList.toggle('full', full); e.setAttribute('aria-label', `${s.name}, hosted by ${s.by}, ${s.n} of ${s.max} players, ${s.map}, ${MODE[s.mode]}${full ? ', full' : ''}`); }
  best(s) {
    const B = $('mp-top'); B.hidden = !s; if (!s) { this.topIs = null; return; } if (this.topIs !== s.code) { this.topIs = s.code; B.classList.remove('in'); void B.offsetWidth; B.classList.add('in'); } this.image($('mp-top-i'), s); $('mp-top-n').textContent = s.name; $('mp-top-by').textContent = `Hosted by ${s.by}`; $('mp-top-s').textContent = `${s.map}, ${MODE[s.mode]}, up ${age((performance.now() - s.t0) / 1000)}`.replace('up just', 'just'); $('mp-top-c').textContent = `${s.n} of ${s.max} players`; const P = $('mp-top-p'); while (P.children.length < s.max) P.append(mk('i')); while (P.children.length > s.max) P.lastChild.remove(); [...P.children].forEach((e, i) => e.classList.toggle('on', i < s.n)); B.onclick = () => this.join(s.code); B.disabled = this.busy; B.setAttribute('aria-label', `Recommended server: ${s.name}, hosted by ${s.by}, ${s.n} of ${s.max} players. Join`);
  }

  /* ------------------------------------------------ a server of your own ------------------------------------------------ */
  sheet(on) { $('mp-make').hidden = !on; $('mp-list').inert = on; if (!on) return; this.say(''); const m = $('mp-map'); if (!this.picked) { this.picked = true; m.value = this.menu.sel || 'grid'; } if (!$('mp-title').value) $('mp-title').placeholder = `${this.g.net.myName}'s server`; this.form(); this.preview(); }
  form() { for (const b of document.querySelectorAll('[data-mode-mp]')) b.setAttribute('aria-pressed', String(b.dataset.modeMp === this.mode)); $('mp-max-v').textContent = $('mp-max').value; $('mp-mode-t').textContent = this.mode === 'rp' ? 'Roles for everybody, and a boss fight against a player who wears The Green Officer.' : 'Build, drive, fly and break things together.'; }
  preview() { const m = MAPS.find((x) => x.id === $('mp-map').value); $('mp-prev').src = this.pic || `./menu/${m ? m.img : 'map_grid.jpg'}`; $('mp-nopic').hidden = !this.pic; $('mp-pick').textContent = this.pic ? 'Choose another picture' : 'Choose a picture'; }

  /* ------------------------------------------------ going in ------------------------------------------------ */
  async run(text, f) { if (this.busy) return; this.busy = true; this.say(text); const P = document.querySelector('[data-panel="multi"]'); P.classList.add('busy'); P.inert = true; try { await f(); this.say(''); } catch (e) { console.warn('multiplayer', e && e.message); this.say(why(e), true); } finally { this.busy = false; P.classList.remove('busy'); P.inert = false; this.sync(); this.draw(); } }
  go(neu = true) { this.quit(); this.menu.played = true; this.g.setMode('play'); if (!neu) return; const N = this.g.net; if (N.host) { this.g.friends.print('Server', `${N.title} is open. Everybody can see it in the server list`, '#8ff0a0'); this.g.ui.toast('Your server is open. Keep the game open while others play', 5000); } else this.g.ui.toast(`Joined ${N.title}`); if (N.mode === 'rp') this.g.rp.solo(); }
  open() { this.run('Opening your server...', async () => { this.g.net.setNick($('mp-nick').value); await this.g.net.open({ title: $('mp-title').value, map: $('mp-map').value, mode: this.mode, pvp: $('mp-pvp').checked, max: +$('mp-max').value, pic: this.pic }); this.go(); }); }
  join(code) { this.menu.h.click(); const s = this.list.get(code); if (!s) return; this.run(`Joining ${s.name}...`, async () => { this.g.net.setNick($('mp-nick').value); await this.g.net.join(code); this.go(); }); }
  solo() { this.run('Getting ready...', async () => { if (this.g.net.on) this.g.net.leave(); const id = this.menu.sel || 'neon'; if (this.g.map.id !== id || this.menu.played) { if (!(await this.g.loadMap(id))) throw new Error('That map could not be loaded'); } this.go(false); this.g.rp.solo(); }); }
  /** The connection opened or closed. */
  net(what) { this.sync(); if (what === 'close' && this.menu.on && this.menu.panel === 'multi') this.enter(); }
}
