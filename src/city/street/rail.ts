import * as THREE from 'three/webgpu';
import type { Bounce, Frame, Kit } from '../../core/types';
import { LAYER } from '../../core/types';
import { EL, KERB } from '../plan';
import type { Halo } from './air';
import { EL_ENDS, LEG_ROWS, STAIRS, STATION, TRAIN, trainAt } from './layout';
import type { Prints } from './prints';
import type { Pieces } from './props';
import { Heap, type Sculpt, sculpt, shade, skin } from './sculpt';

/** The elevated railway over West Avenue: old riveted steel, painted green so often that the edges have gone soft. */
const PAINT = skin('#3a4d43', 0.42, 0.25), DARK = shade(PAINT, 0.65), RAIL = skin('#8d8f90', 0.22, 0.95), TIE = skin('#2b211a', 0.8), RUST = skin('#4a2c1d', 0.7, 0.3), STONE = skin('#6b665e', 0.85), WINDOW = { c: [1, 1, 1] as const, r: 0.1, m: 0, g: 1.5 };

/** A row of rivet heads along a line, four small faces each. `out` is where they point. */
function rivets(s: Sculpt, from: readonly [number, number, number], to: readonly [number, number, number], out: readonly [number, number, number], step = 0.3) {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]), n = Math.max(1, Math.round(l / step)), d = [(to[0] - from[0]) / l, (to[1] - from[1]) / l, (to[2] - from[2]) / l], u = [out[1] * d[2] - out[2] * d[1], out[2] * d[0] - out[0] * d[2], out[0] * d[1] - out[1] * d[0]], a = 0.021, P: number[] = [], N: number[] = [], I: number[] = [];
  for (let i = 0; i < n; i++) { const c = [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * ((i + 0.5) / n)), f = P.length / 3; for (const [x, y] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { P.push(...c.map((v, k) => v + (d[k] * x + u[k] * y) * a)); N.push(...[0, 1, 2].map((k) => d[k] * x + u[k] * y + out[k] * 0.5)); } P.push(...c.map((v, k) => v + out[k] * 0.016)); N.push(...out); I.push(f, f + 1, f + 4, f + 1, f + 2, f + 4, f + 2, f + 3, f + 4, f + 3, f, f + 4); }
  own = true; s.raw(P, N, I); own = false;
}
let mode: 'steel' | 'rivets' = 'steel', own = false;
/** Draws a thing twice: the steel, which throws shadows and is mirrored, and its rivets, which are only there for whoever stands close. */
function riveted(draw: (s: Sculpt) => void) { const one = (m: typeof mode) => { mode = m; return sculpt((s) => { const raw = s.raw.bind(s); s.raw = (...a) => (own === (m === 'rivets') ? raw(...a) : s); draw(s); }); }; return { steel: one('steel'), rivets: one('rivets') }; }
/** A girder of plate and angle iron along z: web, flanges, stiffeners, rivets. */
function girder(s: Sculpt, x: number, y0: number, y1: number, z0: number, z1: number, o: { stiff?: number; rivet?: boolean } = {}) {
  const l = z1 - z0, zm = (z0 + z1) / 2; s.use(PAINT).box(0.028, y1 - y0, l, x, (y0 + y1) / 2, zm, 0).box(0.3, 0.035, l, x, y0 + 0.018, zm, 0.006).box(0.3, 0.035, l, x, y1 - 0.018, zm, 0.006).box(0.13, 0.09, l, x, y0 + 0.08, zm, 0.02).box(0.13, 0.09, l, x, y1 - 0.08, zm, 0.02);
  const n = Math.round(l / (o.stiff ?? 1.5)); for (let i = 1; i < n; i++) s.box(0.16, y1 - y0 - 0.1, 0.035, x, (y0 + y1) / 2, z0 + (i / n) * l, 0);
  if (o.rivet) for (const k of [-1, 1]) { rivets(s, [x + k * 0.066, y0 + 0.08, z0], [x + k * 0.066, y0 + 0.08, z1], [k, 0, 0], 0.34); rivets(s, [x + k * 0.066, y1 - 0.08, z0], [x + k * 0.066, y1 - 0.08, z1], [k, 0, 0], 0.34); }
  for (const k of o.rivet ? [-0.1, 0.1] : []) rivets(s, [x + k, y0, z0], [x + k, y0, z1], [0, -1, 0], 0.34);
}
/** One leg: two channels laced together with crossed bars, on a stone foot, spreading under the girder. */
const leg = () => riveted((s) => {
  const y0 = KERB, y1 = EL.under; s.use(STONE).box(0.72, 0.36, 0.72, 0, y0 + 0.17, 0, 0.05).use(PAINT).box(0.58, 0.05, 0.58, 0, y0 + 0.37, 0, 0.012);
  for (const k of [-1, 1]) { s.box(0.05, y1 - y0 - 0.38, 0.36, k * 0.18, (y0 + 0.38 + y1) / 2, 0, 0.008); for (const z of [-1, 1]) { s.box(0.1, y1 - y0 - 0.38, 0.03, k * 0.15, (y0 + 0.38 + y1) / 2, z * 0.17, 0.005); rivets(s, [k * 0.15, y0 + 0.6, z * 0.186], [k * 0.15, y1 - 0.2, z * 0.186], [0, 0, z], 0.26); } rivets(s, [k * 0.206, y0 + 0.6, 0.13], [k * 0.206, y1 - 0.2, 0.13], [k, 0, 0], 0.26); rivets(s, [k * 0.206, y0 + 0.6, -0.13], [k * 0.206, y1 - 0.2, -0.13], [k, 0, 0], 0.26); }
  const n = 11, h = (y1 - y0 - 1) / n; for (let i = 0; i < n; i++) for (const z of [-0.18, 0.18]) for (const d of [-1, 1]) s.at(0, y0 + 0.75 + (i + 0.5) * h, z, (q) => q.box(0.045, h * 1.08, 0.012, 0, 0, d * 0.007, 0), { z: d * 0.52 });
  s.box(0.46, 0.5, 0.4, 0, y0 + 0.62, 0, 0.012).box(0.5, 0.06, 0.46, 0, y1 - 0.62, 0, 0.01);
});
/** The beam across the avenue, with curved knees to the legs. */
const cross = () => riveted((s) => {
  s.at(0, 0, 0, (q) => girder(q, 0, EL.under, EL.under + 0.98, -EL.legs - 0.25, EL.legs + 0.25, { stiff: 1.35, rivet: true }), { y: Math.PI / 2 });
  for (const k of [-1, 1]) { const o: [number, number][] = [[0, 0]]; for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); o.push([1.75 - Math.sin(a) * 1.75 + 0.0001 * i, -1.75 + Math.cos(a) * 1.75 - 0.0001 * i]); } const pts = o.slice(1).map(([x, y]) => [x, y] as const); s.at(k * (EL.legs - 0.18), EL.under, 0, (q) => q.use(PAINT).slab([[0, 0], ...pts.slice().reverse().map(([x, y]) => [x, y] as [number, number])].filter((_, i, a) => i === 0 || Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]) > 0.01) as [number, number][], 0.03), { y: k > 0 ? Math.PI : 0 }); }
});
/** Everything between two rows of legs, from the crossbeams up to the rails. */
const bay = (len: number, open: boolean) => riveted((s) => {
  for (const k of [-1, 1]) girder(s, k * 4.45, EL.under + 0.16, EL.deck, 0, len, { rivet: true, stiff: 1.6 }); for (const t of [-1, 1]) for (const o of [-0.74, 0.74]) girder(s, t * TRAIN.track + o, EL.under + 0.62, EL.deck - 0.06, 0, len, { stiff: 3.2 });
  const n = Math.max(2, Math.round(len / 5)); for (let i = 0; i < n; i++) { const z0 = (i / n) * len, z1 = ((i + 1) / n) * len; s.use(DARK).tube([[-4.4, EL.under + 0.55, z0], [4.4, EL.under + 0.55, z1]], 0.045, 4, false).tube([[4.4, EL.under + 0.55, z0], [-4.4, EL.under + 0.55, z1]], 0.045, 4, false); if (i) s.use(PAINT).box(8.8, 0.3, 0.05, 0, EL.under + 0.85, z0, 0.006); }
  // Sleepers with a hand's breadth of night between them: this is what cuts the light into stripes.
  const m = Math.round(len / 0.56); for (let i = 0; i < m; i++) for (const t of [-1, 1]) s.use(shade(TIE, 0.8 + ((i * 7 + (t > 0 ? 3 : 0)) % 5) * 0.12)).box(i % 6 ? 2.5 : 3.0, 0.19, 0.235, t * (TRAIN.track + (i % 6 ? 0 : 0.25)), EL.deck + 0.09, ((i + 0.5) / m) * len, 0);
  for (const t of [-1, 1]) { for (const o of [-0.72, 0.72]) s.use(RUST).box(0.13, 0.03, len, t * TRAIN.track + o, EL.deck + 0.2, len / 2, 0).box(0.03, 0.12, len, t * TRAIN.track + o, EL.deck + 0.26, len / 2, 0).use(RAIL).box(0.068, 0.04, len, t * TRAIN.track + o, EL.deck + 0.33, len / 2, 0.012); s.use(WOOD_BOARD).box(0.2, 0.03, len, t * (TRAIN.track - 1.25), EL.deck + 0.5, len / 2, 0.005).use(RAIL).box(0.07, 0.09, len, t * (TRAIN.track - 1.25), EL.deck + 0.36, len / 2, 0.01); }
  if (!open) for (const k of [-1, 1]) { s.use(TIE).box(0.62, 0.05, len, k * 4.32, EL.deck + 0.2, len / 2, 0.01).use(PAINT); const p = Math.max(2, Math.round(len / 2.4)); for (let i = 0; i < p; i++) s.box(0.05, 1.05, 0.05, k * 4.68, EL.deck + 0.68, ((i + 0.5) / p) * len, 0.008); for (const y of [0.55, 0.88, 1.2]) s.tube([[k * 4.68, EL.deck + y, 0], [k * 4.68, EL.deck + y, len]], 0.022, 5, false); }
});
const WOOD_BOARD = skin('#4b4236', 0.75);

