import { rng, type Rng } from '../../core/math';
import { covered, SIGNS } from '../signs/plan';
import type { Side } from '../plan';
import type { Mass, Tier } from './massing';
import { WINDOW } from './material';
import { alongOf, at, faceOf, part, Shape, snap, turned, type Brush, type Face, type Grid, type RGB } from './shape';
import { LAYER_OF as L } from './textures';

/** Everything the walls of one building are made with. `main` is seen from everywhere, `fine` only from nearby. */
export interface Build { m: Mass; main: Shape; /** The same walls as flat pictures, for the small live reflections. */ far: Shape; fine: (side: Side) => Shape; r: Rng; wall: Brush; trim: Brush; iron: Brush; frame: RGB; warm: number; share: number; power: number; seed: number; variant: number }

const WALLS: Record<string, RGB[]> = {
  brick: [[0.235, 0.115, 0.082], [0.155, 0.098, 0.076], [0.32, 0.235, 0.155], [0.27, 0.145, 0.10], [0.38, 0.35, 0.30], [0.135, 0.088, 0.074]],
  limestone: [[0.40, 0.345, 0.27], [0.335, 0.30, 0.25], [0.43, 0.385, 0.315], [0.30, 0.245, 0.185]],
  deco: [[0.38, 0.315, 0.24], [0.275, 0.235, 0.20], [0.41, 0.37, 0.315], [0.165, 0.125, 0.10], [0.32, 0.215, 0.145]],
  modern: [[0.40, 0.375, 0.335], [0.205, 0.205, 0.205], [0.46, 0.43, 0.38], [0.115, 0.113, 0.115], [0.29, 0.25, 0.205]],
  glass: [[0.075, 0.095, 0.10], [0.135, 0.092, 0.05], [0.045, 0.085, 0.115], [0.055, 0.055, 0.06], [0.07, 0.115, 0.10]],
  castiron: [[0.37, 0.335, 0.27], [0.085, 0.13, 0.108], [0.155, 0.185, 0.205], [0.24, 0.205, 0.165], [0.33, 0.245, 0.18]],
  brownstone: [[0.225, 0.142, 0.103], [0.265, 0.175, 0.125], [0.18, 0.122, 0.095], [0.33, 0.255, 0.185], [0.36, 0.33, 0.28], [0.21, 0.205, 0.19]],
};
export const IRON: Brush = { tint: [0.022, 0.023, 0.025], layer: L.metal, rough: 0.8, metal: 0.25 };
const STONE_TRIM: RGB[] = [[0.38, 0.34, 0.275], [0.30, 0.27, 0.23], [0.25, 0.165, 0.12]];

export function build(m: Mass, main: Shape, far: Shape, fine: (side: Side) => Shape): Build {
  const r = rng(m.lot.seed ^ 0x77aa), s = m.lot.style, tint = r.pick(WALLS[s]), k = r.range(0.88, 1.1), t: RGB = [tint[0] * k, tint[1] * k, tint[2] * k], office = s === 'glass' || s === 'modern' || (s === 'deco' && r.chance(0.6)) || (s === 'castiron' && r.chance(0.5));
  const wall: Brush = { tint: t, layer: s === 'brick' ? L.brick : s === 'limestone' ? L.ashlar : s === 'castiron' ? L.metal : L.stone, rough: s === 'castiron' ? 0.95 : 1 };
  const trim: Brush = s === 'brick' ? { tint: r.pick(STONE_TRIM), layer: L.stone, rough: 1 } : { ...wall, layer: s === 'castiron' ? L.metal : L.stone, tint: [Math.min(0.5, t[0] * 1.12), Math.min(0.5, t[1] * 1.1), Math.min(0.5, t[2] * 1.08)] };
  const frame = r.pick<RGB>([[0.42, 0.40, 0.35], [0.03, 0.045, 0.038], [0.05, 0.045, 0.042], [0.10, 0.05, 0.035], [0.30, 0.31, 0.30]]);
  return { m, main, far, fine, r, wall, trim, iron: IRON, frame, warm: office ? (r.chance(0.16) ? r.range(0.1, 0.28) : r.range(0.42, 0.78)) : r.range(0.68, 0.94), share: office ? r.range(0.38, 0.58) : r.range(0.36, 0.5), power: office ? r.range(0.36, 0.56) : r.range(0.42, 0.6), seed: r(), variant: r.int(0, 2) };
}

interface Spec { bay: number; floor: number; ow: number; sill: number; oh: number; recess: number; kind: number; rooms: number; margin?: number; wall: Brush; spandrel?: Brush; /** How far the panels between floors stand behind the piers. */ back?: number; /** How far pier `i` stands out. */ pier?: (i: number, n: number) => number; share?: number; rough?: number; metal?: number; tint?: RGB }
interface Laid { n: number; m: number; bay: number; floor: number; u0: number; v0: number; ow: number; sill: number; oh: number }
const middle = (g: Laid, i: number) => g.u0 + (i + 0.5) * g.bay;

