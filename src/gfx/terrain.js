import { image } from '../fetch.js';
import * as THREE from 'three';
import { airy, skyU } from './sky.js';
import { hash } from '../world/field.js';
const N = 32, M = N + 1, HALF = 8192, SIZE = 16384, LAYERS = ['grass', 'rock', 'gravel', 'dirt', 'tar', 'snow', 'forest'];

async function layerArrays(res, aniso) {
  const cv = document.createElement('canvas'); cv.width = cv.height = res; const g = cv.getContext('2d', { willReadFrequently: true });
  const load = (u) => image(u, { label: 'the ground pictures' });
  const out = []; let means;
  for (const k of ['c', 'n']) { const im = await Promise.all(LAYERS.map((l) => load(`./tex/${l}_${k}.jpg`))), d = new Uint8Array(res * res * 4 * LAYERS.length); const mm = [];
    im.forEach((i, n) => { g.drawImage(i, 0, 0, res, res); const p = g.getImageData(0, 0, res, res).data; d.set(p, n * res * res * 4); if (k === 'c') { const s = [0, 0, 0]; for (let q = 0; q < p.length; q += 64) for (let c = 0; c < 3; c++) s[c] += (p[q + c] / 255) ** 2.2; mm.push(new THREE.Vector3(...s.map((v) => v / (p.length / 64)))); } });
    const t = new THREE.DataArrayTexture(d, res, res, LAYERS.length); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; if (k === 'c') { t.colorSpace = THREE.SRGBColorSpace; means = mm; } t.needsUpdate = true; out.push(t); }
  return [...out, means];
}
const dataTex = (d, n, fmt, lin = true) => { const t = new THREE.DataTexture(d, n, n, fmt); t.minFilter = lin ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter; t.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; t.generateMipmaps = lin; t.needsUpdate = true; return t; };

/** Normal (xz), sun visibility, sky openness for a height grid. */
function lightMap(h, n, cell, sun, far, farN, farCell) {
  const out = new Uint8Array(n * n * 4), sx = sun.x / Math.hypot(sun.x, sun.z), sz = sun.z / Math.hypot(sun.x, sun.z), tn = sun.y / Math.hypot(sun.x, sun.z), H = (n - 1) * cell / 2;
  const at = (x, z) => { const u = (x + H) / cell, v = (z + H) / cell; if (u >= 0 && v >= 0 && u < n - 1 && v < n - 1) return h[(v | 0) * n + (u | 0)]; if (!far) return -1e9; const F = (farN - 1) * farCell / 2, a = (x + F) / farCell, b = (z + F) / farCell; return a >= 0 && b >= 0 && a < farN - 1 && b < farN - 1 ? far[(b | 0) * farN + (a | 0)] : -1e9; };
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) {
    const c = h[j * n + i], l = h[j * n + Math.max(0, i - 1)], r = h[j * n + Math.min(n - 1, i + 1)], u = h[Math.max(0, j - 1) * n + i], d = h[Math.min(n - 1, j + 1) * n + i], nx = (l - r) / (2 * cell), nz = (u - d) / (2 * cell), q = 1 / Math.hypot(nx, 1, nz);
    out[k] = nx * q * 127 + 128; out[k + 1] = nz * q * 127 + 128; const x = i * cell - H, z = j * cell - H; let m = 1e9;
    for (let s = cell * 1.5, st = cell; s < 22000; s += st, st *= 1.09) { const g = c + s * tn - at(x + sx * s, z + sz * s) + 6; const e = g / (s * .012 + 4); if (e < m) { m = e; if (m < -1) break; } if (c + s * tn > 8000) break; }
    out[k + 2] = Math.max(0, Math.min(1, m * .5 + .5)) * 255; const w = 6, b = (h[j * n + Math.max(0, i - w)] + h[j * n + Math.min(n - 1, i + w)] + h[Math.max(0, j - w) * n + i] + h[Math.min(n - 1, j + w) * n + i]) / 4; out[k + 3] = Math.max(.45, Math.min(1, .92 - (b - c) / (w * cell) * .85)) * 255;
  } return out;
}
function roadTex(field, res) { // signed distance to the road edge, and its surface
  const d = new Uint8Array(res * res * 2), px = SIZE / res, S = field.S; for (let i = 0; i < d.length; i += 2) d[i] = 255; const MAXD = 16;
  for (let i = 0; i < field.nS; i++) { const o = i * 10; if (S[o + 8]) continue; const x0 = S[o], z0 = S[o + 2], dx = S[o + 3] - x0, dz = S[o + 5] - z0, L = dx * dx + dz * dz + 1e-6, hw = S[o + 6], r = 13; const a = Math.max(0, (Math.min(x0, x0 + dx) - r + HALF) / px | 0), b = Math.min(res - 1, (Math.max(x0, x0 + dx) + r + HALF) / px | 0), c = Math.max(0, (Math.min(z0, z0 + dz) - r + HALF) / px | 0), e = Math.min(res - 1, (Math.max(z0, z0 + dz) + r + HALF) / px | 0);
    for (let j = c; j <= e; j++) for (let k = a; k <= b; k++) { const x = (k + .5) * px - HALF, z = (j + .5) * px - HALF; let t = ((x - x0) * dx + (z - z0) * dz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t; const q = Math.hypot(x - x0 - dx * t, z - z0 - dz * t) - hw, v = Math.max(0, Math.min(255, (q + 4) / MAXD * 255)), n = (j * res + k) * 2; if (v < d[n]) { d[n] = v; d[n + 1] = S[o + 7] * 60; } } }
  const t = dataTex(d, res, THREE.RGFormat); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}
function coverTex(cv, n) { const d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const c = cv[i]; d[i * 4] = c === 1 ? 255 : 0; d[i * 4 + 1] = c === 3 || c === 9 || c === 4 ? 255 : c === 2 ? 170 : c === 10 ? 60 : 0; d[i * 4 + 2] = c === 5 ? 255 : 0; d[i * 4 + 3] = c === 7 ? 255 : 0; } return dataTex(d, n, THREE.RGBAFormat); }

