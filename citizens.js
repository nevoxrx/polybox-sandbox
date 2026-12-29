/**
 * citizens.js - the everyday crowd. Each citizen is one row: a look, the colours it may be given,
 * and a short outfit script naming the Blender pieces to wear. The same person comes out a little
 * different every time (skin, hair and clothes colours follow the seed).
 */

const BRIGHT = ['#c62a2a', '#2552b5', '#2f8f3f', '#e3b72b', '#6b2fa3', '#e86a1a', '#1f9aa8', '#d94f8a'];
const MUTED = ['#5a6270', '#7a3a3a', '#3f5a7a', '#4f6a4a', '#8a7a5a', '#5a4a6a', '#3a3d44', '#a8a49a'];
const EARTH = ['#8a6a4a', '#6a5a3a', '#a07a4a', '#5a6a4a', '#7a4a3a', '#c9b48a'];
const PASTEL = ['#e8a8b8', '#a8c8e8', '#b8dca8', '#f0dca0', '#c8b0e0', '#9fd8d0'];
const DARKS = ['#17181c', '#22252c', '#2b2f3a', '#1f2a3a', '#2a2020'];
const LIGHT = ['#f2f2ee', '#e6e2d6', '#dfe6ec', '#e4ece6'];
const JEANS = ['#2f507f', '#3b5f94', '#26395c', '#4a4f57', '#1f2430', '#6a86ad'];
const CHINO = ['#8a7a5a', '#b8a888', '#5a5040', '#3a3f48', '#6a5f45', '#4a4a3a'];
const LEATHER = ['#4a3020', '#6b4423', '#2a1a12', '#8a5a34'];
const SNEAK = ['#ececec', '#f4f4f4', '#c62a2a', '#2552b5', '#e3b72b', '#3ad0c0'];

/** The spawn menu's citizen folders. */
export const CITIZEN_CATEGORIES = ['Citizens: Street', 'Citizens: Summer', 'Citizens: Winter', 'Citizens: Hobbies', 'Citizens: Work', 'Citizens: Family', 'Citizens: Going Out', 'Citizens: World', 'Citizens: Sport'];
const [STREET, SUMMER, WINTER, HOBBY, WORK, FAMILY, PARTY, WORLD, SPORT] = CITIZEN_CATEGORIES;

