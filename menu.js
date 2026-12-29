// Splash screen, main menu, options and the map selector.
import { WINDS } from './airphys.js';
import { SIZES } from './crowd.js';
import { GORE } from './gore.js';
import { LOOKS, RATES, lookOf } from './perf.js';
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Pictures behind the main menu, rendered in Blender. Each one is a map in the game. */
export const SCENES = [
  { id: 'polar', name: 'Polar Station' }, { id: 'neon', name: 'Neon Rooftop' }, { id: 'harbour', name: 'Container Harbour' },
  { id: 'mall', name: 'Overgrown Mall' }, { id: 'dish', name: 'Desert Dishes' }, { id: 'station', name: 'Flooded Station' },
];
export const MAPS = [
  { id: 'grid', name: 'Dev Grid', img: 'map_grid.jpg', text: 'The original courtyard: a canal, bridges, furniture, appliances and plenty of flat ground to build on.', tags: ['Small', 'Water', 'Props and electronics'] },
  { id: 'studio', name: 'Photo Studio', img: 'studio.jpg', text: 'A completely black room with no light at all, made for pictures. Build a set out of anything: shapes, objects, people, vehicles and firearms, light it the way you like, and photograph it. The studio also works on every other map.', tags: ['Empty', 'No light', 'Build and photograph'] },
  { id: 'yard', name: 'Boneyard', img: 'map_yard.jpg', text: 'A desert scrapyard full of junk airliners you can walk into, military jets and dead cars. Feed them to the shredder, flatten them in the crusher, or take them apart from the cab of an excavator.', tags: ['Huge', 'Aircraft and cars', 'Shredder, crusher, vehicles'] },
  { id: 'airport', name: 'Three Terminals', img: 'map_airport.jpg', text: 'A working airport in the hills: four runways, three terminals with walk-in piers, jet bridges and skybridges, a control tower, hangars, a town and the coast. Flights come and go on their own. Board one, fly your own, or climb the tower and talk to the pilots.', tags: ['Enormous', 'Flying', 'Air traffic'] },
  { id: 'harbour', name: 'Container Harbour', img: 'harbour.jpg', text: 'A container port at dusk. Walk up the gangway of the ship, climb to the wheelhouse and sound the horn, or take the stairs to the top of a working crane.', tags: ['Large', 'Sea', 'Ship and cranes'] },
  { id: 'dish', name: 'Desert Dishes', img: 'dish.jpg', text: 'Radio telescopes in a red canyon. Steer the big dish from the control room, climb into the bowl, listen for a signal, and drive out onto the plain past the buttes.', tags: ['Huge', 'Hills', 'Steerable dish'] },
  { id: 'polar', name: 'Polar Station', img: 'polar.jpg', text: 'A research station on stilts under the northern lights. Bunks, a mess and a laboratory to walk through, a snowcat outside, an ice runway and mountains all around.', tags: ['Huge', 'Night', 'Snow'] },
  { id: 'neon', name: 'Neon Rooftop', img: 'neon.jpg', text: 'Four joined rooftops in the rain, high above the traffic: a bar, a water tower, a games terrace, a ball court and signs that glow in the wet floor. Mind the edge.', tags: ['Medium', 'Night', 'Rain and height'] },
  { id: 'mall', name: 'Overgrown Mall', img: 'mall.jpg', text: 'Three floors of a shopping centre that nature has taken back. Trees grow through the floor, the fountain is a pond, the glass vault has holes, and half the shutters are still up.', tags: ['Large', 'Indoors', 'Plants and water'] },
  { id: 'station', name: 'Flooded Station', img: 'station.jpg', text: 'An underground station with water up to the platform. Walk through the last train, swim the tunnels, drift along in the rowing boat, or take the stairs to the ticket hall.', tags: ['Medium', 'Dark', 'Swimming'] },
  { id: 'volcano', name: 'Volcano Island', img: 'volcano.jpg', text: 'An island with a live volcano. Drive the switchbacks to the observatory on the rim, stand over the lava lake, and set the mountain off. Rivers of molten rock run to the sea and burn whatever falls in.', tags: ['Huge', 'Lava', 'Eruptions'] },
  { id: 'waterpark', name: 'Splash Bay', img: 'waterpark.jpg', text: 'A water park with fourteen slides: a sheer drop, a loop, a funnel, a bowl and six racing lanes. Lean into the bends, surf the wave pool, drift down the river in a ring, or jump from the ten metre board.', tags: ['Large', 'Slides', 'Waves'] },
  { id: 'warehouse', name: 'Sixteen Metres', img: 'warehouse.jpg', text: 'A gigantic electronics warehouse with an aluminium floor and racks up to the roof, every shelf full of things you can take down and break. Trucks and forklifts bring more through a tunnel under the hall. Join the crew at the shredder, drive a forklift, or walk the high gantries.', tags: ['Huge', 'Forklifts and trucks', 'Thousands of electronics'] },
  { id: 'rage', name: 'Rage Room', img: 'rage.jpg', text: 'Put on the coverall and the face shield, take a sledgehammer or a bat from the wall and wreck a kitchen, an office, a lounge or a range full of bottles. The red button puts everything back. And somewhere there is a room you furnish yourself.', tags: ['Small', 'Plates and bottles', 'Design your own room'] },
  { id: 'city', name: 'Big City', img: 'city.jpg', text: 'An island city of twenty blocks. All 76 buildings are open: walk in, take the stairs or the lift, look through every flat, office and shop and step out onto the roof. Two towers, a hospital, a school, a cinema, an arcade, a car park, a park with a pond, and six buildings nobody has looked after for years.', tags: ['Gigantic', 'Every building open', 'Abandoned houses'] },
  { id: 'rail', name: 'Rail', img: 'rail.jpg', text: 'A snowed-in main station on sixteen kilometres of line through forest and mountains. The Sapsan comes in from 250 km/h and stops at three stations, with regional, express and freight trains between. Take a seat, drive from the cab, or climb onto the roof and surf. Watch the wire, the low bridges and the guard.', tags: ['Gigantic', 'Snow', 'Trains to ride and surf'] },
];
const HOLD = 17000, FADE = 550;