const station = (at: Prints['at'], len: number) => sculpt((s) => {
  const floor = EL.deck + 1.1;
  for (const k of [-1, 1]) {
    s.use(TIE).box(2.75, 0.14, len, k * 5.3, floor - 0.07, len / 2, 0.02).use(skin('#b58a1e', 0.6)).box(0.3, 0.012, len, k * 4.1, floor + 0.004, len / 2, 0).use(PAINT); for (const x of [4.6, 6.4]) girder(s, k * x, floor - 0.6, floor - 0.13, 0, len, { stiff: 2.2 });
    // Canopy on thin columns with brackets, lamps hanging in a row.
    const n = Math.round(len / 5.4); for (let i = 0; i <= n; i++) { const z = 0.4 + (i / n) * (len - 0.8); s.use(PAINT).box(0.12, 3.1, 0.12, k * 6.2, floor + 1.55, z, 0.02).tube([[k * 6.2, floor + 2.35, z], [k * 5.75, floor + 2.75, z], [k * 5.05, floor + 2.96, z]], 0.028, 5); if (i < n) { const zz = z + (len - 0.8) / n / 2; s.use(PAINT).tube([[k * 5.2, floor + 3, zz], [k * 5.2, floor + 2.75, zz]], 0.01, 4).lathe([[0, 0], [0, 0]], 3); s.at(k * 5.2, floor + 2.62, zz, (q) => q.use(PAINT).lathe([[0.19, 0], [0.05, 0.12], [0, 0.13]], 10).use(skin('#ffdba6', 0.4, 0, 9)).ball(0.07, 0.01, 8)); } }
    s.use(shade(PAINT, 0.8)).slab([[k > 0 ? 4.0 : -7.0, floor + 2.98], [k > 0 ? 7.0 : -4.0, floor + (k > 0 ? 3.2 : 2.98)], [k > 0 ? 7.0 : -4.0, floor + (k > 0 ? 3.26 : 3.04)], [k > 0 ? 4.0 : -7.0, floor + (k > 0 ? 3.04 : 3.26)]].map(([x, y]) => [x, y] as [number, number]), 0.01); // gable
    s.at(k * 5.5, floor + 3.12, len / 2, (q) => q.box(3.05, 0.07, len + 0.8, 0, 0, 0, 0.015), { z: k * 0.075 }); s.box(0.05, 0.26, len + 0.8, k * 3.98, floor + 2.94, len / 2, 0.01);
    // Back wall: panels below, warm windows above, the name of the stop twice.
    const p = Math.round(len / 2.2), house = (i: number) => i > p * 0.28 && i < p * 0.72; for (let i = 0; i < p; i++) { const z = ((i + 0.5) / p) * len, w = len / p; s.use(PAINT).box(0.06, 1.05, w - 0.05, k * 6.68, floor + 0.55, z, 0.012); if (house(i)) { s.box(0.08, 2.05, 0.1, k * 6.68, floor + 2.0, z - w / 2, 0.012); s.at(k * 6.67, floor + 1.95, z, (q) => q.use(WINDOW).print(w - 0.22, 1.55, at.warm, 0, 0, 0.02).use(PAINT).box(0.035, 1.6, 0.03, 0, 0, 0.03, 0.004).box(w - 0.2, 0.035, 0.03, 0, 0.18, 0.03, 0.004), { y: (k * Math.PI) / 2 }).at(k * 6.66, floor + 1.95, z, (q) => q.use(WINDOW).print(w - 0.22, 1.55, at.warm), { y: (-k * Math.PI) / 2 }); } else s.tube([[k * 6.68, floor + 1.25, z - w / 2], [k * 6.68, floor + 1.25, z + w / 2]], 0.03, 5, false); }
    for (const f of [0.16, 0.84]) for (const y of [0, Math.PI]) s.at(k * 6.6, floor + 2.0, len * f, (q) => q.use({ c: [1, 1, 1], r: 0.3, m: 0, g: 0.9 }).print(3.3, 0.52, at.station, 0, 0, 0.05), { y: Math.PI / 2 + y });
  }
});
/** Steep iron stairs along the kerb with a roof, and a short bridge to the platform. Built for the east side, going down towards +z. */
const stairs = (at: Prints['at'], run: number) => sculpt((s) => {
  const floor = EL.deck + 1.1, n = 42, rise = (floor - KERB) / n, w = 1.05; for (let i = 0; i < n; i++) { const y = floor - (i + 1) * rise, z = ((i + 0.5) / n) * run; s.use(DARK).box(w, 0.035, run / n + 0.03, 0, y + rise, z, 0.006); }
  for (const x of [-w / 2 - 0.03, w / 2 + 0.03]) { const a = (y: number) => [[x, floor + y, 0], [x, KERB + y, run]] as [number, number, number][]; s.use(PAINT); for (const [y, r] of [[-0.1, 0.09], [0.95, 0.035], [0.5, 0.02]] as const) s.tube(a(y), r, 6); const m = 11; for (let i = 0; i <= m; i++) { const t = i / m, y = floor + (KERB - floor) * t; s.box(0.045, i % 3 ? 1.0 : 2.45, 0.045, x, y + (i % 3 ? 0.48 : 1.2), t * run, 0.006); } }
  s.at(0, (floor + KERB) / 2 + 2.5, run / 2, (q) => q.use(shade(PAINT, 0.8)).box(w + 0.5, 0.06, Math.hypot(run, floor - KERB) + 0.3, 0, 0, 0, 0.012), { x: Math.atan2(floor - KERB, run) });
  for (const z of [run * 0.34, run * 0.68]) { const y = floor + (KERB - floor) * (z / run); s.use(PAINT).box(0.16, y - KERB, 0.16, 0.42, (y + KERB) / 2 - 0.1, z, 0.02).box(0.16, y - KERB, 0.16, -0.42, (y + KERB) / 2 - 0.1, z, 0.02); }
  s.use(TIE).box(4.6, 0.12, 1.5, -1.8, floor - 0.06, -0.72, 0.02).use(PAINT); for (const z of [-1.44, 0]) for (const y of [0.55, 1.0]) s.tube([[-4, floor + y, z], [z ? 0.55 : -0.6, floor + y, z]], 0.03, 5); s.tube([[0.56, floor + 1, -1.44], [0.56, floor + 1, 0]], 0.03, 5).box(4.6, 0.07, 1.8, -1.8, floor + 2.62, -0.72, 0.015); for (const [x, z] of [[0.5, -1.4], [0.5, 0], [-3, -1.4]]) s.box(0.08, 2.6, 0.08, x, floor + 1.3, z, 0.01);
  // The sign over the lowest step, and the lamp that says the entrance is open.
  s.at(0, KERB + 2.52, run + 0.12, (q) => q.use(PAINT).box(1.9, 0.42, 0.1, 0, 0, 0, 0.012).use({ c: [1, 1, 1], r: 0.35, m: 0, g: 1.3 }).print(1.8, 0.33, at.stairs, 0, 0, 0.056)); for (const x of [-0.72, 0.72]) s.at(x, KERB, run + 0.12, (q) => q.use(PAINT).rod(0.045, 0, 2.6, 8).use(skin('#36d67a', 0.4, 0, 3.4)).ball(0.13, 2.74, 12));
});

