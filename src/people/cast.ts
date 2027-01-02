import { clamp, lerp, smooth } from '../core/math';
import { B, frame, type Frame3 } from './bones';
import { add, bump, curve, fold, limb, mix, noise, sub, tailor, unit, type Cut, type Ring, type V3, type Weights } from './geo';
import { beard, crop, tail, waves } from './hair';
import { buildHead, hairline, type Face, type Paint } from './head';
import { SLOT, type Slot, type Stuff } from './look';
import { SIDES, TAU, around, button, coat, fingers, hand, hang, lay, leg, rim, roll, seat, shoe, sleeve, strap, trunk, type Hang } from './wear';

/** What not everybody of a kind wears. */
export const WEARS = { extra: 1, hat: 2, bare: 3, skirt: 4, glasses: 5 } as const;
export type Look = { stuff: Partial<Record<Slot, Stuff>>; wears: number[] };
export interface Kind {
  id: string; frame: Frame3; face: Face; paint: Paint; hang?: Hang;
  /** How they walk: 1 is average. */
  gait: { step: number; sway: number; swing: number; bounce: number; stoop: number };
  /** Radius of what is around the thighs, so the coat keeps off the legs. */
  thigh: number; /** From the middle to where a hand goes into the pocket. */ pocket: number;
  build(cut: Cut): void; looks: Look[];
}

export const SKIN = { fair: '#cb9f8a', rose: '#bf917e', olive: '#a67d64', tan: '#86604a', brown: '#5f4133', deep: '#3a281f' };
export const person = (skin: string, hair: string, eye: string): Partial<Record<Slot, Stuff>> => ({ skin: { color: skin, rough: 0.62, weave: 'skin', fine: 22, depth: 0.5 }, eye: { color: eye, rough: 0.05 }, hair: { color: hair, rough: 0.6, weave: 'hair', fine: 1, depth: 0.8 }, scalp: { color: hair, rough: 0.6, weave: 'hair', fine: 1, depth: 0.9 }, beard: { color: hair, rough: 0.6, weave: 'hair', fine: 1, depth: 0.8 }, lash: { color: '#0a0706', rough: 0.7, weave: 'hair', fine: 1, depth: 0 }, phone: { color: '#101114', rough: 0.25 }, screen: { color: '#bcd4ff', rough: 1.1 }, metal: { color: '#b9b2a4', rough: 0.28, metal: 1 } });
export const wool = (color: string, o: Partial<Stuff> = {}): Stuff => ({ color, rough: 0.86, weave: 'wool', fine: 5, depth: 0.7, crease: 0.55, creaseSize: 1.5, creases: 'soft', sheen: 0.35, ...o });
const knit = (color: string, fine = 6, o: Partial<Stuff> = {}): Stuff => ({ color, rough: 0.92, weave: 'knit', fine, depth: 0.85, sheen: 0.3, ...o });
export const leather = (color: string, rough = 0.38): Stuff => ({ color, rough, weave: 'leather', fine: 9, depth: 0.5, crease: 0.35, creaseSize: 5 });
const twill = (color: string, o: Partial<Stuff> = {}): Stuff => ({ color, rough: 0.82, weave: 'denim', fine: 5, depth: 0.5, crease: 0.6, creaseSize: 1.9, creases: 'soft', ...o });
export const satin = (color: string): Stuff => ({ color, rough: 0.46, weave: 'satin', fine: 5, depth: 0.5, crease: 0.62, creaseSize: 1.9, sheen: 0.2 });
const ribbed = (color: string, fine = 5): Stuff => ({ color, rough: 0.9, weave: 'rib', fine, depth: 0.9, sheen: 0.25 });
export const plain = (color: string, rough = 0.7): Stuff => ({ color, rough, depth: 0.4 });

/** The telephone, upright in front of the bone that holds it. The side with the picture looks back at its owner. */
function phone(cut: Cut, fr: Frame3) {
  const c = fr.at.phone, w = (): Weights => [[B.phone, 1]]; cut.box(c, [0.037, 0, 0], [0, 0.076, 0], [0, 0, 0.0046], 0, SLOT.phone, w());
  cut.grid({ nu: 1, nv: 1, slot: SLOT.screen, calm: true, from: c, skin: w, at: (u, v) => [c[0] + (u - 0.5) * 0.066, c[1] + (v - 0.5) * 0.142, c[2] + 0.0052] });
  cut.box(add(c, [0.02, 0.055, -0.0055]), [0.011, 0, 0], [0, 0.015, 0], [0, 0, 0.0016], 0, SLOT.metal, w());
}
/** What shows in the opening of a coat: the front of a jumper or a shirt. */
export function chest(cut: Cut, fr: Frame3, rings: Ring[], slot: Slot, from: number, to: number, wide = 1.2) {
  const k = fr.tall / 1.75, f = tailor(rings.map((r) => ({ ...r, y: r.y * k, z: (r.z ?? 0) * k, w: r.w * k, f: r.f * k, b: r.b * k }))), body = trunk(fr);
  cut.grid({ nu: 20, nv: 16, slot: SLOT[slot], from: (p) => [0, p[1], 0.02], at: (u, v) => { const a = lerp(-wide, wide, u), y = lerp(from, to, v); return f(a, y * k, cut.folds * 0.003 * fold(a * 5 + y * 40 + noise(a * 2, y * 8) * 3)); }, skin: body });
}
type Head = ReturnType<typeof buildHead>;
const onHead = (): Weights => [[B.head, 1]];

