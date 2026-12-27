import { add, even, net, outline, range, sub, cross, through, unit, type V2, type V3 } from '../geo';

/**
 * The form of the Cobra 427 as numbers: right-hand side only, metres, front at -z. Heights and places along the car
 * were measured in the owner's side-on photograph (its scale comes from the 90 inch wheelbase), widths in the others.
 */
export const SIZE = { length: 3.96, width: 1.73, height: 1.245, wheelbase: 2.286, track: 1.41, wheelRadius: 0.335, frontOverhang: 0.76 };
export const AXLE = SIZE.wheelbase / 2, NOSE = -AXLE - SIZE.frontOverhang, TAIL = NOSE + SIZE.length;

/** A place on the ring round the mouth, `t` from its top (0) round the right side to its foot (1). */
const MOUTH = { y: 0.452, wide: 0.335, high: 0.142 };
const ANGLES = [0, 0.15, 0.28, 0.38, 0.45, 0.5, 0.545, 0.585, 0.625, 0.67, 0.73, 0.81, 0.9, 1];
const ring = (k: number, z: number, lean = 0.085): V3[] => ANGLES.map((t) => {
  const a = t * Math.PI, s = Math.sin(a), c = Math.cos(a), e = 0.86, y = MOUTH.y + Math.sign(c) * Math.abs(c) ** e * (MOUTH.high + k);
  return [s ** e * (MOUTH.wide + k), y, z + lean * ((MOUTH.y + MOUTH.high - y) / (2 * MOUTH.high)) + 0.05 * s * s];
});
/** Sections of the body from the middle of the top, over the valley beside the bonnet, the wing and the side to the middle below. [x, y, z?] */
const at = (z: number, ...p: (V2 | V3)[]): V3[] => p.map((q) => [q[0], q[1], q[2] ?? z]);
const SECTIONS: V3[][] = [
  // The mouth's inner wall, its rolled lip, and the face round it that carries the lamps.
  ring(-0.004, NOSE + 0.13), ring(-0.004, NOSE + 0.045), ring(0.006, NOSE + 0.018), ring(0.028, NOSE + 0.026),
  at(-1.79, [0, 0.645, -1.832], [0.15, 0.642, -1.829], [0.268, 0.628, -1.816], [0.352, 0.612, -1.795], [0.413, 0.606, -1.777], [0.46, 0.603, -1.766], [0.49, 0.58, -1.76], [0.503, 0.548, -1.757], [0.505, 0.51, -1.755], [0.498, 0.465, -1.754], [0.475, 0.395, -1.748], [0.425, 0.298, -1.728], [0.3, 0.196, -1.7], [0, 0.178, -1.7]),
  at(-1.7, [0, 0.69, -1.73], [0.15, 0.687, -1.728], [0.275, 0.672, -1.722], [0.375, 0.66, -1.718], [0.46, 0.69, -1.718], [0.552, 0.739, -1.718], [0.628, 0.717, -1.712], [0.67, 0.655, -1.704], [0.687, 0.588, -1.7], [0.688, 0.512, -1.697], [0.672, 0.425, -1.69], [0.615, 0.315, -1.665], [0.44, 0.188, -1.625], [0, 0.168, -1.62]),
  at(-1.58, [0, 0.737], [0.15, 0.734], [0.283, 0.716], [0.395, 0.694], [0.485, 0.725], [0.578, 0.788], [0.664, 0.774], [0.73, 0.71], [0.76, 0.625], [0.766, 0.53], [0.748, 0.425], [0.695, 0.315], [0.5, 0.195], [0, 0.178]),
  at(-1.4, [0, 0.79], [0.152, 0.787], [0.292, 0.767], [0.41, 0.739], [0.505, 0.759], [0.602, 0.826], [0.695, 0.816], [0.768, 0.752], [0.806, 0.662], [0.815, 0.555], [0.802, 0.44], [0.762, 0.32], [0.55, 0.2], [0, 0.185]),
  at(-AXLE, [0, 0.84], [0.155, 0.837], [0.3, 0.818], [0.422, 0.788], [0.52, 0.799], [0.62, 0.849], [0.72, 0.838], [0.796, 0.772], [0.834, 0.68], [0.843, 0.57], [0.83, 0.45], [0.785, 0.32], [0.59, 0.215], [0, 0.2]),
  at(-0.8, [0, 0.872], [0.16, 0.869], [0.31, 0.851], [0.434, 0.822], [0.532, 0.819], [0.627, 0.841], [0.715, 0.82], [0.776, 0.752], [0.802, 0.66], [0.807, 0.56], [0.798, 0.44], [0.768, 0.315], [0.59, 0.225], [0, 0.21]),
  at(-0.4, [0, 0.893], [0.163, 0.89], [0.322, 0.874], [0.45, 0.849], [0.545, 0.834], [0.628, 0.822], [0.694, 0.795], [0.738, 0.74], [0.757, 0.655], [0.761, 0.555], [0.756, 0.435], [0.738, 0.315], [0.59, 0.228], [0, 0.212]),
  at(0, [0, 0.905], [0.165, 0.902], [0.332, 0.886], [0.468, 0.86], [0.56, 0.837], [0.633, 0.812], [0.692, 0.778], [0.736, 0.722], [0.756, 0.64], [0.76, 0.545], [0.756, 0.43], [0.738, 0.312], [0.59, 0.228], [0, 0.212]),
  at(0.35, [0, 0.912], [0.166, 0.909], [0.334, 0.892], [0.47, 0.862], [0.562, 0.834], [0.633, 0.806], [0.692, 0.77], [0.737, 0.714], [0.758, 0.635], [0.762, 0.54], [0.758, 0.43], [0.74, 0.312], [0.59, 0.228], [0, 0.212]),
  at(0.72, [0, 0.922], [0.166, 0.919], [0.33, 0.904], [0.462, 0.878], [0.558, 0.853], [0.642, 0.833], [0.714, 0.795], [0.767, 0.73], [0.793, 0.645], [0.799, 0.545], [0.79, 0.43], [0.762, 0.312], [0.59, 0.23], [0, 0.215]),
  at(AXLE, [0, 0.918], [0.163, 0.914], [0.318, 0.896], [0.44, 0.868], [0.54, 0.868], [0.642, 0.893], [0.745, 0.869], [0.817, 0.793], [0.85, 0.69], [0.857, 0.575], [0.845, 0.45], [0.8, 0.325], [0.59, 0.245], [0, 0.232]),
  at(1.45, [0, 0.893], [0.16, 0.888], [0.31, 0.87], [0.428, 0.843], [0.526, 0.842], [0.629, 0.871], [0.728, 0.843], [0.795, 0.765], [0.825, 0.668], [0.828, 0.565], [0.808, 0.455], [0.752, 0.35], [0.54, 0.265], [0, 0.248]),
  at(1.72, [0, 0.843], [0.156, 0.837], [0.3, 0.819], [0.415, 0.795], [0.508, 0.792], [0.602, 0.815], [0.692, 0.785], [0.75, 0.712], [0.775, 0.624], [0.776, 0.538], [0.754, 0.45], [0.696, 0.368], [0.49, 0.288], [0, 0.27]),
  at(1.91, [0, 0.772], [0.149, 0.767], [0.285, 0.749], [0.393, 0.726], [0.48, 0.717, 1.908], [0.564, 0.718, 1.9], [0.636, 0.688, 1.888], [0.684, 0.634, 1.88], [0.704, 0.57, 1.878], [0.702, 0.508, 1.88], [0.684, 0.443, 1.884], [0.635, 0.38, 1.89], [0.455, 0.312, 1.9], [0, 0.296, 1.905]),
  at(2.01, [0, 0.688, 2.012], [0.128, 0.683, 2.011], [0.246, 0.668, 2.008], [0.344, 0.65, 2.0], [0.42, 0.637, 1.99], [0.484, 0.624, 1.98], [0.532, 0.602, 1.971], [0.561, 0.57, 1.966], [0.571, 0.534, 1.964], [0.567, 0.498, 1.966], [0.545, 0.452, 1.972], [0.488, 0.402, 1.98], [0.345, 0.358, 1.992], [0, 0.345, 1.999]),
  at(2.048, [0, 0.595], [0.062, 0.593], [0.12, 0.587], [0.17, 0.578, 2.046], [0.207, 0.568, 2.044], [0.235, 0.558, 2.042], [0.254, 0.546, 2.041], [0.264, 0.534, 2.040], [0.266, 0.521, 2.040], [0.262, 0.507, 2.041], [0.247, 0.49, 2.042], [0.215, 0.472, 2.044], [0.14, 0.457, 2.047], [0, 0.452, 2.048]),
  at(2.056, [0, 0.535], [0.006, 0.5348], [0.0115, 0.534], [0.016, 0.533], [0.0195, 0.532], [0.022, 0.5305], [0.0235, 0.529], [0.024, 0.5275], [0.024, 0.526], [0.0235, 0.5245], [0.022, 0.5225], [0.018, 0.521], [0.011, 0.5195], [0, 0.519]),
];
/** All sections as one smooth line through a space with a number for every coordinate, so that nothing kinks along the car. */
const along = even(through(SECTIONS.map((s) => s.flat())), 64);
const base = net(along.map((r) => ANGLES.map((_, j): V3 => [j === 0 || j === ANGLES.length - 1 ? 0 : r[j * 3], r[j * 3 + 1], r[j * 3 + 2]])), { mirror: true, fit: 3 });

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Radius of the wheel openings, and how far out the wings are drawn over the tyres there. */
export const ARCH = 0.388;
const FLARES = [{ z: -AXLE, to: 0.86 }, { z: AXLE, to: 0.864 }];
export const skin = Object.assign((u: number, v: number): V3 => {
  const p = base(u, v); let x = p[0];
  // Out to the full width right at the edge of the opening; gone again a hand's breadth away, over the wing and down by the sill.
  if (x > 0.6) for (const f of FLARES) { const r = Math.hypot(p[2] - f.z, p[1] - SIZE.wheelRadius), t = Math.min(1.1, Math.max(0, 1 - (r - ARCH) / 0.13)), k = t * t * t * (1 - smooth(0.74, 0.86, p[1])) * smooth(0.2, 0.42, p[1]) * smooth(0.6, 0.74, x); if (k > 0 && f.to > x) x += (f.to - x) * k; }
  return [x, p[1], p[2]];
}, { nu: base.nu, nv: base.nv });

