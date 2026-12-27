import type { Form } from './body';
import { Car, cageFor, type Lod } from './build';
import { M, type Model } from './model';
import { Curve, inside, plus, unit, type V3 } from './shell';

/** The cab: a hybrid with a high roof for long legs, a short bonnet and a stubby tail. */
export const CAB: Form = {
  axle: 1.4, wheel: 0.335, tyre: 0.215, track: 1.58, arch: 0.375,
  top: [[2.6, 0.72], [2.4, 0.785], [2.25, 0.835], [2.05, 0.885], [1.75, 0.94], [1.4, 0.985], [1.15, 1.012], [1.0, 1.035], [0.62, 1.225], [0.25, 1.392], [0.02, 1.455], [-0.3, 1.488], [-0.65, 1.485], [-1.0, 1.452], [-1.35, 1.372], [-1.65, 1.262], [-1.88, 1.17], [-2.05, 1.135], [-2.3, 1.125], [-2.6, 1.12]],
  crown: [[2.4, 0.055], [1.6, 0.06], [0.9, 0.05], [0.4, 0.035], [0, 0.05], [-0.5, 0.055], [-1.1, 0.045], [-1.8, 0.035], [-2.4, 0.035]],
  bow: [[2.4, 0.14], [1.6, 0.18], [1.0, 0.28], [0.5, 0.28], [0.05, 0.12], [-0.5, -0.02], [-1.1, -0.16], [-1.8, -0.2], [-2.4, -0.08]],
  wide: [[2.5, 0.83], [2.1, 0.87], [1.4, 0.898], [0.7, 0.89], [0, 0.893], [-0.7, 0.9], [-1.4, 0.905], [-2.0, 0.885], [-2.5, 0.84]],
  belt: [[2.5, 0.82], [1.9, 0.9], [1.3, 0.94], [0.8, 0.965], [0, 0.985], [-0.8, 1.01], [-1.5, 1.045], [-2.1, 1.075], [-2.5, 1.08]],
  low: [[2.5, 0.2], [2.0, 0.17], [1.0, 0.17], [-1.0, 0.175], [-2.0, 0.21], [-2.5, 0.29]],
  flank: [[0, -0.06], [0.06, -0.03], [0.14, -0.01], [0.3, 0], [0.5, 0.004], [0.7, 0], [0.85, -0.01], [0.93, -0.024], [1, -0.046]],
  cabin: [[0, 0], [0.1, -0.036], [0.2, -0.08], [0.3, -0.134], [0.4, -0.2], [0.5, -0.29], [0.8, -0.6]],
  lean: [[1.2, 1.1], [0.6, 1.03], [0, 1], [-0.9, 1.04], [-1.5, 1.2], [-2, 1.4]], shelf: [[1, 0.014], [-1.1, 0.016], [-1.5, 0.008], [-1.85, 0]],
  creases: [{ y: [[1.9, 0.79], [0.9, 0.82], [-1.4, 0.89], [-2.4, 0.925]], out: [[1.9, 0], [1.2, 0.006], [0, 0.009], [-1.4, 0.013], [-2.3, 0.012]], up: 0.09, down: 0.06 }, { y: [[1.1, 0.33], [-1.1, 0.36]], out: [[1.1, 0], [0.6, 0.009], [-0.7, 0.01], [-1.1, 0]], up: 0.08, down: 0.05 }],
  dents: [{ x: 0.0, y: 0.47, w: 1.0, h: 0.11, deep: 0.01, rise: -0.02 }, { x: 0.02, y: 0.878, w: 0.07, h: 0.02, deep: 0.019 }, { x: -1.0, y: 0.905, w: 0.07, h: 0.02, deep: 0.019 }],
  front: [[0.1, 2.22], [0.18, 2.29], [0.3, 2.34], [0.46, 2.36], [0.62, 2.36], [0.74, 2.335], [0.84, 2.28], [1.0, 2.1]], sweep: [0.19, 0.12],
  rear: [[0.18, -2.26], [0.28, -2.37], [0.4, -2.42], [0.58, -2.435], [0.68, -2.42], [0.76, -2.385], [0.9, -2.36], [1.04, -2.35], [1.12, -2.36], [1.25, -2.36]], sweepR: [0.12, 0.15],
  round: [[2.4, 0.12], [1.8, 0.09], [1.0, 0.055], [0.8, 0.045], [0.3, 0.06], [-0.3, 0.085], [-1.0, 0.09], [-1.6, 0.08], [-2.1, 0.06], [-2.5, 0.05]],
  nose: [0.08, 0.19], tail: [0.035, 0.14], flare: [0.018, 0.018], reach: 0.14,
  bonnet: { front: 0.42, back: 0.6, high: 0.01, from: 2.15, to: 0.95 },
};

