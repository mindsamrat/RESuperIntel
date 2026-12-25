/** Every texture in the game is painted at load time - no image downloads. */
import * as THREE from 'three';
import { hash, rng } from './city';

const wrap = (v: number, n: number) => ((v % n) + n) % n;
function noise(N: number, cells: number, seed: number) { // tileable value noise
  const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = hash(seed, i);
  const o = new Float32Array(N * N), s = cells / N;
  for (let y = 0; y < N; y++) { const fy = y * s, y0 = Math.floor(fy), ty = fy - y0, wy = ty * ty * (3 - 2 * ty), a = wrap(y0, cells) * cells, b = wrap(y0 + 1, cells) * cells; for (let x = 0; x < N; x++) { const fx = x * s, x0 = Math.floor(fx), tx = fx - x0, wx = tx * tx * (3 - 2 * tx), p = wrap(x0, cells), q = wrap(x0 + 1, cells); o[y * N + x] = (g[a + p] * (1 - wx) + g[a + q] * wx) * (1 - wy) + (g[b + p] * (1 - wx) + g[b + q] * wx) * wy; } }
  return o;
}
function fbm(N: number, c: number, oct: number, seed: number) { const o = new Float32Array(N * N); let a = 0.5; for (let k = 0; k < oct; k++) { const n = noise(N, c << k, seed + k); for (let i = 0; i < o.length; i++) o[i] += n[i] * a; a *= 0.5; } return o; }

/** RGBA = tileable noises at different scales */
export function noiseTex() { const N = 256, d = new Uint8Array(N * N * 4), a = fbm(N, 4, 5, 1), b = fbm(N, 8, 4, 9), c = noise(N, 64, 3), e = fbm(N, 16, 3, 5); for (let i = 0; i < N * N; i++) { d[i * 4] = a[i] * 262; d[i * 4 + 1] = b[i] * 270; d[i * 4 + 2] = c[i] * 255; d[i * 4 + 3] = e[i] * 290; } const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }

/** Layers: 0 asphalt 1 pavers 2 dusty ground 3 grass 4 sand 5 ballast 6 concrete. RGB albedo, A height. */
export function groundTex(aniso: number) {
  const N = 512, d = new Uint8Array(N * N * 4 * 7), n1 = fbm(N, 4, 6, 11), n2 = noise(N, 128, 12), n3 = noise(N, 256, 13), n4 = fbm(N, 16, 4, 14), n5 = noise(N, 64, 15);
  const put = (l: number, i: number, r: number, g: number, b: number, h: number) => { const o = (l * N * N + i) * 4; d[o] = Math.max(0, Math.min(255, r)); d[o + 1] = Math.max(0, Math.min(255, g)); d[o + 2] = Math.max(0, Math.min(255, b)); d[o + 3] = Math.max(0, Math.min(255, h)); };
  // cracks for asphalt from ridged noise
  const cr = fbm(N, 3, 5, 31);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, a = n1[i], g = n3[i], m = n2[i];
    { const st = g > 0.62 ? (g - 0.62) * 150 : 0, ck = Math.abs(cr[i] - 0.5) < 0.006 ? 1 : 0, b = 82 + (a - 0.5) * 40 + st * 0.4 + (m - 0.5) * 12 - ck * 26; put(0, i, b * 1.03, b, b * 0.96, 110 + st * 2.2 + (m - 0.5) * 60 - ck * 90); }
    { // interlocking pavers, 0.4 x 0.2 m on a 4 m repeat
      const U = x / N * 20, V = y / N * 10, row = Math.floor(U), v = V + (row % 2) * 0.5, fx = Math.abs(U - row - 0.5), fy = Math.abs(v - Math.floor(v) - 0.5), j = Math.max(fx, 0.5 - (0.5 - fy) * 2), e = j > 0.45 ? 0 : 1, id = hash(row, wrap(Math.floor(v), 10) + 77), red = id < 0.38, s = 0.82 + id * 0.3 + (m - 0.5) * 0.25 + (a - 0.5) * 0.4;
      e ? put(1, i, (red ? 158 : 150) * s, (red ? 98 : 142) * s, (red ? 82 : 128) * s, 170 + (m - 0.5) * 40) : put(1, i, 70, 64, 56, 40); }
    { const s = 0.8 + a * 0.45 + (m - 0.5) * 0.16; put(2, i, 142 * s, 126 * s, 106 * s, 100 + (n4[i] - 0.5) * 160 + (g > 0.85 ? 60 : 0)); }
    { const s = 0.55 + n5[i] * 0.35 + g * 0.35, dry = Math.max(0, a - 0.5) * 2.2; put(3, i, (70 + dry * 90) * s, (96 + dry * 50) * s, (44 + dry * 26) * s, g * 200); }
    { const s = 0.88 + a * 0.2 + (m - 0.5) * 0.1; put(4, i, 196 * s, 172 * s, 132 * s, 90 + n4[i] * 120); }
    { const s = 0.4 + n5[i] * 0.7 + (m - 0.5) * 0.5; put(5, i, 122 * s, 104 * s, 92 * s, n5[i] * 255); }
    { const seam = y % 128 < 2 ? 0.7 : 1, s = (0.84 + a * 0.32 + (m - 0.5) * 0.08) * seam; put(6, i, 158 * s, 154 * s, 145 * s, 120 * seam + (m - 0.5) * 30); }
  }
  return arr(d, N, 7, aniso);
}
function arr(d: Uint8Array, N: number, n: number, aniso: number) { const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, N, N, n); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; }

