// Keeps the game smooth: a steady number of pictures per second, a resolution the device can keep up with,
// cheaper shadows on phones, and everything the graphics card needs prepared behind the loading screens.
import * as THREE from 'three';
import { PropLod, FolkLod } from './lod.js';
import { materialKeys, assetMaterial, dsMaterial } from './assets.js';
import { skinMats } from './carmodels.js';
import { crackTexture } from './glass.js';
import { markMaterials } from './marks.js';

/** Shadow edges from four samples instead of sixteen. Has to run before the first material is made. */
export function lightShadows() {
  const C = THREE.ShaderChunk, s = C.shadowmap_pars_fragment, a = s.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'), b = s.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'); if (a < 0 || b < a) return false;
  C.shadowmap_pars_fragment = `${s.slice(0, a)}#if defined( SHADOWMAP_TYPE_PCF )
\t\t\tvec2 suv = shadowCoord.xy * shadowMapSize - 0.5, sf = fract( suv ), se = 1.0 / shadowMapSize; suv = ( floor( suv ) + 0.5 ) * se; sf = smoothstep( 0.0, 1.0, sf );
\t\t\tshadow = mix( mix( texture2DCompare( shadowMap, suv, shadowCoord.z ), texture2DCompare( shadowMap, suv + vec2( se.x, 0.0 ), shadowCoord.z ), sf.x ), mix( texture2DCompare( shadowMap, suv + vec2( 0.0, se.y ), shadowCoord.z ), texture2DCompare( shadowMap, suv + se, shadowCoord.z ), sf.x ), sf.y );
\t\t${s.slice(b)}`; return true;
}