/** A knitted hat with a turned-up edge, a little too long at the back. */
function beanie(cut: Cut, h: Head) {
  const low = (t: number) => lerp(0.44, 0.02, smooth(0.5, 1.9, Math.abs(t))), at = (t: number, up: number, out: number): V3 => { const p = h.skin(t, up), n = unit([p[0], (p[1] - 20) * 0.9, p[2]]); return add(p, n, out); };
  cut.grid({ nu: 44, nv: 16, loop: true, slot: SLOT.hat, group: WEARS.hat, skin: onHead, uv: (u, v) => [u * 0.62, v * 0.24], at: (u, v) => { const t = (u - 0.5) * TAU, up = lerp(low(t) + 0.1, Math.PI / 2, v), slouch = smooth(0.35, 1, v), p = at(t, up, 9 + 5 * noise(t * 2, v * 3, 7) * smooth(0, 0.4, v) + 1.4 * fold(t * 7 + noise(t, v * 4) * 3) * slouch); return h.to(add(p, [0, 15 * slouch + 2 * fold(v * 20) * bump(v, 0.55, 0.15), -20 * slouch])); } });
  cut.grid({ nu: 44, nv: 7, loop: true, slot: SLOT.trim, group: WEARS.hat, skin: onHead, uv: (u, v) => [u * 0.62, v * 0.07], at: (u, v) => { const t = (u - 0.5) * TAU, s = v * 7, prof: [number, number][] = [[0.06, 5], [0, 7], [-0.01, 11.5], [0.12, 14.5], [0.32, 15.5], [0.5, 14], [0.54, 10.5], [0.5, 8]], q = prof[Math.round(s)] ?? prof[7]; return h.to(at(t, low(t) + q[0], q[1] + 0.6 * noise(t * 5, v * 2))); } });
}
function headphones(cut: Cut, h: Head) {
  const arc = limb([[-91, -8, -8], [-97, 45, -10], [-74, 112, -13], [0, 143, -15], [74, 112, -13], [97, 45, -10], [91, -8, -8]], () => 0), c0: V3 = [0, 20, -10];
  cut.grid({ nu: 8, nv: 30, loop: true, slot: SLOT.shoe, group: WEARS.extra, skin: onHead, at: (u, v) => { const w = arc.where(v * arc.total), n = unit(sub(w.c, c0)), a = u * TAU, sq = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), 0.6), pad = 1 + 0.5 * bump(v, 0.5, 0.18); return h.to(add(add(w.c, [0, 0, 1], sq(Math.sin(a)) * 11 * pad), n, sq(Math.cos(a)) * 3.2 * pad)); } });
  for (const s of [-1, 1]) cut.grid({ nu: 22, nv: 8, loop: true, slot: SLOT.shoe, group: WEARS.extra, skin: onHead, from: h.to([s * 60, -14, -8]), at: (u, v) => { const a = u * TAU, q: [number, number][] = [[70, 22], [70, 34], [76, 38], [84, 38], [87, 34.5], [99, 33.5], [103, 27], [101.5, 18], [101, 0]], [x, r] = q[Math.round(v * 8)] ?? q[8]; return h.to([s * (x - 3), -14 + Math.sin(a) * r * 1.12, -8 + Math.cos(a) * r * 0.92]); } });
}
/** A flat cap: a low crown that is sewn down onto a stiff peak. */
function flatCap(cut: Cut, h: Head) {
  const low = (t: number) => lerp(0.56, 0.3, smooth(0.4, 2.2, Math.abs(t)));
  cut.grid({ nu: 40, nv: 14, loop: true, slot: SLOT.hat, group: WEARS.hat, skin: onHead, at: (u, v) => { const t = (u - 0.5) * TAU, front = Math.cos(t), up = low(t) + (Math.PI / 2 - low(t)) * smooth(0.05, 1, v), p = h.skin(t, up), n = unit([p[0], 0, p[2]]), puff = bump(v, 0.27, 0.2), out = 4 + 15 * puff * (1 + 0.35 * Math.max(0, front)) + cut.folds * 1.6 * fold(t * 5 + 2 * noise(t * 2, v * 3)) * bump(v, 0.3, 0.2); const top = smooth(0.45, 1, v); return h.to([p[0] + n[0] * out, p[1] - 4 * puff + (5 + 5 * -front) * top, p[2] + n[2] * out + 8 * top]); } });
  cut.grid({ nu: 18, nv: 8, slot: SLOT.hat, group: WEARS.hat, skin: onHead, from: h.to([0, 20, 90]), at: (u, v) => { const t = lerp(-0.86, 0.86, u), p = h.skin(t, 0.52), side = Math.cos((t / 0.86) * Math.PI * 0.5), under = v > 0.55, q = under ? 1 - (v - 0.55) / 0.45 : v / 0.55, r = Math.pow(side, 0.55) * 47 * q; return h.to([p[0] * (1 + 0.0016 * r), p[1] + 5 - 0.26 * r - 0.0032 * r * r - 7 * (1 - side) - (under ? 2.6 : 0), p[2] + r + 4]); } });
  cut.box(h.to([0, 126, 4]), [0.006, 0, 0], [0, 0.0025, 0], [0, 0, 0.006], 0, SLOT.hat, onHead(), WEARS.hat, 3);
}
function glasses(cut: Cut, h: Head) {
  const wrap = (x: number) => 97 - 13 * (Math.abs(x) / 56) ** 2.2;
  for (const s of [-1, 1]) {
    const ring: V3[] = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * TAU, x = s * 33 + 25 * Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.8), y = -4 + 19.5 * Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.8); ring.push([x, y, wrap(x)]); }
    const loop = limb(ring, () => 1.5, [0, 0, 1]); cut.grid({ nu: 6, nv: 30, loop: true, calm: true, slot: SLOT.glass, group: WEARS.glasses, skin: onHead, at: (u, v) => h.to(loop.at(u * TAU, v * loop.total)) });
    const arm = limb([[s * 58, 5, wrap(58)], [s * 69, 5, 62], [s * 77, 3, 10], [s * 78, -2, -10], [s * 76, -22, -20]], () => 1.5, [0, 1, 0]); cut.grid({ nu: 6, nv: 12, loop: true, calm: true, slot: SLOT.glass, group: WEARS.glasses, skin: onHead, at: (u, v) => h.to(arm.at(u * TAU, v * arm.total)) });
  }
  const nose = limb([[-9, 1, 96], [0, 4, 98.5], [9, 1, 96]], () => 1.4, [0, 1, 0]); cut.grid({ nu: 6, nv: 5, loop: true, calm: true, slot: SLOT.glass, group: WEARS.glasses, skin: onHead, at: (u, v) => h.to(nose.at(u * TAU, v * nose.total)) });
}
/** Coarse drape: folds that open towards the hem. */
const drape = (n: number, seed: number, from: number, to: number, deep: number) => (a: number, y: number) => { const t = clamp((from - y) / (from - to), 0, 1); return deep * t ** 1.25 * (0.62 * fold(a * n + 1.6 * noise(Math.sin(a) * 1.6, Math.cos(a) * 1.6, seed) + 0.5 * t) + 0.55 * noise(Math.sin(a) * 2.6, Math.cos(a) * 2.6 + y * 0.8, seed + 9)); };
/** Pull lines and small bends of the upper body. */
export const tug = (seed: number, deep: number) => (a: number, y: number) => deep * (0.6 * fold(Math.abs(a) * 3.4 - y * 34 + 3 * noise(a * 1.4, y * 6, seed)) * bump(Math.abs(a), 1.25, 0.5) + 0.7 * noise(a * 2.2, y * 9, seed) + 0.5 * fold(y * 46 + a * 2 + 3 * noise(a, y * 7, seed + 2)) * bump(Math.abs(a), 1.6, 0.4) * smooth(1.3, 1.15, y));

