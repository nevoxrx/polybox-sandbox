// workbench.js - interactive blue cutting-mat bench where the open-bolt SMG is assembled by
// dragging each part into the cradle and seating / turning every fastener screw.
import * as THREE from 'three';
import { makeCanvas, canvasTexture, roundedBox, rand, clamp, smooth } from './map.js';
import { buildSMGParts, SMG_PART_ORDER, SMG_PART_INFO, SMG_SCREWS, makeScrew } from './weapons.js';

function matCanvas() {
  const W = 2048, H = Math.round(2048 * (0.6 / 0.9));
  const pxcm = W / 90;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#1d63b8';
  g.fillRect(0, 0, W, H);
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 7;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const m = 2 * pxcm; // margin
  g.strokeStyle = 'rgba(200,225,255,0.18)';
  g.lineWidth = 1;
  for (let x = m; x <= W - m + 1; x += pxcm / 2) { g.beginPath(); g.moveTo(x, m); g.lineTo(x, H - m); g.stroke(); }
  for (let y = m; y <= H - m + 1; y += pxcm / 2) { g.beginPath(); g.moveTo(m, y); g.lineTo(W - m, y); g.stroke(); }
  g.strokeStyle = 'rgba(220,236,255,0.42)';
  for (let x = m, i = 0; x <= W - m + 1; x += pxcm, i++) { g.lineWidth = i % 10 === 0 ? 2.6 : i % 5 === 0 ? 1.8 : 1.1; g.beginPath(); g.moveTo(x, m); g.lineTo(x, H - m); g.stroke(); }
  for (let y = m, i = 0; y <= H - m + 1; y += pxcm, i++) { g.lineWidth = i % 10 === 0 ? 2.6 : i % 5 === 0 ? 1.8 : 1.1; g.beginPath(); g.moveTo(m, y); g.lineTo(W - m, y); g.stroke(); }
  g.fillStyle = 'rgba(230,240,255,0.8)';
  g.font = `600 ${Math.round(pxcm * 0.62)}px Arial, Helvetica, sans-serif`;
  g.textAlign = 'center';
  for (let i = 0; i <= 86; i += 2) {
    g.fillText(String(i), m + i * pxcm, m - pxcm * 0.45);
    g.fillText(String(i), m + i * pxcm, H - m + pxcm * 1.05);
  }
  g.textAlign = 'right';
  for (let i = 0; i <= 56; i += 2) {
    g.fillText(String(i), m - pxcm * 0.35, m + i * pxcm + pxcm * 0.22);
  }
  // angle guides
  g.strokeStyle = 'rgba(220,236,255,0.32)';
  g.lineWidth = 1.6;
  for (const deg of [30, 45, 60]) {
    const a = deg * Math.PI / 180;
    g.beginPath(); g.moveTo(W - m, H - m); g.lineTo(W - m - Math.cos(a) * W, H - m - Math.sin(a) * W); g.stroke();
  }
  for (const r of [5, 10, 15]) { g.beginPath(); g.arc(W - m, H - m, r * pxcm, Math.PI, Math.PI * 1.5); g.stroke(); }
  g.fillStyle = 'rgba(230,240,255,0.55)';
  g.textAlign = 'left';
  g.font = `600 ${Math.round(pxcm * 0.7)}px Arial, Helvetica, sans-serif`;
  g.fillText('SELF-HEALING CUTTING MAT   A1   METRIC (cm)', m + pxcm, H - m - pxcm * 0.6);
  for (const deg of [30, 45, 60]) {
    const a = deg * Math.PI / 180;
    g.fillText(`${deg}°`, W - m - Math.cos(a) * pxcm * 17, H - m - Math.sin(a) * pxcm * 17);
  }
  return c;
}

