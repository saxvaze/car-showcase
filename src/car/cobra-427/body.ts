import { add, aim, place, range, type Shape, steps, type Tag, twice, type V2, type V3 } from '../geo';
import { ARCH, AXLE, cockpit, cooler, gapAt, NOSE, notch, onSide, under, onTop, SIZE, skin, slot, stripe, vent } from './shape';

export const BLACK: Tag = [0.006, 0.006, 0.0065, 0.85];
const arches = (p: V3) => Math.min(...[-AXLE, AXLE].map((z) => Math.hypot(p[2] - z, p[1] - SIZE.wheelRadius))) - ARCH;
/** Everything that is cut out of the skin: cockpit, wheels, side outlets, slots in the nose. */
const keep = (p: V3) => Math.min(p[1] > 0.6 ? cockpit(p[0], p[2]) : 1, p[0] > 0.5 ? arches(p) : 1, p[0] > 0.6 ? Math.min(vent(p[2], p[1]), notch(p[2], p[1])) : 1, p[2] < -1.5 ? Math.min(slot(p[0], p[1]), p[2] > NOSE + 0.06 ? cooler(p[0], p[1]) : 1) : 1);

/** The scoop on the bonnet: how high it stands there, open towards the front. `u` runs back, `v` from the middle to its side. */
const HUMP = { from: -0.92, to: -0.34, wide: 0.212, high: 0.056 };
const hump = (u: number, v: number): V3 => {
  const z = HUMP.from + (HUMP.to - HUMP.from) * u, x = HUMP.wide * v * (1 - 0.12 * u), high = HUMP.high * (1 - u ** 2.6) ** 1.3 + 0.001;
  return [x, onTop(Math.max(0.004, x), z).p[1] + high * (1 - v ** 5) ** 0.7 - 0.0015, z - 0.05 * (1 - u) * (1 - 0.6 * v * v) * (1 - v ** 6)];
};

