import { rng, type Rng } from '../../core/math';
import { KERB, type Side } from '../plan';
import { CORNICE, gridWall, modillions, SMALL, surround, IRON, type Build } from './facade';
import { plinth, type Shine } from './ground';
import { WINDOW } from './material';
import { at, faceOf, part, snap, turned, type Brush, type Face, type RGB, type Shape } from './shape';
import { LAYER_OF as L } from './textures';

const DOORS: RGB[] = [[0.10, 0.045, 0.02], [0.02, 0.03, 0.026], [0.085, 0.012, 0.012], [0.018, 0.026, 0.05], [0.055, 0.025, 0.013], [0.02, 0.05, 0.035]];
const LEAF: RGB[] = [[0.028, 0.062, 0.022], [0.042, 0.075, 0.026], [0.022, 0.05, 0.026]];

/** A bush or a box of flowers: small leaves turned every way. */
export function leaves(s: Shape, x: number, y: number, z: number, rx: number, ry: number, rz: number, n: number, r: Rng, petals?: RGB) {
  for (let i = 0; i < n; i++) {
    const a = r.range(0, 6.283), h = r.range(-0.9, 1), q = Math.sqrt(1 - h * h) * r.range(0.72, 1), c = [x + Math.cos(a) * q * rx, y + h * ry, z + Math.sin(a) * q * rz], k = r.range(0.035, 0.065), t = r.range(0, 6.283), e = r.range(-0.9, 0.9), u = [Math.cos(t) * k, Math.sin(e) * k, Math.sin(t) * k], v = [-Math.sin(t) * k * 0.6, k * 0.75, Math.cos(t) * k * 0.6];
    s.brush = petals && r.chance(0.35) ? { tint: petals, layer: L.stone, rough: 0.9 } : { tint: r.pick(LEAF), layer: L.stone, rough: 0.62 }; const p = (i: number, j: number) => [c[0] + u[0] * i + v[0] * j, c[1] + u[1] * i + v[1] * j, c[2] + u[2] * i + v[2] * j], ao = 0.55 + 0.45 * Math.max(0, h * 0.5 + 0.5);
    s.quad(p(-1, -1), p(1, -1), p(0.6, 1), p(-0.6, 1), ao); s.quad(p(1, -1), p(-1, -1), p(-0.6, 1), p(0.6, 1), ao);
  }
}

/** Iron railing between two points that may lie at different heights: posts, two rails, pickets with a point. */
function railing(s: Shape, a: number[], b: number[], h: number, ends = true) {
  s.brush = IRON; const l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / 0.125)), p = (q: number, y: number) => [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q + y, a[2] + (b[2] - a[2]) * q];
  s.rod(p(0, h), p(1, h), 0.024, 5); s.rod(p(0, 0.12), p(1, 0.12), 0.013, 4); s.rod(p(0, h - 0.12), p(1, h - 0.12), 0.011, 4); for (let i = 1; i < n; i++) s.rod(p(i / n, 0.03), p(i / n, h + 0.05), 0.0085, 3);
  if (ends) for (const q of [0, 1]) { const c = p(q, 0); s.lathe(c[0], c[2], [[0.045, c[1]], [0.045, c[1] + 0.1], [0.028, c[1] + 0.14], [0.028, c[1] + h], [0.05, c[1] + h + 0.03], [0.055, c[1] + h + 0.08], [0.03, c[1] + h + 0.13], [0.001, c[1] + h + 0.16]], 7); }
}

