import { clamp, lerp, smooth } from '../core/math';
import { B, PANELS, PIECES, panel, type Bone, type Frame3 } from './bones';
import { add, bump, cross, curve, dot, fbm, fold, len, limb, mix, mul, noise, rows, sub, tailor, unit, type Cut, type Ring, type V3, type Weights } from './geo';
import { SLOT, type Slot } from './look';

/** Tailoring: sleeves, legs, coats, shoes and hands, cut to a frame. Sizes are for somebody of 1.75 m and grow with the person. */
export type Side = 'L' | 'R';
export const SIDES: readonly (readonly [Side, 1 | -1])[] = [['L', -1], ['R', 1]];
const TAU = Math.PI * 2, bone = (n: string, s: Side) => B[n.replace('*', s) as Bone], joint = (f: Frame3, n: string, s: Side) => f.at[n.replace('*', s) as Bone];
/** Angle from the front, -PI..PI. */
const around = (a: number) => { const t = ((a % TAU) + TAU) % TAU; return t > Math.PI ? t - TAU : t; };

/** Body weights by height and by how far out a point is. */
export function trunk(fr: Frame3) {
  const k = fr.tall / 1.75;
  return (p: V3): Weights => {
    const y = p[1] / k, sp = smooth(0.98, 1.1, y), ch = smooth(1.12, 1.27, y), nk = smooth(1.45, 1.53, y) * 0.7, x = Math.abs(p[0]), cl = smooth(1.3, 1.4, y) * smooth(0.05, 0.13, x / k) * 0.75 * (1 - nk), c = p[0] < 0 ? B.clavL : B.clavR;
    return [[B.pelvis, 1 - sp], [B.spine, sp * (1 - ch)], [B.chest, ch * (1 - cl) * (1 - nk)], [c, ch * cl * (1 - nk)], [B.neck, ch * nk]];
  };
}

export interface SleeveCut {
  slot: Slot;
  /** Radius at the shoulder, the upper arm, above the elbow, below it and at the cuff. */
  r: [number, number, number, number, number];
  /** Cloth past the wrist, metres. */
  past?: number; folds: number; seed: number;
  /** Down-filled rings: distance between seams and depth. */
  rings?: [number, number]; rib?: { long: number; r: number; slot: Slot }; group?: number; nu?: number; nv?: number;
}
export function sleeve(cut: Cut, fr: Frame3, side: Side, s: 1 | -1, o: SleeveCut) {
  const k = fr.tall / 1.75, sh = joint(fr, 'arm*', side), el = joint(fr, 'elbow*', side), wr = joint(fr, 'hand*', side), dir = unit(sub(wr, el)), end = add(wr, dir, (o.past ?? 0.01) - (o.rib ? o.rib.long : 0));
  const l0 = 0.05 * k, r = o.r.map((q) => q * k), path: V3[] = [add(sh, [-s * l0, -0.002 * k, 0.002]), add(sh, [-s * 0.004, -0.016 * k, 0]), add(mix(sh, el, 0.5), [s * 0.002, -0.004, 0.004]), el, end], sEl = l0 + fr.upper;
  const len0 = limb(path, () => 0.01).total, width = curve([[0, r[0] * 0.9], [l0, r[0]], [l0 + 0.13 * k, r[1]], [sEl - 0.05, r[2]], [sEl + 0.06, r[3]], [len0, r[4]]]), F = cut.folds * o.folds;
  const shape = (q: number, a: number) => {
    let d = width(q); const t = around(a), inner = 0.5 + 0.5 * Math.cos(t), e = (q - sEl) / 0.085, near = Math.exp(-e * e);
    d += F * 0.0058 * near * (0.25 + 0.75 * inner) * fold(((q - sEl) / 0.047) * TAU + 1.1 * Math.sin(t * 2 + o.seed) + 1.6 * noise(t * 1.3, q * 14, o.seed));
    d += F * 0.004 * near * smooth(0.2, 0.9, -Math.cos(t));                                   // the point of the elbow
    d += F * 0.0034 * fold(t * 2 + q * 24 * s + 2.4 * noise(t, q * 7, o.seed + 3)) * smooth(l0, l0 + 0.08, q) * (1 - near) * (0.45 + 0.55 * noise(q * 9, t * 0.8, o.seed + 8));
    if (!o.rib) d += F * 0.0042 * smooth(len0 - 0.12, len0 - 0.02, q) * fold(((len0 - q) / 0.05) * TAU + 1.5 * Math.sin(t + o.seed) + noise(t, q * 9, o.seed)) * smooth(len0, len0 - 0.018, q);
    if (o.rings) { const w = Math.abs(Math.sin((q / o.rings[0]) * Math.PI + 0.4 * noise(t * 1.2, q * 5, o.seed))); d += o.rings[1] * (Math.pow(w, 0.55) - 0.75) * smooth(0.01, 0.08, q); }
    return d;
  };
  const tube = limb(path, shape), at = rows(tube.total, o.rings ? [] : [[sEl, 0.09, 2.2], [len0, 0.07, 1]]);
  const weights = (q: number): Weights => { const t = (q - sEl) / (0.075 * k), a = smooth(-1, 0, t), b = smooth(0, 1, t), c = 1 - smooth(l0 - 0.035, l0 + 0.055, q); return [[bone('clav*', side), c], [bone('arm*', side), (1 - a) * (1 - c)], [bone('elbow*', side), (a - b) * (1 - c)], [bone('fore*', side), b * (1 - c)]]; };
  const nu = o.nu ?? 22, nv = o.nv ?? (o.rings ? 44 : 34);
  cut.grid({ nu, nv, loop: true, slot: SLOT[o.slot], group: o.group, at: (u, v) => tube.at(u * TAU, at(v)), skin: (_, __, v) => weights(at(v)), uv: o.rings ? (u, v) => [u * 0.5, at(v) / o.rings![0]] : undefined });
  // The hem turns in, so nobody looks into a paper tube.
  const w0 = width(len0); if (cut.fine > 0.4) cut.grid({ nu, nv: 2, loop: true, slot: SLOT[o.rib ? o.rib.slot : o.slot], group: o.group, at: (u, v) => tube.at(u * TAU, tube.total - v * 0.03, -0.004 - v * 0.004 + shape(tube.total, u * TAU) - shape(tube.total - v * 0.03, u * TAU)), ao: (_, __, v) => 0.6 - v * 0.4, skin: () => weights(tube.total) });
  if (o.rib) { const rr = o.rib.r * k, cuff = limb([end, add(end, dir, o.rib.long)], (q) => lerp(Math.min(w0, rr * 1.25), rr, smooth(0, 0.012, q)) - 0.002 * smooth(o.rib!.long - 0.006, o.rib!.long, q)); cut.grid({ nu: 18, nv: 5, loop: true, slot: SLOT[o.rib.slot], group: o.group, at: (u, v) => cuff.at(u * TAU, v * o.rib!.long), skin: () => [[bone('fore*', side), 1]] }); }
}

