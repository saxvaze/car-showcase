import * as THREE from 'three/webgpu';
import type { Side } from '../plan';

/** Linear colour, 0..1. */
export type RGB = readonly [number, number, number];
export interface Box { x0: number; x1: number; z0: number; z1: number }

/** What a surface is made of: a layer of the baked wall textures, its colour, how rough and how metallic. */
export interface Brush { tint: RGB; layer: number; rough: number; metal?: number }

/** One side of a box, seen from outside: `u` runs to the right in metres from its left end, `out` stands off the wall. */
export interface Face { x: number; z: number; tx: number; tz: number; nx: number; nz: number; len: number; side: Side }
export function faceOf(b: Box, side: Side): Face {
  switch (side) {
    case 's': return { x: b.x0, z: b.z1, tx: 1, tz: 0, nx: 0, nz: 1, len: b.x1 - b.x0, side };
    case 'n': return { x: b.x1, z: b.z0, tx: -1, tz: 0, nx: 0, nz: -1, len: b.x1 - b.x0, side };
    case 'e': return { x: b.x1, z: b.z1, tx: 0, tz: -1, nx: 1, nz: 0, len: b.z1 - b.z0, side };
    case 'w': return { x: b.x0, z: b.z0, tx: 0, tz: 1, nx: -1, nz: 0, len: b.z1 - b.z0, side };
  }
}
/** Part of a face, or the same face standing further back or out. */
export const part = (f: Face, u0: number, u1: number, out = 0): Face => ({ ...f, x: f.x + f.tx * u0 + f.nx * out, z: f.z + f.tz * u0 + f.nz * out, len: u1 - u0 });
/** A face turned by an angle around its left end (for the slanted sides of bay windows). */
export const turned = (f: Face, a: number, len: number): Face => { const c = Math.cos(a), s = Math.sin(a), tx = f.tx * c + f.nx * s, tz = f.tz * c + f.nz * s; return { ...f, tx, tz, nx: -tz, nz: tx, len }; };
export const at = (f: Face, u: number, v: number, out = 0): [number, number, number] => [f.x + f.tx * u + f.nx * out, v, f.z + f.tz * u + f.nz * out];
/** Metres from the middle of the face towards +x or +z, as the plan of the signs counts. */
export const alongOf = (f: Face, u: number) => (f.tx + f.tz) * (u - f.len / 2);

/** The grid of windows a wall belongs to, so that the shader knows where dirt runs down and where a pane ends. */
export interface Grid { bay: number; floor: number; u0: number; v0: number; ow: number; sill: number; oh: number }
/** Window sizes are stored in steps of 2 cm. */
export const snap = (m: number) => Math.round(m / 0.02) * 0.02;

export const KIND = { wall: 0, window: 1, glow: 2 } as const;
const SIDES: Side[] = ['n', 'e', 's', 'w'];

/** Gathers triangles for one mesh of the facade material. Set `brush`, `grid`, `flood` first, then add shapes. */
export class Shape {
  private cap = 4096; private icap = 6144; n = 0; k = 0;
  private pos = new Float32Array(this.cap * 3); private nor = new Int8Array(this.cap * 4); private tint = new Uint8Array(this.cap * 4); private mat = new Uint8Array(this.cap * 4); private lit = new Uint8Array(this.cap * 4); private grd = new Float32Array(this.cap * 4); private win = new Uint8Array(this.cap * 4);
  private idx = new Uint32Array(this.icap);
  brush: Brush = { tint: [0.3, 0.3, 0.3], layer: 3, rough: 0.9 };
  /** Light from floodlights at the foot of a wall: `k` at y0, nothing at y1. */
  flood: { y0: number; y1: number; color: RGB; k: number } | null = null;
  private g: [number, number, number, number] = [0, 0, 0, 0]; private w: [number, number, number, number] = [0, 0, 0, 0];
  private kind = 0; private light: [number, number, number, number] = [0, 0, 0, 0];

  get tris() { return this.k / 3; }

  setGrid(f: Face | null, g?: Grid) { if (!f || !g) { this.g = [0, 0, 0, 0]; this.w = [0, 0, 0, 0]; return; } this.g = [g.bay, g.floor, f.x * f.tx + f.z * f.tz + g.u0, g.v0]; this.w = [Math.round(g.ow / 0.02), Math.round(g.sill / 0.02), Math.round(g.oh / 0.02), 0]; }

