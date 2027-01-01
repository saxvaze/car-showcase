import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, pnoise, type N } from '../core/bake';
import { clamp, lerp, smooth } from '../core/math';
import { carveRiver, plot, riverAt, SITES } from './sites';
import { at, COUNT, LAKE, lean, LINE, nearest, share } from './course';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, abs, cos, dot, exp, float, floor, fract, ivec2, max, screenCoordinate, sin, textureLoad, vec2, vec4 } = TSL as any;

/** The whole land: a square this wide, its north-west corner, and how fine the map of its heights is. Metres. */
export const SIZE = 8192, WEST = -4528, NORTH = -3696, CELLS = 2048, CELL = SIZE / CELLS;
/** The part round the road is known twice as finely. */
export const NEAR = { cell: 2, x: -1680, z: -1040, w: 1216, h: 1408 };
const COARSE = 256, WIDE = SIZE / COARSE;

/** Mountains: east, south, height, reach. Snowy ones in the north and west, rounded brown ones in the east, green ones in the south. */
const PEAKS: readonly (readonly [number, number, number, number])[] = [
  [-470, -2020, 830, 900], [330, -2420, 900, 1050], [1050, -2150, 700, 950], [1750, -2600, 960, 1150], [-1300, -2250, 930, 1100], [-2250, -2050, 900, 1100], [2650, -2300, 860, 1150], [620, -1500, 330, 620], [-900, -3200, 980, 1200], [700, -3300, 1000, 1200],
  [-2420, -950, 800, 950], [-2950, 100, 960, 1200], [-2450, 850, 760, 900], [-3500, -1500, 960, 1200], [-3500, 1400, 900, 1200], [-2040, 1620, 640, 800], [-2400, 2150, 860, 1150], [-1230, 2150, 560, 850],
  [-480, -140, 170, 430], [-800, 120, 215, 400], [30, 250, 80, 330],
  [1420, 330, 300, 680], [1480, -520, 380, 760], [1650, 1180, 330, 720], [2350, -150, 560, 950], [2500, 850, 500, 950], [1120, -1250, 340, 640], [3250, -1000, 760, 1200], [3300, 300, 640, 1100],
  [-260, 2480, 430, 850], [620, 2560, 480, 900], [1350, 2150, 380, 780], [1950, 2700, 560, 1000], [-1000, 3150, 640, 1000], [320, 3500, 640, 1100], [2950, 1900, 580, 1100], [2900, 3100, 660, 1200], [-2100, 3350, 820, 1200], [-3300, 2700, 900, 1200], [1300, 3700, 620, 1100],
];

/** How much snow lies here, 0..1: the north and west are high and cold, the south-east is mild. */
export const cold = (x: number, z: number) => smooth(0, 1400, -z * 0.55 - x * 0.62 + 420);

/** Smooth noise for the processor, about -1..1. */
export function wave(x: number, z: number): number {
  const X = Math.floor(x), Z = Math.floor(z), fx = x - X, fz = z - Z, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz), h = (a: number, b: number) => { let t = Math.imul(a, 374761393) + Math.imul(b, 668265263); t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 2147483648 - 1; };
  return lerp(lerp(h(X, Z), h(X + 1, Z), u), lerp(h(X, Z + 1), h(X + 1, Z + 1), u), v);
}

/** Inside the lake below 1, outside above; the shore wanders a little. */
export const lakeAt = (x: number, z: number) => { const a = (x - LAKE.x) / LAKE.w, b = (z - LAKE.z) / LAKE.d; return Math.pow(Math.pow(Math.abs(a), 2.6) + Math.pow(Math.abs(b), 2.6), 1 / 2.6) + 0.05 * wave(x / 90, z / 90) + 0.03 * wave(x / 31, z / 31); };

/** Which metre of road is closest to each point of a coarse map of the land, and how far it is (700: far). Worked out once, used for shape and colour. */
export const ROAD_MAP = { n: COARSE, off: new Float32Array(COARSE * COARSE).fill(700), s: new Float32Array(COARSE * COARSE) };