/**
 * A wall with windows, made of long strips: a pier between every two columns of windows and a band between every two floors,
 * all standing in front of one large sheet of glass. True depth for a handful of triangles, however tall it is.
 */
export function gridWall(b: Build, s: Shape, f: Face, u0: number, u1: number, v0: number, v1: number, o: Spec): Laid {
  const mg = o.margin ?? 0.5, n = Math.max(1, Math.round((u1 - u0 - 2 * mg) / o.bay)), m = Math.max(1, Math.round((v1 - v0) / o.floor)), bay = (u1 - u0 - 2 * mg) / n, floor = (v1 - v0) / m, ow = snap(Math.min(o.ow, bay - 0.24)), sill = snap(Math.min(o.sill, floor * 0.42)), oh = snap(Math.min(o.oh, floor - sill - 0.24)), g = { bay, floor, u0: u0 + mg, v0, ow, sill, oh }, laid: Laid = { n, m, ...g };
  const seed = (b.seed * 0.61 + f.side.charCodeAt(0) * 0.137 + v0 * 0.0071) % 1;
  s.glass(f, u0, u1, v0, v1, -o.recess, g, { kind: o.kind, rooms: o.rooms, share: o.share ?? b.share, seed, warm: b.warm, power: b.power, frame: o.tint ?? b.frame, rough: o.rough ?? 0.06, metal: o.metal ?? 0 });
  picture(b, f, u0, u1, v0, v1, g, { kind: o.kind, rooms: o.rooms, share: o.share ?? b.share, seed }, o.wall.tint, s.flood);
  s.brush = o.wall; s.setGrid(f, g);
  for (let i = 0; i <= n; i++) { const a = i === 0 ? u0 : g.u0 + i * bay - (bay - ow) / 2, c = i === n ? u1 : g.u0 + i * bay + (bay - ow) / 2; if (c - a < 0.02) continue; s.bar(f, a, c, v0, v1, -o.recess, o.pier?.(i, n) ?? 0, (i === 0 ? '' : 'l') + (i === n ? '' : 'r'), 0.35); }
  const back = -(o.back ?? 0.004), sp = o.spandrel ?? o.wall, panel = sp.layer >= L.chevron; s.brush = sp;
  for (let j = 0; j <= m; j++) { const a = j === 0 ? v0 : v0 + (j - 1) * floor + sill + oh, c = j === m ? v1 : v0 + j * floor + sill; if (c - a < 0.02) continue; if (panel) s.setGrid(f, { ...g, v0: a, floor: c - a }); s.bar(f, u0, u1, a, c, -o.recess, back, (j === 0 ? '' : 'b') + (j === m ? '' : 't'), 0.35); }
  s.setGrid(null); return laid;
}

/** Leaves a flat copy of a wall for the reflections. */
function picture(b: Build, f: Face, u0: number, u1: number, v0: number, v1: number, g: Grid, o: { kind: number; rooms: number; share: number; seed: number }, tint: RGB, flood: Shape['flood']) { b.far.flood = flood; b.far.glass(f, u0, u1, v0, v1, 0, g, { ...o, warm: b.warm, power: b.power, frame: tint, rough: 1, metal: 0 }); b.far.flood = null; }

/** Calls back for every window up to a height. */
function each(g: Laid, top: number, cb: (u: number, v: number, i: number, j: number) => void) { for (let j = 0; j < g.m; j++) { const v = g.v0 + j * g.floor + g.sill; if (v > top) break; for (let i = 0; i < g.n; i++) cb(middle(g, i), v, i, j); } }
const DETAIL = 40;

export const CORNICE = (h: number, out: number) => [[0, 0], [0.05, 0], [0.07, h * 0.08], [0.05, h * 0.1], [0.06, h * 0.36], [out * 0.22, h * 0.42], [out * 0.28, h * 0.52], [out * 0.78, h * 0.6], [out * 0.82, h * 0.72], [out * 0.96, h * 0.86], [out, h * 0.9], [out, h * 0.96], [0, h]] as [number, number][];
const BELT: [number, number][] = [[0, 0], [0.06, 0.01], [0.13, 0.1], [0.13, 0.2], [0.18, 0.24], [0.18, 0.32], [0, 0.36]];
const SMALL: [number, number][] = [[0, 0], [0.07, 0.04], [0.1, 0.12], [0.1, 0.18], [0, 0.2]];

