import { clamp, damp, lerp, smooth } from '../core/math';
import { B, BONES, PANELS, PIECES, SKIRT, panel, type Bone, type Frame3 } from './bones';
import { ankleOf, type Foot, type Gait, type Legs } from './gait';
import type { V3 } from './geo';
import type { Hang } from './wear';

/** One arm. It hangs from angles, or its hand is somewhere (`reach` 1) with the elbow and the hand turned a certain way. */
export interface Arm { swing: number; out: number; elbow: number; turn: number; wrist: number; reach: number; at: V3; /** Which way the elbow points. */ elbowTo: V3; /** Thumb side and fingers of the hand while it reaches. */ thumb: V3; along: V3; curl: V3 }
export interface Pose {
  /** Weight: the hips over one foot (-1 left, 1 right), and how low they are. */
  lean: number; sink: number;
  pitch: number; roll: number; twist: number; stoop: number; shrug: number; breath: number;
  /** Head against the chest, eyes against the head. */
  headYaw: number; headPitch: number; headRoll: number; eyeYaw: number; eyePitch: number; blink: number; smile: number; brow: number; jaw: number;
  L: Arm; R: Arm; phone: { on: number; at: V3; x: V3; y: V3 };
}
const arm = (): Arm => ({ swing: 0, out: 0.12, elbow: 0.25, turn: 0, wrist: 0, reach: 0, at: [0, 0, 0], elbowTo: [0, -1, 0], thumb: [0, 0, -1], along: [0, -1, 0], curl: [0.1, 0.15, 0.2] });
export const pose = (): Pose => ({ lean: 0, sink: 0, pitch: 0, roll: 0, twist: 0, stoop: 0, shrug: 0, breath: 0, headYaw: 0, headPitch: 0, headRoll: 0, eyeYaw: 0, eyePitch: 0, blink: 0, smile: 0, brow: 0, jaw: 0, L: arm(), R: arm(), phone: { on: 0, at: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0] } });

type M = Float64Array;
/** Rotation about x, then z, then y: nod, lean, turn. */
export function euler(o: M, i: number, x: number, y: number, z: number) {
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  o[i] = cy * cz; o[i + 1] = -cy * sz * cx + sy * sx; o[i + 2] = cy * sz * sx + sy * cx; o[i + 3] = sz; o[i + 4] = cz * cx; o[i + 5] = -cz * sx; o[i + 6] = -sy * cz; o[i + 7] = sy * sz * cx + cy * sx; o[i + 8] = -sy * sz * sx + cy * cx;
}
const T = new Float64Array(9), U = new Float64Array(9);
function times(o: M, oi: number, a: M, ai: number, b: M, bi: number) { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) T[r * 3 + c] = a[ai + r * 3] * b[bi + c] + a[ai + r * 3 + 1] * b[bi + 3 + c] + a[ai + r * 3 + 2] * b[bi + 6 + c]; for (let i = 0; i < 9; i++) o[oi + i] = T[i]; }
/** Rotation about any unit axis. */
function about(o: M, i: number, x: number, y: number, z: number, a: number) { const c = Math.cos(a), s = Math.sin(a), t = 1 - c; o[i] = t * x * x + c; o[i + 1] = t * x * y - s * z; o[i + 2] = t * x * z + s * y; o[i + 3] = t * x * y + s * z; o[i + 4] = t * y * y + c; o[i + 5] = t * y * z - s * x; o[i + 6] = t * x * z - s * y; o[i + 7] = t * y * z + s * x; o[i + 8] = t * z * z + c; }

/** Three directions at right angles: along d, towards h, and the third. */
function tripod(o: M, i: number, dx: number, dy: number, dz: number, hx: number, hy: number, hz: number) {
  let l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; const k = hx * dx + hy * dy + hz * dz; hx -= k * dx; hy -= k * dy; hz -= k * dz; l = Math.hypot(hx, hy, hz); if (l < 1e-5) { hx = dy; hy = -dx; hz = 0; l = Math.hypot(hx, hy, hz); if (l < 1e-5) { hx = 1; hy = 0; hz = 0; l = 1; } } hx /= l; hy /= l; hz /= l;
  o[i] = dx; o[i + 1] = dy; o[i + 2] = dz; o[i + 3] = hx; o[i + 4] = hy; o[i + 5] = hz; o[i + 6] = dy * hz - dz * hy; o[i + 7] = dz * hx - dx * hz; o[i + 8] = dx * hy - dy * hx;
}
/** The turn that brings one tripod onto another. */
function between(o: M, oi: number, rest: M, ri: number, now: M, ni: number) { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[oi + r * 3 + c] = now[ni + r] * rest[ri + c] + now[ni + 3 + r] * rest[ri + 3 + c] + now[ni + 6 + r] * rest[ri + 6 + c]; }

