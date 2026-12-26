// snow.js - a layer of real snow: it has depth, and everything that touches it presses it down. Boots, falling bodies, props, wheels,
// blasts and blood are stamped into two height pictures that travel with the viewer, a fine one close by and a coarse one further out.
import * as THREE from 'three';
import { clamp, rand } from './map.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), S = 12, CELL = 8, TAU = Math.PI * 2;
/** What a stamp looks like. */
export const BOOT = 0, BOWL = 1, BOX = 2, BLOOD = 3, SOOT = 4, CRATER = 5, RUT = 6, SKI = 7;

const STAMP = /* glsl */`
precision highp float; varying vec2 vP; varying vec2 vW; varying vec4 vA; varying vec4 vB; varying float vK;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float el(vec2 p, vec2 c, vec2 r){ vec2 q=(p-c)/r; float l=length(q); return (l-1.)*min(r.x,r.y)*(l>.001?1.:1.); }
void main(){
  vec2 h=vA.xy; float dep=vA.z, rim=vA.w, n=vn(vW*37.)*.6+vn(vW*91.)*.4, big=vn(vW*9.); vec4 o=vec4(0.); float d, m, k=vK;
  if(k<.5){ vec2 p=vP/vec2(abs(h.x),h.y); p.x*=sign(h.x); float s=abs(h.x), l=h.y; vec2 q=vec2(p.x*s,p.y*l);
    d=min(el(q,vec2(-.05*s,.40*l),vec2(.98*s,.60*l)), el(q,vec2(.04*s,-.64*l),vec2(.74*s,.36*l))); vec2 b=abs(q-vec2(.04*s,-.25*l))-vec2(.50*s,.34*l); d=min(d,max(b.x,b.y)); d+=(n-.5)*.010;
    m=1.-smoothstep(-.012,.006,d); float tr=smoothstep(.30,.42,abs(fract(p.y*5.2+abs(p.x)*.5)-.5)*1.6)*step(-.98,p.y); tr*=1.-smoothstep(-.30,-.26,p.y)*(1.-smoothstep(-.16,-.12,p.y)); o.r=dep*m*(.80+.20*tr); o.g=rim*smoothstep(-.004,.012,d)*(1.-smoothstep(.014,.055+.03*big,d))*(.45+n); }
  else if(k<1.5){ float r=length(vP/h); d=(r-1.)*min(h.x,h.y)+(n-.5)*.02*min(1.,min(h.x,h.y)*8.); m=1.-smoothstep(-.35*min(h.x,h.y),.004,d); o.r=dep*m; o.g=rim*smoothstep(-.01,.015,d)*(1.-smoothstep(.02,.05+min(h.x,h.y)*.35,d))*(.35+n); }
  else if(k<2.5){ vec2 b=abs(vP)-h+.02; d=length(max(b,0.))+min(max(b.x,b.y),0.)-.02+(n-.5)*.012; m=1.-smoothstep(-.012,.008,d); o.r=dep*m; o.g=rim*smoothstep(-.004,.014,d)*(1.-smoothstep(.02,.09+.04*big,d))*(.3+n); }
  else if(k<3.5){ float r=length(vP/h), a=atan(vP.y,vP.x), sp=vn(vec2(a*2.2+vB.w*9.,vB.w*31.))*.5+vn(vec2(a*6.+vB.w*5.,vB.w*17.))*.3; float t=r+(n-.5)*.35+sp*.75-.25; m=1.-smoothstep(.35,.95,t); o.b=vB.x*max(m, step(.80,vn(vW*70.))*(1.-smoothstep(.8,1.,r))*.8); o.r=dep*m*.5; }
  else if(k<4.5){ float r=length(vP/h)+(big-.5)*.5+(n-.5)*.3; m=1.-smoothstep(.2,1.,r); o.a=vB.y*m; o.r=dep*m; }
  else if(k<5.5){ float r=length(vP/h), a=atan(vP.y,vP.x), ray=vn(vec2(a*5.,vB.w*7.)); r*=1.+(big-.5)*.30; float w=r*2.2; m=1.-smoothstep(.55,1.,w); o.r=dep*m; o.g=rim*smoothstep(.72,1.02,w)*(1.-smoothstep(1.05,1.75+ray*.35,w))*(.5+n); o.a=vB.y*(1.-smoothstep(.35,1.5+ray*.7,w+(n-.5)*.5)); }
  else if(k<6.5){ vec2 b=abs(vP)-h; d=b.x+(n-.5)*.012; float al=vP.y+vB.w, lug=smoothstep(.28,.42,abs(fract(al*7.+abs(vP.x/h.x)*.6*sign(vP.x))-.5)*1.5)*step(.10,abs(vP.x/h.x)); m=(1.-smoothstep(-.014,.006,d))*step(b.y,.05); o.r=dep*m*(.84+.16*lug); o.g=rim*smoothstep(-.004,.014,d)*(1.-smoothstep(.03,.10+.05*big,d))*(.3+n)*step(b.y,.05); }
  else { vec2 b=abs(vP)-h; d=b.x+(n-.5)*.006; m=(1.-smoothstep(-.01,.004,d))*step(b.y,.04); o.r=dep*m; o.g=rim*.7*smoothstep(0.,.01,d)*(1.-smoothstep(.012,.05,d))*step(b.y,.04); }
  gl_FragColor=clamp(o,0.,1.);
}`;

