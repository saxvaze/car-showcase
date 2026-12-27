import { add, aim, cross, even, LAMP, place, range, type Shape, through, twice, unit, type Tag, type V2, type V3 } from '../geo';
import { BLACK } from './body';
import { onEnd, onSide, onTop, rounded, screen, type Spot, TAIL } from './shape';

const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const SATIN: Tag = [0.012, 0.012, 0.013, 0.32];
/** Where the light comes from. */
export const HEAD: V3 = [0.562, 0.622, -1.768], REAR: Spot = onEnd(0.6, 0.555, true), PIPE: V3 = [0.8, 0.262, 0.74];

/** Coordinates on a spot: across, up, out. */
const on = ({ p, n }: Spot) => { const x = unit(cross([0, 1, 0], n)), y = cross(n, x); return (a: number, b: number, h = 0): V3 => add(add(add(p, x, a), y, b), n, h); };

function lamp(lamps: Shape, chrome: Shape, at: V3, dir: V3, kind: number, r: number, bulge = 0.24) {
  const m = aim(at, dir), P: V2[] = [1, 0.85, 0.65, 0.4, 0].map((k) => [r * k, r * bulge * (1 - k * k)]);
  lamps.lathe(P, 44, m, { tag: [kind, 1, 0, 0], uv: (i, j) => { const a = (i / 44) * Math.PI * 2; return [(Math.cos(a) * P[j][0]) / r, (Math.sin(a) * P[j][0]) / r]; } });
  chrome.lathe([[r * 1.14, -r * 0.55], [r * 1.17, -r * 0.2], [r * 1.17, r * 0.02], [r * 1.13, r * 0.12], [r * 1.06, r * 0.15], [r * 1.0, r * 0.1], [r * 0.97, -r * 0.02]], 44, m);
}

export function lights(lamps: Shape, chrome: Shape, paint: Shape) {
  twice([lamps, chrome, paint], () => {
    // Headlamps stand a little out of the wings, on a round painted neck.
    const dir: V3 = [0.05, 0.02, -1]; lamp(lamps, chrome, HEAD, dir, LAMP.head, 0.083); paint.lathe([[0.112, -0.07], [0.105, -0.04], [0.1015, -0.022], [0.0985, -0.014], [0.094, -0.012]], 44, aim(HEAD, dir), { tag: [1, 1, -1, 0] });
    const f = onEnd(0.572, 0.415, false); lamp(lamps, chrome, add(f.p, f.n, 0.012), add([0, 0, -1], f.n, 0.5), LAMP.park, 0.031, 0.45);
    // Tail lamps: upright red glass in a bright frame.
    const g = on(REAR), W = 0.024, H = 0.05, frame = rounded([[W + 0.006, H + 0.006, 0.012], [-W - 0.006, H + 0.006, 0.012], [-W - 0.006, -H - 0.006, 0.012], [W + 0.006, -H - 0.006, 0.012]]);
    lamps.surface((u, v) => { const a = 2 * u - 1, b = 2 * v - 1; return g(a * W, b * H, 0.016 + 0.014 * (1 - a ** 4) * (1 - b ** 6)); }, range(0, 1, 10), range(0, 1, 18), { tag: () => [LAMP.bullet, 0, 0, 0], uv: (_p, u, v) => [(2 * u - 1) * 0.5, 2 * v - 1] });
    chrome.skin([...frame, frame[0]].map(([a, b]) => [g(a * 1.08, b * 1.04, -0.02), g(a * 1.05, b * 1.03, 0.012), g(a, b, 0.019), g(a * 0.86, b * 0.92, 0.018)]), { closedU: true });
  });
}

/** Two rings of a tube that is open at its end, and black inside. */
const mouthOf = (chrome: Shape, dark: Shape, at: V3, dir: V3, r: number, tag: Tag) => { const m = aim(at, dir); chrome.lathe([[r, -0.01], [r, 0], [r - 0.004, 0.002], [r - 0.007, 0], [r - 0.007, -0.08]], 32, m, { tag }); dark.lathe([[r - 0.006, -0.05], [0, -0.05]], 24, m, { tag: BLACK }); };