/** Roof edge with a coping, and the roof itself. */
export function parapet(b: Build, t: Tier, h = 0.95, brush = b.wall) {
  const s = b.main; s.brush = brush; s.ring(t, 'nesw', [[0, 0], [0, h - 0.16]], t.y1); s.brush = b.trim; s.ring(t, 'nesw', [[0, h - 0.16], [0.07, h - 0.14], [0.08, h - 0.02], [-0.3, h]], t.y1); s.brush = brush; s.ring(t, 'nesw', [[-0.3, h], [-0.3, 0]], t.y1);
  roofCap(b, t, t.y1 + 0.02);
}
export function roofCap(b: Build, t: Tier, y: number) { const s = b.main; s.brush = { tint: [0.06, 0.058, 0.056], layer: L.tar, rough: 1 }; b.far.brush = s.brush; b.far.quad([t.x0, y, t.z1], [t.x1, y, t.z1], [t.x1, y, t.z0], [t.x0, y, t.z0]); s.quad([t.x0, y, t.z1], [t.x1, y, t.z1], [t.x1, y, t.z0], [t.x0, y, t.z0], 0.8); }

/** Iron stairs on the front of a house: a grating and railing per floor, steep steps between. */
function fireEscape(s: Shape, f: Face, u0: number, u1: number, floors: number[], iron: Brush) {
  s.brush = iron; const out = 0.88, w = u1 - u0;
  floors.forEach((y, k) => {
    s.bar(f, u0, u1, y - 0.07, y, out - 0.05, out, 'lrtb', 1); s.bar(f, u0, u0 + 0.05, y - 0.07, y, 0, out, 'rtb', 1); s.bar(f, u1 - 0.05, u1, y - 0.07, y, 0, out, 'ltb', 1);
    for (let i = 0; i < 11; i++) { const o = 0.05 + i * 0.075, hole = k > 0 ? 1.0 : 0; s.bar(f, u0 + 0.05 + hole, u1 - 0.05, y - 0.045, y - 0.008, o, o + 0.032, 'tb', 1); }
    for (const [h, q] of [[0.92, 0.035], [0.5, 0.022]] as const) { s.bar(f, u0, u1, y + h, y + h + q, out - q, out, 'tb', 1); for (const u of [u0, u1 - q]) s.bar(f, u, u + q, y + h, y + h + q, 0, out, 'lrtb', 1); }
    const n = Math.round(w / 0.17); for (let i = 0; i <= n; i++) { const u = u0 + (i / n) * (w - 0.018); s.bar(f, u, u + 0.018, y, y + 0.92, out - 0.018, out, 'lr', 1); }
    for (const u of [u0, u1 - 0.018]) for (let i = 1; i < 5; i++) s.bar(f, u, u + 0.018, y, y + 0.92, i * 0.175, i * 0.175 + 0.018, 'lr', 1);
    for (const u of [u0 + 0.12, u1 - 0.17]) s.rod(at(f, u, y - 0.75, 0.02), at(f, u, y - 0.06, out - 0.1), 0.018, 4);
    const next = floors[k + 1]; if (next === undefined) return; const up = k % 2 === 0, a = up ? u0 + w * 0.78 : u0 + 0.35 + w * 0.12, c = up ? u0 + 0.3 : u0 + w * 0.72;
    for (const o of [0.12, 0.6]) { s.rod(at(f, a, y, o), at(f, c, next, o), 0.03, 4); s.rod(at(f, a, y + 0.8, o), at(f, c, next + 0.8, o), 0.014, 4); }
    const steps = Math.round((next - y) / 0.24); for (let i = 1; i < steps; i++) { const q = i / steps, u = a + (c - a) * q, v = y + (next - y) * q; s.bar(f, u - 0.1, u + 0.1, v - 0.02, v, 0.12, 0.6, 'tb', 1); }
  });
  // The drop ladder at the bottom.
  const y = floors[0], u = u0 + w * 0.2; for (const q of [0, 0.4]) s.rod(at(f, u + q, y - 1.35, out - 0.1), at(f, u + q, y + 0.9, out - 0.1), 0.018, 4); for (let i = 0; i < 6; i++) s.rod(at(f, u, y - 1.3 + i * 0.3, out - 0.1), at(f, u + 0.4, y - 1.3 + i * 0.3, out - 0.1), 0.012, 4);
}

function airConditioner(s: Shape, f: Face, u: number, v: number, r: Rng) { s.brush = { tint: [0.30, 0.295, 0.27], layer: L.metal, rough: 0.9 }; const w = r.range(0.27, 0.33), o = r.range(0.24, 0.33); s.block(f, u - w, u + w, v + 0.02, v + 0.42, -0.2, o, 0.015); s.brush = { tint: [0.13, 0.13, 0.125], layer: L.ribs, rough: 1 }; s.flat(f, u - w + 0.05, u + w - 0.05, v + 0.07, v + 0.37, o + 0.004); }

