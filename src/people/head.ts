import { clamp, lerp, rng, smooth } from '../core/math';
import { B, type Frame3 } from './bones';
import { add, bump, cross, curve, dot, limb, mix, mul, noise, sub, unit, type Cut, type V3, type Weights } from './geo';
import { SLOT } from './look';

/**
 * Heads. The shape is a distance field in millimetres, made of soft lumps where the bones, the fat and the muscles
 * are: x to the person's right, y up from the eyes, f forwards. Rays from inside find its surface.
 */
export interface Face {
  female: boolean;
  /** 1 is average. */
  jaw: number; cheek: number; brow: number; noseW: number; noseL: number; noseH: number; lips: number; mouth: number; chin: number; full: number; eyes: number;
  /** 0 young, 1 old. */
  age: number;
  /** Outer corner of the eye up, radians; how far the lids are open. */
  tilt: number; open: number;
}
export type Field = (x: number, y: number, f: number) => number;

export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
export const egg = (x: number, y: number, f: number, cx: number, cy: number, cf: number, rx: number, ry: number, rf: number) => { const a = x - cx, b = y - cy, c = f - cf, k0 = Math.hypot(a / rx, b / ry, c / rf), k1 = Math.hypot(a / (rx * rx), b / (ry * ry), c / (rf * rf)); return k1 < 1e-9 ? -Math.min(rx, ry, rf) : (k0 * (k0 - 1)) / k1; };
export const rod = (x: number, y: number, f: number, a: V3, b: V3, ra: number, rb: number) => { const bx = b[0] - a[0], by = b[1] - a[1], bf = b[2] - a[2], px = x - a[0], py = y - a[1], pf = f - a[2], h = clamp((px * bx + py * by + pf * bf) / (bx * bx + by * by + bf * bf), 0, 1); return Math.hypot(px - bx * h, py - by * h, pf - bf * h) - lerp(ra, rb, h); };

/** Where the eyeballs sit, and how big they are. */
export const EYE = { x: 31.5, y: 0, f: 66.5, r: 12.6 };
/** The line between the lips. */
export const LIPS_Y = -67;

