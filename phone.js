// phone.js - where every touch button and read-out sits on a phone. The controls are laid out on a sheet that is never
// lower than 340 px (or narrower than 390 px when held upright); on a smaller screen, such as inside a chat app,
// the whole sheet shrinks together, so nothing can slide over anything else.
const T = 'env(safe-area-inset-top)', L = 'env(safe-area-inset-left)', R = 'env(safe-area-inset-right)', B = 'env(safe-area-inset-bottom)';
const at = (sel, o) => `body.mobile ${sel}{${Object.entries(o).map(([k, v]) => k === 'w' ? `width:${v}px;` : k === 'h' ? `height:${v}px;` : k === 's' ? `width:${v}px;height:${v}px;` : k === 't' ? `top:calc(${v}px + ${T});bottom:auto;` : k === 'b' ? `bottom:calc(${v}px + ${B});top:auto;` : k === 'r' ? `right:calc(${v}px + ${R});left:auto;` : k === 'l' ? `left:calc(${v}px + ${L});right:auto;` : `${k}:${v};`).join('')}}`;
const Z = ['#touch > .tbtn', '#bossbar', '#actrow > .tbtn', '#carpad .cpb', '#cp-wheel', '#ap-stick', '#ap-thr', '#ap-top', '#ap-right', '#ah-num', '#ah-sw', '#ah-arm', '#ah-warn', '#photo-in', '#ui-eye', '#micbtn', '#cardash', '#health', '#fps', '#slowmo', '#toolinfo', '#vehhud', '#chat', '#zoomer', '#legbar', '#toast'].map((s) => 'body.mobile ' + s).join(',') + ', body.mobile #hud > .weapon-box { zoom: var(--uz, 1); }';

/* both ways up */
const BOTH = [
  Z, '.tbtn.talk svg{width:20px;height:20px}', 'body.mobile .weapon-box .ammo{font-size:19px;line-height:1}', 'body.mobile #ap-top .apb{height:40px}',
  at('#touch-knob', { left: 'calc(106px * var(--uz))', top: 'calc(100% - 98px * var(--uz))' }), 'body.mobile #touch-knob{transform:scale(var(--uz))}',
  at('#actrow', { bottom: `calc(8px + ${B})`, gap: 'calc(8px * var(--uz))' }), 'body.mobile #actrow .tbtn{height:42px}',
  'body.mobile #chat:not(.open){display:flex;flex-direction:column;max-height:var(--logh,96px)}', 'body.mobile #chat:not(.open) #chatlog{flex:0 1 auto;min-height:0;max-height:none}', 'body.mobile #chat #chatquick{flex:none}', 'body.mobile #chat.open{left:8px;top:8px;width:calc(var(--dw) * .72);z-index:40}', 'body.mobile #chat.open #chatlog{max-height:calc(var(--dh) * .5 - 80px)}',
  'body.mobile #toolinfo span:nth-of-type(n+4){display:none}',
].join('\n');

