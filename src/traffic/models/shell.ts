/**
 * The workshop for the bodies. A car is one smooth skin, given as a rule that says how far a point is outside
 * it. The rule is meshed only as finely as it bends, every normal comes from the rule itself, and windows, lamps
 * and wheel arches are cut out of the skin exactly along lines. Car space here: x forward, y up, z to the right,
 * and only the right half (z >= 0) is ever built.
 */
export type V3 = [number, number, number];
export type Pt = [number, number];
export type Field = (x: number, y: number, z: number) => number;

export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Whichever is further out, with a round join of about `r` where the two meet. Slightly squarer than a circle, so a highlight runs on without a break. */
export function join(a: number, b: number, r: number): number {
  const u = r + a, v = r + b, m = a > b ? a : b; if (u <= 0 || v <= 0) return m;
  const s = u > v ? v / u : u / v, l = (u > v ? u : v) * Math.pow(1 + Math.pow(s, 2.35), 1 / 2.35);
  return (m < -r ? m : -r) + l;
}
/** The same for several lines at once, for outlines with round corners. */
export const inside = (r: number, ...d: number[]) => d.reduce((a, b) => join(a, b, r));

/** A smooth line through points: never overshoots them, and has no kinks left that a reflection could show. */
export class Curve {
  private t: Float64Array; private a: number; private k: number; private n = 640;
  constructor(points: readonly Pt[], blur = 0.05) {
    const p = [...points].sort((u, v) => u[0] - v[0]), n = p.length, d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
    const m = p.map((_, i) => (n === 1 ? 0 : i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
    const raw = (x: number) => {
      if (x <= p[0][0]) return p[0][1] + m[0] * (x - p[0][0]); if (x >= p[n - 1][0]) return p[n - 1][1] + m[n - 1] * (x - p[n - 1][0]);
      let i = 0; while (x > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, s = 1 - t;
      return s * s * (1 + 2 * t) * p[i][1] + t * s * s * h * m[i] + t * t * (3 - 2 * t) * p[i + 1][1] - t * t * s * h * m[i + 1];
    };
    const pad = blur * 3 + 0.02, x0 = p[0][0] - pad, x1 = p[n - 1][0] + pad, N = this.n, step = (x1 - x0) / (N - 1); this.a = x0; this.k = 1 / step; this.t = new Float64Array(N);
    const w: number[] = [], reach = Math.ceil((blur * 2.6) / step); let sum = 0; for (let i = -reach; i <= reach; i++) { const g = blur > 0 ? Math.exp(-0.5 * ((i * step) / blur) ** 2) : 1; w.push(g); sum += g; }
    const long = Array.from({ length: N + 2 * reach }, (_, i) => raw(x0 + (i - reach) * step));
    for (let i = 0; i < N; i++) { let s = 0; for (let j = 0; j < w.length; j++) s += w[j] * long[i + j]; this.t[i] = s / sum; }
  }
  at(x: number): number {
    const u = (x - this.a) * this.k, t = this.t, N = this.n; if (u <= 1) return t[1] + (t[1] - t[0]) * (u - 1); if (u >= N - 2) return t[N - 2] + (t[N - 1] - t[N - 2]) * (u - N + 2);
    const i = Math.min(N - 3, u | 0), f = u - i, g = 1 - f;
    return (g * g * g * t[i - 1] + (4 - 6 * f * f + 3 * f * f * f) * t[i] + (4 - 6 * g * g + 3 * g * g * g) * t[i + 1] + f * f * f * t[i + 2]) / 6;
  }
  slope(x: number): number { return (this.at(x + 0.004) - this.at(x - 0.004)) / 0.008; }
}

/** Direction the rule grows fastest in: the normal of the skin. */
export function normalOf(g: Field, p: V3): V3 {
  const e = 0.0009, [x, y, z] = p, a = g(x + e, y - e, z - e), b = g(x - e, y - e, z + e), c = g(x - e, y + e, z - e), d = g(x + e, y + e, z + e);
  const n = unit([a - b - c + d, -a - b + c + d, -a + b - c + d]); if (Math.abs(z) < 1e-6) { n[2] = 0; return unit(n); } return n;
}

/** Where a ray from inside leaves the skin. */
export function leave(g: Field, o: V3, d: V3, guess = 1): number {
  const f = (t: number) => g(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
  let a = 0, b = guess, fa = -1, fb = f(b); let n = 0;
  // The guess is mostly a few millimetres off, so the first steps are small.
  let s = 0.006; if (fb < 0) { while (fb < 0 && n++ < 16) { a = b; fa = fb; b += s; s *= 2.2; fb = f(b); } } else { a = Math.max(0, b - s); fa = f(a); while (fa > 0 && n++ < 24) { s *= 2; b = a; fb = fa; a = Math.max(0, a - s); fa = f(a); } }
  for (let i = 0; i < 40 && b - a > 1e-6; i++) { let t = i % 3 === 2 ? (a + b) / 2 : a + ((b - a) * -fa) / (fb - fa); t = Math.min(b - (b - a) * 0.02, Math.max(a + (b - a) * 0.02, t)); const v = f(t); if (Math.abs(v) < 1e-6) return t; if (v < 0) { a = t; fa = v; } else { b = t; fb = v; } }
  return (a + b) / 2;
}

/** Where a ray from outside first meets the skin. */
export function hit(g: Field, o: V3, d: V3, far = 4): V3 | null {
  let t = 0; for (let i = 0; i < 160; i++) { const v = g(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v < 3e-5) break; t += Math.min(0.1, v * 0.7); if (t > far) return null; }
  return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
}

/** An outline to cut along: negative inside. `of` says which pieces it may take from (all by default). */
export interface Cut { name: string; f: Field; of?: string[] }
export interface Fine { /** Metres the mesh may miss the skin by. */ off: number; /** Largest turn between two corners, radians. */ bend: number; min: number; max: number; /** Metres an outline may be off. */ line: number; /** How far the shading halfway along an edge may be off, radians. */ turn: number }
/** Rays start on a line inside the car and go through a box around it. */
export interface Cage { x: number[]; y: number[]; z: number[]; spine: [number, number]; at: number; /** Without the underside. */ open?: boolean }

/** The meshed skin: corners with normals, triangles, and the piece each triangle belongs to. */
export class Skin {
  p: V3[] = []; n: V3[] = []; tri: number[] = []; piece: string[] = [];
  private o: V3[] = []; private d: V3[] = []; private r: number[] = []; private locked: boolean[] = [];
  private lines: { f: Field; v: number[] }[] = [];

  constructor(readonly g: Field, cage: Cage, readonly fine: Fine, guides: Field[] = []) {
    this.lines = guides.map((f) => ({ f, v: [] }));
    const seen = new Map<string, number>(), { x, y, z } = cage;
    const at = (a: number, b: number, c: number) => { const k = `${a},${b},${c}`; let i = seen.get(k); if (i === undefined) { const q: V3 = [x[a], y[b], z[c]], o: V3 = [Math.min(cage.spine[1], Math.max(cage.spine[0], q[0])), cage.at, 0]; i = this.shoot(o, unit(sub(q, o)), Math.hypot(...sub(q, o)) * 0.8); seen.set(k, i); } return i; };
    const quad = (a: number, b: number, c: number, d: number) => { const l = (i: number, j: number) => Math.hypot(...sub(this.p[i], this.p[j])); if (l(a, c) < l(b, d)) this.tri.push(a, b, c, a, c, d); else this.tri.push(a, b, d, b, c, d); };
    const X = x.length - 1, Y = y.length - 1, Z = z.length - 1;
    for (let i = 0; i < X; i++) for (let j = 0; j < Y; j++) quad(at(i, j, Z), at(i + 1, j, Z), at(i + 1, j + 1, Z), at(i, j + 1, Z));
    for (let i = 0; i < X; i++) for (let k = 0; k < Z; k++) { quad(at(i, Y, k), at(i, Y, k + 1), at(i + 1, Y, k + 1), at(i + 1, Y, k)); if (!cage.open) quad(at(i, 0, k), at(i + 1, 0, k), at(i + 1, 0, k + 1), at(i, 0, k + 1)); }
    for (let j = 0; j < Y; j++) for (let k = 0; k < Z; k++) { quad(at(X, j, k), at(X, j + 1, k), at(X, j + 1, k + 1), at(X, j, k + 1)); quad(at(0, j, k), at(0, j, k + 1), at(0, j + 1, k + 1), at(0, j + 1, k)); }
    this.piece = new Array(this.tri.length / 3).fill('skin'); this.refine();
  }

  private shoot(o: V3, d: V3, guess: number): number {
    const t = leave(this.g, o, d, guess), p = plus(o, d, t), i = this.p.length;
    this.p.push(p); this.n.push(normalOf(this.g, p)); this.o.push(o); this.d.push(d); this.r.push(t); this.locked.push(false); for (const l of this.lines) l.v.push(l.f(p[0], p[1], p[2])); return i;
  }
  private between(a: number, b: number, t: number) { return this.shoot(mix3(this.o[a], this.o[b], t), unit(mix3(this.d[a], this.d[b], t)), this.r[a] + (this.r[b] - this.r[a]) * t); }

  /** Splits every edge that misses the skin, turns too far, or crosses an outline that bends. */
  private refine() {
    const { off, bend, min, max, line, turn } = this.fine, cos = Math.cos(bend), calm = Math.cos(turn), done = new Map<number, number>(), K = 1 << 20;
    for (let round = 0; round < 9; round++) {
      let any = false; const half = new Map<number, number>();
      const mid = (a: number, b: number) => {
        const k = a < b ? a * K + b : b * K + a; if (done.has(k)) return -1; const h = half.get(k); if (h !== undefined) return h;
        const A = this.p[a], B = this.p[b], len = Math.hypot(...sub(A, B)); if (len < min) { done.set(k, 1); return -1; }
        // Nobody looks at the underside.
        if (this.n[a][1] < -0.5 && this.n[b][1] < -0.5 && len < 0.6) { done.set(k, 1); return -1; }
        const m = this.between(a, b, 0.5), M = this.p[m], miss = Math.abs(dot(sub(M, mix3(A, B, 0.5)), this.n[m]));
        let split = len > max || miss > off || (dot(this.n[a], this.n[b]) < cos && len > min * 2.2);
        // A mirror image breaks where the shading between two corners is not the shading of the shape.
        if (!split && len > min * 1.6 && this.n[m][1] > -0.4) split = dot(unit(plus(this.n[a], this.n[b])), this.n[m]) < calm;
        if (!split) for (const l of this.lines) { const u = l.v[a], v = l.v[b], w = l.v[m]; if (Math.min(Math.abs(u), Math.abs(v), Math.abs(w)) < len * 0.7 && Math.abs(w - (u + v) / 2) > line) { split = true; break; } }
        if (!split) { this.p.pop(); this.n.pop(); this.o.pop(); this.d.pop(); this.r.pop(); this.locked.pop(); for (const l of this.lines) l.v.pop(); done.set(k, 1); return -1; }
        half.set(k, m); any = true; return m;
      };
      const out: number[] = [], t = this.tri;
      // Every edge is judged first: a triangle may only be cut once all three answers are known.
      for (let i = 0; i < t.length; i += 3) { mid(t[i], t[i + 1]); mid(t[i + 1], t[i + 2]); mid(t[i + 2], t[i]); }
      const got = (a: number, b: number) => half.get(a < b ? a * K + b : b * K + a) ?? -1;
      for (let i = 0; i < t.length; i += 3) this.split(t[i], t[i + 1], t[i + 2], got(t[i], t[i + 1]), got(t[i + 1], t[i + 2]), got(t[i + 2], t[i]), out);
      this.tri = out; if (!any) break;
    }
    this.piece = new Array(this.tri.length / 3).fill('skin');
  }

  private far(a: number, b: number) { const p = this.p[a], q = this.p[b]; return (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 + 0.02 * (1 - dot(this.n[a], this.n[b])); }
  /** One triangle into up to four, given the new corner on each edge (or -1). */
  private split(a: number, b: number, c: number, ab: number, bc: number, ca: number, out: number[]) {
    const n = (ab >= 0 ? 1 : 0) + (bc >= 0 ? 1 : 0) + (ca >= 0 ? 1 : 0);
    if (n === 0) { out.push(a, b, c); return; }
    if (n === 3) { out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); return; }
    // Turn it so that the lone edge is the first one.
    if (n === 1) { if (bc >= 0) [a, b, c, ab] = [b, c, a, bc]; else if (ca >= 0) [a, b, c, ab] = [c, a, b, ca]; out.push(a, ab, c, ab, b, c); return; }
    if (ab < 0) { /* bc and ca */ } else if (bc < 0) [a, b, c, bc, ca] = [b, c, a, ca, ab]; else [a, b, c, bc, ca] = [c, a, b, ab, bc];
    out.push(ca, bc, c); if (this.far(a, bc) < this.far(b, ca)) out.push(a, b, bc, a, bc, ca); else out.push(a, b, ca, b, bc, ca);
  }

  /** Cuts along the outline and gives what is inside its name. */
  cut(c: Cut) {
    const { f } = c, t = this.tri, K = 1 << 20, may = (i: number) => !c.of || c.of.includes(this.piece[i]), val = new Map<number, number>(), at = (i: number) => { let v = val.get(i); if (v === undefined) { v = f(...this.p[i]); if (Math.abs(v) < 2e-5) v = 0; val.set(i, v); } return v; };
    const edges = new Map<number, [number, number]>(), key = (a: number, b: number) => (a < b ? a * K + b : b * K + a);
    for (let i = 0; i < t.length; i += 3) if (may(i / 3)) for (let j = 0; j < 3; j++) { const a = t[i + j], b = t[i + ((j + 1) % 3)]; if (at(a) * at(b) < 0) edges.set(key(a, b), [a, b]); }
    const root = (a: number, b: number) => {
      let lo = 0, hi = 1, fl = at(a), fh = at(b), q: V3 = this.p[a], m = 0;
      for (let i = 0; i < 7; i++) { m = lo + ((hi - lo) * -fl) / (fh - fl); if (i === 3) m = (lo + hi) / 2; const d = unit(mix3(this.d[a], this.d[b], m)), o = mix3(this.o[a], this.o[b], m); q = plus(o, d, leave(this.g, o, d, this.r[a] + (this.r[b] - this.r[a]) * m)); const v = f(...q); if (Math.abs(v) < 4e-5) break; if (v * fl > 0) { lo = m; fl = v; } else { hi = m; fh = v; } }
      return m;
    };
    // A corner that is nearly on the line is moved onto it: that keeps splinters out.
    for (const [, [a, b]] of edges) {
      const m = root(a, b); const v = m < 0.16 ? a : m > 0.84 ? b : -1; if (v < 0 || this.locked[v] || at(v) === 0 || at(a) * at(b) >= 0) continue; if (Math.abs(this.p[v][2]) < 1e-6 && (Math.abs(this.p[a][2]) > 1e-6 || Math.abs(this.p[b][2]) > 1e-6)) continue;
      const o = mix3(this.o[a], this.o[b], m), d = unit(mix3(this.d[a], this.d[b], m)), r = leave(this.g, o, d, this.r[v]), p = plus(o, d, r); this.o[v] = o; this.d[v] = d; this.r[v] = r; this.p[v] = p; this.n[v] = normalOf(this.g, p); val.set(v, 0); this.locked[v] = true;
    }
    const half = new Map<number, number>();
    for (const [k, [a, b]] of edges) { if (at(a) * at(b) >= 0) continue; const i = this.between(a, b, root(a, b)); this.locked[i] = true; val.set(i, 0); half.set(k, i); }
    const out: number[] = [], piece: string[] = [];
    for (let i = 0; i < t.length; i += 3) {
      const from = out.length, [a, b, d] = [t[i], t[i + 1], t[i + 2]], got = (u: number, v: number) => half.get(key(u, v)) ?? -1; this.split(a, b, d, got(a, b), got(b, d), got(d, a), out); const ok = may(i / 3);
      for (let j = from; j < out.length; j += 3) { const s = at(out[j]) + at(out[j + 1]) + at(out[j + 2]), z = at(out[j]) === 0 && at(out[j + 1]) === 0 && at(out[j + 2]) === 0; let inn = s < 0; if (z) { const m = mix3(mix3(this.p[out[j]], this.p[out[j + 1]], 0.5), this.p[out[j + 2]], 1 / 3); inn = f(...m) < 0; } piece.push(ok && inn ? c.name : this.piece[i / 3]); }
    }
    for (const [i, v] of val) if (v === 0) this.locked[i] = true;
    this.tri = out; this.piece = piece;
  }

  /**
   * Takes out every corner that is not needed: the skin may move by `off`, a normal may turn by `tilt`, an outline may
   * move by `line`, and the distances in `marks` must still be right near their lines. Removed corners stay behind as
   * witnesses in the triangle that covers them, so small errors cannot add up.
   */
  thin(o: { off: number; tilt: number; gloss: number; line: number; shiny: (piece: string) => boolean; marks: Field[] }) {
    const { p, n } = this, V = p.length, tris: ([number, number, number] | null)[] = [], piece = this.piece, at: number[][] = Array.from({ length: V }, () => []), seen: number[][] = [], debt = new Float64Array(V), names = new Map<string, number>(); const limit = piece.map((q) => { let c = names.get(q); if (c === undefined) names.set(q, (c = Math.cos(o.shiny(q) ? o.gloss : o.tilt))); return c; });
    for (let i = 0; i < this.tri.length; i += 3) { const t: [number, number, number] = [this.tri[i], this.tri[i + 1], this.tri[i + 2]]; for (const v of t) at[v].push(i / 3); tris.push(t); seen.push([]); }
    /** Triangles may be stored either way round; this is which. */
    const way = tris.map((t) => dot(cross(sub(p[t![1]], p[t![0]]), sub(p[t![2]], p[t![0]])), plus(plus(n[t![0]], n[t![1]]), n[t![2]])));
    const marks = o.marks.map((f) => { const v = new Float64Array(V).fill(NaN); return (i: number) => (v[i] === v[i] ? v[i] : (v[i] = f(p[i][0], p[i][1], p[i][2]))); });
    /** How wrong a triangle would be at a witness: 0 is perfect, above 1 is too much, and -1 if it does not cover it. */
    const wrong = (a: number, b: number, c: number, w: number, cos: number): number => {
      const A = p[a], B = p[b], C = p[c], W = p[w], e = sub(B, A), g = sub(C, A), h = sub(W, A), N = cross(e, g), k = dot(N, N); if (k < 1e-18) return -1;
      const v = dot(cross(h, g), N) / k, u = dot(cross(e, h), N) / k, t = 1 - v - u; if (v < -0.02 || u < -0.02 || t < -0.02) return -1;
      const d = Math.abs(dot(h, N)) / Math.sqrt(k) / o.off; if (d > 1) return d; const q = [0, 1, 2].map((i) => n[a][i] * t + n[b][i] * v + n[c][i] * u) as V3, s = dot(unit(q), n[w]); if (s < cos) return 2;
      let m = Math.max(d, (1 - s) / (1 - cos)); for (const f of marks) { const z = f(w), fa = f(a), fb = f(b), fc = f(c); if (Math.min(Math.abs(z), Math.abs(fa), Math.abs(fb), Math.abs(fc)) > 0.03 && Math.sign(fa) === Math.sign(fb) && Math.sign(fb) === Math.sign(fc)) continue; m = Math.max(m, Math.abs(fa * t + fb * v + fc * u - z) / o.line); if (m > 1) return m; } return m;
    };
    // A corner that could not go is only asked again after something beside it has changed.
    const settled = new Uint8Array(V), mark = new Int32Array(V); let token = 0;
    for (let round = 0; round < 6; round++) {
      let gone = 0;
      for (let v = 0; v < V; v++) {
        const mine = at[v]; if (!mine.length || settled[v]) continue; settled[v] = 1;
        const near = new Map<number, number[]>(); for (const t of mine) for (const u of tris[t]!) if (u !== v) { const l = near.get(u); if (l) l.push(t); else near.set(u, [t]); }
        const rim: number[] = []; let open = false; for (const [u, l] of near) { if (l.length === 1) { rim.push(u); open = true; } else if (piece[l[0]] !== piece[l[1]]) rim.push(u); } if (rim.length !== 0 && rim.length !== 2) continue;
        let cos = -1; for (const t of mine) cos = Math.max(cos, limit[t]);
        const tol = open ? o.off : o.line * 1.4; let to = rim.length ? rim : [...near.keys()]; to.sort((a, b) => this.far(v, a) - this.far(v, b)); to = to.slice(0, 5);
        let slip = 0; if (rim.length) { const [a, b] = rim, ab = sub(p[b], p[a]), l = dot(ab, ab) || 1, k = dot(sub(p[v], p[a]), ab) / l; if (k < 0 || k > 1) continue; slip = Math.hypot(...sub(p[v], plus(p[a], ab, k))) + debt[v]; if (slip > tol || dot(unit(mix3(n[a], n[b], k)), n[v]) < cos) continue; }
        let best = -1, low = 1, plan: [number, number][] = [];
        for (const u of to) {
          // Neighbours in common must be exactly the two corners beside the edge, or the skin would fold.
          const shared = near.get(u)!; let common = 0; token++; for (const t of at[u]) { const q = tris[t]!; mark[q[0]] = mark[q[1]] = mark[q[2]] = token; } for (const w of near.keys()) if (w !== u && mark[w] === token) common++; if (common !== shared.length) continue;
          const keep = mine.filter((t) => !shared.includes(t)), made = keep.map((t) => tris[t]!.map((w) => (w === v ? u : w)) as [number, number, number]); let ok = true, thinnest = 1;
          for (const [a, b, c] of made) { const N = cross(sub(p[b], p[a]), sub(p[c], p[a])), l = Math.hypot(...N), long = Math.max(dot(sub(p[b], p[a]), sub(p[b], p[a])), dot(sub(p[c], p[a]), sub(p[c], p[a])), dot(sub(p[c], p[b]), sub(p[c], p[b]))); const f = l / long; if (f < 0.012) { ok = false; break; } thinnest = Math.min(thinnest, f); const m = unit(plus(plus(n[a], n[b]), n[c])); if (Math.abs(dot(N, m)) / l < 0.55 || dot(N, m) * way[keep[made.findIndex((q) => q[0] === a && q[1] === b && q[2] === c)]] < 0) { ok = false; break; } }
          if (!ok) continue; let worst = 0; const put: [number, number][] = [];
          for (const w of [v, ...mine.flatMap((t) => seen[t])]) { let least = 9, where = -1; for (let i = 0; i < made.length; i++) { const e = wrong(made[i][0], made[i][1], made[i][2], w, limit[keep[i]]); if (e >= 0 && e < least) { least = e; where = i; } } if (where < 0) { if (rim.length) { least = 0; where = 0; } else { worst = 9; break; } } worst = Math.max(worst, least); if (worst > 1) break; put.push([w, keep[where]]); }
          const cost = worst + 0.25 * (1 - Math.min(1, thinnest / 0.4)); if (worst <= 1 && cost < low + 0.25 && (best < 0 || cost < low)) { best = u; low = cost; plan = put; }
        }
        if (best < 0) continue; gone++; for (const u of near.keys()) settled[u] = 0; const shared = near.get(best)!;
        for (const t of shared) { for (const w of tris[t]!) if (w !== v) at[w] = at[w].filter((q) => q !== t); tris[t] = null; }
        for (const t of mine) if (tris[t]) { seen[t] = []; tris[t] = tris[t]!.map((w) => (w === v ? best : w)) as [number, number, number]; at[best].push(t); } for (const [w, t] of plan) seen[t].push(w);
        at[v] = []; if (rim.length) for (const u of rim) debt[u] = Math.max(debt[u], slip);
      }
      if (gone < V * 0.004) break;
    }
    const tri: number[] = [], left: string[] = []; tris.forEach((t, i) => { if (t) { tri.push(...t); left.push(piece[i]); } }); this.tri = tri; this.piece = left;
  }
}
