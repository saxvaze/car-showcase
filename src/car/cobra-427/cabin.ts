import type { Seat } from '../../driver/sit';
import { type Gauge, type Glass, type Helm, housing } from '../dash';
import { add, aim, cushion, even, place, range, type Shape, through, twice, type Tag, type V2, type V3 } from '../geo';
import { KIND } from '../materials';
import { BLACK } from './body';
import { COCKPIT, onTop } from './shape';

const TRIM: Tag = [0.015, 0.015, 0.016, KIND.vinyl + 0.5], CARPET: Tag = [0.028, 0.028, 0.03, KIND.carpet + 0.92], RUBBER: Tag = [0.014, 0.014, 0.015, 0.7], LINE: Tag = [0.004, 0.004, 0.004, 0.5];

/** Between the driver's eyes. */
export const EYE: V3 = [-0.342, 1.146, 0.684];
export const HELM: Helm = { at: [-0.342, 0.79, 0.27], axis: [0, 0.33, 0.944], r: 0.186, thick: 0.0125, ratio: 5.2 };
export const SEAT: Seat = { hip: [-0.342, 0.54, 0.565], lean: 0.42, rest: [-0.455, 0.375, -0.2], gas: [-0.235, 0.375, -0.21], brake: [-0.32, 0.39, -0.2], sole: 0.6 };
/** Left of the middle sits the driver, and in front of him the dials; the mirror looks past his shoulder. */
export const MIRROR: Glass = { at: [0.05, onTop(0.004, -0.06).p[1] + 0.115, -0.045], w: 0.2, h: 0.058 };
/** Every dial: where it is, how big, and its place in the picture (middle and width). The first two have live hands. */
const DIALS: [number, number, number, number, number, number][] = [[-0.43, 0.762, 0.05, 0.125, 0.625, 0.25], [-0.255, 0.762, 0.05, 0.375, 0.625, 0.25], ...[-0.12, -0.03, 0.06].map((x, i): [number, number, number, number, number, number] => [x, 0.79, 0.027, 0.5625 + i * 0.125, 0.5625, 0.125]), ...[-0.075, 0.015].map((x, i): [number, number, number, number, number, number] => [x, 0.722, 0.027, 0.5625 + i * 0.125, 0.5625, 0.125])];
const FACE: V3 = [0, 0.12, 1], onDash = (x: number, y: number): V3 => [x, y, 0.0745 + (y - 0.76) * -0.12];
const live = (i: number, of: Gauge['of'], to: number): Gauge => ({ at: add(onDash(DIALS[i][0], DIALS[i][1]), FACE, 0.0034), dir: FACE, r: DIALS[i][2] * 0.94, of, from: 0, to, sweep: [-Math.PI * 0.75, Math.PI * 0.75] });
export const GAUGES: Gauge[] = [live(0, 'rpm', 8000), live(1, 'mph', 180)];
const leather = (light = 1, pleat = 0, ao = 0.8): Tag => [light, pleat, ao, 0];

