import { add, aim, even, keyed, place, range, type Shape, through, twice, unit, type Tag, type V2, type V3 } from './geo';

/** Lamp glass tells its shader what it is: kind, side, and where on the lens (uv, -1..1). */
export const LAMP = { head: 0, park: 1, bullet: 2, ring: 3, reverse: 4 } as const;
const lens = (kind: number, side: number): Tag => [kind, side, 0, 0];

export const HEADLAMPS: V3[] = [[0.645, 0.626, -2.5], [0.853, 0.626, -2.494]];
const FOGS: { at: V3; dir: V3; r: number; wide: number }[] = [{ at: [0.65, 0.326, -2.588], dir: [0.02, 0.02, -1], r: 0.061, wide: 1 }, { at: [0.854, 0.326, -2.566], dir: [0.16, 0.02, -1], r: 0.066, wide: 1.3 }];

/** Front of the bumper seen from above, from the middle round to the wheel, with height of its middle, half height and depth. */
const bumper = keyed([
  [0, 0, -2.592, 0.283, 0.05, 0.05], [0.12, 0.28, -2.589, 0.283, 0.05, 0.05], [0.24, 0.5, -2.58, 0.287, 0.053, 0.052], [0.3, 0.575, -2.572, 0.308, 0.075, 0.056], [0.36, 0.652, -2.565, 0.326, 0.092, 0.06], [0.42, 0.75, -2.556, 0.327, 0.082, 0.058], [0.49, 0.855, -2.537, 0.327, 0.099, 0.06],
  [0.55, 0.932, -2.482, 0.33, 0.088, 0.056], [0.62, 0.972, -2.4, 0.338, 0.073, 0.052], [0.75, 0.99, -2.26, 0.351, 0.06, 0.05], [0.95, 0.992, -2.09, 0.364, 0.05, 0.045], [1, 0.984, -2.052, 0.366, 0.045, 0.02]]);

/** The long bar between the two storeys of the grille, sweeping round under the headlamps to the wheel. */
const gull = keyed([[0, 0, 0.475, -2.505, 1], [0.24, 0.42, 0.475, -2.5, 1], [0.32, 0.56, 0.473, -2.503, 1.12], [0.44, 0.76, 0.468, -2.505, 1.25], [0.53, 0.88, 0.468, -2.478, 1.25], [0.6, 0.945, 0.472, -2.41, 1.15], [0.68, 0.98, 0.479, -2.3, 1], [0.85, 0.991, 0.49, -2.15, 0.9], [1, 0.99, 0.499, -2.045, 0.8]]);