export function skull(k: Face): Field {
  const m = k.female ? 0 : 1, nl = 38 * k.noseL, tip = 109 + 5 * k.noseH, w = k.mouth * 24, L = k.lips;
  return (sx, y, f) => {
    const x = Math.abs(sx);
    let d = egg(x, y, f, 0, 30, -3, 75, 83, 95);
    d = smin(d, egg(x, y, f, 0, 30, 34, 63, 44, 55), 22);                                         // forehead
    d = smin(d, egg(x, y, f, 0, -34, 40, 56 * lerp(1, k.jaw, 0.5), 66, 47), 26);                  // the face behind the features
    d = smin(d, rod(x, y, f, [48 * k.jaw, -58, 6], [15 * k.jaw, -99, 74 + 3 * k.chin], 13 + m * 1.5, 10), 20); // jawbone
    d = smin(d, egg(x, y, f, 0, -98 - 2 * m, 79 + 4 * k.chin, 18 + m * 5, 14, 14), 14);           // chin
    d = smin(d, egg(x, y, f, 45 * k.cheek, -20, 49, 18, 14, 26), 20);                             // cheekbone
    d = smin(d, egg(x, y, f, 45 * k.jaw, -46, 27, 16.5 * k.full, 33, 27), 22);                    // chewing muscle
    d = smin(d, egg(x, y, f, 35, -48, 59, 20 * k.full, 25, 22 * k.full), 22);                     // cheek
    d = smin(d, rod(x, y, f, [9, 15, 84], [47, 17, 67], (5.5 + 2.6 * m) * k.brow, 6), 13);        // brow
    d = smax(d, -egg(x, y, f, 31, -2, 98, 20, 13.5, 21 + 3 * k.age), 15);                         // socket
    d = smin(d, egg(x, y, f, 0, -64, 73, 31, 24, 25), 14);                                        // what the teeth push out
    d = smin(d, rod(x, y, f, [0, 9, 81], [0, -nl + 7, tip - 10], 6.2 + m, 7.4 * k.noseW), 9);     // bridge of the nose
    d = smin(d, egg(x, y, f, 0, -nl, tip - 9.5, 8.6 * k.noseW, 8, 9.5), 6);                       // its tip
    d = smin(d, egg(x, y, f, 11.5 * k.noseW, -nl - 3.2, 92, 6 * k.noseW, 6.6, 9), 5);             // its wings
    d = smax(d, -egg(x, y, f, 6.2 * k.noseW, -nl - 11, 97, 3.6, 5, 6), 3);                        // nostrils
    d = smax(d, -rod(x, y, f, [0, -50, 104], [0, -57, 104.5], 2.2, 2.6), 4);                      // groove under the nose
    // Lips: two soft rolls that meet, the upper with its bow.
    if (x < w + 14 && y < -40 && y > -96) {
      const t = clamp(x / w, 0, 1), back = 14 * t * t, over = Math.max(0, x - w), bow = 1.5 * bump(x, 6, 4.5) - 1.2 * bump(x, 0, 3);
      const up = Math.hypot(y - (LIPS_Y + 4 * L * (1 - t * 0.75) + bow * (1 - t)), (f - (94.5 - back)) * 0.85, over * 1.4) - 5 * L * (1 - 0.72 * t * t), lo = Math.hypot(y - (LIPS_Y - 5 * L * (1 - t * 0.8)), (f - (92.6 - back)) * 0.85, over * 1.4) - 6.2 * L * (1 - 0.75 * t * t);
      d = smin(d, up, 5); d = smin(d, lo, 5);
      d = smax(d, 0.1 - Math.hypot(y - LIPS_Y - 0.8 * t * t, Math.max(0, 90 - back - f), over), 3.2); // where they meet
    }
    d = smax(d, -egg(x, y, f, 0, -85, 104, 17, 5.5, 9), 9);                                       // hollow above the chin
    d = smax(d, -egg(x, y, f, w + 3, -68, 86, 2.4, 4, 3.4), 7);                                   // corners of the mouth
    if (k.age > 0) { // what the years do
      const line = rod(x, y, f, [15, -42, 93], [30, -68, 80], 1.6, 2.2), bag = rod(x, y, f, [20, -14, 85], [42, -14, 72], 2, 2);
      d = smax(d, -line - 3 * (1 - k.age), 5); d = smin(d, bag + 4 * (1 - k.age), 6); d = smax(d, -egg(x, y, f, 62, -50, 66, 10, 22, 13) - 3 - 14 * (1 - k.age), 18);
    }
    return smax(d, -egg(x, y, f, 88, 22, 66, 21, 30, 30), 18);                                    // temple
  };
}

const C0: V3 = [0, -12, 8];
/** The point where a ray from inside the head comes out. Angles: turn from the front towards the right ear, and height. */
export const skinAt = (sdf: Field) => (turn: number, up: number): V3 => {
  const c = Math.cos(up), d: V3 = [c * Math.sin(turn), Math.sin(up), c * Math.cos(turn)]; let r = 165;
  for (let i = 0; i < 48; i++) { const e = sdf(C0[0] + d[0] * r, C0[1] + d[1] * r, C0[2] + d[2] * r); r -= e * 0.72; if (Math.abs(e) < 0.03 || r < 20) break; }
  return [C0[0] + d[0] * r, C0[1] + d[1] * r, C0[2] + d[2] * r];
};
const slope = (f: (p: V3) => number, p: V3, e = 0.8): V3 => unit([f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])]);

/** Lowest height of the hair for a turn of the head: forehead, temple, in front of the ear, nape. */
export type Hairline = (turn: number) => number;
export const hairline = (front: number, temple: number, side: number, nape: number): Hairline => { const c = curve([[0, front], [0.45, front - 3], [0.85, temple], [1.18, side + 14], [1.34, side], [1.62, side + 20], [2.0, side + 6], [2.35, nape + 10], [Math.PI, nape]]); return (t) => c(Math.abs(t)) + 3.5 * noise(t * 7, 3) + 2 * noise(t * 19, 8); };