export interface Spot { p: V3; n: V3 }
const spot = (u: number, v: number): Spot => { const h = 0.01, a = sub(skin(u + h, v), skin(u - h, v)), b = sub(skin(u, v + h), skin(u, v - h)); return { p: skin(u, v), n: unit(cross(a, b)) }; };
const solve = (f: (t: number) => number, a: number, b: number) => { for (let i = 0; i < 34; i++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; } return (a + b) / 2; };
const LAST = skin.nu - 1;
/** Station whose point on row `v` has this z. The nose turns back on itself, so it starts behind the lip. */
const stationAt = (v: number, z: number) => solve((u) => skin(u, v)[2] - z, 6, LAST);
/** On the bonnet, the wings or the deck: at this distance from the middle and this place along the car. */
export const onTop = (x: number, z: number): Spot => { let v = 2; for (let i = 0; i < 6; i++) { const u = stationAt(v, z); v = solve((w) => skin(u, w)[0] - x, 0, 6.5); } return spot(stationAt(v, z), v); };
/** On the side, at this place along the car and this height. */
export const onSide = (z: number, y: number): Spot => { let v = 9; for (let i = 0; i < 6; i++) { const u = stationAt(v, z); v = solve((w) => y - skin(u, w)[1], 5.5, 11.6); } return spot(stationAt(v, z), v); };
/** Height of the underside at x, z. */
export const under = (x: number, z: number): number => { let v = 12; for (let i = 0; i < 6; i++) { const u = stationAt(v, z); v = solve((w) => x - skin(u, w)[0], 10, 13); } return skin(stationAt(v, z), v)[1]; };
/** Seen from straight ahead (`back` false) or from behind: the place on the nose or the tail at x, y. */
export const onEnd = (x: number, y: number, back: boolean): Spot => {
  const lo = back ? LAST * 0.72 : 5, hi = back ? LAST - 0.02 : LAST * 0.24; let u = (lo + hi) / 2, v = 6, du = (hi - lo) / 2, dv = 6.4, best = 1e9;
  for (let r = 0; r < 9; r++) { const u0 = u, v0 = v; for (let i = -7; i <= 7; i++) for (let j = -7; j <= 7; j++) { const a = Math.min(hi, Math.max(lo, u0 + (du * i) / 7)), b = Math.min(12.8, Math.max(0.02, v0 + (dv * j) / 7)), p = skin(a, b), d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (Math.abs(p[2]) < 1.5 ? 1 : 0); if (d < best) { best = d; u = a; v = b; } } du /= 2.6; dv /= 2.6; }
  return spot(u, v);
};