/** Panelled double door, set back into the wall, with light over it. */
function frontDoor(s: Shape, f: Face, u: number, y: number, back: number, tint: RGB, r: Rng) {
  const w = 0.72, h = 2.35, z = -back; s.brush = { tint, layer: L.metal, rough: 0.55 };
  for (const q of [-1, 1]) { const a = q < 0 ? u - w : u, c = a + w; s.block(f, a + 0.01, c - 0.01, y, y + h, z - 0.05, z, 0.01); s.block(f, a + 0.1, c - 0.1, y + 0.18, y + 0.82, z, z + 0.025, 0.02); s.glowing([1, 0.56, 0.24], r.range(0.12, 0.4), () => s.flat(f, a + 0.13, c - 0.13, y + 1.02, y + 2.1, z + 0.004)); for (const [p, e, v0, v1] of [[a + 0.09, a + 0.13, 0.98, 2.14], [c - 0.13, c - 0.09, 0.98, 2.14]] as const) s.bar(f, p, e, y + v0, y + v1, z, z + 0.022, 'lr'); s.bar(f, a + 0.09, c - 0.09, y + 0.98, y + 1.02, z, z + 0.022, 'tb'); s.bar(f, a + 0.09, c - 0.09, y + 2.1, y + 2.14, z, z + 0.022, 'tb'); }
  s.block(f, u - w, u + w, y + h, y + h + 0.09, z - 0.05, z + 0.04, 0.012); s.glowing([1, 0.60, 0.28], r.range(0.35, 0.9), () => s.flat(f, u - w, u + w, y + h + 0.09, y + h + 0.62, z)); s.bar(f, u - 0.02, u + 0.02, y + h + 0.09, y + h + 0.62, z, z + 0.03, 'lr');
  s.brush = { tint: [0.5, 0.33, 0.12], layer: L.granite, rough: 0.8, metal: 1 }; for (const q of [-0.08, 0.08]) { const [x, yy, zz] = at(f, u + q, y + 1.02, z + 0.05); s.lathe(x, zz, [[0.001, yy - 0.03], [0.028, yy], [0.001, yy + 0.03]], 6); }
}