/** Stone frame round one window: jambs, a head with a small cornice or a gable, a sill on brackets. */
function surround(s: Shape, f: Face, u: number, v: number, ow: number, oh: number, brush: Brush, head: 'flat' | 'gable' | 'arch') {
  s.brush = brush; const a = u - ow / 2, c = u + ow / 2, w = 0.15;
  s.bar(f, a - w, a, v - 0.02, v + oh, 0, 0.07, 'lrt'); s.bar(f, c, c + w, v - 0.02, v + oh, 0, 0.07, 'lrt'); s.bar(f, a - w, c + w, v + oh, v + oh + 0.24, 0, 0.09, 'lrb'); s.mould(f, a - w - 0.06, c + w + 0.06, [[0, 0], [0.12, 0.03], [0.24, 0.1], [0.25, 0.15], [0, 0.17]], v + oh + 0.24);
  s.block(f, a - w - 0.05, c + w + 0.05, v - 0.16, v - 0.02, 0, 0.2, 0.02); for (const q of [a - w, c + 0.01]) s.block(f, q, q + w - 0.02, v - 0.4, v - 0.16, 0, 0.12, 0.02);
  const y = v + oh + 0.41, l = a - w - 0.06, r = c + w + 0.06, mid = (l + r) / 2;
  if (head === 'gable') { const h = (r - l) * 0.24; for (const [p, q] of [[l, mid], [mid, r]] as const) { const va = p === l ? y : y + h, vb = p === l ? y + h : y; s.quad(at(f, p, va, 0.24), at(f, q, vb, 0.24), at(f, q, vb + 0.13, 0.26), at(f, p, va + 0.13, 0.26)); s.quad(at(f, p, va + 0.13, 0.26), at(f, q, vb + 0.13, 0.26), at(f, q, vb + 0.15, 0), at(f, p, va + 0.15, 0)); s.quad(at(f, p, va, 0.06), at(f, q, vb, 0.06), at(f, q, vb, 0.24), at(f, p, va, 0.24), 0.5); } s.quad(at(f, l, y, 0.06), at(f, r, y, 0.06), at(f, mid, y + h, 0.06), at(f, mid, y + h, 0.06), 0.7); }
  if (head === 'arch') { const N = 8, R = (r - l) / 2, h = R * 0.42; const p = (i: number, k: number, o: number) => { const t = Math.PI * (1 - i / N); return at(f, mid + Math.cos(t) * R, y + Math.sin(t) * h + k, o); }; for (let i = 0; i < N; i++) { s.quad(p(i, 0, 0.24), p(i + 1, 0, 0.24), p(i + 1, 0.13, 0.26), p(i, 0.13, 0.26)); s.quad(p(i, 0.13, 0.26), p(i + 1, 0.13, 0.26), p(i + 1, 0.15, 0), p(i, 0.15, 0)); s.quad(p(i, 0, 0.05), p(i + 1, 0, 0.05), p(i + 1, 0, 0.24), p(i, 0, 0.24), 0.5); } }
}

/** Little blocks under a cornice. */
function modillions(s: Shape, f: Face, y: number, h: number, out: number, step: number, brush: Brush) { s.brush = brush; const n = Math.round(f.len / step); for (let i = 0; i < n; i++) { const u = (i + 0.5) * (f.len / n), w = step * 0.2; s.bar(f, u - w, u + w, y, y + h, 0, out, 'lrb', 0.5, 0.9); } }

/** Half a round column with foot and capital. */
function column(s: Shape, f: Face, u: number, v0: number, v1: number, r: number) {
  const N = 5, p = (i: number, v: number, q: number) => { const a = Math.PI * (i / N); return at(f, u - Math.cos(a) * q, v, Math.sin(a) * q); }, n = (i: number) => { const a = Math.PI * (i / N), c = -Math.cos(a), k = Math.sin(a); return [f.tx * c + f.nx * k, 0, f.tz * c + f.nz * k]; };
  for (let i = 0; i < N; i++) s.smooth([p(i, v0 + 0.3, r), p(i + 1, v0 + 0.3, r), p(i + 1, v1 - 0.34, r * 0.88), p(i, v1 - 0.34, r * 0.88)], [n(i), n(i + 1), n(i + 1), n(i)]);
  s.block(f, u - r * 1.3, u + r * 1.3, v0, v0 + 0.22, 0, r * 1.3, 0.02); s.block(f, u - r * 1.12, u + r * 1.12, v0 + 0.22, v0 + 0.32, 0, r * 1.14, 0.03); s.block(f, u - r * 1.1, u + r * 1.1, v1 - 0.36, v1 - 0.22, 0, r * 1.1, 0.03); s.block(f, u - r * 1.45, u + r * 1.45, v1 - 0.22, v1, 0, r * 1.45, 0.03);
}

/** Is this piece of a street front free of signs? */
const free = (b: Build, f: Face, u: number, y: number, w: number, h: number) => !covered(b.m.lot.id, f.side, alongOf(f, u), y, w, h);

type Styler = (b: Build, f: Face, t: Tier, y0: number, street: boolean, last: boolean) => void;

