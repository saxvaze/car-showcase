import { clamp, lerp, smooth } from '../core/math';

/**
 * The country road as numbers: one closed line of about eight kilometres, so it never ends. It is laid out as real
 * roads are, straights joined by round bends, then eased so that the wheel is turned in gently. Everybody reads it:
 * the land is shaped round it, grass keeps off it, the car stays on it.
 * `s` is metres along it, `d` metres to the right of its middle.
 */

/** Middle of the road to the white line, the strip of asphalt outside it, and the white stones beyond, metres. */
export const HALF = 3.5, RIM = 0.3, STONES = 0.5;
/** Middle of the right-hand lane. */
export const LANE = 1.75;
/** How far the car may stray: half its body on the stones, just short of the posts. */
export const LIMIT = HALF + RIM + STONES + 0.15;
/** How far the road leans into a bend, metres up per metre to the right. */
export const lean = (k: number) => clamp(k * 1.7, -0.055, 0.055);
/** Water of the lake, metres. */
export const LAKE = { level: 0, x: -420, z: -1060, w: 720, d: 255 };

export type Scene = 'valley' | 'lake' | 'pass' | 'pines' | 'leaves';
/** The places in the order they come, with the corner (see `BENDS`) where each begins. */
export const SCENES: { id: Scene; name: string; from: number }[] = [
  { id: 'valley', name: 'Golden Valley', from: 0 }, { id: 'lake', name: 'Glacier Lake', from: 4 }, { id: 'pass', name: 'Stone Pass', from: 8 }, { id: 'pines', name: 'Pine Forest', from: 16 }, { id: 'leaves', name: 'Green Hills', from: 23 },
];

/** Corners of the road: east, south, radius of the bend, height. Two close corners make a hairpin. */
const BENDS: readonly (readonly [number, number, number, number])[] = [
  [420, 1230, 240, 13], [352, 640, 900, 9], [440, 60, 330, 11], [170, -560, 300, 8],
  [-90, -770, 300, 5], [-430, -800, 700, 4.5], [-800, -735, 320, 6], [-1010, -560, 150, 16],
  [-1190, -500, 130, 29], [-1486, -520, 17.5, 50], [-1480, -484, 17.5, 52.5], [-1120, -372, 17.5, 77], [-1130, -336, 17.5, 79.5], [-1400, -290, 70, 98], [-1460, -60, 190, 109], [-1390, 260, 240, 108],
  [-1160, 430, 130, 96], [-1120, 720, 110, 78], [-850, 800, 90, 62], [-790, 560, 80, 47], [-520, 500, 100, 35], [-440, 800, 130, 25], [-560, 1060, 120, 28],
  [-380, 1310, 130, 20], [-90, 1240, 110, 29], [20, 1500, 100, 18], [280, 1540, 110, 26],
];

export interface Spot { x: number; y: number; z: number; /** The way it runs, as a car's yaw. */ yaw: number; /** Bend, 1/m, + to the left. */ k: number; /** Metres up per metre. */ rise: number }

