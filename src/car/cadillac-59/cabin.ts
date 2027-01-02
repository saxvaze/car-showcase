import type { Seat } from '../../driver/sit';
import { type Gauge, type Glass, type Helm, housing } from '../dash';
import { add, aim, cushion, even, keyed, mix3, place, range, type Shape, through, type Tag, type V2, type V3 } from '../geo';
import { KIND } from '../materials';
import { onRow, LINE, roof, screenFoot, sideGlass } from './shape';

/** Leather tags: how light it is, how strong the pleats are, occlusion, spare. */
const hide = (light = 1, pleat = 0, ao = 0.75): Tag => [light, pleat, ao, 0];
const CARPET: Tag = [0.06, 0.009, 0.014, KIND.carpet + 0.92], VINYL: Tag = [0.05, 0.007, 0.011, KIND.vinyl + 0.5], CREAM: Tag = [0.4, 0.33, 0.29, KIND.cloth + 0.88], SEAM: Tag = [0.2, 0.15, 0.13, 0.8], RUBBER: Tag = [0.014, 0.014, 0.015, 0.7], IVORY: Tag = [0.6, 0.52, 0.38, 0.35], BLACK: Tag = [0.008, 0.008, 0.009, 0.4], KNOB: Tag = [0.01, 0.01, 0.011, 0.14];

/** Between the driver's eyes. */
export const EYE: V3 = [-0.43, 1.185, 0.28];
export const HELM: Helm = { at: [-0.43, 0.922, -0.125], axis: [0, 0.53, 0.848], r: 0.215, thick: 0.0115, ratio: 5.6 };
export const SEAT: Seat = { hip: [-0.43, 0.575, 0.17], lean: 0.4, rest: [-0.56, 0.415, -0.52], gas: [-0.3, 0.415, -0.53], brake: [-0.395, 0.43, -0.52], sole: 0.62 };
export const MIRROR: Glass = { at: [0, 1.214, -0.385], w: 0.25, h: 0.066 };
/** The ribbon of the speedometer, and right of it the turning speed of the engine. */
const RIBBON = { x: -0.45, y: 0.866, w: 0.42, h: 0.06 }, TACHO = { x: -0.165, r: 0.034 }, CLOCK = -0.735;
export const GAUGES: Gauge[] = [
  { at: [RIBBON.x, RIBBON.y - 0.006, -0.5588], dir: [0, 0, 1], r: 0.021, of: 'mph', from: 0, to: 120, sweep: [-0.4 * RIBBON.w, 0.4 * RIBBON.w], strip: true },
  { at: [TACHO.x, RIBBON.y, -0.5592], dir: [0, 0, 1], r: TACHO.r, of: 'rpm', from: 0, to: 4000, sweep: [-2.2, 2.2] },
];