function woodTableCanvas() {
  const c = makeCanvas(1024, 512);
  const g = c.getContext('2d');
  g.fillStyle = '#4a3020';
  g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 6; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,220,180,0.03)' : 'rgba(0,0,0,0.06)';
    g.fillRect(0, i * 86, 1024, 84);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, i * 86 + 84, 1024, 2);
  }
  for (let i = 0; i < 160; i++) {
    const y = Math.random() * 512;
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? '30,15,5' : '120,80,50'},${rand(0.08, 0.25).toFixed(2)})`;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(300, y + rand(-6, 6), 700, y + rand(-6, 6), 1024, y + rand(-4, 4)); g.stroke();
  }
  return c;
}

const ASM_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

export class Workbench {
  constructor(game, { onComplete, onCancel }) {
    this.game = game;
    this.onComplete = onComplete;
    this.onCancel = onCancel;
    this.active = false;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#14171c');
    scene.environment = game.envMap;
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.02, 20);
    this.camDist = 1;
    scene.add(new THREE.HemisphereLight('#dfe8ff', '#3a2a1e', 0.9));
    const key = new THREE.SpotLight('#fff1dc', 18, 4, 0.75, 0.55, 1.2);
    key.position.set(-0.55, 1.35, 0.55);
    key.target.position.set(0, 0, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0002;
    key.shadow.camera.near = 0.3;
    key.shadow.camera.far = 3;
    scene.add(key, key.target);
    const fill = new THREE.DirectionalLight('#9fc0ff', 0.6);
    fill.position.set(0.8, 0.6, -0.4);
    scene.add(fill);
    const table = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 1.5), new THREE.MeshStandardMaterial({ map: canvasTexture(woodTableCanvas()), roughness: 0.7 }));
    table.position.y = -0.033;
    table.receiveShadow = true;
    scene.add(table);
    const matTex = canvasTexture(matCanvas(), { repeat: false, aniso: game.renderer.capabilities.getMaxAnisotropy() });
    const mat = new THREE.Mesh(roundedBox(0.9, 0.003, 0.6, 0.0012), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62 }));
    const top = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.6 }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.0002;
    top.receiveShadow = true;
    mat.material.color.set('#1a5aa8');
    mat.position.y = -0.0015;
    mat.receiveShadow = true;
    scene.add(mat, top);
    // screw tray
    const tray = new THREE.Mesh(roundedBox(0.16, 0.012, 0.05, 0.004), new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.5, metalness: 0.4 }));
    tray.position.set(0.34, 0.006, -0.245);
    tray.receiveShadow = true;
    tray.castShadow = true;
    scene.add(tray);
    this.trayTop = 0.012;
    this.asmPos = new THREE.Vector3(0.03, 0.02, -0.07);
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05);
    this.items = [];
    this.labels = new Map();
    this.buildUI();
    this.bindPointer();
  }

  buildUI() {
    this.el = document.getElementById('bench');
    this.listEl = document.getElementById('bench-list');
    this.hintEl = document.getElementById('bench-hint');
    this.progEl = document.getElementById('bench-progress');
    this.equipBtn = document.getElementById('bench-equip');
    this.labelLayer = document.getElementById('bench-labels');
    document.getElementById('bench-reset').addEventListener('click', () => { this.layout(); this.game.audio.ui(); });
    document.getElementById('bench-cancel').addEventListener('click', () => this.close(false));
    this.equipBtn.addEventListener('click', () => { if (this.isComplete()) this.close(true); });
  }

  bindPointer() {
    const el = this.game.renderer.domElement;
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMove(e));
    el.addEventListener('pointerup', (e) => this.onUp(e));
    el.addEventListener('pointercancel', (e) => this.onUp(e));
    el.addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.camDist = clamp(this.camDist * (e.deltaY > 0 ? 1.08 : 0.92), 0.4, 1.25);
    }, { passive: false });
  }

  clearScene() {
    for (const it of this.items) {
      this.scene.remove(it.carrier);
      if (it.ghost) this.scene.remove(it.ghost);
      if (it.hole) this.scene.remove(it.hole);
      if (it.pick) this.scene.remove(it.pick);
    }
    this.items = [];
    this.labelLayer.innerHTML = '';
    this.labels.clear();
  }

  layout() {
    this.clearScene();
    const parts = buildSMGParts();
    const spots = {
      receiver: [-0.13, -0.235], sight: [0.12, -0.235], stock: [-0.27, 0.215], grip: [-0.04, 0.2], magazine: [0.1, 0.17], barrel: [0.3, 0.215],
    };
    let asmY = 0;
    const info = {};
    for (const n of SMG_PART_ORDER) {
      const p = parts[n];
      const carrier = new THREE.Group();
      carrier.quaternion.copy(ASM_Q);
      carrier.add(p);
      carrier.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(carrier);
      info[n] = { box, center: box.getCenter(new THREE.Vector3()) };
      asmY = Math.max(asmY, -box.min.y);
      p.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const it = { kind: 'part', name: n, carrier, placed: false, rest: new THREE.Vector3(), anim: null };
      const [sx, sz] = spots[n];
      it.rest.set(sx - info[n].center.x, -box.min.y + 0.0005, sz - info[n].center.z);
      carrier.position.copy(it.rest);
      this.scene.add(carrier);
      // ghost (assembly target preview)
      const ghost = p.clone(true);
      const gm = new THREE.MeshBasicMaterial({ color: '#46e08a', transparent: true, opacity: 0.28, depthWrite: false });
      ghost.traverse((o) => { if (o.isMesh) o.material = gm; });
      it.ghostMat = gm;
      it.ghost = new THREE.Group();
      it.ghost.quaternion.copy(ASM_Q);
      it.ghost.add(ghost);
      it.ghost.visible = false;
      this.scene.add(it.ghost);
      this.items.push(it);
      this.addLabel(it, SMG_PART_INFO[n].label);
    }
    this.asmPos.y = asmY + 0.0005;
    for (const it of this.items) it.ghost.position.copy(this.asmPos);
    // screws
    SMG_SCREWS.forEach((s, i) => {
      const sc = makeScrew();
      sc.scale.setScalar(1.45);
      sc.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      const carrier = new THREE.Group();
      carrier.quaternion.copy(ASM_Q);
      carrier.add(sc);
      const rest = new THREE.Vector3(0.288 + i * 0.026, this.trayTop + 0.0175, -0.245);
      carrier.position.copy(rest);
      this.scene.add(carrier);
      const target = new THREE.Vector3(...s.pos).applyQuaternion(ASM_Q).add(this.asmPos);
      const hole = new THREE.Mesh(new THREE.RingGeometry(0.0042, 0.0085, 24), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.85, depthWrite: false }));
      hole.rotation.x = -Math.PI / 2;
      hole.position.copy(target).add(new THREE.Vector3(0, 0.0012, 0));
      hole.visible = false;
      this.scene.add(hole);
      const pick = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
      carrier.add(pick);
      const it = { kind: 'screw', name: s.id, part: s.part, carrier, screw: sc, rest, target, hole, state: 'loose', turns: 0, spin: 0, spinTarget: 0, anim: null };
      this.items.push(it);
    });
    this.addLabel({ carrier: { position: new THREE.Vector3(0.34, 0.03, -0.27) }, kind: 'tray', placed: false }, 'Fastener Screws');
    this.drag = null;
    this.refreshUI();
  }

  addLabel(it, text) {
    const d = document.createElement('div');
    d.className = 'bench-label';
    d.textContent = text;
    this.labelLayer.appendChild(d);
    this.labels.set(it, d);
  }

  partItem(n) { return this.items.find((i) => i.kind === 'part' && i.name === n); }
  canPlace(it) {
    if (it.kind === 'part') return SMG_PART_INFO[it.name].needs.every((n) => this.partItem(n).placed);
    return this.partItem(it.part).placed;
  }
  isComplete() {
    return this.items.every((i) => (i.kind === 'part' ? i.placed : i.state === 'tight'));
  }

  refreshUI() {
    const parts = this.items.filter((i) => i.kind === 'part');
    const screws = this.items.filter((i) => i.kind === 'screw');
    const tight = screws.filter((s) => s.state === 'tight').length;
    const check = '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const dot = '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
    this.listEl.innerHTML = parts.map((p) => {
      const ready = this.canPlace(p);
      return `<li class="${p.placed ? 'done' : ready ? '' : 'locked'}">${p.placed ? check : dot}<span>${SMG_PART_INFO[p.name].label}</span>${!p.placed && !ready ? '<em>needs ' + SMG_PART_INFO[p.name].needs.filter((n) => !this.partItem(n).placed).join(', ') + '</em>' : ''}</li>`;
    }).join('') + `<li class="${tight === screws.length ? 'done' : ''}">${tight === screws.length ? check : dot}<span>Fastener Screws / Pins</span><em>${tight}/${screws.length} tight</em></li>`;
    const total = parts.length + screws.length;
    const done = parts.filter((p) => p.placed).length + tight;
    this.progEl.style.width = `${(done / total) * 100}%`;
    const complete = this.isComplete();
    this.equipBtn.disabled = !complete;
    if (complete) this.hintEl.textContent = 'Assembly locked. Equip the SMG to take it to the range.';
    else if (!this.partItem('receiver').placed) this.hintEl.textContent = 'Drag the blued-steel receiver into the green cradle outline to begin.';
    else if (parts.some((p) => !p.placed)) this.hintEl.textContent = 'Drag each part onto its ghost outline. Parts snap when close.';
    else if (screws.some((s) => s.state === 'loose')) this.hintEl.textContent = 'Drag screws from the tray into the glowing holes.';
    else this.hintEl.textContent = 'Click or drag in a circle on each seated screw to turn it until tight.';
  }

  open() {
    this.active = true;
    this.el.classList.add('show');
    this.layout();
    this.resize(this.game.renderer.domElement.clientWidth / Math.max(1, this.game.renderer.domElement.clientHeight));
  }
  close(complete) {
    this.active = false;
    this.el.classList.remove('show');
    this.drag = null;
    this.clearScene();
    if (complete) this.onComplete(); else this.onCancel();
  }

  setPointer(e) {
    const r = this.game.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  pickItem() {
    const objs = [];
    for (const it of this.items) {
      if (it.anim) continue;
      if (it.kind === 'part' && it.placed) continue;
      if (it.kind === 'screw' && it.state === 'tight') continue;
      objs.push(it.carrier);
    }
    const hits = this.raycaster.intersectObjects(objs, true);
    // prefer screws when overlapping
    let best = null;
    for (const h of hits) {
      const it = this.items.find((i) => { let o = h.object; while (o) { if (o === i.carrier) return true; o = o.parent; } return false; });
      if (!it) continue;
      if (!best || (it.kind === 'screw' && best.kind !== 'screw')) best = it;
      if (best.kind === 'screw') break;
    }
    return best;
  }

  onDown(e) {
    if (!this.active) return;
    this.setPointer(e);
    const it = this.pickItem();
    if (!it) return;
    e.preventDefault();
    this.game.renderer.domElement.setPointerCapture?.(e.pointerId);
    this.game.audio.ui();
    if (it.kind === 'screw' && it.state === 'seated') {
      const sp = it.carrier.position.clone().project(this.camera);
      this.drag = { it, mode: 'turn', cx: sp.x, cy: sp.y, a0: Math.atan2(this.pointer.y - sp.y, this.pointer.x - sp.x), acc: 0, moved: 0 };
      return;
    }
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, hit)) return;
    this.drag = { it, mode: 'move', off: hit.sub(it.carrier.position).setY(0) };
    if (it.kind === 'part') { it.ghost.visible = true; }
    else if (this.canPlace(it)) it.hole.visible = true;
  }

  onMove(e) {
    if (!this.active || !this.drag) return;
    this.setPointer(e);
    const d = this.drag;
    if (d.mode === 'turn') {
      const a = Math.atan2(this.pointer.y - d.cy, this.pointer.x - d.cx);
      let da = a - d.a0;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      d.a0 = a;
      d.acc -= da;
      d.moved += Math.abs(da);
      while (d.acc >= Math.PI / 2) { d.acc -= Math.PI / 2; this.turnScrew(d.it); }
      while (d.acc <= -Math.PI / 2) { d.acc += Math.PI / 2; }
      return;
    }
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, hit)) return;
    const it = d.it;
    it.carrier.position.x = clamp(hit.x - d.off.x, -0.5, 0.5);
    it.carrier.position.z = clamp(hit.z - d.off.z, -0.34, 0.34);
    const ok = this.canPlace(it);
    if (it.kind === 'part') {
      const near = Math.hypot(it.carrier.position.x - this.asmPos.x, it.carrier.position.z - this.asmPos.z) < 0.06;
      it.ghostMat.color.set(ok ? (near ? '#8dffb8' : '#46e08a') : '#ff5a4f');
      it.ghostMat.opacity = near ? 0.45 : 0.25;
    }
  }

  onUp() {
    if (!this.active || !this.drag) return;
    const d = this.drag;
    this.drag = null;
    const it = d.it;
    if (d.mode === 'turn') {
      if (d.moved < 0.3) this.turnScrew(it);
      return;
    }
    if (it.kind === 'part') {
      it.ghost.visible = false;
      const near = Math.hypot(it.carrier.position.x - this.asmPos.x, it.carrier.position.z - this.asmPos.z) < 0.07;
      if (near && this.canPlace(it)) {
        it.placed = true;
        it.anim = { from: it.carrier.position.clone(), to: this.asmPos.clone(), t: 0, dur: 0.18 };
        this.game.audio.benchSnap();
        for (const s of this.items) if (s.kind === 'screw' && s.part === it.name && s.state === 'loose') s.hole.visible = true;
      } else {
        if (near) this.flashHint(`Fit the ${SMG_PART_INFO[it.name].needs.filter((n) => !this.partItem(n).placed).join(' and ')} first.`);
        it.anim = { from: it.carrier.position.clone(), to: new THREE.Vector3(it.carrier.position.x, it.rest.y, it.carrier.position.z), t: 0, dur: 0.15 };
      }
    } else {
      const dist = Math.hypot(it.carrier.position.x - it.target.x, it.carrier.position.z - it.target.z);
      if (dist < 0.035 && this.canPlace(it)) {
        it.state = 'seated';
        it.hole.visible = false;
        it.seatPos = it.target.clone().add(new THREE.Vector3(0, 0.0075, 0));
        it.anim = { from: it.carrier.position.clone(), to: it.seatPos.clone(), t: 0, dur: 0.14 };
        this.game.audio.benchScrew(0);
      } else {
        if (dist < 0.05 && !this.canPlace(it)) this.flashHint('Mount that part before fastening its screw.');
        it.anim = { from: it.carrier.position.clone(), to: it.rest.clone(), t: 0, dur: 0.22 };
      }
      for (const s of this.items) if (s.kind === 'screw' && s.state === 'loose') s.hole.visible = this.canPlace(s);
    }
    this.refreshUI();
  }

  turnScrew(it) {
    if (it.state !== 'seated') return;
    it.turns++;
    it.spinTarget += Math.PI / 2;
    this.game.audio.benchScrew(it.turns);
    if (it.turns >= 4) {
      it.state = 'tight';
      this.game.audio.benchSnap(true);
      this.refreshUI();
    }
  }

  flashHint(t) {
    this.hintEl.textContent = t;
    this.hintEl.classList.add('warn');
    clearTimeout(this._ht);
    this._ht = setTimeout(() => { this.hintEl.classList.remove('warn'); this.refreshUI(); }, 1800);
  }

  update(dt, time) {
    if (!this.active) return;
    // frame the whole working area, then apply the user's wheel zoom on top
    const d = this.camDist * (this.fitDist || 1) / 0.81;
    const cx = this.camera.aspect > 1.2 ? -0.05 : 0.02;
    this.camera.position.set(cx + Math.sin(time * 0.2) * 0.008, 0.68 * d, 0.44 * d - 0.01);
    this.camera.lookAt(cx, 0, -0.01);
    for (const it of this.items) {
      if (it.anim) {
        it.anim.t += dt;
        const k = smooth(it.anim.t / it.anim.dur);
        it.carrier.position.lerpVectors(it.anim.from, it.anim.to, k);
        if (k >= 1) it.anim = null;
      } else if (this.drag && this.drag.it === it && this.drag.mode === 'move') {
        const lift = it.kind === 'part' ? it.rest.y + 0.035 : it.rest.y + 0.02;
        it.carrier.position.y += (lift - it.carrier.position.y) * Math.min(1, dt * 14);
      }
      if (it.kind === 'screw') {
        it.spin += (it.spinTarget - it.spin) * Math.min(1, dt * 16);
        it.screw.rotation.z = it.spin;
        if (it.state !== 'loose' && !it.anim) {
          const sink = Math.min(1, it.spin / (Math.PI * 2));
          it.carrier.position.copy(it.target).add(new THREE.Vector3(0, 0.0075 * (1 - sink), 0));
        }
        if (it.hole.visible) it.hole.material.opacity = 0.55 + Math.sin(time * 6) * 0.35;
      }
    }
    // labels
    const r = this.game.renderer.domElement.getBoundingClientRect();
    for (const [it, el] of this.labels) {
      const hide = (it.kind === 'part' && it.placed) || (this.drag && this.drag.it === it);
      if (hide) { el.style.display = 'none'; continue; }
      let p;
      if (it.kind === 'tray') p = it.carrier.position.clone();
      else {
        const box = new THREE.Box3().setFromObject(it.carrier);
        p = box.getCenter(new THREE.Vector3());
        p.z = box.max.z + 0.012;
      }
      p.project(this.camera);
      el.style.display = 'block';
      el.style.transform = `translate(${((p.x + 1) / 2) * r.width}px, ${((1 - p.y) / 2) * r.height}px) translate(-50%, 0)`;
    }
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 50 : 36;
    this.camera.updateProjectionMatrix();
    const tv = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const th = tv * aspect;
    // half extents of the parts layout (0.86 m wide, ~0.33 m projected depth) plus breathing room
    this.fitDist = Math.max(0.47 / th, 0.33 / tv);
  }

  render(renderer) {
    renderer.render(this.scene, this.camera);
  }
}
