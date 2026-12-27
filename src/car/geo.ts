import * as THREE from 'three/webgpu';

/** A small modelling kit: smooth surfaces from curves, cut to shape, plus swept and turned parts. No graphics here, only numbers. */

/** `tag.x` of everything on the `lamps` part: headlamp, parking lamp and indicator, tail lamp bullet, ring round it, reversing lamp. */
export const LAMP = { head: 0, park: 1, bullet: 2, ring: 3, reverse: 4 } as const;

export type V3 = [number, number, number];
export type V2 = [number, number];
export type Surface = (u: number, v: number) => V3;
export type Tag = [number, number, number, number];

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Values between keys `[s, a, b, ...]`, never overshooting them. Outside the keys it carries on straight. */
export function keyed(keys: readonly (readonly number[])[]): (s: number) => number[] {
  const n = keys.length, m = keys[0].length - 1, slopes = keys.map(() => new Array<number>(m).fill(0));
  for (let k = 0; k < m; k++) {
    const h: number[] = [], d: number[] = [];
    for (let i = 0; i < n - 1; i++) { h.push(keys[i + 1][0] - keys[i][0]); d.push((keys[i + 1][k + 1] - keys[i][k + 1]) / h[i]); }
    for (let i = 1; i < n - 1; i++) { if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; slopes[i][k] = (a + b) / (a / d[i - 1] + b / d[i]); } }
    slopes[0][k] = d[0]; slopes[n - 1][k] = d[n - 2];
  }
  return (s) => {
    if (s <= keys[0][0]) return slopes[0].map((q, k) => keys[0][k + 1] + q * (s - keys[0][0]));
    if (s >= keys[n - 1][0]) return slopes[n - 1].map((q, k) => keys[n - 1][k + 1] + q * (s - keys[n - 1][0]));
    let i = 0; while (s > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (s - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return slopes[i].map((q, k) => (2 * t3 - 3 * t2 + 1) * keys[i][k + 1] + (t3 - 2 * t2 + t) * h * q + (3 * t2 - 2 * t3) * keys[i + 1][k + 1] + (t3 - t2) * h * slopes[i + 1][k]);
  };
}

/** A line with even curvature through points (natural cubic over the distance between them), t 0..1 along its length. */
export function through<T extends number[]>(points: readonly T[], closed = false): (t: number) => T {
  const pts = closed ? [...points.slice(-3), ...points, ...points.slice(0, 4)] : [...points], n = pts.length, m = pts[0].length, s = [0];
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.max(1e-6, Math.sqrt(pts[i].reduce((a, c, k) => a + (c - pts[i - 1][k]) ** 2, 0))));
  const M: number[][] = [];
  for (let k = 0; k < m; k++) {
    const c = new Array<number>(n).fill(0), d = new Array<number>(n).fill(0);
    for (let i = 1; i < n - 1; i++) { const a = s[i] - s[i - 1], b = s[i + 1] - s[i], r = 6 * ((pts[i + 1][k] - pts[i][k]) / b - (pts[i][k] - pts[i - 1][k]) / a), w = 2 * (a + b) - a * c[i - 1]; c[i] = b / w; d[i] = (r - a * d[i - 1]) / w; }
    for (let i = n - 2; i > 0; i--) d[i] -= c[i] * d[i + 1];
    M.push(d);
  }
  const from = closed ? s[3] : 0, to = closed ? s[3 + points.length] : s[n - 1];
  return (t) => {
    const x = from + (to - from) * t; let i = 0; while (i < n - 2 && x > s[i + 1]) i++;
    const h = s[i + 1] - s[i], a = (s[i + 1] - x) / h, b = (x - s[i]) / h;
    return pts[0].map((_, k) => a * pts[i][k] + b * pts[i + 1][k] + (((a * a * a - a) * M[k][i] + (b * b * b - b) * M[k][i + 1]) * h * h) / 6) as T;
  };
}

/** `n + 1` points of a curve, evenly spaced along it. */
export function even<T extends number[]>(f: (t: number) => T, n: number): T[] {
  const fine = 400, s = [0]; let last = f(0);
  for (let i = 1; i <= fine; i++) { const p = f(i / fine); s.push(s[i - 1] + Math.sqrt(p.reduce((a, c, k) => a + (c - last[k]) ** 2, 0))); last = p; }
  const out: T[] = []; let j = 0;
  for (let i = 0; i <= n; i++) { const x = (s[fine] * i) / n; while (j < fine - 1 && s[j + 1] < x) j++; out.push(f((j + (x - s[j]) / (s[j + 1] - s[j] || 1)) / fine)); }
  return out;
}

