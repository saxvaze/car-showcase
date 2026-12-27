import { add, aim, even, mix3, place, range, type Shape, sub, through, unit, cross, type V2, type V3 } from '../geo';
import { backFoot, backHead, backSide, onFront, onRow, onSide, onTop, pillar, rail, screenFoot, screenHead, LINE, upper, sideGlass, type Spot, ventFront, stationAt } from './shape';

/** A rounded bright moulding: `w` wide, `h` high, sunk a little so that it never floats. */
export const mould = (w: number, h: number, sink = 0.006, n = 6): V2[] => [[-sink, -w / 2], ...range(-1, 1, n).map((t): V2 => [h * (0.25 + 0.75 * Math.sqrt(1 - t * t * 0.96)), (w / 2) * t]), [-sink, w / 2]];
/** Two ridges with a groove between, as on the belt line. */
export const ribbed = (w: number, h: number, sink = 0.006): V2[] => [[-sink, -w / 2], [h * 0.5, -w / 2], [h * 0.9, -w * 0.42], [h, -w * 0.28], [h * 0.92, -w * 0.12], [h * 0.62, 0], [h * 0.92, w * 0.12], [h, w * 0.28], [h * 0.9, w * 0.42], [h * 0.5, w / 2], [-sink, w / 2]];
export const taper = (a: number, b: number) => (t: number) => Math.min(1, a > 0 ? 0.08 + 0.92 * Math.sqrt(Math.min(1, t / a)) : 1, b > 0 ? 0.08 + 0.92 * Math.sqrt(Math.min(1, (1 - t) / b)) : 1);

const along = (s: Shape, spots: Spot[], profile: V2[], o: { scale?: (t: number) => number; caps?: boolean; lift?: number; dull?: number } = {}) => s.sweep(spots.map((q) => add(q.p, q.n, o.lift ?? 0)), profile, (i) => spots[i].n, { caps: o.caps ?? true, scale: o.scale, tag: [o.dull ?? 0.02, 1, 0, 0], sharp: [1, profile.length - 2, profile.length - 1] });
/** Facing away from the middle of the cabin: which way mouldings round the glass look. */
const away = (p: V3, c: V3): V3 => unit(sub(p, c));

/** Everything bright that lies along the body: crest, belt, fins, spear, wheel arch, frames of the glass. Right-hand side. */
export function mouldings(s: Shape, arch: Spot[]) {
  // Over the wing from the headlamp to the windscreen.
  const crest: Spot[] = range(2, stationAt(upper, LINE, -0.72) , 64).map((u) => { const a = upper(u, LINE), h = 0.02, t = sub(upper(u + h, LINE), upper(u - h, LINE)), w = sub(upper(u, LINE + 0.6), upper(u, LINE - 0.6)); return { p: a, n: unit(cross(t, w)) }; });
  along(s, crest, mould(0.02, 0.007), { scale: (t) => 1 + 1.0 * Math.exp(-((t * 9) ** 2)) });
  // Along the doors and up the fin to its tip.
  const belt: Spot[] = [...range(-0.37, 1.35, 44), ...range(1.4, 3.04, 60)].map((z) => onRow(LINE, z)).map((q) => ({ p: q.p, n: unit([q.n[0] + 0.25, q.n[1] + 0.4, 0]) }));
  along(s, belt, ribbed(0.029, 0.0095), { scale: (t) => 1 - 0.42 * Math.min(1, Math.max(0, (t - 0.5) / 0.25)) });
  // The long spear, rising a little to the doors and falling again to the pod.
  const spearY = (z: number) => 0.508 + 0.05 * Math.min(1, (z + 1.3) / 1.7) ** 0.8 - 0.026 * Math.max(0, (z - 1.0) / 1.95) ** 1.5;
  along(s, [...range(-1.3, -1.0, 12), ...range(-0.95, 2.945, 90)].map((z) => onSide(z, spearY(z))), [[-0.006, -0.0135], [0.003, -0.0135], [0.0034, -0.0105], [0.0075, -0.0095], [0.0104, -0.0045], [0.0108, 0.0005], [0.0094, 0.0055], [0.0062, 0.0098], [0.0015, 0.013], [-0.006, 0.0135]], { scale: taper(0.05, 0), dull: 0.055 });
  // Lip of the front wheel opening: a thin bright line, then the metal rolls inwards.
  const lip = even(through(arch.map((q) => [...q.p, ...q.n])), 90).map((a): Spot => ({ p: [a[0], a[1], a[2]], n: [a[3], a[4], a[5]] }));
  along(s, lip, mould(0.011, 0.0045));

  const inside: V3 = [0, 0.75, 0.2], frame = (path: V3[], w: number, h: number, prof = mould(w, h, 0.012), sharp = [1, prof.length - 2, prof.length - 1]) => s.sweep(path, prof, (i) => away(path[i], inside), { caps: true, sharp });
  // Windscreen: foot, head and the broad reversed pillar.
  frame(even(screenFoot, 70), 0.026, 0.011); frame(even(screenHead, 40), 0.024, 0.009);
  const post = even(pillar, 34), wide: V2[] = [[-0.02, -0.026], [0.004, -0.026], [0.011, -0.02], [0.013, -0.01], [0.009, -0.004], [0.008, 0.002], [0.012, 0.008], [0.013, 0.018], [0.008, 0.026], [-0.02, 0.026]];
  s.sweep(post, wide, (i) => unit([1, 0.25, 0.1 - i * 0.01]), { caps: true, sharp: [1, 8, 9] });
  // Roof edge, running on down the rear pillar.
  const edge = even(rail, 90); s.sweep(edge, ribbed(0.021, 0.009, 0.01), (i) => unit([1, 0.55 + 0.2 * (i / 90), 0.25 * (i / 90)]), { caps: true, sharp: [1, 9, 10] });
  // Rear window.
  const back = [...even(backHead, 40), ...even(backSide, 34).slice(1)]; s.sweep(back, mould(0.026, 0.009, 0.012), (i) => unit([back[i][0] * 0.9, 0.6, 0.55]), { caps: true, sharp: [1, 7, 8] });
  frame(even(backFoot, 50), 0.026, 0.01);

  // Frames of the side windows: sill, vent window, the bar between door and quarter glass.
  const bar = (z0: number, y0: number, z1: number, y1: number, w: number, d = 0.011) => s.sweep(range(0, 1, 8).map((t) => sideGlass(z0 + (z1 - z0) * t, y0 + (y1 - y0) * t)), [[-d, -w / 2], [d * 0.7, -w / 2], [d, -w * 0.3], [d, w * 0.3], [d * 0.7, w / 2], [-d, w / 2]], [1, 0.2, 0], { caps: true, sharp: [0, 1, 4, 5] });
  bar(-0.142, 0.925, -0.2, 1.292, 0.015); bar(0.552, 0.94, 0.538, 1.27, 0.017);
  const vent = through<V3>([sideGlass(-0.325, 0.95), sideGlass(-0.352, 1.05), sideGlass(-0.366, 1.15), sideGlass(-0.345, 1.235), sideGlass(-0.27, 1.272), sideGlass(-0.215, 1.274)]); s.tube(even(vent, 26), 0.0055, 8);
}