const FRAG = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray tC,tN; uniform sampler2D tSat,tNrm,tRoad,tCov; uniform vec3 uMean[7]; uniform float uSnowLine,uWinter,uWet,uFar,uSize,uSatOn,uDet; uniform vec4 uPort[8]; uniform vec2 uPortD[8];
varying vec3 vW; varying vec3 vNr; varying vec4 vRd; varying float vUpK;
float gRough; vec3 gN; float gSun,gAO;
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec4 h=fract(sin(vec4(dot(i,vec2(12.9898,78.233)),dot(i+vec2(1,0),vec2(12.9898,78.233)),dot(i+vec2(0,1),vec2(12.9898,78.233)),dot(i+vec2(1,1),vec2(12.9898,78.233))))*43758.5453); return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); }
void lay(int L, vec2 uv, vec2 dx, vec2 dy, float far, out vec3 c, out vec3 n){ vec3 a=textureGrad(tC,vec3(uv,float(L)),dx,dy).rgb; vec2 u2=uv*.137+.31; vec3 b=textureGrad(tC,vec3(u2,float(L)),dx*.137,dy*.137).rgb; c=mix(a*(.55+.45*b/uMean[L]),b,far*.65); n=textureGrad(tN,vec3(uv,float(L)),dx,dy).xyz; n.xy=n.xy*2.-1.; }
vec3 ground(vec3 toCam){
  if(uFar<.5) for(int i=0;i<8;i++){ vec3 q=vW-uPort[i].xyz; float al=dot(q.xz,uPortD[i]); if(uPort[i].w>0.&&al>0.&&al<34.&&q.y>.12&&q.y<6.4&&abs(q.x*uPortD[i].y-q.z*uPortD[i].x)<uPort[i].w) discard; }
  vec2 muv=vW.xz/uSize+.5; float dist=length(toCam); vec4 nm=texture2D(tNrm,muv); vec3 Nm; Nm.xz=nm.xy*2.-1.004; Nm.y=sqrt(max(.02,1.-dot(Nm.xz,Nm.xz))); gSun=smoothstep(.12,.88,nm.z); gAO=nm.w;
  vec3 Ng=normalize(vNr); Ng=normalize(mix(Nm,Ng,max(vRd.w,(1.-smoothstep(400.,1500.,dist))*.8*(1.-uFar)))); float slope=1.-Ng.y; vec4 cv=texture2D(tCov,muv); vec3 sat=uSatOn>.5?texture2D(tSat,muv).rgb:vec3(0.);
  float nz=n2(vW.xz*.06)*.6+n2(vW.xz*.31)*.3+n2(vW.xz*1.7)*.1; 
  if(uSatOn<.5){ float alt=vW.y; vec3 rk=mix(vec3(.17,.145,.12),vec3(.24,.215,.19),nz); sat=mix(rk,vec3(.10,.095,.045),cv.g*(1.-smoothstep(3300.,4300.,alt))); sat=mix(sat,vec3(.022,.034,.016),cv.r); }
  // weights
  float w[7]; for(int i=0;i<7;i++) w[i]=0.;
  float rock=smoothstep(.20,.40,slope+(nz-.5)*.22); float gr=cv.g*(1.-rock), fo=cv.r*(1.-rock*.8); w[0]=gr*(.75+.5*nz); w[6]=fo; w[1]=rock*1.1+.05; float bare=max(0.,1.-cv.r-cv.g); w[2]=bare*(1.-rock)*smoothstep(.3,.62,nz)*1.05; w[3]=bare*(1.-rock)*smoothstep(.72,.35,nz)*.9+cv.b*.4;
  vec4 rd=vRd; if(rd.w<.5){ vec2 r=texture2D(tRoad,muv).rg; rd.x=r.x*16.-4.; rd.y=r.y*255./60.; rd.z=9.; if(uFar>.5) rd.x=9.; }
  float on=1.-smoothstep(-.12,.35,rd.x+(nz-.5)*.7), sh=(1.-smoothstep(.2,3.2,rd.x+(nz-.5)*2.))*(1.-on); float keep=1.-max(on,sh*.75); for(int i=0;i<7;i++) w[i]*=keep; w[2]+=sh*.35; w[3]+=sh*.4;
  float sf=floor(rd.y+.5), rut=rd.w*(1.-smoothstep(.12,.34,abs(rd.z-.72))), mid=rd.w*(1.-smoothstep(.0,.36,rd.z));
  if(sf<.5){ w[4]+=on; w[3]+=on*smoothstep(.62,.8,nz)*.8; w[2]+=on*smoothstep(-.9,.1,rd.x)*.7; } else if(sf<1.5){ w[2]+=on*(.8-rut*.5); w[3]+=on*(.45+rut*.5); w[0]+=on*mid*.3*cv.g; } else if(sf<2.5){ w[3]+=on*(.9+rut*.4); w[2]+=on*.35*(1.-rut); w[0]+=on*mid*cv.g*.75; } else { w[1]+=on*.8; w[3]+=on*.25; }
  // snow
  float ln=uSnowLine+(n2(vW.xz*.007)*2.-1.)*220.+(nz-.5)*90.; float sn=smoothstep(ln-60.,ln+160.,vW.y+Ng.z*-160.)*(1.-smoothstep(.30,.52,slope)); if(uWinter<.5){ sn=max(sn,cv.a*(1.-smoothstep(.42,.62,slope))); sn*=1.-on*.85; } else sn*=1.-on*(.25+rut*.6);
  for(int i=0;i<7;i++) w[i]*=1.-sn; w[5]=sn*1.25;
  // two strongest layers
  int a=0,b=1; float wa=-1.,wb=-1.; for(int i=0;i<7;i++){ if(w[i]>wa){ wb=wa;b=a;wa=w[i];a=i; } else if(w[i]>wb){ wb=w[i];b=i; } }
  float fd=smoothstep(12.,120.,dist); vec3 ca,cb,na,nb; vec2 uv=vW.xz*.29; vec2 ur=uv; bool side=false; vec3 an=abs(Ng); if(an.y<.72){ side=true; ur=(an.x>an.z?vW.zy:vW.xy)*vec2(.22,-.22); }
  vec2 dx=dFdx(uv),dy=dFdy(uv),rx=dFdx(ur),ry=dFdy(ur); lay(a,a==1?ur*.6:uv,a==1?rx*.6:dx,a==1?ry*.6:dy,fd,ca,na); lay(b,b==1?ur*.6:uv,b==1?rx*.6:dx,b==1?ry*.6:dy,fd,cb,nb);
  float ha=na.z*.45+wa, hb=nb.z*.45+wb, m=clamp((ha-hb)/.28*.5+.5,0.,1.); vec3 Ma=uMean[a],Mb=uMean[b];
  // satellite colour carries the real tint; texture carries the grain
  float sl=dot(sat,vec3(.3,.55,.15)); vec3 sg=max(mix(vec3(sl),sat,1.12)*1.42+.010,vec3(.018,.024,.012)); sg=mix(sg,vec3(.235,.215,.185)*(.8+.4*nz),cv.b*.7); float roadA=on; 
  vec3 ta=mix(Ma,sg,(a==5||a==4)?0.:mix(.62,1.,smoothstep(30.,900.,dist))*(1.-roadA*.75)), tb=mix(Mb,sg,(b==5||b==4)?0.:mix(.62,1.,smoothstep(30.,900.,dist))*(1.-roadA*.75));
  if(a==6) ta=mix(ta,Ma*1.1,1.-smoothstep(60.,500.,dist)); if(b==6) tb=mix(tb,Mb*1.1,1.-smoothstep(60.,500.,dist)); if(a==0) ta=mix(ta,Ma*vec3(1.05,1.,.8),.35*(1.-fd)); if(b==0) tb=mix(tb,Mb*vec3(1.05,1.,.8),.35*(1.-fd));
  float dk=1.-smoothstep(500.,2600.,dist); float ga=a==4?.34:.55,gb=b==4?.34:.55; vec3 xa=mix(vec3(1.),ca/Ma,dk*ga),xb=mix(vec3(1.),cb/Mb,dk*gb); vec3 col=mix(tb*xb,ta*xa,m); vec3 dn=mix(nb,na,m)*vec3(1.,1.,1.);
  if(uSatOn>.5&&dist>300.){ float sw=smoothstep(300.,2600.,dist)*(1.-on)*(1.-sn*.9); col=mix(col,sg,sw*(uWinter>.5?.8:1.)); }
  if(sf<.5&&rd.w>.5&&uFar<.5){ float hw=rd.z-rd.x, fr=fwidth(rd.x); float ln=smoothstep(.075+fr,.05,abs(rd.x+.42))*step(2.7,hw)*step(rd.x,0.)*(1.-smoothstep(.5,.85,n2(vW.xz*1.9)))*(1.-smoothstep(60.,130.,dist))*(1.-sn); col=mix(col,vec3(.50,.49,.45),ln*.8); dn.xy*=mix(1.,.45,on); } // painted edge, smoother tar
  float hgt=mix(nb.z,na.z,m); gRough=mix(.93,.78,on*(sf<.5?1.:0.)); if((m>.5?a:b)==5) gRough=.62;
  // rain: darker, glossier, puddles in the ruts and hollows
  float wet=uWet; if(wet>0.){ float pud=smoothstep(.56,.70,n2(vW.xz*.55)*.6+(1.-hgt)*.35+rut*.32)*on*wet; col*=mix(1.,.58,wet*(1.-sn)); gRough=mix(gRough,.42,wet*.7); gRough=mix(gRough,.05,pud); dn.xy*=1.-pud*.95; col=mix(col,col*.55,pud); }
  float str=(1.-smoothstep(5.,110.,dist))*.72; vec3 T=normalize(vec3(1.,0.,0.)-Ng*Ng.x), Bt=cross(T,Ng)*-1.; if(side&&(m>.5?a:b)==1){ T=an.x>an.z?vec3(0.,0.,1.):vec3(1.,0.,0.); Bt=vec3(0.,-1.,0.); } gN=normalize(Ng+(T*dn.x+Bt*dn.y)*str); gAO*=mix(1.,.72+.36*hgt,dk);
  return col; }
