/** Compiled Mumbai map: typed-array views over public/city.bin.gz plus spatial queries.
 *  Frame: origin = Khodadad Circle, Dadar TT. x east, y up, z south, metres. */
export const TILE = 256;
export const EDGE_WALK = [0.6, 2.6, 2.6, 2.4, 2.0, 1.4, 0, 0, 0];

export function hash(a: number, b = 0) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export function rng(seed: number) { let i = 0; return () => hash(seed, ++i); }

export interface Surf { h: number; edge: number; dist: number; s: number; road: boolean; dx: number; dz: number }

type Arr = Int16Array | Uint8Array | Uint32Array | Uint16Array | Int32Array | Float32Array;
const CT: Record<string, new (b: ArrayBuffer, o: number, n: number) => Arr> = { i16: Int16Array, u8: Uint8Array, u32: Uint32Array, u16: Uint16Array, i32: Int32Array, f32: Float32Array };

export class City {
  strings: string[];
  bpt!: Int16Array; bfl!: Uint8Array; boff!: Uint32Array; bh!: Uint16Array; bk!: Uint8Array; bn!: Uint32Array;
  /** roof colour (RGB555 satellite reflectance); trees: tile-relative position / 32, height * 8, offset per tile row; WebP ground image */
  bc!: Uint16Array; tp!: Int16Array; th!: Uint8Array; to!: Uint32Array; sat!: Uint8Array;
  rpt!: Int16Array; roff!: Uint32Array; rfl!: Uint8Array; tiles!: Int32Array;
  np!: Float32Array; ep!: Float32Array; eh!: Uint16Array; eo!: Uint32Array; em!: Int32Array;
  lp!: Float32Array; lo!: Uint32Array; lk!: Uint8Array;
  sig!: Float32Array; tree!: Float32Array; bus!: Float32Array; shop!: Float32Array;
  tileIdx = new Map<number, number>();
  nE: number; nN: number;
  elen: Float32Array;            // edge length
  deg: Uint8Array;               // node degree
  adjO: Uint32Array; adjE: Int32Array; // node -> +/-(edge+1) (sign: + starts here)
  private grid = new Map<number, number[]>(); // 64 m cells -> packed edge-segment indices (point index)
  segE: Uint32Array;             // point index -> edge
  lon0: number; lat0: number; kx: number; ky: number;

