import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import type { Bounce, Kit } from '../../core/types';
import { KERB, PLAZA } from '../plan';
import type { Halo } from './air';
import { bench, oldLamp, SKINS } from './furniture';
import type { Prints } from './prints';
import type { Pieces } from './props';
import { curve, type Sculpt, sculpt, shade, skin, type V3 } from './sculpt';
import type { Trees } from './trees';

/** The Square: a broad flight of red glass steps that looks south down the avenues, trees in stone tubs, a kiosk that never closes. */
const K = PLAZA.kerb, CX = (K.x0 + K.x1) / 2;
export const STEPS = { x: CX, front: 56, back: 38, width: 23, rows: 18, rise: 0.27 };
const { IRON, STEEL, WOOD, BLACK } = SKINS, STONE = skin('#7d776e', 0.55), RED = (g: number) => skin('#ff1512', 0.12, 0, g);

/** A sheet of red glass whose own light fades from the first two corners to the last two. */
function pane(s: Sculpt, [a, b, c, d]: V3[], from: number, to: number) { s.use({ c: [1, 0.012, 0.008], r: 0.08, m: 0, g: from }).quad(a, b, c, d); const n = s.srf.length; for (const k of [n - 6, n - 2]) s.srf[k] = Math.sqrt(to / 24); }
const steps = (at: Prints['at']) => sculpt((s) => {
  const { rows, rise, width } = STEPS, run = (STEPS.front - STEPS.back) / rows, high = rows * rise;
  for (let i = 0; i < rows; i++) {
    const y = (i + 1) * rise, z = -(i + 0.5) * run, w = width - i * 0.32, dim = 1 - (i / rows) * 0.35;
    // Panes with thin steel between them, brightest at the nosing where the lamps sit.
    const n = 9; for (let k = 0; k < n; k++) { const x = ((k + 0.5) / n - 0.5) * w, g = dim * (0.78 + 0.22 * Math.sin(k * 2.3 + i * 1.7)), h = w / n / 2 - 0.018, z0 = z - run / 2, z1 = z + run / 2 - 0.02; pane(s, [[x - h, y, z1], [x + h, y, z1], [x - h, y, z0], [x + h, y, z0]], 0.5 * g, 0.05 * g); pane(s, [[x - h, y - rise, z1], [x + h, y - rise, z1], [x - h, y - 0.03, z1], [x + h, y - 0.03, z1]], 0.1 * g, 1.7 * g); }
    s.use(RED(4 * dim)).box(w, 0.016, 0.03, 0, y - 0.006, z + run / 2 - 0.02, 0).use(shade(IRON, 0.8)).box(w + 0.1, rise * 0.9, run, 0, y - rise * 0.55 - 0.03, z - 0.03, 0);
  }
  for (const k of [-1, 1]) { const p = (t: number, y: number): V3 => [k * (width / 2 + 0.12 - (t * rows * 0.32) / 2), t * high + y, -t * (STEPS.front - STEPS.back)]; s.use(STEEL).tube([p(0, 1.0), p(1, 1.05)], 0.032, 7).tube([p(0, 0.1), p(1, 0.1)], 0.05, 6); for (let i = 0; i <= 9; i++) { const t = i / 9; s.tube([p(t, 0), p(t, 1.02)], 0.02, 6); } }
  // Behind and under them: the counters where tonight's seats are sold.
  const back = -(STEPS.front - STEPS.back) - 0.1, w = width - rows * 0.32; s.use(skin('#2a2d30', 0.4, 0.5)).box(w + 0.4, high + 0.2, 0.3, 0, high / 2, back, 0.03); s.at(0, 0, back - 0.17, (q) => {
    q.use({ c: [1, 1, 1], r: 0.3, m: 0, g: 2.6 }).print(8.6, 1.25, at.tickets, 0, high - 1.0); for (let i = 0; i < 5; i++) q.use({ c: [1, 1, 1], r: 0.1, m: 0, g: 1.7 }).print(2.7, 1.15, at.counter, (i - 2) * 3.1, 1.75).use(STEEL).box(2.9, 0.06, 0.4, (i - 2) * 3.1, 1.1, 0.18, 0.012).box(0.12, 2.5, 0.12, (i - 2.5) * 3.1, 1.25, 0.05, 0.02); q.box(16, 0.1, 1.6, 0, 2.62, 0.7, 0.03);
  }, { y: Math.PI });
  s.use(STEEL).tube([[-w / 2, high + 1.05, back + 0.2], [w / 2, high + 1.05, back + 0.2]], 0.03, 6); for (let i = 0; i <= 12; i++) s.tube([[(i / 12 - 0.5) * w, high, back + 0.2], [(i / 12 - 0.5) * w, high + 1.05, back + 0.2]], 0.018, 5);
});
const tub = () => sculpt((s) => { s.use(STONE).lathe([[1.38, 0], [1.38, 0.1], [1.5, 0.16], [1.55, 0.5], [1.53, 0.56], [1.28, 0.56], [1.24, 0.48], [0, 0.5]], 28, { crease: 0.5 }).use(skin('#1b140e', 0.9)).lathe([[1.24, 0.47], [0.5, 0.52], [0, 0.55]], 14).use(skin('#ffcf92', 0.4, 0, 3.2)).lathe([[1.4, 0.1], [1.47, 0.135]], 28).use(WOOD); for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; if (i % 10 > 7) continue; s.at(Math.sin(a) * 1.44, 0.6, Math.cos(a) * 1.44, (q) => q.box(0.19, 0.045, 0.42, 0, 0, 0, 0.01), { y: a }); } });
const kiosk = (at: Prints['at']) => sculpt((s) => {
  const G = skin('#143026', 0.36, 0.2), w = 4.2, d = 2.8; s.use(STONE).box(w + 0.2, 0.14, d + 0.2, 0, 0.07, 0, 0.03).use(G).box(w, 0.95, d, 0, 0.6, 0, 0.03); for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(0.16, 2.7, 0.16, x * (w / 2 - 0.08), 1.45, z * (d / 2 - 0.08), 0.025);
  s.box(w + 0.15, 0.34, d + 0.15, 0, 2.66, 0, 0.03).use(shade(G, 0.75)).box(w + 1.3, 0.09, d + 1.3, 0, 2.88, 0, 0.03).lathe([[2.7, 2.92], [1.2, 3.35], [0.35, 3.62], [0.3, 3.8], [0, 3.95]], 4, { crease: 0.3 }).use(IRON).ball(0.09, 4.0, 10);
  for (const [y, ww, dd] of [[0, w, d], [Math.PI, w, d], [Math.PI / 2, d, w], [-Math.PI / 2, d, w]] as const) s.at(0, 0, 0, (q) => { q.use({ c: [1, 1, 1], r: 0.12, m: 0, g: 1.55 }).print(ww - 0.4, 1.32, at.counter, 0, 1.76, dd / 2 - 0.16).use({ c: [0.95, 0.95, 0.95], r: 0.4, m: 0, g: 0.75 }).print(ww * 0.86, 0.29, at.kiosk, 0, 2.66, dd / 2 + 0.082).use(STEEL).box(ww + 0.1, 0.05, 0.45, 0, 1.1, dd / 2 + 0.1, 0.012); for (const [k, c] of ['#b5342b', '#e6d6b0', '#2d5f8f', '#d9a02b', '#efeae0', '#7e2f4e'].entries()) if (ww > 3) q.use(skin(c, 0.6)).at((k - 2.5) * 0.52, 1.17, dd / 2 + 0.14, (r) => r.box(0.32, 0.09, 0.24, 0, 0, 0, 0.008)); }, { y });
});
const clock = (at: Prints['at']) => sculpt((s) => {
  s.use(IRON).lathe([[0.42, 0], [0.42, 0.08], [0.34, 0.14], [0.3, 0.5], [0.33, 0.56], [0.22, 0.72], [0.16, 1.1], [0.18, 1.16], [0.12, 1.24], [0.1, 3.2], [0.16, 3.28], [0.22, 3.36], [0.14, 3.44]], 16, { crease: 0.6 }); s.at(0, 3.98, 0, (q) => { q.use(IRON).at(0, 0, 0, (r) => r.lathe([[0.4, -0.17], [0.56, -0.19], [0.58, -0.13], [0.55, 0], [0.58, 0.13], [0.56, 0.19], [0.4, 0.17]], 28, { crease: 0.5 }), { x: Math.PI / 2 }); for (const y of [0, Math.PI]) q.at(0, 0, 0, (r) => { r.use({ c: [1, 0.93, 0.78], r: 0.3, m: 0, g: 1.9 }).at(0, 0, 0.16, (f) => f.lathe([[0.5, 0], [0, 0.012]], 28, { crease: 3 }), { x: Math.PI / 2 }).use(BLACK); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; r.at(Math.sin(a) * 0.42, Math.cos(a) * 0.42, 0.176, (f) => f.box(i % 3 ? 0.014 : 0.028, 0.08, 0.004, 0, 0, 0, 0), { z: -a }); } for (const [a, l, w] of [[-0.55, 0.26, 0.032], [1.15, 0.38, 0.02]]) r.at(0, 0, 0.18, (f) => f.box(w, l, 0.004, 0, l / 2 - 0.03, 0, 0), { z: a }); }, { y }); }); s.use(IRON).lathe([[0.2, 4.54], [0.1, 4.62], [0.05, 4.76], [0.07, 4.82], [0, 5.02]], 12); void at;
});
/** A small table and its chairs, moved about by whoever sat there last. */
const seats = (seed: number) => sculpt((s) => { const r = rng(seed), F = skin('#a01c17', 0.32, 0.3); s.use(F).lathe([[0, 0.71], [0.3, 0.71], [0.31, 0.725], [0.3, 0.735], [0, 0.735]], 18).rod(0.018, 0.02, 0.71, 6); for (let i = 0; i < 3; i++) { const a = i * 2.1; s.tube([[0, 0.3, 0], [Math.sin(a) * 0.26, 0.01, Math.cos(a) * 0.26]], 0.012, 5); } for (let i = 0; i < 3; i++) { const a = i * 2.1 + r.range(-0.4, 0.4), d = r.range(0.6, 0.85); s.at(Math.sin(a) * d, 0, Math.cos(a) * d, (q) => { q.use(F); for (let k = 0; k < 5; k++) q.box(0.38, 0.014, 0.055, 0, 0.45, -0.15 + k * 0.075, 0.004); for (let k = 0; k < 2; k++) q.box(0.38, 0.06, 0.014, 0, 0.68 + k * 0.12, 0.23 + k * 0.02, 0.004); for (const x of [-0.18, 0.18]) q.tube([[x, 0, -0.2], [x, 0.44, 0.12]], 0.011, 5).tube([[x, 0, 0.26], [x, 0.44, -0.14]], 0.011, 5).tube([[x, 0.42, 0.14], [x, 0.84, 0.27]], 0.011, 5); }, { y: a + r.range(-0.5, 0.5) }); } });

