import { M, Model } from './model';
import { plus, type V3 } from './shell';

/** One wheel at the right side of a car, turning round z, outside face at positive z. `w` marks what does not turn, `u` the bright front of the spokes. */
export function wheel(): Model {
  const m = new Model(), Z: V3 = [0, 0, 1], O: V3 = [0, 0, 0], R = 0.338, half = 0.112, rim = 0.236;
  // Tyre: shoulders, a belly, and the bead that sits in the rim.
  m.spin(M.Tyre, O, Z, [[rim - 0.004, half - 0.022], [rim + 0.012, half - 0.006], [rim + 0.045, half + 0.004], [R - 0.022, half - 0.004], [R - 0.006, half - 0.018], [R, half - 0.045], [R, -half + 0.045], [R - 0.012, -half + 0.012], [rim + 0.04, -half]], 34, { crease: 0.9, inside: true });
  // Rim: a lip that catches the light, the drop behind it, and the barrel.
  m.spin(M.Rim, O, Z, [[rim - 0.03, 0.0], [rim - 0.024, half - 0.05], [rim - 0.014, half - 0.026]].reverse() as [number, number][], 30, { crease: 0.9, tag: (i) => ({ ao: [1, 0.55, 0.22][i] }) });
  m.spin(M.Rim, O, Z, [[rim - 0.014, half - 0.026], [rim - 0.01, half - 0.014], [rim - 0.001, half - 0.013], [rim + 0.001, half - 0.022]], 34, { crease: 1, inside: true, tag: () => ({ u: 1 }) });
  // Ten spokes in five pairs, wide at the hub, hollow behind.
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const a0 = (i / 5) * Math.PI * 2, at = (r: number, off: number, z: number): V3 => { const c = Math.cos(a0), e = Math.sin(a0); return [c * r - e * off, e * r + c * off, z]; };
    const st: [number, number, number, number, number][] = [[0.045, 0.013, 0.017, 0.062, 0.03], [0.1, 0.021, 0.0125, 0.075, 0.03], [0.17, 0.034, 0.0105, 0.085, 0.024], [rim - 0.012, 0.047, 0.014, half - 0.021, 0.018]];
    const rows = st.map(([r, off, w, z, d]) => [at(r, s * off - w, z - d), at(r, s * off - w, z - 0.004), at(r, s * off - w + 0.004, z), at(r, s * off + w - 0.004, z), at(r, s * off + w, z - 0.004), at(r, s * off + w, z - d)]);
    m.loft(rows, M.Rim, { crease: 0.5, out: (p) => plus(p, [0, 0, -0.04]).map((v, k) => (k === 2 ? v + 0.02 : v - at(Math.hypot(p[0], p[1]), s * 0.03, 0)[k])) as V3, tag: (_, c) => ({ u: c >= 2 && c <= 3 ? 1 : 0, ao: c === 0 || c === 5 ? 0.35 : 1 }) });
  }
  m.spin(M.Rim, O, Z, [[0.0005, 0.076], [0.03, 0.075], [0.034, 0.068], [0.056, 0.064], [0.062, 0.03]], 20, { crease: 0.5, inside: true, tag: (i) => ({ ao: i > 3 ? 0.4 : 1, u: 0.3 }) });
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.3; m.spin(M.Dark, [Math.cos(a) * 0.047, Math.sin(a) * 0.047, 0], Z, [[0.0005, 0.0672], [0.0075, 0.0672]], 6, { inside: true }); }
  // Brake disc with its bell, and the caliper gripping it.
  m.spin(M.Disc, O, Z, [[0.075, 0.03], [0.08, 0.018], [0.165, 0.018], [0.165, -0.006]], 24, { crease: 0.4, inside: true, tag: () => ({ ao: 0.75 }) });
  m.spin(M.Under, O, Z, [[0.0005, -0.02], [rim - 0.03, -0.02]], 12, { inside: true, tag: () => ({ ao: 0.4 }) });
  const c = new Model(); c.loft([-0.42, -0.36, 0, 0.36, 0.42].map((a, i) => { const e = i === 0 || i === 4, P = (r: number, z: number): V3 => [Math.cos(a + 0.35) * r, Math.sin(a + 0.35) * r, z]; return [P(0.1, 0.012), P(0.104, e ? 0.03 : 0.042), P(0.172, e ? 0.03 : 0.042), P(0.186, 0.02), P(0.186, -0.01)]; }), M.Caliper, { out: () => [0, 0, 1], tag: { w: 1, ao: 0.85 }, crease: 0.5 });
  m.take(c); return m;
}
