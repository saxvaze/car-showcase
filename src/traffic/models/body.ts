import { smooth } from '../../core/math';
import { Curve, hit, inside, join, normalOf, type Field, type Pt, type V3 } from './shell';

/** A pressed line along the side: height, how far it stands out, and how fast that fades above and below it. */
export interface Crease { y: Pt[]; out: Pt[]; up: number; down: number }
/** A hollow or a bulge: middle, size, depth (negative stands out). */
export interface Dent { x: number; y: number; w: number; h: number; deep: number; /** Height gained per metre forward. */ rise?: number }

/** A car as a handful of lines. Metres, x forward from midway between the axles. */
export interface Form {
  axle: number; wheel: number; tyre: number; track: number; arch: number;
  /** Side view on the middle line, nose to tail. The windscreen and the roof are part of it. */
  top: Pt[]; topBlur?: number;
  /** How much lower it is 0.8 m out, and how far further back the same height is found there. */
  crown: Pt[]; bow: Pt[];
  /** Half the width, height of the belt, height of the lower edge. */
  wide: Pt[]; belt: Pt[]; low: Pt[];
  /** The side from the lower edge (0) to the belt (1), and above the belt by height; `lean` scales the latter, `shelf` is the step under the glass. */
  flank: Pt[]; cabin: Pt[]; lean: Pt[]; shelf: Pt[];
  creases?: Crease[]; dents?: Dent[];
  /** Front and rear on the middle line by height, how far they fall back 0.9 m out (square and fourth power). */
  front: Pt[]; frontBlur?: number; sweep: [number, number]; rear: Pt[]; rearBlur?: number; sweepR: [number, number];
  /** Roundness: top edge along the car; front edge on top and at the sides; rear likewise. */
  round: Pt[]; nose: [number, number]; tail: [number, number];
  /** Heights between which a corner counts as a side below and as a top above. */
  tops?: [number, number];
  /** Wheel arches pushed out, and how far that reaches. */
  flare: [number, number]; reach: number;
  /** Ridges on the bonnet: distance from the middle line at the front and at the screen, height. */
  bonnet?: { front: number; back: number; high: number; from: number; to: number };
}

export class Body {
  private c: Record<'top' | 'crown' | 'bow' | 'wide' | 'belt' | 'low' | 'flank' | 'cabin' | 'lean' | 'shelf' | 'front' | 'rear' | 'round', Curve>;
  private lines: { y: Curve; out: Curve; up: number; down: number }[];
  readonly g: Field;

  constructor(readonly f: Form) {
    this.c = { top: new Curve(f.top, f.topBlur ?? 0.055), crown: new Curve(f.crown, 0.1), bow: new Curve(f.bow, 0.12), wide: new Curve(f.wide, 0.12), belt: new Curve(f.belt, 0.12), low: new Curve(f.low, 0.05), flank: new Curve(f.flank, 0.035), cabin: new Curve(f.cabin, 0.025), lean: new Curve(f.lean, 0.1), shelf: new Curve(f.shelf, 0.1), front: new Curve(f.front, f.frontBlur ?? 0.03), rear: new Curve(f.rear, f.rearBlur ?? 0.02), round: new Curve(f.round, 0.08) };
    this.lines = (f.creases ?? []).map((l) => ({ y: new Curve(l.y, 0.12), out: new Curve(l.out, 0.1), up: l.up, down: l.down }));
    this.g = (x, y, z) => this.out(x, y, Math.abs(z));
  }

  belt(x: number) { return this.c.belt.at(x); }
  low(x: number) { return this.c.low.at(x); }
  /** Along the middle line, at the same height: undoes the bow of screens and bonnet edge. */
  back(x: number, z: number) { const q = (z / 0.8) ** 2; return x + this.c.bow.at(x) * q; }

  /** Half the width at a place in side view. */
  side(x: number, y: number): number {
    const { f, c } = this, b = c.belt.at(x), lo = c.low.at(x), h = (y - lo) / (b - lo), q = y - b;
    let s = c.wide.at(x) + c.flank.at(Math.min(1, Math.max(0, h)));
    if (q > -0.05) s += c.cabin.at(Math.max(q, 0)) * c.lean.at(x) - c.shelf.at(x) * smooth(-0.004, 0.022, q);
    for (const l of this.lines) { const o = l.out.at(x); if (o > 1e-5) { const t = y - l.y.at(x), e = 0.0045, r = Math.sqrt(t * t + e * e) - e; if (r < 0.5) s += o * Math.exp(-r / (t > 0 ? l.up : l.down)); } }
    if (f.dents) for (const d of f.dents) { const u = (x - d.x) / d.w, v = (y - d.y - (d.rise ?? 0) * (x - d.x)) / d.h, k = u * u + v * v; if (k < 9) s -= d.deep * Math.exp(-k * 1.1); }
    for (const [i, a] of [[0, f.axle], [1, -f.axle]] as const) { const d = Math.hypot(x - a, y - f.wheel) - f.arch - 0.012; if (d < f.reach) { const k = 1 - Math.max(0, d) / f.reach; s += f.flare[i] * k * k * (3 - 2 * k); } }
    return s;
  }
  /** Height of the bonnet, screens and roof. */
  over(x: number, z: number): number {
    const { c, f } = this, q = (z / 0.8) ** 2, xp = x + c.bow.at(x) * q; let y = c.top.at(xp) - c.crown.at(x) * q;
    if (f.bonnet) { const b = f.bonnet, k = smooth(b.to, b.to + 0.25, x) * smooth(b.from, b.from - 0.35, x); if (k > 0) { const t = (x - b.to) / (b.from - b.to), at = b.back + (b.front - b.back) * t, d = z - at, r = Math.sqrt(d * d + 0.00004) - 0.0063; y += b.high * k * (d > 0 ? Math.exp(-r / 0.1) : 0.35 + 0.65 * Math.exp(-r / 0.07)); } }
    return y;
  }
  /** Distance outside the top, and outside the side. Both are cut lines too: the edge of a screen runs beside the side of the car. */
  dTop(x: number, y: number, z: number) { const s = this.c.top.slope(this.back(x, z)); return (y - this.over(x, z)) / Math.sqrt(1 + s * s); }
  dSide(x: number, y: number, z: number) { const s = y > this.c.belt.at(x) + 0.03 ? this.c.cabin.slope(y - this.c.belt.at(x)) : 0; return (z - this.side(x, y)) / Math.sqrt(1 + s * s); }
  dFront(x: number, y: number, z: number) { const q = (z / 0.9) ** 2, [a, b] = this.f.sweep, s = this.c.front.slope(y), k = (2 * a * z) / 0.81; return (x - this.c.front.at(y) + a * q + b * q * q) / Math.sqrt(1 + s * s + k * k); }
  dRear(x: number, y: number, z: number) { const q = (z / 0.9) ** 2, [a, b] = this.f.sweepR, s = this.c.rear.slope(y), k = (2 * a * z) / 0.81; return (this.c.rear.at(y) + a * q + b * q * q - x) / Math.sqrt(1 + s * s + k * k); }