/** Two bucket seats, a flat black dashboard full of dials, a wooden wheel: nothing that a race would not need. */
export function interior(hide: Shape, dark: Shape, chrome: Shape, decal: Shape) {
  const half = COCKPIT.slice(0, COCKPIT.length / 2 + 1), rim = half.map(([x, z]) => onTop(Math.max(0.004, x), z).p[1]), wall = (i: number, y: number, inn: number): V3 => { const [x, z] = half[i]; return [Math.max(0, x + (x > 0.3 ? 0.006 - inn : 0)), y, z + (z < 0.2 ? -0.004 : z > 0.8 ? 0.006 : 0)]; };
  twice([hide, dark], () => {
    // The tub: trimmed all round from the padded edge down to the floor, open in front under the dashboard.
    const low = (z: number, x: number) => (z < 0.2 && x < 0.62 ? 0.64 : 0.262);
    hide.skin(half.map(([x, z], i) => [0, 0.03, 0.12, 0.3, 0.6, 1].map((t) => wall(i, rim[i] - 0.004 + (low(z, x) - rim[i]) * t, 0.02 * Math.sin(Math.PI * Math.min(1, t * 1.6))))), { tag: leather(0.8, 0, 0.55) });
    dark.skin(range(-0.62, 0.95, 8).map((z) => [0, 0.35, 0.69].map((x): V3 => [x, 0.262, z])), { tag: CARPET });
    dark.skin(([[0.262, -0.62], [0.45, -0.66], [0.66, -0.62], [0.68, 0.03]] as V2[]).map(([y, z]) => [0, 0.35, 0.64].map((x): V3 => [x, y, z])), { tag: BLACK }); dark.skin([-0.64, 0.12].map((z) => [0.26, 0.7].map((y): V3 => [0.64, y, z])), { tag: BLACK });
    // Seats.
    cushion(hide, [[0.36, 0.37], [0.375, 0.455], [0.44, 0.48], [0.6, 0.46], [0.76, 0.432], [0.82, 0.39], [0.74, 0.33], [0.5, 0.32]], 0.125, 0.56, 0.05, leather(1, 1)); cushion(hide, [[0.735, 0.44], [0.755, 0.56], [0.795, 0.7], [0.835, 0.81], [0.865, 0.845], [0.9, 0.835], [0.905, 0.76], [0.89, 0.6], [0.84, 0.43]], 0.125, 0.56, 0.065, leather(1, 0.9));
    for (const x of [0.135, 0.55]) hide.tube(even(through<V3>([[x, 0.5, 0.4], [x, 0.515, 0.55], [x, 0.525, 0.72], [x, 0.62, 0.765], [x, 0.76, 0.81], [x + (x < 0.3 ? 0.02 : -0.02), 0.83, 0.845]]), 30), 0.024, 12, { tag: leather(1.05) });
  });
  // Tunnel with a gear lever that leans forwards, as in the real one.
  dark.box(0.2, 0.22, 1.25, 0.05, place(0, 0.34, 0.2), { tag: CARPET, seg: 4 }); dark.lathe([[0.06, 0], [0.045, 0.03], [0.018, 0.05]], 24, aim([0, 0.45, 0.34], [0, 1, 0]), { tag: TRIM }); chrome.tube(even(through<V3>([[0, 0.46, 0.34], [0, 0.56, 0.35], [-0.005, 0.65, 0.3], [-0.01, 0.7, 0.27]]), 14), 0.008, 10); dark.lathe([[0, -0.02], [0.016, -0.014], [0.022, 0], [0.016, 0.015], [0, 0.021]], 20, aim([-0.01, 0.715, 0.262], [0, 1, 0]), { tag: [0.01, 0.01, 0.01, 0.12] });
  // Dashboard and its dials.
  dark.box(1.04, 0.17, 0.03, 0.012, place(0, 0.738, 0.06, -0.12), { tag: TRIM, seg: 3 });
  // A rolled edge below, a lid on the passenger's side with its knob, the key, and the screws that hold it all.
  dark.tube(range(-0.515, 0.515, 12).map((x): V3 => [x, 0.655, 0.0845]), 0.011, 12, { tag: TRIM });
  { const p = (x: number, y: number): V3 => add(onDash(x, y), FACE, 0.0016); for (const [a, b] of [[[0.315, 0.69], [0.49, 0.69]], [[0.315, 0.8], [0.49, 0.8]], [[0.315, 0.69], [0.315, 0.8]], [[0.49, 0.69], [0.49, 0.8]]] as [V2, V2][]) dark.tube([p(...a), p(...b)], 0.0016, 6, { tag: LINE }); chrome.lathe([[0.01, 0], [0.006, 0.006], [0.0095, 0.012], [0.007, 0.018], [0, 0.019]], 20, aim(p(0.4025, 0.778), FACE)); }
  { const m = aim(onDash(0.095, 0.7), FACE); chrome.lathe([[0.013, 0], [0.0125, 0.004], [0.009, 0.006], [0, 0.006]], 24, m); chrome.box(0.0028, 0.024, 0.014, 0.001, place(0.095, 0.694, 0.096)); dark.box(0.02, 0.034, 0.003, 0.0014, place(0.096, 0.664, 0.1, 0.1, 0.2), { tag: [0.12, 0.03, 0.012, 0.4] }); }
  for (const x of [-0.5, 0.505]) for (const y of [0.68, 0.808]) chrome.lathe([[0.0052, 0], [0.0045, 0.0018], [0, 0.0024]], 12, aim(onDash(x, y), FACE));
  // Three round pedals on their arms.
  for (const [x, w] of [[-0.44, 0.03], [-0.335, 0.03], [-0.235, 0.024]]) { const at: V3 = [x, 0.43, -0.39], m = aim(at, [0, 0.35, 1]); chrome.lathe([[w, -0.006], [w, 0.002], [w * 0.9, 0.004], [0, 0.004]], 28, m); dark.lathe([[w * 0.86, 0.004], [w * 0.84, 0.0075], [0, 0.0078]], 24, m, { tag: RUBBER }); dark.tube([add(at, [0, 0, -0.005]), add(at, [0, 0.1, -0.07]), add(at, [0, 0.24, -0.08])], 0.007, 8, { tag: LINE }); }
  for (const [x, y, r, u, v, w] of DIALS) { const m = aim(onDash(x, y), FACE); chrome.lathe([[r * 1.13, -0.004], [r * 1.12, 0.006], [r * 1.02, 0.009], [r * 0.97, 0.003]], 48, m); decal.lathe([[r, 0.003], [0, 0.003]], 48, m, { tag: [1, 0, 0, 0], uv: (i, j) => { const a = (i / 48) * Math.PI * 2, k = j ? 0 : w * 0.48; return [u + Math.cos(a) * k, v - Math.sin(a) * k]; } }); }
  for (const x of range(0.12, 0.28, 4)) { chrome.lathe([[0.008, 0], [0.007, 0.006], [0, 0.007]], 12, aim([x, 0.735, 0.077], [0, 0.12, 1])); chrome.tube([[x, 0.735, 0.08], [x, 0.742, 0.096]], 0.003, 8); }
  // The column behind the wheel; the wheel itself is `helm`.
  const at = (h: number): V3 => add(HELM.at, HELM.axis, h); dark.tube([at(-0.05), at(-0.26)], 0.02, 18, { tag: TRIM }); chrome.tube([at(-0.046), at(-0.06)], 0.024, 20);
  // Mirror on the dashboard's top. Its glass is set in by `assemble`.
  const foot = onTop(0.004, -0.06).p; chrome.tube([foot, add(foot, [MIRROR.at[0] * 0.5, 0.06, 0]), add(MIRROR.at, [0, -0.012, -0.018])], 0.005, 10); chrome.lathe([[0.02, -0.002], [0.019, 0.004], [0.008, 0.008]], 20, aim(foot, [0, 1, 0])); housing(chrome, MIRROR, EYE);
}