// ---- a woman of about 30: long belted camel coat, scarf, boots ----
const woman: Kind = (() => {
  const fr = frame(1.71, true), k = fr.tall / 1.75, face: Face = { female: true, jaw: 0.93, cheek: 1.02, brow: 0.8, noseW: 0.9, noseL: 0.98, noseH: 0.95, lips: 1.05, mouth: 0.98, chin: 0.2, full: 1, eyes: 1, age: 0.12, tilt: 0.07, open: 1 }; fingers(fr);
  const rings: Ring[] = [{ y: 0.39, w: 0.246, f: 0.196, b: 0.21, k: 2.1 }, { y: 0.6, w: 0.228, f: 0.178, b: 0.196 }, { y: 0.82, w: 0.209, f: 0.156, b: 0.178 }, { y: 0.95, w: 0.193, f: 0.138, b: 0.16, k: 2.1 }, { y: 1.03, w: 0.17, f: 0.124, b: 0.134 }, { y: 1.09, w: 0.148, f: 0.113, b: 0.116 }, { y: 1.15, w: 0.156, f: 0.123, b: 0.122 }, { y: 1.26, w: 0.169, f: 0.146, b: 0.128, k: 2.15 }, { y: 1.335, w: 0.171, f: 0.13, b: 0.128, k: 2.2 }, { y: 1.385, w: 0.166, f: 0.106, b: 0.12, k: 2.2 }, { y: 1.418, w: 0.148, f: 0.086, b: 0.106 }, { y: 1.445, w: 0.112, f: 0.073, b: 0.092 }, { y: 1.475, w: 0.07, f: 0.063, b: 0.079 }];
  const f0 = tailor(rings.map((r) => ({ ...r, y: r.y * k, w: r.w * k, f: r.f * k, b: r.b * k }))), hg = hang(fr, (a, y) => f0(a, y), 0.93, 0.39), skirt = drape(5, 3, 1.06, 0.39, 0.04), upper = tug(4, 0.0045); fr.at.prop = [-0.2 * k, 1.05 * k, 0.07]; (['scarf0', 'scarf1', 'scarf2'] as const).forEach((n, i) => { fr.at[n] = [0.045, (1.4 - i * 0.12) * k, -0.13]; });
  return {
    id: 'camel', frame: fr, face, hang: hg, thigh: 0.096, pocket: 0.158, gait: { step: 1, sway: 1.25, swing: 0.85, bounce: 1, stoop: 0 },
    paint: { seed: 11, brow: '36,24,18', browFull: 1, lip: '148,48,54', lipK: 0.8, shade: 0.7, stubble: 0, blush: 0.9, liner: 0.6 },
    build(cut) {
      const h = buildHead(cut, fr, { face, line: hairline(60, 44, -6, -62), thick: [6, 11], lashes: 3.6 }); waves(cut, fr, h);
      chest(cut, fr, [{ y: 1.1, w: 0.13, f: 0.1, b: 0.1 }, { y: 1.26, w: 0.155, f: 0.13, b: 0.1 }, { y: 1.38, w: 0.12, f: 0.09, b: 0.1 }, { y: 1.46, w: 0.066, f: 0.062, b: 0.07 }, { y: 1.5, w: 0.06, f: 0.058, b: 0.064 }], 'shirt', 1.12, 1.5);
      const c = coat(cut, fr, { rings, slot: 'coat', lining: 'lining', hang: hg, from: 0.39, to: 1.47, nu: 64, nv: 50, dense: [[1.09, 0.05, 1.6]], thick: 0.008, open: (y) => { const v = 0.066 * smooth(1.12, 1.4, y), low = 0.05 * smooth(0.8, 0.42, y) ** 1.5, lap = smooth(1.2, 1.1, y) * 0.075 * (1 - smooth(0.8, 0.45, y) * 0.35); return [v + low - lap, v + low - lap * 0.2]; }, push: (a, y) => { const q = y / k, belt = bump(q, 1.09, 0.035); return skirt(a, q) + upper(a, q) * smooth(1.05, 1.15, q) - 0.006 * belt + cut.folds * 0.0065 * fold(a * 15 + 2.4 * noise(a * 3, q * 4)) * (bump(q, 1.14, 0.032) + 0.8 * bump(q, 1.035, 0.035)); } });
      // Belt, tied.
      lay(cut, c, { slot: 'coat', nu: 48, nv: 4, line: (u, v) => [u * TAU, 1.066 + v * 0.048], lift: (u, v) => 0.009 * rim(u + 0.5 > 1 ? u - 0.5 : u + 0.5, v, 0.001, 0.2) + 0.001 });
      const knot = c.at(-0.12, 1.088 * k, 0.018); cut.box(knot, [0.026, 0.004, 0], [-0.003, 0.028, 0], [0, 0, 0.015], 0, SLOT.coat, c.skin(knot, 0), 0, 2.6);
      for (const [dx, l] of [[-0.028, 0.27], [0.022, 0.21]]) lay(cut, c, { slot: 'coat', nu: 3, nv: 10, line: (u, v) => [-0.12 + (dx * v * 1.2 + (u - 0.5) * 0.042) / 0.13, 1.085 - v * l], lift: (u, v) => 0.012 + 0.008 * rim(u, v, 0.3, 0.05) + 0.004 * Math.sin(v * 9) });
      // Lapels and the collar that runs round the neck.
      for (const s of [1, -1]) lay(cut, c, { slot: 'coat', nu: 8, nv: 18, line: (u, v) => { const y = lerp(1.135, 1.45, v), wide = 0.098 * smooth(0, 0.42, v) * (1 - 0.42 * smooth(0.7, 0.98, v)) * (1 - 0.35 * bump(v, 0.735, 0.022)), e = c.edge(y * k, 0.066 * smooth(1.12, 1.4, y) * k - 0.004), q = e + (u * wide) / lerp(0.15, 0.1, v); return [s > 0 ? q : TAU - q, y - u * 0.026 * smooth(0.3, 0.8, v)]; }, lift: (u, v) => (s > 0 ? 0.008 : 0.002) + 0.013 * Math.sin(Math.min(1, u * 1.15) * Math.PI) ** 0.7 * smooth(0, 0.2, v) + 0.0035 });
      const col = curve([[0, 0.078], [0.25, 0.083], [0.5, 0.091], [0.62, 0.099], [1, 0.14]]), colY = curve([[0, 1.44], [0.25, 1.478], [0.45, 1.5], [0.56, 1.5], [0.72, 1.482], [1, 1.418]]);
      cut.grid({ nu: 36, nv: 12, slot: SLOT.coat, from: (p) => [0, p[1] - 0.02, 0.02], at: (u, v) => { const a = lerp(0.62, TAU - 0.62, u), b = 0.5 - 0.5 * Math.cos(a), r = col(v) * k * (1 + 0.05 * noise(a * 2, v * 2)), back = 0.028 * b; return [Math.sin(a) * r * 1.02, (colY(v) - 0.03 * (1 - b) * smooth(0.4, 1, v)) * k, -Math.cos(a) * r * 0.96 + 0.014 + back * 0.4]; }, skin: (p) => { const t = smooth(1.44, 1.52, p[1] / k) * 0.55; return [[B.chest, 1 - t], [B.neck, t]]; } });
      for (const s of [1, -1]) lay(cut, c, { slot: 'coat', nu: 6, nv: 3, line: (u, v) => { const a = lerp(0.62, 1.05, u); return [s > 0 ? a : TAU - a, 0.94 - 0.055 * u + v * 0.03]; }, lift: (u, v) => 0.0065 * rim(u, v, 0.12, 0.25) + 0.001 });
      for (const [side, s] of SIDES) {
        sleeve(cut, fr, side, s, { slot: 'coat', r: [0.063, 0.057, 0.05, 0.049, 0.052], past: 0.022, folds: 1, seed: s * 3 + 5 }); hand(cut, fr, side, s, 'bag');
        leg(cut, fr, side, s, { slot: 'legs', r: [0.06, 0.056, 0.05, 0.053, 0.042], hem: 0.2 * k, folds: 0.5, seed: 4 + s, nu: 16, nv: 18 });
        shoe(cut, fr, side, s, { slot: 'shoe', sole: 'sole', long: 0.252, wide: 0.044, heel: 0.034, toe: 0.012, box: 0.042, top: 0.1, collar: 0.043, shaft: { to: 0.4, r: 0.061, ankle: 0.041 } });
      }
      // Scarf: two turns and an end that hangs.
      const wrap = (p: V3): Weights => { const t = smooth(1.42, 1.53, p[1] / k) * 0.6; return [[B.chest, 1 - t], [B.neck, t]]; };
      roll(cut, { slot: 'scarf', seed: 3, skin: wrap, mid: (a) => { const b = Math.cos(a); return [Math.sin(a) * 0.088 * k, (1.47 - 0.03 * b + 0.008 * Math.sin(a * 2)) * k, (-b * 0.083 + 0.004) * k]; }, r: (a) => [0.031 + 0.005 * Math.sin(a * 2 + 1), 0.037 + 0.004 * Math.cos(a)] });
      roll(cut, { slot: 'scarf', seed: 8, skin: wrap, nu: 36, mid: (a) => { const b = Math.cos(a + 0.35); return [Math.sin(a) * 0.082 * k, (1.515 - 0.018 * b) * k, (-Math.cos(a) * 0.08 + 0.008) * k]; }, r: (a) => [0.028 + 0.004 * Math.sin(a + 2), 0.031 + 0.004 * Math.sin(a * 3)] });
      cut.grid({ nu: 9, nv: 22, slot: SLOT.scarf, from: [0.04, 1.2 * k, 0.05], uv: (u, v) => [u * 0.17, v * 0.44], skin: (p) => { const t = clamp((1.42 * k - p[1]) / (0.12 * k), 0, 2.99), i = Math.floor(t), q = smooth(0.3, 1, t - i); return i > 1 ? [[B.scarf2, 1]] : [[B[`scarf${i}` as 'scarf0'], 1 - q], [B[`scarf${i + 1}` as 'scarf1'], q]]; }, at: (u, v) => { const y = lerp(1.45, 1.06, v) * k, x = 0.048 + (u - 0.5) * lerp(0.07, 0.115, smooth(0, 0.3, v)), p = f0(x / 0.16, y, 0.02 + 0.012 * smooth(1.2, 1.3, y / k) + 0.012 * Math.sin(u * Math.PI) + cut.folds * 0.007 * fold(u * 13 + noise(u, v * 4) * 2)); return [x, y, p[2]]; } });
      if (cut.fine > 0.6) for (let i = 0; i < 14; i++) { const x = 0.048 + ((i + 0.5) / 14 - 0.5) * 0.115, y = 1.062 * k, z = f0(x / 0.16, y, 0.026)[2]; const t = limb([[x, y, z], [x + noise(i, 1) * 0.006, y - 0.03, z + 0.002], [x + noise(i, 4) * 0.012, y - 0.062, z + 0.001]], () => 0.0032); cut.grid({ nu: 4, nv: 3, loop: true, slot: SLOT.scarf, at: (u, v) => t.at(u * TAU, v * t.total), skin: () => [[B.scarf2, 1]] }); }
      // Bag at the hip, its strap across the body.
      const bag = (): Weights => [[B.prop, 1]], bc: V3 = [-0.232 * k, 0.945 * k, 0.075]; cut.box(bc, [0.02, 0, 0.128], [0, 0.092, 0], [0.036, 0, -0.006], 0, SLOT.bag, bag(), WEARS.extra, 5.5);
      cut.box(add(bc, [-0.03, 0.022, -0.004]), [0.013, 0, 0.13], [0, 0.074, 0], [0.012, 0, 0], 0, SLOT.bag, bag(), WEARS.extra, 6); cut.box(add(bc, [-0.047, -0.03, 0.002]), [0.003, 0, 0.012], [0, 0.009, 0], [0.004, 0, 0], 0, SLOT.metal, bag(), WEARS.extra, 5);
      const line = (n: number, a0: number, a1: number): [V3[], V3[]] => { const p: V3[] = [], o: V3[] = []; for (let i = 0; i <= n; i++) { const t = i / n, a = lerp(a0, a1, t), y = lerp(1.03, 1.425, t ** 0.9) * k, q = c.at(a, y, 0.014); p.push(q); o.push(unit(sub(c.at(a, y, 0.03), q))); } return [p, o]; };
      for (const [a0, a1] of [[-1.5, 0.95], [-1.75, -4.25]]) { const [p, o] = line(9, a0, a1); strap(cut, p, o, 0.02, 0.004, 'bag', (q) => c.skin(q, Math.atan2(q[0], -q[2])), WEARS.extra, 24); }
      phone(cut, fr);
    },
    looks: [
      { wears: [WEARS.extra], stuff: { ...person(SKIN.fair, '#2c190f', '#4a3018'), coat: wool('#9c7850'), lining: satin('#5a3a22'), scarf: knit('#b3a793', 7), shirt: ribbed('#2a2724'), legs: twill('#121317', { crease: 0.3 }), shoe: leather('#15110f'), sole: plain('#0b0a0a', 0.6), bag: leather('#2a1610', 0.34) } },
      { wears: [WEARS.extra], stuff: { ...person(SKIN.rose, '#85705a', '#50687a'), coat: wool('#3c434e'), lining: satin('#22262e'), scarf: knit('#b5812a', 7), shirt: ribbed('#cfc8bc'), legs: twill('#1b1c20', { crease: 0.3 }), shoe: leather('#3a2115'), sole: plain('#120d0a', 0.6), bag: leather('#4a2c1a', 0.34) } },
      { wears: [], stuff: { ...person(SKIN.brown, '#0f0a09', '#1e100a'), coat: wool('#6a1f22'), lining: satin('#2a0d10'), scarf: knit('#23262c', 7), shirt: ribbed('#1a1a1d'), legs: twill('#0f1013', { crease: 0.3 }), shoe: leather('#0e0d0e'), sole: plain('#0b0a0a', 0.6), bag: leather('#17130f', 0.34) } },
    ],
  };
})();