  private out(x: number, y: number, z: number): number {
    const { f, c } = this; let d = join(this.dTop(x, y, z), this.dSide(x, y, z), c.round.at(x));
    const [t0, t1] = f.tops ?? [0.85, 1.25], k = smooth(0.3, 0.78, z) * smooth(t1, t0, y);
    if (x > 0) d = join(d, this.dFront(x, y, z), f.nose[0] + (f.nose[1] - f.nose[0]) * k); else d = join(d, this.dRear(x, y, z), f.tail[0] + (f.tail[1] - f.tail[0]) * k);
    return join(d, c.low.at(x) - y, 0.02);
  }

  // ---- finding places on the skin ----

  /** The line where the side turns into the roof or a screen, seen from the side. */
  rail(x: number): number { let y = 1.2; for (let i = 0; i < 12; i++) y = y * 0.35 + 0.65 * this.over(x, this.side(x, y)); return y; }
  private railCurve: Curve | null = null;
  /** Distance below that line. */
  under(x: number, y: number): number { const r = (this.railCurve ??= new Curve(Array.from({ length: 121 }, (_, i): Pt => { const x = -3 + i * 0.05; return [x, this.rail(x)]; }), 0.03)), s = Math.min(2.5, Math.abs(r.slope(x))); return (y - r.at(x)) / Math.sqrt(1 + s * s); }

  at(from: V3, way: V3, far = 5): { p: V3; n: V3 } { const l = Math.hypot(...way), p = hit(this.g, from, [way[0] / l, way[1] / l, way[2] / l], far); if (!p) throw new Error(`No car at ${from.map((v) => v.toFixed(2))}`); return { p, n: normalOf(this.g, p) }; }
  /** Seen from the side, the front, the rear, above. */
  onSide(x: number, y: number) { return this.at([x, y, 1.6], [0, 0, -1]); }
  onFront(y: number, z: number) { return this.at([4, y, z], [-1, 0, 0]); }
  onRear(y: number, z: number) { return this.at([-4, y, z], [1, 0, 0]); }
  onTop(x: number, z: number) { return this.at([x, 3.4, z], [0, -1, 0]); }

  /** Round the corners: how far a point is from the middle line, counted along the front (or rear) and on along the side. */
  wrap(x: number, z: number, rear = false) { return rear ? z + Math.max(0, x - this.c.rear.at(0.8)) : z + Math.max(0, this.c.front.at(0.62) - x); }
  /** The point of the skin with that count at a height, found along the slanted line that keeps the count. */
  atWrap(w: number, y: number, rear = false): { p: V3; n: V3 } { const s = rear ? -1 : 1, X = rear ? this.c.rear.at(0.8) : this.c.front.at(0.62), way: V3 = [-s, 0, -1];
    // Above the wing the line passes over the car: come down until it meets the skin.
    for (let k = 0; k < 14; k++) { const o: V3 = [X + s * 1.2, y - k * 0.008, w + 1.2], p = hit(this.g, o, [-s * Math.SQRT1_2, 0, -Math.SQRT1_2], 5); if (p) return { p, n: normalOf(this.g, p) }; } return this.at([X + s * 1.2, y - 0.12, w + 1.2], way); }

  /** Open part of a wheel arch: negative inside. */
  archCut = (x: number, y: number, z: number): number => { const { f } = this, a = x > 0 ? f.axle : -f.axle, d = Math.hypot(x - a, Math.max(y - f.wheel, -0.1)) - f.arch; return Math.max(d, 0.56 - Math.abs(z)); };
}

/** Outline between a lower and an upper line, a left and a right end, with round corners. Negative inside. */
export const band = (r: number, u: number, v: number, u0: number, u1: number, v0: number, v1: number) => inside(r, u0 - u, u - u1, v0 - v, v - v1);