export function exhaust(chrome: Shape, dark: Shape) {
  const BRUSHED: Tag = [0.13, 0, 0, 0], line = (p: V3[], n: number) => even(through(p), n);
  twice([chrome, dark], () => {
    // Four pipes come out behind the wheel, sweep down and run together into one.
    ([[-0.69, 0.355, 0.823, 0.3], [-0.655, 0.325, 0.823, 0.25], [-0.605, 0.355, 0.776, 0.302], [-0.565, 0.325, 0.776, 0.25]] as const).forEach(([z, y, x, low]) => chrome.tube(line([[0.69, y + 0.01, z], [0.75, y, z + 0.012], [x - 0.012, (y + low) / 2 + 0.012, z + 0.055], [x, low, z + 0.13], [x * 0.5 + 0.4, low * 0.6 + 0.262 * 0.4, -0.26], [0.8, 0.262, -0.16]], 30), 0.0245, 14, { caps: false, tag: BRUSHED }));
    chrome.lathe([[0.03, -0.02], [0.047, 0.0], [0.0535, 0.05], [0.056, 0.11], [0.056, 0.62], [0.052, 0.66], [0.049, 0.7], [0.049, 0.94]], 32, aim([0.8, 0.262, -0.2], [0, 0, 1]), { tag: BRUSHED }); mouthOf(chrome, dark, PIPE, [0, 0, 1], 0.049, BRUSHED);
    for (const z of [-0.09, 0.42]) chrome.lathe([[0.056, -0.012], [0.0595, -0.01], [0.0595, 0.01], [0.056, 0.012]], 32, aim([0.8, 0.262, z], [0, 0, 1]), { sharp: [1, 2] });
    for (const z of [0.05, 0.6]) dark.box(0.12, 0.012, 0.025, 0.003, place(0.72, 0.3, z), { tag: BLACK });
  });
}

/** A flat black bracket for the jack, bolted on in front and behind; the racers had these instead of bumpers. */
function bracket(dark: Shape, chrome: Shape, x: number, y: number, back: boolean) {
  const s = onEnd(x, y, back), k = back ? 1 : -1, z = s.p[2] + k * 0.038;
  dark.sweep(even(through<V3>([[x, y + 0.075, z - k * 0.012], [x, y + 0.03, z], [x, y - 0.05, z + k * 0.003], [x, y - 0.11, z + k * 0.012], [x + 0.004, y - 0.15, z + k * 0.034]]), 18), rounded([[0.006, 0.02, 0.004], [-0.006, 0.02, 0.004], [-0.006, -0.02, 0.004], [0.006, -0.02, 0.004]]), [1, 0, 0], { caps: true, tag: SATIN });
  for (const d of [0.035, -0.03]) { chrome.tube([[x - 0.02, y + d, z - k * 0.07], [x - 0.02, y + d, z + k * 0.004]], 0.008, 10); chrome.lathe([[0.012, 0], [0.012, 0.007], [0.006, 0.012], [0, 0.012]], 14, aim([x - 0.012, y + d, z], [0, 0, k])); }
}