export interface LegCut { slot: Slot; /** Radius at the hip, mid thigh, knee, calf, hem. */ r: [number, number, number, number, number]; /** Height of the hem. */ hem: number; folds: number; /** Folds that pile up on the shoe. */ stack?: number; seed: number; nu?: number; nv?: number; crease?: number; ao?: number }
export function leg(cut: Cut, fr: Frame3, side: Side, s: 1 | -1, o: LegCut) {
  const k = fr.tall / 1.75, hip = joint(fr, 'thigh*', side), kn = joint(fr, 'knee*', side), an = joint(fr, 'foot*', side), r = o.r.map((q) => q * k), top = add(hip, [0, 0.03, 0]), path: V3[] = [top, add(mix(hip, kn, 0.5), [s * 0.006, 0, -0.012]), kn, add(mix(kn, an, 0.42), [s * 0.004, 0, 0.012]), [an[0], o.hem, an[2] - 0.004]], total = limb(path, () => 0.01).total, sKn = 0.03 + fr.thigh, F = cut.folds * o.folds;
  const width = curve([[0, r[0]], [sKn * 0.5, r[1]], [sKn, r[2]], [sKn + 0.15 * k, r[3]], [total, r[4]]]);
  const shape = (q: number, a: number) => {
    const t = around(a), e = (q - sKn) / 0.09, near = Math.exp(-e * e), back = 0.5 - 0.5 * Math.cos(t), end = total - q; let d = width(q);
    d *= 1 + (0.045 * Math.cos(t) * smooth(0.05, 0.2, q) * smooth(sKn, sKn * 0.6, q) - 0.05 * Math.cos(t) * bump(q, sKn + 0.13 * k, 0.09 * k)); // thigh forward, calf back
    d += F * 0.0055 * near * (0.3 + 0.7 * back) * fold((e * 0.09 / 0.05) * TAU + 1.3 * Math.sin(t * 2 + o.seed) + 1.4 * noise(t, q * 12, o.seed));
    d += F * 0.0042 * fold(t * 2 - q * 15 * s + 3 * noise(t * 0.8, q * 4, o.seed + 5)) * smooth(0, 0.1, q) * (0.5 + 0.5 * noise(q * 6, t, o.seed + 2)) * (1 - near * 0.6);
    d += F * 0.006 * bump(q, 0.05, 0.1) * fold(t * 3 + q * 40) * smooth(-0.2, 0.7, Math.cos(t));
    if (o.stack) d += cut.folds * 0.011 * o.stack * smooth(0.17, 0.03, end) * fold((end / 0.058) * TAU + 1.4 * Math.sin(t + o.seed) + 1.2 * noise(t * 1.2, end * 10, o.seed)) * smooth(0, 0.015, end) + 0.01 * o.stack * smooth(0.1, 0, end);
    if (o.crease) d += o.crease * (bump(t, 0, 0.16) + bump(Math.abs(t), Math.PI, 0.16)) * smooth(0.08, 0.25, q);
    return d;
  };
  const tube = limb(path, shape), at = rows(total, [[sKn, 0.09, 1.7], ...(o.stack ? [[total, 0.12, 2.4] as const] : [])]), hipX = B.pelvis;
  const weights = (q: number, a: number): Weights => { const t = (q - sKn) / (0.085 * k), x = smooth(-1, 0, t), y = smooth(0, 1, t), h = (1 - smooth(-0.02, 0.13, q)) * (0.55 + 0.35 * smooth(0.6, -0.6, Math.cos(a))), foot = 0; void foot; return [[hipX, h], [bone('thigh*', side), (1 - x) * (1 - h)], [bone('knee*', side), (x - y) * (1 - h)], [bone('shin*', side), y * (1 - h)]]; };
  const nu = o.nu ?? 22, nv = o.nv ?? 34;
  cut.grid({ nu, nv, loop: true, slot: SLOT[o.slot], at: (u, v) => tube.at(u * TAU, at(v)), skin: (_, u, v) => weights(at(v), u * TAU), ao: () => o.ao ?? 1 });
  if (r[4] > 0.05 && cut.fine > 0.4) cut.grid({ nu, nv: 2, loop: true, slot: SLOT[o.slot], at: (u, v) => tube.at(u * TAU, total - v * 0.05, -0.004 + shape(total, u * TAU) - shape(total - v * 0.05, u * TAU)), ao: (_, __, v) => 0.5 - v * 0.4, skin: () => [[bone('shin*', side), 1]] });
}
/** The seat of the trousers, from the waist into both legs. */
export function seat(cut: Cut, fr: Frame3, slot: Slot, w: number, d: number, from = 0.83, to = 1.03) {
  const k = fr.tall / 1.75, f = tailor([{ y: from * k, w: w * 0.86 * k, f: d * 0.8 * k, b: d * 0.95 * k, z: 0.006 }, { y: (from + 0.05) * k, w: w * k, f: d * k, b: d * 1.16 * k, z: 0.006 }, { y: to * k, w: w * 0.9 * k, f: d * 0.96 * k, b: d * k, z: 0.008 }]);
  cut.grid({ nu: 26, nv: 7, loop: true, slot: SLOT[slot], at: (u, v) => f(u * TAU, lerp(from, to, v) * k), skin: () => [[B.pelvis, 1]] });
}