export function interior(hides: Shape, dark: Shape, s: Shape, decal: Shape) {
  // Front bench: cushion and backrest, each in two halves, a rolled top edge as on the real one.
  hides.both(() => {
    cushion(hides, [[-0.11, 0.38], [-0.08, 0.485], [0.03, 0.515], [0.23, 0.5], [0.41, 0.47], [0.45, 0.4], [0.37, 0.34], [0.07, 0.32]], 0.012, 0.76, 0.04, hide(1, 1));
    cushion(hides, [[0.34, 0.495], [0.37, 0.615], [0.415, 0.755], [0.46, 0.86], [0.495, 0.9], [0.55, 0.9], [0.58, 0.855], [0.57, 0.715], [0.53, 0.515], [0.43, 0.445]], 0.012, 0.77, 0.045, hide(1, 0.6));
    cushion(hides, [[0.45, 0.88], [0.465, 0.93], [0.505, 0.952], [0.555, 0.94], [0.58, 0.895], [0.55, 0.86], [0.49, 0.853]], 0.0, 0.765, 0.035, hide(1.1));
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
    // Piping along the brow, where the padded top is sewn to the face.
    hides.tube(X.map((x): V3 => [x, 0.9395, -0.4985 - 0.03 * (1 - (x / 0.83) ** 2) - (x > 0.76 ? (x - 0.76) * 1.2 : 0)]), 0.0034, 8, { tag: hide(0.62, 0, 0.9) });
    hides.skin(X.map((x) => [[x, 0.905, -0.57], [x, 0.8, -0.565], [x, 0.76, -0.575], [x, 0.7, -0.6], [x, 0.6, -0.68]] as V3[]), { tag: hide(0.7, 0, 0.6), flip: false });
  });
  // Two long bright frames let into the dash: dials for the driver, a dark lacquered panel for the passenger, a double band below.
  const loop = (x0: number, x1: number, y: number, h: number, z: number, w: number) => { const p: V3[] = []; for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + (i / 12) * Math.PI; p.push([x1 - h + Math.cos(a) * h, y + Math.sin(a) * h, z]); } for (let i = 0; i <= 12; i++) { const a = Math.PI / 2 + (i / 12) * Math.PI; p.push([x0 + h + Math.cos(a) * h, y + Math.sin(a) * h, z]); } p.push(p[0]); s.sweep(p, [[-0.02, -w], [0.004, -w], [0.008, 0], [0.004, w], [-0.02, w]], [0, 0, 1], { closed: true }); };
  loop(-0.79, -0.115, 0.866, 0.041, -0.562, 0.0045); loop(-0.075, 0.76, 0.866, 0.041, -0.562, 0.0045);
  dark.box(0.66, 0.074, 0.012, 0.004, place(-0.452, 0.866, -0.569), { tag: BLACK }); dark.box(0.82, 0.074, 0.012, 0.004, place(0.342, 0.866, -0.567), { tag: [0.035, 0.003, 0.006, 0.16] });
  for (const y of [0.852, 0.866, 0.88]) s.sweep([[0.2, y, -0.56], [0.72, y, -0.56]], [[-0.004, -0.0016], [0.002, -0.0016], [0.0034, 0], [0.002, 0.0016], [-0.004, 0.0016]], [0, 0, 1], { caps: true }); s.box(0.17, 0.056, 0.01, 0.003, place(0.04, 0.866, -0.56));
  // The radio: a dark scale with ivory marks and a red pointer, five keys under it, a knob at each end.
  dark.box(0.1, 0.02, 0.004, 0.0015, place(0.04, 0.876, -0.5545), { tag: BLACK }); for (let i = 0; i <= 10; i++) dark.box(0.0011, i % 5 ? 0.005 : 0.009, 0.001, 0.0003, place(-0.004 + i * 0.0088, 0.876, -0.5523), { tag: IVORY }); dark.box(0.0016, 0.016, 0.0012, 0.0004, place(0.058, 0.876, -0.5519), { tag: [0.6, 0.05, 0.02, 0.3] });
  for (let i = 0; i < 5; i++) s.box(0.0165, 0.0115, 0.01, 0.0025, place(0.001 + i * 0.0195, 0.8535, -0.5515));
  const knob = (x: number, y: number, z: number, r: number, cap: Tag = KNOB) => { const m = aim([x, y, z], [0, 0, 1]); s.lathe([[r * 1.3, 0], [r * 1.25, 0.003], [r, 0.0035], [r * 0.97, 0.015], [r * 0.8, 0.0175]], 24, m); dark.lathe([[r * 0.8, 0.0174], [r * 0.5, 0.0182], [0, 0.0184]], 20, m, { tag: cap }); };
  for (const x of [-0.029, 0.109]) knob(x, 0.866, -0.5555, 0.0095);
  // Lamps and wipers on the left, lighter and fan on the right, and the lock for the key.
  for (const x of [-0.745, -0.69, 0.15, 0.2]) knob(x, 0.765, -0.573, 0.0085, IVORY); { const m = aim([-0.18, 0.765, -0.573], [0, 0, 1]); s.lathe([[0.013, 0], [0.0125, 0.004], [0.009, 0.005], [0, 0.005]], 24, m); s.box(0.003, 0.02, 0.012, 0.001, place(-0.18, 0.76, -0.562)); }
  // The glove box: a seam all round its lid, and a button.
  { const face = keyed([[0.6, -0.68], [0.7, -0.6], [0.76, -0.575], [0.8, -0.565]]), p = (x: number, y: number): V3 => [x, y, face(y)[0] + 0.0012], x0 = 0.29, x1 = 0.72, y0 = 0.645, y1 = 0.778; for (const line of [range(y0, y1, 8).map((y) => p(x0, y)), range(y0, y1, 8).map((y) => p(x1, y)), range(x0, x1, 8).map((x) => p(x, y0)), range(x0, x1, 8).map((x) => p(x, y1))]) dark.tube(line, 0.0017, 6, { tag: BLACK }); const q = p(0.505, 0.752); s.lathe([[0.012, 0], [0.011, 0.007], [0.006, 0.009], [0, 0.009]], 24, aim(q, [0, 0.3, 1])); }
  // The loudspeaker under its grille, on top in the middle.
  dark.box(0.32, 0.004, 0.11, 0.0015, place(0, 0.9615, -0.655, -0.05), { tag: BLACK }); for (let i = 0; i < 9; i++) s.box(0.32, 0.0042, 0.0045, 0.0015, place(0, 0.9645 - i * 0.0006, -0.607 - i * 0.012));
  // Pedals: a wide one for the brake, hung from above, and a long one for the gas that lies on the floor.
  dark.box(0.125, 0.06, 0.014, 0.006, place(-0.42, 0.46, -0.69, -0.5), { tag: RUBBER }); s.box(0.132, 0.067, 0.008, 0.005, place(-0.42, 0.457, -0.695, -0.5)); s.tube([[-0.42, 0.47, -0.7], [-0.42, 0.6, -0.76], [-0.42, 0.74, -0.78]], 0.008, 10); dark.box(0.062, 0.22, 0.014, 0.006, place(-0.3, 0.4, -0.7, -0.75), { tag: RUBBER }); for (let i = 0; i < 7; i++) dark.box(0.05, 0.006, 0.004, 0.0015, place(-0.3, 0.335 + i * 0.0165, -0.632 - i * 0.0154, -0.75), { tag: BLACK });
  for (const [y, w] of [[0.808, 0.007], [0.79, 0.004]]) s.sweep([[-0.79, y, -0.56], [0.78, y, -0.56]], [[-0.006, -w], [0.004, -w], [0.009, 0], [0.004, w], [-0.006, w]], [0, 0, 1], { caps: true });
  const card2 = (x: number, y: number, z: number, w: number, h: number, u: [number, number, number, number], glow: number) => decal.skin([1, 0].map((b) => [0, 1].map((a): V3 => [x + (a - 0.5) * w, y + (b - 0.5) * h, z])), { uv: (i, j) => [u[0] + (u[2] - u[0]) * j, u[1] + (u[3] - u[1]) * (1 - i)], tag: [glow, 0, 0, 0] });
  const px = 1 / 1024; card2(RIBBON.x, RIBBON.y, -0.5615, RIBBON.w, RIBBON.h, [0, 1 - 746 * px, 1, 1 - 600 * px], 1);
  for (const [x, u] of [[CLOCK, 0], [TACHO.x, 256]]) { const r = TACHO.r; card2(x, RIBBON.y, -0.5595, r * 2, r * 2, [u * px, 1 - 1016 * px, (u + 256) * px, 1 - 760 * px], 1); s.lathe([[r + 0.0055, 0], [r + 0.0045, 0.01], [r + 0.0015, 0.0135], [r - 0.0012, 0.0045]], 40, aim([x, RIBBON.y, -0.565], [0, 0, 1])); }

  // The column behind the wheel, with the lever of the gearbox on the right and the indicator on the left. They stand still; the wheel itself is `helm`.
  const c = HELM.at, at = (h: number): V3 => add(c, HELM.axis, h); hides.tube([at(-0.105), at(-0.2), at(-0.5)], 0.03, 18, { tag: hide(0.8) }); hides.tube([at(-0.1), at(-0.13)], 0.036, 20, { tag: hide(0.9) });
  const lever = (side: number, h: number, long: number, up: number) => { const a = at(h), b = add(a, [side * 0.04, 0.004, 0]), e = add(a, [side * long, up, 0.03]); s.tube(even(through<V3>([a, b, mix3(b, e, 0.6), e]), 12), 0.0042, 10); dark.lathe([[0, -0.016], [0.006, -0.013], [0.0085, 0], [0.0075, 0.011], [0, 0.015]], 16, aim(e, [side, up / long, 0.15]), { tag: KNOB }); };
  lever(1, -0.135, 0.19, 0.035); lever(-1, -0.12, 0.15, 0.012);

  dark.both(() => {
    dark.skin(range(-0.75, 1.3, 6).map((z) => [0, 0.4, 0.86].map((x): V3 => [x, 0.31, z])), { tag: CARPET }); dark.skin([[0.31, -0.74], [0.5, -0.82], [0.72, -0.86], [0.9, -0.88]].map(([y, z]) => [0, 0.4, 0.88].map((x): V3 => [x, y, z])), { tag: CARPET });
    // Lining of the roof, and of the pillars.
    dark.skin(range(0.02, 0.98, 20).map((u) => range(0, 0.985, 16).map((v) => { const p = roof(u, v); return [p[0] - 0.012 * v, p[1] - 0.02 + 0.006 * v, p[2]] as V3; })), { tag: CREAM });
    // It hangs from bows across the car, and is sewn over each of them; a bead runs along its edge.
    for (const u of [0.2, 0.4, 0.6, 0.8]) dark.tube(range(0, 0.97, 14).map((v) => { const p = roof(u, v); return [p[0] - 0.012 * v, p[1] - 0.0215 + 0.006 * v, p[2]] as V3; }), 0.0032, 6, { tag: SEAM });
    // Sun visor, folded up against it.
    { const p = roof(0.1, 0.42), q = roof(0.2, 0.42), tilt = Math.atan2(q[1] - p[1], q[2] - p[2]); dark.box(0.43, 0.014, 0.135, 0.006, place(p[0], p[1] - 0.034, p[2], -tilt), { tag: [0.3, 0.24, 0.21, KIND.vinyl + 0.6], seg: 3 }); s.tube([[p[0] - 0.235, p[1] - 0.03, p[2] - 0.055], [p[0] + 0.235, p[1] - 0.03, p[2] - 0.055]], 0.0035, 8); }
    dark.skin(range(0.93, 1.24, 6).map((y) => [[-0.40, 0.03], [-0.36, 0.035], [-0.33, 0.03]].map(([z, d]) => add(sideGlass(z, y), [-d, 0, 0]))), { tag: VINYL });
  });
  // Mirror under the header. Its glass is set in by `assemble`.
  housing(s, MIRROR, EYE); s.tube([add(MIRROR.at, [0, 0.01, -0.02]), add(MIRROR.at, [0, 0.03, -0.045]), [0, 1.3, -0.47]], 0.006, 10); s.lathe([[0.02, -0.004], [0.019, 0.004], [0.008, 0.008]], 20, aim([0, 1.297, -0.465], [0, -1, 0.25]));
}