/** Everything about a figure that never changes: joints at rest and the tripods of its limbs. Shared by all of a kind. */
export class Bones {
  readonly at = new Float64Array(BONES * 3); readonly arms: Record<'L' | 'R', { up: M; fore: M; hand: M; curl: V3; thumb: V3 }>; readonly legs: Record<'L' | 'R', { thigh: M; shin: M }>; readonly skirt = new Float64Array(PANELS * PIECES * 9); readonly out = new Float64Array(PANELS * 2);
  constructor(readonly fr: Frame3, readonly hang: Hang | undefined, readonly thigh: number) {
    for (const n of Object.keys(B) as Bone[]) this.at.set(fr.at[n], B[n] * 3);
    const tri = (d: V3, h: V3) => { const m = new Float64Array(9); tripod(m, 0, ...d, ...h); return m; }, d = (a: Bone, b: Bone): V3 => [fr.at[b][0] - fr.at[a][0], fr.at[b][1] - fr.at[a][1], fr.at[b][2] - fr.at[a][2]];
    const one = (s: 'L' | 'R') => { const y = d(`elbow${s}`, `hand${s}`), hand = tri(y, [0, 0, -1]), sx = s === 'L' ? 1 : -1, z: V3 = [hand[6], hand[7], hand[8]], k = z[0] * sx > 0 ? 1 : -1; return { up: tri(d(`arm${s}`, `elbow${s}`), [0, 0, -1]), fore: tri(y, [0, 0, -1]), hand, curl: [hand[1] * z[2] * k - hand[2] * z[1] * k, hand[2] * z[0] * k - hand[0] * z[2] * k, hand[0] * z[1] * k - hand[1] * z[0] * k] as V3, thumb: [z[0] * k, z[1] * k, z[2] * k] as V3 }; };
    this.arms = { L: one('L'), R: one('R') }; const two = (s: 'L' | 'R') => ({ thigh: tri(d(`thigh${s}`, `knee${s}`), [0, 0, -1]), shin: tri(d(`knee${s}`, `foot${s}`), [0, 0, -1]) }); this.legs = { L: two('L'), R: two('R') };
    if (hang) for (let s = 0; s < PANELS; s++) { const j = hang.joints[s], a = ((s + 0.5) / PANELS) * Math.PI * 2; this.out[s * 2] = Math.sin(a); this.out[s * 2 + 1] = -Math.cos(a); for (let i = 0; i < PIECES; i++) { this.at.set(j[i], panel(s, i) * 3); tripod(this.skirt, (s * PIECES + i) * 9, j[i + 1][0] - j[i][0], j[i + 1][1] - j[i][1], j[i + 1][2] - j[i][2], Math.sin(a), 0, -Math.cos(a)); } }
  }
}

interface Chain { bones: number[]; rest: V3[]; p: Float64Array; q: Float64Array; stiff: number; drag: number; hold: number; keep: number }

/** One figure: solves where every bone is and lets cloth, hair and bags follow by their own weight. */
export class Body {
  readonly R = new Float64Array(BONES * 9); readonly P = new Float64Array(BONES * 3); protected size = new Float64Array(BONES).fill(1);
  private cloth = new Float64Array(PANELS * (PIECES + 1) * 3); private before = new Float64Array(PANELS * (PIECES + 1) * 3); private fresh = true; private chains: Chain[] = []; private high = 0; private hy = 0;
  constructor(readonly b: Bones, readonly scale: number, readonly kind: string) {
    const c = (names: Bone[], end: V3, hold: Bone, stiff: number, drag: number, keep = 0) => { const rest = names.map((n) => b.fr.at[n]); rest.push([rest[rest.length - 1][0] + end[0], rest[rest.length - 1][1] + end[1], rest[rest.length - 1][2] + end[2]]); this.chains.push({ bones: names.map((n) => B[n]), rest, p: new Float64Array(rest.length * 3), q: new Float64Array(rest.length * 3), stiff, drag, hold: B[hold], keep }); };
    if (kind === 'camel') { c(['scarf0', 'scarf1', 'scarf2'], [0, -0.12, 0], 'chest', 5, 1.6, 0.05); c(['hair0', 'hair1', 'hair2'], [0, -0.07, 0], 'head', 60, 4); c(['prop'], [-0.03, -0.12, 0], 'pelvis', 26, 2.5); }
    if (kind === 'satin') { c(['hair0', 'hair1', 'hair2'], [0, -0.09, -0.01], 'head', 9, 1.5, 0.03); c(['pack'], [0, -0.25, 0.09], 'chest', 90, 7); }
    if (kind === 'overcoat') c(['prop'], [0, -0.6, 0], 'handL', 0, 7);
  }

