// point.js - pointing at things. Hold the button and the arm stays out while you aim; let go and whoever is with you knows
// which thing you mean: "break that", "go there", "what is this?" are all about the last thing pointed at. Also what the
// people around you can see and count, so that they can answer questions about the place.
import { airFacts } from './airtalk.js';
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => x * x * (3 - 2 * x), _a = V(), _b = V();
const CSS = `#pointer{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;opacity:0;transition:opacity .15s;z-index:3}#pointer.show{opacity:1}#pointer i{position:absolute;left:-17px;top:-17px;width:34px;height:34px;box-sizing:border-box;border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 1px rgba(0,0,0,.45),inset 0 0 0 1px rgba(0,0,0,.35)}#pointer i:after{content:"";position:absolute;left:13px;top:13px;width:4px;height:4px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.5)}#pointer.set i{border-color:#7fe0a0}#pointer span{position:absolute;left:50%;top:22px;transform:translateX(-50%);white-space:nowrap;font:600 12px/1 system-ui,sans-serif;color:#fff;background:rgba(10,12,16,.72);padding:5px 9px;border-radius:7px}body.no-ui #pointer{display:none}`;
const TREE = { birch: 'birch', oak: 'oak', spruce: 'spruce', pine: 'pine', palm: 'palm tree', maple: 'maple', lamp: 'light pole', mast: 'floodlight mast' };