/** Four taps of a smoothed picture: no steps between texels when seen from close by. */
const READ = /* glsl */`
uniform sampler2D uF0, uF1, uB, uG; uniform vec4 uW; uniform vec4 uA; uniform vec4 uMid; uniform float uT, uDep;
vec2 sm(vec2 p, float n){ p=p*n+.5; vec2 i=floor(p), f=p-i; f=f*f*f*(f*(f*6.-15.)+10.); return (i+f-.5)/n; }
float wn(vec2 w){ vec2 d=abs(w-uMid.xy); return 1.-smoothstep(uW.x*.36,uW.x*.46,max(d.x,d.y)); }
float wf(vec2 w){ vec2 d=abs(w-uMid.zw); return 1.-smoothstep(uW.z*.36,uW.z*.47,max(d.x,d.y)); }
vec2 gnd(vec2 w){ return texture2D(uB,(w-uA.xy)*uA.zw).rg; }
`;

export class Snow {
  constructor(game) { this.g = game; this.on = false; this.N = game.isMobile ? 7000 : 20000; this.a = null; }
  /** What a map asks for. o: { area: [x0, x1, z0, z1], depth(x, z), ground(x, z), cell, fill: minutes until fresh snow has closed a print, color } */
  lay(o) {
    this.off(); const g = this.g, m = g.isMobile, [x0, x1, z0, z1] = o.area, c = this.cell = o.cell || 0.5, nx = Math.max(4, Math.ceil((x1 - x0) / c)), nz = Math.max(4, Math.ceil((z1 - z0) / c)); this.o = o; this.x0 = x0; this.z0 = z0; this.nx = nx; this.nz = nz; const B = this.B = new Float32Array(nx * nz * 2);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + (i + 0.5) * c, z = z0 + (j + 0.5) * c, k = (j * nx + i) * 2; B[k] = o.ground ? o.ground(x, z) : 0; B[k + 1] = Math.max(0, o.depth(x, z)); }
    const H = new Uint16Array(B.length); for (let i = 0; i < B.length; i++) H[i] = THREE.DataUtils.toHalfFloat(B[i]); const t = this.base = new THREE.DataTexture(H, nx, nz, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    if (!this.a) this.make(m); this.data.fill(0); this.at_ = this.used = 0; this.cells = new Map(); this.fresh = []; this.T = new WeakMap(); this.fields.forEach((f) => { f.x = f.z = null; }); this.fillT = 0; this.per = (o.fill || 20) * 60; this.time = 0;
    this.U.uB.value = t; this.U.uA.value.set(x0, z0, 1 / (nx * c), 1 / (nz * c)); this.U.uCol.value.set(o.color || '#e3e9f0'); this.U.uDep.value = o.deep || 0.16; g.map.land.add(this.mesh); this.mesh.visible = true; this.on = true; g.map.snow = this; return this;
  }
  off() { if (!this.on) return; this.on = false; this.mesh.removeFromParent(); this.base.dispose(); this.base = this.B = null; this.cells = null; if (this.g.map.snow === this) this.g.map.snow = null; }