/** What the mountains are built on: a skin stretched over the heights of the road and the bed of the lake, and how wild the land may get. */
function guide(): Float32Array {
  const n = COARSE, base = new Float32Array(n * n).fill(14), fixed = new Uint8Array(n * n), out = new Float32Array(n * n * 4), sum = new Float32Array(n * n), hits = new Float32Array(n * n), place = { s: 0, d: 0, off: 0 };
  for (let i = 0; i < COUNT; i += 3) { const k = Math.floor((LINE.z[i] - NORTH) / WIDE) * n + Math.floor((LINE.x[i] - WEST) / WIDE); sum[k] += LINE.y[i]; hits[k]++; }
  for (let k = 0; k < n * n; k++) if (hits[k]) { base[k] = sum[k] / hits[k]; fixed[k] = 1; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = WEST + (i + 0.5) * WIDE, z = NORTH + (j + 0.5) * WIDE, l = lakeAt(x, z), k = j * n + i; if (l < 1.05 && !fixed[k]) { base[k] = lerp(-16, 0, smooth(0.55, 1.05, l)); fixed[k] = 1; } }
  for (let round = 0; round < 420; round++) for (let j = 1; j < n - 1; j++) for (let i = 1 + ((j + round) & 1); i < n - 1; i += 2) { const k = j * n + i; if (!fixed[k]) base[k] += 1.86 * ((base[k - 1] + base[k + 1] + base[k - n] + base[k + n]) / 4 - base[k]); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = WEST + (i + 0.5) * WIDE, z = NORTH + (j + 0.5) * WIDE, k = j * n + i; nearest(x, z, place, NaN, 700); const { off, s } = place, dry = smooth(1.02, 1.5, lakeAt(x, z)), near = (ROAD_MAP.off[k] = Math.min(off, 700)), open = off < 700 ? share('valley', s) : 0, pass = off < 700 ? share('pass', s) : 0;
    ROAD_MAP.s[k] = s; out[k * 4] = base[k]; out[k * 4 + 1] = dry * (lerp(3, 26, smooth(60, 420, near)) + pass * 16 * smooth(30, 120, near)) * (1 - open * 0.55); // hills
    out[k * 4 + 2] = smooth(lerp(70, 150, open), lerp(330, 620, open), near) * lerp(dry, 1, smooth(-1180, -1420, z)) * smooth(0.9, 1.18, lakeAt(x, z)); out[k * 4 + 3] = near; // mountains
  }
  return out;
}

/** Ridges and gullies as rain would cut them: stripes that run down the slope, finer and finer, each turning the slope for the next (after the filter by Rune Skovbo Johansen). */
const gullies = Fn(([p, slope, scale]: N) => {
  const q = p.div(scale).toVar(), i = floor(q).toVar(), f = fract(q).toVar(), l = slope.length().max(1e-4), side = vec2(slope.y.negate(), slope.x).div(l).mul(6.2831853 * 0.72).toVar(), sum = vec2(0).toVar(), all = float(0).toVar();
  for (let y = -1; y <= 2; y++) for (let x = -1; x <= 2; x++) { const o = vec2(x, y), c = i.add(o), h = vec2(fract(sin(dot(c, vec2(127.1, 311.7))).mul(43758.5453)), fract(sin(dot(c, vec2(269.5, 183.3))).mul(43758.5453))).sub(0.5).mul(0.72), v = f.sub(o).sub(h).toVar(), w = exp(dot(v, v).mul(-2)).sub(0.0111).max(0), a = dot(v, side).add(1.57); sum.addAssign(vec2(cos(a), sin(a)).mul(w)); all.addAssign(w); }
  const m = sum.div(all), g = m.length().max(0.45); return vec4(m.div(g), side.div(scale));
});

/** Everything the land is made of, worked out while loading. `y` answers how high the ground lies, exactly as it is drawn near the road. */
export class Land {
  /** Heights of the whole map, and of the part round the road. Metres, rows from north to south. */
  readonly wide: Float32Array; readonly near = new Float32Array(NEAR.w * NEAR.h);
  /** Metres from each point of the near map to the road; 200 and more is simply far. */
  readonly off = new Float32Array(NEAR.w * NEAR.h).fill(200);
  /** Metres to the nearest thing where nothing grows: road, river, plot. */
  readonly free = new Float32Array(NEAR.w * NEAR.h);
  private constructor(wide: Float32Array) { this.wide = wide; }

