// outfits.js - the one body every character shares (Kodii: an adult, sharp-cornered block figure
// with a cube head and a flat smiley) plus the outfit library that dresses him for every role.
// Exports the skeleton (PARTS / LEG / BODY), the roster (ARCHETYPES / NPC_CATEGORIES / LINEUP)
// and buildCharacter(), which merges each body part into one vertex-coloured mesh.
import * as THREE from 'three';
import { roundedBox, mergeGeometries, mtx, makeCanvas, canvasTexture, seededRandom } from './map.js';
import { assetTexture } from './assets.js';
import { makeCitizens, CITIZEN_CATEGORIES } from './citizens.js';
import { npcPartsReady, npcPiece, mirrored, patterned, mergePieces, lowOf } from './npcparts.js';

/* ------------------------------------------------------------------------------------------ */
/* Skeleton (character faces +Z, feet at y = 0). Adult proportions: 1.82 m tall, head 1/5.5.   */
/* ------------------------------------------------------------------------------------------ */

export const BODY = {
  torsoY: 0.87, torsoTop: 1.47, headY: 1.45, headTop: 1.815, hipX: 0.105, kneeY: 0.45,
  shoulderX: 0.285, shoulderY: 1.41, elbowY: 1.08, handY: 0.68,
};

export const PARTS = {
  torso: { parent: null, pivot: [0, 0.87, 0], c: [0, 0.30, 0], s: [0.44, 0.60, 0.24], mass: 30 },
  head: { parent: 'torso', pivot: [0, 1.45, 0], c: [0, 0.20, 0], s: [0.33, 0.33, 0.33], mass: 5 },
  upperArmL: { parent: 'torso', pivot: [0.285, 1.41, 0], c: [0, -0.165, 0], s: [0.115, 0.33, 0.125], mass: 2.5 },
  foreArmL: { parent: 'upperArmL', pivot: [0.285, 1.08, 0], c: [0, -0.2, 0], s: [0.115, 0.40, 0.125], mass: 2 },
  upperArmR: { parent: 'torso', pivot: [-0.285, 1.41, 0], c: [0, -0.165, 0], s: [0.115, 0.33, 0.125], mass: 2.5 },
  foreArmR: { parent: 'upperArmR', pivot: [-0.285, 1.08, 0], c: [0, -0.2, 0], s: [0.115, 0.40, 0.125], mass: 2 },
  thighL: { parent: null, pivot: [0.105, 0.87, 0], c: [0, -0.21, 0], s: [0.19, 0.42, 0.2], mass: 9 },
  shinL: { parent: 'thighL', pivot: [0.105, 0.45, 0], c: [0, -0.215, 0.02], s: [0.16, 0.43, 0.2], mass: 5 },
  thighR: { parent: null, pivot: [-0.105, 0.87, 0], c: [0, -0.21, 0], s: [0.19, 0.42, 0.2], mass: 9 },
  shinR: { parent: 'thighR', pivot: [-0.105, 0.45, 0], c: [0, -0.215, 0.02], s: [0.16, 0.43, 0.2], mass: 5 },
  // feet are visual-only children of the shins (the shin ragdoll body covers them)
  footL: { parent: 'shinL', pivot: [0.105, 0.085, 0], visual: true },
  footR: { parent: 'shinR', pivot: [-0.105, 0.085, 0], visual: true },
};
/** Segment lengths used by the leg IK. */
export const LEG = { hip: 0.87, thigh: 0.42, shin: 0.365, ankle: 0.085 };
export const PART_NAMES = Object.keys(PARTS);

const KODII_SKIN = '#b59e7a';
const KODII_NECK = '#a8916e';

/* ------------------------------------------------------------------------------------------ */
/* Materials & textures                                                                        */
/* ------------------------------------------------------------------------------------------ */

const CHAR_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 });

/*
 * Surface detail from the texture library baked in Blender. Eight greyscale detail layers are
 * packed into the channels of two tiling textures (skin, cotton, denim, knit | leather, plastic,
 * rubber, brushed metal). Every box of a character carries a layer index; the shader projects the
 * layer onto the box in part space (box mapping), multiplies it into the vertex colour and bumps
 * the normal from the same height, so clothes read as cloth and boots as leather.
 */