/**
 * A surface without any ripple: a uniform cubic B-spline over a net of points, so its curvature never jumps and lamps
 * run over it in clean lines. `fit` pulls it back onto the net it would otherwise cut the corners of.
 * u runs over the first index, v over the second, both counted in points. `mirror` makes v = 0 the middle of the car.
 */
export function net(points: V3[][], o: { fit?: number; mirror?: boolean } = {}): Surface & { nu: number; nv: number } {
  const nu = points.length, nv = points[0].length, W = nv + 2, goal = points, q = points.map((r) => r.map((p) => [...p] as V3)), ext = new Float64Array((nu + 2) * W * 3);
  const fill = () => {
    const put = (i: number, j: number, p: V3) => ext.set(p, ((i + 1) * W + j + 1) * 3), get = (i: number, j: number): V3 => { const k = ((i + 1) * W + j + 1) * 3; return [ext[k], ext[k + 1], ext[k + 2]]; };
    for (let i = 0; i < nu; i++) { for (let j = 0; j < nv; j++) put(i, j, q[i][j]); put(i, -1, o.mirror ? [-q[i][1][0], q[i][1][1], q[i][1][2]] : add(add(q[i][0], q[i][0]), q[i][1], -1)); put(i, nv, add(add(q[i][nv - 1], q[i][nv - 1]), q[i][nv - 2], -1)); }
    for (let j = -1; j <= nv; j++) { put(-1, j, add(add(get(0, j), get(0, j)), get(1, j), -1)); put(nu, j, add(add(get(nu - 1, j), get(nu - 1, j)), get(nu - 2, j), -1)); }
  };
  const w = (t: number) => { const a = 1 - t, t2 = t * t, t3 = t2 * t; return [(a * a * a) / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6]; };
  const f = (u: number, v: number): V3 => {
    const i = Math.min(nu - 2, Math.max(0, Math.floor(u))), j = Math.min(nv - 2, Math.max(0, Math.floor(v))), a = w(u - i), b = w(v - j); let x = 0, y = 0, z = 0;
    for (let k = 0; k < 4; k++) for (let l = 0; l < 4; l++) { const c = a[k] * b[l], e = ((i + k) * W + j + l) * 3; x += c * ext[e]; y += c * ext[e + 1]; z += c * ext[e + 2]; }
    return [x, y, z];
  };
  fill();
  for (let r = 0; r < (o.fit ?? 2); r++) { const now = q.map((row, i) => row.map((_, j) => f(i, j))); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) q[i][j] = add(q[i][j], sub(goal[i][j], now[i][j]), 0.85); fill(); }
  return Object.assign(f, { nu, nv });
}

/** Fills four edges with a surface. The corners must meet. */
export function coons(u0: (t: number) => V3, u1: (t: number) => V3, v0: (t: number) => V3, v1: (t: number) => V3): Surface {
  const a = u0(0), b = u0(1), c = u1(0), d = u1(1);
  // u0/u1 run along v at u = 0 / 1; v0/v1 run along u at v = 0 / 1.
  return (u, v) => { const p = mix3(u0(v), u1(v), u), q = mix3(v0(u), v1(u), v), r = mix3(mix3(a, b, v), mix3(c, d, v), u); return [p[0] + q[0] - r[0], p[1] + q[1] - r[1], p[2] + q[2] - r[2]]; };
}

/** Distance to a closed outline, negative inside. */
export function outline(points: readonly V2[]): (a: number, b: number) => number {
  const n = points.length, flat = new Float64Array(points.flat());
  return (x, y) => {
    let best = Infinity, inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = flat[j * 2], ay = flat[j * 2 + 1], bx = flat[i * 2], by = flat[i * 2 + 1], dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), ex = ax + dx * t - x, ey = ay + dy * t - y;
      best = Math.min(best, ex * ex + ey * ey); if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
  };
}

export interface Skin { /** Rows or columns (index) where the surface has a real edge. */ sharpU?: number[]; sharpV?: number[]; closedU?: boolean; closedV?: boolean; flip?: boolean; tag?: Tag | ((i: number, j: number, p: V3, n: V3) => Tag); uv?: (i: number, j: number) => V2 }