const brick: Styler = (b, f, t, y0, street) => {
  const pair = b.variant === 1, g = gridWall(b, b.main, f, 0, f.len, y0, t.y1, { bay: pair ? 3.3 : 2.35, floor: 3.35, ow: pair ? 1.9 : 1.08, sill: 0.86, oh: 1.74, recess: 0.24, kind: WINDOW.sash, rooms: 1, margin: 0.55, wall: b.wall }), s = b.fine(f.side);
  if (street) {
    const e = b.r.range(0.05, 0.16);
    each(g, DETAIL, (u, v, i, j) => { s.brush = b.trim; s.block(f, u - g.ow / 2 - 0.1, u + g.ow / 2 + 0.1, v - 0.13, v, 0, 0.12, 0.02); s.block(f, u - g.ow / 2 - 0.16, u + g.ow / 2 + 0.16, v + g.oh, v + g.oh + 0.3, -0.05, 0.045, 0.015); if (b.variant === 0) s.block(f, u - 0.11, u + 0.11, v + g.oh - 0.02, v + g.oh + 0.36, 0, 0.09, 0.02); if (pair) { s.brush = { tint: b.frame, layer: L.metal, rough: 0.8 }; s.bar(f, u - 0.07, u + 0.07, v, v + g.oh, -0.24, -0.1, 'lr'); } if (b.r.chance(e) && free(b, f, u, v + 0.2, 0.7, 0.5)) airConditioner(s, f, u + (pair ? 0.48 : 0), v, b.r); void i; void j; });
    if (t.y0 === 0 && t.y1 < 46 && g.n >= 4) {
      const wide = pair ? 1 : 2, tries = g.n > 8 ? [1, g.n - 1 - wide] : [Math.floor((g.n - wide) / 2)];
      for (const i of tries) { const a = g.u0 + i * g.bay + 0.12, c = a + wide * g.bay - 0.24 + (wide === 1 ? 0.8 : 0), ys = Array.from({ length: g.m }, (_, j) => g.v0 + j * g.floor + g.sill - 0.16).filter((y) => y > 5.4); if (ys.length < 2 || !free(b, f, (a + c) / 2, (ys[0] + ys[ys.length - 1]) / 2, c - a + 0.6, ys[ys.length - 1] - ys[0] + 3)) continue; fireEscape(s, f, a, c, ys, b.iron); }
    }
  }
};

const limestone: Styler = (b, f, t, y0, street, last) => {
  const low = t.y0 === 0 && street, two = low ? y0 + 7.6 : y0;
  if (low) {
    // Two floors of heavy blocks, then a belt, then the smooth wall.
    const g = gridWall(b, b.main, f, 0, f.len, y0, two, { bay: 3.1, floor: 3.8, ow: 1.5, sill: 0.62, oh: 2.36, recess: 0.4, kind: WINDOW.sash, rooms: 1, margin: 0.8, wall: { ...b.wall, layer: L.rustic } }), s = b.fine(f.side);
    each(g, DETAIL, (u, v, _i, j) => { s.brush = b.trim; if (j === 1) surround(s, f, u, v, g.ow, g.oh, b.trim, 'flat'); else { s.block(f, u - g.ow / 2 - 0.12, u + g.ow / 2 + 0.12, v - 0.16, v, 0, 0.16, 0.02); s.block(f, u - 0.16, u + 0.16, v + g.oh - 0.04, v + g.oh + 0.46, 0, 0.13, 0.03); } });
    b.main.brush = b.trim; b.main.mould(f, 0, f.len, [[0, 0], [0.08, 0.02], [0.2, 0.16], [0.2, 0.3], [0.3, 0.36], [0.3, 0.5], [0, 0.56]], two - 0.3);
  }
  const g = gridWall(b, b.main, f, 0, f.len, two, t.y1, { bay: 2.85, floor: 3.55, ow: 1.32, sill: 0.8, oh: 2.02, recess: 0.3, kind: WINDOW.sash, rooms: 1, margin: 0.8, wall: b.wall });
  if (!street) return; const s = b.fine(f.side), heads = b.variant;
  each(g, DETAIL, (u, v, i, j) => { if (low && j === 0) surround(s, f, u, v, g.ow, g.oh, b.trim, heads === 0 ? (i % 2 ? 'arch' : 'gable') : heads === 1 ? 'gable' : 'arch'); else if (low && j < 3) surround(s, f, u, v, g.ow, g.oh, b.trim, 'flat'); else { s.brush = b.trim; s.block(f, u - g.ow / 2 - 0.1, u + g.ow / 2 + 0.1, v - 0.14, v, 0, 0.13, 0.02); s.bar(f, u - g.ow / 2 - 0.1, u + g.ow / 2 + 0.1, v + g.oh, v + g.oh + 0.2, 0, 0.06, 'lrt'); } });
  // Corner stones and a belt under the top floors.
  const m = b.main; m.brush = b.trim; if (t.y1 - y0 > 24) m.mould(f, 0, f.len, BELT, t.y1 - g.floor * 2 - 0.1); void last;
};

