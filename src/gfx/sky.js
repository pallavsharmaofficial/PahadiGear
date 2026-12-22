import * as THREE from 'three';
const C = (h) => new THREE.Color(h);
// One sky function drives the dome, the haze and the reflections, so distant ranges melt into the right colour.
export const TIMES = {
  dawn:   { el: 7, az: 82, sun: C('#ffb27a'), I: 2.6, zen: C('#3e6fae'), hor: C('#f0b796'), haze: C('#b9a4a6'), amb: 1.1, ex: 1.2 },
  day:    { el: 52, az: 150, sun: C('#fff2df'), I: 4.3, zen: C('#1b55ad'), hor: C('#a9cbe8'), haze: C('#93b4d6'), amb: 1.35, ex: .95 },
  golden: { el: 13, az: 262, sun: C('#ffc288'), I: 3.6, zen: C('#2f62a8'), hor: C('#f2cfa2'), haze: C('#b8aaa6'), amb: 1.2, ex: 1.14 },
  night:  { el: 38, az: 200, sun: C('#8fa9d8'), I: .75, zen: C('#0a1224'), hor: C('#1c2b45'), haze: C('#131f36'), amb: 1.7, ex: 1.35 },
};
export const skyU = { uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: C('#fff') }, uZen: { value: C('#fff') }, uHor: { value: C('#fff') }, uHaze: { value: C('#fff') }, uFogD: { value: 1 / 22000 }, uFogH: { value: 2600 }, uBaseY: { value: 2000 }, uCloud: { value: .4 }, uTime: { value: 0 }, uNight: { value: 0 }, uSunMap: { value: null } };
{ const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); t.needsUpdate = true; skyU.uSunMap.value = t; skyU.white = { value: t }; }
const PARS = /* glsl */`
uniform vec3 uSunDir,uSunCol,uZen,uHor,uHaze; uniform float uFogD,uFogH,uBaseY;
vec3 skyBase(vec3 d){ float h=max(d.y,0.); float s=max(dot(d,uSunDir),0.); vec3 c=mix(uHor,uZen,1.-exp(-h*3.6)); c=mix(c,uHor*1.06,exp(-h*11.)*.75);
  c+=uSunCol*(pow(s,6.)*.10+pow(s,48.)*.16)*(1.-.5*h); return c; }
vec3 applyAir(vec3 col, vec3 wp, vec3 cam){ vec3 v=wp-cam; float L=length(v); vec3 d=v/max(L,1e-3); float a=(cam.y-uBaseY)/uFogH, k=d.y/uFogH; float t=abs(k)<1e-7?L:(1.-exp(-k*L))/k; float od=uFogD*exp(-max(a,-1.))*max(t,0.); 
  vec3 ex=exp(-od*vec3(.72,1.,1.42)); float s=max(dot(d,uSunDir),0.); vec3 ins=mix(uHaze,uHor,.25+.4*smoothstep(0.,12.,od*8.))+uSunCol*pow(s,8.)*.16; return col*ex+ins*(1.-ex); }`;
export const AIR = PARS;
// haze replaces three's fog everywhere
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vAirP;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vec4 airP=vec4(transformed,1.);\n#ifdef USE_INSTANCING\n airP=instanceMatrix*airP;\n#endif\n vAirP=(modelMatrix*airP).xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n varying vec3 vAirP; uniform sampler2D uSunMap;\n' + PARS + '\n#endif';
// everything on the ground loses the sun behind a mountain, using the terrain's own light map
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n#if defined(USE_FOG) && !defined(OWN_SUN)\n directLight.color*=smoothstep(.12,.88,texture2D(uSunMap,vAirP.xz/16384.+.5).z);\n#endif');
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb=applyAir(gl_FragColor.rgb,vAirP,cameraPosition);\n#endif';
/** Give a material the shared haze uniforms. */
export function airy(mat, more) { mat.fog = true; const prev = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { Object.assign(s.uniforms, skyU); prev?.call(mat, s, r); more?.(s, r); }; return mat; }