// ---- a tall young man: big black down jacket, wide trousers, white trainers ----
const tall: Kind = (() => {
  const fr = frame(1.87, false, { shoulder: 0.169, skull: 1.03 }), k = fr.tall / 1.75, face: Face = { female: false, jaw: 1, cheek: 1, brow: 1, noseW: 1.14, noseL: 1, noseH: 1, lips: 1.14, mouth: 1.02, chin: 0.6, full: 0.95, eyes: 1, age: 0, tilt: 0.02, open: 0.9 }; fingers(fr);
  const rings: Ring[] = [{ y: 0.875, w: 0.184, f: 0.15, b: 0.156 }, { y: 0.9, w: 0.196, f: 0.164, b: 0.17 }, { y: 1.0, w: 0.2, f: 0.17, b: 0.172, k: 2.1 }, { y: 1.18, w: 0.206, f: 0.17, b: 0.174, k: 2.2 }, { y: 1.3, w: 0.204, f: 0.156, b: 0.17, k: 2.25 }, { y: 1.365, w: 0.19, f: 0.134, b: 0.156, k: 2.25 }, { y: 1.41, w: 0.172, f: 0.117, b: 0.142 }, { y: 1.44, w: 0.14, f: 0.097, b: 0.12 }, { y: 1.47, w: 0.097, f: 0.09, b: 0.103 }, { y: 1.52, w: 0.091, f: 0.093, b: 0.096 }, { y: 1.55, w: 0.09, f: 0.094, b: 0.094 }];
  const pitch = 0.079, seam = (y: number, a: number) => (y - 0.87) / pitch + 0.12 * noise(a * 1.5, y * 3, 5);
  return {
    id: 'puffer', frame: fr, face, thigh: 0.1, pocket: 0.182, gait: { step: 1.04, sway: 0.85, swing: 0.9, bounce: 1.3, stoop: 0.05 },
    paint: { seed: 12, brow: '18,13,12', browFull: 1.15, lip: '132,70,66', lipK: 0.55, shade: 0.75, stubble: 0.5, blush: 0.4, liner: 0.05 },
    build(cut) {
      const h = buildHead(cut, fr, { face, line: hairline(58, 40, -8, -60), thick: [3, 5], lashes: 2, scalp: WEARS.bare }); beanie(cut, h); headphones(cut, h);
      seat(cut, fr, 'legs', 0.182, 0.128, 0.8, 0.98);
      const c = coat(cut, fr, { rings, slot: 'coat', lining: 'lining', from: 0.875, to: 1.55, nu: 52, nv: 64, thick: 0.016, open: (y) => { const g = 0.004 + 0.045 * smooth(1.42, 1.55, y); return [g, g]; }, uv: (u, _v, p) => [u * 2.6, seam(p[1] / k, u * 6)], push: (a, y) => { const q = y / k, s = Math.abs(Math.sin(seam(q, a) * Math.PI)); return 0.017 * (Math.pow(s, 0.55) - 0.7) + 0.006 * noise(a * 2.4, q * 9, 2) + cut.folds * 0.003 * fold(a * 17 + 5 * noise(a * 2, q * 6)) * (1 - s) - 0.012 * bump(a, 0, 0.1); } });
      // Zip with its flap, and the hem.
      lay(cut, c, { slot: 'trim', nu: 4, nv: 40, line: (u, v) => [(u - 0.5) * 0.16, lerp(0.885, 1.47, v)], lift: (u, v) => 0.006 * rim(u, v, 0.3, 0.02) + 0.001 });
      for (const [side, s] of SIDES) {
        sleeve(cut, fr, side, s, { slot: 'coat', r: [0.075, 0.073, 0.068, 0.065, 0.048], past: 0.026, folds: 0.5, seed: s * 4 + 9, rings: [pitch, 0.013], nu: 22, nv: 46 }); hand(cut, fr, side, s);
        leg(cut, fr, side, s, { slot: 'legs', r: [0.103, 0.1, 0.091, 0.094, 0.102], hem: 0.034 * k, folds: 1.25, stack: 1.1, seed: 7 + s * 2, nu: 26, nv: 40 });
        shoe(cut, fr, side, s, { slot: 'shoe', sole: 'sole', long: 0.292, wide: 0.05, heel: 0.036, toe: 0.026, box: 0.05, top: 0.105, collar: 0.045, laces: true, chunk: 0.006 });
        // Slanted pockets.
        lay(cut, c, { slot: 'trim', nu: 2, nv: 8, line: (u, v) => { const a = s * (lerp(0.78, 1.0, v) + u * 0.055); return [a, lerp(1.1, 0.96, v)]; }, lift: (u, v) => 0.003 * rim(u, v, 0.4, 0.1) });
      }
      // The hood lies on the back in thick folds.
      const wrap = (p: V3): Weights => { const t = smooth(1.42, 1.54, p[1] / k) * 0.35; return [[B.chest, 1 - t], [B.neck, t]]; };
      roll(cut, { slot: 'coat', seed: 5, from: 1.0, to: TAU - 1.0, nu: 34, folds: 0.12, skin: wrap, mid: (a) => { const b = 0.5 - 0.5 * Math.cos(a); return [Math.sin(a) * 0.118 * k, (1.475 - 0.035 * b ** 2) * k, (-Math.cos(a) * 0.112 + 0.045 * b) * k]; }, r: (a) => { const b = 0.5 - 0.5 * Math.cos(a); const e = smooth(0.98, 1.6, Math.min(a, TAU - a)); return [(0.026 + 0.035 * b) * (0.25 + 0.75 * e), (0.034 + 0.036 * b) * (0.25 + 0.75 * e)]; } });
      phone(cut, fr);
    },
    looks: [
      { wears: [WEARS.hat, WEARS.extra], stuff: { ...person(SKIN.brown, '#0d0908', '#24140c'), coat: { color: '#0e0f12', rough: 0.47, weave: 'puffer', fine: 1, depth: 0.95, crease: 0.35, creaseSize: 1.6 }, lining: satin('#15161a'), trim: ribbed('#101114'), hat: ribbed('#1b1c20'), legs: twill('#34373b', { fine: 4 }), shoe: { ...leather('#cfccc6', 0.42), depth: 0.25 }, sole: plain('#dcd9d2', 0.55), lace: plain('#e2e0da', 0.8) } },
      { wears: [WEARS.hat], stuff: { ...person(SKIN.fair, '#4a2f1b', '#3e5a52'), coat: { color: '#5a6238', rough: 0.5, weave: 'puffer', fine: 1, depth: 0.95, crease: 0.35, creaseSize: 1.6 }, lining: satin('#d06a22'), trim: ribbed('#2c3020'), hat: ribbed('#c8641e'), legs: twill('#17181b', { fine: 4 }), shoe: { ...leather('#c9c4ba', 0.42), depth: 0.25 }, sole: plain('#d4cfc4', 0.55), lace: plain('#e2e0da', 0.8) } },
      { wears: [WEARS.extra, WEARS.bare], stuff: { ...person(SKIN.olive, '#0e0b0b', '#1c110b'), coat: { color: '#1d3f8f', rough: 0.44, weave: 'puffer', fine: 1, depth: 0.95, crease: 0.35, creaseSize: 1.6 }, lining: satin('#0c1530'), trim: ribbed('#10192e'), hat: ribbed('#e0ddd4'), legs: twill('#8d8168', { fine: 4 }), shoe: { ...leather('#d0cdc8', 0.42), depth: 0.25 }, sole: plain('#d9d6cf', 0.55), lace: plain('#e2e0da', 0.8) } },
    ],
  };
})();

