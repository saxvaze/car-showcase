import type { Form } from './body';
import { Car, cageFor, type Lod } from './build';
import { M } from './model';
import { inside, plus, unit, type V3 } from './shell';

/** The big one: an upright box with a level bonnet, a tall grille and dark glass behind the driver. */
export const SUV: Form = {
  axle: 1.53, wheel: 0.402, tyre: 0.285, track: 1.74, arch: 0.45,
  top: [[2.75, 1.0], [2.5, 1.065], [2.35, 1.105], [2.1, 1.14], [1.7, 1.175], [1.35, 1.2], [1.16, 1.222], [1.04, 1.26], [0.78, 1.5], [0.52, 1.72], [0.36, 1.83], [0.12, 1.888], [-0.3, 1.916], [-1.0, 1.92], [-1.8, 1.905], [-2.4, 1.875], [-2.7, 1.85], [-3, 1.82]],
  crown: [[2.4, 0.04], [1.5, 0.042], [0.9, 0.03], [0.3, 0.035], [-0.5, 0.045], [-2.7, 0.05]],
  bow: [[2.5, 0.1], [1.6, 0.1], [1.0, 0.2], [0.5, 0.2], [0.1, 0.08], [-0.4, 0], [-2.0, -0.02], [-2.7, -0.08]],
  wide: [[2.5, 0.955], [2.1, 0.985], [1.53, 0.998], [0.6, 0.99], [-0.6, 0.992], [-1.53, 0.998], [-2.2, 0.985], [-2.7, 0.955]],
  belt: [[2.5, 1.1], [1.6, 1.135], [0.8, 1.155], [0, 1.168], [-1.0, 1.182], [-2.0, 1.195], [-2.7, 1.2]],
  low: [[2.6, 0.31], [2.1, 0.27], [1.0, 0.285], [-1.0, 0.29], [-2.1, 0.31], [-2.7, 0.4]],
  flank: [[0, -0.05], [0.06, -0.022], [0.14, -0.006], [0.3, 0.002], [0.55, 0.003], [0.75, 0], [0.88, -0.008], [0.95, -0.02], [1, -0.034]],
  cabin: [[0, 0], [0.1, -0.018], [0.25, -0.05], [0.4, -0.09], [0.55, -0.138], [0.68, -0.19], [0.9, -0.3]],
  lean: [[1.2, 1.1], [0.5, 1], [-1.6, 1], [-2.7, 1.12]], shelf: [[1.2, 0.02], [-2.7, 0.02]],
  creases: [{ y: [[2.4, 0.985], [1, 1.02], [-2.7, 1.06]], out: [[2.3, 0.006], [1.4, 0.01], [-1.4, 0.01], [-2.6, 0.008]], up: 0.12, down: 0.05 }, { y: [[1.1, 0.5], [-1.1, 0.51]], out: [[1.15, 0], [0.8, 0.012], [-0.8, 0.012], [-1.15, 0]], up: 0.06, down: 0.05 }],
  dents: [{ x: 0, y: 0.66, w: 1.1, h: 0.11, deep: 0.01 }, { x: 0.03, y: 1.04, w: 0.08, h: 0.024, deep: 0.02 }, { x: -1.03, y: 1.052, w: 0.08, h: 0.024, deep: 0.02 }],
  front: [[0.25, 2.33], [0.34, 2.42], [0.45, 2.47], [0.6, 2.49], [0.85, 2.49], [1.02, 2.47], [1.1, 2.43], [1.25, 2.3]], sweep: [0.09, 0.09],
  rear: [[0.32, -2.5], [0.42, -2.64], [0.55, -2.69], [0.7, -2.695], [0.78, -2.665], [0.95, -2.655], [1.25, -2.635], [1.5, -2.57], [1.75, -2.48], [1.88, -2.44], [2.0, -2.4]], rearBlur: 0.025, sweepR: [0.05, 0.08],
  round: [[2.4, 0.08], [1.6, 0.06], [1.05, 0.05], [0.6, 0.05], [0.1, 0.075], [-0.8, 0.08], [-2.7, 0.08]],
  nose: [0.07, 0.15], tail: [0.05, 0.1], tops: [1.3, 1.7], flare: [0.028, 0.028], reach: 0.12,
  bonnet: { front: 0.6, back: 0.66, high: 0.022, from: 2.35, to: 1.15 },
};