const castiron: Styler = (b, f, t, y0, street) => {
  const g = gridWall(b, b.main, f, 0, f.len, y0, t.y1, { bay: 2.7, floor: 4.1, ow: 2.1, sill: 0.62, oh: 2.72, recess: 0.36, kind: b.variant === 2 ? WINDOW.office : WINDOW.loft, rooms: 2, margin: 0.4, wall: b.wall, spandrel: { ...b.wall, layer: b.variant === 1 ? L.carved : L.metal }, back: 0.08 });
  if (!street) return; const s = b.fine(f.side), m = b.main;
  for (let j = 0; j < g.m; j++) { const v = g.v0 + (j + 1) * g.floor; m.brush = b.trim; m.mould(f, 0, f.len, j === g.m - 1 ? SMALL : [[0, 0], [0.12, 0.02], [0.16, 0.12], [0.16, 0.2], [0.3, 0.27], [0.33, 0.34], [0.33, 0.4], [0, 0.46]], v - 0.38); if (v > DETAIL) continue; s.brush = b.trim; for (let i = 0; i <= g.n; i++) column(s, f, Math.min(f.len - 0.3, Math.max(0.3, g.u0 + i * g.bay)), v - g.floor + 0.08, v - 0.38, 0.17); }
};

/** Upright and proud: piers run the whole height and end as teeth against the sky. */
const deco: Styler = (b, f, t, y0, street) => {
  const wide = b.variant === 2 ? 1 : 2, out = (i: number, n: number) => (i === 0 || i === n ? 0.02 : i % wide === 0 ? 0.3 : 0.1), g = gridWall(b, b.main, f, 0, f.len, y0, t.y1, { bay: 2.25, floor: 3.55, ow: 1.42, sill: 1.0, oh: 1.95, recess: 0.3, kind: WINDOW.office, rooms: 2, margin: 0.75, wall: b.wall, spandrel: { tint: b.variant === 1 ? [0.05, 0.045, 0.04] : [b.wall.tint[0] * 0.62, b.wall.tint[1] * 0.6, b.wall.tint[2] * 0.58], layer: b.variant === 0 ? L.chevron : L.carved, rough: 0.9, metal: b.variant === 1 ? 0.35 : 0 }, back: 0.17, pier: out });
  const m = b.main; m.brush = b.wall; for (let i = 0; i <= g.n; i++) { const u = g.u0 + i * g.bay, h = i % wide === 0 ? 1.9 : 1.1, w = (g.bay - g.ow) / 2, o = out(i, g.n), a = i === 0 ? 0 : u - w, c = i === g.n ? f.len : u + w; m.bar(f, a, c, t.y1, t.y1 + h, -0.5, o, 'lrt', 0.9); m.brush = b.trim; m.bar(f, a + 0.08, c - 0.08, t.y1 + h, t.y1 + h + 0.4, -0.35, o - 0.1, 'lrt', 0.9); m.brush = b.wall; }
  if (street && t.y0 === 0) { m.brush = b.trim; m.mould(f, 0, f.len, BELT, y0 - 0.1); }
};

const glass: Styler = (b, f, t, y0, street) => {
  const s = b.main, v = b.variant, bay = v === 0 ? 1.5 : v === 1 ? 3 : 1.8, floor = v === 1 ? 3.9 : 3.75, n = Math.max(1, Math.round(f.len / bay)), m = Math.max(1, Math.round((t.y1 - y0) / floor)), B = f.len / n, F = (t.y1 - y0) / m, sill = snap(v === 1 ? 1.0 : 0.82), oh = snap(F - sill - (v === 2 ? 0.3 : 0.12)), g = { bay: B, floor: F, u0: 0, v0: y0, ow: 0, sill, oh };
  const metal: Brush = v === 1 ? { tint: [0.32, 0.31, 0.29], layer: L.metal, rough: 0.55, metal: 0.8 } : { tint: [b.wall.tint[0] * 1.5 + 0.02, b.wall.tint[1] * 1.5 + 0.02, b.wall.tint[2] * 1.5 + 0.02], layer: L.metal, rough: 0.6, metal: 0.75 };
  s.glass(f, 0, f.len, y0, t.y1, -0.05, { ...g, ow: snap(Math.min(5, B)) }, { kind: WINDOW.curtain, rooms: v === 1 ? 2 : 4, share: b.share, seed: (b.seed + f.side.charCodeAt(0) * 0.137 + y0 * 0.0071) % 1, warm: b.warm, power: b.power, frame: b.wall.tint, rough: 0.07, metal: 0.4 });
  picture(b, f, 0, f.len, y0, t.y1, { ...g, ow: snap(Math.min(5, B)) }, { kind: WINDOW.curtain, rooms: v === 1 ? 2 : 4, share: b.share, seed: (b.seed + f.side.charCodeAt(0) * 0.137 + y0 * 0.0071) % 1 }, b.wall.tint, null);
  s.brush = metal; const out = v === 2 ? 0.28 : v === 0 ? 0.08 : 0.06, w = v === 2 ? 0.045 : 0.035;
  for (let i = 0; i <= n; i++) { const u = Math.min(f.len - w, Math.max(w, i * B)); s.bar(f, u - w, u + w, y0, t.y1, -0.05, out, 'lr', 0.8); }
  if (v === 1) for (let j = 0; j <= m; j++) { const y = y0 + j * F; s.bar(f, 0, f.len, Math.max(y0, y - 0.14), Math.min(t.y1, y + 0.62), -0.05, 0.14, 'tb', 0.7); }
  else for (let j = 0; j <= m; j++) for (const d of j === m ? [0] : [0, sill]) { const y = y0 + j * F + d; s.bar(f, 0, f.len, y - 0.03, y + 0.03, -0.05, 0.04, 'tb', 0.8); }
  void street;
};

