import { add, aim, cushion, even, place, range, type Shape, through, twice, type Tag, type V2, type V3 } from '../geo';
import { BLACK } from './body';
import { COCKPIT, onTop } from './shape';

const TRIM: Tag = [0.011, 0.011, 0.012, 0.6], CARPET: Tag = [0.012, 0.012, 0.013, 0.95], WOOD: Tag = [0.2, 0.07, 0.022, 0.22];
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
    cushion(hide, [[0.36, 0.4], [0.375, 0.485], [0.44, 0.51], [0.6, 0.49], [0.76, 0.462], [0.82, 0.42], [0.74, 0.36], [0.5, 0.35]], 0.125, 0.56, 0.05, leather(1, 1)); cushion(hide, [[0.735, 0.44], [0.755, 0.56], [0.795, 0.7], [0.835, 0.81], [0.865, 0.845], [0.9, 0.835], [0.905, 0.76], [0.89, 0.6], [0.84, 0.43]], 0.125, 0.56, 0.065, leather(1, 0.9));
    for (const x of [0.135, 0.55]) hide.tube(even(through<V3>([[x, 0.5, 0.4], [x, 0.515, 0.55], [x, 0.525, 0.72], [x, 0.62, 0.765], [x, 0.76, 0.81], [x + (x < 0.3 ? 0.02 : -0.02), 0.83, 0.845]]), 30), 0.024, 12, { tag: leather(1.05) });
  });
  // Tunnel with a gear lever that leans forwards, as in the real one.
  dark.box(0.2, 0.22, 1.25, 0.05, place(0, 0.34, 0.2), { tag: CARPET, seg: 4 }); dark.lathe([[0.06, 0], [0.045, 0.03], [0.018, 0.05]], 24, aim([0, 0.45, 0.34], [0, 1, 0]), { tag: TRIM }); chrome.tube(even(through<V3>([[0, 0.46, 0.34], [0, 0.56, 0.35], [-0.005, 0.65, 0.3], [-0.01, 0.7, 0.27]]), 14), 0.008, 10); dark.lathe([[0, -0.02], [0.016, -0.014], [0.022, 0], [0.016, 0.015], [0, 0.021]], 20, aim([-0.01, 0.715, 0.262], [0, 1, 0]), { tag: [0.01, 0.01, 0.01, 0.12] });
  // Dashboard and its dials.
  dark.box(1.04, 0.17, 0.03, 0.012, place(0, 0.738, 0.06, -0.12), { tag: TRIM, seg: 3 });
  const dial = (x: number, y: number, r: number, u: number, v: number, w: number) => { const m = aim([x, y, 0.0745 + (y - 0.76) * -0.12], [0, 0.12, 1]); chrome.lathe([[r * 1.13, -0.004], [r * 1.12, 0.006], [r * 1.02, 0.009], [r * 0.97, 0.003]], 32, m); decal.lathe([[r, 0.003], [0, 0.003]], 32, m, { tag: [1, 0, 0, 0], uv: (i, j) => { const a = (i / 32) * Math.PI * 2, k = j ? 0 : w * 0.48; return [u + Math.cos(a) * k, v - Math.sin(a) * k]; } }); };
  dial(-0.43, 0.762, 0.05, 0.125, 0.625, 0.25); dial(-0.255, 0.762, 0.05, 0.375, 0.625, 0.25); [-0.12, -0.03, 0.06].forEach((x, i) => dial(x, 0.79, 0.027, 0.5625 + i * 0.125, 0.5625, 0.125)); [-0.075, 0.015].forEach((x, i) => dial(x, 0.722, 0.027, 0.5625 + i * 0.125, 0.5625, 0.125));
  for (const x of range(0.12, 0.28, 4)) { chrome.lathe([[0.008, 0], [0.007, 0.006], [0, 0.007]], 12, aim([x, 0.735, 0.077], [0, 0.12, 1])); chrome.tube([[x, 0.735, 0.08], [x, 0.742, 0.096]], 0.003, 8); }
  // Wheel: wooden rim, three bright spokes, rivets.
  const c: V3 = [-0.342, 0.79, 0.27], ax: V3 = [0, 0.33, 0.944], e2: V3 = [0, 0.944, -0.33], at = (r: number, a: number, h = 0): V3 => add(add(add(c, [1, 0, 0], Math.cos(a) * r), e2, Math.sin(a) * r), ax, h);
  dark.tube(range(0, Math.PI * 2, 72).map((a) => at(0.186, a)), 0.0125, 12, { closed: true, caps: false, tag: WOOD }); chrome.tube(range(0, Math.PI * 2, 72).map((a) => at(0.1735, a)), 0.0035, 8, { closed: true, caps: false });
  for (const a of [0.12, Math.PI - 0.12, -Math.PI / 2]) for (const k of [-1, 1]) chrome.tube([at(0.03, a + k * 0.32, -0.032), at(0.1, a + k * 0.13, -0.018), at(0.178, a + k * 0.075, -0.002)], 0.0065, 8);
  chrome.lathe([[0.045, -0.045], [0.046, -0.03], [0.036, -0.022], [0.03, -0.02]], 28, aim(c, ax)); dark.lathe([[0.03, -0.021], [0.022, -0.013], [0, -0.01]], 24, aim(c, ax), { tag: [0.01, 0.01, 0.01, 0.2] }); dark.tube([at(0, 0, -0.04), at(0, 0, -0.26)], 0.02, 12, { tag: TRIM });
  // Mirror on the dashboard's top.
  { const p = onTop(0.004, -0.06).p; chrome.tube([p, add(p, [0, 0.055, 0.0])], 0.005, 8); chrome.box(0.17, 0.045, 0.016, 0.007, place(0, p[1] + 0.075, p[2], 0.1)); dark.box(0.155, 0.034, 0.004, 0.001, place(0, p[1] + 0.074, p[2] + 0.0085, 0.1), { tag: [0.03, 0.035, 0.04, 0.08] }); }
}