  constructor(raw: ArrayBuffer) {
    const n = new Uint32Array(raw, 0, 1)[0];
    const h = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
    for (const k in h.arrays) { const [t, o, c] = h.arrays[k]; (this as unknown as Record<string, Arr>)[k] = new CT[t](raw, 4 + n + o, c); }
    this.strings = h.strings; this.lon0 = h.lon0; this.lat0 = h.lat0; this.kx = h.kx; this.ky = h.ky;
    for (let i = 0; i < this.tiles.length; i += 11) this.tileIdx.set(City.key(this.tiles[i], this.tiles[i + 1]), i);
    const nE = this.nE = this.eo.length - 1, nN = this.nN = this.np.length / 2;
    this.elen = new Float32Array(nE); this.deg = new Uint8Array(nN); this.segE = new Uint32Array(this.eh.length);
    const ep = this.ep, cnt = new Uint32Array(nN + 1);
    for (let e = 0; e < nE; e++) {
      let L = 0;
      for (let i = this.eo[e]; i < this.eo[e + 1]; i++) {
        this.segE[i] = e;
        if (i + 1 < this.eo[e + 1]) {
          const ax = ep[i * 2], az = ep[i * 2 + 1], bx = ep[i * 2 + 2], bz = ep[i * 2 + 3], l = Math.hypot(bx - ax, bz - az);
          L += l;
          const x0 = Math.floor((Math.min(ax, bx) - 9) / 64), x1 = Math.floor((Math.max(ax, bx) + 9) / 64), z0 = Math.floor((Math.min(az, bz) - 9) / 64), z1 = Math.floor((Math.max(az, bz) + 9) / 64);
          for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = City.key(x, z); let c = this.grid.get(k); if (!c) this.grid.set(k, c = []); c.push(i); }
        }
      }
      this.elen[e] = L; const a = this.em[e * 6], b = this.em[e * 6 + 1];
      this.deg[a]++; this.deg[b]++; cnt[a + 1]++; cnt[b + 1]++;
    }
    for (let i = 0; i < nN; i++) cnt[i + 1] += cnt[i];
    this.adjO = cnt; this.adjE = new Int32Array(nE * 2); const w = cnt.slice();
    for (let e = 0; e < nE; e++) { this.adjE[w[this.em[e * 6]]++] = e + 1; this.adjE[w[this.em[e * 6 + 1]]++] = -(e + 1); }
  }
  static key(x: number, z: number) { return (x + 512) * 4096 + (z + 512); }
  cls(e: number) { return this.em[e * 6 + 2]; }
  width(e: number) { return this.em[e * 6 + 3] / 10; }
  oneway(e: number) { return (this.em[e * 6 + 4] & 1) === 1; }
  name(e: number) { return this.strings[this.em[e * 6 + 5]]; }
  /** Kerbside parking exists on the right-hand side of the edge direction */
  parks(e: number) { const c = this.cls(e), w = this.width(e); return (c === 5 && w >= 5.4) || (c === 4 && w >= 8.4); }
  cell(x: number, z: number) { return this.grid.get(City.key(Math.floor(x / 64), Math.floor(z / 64))); }

  /** Point along edge at distance s; out = [x, y, z, dirx, dirz] */
  at(e: number, s: number, out: number[]) {
    let i = this.eo[e]; const end = this.eo[e + 1] - 1, ep = this.ep;
    for (; ; i++) {
      const ax = ep[i * 2], az = ep[i * 2 + 1], dx = ep[i * 2 + 2] - ax, dz = ep[i * 2 + 3] - az, l = Math.hypot(dx, dz) || 1e-3;
      if (s <= l || i >= end - 1) {
        const t = Math.max(-0.2, Math.min(1.2, s / l)), tc = Math.max(0, Math.min(1, t));
        out[0] = ax + dx * t; out[2] = az + dz * t; out[1] = (this.eh[i] + (this.eh[i + 1] - this.eh[i]) * tc) / 100; out[3] = dx / l; out[4] = dz / l; return out;
      }
      s -= l;
    }
  }

  /** Best drivable surface under (x,z) for something currently at height y */
  surface(x: number, z: number, y: number, r: Surf) {
    const c = this.cell(x, z), ep = this.ep, eh = this.eh;
    r.h = 0; r.edge = -1; r.dist = 1e9; r.road = false; r.s = 0;
    let bh = -1, near = 1e9;
    if (c) for (const i of c) {
      const ax = ep[i * 2], az = ep[i * 2 + 1], dx = ep[i * 2 + 2] - ax, dz = ep[i * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-6;
      let t = ((x - ax) * dx + (z - az) * dz) / L2; const tr = t; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + dx * t - x, pz = az + dz * t - z, d = Math.sqrt(px * px + pz * pz), e = this.segE[i], hw = this.em[e * 6 + 3] / 20;
      const h = (eh[i] + (eh[i + 1] - eh[i]) * t) / 100;
      if (h > y + 1.1) continue;
      const elev = h > 0.02;
      if (elev && (tr < -0.6 / Math.sqrt(L2) - 0.02 || tr > 1.02 + 0.6 / Math.sqrt(L2)) && d > hw * 0.9) continue;
      const m = d - hw;
      if (m <= 0.05 && (h > bh + 0.01 || (Math.abs(h - bh) <= 0.01 && m < near))) { bh = h; near = m; r.h = h; r.edge = e; r.dist = d; r.road = true; const l = Math.sqrt(L2); r.dx = dx / l; r.dz = dz / l; }
      else if (bh < 0 && !elev && m < near) { near = m; r.edge = e; r.dist = d; const l = Math.sqrt(L2); r.dx = dx / l; r.dz = dz / l; }
    }
    return r;
  }
  /** Lowest road deck strictly above y (used to block riding into the side of a ramp) */
  deckAbove(x: number, z: number, y: number) {
    const c = this.cell(x, z), ep = this.ep, eh = this.eh; let best = 1e9;
    if (c) for (const i of c) {
      if (!eh[i] && !eh[i + 1]) continue;
      const ax = ep[i * 2], az = ep[i * 2 + 1], dx = ep[i * 2 + 2] - ax, dz = ep[i * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-6, t = ((x - ax) * dx + (z - az) * dz) / L2;
      if (t < 0 || t > 1) continue;
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z), h = (eh[i] + (eh[i + 1] - eh[i]) * t) / 100;
      if (d < this.em[this.segE[i] * 6 + 3] / 20 + 0.2 && h > y + 1.1 && h < best) best = h;
    }
    return best;
  }
  private inRings(ti: number, l0: number, l1: number, x: number, z: number) {
    const T = this.tiles, cx = (T[ti] + 0.5) * TILE, cz = (T[ti + 1] + 0.5) * TILE, qx = (x - cx) * 32, qz = (z - cz) * 32, P = this.rpt;
    let inside = false;
    for (let r = T[ti + 4 + l0]; r < T[ti + 5 + l1]; r++) {
      const a = this.roff[r], b = this.roff[r + 1];
      for (let i = a, j = b - 1; i < b; j = i++) { const zi = P[i * 2 + 1], zj = P[j * 2 + 1]; if (zi > qz !== zj > qz && qx < ((P[j * 2] - P[i * 2]) * (qz - zi)) / (zj - zi) + P[i * 2]) inside = !inside; }
    }
    return inside;
  }
  tileAt(x: number, z: number) { return this.tileIdx.get(City.key(Math.floor(x / TILE), Math.floor(z / TILE))); }
  isLand(x: number, z: number) { const t = this.tileAt(x, z); return t !== undefined && this.inRings(t, 0, 5, x, z); }
  inRoad(x: number, z: number) { const t = this.tileAt(x, z); return t !== undefined && this.inRings(t, 0, 0, x, z); }
  inLayer(l: number, x: number, z: number) { const t = this.tileAt(x, z); return t !== undefined && this.inRings(t, l, l, x, z); }

  /** Push a circle out of building footprints. Returns penetration normal or null. */
  pushBuildings(p: { x: number; z: number }, r: number): [number, number] | null {
    let hit: [number, number] | null = null; const T = this.tiles, P = this.bpt;
    const tx = Math.floor(p.x / TILE), tz = Math.floor(p.z / TILE);
    for (let ix = tx - 1; ix <= tx + 1; ix++) for (let iz = tz - 1; iz <= tz + 1; iz++) {
      const ti = this.tileIdx.get(City.key(ix, iz)); if (ti === undefined) continue;
      const cx = (ix + 0.5) * TILE, cz = (iz + 0.5) * TILE;
      if (Math.abs(p.x - cx) > 260 || Math.abs(p.z - cz) > 260) continue;
      for (let b = T[ti + 2]; b < T[ti + 3]; b++) {
        const a = this.boff[b], n = this.boff[b + 1];
        const x0 = P[a * 2] / 32 + cx - p.x, z0 = P[a * 2 + 1] / 32 + cz - p.z;
        if (x0 * x0 + z0 * z0 > 40000) continue;
        let inside = false, bd = 1e9, bx = 0, bz = 0;
        for (let i = a, j = n - 1; i < n; j = i++) {
          const ax = P[j * 2] / 32 + cx - p.x, az = P[j * 2 + 1] / 32 + cz - p.z, ex = P[i * 2] / 32 + cx - p.x, ez = P[i * 2 + 1] / 32 + cz - p.z;
          if (az > 0 !== ez > 0 && 0 < ((ex - ax) * -az) / (ez - az) + ax) inside = !inside;
          const dx = ex - ax, dz = ez - az, L = dx * dx + dz * dz || 1e-6; let t = -(ax * dx + az * dz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const qx = ax + dx * t, qz = az + dz * t, d = qx * qx + qz * qz; if (d < bd) { bd = d; bx = qx; bz = qz; }
        }
        const d = Math.sqrt(bd);
        if (inside || d < r) {
          const k = inside ? 1 : -1, nx = d > 1e-4 ? (bx / d) * k : 1, nz = d > 1e-4 ? (bz / d) * k : 0, push = inside ? d + r : r - d;
          p.x += nx * push; p.z += nz * push; hit = [nx, nz];
        }
      }
    }
    return hit;
  }

  /** A* over the road graph; returns list of signed edges and polyline [x,y,z,...] */
  route(x0: number, z0: number, x1: number, z1: number, edge = -1, yaw = 0): Float32Array | null {
    const s = edge >= 0 ? -2 : this.nearestNode(x0, z0), t = this.nearestNode(x1, z1); if (s === -1 || t < 0) return null;
    const g = new Float32Array(this.nN).fill(1e9), from = new Int32Array(this.nN), np = this.np, tx = np[t * 2], tz = np[t * 2 + 1];
    const heap: number[] = [], key: number[] = [];
    const push = (n: number, k: number) => { let i = heap.length; heap.push(n); key.push(k); while (i) { const p = (i - 1) >> 1; if (key[p] <= key[i]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; [key[p], key[i]] = [key[i], key[p]]; i = p; } };
    const pop = () => { const r = heap[0], n = heap.pop()!, k = key.pop()!; if (heap.length) { heap[0] = n; key[0] = k; let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && key[c + 1] < key[c]) c++; if (key[i] <= key[c]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; [key[c], key[i]] = [key[i], key[c]]; i = c; } } return r; };
    const COST = [0.7, 0.8, 0.85, 0.95, 1.05, 1.5, 2, 2.6, 3.5]; const done = new Uint8Array(this.nN);
    // Riding an edge already: leave by the end ahead, or turn back at a cost on two-way streets
    const seed = new Map<number, number[]>(), arr = new Map<number, number>();
    if (s >= 0) { g[s] = 0; push(s, 0); } else {
      const a = this.eo[edge], b = this.eo[edge + 1], ep = this.ep; let bd = 1e18, bi = a, bt = 0, before = 0, acc = 0;
      for (let i = a; i < b - 1; i++) { const ax = ep[i * 2], az = ep[i * 2 + 1], dx = ep[i * 2 + 2] - ax, dz = ep[i * 2 + 3] - az, L = Math.hypot(dx, dz) || 1e-3, u = Math.max(0, Math.min(1, ((x0 - ax) * dx + (z0 - az) * dz) / (L * L))), d = (ax + dx * u - x0) ** 2 + (az + dz * u - z0) ** 2; if (d < bd) { bd = d; bi = i; bt = u; before = acc + u * L; } acc += L; }
      const dx = ep[bi * 2 + 2] - ep[bi * 2], dz = ep[bi * 2 + 3] - ep[bi * 2 + 1], fwd = dx * Math.sin(yaw) + dz * Math.cos(yaw) >= 0, cx = ep[bi * 2] + dx * bt, cz = ep[bi * 2 + 1] + dz * bt, h = (this.eh[bi] + (this.eh[bi + 1] - this.eh[bi]) * bt) / 100;
      for (const f of [true, false]) { if (!f && this.oneway(edge)) continue; const nd = this.em[edge * 6 + (f ? 1 : 0)], c = (f ? acc - before : before) + (f === fwd ? 0 : 70), pts = [cx, h, cz]; for (let i = f ? bi + 1 : bi; f ? i < b : i >= a; f ? i++ : i--) pts.push(ep[i * 2], this.eh[i] / 100, ep[i * 2 + 1]); if (c < g[nd]) { g[nd] = c; seed.set(nd, pts); arr.set(nd, f ? edge + 1 : -(edge + 1)); from[nd] = 0; push(nd, c); } }
    }
    while (heap.length) {
      const n = pop(); if (done[n]) continue; done[n] = 1; if (n === t) break;
      for (let a = this.adjO[n]; a < this.adjO[n + 1]; a++) {
        const se = this.adjE[a], e = Math.abs(se) - 1; if (se < 0 && this.oneway(e)) continue; if (edge >= 0 && se === -(from[n] || arr.get(n) || 0)) continue; // no U-turns
        const m = this.em[e * 6 + (se > 0 ? 1 : 0)], c = g[n] + this.elen[e] * COST[this.cls(e)] + 4;
        if (c < g[m]) { g[m] = c; from[m] = se; push(m, c + 0.7 * Math.hypot(np[m * 2] - tx, np[m * 2 + 1] - tz)); }
      }
    }
    if (!done[t]) return null;
    const segs: number[] = []; let n0 = t; for (let n = t; n !== s && from[n] !== 0;) { const se = from[n]; segs.push(se); n = this.em[(Math.abs(se) - 1) * 6 + (se > 0 ? 0 : 1)]; n0 = n; }
    const out: number[] = [...(seed.get(n0) ?? [])];
    for (const se of segs.reverse()) { const e = Math.abs(se) - 1, a = this.eo[e], b = this.eo[e + 1]; for (let k = 0; k < b - a; k++) { const i = se > 0 ? a + k : b - 1 - k; out.push(this.ep[i * 2], this.eh[i] / 100, this.ep[i * 2 + 1]); } }
    return new Float32Array(out);
  }
  nearestNode(x: number, z: number) { let b = -1, bd = 1e18; for (let i = 0; i < this.nN; i++) { if (!this.adjUsable(i)) continue; const d = (this.np[i * 2] - x) ** 2 + (this.np[i * 2 + 1] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; }
  private adjUsable(n: number) { for (let a = this.adjO[n]; a < this.adjO[n + 1]; a++) if (this.cls(Math.abs(this.adjE[a]) - 1) <= 5) return true; return false; }
}