/* Outlines of openings and panels. */

/** A closed line with round corners through the points of a polygon: [a, b, radius]. */
export const rounded = (points: readonly (readonly [number, number, number])[]): V2[] => points.flatMap(([x, y, r], i): V2[] => {
  const n = points.length, a = points[(i + n - 1) % n], b = points[(i + 1) % n], la = Math.hypot(a[0] - x, a[1] - y), lb = Math.hypot(b[0] - x, b[1] - y), k = Math.min(r, la * 0.49, lb * 0.49), p: V2 = [x + ((a[0] - x) * k) / la, y + ((a[1] - y) * k) / la], q: V2 = [x + ((b[0] - x) * k) / lb, y + ((b[1] - y) * k) / lb];
  return range(0, 1, 9).map((t): V2 => [(1 - t) ** 2 * p[0] + 2 * t * (1 - t) * x + t * t * q[0], (1 - t) ** 2 * p[1] + 2 * t * (1 - t) * y + t * t * q[1]]);
});
/** The cockpit from above, right half with its left one: [x, z]. */
export const COCKPIT: V2[] = (() => { const half = even(through<V2>([[0, 0.015], [0.25, 0.03], [0.45, 0.075], [0.58, 0.145], [0.652, 0.25], [0.676, 0.4], [0.68, 0.58], [0.664, 0.74], [0.6, 0.85], [0.48, 0.9], [0.25, 0.922], [0, 0.928]]), 70) as V2[]; return [...half, ...half.slice(1, -1).reverse().map(([x, z]): V2 => [-x, z])]; })();
export const cockpit = outline(COCKPIT);
/** Behind the front wheel: the outlet with its blades, and the notch the exhaust comes out of. [z, y] */
export const vent = outline(rounded([[-0.728, 0.632, 0.03], [-0.51, 0.632, 0.03], [-0.525, 0.505, 0.03], [-0.752, 0.505, 0.03]])), notch = outline(rounded([[-0.722, 0.395, 0.03], [-0.52, 0.395, 0.04], [-0.5, 0.1, 0], [-0.73, 0.1, 0]]));
/** In the nose: the upright slots beside the mouth and the low one for the oil cooler. [x, y] */
export const slot = outline(rounded([[0.418, 0.53, 0.028], [0.468, 0.53, 0.028], [0.468, 0.375, 0.028], [0.418, 0.375, 0.028]])), cooler = outline(rounded([[-0.19, 0.262, 0.025], [0.19, 0.262, 0.025], [0.17, 0.208, 0.025], [-0.17, 0.208, 0.025]]));
export const door = outline(rounded([[0.045, 0.9, 0], [0.045, 0.47, 0.17], [0.2, 0.365, 0.16], [0.52, 0.375, 0.2], [0.72, 0.5, 0.22], [0.79, 0.8, 0.05], [0.79, 0.95, 0]]));
export const bonnet = outline(rounded([[-0.385, -1.4, 0.16], [0.385, -1.4, 0.16], [0.47, -0.32, 0.14], [0, -0.35, 0.3], [-0.47, -0.32, 0.14]]));
/** The boot lid runs over the edge of the tail: x, and metres along the middle (back, then down). */
export const down = (p: V3) => p[2] + (0.92 - p[1]);
export const boot = outline(rounded([[-0.47, 1.26, 0.22], [0.47, 1.26, 0.22], [0.44, 2.63, 0.13], [-0.44, 2.63, 0.13]]));
/** Panel gap nearest to a place on the skin, with its sign. */
const least = (...d: number[]) => d.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
export const gapAt = (p: V3) => least(1, p[0] > 0.64 && p[1] > 0.3 ? door(p[2], p[1]) : 1, p[2] < -0.1 && p[1] > 0.6 ? bonnet(p[0], p[2]) : 1, p[2] > 1 && p[1] > 0.36 ? boot(p[0], down(p)) : 1);
/** Two white stripes over the whole car. */
export const stripe = (x: number) => 0.0935 - Math.abs(Math.abs(x) - 0.1155);