// ---- things that hang from the waist ----

export interface Hang { /** Heights of the top and the hem, for 1.75 m. */ top: number; hem: number; /** Where the joints of every strip are, top to hem. */ joints: V3[][]; /** Open at the front: both edges move on their own. */ open: boolean }
export function hang(fr: Frame3, body: (a: number, y: number) => V3, top: number, hem: number, open = true): Hang {
  const k = fr.tall / 1.75, joints: V3[][] = []; for (let s = 0; s < PANELS; s++) { const j: V3[] = []; for (let i = 0; i <= PIECES; i++) j.push(body(((s + 0.5) / PANELS) * TAU, lerp(top, hem, i / PIECES) * k)); joints.push(j); } return { top: top * k, hem: hem * k, joints, open };
}
/** Weights of cloth on the strips: between two strips round the body, from piece to piece on the way down. */
export function hung(h: Hang, above: (p: V3) => Weights, soft = 0.05) {
  return (p: V3, a: number): Weights => {
    const y = p[1], free = smooth(h.top + soft, h.top - soft, y); if (free <= 0) return above(p);
    const around1 = (a / TAU) * PANELS - 0.5, q = h.open ? clamp(a < -0.8 ? around1 + PANELS : around1, 0, PANELS - 1.001) : (((around1 % PANELS) + PANELS) % PANELS), s0 = Math.floor(q), f = smooth(0, 1, q - s0), t = clamp(((h.top - y) / (h.top - h.hem)) * PIECES, 0, PIECES - 0.001), out: Weights = free < 1 ? above(p).map(([b, w]) => [b, w * (1 - free)] as [number, number]) : [];
    const i = Math.min(PIECES - 1, Math.floor(t)), r = t - i, up = i > 0 ? smooth(0.32, 0, r) * 0.5 : 0, down = i < PIECES - 1 ? smooth(0.68, 1, r) * 0.5 : 0;
    for (const [s, w] of [[s0, 1 - f], [s0 + 1, f]] as const) { out.push([panel(s, i), free * w * (1 - up - down)]); if (up > 0) out.push([panel(s, i - 1), free * w * up]); if (down > 0) out.push([panel(s, i + 1), free * w * down]); }
    return out;
  };
}

