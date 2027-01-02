import { clamp, lerp, smooth } from '../core/math';
import { B, frame } from '../people/bones';
import { chest, leather, person, plain, satin, SKIN, tug, wool, type Look } from '../people/cast';
import { add, bump, cross, curve, fold, noise, sub, tailor, unit, type Cut, type Ring, type V3, type Weights } from '../people/geo';
import { buildHead, hairline, locks, type Face, type Paint } from '../people/head';
import { SLOT } from '../people/look';
import { SIDES, TAU, button, coat, fingers, lay, leg, rim, seat, shoe, sleeve, trunk } from '../people/wear';
import { driverHand } from './hand';

/**
 * The man at the wheel: about thirty-eight, a grey-blue suit, white shirt, wine-red tie, hair parted on his left and a day old shadow on the chin.
 * Cut with the same tools as the people in the street, but for somebody who sits: a short jacket without loose skirts.
 */
export const FRAME = frame(1.72, false, { shoulder: 0.17, skull: 1.01, stoop: 0.008 }); fingers(FRAME);
const fr = FRAME, k = fr.tall / 1.75;
export const FACE: Face = { female: false, jaw: 1.02, cheek: 1.02, brow: 1.04, noseW: 1.02, noseL: 1.02, noseH: 1.08, lips: 0.88, mouth: 1.03, chin: 0.62, full: 1, eyes: 1, age: 0.24, tilt: 0.01, open: 0.86 };
export const PAINT: Paint = { seed: 17, brow: '34,22,15', browFull: 1.05, lip: '140,84,76', lipK: 0.5, shade: 0.5, stubble: 0.45, blush: 0.7, liner: 0 };
export const LOOK: Look = { wears: [], stuff: { ...person(SKIN.fair, '#2b1a10', '#4d6470'), scarf: { color: '#d9b3a2', rough: 0.3, depth: 0 }, coat: wool('#435068', { fine: 8, crease: 0.42 }), lining: satin('#1b1f29'), legs: wool('#3f4b61', { fine: 8, crease: 0.35 }), shirt: { ...plain('#e6e3dc', 0.72), crease: 0.25, creaseSize: 2.6 }, trim: satin('#6a1220'), shoe: leather('#24120a', 0.24), sole: plain('#0c0908', 0.5), lace: plain('#120a06'), glass: plain('#14161c', 0.22), metal: { color: '#c9a765', rough: 0.24, metal: 1 }, bag: leather('#1c0f09', 0.4) } };

/** The head by itself: from his own eyes one must not see it. */
export function head(cut: Cut) {
  const h = buildHead(cut, fr, { face: { ...FACE, age: 0 }, // his years are painted on: carved into the cheeks they look like dents from close by
     line: hairline(66, 50, -10, -62), thick: [4, 11], lashes: 1.8 });
  // Cut short at the sides and the nape, in narrow locks: wide ones would end in steps on the bare skin.
  locks(cut, fr, h, { count: 230, seed: 41, parts: 4, root: (i, r) => { const t = lerp(-Math.PI, Math.PI, i / 230), a = Math.abs(t); if (a < 1.12) { const s = Math.sign(t) || 1; return { turn: s * r.range(1.16, 1.34), up: r.range(0.02, 0.6), long: r.range(14, 22), wide: r.range(4.5, 8), lift: r.range(1, 2.6) }; } return { turn: t, up: a < 1.9 ? r.range(0.3, 0.74) : r.range(-0.44, 0.66), long: r.range(20, 34), wide: r.range(6, 11), lift: r.range(1.4, 4) }; }, flow: (p) => [0, -1, -0.75 - 0.5 * smooth(0, 60, p[2])] });
  // On top it is longer: combed over from the parting and back, a little higher in front.
  const part = -0.42;
  for (const [count, seed, lo, hi, wide] of [[84, 61, 5, 9, 24], [70, 62, 9, 14, 17], [26, 63, 13, 18, 7]] as const) locks(cut, fr, h, {
    count, seed, parts: 8, hug: 0.3,
    root: (i, r) => { const q = i / count, t = lerp(part - 0.06, 1.12, q ** 0.85) + r.range(-0.07, 0.07), up = lerp(0.72, 1.28, r()); return { turn: t, up, long: r.range(66, 96), wide: wide * r.range(0.75, 1.15), lift: r.range(lo, hi) * (1 + 0.35 * bump(t, 0.1, 0.5) * smooth(1, 0.7, up)) }; },
    flow: (p, _d, s) => [0.62 + 0.25 * smooth(20, 70, s), 0.28 * smooth(36, 0, s) * smooth(40, 90, p[2]) - 0.25 * smooth(50, 90, p[0]), -0.86],
  });
  // The short side of the parting.
  locks(cut, fr, h, { count: 70, seed: 64, parts: 6, root: (i, r) => ({ turn: lerp(part - 0.1, -1.3, i / 70) + r.range(-0.05, 0.05), up: r.range(0.68, 1.12), long: r.range(38, 56), wide: r.range(6, 11), lift: r.range(2, 6) }), flow: (p) => [-0.42, -0.45 * smooth(40, 75, -p[0]), -0.8] });
  // The crown and the back of the head.
  locks(cut, fr, h, { count: 70, seed: 65, parts: 7, root: (i, r) => ({ turn: lerp(0.9, TAU - 1.1, i / 70) + r.range(-0.08, 0.08), up: r.range(0.55, 1.42), long: r.range(46, 70), wide: r.range(15, 24), lift: r.range(4, 9) }), flow: (p) => [p[0] * 0.006, -0.75, -0.55] });
}