/* held sideways */
const WIDE = [
  at('#touch > .tbtn.swap', { r: 14, t: 8, s: 46 }), at('#hud > .weapon-box', { r: 68, t: 8, 'text-align': 'right', 'max-width': '210px' }),
  at('#touch > .tbtn.fly', { r: 14, t: 68, s: 46 }), at('#touch > .tbtn.talk', { r: 68, t: 68, s: 46, 'border-radius': '12px' }), at('#touch > .tbtn.inspect', { r: 122, t: 68, s: 46, 'border-radius': '12px' }),
  at('#touch > .tbtn.kick', { r: 14, t: 122, s: 46 }), at('#touch > .tbtn.stomp', { r: 68, t: 122, s: 46 }), at('#touch > .tbtn.point', { r: 122, t: 122, s: 46 }),
  at('#touch > .tbtn.fire', { r: 18, b: 66, s: 78 }), at('#touch > .tbtn.jump', { r: 31, b: 8, s: 52 }), at('#touch > .tbtn.ads', { r: 104, b: 108, s: 52 }), at('#touch > .tbtn.reload', { r: 104, b: 50, s: 52 }),
  at('#touch > .tbtn.crouch', { r: 166, b: 8, s: 46 }), at('#touch > .tbtn.mode', { r: 164, b: 78, s: 46 }), at('#touch > .tbtn.far', { r: 166, b: 112, s: 42 }), at('#touch > .tbtn.near', { r: 166, b: 62, s: 42 }),
  at('#touch > .tbtn.turn', { r: 218, b: 108, s: 54 }), at('#touch > .tbtn.snap', { r: 224, b: 58, s: 42 }),
  'body.mobile.in-rig #touch > .tbtn:is(.jump,.crouch){width:60px;height:54px}', 'body.mobile.in-rig #touch > .tbtn.jump{right:27px}', 'body.mobile.in-rig #touch > .tbtn.ads{right:108px;bottom:112px}', 'body.mobile.in-rig #touch > .tbtn.mode{bottom:84px;right:170px}',
  'body.mobile #actrow{max-width:calc(100vw - 452px * var(--uz))}',
  at('#touch:not(.menu-open) > .tbtn.spawn', { left: '50%', top: `calc(8px + ${T})` }), at('#photo-in', { left: 'calc(50% + 62px)', top: `calc(8px + ${T})` }), at('#ui-eye', { left: 'calc(50% + 112px)', top: `calc(8px + ${T})` }), at('#touch > .tbtn.people', { left: 'calc(50% - 112px)', top: `calc(8px + ${T})`, w: 42, h: 42 }), at('#bossbar', { left: '50%', t: 58, width: 'calc(var(--dw) * .31)' }),
  'body.mobile.playing #micbtn{left:calc(50% - 162px);top:calc(8px + env(safe-area-inset-top))}',
  at('#fps', { l: 14, t: 8 }), at('#health', { l: 14, t: 28 }), at('#slowmo', { l: 86, t: 6, transform: 'none' }),
  at('#toolinfo', { left: '50%', right: 'auto', top: `calc(54px + ${T})`, bottom: 'auto', transform: 'translateX(-50%)', 'max-width': 'calc(var(--dw) * .32)', 'text-align': 'center' }),
  at('#chat', { l: 40, t: 58, width: 'calc(var(--dw) * .28)' }), 'body.mobile{--logh:calc(var(--dh) - 240px)}',
  /* cars */
  at('#cp-wheel', { l: 44, b: 20 }), at('#cardash', { l: 14, t: 8 }), 'body.mobile.in-car:not(.in-air) #slowmo{left:186px;top:56px}', 'body.mobile.in-car:not(.in-air) #zoomer{top:36%;height:26%}',
  'body.mobile.in-car:not(.in-air) #chat{top:118px;width:calc(var(--dw) * .3)}', 'body.mobile.in-car:not(.in-air){--logh:calc(var(--dh) - 294px)}',
  at('.cpb.exit', { r: 14, t: 8 }), at('.cpb.cam', { r: 86, t: 8 }), at('.cpb.say', { r: 14, t: 98, w: 64, h: 38 }), at('.cpb.seat', { r: 14, t: 54 }), at('.cpb.dr', { r: 86, t: 54 }), at('.cpb.df', { r: 182, t: 54 }), at('.cpb.act', { r: 18, b: 158, h: 38 }),
  at('.cpb.gas', { r: 18, b: 16, h: 128 }), at('.cpb.brake', { r: 104, b: 16 }), at('.cpb.hand', { r: 204, b: 16 }), at('.cpb.horn', { r: 104, b: 108 }), at('.cpb.lights', { r: 168, b: 108 }), at('.cpb.rise', { l: 208, b: 82, w: 70, h: 56 }), at('.cpb.sink', { l: 208, b: 18, w: 70, h: 56 }),
  /* claw machines */
  'body.mobile.in-rig #vehhud{top:54px} body.mobile.in-rig #chat{top:114px} body.mobile.in-rig{--logh:calc(var(--dh) - 298px)}', 'body.mobile.in-rig #slowmo{left:86px;top:6px}',
  /* aircraft */
  'body.mobile.in-air #ui-eye{left:66px;top:8px}', at('#ap-stick', { l: 44, b: 18 }), at('#ap-thr', { r: 14, b: 14 }), at('#ap-right', { r: 82, b: 14 }), at('#ap-top', { r: 14, t: 8, 'max-width': 'calc(var(--dw) * .6)', 'flex-wrap': 'wrap', gap: '6px 5px' }), 'body.mobile #ap-top .apb{height:34px;flex:none}',
  'body.mobile.in-air #slowmo{left:50%;top:56px;transform:translateX(-50%)}', 'body.mobile.in-air #vehhud{left:14px;right:auto;top:54px;transform:none;max-width:200px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}', 'body.mobile.in-air #chat{top:92px;width:calc(var(--dw) * .24)}', 'body.mobile.in-air{--logh:calc(var(--dh) - 262px)}',
  at('#ah-warn', { top: '104px' }), at('#ah-num', { left: '45%', b: 10 }), at('#ah-sw', { left: '45%', b: 34, 'flex-wrap': 'wrap', 'justify-content': 'center', gap: '0 11px', width: 'max-content', 'max-width': 'calc(var(--dw) - 452px)' }), at('#ah-arm', { left: '45%', b: 68 }),
].join('\n');