export interface CoatCut {
  rings: Ring[]; slot: Slot; lining?: Slot; hang?: Hang; group?: number;
  /** Half the gap at the front, metres, by height: more than 0 is open, less than 0 laps over. The first is the side on top. */
  open(y: number): [number, number];
  /** Pushes the cloth in and out. */
  push?(a: number, y: number): number;
  from: number; to: number; nu?: number; nv?: number; dense?: [number, number, number][]; uv?: (u: number, v: number, p: V3) => [number, number]; thick?: number;
}
/** A garment round the body that may be open at the front. Returns its surface, so that lapels and belts can lie on it. */
export function coat(cut: Cut, fr: Frame3, o: CoatCut) {
  const k = fr.tall / 1.75, base = tailor(o.rings.map((r) => ({ ...r, y: r.y * k, x: (r.x ?? 0) * k, z: (r.z ?? 0) * k, w: r.w * k, f: r.f * k, b: r.b * k }))), body = trunk(fr), soft = o.hang ? hung(o.hang, body) : (p: V3) => body(p), W = curve([...o.rings].sort((a, b) => a.y - b.y).map((r) => [r.y * k, r.w * k] as const));
  const at = (a: number, y: number, out = 0): V3 => base(a, y, out + (o.push ? o.push(around(a), y) : 0));
  /** The angle at which the front edge lies, for half a gap of g metres. */
  const edge = (y: number, g: number) => Math.sign(g) * Math.asin(clamp(Math.abs(g) / W(y), 0, 0.95));
  const span = (o.to - o.from) * k, place = rows(span, (o.dense ?? []).map(([y, w, g]) => [(o.to - y) * k, w * k, g] as const)), Y = (v: number) => o.to * k - place(v), angle = (u: number, y: number) => { const [r, l] = o.open(y / k); return lerp(edge(y, r), TAU - edge(y, l), u); };
  // The side on top stands off a little.
  const lap = (a: number, y: number) => { const [r, l] = o.open(y / k), t = Math.min(a, 1.2); return r + l < 0 ? 0.007 * smooth(0.55, 0.05, t) * smooth(0, 0.02, -(r + l)) : 0; };
  const nu = o.nu ?? 56, nv = o.nv ?? 46, skin = (p: V3, u: number, v: number) => soft(p, angle(u, Y(v)));
  cut.grid({ nu, nv, slot: SLOT[o.slot], group: o.group, from: (p) => [0, p[1], 0], at: (u, v) => { const y = Y(v), a = angle(u, y); return at(a, y, lap(a, y)); }, skin, uv: o.uv });
  const thick = (o.thick ?? 0.006) * k;
  // The inside, and a strip that closes the edges and the hem.
  if (o.lining && cut.fine > 0.4) {
    cut.grid({ nu: nu / 2, nv: nv / 2, slot: SLOT[o.lining], group: o.group, from: (p) => [p[0] * 4, p[1], p[2] * 4], at: (u, v) => { const y = Y(v), a = angle(u, y); return at(a, y, lap(a, y) - thick); }, skin, ao: () => 0.55 });
    for (const e of [0, 1]) cut.grid({ nu: 1, nv, slot: SLOT[o.slot], group: o.group, from: (p) => [e ? 1 : -1, p[1], p[2] + 0.02], at: (u, v) => { const y = Y(v), a = angle(e, y); return at(a, y, lap(a, y) - thick * u); }, skin: (p, _, v) => skin(p, e, v) });
    cut.grid({ nu, nv: 1, slot: SLOT[o.slot], group: o.group, from: (p) => add(p, [0, 1, 0]), at: (u, v) => { const y = Y(1), a = angle(u, y); return at(a, y, lap(a, y) - thick * v); }, skin: (p, u) => skin(p, u, 1) });
  }
  return { at, edge, skin: (p: V3, a: number) => soft(p, a), k };
}
export type Coat = ReturnType<typeof coat>;