export function painted(paint: Shape, chrome: Shape, dark: Shape, hide: Shape) {
  const thin = <T,>(line: T[], n: number) => line.filter((_, i) => i % n === 0 || i === line.length - 1), tag = (p: V3): Tag => [gapAt(p), p[1] < 0.24 && Math.abs(p[2]) < 1.5 ? 0.15 : 1, stripe(p[0]), 0];
  twice([paint, chrome, dark, hide], () => {
    for (const line of paint.surface(skin, steps(skin.nu - 1, 4), steps(skin.nv - 1, 7), { keep, tag })) {
      const c = line.reduce((a, q) => add(a, q.p, 1 / line.length), [0, 0, 0] as V3), rim = thin(line, 3).map((q) => add(q.p, q.n, -0.006));
      // The cockpit wears a padded roll, the wheel openings a rounded lip.
      if (c[1] > 0.75) hide.tube(thin(line, 3).map((q) => add(q.p, q.n, 0.001)), 0.0095, 12, { tag: [1, 0, 1, 0] });
      else if (line.length > 20) paint.tube(rim, 0.0085, 10, { tag: [1, 1, -1, 0] });
    }
    // Scoop: its skin, a rolled front edge, darkness inside.
    const rows = range(0, 1, 26), cols = range(0, 1, 22), grid = rows.map((u) => cols.map((v) => hump(u, v)));
    paint.skin(grid, { tag: (_i, _j, p) => [1, 1, stripe(p[0]), 0] });
    paint.tube(grid[0].map((p) => add(p, [0, -0.004, 0])), 0.0055, 8, { tag: (_i, _j, p) => [1, 1, stripe(p[0]), 0] });
    dark.skin(grid[0].map((p) => [add(p, [0, -0.003, 0.03]), [p[0], onTop(Math.max(0.004, p[0]), -0.9).p[1] - 0.012, -0.9]]), { tag: BLACK });
    dark.skin(grid.slice(0, 5).map((r) => r.map((p) => add(p, [0, -0.005, 0.002]))), { tag: BLACK });
    // Outlet behind the wheel: five bright blades standing open.
    for (const k of range(0, 1, 5)) chrome.box(0.02, 0.122, 0.034, 0.003, place(0.782, 0.5685, -0.718 + 0.168 * k, 0, 0.75), { tag: [0.16, 0, 0, 0] });
    dark.box(0.01, 0.2, 0.3, 0.003, place(0.735, 0.57, -0.63), { tag: BLACK }); dark.box(0.01, 0.16, 0.24, 0.003, place(0.68, 0.35, -0.61), { tag: BLACK }); dark.box(0.08, 0.01, 0.24, 0.003, place(0.72, 0.42, -0.61), { tag: BLACK });
    dark.box(0.11, 0.21, 0.01, 0.003, place(0.445, 0.452, -1.712), { tag: BLACK });
    // Wells: a dark arch from the inside out to the skin, wherever that is, and a wall behind the wheel.
    for (const z of [-AXLE, AXLE]) {
      dark.skin(range(0, 1, 60).map((t) => { const a = Math.PI * (-0.115 + 1.23 * t), c = z - Math.cos(a) * 0.4, y = SIZE.wheelRadius + Math.sin(a) * 0.4, e = onSide(c, Math.max(0.33, y)).p[0] - 0.01; return [0, 0.35, 0.7, 1].map((k): V3 => { const x = 0.44 + (e - 0.44) * k; return [x, Math.max(under(x, c) + 0.012, y), c]; }); }), { tag: BLACK });
      dark.lathe([[0, 0], [0.402, 0]], 48, aim([0.44, SIZE.wheelRadius, z], [1, 0, 0]), { tag: BLACK, arc: z < 0 ? [Math.PI * 0.4, Math.PI * 1.6] : [Math.PI * 0.47, Math.PI * 1.53] });
      // A lining right behind the painted edge, or one looks past it into nothing.
      dark.skin(range(0, 1, 60).map((t) => { const a = Math.PI * (-0.03 + 1.06 * t); return [0.389, 0.41, 0.435].map((r): V3 => { const c = z - Math.cos(a) * r, y = SIZE.wheelRadius + Math.sin(a) * r; return [onSide(c, y).p[0] - 0.006, y, c]; }); }), { tag: BLACK });
    }
    dark.skin([-1.66, -1.53].map((z) => [0, 0.35, 0.62].map((x): V3 => [x, under(x, z) + 0.012, z])), { tag: BLACK });
    // Mouth: a round duct running back to the radiator.
    const lip = range(0, skin.nv - 1, 40).map((v) => skin(0.3, v)); dark.skin(lip.map((p) => [p, [p[0] * 0.97, p[1], NOSE + 0.26]]), { tag: BLACK });
  });
  const back = range(0, 1, 40).map((t): V2 => { const p = skin(0.3, t * (skin.nv - 1)); return [p[0] * 0.98, p[1]]; });
  dark.fan([...back, ...back.slice(1, -1).reverse().map(([x, y]): V2 => [-x, y])].map(([x, y]): V3 => [x, y, NOSE + 0.24]), false, [0.012, 0.012, 0.013, 0.5]);
  for (const x of range(-0.3, 0.3, 40)) { const h = 0.137 * Math.sqrt(Math.max(0, 1 - (x / 0.335) ** 2)); dark.box(0.003, h * 2, 0.012, 0.001, place(x, 0.452, NOSE + 0.23), { tag: [0.05, 0.05, 0.052, 0.4], seg: 1 }); }
  dark.box(0.44, 0.09, 0.01, 0.003, place(0, 0.236, -1.63), { tag: BLACK }); dark.box(0.42, 0.006, 0.075, 0.002, place(0, 0.196, -1.665), { tag: BLACK }); for (const y of range(0.215, 0.256, 4)) dark.box(0.38, 0.003, 0.01, 0.001, place(0, y, -1.645), { tag: [0.05, 0.05, 0.052, 0.4], seg: 1 });
}
