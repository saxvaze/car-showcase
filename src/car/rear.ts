import { aim, even, mix3, place, range, type Shape, sub, through, twice, unit, type Tag, type V2, type V3 } from './geo';
import { LAMP } from './front';
import { LINE, upper } from './shape';

export const POD: V3 = [0.838, 0.545, 2.95];
export const BULLETS: V3[] = [[0.792, 0.902, 2.985], [0.882, 0.903, 2.985]];
const lens = (kind: number, side: number): Tag => [kind, side, 0, 0];
const END = upper.nu - 1;

/** Rear edge of the body between two rows of the skin. */
const rim = (row: number): V3 => upper(END, row);

export function rearEnd(s: Shape, dark: Shape, lamps: Shape, paint: Shape) {
  /** Profiles here are written with y upwards; along these paths the sweep's own up points down. */
  const down = (p: V2[]) => p.map(([a, b]): V2 => [a, -b]);
  s.both(() => {
    // Upper bar of the grille, with a faint peak in the middle; it runs on past the boot lid to the foot of the lamp stalk.
    const bar = even(through<V3>([[0, 0.664, 3.119], [0.12, 0.6645, 3.113], [0.35, 0.665, 3.102], [0.58, 0.664, 3.086], [0.7, 0.664, 3.068], [0.765, 0.666, 3.04], [0.805, 0.67, 3.0]]), 60), out = (p: V3[]) => (i: number): V3 => { const d = unit(sub(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)])); return i < 1 ? [0, 0, 1] : unit([-d[2], 0, d[0]]); };
    const lid = even(through<V2>([[-0.06, 0.053], [-0.03, 0.051], [-0.007, 0.043], [0.0055, 0.027], [0.0045, 0.0125], [-0.002, 0.008], [0.004, 0.003], [0.0035, -0.016], [-0.002, -0.034], [-0.013, -0.043], [-0.05, -0.043]]), 44) as V2[];
    s.sweep(bar, down(lid), out(bar), { caps: true });
    // Lower bumper: a rounded lip on top, a tall hollow face, rolled under.
    const blade = even(through<V3>([[0, 0.39, 3.118], [0.3, 0.39, 3.113], [0.55, 0.392, 3.098], [0.72, 0.396, 3.07], [0.8, 0.4, 3.04]]), 60);
    const face = even(through<V2>([[-0.09, 0.09], [-0.045, 0.101], [-0.012, 0.1], [0.012, 0.089], [0.014, 0.076], [0.004, 0.064], [-0.003, 0.03], [-0.004, -0.02], [0.001, -0.066], [-0.004, -0.085], [-0.022, -0.1], [-0.07, -0.103], [-0.12, -0.1]]), 48) as V2[];
    s.sweep(blade, down(face), out(blade), { caps: true });

    // Jewelled grille: bent ribs, a wire through their knees and a bead on each.
    const plan = (x: number) => 3.078 - 0.03 * (x / 0.7) ** 2.4, y0 = 0.492, y1 = 0.622, mid = 0.555;
    for (let i = 0; i < 9; i++) {
      const x = i * 0.0815; if (i === 0) continue;
      s.sweep(even(through<V3>([[x, y1, plan(x) - 0.012], [x, 0.59, plan(x) + 0.002], [x, mid, plan(x) + 0.016], [x, 0.52, plan(x) + 0.004], [x, y0, plan(x) - 0.01]]), 14), [[-0.006, -0.0035], [0.003, -0.003], [0.005, 0], [0.003, 0.003], [-0.006, 0.0035]], [0, 0, 1], { scale: (t) => 1.5 - Math.sin(Math.PI * t) * 0.6 });
      for (const [y, k, z] of [[mid, 1, 0.018], [0.603, 0.72, 0.0], [0.508, 0.72, 0.0]]) s.lathe([[0.0092 * k, -0.005], [0.0098 * k, 0.002], [0.008 * k, 0.0088 * k], [0.0042 * k, 0.0128 * k], [0, 0.014 * k]], 12, aim([x, y, plan(x) + z], [0, 0.1, 1]));
    }
    for (const [y, z, w] of [[mid, 0.004, 0.0022], [0.603, -0.012, 0.0016], [0.508, -0.012, 0.0016], [0.58, -0.028, 0.003], [0.53, -0.028, 0.003]]) s.sweep(range(0, 0.7, 24).map((x): V3 => [x, y, plan(x) + z]), [[-0.004, -w], [0.002, -w], [0.0035, 0], [0.002, w], [-0.004, w]], [0, 0, 1]);
  });
  // The rib in the very middle.
  { const p = (y: number, z: number): V3 => [0, y, 3.078 + z]; s.sweep(even(through<V3>([p(0.622, -0.012), p(0.59, 0.002), p(0.555, 0.016), p(0.52, 0.004), p(0.492, -0.01)]), 14), [[-0.006, -0.0035], [0.003, -0.003], [0.005, 0], [0.003, 0.003], [-0.006, 0.0035]], [0, 0, 1], { scale: () => 1.2 }); s.lathe([[0.0092, -0.005], [0.0098, 0.002], [0.008, 0.0088], [0.0042, 0.0128], [0, 0.014]], 12, aim(p(0.555, 0.018), [0, 0.1, 1])); }
  dark.both(() => dark.skin([0.64, 0.56, 0.47].map((y) => range(0, 0.76, 8).map((x): V3 => [x, y, 3.03 - 0.03 * (x / 0.7) ** 2.4])), { tag: [0.01, 0.01, 0.011, 0.35], flip: true }));

  twice([s, lamps], () => {
    // The big round pod.
    const m = aim(POD, [0, 0, 1]);
    s.lathe([[0.1445, -0.004], [0.1495, 0.004], [0.1515, 0.03], [0.1505, 0.062], [0.1465, 0.095], [0.139, 0.124], [0.1295, 0.143], [0.1205, 0.1525], [0.1135, 0.1535], [0.1085, 0.148], [0.1065, 0.138], [0.106, 0.12]], 72, m, { sharp: [1] });
    s.lathe([[0.0705, 0.1], [0.0705, 0.128], [0.0685, 0.1325], [0.0655, 0.131], [0.0645, 0.122]], 48, m);
    // Bright V across the lens.
    for (const k of [-1, 1]) s.sweep([[0, -0.02, 0.146], [0.035 * k, -0.0085, 0.147], [0.07 * k, 0.003, 0.144], [0.104 * k, 0.015, 0.139]].map(([x, y, z]): V3 => [POD[0] + x, POD[1] + y, POD[2] + z]), [[-0.006, -0.006], [0.001, -0.006], [0.005, 0], [0.001, 0.006], [-0.006, 0.006]], [0, 0, 1], { caps: true, sharp: [2], scale: (t) => 1.15 - 0.75 * t });
    // Tapered foot under the pod.
    s.skin([[0.43, 0.075, 0.085, 0], [0.4, 0.071, 0.082, 0], [0.365, 0.06, 0.072, -0.002], [0.33, 0.047, 0.06, -0.006], [0.3, 0.036, 0.048, -0.01], [0.282, 0.028, 0.038, -0.013], [0.275, 0.018, 0.026, -0.014], [0.273, 0, 0, -0.014]].map(([y, a, b, dz]) => range(0, Math.PI * 2, 28).map((g): V3 => [0.838 + Math.cos(g) * a, y, 3.018 + dz + Math.sin(g) * b])), { closedV: true, flip: true });

    // Stalk between pod and bullets.
    const stem = even(through<V3>([[0.8375, 0.895, 2.985], [0.838, 0.845, 2.992], [0.842, 0.785, 3.006], [0.848, 0.73, 3.022], [0.85, 0.69, 3.03]]), 20);
    s.sweep(stem, range(0, 1, 17).map((k): V2 => { const a = k * Math.PI * 2; return [Math.sin(a) * 0.02, Math.cos(a) * 0.0235]; }).reverse(), [0, 0, 1], { scale: (t) => 1 + 0.75 * t * t + 0.35 * Math.max(0, t - 0.75) * 4 });
    for (const [i, b] of BULLETS.entries()) {
      const g = aim(b, [0, 0.03, 1]);
      s.lathe([[0.0, -0.075], [0.024, -0.072], [0.036, -0.05], [0.0405, -0.02], [0.0415, 0.004], [0.0405, 0.014]], 36, g);
      // Knurled ring.
      s.skin(range(0, Math.PI * 2, 96).map((a, k) => { const u = k % 2 ? 0.0372 : 0.0412; return ([[0.0405, 0.012], [u, 0.016], [u - 0.0005, 0.021], [0.0345, 0.0235]] as V2[]).map(([r, h]): V3 => [b[0] + Math.cos(a) * r, b[1] + Math.sin(a) * r, b[2] + h]); }), { closedU: true });
      const P: V2[] = [[0.0355, 0.016], [0.0352, 0.03], [0.0325, 0.048], [0.0265, 0.066], [0.0175, 0.082], [0.0085, 0.0925], [0.0025, 0.0965], [0, 0.097]];
      lamps.lathe(P, 32, g, { tag: lens(LAMP.bullet, 1 + i * 0.1), uv: (a, j) => [(a / 32) * 1, j / 7] });
    }
  });
  lamps.both(() => {
    const m = aim(POD, [0, 0, 1]), ringP: V2[] = [[0.1065, 0.1375], [0.099, 0.1335], [0.088, 0.1265], [0.077, 0.1195], [0.0695, 0.117]];
    lamps.lathe(ringP, 60, m, { tag: lens(LAMP.ring, 1), uv: (a, j) => [a / 60, j / 4] });
    lamps.lathe([[0.066, 0.123], [0.058, 0.1285], [0.04, 0.134], [0.02, 0.1365], [0, 0.137]], 40, m, { tag: lens(LAMP.reverse, 1), uv: (a, j) => { const k = [1, 0.88, 0.6, 0.3, 0][j], g = (a / 40) * Math.PI * 2; return [Math.cos(g) * k, Math.sin(g) * k]; } });
  });

  // The fin's end: painted web between its two flanks, and over the upper half of it the bright cap that comes to a point.
  const web = (t: number, k: number, lift = 0): V3 => { const a = rim(LINE - 0.02 - 3.6 * t), b = rim(LINE + 0.02 + 4.7 * t), p = mix3(a, b, k); return [p[0], p[1], p[2] + lift - 0.012 * 4 * k * (1 - k) * Math.min(1, t * 6)]; };
  paint.both(() => paint.skin(range(0, 1, 26).map((t) => range(0, 1, 6).map((k) => web(t, k))), { tag: [1, 1, 0, 0] }));
  s.both(() => {
    s.skin(range(0, 0.47, 18).map((t) => range(0, 1, 8).map((k) => web(t, k, 0.004 + 0.004 * Math.sin(Math.PI * k)))));
    for (const side of [0, 1]) { const p = range(0, 0.47, 18).map((t) => web(t, side, 0.003)); s.sweep(p, [[-0.012, -0.0035], [0.002, -0.0035], [0.0045, 0], [0.002, 0.0035], [-0.012, 0.0035]], [0, 0, 1], { caps: true, flip: false }); }
  });
  // The body runs forward from the outer bullet as a slim nacelle on the fin's flank, and a smaller one inside.
  const nacelle = (from: V3, b: V3, r: number, squash: number) => { const p = range(0, 1, 26).map((t) => mix3(from, [b[0], b[1], b[2] - 0.03], t)); paint.sweep(p, range(0, 1, 24).slice(0, -1).map((k): V2 => [Math.cos(k * Math.PI * 2) * squash, Math.sin(k * Math.PI * 2)]), [1, 0, 0], { tag: [1, 1, 0, 0], scale: (t) => r * Math.pow(Math.sin((Math.min(1, t * 1.0) * Math.PI) / 2), 0.7) + 0.0008 }); };
  paint.both(() => { nacelle([0.85, 0.915, 2.2], BULLETS[1], 0.0395, 1); nacelle([0.8, 0.92, 2.5], BULLETS[0], 0.0385, 1); });

  // Plate, let into the bumper.
  const w = 0.149, h = 0.082, c = 0.383, ring: V3[] = []; for (const [cx, cy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 5; i++) { const a = ((a0 + i / 5) * Math.PI) / 2; ring.push([cx * (w - 0.014) + Math.cos(a) * 0.014, c + cy * (h - 0.014) + Math.sin(a) * 0.014, 3.123]); }
  ring.push(ring[0]); s.sweep(ring, [[-0.02, -0.007], [0.003, -0.007], [0.0065, 0], [0.003, 0.007], [-0.02, 0.007]], [0, 0, 1], { closed: true });
  dark.box(2 * w - 0.01, 2 * h - 0.01, 0.02, 0.003, place(0, c, 3.111), { tag: [0.01, 0.01, 0.01, 0.6] });
}