export interface HeadPlan { face: Face; line: Hairline; /** Thickness of the hair lying on the head, mm: near the line and on top. */ thick: [number, number]; /** Group of the hair on top, for those who may wear a hat. */ scalp?: number; ears?: boolean; lashes: number }

/** Millimetres of the drawing to metres of the person. */
export function place(f: Frame3) { const c: V3 = [0, f.at.head[1] + (0.086 * f.skull * f.tall) / 1.75, f.at.head[2]], k = (f.skull * f.tall) / 1.75 / 1000; return { k, c, to: (p: V3): V3 => [c[0] + p[0] * k, c[1] + p[1] * k, c[2] - p[2] * k], way: (n: V3): V3 => [n[0], n[1], -n[2]] }; }

const rigid = (b: number) => (): Weights => [[b, 1]];

export function buildHead(cut: Cut, fr: Frame3, h: HeadPlan) {
  const { face: k } = h, sdf = skull(k), skin = skinAt(sdf), { to, way, k: mm } = place(fr);
  const turnOf = (u: number) => { const t = 2 * u - 1; return Math.PI * (0.4 * t + 0.6 * t * t * t); }, upOf = curve([[0, -1.5], [0.05, -1.16], [0.16, -0.9], [0.5, -0.4], [0.76, 0.16], [0.88, 0.45], [1, 1.02]]);
  // Every point is asked for several times (place, normal, weights).
  const kept = new Map<number, V3>(), drawn = (u: number, v: number) => { const key = Math.round(u * 4096) * 8192 + Math.round(v * 4096); let p = kept.get(key); if (!p) kept.set(key, (p = skin(turnOf(u), upOf(v)))); return p; };
  cut.grid({
    nu: 74, nv: 62, loop: true, calm: true, slot: SLOT.skin, from: to([0, 0, 0]), at: (u, v) => to(drawn(u, v)), normal: (_, u, v) => way(slope((p) => sdf(p[0], p[1], p[2]), drawn(u, v), 1.7)),
    ao: (_, u, v) => { const p = drawn(u, v), n = slope((q) => sdf(q[0], q[1], q[2]), p, 3); let s = 0; for (const h of [4, 9, 18]) s += clamp(sdf(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h) / h, 0, 1); return 0.25 + 0.25 * s; },
    uv: (u, v) => { const p = drawn(u, v); return p[2] > 0 ? [p[0] / 1000, p[1] / 1000] : [0.2 + p[2] / 1000, p[1] / 1000]; },
    skin: (_, u, v) => {
      const p = drawn(u, v), x = Math.abs(p[0]), w: Weights = [[B.head, 1]];
      if (p[2] > 20) {
        const corner = Math.exp(-(((x - k.mouth * 25) / 13) ** 2 + ((p[1] + 66) / 14) ** 2)), cheek = 0.55 * Math.exp(-(((x - 38) / 17) ** 2 + ((p[1] + 40) / 18) ** 2)), q = clamp(corner + cheek, 0, 0.95); if (q > 0.01) w.push([p[0] > 0 ? B.smileR : B.smileL, q]);
        const jaw = smooth(LIPS_Y + 1.5, LIPS_Y - 3, p[1]) * smooth(70, 40, x) * (1 - q); if (jaw > 0.01) w.push([B.jaw, jaw]);
        const br = Math.exp(-(((p[1] - 20) / 9) ** 2)) * smooth(58, 40, x) * 0.9; if (br > 0.01) w.push([B.brow, br]);
        let rest = 1; for (let i = 1; i < w.length; i++) rest -= w[i][1]; w[0][1] = Math.max(0, rest);
      }
      return w;
    },
  });
  // Neck: two tendons run from behind the ears to the collar bones.
  const n0 = fr.at.neck, base = to([0, -20, -24]), g = fr.tall / 1.75, thick = (fr.female ? 0.0465 : 0.0555) * g, front = (a: number) => (a > Math.PI ? a - 2 * Math.PI : a);
  const neck = limb([add(n0, [0, -0.05 * g, 0.012]), n0, mix(n0, base, 0.5), base], (s, a) => { const t = s / 0.235; return thick * (1 - 0.16 * smooth(0.75, 1, t)) * (1 + 0.55 * smooth(0.45, 0, t)) * (1 + 0.05 * bump(Math.abs(front(a)), lerp(0.25, 1.15, t), 0.28)) + (fr.female ? 0 : 0.0035 * bump(front(a), 0, 0.35) * bump(t, 0.72, 0.16)); });
  cut.grid({ nu: 26, nv: 12, loop: true, slot: SLOT.skin, at: (u, v) => neck.at(u * Math.PI * 2, v * neck.total), uv: (u, v) => [0.3 + u * 0.3, v * 0.15], ao: () => 0.9, skin: (_, __, v) => [[B.chest, smooth(0.45, 0.1, v)], [B.neck, smooth(0.1, 0.45, v) * smooth(1.05, 0.55, v)], [B.head, smooth(0.55, 1, v)]] });

  for (const s of [-1, 1] as const) {
    const eye = B[s < 0 ? 'eyeL' : 'eyeR'], lid = B[s < 0 ? 'lidL' : 'lidR'], e: V3 = [s * EYE.x * k.eyes, EYE.y, EYE.f], r = EYE.r;
    // Eyeball, a little pointed at the clear front. Its texture place is what the painter in the shader reads.
    cut.grid({ nu: 18, nv: 10, loop: true, calm: true, slot: SLOT.eye, from: to(e), skin: rigid(eye), at: (u, v) => { const a = u * Math.PI * 2, b = v * 1.75, q = r + 0.9 * smooth(0.5, 0.25, b); return to([e[0] + Math.sin(b) * Math.cos(a) * q, e[1] + Math.sin(b) * Math.sin(a) * q, e[2] + Math.cos(b) * q]); }, uv: (u, v) => { const a = u * Math.PI * 2, q = Math.sin(Math.min(v * 1.75, 1.57)); return [Math.cos(a) * q, Math.sin(a) * q]; } });
    // Lids: a rim that lies on the eyeball and a sheet that runs up under the brow.
    const wide = 1.06, edge = (t: number, up: boolean) => (up ? 0.36 * k.open * (1 - 0.14 * t * s) : -0.37 * (1 + 0.18 * t * s)) * Math.pow(Math.max(0, 1 - Math.abs(t) ** 2.3), 0.8) + k.tilt * t * s;
    const onBall = (a: number, el: number, R: number, rise = 0): V3 => to([e[0] + Math.sin(a) * Math.cos(el) * R, e[1] + Math.sin(el) * R + rise, e[2] + Math.cos(a) * Math.cos(el) * R]);
    for (const up of [true, false]) {
      const rows = [0.985, 1.085, 1.125, 1.15, 1.17, 1.15];
      cut.grid({ nu: 16, nv: 5, calm: true, slot: SLOT.skin, from: to(e), uv: (u, v) => [(e[0] + (u * 2 - 1) * 14) / 1000, (e[1] + (up ? 5 + v * 7 : -5 - v * 7)) / 1000], ao: (_, __, v) => (v < 0.15 ? 0.45 : 1), skin: (_, __, v) => (up ? [[lid, 1 - smooth(0.35, 0.95, v)], [B.head, smooth(0.35, 0.95, v)]] : [[B.head, 1]]),
        at: (u, v) => { const t = u * 2 - 1, i = v * 5, j = Math.min(4, Math.floor(i)), e0 = edge(t, up); return onBall(t * wide * (1 + 0.05 * v), lerp(e0, up ? 1 : -0.95, Math.max(0, (v - 0.2) / 0.8) ** 1.1), r * lerp(rows[j], rows[j + 1], i - j)); } });
      if (h.lashes > 0 && up) {
        const l = h.lashes;
        cut.grid({ nu: 12, nv: 1, calm: true, slot: SLOT.lash, from: to(e), skin: rigid(lid), uv: (u, v) => [u * 0.98, 0.25 + v * 0.45], at: (u, v) => { const t = u * 2 - 1, o = v * l * (0.55 + 0.45 * Math.abs(t + 0.2 * s)); return onBall(t * wide, edge(t, up), r * 1.08 + o * 0.85, o * 0.55); } });
      }
    }
    if (h.ears !== false) ear(cut, s, skin, to);
  }
  // Hair that lies on the head.
  const top = curve([[0, 0], [0.18, h.thick[0]], [0.55, h.thick[1]], [1, h.thick[1]]]);
  if (h.thick[1] > 0) cut.grid({ nu: 48, nv: 18, loop: true, slot: SLOT.scalp, group: h.scalp, from: to([0, 0, 0]), skin: rigid(B.head), uv: (u, v) => [u * 7, 0.1 + v * 0.42], ao: (_, __, v) => 0.62 + 0.38 * smooth(0, 0.5, v),
    at: (u, v) => { const t = turnOf(u), y = h.line(t), low = Math.atan2(y - C0[1], y > 40 ? 78 : 70), p = skin(t, lerp(low, Math.PI / 2, v)); return to(add(p, unit(sub(p, [0, 10, 0])), top(v) + 1.6 * noise(t * 9, v * 2.5, 3) * smooth(0, 0.3, v) - 0.8)); } });
  return { sdf, skin, to, way, mm };
}