/** Triangles of everything made of one material. */
export class Shape {
  p: number[] = []; n: number[] = []; uv: number[] = []; tag: number[] = []; index: number[] = [];
  get count() { return this.p.length / 3; }

  vertex(p: V3, n: V3, uv: V2 = [0, 0], tag: Tag = [0, 0, 0, 0]) { this.p.push(...p); this.n.push(...n); this.uv.push(...uv); this.tag.push(...tag); return this.count - 1; }

  /**
   * A smooth surface over u and v 0..1 (or the given steps). What `keep` calls negative is cut off along an exact edge.
   * Returns the cut edges as lines of vertices, to hang lips and mouldings on.
   */
  surface(f: Surface, us: number[], vs: number[], o: { flip?: boolean; keep?: (p: V3, u: number, v: number) => number; tag?: (p: V3, n: V3, u: number, v: number) => Tag; uv?: (p: V3, u: number, v: number) => V2; h?: number } = {}): { p: V3; n: V3 }[][] {
    const nu = us.length, nv = vs.length, u0 = us[0], u1 = us[nu - 1], v0 = vs[0], v1 = vs[nv - 1], hu = (o.h ?? 0.02) * Math.abs((u1 - u0) / (nu - 1)), hv = (o.h ?? 0.02) * Math.abs((v1 - v0) / (nv - 1)), s = o.flip ? -1 : 1;
    const normal = (u: number, v: number): V3 => {
      // A little inside at the corners, where the surface may shrink to a point.
      const cu = Math.min(Math.max(u, Math.min(u0, u1) + hu), Math.max(u0, u1) - hu), cv = Math.min(Math.max(v, Math.min(v0, v1) + hv), Math.max(v0, v1) - hv);
      return unit(cross(sub(f(cu + hu, cv), f(cu - hu, cv)), sub(f(cu, cv + hv), f(cu, cv - hv)))).map((c) => c * s) as V3;
    };
    const make = (p: V3, u: number, v: number) => { const n = normal(u, v); return this.vertex(p, n, o.uv?.(p, u, v), o.tag?.(p, n, u, v)); };
    const P: V3[] = [], K: number[] = [], id = new Int32Array(nu * nv).fill(-1);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = f(us[i], vs[j]); P.push(p); K.push(o.keep ? o.keep(p, us[i], vs[j]) : 1); }
    const vert = (k: number) => (id[k] < 0 ? (id[k] = make(P[k], us[Math.floor(k / nv)], vs[k % nv])) : id[k]);
    const cuts = new Map<number, number>(), next = new Map<number, number>();
    const cut = (a: number, b: number) => {
      const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * nu * nv + hi, got = cuts.get(key); if (got !== undefined) return got;
      let ua = us[Math.floor(a / nv)], va = vs[a % nv], ub = us[Math.floor(b / nv)], vb = vs[b % nv], p = P[a];
      for (let r = 0; r < 14; r++) { const um = (ua + ub) / 2, vm = (va + vb) / 2; p = f(um, vm); if (o.keep!(p, um, vm) >= 0) { ua = um; va = vm; } else { ub = um; vb = vm; } }
      const k = make(p, ua, va); cuts.set(key, k); return k;
    };
    const tri = (a: number, b: number, c: number) => {
      const ring = [a, b, c], inn = ring.map((k) => K[k] >= 0), n = inn.filter(Boolean).length; if (!n) return;
      if (n === 3) { this.face(vert(a), vert(b), vert(c), !!o.flip); return; }
      while (!(inn[0] && !inn[2])) { ring.push(ring.shift()!); inn.push(inn.shift()!); }
      const [x, y, z] = ring;
      if (n === 1) { const e = cut(x, y), g = cut(x, z); this.face(vert(x), e, g, !!o.flip); next.set(e, g); } else { const e = cut(y, z), g = cut(x, z); this.face(vert(x), vert(y), e, !!o.flip); this.face(vert(x), e, g, !!o.flip); next.set(e, g); }
    };
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) { const a = i * nv + j, b = a + nv, c = b + 1, d = a + 1; if ((i + j) % 2) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); } }
    const starts = new Set(next.keys()); for (const k of next.values()) starts.delete(k);
    const lines: { p: V3; n: V3 }[][] = [], at = (k: number) => ({ p: this.p.slice(k * 3, k * 3 + 3) as V3, n: this.n.slice(k * 3, k * 3 + 3) as V3 });
    const walk = (k: number) => { const line = [at(k)]; for (;;) { const t = next.get(k); if (t === undefined) break; next.delete(k); const q = at(t); if (len(sub(q.p, line[line.length - 1].p)) > 1e-5) line.push(q); k = t; } lines.push(line); };
    for (const k of starts) walk(k);
    while (next.size) walk(next.keys().next().value!);
    return lines.sort((a, b) => b.length - a.length);
  }

  face(a: number, b: number, c: number, flip = false) {
    if (a === b || b === c || a === c) return;
    if (flip) this.index.push(a, c, b); else this.index.push(a, b, c);
  }

  /** A skin over rows of points. */
  skin(P: V3[][], o: Skin = {}) {
    const nu = P.length, nv = P[0].length, s = o.flip ? -1 : 1, spans = (n: number, sharp: number[] | undefined): [number, number][] => { const e = [0, ...(sharp ?? []).filter((k) => k > 0 && k < n - 1), n - 1]; return e.slice(1).map((b, i) => [e[i], b]); };
    for (const [ua, ub] of spans(nu, o.sharpU)) for (const [va, vb] of spans(nv, o.sharpV)) {
      const wrapU = o.closedU && ua === 0 && ub === nu - 1, wrapV = o.closedV && va === 0 && vb === nv - 1, first = this.count, H = vb - va + 1;
      const g = (i: number, j: number) => P[i][j];
      for (let i = ua; i <= ub; i++) for (let j = va; j <= vb; j++) {
        const side = (d: number, a: number, b: number, wrap: boolean | undefined, get: (k: number) => V3) => { let lo = d - 1, hi = d + 1; if (lo < a) lo = wrap ? b - 1 : a; if (hi > b) hi = wrap ? a + 1 : b; let t = sub(get(hi), get(lo)); if (len(t) < 1e-7) t = sub(get(Math.min(b, hi + 1)), get(Math.max(a, lo - 1))); return t; };
        let tu = side(i, ua, ub, wrapU, (k) => g(k, j)), tv = side(j, va, vb, wrapV, (k) => g(i, k));
        // A row that has shrunk to a point (the tip of a turned part) borrows its direction from the next one.
        if (len(tu) < 1e-7) { const jj = j === va ? j + 1 : j === vb ? j - 1 : j; tu = side(i, ua, ub, wrapU, (k) => g(k, jj)); }
        if (len(tv) < 1e-7) { const ii = i === ua ? i + 1 : i === ub ? i - 1 : i; tv = side(j, va, vb, wrapV, (k) => g(ii, k)); }
        const n = unit(cross(tu, tv)).map((c) => c * s) as V3, p = g(i, j);
        this.vertex(p, n, o.uv?.(i, j) ?? [i / (nu - 1), j / (nv - 1)], typeof o.tag === 'function' ? o.tag(i, j, p, n) : o.tag);
      }
      for (let i = 0; i < ub - ua; i++) for (let j = 0; j < H - 1; j++) { const a = first + i * H + j, b = a + H; this.quad(a, b, b + 1, a + 1, !!o.flip); }
    }
    return this;
  }

  private quad(a: number, b: number, c: number, d: number, flip: boolean) {
    const same = (x: number, y: number) => this.p[x * 3] === this.p[y * 3] && this.p[x * 3 + 1] === this.p[y * 3 + 1] && this.p[x * 3 + 2] === this.p[y * 3 + 2];
    if (!same(a, b) && !same(b, c) && !same(a, c)) this.face(a, b, c, flip);
    if (!same(a, c) && !same(c, d) && !same(a, d)) this.face(a, c, d, flip);
  }

  /**
   * Draws a profile along a line. `out` says at each point where the profile's first axis goes; the second one stands
   * square to it and to the line. A profile that runs counter-clockwise (out to the right, up up) faces outwards.
   */
  sweep(path: V3[], profile: V2[] | ((t: number) => V2[]), out: V3 | ((i: number, t: number) => V3), o: { closed?: boolean; loop?: boolean; sharp?: number[]; caps?: boolean; tag?: Skin['tag']; flip?: boolean; scale?: (t: number) => number; uv?: Skin['uv'] } = {}) {
    const n = path.length, rows: V3[][] = [];
    for (let i = 0; i < n; i++) {
      const a = path[o.closed ? (i - 1 + n - 1) % (n - 1) : Math.max(0, i - 1)], b = path[o.closed ? (i + 1) % (n - 1) : Math.min(n - 1, i + 1)], t = unit(sub(b, a)), w = typeof out === 'function' ? out(i, i / (n - 1)) : out, up = unit(cross(t, w)), x = unit(cross(up, t)), k = o.scale?.(i / (n - 1)) ?? 1, prof = typeof profile === 'function' ? profile(i / (n - 1)) : profile;
      rows.push(prof.map(([c, d]) => add(add(path[i], x, c * k), up, d * k)));
    }
    const loop = o.loop !== false; if (loop) for (const r of rows) r.push(r[0]);
    this.skin(rows, { closedU: o.closed, closedV: loop, sharpV: o.sharp, tag: o.tag, flip: !o.flip, uv: o.uv });
    if (o.caps && !o.closed) for (const [r, back] of [[rows[0], true], [rows[n - 1], false]] as [V3[], boolean][]) this.fan(loop ? r.slice(0, -1) : r, !!o.flip !== back, o.tag);
    return this;
  }

  /** A flat lid over a ring of points. */
  fan(ring: V3[], flip = false, tag?: Skin['tag']) {
    const c = ring.reduce((a, p) => add(a, p, 1 / ring.length), [0, 0, 0] as V3); let n: V3 = [0, 0, 0];
    ring.forEach((p, i) => { n = add(n, cross(sub(p, c), sub(ring[(i + 1) % ring.length], c))); }); n = unit(n); if (flip) n = [-n[0], -n[1], -n[2]];
    const t = typeof tag === 'function' ? tag(0, 0, c, n) : tag, m = this.vertex(c, n, [0.5, 0.5], t), first = this.count; for (const p of ring) this.vertex(p, n, [0.5, 0.5], t);
    ring.forEach((_, i) => this.face(m, first + i, first + ((i + 1) % ring.length), flip));
    return this;
  }

  /** A turned part: `profile` is [radius, height] from the bottom outwards to the top, about the +y axis, then moved by `m`. */
  lathe(profile: V2[], seg: number, m = new THREE.Matrix4(), o: { sharp?: number[]; tag?: Skin['tag']; flip?: boolean; oval?: [number, number]; uv?: Skin['uv']; arc?: [number, number] } = {}) {
    const v = new THREE.Vector3(), rows: V3[][] = [], [sx, sz] = o.oval ?? [1, 1], [a0, a1] = o.arc ?? [0, Math.PI * 2], mirrored = m.determinant() < 0;
    for (let i = 0; i <= seg; i++) { const a = a0 + ((a1 - a0) * i) / seg, c = i === seg && !o.arc ? 1 : Math.cos(a), s = i === seg && !o.arc ? 0 : Math.sin(a); rows.push(profile.map(([r, y]) => v.set(r * c * sx, y, r * s * sz).applyMatrix4(m).toArray() as V3)); }
    return this.skin(rows, { closedU: !o.arc, sharpV: o.sharp, tag: o.tag, flip: !o.flip !== mirrored, uv: o.uv });
  }

  tube(path: V3[], r: number | ((t: number) => number), seg = 10, o: { closed?: boolean; caps?: boolean; tag?: Skin['tag'] } = {}) {
    const ring: V2[] = Array.from({ length: seg }, (_, i) => [Math.cos((i / seg) * Math.PI * 2), Math.sin((i / seg) * Math.PI * 2)]);
    let ref: V3 = Math.abs(unit(sub(path[1], path[0]))[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const outs = path.map((_, i) => { const t = unit(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])); ref = unit(sub(ref, t.map((c) => c * dot(ref, t)) as V3)); return ref; });
    return this.sweep(path, ring, (i) => outs[i], { closed: o.closed, caps: o.caps ?? true, tag: o.tag, scale: typeof r === 'number' ? () => r : r });
  }

  /** A box with rounded edges. */
  box(w: number, h: number, d: number, r: number, m = new THREE.Matrix4(), o: { tag?: Skin['tag']; seg?: number } = {}) {
    const seg = o.seg ?? 2, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m), flip = m.determinant() < 0, c = [w / 2 - r, h / 2 - r, d / 2 - r];
    const side = (size: number): V2[] => [...range(-1, 0, seg).map((t) => [-size, t] as V2), ...range(0, 1, seg).map((t) => [size, t] as V2)];
    for (const [ax, dir] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const b = (ax + 1) % 3, e = (ax + 2) % 3, A = side(c[b]), B = side(c[e]), first = this.count;
      for (const [pa, ta] of A) for (const [pb, tb] of B) {
        const n: V3 = [0, 0, 0]; n[ax] = dir; n[b] = Math.tan((ta * Math.PI) / 4); n[e] = Math.tan((tb * Math.PI) / 4); const q = unit(n), p: V3 = [0, 0, 0]; p[ax] = dir * c[ax] + q[ax] * r; p[b] = pa + q[b] * r; p[e] = pb + q[e] * r;
        const wp = v.set(...p).applyMatrix4(m).toArray() as V3, wn = v.set(...q).applyMatrix3(nm).normalize().toArray() as V3; this.vertex(wp, wn, [pa, pb], typeof o.tag === 'function' ? o.tag(0, 0, wp, wn) : o.tag);
      }
      const H = B.length; for (let i = 0; i < A.length - 1; i++) for (let j = 0; j < H - 1; j++) { const a = first + i * H + j; this.quad(a, a + H, a + H + 1, a + 1, (dir < 0) !== flip); }
    }
    return this;
  }

  /** Adds the same on the other side of the car. */
  mirror(from = 0, fromIndex = 0) {
    const n = this.count, m = this.index.length, shift = n - from;
    for (let k = from; k < n; k++) { this.p.push(-this.p[k * 3], this.p[k * 3 + 1], this.p[k * 3 + 2]); this.n.push(-this.n[k * 3], this.n[k * 3 + 1], this.n[k * 3 + 2]); this.uv.push(this.uv[k * 2], this.uv[k * 2 + 1]); for (let c = 0; c < 4; c++) this.tag.push(this.tag[k * 4 + c]); }
    for (let k = fromIndex; k < m; k += 3) this.index.push(this.index[k] + shift, this.index[k + 2] + shift, this.index[k + 1] + shift);
    return this;
  }

  /** Runs `make` and adds its mirror image, so only what is built inside is doubled. */
  both(make: () => void) { const n = this.count, m = this.index.length; make(); return this.mirror(n, m); }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (a: number[], k: number) => new THREE.BufferAttribute(new Float32Array(a), k);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('tag', f(this.tag, 4));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.index), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

