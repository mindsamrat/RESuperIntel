/** First-person extras: live rear-view mirrors, and a rider's body that casts a shadow but never blocks the lens. */
import * as THREE from 'three';
import type { Hero } from './models';
import { boardMat } from './materials';

export class Cockpit {
  private rt = new THREE.WebGLRenderTarget(384, 192, { type: THREE.HalfFloatType, samples: 2 }); private cam = new THREE.PerspectiveCamera(38, 2, 0.3, 320); private glass: THREE.Mesh[] = []; private body: { m: THREE.Mesh; mat: THREE.Material }[] = []; private ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); private n = 0; private on = false;
  constructor(hero: Hero, private live: boolean) {
    hero.torso.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) this.body.push({ m, mat: m.material as THREE.Material }); });
    const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d')!; c.fillStyle = '#ece6d4'; c.fillRect(0, 0, 512, 512); c.translate(256, 256); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = c.strokeStyle = '#1b1a18'; // speedometer face; the needle sweeps 137 km/h over 4.2 rad
    for (let v = 0; v <= 130; v += 5) { const a = -2.1 + v / 136.8 * 4.2, s = Math.sin(a), k = -Math.cos(a), r = v % 20 ? 212 : 196; c.lineWidth = v % 20 ? 5 : 11; c.beginPath(); c.moveTo(s * r, k * r); c.lineTo(s * 240, k * 240); c.stroke(); if (v % 20 === 0) { c.font = '700 50px Rajdhani, sans-serif'; c.fillText(String(v), s * 158, k * 158); } }
    c.font = '700 38px Rajdhani, sans-serif'; c.fillText('km/h', 0, 96); c.font = '800 40px Mukta, sans-serif'; c.fillStyle = '#8a1218'; c.fillText('मुंबई ३५०', 0, -70);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; const dm = boardMat(tx, 0.5); const face = new THREE.Mesh(new THREE.CircleGeometry(0.0485, 36), dm); face.position.set(0, 0.1576, -0.0414); hero.fork.add(face); face.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.53, 0.848), new THREE.Vector3(0, 0.848, -0.53)));
    if (live) for (const s of [1, -1]) { // +x is the rider's left
      const g = new THREE.CircleGeometry(0.0665, 32), u = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < u.count; i++) u.setX(i, 1 - (u.getX(i) * 0.55 + (s > 0 ? 0 : 0.45)));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.rt.texture, color: 0xc8d0d4 })); m.position.set(s * 0.28, 0.35, -0.1095); m.rotation.y = Math.PI; m.visible = false; hero.fork.add(m); this.glass.push(m);
    }
  }
  set(on: boolean, thrown: boolean) { const hide = on && !thrown; for (const b of this.body) b.m.material = hide ? this.ghost : b.mat; if (on === this.on) return; this.on = on; for (const g of this.glass) g.visible = on; }
  /** Redraws the mirrors on every third frame */
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, x: number, y: number, z: number, yaw: number) {
    if (!this.on || !this.live || this.n++ % 3) return; const c = this.cam, s = Math.sin(yaw), k = Math.cos(yaw); c.position.set(x - s * 1.15, y + 1.35, z - k * 1.15); c.lookAt(x - s * 12, y + 0.75, z - k * 12); c.updateMatrixWorld();
    const sh = r.shadowMap.autoUpdate, t = r.getRenderTarget(); r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.setRenderTarget(t); r.shadowMap.autoUpdate = sh;
  }
}
