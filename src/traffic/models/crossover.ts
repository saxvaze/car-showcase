import type { Form } from './body';
import { Car, cageFor, type Lod } from './build';
import { M } from './model';
import { Curve, inside, plus, unit, type V3 } from './shell';

/** A compact crossover: short and tall, grey plastic round the wheels, a lamp across the whole tail. */
export const CROSSOVER: Form = {
  axle: 1.34, wheel: 0.36, tyre: 0.235, track: 1.6, arch: 0.405,
  top: [[2.5, 0.84], [2.28, 0.91], [2.12, 0.955], [1.85, 1.0], [1.5, 1.04], [1.15, 1.072], [0.98, 1.1], [0.88, 1.145], [0.55, 1.36], [0.24, 1.545], [0.08, 1.605], [-0.2, 1.645], [-0.6, 1.652], [-1.1, 1.625], [-1.6, 1.565], [-1.95, 1.505], [-2.3, 1.44], [-2.6, 1.39]],
  crown: [[2.3, 0.05], [1.5, 0.05], [0.9, 0.04], [0.3, 0.04], [-0.5, 0.055], [-2.2, 0.06]],
  bow: [[2.3, 0.12], [1.5, 0.15], [0.9, 0.24], [0.4, 0.24], [0.0, 0.08], [-0.4, 0], [-1.6, -0.06], [-2.3, -0.12]],
  wide: [[2.3, 0.85], [1.9, 0.885], [1.34, 0.9], [0.6, 0.893], [-0.6, 0.9], [-1.34, 0.912], [-1.9, 0.89], [-2.3, 0.85]],
  belt: [[2.3, 0.92], [1.6, 0.985], [0.9, 1.02], [0, 1.045], [-0.8, 1.075], [-1.5, 1.115], [-2.3, 1.15]],
  low: [[2.4, 0.27], [1.9, 0.23], [0.9, 0.235], [-0.9, 0.24], [-1.9, 0.27], [-2.4, 0.36]],
  flank: [[0, -0.05], [0.06, -0.024], [0.14, -0.008], [0.28, 0], [0.45, -0.002], [0.62, 0.002], [0.8, -0.004], [0.92, -0.02], [1, -0.042]],
  cabin: [[0, 0], [0.1, -0.03], [0.22, -0.072], [0.34, -0.122], [0.46, -0.182], [0.56, -0.25], [0.8, -0.45]],
  lean: [[1.2, 1.1], [0.5, 1], [-1.0, 1.05], [-1.7, 1.25], [-2.3, 1.4]], shelf: [[1.1, 0.016], [-1.2, 0.016], [-1.7, 0.008], [-2, 0]],
  creases: [{ y: [[2.0, 0.86], [0.9, 0.9], [-0.5, 0.925], [-1.3, 0.975], [-2.2, 1.04]], out: [[2.1, 0], [1.4, 0.012], [0.2, 0.009], [-0.7, 0.013], [-1.4, 0.02], [-2.2, 0.014]], up: 0.08, down: 0.06 }, { y: [[1.0, 0.5], [-1.0, 0.56]], out: [[1.0, 0], [0.6, 0.014], [-0.6, 0.015], [-1.0, 0]], up: 0.06, down: 0.07 }],
  dents: [{ x: 0, y: 0.7, w: 0.95, h: 0.12, deep: 0.02, rise: -0.05 }, { x: 0.0, y: 0.945, w: 0.07, h: 0.021, deep: 0.02 }, { x: -0.94, y: 0.985, w: 0.07, h: 0.021, deep: 0.02 }],
  front: [[0.2, 2.13], [0.28, 2.2], [0.4, 2.25], [0.6, 2.27], [0.78, 2.265], [0.88, 2.24], [0.98, 2.17], [1.1, 2.0]], sweep: [0.15, 0.13],
  rear: [[0.28, -2.12], [0.38, -2.25], [0.5, -2.295], [0.66, -2.3], [0.74, -2.27], [0.95, -2.255], [1.08, -2.245], [1.2, -2.175], [1.38, -2.03], [1.5, -1.95], [1.7, -1.86]], rearBlur: 0.022, sweepR: [0.1, 0.13],
  round: [[2.3, 0.1], [1.6, 0.075], [0.9, 0.055], [0.5, 0.05], [0, 0.08], [-0.8, 0.095], [-1.7, 0.09], [-2.3, 0.08]],
  nose: [0.075, 0.18], tail: [0.05, 0.14], tops: [1.15, 1.5], flare: [0.03, 0.034], reach: 0.15,
  bonnet: { front: 0.5, back: 0.62, high: 0.018, from: 2.1, to: 0.95 },
};

