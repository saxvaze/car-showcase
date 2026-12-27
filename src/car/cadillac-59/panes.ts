import { backlight, sideGlass, windscreen, rail } from './shape';
import { range, type Shape, type V3 } from '../geo';

/** All glass. tag: how green the edge is, 0 in the middle to 1 at the rim. */
export function panes(s: Shape) {
  const rim = (u: number, v: number, wide = 0.05) => { const e = Math.min(u, 1 - u, 1 - v); return Math.max(0, 1 - e / wide); };
  s.both(() => {
    s.surface((u, v) => windscreen(u, v), range(0, 1, 26), range(0, 1, 46), { tag: (_p, _n, u, v) => [rim(u, v), 0, 0, 0] });
    s.surface((u, v) => backlight(u, v), range(0, 1, 26), range(0, 1, 40), { tag: (_p, _n, u, v) => [rim(u, v), 0, 0, 0], flip: true });
    // Side glass: vent window, door, quarter. The top follows the roof edge.
    const topAt = (z: number) => { let a = 0, b = 1; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (rail(m)[2] < z) a = m; else b = m; } return rail(a)[1] - 0.004; };
    const pane = (z0: number, z1: number, n: number) => s.surface((u, v): V3 => { const z = z0 + (z1 - z0) * u, y0 = 0.925, y1 = Math.max(topAt(z), y0 + 0.004); return sideGlass(z, y0 + (y1 - y0) * v); }, range(0, 1, n), range(0, 1, 10), { tag: (_p, _n, u, v) => [Math.max(0, 1 - (1 - v) / 0.04, 1 - u / 0.02, 1 - (1 - u) / 0.02) * 0.7, 0, 0, 0], flip: true });
    pane(-0.36, -0.17, 6); pane(-0.165, 0.542, 20); pane(0.55, 1.43, 26);
  });
}
