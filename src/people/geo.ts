import * as THREE from 'three/webgpu';
import { clamp, lerp } from '../core/math';

export type V3 = [number, number, number];
export type Weights = [number, number][];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Turns v about the unit axis k. */
export const spin = (v: V3, k: V3, a: number): V3 => { const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };

// ---- noise for cloth and faces, on the processor ----
const hash = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
/** Smooth value noise, -1..1. */
export function noise(x: number, y: number, z = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - X), v = f(y - Y), w = f(z - Z), l = lerp;
  return 2 * l(l(l(hash(X, Y, Z), hash(X + 1, Y, Z), u), l(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), l(l(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), l(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) - 1;
}
export const fbm = (x: number, y: number, z = 0, n = 3) => { let s = 0, a = 0.5; for (let i = 0; i < n; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.3; z = z * 2.03 + 1.7; a *= 0.5; } return s; };
/** A fold: round on top, tight in the valley. -1..1 over a full turn of x. */
export const fold = (x: number) => { const c = 0.5 + 0.5 * Math.cos(x); return 2 * Math.pow(c, 0.62) - 1; };
/** 1 at a, gone at a distance of w. */
export const bump = (x: number, a: number, w: number) => { const t = (x - a) / w; return Math.exp(-t * t); };

/** A smooth line through points that never overshoots. */
export function curve(knots: readonly (readonly [number, number])[]) {
  const n = knots.length, x = knots.map((k) => k[0]), y = knots.map((k) => k[1]), d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  for (let i = 0; i < n; i++) { const a = d[i - 1], b = d[i]; m.push(i === 0 ? b : i === n - 1 ? a : a * b <= 0 ? 0 : (2 * a * b) / (a + b)); }
  return (t: number) => {
    if (n === 1 || t <= x[0]) return y[0]; if (t >= x[n - 1]) return y[n - 1];
    let i = 0; while (t > x[i + 1]) i++;
    const h = x[i + 1] - x[i], s = (t - x[i]) / h, s2 = s * s, s3 = s2 * s;
    return y[i] * (2 * s3 - 3 * s2 + 1) + m[i] * h * (s3 - 2 * s2 + s) + y[i + 1] * (3 * s2 - 2 * s3) + m[i + 1] * h * (s3 - s2);
  };
}

/** A level cut through a body or a garment: height, middle, half width, depth to the front and to the back, how square (2 is an ellipse). */
export interface Ring { y: number; x?: number; z?: number; w: number; f: number; b: number; k?: number }
/** A garment cut from level rings. Angle 0 is the front, a quarter turn is the person's right (+x). */
export function tailor(rings: Ring[]) {
  const r = [...rings].sort((a, b) => a.y - b.y), c = (f: (r: Ring) => number) => curve(r.map((q) => [q.y, f(q)] as const));
  const X = c((q) => q.x ?? 0), Z = c((q) => q.z ?? 0), W = c((q) => q.w), F = c((q) => q.f), Bk = c((q) => q.b), K = c((q) => q.k ?? 2);
  return (a: number, y: number, out = 0): V3 => {
    const s = Math.sin(a), co = Math.cos(a), e = 2 / K(y), sx = Math.sign(s) * Math.pow(Math.abs(s), e), cz = Math.sign(co) * Math.pow(Math.abs(co), e), w = W(y), d = co > 0 ? F(y) : Bk(y);
    const nx = sx / Math.max(w, 0.01), nz = cz / Math.max(d, 0.01), l = Math.hypot(nx, nz) || 1;
    return [X(y) + w * sx + (out * nx) / l, y, Z(y) - d * cz - (out * nz) / l];
  };
}

/** A tube along a smooth path. `ref` is the way angle 0 looks. Returns the point for an angle and a distance along it. */
export function limb(path: V3[], radius: (s: number, a: number) => number, ref: V3 = [0, 0, -1], flat = 1) {
  const pts: V3[] = [], N = 14, n = path.length, P = (i: number) => (i < 0 ? sub(mul(path[0], 2), path[1]) : i >= n ? sub(mul(path[n - 1], 2), path[n - 2]) : path[i]);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < N; j++) { const t = j / N, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2); pts.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)) as V3); }
  pts.push(path[n - 1]); const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + len(sub(pts[i], pts[i - 1])));
  const total = at[at.length - 1];
  const where = (s: number) => {
    const t = clamp(s, 0, total); let i = 0; while (i < pts.length - 2 && at[i + 1] < t) i++;
    const q = (t - at[i]) / (at[i + 1] - at[i] || 1), dir = (j: number) => unit(sub(pts[Math.min(j + 1, pts.length - 1)], pts[Math.max(j - 1, 0)])), T = unit(mix(dir(i), dir(i + 1), q)), F = unit(sub(ref, mul(T, dot(ref, T))));
    return { c: add(mix(pts[i], pts[i + 1], q), T, s - t), T, F, S: cross(T, F) };
  };
  return { total, where, at: (a: number, s: number, out = 0): V3 => { const w = where(s), r = radius(s, a) + out, x = Math.sin(a) * r, z = Math.cos(a) * r * flat; return [w.c[0] + w.S[0] * x + w.F[0] * z, w.c[1] + w.S[1] * x + w.F[1] * z, w.c[2] + w.S[2] * x + w.F[2] * z]; } };
}

