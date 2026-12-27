import { cross, dot, mix3, plus, sub, unit, type Skin, type V3 } from './shell';

/** What a corner is made of. The numbers are rows of the table in `finish.ts`. */
export enum M { Paint, Trim, Gloss, Chrome, Rubber, Under, Cabin, Seat, Liner, Pocket, Mirror, Day, Beam, Tail, Stop, Turn, White, Red, Plate, Grille, Disc, Caliper, Rim, Sign, Dark, Tyre, Livery, Steel, Glass, Tint, Lens, RedLens, Screen, Count }

/** What else a corner knows: baked shade, distances to the nearest seams and to the edge of the glass, a place on a picture. */
export interface Tag { ao?: number; a?: number; b?: number; e?: number; u?: number; v?: number; w?: number }

const FAR = 0.5;
/** Corners and triangles of one draw. Car space: x forward, y up, z to the right. */
export class Model {
  pos: number[] = []; nor: number[] = []; info: number[] = []; more: number[] = []; idx: number[] = [];
  get tris() { return this.idx.length / 3; }

  vert(p: V3, n: V3, m: M, t: Tag = {}): number { const i = this.pos.length / 3; this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.info.push(m, t.ao ?? 1, t.a ?? FAR, t.b ?? FAR); this.more.push(t.e ?? FAR, t.u ?? 0, t.v ?? 0, t.w ?? 0); return i; }
  /** Always the way round that its normals ask for. */
  face(a: number, b: number, c: number) {
    const P = this.pos, N = this.nor, at = (i: number): V3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n = cross(sub(at(b), at(a)), sub(at(c), at(a)));
    const s = [0, 1, 2].reduce((t, k) => t + n[k] * (N[a * 3 + k] + N[b * 3 + k] + N[c * 3 + k]), 0); if (Math.hypot(...n) < 1e-10) return; if (s >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number) { this.face(a, b, c); this.face(a, c, d); }

  /** Another model as it is, or as its own mirror image on the left side. */
  take(o: Model, left = false) {
    const base = this.pos.length / 3, s = left ? -1 : 1;
    for (let i = 0; i < o.pos.length; i += 3) { this.pos.push(o.pos[i], o.pos[i + 1], o.pos[i + 2] * s); this.nor.push(o.nor[i], o.nor[i + 1], o.nor[i + 2] * s); }
    for (const v of o.info) this.info.push(v); for (const v of o.more) this.more.push(v);
    for (let i = 0; i < o.idx.length; i += 3) this.idx.push(base + o.idx[i], base + o.idx[i + (left ? 2 : 1)], base + o.idx[i + (left ? 1 : 2)]);
    return this;
  }

  // ---- small solid things ----

  /** Skin over rows of points. Smooth along and across, unless `flat` rows are given twice. `out` tells the outside. */
  loft(rows: V3[][], m: M | ((row: number, col: number) => M), o: { ring?: boolean; out?: (p: V3) => V3; tag?: Tag | ((r: number, c: number) => Tag); crease?: number } = {}) {
    const R = rows.length, C = rows[0].length, K = o.ring ? C : C - 1, mat = typeof m === 'function' ? m : () => m, tag = typeof o.tag === 'function' ? o.tag : () => o.tag as Tag | undefined, cos = Math.cos(o.crease ?? 0.7);
    const f: V3[][] = []; for (let i = 0; i < R - 1; i++) f.push(Array.from({ length: K }, (_, j) => { const a = rows[i][j], b = rows[i][(j + 1) % C], c = rows[i + 1][(j + 1) % C], d = rows[i + 1][j]; let n = unit(cross(sub(c, a), sub(d, b))); if (o.out && dot(n, o.out(mix3(a, c, 0.5))) < 0) n = [-n[0], -n[1], -n[2]]; return n; }));
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < K; j++) {
      const own = f[i][j], corner = (r: number, c: number) => { let n: V3 = [0, 0, 0]; for (const ri of [r - 1, r]) for (const cj of [c - 1, c]) { const q = f[ri]?.[o.ring ? (cj + K) % K : cj]; if (q && dot(q, own) > cos) n = plus(n, q); } return this.vert(rows[r][c % C], unit(n), mat(i, j), tag(r, c)); };
      this.quad(corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j));
    }
    return this;
  }

  /** A box with its edges taken off, which is what makes it look like a thing and not like a box. */
  box(m: M, at: V3, size: V3, r = 0.01, o: { turn?: (p: V3) => V3; tag?: Tag; faces?: string } = {}) {
    const h: V3 = [size[0] / 2, size[1] / 2, size[2] / 2], turn = o.turn ?? ((p: V3) => p), T = (p: V3) => plus(at, turn(p)), id: Record<string, number> = {};
    r = Math.min(r, h[0], h[1], h[2]); const g = o.faces ?? 'xyzXYZ';
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const name = (s > 0 ? 'XYZ' : 'xyz')[a], b = (a + 1) % 3, c = (a + 2) % 3; const n: V3 = [0, 0, 0]; n[a] = s; const nn = unit(turn(n)); const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, w]) => { const p: V3 = [0, 0, 0]; p[a] = s * h[a]; p[b] = u * (h[b] - r); p[c] = w * (h[c] - r); const k = this.vert(T(p), nn, m, o.tag); const key = [0, 0, 0]; key[a] = s * 2; key[b] = u; key[c] = w; id[key.join()] = k; return k; }); if (g.includes(name)) this.quad(v[0], v[1], v[2], v[3]); }
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const u of [-1, 1]) for (const w of [-1, 1]) { const k = (side: 'b' | 'c', e: number) => { const q = [0, 0, 0]; q[a] = e; q[b] = side === 'b' ? u * 2 : u; q[c] = side === 'c' ? w * 2 : w; return id[q.join()]; }; this.quad(k('b', -1), k('b', 1), k('c', 1), k('c', -1)); } }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) this.face(id[[x * 2, y, z].join()], id[[x, y * 2, z].join()], id[[x, y, z * 2].join()]);
    return this;
  }

  /** A pipe through points. Its size may change on the way, and it may be flat (`flat` is height over width). */
  tube(m: M | ((i: number) => M), pts: V3[], r: number | ((t: number) => number), seg = 6, o: { up?: V3; flat?: number; tag?: Tag | ((t: number) => Tag); cap?: boolean } = {}) {
    const n = pts.length, rad = typeof r === 'function' ? r : () => r, up = o.up ?? [0, 1, 0], rows: V3[][] = [], dirs = pts.map((_, i) => unit(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
    pts.forEach((p, i) => { let x = cross(dirs[i], up); if (Math.hypot(...x) < 1e-3) x = cross(dirs[i], [1, 0, 0.1]); x = unit(x); const y = cross(x, dirs[i]), k = rad(i / (n - 1)); rows.push(Array.from({ length: seg }, (_, j) => { const q = ((j + 0.5) / seg) * Math.PI * 2; return plus(plus(p, x, Math.cos(q) * k), y, Math.sin(q) * k * (o.flat ?? 1)); })); });
    const mid = (row: V3[]) => row.reduce((s, p) => plus(s, p, 1 / seg), [0, 0, 0] as V3), mat = typeof m === 'function' ? m : () => m, tag = (t: number) => (typeof o.tag === 'function' ? o.tag(t) : o.tag ?? {});
    const ids = rows.map((row, i) => { const c = mid(row); return row.map((p) => this.vert(p, unit(sub(p, c)), mat(i), tag(i / (n - 1)))); });
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) this.quad(ids[i][j], ids[i][(j + 1) % seg], ids[i + 1][(j + 1) % seg], ids[i + 1][j]);
    if (o.cap !== false) for (const [i, s] of [[0, -1], [n - 1, 1]] as const) { const nn: V3 = [dirs[i][0] * s, dirs[i][1] * s, dirs[i][2] * s], c = this.vert(mid(rows[i]), nn, mat(i), tag(i / (n - 1))), e = rows[i].map((p) => this.vert(p, nn, mat(i), tag(i / (n - 1)))); for (let j = 0; j < seg; j++) this.face(c, e[j], e[(j + 1) % seg]); }
    return this;
  }

  /** A turned shape round an axis. Points are [radius, distance along the axis]. */
  spin(m: M | ((i: number) => M), at: V3, axis: V3, pts: [number, number][], seg: number, o: { crease?: number; tag?: (i: number, a: number) => Tag; from?: number; to?: number; inside?: boolean } = {}) {
    const x = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), y = cross(axis, x), arc = o.from !== undefined, a0 = o.from ?? 0, a1 = o.to ?? Math.PI * 2, C = arc ? seg + 1 : seg, cos = Math.cos(o.crease ?? 0.6);
    const mat = typeof m === 'function' ? m : () => m, n2 = pts.slice(1).map((p, i): [number, number] => { const dr = p[0] - pts[i][0], dh = p[1] - pts[i][1], l = Math.hypot(dr, dh) || 1; return [dh / l, -dr / l]; });
    // Outside is on the left of the way the profile runs; `inside` turns it round.
    const s = o.inside ? -1 : 1, put = (i: number, k: number) => { let n = n2[k]; const other = n2[i === k ? k - 1 : k + 1]; if (other && n[0] * other[0] + n[1] * other[1] > cos) n = [n[0] + other[0], n[1] + other[1]]; const l = Math.hypot(...n) || 1; return Array.from({ length: C }, (_, j) => { const a = a0 + ((a1 - a0) * j) / seg, c = Math.cos(a), e = Math.sin(a), [r, h] = pts[i], q = (u: number, v: number): V3 => [x[0] * c * u + y[0] * e * u + axis[0] * v, x[1] * c * u + y[1] * e * u + axis[1] * v, x[2] * c * u + y[2] * e * u + axis[2] * v]; return this.vert(plus(at, q(r, h)), q((n[0] / l) * s, (n[1] / l) * s), mat(k), o.tag?.(i, a)); }); };
    for (let k = 0; k < pts.length - 1; k++) { const a = put(k, k), b = put(k + 1, k); for (let j = 0; j < (arc ? seg : C); j++) this.quad(a[j], a[(j + 1) % C], b[(j + 1) % C], b[j]); }
    return this;
  }

  /** Puts pieces of a meshed skin in: pushed in by `deep`, with walls where neighbours lie at different depths. */
  skin(s: Skin, look: Record<string, Piece | null>, tag: (p: V3, n: V3, piece: string) => Tag, wall = true) {
    const { tri, piece, p, n } = s, ids = new Map<string, number>(), edges = new Map<string, number[]>();
    const depth = (l: Piece, q: V3) => (typeof l.deep === 'function' ? l.deep(q) : l.deep ?? 0), put = (l: Piece, name: string, i: number) => { const k = name + i; let v = ids.get(k); if (v === undefined) { const d = depth(l, p[i]), flip = l.flip ? -1 : 1, q = plus(p[i], n[i], -d); v = this.vert(q, l.bend && d ? unit(plus(n[i], l.bend(p[i]))) : [n[i][0] * flip, n[i][1] * flip, n[i][2] * flip], l.m, { ...tag(p[i], n[i], name), ...l.tag }); ids.set(k, v); } return v; };
    for (let i = 0; i < tri.length; i += 3) {
      const name = piece[i / 3], l = look[name]; if (l) this.face(put(l, name, tri[i]), put(l, name, tri[i + 1]), put(l, name, tri[i + 2]));
      if (wall) for (let j = 0; j < 3; j++) { const a = tri[i + j], b = tri[i + ((j + 1) % 3)], k = a < b ? a + ',' + b : b + ',' + a, e = edges.get(k); if (e) e.push(i / 3); else edges.set(k, [i / 3]); }
    }
    if (!wall) return this;
    // The way from the edge into the deeper piece, averaged over the corners so that round openings look round.
    const walls: { a: number; b: number; hi: number; lo: number }[] = [], inn = new Map<string, V3>();
    for (const [k, e] of edges) {
      if (e.length < 2) continue; const [A, B] = [look[piece[e[0]]], look[piece[e[1]]]]; if (A === undefined || B === undefined || A === B || (!A && !B)) continue;
      const [a, b] = k.split(',').map(Number), m = mix3(p[a], p[b], 0.5), dA = A ? depth(A, m) : 99, dB = B ? depth(B, m) : 99; if (Math.abs(dA - dB) < 1e-4) continue;
      const [hi, lo] = dA < dB ? [e[0], e[1]] : [e[1], e[0]], low = look[piece[lo]]; if (!low?.wall && low) continue; const c = [0, 1, 2].map((j) => tri[lo * 3 + j]).find((i) => i !== a && i !== b)!, along = unit(sub(p[b], p[a]));
      let g = sub(p[c], m); g = plus(g, along, -dot(g, along)); g = unit(plus(g, n[a], -dot(g, n[a]))); walls.push({ a, b, hi, lo }); for (const i of [a, b]) { const q = piece[lo] + i; inn.set(q, plus(inn.get(q) ?? [0, 0, 0], g)); }
    }
    for (const { a, b, hi, lo } of walls) {
      const H = look[piece[hi]]!, L = look[piece[lo]], [m, ao] = L?.wall ?? H.lip ?? [M.Under, 0.4], v = [a, b].map((i) => { const g = unit(inn.get(piece[lo] + i)!), top = depth(H, p[i]), low = L ? depth(L, p[i]) : 0, from = plus(p[i], n[i], -top), to = L ? plus(p[i], n[i], -low) : plus(plus(p[i], n[i], -top), [0, 0, -1], H.hem ?? 0.03), t = tag(p[i], n[i], piece[hi]); return [this.vert(from, unit(plus(n[i], g, 0.8)), m, { ...t, e: 0.5, ao: (t.ao ?? 1) * (ao + 1) * 0.5 }), this.vert(to, g, m, { ...t, e: 0.5, ao: (t.ao ?? 1) * ao })]; });
      this.quad(v[0][0], v[1][0], v[1][1], v[0][1]);
    }
    return this;
  }
}

/** How one piece of the skin is made. */
export interface Piece {
  m: M;
  /** Metres it lies below the skin. */
  deep?: number | ((p: V3) => number);
  /** What closes the step down to it: material and shade at the bottom. Without it there is no wall. */
  wall?: [M, number];
  /** For the neighbour of a hole: what its edge is made of, and how far it turns in. */
  lip?: [M, number]; hem?: number;
  /** Seen from inside. */
  flip?: boolean;
  bend?: (p: V3) => V3;
  tag?: Tag;
}