  protected follow(child: number, parent: number) { const { R, P } = this, a = this.b.at, s = this.scale, x = (a[child * 3] - a[parent * 3]) * s, y = (a[child * 3 + 1] - a[parent * 3 + 1]) * s, z = (a[child * 3 + 2] - a[parent * 3 + 2]) * s, r = parent * 9; P[child * 3] = P[parent * 3] + R[r] * x + R[r + 1] * y + R[r + 2] * z; P[child * 3 + 1] = P[parent * 3 + 1] + R[r + 3] * x + R[r + 4] * y + R[r + 5] * z; P[child * 3 + 2] = P[parent * 3 + 2] + R[r + 6] * x + R[r + 7] * y + R[r + 8] * z; }
  protected bend(child: number, parent: number, x: number, y: number, z: number) { this.follow(child, parent); euler(U, 0, x, y, z); times(this.R, child * 9, this.R, parent * 9, U, 0); }
  protected same(child: number, parent: number) { this.follow(child, parent); for (let i = 0; i < 9; i++) this.R[child * 9 + i] = this.R[parent * 9 + i]; }
  /** A joint bone half way between its neighbours. */
  protected half(j: number, a: number, b: number) { const R = this.R; for (let i = 0; i < 3; i++) this.P[j * 3 + i] = this.P[b * 3 + i]; const m = N1; for (let i = 0; i < 9; i++) m[i] = R[a * 9 + i] + R[b * 9 + i]; tripod(N2, 0, m[0], m[3], m[6], m[1], m[4], m[7]); for (let r = 0; r < 3; r++) { R[j * 9 + r * 3] = N2[r]; R[j * 9 + r * 3 + 1] = N2[3 + r]; R[j * 9 + r * 3 + 2] = N2[6 + r]; } }