export const DETAIL = { skin: 0, fabric: 1, denim: 2, knit: 3, leather: 4, plastic: 5, rubber: 6, metal: 7, none: -1 };
const DETAIL_SRC = [['skin', 3.2, 0.55], ['fabric', 5.0, 0.65], ['denim', 4.0, 0.9], ['knit', 4.5, 0.45], ['leather', 3.5, 0.4], ['plastic', 3.0, 0.45], ['rubber', 4.0, 0.6], ['brushed', 3.0, 0.5]];
let detailTex = null;
function buildDetailTextures() {
  if (detailTex !== null) return detailTex;
  const S = 256;
  const out = [new Uint8Array(S * S * 4), new Uint8Array(S * S * 4)];
  const c = makeCanvas(S, S);
  const g = c.getContext('2d', { willReadFrequently: true });
  let found = 0;
  DETAIL_SRC.forEach(([name], li) => {
    const t = assetTexture(name);
    const img = t && t.c && t.c.image;
    const dst = out[li >> 2], ch = li & 3;
    if (!img || !(img.width || img.videoWidth)) { for (let i = 0; i < S * S; i++) dst[i * 4 + ch] = 128; return; }
    found++;
    g.drawImage(img, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data;
    let mean = 0;
    const lum = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) { lum[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114; mean += lum[i]; }
    mean /= S * S;
    // normalise around 128 so the layer only modulates (the vertex colour keeps the outfit colour)
    let dev = 0;
    for (let i = 0; i < S * S; i++) dev += Math.abs(lum[i] - mean);
    dev = Math.max(4, dev / (S * S));
    for (let i = 0; i < S * S; i++) dst[i * 4 + ch] = Math.max(0, Math.min(255, 128 + (lum[i] - mean) / dev * 26));
  });
  if (!found) { detailTex = false; return false; }
  detailTex = out.map((data) => {
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  });
  return detailTex;
}

/**
 * Adds the detail layers to a material. With fixedLayer < 0 the layer comes from the per-vertex
 * 'dtl' attribute (merged body geometry), otherwise every fragment uses fixedLayer.
 */
function addDetail(mat, fixedLayer = -1) {
  const tex = buildDetailTextures();
  if (!tex || mat.userData.detail) return mat;
  mat.userData.detail = true;
  const scales = DETAIL_SRC.map((d) => d[1].toFixed(2)).join(',');
  const amps = DETAIL_SRC.map((d) => d[2].toFixed(2)).join(',');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetA = { value: tex[0] };
    sh.uniforms.uDetB = { value: tex[1] };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${fixedLayer < 0 ? 'attribute float dtl;' : ''}\nvarying vec3 vDP;\nvarying vec3 vDN;\nvarying float vDL;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvDP = position; vDN = normal; vDL = ${fixedLayer < 0 ? 'dtl' : fixedLayer.toFixed(1)};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uDetA; uniform sampler2D uDetB;
varying vec3 vDP; varying vec3 vDN; varying float vDL;
const float DSC[8] = float[8](${scales});
const float DAMP[8] = float[8](${amps});
float detailH(out float amp) {
  amp = 0.0;
  if (vDL < -0.5) return 0.5;
  int li = int(vDL + 0.5);
  vec3 an = abs(normalize(vDN));
  vec2 uv = an.x > an.y && an.x > an.z ? vDP.zy : (an.y > an.z ? vDP.xz : vDP.xy);
  uv *= DSC[li];
  vec4 s = li < 4 ? texture2D(uDetA, uv) : texture2D(uDetB, uv);
  int ch = li - (li / 4) * 4;
  amp = DAMP[li];
  return ch == 0 ? s.r : ch == 1 ? s.g : ch == 2 ? s.b : s.a;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float dAmp; float dH = detailH(dAmp);
diffuseColor.rgb *= mix(1.0, 0.55 + dH * 0.9, dAmp);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (dAmp > 0.0) {
  vec3 vSigmaX = dFdx(-vViewPosition), vSigmaY = dFdy(-vViewPosition);
  vec3 R1 = cross(vSigmaY, normal), R2 = cross(normal, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDirection;
  vec2 dHdxy = vec2(dFdx(dH), dFdy(dH)) * 0.012 * dAmp;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  normal = normalize(abs(fDet) * normal - vGrad);
}`);
  };
  mat.customProgramCacheKey = () => `detail${fixedLayer}`;
  mat.needsUpdate = true;
  return mat;
}

const _cache = new Map();

function darker(hex, k = 0.8) { return '#' + new THREE.Color(hex).multiplyScalar(k).getHexString(); }

/** Tileless cloth textures, painted once per key. */
function texMaterial(key, shaded = false) {
  if (shaded) {
    // same cloth, multiplied by the occlusion baked into the Blender pieces
    const k = `ao|${key}`;
    if (!_cache.has(k)) {
      const m = new THREE.MeshStandardMaterial({ map: texMaterial(key).map.clone(), roughness: 0.9, vertexColors: true });
      m.map.wrapS = THREE.RepeatWrapping;
      m.map.wrapT = THREE.MirroredRepeatWrapping;
      m.map.needsUpdate = true;
      _cache.set(k, addDetail(m, _cache.get(key).userData.layer));
    }
    return _cache.get(k);
  }
  if (_cache.has(key)) return _cache.get(key);
  const [kind, a = '#222', b = '#eee', c3 = '#555', d = '#999'] = key.split('|');
  const W = 64, H = 128;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const R = seededRandom(key.length * 977 + key.charCodeAt(key.length - 1) * 31);
  const fill = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  fill(a, 0, 0, W, H);
  if (kind === 'hstripe') {
    for (let y = 0; y < H; y += 16) fill(b, 0, y, W, 8);
  } else if (kind === 'vstripe') {
    for (let x = 0; x < W; x += 16) fill(b, x, 0, 8, H);
  } else if (kind === 'pinstripe') {
    for (let x = 4; x < W; x += 10) fill(b, x, 0, 1, H);
  } else if (kind === 'camo') {
    for (const col of [b, c3, d]) {
      for (let i = 0; i < 9; i++) {
        g.fillStyle = col;
        g.beginPath();
        const x = R() * W, y = R() * H;
        for (let k = 0; k < 7; k++) {
          const ang = (k / 7) * Math.PI * 2, rr = 6 + R() * 8;
          (k ? g.lineTo : g.moveTo).call(g, x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * 1.3);
        }
        g.fill();
      }
    }
  } else if (kind === 'digi') {
    for (const col of [b, c3, d]) for (let i = 0; i < 26; i++) { let x = Math.floor(R() * 32) * 2, y = Math.floor(R() * 64) * 2; for (let k = 0; k < 9; k++) { fill(col, x, y, 4, 4); x += (Math.floor(R() * 3) - 1) * 4; y += (Math.floor(R() * 3) - 1) * 2; } }
  } else if (kind === 'checker') {
    for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) if (((x + y) / 16) % 2 === 0) fill(b, x, y, 16, 16);
  } else if (kind === 'polka') {
    for (let y = 8; y < H; y += 20) for (let x = ((y / 20) % 2) * 10 + 6; x < W; x += 20) { g.fillStyle = b; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
  } else if (kind === 'floral') {
    for (let i = 0; i < 14; i++) {
      const x = R() * W, y = R() * H;
      g.fillStyle = i % 2 ? b : c3;
      for (let k = 0; k < 5; k++) { const ang = k * 1.256; g.beginPath(); g.arc(x + Math.cos(ang) * 4, y + Math.sin(ang) * 4, 3.2, 0, 7); g.fill(); }
      g.fillStyle = d; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill();
    }
  } else if (kind === 'plaid') {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let i = 0; i < W; i += 16) g.fillRect(i, 0, 7, H);
    for (let i = 0; i < H; i += 16) g.fillRect(0, i, W, 7);
    g.fillStyle = b;
    for (let i = 11; i < W; i += 16) g.fillRect(i, 0, 1, H);
    for (let i = 11; i < H; i += 16) g.fillRect(0, i, W, 1);
  } else if (kind === 'hivis') {
    for (const y of [40, 88]) fill(b, 0, y - 6, W, 12);
  } else if (kind === 'turnout') {
    for (const y of [36, 92]) { fill('#d7f03a', 0, y - 8, W, 16); fill('#c9cfd6', 0, y - 4, W, 8); }
  } else if (kind === 'torn') {
    // zombie clothes: dirt, dried blood and rips showing (rotten) skin
    for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(40,30,20,0.35)'; g.fillRect(R() * W, R() * H, 6 + R() * 14, 4 + R() * 10); }
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(90,10,12,0.8)'; g.fillRect(R() * W, R() * H, 4 + R() * 10, 3 + R() * 12); }
    for (let i = 0; i < 4; i++) { g.fillStyle = b; g.fillRect(R() * W, R() * H, 5 + R() * 8, 3 + R() * 6); }
    fill(b, 0, H - 6, W, 6);
    for (let x = 0; x < W; x += 8) fill(a, x, H - 6, 4, 2 + Math.floor(R() * 4));
  }
  const t = canvasTexture(c, { repeat: false, nearest: true });
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
  m.userData.layer = kind === 'camo' ? DETAIL.fabric : kind === 'hivis' || kind === 'turnout' ? DETAIL.plastic : kind === 'hstripe' ? DETAIL.knit : DETAIL.fabric;
  addDetail(m, m.userData.layer);
  _cache.set(key, m);
  return m;
}

function textPatchMaterial(text, { bg = '#111111', fg = '#ffffff', w = 128, h = 32, font = 'bold 22px Arial, Helvetica, sans-serif' } = {}) {
  const key = `patch|${text}|${bg}|${fg}|${w}|${h}|${font}`;
  if (_cache.has(key)) return _cache.get(key);
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.fillStyle = fg;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 1);
  const t = canvasTexture(c, { repeat: false });
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, transparent: !bg, alphaTest: bg ? 0 : 0.4 });
  _cache.set(key, m);
  return m;
}

/** Picture noise on the old television's tube. */
function staticMaterial() {
  if (_cache.has('static')) return _cache.get('static');
  const c = makeCanvas(96, 80), g = c.getContext('2d'), R = seededRandom(77);
  for (let y = 0; y < 80; y += 2) for (let x = 0; x < 96; x += 2) { const v = 40 + Math.floor(R() * 190 * (y % 4 ? 1 : 0.7)); g.fillStyle = `rgb(${v},${v},${Math.min(255, v + 14)})`; g.fillRect(x, y, 2, 2); }
  g.fillStyle = '#0b0c10';
  for (const x of [30, 66]) { g.beginPath(); g.ellipse(x, 30, 6, 12, 0, 0, 7); g.fill(); }
  g.lineWidth = 5; g.strokeStyle = '#0b0c10'; g.beginPath(); g.moveTo(18, 54); g.quadraticCurveTo(48, 74, 78, 53); g.stroke();
  const m = new THREE.MeshBasicMaterial({ map: canvasTexture(c, { repeat: false, nearest: true }), color: '#c8d4e0' });
  _cache.set('static', m);
  return m;
}

/**
 * Face decal covering the front of the cube head. 'smile' is the reference design: two tall
 * vertical oval eyes high on the face and one long, thin smile arc that tapers to points.
 */
function faceMaterial(L) {
  const style = L.face;
  const key = `face|${style}|${L.headColor || L.skin}|${L.skin}`;
  if (_cache.has(key)) return _cache.get(key);
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  const ink = '#1a1a1a';
  const eyes = (col, rx = 0.048, ry = 0.118, y = 0.36, xs = [0.29, 0.71]) => {
    g.fillStyle = col;
    for (const x of xs) { g.beginPath(); g.ellipse(S * x, S * y, S * rx, S * ry, 0, 0, Math.PI * 2); g.fill(); }
  };
  const smile = (col, { x0 = 0.06, x1 = 0.93, y0 = 0.6, y1 = 0.575, depth = 0.86, thick = 0.075 } = {}) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(S * x0, S * y0);
    g.quadraticCurveTo(S * 0.5, S * depth, S * x1, S * y1);
    g.quadraticCurveTo(S * 0.5, S * (depth - thick), S * x0, S * y0);
    g.closePath();
    g.fill();
  };
  switch (style) {
    case 'smile':
      eyes(ink); smile(ink); break;
    case 'lash':
      eyes(ink); smile(ink);
      g.strokeStyle = ink; g.lineWidth = S * 0.014; g.lineCap = 'round';
      for (const [x, d] of [[0.29, -1], [0.71, 1]]) for (const k of [0, 1, 2]) {
        g.beginPath(); g.moveTo(S * (x + d * (0.012 + k * 0.016)), S * (0.252 + k * 0.022)); g.lineTo(S * (x + d * (0.040 + k * 0.026)), S * (0.212 + k * 0.030)); g.stroke();
      }
      break;
    case 'old':
      eyes(ink, 0.044, 0.098, 0.37); smile(ink, { depth: 0.80, thick: 0.055 });
      g.strokeStyle = 'rgba(40,26,18,0.45)'; g.lineWidth = S * 0.010; g.lineCap = 'round';
      for (const y of [0.13, 0.175]) { g.beginPath(); g.moveTo(S * 0.26, S * y); g.quadraticCurveTo(S * 0.5, S * (y - 0.025), S * 0.74, S * y); g.stroke(); }
      for (const [x, d] of [[0.17, -1], [0.83, 1]]) for (const k of [-1, 0, 1]) { g.beginPath(); g.moveTo(S * x, S * (0.38 + k * 0.02)); g.lineTo(S * (x + d * 0.07), S * (0.38 + k * 0.05)); g.stroke(); }
      break;
    case 'stone':
      eyes('#4a4d4a'); smile('#4a4d4a', { x0: 0.24, x1: 0.76, y0: 0.66, y1: 0.66, depth: 0.72, thick: 0.03 });
      break;
    case 'clown':
      g.fillStyle = '#f4f4f2';
      for (const x of [0.29, 0.71]) { g.beginPath(); g.ellipse(S * x, S * 0.36, S * 0.11, S * 0.17, 0, 0, 7); g.fill(); }
      g.fillStyle = '#2a64c8';
      for (const x of [0.29, 0.71]) { g.fillRect(S * (x - 0.012), S * 0.14, S * 0.024, S * 0.07); }
      eyes(ink);
      smile('#d4202a', { thick: 0.14, depth: 0.92 });
      break;
    case 'mime':
      g.fillStyle = '#f2f2f0'; g.fillRect(0, 0, S, S);
      eyes(ink); smile(ink, { x0: 0.2, x1: 0.8, y0: 0.66, y1: 0.66, depth: 0.82, thick: 0.05 });
      g.fillStyle = ink; g.fillRect(S * 0.28, S * 0.52, S * 0.02, S * 0.06);
      break;
    case 'zombie': {
      // sunken uneven eyes, sagging open mouth, rot blotches
      g.fillStyle = 'rgba(40,50,30,0.35)';
      for (const [x, y, r] of [[0.15, 0.2, 0.09], [0.8, 0.75, 0.1], [0.55, 0.12, 0.07]]) { g.beginPath(); g.arc(S * x, S * y, S * r, 0, 7); g.fill(); }
      g.fillStyle = '#20180f';
      g.beginPath(); g.ellipse(S * 0.29, S * 0.37, S * 0.07, S * 0.1, 0.2, 0, 7); g.fill();
      g.beginPath(); g.ellipse(S * 0.71, S * 0.39, S * 0.06, S * 0.085, -0.2, 0, 7); g.fill();
      g.fillStyle = '#d8d8b8';
      g.beginPath(); g.arc(S * 0.3, S * 0.39, S * 0.018, 0, 7); g.fill();
      g.beginPath(); g.arc(S * 0.7, S * 0.41, S * 0.014, 0, 7); g.fill();
      g.fillStyle = '#2a0c0c';
      g.beginPath();
      g.moveTo(S * 0.18, S * 0.72);
      g.quadraticCurveTo(S * 0.5, S * 0.58, S * 0.82, S * 0.74);
      g.lineTo(S * 0.7, S * 0.86); g.lineTo(S * 0.5, S * 0.8); g.lineTo(S * 0.32, S * 0.88);
      g.closePath(); g.fill();
      g.fillStyle = '#cfc7a0';
      for (const x of [0.34, 0.44, 0.56, 0.64]) g.fillRect(S * x, S * 0.67, S * 0.04, S * 0.05);
      break;
    }
    case 'shadow':
      eyes('#ffffff', 0.05, 0.035, 0.4, [0.3, 0.7]); break;
    case 'grin':
      eyes('#ffffff', 0.04, 0.09, 0.32);
      smile('#ffffff', { x0: 0.08, x1: 0.92, y0: 0.55, y1: 0.55, depth: 0.95, thick: 0.2 });
      g.fillStyle = '#0b0b0d';
      for (let x = 0.17; x < 0.85; x += 0.07) g.fillRect(S * x, S * 0.55, S * 0.01, S * 0.3);
      break;
    case 'hollow':
      eyes('#000000', 0.07, 0.13); break;
    case 'balaclava': {
      g.fillStyle = L.skin;
      for (const x of [0.29, 0.71]) { g.beginPath(); g.ellipse(S * x, S * 0.36, S * 0.12, S * 0.16, 0, 0, 7); g.fill(); }
      g.beginPath(); g.ellipse(S * 0.5, S * 0.72, S * 0.2, S * 0.1, 0, 0, 7); g.fill();
      eyes(ink, 0.04, 0.1);
      smile(ink, { x0: 0.33, x1: 0.67, y0: 0.7, y1: 0.7, depth: 0.79, thick: 0.045 });
      break;
    }
    case 'eyes':
      eyes(ink); break;
    default:
      break;
  }
  const t = canvasTexture(c, { repeat: false });
  t.anisotropy = 4;
  const glow = style === 'shadow' || style === 'grin';
  const m = glow
    ? new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.35 })
    : new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.35, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
  _cache.set(key, m);
  return m;
}

/* ------------------------------------------------------------------------------------------ */
/* Builder                                                                                     */
/* ------------------------------------------------------------------------------------------ */

/** Box whose top and bottom faces have different widths/depths (tapered torso, flared sleeves). */
function taperGeo(wTop, wBot, h, dTop, dBot) {
  const key = `taper|${wTop}|${wBot}|${h}|${dTop}|${dBot}`;
  if (_cache.has(key)) return _cache.get(key);
  const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setXYZ(i, p.getX(i) * (top ? wTop : wBot), p.getY(i) * h, p.getZ(i) * (top ? dTop : dBot));
  }
  geo.computeVertexNormals();
  _cache.set(key, geo);
  return geo;
}

const _sc = new THREE.Vector3();
const FIT_TEX = /^(turnout|hivis)/, NO_HEM = /^(hips|thigh_trousers|upper_sleeve|torso_tucked)/;
/** Visors and lenses (glass) and the bee veil (net). */
function clearMaterial(hex, kind) {
  const key = `clear|${hex}|${kind}`;
  if (!_cache.has(key)) {
    _cache.set(key, new THREE.MeshStandardMaterial(kind === 'net'
      ? { color: hex, transparent: true, opacity: 0.42, roughness: 1, depthWrite: false, side: THREE.DoubleSide }
      : { color: hex, transparent: true, opacity: 0.20, roughness: 0.08, metalness: 0.1, depthWrite: false }));
  }
  return _cache.get(key);
}

class Builder {
  constructor(L) {
    this.p = {};
    this.L = L;
    this.layer = null;
    for (const n of PART_NAMES) this.p[n] = { solid: [], meshes: [] };
  }
  /**
   * Which detail layer a solid gets: an explicit b.layer wins, otherwise it is read from what the
   * colour is in the look (skin, trousers, shoes, shirt) and where it sits (hats and kit on the head
   * are plastic, shiny dark kit is rubber).
   */
  classify(part, color) {
    if (this.layer !== null) return this.layer;
    const L = this.L;
    const hex = '#' + color.getHexString();
    const eq = (v) => v && new THREE.Color(v).getHexString() === hex.slice(1);
    if (L.gloves && eq(L.gloves) && (part.startsWith('foreArm'))) return DETAIL.leather;
    if (eq(L.skin) || eq(L.neck) || eq(L.headColor)) return DETAIL.skin;
    if (eq(L.shoes) || eq(L.sole)) return part.startsWith('foot') ? DETAIL.leather : DETAIL.rubber;
    if (part.startsWith('foot')) return DETAIL.leather;
    if (eq(L.pants)) { const h = {}; color.getHSL(h); return h.h > 0.52 && h.h < 0.7 && h.s > 0.2 ? DETAIL.denim : DETAIL.fabric; }
    if (part === 'head') { const h = {}; color.getHSL(h); return h.l < 0.08 ? DETAIL.rubber : DETAIL.plastic; }
    if (eq(L.shirt)) return L.sleeves === 'none' ? DETAIL.knit : DETAIL.fabric;
    return DETAIL.fabric;
  }
  /** Sharp-cornered box (all character geometry is sharp unless a radius is given). */
  box(part, w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0, r = 0) {
    const c = new THREE.Color(color);
    this.p[part].solid.push({ geo: roundedBox(w, h, d, r), matrix: mtx(x, y, z, rx, ry, rz), color: c, dtl: this.classify(part, c) });
  }
  taper(part, wTop, wBot, h, dTop, dBot, x, y, z, color, tex = null, rx = 0, ry = 0, rz = 0) {
    const geo = taperGeo(wTop, wBot, h, dTop, dBot);
    if (tex) this.mesh(part, geo, texMaterial(tex), x, y, z, rx, ry, rz);
    else { const c = new THREE.Color(color); this.p[part].solid.push({ geo, matrix: mtx(x, y, z, rx, ry, rz), color: c, dtl: this.classify(part, c) }); }
  }
  cloth(part, w, h, d, x, y, z, color, tex = null, rx = 0, ry = 0, rz = 0) {
    if (tex) this.mesh(part, roundedBox(w, h, d, 0), texMaterial(tex), x, y, z, rx, ry, rz);
    else this.box(part, w, h, d, x, y, z, color, rx, ry, rz);
  }
  cyl(part, rTop, rBot, h, x, y, z, color, rx = 0, ry = 0, rz = 0, seg = 14) {
    const key = `cyl|${rTop}|${rBot}|${h}|${seg}`;
    let geo = _cache.get(key);
    if (!geo) { geo = new THREE.CylinderGeometry(rTop, rBot, h, seg).toNonIndexed(); _cache.set(key, geo); }
    const c = new THREE.Color(color);
    this.p[part].solid.push({ geo, matrix: mtx(x, y, z, rx, ry, rz), color: c, dtl: this.layer !== null ? this.layer : DETAIL.metal });
  }
  /**
   * Add a piece of the Blender library to a body part. cols fills the colour slots (b and c default
   * to darker shades of a); opt: tex (cloth pattern for slot a), mirror, pos, rot, scale.
   */
  put(part, id, cols = {}, opt = {}) {
    const subs = npcPiece(id);
    if (!subs) return;
    const pal = { a: '#808080', ...cols };
    if (!pal.b) pal.b = darker(pal.a, 0.8);
    if (!pal.c) pal.c = darker(pal.a, 0.65);
    const [x, y, z] = opt.pos || [0, 0, 0], [rx, ry, rz] = opt.rot || [0, 0, 0];
    const M = mtx(x, y, z, rx, ry, rz).clone();
    if (opt.scale) M.scale(_sc.set(...opt.scale));
    for (const s of subs) {
      const geo = opt.mirror ? mirrored(s.geo) : s.geo;
      const color = new THREE.Color(s.slot[0] === '#' ? s.slot : pal[s.slot]);
      const place = (g, mat) => { const m = new THREE.Mesh(g, mat); M.decompose(m.position, m.quaternion, m.scale); this.p[part].meshes.push(m); return m; };
      if (s.detail === 'glass' || s.detail === 'net') { place(geo, clearMaterial('#' + color.getHexString(), s.detail)).userData.clear = true; continue; }
      if (opt.tex && s.slot === 'a') { place(patterned(geo, FIT_TEX.test(opt.tex), NO_HEM.test(id) && opt.tex.startsWith('torn') ? 0.14 : 0), texMaterial(opt.tex, true)).userData.piece = id; continue; }
      const dtl = s.detail === 'auto' ? this.classify(part, color) : s.detail in DETAIL ? DETAIL[s.detail] : DETAIL.none;
      this.p[part].solid.push({ geo, matrix: M, color, dtl, piece: id });
    }
  }
  /** Swap one library piece already on a part for another cut of it. */
  swap(part, from, to, cols, opt) {
    const q = this.p[part], n = q.solid.length + q.meshes.length;
    q.solid = q.solid.filter((i) => i.piece !== from);
    q.meshes = q.meshes.filter((m) => m.userData.piece !== from);
    if (q.solid.length + q.meshes.length < n) this.put(part, to, cols, opt);
  }
  mesh(part, geo, material, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    this.p[part].meshes.push(m);
    return m;
  }
  plane(part, w, h, x, y, z, material, ry = 0) {
    return this.mesh(part, new THREE.PlaneGeometry(w, h), material, x, y, z, 0, ry, 0);
  }
  /** Text patch on the back (or front) of the torso. */
  patch(text, opts, y = 0.44, back = true, w = 0.3) {
    this.plane('torso', w, w / 4, 0, y, back ? -0.1235 : 0.1235, textPatchMaterial(text, opts), back ? Math.PI : 0);
  }
}

/* ------------------------------------------------------------------------------------------ */
/* The body                                                                                    */
/* ------------------------------------------------------------------------------------------ */

/**
 * Kodii's body, dressed by the look: one tapered block torso, a cube head, and arms / legs
 * built as matching cross-sections that overlap at the joints, so a straight limb reads as a
 * single continuous block (as in the reference) instead of separate pieces.
 */
function codeBody(b, L) {
  const S = L.skin, sh = L.shirt, pa = L.pants;
  const all = L.allTex || null;
  const sTex = all || L.shirtTex || null, pTex = all || L.pantsTex || null;
  // TORSO (part origin at the hips, y = 0.87 world): shoulders 0.46 wide narrowing to 0.41
  if (L.sleeves === 'none') {
    b.taper('torso', 0.46, 0.41, 0.48, 0.24, 0.24, 0, 0.36, 0, S, all);
    b.taper('torso', 0.425, 0.413, 0.42, 0.244, 0.244, 0, 0.33, 0, sh, sTex);
    for (const sx of [1, -1]) b.cloth('torso', 0.06, 0.1, 0.244, sx * 0.1, 0.55, 0, sh, sTex);
  } else {
    b.taper('torso', 0.46, 0.41, 0.48, 0.24, 0.24, 0, 0.36, 0, sh, sTex);
  }
  // seat of the shorts / trousers
  b.cloth('torso', 0.41, 0.2, 0.232, 0, 0.02, 0, pa, pTex);
  // short neck
  b.box('torso', 0.12, 0.06, 0.11, 0, 0.625, 0, L.neck);
  // HEAD: a sharp cube with the face decal on the front
  b.cloth('head', 0.33, 0.33, 0.33, 0, 0.2, 0, L.headColor || S, all);
  if (L.face !== 'none') b.plane('head', 0.33, 0.33, 0, 0.2, 0.1655, faceMaterial(L));
  // ARMS: long uniform blocks, upper and fore overlapping at the elbow
  for (const side of ['L', 'R']) {
    const up = 'upperArm' + side, fo = 'foreArm' + side;
    const hand = L.gloves || S;
    if (L.sleeves === 'long') {
      b.cloth(up, 0.115, 0.38, 0.125, 0, -0.16, 0, sh, sTex);
      b.cloth(fo, 0.113, 0.32, 0.123, 0, -0.14, 0, sh, sTex);
      b.box(fo, 0.111, 0.1, 0.121, 0, -0.35, 0, hand);
    } else {
      b.box(up, 0.115, 0.38, 0.125, 0, -0.16, 0, S);
      if (L.sleeves === 'short') b.taper(up, 0.15, 0.17, 0.21, 0.162, 0.178, 0, -0.065, 0, sh, sTex);
      if (L.gloves) {
        b.box(fo, 0.113, 0.32, 0.123, 0, -0.14, 0, S);
        b.box(fo, 0.115, 0.1, 0.125, 0, -0.35, 0, hand);
      } else b.box(fo, 0.113, 0.42, 0.123, 0, -0.19, 0, S);
    }
  }
  // LEGS: shorts / trousers on the thigh, bare or covered shin, blocky feet
  for (const side of ['L', 'R']) {
    const th = 'thigh' + side, sn = 'shin' + side, ft = 'foot' + side;
    b.cloth(th, 0.19, 0.5, 0.2, 0, -0.18, 0, pa, pTex);
    if (L.legs === 'long') b.cloth(sn, 0.17, 0.39, 0.18, 0, -0.175, 0, pa, pTex);
    else b.box(sn, 0.155, 0.39, 0.165, 0, -0.175, 0, S);
    if (L.shoes) {
      b.box(ft, 0.172, 0.095, 0.27, 0, -0.0375, 0.045, L.shoes);
      b.box(ft, 0.176, 0.022, 0.274, 0, -0.074, 0.045, L.sole || darker(L.shoes, 0.55));
    } else {
      b.box(ft, 0.158, 0.095, 0.26, 0, -0.0375, 0.045, S);
    }
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Accessory library (part-local coordinates)                                                  */
/* Head: cube spans x,z +-0.165, y 0.035..0.365, eyes at y ~0.245.                             */
/* Torso: front face z = +0.12, chest y 0.12..0.60, waist y ~0.12.                             */
/* ------------------------------------------------------------------------------------------ */

const CODE_KIT = {
  // ---------- headwear
  cap(b, col, brim = col) {
    b.box('head', 0.345, 0.1, 0.345, 0, 0.405, 0, col);
    b.box('head', 0.3, 0.018, 0.16, 0, 0.362, 0.235, brim, 0.06);
    b.box('head', 0.04, 0.02, 0.04, 0, 0.465, 0, darker(col, 0.7));
  },
  policeCap(b, col, band = '#111111') {
    b.box('head', 0.36, 0.1, 0.36, 0, 0.42, 0, col);
    b.box('head', 0.352, 0.04, 0.352, 0, 0.372, 0, band);
    b.box('head', 0.3, 0.018, 0.13, 0, 0.36, 0.225, '#0b0b0b', 0.15);
    b.box('head', 0.05, 0.05, 0.01, 0, 0.42, 0.181, '#e5bf4f');
  },
  hardHat(b, col) {
    b.box('head', 0.37, 0.13, 0.37, 0, 0.43, 0, col);
    b.box('head', 0.42, 0.02, 0.45, 0, 0.372, 0.02, col);
    b.box('head', 0.07, 0.03, 0.38, 0, 0.5, 0, darker(col, 0.9));
  },
  fireHelmet(b, col) {
    b.box('head', 0.38, 0.14, 0.38, 0, 0.44, 0, col);
    b.box('head', 0.43, 0.02, 0.54, 0, 0.375, -0.05, darker(col, 0.85));
    b.box('head', 0.11, 0.12, 0.012, 0, 0.45, 0.196, '#f2c230');
    b.box('head', 0.04, 0.035, 0.4, 0, 0.525, 0, darker(col, 0.8));
  },
  tacHelmet(b, col) {
    b.box('head', 0.39, 0.15, 0.39, 0, 0.43, -0.005, col);
    b.box('head', 0.39, 0.18, 0.04, 0, 0.27, -0.185, col);
    for (const sx of [1, -1]) b.box('head', 0.035, 0.12, 0.16, sx * 0.19, 0.27, -0.06, darker(col, 0.8));
    b.box('head', 0.37, 0.025, 0.05, 0, 0.358, 0.19, darker(col, 0.7));
  },
  goggles(b, strap = '#151515', lens = '#5d6b75') {
    b.box('head', 0.345, 0.04, 0.345, 0, 0.255, 0, strap);
    for (const sx of [1, -1]) b.box('head', 0.12, 0.08, 0.025, sx * 0.08, 0.255, 0.178, lens);
  },
  visor(b, col = '#a9c3d6') {
    b.box('head', 0.36, 0.22, 0.02, 0, 0.22, 0.205, col);
  },
  milHelmet(b, col) {
    b.box('head', 0.4, 0.15, 0.4, 0, 0.43, 0, col);
    b.box('head', 0.43, 0.02, 0.43, 0, 0.36, 0, darker(col, 0.85));
    for (const sx of [1, -1]) b.box('head', 0.012, 0.22, 0.03, sx * 0.168, 0.25, 0.05, '#2a2a22');
  },
  beanie(b, col) {
    b.box('head', 0.35, 0.12, 0.35, 0, 0.42, 0, col);
    b.box('head', 0.356, 0.05, 0.356, 0, 0.372, 0, darker(col, 1.25));
  },
  fedora(b, col, band = '#141414') {
    b.box('head', 0.5, 0.018, 0.46, 0, 0.372, -0.005, col);
    b.box('head', 0.33, 0.13, 0.3, 0, 0.44, -0.005, col);
    b.box('head', 0.334, 0.035, 0.304, 0, 0.395, -0.005, band);
    b.box('head', 0.07, 0.025, 0.26, 0, 0.51, -0.005, darker(col, 0.75));
  },
  chefHat(b) {
    b.box('head', 0.35, 0.09, 0.35, 0, 0.41, 0, '#f4f4f2');
    b.box('head', 0.39, 0.18, 0.39, 0, 0.54, 0, '#ffffff');
  },
  partyHat(b, col) {
    b.cyl('head', 0.006, 0.12, 0.28, 0.03, 0.5, 0, col, 0, 0, -0.15, 4);
    b.box('head', 0.05, 0.05, 0.05, 0.05, 0.645, 0, '#ffe14a');
  },
  coneHat(b) {
    b.box('head', 0.34, 0.03, 0.34, 0, 0.38, 0, '#1b1b1b');
    b.cyl('head', 0.03, 0.14, 0.38, 0, 0.585, 0, '#ff6a1a', 0, 0, 0, 4);
    b.cyl('head', 0.075, 0.1, 0.06, 0, 0.6, 0, '#f2f2f2', 0, 0, 0, 4);
  },
  boxHead(b) {
    b.box('head', 0.42, 0.42, 0.42, 0, 0.2, 0, '#b88a55');
    b.box('head', 0.42, 0.012, 0.2, 0, 0.44, 0.17, '#a87c4a', -0.5);
    b.box('head', 0.42, 0.012, 0.2, 0, 0.44, -0.17, '#a87c4a', 0.5);
    b.box('head', 0.12, 0.012, 0.425, 0, 0.2, 0, '#c9a46a');
    b.plane('head', 0.42, 0.42, 0, 0.2, 0.2106, faceMaterial({ face: 'smile', skin: '#b88a55' }));
  },
  bucketHat(b, col) {
    b.box('head', 0.35, 0.1, 0.35, 0, 0.41, 0, col);
    b.box('head', 0.46, 0.02, 0.46, 0, 0.365, 0, darker(col, 0.9), 0.06);
  },
  strawHat(b) {
    b.box('head', 0.6, 0.02, 0.6, 0, 0.375, 0, '#d9b45c');
    b.box('head', 0.34, 0.13, 0.34, 0, 0.44, 0, '#d4ad55');
    b.box('head', 0.344, 0.03, 0.344, 0, 0.395, 0, '#8a3a26');
  },
  beret(b, col) { b.box('head', 0.37, 0.05, 0.37, 0.02, 0.385, 0, col, 0, 0, -0.12); },
  hood(b, col) {
    b.box('head', 0.38, 0.03, 0.37, 0, 0.385, -0.01, col);
    b.box('head', 0.38, 0.38, 0.035, 0, 0.2, -0.185, col);
    for (const sx of [1, -1]) b.box('head', 0.025, 0.36, 0.36, sx * 0.18, 0.2, -0.005, col);
    b.box('torso', 0.3, 0.08, 0.1, 0, 0.6, -0.14, darker(col, 0.9));
  },
  headset(b, col = '#202020') {
    b.box('head', 0.37, 0.02, 0.04, 0, 0.38, 0, col);
    for (const sx of [1, -1]) b.box('head', 0.03, 0.09, 0.08, sx * 0.18, 0.24, 0, col);
    b.box('head', 0.012, 0.012, 0.12, 0.17, 0.16, 0.12, col, 0, 0.35);
  },
  earpiece(b) {
    b.box('head', 0.02, 0.04, 0.03, -0.172, 0.23, 0.04, '#111111');
    b.box('head', 0.008, 0.2, 0.008, -0.172, 0.1, 0.03, '#d6d6d6');
  },
  sunglasses(b) {
    b.box('head', 0.32, 0.018, 0.012, 0, 0.27, 0.172, '#0d0d0d');
    for (const sx of [1, -1]) b.box('head', 0.115, 0.07, 0.014, sx * 0.08, 0.245, 0.173, '#0d0d0d');
    for (const sx of [1, -1]) b.box('head', 0.012, 0.018, 0.17, sx * 0.168, 0.27, 0.09, '#0d0d0d');
  },
  pixelShades(b) {
    b.box('head', 0.34, 0.03, 0.014, 0, 0.275, 0.174, '#050505');
    for (const sx of [1, -1]) {
      b.box('head', 0.13, 0.05, 0.016, sx * 0.08, 0.24, 0.175, '#050505');
      b.box('head', 0.09, 0.025, 0.018, sx * 0.08 - 0.02, 0.21, 0.175, '#050505');
      b.box('head', 0.025, 0.025, 0.02, sx * 0.08 - 0.03, 0.255, 0.176, '#ffffff');
    }
  },
  glasses(b, col = '#1d1d1d') {
    for (const sx of [1, -1]) {
      const x = sx * 0.08;
      b.box('head', 0.1, 0.012, 0.01, x, 0.285, 0.172, col);
      b.box('head', 0.1, 0.012, 0.01, x, 0.205, 0.172, col);
      b.box('head', 0.012, 0.09, 0.01, x - 0.05, 0.245, 0.172, col);
      b.box('head', 0.012, 0.09, 0.01, x + 0.05, 0.245, 0.172, col);
    }
    b.box('head', 0.06, 0.012, 0.01, 0, 0.26, 0.172, col);
  },
  bandanaFace(b, col) {
    b.box('head', 0.338, 0.13, 0.338, 0, 0.1, 0, col);
    b.taper('head', 0.2, 0.04, 0.1, 0.01, 0.01, 0, -0.005, 0.17, col);
  },
  bandanaHead(b, col) {
    b.box('head', 0.338, 0.07, 0.338, 0, 0.33, 0, col);
    b.box('head', 0.06, 0.08, 0.04, 0.04, 0.28, -0.18, col, 0, 0, 0.3);
  },
  clownWig(b) {
    for (const [x, col] of [[0.19, '#ff3b30'], [-0.19, '#2f7bff']]) b.box('head', 0.1, 0.16, 0.24, x, 0.32, -0.02, col);
    b.box('head', 0.2, 0.08, 0.22, 0, 0.4, -0.04, '#ffd60a');
    b.box('head', 0.06, 0.06, 0.05, 0, 0.17, 0.19, '#e0131b');
  },
  nurseCap(b) {
    b.box('head', 0.26, 0.06, 0.12, 0, 0.395, 0.06, '#f6f6f6', -0.25);
    b.box('head', 0.05, 0.016, 0.01, 0, 0.405, 0.125, '#d81f26', -0.25);
    b.box('head', 0.016, 0.05, 0.01, 0, 0.405, 0.125, '#d81f26', -0.25);
  },
  /** GP-5 civil gas mask: grey rubber helmet-mask, two round eyepieces in aluminium rims, a
   *  short valve box at the mouth with the ribbed GP-5 filter canister screwed on below it. */
  gp5(b, rubber = '#64685f') {
    b.box('head', 0.336, 0.336, 0.336, 0, 0.2, 0, rubber);
    b.box('head', 0.34, 0.03, 0.34, 0, 0.34, 0, darker(rubber, 0.82));
    b.box('head', 0.34, 0.025, 0.34, 0, 0.06, 0, darker(rubber, 0.82));
    for (const sx of [1, -1]) {
      b.cyl('head', 0.058, 0.058, 0.03, sx * 0.08, 0.245, 0.178, '#9a9d96', Math.PI / 2);
      b.cyl('head', 0.047, 0.047, 0.032, sx * 0.08, 0.245, 0.181, '#1b2628', Math.PI / 2);
    }
    b.cyl('head', 0.042, 0.048, 0.06, 0, 0.12, 0.19, '#3d403b', Math.PI / 2);
    b.cyl('head', 0.058, 0.058, 0.085, 0, 0.055, 0.22, '#55603f', 0.55);
    b.cyl('head', 0.061, 0.061, 0.015, 0, 0.075, 0.205, '#3c4430', 0.55);
    b.cyl('head', 0.061, 0.061, 0.015, 0, 0.03, 0.236, '#3c4430', 0.55);
  },
  /** Generic modern CBRN mask: black half-face rubber, wide visor, side-mounted filter. */
  milMask(b) {
    b.box('head', 0.34, 0.27, 0.07, 0, 0.18, 0.15, '#151617');
    b.box('head', 0.27, 0.1, 0.02, 0, 0.255, 0.186, '#38505a');
    b.box('head', 0.09, 0.07, 0.04, 0, 0.11, 0.195, '#202122');
    b.cyl('head', 0.05, 0.05, 0.07, -0.13, 0.11, 0.19, '#3b3f33', 0, 0, Math.PI / 2 - 0.4);
    b.box('head', 0.345, 0.025, 0.345, 0, 0.3, 0, '#151617');
  },
  /** OZK rubberised hood, closed tightly around a GP-5 mask. */
  ozkHood(b, col) {
    b.box('head', 0.37, 0.035, 0.37, 0, 0.385, 0, col);
    b.box('head', 0.37, 0.4, 0.035, 0, 0.19, -0.185, col);
    for (const sx of [1, -1]) b.box('head', 0.03, 0.38, 0.36, sx * 0.185, 0.19, 0, col);
    b.box('head', 0.37, 0.04, 0.37, 0, 0.0, 0, col);
    b.box('torso', 0.38, 0.12, 0.26, 0, 0.6, 0, col);
  },
  hazmatHood(b, col) {
    b.box('head', 0.4, 0.05, 0.4, 0, 0.4, 0, col);
    b.box('head', 0.4, 0.42, 0.04, 0, 0.19, -0.2, col);
    for (const sx of [1, -1]) b.box('head', 0.04, 0.42, 0.4, sx * 0.2, 0.19, 0, col);
    b.box('head', 0.4, 0.06, 0.4, 0, -0.02, 0, col);
    b.box('head', 0.4, 0.04, 0.02, 0, 0.36, 0.195, col);
    b.box('head', 0.4, 0.08, 0.02, 0, 0.04, 0.195, col);
    b.mesh('head', roundedBox(0.36, 0.28, 0.01, 0), new THREE.MeshStandardMaterial({ color: '#bfe3f2', transparent: true, opacity: 0.32, roughness: 0.1 }), 0, 0.21, 0.198);
    b.box('head', 0.12, 0.08, 0.05, 0, 0.09, 0.19, '#1c1c1c');
  },
  astroHelmet(b) {
    b.box('head', 0.44, 0.44, 0.44, 0, 0.2, 0, '#eeeeee');
    b.box('head', 0.34, 0.26, 0.01, 0, 0.22, 0.222, '#c89b2a');
    b.box('torso', 0.46, 0.06, 0.3, 0, 0.6, 0, '#cfcfcf');
  },
  beekeeperHat(b) {
    b.box('head', 0.52, 0.02, 0.52, 0, 0.38, 0, '#efe9d6');
    b.box('head', 0.34, 0.1, 0.34, 0, 0.44, 0, '#efe9d6');
    b.mesh('head', roundedBox(0.46, 0.36, 0.46, 0), new THREE.MeshStandardMaterial({ color: '#222222', transparent: true, opacity: 0.45, roughness: 1, depthWrite: false }), 0, 0.19, 0);
  },
  // ---------- torso
  belt(b, col = '#151515', buckle = '#c9a64a') {
    b.box('torso', 0.416, 0.04, 0.245, 0, 0.125, 0, col);
    b.box('torso', 0.06, 0.035, 0.012, 0, 0.125, 0.125, buckle);
  },
  collar(b, col = '#f2f2f2') {
    for (const sx of [1, -1]) b.box('torso', 0.07, 0.05, 0.012, sx * 0.04, 0.57, 0.123, col, 0, 0, sx * 0.5);
  },
  tie(b, col) {
    b.box('torso', 0.055, 0.04, 0.014, 0, 0.555, 0.126, darker(col, 0.85));
    b.taper('torso', 0.045, 0.06, 0.28, 0.012, 0.012, 0, 0.395, 0.126, col);
  },
  suit(b, L, jacket, shirt = '#f2f2f2', tie = '#8a1d24') {
    // shirt V and tie in the jacket opening, lapels, buttons and a hem below the waist
    b.taper('torso', 0.15, 0.02, 0.26, 0.01, 0.01, 0, 0.47, 0.121, shirt);
    if (tie) CODE_KIT.tie(b, tie);
    for (const sx of [1, -1]) b.box('torso', 0.035, 0.24, 0.012, sx * 0.06, 0.46, 0.124, darker(jacket, 0.8), 0, 0, sx * 0.3);
    for (const y of [0.28, 0.2]) b.box('torso', 0.02, 0.02, 0.01, 0, y, 0.125, '#0d0d0d');
    b.box('torso', 0.415, 0.08, 0.242, 0, 0.12, 0, jacket);
    b.box('torso', 0.06, 0.02, 0.01, 0.13, 0.47, 0.123, '#f2f2f2');
  },
  vest(b, col, tex = null, h = 0.42) {
    b.taper('torso', 0.474, 0.425, h, 0.258, 0.258, 0, 0.6 - h / 2 - 0.01, 0, col, tex);
  },
  hiVis(b, col = '#ff7a1a') {
    CODE_KIT.vest(b, col, `hivis|${col}|#dfe4ea`);
  },
  tacVest(b, col, text) {
    CODE_KIT.vest(b, col, null, 0.4);
    for (const x of [-0.12, 0, 0.12]) b.box('torso', 0.09, 0.1, 0.04, x, 0.27, 0.146, darker(col, 0.8));
    b.box('torso', 0.08, 0.12, 0.035, -0.12, 0.45, 0.145, darker(col, 0.85));
    if (text) b.patch(text, { bg: '#111111', fg: '#f2f2f2' }, 0.44, true);
  },
  starBadge(b, col = '#e5bf4f', x = 0.11, y = 0.46) {
    b.box('torso', 0.045, 0.045, 0.01, x, y, 0.126, col, 0, 0, 0);
    b.box('torso', 0.045, 0.045, 0.01, x, y, 0.127, col, 0, 0, Math.PI / 4);
  },
  shieldBadge(b, col = '#c9ccd1', x = 0.11, y = 0.46) {
    b.taper('torso', 0.06, 0.03, 0.06, 0.01, 0.01, x, y, 0.126, col);
  },
  radio(b) {
    b.box('torso', 0.045, 0.08, 0.035, -0.13, 0.52, 0.14, '#121212');
    b.box('torso', 0.01, 0.06, 0.01, -0.14, 0.59, 0.14, '#121212');
  },
  labCoat(b, col = '#f4f4f2') {
    b.box('torso', 0.44, 0.34, 0.26, 0, -0.1, 0, col);
    for (const sx of [1, -1]) b.box('torso', 0.035, 0.28, 0.012, sx * 0.07, 0.44, 0.124, darker(col, 0.88), 0, 0, sx * 0.25);
    b.box('torso', 0.09, 0.07, 0.01, 0.12, 0.42, 0.125, darker(col, 0.92));
  },
  apron(b, col) {
    b.box('torso', 0.34, 0.5, 0.012, 0, 0.17, 0.127, col);
    for (const sx of [1, -1]) b.box('torso', 0.03, 0.16, 0.012, sx * 0.08, 0.5, 0.127, col);
  },
  overallBib(b, col) {
    b.box('torso', 0.3, 0.26, 0.012, 0, 0.32, 0.125, col);
    for (const sx of [1, -1]) {
      b.box('torso', 0.05, 0.3, 0.012, sx * 0.11, 0.45, 0.125, col);
      b.box('torso', 0.05, 0.012, 0.25, sx * 0.11, 0.601, 0, col);
      b.box('torso', 0.05, 0.45, 0.012, sx * 0.11, 0.38, -0.125, col);
      b.box('torso', 0.03, 0.03, 0.012, sx * 0.11, 0.45, 0.133, '#d6c37a');
    }
    b.box('torso', 0.1, 0.07, 0.01, 0, 0.36, 0.133, darker(col, 0.85));
  },
  backpack(b, col) {
    b.box('torso', 0.32, 0.38, 0.14, 0, 0.36, -0.19, col);
    b.box('torso', 0.26, 0.12, 0.05, 0, 0.25, -0.27, darker(col, 0.85));
    for (const sx of [1, -1]) b.box('torso', 0.04, 0.4, 0.012, sx * 0.12, 0.4, 0.125, darker(col, 0.7));
  },
  lootSack(b) {
    b.box('torso', 0.3, 0.34, 0.24, 0.05, 0.42, -0.25, '#c2a46c', 0.1, 0, 0.15);
    b.box('torso', 0.1, 0.1, 0.1, 0.0, 0.64, -0.2, '#a88a52');
    b.plane('torso', 0.14, 0.14, 0.05, 0.42, -0.371, textPatchMaterial('$', { bg: null, fg: '#2a6b2a', w: 64, h: 64, font: 'bold 54px Arial, sans-serif' }), Math.PI);
  },
  duffel(b, col = '#1a1a1a') {
    b.box('torso', 0.012, 0.5, 0.03, 0, 0.36, 0.125, col, 0, 0, 0.65);
    b.box('torso', 0.36, 0.16, 0.16, -0.05, 0.08, -0.2, col);
  },
  satchel(b, col) {
    b.box('torso', 0.012, 0.6, 0.04, 0, 0.34, 0.128, darker(col, 0.8), 0, 0, -0.7);
    b.box('torso', 0.26, 0.2, 0.08, -0.26, 0.08, 0.02, col, 0, Math.PI / 2);
  },
  goldChain(b) {
    for (let i = 0; i < 9; i++) {
      const t = (i / 8 - 0.5) * 2;
      b.box('torso', 0.03, 0.02, 0.012, t * 0.09, 0.5 - (1 - t * t) * 0.09, 0.126, '#e8c443', 0, 0, t * 0.5);
    }
    b.box('torso', 0.05, 0.06, 0.014, 0, 0.395, 0.128, '#e8c443');
  },
  stethoscope(b) {
    for (const sx of [1, -1]) b.box('torso', 0.014, 0.22, 0.012, sx * 0.08, 0.5, 0.126, '#3a3d42', 0, 0, sx * 0.25);
    b.cyl('torso', 0.025, 0.025, 0.012, -0.04, 0.37, 0.128, '#c0c4ca', Math.PI / 2);
  },
  lanyard(b, col = '#2552b5') {
    for (const sx of [1, -1]) b.box('torso', 0.014, 0.2, 0.01, sx * 0.05, 0.48, 0.124, col, 0, 0, sx * 0.25);
    b.box('torso', 0.07, 0.09, 0.01, 0, 0.35, 0.127, '#f4f4f4');
    b.box('torso', 0.05, 0.03, 0.012, 0, 0.36, 0.128, '#5a7fb8');
  },
  holster(b, side = 'R') {
    b.box('thigh' + side, 0.06, 0.16, 0.1, (side === 'R' ? -1 : 1) * 0.115, -0.08, 0, '#121212');
  },
  kneepads(b, col = '#1a1a1a') {
    for (const s of ['L', 'R']) b.box('shin' + s, 0.17, 0.09, 0.05, 0, -0.01, 0.085, col);
  },
  boots(b, col, h = 0.16) {
    for (const s of ['L', 'R']) b.box('shin' + s, 0.176, h, 0.186, 0, -0.37 + h / 2, 0, col);
  },
  gasBag(b, col = '#6b6a4a') {
    b.box('torso', 0.012, 0.6, 0.04, 0, 0.34, 0.128, darker(col, 0.8), 0, 0, 0.7);
    b.box('torso', 0.2, 0.22, 0.11, 0.25, 0.06, 0.02, col, 0, Math.PI / 2);
  },
  oxygenPack(b) {
    b.box('torso', 0.36, 0.42, 0.16, 0, 0.36, -0.2, '#e6e6e6');
    b.box('torso', 0.12, 0.06, 0.03, 0, 0.42, 0.132, '#3a6ad0');
  },
  tracksuitStripes(b, col = '#f2f2f2') {
    for (const s of ['L', 'R']) {
      const sx = s === 'L' ? 1 : -1;
      b.box('upperArm' + s, 0.012, 0.38, 0.03, sx * 0.058, -0.16, 0, col);
      b.box('foreArm' + s, 0.012, 0.3, 0.03, sx * 0.057, -0.13, 0, col);
      b.box('thigh' + s, 0.012, 0.5, 0.03, sx * 0.096, -0.18, 0, col);
      b.box('shin' + s, 0.012, 0.36, 0.03, sx * 0.086, -0.17, 0, col);
    }
  },
  zipper(b, col = '#d6d6d6') { b.box('torso', 0.012, 0.46, 0.01, 0, 0.36, 0.122, col); },
  kangarooPocket(b, col) { b.box('torso', 0.24, 0.12, 0.012, 0, 0.21, 0.123, darker(col, 0.88)); },
  bloodStains(b) {
    for (const [p, x, y, z, w, h] of [['torso', 0.08, 0.35, 0.122, 0.08, 0.1], ['torso', -0.1, 0.22, 0.122, 0.06, 0.05], ['thighL', 0.0, -0.1, 0.101, 0.07, 0.06]]) b.box(p, w, h, 0.004, x, y, z, '#5a1414');
  },
  // ---------- one-off costume parts
  bananaSuit(b) {
    const c = '#f2d43a';
    b.box('head', 0.4, 0.06, 0.4, 0, 0.39, 0, c); b.box('head', 0.4, 0.4, 0.05, 0, 0.2, -0.2, c);
    for (const sx of [1, -1]) b.box('head', 0.05, 0.4, 0.4, sx * 0.2, 0.2, 0, c);
    b.box('head', 0.12, 0.2, 0.12, 0, 0.5, -0.03, c, -0.2); b.box('head', 0.06, 0.06, 0.06, 0, 0.62, -0.06, '#4a3416');
  },
  cowboyHat(b, col) {
    b.box('head', 0.56, 0.02, 0.46, 0, 0.372, 0, col);
    for (const sx of [1, -1]) b.box('head', 0.1, 0.02, 0.46, sx * 0.29, 0.4, 0, col, 0, 0, sx * -0.5);
    b.box('head', 0.32, 0.13, 0.3, 0, 0.44, 0, col);
  },
  clownShoes(b, col) { for (const s of ['L', 'R']) b.box('foot' + s, 0.2, 0.1, 0.36, 0, -0.035, 0.08, col); },
  epaulettes(b, col) { for (const s of ['L', 'R']) b.box('upperArm' + s, 0.152, 0.03, 0.174, 0, -0.14, 0, col); },
  whistle(b) { b.box('torso', 0.02, 0.2, 0.01, 0.05, 0.48, 0.123, '#c0c4ca', 0, 0, 0.3); },
  eyeMask(b, col) { b.box('head', 0.34, 0.06, 0.012, 0, 0.245, 0.172, col); },
  balaclava(b, col) { b.box('head', 0.34, 0.04, 0.34, 0, 0.37, 0, col); },
  rose(b, x, y) { b.box('torso', 0.04, 0.04, 0.014, x, y, 0.126, '#c0131b'); },
  medCross(b, x, y) { b.box('torso', 0.06, 0.02, 0.01, x, y, 0.123, '#d81f26'); b.box('torso', 0.02, 0.06, 0.01, x, y, 0.124, '#d81f26'); },
  chefFront(b) { for (const y of [0.5, 0.42, 0.34]) for (const sx of [1, -1]) b.box('torso', 0.02, 0.02, 0.01, sx * 0.07, y, 0.123, '#1a1a1a'); },
};

/* ------------------------------------------------------------------------------------------ */
/* The same body and kit from the Blender library                                              */
/* ------------------------------------------------------------------------------------------ */

const ids = (t) => new Set(t.split(' '));
/** Cut of the clothes per outfit: which shirts tuck in, button up, gather at the wrist, and so on. */
const TUCKED = ids('officeworker manager intern janitor police security prisonguard pilot cowboy doctor business don hitman mobster consigliere paramedic firefighter ozk hazmat astronaut zombiecop zombieworker mechanic farmer overall');
const BUTTONED = ids('flannel beach janitor mechanic mailman police paramedic security prisonguard soldier cowboy farmer manager pilot zombiecop doctor courier');
const RIBBED = ids('hoodie sweater tracksuit thief gangster gp5survivor burglar mime getaway bankrobber hazmat inmate');
const WORKWEAR = ids('janitor mechanic construction firefighter police paramedic security prisonguard swat riot soldier bouncer ozk hazmat cbrn gp5 pbf gp5survivor fisherman cowboy farmer flannel mailman thug prisoner zombiecop');
const TACTICAL = ids('swat riot soldier cbrn');
const THIN_GLOVES = ids('paramedic scientist mime clown hitman burglar bankrobber getaway ozk');
const PLAIN = ids('shadow grinner faceless watcher glitch banana astronaut ozk hazmat');
/** A look is in a cut group when its id is listed above or its own `cut` string names the group. */
const inCut = (set, name, L) => set.has(L.id) || (' ' + (L.cut || '') + ' ').includes(` ${name} `);

/** Kodii's body in Blender meshes: the same sharp block proportions, dressed in modelled clothes. */
function blenderBody(b, L) {
  if (L.own === 'officer') {
    b.put('torso', 'off_torso'); b.put('torso', 'off_cape'); b.put('head', 'off_head');
    for (const s of ['L', 'R']) for (const [p, id] of [['upperArm', 'off_upper'], ['foreArm', 'off_fore'], ['thigh', 'off_thigh'], ['shin', 'off_shin'], ['foot', 'off_foot']]) b.put(p + s, id, {}, { mirror: s === 'R', ...(p === 'foot' ? { rot: [0, s === 'L' ? 0.2 : -0.2, 0] } : {}) });
    return;
  }
  const S = L.skin, sh = L.shirt, pa = L.pants, id = L.id;
  const all = L.allTex || null;
  const sTex = all || L.shirtTex || null, pTex = all || L.pantsTex || null;
  const skin = all ? { tex: all } : {}, shirt = { tex: sTex }, pants = { tex: pTex };
  if (L.sleeves === 'none') {
    b.put('torso', 'torso_bare', { a: S }, skin);
    b.put('torso', 'tank', { a: sh }, shirt);
  } else {
    b.put('torso', inCut(TUCKED, 'tucked', L) ? 'torso_tucked' : 'torso_shirt', { a: sh }, shirt);
    if (inCut(BUTTONED, 'buttoned', L)) { b.put('torso', 'shirt_collar', { a: darker(sh, 0.92) }); b.put('torso', 'shirt_front', { a: darker(sh, 0.92), b: '#d9d9d2' }); }
    else if (!inCut(PLAIN, 'plain', L)) b.put('torso', 'collar_crew', { a: darker(sh, 0.78) });
  }
  const suit = id === 'astronaut';
  if (suit) b.put('torso', 'hips_suit', { a: pa, b: '#c4c7cb' }, pants);
  else if (L.legs === 'long') b.put('torso', 'hips_trousers', { a: pa, b: '#b9bdc2' }, pants);
  if (L.legs === 'long' && !suit && inCut(TUCKED, 'tucked', L)) b.put('torso', 'waist_trousers', { a: pa, b: '#b9bdc2' }, pants);
  if (L.gown) b.put('torso', 'hips_trousers', { a: pa, b: pa }, pants);
  else if (L.legs !== 'long') b.put('torso', 'hips_shorts', { a: pa, b: darker(pa, 0.84) }, pants);
  b.put('torso', 'neck', { a: L.neck });
  if (!L.noHead) b.put('head', 'head_cube', { a: L.headColor || S }, skin);
  if (L.face !== 'none') b.plane('head', 0.33, 0.33, 0, 0.2, 0.1655, faceMaterial(L));
  const glove = !L.gloves ? null : suit ? 'suit_glove' : inCut(TACTICAL, 'tac', L) ? 'glove_tac' : inCut(THIN_GLOVES, 'thin', L) ? 'glove_thin' : 'glove_work';
  const lum = (h) => { const c = new THREE.Color(h); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11; };
  const sat = (h) => { const o = {}; new THREE.Color(h).getHSL(o); return o.s; };
  for (const side of ['L', 'R']) {
    const up = 'upperArm' + side, fo = 'foreArm' + side, th = 'thigh' + side, sn = 'shin' + side, ft = 'foot' + side;
    const mirror = side === 'R';
    if (L.sleeves === 'long') {
      b.put(up, 'upper_sleeve', { a: sh }, { ...shirt, mirror });
      b.put(fo, inCut(RIBBED, 'ribbed', L) ? 'fore_sleeve_rib' : 'fore_sleeve', { a: sh, b: inCut(RIBBED, 'ribbed', L) ? darker(sh, 0.8) : darker(sh, 1.35) }, { ...shirt, mirror });
      if (!glove) b.put(fo, 'hand_bare', { a: S }, skin);
    } else {
      b.put(up, 'upper_bare', { a: S }, { ...skin, mirror });
      if (L.sleeves === 'short') b.put(up, 'sleeve_short', { a: sh }, { ...shirt, mirror });
      b.put(fo, glove ? 'fore_wrist' : 'fore_bare', { a: S }, { ...skin, mirror });
    }
    if (glove) b.put(fo, glove, { a: L.gloves, b: darker(L.gloves, 0.78) }, { mirror });
    if (L.gown) b.put(th, 'thigh_trousers', { a: S }, { ...skin, mirror });
    else b.put(th, L.legs === 'long' ? 'thigh_trousers' : 'thigh_shorts', { a: pa }, { ...pants, mirror });
    b.put(sn, L.legs === 'long' ? 'shin_trousers' : 'shin_bare', { a: L.legs === 'long' ? pa : S }, { ...(L.legs === 'long' ? pants : skin), mirror });
    if (!L.shoes) b.put(ft, 'foot_bare', { a: S }, skin);
    else if (id === 'clown') b.put(ft, 'shoe_clown', { a: L.shoes, b: '#2a1a10', c: '#ffd60a' }, { mirror });
    else if (inCut(WORKWEAR, 'work', L)) b.put(ft, 'shoe_work', { a: L.shoes, b: L.sole || darker(L.shoes, 0.5) }, { mirror });
    else if (!(' ' + (L.cut || '') + ' ').includes(' dress ') && (lum(L.shoes) > 0.35 || (sat(L.shoes) > 0.55 && lum(L.shoes) > 0.05))) b.put(ft, 'shoe_sneaker', { a: L.shoes, b: L.sole || (lum(L.shoes) > 0.6 ? '#c3c8cf' : '#f0f0ec'), c: '#3d62bd' }, { mirror });
    else b.put(ft, 'shoe_dress', { a: L.shoes, b: L.sole || darker(L.shoes, 0.55) }, { mirror });
  }
}

const FRONT = 0.1235;
const KIT = {
  cap: (b, col, brim = col) => b.put('head', 'cap', { a: col, b: brim === col ? darker(col, 0.86) : brim }),
  policeCap: (b, col, band = '#111111') => b.put('head', 'police_cap', { a: col, b: band }),
  hardHat: (b, col) => b.put('head', 'hard_hat', { a: col, b: '#2b2e33' }),
  fireHelmet: (b, col) => b.put('head', 'fire_helmet', { a: col, b: darker(col, 0.72) }),
  tacHelmet: (b, col) => b.put('head', 'tac_helmet', { a: col, b: darker(col, 0.7) }),
  goggles: (b, strap = '#151515', lens = '#5d6b75') => b.put('head', 'goggles', { a: strap, b: lens }),
  visor: (b, col = '#a9c3d6') => b.put('head', 'riot_visor', { a: col }),
  milHelmet: (b, col) => b.put('head', 'mil_helmet', { a: col, b: darker(col, 0.7) }),
  beanie: (b, col) => b.put('head', 'beanie', { a: col, b: darker(col, 1.3) }),
  fedora: (b, col, band = '#141414') => b.put('head', 'fedora', { a: col, b: band }),
  chefHat: (b) => b.put('head', 'chef_hat', { a: '#ffffff', b: '#efefea' }),
  partyHat: (b, col) => b.put('head', 'party_hat', { a: col, b: '#ffe14a' }),
  coneHat: (b) => b.put('head', 'cone_hat', { a: '#ff6a1a' }),
  boxHead(b) { b.put('head', 'box_head'); b.plane('head', 0.42, 0.42, 0, 0.2, 0.2115, faceMaterial({ face: 'smile', skin: '#b88a55' })); },
  bucketHat: (b, col) => b.put('head', 'bucket_hat', { a: col, b: darker(col, 0.86) }),
  strawHat: (b) => b.put('head', 'straw_hat', { a: '#d9b45c', b: '#8a3a26' }),
  beret: (b, col) => b.put('head', 'beret', { a: col, b: '#2b2b2e' }),
  hood(b, col) { b.put('head', 'hood_up', { a: col, b: darker(col, 0.84) }); b.put('torso', 'hood_base', { a: darker(col, 0.92) }); },
  headset: (b, col = '#202020') => b.put('head', 'headset', { a: col }),
  earpiece: (b) => b.put('head', 'earpiece'),
  sunglasses: (b) => b.put('head', 'sunglasses'),
  pixelShades: (b) => b.put('head', 'pixel_shades'),
  glasses: (b, col = '#1d1d1d') => b.put('head', 'glasses', { a: col }),
  bandanaFace: (b, col) => b.put('head', 'bandana_face', { a: col }),
  bandanaHead: (b, col) => b.put('head', 'bandana_head', { a: col, b: darker(col, 0.75) }),
  clownWig: (b) => b.put('head', 'clown_wig', { a: '#ff3b30', b: '#2f7bff', c: '#ffd60a' }),
  nurseCap: (b) => b.put('head', 'nurse_cap'),
  pbf: (b, rubber = '#b6b7ae') => b.put('head', 'pbf', { a: rubber, b: darker(rubber, 0.74) }),
  gp5: (b, rubber = '#64685f') => b.put('head', 'gp5', { a: rubber, b: darker(rubber, 0.7) }),
  milMask: (b) => b.put('head', 'mil_mask'),
  ozkHood(b, col) { b.put('head', 'ozk_hood', { a: col, b: darker(col, 0.8) }); b.put('torso', 'ozk_cape', { a: col, b: darker(col, 0.85) }); },
  hazmatHood(b, col) { b.put('head', 'hazmat_hood', { a: col, b: '#26282a' }); b.put('torso', 'hazmat_cape', { a: col, b: darker(col, 0.8) }); },
  astroHelmet(b) { b.put('head', 'astro_helmet', { a: '#eeeeee' }); b.put('torso', 'astro_ring'); },
  beekeeperHat: (b) => b.put('head', 'bee_hat', { a: '#efe9d6', b: '#8a6a3a' }),
  belt(b, col = '#151515', buckle = '#c9a64a') {
    b.put('torso', 'belt', { a: col, b: buckle });
    if (b.L.duty || b.L.id === 'police' || b.L.id === 'security' || b.L.id === 'prisonguard') b.put('torso', 'duty_kit');
  },
  collar(b, col = '#f2f2f2') { b.put('torso', 'shirt_collar', { a: col }); b.put('torso', 'shirt_front', { a: darker(col, 0.95), b: '#c9ccd1' }); },
  tie: (b, col) => b.put('torso', 'tie', { a: col, b: darker(col, 0.8) }),
  suit(b, L, jacket, shirt = '#f2f2f2', tie = '#8a1d24') {
    b.put('torso', 'suit_front', { b: shirt, c: darker(jacket, 0.8) });
    b.put('torso', 'suit_skirt', { a: jacket, b: darker(jacket, 0.82) }, { tex: L.shirtTex || null });
    b.put('torso', 'shirt_collar', { a: shirt });
    if (tie) b.put('torso', 'tie_short', { a: tie, b: darker(tie, 0.8) });
  },
  vest: (b, col) => b.put('torso', 'waistcoat', { a: col, b: b.L.shirt }),
  hiVis: (b, col = '#ff7a1a') => b.put('torso', 'hivis_vest', { a: col, b: '#dfe4ea', c: '#e2f03a' }),
  tacVest(b, col, text) {
    b.put('torso', 'plate_carrier', { a: col, b: darker(col, 0.8) });
    if (text) b.plane('torso', 0.24, 0.06, 0, 0.475, -0.1665, textPatchMaterial(text, { bg: '#111111', fg: '#f2f2f2' }), Math.PI);
  },
  starBadge: (b, col = '#e5bf4f', x = 0.11, y = 0.46) => b.put('torso', 'star_badge', { a: col }, { pos: [x, y, FRONT + 0.004] }),
  shieldBadge: (b, col = '#c9ccd1', x = 0.11, y = 0.46) => b.put('torso', 'shield_badge', { a: col }, { pos: [x, y, FRONT + 0.004] }),
  radio: (b) => b.put('torso', 'radio'),
  labCoat: (b, col = '#f4f4f2') => b.put('torso', 'lab_coat', { a: col, b: darker(col, 0.93) }),
  apron: (b, col) => b.put('torso', 'apron', { a: col, b: darker(col, 0.92) }),
  overallBib: (b, col) => b.put('torso', 'overall_bib', { a: col, b: darker(col, 0.86) }),
  backpack: (b, col) => b.put('torso', 'backpack', { a: col, b: darker(col, 0.76) }),
  lootSack(b) {
    b.put('torso', 'loot_sack', { a: '#c2a46c' });
    b.plane('torso', 0.16, 0.16, 0.05, 0.38, -0.389, textPatchMaterial('$', { bg: null, fg: '#2a6b2a', w: 64, h: 64, font: 'bold 54px Arial, sans-serif' }), Math.PI);
  },
  duffel: (b, col = '#1a1a1a') => b.put('torso', 'duffel', { a: darker(col, 1.5), b: col }),
  satchel: (b, col) => b.put('torso', 'satchel', { a: col, b: darker(col, 0.8) }),
  goldChain: (b) => b.put('torso', 'gold_chain'),
  stethoscope: (b) => b.put('torso', 'stethoscope', { a: '#2b2e33' }),
  lanyard: (b, col = '#2552b5') => b.put('torso', 'lanyard', { a: col }),
  holster: (b, side = 'R') => b.put('thigh' + side, 'holster', {}, { mirror: side === 'R' }),
  kneepads(b, col = '#1a1a1a') { for (const s of ['L', 'R']) b.put('shin' + s, 'kneepads', { a: col, b: '#33363b' }); },
  boots(b, col, h = 0.16) {
    const L = b.L, tall = h >= 0.3 || L.id === 'hazmat' || L.id === 'astronaut';
    for (const s of ['L', 'R']) b.swap('shin' + s, 'shin_trousers', tall ? 'shin_slim' : 'shin_bloused', { a: L.pants }, { tex: L.allTex || L.pantsTex || null, mirror: s === 'R' });
    for (const s of ['L', 'R']) b.put('shin' + s, tall ? 'boot_tall' : 'boot_combat', { a: col, b: darker(col, 0.72) }, { pos: [0, -0.37, 0], scale: [1, h / 0.2, 1], mirror: s === 'R' });
  },
  gasBag: (b, col = '#6b6a4a') => b.put('torso', 'gas_bag', { a: col, b: darker(col, 0.8) }),
  oxygenPack: (b) => (b.L.id === 'astronaut' ? b.put('torso', 'life_pack', { a: '#e6e6e6', b: '#c4c7cb' }) : b.put('torso', 'scba', { a: '#e3b72b' })),
  tracksuitStripes(b, col = '#f2f2f2') {
    for (const s of ['L', 'R']) for (const [p, id] of [['upperArm', 'stripe_upper'], ['foreArm', 'stripe_fore'], ['thigh', 'stripe_thigh'], ['shin', 'stripe_shin']]) b.put(p + s, id, { a: col }, { mirror: s === 'R' });
  },
  zipper(b, col = '#d6d6d6') {
    b.put('torso', 'zipper', { a: col, b: darker(b.L.shirt, 0.75) });
    if (b.L.id !== 'hazmat' && b.L.id !== 'beekeeper') b.put('torso', 'collar_stand', { a: darker(b.L.shirt, 0.92) });
  },
  kangarooPocket(b, col) { b.put('torso', 'kangaroo_pocket', { a: darker(col, 0.95), b: darker(col, 0.78) }); b.put('torso', 'rib_hem', { a: darker(col, 0.86) }); },
  bloodStains(b) { b.put('torso', 'blood_torso'); b.put('thighL', 'blood_thigh'); },
  bananaSuit(b) { b.put('head', 'banana_hood', { a: '#f2d43a', b: '#d9b92c' }); b.put('torso', 'banana_peel', { a: '#f5dc55' }); },
  cowboyHat: (b, col) => b.put('head', 'cowboy_hat', { a: col, b: '#4a3020' }),
  clownShoes() { /* the clown's shoes are part of the body */ },
  epaulettes(b, col) { for (const s of ['L', 'R']) b.put('upperArm' + s, 'epaulette', { a: col, b: '#1a2236' }, { mirror: s === 'R' }); },
  whistle: (b) => b.put('torso', 'whistle'),
  eyeMask: (b, col) => b.put('head', 'eye_mask', { a: col }),
  balaclava: (b, col) => b.put('head', 'balaclava', { a: col, b: darker(col, 1.4) }),
  rose: (b, x, y) => b.put('torso', 'rose', {}, { pos: [x, y, FRONT + 0.006] }),
  medCross: (b, x, y) => b.put('torso', 'med_cross', {}, { pos: [x, y, FRONT + 0.001] }),
  chefFront: (b) => b.put('torso', 'chef_front', { a: '#f8f8f5', b: '#1a1a1a' }),
  // ---------- second wardrobe (blender/npcs_extra.py)
  hair: (b, style, col = b.L.hairC || '#2a1c14', tie = '#c62a2a') => b.put('head', 'hair_' + style, { a: col, b: style === 'mohawk' ? darker(b.L.skin, 0.72) : tie }),
  beard: (b, col = b.L.hairC || '#2a1c14') => b.put('head', 'beard', { a: col }),
  goatee: (b, col = b.L.hairC || '#2a1c14') => b.put('head', 'stubble_goatee', { a: col }),
  moustache: (b, col = b.L.hairC || '#2a1c14') => b.put('head', 'moustache', { a: col }),
  /** Any single piece by name: on(b, 'head', 'top_hat', '#111', '#a22'). */
  on: (b, part, id, a = '#808080', b2 = null, c = null) => b.put(part, id, { a, ...(b2 ? { b: b2 } : {}), ...(c ? { c } : {}) }),
  /** The same piece on both limbs of a pair, mirrored on the right. */
  pair(b, part, id, a = '#808080', b2 = null, c = null) { for (const s of ['L', 'R']) b.put(part + s, id, { a, ...(b2 ? { b: b2 } : {}), ...(c ? { c } : {}) }, { mirror: s === 'R' }); },
  skirt(b, col, len = '', hem = darker(col, 0.8), tex = null) {
    b.put('torso', 'hip_wrap', { a: col, b: hem }, { tex });
    for (const s of ['L', 'R']) b.put('thigh' + s, len === 'mini' ? 'thigh_mini' : len ? 'thigh_skirt_long' : 'thigh_skirt', { a: col, b: hem }, { tex, mirror: s === 'R' });
  },
  robe(b, col, hem = darker(col, 0.75), tex = null) {
    A.skirt(b, col, 'long', col, tex);
    for (const s of ['L', 'R']) b.put('shin' + s, 'shin_robe', { a: col, b: hem }, { tex, mirror: s === 'R' });
  },
  armour(b, col = '#a9afb6', trim = '#8a7a4a', legs = true) {
    b.put('torso', 'breastplate', { a: col, b: trim });
    A.pair(b, 'upperArm', 'pauldron', col, trim); A.pair(b, 'foreArm', 'vambrace', col, trim);
    if (legs) A.pair(b, 'shin', 'greave', col, trim);
  },
  coat(b, col, belt = true) { b.put('torso', 'lab_coat', { a: col, b: darker(col, 0.86) }); if (belt) b.put('torso', 'coat_belt', { a: darker(col, 0.9), b: '#5a4a30' }); },
};
/** Outfits call A.*; the Blender kit answers, or the code-built one when the library is missing. */
const A = Object.fromEntries([...new Set([...Object.keys(CODE_KIT), ...Object.keys(KIT)])].map((k) => [k, (...args) => { const f = npcPartsReady() ? KIT[k] : CODE_KIT[k]; if (f) f(...args); }]));
const buildBody = (b, L) => (npcPartsReady() ? blenderBody(b, L) : codeBody(b, L));


/* ------------------------------------------------------------------------------------------ */
/* Roster: Kodii in every outfit                                                               */
/* ------------------------------------------------------------------------------------------ */

const ZOMBIE_SKIN = '#8b9a72';
const POP = ['#c62a2a', '#2552b5', '#2f8f3f', '#e3b72b', '#6b2fa3', '#e86a1a', '#1f9aa8', '#d94f8a', '#3a3a3a', '#f2f2f2'];
const DENIM = ['#2f507f', '#3b5f94', '#26395c', '#4a4f57', '#1f2430'];

/**
 * Each outfit sets body colours (shirt / sleeves / pants / legs / shoes / gloves / skin / face)
 * and may add accessories via fn(b, L). vary(L, pick) randomises colours per NPC.
 */
/** Everyday people get a skin tone and a hair colour of their own from the seed. */
const TONES = ['#b59e7a', '#e3bd9b', '#cf9a70', '#a06c48', '#7a4f35', '#5c3b28', '#edcbb0'];
const HAIRS = ['#1b1512', '#3a261a', '#5e3b22', '#8a5a2c', '#c79a4e', '#9a3a1c', '#4a4a4c'];
const person = (L, p) => { L.skin = p(TONES); L.neck = darker(L.skin, 0.93); L.hairC = p(HAIRS); };
const older = (L, p) => { person(L, p); L.hairC = p(['#d9d9d6', '#b9babb', '#8f9092']); };
const DEAD = { skin: ZOMBIE_SKIN, neck: darker(ZOMBIE_SKIN, 0.88), face: 'zombie', behavior: 'zombie' };

export const ARCHETYPES = [
  // ---------- Main
  { id: 'kodii', name: 'Kodii', cat: 'Main', look: {} },
  // ---------- Citizen
  { id: 'casual', name: 'Casual Tee', cat: 'Citizen', look: { legs: 'long', pants: '#2f507f', shoes: '#ececec' }, vary: (L, p) => { L.shirt = p(POP); L.pants = p(DENIM); } },
  { id: 'hoodie', name: 'Hoodie', cat: 'Citizen', look: { sleeves: 'long', legs: 'long', pants: '#2a2d33', shoes: '#ececec' }, vary: (L, p) => { L.shirt = p(['#5a6270', '#7a2f2f', '#2f4f7a', '#3d5e3a', '#c9c9c9', '#202226']); }, fn: (b, L) => { A.hood(b, L.shirt); A.kangarooPocket(b, L.shirt); } },
  { id: 'tank', name: 'Tank Top', cat: 'Citizen', look: { sleeves: 'none', shirt: '#f4f4f4', pants: '#3a5a8c' }, vary: (L, p) => { L.shirt = p(['#f4f4f4', '#ffcf3a', '#3ad0c0', '#ff6a8a', '#7fd04a']); } },
  { id: 'sweater', name: 'Striped Sweater', cat: 'Citizen', look: { sleeves: 'long', legs: 'long', pants: '#2b3346', shoes: '#4a3020' }, vary: (L, p) => { const a = p(['#3b6fb6', '#b63b3b', '#3b9a5c', '#d08a2a']); L.shirtTex = `hstripe|${a}|${p(['#f2f2ee', '#1f2430'])}`; L.shirt = a; } },
  { id: 'flannel', name: 'Flannel Shirt', cat: 'Citizen', look: { sleeves: 'long', legs: 'long', pants: '#3b5f94', shoes: '#4a3020' }, vary: (L, p) => { const a = p(['#9c2f2f', '#2f5a9c', '#3a7a3a']); L.shirt = a; L.shirtTex = `plaid|${a}|#e8e2d0`; }, fn: (b) => A.beanie(b, '#3a3a3a') },
  { id: 'tracksuit', name: 'Tracksuit', cat: 'Citizen', look: { sleeves: 'long', legs: 'long', shoes: '#f4f4f4' }, vary: (L, p) => { L.shirt = L.pants = p(['#1f3fa8', '#1a1a1a', '#a81f2a', '#2f7a3a']); }, fn: (b) => { A.tracksuitStripes(b); A.zipper(b); } },
  { id: 'beach', name: 'Beach Shirt', cat: 'Citizen', look: { pants: '#1fb7c9' }, vary: (L, p) => { const a = p(['#1f9aa8', '#e86a1a', '#d94f8a']); L.shirt = a; L.shirtTex = `floral|${a}|#ffffff|#ffe14a|#c62a2a`; }, fn: (b) => A.sunglasses(b) },
  { id: 'jogger', name: 'Jogger', cat: 'Citizen', look: { sleeves: 'none', shirt: '#ff7a1a', pants: '#1a1a1a', shoes: '#3ad0c0' }, fn: (b) => A.headset(b, '#f2f2f2') },
  // ---------- Office
  { id: 'business', name: 'Business Suit', cat: 'Office', look: { shirt: '#22283a', sleeves: 'long', pants: '#1d2231', legs: 'long', shoes: '#0d0d0d' }, vary: (L, p) => { L.tie = p(['#8a1d24', '#2552b5', '#e3b72b', '#1f8a4c']); }, fn: (b, L) => A.suit(b, L, L.shirt, '#f2f2f2', L.tie) },
  { id: 'officeworker', name: 'Office Worker', cat: 'Office', look: { shirt: '#eef2f6', sleeves: 'long', pants: '#3a3f48', legs: 'long', shoes: '#1a1210' }, vary: (L, p) => { L.shirt = p(['#eef2f6', '#cfe0f2', '#f2e8d6']); L.tie = p(['#8a1d24', '#2552b5', '#3a3a3a']); }, fn: (b, L) => { A.collar(b, L.shirt); A.tie(b, L.tie); A.belt(b); A.lanyard(b); } },
  { id: 'manager', name: 'Manager Vest', cat: 'Office', look: { shirt: '#f2f2f2', sleeves: 'long', pants: '#2a2e36', legs: 'long', shoes: '#1a1210' }, fn: (b) => { A.vest(b, '#2a2e36', null, 0.4); A.tie(b, '#6b2fa3'); A.glasses(b); } },
  { id: 'intern', name: 'Intern', cat: 'Office', look: { shirt: '#cfe0f2', pants: '#8a7a5a', legs: 'long', shoes: '#4a3020' }, fn: (b) => { A.collar(b, '#cfe0f2'); A.tie(b, '#2552b5'); A.glasses(b); A.lanyard(b, '#c62a2a'); } },
  // ---------- Services
  { id: 'courier', name: 'Delivery Courier', cat: 'Services', look: { shirt: '#c62a2a', pants: '#26395c', legs: 'long', shoes: '#ececec' }, fn: (b) => { A.cap(b, '#c62a2a'); A.backpack(b, '#e3b72b'); } },
  { id: 'janitor', name: 'Janitor', cat: 'Services', look: { shirt: '#6f7f8f', pants: '#6f7f8f', legs: 'long', shoes: '#2a2a2a', gloves: '#e3b72b' }, fn: (b) => { A.belt(b, '#2a2a2a'); b.patch('JANITOR', { bg: '#6f7f8f', fg: '#ffffff' }, 0.44, true); } },
  { id: 'mechanic', name: 'Mechanic', cat: 'Services', look: { shirt: '#d9d4c8', pants: '#3c6ab3', legs: 'long', shoes: '#4a3020' }, fn: (b) => { A.overallBib(b, '#3c6ab3'); A.cap(b, '#3c6ab3'); } },
  { id: 'construction', name: 'Construction Worker', cat: 'Services', look: { shirt: '#e8e3d6', pants: '#2f507f', legs: 'long', shoes: '#6b4423', gloves: '#8a6a3a' }, fn: (b) => { A.hiVis(b); A.hardHat(b, '#f6c719'); A.boots(b, '#6b4423'); } },
  { id: 'wh_picker', name: 'Warehouse Picker', cat: 'Services', look: { shirt: '#3a4a5e', pants: '#2c3036', legs: 'long', shoes: '#5a4630', gloves: '#2b2e33' }, vary: (L, p) => { person(L, p); L.shirt = p(['#3a4a5e', '#5b6067', '#7a3a34', '#31503f']); }, fn: (b) => { A.hiVis(b, '#e2e13a'); A.lanyard(b); A.boots(b, '#5a4630'); } },
  { id: 'wh_driver', name: 'Forklift Driver', cat: 'Services', look: { shirt: '#c9cdd2', pants: '#33415a', legs: 'long', shoes: '#4a3826', gloves: '#8a6a3a' }, vary: (L, p) => { person(L, p); }, fn: (b) => { A.hiVis(b, '#ff7a1a'); A.hardHat(b, '#e9edf0'); A.radio(b); A.boots(b, '#4a3826'); } },
  { id: 'wh_smasher', name: 'Recycling Crew', cat: 'Services', look: { shirt: '#4b4f56', sleeves: 'long', pants: '#3a3d43', legs: 'long', shoes: '#33281e', gloves: '#c46a24' }, vary: (L, p) => { person(L, p); L.shirt = p(['#4b4f56', '#56493a', '#3d4a3e']); }, fn: (b) => { A.hardHat(b, '#e8a21c'); A.goggles(b, '#1a1a1a', '#c9b45a'); A.hiVis(b, '#ff7a1a'); A.kneepads(b); A.boots(b, '#33281e'); } },
  { id: 'wh_lead', name: 'Shift Supervisor', cat: 'Services', look: { shirt: '#eef0f2', pants: '#2a2f3a', legs: 'long', shoes: '#1c1c1e' }, vary: (L, p) => { person(L, p); }, fn: (b) => { A.hiVis(b, '#e2e13a'); A.hardHat(b, '#f4f4f2'); A.tie(b, '#7d2430'); A.radio(b); A.lanyard(b); } },
  { id: 'chef', name: 'Chef', cat: 'Services', look: { shirt: '#f4f4f2', sleeves: 'long', pants: '#1a1a1a', legs: 'long', shoes: '#1a1a1a' }, fn: (b) => { A.chefHat(b); A.apron(b, '#e9e9e6'); A.chefFront(b); } },
  { id: 'mailman', name: 'Mail Carrier', cat: 'Services', look: { shirt: '#6f97c8', pants: '#26395c', shoes: '#1a1a1a' }, fn: (b) => { A.satchel(b, '#4a3a2a'); A.cap(b, '#26395c'); } },
  // ---------- Emergency
  { id: 'police', name: 'Police Officer', cat: 'Emergency', look: { shirt: '#3d62bd', pants: '#1f2a4f', legs: 'long', shoes: '#111111' }, fn: (b) => { A.policeCap(b, '#1e2c58'); A.belt(b); A.starBadge(b); A.radio(b); A.holster(b); b.patch('POLICE', { bg: '#1e2c58', fg: '#f2f2f2' }); } },
  { id: 'paramedic', name: 'Paramedic', cat: 'Emergency', look: { shirt: '#e9edf0', pants: '#363e4d', legs: 'long', shoes: '#111111', gloves: '#5aa0e0' }, fn: (b) => { A.radio(b); A.medCross(b, 0.11, 0.43); b.patch('PARAMEDIC', { bg: '#e9edf0', fg: '#c81f26' }); } },
  { id: 'firefighter', name: 'Firefighter', cat: 'Emergency', look: { shirt: '#d6ae3a', shirtTex: 'turnout|#d6ae3a', sleeves: 'long', pants: '#d6ae3a', pantsTex: 'turnout|#d6ae3a', legs: 'long', shoes: '#141414', gloves: '#3b2a18' }, fn: (b) => { A.fireHelmet(b, '#c3221b'); A.oxygenPack(b); A.boots(b, '#141414', 0.2); } },
  { id: 'doctor', name: 'Doctor', cat: 'Emergency', look: { shirt: '#f4f4f2', sleeves: 'long', pants: '#3a3f48', legs: 'long', shoes: '#1a1210' }, fn: (b) => { A.labCoat(b); A.stethoscope(b); A.glasses(b); } },
  { id: 'nurse', name: 'Nurse Scrubs', cat: 'Emergency', look: { shirt: '#5fae6a', pants: '#5fae6a', legs: 'long', shoes: '#f0f0f0' }, vary: (L, p) => { L.shirt = L.pants = p(['#5fae6a', '#36c2bf', '#7a8fd8']); }, fn: (b) => { A.nurseCap(b); A.lanyard(b, '#d94f8a'); } },
  { id: 'swat', name: 'SWAT', cat: 'Emergency', look: { shirt: '#40444d', sleeves: 'long', pants: '#30343b', legs: 'long', shoes: '#111111', gloves: '#141414' }, fn: (b) => { A.tacHelmet(b, '#2f333a'); A.goggles(b); A.tacVest(b, '#2a2e35', 'SWAT'); A.kneepads(b); A.holster(b); A.boots(b, '#111111'); } },
  { id: 'riot', name: 'Riot Police', cat: 'Emergency', look: { shirt: '#2b3140', sleeves: 'long', pants: '#232733', legs: 'long', shoes: '#111111', gloves: '#141414' }, fn: (b) => { A.milHelmet(b, '#4b5059'); A.visor(b); A.tacVest(b, '#1e222a', 'POLICE'); A.kneepads(b); } },
  // ---------- Guards
  { id: 'security', name: 'Security Guard', cat: 'Guards', look: { shirt: '#1d1f24', pants: '#1d1f24', legs: 'long', shoes: '#0d0d0d' }, fn: (b) => { A.cap(b, '#1d1f24'); A.shieldBadge(b); A.radio(b); A.belt(b); b.patch('SECURITY', { bg: '#1d1f24', fg: '#e5bf4f' }); } },
  { id: 'bouncer', name: 'Bouncer', cat: 'Guards', look: { shirt: '#0f0f11', pants: '#1a1a1d', legs: 'long', shoes: '#0d0d0d' }, fn: (b) => { A.sunglasses(b); A.earpiece(b); b.patch('STAFF', { bg: '#0f0f11', fg: '#f2f2f2' }); } },
  { id: 'prisonguard', name: 'Prison Guard', cat: 'Guards', look: { shirt: '#7d8a9a', pants: '#2a2e36', legs: 'long', shoes: '#111111' }, fn: (b) => { A.policeCap(b, '#2a2e36'); A.shieldBadge(b, '#e5bf4f'); A.belt(b); A.radio(b); b.patch('CORRECTIONS', { bg: '#7d8a9a', fg: '#111111', font: 'bold 16px Arial, sans-serif' }); } },
  { id: 'soldier', name: 'Soldier', cat: 'Military', look: { shirt: '#5a6640', shirtTex: 'camo|#6a7448|#4a5434|#3a3a26|#8a8456', sleeves: 'long', pants: '#5a6640', pantsTex: 'camo|#6a7448|#4a5434|#3a3a26|#8a8456', legs: 'long', shoes: '#2a2218', gloves: '#3a3a2a' }, fn: (b) => { A.milHelmet(b, '#55603f'); A.tacVest(b, '#4a5434'); A.boots(b, '#2a2218', 0.2); } },
  // ---------- Robbers
  { id: 'burglar', name: 'Burglar', cat: 'Robbers', look: { shirt: '#111111', shirtTex: 'hstripe|#111111|#f2f2f2', sleeves: 'long', pants: '#16161a', legs: 'long', shoes: '#111111', gloves: '#111111' }, fn: (b) => { A.beanie(b, '#151518'); A.eyeMask(b, '#0c0c0e'); A.lootSack(b); } },
  { id: 'bankrobber', name: 'Bank Robber', cat: 'Robbers', look: { shirt: '#1a1a1d', sleeves: 'long', pants: '#1a1a1d', legs: 'long', shoes: '#111111', gloves: '#111111', headColor: '#111113', face: 'balaclava' }, fn: (b) => { A.duffel(b); A.balaclava(b, '#151517'); } },
  { id: 'thief', name: 'Masked Thief', cat: 'Robbers', look: { shirt: '#2a2d33', sleeves: 'long', pants: '#22252b', legs: 'long', shoes: '#ececec' }, fn: (b, L) => { A.hood(b, L.shirt); A.bandanaFace(b, '#1a1a1a'); A.kangarooPocket(b, L.shirt); } },
  { id: 'getaway', name: 'Getaway Driver', cat: 'Robbers', look: { shirt: '#4a2a1a', sleeves: 'long', pants: '#22252b', legs: 'long', shoes: '#1a1a1a', gloves: '#3a2416' }, fn: (b) => { A.sunglasses(b); A.cap(b, '#1a1a1a'); A.zipper(b); } },
  // ---------- Criminals
  { id: 'prisoner', name: 'Prisoner', cat: 'Criminals', look: { shirt: '#f7812b', pants: '#f7812b', legs: 'long', shoes: '#e8e8e8' }, fn: (b) => b.patch('INMATE', { bg: '#f7812b', fg: '#111111' }) },
  { id: 'inmate', name: 'Striped Inmate', cat: 'Criminals', look: { shirt: '#2a2d33', shirtTex: 'hstripe|#2a2d33|#c9ccd1', sleeves: 'long', pants: '#2a2d33', pantsTex: 'hstripe|#2a2d33|#c9ccd1', legs: 'long', shoes: '#1e1e1e' }, fn: (b) => A.beanie(b, '#2a2d33') },
  { id: 'thug', name: 'Street Thug', cat: 'Criminals', look: { sleeves: 'none', shirt: '#f4f4f4', pants: '#26395c', legs: 'long', shoes: '#f4f4f4' }, fn: (b) => { A.bandanaHead(b, '#c62a2a'); A.goldChain(b); } },
  { id: 'gangster', name: 'Gang Member', cat: 'Criminals', look: { shirt: '#2a2a2e', sleeves: 'long', pants: '#1a1a1d', legs: 'long', shoes: '#ececec' }, vary: (L, p) => { L.band = p(['#2552b5', '#c62a2a', '#6b2fa3']); }, fn: (b, L) => { A.hood(b, L.shirt); A.bandanaFace(b, L.band); } },
  // ---------- Mafia
  { id: 'don', name: 'Mafia Don', cat: 'Mafia', look: { shirt: '#1d1d22', shirtTex: 'pinstripe|#1d1d22|#55555f', sleeves: 'long', pants: '#1d1d22', pantsTex: 'pinstripe|#1d1d22|#55555f', legs: 'long', shoes: '#0d0d0d' }, fn: (b, L) => { A.suit(b, L, '#1d1d22', '#f2f2f2', '#8a1d24'); A.fedora(b, '#2a2a30'); A.rose(b, 0.105, 0.51); } },
  { id: 'hitman', name: 'Hitman', cat: 'Mafia', look: { shirt: '#0f0f12', sleeves: 'long', pants: '#0f0f12', legs: 'long', shoes: '#0a0a0a', gloves: '#0a0a0a' }, fn: (b, L) => { A.suit(b, L, '#0f0f12', '#f2f2f2', '#0a0a0a'); A.sunglasses(b); } },
  { id: 'mobster', name: 'Mobster', cat: 'Mafia', look: { shirt: '#6e1f2a', sleeves: 'long', pants: '#2a2a2e', legs: 'long', shoes: '#151515' }, fn: (b, L) => { A.suit(b, L, '#6e1f2a', '#1a1a1a', '#e3b72b'); A.fedora(b, '#2a2a2e'); } },
  { id: 'consigliere', name: 'Consigliere', cat: 'Mafia', look: { shirt: '#5a5d63', sleeves: 'long', pants: '#4a4d53', legs: 'long', shoes: '#151515' }, fn: (b, L) => { A.suit(b, L, '#5a5d63', '#f2f2f2', '#2a2a2e'); A.glasses(b, '#8a7a4a'); A.fedora(b, '#3a3d42', '#1a1a1a'); } },
  // ---------- Gas masks
  { id: 'gp5', name: 'GP-5 Civilian', cat: 'Gas Masks', look: { shirt: '#4a4f45', sleeves: 'long', pants: '#33363a', legs: 'long', shoes: '#1a1a1a', face: 'none' }, fn: (b) => { A.gp5(b); A.gasBag(b); } },
  { id: 'pbf', name: 'PBF Hamster', cat: 'Gas Masks', look: { shirt: '#6b6a4c', sleeves: 'long', pants: '#5f6046', legs: 'long', shoes: '#1c1a17', gloves: '#20211f', face: 'none', noHead: true, cut: 'work' }, fn: (b) => { A.pbf(b); A.gasBag(b, '#6f6b48'); A.belt(b, '#3a2c1c', '#a08a4a'); A.boots(b, '#1c1a17', 0.2); } },
  { id: 'ozk', name: 'OZK Suit', cat: 'Gas Masks', look: { shirt: '#5f6b4a', sleeves: 'long', pants: '#5f6b4a', legs: 'long', shoes: '#3f4733', gloves: '#2d3127', face: 'none' }, fn: (b) => { A.gp5(b, '#55594f'); A.ozkHood(b, '#5f6b4a'); A.labCoat(b, '#5f6b4a'); A.boots(b, '#3f4733', 0.3); A.gasBag(b, '#55583e'); } },
  { id: 'hazmat', name: 'Hazmat Suit', cat: 'Gas Masks', look: { shirt: '#e8c21c', sleeves: 'long', pants: '#e8c21c', legs: 'long', shoes: '#1a1a1a', gloves: '#1a1a1a' }, fn: (b) => { A.hazmatHood(b, '#e8c21c'); A.boots(b, '#1a1a1a', 0.18); A.zipper(b, '#b89a10'); } },
  { id: 'cbrn', name: 'CBRN Trooper', cat: 'Gas Masks', look: { shirt: '#5a6640', shirtTex: 'camo|#6a7448|#4a5434|#3a3a26|#8a8456', sleeves: 'long', pants: '#5a6640', pantsTex: 'camo|#6a7448|#4a5434|#3a3a26|#8a8456', legs: 'long', shoes: '#1a1a1a', gloves: '#141414', face: 'none' }, fn: (b) => { A.milMask(b); A.milHelmet(b, '#4a5434'); A.tacVest(b, '#3f4a2e'); A.boots(b, '#1a1a1a', 0.2); } },
  { id: 'gp5survivor', name: 'GP-5 Survivor', cat: 'Gas Masks', look: { shirt: '#3d4a5a', sleeves: 'long', pants: '#2b2f36', legs: 'long', shoes: '#2a2218', gloves: '#2a2a2a', face: 'none' }, fn: (b) => { A.gp5(b, '#2a2c2a'); A.hood(b, '#3d4a5a'); A.backpack(b, '#5a5a3a'); A.boots(b, '#2a2218'); } },
  // ---------- Zombies
  { id: 'zombie', name: 'Zombie', cat: 'Zombies', look: { skin: ZOMBIE_SKIN, neck: darker(ZOMBIE_SKIN, 0.88), face: 'zombie', shirt: '#5a6a7a', pants: '#3a4a6a', legs: 'long', behavior: 'zombie' }, vary: (L, p) => { const s = p(['#5a6a7a', '#7a4a3a', '#6a6a4a', '#4a4a5a']); L.shirt = s; L.shirtTex = `torn|${s}|${ZOMBIE_SKIN}`; L.pantsTex = `torn|${L.pants}|${ZOMBIE_SKIN}`; } },
  { id: 'zombieworker', name: 'Zombie Office Worker', cat: 'Zombies', look: { skin: ZOMBIE_SKIN, neck: darker(ZOMBIE_SKIN, 0.88), face: 'zombie', shirt: '#d8dccf', shirtTex: `torn|#d8dccf|${ZOMBIE_SKIN}`, sleeves: 'long', pants: '#3a3f48', pantsTex: `torn|#3a3f48|${ZOMBIE_SKIN}`, legs: 'long', shoes: '#1a1210', behavior: 'zombie' }, fn: (b) => { A.tie(b, '#5a1a1a'); A.bloodStains(b); } },
  { id: 'zombiecop', name: 'Zombie Officer', cat: 'Zombies', look: { skin: ZOMBIE_SKIN, neck: darker(ZOMBIE_SKIN, 0.88), face: 'zombie', shirt: '#3d62bd', shirtTex: `torn|#3d62bd|${ZOMBIE_SKIN}`, pants: '#1f2a4f', pantsTex: `torn|#1f2a4f|${ZOMBIE_SKIN}`, legs: 'long', shoes: '#111111', behavior: 'zombie' }, fn: (b) => { A.policeCap(b, '#1e2c58'); A.starBadge(b); A.bloodStains(b); } },
  { id: 'zombiekodii', name: 'Zombie Kodii', cat: 'Zombies', look: { skin: ZOMBIE_SKIN, neck: darker(ZOMBIE_SKIN, 0.88), face: 'zombie', shirtTex: `torn|#111113|${ZOMBIE_SKIN}`, pantsTex: `torn|#1f9e1f|${ZOMBIE_SKIN}`, behavior: 'zombie' }, fn: (b) => A.bloodStains(b) },
  // ---------- Entities
  { id: 'shadow', name: 'Shadow Figure', cat: 'Entities', look: { skin: '#0b0b0d', neck: '#0b0b0d', shirt: '#0b0b0d', pants: '#0b0b0d', legs: 'long', face: 'shadow', behavior: 'entity', silent: true } },
  { id: 'grinner', name: 'Grinning Shade', cat: 'Entities', look: { skin: '#111114', neck: '#111114', shirt: '#111114', pants: '#111114', legs: 'long', sleeves: 'long', face: 'grin', behavior: 'entity', silent: true } },
  { id: 'faceless', name: 'Faceless Patient', cat: 'Entities', look: { skin: '#d9d4c8', neck: '#cbc5b8', shirt: '#b9c7cf', pants: '#b9c7cf', face: 'none', behavior: 'entity', silent: true } },
  { id: 'watcher', name: 'Pale Watcher', cat: 'Entities', look: { skin: '#e6e4de', neck: '#d6d3cc', sleeves: 'none', shirt: '#f4f4f4', pants: '#cfcfcf', face: 'hollow', behavior: 'entity', silent: true } },
  { id: 'glitch', name: 'Missing Texture', cat: 'Entities', look: { allTex: 'checker|#ff00dc|#0a0a0a', shirt: '#ff00dc', pants: '#0a0a0a', skin: '#ff00dc', face: 'none', behavior: 'entity', silent: true } },
  // ---------- Memes
  { id: 'banana', name: 'Banana Suit', cat: 'Memes', look: { skin: KODII_SKIN, shirt: '#f2d43a', sleeves: 'long', pants: '#f2d43a', legs: 'long', shoes: '#f2d43a' }, fn: (b) => { A.bananaSuit(b); } },
  { id: 'boxhead', name: 'Box Head', cat: 'Memes', look: { face: 'none' }, fn: (b) => A.boxHead(b) },
  { id: 'conehead', name: 'Cone Head', cat: 'Memes', look: { shirt: '#ff6a1a' }, fn: (b) => A.coneHat(b) },
  { id: 'coolshades', name: 'Cool Shades', cat: 'Memes', look: {}, fn: (b) => { A.pixelShades(b); A.goldChain(b); } },
  { id: 'clown', name: 'Clown', cat: 'Memes', look: { face: 'clown', shirt: '#2f7bff', shirtTex: 'polka|#2f7bff|#ffd60a', sleeves: 'long', pants: '#ff3b30', pantsTex: 'polka|#ff3b30|#ffffff', legs: 'long', shoes: '#e0131b', gloves: '#f4f4f4' }, fn: (b) => { A.clownWig(b); A.clownShoes(b, '#e0131b'); } },
  { id: 'tpose', name: 'T-Pose', cat: 'Memes', look: { behavior: 'tpose' } },
  { id: 'party', name: 'Party Guy', cat: 'Memes', look: { shirtTex: 'polka|#6b2fa3|#ffd60a', shirt: '#6b2fa3' }, fn: (b) => A.partyHat(b, '#e81f8a') },
  // ---------- Other
  { id: 'scientist', name: 'Scientist', cat: 'Other', look: { shirt: '#f4f4f2', sleeves: 'long', pants: '#3a3f48', legs: 'long', shoes: '#1a1210', gloves: '#5aa0e0' }, fn: (b) => { A.labCoat(b); A.goggles(b, '#3a3a3a', '#a9d6e6'); } },
  { id: 'pilot', name: 'Pilot', cat: 'Other', look: { shirt: '#f2f2f2', pants: '#1a2236', legs: 'long', shoes: '#0d0d0d' }, fn: (b) => { A.policeCap(b, '#1a2236'); A.tie(b, '#1a2236'); A.epaulettes(b, '#e5bf4f'); A.sunglasses(b); } },
  { id: 'referee', name: 'Referee', cat: 'Other', look: { shirt: '#f2f2f2', shirtTex: 'vstripe|#f2f2f2|#111111', pants: '#111111', legs: 'long', shoes: '#111111' }, fn: (b) => A.whistle(b) },
  { id: 'farmer', name: 'Farmer', cat: 'Other', look: { shirt: '#c62a2a', shirtTex: 'plaid|#c62a2a|#f2e8d0', pants: '#3b5f94', legs: 'long', shoes: '#4a3020' }, fn: (b) => { A.strawHat(b); A.overallBib(b, '#3b5f94'); } },
  { id: 'astronaut', name: 'Astronaut', cat: 'Other', look: { shirt: '#eeeeee', sleeves: 'long', pants: '#eeeeee', legs: 'long', shoes: '#cfcfcf', gloves: '#cfcfcf' }, fn: (b) => { A.astroHelmet(b); A.oxygenPack(b); A.boots(b, '#d4d6d9', 0.18); } },
  // ---------- Miscellaneous
  { id: 'beekeeper', name: 'Beekeeper', cat: 'Misc', look: { shirt: '#efe9d6', sleeves: 'long', pants: '#efe9d6', legs: 'long', shoes: '#efe9d6', gloves: '#d9c68a' }, fn: (b) => { A.beekeeperHat(b); A.zipper(b, '#c9c2a8'); } },
  { id: 'mime', name: 'Mime', cat: 'Misc', look: { face: 'mime', shirt: '#111111', shirtTex: 'hstripe|#111111|#f2f2f2', sleeves: 'long', pants: '#111111', legs: 'long', shoes: '#111111', gloves: '#f4f4f4' }, fn: (b) => A.beret(b, '#111111') },
  { id: 'gamer', name: 'Gamer', cat: 'Misc', look: { shirt: '#2a2d33', pants: '#3a3d45', legs: 'long', shoes: '#ececec' }, fn: (b) => { A.headset(b, '#1aa34a'); A.hood(b, '#2a2d33'); } },
  { id: 'fisherman', name: 'Fisherman', cat: 'Misc', look: { shirt: '#e3b72b', sleeves: 'long', pants: '#e3b72b', legs: 'long', shoes: '#2a5a3a' }, fn: (b) => { A.bucketHat(b, '#e3b72b'); A.boots(b, '#2a5a3a', 0.3); } },
  { id: 'cowboy', name: 'Cowboy', cat: 'Misc', look: { shirt: '#8a5a2a', shirtTex: 'plaid|#8a5a2a|#e8d8b0', sleeves: 'long', pants: '#3b5f94', legs: 'long', shoes: '#5a3a1a' }, fn: (b) => { A.cowboyHat(b, '#8a6a3a'); A.belt(b, '#4a3020', '#d6d6d6'); A.boots(b, '#5a3a1a', 0.2); } },
  // ================================================================ second cast
  // ---------- Citizen
  { id: 'student', name: 'Student', cat: 'Citizen', look: { sleeves: 'long', legs: 'long', pants: '#2f507f', shoes: '#ececec', cut: 'ribbed', female: true, face: 'lash' }, vary: (L, p) => { person(L, p); L.shirt = p(['#7a2f4a', '#2f6a5a', '#c9a23a', '#4a4f8a']); }, fn: (b, L) => { A.hair(b, 'ponytail'); A.backpack(b, darker(L.shirt, 0.6)); A.glasses(b); } },
  { id: 'skater', name: 'Skater', cat: 'Citizen', look: { pants: '#8a7a5a', shoes: '#c62a2a' }, vary: (L, p) => { person(L, p); L.shirt = p(POP); }, fn: (b, L) => { A.hair(b, 'curly'); A.on(b, 'head', 'bike_helmet', '#1f2226', '#e3b72b'); A.kneepads(b, '#26282c'); A.pair(b, 'foreArm', 'vambrace', '#26282c', '#3a3d42'); } },
  { id: 'tourist', name: 'Tourist', cat: 'Citizen', look: { pants: '#c9b98a', shoes: '#8a6a4a', face: 'old' }, vary: (L, p) => { older(L, p); const a = p(['#d94f3a', '#2a8ac0', '#3aa06a']); L.shirt = a; L.shirtTex = `floral|${a}|#ffffff|#ffd24a|#2a5a2a`; }, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'torso', 'camera', '#1c1d20'); A.bucketHat(b, '#e6dcc0'); A.moustache(b); } },
  { id: 'hiker', name: 'Hiker', cat: 'Citizen', look: { sleeves: 'long', legs: 'long', pants: '#6a5f45', shoes: '#5a3a22', cut: 'work buttoned' }, vary: (L, p) => { person(L, p); const a = p(['#a8402a', '#2f6a7a', '#5a7a3a']); L.shirt = a; L.shirtTex = `plaid|${a}|#e8e2d0`; }, fn: (b) => { A.hair(b, 'short'); A.beard(b); A.backpack(b, '#3f6a4a'); A.on(b, 'head', 'headlamp', '#e36a1a'); A.boots(b, '#5a3a22'); } },
  { id: 'grandma', name: 'Grandma', cat: 'Citizen', look: { gown: true, sleeves: 'long', shoes: '#5a3a3a', cut: 'buttoned tucked', female: true, face: 'old' }, vary: (L, p) => { older(L, p); L.shirt = p(['#b06a8a', '#7a6aa8', '#5a8a8a']); L.pants = p(['#4a3f55', '#3f4a5a', '#5a3f3f']); }, fn: (b, L) => { A.hair(b, 'bun', L.hairC, '#b06a8a'); A.glasses(b, '#8a7a4a'); A.skirt(b, L.pants, 'long', darker(L.pants, 0.8), `floral|${L.pants}|#d9c9d9|#c98aa8|#e3c86a`); A.on(b, 'torso', 'scarf', '#d9c9b0', '#b06a8a'); } },
  { id: 'grandpa', name: 'Grandpa', cat: 'Citizen', look: { shirt: '#d9d0b8', sleeves: 'long', legs: 'long', pants: '#5a5040', shoes: '#3a2618', cut: 'tucked buttoned', face: 'old' }, vary: older, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'head', 'flat_cap', '#6a6250', '#4f4a3c'); A.moustache(b); A.on(b, 'torso', 'suspenders', '#7a2a2a'); A.glasses(b, '#5a4a30'); } },
  { id: 'punk', name: 'Punk Rocker', cat: 'Citizen', look: { sleeves: 'none', shirt: '#17171a', legs: 'long', pants: '#a82a2a', pantsTex: 'plaid|#a82a2a|#f2e8d0', shoes: '#141414', cut: 'work' }, vary: (L, p) => { person(L, p); L.hairC = p(['#3ad04a', '#e81f8a', '#2fa8f0', '#f2c81c']); }, fn: (b) => { A.hair(b, 'mohawk'); A.vest(b, '#22252b'); A.on(b, 'torso', 'spikes'); A.on(b, 'head', 'earrings'); A.belt(b, '#111111', '#c9ccd1'); A.boots(b, '#141414', 0.2); } },
  { id: 'sundress', name: 'Sundress', cat: 'Citizen', look: { gown: true, sleeves: 'none', shoes: '#d9b45c', female: true, face: 'lash' }, vary: (L, p) => { person(L, p); const a = p(['#f2c81c', '#e86a5a', '#4aa8d8', '#7ac06a']); L.shirt = L.pants = a; L.shirtTex = `floral|${a}|#ffffff|#ffd9e0|#8a4a2a`; }, fn: (b, L) => { A.hair(b, 'long'); A.skirt(b, L.shirt, '', darker(L.shirt, 0.85), L.shirtTex); A.on(b, 'head', 'flower_crown'); A.on(b, 'head', 'earrings'); } },
  { id: 'winter', name: 'Winter Coat', cat: 'Citizen', look: { sleeves: 'long', legs: 'long', pants: '#2b3346', shoes: '#4a3020', gloves: '#3a3f48', cut: 'work' }, vary: (L, p) => { person(L, p); L.shirt = p(['#2f4f7a', '#7a2f2f', '#3d5e3a', '#5a4a6a']); }, fn: (b, L) => { A.coat(b, L.shirt, false); A.zipper(b); A.on(b, 'head', 'ushanka', '#4a3a2a', '#8a6f52'); A.on(b, 'torso', 'scarf', '#d8c9a0', '#a8402a'); A.boots(b, '#4a3020'); } },
  { id: 'biker', name: 'Motorcyclist', cat: 'Citizen', look: { shirt: '#1a1b1e', sleeves: 'long', legs: 'long', pants: '#22252b', shoes: '#111111', gloves: '#111111', cut: 'ribbed work', face: 'none', noHead: true }, vary: (L, p) => { L.helm = p(['#c62a2a', '#e8e8e8', '#1f6fd0', '#e3b72b']); }, fn: (b, L) => { A.on(b, 'head', 'moto_helmet', L.helm, '#15171a'); A.zipper(b); A.kneepads(b); A.boots(b, '#111111', 0.2); A.tracksuitStripes(b, L.helm); } },
  // ---------- Office
  { id: 'receptionist', name: 'Receptionist', cat: 'Office', look: { gown: true, shirt: '#f2efe6', sleeves: 'long', pants: '#2b2f3a', shoes: '#141414', cut: 'tucked buttoned', female: true, face: 'lash' }, vary: person, fn: (b) => { A.hair(b, 'bob'); A.skirt(b, '#2b2f3a', 'mini'); A.on(b, 'torso', 'neckerchief', '#c62a4a'); A.headset(b, '#26282c'); } },
  { id: 'programmer', name: 'Programmer', cat: 'Office', look: { sleeves: 'long', legs: 'long', pants: '#2f507f', shoes: '#ececec', cut: 'ribbed' }, vary: (L, p) => { person(L, p); L.shirt = p(['#2a2d33', '#3a4f3a', '#4a3f5a']); }, fn: (b, L) => { A.hair(b, 'short'); A.beard(b); A.glasses(b); A.kangarooPocket(b, L.shirt); A.lanyard(b, '#1aa34a'); } },
  { id: 'executive', name: 'Executive', cat: 'Office', look: { shirt: '#4a4f5a', sleeves: 'long', pants: '#4a4f5a', shoes: '#111111', cut: 'tucked', legs: 'long', female: true, face: 'lash' }, vary: person, fn: (b, L) => { A.hair(b, 'bun'); A.suit(b, L, '#4a4f5a', '#f2f2f2', null); A.on(b, 'head', 'earrings'); A.satchel(b, '#3a2618'); } },
  // ---------- Services
  { id: 'waiter', name: 'Waiter', cat: 'Services', look: { shirt: '#f4f4f2', sleeves: 'long', pants: '#15161a', legs: 'long', shoes: '#0d0d0d', cut: 'tucked buttoned' }, vary: person, fn: (b) => { A.hair(b, 'short'); A.vest(b, '#15161a'); A.on(b, 'torso', 'bow_tie', '#15161a'); A.on(b, 'torso', 'apron_waist', '#f0f0ec'); } },
  { id: 'barista', name: 'Barista', cat: 'Services', look: { shirt: '#26282c', legs: 'long', pants: '#3a3f48', shoes: '#ececec', female: true, face: 'lash' }, vary: person, fn: (b) => { A.hair(b, 'bun'); A.apron(b, '#7a5a3a'); A.cap(b, '#26282c'); } },
  { id: 'plumber', name: 'Plumber', cat: 'Services', look: { shirt: '#7d8a9a', pants: '#3a4a5a', legs: 'long', shoes: '#4a3020', gloves: '#b0a080', cut: 'work buttoned tucked' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.cap(b, '#3a4a5a'); A.goatee(b); A.on(b, 'torso', 'tool_belt', '#7a5230', '#5a3a20'); b.patch('PLUMBING', { bg: '#7d8a9a', fg: '#f2f2f2' }); } },
  { id: 'welder', name: 'Welder', cat: 'Services', look: { shirt: '#5a4a3a', sleeves: 'long', pants: '#3f4650', legs: 'long', shoes: '#2a2018', gloves: '#b5702a', cut: 'work buttoned' }, fn: (b) => { A.on(b, 'head', 'weld_mask', '#23262b', '#3a3e45'); A.apron(b, '#8a5a30'); A.boots(b, '#2a2018'); } },
  { id: 'miner', name: 'Miner', cat: 'Services', look: { shirt: '#c98a3a', sleeves: 'long', pants: '#4a4538', legs: 'long', shoes: '#2a2018', gloves: '#5a4a30', cut: 'work buttoned' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.hardHat(b, '#e8e8e4'); A.on(b, 'head', 'helmet_lamp'); A.beard(b); A.on(b, 'torso', 'suspenders', '#2a2018'); A.on(b, 'torso', 'tool_belt', '#4a3420', '#33241a'); A.boots(b, '#2a2018', 0.2); } },
  { id: 'gardener', name: 'Gardener', cat: 'Services', look: { shirt: '#cfe0c0', sleeves: 'short', pants: '#5a6a4a', legs: 'long', shoes: '#3f6a3a', gloves: '#e39a3a', cut: 'work buttoned', female: true, face: 'lash' }, vary: person, fn: (b) => { A.hair(b, 'long'); A.strawHat(b); A.apron(b, '#4a7a4a'); A.boots(b, '#3f6a3a', 0.3); } },
  { id: 'butcher', name: 'Butcher', cat: 'Services', look: { shirt: '#f0eee8', shirtTex: 'vstripe|#f0eee8|#b9c4d4', sleeves: 'short', pants: '#2a2e36', legs: 'long', shoes: '#f0f0f0', cut: 'work buttoned' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.apron(b, '#f4f2ec'); A.on(b, 'head', 'surgeon_cap', '#f4f2ec', '#c62a2a'); A.moustache(b); A.bloodStains(b); } },
  // ---------- Emergency
  { id: 'detective', name: 'Detective', cat: 'Emergency', look: { shirt: '#eef2f6', sleeves: 'long', pants: '#4a3f33', legs: 'long', shoes: '#2a1a10', cut: 'tucked' }, vary: person, fn: (b) => { A.collar(b, '#eef2f6'); A.tie(b, '#5a2a2a'); A.on(b, 'torso', 'suspenders', '#3a2618'); A.shieldBadge(b, '#e5bf4f', 0.055, 0.17); A.hair(b, 'short'); A.moustache(b); A.holster(b); A.belt(b, '#3a2618'); } },
  { id: 'sheriff', name: 'Sheriff', cat: 'Emergency', look: { shirt: '#c9b07a', sleeves: 'long', pants: '#4a3a28', legs: 'long', shoes: '#4a2f1a', cut: 'tucked buttoned work', duty: true }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.cowboyHat(b, '#8a6f48'); A.starBadge(b); A.belt(b, '#3a2616'); A.holster(b); A.radio(b); A.moustache(b); b.patch('SHERIFF', { bg: '#c9b07a', fg: '#3a2616' }); } },
  { id: 'crashinvestigator', name: 'Crash Investigator', cat: 'Emergency', look: { shirt: '#17264a', sleeves: 'long', pants: '#b7a47c', legs: 'long', shoes: '#3a2a1a', gloves: '#5aa0e0' }, vary: person, fn: (b) => { A.cap(b, '#17264a'); A.radio(b); A.belt(b, '#2a2018'); b.patch('NTSB', { bg: '#17264a', fg: '#f2c22c' }); } },
  { id: 'crashengineer', name: 'Wreckage Engineer', cat: 'Emergency', look: { shirt: '#e8a81c', sleeves: 'long', pants: '#17264a', legs: 'long', shoes: '#2a2018', gloves: '#5aa0e0' }, vary: person, fn: (b) => { A.hardHat(b, '#f2f2f2'); A.glasses(b, '#1a1a1a'); A.belt(b, '#2a2018'); b.patch('NTSB', { bg: '#17264a', fg: '#f2c22c' }); } },
  { id: 'searchrescue', name: 'Search and Rescue', cat: 'Emergency', look: { shirt: '#e8641c', sleeves: 'long', pants: '#22262e', legs: 'long', shoes: '#141414', gloves: '#1a1a1a' }, vary: person, fn: (b) => { A.cap(b, '#e8641c'); A.radio(b); A.belt(b, '#141414'); b.patch('RESCUE', { bg: '#e8641c', fg: '#f6f6f6' }); } },
  { id: 'surgeon', name: 'Surgeon', cat: 'Emergency', look: { shirt: '#2f8a8a', pants: '#2f8a8a', legs: 'long', shoes: '#f0f0f0', gloves: '#cfe4ee', cut: 'thin', female: true, face: 'lash' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'head', 'surgeon_cap', '#2f8a8a', '#256e6e'); A.on(b, 'head', 'surgical_mask', '#a8d4e0'); A.on(b, 'head', 'headlamp', '#22252a'); } },
  { id: 'lifeguard', name: 'Lifeguard', cat: 'Emergency', look: { sleeves: 'none', shirt: '#e3c81c', pants: '#d8202a' }, vary: person, fn: (b) => { A.hair(b, 'short', '#c79a4e'); A.sunglasses(b); A.whistle(b); b.patch('LIFEGUARD', { bg: null, fg: '#d8202a', font: 'bold 19px Arial, sans-serif' }); } },
  { id: 'coastguard', name: 'Coast Guard', cat: 'Emergency', look: { shirt: '#23365a', sleeves: 'long', pants: '#23365a', legs: 'long', shoes: '#111111', gloves: '#2a2d33', cut: 'work buttoned' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'torso', 'life_jacket', '#f0641e'); A.cap(b, '#23365a'); A.boots(b, '#111111'); A.holster(b); } },
  { id: 'bombtech', name: 'Bomb Technician', cat: 'Emergency', look: { shirt: '#5a6040', sleeves: 'long', pants: '#5a6040', legs: 'long', shoes: '#26281f', gloves: '#3f4330', cut: 'work', face: 'none' }, fn: (b) => { A.on(b, 'torso', 'bomb_suit', '#5a6040', '#4a5034'); A.on(b, 'head', 'bomb_helmet', '#5a6040', '#33372a'); A.pair(b, 'upperArm', 'pauldron', '#4a5034', '#3f4330'); A.pair(b, 'foreArm', 'vambrace', '#4a5034', '#3f4330'); A.pair(b, 'shin', 'goalie_pad', '#5a6040', '#3f4330'); A.boots(b, '#26281f'); b.plane('torso', 0.22, 0.055, 0, 0.44, 0.197, textPatchMaterial('BOMB SQUAD', { bg: '#1d1f17', fg: '#f2e23a', font: 'bold 19px Arial, sans-serif' })); } },
  { id: 'swatmedic', name: 'SWAT Medic', cat: 'Emergency', look: { shirt: '#3a4a3a', sleeves: 'long', pants: '#33413a', legs: 'long', shoes: '#141414', gloves: '#2a2d2a', cut: 'work tac' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.tacHelmet(b, '#33413a'); A.tacVest(b, '#2b362c', 'MEDIC'); A.medCross(b, 0.0, 0.52); A.on(b, 'torso', 'chest_rig', '#3a4a3a', '#2b362c'); A.backpack(b, '#a8202a'); A.kneepads(b); A.boots(b, '#141414'); } },
  // ---------- Guards
  { id: 'bodyguard', name: 'Bodyguard', cat: 'Guards', look: { shirt: '#17181c', sleeves: 'long', pants: '#17181c', legs: 'long', shoes: '#0a0a0a', cut: 'tucked', female: true, face: 'lash' }, vary: person, fn: (b, L) => { A.hair(b, 'ponytail', L.hairC, '#111111'); A.suit(b, L, '#17181c', '#f2f2f2', '#17181c'); A.sunglasses(b); A.earpiece(b); } },
  { id: 'specops', name: 'Special Forces', cat: 'Military', look: { shirt: '#6a6a58', shirtTex: 'camo|#8a866a|#5f6248|#4a4436|#a8a184', sleeves: 'long', pants: '#6a6a58', pantsTex: 'camo|#8a866a|#5f6248|#4a4436|#a8a184', legs: 'long', shoes: '#6a563a', gloves: '#5a4f38', cut: 'work tac', headColor: '#3a3a30', face: 'balaclava' }, fn: (b) => { A.balaclava(b, '#3a3a30'); A.tacHelmet(b, '#6f6b52'); A.on(b, 'torso', 'chest_rig', '#6a6448', '#4f4b36'); A.headset(b, '#3f3d2e'); A.kneepads(b, '#4f4b36'); A.boots(b, '#6a563a', 0.2); A.holster(b); } },
  { id: 'desertsoldier', name: 'Desert Soldier', cat: 'Military', look: { shirt: '#c2a878', shirtTex: 'camo|#cbb285|#a88c5c|#8a7048|#ddc9a0', sleeves: 'long', pants: '#c2a878', pantsTex: 'camo|#cbb285|#a88c5c|#8a7048|#ddc9a0', legs: 'long', shoes: '#9a7a4a', gloves: '#8a7048', cut: 'work tac' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.milHelmet(b, '#bca274'); A.goggles(b, '#8a7048', '#c78a2a'); A.tacVest(b, '#a88c5c'); A.on(b, 'torso', 'scarf', '#8f8a62', '#5a563a'); A.boots(b, '#9a7a4a', 0.2); } },
  { id: 'sniper', name: 'Ghillie Sniper', cat: 'Military', look: { shirt: '#4a5434', sleeves: 'long', pants: '#4a5434', legs: 'long', shoes: '#3a3422', gloves: '#3f4430', cut: 'work', headColor: '#5a6640', face: 'eyes' }, fn: (b) => { const c = ['#66733f', '#4a5430', '#8a7a4a']; A.on(b, 'head', 'ghillie_hood', ...c); A.on(b, 'torso', 'ghillie_torso', ...c); A.pair(b, 'upperArm', 'ghillie_arm', ...c); A.pair(b, 'thigh', 'ghillie_leg', ...c); A.boots(b, '#3a3422'); } },
  { id: 'royalguard', name: 'Ceremonial Guard', cat: 'Military', look: { shirt: '#b3202a', sleeves: 'long', pants: '#15171f', legs: 'long', shoes: '#0a0a0a', gloves: '#f4f4f2', cut: 'tucked thin' }, fn: (b) => { A.hair(b, 'sides', '#3a261a'); A.on(b, 'head', 'bearskin', '#141416'); A.zipper(b, '#e5bf4f'); A.belt(b, '#f0f0ec', '#e5bf4f'); A.epaulettes(b, '#e5bf4f'); A.on(b, 'torso', 'medals'); } },
  // ---------- Robbers
  { id: 'heistcrew', name: 'Paper Bag Bandit', cat: 'Robbers', look: { shirt: '#22252c', sleeves: 'long', pants: '#22252c', legs: 'long', shoes: '#111111', gloves: '#2a4a8a', cut: 'tucked thin' }, fn: (b, L) => { A.on(b, 'head', 'paper_bag', '#b58a54', '#a27a48'); A.suit(b, L, '#22252c', '#f2f2f2', '#2a4a8a'); A.duffel(b, '#33363c'); } },
  { id: 'outlaw', name: 'Train Robber', cat: 'Robbers', look: { shirt: '#6a4a3a', sleeves: 'long', pants: '#3a3228', legs: 'long', shoes: '#2f1f12', gloves: '#5a3a1f', cut: 'work buttoned tucked' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.cowboyHat(b, '#26201a'); A.bandanaFace(b, '#8a1d24'); A.vest(b, '#2a221a'); A.belt(b, '#2f1f12', '#d6d6d6'); A.holster(b); A.lootSack(b); A.boots(b, '#2f1f12', 0.2); } },
  { id: 'catburglar', name: 'Cat Burglar', cat: 'Robbers', look: { shirt: '#121216', sleeves: 'long', pants: '#121216', legs: 'long', shoes: '#0a0a0a', gloves: '#0a0a0a', cut: 'ribbed thin', female: true, face: 'lash' }, vary: person, fn: (b) => { A.hair(b, 'ponytail'); A.eyeMask(b, '#6b1f3a'); A.on(b, 'torso', 'tool_belt', '#26201a', '#16120e'); A.satchel(b, '#26201a'); } },
  // ---------- Criminals
  { id: 'hacker', name: 'Hacker', cat: 'Criminals', look: { shirt: '#15171a', sleeves: 'long', pants: '#22252b', legs: 'long', shoes: '#1aa34a', cut: 'ribbed' }, vary: person, fn: (b, L) => { A.hood(b, L.shirt); A.kangarooPocket(b, L.shirt); A.pixelShades(b); b.patch('ACCESS DENIED', { bg: '#15171a', fg: '#2ae05a', font: 'bold 15px monospace' }, 0.40); } },
  { id: 'bikergang', name: 'Biker Gang', cat: 'Criminals', look: { shirt: '#e8e6de', sleeves: 'none', pants: '#26303f', legs: 'long', shoes: '#141414', gloves: '#141414', cut: 'work' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.vest(b, '#141416'); A.bandanaHead(b, '#15161a'); A.beard(b); A.sunglasses(b); A.belt(b, '#111111', '#c9ccd1'); A.on(b, 'torso', 'spikes'); A.boots(b, '#141414', 0.2); b.plane('torso', 0.27, 0.0675, 0, 0.47, -0.139, textPatchMaterial('ROAD HOGS', { bg: '#141416', fg: '#e8c86a', font: 'bold 20px Georgia, serif' }), Math.PI); } },
  // ---------- Mafia
  { id: 'capo', name: 'Capo', cat: 'Mafia', look: { shirt: '#ece8dc', sleeves: 'long', pants: '#ece8dc', legs: 'long', shoes: '#e8e4d8', cut: 'tucked dress' }, vary: person, fn: (b, L) => { A.hair(b, 'sides'); A.suit(b, L, '#ece8dc', '#17181c', '#ece8dc'); A.fedora(b, '#ece8dc', '#17181c'); A.moustache(b); A.goldChain(b); A.rose(b, 0.105, 0.51); } },
  { id: 'enforcer', name: 'Enforcer', cat: 'Mafia', look: { shirt: '#e6e2d6', shirtTex: 'pinstripe|#e6e2d6|#6a7688', sleeves: 'long', pants: '#2a2a2e', legs: 'long', shoes: '#151515', gloves: '#1a1210', cut: 'tucked buttoned thin' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'torso', 'suspenders', '#17181c'); A.tie(b, '#17181c'); A.on(b, 'head', 'flat_cap', '#3a3a40', '#2a2a2e'); A.goatee(b); } },
  { id: 'donna', name: 'Mafia Donna', cat: 'Mafia', look: { gown: true, shirt: '#5a1626', sleeves: 'long', pants: '#5a1626', shoes: '#111111', gloves: '#141416', cut: 'thin', female: true, face: 'lash' }, vary: person, fn: (b, L) => { A.hair(b, 'long'); A.fedora(b, '#17181c', '#8a1d2f'); A.skirt(b, L.shirt, 'long'); A.goldChain(b); A.on(b, 'head', 'earrings'); A.on(b, 'torso', 'scarf', '#e6e2da', '#cfcabf'); } },
  // ---------- Gas masks
  { id: 'plaguedoctor', name: 'Plague Doctor', cat: 'Gas Masks', look: { shirt: '#1b1a1c', sleeves: 'long', pants: '#1b1a1c', legs: 'long', shoes: '#141414', gloves: '#2a1f16', cut: 'thin work', face: 'none' }, fn: (b) => { A.on(b, 'head', 'plague_mask', '#4a3a2a', '#2a2018'); A.on(b, 'head', 'top_hat', '#17161a', '#3a2a20'); A.on(b, 'torso', 'cape', '#1f1d21', '#3a2a20'); A.robe(b, '#1b1a1c'); A.on(b, 'torso', 'tool_belt', '#3a2a1c', '#2a1e14'); } },
  { id: 'gastrooper', name: 'Tunnel Trooper', cat: 'Gas Masks', look: { shirt: '#33383f', sleeves: 'long', pants: '#2b2f36', legs: 'long', shoes: '#111111', gloves: '#141414', cut: 'work tac', face: 'none' }, fn: (b) => { A.milMask(b); A.tacHelmet(b, '#2b2f36'); A.coat(b, '#33383f'); A.on(b, 'torso', 'chest_rig', '#22262c', '#16181c'); A.boots(b, '#111111', 0.2); } },
  { id: 'scavenger', name: 'Wasteland Scavenger', cat: 'Gas Masks', look: { shirt: '#7a6244', sleeves: 'long', pants: '#4a4234', legs: 'long', shoes: '#3a2a1a', gloves: '#5a4a34', cut: 'work', face: 'none' }, fn: (b) => { A.gp5(b, '#4a4638'); A.goggles(b, '#3a2a1a', '#c7802a'); A.coat(b, '#6a5438'); A.on(b, 'torso', 'scarf', '#8a5a3a', '#5a3a24'); A.on(b, 'upperArmL', 'pauldron', '#8a6a4a', '#5a4a3a'); A.backpack(b, '#5a5a3a'); A.gasBag(b); A.boots(b, '#3a2a1a', 0.2); } },
  // ---------- Zombies
  { id: 'zombienurse', name: 'Zombie Nurse', cat: 'Zombies', look: { ...DEAD, shirt: '#a8c4c0', shirtTex: `torn|#a8c4c0|${ZOMBIE_SKIN}`, pants: '#a8c4c0', pantsTex: `torn|#a8c4c0|${ZOMBIE_SKIN}`, legs: 'long', shoes: '#d8d8d0' }, fn: (b) => { A.hair(b, 'long', '#3a3426'); A.nurseCap(b); A.bloodStains(b); } },
  { id: 'zombiesoldier', name: 'Zombie Soldier', cat: 'Zombies', look: { ...DEAD, shirt: '#5a6640', shirtTex: 'camo|#6a7448|#4a5434|#3a3a26|#5a1a14', sleeves: 'long', pants: '#5a6640', pantsTex: 'camo|#6a7448|#4a5434|#3a3a26|#5a1a14', legs: 'long', shoes: '#2a2218', cut: 'work' }, fn: (b) => { A.milHelmet(b, '#4a5236'); A.tacVest(b, '#4a5434'); A.boots(b, '#2a2218', 0.2); A.bloodStains(b); } },
  { id: 'zombiechef', name: 'Zombie Chef', cat: 'Zombies', look: { ...DEAD, shirt: '#e4e0d0', shirtTex: `torn|#e4e0d0|${ZOMBIE_SKIN}`, sleeves: 'long', pants: '#2a2a2a', pantsTex: `torn|#2a2a2a|${ZOMBIE_SKIN}`, legs: 'long', shoes: '#1a1a1a' }, fn: (b) => { A.chefHat(b); A.apron(b, '#d0c8b0'); A.moustache(b, '#3a3426'); A.bloodStains(b); } },
  { id: 'zombiebride', name: 'Zombie Bride', cat: 'Zombies', look: { gown: true, ...DEAD, shirt: '#e8e4d8', shirtTex: `torn|#e8e4d8|${ZOMBIE_SKIN}`, sleeves: 'none', pants: '#e8e4d8' }, fn: (b) => { A.hair(b, 'long', '#26221c'); A.on(b, 'head', 'flower_crown'); A.robe(b, '#e8e4d8', '#8a7a68', `torn|#e8e4d8|${ZOMBIE_SKIN}`); A.bloodStains(b); } },
  // ---------- Entities
  { id: 'tvhead', name: 'Static Head', cat: 'Entities', look: { shirt: '#22252c', sleeves: 'long', pants: '#22252c', legs: 'long', shoes: '#0d0d0d', gloves: '#f2f2f0', cut: 'tucked thin', face: 'none', noHead: true, behavior: 'entity', silent: true }, fn: (b, L) => { A.on(b, 'head', 'tv_head', '#6a4a30', '#2a2622'); A.suit(b, L, '#22252c', '#f2f2f2', '#8a1d24'); b.plane('head', 0.29, 0.24, -0.045, 0.209, 0.1312, staticMaterial()); } },
  { id: 'statue', name: 'Living Statue', cat: 'Entities', look: { gown: true, skin: '#9a9d98', neck: '#8c8f8a', shirt: '#a4a7a1', pants: '#a4a7a1', sleeves: 'none', shoes: '#8c8f8a', face: 'stone', behavior: 'entity', silent: true }, fn: (b) => { A.on(b, 'head', 'stone_cracks'); A.robe(b, '#a4a7a1'); A.on(b, 'torso', 'sash', '#9a9d98', '#8c8f8a'); A.hair(b, 'curly', '#8c8f8a'); } },
  { id: 'scarecrow', name: 'Scarecrow', cat: 'Entities', look: { shirt: '#8a4a2a', shirtTex: 'plaid|#8a4a2a|#d9b45c', sleeves: 'long', pants: '#4a5a7a', legs: 'long', shoes: '#3a2618', gloves: '#d9b45c', cut: 'work buttoned', face: 'none', noHead: true, behavior: 'entity', silent: true }, fn: (b) => { A.on(b, 'head', 'sack_head', '#b89a68'); A.strawHat(b); A.overallBib(b, '#4a5a7a'); } },
  { id: 'angel', name: 'Fallen Angel', cat: 'Entities', look: { gown: true, skin: '#e6dccb', neck: '#d9cfbe', shirt: '#26262c', sleeves: 'none', pants: '#26262c', behavior: 'entity', silent: true, face: 'hollow' }, fn: (b) => { A.on(b, 'torso', 'angel_wings', '#3a3a42', '#1c1c22'); A.on(b, 'head', 'halo'); A.robe(b, '#26262c', '#b3202a'); A.hair(b, 'long', '#e8e6e0'); } },
  // ---------- Sports
  { id: 'footballer', name: 'Football Player', cat: 'Sports', look: { pants: '#f2f2f2', shoes: '#e8f03a' }, vary: (L, p) => { person(L, p); const a = p(['#c62a2a', '#1f4fc0', '#1f8a4c']); L.shirt = a; L.shirtTex = `vstripe|${a}|#f2f2f2`; }, fn: (b, L) => { A.hair(b, 'short'); A.pair(b, 'shin', 'sock_guard', L.shirt, '#f2f2f2'); b.plane('torso', 0.16, 0.16, 0, 0.40, -0.1265, textPatchMaterial('10', { bg: null, fg: '#17181c', w: 64, h: 64, font: 'bold 50px Arial, sans-serif' }), Math.PI); } },
  { id: 'basketballer', name: 'Basketball Player', cat: 'Sports', look: { sleeves: 'none', shirt: '#6a2fb0', pants: '#6a2fb0', shoes: '#f2f2f2' }, vary: person, fn: (b) => { A.hair(b, 'afro'); A.on(b, 'head', 'headband', '#f2c81c'); b.plane('torso', 0.17, 0.17, 0, 0.38, -0.1275, textPatchMaterial('23', { bg: null, fg: '#f2c81c', w: 64, h: 64, font: 'bold 50px Arial, sans-serif' }), Math.PI); } },
  { id: 'boxer', name: 'Boxer', cat: 'Sports', look: { sleeves: 'none', pants: '#1f3fa8', shoes: '#f2f2f2' }, vary: (L, p) => { person(L, p); L.shirt = '#e8e8e4'; L.glove = p(['#c62a2a', '#1f3fa8', '#17181c']); }, fn: (b, L) => { A.pair(b, 'foreArm', 'boxing_glove', L.glove, darker(L.glove, 0.8)); A.on(b, 'head', 'headband', '#f2f2f2'); A.belt(b, '#f2f2f2', '#e5bf4f'); A.hair(b, 'short'); } },
  { id: 'goalie', name: 'Hockey Goalie', cat: 'Sports', look: { shirt: '#1f4fa8', shirtTex: 'hivis|#1f4fa8|#f2f2f2', sleeves: 'long', pants: '#17181c', legs: 'long', shoes: '#17181c', gloves: '#c9a86a', cut: 'work' }, fn: (b) => { A.on(b, 'head', 'goalie_mask', '#f4f4f2', '#1f4fa8'); A.pair(b, 'shin', 'goalie_pad', '#f0f0ec', '#1f4fa8'); A.pair(b, 'upperArm', 'pauldron', '#1f4fa8', '#f2f2f2'); } },
  { id: 'diver', name: 'Scuba Diver', cat: 'Sports', look: { shirt: '#17181c', sleeves: 'long', pants: '#17181c', legs: 'long', shoes: '#e3c81c', gloves: '#17181c', cut: 'plain thin' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'head', 'dive_mask', '#e3c81c', '#7ab4c8'); A.oxygenPack(b); A.tracksuitStripes(b, '#e3c81c'); A.zipper(b, '#e3c81c'); } },
  // ---------- Historical
  { id: 'knight', name: 'Knight', cat: 'Historical', look: { shirt: '#5a5f66', sleeves: 'long', pants: '#4a4e54', legs: 'long', shoes: '#8f959c', gloves: '#8f959c', cut: 'work', face: 'none', noHead: true }, vary: (L, p) => { L.plume = p(['#b3202a', '#1f4fa8', '#2b7a3a']); }, fn: (b, L) => { A.on(b, 'head', 'knight_helm', '#aeb4bb', '#a08a4a', L.plume); A.armour(b, '#aeb4bb', '#a08a4a'); A.on(b, 'torso', 'cape', L.plume, '#e5bf4f'); } },
  { id: 'viking', name: 'Viking', cat: 'Historical', look: { shirt: '#6a5a44', sleeves: 'long', pants: '#5a4a34', legs: 'long', shoes: '#4a3420', cut: 'work ribbed' }, vary: person, fn: (b) => { A.hair(b, 'sides', '#b0702a'); A.on(b, 'head', 'horned_helmet', '#9aa0a6', '#8a7040'); A.beard(b, '#b0702a'); A.on(b, 'torso', 'cape', '#5a4632', '#8a7356'); A.belt(b, '#3a2616', '#c9a64a'); A.pair(b, 'foreArm', 'vambrace', '#6a4a2a', '#c9a64a'); A.boots(b, '#4a3420', 0.2); } },
  { id: 'samurai', name: 'Samurai', cat: 'Historical', look: { shirt: '#22283a', sleeves: 'long', pants: '#22283a', legs: 'long', shoes: '#2a2018', gloves: '#2a2018', cut: 'work' }, vary: (L, p) => { person(L, p); L.lac = p(['#a8202a', '#22252c', '#2a4a3a']); }, fn: (b, L) => { A.hair(b, 'sides'); A.on(b, 'head', 'kabuto', L.lac, '#c9a64a', '#e8e2d0'); A.armour(b, L.lac, '#c9a64a'); A.moustache(b); A.skirt(b, '#22283a', 'long'); } },
  { id: 'pirate', name: 'Pirate Captain', cat: 'Historical', look: { shirt: '#ece6d8', sleeves: 'long', pants: '#3a2a22', legs: 'long', shoes: '#1a1410', cut: 'work tucked buttoned' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'head', 'tricorn', '#22191a'); A.on(b, 'head', 'eyepatch'); A.beard(b); A.coat(b, '#6a1f28', false); A.on(b, 'torso', 'sash', '#c9a23a', '#c9a23a'); A.on(b, 'head', 'earrings'); A.boots(b, '#1a1410', 0.3); } },
  { id: 'king', name: 'King', cat: 'Historical', look: { shirt: '#6a1f7a', sleeves: 'long', pants: '#3a2a4a', legs: 'long', shoes: '#5a3a1a', cut: 'plain', face: 'old' }, vary: older, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'head', 'crown', '#e5bf4f', '#8a1d2f'); A.beard(b); A.on(b, 'torso', 'cape', '#a8202a', '#f2efe6'); A.robe(b, '#6a1f7a', '#e5bf4f'); A.goldChain(b); } },
  { id: 'aviator', name: 'Air Ace', cat: 'Historical', look: { shirt: '#6a4a2e', sleeves: 'long', pants: '#a08a62', legs: 'long', shoes: '#3a2616', gloves: '#4a3020', cut: 'ribbed work', female: true, face: 'lash' }, vary: person, fn: (b) => { A.on(b, 'head', 'ushanka', '#5a3a22', '#c9b083'); A.goggles(b, '#3a2616', '#8ab0b8'); A.on(b, 'torso', 'scarf', '#f0ece0', '#c62a2a'); A.zipper(b, '#c9a64a'); A.on(b, 'torso', 'medals'); A.boots(b, '#3a2616', 0.3); } },
  // ---------- Costumes
  { id: 'pumpkin', name: 'Pumpkin Head', cat: 'Costumes', look: { shirt: '#26202a', sleeves: 'long', pants: '#26202a', legs: 'long', shoes: '#141414', gloves: '#e07a1a', cut: 'plain', face: 'none', noHead: true }, fn: (b) => { A.on(b, 'head', 'pumpkin_head', '#e8761a'); A.on(b, 'torso', 'cape', '#1c1620', '#e07a1a'); } },
  { id: 'witch', name: 'Witch', cat: 'Costumes', look: { gown: true, skin: '#8fae6a', neck: '#80a05c', shirt: '#2a1f3a', sleeves: 'long', pants: '#2a1f3a', shoes: '#141016', cut: 'plain', female: true, face: 'lash' }, fn: (b) => { A.on(b, 'head', 'witch_hat', '#231a30', '#6a2f8a'); A.hair(b, 'long', '#c9c6cf'); A.robe(b, '#2a1f3a', '#6a2f8a'); A.on(b, 'torso', 'cape', '#1c1428', '#6a2f8a'); } },
  { id: 'ghost', name: 'Bedsheet Ghost', cat: 'Costumes', look: { gown: true, shirt: '#f0f0ec', sleeves: 'long', pants: '#f0f0ec', shoes: '#c62a2a', cut: 'plain', face: 'none', noHead: true }, fn: (b) => { A.on(b, 'head', 'ghost_sheet_head', '#f4f4f0'); A.robe(b, '#f0f0ec', '#dcdcd6'); } },
  { id: 'santa', name: 'Santa Helper', cat: 'Costumes', look: { shirt: '#c4202a', sleeves: 'long', pants: '#c4202a', legs: 'long', shoes: '#141414', gloves: '#17181c', cut: 'plain work', face: 'old' }, vary: older, fn: (b) => { A.hair(b, 'sides', '#f2f1ec'); A.on(b, 'head', 'santa_hat', '#c4202a'); A.beard(b, '#f2f1ec'); A.moustache(b, '#f2f1ec'); A.belt(b, '#141414', '#e5bf4f'); A.zipper(b, '#f2f1ec'); A.lootSack(b); A.boots(b, '#141414', 0.2); } },
  { id: 'snowman', name: 'Snowman', cat: 'Costumes', look: { skin: '#f4f7fa', neck: '#e6ecf2', shirt: '#f4f7fa', sleeves: 'long', pants: '#f4f7fa', legs: 'long', shoes: '#22252b', gloves: '#c4202a', cut: 'plain', face: 'none', noHead: true }, fn: (b) => { A.on(b, 'head', 'snow_head', '#f8fafc'); A.on(b, 'head', 'top_hat', '#17181c', '#c4202a'); A.on(b, 'torso', 'scarf', '#c4202a', '#f2f1ec'); } },
  { id: 'graduate', name: 'Graduate', cat: 'Costumes', look: { gown: true, shirt: '#1d2a4a', sleeves: 'long', pants: '#1d2a4a', shoes: '#111111', cut: 'plain' }, vary: person, fn: (b) => { A.on(b, 'head', 'mortarboard', '#1d2a4a'); A.robe(b, '#1d2a4a'); A.on(b, 'torso', 'neckerchief', '#e5bf4f'); A.hair(b, 'bob'); A.zipper(b, '#e5bf4f'); } },
  // ---------- Memes
  { id: 'duck', name: 'Duck Suit', cat: 'Memes', look: { shirt: '#f7d021', sleeves: 'long', pants: '#f7d021', legs: 'long', shoes: '#ff8a1a', gloves: '#f7d021', cut: 'plain', face: 'none', noHead: true }, fn: (b) => { A.on(b, 'head', 'duck_head', '#f7d021'); A.on(b, 'torso', 'bow_tie', '#1f6fd0'); } },
  { id: 'shark', name: 'Shark Suit', cat: 'Memes', look: { shirt: '#5f7f96', sleeves: 'long', pants: '#5f7f96', legs: 'long', shoes: '#4a667a', gloves: '#5f7f96', cut: 'plain' }, fn: (b) => { A.on(b, 'head', 'shark_hood', '#5f7f96', '#3a5264'); A.on(b, 'torso', 'shark_fin', '#54738a'); } },
  { id: 'propeller', name: 'Propeller Cap', cat: 'Memes', look: { pants: '#2f6fd0', shoes: '#d8202a' }, vary: (L, p) => { person(L, p); L.shirt = '#f2f2ee'; L.shirtTex = 'hstripe|#f2f2ee|#d8202a'; }, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'head', 'prop_cap'); A.on(b, 'torso', 'suspenders', '#2f6fd0'); A.on(b, 'torso', 'bow_tie', '#f2c81c'); } },
];
/** The crowd: random generators at the top of Citizen, then the named citizens in their own folders. */
const CROWD = makeCitizens({ A, darker, person, older });
ARCHETYPES.splice(1, 0, ...CROWD.random);
ARCHETYPES.push(...CROWD.citizens);
/* ------------------------------------------------------------------------------------------ */
/* Armed forces                                                                                */
/* ------------------------------------------------------------------------------------------ */
const WOOD = 'camo|#6a7448|#4a5434|#3a3a26|#8a8456', DESERT = 'digi|#cbb285|#a88c5c|#8a7048|#ddc9a0', NAVY = 'digi|#39465c|#232c3c|#5f6e86|#161b26', SNOW = 'camo|#eef1f4|#c9d0d6|#dfe4e8|#9aa4ac', GREYC = 'digi|#8b9088|#6c7269|#a5aaa0|#50564e', JUNGLE = 'camo|#3f5a30|#26381c|#5f4a2a|#7a8a44';
const uniform = (tex, more = {}) => { const c = tex.split('|')[1]; return { shirt: c, shirtTex: tex, sleeves: 'long', pants: c, pantsTex: tex, legs: 'long', shoes: '#2a2218', gloves: '#3a3a2a', cut: 'work tac', ...more }; };
const plainU = (c, more = {}) => ({ shirt: c, sleeves: 'long', pants: c, legs: 'long', shoes: '#1c1a17', gloves: null, cut: 'work buttoned tucked', ...more });
ARCHETYPES.push(
  { id: 'fighterpilot', name: 'Fighter Pilot', cat: 'Military', look: plainU('#56603f', { gloves: '#4a5038', cut: 'work tac', face: 'stone' }), fn: (b) => { A.on(b, 'head', 'flight_helmet', '#c9cdd1', '#3a4048'); A.zipper(b, '#c9ccd1'); A.on(b, 'torso', 'life_jacket', '#4d5638'); A.pair(b, 'thigh', 'gsuit_leg', '#4d5638', '#31371f'); A.boots(b, '#1a1a18', 0.2); } },
  { id: 'helipilot', name: 'Helicopter Pilot', cat: 'Military', look: plainU('#b7a27a', { gloves: '#4a4634', cut: 'work tac' }), vary: person, fn: (b) => { A.on(b, 'head', 'deck_helmet', '#4a5038', '#2a2e24'); A.zipper(b, '#7a6a48'); A.on(b, 'torso', 'chest_rig', '#6a6448', '#4f4b36'); A.boots(b, '#6a563a', 0.2); A.holster(b); } },
  { id: 'tankcrew', name: 'Tank Crew', cat: 'Military', look: plainU('#23262a', { gloves: '#1a1a1a' }), vary: person, fn: (b) => { A.on(b, 'head', 'tanker_helmet', '#24262a', '#141517'); A.belt(b, '#3a2c1c', '#a08a4a'); A.boots(b, '#141210', 0.3); A.holster(b); } },
  { id: 'paratrooper', name: 'Paratrooper', cat: 'Military', look: uniform(WOOD), vary: person, fn: (b) => { A.milHelmet(b, '#4f5a3a'); A.goggles(b, '#2a2c24', '#7d8a8c'); A.on(b, 'torso', 'parachute', '#5a6640', '#33371f'); A.boots(b, '#3a2618', 0.24); } },
  { id: 'signaller', name: 'Radio Operator', cat: 'Military', look: uniform(WOOD), vary: person, fn: (b) => { A.hair(b, 'buzz'); A.on(b, 'head', 'patrol_cap', '#5a6640', '#4a5434'); A.on(b, 'torso', 'field_radio', '#4f5a3a', '#33371f'); A.boots(b, '#2a2218', 0.2); } },
  { id: 'combatmedic', name: 'Combat Medic', cat: 'Military', look: uniform(WOOD), vary: person, fn: (b) => { A.milHelmet(b, '#55603f'); A.tacVest(b, '#4a5434', 'MEDIC'); A.on(b, 'upperArmL', 'armband', '#f2f2f0'); A.medCross(b, 0.1, 0.47); A.backpack(b, '#4a5434'); A.boots(b, '#2a2218', 0.2); } },
  { id: 'machinegunner', name: 'Machine Gunner', cat: 'Military', look: uniform(JUNGLE), vary: person, fn: (b) => { A.on(b, 'head', 'bandana_head', '#2e3a1e', '#1f2814'); A.on(b, 'torso', 'ammo_belts'); A.belt(b, '#33371f', '#6a6a4a'); A.boots(b, '#1c1a14', 0.24); } },
  { id: 'mortarman', name: 'Mortar Crew', cat: 'Military', look: uniform(WOOD), vary: person, fn: (b) => { A.milHelmet(b, '#4a5434'); A.on(b, 'torso', 'mortar_back', '#4f5a3a', '#2c2f24'); A.boots(b, '#2a2218', 0.2); } },
  { id: 'sapper', name: 'Combat Engineer', cat: 'Military', look: uniform(DESERT, { gloves: '#5a4a30' }), vary: person, fn: (b) => { A.milHelmet(b, '#bca274'); A.goggles(b, '#6a5636', '#3a3c40'); A.tacVest(b, '#a88c5c'); A.on(b, 'torso', 'field_shovel', '#5a5e58', '#7a5a34'); A.on(b, 'torso', 'tool_belt', '#7a5a34', '#4a3620'); A.kneepads(b, '#6a5636'); A.boots(b, '#9a7a4a', 0.2); } },
  { id: 'nightops', name: 'Night Raider', cat: 'Military', look: plainU('#1d2024', { gloves: '#141517', cut: 'work tac', headColor: '#16181b', face: 'balaclava' }), fn: (b) => { A.balaclava(b, '#16181b'); A.tacHelmet(b, '#22262a'); A.on(b, 'head', 'night_vision'); A.tacVest(b, '#22262a'); A.kneepads(b, '#101214'); A.boots(b, '#0f1012', 0.2); A.holster(b); } },
  { id: 'snowtrooper', name: 'Arctic Soldier', cat: 'Military', look: uniform(SNOW, { gloves: '#e4e8ec', shoes: '#c9ced2' }), vary: person, fn: (b) => { A.on(b, 'torso', 'hood_base', '#dfe4e8'); A.on(b, 'head', 'ushanka', '#e8ecef', '#b9bfc4'); A.goggles(b, '#c9ced2', '#d88a2a'); A.on(b, 'torso', 'scarf', '#d4dade', '#b4bcc2'); A.backpack(b, '#dfe4e8'); A.boots(b, '#c4c9cd', 0.26); } },
  { id: 'junglescout', name: 'Jungle Scout', cat: 'Military', look: uniform(JUNGLE), vary: person, fn: (b) => { A.on(b, 'head', 'boonie_hat', '#465a30', '#26381c'); A.on(b, 'torso', 'chest_rig', '#3a4a26', '#26321a'); A.backpack(b, '#3a4a26'); A.boots(b, '#22241a', 0.2); } },
  { id: 'marine', name: 'Marine', cat: 'Military', look: uniform('digi|#6f7a4e|#4c5636|#2f3424|#8f8a62'), vary: person, fn: (b) => { A.milHelmet(b, '#5c6642'); A.tacVest(b, '#6a5f40'); A.kneepads(b, '#4f4b36'); A.boots(b, '#8a7048', 0.2); A.holster(b); } },
  { id: 'sailor', name: 'Navy Sailor', cat: 'Military', look: uniform(NAVY, { gloves: null }), vary: person, fn: (b) => { A.hair(b, 'buzz'); A.on(b, 'head', 'patrol_cap', '#2a3446', '#1a212e'); A.belt(b, '#0f1216', '#b9bdc2'); A.boots(b, '#0f1012', 0.2); } },
  { id: 'dresswhites', name: 'Navy Dress Whites', cat: 'Military', look: { shirt: '#f4f4f1', sleeves: 'long', pants: '#f4f4f1', legs: 'long', shoes: '#f0f0ec', gloves: '#fbfbfa', cut: 'thin buttoned' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.policeCap(b, '#f7f7f4', '#141a26'); A.epaulettes(b, '#1a2236'); A.on(b, 'torso', 'medals'); A.belt(b, '#f0f0ec', '#e5bf4f'); } },
  { id: 'deckcrew', name: 'Flight Deck Crew', cat: 'Military', look: { shirt: '#e8c22a', sleeves: 'long', pants: '#2a3040', legs: 'long', shoes: '#1a1612', gloves: '#3a3d42', cut: 'work ribbed' }, vary: (L, p) => { person(L, p); L.jersey = p(['#e8c22a', '#c9302a', '#3f8a3a', '#7a4aa0', '#2f62c0', '#f0f0ec', '#6a4a2a']); L.shirt = L.jersey; }, fn: (b, L) => { A.on(b, 'head', 'deck_helmet', L.jersey, '#23262b'); A.on(b, 'torso', 'life_jacket', L.jersey); A.boots(b, '#1a1612', 0.2); } },
  { id: 'submariner', name: 'Submariner', cat: 'Military', look: plainU('#2a3a5c'), vary: person, fn: (b) => { A.hair(b, 'buzz'); A.on(b, 'head', 'garrison_cap', '#23304c', '#1a2438'); A.zipper(b, '#b9bdc2'); A.headset(b, '#1a1c20'); A.belt(b, '#14181f', '#b9bdc2'); } },
  { id: 'general', name: 'General', cat: 'Military', look: { shirt: '#3f4a34', sleeves: 'long', pants: '#3a4430', legs: 'long', shoes: '#14110e', cut: 'dress' }, vary: older, fn: (b, L) => { A.hair(b, 'sides', '#b9b6b0'); A.moustache(b, '#c2bfb8'); A.policeCap(b, '#3f4a34', '#7a1f24'); A.suit(b, L, '#3f4a34', '#d9cfae', '#2a2c22'); A.epaulettes(b, '#e5bf4f'); A.on(b, 'torso', 'medals'); A.on(b, 'torso', 'sash', '#a3282e', '#e5bf4f'); } },
  { id: 'drillsergeant', name: 'Drill Sergeant', cat: 'Military', look: uniform(WOOD, { gloves: null }), vary: person, fn: (b) => { A.hair(b, 'buzz'); A.cowboyHat(b, '#5a4a30'); A.whistle(b); A.belt(b, '#1a1a16', '#c9a64a'); A.boots(b, '#0f0e0c', 0.24); } },
  { id: 'recruit', name: 'Recruit', cat: 'Military', look: { shirt: '#6a7448', pants: WOOD.split('|')[1], pantsTex: WOOD, legs: 'long', shoes: '#1c1a14', cut: 'work' }, vary: person, fn: (b) => { A.hair(b, 'buzz'); A.on(b, 'torso', 'dog_tags', '#b9bdc2'); A.belt(b, '#33371f', '#6a6a4a'); A.boots(b, '#1c1a14', 0.24); } },
  { id: 'honourguard', name: 'Honour Guard', cat: 'Military', look: { shirt: '#1c2a52', sleeves: 'long', pants: '#dfe3e8', legs: 'long', shoes: '#0a0a0a', gloves: '#f7f7f5', cut: 'thin tucked' }, vary: person, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'head', 'parade_helmet', '#17181c', '#e5bf4f'); A.zipper(b, '#e5bf4f'); A.belt(b, '#f4f4f2', '#e5bf4f'); A.epaulettes(b, '#e5bf4f'); A.on(b, 'torso', 'medals'); A.boots(b, '#0c0c0e', 0.34); } },
  { id: 'trenchsoldier', name: 'Trench Infantry', cat: 'Military', look: plainU('#6b6243', { gloves: null, pants: '#625a3c' }), vary: person, fn: (b) => { A.hair(b, 'sides'); A.on(b, 'head', 'brodie_helmet', '#565a3c', '#4a3620'); A.belt(b, '#5a4a30', '#a08a4a'); A.gasBag(b, '#7a7048'); A.on(b, 'torso', 'field_shovel', '#4a4a40', '#6a4a28'); A.on(b, 'torso', 'suspenders', '#5a4a30', '#a08a4a'); A.boots(b, '#3a2618', 0.3); } },
  { id: 'trenchgas', name: 'Trench Gas Sentry', cat: 'Military', look: plainU('#5f5a40', { face: 'none', noHead: true, gloves: '#3a3020' }), fn: (b) => { A.gp5(b, '#6a6448'); A.gasBag(b, '#7a7048'); A.belt(b, '#4a3620', '#a08a4a'); A.boots(b, '#2f2014', 0.3); } },
  { id: 'milpolice', name: 'Military Police', cat: 'Military', look: uniform(GREYC, { shoes: '#141414' }), vary: person, fn: (b) => { A.hair(b, 'buzz'); A.milHelmet(b, '#1c1e22'); A.on(b, 'upperArmL', 'armband', '#16181b'); b.plane('upperArmL', 0.075, 0.0375, 0.0685, -0.165, 0, textPatchMaterial('MP', { bg: '#16181b', fg: '#f2f2f2' }), Math.PI / 2); A.on(b, 'torso', 'belt', '#f0f0ec', '#c9ccd1'); A.boots(b, '#141414', 0.24); A.holster(b); } },
  { id: 'peacekeeper', name: 'Peacekeeper', cat: 'Military', look: uniform(DESERT), vary: person, fn: (b) => { A.milHelmet(b, '#6fb0e0'); A.tacVest(b, '#6fb0e0', 'OBSERVER'); A.boots(b, '#8a7048', 0.2); } },
  { id: 'missilecrew', name: 'Missile Crew', cat: 'Military', look: plainU('#2f3a52', { gloves: '#23262b' }), vary: person, fn: (b) => { A.on(b, 'head', 'garrison_cap', '#2f3a52', '#23304c'); A.zipper(b, '#c9ccd1'); A.lanyard(b, '#c2342a'); A.headset(b, '#1a1c20'); A.boots(b, '#101114', 0.2); } },
  { id: 'dronepilot', name: 'Drone Operator', cat: 'Military', look: uniform(GREYC), vary: person, fn: (b) => { A.hair(b, 'side'); A.on(b, 'head', 'vr_goggles', '#1a1c20', '#2f6fd0'); A.headset(b, '#2a2c30'); A.on(b, 'torso', 'field_radio', '#6c7269', '#50564e'); A.boots(b, '#3a3a34', 0.2); } },
  /* A guest character with a body of its own (blender/officer.py). It is locked: whoever beats it as
     the boss of the RP mode - or enters its code - may wear and spawn it. */
  { id: 'greenofficer', name: 'The Green Officer', cat: 'Special', locked: true, code: '170218554917ec695af4d61c64db3075ba86c145b90f0fb03a961b9a8495a843', look: { shirt: '#c9c7c4', sleeves: 'long', pants: '#a9a9a6', legs: 'long', shoes: '#232222', gloves: '#1c1c1c', neck: '#141414', skin: '#c99c82', face: 'none', noHead: true, own: 'officer', armC: '#2c2b33' }, fn: () => {} },
);
export const NPC_CATEGORIES = ['Main', 'Citizen', ...CITIZEN_CATEGORIES, 'Office', 'Services', 'Emergency', 'Guards', 'Military', 'Robbers', 'Criminals', 'Mafia', 'Gas Masks', 'Zombies', 'Entities', 'Sports', 'Historical', 'Costumes', 'Memes', 'Other', 'Misc'];
if (!NPC_CATEGORIES.includes('Special')) NPC_CATEGORIES.push('Special');
/** Characters that have to be earned; their ids are kept on this device once unlocked. */
const UNLOCKS = 'polybox.unlocks';
const unlockedIds = new Set((() => { try { return JSON.parse(localStorage.getItem(UNLOCKS) || '[]'); } catch { return []; } })());
export const isUnlocked = (id) => { const a = ARCH_BY_ID[id]; return !!a && (!a.locked || unlockedIds.has(id)); };
export function unlockCharacter(id) { if (!ARCH_BY_ID[id]) return false; unlockedIds.add(id); try { localStorage.setItem(UNLOCKS, JSON.stringify([...unlockedIds])); } catch { /* private mode */ } return true; }
/** Try a code; answers with the character it opens. */
export async function redeemCode(text) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('polybox:' + String(text).trim().toUpperCase().replace(/\s+/g, '')));
  const hex = [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join(''), a = ARCHETYPES.find((x) => x.locked && x.code === hex);
  if (a) unlockCharacter(a.id); return a || null;
}
export const ARCH_BY_ID = Object.fromEntries(ARCHETYPES.map((a) => [a.id, a]));
/** A character with safety gear over the clothes: "kodii+cehv" (coverall, ear defenders, gloves, visor). Known after the first call; null for anything else. */
export function geared(id) {
  if (typeof id !== 'string') return null; if (ARCH_BY_ID[id]) return id; const m = /^([a-z0-9_]+)\+(c?e?h?v?)$/i.exec(id), base = m && ARCH_BY_ID[m[1]]; if (!base || !m[2]) return null; if (base.look && base.look.own) return base.id; const on = (k) => m[2].includes(k), SUIT = '#d9661c';
  const dress = (L) => { if (on('c')) { for (const k of ['shirtTex', 'pantsTex', 'allTex', 'gown', 'skirt', 'armC']) delete L[k]; Object.assign(L, { shirt: SUIT, shirtTex: `hivis|${SUIT}|#ccd2d8`, armC: SUIT, sleeves: 'long', pants: SUIT, legs: 'long', cut: 'work', shoes: L.shoes || '#26221e' }); } if (on('h')) L.gloves = '#c98f4e'; };
  ARCH_BY_ID[id] = { ...base, id, of: base.id, look: { ...base.look }, vary: (L, p) => { if (base.vary) base.vary(L, p); dress(L); }, fn: (b, L) => {
    const keep = {}; for (const n of PART_NAMES) if (n !== 'head') keep[n] = [b.p[n].solid.slice(), b.p[n].meshes.slice()]; if (base.fn) base.fn(b, L); if (on('c')) { for (const n in keep) { b.p[n].solid = keep[n][0]; b.p[n].meshes = keep[n][1]; } A.zipper && A.zipper(b, '#1d2023'); }
    if (on('e')) A.headset(b, '#e8b41a'); if (on('v')) { b.put('head', 'riot_visor', { a: '#cfe3ea' }); }
  } }; return id;
}

