/**
 * RP mode: a role for everybody, a panel to run a scene from, and the boss fight. The boss is a player who wears
 * The Green Officer; the host's machine keeps count, and everybody who took part in beating them gets the outfit.
 */
import * as THREE from 'three';
import { isUnlocked, unlockCharacter } from './characters.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rand = (a, b) => a + Math.random() * (b - a), pick = (L) => L[Math.floor(Math.random() * L.length)], clamp = (v, a, b) => Math.max(a, Math.min(b, v)), _a = V(), _b = V();
const mk = (tag, cls = '', text = null) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== null) e.textContent = text; return e; };
const fin = (v, a, b, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);
export const BOSS = 'greenofficer', BOSS_NAME = 'The Green Officer';

/** [title, outfit, what is put in their hands] */
export const ROLES = [['Citizen', 'casual', null], ['Police officer', 'police', 'p226'], ['Detective', 'detective', 'snub'], ['Paramedic', 'paramedic', null], ['Firefighter', 'firefighter', 'axe'], ['Doctor', 'doctor', null], ['Pilot', 'pilot', null], ['Air traffic controller', 'officeworker', null], ['Crash investigator', 'crashinvestigator', null], ['Mechanic', 'mechanic', 'pipeclub'], ['Forklift driver', 'wh_driver', null], ['Courier', 'courier', null], ['Security guard', 'security', 'hipower'], ['Soldier', 'soldier', 'carbine'], ['Chef', 'chef', null], ['Farmer', 'farmer', 'pump'], ['Gang member', 'gangster', 'm1911'], ['Prisoner', 'prisoner', null], ['Scientist', 'scientist', null], ['Hacker', 'hacker', null]];

/** A ring on the ground that says: get out of here. */
class Marks {
  constructor(g) { this.g = g; this.list = []; this.ring = new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2); this.disc = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2); }
  add(x, y, z, r, t) { if (this.list.length > 14) return; const m = (o) => new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60, fog: false, toneMapped: false }), G = new THREE.Group(), a = new THREE.Mesh(this.ring, m(0.95)), b = new THREE.Mesh(this.disc, m(0.22)), c = new THREE.Mesh(this.ring, m(0.8)); a.scale.setScalar(r); b.scale.setScalar(r); G.add(a, b, c); G.position.set(x, y + 0.05, z); G.traverse((o) => { o.renderOrder = 4; }); this.g.scene.add(G); this.list.push({ G, c, r, t, T: t, beep: 0 }); }
  update(dt) { const A = this.g.audio; for (const m of this.list.slice()) { m.t -= dt; const k = clamp(m.t / m.T, 0, 1); m.c.scale.setScalar(Math.max(0.01, m.r * k)); if ((m.beep -= dt) <= 0 && m.t > 0) { m.beep = 0.1 + 0.32 * k; if (A.ready) A.tone(m.G.position, 'square', 900, 900, 0.22, 0.05); } if (m.t <= -0.05) { m.G.removeFromParent(); for (const o of m.G.children) o.material.dispose(); this.list.splice(this.list.indexOf(m), 1); } } }
  clear() { for (const m of this.list) { m.G.removeFromParent(); for (const o of m.G.children) o.material.dispose(); } this.list = []; }
}