export function frontEnd(s: Shape, dark: Shape, lamps: Shape) {
  const black: Tag = [0.006, 0.006, 0.0065, 0.5];
  // Bumper: one skin, swelling where the lamps sit. Its face is bent: the upper half looks at the sky, the lower half at the road.
  const ring: V2[] = [[-1, 0.72], [-0.75, 0.93], [-0.4, 1], [-0.1, 0.93], [0.02, 0.72], [0.045, 0.4], [0.04, 0.12], [0.02, -0.25], [-0.05, -0.62], [-0.2, -0.88], [-0.45, -1], [-0.8, -0.96], [-1, -0.8]];
  const prof = even(through(ring), 40).reverse() as V2[];
  twice([s, lamps], () => {
    const T = range(0, 1, 120), at = (t: number) => bumper(t), rows = T.map((t) => { const [x, z, y, h, d] = at(t), e = 0.004, a = at(Math.max(0, t - e)), b = at(Math.min(1, t + e)), dir = unit([b[0] - a[0], 0, b[1] - a[1]]), out: V3 = t < 0.002 ? [0, 0, -1] : [-dir[2] * -1, 0, -dir[0]]; return prof.map(([p, q]): V3 => [Math.max(0, x + out[0] * p * d), y + q * h, z + out[2] * p * d]); });
    s.skin(rows, { flip: true });
    const last = rows[rows.length - 1]; s.fan(last, true);
    // The small keel between the two lamps.
    const keel = range(-0.075, 0.095, 10).map((y): V3 => [0.752, 0.327 + y, -2.56 - 0.022 * Math.sqrt(Math.max(0, 1 - (y / 0.1) ** 2))]); s.sweep(keel, [[-0.03, -0.02], [-0.004, -0.013], [0.012, 0], [-0.004, 0.013], [-0.03, 0.02]], [0, 0, -1], { sharp: [2], caps: true });
    for (const [i, f] of FOGS.entries()) {
      const m = aim(f.at, f.dir), r = f.r, oval: [number, number] = [f.wide, 1];
      s.lathe([[r * 1.34, -0.045], [r * 1.33, -0.012], [r * 1.24, 0.008], [r * 1.12, 0.014], [r * 1.03, 0.01], [r, 0], [r * 0.99, -0.012]], 44, m, { oval });
      lamps.lathe([[r * 1.01, -0.004], [r * 0.86, 0.004], [r * 0.6, 0.0095], [r * 0.3, 0.0125], [0, 0.0135]], 40, m, { oval, tag: lens(LAMP.park, i === 1 ? 1 : 0.5), uv: (a, j) => { const k = [1, 0.86, 0.6, 0.3, 0][j], g = (a / 40) * Math.PI * 2; return [Math.cos(g) * k, Math.sin(g) * k]; } });
    }
  });

  // Headlamps: two sealed beams in deep bright rims joined by a waist.
  twice([s, lamps], () => {
    for (const [i, c] of HEADLAMPS.entries()) {
      const m = aim(c, i ? [0.05, 0, -1] : [0, 0, -1]);
      s.lathe([[0.096, -0.075], [0.0955, -0.03], [0.094, -0.004], [0.0905, 0.01], [0.085, 0.0145], [0.0795, 0.0115], [0.0755, 0.002], [0.074, -0.008]], 56, m);
      s.lathe([[0.0775, 0.006], [0.0765, 0.0095], [0.0745, 0.0095], [0.0735, 0.005]], 56, m);
      lamps.lathe([[0.0745, 0.0], [0.069, 0.005], [0.055, 0.0105], [0.036, 0.0145], [0.018, 0.0165], [0, 0.017]], 48, m, { tag: lens(LAMP.head, 1), uv: (a, j) => { const k = [1, 0.93, 0.74, 0.48, 0.24, 0][j], g = (a / 48) * Math.PI * 2; return [Math.cos(g) * k, Math.sin(g) * k]; } });
    }
    const mid = (HEADLAMPS[0][0] + HEADLAMPS[1][0]) / 2, half = (HEADLAMPS[1][0] - HEADLAMPS[0][0]) / 2;
    s.skin(range(-0.062, 0.078, 14).map((y) => { const w = half - Math.sqrt(Math.max(0, 0.0925 ** 2 - y * y)) + 0.004; return range(-1, 1, 10).map((k): V3 => [mid + k * w, 0.626 + y, -2.496 + 0.016 * (1 - k * k) - 0.012 * k * k]); }), {});
  });

  // Behind everything: black, so that the bright parts stand in front of depth.
  dark.both(() => {
    dark.skin(range(0.27, 0.71, 4).map((y) => [0, 0.2, 0.4, 0.56, 0.75, 0.86, 0.94, 0.962, 0.964].map((x, i): V3 => [x, y, [-2.4, -2.4, -2.395, -2.39, -2.39, -2.37, -2.3, -2.18, -2.03][i]])), { tag: black, flip: true });
    // Painted-black face between the bonnet's lip and the top bar.
    dark.skin([0.716, 0.7, 0.66, 0.645].map((y, i) => range(0, 0.6, 8).map((x): V3 => [x, y, -2.47 + 0.03 * (x / 0.5) ** 2 + (i === 0 ? 0.03 : 0)])), { tag: [0.008, 0.008, 0.009, 0.25] });
  });

  s.both(() => {
    // Top bar and the long gull-wing bar.
    s.sweep(range(0, 0.6, 14).map((x): V3 => [x, 0.652, -2.466 + 0.03 * (x / 0.5) ** 2]), even(through<V2>([[-0.02, -0.0175], [0.003, -0.019], [0.0155, -0.009], [0.0165, 0.004], [0.008, 0.0155], [-0.02, 0.0175]], false), 18) as V2[], [0, 0, -1]);
    const G = range(0, 1, 100).map((t) => gull(t)), g = G.map(([x, y, z]): V3 => [x, y, z]);
    const wing = even(through<V2>([[-0.045, 0.012], [-0.02, 0.0175], [0.004, 0.0135], [0.0145, 0.0], [0.009, -0.0125], [-0.012, -0.0175], [-0.045, -0.015]]), 22).reverse() as V2[];
    s.sweep(g, wing, (i) => { const a = g[Math.max(0, i - 1)], b = g[Math.min(100, i + 1)], d = unit([b[0] - a[0], 0, b[2] - a[2]]); return i < 1 ? [0, 0, -1] : [d[2], 0, -d[0]]; }, { caps: true, scale: (t) => gull(t)[3] });
  });

  // The jewelled mesh: thin bars crossing, a bright bead on every crossing, two storeys with the same rhythm.
  const upperZ = (x: number) => -2.452 + 0.03 * (x / 0.5) ** 2, bead: V2[] = [[0.0072, -0.004], [0.0078, 0.002], [0.0066, 0.008], [0.0035, 0.0118], [0, 0.0128]];
  s.both(() => {
    const wire = (p: V3[], w: number, out: V3 | ((i: number) => V3)) => s.sweep(p, [[-0.006, -w], [0.002, -w], [0.0042, 0], [0.002, w], [-0.006, w]], out, { sharp: [2] });
    const top = [0.622, 0.589, 0.556, 0.523];
    for (const y of top) wire(range(0, 0.6, 10).map((x) => [x, y, upperZ(x)]), 0.0017, [0, 0, -1]);
    for (let i = 0; i < 12; i++) { const x = 0.0245 + i * 0.049; wire([0.642, 0.6, 0.55, 0.49].map((y) => [x, y, upperZ(x) - 0.002]), 0.0019, [0, 0, -1]); for (const y of top) s.lathe(bead, 9, aim([x, y, upperZ(x) - 0.004], [0, 0.12, -1])); }
    // A second, finer layer deeper in.
    for (const y of [0.605, 0.572, 0.539, 0.506]) wire(range(0, 0.6, 6).map((x) => [x, y, upperZ(x) + 0.03]), 0.0035, [0, 0, -1]);

    // Lower storey follows the bar round the corner; its height closes towards the wheel.
    const lane = keyed([[0, 0, -2.475, 0.35, 0.452], [0.44, 0.44, -2.468, 0.35, 0.452], [0.72, 0.72, -2.47, 0.39, 0.45], [0.86, 0.85, -2.452, 0.425, 0.45], [0.97, 0.93, -2.38, 0.43, 0.456], [1.1, 0.962, -2.27, 0.422, 0.462], [1.33, 0.968, -2.05, 0.42, 0.472]]);
    const facing = (t: number): V3 => { const a = lane(t - 0.01), b = lane(t + 0.01), d = unit([b[0] - a[0], 0, b[1] - a[1]]); return t < 0.02 ? [0, 0, -1] : [-d[2], 0, d[0]].map((c, i) => (i === 2 ? -c : c)) as V3; };
    const face = (t: number): V3 => { const f = facing(t); return [Math.abs(f[0]), 0, -Math.abs(f[2])]; };
    for (const k of [0.12, 0.42, 0.72, 0.97]) { const p = range(0, 1.32, 70).map((t): V3 => { const [x, z, a, b] = lane(t); return [x, a + (b - a) * k, z]; }); wire(p, 0.0017, (i) => face((1.32 * i) / 70)); }
    for (let i = 0; i < 23; i++) { const t = 0.0245 + i * 0.049, [x, z, a, b] = lane(t), f = face(t); wire([1, 0.66, 0.33, 0].map((k): V3 => [x + f[0] * 0.002, a + (b - a) * k, z + f[2] * 0.002]), 0.0019, f); if (t < 0.9) for (const k of [0.12, 0.42, 0.72]) s.lathe(bead, 9, aim([x + f[0] * 0.004, a + (b - a) * k, z + f[2] * 0.004], add(f, [0, 0.12, 0]))); }
    // Five bright blocks at the side, just ahead of the wheel.
    for (let i = 0; i < 5; i++) {
      const t = 1.1 + i * 0.047, [x, z, a, b] = lane(t), y = (a + b) / 2, h = (b - a) * 0.46, w = 0.0205, r = 0.004, ring: V3[] = [];
      for (const [cy, cz, a0] of [[1, 1, 0], [1, -1, 1], [-1, -1, 2], [-1, 1, 3]]) for (let j = 0; j <= 3; j++) { const g = ((a0 + j / 3) * Math.PI) / 2; ring.push([x + 0.012, y + cy * (h - r) + Math.cos(g) * r, z + cz * (w - r) + Math.sin(g) * r]); }
      ring.push(ring[0]); s.sweep(ring, [[-0.014, -0.0028], [0.001, -0.0028], [0.0035, 0], [0.001, 0.0028], [-0.014, 0.0028]], [1, 0, 0], { closed: true });
      // A cushion of bright metal in each frame, split by a thin bar.
      s.skin(range(-1, 1, 6).map((p) => range(-1, 1, 6).map((q): V3 => [x + 0.001 + 0.01 * (1 - p ** 4) * (1 - q ** 4), y + p * h * 0.86, z + q * w * 0.84])), { flip: true }); s.box(0.004, 0.0035, 2 * w, 0.001, place(x + 0.0125, y, z));
    }
  });

  // Plate frame.
  const w = 0.16, h = 0.087, rim: V3[] = []; for (const [cx, cy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 5; i++) { const a = ((a0 + i / 5) * Math.PI) / 2; rim.push([cx * (w - 0.016) + Math.cos(a) * 0.016, 0.318 + cy * (h - 0.016) + Math.sin(a) * 0.016, -2.606]); }
  rim.push(rim[0]); s.sweep(rim, [[-0.012, -0.008], [0.004, -0.008], [0.0075, 0], [0.004, 0.008], [-0.012, 0.008]], [0, 0, -1], { closed: true });
  s.box(2 * w, 2 * h, 0.02, 0.004, place(0, 0.318, -2.594));
}
