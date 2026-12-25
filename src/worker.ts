/** Off-thread tile mesher: turns map data into GPU-ready buffers so the main thread never hitches. */
import earcut from 'earcut';
import { City, EDGE_WALK, TILE, hash, rng, type Surf } from './city';
import { MeshB, hex, type Packed, type RGB } from './meshb';

export interface Ground { pos: Float32Array; nor: Int8Array; uv: Float32Array; kind: Uint8Array; idx: Uint32Array }
export interface Walls { pos: Float32Array; nor: Int8Array; uv: Float32Array; fac: Uint8Array; tint: Uint8Array; idx: Uint32Array }
export interface TileMsg { type: 'tile'; key: number; ground: Ground; marks: Ground; walls: Walls; det: Packed; props: Float32Array; signs: { p: Float32Array; t: string[] }; ads: Float32Array; col: Float32Array }
export type Msg = TileMsg | { type: 'ready' } | { type: 'sky'; walls: Walls } | { type: 'far'; pos: Float32Array; nor: Int8Array; col: Uint8Array; idx: Uint32Array };

let C: City;
const K = { road: 0, walk: 1, ground: 2, park: 3, sand: 4, rail: 5, conc: 6, kerb: 7, white: 8, yellow: 9 };

class GB {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; kind: number[] = []; idx: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, k: number) { this.pos.push(x, y, z); this.nor.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0); this.uv.push(u, w); this.kind.push(k); return this.kind.length - 1; }
  /** a,b along the length; quad a0 b0 b1 a1, normal from winding */
  quad(a: number[], b: number[], c: number[], d: number[], k: number, u0 = 0, u1 = 0, v0 = 0, v1 = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, u0, v0, k); this.v(b[0], b[1], b[2], nx, ny, nz, u1, v0, k); this.v(c[0], c[1], c[2], nx, ny, nz, u1, v1, k); this.v(d[0], d[1], d[2], nx, ny, nz, u0, v1, k);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  pack(): Ground { return { pos: new Float32Array(this.pos), nor: new Int8Array(this.nor), uv: new Float32Array(this.uv), kind: new Uint8Array(this.kind), idx: new Uint32Array(this.idx) }; }
}
class WB {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; fac: number[] = []; tint: number[] = []; idx: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, f: number[], t: RGB) { this.pos.push(x, y, z); this.nor.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0); this.uv.push(u, w); this.fac.push(f[0], f[1], f[2], f[3]); this.tint.push(Math.round(t[0] * 255), Math.round(t[1] * 255), Math.round(t[2] * 255), 255); return this.pos.length / 3 - 1; }
  pack(): Walls { return { pos: new Float32Array(this.pos), nor: new Int8Array(this.nor), uv: new Float32Array(this.uv), fac: new Uint8Array(this.fac), tint: new Uint8Array(this.tint), idx: new Uint32Array(this.idx) }; }
}

const L = { shop: 11, roof: 13, tin: 14, blank: 10 };
const FH = [3.3, 3.2, 3.2, 3.2, 3.8, 3.1, 4.2, 3.4, 3.0, 5.0];
const PAL: RGB[][] = [
  [0xb9a285, 0x9f8f7a, 0xa8b39b, 0xc2a06f, 0x8fa3a0, 0xb58a78], [0xd9cfb8, 0xc9c0a8, 0xd8c3a5, 0xb9c4c0, 0xd6b9a4, 0xe3dcc8, 0xbcb8ac], [0xe6ddca, 0xdcc9ae, 0xcfd6cf, 0xe0c0a8, 0xd8d3c6, 0xc7b8a4],
  [0xe2c98f, 0xd99c86, 0xa9c3b4, 0xe8dcc0, 0xb8c6d6, 0xd7b7c0, 0xc9d4a8], [0x9fb4bf, 0x8a9aa5, 0xaebfc0, 0x7f949c], [0xe8e4da, 0xd6cdbf, 0xc9ccce, 0xe5d8c5, 0xbfb6aa], [0xb8a080, 0xa38c70, 0x9c8a78, 0xc4b08e],
  [0xeae0c4, 0xe8c9a8, 0xcfe0d4, 0xf0e6d0, 0xd8c8b8], [0x8fa8b8, 0xb89a88, 0xa8a090, 0x7f9f98, 0xc0b0a0], [0x8d7c6a, 0x9c9184, 0x7a736a, 0xa08870]].map(a => a.map(hex));
const lin = (c: RGB, k = 1): RGB => c.map(v => Math.min(1, (v * k) ** 2.2)) as RGB;

