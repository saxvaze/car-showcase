import { rng, type Rng } from '../../core/math';
import type { Print, Sculpt, Shape, Skin, V3 } from './sculpt';
import { curve, sculpt, shade, skin } from './sculpt';
import type { Prints } from './prints';

/** The models. All stand on y 0 at the origin and face the road, which is towards -z. */
const IRON = skin('#191c1b', 0.46, 0.35), IRON2 = skin('#232826', 0.5, 0.3), GREEN = skin('#12291f', 0.42, 0.15), GALV = skin('#767c80', 0.42, 0.75), BRONZE = skin('#3a332a', 0.4, 0.6), STEEL = skin('#a7abad', 0.28, 0.95), BLACK = skin('#0b0b0c', 0.45), RUBBER = skin('#101011', 0.82), WHITE = skin('#d8d6cf', 0.5), YELLOW = skin('#d08c0c', 0.38), WOOD = skin('#5e4028', 0.55), PAPER = skin('#ffffff', 0.6), CONCRETE = skin('#6e6a63', 0.85), ORANGE = skin('#d9480f', 0.45), SILVER = skin('#b9bdbf', 0.36, 0.7);
export const SKINS = { IRON, IRON2, GREEN, GALV, BRONZE, STEEL, BLACK, RUBBER, WHITE, YELLOW, WOOD, PAPER, CONCRETE, ORANGE, SILVER };
const lit = (color: string, g: number): Skin => skin(color, 0.4, 0, g);
/** A plate with something printed on the front and plain metal behind. */
const sign = (s: Sculpt, w: number, h: number, p: Print, x: number, y: number, z: number, o: { both?: boolean; r?: number; g?: number } = {}) => { s.use(SILVER).box(w + 0.012, h + 0.012, 0.006, x, y, z, 0.002); s.use({ c: [0.8, 0.8, 0.8], r: o.r ?? 0.42, m: 0, g: o.g ?? 0 }).print(w, h, p, x, y, z + 0.0045); if (o.both) s.at(x, y, z - 0.0045, (q) => q.print(w, h, p), { y: Math.PI }); };
const ringAt = (r: number, y: number, n = 20): V3[] => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.sin(a) * r, y, Math.cos(a) * r] as V3; });

/** Avenue lamp: a tall tapered post with a slim swept arm and a flat head. The bead is at [0, 8.55, -3.3]. */
export const avenueLamp = (color: string, glow: number, drop = 0): Shape => sculpt((s) => {
  s.use(BRONZE).lathe([[0.3, 0], [0.3, 0.05], [0.235, 0.09], [0.215, 0.62], [0.235, 0.66], [0.2, 0.74], [0.12, 0.82], [0.108, 0.9]], 8, { crease: 0.5 }).box(0.13, 0.34, 0.03, 0, 0.38, 0.205, 0.008);
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (Math.PI / 2); s.at(Math.sin(a) * 0.255, 0.05, Math.cos(a) * 0.255, (q) => q.use(GALV).rod(0.018, 0, 0.055, 6)); }
  s.use(BRONZE).lathe(([[0.105, 0.88], [0.088, 4.4 - drop / 2], [0.062, 8.02 - drop], [0.07, 8.04 - drop], [0.07, 8.14 - drop], [0.03, 8.2 - drop], [0, 8.21 - drop]] as [number, number][]), 10, { crease: 0.5 });
  s.lathe([[0.1, 2.36], [0.112, 2.38], [0.112, 2.44], [0.1, 2.46]], 10); // a band where posters used to be
  s.at(0, -drop, 0, (a) => a.tube(curve([[0, 7.35, 0], [0, 7.95, -0.28], [0, 8.42, -1.1], [0, 8.63, -2.1], [0, 8.66, -2.95]], 12), (t) => 0.042 - t * 0.012, 7).tube([[0, 7.98, -0.02], [0, 8.3, -0.86]], 0.014, 5));
  // Cobra head: a flat shell, thicker where it holds the arm.
  s.at(0, 8.655 - drop, -3.28, (q) => { const o = (x: number, z: number, y: number) => [x, y, z] as V3; q.use(BRONZE); const rows: [number, number, number][] = [[-0.36, 0.03, 0.02], [-0.33, 0.1, 0.045], [-0.2, 0.155, 0.07], [0.08, 0.15, 0.082], [0.28, 0.09, 0.07], [0.4, 0.045, 0.045]]; for (let i = 0; i < rows.length - 1; i++) { const [z0, w0, h0] = rows[i], [z1, w1, h1] = rows[i + 1]; for (const k of [-1, 1]) { const a = o(k * w0, z0, -0.035), b = o(k * w1, z1, -0.035), c = o(k * w0 * 0.55, z0, h0), d = o(k * w1 * 0.55, z1, h1); if (k > 0) q.quad(b, a, d, c); else q.quad(a, b, c, d); } q.quad(o(w0 * 0.55, z0, h0), o(-w0 * 0.55, z0, h0), o(w1 * 0.55, z1, h1), o(-w1 * 0.55, z1, h1)); q.quad(o(-w0, z0, -0.035), o(w0, z0, -0.035), o(-w1, z1, -0.035), o(w1, z1, -0.035)); } q.rod(0.035, 0.07, 0.15, 8).use(lit(color, glow)).box(0.23, 0.035, 0.34, 0, -0.045, -0.1, 0.014); });
});