type Ctx = CanvasRenderingContext2D;
export const mkCanvas = (w: number, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const SHOPS: [string, string, string][] = [['वडा पाव सेंटर', '#c8102e', '#ffe35a'], ['मेडिकल & GENERAL', '#0a7d3c', '#fff'], ['XEROX · PRINT', '#1b3f8b', '#fff'], ['किराणा भांडार', '#e2a400', '#3a1a00'], ['MOBILE REPAIR', '#111', '#4cf'], ['चहा कट्टा', '#6b2d12', '#ffdca8'], ['SAREE EMPORIUM', '#8a1257', '#ffd9ef'], ['TAILORS · लेडीज़', '#24565c', '#fff'], ['HARDWARE & PAINTS', '#f2f2ee', '#b3150e'], ['COLD DRINK HOUSE', '#b00020', '#fff'], ['FARSAN & SWEETS', '#ff8a00', '#5a0f00'], ['ज्वेलर्स', '#5a0a14', '#f8d978'], ['OPTICIANS', '#e9f1f4', '#0b4a70'], ['STATIONERY', '#ffd200', '#14243c'], ['GYM · FITNESS', '#1a1a1a', '#e7ff3a'], ['BANK ATM', '#0c2c6a', '#fff'], ['HAIR SALON', '#2c2c34', '#ff9ec4'], ['पुस्तकालय BOOKS', '#7a5a2a', '#fff4d6'], ['IRANI CAFE', '#f3e4c6', '#7b1a1a'], ['FRUIT JUICE', '#39803a', '#fff36b'], ['CYCLE MART', '#dfe6e8', '#0a5a9c'], ['PAAN SHOP पान', '#0e5b2c', '#ffd84a'], ['FOOTWEAR', '#f05a28', '#fff'], ['LAUNDRY लॉन्ड्री', '#e8f4ff', '#1361a8'], ['BAKERY', '#7a3b14', '#ffe6b8'], ['ELECTRICALS', '#ffef5a', '#c11'], ['TRAVELS & TOURS', '#0d6e8c', '#fff'], ['CLINIC', '#fff', '#0a8a5a'], ['UTENSILS भांडी', '#c9ccd0', '#3a3a3a'], ['FLOWERS फुले', '#f5a800', '#7a0030'], ['POST OFFICE', '#b5121b', '#fff'], ['AUTO PARTS', '#23262b', '#ff5a2a']];

/** Facade atlas: 4 x 4 cells per layer. RGB painted colour, A = glass / lit-interior mask. */
export function facadeTex(N: number, aniso: number) {
  const LAY = 15, out = new Uint8Array(N * N * 4 * LAY), S = N / 4, col = mkCanvas(N), msk = mkCanvas(N), c = col.getContext('2d', { willReadFrequently: true })!, m = msk.getContext('2d', { willReadFrequently: true })!;
  const speck = (R: () => number, k: number, a: number) => { for (let i = 0; i < k; i++) { c.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},${a * R()})`; c.fillRect(R() * N, R() * N, 1 + R() * 3, 1 + R() * 3); } };
  const rect = (x: Ctx, f: string, a: number, b: number, w: number, h: number) => { x.fillStyle = f; x.fillRect(a * S, b * S, w * S, h * S); };
  const glass = (x: number, y: number, w: number, h: number, R: () => number, tone = 1, panes = 2, frame = '#3a3532') => {
    const g = c.createLinearGradient(0, y * S, 0, (y + h) * S), t = (30 + R() * 30) * tone; g.addColorStop(0, `rgb(${t * 0.7},${t * 0.85},${t * 0.95})`); g.addColorStop(1, `rgb(${t * 1.5},${t * 1.6},${t * 1.6})`); c.fillStyle = g; c.fillRect(x * S, y * S, w * S, h * S); rect(m, '#fff', x, y, w, h);
    if (R() < 0.55) { const cw = w * (0.2 + R() * 0.35), cc = ['#a84a3a', '#c9b48a', '#5a7a8a', '#d8d2c0', '#7a5a7a'][Math.floor(R() * 5)]; c.globalAlpha = 0.7; rect(c, cc, x, y, cw, h); rect(c, cc, x + w - cw * 0.6, y, cw * 0.6, h); c.globalAlpha = 1; rect(m, '#888', x, y, cw, h); }
    const f = 0.018; rect(c, frame, x - f, y - f, w + 2 * f, f); rect(c, frame, x - f, y + h, w + 2 * f, f); for (let i = 0; i <= panes; i++) { rect(c, frame, x - f / 2 + i * w / panes, y, f, h); rect(m, '#000', x - f / 2 + i * w / panes, y, f, h); }
  };
  const shade = (x: number, y: number, w: number, h: number, a = 0.35) => { const g = c.createLinearGradient(0, y * S, 0, (y + h) * S); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x * S, y * S, w * S, h * S); };
  for (let l = 0; l < LAY; l++) {
    const R = rng(l * 101 + 5); m.fillStyle = '#000'; m.fillRect(0, 0, N, N); c.fillStyle = l === 8 ? '#cfc9be' : '#f0ece4'; c.fillRect(0, 0, N, N);
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(90,80,60,${R() * 0.05})`; const w = R() * N * 0.4; c.fillRect(R() * N - w / 2, R() * N - w / 2, w, w); }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const x = i, y = j;
      if (l === 0) { rect(c, '#d8cfbf', x, y, 1, 1); shade(x, y, 1, 0.3, 0.5); rect(c, '#5b4030', x + 0.36, y + 0.2, 0.3, 0.8); rect(c, '#6e4f3b', x + 0.38, y + 0.23, 0.12, 0.74); rect(c, '#6e4f3b', x + 0.52, y + 0.23, 0.12, 0.74); glass(x + 0.08, y + 0.3, 0.2, 0.42, R, 1, 2, '#5b4030'); glass(x + 0.74, y + 0.3, 0.2, 0.42, R, 1, 2, '#5b4030'); if (R() < 0.6) glass(x + 0.39, y + 0.25, 0.24, 0.5, R); }
      else if (l === 1) { glass(x + 0.24, y + 0.3, 0.52, 0.4, R, 1, 3, '#8d8579'); shade(x + 0.18, y + 0.24, 0.64, 0.12, 0.45); rect(c, '#cfc8ba', x + 0.2, y + 0.71, 0.6, 0.035); c.strokeStyle = 'rgba(60,55,50,.75)'; c.lineWidth = S * 0.008; for (let k = 0; k < 9; k++) { c.beginPath(); c.moveTo((x + 0.25 + k * 0.0625) * S, (y + 0.3) * S); c.lineTo((x + 0.25 + k * 0.0625) * S, (y + 0.7) * S); c.stroke(); } if (R() < 0.6) { c.fillStyle = 'rgba(40,35,28,.18)'; c.fillRect((x + 0.3 + R() * 0.3) * S, (y + 0.745) * S, S * (0.04 + R() * 0.1), S * 0.25); } }
      else if (l === 2) { if ((i + 0) % 2 === 0) { rect(c, '#b9b1a4', x + 0.06, y + 0.06, 0.88, 0.94); shade(x + 0.06, y + 0.06, 0.88, 0.5, 0.6); glass(x + 0.14, y + 0.16, 0.5, 0.84, R, 0.9, 2, '#6b6258'); rect(c, '#8a7f70', x + 0.72, y + 0.2, 0.16, 0.8); } else { glass(x + 0.26, y + 0.3, 0.48, 0.4, R, 1, 2, '#7b7468'); shade(x + 0.2, y + 0.25, 0.6, 0.1, 0.4); rect(c, '#d6cfc1', x + 0.22, y + 0.71, 0.56, 0.03); } }
      else if (l === 3) { rect(c, '#dfd8ca', x, y + 0.94, 1, 0.06); glass(x + 0.12, y + 0.28, 0.76, 0.42, R, 1.1, 4, '#a39a8c'); shade(x + 0.1, y + 0.22, 0.8, 0.12, 0.4); if (R() < 0.35) { rect(c, '#e8e6df', x + 0.3, y + 0.74, 0.26, 0.16); rect(c, '#9a9892', x + 0.33, y + 0.765, 0.13, 0.11); } }
      else if (l === 4) { glass(x + 0.005, y + 0.02, 0.99, 0.72, R, 1.9, 2, '#6f7a80'); rect(c, '#4e5c64', x, y + 0.76, 1, 0.24); rect(m, '#555', x, y + 0.76, 1, 0.24); }
      else if (l === 5) { glass(x + 0.05, y + 0.12, 0.9, 0.7, R, 1.5, 3, '#cfcac0'); rect(c, '#fbf8f2', x, y + 0.88, 1, 0.12); shade(x, y, 1, 0.14, 0.4); c.fillStyle = 'rgba(190,215,220,.55)'; c.fillRect((x + 0.03) * S, (y + 0.56) * S, 0.94 * S, 0.3 * S); }
      else if (l === 6) { for (let k = 0; k < 8; k++) { c.fillStyle = `rgba(70,50,30,${0.08 + R() * 0.12})`; c.fillRect(x * S, (y + k / 8) * S, S, S * 0.008); c.fillRect((x + (k % 2 ? 0.25 : 0.5) + R() * 0.2) * S, (y + k / 8) * S, S * 0.006, S / 8); } c.save(); c.beginPath(); c.arc((x + 0.5) * S, (y + 0.4) * S, 0.21 * S, Math.PI, 0); c.lineTo((x + 0.71) * S, (y + 0.88) * S); c.lineTo((x + 0.29) * S, (y + 0.88) * S); c.closePath(); c.lineWidth = S * 0.07; c.strokeStyle = '#fbf3e2'; c.stroke(); c.clip(); glass(x + 0.28, y + 0.18, 0.44, 0.7, R, 0.9, 2, '#4a3a2c'); c.restore(); m.save(); m.clearRect(x * S, y * S, S, S); m.fillStyle = '#000'; m.fillRect(x * S, y * S, S, S); m.fillStyle = '#fff'; m.beginPath(); m.arc((x + 0.5) * S, (y + 0.4) * S, 0.2 * S, Math.PI, 0); m.lineTo((x + 0.7) * S, (y + 0.88) * S); m.lineTo((x + 0.3) * S, (y + 0.88) * S); m.fill(); m.restore(); rect(c, '#fff6e4', x, y + 0.95, 1, 0.05); }
      else if (l === 7) { rect(c, '#fffdf5', x, y + 0.2, 1, 0.05); rect(c, '#c9bfa8', x, y + 0.25, 1, 0.015); rect(c, '#fffdf5', x, y + 0.74, 1, 0.05); glass(x + 0.08, y + 0.28, 0.84, 0.44, R, 1, 4, '#8a7a66'); shade(x, y, 1, 0.2, 0.3); }
      else if (l === 8) { for (let k = 0; k < 14; k++) for (let q = 0; q < 6; q++) { c.fillStyle = `rgba(${130 + R() * 60},${80 + R() * 50},${60 + R() * 40},.35)`; c.fillRect((x + q / 6 + (k % 2) / 12) * S, (y + k / 14) * S, S / 6.4, S / 15); } if (R() < 0.6) glass(x + 0.3 + R() * 0.2, y + 0.3, 0.26, 0.3, R, 0.8, 1, '#4a5a6a'); if (R() < 0.35) rect(c, ['#2f6fae', '#3f8f7f', '#aa4a3a'][Math.floor(R() * 3)], x + 0.08, y + 0.1, 0.3, 0.9); }
      else if (l === 9) { for (let k = 0; k < 20; k++) { c.fillStyle = `rgba(60,40,25,.13)`; c.fillRect(x * S, (y + k / 20) * S, S, S * 0.006); } glass(x + 0.2, y + 0.25, 0.6, 0.5, R, 0.7, 5, '#3c3a36'); rect(c, '#e9dfd0', x + 0.16, y + 0.19, 0.68, 0.05); }
      else if (l === 10) { c.fillStyle = `rgba(60,55,45,${0.04 + R() * 0.08})`; c.fillRect(x * S, y * S, S, S * 0.012); if (R() < 0.18) glass(x + 0.4, y + 0.35, 0.18, 0.2, R, 0.8, 1); }
      else if (l === 11 || l === 12) {
        const [t, bg, fg] = SHOPS[((l - 11) * 16 + j * 4 + i) % SHOPS.length]; rect(c, '#8d867a', x, y, 1, 1);
        rect(c, bg, x + 0.03, y + 0.03, 0.94, 0.23); rect(m, '#c8c8c8', x + 0.03, y + 0.03, 0.94, 0.23); c.fillStyle = fg; c.font = `800 ${S * 0.13}px Mukta, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, (x + 0.5) * S, (y + 0.155) * S, S * 0.88);
        if (R() < 0.28) { for (let k = 0; k < 22; k++) { rect(c, k % 2 ? '#7f8b92' : '#66727a', x + 0.06, y + 0.3 + k * 0.0305, 0.88, 0.031); } rect(c, '#333', x + 0.47, y + 0.93, 0.06, 0.02); }
        else { const g = c.createLinearGradient(0, (y + 0.3) * S, 0, (y + 1) * S); g.addColorStop(0, '#6a5a44'); g.addColorStop(1, '#2a241e'); c.fillStyle = g; c.fillRect((x + 0.06) * S, (y + 0.3) * S, 0.88 * S, 0.7 * S); rect(m, '#fff', x + 0.06, y + 0.3, 0.88, 0.7); const kind = Math.floor(R() * 4), base = R() * 360; // 0 kirana, 1 cloth, 2 boxes, 3 sparse counter
          for (let s = 0; s < 4; s++) { if (kind !== 1) rect(c, '#7d6a50', x + 0.08, y + 0.42 + s * 0.12, 0.84, 0.01);
            if (kind === 1) { if (s === 0) for (let k = 0; k < 11; k++) { c.fillStyle = `hsl(${base + R() * 90},${25 + R() * 35}%,${28 + R() * 28}%)`; c.fillRect((x + 0.1 + k * 0.073) * S, (y + 0.4) * S, (0.045 + R() * 0.025) * S, (0.2 + R() * 0.2) * S); } continue; }
            for (let k = 0; k < (kind === 2 ? 7 : 18); k++) { if (R() < (kind === 3 ? 0.55 : 0.12)) continue; c.fillStyle = `hsl(${kind === 2 ? 28 + R() * 16 : base + R() * 140},${kind === 2 ? 25 : 18 + R() * 38}%,${24 + R() * 30}%)`; const h = 0.03 + R() * 0.06, w = kind === 2 ? 0.1 : 0.024 + R() * 0.018; c.fillRect((x + 0.09 + k * (kind === 2 ? 0.118 : 0.046)) * S, (y + 0.42 + s * 0.12 - h) * S, w * S, h * S); } }
          rect(c, '#54402c', x + 0.06, y + 0.84, 0.6, 0.16); rect(c, '#e8dfc8', x + 0.08, y + 0.33, 0.84, 0.014); }
        rect(c, '#a49c8e', x, y, 0.03, 1); rect(c, '#a49c8e', x + 0.97, y, 0.03, 1);
      }
      else if (l === 13) { rect(c, `rgba(0,0,0,${R() * 0.1})`, x, y, 1, 1); rect(c, 'rgba(0,0,0,.2)', x, y, 1, 0.01); rect(c, 'rgba(0,0,0,.2)', x, y, 0.01, 1); }
      else if (l === 14) for (let k = 0; k < 16; k++) { rect(c, k % 2 ? '#fff' : '#9a9a98', x + k / 16, y, 1 / 32, 1); }
    }
    speck(R, 5000, 0.12);
    const a = c.getImageData(0, 0, N, N).data, b = m.getImageData(0, 0, N, N).data, o = l * N * N * 4;
    for (let y = 0; y < N; y++) { const src = (N - 1 - y) * N * 4, dst = o + y * N * 4; for (let x = 0; x < N * 4; x += 4) { out[dst + x] = a[src + x]; out[dst + x + 1] = a[src + x + 1]; out[dst + x + 2] = a[src + x + 2]; out[dst + x + 3] = b[src + x]; } }
  }
  return arr(out, N, LAY, aniso);
}

export function leafTex(kind: 0 | 1) {
  const N = 256, cv = mkCanvas(N), c = cv.getContext('2d')!, R = rng(kind + 3);
  if (kind === 0) for (let i = 0; i < 260; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * 108, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, g = 80 + R() * 90; c.fillStyle = `rgb(${g * 0.62 + R() * 20},${g},${g * 0.32})`; c.save(); c.translate(x, y); c.rotate(R() * 6.28); c.beginPath(); c.ellipse(0, 0, 13 + R() * 6, 5 + R() * 3, 0, 0, 7); c.fill(); c.restore(); }
  else { c.strokeStyle = '#7a7a3a'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, 128); c.lineTo(250, 128); c.stroke(); for (let i = 0; i < 46; i++) { const x = 14 + i * 5, l = 105 * Math.sin(Math.min(1, (i + 6) / 24) * 1.57) * (1 - Math.max(0, i - 28) / 24), g = 95 + R() * 60; for (const s of [-1, 1]) { c.strokeStyle = `rgb(${g * 0.66},${g},${g * 0.36})`; c.lineWidth = 4.2; c.beginPath(); c.moveTo(x, 128); c.quadraticCurveTo(x + 18, 128 + s * l * 0.5, x + 26, 128 + s * l); c.stroke(); } } }
  const d = c.getImageData(0, 0, N, N); for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 8) { d.data[i] = 70; d.data[i + 1] = 100; d.data[i + 2] = 40; } // bleed colour into transparent texels
  const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), N, N); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const PALS: [string, string][] = [['#b3121d', '#fff'], ['#f6b800', '#2a1200'], ['#0b3c7d', '#fff'], ['#0f6b3a', '#ffe98a'], ['#f4efe2', '#7a1220'], ['#20242b', '#ffc83d'], ['#e85d1f', '#fff'], ['#5b1a5e', '#ffd9f4'], ['#0d6f80', '#fff'], ['#fdfdf8', '#0b4c9a']];
/** 4 x 16 sheet of shop boards for one tile */
export function signSheet(names: string[]) {
  const W = 1024, H = 1024, cv = mkCanvas(W, H), c = cv.getContext('2d')!; c.textAlign = 'center'; c.textBaseline = 'middle';
  names.forEach((n, i) => { const x = (i % 4) * 256, y = (i >> 2) * 64, h = Math.floor(hash(n.length * 7 + n.charCodeAt(0), n.charCodeAt(1) + i) * PALS.length), [b, f] = PALS[h]; c.fillStyle = b; c.fillRect(x, y, 256, 64); c.strokeStyle = f; c.globalAlpha = 0.45; c.lineWidth = 2; c.strokeRect(x + 4, y + 4, 248, 56); c.globalAlpha = 1; c.fillStyle = f; let s = 40; c.font = `800 ${s}px Mukta, sans-serif`; while (c.measureText(n).width > 234 && s > 19) { s -= 2; c.font = `800 ${s}px Mukta, sans-serif`; } c.fillText(n, x + 128, y + 35, 238); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** 8 fictional hoardings */
export function adSheet() {
  const cv = mkCanvas(2048, 1024), c = cv.getContext('2d')!; const A: [string, string, string, string, string][] = [['कटिंग चाय', 'Half the cup. Full the gossip.', '#f2a900', '#4a1500', '#fff3d0'], ['MONSOON SALE', 'Umbrellas · Floaters · Hope', '#0a4f8a', '#fff', '#7fe0ff'], ['DHINCHAK FM', '94.7 · Peak hour ka saathi', '#d3124a', '#fff', '#ffe04a'], ['VADA PAV LEAGUE', 'Final at Shivaji Park, Sunday', '#1b5e3a', '#ffe66b', '#fff'], ['BHAI KA PLAN', 'In cinemas this Friday', '#17131f', '#ff5a36', '#f2e6d0'], ['LOCAL 9:07', 'The city runs on it.', '#efe6d2', '#a3131f', '#222'], ['DABBA EXPRESS', 'Ghar ka khana, on time.', '#e4572e', '#fff', '#ffe9c2'], ['SEA FACE HOMES', '1 BHK from only your kidney*', '#dfe9ec', '#0f3d4c', '#c4552d']];
  A.forEach(([t, s, b, f, a], i) => { const x = (i % 4) * 512, y = (i >> 2) * 512, R = rng(i + 40); c.save(); c.beginPath(); c.rect(x, y, 512, 512); c.clip(); c.fillStyle = b; c.fillRect(x, y, 512, 512); c.fillStyle = a; for (let k = 0; k < 7; k++) { c.globalAlpha = 0.1 + R() * 0.16; c.beginPath(); c.arc(x + R() * 512, y + 120 + R() * 392, 60 + R() * 150, 0, 7); c.fill(); } c.globalAlpha = 1; c.fillStyle = f; c.textAlign = 'center'; c.font = '800 92px Mukta, sans-serif'; c.save(); c.translate(x + 256, y + 250); c.scale(1, 1.6); c.fillText(t, 0, 0, 470); c.restore(); c.fillStyle = a; c.font = '600 40px Mukta, sans-serif'; c.fillText(s, x + 256, y + 380, 470); c.restore(); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function glowTex() { const cv = mkCanvas(64), c = cv.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); }