function building(b: number, cx: number, cz: number, w: WB, det: MeshB | null) {
  const a = C.boff[b], n = C.boff[b + 1] - a, H = C.bh[b] / 10, kd = C.bk[b], R = rng(b * 7 + 3), seed = Math.floor(R() * 255), P = C.bpt;
  const tint = lin(PAL[kd][Math.floor(R() * PAL[kd].length)], 0.86 + R() * 0.2), grime = Math.floor(kd === 4 || kd === 5 ? R() * 60 : 90 + R() * 165);
  const fh = FH[kd], xs: number[] = [], zs: number[] = []; let area = 0, mx = 0, mz = 0;
  for (let i = 0; i < n; i++) { xs.push(P[(a + i) * 2] / 32 + cx); zs.push(P[(a + i) * 2 + 1] / 32 + cz); mx += xs[i] / n; mz += zs[i] / n; }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += (xs[i] * zs[j] - xs[j] * zs[i]) / 2; }
  area = Math.abs(area); const sideLayer = R() < 0.45 ? L.blank : kd;
  // towers sit on a podium and step back slightly
  const podium = H > 60 && area > 500 && kd === 5 ? 9 + Math.floor(R() * 3) * 3 : 0;
  const ring = (k: number) => { const X: number[] = [], Z: number[] = []; for (let i = 0; i < n; i++) { X.push(mx + (xs[i] - mx) * k); Z.push(mz + (zs[i] - mz) * k); } return [X, Z]; };
  const wall = (X: number[], Z: number[], y0: number, y1: number, ground: boolean) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, len = Math.hypot(X[j] - X[i], Z[j] - Z[i]); if (len < 0.05) continue;
      const nx = (Z[j] - Z[i]) / len, nz = -(X[j] - X[i]) / len, fl = C.bfl[a + i];
      const layer = len < 1.7 ? L.blank : fl || kd === 4 || kd === 5 ? kd : sideLayer, bays = Math.max(1, Math.round(len / 3.2)), u0 = Math.floor(hash(b, i) * 4);
      const band = (ya: number, yb: number, va: number, vb: number, ly: number, u: number, us: number) => { const f = [ly, seed, grime, fl], q = w.v(X[j], ya, Z[j], nx, 0, nz, u, va, f, tint); w.v(X[i], ya, Z[i], nx, 0, nz, u + us, va, f, tint); w.v(X[i], yb, Z[i], nx, 0, nz, u + us, vb, f, tint); w.v(X[j], yb, Z[j], nx, 0, nz, u, vb, f, tint); w.idx.push(q, q + 1, q + 2, q, q + 2, q + 3); };
      const shop = ground && fl && len > 2.2 && y1 > 3.4 && kd !== 4 && (kd !== 8 || R() < 0.4) && (fl === 2 ? hash(b, 91) < 0.9 : hash(b, 91) < 0.42);
      let y = y0;
      if (shop) { const row = Math.floor(hash(b, i + 50) * 4); band(0, 3.4, row + 0.002, row + 0.998, L.shop + (hash(b, i + 70) < 0.5 ? 0 : 1), Math.floor(hash(b, i + 9) * 4), Math.max(1, Math.round(len / 3.4))); y = 3.4; }
      const floors = Math.max(1, Math.round((y1 - y) / fh)); if (y1 > y) band(y, y1, 0, layer === L.blank ? (y1 - y) / fh : floors, layer, u0, layer === L.blank ? len / 3.2 : bays);
      if (!det) continue;
      const yaw = Math.atan2(nx, nz), px = (X[i] + X[j]) / 2, pz = (Z[i] + Z[j]) / 2, th = (y1 - y) / floors;
      const TT: RGB = [tint[0] ** 0.4545, tint[1] ** 0.4545, tint[2] ** 0.4545];
      if (shop) { // awnings and shutters boxes
        const m = Math.max(1, Math.round(len / 3.4)), sw = len / m;
        for (let s = 0; s < m; s++) { const q = hash(b * 31 + i, s); if (q > 0.62) continue; const o = (s + 0.5) * sw - len / 2; det.use({ c: q < 0.15 ? hex(0x2f6fa8) : q < 0.3 ? hex(0xb8452f) : q < 0.45 ? hex(0x3f7f5a) : hex(0x8d8a80), r: 0.85 }).at(px, 0, pz, yaw); const d = 0.9 + q; const x0 = o - sw * 0.47, x1 = o + sw * 0.47; det.quad([x0, 2.55, d], [x1, 2.55, d], [x1, 2.95, 0.02], [x0, 2.95, 0.02]); det.quad([x0, 2.95, 0.0], [x1, 2.95, 0.0], [x1, 2.53, d], [x0, 2.53, d]); det.quad([x0, 2.38, d], [x1, 2.38, d], [x1, 2.55, d], [x0, 2.55, d]); }
      }
      if (kd !== 8 && kd !== 9 && len > 1.7) det.use({ c: TT, r: 0.92 }).at(px, 0, pz, yaw).front(0, y1 + 0.42, -0.08, len, 0.95, 0.2);
      if (len > 5 && (kd === 4 || kd === 5 || y1 >= 45)) { // tower relief: floor slabs, and balconies on the street side
        const nf = Math.min(floors, 22), bw = len / bays; det.at(px, 0, pz, yaw);
        for (let f = 1; f <= nf; f++) { const yy = y + f * th; det.use({ c: kd === 4 ? [0.42, 0.45, 0.47] : TT, r: 0.8 }).front(0, yy, 0.09, len, kd === 4 ? 0.22 : 0.3, 0.18); if (kd !== 4 && fl) for (let s = 0; s < bays; s++) if ((s + seed) % 3 === 0) { det.use({ c: TT, r: 0.9 }).front(-len / 2 + (s + 0.5) * bw, yy - th, 0.6, bw * 0.94, 0.15, 1.2); det.use({ c: [0.5, 0.62, 0.66], r: 0.12, m: 0.5 }).front(-len / 2 + (s + 0.5) * bw, yy - th + 0.6, 1.17, bw * 0.94, 0.95, 0.05); } }
      }
      if (ground && fl && len > 3.5 && kd !== 4 && kd !== 5 && kd !== 8 && kd !== 9 && y1 < 45) {
        const deep = kd === 0 || kd === 2 || kd === 7 ? 1.05 : 0.45, bw = len / bays; det.at(px, 0, pz, yaw);
        for (let f = 0; f < floors; f++) {
          const yy = y + f * th;
          if (kd === 0 || kd === 7) { det.use({ c: TT, r: 0.9 }).front(0, yy + 0.02, deep / 2, len - 0.1, 0.16, deep); if (kd === 0) { det.use({ c: hash(b, 5) < 0.5 ? hex(0x4d5c4a) : hex(0x5a4536), r: 0.8 }).front(0, yy + 0.95, deep, len - 0.1, 0.07, 0.06); for (let s = 0; s <= bays; s++) { const X9 = -len / 2 + 0.06 + s * (len - 0.12) / bays; det.quad([X9 - 0.05, yy, deep + 0.04], [X9 + 0.05, yy, deep + 0.04], [X9 + 0.05, yy + th, deep + 0.04], [X9 - 0.05, yy + th, deep + 0.04]); }; for (let s = 0; s < bays; s++) det.quad([-len / 2 + s * bw + 0.1, yy + 0.1, deep], [-len / 2 + (s + 1) * bw - 0.1, yy + 0.1, deep], [-len / 2 + (s + 1) * bw - 0.1, yy + 0.9, deep], [-len / 2 + s * bw + 0.1, yy + 0.9, deep]); } else det.front(0, yy + 0.45, deep, len - 0.1, 0.8, 0.1); }
          else for (let s = 0; s < bays; s++) {
            const o = -len / 2 + (s + 0.5) * bw, q = hash(b * 13 + i, f * 32 + s);
            if (kd === 2 && (s + seed) % 2 === 0) { det.use({ c: TT, r: 0.9 }).front(o, yy, deep / 2, bw * 0.92, 0.14, deep); det.use(q < 0.5 ? { c: hex(0x6f7a80), r: 0.35, m: 0.6 } : { c: TT, r: 0.9 }).front(o, yy + 0.5, deep, bw * 0.92, 0.86, 0.06); if (q < 0.3) { det.use({ c: [q * 3, 0.35 + q, 0.9 - q * 2.4], r: 0.95 }); det.quad([o - 0.5, yy + 1.1, deep + 0.05], [o + 0.1, yy + 1.1, deep + 0.05], [o + 0.1, yy + 2, deep + 0.05], [o - 0.5, yy + 2, deep + 0.05]); } }
            else { det.use({ c: TT, r: 0.95 }).front(o, yy + th * 0.83, 0.22, bw * 0.62, 0.08, 0.45); if (q < 0.33) det.use({ c: hex(0xd5d3cb), r: 0.6 }).front(o + bw * 0.12, yy + 0.35, 0.22, 0.82, 0.56, 0.34);  }
          }
        }
        // drain pipes
        det.use({ c: hex(0x6b675f), r: 0.8 }).box(len / 2 - 0.25, y1 / 2, 0.1, 0.11, y1, 0.11);
      }
      det.reset();
    }
  };
  const cap = (X: number[], Z: number[], y: number, ly: number, t: RGB) => { const f = [ly, seed, grime, 0], s = w.pos.length / 3, F: number[] = []; for (let i = 0; i < n; i++) { w.v(X[i], y, Z[i], 0, 1, 0, X[i] / 3.2, Z[i] / 3.2, f, t); F.push(X[i], Z[i]); } const tr = earcut(F); for (let i = 0; i < tr.length; i += 3) { const [p, q, r] = [tr[i], tr[i + 1], tr[i + 2]]; const up = (Z[q] - Z[p]) * (X[r] - X[p]) - (X[q] - X[p]) * (Z[r] - Z[p]); up > 0 ? w.idx.push(s + p, s + q, s + r) : w.idx.push(s + p, s + r, s + q); } };
  const rc = C.bc[b], roofT = [rc >> 10, rc >> 5 & 31, rc & 31].map(v => 0.03 + v / 31 * 0.52) as RGB; // seen from orbit
  const roofL = kd === 8 || kd === 9 ? L.tin : L.roof;
  if (podium) { const [X, Z] = ring(0.8); wall(xs, zs, 0, podium, true); cap(xs, zs, podium, L.roof, roofT); wall(X, Z, podium, H, false); cap(X, Z, H, L.roof, roofT); }
  else { wall(xs, zs, 0, H, true); cap(xs, zs, H, roofL, roofT); }
  if (det && kd !== 8 && kd !== 9 && area > 60) { // rooftop clutter: stair head-room, black Sintex tanks, dish
    const m = Math.min(4, 1 + Math.floor(area / 160)); det.use({ c: [0.62, 0.6, 0.55], r: 0.95 }).at(mx, H, mz, hash(b, 8) * 3).box(0, 1.2, 0, 3, 2.4, 3.6);
    for (let i = 0; i < m; i++) { const x = (hash(b, 20 + i) - 0.5) * Math.sqrt(area) * 0.4, z = (hash(b, 30 + i) - 0.5) * Math.sqrt(area) * 0.4; det.use({ c: hash(b, 40 + i) < 0.75 ? [0.06, 0.06, 0.07] : [0.85, 0.85, 0.82], r: 0.5 }).tube([x, 0.5, z], [x, 1.9, z], 0.65, 0.62, 8).tube([x, 1.9, z], [x, 2.2, z], 0.62, 0.25, 8); }
    det.reset();
  }
}

