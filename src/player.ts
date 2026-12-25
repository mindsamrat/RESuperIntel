import * as THREE from 'three';
import { City, type Surf } from './city';
import type { Hero } from './models';
import type { World } from './world';
import type { Traffic, Car } from './traffic';

export interface Input { thr: number; brk: number; steer: number; hand: boolean }
const S = (): Surf => ({ h: 0, edge: -1, dist: 0, s: 0, road: false, dx: 0, dz: 1 });
const GEARS = [0, 6.5, 12, 18.5, 26, 36];
export class Player {
  pos = new THREE.Vector3(); yaw = 0; v = 0; vy = 0; lean = 0; steer = 0; pitch = 0; gear = 1; rpm = 0; thr = 0; crashT = 0; air = false; surf = S(); private sf = S(); private sb = S(); private st = S(); private wob = 0; susp = 0; private suspV = 0; dist = 0; slip = 0; shift = 0; wheel = 0; private fly = new THREE.Vector3(); private flyV = new THREE.Vector3(); private side = 1;
  onCrash: (s: number) => void = () => { }; onBump: (s: number, c?: Car) => void = () => { };
  constructor(private c: City, public hero: Hero) { }
  place(x: number, z: number, yaw: number) { this.pos.set(x, 0, z); this.yaw = yaw; this.v = this.vy = this.lean = this.steer = this.crashT = this.pitch = 0; this.gear = 1; this.c.surface(x, z, 0.2, this.surf); this.hero.rider.position.set(0, 0, 0); this.hero.rider.rotation.set(0, 0, 0); this.sync(0, 0); }
  /** Snap to the nearest open road, facing along legal traffic direction (keep left) */
  respawn(x = this.pos.x, z = this.pos.z, decks = this.pos.y > 1.5) {
    const c = this.c; let b = 1e18, bi = -1; for (let i = 0; i < c.eh.length - 1; i++) { const e = c.segE[i]; if (e !== c.segE[i + 1] || c.cls(e) > 5 || (!decks && (c.eh[i] || c.eh[i + 1]))) continue; const mx = (c.ep[i * 2] + c.ep[i * 2 + 2]) / 2, mz = (c.ep[i * 2 + 1] + c.ep[i * 2 + 3]) / 2, d = (mx - x) ** 2 + (mz - z) ** 2; if (d < b) { b = d; bi = i; } }
    const e = c.segE[bi], ax = c.ep[bi * 2], az = c.ep[bi * 2 + 1], dx = c.ep[bi * 2 + 2] - ax, dz = c.ep[bi * 2 + 3] - az, l = Math.hypot(dx, dz) || 1; let ux = dx / l, uz = dz / l; if (!c.oneway(e) && ux * Math.sin(this.yaw) + uz * Math.cos(this.yaw) < 0) { ux = -ux; uz = -uz; } const o = c.oneway(e) ? 0 : c.width(e) * 0.2; this.place(ax + dx / 2 + uz * o, az + dz / 2 - ux * o, Math.atan2(ux, uz)); const h = (c.eh[bi] + c.eh[bi + 1]) / 200; if (h > 0) { this.pos.y = this.lastG = h + 0.02; c.surface(this.pos.x, this.pos.z, h, this.surf); this.sync(0, 0); }
  }
  crash(sp: number, n?: [number, number]) { if (this.crashT > 0) return; this.crashT = 2.7; this.side = this.lean >= 0 ? 1 : -1; const f = Math.min(sp, 16); this.fly.set(0, 0, 0); this.flyV.set((n?.[0] ?? 0) * f * 0.25 + Math.sin(this.yaw) * f * 0.42, 1.6 + f * 0.17, (n?.[1] ?? 0) * f * 0.25 + Math.cos(this.yaw) * f * 0.42); this.onCrash(sp); }

