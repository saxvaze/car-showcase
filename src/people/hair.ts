import { clamp, lerp, smooth } from '../core/math';
import { B, type Frame3 } from './bones';
import type { Cut, V3, Weights } from './geo';
import { SLOT } from './look';
import { egg, locks, rod, smin, type Field, type Locks } from './head';

type Head = { sdf: Field; skin: (t: number, u: number) => V3 };
/** Hangs from the head and swings: the further down, the more it follows the springs. */
const swing = (from: number, to: number) => (p: V3): Weights => { const t = clamp((from - p[1]) / (from - to), 0, 1) * 3, w: Weights = [[B.head, Math.max(0, 1 - t)]]; for (let i = 0; i < 3; i++) w.push([B[`hair${i}` as 'hair0'], Math.max(0, 1 - Math.abs(t - i - 1))]); return w; };

/** Loose waves to the shoulder, parted on her left. */
export function waves(cut: Cut, fr: Frame3, h: Head, wide = 112) {
  const body = (p: V3) => smin(rod(p[0], p[1], p[2], [0, -100, -12], [0, -175, -18], wide * 0.92, wide), egg(p[0], p[1], p[2], 0, -272, -18, 212, 90, 128), 30), part = (k: number) => lerp(0.86, 2.0, k);
  const grow = (o: { n: number; seed: number; lift: [number, number]; long: [number, number]; wide: [number, number]; group?: number }): Locks => ({
    count: o.n, seed: o.seed, body, parts: 15, hug: 0.55, group: o.group, skin: swing(-60, -240),
    root: (i, r) => { const k = i / o.n, right = r.chance(0.56); return { turn: (right ? 0.02 : -0.5) + (right ? 1 : -1) * 0.12 + r.range(-0.05, 0.05), up: part(k ** 0.9) + r.range(-0.05, 0.05), long: r.range(...o.long) * (right ? 1.04 : 0.94), wide: r.range(...o.wide), lift: r.range(...o.lift) }; },
    flow: (p, _d, s, _q, i) => {
      const side = p[0] > -16 ? 1 : -1, over = smooth(0, 60, p[1]) * smooth(80, 48, Math.abs(p[0])), w = s * 0.031 + i * 1.7;
      // Over the crown to its side, back from the face, then down in waves.
      const front = smooth(28, 74, p[2]) * smooth(-95, 20, p[1]);
      return [side * (over * 1.15 + front * 0.95) + (1 - over) * Math.sin(w) * 0.34 - side * 0.12 * smooth(-90, -170, p[1]), -0.5 - (1 - over) * 0.75, -front * 0.95 + (1 - over) * Math.cos(w) * 0.26 + 0.1 * (1 - front) * smooth(-60, -150, p[1])];
    },
  });
  locks(cut, fr, h, grow({ n: 70, seed: 5, lift: [8, 13], long: [430, 500], wide: [32, 46] }));
  locks(cut, fr, h, grow({ n: 50, seed: 9, lift: [14, 20], long: [400, 520], wide: [18, 32] }));
  // Single strands that will not lie down.
  if (cut.fine > 0.5) locks(cut, fr, h, grow({ n: 22, seed: 14, lift: [16, 26], long: [300, 400], wide: [4, 8] }));
  // The back of the head.
  locks(cut, fr, h, { count: 40, seed: 21, body, hug: 0.4, parts: 11, skin: swing(-60, -240), root: (i, r) => ({ turn: Math.PI + lerp(-1.25, 1.25, i / 40) + r.range(-0.06, 0.06), up: r.range(0.2, 1.1), long: r.range(300, 380), wide: r.range(32, 48), lift: r.range(10, 17) }), flow: (p, _d, s, _q, i) => [Math.sin(s * 0.03 + i) * 0.28, -1, Math.cos(s * 0.03 + i) * 0.2] });
}

