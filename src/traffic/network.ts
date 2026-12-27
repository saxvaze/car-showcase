import { LANES, NODES, WAY, type Lane, type Node, type Side } from '../city/plan';

/** The lanes of the plan joined up: how a car gets over a crossing. Used by the traffic and by the self-driving film car. */

/** A line on the ground with its length worked out, so that it can be driven at an even speed. */
export class Curve {
  readonly xs: Float64Array; readonly zs: Float64Array; readonly ss: Float64Array; readonly length: number; readonly n: number;
  constructor(points: ArrayLike<number>) {
    const n = (this.n = points.length / 2); this.xs = new Float64Array(n); this.zs = new Float64Array(n); this.ss = new Float64Array(n);
    for (let i = 0; i < n; i++) { this.xs[i] = points[i * 2]; this.zs[i] = points[i * 2 + 1]; if (i) this.ss[i] = this.ss[i - 1] + Math.hypot(this.xs[i] - this.xs[i - 1], this.zs[i] - this.zs[i - 1]); }
    this.length = this.ss[n - 1];
  }
  /** Where it is after `s` metres, and which way it goes there. Runs on straight past both ends. */
  at(s: number, out: Point): Point {
    const { xs, zs, ss, n } = this; let a = 0, b = n - 1;
    if (s >= this.length) a = n - 2; else if (s <= 0) a = 0; else while (b - a > 1) { const m = (a + b) >> 1; if (ss[m] <= s) a = m; else b = m; }
    const l = ss[a + 1] - ss[a] || 1, k = (s - ss[a]) / l, dx = (xs[a + 1] - xs[a]) / l, dz = (zs[a + 1] - zs[a]) / l;
    out.x = xs[a] + dx * l * k; out.z = zs[a] + dz * l * k; out.dx = dx; out.dz = dz; return out;
  }
}
export interface Point { x: number; z: number; /** The way it goes, a unit step. */ dx: number; dz: number }

export type TurnKind = 'straight' | 'right' | 'left';
/** The way over a crossing from one lane into another. */
export interface Turn { id: number; node: Node; from: Lane; to: Lane; kind: TurnKind; curve: Curve; /** The tightest radius on it. */ radius: number; /** Turns that get in each other's way, by id, and how far along such a turn a tail has to be to be out of mine. */ foes: Map<number, number> }

const ORDER: Side[] = ['n', 'e', 's', 'w'];
export const kindOf = (from: Side, to: Side): TurnKind | 'back' => (['straight', 'right', 'back', 'left'] as const)[(ORDER.indexOf(to) - ORDER.indexOf(from) + 4) % 4];
export const laneOf = (from: Node, way: Side, index: number) => { const list = LANES.filter((l) => l.from === from && l.way === way); return list[Math.min(index, list.length - 1)]; };
/** The lane beside this one that goes the same way, if there is one. */
export const beside = (l: Lane): Lane | null => LANES.find((o) => o !== l && o.from === l.from && o.way === l.way) ?? null;

/** A bend that tightens towards its middle, the way a big steering wheel is wound on and off. */
export function bend(x0: number, z0: number, a: Side, x1: number, z1: number, b: Side, ease = 0.6, steps = 28): number[] {
  const p = WAY[a], q = WAY[b], across = a === b ? 0.4 : ease, l0 = Math.abs((x1 - x0) * p.x + (z1 - z0) * p.z) * across, l1 = Math.abs((x1 - x0) * q.x + (z1 - z0) * q.z) * across, out: number[] = [];
  const ax = x0 + p.x * l0, az = z0 + p.z * l0, bx = x1 - q.x * l1, bz = z1 - q.z * l1;
  for (let i = 0; i <= steps; i++) { const t = i / steps, u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t; out.push(k0 * x0 + k1 * ax + k2 * bx + k3 * x1, k0 * z0 + k1 * az + k2 * bz + k3 * z1); }
  return out;
}

export function tightest(c: Curve): number {
  let r = Infinity;
  for (let i = 1; i < c.n - 1; i++) { const ax = c.xs[i] - c.xs[i - 1], az = c.zs[i] - c.zs[i - 1], bx = c.xs[i + 1] - c.xs[i], bz = c.zs[i + 1] - c.zs[i], turn = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); if (turn > 1e-6) r = Math.min(r, (Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2 / turn); }
  return r;
}

export const TURNS: Turn[] = [];
/** What can be done at the end of a lane, by lane id. */
export const TURNS_FROM: Turn[][] = LANES.map(() => []);
for (const from of LANES) {
  const node = from.to, lanes = from.way === 'n' || from.way === 's' ? 2 : 1, ways = node.arms.filter((a) => kindOf(from.way, a) !== 'back');
  // The inner lane goes on or left, the outer one goes on or right; where that leaves nothing, anything is allowed.
  const proper = ways.filter((a) => { const k = kindOf(from.way, a); return lanes === 1 || k === 'straight' || (from.index === 0 ? k === 'left' : k === 'right'); });
  for (const way of proper.length ? proper : ways) {
    const kind = kindOf(from.way, way) as TurnKind, to = laneOf(node, way, kind === 'straight' ? from.index : kind === 'right' ? 1 : 0), curve = new Curve(bend(from.x1, from.z1, from.way, to.x0, to.z0, way));
    const t: Turn = { id: TURNS.length, node, from, to, kind, curve, radius: tightest(curve), foes: new Map() }; TURNS.push(t); TURNS_FROM[from.id].push(t);
  }
}
for (const node of NODES) {
  const here = TURNS.filter((t) => t.node === node);
  for (const a of here) for (const b of here) {
    if (a.id >= b.id || a.from === b.from) continue; // cars from one lane follow each other anyway
    let lastA = -1, lastB = -1; for (let i = 0; i < a.curve.n; i++) for (let j = 0; j < b.curve.n; j++) if (Math.hypot(a.curve.xs[i] - b.curve.xs[j], a.curve.zs[i] - b.curve.zs[j]) < 2.9) { lastA = Math.max(lastA, a.curve.ss[i]); lastB = Math.max(lastB, b.curve.ss[j]); }
    if (lastA >= 0) { a.foes.set(b.id, lastB); b.foes.set(a.id, lastA); }
  }
}