  private grow(v: number, i: number) {
    if (this.n + v > this.cap) { while (this.n + v > this.cap) this.cap *= 2; const c = this.cap, f = (a: Float32Array, s: number) => { const b = new Float32Array(c * s); b.set(a); return b; }, u = (a: Uint8Array) => { const b = new Uint8Array(c * 4); b.set(a); return b; }; this.pos = f(this.pos, 3); this.grd = f(this.grd, 4); const nn = new Int8Array(c * 4); nn.set(this.nor); this.nor = nn; this.tint = u(this.tint); this.mat = u(this.mat); this.lit = u(this.lit); this.win = u(this.win); }
    if (this.k + i > this.icap) { while (this.k + i > this.icap) this.icap *= 2; const b = new Uint32Array(this.icap); b.set(this.idx); this.idx = b; }
  }

  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, ao: number) {
    const i = this.n++, i4 = i * 4, i3 = i * 3, b = this.brush, t = b.tint;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z; this.nor[i4] = nx * 127; this.nor[i4 + 1] = ny * 127; this.nor[i4 + 2] = nz * 127;
    // Colours are kept as square roots: 8 bits are too few for dark linear ones.
    this.tint[i4] = Math.sqrt(t[0]) * 255; this.tint[i4 + 1] = Math.sqrt(t[1]) * 255; this.tint[i4 + 2] = Math.sqrt(t[2]) * 255; this.tint[i4 + 3] = ao * 255;
    this.mat[i4] = b.layer; this.mat[i4 + 1] = b.rough * 255; this.mat[i4 + 2] = (b.metal ?? 0) * 255; this.mat[i4 + 3] = this.kind;
    const l = this.light, f = this.flood;
    if (f && this.kind === 0) { const k = Math.min(1, Math.max(0, 1 - (y - f.y0) / (f.y1 - f.y0))) * f.k; this.lit[i4] = f.color[0] * 255; this.lit[i4 + 1] = f.color[1] * 255; this.lit[i4 + 2] = f.color[2] * 255; this.lit[i4 + 3] = Math.min(1, k) * 255; }
    else { this.lit[i4] = l[0] * 255; this.lit[i4 + 1] = l[1] * 255; this.lit[i4 + 2] = l[2] * 255; this.lit[i4 + 3] = l[3] * 255; }
    this.grd.set(this.g, i4); this.win.set(this.w, i4);
  }

  /** Four corners, anticlockwise from outside. `ao` is how open the place is at each of them. */
  quad(a: ArrayLike<number>, b: ArrayLike<number>, c: ArrayLike<number>, d: ArrayLike<number>, ao0 = 1, ao1 = ao0, ao2 = ao1, ao3 = ao0) {
    this.grow(4, 6);
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const o = this.n; this.vert(a[0], a[1], a[2], x, y, z, ao0); this.vert(b[0], b[1], b[2], x, y, z, ao1); this.vert(c[0], c[1], c[2], x, y, z, ao2); this.vert(d[0], d[1], d[2], x, y, z, ao3);
    const i = this.idx, k = this.k; i[k] = o; i[k + 1] = o + 1; i[k + 2] = o + 2; i[k + 3] = o; i[k + 4] = o + 2; i[k + 5] = o + 3; this.k += 6;
  }
  /** Same, with a normal per corner, for round things. */
  smooth(p: ArrayLike<number>[], n: ArrayLike<number>[], ao = 1) { this.grow(4, 6); const o = this.n; for (let i = 0; i < 4; i++) this.vert(p[i][0], p[i][1], p[i][2], n[i][0], n[i][1], n[i][2], ao); this.idx.set([o, o + 1, o + 2, o, o + 2, o + 3], this.k); this.k += 6; }

  /** A flat piece of wall. */
  flat(f: Face, u0: number, u1: number, v0: number, v1: number, out = 0, ao = 1, aoTop = ao) { this.quad(at(f, u0, v0, out), at(f, u1, v0, out), at(f, u1, v1, out), at(f, u0, v1, out), ao, ao, aoTop, aoTop); }

  /** A bar standing on the wall from `back` to `out`: front, and the sides asked for ('l', 'r', 't', 'b'). The sides get darker towards the wall. */
  bar(f: Face, u0: number, u1: number, v0: number, v1: number, back: number, out: number, sides = 'lrtb', deep = 0.5, ao = 1) {
    this.flat(f, u0, u1, v0, v1, out, ao);
    const l0 = at(f, u0, v0, back), l1 = at(f, u0, v1, back), r0 = at(f, u1, v0, back), r1 = at(f, u1, v1, back), L0 = at(f, u0, v0, out), L1 = at(f, u0, v1, out), R0 = at(f, u1, v0, out), R1 = at(f, u1, v1, out);
    if (sides.includes('l')) this.quad(l0, L0, L1, l1, deep, ao, ao, deep);
    if (sides.includes('r')) this.quad(R0, r0, r1, R1, ao, deep, deep, ao);
    if (sides.includes('t')) this.quad(L1, R1, r1, l1, ao, ao, deep, deep);
    if (sides.includes('b')) this.quad(l0, r0, R0, L0, deep, deep, ao, ao);
  }
  /** The same with rounded-off edges that catch the light. */
  block(f: Face, u0: number, u1: number, v0: number, v1: number, back: number, out: number, b = 0.02, deep = 0.6) {
    const o = out - b, a0 = at(f, u0, v0, o), a1 = at(f, u1, v0, o), a2 = at(f, u1, v1, o), a3 = at(f, u0, v1, o), c0 = at(f, u0 + b, v0 + b, out), c1 = at(f, u1 - b, v0 + b, out), c2 = at(f, u1 - b, v1 - b, out), c3 = at(f, u0 + b, v1 - b, out);
    this.quad(c0, c1, c2, c3); this.quad(a0, a1, c1, c0); this.quad(a1, a2, c2, c1); this.quad(a2, a3, c3, c2); this.quad(a3, a0, c0, c3);
    const l0 = at(f, u0, v0, back), l1 = at(f, u0, v1, back), r0 = at(f, u1, v0, back), r1 = at(f, u1, v1, back);
    this.quad(l0, a0, a3, l1, deep, 1, 1, deep); this.quad(a1, r0, r1, a2, 1, deep, deep, 1); this.quad(a3, a2, r1, l1, 1, 1, deep, deep); this.quad(l0, r0, a1, a0, deep, deep, 1, 1);
  }
  /** A box in the open, square to the world. */
  box(b: Box, y0: number, y1: number, bevel = 0, bottom = true) {
    const f = faceOf(b, 's'), d = b.z1 - b.z0;
    if (bevel) { this.block(f, 0, f.len, y0, y1, -d / 2, 0, bevel, 1); this.block(faceOf(b, 'n'), 0, f.len, y0, y1, -d / 2, 0, bevel, 1); return; }
    for (const s of SIDES) { const g = faceOf(b, s); this.flat(g, 0, g.len, y0, y1); }
    this.quad([b.x0, y1, b.z1], [b.x1, y1, b.z1], [b.x1, y1, b.z0], [b.x0, y1, b.z0]); if (bottom) this.quad([b.x0, y0, b.z0], [b.x1, y0, b.z0], [b.x1, y0, b.z1], [b.x0, y0, b.z1]);
  }
  /** A moulding along part of a wall, from a section of [out, y] points running upwards, with closed ends. */
  mould(f: Face, u0: number, u1: number, pts: readonly (readonly [number, number])[], y = 0) {
    for (let i = 0; i + 1 < pts.length; i++) { const [a, ya] = pts[i], [b, yb] = pts[i + 1]; this.quad(at(f, u0, y + ya, a), at(f, u1, y + ya, a), at(f, u1, y + yb, b), at(f, u0, y + yb, b)); }
    for (let i = 0; i + 1 < pts.length; i++) { const [a, ya] = pts[i], [b, yb] = pts[i + 1]; if (a <= 0 && b <= 0) continue; this.quad(at(f, u0, y + ya, 0), at(f, u0, y + ya, a), at(f, u0, y + yb, b), at(f, u0, y + yb, 0), 0.7, 1, 1, 0.7); this.quad(at(f, u1, y + ya, a), at(f, u1, y + ya, 0), at(f, u1, y + yb, 0), at(f, u1, y + yb, b), 1, 0.7, 0.7, 1); }
  }
  /** A moulding all the way round a box, with mitred corners. Sides not in `on` stay flush with the wall (a neighbour stands there). */
  ring(b: Box, on: string, pts: readonly (readonly [number, number])[], y = 0) {
    const e = (s: Side) => (on.includes(s) ? 1 : 0), n = e('n'), s = e('s'), w = e('w'), o = e('e');
    const c = (out: number, v: number) => [[b.x1 + out * o, v, b.z0 - out * n], [b.x0 - out * w, v, b.z0 - out * n], [b.x0 - out * w, v, b.z1 + out * s], [b.x1 + out * o, v, b.z1 + out * s]];
    for (let i = 0; i + 1 < pts.length; i++) { const A = c(pts[i][0], y + pts[i][1]), B = c(pts[i + 1][0], y + pts[i + 1][1]); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; this.quad(A[k], A[j], B[j], B[k]); } }
  }
  /** Turned on a lathe: [radius, y] points running upwards. `seg` 4 gives a square, 8 an octagon. */
  lathe(x: number, z: number, pts: readonly (readonly [number, number])[], seg = 12, round = true, turn = 0) {
    const cs = Array.from({ length: seg + 1 }, (_, i) => { const a = turn + (i / seg) * Math.PI * 2; return [Math.sin(a), Math.cos(a)]; });
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ra, ya] = pts[i], [rb, yb] = pts[i + 1], l = Math.hypot(yb - ya, ra - rb) || 1, h = (yb - ya) / l, up = (ra - rb) / l;
      for (let k = 0; k < seg; k++) { const [s0, c0] = cs[k], [s1, c1] = cs[k + 1], p = [[x + s0 * ra, ya, z + c0 * ra], [x + s1 * ra, ya, z + c1 * ra], [x + s1 * rb, yb, z + c1 * rb], [x + s0 * rb, yb, z + c0 * rb]]; if (round) this.smooth(p, [[s0 * h, up, c0 * h], [s1 * h, up, c1 * h], [s1 * h, up, c1 * h], [s0 * h, up, c0 * h]]); else this.quad(p[0], p[1], p[2], p[3]); }
    }
  }
  /** A straight round bar. */
  rod(a: readonly number[], b: readonly number[], r: number, seg = 5) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, w = [d[0] / l, d[1] / l, d[2] / l], h = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u = [h[1] * w[2] - h[2] * w[1], h[2] * w[0] - h[0] * w[2], h[0] * w[1] - h[1] * w[0]]; const m = Math.hypot(u[0], u[1], u[2]); u = u.map((x) => x / m); const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const dir = (i: number) => { const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; }, on = (p: readonly number[], n: number[]) => [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r];
    for (let i = 0; i < seg; i++) { const n0 = dir(i), n1 = dir(i + 1); this.smooth([on(a, n0), on(a, n1), on(b, n1), on(b, n0)], [n0, n1, n1, n0]); }
  }

  /** Glass with rooms behind it. `kind` is the sort of window (see WINDOW in material.ts), `rooms` how many bays share a room. */
  glass(f: Face, u0: number, u1: number, v0: number, v1: number, out: number, g: Grid, o: { kind: number; rooms: number; share: number; seed: number; warm: number; power: number; frame: RGB; rough: number; metal: number }) {
    const b = this.brush, l = this.light; this.setGrid(f, g); this.w[3] = o.kind; this.kind = KIND.window; this.brush = { tint: o.frame, layer: o.rooms, rough: o.rough, metal: o.metal }; this.light = [o.share, o.seed, o.warm, o.power];
    this.flat(f, u0, u1, v0, v1, out); this.kind = KIND.wall; this.brush = b; this.light = l; this.setGrid(null);
  }
  /** Runs `draw` with everything glowing by itself: `k` is how bright, up to 40. */
  glowing(color: RGB, k: number, draw: () => void) { const l = this.light; this.kind = KIND.glow; this.light = [Math.sqrt(color[0]), Math.sqrt(color[1]), Math.sqrt(color[2]), Math.sqrt(Math.min(1, k / 40))]; draw(); this.kind = KIND.wall; this.light = l; }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.n, a = (name: string, arr: Float32Array | Int8Array | Uint8Array, size: number, norm = false) => g.setAttribute(name, new THREE.BufferAttribute(arr.slice(0, n * size), size, norm));
    a('position', this.pos, 3); a('normal', this.nor, 4, true); a('aTint', this.tint, 4, true); a('aMat', this.mat, 4, true); a('aLit', this.lit, 4, true); a('aGrid', this.grd, 4); a('aWin', this.win, 4, true);
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.k), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