  static async make(renderer: THREE.WebGPURenderer): Promise<Land> {
    const load = (data: Float32Array, n: number, format: THREE.PixelFormat) => { const t = new THREE.DataTexture(data as never, n, n, format, THREE.FloatType); t.needsUpdate = true; return t; }, plan = load(guide(), COARSE, THREE.RGBAFormat);
    const soft = Fn(([p]: N) => { // the coarse plan, rounded
      const q = p.sub(vec2(WEST, NORTH)).div(WIDE).sub(0.5).toVar(), i = floor(q).toVar(), f = fract(q).toVar(), sum = vec4(0).toVar(), w = (t: N) => [t.oneMinus().pow(3).div(6), t.mul(t).mul(t.mul(3).sub(6)).add(4).div(6), t.mul(t.mul(t.mul(-3).add(3)).add(3)).add(1).div(6), t.pow(3).div(6)], wx = w(f.x), wy = w(f.y);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) sum.addAssign(textureLoad(plan, ivec2(i.add(vec2(x - 1, y - 1))).clamp(ivec2(0), ivec2(COARSE - 1))).mul(wx[x]).mul(wy[y])); return sum;
    });
    const noise = (p: N, scale: number) => pnoise(p.div(scale).add(512), float(2048)), here = () => screenCoordinate.mul(CELL).add(vec2(WEST, NORTH));
    const shape = Fn(() => {
      const p = here().toVar(), g = soft(p).toVar(), q = p.add(vec2(noise(p, 620), noise(p.add(9000), 620)).mul(230)).add(vec2(noise(p.add(3000), 210), noise(p.add(5000), 210)).mul(44)).toVar(), m = float(0).toVar();
      // Cones that melt into each other; what is left of them between the gullies are ridges.
      for (const [x, z, h, r] of PEAKS) { const d = q.sub(vec2(x, z)).length().div(r).oneMinus().max(0), c = d.pow(1.1).mul(h * 0.94); m.assign(max(m, c).add(exp(abs(m.sub(c)).mul(-0.022)).mul(11).mul(ramp(0, 60, m.min(c))))); }
      const ridge = abs(noise(q.add(260), 880)).oneMinus().pow(2).mul(0.34).add(abs(noise(q, 430)).oneMinus().pow(2).mul(0.26)).add(abs(noise(q.add(700), 190)).oneMinus().pow(2).mul(0.11)).add(0.5); m.assign(m.mul(ridge).mul(g.z));
      const hills = noise(p, 420).mul(0.62).add(noise(p.add(1500), 170).mul(0.3)).add(noise(p.add(400), 74).mul(0.13)).add(0.18).mul(g.y);
      return vec4(g.x.add(hills).add(m), m, g.w, 1);
    });
    const target = (type: THREE.TextureDataType) => { const t = new THREE.RenderTarget(CELLS, CELLS, { depthBuffer: false, type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); return t; }, draw = (node: N, into: THREE.RenderTarget) => { const m = new THREE.NodeMaterial(); m.fragmentNode = node; m.depthTest = m.depthWrite = false; const quad = new THREE.QuadMesh(m), was = renderer.getRenderTarget(); renderer.setRenderTarget(into); quad.render(renderer); renderer.setRenderTarget(was); m.dispose(); };
    const rough = target(THREE.FloatType), done = target(THREE.FloatType); draw(shape(), rough); await new Promise((r) => setTimeout(r));
    const cut = Fn(() => {
      const c = ivec2(screenCoordinate), at = (x: number, y: number) => textureLoad(rough.texture, c.add(ivec2(x, y)).clamp(ivec2(0), ivec2(CELLS - 1))), o = at(0, 0).toVar(), p = here().toVar(), h = o.x.toVar(), m = o.y.toVar();
      const slope = vec2(at(3, 0).x.sub(at(-3, 0).x), at(0, 3).x.sub(at(0, -3).x)).div(6 * CELL).toVar(), wild = ramp(8, 150, m).toVar(), mask = ramp(0.05, 0.42, slope.length()).mul(wild).toVar(), strength = m.mul(0.105).min(74).toVar();
      for (const [scale, k] of [[430, 1], [205, 0.52], [98, 0.19], [47, 0.085], [23, 0.045]]) { const g = gullies(p, slope, float(scale)).toVar(), a = strength.mul(k).mul(ramp(1.7, 0.6, slope.length()).mul(0.72).add(0.28)); h.addAssign(g.x.mul(a).mul(mask)); slope.addAssign(g.y.negate().mul(g.zw).mul(a).mul(0.62).mul(mask)); mask.mulAssign(ramp(0, 0.55, abs(g.y)).mul(0.5).add(0.5)); }
      return vec4(h, m, o.z, 1);
    });
    draw(cut(), done); const px = (await renderer.readRenderTargetPixelsAsync(done, 0, 0, CELLS, CELLS)) as Float32Array; rough.dispose(); done.dispose(); plan.dispose();
    const wide = new Float32Array(CELLS * CELLS); for (let i = 0; i < wide.length; i++) wide[i] = px[i * 4]; const land = new Land(wide); await new Promise((r) => setTimeout(r)); land.carve(); return land;
  }
  /** A land without mountains, for tests and where there is no graphics card. */
  static flat(): Land { guide(); const land = new Land(new Float32Array(CELLS * CELLS).fill(14)); land.carve(); return land; }