export class Pointer {
  constructor(g) { this.g = g; this.k = 0; this.t = 0; this.out = false; this.held = false; this.T = null; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); this.el = document.createElement('div'); this.el.id = 'pointer'; this.el.innerHTML = '<i></i><span></span>'; document.getElementById('hud').appendChild(this.el); this.lab = this.el.lastChild; }
  can() { const g = this.g; return g.getMode() === 'play' && !g.player.dead && !g.friends.cuffed && !g.vehicles.driving; }
  down() { if (this.held || !this.can()) return; this.held = this.out = true; this.t = 0; this.n = 0; this.T = this.aim(); this.set = false; }
  up() { if (!this.held) return; this.held = false; this.t = 0; if (!this.can()) { this.out = false; this.T = null; return; } this.T = this.aim(); this.set = !!this.T; if (!this.T) { this.g.ui.toast('Nothing there to point at'); this.out = false; return; } this.g.friends.pointed(this.T); }
  /** What is in line with the finger: { type, prop | npc | tree, label, point }. Small things do not have to be hit exactly. */
  aim() {
    const g = this.g, F = g.friends, c = g.tools.cast(160), i = c.hit && c.info; let T = null; if (i) {
      if (i.prop && !i.prop.held) T = { type: 'prop', prop: i.prop, label: F.label(i.prop) }; else if (i.npc && !i.npc.isPlayer) T = { type: 'npc', npc: i.npc, label: F.can(i.npc) ? F.mind(i.npc).name : 'body' }; else if (i.tree) T = { type: 'tree', tree: i.tree, label: TREE[i.tree.k] || (i.tree.K.pole ? 'light pole' : 'tree') };
      if (T) { T.point = c.point.clone(); return T; }
    }
    const o = g.camera.getWorldPosition(V()), d = c.dir, far = c.hit ? c.toi + 0.6 : 45; let best = null, bs = 1e9; const near = (at, r) => { _a.copy(at).sub(o); const l = _a.dot(d); if (l < 0.4 || l > Math.min(far, 45)) return null; const off = _a.addScaledVector(d, -l).length(); const lim = r + 0.015 * l + 0.05; return off < lim ? off / lim : null; };
    for (const p of g.map.props) { if (!p.body.isValid() || p.carBit || p.held) continue; const t = p.body.translation(), s = near(t, p.size ? Math.min(0.5, p.size.length() * 0.3) : 0.2); if (s !== null && s < bs) { bs = s; best = { type: 'prop', prop: p, label: F.label(p), point: V(t.x, t.y, t.z) }; } }
    for (const n of F.all(45)) { const t = F.pos(n), s = near(_b.set(t.x, t.y + (n.alive ? 1 : 0.2), t.z), 0.35); if (s !== null && s < bs) { bs = s; best = { type: 'npc', npc: n, label: F.mind(n).name, point: V(t.x, t.y + 1, t.z) }; } }
    if (best) return best; if (!c.hit) return null; return { type: 'place', label: '', point: c.point.clone(), wall: Math.abs(c.normal.y) < 0.6 };
  }
  /** Where the thing is now. */
  at(T, out) { if (T.prop && T.prop.body.isValid()) return out.copy(T.prop.body.translation()); if (T.npc && this.g.friends.can(T.npc)) { out.copy(this.g.friends.pos(T.npc)); if (T.npc.alive) out.y += 1.1; return out; } return out.copy(T.point); }
  /** Every drawn frame, after the hands of the carry system. */
  frame(dt, playing) {
    const g = this.g; this.t += dt; if (this.held && (this.n += dt) > 0.09) { this.n = 0; if (!this.can()) this.held = this.out = false; else this.T = this.aim(); } if (!this.held && this.out && this.t > 1.1) this.out = false; if (!playing) this.held = this.out = false; if (!this.held && this.t > 5) this.T = null;
    this.k = clamp(this.k + (this.out ? dt * 6.5 : -dt * 5), 0, 1); const T = this.T, cam = g.camera;
    if (this.k > 0 && !g.carry.busy) {
      const A = g.carry.hands()[1], e = ease(this.k), eye = cam.getWorldPosition(V()), f = cam.getWorldDirection(V()), r = V(1, 0, 0).applyQuaternion(cam.quaternion), u = V(0, 1, 0).applyQuaternion(cam.quaternion), yq = g.carry.yawQ(), sh = eye.clone().addScaledVector(V(1, 0, 0).applyQuaternion(yq), -0.2).add(V(0, -0.27, 0)).addScaledVector(V(0, 0, -1).applyQuaternion(yq), -0.06);
      const to = T ? this.at(T, V()) : eye.clone().addScaledVector(f, 6), p = eye.clone().addScaledVector(r, -0.19 + 0.05 * e).addScaledVector(u, -0.36 + 0.20 * e).addScaledVector(f, 0.24 + 0.17 * e), d = to.sub(p); if (d.length() < 0.5) d.copy(f); d.normalize().lerp(f, 0.25).normalize(); d.addScaledVector(u, -0.6 * (1 - e)).normalize();
      A.root.visible = true; A.pose(1); const [a, b] = A.f[3]; a.scale.z = 1.22; a.rotation.x = -(1 - e) * 1.2; b.rotation.x = -(1 - e) * 1.3 - 0.02; A.place(p, u.clone().multiplyScalar(-0.9).addScaledVector(r, 0.42).normalize(), d, sh, r.clone().negate());
    }
    const on = !!T && playing; if (on) { this.at(T, _a).project(cam); const vis = _a.z < 1 && Math.abs(_a.x) < 1.02 && Math.abs(_a.y) < 1.02; this.el.classList.toggle('show', vis); this.el.classList.toggle('set', this.set && !this.held); if (vis) this.el.style.transform = `translate(${((_a.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px,${((0.5 - _a.y * 0.5) * innerHeight).toFixed(1)}px)`; if (this.txt !== T.label) { this.txt = T.label; this.lab.textContent = T.label ? T.label[0].toUpperCase() + T.label.slice(1) : 'Here'; } } else this.el.classList.remove('show');
  }
}

