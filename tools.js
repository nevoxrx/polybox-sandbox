// tools.js - the physics gun and the tool gun.
// Physics gun: grab anything dynamic (props, ragdolls, people), drag it with a glowing curved beam,
// scroll to pull / push, hold E + mouse to rotate (Shift snaps to 45 degrees), right click to
// freeze in place, R to unfreeze. The glow colour is set from the spawn menu.
// Tool gun: one gun, many tools (prop spawner, remover, constraints, colour, material, weight,
// balloons, dynamite, stacker, duplicator...), picked from the spawn menu's Tools tab.
import * as THREE from 'three';
import { glow } from './perf.js';
import { GROUP, igroups, rand, clamp, makeCanvas, canvasTexture, softDotTexture, propName } from './map.js';
import { assetDef, assetMaterial, dsMaterial, physClass, PHYS } from './assets.js';
import { isSetup } from './pcs.js';
import { isPaper } from './sheets.js';

/* ------------------------------------------------------------------------------------------ */
/* Tool catalogue (shown in the spawn menu's Tools tab, settings edited in its side pane)      */
/* ------------------------------------------------------------------------------------------ */

export const MATERIAL_CHOICES = [
  ['wood', 'Wood'], ['wood_dark', 'Dark Wood'], ['paint_grey', 'Painted Metal'], ['steel', 'Steel'], ['chrome', 'Chrome'],
  ['rust', 'Rust'], ['diamond', 'Diamond Plate'], ['concrete', 'Concrete'], ['brick', 'Brick'], ['marble', 'Marble'],
  ['tiles', 'Tiles'], ['gold', 'Gold'], ['rubber', 'Rubber'], ['cardboard', 'Cardboard'], ['glass', 'Glass'], ['glow', 'Glow'],
];
export const PHYS_CHOICES = [
  ['wood', 'Wood'], ['metal', 'Metal'], ['concrete', 'Concrete'], ['rubber', 'Rubber'], ['bouncy', 'Super Bouncy'], ['ice', 'Ice'], ['plastic', 'Plastic'],
];

export const TOOL_DEFS = [
  { cat: 'Constraints', id: 'axis', name: 'Axis', desc: 'Click a prop, then something else: the first spins around the point you clicked.', hint: 'Left: pick / attach   Right: cancel   R: remove constraints' },
  { cat: 'Constraints', id: 'ballsocket', name: 'Ball Socket', desc: 'Click a prop, then something else: they join at the first point and swivel freely.', hint: 'Left: pick / attach   Right: cancel   R: remove constraints' },
  { cat: 'Constraints', id: 'elastic', name: 'Elastic', desc: 'Click two things to tie them together with a springy band.', hint: 'Left: pick / attach   R: remove constraints',
    settings: [{ k: 'stiffness', type: 'slider', label: 'Stiffness', min: 20, max: 2000, step: 10 }, { k: 'damping', type: 'slider', label: 'Damping', min: 0, max: 60, step: 1 }] },
  { cat: 'Constraints', id: 'rope', name: 'Rope', desc: 'Click two things to tie a rope between them.', hint: 'Left: pick / attach   R: remove constraints',
    settings: [{ k: 'slack', type: 'slider', label: 'Extra length', min: 0, max: 3, step: 0.05 }, { k: 'width', type: 'slider', label: 'Width', min: 0.005, max: 0.06, step: 0.005 }] },
  { cat: 'Constraints', id: 'weld', name: 'Weld', desc: 'Click a prop, then another prop or the world to weld them rigidly together.', hint: 'Left: pick / weld   Right: cancel   R: remove constraints',
    settings: [{ k: 'strength', type: 'slider', label: 'Weld durability', min: 1, max: 100, step: 1, ends: ['Tack weld', 'Unbreakable'] }, { k: 'nocollide', type: 'check', label: 'No collide between welded props' }] },
  { cat: 'Constraints', id: 'wire', name: 'Wire', desc: 'Click a button, switch, sensor, timer or battery, then the machine it should drive. A cable carries the signal. Anything that works can be driven: motors, thrusters, pistons, lamps, the washing machine, the TV.', hint: 'Left: from / to   Right: cancel   R: remove cables' },
  { cat: 'Construction', id: 'balloon', name: 'Balloons', desc: 'Click to tie a balloon to whatever you aim at.', hint: 'Left: attach balloon',
    settings: [{ k: 'force', type: 'slider', label: 'Lift force', min: 10, max: 800, step: 5 }, { k: 'length', type: 'slider', label: 'String length', min: 0.3, max: 6, step: 0.1 }, { k: 'color', type: 'color', label: 'Colour' }] },
  { cat: 'Construction', id: 'dynamite', name: 'Dynamite', desc: 'Click to plant a bundle of dynamite with a burning fuse.', hint: 'Left: plant   Right: detonate everything planted',
    settings: [{ k: 'power', type: 'slider', label: 'Power', min: 0.2, max: 3, step: 0.1 }, { k: 'delay', type: 'slider', label: 'Fuse (s)', min: 0, max: 10, step: 0.5 }] },
  { cat: 'Construction', id: 'duplicator', name: 'Duplicator', desc: 'Right click a prop to copy it and everything welded to it, left click to paste.', hint: 'Left: paste   Right: copy' },
  { cat: 'Construction', id: 'nocollide', name: 'No Collide', desc: 'Click two props: they will pass through each other.', hint: 'Left: pick / apply   Right: cancel' },
  { cat: 'Construction', id: 'remover', name: 'Remover', desc: 'Removes props, NPCs and ragdolls. Right click removes a prop and everything constrained to it.', hint: 'Left: remove   Right: remove contraption' },
  { cat: 'Construction', id: 'friendsaver', name: 'Friend Saver', desc: 'Saves a character for good: name, looks, friendship and the weapon you gave them. Saved characters are in the spawn menu under NPCs, My Friends, on every map.', hint: 'Left: save   Right: forget',
    settings: [{ k: 'bring', type: 'check', label: 'Best friends come along to every map' }] },
  { cat: 'Construction', id: 'spawner', name: 'Prop Spawner', desc: 'Spawns the prop picked in the spawn menu where you aim. Hold the trigger to keep spawning.', hint: 'Left: spawn (hold for more)   Right: rotate 45',
    settings: [{ k: 'random', type: 'check', label: 'Random rotation' }, { k: 'frozen', type: 'check', label: 'Spawn frozen' }, { k: 'rate', type: 'slider', label: 'Spawns per second', min: 1, max: 20, step: 1 }] },
  { cat: 'Construction', id: 'stacker', name: 'Stacker', desc: 'Click a prop to stack copies of it.', hint: 'Left: stack',
    settings: [{ k: 'count', type: 'slider', label: 'Count', min: 1, max: 10, step: 1 }, { k: 'dir', type: 'choice', label: 'Direction', options: [['up', 'Up'], ['front', 'Front'], ['right', 'Right'], ['down', 'Down']] }, { k: 'weld', type: 'check', label: 'Weld the stack' }] },
  { cat: 'Construction', id: 'weight', name: 'Weight', desc: 'Click a prop to set its mass.', hint: 'Left: apply   Right: read mass',
    settings: [{ k: 'mass', type: 'slider', label: 'Mass (kg)', min: 1, max: 2000, step: 1 }] },
  { cat: 'Render', id: 'livery', name: 'Aircraft Livery', desc: 'Repaint any aircraft, or design your own paint with your own colours, name and pictures.', hint: 'Left: paint   Right: copy its paint   R: factory paint', settings: [] },
  { cat: 'Render', id: 'color', name: 'Colour', desc: 'Click a prop to paint it.', hint: 'Left: paint   Right: copy colour   R: reset',
    settings: [{ k: 'color', type: 'color', label: 'Colour' }] },
  { cat: 'Render', id: 'material', name: 'Material', desc: 'Click a prop to change its surface material.', hint: 'Left: apply   R: reset',
    settings: [{ k: 'mat', type: 'choice', label: 'Material', options: MATERIAL_CHOICES }] },
  { cat: 'Render', id: 'physprop', name: 'Physical Properties', desc: 'Click a prop to change how it slides, bounces and falls.', hint: 'Left: apply',
    settings: [{ k: 'phys', type: 'choice', label: 'Surface', options: PHYS_CHOICES }, { k: 'gravity', type: 'check', label: 'Gravity' }] },
];
export const TOOL_CATS = ['Constraints', 'Construction', 'Render'];
export const TOOL_DEFAULTS = {
  elastic: { stiffness: 300, damping: 8 }, rope: { slack: 0.2, width: 0.018 }, weld: { nocollide: true, strength: 70 },
  balloon: { force: 120, length: 1.6, color: '#d8342c' }, dynamite: { power: 1, delay: 3 },
  livery: { id: 'skylink', all: false }, friendsaver: { bring: true }, spawner: { random: false, frozen: false, rate: 8 }, stacker: { count: 3, dir: 'up', weld: true }, weight: { mass: 50 },
  color: { color: '#3d7fe0' }, material: { mat: 'chrome' }, physprop: { phys: 'bouncy', gravity: true },
};
export const GLOW_PRESETS = ['#4ac8ff', '#46f0ff', '#58ff7a', '#ffe14a', '#ff9a3c', '#ff4a4a', '#ff4ad8', '#a35cff', '#ffffff'];

const TWO_CLICK = new Set(['wire', 'weld', 'ballsocket', 'axis', 'rope', 'elastic', 'nocollide']);

/* ------------------------------------------------------------------------------------------ */
/* Glow visuals                                                                                */
/* ------------------------------------------------------------------------------------------ */

const BEAM_VS = /* glsl */`
attribute float aT;
varying vec2 vUv;
varying float vT;
void main() {
  vUv = uv; vT = aT;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const BEAM_FS = /* glsl */`