/** One car: stainless steel with ribs, a row of lit windows, doors, and what hangs below. */
const car = (at: Prints['at'], first: boolean, last: boolean) => sculpt((s) => {
  const L = TRAIN.car, S = skin('#8f9496', 0.3, 0.9, 0, 2), o: [number, number][] = [[-1.42, 0.4], [1.42, 0.4], [1.45, 0.6], [1.45, 2.75], [1.36, 3.1], [1.05, 3.36], [0.55, 3.47], [-0.55, 3.47], [-1.05, 3.36], [-1.36, 3.1], [-1.45, 2.75], [-1.45, 0.6]]; s.use(S).slab(o, L, 0.05).use(skin('#1b1c1e', 0.7, 0.3)).box(2.3, 0.4, L * 0.62, 0, 0.22, 0, 0.05);
  for (const z of [-1, 1]) for (const a of [-1, 1]) { const zz = z * L * 0.36 + a * 0.95; for (const x of [-0.72, 0.72]) s.at(x, 0, zz, (q) => q.lathe([[0, -0.06], [0.4, -0.06], [0.4, 0.06], [0, 0.06]], 14), { z: Math.PI / 2 }); s.box(1.9, 0.24, 0.5, 0, 0.14, zz, 0.04); }
  for (const k of [-1, 1]) s.at(k * 1.462, 0, 0, (q) => {
    for (let y = 0; y < 7; y++) q.use(S).box(L - 0.3, 0.02, 0.018, 0, 0.72 + y * 0.075, 0, 0.004); q.use(skin('#31486b', 0.35, 0.3)).box(L - 0.2, 0.09, 0.012, 0, 1.36, 0, 0.002);
    for (let i = 0; i < 4; i++) { const x = -L / 2 + 1.0 + i * ((L - 2) / 3) * 1; const a = i / 3; q.use({ c: [1, 1, 1], r: 0.08, m: 0, g: 1.9 }); if (i < 3) { const w = (L - 2) / 3 - 1.7, c = at.seats, t = i * 0.3, span = 0.34; q.print(w, 0.95, [c[0] + (c[2] - c[0]) * t, c[1], c[0] + (c[2] - c[0]) * (t + span), c[3]], x + (L - 2) / 6, 2.02, 0.004); q.use(shade(S, 0.5)); for (const j of [0, 0.5, 1]) q.box(0.05, 1.0, 0.03, x + (L - 2) / 6 - w / 2 + j * w, 2.02, 0.004, 0.006); } void a;
      q.use(shade(S, 0.75)).box(1.28, 2.2, 0.025, x, 1.62, 0, 0.012); for (const d of [-0.31, 0.31]) q.use({ c: [1, 1, 1], r: 0.08, m: 0, g: 1.9 }).print(0.42, 0.95, [at.warm[0], at.warm[1], at.warm[2], at.warm[3]], x + d, 2.02, 0.016); q.use(skin('#0c0c0d', 0.6)).box(0.016, 2.15, 0.032, x, 1.6, 0, 0); }
  }, { y: (k * Math.PI) / 2 });
  for (const [end, on, sign] of [[-1, first, 'uptown'], [1, last, 'downtown']] as const) s.at(0, 0, end * (L / 2 + 0.004), (q) => { q.use(shade(S, 0.6)).box(0.86, 2.15, 0.05, 0, 1.6, 0, 0.02); if (!on) return; for (const x of [-0.92, 0, 0.92]) q.use({ c: [0.6, 0.7, 0.75], r: 0.06, m: 0, g: 0.6 }).print(x ? 0.62 : 0.5, 0.75, at.warm, x, 2.15, 0.03); q.use({ c: [1, 1, 1], r: 0.3, m: 0, g: 2.4 }).print(1.5, 0.24, at[sign], 0, 2.86, 0.03); for (const x of [-1.05, 1.05]) q.use(skin('#fff1d6', 0.2, 0, 16)).at(x, 0.98, 0.02, (h) => h.rod(0.095, 0, 0.03, 12), { x: Math.PI / 2 }).use(skin('#ff1a10', 0.2, 0, 5)).at(x, 3.02, 0.02, (h) => h.rod(0.05, 0, 0.03, 10), { x: Math.PI / 2 }); }, { y: end < 0 ? Math.PI : 0 });
});