/* ------------------------------------------------ what somebody can see and knows ------------------------------------------------ */
const PLACE = {
  grid: ['the test grid. Orange floor, high walls, one canal', 'Dry and warm. There is never a cloud in here.', 'Around the corner from the canal'],
  yard: ['the scrapyard. Mind your fingers near the shredder', 'Dusty. It smells of oil, but it is dry.', 'In the container behind the crusher'],
  airport: ['the airport. Three terminals, four runways and hills all around', 'Good flying weather, they say.', 'Ten minutes from here. I hear every take-off'],
  harbour: ['the container port. Big cranes, a ship at the quay and a fire boat at the pier', 'A bit of wind off the water, as always.', 'Two streets up from the quay'],
  dish: ['the dish observatory up on the plateau. They listen to the stars here', 'Clear up here. You can see every star at night.', 'In the hut below the dish'],
  polar: ['the polar base. Close the door behind you, please', 'Cold. Then colder. Then snow.', 'In the third bunk on the left'],
  neon: ['the neon district. It never stops raining', 'Rain. Yesterday rain. Tomorrow, let me guess.', 'Up there, behind the pink sign'],
  mall: ['the old mall. Nobody has shopped here for years', 'I would have to look through the hole in the roof.', 'In the back of the old shoe shop'],
  station: ['the underground station. The water got in and never left', 'We are underground. Damp, that is the weather.', 'On platform two, for now'],
  volcano: ['Volcano Island. Stay away from the lava, I mean it', 'Hot, with a little ash.', 'On the side of the island that does not glow'],
  studio: ['a photo studio. Black walls, black floor, and whatever you put in it', 'There is no weather in here, and no light either unless you switch one on.', 'In the middle of nothing'],
  rage: ['the rage room. Gear on, pick a tool, and break something', 'You cannot tell in here. The windows look at a parking lot.', 'Behind the storefront with the big orange letters'],
  city: ['the city. Every door here is open, that is how we are', 'Sunny, with a breeze from the sea.', 'Fourth floor, on Alder Street'],
  waterpark: ['Splash Bay, the water park. No running next to the pools', 'Sunny. Put some cream on.', 'Behind the tall slide'],
};
const WHO = { law: 'police officer', army: 'soldier', medic: 'medic', mask: 'person in a gas mask', crook: 'person I would not lend money to', mafia: 'sort of businessperson', office: 'office worker', worker: 'worker', meme: 'character', old: 'person from another century', zombie: 'zombie', entity: 'thing I do not want to talk about', citizen: 'visitor, like me' };
const SAME = [[/^(tv|television)$/, /tv|television/], [/^(pc|computer)$/, /computer|dimension|imac|\bpc\b/], [/^(fridge|refrigerator)$/, /fridge|refrigerator/], [/^(sofa|couch)$/, /sofa|couch/], [/^(laptop|notebook|ibook)$/, /laptop|ibook/], [/^(washer|washing|laundry)$/, /wash/], [/^(toilet|loo)$/, /toilet/], [/^(xbox|console)$/, /xbox|playstation|ps2|console/], [/^(copier|xerox|printer)$/, /xerox|copier|copy/], [/^(box|crate)$/, /crate|box/], [/^(microwave)$/, /microwave/], [/^(phone)$/, /phone/], [/^(lamp|light)$/, /lamp|light/], [/^(bin|trash)$/, /bin|trash/]];
const stem = (w) => (w.length > 3 ? w.replace(/(sses|xes|ches|shes)$/, (m) => m.slice(0, -2)).replace(/([^s])s$/, '$1') : w);
export const wordsOf = (s) => (s || '').toLowerCase().replace(/[^a-z0-9 -]/g, '').split(' ').filter((w) => w.length > 1 && !/^(the|that|this|thing|over|there|here|with|your|near|from|an|my|of|in|on|at|to|it|by|next|big|small|old|new|please|some|any|one|nearest|closest|around)$/.test(w)).map(stem);
/** How well a thing fits the words for it; 0 is not at all. */
export function fits(p, label, W) {
  let s = 0; const air = p.car && p.car.isAir; for (const w of W) { if (label.includes(w)) { s += 2; continue; } const a = SAME.find(([r]) => r.test(w)); if (a && a[1].test(label)) { s += 2; continue; } if (p.car && (air ? /^(plane|jet|airliner|747|jumbo|helicopter)$/.test(w) && (w !== 'helicopter' || p.car.hover) : /^(car|vehicle|truck|bus|van)$/.test(w) && (/^(car|vehicle)$/.test(w) || label.includes(w)))) s += 2; } return s;
}

