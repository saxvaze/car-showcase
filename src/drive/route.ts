import { WAY, nodeAt, type Lane, type Node, type Side } from '../city/plan';
import { lerp, smooth, turn } from '../core/math';
import { TURNS_FROM, beside, laneOf, type Point, type Turn, type TurnKind } from '../traffic/network';

/** A line for the back axle: where, which way the car faces there, and how sharply it bends (+ is left). */
export interface Spot { x: number; z: number; yaw: number; k: number }
/** A stop line on a track: where the nose has to wait, whose lights count, and where the crossing is behind the car. */
export interface Mark { s: number; end: number; node: Node; axis: 'av' | 'st'; way: Side; kind: TurnKind }
export interface Sign { from: number; to: number; side: 'left' | 'right' }

const STEP = 0.5;
/** A line cut into even pieces. `dir` -1 is driven backwards. */
export class Track {
  length = 0; marks: Mark[] = []; signs: Sign[] = [];
  private out: Spot = { x: 0, z: 0, yaw: 0, k: 0 };
  constructor(readonly spots: Spot[], readonly closed = false, readonly dir: 1 | -1 = 1) { this.length = (closed ? spots.length : spots.length - 1) * STEP; }
  /** Read it at once: the answer is overwritten by the next question. */
  at(s: number): Spot {
    const { spots, out, closed } = this, n = spots.length; let x = s / STEP; if (closed) x = ((x % n) + n) % n; else x = Math.min(Math.max(x, 0), n - 1.0001);
    const i = Math.floor(x), t = x - i, a = spots[i], b = spots[(i + 1) % n]; out.x = lerp(a.x, b.x, t); out.z = lerp(a.z, b.z, t); out.yaw = a.yaw + turn(a.yaw, b.yaw) * t; out.k = lerp(a.k, b.k, t); return out;
  }
  /** Where on the track a point is, looked for around `s`. */
  find(x: number, z: number, s: number, back: number, ahead: number): number {
    let best = Infinity, at = s; for (let u = s - back; u <= s + ahead; u += STEP) { if (!this.closed && (u < 0 || u > this.length)) continue; const p = this.at(u), d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; at = u; } }
    const p = this.at(at); return at + (-(x - p.x) * Math.sin(p.yaw) - (z - p.z) * Math.cos(p.yaw)) * this.dir;
  }
  /** Metres left of the track. */
  aside(x: number, z: number, s: number): number { const p = this.at(s); return -(x - p.x) * Math.cos(p.yaw) + (z - p.z) * Math.sin(p.yaw); }
  /** Metres from s to the next place, round the loop if there is one. */
  ahead(s: number, to: number) { const d = to - s; return this.closed ? ((d % this.length) + this.length) % this.length : d; }
}

/** Puts lanes, lane changes and bends one after another, then cuts them into even pieces. */
export class Paver {
  private raw: number[] = []; private s = 0; marks: Mark[] = []; signs: Sign[] = [];
  get length() { return this.s; }
  private put(x: number, z: number) { const n = this.raw.length; if (n) { const d = Math.hypot(x - this.raw[n - 2], z - this.raw[n - 1]); if (d < 0.02) return; this.s += d; } this.raw.push(x, z); }
  /** From metre `a` to `b` of a lane, moving over to the lane beside it on the way if asked. */
  lane(l: Lane, a: number, b: number, over: Lane | null = null, from = 16, long = 36) {
    const w = WAY[l.way], ox = over ? over.x0 - l.x0 : 0, oz = over ? over.z0 - l.z0 : 0, at = this.s;
    for (let s = a; ; s = Math.min(b, s + STEP)) { const k = over ? smooth(0, 1, (s - from) / long) : 0; this.put(l.x0 + w.x * s + ox * k, l.z0 + w.z * s + oz * k); if (s >= b) break; }
    if (over) this.signs.push({ from: at + Math.max(0, from - 14 - a), to: at + from + long * 0.75 - a, side: ox * -w.z + oz * w.x > 0 ? 'right' : 'left' });
  }
  turn(t: Turn) {
    const c = t.curve, s0 = this.s, p: Point = { x: 0, z: 0, dx: 0, dz: 0 }; for (let s = 0; s <= c.length; s += STEP) { c.at(s, p); this.put(p.x, p.z); } c.at(c.length, p); this.put(p.x, p.z);
    this.marks.push({ s: s0, end: this.s, node: t.node, axis: t.from.way === 'n' || t.from.way === 's' ? 'av' : 'st', way: t.from.way, kind: t.kind }); if (t.kind !== 'straight') this.signs.push({ from: s0 - 34, to: this.s - 1, side: t.kind });
  }
  done(closed: boolean): Track {
    const { raw } = this, n = Math.max(2, Math.round(this.s / STEP)), size = this.s / n, xs: number[] = [], zs: number[] = []; let i = 0, gone = 0;
    for (let k = 0; k < (closed ? n : n + 1); k++) { const want = k * size; for (;;) { const l = Math.hypot(raw[i * 2 + 2] - raw[i * 2], raw[i * 2 + 3] - raw[i * 2 + 1]); if (gone + l >= want - 1e-9 || i * 2 + 4 >= raw.length) { const t = Math.min(1, (want - gone) / (l || 1)); xs.push(lerp(raw[i * 2], raw[i * 2 + 2], t)); zs.push(lerp(raw[i * 2 + 1], raw[i * 2 + 3], t)); break; } gone += l; i++; } }
    const m = xs.length, wrap = (j: number) => (closed ? (j + m) % m : Math.min(m - 1, Math.max(0, j)));
    const yaw = xs.map((_, j) => { const a = wrap(j - 2), b = wrap(j + 2); return Math.atan2(xs[a] - xs[b], zs[a] - zs[b]); }), k = yaw.map((_, j) => { const a = wrap(j - 2), b = wrap(j + 2); return turn(yaw[a], yaw[b]) / (((b - a + m) % m || 4) * size); });
    const t = new Track(xs.map((x, j) => ({ x, z: zs[j], yaw: yaw[j], k: k[j] })), closed), f = STEP / size; t.marks = this.marks.map((q) => ({ ...q, s: q.s * f, end: q.end * f })); t.signs = this.signs.map((q) => ({ ...q, from: q.from * f, to: q.to * f })); return t;
  }
}