/** The fight, on the machine that runs the server. The boss is always a player: whoever wears The Green Officer. */
class Fight {
  constructor(rp, by) { this.rp = rp; this.g = rp.g; this.by = by; this.t = 0; this.phase = 1; this.part = new Set(); this.marks = []; this.home = V(); this.over = false; this.crew = Math.max(1, this.g.net.players.size); this.max = 2700 + 1300 * (this.crew - 1); this.hp = this.max; this.lives = 2 + 2 * this.crew; this.dead = new Set(); this.next = 0; }
  /** Everybody who is fighting the boss: [player or null for the one at this machine, stand-in]. */
  heroes() { const g = this.g, L = []; if (this.by !== g.net.me) L.push([null, g.player]); for (const p of g.net.players.values()) if (p.npc && p.id !== this.by) L.push([p, p.stand]); return L; }
  start() { const g = this.g, p = this.by === g.net.me ? g.player.position : g.net.players.get(this.by)?.tr.cur; if (!p) return false; this.home.copy(p); return true; }
  floor(x, y, z) { const g = this.g, R = g.RAPIER, h = g.world.castRay(new R.Ray({ x, y: y + 1.2, z }, { x: 0, y: -1, z: 0 }), 30, true, undefined, g.characters.losGroups); return h ? y + 1.2 - (h.timeOfImpact ?? h.toi) : null; }
  mark(at, r = 3.6, t = 1.5) { this.marks.push({ p: at, r, t }); this.rp.marks.add(at.x, at.y, at.z, r, t); this.g.net.send('mk', [+at.x.toFixed(2), +at.y.toFixed(2), +at.z.toFixed(2), r, t]); }
  /** The boss points at a place: it is hit a moment later, and the angrier the boss, the more hits there are. */
  strike(x, y, z) { if (this.over || this.t < this.next) return; this.next = this.t + WAIT[this.phase] - 0.4; for (let i = 0; i < [0, 1, 3, 5][this.phase]; i++) { const a = rand(0, 6.283), r = i ? rand(3, 7.5) : 0, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, Y = i ? this.floor(X, y + 1.5, Z) : y; if (Y !== null) this.mark(V(X, Y, Z), 3.6, 1.4 + i * 0.25); } }
  update(dt) {
    if (this.over) return; const g = this.g; this.t += dt; const H = this.heroes(), up = H.filter(([, s]) => !s.dead); for (const [p, s] of H) { const id = p ? p.id : 'me'; if (s.dead && !this.dead.has(id)) { this.dead.add(id); this.lives--; } else if (!s.dead) this.dead.delete(id); } if (this.lives < 0 && !up.length) { this.lose(); return; }
    if (this.by !== g.net.me && !g.net.players.get(this.by)) { this.stop('The boss left the game'); return; } this.phase = this.hp > this.max * 0.66 ? 1 : this.hp > this.max * 0.33 ? 2 : 3; if (this.hp <= 0) { this.win(); return; }
    for (const m of this.marks.slice()) if ((m.t -= dt) <= 0) { this.marks.splice(this.marks.indexOf(m), 1); g.ordnance.blast(V(m.p.x, m.p.y + 0.3, m.p.z), 0.62, m.r * 1.35, null); }
  }
  end() { this.over = true; this.marks = []; this.rp.marks.clear(); }
  win() { const N = this.g.net, who = new Set(this.part); for (const [p] of this.heroes()) who.add(p ? p.id : N.me); who.delete(this.by); this.hp = 0; this.end(); N.send('bossend', { win: 1, who: [...who] }); this.rp.finish(true, who.has(N.me), this.by === N.me); }
  lose() { this.end(); const N = this.g.net; N.send('bossend', { win: 0 }); this.rp.finish(false, false, this.by === N.me); }
  stop(why) { if (this.over) return; this.end(); this.g.net.send('bossend', { win: 0, why }); this.rp.finish(false, false, false, why); }
}
/** Seconds between two strikes of the boss, by how badly the fight goes. */
const WAIT = [9, 9, 7, 5];