  update(dt: number, i: Input, w: World, t: Traffic) {
    if (this.crashT > 0) { this.crashT -= dt; this.v *= Math.exp(-2.6 * dt); this.lean += (this.side * 1.42 - this.lean) * Math.min(1, dt * 7); this.yaw += this.v * 0.05 * dt * this.side; this.thr = 0; this.move(dt, w, t, true); const r = this.hero.rider; this.flyV.y -= 9.8 * dt; this.fly.addScaledVector(this.flyV, dt); if (this.fly.y < -0.55) { this.fly.y = -0.55; this.flyV.multiplyScalar(Math.exp(-7 * dt)); this.flyV.y = 0; } else r.rotation.x += dt * 5 * Math.min(1, this.flyV.length() / 4); this.sync(dt, 0); return; }
    // --- longitudinal
    const thr = i.thr; this.thr += (thr - this.thr) * Math.min(1, dt * 9); const off = !this.surf.road, vmax = off ? 11 : 37;
    let a = this.thr * (this.v < 7 ? 6.6 : 6.6 * (1 - ((this.v - 7) / (vmax - 7)) ** 1.35)); if (this.v > vmax) a = -4; if (this.shift > 0) { this.shift -= dt; a *= 0.15; }
    a -= 0.0011 * this.v * this.v + (this.v > 0 ? 0.25 + (1 - this.thr) * 0.9 : 0); if (i.brk > 0) a = this.v > 0.15 ? -i.brk * 9.2 : -1.4 * i.brk; if (i.hand && this.v > 1) a -= 5.5;
    const v0 = this.v; if (!this.air) this.v += a * dt; if (this.v < 0 && i.brk <= 0) this.v = Math.min(0, this.v + 3 * dt); if (v0 > 0 && this.v < 0 && i.brk <= 0) this.v = 0; this.v = Math.max(-1.8, this.v);
    let g = this.gear; if (this.v > GEARS[g] * 0.93 && g < 5 && this.thr > 0.05) { this.gear++; this.shift = 0.22; } else if (g > 1 && this.v < GEARS[g - 1] * 0.66) this.gear--; g = this.gear;
    const target = Math.max(0.17 + this.thr * (this.v < 3 ? 0.28 : 0.02), Math.min(1, Math.abs(this.v) / GEARS[g])); this.rpm += (target - this.rpm) * Math.min(1, dt * (this.shift > 0 ? 5 : 11));
    // --- lateral
    const sr = 5.2 / (1 + this.v * 0.05); this.steer += Math.max(-sr * dt, Math.min(sr * dt, i.steer - this.steer)); const sp = Math.abs(this.v), grip = (off ? 6 : 9.4) * (1 - 0.22 * wet()); const maxR = Math.min(sp / 2.5, grip / Math.max(sp, 1)); let rate = this.steer * maxR; this.slip = 0; if (i.hand && sp > 5) { rate *= 1.55; this.slip = Math.abs(this.steer); }
    if (!this.air) this.yaw -= rate * dt * Math.sign(this.v || 1); const tl = Math.atan((sp * rate) / 9.8) * 0.98; this.lean += (tl - this.lean) * Math.min(1, dt * 8.5); this.wob += dt * sp;
    this.move(dt, w, t, false); this.dist += Math.max(0, this.v) * dt;
    // suspension
    const acc = (this.v - v0) / Math.max(dt, 1e-3); const rough = off ? 0.6 : 0.16; const bump = Math.sin(this.wob * 1.9) * Math.sin(this.wob * 0.73 + 1) * rough * Math.min(1, sp / 9); this.suspV += (-this.susp * 190 - this.suspV * 13 + bump * 14) * dt; this.susp += this.suspV * dt; this.sync(dt, acc);
  }
  private move(dt: number, w: World, t: Traffic, down: boolean) {
    const c = this.c, p = this.pos, ox = p.x, oz = p.z, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), q = this.q; q.x = ox + fx * this.v * dt; q.z = oz + fz * this.v * dt;
    const blocked = (x: number, z: number) => { c.surface(x, z, p.y, this.st); const s = this.st; if (p.y > 0.7 && s.h < p.y - 1.1 && this.surf.h > 0.5) return true; const d = c.deckAbove(x, z, p.y); if (d < p.y + 1.8) return true; return s.h < 0.05 && !s.road && !c.isLand(x, z) && !c.isLand(x + 1.2, z) && !c.isLand(x - 1.2, z) && !c.isLand(x, z + 1.2); };
    if (blocked(q.x, q.z)) { const s = this.surf, k = (fx * s.dx + fz * s.dz), along = this.v * k * dt; const nx = ox + s.dx * along, nz = oz + s.dz * along, imp = Math.abs(this.v) * Math.sqrt(Math.max(0, 1 - k * k)); if (imp > 10 && !down) this.crash(Math.abs(this.v)); else if (imp > 2) this.onBump(imp); if (!blocked(nx, nz) && Math.abs(k) > 0.2) { q.x = nx; q.z = nz; const ty = Math.atan2(s.dx * Math.sign(k), s.dz * Math.sign(k)); let d = ty - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 7); this.v *= 1 - Math.min(0.9, imp * 0.09 * dt * 8); } else { q.x = ox; q.z = oz; this.v *= -0.12; } }
    const resolve = (n: [number, number] | null, car?: Car) => { if (!n) return; const cvx = car ? Math.sin(car.yaw) * car.v : 0, cvz = car ? Math.cos(car.yaw) * car.v : 0, vn = (fx * this.v - cvx) * n[0] + (fz * this.v - cvz) * n[1]; if (vn > -0.3) return; const imp = -vn; if (imp > (car ? 8.5 : 9) && !down) { this.crash(imp, n); this.v *= 0.35; if (car) car.v *= 0.3; } else { this.onBump(imp, car); const dir = fx * n[0] + fz * n[1]; this.v *= Math.max(0, 1 + dir * 0.95 * Math.sign(this.v)); if (Math.abs(dir) < 0.92) { const cr = fx * n[1] - fz * n[0]; this.yaw += Math.sign(cr) * Math.min(1, imp * 0.12) * 0.12; } } };
    if (p.y < 3) { resolve(c.pushBuildings(q, 0.42)); if (p.y < 1.2) resolve(w.pushProps(q, 0.36)); } const h = t.hit(q, p.y, 0.42); if (h) { q.x += h.n[0] * h.pen; q.z += h.n[1] * h.pen; resolve(h.n, h.car); }
    p.x = q.x; p.z = q.z; c.surface(p.x, p.z, p.y, this.surf); let g = this.surf.h; if (!this.surf.road && g < 0.02 && c.inLayer(1, p.x, p.z)) g = 0.15; else if (g > 0.02) g += 0.02;
    if (p.y > g + 0.06 && this.vy <= 0.4 + (g - this.lastG) / Math.max(dt, 1e-3)) { this.vy -= 9.8 * dt; } if (p.y > g + 0.02 || this.vy > (g - this.lastG) / Math.max(dt, 1e-3) + 0.5) { this.vy -= this.air ? 9.8 * dt : 0; p.y += this.vy * dt; this.air = p.y > g + 0.12; if (p.y <= g) { if (this.vy < -4) { this.suspV += this.vy * 0.5; this.onBump(-this.vy * 0.6); } p.y = g; this.vy = 0; this.air = false; } } else { const ny = p.y + (g - p.y) * Math.min(1, dt * 22); this.vy = Math.max(-6, Math.min(5, (ny - p.y) / Math.max(dt, 1e-3))); p.y = ny; this.air = false; } this.lastG = g;
    if (!this.air) { c.surface(p.x + fx * 0.72, p.z + fz * 0.72, p.y, this.sf); c.surface(p.x - fx * 0.68, p.z - fz * 0.68, p.y, this.sb); const tp = -Math.atan2(this.sf.h - this.sb.h, 1.4); if (Math.abs(tp) < 0.4) this.pitch += (tp - this.pitch) * Math.min(1, dt * 9); }
  }
  private lastG = 0; private q = { x: 0, z: 0 };
  sync(dt: number, acc: number) {
    const h = this.hero, r = h.root; r.position.copy(this.pos); r.rotation.set(0, this.yaw, 0); const dive = Math.max(-0.05, Math.min(0.05, -acc * 0.0045)); h.lean.rotation.set(this.pitch + dive, 0, this.lean, 'ZXY'); h.lean.position.y = this.crashT > 0 ? Math.abs(Math.sin(this.lean)) * 0.2 : this.susp * 0.05;
    this.wheel += (this.v * dt) / 0.34; h.front.rotation.x = h.rear.rotation.x = this.wheel; const lo = Math.max(0, 1 - Math.abs(this.v) / 9); h.pose(-this.steer * (0.07 + lo * 0.42), Math.min(1, Math.max(0, this.v - 14) / 20)); h.needle.rotation.y = 2.1 - Math.min(1, Math.abs(this.v) / 38) * 4.2;
    if (this.crashT > 0) { const c = Math.cos(-this.yaw), s = Math.sin(-this.yaw); h.rider.position.set(this.fly.x * c + this.fly.z * s, this.fly.y, -this.fly.x * s + this.fly.z * c); h.rider.rotation.z = -this.lean; } else if (h.rider.position.lengthSq()) { h.rider.position.set(0, 0, 0); h.rider.rotation.set(0, 0, 0); }
    h.head.rotation.y += (-this.steer * 0.45 - h.head.rotation.y) * Math.min(1, dt * 7); h.torso.rotation.z = this.lean * 0.1;
  }
}
let wetF = 0; export const setWet = (x: number) => { wetF = x; }; const wet = () => wetF;