const modern: Styler = (b, f, t, y0, street) => {
  const v = b.variant, s = b.main;
  if (v === 0) gridWall(b, s, f, 0, f.len, y0, t.y1, { bay: 3.2, floor: 3.7, ow: 2.6, sill: 0.42, oh: 2.8, recess: 0.55, kind: WINDOW.office, rooms: 2, margin: 0.3, wall: b.wall, rough: 0.07, tint: [0.03, 0.03, 0.032] });
  else if (v === 1) gridWall(b, s, f, 0, f.len, y0, t.y1, { bay: 1.55, floor: 3.7, ow: 1.12, sill: 0.7, oh: 2.6, recess: 0.24, kind: WINDOW.office, rooms: 4, margin: 0.2, wall: b.wall, spandrel: { tint: [0.03, 0.03, 0.034], layer: L.metal, rough: 0.5, metal: 0.5 }, back: 0.18, pier: () => 0.3, rough: 0.07, tint: [0.03, 0.03, 0.032] });
  else {
    const m = Math.max(1, Math.round((t.y1 - y0) / 3.7)), F = (t.y1 - y0) / m, n = Math.max(1, Math.round((f.len - 1.6) / 1.6)), B = (f.len - 1.6) / n, sill = snap(1.05), oh = snap(F - 1.05 - 0.5);
    s.glass(f, 0.8, f.len - 0.8, y0, t.y1, -0.2, { bay: B, floor: F, u0: 0.8, v0: y0, ow: snap(B), sill, oh }, { kind: WINDOW.ribbon, rooms: 4, share: b.share, seed: (b.seed + f.side.charCodeAt(0) * 0.137) % 1, warm: b.warm, power: b.power, frame: [0.05, 0.05, 0.052], rough: 0.07, metal: 0.15 });
    picture(b, f, 0, f.len, y0, t.y1, { bay: B, floor: F, u0: 0.8, v0: y0, ow: snap(B), sill, oh }, { kind: WINDOW.ribbon, rooms: 4, share: b.share, seed: (b.seed + f.side.charCodeAt(0) * 0.137) % 1 }, b.wall.tint, null);
    s.brush = b.wall; s.bar(f, 0, 0.8, y0, t.y1, -0.2, 0, 'r'); s.bar(f, f.len - 0.8, f.len, y0, t.y1, -0.2, 0, 'l'); for (let j = 0; j <= m; j++) { const a = Math.max(y0, y0 + (j - 1) * F + sill + oh), c = Math.min(t.y1, y0 + j * F + sill); s.bar(f, 0.8, f.len - 0.8, a, c, -0.2, 0.12, 'lrtb', 0.4); }
  }
  if (street && t.y0 === 0) { s.brush = b.trim; s.bar(f, 0, f.len, y0 - 0.3, y0, 0, 0.2, 'lrtb'); }
};

/** Walls that face yards and neighbours: plain brick, few windows, often none. */
const rear: Styler = (b, f, t, y0) => {
  const r = rng(b.m.lot.seed ^ f.side.charCodeAt(0)), s = b.main, w: Brush = b.m.lot.style === 'brick' || b.m.lot.style === 'brownstone' ? b.wall : { tint: r.pick<RGB>([[0.16, 0.10, 0.075], [0.21, 0.165, 0.12], [0.24, 0.215, 0.18]]), layer: L.brick, rough: 1 };
  // A painted advertisement needs the bare wall.
  if (r.chance(0.35) || t.y1 - y0 < 5 || SIGNS.some((q) => q.lot === b.m.lot.id && q.side === f.side && q.kind === 'poster')) { s.brush = w; s.flat(f, 0, f.len, y0, t.y1); b.far.brush = w; b.far.flat(f, 0, f.len, y0, t.y1); return; }
  gridWall(b, s, f, 0, f.len, y0, t.y1, { bay: r.range(3.2, 4.6), floor: 3.35, ow: 1.06, sill: 0.9, oh: 1.5, recess: 0.16, kind: WINDOW.sash, rooms: 1, margin: 1.4, wall: w, share: 0.3 });
};