// ---- an older man: dark overcoat, flat cap, glasses, grey beard, umbrella ----
const old: Kind = (() => {
  const fr = frame(1.76, false, { stoop: 0.028, shoulder: 0.17 }), k = fr.tall / 1.75, face: Face = { female: false, jaw: 1.03, cheek: 1, brow: 1.15, noseW: 1.12, noseL: 1.08, noseH: 1.25, lips: 0.75, mouth: 1.02, chin: 0.5, full: 0.95, eyes: 1, age: 1, tilt: -0.05, open: 0.82 }; fingers(fr);
  const rings: Ring[] = [{ y: 0.52, w: 0.238, f: 0.178, b: 0.196 }, { y: 0.72, w: 0.226, f: 0.17, b: 0.186 }, { y: 0.92, w: 0.21, f: 0.163, b: 0.172, k: 2.1 }, { y: 1.06, w: 0.198, f: 0.162, b: 0.15, k: 2.15 }, { y: 1.2, w: 0.2, f: 0.158, b: 0.15, k: 2.2 }, { y: 1.3, w: 0.2, f: 0.142, b: 0.156, k: 2.25 }, { y: 1.36, w: 0.192, f: 0.118, b: 0.152, k: 2.25 }, { y: 1.405, w: 0.176, f: 0.094, b: 0.135 }, { y: 1.435, w: 0.138, f: 0.078, b: 0.112 }, { y: 1.465, w: 0.088, f: 0.064, b: 0.092 }];
  const f0 = tailor(rings.map((r) => ({ ...r, y: r.y * k, w: r.w * k, f: r.f * k, b: r.b * k }))), hg = hang(fr, (a, y) => f0(a, y), 0.93, 0.52), skirt = drape(5, 13, 1.0, 0.52, 0.026), upper = tug(14, 0.004);
  fr.at.prop = add(fr.at.handL, [0.004, -0.085, -0.012]);
  return {
    id: 'overcoat', frame: fr, face, hang: hg, thigh: 0.1, pocket: 0.182, gait: { step: 0.88, sway: 0.75, swing: 0.7, bounce: 0.7, stoop: 0.07 },
    paint: { seed: 13, brow: '196,190,182', browFull: 1.2, lip: '134,84,80', lipK: 0.6, shade: 0.9, stubble: 0, blush: 1, liner: 0, under: '168,165,160' },
    build(cut) {
      const h = buildHead(cut, fr, { face, line: hairline(66, 50, -8, -64), thick: [3, 5], lashes: 1.6, scalp: WEARS.bare }); crop(cut, fr, h, { top: 0.32, long: [26, 40], count: 84 }); beard(cut, fr, h, { long: 32, count: 230 }); flatCap(cut, h); glasses(cut, h);
      chest(cut, fr, [{ y: 1.05, w: 0.17, f: 0.14, b: 0.1 }, { y: 1.25, w: 0.175, f: 0.136, b: 0.1 }, { y: 1.37, w: 0.14, f: 0.096, b: 0.1 }, { y: 1.45, w: 0.072, f: 0.06, b: 0.08 }, { y: 1.485, w: 0.066, f: 0.062, b: 0.07 }], 'shirt', 1.08, 1.485);
      const c = coat(cut, fr, { rings, slot: 'coat', lining: 'lining', hang: hg, from: 0.52, to: 1.46, nu: 60, nv: 44, thick: 0.008, open: (y) => { const v = 0.07 * smooth(1.13, 1.42, y), low = 0.035 * smooth(0.82, 0.55, y) ** 1.4, lap = 0.045 * smooth(1.2, 1.12, y); return [v + low - lap * 0.25, v + low - lap]; }, push: (a, y) => { const q = y / k; return skirt(a, q) + upper(a, q) * smooth(0.95, 1.1, q); } });
      for (const s of [1, -1]) {
        lay(cut, c, { slot: 'coat', nu: 8, nv: 18, line: (u, v) => { const y = lerp(1.14, 1.448, v), wide = 0.105 * smooth(0, 0.6, v) * (1 - 0.5 * smooth(0.78, 1, v)) * (1 - 0.5 * bump(v, 0.79, 0.028)), e = c.edge(y * k, 0.07 * smooth(1.13, 1.42, y) * k - 0.004), q = e + (u * wide) / lerp(0.18, 0.115, v); return [s > 0 ? q : TAU - q, y - u * 0.02 * smooth(0.3, 0.8, v)]; }, lift: (u, v) => (s < 0 ? 0.008 : 0.002) + 0.011 * Math.sin(Math.min(1, u * 1.15) * Math.PI) ** 0.7 * smooth(0, 0.2, v) + 0.0035 });
        lay(cut, c, { slot: 'coat', nu: 7, nv: 4, line: (u, v) => { const a = lerp(0.62, 1.14, u); return [s > 0 ? a : TAU - a, 0.95 + v * 0.062]; }, lift: (u, v) => 0.0075 * rim(u, v, 0.1, 0.2) + 0.001 });
      }
      for (const y of [1.115, 0.99, 0.865]) button(cut, c, -0.035, y, 0.0125, 'glass', 0.009);
      const col = curve([[0, 0.076], [0.25, 0.082], [0.5, 0.09], [0.62, 0.098], [1, 0.135]]), colY = curve([[0, 1.43], [0.25, 1.468], [0.45, 1.49], [0.56, 1.49], [0.72, 1.473], [1, 1.415]]);
      cut.grid({ nu: 34, nv: 12, slot: SLOT.coat, from: (p) => [0, p[1] - 0.02, 0.02], at: (u, v) => { const a = lerp(0.7, TAU - 0.7, u), b = 0.5 - 0.5 * Math.cos(a), r = col(v) * k * (1 + 0.03 * noise(a * 2, v * 2)); return [Math.sin(a) * r * 1.03, (colY(v) - 0.03 * (1 - b) * smooth(0.4, 1, v)) * k, -Math.cos(a) * r * 0.95 + 0.012 + 0.01 * b]; }, skin: (p) => { const t = smooth(1.43, 1.51, p[1] / k) * 0.5; return [[B.chest, 1 - t], [B.neck, t]]; } });
      // Scarf laid once round the neck, both ends inside the coat.
      const wrap = (p: V3): Weights => { const t = smooth(1.42, 1.53, p[1] / k) * 0.6; return [[B.chest, 1 - t], [B.neck, t]]; };
      roll(cut, { slot: 'scarf', seed: 6, skin: wrap, nu: 36, mid: (a) => { const b = Math.cos(a); return [Math.sin(a) * 0.077 * k, (1.478 - 0.026 * b) * k, (-b * 0.074 + 0.004) * k]; }, r: () => [0.02, 0.03] });
      for (const s of [1, -1]) cut.grid({ nu: 6, nv: 14, slot: SLOT.scarf, from: [0, 1.25 * k, 0.05], uv: (u, v) => [u * 0.12, v * 0.35], skin: trunk(fr), at: (u, v) => { const y = lerp(1.47, 1.17, v) * k, x = s * lerp(0.045, 0.006, smooth(0, 0.8, v)) + (u - 0.5) * lerp(0.08, 0.02, smooth(0.55, 1, v)), p = f0(x / 0.2, y, -0.012 + (s > 0 ? 0.007 : 0) + 0.006 * Math.sin(u * Math.PI) + cut.folds * 0.004 * fold(u * 9 + v * 3)); return [x, y, p[2]]; } });
      for (const [side, s] of SIDES) {
        sleeve(cut, fr, side, s, { slot: 'coat', r: [0.068, 0.062, 0.054, 0.052, 0.054], past: 0.018, folds: 1.1, seed: s * 2 + 15 }); hand(cut, fr, side, s);
        leg(cut, fr, side, s, { slot: 'legs', r: [0.07, 0.066, 0.064, 0.066, 0.068], hem: 0.056 * k, folds: 0.9, stack: 0.6, crease: 0.004, seed: 17 + s, nu: 22, nv: 30 });
        shoe(cut, fr, side, s, { slot: 'shoe', sole: 'sole', long: 0.285, wide: 0.0455, heel: 0.027, toe: 0.01, box: 0.036, top: 0.085, collar: 0.041, laces: true });
      }
      // Rolled umbrella, hanging from the left hand by its crook.
      const u0 = fr.at.prop, hold = (): Weights => [[B.prop, 1]], um = limb([[u0[0], u0[1] - 0.04, u0[2]], [u0[0], u0[1] - 0.3, u0[2]], [u0[0], u0[1] - 0.68, u0[2]]], (q, a) => { const t = q / 0.64; return 0.006 + 0.025 * Math.sin(Math.min(1, t * 1.25 + 0.1) * Math.PI * 0.62) * (1 - 0.75 * smooth(0.35, 1, t)) * smooth(0.02, 0.1, t) * (1 + 0.2 * fold(a * 4 + t * 7)); });
      cut.grid({ nu: 24, nv: 18, loop: true, slot: SLOT.bag, group: WEARS.extra, at: (a, v) => um.at(a * TAU, v * um.total), skin: hold });
      const crook = limb([[u0[0], u0[1] - 0.72, u0[2]], [u0[0], u0[1] - 0.2, u0[2]], [u0[0], u0[1] + 0.02, u0[2]], [u0[0], u0[1] + 0.055, u0[2] - 0.028], [u0[0], u0[1] + 0.04, u0[2] - 0.062], [u0[0], u0[1] + 0.012, u0[2] - 0.066]], (q) => 0.0045 + 0.0052 * smooth(0.62, 0.68, q)); cut.grid({ nu: 7, nv: 26, loop: true, slot: SLOT.glass, group: WEARS.extra, at: (a, v) => crook.at(a * TAU, v * crook.total), skin: hold });
      phone(cut, fr);
    },
    looks: [
      { wears: [WEARS.extra, WEARS.hat, WEARS.glasses], stuff: { ...person(SKIN.rose, '#9a9691', '#4c6270'), coat: wool('#20242e'), lining: satin('#14161c'), scarf: knit('#7d2b26', 9), shirt: plain('#c9c5bc', 0.8), hat: wool('#4a4640', { fine: 7 }), legs: wool('#2b2c30', { fine: 7, crease: 0.4 }), shoe: leather('#1d120c', 0.26), sole: plain('#0c0908', 0.5), bag: satin('#0f1116'), glass: plain('#1c120c', 0.2), lace: plain('#140d0a') } },
      { wears: [WEARS.hat], stuff: { ...person(SKIN.olive, '#6f6a66', '#2c1c12'), coat: wool('#5a4632'), lining: satin('#2c2018'), scarf: knit('#2c3a33', 9), shirt: plain('#8fa0ad', 0.8), hat: wool('#2a2622', { fine: 7 }), legs: wool('#3a352e', { fine: 7, crease: 0.4 }), shoe: leather('#2c160c', 0.26), sole: plain('#0c0908', 0.5), bag: satin('#0f1116'), glass: plain('#0d0c0c', 0.2), lace: plain('#140d0a') } },
      { wears: [WEARS.extra, WEARS.glasses, WEARS.bare], stuff: { ...person(SKIN.deep, '#625f5b', '#1b100b'), coat: wool('#3b3d40'), lining: satin('#1a1b1d'), scarf: knit('#b8a878', 9), shirt: plain('#1d1f26', 0.8), hat: wool('#1c1d20', { fine: 7 }), legs: wool('#15161a', { fine: 7, crease: 0.4 }), shoe: leather('#0d0b0b', 0.24), sole: plain('#0c0908', 0.5), bag: satin('#16110d'), glass: { color: '#b08d4a', rough: 0.3, metal: 1 }, lace: plain('#0a0808') } },
    ],
  };
})();