/** Everything below the chin. */
export function suit(cut: Cut) {
  const body = trunk(fr), onNeck = (from: number, to: number, most: number) => (p: V3): Weights => { const t = smooth(from, to, p[1] / k) * most; return [[B.chest, 1 - t], [B.neck, t]]; };
  // Trousers with a belt.
  seat(cut, fr, 'legs', 0.168, 0.12, 0.8, 1.0);
  { const f = tailor([{ y: 0.985, w: 0.158, f: 0.117, b: 0.123 }, { y: 1.02, w: 0.156, f: 0.117, b: 0.12 }].map((r) => ({ y: r.y * k, w: r.w * k, f: r.f * k, b: r.b * k, z: 0.006 }))); cut.grid({ nu: 30, nv: 3, loop: true, slot: SLOT.bag, skin: () => [[B.pelvis, 1]], at: (u, v) => f(u * TAU, lerp(0.987, 1.018, v) * k, 0.003 * Math.sin(v * Math.PI)) }); }
  // Shirt, its collar, and the tie with its knot.
  const shirt: Ring[] = [{ y: 0.98, w: 0.155, f: 0.116, b: 0.1 }, { y: 1.1, w: 0.158, f: 0.122, b: 0.1 }, { y: 1.25, w: 0.168, f: 0.122, b: 0.1 }, { y: 1.37, w: 0.135, f: 0.092, b: 0.1 }, { y: 1.45, w: 0.07, f: 0.06, b: 0.07 }, { y: 1.49, w: 0.063, f: 0.06, b: 0.062 }];
  chest(cut, fr, shirt, 'shirt', 0.985, 1.49, 1.15);
  const front = tailor(shirt.map((r) => ({ ...r, y: r.y * k, w: r.w * k, f: r.f * k, b: r.b * k })));
  const collar = (a: number, v: number, out: number): V3 => { const b = 0.5 + 0.5 * Math.cos(a), r = (0.0625 + 0.002 * v + out) * k; return [Math.sin(a) * r, (1.452 + 0.022 * (1 - b) + v * lerp(0.046, 0.034, b)) * k, (-Math.cos(a) * r * 0.98 + 0.012) * k]; };
  cut.grid({ nu: 40, nv: 4, slot: SLOT.shirt, from: (p) => [0, p[1], 0.012], at: (u, v) => collar(lerp(0.1, TAU - 0.1, u), v, 0), skin: onNeck(1.44, 1.5, 0.55) });
  cut.grid({ nu: 44, nv: 6, slot: SLOT.shirt, from: (p) => [0, p[1], 0.012], skin: onNeck(1.42, 1.5, 0.55), at: (u, v) => { const a = lerp(0.12, TAU - 0.12, u), near = Math.min(a, TAU - a), tip = bump(near, 0.34, 0.3), q = collar(a, 1, 0.0015), w = v * v * 0.3 + v * 0.7, drop = lerp(0.036, 0.062, tip) * k * w, out = (0.0075 * Math.sin(Math.min(1, v * 1.6) * Math.PI * 0.6) + 0.016 * v * (0.4 + tip)) * k, n = unit([q[0], 0, q[2] - 0.012]); return [q[0] + n[0] * out, q[1] - drop, q[2] + n[2] * out]; } });
  { const wide = curve([[0, 0.019], [0.06, 0.017], [0.16, 0.024], [0.85, 0.041], [0.94, 0.04], [1, 0.006]]), at = (u: number, v: number): V3 => { const y = lerp(1.442, 1.045, v) * k, half = wide(v) * k, x = (u - 0.5) * 2 * half, p = front(x / (0.15 * k), y, 0); return [x + 0.002 * Math.sin(v * 5), y, p[2] - (0.0135 - 0.004 * Math.abs(u - 0.5) * 2 + 0.006 * smooth(0.12, 0, v)) * k]; };
    cut.grid({ nu: 8, nv: 26, slot: SLOT.trim, from: [0, 1.2, 0.3], skin: body, at, uv: (u, v) => [(u - 0.5) * 0.08 + v * 0.4, v * 0.4 - u * 0.08] });
    const c: V3 = add(front(0, 1.452 * k, 0), [0, 0.002, -0.008]); cut.grid({ nu: 14, nv: 7, loop: true, slot: SLOT.trim, from: c, skin: onNeck(1.44, 1.5, 0.5), at: (u, v) => { const a = u * TAU, y = lerp(0.019, -0.021, v), w = lerp(0.0215, 0.0115, smooth(0.1, 1, v)) * Math.sqrt(clamp(Math.min(v, 1 - v) * 7 + 0.15, 0, 1)); return add(c, [Math.sin(a) * w, y, -Math.cos(a) * w * 0.62]); } }); }
  // Jacket: shaped at the waist, two buttons, the upper one closed. It ends on the hips, where he sits on it.
  const rings: Ring[] = [{ y: 0.885, w: 0.186, f: 0.134, b: 0.148 }, { y: 0.96, w: 0.179, f: 0.133, b: 0.14 }, { y: 1.06, w: 0.17, f: 0.134, b: 0.13, k: 2.1 }, { y: 1.16, w: 0.177, f: 0.138, b: 0.134, k: 2.15 }, { y: 1.26, w: 0.187, f: 0.138, b: 0.145, k: 2.2 }, { y: 1.34, w: 0.189, f: 0.121, b: 0.15, k: 2.25 }, { y: 1.39, w: 0.18, f: 0.098, b: 0.142, k: 2.2 }, { y: 1.42, w: 0.155, f: 0.082, b: 0.123 }, { y: 1.445, w: 0.118, f: 0.07, b: 0.104 }, { y: 1.468, w: 0.084, f: 0.062, b: 0.09 }], BUTTON = 1.085;
  const pull = tug(23, 0.003), vee = (y: number) => 0.078 * smooth(BUTTON, 1.42, y) ** 0.9, skirt = (y: number) => 0.055 * smooth(BUTTON - 0.01, 0.9, y) ** 1.3;
  const c = coat(cut, fr, { rings, slot: 'coat', lining: 'lining', from: 0.885, to: 1.462, nu: 64, nv: 44, thick: 0.007, open: (y) => { const g = vee(y) + skirt(y), lap = 0.016 * bump(y, BUTTON, 0.05); return [g - lap * 0.4, g - lap]; }, push: (a, y) => { const q = y / k; return pull(a, q) + cut.folds * (0.0035 * fold(Math.abs(a) * 5 + (q - BUTTON) * 26) * bump(q, BUTTON, 0.07) * bump(Math.abs(a), 0.5, 0.4) + 0.006 * fold(q * 52 + 2 * noise(a * 2, q * 5)) * bump(q, 1.03, 0.07) * smooth(0.9, 2, Math.abs(a))); } });
  for (const s of [1, -1]) {
    // Lapel with its notch, rolled at the fold.
    lay(cut, c, { slot: 'coat', nu: 9, nv: 24, line: (u, v) => { const y = lerp(BUTTON + 0.012, 1.44, v), wide = 0.088 * smooth(0, 0.62, v) * (1 - 0.42 * smooth(0.86, 1, v)) * (1 - 0.42 * bump(v, 0.83, 0.022)), e = c.edge(y * k, vee(y) * k - 0.004); const q = e + (u * wide) / lerp(0.178, 0.125, v); return [s > 0 ? q : TAU - q, y - u * 0.012 * smooth(0.3, 0.8, v)]; }, lift: (u, v) => 0.0035 + 0.0085 * Math.sin(Math.min(1, u * 1.1 + 0.12) * Math.PI) ** 0.8 * smooth(0, 0.16, v) });
    // Flaps of the side pockets.
    lay(cut, c, { slot: 'coat', nu: 7, nv: 4, line: (u, v) => { const a = lerp(0.72, 1.3, u); return [s > 0 ? a : TAU - a, 0.962 + v * 0.046 + 0.006 * u]; }, lift: (u, v) => 0.006 * rim(u, v, 0.1, 0.2) + 0.001 });
  }
  // Breast pocket on his left, with the edge of a white handkerchief.
  lay(cut, c, { slot: 'coat', nu: 6, nv: 2, line: (u, v) => [TAU - lerp(0.6, 0.98, u), 1.262 + v * 0.021 + u * 0.01], lift: (u, v) => 0.0045 * rim(u, v, 0.12, 0.3) + 0.001 }); lay(cut, c, { slot: 'shirt', nu: 6, nv: 2, line: (u, v) => [TAU - lerp(0.63, 0.95, u), 1.28 + v * 0.016 + u * 0.01], lift: (u, v) => 0.0035 * rim(u, v, 0.12, 0.3) + 0.0012 });
  button(cut, c, -0.03, BUTTON, 0.0085, 'glass', 0.008); button(cut, c, -0.1, 0.985, 0.0085, 'glass', 0.004);
  // Collar of the jacket, lower than that of the shirt.
  const col = curve([[0, 0.0725], [0.3, 0.077], [0.55, 0.088], [1, 0.116]]), colY = curve([[0, 1.446], [0.25, 1.478], [0.42, 1.486], [0.6, 1.476], [1, 1.428]]);
  cut.grid({ nu: 36, nv: 10, slot: SLOT.coat, from: (p) => [0, p[1] - 0.02, 0.02], skin: onNeck(1.43, 1.51, 0.3), at: (u, v) => { const a = lerp(0.86, TAU - 0.86, u), b = 0.5 - 0.5 * Math.cos(a), r = col(v) * k; return [Math.sin(a) * r * 1.03, (colY(v) - 0.034 * (1 - b) * smooth(0.3, 1, v) - 0.012 * (1 - b)) * k, -Math.cos(a) * r * 0.95 + 0.012 + 0.008 * b]; } });
  for (const [side, s] of SIDES) {
    sleeve(cut, fr, side, s, { slot: 'coat', r: [0.064, 0.058, 0.0495, 0.047, 0.0395], past: 0.004, folds: 1, seed: s * 3 + 27, rib: { long: 0.019, r: 0.0325, slot: 'shirt' }, nu: 24, nv: 38 }); driverHand(cut, fr, side, s);
    leg(cut, fr, side, s, { slot: 'legs', r: [0.084, 0.079, 0.063, 0.058, 0.056], hem: 0.1 * k, folds: 0.8, stack: 0.3, crease: 0.0045, seed: 31 + s, nu: 24, nv: 34 });
    shoe(cut, fr, side, s, { slot: 'shoe', sole: 'sole', long: 0.286, wide: 0.0445, heel: 0.025, toe: 0.009, box: 0.034, top: 0.083, collar: 0.04, laces: true });
  }
  // A watch on his left wrist.
  { const w = fr.at.handL, y = unit(sub(w, fr.at.elbowL)), x = unit(cross(y, [0, 0, 1])), z = cross(x, y), m = add(w, y, 0.013), turn = (a: number, r: number, out = 0): V3 => add(add(add(m, x, Math.cos(a) * r * 0.75), z, Math.sin(a) * r * 1.06), y, out), on: Weights = [[B.handL, 0.5], [B.foreL, 0.5]];
    cut.grid({ nu: 40, nv: 4, loop: true, slot: SLOT.bag, skin: () => on, from: m, at: (u, v) => turn(u * TAU, 0.0272 + 0.0016 * Math.sin(v * Math.PI), (v - 0.5) * 0.017) });
    const out = unit(sub(turn(WATCH, 1), m)), c0 = add(turn(WATCH, 0.0272), out, 0.001), e = unit(cross(y, out)); cut.grid({ nu: 22, nv: 5, loop: true, slot: SLOT.metal, skin: () => on, from: add(c0, out, -0.02), at: (u, v) => { const a = u * TAU, r = [0.0165, 0.018, 0.018, 0.0162, 0.0145, 0][Math.round(v * 5)] ?? 0, h = [-0.002, 0.001, 0.005, 0.0066, 0.0058, 0.0058][Math.round(v * 5)] ?? 0.006; return add(add(add(c0, e, Math.cos(a) * r), y, Math.sin(a) * r), out, h); } });
    cut.grid({ nu: 18, nv: 1, loop: true, slot: SLOT.shirt, calm: true, skin: () => on, from: add(c0, out, -0.02), at: (u, v) => { const a = u * TAU, r = 0.0142 * (1 - v); return add(add(add(c0, e, Math.cos(a) * r), y, Math.sin(a) * r), out, 0.0062); } }); }
}
/** Where the face of the watch is, round the wrist: on its back. */
const WATCH = 0;
