import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { G } from './materials';

export type Mood = 'golden' | 'day' | 'monsoon' | 'night';
interface Preset { label: string; elev: number; az: number; sun: number; sunI: number; zen: number; hor: number; fogC: number; fogS: number; fogD: number; env: number; cloud: number; night: number; wet: number; exp: number }
export const PRESETS: Record<Mood, Preset> = {
  golden: { label: 'Golden hour', elev: 17, az: 250, sun: 0xffb673, sunI: 5.2, zen: 0x3f74b4, hor: 0xf6c08c, fogC: 0xc9b3a2, fogS: 0xffc188, fogD: 0.00062, env: 0.85, cloud: 0.42, night: 0, wet: 0, exp: 1.75 },
  day: { label: 'Dupahar', elev: 58, az: 200, sun: 0xfff1dc, sunI: 5.0, zen: 0x2f6fb8, hor: 0xc4d6e0, fogC: 0xbccbd2, fogS: 0xe8e2d2, fogD: 0.0005, env: 0.9, cloud: 0.36, night: 0, wet: 0, exp: 1.2 },
  monsoon: { label: 'Monsoon', elev: 40, az: 230, sun: 0xcfdce4, sunI: 0.9, zen: 0x5a6a74, hor: 0x9aa8ac, fogC: 0x8c9a9f, fogS: 0xa3b0b3, fogD: 0.0017, env: 1.15, cloud: 0.95, night: 0.22, wet: 1, exp: 1.55 },
  night: { label: 'Raat', elev: 38, az: 140, sun: 0x9db8e8, sunI: 0.28, zen: 0x070b18, hor: 0x3a2a26, fogC: 0x1d1a20, fogS: 0x2a2630, fogD: 0.0007, env: 0.8, cloud: 0.5, night: 1, wet: 0.28, exp: 1.9 },
};
const FS = /* glsl */`
varying vec3 vD;uniform vec3 uSun,uZen,uHor,uSunC;uniform float uCloud,uNight,uTime,uDisc;uniform sampler2D uNoise;
void main(){vec3 d=normalize(vD);float y=max(d.y,0.);vec3 c=mix(uHor,uZen,pow(smoothstep(0.,.75,y),.55));float s=max(dot(d,uSun),0.);
 c+=uSunC*(pow(s,6.)*.16+pow(s,40.)*.3)*(1.-uNight)*(1.-uCloud*.6);
 vec2 p=d.xz/(d.y+.13)*.055+uTime*.0004;float n=texture2D(uNoise,p).r*.6+texture2D(uNoise,p*2.7+.3).g*.3+texture2D(uNoise,p*7.1).a*.14;
 float th=mix(.68,.28,uCloud),cl=smoothstep(th,th+.24,n)*smoothstep(.0,.2,d.y);float n2=texture2D(uNoise,p+uSun.xz*.012).r*.6+texture2D(uNoise,p*2.7+.3+uSun.xz*.03).g*.3;
 vec3 lit=mix(uHor*1.05,uSunC*.95+uHor*.25,clamp((n-n2)*3.+.45,0.,1.));lit=mix(lit,uHor*.75,uCloud*.7);lit=mix(lit,uHor*.9,uNight);c=mix(c,lit,cl*.85);
 if(uNight>.5){vec3 g=floor(d*210.);float h=fract(sin(dot(g,vec3(12.9,78.2,37.7)))*43758.5);c+=step(.9985,h)*(1.-cl)*y*.8;}
 c+=uSunC*uDisc*smoothstep(.99955,.9998,s)*mix(30.,2.,uNight)*(1.-cl*.9)*(1.-step(.9,uCloud));
 c=mix(c,uHor*.8,smoothstep(.0,-.12,d.y));gl_FragColor=vec4(c,1.);}`;
export class Sky {
  sun = new SunLight(0xffffff, 4); hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a66, 0.25); mesh: THREE.Mesh; exposure = 1; mood: Mood = 'golden';
  private mat: THREE.ShaderMaterial; private env: THREE.Scene; private pm: THREE.PMREMGenerator; private rt?: THREE.WebGLRenderTarget;
  constructor(private scene: THREE.Scene, r: THREE.WebGLRenderer, shadow: number, far: number) {
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { uSun: G.uSun, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uCloud: { value: 0 }, uNight: G.uNight, uTime: G.uTime, uDisc: { value: 1 }, uNoise: G.uNoise }, vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: FS });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 50; scene.add(this.mesh);
    const s = this.sun.shadow; this.sun.castShadow = shadow > 0; if (shadow) s.mapSize.set(shadow, shadow); s.camera.far = far; s.bias = -0.0004; s.normalBias = 0.06; s.radius = 2;
    scene.add(this.sun, this.hemi); this.env = new THREE.Scene(); this.env.add(new THREE.Mesh(this.mesh.geometry, this.mat)); this.pm = new THREE.PMREMGenerator(r);
  }
  set(m: Mood) {
    this.mood = m; const p = PRESETS[m], u = this.mat.uniforms, e = p.elev * Math.PI / 180, a = p.az * Math.PI / 180;
    G.uSun.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); this.sun.position.copy(G.uSun.value); this.sun.color.set(p.sun); this.sun.intensity = p.sunI;
    u.uZen.value.set(p.zen); u.uHor.value.set(p.hor); u.uSunC.value.set(p.sun).multiplyScalar(m === 'night' ? 0.3 : 1); u.uCloud.value = p.cloud;
    G.uNight.value = p.night; G.uWet.value = p.wet; G.uFogC.value.set(p.fogC); G.uFogS.value.set(p.fogS); G.uFogD.value = p.fogD; this.exposure = p.exp;
    this.hemi.color.set(p.hor); this.hemi.intensity = m === 'night' ? 0.35 : m === 'golden' ? 0.45 : 0.35;
    u.uDisc.value = 0; const old = this.rt; this.rt = this.pm.fromScene(this.env, 0.02, 0.1, 1000); u.uDisc.value = 1; this.scene.environment = this.rt.texture; this.scene.environmentIntensity = p.env; old?.dispose();
  }
}
/** GPU rain streaks around the camera */
export class Rain {
  mesh: THREE.LineSegments;
  constructor(n = 5000) {
    const p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random() * 40, y = Math.random() * 20, z = Math.random() * 40; p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 1));
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: G.uTime, uVel: { value: new THREE.Vector3() } }, vertexShader: 'attribute float aE;uniform float uTime;uniform vec3 uVel;varying float vA;void main(){vec3 p=position;vec3 v=vec3(-2.,-17.,1.);p+=v*uTime;p=mod(p-cameraPosition+vec3(20.,8.,20.),vec3(40.,20.,40.))+cameraPosition-vec3(20.,8.,20.);p+=(v-uVel)*aE*.028;vec4 m=viewMatrix*vec4(p,1.);vA=smoothstep(22.,4.,-m.z)*.32*(1.-aE*.6);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying float vA;void main(){gl_FragColor=vec4(vec3(.75,.82,.86),vA);}' }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 60;
  }
  vel(x: number, y: number, z: number) { ((this.mesh.material as THREE.ShaderMaterial).uniforms.uVel.value as THREE.Vector3).set(x, y, z); }
}