/* The windscreen: nearly flat, leaning back, in a bright frame. */
const curve = (points: V3[]) => { const f = through(points), e = even(f, 100); return (t: number): V3 => { const x = Math.min(1, Math.max(0, t)) * 100, i = Math.min(99, Math.floor(x)); return add(e[i], sub(e[i + 1], e[i]), x - i); }; };
export const screenFoot = curve(([[0, -0.235], [0.16, -0.228], [0.32, -0.203], [0.46, -0.16], [0.57, -0.108], [0.645, -0.055]] as V2[]).map(([x, z]) => add(onTop(x, z).p, [0, 0.008, 0])));
const screenHead = curve([[0, 1.232, 0.03], [0.16, 1.231, 0.036], [0.32, 1.227, 0.058], [0.46, 1.22, 0.095], [0.56, 1.212, 0.137], [0.618, 1.206, 0.17]]);
/** u from the foot (0) to the head (1), v from the middle (0) to the side (1). */
export const screen = (u: number, v: number, out = 0): V3 => { const a = screenFoot(v), b = screenHead(v), k = 0.014 * 4 * u * (1 - u) + out; return [a[0] + (b[0] - a[0]) * u + k * 0.4 * v, a[1] + (b[1] - a[1]) * u + k * 0.55, a[2] + (b[2] - a[2]) * u - k * 0.8]; };