export function fittings(chrome: Shape, dark: Shape, glass: Shape, decal: Shape) {
  // Windscreen: one curved pane, clear in the middle, in a bright frame with round upper corners.
  const pane = (f: (u: number, v: number) => V3, tint: (u: number, v: number) => number, nu: number, nv: number) => { for (const flip of [false, true]) glass.surface((u, v) => add(f(u, v), [0, 0, flip ? 0.0015 : -0.0015]), range(0, 1, nu), range(0, 1, nv), { flip, tag: (_p, _n, u, v) => [tint(u, v), 0, 0, 0] }); };
  const R = 0.13, corner = (u: number, v: number): [number, number] => { const a = 1 - v * 1.0, b = 1 - u; return [a, b]; };
  const inside = (u: number, v: number): V3 => { const [a, b] = corner(u, v), k = b < R * 1.7 && a < R ? 0 : 1; if (k) return screen(u, v); const p = a / R, q = b / (R * 1.7), r = Math.hypot(1 - p, 1 - q); if (r <= 1) return screen(u, v); return screen(1 - R * 1.7 * (1 - (1 - q) / r), 1 - R * (1 - (1 - p) / r)); };
  const edge = (u: number, v: number) => Math.max(0, 1 - Math.min(u, 1 - u, (1 - v) * 1.4) / 0.06);
  twice([chrome, dark, glass, decal], () => {
    pane(inside, (u, v) => edge(u, v) * 0.8, 26, 36);
    const arc = range(0, 1, 14).map((t) => { const a = (t * Math.PI) / 2; return screen(1 - R * 1.7 * (1 - Math.sin(a)), 1 - R * (1 - Math.cos(a))); });
    chrome.tube(even(through([...range(0, 1 - R * 1.7, 14).map((u) => screen(u, 1)), ...arc.slice(1, -1), ...range(1 - R, 0, 18).map((v) => screen(1, v))]), 80), 0.0095, 12, { caps: false });
    chrome.tube(range(0, 1, 40).map((v) => add(screen(0, v), [0, 0.004, 0])), 0.0105, 12, { caps: false });
    chrome.tube([add(screen(0, 1), [0.004, -0.03, -0.01]), add(screen(0.1, 1), [0.004, 0, 0])], 0.012, 12); dark.tube(range(0, 1, 40).map((v) => add(screen(0, v), [0, -0.008, -0.004])), 0.012, 10, { caps: false, tag: BLACK });
    // Small wings of clear plastic beside it, and a round mirror on the post.
    const a = screen(0.12, 1), b = screen(0.8, 1); pane((u, v) => { const p = add(a, add(b, a, -1), u), l = (0.2 - 0.05 * u) * (1 - 0.35 * Math.max(0, u - 0.7) ** 1.2); return [p[0] + 0.02 + 0.055 * v, p[1] + 0.006 * v, p[2] + 0.022 + l * v]; }, (u, v) => Math.max(0, 1 - Math.min(u, 1 - u, v, 1 - v) / 0.05) * 0.9, 8, 8);
    for (const u of [0.25, 0.68]) chrome.box(0.03, 0.014, 0.034, 0.004, place(...add(screen(u, 1), [0.014, 0, 0.014])));
    const m = add(screen(0.2, 1), [0.095, 0.03, -0.055]); chrome.tube([screen(0.2, 1), add(m, [-0.03, -0.01, 0.0]), m], 0.007, 10); chrome.lathe([[0, -0.052], [0.02, -0.048], [0.036, -0.034], [0.045, -0.012], [0.047, 0.004], [0.044, 0.008], [0.04, 0.005], [0, 0.005]], 32, aim(m, [-0.12, 0.05, 1]));
    // Wiper, bonnet catches, the badge by the outlet.
    const w = onTop(0.215, -0.262), hold = add(screen(0.2, 0.5), [0, 0.002, -0.017]), line = (u: number, v: number) => add(screen(u, v), [0, 0.001, -0.008]);
    chrome.lathe([[0.014, -0.004], [0.014, 0.012], [0.008, 0.02], [0, 0.02]], 16, aim(w.p, w.n)); chrome.tube([add(w.p, w.n, 0.016), add(mid(add(w.p, w.n, 0.016), hold), [0, 0.006, -0.004]), hold], 0.0035, 8); chrome.tube([line(0.1, 0.24), hold, line(0.28, 0.74)].map((p) => add(p, [0, 0.002, -0.005])), 0.0028, 8); dark.tube(range(0, 1, 10).map((t) => line(0.1 + 0.18 * t, 0.24 + 0.5 * t)), 0.004, 8, { tag: SATIN });
    { const q = onTop(0.4, -0.42), t = on(q); chrome.lathe([[0.017, -0.002], [0.016, 0.008], [0.008, 0.012], [0.007, 0.03], [0, 0.031]], 18, aim(q.p, q.n)); chrome.tube([t(-0.028, 0, 0.032), t(0.028, 0, 0.032)], 0.0055, 10); }
    // Black brackets in front and behind.
    bracket(dark, chrome, 0.372, 0.385, false); bracket(dark, chrome, 0.43, 0.41, true);
  });
  for (const k of [-1, 1]) { const s = onSide(-0.63, 0.683), g = on(s); decal.skin([1, 0].map((b) => [0, 1].map((a): V3 => { const p = g((a - 0.5) * 0.088 * k, (b - 0.5) * 0.034, 0.003); return [p[0] * k, p[1], p[2]]; })), { uv: (i, j) => [0.5 + 0.25 * j, 1 - 0.095 * i], tag: [0.05, 0, 0, 0] }); }
  // Round badge on the nose and on the boot, quick filler on the right rear wing.
  const badge = (s: Spot, r: number) => { const m = aim(add(s.p, s.n, -0.001), s.n); chrome.lathe([[r * 1.12, 0], [r * 1.1, 0.004], [r, 0.0055]], 36, m); decal.lathe([[r, 0.0054], [r * 0.5, 0.0066], [0, 0.007]], 36, m, { tag: [0.05, 0, 0, 0], uv: (i, j) => { const a = (i / 36) * Math.PI * 2, k = [1, 0.5, 0][j] * 0.12; return [0.875 + Math.sin(a) * k, 0.875 - Math.cos(a) * k]; } }); };
  badge(onTop(0.0005, -1.6), 0.026);
  { const s = onTop(0.6, 1.5), t = on(s), m = aim(s.p, s.n); chrome.lathe([[0.062, -0.006], [0.061, 0.006], [0.052, 0.011], [0.051, 0.022], [0.054, 0.026], [0.052, 0.036], [0.036, 0.043], [0, 0.046]], 40, m, { sharp: [2] }); chrome.tube([t(0, -0.075, 0.03), t(0, -0.045, 0.047), t(0, 0.02, 0.05)], (k) => 0.0085 - 0.002 * k, 12); }
  // Roll hoop behind the driver, its stay leaning on the deck.
  { const c = -0.345, w = 0.165, y0 = onTop(0.345, 0.985).p[1] - 0.01, top = 1.222, r = w; chrome.tube(even(through([...range(0, 1, 6).map((t): V3 => [c - w, y0 + (top - r - y0) * t, 0.975 + 0.01 * t]), ...range(0, 1, 18).slice(1, -1).map((t): V3 => { const a = Math.PI * (1 - t); return [c + Math.cos(a) * w, top - r + Math.sin(a) * r, 0.985 + 0.012 * Math.sin(a)]; }), ...range(1, 0, 6).map((t): V3 => [c + w, y0 + (top - r - y0) * t, 0.975 + 0.01 * t])]), 80), 0.0215, 16);
    const e = onTop(0.345, 1.29).p; chrome.tube([[c, top - 0.012, 1.0], [c, e[1] - 0.01, e[2]]], 0.0165, 14); for (const p of [onTop(0.18, 0.975), onTop(0.51, 0.975), onTop(0.345, 1.28)]) chrome.lathe([[0.036, -0.002], [0.036, 0.004], [0.022, 0.007]], 28, aim([-p.p[0], p.p[1], p.p[2]], [-p.n[0], p.n[1], p.n[2]])); }
}