/** Wheel: a rim of polished wood, three pairs of bright spokes, rivets. */
export function helm(s: Shape) {
  const { at: c, axis: ax, r: R, thick } = HELM, e2: V3 = [0, ax[2], -ax[1]], at = (r: number, a: number, h = 0): V3 => add(add(add(c, [1, 0, 0], Math.cos(a) * r), e2, Math.sin(a) * r), ax, h), BRIGHT: Tag = [0.71, 0.72, 0.735, -0.07], m = aim(c, ax);
  s.tube(range(0, Math.PI * 2, 120).map((a) => at(R, a)), thick, 18, { closed: true, caps: false, tag: [0.27, 0.085, 0.022, KIND.wood + 0.16] });
  // The steel that the wood is riveted to shows as a thin line inside.
  s.tube(range(0, Math.PI * 2, 120).map((a) => at(R - thick - 0.0002, a)), 0.0026, 10, { closed: true, caps: false, tag: BRIGHT });
  for (let i = 0; i < 18; i++) { const a = ((i + 0.5) / 18) * Math.PI * 2; s.lathe([[0.0032, -0.0004], [0.0026, 0.0009], [0, 0.0013]], 10, aim(at(R - thick * 0.45, a, thick * 0.88), ax), { tag: BRIGHT }); }
  for (const a of [0.12, Math.PI - 0.12, -Math.PI / 2]) for (const k of [-1, 1]) s.tube([at(0.03, a + k * 0.32, -0.032), at(0.1, a + k * 0.13, -0.018), at(R - 0.009, a + k * 0.075, -0.002)], 0.0062, 12, { tag: BRIGHT });
  s.lathe([[0.045, -0.045], [0.046, -0.03], [0.036, -0.022], [0.03, -0.02]], 48, m, { tag: BRIGHT }); s.lathe([[0.03, -0.021], [0.0285, -0.0165], [0.02, -0.0125], [0, -0.01]], 48, m, { tag: [0.01, 0.01, 0.011, 0.16] });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; s.lathe([[0.0028, -0.0002], [0.0026, 0.0016], [0, 0.0018]], 6, aim(at(0.0385, a, -0.0238), ax), { tag: BRIGHT }); }
}