/** Everything a character needs to know to talk sense about where they are. */
export function scene(F, n) {
  const g = F.g, m = F.mind(n), now = g.simTime, pl = g.player, p = pl.position, id = g.map.id, L = PLACE[id] || ['a place I am still getting to know', null, 'Not far from here'], sp = F.spot && now - F.spot.t < 30 ? F.spot : null, W = g.weapons.def;
  const dir = (x, z) => { const dx = x - p.x, dz = z - p.z, y = pl.yaw, f = -dx * Math.sin(y) - dz * Math.cos(y), r = dx * Math.cos(y) - dz * Math.sin(y), a = Math.atan2(r, f); return Math.abs(a) < 0.5 ? 'straight ahead of you' : Math.abs(a) > 2.5 ? 'behind you' : a > 0 ? (a < 1.0 ? 'ahead of you, a bit to the right' : 'to your right') : a > -1.0 ? 'ahead of you, a bit to the left' : 'to your left'; };
  const c = {
    now, map: id, place: L[0], weather: L[1], home: L[2], phone: !!g.isMobile, playerName: F.playerName, lore: (m.lore ||= {}), job: m.job || null, hit: null, people: F.all(70).length + 1,
    hold: g.carry.held ? F.label(g.carry.held.prop) : W && !g.carry.busy ? (W.name || W.short || '').toLowerCase() : null, mine: m.gun && F.W[m.gun] ? (F.W[m.gun].name || '').toLowerCase() : n.gun && !n.gunDropped ? 'service weapon' : m.carry || null,
    find(words) { const T = wordsOf(words); if (!T.length) return null; let b = null, bs = -1e9; for (const q of g.map.props) { if (!q.body.isValid() || q.carBit || q === (g.carry.held && g.carry.held.prop)) continue; const l = F.label(q), s = fits(q, l, T); if (!s) continue; const t = q.body.translation(), d = Math.hypot(t.x - p.x, t.z - p.z); if (d > 260) continue; const v = s * 40 - d; if (v > bs) { bs = v; b = { name: l, d: Math.max(1, Math.round(d)), dir: dir(t.x, t.z), at: V(t.x, t.y, t.z) }; } } if (!b && T.some((w) => /^(tree|birch|oak|spruce|pine)$/.test(w)) && g.flora && g.flora.any) { for (const t of g.flora.around(p.x, p.z, 60)) { if (t.K.pole || t.hi < 2) continue; const d = Math.hypot(t.x - p.x, t.z - p.z); if (-d > bs) { bs = -d; b = { name: 'tree', d: Math.round(d), dir: dir(t.x, t.z), at: V(t.x, t.y + 1.5, t.z) }; } } } if (b) c.hit = b.at; return b; },
    count(words) { const T = wordsOf(words); if (!T.length) return null; if (T.some((w) => /^(people|person|human|npc|passenger|visitor|guy|men|women|man|woman)$/.test(w))) return F.all(70).length; if (T.some((w) => /^(friend)$/.test(w))) return F.friends(200).length; if (T.some((w) => /^(zombie)$/.test(w))) return F.all(120, (q) => F.mind(q).who === 'zombie').length; let k = 0; for (const q of g.map.props) if (q.body.isValid() && !q.carBit && fits(q, F.label(q), T) && Math.hypot(q.body.translation().x - p.x, q.body.translation().z - p.z) < 150) k++; return k; },
    look() { let T = sp; if (!T) { const h = g.tools.cast(60), i = h.hit && h.info; if (i && i.prop) T = { type: 'prop', prop: i.prop, label: F.label(i.prop), point: h.point }; else if (i && i.tree) T = { type: 'tree', tree: i.tree, label: i.tree.K.pole ? 'light pole' : TREE[i.tree.k] || 'tree', point: h.point }; else if (i && i.npc && i.npc !== n) T = { type: 'npc', npc: i.npc, point: h.point }; } if (!T || T.type === 'place') return null; if (T.type === 'npc') return F.can(T.npc) ? { person: T.npc === n ? m : F.mind(T.npc), what: F.kindOf(T.npc) } : { name: 'body' }; const d = T.prop && T.prop.dmg; return { name: T.label, broken: !!(d && d.split), at: T.point }; },
    person(q) { if (!F.can(q)) return null; const t = F.pos(q); return { name: F.mind(q).name, what: F.kindOf(q), d: Math.max(1, Math.round(Math.hypot(t.x - p.x, t.z - p.z))), dir: dir(t.x, t.z) }; },
    events: F.events.filter((e) => now - e.t < 240).sort((a, b) => b.t - a.t).map((e) => ({ ...e, ago: now - e.t, near: e.at ? e.at.distanceTo(p) < 40 : true })),
    doing: doing(F, n, m, id), ideas: ideas(id, !!g.isMobile, m),
    isA: (x) => (WHO[m.who] || '').includes(x.split(' ')[0]) || (m.who === 'law' && /police|cop/.test(x)) || (m.who === 'medic' && /doctor|medic/.test(x)) || (m.job || '').toLowerCase().includes(x.split(' ')[0]),
    air: airFacts(F, n, m, dir),
    learn(x, d) { m.lore[x] = d.slice(0, 80); }, setName(s) { F.setName(s); }, answer: (k) => F.plain(k, n),
  }; return c;
}
export const kindName = (who) => WHO[who] || WHO.citizen;
function doing(F, n, m, id) {
  const O = m.order; if (O) { if (O.k === 'follow') return 'Walking around with you. It is nice.'; if (O.k === 'smash') return O.prop ? `Breaking the ${F.label(O.prop)}, as you asked.` : 'Breaking something. You asked for it.'; if (O.k === 'attack') return 'Fighting! Can we talk later?'; if (O.k === 'stay') return 'Waiting, like you told me to.'; if (O.k === 'go') return 'Going where you sent me.'; } if (m.does) return typeof m.does === 'function' ? m.does() : m.does; const L = { airport: ['Waiting for my flight. It is late. Again.', 'Looking for my gate. I have walked past it twice.', 'Watching the planes.'], yard: ['Looking for a spare part. It must be here somewhere.'], harbour: ['Watching the cranes.'], polar: ['Trying to stay warm.'], mall: ['Looking at empty shops.'], waterpark: ['Working on my tan. It is not going well.'], volcano: ['Keeping an eye on the mountain.'], warehouse: ['Looking for aisle seven. I am in aisle two.', 'Counting boxes. I lost count. Twice.', 'Waiting for the next truck.', 'Picking an order: one toaster, forty keyboards.'], station: ['Waiting for a train that will not come.'], neon: ['Getting wet.'], dish: ['Listening. You hear that? Me neither.'] }[id] || ['Standing here, looking around.', 'Talking to you, mostly.', 'Counting tiles. I was at two hundred.']; return L[Math.floor(n.seed * 7919) % L.length] || L[0];
}
function ideas(id, phone, m) {
  const L = ['Point at something and tell me to break it. I am in the mood.', phone ? 'Hold the kick button for a while, then let go at a door. Trust me.' : 'Hold X for a while and let go next to a door. Trust me.', 'Lean a laptop against a wall and stomp on it.', 'Put a brick in the washing machine and stand well back.']; const M = { airport: ['Take one of the planes. The small ones forgive more.', 'Go up in the tower and tell everybody where to go.', 'Put boxes in a cargo plane and take off with them.'], yard: ['Feed a car to the shredder. Start with an ugly one.', 'Take the excavator and flatten something.'], harbour: ['Take the fire boat out.'], volcano: ['Go up to the crater, but not too close.'], waterpark: ['The tall slide. Feet first!'], polar: ['Drive over the snow and look at the tracks.'], dish: ['Climb up to the dish. The view!'] }[id]; void m; return M ? [...M, ...M, ...L] : L;
}