/** Plate, its lamp (also the reversing lamp) and the handle of the boot. */
export function plates(chrome: Shape, dark: Shape, lamps: Shape, decal: Shape) {
  const plate = (y: number, z: number, back: boolean) => { const w = 0.3, h = 0.15, k = back ? 1 : -1; decal.skin([1, 0].map((b) => [0, 1].map((a): V3 => [k * (a - 0.5) * w, y + (b - 0.5) * h, z + k * 0.0065])), { uv: (i, j) => [j * 0.5, 1 - i * 0.25], tag: [0.03, 0, 0, 0] }); chrome.box(w + 0.012, h + 0.012, 0.012, 0.004, place(0, y, z)); };
  plate(0.555, TAIL + 0.012, true); dark.box(0.2, 0.1, 0.05, 0.01, place(0, 0.55, TAIL - 0.02), { tag: BLACK });
  chrome.box(0.15, 0.03, 0.055, 0.012, place(0, 0.655, TAIL + 0.004), { seg: 4 }); lamps.both(() => { const m = aim([0.04, 0.655, TAIL + 0.031], [0, 0, 1]), P: V2[] = [[0.0125, 0], [0.008, 0.003], [0, 0.004]]; lamps.lathe(P, 20, m, { tag: [LAMP.reverse, 0, 0, 0], uv: (i, j) => { const a = (i / 20) * Math.PI * 2, k = P[j][0] / 0.0125; return [Math.cos(a) * k, Math.sin(a) * k]; } }); });
  const s = onEnd(0.001, 0.435, true); chrome.tube(even(through<V3>([[-0.045, 0.435, s.p[2] + 0.004], [-0.03, 0.432, s.p[2] + 0.024], [0.03, 0.432, s.p[2] + 0.024], [0.045, 0.435, s.p[2] + 0.004]]), 16), 0.007, 10);
}