/** A light that comes and goes. Every real light costs on every pixel all the time, so phones have only a few of them, lent to whatever shines strongest. */
export function glow(game, color, intensity, distance, decay) {
  if (!game.isMobile) return new THREE.PointLight(color, intensity, distance, decay); const o = new THREE.Object3D(); o.color = new THREE.Color(color); o.intensity = intensity; o.distance = distance; o.decay = decay; (game.glows ||= []).push(o); return o;
}
export const LOOKS = [['auto', 'Automatic'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], RATES = [[30, '30'], [60, '60'], [90, '90'], [120, '120'], [0, 'No limit']];
/** Where the two sliders stand. */
export const lookOf = (q, r) => [Math.max(0, LOOKS.findIndex((x) => x[0] === (q || 'auto'))), Math.max(0, RATES.findIndex((x) => x[0] === (r ?? (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window ? 60 : 0))))];
export const QUALITY = { auto: 0, high: 1, medium: 0.8, low: 0.6 };
export class Perf {
  constructor(game, renderer) {
    this.g = game; this.R = renderer; this.mob = game.isMobile; this.props = new PropLod(game); this.folk = new FolkLod(game); this.top = Math.min(window.devicePixelRatio || 1, this.mob ? 1.5 : 2); this.k = 1; this.roof = 1; this.n = 0; this.T = []; this.J = []; this.calm = 0; this.shed = 0; this.last = 0; this.due = 0;
    renderer.debug.checkShaderErrors = false; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; this.apply();
    { const S = renderer.shadowMap, draw = S.render; S.render = (l, s, c) => { c.layers.enable(1); try { draw.call(S, l, s, c); } finally { c.layers.disable(1); } }; } // what is only there for its shadow stands in layer 1
  }
  get cap() { const c = this.g.settings.fps; return c === undefined ? (this.mob ? 60 : 0) : +c; }
  get mode() { return this.g.settings.quality in QUALITY ? this.g.settings.quality : 'auto'; }
  /** false: this picture comes too early for the chosen rate and is left out. */
  pace(now) { const c = this.cap; if (!c) return true; const T = 1000 / c; if (now < this.due - 2.2) return false; this.due = now - this.due > T * 2 ? now + T : this.due + T; return true; }
  apply() { if (this.g.vr && this.g.vr.xr) return; const q = this.mode === 'auto' ? this.k : QUALITY[this.mode], r = Math.max(0.6, this.top * q); if (Math.abs(r - (this.r || 0)) < 0.02) return; this.r = r; this.R.setPixelRatio(r); if (this.g.onRatio) this.g.onRatio(); }
  /** ms: since the last picture; js: what the game itself needed of it */
  note(ms, js) {
    if (this.g.vr && this.g.vr.xr) return;
    if (this.mode !== 'auto') { if (this.k !== 1) this.k = 1; this.apply(); return; } if (ms > 150) return; this.T.push(ms); this.J.push(js); if (this.T.length < 70) return;
    const s = (L) => L.sort((a, b) => a - b)[L.length >> 1], t = s(this.T), j = s(this.J), goal = Math.max(1000 / 60, this.cap ? 1000 / this.cap : 0); this.T.length = this.J.length = 0; this.slow = this.slow ? j > 17 : j > 22; const low = this.mob ? 0.62 : 0.5;
    if (t > goal * 1.22) { this.calm = 0; this.shed = Math.min(2, this.shed + (t > goal * 1.6 || this.k <= low + 0.01 ? 1 : 0)); if (j < t * 0.7 && this.k > low) { this.roof = Math.max(low, this.k - 0.08); this.k = Math.max(low, this.k - (t > goal * 1.7 ? 0.24 : 0.12)); this.apply(); } }
    else if (t < goal * 1.07) { if (++this.calm > 6) { this.calm = 0; if (this.shed) this.shed--; else if (this.k < this.roof) { this.k = Math.min(this.roof, this.k + 0.08); this.apply(); } else if (this.roof < 1) this.roof = Math.min(1, this.roof + 0.04); } } else this.calm = 0;
  }
  /** Before the world is drawn. */
  frame(cam) {
    this.n++; const every = this.mob ? 2 + this.shed : 1 + this.shed; if (this.n % every === 0) this.R.shadowMap.needsUpdate = true; this.props.frame(cam.position); this.folk.frame(cam.position);
  }
  /** What only appears later on: vehicles, windows, screens, stickers and the guns in other hands. Their shaders are built, nothing is drawn. */
  async once(scene, cam, geo) {
    crackTexture(); const G = new THREE.Group(), t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; const W = this.g.weapons, std = (o) => new THREE.MeshStandardMaterial(o), M = [...skinMats(), std({ map: t, transparent: true, depthWrite: false }), std({ emissive: '#fff', emissiveMap: t, side: THREE.DoubleSide }), std({ map: t }), std({ map: t, side: THREE.DoubleSide }), std({ map: t, alphaTest: 0.5, side: THREE.DoubleSide }), std({ vertexColors: true }), new THREE.MeshBasicMaterial({ vertexColors: true }), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide }), new THREE.MeshBasicMaterial({ map: t, transparent: true })];
    for (const m of M) { const e = new THREE.Mesh(geo, m); e.receiveShadow = true; G.add(e); const n = new THREE.Mesh(geo, m); G.add(n); } const guns = []; if (this.g.gunModel) for (const id of ['carbine', 'boltgun', 'ak47', 'pump', 'p226', 'magnum', 'smg', 'toolgun', 'crowbar', 'art_marker']) try { const m = this.g.gunModel(id); if (m) { guns.push(m); G.add(m); } } catch { /* not every gun is there */ }
    const go = (what, c, s) => Promise.race([this.R.compileAsync(what, c, s), new Promise((r) => setTimeout(r, 6000))]); try { await go(G, cam, scene); if (guns.length && W && W.scene) { const H = new THREE.Group(); for (const m of guns) H.add(m); await go(H, W.camera, W.scene); } } catch (e) { console.warn('warm', e && e.message); } t.dispose();
    // pictures that only effects use: smoke, fire, splinters
    const T = new Set(); scene.traverse((o) => { for (const m of [].concat(o.material || [])) { if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u.value && u.value.isTexture) T.add(u.value); for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'alphaMap']) if (m[k]) T.add(m[k]); } }); let t0 = performance.now(); for (const x of T) { if (x.isRenderTargetTexture || !x.image || x.isVideoTexture || (x.image.complete === false)) continue; try { this.R.initTexture(x); } catch { /* it comes when it is needed */ } if (performance.now() - t0 > 30) { await new Promise((r) => setTimeout(r)); t0 = performance.now(); } }
  }
  /** One small thing of every kind of material, drawn once where nobody sees it, so nothing has to be prepared in the middle of a fight. */
  async warm(scene, cam, extra = []) {
    await this.props.ready(cam.position);
    const G = new THREE.Group(), geo = new THREE.BoxGeometry(0.01, 0.01, 0.01), full = geo.clone(), plain = geo.clone(); plain.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3)); { const n = geo.attributes.position.count; full.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(n * 4).fill(255), 4, true)); full.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); }
    const add = (m, inst = false) => { const e = inst ? new THREE.InstancedMesh(full, m, 1) : new THREE.Mesh(full, m); if (inst) e.setMatrixAt(0, new THREE.Matrix4()); e.castShadow = e.receiveShadow = true; e.frustumCulled = false; G.add(e); return e; };
    markMaterials(); const seen = new Set(); for (const k of materialKeys()) { const m = assetMaterial(k); if (!m) continue; const s = this.sort(m); if (!seen.has(s)) { seen.add(s); add(m); add(m, true); if (m.vertexColors) add(m).geometry = plain; } const d = dsMaterial(k); if (d) { const t = this.sort(d) + 'd'; if (!seen.has(t)) { seen.add(t); add(d); if (d.vertexColors) add(d).geometry = plain; } } }
    for (const o of [...extra, ...(this.g.gore ? this.g.gore.samples() : [])]) if (o.isMaterial) add(o); else if (o.isObject3D) G.add(o);
    if (!this.warmed) { this.warmed = true; await this.once(scene, cam, full); }
    const f = new THREE.Vector3(0, 0, -2).applyQuaternion(cam.quaternion).add(cam.position); G.position.copy(f); scene.add(G); G.updateMatrixWorld(true);
    try { await Promise.race([this.R.compileAsync(scene, cam), new Promise((r) => setTimeout(r, 9000))]); this.R.shadowMap.needsUpdate = true; this.g.drawWorld(cam); } catch (e) { console.warn('warm', e && e.message); } finally { if (this.g.wrathblood) this.g.wrathblood.tidy(); G.removeFromParent(); for (const o of G.children) if (o.isInstancedMesh) o.dispose(); geo.dispose(); full.dispose(); plain.dispose(); }
  }
  sort(m) { return [m.type, m.side, m.transparent, m.alphaTest > 0, m.vertexColors, m.flatShading, m.map ? m.map.channel : 'x', m.normalMap ? m.normalMap.channel : 'x', m.roughnessMap ? 1 : 0, m.metalnessMap ? 1 : 0, m.emissiveMap ? m.emissiveMap.channel : 'x', m.aoMap ? m.aoMap.channel : 'x', m.transmission > 0, m.clearcoat > 0, m.sheen > 0, m.iridescence > 0, m.fog, m.toneMapped, m.customProgramCacheKey ? String(m.customProgramCacheKey()).slice(0, 4000) : ''].join('|'); }
}