export interface Rail { object: THREE.Object3D; update: (f: Frame, state: { z: number; on: boolean }) => void }
export function createRail(kit: Kit, pieces: Pieces, material: THREE.Material, prints: Prints, halo: Halo[], bounce: Bounce[]): Rail {
  const x = EL.x, legs = leg(), beam = cross(), cache = new Map<string, ReturnType<typeof bay>>(), rows = [EL_ENDS[0], ...LEG_ROWS, EL_ENDS[1]], both = (s: ReturnType<typeof leg>, px: number, pz: number) => { pieces.put(s.steel, px, 0, pz); pieces.put(s.rivets, px, 0, pz, 0, { fine: true }); };
  for (const z of LEG_ROWS) { both(beam, x, z); for (const k of [-1, 1]) both(legs, x + k * EL.legs, z); }
  // A caged bulb on every other leg, so that the iron overhead is iron and not just darkness.
  const bulb = sculpt((s) => s.use(PAINT).tube([[0, 0.3, 0], [0.24, 0.34, 0], [0.34, 0.22, 0]], 0.018, 5).at(0.34, 0, 0, (q) => q.lathe([[0.15, 0.06], [0.05, 0.16], [0, 0.22]], 9).use(skin('#ffd39a', 0.4, 0, 10)).ball(0.06, 0.05, 8)));
  LEG_ROWS.forEach((z, i) => { const k = i % 2 ? 1 : -1, at = [x + k * (EL.legs - 0.62), 5.05, z] as const; pieces.put(bulb, x + k * (EL.legs - 0.22), 5, z, k > 0 ? Math.PI : 0); kit.lamps.add({ at: [at[0], at[1], at[2]], color: '#ffc27c', power: 95, reach: 15 }); halo.push({ x: at[0], y: at[1], z, size: 1.1, color: new THREE.Color('#ffb060').multiplyScalar(0.45) }); });
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], len = rows[i + 1] - a, open = a + len / 2 > STATION.from && a + len / 2 < STATION.to, key = len.toFixed(2) + open; let b = cache.get(key); if (!b) cache.set(key, (b = bay(len, open))); both(b, x, a);
    // Half of the deck is air; what bounces is the steel between.
    bounce.push({ x, y: (EL.under + EL.deck) / 2, z: a + len / 2, w: EL.width * 0.55, h: 1.2, d: len, color: new THREE.Color(0.05, 0.06, 0.055) });
  }
  pieces.put(station(prints.at, STATION.to - STATION.from), x, 0, STATION.from);
  for (const t of STAIRS) { const s = stairs(prints.at, t.foot - t.top); pieces.put(t.side > 0 ? s : mirrored(s), x + t.side * EL.legs, 0, t.top); kit.lamps.add({ at: [x + t.side * EL.legs, 2.7, t.foot + 0.4], color: '#49e58c', power: 14, reach: 7 }); halo.push({ x: x + t.side * EL.legs, y: 2.9, z: t.foot + 0.12, size: 0.8, color: new THREE.Color('#2fd47a').multiplyScalar(0.5) }); }
  for (let z = STATION.from + 6; z < STATION.to; z += 13) for (const k of [-1, 1]) { kit.lamps.add({ at: [x + k * 5.2, EL.deck + 3.4, z], color: '#ffd29a', power: 70, reach: 12 }); halo.push({ x: x + k * 5.2, y: EL.deck + 3.7, z, size: 1.1, color: new THREE.Color('#ffc07a').multiplyScalar(0.45) }); }
  // The holes in the walls through which the line leaves the map.
  for (const z of EL_ENDS) { const k = Math.sign(z); pieces.put(sculpt((s) => { s.use(skin('#050505', 0.9)).box(EL.width + 0.6, 5.6, 0.1, 0, EL.deck + 2.4, k * 0.1, 0).use(PAINT); for (const e of [-1, 1]) s.box(0.5, 6.2, 0.5, e * (EL.width / 2 + 0.4), EL.deck + 2.5, 0, 0.05); s.box(EL.width + 1.6, 0.7, 0.6, 0, EL.deck + 5.6, 0, 0.06); }), x, 0, z); }

  const heap = new Heap(), step = TRAIN.car + TRAIN.gap; for (let i = 0; i < TRAIN.cars; i++) heap.put(car(prints.at, i === 0, i === TRAIN.cars - 1), 0, 0, (i - (TRAIN.cars - 1) / 2) * step);
  const mesh = new THREE.Mesh(heap.build(), material); mesh.name = 'train'; mesh.layers.enable(LAYER.PROBE); mesh.visible = false;
  // Its windows light the houses and the street below as it goes by.
  const lamps = Array.from({ length: TRAIN.cars * 2 }, (_, i) => ({ light: kit.lamps.add({ at: [x, -30, 0], color: '#ffdcae', power: 0.01, reach: 15 }), dz: (Math.floor(i / 2) - (TRAIN.cars - 1) / 2) * step, side: i % 2 ? 1 : -1 })), spark = kit.lamps.add({ at: [x, -30, 0], color: '#9fc4ff', power: 0.01, reach: 18 }); let was = false;
  return { object: mesh, update(f, state) {
    const t = trainAt(f.t); state.z = t.z; state.on = t.on; mesh.visible = t.on && Math.abs(f.eye.x - x) < 190; mesh.position.set(x - t.dir * TRAIN.track, EL.deck + 0.42, t.z);
    if (t.on !== was) { for (const l of lamps) kit.lamps.power(l.light, t.on ? 85 : 0.01); was = t.on; if (!t.on) for (const l of [...lamps.map((k) => k.light), spark]) l.position.y = -30; }
    if (!t.on) return;
    for (const l of lamps) { const z = t.z + l.dz; l.light.position.set(mesh.position.x + l.side * 2.5, z < EL_ENDS[0] || z > EL_ENDS[1] ? -30 : EL.deck + 2.3, z); }
    // Now and then the shoe jumps off the third rail.
    const blink = Math.sin(f.t * 1.7) * Math.sin(f.t * 0.53 + 1) > 0.72 && Math.sin(f.t * 61) > 0.1; kit.lamps.power(spark, blink ? 420 : 0.01); spark.position.set(mesh.position.x + t.dir * 1.3, EL.deck + 0.3, t.z - t.dir * 20);
  } };
}
/** The same thing for the other side of the road: turned over in x, with its faces the right way out again. */
function mirrored(s: ReturnType<typeof sculpt>) { const o = { pos: s.pos.slice(), nor: s.nor.slice(), col: s.col, srf: s.srf, uv: s.uv.slice(), idx: s.idx.slice() }; for (let i = 0; i < o.pos.length; i += 3) { o.pos[i] *= -1; o.nor[i] *= -1; } for (let i = 0; i < o.idx.length; i += 3) [o.idx[i + 1], o.idx[i + 2]] = [o.idx[i + 2], o.idx[i + 1]]; 
  // Printed faces would read backwards: swap left and right of every printed quad.
  for (let i = 0; i + 7 < o.uv.length; i += 2) if (o.uv[i] > 0.01 && o.uv[i + 1] === o.uv[i + 3] && o.uv[i] !== o.uv[i + 2] && o.uv[i] === o.uv[i + 4]) { for (const k of [0, 4]) [o.uv[i + k], o.uv[i + k + 2]] = [o.uv[i + k + 2], o.uv[i + k]]; i += 6; }
  return o; }