  make(mob) {
    this.a = true; const N = this.N; this.data = new Float32Array(N * S); this.cap = mob ? 1024 : 3000; const rt = (n) => { const r = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, stencilBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false }); r.texture.colorSpace = THREE.NoColorSpace; return r; };
    // [metres across, texels, how far it jumps when the viewer moves on]
    this.fields = (mob ? [[14, 1024, 1.75], [72, 1024, 9]] : [[20, 2048, 2.5], [96, 1536, 12]]).map(([w, n, s]) => ({ w, n, s, rt: rt(n), x: null, z: null }));
    const G = this.qg = new THREE.InstancedBufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); G.setIndex([0, 1, 2, 0, 2, 3]); this.ib = new THREE.InstancedInterleavedBuffer(new Float32Array(this.cap * 16), 16); this.ib.setUsage(THREE.DynamicDrawUsage); ['aM', 'aA', 'aB', 'aC'].forEach((k, i) => G.setAttribute(k, new THREE.InterleavedBufferAttribute(this.ib, 4, i * 4))); G.instanceCount = 0; G.boundingSphere = new THREE.Sphere(V(), 1e9);
    const M = (o) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, ...o });
    this.sm = M({ blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MaxEquation, uniforms: { uS: { value: 1 } }, fragmentShader: STAMP, vertexShader: `attribute vec4 aM, aA, aB, aC; uniform float uS; varying vec2 vP; varying vec2 vW; varying vec4 vA; varying vec4 vB; varying float vK; void main(){ vec2 h=abs(aA.xy); float mg=aC.x; vec2 p=position.xy*(h*(aC.y>4.5&&aC.y<5.5?1.:1.)+mg); vP=p; vA=aA; vB=aB; vK=aC.y; float s=sin(aM.w), c=cos(aM.w); vec2 w=vec2(p.x*c+p.y*s,-p.x*s+p.y*c); vW=aC.zw+w; gl_Position=vec4((aM.xy+w)*uS*2.-1.,0.,1.); }` });
    this.fm = M({ blendEquation: THREE.ReverseSubtractEquation, blendEquationAlpha: THREE.ReverseSubtractEquation, uniforms: { uC: { value: new THREE.Vector4() } }, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform vec4 uC; void main(){ gl_FragColor=uC; }' });
    this.cm = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(0.); }' });
    this.sq = new THREE.Mesh(G, this.sm); const Q = new THREE.PlaneGeometry(2, 2); this.fq = new THREE.Mesh(Q, this.fm); this.cq = new THREE.Mesh(Q, this.cm); this.cam = new THREE.Camera(); for (const e of [this.sq, this.fq, this.cq]) e.frustumCulled = false;
    this.sc = [this.sq, this.fq, this.cq].map((e) => { const s = new THREE.Scene(); s.add(e); return s; });
    const [f0, f1] = this.fields; this.U = { uF0: { value: f0.rt.texture }, uF1: { value: f1.rt.texture }, uB: { value: null }, uG: { value: grain() }, uW: { value: new THREE.Vector4(f0.w, f0.n, f1.w, f1.n) }, uA: { value: new THREE.Vector4() }, uMid: { value: new THREE.Vector4() }, uO: { value: new THREE.Vector2() }, uT: { value: 0 }, uDep: { value: 0.16 }, uCol: { value: new THREE.Color('#eef3f8') } };
    this.mesh = new THREE.Mesh(carpet(mob ? 0.10 : 0.075, mob ? 56 : 96, mob ? 8 : 8), this.mat()); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.name = 'snow'; this.mesh.userData.shared = true; this.mesh.raycast = () => {};
  }
  mat() {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, envMapIntensity: 0.55 }); m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${READ} attribute vec3 aE; uniform vec2 uO; varying vec3 vSw; varying float vSd;
        vec2 prs(vec2 w, float c){ float a=wn(w), b=wf(w)*(1.-smoothstep(.35,.7,c)); vec2 r=vec2(0.); float e=c*.42; if(a>0.){ vec2 u=w/uW.x; float q=e/uW.x; vec4 t=textureLod(uF0,u,0.); r=vec2(max(t.r,max(max(textureLod(uF0,u+vec2(q,0.),0.).r,textureLod(uF0,u-vec2(q,0.),0.).r),max(textureLod(uF0,u+vec2(0.,q),0.).r,textureLod(uF0,u-vec2(0.,q),0.).r))),t.g); } if(a<1.&&b>0.) r=mix(textureLod(uF1,w/uW.z,0.).rg*b,r,a); return r; }
        vec2 hgt(vec2 w, float c){ vec2 g=gnd(w), p=prs(w,c); float wv=(textureLod(uG,w*.021,0.).b-.5)*.45+(textureLod(uG,w*.09,0.).g-.5)*.16; float d=g.y*(1.+wv); return vec2(g.x+d*(1.-p.x)+min(d,.012)*p.x+p.y*(1.-p.x)*min(d*.5,.05), d); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', `vec2 wp=position.xz+uO; vec2 hd; if(abs(aE.x)+abs(aE.y)>0.) hd=.5*(hgt(wp-aE.xy,aE.z)+hgt(wp+aE.xy,aE.z)); else hd=hgt(wp,aE.z); vSd=hd.y; vec3 transformed=vec3(wp.x,hd.x-(hd.y<.004?.12:0.),wp.y); vSw=transformed;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${READ} varying vec3 vSw; varying float vSd; uniform vec3 uCol;
        vec4 fld(vec2 w, float a){ if(a>.99) return texture2D(uF0,sm(w/uW.x,uW.y)); vec4 f=texture2D(uF1,sm(w/uW.z,uW.w))*wf(w); return a<.01?f:mix(f,texture2D(uF0,sm(w/uW.x,uW.y)),a); }
        float hh(vec4 f, float d){ return d*(1.-f.r)+f.g*(1.-f.r)*min(d*.5,.05); }`)
        .replace('#include <map_fragment>', `vec2 w_=vSw.xz; float cd_=distance(vSw,cameraPosition), d_=vSd, nb_=texture2D(uG,w_*.6).r, nc_=texture2D(uG,w_*.13).g; if(d_<.006+.020*nb_) discard;
          float a_=wn(w_); vec4 f_=fld(w_,a_); float e_=mix(uW.z/uW.w,uW.x/uW.y,a_)*1.25; e_=max(e_,cd_*.0012); vec4 fx_=fld(w_+vec2(e_,0.),a_), fz_=fld(w_+vec2(0.,e_),a_); float h0_=hh(f_,d_); vec2 gr_=vec2(hh(fx_,d_)-h0_,hh(fz_,d_)-h0_)/e_; gr_=clamp(gr_,-2.2,2.2);
          float g1_=texture2D(uG,w_*3.1).r, g2_=texture2D(uG,w_*3.1+vec2(.012,0.)).r, g3_=texture2D(uG,w_*3.1+vec2(0.,.012)).r; float nr_=1.-smoothstep(5.,22.,cd_); gr_+=vec2(g2_-g1_,g3_-g1_)*.55*nr_*(1.-.6*f_.r); vec2 q_=vec2(texture2D(uG,w_*.13+vec2(.008,0.)).g-nc_,texture2D(uG,w_*.13+vec2(0.,.008)).g-nc_); gr_+=q_*1.6; { vec2 m_=vec2(texture2D(uG,w_*.021+vec2(.006,0.)).b-texture2D(uG,w_*.021-vec2(.006,0.)).b,texture2D(uG,w_*.021+vec2(0.,.006)).b-texture2D(uG,w_*.021-vec2(0.,.006)).b); gr_+=m_*1.5; }
          vec3 c_=uCol*(.93+.05*nc_+.05*nb_); c_*=mix(vec3(1.),vec3(.52,.64,.82),f_.r*.66+.22*smoothstep(.25,1.3,length(gr_))*step(.01,f_.r+f_.g)); c_*=1.-.10*g1_*nr_*f_.r; float bl_=smoothstep(.05,.62,f_.b+(nb_-.5)*.16*step(.02,f_.b)); c_=mix(c_,mix(vec3(.80,.30,.29),vec3(.26,.008,.010),smoothstep(.15,.75,f_.b)),bl_); c_=mix(c_,vec3(.085,.075,.066),clamp(f_.a*(.75+.5*nb_),0.,.94));
          float sp_=step(.9925,fract(sin(dot(floor(w_*130.),vec2(12.9898,78.233)))*43758.5453))*(1.-smoothstep(1.5,7.,cd_))*(1.-f_.r)*(1.-bl_); diffuseColor=vec4(c_,1.);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness; roughnessFactor=mix(roughnessFactor,.34,bl_*smoothstep(.4,.9,f_.b)); roughnessFactor=mix(roughnessFactor,.30,sp_);')
        .replace('#include <normal_fragment_maps>', '{ vec3 gd_=normalize(cross(dFdx(vSw),dFdy(vSw))); if(gd_.y<0.) gd_=-gd_; vec2 bs_=vec2(0.); { float t_=max(.5,cd_*.02); vec2 b0_=gnd(w_); bs_=vec2(gnd(w_+vec2(t_,0.)).x-b0_.x,gnd(w_+vec2(0.,t_)).x-b0_.x)/t_; } vec3 nw_=normalize(vec3(-gr_.x-bs_.x,1.,-gr_.y-bs_.y)); normal=normalize((viewMatrix*vec4(nw_,0.)).xyz); }')
        .replace('#include <opaque_fragment>', 'outgoingLight+=sp_*vec3(.22,.25,.30)*length(outgoingLight);\n#include <opaque_fragment>');
    }; m.customProgramCacheKey = () => 'snow'; return m;
  }

  /** The snow at a spot: where the ground is and how much lies on it. Null: none there. */
  at(x, z) { if (!this.on) return null; const u = (x - this.x0) / this.cell - 0.5, v = (z - this.z0) / this.cell - 0.5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.nz - 1) return null; const B = this.B, a = u - i, b = v - j, k = (j * this.nx + i) * 2, q = this.nx * 2, f = (o) => (B[k + o] * (1 - a) + B[k + 2 + o] * a) * (1 - b) + (B[k + q + o] * (1 - a) + B[k + q + 2 + o] * a) * b, d = f(1); if (d < 0.02) return null; const R = this._r ||= { y: 0, d: 0 }; R.y = f(0); R.d = d; return R; }
  /** Snow under a point that is on or just above the ground. */
  under(x, y, z, up = 0.12) { const s = this.at(x, z); return s && y > s.y - 0.35 && y < s.y + s.d + up ? s : null; }

  /** One stamp. depth 0..1 of the way to the ground; rim: how much is pushed up round it. */
  stamp(kind, x, z, hw, hl, yaw = 0, depth = 1, rim = 0.5, blood = 0, soot = 0) {
    if (!this.on || !(hw === hw && hl === hl && x === x && z === z) || !this.at(x, z)) return false; const i = this.at_ ?? 0, D = this.data, o = i * S; this.at_ = (i + 1) % this.N; if (this.used > i) { const L = this.cells.get(this.key(D[o], D[o + 1])); if (L) { const q = L.indexOf(i); if (q >= 0) L.splice(q, 1); } } this.used = Math.max(this.used, i + 1);
    D[o] = x; D[o + 1] = z; D[o + 2] = hw; D[o + 3] = hl; D[o + 4] = yaw; D[o + 5] = depth; D[o + 6] = kind; D[o + 7] = rim; D[o + 8] = blood; D[o + 9] = soot; D[o + 10] = this.time; D[o + 11] = (i * 0.618) % 1; const k = this.key(x, z); (this.cells.get(k) || this.cells.set(k, []).get(k)).push(i); this.fresh.push(i); return true;
  }
  key(x, z) { return Math.floor(x / CELL) * 8192 + Math.floor(z / CELL); }

  /* ------------------------------ what leaves a mark ------------------------------ */
  /** A shoe. side: 1 left, -1 right; k: how hard. */
  foot(x, y, z, yaw, side = 1, k = 0.5, size = 1) { const s = this.under(x, y, z, 0.2); if (!s) return false; this.stamp(BOOT, x, z, 0.058 * side * size, 0.155 * size, yaw, clamp(0.90 + k * 0.1, 0, 1), clamp(0.30 + k * 0.5, 0, 1)); if (k > 0.55) this.puff(x, s.y + s.d, z, Math.sin(yaw) * k * 1.6, Math.cos(yaw) * k * 1.6, k); return true; }
  puff(x, y, z, vx, vz, k) { const D = this.g.fx.dust; if (!D || this.puffs > (this.g.isMobile ? 5 : 14)) return; this.puffs = (this.puffs || 0) + 1; D.spawn({ x, y: y + 0.03, z, vx: vx + rand(-0.4, 0.4), vy: rand(0.4, 1.1) * k, vz: vz + rand(-0.4, 0.4), life: rand(0.4, 0.9), s0: 0.05, s1: 0.22 + 0.35 * k, a0: 0.20 * Math.min(1.4, k + 0.3), a1: 0, color: [1.5, 1.58, 1.66] }); }
  blood(x, y, z, r, k = 0.8) { if (!this.under(x, y, z, 0.1)) return false; this.stamp(BLOOD, x, z, r, r, rand(0, TAU), r > 0.12 ? 0.5 : 0.35, 0, k); return true; }
  crater(x, y, z, r, soot = 0.9) { const s = this.at(x, z); if (!s || y > s.y + r * 1.2 + 1) return false; this.stamp(CRATER, x, z, r * 1.6, r * 1.6, rand(0, TAU), 1, 1, 0, soot); for (let i = 0; i < 8; i++) { const a = rand(0, TAU), d = r * rand(1.0, 2.2), e = rand(0.05, 0.16); this.stamp(BOWL, x + Math.cos(a) * d, z + Math.sin(a) * d, e, e, 0, 0.8, 0.5, 0, 0.3); } return true; }
  bullet(x, y, z) { const s = this.under(x, y, z, 0.05); if (!s) return false; this.stamp(BOWL, x, z, 0.045, 0.045, 0, 1, 0.9); this.puff(x, s.y + s.d, z, 0, 0, 1.1); return true; }
  /** A strip from where o was last to here: wheels, skis, anything that slides along. */
  rut(o, x, z, dx, dz, w, depth = 1, kind = RUT, rim = 0.8) {
    let q = this.T.get(o); if (!q || Math.hypot(x - q.x, z - q.z) > 6) { this.T.set(o, { x, z, v: q ? q.v : 0, d: depth }); return; } const lx = x - q.x, lz = z - q.z, l = Math.hypot(lx, lz); q.d = Math.max(q.d, depth); const turn = q.a !== undefined && l > 0.12 ? Math.abs(Math.atan2(Math.sin(Math.atan2(lx, lz) - q.a), Math.cos(Math.atan2(lx, lz) - q.a))) : 0; if (l < (turn > 0.06 ? 0.22 : 0.9)) return; const a = Math.atan2(lx, lz); this.stamp(kind, q.x + lx / 2, q.z + lz / 2, w / 2, l / 2 + 0.02, a, clamp(q.d, 0, 1), rim); q.x = x; q.z = z; q.a = a; q.v += l; q.d = depth;
  }

  update(dt) {
    if (!this.on || !(dt > 0)) return; this.time += dt; this.puffs = 0; const g = this.g, P = g.player.position, C = g.characters, far2 = g.isMobile ? 900 : 1700;
    // people
    if (C) for (const n of C.npcs) { const G = n.gait; if (!n.root || !G) continue; const p = n.root.position, dx = p.x - P.x, dz = p.z - P.z; if (dx * dx + dz * dz > far2) { n._snow = null; continue; } if (G.owner !== this) { G.owner = this; G.onStep = (f, sp) => { if (this.on && n.alive && !n.ragdoll && !n.seat) this.foot(f.plant.x, n.root.position.y, f.plant.z, n.yaw || 0, f.side, clamp(sp / 5, 0.2, 1), n.scale || 1); }; } if (n.alive && !n.ragdoll && !n._snow && G.ready) { n._snow = true; for (const f of G.feet) if (!f.swing) this.foot(f.plant.x, p.y, f.plant.z, n.yaw || 0, f.side, 0.2); }
      if (n.ragdoll) { n._snow = null; for (const [k, q] of Object.entries(n.ragdoll.parts)) { const b = q && q.body; if (!b || !b.isValid() || (b.isSleeping() && q._sn)) continue; this.limb(q, k, b); } } }
    this.me(dt);
    // everything that lies about
    const L = g.map.props, n = L.length; if (n) { const per = Math.min(n, g.isMobile ? 90 : 260); for (let i = 0; i < per; i++) { this.pi = ((this.pi || 0) + 1) % n; const p = L[this.pi]; if (p && p.body && p.body.isValid() && !p.car && !p.veh && !p.held && !p.machine) this.thing(p, P, far2); } }
  }
  me() {
    const g = this.g, p = g.player, B = g.playerBody, G = B && B.root && B.root.visible && B.gait; g.audio.onSnow = !!(p.grounded && this.under(p.position.x, p.position.y, p.position.z));
    if (G) { // the feet one sees when looking down
      const M = this.mine ||= { air: true, G: null }, busy = p.dead || (g.vehicles && g.vehicles.driving) || (g.ride && g.ride.on), at = (f, k) => this.foot(f.plant.x, p.position.y, f.plant.z, p.yaw + Math.PI, f.side, k); if (M.G !== G) { M.G = G; M.air = true; G.onStep = (f, sp) => { if (this.on && !this.idle) at(f, clamp(sp / 6, 0.25, 0.95)); }; } this.idle = busy; if (busy || !p.grounded) { M.air = true; return; } if (M.air && G.ready) { M.air = false; const k = p.landT < 0.3 ? 0.95 : 0.2; for (const f of G.feet) if (!f.swing) at(f, k); } return;
    }
    this.away(g, p);
  }
  /** Without a body to look at: prints at a walker's distance from each other. */
  away(g, p) {
    const q = p.position, M = this.my ||= { x: q.x, z: q.z, side: 1, still: 0, set: false, air: false }; if (p.dead || (g.vehicles && g.vehicles.driving) || (g.ride && g.ride.on) || g.flying) { M.x = q.x; M.z = q.z; M.set = false; return; } if (!p.grounded) { M.air = true; M.set = false; return; }
    const d = Math.hypot(q.x - M.x, q.z - M.z), sp = p.speed || 0, st = clamp(0.42 + sp * 0.12, 0.45, 1.25), s = Math.sin(p.yaw), c = Math.cos(p.yaw), put = (side, k, f = 0) => this.foot(q.x + c * side * 0.105 - s * f, q.y, q.z - s * side * 0.105 - c * f, p.yaw + Math.PI, -side, k); if (d > 3) { M.x = q.x; M.z = q.z; return; }
    if (M.air) { M.air = false; M.x = q.x; M.z = q.z; put(1, 0.95); put(-1, 0.95); M.set = true; return; }
    if (d >= st) { M.x = q.x; M.z = q.z; M.side = -M.side; M.set = false; put(M.side, clamp(sp / 6, 0.25, 0.95), 0.06); return; }
    if (sp < 0.15 && !M.set) { M.set = true; put(1, 0.2); put(-1, 0.2); }
  }
  limb(q, k, b) {
    const t = b.translation(), R = /torso|chest|pelvis/.test(k) ? [0.21, 0.30] : /head/.test(k) ? [0.13, 0.14] : /thigh|upper/.test(k) ? [0.085, 0.20] : [0.07, 0.17], s = this.under(t.x, t.y - R[0] * 0.8, t.z, 0.02); if (!s) return; const r = b.rotation(), ux = 2 * (r.x * r.y - r.w * r.z), uy = 1 - 2 * (r.x * r.x + r.z * r.z), uz = 2 * (r.y * r.z + r.w * r.x), l = Math.hypot(ux, uz), o = q._sn; if (o && Math.hypot(t.x - o[0], t.z - o[1]) < R[0] * 0.7 && Math.abs(uy - o[2]) < 0.35) return; q._sn = [t.x, t.z, uy]; this.stamp(BOWL, t.x, t.z, R[0] + 0.03, Math.max(R[0], R[1] * l + 0.03), l > 0.05 ? Math.atan2(ux, uz) : 0, 1, 0.7);
  }
  /** The part of a box that has sunk into the snow, as a rectangle on the ground. */
  thing(p, P, far2) {
    const b = p.body, t = b.translation(), dx = t.x - P.x, dz = t.z - P.z; if (dx * dx + dz * dz > far2 || (p._sn && b.isSleeping())) return; const e = p.size; if (!e) return; const hx = e.x / 2, hy = e.y / 2, hz = e.z / 2, rad = Math.hypot(hx, hy, hz), s = this.at(t.x, t.z); if (!s || t.y - rad > s.y + s.d || t.y < s.y - 0.6) return;
    const q = b.rotation(), X = [1 - 2 * (q.y * q.y + q.z * q.z), 2 * (q.x * q.y + q.w * q.z), 2 * (q.x * q.z - q.w * q.y)], Y = [2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x)], Z = [2 * (q.x * q.z + q.w * q.y), 2 * (q.y * q.z - q.w * q.x), 1 - 2 * (q.x * q.x + q.y * q.y)], A = [[X, hx], [Y, hy], [Z, hz]].sort((a, c) => Math.abs(c[0][1]) - Math.abs(a[0][1])), low = Math.abs(X[1]) * hx + Math.abs(Y[1]) * hy + Math.abs(Z[1]) * hz, bot = t.y - low, top = s.y + s.d; if (bot > top - 0.012) return;
    // the two flatter axes span the print; where one is tilted, only its lower end reaches the snow
    let cx = t.x, cz = t.z; const H = [], up = A[0][0], us = up[1] > 0 ? -1 : 1; cx += up[0] * us * A[0][1]; cz += up[2] * us * A[0][1]; for (const [a, h] of [A[1], A[2]]) { const sl = Math.abs(a[1]), fl = Math.sqrt(Math.max(1e-6, 1 - sl * sl)); if (sl < 0.04) { H.push([a, h * fl]); continue; } const reach = Math.min(2 * h, (top - bot) / sl), sg = a[1] > 0 ? -1 : 1, mid = h - reach / 2; cx += a[0] * sg * mid; cz += a[2] * sg * mid; H.push([a, Math.max(0.02, reach / 2 * fl)]); }
    const long = H[0][1] >= H[1][1] ? 0 : 1, a = H[long][0], hl = H[long][1], hw = H[1 - long][1], yaw = Math.atan2(a[0], a[2]), o = p._sn; if (o && Math.hypot(cx - o[0], cz - o[1]) < 0.02 + hw * 0.35 && Math.abs(Math.sin(yaw - o[2])) * hl < 0.05 + hw * 0.3 && hl < o[3] * 1.15 + 0.01 && hw < o[4] * 1.15 + 0.01) return;
    const v = b.linvel(), sp = Math.hypot(v.x, v.z); p._sn = [cx, cz, yaw, hl, hw]; const round = p.round ?? (p.round = /ball|barrel|bucket|wheel|tyre|tire|bottle|can$|drum|cone|vase|pot|globe|bin/.test(p.kind || '')); this.stamp(round && Math.abs(up[1]) > 0.9 ? BOWL : BOX, cx, cz, Math.max(0.03, hw) + 0.018, Math.max(0.03, hl) + 0.018, yaw, 1, clamp(0.3 + sp * 0.12, 0.3, 1)); if (sp > 1.5 || v.y < -1.5) this.puff(cx, top, cz, v.x * 0.3, v.z * 0.3, clamp((sp + Math.abs(v.y)) / 5, 0.3, 1.5) * clamp(rad * 1.6, 0.4, 1.5));
  }

  /* ------------------------------ the pictures ------------------------------ */
  /** One stamp into the batch, once for every side of the picture's seam that it touches. */
  emit(i, f) {
    const D = this.data, o = i * S, A = this.ib.array, W = f.w, hw = D[o + 2], hl = D[o + 3], k = D[o + 6], mg = k === CRATER ? 0 : 0.10, r = Math.hypot(Math.abs(hw) + mg, hl + mg), x = D[o], z = D[o + 1]; if (Math.abs(x - f.x) > W / 2 + r || Math.abs(z - f.z) > W / 2 + r) return true; const old = (this.time - D[o + 10]) / this.per, dep = D[o + 5] - old; if (dep <= 0.004 && D[o + 8] - old <= 0) return true; const tx = x - Math.floor(x / W) * W, tz = z - Math.floor(z / W) * W;
    for (const sx of [0, 1, -1]) { if ((sx === 1 && tx - r > 0) || (sx === -1 && tx + r < W)) continue; for (const sz of [0, 1, -1]) { if ((sz === 1 && tz - r > 0) || (sz === -1 && tz + r < W)) continue; if (this.n >= this.cap) return false; const e = this.n++ * 16; A[e] = tx + sx * W; A[e + 1] = tz + sz * W; A[e + 2] = 0; A[e + 3] = D[o + 4]; A[e + 4] = hw; A[e + 5] = hl; A[e + 6] = Math.max(0, dep); A[e + 7] = Math.max(0, D[o + 7] - old); A[e + 8] = Math.max(0, D[o + 8] - old); A[e + 9] = Math.max(0, D[o + 9] - old); A[e + 10] = 0; A[e + 11] = D[o + 11]; A[e + 12] = mg; A[e + 13] = k; A[e + 14] = x % 512; A[e + 15] = z % 512; } }
    return true;
  }
  draw(f, R) { if (!this.n) return; this.ib.clearUpdateRanges(); this.ib.addUpdateRange(0, this.n * 16); this.ib.needsUpdate = true; this.qg.instanceCount = this.n; this.sm.uniforms.uS.value = 1 / f.w; R.render(this.sc[0], this.cam); this.n = 0; }
  /** All the stamps of a stretch of ground, from memory. */
  redo(f, R, x0, x1, z0, z1) { const m = 2.5; this.n = 0; for (let a = Math.floor((x0 - m) / CELL); a <= Math.floor((x1 + m) / CELL); a++) for (let b = Math.floor((z0 - m) / CELL); b <= Math.floor((z1 + m) / CELL); b++) { const L = this.cells.get(a * 8192 + b); if (L) for (const i of L) if (!this.emit(i, f)) { this.draw(f, R); this.emit(i, f); } } this.draw(f, R); }
  frame(cam) {
    if (!this.on) return; const R = this.g.renderer, U = this.U, p = cam.position, c0 = this.mesh.geometry.userData.snap; U.uO.value.set(Math.round(p.x / c0) * c0, Math.round(p.z / c0) * c0); U.uT.value = this.time; const now = performance.now(), due = this.fresh.length && now - (this.drawn || 0) > (this.g.isMobile ? 45 : 14), fill = this.time - this.fillT > this.per / 255; let any = due || fill; for (const f of this.fields) { const x = Math.round(p.x / f.s) * f.s, z = Math.round(p.z / f.s) * f.s; if (x !== f.x || z !== f.z) any = true; } if (!any) return;
    const sv = [R.getRenderTarget(), R.autoClear, R.getScissorTest(), R.shadowMap.autoUpdate, R.toneMapping, R.shadowMap.needsUpdate]; R.autoClear = false; R.shadowMap.autoUpdate = R.shadowMap.needsUpdate = false; R.toneMapping = THREE.NoToneMapping; const sub = Math.max(1, Math.round((this.time - this.fillT) / (this.per / 255)));
    for (const [k, f] of this.fields.entries()) {
      const x = Math.round(p.x / f.s) * f.s, z = Math.round(p.z / f.s) * f.s, W = f.w, t = f.rt; t.scissorTest = false; t.viewport.set(0, 0, f.n, f.n); let all = f.x === null || Math.abs(x - f.x) >= W * 0.7 || Math.abs(z - f.z) >= W * 0.7;
      if (fill && !all) { this.fm.uniforms.uC.value.set(1, 1, 0.7, 0.5).multiplyScalar(Math.min(255, sub) / 255); R.setRenderTarget(t); R.render(this.sc[1], this.cam); }
      if (all) { f.x = x; f.z = z; R.setRenderTarget(t); R.render(this.sc[2], this.cam); this.redo(f, R, x - W / 2, x + W / 2, z - W / 2, z + W / 2); }
      else {
        // strips that have just come into the picture: wiped, then filled from memory
        for (const ax of [0, 1]) { const was = ax ? f.z : f.x, to = ax ? z : x; if (to === was) continue; const d = Math.sign(to - was), n = Math.round(Math.abs(to - was) / f.s); for (let i = 0; i < n; i++) { const a = was + d * (W / 2 + i * f.s), lo = Math.min(a, a + d * f.s), u = Math.round((lo - Math.floor(lo / W + 1e-6) * W) / W * f.n), w = Math.round(f.s / W * f.n); if (ax) f.z = was + d * (i + 1) * f.s; else f.x = was + d * (i + 1) * f.s; t.scissorTest = true; if (ax) t.scissor.set(0, u, f.n, w); else t.scissor.set(u, 0, w, f.n); R.setRenderTarget(t); R.render(this.sc[2], this.cam); if (ax) this.redo(f, R, f.x - W / 2, f.x + W / 2, lo, lo + f.s); else this.redo(f, R, lo, lo + f.s, f.z - W / 2, f.z + W / 2); } t.scissorTest = false; }
        if (due) { R.setRenderTarget(t); this.n = 0; for (const i of this.fresh) if (!this.emit(i, f)) { this.draw(f, R); this.emit(i, f); } this.draw(f, R); }
      }
      if (k) U.uMid.value.z = f.x, U.uMid.value.w = f.z; else U.uMid.value.x = f.x, U.uMid.value.y = f.z;
    }
    if (due || this.fields[0].x !== null) { this.fresh.length = 0; this.drawn = now; } if (fill) this.fillT = this.time;
    R.setRenderTarget(sv[0]); R.autoClear = sv[1]; R.setScissorTest(sv[2]); R.shadowMap.autoUpdate = sv[3]; R.toneMapping = sv[4]; R.shadowMap.needsUpdate = sv[5];
  }
}