export function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { ...skyU, uEnv: { value: 0 } }, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.); gl_Position=p.xyww; }',
    fragmentShader: PARS + /* glsl */`varying vec3 vD; uniform float uCloud,uTime,uNight,uEnv;
    float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
    float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
    void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d); float s=max(dot(d,uSunDir),0.);
      if(uNight>.5&&d.y>0.){ vec2 q=vec2(atan(d.z,d.x)*180.,asin(d.y)*180.); vec2 id=floor(q); float r=h2(id); vec2 f=fract(q)-.5-(vec2(h2(id+7.),h2(id+3.))-.5)*.6; c+=vec3(.9,.95,1.)*step(.955,r)*smoothstep(.16,.0,length(f))*(r-.95)*16.*smoothstep(.0,.25,d.y); float mw=fbm(vec2(dot(d,vec3(.6,.3,.7))*9.,dot(d,vec3(-.7,.5,.3))*3.)); c+=vec3(.045,.05,.075)*exp(-pow(dot(d,normalize(vec3(.5,.35,-.6))),2.)*14.)*mw*1.6; }
      if(d.y>.012&&uCloud>0.){ vec2 q=d.xz/(d.y+.09)*1.15+uTime*.0016; float w=fbm(q*.55+3.); float n=fbm(q+w*1.1); float k=smoothstep(.72-uCloud*.42,.95-uCloud*.25,n); float l=fbm(q+w*1.1+uSunDir.xz*.16); float lit=clamp((n-l)*3.2+.62,0.,1.); vec3 cc=mix(uHaze*.62+uZen*.12,uSunCol*.62+uHor*.5,lit); cc+=uSunCol*pow(s,10.)*(1.-k)*.6; c=mix(c,cc,k*smoothstep(.012,.14,d.y)*.93); }
      if(uEnv<.5) c+=uSunCol*(smoothstep(.99985,.99996,s)*14.+pow(s,900.)*1.6);
      if(uEnv>.5){ float g=dot(c,vec3(.3,.5,.2)); c=mix(c,vec3(g)*vec3(1.02,1.,.97),.55); if(d.y<0.) c=mix(c,(uHaze*.25+uSunCol*.16)*vec3(1.,.93,.82),smoothstep(.02,-.2,d.y)); } else if(d.y<0.) c=mix(c,uHaze*.55,smoothstep(0.,-.25,d.y));
      gl_FragColor=vec4(c,1.); 
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m); mesh.frustumCulled = false; mesh.renderOrder = -10; return mesh;
}
export function setTime(name, season) {
  const t = TIMES[name], U = skyU, e = t.el * Math.PI / 180, a = t.az * Math.PI / 180, mon = season === 'monsoon', lin = (c) => c.clone();
  U.uSunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); U.uSunCol.value.copy(t.sun).multiplyScalar(name === 'night' ? .25 : 1); U.uZen.value.copy(lin(t.zen)); U.uHor.value.copy(lin(t.hor)); U.uHaze.value.copy(lin(t.haze));
  if (mon && name !== 'night') { for (const k of ['uZen', 'uHor', 'uHaze']) { const c = U[k].value, g = c.r * .3 + c.g * .5 + c.b * .2; c.lerp(new THREE.Color(g, g * 1.03, g * 1.08), .75).multiplyScalar(.8); } U.uSunCol.value.multiplyScalar(.4); }
  U.uFogD.value = mon ? 1 / 1700 : season === 'winter' ? 1 / 15000 : 1 / 21000; U.uCloud.value = mon ? 1.2 : name === 'day' ? .42 : .5; U.uNight.value = name === 'night' && !mon ? 1 : 0;
  return { ...t, I: t.I * (mon ? .3 : 1), amb: t.amb * (mon ? 1.6 : 1) };
}
