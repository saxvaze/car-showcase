import type { Form } from './body';
import { Car, cageFor, type Lod } from './build';
import { M } from './model';
import { Curve, inside, plus, unit, type V3 } from './shell';

/** A present-day four-door: low bonnet, quick screens, the roof running on into a short tail. */
export const SEDAN: Form = {
  axle: 1.41, wheel: 0.338, tyre: 0.225, track: 1.6, arch: 0.382,
  top: [[2.62, 0.66], [2.42, 0.725], [2.3, 0.768], [2.12, 0.82], [1.8, 0.884], [1.4, 0.938], [1.05, 0.972], [0.86, 0.99], [0.74, 1.022], [0.4, 1.205], [0.08, 1.352], [-0.12, 1.412], [-0.42, 1.443], [-0.75, 1.436], [-1.05, 1.392], [-1.35, 1.298], [-1.65, 1.183], [-1.86, 1.112], [-2.05, 1.083], [-2.3, 1.078], [-2.46, 1.082], [-2.7, 1.085]],
  crown: [[2.4, 0.05], [1.6, 0.062], [0.9, 0.055], [0.4, 0.03], [0, 0.05], [-0.5, 0.058], [-1.1, 0.045], [-1.8, 0.035], [-2.4, 0.03]],
  bow: [[2.4, 0.12], [1.6, 0.16], [0.9, 0.26], [0.4, 0.27], [0, 0.12], [-0.5, -0.02], [-1.1, -0.2], [-1.7, -0.2], [-2.4, -0.06]],
  wide: [[2.5, 0.835], [2.1, 0.88], [1.41, 0.905], [0.7, 0.897], [0, 0.9], [-0.7, 0.912], [-1.41, 0.92], [-2.0, 0.892], [-2.5, 0.85]],
  belt: [[2.5, 0.77], [1.9, 0.865], [1.3, 0.905], [0.8, 0.94], [0, 0.972], [-0.8, 1.0], [-1.5, 1.03], [-2.1, 1.045], [-2.5, 1.05]],
  low: [[2.5, 0.2], [2.0, 0.165], [1.0, 0.165], [-1.0, 0.17], [-2.0, 0.2], [-2.5, 0.27]],
  flank: [[0, -0.07], [0.06, -0.035], [0.14, -0.012], [0.28, 0], [0.45, 0.002], [0.62, -0.002], [0.78, -0.008], [0.9, -0.024], [1, -0.052]],
  cabin: [[0, 0], [0.1, -0.042], [0.2, -0.094], [0.3, -0.158], [0.38, -0.222], [0.5, -0.33], [0.8, -0.62]],
  lean: [[1.2, 1.1], [0.6, 1.05], [0, 1], [-0.9, 1.05], [-1.5, 1.3], [-2, 1.5]], shelf: [[1, 0.016], [-0.9, 0.018], [-1.35, 0.008], [-1.7, 0]],
  creases: [{ y: [[2.1, 0.72], [1.4, 0.765], [0, 0.815], [-1.4, 0.862], [-2.4, 0.885]], out: [[2.3, 0], [1.7, 0.006], [0.8, 0.013], [-0.9, 0.014], [-1.6, 0.012], [-2.3, 0.009]], up: 0.075, down: 0.05 }, { y: [[1.1, 0.3], [-1.1, 0.345]], out: [[1.2, 0], [0.7, 0.012], [-0.7, 0.013], [-1.1, 0]], up: 0.07, down: 0.05 }],
  dents: [{ x: 0.02, y: 0.47, w: 1.05, h: 0.13, deep: 0.017, rise: -0.035 }, { x: -0.02, y: 0.862, w: 0.07, h: 0.02, deep: 0.02 }, { x: -1.0, y: 0.888, w: 0.07, h: 0.02, deep: 0.02 }],
  front: [[0.1, 2.27], [0.18, 2.34], [0.28, 2.385], [0.42, 2.405], [0.58, 2.405], [0.68, 2.39], [0.78, 2.345], [0.95, 2.2]], sweep: [0.13, 0.15],
  rear: [[0.18, -2.3], [0.26, -2.4], [0.36, -2.45], [0.55, -2.47], [0.64, -2.46], [0.72, -2.435], [0.86, -2.43], [1.0, -2.445], [1.06, -2.455], [1.2, -2.46]], sweepR: [0.12, 0.14],
  round: [[2.4, 0.11], [1.8, 0.085], [1.0, 0.055], [0.7, 0.045], [0.2, 0.06], [-0.3, 0.095], [-1.0, 0.1], [-1.6, 0.085], [-2.1, 0.05], [-2.5, 0.035]],
  nose: [0.07, 0.2], tail: [0.022, 0.13], flare: [0.02, 0.022], reach: 0.17,
  bonnet: { front: 0.5, back: 0.66, high: 0.012, from: 2.2, to: 0.75 },
};