// ---- elevated road helpers
let elevGrid: Map<number, number[]>;
const S: Surf = { h: 0, edge: -1, dist: 0, s: 0, road: false, dx: 0, dz: 0 };
function overlapDeck(x: number, z: number, h: number, self: number) {
  const c = elevGrid.get(City.key(Math.floor(x / 32), Math.floor(z / 32))); if (!c) return false;
  for (const i of c) {
    const e = C.segE[i]; if (e === self) continue;
    const ax = C.ep[i * 2], az = C.ep[i * 2 + 1], dx = C.ep[i * 2 + 2] - ax, dz = C.ep[i * 2 + 3] - az, l2 = dx * dx + dz * dz || 1e-6, t = ((x - ax) * dx + (z - az) * dz) / l2;
    if (t < -0.05 || t > 1.05) continue; const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < C.width(e) / 2 - 0.1 && Math.abs((C.eh[i] + (C.eh[i + 1] - C.eh[i]) * t) / 100 - h) < 1.3) return true;
  }
  return false;
}

function tile(key: number): TileMsg | null {
  const ti = C.tileIdx.get(key); if (ti === undefined) return null;
  const T = C.tiles, tx = T[ti], tz = T[ti + 1], cx = (tx + 0.5) * TILE, cz = (tz + 0.5) * TILE, X0 = tx * TILE, Z0 = tz * TILE;
  const g = new GB(), mk = new GB(), w = new WB(), det = new MeshB(), props: number[] = [], ads: number[] = [], col: number[] = [];
  const prop = (t: number, x: number, y: number, z: number, r: number, s: number) => props.push(t, x, y, z, r, s);
  const own = (x: number, z: number) => x >= X0 && x < X0 + TILE && z >= Z0 && z < Z0 + TILE;
  // flat layers
  for (let l = 0; l < 6; l++) {
    const y = l === K.walk ? 0.15 : l === K.rail ? 0.12 : 0; let r = T[ti + 4 + l]; const end = T[ti + 5 + l];
    while (r < end) {
      const F: number[] = [], H: number[] = []; const s = g.kind.length;
      do {
        if (C.rfl[r]) H.push(F.length / 2); const a = C.roff[r], b = C.roff[r + 1], q0 = F.length / 2;
        for (let i = a; i < b; i++) { const x = C.rpt[i * 2] / 32 + cx, z = C.rpt[i * 2 + 1] / 32 + cz; F.push(x, z); g.v(x, y, z, 0, 1, 0, 0, 0, l); }
        if (y) { // kerb faces, skipping tile seams
          let u = 0; const onEdge = (x: number, z: number, x2: number, z2: number) => (Math.abs(x - x2) < 0.04 && (Math.abs(x - X0) < 0.05 || Math.abs(x - X0 - TILE) < 0.05)) || (Math.abs(z - z2) < 0.04 && (Math.abs(z - Z0) < 0.05 || Math.abs(z - Z0 - TILE) < 0.05));
          let A = 0; for (let i = q0, j = F.length / 2 - 1; i < F.length / 2; j = i++) A += F[j * 2] * F[i * 2 + 1] - F[i * 2] * F[j * 2 + 1];
          const flip = (A > 0) === !!C.rfl[r];
          for (let i = 0, m = b - a; i < m; i++) { const p = q0 + i, q = q0 + (i + 1) % m; const x = F[p * 2], z = F[p * 2 + 1], x2 = F[q * 2], z2 = F[q * 2 + 1], len = Math.hypot(x2 - x, z2 - z); if (!onEdge(x, z, x2, z2)) { const kk = l === K.walk ? K.kerb : K.rail; flip ? skirt.push([x, z, x2, z2, u, u + len, kk]) : skirt.push([x2, z2, x, z, u, u + len, kk]); } u += len; }
        }
        r++;
      } while (r < end && C.rfl[r]);
      const t = earcut(F, H);
      for (let i = 0; i < t.length; i += 3) { const [p, q, o] = [t[i], t[i + 1], t[i + 2]]; const up = (F[q * 2 + 1] - F[p * 2 + 1]) * (F[o * 2] - F[p * 2]) - (F[q * 2] - F[p * 2]) * (F[o * 2 + 1] - F[p * 2 + 1]); up > 0 ? g.idx.push(s + p, s + q, s + o) : g.idx.push(s + p, s + o, s + q); }
      for (const [x, z, x2, z2, u0, u1, k] of skirt) g.quad([x2, 0, z2], [x, 0, z], [x, y, z], [x2, y, z2], k, u1, u0, 0, y);
      skirt.length = 0;
    }
  }
  // buildings
  for (let b = T[ti + 2]; b < T[ti + 3]; b++) building(b, cx, cz, C.bh[b] < 450 ? w : new WB(), det); // towers are drawn with the skyline, so only their relief is needed here
  // edges touching the tile
  const es = new Set<number>(); for (let x = Math.floor(X0 / 64); x < (X0 + TILE) / 64; x++) for (let z = Math.floor(Z0 / 64); z < (Z0 + TILE) / 64; z++) for (const i of C.cell(x * 64 + 1, z * 64 + 1) ?? []) es.add(C.segE[i]);
  const o = [0, 0, 0, 0, 0], q = [0, 0, 0, 0, 0];
  for (const e of es) {
    const c = C.cls(e), W = C.width(e), hw = W / 2, len = C.elen[e], ow = C.oneway(e), a = C.eo[e], n = C.eo[e + 1] - a, d0 = C.deg[C.em[e * 6]], d1 = C.deg[C.em[e * 6 + 1]];
    let s = 0;
    for (let i = a; i < a + n - 1; i++) { // elevated deck
      const ax = C.ep[i * 2], az = C.ep[i * 2 + 1], bx = C.ep[i * 2 + 2], bz = C.ep[i * 2 + 3], l = Math.hypot(bx - ax, bz - az); s += l;
      if (!(C.eh[i] || C.eh[i + 1]) || !own((ax + bx) / 2, (az + bz) / 2)) continue;
      const dirAt = (k: number) => { const p = Math.max(a, k - 1), m = Math.min(a + n - 1, k + 1), dx = C.ep[m * 2] - C.ep[p * 2], dz = C.ep[m * 2 + 1] - C.ep[p * 2 + 1], L2 = Math.hypot(dx, dz) || 1; return [dx / L2, dz / L2]; };
      const [ux, uz] = dirAt(i), [vx, vz] = dirAt(i + 1), y0 = C.eh[i] / 100 + 0.02, y1 = C.eh[i + 1] / 100 + 0.02, ex = 0.25;
      const P = (sd: number, off: number, y: number, end: number): number[] => end ? [bx - vz * sd * off + ux * ex, y, bz + vx * sd * off + uz * ex] : [ax - uz * sd * off - ux * ex, y, az + ux * sd * off - uz * ex];
      g.quad(P(1, hw, y0, 0), P(1, hw, y1, 1), P(-1, hw, y1, 1), P(-1, hw, y0, 0), K.road, s - l, s, 0, W);
      const dk = 1.1; if (Math.max(y0, y1) > 2.4) g.quad(P(-1, hw + 0.3, y0 - dk, 0), P(-1, hw + 0.3, y1 - dk, 1), P(1, hw + 0.3, y1 - dk, 1), P(1, hw + 0.3, y0 - dk, 0), K.conc);
      for (const sd of [1, -1]) {
        const mx2 = (P(sd, hw + 0.4, 0, 0)[0] + P(sd, hw + 0.4, 0, 1)[0]) / 2, mz2 = (P(sd, hw + 0.4, 0, 0)[2] + P(sd, hw + 0.4, 0, 1)[2]) / 2, ym = (y0 + y1) / 2;
        if (overlapDeck(mx2, mz2, ym, e)) continue;
        const open = ym < 0.45, H = open ? 0 : 0.85, B0 = y0 > 2.4 && y1 > 2.4 ? y0 - dk : 0, B1 = B0 ? y1 - dk : 0, Q = (off: number, y: number, k: number) => P(sd, off, y, k);
        const f = (p: number[], r: number[], t: number[], v: number[]) => sd > 0 ? g.quad(p, r, t, v, K.conc, s - l, s, 0, 1) : g.quad(r, p, v, t, K.conc, s, s - l, 0, 1);
        f(Q(hw + 0.3, B1, 1), Q(hw + 0.3, B0, 0), Q(hw + 0.3, y0 + H, 0), Q(hw + 0.3, y1 + H, 1));
        if (H) { f(Q(hw, y0, 0), Q(hw, y1, 1), Q(hw, y1 + H, 1), Q(hw, y0 + H, 0)); f(Q(hw + 0.3, y1 + H, 1), Q(hw + 0.3, y0 + H, 0), Q(hw, y0 + H, 0), Q(hw, y1 + H, 1)); }
      }
    }
    const cut0 = d0 > 2 ? 7 + hw * 0.5 : 0, cut1 = d1 > 2 ? 7 + hw * 0.5 : 0;
    const strip = (s0: number, s1: number, off: number, wd: number, k: number) => { C.at(e, s0, o); C.at(e, s1, q); if (!own((o[0] + q[0]) / 2, (o[2] + q[2]) / 2)) return; const p = (r: number[], f: number) => [r[0] - r[4] * f, r[1] + 0.025, r[2] + r[3] * f]; mk.quad(p(o, off + wd / 2), p(q, off + wd / 2), p(q, off - wd / 2), p(o, off - wd / 2), k, s0, s1, 0, wd); };
    if (c <= 4 && W > 5.5 && len > cut0 + cut1 + 4) {
      const lanes = Math.max(1, Math.floor(W / 3.1));
      for (let t = cut0; t < len - cut1; t += 7.5) {
        const t1 = Math.min(t + 3, len - cut1), t2 = Math.min(t + 7.5, len - cut1);
        if (ow) for (let k = 1; k < lanes; k++) strip(t, t1, -hw + k * W / lanes, 0.13, K.white);
        else { const big = c <= 3; if (big) { strip(t, t2, -0.13, 0.12, K.yellow); strip(t, t2, 0.13, 0.12, K.yellow); const m = Math.floor(hw / 3); for (let k = 1; k < m; k++) { strip(t, t1, k * hw / m, 0.12, K.white); strip(t, t1, -k * hw / m, 0.12, K.white); } } else strip(t, t1, 0, 0.13, K.white); }
        if (c <= 3) { strip(t, t2, hw - 0.28, 0.12, K.white); strip(t, t2, -hw + 0.28, 0.12, ow ? K.yellow : K.white); }
      }
      if (c <= 3) for (const [dg, sg, base] of [[d0, 1, 0], [d1, -1, len]]) if (dg > 2 && hash(e, base > 0 ? 1 : 0) < 0.55 && len > 26) { const s0 = base + sg * (5 + hw * 0.4), s1 = s0 + sg * 2.6; for (let k = -hw + 0.6; k < hw - 0.4; k += 1.05) strip(Math.min(s0, s1), Math.max(s0, s1), k, 0.5, K.white); strip(Math.min(s1 + sg * 1, s1 + sg * 1.35), Math.max(s1 + sg * 1, s1 + sg * 1.35), ow ? 0 : sg > 0 ? hw / 2 : -hw / 2, ow ? W - 0.6 : hw - 0.4, K.white); }
    }
    // street furniture ------------------------------------------------------
    const side = (st: number, off: number) => { C.at(e, st, o); return [o[0] - o[4] * off, o[1], o[2] + o[3] * off, Math.atan2(o[3], o[4])]; }; // off>0 : right of travel
    const step = c <= 3 ? 30 : 34;
    if (c <= 5) for (let t = step * (0.3 + 0.4 * hash(e, 2)), k = 0; t < len; t += step, k++) {
      const sd = ow ? -1 : k % 2 ? 1 : -1, [x, y, z, r] = side(t, sd * (hw + (EDGE_WALK[c] > 1 ? 0.55 : 0.12))); if (!own(x, z)) continue;
      if (y < 0.1 && (C.inRoad(x, z) || !C.isLand(x, z))) continue; if (y > 0.1 && overlapDeck(x, z, y, e)) continue;
      prop(0, x, y > 0.3 ? y + 0.8 : 0.1, z, r + (sd > 0 ? Math.PI / 2 : -Math.PI / 2), c <= 3 ? 1 : 0.72); if (y < 0.3) col.push(x, z, 0.16);
    }
    if (C.parks(e)) for (let t = 11; t < len - 12; t += 5.4) {
      const h = hash(e, 1000 + (t | 0)); if (h > 0.6) continue; const [x, y, z, r] = side(t, hw - 1.0); if (y > 0 || !own(x, z)) continue;
      if (h < 0.24) for (let k = 0; k < 5; k++) { if (hash(e, t * 9 + k | 0) < 0.25) continue; const p = side(t - 2 + k * 0.85, hw - 0.85); prop(hash(e, t * 7 + k | 0) < 0.6 ? 7 : 8, p[0], 0, p[2], p[3] + 1.25, hash(e, t * 5 + k | 0)); col.push(p[0], p[2], 0.45); }
      else { const ty = h < 0.36 ? 3 : h < 0.47 ? 4 : h < 0.55 ? 5 : 6; prop(ty, x, 0, z, r, hash(e, 7 + t | 0)); col.push(x + o[3] * 1.2, z + o[4] * 1.2, 0.85, x - o[3] * 1.2, z - o[4] * 1.2, 0.85); }
    }
    if (c <= 4) for (let t = 18 + 20 * hash(e, 77); t < len - 14; t += 46) { const h = hash(e, 300 + (t | 0)); if (h > 0.42) continue; const [x, y, z, r] = side(t, -(hw + 1.45)); if (y > 0 || !own(x, z) || !C.inLayer(1, x, z)) continue; const pt = { x, z }; if (C.pushBuildings(pt, 0.9)) continue; prop(h < 0.24 ? 9 : 12, x, 0.15, z, r - Math.PI / 2, h * 2); col.push(x, z, 0.9); }
    if (c <= 2) for (let t = 60 * hash(e, 78) + 20; t < len; t += 190) { const [x, y, z, r] = side(t, -(hw + 4.5)); if (y > 0 || !own(x, z) || C.inRoad(x, z) || !C.isLand(x, z)) continue; const pt = { x, z }; if (C.pushBuildings(pt, 1.2)) continue; ads.push(x, 9.5, z, r + Math.PI - 0.35, Math.floor(hash(e, t | 0) * 8)); det.use({ c: [0.35, 0.36, 0.38], r: 0.6, m: 0.5 }).tube([x, 0, z], [x, 7, z], 0.24, 0.2, 8); det.at(x, 9.5, z, r + Math.PI - 0.35).box(0, 0, -0.16, 9.4, 5.4, 0.25).reset(); col.push(x, z, 0.4); }
    if (s > 0 && n > 1) for (let t = 14; t < len; t += 28) { // flyover piers
      C.at(e, t, o); if (o[1] < 3.6 || !own(o[0], o[2])) continue; if (C.inRoad(o[0], o[2])) continue; const top = o[1] - 1.05;
      let below = false; C.surface(o[0], o[2], 0, S); if (S.road && S.h < o[1] - 2) below = true; if (below) continue;
      det.use({ c: [0.6, 0.59, 0.56], r: 0.92 }).tube([o[0], -3, o[2]], [o[0], top - 1, o[2]], 0.85, 0.85, 12, false).at(o[0], top - 0.55, o[2], Math.atan2(o[3], o[4])).box(0, 0, 0, Math.max(2.4, W * 0.9), 1.1, 1.9).reset(); col.push(o[0], o[2], 1.0);
      if (C.isLand(o[0], o[2])) for (let k = 0; k < 4; k++) { det.use({ c: k % 2 ? [0.06, 0.06, 0.06] : [0.95, 0.72, 0.05], r: 0.8 }).tube([o[0], k * 0.35, o[2]], [o[0], k * 0.35 + 0.35, o[2]], 0.88, 0.88, 12, false); }
    }
  }
  // railways
  for (let k = 0; k < C.lk.length; k++) for (let i = C.lo[k]; i < C.lo[k + 1] - 1; i++) {
    const ax = C.lp[i * 2], az = C.lp[i * 2 + 1], bx = C.lp[i * 2 + 2], bz = C.lp[i * 2 + 3], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
    if (Math.max(ax, bx) < X0 || Math.min(ax, bx) > X0 + TILE || Math.max(az, bz) < Z0 || Math.min(az, bz) > Z0 + TILE) continue;
    for (let t = 0; t < l; t += 12) {
      const L1 = Math.min(12, l - t), mx = ax + ux * (t + L1 / 2), mz = az + uz * (t + L1 / 2); if (!own(mx, mz)) continue; const yaw = Math.atan2(ux, uz);
      if (C.lk[k]) { det.use({ c: [0.66, 0.65, 0.62], r: 0.9 }).at(mx, 8, mz, yaw).box(0, 0, 0, 0.85, 1.5, L1 + 0.05).reset(); if (Math.floor(t / 12) % 2 === 0) det.tube([mx, 0, mz], [mx, 7.3, mz], 0.6, 0.6, 10, false); continue; }
      det.use({ c: [0.45, 0.33, 0.26], r: 0.35, m: 0.8 }).at(mx, 0.2, mz, yaw).box(-0.84, 0, 0, 0.08, 0.16, L1 + 0.05, 1, 1, false).box(0.84, 0, 0, 0.08, 0.16, L1 + 0.05, 1, 1, false); det.use({ c: [0.5, 0.48, 0.45], r: 1 }); for (let d = 0.4; d < L1; d += 0.9) det.quad([-1.3, -0.06, d - L1 / 2 + 0.13], [1.3, -0.06, d - L1 / 2 + 0.13], [1.3, -0.06, d - L1 / 2 - 0.13], [-1.3, -0.06, d - L1 / 2 - 0.13]); det.reset();
      if (Math.floor(t / 12) % 4 === 1) { const x = mx - uz * 2.5, z = mz + ux * 2.5; det.use({ c: [0.42, 0.44, 0.45], r: 0.6, m: 0.5 }).tube([x, 0, z], [x, 7, z], 0.12, 0.1, 6); det.tube([x, 6.3, z], [mx, 6.3, mz], 0.05, 0.05, 5); }
    }
  }
  // mapped points
  // every tree the canopy model sees, nudged off the carriageway where branches overhang it
  const row = ti / 11, planted = new Set<number>();
  for (let i = C.to[row]; i < C.to[row + 1]; i++) {
    const pt = { x: C.tp[i * 2] / 32 + cx, z: C.tp[i * 2 + 1] / 32 + cz }, H = C.th[i] / 8, h = hash(i, 4);
    if (C.inRoad(pt.x, pt.z)) { C.surface(pt.x, pt.z, 0, S); if (S.edge < 0) continue; const e = S.edge; let best = 1e9, bs = 0; for (let t = 0; t < C.elen[e]; t += 2) { C.at(e, t, o); const d = Math.hypot(o[0] - pt.x, o[2] - pt.z); if (d < best) { best = d; bs = t; } } C.at(e, bs, o); const sd = (pt.x - o[0]) * -o[4] + (pt.z - o[2]) * o[3] > 0 ? 1 : -1, f = C.width(e) / 2 + 1.1; pt.x = o[0] - o[4] * f * sd; pt.z = o[2] + o[3] * f * sd; }
    C.pushBuildings(pt, 0.5); if (C.inRoad(pt.x, pt.z) || !C.isLand(pt.x, pt.z)) continue; const k = Math.floor(pt.x / 3) * 40000 + Math.floor(pt.z / 3); if (planted.has(k)) continue; planted.add(k);
    const kind = H > 7 && h < 0.13 ? 16 : h < 0.78 ? 15 : 17; prop(kind, pt.x, 0, pt.z, h * 90, Math.max(0.55, Math.min(2.3, H / (kind === 16 ? 10.5 : 7.4)))); col.push(pt.x, pt.z, 0.28);
  }
  for (let i = 0; i < C.sig.length; i += 2) if (own(C.sig[i], C.sig[i + 1])) { C.surface(C.sig[i], C.sig[i + 1], 0, S); if (S.edge < 0) continue; const f = C.width(S.edge) / 2 + 0.5, x = C.sig[i] + S.dz * f, z = C.sig[i + 1] - S.dx * f; prop(1, x, 0.1, z, Math.atan2(S.dx, S.dz), i / 2); col.push(x, z, 0.2); }
  for (let i = 0; i < C.bus.length; i += 3) if (own(C.bus[i], C.bus[i + 1])) { const bx = C.bus[i], bz = C.bus[i + 1]; C.surface(bx, bz, 0, S); if (S.edge < 0 || S.dist > 25 || C.cls(S.edge) > 5) continue; const f = C.width(S.edge) / 2 + 1.5, sg = -1; C.at(S.edge, 0, o); let best = 1e9, bs = 0; for (let t = 0; t < C.elen[S.edge]; t += 3) { C.at(S.edge, t, o); const d = Math.hypot(o[0] - bx, o[2] - bz); if (d < best) { best = d; bs = t; } } C.at(S.edge, bs, o); const x = o[0] - o[4] * f * sg, z = o[2] + o[3] * f * sg; const pt = { x, z }; if (o[1] > 0 || C.inRoad(x, z) || C.pushBuildings(pt, 0.8)) continue; prop(2, x, 0.15, z, Math.atan2(o[3], o[4]) - Math.PI / 2, 0); col.push(x + o[3] * 1.4, z + o[4] * 1.4, 0.7, x - o[3] * 1.4, z - o[4] * 1.4, 0.7); }
  // shop signs from real place names
  const sp: number[] = [], st: string[] = [], used = new Set<string>();
  for (let i = 0; i < C.shop.length && st.length < 63; i += 3) {
    const x = C.shop[i], z = C.shop[i + 1]; if (!own(x, z)) continue; let bd = 18, br: number[] | null = null, bk = '';
    for (let b = T[ti + 2]; b < T[ti + 3]; b++) { const a = C.boff[b], n = C.boff[b + 1] - a; if (C.bh[b] < 34 || Math.abs(C.bpt[a * 2] / 32 + cx - x) > 70 || Math.abs(C.bpt[a * 2 + 1] / 32 + cz - z) > 70) continue;
      for (let k = 0; k < n; k++) { if (!C.bfl[a + k]) continue; const j = (k + 1) % n, ax = C.bpt[(a + k) * 2] / 32 + cx, az = C.bpt[(a + k) * 2 + 1] / 32 + cz, dx = C.bpt[(a + j) * 2] / 32 + cx - ax, dz = C.bpt[(a + j) * 2 + 1] / 32 + cz - az, len = Math.hypot(dx, dz); if (len < 3) continue; const m = Math.max(1, Math.floor(len / 3.4)); let t = ((x - ax) * dx + (z - az) * dz) / (len * len); t = Math.max(0, Math.min(0.999, t)); const d = Math.hypot(ax + dx * t - x, az + dz * t - z); if (d >= bd) continue; let sl = Math.floor(t * m); for (let r = 0; r < m && used.has(`${b},${k},${sl}`); r++) sl = (sl + 1) % m; if (used.has(`${b},${k},${sl}`)) continue; const u = (sl + 0.5) / m; bd = d; bk = `${b},${k},${sl}`; br = [ax + dx * u + dz / len * 0.16, 3.02, az + dz * u - dx / len * 0.16, dz / len, -dx / len, len / m * 0.94]; } }
    if (br) { used.add(bk); sp.push(...br); st.push(C.strings[C.shop[i + 2]]); }
  }
  return { type: 'tile', key, ground: g.pack(), marks: mk.pack(), walls: w.pack(), det: det.pack(), props: new Float32Array(props), signs: { p: new Float32Array(sp), t: st }, ads: new Float32Array(ads), col: new Float32Array(col) };
}
const skirt: number[][] = [];