/** A flat piece that lies on a garment: lapels, pockets, belts, plackets. `line` gives the angle and height for 0..1 along and across. */
export function lay(cut: Cut, c: Coat, o: { slot: Slot; nu: number; nv: number; line(u: number, v: number): [number, number]; lift(u: number, v: number): number; group?: number; ao?: (p: V3, u: number, v: number) => number }) {
  cut.grid({ nu: o.nu, nv: o.nv, slot: SLOT[o.slot], group: o.group, from: (p) => [0, p[1], 0], ao: o.ao, at: (u, v) => { const [a, y] = o.line(u, v); return c.at(a, y * c.k, o.lift(u, v)); }, skin: (p, u, v) => c.skin(p, o.line(u, v)[0]) });
}
/** Edges that turn down to the cloth beneath: 0 at the rim, 1 inside. */
export const rim = (u: number, v: number, eu: number, ev: number) => Math.min(1, Math.min(u, 1 - u) / eu, Math.min(v, 1 - v) / ev);

/** Small round things sewn on. */
export function button(cut: Cut, c: Coat, a: number, y: number, r: number, slot: Slot = 'metal', out = 0.006) {
  const p = c.at(a, y * c.k, out), q = c.at(a, y * c.k, out + 0.01), n = unit(sub(q, p)), x = unit(cross([0, 1, 0], n)), z = cross(n, x), w = c.skin(p, a); cut.grid({ nu: 9, nv: 3, loop: true, slot: SLOT[slot], from: add(p, n, -0.05), skin: () => w, at: (u, v) => { const t = u * TAU, e = [0, 0.7, 1, 1][Math.round(v * 3)] ?? 1, h = [0.0035, 0.0038, 0.002, -0.002][Math.round(v * 3)] ?? 0; return add(add(add(p, x, Math.cos(t) * r * e), z, Math.sin(t) * r * e), n, h); } });
}

// ---- shoes ----