  /** `x`, `z`, `yaw` is the body on the ground, `g` its feet. */
  solve(x: number, z: number, yaw: number, g: Gait, legs: Legs, p: Pose, style: { sway: number; swing: number; bounce: number }, dt: number) {
    const { R, P, b } = this, s = this.scale, go = g.go, TAU = Math.PI * 2, wave = (at: number, n = 1) => Math.cos(TAU * n * (g.phase - at)), c = Math.cos(yaw), si = Math.sin(yaw), at = b.at;
    // Hips: over the foot that carries, highest in the middle of a step, turned with the leg that goes forward, dropping on the free side.
    const sway = (-0.021 * wave(0.7) * go * style.sway + p.lean * 0.042) * s, long = (b.fr.thigh + b.fr.shin) * s, base = (g.L.down ? (g.R.down ? (g.L.y + g.R.y) / 2 : g.L.y) : g.R.down ? g.R.y : (g.L.y + g.R.y) / 2); this.high = this.fresh ? base : damp(this.high, base, 0.07, dt);
    const px = x + c * sway, pz = z - si * sway, list = (0.062 * wave(0.12) * go * style.sway + p.lean * 0.075), hipYaw = -0.085 * wave(0.39) * go * style.sway;
    let y = at[1] * s - (0.018 + 0.012 * go) * s + 0.013 * wave(0.19, 2) * go * style.bounce * s - p.sink * s; const hip = (at[1] - at[B.thighL * 3 + 1]) * s;
    // Never so high that a leg which is on the ground would have to stretch.
    for (const [f, side] of [[g.L, -1], [g.R, 1]] as const) { const a = ankleOf(f, legs), ox = px + c * side * b.fr.hipX * s, oz = pz - si * side * b.fr.hipX * s, d = Math.hypot(a[0] - ox, a[2] - oz), most = Math.sqrt(Math.max(0.04, (long * 0.998) ** 2 - d * d)) + a[1] - this.high + hip; const over = y - most; if (over > -0.024) y -= over > 0.024 ? over : ((over + 0.024) ** 2) / 0.096; }
    this.hy = this.fresh ? y : damp(this.hy, y, 0.014, dt); P[0] = px; P[1] = this.high + this.hy; P[2] = pz;
    euler(R, 0, -p.stoop * 0.25 - 0.03 * go, yaw + hipYaw, list);
    // Back: the shoulders turn against the hips and stay level.
    const counter = -hipYaw * 1.0 + 0.075 * wave(0.4) * go * style.swing, bend = -p.stoop * 0.5 + p.pitch * 0.5 - 0.02 * go;
    this.bend(B.spine, 0, bend * 0.5 + 0.012 * p.breath, counter * 0.4 + p.twist * 0.4, -list * 0.62 + p.roll * 0.5); this.bend(B.chest, B.spine, bend * 0.5 - 0.02 * p.breath, counter * 0.6 + p.twist * 0.6, -list * 0.5 + p.roll * 0.5 + 0.018 * wave(0.7) * go);
    const cy = counter + p.twist + hipYaw; this.bend(B.neck, B.chest, p.stoop * 0.35 + p.headPitch * 0.4 + 0.02 * go, p.headYaw * 0.42 - cy * 0.3, p.headRoll * 0.4); this.bend(B.head, B.neck, p.stoop * 0.45 - p.pitch * 0.5 + p.headPitch * 0.6 + 0.012 * wave(0.25, 2) * go, p.headYaw * 0.58 - cy * 0.25, p.headRoll * 0.6);
    // Face.
    for (const [q, ex] of [['L', 0], ['R', 0]] as const) { void ex; this.bend(B[`eye${q}`], B.head, p.eyePitch, p.eyeYaw, 0); this.bend(B[`lid${q}`], B.head, p.eyePitch * 0.55 - p.blink * 0.78 - p.smile * 0.05, 0, 0); }
    this.same(B.jaw, B.head); this.same(B.brow, B.head); const hr = B.head * 9; const slide = (bone: number, dx: number, dy: number, dz: number) => { for (let i = 0; i < 3; i++) P[bone * 3 + i] += (R[hr + i * 3] * dx + R[hr + i * 3 + 1] * dy + R[hr + i * 3 + 2] * dz) * s; }; slide(B.jaw, 0, -0.006 * p.jaw, 0.001 * p.jaw); slide(B.brow, 0, 0.0035 * p.brow, 0);
    for (const [q, k] of [['L', -1], ['R', 1]] as const) { this.same(B[`smile${q}`], B.head); slide(B[`smile${q}`], k * 0.0045 * p.smile, 0.006 * p.smile, 0.0025 * p.smile); }
    // Legs.
    for (const [q, f] of [['L', g.L], ['R', g.R]] as const) this.leg(q, f, legs);
    // Arms.
    for (const [q, k, a] of [['L', -1, p.L], ['R', 1, p.R]] as const) {
      const beat = wave(q === 'L' ? 0.91 : 0.41) * go * style.swing; this.bend(B[`clav${q}`], B.chest, 0, k * (0.05 * beat), k * (0.05 * p.shrug + 0.008 * p.breath)); this.reachArm(q, k, a, beat); const h = this.hold[q]; h.k = Math.max(0, h.k - dt / 0.45);
    }
    // The telephone.
    const ph = B.phone; this.size[ph] = p.phone.on; tripod(N1, 0, ...p.phone.x, ...p.phone.y); N2.fill(0); N2[0] = N2[4] = N2[8] = 1; between(R, ph * 9, N2, 0, N1, 0); P[ph * 3] = p.phone.at[0]; P[ph * 3 + 1] = p.phone.at[1]; P[ph * 3 + 2] = p.phone.at[2];
    this.same(B.prop, 0); this.same(B.pack, B.chest); for (const n of ['hair0', 'hair1', 'hair2'] as const) this.same(B[n], B.head); for (const n of ['scarf0', 'scarf1', 'scarf2'] as const) this.same(B[n], B.chest);
    // Cloth in small steps, so that it stays calm when a frame takes long.
    const n = this.fresh ? 40 : dt > 0.02 ? 2 : 1, h = this.fresh ? 1 / 60 : dt / n; if (dt > 0 || this.fresh) for (let i = 0; i < n; i++) { this.hem(h); for (const q of this.chains) this.dangle(q, h); }
    this.drape(); this.fresh = false;
  }
  private hold = { L: { k: 0, at: [0, 0, 0] as V3, pole: [0, 0, 0] as V3, hand: new Float64Array(9), was: [0, 0, 0] as V3, last: [0, 0, 0] as V3, turned: new Float64Array(9) }, R: { k: 0, at: [0, 0, 0] as V3, pole: [0, 0, 0] as V3, hand: new Float64Array(9), was: [0, 0, 0] as V3, last: [0, 0, 0] as V3, turned: new Float64Array(9) } };
  /** The arms begin to do something else: from where they are now, within half a second. */
  ease() { if (this.fresh) return; for (const q of ['L', 'R'] as const) { const h = this.hold[q]; h.k = 1; h.at = [...h.was]; h.pole = [...h.last]; h.hand.set(h.turned); } }
  /** Forget how the cloth moved: after somebody was put somewhere else. */
  reset() { this.hold.L.k = this.hold.R.k = 0; this.fresh = true; this.cloth.fill(0); this.before.fill(0); for (const c of this.chains) { c.p.fill(0); c.q.fill(0); } }