function skyline(): Walls { const w = new WB(), T = C.tiles; for (let i = 0; i < T.length; i += 11) for (let b = T[i + 2]; b < T[i + 3]; b++) if (C.bh[b] >= 450) building(b, (T[i] + 0.5) * TILE, (T[i + 1] + 0.5) * TILE, w, null); return w.pack(); }
/** Coarse massing for everything beyond the streamed radius: one box per 64 m cell */
function far() {
  const pos: number[] = [], nor: number[] = [], colr: number[] = [], idx: number[] = [], T = C.tiles;
  const q = (p: number[][], n: number[], c: number[]) => { const s = pos.length / 3; for (const v of p) { pos.push(...v); nor.push(n[0] * 127, n[1] * 127, n[2] * 127, 0); colr.push(c[0], c[1], c[2], 255); } idx.push(s, s + 1, s + 2, s, s + 2, s + 3); };
  for (let i = 0; i < T.length; i += 11) {
    if (T[i + 4] === T[i + 10]) continue; const cx = (T[i] + 0.5) * TILE, cz = (T[i + 1] + 0.5) * TILE, cells = new Map<number, number[]>();
    for (let gx = 0; gx < 6; gx++) for (let gz = 0; gz < 6; gz++) { const x = cx - 106.7 + gx * 42.67, z = cz - 106.7 + gz * 42.67; if (C.isLand(x, z)) q([[x - 21.4, -0.4, z + 21.4], [x + 21.4, -0.4, z + 21.4], [x + 21.4, -0.4, z - 21.4], [x - 21.4, -0.4, z - 21.4]], [0, 1, 0], C.inLayer(3, x, z) ? [50, 75, 35] : [95, 85, 70]); }
    for (let b = T[i + 2]; b < T[i + 3]; b++) { const h = C.bh[b] / 10; if (h >= 45) continue; const a = C.boff[b], x = C.bpt[a * 2] / 32, z = C.bpt[a * 2 + 1] / 32, k = Math.floor(x / 43 + 3) * 16 + Math.floor(z / 43 + 3); const c = cells.get(k); if (!c) cells.set(k, [h, 1, x, z]); else { c[0] += h; c[1]++; c[2] += x; c[3] += z; } }
    for (const [k, c] of cells) { const h = c[0] / c[1] * 1.1, x = c[2] / c[1] + cx, z = c[3] / c[1] + cz, s = 9 + Math.min(9, c[1] * 1.2), t = Math.floor(120 + hash(k, i) * 60), A = [t, t * 0.92, t * 0.82]; q([[x - s, 0, z + s], [x + s, 0, z + s], [x + s, h, z + s], [x - s, h, z + s]], [0, 0, 1], A); q([[x + s, 0, z + s], [x + s, 0, z - s], [x + s, h, z - s], [x + s, h, z + s]], [1, 0, 0], A); q([[x + s, 0, z - s], [x - s, 0, z - s], [x - s, h, z - s], [x + s, h, z - s]], [0, 0, -1], A); q([[x - s, 0, z - s], [x - s, 0, z + s], [x - s, h, z + s], [x - s, h, z - s]], [-1, 0, 0], A); q([[x - s, h, z + s], [x + s, h, z + s], [x + s, h, z - s], [x - s, h, z - s]], [0, 1, 0], [t * 0.7, t * 0.68, t * 0.65]); }
  }
  return { type: 'far' as const, pos: new Float32Array(pos), nor: new Int8Array(nor), col: new Uint8Array(colr), idx: new Uint32Array(idx) };
}
const bufs = (o: unknown, out: Transferable[] = []): Transferable[] => { if (ArrayBuffer.isView(o)) out.push(o.buffer as ArrayBuffer); else if (o && typeof o === 'object') for (const v of Object.values(o)) bufs(v, out); return out; };
const send = (m: Msg) => (self as unknown as Worker).postMessage(m, bufs(m));

self.onmessage = (ev: MessageEvent) => {
  const m = ev.data;
  if (m.raw) {
    C = new City(m.raw); elevGrid = new Map();
    for (let i = 0; i < C.eh.length - 1; i++) if (C.segE[i] === C.segE[i + 1] && (C.eh[i] || C.eh[i + 1])) { const ax = C.ep[i * 2], az = C.ep[i * 2 + 1], bx = C.ep[i * 2 + 2], bz = C.ep[i * 2 + 3]; for (let x = Math.floor((Math.min(ax, bx) - 8) / 32); x <= Math.floor((Math.max(ax, bx) + 8) / 32); x++) for (let z = Math.floor((Math.min(az, bz) - 8) / 32); z <= Math.floor((Math.max(az, bz) + 8) / 32); z++) { const k = City.key(x, z); let c = elevGrid.get(k); if (!c) elevGrid.set(k, c = []); c.push(i); } }
    send({ type: 'ready' });
  } else if (m.sky) send({ type: 'sky', walls: skyline() });
  else if (m.far) send(far());
  else { const t = tile(m.key); if (t) send(t); }
};