const lantern = (s: Sculpt, color: string, glow: number) => {
  // An acorn of milk glass under a bell of iron. Hangs from y 0.
  s.use(IRON).lathe([[0, 0.02], [0.03, 0.02], [0.035, -0.04], [0.06, -0.06], [0.05, -0.1], [0.1, -0.14], [0.2, -0.2], [0.245, -0.27], [0.255, -0.31], [0.235, -0.32], [0.2, -0.27]].reverse() as [number, number][], 12, { crease: 0.9 });
  s.use(lit(color, glow)).lathe([[0, -0.66], [0.05, -0.65], [0.12, -0.6], [0.175, -0.5], [0.195, -0.4], [0.19, -0.3]], 12, { crease: 2 }); s.use(IRON).lathe([[0, -0.72], [0.018, -0.7], [0.01, -0.67], [0.03, -0.655]], 8);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; s.tube([[Math.sin(a) * 0.225, -0.3, Math.cos(a) * 0.225], [Math.sin(a) * 0.208, -0.45, Math.cos(a) * 0.208], [Math.sin(a) * 0.14, -0.6, Math.cos(a) * 0.14], [0, -0.68, 0]], 0.008, 4, false); }
};
const ornateFoot = (s: Sculpt) => {
  s.use(IRON).lathe([[0.3, 0], [0.3, 0.07], [0.27, 0.1], [0.25, 0.2], [0.265, 0.23], [0.2, 0.32], [0.165, 0.5], [0.16, 0.72], [0.19, 0.78], [0.2, 0.83], [0.15, 0.9], [0.11, 1.0], [0.13, 1.05], [0.085, 1.12], [0.078, 1.3]], 16, { crease: 0.6 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s.at(Math.sin(a) * 0.172, 0.52, Math.cos(a) * 0.172, (q) => q.box(0.045, 0.34, 0.02, 0, 0, 0, 0.009), { y: a }); }
};
/** The old lamps of the side streets: a shepherd's crook with a scroll in it, or two arms like a pair of scales. The bead is at [0, 4.95, -1.25]. */
export const oldLamp = (color: string, glow: number, twin: boolean): Shape => sculpt((s) => {
  ornateFoot(s); s.lathe([[0.075, 1.28], [0.058, 4.3], [0.075, 4.33], [0.085, 4.37], [0.06, 4.43], [0.05, 4.5]], 14, { flute: 0.12, crease: 0.6 });
  if (!twin) {
    s.tube(curve([[0, 4.45, 0], [0, 5.15, 0.03], [0, 5.78, -0.12], [0, 6.12, -0.52], [0, 6.06, -0.98], [0, 5.72, -1.22], [0, 5.45, -1.25]], 20), (t) => 0.047 - t * 0.018, 8);
    const spiral: V3[] = []; for (let i = 0; i <= 22; i++) { const a = -1.9 + i * 0.36, r = 0.36 - i * 0.0135; spiral.push([0, 5.5 + Math.sin(a) * r, -0.52 + Math.cos(a) * r]); } s.tube(spiral, (t) => 0.022 - t * 0.009, 6).tube(curve([[0, 4.9, 0], [0, 5.12, -0.24], [0, 5.22, -0.52]], 6), 0.017, 5);
    for (const [y, z] of [[5.02, -0.1], [5.6, 0]] as const) s.at(0, y, z, (q) => q.ball(0.034, 0, 8));
    s.at(0, 5.46, -1.25, (q) => lantern(q, color, glow));
  } else {
    s.lathe([[0.05, 4.48], [0.045, 5.35], [0.075, 5.4], [0.05, 5.46], [0.03, 5.6], [0.05, 5.66], [0, 5.84]], 12, { crease: 0.7 });
    for (const k of [-1, 1]) { s.tube(curve([[0, 4.8, 0], [0, 4.98, k * 0.42], [0, 5.42, k * 0.92], [0, 5.62, k * 1.16], [0, 5.55, k * 1.25], [0, 5.44, k * 1.25]], 14), (t) => 0.032 - t * 0.01, 7).tube(curve([[0, 5.35, 0], [0, 5.5, k * 0.4], [0, 5.36, k * 0.72], [0, 5.24, k * 0.6], [0, 5.32, k * 0.52]], 10), 0.014, 5); s.at(0, 5.46, k * 1.25, (q) => lantern(q, color, glow)); }
  }
});
/** Low globes along the river. The bead is at [0, 3.35, 0]. */
export const riverLamp = (color: string, glow: number): Shape => sculpt((s) => { ornateFoot(s); s.lathe([[0.075, 1.28], [0.055, 2.95], [0.085, 3.0], [0.1, 3.05], [0.13, 3.1], [0.12, 3.13]], 12, { flute: 0.1, crease: 0.6 }); s.use(lit(color, glow)).lathe([[0.1, 3.12], [0.19, 3.22], [0.225, 3.36], [0.19, 3.52], [0.1, 3.62], [0.06, 3.66]], 12, { crease: 2 }); s.use(IRON).lathe([[0.075, 3.64], [0.085, 3.67], [0.04, 3.72], [0.015, 3.8], [0, 3.84]], 10); });

// ---- crossings ----

/** Three lamps in yellow housings with hoods, looking towards -z. The top lens is at y +0.35. */
const signalHead = (s: Sculpt) => {
  for (const i of [-1, 0, 1]) { s.use(YELLOW).box(0.345, 0.335, 0.19, 0, i * 0.345, 0.02, 0.03).box(0.3, 0.3, 0.03, 0, i * 0.345, 0.125, 0.012); s.at(0, i * 0.345, -0.075, (q) => { q.use(shade(YELLOW, 0.8)).lathe([[0.148, 0], [0.152, 0.23]], 9, { from: -2.35, to: 2.35 }).use(BLACK).lathe([[0.143, 0.23], [0.139, 0]], 9, { from: -2.35, to: 2.35 }); }, { x: -Math.PI / 2 }); s.use(BLACK).at(0, i * 0.345, -0.077, (q) => q.lathe([[0.15, 0], [0, 0]], 12), { x: -Math.PI / 2 }); }
  s.use(YELLOW).rod(0.03, 0.5, 0.62, 8).rod(0.025, -0.58, -0.5, 8);
};
const walkHead = (s: Sculpt) => { s.use(BLACK).box(0.42, 0.44, 0.17, 0, 0, 0.02, 0.025); s.use(shade(YELLOW, 0.85)).box(0.43, 0.02, 0.2, 0, 0.225, -0.05, 0.004); for (const x of [-0.21, 0.21]) s.box(0.012, 0.4, 0.17, x, 0.02, -0.08, 0.003); };

export interface PostSigns { avenue: Print; street: Print; oneway?: Print; arm: number; /** The street sign hangs across the arm. */ armIsAvenue: boolean }
/** Corner post with its mast arm along -z. The traffic it serves drives along +x and so looks at faces turned to -x. */
export const signalPost = (p: PostSigns): Shape => sculpt((s) => {
  s.use(BRONZE).lathe([[0.25, 0], [0.25, 0.04], [0.2, 0.08], [0.19, 0.5], [0.205, 0.54], [0.12, 0.66], [0.1, 0.72], [0.092, 3], [0.078, 6.1], [0.09, 6.12], [0.09, 6.2], [0.02, 6.3], [0, 6.31]], 12, { crease: 0.5 }).box(0.12, 0.26, 0.03, 0, 0.3, 0.185, 0.008);
  const L = p.arm, tip = 5.78; s.tube(curve([[0, 5.15, 0], [0, 5.42, -0.5], [0, 5.62, -L * 0.45], [0, tip, -L]], 10), (t) => 0.062 - t * 0.026, 8).tube([[0, 6.05, 0], [0, tip - 0.06, -L * 0.62]], 0.011, 4).lathe([[0.1, 5.02], [0.115, 5.05], [0.115, 5.28], [0.1, 5.3]], 10);
  for (const z of p.arm > 5.5 ? [-L + 0.12, -L * 0.52] : [-L + 0.12]) s.at(0, tip - 0.72 - (z > -L * 0.8 ? 0.1 : 0), z, (q) => signalHead(q), { y: Math.PI / 2 });
  s.at(-0.24, 3.35, 0, (q) => signalHead(q), { y: Math.PI / 2 }); s.use(BRONZE).tube([[0, 3.92, 0], [-0.22, 3.92, 0]], 0.022, 6).tube([[0, 2.8, 0], [-0.22, 2.8, 0]], 0.022, 6);
  s.at(0, 2.5, -0.26, walkHead); s.at(-0.02, 2.5, 0.05, (q) => q.at(-0.26, 0, 0, walkHead, { y: Math.PI / 2 })); s.use(BRONZE).tube([[0, 2.5, 0], [0, 2.5, -0.2]], 0.025, 6);
  // Names: each hangs along the road it names.
  const across = p.armIsAvenue ? p.street : p.avenue, along = p.armIsAvenue ? p.avenue : p.street; // the arm crosses the road that the traffic it serves drives on
  s.at(0, 4.42, -0.62, (q) => sign(q, 1.0, 0.23, across, 0, 0, 0, { both: true }), { y: Math.PI / 2 }); s.at(0.62, 4.16, 0, (q) => sign(q, 1.0, 0.23, along, 0, 0, 0, { both: true }));
  if (p.oneway) s.at(-0.13, 1.95, 0, (q) => sign(q, 0.72, 0.23, p.oneway!, 0, 0, 0), { y: -Math.PI / 2 });
  s.use(GALV).box(0.18, 0.3, 0.14, 0, 1.35, 0.15, 0.02).use(YELLOW).box(0.09, 0.16, 0.06, 0, 1.06, -0.12, 0.012); // meter box, push button
});
/** Where the lenses of a post are, in its own space: place, way they look (radians), kind of lens. */
export function lensSpots(arm: number, serves: 'av' | 'st'): { x: number; y: number; z: number; yaw: number; kind: number; print: 'lens' | 'hand' | 'man'; size: number }[] {
  const out: ReturnType<typeof lensSpots> = [], own = serves === 'av' ? 0 : 3, tip = 5.78, L = arm, look = Math.PI / 2;
  const head = (x: number, y: number, z: number) => { for (const i of [0, 1, 2]) out.push({ x: x - 0.082, y: y + (1 - i) * 0.345, z, yaw: look, kind: own + i, print: 'lens', size: 0.27 }); };
  for (const z of arm > 5.5 ? [-L + 0.12, -L * 0.52] : [-L + 0.12]) head(0, tip - 0.72 - (z > -L * 0.8 ? 0.1 : 0), z); head(-0.24, 3.35, 0);
  // Whoever walks under the arm crosses the road that the arm reaches over.
  const under = serves === 'av' ? 6 : 8, other = serves === 'av' ? 8 : 6;
  for (const [k, print] of [[0, 'hand'], [1, 'man']] as const) out.push({ x: 0, y: 2.5, z: -0.26 - 0.068 - k * 0.001, yaw: 0, kind: under + k, print, size: 0.36 }, { x: -0.28 - 0.068 - k * 0.001, y: 2.5, z: 0.05, yaw: look, kind: other + k, print, size: 0.36 });
  return out;
}

// ---- on the pavement ----

const hydrant = (red: boolean): Shape => sculpt((s) => {
  const body = red ? skin('#7d1a14', 0.42, 0.1) : skin('#141414', 0.42, 0.2); s.use(body).lathe([[0.17, 0], [0.17, 0.04], [0.12, 0.055], [0.118, 0.1], [0.105, 0.13], [0.1, 0.46], [0.13, 0.49], [0.135, 0.53], [0.12, 0.55]], 14, { crease: 0.6 }).use(SILVER).lathe([[0.125, 0.545], [0.125, 0.57], [0.105, 0.63], [0.06, 0.685], [0.03, 0.695], [0.03, 0.735], [0, 0.735]], 14, { crease: 0.6 });
  for (const a of [0, Math.PI / 2, -Math.PI / 2]) s.at(0, 0.4, 0, (q) => { const f = a === 0 ? 1.3 : 1; q.use(body).lathe([[0.055 * f, 0.08], [0.055 * f, 0.145], [0.07 * f, 0.15], [0.07 * f, 0.17]], 10).use(SILVER).lathe([[0.062 * f, 0.168], [0.062 * f, 0.2], [0.022, 0.205], [0.022, 0.235], [0, 0.235]], 10); }, { x: -Math.PI / 2, y: 0, z: a }); 
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; s.at(Math.sin(a) * 0.145, 0.035, Math.cos(a) * 0.145, (q) => q.use(GALV).rod(0.012, 0, 0.03, 6)); }
});
const bin = (r: Rng): Shape => sculpt((s) => {
  s.use(GREEN); const n = 20, h = 0.86; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; s.tube([[Math.sin(a) * 0.235, 0.04, Math.cos(a) * 0.235], [Math.sin(a) * 0.262, 0.5, Math.cos(a) * 0.262], [Math.sin(a) * 0.3, h, Math.cos(a) * 0.3]], 0.0085, 3, false); }
  for (const [y, rad] of [[0.05, 0.236], [0.3, 0.25], [0.6, 0.272], [h, 0.302]]) s.tube(ringAt(rad, y, 14), y === h ? 0.02 : 0.011, y === h ? 5 : 3, false);
  s.use(skin('#17181a', 0.34)).lathe([[0.2, 0.05], [0.235, 0.4], [0.275, 0.8], [0.31, 0.875], [0.33, 0.8]], 14, { flute: 0.03 }).lathe([[0, 0.7], [0.27, 0.74]], 12);
  for (let i = 0; i < 8; i++) { const c = r.pick(['#d9d2c2', '#7b2f22', '#e9e7e0', '#3c5c86', '#a88b5e', '#c8c4ba']); s.at(r.range(-0.15, 0.15), 0.77 + r.range(0, 0.08), r.range(-0.15, 0.15), (q) => (r.chance(0.5) ? q.use(skin(c, 0.6)).rod(0.04, -0.06, 0.06, 8, 0.048) : q.use(skin(c, 0.6)).box(0.12, 0.06, 0.09)), { x: r.range(-1.2, 1.2), y: r.range(0, 6), z: r.range(-1.2, 1.2) }); }
});
const postbox = (at: Prints['at']): Shape => sculpt((s) => {
  const BLUE = skin('#16356e', 0.34, 0.1); for (const x of [-0.2, 0.2]) for (const z of [-0.19, 0.19]) s.use(BLUE).box(0.06, 0.16, 0.06, x, 0.08, z, 0.01);
  const o: [number, number][] = [[-0.26, 0.15], [0.26, 0.15], [0.26, 0.98]]; for (let i = 1; i < 9; i++) { const a = (i / 9) * Math.PI; o.push([Math.cos(a) * 0.26, 0.98 + Math.sin(a) * 0.26]); } o.push([-0.26, 0.98]); s.at(0, 0, 0, (q) => q.slab(o, 0.5, 0.014), { y: Math.PI / 2 });
  s.at(0.02, 0, 0, (q) => q.slab(o.map(([x, y]) => [x * 1.04, 0.13 + (y - 0.13) * 1.018]), 0.03, 0.006), { y: Math.PI / 2 }); s.at(0, 0.62, -0.262, (q) => q.use(PAPER).print(0.38, 0.18, at.post), { y: Math.PI }).at(0, 0.62, 0.262, (q) => q.print(0.38, 0.18, at.post)); s.use(shade(BLUE, 0.6)).box(0.36, 0.16, 0.03, 0, 1.06, 0.25, 0.01).use(STEEL).box(0.22, 0.02, 0.03, 0, 1.0, 0.275, 0.006);
});
const newsRow = (r: Rng, at: Prints['at']): Shape => sculpt((s) => {
  const kinds = [['#1d3f8f', 'news0'], ['#9d1a1f', 'news1'], ['#cf9d14', 'news2'], ['#1a6545', 'news3']] as const, n = 4, from = r.int(0, 3); for (let i = 0; i < n; i++) {
    const [c, p] = kinds[(from + i * (r.chance(0.8) ? 1 : 2)) % 4], h = r.range(0.92, 1.1), body = skin(c, 0.36, 0.1);
    s.at(-0.78 + i * 0.52, 0, r.range(-0.03, 0.05), (q) => { q.use(IRON2).box(0.36, 0.05, 0.34, 0, 0.025, 0, 0.008).rod(0.045, 0.04, h - 0.62, 8).use(body).box(0.43, 0.6, 0.38, 0, h - 0.3, 0, 0.022).box(0.45, 0.05, 0.42, 0, h + 0.012, 0.01, 0.014); q.use({ c: [0.85, 0.85, 0.85], r: 0.2, m: 0 }).print(0.36, 0.48, at[p], 0, h - 0.3, 0.195); q.use(STEEL).box(0.16, 0.018, 0.03, 0, h - 0.53, 0.21, 0.005).use(BLACK).box(0.06, 0.1, 0.05, 0.15, h + 0.07, 0.02, 0.008); }, { y: r.range(-0.05, 0.05) });
  }
});
const wheel = (s: Sculpt, r: number) => { const c: V3[] = Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r, 0] as V3; }); s.use(RUBBER).tube(c, 0.018, 5, false).use(STEEL).tube(c.map(([x, y, z]) => [x * 0.93, y * 0.93, z] as V3), 0.009, 4, false); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI; s.tube([[Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, 0.012], [-Math.cos(a) * r * 0.92, -Math.sin(a) * r * 0.92, -0.012]], 0.0018, 3, false); } s.at(0, 0, 0, (q) => q.rod(0.024, -0.045, 0.045, 8), { x: Math.PI / 2 }); };
const bike = (s: Sculpt, color: string) => {
  const F = skin(color, 0.3, 0.3); s.at(-0.52, 0.34, 0, (q) => wheel(q, 0.325)).at(0.52, 0.34, 0, (q) => wheel(q, 0.325), { z: 0.4 });
  const seat: V3 = [-0.2, 0.86, 0], crank: V3 = [-0.06, 0.3, 0], head: V3 = [0.36, 0.84, 0], neck: V3 = [0.4, 0.68, 0]; s.use(F).tube([seat, crank], 0.016, 6).tube([[-0.17, 0.78, 0], head], 0.016, 6).tube([crank, neck], 0.018, 6).tube([head, neck, [0.44, 0.54, 0], [0.52, 0.34, 0]], 0.015, 6); for (const z of [-0.05, 0.05]) s.tube([crank, [-0.52, 0.34, z]], 0.009, 5).tube([[-0.18, 0.76, 0], [-0.52, 0.34, z]], 0.008, 5);
  s.use(BLACK).tube([[-0.2, 0.86, 0], [-0.215, 0.95, 0]], 0.013, 6).box(0.24, 0.045, 0.13, -0.22, 0.965, 0, 0.02).tube([[0.36, 0.84, 0], [0.33, 0.98, 0]], 0.012, 6).tube(curve([[0.36, 1.0, -0.27], [0.33, 1.02, -0.12], [0.33, 0.99, 0], [0.33, 1.02, 0.12], [0.36, 1.0, 0.27]], 8), 0.012, 5); s.use(STEEL).at(-0.06, 0.3, 0.05, (q) => q.lathe([[0.02, 0], [0.09, 0], [0.09, 0.006], [0.02, 0.006]], 14), { x: Math.PI / 2 }).tube([[-0.06, 0.3, 0.07], [0.04, 0.17, 0.08]], 0.009, 4).tube([[-0.06, 0.3, -0.07], [-0.16, 0.43, -0.08]], 0.009, 4); s.use(lit('#ff1a10', 5)).box(0.02, 0.035, 0.03, -0.26, 0.86, 0, 0.006);
};
const rack = (r: Rng): Shape => sculpt((s) => { s.use(GALV); for (const x of [-0.6, 0.6]) s.tube(curve([[x - 0.3, 0, 0], [x - 0.3, 0.6, 0], [x - 0.22, 0.82, 0], [x, 0.86, 0], [x + 0.22, 0.82, 0], [x + 0.3, 0.6, 0], [x + 0.3, 0, 0]], 16), 0.024, 7); const n = r.int(1, 2); for (let i = 0; i < n; i++) s.at(-0.45 + i * 0.85, 0, (i ? 1 : -1) * 0.1, (q) => bike(q, r.pick(['#1d6b63', '#96222a', '#c9c5bb', '#1b1c1f', '#c06d17', '#2b4d8a'])), { x: (i ? 1 : -1) * 0.07, y: (i ? Math.PI : 0) + r.range(-0.12, 0.12) }); });
const callbox = (at: Prints['at']): Shape => sculpt((s) => { const RED = skin('#8c1613', 0.36, 0.1); s.use(RED).lathe([[0.17, 0], [0.17, 0.06], [0.11, 0.1], [0.075, 0.2], [0.066, 0.98], [0.1, 1.02], [0.1, 1.06]], 12, { crease: 0.6, flute: 0.06 }).box(0.24, 0.42, 0.18, 0, 1.28, 0, 0.022).slab([[-0.15, 1.48], [0.15, 1.48], [0, 1.6]], 0.22, 0.01).rod(0.012, 1.58, 1.7, 6).ball(0.05, 1.74, 10); s.at(0, 1.27, 0.092, (q) => q.use(PAPER).print(0.18, 0.34, at.fire)).at(0, 1.27, -0.092, (q) => q.print(0.18, 0.34, at.fire), { y: Math.PI }); s.use(lit('#ff5a35', 2.4)).ball(0.052, 1.742, 10); });
const meter = (at: Prints['at']): Shape => sculpt((s) => { s.use(GALV).lathe([[0.07, 0], [0.07, 0.02], [0.03, 0.04], [0.029, 1.08], [0.05, 1.1], [0.055, 1.14]], 9); const o: [number, number][] = [[-0.085, 1.13], [0.085, 1.13], [0.1, 1.3]]; for (let i = 1; i < 7; i++) { const a = (i / 7) * Math.PI; o.push([Math.cos(a) * 0.1, 1.3 + Math.sin(a) * 0.1]); } o.push([-0.1, 1.3]); s.use(skin('#3a4044', 0.4, 0.5)).slab(o, 0.12, 0.014); for (const y of [0, Math.PI]) s.at(0, 1.26, 0, (q) => q.use({ c: [0.9, 0.9, 0.9], r: 0.15, m: 0 }).print(0.13, 0.18, at.meter, 0, 0, 0.0615), { y }); });
const regs = (r: Rng, at: Prints['at']): Shape => sculpt((s) => { s.use(GALV).slab([[-0.03, 0], [0.03, 0], [0.03, 2.75], [-0.03, 2.75]], 0.022, 0.003).box(0.014, 2.7, 0.03, 0, 1.37, 0.012, 0.002); const p = r.pick([['nostanding'], ['parking', 'nostanding'], ['parking'], ['busstop']]); p.forEach((k, i) => { const y = 2.5 - i * 0.48; s.at(0, y, 0, (q) => sign(q, 0.3, 0.45, at[k], 0, 0, 0.032, { both: true }), { y: Math.PI / 2 }); }); });
const bags = (r: Rng): Shape => sculpt((s) => {
  for (let i = 0; i < 6; i++) { const rad = r.range(0.2, 0.3), up = i > 3, x = (i - 1.7) * 0.36 + (up ? -1.05 : 0), g = new Float32Array(64); for (let k = 0; k < 64; k++) g[k] = r.range(0.88, 1.1); s.use(skin(r.chance(0.8) ? '#0e0e10' : '#c9c6bd', 0.24)); s.at(x, rad * 0.62 + (up ? 0.3 : 0), r.range(-0.12, 0.12), (q) => { const P: number[] = [], N: number[] = [], I: number[] = [], a = 10, b = 7; for (let j = 0; j <= b; j++) for (let k = 0; k <= a; k++) { const th = (j / b) * Math.PI, ph = (k / a) * Math.PI * 2, kk = g[(j * 9 + (k % a) * 5) % 64], n = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)], crease = 1 + 0.05 * Math.sin(ph * 5 + j); P.push(n[0] * rad * kk * crease, n[1] * rad * 0.72 + (j === 0 ? 0.09 : j === 1 ? 0.012 : 0), n[2] * rad * kk * crease); N.push(n[0] + (kk - 1) * 3, n[1], n[2] - (kk - 1) * 3); } for (let j = 0; j < b; j++) for (let k = 0; k < a; k++) { const c = j * (a + 1) + k; I.push(c, c + a + 1, c + a + 2, c, c + a + 2, c + 1); } q.raw(P, N, I); }, { y: r.range(0, 6) }); }
  s.use(skin('#8a6a44', 0.8)).box(0.5, 0.34, 0.06, 0.72, 0.2, 0.1, 0.006).box(0.46, 0.4, 0.05, 0.74, 0.22, 0.18, 0.006);
});
const cabinet = (at: Prints['at']): Shape => sculpt((s) => { const G = skin('#5d6664', 0.5, 0.5); s.use(CONCRETE).box(0.78, 0.12, 0.56, 0, 0.06, 0, 0.02).use(G).box(0.7, 1.3, 0.48, 0, 0.77, 0, 0.018).box(0.76, 0.05, 0.54, 0, 1.44, 0, 0.015).box(0.62, 1.16, 0.02, 0, 0.77, 0.245, 0.006).use(BLACK).box(0.03, 0.16, 0.03, 0.25, 0.8, 0.262, 0.006); for (let i = 0; i < 5; i++) s.box(0.34, 0.014, 0.012, 0, 0.3 + i * 0.035, 0.257, 0.002); s.use({ c: [G.c[0] * 1.9, G.c[1] * 1.9, G.c[2] * 1.9], r: 0.5, m: 0.3 }).print(0.56, 0.28, at.graffiti, 0, 0.98, 0.2565); });
const stack = (): Shape => sculpt((s) => { const O = skin('#cf4a12', 0.5), W = skin('#cfcac0', 0.5); s.use(IRON2).lathe([[0.52, 0], [0.52, 0.05], [0.4, 0.07], [0.37, 0.16]], 18, { crease: 0.5 }); for (let i = 0; i < 9; i++) s.use(i % 2 ? W : O).lathe([[0.33, 0.12 + i * 0.29], [0.33, 0.12 + (i + 1) * 0.29]], 20); s.use(O).lathe([[0.33, 2.73], [0.355, 2.735], [0.355, 2.79], [0.3, 2.79], [0.3, 2.3]], 20, { crease: 0.5 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s.at(Math.sin(a) * 0.45, 0.06, Math.cos(a) * 0.45, (q) => q.use(GALV).rod(0.022, 0, 0.05, 6)); } });
const cone = (): Shape => sculpt((s) => { s.use(ORANGE).box(0.38, 0.03, 0.38, 0, 0.015, 0, 0.01).lathe([[0.14, 0.03], [0.1, 0.27]], 14).use(WHITE).lathe([[0.1, 0.27], [0.077, 0.41]], 14).use(ORANGE).lathe([[0.077, 0.41], [0.06, 0.52]], 14).use(WHITE).lathe([[0.06, 0.52], [0.047, 0.6]], 14).use(ORANGE).lathe([[0.047, 0.6], [0.028, 0.71], [0, 0.715]], 14); });
const barrier = (at: Prints['at']): Shape => sculpt((s) => { for (const x of [-0.75, 0.75]) for (const k of [-1, 1]) s.use(WOOD).at(x, 0, 0, (q) => q.box(0.07, 1.06, 0.035, 0, 0.5, k * 0.16, 0.006), { x: k * -0.3 }); for (const y of [0.9, 0.52]) for (const k of [-1, 1]) s.use({ c: [0.85, 0.85, 0.85], r: 0.4, m: 0 }).at(0, y, k * (0.05 + (0.98 - y) * 0.31), (q) => q.box(1.76, 0.2, 0.02, 0, 0, -0.012, 0.004).print(1.74, 0.19, at.stripes), { y: k > 0 ? 0 : Math.PI, x: -0.3 }); s.use(YELLOW).box(0.16, 0.2, 0.09, 0.75, 1.12, 0, 0.02).use(lit('#ffa01e', 7)).at(0.75, 1.3, 0.05, (q) => q.rod(0.08, -0.1, 0, 12), { x: Math.PI / 2 }); });
const bollard = (): Shape => sculpt((s) => { s.use(STEEL).lathe([[0.13, 0], [0.13, 0.02], [0.1, 0.03], [0.1, 0.74]], 14, { crease: 0.5 }).use(lit('#ffd9a0', 3.4)).lathe([[0.092, 0.74], [0.092, 0.79]], 14).use(STEEL).lathe([[0.1, 0.79], [0.1, 0.9], [0.09, 0.925], [0, 0.93]], 14, { crease: 0.5 }); });
/** The hoop-armed bench of every New York park. Its back is towards +z. */
export const bench = (long = 1.9): Shape => sculpt((s) => { const slat = (y: number, z: number, tilt: number) => s.at(0, y, z, (q) => q.use(WOOD).box(long, 0.028, 0.075, 0, 0, 0, 0.007), { x: tilt }); for (let i = 0; i < 5; i++) slat(0.43 + (i === 0 ? -0.012 : 0), -0.24 + i * 0.09, 0.05); for (let i = 0; i < 4; i++) slat(0.54 + i * 0.1, 0.23 + i * 0.035, 1.27); for (const x of [-long / 2 + 0.1, 0, long / 2 - 0.1]) { s.use(IRON).tube(curve([[x, 0, -0.27], [x, 0.3, -0.26], [x, 0.6, -0.24], [x, 0.7, -0.05], [x, 0.6, 0.12], [x, 0.42, 0.16], [x, 0.2, 0.2], [x, 0, 0.27]], 16), 0.019, 6).tube(curve([[x, 0.41, -0.26], [x, 0.4, 0.14], [x, 0.6, 0.27], [x, 0.9, 0.36]], 8), 0.014, 5); } });
const guard = (): Shape => sculpt((s) => { s.use(IRON); const w = 0.85, d = 0.6; for (const [a, b] of [[[-w, -d], [w, -d]], [[-w, -d], [-w, d]], [[w, -d], [w, d]]] as const) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 0.21); for (const y of [0.1, 0.36]) s.tube([[a[0], y, a[1]], [b[0], y, b[1]]], 0.011, 4); for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; s.tube([[x, 0, z], [x, 0.44, z]], i % n ? 0.007 : 0.013, 4); } } });