/** NPCs placed on the map at start / reset (desktop; mobile takes the first part). */
export const LINEUP = ['kodii', 'casual', 'hoodie', 'business', 'officeworker', 'construction', 'chef', 'police', 'paramedic', 'firefighter',
  'security', 'soldier', 'burglar', 'bankrobber', 'prisoner', 'thug', 'don', 'hitman', 'gp5', 'pbf', 'ozk', 'hazmat', 'zombie', 'shadow', 'coolshades', 'scientist', 'beekeeper'];

/** Resolve the full look of an outfit for a given seed (colour variations are seeded). */
export function resolveLook(id, seed) {
  const A0 = ARCH_BY_ID[id] || ARCHETYPES[0];
  const r = seededRandom(seed * 7919 + (A0.of || id).length * 131);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const L = {
    id: A0.id, skin: KODII_SKIN, neck: KODII_NECK, face: 'smile', shirt: '#111113', sleeves: 'short', pants: '#1f9e1f', legs: 'shorts',
    shoes: null, gloves: null, headTilt: 0.06, behavior: null, ...A0.look,
  };
  if (A0.vary) A0.vary(L, pick);
  L.voice = L.silent ? null : { type: L.behavior === 'zombie' ? 'z' : L.female ? 'f' : 'm', rate: 0.90 + r() * 0.2 };
  return L;
}

