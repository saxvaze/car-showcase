import * as THREE from 'three/webgpu';
import { aim, range, Shape, type Tag, type V2 } from '../geo';
import { SIZE } from './shape';

/** One wheel about the x axis, its good side towards +x: a fat tyre, a polished dished rim, a cast centre and a three-eared nut. The back pair is the same, drawn wider. */
export function wheel(): { rubber: Shape; bright: Shape } {
  const rubber = new Shape(), bright = new Shape(), axis = aim([0, 0, 0], [1, 0, 0]), R = SIZE.wheelRadius;
  const inner: V2[] = [[0.192, -0.092], [0.21, -0.11], [0.245, -0.12], [0.285, -0.119], [0.312, -0.11], [0.327, -0.097]], g = 0.0075, tread: V2[] = [];
  for (const x of [-0.06, -0.03, 0, 0.03, 0.06]) { const r = R - 0.5 * x * x; tread.push([r, x - 0.0036], [r - g, x - 0.0024], [r - g, x + 0.0024], [r, x + 0.0036]); }
  const P: V2[] = [...inner, [0.3325, -0.088], ...tread, [0.3325, 0.088], ...[...inner].reverse().map(([r, x]): V2 => [r, -x])], t0 = inner.length, t1 = t0 + tread.length + 1;
  // The lettering lies on the flank; the shader finds it by the second number.
  const uv = (j: number) => (j > t1 ? 0.0726 + Math.max(0, 0.312 - P[j][0]) * 0.29 : Math.min(0.07, P[j][1]));
  rubber.lathe(P, 104, axis, { sharp: [t0, ...tread.map((_, i) => t0 + 1 + i), t1], tag: (_, j) => [0, j > t0 && j < t1 ? 1 : 0, 0, 0], uv: (i, j) => [i / 104, uv(j)] });
  // Rim: a polished lip and a deep step down to the spokes.
  bright.lathe([[0.19, 0.086], [0.2, 0.108], [0.2035, 0.1135], [0.2015, 0.1185], [0.195, 0.1185], [0.189, 0.113], [0.1835, 0.09], [0.179, 0.06], [0.1755, 0.03], [0.166, 0.018], [0.158, 0.014]], 88, axis, { tag: (_, j) => [j > 8 ? 0.2 : 0.02, 0, 0, 0] });
  // Cast centre in dark grey: ten slots open to the rim, a rib on every spoke between them.
  const CAST: Tag = [0.3, 0, 0, 0], GREY: Tag = [0, 0, 1, 0], turn = new THREE.Matrix4(), S = 10, flat = (): V2 => [0.94, 0.625];
  const wave = (a: number) => ((((a / (Math.PI * 2)) * S) % 1) + 1) % 1 - 0.5, face = (u: number, v: number): [number, number, number] => {
    const r = 0.045 + 0.125 * u, a = v * Math.PI * 2, off = (0.5 - Math.abs(wave(a))) * ((Math.PI * 2) / S) * r, rib = Math.max(0, 1 - (off / 0.0062) ** 2) ** 2 * 0.0085 * Math.min(1, u * 5);
    return [0.05 - 0.024 * u ** 0.8 + rib, r * Math.cos(a), r * Math.sin(a)];
  };
  const slot = (p: number[]) => { const r = Math.hypot(p[1], p[2]), side = Math.abs(wave(Math.atan2(p[2], p[1]))) * ((Math.PI * 2) / S) * r, w = 0.0135 + (r - 0.1) * 0.13; return r < 0.1 ? Math.hypot(side, r - 0.1) - 0.0135 : side - w; };
  for (const line of rubber.surface(face, range(0, 1, 18), range(0, 1, 260), { keep: slot, tag: () => GREY, uv: flat })) rubber.skin(line.map(({ p }) => [p, [p[0] - 0.026, p[1], p[2]]] as [number, number, number][]), { tag: GREY, uv: flat, flip: true });
  bright.lathe([[0.062, 0.02], [0.062, 0.05], [0.057, 0.057], [0.04, 0.06], [0.036, 0.066]], 40, axis, { sharp: [2], tag: CAST });
  rubber.lathe([[0.176, 0.008], [0.15, -0.012], [0.06, -0.012], [0, -0.012]], 48, axis, { tag: [0, 0, 3, 0] }); rubber.lathe([[0, -0.07], [0.14, -0.07], [0.165, -0.05], [0.19, -0.05]], 48, axis, { tag: [0, 0, 3, 0] });
  // The nut one hits with a hammer.
  bright.lathe([[0.037, 0.06], [0.036, 0.078], [0.03, 0.092], [0.021, 0.1], [0.012, 0.104], [0, 0.105]], 36, axis);
  for (let k = 0; k < 3; k++) { turn.makeRotationX((k / 3) * Math.PI * 2 + 0.3); bright.box(0.013, 0.086, 0.021, 0.006, new THREE.Matrix4().multiplyMatrices(turn, new THREE.Matrix4().makeTranslation(0.086, 0.059, 0).multiply(new THREE.Matrix4().makeRotationZ(0.14))), { seg: 3 }); }
  return { rubber, bright };
}