/** Like `both`, for parts that go into several shapes at once. */
export const twice = (shapes: Shape[], make: () => void) => { const was = shapes.map((s) => [s.count, s.index.length]); make(); shapes.forEach((s, i) => s.mirror(was[i][0], was[i][1])); };

/** A cushion: the outline `[z, y]` seen from the side, drawn from x0 to x1 with rounded ends. */
export function cushion(s: Shape, outline: V2[], x0: number, x1: number, r: number, tag: Tag, seg = 40) {
  const p = even(through(outline, true), seg) as V2[], c = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]), X: [number, number][] = [];
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); X.push([x0 + r * (1 - Math.sin(a)), r * (1 - Math.cos(a))]); }
  X.reverse(); X.forEach((q) => (q[1] = r - Math.sqrt(Math.max(0, r * r - (x0 + r - q[0]) ** 2)))); const left = X.map(([x, k]): [number, number] => [x, k]).sort((a, b) => a[0] - b[0]), right = left.map(([x, k]): [number, number] => [x1 - (x - x0), k]).reverse(), all = [...left, ...range(x0 + r, x1 - r, 5).slice(1, -1).map((x): [number, number] => [x, 0]), ...right];
  s.skin(all.map(([x, k]) => p.map(([z, y]): V3 => { const dz = z - c[0], dy = y - c[1], l = Math.hypot(dz, dy) || 1, q = Math.max(0, l - k) / l; return [x, c[1] + dy * q, c[0] + dz * q]; })), { closedV: true, tag, uv: (i, j) => [all[i][0], j / seg], flip: true });
}

/** Steps from 0 to `n`, `per` of them in each unit. */
export const steps = (n: number, per: number) => Array.from({ length: n * per + 1 }, (_, i) => i / per);
export const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
/** Where a part goes: position, then turns about x, y, z. */
export const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));
/** Turns +y (the axis of turned parts) towards `dir` and moves it to `at`. */
export const aim = (at: V3, dir: V3) => new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize()), new THREE.Vector3(1, 1, 1));