uniform vec3 uColor;
uniform float uTime;
uniform float uAlpha;
varying vec2 vUv;
varying float vT;
void main() {
  float x = abs(vUv.y * 2.0 - 1.0);
  float wob = 0.55 + 0.45 * sin(vT * 38.0 - uTime * 24.0) * sin(vT * 11.0 + uTime * 7.0);
  float glow = pow(max(0.0, 1.0 - x), 2.2) * (0.55 + 0.45 * wob);
  float core = pow(max(0.0, 1.0 - x), 9.0);
  float ends = smoothstep(0.0, 0.04, vT);
  vec3 c = uColor * glow * 2.4 + mix(uColor, vec3(1.0), 0.6) * core * 1.8;
  gl_FragColor = vec4(c * uAlpha * ends, 1.0);
}`;

/** Camera-facing ribbon along a quadratic curve, additive glow with a white-hot core. */
class Beam {
  constructor(scene, segs = 40) {
    this.N = segs;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(segs * 2 * 3);
    const uv = new Float32Array(segs * 2 * 2), t = new Float32Array(segs * 2), idx = [];
    for (let i = 0; i < segs; i++) {
      const k = i / (segs - 1);
      uv.set([k, 0, k, 1], i * 4);
      t[i * 2] = t[i * 2 + 1] = k;
      if (i < segs - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aT', new THREE.BufferAttribute(t, 1));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color('#4ac8ff') }, uTime: { value: 0 }, uAlpha: { value: 1 } },
      vertexShader: BEAM_VS, fragmentShader: BEAM_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this._p = new THREE.Vector3(); this._t = new THREE.Vector3(); this._s = new THREE.Vector3(); this._v = new THREE.Vector3();
  }
  /** p0 -> p2 bending through control point p1; width in metres, tapering toward the target. */
  set(p0, p1, p2, eye, width, taper = 0.55) {
    const N = this.N, P = this._p, T = this._t, S = this._s, V = this._v;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), u = 1 - t;
      P.set(0, 0, 0).addScaledVector(p0, u * u).addScaledVector(p1, 2 * u * t).addScaledVector(p2, t * t);
      T.set(0, 0, 0).addScaledVector(p0, -2 * u).addScaledVector(p1, 2 * (u - t)).addScaledVector(p2, 2 * t);
      V.subVectors(eye, P);
      S.crossVectors(T, V);
      const l = S.length();
      if (l > 1e-6) S.multiplyScalar(1 / l); else S.set(0, 1, 0);
      const w = width * (1 - taper * t) * 0.5;
      this.pos[i * 6] = P.x + S.x * w; this.pos[i * 6 + 1] = P.y + S.y * w; this.pos[i * 6 + 2] = P.z + S.z * w;
      this.pos[i * 6 + 3] = P.x - S.x * w; this.pos[i * 6 + 4] = P.y - S.y * w; this.pos[i * 6 + 5] = P.z - S.z * w;
    }
    this.aPos.needsUpdate = true;
    this.mesh.visible = true;
  }
}

const SHELL_VS = /* glsl */`
uniform float uPush;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 wp = modelMatrix * vec4(position + normal * uPush, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SHELL_FS = /* glsl */`
uniform vec3 uColor;
uniform float uTime;
uniform float uStrength;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float rim = pow(f, 2.2);
  float pulse = 0.75 + 0.25 * sin(uTime * 9.0);
  vec3 c = uColor * (0.22 + rim * 1.7) * pulse * uStrength;
  gl_FragColor = vec4(c, 1.0);
}`;

/* ------------------------------------------------------------------------------------------ */
/* Tool system                                                                                 */
/* ------------------------------------------------------------------------------------------ */

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _e1 = new THREE.Euler();
const toV = (o) => new THREE.Vector3(o.x, o.y, o.z);
const toQ = (o) => new THREE.Quaternion(o.x, o.y, o.z, o.w);
const plain = (v) => ({ x: v.x, y: v.y, z: v.z });

export class ToolSystem {
  constructor(game) {
    this.game = game;
    const s = game.settings;
    s.tools = s.tools || {};
    for (const [k, v] of Object.entries(TOOL_DEFAULTS)) s.tools[k] = { ...v, ...(s.tools[k] || {}) };
    if (!s.physColor) s.physColor = GLOW_PRESETS[0];
    this.tool = s.tool || 'spawner';
    this.spawnKind = s.spawnKind || 'crate';
    this.spawnYaw = 0;
    this.pending = null;          // first click of a two-click tool
    this.held = null;             // physgun grab
    this.constraints = [];
    this.snapped = new Set();     // welds that failed this step
    this.noCollide = new Set();   // "uidA|uidB"
    this.frozen = new Set();      // frozen bodies (props or ragdoll parts)
    this.fuses = [];              // burning dynamite
    this.copy = null;             // duplicator clipboard
    this.uid = 1;
    this.autoT = 0;
    this.time = 0;
    this.glow = new THREE.Color(s.physColor);
    this.vm = { physgun: null, toolgun: null };
    const scene = game.scene;
    this.beam = new Beam(scene);
    this.zap = new Beam(scene, 12);
    this.zapT = 0;
    this.zapFrom = new THREE.Vector3(); this.zapTo = new THREE.Vector3();
    const dot = softDotTexture(0.0);
    this.endGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: this.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    this.endGlow.visible = false;
    this.endGlow.renderOrder = 9;
    scene.add(this.endGlow);
    this.light = glow(game, this.glow, 0, 7, 2);
    scene.add(this.light);
    this.shellMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: this.glow }, uTime: { value: 0 }, uStrength: { value: 1 }, uPush: { value: 0.006 } },
      vertexShader: SHELL_VS, fragmentShader: SHELL_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.worldBody = game.world.createRigidBody(game.RAPIER.RigidBodyDesc.fixed());
    this.ray = new game.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    this.rayGroups = igroups(GROUP.PLAYER, GROUP.STATIC | GROUP.NPC | GROUP.RAGDOLL | GROUP.PROP);
    this.ropeMat = new THREE.MeshStandardMaterial({ color: '#c9b48a', roughness: 0.9 });
    this.elasticMat = new THREE.MeshStandardMaterial({ color: '#3a3f46', roughness: 0.6 });
    this.ropeGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    // fireball particles for explosions (additive; smoke uses the shared system)
    this.hud = document.getElementById('toolinfo');
    this.selMarker = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshBasicMaterial({ color: '#5cf0ff', transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }));
    this.selMarker.renderOrder = 20;
    this.selMarker.visible = false;
    scene.add(this.selMarker);
    this.hum = null;
  }

  /* -------------------------------------------- settings / state --------------------------- */

  setTool(id) {
    if (!TOOL_DEFS.find((t) => t.id === id)) return;
    this.tool = id;
    this.pending = null;
    this.game.settings.tool = id;
    this.drawScreen();
    this.updateHud();
  }
  setSpawnKind(kind) {
    this.spawnKind = kind;
    this.game.settings.spawnKind = kind;
    this.setTool('spawner');
  }
  setting(tool, k) { return this.game.settings.tools[tool]?.[k]; }
  setSetting(tool, k, v) { this.game.settings.tools[tool][k] = v; if (tool === this.tool) this.drawScreen(); }
  setGlowColor(hex) {
    this.glow.set(hex);
    this.game.settings.physColor = hex;
    this.endGlow.material.color.copy(this.glow);
    this.light.color.copy(this.glow);
    const vm = this.vm.physgun;
    if (vm) {
      vm.glowMat.color.copy(this.glow).multiplyScalar(0.35);
      vm.glowMat.emissive.copy(this.glow);
      vm.sprite.material.color.copy(this.glow);
    }
  }
  toolName() { const t = TOOL_DEFS.find((x) => x.id === this.tool); return t ? t.name : this.tool; }
  modeLabel() {
    const w = this.game.weapons;
    if (!w || !w.def || !w.def.tool) return '';
    if (w.def.tool === 'physgun') return this.held ? 'HOLDING' : 'READY';
    return this.toolName().toUpperCase();
  }

  /** Called by the weapon system when a tool viewmodel is built. */
  attachViewmodel(kind, gm) {
    if (kind === 'physgun') {
      let glowMat = null;
      gm.model.traverse((o) => {
        if (o.isMesh && o.userData.matKey === 'glow') {
          if (!glowMat) { glowMat = o.material.clone(); glowMat.toneMapped = false; }
          o.material = glowMat;
        }
      });
      if (!glowMat) glowMat = new THREE.MeshStandardMaterial();
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDotTexture(0.0), color: this.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      sprite.scale.setScalar(0.06);
      (gm.A.beam || gm.A.muzzle).add(sprite);
      this.vm.physgun = { gm, glowMat, sprite };
      this.setGlowColor('#' + this.glow.getHexString());
    } else {
      const c = makeCanvas(256, 256);
      const tex = canvasTexture(c, { repeat: false });
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.058), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      scr.rotation.y = -Math.PI / 2;
      scr.position.x = -0.0004;
      (gm.A.screen || gm.A.sight).add(scr);
      this.vm.toolgun = { gm, canvas: c, tex };
      this.drawScreen();
    }
  }

  drawScreen() {
    const v = this.vm.toolgun;
    if (!v) return;
    const g = v.canvas.getContext('2d');
    const W = 256;
    const grd = g.createLinearGradient(0, 0, 0, W);
    grd.addColorStop(0, '#0b2a35'); grd.addColorStop(1, '#04141b');
    g.fillStyle = grd; g.fillRect(0, 0, W, W);
    g.strokeStyle = 'rgba(80,220,255,0.18)';
    for (let i = 0; i < W; i += 16) { g.beginPath(); g.moveTo(0, i); g.lineTo(W, i); g.stroke(); }
    g.fillStyle = '#8ff3ff';
    g.textAlign = 'center';
    let name = this.toolName();
    if (this.tool === 'spawner') name = propName(this.spawnKind);
    g.font = 'bold 30px sans-serif';
    const words = name.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > 230 && cur) { lines.push(cur); cur = w; } else cur = t; }
    lines.push(cur);
    lines.slice(0, 3).forEach((l, i) => g.fillText(l, W / 2, 112 + (i - (lines.length - 1) / 2) * 36));
    g.font = '18px sans-serif';
    g.fillStyle = 'rgba(143,243,255,0.7)';
    g.fillText(this.tool === 'spawner' ? 'PROP SPAWNER' : 'TOOL', W / 2, 36);
    g.fillRect(28, 210, 200, 4);
    v.tex.needsUpdate = true;
  }

  updateHud() {
    const el = this.hud;
    if (!el) return;
    const w = this.game.weapons;
    const d = w && w.def;
    if (d && d.art) return;
    if (!d || !d.tool) { el.classList.remove('show'); this.tipped = null; return; }
    el.classList.add('show');
    if (d.tool === 'physgun') {
      if (this.game.isMobile) this.tip('<span>Tap FIRE: grab, tap again: drop<br>Aim: freeze &middot; Reload: unfreeze</span>');
      else this.tip('<span>Left: grab and move &middot; Right: freeze &middot; R: unfreeze<br>Wheel: pull / push &middot; E + mouse: rotate (Shift snaps)</span>');
    } else {
      const t = TOOL_DEFS.find((x) => x.id === this.tool);
      const hint = this.game.isMobile ? t.hint.replace(/\bLeft\b/g, 'Fire').replace(/\bRight\b/g, 'Aim') : t.hint;
      this.tip(`${this.tool === 'spawner' ? `<b>${propName(this.spawnKind)}</b>` : ''}${this.pending ? '<span class="stay"><i>First point picked, now the second</i></span>' : `<span>${hint}</span>`}`);
    }
  }
  /** Put the text up only when it says something new, so the fading hint does not start over. */
  tip(html) { if (this.tipped === html) return; this.tipped = html; this.hud.innerHTML = html; }

  /* -------------------------------------------- queries ----------------------------------- */

  cast(maxDist = 400) {
    const g = this.game;
    const cam = g.camera;
    const o = cam.getWorldPosition(_v1);
    const d = cam.getWorldDirection(_v2);
    const r = this.ray;
    r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z;
    r.dir.x = d.x; r.dir.y = d.y; r.dir.z = d.z;
    let hit = g.world.castRayAndGetNormal(r, maxDist, true, undefined, this.rayGroups, g.player.collider);
    if (g.stock && (maxDist > 200 || maxDist < 4) && g.stock.ray(o, d, hit ? hit.timeOfImpact ?? hit.toi : maxDist)) hit = g.world.castRayAndGetNormal(r, maxDist, true, undefined, this.rayGroups, g.player.collider);
    const dir = d.clone();
    if (!hit) return { hit: false, point: o.clone().addScaledVector(d, 12), normal: dir.clone().negate(), dir, toi: 12 };
    const toi = hit.timeOfImpact ?? hit.toi;
    const point = o.clone().addScaledVector(d, toi);
    const info = g.colliderInfo.get(hit.collider.handle) || null;
    return { hit: true, point, normal: toV(hit.normal), dir, toi, collider: hit.collider, info };
  }

  /** The rigid body an aimed collider belongs to (props and ragdoll parts), or null. */
  bodyOf(info) {
    if (!info) return null;
    if (info.type === 'prop') return info.prop.body.isValid() ? info.prop.body : null;
    if (info.type === 'ragdoll' && info.npc.ragdoll) { const P = info.npc.ragdoll.parts[info.part]; return P && P.body.isValid() ? P.body : null; }
    return null;
  }
  visualOf(info) {
    if (info.type === 'prop') return info.prop.group;
    if (info.type === 'ragdoll' && info.npc.ragdoll) return info.npc.ragdoll.parts[info.part]?.grp || null;
    return null;
  }
  propOfBody(body) {
    for (const p of this.game.map.props) if (p.body === body) return p;
    return null;
  }
  uidOf(prop) { if (!prop.uid) prop.uid = this.uid++; return prop.uid; }

  /* -------------------------------------------- per frame --------------------------------- */

  update(dt, input) {
    const g = this.game;
    this.time += dt;
    this.shellMat.uniforms.uTime.value = this.time;
    this.beam.mat.uniforms.uTime.value = this.time;
    this.zap.mat.uniforms.uTime.value = this.time;
    this.updateFuses(dt);
    const lbl = this.modeLabel();
    if (lbl !== this.lastLabel) { this.lastLabel = lbl; if (g.ui && g.weapons) g.ui.weaponChanged(g.weapons); }
    this.updateConstraintVisuals();
    const w = g.weapons;
    const tool = w && w.def && w.def.tool;
    const active = tool && !input.menu && !g.player.dead;
    if (tool !== 'physgun' || !active) {
      if (this.held) this.release(false);
      this.beam.mesh.visible = false;
      this.endGlow.visible = false;
      this.light.intensity = 0;
      this.stopHum();
    }
    if (this.vm.physgun) {
      const vm = this.vm.physgun;
      const k = this.held ? 1 : input.fire && tool === 'physgun' ? 0.75 : 0.45;
      vm.glowMat.emissiveIntensity = (1.4 + 0.6 * Math.sin(this.time * 6)) * (0.6 + k);
      vm.sprite.scale.setScalar((0.05 + 0.03 * k) * (1 + 0.15 * Math.sin(this.time * 17)));
    }
    if (this.zapT > 0) {
      this.zapT -= dt;
      const a = Math.max(0, this.zapT / 0.14);
      this.zap.mat.uniforms.uAlpha.value = a;
      this.zap.set(this.zapFrom, _v3.copy(this.zapFrom).lerp(this.zapTo, 0.5), this.zapTo, g.camera.position, 0.035, 0.3);
      if (this.zapT <= 0) this.zap.mesh.visible = false;
    }
    this.selMarker.visible = false;
    if (this.pending) {
      const p = this.pendingWorld();
      if (p && tool === 'toolgun') { this.selMarker.position.copy(p); this.selMarker.visible = true; }
    }
    if (!active) return;
    if (tool === 'physgun') this.updatePhysgun(dt, input);
    else this.updateToolgun(dt, input);
  }

  /** True while the physics gun is rotating a held object: mouse look is suspended. */
  rotating(input) { return !!(this.held && input.rotate); }

  /** Scroll wheel while holding moves the object instead of changing weapons. */
  wheel(dy) {
    const sh = this.game.sheets && this.game.sheets.held; if (sh) { sh.dist = clamp(sh.dist * (dy > 0 ? 0.88 : 1.14), 0.4, 30); return true; }
    if (!this.held) return false;
    this.held.dist = clamp(this.held.dist * (dy > 0 ? 0.88 : 1.14), 0.8, 120);
    return true;
  }
  nudge(dir) { const sh = this.game.sheets && this.game.sheets.held; if (sh) sh.dist = clamp(sh.dist * (dir > 0 ? 1.08 : 0.92), 0.4, 30); if (this.held) this.held.dist = clamp(this.held.dist * (dir > 0 ? 1.08 : 0.92), 0.8, 120); }

  /* -------------------------------------------- physics gun ------------------------------- */

  updatePhysgun(dt, input) {
    const g = this.game;
    const cam = g.camera;
    if (g.sheets && this.updateSheetGrab(input)) return;
    if (g.isMobile) {
      // touch: one tap grabs, the next tap lets go, so both thumbs are free to move and turn it
      if (input.firePressed) { if (this.held) this.release(true); else this.tryGrab(); this.syncTouchHold(); }
    } else {
      if (input.fire && !this.held && input.firePressed) this.tryGrab();
      if (!input.fire && this.held) this.release(true);
    }
    if (this.held && input.adsPressed) { this.freezeHeld(); }
    if (input.reload) this.unfreezeAimed();
    const muzzle = this.muzzleWorld('physgun', _v3);
    let target, ctrl;
    if (this.held) {
      const h = this.held;
      if (!h.body.isValid()) { this.release(false); return; }
      if (input.rotate) {
        const k = 0.0045;
        _q1.setFromAxisAngle(_v1.set(0, 1, 0), input.mouseDX * k);
        _q2.setFromAxisAngle(_v1.set(1, 0, 0), input.mouseDY * k);
        h.rel.premultiply(_q2).premultiply(_q1);
        if (input.snap) {
          // snap the world orientation to 45 degree steps
          _q3.copy(cam.quaternion).multiply(h.rel);
          _e1.setFromQuaternion(_q3, 'YXZ');
          const s = Math.PI / 4;
          _e1.set(Math.round(_e1.x / s) * s, Math.round(_e1.y / s) * s, Math.round(_e1.z / s) * s, 'YXZ');
          _q3.setFromEuler(_e1);
          h.rel.copy(cam.quaternion).invert().multiply(_q3);
        }
      }
      const t = h.body.translation(), q = toQ(h.body.rotation());
      target = cam.getWorldPosition(new THREE.Vector3()).addScaledVector(cam.getWorldDirection(_v2), h.dist);
      const grabW = h.local.clone().applyQuaternion(q).add(toV(t));
      h.grabW = grabW;
      ctrl = muzzle.clone().addScaledVector(cam.getWorldDirection(_v2), h.dist * 0.55);
      this.beam.set(muzzle, ctrl, grabW, cam.position, 0.16, 0.6);
      this.endGlow.position.copy(grabW);
      this.endGlow.scale.setScalar(0.42 + 0.08 * Math.sin(this.time * 20));
      this.endGlow.visible = true;
      this.light.position.copy(grabW);
      this.light.intensity = 9;
      this.shellMat.uniforms.uStrength.value = 1; if (h.prop && h.prop.car && h.prop.car.skin) { const c = this.glow; h.prop.car.skin.U.uGrab.value.set(c.r, c.g, c.b, 1 + 0.25 * Math.sin(this.time * 9)); }
      this.startHum();
      if (this.hum) this.hum.f.frequency.value = 70 + Math.min(80, toV(h.body.linvel()).length() * 6);
      h.target = target;
    } else {
      this.stopHum();
      this.light.intensity = 0;
      if (input.fire) {
        // searching: the beam reaches out to whatever is aimed at
        const c = this.cast(60);
        const end = c.point;
        ctrl = muzzle.clone().lerp(end, 0.5);
        this.beam.set(muzzle, ctrl, end, cam.position, 0.06);
        this.beam.mat.uniforms.uAlpha.value = 0.6;
        this.endGlow.position.copy(end);
        this.endGlow.scale.setScalar(0.22);
        this.endGlow.visible = c.hit;
      } else {
        this.beam.mesh.visible = false;
        this.endGlow.visible = false;
      }
    }
    if (this.held) this.beam.mat.uniforms.uAlpha.value = 1;
    this.beam.mat.uniforms.uColor.value.copy(this.glow);
  }

  /** Paper, film and cloth: held by one corner, everything else hangs. Returns true while in use. */
  updateSheetGrab(input) {
    const g = this.game, S = g.sheets, cam = g.camera;
    if (S.held) {
      const drop = g.isMobile ? input.firePressed : !input.fire;
      if (drop) S.drop(); else if (input.adsPressed) { S.drop(true); g.ui.toast('Pinned'); }
      if (!S.held) { if (g.isMobile) this.syncTouchHold(); input.firePressed = false; input.adsPressed = false; this.stopHum(); return false; }
    } else {
      if (this.held || !(input.firePressed || input.reload)) return false;
      const c = this.cast(60), h = S.pick(cam.getWorldPosition(new THREE.Vector3()), cam.getWorldDirection(new THREE.Vector3()), c.hit ? c.toi + 0.03 : 60);
      if (!h) return false;
      if (input.reload) { S.unpin(h.sheet); return true; }
      S.grab(h); this.grabSound(h.point); if (g.isMobile) this.syncTouchHold();
    }
    const h = S.held, target = cam.getWorldPosition(new THREE.Vector3()).addScaledVector(cam.getWorldDirection(_v2), h.dist); S.carry(target);
    const muzzle = this.muzzleWorld('physgun', _v3).clone(), at = h.sheet.P[h.node], ctrl = muzzle.clone().addScaledVector(_v2, h.dist * 0.55);
    this.beam.set(muzzle, ctrl, at, cam.position, 0.10, 0.6); this.beam.mat.uniforms.uAlpha.value = 0.8; this.beam.mat.uniforms.uColor.value.copy(this.glow);
    this.endGlow.position.copy(at); this.endGlow.scale.setScalar(0.18); this.endGlow.visible = true; this.startHum(); return true;
  }

  /** Phone buttons mirror the grab: the trigger stays lit, TURN shows only while something is held. */
  syncTouchHold() {
    document.body.classList.toggle('phys-holding', !!(this.held || (this.game.sheets && this.game.sheets.held)));
    if (!this.held) this.turnMode = false;
    document.body.classList.toggle('phys-turn', !!this.turnMode);
  }
  toggleSnap() { this.snapMode = !this.snapMode; document.body.classList.toggle('phys-snap', this.snapMode); }
  toggleTurn() { this.turnMode = !!this.held && !this.turnMode; this.syncTouchHold(); }

  /** Steer the held body every physics step toward the beam's end (called before stepping). */
  prePhysics() {
    const h = this.held;
    if (!h || !h.target || !h.body.isValid()) return;
    const cam = this.game.camera;
    const tq = _q1.copy(cam.quaternion).multiply(h.rel);
    const t = h.body.translation(), q = toQ(h.body.rotation());
    const desired = _v1.copy(h.local).applyQuaternion(tq).negate().add(h.target);
    const lin = desired.sub(toV(t)).multiplyScalar(1 / 0.075);
    const max = 45;
    if (lin.length() > max) lin.setLength(max);
    h.body.setLinvel(plain(lin), true);
    const dq = _q2.copy(tq).multiply(q.invert());
    if (dq.w < 0) { dq.x = -dq.x; dq.y = -dq.y; dq.z = -dq.z; dq.w = -dq.w; }
    const ang = 2 * Math.acos(clamp(dq.w, -1, 1));
    const s = Math.sqrt(Math.max(1e-9, 1 - dq.w * dq.w));
    const w = _v2.set(dq.x / s, dq.y / s, dq.z / s).multiplyScalar(ang / (h.ragdoll ? 0.22 : 0.09));
    if (w.length() > 30) w.setLength(30);
    if (ang < 1e-4) w.set(0, 0, 0);
    h.body.setAngvel(plain(w), true);
  }

  tryGrab() {
    const g = this.game;
    const c = this.cast(250);
    if (!c.hit || !c.info) return;
    let info = c.info;
    if (info.type === 'npc') {
      const npc = info.npc;
      if (!npc.alive) return;
      // people go limp in the beam (conscious ragdoll) and are carried by the part that was hit
      const part = info.part || npc.classify(c.point);
      npc.toRagdoll('grabbed', { living: true });
      if (!npc.ragdoll) return;
      info = { type: 'ragdoll', npc, part: npc.ragdoll.parts[part] ? part : 'torso' };
    }
    const body = this.bodyOf(info);
    if (!body) return;
    if (this.frozen.has(body) || body.isFixed()) { body.setBodyType(g.RAPIER.RigidBodyType.Dynamic, true); this.frozen.delete(body); if (info.type === 'prop') info.prop.frozen = false; }
    const t = toV(body.translation()), q = toQ(body.rotation());
    const local = c.point.clone().sub(t).applyQuaternion(q.clone().invert());
    const rel = g.camera.quaternion.clone().invert().multiply(q);
    const vis = this.visualOf(info);
    this.held = { body, local, rel, dist: c.toi, info, prop: info.type === 'prop' ? info.prop : null, ragdoll: info.type === 'ragdoll', shells: info.type === 'prop' && info.prop.car ? [] : this.addShells(vis) };
    { const c2 = this.held.prop && this.held.prop.car; if (c2) { if (c2.rail) { c2.rail.free(false); c2.prop.rail = false; } c2.wakeUp(); } }
    if (this.held.prop) this.held.prop.held = true;
    this.grabSound(c.point);
  }

  addShells(root) {
    const out = [];
    if (!root) return out;
    const meshes = [];
    root.traverse((o) => { if (o.isMesh && !o.userData.shell && !o.userData.paint && o.geometry && o.geometry.attributes.normal) meshes.push(o); });
    for (const m of meshes) {
      const s = new THREE.Mesh(m.geometry, this.shellMat);
      s.userData.shell = true;
      s.renderOrder = 7;
      s.castShadow = false;
      m.add(s);
      out.push(s);
    }
    return out;
  }
  removeShells(list) { for (const s of list || []) s.removeFromParent(); }

  release(throwIt) {
    const h = this.held;
    if (!h) return;
    this.held = null;
    this.removeShells(h.shells);
    if (this.game.isMobile) this.syncTouchHold();
    if (h.prop) { h.prop.held = false; if (h.prop.car && h.prop.car.skin) h.prop.car.skin.U.uGrab.value.w = 0; }
    if (h.body.isValid()) {
      const v = toV(h.body.linvel());
      if (!throwIt) v.multiplyScalar(0.2);
      if (v.length() > 28) v.setLength(28);
      h.body.setLinvel(plain(v), true);
      const w = toV(h.body.angvel());
      if (w.length() > 12) w.setLength(12);
      h.body.setAngvel(plain(w), true);
    }
    this.stopHum();
  }

  freezeHeld() {
    const h = this.held;
    if (!h || !h.body.isValid()) return;
    const body = h.body;
    const at = h.grabW ? h.grabW.clone() : toV(body.translation());
    this.release(false);
    this.freezeBody(body, true);
    this.freezeFX(at);
  }
  freezeBody(body, on) {
    const g = this.game;
    const prop = this.propOfBody(body);
    if (on) {
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      body.setBodyType(g.RAPIER.RigidBodyType.Fixed, false);
      this.frozen.add(body);
      if (prop) prop.frozen = true;
    } else {
      body.setBodyType(g.RAPIER.RigidBodyType.Dynamic, true);
      this.frozen.delete(body);
      if (prop) prop.frozen = false;
    }
  }
  /** R: unfreeze the aimed body and everything constrained to it. */
  unfreezeAimed() {
    const c = this.cast(250);
    if (!c.hit) return;
    const body = this.bodyOf(c.info);
    if (!body) return;
    const set = this.connected(body);
    let n = 0;
    for (const b of set) if (this.frozen.has(b) || b.isFixed()) { this.freezeBody(b, false); n++; }
    if (n) { this.game.ui.toast(n > 1 ? `Unfroze ${n} objects` : 'Unfrozen'); this.unfreezeFX(c.point); }
  }
  /** Bodies linked to `body` through constraints (the body itself included). */
  nameOf(prop) { return prop.name || propName(prop.kind); }
  isConstrained(body) { return this.constraints.some((c) => c.a === body || c.b === body); }
  connected(body, weldOnly = false) {
    const out = new Set([body]);
    const stack = [body];
    while (stack.length) {
      const b = stack.pop();
      for (const c of this.constraints) {
        if (weldOnly && c.type !== 'weld') continue;
        const o = c.a === b ? c.b : c.b === b ? c.a : null;
        if (o && o !== this.worldBody && !out.has(o) && o.isValid()) { out.add(o); stack.push(o); }
      }
    }
    return out;
  }

  muzzleWorld(kind, out) {
    const w = this.game.weapons;
    const vm = this.vm[kind];
    const a = vm && (vm.gm.A.beam || vm.gm.A.muzzle);
    if (!a) return out.copy(this.game.camera.position);
    a.updateWorldMatrix(true, false);
    return w.vmToWorld(a.getWorldPosition(new THREE.Vector3()), out).clone();
  }

  /* -------------------------------------------- tool gun ---------------------------------- */

  updateToolgun(dt, input) {
    const fire = input.firePressed;
    // the spawner keeps firing while the trigger is held: spam-click chaos without the clicking
    if (this.tool === 'spawner' && input.fire) {
      this.autoT -= dt;
      if (fire) this.autoT = 0.35;
      else if (this.autoT <= 0) { this.autoT = 1 / Math.max(1, this.setting('spawner', 'rate') || 8); this.primary(); }
    }
    if (fire) this.primary();
    if (input.adsPressed) this.secondary();
    if (input.reload) this.reloadAction();
  }

  shoot(c, spawns = false) {
    const g = this.game;
    this.zapFrom.copy(this.muzzleWorld('toolgun', _v3));
    this.zapTo.copy(c.point);
    this.zapT = 0.14;
    this.zap.mat.uniforms.uColor.value.set('#7fe6ff');
    g.weapons.kickZ.v += 1.1;
    g.weapons.kickRot.v += 0.6;
    if (c.hit) for (let i = 0; i < 10; i++) {
      const n = c.normal;
      g.fx.sparks.spawn({ x: c.point.x, y: c.point.y, z: c.point.z, vx: n.x * rand(1, 4) + rand(-2, 2), vy: n.y * rand(1, 4) + rand(-1, 2.5), vz: n.z * rand(1, 4) + rand(-2, 2), life: rand(0.15, 0.4), color: [0.5, 0.9, 1.0], grav: 6, stretch: 0.02, maxLen: 0.1 });
    }
    if (!spawns || !g.audio.sfx('spawn')) this.zapSound(c.point);
  }

  primary() {
    const g = this.game;
    const c = this.cast(300);
    const t = this.tool;
    if (t === 'spawner') { this.shoot(c, true); this.spawnAt(c); return; }
    if (t === 'balloon') { this.shoot(c, true); this.placeBalloon(c); return; }
    if (t === 'dynamite') { this.shoot(c, true); this.placeDynamite(c); return; }
    if (t === 'duplicator') { this.shoot(c); this.paste(c); return; }
    if (!c.hit) return;
    this.shoot(c);
    const info = c.info;
    const prop = info && info.type === 'prop' ? info.prop : null;
    if (t === 'remover') {
      if (prop) { this.removeFX(prop); g.map.removeProp(prop); }
      else if (info && (info.type === 'npc' || info.type === 'ragdoll')) { this.dissolveAt(c.point); g.characters.remove(info.npc); }
      return;
    }
    if (TWO_CLICK.has(t)) { this.twoClick(c); return; }
    if (t === 'friendsaver') { const n = info && info.npc; if (n && !n.nonliving && !n.isPlayer && g.friends) g.friends.save(n); else g.ui.toast('Aim at a character'); return; }
    if (!prop) return;
    if (t === 'livery') { const c = prop && prop.car; if (!c || !c.dress) { g.ui.toast('Aim at an aircraft'); return; } const id = (g.settings.tools.livery || {}).id; c.dress(id === undefined ? null : id, false, true); if (g.menu && g.menu.liv) g.menu.liv.pick = c; return; }
    if (t === 'color') this.paint(prop, this.setting('color', 'color'));
    else if (t === 'material') this.setMaterial(prop, this.setting('material', 'mat'));
    else if (t === 'weight') this.setMass(prop, this.setting('weight', 'mass'));
    else if (t === 'physprop') this.setPhys(prop, this.setting('physprop', 'phys'), this.setting('physprop', 'gravity'));
    else if (t === 'stacker') this.stack(prop);
  }

  secondary() {
    const g = this.game;
    const t = this.tool;
    if (TWO_CLICK.has(t) && this.pending) { this.pending = null; this.updateHud(); g.ui.toast('Cancelled'); return; }
    if (t === 'spawner') { this.spawnYaw += Math.PI / 4; g.ui.toast(`Spawn rotation ${Math.round(THREE.MathUtils.radToDeg(this.spawnYaw) % 360)} deg`); return; }
    if (t === 'dynamite') { this.detonateAll(); return; }
    const c = this.cast(300);
    if (!c.hit) return;
    if (t === 'friendsaver') { const n = c.info && c.info.npc; if (n && n.mind && n.mind.saved) { this.shoot(c); g.friends.forget(n.mind.saved); n.mind.saved = null; g.ui.toast(`${n.mind.name} is no longer saved`); } return; }
    const prop = c.info && c.info.type === 'prop' ? c.info.prop : null;
    if (t === 'duplicator' && prop) { this.shoot(c); this.copyProp(prop); return; }
    if (t === 'remover' && prop) {
      this.shoot(c);
      const set = this.connected(prop.body);
      for (const b of set) { const p = this.propOfBody(b); if (p) { this.removeFX(p); g.map.removeProp(p); } }
      return;
    }
    if (t === 'livery' && prop && prop.car && prop.car.dress) { const id = prop.car.livery; if (typeof id === 'string') { this.setSetting('livery', 'id', id); g.ui.toast('Copied the paint'); } return; }
    if (t === 'color' && prop) { const hex = prop.tint || '#ffffff'; this.setSetting('color', 'color', hex); g.ui.toast(`Picked colour ${hex}`); g.onToolSettings && g.onToolSettings(); return; }
    if (t === 'weight' && prop) { g.ui.toast(`${this.nameOf(prop)}: ${prop.body.mass().toFixed(1)} kg`); }
  }

  reloadAction() {
    const g = this.game;
    const c = this.cast(300);
    if (!c.hit) return;
    const body = this.bodyOf(c.info);
    const prop = c.info && c.info.type === 'prop' ? c.info.prop : null;
    if (this.tool === 'livery' && prop && prop.car && prop.car.dress) { this.shoot(c); prop.car.dress(''); return; }
    if (this.tool === 'color' && prop) { this.paint(prop, null); return; }
    if (this.tool === 'material' && prop) { this.setMaterial(prop, null); return; }
    if (!body) return;
    if (this.tool === 'wire') { const m = this.machineOf(c.info); let k = 0; if (m) for (const w of g.devices.wires.slice()) if (w.a.dev === m.dev || w.b.dev === m.dev) { g.devices.cut(w); k++; } if (k) { this.shoot(c); g.ui.toast(`Removed ${k} cable${k > 1 ? 's' : ''}`); } return; }
    const n = this.removeConstraintsOf(body);
    if (n) { this.shoot(c); g.ui.toast(`Removed ${n} constraint${n > 1 ? 's' : ''}`); }
  }

  /* -------------------------------------------- spawning ---------------------------------- */

  spawnAt(c) {
    const g = this.game;
    const kind = this.spawnKind;
    let yaw = g.player.yaw + this.spawnYaw;
    if (this.setting('spawner', 'random')) yaw = rand(0, Math.PI * 2);
    if (kind.startsWith('rag:')) {
      const p = c.point.clone(); if (c.hit) p.addScaledVector(c.normal, c.normal.y > 0.5 ? 0.02 : 0.45); if (c.hit && c.normal.y < -0.5) p.y -= 1.9;
      const n = g.characters.spawnDummy(kind.slice(4), p, yaw + Math.PI); if (!n) return;
      if (this.setting('spawner', 'frozen')) for (const q of Object.values(n.ragdoll.parts)) this.freezeBody(q.body, true);
      g.pushUndo({ type: 'npc', obj: n }); return;
    }
    if (isSetup(kind)) { const p = c.hit && c.normal.y > 0.6 ? c.point : g.player.position.clone().add(new THREE.Vector3(-Math.sin(g.player.yaw) * 2.4, 0, -Math.cos(g.player.yaw) * 2.4)); g.pcs.setup(p.clone(), yaw); return; }
    if (isPaper(kind)) { g.spawnPaper(kind, c.hit ? c.point : g.camera.position.clone().addScaledVector(c.dir, 3), c.hit ? c.normal : null, yaw); return; }
    let prop;
    if (c.hit) prop = g.map.spawnPropAt(kind, c.point, c.normal, yaw);
    else {
      const p = g.camera.position.clone().addScaledVector(c.dir, 6);
      prop = g.map.addProp(kind, p.x, p.y, p.z, yaw, true);
    }
    if (!prop) return;
    if (this.setting('spawner', 'frozen')) this.freezeBody(prop.body, true);
    this.spawnFX(prop);
    g.pushUndo({ type: 'prop', obj: prop });
  }

  spawnFX(prop) {
    const g = this.game;
    const t = prop.body.translation();
    for (let i = 0; i < 6; i++) g.fx.dust.spawn({ x: t.x + rand(-0.2, 0.2), y: t.y + rand(-0.1, 0.2), z: t.z + rand(-0.2, 0.2), vx: rand(-0.4, 0.4), vy: rand(0.1, 0.6), vz: rand(-0.4, 0.4), life: rand(0.4, 0.8), s0: 0.08, s1: 0.4, a0: 0.25, a1: 0, color: [0.75, 0.95, 1.0], drag: 2 });
  }

  placeBalloon(c) {
    const g = this.game;
    const base = c.hit ? c.point.clone().addScaledVector(c.normal, 0.02) : c.point.clone();
    const len = this.setting('balloon', 'length');
    const pos = base.clone().add(_v1.set(0, len + 0.2, 0));
    const b = g.map.addProp('balloon', pos.x, pos.y, pos.z, rand(0, 6.28), true);
    if (!b) return;
    const lift = this.setting('balloon', 'force');
    b.body.resetForces(true);
    b.body.addForce({ x: 0, y: lift, z: 0 }, true);
    b.lift = lift;
    this.paint(b, this.setting('balloon', 'color'));
    const body = c.hit ? this.bodyOf(c.info) : null;
    // the string ties to the bottom of the balloon
    const d = assetDef('balloon');
    const tie = d ? new THREE.Vector3(0, d.meta.lo[1] + 0.02, 0) : new THREE.Vector3(0, -0.25, 0);
    const k = this.addRope(b.body, tie, body || this.worldBody, body ? this.localPoint(body, base) : base, len, 0.006, 'rope');
    g.pushUndo({ type: 'fn', undo: () => { this.removeConstraint(k); if (g.map.props.includes(b)) g.map.removeProp(b); return true; } });
  }

  placeDynamite(c) {
    const g = this.game;
    if (!c.hit) return;
    const p = g.map.spawnPropAt('dynamite', c.point, c.normal, g.player.yaw);
    if (!p) return;
    const body = this.bodyOf(c.info);
    if (body) this.weldBodies(p.body, body, c.point, false);
    else if (c.normal.y < 0.7) this.freezeBody(p.body, true);
    const fuse = { prop: p, t: this.setting('dynamite', 'delay'), power: this.setting('dynamite', 'power') };
    p.fuse = fuse;
    this.fuses.push(fuse);
    g.pushUndo({ type: 'prop', obj: p });
  }
  detonateAll() {
    let n = 0;
    for (const f of this.fuses) { if (f.t > 0.05) { f.t = 0.05 + n * 0.08; n++; } }
    if (n) this.game.ui.toast(`Detonating ${n}`);
  }
  updateFuses(dt) {
    const g = this.game;
    for (let i = this.fuses.length - 1; i >= 0; i--) {
      const f = this.fuses[i];
      const p = f.prop;
      if (!g.map.props.includes(p)) { this.fuses.splice(i, 1); continue; }
      f.t -= dt * g.timeScale;
      const d = assetDef('dynamite');
      const t = p.body.translation(), q = toQ(p.body.rotation());
      const top = _v1.set(0, d ? d.meta.hi[1] : 0.12, 0).applyQuaternion(q).add(toV(t));
      if (Math.random() < 0.7) g.fx.sparks.spawn({ x: top.x, y: top.y, z: top.z, vx: rand(-1, 1), vy: rand(0.5, 2.5), vz: rand(-1, 1), life: rand(0.1, 0.3), color: [1, 0.75, 0.35], grav: 6, stretch: 0.02, maxLen: 0.06 });
      if (Math.random() < 0.2) g.fx.smoke.spawn({ x: top.x, y: top.y, z: top.z, vx: 0, vy: 0.4, vz: 0, life: 1.2, s0: 0.03, s1: 0.2, a0: 0.2, a1: 0, color: [0.7, 0.7, 0.7], drag: 1, grav: -0.2 });
      if (f.t <= 0) {
        this.fuses.splice(i, 1);
        this.explode(toV(t), f.power, 6 * Math.sqrt(f.power), p);
      }
    }
  }

  stack(prop) {
    if (prop.frag) { this.game.ui.toast('Broken pieces cannot be stacked'); return; }
    const g = this.game;
    const n = Math.round(this.setting('stacker', 'count'));
    const dir = this.setting('stacker', 'dir');
    const weld = this.setting('stacker', 'weld');
    const q = toQ(prop.body.rotation());
    const t = toV(prop.body.translation());
    const d = assetDef(prop.kind);
    const size = d ? new THREE.Vector3(d.meta.hi[0] - d.meta.lo[0], d.meta.hi[1] - d.meta.lo[1], d.meta.hi[2] - d.meta.lo[2]) : prop.size.clone();
    const axis = dir === 'up' ? new THREE.Vector3(0, size.y, 0) : dir === 'down' ? new THREE.Vector3(0, -size.y, 0) : dir === 'front' ? new THREE.Vector3(0, 0, size.z) : new THREE.Vector3(size.x, 0, 0);
    axis.multiplyScalar(1.005).applyQuaternion(q);
    let prev = prop;
    const made = [];
    for (let i = 1; i <= n; i++) {
      const p = t.clone().addScaledVector(axis, i);
      const np = g.map.addProp(prop.kind, p.x, p.y, p.z, 0, true, q);
      if (!np) break;
      this.copyLook(prop, np);
      if (prop.frozen) this.freezeBody(np.body, true);
      if (weld) this.weldBodies(np.body, prev.body, p.clone().addScaledVector(axis, -0.5), true);
      prev = np;
      made.push(np);
    }
    g.pushUndo({ type: 'fn', undo: () => { let k = 0; for (const p of made) if (g.map.props.includes(p)) { g.map.removeProp(p); k++; } return k > 0; } });
  }

  copyProp(prop) {
    if (prop.frag) { this.game.ui.toast('Broken pieces cannot be copied'); return; }
    const set = this.connected(prop.body, true);
    const items = [];
    const q0 = toQ(prop.body.rotation()), t0 = toV(prop.body.translation());
    const yaw0 = new THREE.Euler().setFromQuaternion(q0, 'YXZ').y;
    const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw0);
    const yawInv = yawQ.clone().invert();
    const index = new Map();
    for (const b of set) {
      const p = this.propOfBody(b);
      if (!p || p.asChild) continue;
      index.set(b, items.length);
      items.push({
        kind: p.kind, frozen: p.frozen, tint: p.tint || null, mat: p.matOverride || null,
        off: toV(b.translation()).sub(t0).applyQuaternion(yawInv), rot: yawInv.clone().multiply(toQ(b.rotation())),
      });
    }
    const welds = [];
    for (const c of this.constraints) if (c.type === 'weld' && index.has(c.a) && index.has(c.b)) welds.push([index.get(c.a), index.get(c.b), c.strength ?? 100]);
    let minY = Infinity;
    for (const it of items) { const d = assetDef(it.kind); minY = Math.min(minY, it.off.y + (d ? d.meta.lo[1] : -0.3)); }
    const wires = [], at = (d) => index.get(d.prop.body);
    for (const w of this.game.devices.wires) if (at(w.a.dev) !== undefined && at(w.b.dev) !== undefined) wires.push([at(w.a.dev), w.a.p.clone(), at(w.b.dev), w.b.p.clone()]);
    this.copy = { items, welds, wires, minY, yaw0 };
    this.game.ui.toast(items.length > 1 ? `Copied ${items.length} props` : `Copied ${this.nameOf(prop)}`);
  }

  paste(c) {
    const g = this.game;
    const cp = this.copy;
    if (!cp) { g.ui.toast('Right click a prop to copy it first'); return; }
    if (!c.hit) return;
    const yaw = g.player.yaw + Math.PI;
    const yq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const base = c.point.clone().add(new THREE.Vector3(0, -cp.minY + 0.03, 0));
    const made = [];
    for (const it of cp.items) {
      const p = it.off.clone().applyQuaternion(yq).add(base);
      const q = yq.clone().multiply(it.rot);
      const np = g.map.addProp(it.kind, p.x, p.y, p.z, 0, true, q);
      if (!np) continue;
      if (it.tint) this.paint(np, it.tint);
      if (it.mat) this.setMaterial(np, it.mat);
      if (it.frozen) this.freezeBody(np.body, true);
      made.push(np);
    }
    for (const [a, la, b, lb] of cp.wires || []) if (made[a] && made[b]) g.devices.connect(made[a], la, made[b], lb);
    for (const [a, b, s] of cp.welds) if (made[a] && made[b]) this.weldBodies(made[a].body, made[b].body, toV(made[a].body.translation()), true, s);
    g.pushUndo({ type: 'fn', undo: () => { let k = 0; for (const p of made) if (g.map.props.includes(p)) { g.map.removeProp(p); k++; } return k > 0; } });
  }

  /* -------------------------------------------- looks / properties ------------------------- */

  /** The held prop was rebuilt (it broke): put the glow back on its new meshes. */
  reshell() { const h = this.held; if (!h || !h.prop) return; this.removeShells(h.shells); h.shells = this.addShells(h.prop.group); }

  propMaterial(prop, key) {
    // per-prop material copies only when the prop is painted
    const get = prop.ds ? dsMaterial : assetMaterial, base = prop.matOverride ? get(prop.matOverride) : get(key);
    if (!base) return null;
    if (!prop.tint) return base;
    prop._mats = prop._mats || {};
    const k = (prop.matOverride || key) + prop.tint;
    if (!prop._mats[k]) {
      const m = base.clone();
      m.color = base.color.clone().multiply(new THREE.Color(prop.tint)).multiplyScalar(1.6);
      prop._mats[k] = m;
    }
    return prop._mats[k];
  }
  applyLook(prop) {
    prop.group.traverse((o) => {
      if (!o.isMesh || o.userData.shell || !o.userData.matKey) return;
      const c = prop.custom && prop.custom[o.userData.full], m = c || this.propMaterial(prop, o.userData.matKey);
      if (m) o.material = m;
    });
  }
  paint(prop, hex) {
    prop.tint = hex;
    if (prop._mats) { for (const m of Object.values(prop._mats)) m.dispose(); prop._mats = null; }
    this.applyLook(prop);
  }
  setMaterial(prop, key) {
    prop.matOverride = key;
    if (prop._mats) { for (const m of Object.values(prop._mats)) m.dispose(); prop._mats = null; }
    this.applyLook(prop);
  }
  copyLook(from, to) { if (from.tint) this.paint(to, from.tint); if (from.matOverride) this.setMaterial(to, from.matOverride); }
  setMass(prop, kg) {
    const b = prop.body;
    let vol = 0;
    for (const c of prop.cols) vol += c.volume();
    for (const c of prop.cols) c.setDensity(kg / Math.max(1e-6, vol));
    b.recomputeMassPropertiesFromColliders();
    b.wakeUp();
    this.game.ui.toast(`${this.nameOf(prop)}: ${Math.round(kg)} kg`);
  }
  setPhys(prop, cls, gravity) {
    const P = cls === 'ice' ? { friction: 0.0, restitution: 0.02 } : PHYS[cls] || physClass(cls);
    for (const c of prop.cols) { c.setFriction(P.friction); c.setRestitution(P.restitution); }
    const R = this.game.RAPIER;
    if (R.CoefficientCombineRule) {
      for (const c of prop.cols) {
        if (c.setRestitutionCombineRule) c.setRestitutionCombineRule(cls === 'bouncy' ? R.CoefficientCombineRule.Max : R.CoefficientCombineRule.Average);
        if (c.setFrictionCombineRule) c.setFrictionCombineRule(cls === 'ice' ? R.CoefficientCombineRule.Min : R.CoefficientCombineRule.Average);
      }
    }
    prop.body.setGravityScale(gravity ? 1 : 0, true);
    if (P.surface) prop.surface = P.surface;
    this.game.ui.toast(`${this.nameOf(prop)}: ${PHYS_CHOICES.find((x) => x[0] === cls)?.[1] || cls}${gravity ? '' : ', no gravity'}`);
  }

  /* -------------------------------------------- constraints -------------------------------- */

  localPoint(body, p) {
    const t = toV(body.translation()), q = toQ(body.rotation());
    return p.clone().sub(t).applyQuaternion(q.invert());
  }
  pendingWorld() {
    const P = this.pending;
    if (!P) return null;
    if (P.body === this.worldBody) return P.point;
    if (!P.body.isValid()) { this.pending = null; return null; }
    return P.local.clone().applyQuaternion(toQ(P.body.rotation())).add(toV(P.body.translation()));
  }

  /** The machine a click landed on: the prop itself, or the machine its moving part belongs to. */
  machineOf(info) { const p = info && info.type === 'prop' ? info.prop : null; return !p ? null : p.dev ? p : p.devPart ? p.devPart.prop : null; }
  wireClick(c) {
    const g = this.game, p = this.machineOf(c.info);
    if (!p) { g.ui.toast(this.pending ? 'Pick what to connect it to' : 'Pick a console, PC, screen, button, switch, sensor, timer or battery'); return; }
    const local = c.point.clone().sub(toV(p.body.translation())).applyQuaternion(toQ(p.body.rotation()).invert());
    if (!this.pending) { this.pending = { body: p.body, wire: p, local }; this.updateHud(); return; }
    const A = this.pending; this.pending = null; this.updateHud();
    if (!A.wire || !g.map.props.includes(A.wire) || A.wire === p) { g.ui.toast('Pick something else'); return; }
    if (p.dev.kind === 'battery' && A.wire.dev.kind !== 'battery') { const w = g.devices.connect(p, local, A.wire, A.local); if (w) { g.pushUndo({ type: 'fn', undo: () => g.devices.cut(w) }); g.ui.toast('Wired'); } return; }
    if (g.devices.refuse(A.wire.dev, p.dev)) { g.ui.toast(g.devices.refuse(A.wire.dev, p.dev)); return; }
    const w = g.devices.connect(A.wire, A.local, p, local); if (w) { g.pushUndo({ type: 'fn', undo: () => g.devices.cut(w) }); g.ui.toast(w.av ? `${w.a.dev.prop.meta.name} connected to ${w.b.dev.prop.meta.name}` : 'Wired'); }
  }
  twoClick(c) {
    const g = this.game;
    const t = this.tool;
    if (t === 'wire') { this.wireClick(c); return; }
    let body = this.bodyOf(c.info);
    const prop = c.info && c.info.type === 'prop' ? c.info.prop : null;
    if (t === 'nocollide' && !prop) return;
    if (!this.pending) {
      if (!body) { g.ui.toast('Pick a prop or ragdoll first'); return; }
      this.pending = { body, local: this.localPoint(body, c.point), point: c.point.clone(), normal: c.normal.clone(), prop };
      this.updateHud();
      return;
    }
    const A = this.pending;
    this.pending = null;
    this.updateHud();
    if (!A.body.isValid()) return;
    if (!body) body = this.worldBody;
    if (body === A.body) { g.ui.toast('Pick something else'); return; }
    const pA = A.local.clone().applyQuaternion(toQ(A.body.rotation())).add(toV(A.body.translation()));
    let k = null;
    if (t === 'weld') k = this.weldBodies(A.body, body, pA, this.setting('weld', 'nocollide'), this.setting('weld', 'strength') ?? 70);
    else if (t === 'ballsocket') k = this.addJoint('ballsocket', A.body, body, [g.RAPIER.JointData.spherical(plain(A.local), plain(this.bodyLocal(body, pA)))], false);
    else if (t === 'axis') {
      // a hinge as two ball joints on the axis line (keeps both bodies where they are)
      const n = A.normal.clone().normalize();
      const p1 = pA.clone().addScaledVector(n, 0.06), p2 = pA.clone().addScaledVector(n, -0.06);
      k = this.addJoint('axis', A.body, body, [
        g.RAPIER.JointData.spherical(plain(this.bodyLocal(A.body, p1)), plain(this.bodyLocal(body, p1))),
        g.RAPIER.JointData.spherical(plain(this.bodyLocal(A.body, p2)), plain(this.bodyLocal(body, p2))),
      ], false);
    } else if (t === 'rope') {
      const len = pA.distanceTo(c.point) + this.setting('rope', 'slack');
      k = this.addRope(A.body, A.local, body, this.bodyLocal(body, c.point), len, this.setting('rope', 'width'), 'rope');
    } else if (t === 'elastic') {
      const len = pA.distanceTo(c.point);
      k = this.addRope(A.body, A.local, body, this.bodyLocal(body, c.point), len, 0.012, 'elastic');
    } else if (t === 'nocollide') {
      if (!A.prop || !prop) return;
      this.setNoCollide(A.prop, prop, true);
      g.pushUndo({ type: 'fn', undo: () => { this.setNoCollide(A.prop, prop, false); return true; } });
      g.ui.toast('No collide applied');
      return;
    }
    if (k) {
      g.pushUndo({ type: 'fn', undo: () => this.removeConstraint(k) });
      g.ui.toast(`${this.toolName()} created`);
    }
  }
  bodyLocal(body, p) { return body === this.worldBody ? p.clone() : this.localPoint(body, p); }

  addJoint(type, a, b, datas, contacts) {
    const w = this.game.world;
    const joints = datas.map((d) => { const j = w.createImpulseJoint(d, a, b, true); j.setContactsEnabled(contacts); return j; });
    const k = { type, a, b, joints };
    this.constraints.push(k);
    a.wakeUp(); if (b !== this.worldBody) b.wakeUp();
    return k;
  }
  weldBodies(a, b, at, nocollide, strength = 100) {
    const R = this.game.RAPIER;
    const qa = toQ(a.rotation()), qb = b === this.worldBody ? new THREE.Quaternion() : toQ(b.rotation());
    const f2 = qb.clone().invert().multiply(qa);
    const k = this.addJoint('weld', a, b, [R.JointData.fixed(plain(this.bodyLocal(a, at)), { x: 0, y: 0, z: 0, w: 1 }, plain(this.bodyLocal(b, at)), { x: f2.x, y: f2.y, z: f2.z, w: f2.w })], !nocollide);
    k.strength = strength; k.at = this.bodyLocal(a, at).clone(); k.bt = this.bodyLocal(b, at).clone(); if (strength < 100) this.weldCount = (this.weldCount || 0) + 1;
    return k;
  }
  addRope(a, la, b, lb, len, width, kind) {
    const R = this.game.RAPIER;
    const data = kind === 'elastic'
      ? R.JointData.spring(len, this.setting('elastic', 'stiffness'), this.setting('elastic', 'damping'), plain(la), plain(lb))
      : R.JointData.rope(len, plain(la), plain(lb));
    const k = this.addJoint(kind, a, b, [data], true);
    k.la = la.clone(); k.lb = lb.clone();
    k.mesh = new THREE.Mesh(this.ropeGeo, kind === 'elastic' ? this.elasticMat : this.ropeMat);
    k.mesh.castShadow = true;
    k.width = width;
    this.game.scene.add(k.mesh);
    return k;
  }
  removeConstraint(k) {
    const i = this.constraints.indexOf(k);
    if (i < 0) return false;
    this.constraints.splice(i, 1);
    const w = this.game.world;
    for (const j of k.joints) if (j.isValid && j.isValid()) w.removeImpulseJoint(j, true);
    if (k.mesh) k.mesh.removeFromParent();
    if (k.a.isValid()) k.a.wakeUp();
    if (k.b !== this.worldBody && k.b.isValid()) k.b.wakeUp();
    return true;
  }
  removeConstraintsOf(body) {
    let n = 0;
    for (const k of this.constraints.slice()) if (k.a === body || k.b === body) { this.removeConstraint(k); n++; }
    return n;
  }
  clearConstraints() {
    for (const k of this.constraints.slice()) this.removeConstraint(k);
    this.noCollide.clear();
    if (this.game.devices) for (const w of this.game.devices.wires.slice()) this.game.devices.cut(w);
    this.fuses.length = 0;
    this.frozen.clear();
    if (this.held) this.release(false);
    this.pending = null;
  }
  updateConstraintVisuals() {
    const a = _v1, b = _v2;
    for (let i = this.constraints.length - 1; i >= 0; i--) {
      const k = this.constraints[i];
      const okA = k.a.isValid(), okB = k.b === this.worldBody || k.b.isValid();
      if (!okA || !okB) { this.constraints.splice(i, 1); if (k.mesh) k.mesh.removeFromParent(); continue; }
      if (!k.mesh) continue;
      a.copy(k.la).applyQuaternion(toQ(k.a.rotation())).add(toV(k.a.translation()));
      if (k.b === this.worldBody) b.copy(k.lb); else b.copy(k.lb).applyQuaternion(toQ(k.b.rotation())).add(toV(k.b.translation()));
      const len = a.distanceTo(b);
      k.mesh.position.copy(a);
      k.mesh.lookAt(b);
      k.mesh.scale.set(k.width * 0.5, k.width * 0.5, Math.max(0.001, len));
    }
  }

  setNoCollide(pa, pb, on) {
    const R = this.game.RAPIER;
    const ua = this.uidOf(pa), ub = this.uidOf(pb);
    const key = ua < ub ? `${ua}|${ub}` : `${ub}|${ua}`;
    if (on) this.noCollide.add(key); else this.noCollide.delete(key);
    for (const p of [pa, pb]) for (const c of p.cols) c.setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS);
  }
  /** Contact filter: true when the pair was marked no-collide. */
  ignorePair(ia, ib) {
    if (!this.noCollide.size || !ia || !ib || ia.type !== 'prop' || ib.type !== 'prop') return false;
    const ua = ia.prop.uid, ub = ib.prop.uid;
    if (!ua || !ub) return false;
    return this.noCollide.has(ua < ub ? `${ua}|${ub}` : `${ub}|${ua}`);
  }

  /** A prop is leaving the world: drop everything that referenced it. */
  onPropRemoved(prop) {
    if (this.held && this.held.prop === prop) { this.removeShells(this.held.shells); this.held = null; this.stopHum(); }
    for (const k of this.constraints.slice()) if (k.a === prop.body || k.b === prop.body) this.removeConstraint(k);
    this.frozen.delete(prop.body);
    if (this.pending && this.pending.body === prop.body) this.pending = null;
    if (prop._mats) for (const m of Object.values(prop._mats)) m.dispose();
  }

  /* -------------------------------------------- damage / explosions ------------------------ */

  damageProp(prop, dmg, point) {
    if (!prop.meta || !prop.meta.explosive || prop.exploding) return;
    prop.hp -= dmg;
    if (prop.hp <= 0) {
      prop.exploding = true;
      const E = prop.meta.explosive;
      setTimeout(() => {
        if (!this.game.map.props.includes(prop)) return;
        this.explode(toV(prop.body.translation()), E.power ?? 1, E.radius ?? 7, prop);
      }, rand(60, 220));
    } else if (point && prop.meta.explosive && prop.hp < 25) {
      // a punctured tank vents a burst of flame
      const g = this.game;
      for (let i = 0; i < 4; i++) g.fx.fire.spawn({ x: point.x, y: point.y, z: point.z, vx: rand(-0.5, 0.5), vy: rand(0.5, 1.5), vz: rand(-0.5, 0.5), life: rand(0.3, 0.6), s0: 0.1, s1: 0.4, a0: 0.9, a1: 0, color: [1, 0.55, 0.2], drag: 2, grav: -1 });
    }
  }
  /** Newton-seconds a weld of the given durability (1-99) takes before it lets go; 100 never does. */
  static weldLimit(s) { return s >= 100 ? Infinity : 8 * Math.pow(1.085, s); }
  /** Every knock a prop takes loads the welds that hold it (f in N over a step of h seconds). */
  onLoad(prop, f, h) {
    if (!this.weldCount) return;
    const w = prop.body.mass() * 9.81 * h * 1.6, J = f * h - w; if (J > 4) this.shock(prop, J);
  }
  shock(prop, J) {
    for (const c of this.constraints) {
      if (c.type !== 'weld' || !(c.strength < 100) || (c.a !== prop.body && c.b !== prop.body)) continue;
      const lim = ToolSystem.weldLimit(c.strength); c.wear = (c.wear || 0) * 0.97 + (J > lim * 0.35 ? J * 0.22 : 0);
      if (J > lim || c.wear > lim) this.snapped.add(c);
    }
  }
  /** Welds also give when something wrenches the two sides apart (the physics gun, a crane, a blast). */
  updateWelds() {
    if (this.weldCount) for (const c of this.constraints) {
      if (c.type !== 'weld' || !(c.strength < 100) || !c.a.isValid() || (c.b !== this.worldBody && !c.b.isValid())) continue;
      const pa = _v1.copy(c.at).applyQuaternion(toQ(c.a.rotation())).add(toV(c.a.translation())), pb = _v2.copy(c.bt); if (c.b !== this.worldBody) pb.applyQuaternion(toQ(c.b.rotation())).add(toV(c.b.translation()));
      if (pa.distanceTo(pb) > 0.03 + c.strength * 0.0035) this.snapped.add(c);
    }
    if (this.snapped.size) { for (const c of this.snapped) this.breakWeld(c); this.snapped.clear(); }
  }
  breakWeld(c) {
    if (!this.constraints.includes(c)) return;
    const g = this.game, b = c.a.isValid() && c.a !== this.worldBody ? c.a : c.b, p = c.at && b.isValid() ? c.at.clone().applyQuaternion(toQ(b.rotation())).add(toV(b.translation())) : toV(c.a.translation());
    this.removeConstraint(c);
    for (let i = 0; i < 22; i++) g.fx.sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: rand(-3, 3), vy: rand(-0.5, 3.5), vz: rand(-3, 3), life: rand(0.2, 0.7), color: [1, rand(0.55, 0.85), 0.35], grav: 9.8, stretch: 0.03, maxLen: 0.2, bounce: true });
    for (let i = 0; i < 4; i++) g.fx.smoke.spawn({ x: p.x, y: p.y, z: p.z, vx: rand(-0.2, 0.2), vy: rand(0.2, 0.6), vz: rand(-0.2, 0.2), life: rand(0.8, 1.5), s0: 0.06, s1: 0.35, a0: 0.35, a1: 0, color: [0.5, 0.5, 0.5], drag: 1.5, grav: -0.2 });
    if (g.audio.ready) { g.audio.noiseHit(p, 'bandpass', 2400, 1.2, 0.9, 0.06); g.audio.tone(p, 'triangle', 760, 240, 0.4, 0.18); g.audio.tone(p, 'sine', 190, 80, 0.4, 0.12); }
    if (this.weldToastT === undefined || g.simTime - this.weldToastT > 1.5) { this.weldToastT = g.simTime; g.ui.toast('Weld broke'); }
  }

  /** Hard knocks set off explosives (called from the contact-force events). */
  onImpact(prop, force) {
    // ignore the settling knocks right after a spawn; a real slam (thrown, dropped from height) counts
    if (!prop.meta || !prop.meta.explosive || this.game.simTime - (prop.born || 0) < 0.8 || (this.game.net && this.game.net.others(prop))) return; // on a server the one who has it decides
    if (force > prop.body.mass() * 900) this.damageProp(prop, 45, null);
  }

  explode(pos, power = 1, radius = 7, src = null) {
    const g = this.game; if (g.snow && g.snow.on) g.snow.crater(pos.x, pos.y, pos.z, clamp(0.35 + radius * 0.16 * Math.sqrt(power), 0.4, 9));
    if (src && g.map.props.includes(src)) g.map.removeProp(src); if (g.friends && power > 0.3) g.friends.note('explosion', { at: pos.clone() });
    if (g.wrathblood) g.wrathblood.push(pos, power, radius); const R2 = radius * radius, big = []; g.flora.blast(pos, power, radius); if (g.crowd) g.crowd.blast(pos, power, radius); if (g.map.folk) g.map.folk.blast(pos, power, radius); if (g.stock) g.stock.blast(pos, power, radius);
    // props: shoved outward, explosives chain-react
    for (const p of g.map.props.slice()) {
      const t = toV(p.body.translation());
      if (p.still && p.sect) { if (g.destruction && t.distanceTo(pos) < radius + p.size.length() / 2) big.push([t.distanceTo(pos), p]); continue; }
      const d2 = t.distanceToSquared(pos);
      if (d2 > R2) continue;
      const d = Math.sqrt(d2);
      const fall = 1 - d / radius;
      if (p.meta && p.meta.explosive) { this.damageProp(p, 120 * fall + 10, null); }
      else if (g.destruction) g.destruction.blast(p, pos, power, radius);
      if (!p.body.isDynamic()) continue;
      const dir = t.sub(pos).normalize();
      dir.y += 0.35;
      dir.normalize();
      const m = p.body.mass();
      const dv = Math.min(28, (power * 260 * fall * fall) / Math.max(1, Math.sqrt(m)) + power * 8 * fall * Math.min(1, Math.sqrt(200 / Math.max(1, m))));
      p.body.applyImpulse(plain(dir.multiplyScalar(m * dv)), true);
      p.body.applyTorqueImpulse({ x: rand(-1, 1) * m * fall, y: rand(-1, 1) * m * fall, z: rand(-1, 1) * m * fall }, true);
    }
    // aircraft sections: nearest first, one after another over the next frames
    { const at = pos.clone(); for (const [, p] of big.sort((a, b) => a[0] - b[0])) g.wrecks.jobs.push(() => { if (p.body.isValid() && g.map.props.includes(p)) g.destruction.blast(p, at, power, radius); }); }
    // people
    for (const npc of g.characters.npcs.slice()) {
      const body = npc.alive ? npc.body : npc.ragdoll ? npc.ragdoll.parts.torso.body : null;
      if (!body || !body.isValid()) continue;
      const t = toV(body.translation());
      const d = t.distanceTo(pos);
      if (d > radius) continue;
      const fall = 1 - d / radius;
      const dir = t.clone().sub(pos).normalize();
      dir.y = Math.max(dir.y, 0.25);
      dir.normalize();
      if (npc.alive || npc.living) {
        g.characters.onBulletHit({ type: npc.alive ? 'npc' : 'ragdoll', npc, part: 'torso' }, {
          point: t, dir, normal: dir.clone().negate(), impulse: 30 * power * fall, power: 1.6, damage: 220 * power * fall * fall + 20 * fall, byNPC: true, from: pos, blast: true,
        });
      }
      if (npc.ragdoll) for (const P of Object.values(npc.ragdoll.parts)) {
        if (!P.body.isValid()) continue;
        const m = P.body.mass();
        P.body.applyImpulse(plain(dir.clone().multiplyScalar(m * Math.min(22, power * 26 * fall))), true);
      }
    }
    // the player
    const pl = g.player;
    const pp = pl.position.clone().add(_v1.set(0, 0.9, 0));
    const dp = pp.distanceTo(pos);
    if (dp < radius) {
      const fall = 1 - dp / radius;
      pl.hurt(Math.round(95 * power * fall * fall), pos, 'blast');
      const dir = pp.sub(pos).normalize();
      pl.velocity.addScaledVector(dir, 9 * power * fall);
      pl.velocity.y = Math.max(pl.velocity.y, 4 * power * fall);
    }
    const near = g.camera.position.distanceTo(pos);
    if (near < radius * 3) pl.addRecoil(rand(0.03, 0.07) * Math.max(0, 1 - near / (radius * 3)) * 2, rand(-0.04, 0.04));
    this.explosionFX(pos, power);
  }

  explosionFX(pos, power) {
    const g = this.game;
    const s = Math.sqrt(power);
    g.muzzleLight.position.copy(pos);
    g.muzzleLight.intensity = 900 * s;
    g.plumes.blast(pos, 2.3 * s, { fuel: power > 1.5 ? 1 : 0.7 });
    this.scorch(pos, s);
    this.boomSound(pos, power);
  }
  scorch(pos, s) {
    const decals = this.game.decals;
    if (!decals || !decals.surfaceAt) return;
    const n = new THREE.Vector3(0, 1, 0);
    const p = pos.clone();
    const g = this.game;
    const hit = g.world.castRay(new g.RAPIER.Ray({ x: p.x, y: p.y + 0.5, z: p.z }, { x: 0, y: -1, z: 0 }), 3, true, undefined, igroups(GROUP.PLAYER, GROUP.STATIC));
    if (!hit) return;
    p.y = p.y + 0.5 - (hit.timeOfImpact ?? hit.toi);
    const surf = decals.surfaceAt(p, n);
    if (!surf) return;
    const [u, v] = decals.uvOf(surf, p);
    decals.paint(surf, u, v, 1.6 * s, (ctx, x, y, ppm) => {
      const R = 1.3 * s * ppm;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, 'rgba(10,8,6,0.85)'); gr.addColorStop(0.5, 'rgba(20,16,12,0.5)'); gr.addColorStop(1, 'rgba(20,16,12,0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    });
  }

  removeFX(prop) {
    const t = prop.body.translation();
    this.dissolveAt(toV(t));
  }
  dissolveAt(p) {
    const g = this.game;
    for (let i = 0; i < 18; i++) g.fx.sparks.spawn({ x: p.x + rand(-0.3, 0.3), y: p.y + rand(-0.3, 0.3), z: p.z + rand(-0.3, 0.3), vx: rand(-2, 2), vy: rand(0, 3), vz: rand(-2, 2), life: rand(0.2, 0.5), color: [0.6, 0.9, 1], grav: 2, stretch: 0.03, maxLen: 0.15 });
    for (let i = 0; i < 6; i++) g.fx.dust.spawn({ x: p.x + rand(-0.2, 0.2), y: p.y + rand(-0.2, 0.2), z: p.z + rand(-0.2, 0.2), vx: rand(-0.3, 0.3), vy: rand(0.2, 0.8), vz: rand(-0.3, 0.3), life: rand(0.5, 0.9), s0: 0.15, s1: 0.6, a0: 0.3, a1: 0, color: [0.7, 0.9, 1], drag: 2 });
    if (g.audio.ready) { g.audio.tone(p, 'sine', 1800, 300, 0.12, 0.25); g.audio.noiseHit(p, 'highpass', 3000, 0.7, 0.12, 0.2); }
  }
  freezeFX(p) {
    const g = this.game;
    const c = [this.glow.r, this.glow.g, this.glow.b];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.fx.sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * 3, vy: rand(-0.5, 0.5), vz: Math.sin(a) * 3, life: 0.35, color: c, grav: 0, drag: 3, stretch: 0.04, maxLen: 0.2 });
    }
    if (g.audio.ready) { g.audio.tone(p, 'triangle', 1400, 1900, 0.15, 0.18); g.audio.tone(p, 'sine', 700, 950, 0.12, 0.25, 0.04); }
    g.ui.toast('Frozen');
  }
  unfreezeFX(p) {
    const g = this.game;
    if (g.audio.ready) g.audio.tone(p, 'triangle', 1900, 900, 0.14, 0.2);
  }

  /* -------------------------------------------- sounds ------------------------------------- */

  zapSound(p) {
    const a = this.game.audio;
    if (!a.ready) return;
    a.tone(null, 'sawtooth', 2400, 600, 0.06, 0.09, 0, 0.02);
    a.tone(null, 'square', 5200, 3800, 0.025, 0.05, 0, 0);
    a.noiseHit(p, 'bandpass', 4200, 2, 0.12, 0.06);
  }
  grabSound(p) {
    const a = this.game.audio;
    if (!a.ready) return;
    a.tone(null, 'sine', 220, 520, 0.18, 0.15, 0, 0.05);
    a.noiseHit(p, 'bandpass', 1800, 3, 0.1, 0.12);
  }
  startHum() {
    const a = this.game.audio;
    if (this.hum || !a.ready) return;
    const ac = a.ctx;
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 72;
    const o2 = ac.createOscillator(); o2.type = 'sine'; o2.frequency.value = 145;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 6;
    const lfo = ac.createOscillator(); lfo.frequency.value = 7;
    const lg = ac.createGain(); lg.gain.value = 120;
    lfo.connect(lg); lg.connect(f.frequency);
    const g = ac.createGain(); g.gain.value = 0;
    g.gain.setTargetAtTime(0.07, ac.currentTime, 0.05);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(a.master);
    o.start(); o2.start(); lfo.start();
    this.hum = { o, o2, lfo, g, f: o };
  }
  stopHum() {
    const h = this.hum;
    if (!h) return;
    this.hum = null;
    const ac = this.game.audio.ctx;
    h.g.gain.setTargetAtTime(0, ac.currentTime, 0.05);
    const t = ac.currentTime + 0.3;
    h.o.stop(t); h.o2.stop(t); h.lfo.stop(t);
  }
  boomSound(pos, power) {
    const a = this.game.audio;
    if (!a.ready) return;
    const v = Math.min(1.4, 0.7 + power * 0.3);
    a.noiseHit(pos, 'lowpass', 180, 0.7, v, 1.6, { reverb: 0.6, sweep: 0.4 });
    a.noiseHit(pos, 'lowpass', 900, 0.6, v * 0.7, 0.5, { reverb: 0.4, sweep: 0.3 });
    a.noiseHit(pos, 'bandpass', 2600, 0.8, v * 0.35, 0.25, { reverb: 0.3 });
    a.tone(pos, 'sine', 90, 32, v * 0.8, 1.1, 0, 0.4);
    for (let i = 0; i < 6; i++) a.noiseHit(pos, 'highpass', 3000, 1, 0.05 * v, 0.04, { delay: rand(0.1, 0.9) });
  }
}