/** Colours used for the first-person viewmodel arms of a given player model. */
export function getArchetypeLook(id) {
  const L = resolveLook(id, 3);
  return {
    skin: L.skin,
    sleeve: L.armC || (L.sleeves === 'long' ? L.shirt : null),
    sleeveTex: null,
    glove: L.gloves || null,
    cuff: null,
    shortSleeve: L.sleeves === 'short' ? L.shirt : null,
  };
}

const _built = new Map();
/** Let go of the bodies kept for reuse; one that is still worn is uploaded again by itself. */
export function freeBuilt() { for (const set of _built.values()) for (const g of Object.values(set)) if (g) g.dispose(); _built.clear(); }

/** Per-vertex detail layer for a merged body part. */
function withDetail(geo, items) {
  const D = new Float32Array(geo.attributes.position.count);
  let o = 0;
  for (const it of items) {
    const n = it.geo.index ? it.geo.index.count : it.geo.attributes.position.count;
    D.fill(it.dtl === undefined ? DETAIL.fabric : it.dtl, o, o + n);
    o += n;
  }
  geo.setAttribute('dtl', new THREE.BufferAttribute(D, 1));
  return geo;
}
function bodyMaterial() { return addDetail(CHAR_MAT); }

/** The same outfit in other colours: everything that has the colour of the shirt (or trousers) changes with it. */
function dyed(L, dye) { if (!dye) return L; for (const [k, c] of [['shirt', dye[0]], ['pants', dye[1]]]) { const was = L[k]; if (!c || !was) continue; for (const q of Object.keys(L)) if (L[q] === was && q !== 'skin' && q !== 'neck' && q !== 'hairC') L[q] = c; } return L; }
export function buildCharacter(id, seed = 1, dye = null) {
  const L = dyed(resolveLook(id, seed), dye);
  const def = ARCH_BY_ID[id] || ARCHETYPES[0];
  const b = new Builder(L);
  buildBody(b, L);
  if (def.fn) def.fn(b, L);
  return assemble(b, L, id, `${id}|${seed}|${dye || ''}`);
}
/** Somebody put together by hand. d: { who, seed, plain: without the outfit's own extras, look: single colours and cuts, wear: outfit words, face: 'none' leaves room for another one } */
/** A picture of your own as cloth: key goes into shirtTex or pantsTex. */
export function putCloth(key, img) {
  if (!img || (_cache.get(key) && _cache.get(key).userData.of === img)) return; const c = makeCanvas(512, 1024), g = c.getContext('2d'), k = Math.max(512 / img.width, 1024 / img.height), w = img.width * k, h = img.height * k; g.drawImage(img, (512 - w) / 2, (1024 - h) / 2, w, h); const m = new THREE.MeshStandardMaterial({ map: canvasTexture(c, { repeat: false }), roughness: 0.9 }); m.userData.layer = DETAIL.fabric; m.userData.of = img; addDetail(m, m.userData.layer); _cache.set(key, m);
}
export function buildCustom(d) {
  const id = ARCH_BY_ID[d.who] && isUnlocked(d.who) ? d.who : 'kodii', def = ARCH_BY_ID[id], L = resolveLook(id, d.seed || 1), k = d.look || {}; const dye = [k.shirt, k.pants]; dyed(L, dye); for (const q of Object.keys(k)) if (k[q] !== undefined && k[q] !== null) L[q] = k[q] === '' ? null : k[q]; if (k.skin) L.neck = darker(k.skin, 0.93); if (d.face) L.face = 'none'; if (k.shirt) { L.shirtTex = k.shirtTex || null; L.allTex = null; } if (k.pants) L.pantsTex = k.pantsTex || null; L.under ||= '#e6e2d6';
  const b = new Builder(L); buildBody(b, L); if (def.fn && !d.plain) def.fn(b, L); if (d.wear && d.wear.length) try { CROWD.wear(b, L, d.wear.join(';')); } catch (e) { console.warn('wear', e); } return assemble(b, L, id, null);
}
function assemble(b, L, id, geoKey) {
  const root = new THREE.Group();
  root.name = `npc-${id}`;
  const parts = {};
  let cached = geoKey && _built.get(geoKey);
  if (!cached) {
    cached = {};
    for (const n of PART_NAMES) cached[n] = !b.p[n].solid.length ? null : npcPartsReady() ? mergePieces(b.p[n].solid) : withDetail(mergeGeometries(b.p[n].solid), b.p[n].solid);
    if (_built.size > 48) _built.clear();
    if (geoKey) _built.set(geoKey, cached);
  }
  for (const n of PART_NAMES) {
    const g = new THREE.Group();
    g.name = n;
    if (n.startsWith('thigh') || n.startsWith('upperArm')) g.rotation.order = 'ZXY';
    if (n === 'head') g.rotation.order = 'YXZ';
    if (cached[n]) {
      const m = new THREE.Mesh(cached[n], bodyMaterial()); m.userData.own = !geoKey;
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    for (const m of b.p[n].meshes) { m.castShadow = !m.userData.clear; m.receiveShadow = true; g.add(m); }
    parts[n] = g;
  }
  for (const n of PART_NAMES) {
    const P = PARTS[n];
    const g = parts[n];
    if (P.parent) {
      const pp = PARTS[P.parent].pivot;
      g.position.set(P.pivot[0] - pp[0], P.pivot[1] - pp[1], P.pivot[2] - pp[2]);
      parts[P.parent].add(g);
    } else {
      g.position.set(...P.pivot);
      root.add(g);
    }
  }
  if (L.headTilt) parts.head.rotation.z = L.headTilt;
  if (L.behavior === 'tpose') {
    parts.upperArmL.rotation.z = Math.PI / 2;
    parts.upperArmR.rotation.z = -Math.PI / 2;
  }
  return { root, parts, look: L };
}

/** One person as a single light mesh for a crowd: every body part merged, with the number of its part on each vertex. Null when an outfit needs more than vertex colours. */
export function crowdLook(id, seed, strict = true) {
  const L = resolveLook(id, seed), def = ARCH_BY_ID[id]; if (!def || !npcPartsReady()) return null;
  const b = new Builder(L); buildBody(b, L); if (def.fn) def.fn(b, L); const parts = [], used = new Set(); let face = null, nv = 0, ni = 0;
  PART_NAMES.forEach((n, k) => { const q = b.p[n]; for (const m of q.meshes) { if (m.geometry.type === 'PlaneGeometry') { if (n === 'head') face ||= m; } else if (!m.userData.clear && strict) used.bad = true; } if (!q.solid.length) return; for (const s of q.solid) if (s.piece) used.add(s.piece); if (used.bad) return; const g = mergePieces(q.solid.map((s) => ({ ...s, geo: lowOf(s.geo) }))); parts.push([k, g]); nv += g.attributes.position.count; ni += g.index.count; });
  if (used.bad) return null; const P = new Float32Array(nv * 3), N = new Int16Array(nv * 3), C = new Uint16Array(nv * 3), D = new Float32Array(nv), W = new Float32Array(nv), X = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let o = 0, q = 0;
  for (const [k, g] of parts) { const A = g.attributes, n = A.position.count; P.set(A.position.array, o * 3); N.set(A.normal.array, o * 3); C.set(A.color.array, o * 3); D.set(A.dtl.array, o); W.fill(k, o, o + n); const I = g.index.array; for (let i = 0; i < I.length; i++) X[q++] = I[i] + o; o += n; g.dispose(); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3, true)); geo.setAttribute('dtl', new THREE.BufferAttribute(D, 1)); geo.setAttribute('part', new THREE.BufferAttribute(W, 1));
  // which corners have the colour of the shirt (1) or the trousers (2), and how dark the baked shade is there
  const F = new Float32Array(nv), cs = new THREE.Color(L.shirt), cp = new THREE.Color(L.pants), like = (c, r, g, b) => { const m = Math.max(c.r, c.g, c.b); if (m < 0.012) return 0; const k = Math.max(r, g, b) / m; return k > 0.12 && k < 1.06 && Math.abs(r - c.r * k) + Math.abs(g - c.g * k) + Math.abs(b - c.b * k) < 0.02 + 0.03 * m ? Math.min(0.99, k) : 0; };
  for (let i = 0; i < nv; i++) { const r = C[i * 3] / 65535, g = C[i * 3 + 1] / 65535, b = C[i * 3 + 2] / 65535; let k = W[i] === 1 ? 0 : like(cs, r, g, b); if (k) F[i] = 1 + k; else if (W[i] !== 1 && (k = like(cp, r, g, b))) F[i] = 2 + k; } geo.setAttribute('cloth', new THREE.BufferAttribute(F, 1)); geo.setIndex(new THREE.BufferAttribute(X, 1));
  return { id, seed, look: L, geo, tris: ni / 3, used, face: face && face.material.map ? face.material.map.image : null, col: [L.shirt, L.pants, L.skin, L.hairC || '#2a1c12', L.shoes || '#17181c'] };
}
export { bodyMaterial };