`;

export class Terrain {
  constructor(field, pool, Q, time) { this.f = field; this.pool = pool; this.Q = Q; this.time = time; this.group = new THREE.Group(); this.farGroup = new THREE.Group(); this.nodes = new Map(); this.vis = new Set(); }
  async load(satUrl, renderer) {
    const Q = this.Q, F = this.f, aniso = Math.min(Q.aniso, renderer.capabilities.getMaxAnisotropy()); const [tC, tN, means] = await layerArrays(Q.tex, aniso); if (this.dead) return;
    const sat = new THREE.Texture(this.satImg = await image(satUrl, { label: 'the satellite picture' })); sat.needsUpdate = true; if (this.dead) return; sat.colorSpace = THREE.SRGBColorSpace; sat.flipY = false; sat.anisotropy = 4;
    const far = F.pack.far, sun = skyU.uSunDir.value; await new Promise((r) => setTimeout(r)); this.lm = lightMap(F.h, 1025, 16, sun, far, 513, 192); const nrm = dataTex(this.lm, 1025, THREE.RGBAFormat); skyU.uSunMap.value = this.sunTex = nrm; await new Promise((r) => setTimeout(r)); if (this.dead) return;
    const fnrm = dataTex(lightMap(far, 513, 192, sun), 513, THREE.RGBAFormat);
    const u = { tC: { value: tC }, tN: { value: tN }, uMean: { value: means }, uSnowLine: { value: F.snowLine }, uWinter: { value: F.season === 'winter' ? 1 : 0 }, uWet: { value: F.season === 'monsoon' ? 1 : 0 } };
    const pt = Array.from({ length: 8 }, () => new THREE.Vector4()), pd = Array.from({ length: 8 }, () => new THREE.Vector2(1, 0)); u.uPort = { value: pt }; u.uPortD = { value: pd }; this.port = [pt, pd]; this.mat = this.material({ ...u, tSat: { value: sat }, tNrm: { value: nrm }, tRoad: { value: roadTex(F, Q.road) }, tCov: { value: coverTex(F.pack.cover, 1024) }, uFar: { value: 0 }, uSize: { value: SIZE }, uSatOn: { value: 1 } });
    this.farMat = this.material({ ...u, tSat: { value: sat }, tNrm: { value: fnrm }, tRoad: this.mat.U.tRoad, tCov: { value: coverTex(F.pack.farCover, 512) }, uFar: { value: 1 }, uSize: { value: 98304 }, uSatOn: { value: 0 } });
    // shared index with skirts
    const ix = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * M + i; (i + j) & 1 ? ix.push(a, a + M, a + 1, a + 1, a + M, a + M + 1) : ix.push(a, a + M, a + M + 1, a, a + M + 1, a + 1); }
    const sk = (base, get, flip) => { for (let i = 0; i < N; i++) { const a = get(i), b = get(i + 1), c = base + i, d = base + i + 1; flip ? ix.push(a, b, c, b, d, c) : ix.push(a, c, b, b, c, d); } }; const o = M * M; sk(o, (i) => i, true); sk(o + M, (i) => N * M + i, false); sk(o + 2 * M, (i) => i * M, false); sk(o + 3 * M, (i) => i * M + N, true);
    this.index = new THREE.BufferAttribute(new Uint16Array(ix), 1); this.farMesh();
  }
  material(U) {
    const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0 }); m.U = U; m.defines = { ...m.defines, OWN_SUN: '' };
    airy(m, (s) => { Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRd; varying vec3 vW; varying vec3 vNr; varying vec4 vRd;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz; vNr=normal; vRd=aRd;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG).replace('#include <map_fragment>', 'diffuseColor.rgb=ground(cameraPosition-vW);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);')
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=gSun;')).replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=gAO*mix(.55,1.,gSun*.4+.6); reflectedLight.indirectSpecular*=gAO;'); });
    m.customProgramCacheKey = () => 'terrain'; return m;
  }
  /** 0..1 sun visibility from the mountains at x,z */
  sunAt(x, z) { const i = Math.max(0, Math.min(1024, Math.round((x + HALF) / 16))), j = Math.max(0, Math.min(1024, Math.round((z + HALF) / 16))); const v = this.lm[(j * 1025 + i) * 4 + 2] / 255; return Math.max(0, Math.min(1, (v - .12) / .76)); }
  farMesh() {
    const n = 513, h = this.f.pack.far, P = new Float32Array(n * n * 3), Nr = new Float32Array(n * n * 3), R = new Float32Array(n * n * 4), ix = [], H = 49152; const E = 8192;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const x = i * 192 - H, z = j * 192 - H, ins = Math.min(E - Math.abs(x), E - Math.abs(z)), r2 = x * x + z * z; P[k * 3] = x; P[k * 3 + 1] = h[k] - (ins > -100 ? 40 + Math.max(0, ins) * .35 : 0) - r2 / 14.8e6; P[k * 3 + 2] = z; Nr[k * 3 + 1] = 1; R[k * 4] = 20; }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const x = i * 192 - H, z = j * 192 - H; if (x > -E + 260 && x + 192 < E - 260 && z > -E + 260 && z + 192 < E - 260) continue; const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nr, 3)); g.setAttribute('aRd', new THREE.BufferAttribute(R, 4)); g.setIndex(ix); const m = new THREE.Mesh(g, this.farMat); m.frustumCulled = false; this.farGroup.add(m);
  }
  node(x, z, s) { const k = s + ':' + x + ':' + z; let n = this.nodes.get(k); if (!n) { n = { k, x, z, s, mesh: null, req: false, used: 0 }; this.nodes.set(k, n); } n.used = this.tick; return n; }
  want(n, d) { if (n.mesh || n.req) return !!n.mesh; n.req = true; this.pool.run({ t: 'chunk', x: n.x, z: n.z, s: n.s }, n.s >= 2048 ? -1e6 : d - n.s, (r) => {
    if (this.dead) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(r.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(r.Nr, 4, true)); g.setAttribute('aRd', new THREE.BufferAttribute(r.R, 4)); g.setIndex(this.index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(n.s / 2, (r.hi - r.lo) / 2, n.s / 2), Math.hypot(n.s * .7072, (r.hi - r.lo) / 2 + n.s * .05)); g.boundingBox = new THREE.Box3(new THREE.Vector3(0, -n.s * .05, 0), new THREE.Vector3(n.s, r.hi - r.lo, n.s));
    const m = new THREE.Mesh(g, this.mat); m.position.set(n.x, r.lo, n.z); m.receiveShadow = n.s <= 256; m.castShadow = n.s <= 64; m.visible = false; m.matrixAutoUpdate = false; m.updateMatrix(); n.lo = r.lo; n.hi = r.hi; n.mesh = m; this.group.add(m); }); return false; }
  update(cam) {
    this.tick = (this.tick || 0) + 1; const show = new Set(), L = this.Q.lod; let miss = 0;
    const visit = (x, z, s) => { const n = this.node(x, z, s), dx = Math.max(0, Math.abs(cam.x - x - s / 2) - s / 2), dz = Math.max(0, Math.abs(cam.z - z - s / 2) - s / 2), dy = n.mesh ? Math.max(0, n.lo - cam.y, cam.y - n.hi) : 0, d = Math.hypot(dx, dy, dz); const ok = this.want(n, d);
      if (s > 16 && d < s * L) { const h = s / 2, before = [...show]; let all = true; const kids = []; for (const [a, b] of [[x, z], [x + h, z], [x, z + h], [x + h, z + h]]) { const r = visit(a, b, h); if (!r) all = false; else kids.push(r); } if (all) return kids.flat(); miss++; if (ok) return [n]; return kids.length === 4 ? kids.flat() : null; }
      return ok ? [n] : (miss++, null); };
    const r = visit(-HALF, -HALF, SIZE); if (r) for (const n of r) show.add(n); if (show.size) { for (const n of this.vis) if (!show.has(n)) n.mesh.visible = false; for (const n of show) n.mesh.visible = true; this.vis = show; }
    if (this.nodes.size > 900 && this.tick % 60 === 0) for (const n of this.nodes.values()) if (n.mesh && !show.has(n) && n.used < this.tick - 240) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); this.nodes.delete(n.k); }
    this.missing = miss; return miss;
  }
  dispose() { this.dead = true; if (skyU.uSunMap.value === this.sunTex) skyU.uSunMap.value = skyU.white.value; }
}