export interface ShoeCut {
  slot: Slot; sole: Slot; /** Sizes for a foot of 26 cm. */ long: number; wide: number; heel: number; toe: number; /** How high the front of the shoe is over the toes. */ box: number; top: number; collar: number; laces?: boolean; chunk?: number; shaft?: { to: number; r: number; ankle: number };
}
export function shoe(cut: Cut, fr: Frame3, side: Side, s: 1 | -1, o: ShoeCut) {
  const k = fr.tall / 1.75, an = joint(fr, 'foot*', side), foot = bone('foot*', side), toe = bone('toe*', side), ball = joint(fr, 'toe*', side)[2], L = o.long * k, back = 0.068 * k, front = L - back, W = o.wide * k;
  const skin = (p: V3): Weights => { const t = smooth(ball + 0.03, ball - 0.028, p[2]); return [[toe, t], [foot, 1 - t]]; };
  /** The outline of the sole, a little turned inwards like a real last. */
  const print = (a: number, grow: number, fr2 = front, bk = back, w = W): V3 => { const c = Math.cos(a), si = Math.sin(a), z = c > 0 ? c * (fr2 + grow) : c * (bk + grow), t = clamp((z + back) / L, 0, 1), wide = curve([[0, 0.72], [0.18, 0.8], [0.42, 0.8], [0.68, 1.0], [0.86, 0.9], [1, 0.62]])(t), curl = -s * 0.012 * k * smooth(0.45, 1, t); return [an[0] + Math.sign(si) * Math.pow(Math.abs(si), 0.84) * (w * wide + grow) + curl, 0, an[2] - z]; };
  const lift = (z: number) => { const t = clamp((an[2] - z + back) / L, 0, 1); return lerp(o.heel, o.toe, smooth(0.16, 0.62, t)) * k; }, spring = (z: number) => 0.011 * k * smooth(0.72, 1, clamp((an[2] - z + back) / L, 0, 1)), ch = o.chunk ?? 0;
  cut.grid({ nu: 26, nv: 6, loop: true, slot: SLOT[o.sole], from: [an[0], 0.03, an[2] - front * 0.35], skin, at: (u, v) => { const a = u * TAU, grow = [-0.07, -0.004, 0.003 + ch * 0.4, 0.004 + ch, 0.003 + ch * 0.7, 0.001][Math.round(v * 6)] ?? 0.0, q = print(a, grow * (v === 0 ? 1 : k)), h = [0, 0, 0.18, 0.5, 0.8, 1, 1][Math.round(v * 6)]; return [q[0], h * lift(q[2]) + spring(q[2]) * (1 - h * 0.4) + 0.001, q[2]]; } });
  // The upper: outlines that shrink and move back on their way up to the ankle.
  const h0 = o.top * k, open = o.collar * k, fr3 = curve([[0, front], [0.22, front * 1.0], [0.42, front * 0.93], [0.6, front * 0.72], [0.78, front * 0.47], [1, open * 1.12]]), bk3 = curve([[0, back], [0.35, back * 1.03], [1, open * 1.0]]), w3 = curve([[0, W], [0.25, W * 1.01], [0.55, W * 0.88], [1, open * 0.93]]);
  const upper = (u: number, v: number): V3 => {
    const a = u * TAU, q = print(a, 0, fr3(v), bk3(v), w3(v)), t = clamp((an[2] - q[2] + back) / L, 0, 1), blend = smooth(0.62, 1, v), y0 = lift(q[2]) + spring(q[2]) * 0.6, toeY = y0 + o.box * k, y = lerp(y0, Math.max(h0, 0), v) + (Math.min(1, v / 0.42) * (toeY - y0) - Math.min(1, v / 0.42) * (lerp(y0, h0, Math.min(v, 0.42)) - y0)) * smooth(0.55, 0.9, t) * smooth(0.75, 0.42, v);
    const seam = 0.0016 * k * (smooth(0.67, 0.68, t) - smooth(0.70, 0.71, t)) * smooth(0.05, 0.2, v), bend = cut.folds * 0.0016 * k * bump(t, 0.6, 0.06) * Math.sin(t * 190); return [lerp(q[0], an[0] + (q[0] - an[0]), blend), y + (seam + bend) * smooth(0.2, 0.5, v), q[2]];
  };
  cut.grid({ nu: 26, nv: 14, loop: true, slot: SLOT[o.slot], from: [an[0], 0.04, an[2] - front * 0.25], skin, at: upper });
  if (!o.shaft) cut.grid({ nu: 18, nv: 2, loop: true, slot: SLOT.sole, from: (p) => add(p, sub(p, [an[0], p[1], an[2]])), skin: () => [[foot, 1]], ao: (_, __, v) => 0.5 - v * 0.4, at: (u, v) => { const p = upper(u, 1), c: V3 = [an[0], p[1], an[2] - 0.004]; return add(mix(p, c, 0.08 + v * 0.16), [0, 0.004 - v * 0.03, 0]); } });
  if (o.laces && cut.fine > 0.75) for (let i = 0; i < 6; i++) {
    const v = lerp(0.5, 0.92, i / 5), m = upper(0, v), g = lerp(0.021, 0.017, i / 5) * k, y1 = upper(0.045, v), n = unit(cross(sub(upper(0.03, v), upper(-0.03 + 1, v)), sub(upper(0, v + 0.03), upper(0, v - 0.03)))), N = n[1] < 0 ? mul(n, -1) : n, drop = Math.max(0, m[1] - y1[1]);
    const lace = limb([add([m[0] - g, m[1] - drop * 0.7, m[2] + 0.002], N, 0), add(m, N, 0.0035), add([m[0] + g, m[1] - drop * 0.7, m[2] - 0.002], N, 0)], () => 0.0026 * k, N); cut.grid({ nu: 5, nv: 5, loop: true, slot: SLOT.lace, at: (u, q) => lace.at(u * TAU, q * lace.total), skin });
  }
  if (o.shaft) {
    const kn = joint(fr, 'knee*', side), top = o.shaft.to * k, foot0: V3 = [an[0], h0 * 0.72, an[2] - 0.004], tube = limb([foot0, [an[0], h0 + 0.03, an[2]], [lerp(an[0], kn[0], 0.5), lerp(h0, top, 0.6), an[2] + 0.004], [lerp(an[0], kn[0], 0.9), top, lerp(an[2], kn[2], 0.7)]], (q, a) => { const t = q / (top - foot0[1]), c = Math.cos(a); return lerp(o.shaft!.ankle, o.shaft!.r, smooth(0.12, 0.72, t)) * k * (1 - 0.07 * c * bump(t, 0.7, 0.3)) + cut.folds * 0.003 * smooth(0.5, 0.1, t) * fold(t * 26 + 1.2 * Math.sin(a + s)) * k; });
    const shin = bone('shin*', side); cut.grid({ nu: 20, nv: 18, loop: true, slot: SLOT[o.slot], at: (u, v) => tube.at(u * TAU, v * tube.total), skin: (p) => { const t = smooth(an[1] - 0.01, an[1] + 0.075, p[1]); return [[shin, t], [foot, 1 - t]]; } });
    cut.grid({ nu: 16, nv: 1, loop: true, slot: SLOT.sole, at: (u, v) => tube.at(u * TAU, tube.total - v * 0.05, -0.004), ao: () => 0.3, skin: () => [[shin, 1]] });
  }
}