/** Combed back into a high tail, with a soft fringe parted in the middle. */
export function tail(cut: Cut, fr: Frame3, h: Head, body?: (p: V3) => number) {
  const knot: V3 = [0, 74, -104], to = (p: V3): V3 => [knot[0] - p[0], knot[1] - p[1] + 26 * smooth(-60, 60, p[2]), knot[2] - p[2]];
  locks(cut, fr, h, { count: 86, seed: 31, parts: 8, root: (i, r) => { const t = lerp(-Math.PI, Math.PI, i / 86) + r.range(-0.03, 0.03), a = Math.abs(t), up = a < 1.1 ? lerp(0.70, 0.36, smooth(0.35, 1.1, a)) : a < 1.9 ? lerp(0.12, 0.2, (a - 1.1) / 0.8) : lerp(0.02, -0.55, smooth(1.9, 2.7, a)); return { turn: t, up: up + r.range(-0.02, 0.1), long: a < 1.4 ? r.range(185, 215) : r.range(120, 160), wide: r.range(24, 34), lift: r.range(6, 10) }; }, flow: (p) => to(p) });
  locks(cut, fr, h, { count: 44, seed: 33, body, parts: 12, skin: swing(80, -190), root: (_i, r) => ({ turn: Math.PI + r.range(-0.14, 0.14), up: 0.95 + r.range(-0.09, 0.09), long: r.range(270, 350), wide: r.range(18, 34), lift: r.range(6, 22) }), flow: (p, _d, s, _q, i) => { const a = i * 2.4, out = smooth(70, 0, s), end = smooth(60, 200, s); return [Math.cos(a) * 0.32 * (1 - end * 1.5) + Math.sin(s * 0.022 + i) * 0.12 - p[0] * 0.006 * end, lerp(-1, 0.55, out), -1.15 * out - 0.12 + Math.sin(a) * 0.22 * (1 - end)]; } });
  // Fringe: short strands that fall to both sides of the brow, and one long one before each ear.
  locks(cut, fr, h, { count: 26, seed: 37, parts: 8, root: (i, r) => { const s = i % 2 ? 1 : -1, k = r(); return { turn: s * lerp(0.06, 0.62, k), up: lerp(0.78, 0.6, k), long: lerp(62, 118, k) * r.range(0.9, 1.1), wide: r.range(11, 19), lift: r.range(5, 12) }; }, flow: (p, _d, s) => { const side = Math.sign(p[0]) || 1; return [side * lerp(0.75, 0.35, smooth(20, 90, s)), -1, 0.55 * smooth(30, 0, s) - 0.35]; } });
}

/** Short hair that shows under a hat: sides and nape. */
export function crop(cut: Cut, fr: Frame3, h: Head, o: { top: number; long: [number, number]; count: number; lift?: [number, number] }) {
  locks(cut, fr, h, { count: o.count, seed: 41, parts: 4, root: (i, r) => { const t = lerp(-Math.PI, Math.PI, i / o.count), a = Math.abs(t); if (a < 1.12) { const s = Math.sign(t) || 1; return { turn: s * r.range(1.15, 1.32), up: r.range(-0.02, o.top), long: r.range(...o.long) * 0.75, wide: r.range(9, 15), lift: r.range(1.5, 4) }; } return { turn: t, up: a < 1.9 ? r.range(0.3, o.top + 0.12) : r.range(-0.48, o.top), long: r.range(...o.long), wide: r.range(11, 18), lift: r.range(...(o.lift ?? [2, 6])) }; }, flow: (p) => [0, -1, -0.55 - 0.3 * smooth(0, 60, p[2])] });
}

/** A full beard and a moustache. */
export function beard(cut: Cut, fr: Frame3, h: Head, o: { long: number; count: number }) {
  const slot = SLOT.beard, skin = (p: V3): Weights => { const j = smooth(-62, -74, p[1]) * smooth(66, 40, Math.abs(p[0])); return [[B.jaw, j], [B.head, 1 - j]]; };
  locks(cut, fr, h, { count: o.count, seed: 51, slot, parts: 4, skin, root: (i, r) => { const s = i % 2 ? 1 : -1, k = r(), t = lerp(0, 1.3, k), hi = lerp(-0.72, -0.12, smooth(0.35, 1.25, t)), lo = lerp(-1.02, -0.62, t / 1.3); return { turn: s * t, up: lerp(lo, hi, r() ** 0.8), long: o.long * r.range(0.7, 1.15) * lerp(1, 0.62, smooth(0.5, 1.25, t)), wide: r.range(7, 13), lift: r.range(1, 5) }; }, flow: (p, _d, s) => [Math.sign(p[0]) * 0.12 * smooth(26, 8, Math.abs(p[0])), -1, 0.35 * smooth(20, 0, s) - 0.05] });
  locks(cut, fr, h, { count: Math.round(o.count * 0.24), seed: 53, slot, parts: 4, skin: () => [[B.head, 1]], root: (i, r) => { const s = i % 2 ? 1 : -1, k = r(); return { turn: s * lerp(0.01, 0.23, k), up: lerp(-0.425, -0.46, k) + r.range(-0.02, 0.02), long: r.range(14, 21), wide: r.range(5, 9), lift: r.range(1, 3.5) }; }, flow: (p) => [Math.sign(p[0]) * (0.5 + 0.02 * Math.abs(p[0])), -0.8, -0.1] });
}