/** Bus shelter: steel frame and roof, glass elsewhere (`glass` is its own shape), a poster lit from behind at the end. 4.2 m long. */
export const shelter = (at: Prints['at'], poster: number): { frame: Shape; glass: Shape } => ({
  frame: sculpt((s) => {
    const F = skin('#2a2e31', 0.34, 0.7); for (const x of [-2.02, -0.68, 0.68]) s.use(F).box(0.075, 2.45, 0.075, x, 1.225, 0.5, 0.012); for (const x of [-2.02, 0.68]) s.box(0.06, 2.45, 0.06, x, 1.225, -0.45, 0.012);
    s.box(4.35, 0.1, 1.34, 0, 2.5, 0.02, 0.03).box(4.4, 0.16, 0.04, 0, 2.52, -0.65, 0.01).use(lit('#fff0d8', 2.6)).box(2.4, 0.02, 0.07, -0.6, 2.442, 0, 0.004); s.at(0, 2.52, -0.672, (q) => q.use({ c: [0.9, 0.9, 0.9], r: 0.4, m: 0, g: 1.4 }).print(3.4, 0.13, at.shelter), { y: Math.PI });
    for (const y of [0.32, 2.3]) s.use(F).box(2.75, 0.05, 0.03, -0.67, y, 0.5, 0.008); s.use(WOOD).box(1.9, 0.04, 0.34, -0.9, 0.47, 0.24, 0.01).use(F).box(0.05, 0.46, 0.28, -1.6, 0.23, 0.24, 0.01).box(0.05, 0.46, 0.28, -0.2, 0.23, 0.24, 0.01);
    // The lit poster closes the end where the bus comes from.
    s.use(F).box(0.2, 2.2, 1.34, 2.03, 1.16, 0.02, 0.025); for (const k of [-1, 1]) s.at(2.03 + k * 0.104, 1.2, 0.02, (q) => q.use({ c: [1, 1, 1], r: 0.12, m: 0, g: 1.75 }).print(1.16, 1.76, at['poster' + ((poster + (k > 0 ? 1 : 0)) % 4)]), { y: (k * Math.PI) / 2 });
  }),
  glass: sculpt((s) => { const G = skin('#0e1413', 0.05); s.use(G); for (const x of [-1.35, 0]) s.box(1.24, 1.92, 0.012, x, 1.31, 0.5, 0.002); s.box(0.012, 1.92, 0.86, -2.02, 1.31, 0.02, 0.002); }),
});