/** Small bright things on the body. `side` -1 is the driver's. */
export function details(s: Shape, dark: Shape) {
  // Air inlet: a mesh of bright bars over a dark tray.
  const line = (t: number, k: number): V3 => { const x = 0.772 * t, a: V2 = [x, ventFront(x) + 0.008], f = screenFoot(0.615 * t), b: V2 = [f[0], f[2] - 0.034], q = onTop(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k); return [q.p[0], q.p[1] + 0.001, q.p[2]]; };
  s.both(() => {
    const n = 34; for (let i = 0; i <= n; i++) { const t = i / n, p = range(0, 1, 4).map((k) => line(t, k)); s.sweep(p, [[-0.004, -0.0022], [0.002, -0.0022], [0.0035, 0], [0.002, 0.0022], [-0.004, 0.0022]], [0, 1, 0]); }
    for (let k = 0; k <= 5; k++) { const p = range(0, 1, 44).map((t) => line(t, k / 5)); const w = k === 0 || k === 5 ? 0.0055 : 0.002; s.sweep(p, [[-0.005, -w], [0.0025, -w], [0.0045, 0], [0.0025, w], [-0.005, w]], [0, 1, 0]); }
  });
  dark.both(() => { dark.skin(range(0, 0.985, 24).map((t) => range(-0.04, 1.08, 4).map((k) => add(line(t, k), [0, -0.012 - 0.018 * Math.min(1, (1 - t) * 8), 0]))), { tag: [0.004, 0.004, 0.004, 0.9], flip: true }); });

  s.both(() => {
    // Door handle on two feet, and the lock below it.
    const grip = range(0, 1, 14).map((t) => { const q = onSide(0.4 + 0.2 * t, 0.812 + 0.004 * t); return add(q.p, q.n, 0.006 + 0.024 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), 0.45)); });
    s.sweep(grip, [[-0.005, -0.009], [0.002, -0.0095], [0.006, -0.005], [0.007, 0], [0.006, 0.005], [0.002, 0.0095], [-0.005, 0.009]], (i) => onSide(0.4 + (0.2 * i) / 14, 0.812).n, { caps: true, scale: (t) => 0.75 + 0.6 * t });
    const foot = onSide(0.592, 0.815); s.lathe([[0.02, 0], [0.019, 0.01], [0.014, 0.024], [0, 0.028]], 20, aim(foot.p, foot.n)); const lock = onSide(0.575, 0.765); s.lathe([[0.0125, -0.002], [0.0125, 0.004], [0.01, 0.007], [0.004, 0.0065], [0, 0.0055]], 18, aim(lock.p, lock.n));
    // Little wings on the brow, either side of the crest.
    { const c = 0.667, p = range(-1, 1, 14).map((t) => { const q = onFront(c + 0.106 * t, 0.7775); return add(q.p, [0, 0, -1], 0.0025); }); s.sweep(p, [[-0.012, -0.0085], [0.002, -0.0085], [0.0075, 0], [0.002, 0.0085], [-0.012, 0.0085]], [0, 0, -1], { caps: true, sharp: [2], scale: (t) => 1 - 0.9 * Math.abs(2 * t - 1) }); }
    // Wiper: arm from the inlet, blade along the glass.
    for (const z of [0.47]) { const q = onRow(LINE, z).p; s.lathe([[0.0035, -0.01], [0.0035, 0.018], [0.0062, 0.022], [0.0062, 0.027], [0, 0.0285]], 10, place(q[0] - 0.032, q[1], q[2])); }
    const root = onTop(0.33, -1.09).p; s.lathe([[0.016, -0.004], [0.016, 0.008], [0.012, 0.016], [0, 0.02]], 16, place(root[0], root[1], root[2]));
  });

  // Emblems: a flat V with a crest over it.
  const vee = (at: (x: number) => Spot, span: number, drop: number) => {
    s.both(() => { const p = range(0, 1, 12).map((t) => { const q = at(span * t); return add(add(q.p, q.n, 0.003), unit(cross([1, 0, 0], q.n)), drop * (1 - t)); }); const n = range(0, 1, 12).map((t) => at(span * t).n); s.sweep(p, [[-0.004, -0.0095], [0.003, -0.0095], [0.0078, 0], [0.003, 0.0095], [-0.004, 0.0095]], (i) => n[i], { caps: true, sharp: [2], tag: [0.2, 1, 0, 0], scale: (t) => 1.25 - 0.95 * t }); });
  };
  const bon = (x: number) => onTop(x, -2.478 + 0.17 * x), lid = (x: number) => onTop(x, 3.046 - 0.22 * x);
  vee(bon, 0.165, 0); vee(lid, 0.195, 0);
  // The crest: a small stepped bar lying in the V.
  for (const [on, z] of [[onTop, -2.442], [onTop, 2.992]] as [typeof onTop, number][]) s.sweep(range(-1, 1, 12).map((t) => { const q = on(Math.abs(t) * 0.062, z); return add([Math.sign(t) * q.p[0], q.p[1], q.p[2]], q.n, 0.003); }), [[-0.006, -0.0105], [0.003, -0.0105], [0.0055, -0.006], [0.0062, 0], [0.0055, 0.006], [0.003, 0.0105], [-0.006, 0.0105]], on(0.02, z).n, { caps: true, sharp: [1, 5], tag: [0.16, 1, 0, 0], scale: (t) => (Math.abs(2 * t - 1) > 0.72 ? 0.62 : 1) });

  // The driver's round mirror.
  const m = onRow(LINE, -0.2).p, foot: V3 = [-m[0] - 0.012, m[1] + 0.004, m[2]], head = add(foot, [-0.07, 0.105, -0.012]);
  s.lathe([[0.024, -0.006], [0.022, 0.004], [0.012, 0.012], [0, 0.013]], 18, aim(foot, [-0.4, 1, 0])); s.tube(even(through<V3>([foot, add(foot, [-0.03, 0.045, 0.002]), add(foot, [-0.062, 0.085, 0]), head]), 12), (t) => 0.0085 - 0.0025 * t, 10);
  s.lathe([[0.0, -0.036], [0.022, -0.033], [0.042, -0.022], [0.053, -0.006], [0.0555, 0.004], [0.053, 0.008], [0.05, 0.006], [0, 0.0045]], 32, aim(head, [0.32, 0.05, 1]), { sharp: [5, 6] });
}

/** The two wiper arms and blades: left and right are alike, not mirrored. */
export function wipers(s: Shape, dark: Shape, glass: (u: number, v: number) => V3) {
  for (const x0 of [-0.33, 0.33]) {
    const q = onTop(Math.abs(x0), -1.09).p, root: V3 = [x0, q[1] + 0.016, q[2]], on = (u: number, x: number): V3 => { let a = 0, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (glass(u, m)[0] < Math.abs(x)) a = m; else b = m; } const g = glass(u, a); return [Math.sign(x) * g[0], g[1] + 0.009, g[2] - 0.009]; };
    const a = on(0.08, x0 - 0.02), b = on(0.13, x0 - 0.36 * (x0 > 0 ? 1 : 0.85)); s.tube([root, mix3(root, a, 0.5), a, mix3(a, b, 0.5)], (t) => 0.0055 - 0.002 * t, 8); dark.tube(range(0, 1, 14).map((t) => on(0.075 + 0.07 * t, x0 + 0.06 - 0.46 * t)), 0.004, 6, { tag: [0.01, 0.01, 0.01, 0.6] });
  }
}