export type CamMode = 'chase' | 'far' | 'pov';
export class Cam {
  cam = new THREE.PerspectiveCamera(62, 1, 0.18, 9000); mode: CamMode = 'chase'; private yaw = 0; private p = new THREE.Vector3(); private t = new THREE.Vector3(); shake = 0; ox = 0; oy = 0; idle = 0; private h = 0;
  constructor(private c: City) { }
  cut = true; snap(pl: Player) { this.yaw = pl.yaw; this.h = pl.pos.y; this.ox = this.oy = 0; this.cut = true; }
  update(dt: number, pl: Player, time: number) {
    const cam = this.cam, v = Math.max(0, pl.v), sp = Math.min(1, v / 34); let d = pl.yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * (3.2 + v * 0.12)); this.h += (pl.pos.y - this.h) * Math.min(1, dt * 9); if (this.idle > 0) this.idle -= dt; else { this.ox *= Math.exp(-3 * dt); this.oy *= Math.exp(-3 * dt); }
    const portrait = cam.aspect < 1; if (this.mode === 'pov') { // eye point rides with the bike; the head stays more level than the machine and looks into the corner
      const f = this.t.set(Math.sin(pl.yaw), 0, Math.cos(pl.yaw)), y = pl.yaw - pl.steer * 0.12 + this.ox, tilt = -0.2 - pl.pitch * 0.8 - this.oy * 0.5, c = Math.cos(tilt); pl.hero.lean.updateWorldMatrix(true, false); cam.position.set(0, 1.5, -0.2).applyMatrix4(pl.hero.lean.matrixWorld);
      cam.up.set(0, 1, 0).applyAxisAngle(f, pl.lean * (pl.crashT > 0 ? 0.9 : 0.3)); this.p.set(cam.position.x + Math.sin(y) * c, cam.position.y + Math.sin(tilt), cam.position.z + Math.cos(y) * c); cam.lookAt(this.p); }
    else { const far = this.mode === 'far', D = (far ? 7.2 : 3.75) + sp * 1.1 + (portrait ? 1 : 0), H = (far ? 2.9 : 1.62) + this.oy * 2.4, y = this.yaw + this.ox; const tx = pl.pos.x + Math.sin(this.yaw) * 0.6, tz = pl.pos.z + Math.cos(this.yaw) * 0.6; const q = { x: pl.pos.x - Math.sin(y) * D, z: pl.pos.z - Math.cos(y) * D }; if (pl.pos.y < 4) for (let k = 0; k < 2; k++) { const f = 1 - k * 0.45, m = { x: pl.pos.x + (q.x - pl.pos.x) * f, z: pl.pos.z + (q.z - pl.pos.z) * f }, mx = m.x, mz = m.z; if (this.c.pushBuildings(m, 0.5)) { q.x += (m.x - mx) / f; q.z += (m.z - mz) / f; } } cam.position.set(q.x, this.h + Math.max(0.35, H), q.z); cam.up.set(Math.cos(this.yaw) * -Math.sin(pl.lean * 0.12), 1, Math.sin(this.yaw) * Math.sin(pl.lean * 0.12)).normalize(); this.p.set(tx, this.h + 1.12, tz); cam.lookAt(this.p); }
    this.shake *= Math.exp(-5 * dt); const s = (this.shake + sp * sp * 0.012) * (this.mode === 'pov' ? 0.35 : 1); cam.near = this.mode === 'pov' ? 0.1 : 0.18; cam.position.x += Math.sin(time * 71) * s * 0.35; cam.position.y += Math.sin(time * 83 + 1) * s * 0.35; const f = (this.mode === 'pov' ? 74 : 60) + sp * (this.mode === 'pov' ? 11 : 17) + (portrait ? 12 : 0); cam.fov += (f - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  orbit(p: THREE.Vector3, t: number, panel = 0) { const a = 2.4 + t * 0.05; this.cam.position.set(p.x + Math.sin(a) * 4.3, p.y + 1.15 + Math.sin(t * 0.13) * 0.3, p.z + Math.cos(a) * 4.3); this.cam.up.set(0, 1, 0); this.p.set(p.x, p.y + 1.0, p.z); this.cam.lookAt(this.p); if (this.cam.aspect > 1) { const w = 1000 * this.cam.aspect; this.cam.setViewOffset(w, 1000, -w * panel / 2, 0, w, 1000); } else this.cam.clearViewOffset(); this.cam.fov = this.cam.aspect < 1 ? 62 : 46; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(); }
}
