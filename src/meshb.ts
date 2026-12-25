/** Small geometry builder shared by the tile worker and the prop/vehicle models. */
export type RGB = [number, number, number];
export interface Mat { c: RGB; r?: number; m?: number; e?: number; p?: number }
export const hex = (h: number): RGB => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const lin = (v: number) => Math.round(255 * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
export interface Packed { pos: Float32Array; nor: Int8Array; col: Uint8Array; mat: Uint8Array; idx: Uint32Array }

export class MeshB {
  pos: number[] = []; nor: number[] = []; col: number[] = []; mat: number[] = []; idx: number[] = [];
  private m = { c: [255, 255, 255], v: [200, 0, 0, 0] };
  /** detail multiplier for round shapes; below 1 also drops tiny parts */
  static detail = 1; q = MeshB.detail;
  private T: number[] | null = null; // 4x3 column-major transform
  use(m: Mat) { this.m = { c: m.c.map(lin), v: [Math.round((m.r ?? 0.7) * 255), Math.round((m.m ?? 0) * 255), Math.round((m.e ?? 0) * 255), Math.round((m.p ?? 0) * 255)] }; return this; }
  /** position + yaw (about y) + optional pitch about x */
  at(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0) {
    const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch), e = Math.cos(roll), f = Math.sin(roll);
    // R = Ry * Rx * Rz
    this.T = [a * e + b * d * f, c * f, -b * e + a * d * f, -a * f + b * d * e, c * e, b * f + a * d * e, b * c, -d, a * c, x, y, z]; return this;
  }
  reset() { this.T = null; return this; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const T = this.T; let l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (T) { this.pos.push(T[0] * x + T[3] * y + T[6] * z + T[9], T[1] * x + T[4] * y + T[7] * z + T[10], T[2] * x + T[5] * y + T[8] * z + T[11]); this.nor.push(Math.round(127 * (T[0] * nx + T[3] * ny + T[6] * nz)), Math.round(127 * (T[1] * nx + T[4] * ny + T[7] * nz)), Math.round(127 * (T[2] * nx + T[5] * ny + T[8] * nz)), 0); }
    else { this.pos.push(x, y, z); this.nor.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0); }
    this.col.push(this.m.c[0], this.m.c[1], this.m.c[2], 255); this.mat.push(...this.m.v); return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  quad(a: number[], b: number[], c: number[], d: number[]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const i = this.v(a[0], a[1], a[2], n[0], n[1], n[2]); this.v(b[0], b[1], b[2], n[0], n[1], n[2]); this.v(c[0], c[1], c[2], n[0], n[1], n[2]); this.v(d[0], d[1], d[2], n[0], n[1], n[2]);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); return this;
  }
  /** axis-aligned (in local frame) box from centre + size; tx/tz taper the top */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, tx = 1, tz = 1, bottom = true) {
    const a = sx / 2, h = sy / 2, c = sz / 2, A = a * tx, C = c * tz;
    const p = [[x - a, y - h, z + c], [x + a, y - h, z + c], [x + a, y - h, z - c], [x - a, y - h, z - c], [x - A, y + h, z + C], [x + A, y + h, z + C], [x + A, y + h, z - C], [x - A, y + h, z - C]];
    this.quad(p[0], p[1], p[5], p[4]); this.quad(p[1], p[2], p[6], p[5]); this.quad(p[2], p[3], p[7], p[6]); this.quad(p[3], p[0], p[4], p[7]); this.quad(p[4], p[5], p[6], p[7]); if (bottom) this.quad(p[3], p[2], p[1], p[0]); return this;
  }
  /** box without its hidden back face (wall-mounted) */
  front(x: number, y: number, z: number, sx: number, sy: number, sz: number) { const a = sx / 2, h = sy / 2, c = sz / 2, X = x - a, W = x + a, Y = y - h, H = y + h, Z = z + c, B = z - c; this.quad([X, Y, Z], [W, Y, Z], [W, H, Z], [X, H, Z]); this.quad([X, H, Z], [W, H, Z], [W, H, B], [X, H, B]); this.quad([X, Y, B], [W, Y, B], [W, Y, Z], [X, Y, Z]); if (sy > 0.3 || sz > 0.3) { this.quad([W, Y, Z], [W, Y, B], [W, H, B], [W, H, Z]); this.quad([X, Y, B], [X, Y, Z], [X, H, Z], [X, H, B]); } return this; }
  /** tube between two points with end radii; optional caps */
  tube(a: number[], b: number[], r0: number, r1 = r0, n = 8, cap = true) {
    if (this.q < 1) { n = Math.max(4, Math.round(n * this.q)); if (Math.max(r0, r1) < 0.012) return this; }
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= L; d[1] /= L; d[2] /= L;
    const u = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let p = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const pl = Math.hypot(p[0], p[1], p[2]); p = p.map(k => k / pl);
    const q = [d[1] * p[2] - d[2] * p[1], d[2] * p[0] - d[0] * p[2], d[0] * p[1] - d[1] * p[0]]; const s = this.pos.length / 3;
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, c = Math.cos(t), w = Math.sin(t), nx = p[0] * c + q[0] * w, ny = p[1] * c + q[1] * w, nz = p[2] * c + q[2] * w; this.v(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz); this.v(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz); }
    for (let i = 0; i < n; i++) { const k = s + i * 2; this.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    if (cap) for (const [o, r, g] of [[a, r0, -1], [b, r1, 1]] as [number[], number, number][]) { if (r < 1e-3) continue; const c0 = this.v(o[0], o[1], o[2], d[0] * g, d[1] * g, d[2] * g); for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, c = Math.cos(t) * r, w = Math.sin(t) * r; this.v(o[0] + p[0] * c + q[0] * w, o[1] + p[1] * c + q[1] * w, o[2] + p[2] * c + q[2] * w, d[0] * g, d[1] * g, d[2] * g); } for (let i = 1; i <= n; i++) g > 0 ? this.idx.push(c0, c0 + i, c0 + i + 1) : this.idx.push(c0, c0 + i + 1, c0 + i); }
    return this;
  }
  /** swept tube through points */
  path(pts: number[][], r: number, n = 8) { for (let i = 0; i < pts.length - 1; i++) this.tube(pts[i], pts[i + 1], r, r, n, i === 0 || i === pts.length - 2); return this; }
  /** ellipsoid */
  ball(x: number, y: number, z: number, rx: number, ry = rx, rz = rx, n = 12, m = 8, t0 = 0, t1 = Math.PI) {
    if (this.q < 1) { if (Math.max(rx, ry, rz) < 0.034) return this; n = Math.max(5, Math.round(n * this.q)); m = Math.max(3, Math.round(m * this.q)); }
    const s = this.pos.length / 3;
    for (let j = 0; j <= m; j++) { const t = t0 + (t1 - t0) * j / m, st = Math.sin(t), ct = Math.cos(t); for (let i = 0; i <= n; i++) { const p = (i / n) * Math.PI * 2, nx = Math.cos(p) * st, nz = Math.sin(p) * st; this.v(x + nx * rx, y + ct * ry, z + nz * rz, nx / rx, ct / ry, nz / rz); } }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = s + j * (n + 1) + i, b = a + n + 1; this.idx.push(a, a + 1, b, a + 1, b + 1, b); } return this;
  }
  /** torus in the YZ plane (wheel, axle along x) */
  ring(x: number, y: number, z: number, R: number, r: number, n = 28, m = 8, rx = r) {
    if (this.q < 1) { n = Math.max(8, Math.round(n * this.q)); m = Math.max(4, Math.round(m * this.q)); }
    const s = this.pos.length / 3;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); for (let j = 0; j <= m; j++) { const b = (j / m) * Math.PI * 2, cb = Math.cos(b), sb = Math.sin(b); this.v(x + sb * rx, y + (R + cb * r) * ca, z + (R + cb * r) * sa, sb, cb * ca, cb * sa); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = s + i * (m + 1) + j, b = a + m + 1; this.idx.push(a, a + 1, b, a + 1, b + 1, b); } return this;
  }
  /** Loft along z. Each station: [z, halfWidth, yBottom, yTop, roundness 0..1, topNarrow]. Smooth normals. */
  loft(st: number[][], n = 16, caps = true) {
    n = Math.max(6, Math.round(n * this.q));
    const P: number[][] = [];
    for (const [z, w, y0, y1, k = 0.3, tn = 1] of st) { const cy = (y0 + y1) / 2, hh = (y1 - y0) / 2, e = 2 / (2 + 6 * (1 - k)); for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2 + Math.PI / n, c = Math.cos(a), q = Math.sin(a); const yy = Math.sign(q) * Math.abs(q) ** e; const nar = 1 + (tn - 1) * (yy * 0.5 + 0.5); P.push([Math.sign(c) * Math.abs(c) ** e * w * nar, cy + yy * hh, z]); } }
    return this.skin(P, st.length, n, caps, caps ? [[0, (st[0][2] + st[0][3]) / 2, st[0][0]], [0, (st[st.length - 1][2] + st[st.length - 1][3]) / 2, st[st.length - 1][0]]] : [], [0, 0, 1]);
  }
  /** smooth body of elliptical rings stacked upward: [y, rx, rz, x, z] */
  lathe(st: number[][], n = 12, caps = true) {
    n = Math.max(5, Math.round(n * this.q));
    const P: number[][] = []; for (const [y, rx, rz, x = 0, z = 0] of st) for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; P.push([x + Math.sin(a) * rx, y, z + Math.cos(a) * rz]); }
    const o = (r: number[]) => [r[3] ?? 0, r[0], r[4] ?? 0]; return this.skin(P, st.length, n, caps, [o(st[0]), o(st[st.length - 1])], [0, 1, 0]);
  }
  private skin(P: number[][], R: number, n: number, caps: boolean, cc: number[][], ax: number[]) {
    const s = this.pos.length / 3, N = P.map(() => [0, 0, 0]), W = n + 1, F: number[] = [];
    for (let j = 0; j < R - 1; j++) for (let i = 0; i < n; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; F.push(a, b, c, b, d, c); }
    for (let i = 0; i < F.length; i += 3) { const [a, b, c] = [P[F[i]], P[F[i + 1]], P[F[i + 2]]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) N[F[i + k]][q] += m[q]; }
    for (let j = 0; j < R; j++) { const a = N[j * W], b = N[j * W + n]; for (let q = 0; q < 3; q++) a[q] = b[q] = a[q] + b[q]; }
    P.forEach((p, i) => this.v(p[0], p[1], p[2], N[i][0], N[i][1], N[i][2])); for (const f of F) this.idx.push(s + f);
    if (caps) for (const [j, g] of [[0, -1], [R - 1, 1]]) { const o = cc[g < 0 ? 0 : 1], c0 = this.v(o[0], o[1], o[2], ax[0] * g, ax[1] * g, ax[2] * g); for (let i = 0; i <= n; i++) { const p = P[j * W + i]; this.v(p[0], p[1], p[2], ax[0] * g, ax[1] * g, ax[2] * g); } for (let i = 1; i <= n; i++) g > 0 ? this.idx.push(c0, c0 + i, c0 + i + 1) : this.idx.push(c0, c0 + i + 1, c0 + i); }
    return this;
  }
  get empty() { return !this.idx.length; }
  pack(): Packed { return { pos: new Float32Array(this.pos), nor: new Int8Array(this.nor), col: new Uint8Array(this.col), mat: new Uint8Array(this.mat), idx: new Uint32Array(this.idx) }; }
}
