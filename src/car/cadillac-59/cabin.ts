import { add, aim, even, place, range, type Shape, through, type Tag, type V2, type V3 } from '../geo';
import { onRow, LINE, roof, screenFoot, sideGlass } from './shape';

/** Leather tags: how light it is, how strong the pleats are, occlusion, spare. */
const hide = (light = 1, pleat = 0, ao = 0.75): Tag => [light, pleat, ao, 0];
const CARPET: Tag = [0.022, 0.004, 0.006, 0.95], VINYL: Tag = [0.05, 0.007, 0.011, 0.55], CREAM: Tag = [0.11, 0.075, 0.07, 0.85], BLACK: Tag = [0.008, 0.008, 0.009, 0.4];

/** A cushion: the outline `[z, y]` seen from the side, drawn from x0 to x1 with rounded ends. */
function cushion(s: Shape, outline: V2[], x0: number, x1: number, r: number, tag: Tag, seg = 40) {
  const p = even(through(outline, true), seg) as V2[], c = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]), X: [number, number][] = [];
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); X.push([x0 + r * (1 - Math.sin(a)), r * (1 - Math.cos(a))]); }
  X.reverse(); X.forEach((q) => (q[1] = r - Math.sqrt(Math.max(0, r * r - (x0 + r - q[0]) ** 2)))); const left = X.map(([x, k]): [number, number] => [x, k]).sort((a, b) => a[0] - b[0]), right = left.map(([x, k]): [number, number] => [x1 - (x - x0), k]).reverse(), all = [...left, ...range(x0 + r, x1 - r, 5).slice(1, -1).map((x): [number, number] => [x, 0]), ...right];
  s.skin(all.map(([x, k]) => p.map(([z, y]): V3 => { const dz = z - c[0], dy = y - c[1], l = Math.hypot(dz, dy) || 1, q = Math.max(0, l - k) / l; return [x, c[1] + dy * q, c[0] + dz * q]; })), { closedV: true, tag, uv: (i, j) => [all[i][0], j / seg], flip: true });
}