// ---- a young woman: satin jacket over a hooded jumper, pleats, big trainers, backpack ----
const girl: Kind = (() => {
  const fr = frame(1.66, true, { shoulder: 0.15, skull: 1.01 }), k = fr.tall / 1.75, face: Face = { female: true, jaw: 0.9, cheek: 1.04, brow: 0.7, noseW: 0.98, noseL: 0.92, noseH: 0.7, lips: 1.1, mouth: 0.95, chin: 0, full: 1.08, eyes: 1.02, age: 0, tilt: 0.12, open: 1 }; fingers(fr);
  const jacket: Ring[] = [{ y: 0.955, w: 0.158, f: 0.122, b: 0.13 }, { y: 0.99, w: 0.163, f: 0.126, b: 0.134 }, { y: 1.015, w: 0.186, f: 0.146, b: 0.152 }, { y: 1.08, w: 0.196, f: 0.156, b: 0.158 }, { y: 1.2, w: 0.192, f: 0.156, b: 0.154, k: 2.1 }, { y: 1.3, w: 0.186, f: 0.146, b: 0.152, k: 2.2 }, { y: 1.36, w: 0.178, f: 0.124, b: 0.142, k: 2.2 }, { y: 1.405, w: 0.16, f: 0.1, b: 0.12 }, { y: 1.435, w: 0.124, f: 0.086, b: 0.103 }, { y: 1.465, w: 0.082, f: 0.078, b: 0.088 }], hoodie: Ring[] = [{ y: 0.905, w: 0.176, f: 0.136, b: 0.142 }, { y: 0.955, w: 0.182, f: 0.14, b: 0.146 }, { y: 1.04, w: 0.17, f: 0.134, b: 0.13 }, { y: 1.2, w: 0.165, f: 0.136, b: 0.12 }, { y: 1.3, w: 0.16, f: 0.126, b: 0.12 }, { y: 1.38, w: 0.13, f: 0.098, b: 0.11 }, { y: 1.44, w: 0.085, f: 0.076, b: 0.085 }, { y: 1.48, w: 0.07, f: 0.07, b: 0.075 }];
  const pleat: Ring[] = [{ y: 0.67, w: 0.226, f: 0.192, b: 0.206 }, { y: 0.8, w: 0.206, f: 0.166, b: 0.182 }, { y: 0.92, w: 0.176, f: 0.132, b: 0.148 }, { y: 1.0, w: 0.146, f: 0.11, b: 0.118 }], p0 = tailor(pleat.map((r) => ({ ...r, y: r.y * k, w: r.w * k, f: r.f * k, b: r.b * k }))), hg = hang(fr, (a, y) => p0(a, y), 0.94, 0.67, false);
  const open = (y: number) => 0.045 + 0.014 * bump(y, 1.12, 0.12) + 0.022 * smooth(1.3, 1.44, y); fr.at.pack = [0, 1.36 * k, 0.14]; fr.at.hair0 = add(fr.at.head, [0, 0.15 * k, 0.1]); fr.at.hair1 = add(fr.at.hair0, [0, -0.07, 0.045]); fr.at.hair2 = add(fr.at.hair1, [0, -0.09, 0.01]);
  return {
    id: 'satin', frame: fr, face, hang: hg, thigh: 0.088, pocket: 0.158, gait: { step: 0.98, sway: 1.1, swing: 1.1, bounce: 1.15, stoop: 0.01 },
    paint: { seed: 14, brow: '22,16,16', browFull: 0.95, lip: '156,54,62', lipK: 0.7, shade: 0.55, stubble: 0, blush: 0.9, liner: 0.8 },
    build(cut) {
      const h = buildHead(cut, fr, { face, line: hairline(58, 42, -6, -60), thick: [5, 8], lashes: 3.8 }); tail(cut, fr, h);
      seat(cut, fr, 'legs', 0.148, 0.108, 0.82, 0.98);
      const body = trunk(fr), hood0 = tailor(hoodie.map((r) => ({ ...r, y: r.y * k, w: r.w * k, f: r.f * k, b: r.b * k })));
      cut.grid({ nu: 26, nv: 26, slot: SLOT.shirt, from: (p) => [0, p[1], 0.02], skin: body, at: (u, v) => { const a = lerp(-1.25, 1.25, u), y = lerp(0.905, 1.47, v); return hood0(a, y * k, cut.folds * (0.005 * fold(y * 62 + a * 2 + 3 * noise(a * 2, y * 8)) * smooth(1.15, 0.98, y) + 0.004 * noise(a * 4, y * 12))); } });
      cut.grid({ nu: 40, nv: 6, loop: true, slot: SLOT.shirt, skin: body, at: (u, v) => { const a = u * TAU, y = lerp(0.902, 1.0, v); return hood0(a, y * k, -0.002 + 0.006 * Math.sin(Math.min(1, v * 1.6) * Math.PI) + cut.folds * 0.004 * fold(a * 9 + 2 * noise(a * 3, y * 9))); } });
      // Pocket of the jumper and the cords of its hood.
      for (const s of [1, -1]) { const p: V3[] = [], o: V3[] = []; for (let i = 0; i < 6; i++) { const y = lerp(1.45, 1.27 + s * 0.015, i / 5) * k, x = s * lerp(0.034, 0.03, i / 5), q = hood0(x / 0.13, y, 0.008); p.push([x, y, q[2]]); o.push([0, 0, -1]); } const cord = limb(p, () => 0.0034); cut.grid({ nu: 6, nv: 14, loop: true, slot: SLOT.lace, at: (u, v) => cord.at(u * TAU, v * cord.total), skin: body }); }
      const c = coat(cut, fr, { rings: jacket, slot: 'coat', lining: 'lining', from: 0.998, to: 1.46, nu: 56, nv: 40, dense: [[1.03, 0.04, 1.2]], thick: 0.01, open: (y) => [open(y), open(y)], push: (a, y) => { const q = y / k; return tug(24, 0.0055)(a, q) + cut.folds * (0.008 * fold(a * 11 + 3 * noise(a * 3, q * 3)) * bump(q, 1.03, 0.035) + 0.004 * fold(a * 4 + q * 30 + 4 * noise(a * 1.5, q * 5, 3)) * smooth(1.0, 1.1, q)); } });
      // Ribbed hem and collar.
      const band = coat(cut, fr, { rings: jacket, slot: 'trim', from: 0.945, to: 1.004, nu: 40, nv: 5, thick: 0.008, open: (y) => [open(y), open(y)], push: (_, y) => 0.003 * Math.sin(clamp((y / k - 0.945) / 0.059, 0, 1) * Math.PI) }); void band;
      cut.grid({ nu: 30, nv: 7, slot: SLOT.trim, from: (p) => [0, p[1], 0.012], at: (u, v) => { const a = lerp(0.72, TAU - 0.72, u), r = lerp(0.092, 0.084, smooth(0, 0.8, v)) + 0.004 * Math.sin(v * Math.PI); return [Math.sin(a) * r * k, (1.43 + v * 0.052 - 0.012 * Math.cos(a)) * k, (-Math.cos(a) * r * 0.98 + 0.014) * k]; }, skin: (p) => [[B.chest, 0.75], [B.neck, 0.25 * smooth(1.4, 1.48, p[1] / k) + 0.001]] });
      for (const s of [1, -1]) { lay(cut, c, { slot: 'trim', nu: 2, nv: 7, line: (u, v) => [s * (lerp(0.86, 1.08, v) + u * 0.05), lerp(1.15, 1.04, v)], lift: (u, v) => 0.0045 * rim(u, v, 0.4, 0.12) }); lay(cut, c, { slot: 'metal', nu: 1, nv: 26, line: (u, v) => { const y = lerp(1.0, 1.44, v), e = c.edge(y * k, open(y) * k - 0.002) + u * 0.035; return [s > 0 ? e : TAU - e, y]; }, lift: () => 0.0015 }); }
      // The hood lies out over the collar.
      const wrap = (p: V3): Weights => { const t = smooth(1.42, 1.54, p[1] / k) * 0.4; return [[B.chest, 1 - t], [B.neck, t]]; };
      roll(cut, { slot: 'shirt', seed: 15, nu: 40, folds: 0.17, skin: wrap, mid: (a) => { const b = 0.5 - 0.5 * Math.cos(a); return [Math.sin(a) * lerp(0.066, 0.092, smooth(0, 0.5, b)) * k, (1.445 + 0.045 * smooth(0, 0.45, b) - 0.03 * smooth(0.6, 1, b)) * k, (-Math.cos(a) * 0.082 + 0.05 * b ** 2) * k]; }, r: (a) => { const b = 0.5 - 0.5 * Math.cos(a); return [0.017 + 0.03 * b, 0.022 + 0.033 * b]; } });
      // Pleats.
      const N = 24, saw = (a: number) => { const t = ((a / TAU) * N) % 1, q = t < 0 ? t + 1 : t; return q < 0.8 ? q / 0.8 - 0.5 : 0.5 - (q - 0.8) / 0.2; };
      coat(cut, fr, { rings: pleat, slot: 'skirt', hang: hg, group: WEARS.skirt, from: 0.67, to: 0.985, nu: cut.fine > 0.6 ? N * 5 : 48, nv: 11, open: () => [0, 0], push: (a, y) => saw(a) * lerp(0.0045, 0.019, smooth(0.98, 0.7, y / k)) * (cut.fine > 0.4 ? 1 : 0) });
      for (const [side, s] of SIDES) {
        sleeve(cut, fr, side, s, { slot: 'coat', r: [0.07, 0.068, 0.06, 0.057, 0.05], past: 0.03, folds: 1.45, seed: s * 5 + 21, rib: { long: 0.058, r: 0.034, slot: 'trim' } }); hand(cut, fr, side, s);
        leg(cut, fr, side, s, { slot: 'legs', r: [0.083, 0.076, 0.053, 0.052, 0.034], hem: 0.15 * k, folds: 0.35, seed: 24 + s, nu: 20, nv: 24 });
        // Thick socks pushed down on the shoes.
        const an = fr.at[side === 'L' ? 'footL' : 'footR'], sock = limb([[an[0], 0.075, an[2] - 0.002], [an[0], 0.14, an[2] + 0.002], [lerp(an[0], fr.at.kneeR[0] * s, 0.14), 0.215 * k, an[2] - 0.001]], (q, a) => 0.0435 + 0.007 * smooth(0.02, 0.12, q) + cut.folds * 0.0032 * fold(q * 240 + Math.sin(a) * 1.4)); cut.grid({ nu: 18, nv: 16, loop: true, slot: SLOT.scarf, at: (u, v) => sock.at(u * TAU, v * sock.total), skin: (p) => { const t = smooth(an[1] - 0.01, an[1] + 0.06, p[1]); return [[B[side === 'L' ? 'shinL' : 'shinR'], t], [B[side === 'L' ? 'footL' : 'footR'], 1 - t]]; } });
        shoe(cut, fr, side, s, { slot: 'shoe', sole: 'sole', long: 0.268, wide: 0.049, heel: 0.044, toe: 0.034, box: 0.05, top: 0.112, collar: 0.045, laces: true, chunk: 0.008 });
      }
      // Backpack.
      const pc: V3 = [0, 1.215 * k, 0.222], pack = (): Weights => [[B.pack, 1]], G = WEARS.extra; cut.box(pc, [0.138, 0, 0], [0, 0.19, -0.014], [0, 0.004, 0.066], 0, SLOT.bag, pack(), G, 4.6); cut.box(add(pc, [0, -0.07, 0.058]), [0.112, 0, 0], [0, 0.092, -0.004], [0, 0, 0.032], 0, SLOT.bag, pack(), G, 4.6); cut.box(add(pc, [0, 0.02, 0.066]), [0.1, 0, 0], [0, 0.0035, 0], [0, 0, 0.004], 0, SLOT.metal, pack(), G, 6); cut.box(add(pc, [0, 0.205, -0.03]), [0.03, 0, 0], [0, 0.012, 0], [0, 0, 0.006], 0, SLOT.bag, pack(), G, 3);
      const path = curve([[0, 2.5], [0.3, 1.75], [0.42, 1.2], [0.55, 0.86], [0.8, 0.92], [1, 1.45]]), high = curve([[0, 1.37], [0.3, 1.418], [0.42, 1.412], [0.55, 1.35], [0.8, 1.2], [1, 1.09]]);
      for (const s of [1, -1]) { const p: V3[] = [], o: V3[] = []; for (let i = 0; i <= 12; i++) { const t = i / 12, a = s * path(t), y = high(t) * k, q = c.at(a, y, 0.011); p.push(q); o.push(unit(sub(c.at(a, y, 0.04), q))); } strap(cut, p, o, 0.042, 0.011, 'bag', (q) => c.skin(q, Math.atan2(q[0], -q[2])), G, 24); }
      phone(cut, fr);
    },
    looks: [
      { wears: [WEARS.extra, WEARS.skirt], stuff: { ...person(SKIN.olive, '#0c0a0c', '#20120c'), coat: satin('#a00d18'), lining: satin('#2a0a0c'), trim: ribbed('#15100f'), shirt: { ...knit('#a9a7a4', 16), depth: 0.35 }, skirt: wool('#1b1c22', { fine: 7, crease: 0.1 }), legs: { color: '#0d0c0f', rough: 0.6, weave: 'satin', fine: 12, depth: 0.2 }, scarf: ribbed('#d9d6d0', 7), shoe: { ...leather('#d8d5cf', 0.4), depth: 0.25 }, sole: plain('#e4e1da', 0.55), lace: plain('#e8e5df', 0.8), bag: twill('#17181c', { rough: 0.62 }) } },
      { wears: [WEARS.extra], stuff: { ...person(SKIN.fair, '#7a3a1c', '#4c6a58'), coat: twill('#3a5878', { depth: 0.8, crease: 0.6, creaseSize: 2.4, creases: 'crumple' }), lining: plain('#c9bda6', 0.95), trim: twill('#324d6b'), shirt: { ...knit('#d6a3ae', 16), depth: 0.35 }, skirt: wool('#5a3a2c', { fine: 7 }), legs: twill('#15171c', { crease: 0.7 }), scarf: ribbed('#e0ddd6', 7), shoe: { ...leather('#c7c2b8', 0.4), depth: 0.25 }, sole: plain('#d8d3c8', 0.55), lace: plain('#e8e5df', 0.8), bag: twill('#6b4a24', { rough: 0.62 }) } },
      { wears: [WEARS.skirt], stuff: { ...person(SKIN.tan, '#130c0a', '#23130b'), coat: satin('#0e5a47'), lining: satin('#d07a22'), trim: ribbed('#0b2a22'), shirt: { ...knit('#1c1c20', 16), depth: 0.35 }, skirt: wool('#8a7a5e', { fine: 7, crease: 0.1 }), legs: { color: '#120f10', rough: 0.6, weave: 'satin', fine: 12, depth: 0.2 }, scarf: ribbed('#26262a', 7), shoe: { ...leather('#1a1a1d', 0.36), depth: 0.25 }, sole: plain('#dedbd4', 0.55), lace: plain('#d8d5cf', 0.8), bag: twill('#17181c', { rough: 0.62 }) } },
    ],
  };
})();
export const CAST: Kind[] = [woman, tall, old, girl];
void [around, mix];