/** The lit box on the roof: a number to the front and to the rear, small amber lamps at its ends. */
function roofSign(m: Model, x: number, y: number, near: boolean) {
  m.box(M.Trim, [x, y + 0.018, 0], [0.2, 0.05, 0.6], 0.015);
  const foot = 0.085, head = 0.05, tall = 0.15, w = 0.235, top = 0.2, at = (sx: number, t: number, sz: number): V3 => [x + sx * (foot + (head - foot) * t), y + 0.042 + tall * t, sz * (w + (top - w) * t)];
  for (const s of [1, -1]) { const n = unit([s, (foot - head) / tall, 0]), v = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([z, t]) => m.vert(at(s, t, z * -s), n, M.Sign, { u: (z + 1) / 2, v: t })); m.quad(v[0], v[1], v[2], v[3]); const e = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([q, t]) => m.vert(at(q, t, s), unit([0, 0.2, s]), M.Sign)); m.quad(e[0], e[1], e[2], e[3]); }
  const lid = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([q, z]) => m.vert(at(q, 1, z), [0, 1, 0], M.Trim)); m.quad(lid[0], lid[1], lid[2], lid[3]);
  if (near) { for (const s of [1, -1]) { m.tube(M.Trim, [at(1, 0, s), at(1, 1, s), at(-1, 1, s), at(-1, 0, s)], 0.009, 5); m.tube(M.Trim, [at(s, 1, 1), at(s, 1, -1)], 0.008, 5); m.box(M.Turn, [x, y + 0.075, s * 0.268], [0.075, 0.05, 0.045], 0.012); } }
}