// ---- hands ----

/** A relaxed hand. Glove or skin. `x` runs towards the thumb, `y` along the fingers, `z` out of the palm. */
export function hand(cut: Cut, fr: Frame3, side: Side, s: 1 | -1, slot: Slot = 'skin') {
  const g = fr.hand * (fr.tall / 1.75) * 1.02, w = joint(fr, 'hand*', side), el = joint(fr, 'elbow*', side), Y = unit(sub(w, el)), X = unit(sub([0, 0, -1], mul(Y, dot([0, 0, -1], Y)))), Z: V3 = mul(unit(cross(X, Y)), 1), pz = dot(Z, [-s, 0, 0]) > 0 ? Z : mul(Z, -1);
  const to = (x: number, y: number, z: number): V3 => add(add(add(w, X, x * g), Y, y * g), pz, z * g), H = bone('hand*', side), uv = (): [number, number] => [0.4, 0], far = cut.fine < 0.75;
  const wide = curve([[-0.03, 0.026], [0, 0.0255], [0.03, 0.033], [0.062, 0.0405], [0.088, 0.0405], [0.1, 0.034]]), deep = curve([[-0.03, 0.02], [0, 0.0185], [0.03, 0.019], [0.07, 0.0145], [0.1, 0.009]]);
  cut.grid({ nu: 16, nv: 9, loop: true, slot: SLOT[slot], uv, skin: (_, __, v) => { const t = smooth(0.02, 0.3, v); return [[H, t], [bone('fore*', side), 1 - t]]; }, at: (u, v) => { const a = u * TAU, y = -0.03 + v * 0.13, c = Math.cos(a), si = Math.sin(a), d = deep(y), ball = 0.011 * bump(y, 0.03, 0.026) * Math.max(0, si) * Math.max(0, c * 0.7 + 0.3); return to(c * wide(y) + 0.003 * smooth(0.02, 0.07, y), y - 0.008 * smooth(0.075, 0.1, y) * Math.abs(c - 0.25), si * d + ball + 0.004 * smooth(0.05, 0.1, y)); } });
  // Fingers: [base x, base y, length, thickness, curl of the three joints].
  const four: [number, number, number, number, string][] = [[0.029, 0.09, 0.074, 0.0088, 'index'], [0.0095, 0.094, 0.082, 0.0091, 'rest'], [-0.0105, 0.091, 0.076, 0.0087, 'rest'], [-0.029, 0.082, 0.06, 0.0077, 'rest']];
  for (const [bx, by, L, r, name] of four) {
    const bend = [0.2, 0.32, 0.24], spreadX = (bx - 0.002) * 0.9; let a = 0.06, p: [number, number] = [by - 0.012, 0.004]; const pts: V3[] = [to(bx * 0.97, by - 0.022, 0.003)];
    const seg = [0.012 + L * 0.46, L * 0.29, L * 0.25]; pts.push(to(bx, p[0], p[1])); seg.forEach((q, i) => { a += bend[i] * (name === 'index' ? 0.75 : 1); p = [p[0] + Math.cos(a) * q, p[1] + Math.sin(a) * q]; pts.push(to(bx + (spreadX * (p[0] - by)) / 0.5 * 0.55, p[0], p[1])); });
    const tube = limb(pts, (q) => { const t = q / T; return g * (r * (1 - 0.2 * t) * Math.sqrt(clamp((1 - t) * 9, 0, 1)) + 0.0007 * bump(t, 0.52, 0.05) + 0.0006 * bump(t, 0.78, 0.04)); }, X), T = tube.total; const b1 = bone(`${name}*1`, side), b2 = bone(`${name}*2`, side);
    cut.grid({ nu: far ? 10 : 8, nv: far ? 8 : 11, loop: true, slot: SLOT[slot], uv, at: (u, v) => tube.at(u * TAU, T * (1 - (1 - v) ** 1.35)), ao: (_, __, v) => 0.75 + 0.25 * smooth(0, 0.4, v), skin: (_, __, v) => { const t = 1 - (1 - v) ** 1.35, x = smooth(0.06, 0.24, t), y = smooth(0.42, 0.6, t); return [[H, 1 - x], [b1, x - y], [b2, y]]; } });
  }
  const th = limb([to(0.012, 0.014, 0.004), to(0.031, 0.038, 0.009), to(0.047, 0.064, 0.013), to(0.051, 0.091, 0.017), to(0.049, 0.108, 0.02)], (q) => { const t = q / TT; return g * (0.0128 - 0.0042 * smooth(0, 0.55, t)) * Math.sqrt(clamp((1 - t) * 8, 0, 1)); }, X), TT = th.total;
  cut.grid({ nu: 9, nv: 10, loop: true, slot: SLOT[slot], uv, at: (u, v) => th.at(u * TAU, TT * (1 - (1 - v) ** 1.35)), skin: (_, __, v) => { const t = 1 - (1 - v) ** 1.35, x = smooth(0.05, 0.4, t), y = smooth(0.55, 0.72, t); return [[H, 1 - x], [bone('thumb*1', side), x - y], [bone('thumb*2', side), y]]; } });
}
/** Where the joints of the fingers are, for the bones. */
export function fingers(fr: Frame3) {
  for (const [side, s] of SIDES) {
    const g = fr.hand * (fr.tall / 1.75) * 1.02, w = joint(fr, 'hand*', side), el = joint(fr, 'elbow*', side), Y = unit(sub(w, el)), X = unit(sub([0, 0, -1], mul(Y, dot([0, 0, -1], Y)))), Z = unit(cross(X, Y)), pz = dot(Z, [-s, 0, 0]) > 0 ? Z : mul(Z, -1), to = (x: number, y: number, z: number): V3 => add(add(add(w, X, x * g), Y, y * g), pz, z * g);
    const put = (n: string, p: V3) => { fr.at[n.replace('*', side) as Bone] = p; };
    put('thumb*1', to(0.018, 0.022, 0.006)); put('thumb*2', to(0.049, 0.072, 0.014)); put('index*1', to(0.029, 0.088, 0.004)); put('index*2', to(0.03, 0.124, 0.014)); put('rest*1', to(-0.009, 0.089, 0.004)); put('rest*2', to(-0.009, 0.127, 0.016));
  }
}

