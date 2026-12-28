// gear.js - safety gear: a face shield, ear defenders, leather gloves and a coverall. It is worn over whatever the player wears,
// everybody can see it, and it does its job: without it, flying splinters cut.
const $ = (i) => document.getElementById(i), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** id: [letter for the others, name, how it is spoken of] */
export const GEAR = { suit: ['c', 'Coverall', 'the coverall'], ears: ['e', 'Ear defenders', 'the ear defenders'], hands: ['h', 'Leather gloves', 'the gloves'], face: ['v', 'Face shield', 'the face shield'] };
const CSS = `
#visor { position: fixed; inset: 0; pointer-events: none; z-index: 5; opacity: 0; transform: translateY(-100%); transition: transform .38s cubic-bezier(.2,.8,.3,1), opacity .2s; }
#visor.on { opacity: 1; transform: none; }
#visor .tint { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(196,222,230,.13), rgba(196,222,230,.05) 40%, rgba(196,222,230,.09)); }
#visor .shine { position: absolute; inset: 0; background: linear-gradient(112deg, rgba(255,255,255,0) 12%, rgba(255,255,255,.075) 17%, rgba(255,255,255,.03) 25%, rgba(255,255,255,0) 27%, rgba(255,255,255,0) 70%, rgba(255,255,255,.055) 76%, rgba(255,255,255,0) 81%); }
#visor .band { position: absolute; left: -12%; right: -12%; top: -9vmin; height: 13vmin; background: linear-gradient(180deg, #16181b 55%, #2b2e33 90%, #0d0e10); border-radius: 0 0 50% 50% / 0 0 100% 100%; box-shadow: 0 2px 10px rgba(0,0,0,.35); }
#visor .rim { position: absolute; inset: 0; box-shadow: inset 0 0 7vmin rgba(20,26,30,.42); }
#visor canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
`;
export class Gear {
  constructor(game) {
    this.g = game; this.on = new Set(); this.t = 0; this.told = new Set(); const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); const e = this.el = document.createElement('div'); e.id = 'visor'; e.setAttribute('aria-hidden', 'true'); e.innerHTML = '<div class="tint"></div><div class="shine"></div><canvas width="640" height="360"></canvas><div class="rim"></div><div class="band"></div>'; ($('hud') || document.body).prepend(e); this.cv = e.querySelector('canvas');
  }
  get full() { return this.on.size === 4; }
  /** What the figure is called with this on: "kodii+cehv". */
  get tail() { let s = ''; for (const k in GEAR) if (this.on.has(k)) s += GEAR[k][0]; return s ? '+' + s : ''; }
  say(id) { return `${this.on.has(id) ? 'Take off' : 'Put on'} ${GEAR[id][2]}`; }
  toggle(id) { if (this.on.has(id)) this.on.delete(id); else this.on.add(id); this.show(); this.rustle(id); this.g.ui.toast(`${GEAR[id][1]} ${this.on.has(id) ? 'on' : 'off'}`); }
  all(on, quiet) { const was = this.on.size; for (const k in GEAR) if (on) this.on.add(k); else this.on.delete(k); if (was === this.on.size) return; this.show(); if (!quiet) { this.rustle('suit'); this.g.ui.toast(on ? 'Coverall, gloves, ear defenders and face shield on' : 'Gear off'); } }
  show() { const g = this.g; g.dressUp && g.dressUp(); this.el.classList.toggle('on', this.on.has('face')); if (!this.on.has('face')) this.cv.getContext('2d').clearRect(0, 0, 640, 360); g.audio.muffle && g.audio.muffle(this.on.has('ears')); }
  rustle(id) { const a = this.g.audio, p = this.g.player.position; if (!a.ready) return; const at = { x: p.x, y: p.y + 1.3, z: p.z }; if (id === 'face' || id === 'ears') { a.noiseHit(at, 'bandpass', 2600, 2, 0.22, 0.05); a.noiseHit(at, 'bandpass', 1500, 2, 0.16, 0.06, { delay: 0.09 }); } else for (let i = 0; i < 4; i++) a.noiseHit(at, 'highpass', 1800 + i * 300, 0.6, 0.10, 0.12, { delay: i * 0.10 }); }
  /** Something shattered: how close, and what is in the way of the splinters? */
  near(W) {
    const g = this.g, P = g.player, now = g.simTime; if (P.dead || g.net.replay || now < this.t || (g.getMode && g.getMode() !== 'play')) return; const d = Math.hypot(W.world.x - P.position.x, W.world.y - P.position.y - 1.3, W.world.z - P.position.z); if (d > 1.7) return; this.t = now + 0.45;
    const free = ['face', 'hands', 'suit'].filter((k) => !this.on.has(k)); if (this.on.has('face') && Math.random() < 0.75 - d * 0.3) this.nick(); if (!free.length || Math.random() > 0.62 - d * 0.22) return; const k = free[Math.random() * free.length | 0], where = { face: 'face', hands: 'hand', suit: 'arm' }[k]; if (!P.sting || !P.sting(1.5 + Math.random() * 2.5)) return; if (!this.told.has(k)) { this.told.add(k); g.ui.toast(`A splinter cut your ${where}. ${GEAR[k][1]} would have stopped it`, 3200); }
  }
  /** A splinter hits the visor: a tick, and a scratch that stays. */
  nick() { const x = this.cv.getContext('2d'), n = 1 + Math.random() * 3 | 0; for (let i = 0; i < n; i++) { const a = Math.random() * 640, b = 40 + Math.random() * 300, t = Math.random() * 6.28, l = 3 + Math.random() * 16; x.strokeStyle = `rgba(240,248,250,${0.16 + Math.random() * 0.26})`; x.lineWidth = 0.7 + Math.random(); x.beginPath(); x.moveTo(a, b); x.lineTo(a + Math.cos(t) * l, b + Math.sin(t) * l); x.stroke(); x.fillStyle = 'rgba(245,250,252,.34)'; x.beginPath(); x.arc(a, b, 0.8 + Math.random() * 1.4, 0, 7); x.fill(); } const A = this.g.audio, p = this.g.player.position; if (A.ready) A.noiseHit({ x: p.x, y: p.y + 1.6, z: p.z }, 'bandpass', 3400 + Math.random() * 1800, 5, 0.35, 0.03, { reverb: 0.02 }); }
  tick(dt) { void dt; void clamp; }
}