export function cab(lod: Lod) {
  const c = new Car(CAB, lod), { b } = c, near = c.near;
  c.look.skin = { ...c.look.skin!, m: M.Livery };
  c.cut('sill', (x, y, z) => Math.max(y - 0.25, Math.abs(x) - 1.2, 0.5 - z), { m: M.Trim });
  c.glaze({ lift: 0.012, inset: 0.045, front: 1.1, r: 0.035, rear: -1.7, rake: 0.62, posts: [[0.6, -0.5, 0.045], [-0.17, 0.03, 0.09], [-1.2, 0.3, 0.035]], screen: [1.06, 0.12, 0.062], rearScreen: [-1.16, -1.86, 0.085] });

  const W = (x: number, z: number) => b.wrap(x, z), hu = new Curve([[0.45, 0.715], [0.7, 0.755], [1.0, 0.805], [1.3, 0.85], [1.6, 0.875]], 0.05), hl = new Curve([[0.45, 0.665], [0.6, 0.63], [0.8, 0.625], [1.05, 0.68], [1.3, 0.78], [1.6, 0.875]], 0.05);
  c.cut('lampF', (x, y, z) => { const w = W(x, z); return inside(0.022, hl.at(w) - y, y - hu.at(w), 0.5 - w, w - 1.38); }, near ? { m: M.Pocket, deep: 0.055, wall: [M.Pocket, 0.5] } : { m: M.Day }, { cover: { m: M.Lens } });
  c.cut('upper', (x, y, z) => { const w = W(x, z); return Math.max(inside(0.012, 0.655 + 0.02 * w - y, y - 0.692 - 0.05 * w, w - 0.55), 1.5 - x); }, { m: M.Trim, deep: 0.015, wall: [M.Trim, 0.5] });
  c.cut('mouth', (x, y, z) => Math.max(inside(0.04, 0.24 - y, y - 0.57, z - 0.5 - (0.57 - y) * 0.45), 1.5 - x), { m: M.Grille, deep: 0.05, wall: [M.Trim, 0.35], tag: { v: 2 } });
  c.cut('fog', (x, y, z) => { const w = W(x, z); return inside(0.025, 0.31 - y, y - 0.45, 0.76 - w, w - 0.94); }, { m: M.Trim, deep: 0.022, wall: [M.Trim, 0.4] });
  c.cut('lip', (x, y) => Math.max(y - 0.225, 1.5 - x), { m: M.Trim });

  const R = (x: number, z: number) => b.wrap(x, z, true), tu = new Curve([[0.4, 0.995], [0.7, 1.0], [1.0, 1.0], [1.35, 0.985]], 0.05), tl = new Curve([[0.4, 0.86], [0.6, 0.82], [0.8, 0.775], [1.0, 0.8], [1.35, 0.95]], 0.05);
  c.cut('lampR', (x, y, z) => { const w = R(x, z); return Math.max(inside(0.025, tl.at(w) - y, y - tu.at(w), 0.46 - w, w - 1.24), x + 1.5); }, near ? { m: M.Red, deep: 0.04, wall: [M.Red, 0.6], tag: { ao: 0.6 } } : { m: M.Tail }, { cover: { m: M.RedLens } });
  c.cut('nook', (x, y, z) => Math.max(inside(0.03, 0.72 - y, y - 0.9, z - 0.28 - (y - 0.72) * 0.2), x + 1.5), { m: M.Livery, deep: 0.022, wall: [M.Livery, 0.5] });
  c.cut('garnish', (x, y, z) => Math.max(inside(0.008, 0.912 - y, y - 0.94, z - 0.452), x + 1.5), { m: M.Chrome, deep: -0.004, wall: [M.Chrome, 0.8] });
  c.cut('valance', (x, y, z) => Math.max(y - 0.4 + 0.09 * Math.min(1, (z / 0.8) ** 4), x + 1.5), { m: M.Trim, deep: 0.004, wall: [M.Trim, 0.6] });

  const wheelCut = (x: number, y: number) => 0.445 - Math.hypot(x + 1.4, y - 0.335);
  c.seamA.push(c.onSide((x, y) => { const h = y - b.belt(x); return inside(0.05, x - 1.0, -0.16 + 0.03 * h - x, 0.26 - y, b.under(x, y) + 0.016); }), (x, y, z) => Math.max(inside(0.06, z - 0.7 + 0.08 * Math.max(0, x - 0.9), b.back(x, z) - 2.24, 0.95 - x), 0.55 - y));
  c.seamB.push(c.onSide((x, y) => { const h = y - b.belt(x); return inside(0.05, x + 0.162 - 0.03 * h, -1.29 + 0.3 * h - x, 0.26 - y, b.under(x, y) + 0.016, wheelCut(x, y)); }));
  c.seamA.push((x, y, z) => Math.max(inside(0.03, z - 0.7, b.back(x, z) + 1.91, 0.73 - y), -b.dSide(x, y, z) < 0.02 ? 0.05 : -1));
  c.seamB.push((x, y, z) => { const w = W(x, z); return Math.max(inside(0.02, 1.48 - x, y - (w > 1.36 ? 0.84 : 0.6), 1.38 - w), -1); }, (x, y) => inside(0.02, x + 1.48, y - 0.715));

  c.raise(cageFor(CAB)); c.wells(); c.skirt(0.242, 0.216, 0.3); c.mirror(0.8, 1.02, { h: 0.145 }); c.handle(0.02, 0.878); c.handle(-1.0, 0.905); c.plate(0.4, 1, 0.05); c.plate(0.81, -1, -0.04); c.discs(); roofSign(c.mid, -0.42, b.onTop(-0.42, 0).p[1] - 0.012, near);
  c.wipers(1.05, [{ z: -0.44, to: 0.02, long: 0.62 }, { z: 0.28, to: 0.38, long: 0.42 }]);
  c.cabin({ floor: 0.25, dash: 0.8, hip: 0.54, rows: [-0.05, -0.98], back: -1.78, head: 1.32 });

  if (near) {
    const s = c.side, m = c.mid;
    s.tube(M.Day, c.along(0.56, 0.98, (t) => hl.at(0.56 + 0.42 * t) + 0.022, 0.014, 10), 0.007, 5);
    for (const [w, r] of [[0.7, 1.15], [0.9, 0.95]]) { const q = b.atWrap(w, 0.712 + (w - 0.7) * 0.1), at = plus(q.p, [1, 0, 0], -0.065), ax: V3 = unit([1, -0.03, 0.1]); s.spin((i) => (i < 1 ? M.Chrome : M.Beam), at, ax, [[0.044 * r, 0], [0.034 * r, 0.02], [0.03 * r, 0.026], [0.016 * r, 0.035], [0.0005, 0.038]], 12, { crease: 0.9, tag: (i) => ({ w: i < 2 ? 1 : 0 }) }); }
    s.tube(M.Turn, c.along(1.0, 1.22, (t) => (hu.at(1.0 + 0.22 * t) + hl.at(1.0 + 0.22 * t)) / 2 + 0.01, 0.02, 5), 0.011, 6, { tag: { w: 1 } }); s.tube(M.Chrome, c.along(0.54, 1.15, (t) => hu.at(0.54 + 0.61 * t) - 0.012, 0.028, 8), 0.006, 4);
    const fg = b.atWrap(0.85, 0.38); s.spin((i) => (i < 1 ? M.Chrome : M.Lens), plus(fg.p, fg.n, -0.03), unit([1, 0, 0.35]), [[0.042, 0.004], [0.036, 0.016], [0.0005, 0.022]], 12, { crease: 0.4 });
    s.tube(M.Tail, [...c.along(0.52, 1.16, (t) => tu.at(0.52 + 0.64 * t) - 0.022, 0.009, 9, true), ...c.along(1.1, 0.62, (t) => tl.at(1.1 - 0.48 * t) + 0.024, 0.009, 7, true)], 0.0075, 5);
    s.tube(M.Stop, c.along(0.64, 0.98, (t) => (tu.at(0.64 + 0.34 * t) + tl.at(0.64 + 0.34 * t)) / 2 + 0.02, 0.014, 6, true), 0.014, 6); s.tube(M.Turn, c.along(0.72, 0.95, () => 0.856, 0.014, 5, true), 0.009, 5, { tag: { w: -1 } }); s.tube(M.White, c.along(0.52, 0.64, () => 0.882, 0.014, 4, true), 0.012, 6);
    m.box(M.Stop, [-1.27, 1.375, 0], [0.02, 0.014, 0.24], 0.004);
    for (const z of [0.52]) s.box(M.Red, plus(b.onRear(0.47, z + 0.16).p, [0.004, 0, 0]), [0.02, 0.035, 0.12], 0.006);
    // Screen on the partition that shows the fare, and the small card of the driver.
    m.box(M.Pocket, [-0.42, 0.98, 0.1], [0.02, 0.15, 0.24], 0.006);
  }
  return c.done();
}