const STYLES = { brick, limestone, castiron, deco, glass, modern, brownstone: brick } as const;

/** All upper walls of one building, from the top of its ground zone. `house`: the street side is a row house and has been built already. */
export function facades(b: Build, house = false) {
  const { m } = b, style = m.lot.style, slick = style === 'glass' || style === 'modern' || style === 'deco';
  // Some towers have their upper steps floodlit from the ledge below, some of the glass ones wear a line of light.
  const show = rng(m.lot.seed ^ 0x51f), top = m.tiers.length - 1, proud = m.lot.h > 62 && style !== 'glass' && show.chance(0.5), color = show.pick<RGB>([[1, 0.74, 0.44], [1, 0.80, 0.54], [1, 0.68, 0.36], [0.66, 0.82, 1]]);
  m.tiers.forEach((t, i) => {
    if (m.lot.landmark === 'crown' && i > 0) return;
    const flood = proud && i === top && i > 0 && t.y1 - t.y0 < 70; b.main.flood = flood ? { y0: t.y0, y1: t.y1 + 6, color, k: 0.72 } : null;
    if (flood) for (const side of ['n', 's', 'e', 'w'] as Side[]) { const f = faceOf(t, side); b.main.glowing(color, 9, () => { for (let u = 1.2; u < f.len - 1.2; u += 4.4) b.main.bar(f, u, u + 0.9, t.y0 + 0.5, t.y0 + 0.62, 0.5, 0.7, 'lrt'); }); }
    if (style === 'glass' && i === top && m.lot.h > 80 && show.chance(0.45)) { const line = show.pick<RGB>([[1, 0.88, 0.70], [0.55, 0.78, 1], [1, 0.66, 0.34]]); for (const s of [b.main, b.far]) s.glowing(line, 2.2, () => s.ring(t, 'nesw', [[0.09, 0], [0.09, 0.5]], t.y1 - 0.6)); }
    for (const side of ['n', 's', 'e', 'w'] as Side[]) {
      const street = m.lot.faces.includes(side); if (street && house) continue; let y0 = i === 0 ? (street ? m.base : 0) : t.y0; if (!street) y0 = Math.max(y0, m.cover[side] > 0 ? m.cover[side] - 0.4 : i === 0 ? 9 : 0); if (y0 > t.y1 - 1.2) continue;
      const f = faceOf(t, side); (!street && !slick ? rear : STYLES[style])(b, f, t, y0, street, i === m.tiers.length - 1);
    }
    if (house) parapet(b, t, 0.55); else tops(b, t, i === m.tiers.length - 1);
    b.main.flood = null;
  });
}

function tops(b: Build, t: Tier, last: boolean) {
  const { m, main: s } = b, on = m.lot.faces.join(''), style = m.lot.style;
  if (style === 'glass') { s.brush = { tint: [b.wall.tint[0] + 0.02, b.wall.tint[1] + 0.02, b.wall.tint[2] + 0.02], layer: L.metal, rough: 0.6, metal: 0.7 }; s.ring(t, 'nesw', [[0.06, 0], [0.06, 0.9], [-0.2, 0.92], [-0.2, 0]], t.y1); roofCap(b, t, t.y1 + 0.02); return; }
  if (style === 'deco') { s.brush = b.trim; s.ring(t, 'nesw', [[-0.05, 0], [-0.05, 0.7], [-0.35, 0.72], [-0.35, 0]], t.y1); roofCap(b, t, t.y1 + 0.02); return; }
  if (style === 'modern') { parapet(b, t, 1.3); return; }
  // Old houses carry a heavy cornice over the street.
  const big = style === 'castiron' ? 1.5 : style === 'limestone' ? 1.7 : b.variant === 0 ? 1.2 : 0, out = style === 'limestone' ? 0.88 : 0.72;
  if (big && on && (last || t.y0 === 0)) { const iron: Brush = style === 'brick' ? { tint: b.r.pick<RGB>([[0.05, 0.075, 0.06], [0.10, 0.06, 0.045], [0.30, 0.27, 0.22]]), layer: L.metal, rough: 0.95 } : b.trim; s.brush = iron; s.ring(t, on, CORNICE(big, out), t.y1 - big * 0.55); if (t.y1 < 62) for (const side of m.lot.faces) modillions(b.fine(side), faceOf(t, side), t.y1 - big * 0.55 + big * 0.12, big * 0.44, out * 0.62, style === 'limestone' ? 0.72 : 0.9, iron); }
  parapet(b, t, big ? 1.25 : 1.0);
}

export { brick as brickWall, column, modillions, part, turned, surround, SMALL, BELT };