export function suv(lod: Lod) {
  const c = new Car(SUV, lod), { b } = c, near = c.near;
  c.cut('sill', (x, y, z) => Math.max(y - 0.4, Math.abs(x) - 1.3, 0.5 - z), { m: M.Trim });
  c.glaze({ lift: 0.014, inset: 0.062, front: 1.0, r: 0.03, rear: -2.44, rake: 0.16, posts: [[-0.12, 0.02, 0.1], [-1.18, 0.02, 0.1]], dark: 1, screen: [1.1, 0.42, 0.07], hatch: { half: 0.7, top: 0.6, y0: 1.24, y1: 1.7 }, chrome: true });

  const W = (x: number, z: number) => b.wrap(x, z), R = (x: number, z: number) => b.wrap(x, z, true);
  // A tall mouth in a bright frame, lamps standing on end at the corners, a slim eye above each.
  c.cut('frame', (x, y, z) => Math.max(inside(0.04, 0.56 - y, y - 1.055, z - 0.6 + (1.055 - y) * 0.12), 1.5 - x), { m: M.Chrome, deep: -0.008, wall: [M.Chrome, 0.6] });
  c.cut('mouth', (x, y, z) => Math.max(inside(0.035, 0.585 - y, y - 1.028, z - 0.568 + (1.028 - y) * 0.12), 1.5 - x), { m: M.Grille, deep: 0.05, wall: [M.Trim, 0.35], tag: { v: 2 } }, { of: ['frame'] });
  c.cut('lampF', (x, y, z) => { const w = W(x, z); return inside(0.016, 0.925 - y, y - 1.022 - 0.02 * w, 0.7 - w, w - 1.24); }, near ? { m: M.Pocket, deep: 0.05, wall: [M.Pocket, 0.5] } : { m: M.Day }, { cover: { m: M.Lens } });
  c.cut('blade', (x, y, z) => { const w = W(x, z); return inside(0.014, 0.52 - y, y - 0.875, 0.765 - w - (0.875 - y) * 0.06, w - 0.835 + (0.875 - y) * 0.02); }, near ? { m: M.Pocket, deep: 0.028, wall: [M.Pocket, 0.5] } : { m: M.Day }, { cover: { m: M.Lens } });
  c.cut('below', (x, y, z) => Math.max(inside(0.03, 0.36 - y, y - 0.5, z - 0.66), 1.5 - x), { m: M.Dark, deep: 0.04, wall: [M.Trim, 0.35] });
  c.cut('lip', (x, y) => Math.max(y - 0.345, 1.5 - x), { m: M.Trim });
  c.cut('lampR', (x, y, z) => { const w = R(x, z); return Math.max(inside(0.02, 0.82 - y, y - 1.6, 0.795 - w - Math.max(0, y - 1.2) * -0.1, w - 0.985 - 0.02 * y), x + 1.5); }, near ? { m: M.Red, deep: 0.035, wall: [M.Red, 0.6], tag: { ao: 0.6 } } : { m: M.Tail }, { cover: { m: M.RedLens } });
  c.cut('nook', (x, y, z) => Math.max(inside(0.03, 0.88 - y, y - 1.1, z - 0.33), x + 1.5), { m: M.Paint, deep: 0.02, wall: [M.Paint, 0.5] });
  c.cut('valance', (x, y) => Math.max(y - 0.5, x + 1.6), { m: M.Trim, deep: 0.004, wall: [M.Trim, 0.6] });

  const round = (x: number, y: number) => 0.53 - Math.hypot(x + 1.53, y - 0.402);
  c.seamA.push(c.onSide((x, y) => inside(0.05, x - 1.05, -0.12 - x, 0.42 - y, b.under(x, y) + 0.02)), (x, y, z) => Math.max(inside(0.05, z - 0.83, b.back(x, z) - 2.36, 1.1 - x), 0.9 - y));
  c.seamB.push(c.onSide((x, y) => inside(0.05, x + 0.122, -1.18 + 0.02 * y - x, 0.42 - y, b.under(x, y) + 0.02, round(x, y))));
  c.seamA.push((x, y, z) => Math.max(inside(0.05, z - 0.775, 0.76 - y, y - 1.815), x + 2.0));
  c.seamB.push((x, y, z) => { const w = W(x, z); return Math.max(inside(0.02, 1.6 - x, y - 0.9, 1.0 - w), -1); }, (x, y) => inside(0.02, x + 1.6, y - 0.765), c.onSide((x, y) => Math.hypot(x + 1.98, y - 0.98) - 0.085));

  c.raise(cageFor(SUV)); c.wells(); c.skirt(0, 0.336, 0.43, 0.006); c.mirror(0.88, 1.24, { w: 0.24, h: 0.2, d: 0.11 }); c.handle(0.03, 1.04, M.Chrome, 0.22); c.handle(-1.03, 1.052, M.Chrome, 0.22); c.plate(0.62, 1); c.plate(0.985, -1); c.discs();
  c.wipers(1.1, [{ z: -0.5, to: 0.02, long: 0.66 }, { z: 0.32, to: 0.44, long: 0.55 }]);
  c.cabin({ floor: 0.5, dash: 0.86, hip: 0.86, rows: [0.05, -0.92, -1.75], bench: 3, back: -2.42, head: 1.72, seat: 0.6 });

  const s = c.side, m = c.mid;
  // Rails on the roof, a step under the doors, a small wing over the rear window.
  const rail = (x: number, up: number): V3 => { const z = b.side(x, b.rail(x)) - 0.115, q = b.onTop(x, z).p; return [x, q[1] + up, z]; };
  s.tube(M.Gloss, [0.12, 0.02, -0.4, -1.1, -1.8, -2.18, -2.28].map((x, i) => rail(x, i === 0 || i === 6 ? -0.005 : 0.038)), 0.016, near ? 7 : 4, { flat: 0.8 });
  s.box(M.Trim, [0, 0.355, 0.975], [2.05, 0.045, 0.16], 0.015); if (near) s.tube(M.Steel, [[1.0, 0.374, 1.05], [-1.0, 0.374, 1.05]], 0.006, 5);
  m.loft([[-2.36, 1.868, 0.6], [-2.52, 1.858, 0.58], [-2.6, 1.84, 0.56], [-2.585, 1.822, 0.56], [-2.44, 1.812, 0.6]].map(([x, y, z]) => [-1, -0.8, 0, 0.8, 1].map((k): V3 => [x + 0.05 * k * k, y - 0.045 * k * k, k * z])), M.Paint, { out: (p) => [p[0] + 2.45, (p[1] - 1.84) * 6, 0] });
  if (near) {
    for (const w of [0.82, 0.95, 1.08]) { const q = b.atWrap(w, 0.975), at = plus(q.p, [1, 0, 0], -0.055), ax: V3 = unit([1, -0.03, 0.12]); s.box(M.Chrome, plus(at, [0.004, 0, 0]), [0.02, 0.062, 0.085], 0.01); s.box(M.Beam, plus(at, ax, 0.014), [0.012, 0.036, 0.062], 0.008); }
    s.tube(M.Day, c.along(0.73, 1.19, () => 0.94, 0.012, 9), 0.0062, 5); s.tube(M.Day, Array.from({ length: 9 }, (_, i) => { const y = 0.545 + (0.31 * i) / 8, q = b.atWrap(0.8 - (0.875 - y) * 0.02, y); return plus(q.p, q.n, -0.012); }), 0.011, 6); s.tube(M.Turn, c.along(1.1, 1.21, () => 1.0, 0.014, 4), 0.007, 5, { tag: { w: 1 } });
    s.tube(M.Tail, Array.from({ length: 12 }, (_, i) => { const y = 0.86 + (0.7 * i) / 11, q = b.atWrap(0.86 + (y > 1.2 ? (y - 1.2) * -0.1 : 0), y, true); return plus(q.p, q.n, -0.008); }), 0.0085, 5);
    s.tube(M.Stop, Array.from({ length: 7 }, (_, i) => { const y = 1.08 + (0.36 * i) / 6, q = b.atWrap(0.93 - (y > 1.2 ? (y - 1.2) * 0.06 : 0), y, true); return plus(q.p, q.n, -0.012); }), 0.014, 6); s.tube(M.Turn, [0.95, 1.03].map((y) => { const q = b.atWrap(0.93, y, true); return plus(q.p, q.n, -0.012); }), 0.012, 6, { tag: { w: -1 } }); s.tube(M.White, [0.86, 0.915].map((y) => { const q = b.atWrap(0.93, y, true); return plus(q.p, q.n, -0.012); }), 0.012, 6);
    m.box(M.Stop, [-2.6, 1.832, 0], [0.016, 0.014, 0.42], 0.004); m.box(M.Chrome, [b.onRear(1.135, 0).p[0] - 0.004, 1.135, 0], [0.02, 0.03, 0.72], 0.008);
    s.tube(M.Chrome, [[1.1, 0.985], [1.32, 0.99]].map(([x, y]) => { const q = b.onSide(x, y); return plus(q.p, q.n, 0.002); }), 0.012, 5, { flat: 1 });
    for (const z of [0.6]) s.box(M.Chrome, [-2.62, 0.415, z], [0.12, 0.05, 0.14], 0.018);
    s.box(M.Red, plus(b.onRear(0.62, 0.74).p, [0.002, 0, 0]), [0.02, 0.04, 0.16], 0.006);
    m.loft([0, 0.35, 0.7, 1].map((t) => Array.from({ length: 8 }, (_, j): V3 => { const a = (j / 8) * Math.PI * 2, k = 1 - t; return [-1.9 - 0.07 * t + Math.cos(a) * (0.08 * k + 0.012), 1.895 + 0.066 * Math.sqrt(t), Math.sin(a) * (0.026 * k + 0.004)]; })), M.Paint, { ring: true, out: (p) => [p[0] + 1.92, 0.2, p[2]] });
  }
  return c.done();
}