/** Plays in CSS so it stays smooth while the game loads behind it. Resolves once the title has been up long enough. */
export function splash(quick) {
  if (quick) { document.body.classList.add('quick'); return Promise.resolve(); }
  return wait(Math.max(0, 10600 - performance.now()));
}

/**
 * A finger that scrolls a page past a slider must not move the slider. The slider only follows a finger that goes sideways,
 * or one that taps on it and leaves.
 */
export function calmSliders(doc = document) {
  let G = null; const back = () => { if (G && G.el.value !== G.v) G.el.value = G.v; }, tell = (el) => { for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true })); };
  doc.addEventListener('touchstart', (e) => { const el = e.target; if (e.touches.length > 1 || !el || el.type !== 'range') { if (G && G.go !== 1) back(); G = null; return; } const t = e.touches[0]; G = { el, v: el.value, to: null, x: t.clientX, y: t.clientY, go: 0 }; }, { capture: true, passive: true });
  doc.addEventListener('touchmove', (e) => { if (!G || G.go) return; const t = e.touches[0], x = Math.abs(t.clientX - G.x), y = Math.abs(t.clientY - G.y); if (Math.max(x, y) < 7) return; G.go = x > y ? 1 : -1; if (G.go < 0) back(); }, { capture: true, passive: true });
  for (const k of ['input', 'change']) doc.addEventListener(k, (e) => { if (!G || G.own || G.el !== e.target || G.go === 1) return; e.stopImmediatePropagation(); if (G.go === 0) G.to = G.el.value; back(); }, true);
  doc.addEventListener('touchend', () => { const g = G; if (!g) return; if (g.go === 0 && g.to !== null) { g.own = true; g.el.value = g.to; tell(g.el); } if (g.go === -1) back(); setTimeout(() => { if (G === g) G = null; }, 60); }, { capture: true, passive: true });
  doc.addEventListener('touchcancel', () => { const g = G; if (!g) return; if (g.go !== 1) { g.go = -1; back(); } setTimeout(() => { if (G === g) G = null; }, 60); }, { capture: true, passive: true });
}