/* held upright */
const TALL = [
  at('#touch > .tbtn.swap', { r: 14, t: 8, s: 46 }), at('#hud > .weapon-box', { r: 68, t: 8, 'max-width': '200px' }),
  at('#touch > .tbtn.fly', { r: 14, t: 68, s: 46 }), at('#touch > .tbtn.talk', { r: 68, t: 68, s: 46, 'border-radius': '12px' }), at('#touch > .tbtn.inspect', { r: 122, t: 122, s: 46, 'border-radius': '12px' }),
  at('#touch > .tbtn.kick', { r: 14, t: 122, s: 46 }), at('#touch > .tbtn.stomp', { r: 68, t: 122, s: 46 }), at('#touch > .tbtn.point', { r: 14, t: 176, s: 46 }),
  at('#touch > .tbtn.fire', { r: 18, b: 92, s: 82 }), at('#touch > .tbtn.jump', { r: 32, b: 26, s: 54 }), at('#touch > .tbtn.ads', { r: 108, b: 136, s: 54 }), at('#touch > .tbtn.reload', { r: 108, b: 74, s: 54 }),
  at('#touch > .tbtn.crouch', { r: 108, b: 18, s: 48 }), at('#touch > .tbtn.mode', { r: 34, b: 184, s: 48 }), at('#touch > .tbtn.far', { r: 96, b: 200, s: 44 }), at('#touch > .tbtn.near', { r: 38, b: 184, s: 44 }),
  at('#touch > .tbtn.turn', { r: 26, b: 238, s: 54 }), at('#touch > .tbtn.snap', { r: 92, b: 254, s: 44 }),
  'body.mobile.in-rig #touch > .tbtn:is(.jump,.crouch){width:60px;height:54px}', 'body.mobile.in-rig #touch > .tbtn.fire{bottom:98px}', 'body.mobile.in-rig #touch > .tbtn.crouch{bottom:16px}', 'body.mobile.in-rig #touch > .tbtn.jump{bottom:30px;right:28px}',
  `body.mobile #zoomer{top:37%;height:22%} body.mobile #actrow{left:calc(38px * var(--uz));transform:none;justify-content:flex-start;flex-wrap:wrap-reverse;bottom:calc(178px * var(--uz) + ${B});max-width:calc(100vw - 214px * var(--uz))}`,
  at('#touch:not(.menu-open) > .tbtn.spawn', { l: 14, t: 66, transform: 'none' }), at('#photo-in', { l: 126, t: 66 }), at('#ui-eye', { l: 176, t: 66 }), at('#touch > .tbtn.people', { l: 226, t: 66, w: 42, h: 42 }), at('#bossbar', { l: 14, t: 114, transform: 'none', width: 'calc(var(--dw) - 156px)' }), 'body.mobile.boss #chat{top:158px}',
  'body.mobile.playing #micbtn{left:calc(44px + env(safe-area-inset-left));top:calc(284px + env(safe-area-inset-top))}',
  at('#fps', { l: 14, t: 8 }), at('#health', { l: 14, t: 28 }), at('#slowmo', { l: 14, t: 108, transform: 'none' }),
  at('#toolinfo', { left: 'auto', r: 14, t: 230, 'max-width': 'calc(var(--dw) * .44)', 'text-align': 'right' }),
  at('#chat', { l: 40, t: 138, width: 'calc(var(--dw) * .46)' }), 'body.mobile{--logh:92px}',
  /* cars */
  at('#cp-wheel', { l: 30, b: 26 }), at('#cardash', { l: 14, t: 8 }), 'body.mobile.in-car:not(.in-air) #slowmo{top:156px}', at('.cpb.exit', { r: 14, t: 8 }), at('.cpb.cam', { r: 86, t: 8 }), at('.cpb.say', { r: 158, t: 8, w: 56, h: 38 }),
  'body.mobile.in-car:not(.in-air) #touch:not(.menu-open) > .tbtn.spawn{top:112px !important}', 'body.mobile.in-car:not(.in-air) #photo-in{top:112px}', 'body.mobile.in-car:not(.in-air) #ui-eye{top:112px}', 'body.mobile.in-car:not(.in-air) #chat{top:188px}',
  at('.cpb.seat', { r: 14, t: 54 }), at('.cpb.dr', { r: 86, t: 54 }), at('.cpb.df', { r: 14, t: 100 }), at('.cpb.act', { r: 18, b: 228, w: 132, h: 40 }), at('.cpb.gas', { r: 18, b: 22, h: 128 }), at('.cpb.brake', { r: 104, b: 22, w: 82 }),
  at('.cpb.hand', { r: 124, b: 162, s: 58 }), at('.cpb.horn', { r: 104, b: 112, h: 42 }), at('.cpb.lights', { r: 18, b: 162, w: 74, h: 42 }), at('.cpb.gun', { r: 26, b: 276 }), at('.cpb.rise', { l: 30, b: 190, w: 72, h: 52 }), at('.cpb.sink', { l: 112, b: 190, w: 72, h: 52 }),
  /* claw machines */
  'body.mobile.in-rig #vehhud{top:112px;max-width:calc(var(--dw) - 190px);left:14px;transform:none}', 'body.mobile.in-rig #slowmo{top:224px}', 'body.mobile.in-rig #chat{top:256px}',
  /* aircraft */
  'body.mobile.in-air #ui-eye{left:14px;top:32px}', at('#ap-stick', { l: 28, b: 26 }), at('#ap-thr', { r: 14, b: 22 }), at('#ap-right', { r: 82, b: 22, 'grid-template-columns': 'auto' }), at('#ap-top', { r: 14, t: 8, 'max-width': 'calc(var(--dw) - 96px)' }),
  'body.mobile.in-air #vehhud{left:14px;right:auto;top:148px;transform:none}', 'body.mobile.in-air #slowmo{top:182px}', 'body.mobile.in-air #chat{top:214px}', at('#ah-warn', { top: '30%' }),
  at('#ah-num', { left: '50%', b: 292 }), at('#ah-sw', { left: '50%', b: 316, 'flex-wrap': 'wrap', 'justify-content': 'center', gap: '0 11px', width: 'max-content', 'max-width': 'calc(var(--dw) - 84px)' }), at('#ah-arm', { left: '50%', b: 348 }),
].join('\n');

export function phoneLayout(game) {
  const s = document.createElement('style'); document.head.append(s); let was = '';
  const fit = () => {
    const w = innerWidth, h = innerHeight, wide = w >= h, uz = Math.max(0.55, Math.min(1, wide ? Math.min(h / 340, w / 640) : Math.min(w / 390, h / 620)));
    const q = document.documentElement.style; q.setProperty('--uz', uz.toFixed(4)); q.setProperty('--dw', `${(w / uz).toFixed(1)}px`); q.setProperty('--dh', `${(h / uz).toFixed(1)}px`);
    if (was !== (wide ? 'w' : 't')) { was = wide ? 'w' : 't'; s.textContent = BOTH + '\n' + (wide ? WIDE : TALL); }
  };
  addEventListener('resize', fit); if (window.visualViewport) visualViewport.addEventListener('resize', fit); fit(); game.phoneFit = fit; return fit;
}
