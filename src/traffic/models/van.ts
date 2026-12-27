import type { Form } from './body';
import { Car, cageFor, type Lod } from './build';
import { M } from './model';
import { Curve, inside, plus, unit, type V3 } from './shell';

/** A high-roofed delivery van: a short nose, one quick line from bonnet to roof, and walls to write on. */
export const VAN: Form = {
  axle: 1.72, wheel: 0.35, tyre: 0.225, track: 1.72, arch: 0.405,
  top: [[2.95, 0.94], [2.78, 1.015], [2.6, 1.08], [2.35, 1.155], [2.15, 1.215], [2.05, 1.265], [1.8, 1.54], [1.55, 1.81], [1.36, 2.02], [1.18, 2.17], [0.92, 2.275], [0.55, 2.335], [0, 2.365], [-1, 2.375], [-2.2, 2.36], [-2.8, 2.33], [-3.1, 2.31]],
  crown: [[2.7, 0.06], [2.1, 0.06], [1.5, 0.045], [0.9, 0.05], [0, 0.045], [-2.8, 0.045]],
  bow: [[2.8, 0.16], [2.2, 0.24], [1.6, 0.26], [1.1, 0.12], [0.5, 0.02], [-2.8, -0.02]],
  wide: [[2.8, 0.9], [2.4, 0.965], [1.9, 0.985], [1.2, 0.995], [0, 1.0], [-1.7, 1.0], [-2.4, 0.995], [-2.9, 0.985]],
  belt: [[2.8, 1.06], [2.2, 1.14], [1.6, 1.2], [1.0, 1.235], [0, 1.25], [-2.9, 1.25]],
  low: [[2.9, 0.27], [2.4, 0.22], [1.3, 0.23], [-1.3, 0.24], [-2.4, 0.28], [-2.9, 0.4]],
  flank: [[0, -0.045], [0.05, -0.02], [0.12, -0.006], [0.3, 0], [0.6, 0], [0.85, -0.002], [1, -0.008]],
  cabin: [[0, 0], [0.2, -0.012], [0.5, -0.042], [0.8, -0.082], [1.0, -0.118], [1.3, -0.2]],
  lean: [[2.2, 1.3], [1.4, 1.1], [0.6, 1], [-2.9, 1]], shelf: [[2, 0.008], [0.8, 0.006], [0.3, 0], [-2.9, 0]],
  creases: [{ y: [[2.3, 0.88], [1, 0.91], [-2.8, 0.93]], out: [[2.3, 0], [1.8, 0.008], [-2.6, 0.008], [-2.9, 0]], up: 0.1, down: 0.05 }, { y: [[1.2, 0.46], [-1.2, 0.47]], out: [[1.25, 0], [1.0, 0.012], [-1.0, 0.012], [-1.25, 0]], up: 0.05, down: 0.05 }],
  dents: [{ x: 1.02, y: 1.05, w: 0.07, h: 0.024, deep: 0.018 }],
  front: [[0.2, 2.52], [0.3, 2.6], [0.45, 2.645], [0.65, 2.655], [0.85, 2.64], [0.98, 2.6], [1.08, 2.52], [1.25, 2.38], [1.5, 2.36], [2.6, 2.36]], sweep: [0.22, 0.16],
  rear: [[0.3, -2.78], [0.4, -2.88], [0.5, -2.9], [0.6, -2.885], [0.66, -2.845], [1.2, -2.84], [2.0, -2.815], [2.3, -2.79], [2.5, -2.77]], rearBlur: 0.018, sweepR: [0.015, 0.025],
  round: [[2.7, 0.1], [2.1, 0.07], [1.5, 0.06], [1.0, 0.09], [0.4, 0.12], [-2.8, 0.12]],
  nose: [0.08, 0.2], tail: [0.05, 0.065], tops: [2.05, 2.3], flare: [0.022, 0.014], reach: 0.1,
};