/** Points one metre apart, all the way round. */
function lay() {
  const n = BENDS.length, px: number[] = [], pz: number[] = [], marks: number[] = [], tops: number[] = []; let left = 0;
  // Straights and arcs, walked in steps of a quarter metre.
  const ends = BENDS.map(([x, z, r], i) => {
    const [ax, az] = BENDS[(i + n - 1) % n], [bx, bz] = BENDS[(i + 1) % n], ux = ax - x, uz = az - z, vx = bx - x, vz = bz - z, ul = Math.hypot(ux, uz), vl = Math.hypot(vx, vz), half = Math.acos(clamp((ux * vx + uz * vz) / (ul * vl), -1, 1)) / 2, cut = r / Math.tan(half);
    return { x, z, r, cut, half, ux: ux / ul, uz: uz / ul, vx: vx / vl, vz: vz / vl };
  });
  const STEP = 0.25, walk = (length: number, at: (t: number) => [number, number]) => { let t = left; for (; t < length; t += STEP) { const [x, z] = at(t); px.push(x); pz.push(z); } left = t - length; };
  for (let i = 0; i < n; i++) {
    const e = ends[i], f = ends[(i + 1) % n], sx = e.x + e.ux * e.cut, sz = e.z + e.uz * e.cut, mx = e.ux + e.vx, mz = e.uz + e.vz, ml = Math.hypot(mx, mz), far = e.r / Math.sin(e.half), cx = e.x + (mx / ml) * far, cz = e.z + (mz / ml) * far;
    const a0 = Math.atan2(sz - cz, sx - cx), way = Math.sign(-e.ux * e.vz + e.uz * e.vx) || 1, turn = Math.PI - 2 * e.half, arc = turn * e.r; tops.push(BENDS[i][3]);
    marks.push(px.length + Math.round(arc / 2 / STEP)); walk(arc, (t) => { const a = a0 + way * (t / e.r); return [cx + Math.cos(a) * e.r, cz + Math.sin(a) * e.r]; });
    const ox = e.x + e.vx * e.cut, oz = e.z + e.vz * e.cut, long = Math.hypot(f.x + f.ux * f.cut - ox, f.z + f.uz * f.cut - oz); walk(long, (t) => [ox + e.vx * t, oz + e.vz * t]);
  }
  // Easing: the mean over some metres turns the sudden start of a bend into a gentle one.
  const even = (a: ArrayLike<number>, reach: number, out = new Float64Array(a.length)) => { const m = a.length; let sum = 0; for (let i = -reach; i <= reach; i++) sum += a[(i + m) % m]; for (let i = 0; i < m; i++) { out[i] = sum / (2 * reach + 1); sum += a[(i + reach + 1) % m] - a[(i - reach + m) % m]; } return out; };
  const ex = even(even(px, 26), 26), ez = even(even(pz, 26), 26), m = ex.length, along = new Float64Array(m + 1); for (let i = 0; i < m; i++) along[i + 1] = along[i] + Math.hypot(ex[(i + 1) % m] - ex[i], ez[(i + 1) % m] - ez[i]);
  const long = along[m], count = Math.round(long), gap = long / count, X = new Float64Array(count), Z = new Float64Array(count), Y = new Float64Array(count), starts = marks.map((k) => along[k % m]);
  for (let i = 0, j = 0; i < count; i++) { const s = i * gap; while (along[j + 1] < s) j++; const t = (s - along[j]) / (along[j + 1] - along[j]), q = (j + 1) % m; X[i] = lerp(ex[j], ex[q], t); Z[i] = lerp(ez[j], ez[q], t); }
  // Height: straight from corner to corner, then eased over 70 m, which makes long round crests and dips.
  const raw = new Float64Array(count); for (let i = 0; i < count; i++) { const s = i * gap; let k = starts.findIndex((v) => v > s); if (k < 0) k = 0; const a = (k + n - 1) % n, s0 = starts[a] > s ? starts[a] - long : starts[a], s1 = starts[k] < s0 ? starts[k] + long : starts[k]; raw[i] = lerp(tops[a], tops[k], (s - s0) / (s1 - s0)); }
  even(even(raw, 35), 35, Y);
  const yaw = new Float64Array(count), bend = new Float64Array(count), rise = new Float64Array(count);
  for (let i = 0; i < count; i++) { const a = (i + count - 1) % count, b = (i + 1) % count; yaw[i] = Math.atan2(-(X[b] - X[a]), -(Z[b] - Z[a])); rise[i] = (Y[b] - Y[a]) / (2 * gap); }
  for (let i = 0; i < count; i++) { const a = (i + count - 1) % count, b = (i + 1) % count; let t = yaw[b] - yaw[a]; t -= Math.round(t / (Math.PI * 2)) * Math.PI * 2; bend[i] = t / (2 * gap); }
  return { long, gap, count, X, Y, Z, yaw, bend, rise, starts };
}
const road = lay();
/** Metres all the way round, and the middle line in steps of about one metre. */
export const LENGTH = road.long, COUNT = road.count, GAP = road.gap;
export const LINE: { readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array } = { x: road.X, y: road.Y, z: road.Z };

/** Anywhere along the road, brought back into one round. */
export const wrap = (s: number) => ((s % LENGTH) + LENGTH) % LENGTH;
/** The shorter way from one place to another along the road, + is onwards. */
export const along = (from: number, to: number) => { const d = wrap(to - from); return d > LENGTH / 2 ? d - LENGTH : d; };

