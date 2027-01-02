import { clamp, lerp, smooth } from '../core/math';
import { B, type Bone, type Frame3 } from '../people/bones';
import { add, bump, cross, curve, dot, limb, mul, sub, unit, type Cut, type V3, type Weights } from '../people/geo';
import { SLOT } from '../people/look';
import type { Side } from '../people/wear';

/**
 * A hand one looks at from half a metre away for as long as one drives: knuckles that stay round when the fingers bend, tendons, nails.
 * It has the same bones as the hands of the people in the street (`fingers` in `wear.ts`). `x` runs towards the thumb, `y` along the fingers, `z` out of the palm.
 */
export function driverHand(cut: Cut, fr: Frame3, side: Side, s: 1 | -1) {
  const g = fr.hand * (fr.tall / 1.75) * 1.02, bone = (n: string) => B[n.replace('*', side) as Bone], at = (n: string) => fr.at[n.replace('*', side) as Bone], w = at('hand*'), Y = unit(sub(w, at('elbow*'))), X = unit(sub([0, 0, -1], mul(Y, dot([0, 0, -1], Y)))), Z = unit(cross(X, Y)), pz = dot(Z, [-s, 0, 0]) > 0 ? Z : mul(Z, -1);
  const to = (x: number, y: number, z: number): V3 => add(add(add(w, X, x * g), Y, y * g), pz, z * g), H = bone('hand*'), uv = (): [number, number] => [0.4, 0];
  // Fingers: where the knuckle is, length, thickness, whose bones they use.
  const four: [number, number, number, number, string][] = [[0.0285, 0.089, 0.074, 0.0087, 'index'], [0.0095, 0.093, 0.082, 0.009, 'rest'], [-0.0098, 0.09, 0.076, 0.0086, 'rest'], [-0.0278, 0.082, 0.06, 0.0076, 'rest']];
  const wide = curve([[-0.03, 0.0262], [0, 0.0255], [0.03, 0.0325], [0.062, 0.0395], [0.086, 0.0392], [0.098, 0.0355], [0.104, 0.027]]), deep = curve([[-0.03, 0.02], [0, 0.0185], [0.03, 0.0188], [0.066, 0.0152], [0.088, 0.0122], [0.098, 0.0092], [0.104, 0.005]]);
  // The palm ends in the row of knuckles, and those go a good half of the way with the fingers.
  cut.grid({ nu: 30, nv: 20, loop: true, slot: SLOT.skin, uv, ao: (_, u, v) => { const x = Math.cos(u * 2 * Math.PI) * 0.037, back = Math.max(0, -Math.sin(u * 2 * Math.PI)), y = -0.03 + v * 0.134; let gap = 1; for (const q of [0.019, 0, -0.019]) gap -= 0.35 * back * bump(x, q, 0.004) * bump(y, 0.098, 0.014); return gap; },
    skin: (_, u, v): Weights => { const y = -0.03 + v * 0.134, x = Math.cos(u * 2 * Math.PI) * wide(y), t = smooth(0.02, 0.3, v), f = 0.62 * smooth(0.07, 0.102, y), i = smooth(0.012, 0.026, x); return [[bone('fore*'), 1 - t], [H, t * (1 - f)], [bone('index*1'), t * f * i], [bone('rest*1'), t * f * (1 - i)]]; },
    at: (u, v) => {
      const a = u * Math.PI * 2, y = -0.03 + v * 0.134, c = Math.cos(a), si = Math.sin(a), d = deep(y), x = c * wide(y) + 0.003 * smooth(0.02, 0.07, y), back = Math.max(0, -si) ** 0.7; let out = 0;
      for (const [bx, by] of four) out += back * (0.0032 * bump(x, bx, 0.0075) * bump(y, by - 0.002, 0.011) + 0.0011 * bump(x, lerp(bx * 0.45, bx, smooth(0.01, 0.08, y)), 0.0036) * smooth(0.012, 0.035, y) * smooth(0.085, 0.07, y));
      const thumb = 0.011 * bump(y, 0.03, 0.026) * Math.max(0, si) * Math.max(0, c * 0.7 + 0.3), heel = 0.005 * bump(y, 0.024, 0.02) * Math.max(0, si) * Math.max(0, 0.4 - c);
      return to(x, y - 0.007 * smooth(0.075, 0.1, y) * Math.abs(c - 0.25), si * d - out + thumb + heel + 0.005 * smooth(0.05, 0.104, y));
    } });
  const nail = (tip: V3, along: V3, up: V3, r: number) => { const side1 = unit(cross(along, up)); cut.grid({ nu: 6, nv: 5, slot: SLOT.scarf, calm: true, from: add(tip, up, -0.02), skin: () => last, at: (u, v) => { const x = (u - 0.5) * 2, y = v * 2 - 1, k = Math.sqrt(Math.max(0, 1 - Math.max(0, -y) ** 3 * 0.5)); return add(add(add(tip, side1, x * r * 0.68 * k), along, y * r * 0.86), up, 0.0006 - 0.0042 * (r / 0.0087) * (x * x) * 0.55 - 0.0006 * y * y); } }); };
  let last: Weights = [];
  for (const [bx, by, L, r, name] of four) {
    const bend = [0.2, 0.32, 0.24]; let a = 0.06, p: [number, number] = [by - 0.012, 0.0035]; const pts: V3[] = [to(bx * 0.97, by - 0.024, 0.003)], seg = [0.012 + L * 0.46, L * 0.29, L * 0.25], spread = (bx - 0.002) * 0.9; pts.push(to(bx, p[0], p[1]));
    seg.forEach((q, i) => { a += bend[i] * (name === 'index' ? 0.75 : 1); p = [p[0] + Math.cos(a) * q, p[1] + Math.sin(a) * q]; pts.push(to(bx + ((spread * (p[0] - by)) / 0.5) * 0.55, p[0], p[1])); });
    const tube = limb(pts, (q, t) => { const k = q / T, pad = Math.max(0, -Math.cos(t)); return g * (r * (1 - 0.17 * k) * Math.sqrt(clamp((1 - k) * 8.5, 0, 1)) * (1 + 0.03 * Math.abs(Math.sin(t))) + 0.0009 * bump(k, 0.5, 0.055) * (1 - pad) + 0.0006 * bump(k, 0.77, 0.04) * (1 - pad) + 0.0009 * pad * (bump(k, 0.36, 0.1) + bump(k, 0.9, 0.08) + 0.6 * bump(k, 0.64, 0.06))); }, mul(pz, -1)), T = tube.total, b1 = bone(`${name}*1`), b2 = bone(`${name}*2`);
    cut.grid({ nu: 13, nv: 22, loop: true, slot: SLOT.skin, uv, at: (u, v) => tube.at(u * Math.PI * 2, T * (1 - (1 - v) ** 1.25)), ao: (_, __, v) => { const k = 1 - (1 - v) ** 1.25; return (0.78 + 0.22 * smooth(0.1, 0.4, k)) * (1 - 0.16 * bump(k, 0.505, 0.02) - 0.12 * bump(k, 0.775, 0.016)); }, skin: (_, __, v) => { const t = 1 - (1 - v) ** 1.25, x = smooth(0.04, 0.24, t), y = smooth(0.42, 0.6, t); return [[H, (1 - x) * 0.6], [b1, x - y + (1 - x) * 0.4], [b2, y]]; } });
    last = [[b2, 1]]; const q = tube.where(T * 0.905), n = unit(sub(mul(pz, -1), mul(q.T, dot(mul(pz, -1), q.T)))); nail(add(q.c, n, g * r * 0.8), q.T, n, r * g);
  }
  const th = limb([to(0.012, 0.014, 0.004), to(0.031, 0.038, 0.009), to(0.047, 0.064, 0.013), to(0.051, 0.091, 0.017), to(0.049, 0.108, 0.02)], (q) => { const t = q / TT; return g * ((0.0132 - 0.0042 * smooth(0, 0.55, t)) * Math.sqrt(clamp((1 - t) * 7.5, 0, 1)) + 0.0009 * bump(t, 0.66, 0.05) + 0.0007 * bump(t, 0.88, 0.07)); }, X), TT = th.total;
  cut.grid({ nu: 14, nv: 18, loop: true, slot: SLOT.skin, uv, at: (u, v) => th.at(u * Math.PI * 2, TT * (1 - (1 - v) ** 1.3)), ao: (_, __, v) => 1 - 0.15 * bump(1 - (1 - v) ** 1.3, 0.665, 0.018), skin: (_, __, v) => { const t = 1 - (1 - v) ** 1.3, x = smooth(0.05, 0.4, t), y = smooth(0.55, 0.72, t); return [[H, 1 - x], [bone('thumb*1'), x - y], [bone('thumb*2'), y]]; } });
  last = [[bone('thumb*2'), 1]]; { const q = th.where(TT * 0.89), out = unit(add(mul(X, 0.75), mul(pz, -0.66))), n = unit(sub(out, mul(q.T, dot(out, q.T)))); nail(add(q.c, n, g * 0.0078), q.T, n, 0.0102 * g); }
}