export function crossover(lod: Lod) {
  const c = new Car(CROSSOVER, lod), { b } = c, near = c.near;
  // Plastic round the wheels and along the sill, in one piece.
  c.cut('clad', (x, y, z) => Math.max(inside(0.03, Math.min(y - 0.425 - 0.02 * x, Math.max(Math.hypot(Math.abs(x) - 1.34, Math.max(y - 0.36, -0.1)) - 0.452, Math.abs(x) - 1.9)), Math.abs(x) - 1.88), 0.5 - z, -b.dSide(x, y, z) - 0.1), { m: M.Trim, deep: -0.006, wall: [M.Trim, 0.7], lip: [M.Under, 0.4], hem: 0.04 });
  c.glaze({ lift: 0.012, inset: 0.05, front: 0.96, r: 0.035, rear: -1.78, rake: 0.5, posts: [[-0.16, 0.03, 0.09], [-1.12, 0.2, 0.05]], dark: 1, screen: [0.92, 0.12, 0.066], hatch: { half: 0.6, top: 0.5, y0: 1.17, y1: 1.44 } });

  const W = (x: number, z: number) => b.wrap(x, z), R = (x: number, z: number) => b.wrap(x, z, true), up = new Curve([[0.4, 0.872], [0.8, 0.892], [1.3, 0.915]], 0.05);
  c.cut('lampF', (x, y, z) => { const w = W(x, z); return inside(0.012, up.at(w) - 0.05 - y, y - up.at(w), 0.5 - w, w - 1.28); }, near ? { m: M.Pocket, deep: 0.03, wall: [M.Pocket, 0.5] } : { m: M.Day }, { cover: { m: M.Lens } });
  c.cut('upper', (x, y, z) => { const w = W(x, z); return Math.max(inside(0.01, up.at(w) - 0.044 - y, y - up.at(w) + 0.006, w - 0.485), 1.4 - x); }, { m: M.Gloss, deep: 0.012, wall: [M.Gloss, 0.5] });
  c.cut('pod', (x, y, z) => { const w = W(x, z); return inside(0.03, 0.56 - y, y - 0.755, 0.66 - w + (y - 0.56) * 0.35, w - 0.98 - (y - 0.56) * 0.25); }, near ? { m: M.Pocket, deep: 0.05, wall: [M.Pocket, 0.4] } : { m: M.Beam }, { cover: { m: M.Lens } });
  c.cut('mouth', (x, y, z) => Math.max(inside(0.04, 0.3 - y, y - 0.6, z - 0.46 - (0.6 - y) * 0.6), 1.4 - x), { m: M.Grille, deep: 0.045, wall: [M.Trim, 0.35], tag: { v: 1 } });
  c.cut('chin', (x, y, z) => Math.max(y - 0.36 - 0.1 * Math.min(1, (W(x, z) / 1.0) ** 3), 1.45 - x), { m: M.Trim });
  c.cut('lampR', (x, y, z) => { const w = R(x, z); return Math.max(inside(0.012, 0.975 - y, y - 1.03 - 0.03 * Math.min(1.2, w), w - 1.2), x + 1.4); }, near ? { m: M.Red, deep: 0.03, wall: [M.Red, 0.6], tag: { ao: 0.5 } } : { m: M.Tail }, { cover: { m: M.RedLens } });
  c.cut('nook', (x, y, z) => Math.max(inside(0.03, 0.745 - y, y - 0.935, z - 0.3 - (y - 0.745) * 0.25), x + 1.4), { m: M.Paint, deep: 0.02, wall: [M.Paint, 0.5] });
  c.cut('valance', (x, y, z) => Math.max(y - 0.56 + 0.05 * Math.min(1, (z / 0.8) ** 4), x + 1.45), { m: M.Trim, deep: 0.004, wall: [M.Trim, 0.6] });

  const round = (x: number, y: number) => 0.475 - Math.hypot(x + 1.34, y - 0.36);
  c.seamA.push(c.onSide((x, y) => inside(0.05, x - 0.96, -0.15 - x, 0.33 - y, b.under(x, y) + 0.018)), (x, y, z) => Math.max(inside(0.05, z - 0.74, b.back(x, z) - 2.17, 0.95 - x), 0.7 - y));
  c.seamB.push(c.onSide((x, y) => { const h = y - b.belt(x); return inside(0.05, x + 0.152, -1.2 + 0.18 * h - x, 0.33 - y, b.under(x, y) + 0.018, round(x, y)); }));
  c.seamA.push((x, y, z) => Math.max(inside(0.05, z - 0.69 + Math.max(0, y - 1.05) * 0.2, 0.715 - y, y - 1.475), x + 1.7)); c.seamB.push((x, y, z) => { const w = W(x, z); return Math.max(inside(0.02, 1.45 - x, y - 0.8, 1.0 - w), -1); }, (x, y) => inside(0.02, x + 1.45, y - 0.725));

  c.raise(cageFor(CROSSOVER)); c.wells(); c.skirt(0.305, 0.32, 0.4, 0.009); c.mirror(0.78, 1.1, { h: 0.15, w: 0.215 }); c.handle(0, 0.945); c.handle(-0.94, 0.985); c.plate(0.47, 1); c.plate(0.84, -1, -0.03); c.discs();
  c.wipers(0.93, [{ z: -0.42, to: 0.02, long: 0.62 }, { z: 0.28, to: 0.38, long: 0.45 }]);
  c.cabin({ floor: 0.36, dash: 0.72, hip: 0.68, rows: [-0.02, -0.92], back: -1.9, head: 1.48 });

  const s = c.side, m = c.mid, rail = (x: number, up: number): V3 => { const z = b.side(x, b.rail(x)) - 0.11, q = b.onTop(x, z).p; return [x, q[1] + up, z]; };
  s.tube(M.Gloss, [-0.05, -0.16, -0.5, -0.95, -1.35, -1.55, -1.66].map((x, i) => rail(x, i === 0 || i === 6 ? -0.006 : 0.03)), 0.0135, near ? 7 : 4, { flat: 0.8 });
  // The wing over the rear window belongs to the shape: without it the roof just stops.
  m.loft([[-1.84, 1.528, 0.57], [-2.0, 1.512, 0.56], [-2.1, 1.488, 0.54], [-2.08, 1.468, 0.54], [-1.93, 1.462, 0.57]].map(([x, y, z]) => [-1, -0.8, 0, 0.8, 1].map((k): V3 => [x + 0.07 * k * k, y - 0.05 * k * k, k * z])), (i) => (i > 1 ? M.Gloss : M.Paint), { out: (p) => [p[0] + 1.95, (p[1] - 1.49) * 6, 0] });
  if (near) {
    s.tube(M.Day, c.along(0.52, 1.24, (t) => up.at(0.52 + 0.72 * t) - 0.014, 0.01, 11), 0.0065, 5); s.tube(M.Turn, c.along(0.95, 1.22, (t) => up.at(0.95 + 0.27 * t) - 0.036, 0.012, 6), 0.0055, 5, { tag: { w: 1 } });
    for (const [w, y] of [[0.76, 0.66], [0.9, 0.665]]) { const q = b.atWrap(w, y), at = plus(q.p, [1, 0, 0], -0.055), ax: V3 = unit([1, -0.03, 0.12]); s.spin((i) => (i < 1 ? M.Chrome : M.Beam), at, ax, [[0.044, 0], [0.034, 0.02], [0.03, 0.026], [0.016, 0.034], [0.0005, 0.037]], 12, { crease: 0.9, tag: (i) => ({ w: i < 2 ? 1 : 0 }) }); }
    const line = (y: (w: number) => number, to: number, deep: number): V3[] => { const l = c.along(0, to, (t) => y(t * to), deep, 9, true); return [...l.slice(1).reverse().map((p): V3 => [p[0], p[1], -p[2]]), ...l]; };
    m.tube(M.Tail, line((w) => 1.012 + 0.022 * w, 1.14, 0.007), 0.0075, 5); s.tube(M.Tail, c.along(0.55, 1.12, () => 0.99, 0.007, 7, true), 0.005, 5); s.tube(M.Stop, c.along(0.62, 0.95, (t) => 1.004 + 0.006 * t, 0.014, 5, true), 0.011, 6); s.tube(M.Turn, c.along(0.97, 1.1, () => 1.008, 0.013, 4, true), 0.009, 5, { tag: { w: -1 } });
    s.box(M.White, plus(b.onRear(0.63, 0.55).p, [0.003, 0, 0]), [0.02, 0.05, 0.13], 0.008); s.box(M.Red, plus(b.onRear(0.63, 0.7).p, [0.003, 0, 0]), [0.02, 0.05, 0.13], 0.008, { turn: (p) => [p[0] + p[2] * 0.35, p[1], p[2]] });
    m.box(M.Stop, [-2.098, 1.482, 0], [0.012, 0.012, 0.3], 0.004);
    m.loft([0, 0.35, 0.7, 1].map((t) => Array.from({ length: 8 }, (_, j): V3 => { const a = (j / 8) * Math.PI * 2, k = 1 - t; return [-1.62 - 0.07 * t + Math.cos(a) * (0.075 * k + 0.012), b.onTop(-1.62, 0).p[1] - 0.004 + 0.062 * Math.sqrt(t) - Math.cos(a) * 0.01 * k, Math.sin(a) * (0.024 * k + 0.004)]; })), M.Paint, { ring: true, out: (p) => [p[0] + 1.64, 0.2, p[2]] });
  }
  return c.done();
}