const cart = (at: Prints['at']): Shape => sculpt((s) => {
  s.use(STEEL).box(2.0, 0.72, 0.86, 0, 0.78, 0, 0.02).box(2.14, 0.035, 1.0, 0, 1.15, 0, 0.01).box(0.7, 0.32, 0.6, -0.55, 1.34, 0.06, 0.02).rod(0.0, 0, 0); for (const k of [-1, 1]) for (const x of [-0.7, 0.7]) s.at(x, 0.24, k * 0.4, (q) => q.use(RUBBER).lathe([[0, -0.04], [0.19, -0.04], [0.225, -0.02], [0.225, 0.02], [0.19, 0.04], [0, 0.04]], 16, { crease: 0.6 }).use(STEEL).lathe([[0.12, -0.046], [0.12, 0.046]], 10), { x: Math.PI / 2 });
  for (const y of [0, Math.PI]) s.at(0, 0.8, 0, (q) => q.use({ c: [0.9, 0.9, 0.9], r: 0.4, m: 0 }).print(1.86, 0.46, at.cart, 0, 0, 0.434), { y }); s.at(-1.0, 0.8, 0, (q) => q.print(0.6, 0.42, at.menu, 0, 0, 0.006), { y: -Math.PI / 2 }).at(1.0, 0.8, 0, (q) => q.print(0.6, 0.42, at.menu, 0, 0, 0.006), { y: Math.PI / 2 });
  // Lit glass box with pretzels, pots, bottles.
  s.use(STEEL); for (const x of [0.06, 0.86]) for (const z of [-0.3, 0.3]) s.box(0.018, 0.5, 0.018, x, 1.41, z, 0.003); s.box(0.86, 0.03, 0.66, 0.46, 1.67, 0, 0.008).use(lit('#ffc476', 6)).box(0.7, 0.02, 0.05, 0.46, 1.645, 0, 0.004); const PZ = skin('#8a4a17', 0.45); for (let i = 0; i < 4; i++) for (const y of [1.25, 1.42]) s.at(0.18 + i * 0.19, y, 0, (q) => q.use(PZ).tube(ringAt(0.065, 0, 10), 0.016, 5, false), { x: 1.2 }); for (const x of [-0.72, -0.4]) s.at(x, 1.5, 0.06, (q) => q.use(STEEL).rod(0.13, 0, 0.13, 14).ball(0.12, 0.13, 12, 0.3)); for (let i = 0; i < 5; i++) s.at(-0.1 - i * 0.07, 1.165, -0.36, (q) => q.use(skin(['#a51e17', '#d9a01a', '#ece4d0', '#4c7a2e', '#a51e17'][i], 0.3)).rod(0.028, 0, 0.15, 8).rod(0.009, 0.15, 0.2, 6));
  // Umbrella in eight sails, a little faded.
  s.use(STEEL).rod(0.02, 1.1, 2.62, 8); for (let i = 0; i < 8; i++) s.use(i % 2 ? skin('#c99a1c', 0.7) : skin('#8f1d18', 0.7)).lathe([[1.24, 2.1], [1.26, 2.22], [0.95, 2.37], [0.5, 2.52], [0, 2.62]], 3, { from: (i / 8) * Math.PI * 2, to: ((i + 1) / 8) * Math.PI * 2, crease: 0.9 }); s.use(STEEL).ball(0.03, 2.64, 8); s.at(-1.16, 0.3, 0.2, (q) => q.use(WHITE).lathe([[0.13, 0], [0.14, 0.04], [0.14, 0.4], [0.09, 0.47], [0.05, 0.48], [0.05, 0.54], [0, 0.54]], 12, { crease: 0.7 }));
});

