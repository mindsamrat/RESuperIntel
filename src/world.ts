/** Streams tiles around the rider and owns every static instance (trees, lamps, parked cars, signs). */
import * as THREE from 'three';
import { City, TILE, hash } from './city';
import type { Ground, Msg, TileMsg, Walls } from './worker';
import { G, NL, boardMat, farMat, farR, groundMat, leafMat, propMat, wallMat, waterMat } from './materials';
import { V, geo, lowDetail, treeGeos } from './models';
import { adSheet, facadeTex, glowTex, groundTex, leafTex, signSheet } from './textures';

export interface WorldQ { radius: number; near: number; props: number; tex: number; aniso: number }
interface Tile { key: number; cx: number; cz: number; far: THREE.Group; near: THREE.Group; props: Float32Array; col: Float32Array; signs: TileMsg['signs']; signMesh?: THREE.Mesh; ads?: THREE.Mesh }
const att = (g: THREE.BufferGeometry, n: string, a: THREE.TypedArray, s: number, norm = false) => g.setAttribute(n, new THREE.BufferAttribute(a, s, norm));
const gGeo = (p: Ground) => { const g = new THREE.BufferGeometry(); att(g, 'position', p.pos, 3); att(g, 'normal', p.nor, 4, true); att(g, 'aUv', p.uv, 2); att(g, 'aKind', p.kind, 1); g.setIndex(new THREE.BufferAttribute(p.idx, 1)); return g; };
const wGeo = (p: Walls) => { const g = new THREE.BufferGeometry(); att(g, 'position', p.pos, 3); att(g, 'normal', p.nor, 4, true); att(g, 'aUv', p.uv, 2); att(g, 'aFac', p.fac, 4, true); att(g, 'aTint', p.tint, 4, true); g.setIndex(new THREE.BufferAttribute(p.idx, 1)); return g; };
export const CARCOL = [0xf2f2f0, 0xdfe1e2, 0x9a9da1, 0x2c2f34, 0x8c1418, 0x1f3d6b, 0xb7aa92, 0x5a3b2a, 0x3b5f4d, 0xe9e6dc].map(c => new THREE.Color(c));
interface Pool { mesh: THREE.InstancedMesh[]; max: number; n: number; r: number; ns: number }

/** Split a city-wide mesh into 1.5 km pieces so whatever is off screen is skipped */
function chunks(scene: THREE.Scene, g: THREE.BufferGeometry, mt: THREE.Material, solid: boolean) {
  const cells = new Map<number, number[]>(), I = g.index!.array, X = g.attributes.position.array;
  for (let i = 0; i < I.length; i += 3) { const v = I[i] * 3, k = Math.floor(X[v] / 1536) * 64 + Math.floor(X[v + 2] / 1536); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(I[i], I[i + 1], I[i + 2]); }
  for (const l of cells.values()) { const h = new THREE.BufferGeometry(); for (const n in g.attributes) h.setAttribute(n, g.attributes[n]); h.setIndex(new THREE.BufferAttribute(new Uint32Array(l), 1)); const b = new THREE.Box3(), c = new THREE.Vector3(); for (const i of l) b.expandByPoint(c.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2])); h.boundingBox = b; h.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(h, mt); m.castShadow = m.receiveShadow = solid; scene.add(m); }
}