export function makeCitizens({ A, darker, person, older }) {
  /** Colour words: #hex, $s shirt, $p pants, $x / $y accents, $h hair, trailing - or + for darker / lighter. */
  const colour = (L, t) => {
    if (!t || t === '.') return undefined;
    let k = 1;
    if (t.endsWith('-')) { k = 0.75; t = t.slice(0, -1); } else if (t.endsWith('+')) { k = 1.35; t = t.slice(0, -1); }
    const c = t[0] === '#' ? t : { $s: L.shirt, $p: L.pants, $x: L.x, $y: L.y, $h: L.hairC, $k: L.skin }[t];
    return k === 1 ? c : darker(c, k);
  };
  const one = (b, part, id, c) => b.put(part, id, { a: c[0] || '#808080', ...(c[1] ? { b: c[1] } : {}), ...(c[2] ? { c: c[2] } : {}) }, { mirror: part.endsWith('R') });
  const DO = {
    h: (b, L, id, ...c) => one(b, 'head', id, c), t: (b, L, id, ...c) => one(b, 'torso', id, c),
    la: (b, L, id, ...c) => one(b, 'foreArmL', id, c), ra: (b, L, id, ...c) => one(b, 'foreArmR', id, c),
    ua: (b, L, id, ...c) => A.pair(b, 'upperArm', id, ...c), fa: (b, L, id, ...c) => A.pair(b, 'foreArm', id, ...c),
    th: (b, L, id, ...c) => A.pair(b, 'thigh', id, ...c), sn: (b, L, id, ...c) => A.pair(b, 'shin', id, ...c),
    hair: (b, L, id, tie) => A.hair(b, id, L.hairC, tie || L.x || '#c62a2a'),
    beard: (b) => A.beard(b), goatee: (b) => A.goatee(b), moustache: (b) => A.moustache(b), longbeard: (b, L) => one(b, 'head', 'beard_long', [L.hairC]),
    cap: (b, L, _, c, d) => A.cap(b, c, d), beanie: (b, L, _, c) => A.beanie(b, c), bucket: (b, L, _, c) => A.bucketHat(b, c), beret: (b, L, _, c) => A.beret(b, c), fedora: (b, L, _, c, d) => A.fedora(b, c, d),
    hood: (b, L) => A.hood(b, L.shirt), kanga: (b, L) => A.kangarooPocket(b, L.shirt), zip: (b, L, _, c) => A.zipper(b, c), stripes: (b, L, _, c) => A.tracksuitStripes(b, c),
    coat: (b, L, _, c) => A.coat(b, c, false), trench: (b, L, _, c) => A.coat(b, c, true), pack: (b, L, _, c) => A.backpack(b, c), satchel: (b, L, _, c) => A.satchel(b, c),
    glasses: (b, L, _, c) => A.glasses(b, c), shades: (b) => A.sunglasses(b), suit: (b, L, _, j, s, t) => A.suit(b, L, j, s, t), collar: (b, L, _, c) => A.collar(b, c), tie: (b, L, _, c) => A.tie(b, c),
    vest: (b, L, _, c) => A.vest(b, c), belt: (b, L, _, c, d) => A.belt(b, c || '#2a1a12', d || '#c9a64a'), boots: (b, L, _, c) => A.boots(b, c, 0.2), tall: (b, L, _, c) => A.boots(b, c, 0.3),
    apron: (b, L, _, c) => A.apron(b, c), overall: (b, L, _, c) => A.overallBib(b, c), chain: (b) => A.goldChain(b), headset: (b, L, _, c) => A.headset(b, c), lanyard: (b, L, _, c) => A.lanyard(b, c),
    puffer: (b, L, _, c, d) => { one(b, 'torso', 'puffer', [c, d || darker(c, 0.6)]); A.pair(b, 'upperArm', 'puffer_sleeve', c); A.pair(b, 'foreArm', 'puffer_fore', c, darker(c, 0.6)); },
    gilet: (b, L, _, c, d) => one(b, 'torso', 'puffer', [c, d || darker(c, 0.6)]),
    jacket: (b, L, _, c, d) => one(b, 'torso', 'open_jacket', [c, d || darker(c, 0.82), L.under || '#e6e2d6']),
    skirt: (b, L, len, c, hem) => A.skirt(b, c, len === '.' ? '' : len, hem || darker(c, 0.8), c === L.pants ? L.skirtTex || null : null),
    robe: (b, L, _, c, hem) => A.robe(b, c, hem || darker(c, 0.8), L.skirtTex || null),
  };
  /** Words whose first argument is a name, not a colour. */
  const NAMED = new Set(['h', 't', 'la', 'ra', 'ua', 'fa', 'th', 'sn', 'skirt']);
  const wear = (b, L, script) => {
    for (const line of script.split(';')) {
      const w = line.trim().split(/\s+/);
      if (!w[0]) continue;
      const f = DO[w[0]];
      if (!f) throw new Error(`citizen outfit: unknown word ${w[0]}`);
      if (w[0] === 'hair') f(b, L, w[1], colour(L, w[2]));
      else if (NAMED.has(w[0])) f(b, L, w[1], ...w.slice(2).map((t) => colour(L, t)));
      else f(b, L, null, ...w.slice(1).map((t) => colour(L, t)));
    }
  };

  const fill = (tex, L) => tex && tex.replace(/\$[spxy]/g, (t) => colour(L, t));
  const out = [];
  /** o: s / p / x / y colour choices, tex / ptex patterns, f female, old, hc hair colours. */
  const add = (id, name, cat, look, o, script) => out.push({
    id, name, cat, look: { legs: 'long', shoes: '#ececec', ...(o.f ? { female: true, face: o.old ? 'old' : 'lash' } : o.old ? { face: 'old' } : {}), ...look },
    vary: (L, p) => {
      (o.old ? older : person)(L, p);
      if (o.hc) L.hairC = p(o.hc);
      if (o.x) L.x = p(o.x);
      if (o.y) L.y = p(o.y);
      if (o.s) L.shirt = p(o.s);
      if (o.p) L.pants = p(o.p);
      if (o.same) L.pants = L.shirt;
      if (o.shoes) L.shoes = Array.isArray(o.shoes) ? p(o.shoes) : o.shoes;
      L.under = p(LIGHT);
      const boot = script.match(/(?:rain_boot|tall|boots) ([^\s;]+)/);
      if (boot) L.shoes = colour(L, boot[1]);
      if (o.tex) L.shirtTex = fill(o.tex, L);
      if (o.ptex) L.pantsTex = fill(o.ptex, L);
      if (o.stex) L.skirtTex = fill(o.stex, L);
    },
    fn: (b, L) => wear(b, L, script),
  });
  const LS = { sleeves: 'long' }, SH = { legs: 'shorts' }, NS = { sleeves: 'none' };
  const GOWN = { gown: true, legs: 'shorts' };

  // ---------------------------------------------------------------- the second crowd
  add('cu_mullet', 'Mullet & Denim', STREET, { sleeves: 'none' }, { s: ['#3b5f94', '#22252c'], p: JEANS, x: BRIGHT }, 'hair spiky; jacket $s; moustache; belt; shades');
  add('cu_rainbow', 'Rainbow Sweater', STREET, { ...LS, cut: 'ribbed' }, { f: 1, s: ['#e86a1a', '#2f8f3f'], tex: 'hstripe|$s|#e3b72b', p: JEANS, shoes: SNEAK }, 'hair curly; h round_glasses #2a1a12 #dfe8ee; t tote_bag #e6dcc4 $s');
  add('cu_busker', 'Street Busker', STREET, { ...LS }, { s: MUTED, p: JEANS, shoes: LEATHER, x: LIGHT }, 'hair wavy; jacket $s; t guitar_back #8a4a24 #3a1c10; h fez $s #e5bf4f; ra hold_mic #8a8f96');
  add('cu_vr', 'Headset Tester', STREET, { ...LS }, { s: MUTED, p: DARKS, shoes: SNEAK, x: ['#f2f2ee', '#22252c'], y: BRIGHT }, 'hair short; hood; kanga; h vr_goggles $x $y');
  add('cu_pizza', 'Pizza Night', STREET, { ...LS }, { s: BRIGHT, p: ['#6a6f78', '#22252c'], shoes: SNEAK }, 'hair dreads; hood; kanga; ra hold_pizza #c62a2a');
  add('cu_commuterf', 'Morning Coffee', STREET, { ...LS }, { f: 1, s: EARTH, p: DARKS, shoes: LEATHER, x: PASTEL }, 'hair wavy; coat $s; t scarf $x $s; ra hold_coffee #17181c $s; satchel #5a4030');
  add('cu_varsity', 'Varsity Jacket', STREET, { ...LS, cut: 'ribbed' }, { s: ['#7a2f2f', '#26395c', '#2f5a3a'], p: JEANS, shoes: SNEAK, x: LIGHT }, 'hair short; jacket $s; t chest_print #f2f2ee; zip #e5bf4f');
  add('cu_vest', 'Tactical Fashion', STREET, { ...LS, shoes: '#17181c' }, { s: DARKS, p: ['#17181c', '#2b2f3a'], x: ['#3a3d44', '#4a4a3a'] }, 'hair buzz; vest $x; th cargo_pocket $p $p-; beanie $x; boots #17181c');
  add('cu_trackf', 'Track Top Girl', STREET, { ...LS, cut: 'ribbed' }, { f: 1, s: BRIGHT, same: 1, y: LIGHT, shoes: SNEAK }, 'hair ponytail; stripes $y; zip $y; h earrings');
  add('cu_flowerwoman', 'Bouquet Bearer', STREET, { ...LS }, { f: 1, s: PASTEL, p: JEANS, x: ['#d94f8a', '#e86a1a', '#6b2fa3'], y: ['#f0dca0', '#e8a8b8'] }, 'hair long; ra hold_flowers $x $y; h earrings; satchel #5a4030');
  add('cu_flowerman', 'Date Night', STREET, { ...LS, cut: 'buttoned tucked' }, { s: ['#7a2f3a', '#26395c', '#f2f2ee'], p: DARKS, shoes: LEATHER, x: ['#c62a2a', '#d94f8a'] }, 'hair side; belt; ra hold_flowers $x #f2f2ee; goatee');
  add('cu_tradie', 'Off Duty Builder', STREET, { cut: 'work', shoes: '#8a5a34' }, { s: ['#e8e2d6', '#5a6270'], p: JEANS }, 'hair buzz; t tool_belt #4a3420 #33241a; boots #8a5a34; beard; cap #e3b72b');
  add('cu_bandage', 'Clumsy Guy', STREET, {}, { s: MUTED, p: JEANS, shoes: SNEAK, x: ['#c62a2a'] }, 'hair underbob; h bandage_head #b03028; la arm_cast #2552b5 #c62a2a; t arm_sling #e9e6dc');
  add('cu_crutch', 'Recovering Patient', FAMILY, { ...GOWN, shoes: '#dfe6ec' }, { old: 1, s: ['#bfe0da', '#c8d8ea'], same: 1, tex: 'polka|$s|#f4f8fa', stex: 'polka|$s|#f4f8fa' }, 'hair sides; skirt . $s; ra hold_cane #8a8f96 #22252c; la arm_cast #22252c #c62a2a');
  add('cu_influencer', 'Vlogger', STREET, { cut: 'plain' }, { f: 1, s: ['#f2f2ee', '#e8a8b8'], p: ['#22252c', '#f2f2ee'], x: PASTEL }, 'hair long; h cat_ears $x #f2f2ee; la hold_phone #f2f2ee; h earrings; t tote_bag #f2f2ee $x');
  add('cu_oldpunk', 'Ageing Punk', STREET, { ...LS, shoes: '#17181c' }, { old: 1, s: ['#22252c', '#4a1a2a'], p: JEANS, x: ['#c62a2a', '#2f8f3f', '#d94f8a'] }, 'h hair_mohawk $x; jacket #17181c; t spikes #9aa0a6; boots #17181c; goatee');
  add('cu_signman', 'Sandwich Board Man', STREET, { ...LS, cut: 'buttoned', shoes: '#2a2018' }, { s: LIGHT, p: DARKS, x: ['#f2efe4', '#e3b72b'], y: ['#c62a2a', '#17181c'] }, 'hair sides; t sandwich_board $x $y; h flat_cap $p $p-; moustache');
  add('cu_protester', 'Flag Waver', STREET, {}, { s: BRIGHT, p: JEANS, shoes: SNEAK, x: BRIGHT, y: BRIGHT }, 'hair curly; ra hold_flag $x $y; h bandana_head $x; pack $p');

  add('cu_snorkel', 'Snorkeler', SUMMER, { ...SH, ...NS, cut: 'plain thin' }, { s: ['#1f9aa8', '#e86a1a'], p: BRIGHT }, 'hair short; h dive_mask #22252c #8fd3ff; zip #22252c');
  add('cu_lei', 'Island Holiday', SUMMER, { ...SH }, { s: ['#1f9aa8', '#e86a1a', '#d94f8a'], tex: 'floral|$s|#f2f2ee', p: LIGHT, x: ['#d94f8a', '#e86a1a'], y: ['#e3b72b', '#f2f2ee'] }, 'hair side; t flower_garland $x $y; shades; h straw_hat #e6d3a0 $x');
  add('cu_leif', 'Island Dancer', SUMMER, { ...GOWN, ...NS, shoes: '#8a5a34' }, { f: 1, s: ['#c62a2a', '#1f9aa8'], p: ['#8a9a4a', '#c9a86a'], x: ['#d94f8a', '#e86a1a'], y: ['#f2f2ee', '#e3b72b'] }, 'hair long; t flower_garland $x $y; h flower_crown $x $y; skirt . $p');
  add('cu_iceseller', 'Ice Cream Seller', SUMMER, { cut: 'buttoned' }, { s: ['#f2f2ee'], tex: 'vstripe|#f2f2ee|#e8a8b8', p: LIGHT, x: PASTEL }, 'hair sides; t apron_waist $x; h chef_hat #f2f2ee; ra hold_icecream $x #f0dca0; t bow_tie $x');
  add('cu_volleyball', 'Beach Volleyball', SUMMER, { ...NS, ...SH }, { f: 1, s: BRIGHT, p: DARKS, x: ['#f0dca0'] }, 'hair ponytail; h sun_visor $s; ra hold_ball #f2f2ee #2552b5');
  add('cu_fisherman2', 'Lake Angler', SUMMER, { cut: 'work', shoes: '#4a5a3a' }, { s: ['#7a8a6a', '#a89a7a'], p: CHINO, x: ['#6a7a4a', '#8a7a5a'] }, 'hair sides; bucket $x; vest $x; ra hold_rod #2f5a4a #c62a2a; sn rain_boot #3a4a34 #22281f; beard');
  add('cu_fisherboy', 'Pond Fisher', SUMMER, { ...SH }, { s: PASTEL, p: JEANS, x: ['#e6d3a0'], tex: 'hstripe|$s|#ffffff' }, 'hair short; h straw_hat $x #c62a2a; ra hold_rod #8a5a34 #e86a1a');
  add('cu_picnicman', 'Picnic Planner', SUMMER, { ...SH, cut: 'buttoned' }, { s: ['#c62a2a', '#2552b5'], tex: 'plaid|$s|#ffffff', p: CHINO, shoes: LEATHER }, 'hair curly; h sun_visor #f2f2ee; la hold_shopping #c9a86a #c62a2a; goatee');
  add('cu_birdhat', 'Sunhat Traveller', SUMMER, { ...GOWN }, { f: 1, s: ['#f0dca0', '#a8c8e8'], same: 1, x: ['#c62a2a', '#1f9aa8'] }, 'hair braids; skirt long $s; h sun_hat #e6d3a0 $x; ra hold_suitcase $x $x-');
  add('cu_swimcoach', 'Pool Coach', SUMMER, { ...SH }, { s: ['#c62a2a', '#f2f2ee'], p: ['#c62a2a', '#26395c'], shoes: '#f2f2ee' }, 'hair buzz; t whistle; shades; lanyard #e3b72b; cap $p');
  add('cu_kite', 'Kite Surfer', SUMMER, { ...LS, cut: 'plain thin', shoes: '#22252c' }, { s: ['#17181c', '#1f2a3a'], same: 1, x: BRIGHT }, 'hair wavy; t life_jacket $x #22252c; zip $x; shades');
  add('cu_lemonade', 'Lemonade Stand', SUMMER, { ...GOWN, ...NS }, { f: 1, s: ['#e3b72b', '#f0dca0'], same: 1, tex: 'polka|$s|#ffffff', stex: 'polka|$s|#ffffff' }, 'hair pigtails; skirt mini $s; apron #f2f2ee; ra hold_tray #f0dca0 #e86a1a');

  add('cu_ski2', 'Slope Racer', WINTER, { ...LS, cut: 'plain thin', gloves: '#22252c', shoes: '#22252c' }, { s: BRIGHT, same: 1, x: LIGHT }, 'hair sides; h bike_helmet $x $s; h goggles #22252c #e8a03a; t race_bib $s; zip $x');
  add('cu_iceskate', 'Ice Skater', WINTER, { ...GOWN, ...LS, shoes: '#f2f2ee', gloves: '#f2f2ee' }, { f: 1, s: ['#a8c8e8', '#c8b0e0', '#e8a8b8'], same: 1 }, 'hair bun $x; skirt mini $s; t scarf #f2f2ee $s; h headband $s');
  add('cu_icefish', 'Ice Fisher', WINTER, { ...LS, gloves: '#3a3020', shoes: '#3a3020' }, { s: ['#5a4a32', '#3a4a3a'], p: CHINO, x: ['#c62a2a'] }, 'hair sides; h ushanka #5a4632 #c9b48a; puffer $s; ra hold_rod #22252c #e86a1a; boots #3a3020; longbeard');
  add('cu_snowshovel', 'Path Sweeper', WINTER, { ...LS, gloves: '#22252c' }, { s: ['#2552b5', '#3a4a3a'], p: DARKS, x: BRIGHT }, 'hair sides; puffer $s; beanie $x; ra hold_broom #c9a86a #8a5a34; boots #22252c');
  add('cu_earmuff', 'Ear Muffs', WINTER, { ...LS }, { f: 1, s: PASTEL, p: DARKS, x: ['#f2f2ee', '#e8a8b8'], shoes: LEATHER }, 'hair long; coat $s; h headphones $x $x; t scarf $x $s; boots #6b4423');
  add('cu_blanket', 'Poncho Weather', WINTER, { ...LS }, { s: EARTH, p: JEANS, shoes: LEATHER, x: ['#7a2f2f', '#2f5a4a', '#c98a2a'], y: ['#e6dcc4', '#22252c'] }, 'hair wavy; t poncho $x $y; beanie $y; boots #6b4423');
  add('cu_mountain', 'Mountaineer', WINTER, { ...LS, gloves: '#22252c', shoes: '#3a3020' }, { s: ['#e86a1a', '#c62a2a'], p: DARKS, x: ['#2552b5', '#2f8f3f'] }, 'hair sides; puffer $s; hood; h goggles #22252c #e8a03a; pack $x; boots #3a3020; beard');
  add('cu_hotchoc', 'Hot Chocolate', WINTER, { ...LS, cut: 'ribbed' }, { f: 1, s: ['#7a2f2f', '#2f5a3a', '#f2efe4'], p: JEANS, shoes: LEATHER, x: BRIGHT }, 'hair underlong; h bobble_hat $x #f2f2ee $x; t turtleneck $s; ra hold_coffee #6a4a2e $x; boots #6b4423');
  add('cu_bearcoat', 'Bear Hood', WINTER, { ...LS }, { f: 1, s: ['#8a5a34', '#c9a27a', '#5a4030'], p: DARKS, y: ['#e6cfae'] }, 'h bear_hood $s $y; hood; kanga; boots #5a4030');

  add('cu_painterart', 'Plein Air Painter', HOBBY, { ...LS, cut: 'work' }, { f: 1, s: LIGHT, p: JEANS, x: BRIGHT, y: EARTH }, 'hair curly; beret $x; apron $y; ra hold_paintbrush $x #8a5a34');
  add('cu_sleuth', 'Amateur Sleuth', HOBBY, { ...LS, shoes: '#4a3020' }, { s: ['#8a7a5a', '#6a5a3a'], tex: 'plaid|$s|#e6dcc4', p: CHINO, x: ['#8a7a5a'] }, 'hair sides; trench $x; h deerstalker $x #6a5a3a; la hold_book #7a2f2f #e5bf4f; moustache');
  add('cu_karaoke', 'Karaoke Star', HOBBY, {}, { f: 1, s: ['#d94f8a', '#6b2fa3', '#1f9aa8'], p: ['#22252c'], shoes: '#f2f2ee' }, 'hair wavy; ra hold_mic $s; h earrings; shades; chain');
  add('cu_karaokem', 'Karaoke King', HOBBY, { cut: 'buttoned' }, { s: ['#6b2fa3', '#c62a2a', '#e3b72b'], tex: 'floral|$s|#22252c', p: DARKS, shoes: LEATHER }, 'hair sides; ra hold_mic #e5bf4f; fedora #22252c $s; chain; goatee');
  add('cu_cosplayrobot', 'Cardboard Robot', HOBBY, { ...LS, shoes: '#8a8f96', gloves: '#b98a55' }, { s: ['#8a8f96'], p: ['#6a6f78'], x: ['#c62a2a', '#2552b5'], y: ['#2f8f3f', '#e3b72b'] }, 'h box_robot $x $y; t box_body $x $y');
  add('cu_rocketeer', 'Backyard Rocketeer', HOBBY, { ...LS, shoes: '#6b4423', gloves: '#4a3020' }, { s: ['#8a5a34', '#4a3020'], p: CHINO, x: ['#c62a2a', '#8a8f96', '#2552b5'] }, 'hair sides; jacket $s; t jet_pack $x #4a3020; h goggles #22252c #e8a03a; h bike_helmet $x #22252c; boots #6b4423');
  add('cu_butterfly', 'Butterfly Dancer', HOBBY, { ...GOWN, ...NS }, { f: 1, s: PASTEL, same: 1, x: ['#e86a1a', '#2552b5', '#6b2fa3'], y: ['#e3b72b', '#1f9aa8'] }, 'hair bun $x; skirt mini $s; t butterfly_wings $x $y; h flower_crown $x $y');
  add('cu_archer', 'Archery Club', HOBBY, { ...LS }, { s: ['#2f5a3a', '#7a2f2f'], p: CHINO, shoes: LEATHER, x: LEATHER }, 'hair ponytail; fa vambrace $x #c9a64a; t chest_rig $x $x-; cap $s');
  add('cu_climber', 'Rock Climber', HOBBY, { ...NS }, { s: BRIGHT, p: CHINO, shoes: SNEAK, x: BRIGHT }, 'hair topknot; h bandana_head $x; t tool_belt #22252c $x; h bike_helmet $x #22252c');
  add('cu_astronomer', 'Stargazer', HOBBY, { ...LS, cut: 'ribbed' }, { s: ['#1f2a3a', '#2a1f4a'], tex: 'polka|$s|#f0dca0', p: DARKS, x: DARKS }, 'hair wavy; glasses #2a1a12; h headlamp #22252c; t camera; pack $x');
  add('cu_drummer', 'Garage Drummer', HOBBY, { ...NS }, { s: ['#17181c', '#c62a2a'], p: JEANS, shoes: SNEAK }, 'hair dreads; t chest_print #f2f2ee; h headband #f2f2ee; fa vambrace #17181c #9aa0a6; ra hold_paintbrush #c9a86a #c9a86a');
  add('cu_boardgame', 'Board Game Fan', HOBBY, { ...LS }, { s: ['#2f8f3f', '#6b2fa3'], p: JEANS, shoes: SNEAK, x: ['#c62a2a', '#2552b5'] }, 'hair curly; glasses #17181c; t chest_print #e3b72b; la hold_pizza $x; beard');
  add('cu_radio', 'Radio Amateur', HOBBY, { cut: 'buttoned' }, { old: 1, s: LIGHT, tex: 'checker|$s|#5a6270', p: CHINO, shoes: LEATHER }, 'hair sides; headset #22252c; glasses #2a1a12; t radio #22252c; moustache');
  add('cu_mushroom', 'Mushroom Hunter', HOBBY, { ...LS, shoes: '#4a5a3a' }, { f: 1, s: ['#c98a2a', '#7a4a3a'], tex: 'plaid|$s|#e6dcc4', p: CHINO, x: ['#6a7a4a'] }, 'hair underlong; h flat_cap $x $x-; gilet $x; la hold_shopping #c9a86a #7a4a3a; sn rain_boot #3a5a34 #22281f');
  add('cu_bikerider', 'Mountain Biker', HOBBY, { ...LS, ...SH, gloves: '#22252c', cut: 'plain thin' }, { s: BRIGHT, p: DARKS, x: BRIGHT, tex: 'hivis|$s|#22252c' }, 'hair sides; h bike_helmet $x #22252c; h goggles #22252c #e8a03a; sn kneepads #22252c; pack #22252c');

  add('cu_waitertray', 'Cafe Waiter', WORK, { ...LS, cut: 'buttoned tucked', shoes: '#17181c' }, { s: ['#f2f2ee'], p: ['#17181c'], x: ['#7a2f2f', '#17181c'] }, 'hair side; vest $x; t bow_tie $x; t apron_waist #17181c; ra hold_tray #c62a2a #e3b72b');
  add('cu_waitresstray', 'Diner Waitress', WORK, { ...GOWN, cut: 'buttoned' }, { f: 1, s: ['#e8a8b8', '#a8c8e8', '#b8dca8'], same: 1 }, 'hair bun; skirt . $s; apron #f2f2ee; collar #f2f2ee; ra hold_tray #c62a2a #f2f2ee; h nurse_cap #f2f2ee $s');
  add('cu_pizzaboy', 'Pizza Courier', WORK, { shoes: '#22252c' }, { s: ['#c62a2a', '#2f8f3f'], p: DARKS }, 'hair sides; cap $s; ra hold_pizza $s; t fanny_pack #22252c #c62a2a');
  add('cu_plumber2', 'Pipe Fitter', WORK, { ...LS, shoes: '#4a3020' }, { s: ['#5a6270', '#7a8a9a'], p: ['#2f507f'], x: ['#2f507f'] }, 'hair buzz; overall $x; cap #e86a1a; ra hold_wrench; t tool_belt #4a3420 #33241a; moustache; beard');
  add('cu_mechf', 'Garage Mechanic', WORK, { shoes: '#22252c', gloves: '#3a3d44' }, { f: 1, s: ['#6a6f78', '#22252c'], p: ['#26395c', '#7a2f2f'] }, 'hair underbob; overall $p; h bandana_head #c62a2a; ra hold_wrench; t tool_belt #33241a #22252c');
  add('cu_cleaner', 'Street Sweeper', WORK, { ...LS, gloves: '#22252c', shoes: '#22252c' }, { s: ['#e86a1a', '#c8e03a'], same: 1, tex: 'hivis|$s|#d8dde0' }, 'hair sides; cap $s; ra hold_broom #c9a86a #8a5a34; boots #22252c');
  add('cu_roadworker', 'Road Worker', WORK, { gloves: '#5a4a30', shoes: '#8a5a34' }, { s: ['#e86a1a', '#c8e03a'], tex: 'hivis|$s|#d8dde0', p: ['#26395c', '#3a3f48'] }, 'hair sides; h hard_hat #e3b72b #2b2e33; headset #c62a2a; boots #8a5a34; beard');
  add('cu_archit', 'Architect', WORK, { ...LS, cut: 'buttoned tucked', shoes: '#4a3020' }, { f: 1, s: LIGHT, p: DARKS }, 'hair bob; h hard_hat #f2f2ee #2b2e33; h round_glasses #17181c #dfe8ee; la hold_newspaper; lanyard #2552b5');
  add('cu_engineer', 'Site Engineer', WORK, { ...LS, cut: 'buttoned', shoes: '#8a5a34' }, { s: ['#a8c8e8', '#f2f2ee'], p: CHINO, x: ['#e86a1a'] }, 'hair short; vest $x; h hard_hat #2552b5 #2b2e33; t radio #22252c; boots #8a5a34; goatee');
  add('cu_vet', 'Veterinarian', WORK, { cut: 'plain', shoes: '#f2f2ee' }, { f: 1, s: ['#2f8f7a', '#4a7ab0'], same: 1 }, 'hair ponytail; t stethoscope; lanyard #f2f2ee; t lab_coat #f4f6f6');
  add('cu_dentist', 'Dentist', WORK, { cut: 'plain', gloves: '#a8c8e8', shoes: '#f2f2ee' }, { s: ['#8fd0d8', '#f2f2ee'], p: LIGHT }, 'hair sides; h surgical_mask #a8d8e8; h headlamp #f2f2ee; glasses #22252c; t lab_coat #f4f6f6');
  add('cu_pharmacist', 'Pharmacist', WORK, { ...LS, cut: 'buttoned tucked', shoes: '#22252c' }, { s: PASTEL, p: DARKS }, 'hair side; t lab_coat #f4f6f6; tie #2f8f3f; glasses #22252c; la hold_shopping #f2f2ee #2f8f3f');
  add('cu_banker', 'Bank Teller', WORK, { ...LS, cut: 'buttoned tucked', shoes: '#17181c' }, { f: 1, s: LIGHT, p: DARKS, x: ['#7a2f2f', '#26395c'] }, 'hair bun; vest $x; t neckerchief $x; h round_glasses #17181c #dfe8ee; skirt . $p');
  add('cu_auction', 'Auctioneer', WORK, { ...LS, cut: 'plain', shoes: '#17181c' }, { old: 1, s: ['#3a2a4a', '#2a3a2a'], p: DARKS }, 'hair sides; suit $s #f2f2ee #c9a23a; ra hold_mic #8a8f96; glasses #c9a64a; moustache');
  add('cu_reporter', 'TV Reporter', WORK, { ...LS, cut: 'plain' }, { f: 1, s: ['#c62a2a', '#2552b5', '#1f9aa8'], p: DARKS, shoes: '#17181c' }, 'hair bob; suit $s #f2f2ee $s; ra hold_mic #22252c; lanyard #f2f2ee; h earrings');
  add('cu_cameraman', 'Camera Operator', WORK, { shoes: '#22252c' }, { s: DARKS, p: CHINO }, 'hair short; headset #22252c; t camera; t fanny_pack #22252c #22252c; beard');
  add('cu_hotelier', 'Hotel Porter', WORK, { ...LS, cut: 'buttoned', shoes: '#17181c', gloves: '#f2f2ee' }, { s: ['#8a1d2f', '#26395c'], same: 1 }, 'hair sides; h fez $s #e5bf4f; collar #e5bf4f; belt #17181c; ra hold_suitcase #6b4423 #4a3020');
  add('cu_flight', 'Flight Attendant', WORK, { ...GOWN, ...LS, cut: 'buttoned', shoes: '#17181c' }, { f: 1, s: ['#26395c', '#7a2f3a', '#1f5a5a'], same: 1, x: ['#c62a2a', '#e3b72b'] }, 'hair bun; skirt . $s; t neckerchief $x; beret $s; ra hold_suitcase #22252c #3a3d44');
  add('cu_traincond', 'Train Conductor', WORK, { ...LS, cut: 'plain', shoes: '#17181c' }, { s: ['#26395c', '#1f3a2a'], same: 1 }, 'hair sides; suit $s #f2f2ee #c62a2a; h police_cap $s #17181c #e5bf4f; t whistle; moustache');
  add('cu_chimney', 'Chimney Sweep', WORK, { ...LS, cut: 'buttoned', shoes: '#17181c', gloves: '#22252c' }, { s: ['#2b2b2e'], same: 1 }, 'hair sides; h top_hat #17181c #3a3d44; ra hold_broom #17181c #5a4030; t neckerchief #c62a2a');
  add('cu_blacksmith', 'Blacksmith', WORK, { ...NS, shoes: '#3a2616', gloves: '#5a3a22' }, { s: ['#8a7a5a', '#5a4a3a'], p: ['#3a3020'] }, 'hair sides; apron #4a2e1c; fa vambrace #4a3020 #9aa0a6; boots #3a2616; longbeard');
  add('cu_candlebaker', 'Pastry Chef', WORK, { ...LS, shoes: '#22252c' }, { f: 1, s: ['#f2f2ee', '#e8a8b8'], p: LIGHT }, 'hair underbob; t chef_front $s #22252c; h chef_hat #f2f2ee; ra hold_tray #e8a8b8 #f0dca0');
  add('cu_glazier', 'House Painter', WORK, { shoes: '#e6e2d6' }, { s: ['#f2f2ee'], same: 1, x: BRIGHT }, 'hair sides; overall #f2f2ee; h cap_back #f2f2ee $x; ra hold_paintbrush $x #c9a86a; h surgical_mask #f2f2ee');
  add('cu_farmhand', 'Farm Hand', WORK, { ...LS, shoes: '#6b4423' }, { s: ['#c62a2a', '#2f8f3f'], tex: 'plaid|$s|#f2f2ee', p: ['#3b5f94'] }, 'hair sides; overall $p; h straw_hat #e0c070 #7a2f2f; ra hold_broom #c9a86a #8a5a34; sn rain_boot #3a5a34 #22281f');
  add('cu_ricefarmer', 'Paddy Farmer', WORK, { ...LS }, { s: ['#26395c', '#5a4a6a', '#3a5a4a'], p: DARKS, shoes: '#3a3020' }, 'hair sides; h cone_straw #d9c088 #7a2f2f; belt #3a2616; sn rain_boot #22252c #17181c');
  add('cu_lumber', 'Lumberjack', WORK, { ...LS, shoes: '#6b4423', gloves: '#8a6a3a' }, { s: ['#c62a2a', '#2f5a3a'], tex: 'plaid|$s|#17181c', p: JEANS }, 'hair sides; beanie $s-; t suspenders #2a1a12; boots #6b4423; beard; longbeard');
  add('cu_testdummy', 'Safety Tester', WORK, { ...LS, shoes: '#22252c', gloves: '#e3b72b' }, { s: ['#e3b72b'], same: 1 }, 'h moto_helmet #e3b72b #22252c; t race_bib #17181c; sn kneepads #22252c; zip #22252c');

  add('cu_grannyknit', 'Knitting Grandma', FAMILY, { ...GOWN, ...LS, cut: 'ribbed', shoes: '#5a4030' }, { f: 1, old: 1, s: PASTEL, p: EARTH, x: BRIGHT }, 'hair bun; skirt long $p; h round_glasses #c9a64a #dfe8ee; t scarf $x $s; la hold_shopping $x #f2f2ee');
  add('cu_grandpafish', 'Fishing Grandpa', FAMILY, { ...LS, cut: 'work' }, { old: 1, s: ['#7a8a6a', '#6a7a8a'], tex: 'plaid|$s|#e6dcc4', p: CHINO, shoes: LEATHER }, 'hair sides; bucket #8a7a5a; vest #6a7a4a; ra hold_rod #3a2616 #c62a2a; beard; moustache');
  add('cu_grandpapjs', 'Pyjama Grandpa', FAMILY, { ...LS, cut: 'buttoned', shoes: '#7a2f2f' }, { old: 1, s: ['#a8c8e8', '#c8d8c0'], same: 1, tex: 'vstripe|$s|#f2f2ee', ptex: 'vstripe|$s|#f2f2ee' }, 'hair sides; ra hold_cane #5a3a22 #3a2616; la hold_newspaper; moustache');
  add('cu_mumpram', 'School Run Mum', FAMILY, { ...LS }, { f: 1, s: ['#c98a2a', '#2f5a4a'], p: JEANS, shoes: SNEAK, x: BRIGHT }, 'hair ponytail; gilet $s; pack $x; ra hold_coffee #17181c $x; la hold_phone #22252c');
  add('cu_daddance', 'Dad at the Barbecue', FAMILY, { ...SH }, { s: ['#f2f2ee', '#a8c8e8'], p: CHINO, shoes: SNEAK, x: ['#c62a2a', '#22252c'] }, 'hair sides; apron $x; t fanny_pack #22252c #22252c; ra hold_tray #c62a2a #e3b72b; moustache; h sun_visor $x');
  add('cu_twins', 'Matching Twin', FAMILY, { cut: 'ribbed' }, { f: 1, s: ['#c62a2a'], tex: 'hstripe|#c62a2a|#f2f2ee', p: ['#26395c'], shoes: '#f2f2ee' }, 'hair pigtails; h hair_bow #c62a2a #f2f2ee; overall #26395c');
  add('cu_unclecard', 'Card Trick Uncle', FAMILY, { ...LS, cut: 'buttoned tucked' }, { s: ['#6b2fa3', '#7a2f2f'], p: DARKS, shoes: LEATHER }, 'hair sides; vest #22252c; t bow_tie #e3b72b; h top_hat #22252c $s; goatee; moustache');
  add('cu_auntparty', 'Glamorous Aunt', FAMILY, { ...GOWN, ...LS, cut: 'plain' }, { f: 1, old: 1, s: ['#6b2fa3', '#1f9aa8', '#c62a5a'], same: 1, tex: 'camo|$s|#22252c' }, 'hair curly; skirt . $s; shades; chain; h earrings; satchel #17181c');
  add('cu_cousin', 'Quiet Cousin', FAMILY, { ...LS }, { s: DARKS, same: 1, shoes: SNEAK, x: BRIGHT }, 'hair short; h hood_up $s; kanga; h headphones $x #22252c; la hold_phone #22252c');
  add('cu_campdad', 'Camping Dad', FAMILY, { ...LS, cut: 'work', shoes: '#6b4423' }, { s: ['#7a2f2f', '#2f5a3a'], tex: 'plaid|$s|#22252c', p: CHINO, x: ['#e86a1a', '#2f8f3f'] }, 'hair sides; h headlamp #22252c; pack $x; t yoga_mat $x $x-; boots #6b4423; beard');
  add('cu_frogkid', 'Frog Hood Teen', FAMILY, { ...LS }, { f: 1, s: ['#4a9a3a', '#7ac04a'], p: DARKS, y: ['#2f6a2a'] }, 'h frog_hood $s $y; kanga; sn rain_boot #e3b72b #c98a2a');
  add('cu_lampparty', 'Lampshade Guy', PARTY, { ...LS, cut: 'buttoned tucked' }, { s: ['#f2f2ee', '#a8c8e8'], p: DARKS, shoes: LEATHER, x: ['#f0dca0', '#c62a2a', '#e6cfae'] }, 'h lampshade $x #c9a64a; t bow_tie #c62a2a; belt; ra hold_balloon #e3b72b');

  add('cu_magician', 'Stage Magician', PARTY, { ...LS, cut: 'plain', shoes: '#17181c', gloves: '#f2f2ee' }, { s: ['#17181c'], same: 1, x: ['#c62a2a', '#6b2fa3'] }, 'hair sides; suit #17181c #f2f2ee $x; h top_hat #17181c $x; t cape #17181c $x; goatee; moustache');
  add('cu_opera', 'Opera Singer', PARTY, { ...GOWN, ...NS, cut: 'plain', gloves: '#f2f2ee' }, { f: 1, s: ['#8a1d2f', '#1f3a6a', '#2f5a3a'], same: 1 }, 'hair bun #e5bf4f; robe $s; t neckerchief #f2f2ee; h earrings; chain');
  add('cu_quizhost', 'Quiz Host', PARTY, { ...LS, cut: 'plain', shoes: '#17181c' }, { s: ['#c62a5a', '#1f9aa8', '#e86a1a'], p: DARKS }, 'hair side; suit $s #f2f2ee #17181c; t bow_tie #17181c; ra hold_mic #e5bf4f');
  add('cu_newyear', 'New Year Guest', PARTY, { ...LS, cut: 'buttoned tucked' }, { s: DARKS, p: DARKS, x: ['#e5bf4f', '#c8ccd2'], shoes: LEATHER }, 'hair side; h party_hat $x #f2f2ee; h pixel_shades; ra hold_tray $x #f2f2ee; t sash $x #f2f2ee');
  add('cu_masquerade', 'Masquerade Guest', PARTY, { ...GOWN, ...LS, cut: 'plain' }, { f: 1, s: ['#4a1a5a', '#1a3a4a', '#5a1a2a'], same: 1, x: ['#e5bf4f'] }, 'hair bun $x; robe $s; h eye_mask $x; h earrings; t cape $s #e5bf4f');
  add('cu_bunnyears', 'Costume Party Cat', PARTY, { ...LS }, { f: 1, s: DARKS, same: 1, x: ['#22252c', '#f2f2ee'], y: ['#e8a8b8'] }, 'hair wavy; h cat_ears $x $y; t bow_tie $y; h earrings');
  add('cu_bestman', 'Best Man', PARTY, { ...LS, cut: 'plain', shoes: '#4a3020' }, { s: ['#5a7a9a', '#6a6f78', '#a89a7a'], same: 1, x: PASTEL }, 'hair short; suit $s #f2f2ee $x; ra hold_flowers $x #f2f2ee; beard');
  add('cu_bride', 'Bride', PARTY, { ...GOWN, ...LS, cut: 'plain', shoes: '#f2f2ee' }, { f: 1, s: ['#f6f4ee'], same: 1 }, 'hair bun #f6f4ee; robe $s; h flower_crown #f2f2ee #e8a8b8; ra hold_flowers #e8a8b8 #f2f2ee; h earrings');
  add('cu_groom', 'Groom', PARTY, { ...LS, cut: 'plain', shoes: '#17181c' }, { s: ['#17181c', '#26395c'], same: 1 }, 'hair side; suit $s #f2f2ee #17181c; t bow_tie #17181c');
  add('cu_prom', 'Prom Queen', PARTY, { ...GOWN, ...NS, cut: 'plain' }, { f: 1, s: ['#d94f8a', '#6b2fa3', '#1f9aa8'], same: 1 }, 'hair long; skirt long $s; h crown #e5bf4f $s; t sash #f2f2ee #e5bf4f; h earrings');
  add('cu_flamenco', 'Flamenco Dancer', PARTY, { ...GOWN, ...LS, cut: 'plain', shoes: '#17181c' }, { f: 1, s: ['#c62a2a', '#17181c'], same: 1, tex: 'polka|$s|#f2f2ee', stex: 'polka|$s|#f2f2ee', x: ['#c62a2a', '#e3b72b'] }, 'hair bun $x; skirt long $s; h hair_bow $x $x; t hip_wrap $x #17181c; h earrings');

  // ---------------------------------------------------------------- around the world
  add('cw_sombrero', 'Fiesta Musician', WORLD, { ...LS, cut: 'buttoned', shoes: '#17181c' }, { s: ['#17181c', '#7a2f2f', '#f2f2ee'], same: 1, x: ['#d9b46a', '#c62a2a', '#17181c'], y: ['#f2f2ee', '#e5bf4f'] }, 'hair sides; h sombrero $x $y; t guitar_back #c98a4a #4a2616; t bow_tie #c62a2a; belt; moustache');
  add('cw_poncho', 'Desert Rider', WORLD, { ...LS, shoes: '#6b4423' }, { s: LIGHT, p: CHINO, x: ['#7a6a4a', '#c62a2a', '#2f5a4a'], y: ['#e6dcc4', '#e3b72b'] }, 'hair sides; h sombrero #c9a86a $x; t poncho $x $y; boots #6b4423; beard');
  add('cw_ponchof', 'Highland Weaver', WORLD, { ...GOWN, ...LS }, { f: 1, s: LIGHT, p: ['#22252c', '#7a2f2f', '#26395c'], x: ['#c62a2a', '#d94f8a', '#1f9aa8'], y: ['#e3b72b', '#f2f2ee'] }, 'hair braids; fedora #5a4030 $x; t poncho $x $y; skirt long $p');
  add('cw_fez', 'Bazaar Merchant', WORLD, { ...LS, cut: 'buttoned', shoes: '#4a3020' }, { s: ['#f2efe4', '#a8c8e8'], p: CHINO, x: ['#8a1d2f'], y: ['#26395c', '#5a3a1a'] }, 'hair sides; h fez $x #17181c; vest $y; t sash $x #e5bf4f; moustache; goatee');
  add('cw_kimono', 'Kimono', WORLD, { ...GOWN, ...LS, cut: 'plain', shoes: '#f2f2ee' }, { f: 1, s: ['#c62a5a', '#26395c', '#6b2fa3', '#2f5a4a'], same: 1, tex: 'floral|$s|#f2efe4', stex: 'floral|$s|#f2efe4', x: ['#e3b72b', '#c62a2a', '#f2f2ee'] }, 'hair bun $x; robe $s; t hip_wrap $x $x-; h flower_crown $x #f2f2ee');
  add('cw_yukata', 'Summer Yukata', WORLD, { ...GOWN, ...LS, cut: 'plain', shoes: '#8a5a34' }, { s: ['#26395c', '#3a3f48', '#5a6a4a'], same: 1, stex: 'vstripe|$s|#e6e2d6', tex: 'vstripe|$s|#e6e2d6' }, 'hair topknot; robe $s; t hip_wrap #17181c #3a3d44');
  add('cw_hanbok', 'Hanbok', WORLD, { ...GOWN, ...LS, cut: 'plain', shoes: '#f2f2ee' }, { f: 1, s: PASTEL, p: ['#c62a5a', '#26395c', '#2f8f7a'], x: ['#c62a2a', '#6b2fa3'] }, 'hair braids; skirt long $p; collar #f2f2ee; t neckerchief $x; h hair_bow $x $x');
  add('cw_sari2', 'Everyday Sari', WORLD, { ...GOWN, cut: 'plain', shoes: '#8a5a34' }, { f: 1, s: ['#1f9aa8', '#e86a1a', '#2f8f3f', '#6b2fa3'], same: 1, x: ['#e3b72b', '#c62a2a'] }, 'hair braids; skirt long $s $x; t sash $s+ $x; h earrings; chain');
  add('cw_sherwani', 'Festival Kurta', WORLD, { ...GOWN, ...LS, cut: 'buttoned', shoes: '#c9a64a' }, { s: ['#f2efe4', '#7a2f3a', '#26395c', '#c98a2a'], p: LIGHT, x: ['#c62a2a', '#e86a1a', '#6b2fa3'] }, 'h turban $x $x-; skirt . $s; t scarf $x #e5bf4f; moustache; beard');
  add('cw_kilt', 'Kilt', WORLD, { ...GOWN, ...LS, cut: 'buttoned tucked', shoes: '#17181c' }, { s: ['#f2f2ee', '#5a6270'], p: ['#2f5a3a', '#7a2f2f', '#26395c'], stex: 'plaid|$p|#e6dcc4' }, 'hair sides; skirt . $p; sn sock_guard #f2efe4 $p; vest #22252c; t fanny_pack #5a4030 #17181c; beret $p; beard');
  add('cw_bavarian', 'Alpine Festival', WORLD, { ...SH, cut: 'buttoned', ...LS, shoes: '#4a3020' }, { s: ['#c62a2a', '#2552b5', '#2f8f3f'], tex: 'checker|$s|#f2f2ee', p: ['#6b4423'] }, 'hair sides; t suspenders #6b4423; fedora #2f5a3a #e5bf4f; sn sock_guard #f2efe4 #2f5a3a; ra hold_tray #e3b72b #e3b72b; moustache');
  add('cw_dirndl', 'Alpine Dress', WORLD, { ...GOWN, cut: 'plain', shoes: '#17181c' }, { f: 1, s: ['#f2f2ee'], p: ['#2f5a3a', '#7a2f3a', '#26395c'], x: PASTEL }, 'hair braids; vest $p; skirt . $p; t apron_waist $x; h flower_crown #f2f2ee $x');
  add('cw_boubou', 'Bright Boubou', WORLD, { ...GOWN, ...LS, cut: 'plain', shoes: '#8a5a34' }, { s: ['#1f9aa8', '#e3b72b', '#6b2fa3', '#f2f2ee'], same: 1, stex: 'floral|$s|#e5bf4f', tex: 'floral|$s|#e5bf4f', x: ['#e5bf4f', '#c62a2a'] }, 'robe $s $x; h fez $s $x; chain; goatee');
  add('cw_headwrap', 'Wax Print Dress', WORLD, { ...GOWN, cut: 'plain', shoes: '#8a5a34' }, { f: 1, s: ['#e86a1a', '#2f8f3f', '#2552b5'], same: 1, stex: 'floral|$s|#e3b72b', tex: 'floral|$s|#e3b72b' }, 'h turban $s #e3b72b; skirt long $s; h earrings; chain; la hold_shopping #c9a86a $s');
  add('cw_nomad', 'Desert Nomad', WORLD, { ...GOWN, ...LS, cut: 'plain', shoes: '#8a5a34' }, { s: ['#26395c', '#e6dcc4', '#5a4a3a'], same: 1, x: ['#26395c', '#17181c', '#f2efe4'] }, 'robe $s; h turban $x $x-; h bandana_face $x; belt #6b4423; satchel #6b4423');
  add('cw_thobe', 'White Thobe', WORLD, { ...GOWN, ...LS, cut: 'buttoned', shoes: '#8a5a34' }, { s: ['#f6f4ee', '#dfe6ec', '#e6dcc4'], same: 1, x: ['#c62a2a', '#f2f2ee'] }, 'robe $s; h hijab $x #17181c; beard; moustache; shades');
  add('cw_steppe', 'Steppe Herder', WORLD, { ...GOWN, ...LS, cut: 'plain', shoes: '#4a3020', gloves: '#4a3020' }, { s: ['#26395c', '#7a2f2f', '#6b4423'], same: 1, x: ['#e3b72b', '#e86a1a'] }, 'hair sides; robe $s $x; t hip_wrap $x $x-; h ushanka #5a4632 #c9b48a; tall #4a3020; moustache');
  add('cw_nordic', 'Nordic Knit', WORLD, { ...LS, cut: 'ribbed' }, { f: 1, s: ['#26395c', '#7a2f2f', '#3a4a4a'], tex: 'polka|$s|#f2f2ee', p: DARKS, x: ['#f2f2ee'], hc: ['#d9c08a', '#c79a4e'] }, 'hair braids; h bobble_hat $s $x $x; t scarf $x $s; boots #6b4423');
  add('cw_paddy', 'Field Worker', WORLD, { ...LS }, { f: 1, s: ['#d94f8a', '#1f9aa8', '#6b2fa3'], tex: 'plaid|$s|#f2f2ee', p: DARKS, shoes: '#3a3020' }, 'hair underlong; h cone_straw #d9c088 $s; la hold_shopping #c9a86a $s; sn rain_boot #22252c #17181c');
  add('cw_gaucho', 'Ranch Rider', WORLD, { ...LS, cut: 'buttoned', shoes: '#4a3020' }, { s: ['#f2f2ee', '#a8c8e8'], p: ['#22252c', '#5a5040'], x: ['#c62a2a', '#17181c'] }, 'hair sides; beret $x; t neckerchief $x; t hip_wrap $x #e6dcc4; tall #4a3020; moustache');

  // ---------------------------------------------------------------- sport
  add('cs_fencer', 'Fencer', SPORT, { ...LS, cut: 'plain', gloves: '#f2f2ee', shoes: '#f2f2ee' }, { s: ['#f2f2ee'], same: 1 }, 'h goalie_mask #22252c #f2f2ee; zip #c8ccd2; sn sock_guard #f2f2ee #c62a2a');
  add('cs_baseball', 'Baseball Player', SPORT, { cut: 'buttoned tucked', shoes: '#17181c' }, { s: ['#f2f2ee', '#a8a49a'], tex: 'vstripe|$s|#26395c', p: ['#f2f2ee'], x: ['#26395c', '#c62a2a'] }, 'hair sides; cap $x; belt $x #c8ccd2; sn sock_guard $x #f2f2ee; ra hold_ball #f2f2ee #c62a2a');
  add('cs_rugby', 'Rugby Player', SPORT, { ...SH, cut: 'ribbed', shoes: '#17181c' }, { s: BRIGHT, tex: 'hstripe|$s|#f2f2ee', p: LIGHT, x: DARKS }, 'hair buzz; h headband $x; sn sock_guard $s #f2f2ee; ra hold_ball #8a4a24 #f2f2ee; beard');
  add('cs_karate', 'Karate Student', SPORT, { ...LS, cut: 'plain', shoes: '#c9a27a' }, { s: ['#f6f4ee'], same: 1, x: ['#17181c', '#6a3a22', '#2f8f3f', '#e3b72b', '#c62a2a'] }, 'hair short; t hip_wrap $x $x-; h headband $x');
  add('cs_karatef', 'Judo Champion', SPORT, { ...LS, cut: 'plain', shoes: '#c9a27a' }, { f: 1, s: ['#2552b5', '#f6f4ee'], same: 1 }, 'hair ponytail; t hip_wrap #17181c #22252c; t medals');
  add('cs_sumo', 'Heavyweight', SPORT, { ...NS, ...SH, shoes: '#c9a27a' }, { s: ['#26395c', '#7a2f2f'], same: 1 }, 'hair topknot; t hip_wrap $s $s-');
  add('cs_boxf', 'Boxing Champion', SPORT, { ...NS, ...SH, shoes: '#f2f2ee' }, { f: 1, s: ['#c62a2a', '#17181c'], p: ['#c62a2a', '#e3b72b'], x: BRIGHT }, 'hair braids; fa boxing_glove $x $x-; belt #17181c #e5bf4f; t medals');
  add('cs_wrestler', 'Masked Wrestler', SPORT, { ...NS, cut: 'plain', shoes: '#f2f2ee' }, { s: BRIGHT, same: 1, x: ['#e5bf4f', '#c8ccd2'] }, 'h eye_mask $x; h bandana_head $s; t cape $s $x; belt #17181c #e5bf4f; boots $x; sn kneepads $x');
  add('cs_golff', 'Lady Golfer', SPORT, { ...GOWN, cut: 'buttoned tucked', shoes: '#f2f2ee' }, { f: 1, s: PASTEL, p: ['#26395c', '#c62a2a'], stex: 'plaid|$p|#f2f2ee' }, 'hair ponytail; h sun_visor #f2f2ee; skirt mini $p; belt');
  add('cs_cricket', 'Cricketer', SPORT, { ...LS, cut: 'buttoned', shoes: '#f2f2ee', gloves: '#f2f2ee' }, { s: ['#f6f4ee'], same: 1, x: ['#26395c', '#7a2f2f'] }, 'hair sides; h bike_helmet $x #22252c; sn goalie_pad #f2f2ee $x; t turtleneck #f6f4ee');
  add('cs_jockey', 'Jockey', SPORT, { ...LS, cut: 'buttoned', shoes: '#17181c' }, { s: BRIGHT, tex: 'checker|$s|#f2f2ee', p: ['#f2f2ee'], x: BRIGHT }, 'hair sides; h bike_helmet $x $s; h goggles #22252c #dfe8ee; tall #17181c');
  add('cs_racer', 'Racing Driver', SPORT, { ...LS, gloves: '#22252c', shoes: '#22252c', cut: 'plain' }, { s: ['#c62a2a', '#2552b5', '#e86a1a', '#f2f2ee'], same: 1, x: BRIGHT }, 'h moto_helmet $x #22252c; zip #f2f2ee; belt $x #c8ccd2; t chest_band #f2f2ee $x; stripes #f2f2ee');
  add('cs_pitcrew', 'Pit Crew', SPORT, { ...LS, gloves: '#22252c', shoes: '#22252c' }, { s: ['#c62a2a', '#1f9aa8'], same: 1 }, 'hair sides; headset #22252c; cap $s; ra hold_wrench; sn kneepads #22252c; stripes #f2f2ee');
  add('cs_badminton', 'Badminton Player', SPORT, { ...SH }, { f: 1, s: BRIGHT, p: LIGHT, shoes: '#f2f2ee' }, 'hair ponytail; h headband #f2f2ee; ra hold_racket $s #22252c');
  add('cs_hockey', 'Ice Hockey Player', SPORT, { ...LS, cut: 'ribbed', gloves: '#22252c', shoes: '#22252c' }, { s: BRIGHT, tex: 'hstripe|$s|#f2f2ee', p: DARKS }, 'hair sides; h bike_helmet $s #22252c; sn goalie_pad $s #f2f2ee; t chest_print #f2f2ee; beard');
  add('cs_ref2', 'Match Official', SPORT, { ...SH, cut: 'buttoned', shoes: '#17181c' }, { s: ['#c8e03a', '#17181c'], p: ['#17181c'] }, 'hair buzz; t whistle; sn sock_guard #17181c #f2f2ee; la hold_book #e3b72b #c62a2a');
  add('cs_powerlift', 'Powerlifter', SPORT, { ...NS, ...SH, shoes: '#c62a2a' }, { s: DARKS, same: 1 }, 'hair buzz; belt #4a3020 #c8ccd2; sn kneepads #22252c; fa vambrace #22252c #c62a2a; longbeard');
  add('cs_gymnast', 'Gymnast', SPORT, { ...LS, ...SH, cut: 'plain', shoes: '#c9a27a' }, { f: 1, s: ['#c62a5a', '#2552b5', '#6b2fa3'], same: 1 }, 'hair bun $s; t medals; h hair_bow $s #e5bf4f');
  add('cs_orient', 'Trail Runner', SPORT, { ...SH, cut: 'plain thin' }, { s: BRIGHT, p: DARKS, shoes: SNEAK, x: BRIGHT }, 'hair short; h headband $x; t race_bib $x; t fanny_pack $x #22252c; ra hold_newspaper');
  add('cs_mascot', 'Team Mascot', SPORT, { ...LS, cut: 'ribbed', gloves: '#8a5a34', shoes: '#8a5a34' }, { s: ['#8a5a34'], same: 1, x: BRIGHT }, 'h bear_hood #8a5a34 #e6cfae; t scarf $x #f2f2ee; ra hold_flag $x $x');

  // ---------------------------------------------------------------- street
  add('ct_denim', 'Denim Jacket', STREET, { ...LS }, { s: ['#3b5f94', '#2f507f', '#5a7aa8'], p: ['#1f2430', '#3a3f48'], shoes: LEATHER, x: LIGHT }, 'hair short; jacket $s; belt');
  add('ct_bomber', 'Bomber Jacket', STREET, { ...LS, cut: 'ribbed' }, { s: ['#4a5236', '#22252c', '#6a2a2a', '#26395c'], p: JEANS, shoes: SNEAK, x: LIGHT }, 'hair buzz; jacket $s $s-; t rib_hem $s-; goatee');
  add('ct_leather', 'Leather Jacket', STREET, { ...LS, shoes: '#17181c' }, { s: ['#1c1a1a', '#3a2418'], p: ['#1f2430', '#26395c'] }, 'hair side; jacket $s $s-; shades; belt #17181c #c9ccd1');
  add('ct_backcap', 'Backwards Cap', STREET, {}, { s: BRIGHT, p: JEANS, shoes: SNEAK, x: DARKS }, 'hair sides; h cap_back $x; t chest_print $x #f2c81c $s-');
  add('ct_headphones', 'Headphones Guy', STREET, { ...LS, cut: 'ribbed' }, { s: MUTED, p: DARKS, shoes: SNEAK, x: ['#f2f2f2', '#c62a2a', '#17181c'] }, 'hair spiky; kanga; h headphones $x #26282c; la hold_phone #17181c');
  add('ct_phone', 'Phone Scroller', STREET, {}, { f: 1, s: PASTEL, p: JEANS }, 'hair wavy; ra hold_phone #f2f2f2; t tote_bag #e6dcc4 $s-');
  add('ct_hiphop', 'Baggy Tee', STREET, { legs: 'long' }, { s: [...LIGHT, '#17181c'], p: DARKS, shoes: SNEAK, x: BRIGHT }, 'hair dreads #e5bf4f; chain; t chest_print $x #f2f2ee $s-; th cargo_pocket $p+ $p');
  add('ct_cargo', 'Cargo Pants', STREET, { cut: 'work' }, { s: DARKS, p: ['#6a6a4a', '#8a7a5a', '#4a4f44'], shoes: LEATHER }, 'hair buzz; th cargo_pocket $p $p-; belt; beard');
  add('ct_flannelopen', 'Open Flannel', STREET, { ...LS }, { s: ['#9c2f2f', '#2f5a9c', '#3a7a3a', '#c98a2a'], tex: 'plaid|$s|#e8e2d0', p: JEANS, shoes: LEATHER, x: LIGHT }, 'hair curly; belt; goatee; satchel #5a4030');
  add('ct_beanieguy', 'Beanie & Beard', STREET, { ...LS }, { s: EARTH, p: JEANS, shoes: LEATHER, x: MUTED }, 'hair sides; beanie $x; beard; ra hold_coffee #17181c #8a5a34');
  add('ct_skirt', 'Denim Skirt', STREET, { ...GOWN, shoes: '#f4f4f4' }, { f: 1, s: [...PASTEL, ...LIGHT], p: ['#3b5f94', '#2f507f', '#22252c'] }, 'hair ponytail; skirt . $p; t fanny_pack $p- #22252c');
  add('ct_minijacket', 'City Girl', STREET, { ...GOWN, ...LS, shoes: '#17181c' }, { f: 1, s: ['#1c1a1a', '#7a2f4a', '#3b5f94'], p: ['#17181c', '#c62a2a', '#e6e2d6'] }, 'hair wavy; jacket $s; skirt mini $p; h earrings; satchel $s-');
  add('ct_buns', 'Top Knot', STREET, { ...LS }, { s: DARKS, p: DARKS, shoes: ['#17181c'] }, 'hair topknot #17181c; beard; t scarf $s+ $s; h earrings');
  add('ct_afro', 'Retro Afro', STREET, { ...LS, shoes: '#f4f4f4' }, { s: ['#e86a1a', '#e3b72b', '#8a3a26'], p: ['#6a3a22', '#26395c'], tex: 'vstripe|$s|#f0dca0' }, 'hair afro; h round_glasses #e5bf4f #e8c890; belt; chain');
  add('ct_braids', 'Braided Hair', STREET, {}, { f: 1, s: BRIGHT, p: JEANS, x: BRIGHT }, 'hair braids; overall $p; t chest_band $x $x-');
  add('ct_overall', 'Overalls', STREET, {}, { f: 1, s: ['#f2f2ee', '#e3b72b', '#c62a2a'], p: ['#3b5f94', '#5a7aa8'], tex: 'hstripe|$s|#26395c' }, 'hair pigtails; overall $p; satchel #8a5a34');
  add('ct_hipster', 'Hipster', STREET, { ...LS, cut: 'buttoned tucked' }, { s: ['#d9d4c8', '#7a8a6a', '#a85a4a'], p: CHINO, shoes: LEATHER }, 'hair side; h round_glasses #2a1a12 #cfe0ea; t suspenders #6a3a22; moustache; beard');
  add('ct_sportswear', 'Sportswear', STREET, { ...LS, cut: 'ribbed' }, { s: BRIGHT, p: DARKS, shoes: SNEAK }, 'hair buzz; stripes #f2f2f2; zip #f2f2f2; t fanny_pack #17181c');
  add('ct_mesh', 'Basketball Fan', STREET, { ...SH, ...NS }, { s: ['#c62a2a', '#2552b5', '#6b2fa3'], p: DARKS, shoes: SNEAK }, 'hair buzz; h headband $s; t chest_band #f2f2ee $s-; ra hold_ball #d9702a #22252c');
  add('ct_goth', 'Goth', STREET, { ...GOWN, ...LS, skin: '#edddd0', shoes: '#111111' }, { f: 1, s: ['#17161a'], p: ['#17161a', '#2a1a2f'], hc: ['#111013', '#4a1a5a', '#8a1a2a'] }, 'hair long; skirt . $p #6a2f8a; t spikes; h earrings; boots #111111; belt #111111 #c9ccd1');
  add('ct_emo', 'Emo Kid', STREET, { ...LS, shoes: '#17181c' }, { s: ['#22252c'], tex: 'hstripe|#22252c|$x', p: ['#17181c'], x: ['#c62a2a', '#6b2fa3', '#d94f8a'], hc: ['#111013', '#2a1a2f'] }, 'hair side; belt #111111 #c9ccd1; h headphones #22252c $x');
  add('ct_rapper', 'Street Rapper', STREET, { ...LS, cut: 'ribbed', shoes: '#f4f4f4' }, { s: ['#17181c', '#c62a2a', '#f2f2ee'], p: DARKS }, 'hair dreads #e5bf4f; shades; chain; puffer $s; goatee');
  add('ct_artist', 'Street Artist', STREET, { ...LS, cut: 'work' }, { s: LIGHT, p: JEANS, shoes: LEATHER, tex: 'floral|$s|#c62a2a|#2552b5|#e3b72b' }, 'hair curly; beret #26282c; apron #5a6270; goatee');
  add('ct_trench', 'Trench Coat', STREET, { ...LS, shoes: '#2a1a12' }, { s: ['#b89a6a', '#5a5040', '#26282c'], p: DARKS }, 'hair side; trench $s; fedora $s- #17181c; ra hold_umbrella #22252c #8a5a34');
  add('ct_mall', 'Mall Shopper', STREET, {}, { f: 1, s: PASTEL, p: LIGHT, x: ['#d94f8a', '#1f9aa8', '#c62a2a'] }, 'hair bob; shades; la hold_shopping $x #f2f2ee; ra hold_shopping #f2f2ee $x; h earrings');
  add('ct_longhair', 'Metalhead', STREET, { cut: 'work', shoes: '#17181c' }, { s: ['#17181c'], p: JEANS, x: ['#c62a2a', '#c9ccd1', '#e86a1a'] }, 'hair long; longbeard; t chest_print #22252c $x $x-; t spikes; belt #111111 #c9ccd1');
  add('ct_hijab', 'Hijab & Coat', STREET, { ...LS, shoes: '#5a4030' }, { f: 1, s: ['#b8a888', '#5a6270', '#7a4a5a', '#3f5a5a'], p: DARKS, x: [...PASTEL, '#22252c', '#8a2f4a'] }, 'h hijab $x $x-; trench $s; satchel $s-');
  add('ct_hijabdress', 'Hijab & Dress', STREET, { ...GOWN, ...LS, cut: 'plain', shoes: '#4a3a30' }, { f: 1, s: ['#2f5a6a', '#6a3a5a', '#4a5a3a', '#3a3a5a'], same: 1, x: LIGHT }, 'h hijab $x $s; robe $s; la hold_phone #22252c');
  add('ct_turban', 'Turban & Shirt', STREET, { ...LS, cut: 'buttoned tucked' }, { s: LIGHT, p: CHINO, shoes: LEATHER, x: ['#e86a1a', '#2552b5', '#8a1d2f', '#1f5a4a'] }, 'h turban $x; longbeard; moustache; belt');
  add('ct_sari', 'Festive Sari', STREET, { ...GOWN, cut: 'plain', shoes: '#c9a23a' }, { f: 1, s: ['#c62a5a', '#1f7a6a', '#d98a1a', '#5a2a8a'], same: 1, stex: 'polka|$s|#e5bf4f' }, 'hair bun #e5bf4f; robe $s #e5bf4f; t sash #e5bf4f $s; h earrings; chain');

  // ---------------------------------------------------------------- summer
  add('ct_sunhat', 'Sun Hat', SUMMER, { ...GOWN, ...NS, shoes: '#c9a46a' }, { f: 1, s: PASTEL, same: 1, stex: 'polka|$s|#ffffff', tex: 'polka|$s|#ffffff', x: BRIGHT }, 'hair underlong; h sun_hat #e6d3a0 $x; skirt . $p; t tote_bag #e6dcc4 $x');
  add('ct_lifeshorts', 'Beach Shorts', SUMMER, { ...SH, ...NS, shoes: '#e3b72b' }, { s: LIGHT, p: BRIGHT, ptex: 'floral|$p|#ffffff|#ffe14a|#2a5a2a' }, 'hair spiky; shades; ra hold_ball #f2f2ee #c62a2a');
  add('ct_sundress2', 'Polka Dress', SUMMER, { ...GOWN, shoes: '#f4f4f4' }, { f: 1, s: ['#c62a2a', '#22252c', '#2552b5'], same: 1, tex: 'polka|$s|#ffffff', stex: 'polka|$s|#ffffff' }, 'hair bob; skirt . $p; h hair_bow $s #ffffff; belt #f2f2ee #f2f2ee');
  add('ct_icecream', 'Ice Cream Lover', SUMMER, { ...SH }, { s: PASTEL, p: CHINO, x: ['#f0a8b8', '#7a4a2a', '#b8e0b0'], y: ['#fff0c8', '#c8783a'] }, 'hair sides; bucket $s-; ra hold_icecream $x $y');
  add('ct_visor', 'Tennis Player', SUMMER, { ...GOWN, ...NS, shoes: '#f4f4f4' }, { f: 1, s: ['#f4f4f0'], p: ['#f4f4f0', '#a8c8e8', '#f0c0d0'] }, 'hair ponytail; h sun_visor #f4f4f0 $p-; skirt mini $p; ra hold_racket #c62a2a #22252c');
  add('ct_polo', 'Polo & Shorts', SUMMER, { ...SH, cut: 'buttoned', shoes: '#f0ece0' }, { s: [...BRIGHT, ...PASTEL], p: CHINO }, 'hair side; shades; belt; la hold_phone #22252c');
  add('ct_hawaii', 'Hawaiian Shirt', SUMMER, { ...SH, cut: 'buttoned', shoes: '#8a6a4a' }, { s: ['#1f7ac0', '#d94f3a', '#2a9a6a', '#22252c'], tex: 'floral|$s|#ffffff|#ff8ab0|#f2c81c', p: CHINO }, 'hair sides; h straw_hat #d9b45c #8a3a26; t camera #1c1d20; moustache');
  add('ct_roller', 'Roller Skater', SUMMER, { ...SH, ...NS, shoes: '#f2f2f2' }, { f: 1, s: ['#ff8ac0', '#8ae0e0', '#f2e04a'], p: ['#6b2fa3', '#e86a1a', '#1f9aa8'] }, 'hair pigtails; h headband $p; sn kneepads #22252c #3a3d42; t fanny_pack $p #22252c; sn sock_guard #f2f2ee $p');
  add('ct_blouse', 'Summer Blouse', SUMMER, { shoes: '#d9b45c' }, { f: 1, s: PASTEL, tex: 'floral|$s|#ffffff|#ffffff|#e3b72b', p: LIGHT }, 'hair wavy; h sun_hat #f0e6cc $s-; h round_glasses #e5bf4f #6a5a4a');
  add('ct_festival', 'Festival Goer', SUMMER, { ...SH, ...NS, shoes: '#8a5a34' }, { f: 1, s: ['#f2e6c8', '#e86a5a', '#4aa8a0'], p: ['#5a7aa8'] }, 'hair braids #e3b72b; h flower_crown; t neckerchief $s-; tall #8a5a34; h round_glasses #e5bf4f #d98a5a');
  add('ct_cyclist', 'City Cyclist', SUMMER, { ...SH, shoes: '#22252c', gloves: '#22252c', cut: 'plain thin' }, { s: ['#e3f03a', '#e8402a', '#2aa0e0'], p: ['#17181c'], tex: 'hivis|$s|#22252c' }, 'hair sides; h bike_helmet $s #22252c; shades; zip #22252c');
  add('ct_marathon', 'Marathon Runner', SUMMER, { ...SH, ...NS, shoes: '#e8f03a' }, { s: BRIGHT, p: DARKS, x: BRIGHT }, 'hair short; h headband #f2f2ee; t race_bib $x');
  add('ct_sailor', 'Yacht Owner', SUMMER, { ...LS, cut: 'plain', shoes: '#5a3a22' }, { old: 1, s: ['#1f2f5a'], p: LIGHT }, 'hair side; jacket #1f2f5a #1f2f5a+; t scarf #f2f2ee #c62a2a; cap #f2f2ee #1f2f5a; moustache');
  add('ct_picnic', 'Picnic Dress', SUMMER, { ...GOWN, ...NS, shoes: '#c62a2a' }, { f: 1, s: ['#c62a2a', '#2f8f3f', '#2552b5'], same: 1, tex: 'checker|$s|#ffffff', stex: 'checker|$s|#ffffff' }, 'hair pigtails; h straw_hat #e0c070 $s; skirt . $p; la hold_shopping #c9a46a #8a5a34');
  add('ct_gardener', 'Gardener', SUMMER, { ...LS, cut: 'work', gloves: '#6a8a4a' }, { f: 1, old: 1, s: ['#a8c090', '#d9b48a', '#8aa8c0'], tex: 'plaid|$s|#ffffff', p: ['#4a5f3a', '#5a6a7a'], shoes: ['#4a7a3a'] }, 'hair underbob; h straw_hat #d9b45c #4a7a3a; overall $p; sn rain_boot #4a7a3a #2f5a2a');
  add('ct_bbq', 'Barbecue Host', SUMMER, { ...SH, shoes: '#8a8a86' }, { s: BRIGHT, p: CHINO, x: ['#c62a2a', '#22252c'] }, 'hair buzz; h cap_back $x; apron $x; goatee; shades');

  // ---------------------------------------------------------------- winter
  add('ct_puffer', 'Puffer Jacket', WINTER, { ...LS, cut: 'ribbed' }, { s: [...BRIGHT, '#22252c'], p: JEANS, shoes: SNEAK }, 'hair short; puffer $s');
  add('ct_pufferf', 'Winter Walker', WINTER, { ...LS, gloves: '#f2f2ee' }, { f: 1, s: PASTEL, p: DARKS, shoes: LEATHER, x: PASTEL }, 'hair underlong; h bobble_hat $x #f2f2ee #f2f2ee; puffer $s; boots #6b4423');
  add('ct_gilet', 'Padded Gilet', WINTER, { ...LS, cut: 'buttoned' }, { s: ['#9c2f2f', '#2f5a9c', '#4a6a4a'], tex: 'plaid|$s|#e8e2d0', p: CHINO, shoes: LEATHER, x: DARKS }, 'hair side; gilet $x; beard');
  add('ct_bobble', 'Bobble Hat', WINTER, { ...LS, gloves: '#c62a2a' }, { s: MUTED, p: JEANS, shoes: LEATHER, x: BRIGHT }, 'hair sides; h bobble_hat $x #f2f2ee $x+; coat $s; t scarf $x #f2f2ee');
  add('ct_turtle', 'Turtleneck', WINTER, { ...LS, cut: 'plain ribbed' }, { s: ['#17181c', '#e6dcc4', '#6a2a3a', '#4a5a4a'], p: CHINO, shoes: LEATHER }, 'hair side; t turtleneck $s; h round_glasses #17181c #dfe8ee; belt');
  add('ct_turtlef', 'Wool Dress', WINTER, { ...GOWN, ...LS, cut: 'plain ribbed', shoes: '#4a3020' }, { f: 1, s: ['#8a3a3a', '#5a6a7a', '#a88a5a', '#4a4a5a'], same: 1 }, 'hair bob; t turtleneck $s; skirt . $p; tall #4a3020; beret $s-');
  add('ct_parka', 'Fur-Lined Parka', WINTER, { ...LS, cut: 'work', gloves: '#3a3f48' }, { s: ['#5a6040', '#26395c', '#7a5a3a'], p: DARKS, shoes: LEATHER }, 'hair sides; h ushanka $s #d9c9a8; coat $s; zip; t scarf #d9c9a8 #8a7a5a; boots #4a3020');
  add('ct_raincoat', 'Yellow Raincoat', WINTER, { ...LS, cut: 'plain', shoes: '#e3b72b' }, { s: ['#f2c81c'], p: JEANS }, 'hood; coat $s; zip #22252c; sn rain_boot #f2c81c #22252c');
  add('ct_umbrella', 'Rainy Day', WINTER, { ...LS, cut: 'work', shoes: '#c62a2a' }, { f: 1, s: ['#c62a2a', '#2f6a7a', '#4a4f8a'], p: DARKS }, 'hair underbob; bucket $s-; trench $s; sn rain_boot $s $s-; ra hold_umbrella $s #22252c');
  add('ct_xmas', 'Festive Jumper', WINTER, { ...LS, cut: 'ribbed' }, { s: ['#b3202a', '#1f6a3a'], tex: 'hstripe|$s|#f2f2ee', p: JEANS, shoes: LEATHER }, 'hair curly; h santa_hat #c4202a; ra hold_coffee #f2f2f2 #b3202a; glasses');
  add('ct_skifan', 'Ski Holiday', WINTER, { ...LS, cut: 'work', gloves: '#22252c' }, { s: ['#1f9aa8', '#e86a1a', '#d94f8a'], p: DARKS, x: BRIGHT }, 'hair sides; h bobble_hat $x #22252c $s; puffer $s $x; boots #22252c; t scarf $x #22252c');
  add('ct_oldcoat', 'Long Overcoat', WINTER, { ...LS, gloves: '#17181c', shoes: '#17181c' }, { old: 1, s: ['#3a3f48', '#4a3a2a', '#22252c'], p: DARKS }, 'hair sides; h flat_cap $s $s-; coat $s; t scarf #8a3a2a #d9c9a8; la hold_newspaper; moustache');
  add('ct_earmuffs', 'Cozy Student', WINTER, { ...LS, cut: 'ribbed' }, { f: 1, s: PASTEL, p: JEANS, x: LIGHT }, 'hair braids; h headphones #f2f2ee $s; kanga; t scarf $s- #f2f2ee; pack $s-; la hold_book $s- #e5bf4f');
  add('ct_fisherjumper', 'Harbour Jumper', WINTER, { ...LS, cut: 'plain work ribbed' }, { old: 1, s: ['#e6dcc4', '#26395c'], p: ['#3a4a5a', '#5a5040'], shoes: ['#3a4a3a'] }, 'hair sides; beanie #26395c; t turtleneck $s; longbeard; sn rain_boot #3a4a3a #22302a');

  // ---------------------------------------------------------------- hobbies
  add('ct_guitarist', 'Guitarist', HOBBY, { ...LS }, { s: MUTED, p: JEANS, shoes: LEATHER, x: LIGHT }, 'hair wavy; jacket $s; t guitar_back #c98a4a #4a2616; goatee');
  add('ct_yogi', 'Yoga Teacher', HOBBY, { ...NS, shoes: '#f0c0a0' }, { f: 1, s: PASTEL, p: ['#4a4f8a', '#6a3a5a', '#2f5a5a'], x: BRIGHT }, 'hair topknot; t yoga_mat $x #22252c; h headband $p');
  add('ct_skateboarder', 'Skateboarder', HOBBY, {}, { s: [...BRIGHT, '#17181c'], p: CHINO, shoes: SNEAK, x: BRIGHT }, 'hair underbob; h cap_back $x; t skateboard_back #8a5a34 $x #f2f2ee; th cargo_pocket $p $p-');
  add('ct_photographer', 'Photographer', HOBBY, { ...LS, cut: 'work buttoned' }, { s: ['#8a8a6a', '#5a6270'], p: CHINO, shoes: LEATHER }, 'hair short; t chest_rig #6a6a4a #4a4a34; t camera #1c1d20; beard; cap $p');
  add('ct_reader', 'Bookworm', HOBBY, { ...LS, cut: 'buttoned' }, { f: 1, s: EARTH, p: CHINO, shoes: LEATHER, x: ['#7a2f2f', '#2f5a4a', '#26395c'] }, 'hair bob; h round_glasses #4a3020 #dfe8ee; la hold_book $x #e5bf4f; ra hold_coffee #f2f2f2 $x; t scarf $x $s');
  add('ct_gamer', 'Gamer', HOBBY, { ...LS, cut: 'ribbed' }, { s: ['#22252c', '#3a2a5a', '#1f3a4a'], p: ['#4a4f57', '#22252c'], x: ['#3ad04a', '#e81f8a', '#2fa8f0'], shoes: SNEAK }, 'hair spiky; headset $x; kanga; t chest_print #17181c $x $x-; glasses');
  add('ct_birder', 'Bird Watcher', HOBBY, { ...LS, cut: 'work buttoned', shoes: '#5a4030' }, { old: 1, s: ['#7a7a54', '#8a7a5a'], p: CHINO }, 'hair sides; bucket #6a6a4a; t camera #2a2c26; pack #5a5f3a; la hold_book #4a6a3a #f2f2ee; glasses');
  add('ct_golfer', 'Golfer', HOBBY, { cut: 'buttoned tucked', shoes: '#f4f4f0', gloves: null }, { s: PASTEL, p: ['#c62a2a', '#3a6a3a', '#26395c'], ptex: 'plaid|$p|#f2e8d0' }, 'hair sides; h flat_cap $p $p-; belt #f2f2ee #c9ccd1; moustache');
  add('ct_chess', 'Chess Player', HOBBY, { ...LS, cut: 'buttoned tucked', shoes: '#2a1a12' }, { old: 1, s: LIGHT, p: DARKS, x: ['#6a3a3a', '#3a4a5a', '#5a5a3a'] }, 'hair sides; vest $x; t bow_tie $x-; glasses; longbeard');
  add('ct_dogwalker', 'Dog Walker', HOBBY, { ...LS }, { f: 1, s: BRIGHT, p: JEANS, shoes: SNEAK, x: BRIGHT }, 'hair ponytail; gilet $s; ra hold_leash $x; h sun_visor #f2f2ee $x; t fanny_pack $x #22252c');
  add('ct_footballfan', 'Football Fan', HOBBY, {}, { s: ['#c62a2a', '#1f4fc0', '#1f8a4c'], p: JEANS, shoes: SNEAK }, 'hair buzz; beanie $s; t scarf $s #f2f2ee; t chest_band #f2f2ee $s-; goatee');
  add('ct_gymgoer', 'Gym Regular', HOBBY, { ...SH, ...NS, gloves: '#22252c', cut: 'thin' }, { s: ['#e8402a', '#22252c', '#8a8e94'], p: DARKS, shoes: SNEAK }, 'hair buzz; h headphones #17181c #c62a2a; beard; t fanny_pack #22252c');
  add('ct_gymf', 'Fitness Trainer', HOBBY, { ...NS }, { f: 1, s: ['#d94f8a', '#1f9aa8', '#e3b72b'], p: ['#22252c', '#3a2a5a'], shoes: SNEAK }, 'hair ponytail; h headband $s; t whistle; la hold_phone #22252c');
  add('ct_painter', 'Weekend Painter', HOBBY, { ...LS, cut: 'buttoned' }, { f: 1, old: 1, s: ['#a8c0d0', '#d0b0c0'], p: JEANS, shoes: LEATHER }, 'hair bun; h round_glasses #c62a2a #e8eef2; apron #e6dcc4; t neckerchief #c62a2a');
  add('ct_mapper', 'Backpacker', HOBBY, { ...SH, cut: 'work', shoes: '#6b4423' }, { s: EARTH, p: CHINO, x: BRIGHT }, 'hair dreads #c9a64a; h bandana_head $x $x-; pack $x; th cargo_pocket $p $p-; beard; sn sock_guard #d9d4c8 $x');
  add('ct_cosplay', 'Cat Ears Fan', HOBBY, { ...GOWN, ...LS, shoes: '#17181c' }, { f: 1, s: ['#22252c', '#d94f8a', '#6b2fa3'], p: ['#d94f8a', '#22252c'], hc: ['#e88ab8', '#8ac0f0', '#c0a0f0'] }, 'hair pigtails; h hair_bow $s #f2f2ee; skirt mini $p #f2f2ee; sn sock_guard #f2f2ee $s; h headphones #f2b0d0 #f2f2ee; t bow_tie $s');
  add('ct_vinyl', 'Record Collector', HOBBY, { ...LS }, { s: ['#6a3a22', '#4a5a3a', '#8a5a1a'], p: JEANS, shoes: LEATHER }, 'hair afro; jacket $s; h round_glasses #22252c #e8a04a; t tote_bag #22252c #c62a2a; goatee');
  add('ct_dancer', 'Dancer', HOBBY, { ...GOWN, ...NS, shoes: '#f0b0b8' }, { f: 1, s: ['#f0b0c0', '#17181c', '#a8c8e8'], same: 1 }, 'hair bun; skirt mini $p; sn sock_guard $s- $s');

  // ---------------------------------------------------------------- work and school
  add('ct_teacher', 'Teacher', WORK, { ...LS, cut: 'buttoned tucked' }, { f: 1, s: [...LIGHT, ...PASTEL], p: CHINO, shoes: LEATHER, x: ['#7a2f2f', '#26395c', '#4a5a3a'] }, 'hair bun; glasses; lanyard $x; la hold_book $x #f2f2ee; belt');
  add('ct_professor', 'Professor', WORK, { ...LS, shoes: '#3a2418' }, { old: 1, s: ['#6a5a3a', '#5a4a3a', '#4a5040'], p: CHINO, x: ['#7a2f2f', '#2f4a3a'] }, 'hair curly; suit $s #e6e2d6 $x; h round_glasses #8a6a3a #e8eef2; ra hold_book $x #e5bf4f; goatee');
  add('ct_barista', 'Barista', WORK, { cut: 'buttoned', shoes: '#22252c' }, { s: ['#22252c', '#f2f2ee', '#7a8a6a'], p: DARKS }, 'hair topknot; t apron_waist #6a4a2e; ra hold_coffee #f2f2f2 #6a4a2e; beard');
  add('ct_waitress', 'Waitress', WORK, { ...GOWN, cut: 'buttoned', shoes: '#f4f4f4' }, { f: 1, s: ['#e8a8b8', '#8ac0c0', '#f0d080'], same: 1 }, 'hair ponytail; skirt . $p #f2f2ee; t apron_waist #f6f6f2; t bow_tie #22252c');
  add('ct_florist', 'Florist', WORK, { ...LS, cut: 'ribbed' }, { f: 1, s: PASTEL, p: JEANS, shoes: LEATHER }, 'hair braids; h flower_crown; apron #4a6a4a');
  add('ct_salesman', 'Travelling Salesman', WORK, { ...LS, shoes: '#2a1a12' }, { s: ['#8a7a5a', '#4a5a7a', '#5a5a5e'], p: ['#8a7a5a', '#3a3f48'], x: BRIGHT }, 'hair side; suit $s #f2f2ee $x; ra hold_briefcase #5a3420 #3a2010; moustache');
  add('ct_commuter', 'Commuter', WORK, { ...LS, shoes: '#17181c' }, { f: 1, s: ['#3a3f48', '#22283a', '#6a3a4a'], p: DARKS }, 'hair bob; suit $s #f2f2ee $s-; ra hold_coffee #f2f2f2 #6a4a2e; satchel $s-');
  add('ct_programmer', 'Programmer', WORK, { ...LS, cut: 'ribbed' }, { s: MUTED, p: JEANS, shoes: SNEAK }, 'hair curly; kanga; zip; glasses; pack #22252c; ra hold_coffee #17181c #22252c; beard');
  add('ct_designer', 'Designer', WORK, { ...LS, cut: 'plain ribbed', shoes: '#f4f4f4' }, { s: ['#17181c'], p: ['#17181c', '#4a4f57'] }, 'hair buzz; t turtleneck $s; h round_glasses #17181c #dfe8ee; la hold_phone #c9ccd1');
  add('ct_nanny', 'Childminder', WORK, { ...LS }, { f: 1, s: PASTEL, p: JEANS, x: PASTEL }, 'hair ponytail; t baby_carrier $x- $x $k');
  add('ct_college', 'College Student', WORK, { ...LS, cut: 'ribbed' }, { s: ['#7a2f2f', '#26395c', '#2f5a3a'], p: JEANS, shoes: SNEAK }, 'hair short; kanga; t chest_band #f2f2ee #e5bf4f; pack $s-; la hold_book #e3b72b #22252c');
  add('ct_schoolgirl', 'Uniform Student', WORK, { ...GOWN, ...LS, cut: 'buttoned', shoes: '#2a1a12' }, { f: 1, s: ['#f2f2ee'], p: ['#26395c', '#6a2a3a', '#3a4a3a'], stex: 'plaid|$p|#f2e8d0' }, 'hair pigtails; vest $p; tie $p-; skirt . $p; sn sock_guard #f2f2ee $p; pack $p-');
  add('ct_intern2', 'Office Temp', WORK, { ...LS, cut: 'buttoned tucked', shoes: '#22252c' }, { s: ['#cfe0f2', '#f2e8d6', '#e8d0d8'], p: DARKS, x: BRIGHT }, 'hair spiky; tie $x; lanyard $x; belt; la hold_newspaper');
  add('ct_lawyer', 'Lawyer', WORK, { ...GOWN, ...LS, shoes: '#17181c' }, { f: 1, s: ['#22252c', '#26304a'], same: 1 }, 'hair bun; suit $s #f2f2ee $s-; skirt . $p; ra hold_briefcase #22252c #17181c; glasses');
  add('ct_butcher', 'Butcher', WORK, { cut: 'buttoned work', gloves: '#e8e8e4', shoes: '#f2f2ee' }, { s: ['#f2f2ee'], p: ['#26395c'] }, 'hair buzz; apron #c62a2a; moustache; h chef_hat #ffffff #efefea');
  add('ct_baker', 'Baker', WORK, { cut: 'buttoned', shoes: '#f2f2ee' }, { f: 1, s: LIGHT, p: LIGHT, x: ['#c98a4a', '#e8a8b8', '#8ab0c0'] }, 'hair underbob; h bandana_head $x $x-; apron $x');
  add('ct_barber', 'Barber', WORK, { ...LS, cut: 'buttoned tucked', shoes: '#2a1a12' }, { s: ['#f2f2ee'], p: DARKS, tex: 'pinstripe|$s|#8a2a2a' }, 'hair side; vest #22252c; t bow_tie #8a1d24; moustache; beard');
  add('ct_librarian', 'Librarian', WORK, { ...GOWN, ...LS, cut: 'buttoned tucked', shoes: '#3a2418' }, { f: 1, old: 1, s: ['#d9d0b8', '#a8b8a0'], p: ['#5a4a3a', '#4a5a4a'], stex: 'plaid|$p|#e8e2d0' }, 'hair bun; glasses #8a6a3a; skirt long $p; la hold_book #6a2a2a #e5bf4f; ra hold_book #2f4a5a #f2f2ee');
  add('ct_streetvendor', 'Street Vendor', WORK, { shoes: '#4a3020' }, { s: ['#f2f2ee', '#c62a2a'], tex: 'vstripe|#f2f2ee|#c62a2a', p: CHINO }, 'hair sides; h straw_hat #e0c070 #c62a2a; t apron_waist #c62a2a; moustache; t bow_tie #c62a2a');
  add('ct_deliverybike', 'Food Courier', WORK, { ...LS, cut: 'ribbed' }, { s: ['#1fb8a8', '#f0861a', '#e81f6a'], p: DARKS, shoes: SNEAK }, 'hair sides; h bike_helmet $s #22252c; zip; pack $s; la hold_phone #22252c');

  // ---------------------------------------------------------------- family and seniors
  add('ct_newdad', 'New Dad', FAMILY, {}, { s: MUTED, p: JEANS, shoes: SNEAK, x: PASTEL }, 'hair short; beard; t baby_carrier $s- $x $k');
  add('ct_dad', 'Classic Dad', FAMILY, { ...SH, cut: 'buttoned tucked', shoes: '#f4f4f4' }, { s: PASTEL, tex: 'plaid|$s|#ffffff', p: CHINO }, 'hair side; belt; sn sock_guard #f4f4f4 #c62a2a; moustache; glasses; t fanny_pack #22252c');
  add('ct_mum', 'Busy Mum', FAMILY, { ...LS }, { f: 1, s: MUTED, tex: 'hstripe|#f2f2ee|$s', p: JEANS, shoes: SNEAK }, 'hair topknot; la hold_shopping #c9a46a #4a7a34; ra hold_phone #22252c; t tote_bag $s $s-');
  add('ct_grandpacardi', 'Cardigan Grandpa', FAMILY, { ...LS, shoes: '#4a3020' }, { old: 1, s: ['#7a5a3a', '#4a6a5a', '#6a4a5a'], p: CHINO }, 'hair sides; jacket $s $s-; collar #f2f2ee; ra hold_cane #5a3a22 #3a2616; h round_glasses #8a6a3a #e8eef2');
  add('ct_grandmashop', 'Market Grandma', FAMILY, { ...GOWN, ...LS, cut: 'buttoned', shoes: '#5a4030' }, { f: 1, old: 1, s: ['#6a7a5a', '#8a5a6a', '#5a6a8a'], p: ['#4a4a5a', '#5a4a3a'], stex: 'floral|$p|#e8d8c8|#c98a8a|#e3c86a' }, 'hair underbob; h bandana_head $s $s-; skirt long $p; la hold_shopping #8a6a4a #4a7a34; t scarf $s+ $s');
  add('ct_grandmafancy', 'Elegant Grandma', FAMILY, { ...GOWN, ...LS, shoes: '#3a2a3a' }, { f: 1, old: 1, s: ['#6a5a8a', '#8a3a5a', '#3a6a7a'], same: 1 }, 'hair curly; h sun_hat $s #f2f2ee; suit $s #f2f2ee $s-; skirt . $p; h earrings; ra hold_umbrella $s #8a5a34');
  add('ct_pensioner', 'Park Bench Pensioner', FAMILY, { ...LS, cut: 'buttoned', shoes: '#4a3a2a' }, { old: 1, s: ['#a89a7a', '#7a8a9a'], tex: 'plaid|$s|#f2efe4', p: CHINO }, 'hair sides; h flat_cap $p $p-; la hold_newspaper; gilet $p; moustache; longbeard');
  add('ct_veteran', 'Decorated Veteran', FAMILY, { ...LS, shoes: '#17181c' }, { old: 1, s: ['#26304a', '#3a3f48'], p: ['#5a5a5e', '#26304a'] }, 'hair buzz; suit $s #f2f2ee #6a1d24; t medals; beret #6a1d24; ra hold_cane #2a1a12 #17181c');
  add('ct_birthday', 'Birthday Guest', FAMILY, {}, { s: PASTEL, p: JEANS, shoes: SNEAK, x: BRIGHT, y: BRIGHT }, 'hair curly; h party_hat $x #ffe14a; ra hold_balloon $y');
  add('ct_birthdayf', 'Balloon Lady', FAMILY, { ...GOWN, shoes: '#f2f2f2' }, { f: 1, s: BRIGHT, same: 1, stex: 'polka|$s|#ffffff', x: BRIGHT, y: BRIGHT }, 'hair wavy; h hair_bow $x #ffffff; skirt . $p; la hold_balloon $x; ra hold_balloon $y');
  add('ct_teen', 'Teenager', FAMILY, { ...LS, cut: 'ribbed' }, { s: BRIGHT, p: JEANS, shoes: SNEAK, x: DARKS }, 'hair side; kanga; h headphones $x #22252c; ra hold_phone #22252c; pack $x');
  add('ct_teenf', 'Teen Girl', FAMILY, { ...SH }, { f: 1, s: PASTEL, p: ['#5a7aa8', '#3b5f94'], shoes: SNEAK, x: BRIGHT }, 'hair braids $x; t chest_print #f2f2ee $x $s-; la hold_icecream #f0a8b8 #fff0c8; t fanny_pack $x #f2f2ee');
  add('ct_farmerwife', 'Country Lady', FAMILY, { ...GOWN, ...LS, cut: 'work buttoned', shoes: '#5a3a22' }, { f: 1, s: ['#a84a3a', '#4a6a8a'], tex: 'plaid|$s|#f2e8d0', p: ['#7a6a4a', '#3b5f94'] }, 'hair underlong; h cowboy_hat #a8804a #5a3a22; skirt long $p; tall #5a3a22; belt');

  // ---------------------------------------------------------------- going out
  add('ct_cocktail', 'Cocktail Dress', PARTY, { ...GOWN, ...NS, cut: 'plain', shoes: '#c9a23a' }, { f: 1, s: ['#8a1d2f', '#17181c', '#1f4a3a', '#26305a'], same: 1 }, 'hair wavy; skirt mini $p; h earrings; chain; satchel #c9a23a');
  add('ct_ballgown', 'Ball Gown', PARTY, { ...GOWN, ...NS, cut: 'plain', gloves: '#f2f2ee' }, { f: 1, s: ['#6a2f8a', '#1f6fa8', '#c62a5a', '#c9a23a'], same: 1, stex: 'polka|$s|#fff0c8' }, 'hair bun #e5bf4f; robe $s; h earrings; t sash $s+ #e5bf4f');
  add('ct_tux', 'Black Tie', PARTY, { ...LS, shoes: '#0d0d0d' }, { s: ['#141519', '#f0ece0', '#5a1a24'], p: ['#141519'] }, 'hair side; suit $s #f8f8f5 $s-; t bow_tie #141519');
  add('ct_groom', 'Wedding Guest', PARTY, { ...LS, shoes: '#5a3420' }, { s: ['#6a86a8', '#a89a7a', '#8a8e94'], same: 1, x: PASTEL }, 'hair curly; vest $s-; suit $s #f8f8f5 $x; goatee');
  add('ct_bridesmaid', 'Bridesmaid', PARTY, { ...GOWN, ...NS, cut: 'plain', shoes: '#f0e6e0' }, { f: 1, s: PASTEL, same: 1 }, 'hair bob; h flower_crown; skirt long $p; t sash $s- $s');
  add('ct_disco', 'Disco Dancer', PARTY, { ...LS, cut: 'buttoned', shoes: '#f4f4f4' }, { s: ['#e86a1a', '#d94f8a', '#c9a23a', '#6b2fa3'], p: ['#f2f2ee', '#e3b72b'], tex: 'checker|$s|#f0dca0' }, 'hair afro; h round_glasses #e5bf4f #d94f8a; chain; belt #f2f2ee #e5bf4f; vest $p');
  add('ct_clubber', 'Night Clubber', PARTY, { ...GOWN, ...NS, shoes: '#c9ccd1' }, { f: 1, s: ['#e81f8a', '#2fa8f0', '#8a3af0'], p: ['#17181c'], hc: ['#e8e6e0', '#e81f8a', '#1b1512'] }, 'hair bob; skirt mini $p; jacket #17181c; h earrings; la hold_phone #e8e8e8; tall #17181c');
  add('ct_dj', 'DJ', PARTY, { shoes: '#f4f4f4' }, { s: ['#17181c', '#6b2fa3'], p: DARKS, x: ['#3ad04a', '#e81f8a', '#2fa8f0', '#f2c81c'] }, 'hair spiky; h headphones $x #22252c; h pixel_shades; chain; t chest_print #22252c $x $x-');
  add('ct_jazz', 'Jazz Singer', PARTY, { ...LS, shoes: '#17181c' }, { s: ['#5a1a2a', '#1f2a4a', '#22252c'], p: DARKS, x: ['#e5bf4f', '#c62a2a'] }, 'hair buzz; suit $s #17181c $x; fedora $s $x; shades; goatee');
  add('ct_rockstar', 'Rock Star', PARTY, { ...LS, shoes: '#17181c', cut: 'work' }, { s: ['#17181c', '#6a1a2a'], p: ['#17181c', '#8a1d24'], hc: ['#111013', '#c79a4e', '#9a3a1c'] }, 'hair wavy; jacket $s; t guitar_back #b3202a #17181c; h headband #c62a2a; shades; boots #17181c');
  add('ct_theatre', 'Theatre Goer', PARTY, { ...LS, shoes: '#17181c' }, { old: 1, s: ['#22252c', '#3a2a3a'], p: DARKS }, 'hair sides; suit $s #f8f8f5 $s-; t scarf #f2f2ee #f2f2ee; ra hold_cane #17181c #e5bf4f; h top_hat #17181c #6a1d24; moustache');
  add('ct_karaoke', 'Birthday Girl', PARTY, { ...GOWN, ...NS, shoes: '#f2f2f2' }, { f: 1, s: ['#f08ac0', '#a86af0', '#6ac0f0'], same: 1, stex: 'polka|$s|#fff0c8' }, 'hair pigtails #ffe14a; h party_hat #ffe14a #ffffff; skirt . $p; t sash #ffffff $s; ra hold_balloon $s');

  // ---------------------------------------------------------------- random generator
  const W = (p, pairs) => p(pairs.flatMap(([v, n]) => Array(n).fill(v)));
  const random = (L, p, f) => {
    const old = p([0, 0, 0, 0, 1]);
    (old ? older : person)(L, p);
    if (!old && p([...Array(14)].map((_, i) => i)) === 0) L.hairC = p(['#d94f8a', '#3a8ad0', '#8a4ad0', '#3aa86a']);
    L.female = !!f; L.face = old ? 'old' : f ? 'lash' : 'smile';
    L.x = p([...BRIGHT, ...PASTEL]); L.y = p(LIGHT);
    const s = [];
    const pals = [BRIGHT, MUTED, EARTH, PASTEL, DARKS, LIGHT];
    const top = W(p, [['tee', 5], ['tank', 1], ['stripe', 2], ['plaid', 2], ['hoodie', 3], ['sweater', 2], ['puffer', 2], ['gilet', 1], ['jacket', 3], ['turtle', 1], ['coat', 1], ['shirt', 2], ['track', 1]]);
    L.shirt = p(p(pals)); L.pants = p(p([JEANS, JEANS, CHINO, DARKS])); L.legs = 'long'; L.shoes = p([...SNEAK, ...LEATHER, '#17181c']); L.sleeves = 'long'; L.cut = ''; L.under = p(LIGHT);
    if (top === 'tee') { L.sleeves = 'short'; s.push(p(['', '', `t chest_print $x $y $s-`, 't chest_band $y $x'])); }
    if (top === 'tank') L.sleeves = 'none';
    if (top === 'stripe') { L.shirtTex = `${p(['hstripe', 'vstripe', 'polka', 'checker'])}|${L.shirt}|${p(LIGHT)}`; L.sleeves = p(['short', 'long']); }
    if (top === 'plaid') { L.shirtTex = `plaid|${L.shirt}|#e8e2d0`; L.cut = 'buttoned'; }
    if (top === 'hoodie') { L.cut = 'ribbed'; s.push('kanga'); }
    if (top === 'sweater') { L.cut = 'ribbed'; s.push(p(['', 't scarf $x $y'])); }
    if (top === 'puffer') s.push('puffer $s'); if (top === 'gilet') s.push('gilet $x'); if (top === 'jacket') s.push('jacket $s');
    if (top === 'turtle') { L.cut = 'plain ribbed'; s.push('t turtleneck $s'); } if (top === 'coat') s.push(p(['coat $s; zip', 'trench $s'])); if (top === 'shirt') { L.cut = 'buttoned tucked'; s.push('belt'); }
    if (top === 'track') { L.pants = L.shirt; L.cut = 'ribbed'; s.push('stripes $y; zip $y'); }
    const bottom = W(p, [['long', 6], ['shorts', top === 'puffer' || top === 'coat' ? 0 : 2], ['skirt', f ? 4 : 0], ['cargo', 1]]);
    if (bottom === 'shorts') L.legs = 'shorts';
    if (bottom === 'cargo') s.push('th cargo_pocket $p $p-');
    if (bottom === 'skirt') { L.gown = true; L.legs = 'shorts'; if (p([0, 1])) L.pants = p([...BRIGHT, ...DARKS]); s.push(`skirt ${p(['.', '.', 'mini', 'long'])} $p`); }
    const hat = W(p, [['', 11], ['cap $x', 2], ['h cap_back $x', f ? 0 : 1], ['beanie $x', 2], ['bucket $x', 1], ['h bobble_hat $x $y $y', top === 'puffer' || top === 'coat' ? 4 : 0], ['h sun_hat #e6d3a0 $x', f ? 1 : 0], ['h flat_cap $p $p-', old ? 3 : 0], ['beret $x', 1]]);
    if (hat) s.push(`hair ${f ? p(['underlong', 'underbob']) : p(['sides', 'sides', 'underbob'])}; ${hat}`);
    else s.push(`hair ${f ? p(['bob', 'long', 'ponytail', 'bun', 'wavy', 'braids', 'pigtails', 'curly', 'afro']) : p(old ? ['sides', 'short', 'buzz', 'curly', 'side'] : ['short', 'short', 'buzz', 'side', 'spiky', 'curly', 'dreads', 'topknot', 'afro', 'wavy'])}`);
    if (!f) s.push(p(['', '', '', 'beard', 'goatee', 'moustache', 'moustache; beard', 'longbeard']));
    s.push(W(p, [['', 7], ['glasses', 2], ['h round_glasses #2a1a12 #dfe8ee', 1], ['shades', 1]]));
    if (f) s.push(p(['', 'h earrings'])); if (f && !hat) s.push(p(['', '', '', 'h hair_bow $x $y']));
    const bulky = top === 'puffer' || top === 'gilet';
    s.push(W(p, [['', 8], ['pack $x', bulky ? 0 : 2], ['satchel #5a4030', 1], ['t tote_bag #e6dcc4 $x', 1], ['t fanny_pack $x #22252c', bulky || top === 'coat' ? 0 : 1], ['t guitar_back #c98a4a #4a2616', bulky ? 0 : 1]]));
    s.push(W(p, [['', 9], ['la hold_phone #22252c', 3], ['ra hold_coffee #17181c $x', 2], ['la hold_shopping $x $y', 1], ['ra hold_book $x #e5bf4f', 1], ['la hold_newspaper', old ? 2 : 0], ['ra hold_cane #5a3a22 #3a2616', old ? 3 : 0], ['ra hold_umbrella $x #22252c', 1]]));
    L.script = s.filter(Boolean).join(';');
  };
  const rnd = (id, name, f) => ({ id, name, cat: 'Citizen', look: { legs: 'long' }, vary: (L, p) => random(L, p, f === null ? p([0, 1]) : f), fn: (b, L) => wear(b, L, L.script) });
  return { wear, random: [rnd('random_citizen', 'Random Citizen', null), rnd('random_man', 'Random Man', 0), rnd('random_woman', 'Random Woman', 1)], citizens: out };
}