export class Rp {
  constructor(game) {
    this.g = game; this.on = false; this.fight = null; this.see = null; this.marks = new Marks(game); this.role = null; this.panel = false; this.flash = 0; this.uiT = 0; this.wasDead = false; const N = game.net;
    game.act2 = (f) => f(); N.extra = () => (this.fight && N.host ? [Math.round(this.fight.hp), this.fight.phase, Math.max(0, this.fight.lives)] : null);
    N.tap('extra', (P, x) => { if (P.id !== N.link.hostId || !this.see || !Array.isArray(x)) return; const h = fin(x[0], 0, 1e6); if (h < this.see.hp) this.flash = 0.25; this.see.hp = h; this.see.phase = fin(x[1], 1, 3, 1); this.see.lives = fin(x[2], 0, 99); });
    N.tap('mk', (P, d, h) => { if (h && Array.isArray(d)) this.marks.add(fin(d[0], -2e4, 2e4), fin(d[1], -500, 3e4), fin(d[2], -2e4, 2e4), fin(d[3], 0.5, 12, 3), fin(d[4], 0.2, 6, 1.5)); });
    N.tap('boss', (P, d, h) => { if (h && d && typeof d === 'object') this.watch({ max: fin(d.max, 100, 1e6, 1500), hp: fin(d.hp, 0, 1e6, 1500), lives: fin(d.lives, 0, 99), phase: 1, by: typeof d.by === 'string' ? d.by : null, home: Array.isArray(d.home) ? V(fin(d.home[0], -2e4, 2e4), fin(d.home[1], -500, 3e4), fin(d.home[2], -2e4, 2e4)) : null }); });
    N.tap('bossend', (P, d, h) => { if (h && d) { const was = this.see; this.see = null; this.marks.clear(); if (was) this.finish(d.win === 1, Array.isArray(d.who) && d.who.includes(N.me), was.by === N.me, typeof d.why === 'string' ? d.why.slice(0, 80) : null); } });
    N.tap('bh', (P, d) => { const F = this.fight; if (N.host && F && F.by === P.id && Array.isArray(d)) { const by = N.players.has(d[1]) || d[1] === N.me ? d[1] : null; if (by) F.part.add(by); F.hp -= fin(d[0], 0, 300) * 0.9; this.flash = 0.25; } });
    N.tap('askboss', (P, d) => { if (!N.host) return; if (this.fight) return; if (P.model === BOSS) this.begin(P.id); }); N.tap('strike', (P, d) => { const F = this.fight; if (N.host && F && F.by === P.id && Array.isArray(d) && P.tr.cur.distanceTo(_a.set(fin(d[0], -2e4, 2e4), fin(d[1], -500, 3e4), fin(d[2], -2e4, 2e4))) < 130) F.strike(_a.x, _a.y, _a.z); });
    N.tap('me', (P, d) => { if (typeof d === 'string') game.friends.print('*', `${P.name} ${d.slice(0, 160)}`, '#d8b8ff'); }); N.tap('whole', (to) => { if (this.fight) N.send('boss', this.news(), to); });
    game.command = (c, rest) => { if (c === 'me' && rest.trim()) { const s = rest.trim().slice(0, 160); game.friends.print('*', `${N.myName} ${s}`, '#d8b8ff'); if (N.on) N.send('me', s); return true; } if (c === 'rp') { this.show(); return true; } return false; };
    game.onNet = (what, why) => { if (what === 'open') this.on = N.mode === 'rp'; if (what === 'close') { this.see = null; this.marks.clear(); if (this.fight && this.fight.by) this.fight.stop('The fight is over'); } this.body(); this.draw(); if (this.g.lobby) this.g.lobby.net(what, why); };
    this.build();
  }
  body() { document.body.classList.toggle('rp', this.on || this.g.net.on); }
  /** RP without other players. */
  solo() { this.on = true; this.body(); this.g.friends.print('RP', this.g.isMobile ? 'Tap the people button to pick a role' : 'Press Y to pick a role', '#ffd98a'); }