/** A row house: half-sunk ground floor, stoop, tall parlour windows, two or three floors, a heavy cornice. */
export function rowhouse(b: Build, shine: Shine) {
  const { m, main } = b, l = m.lot, side = l.faces.find((s) => s === 'n' || s === 's') ?? l.faces[0], t = m.tiers[0], f = faceOf(t, side), s = b.fine(side), r = rng(l.seed ^ 0x3f), W = f.len, P = 1.68, second = P + 3.55, top = t.y1, left = l.id % 2 === 0, bay = W / 3, brick = l.style === 'brick';
  const stone: Brush = { ...b.trim, tint: brick ? [0.24, 0.16, 0.115] : b.trim.tint, layer: L.stone }, wall: Brush = brick ? b.wall : { ...b.wall, layer: L.ashlar }, du = left ? bay / 2 + 0.1 : W - bay / 2 - 0.1, wa = left ? bay + 0.1 : 0, wc = left ? W : W - bay - 0.1, win = { kind: WINDOW.sash, rooms: 1, wall, recess: 0.26 };
  // Half-sunk floor, parlour floor beside the door, upper floors.
  main.brush = { ...stone, layer: L.rustic }; const low = gridWall(b, main, f, wa, wc, 0, P - 0.05, { ...win, bay, floor: P, ow: 0.95, sill: 0.42, oh: 0.94, margin: 0.2, wall: { ...stone, layer: L.rustic } });
  const par = gridWall(b, main, f, wa, wc, P - 0.05, second, { ...win, bay, floor: 3.6, ow: 1.1, sill: 0.52, oh: 2.36, margin: 0.2 }), ups = gridWall(b, main, f, 0, W, second, top, { ...win, bay, floor: 3.12, ow: 1.04, sill: 0.62, oh: 1.86, margin: 0.18 });
  const da = du - 0.8, dc = du + 0.8, lx = left ? 0 : wc, rx = left ? wa : W, back = 0.62, head = P + 3.06; main.brush = wall;
  main.bar(f, lx, da, 0, second, -back, 0, 'r', 0.4); main.bar(f, dc, rx, 0, second, -back, 0, 'l', 0.4); main.bar(f, da, dc, head, second, -back, 0, 'b', 0.4); main.brush = stone; main.quad(at(f, da, P, 0), at(f, dc, P, 0), at(f, dc, P, -back), at(f, da, P, -back), 0.9, 0.9, 0.5, 0.5); main.flat(f, da, dc, 0, P, 0); main.flat(f, da, dc, P, head, -back, 0.5);
  main.brush = stone; main.mould(f, 0, W, [[0, 0], [0.09, 0.02], [0.13, 0.12], [0.13, 0.2], [0, 0.26]], P - 0.2); main.mould(f, 0, W, SMALL, second - 0.12);
  frontDoor(s, f, du, P, back - 0.02, r.pick(DOORS), r);
  // Frame of the door: pilasters, brackets and a hood.
  s.brush = stone; for (const u of [da - 0.26, dc]) { s.block(f, u, u + 0.26, P, head - 0.1, 0, 0.13, 0.02); s.block(f, u - 0.03, u + 0.29, P, P + 0.3, 0, 0.17, 0.02); s.block(f, u + 0.03, u + 0.23, head - 0.5, head - 0.06, 0, 0.3, 0.03); } s.block(f, da - 0.36, dc + 0.36, head - 0.06, head + 0.14, 0, 0.32, 0.03); s.mould(f, da - 0.42, dc + 0.42, [[0, 0], [0.30, 0.02], [0.34, 0.1], [0.34, 0.17], [0, 0.26]], head + 0.14);
  // Stoop: eight steps between two low walls, newels, iron rails.
  const N = 8, run = 1.74 / N, rise = (P - KERB) / N, sa = da - 0.12, sc = dc + 0.12; s.brush = stone;
  for (let i = 0; i < N; i++) { const y = P - (i + 1) * rise, o = (i + 1) * run; s.block(f, sa, sc, y - 0.01, y + 0.05, o - run - 0.02, o + 0.035, 0.018); s.bar(f, sa, sc, 0, y, 0, o, 'lr', 0.9); } s.bar(f, sa, sc, 0, P + 0.0, 0, run * 0.1, 'lrt', 1);
  for (const u of [sa - 0.16, sc]) { for (let i = 0; i < 4; i++) { const q = 1.72 - i * 0.43; s.block(f, u, u + 0.16, 0, KERB + 0.24 + (i + 1) * rise * 2, 0, q, 0.02); } railing(s, at(f, u + 0.08, KERB + 0.24 + rise * 2, 1.66), at(f, u + 0.08, P + 0.24, 0.12), 0.82); }
  // Railing along the pavement and something green behind it.
  const ga = left ? sc + 0.3 : 0.15, gc = left ? W - 0.15 : sa - 0.3, o = 1.05; if (gc - ga > 1) { railing(s, at(f, ga, KERB, o), at(f, gc, KERB, o), 0.92); s.brush = stone; s.block(f, ga - 0.05, gc + 0.05, 0, KERB + 0.1, o - 0.09, o + 0.09, 0.02); s.brush = { tint: [0.022, 0.015, 0.01], layer: L.tar, rough: 1 }; s.flat({ ...f }, ga, gc, 0, KERB + 0.06, o - 0.1); const g0 = at(f, ga, KERB + 0.07, o - 0.1), g1 = at(f, gc, KERB + 0.07, o - 0.1), g2 = at(f, gc, KERB + 0.07, 0), g3 = at(f, ga, KERB + 0.07, 0); s.quad(g0, g1, g2, g3); const n = r.int(2, 4); for (let i = 0; i < n; i++) { const c = at(f, ga + ((i + 0.5) / n) * (gc - ga) + r.range(-0.15, 0.15), KERB + 0.42, 0.62), k = r.range(0.3, 0.46); leaves(s, c[0], c[1], c[2], k, k * 1.1, k * 0.85, 46, r, r.chance(0.3) ? [0.32, 0.10, 0.13] : undefined); } }
  // Windows: hooded on the parlour floor, plain sills above, bars below, now and then a box of flowers.
  for (let i = 0; i < par.n; i++) { const u = par.u0 + (i + 0.5) * par.bay, v = par.v0 + par.sill; surround(s, f, u, v, par.ow, par.oh, stone, brick ? 'flat' : l.seed % 3 ? 'gable' : 'arch'); const y = low.sill; for (let q = 0; q < 6; q++) { s.brush = IRON; s.rod(at(f, u - 0.42 + q * 0.168, y, 0.02), at(f, u - 0.42 + q * 0.168, y + low.oh, 0.02), 0.011, 4); } }
  for (let j = 0; j < ups.m; j++) for (let i = 0; i < ups.n; i++) { const u = ups.u0 + (i + 0.5) * ups.bay, v = ups.v0 + j * ups.floor + ups.sill; s.brush = stone; s.block(f, u - 0.68, u + 0.68, v - 0.14, v, 0, 0.15, 0.02); s.bar(f, u - 0.66, u + 0.66, v + ups.oh, v + ups.oh + 0.24, 0, 0.07, 'lrt'); s.mould(f, u - 0.7, u + 0.7, SMALL, v + ups.oh + 0.24); if (r.chance(0.13)) { s.brush = { tint: [0.05, 0.035, 0.025], layer: L.planks, rough: 1 }; s.block(f, u - 0.5, u + 0.5, v, v + 0.17, 0.03, 0.3, 0.015); const c = at(f, u, v + 0.24, 0.17); const across = Math.abs(f.tx) > 0.5; leaves(s, c[0], c[1], c[2], across ? 0.5 : 0.15, 0.14, across ? 0.15 : 0.5, 34, r, r.pick<RGB>([[0.4, 0.05, 0.07], [0.42, 0.36, 0.3], [0.38, 0.16, 0.04]])); } }
  if (r.chance(0.3) && ups.m > 1) oriel(b, f, left ? wa + 0.35 : 0.35, left ? W - 0.35 : wc - 0.35, second + 0.12, second + ups.floor * (ups.m > 2 ? 2 : 1) - 0.1, stone);
  // Cornice on brackets, painted dark or pale.
  const iron: Brush = { tint: r.pick<RGB>([[0.045, 0.05, 0.045], [0.10, 0.05, 0.035], [0.27, 0.245, 0.20], [0.055, 0.03, 0.022]]), layer: L.metal, rough: 0.95 }; main.brush = iron; main.ring(t, l.faces.join(''), CORNICE(1.05, 0.62), top - 0.75); for (const q of l.faces) modillions(b.fine(q), faceOf(t, q), top - 0.68, 0.52, 0.42, 0.82, iron);
  // The other street side of a corner house.
  for (const q of l.faces) if (q !== side) { const g = faceOf(t, q); gridWall(b, main, g, 0, g.len, 0, top, { ...win, bay: 3.0, floor: 3.4, ow: 1.04, sill: 1.05, oh: 1.8, margin: 1.2 }); plinth(b, g, 0, 1.1); }
  // Two lamps at the door, on every other house a real one.
  for (const u of [da - 0.42, dc + 0.42]) { const [x, , z] = at(f, u, 0, 0.17), y = P + 1.9; s.brush = IRON; s.rod(at(f, u, y + 0.02, 0), at(f, u, y + 0.02, 0.17), 0.014, 4); s.lathe(x, z, [[0.05, y - 0.02], [0.075, y + 0.24], [0.09, y + 0.26], [0.02, y + 0.36]], 6, false); s.glowing([1, 0.68, 0.34], 7, () => s.lathe(x, z, [[0.043, y + 0.0], [0.062, y + 0.22]], 6)); }
  shine.lamps.push({ at: at(f, du, P + 2.0, 0.62), color: '#ffc48c', power: 26, reach: 7.5, cone: { to: at(f, du + (left ? 0.9 : -0.9), 0, 1.6), angle: 1.25, soft: 0.9 } });
  void snap; void part;
}