/** An ear: a dish with a rolled rim, a ridge inside it, a lobe. */
function ear(cut: Cut, s: 1 | -1, skin: (t: number, u: number) => V3, to: (p: V3) => V3) {
  const side = skin(s * 1.66, -0.06), base: V3 = [side[0] - s * 1.5, -17, -9], out = unit([s * 0.86, 0, 0.36]), back = unit([s * 0.42, 0, -0.9]), up: V3 = unit([0, 1, -0.17]);
  const R = curve([[0, 16.5], [0.75, 21], [1.3, 28], [1.6, 30], [2.1, 26], [Math.PI, 13.5], [3.9, 17], [4.4, 27], [4.75, 29], [5.2, 23], [5.7, 17.5], [Math.PI * 2, 16.5]]), rise = curve([[0, -1.5], [0.3, -1], [0.45, 4], [0.62, 7.4], [0.76, 5], [0.88, 8.6], [0.97, 8.8], [1, 6]]);
  cut.grid({ nu: 24, nv: 11, loop: true, calm: true, slot: SLOT.skin, from: to(add(base, out, -30)), skin: rigid(B.head), uv: () => [0.16, 0], ao: (_, u, v) => 1 - 0.45 * bump(v, 0.2, 0.22) - 0.3 * bump(v, 0.7, 0.07) * (u < 0.6 ? 1 : 0),
    at: (u, v) => { const t = u * Math.PI * 2, r = R(t), front = smooth(0.35, 0.98, -Math.cos(t)), q = v < 0.82 ? v / 0.82 : 1 - (v - 0.82) * 2.4, lobe = smooth(0.55, 0.95, -Math.sin(t)), h = v < 0.82 ? lerp(rise(q), 4.5 - 3 * q, Math.max(front * 0.85, lobe * 0.7)) : lerp(6, -9, (v - 0.82) / 0.18); return to(add(add(add(base, back, Math.cos(t) * r * q + 3), up, Math.sin(t) * r * q), out, h)); } });
}