  protected leg(q: 'L' | 'R', f: Foot, legs: Legs) {
    const { R, P, b } = this, s = this.scale, th = B[`thigh${q}`], sh = B[`shin${q}`], ft = B[`foot${q}`], to = B[`toe${q}`]; this.follow(th, 0); const a = ankleOf(f, legs), L1 = b.fr.thigh * s, L2 = b.fr.shin * s;
    const hx = P[th * 3], hy = P[th * 3 + 1], hz = P[th * 3 + 2]; let dx = a[0] - hx, dy = a[1] - hy, dz = a[2] - hz, d = Math.hypot(dx, dy, dz); const most = (L1 + L2) * 0.9995; if (d > most) { const k = most / d; dx *= k; dy *= k; dz *= k; d = most; }
    // The knee looks where the foot points, mixed with where the hips point.
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), kx = fx - R[2] * 0.6, ky = 0, kz = fz - R[8] * 0.6; const u = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - u * u)); dx /= d; dy /= d; dz /= d; const k = kx * dx + ky * dy + kz * dz; let ox = kx - k * dx, oy = ky - k * dy, oz = kz - k * dz; const ol = Math.hypot(ox, oy, oz) || 1; ox /= ol; oy /= ol; oz /= ol;
    const nx = dx * u + ox * h, ny = dy * u + oy * h, nz = dz * u + oz * h; tripod(N1, 0, nx, ny, nz, ox, oy, oz); between(R, th * 9, b.legs[q].thigh, 0, N1, 0); P[sh * 3] = hx + nx; P[sh * 3 + 1] = hy + ny; P[sh * 3 + 2] = hz + nz; tripod(N1, 0, dx * d - nx, dy * d - ny, dz * d - nz, ox, oy, oz); between(R, sh * 9, b.legs[q].shin, 0, N1, 0); this.half(B[`knee${q}`], th, sh);
    P[ft * 3] = hx + dx * d; P[ft * 3 + 1] = hy + dy * d; P[ft * 3 + 2] = hz + dz * d; euler(R, ft * 9, -f.pitch, f.yaw, 0); this.follow(to, ft); euler(R, to * 9, f.pitch > 0 ? -f.pitch * (f.down ? 0.06 : 0.6) : -f.pitch, f.yaw, 0);
  }

  protected reachArm(q: 'L' | 'R', k: -1 | 1, a: Arm, beat: number) {
    const { R, P, b } = this, s = this.scale, up = B[`arm${q}`], fo = B[`fore${q}`], ha = B[`hand${q}`], cl = B[`clav${q}`], w = smooth(0, 1, a.reach); this.follow(up, cl); const L1 = b.fr.upper * s, L2 = b.fr.fore * s, ch = B.chest * 9;
    // Hanging: directions in the frame of the chest. The elbow bends more as the arm comes forward.
    const free = 1 - w, sw = a.swing + 0.33 * beat, ab = a.out, el = a.elbow + (0.16 * beat + 0.1 * Math.abs(beat)) * 1.0, ca = Math.cos(ab), u: V3 = [k * Math.sin(ab), -ca * Math.cos(sw), -ca * Math.sin(sw)], hint: V3 = [-k * 0.3, 0, -1];
    let t = hint[0] * u[0] + hint[1] * u[1] + hint[2] * u[2]; const v: V3 = [hint[0] - t * u[0], hint[1] - t * u[1], hint[2] - t * u[2]]; t = Math.hypot(...v); v[0] /= t; v[1] /= t; v[2] /= t; const ce = Math.cos(el), se = Math.sin(el), wx = u[0] * L1 + (u[0] * ce + v[0] * se) * L2, wy = u[1] * L1 + (u[1] * ce + v[1] * se) * L2, wz = u[2] * L1 + (u[2] * ce + v[2] * se) * L2;
    const rot = (m: number, x: number, y: number, z: number, o: V3) => { o[0] = R[m] * x + R[m + 1] * y + R[m + 2] * z; o[1] = R[m + 3] * x + R[m + 4] * y + R[m + 5] * z; o[2] = R[m + 6] * x + R[m + 7] * y + R[m + 8] * z; }, tgt = V1, pole = V2; rot(ch, wx, wy, wz, tgt); rot(ch, -v[0], -v[1], -v[2], pole);
    if (w > 0) { for (let i = 0; i < 3; i++) { tgt[i] = tgt[i] * free + (a.at[i] - P[up * 3 + i]) * w; pole[i] = pole[i] * free + a.elbowTo[i] * w; } }
    const old = this.hold[q], ko = smooth(0, 1, old.k); if (ko > 0) { rot(ch, old.at[0], old.at[1], old.at[2], V3a); for (let i = 0; i < 3; i++) tgt[i] += (V3a[i] - tgt[i]) * ko; rot(ch, old.pole[0], old.pole[1], old.pole[2], V3a); const pl = Math.hypot(...pole) || 1; for (let i = 0; i < 3; i++) pole[i] += (V3a[i] - pole[i] / pl) * ko + pole[i] / pl - pole[i]; }
    let d = Math.hypot(...tgt); const most = (L1 + L2) * 0.997, least = 0.16 * s; if (d > most) { for (let i = 0; i < 3; i++) tgt[i] *= most / d; d = most; } if (d < least) { for (let i = 0; i < 3; i++) tgt[i] *= least / (d || 1); d = least; }
    const h0 = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h1 = Math.sqrt(Math.max(0, L1 * L1 - h0 * h0)), x: V3 = [tgt[0] / d, tgt[1] / d, tgt[2] / d]; let e = pole[0] * x[0] + pole[1] * x[1] + pole[2] * x[2]; const o: V3 = [pole[0] - e * x[0], pole[1] - e * x[1], pole[2] - e * x[2]]; e = Math.hypot(...o) || 1; for (let i = 0; i < 3; i++) o[i] /= e;
    const n: V3 = [x[0] * h0 + o[0] * h1, x[1] * h0 + o[1] * h1, x[2] * h0 + o[2] * h1]; tripod(N1, 0, ...n, -o[0], -o[1], -o[2]); between(R, up * 9, b.arms[q].up, 0, N1, 0); for (let i = 0; i < 3; i++) P[fo * 3 + i] = P[up * 3 + i] + n[i];
    const f: V3 = [tgt[0] - n[0], tgt[1] - n[1], tgt[2] - n[2]]; tripod(N1, 0, ...f, -o[0] - x[0] * 0.001, -o[1], -o[2]); between(R, fo * 9, b.arms[q].fore, 0, N1, 0);
    for (let i = 0; i < 3; i++) P[ha * 3 + i] = P[up * 3 + i] + tgt[i];
    // The hand: loose at the end of the arm, or held the way it is asked to.
    const cu = b.arms[q].curl, hd = b.arms[q].hand; about(U, 0, hd[0], hd[1], hd[2], k * a.turn); times(N3, 0, R, fo * 9, U, 0); about(U, 0, ...cu, a.wrist + 0.1 * beat); times(N3, 0, N3, 0, U, 0);
    if (w > 0) { tripod(N1, 0, ...a.along, ...a.thumb); between(N2, 0, hd, 0, N1, 0); if (w > 0.999) N3.set(N2); else { for (let i = 0; i < 9; i++) N3[i] = N3[i] * free + N2[i] * w; tripod(N2, 0, N3[0], N3[3], N3[6], N3[1], N3[4], N3[7]); for (let r = 0; r < 3; r++) { N3[r * 3] = N2[r]; N3[r * 3 + 1] = N2[3 + r]; N3[r * 3 + 2] = N2[6 + r]; } }
      // The lower arm turns with the hand, the cloth of the sleeve too.
      rot3(N3, hd[3], hd[4], hd[5], V3a); tripod(N1, 0, ...f, lerp(-o[0], V3a[0], w * 0.6), lerp(-o[1], V3a[1], w * 0.6), lerp(-o[2], V3a[2], w * 0.6)); between(R, fo * 9, b.arms[q].fore, 0, N1, 0); }
    if (ko > 0) { times(N2, 0, R, ch, old.hand, 0); for (let i = 0; i < 9; i++) N3[i] += (N2[i] - N3[i]) * ko; tripod(N2, 0, N3[0], N3[3], N3[6], N3[1], N3[4], N3[7]); for (let r = 0; r < 3; r++) { N3[r * 3] = N2[r]; N3[r * 3 + 1] = N2[3 + r]; N3[r * 3 + 2] = N2[6 + r]; } }
    // Remember it as the chest sees it.
    const un = (v: V3, o: V3) => { const [a0, a1, a2] = v; o[0] = R[ch] * a0 + R[ch + 3] * a1 + R[ch + 6] * a2; o[1] = R[ch + 1] * a0 + R[ch + 4] * a1 + R[ch + 7] * a2; o[2] = R[ch + 2] * a0 + R[ch + 5] * a1 + R[ch + 8] * a2; }; un(tgt, old.was); un(o, old.last); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) old.turned[r * 3 + c] = R[ch + r] * N3[c] + R[ch + 3 + r] * N3[3 + c] + R[ch + 6 + r] * N3[6 + c];
    for (let i = 0; i < 9; i++) R[ha * 9 + i] = N3[i]; this.half(B[`elbow${q}`], up, fo);
    const fing = (n1: Bone, n2: Bone, par: number, c: number, c2: number, tilt = 0) => { const i1 = B[n1], i2 = B[n2]; this.follow(i1, par); about(U, 0, ...cu, c); times(R, i1 * 9, R, par * 9, U, 0); if (tilt) { about(U, 0, hd[0], hd[1], hd[2], k * tilt); times(R, i1 * 9, R, i1 * 9, U, 0); } this.follow(i2, i1); about(U, 0, ...cu, c2); times(R, i2 * 9, R, i1 * 9, U, 0); };
    fing(`thumb${q}1`, `thumb${q}2`, ha, a.curl[0] * 0.5, a.curl[0] * 0.8, a.curl[0] * 0.8); fing(`index${q}1`, `index${q}2`, ha, a.curl[1], a.curl[1] * 1.15); fing(`rest${q}1`, `rest${q}2`, ha, a.curl[2], a.curl[2] * 1.2);
  }

  /** The skirt of a coat: strips of small weights that hang from the hips and are pushed by the legs. */
  private hem(dt: number) {
    const h = this.b.hang; if (!h) return; const { R, P, cloth: c, before: o } = this, s = this.scale, rows = PIECES + 1, at = this.b.at, keep = Math.exp(-dt * 2.6), back = 1 - Math.exp(-dt * 7.5);
    for (let q = 0; q < PANELS; q++) for (let i = 0; i < rows; i++) {
      const j = h.joints[q][i], n = (q * rows + i) * 3, x = (j[0] - at[0]) * s, y = (j[1] - at[1]) * s, z = (j[2] - at[2]) * s, wx = P[0] + R[0] * x + R[1] * y + R[2] * z, wy = P[1] + R[3] * x + R[4] * y + R[5] * z, wz = P[2] + R[6] * x + R[7] * y + R[8] * z;
      if (i === 0 || this.fresh) { if (i === 0 || c[n + 1] === 0) { c[n] = o[n] = wx; c[n + 1] = o[n + 1] = wy; c[n + 2] = o[n + 2] = wz; continue; } }
      const m = n - 3, j0 = h.joints[q][i - 1], vx = (c[n] - o[n]) * keep, vy = (c[n + 1] - o[n + 1]) * keep, vz = (c[n + 2] - o[n + 2]) * keep; o[n] = c[n]; o[n + 1] = c[n + 1]; o[n + 2] = c[n + 2];
      let X = c[n] + vx, Y = c[n + 1] + vy - 9.8 * dt * dt, Z = c[n + 2] + vz;
      // Its cut wants it to stand off the way it was sewn.
      const lx = (j[0] - j0[0]) * s, ly = (j[1] - j0[1]) * s, lz = (j[2] - j0[2]) * s, sx = c[m] + R[0] * lx + R[1] * ly + R[2] * lz, sy = c[m + 1] + ly, sz = c[m + 2] + R[6] * lx + R[7] * ly + R[8] * lz; const sew = i === 1 ? Math.min(1, back * 1.8) : back; X += (sx - X) * sew; Y += (sy - Y) * sew; Z += (sz - Z) * sew;
      // Legs push it out.
      for (const l of ['L', 'R'] as const) { const t = B[`thigh${l}`] * 3, k = B[`shin${l}`] * 3, f = B[`foot${l}`] * 3; for (let bit = 0; bit < 2; bit++) { const a = bit ? k : t, b = bit ? f : k, r = this.b.thigh * (bit ? 0.8 : 1), bx = P[b] - P[a], by = P[b + 1] - P[a + 1], bz = P[b + 2] - P[a + 2], u = clamp(((X - P[a]) * bx + (Y - P[a + 1]) * by + (Z - P[a + 2]) * bz) / (bx * bx + by * by + bz * bz), 0, 1), ex = X - (P[a] + bx * u), ez = Z - (P[a + 2] + bz * u), rr = r * (i === 1 ? 0.84 : 1.06) * s, ox = this.b.out[q * 2], oz = this.b.out[q * 2 + 1], wox = R[0] * ox + R[2] * oz, woz = R[6] * ox + R[8] * oz, along = ex * wox + ez * woz, side = Math.abs(-ex * woz + ez * wox); if (side < rr * 1.5) { const need = Math.sqrt(Math.max(0, rr * rr - side * side * 0.42)); if (along < need) { X += (need - along) * wox * 0.8; Z += (need - along) * woz * 0.8; } } } }
      const L = Math.hypot(lx, ly, lz); let ex = X - c[m], ey = Y - c[m + 1], ez = Z - c[m + 2]; const d = Math.hypot(ex, ey, ez) || 1; ex *= L / d; ey *= L / d; ez *= L / d; c[n] = c[m] + ex; c[n + 1] = c[m + 1] + ey; c[n + 2] = c[m + 2] + ez;
    }
    // Neighbours keep each other company.
    for (let i = 1; i < rows; i++) for (let q = 0; q < PANELS; q++) { const edge = h.open && (q === 0 || q === PANELS - 1), n = (q * rows + i) * 3, a = (((q + 1) % PANELS) * rows + i) * 3, e = (((q + PANELS - 1) % PANELS) * rows + i) * 3, wa = edge ? (q ? 0.3 : 0.7) : 0.5, tn = (q * rows) * 3, ta = (((q + 1) % PANELS) * rows) * 3, te = (((q + PANELS - 1) % PANELS) * rows) * 3; for (let k = 0; k < 3; k++) { const mean = (c[a + k] - c[ta + k]) * wa + (c[e + k] - c[te + k]) * (1 - wa) + c[tn + k]; c[n + k] += (mean - c[n + k]) * Math.min(1, dt * (edge ? 16 : 8)); } }
  }
  /** Turns the weights of the skirt into bones. */
  private drape() {
    const h = this.b.hang; if (!h) return; const { R, P, cloth: c } = this, rows = PIECES + 1;
    for (let q = 0; q < PANELS; q++) { const ox = this.b.out[q * 2], oz = this.b.out[q * 2 + 1], wx = R[0] * ox + R[2] * oz, wz = R[6] * ox + R[8] * oz; for (let i = 0; i < PIECES; i++) { const n = (q * rows + i) * 3, m = n + 3, t = SKIRT + q * PIECES + i; tripod(N1, 0, c[m] - c[n], c[m + 1] - c[n + 1], c[m + 2] - c[n + 2], wx, 0, wz); between(R, t * 9, this.b.skirt, (q * PIECES + i) * 9, N1, 0); P[t * 3] = c[n]; P[t * 3 + 1] = c[n + 1]; P[t * 3 + 2] = c[n + 2]; } }
  }
  /** Scarf, hair, bag: a few weights on a string, with some will to go back to their shape. */
  private dangle(q: Chain, dt: number) {
    const { R, P } = this, s = this.scale, hold = q.hold, hr = hold * 9, a = this.b.at, keep = Math.exp(-dt * q.drag), back = 1 - Math.exp(-dt * q.stiff);
    for (let i = 0; i < q.rest.length; i++) {
      const r = q.rest[i], n = i * 3; if (i === 0) { const x = (r[0] - a[hold * 3]) * s, y = (r[1] - a[hold * 3 + 1]) * s, z = (r[2] - a[hold * 3 + 2]) * s; for (let k = 0; k < 3; k++) q.p[k] = q.q[k] = P[hold * 3 + k] + R[hr + k * 3] * x + R[hr + k * 3 + 1] * y + R[hr + k * 3 + 2] * z; continue; }
      const r0 = q.rest[i - 1], lx = (r[0] - r0[0]) * s, ly = (r[1] - r0[1]) * s, lz = (r[2] - r0[2]) * s, L = Math.hypot(lx, ly, lz), m = n - 3; let e = 0; const E = V3b;
      for (let k = 0; k < 3; k++) { const want = q.p[m + k] + R[hr + k * 3] * lx + R[hr + k * 3 + 1] * ly + R[hr + k * 3 + 2] * lz, cur = this.fresh && q.p[n + k] === 0 ? want : q.p[n + k]; let v = cur + (cur - (this.fresh && q.q[n + k] === 0 ? cur : q.q[n + k])) * keep - (k === 1 ? 9.8 * dt * dt : 0); q.q[n + k] = cur; v += (want - v) * back; E[k] = v - q.p[m + k]; }
      // The chest or the back is in the way.
      if (q.keep) { const front = r[2] < 0 ? -1 : 1, nx = R[B.chest * 9 + 2] * front, nz = R[B.chest * 9 + 8] * front, wd = E[0] * nx + E[2] * nz, least = lz * front - q.keep * 0.35; if (wd < least) { E[0] += (least - wd) * nx; E[2] += (least - wd) * nz; } }
      e = Math.hypot(...E) || 1; for (let k = 0; k < 3; k++) q.p[n + k] = q.p[m + k] + (E[k] * L) / e;
      tripod(N1, 0, lx, ly, lz, 0.02, 0.01, 1); tripod(N2, 0, E[0], E[1], E[2], R[hr] * 0.02 + R[hr + 1] * 0.01 + R[hr + 2], R[hr + 3] * 0.02 + R[hr + 4] * 0.01 + R[hr + 5], R[hr + 6] * 0.02 + R[hr + 7] * 0.01 + R[hr + 8]); const t = q.bones[i - 1]; between(R, t * 9, N1, 0, N2, 0); for (let k = 0; k < 3; k++) P[t * 3 + k] = q.p[m + k];
    }
  }

  /** Writes the matrices the picture is made with. */
  write(out: Float32Array, o: number) {
    const { R, P } = this, a = this.b.at;
    for (let b = 0; b < BONES; b++) { const s = this.scale * this.size[b], r = b * 9, x = a[b * 3], y = a[b * 3 + 1], z = a[b * 3 + 2]; for (let k = 0; k < 3; k++) { const m = R[r + k * 3] * s, n = R[r + k * 3 + 1] * s, q = R[r + k * 3 + 2] * s, i = o + b * 12 + k * 4; out[i] = m; out[i + 1] = n; out[i + 2] = q; out[i + 3] = P[b * 3 + k] - (m * x + n * y + q * z); } }
  }
  /** A point of the figure in the world. */
  spot(b: Bone, o: V3 = [0, 0, 0]): V3 { const { R, P } = this, i = B[b], r = i * 9; return [0, 1, 2].map((k) => P[i * 3 + k] + (R[r + k * 3] * o[0] + R[r + k * 3 + 1] * o[1] + R[r + k * 3 + 2] * o[2]) * this.scale) as V3; }
}
const N1 = new Float64Array(9), N2 = new Float64Array(9), N3 = new Float64Array(9), V1: V3 = [0, 0, 0], V2: V3 = [0, 0, 0], V3a: V3 = [0, 0, 0], V3b: V3 = [0, 0, 0];
function rot3(m: M, x: number, y: number, z: number, o: V3) { o[0] = m[0] * x + m[1] * y + m[2] * z; o[1] = m[3] * x + m[4] * y + m[5] * z; o[2] = m[6] * x + m[7] * y + m[8] * z; }