// ---- wool, straps ----

/** A thick soft loop round the neck: `mid` gives the middle of the roll for an angle. */
export function roll(cut: Cut, o: { slot: Slot; mid(a: number): V3; r(a: number): [number, number]; seed: number; skin(p: V3): Weights; group?: number; from?: number; to?: number; nu?: number; nv?: number; folds?: number }) {
  const a0 = o.from ?? 0, a1 = o.to ?? TAU, loop = a1 - a0 > 6.28;
  // Texture runs along the roll.
  cut.grid({ nu: o.nv ?? 14, nv: o.nu ?? 40, loop: true, slot: SLOT[o.slot], group: o.group, skin: o.skin, from: (p) => { const a = Math.atan2(p[0], -p[2]); return o.mid(a); }, at: (u, v) => { const a = lerp(a0, a1, v), c = o.mid(a), n = unit([Math.sin(a), 0, -Math.cos(a)]), t = u * TAU, [w, h] = o.r(a), f = 1 + cut.folds * (o.folds ?? 0.13) * fold(t * 2 + 3 * noise(Math.sin(a) * 2, Math.cos(a) * 2, o.seed)) + 0.12 * noise(Math.sin(a) * 3 + t * 0.3, Math.cos(a) * 3, o.seed + 4), e = loop ? 1 : Math.sqrt(clamp(Math.min(v, 1 - v) * 14, 0.02, 1)); return add(add(c, n, Math.cos(t) * w * f * e), [0, 1, 0], Math.sin(t) * h * f * e); } });
}
/** A strap or a band of a few millimetres along points, with the way out at each. */
export function strap(cut: Cut, pts: V3[], outs: V3[], wide: number, thick: number, slot: Slot, skin: (p: V3) => Weights, group = 0, nv = 26) {
  const line = limb(pts, () => 0), out = (s: number) => { const q = (s / line.total) * (outs.length - 1), i = Math.min(outs.length - 2, Math.floor(q)); return unit(mix(outs[i], outs[i + 1], q - i)); };
  cut.grid({ nu: 8, nv, loop: true, slot: SLOT[slot], group, skin, at: (u, v) => { const s = v * line.total, w = line.where(s), n = out(s), x = unit(cross(w.T, n)), a = u * TAU, sq = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), 0.5); return add(add(w.c, x, sq(Math.sin(a)) * wide * 0.5), n, (0.5 + sq(Math.cos(a)) * 0.5) * thick); } });
}
export { TAU, around, len, fbm, bone, joint };