export function interior(hides: Shape, dark: Shape, s: Shape, decal: Shape) {
  // Front bench: cushion and backrest, each in two halves, a rolled top edge as on the real one.
  hides.both(() => {
    cushion(hides, [[0.02, 0.44], [0.05, 0.545], [0.16, 0.575], [0.36, 0.56], [0.54, 0.53], [0.58, 0.46], [0.5, 0.4], [0.2, 0.38]], 0.012, 0.76, 0.04, hide(1, 1));
    cushion(hides, [[0.47, 0.5], [0.5, 0.62], [0.545, 0.76], [0.59, 0.865], [0.625, 0.905], [0.68, 0.905], [0.71, 0.86], [0.7, 0.72], [0.66, 0.52], [0.56, 0.45]], 0.012, 0.77, 0.045, hide(1, 0.6));
    cushion(hides, [[0.58, 0.885], [0.595, 0.935], [0.635, 0.957], [0.685, 0.945], [0.71, 0.9], [0.68, 0.865], [0.62, 0.858]], 0.0, 0.765, 0.035, hide(1.1));
    // Back bench and the shelf under the rear window.
    cushion(hides, [[1.0, 0.44], [1.02, 0.54], [1.12, 0.565], [1.34, 0.55], [1.42, 0.5], [1.3, 0.4]], 0.0, 0.74, 0.05, hide(1, 1)); cushion(hides, [[1.3, 0.52], [1.34, 0.7], [1.39, 0.86], [1.43, 0.915], [1.5, 0.92], [1.52, 0.8], [1.46, 0.5]], 0.0, 0.73, 0.05, hide(1, 0.6));
    hides.skin(range(1.44, 1.8, 5).map((z) => range(0, 1, 8).map((k): V3 => [k * (z < 1.5 ? 0.79 : 0.79 - 0.85 * (z - 1.5) ** 1.6), 0.918 + 0.05 * (z - 1.44) / 0.36, z])), { tag: hide(0.8, 0, 0.7), flip: false });
    // Doors and rear quarters: smooth above, pleated below, bright strips between.
    const card = (z: number, y: number): V3 => { const b = onRow(LINE, z).p; return [Math.min(b[0], 0.88) - 0.05 - 0.035 * Math.max(0, 0.75 - y), y, z]; };
    hides.skin(range(-0.7, 1.42, 34).map((z) => [0.94, 0.925, 0.9, 0.8, 0.7, 0.55, 0.42, 0.3].map((y, j): V3 => { const p = card(z, Math.min(y, onRow(LINE, z).p[1] - 0.003)); return [p[0] + (j === 0 ? 0.035 : j === 1 ? 0.008 : 0), p[1], p[2]]; })), { tag: (_, j) => hide(1, j > 3 ? 1 : 0, 0.8), uv: (i, j) => [i * 0.062, j / 7], flip: false });
    cushion(hides, [[0.0, 0.665], [0.03, 0.7], [0.25, 0.705], [0.42, 0.7], [0.45, 0.665], [0.4, 0.63], [0.05, 0.63]], 0.74, 0.83, 0.025, hide(1.05));
    for (const k of [0, 1]) s.sweep(even(through<V3>([[-0.62, 0.79], [-0.34, 0.79], [-0.27, 0.775], [-0.24, 0.72]].map(([z, y]) => add(card(z + k * 0.018, y - (z < -0.3 ? k * 0.018 : 0)), [-0.001, 0, 0]))), 20), [[-0.003, -0.004], [0.002, -0.004], [0.004, 0], [0.002, 0.004], [-0.003, 0.004]], [-1, 0, 0], { caps: true });
    for (const y of [0.76, 0.785]) s.sweep([0.02, 0.15, 0.35, 0.53].map((z): V3 => add(card(z, y), [-0.001, 0, 0])), [[-0.003, -0.004], [0.002, -0.004], [0.004, 0], [0.002, 0.004], [-0.003, 0.004]], [-1, 0, 0], { caps: true }); s.sweep([0.62, 0.9, 1.15].map((z): V3 => add(card(z, 0.775), [-0.001, 0, 0])), [[-0.003, -0.008], [0.002, -0.008], [0.004, 0], [0.002, 0.008], [-0.003, 0.008]], [-1, 0, 0], { caps: true });
    { const c = card(-0.12, 0.735); s.lathe([[0.017, 0], [0.016, 0.01], [0.006, 0.016], [0, 0.016]], 16, aim(c, [-1, 0, 0])); s.tube([add(c, [-0.016, 0, 0]), add(c, [-0.024, 0.03, 0.03]), add(c, [-0.03, 0.045, 0.06])], 0.005, 8); }
    // Dashboard: padded top reaching to the glass, rounded brow, face falling away.
    const X = range(0, 0.83, 16);
    hides.skin(X.map((x) => { let t = 0, u = 1; for (let i = 0; i < 24; i++) { const m = (t + u) / 2; if (screenFoot(m)[0] < x) t = m; else u = m; } const f = screenFoot(Math.min(t, 0.86)), lipZ = -0.5 - 0.03 * (1 - (x / 0.83) ** 2) - (x > 0.76 ? (x - 0.76) * 1.2 : 0), z0 = Math.min(f[2] + 0.02, lipZ - 0.08); return [[x, f[1] - 0.016, z0], [x, 0.952, (z0 * 2 + lipZ) / 3], [x, 0.964, z0 * 0.25 + lipZ * 0.75], [x, 0.958, lipZ - 0.02], [x, 0.94, lipZ], [x, 0.918, lipZ - 0.012], [x, 0.905, lipZ - 0.04]] as V3[]; }), { tag: hide(0.95, 0, 0.9), flip: false });
    hides.skin(X.map((x) => [[x, 0.905, -0.57], [x, 0.8, -0.565], [x, 0.76, -0.575], [x, 0.7, -0.6], [x, 0.6, -0.68]] as V3[]), { tag: hide(0.7, 0, 0.6), flip: false });
  });
  // Two long bright frames let into the dash: dials for the driver, a dark lacquered panel for the passenger, a double band below.
  const loop = (x0: number, x1: number, y: number, h: number, z: number, w: number) => { const p: V3[] = []; for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + (i / 12) * Math.PI; p.push([x1 - h + Math.cos(a) * h, y + Math.sin(a) * h, z]); } for (let i = 0; i <= 12; i++) { const a = Math.PI / 2 + (i / 12) * Math.PI; p.push([x0 + h + Math.cos(a) * h, y + Math.sin(a) * h, z]); } p.push(p[0]); s.sweep(p, [[-0.02, -w], [0.004, -w], [0.008, 0], [0.004, w], [-0.02, w]], [0, 0, 1], { closed: true }); };
  loop(-0.79, -0.115, 0.866, 0.041, -0.562, 0.0045); loop(-0.075, 0.76, 0.866, 0.041, -0.562, 0.0045);
  dark.box(0.66, 0.074, 0.012, 0.004, place(-0.452, 0.866, -0.569), { tag: BLACK }); dark.box(0.82, 0.074, 0.012, 0.004, place(0.342, 0.866, -0.567), { tag: [0.035, 0.003, 0.006, 0.16] });
  for (const y of [0.852, 0.866, 0.88]) s.sweep([[0.2, y, -0.56], [0.72, y, -0.56]], [[-0.004, -0.0016], [0.002, -0.0016], [0.0034, 0], [0.002, 0.0016], [-0.004, 0.0016]], [0, 0, 1], { caps: true }); s.box(0.16, 0.05, 0.01, 0.003, place(0.04, 0.866, -0.56));
  for (const [y, w] of [[0.808, 0.007], [0.79, 0.004]]) s.sweep([[-0.79, y, -0.56], [0.78, y, -0.56]], [[-0.006, -w], [0.004, -w], [0.009, 0], [0.004, w], [-0.006, w]], [0, 0, 1], { caps: true });
  const card2 = (x: number, y: number, z: number, w: number, h: number, u: [number, number, number, number], glow: number) => decal.skin([1, 0].map((b) => [0, 1].map((a): V3 => [x + (a - 0.5) * w, y + (b - 0.5) * h, z])), { uv: (i, j) => [u[0] + (u[2] - u[0]) * j, u[1] + (u[3] - u[1]) * (1 - i)], tag: [glow, 0, 0, 0] });
  card2(-0.45, 0.866, -0.5615, 0.42, 0.06, [0, 0.5, 0.5, 0.625], 1);
  for (const [x, u] of [[-0.735, 0.5], [-0.165, 0.625]]) { card2(x, 0.866, -0.5595, 0.06, 0.06, [u, 0.5, u + 0.125, 0.625], 1); s.lathe([[0.039, 0], [0.038, 0.01], [0.034, 0.014], [0.0315, 0.005]], 32, aim([x, 0.866, -0.565], [0, 0, 1])); }

  // Steering wheel: thin, large and deeply dished; burgundy above and black below, two slim spokes, a full bright horn ring.
  const c: V3 = [-0.43, 0.932, -0.215], ax: V3 = [0, 0.53, 0.848], e1: V3 = [1, 0, 0], e2: V3 = [0, 0.848, -0.53], at = (r: number, a: number, h = 0): V3 => add(add(add(c, e1, Math.cos(a) * r), e2, Math.sin(a) * r), ax, h);
  hides.tube(range(0, Math.PI * 2, 84).map((a) => at(0.215, a)), 0.0112, 10, { closed: true, caps: false, tag: (i) => hide(Math.sin((i / 84) * Math.PI * 2) > -0.25 ? 1.7 : 0.12, 0, 1) });
  s.tube(range(0, Math.PI * 2, 60).map((a) => at(0.148, a, -0.03)), 0.0036, 8, { closed: true, caps: false });
  for (const a of [0.12, Math.PI - 0.12]) { s.tube([at(0.02, a, -0.075), at(0.08, a, -0.062), at(0.148, a, -0.03), at(0.208, a, -0.004)], (t) => 0.0088 - 0.003 * t, 8); for (const k of [-1, 1]) s.tube([at(0.213, a + k * 0.06), at(0.213, a + k * 0.075)], 0.0125, 10); }
  s.lathe([[0.036, -0.1], [0.041, -0.082], [0.04, -0.066], [0.031, -0.052], [0.016, -0.045], [0, -0.043]], 28, aim(c, ax)); hides.tube([at(0, 0, -0.09), at(0, 0, -0.42)], 0.03, 14, { tag: hide(0.8) });
  s.tube([at(0.03, Math.PI, -0.13), at(0.17, Math.PI * 0.97, -0.1)], 0.004, 8);

  dark.both(() => {
    dark.skin(range(-0.75, 1.3, 6).map((z) => [0, 0.4, 0.86].map((x): V3 => [x, 0.31, z])), { tag: CARPET }); dark.skin([[0.31, -0.74], [0.5, -0.82], [0.72, -0.86], [0.9, -0.88]].map(([y, z]) => [0, 0.4, 0.88].map((x): V3 => [x, y, z])), { tag: CARPET });
    // Lining of the roof, and of the pillars.
    dark.skin(range(0.02, 0.98, 20).map((u) => range(0, 0.985, 16).map((v) => { const p = roof(u, v); return [p[0] - 0.012 * v, p[1] - 0.02 + 0.006 * v, p[2]] as V3; })), { tag: CREAM });
    dark.skin(range(0.93, 1.24, 6).map((y) => [[-0.40, 0.03], [-0.36, 0.035], [-0.33, 0.03]].map(([z, d]) => add(sideGlass(z, y), [-d, 0, 0]))), { tag: VINYL });
  });
  // Mirror under the header.
  s.box(0.24, 0.058, 0.02, 0.008, place(0, 1.222, -0.4, 0.15)); s.tube([[0, 1.235, -0.42], [0, 1.29, -0.46]], 0.006, 8); dark.box(0.225, 0.045, 0.004, 0.001, place(0, 1.222, -0.3885, 0.15), { tag: [0.03, 0.035, 0.04, 0.08] });
}
