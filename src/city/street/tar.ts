import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { bakeTexture, hash1, pcells, pfbm, pnoise, type N } from '../../core/bake';
import { rng } from '../../core/math';
import { BOUNDS } from '../plan';
import { CELL, MARKS, TILE, cellsOf } from './layout';
const { float, max, min, mix, round, smoothstep, texture, uv, vec2, vec3, vec4 } = TSL as any;

/** Textures of the ground, made while loading. Normals are stored as x and y only, z follows from them. */
export interface GroundMaps {
  /** Tarmac, 1.9 m: normal, height, how light each stone is. */ tar: THREE.Texture;
  /** Wear, 9 m: soft clouds, chips, sealed cracks, fine dirt. */ wear: THREE.Texture;
  /** The whole city: how low the ground lies, how light, how dry, long seams. */ lie: THREE.Texture;
  /** Concrete, 2.4 m: normal, stains, chewing gum. */ slab: THREE.Texture;
  /** Sheet of 16 marks: normal, how much of it covers, height. */ marksN: THREE.Texture;
  /** The same sheet: lightness, roughness, metal. */ marksM: THREE.Texture;
  /** Which mark is in which square of the road, and what each one is. */ ids: THREE.DataTexture; list: THREE.DataTexture; idFrom: [number, number]; idSize: [number, number];
}

/** What part of the world the `lie` map covers. */
export const LIE = { x: -216, z: -288, w: 432, d: 576 };

const normalFrom = (h: (at: N) => N, e: number, depth: number) => { const at = uv(), dx = h(at.add(vec2(e, 0))).sub(h(at.sub(vec2(e, 0)))), dy = h(at.add(vec2(0, e))).sub(h(at.sub(vec2(0, e)))); return vec3(dx.mul(-depth / (2 * e)), dy.mul(-depth / (2 * e)), 1).normalize().xy.mul(0.5).add(0.5); };

function tar(r: THREE.WebGPURenderer) {
  // Stones of two sizes pressed into bitumen: flat worn tops, dark gaps between.
  const stones = (at: N) => { const a = pcells(at, float(118)), b = pcells(at.add(0.37), float(205)); return max(smoothstep(0.62, 0.2, a.x), smoothstep(0.6, 0.2, b.x).mul(0.72)).mul(0.8).add(pfbm(at, 24, 3).mul(0.35)).add(0.12); };
  return bakeTexture(r, 1024, vec4(normalFrom(stones, 1 / 1024, 0.0042), stones(uv()).clamp(0, 1), pnoise(uv().mul(150), float(150)).mul(0.8).add(pfbm(uv(), 9, 3).mul(0.7)).add(0.5).clamp(0, 1)), { aniso: 16 });
}
function wear(r: THREE.WebGPURenderer) {
  const at = uv(), bend = vec2(pfbm(at, 7, 4), pfbm(at.add(0.4), 7, 4)), c = pcells(at.add(bend.mul(0.09)), float(4));
  // Only some of the borders have cracked, and the crew has poured tar over them with an unsteady hand.
  const line = c.y.sub(c.x), sealed = smoothstep(0.042, 0.02, line.add(pfbm(at, 60, 2).mul(0.02))).mul(smoothstep(0.02, 0.16, pfbm(at.add(0.21), 3, 3)));
  const chips = pfbm(at, 90, 4, 0.72).mul(0.8).add(0.5), soft = pfbm(at, 4, 5).mul(0.9).add(0.5), dirt = pfbm(at.add(0.63), 38, 4, 0.65).mul(0.9).add(0.5);
  return bakeTexture(r, 1024, vec4(soft, chips, sealed, dirt).clamp(0, 1), { aniso: 16 });
}
/** Big and slow: where water collects, where the road was laid anew, what has dried first. */
function lie(r: THREE.WebGPURenderer) {
  const p = uv().mul(vec2(LIE.w, LIE.d)).add(vec2(LIE.x, LIE.z)), far = float(4096), n = (q: N) => pnoise(q.add(1000), far), f = (q: N) => n(q).add(n(q.mul(2.1).add(31)).mul(0.5)).add(n(q.mul(4.3).add(77)).mul(0.25)).div(1.35);
  const X = p.x.add(180).sub(round(p.x.add(180).div(120)).mul(120)).abs(), Z = p.y.add(240).sub(round(p.y.add(240).div(120)).mul(120)).abs();
  // Dips stretch along the road, because wheels made them.
  const av = f(vec2(p.x.div(1.5), p.y.div(8.5))), st = f(vec2(p.x.div(8.5), p.y.div(1.5))), any = f(p.div(4.6)), inAv = smoothstep(11, 9, X), inSt = smoothstep(7.5, 5.5, Z), both = inAv.mul(inSt);
  const low = mix(mix(any, st, inSt), av, inAv.mul(both.oneMinus())).mul(0.62).add(any.mul(0.5)).add(0.42), dry = f(p.div(17).add(5)).mul(0.75).add(f(p.div(5).add(90)).mul(0.3)).add(0.5);
  // Stretches laid in different years differ a little.
  const laid = hash1(vec2(p.x.div(120).add(200).floor(), p.y.div(26).add(f(vec2(p.x, 3)).mul(0.1)).add(300).floor())), tone = f(p.div(9).add(200)).mul(0.5).add(0.5).mul(0.6).add(laid.mul(0.4));
  return bakeTexture(r, 2048, vec4(low, tone, dry, f(p.div(1.7).add(400)).mul(0.8).add(0.5)).clamp(0, 1), { repeat: false });
}
function slab(r: THREE.WebGPURenderer) {
  const h = (at: N) => pfbm(at, 90, 4, 0.7).mul(0.7).add(0.55).sub(smoothstep(0.16, 0.05, pcells(at, float(46)).x).mul(0.4)), g = pcells(uv().add(0.13), float(11)), gum = smoothstep(0.16, 0.125, g.x.add(pfbm(uv(), 40, 2).mul(0.05))).mul(smoothstep(-0.05, 0.1, pnoise(uv().mul(5), float(5))));
  return bakeTexture(r, 1024, vec4(normalFrom(h, 1 / 1024, 0.0028), pfbm(uv(), 5, 6, 0.6).mul(0.95).add(0.5).clamp(0, 1), gum), { aniso: 16 });
}