export function van(lod: Lod) {
  const c = new Car(VAN, lod), { b } = c, near = c.near; c.look.skin = { ...c.look.skin!, m: M.Livery };
  // Ribs pressed into the wall, so that it is not one empty board.
  const wall = c.onSide((x, y) => Math.max(inside(0.06, x - 0.28, -2.6 - x, 1.0 - y, y - 1.92)));
  c.cut('panel', wall, { m: M.Livery, deep: 0.011, wall: [M.Livery, 0.85] });
  c.cut('sill', (x, y, z) => Math.max(inside(0.02, y - 0.445, 0.33 - y), Math.abs(x) > 1.72 + 0.6 ? 0.1 : -1, 0.5 - z, -b.dSide(x, y, z) - 0.1, Math.abs(x) - 1.72 < 0 && Math.abs(x) > 1.3 ? -1 : -1), { m: M.Trim, deep: -0.008, wall: [M.Trim, 0.7], lip: [M.Under, 0.4], hem: 0.04 });
  c.glaze({ lift: 0.02, inset: 0.075, front: 2.0, r: 0.05, rear: 0.5, rake: 0.03, posts: [[1.4, -0.55, 0.05]], screen: [2.02, 1.32, 0.07], cap: 1.97 });

  const W = (x: number, z: number) => b.wrap(x, z), hu = new Curve([[0.5, 0.9], [0.8, 0.965], [1.1, 1.03], [1.4, 1.1], [1.7, 1.16]], 0.05), hl = new Curve([[0.5, 0.82], [0.7, 0.765], [0.95, 0.77], [1.2, 0.86], [1.45, 1.03], [1.7, 1.16]], 0.05);
  c.cut('lampF', (x, y, z) => { const w = W(x, z); return inside(0.03, hl.at(w) - y, y - hu.at(w), 0.56 - w, w - 1.46); }, near ? { m: M.Pocket, deep: 0.06, wall: [M.Pocket, 0.5] } : { m: M.Day }, { cover: { m: M.Lens } });
  c.cut('mouth', (x, y, z) => Math.max(inside(0.05, 0.66 - y, y - 0.9, z - 0.49 - (y - 0.66) * 0.1), 1.8 - x), { m: M.Grille, deep: 0.04, wall: [M.Trim, 0.35], tag: { v: 3 } });
  c.cut('bumper', (x, y, z) => Math.max(y - 0.61 + 0.02 * Math.min(1.2, W(x, z)), 1.72 - x), { m: M.Trim, deep: -0.012, wall: [M.Trim, 0.7], lip: [M.Under, 0.4], hem: 0.04 });
  c.cut('below', (x, y, z) => Math.max(inside(0.03, 0.33 - y, y - 0.44, z - 0.6), 1.8 - x), { m: M.Dark, deep: 0.03, wall: [M.Trim, 0.35] }, { of: ['bumper'] });
  c.cut('step', (x, y) => Math.max(y - 0.62, x + 2.18), { m: M.Trim, deep: -0.012, wall: [M.Trim, 0.7], lip: [M.Under, 0.4], hem: 0.04 });
  const R = (x: number, z: number) => b.wrap(x, z, true);
  c.cut('lampR', (x, y, z) => { const w = R(x, z); return Math.max(inside(0.018, 0.86 - y, y - 1.42, 0.86 - w, w - 1.05), x + 2.5); }, near ? { m: M.Red, deep: 0.03, wall: [M.Red, 0.6], tag: { ao: 0.6 } } : { m: M.Tail }, { cover: { m: M.RedLens } });
  c.cut('pane', (x, y, z) => Math.max(inside(0.05, 1.42 - y, y - 1.98, 0.09 - z, z - 0.7), x + 2.5), { m: M.Gloss, deep: 0.004, wall: [M.Trim, 0.5] });

  c.seamA.push(c.onSide((x, y) => inside(0.06, x - 1.52 + 0.0 * y, 0.46 - x, 0.47 - y, b.under(x, y) + 0.03, 0.47 - Math.hypot(x - 1.72, y - 0.35))), (x, y, z) => Math.max(inside(0.06, z - 0.8, b.back(x, z) - 2.62, 2.08 - x), 0.85 - y), (x, y, z) => Math.max(z, x + 2.6, 0.68 - y, y - 2.2));
  c.seamB.push(c.onSide((x, y) => inside(0.06, x - 0.42, -0.94 - x, 0.47 - y, y - 2.12)), (x, y, z) => Math.max(inside(0.05, z - 0.845, 0.68 - y, y - 2.2), x + 2.6));

  c.raise(cageFor(VAN, 17)); c.wells(); c.skirt(0.35, 0.47, 0.55, 0.014); c.mirror(1.62, 1.32, { w: 0.2, h: 0.32, d: 0.1, shell: M.Trim }); c.handle(1.02, 1.05, M.Trim, 0.2); c.handle(0.2, 1.05, M.Trim, 0.2); c.plate(0.52, 1); c.plate(0.72, -1); c.discs();
  c.wipers(2.03, [{ z: -0.55, to: 0.0, long: 0.72 }, { z: 0.35, to: 0.45, long: 0.62 }]);
  c.cabin({ floor: 0.5, dash: 1.5, hip: 0.92, rows: [0.78], bench: 9, back: 0.36, head: 2.0, seat: 0.62, bulk: true });

  const s = c.side, m = c.mid;
  if (near) {
    for (const [w, y, r] of [[0.76, 0.85, 1.35], [0.98, 0.9, 1.1]]) { const q = b.atWrap(w, y), at = plus(q.p, [1, 0, 0], -0.075), ax: V3 = unit([1, -0.03, 0.12]); s.spin((i) => (i < 1 ? M.Chrome : M.Beam), at, ax, [[0.05 * r, 0], [0.036 * r, 0.026], [0.032 * r, 0.032], [0.018 * r, 0.04], [0.0005, 0.043]], 12, { crease: 0.9, tag: (i) => ({ w: i < 2 ? 1 : 0 }) }); }
    s.tube(M.Day, c.along(0.62, 1.12, (t) => hl.at(0.62 + 0.5 * t) + 0.022, 0.014, 9), 0.0075, 5); s.tube(M.Turn, c.along(1.12, 1.32, (t) => (hu.at(1.12 + 0.2 * t) + hl.at(1.12 + 0.2 * t)) / 2, 0.02, 5), 0.014, 6, { tag: { w: 1 } });
    const post = (y0: number, y1: number, mt: M, r: number, tag = {}) => s.tube(mt, [y0, (y0 + y1) / 2, y1].map((y) => { const q = b.atWrap(0.94, y, true); return plus(q.p, q.n, -0.012); }), r, 7, { tag }); post(1.17, 1.38, M.Tail, 0.016); post(1.05, 1.15, M.Stop, 0.024); post(0.97, 1.03, M.Turn, 0.022, { w: -1 }); post(0.89, 0.945, M.White, 0.022);
    // The rail of the sliding door, hinges and a lock bar at the back, a lamp over the doors.
    s.box(M.Trim, [-1.75, 1.02, b.side(-1.75, 1.02) + 0.001], [1.55, 0.035, 0.018], 0.006); for (const y of [0.9, 1.3, 2.02]) s.box(M.Livery, [-2.835, y, 0.865], [0.035, 0.09, 0.07], 0.01); m.box(M.Trim, [b.onRear(1.18, 0).p[0] - 0.012, 1.18, 0.12], [0.03, 0.05, 0.16], 0.012);
    m.box(M.Stop, [-2.79, 2.25, 0], [0.03, 0.02, 0.26], 0.006); for (const z of [0.62]) s.box(M.Red, [-2.915, 0.52, z], [0.02, 0.05, 0.12], 0.006);
    for (const x of [1.9, -1.1, -2.62]) { const q = b.onSide(x < 0 ? x : 2.22, 0.74); s.box(x > 0 ? M.Turn : M.Red, plus(q.p, q.n, 0.001), [0.09, 0.028, 0.012], 0.005); }
  }
  return c.done();
}