export function at(s: number, out: Spot = { x: 0, y: 0, z: 0, yaw: 0, k: 0, rise: 0 }): Spot {
  const u = wrap(s) / GAP, i = Math.floor(u) % COUNT, j = (i + 1) % COUNT, t = u - Math.floor(u); let turn = road.yaw[j] - road.yaw[i]; turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
  out.x = lerp(road.X[i], road.X[j], t); out.y = lerp(road.Y[i], road.Y[j], t); out.z = lerp(road.Z[i], road.Z[j], t); out.yaw = road.yaw[i] + turn * t; out.k = lerp(road.bend[i], road.bend[j], t); out.rise = lerp(road.rise[i], road.rise[j], t); return out;
}

// A coarse net over the map that knows which points of the line lie near, so that the nearest one is found at once.
const NET = 32, net = new Map<number, number[]>(), cell = (x: number, z: number) => (Math.floor(x / NET) + 512) * 1024 + Math.floor(z / NET) + 512;
for (let i = 0; i < COUNT; i += 4) { const k = cell(road.X[i], road.Z[i]), list = net.get(k); if (list) list.push(i); else net.set(k, [i]); }

export interface Place { s: number; d: number; /** Metres to the line; Infinity when it is further than `reach`. */ off: number }
/** The place on the road that is closest. `hint` is where it was a moment ago: then only the line near that is searched, which is quick and never jumps to another leg of a hairpin. */
export function nearest(x: number, z: number, out: Place, hint = NaN, reach = 120): Place {
  let best = Infinity, b = -1;
  if (hint === hint) { const c = Math.round(wrap(hint) / GAP); for (let k = -24; k <= 24; k++) { const i = (c + k + COUNT) % COUNT, d = (road.X[i] - x) ** 2 + (road.Z[i] - z) ** 2; if (d < best) { best = d; b = i; } } if (best > 900) return nearest(x, z, out, NaN, reach); }
  else {
    const r = Math.ceil(reach / NET); for (let ring = 0; ring <= r; ring++) { if (best < ((ring - 1) * NET) ** 2 && ring > 0) break; for (let a = -ring; a <= ring; a++) for (let c = -ring; c <= ring; c++) { if (Math.max(Math.abs(a), Math.abs(c)) !== ring) continue; const list = net.get(cell(x + a * NET, z + c * NET)); if (list) for (const i of list) { const d = (road.X[i] - x) ** 2 + (road.Z[i] - z) ** 2; if (d < best) { best = d; b = i; } } } }
    if (b < 0) { out.s = out.d = 0; out.off = Infinity; return out; }
    const c = b; for (let k = -4; k <= 4; k++) { const i = (c + k + COUNT) % COUNT, d = (road.X[i] - x) ** 2 + (road.Z[i] - z) ** 2; if (d < best) { best = d; b = i; } }
  }
  // Onto the line between the points.
  const a = (b + COUNT - 1) % COUNT, c = (b + 1) % COUNT, tx = road.X[c] - road.X[a], tz = road.Z[c] - road.Z[a], l = Math.hypot(tx, tz), u = ((x - road.X[b]) * tx + (z - road.Z[b]) * tz) / l, p = at(b * GAP + clamp(u, -1, 1), probe), dx = x - p.x, dz = z - p.z;
  out.s = wrap(b * GAP + clamp(u, -1, 1)); out.d = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw); out.off = Math.hypot(dx, dz); return out;
}
const probe: Spot = { x: 0, y: 0, z: 0, yaw: 0, k: 0, rise: 0 };

const from = SCENES.map((c) => road.starts[c.from]);
/** Metres along the road where each scene begins. */
export const BEGINS: readonly number[] = from;
/** Which scene a place on the road belongs to. */
export function sceneAt(s: number): number { const w = wrap(s); let i = from.length - 1; for (let k = 0; k < from.length; k++) if (from[k] <= w) i = k; return from[0] > w ? from.length - 1 : i; }
/** 1 inside a scene, 0 in the others, and a slow change over about 160 m in between. */
export function share(id: Scene, s: number): number { const i = SCENES.findIndex((c) => c.id === id), a = from[i], b = from[(i + 1) % from.length], long = wrap(b - a), u = along(a + long / 2, s); return 1 - smooth(-80, 80, Math.abs(u) - long / 2); }

/** Where the drive begins: on the long straight, with the whole valley ahead. */
export const START = (() => { const s = wrap(BEGINS[0] + 150), p = at(s); return { s, x: p.x + Math.cos(p.yaw) * LANE, z: p.z - Math.sin(p.yaw) * LANE, yaw: p.yaw }; })();