/** Squares round the viewer, each ring twice as coarse; the edge of a ring is stitched to the next one. */
function carpet(c0, N, rings) {
  const P = [], E = [], I = []; for (let l = 0; l < rings; l++) { const c = c0 * 2 ** l, n0 = P.length / 3, h = N / 2, q = N / 4, last = l === rings - 1; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { P.push((i - h) * c, 0, (j - h) * c); const ez = (i === 0 || i === N) && j % 2, ex = (j === 0 || j === N) && i % 2; E.push(!last && ex ? c : 0, !last && ez ? c : 0, !last && (i === 0 || i === N || j === 0 || j === N) ? c * 2 : c); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { if (l && i >= q && i < N - q && j >= q && j < N - q) continue; const k = n0 + j * (N + 1) + i; if ((i + j) & 1) I.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2); else I.push(k, k + N + 1, k + N + 2, k, k + N + 2, k + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(E, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.userData.snap = c0 * 8; return g;
}
let GRAIN = null; function grain() {
  if (GRAIN) return GRAIN; const n = 256, d = new Uint8Array(n * n * 4), h = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }, L = (x, y, f, s) => { const u = x / n * f, v = y / n * f, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), w = (e) => ((e % f) + f) % f; return (h(w(i), w(j), s) * (1 - p) + h(w(i + 1), w(j), s) * p) * (1 - q) + (h(w(i), w(j + 1), s) * (1 - p) + h(w(i + 1), w(j + 1), s) * p) * q; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4; d[k] = 255 * (L(x, y, 64, 1) * 0.5 + L(x, y, 128, 2) * 0.5); d[k + 1] = 255 * (L(x, y, 8, 3) * 0.5 + L(x, y, 16, 4) * 0.3 + L(x, y, 32, 5) * 0.2); d[k + 2] = 255 * (L(x, y, 4, 6) * 0.6 + L(x, y, 8, 7) * 0.4); d[k + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; GRAIN = t; return t;
}
