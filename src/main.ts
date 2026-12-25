import * as THREE from 'three';
import { City, hash } from './city';
import { World, type WorldQ } from './world';
import { G, propMat } from './materials';
import { noiseTex } from './textures';
import { PRESETS, Rain, Sky, type Mood } from './sky';
import { Post, type Quality } from './post';
import { heroBike } from './models';
import { Cam, Player, setWet, type CamMode, type Input } from './player';
import { Traffic } from './traffic';
import { Sound } from './audio';
import { Cockpit } from './mirror';
import { landmarks, places, type Place } from './places';
import { $, BigMap, Hud, toast } from './ui';

type QN = 'Low' | 'Medium' | 'High' | 'Ultra';
const QS: Record<QN, { w: WorldQ; p: Quality; dpr: number; shadow: number; sf: number; dens: number; rain: number }> = {
  Low: { w: { radius: 2, near: 90, props: 0.45, tex: 512, aniso: 2 }, p: { scale: 1, ao: false, ssr: false, bloom: true, mb: false, msaa: 0 }, dpr: 1, shadow: 1024, sf: 90, dens: 0.5, rain: 1500 },
  Medium: { w: { radius: 3, near: 160, props: 0.7, tex: 512, aniso: 4 }, p: { scale: 1, ao: false, ssr: true, bloom: true, mb: true, msaa: 2 }, dpr: 1.25, shadow: 1536, sf: 140, dens: 0.75, rain: 3000 },
  High: { w: { radius: 4, near: 260, props: 1, tex: 1024, aniso: 8 }, p: { scale: 1, ao: true, ssr: true, bloom: true, mb: true, msaa: 4 }, dpr: 1.5, shadow: 2048, sf: 210, dens: 1, rain: 5000 },
  Ultra: { w: { radius: 5, near: 420, props: 1.25, tex: 1024, aniso: 16 }, p: { scale: 1, ao: true, ssr: true, bloom: true, mb: true, msaa: 4 }, dpr: 2, shadow: 4096, sf: 280, dens: 1, rain: 8000 },
};
const store = { get<T>(k: string, d: T): T { try { const v = localStorage.getItem('mumbai-ride:' + k); return v === null ? d : JSON.parse(v) as T; } catch { return d; } }, set(k: string, v: unknown) { try { localStorage.setItem('mumbai-ride:' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } } };
const touch = matchMedia('(pointer:coarse)').matches; if (touch) document.body.classList.add('touch');
const qn = ((): QN => { const s = store.get<string>('quality', ''); return s in QS ? s as QN : touch ? 'Low' : (navigator.hardwareConcurrency || 4) >= 8 ? 'High' : 'Medium'; })(), Q = QS[qn];
const bar = (f: number, t: string) => { ($('load').firstElementChild as HTMLElement).style.transform = `scaleX(${f})`; $('load').lastElementChild!.textContent = t; };

const MAP_GZ = 12_698_040;
async function download(url: string, total: number): Promise<Blob | null> {
  try {
    const r = await fetch(url); if (!r.ok || !r.body) return null; const rd = r.body.getReader(), parts: Uint8Array[] = []; let n = 0;
    for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; bar(Math.min(0.6, n / total * 0.6), `Getting the map, ${(n / 1e6).toFixed(1)} MB`); }
    return n > 5e6 ? new Blob(parts as BlobPart[]) : null; // anything small is an error page, not the map
  } catch { return null; }
}
/** The map ships gzipped. Some hosts unpack it for us, and some refuse to serve .gz, so a base64 copy (npm run pack) is the fallback. */
async function fetchCity(): Promise<ArrayBuffer> {
  let blob = await download('./city.bin.gz', MAP_GZ);
  if (!blob) { const j = await download('./city.json', MAP_GZ * 4 / 3); if (!j) throw new Error('map unavailable'); const s = atob(JSON.parse(await j.text()) as string), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i); blob = new Blob([u]); }
  const h = new Uint8Array(await blob.slice(0, 2).arrayBuffer()); if (h[0] !== 0x1f || h[1] !== 0x8b) return blob.arrayBuffer();
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
const frame = () => new Promise<void>(r => setTimeout(r, 0));