/** One piece of the tour: the lane it comes in on, the lane it leaves by, and where on the track the first one begins. */
export interface Leg { lane: Lane; out: Lane; s: number }
export interface Tour extends Track { legs: Leg[] }
const CHANGE = { from: 16, long: 36 };

/** The whole round as one closed line. Right turns leave from the outer lane, left turns from the inner one. */
export function tourTrack(route: [number, number][]): Tour {
  const n = route.length, way = (i: number): Side => { const [a, b] = route[((i % n) + n) % n], [c, d] = route[(i + 1) % n]; return c > a ? 'e' : c < a ? 'w' : d > b ? 's' : 'n'; };
  const node = (i: number) => nodeAt(...route[((i % n) + n) % n]), kind = (i: number) => (['straight', 'right', 'back', 'left'] as const)[(['n', 'e', 's', 'w'].indexOf(way(i)) - ['n', 'e', 's', 'w'].indexOf(way(i - 1)) + 4) % 4];
  // Which lane each piece begins and ends in. Twice round, so that the end fits the beginning.
  const ins: number[] = [], outs: number[] = []; let index = 0;
  for (let i = 0; i < n * 2; i++) { const k = kind(i), next = kind(i + 1); if (k === 'right') index = 1; else if (k === 'left') index = 0; ins[i % n] = index; index = next === 'right' ? 1 : next === 'left' ? 0 : index; outs[i % n] = index; }
  const p = new Paver(), legs: Leg[] = [];
  for (let i = 0; i < n; i++) {
    const lane = laneOf(node(i), way(i), ins[i]), out = laneOf(node(i), way(i), outs[i]), s = p.length; p.lane(lane, 0, lane.length, out === lane ? null : out, CHANGE.from, CHANGE.long);
    legs.push({ lane, out, s }); const t = TURNS_FROM[out.id].find((q) => q.to.way === way(i + 1)); if (!t) throw new Error(`no way from ${route[i]} on`); p.turn(t);
  }
  const f = p.length, track = p.done(true) as Tour; track.legs = legs.map((l) => ({ ...l, s: (l.s / f) * track.length })); return track;
}

/** From metre `s` of any lane to the tour, over as few crossings as possible. `joins` is where on the tour it ends. */
export function approach(tour: Tour, lane: Lane, s: number): { track: Track | null; joins: number } {
  const here = tour.legs.find((l) => (l.lane === lane && (l.out === lane || s < CHANGE.from - 2)) || (l.out === lane && s > CHANGE.from + CHANGE.long)); if (here) return { track: null, joins: here.s + s };
  const from = new Map<number, Turn | null>([[lane.id, null]]), queue = [lane]; let end: Leg | undefined, last = lane;
  while (queue.length && !end) { const l = queue.shift()!; for (const t of TURNS_FROM[l.id]) if (!from.has(t.to.id)) { from.set(t.to.id, t); const leg = tour.legs.find((g) => g.lane === t.to); if (leg) { end = leg; last = t.to; break; } queue.push(t.to); } }
  const turns: Turn[] = []; for (let t = from.get(last.id); t; t = from.get(t.from.id)) turns.unshift(t);
  const p = new Paver(); turns.forEach((t, i) => { p.lane(t.from, i ? 0 : s, t.from.length); p.turn(t); }); return { track: p.done(false), joins: end!.s };
}
export { beside };
