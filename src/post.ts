/** HDR pipeline: MSAA scene -> half-res AO -> wet-road SSR -> bloom -> motion blur + AgX-style grade. */
import * as THREE from 'three';
const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEP = 'uniform sampler2D tD;uniform mat4 uPI;uniform float uN,uF;float lz(vec2 u){float d=texture2D(tD,u).x*2.-1.;return 2.*uN*uF/(uF+uN-d*(uF-uN));}vec3 vp(vec2 u){float z=lz(u);vec4 p=uPI*vec4(u*2.-1.,1.,1.);return p.xyz/p.z*-z;}';
export interface Quality { scale: number; ao: boolean; ssr: boolean; bloom: boolean; mb: boolean; msaa: number }
export class Post {
  private hdr: THREE.WebGLRenderTarget; private ao: THREE.WebGLRenderTarget; private comp: THREE.WebGLRenderTarget; private bl: THREE.WebGLRenderTarget[] = [];
  private q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private sc = new THREE.Scene(); private prev = new THREE.Matrix4(); private vpm = new THREE.Matrix4(); private white: THREE.DataTexture;
  private mAO; private mComp; private mDown; private mUp; private mFin; w = 1; h = 1; scale = 1;
  constructor(private r: THREE.WebGLRenderer, public ql: Quality) {
    const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.hdr = rt({ depthBuffer: true, samples: ql.msaa }); this.hdr.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.ao = rt({ type: THREE.UnsignedByteType }); this.comp = rt(); for (let i = 0; i < 6; i++) this.bl.push(rt());
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true; this.q.frustumCulled = false; this.sc.add(this.q);
    const m = (fs: string, u: Record<string, unknown>) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;\n' + fs, depthTest: false, depthWrite: false, toneMapped: false, uniforms: Object.fromEntries(Object.entries(u).map(([k, x]) => [k, { value: x }])) });
    const D = { tD: this.hdr.depthTexture, uPI: new THREE.Matrix4(), uN: 0.2, uF: 9000 };
    this.mAO = m(`${DEP}uniform vec2 uR;uniform float uPS;void main(){vec3 p=vp(v);if(p.z<-260.){gl_FragColor=vec4(1.);return;}vec3 n=normalize(cross(dFdx(p),dFdy(p)));float a=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.283,o=0.;float R=.5+min(-p.z,60.)*.022;float rs=min(uPS*R/-p.z,.16);
      for(int i=0;i<10;i++){float f=(float(i)+.5)/10.;float t=a+float(i)*2.4;vec2 u=v+vec2(cos(t),sin(t)*uR.x/uR.y)*rs*f;vec3 d=vp(u)-p;float l=dot(d,d);o+=max(dot(d,n)-.02-.0012*-p.z,0.)/(l+.02)*smoothstep(R*R*2.,0.,l);}
      o=clamp(1.-o*.22*R,0.,1.);gl_FragColor=vec4(mix(o,1.,smoothstep(120.,260.,-p.z)),clamp(-p.z/300.,0.,1.),0.,1.);}`, { ...D, uR: new THREE.Vector2(), uPS: 1 });
    this.mComp = m(`${DEP}uniform sampler2D tC,tA;uniform vec2 uR;uniform mat4 uP,uV;uniform float uAO,uSSR;
      void main(){vec4 c=texture2D(tC,v);float z=lz(v);if(uAO>.5){vec2 t=1./uR*2.;float s=0.,w=0.;for(int x=-1;x<=2;x++)for(int y=-1;y<=2;y++){vec2 q=texture2D(tA,v+(vec2(x,y)-.5)*t).rg;float k=exp(-abs(q.g*300.-min(z,300.))*1.2)+.001;s+=q.r*k;w+=k;}float a=s/w;c.rgb*=vec3(a);}
       float rf=1.-c.a;if(uSSR>.5&&rf>.08&&z<220.){vec3 p=vp(v),n=normalize((uV*vec4(0.,1.,0.,0.)).xyz);float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));vec3 V=normalize(p);
        vec3 wp=vec3(sin(p.x*7.+p.z*3.),0.,cos(p.z*5.+p.x*2.))*.008;vec3 d=normalize(reflect(V,normalize(n+wp)));float st=.35+z*.02;vec3 q=p+d*st*j;vec3 hit=vec3(0.);float ok=0.;
        for(int i=0;i<26;i++){q+=d*st;st*=1.17;if(q.z>-.2)break;vec4 s=uP*vec4(q,1.);vec2 u=s.xy/s.w*.5+.5;if(u.x<0.||u.x>1.||u.y>1.||u.y<0.)break;float dz=-q.z-lz(u);if(dz>0.&&dz<st*2.2+.4){hit=texture2D(tC,u).rgb;vec2 e=smoothstep(vec2(0.),vec2(.12),u)*smoothstep(vec2(1.),vec2(.88),u);ok=e.x*e.y;break;}}
        float fr=.06+.94*pow(1.-max(dot(-V,n),0.),5.);c.rgb=mix(c.rgb,min(hit,vec3(6.)),ok*rf*clamp(fr*1.5+.05,0.,.85)*smoothstep(220.,120.,z));}
       gl_FragColor=vec4(c.rgb,1.);}`, { ...D, tC: null, tA: null, uR: new THREE.Vector2(), uP: new THREE.Matrix4(), uV: new THREE.Matrix4(), uAO: 1, uSSR: 0 });
    this.mDown = m('uniform sampler2D t;uniform vec2 p;uniform float k;void main(){vec3 c=texture2D(t,v).rgb*4.;c+=texture2D(t,v+p).rgb+texture2D(t,v-p).rgb+texture2D(t,v+vec2(p.x,-p.y)).rgb+texture2D(t,v+vec2(-p.x,p.y)).rgb;c/=8.;if(k>0.){c=min(c,vec3(14.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(k,k*2.6,l);}gl_FragColor=vec4(c,1.);}', { t: null, p: new THREE.Vector2(), k: 0 });
    this.mUp = m('uniform sampler2D t,b;uniform vec2 p;void main(){vec3 c=texture2D(t,v+p).rgb+texture2D(t,v-p).rgb+texture2D(t,v+vec2(p.x,-p.y)).rgb+texture2D(t,v+vec2(-p.x,p.y)).rgb+2.*(texture2D(t,v+vec2(p.x,0.)).rgb+texture2D(t,v-vec2(p.x,0.)).rgb+texture2D(t,v+vec2(0.,p.y)).rgb+texture2D(t,v-vec2(0.,p.y)).rgb);gl_FragColor=vec4(c/12.*.85+texture2D(b,v).rgb,1.);}', { t: null, b: null, p: new THREE.Vector2() });
    this.mFin = m(`${DEP}uniform sampler2D tC,tB;uniform mat4 uRe;uniform float uMB,uE,uT,uB,uFade,uHurt;uniform vec2 uR;
      vec3 agx(vec3 c){const mat3 A=mat3(.842479062,.0423282422,.0423756549,.0784335999,.878468636,.0784336,.0792237451,.0791661274,.879142973);const mat3 I=mat3(1.19687901,-.0528968517,-.0529716355,-.0980208811,1.15190313,-.0980434501,-.0990297440,-.0989611768,1.15107367);
       c=A*c;c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.);vec3 x=c*c,y=x*x;c=15.5*y*x-40.14*y*c+31.96*y-6.868*x*c+.4298*x+.1191*c-.00232;float l=dot(c,vec3(.2126,.7152,.0722));c=pow(max(c,0.),vec3(1.22));c=l+1.26*(c-l);c=I*c;return clamp(c,0.,1.);}
      void main(){vec2 u=v;vec3 c;if(uMB>.001){float z=lz(v);vec3 p=vp(v);vec4 q=uRe*vec4(p,1.);vec2 d=(v-(q.xy/q.w*.5+.5))*uMB*smoothstep(4.5,11.,z);float l=length(d);if(l>.035)d*=.035/l;float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5;c=vec3(0.);for(int i=0;i<8;i++)c+=texture2D(tC,v-d*((float(i)+j)/8.)).rgb;c/=8.;}else c=texture2D(tC,v).rgb;
       if(uB>0.)c+=texture2D(tB,v).rgb*uB;vec2 e=v-.5;c*=1.-dot(e,e)*.62;c=agx(c*uE);c=mix(c,c*vec3(1.035,1.,.95),.8);c=mix(c,vec3(.55,.03,.02),uHurt*dot(e,e)*2.);c+=(fract(sin(dot(gl_FragCoord.xy+uT*60.,vec2(12.9898,78.233)))*43758.5)-.5)*.018;gl_FragColor=vec4(c*uFade,1.);}`, { ...D, tC: null, tB: null, uRe: new THREE.Matrix4(), uMB: 0.5, uE: 1, uT: 0, uB: 0.12, uFade: 1, uHurt: 0, uR: new THREE.Vector2() });
  }
  resize(w: number, h: number) { this.w = Math.max(2, Math.round(w * this.scale)); this.h = Math.max(2, Math.round(h * this.scale)); this.hdr.setSize(this.w, this.h); this.comp.setSize(this.w, this.h); this.ao.setSize(this.w >> 1, this.h >> 1); this.bl.forEach((b, i) => b.setSize(Math.max(1, this.w >> (i + 1)), Math.max(1, this.h >> (i + 1)))); }
  private pass(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.q.material = m; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); }
  get fade() { return this.mFin.uniforms.uFade.value as number; } set fade(x: number) { this.mFin.uniforms.uFade.value = x; }
  set hurt(x: number) { this.mFin.uniforms.uHurt.value = x; }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, exposure: number, wet: number, night: number, time: number, dt: number, cut = false, out: THREE.WebGLRenderTarget | null = null) {
    const r = this.r; r.setRenderTarget(this.hdr); r.render(scene, cam);
    for (const m of [this.mAO, this.mComp, this.mFin]) { m.uniforms.uPI.value.copy(cam.projectionMatrixInverse); m.uniforms.uN.value = cam.near; m.uniforms.uF.value = cam.far; m.uniforms.uR.value.set(this.w, this.h); }
    if (this.ql.ao) { this.mAO.uniforms.uPS.value = cam.projectionMatrix.elements[0] * 0.5; this.pass(this.mAO, this.ao); }
    const c = this.mComp.uniforms; c.tC.value = this.hdr.texture; c.tA.value = this.ql.ao ? this.ao.texture : this.white; c.uAO.value = this.ql.ao ? 1 : 0; c.uSSR.value = this.ql.ssr && wet > 0.02 ? 1 : 0; c.uP.value.copy(cam.projectionMatrix); c.uV.value.copy(cam.matrixWorldInverse); this.pass(this.mComp, this.comp);
    if (this.ql.bloom) {
      let src: THREE.WebGLRenderTarget = this.comp; for (let i = 0; i < 6; i++) { this.mDown.uniforms.t.value = src.texture; this.mDown.uniforms.p.value.set(1 / src.width, 1 / src.height); this.mDown.uniforms.k.value = i ? 0 : 0.95 / exposure; this.pass(this.mDown, this.bl[i]); src = this.bl[i]; }
      const add = this.mUp; for (let i = 5; i > 0; i--) { const d = this.bl[i - 1]; this.mUp.uniforms.t.value = src.texture; this.mUp.uniforms.b.value = this.white0; this.mUp.uniforms.p.value.set(1 / src.width, 1 / src.height); add.blending = THREE.AdditiveBlending; add.transparent = true; const a = r.autoClear; r.autoClear = false; this.pass(add, d); r.autoClear = a; src = d; }
    }
    this.vpm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const f = this.mFin.uniforms; f.uRe.value.copy(this.prev).multiply(cam.matrixWorld); this.prev.copy(this.vpm);
    f.tC.value = this.comp.texture; f.tB.value = this.bl[0].texture; f.uB.value = this.ql.bloom ? 0.1 + night * 0.12 : 0; f.uMB.value = this.ql.mb && !cut ? Math.min(1, 0.5 * (1 / 60) / Math.max(dt, 1e-3)) : 0; f.uE.value = exposure; f.uT.value = time % 10; this.pass(this.mFin, out);
  }
  private white0 = (() => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; })();
}