/** Iron, patches, oil and lettering, drawn by hand: one sheet with the height and one with what it is made of. */
function sheets(renderer: THREE.WebGPURenderer): { n: THREE.Texture; m: THREE.Texture } {
  const T = 512, S = T * 4, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, S, S); return g; }, H = mk(), M = mk(), r = rng(31);
  M.fillStyle = 'rgb(90,150,0)'; M.fillRect(0, 0, S, S);
  /** Draws the same outline into both: height and cover on one side, lightness, roughness and metal on the other. */
  const both = (path: (g: CanvasRenderingContext2D) => void, height: number, cover: number, tone: number, rough: number, metal: number, line = 0) => { for (const [g, col] of [[H, `rgb(${height},${cover},0)`], [M, `rgb(${tone * 255},${rough * 255},${metal * 255})`]] as const) { g.beginPath(); path(g); if (line) { g.lineWidth = line; g.strokeStyle = col; g.stroke(); } else { g.fillStyle = col; g.fill(); } } };
  const tile = (i: number, draw: () => void) => { for (const g of [H, M]) { g.save(); g.beginPath(); g.rect((i % 4) * T, Math.floor(i / 4) * T, T, T); g.clip(); g.translate((i % 4) * T + T / 2, Math.floor(i / 4) * T + T / 2); g.lineCap = 'round'; g.lineJoin = 'round'; } draw(); for (const g of [H, M]) g.restore(); };
  const disc = (rad: number) => (g: CanvasRenderingContext2D) => g.arc(0, 0, rad, 0, 7), rect = (x: number, y: number, w: number, h: number, c = 0) => (g: CanvasRenderingContext2D) => g.roundRect(x, y, w, h, c);
  const say = (s: string, rad: number, size: number, turn: number) => { for (const [g, col] of [[H, 'rgb(172,255,0)'], [M, 'rgb(120,60,230)']] as const) { g.fillStyle = col; g.font = `800 ${size}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; const step = (size * 0.86) / rad; for (let i = 0; i < s.length; i++) { g.save(); g.rotate(turn + (i - (s.length - 1) / 2) * step); g.fillText(s[i], 0, -rad); g.restore(); } } };
  const lid = (pattern: () => void) => { both(disc(250), 150, 255, 0.10, 0.3, 0); both(disc(238), 134, 255, 0.36, 0.42, 0.9); both(disc(216), 30, 255, 0.05, 0.8, 0.2); both(disc(209), 112, 255, 0.24, 0.5, 0.85); pattern(); };
  tile(TILE.lid, () => lid(() => { for (const g of [H, M]) { g.save(); g.beginPath(); g.arc(0, 0, 146, 0, 7); g.clip(); } for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) both(rect(i * 36 - 12, j * 36 - 12, 24, 24, 4), 168, 255, 0.5, 0.26, 0.95); for (const g of [H, M]) g.restore(); both(disc(156), 160, 255, 0.45, 0.3, 0.95, 8); say('CITY STEAM', 183, 38, 0); say('1928', 183, 34, Math.PI); both(disc(9), 40, 255, 0.05, 0.8, 0.1); }));
  tile(TILE.lidB, () => lid(() => { for (let k = 0; k < 5; k++) both(disc(30 + k * 38), 164, 255, 0.5, 0.28, 0.95, 13); for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; both((g) => { g.moveTo(Math.cos(a) * 44, Math.sin(a) * 44); g.lineTo(Math.cos(a) * 186, Math.sin(a) * 186); }, 164, 255, 0.5, 0.28, 0.95, 12); } both(disc(34), 172, 255, 0.52, 0.26, 0.95); for (const s of [-1, 1]) both(rect(s * 118 - 9, -22, 18, 44, 8), 26, 255, 0.04, 0.9, 0.1); }));
  tile(TILE.drain, () => { both(rect(-254, -250, 508, 500, 10), 122, 255, 0.10, 0.45, 0); both(rect(-240, -232, 480, 464, 8), 146, 255, 0.34, 0.4, 0.9); for (let i = 0; i < 11; i++) for (const s of [0, 1]) both(rect(-218 + i * 40, s ? 12 : -210, 24, 198, 6), 2, 255, 0.008, 0.95, 0); });
  tile(TILE.valve, () => { both(disc(248), 118, 255, 0.10, 0.4, 0); both(disc(206), 140, 255, 0.4, 0.4, 0.9); both(disc(178), 36, 255, 0.05, 0.8, 0.2); both(disc(166), 118, 255, 0.3, 0.45, 0.9); both((g) => { g.moveTo(-84, -50); g.lineTo(-44, 60); g.lineTo(0, -20); g.lineTo(44, 60); g.lineTo(84, -50); }, 170, 255, 0.5, 0.28, 0.95, 26); });
  tile(TILE.hatch, () => { both(rect(-252, -250, 504, 500, 6), 150, 255, 0.12, 0.35, 0); both(rect(-238, -234, 476, 468, 4), 136, 255, 0.32, 0.42, 0.9); for (const s of [-1, 1]) { both(rect(s < 0 ? -226 : 5, -222, 221, 444, 2), 108, 255, 0.24, 0.46, 0.85); for (let i = 0; i < 9; i++) for (let j = 0; j < 17; j++) { const px = (s < 0 ? -214 : 17) + i * 24, py = -208 + j * 26, d = (i + j) % 2 ? 8 : -8; both((g) => { g.moveTo(px - 8, py - d); g.lineTo(px + 8, py + d); }, 158, 255, 0.46, 0.28, 0.95, 6); } both(rect(s * 40 - 14, -16, 28, 32, 6), 30, 255, 0.05, 0.8, 0.2); } both(rect(-5, -230, 10, 460), 24, 255, 0.04, 0.9, 0); });
  /** The edge of a repair: a wavering line of tar on top of the joint. `sx`, `sy` undo the stretching of long ones. */
  const edge = (sx: number, sy: number) => (g: CanvasRenderingContext2D) => { const w = 232, pts: [number, number][] = [], q = rng(77); for (let i = 0; i < 40; i++) { const t = (i % 10) / 10, s = Math.floor(i / 10), j = () => q.range(-5, 5); pts.push(s === 0 ? [-w + t * 2 * w, -w + j() * sy] : s === 1 ? [w + j() * sx, -w + t * 2 * w] : s === 2 ? [w - t * 2 * w, w + j() * sy] : [-w + j() * sx, w - t * 2 * w]); } g.moveTo(...pts[0]); for (const p of pts) g.lineTo(...p); g.closePath(); };
  const repair = (sx: number, sy: number, tone: number) => { both(edge(sx, sy), 136, 255, tone, 0.62, 0); for (let i = 0; i < 420; i++) both(rect(r.range(-226, 226), r.range(-226, 226), 5 * sx, 5 * sy), r.int(118, 148), 255, tone * r.range(0.75, 1.3), 0.62, 0); for (const g of [H, M]) { g.save(); g.scale(1, sy); } both((g) => { g.save(); g.scale(1, 1 / sy); edge(sx, sy)(g); g.restore(); }, 164, 255, 0.07, 0.2, 0, 15 * sx); for (const g of [H, M]) g.restore(); };
  tile(TILE.patch, () => repair(1, 1, 0.24)); tile(TILE.trench, () => repair(1, 0.18, 0.2));
  const blot = (x: number, y: number, rad: number, a: number, tone: number, rough: number) => { for (const [g, col] of [[H, `rgba(128,255,0,`], [M, `rgba(${tone * 255},${rough * 255},0,`]] as const) { const f = g.createRadialGradient(x, y, 0, x, y, rad); f.addColorStop(0, col + a + ')'); f.addColorStop(0.55, col + a * 0.75 + ')'); f.addColorStop(1, col + '0)'); g.fillStyle = f; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); } };
  tile(TILE.oil, () => { M.fillStyle = 'rgb(26,64,0)'; M.fillRect(-256, -256, 512, 512); blot(0, 0, 200, 0.55, 0.1, 0.25); for (let i = 0; i < 46; i++) { const a = r.range(0, 6.28), d = r() ** 1.6 * 200; blot(Math.cos(a) * d, Math.sin(a) * d * 0.8, r.range(6, 46) * (1 - d / 300), 0.9, 0.1, 0.25); } });
  tile(TILE.crazed, () => { M.fillStyle = 'rgb(28,190,0)'; M.fillRect(-256, -256, 512, 512); const n = 13, p = Array.from({ length: (n + 1) ** 2 }, (_, i) => [((i % (n + 1)) / n - 0.5) * 480 + r.range(-15, 15), (Math.floor(i / (n + 1)) / n - 0.5) * 480 + r.range(-15, 15)]); const lines = (a: number, b: number) => { const [x0, y0] = p[a], [x1, y1] = p[b], d = Math.hypot((x0 + x1) / 2, ((y0 + y1) / 2) * 1.15) / 240; if (r() < d * d * 1.25) return; both((g) => { g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + r.range(-7, 7), (y0 + y1) / 2 + r.range(-7, 7), x1, y1); }, 50, 235, 0.1, 0.8, 0, r.range(1.6, 5.2) * (1.15 - d * 0.6)); }; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { if (i < n) lines(j * (n + 1) + i, j * (n + 1) + i + 1); if (j < n) lines(j * (n + 1) + i, (j + 1) * (n + 1) + i); } });
  tile(TILE.spray, () => { M.fillStyle = 'rgb(255,130,0)'; M.fillRect(-256, -256, 512, 512); const l = (pts: [number, number][], w = 13) => both((g) => pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))), 130, 215, 1, 0.5, 0, w); l([[-200, 60], [180, 44]]); l([[140, 12], [182, 44], [146, 80]]); l([[-200, 60], [-160, 30]]); l([[-120, -40], [-120, -150], [-60, -150], [-60, -100], [-118, -96]], 11); l([[0, -150], [0, -44], [56, -44]], 11); l([[-210, 170], [-120, 166]]); l([[-70, 162], [20, 160]]); l([[70, 158], [170, 156]]); });
  tile(TILE.plate, () => { both(rect(-254, -254, 508, 508, 14), 132, 255, 0.07, 0.35, 0); both(rect(-236, -240, 472, 480, 5), 176, 255, 0.40, 0.34, 0.92); for (let i = 0; i < 240; i++) { const x = r.range(-220, 220), y = r.range(-226, 200), l = r.range(10, 90); both((g) => { g.moveTo(x, y); g.lineTo(x + r.range(-8, 8), y + l); }, r.int(168, 182), 255, r.range(0.3, 0.56), r.range(0.24, 0.46), 0.92, r.range(1, 5)); } for (let i = 0; i < 60; i++) blot(r.range(-220, 220), r.range(-220, 220), r.range(8, 50), 0.3, 0.24, 0.6); for (const [x, y] of [[-196, -200], [196, -200], [-196, 200], [196, 200]]) both((g) => g.arc(x, y, 12, 0, 7), 40, 255, 0.03, 0.8, 0); });
  tile(TILE.skid, () => { M.fillStyle = 'rgb(24,120,0)'; M.fillRect(-256, -256, 512, 512); for (const s of [-1, 1]) for (let i = 0; i < 70; i++) { const y = -240 + i * 7, a = 0.75 * Math.sin((i / 70) * Math.PI) ** 0.6; for (const o of [-22, -8, 8, 22]) { H.fillStyle = `rgba(128,255,0,${a * r.range(0.35, 1)})`; H.fillRect(s * 178 + o + Math.sin(i * 0.05) * 14 - 6, y, 11, 8); } } });
  // Lettering and arrows, tall and narrow, because they are read from far away at a flat angle.
  const paint = (draw: (g: CanvasRenderingContext2D) => void) => { for (const [g, col] of [[H, 'rgb(150,255,0)'], [M, 'rgb(255,120,0)']] as const) { g.fillStyle = g.strokeStyle = col; draw(g); } };
  const word = (s: string) => paint((g) => { g.save(); g.font = '900 320px "Helvetica Neue", Helvetica, Arial, sans-serif'; const w = g.measureText(s).width; g.scale(470 / w, 480 / 232); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(s, 0, 115); g.restore(); });
  tile(TILE.bus, () => word('BUS')); tile(TILE.only, () => word('ONLY'));
  tile(TILE.ahead, () => paint((g) => { g.fillRect(-26, -60, 52, 306); g.beginPath(); g.moveTo(0, -248); g.lineTo(112, -40); g.lineTo(-112, -40); g.fill(); }));
  tile(TILE.turn, () => paint((g) => { g.fillRect(-86, -76, 46, 322); g.beginPath(); g.moveTo(-63, -248); g.lineTo(28, -66); g.lineTo(-154, -66); g.fill(); g.lineWidth = 46; g.lineCap = 'butt'; g.beginPath(); g.moveTo(-63, 170); g.quadraticCurveTo(-60, 62, 90, 60); g.stroke(); g.beginPath(); g.moveTo(236, 60); g.lineTo(84, -32); g.lineTo(84, 152); g.fill(); }));
  const up = (g: CanvasRenderingContext2D, mips: boolean) => { const t = new THREE.CanvasTexture(g.canvas); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = 8; return t; };
  const h = up(H, false), m = up(M, true), e = 1.25 / S, hh = (at: N) => texture(h, at).level(0).r, n = bakeTexture(renderer, S, vec4(normalFrom(hh, e, 0.0075), texture(h, uv()).level(0).g, hh(uv())), { repeat: false }); h.dispose();
  return { n, m };
}

/** White, or the colour of the spray can. */
const TINT: Partial<Record<number, [number, number, number]>> = { [TILE.spray]: [0.85, 0.27, 0.05], [TILE.bus]: [0.5, 0.49, 0.46], [TILE.only]: [0.5, 0.49, 0.46], [TILE.ahead]: [0.5, 0.49, 0.46], [TILE.turn]: [0.5, 0.49, 0.46] };
function index() {
  const i0 = Math.floor((BOUNDS.x0 - 3) / CELL), j0 = Math.floor((BOUNDS.z0 - 3) / CELL), w = Math.ceil((BOUNDS.x1 + 3) / CELL) - i0, h = Math.ceil((BOUNDS.z1 + 3) / CELL) - j0, ids = new Uint8Array(w * h * 4), rows = Math.ceil((MARKS.length + 1) / 256), list = new Float32Array(256 * rows * 3 * 4);
  MARKS.forEach((m, k) => {
    const id = k + 1; for (const [i, j] of cellsOf(m)) { const o = ((j - j0) * w + (i - i0)) * 4; if (i < i0 || j < j0 || i >= i0 + w || j >= j0 + h) continue; ids[o] = id & 255; ids[o + 1] = id >> 8; ids[o + 3] = 255; }
    const col = id % 256, row = Math.floor(id / 256) * 3, put = (r: number, v: number[]) => list.set(v, ((row + r) * 256 + col) * 4), t = TINT[m.tile];
    put(0, [m.x, m.z, Math.cos(m.yaw), Math.sin(m.yaw)]); put(1, [m.tile, 1 / m.w, 1 / m.l, m.strength]); put(2, [...(t ?? [0.36, 0.36, 0.37]), t ? 1 : 0]);
  });
  const a = new THREE.DataTexture(ids, w, h, THREE.RGBAFormat, THREE.UnsignedByteType), b = new THREE.DataTexture(list, 256, rows * 3, THREE.RGBAFormat, THREE.FloatType);
  for (const t of [a, b]) { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; }
  return { ids: a, list: b, idFrom: [i0, j0] as [number, number], idSize: [w, h] as [number, number] };
}

export function groundMaps(r: THREE.WebGPURenderer): GroundMaps { const s = sheets(r); return { tar: tar(r), wear: wear(r), lie: lie(r), slab: slab(r), marksN: s.n, marksM: s.m, ...index() }; }
void min;