/** Steering wheel: thin, large and deeply dished; burgundy above and black below, two slim spokes, a full bright horn ring. */
export function helm(s: Shape) {
  const { at: c, axis: ax, r: R, thick } = HELM, e1: V3 = [1, 0, 0], e2: V3 = [0, ax[2], -ax[1]], at = (r: number, a: number, h = 0): V3 => add(add(add(c, e1, Math.cos(a) * r), e2, Math.sin(a) * r), ax, h);
  const RED: Tag = [0.2, 0.011, 0.022, 0.2], INK: Tag = [0.009, 0.009, 0.01, 0.22], BRIGHT: Tag = [0.71, 0.72, 0.735, -0.05], low = 0.13, arc = (a0: number, a1: number, tag: Tag) => { const n = Math.ceil((a1 - a0) * 46); s.tube(range(a0, a1, n).map((a) => at(R, a)), (t) => thick * (1 + 0.035 * Math.cos((a0 + (a1 - a0) * t) * 46)), 14, { caps: false, tag }); };
  // Two colours that meet in bright sleeves, and a wave under the fingers.
  arc(-low, Math.PI + low, RED); arc(Math.PI + low, Math.PI * 2 - low, INK);
  for (const a of [-low, Math.PI + low]) s.tube(range(-0.028, 0.028, 4).map((k) => at(R, a + k)), (t) => thick * (1.06 + 0.09 * Math.sin(t * Math.PI)), 16, { tag: BRIGHT });
  s.tube(range(0, Math.PI * 2, 96).map((a) => at(0.148, a, -0.028)), 0.0038, 10, { closed: true, caps: false, tag: BRIGHT });
  // Each spoke: an enamelled blade with a bright bead on it, rising from the sunken hub to the rim.
  for (const a of [0.1, Math.PI - 0.1]) { const line = even(through<V3>([at(0.03, a, -0.078), at(0.09, a, -0.06), at(0.15, a, -0.034), at(R - 0.004, a, -0.002)]), 20); s.sweep(line, Array.from({ length: 14 }, (_, i): V2 => { const t = (i / 14) * Math.PI * 2; return [Math.cos(t) * 0.0048, Math.sin(t) * 0.0135]; }), ax, { caps: true, tag: INK, scale: (t) => 1.1 - 0.35 * t }); s.tube(line.map((p) => add(p, ax, 0.0052)), (t) => 0.0026 - 0.0009 * t, 8, { tag: BRIGHT }); }
  // Hub: a bright cup, a ring of gold, an enamelled cap.
  const m = aim(c, ax); s.lathe([[0.034, -0.102], [0.043, -0.086], [0.0435, -0.07], [0.039, -0.058], [0.034, -0.0555]], 48, m, { tag: BRIGHT }); s.lathe([[0.034, -0.0555], [0.0325, -0.052], [0.03, -0.0522], [0.0292, -0.0545]], 48, m, { tag: [0.72, 0.5, 0.2, -0.12] }); s.lathe([[0.0292, -0.0545], [0.022, -0.0485], [0.012, -0.0452], [0, -0.0444]], 48, m, { tag: RED });
  // A plain V in gold, for its eight cylinders.
  for (const k of [-1, 1]) s.tube([[k * 0.0135, 0.0115, -0.0466], [k * 0.0068, -0.001, -0.0442], [0, -0.0135, -0.0452]].map(([x, y, h]) => add(add(add(c, e1, x), e2, y), ax, h)), 0.0014, 8, { tag: [0.72, 0.5, 0.2, -0.12] });
}