  /** The wide map between its points, as a smooth curve. */
  private smoothAt(x: number, z: number): number {
    const u = (x - WEST) / CELL - 0.5, v = (z - NORTH) / CELL - 0.5, i = clamp(Math.floor(u), 1, CELLS - 3), j = clamp(Math.floor(v), 1, CELLS - 3), a = clamp(u - i, 0, 1), b = clamp(v - j, 0, 1), w = this.wide; let sum = 0;
    for (let q = 0; q < 4; q++) { const o = (j + q - 1) * CELLS + i, p0 = w[o - 1], p1 = w[o], p2 = w[o + 1], p3 = w[o + 2], row = p1 + 0.5 * a * (p2 - p0 + a * (2 * p0 - 5 * p1 + 4 * p2 - p3 + a * (3 * (p1 - p2) + p3 - p0))); sum += row * (q === 0 ? b * (-0.5 + b * (1 - 0.5 * b)) : q === 1 ? 1 + b * b * (1.5 * b - 2.5) : q === 2 ? b * (0.5 + b * (2 - 1.5 * b)) : b * b * (0.5 * b - 0.5)); } return sum;
  }

  /** Lays the road into the land: level beside it, then a bank that runs out into the slope, and the small bumps of any meadow. */
  private carve() {
    const { w, h, cell, x: X, z: Z } = NEAR, { near, off } = this, sum = new Float32Array(w * h), all = new Float32Array(w * h), R = 84, r = Math.ceil(R / cell);
    // Every piece of road pulls the ground near it to its own height, the closer the harder. Between two legs of a hairpin that gives an even slope.
    for (let i = 0; i < COUNT; i += 3) { const x = LINE.x[i], z = LINE.z[i], y = LINE.y[i], ci = Math.round((x - X) / cell), cj = Math.round((z - Z) / cell); for (let j = Math.max(0, cj - r); j <= Math.min(h - 1, cj + r); j++) for (let k = Math.max(0, ci - r); k <= Math.min(w - 1, ci + r); k++) { const dx = X + k * cell - x, dz = Z + j * cell - z, d2 = dx * dx + dz * dz; if (d2 > R * R) continue; const o = j * w + k, q = 1 / (d2 + 2), t = q * q; sum[o] += t * y; all[o] += t; const d = Math.sqrt(d2); if (d < off[o]) off[o] = d; } }
    const place = { s: 0, d: 0, off: 0 }, spot = at(0), water = { off: 0, y: 0, i: 0 }, pads = SITES.map((s) => ({ ...s, y: 0 }));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = j * w + i, x = X + i * cell, z = Z + j * cell, a = off[o], shore = lakeAt(x, z); let y = this.smoothAt(x, z), flat = 0;
      if (shore < 1.9) y = Math.min(y, lerp(-14, 1.2, smooth(0.5, 1.06, shore)) + Math.max(0, shore - 1.03) * 90 + Math.max(0, shore - 1.03) ** 2 * 1300);
      if (a < 199) {
        let road = sum[o] / all[o]; if (a < 15) { nearest(x, z, place); at(place.s, spot); const exact = spot.y + clamp(place.d, -7, 7) * lean(spot.k); off[o] = place.off; road = lerp(exact, road, smooth(8, 15, a)); road -= 0.05 + 0.2 * smooth(4.6, 7.5, place.off) * (1 - smooth(7.5, 11, place.off)); }
        const wide = clamp(Math.abs(y - road) * 2.3, 9, 74); flat = 1 - smooth(5.6, 5.6 + wide, off[o]); y = lerp(y, road, flat); if (shore < 1.3) y = Math.min(y, lerp(-6, 5, smooth(0.94, 1.12, shore)) + Math.max(0, shore - 1.1) * 90 + 9 * flat);
      }
      const free = smooth(5, 13, off[o]); near[o] = y + free * (0.36 * wave(x / 19, z / 19) + 0.13 * wave(x / 7.3 + 40, z / 7.3) + 0.05 * wave(x / 3.1, z / 3.1 + 70));
    }
    // Level plots for the buildings, each at the height its ground has in the middle, tied to the road when that is close.
    for (const p of pads) { let sum2 = 0; for (let k = 0; k < 16; k++) sum2 += this.y(p.x + Math.cos(k * 0.3927) * p.r * 0.5, p.z + Math.sin(k * 0.3927) * p.r * 0.5); p.y = p.id === 'station' ? at(p.s).y - 0.12 : sum2 / 16; const R2 = p.r * 2.1, a0 = Math.max(0, Math.floor((p.x - R2 - X) / cell)), a1 = Math.min(w - 1, Math.ceil((p.x + R2 - X) / cell)), b0 = Math.max(0, Math.floor((p.z - R2 - Z) / cell)), b1 = Math.min(h - 1, Math.ceil((p.z + R2 - Z) / cell)); for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) { const o = j * w + i, d = Math.hypot(X + i * cell - p.x, Z + j * cell - p.z); near[o] = lerp(near[o], p.y + 0.06 * wave(i * 0.31, j * 0.31), smooth(p.r * 2, p.r * 0.86, d) * smooth(5, 9, off[o])); } }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = j * w + i, x = X + i * cell, z = Z + j * cell; riverAt(x, z, water); if (water.off < 46) near[o] = carveRiver(x, z, near[o], water); this.free[o] = Math.min(off[o], water.off - 1, 200); }
    // The wide map learns what the fine one knows, so that light and far ground agree with it.
    const { wide } = this; for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { const x = WEST + (i + 0.5) * CELL, z = NORTH + (j + 0.5) * CELL, k = (x - X) / cell, q = (z - Z) / cell; if (k >= 0 && q >= 0 && k < w - 1 && q < h - 1) { const a = Math.floor(k), b = Math.floor(q), o = b * w + a; wide[j * CELLS + i] = (near[o] + near[o + 1] + near[o + w] + near[o + w + 1]) / 4; } }
  }

  private soft: Float32Array[] = [];
  /** Height for a coarse net: the mean of the land round the place. Sharp ridges would otherwise turn into a row of teeth. */
  mean(x: number, z: number, cell: number): number {
    const l = Math.min(4, Math.round(Math.log2(cell / CELL)) + 1); if (l < 1) return this.y(x, z);
    for (let k = this.soft.length; k < l; k++) { const n = CELLS >> (k + 1), from = k ? this.soft[k - 1] : this.wide, w = n * 2, to = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * 2 * w + i * 2; to[j * n + i] = (from[o] + from[o + 1] + from[o + w] + from[o + w + 1]) / 4; } this.soft.push(to); }
    const n = CELLS >> l, c = SIZE / n, u = clamp((x - WEST) / c - 0.5, 0, n - 1.001), v = clamp((z - NORTH) / c - 0.5, 0, n - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, m = this.soft[l - 1], o = j * n + i; return lerp(lerp(m[o], m[o + 1], a), lerp(m[o + n], m[o + n + 1], a), b);
  }
  private sheet: THREE.DataTexture | null = null;
  /** The near map for the graphics card: height and metres to the road. */
  get texture(): THREE.DataTexture { if (this.sheet) return this.sheet; const d = new Float32Array(NEAR.w * NEAR.h * 2); for (let i = 0; i < this.near.length; i++) { d[i * 2] = this.near[i]; d[i * 2 + 1] = this.free[i]; } const t = (this.sheet = new THREE.DataTexture(d as never, NEAR.w, NEAR.h, THREE.RGFormat, THREE.FloatType)); t.needsUpdate = true; return t; }
  /** In a shader: height (x), metres to the road (y) and slope (z, w) at a place, along the same triangles as `y`. */
  get read(): N { const t = this.texture; return Fn(([p]: N) => { const q = p.sub(vec2(NEAR.x, NEAR.z)).div(NEAR.cell).clamp(vec2(0), vec2(NEAR.w - 1.01, NEAR.h - 1.01)).toVar(), i = ivec2(floor(q)).toVar(), f = fract(q).toVar(), low = f.x.add(f.y).lessThan(1).toVar(), b = textureLoad(t, i.add(ivec2(1, 0))).xy.toVar(), c = textureLoad(t, i.add(ivec2(0, 1))).xy.toVar(), o = textureLoad(t, low.select(i, i.add(ivec2(1, 1)))).xy.toVar(), u = low.select(b.sub(o), o.sub(c)).toVar(), v = low.select(c.sub(o), o.sub(b)).toVar(), at = low.select(o.add(u.mul(f.x)).add(v.mul(f.y)), o.sub(u.mul(f.x.oneMinus())).sub(v.mul(f.y.oneMinus()))); return vec4(at, u.x.div(NEAR.cell), v.x.div(NEAR.cell)); }); }

  /** On the near map at all. */
  static close(x: number, z: number) { const u = (x - NEAR.x) / NEAR.cell, v = (z - NEAR.z) / NEAR.cell; return u >= 0 && v >= 0 && u < NEAR.w - 1 && v < NEAR.h - 1; }
  /** Height of the ground as it is drawn (near the road along the very same triangles). The road itself lies a hand above it, see `course.at`. */
  y(x: number, z: number): number {
    const u = (x - NEAR.x) / NEAR.cell, v = (z - NEAR.z) / NEAR.cell, { w, h } = NEAR;
    if (u >= 0 && v >= 0 && u < w - 1 && v < h - 1) { const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * w + i, n = this.near, p = n[o], q = n[o + 1], r = n[o + w], s = n[o + w + 1]; return a + b < 1 ? p + (q - p) * a + (r - p) * b : s + (r - s) * (1 - a) + (q - s) * (1 - b); }
    return this.smoothAt(x, z);
  }
  /** Metres to the road, 200 when far. */
  away(x: number, z: number): number { const i = Math.round((x - NEAR.x) / NEAR.cell), j = Math.round((z - NEAR.z) / NEAR.cell); return i >= 0 && j >= 0 && i < NEAR.w && j < NEAR.h ? this.off[j * NEAR.w + i] : 200; }
  /** May something big grow here? */
  open(x: number, z: number, room: number): boolean { const i = Math.round((x - NEAR.x) / NEAR.cell), j = Math.round((z - NEAR.z) / NEAR.cell); return i >= 0 && j >= 0 && i < NEAR.w && j < NEAR.h ? this.free[j * NEAR.w + i] > room && plot(x, z) > room * 0.4 : true; }
  /** How steep: metres up per metre, the largest way. */
  steep(x: number, z: number, e = 2): number { return Math.hypot(this.y(x + e, z) - this.y(x - e, z), this.y(x, z + e) - this.y(x, z - e)) / (2 * e); }
}
