import { add, even, range, type Shape, through, type Tag, type V2, type V3 } from '../geo';
import { AXLE, lower, onSide, stationAt, type Spot } from './shape';

/** How far out the painted skin is here. */
const side = (z: number, y: number) => onSide(z, y).p[0];
const black: Tag = [0.006, 0.006, 0.006, 0.85];

/** Floor, wheel wells and the rolled lip of the front arch, so that nothing shines through from below. */
export function underneath(dark: Shape, paint: Shape, arch: Spot[]) {
  const lip = even(through(arch.map((q) => [...q.p])), 90).map((a) => a as V3);
  paint.both(() => paint.skin(lip.map((p) => [p, [p[0] - 0.004, p[1] + 0.0005, p[2]], [p[0] - 0.02, p[1] + 0.003, p[2]], [p[0] - 0.026, p[1] + 0.012, p[2]]] as V3[]), { tag: [1, 0.6, 0, 0] }));
  const well = (z: number, front: boolean) => {
    const arc = range(0, 1, 30).map((t): V2 => { const a = Math.PI * (1 - t); return [z - Math.cos(a) * -0.5 * (front ? 0.98 : 0.86), Math.max(0.2, 0.36 + Math.sin(a) * 0.405)]; });
    const line: V2[] = [[arc[0][0] - 0.002, 0.22], ...arc, [arc[arc.length - 1][0] + 0.002, 0.22]];
    dark.skin(line.map(([c, y]) => { const e = Math.min(0.95, side(c, Math.min(0.7, y)) - 0.03); return [e, 0.88, 0.75, 0.56].map((x, i): V3 => [Math.min(x, e - i * 0.002), y, c]); }), { tag: black });
    dark.skin(line.map(([c, y]) => [Math.max(y, 0.202), 0.2].map((h): V3 => [0.565, h, c])), { tag: black });
    // Closes the space between the body's skin and the well.
    if (front) dark.skin(range(0, 1, 60).map((t) => { const p = lip[Math.round(t * 90)], a = Math.PI * t, q0: V3 = [0.955, Math.max(p[1], 0.36 + Math.sin(a) * 0.42), z + Math.cos(a) * 0.52], q: V3 = [Math.min(0.955, side(q0[2], q0[1]) - 0.03), q0[1], q0[2]]; return [add(p, [-0.024, 0.008, 0]), add(q, [0.0, 0.005, 0])]; }), { tag: black });
  };
  dark.both(() => {
    well(-AXLE, true); well(AXLE, false);
    // Floor: follows the sills.
    const sill = (z: number): V3 => lower(stationAt(lower, 9, z), 9);
    dark.skin([...range(-1.16, 1.18, 8)].map((z) => { const e = sill(z); return [e, [0.6, e[1] - 0.005, z], [0.3, e[1] - 0.012, z], [0, e[1] - 0.012, z]] as V3[]; }), { tag: black });
    dark.skin([...range(2.1, 2.95, 5)].map((z) => { const e = sill(z); return [e, [0.6, e[1] - 0.01, z], [0.3, e[1] - 0.05, z], [0, e[1] - 0.06, z]] as V3[]; }), { tag: black });
    dark.skin(range(1.18, 2.1, 5).map((z) => { const e = sill(z); return [[0.57, e[1] - 0.01, z], [0.3, e[1] - 0.02, z], [0, e[1] - 0.02, z]] as V3[]; }), { tag: black });
    dark.skin(range(-2.42, -1.16, 6).map((z) => [[0.57, 0.24, z], [0.3, 0.2, z], [0, 0.2, z]] as V3[]), { tag: black });
    dark.skin([[0.9, 0.31, -2.4], [0.9, 0.31, -2.17]].map(([x, y, z]) => [[x, y, z], [0.57, 0.26, z], [0, 0.22, z]] as V3[]), { tag: black });
    // Axle, differential, a pair of silencers: a hint of something down there.
    dark.tube([[0, 0.34, AXLE], [0.7, 0.35, AXLE]], 0.045, 10, { tag: black }); dark.tube(range(0, 1, 8).map((t): V3 => [0.42, 0.2 + 0.17 * t * t, 1.2 + 1.68 * t]), 0.03, 10, { tag: [0.05, 0.048, 0.045, 0.5] });
    dark.tube([[0.5, 0.3, -AXLE], [0.7, 0.35, -AXLE]], 0.05, 10, { tag: black });
  });
}