// ---- hair in locks ----

export interface Locks {
  count: number; seed: number;
  /** Where one starts, how long and wide it is and how far it stands off (mm). `i` runs to `count`. */
  root(i: number, r: ReturnType<typeof rng>): { turn: number; up: number; long: number; wide: number; lift: number };
  /** The way it wants to grow from here. */
  flow(p: V3, d: V3, s: number, share: number, i: number): V3;
  /** Keeps it off the body: distance to what is in the way, mm. */
  body?(p: V3): number;
  /** How strongly it is drawn back to what it lies on. */
  hug?: number;
  slot?: number; group?: number; parts?: number;
  skin?(p: V3, share: number): Weights;
}

/** Ribbons of strands that grow out of the head and lie on it, on the neck and on the collar. */
export function locks(cut: Cut, fr: Frame3, h: { sdf: Field; skin: (t: number, u: number) => V3 }, l: Locks) {
  const r = rng(l.seed), { to, way } = place(fr), body = (p: V3) => Math.min(h.sdf(p[0], p[1], p[2]), l.body?.(p) ?? 1e9), far = cut.fine < 0.6, n = Math.max(6, Math.round(l.count * (far ? 0.42 : 1))), fat = far ? 1.75 : 1;
  for (let i = 0; i < n; i++) {
    const o = l.root((i / n) * l.count, r), parts = l.parts ?? 9, step = o.long / parts, strip = r.int(0, 3), line: V3[] = [], nor: V3[] = [];
    // Some lie deeper and darker than others: that is what makes it hair and not a cap.
    const dim = r.range(0.62, 1); let p = h.skin(o.turn, o.up), d = slope(body, p); p = add(p, d, o.lift);
    for (let j = 0; j <= parts; j++) {
      const g = slope(body, p, 2); line.push(p); nor.push(g);
      // Along the surface while it lies on it, freely once it hangs.
      const want = unit(l.flow(p, d, j * step, j / parts, i)), off = body(p) - o.lift, near = smooth(26, 6, off), slide = unit(sub(want, mul(g, dot(want, g) * near + (l.hug ?? 0) * clamp(off / 14, 0, 1)))); d = unit(mix(d, slide, j === 0 ? 1 : 0.72)); p = add(p, d, step);
      const deep = body(p) - o.lift * (1 - (0.35 * j) / parts); if (deep < 0) p = add(p, g, -deep);
    }
    const on = (v: number) => { const q = v * parts, a = Math.min(parts - 1, Math.floor(q)), way2 = unit(sub(line[a + 1], line[a])), nn = unit(mix(nor[a], nor[a + 1], q - a)); return { p: mix(line[a], line[a + 1], q - a), n: nn, x: unit(cross(way2, nn)) }; };
    cut.grid({ nu: 2 / Math.min(1, cut.fine), nv: parts, slot: l.slot ?? SLOT.hair, group: l.group, uv: (u, v) => [(strip + 0.03 + u * 0.94) / 4, 0.03 + v * 0.95], ao: (_, __, v) => dim * (0.7 + 0.3 * Math.min(1, v * 3)), normal: (_, u, v) => { const s = on(v); return way(unit(add(s.n, s.x, (u * 2 - 1) * 0.55))); }, skin: (_, __, v) => (l.skin ? l.skin(on(v).p, v) : [[B.head, 1]]),
      at: (u, v) => { const q = on(v), w = o.wide * fat * (0.75 + 0.35 * Math.sin(Math.PI * Math.min(1, v * 1.2))) * (1 - 0.55 * smooth(0.7, 1, v)), t = u * 2 - 1; return to(add(add(q.p, q.x, t * w * 0.5), q.n, -t * t * w * 0.14)); } });
  }
}

