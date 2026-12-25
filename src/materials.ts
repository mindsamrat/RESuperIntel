import * as THREE from 'three';

export const NL = 20;
/** Uniforms shared by every material */
export const G = {
  uTime: { value: 0 }, uWet: { value: 0 }, uNight: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uFogC: { value: new THREE.Color() }, uFogS: { value: new THREE.Color() }, uFogD: { value: 0.0006 },
  uLamp: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -100, 0, 0)) }, uLampC: { value: new THREE.Color(1, 0.62, 0.3) }, uCenter: { value: new THREE.Vector3() }, uNoise: { value: null as THREE.Texture | null }, uSat: { value: null as THREE.Texture | null },
};
export const FOG = /* glsl */`
uniform vec3 uSun,uFogC,uFogS;uniform float uFogD;
vec3 aerial(vec3 col,vec3 w,vec3 cam){vec3 r=w-cam;float d=length(r);r/=d;const float k=.0075;float t=r.y*d*k;float od=uFogD*d*exp(-max(cam.y,0.)*k)*(abs(t)>1e-3?(1.-exp(-t))/t:1.);
 float s=max(dot(r,uSun),0.);return mix(mix(uFogC,uFogS,s*s*s*.85+pow(s,24.)*.15),col,exp(-od));}`;

interface Hooks { vpars?: string; vert?: string; fpars?: string; map?: string; rough?: string; metal?: string; normal?: string; emis?: string; end?: string; out?: string; uniforms?: Record<string, THREE.IUniform>; key: string; begin?: string }
export function patch<T extends THREE.Material>(m: T, h: Hooks): T {
  (m as unknown as { fog: boolean }).fog = false;
  m.customProgramCacheKey = () => h.key;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, h.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;uniform float uTime,uNight,uWet;uniform vec3 uCenter;\n${h.vpars ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${h.begin ?? ''}`)
      .replace('#include <fog_vertex>', `vW=transpose(mat3(viewMatrix))*(mvPosition.xyz-viewMatrix[3].xyz);\n${h.vert ?? ''}`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;uniform float uTime,uNight,uWet;uniform sampler2D uNoise;uniform vec4 uLamp[${NL}];uniform vec3 uLampC;\n${FOG}\n${h.fpars ?? ''}`)
      .replace('#include <fog_fragment>', `gl_FragColor.rgb=aerial(gl_FragColor.rgb,vW,cameraPosition);${h.out ?? ''}`);
    if (h.map) f = f.replace('#include <map_fragment>', h.map);
    if (h.rough) f = f.replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness;${h.rough}`);
    if (h.metal) f = f.replace('#include <metalnessmap_fragment>', `float metalnessFactor=metalness;${h.metal}`);
    if (h.normal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${h.normal}`);
    if (h.emis) f = f.replace('#include <emissivemap_fragment>', h.emis);
    f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if(uNight>.01){vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz);vec3 sum=vec3(0.);for(int i=0;i<${NL};i++){vec3 l=uLamp[i].xyz-vW;float d2=dot(l,l);float a=uLamp[i].w/(9.+d2)*smoothstep(1500.,300.,d2);l*=inversesqrt(d2);sum+=a*max(dot(wn,l)*.8+.2,0.)*smoothstep(.05,.45,l.y);}reflectedLight.directDiffuse+=sum*uLampC*uNight*diffuseColor.rgb*42.;}${h.end ?? ''}`);
    s.fragmentShader = f;
  };
  return m;
}

/** Sentinel-2 surface reflectance for the whole map, 10 m per pixel */
const SAT = 'uniform sampler2D uSat;vec3 sat(vec2 p){return texture(uSat,(p+vec2(6600.,6400.))/vec2(10600.,20700.)).rgb*.5+.012;}';
export const KIND_V = 'attribute float aKind;attribute vec2 aUv;varying float vK;varying vec2 vU;';
export function groundMat(tex: THREE.DataArrayTexture, marks: boolean) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  if (marks) { m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -6; }
  return patch(m, {
    key: 'ground' + marks, uniforms: { uG: { value: tex } }, vpars: KIND_V, vert: 'vK=aKind;vU=aUv;',
    fpars: SAT + `precision highp sampler2DArray;uniform sampler2DArray uG;varying float vK;varying vec2 vU;float gH=0.,gPud=0.;
      float ripple(vec2 p){vec2 i=floor(p),f=fract(p)-.5;float h=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5);float t=fract(uTime*1.3+h);float d=length(f+vec2(h,fract(h*7.))*.4-.2);return sin((d-t*.45)*60.)*smoothstep(.09,.0,abs(d-t*.45))*(1.-t);}`,
    map: `int k=int(vK+.5);vec3 gn=normalize(cross(dFdx(vW),dFdy(vW)));bool side=abs(gn.y)<.6;vec2 p=side?vU:vW.xz;
      vec4 n1=texture(uNoise,vW.xz*.011),n2=texture(uNoise,vW.xz*.057);
      int ly=k>5?6:k;float sc=k==2||k==3?.31:k==5?.4:.25;vec4 t=texture(uG,vec3(p*sc,float(ly)));
      if(k==0||k==3||k==2){vec4 t2=texture(uG,vec3(p*sc*.23+.37,float(ly)));t.rgb=mix(t.rgb,t2.rgb,.4);}
      vec3 c=t.rgb;gH=t.a;
      if(!side&&(k==2||k==3)){vec3 s=sat(vW.xz+(n1.rg-.5)*9.);float veg=smoothstep(-.03,.08,(s.g-s.r)/(s.g+s.r)+(n2.g-.5)*.12);vec3 a=texture(uG,vec3(p*.31,2.)).rgb/max(textureLod(uG,vec3(.5,.5,2.),9.).rgb,.01),b=texture(uG,vec3(p*.31,3.)).rgb/max(textureLod(uG,vec3(.5,.5,3.),9.).rgb,.01);c=s*mix(a,b*vec3(.95,1.12,.8),veg)*1.25;}
      if(k==0){float patchy=smoothstep(.56,.6,n1.g)*.35;c*=(.78+n1.r*.55)*(1.-patchy*.5);c=mix(c,vec3(.115,.095,.07),smoothstep(.5,.78,n2.r)*.2);c=mix(c,c*.5,smoothstep(.66,.74,n2.a)*.5);}
      else if(k==1){c*=.7+n1.g*.55;c*=mix(1.,.55,smoothstep(.58,.75,n2.r));}
      else if(k==2||k==3)c*=.75+n1.r*.5;
      else if(k==6){c*=.62+n2.g*.6;if(side)c*=mix(1.,.55,smoothstep(.45,.8,texture(uNoise,vec2(vU.x*.09,vU.y*.05)).r));}
      else if(k==7){float s=step(.5,fract(vU.x*.5));c=mix(vec3(.02),vec3(.62,.36,.02),s)*(.45+n2.g*.7);c=mix(c,t.rgb*.38,smoothstep(.62,.74,n2.a*.7+n1.g*.4));}
      else if(k>=8){float w=smoothstep(.62,.42,texture(uNoise,vW.xz*.21).g*.6+n1.b*.2+t.a*.12);c=k==8?vec3(.74,.73,.68):vec3(.78,.5,.05);c*=.6+n2.g*.5;diffuseColor.a=1.;if(w<.35)discard;}
      gPud=side?0.:uWet*(k==0||k==8||k==9?smoothstep(.40,.60,n2.r*.62+n1.g*.4)*.85+.15:k==1||k==6?.35:k==2?.3*n2.g:0.);
      diffuseColor.rgb=c*mix(1.,.45,uWet*(k==3||k==4?.4:.9));`,
    rough: 'roughnessFactor=mix(k==7||k==1?.82:.94,.5,uWet*.7);roughnessFactor=mix(roughnessFactor,.07,gPud);',
    normal: `if(k<8&&!side){float bs=.0055*(1.-gPud)*smoothstep(45.,8.,length(vViewPosition));if(bs>1e-5){const float E=.014;vec2 g=vec2(texture(uG,vec3((p+vec2(E,0.))*sc,float(ly))).a,texture(uG,vec3((p+vec2(0.,E))*sc,float(ly))).a)-gH;normal=normalize(normal-(viewMatrix*vec4(g.x,0.,g.y,0.)).xyz*bs/E*1.3);}}
      if(gPud>.2&&length(vViewPosition)<26.){float a=ripple(vW.xz*2.3)+ripple(vW.xz*3.1+7.);normal=normalize(normal+a*.12*gPud*vec3(dFdx(vW.x)+.3,0.,.3));}`,
    end: 'if(k==7)reflectedLight.directSpecular*=.5;', out: 'gl_FragColor.a=1.-gPud;',
  });
}
export function wallMat(tex: THREE.DataArrayTexture) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 1 }), {
    key: 'wall', uniforms: { uF: { value: tex } }, vpars: 'attribute vec4 aFac;attribute vec3 aTint;attribute vec2 aUv;varying vec4 vF;varying vec3 vT;varying vec2 vU;', vert: 'vF=aFac;vT=aTint;vU=aUv;',
    fpars: 'precision highp sampler2DArray;uniform sampler2DArray uF;varying vec4 vF;varying vec3 vT;varying vec2 vU;float gG=0.;vec3 gE=vec3(0.);float h21(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5);}',
    map: `int ly=int(vF.x*255.+.5);float seed=floor(vF.y*255.+.5);bool shop=ly==11||ly==12;bool roof=ly>=13;vec4 t=texture(uF,vec3(vU/4.,float(ly)));gG=roof?0.:t.a;
      vec3 c=t.rgb;if(!shop)c*=mix(vT,vec3(1.),shop?1.:gG*.8);
      vec4 n=texture(uNoise,vec2((vW.x+vW.z)*.031,vW.y*.02+seed*.1)),st=texture(uNoise,vec2((vW.x-vW.z)*.13+seed*.37,vW.y*.012));
      float gr=vF.z;if(roof){c*=.6+.7*texture(uNoise,vW.xz*.05).r;}else{float mold=smoothstep(.42,.72,st.r*.6+n.g*.45+.12*smoothstep(4.,0.,vW.y));c*=1.-mold*gr*.62*(1.-gG*.6);c*=mix(.72,1.,smoothstep(0.,1.6,vW.y));c*=.86+.28*n.r;}
      vec2 cell=floor(vU+1e-3);float h=h21(cell+seed*1.7),h2=h21(cell.yx+seed*.3);
      if(uNight>.01&&!roof){if(shop)gE=pow(t.rgb,vec3(.8))*gG*2.2*step(h21(vec2(floor(vU.x),seed)),.86);else{float on=step(h,ly==4?.42:.5);vec3 lc=h2<.4?vec3(1.,.55,.22):h2<.75?vec3(.85,.95,1.):vec3(1.,.78,.5);gE=lc*on*gG*(.35+h2*.9)*(ly==4?.8:1.);}gE*=uNight;}
      diffuseColor.rgb=c*(uWet>.01?mix(1.,.72,uWet*(1.-gG)):1.);`,
    rough: 'roughnessFactor=shop?.75:mix(roof?.95:mix(.92,.6,uWet*.6),.1,gG*(ly==4||ly==5?1.:.75));if(roof)roughnessFactor=mix(.95,.25,uWet*texture(uNoise,vW.xz*.03).g);', metal: 'metalnessFactor=shop?0.:gG*(ly==4?.75:ly==5?.45:.2);',
    emis: 'totalEmissiveRadiance+=gE;',
  });
}
const PV = 'attribute vec4 aMat;varying vec4 vM;';
/** Vertex-coloured PBR for props, vehicles, bike and people. aMat = rough, metal, emissive, paint mask */
export function propMat(o: { key?: string; begin?: string; vpars?: string; clear?: boolean; double?: boolean } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
  patch(m, { key: 'prop' + (o.key ?? ''), vpars: PV + (o.vpars ?? ''), vert: 'vM=aMat;', begin: o.begin, fpars: 'varying vec4 vM;', rough: 'roughnessFactor=mix(vM.x,vM.x*.55,uWet);', metal: 'metalnessFactor=vM.y;', emis: 'totalEmissiveRadiance+=vColor.rgb*(vM.z>.75?(vM.z-.75)*16.:vM.z*uNight*14.);' });
  const f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f(s, r); s.vertexShader = s.vertexShader.replace('#include <color_vertex>', `vColor=vec4(color.rgb,1.);\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb*=mix(vec3(1.),instanceColor.rgb,aMat.w);\n#endif`).replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\n#ifndef USE_INSTANCING_COLOR\n#endif'); };
  return m;
}
export function leafMat(tex: THREE.Texture, key: string) {
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75, alphaToCoverage: true });
  return patch(m, { key: 'leaf' + key, vpars: 'varying float vB;', begin: 'vec3 ip=instanceMatrix[3].xyz;float wv=(uv.x+uv.y-1.);transformed+=vec3(sin(uTime*1.7+ip.x+position.y),.0,cos(uTime*1.3+ip.z+position.x))*(.05+uWet*.12)*(position.y*.12);vB=fract(ip.x*.37+ip.z*.71);', fpars: 'varying float vB;',
    end: 'float back=max(dot(normalize(vW-cameraPosition),uSun),0.);reflectedLight.directDiffuse+=diffuseColor.rgb*uFogS*back*back*.35*(1.-uNight);reflectedLight.indirectDiffuse*=.75;', rough: 'diffuseColor.rgb*=mix(vec3(.66,.72,.6),vec3(.98,.9,.68),vB);' });
}
/** Unlit-ish emissive boards */
export function boardMat(tex: THREE.Texture, glow: number) { return patch(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }), { key: 'board' + glow, emis: `totalEmissiveRadiance+=diffuseColor.rgb*uNight*${glow.toFixed(2)};` }); }
export function farMat() {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { key: 'far', vpars: 'uniform float uR;', uniforms: { uR: farR }, begin: 'if(max(abs(floor(position.x/256.)*256.+128.-uCenter.x),abs(floor(position.z/256.)*256.+128.-uCenter.z))<uR)transformed=vec3(0.,-9e3,0.);', rough: '{vec3 gn=normalize(cross(dFdx(vW),dFdy(vW)));if(abs(gn.y)>.6)diffuseColor.rgb=sat(vW.xz);}', fpars: SAT + 'float hh(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5);}',
    emis: 'if(vW.y>1.&&uNight>.01){vec2 q=floor(vec2((vW.x+vW.z)/3.2,vW.y/3.2));totalEmissiveRadiance+=vec3(1.,.72,.42)*step(.62,hh(q))*uNight*.35;}' });
}
export const farR = { value: 900 };
export function waterMat() {
  return patch(new THREE.MeshStandardMaterial({ color: 0x2c4a4c, roughness: 0.16, metalness: 0.0 }), { key: 'water', normal: `{vec2 p=vW.xz;float f=smoothstep(1600.,40.,length(vViewPosition));vec2 a=texture(uNoise,p*.021+uTime*.006).rg-.5,b=texture(uNoise,p*.067-uTime*vec2(.011,.007)).ga-.5,c=texture(uNoise,p*.0037+uTime*.0012).rg-.5;vec3 wn=normalize(vec3((a.x*.5+b.x*.35)*f+c.x*.05,1.,(a.y*.5+b.y*.35)*f+c.y*.05));normal=normalize((viewMatrix*vec4(wn,0.)).xyz);}` });
}