async function boot() {
  const canvas = $<HTMLCanvasElement>('c'); let r: THREE.WebGLRenderer; try { r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); } catch { bar(1, 'This browser has WebGL turned off, so the game cannot start.'); return; }
  r.shadowMap.enabled = Q.shadow > 0; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false;
  const fonts = Promise.race([Promise.all([document.fonts.load('800 40px Mukta', 'वडा Vada'), document.fonts.load('700 40px Rajdhani')]), new Promise(f => setTimeout(f, 5000))]).catch(() => { });
  const raw = await fetchCity(); bar(0.65, 'Reading 39,000 streets'); await frame(); const city = new City(raw); await fonts; { const im = await createImageBitmap(new Blob([city.sat as Uint8Array<ArrayBuffer>], { type: 'image/webp' }), { colorSpaceConversion: 'none' }), t = new THREE.Texture(im); t.flipY = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; G.uSat.value = t; } bar(0.72, 'Painting shop signs'); await frame();
  G.uNoise.value = noiseTex(); const scene = new THREE.Scene(), sky = new Sky(scene, r, Q.shadow, Q.sf), world = new World(scene, city, raw, Q.w), rain = new Rain(Q.rain); scene.add(rain.mesh);
  const pm = propMat({ key: 'hero' }), hero = heroBike(pm); scene.add(hero.root); const { list, areas } = places(city); landmarks(city, scene, pm);
  const head = new THREE.SpotLight(0xffe2b0, 0, 60, 0.5, 0.65, 1.6); scene.add(head, head.target);
  bar(0.8, 'Starting traffic'); await frame();
  const pl = new Player(city, hero), cam = new Cam(city), pit = new Cockpit(hero, qn === 'High' || qn === 'Ultra'), tr = new Traffic(city, scene, Q.dens), snd = new Sound(), post = new Post(r, Q.p), hud = new Hud(city), seen = new Set<string>(store.get<string[]>('seen', [])), map = new BigMap(city, list, seen);
  let cash = store.get('cash', 0), mode: 'title' | 'ride' | 'map' = 'title', kind: 'free' | 'dabba' | 'tour' = 'free', time = 0, last = 0, mood: Mood = store.get<Mood>('mood', 'golden'); if (!(mood in PRESETS)) mood = 'golden';
  const setMood = (m: Mood) => { mood = m; sky.set(m); setWet(PRESETS[m].wet); rain.mesh.visible = m === 'monsoon'; store.set('mood', m); document.querySelectorAll('#moods button').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === m))); };

  // Start: northbound on Ambedkar Road just south of the circle, beside the flyover
  const home = () => { pl.yaw = Math.PI - 0.5; pl.respawn(74, -122); cam.snap(pl); tr.reset(); };
  // ---- navigation
  let route: Float32Array | null = null, tgt: { x: number; z: number; name: string } | null = null, rt = 0, ri = 0; const rGeo = new THREE.BufferGeometry(); rGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(260 * 6), 3)); { const I: number[] = []; for (let i = 0; i < 259; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); rGeo.setIndex(I); }
  const rMesh = new THREE.Mesh(rGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.75, 1.6), transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -10 })); rMesh.frustumCulled = false; rMesh.renderOrder = 30; scene.add(rMesh);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 60, 28, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;void main(){gl_FragColor=vec4(vec3(2.2,1.3,.2)*pow(1.-v.y,3.)*.7,1.);}' })); beam.visible = false; beam.renderOrder = 58; scene.add(beam);
  const go = (t: typeof tgt) => { tgt = t; rt = 0; route = null; ri = 0; beam.visible = !!t; if (t) { const n = city.nearestNode(t.x, t.z), nx = city.np[n * 2], nz = city.np[n * 2 + 1]; if (Math.hypot(nx - t.x, nz - t.z) > 9) { t.x = nx; t.z = nz; } beam.position.set(t.x, 30, t.z); } $('turn').hidden = !t; };
  const path = (t: { x: number; z: number }) => city.route(pl.pos.x, pl.pos.z, t.x, t.z, pl.surf.edge, pl.yaw) ?? city.route(pl.pos.x, pl.pos.z, t.x, t.z);
  let left = 0; const nav = (dt: number) => {
    if (!tgt) { rMesh.visible = false; return; } rt -= dt; const p = pl.pos; let off = 1e9; if (route) { let b = 1e9; for (let i = Math.max(0, ri - 12); i < Math.min(route.length - 3, ri + 180); i += 3) { const d = Math.hypot(route[i] - p.x, route[i + 2] - p.z) + (Math.abs(route[i + 1] - p.y) > 2.2 ? 60 : 0); if (d < b) { b = d; ri = i; } } off = b; }
    if (!route || (off > 32 && rt <= 0)) { route = path(tgt); rt = 3; ri = 0; } if (!route) { rMesh.visible = false; return; }
    left = Math.hypot(route[ri] - p.x, route[ri + 2] - p.z); for (let i = ri; i < route.length - 3; i += 3) left += Math.hypot(route[i + 3] - route[i], route[i + 5] - route[i + 2]);
    const P = rGeo.attributes.position as THREE.BufferAttribute; let k = 0, skip = 5 + Math.hypot(route[ri] - p.x, route[ri + 2] - p.z); for (let i = ri; i < route.length - 3 && k < 258; i += 3) { const ax = route[i], az = route[i + 2], bx = route[i + 3], bz = route[i + 5], l = Math.hypot(bx - ax, bz - az); if (l < 0.3) continue; skip -= l; if (skip > 0 && i < route.length - 6) continue; const nx = -(bz - az) / l * 0.55, nz = (bx - ax) / l * 0.55; for (let s = k ? 0 : Math.max(0, l + skip); s < l && k < 258; s += 24) { const f = s / l; P.setXYZ(k * 2, ax + (bx - ax) * f + nx, route[i + 1] + (route[i + 4] - route[i + 1]) * f + 0.08, az + (bz - az) * f + nz); P.setXYZ(k * 2 + 1, ax + (bx - ax) * f - nx, route[i + 1] + (route[i + 4] - route[i + 1]) * f + 0.08, az + (bz - az) * f - nz); k++; } if (Math.hypot(ax - p.x, az - p.z) > 420) break; } P.needsUpdate = true; rGeo.setDrawRange(0, Math.max(0, k - 1) * 6); rMesh.visible = k > 1;
    let acc = 0, ax = route[ri], az = route[ri + 2], bi = ri; for (let i = ri; i < route.length - 3 && acc < 38; i += 3) { acc += Math.hypot(route[i + 3] - route[i], route[i + 5] - route[i + 2]); bi = i + 3; } ax = route[bi]; az = route[bi + 2]; let a = Math.atan2(ax - p.x, az - p.z) - pl.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); $('arrow').setAttribute('transform', `rotate(${Math.round(-a * 57.3)} 20 20)`); hud.text('dist', left > 950 ? (left / 1000).toFixed(1) + ' km' : Math.round(left / 10) * 10 + ' m');
  };
  // ---- jobs
  let job: { stage: 0 | 1; clock: number; pay: number; from: string; n: number; tour?: Place } | null = null, streak = 0, best = store.get('best', 0);
  const reachable = (x: number, z: number) => { const q = city.nearestNode(x, z); return Math.hypot(city.np[q * 2] - x, city.np[q * 2 + 1] - z) < 60; };
  const shopNear = (r0: number, r1: number) => { for (let i = 0; i < 400; i++) { const k = Math.floor(Math.random() * city.shop.length / 3) * 3, x = city.shop[k], z = city.shop[k + 1], d = Math.hypot(x - pl.pos.x, z - pl.pos.z); if (d > r0 && d < r1 && reachable(x, z)) return { x, z, name: city.strings[city.shop[k + 2]] }; } return { x: list[3].x, z: list[3].z, name: list[3].n }; };
  const panel = () => { $('job').hidden = !job; if (job) { hud.text('jobT', job.tour ? job.tour.n : job.stage ? 'Deliver the dabba' : 'Pick up a dabba'); hud.text('jobS', tgt?.name && !job.tour ? tgt.name : job.tour?.mr ?? ''); $('jobClock').hidden = !job.stage; } };
  const nextJob = () => { const s = shopNear(180, 520); go(s); job = { stage: 0, clock: 0, pay: 0, from: s.name, n: streak }; panel(); };
  const nextTour = () => { const l = list.filter(p => !seen.has(p.id)).sort((a, b) => Math.hypot(a.x - pl.pos.x, a.z - pl.pos.z) - Math.hypot(b.x - pl.pos.x, b.z - pl.pos.z)); if (!l.length) { job = null; go(null); panel(); toast('Poora Mumbai dekh liya!', 'Every landmark found', true); return; } go({ x: l[0].x, z: l[0].z, name: l[0].n }); job = { stage: 0, clock: 0, pay: 0, from: '', n: 0, tour: l[0] }; panel(); };
  const earn = (n: number) => { cash += n; store.set('cash', cash); hud.text('cash', '₹' + cash.toLocaleString('en-IN')); };
  const jobs = (dt: number) => {
    for (const p of list) if (!seen.has(p.id) && Math.hypot(p.x - pl.pos.x, p.z - pl.pos.z) < 70) { seen.add(p.id); store.set('seen', [...seen]); earn(150); toast(p.mr, `${p.n}. ${p.note}`, true); snd.chime(true); $('seen').textContent = String(seen.size); if (kind === 'tour') nextTour(); }
    const at = tgt && Math.hypot(tgt.x - pl.pos.x, tgt.z - pl.pos.z) < 11 && Math.abs(pl.pos.y) < 9; if (!job) { if (at) { toast('You have arrived', tgt!.name); go(null); } return; } if (job.tour) return;
    if (job.stage) { job.clock -= dt; hud.text('jobClock', Math.max(0, Math.ceil(job.clock)) + 's'); $('jobClock').className = job.clock < 12 ? 'low' : ''; if (job.clock <= 0) { toast('Lunch went cold', 'No pay this time. Next order coming.', true); snd.chime(false); streak = 0; nextJob(); return; } }
    if (at && Math.abs(pl.v) < 9) { if (!job.stage) { const d = shopNear(600 + streak * 120, 1500 + streak * 260); go(d); route = path(d); ri = 0; let L = 0; if (route) for (let i = 0; i < route.length - 3; i += 3) L += Math.hypot(route[i + 3] - route[i], route[i + 5] - route[i + 2]); else L = 1500; job.stage = 1; job.clock = Math.round(L / Math.min(13, 8.5 + streak * 0.4) + 16); job.pay = Math.round(40 + L * 0.05); panel(); toast('Dabba on board', `${(L / 1000).toFixed(1)} km to ${d.name}`); snd.chime(true); } else { const tip = Math.round(job.clock * 1.5); streak++; if (streak > best) { best = streak; store.set('best', best); } earn(job.pay + tip); toast(`Delivered! ₹${job.pay + tip}`, `₹${tip} tip for speed. Streak ${streak}`, true); snd.chime(true); nextJob(); } }
  };
  // ---- input
  const keys = new Set<string>(); let pad = { thr: 0, brk: 0, steer: 0 }; const inp: Input = { thr: 0, brk: 0, steer: 0, hand: false };
  const CM: CamMode[] = ['chase', 'far', 'pov']; const setCam = (m: CamMode, say = true) => { cam.mode = m; cam.ox = cam.oy = 0; cam.cut = true; store.set('view', m); document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === m))); if (say) toast({ chase: 'Chase camera', far: 'Wide camera', pov: 'First person' }[m]); }; const nextCam = () => setCam(CM[(CM.indexOf(cam.mode) + 1) % 3]); const ML = Object.keys(PRESETS) as Mood[]; const nextMood = () => { setMood(ML[(ML.indexOf(mood) + 1) % ML.length]); toast(PRESETS[mood].label); };
  let hornT = 0; const horn = () => { if (time < hornT) return; hornT = time + 0.22; snd.horn(0, 0.13, 0, 0.2); for (const c of tr.cars) if (c.on && c.stuck > 0.5 && Math.hypot(c.x - pl.pos.x, c.z - pl.pos.z) < 14) c.jit = -c.jit; };
  const resetBike = () => { pl.respawn(); cam.snap(pl); };
  addEventListener('keydown', e => { if (e.repeat || e.ctrlKey || e.metaKey) return; const k = e.code; if (mode === 'title') return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault(); if (k === 'Escape') { mode === 'map' ? closeMap() : title(); return; } if (k === 'KeyM') { mode === 'map' ? closeMap() : openMap(); return; } if (mode !== 'ride') return; keys.add(k); if (k === 'KeyC') nextCam(); if (k === 'KeyV') setCam(cam.mode === 'pov' ? 'chase' : 'pov'); if (k === 'KeyT') nextMood(); if (k === 'KeyR') resetBike(); if (k === 'KeyH') horn(); if (k === 'KeyN') toast(snd.mute() ? 'Sound off' : 'Sound on'); });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  let drag: [number, number, number] | null = null; canvas.addEventListener('pointerdown', e => { drag = [e.pointerId, e.clientX, e.clientY]; canvas.focus(); }); addEventListener('pointermove', e => { if (drag && drag[0] === e.pointerId) { cam.ox -= (e.clientX - drag[1]) * 0.006; cam.oy = Math.max(-0.5, Math.min(1.6, cam.oy + (e.clientY - drag[2]) * 0.006)); cam.idle = 1.6; drag = [e.pointerId, e.clientX, e.clientY]; } }); addEventListener('pointerup', e => { if (drag?.[0] === e.pointerId) drag = null; });
  { const st = $('stick'), kn = st.firstElementChild as HTMLElement; let id = -1; const mv = (e: PointerEvent) => { const b = st.getBoundingClientRect(), x = Math.max(-1, Math.min(1, (e.clientX - b.left - b.width / 2) / (b.width / 2 - 24))); pad.steer = Math.sign(x) * Math.abs(x) ** 1.4; kn.style.transform = `translateX(${x * 50}px)`; }; st.onpointerdown = e => { id = e.pointerId; st.setPointerCapture(id); mv(e); }; st.onpointermove = e => { if (e.pointerId === id) mv(e); }; st.onpointerup = st.onpointercancel = () => { id = -1; pad.steer = 0; kn.style.transform = ''; }; const hold = (i: string, f: (b: boolean) => void) => { const b = $(i); b.onpointerdown = e => { b.setPointerCapture(e.pointerId); b.classList.add('on'); f(true); }; b.onpointerup = b.onpointercancel = () => { b.classList.remove('on'); f(false); }; }; hold('tGas', b => pad.thr = +b); hold('tBrake', b => pad.brk = +b); hold('tHorn', b => b && horn()); }
  document.addEventListener('contextmenu', e => e.preventDefault());
  let padB = 0; const read = () => { const K = (...a: string[]) => a.some(k => keys.has(k)) ? 1 : 0; inp.thr = Math.max(K('KeyW', 'ArrowUp'), pad.thr); inp.brk = Math.max(K('KeyS', 'ArrowDown'), pad.brk); inp.steer = K('KeyD', 'ArrowRight') - K('KeyA', 'ArrowLeft') + pad.steer; inp.hand = !!K('Space'); const g = navigator.getGamepads?.().find(x => x?.connected); if (g) { const x = Math.abs(g.axes[0]) > 0.1 ? g.axes[0] : 0; inp.steer += x * Math.abs(x) ** 0.4; inp.thr = Math.max(inp.thr, g.buttons[7]?.value ?? 0); inp.brk = Math.max(inp.brk, g.buttons[6]?.value ?? 0); inp.hand ||= !!g.buttons[0]?.pressed; let b = 0; g.buttons.forEach((q, i) => { if (q.pressed) b |= 1 << i; }); const n = b & ~padB; padB = b; if (n & 8) nextCam(); if (n & 4) horn(); if (n & 2) resetBike(); if (Math.abs(g.axes[2] ?? 0) > 0.15) { cam.ox -= g.axes[2] * 0.04; cam.idle = 0.8; } } inp.steer = Math.max(-1, Math.min(1, inp.steer)); };
  // ---- events
  pl.onCrash = s => { snd.hit(s * 1.2); cam.shake = 0.5; hurt = 1; toast(['Arre bhai!', 'Dekh ke chala!', 'Helmet saved you', 'Oof. Mumbai roads.'][Math.floor(Math.random() * 4)]); if (job?.stage) job.clock -= 3; }; let bt = 0; pl.onBump = (s, c) => { if (time < bt) return; bt = time + 0.25; snd.hit(s * 0.6); cam.shake = Math.max(cam.shake, s * 0.025); if (c) { c.honk = 0; } }; let hurt = 0;
  tr.onHonk = c => { const dx = c.x - pl.pos.x, dz = c.z - pl.pos.z, d = Math.hypot(dx, dz), k = tr.kind(c).id; snd.horn(k.includes('bus') ? 1 : k === 'scoot' || k === 'moto' || k === 'rick' ? 2 : 0, 0.1 / (1 + d * 0.13), -(dx * Math.cos(pl.yaw) - dz * Math.sin(pl.yaw)) / (d + 3), 0.12 + Math.random() * 0.4); };
  let nmT = 0, nmC = 0; const near = (dt: number) => { nmT -= dt; if (pl.crashT > 0 || pl.v < 12 || nmT > 0) return; const g = tr.gap(pl.pos, pl.pos.y); if (g.d < 1.05 && g.d > 0.42 && g.car) { nmC++; nmT = 1.1; earn(5); toast('Cutting maari! +₹5'); } };
  // ---- screens
  const openMap = () => { mode = 'map'; keys.clear(); $('map').hidden = false; map.open(pl.pos.x, pl.pos.z, pl.yaw); }, closeMap = () => { $('map').hidden = true; mode = 'ride'; };
  map.onPick = () => { ($('mapGo') as HTMLButtonElement).disabled = ($('mapJump') as HTMLButtonElement).disabled = !map.pick; }; $('mapBtn').onclick = openMap; $('mapX').onclick = closeMap; $('mapGo').onclick = () => { const p = map.pick!; job = null; kind = 'free'; panel(); go({ x: p.x, z: p.z, name: p.name ?? 'Pinned spot' }); closeMap(); }; $('mapJump').onclick = () => { const p = map.pick!; closeMap(); jump(p.x, p.z); };
  const jump = (x: number, z: number) => { pl.respawn(x, z, true); cam.snap(pl); tr.reset(); route = null; fadeT = 1.2; }; let fadeT = 0;
  const title = () => { mode = 'title'; keys.clear(); $('title').hidden = false; $('hud').hidden = $('touch').hidden = true; ($('menu').firstElementChild as HTMLElement).focus({ preventScroll: true }); };
  const play = (k: typeof kind) => { snd.start(); const same = k === kind && dirty; kind = k; dirty = true; mode = 'ride'; $('title').hidden = true; $('hud').hidden = false; $('touch').hidden = !touch; cam.cam.clearViewOffset(); cam.snap(pl); if (!same) { job = null; go(null); if (k === 'dabba') { streak = 0; nextJob(); toast('Dabba run', 'Follow the blue line to the pick-up', true); } else if (k === 'tour') { nextTour(); toast('Mumbai darshan', 'Follow the blue line to each landmark', true); } else toast('दादर टी.टी.', touch ? 'The city is yours. Tap the map to pick a destination.' : 'The city is yours. Press M to pick a destination.', true); } panel(); setTimeout(() => { $('keys').style.opacity = '0'; }, 14000); canvas.focus(); }; let dirty = false;
  document.querySelectorAll<HTMLElement>('#menu button').forEach(b => b.onclick = () => play(b.dataset.m as typeof kind)); $('camB').onclick = nextCam; $('moodB').onclick = nextMood; $('pauseB').onclick = title;
  const pills = (id: string, a: [string, string][], cur: string, f: (v: string) => void) => { for (const [v, t] of a) { const b = document.createElement('button'); b.textContent = t; b.dataset.v = v; b.setAttribute('aria-pressed', String(v === cur)); b.onclick = () => f(v); $(id).append(b); } };
  { const v = store.get<string>('view', 'chase'); pills('views', [['chase', 'Behind the bike'], ['far', 'Wide'], ['pov', 'First person']], v, m => setCam(m as CamMode, false)); setCam(CM.includes(v as CamMode) ? v as CamMode : 'chase', false); }
  pills('moods', ML.map(m => [m, PRESETS[m].label]), mood, v => setMood(v as Mood)); pills('quals', Object.keys(QS).map(k => [k, k]), qn, v => { if (v !== qn) { store.set('quality', v); location.reload(); } });
  $('help').textContent = touch ? 'Left pad steers. Gas and Brake on the right. Drag the road to look around.' : 'W A S D or arrows to ride. Space rear brake, H horn, V first person, C camera,\nM map, T weather, R get back on the road, N sound.'; $('keys').textContent = 'W A S D ride   Space rear brake   H horn   V first person   M map'; $('seen').textContent = String(seen.size); $('total').textContent = String(list.length); earn(0);
  // ---- sizing
  let W = 0, H = 0, sc = 1, side = 0.36; const size = () => { W = innerWidth; H = innerHeight; side = Math.min(0.75, (document.querySelector('#title .card') as HTMLElement).offsetWidth / W || side); const d = Math.min(devicePixelRatio, Q.dpr); r.setPixelRatio(d); r.setSize(W, H, false); cam.cam.aspect = W / H; cam.cam.updateProjectionMatrix(); post.scale = sc; post.resize(W * d, H * d); if (mode === 'map') map.draw(); }; addEventListener('resize', size);
  // ---- loop
  let area = '', at = 0, ft = 16, slow = 0; const f = new THREE.Vector3(), foc = new THREE.Vector3(); let manual = false;
  const step = (dt: number) => {
    time += dt; G.uTime.value = time; if (mode === 'ride') { read(); const n = Math.max(1, Math.ceil(dt / 0.0125)), h = dt / n; for (let i = 0; i < n; i++) { const c = pl.crashT > 0; pl.update(h, inp, world, tr); if (c && pl.crashT <= 0) { pl.respawn(); cam.snap(pl); fadeT = 0.5; break; } } near(dt); jobs(dt); nav(dt); }
    if (mode !== 'map') { tr.update(dt, time, pl.pos, pl.v, pl.yaw); world.signals(time); } if (mode === 'ride') cam.update(dt, pl, time); else if (mode === 'title') cam.orbit(pl.pos, time, side);
    cam.cam.getWorldDirection(f); world.update(foc.copy(pl.pos), f, fadeT > 0.6);
    const ni = PRESETS[mood].night, y = pl.yaw - pl.steer * 0.15; head.intensity = ni > 0.1 ? 260 : 0; head.position.set(pl.pos.x + Math.sin(y) * 0.72, pl.pos.y + 0.94, pl.pos.z + Math.cos(y) * 0.72); head.target.position.set(pl.pos.x + Math.sin(y) * 14, pl.pos.y - 0.1, pl.pos.z + Math.cos(y) * 14); rain.vel(Math.sin(pl.yaw) * pl.v, 0, Math.cos(pl.yaw) * pl.v);
    snd.update(pl.rpm, pl.thr, pl.v, PRESETS[mood].wet, ni, pl.slip, mode === 'ride' && pl.crashT <= 0); hurt *= Math.exp(-2.4 * dt); post.hurt = hurt; fadeT = Math.max(0, fadeT - dt); post.fade = 1 - Math.min(1, fadeT * 2.4) * 0.92;
    if (mode === 'ride') { hud.text('kmh', String(Math.round(Math.abs(pl.v) * 3.6))); hud.text('gear', pl.v < -0.1 ? 'R' : Math.abs(pl.v) < 0.3 ? 'N' : String(pl.gear)); hud.dial(pl.v, pl.rpm); hud.mini(pl.pos.x, pl.pos.z, pl.yaw, route, tgt, tr.cars); if ((at -= dt) < 0) { at = 0.4; let b = 1e9, n = ''; for (const a of areas) { const d = Math.hypot(a.x - pl.pos.x, a.z - pl.pos.z); if (d < b) { b = d; n = a.n; } } if (n !== area) { area = n; hud.text('area', n); } const e = pl.surf.edge; hud.text('street', e >= 0 && city.name(e) ? city.name(e) : ''); } }
  };
  const draw = (dt: number) => { r.info.reset(); pit.set(mode === 'ride' && cam.mode === 'pov', pl.crashT > 0); pit.render(r, scene, pl.pos.x, pl.pos.y, pl.pos.z, pl.yaw); post.render(scene, cam.cam, sky.exposure, PRESETS[mood].wet, PRESETS[mood].night, time, dt, cam.cut); cam.cut = false; };
  const loop = (now: number) => { requestAnimationFrame(loop); if (manual) return; const raw = now - last; last = now; if (document.hidden) return; const dt = Math.min(0.05, Math.max(0.001, raw / 1000)); step(dt); if (mode !== 'map') draw(dt);
    if (mode === 'ride' && raw < 250) { ft += (raw - ft) * 0.05; slow += raw / 1000; if (slow > 1.5) { slow = 0; const o = sc; if (ft > 20.5 && sc > 0.55) sc = Math.max(0.55, sc - 0.09); else if (ft > 24 && post.ql.ao) post.ql.ao = false; else if (ft > 26 && post.ql.ssr) post.ql.ssr = false; else if (ft < 14.5 && sc < 1) sc = Math.min(1, sc + 0.045); if (o !== sc) size(); } } };
  home(); setMood(mood); size(); await world.ready; bar(0.86, 'Building Dadar'); f.set(Math.sin(pl.yaw), 0, Math.cos(pl.yaw)); const t0 = performance.now(); while (world.missing(pl.pos.x, pl.pos.z, 1) && performance.now() - t0 < 30000) { world.update(pl.pos, f, true); bar(0.86 + 0.12 * (1 - world.missing(pl.pos.x, pl.pos.z, 1) / 9), 'Building Dadar'); await new Promise(q => setTimeout(q, 15)); }
  world.loadFar(); bar(1, 'Ready'); if (location.hash === '#dev') Object.assign(window, { __g: { pl, cam, tr, world, city, sky, post, r, scene, list, keys, step, draw, jump, setMood, play, go, G, get job() { return job; }, get tgt() { return tgt; }, get route() { return route; }, get ri() { return ri; }, set manual(x: boolean) { manual = x; }, hash } });
  last = performance.now(); requestAnimationFrame(loop); $('load').hidden = true; $('menu').hidden = $('opts').hidden = false; ($('menu').firstElementChild as HTMLElement).focus({ preventScroll: true });
  void nmC;
}
boot().catch(e => { console.error(e); bar(1, 'Could not load the map. Check your connection and reload.'); });