// ---- paint ----

export interface Paint { seed: number; /** Colour under a beard, for one that is thin on the skin. */ under?: string; brow: string; browFull: number; lip: string; lipK: number; shade: number; stubble: number; blush: number; freckles?: number; liner: number }

/** Brows, lips, shadows under the eyes, stubble: painted on a flat picture that is thrown onto the face from the front. Grey 127 leaves the skin as it is. */
export function paintFace(x: CanvasRenderingContext2D, S: number, col: number, f: Face, o: Paint) {
  const r = rng(o.seed); x.save(); x.beginPath(); x.rect(col * S, 0, S, S); x.clip(); x.fillStyle = 'rgb(127,127,127)'; x.fillRect(col * S, 0, S, S);
  x.translate((col + 0.5) * S, 0.5 * S); x.scale(S / 220, -S / 280); x.lineCap = 'round';
  const blob = (cx: number, cy: number, rx: number, ry: number, rgb: string, a: number, turn = 0) => { for (const s of cx === 0 ? [1] : [1, -1]) { x.save(); x.translate(cx * s, cy); x.rotate(turn * s); x.scale(rx, ry); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.45, `rgba(${rgb},${a * 0.62})`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); } };
  // Mottled skin, blood in the cheeks and the nose, shadow round the eyes.
  for (let i = 0; i < 420; i++) blob(r.range(-90, 90), r.range(-120, 90), r.range(3, 12), r.range(3, 10), r.chance(0.5) ? '150,112,104' : '112,124,120', 0.07);
  blob(39, -28, 25, 20, '172,96,88', 0.42 * o.blush); blob(0, -37, 15, 13, '168,98,90', 0.4 * o.blush); blob(0, -99, 18, 10, '150,108,100', 0.25 * o.blush); blob(0, 48, 60, 24, '140,128,118', 0.2);
  blob(31, 5, 23, 14, '84,66,62', 0.5 * o.shade); blob(18, 1, 8, 12, '78,60,58', 0.42 * o.shade); blob(31, -13, 17, 7, '92,74,80', 0.5 * o.shade, -0.12); blob(0, -52, 14, 5, '96,72,66', 0.35);
  blob(10.5 * f.noseW, -46, 4.6, 2.6, '30,16,14', 0.75, 0.35); blob(17.5 * f.noseW, -41, 3, 7, '88,60,54', 0.5, 0.2); blob(0, -86, 16, 4.5, '88,72,68', 0.4);
  if (o.stubble > 0) { blob(28, -84, 38, 34, '92,96,102', 0.62 * o.stubble); blob(0, -57, 24, 6, '88,92,98', 0.6 * o.stubble); x.fillStyle = `rgba(34,30,32,${0.4 * o.stubble})`; for (let i = 0; i < 5200; i++) { const a = r.range(-66, 66), y = r.range(-122, -48), ax = Math.abs(a); if ((ax < 24 && y > -80 && y < -60) || (ax > 26 && y > -66 + (18 * (ax - 34)) / 30)) continue; x.fillRect(a, y, 0.35, r.range(0.4, 1)); } }
  if (o.under) for (let i = 0; i < 3600; i++) { const a = r.range(-70, 70), ax = Math.abs(a), y = r.range(-122, -40); if ((ax < 25 && y > -77 && y < -63) || (y > -78 + 40 * smooth(24, 62, ax) && !(ax < 27 && y < -52 - ax * 0.35 && y > -64))) continue; x.strokeStyle = `rgba(${o.under},${r.range(0.1, 0.34)})`; x.lineWidth = r.range(0.5, 1.3); x.beginPath(); x.moveTo(a, y); x.lineTo(a + r.range(-1.5, 1.5), y - r.range(3, 7)); x.stroke(); }
  if (o.freckles) { x.fillStyle = 'rgba(96,58,40,0.34)'; for (let i = 0; i < 240 * o.freckles; i++) { x.beginPath(); x.ellipse(r.range(-52, 52), -24 + r.range(-15, 13), r.range(0.3, 0.95), r.range(0.3, 0.8), 0, 0, 7); x.fill(); } }
  if (f.age > 0) { const ln = (p: number[], a: number, w: number) => { for (const s of [1, -1]) for (const q of [2.6, 1.4, 0.6]) { x.strokeStyle = `rgba(66,46,42,${a * f.age * 0.4})`; x.lineWidth = w * q; x.beginPath(); x.moveTo(p[0] * s, p[1]); x.quadraticCurveTo(p[2] * s, p[3], p[4] * s, p[5]); x.stroke(); } };
    ln([15, -42, 25, -50, 30, -68], 0.6, 1.3); ln([28, -76, 30, -84, 27, -94], 0.35, 1); ln([20, -13, 31, -20, 43, -12], 0.5, 0.9); for (const y of [40, 49, 58]) ln([0, y, 22, y + 3, 44, y - 2], 0.34, 0.9); ln([5, 10, 4, 16, 6, 23], 0.5, 0.9); for (const y of [3, -1, -5]) ln([49, y, 54, y * 1.6, 60, y * 2.4], 0.4, 0.6); }
  // Lips.
  const w = f.mouth * 24.5, L = f.lips, M = LIPS_Y, lips = (g: number) => { x.beginPath(); x.moveTo(-w - g, M + 0.6); x.bezierCurveTo(-w * 0.55, M + 6.5 * L + g, -8, M + 9.6 * L + g, -5.5, M + 9.6 * L + g); x.quadraticCurveTo(0, M + 7.4 * L + g, 5.5, M + 9.6 * L + g); x.bezierCurveTo(8, M + 9.6 * L + g, w * 0.55, M + 6.5 * L + g, w + g, M + 0.6); x.bezierCurveTo(w * 0.62, M - 9.5 * L - g, 9, M - 11.8 * L - g, 0, M - 11.6 * L - g); x.bezierCurveTo(-9, M - 11.8 * L - g, -w * 0.62, M - 9.5 * L - g, -w - g, M + 0.6); x.closePath(); x.fill(); };
  for (const [g, a] of [[1.6, 0.16], [0.8, 0.26], [0, 0.42], [-0.8, 0.42]]) { x.fillStyle = `rgba(${o.lip},${a * o.lipK})`; lips(g); }
  blob(0, M - 6 * L, 12, 3, '165,120,116', 0.4 * o.lipK);
  for (const [q, a] of [[2.6, 0.25], [1.3, 0.5], [0.6, 0.75]]) { x.strokeStyle = `rgba(38,14,14,${a})`; x.lineWidth = q; x.beginPath(); x.moveTo(-w, M + 0.4); x.bezierCurveTo(-w * 0.5, M - 0.6, -6, M + 1.1, 0, M - 0.4); x.bezierCurveTo(6, M + 1.1, w * 0.5, M - 0.6, w, M + 0.4); x.stroke(); }
  // Shadow on the lids and a line at the lashes.
  blob(31.5 * f.eyes, 9, 17, 6, '78,54,50', 0.4 * o.liner + 0.22); blob(31.5 * f.eyes, 4.2, 15, 2.6, '30,18,18', 0.5 * o.liner + 0.12);
  // Brows, hair by hair.
  const bw = f.female ? 0.92 : 1.18; for (const s of [1, -1]) for (let i = 0; i < 260 * o.browFull; i++) {
    const t = r(), px = lerp(9.5, 52, t) + r.range(-0.6, 0.6), arc = (f.female ? 17.5 : 15.5) + 5.6 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) - 8.5 * smooth(0.55, 1, t), py = arc + r.range(-1, 1) * bw * lerp(4, 1.1, t ** 1.3), lean = lerp(1.25, -0.12, smooth(0, 0.42, t)) + (py < arc ? 0.25 : -0.3) + r.range(-0.15, 0.15), l = r.range(3.6, 7) * (1 - 0.3 * t);
    x.strokeStyle = `rgba(${o.brow},${r.range(0.2, 0.5)})`; x.lineWidth = r.range(0.28, 0.6); x.beginPath(); x.moveTo(px * s, py); x.quadraticCurveTo((px + Math.cos(lean) * l * 0.5) * s, py + Math.sin(lean) * l * 0.62, (px + Math.cos(lean) * l) * s, py + Math.sin(lean) * l * 0.8); x.stroke();
  }
  x.restore();
}