  /* ------------------------------------------------ the fight ------------------------------------------------ */
  news() { const F = this.fight; return { max: F.max, hp: Math.round(F.hp), lives: Math.max(0, F.lives), by: F.by, home: [+F.home.x.toFixed(1), +F.home.y.toFixed(1), +F.home.z.toFixed(1)] }; }
  /** The player who wears the boss starts the fight; the host can call it off. */
  ask() { const N = this.g.net; this.hide(); if (this.fight) { this.fight.stop('The fight was called off'); return; } if (this.see || !N.on || !isUnlocked(BOSS)) return; this.g.settings.playerModel = BOSS; N.send('who', N.card()); if (N.guest) setTimeout(() => N.send('askboss', 1, N.link.hostId), 80); else this.begin(N.me); }
  begin(by) { const g = this.g, N = g.net; if (this.fight || !g.world || !N.on || !N.host) return; if (!N.players.size) { g.ui.toast('A boss fight needs at least one more player'); return; } const F = new Fight(this, by); if (!F.start()) return; this.fight = F; N.send('boss', this.news()); this.watch({ ...this.news(), phase: 1, home: F.home }); }
  /** The boss calls a strike down on the place in the middle of the screen. */
  strike() {
    const g = this.g, N = g.net, s = this.see; if (!s || s.by !== N.me || g.player.dead || g.simTime < (this.strikeT || 0)) return; const R = g.RAPIER, c = g.camera, d = c.getWorldDirection(_b), o = c.position, h = g.world.castRay(new R.Ray({ x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }), 90, true, undefined, g.characters.losGroups), k = h ? h.timeOfImpact ?? h.toi : 40, x = o.x + d.x * (k - 0.2), z = o.z + d.z * (k - 0.2), y0 = o.y + d.y * (k - 0.2), q = g.world.castRay(new R.Ray({ x, y: y0 + 0.3, z }, { x: 0, y: -1, z: 0 }), 60, true, undefined, g.characters.losGroups); if (!q) return; const y = y0 + 0.3 - (q.timeOfImpact ?? q.toi); this.strikeT = g.simTime + WAIT[s.phase || 1]; if (N.guest) N.send('strike', [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)], N.link.hostId); else this.fight && this.fight.strike(x, y, z);
  }
  /** Room to stand, on something solid, near a place. */
  spot(from, near, far) {
    const g = this.g, R = g.RAPIER, W = g.world, G = g.characters.losGroups, ray = (x, y, z, X, Y, Z, l) => { const h = W.castRay(new R.Ray({ x, y, z }, { x: X, y: Y, z: Z }), l, true, undefined, G); return h ? h.timeOfImpact ?? h.toi : null; };
    for (let i = 0; i < 30; i++) { const a = rand(0, 6.283), d = rand(near, far), x = from.x + Math.sin(a) * d, z = from.z + Math.cos(a) * d, up = ray(from.x, from.y + 1.6, from.z, 0, 1, 0, 4), top = from.y + 1.6 + (up === null ? 4 : Math.max(0, up - 0.3)), t = ray(x, top, z, 0, -1, 0, 12); if (t === null) continue; const y = top - t; if (Math.abs(y - from.y) > 3 || (g.map.water && y < -0.35) || ray(x, y + 0.4, z, 0, 1, 0, 1.7) !== null) continue; if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([X, Z]) => ray(x, y + 0.9, z, X, 0, Z, 0.6) !== null)) continue; return V(x, y + 0.03, z); } return null;
  }
  watch(s) { this.see = s; const g = this.g, me = s.by && s.by === (g.net.me || 'me'); const who = this.named(s.by); g.ui.toast(me ? 'You are the boss. Do not let them win' : `${who} is the boss`); g.friends.print('RP', me ? `Everybody is against you. Your health is the long bar. ${g.isMobile ? 'Strike' : 'J'} hits the place you look at` : `${who} wears ${BOSS_NAME}. Take them down together and stay out of the red circles`, '#ffd98a'); if (me) { g.player.health = 100; this.strikeT = g.simTime + 3; } this.draw(); }
  named(id) { const p = this.g.net.players.get(id); return p ? p.name : 'Somebody'; }
  finish(win, won, was, why = null) {
    const g = this.g; this.fight = null; this.see = null; this.marks.clear(); if (g.player.dead && this.held) g.player.respawn(); this.held = false; if (why) { g.ui.toast(why); this.draw(); return; }
    if (win && won) { const neu = !isUnlocked(BOSS); unlockCharacter(BOSS); g.ui.toast(neu ? `You beat the boss! ${BOSS_NAME} unlocked` : 'You beat the boss!', 4200); g.friends.print('RP', `${BOSS_NAME} is yours now: spawn them, or wear them from the player model list`, '#8ff0a0'); this.wear(); if (g.audio.ready) g.audio.sfx('select'); } else if (win && was) { g.ui.toast('They beat you'); this.fallen = true; g.player.hurt(9999, V(g.player.position.x + 1, g.player.position.y, g.player.position.z), 'gunshot'); this.fallen = false; } else if (was) g.ui.toast('You won. Nobody is left standing', 4000); else g.ui.toast(win ? 'The boss is down' : 'The boss won this time', 4000); this.draw();
  }
  wear() { const e = mk('div', 'rp-won'), b = mk('button', '', 'Wear it now'), x = mk('button', 'x', 'Later'); e.append(mk('b', '', `${BOSS_NAME} unlocked`), b, x); document.body.append(e); const off = () => e.remove(); b.onclick = () => { this.g.settings.playerModel = BOSS; if (this.g.saveSettings) this.g.saveSettings(); this.g.ui.toast('Outfit changed'); off(); }; x.onclick = off; setTimeout(off, 15000); }
  /** Damage that goes to the long bar instead of the player who wears the boss. True: dealt with. */
  soak(amount) { const s = this.see; if (!s || !s.by || this.fallen) return false; const N = this.g.net, me = N.me || 'me'; if (s.by !== me) return false; if (N.guest) N.send('bh', [Math.round(amount), N.hitBy || 0], N.link.hostId); else if (this.fight) { this.fight.hp -= Math.min(300, amount) * 0.9; if (N.hitBy) this.fight.part.add(N.hitBy); } this.flash = 0.25; return true; }
  /** Whether two players may hurt each other because one of them is the boss. */
  versus(id) { const s = this.see; return !!(s && s.by && (s.by === id || s.by === this.g.net.me)); }
  /** Whether the player may get up again. */
  mayRise() { const s = this.see; if (!s || s.by === this.g.net.me) return true; this.held = this.fight ? this.fight.lives < 0 : s.lives <= 0 && this.lastLife; return !this.held; }

  /* ------------------------------------------------ every frame ------------------------------------------------ */
  update(dt) {
    const g = this.g; this.marks.update(dt); const F = this.fight; if (F) { F.update(dt); if (this.fight === F && this.see) { this.see.hp = F.hp; this.see.phase = F.phase; this.see.lives = Math.max(0, F.lives); } } const dead = g.player.dead; if (dead !== this.wasDead) { this.wasDead = dead; const s = this.see; if (s && dead) this.lastLife = s.lives <= 0; if (s && !dead && s.home && s.by !== g.net.me) { g.player.position.copy(this.spot(s.home, 9, 22) || s.home); g.player.velocity.set(0, 0, 0); } }
    this.flash = Math.max(0, this.flash - dt); if ((this.uiT -= dt) > 0) return; this.uiT = 0.08; this.bar(); if (this.panel && (this.pT = (this.pT || 0) + 1) % 8 === 0) this.people();
  }
  bar() { const s = this.see, e = this.el.bar; e.classList.toggle('on', !!s); document.body.classList.toggle('boss', !!s); if (!s) return; const k = clamp(s.hp / s.max, 0, 1); e.fill.style.transform = `scaleX(${k.toFixed(3)})`; e.classList.toggle('hit', this.flash > 0); const me = s.by && s.by === this.g.net.me, t = me ? 'You are the boss' : `${this.named(s.by)}, ${BOSS_NAME}`, r = me ? `${Math.max(0, s.lives)} lives left for them` : s.lives > 0 ? `${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left` : 'Last life'; if (e.name.textContent !== t) e.name.textContent = t; if (e.lives.textContent !== r) e.lives.textContent = r; const B = this.el.st, w = Math.max(0, (this.strikeT || 0) - this.g.simTime), q = w > 0 ? `Strike in ${Math.ceil(w)}` : this.g.isMobile ? 'Strike' : 'Strike (J)'; e.classList.toggle('mine', !!me); if (B.textContent !== q) B.textContent = q; B.classList.toggle('wait', w > 0); }

  /* ------------------------------------------------ the panel ------------------------------------------------ */
  build() {
    const bar = mk('div'); bar.id = 'bossbar'; const top = mk('div'); bar.name = mk('b'); bar.lives = mk('span'); top.append(bar.name, bar.lives); const tr = mk('div', 'tr'); bar.fill = mk('i'); tr.append(bar.fill, mk('u', 'a'), mk('u', 'b')); const st = mk('button', 'st'); st.type = 'button'; for (const t of ['pointerdown', 'touchstart', 'mousedown']) st.addEventListener(t, (v) => { v.stopPropagation(); if (t === 'pointerdown') this.strike(); }); bar.append(top, tr, st); document.getElementById('hud').append(bar);
    const e = mk('section'); e.id = 'rp'; e.setAttribute('aria-label', 'Players and roles'); const hd = mk('header'), h = mk('h2', '', 'Players'), x = mk('button', 'x', 'Close'); hd.append(h, x); const bd = mk('div', 'bd'), L = mk('div', 'l'), R = mk('div', 'r'); bd.append(L, R); e.append(hd, bd); document.body.append(e); this.el = { bar, e, h, L, R, st }; x.onclick = () => this.hide();
    for (const t of ['keydown', 'keyup', 'keypress']) e.addEventListener(t, (v) => { if (t === 'keydown' && (v.code === 'Escape' || (v.code === 'KeyY' && v.target.tagName !== 'INPUT'))) { v.preventDefault(); this.hide(); } v.stopPropagation(); }); for (const t of ['pointerdown', 'touchstart', 'mousedown', 'wheel']) e.addEventListener(t, (v) => v.stopPropagation(), { passive: true });
  }
  show() { if (this.panel) return; this.panel = true; this.g.asking = true; this.draw(); this.el.e.classList.add('open'); document.body.classList.add('rp-open'); if (document.pointerLockElement) { this.lock = true; document.exitPointerLock(); } else this.lock = !this.g.isMobile; this.el.e.tabIndex = -1; this.el.e.focus({ preventScroll: true }); }
  hide() { if (!this.panel) return; this.panel = false; this.g.asking = false; this.el.e.classList.remove('open'); document.body.classList.remove('rp-open'); if (this.lock && this.g.getMode() === 'play') this.g.onChat && this.g.onChat(false); }
  toggle() { if (this.panel) this.hide(); else this.show(); }
  take(r) { const g = this.g, [name, model, w] = r; this.role = name; g.net.role = name; if (this.dress !== false && isUnlocked(model)) g.settings.playerModel = model; if (g.net.on) g.net.send('who', g.net.card()); if (w && this.dress !== false) { try { g.weapons.unlocked[w] = true; g.weapons.equip(w); } catch { /* not one of ours */ } } g.friends.print('RP', `You are now: ${name}`, '#ffd98a'); this.draw(); }
  people() { const { L } = this.el, N = this.g.net, rows = [[`${N.myName} (you)`, this.role || '', this.g.player.health, this.g.player.dead], ...[...N.players.values()].map((p) => [p.name, p.role || '', p.hp, p.dead || !p.map, p.id, p])], key = JSON.stringify(rows.map((r) => [r[0], r[1], Math.round(r[2] / 10), r[3], r[5] && r[5].mute ? 1 : 0])); if (key === this.pk) return; this.pk = key; L.textContent = ''; for (const [n, r, hp, off, id, p] of rows) { const d = mk('div', off ? 'pl off' : 'pl'), i = mk('i'); i.style.width = `${clamp(hp, 0, 100)}%`; const t = mk('div', 'hp'); t.append(i); d.append(mk('b', '', n), mk('span', '', r || 'No role yet'), t); if (p) { const k = mk('button', 'k', p.mute ? 'Unmute' : 'Mute'); k.setAttribute('aria-label', `${p.mute ? 'Hear' : 'Do not hear'} the voice of ${n}`); k.onclick = () => { p.mute = !p.mute; this.pk = null; this.people(); }; d.append(k); } if (N.host && id) { const k = mk('button', 'k', 'Remove'); k.setAttribute('aria-label', `Remove ${n} from the server`); k.onclick = () => { if (k.sure) N.kick(id); else { k.sure = true; k.textContent = 'Sure?'; } }; d.append(k); } L.append(d); } }
  draw() {
    if (!this.el || !this.panel) return; const g = this.g, N = g.net, { R, h } = this.el; h.textContent = N.on ? N.title || 'Players' : 'RP'; this.pk = null; this.people(); R.textContent = '';
    const T = mk('div', 'roles'); for (const r of ROLES) { const b = mk('button', this.role === r[0] ? 'on' : '', r[0]); b.onclick = () => this.take(r); T.append(b); } const own = mk('input'); own.type = 'text'; own.maxLength = 24; own.placeholder = 'Or write your own role'; own.setAttribute('aria-label', 'Your own role'); own.value = this.role && !ROLES.some((r) => r[0] === this.role) ? this.role : ''; own.addEventListener('change', () => { const s = own.value.trim().slice(0, 24); if (s) this.take([s, '', null]); }); const lab = mk('label', 'ck'), ck = mk('input'); ck.type = 'checkbox'; ck.checked = this.dress !== false; ck.onchange = () => { this.dress = ck.checked; }; lab.append(ck, 'Change into the outfit of the role');
    const B = mk('div', 'bs'), F = this.fight || this.see, own2 = isUnlocked(BOSS); if (N.on && (!F || this.fight)) { const st = mk('button', 'go', F ? 'Call off the fight' : 'Be the boss'); st.disabled = !F && (!own2 || !N.players.size); st.onclick = () => this.ask(); B.append(st); } if (N.on) { const lv = mk('button', 'out', N.host ? 'Close the server' : 'Leave the server'); lv.onclick = () => { this.hide(); N.leave(N.host ? 'You closed the server' : 'You left the server'); }; B.append(lv); }
    R.append(mk('h3', '', 'Boss fight'), mk('p', '', F ? 'The fight is on.' : !N.on ? `The boss is always a player, so this needs a server: whoever wears ${BOSS_NAME} fights everybody else.` : !own2 ? `Whoever has ${BOSS_NAME} can start the fight. Beat them, and everybody who fought gets the outfit too.` : !N.players.size ? 'You have the outfit. The fight can start as soon as somebody else has joined.' : `You have ${BOSS_NAME}: put it on and fight everybody else. Whoever beats you gets the outfit too.`), B, mk('h3', '', 'Your role'), T, own, lab, mk('p', 'dim', 'In the chat, /me does something: /me opens the door'));
  }
}