/** Spreads rows along a length, closer together where folds are. Returns the place for 0..1. */
export function rows(total: number, dense: readonly (readonly [number, number, number])[]) {
  const n = 96, sum = [0]; for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n) * total; sum.push(sum[i] + 1 + dense.reduce((q, [at, w, k]) => q + k * bump(s, at, w), 0)); }
  return (v: number) => { const t = clamp(v, 0, 1) * sum[n]; let i = 0; while (i < n - 1 && sum[i + 1] < t) i++; return ((i + (t - sum[i]) / (sum[i + 1] - sum[i])) / n) * total; };
}

export interface Grid {
  nu: number; nv: number;
  at(u: number, v: number): V3;
  skin(p: V3, u: number, v: number): Weights;
  slot: number;
  /** Things that not everybody of a kind wears: 1.. is a bit, 0 is always there. */
  group?: number;
  /** The last column is the first. */
  loop?: boolean;
  /** Texture place in metres; made from the lengths when missing. */
  uv?(u: number, v: number, p: V3): [number, number];
  normal?(p: V3, u: number, v: number, n: V3): V3;
  /** The outside looks away from here; without it, away from the middle of each row. */
  from?: V3 | ((p: V3) => V3);
  /** Has its own shading; the coarse one is too rough for it. */
  calm?: boolean;
  /** Extra darkness, 0..1. */
  ao?(p: V3, u: number, v: number): number;
}

/** Collects patches of skin and cloth into one mesh that bends. */
export class Cut {
  p: number[] = []; n: number[] = []; t: number[] = []; j: number[] = []; w: number[] = []; m: number[] = []; i: number[] = []; private calm = new Set<number>();
  /** 1 for the player's eye, less for people far away: thins out every grid. */
  constructor(readonly fine = 1) {}
  /** Fewer steps far away, but never fewer than `min`. */
  steps(n: number, min = 3) { return Math.max(min, Math.round(n * this.fine)); }
  /** Small folds are too fine for the few points of a far figure. */
  get folds() { return this.fine > 0.75 ? 1 : this.fine > 0.4 ? 0.5 : 0; }