/** All the small things by name; more than one of a kind where a row of equals would show. */
export function furniture(at: Prints['at']): Record<string, Shape[]> {
  const v = (n: number, f: (r: Rng) => Shape) => Array.from({ length: n }, (_, i) => f(rng(700 + i * 37)));
  return { hydrant: [hydrant(false), hydrant(false), hydrant(true)], bin: v(3, bin), postbox: [postbox(at)], news: v(4, (r) => newsRow(r, at)), rack: v(5, rack), callbox: [callbox(at)], meter: [meter(at)], regs: v(5, (r) => regs(r, at)), bags: v(3, bags), cabinet: [cabinet(at)], stack: [stack()], cone: [cone()], barrier: [barrier(at)], bollard: [bollard()], bench: [bench()], guard: [guard()], cart: [cart(at)] };
}

/** A builder's shed over the pavement. Runs along x from 0 to `len`; the kerb is at z 0 and the houses at z `deep`. */
export const scaffold = (len: number, deep: number, at: Prints['at']): Shape => sculpt((s) => {
  const P = skin('#5c4a3a', 0.6, 0.5), n = Math.round(len / 2.5), z0 = 0.5, z1 = deep - 0.35, roof = 2.95; for (let i = 0; i <= n; i++) { const x = (i / n) * len; for (const z of [z0, z1]) { s.at(x, 0, z, (q) => q.use(P).rod(0.032, 0.02, roof, 8).use(WOOD).box(0.26, 0.04, 0.26, 0, 0.02, 0, 0.006).use(GALV).rod(0.07, 0.04, 0.055, 8)); if (i < n) { const x2 = x + len / n, up = i % 2 === 0; s.use(P).tube([[x, up ? 0.7 : 2.6, z], [x2, up ? 2.6 : 0.7, z]], 0.018, 5).tube([[x, 2.2, z], [x2, 2.2, z]], 0.022, 6); } } s.use(P).tube([[x, roof - 0.35, z0], [x, roof - 0.35, z1]], 0.026, 6); }
  for (const z of [z0, (z0 + z1) / 2, z1]) s.use(skin('#4b4d4c', 0.5, 0.6)).box(len + 0.3, 0.2, 0.1, len / 2, roof + 0.1, z, 0.01); s.use(WOOD); for (let i = 0; i < Math.round(deep / 0.27); i++) s.box(len + 0.4, 0.045, 0.255, len / 2, roof + 0.225, 0.14 + i * 0.27, 0.006);
  // Painted boards above the edge, plastered with bills.
  const m = Math.round(len / 4); for (let i = 0; i < m; i++) { const x = ((i + 0.5) / m) * len, w = len / m; s.use(skin('#17402b', 0.55)).box(w - 0.01, 1.05, 0.03, x, roof + 0.78, 0.12, 0.006); s.at(x, roof + 0.72, 0.1, (q) => q.use({ c: [0.75, 0.75, 0.75], r: 0.55, m: 0 }).print(w * 0.96, 0.9, at.hoarding), { y: Math.PI }); }
  s.at(len * 0.18, 1.6, z0 - 0.045, (q) => q.use({ c: [0.9, 0.9, 0.9], r: 0.5, m: 0 }).print(0.3, 0.4, at.permit), { y: Math.PI }); for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n) * len; s.at(x, roof - 0.12, deep * 0.5, (q) => q.use(BLACK).rod(0.03, 0, 0.1, 6).use(lit('#ffdca8', 9)).ball(0.055, -0.045, 8)); }
});