export function createPlaza(kit: Kit, pieces: Pieces, trees: Trees, prints: Prints, halo: Halo[], bounce: Bounce[]) {
  const r = rng(212), y = KERB, warm = '#ffc88c'; pieces.put(steps(prints.at), STEPS.x, y, STEPS.front);
  for (let i = 0; i < 6; i++) bounce.push({ x: STEPS.x, y: y + ((i + 0.5) / 6) * STEPS.rows * STEPS.rise, z: STEPS.front - ((i + 0.5) / 6) * (STEPS.front - STEPS.back), w: STEPS.width - i, h: 1, d: 3, color: new THREE.Color(0.2, 0.02, 0.02), emissive: new THREE.Color(1.5, 0.04, 0.03) });
  for (const [x, z] of [[-7, 58.6], [0, 58.9], [7, 58.6], [-13.4, 50], [13.4, 50]]) kit.lamps.add({ at: [STEPS.x + x, 1.5, z], color: '#ff2018', power: 46, reach: 14 }); for (const x of [-5, 5]) kit.lamps.add({ at: [STEPS.x + x, 3, STEPS.back - 2.6], color: '#fff0d6', power: 90, reach: 13 });
  const t = tub(); for (const x of [-33, 33]) for (const z of [27, 45, 63, 81, 98]) { pieces.put(t, CX + x, y, z, r.range(0, 6)); trees.put(pieces, CX + x, y + 0.5, z, r.int(1, 1e6), 0.86); kit.lamps.add({ at: [CX + x - Math.sign(x) * 2.2, 0.75, z], color: warm, power: 9, reach: 6 }); }
  const lamp = oldLamp('#ffd6a0', 11, true); for (const x of [-21, 21]) for (const z of [18, 36, 54, 72, 92]) { const yaw = r.pick([0, 0]) + Math.PI / 2; pieces.put(lamp, CX + x, y, z, yaw); for (const k of [-1, 1]) { kit.lamps.add({ at: [CX + x + k * 1.25, y + 4.95, z], color: '#ffcf96', power: 120, reach: 15 }); halo.push({ x: CX + x + k * 1.25, y: y + 5.0, z, size: 1.5, color: new THREE.Color('#ffb978').multiplyScalar(0.6) }); } }
  pieces.put(kiosk(prints.at), CX - 26, y, 88, 0.35); for (const [x, z] of [[0, 2.4], [0, -2.4], [3, 0], [-3, 0]]) kit.lamps.add({ at: [CX - 26 + x, 2.5, 88 + z], color: '#ffcf90', power: 42, reach: 9 }); pieces.put(clock(prints.at), CX - 38.5, y, 103, -0.5); kit.lamps.add({ at: [CX - 38.5, 3.2, 104.4], color: '#ffe6bc', power: 22, reach: 8 });
  const b = bench(2.2); for (const z of [24, 30, 66, 74, 86]) for (const x of [-27.5, 27.5]) if (x > 0 || z < 80) pieces.put(b, CX + x, y, z, x > 0 ? Math.PI / 2 : -Math.PI / 2, { fine: true });
  const sets = [1, 2, 3, 4].map((k) => seats(k * 91)); for (let i = 0; i < 22; i++) { const x = CX + r.range(-19, 19), z = r.range(66, 100); pieces.put(sets[i % 4], x, y, z, r.range(0, 6), { fine: true }); }
  // Spools of rope lights from the steps to the trees would be too much; a flagpole in the middle is enough.
  pieces.put(sculpt((s) => { s.use(STONE).lathe([[0.9, 0], [0.9, 0.2], [0.7, 0.26], [0.7, 0.42], [0, 0.44]], 20, { crease: 0.5 }).use(STEEL).lathe([[0.11, 0.42], [0.1, 1], [0.045, 15], [0, 15]], 10).ball(0.12, 15.1, 10); const n = 12, m = 5; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const p = (a: number, c: number): V3 => { const u = a / n; return [0.05 + u * 2.5, 14.6 - (c / m) * 1.5 - u * u * 0.55, Math.sin(u * 7 + c * 0.35) * 0.17 * u]; }; s.use(skin(j % 2 ? '#d8d2c4' : '#17335f', 0.75)).quad(p(i, j + 1), p(i + 1, j + 1), p(i, j), p(i + 1, j)); } }), CX, y, 104); void curve;
}