export class World {
  tiles = new Map<number, Tile>(); private pending = new Set<number>(); private worker: Worker; private mG; private mM; private mW; private mP; private pools: Record<number, Pool> = {}; private ads: THREE.Texture; private lampN: number[] = [];
  ready: Promise<void>; private queue: TileMsg[] = []; private last = new THREE.Vector3(1e9, 0, 0); private glow: THREE.Points; private sigGlow: THREE.Points; private sigs: { x: number; y: number; z: number; r: number; i: number }[] = []; private dirty = true; water: THREE.Mesh;
  constructor(private scene: THREE.Scene, public city: City, raw: ArrayBuffer, private q: WorldQ) {
    const gt = groundTex(q.aniso); this.mG = groundMat(gt, false); this.mM = groundMat(gt, true); this.mW = wallMat(facadeTex(q.tex, q.aniso)); this.mP = propMat(); this.ads = adSheet(); farR.value = (q.radius + 0.5) * TILE;
    const w = new THREE.Mesh(new THREE.PlaneGeometry(26000, 26000, 1, 1).rotateX(-Math.PI / 2), waterMat()); w.position.set(0, -2.2, 3000); w.renderOrder = 20; scene.add(w); this.water = w;
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.ready = new Promise(res => { this.worker.onmessage = (e: MessageEvent<Msg>) => { const m = e.data; if (m.type === 'ready') { this.worker.postMessage({ sky: 1 }); res(); } else if (m.type === 'tile') { this.pending.delete(m.key); this.queue.push(m); } else if (m.type === 'sky') { chunks(scene, wGeo(m.walls), this.mW, true); } else { const g = new THREE.BufferGeometry(); att(g, 'position', m.pos, 3); att(g, 'normal', m.nor, 4, true); att(g, 'color', m.col, 4, true); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); chunks(scene, g, farMat(), false); } }; });
    const copy = raw.slice(0); this.worker.postMessage({ raw: copy }, [copy]);
    const P = (id: number, gs: [THREE.BufferGeometry, THREE.Material][], max: number, r: number, shadow = true) => { const n = Math.round(max * q.props); this.pools[id] = { max: n, n: 0, r, ns: 0, mesh: gs.map(([g, m]) => { const i = new THREE.InstancedMesh(g, m, n); i.castShadow = shadow; i.receiveShadow = true; i.frustumCulled = false; i.count = 0; i.onBeforeShadow = () => { i.count = this.pools[id].ns; }; i.onAfterShadow = () => { i.count = this.pools[id].n; }; scene.add(i); return i; }) }; };
    const p = this.mP; P(0, [[V.lampPost(), p]], 420, 520); P(1, [[V.signal(), p]], 60, 420); P(2, [[V.busStop(), p]], 24, 420); P(3, [[V.taxi(), p]], 60, 210); P(4, [[V.hatch(), p]], 60, 210); P(5, [[V.sedan(), p]], 40, 210); P(6, [[V.suv(), p]], 40, 210); P(7, [[V.pscoot(), p]], 90, 100); P(8, [[V.pmoto(), p]], 70, 100); P(9, [[V.stall(), p]], 60, 220); P(12, [[V.box12(), p]], 50, 180);
    for (const [id, f, n, r] of [[3, V.taxi, 60, 210], [4, V.hatch, 60, 210], [5, V.sedan, 40, 210], [6, V.suv, 40, 210], [7, V.pscoot, 90, 100], [8, V.pmoto, 70, 100]] as const) P(id + 20, [[lowDetail(f, 0.3), p]], n, q.near < 100 ? r * 0.6 : r, false);
    const lA = leafMat(leafTex(0), 'a'), lB = leafMat(leafTex(1), 'a'); for (const [id, k, m, n] of [[15, 'rain', lA, 420], [16, 'palm', lB, 160], [17, 'ashoka', lA, 520]] as const) { const t = treeGeos(k); P(id, [[t.trunk, p], [t.leaves, m]], n, 120); const l = treeGeos(k, true); P(id + 20, [[l.trunk, p], [l.leaves, m]], id === 15 ? 2200 : 700, q.near < 100 ? 300 : 460); }
    const pts = (n: number, size: number) => { const g = new THREE.BufferGeometry(); att(g, 'position', new Float32Array(n * 3), 3); att(g, 'color', new Float32Array(n * 3), 3); const o = new THREE.Points(g, new THREE.PointsMaterial({ size, map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, fog: false })); o.frustumCulled = false; o.renderOrder = 55; scene.add(o); return o; };
    this.glow = pts(420, 2.6); this.sigGlow = pts(60, 0.95);
  }
  loadFar() { this.worker.postMessage({ far: 1 }); }
  private add(m: TileMsg) {
    const T = m.key, tx = Math.floor(T / 4096) - 512, tz = (T % 4096) - 512, far = new THREE.Group(), near = new THREE.Group(), cx = (tx + 0.5) * TILE, cz = (tz + 0.5) * TILE;
    const mesh = (g: THREE.BufferGeometry, mt: THREE.Material, to: THREE.Group, cast: boolean) => { if (!g.index!.count) return; g.computeBoundingSphere(); const s = new THREE.Mesh(g, mt); s.castShadow = cast; s.receiveShadow = true; s.matrixAutoUpdate = false; to.add(s); return s; };
    mesh(gGeo(m.ground), this.mG, far, false); mesh(gGeo(m.marks), this.mM, near, false)?.renderOrder; mesh(wGeo(m.walls), this.mW, far, true); mesh(geo(m.det), this.mP, near, true);
    const t: Tile = { key: T, cx, cz, far, near, props: m.props, col: m.col, signs: m.signs };
    if (m.ads.length) { const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = []; for (let i = 0; i < m.ads.length; i += 5) { const [x, y, z, r, k] = m.ads.subarray(i, i + 5), c = Math.cos(r), s = Math.sin(r), b = P.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const o = (u - 0.5) * 9.1; P.push(x + c * o + s * 0.02, y + (v - 0.5) * 5.1, z - s * o + c * 0.02); N.push(s, 0, c); U.push((k % 4 + u) / 4, 1 - (Math.floor(k / 4) + 1 - v) / 2); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); mesh(g, this.mAd, far, false); }
    this.scene.add(far, near); this.tiles.set(T, t); this.dirty = true;
  }
  private _mAd?: THREE.Material; private get mAd() { return this._mAd ??= boardMat(this.ads, 1.1); }
  private signs(t: Tile) {
    const { p, t: names } = t.signs; if (!names.length) return; const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [];
    names.forEach((_, i) => { const [x, y, z, nx, nz, w] = p.subarray(i * 6, i * 6 + 6), b = P.length / 3, hw = Math.min(w, 5) / 2; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const o = (u - 0.5) * 2 * hw; P.push(x + nz * o, y + (v - 0.5) * 0.88, z - nx * o); N.push(nx, 0, nz); U.push(((i % 4) + u) / 4, 1 - ((i >> 2) + 1 - v) / 16); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); t.signMesh = new THREE.Mesh(g, boardMat(signSheet(names), 0.8)); t.near.add(t.signMesh);
  }
  private drop(t: Tile) { for (const g of [t.far, t.near]) { this.scene.remove(g); g.traverse(o => (o as THREE.Mesh).geometry?.dispose()); } if (t.signMesh) this.dropSign(t); this.tiles.delete(t.key); this.dirty = true; }
  private dropSign(t: Tile) { const s = t.signMesh!, m = s.material as THREE.MeshStandardMaterial; m.map?.dispose(); m.dispose(); s.geometry.dispose(); t.near.remove(s); t.signMesh = undefined; }
  /** Tiles still missing within r tiles of the point */
  missing(x: number, z: number, r: number) { let n = 0; const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE); for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const k = City.key(tx + i, tz + j); if (this.city.tileIdx.has(k) && !this.tiles.has(k)) n++; } return n; }

  update(p: THREE.Vector3, fwd: THREE.Vector3, burst = false) {
    G.uCenter.value.set((Math.floor(p.x / TILE) + 0.5) * TILE, 0, (Math.floor(p.z / TILE) + 0.5) * TILE); this.water.position.x = Math.round(p.x / 500) * 500; this.water.position.z = Math.round(p.z / 500) * 500;
    for (let i = burst ? 6 : 1; i > 0 && this.queue.length; i--) this.add(this.queue.shift()!);
    const tx = Math.floor(p.x / TILE), tz = Math.floor(p.z / TILE), R = this.q.radius;
    if (this.pending.size < 3) { let bk = -1, bd = 1e9; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const k = City.key(tx + i, tz + j); if (this.tiles.has(k) || this.pending.has(k) || !this.city.tileIdx.has(k) || this.queue.some(q => q.key === k)) continue; const dx = (tx + i + 0.5) * TILE - p.x, dz = (tz + j + 0.5) * TILE - p.z, d = Math.hypot(dx, dz) - (dx * fwd.x + dz * fwd.z) * 0.35; if (d < bd) { bd = d; bk = k; } } if (bk >= 0) { this.pending.add(bk); this.worker.postMessage({ key: bk }); } }
    let made = 0; for (const t of this.tiles.values()) { const dx = Math.max(0, Math.abs(t.cx - p.x) - TILE / 2), dz = Math.max(0, Math.abs(t.cz - p.z) - TILE / 2), d = Math.hypot(dx, dz); if (Math.max(Math.abs(t.cx - p.x), Math.abs(t.cz - p.z)) > (R + 1.2) * TILE) { this.drop(t); continue; } t.near.visible = d < this.q.near; for (const m of t.near.children) if (m !== t.signMesh) m.castShadow = d < 45; const s = d < 130; if (s && !t.signMesh && made < (burst ? 4 : 1)) { this.signs(t); made++; } else if (d > 260 && t.signMesh) this.dropSign(t); }
    if (this.dirty || Math.hypot(p.x - this.last.x, p.z - this.last.z) > 22) this.scatter(p);
    this.lamps(p, fwd);
  }
  private scatter(p: THREE.Vector3) {
    this.last.copy(p); this.dirty = false; for (const k in this.pools) this.pools[k].n = this.pools[k].ns = 0; this.lampN.length = 0; this.sigs.length = 0; const M = this.m4, c = this.col;
    const near = [...this.tiles.values()].map(t => ({ t, d: Math.hypot(t.cx - p.x, t.cz - p.z) })).filter(t => t.d < 720).sort((a, b) => a.d - b.d);
    const items: { a: Float32Array; i: number; d: number }[] = []; for (const { t } of near) for (let i = 0, a = t.props; i < a.length; i += 6) { const q = this.pools[a[i] >= 15 ? a[i] + 20 : a[i]]; if (!q) continue; const d = Math.hypot(a[i + 1] - p.x, a[i + 3] - p.z); if (d < q.r) items.push({ a, i, d }); } items.sort((a, b) => a.d - b.d);
    for (const { a, i, d } of items) {
      const id = a[i], q = this.pools[id >= 15 && d > this.lod * 1.7 || d > this.lod && id >= 3 && id <= 8 ? id + 20 : id]; if (q.n >= q.max) continue; const x = a[i + 1], y = a[i + 2], z = a[i + 3], r = a[i + 4], s = a[i + 5]; if (d < (id >= 15 ? 130 : id === 0 ? 100 : 62) * (this.q.near < 100 ? 0.6 : 1)) q.ns = q.n + 1;
      const tree = id >= 15, k = tree ? s : 1, ky = id === 0 ? s : k, cs = Math.cos(r), sn = Math.sin(r); M.set(cs * k, 0, sn * k, x, 0, ky, 0, y, -sn * k, 0, cs * k, z, 0, 0, 0, 1); for (const m of q.mesh) m.setMatrixAt(q.n, M);
      if (id >= 4 && id <= 9) { q.mesh[0].setColorAt(q.n, id === 9 ? c.setHSL(hash(i, x | 0), 0.55, 0.4) : CARCOL[Math.floor(hash(x * 9 | 0, z * 9 | 0) * CARCOL.length)]); }
      if (id === 0) this.lampN.push(x + sn * 1.55, y + 9 * s, z + cs * 1.55); if (id === 1) this.sigs.push({ x, y, z, r, i: s }); q.n++;
    }
    for (const k in this.pools) for (const m of this.pools[k].mesh) { m.count = this.pools[k].n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    const g = this.glow.geometry, P = g.attributes.position as THREE.BufferAttribute, C = g.attributes.color as THREE.BufferAttribute; const n = Math.min(420, this.lampN.length / 3); for (let i = 0; i < n; i++) { P.setXYZ(i, this.lampN[i * 3], this.lampN[i * 3 + 1], this.lampN[i * 3 + 2]); C.setXYZ(i, 1.5, 0.85, 0.4); } P.needsUpdate = C.needsUpdate = true; g.setDrawRange(0, n);
  }
  private get lod() { return this.q.near < 100 ? 17 : 34; }
  private m4 = new THREE.Matrix4(); private col = new THREE.Color(); private rank: number[] = [];
  private lamps(p: THREE.Vector3, f: THREE.Vector3) {
    this.glow.visible = G.uNight.value > 0.1; if (G.uNight.value <= 0.01) return; const L = this.lampN, r = this.rank; r.length = 0; for (let i = 0; i < L.length; i += 3) { const dx = L[i] - p.x - f.x * 34, dz = L[i + 2] - p.z - f.z * 34, d = dx * dx + dz * dz; if (d < 14000) r.push(Math.floor(d) * 1024 + i / 3); } r.sort((a, b) => a - b);
    const cut = r.length > NL ? Math.sqrt(Math.floor(r[NL] / 1024)) : 118; for (let i = 0; i < NL; i++) { const v = G.uLamp.value[i]; if (i >= r.length) { v.w = 0; continue; } const k = (r[i] % 1024) * 3, d = Math.sqrt(Math.floor(r[i] / 1024)); v.set(L[k], L[k + 1], L[k + 2], Math.min(1, Math.max(0, (cut - d) / 14))); }
  }
  /** Signal phase for approach direction: 0 green, 1 amber, 2 red */
  static phase(t: number, dx: number, dz: number) { const c = t % 44, ns = Math.abs(dz) > Math.abs(dx); const k = ns ? c : (c + 22) % 44; return k < 18 ? 0 : k < 21 ? 1 : 2; }
  signals(t: number) { const g = this.sigGlow.geometry, P = g.attributes.position as THREE.BufferAttribute, C = g.attributes.color as THREE.BufferAttribute, n = Math.min(60, this.sigs.length); for (let i = 0; i < n; i++) { const s = this.sigs[i], dx = Math.sin(s.r), dz = Math.cos(s.r), ph = World.phase(t, dx, dz); P.setXYZ(i, s.x - dx * 0.16, s.y + (ph === 0 ? 3.42 : ph === 1 ? 3.75 : 4.08), s.z - dz * 0.16); ph === 0 ? C.setXYZ(i, 0.1, 2.4, 0.7) : ph === 1 ? C.setXYZ(i, 2.4, 1.2, 0.1) : C.setXYZ(i, 2.6, 0.12, 0.06); } P.needsUpdate = C.needsUpdate = true; g.setDrawRange(0, n); }
  /** Push a circle out of posts, trees, parked vehicles */
  pushProps(p: { x: number; z: number }, r: number): [number, number] | null { let h: [number, number] | null = null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const t = this.tiles.get(City.key(Math.floor(p.x / TILE) + i, Math.floor(p.z / TILE) + j)); if (!t || Math.abs(p.x - t.cx) > 134 || Math.abs(p.z - t.cz) > 134) continue; const c = t.col; for (let k = 0; k < c.length; k += 3) { const dx = p.x - c[k], dz = p.z - c[k + 1], R = c[k + 2] + r; if (dx > R || dx < -R || dz > R || dz < -R) continue; const d = Math.hypot(dx, dz); if (d < R && d > 1e-4) { h = [dx / d, dz / d]; p.x = c[k] + h[0] * R; p.z = c[k + 1] + h[1] * R; } } } return h; }
}