/** A bay that stands out over the street on the first floor or two. */
function oriel(b: Build, f: Face, u0: number, u1: number, v0: number, v1: number, stone: Brush) {
  const s = b.main, out = 0.72, slant = 0.72, len = Math.hypot(out, slant), a = Math.atan2(out, slant), faces: Face[] = [turned(part(f, u0, u1), a, len), part(f, u0 + slant, u1 - slant, out), (() => { const g = turned(f, -a, len), [x, , z] = at(f, u1 - slant, 0, out); return { ...g, x, z }; })()];
  faces.forEach((g, i) => { const n = i === 1 ? Math.max(1, Math.round(g.len / 1.15)) : 1; gridWall(b, s, g, 0, g.len, v0, v1, { bay: g.len / n - 0.05, floor: 3.05, ow: Math.min(0.95, g.len / n - 0.34), sill: 0.75, oh: 1.78, recess: 0.12, kind: WINDOW.sash, rooms: 1, margin: 0.05, wall: stone }); s.brush = stone; s.mould(g, 0, g.len, SMALL, v0 + 0.5); });
  const cap = (y: number, up: boolean) => { const A = at(f, u0, y, 0), B = at(f, u0 + slant, y, out), C = at(f, u1 - slant, y, out), D = at(f, u1, y, 0); s.brush = stone; if (up) s.quad(A, B, C, D); else s.quad(D, C, B, A, 0.55); }; cap(v1, true); cap(v0, false);
  for (const g of faces) { s.brush = stone; s.mould(g, -0.03, g.len + 0.03, [[0, 0], [0.1, 0.05], [0.12, 0.16], [0, 0.22]], v1 - 0.14); s.quad(at(g, 0, v0 - 0.02, 0), at(g, g.len, v0 - 0.02, 0), at(g, g.len, v0, 0.02), at(g, 0, v0, 0.02)); }
}
export const frontSide = (faces: Side[]) => faces.find((s) => s === 'n' || s === 's') ?? faces[0];