export class MainMenu {
  /** h: { onPlay(map) -> promise, onOption(key, value), get(key), onBack() } */
  constructor(h) {
    this.h = h; this.el = $('mainmenu'); this.sel = 'grid'; this.i = Math.floor(Math.random() * SCENES.length); this.layers = [...this.el.querySelectorAll('.mm-bg')]; this.on = false; this.timer = 0; this.top = 0; this.panel = null;
    this.el.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (!b) return; h.click(); const g = b.dataset.go; if (g === 'start') this.start(); else if (g === 'back') this.show(null); else this.show(g); });
    $('mo-qual').addEventListener('input', (e) => { h.onOption('quality', LOOKS[+e.target.value][0]); this.sync(); }); $('mo-fps').addEventListener('input', (e) => { h.onOption('fps', RATES[+e.target.value][0]); this.sync(); });
    this.build(); { const im = this.first = new Image(); im.src = `./menu/${SCENES[this.i].id}.jpg`; this.ready = Promise.race([im.decode().catch(() => {}), wait(6000)]); } for (const [k, el] of Object.entries({ fov: 'mo-fov', sens: 'mo-sens', volume: 'mo-vol', wind: 'mo-wind', crowd: 'mo-crowd', gore: 'mo-gore', voiceVol: 'mo-voice', micGain: 'mo-mic' })) $(el).addEventListener('input', (e) => { h.onOption(k, +e.target.value); this.sync(); });
    for (const el of this.el.querySelectorAll('[data-opt]')) el.addEventListener('change', () => h.onOption(el.dataset.opt, el.checked));
    window.addEventListener('keydown', (e) => { if (!this.on) return; if (e.code === 'Escape' && this.panel && !this.busy) { this.show(null); e.stopPropagation(); } }, true);
  }
  build() {
    $('mm-maps').innerHTML = MAPS.map((m) => `<button class="mapcard" data-map="${m.id}"><i style="background-image:url(./menu/${m.img})"></i><span>${m.name}</span></button>`).join('') + SCENES.filter((s) => !MAPS.some((m) => m.id === s.id)).map((s) => `<div class="mapcard soon"><i style="background-image:url(./menu/${s.id}.jpg)"></i><span>${s.name}</span><em>Later update</em></div>`).join('');
    $('mm-maps').addEventListener('click', (e) => { const b = e.target.closest('[data-map]'); if (b) { this.h.click(); this.pick(b.dataset.map); } }); $('mm-maps').addEventListener('dblclick', (e) => { if (e.target.closest('[data-map]')) this.start(); }); this.pick(this.sel);
  }
  pick(id) { this.sel = id; const m = MAPS.find((x) => x.id === id); for (const b of $('mm-maps').querySelectorAll('[data-map]')) b.classList.toggle('sel', b.dataset.map === id); $('mm-big').style.backgroundImage = `url(./menu/${m.img})`; $('mm-name').textContent = m.name; $('mm-text').textContent = m.text; $('mm-tags').innerHTML = m.tags.map((t) => `<span>${t}</span>`).join(''); }
  show(p) { this.panel = p; this.el.classList.toggle('paneled', !!p); for (const s of this.el.querySelectorAll('.mm-panel')) s.classList.toggle('show', s.dataset.panel === p); if (p === 'options') this.sync(); if (p === 'credits') this.credits(); }
  sync() { const g = this.h.get; { const [q, r] = lookOf(g('quality'), g('fps')); $('mo-qual').value = q; $('mo-qual-v').textContent = LOOKS[q][1]; $('mo-fps').value = r; $('mo-fps-v').textContent = RATES[r][1]; } $('mo-fov').value = g('fov'); $('mo-fov-v').textContent = Math.round(g('fov')); $('mo-sens').value = g('sens'); $('mo-sens-v').textContent = (+g('sens')).toFixed(1); $('mo-wind').value = g('wind') ?? 1; $('mo-wind-v').textContent = WINDS[g('wind') ?? 1][0]; $('mo-crowd').value = g('crowd') ?? 3; $('mo-crowd-v').textContent = SIZES[g('crowd') ?? 3][0]; $('mo-gore').value = g('gore') ?? 3; $('mo-gore-v').textContent = GORE[g('gore') ?? 3][0]; $('mo-vol').value = g('volume'); $('mo-vol-v').textContent = Math.round(g('volume') * 100) + '%'; $('mo-voice').value = g('voiceVol'); $('mo-voice-v').textContent = Math.round(g('voiceVol') / 1.3 * 100) + '%'; $('mo-mic').value = g('micGain'); $('mo-mic-v').textContent = Math.round(g('micGain') / 1.2 * 100) + '%'; for (const el of this.el.querySelectorAll('[data-opt]')) el.checked = g(el.dataset.opt) !== false; }
  async credits() { const ul = $('mm-voices'); if (ul.childElementCount) return; const { VOICE_CREDITS } = await import('./voicedata.js'); for (const [t, by, lic, url] of VOICE_CREDITS) { const li = document.createElement('li'); li.textContent = `${t}, ${by}, ${lic}, ${url}`; ul.append(li); } }
  open(panel = null) { this.on = true; this.el.classList.add('show'); this.show(panel); if (!this.timer) this.next(true); }
  close() { this.on = false; this.el.classList.remove('show'); clearTimeout(this.timer); this.timer = 0; }
  /** One picture creeps closer for its whole turn, then the next one takes over quickly. */
  async next(first = false) {
    clearTimeout(this.timer); this.timer = setTimeout(() => {}, 0); const s = SCENES[this.i % SCENES.length], im = new Image(); this.i++; im.src = `./menu/${s.id}.jpg`; try { await im.decode(); } catch { if (this.on) this.timer = setTimeout(() => this.next(first), 1500); return; } if (!this.on) { this.timer = 0; return; }
    const a = this.layers[this.top], b = this.layers[1 - this.top]; this.top = 1 - this.top; b.style.backgroundImage = `url(${im.src})`; b.classList.remove('zoom'); b.style.transition = 'none'; b.style.opacity = first ? 1 : 0; b.style.zIndex = 1; a.style.zIndex = 0; void b.offsetWidth; b.classList.add('zoom'); if (!first) { b.style.transition = `opacity ${FADE}ms ease`; b.style.opacity = 1; }
    this.timer = setTimeout(() => this.next(), HOLD);
  }
  async start() { if (this.busy) return; this.busy = true; try { await this.h.onPlay(this.sel); } finally { this.busy = false; } }
}

/** The screen between the menu and a map. */
export const mapLoading = {
  show(id) { const m = MAPS.find((x) => x.id === id); $('maploading').style.backgroundImage = `url(./menu/${m.img})`; $('ml-name').textContent = m.name; this.set(0, 'Loading'); $('maploading').classList.add('show'); },
  set(f, t) { $('ml-bar').style.width = `${Math.round(f * 100)}%`; if (t) $('ml-text').textContent = t; },
  hide() { $('maploading').classList.remove('show'); },
};