  grid(g: Grid) {
    const nu = this.steps(g.nu, g.loop ? 5 : 1), nv = this.steps(g.nv, 1), cols = nu + 1, base = this.p.length / 3, P: V3[] = [], loop = !!g.loop;
    for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) P.push(loop && u === nu ? P[v * cols] : g.at(u / nu, v / nv));
    const at = (u: number, v: number) => P[v * cols + u];
    // Lengths, for the cloth's weave.
    let mean = 0; for (let v = 0; v <= nv; v++) for (let u = 0; u < nu; u++) mean += len(sub(at(u + 1, v), at(u, v))); mean /= nv + 1;
    const down = [0]; for (let v = 1; v <= nv; v++) { let s = 0; for (let u = 0; u <= nu; u += Math.max(1, nu >> 2)) s = Math.max(s, len(sub(at(u, v), at(u, v - 1)))); down.push(down[v - 1] + s); }
    const N: V3[] = []; let sign = 0;
    for (let v = 0; v <= nv; v++) {
      let c: V3 = [0, 0, 0]; if (!g.from) { for (let u = 0; u <= nu; u++) c = add(c, at(u, v), 1 / cols); }
      for (let u = 0; u <= nu; u++) {
        const ua = loop ? at((u - 1 + nu) % nu, v) : at(Math.max(u - 1, 0), v), ub = loop ? at((u + 1) % nu, v) : at(Math.min(u + 1, nu), v), va = at(u, Math.max(v - 1, 0)), vb = at(u, Math.min(v + 1, nv));
        let du = sub(ub, ua), dv = sub(vb, va);
        if (len(du) < 1e-6) { const w = v === 0 ? 1 : v === nv ? nv - 1 : v; du = sub(at((u + 1) % cols, w), at(Math.max(u - 1, 0), w)); }
        let q = cross(du, dv); if (len(q) < 1e-12) q = N[N.length - 1] ?? [0, 1, 0]; q = unit(q); N.push(q);
        const p = at(u, v), o = g.from ? (typeof g.from === 'function' ? g.from(p) : g.from) : c; sign += dot(q, sub(p, o)) >= 0 ? 1 : -1;
      }
    }
    const flip = sign < 0;
    for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) {
      const p = at(u, v), a = u / nu, b = v / nv; let q = N[v * cols + u]; if (flip) q = mul(q, -1); if (g.normal) q = unit(g.normal(p, a, b, q));
      const uv = g.uv ? g.uv(a, b, p) : [a * mean, down[v]];
      this.p.push(...p); this.n.push(...q); this.t.push(uv[0], uv[1]); this.m.push(g.slot, g.ao ? g.ao(p, a, b) : 1, g.group ?? 0); this.bind(g.skin(p, a, b));
      if (g.calm) this.calm.add(this.p.length / 3 - 1);
    }
    for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
      const a = base + v * cols + u, b = a + 1, c = a + cols, d = c + 1, flat = (x: number, y: number) => len(sub([this.p[x * 3], this.p[x * 3 + 1], this.p[x * 3 + 2]], [this.p[y * 3], this.p[y * 3 + 1], this.p[y * 3 + 2]])) < 1e-6;
      const f = (x: number, y: number, z: number) => { if (flat(x, y) || flat(y, z) || flat(x, z)) return; if (flip) this.i.push(x, z, y); else this.i.push(x, y, z); };
      f(a, b, c); f(b, d, c);
    }
  }

  private bind(w: Weights) {
    const s = w.filter((q) => q[1] > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4); let t = 0; for (const q of s) t += q[1];
    for (let i = 0; i < 4; i++) { this.j.push(s[i]?.[0] ?? 0); this.w.push(s[i] ? s[i][1] / t : 0); }
  }

  /** A box with soft edges, for phones, buckles, soles. */
  box(c: V3, x: V3, y: V3, z: V3, round: number, slot: number, w: Weights, group = 0, k = 7) {
    const hx = len(x), hy = len(y), hz = len(z), ex = unit(x), ey = unit(y), ez = unit(z), sq = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), 2 / k); void round;
    this.grid({ nu: 12, nv: 8, loop: true, slot, group, skin: () => w, from: c, at: (u, v) => { const a = u * Math.PI * 2 + Math.PI / 12, b = (v - 0.5) * Math.PI, cb = Math.cos(b); const px = hx * sq(Math.sin(a)) * Math.pow(Math.abs(cb), 2 / k), py = hy * sq(Math.sin(b)), pz = hz * sq(Math.cos(a)) * Math.pow(Math.abs(cb), 2 / k); return add(add(add(c, ex, px), ey, py), ez, pz); } });
  }

  /** Triangles by material, to see where they go. */
  get bill() { const b: Record<number, number> = {}; for (let i = 0; i < this.i.length; i += 3) { const s = this.m[this.i[i] * 3]; b[s] = (b[s] ?? 0) + 1; } return b; }
  get triangles() { return this.i.length / 3; }

  /** How dark every vertex is in the corners of the body: marches a few rays through a coarse block picture of it. */
  shade(cell = 0.017) {
    const lo: V3 = [9, 9, 9], hi: V3 = [-9, -9, -9]; for (let i = 0; i < this.p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], this.p[i]); hi[i % 3] = Math.max(hi[i % 3], this.p[i]); }
    const s = lo.map((l, i) => Math.ceil((hi[i] - l) / cell) + 3), full = new Uint8Array(s[0] * s[1] * s[2]), at = (x: number, y: number, z: number) => Math.floor((x - lo[0]) / cell) + 1 + s[0] * (Math.floor((y - lo[1]) / cell) + 1 + s[1] * (Math.floor((z - lo[2]) / cell) + 1));
    const put = (a: number, b: number, c: number, u: number, v: number) => { const w = 1 - u - v, q = (k: number) => this.p[a * 3 + k] * u + this.p[b * 3 + k] * v + this.p[c * 3 + k] * w; full[at(q(0), q(1), q(2))] = 1; };
    for (let i = 0; i < this.i.length; i += 3) { if (this.m[this.i[i] * 3 + 2]) continue; for (const [u, v] of [[0.33, 0.33], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2], [0.5, 0.5], [0, 0.5], [0.5, 0]]) put(this.i[i], this.i[i + 1], this.i[i + 2], u, v); }
    const rays: V3[] = []; for (let i = 0; i < 22; i++) { const y = 1 - (i + 0.5) / 11, r = Math.sqrt(1 - y * y), a = i * 2.39996; rays.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
    for (let i = 0; i < this.p.length / 3; i++) {
      if (this.calm.has(i)) continue;
      const n: V3 = [this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2]], p: V3 = [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]; let hit = 0, sum = 0;
      for (const r of rays) { const d = dot(r, n); if (d < 0.12) continue; const k = d * (0.75 + 0.25 * r[1]); sum += k; for (let q = 0; q < 9; q++) { const t = cell * (2.1 + q * 1.45), x = p[0] + n[0] * cell * 0.9 + r[0] * t, y = p[1] + n[1] * cell * 0.9 + r[1] * t, z = p[2] + n[2] * cell * 0.9 + r[2] * t; if (x < lo[0] || y < lo[1] || z < lo[2] || x > hi[0] || y > hi[1] || z > hi[2]) break; if (full[at(x, y, z)]) { hit += k * (1 - q / 12); break; } } }
      this.m[i * 3 + 1] *= 1 - 0.82 * (sum ? hit / sum : 0);
    }
  }

  build(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry(), f = (name: string, a: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.t, 2); f('misc', this.m, 3); f('skinWeight', this.w, 4); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.j, 4)); g.setIndex(this.i.length / 3 > 65535 / 3 || this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    return g;
  }
}