export function sedan(lod: Lod) {
  const c = new Car(SEDAN, lod), { b } = c, near = c.near;
  c.cut('sill', (x, y, z) => Math.max(y - 0.235, Math.abs(x) - 1.2, 0.5 - z), { m: M.Trim });
  c.glaze({ lift: 0.012, inset: 0.042, front: 0.86, r: 0.03, rear: -1.62, rake: 0.75, posts: [[-0.2, 0.05, 0.085], [-1.17, 0.42, 0.03]], screen: [0.8, -0.03, 0.062], rearScreen: [-1.02, -1.78, 0.075], chrome: true });

  // Lamps: a slim eye drawn back over the wing.
  const W = (x: number, z: number) => b.wrap(x, z), hu = new Curve([[0.42, 0.7], [0.7, 0.722], [1.0, 0.75], [1.3, 0.778], [1.6, 0.8]], 0.05), hl = new Curve([[0.42, 0.655], [0.6, 0.638], [0.9, 0.645], [1.2, 0.692], [1.45, 0.755], [1.6, 0.8]], 0.05);
  c.cut('lampF', (x, y, z) => { const w = W(x, z); return inside(0.02, hl.at(w) - y, y - hu.at(w), 0.46 - w, w - 1.42); }, near ? { m: M.Pocket, deep: 0.05, wall: [M.Pocket, 0.5] } : { m: M.Day, tag: { v: 0.5 } }, { cover: { m: M.Lens } });
  // Face: thin upper mouth, a wide lower one, and slots at the corners that let air round the wheels.
  c.cut('upper', (x, y, z) => { const w = W(x, z); return Math.max(inside(0.012, 0.642 + 0.01 * w - y, y - 0.68 - 0.045 * w, w - 0.52), 1.5 - x); }, { m: M.Gloss, deep: 0.02, wall: [M.Gloss, 0.5] });
  c.cut('mouth', (x, y, z) => Math.max(inside(0.035, 0.235 - y, y - 0.52, z - 0.4 - (0.52 - y) * 0.8), 1.5 - x), { m: M.Grille, deep: 0.045, wall: [M.Trim, 0.35], tag: { v: 1 } });
  c.cut('slot', (x, y, z) => { const w = W(x, z); return inside(0.02, 0.27 - y, y - 0.5, 0.8 - w + (y - 0.27) * 0.35, w - 0.93 - (y - 0.27) * 0.3); }, { m: M.Dark, deep: 0.05, wall: [M.Trim, 0.35] });
  c.cut('lip', (x, y) => Math.max(y - 0.215, 1.5 - x), { m: M.Trim });

  // Rear: lamps that wrap round the corner, joined by a thin red line.
  const R = (x: number, z: number) => b.wrap(x, z, true), tu = new Curve([[0.3, 0.945], [0.7, 0.955], [1.0, 0.96], [1.35, 0.955]], 0.05), tl = new Curve([[0.3, 0.87], [0.55, 0.855], [0.8, 0.82], [1.05, 0.845], [1.35, 0.93]], 0.05);
  c.cut('lampR', (x, y, z) => { const w = R(x, z); return Math.max(inside(0.018, tl.at(w) - y, y - tu.at(w), 0.36 - w, w - 1.28), x + 1.5); }, near ? { m: M.Red, deep: 0.035, wall: [M.Red, 0.6], tag: { ao: 0.6 } } : { m: M.Tail, tag: { v: 0.5 } }, { cover: { m: M.RedLens } });
  c.cut('bar', (x, y, z) => Math.max(inside(0.006, 0.892 - y, y - 0.916, z - 0.352), x + 1.5), near ? { m: M.Gloss, deep: 0.01, wall: [M.Gloss, 0.6] } : { m: M.Tail }, {});
  c.cut('nook', (x, y, z) => Math.max(inside(0.03, 0.655 - y, y - 0.835, z - 0.29 - (y - 0.655) * 0.25), x + 1.5), { m: M.Paint, deep: 0.022, wall: [M.Paint, 0.5] });
  c.cut('valance', (x, y, z) => Math.max(y - 0.365 + 0.09 * Math.min(1, (z / 0.8) ** 4), x + 1.55), { m: M.Trim, deep: 0.004, wall: [M.Trim, 0.6] });

  // Shut lines. Doors run along the edge of the roof; the rear one bends round the wheel.
  const door = (x0: number, x1: number, arch = false) => c.onSide((x, y) => { const h = y - b.belt(x); return inside(0.05, x - x0 + Math.max(0, h) * 0.0, x1 + 0.05 * h - x, 0.25 - y, b.under(x, y) + 0.016, arch ? 0.452 - Math.hypot(x + 1.41, y - 0.338) : -1); });
  c.seamA.push(door(0.98, -0.18), (x, y, z) => Math.max(inside(0.06, z - 0.715 + 0.07 * Math.max(0, x - 0.9), b.back(x, z) - 2.27, 0.7 - x), 0.45 - y));
  c.seamB.push(c.onSide((x, y) => { const h = y - b.belt(x); return inside(0.05, x + 0.182 - 0.05 * h, -1.26 + 0.42 * h - x, 0.25 - y, b.under(x, y) + 0.016, 0.452 - Math.hypot(x + 1.41, y - 0.338)); }));
  c.seamA.push((x, y, z) => Math.max(inside(0.03, z - 0.72, -b.back(x, z) - 9, b.back(x, z) + 1.835, 0.665 - y), -b.dSide(x, y, z) < 0.02 ? 0.05 : -1));
  c.seamB.push((x, y, z) => { const w = W(x, z); return Math.max(inside(0.02, 1.5 - x, y - (w > 1.4 ? 0.765 : 0.6), 1.42 - w), -1); }, (x, y) => inside(0.02, x + 1.5, y - 0.655));
  c.seamB.push(c.onSide((x, y) => Math.hypot((x + 1.62) * 1, (y - 0.8) * 1.15) - 0.075));

  c.raise(cageFor(SEDAN)); c.wells(); c.skirt(0.226, 0.208, 0.29); c.mirror(0.66, 1.0); c.handle(-0.02, 0.862); c.handle(-1.0, 0.888); c.plate(0.395, 1, 0.06); c.plate(0.745, -1, -0.03); c.discs();
  c.wipers(0.79, [{ z: -0.42, to: 0.02, long: 0.6 }, { z: 0.3, to: 0.38, long: 0.42 }]);
  c.cabin({ floor: 0.24, dash: 0.62, hip: 0.5, rows: [-0.12, -0.98], back: -1.75, head: 1.27 });

  if (near) {
    const s = c.side, m = c.mid;
    // Inside the headlamp: a daylight blade along the top, two small projectors, a chrome shelf.
    s.tube(M.Day, c.along(0.5, 1.36, (t) => hu.at(0.5 + 0.86 * t) - 0.014, 0.012, 12), 0.0058, 5, { tag: (t) => ({ v: t }) });
    for (const w of [0.66, 0.84]) { const q = b.atWrap(w, 0.688), at = plus(q.p, [1, 0, 0], -0.058), ax: V3 = unit([1, -0.03, 0.12]); s.spin((i) => (i < 1 ? M.Chrome : M.Beam), at, ax, [[0.036, 0.0], [0.028, 0.018], [0.024, 0.024], [0.013, 0.031], [0.0005, 0.033]], 12, { crease: 0.9, tag: (i) => ({ w: i < 2 ? 1 : 0 }) }); }
    s.tube(M.Turn, c.along(0.9, 1.16, (t) => hl.at(0.9 + 0.26 * t) + 0.016, 0.016, 7), 0.005, 5, { tag: { w: 1 } });
    s.tube(M.Chrome, c.along(0.5, 1.2, (t) => hl.at(0.5 + 0.7 * t) + 0.01, 0.03, 8), 0.006, 4);
    // Tail: two light pipes, a brake field between them, a turn lamp and a reversing lamp.
    s.tube(M.Tail, c.along(0.38, 1.24, (t) => tu.at(0.38 + 0.86 * t) - 0.016, 0.008, 12, true), 0.006, 5); s.tube(M.Tail, c.along(0.62, 1.12, (t) => tl.at(0.62 + 0.5 * t) + 0.016, 0.008, 9, true), 0.005, 5);
    s.tube(M.Stop, c.along(0.6, 1.0, (t) => (tu.at(0.6 + 0.4 * t) + tl.at(0.6 + 0.4 * t)) / 2 + 0.01, 0.014, 7, true), 0.011, 6, { flat: 1.2 }); s.tube(M.Turn, c.along(0.78, 1.02, (t) => tl.at(0.78 + 0.24 * t) + 0.03, 0.012, 5, true), 0.007, 5, { tag: { w: -1 } }); s.tube(M.White, c.along(0.42, 0.56, () => 0.892, 0.012, 4, true), 0.01, 6);
    m.tube(M.Tail, Array.from({ length: 9 }, (_, i): V3 => { const z = -0.35 + (0.7 * i) / 8, q = b.onRear(0.904, Math.abs(z)); return [q.p[0] + 0.004, 0.904, z]; }), 0.0062, 5);
    s.box(M.Red, plus(b.atWrap(0.98, 0.47, true).p, [0.004, 0, -0.004]), [0.02, 0.035, 0.12], 0.006, { turn: (p) => [p[0] + p[2] * 0.75, p[1], p[2] * 0.75] });
    // High brake lamp behind the rear window, aerial fin, exhaust tips.
    m.box(M.Stop, [-1.12, 1.335, 0], [0.02, 0.014, 0.24], 0.004); const f = b.onTop(-1.02, 0).p[1];
    m.loft([0, 0.35, 0.7, 1].map((t) => Array.from({ length: 8 }, (_, j): V3 => { const a = (j / 8) * Math.PI * 2, k = 1 - t; return [-0.98 - 0.07 * t + Math.cos(a) * (0.075 * k + 0.012), f - 0.004 + 0.062 * Math.sqrt(t) - (Math.cos(a) * 0.075 * k) * 0.14, Math.sin(a) * (0.024 * k + 0.004)]; })), M.Paint, { ring: true, out: (p) => [p[0] + 1, 0.2, p[2]] });
    for (const z of [0.56]) s.spin((i) => (i < 2 ? M.Chrome : M.Dark), [-2.36, 0.285, z], [-1, 0, 0], [[0.036, -0.05], [0.038, 0.045], [0.032, 0.05], [0.03, -0.02]], 12, { crease: 0.5 });
  }
  return c.done();
}
