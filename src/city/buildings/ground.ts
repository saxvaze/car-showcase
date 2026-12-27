import * as THREE from 'three/webgpu';
import type { Bounce, LampSpec } from '../../core/types';
import { rng, type Rng } from '../../core/math';
import { KERB, type Side } from '../plan';
import { covered } from '../signs/plan';
import { gridWall, SMALL, type Build } from './facade';
import { SHOP_H, SHOPS, type Front, type ShopKind } from './massing';
import { WINDOW } from './material';
import type { Panes } from './panes';
import { alongOf, at, faceOf, snap, type Brush, type Face, type RGB, type Shape } from './shape';
import { LAYER_OF as L } from './textures';

export interface Shine { lamps: LampSpec[]; bounce: Bounce[] }

/** Warmth and strength of the light that falls out of each kind of shop. */
const SPILL: Record<ShopKind | 'lobby', [string, number, number]> = {
  diner: ['#ffd9a0', 58, 1.9], bodega: ['#eef4ff', 62, 1.9], bar: ['#ff9f4a', 34, 2.0], barber: ['#fff0d8', 50, 1.7], records: ['#ffc27a', 40, 2.0], florist: ['#ffeccc', 48, 2.0], books: ['#ffc880', 42, 2.1], jeweler: ['#ffe2b0', 50, 1.8],
  pharmacy: ['#eafff4', 62, 1.6], pizza: ['#ffc074', 54, 1.9], cleaner: ['#f4f4ff', 48, 1.7], hotel: ['#ffc476', 56, 2.0], bank: ['#ffdca8', 46, 1.7], gallery: ['#fff6e8', 60, 1.45], lobby: ['#ffd49a', 64, 1.4],
};
const linear = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const CHROME: Brush = { tint: [0.55, 0.55, 0.56], layer: L.granite, rough: 0.6, metal: 1 };
const BRASS: Brush = { tint: [0.50, 0.33, 0.12], layer: L.metal, rough: 0.5, metal: 1 };
/** Joinery: painted timber and metal of the shop fronts. */
const JOINERY: RGB[] = [[0.018, 0.045, 0.034], [0.022, 0.024, 0.026], [0.10, 0.018, 0.015], [0.022, 0.035, 0.062], [0.13, 0.075, 0.04], [0.30, 0.285, 0.25], [0.055, 0.05, 0.046]];
const CLOTH: [RGB, RGB][] = [[[0.17, 0.018, 0.016], [0.40, 0.37, 0.31]], [[0.015, 0.075, 0.045], [0.40, 0.37, 0.31]], [[0.02, 0.03, 0.075], [0.02, 0.03, 0.075]], [[0.20, 0.022, 0.018], [0.20, 0.022, 0.018]], [[0.025, 0.026, 0.028], [0.025, 0.026, 0.028]], [[0.26, 0.14, 0.03], [0.40, 0.37, 0.31]]];

/** Which face of a doorway we are talking about: a wall that runs inwards. */
const jamb = (f: Face, u: number, depth: number, turn: 1 | -1): Face => { const [x, , z] = at(f, u, 0, turn > 0 ? 0 : -depth), nx = f.tx * turn, nz = f.tz * turn; return { ...f, x, z, nx, nz, tx: nz, tz: -nx, len: depth }; };

/** Everything between the pavement and the first floor for the shops, lobbies and shutters of one side. */
export function groundFloor(b: Build, side: Side, fronts: Front[], panes: Panes, shine: Shine) {
  const { m, main } = b, f = faceOf(m.tiers[0], side), s = b.fine(side), top = m.base, style = m.lot.style, stone = style === 'limestone' || style === 'deco', slick = style === 'glass' || style === 'modern';
  const post: Brush = slick ? { tint: m.lot.seed % 3 ? [0.045, 0.045, 0.05] : [0.30, 0.285, 0.26], layer: L.granite, rough: 1 } : style === 'deco' ? { tint: [0.035, 0.033, 0.034], layer: L.granite, rough: 1 } : style === 'limestone' ? { ...b.wall, layer: L.rustic } : style === 'castiron' ? b.wall : m.lot.seed % 2 ? { ...b.trim, layer: L.ashlar } : b.wall;
  const pw = stone ? 0.42 : slick ? 0.26 : 0.3;
  // Posts between the shops carry the house.
  const cuts = [0, ...fronts.slice(1).map((x) => x.u0), f.len];
  cuts.forEach((u, i) => {
    const a = i === 0 ? 0 : u - pw, c = i === cuts.length - 1 ? f.len : u + pw; main.brush = post; main.bar(f, a, c, 0, top, -1.1, 0.03, (i ? 'l' : '') + (i < cuts.length - 1 ? 'r' : ''), 0.5);
    s.brush = post; s.block(f, a - 0.02, c + 0.02, 0, KERB + 0.42, 0, 0.11, 0.025); s.brush = b.trim; s.block(f, a - 0.03, c + 0.03, top - 0.62, top - 0.44, 0, 0.12, 0.025); s.block(f, a - 0.05, c + 0.05, top - 0.44, top - 0.3, 0, 0.17, 0.03);
    if (!slick && c - a > 0.5) { s.brush = post; const x = (a + c) / 2, w = (c - a) / 2 - 0.11; s.bar(f, x - w, x + w, KERB + 0.62, KERB + 0.68, 0.03, 0.06, 'lrtb'); s.bar(f, x - w, x + w, top - 0.85, top - 0.79, 0.03, 0.06, 'lrtb'); s.bar(f, x - w, x - w + 0.05, KERB + 0.68, top - 0.85, 0.03, 0.06, 'lr'); s.bar(f, x + w - 0.05, x + w, KERB + 0.68, top - 0.85, 0.03, 0.06, 'lr'); }
  });
  // The beam over the shops.
  main.brush = b.trim; main.bar(f, 0, f.len, top - 0.3, top, -0.4, 0.05, 'lrb'); main.mould(f, 0, f.len, [[0.05, 0], [0.12, 0.04], [0.14, 0.12], [0.26, 0.2], [0.3, 0.28], [0.3, 0.34], [0, 0.4]], top - 0.12);
  for (const fr of fronts) {
    const a = fr.u0 + (fr.u0 < 0.1 ? 2 * pw : pw) * (fr.u0 < 0.1 ? 0.5 : 1), c = fr.u1 - pw, r = rng(fr.seed); if (fr.u0 < 0.1) { main.brush = post; }
    if (fr.kind === 'lobby') lobby(b, f, s, fr, a, c, top, panes, shine, r);
    else { if (top > SHOP_H + 1) upper(b, f, a, c, SHOP_H, top - 0.3, r); if (fr.kind === 'closed') shutter(b, f, s, fr, a, c, panes, r); else if (fr.kind === 'service') service(b, f, s, a, c, shine, r); else shop(b, f, s, fr, a, c, panes, shine, r); }
  }
}

/** Big windows over the shops of a tower, in the tall ground zone. */
function upper(b: Build, f: Face, a: number, c: number, v0: number, v1: number, r: Rng) {
  const s = b.main, n = Math.max(1, Math.round((c - a) / 1.9)), bay = (c - a) / n; s.brush = b.trim; s.bar(f, a, c, v0 - 0.2, v0 + 0.35, -0.3, 0, 'tb'); s.glass(f, a, c, v0 + 0.35, v1, -0.3, { bay, floor: v1 - v0 - 0.35, u0: a, v0: v0 + 0.35, ow: snap(bay), sill: 0, oh: snap(v1 - v0 - 0.37) }, { kind: WINDOW.ribbon, rooms: n, share: 0.55, seed: r(), warm: b.warm * 0.5 + 0.4, power: 0.42, frame: [0.05, 0.047, 0.043], rough: 0.05, metal: 0 });
}

interface Room { left: number; width: number; floor: number; high: number; deep: number; interior: number; seed: number; power: number }
const spill = (f: Face, a: number, c: number, kind: ShopKind | 'lobby', shine: Shine, high: number, k = 1) => {
  const [color, power, radiance] = SPILL[kind], u = (a + c) / 2, w = c - a, tall = kind === 'lobby', n = w > 9 ? 2 : 1;
  // The lamp hangs just outside and shines away from the wall, so the pavement gets the light and not the bricks.
  for (let i = 0; i < n; i++) { const q = a + ((i + 0.5) / n) * w; shine.lamps.push({ at: at(f, q, tall ? 4 : 2.6, 0.5), color, power: power * k, reach: tall ? 10 : 8.5, cone: { to: at(f, q, 0, tall ? 3.4 : 2.5), angle: 1.12, soft: 0.85 } }); }
  const p = at(f, u, KERB + high / 2, 0.25), ns = Math.abs(f.nz) > 0.5; shine.bounce.push({ x: p[0], y: p[1], z: p[2], w: ns ? w : 0.8, h: high, d: ns ? 0.8 : w, color: new THREE.Color(0.1, 0.09, 0.08), emissive: linear(color, radiance * 0.42 * k) });
};

/** One shop front: a low wall, big panes in slim frames, a door set back from the street, a board with the name. */
function shop(b: Build, f: Face, s: Shape, fr: Front, a: number, c: number, panes: Panes, shine: Shine, r: Rng) {
  const kind = fr.kind as ShopKind, main = b.main, w = c - a, K = KERB, HEAD = 3.3, wood: Brush = { tint: r.pick(JOINERY), layer: L.metal, rough: 0.75 }, open = kind === 'gallery' || kind === 'bank' || kind === 'hotel' ? 0.22 : kind === 'bar' ? 0.85 : r.range(0.42, 0.66);
  const door = Math.min(1.75, w * 0.36), depth = r.range(0.75, 1.1), where = w > 5.6 && r.chance(0.4) ? (w - door) / 2 : r.chance(0.5) ? 0.12 : w - door - 0.12, da = a + where, db = da + door, sill = K + open;
  const room: Room = { left: a - 0.15, width: w + 0.3, floor: K, high: HEAD - K + 0.02, deep: kind === 'bar' || kind === 'jeweler' ? 4.4 : 5.4, interior: SHOPS.indexOf(kind), seed: r(), power: SPILL[kind][2] * r.range(0.85, 1.12) };
  const slim: Brush = r.chance(0.3) ? BRASS : wood;
  for (const [p, q] of [[a, da], [db, c]]) {
    if (q - p < 0.1) continue;
    main.brush = wood; main.bar(f, p, q, 0, sill, -0.3, -0.015, 'lrt'); panes.glass(f, p, q, sill, HEAD, 0.1, room);
    if (q - p > 0.5) { const n = Math.max(1, Math.round((q - p) / 1.1)), step = (q - p) / n; s.brush = wood; for (let i = 0; i < n && open > 0.35; i++) s.block(f, p + i * step + 0.09, p + (i + 1) * step - 0.09, K + 0.14, sill - 0.12, -0.02, 0.025, 0.018); }
    s.brush = slim; s.block(f, p, q, sill - 0.05, sill + 0.035, -0.1, 0.06, 0.012); s.bar(f, p, q, HEAD - 0.07, HEAD, -0.1, 0.0, 'b'); const n = Math.max(1, Math.round((q - p) / 2)); for (let i = 0; i <= n; i++) { const u = p + 0.025 + ((q - p - 0.05) * i) / n; s.block(f, u - 0.028, u + 0.028, sill, HEAD, -0.1, -0.025, 0.012); }
    if (w > 3) s.block(f, p, q, 2.72, 2.78, -0.1, -0.02, 0.01);
  }
  // The doorway: tiled floor, glass on both sides, a lamp in its ceiling, the door at the back.
  const c0 = at(f, da, K + 0.015, 0), c1 = at(f, db, K + 0.015, 0), c2 = at(f, db, K + 0.015, -depth), c3 = at(f, da, K + 0.015, -depth); main.brush = { tint: [0.17, 0.155, 0.135], layer: L.granite, rough: 1 }; main.quad(c0, c1, c2, c3, 1, 1, 0.75, 0.75);
  main.brush = { tint: [0.33, 0.30, 0.26], layer: L.stone, rough: 1 }; main.quad(at(f, da, HEAD, -depth), at(f, db, HEAD, -depth), at(f, db, HEAD, 0), at(f, da, HEAD, 0), 0.8);
  main.brush = wood; for (const [u, t] of [[da, 1], [db, -1]] as const) { main.flat(jamb(f, u, depth, t), 0, depth, 0, sill); panes.side(f, u, sill, HEAD, depth, t, room); }
  panes.glass(f, da, db, K + 0.02, HEAD, depth, room);
  const z = -depth, two = door > 1.5, leaves = two ? 2 : 1, lw = (door - 0.12) / leaves; s.brush = slim; s.block(f, da, da + 0.06, K, HEAD, z - 0.02, z + 0.05, 0.01); s.block(f, db - 0.06, db, K, HEAD, z - 0.02, z + 0.05, 0.01); s.block(f, da, db, 2.42, 2.52, z - 0.02, z + 0.05, 0.01);
  for (let i = 0; i < leaves; i++) { const p = da + 0.06 + i * lw, q = p + lw; s.brush = wood; s.block(f, p, p + 0.1, K + 0.02, 2.42, z, z + 0.045, 0.01); s.block(f, q - 0.1, q, K + 0.02, 2.42, z, z + 0.045, 0.01); s.block(f, p + 0.1, q - 0.1, 2.3, 2.42, z, z + 0.045, 0.01); s.brush = BRASS; s.block(f, p + 0.1, q - 0.1, K + 0.02, K + 0.32, z, z + 0.045, 0.01); s.brush = CHROME; const h = i === 0 && two ? q - 0.17 : p + 0.17; s.rod(at(f, h, 0.95, z + 0.1), at(f, h, 1.55, z + 0.1), 0.016, 6); for (const y of [1.0, 1.5]) s.rod(at(f, h, y, z + 0.03), at(f, h, y, z + 0.1), 0.01, 4); }
  s.glowing([1, 0.82, 0.55], 9, () => s.quad(at(f, (da + db) / 2 - 0.09, HEAD - 0.005, z / 2 - 0.09), at(f, (da + db) / 2 + 0.09, HEAD - 0.005, z / 2 - 0.09), at(f, (da + db) / 2 + 0.09, HEAD - 0.005, z / 2 + 0.09), at(f, (da + db) / 2 - 0.09, HEAD - 0.005, z / 2 + 0.09)));
  name(b, f, s, fr, a, c, panes, wood, r, r.range(0.8, 1.5));
  if (r.chance(kind === 'bar' || kind === 'bank' || kind === 'gallery' ? 0.12 : 0.42)) awning(s, f, a + 0.05, c - 0.05, r);
  spill(f, a, c, kind, shine, 2.7);
}

/** The board with the name, its frame, and little lamps bent over it. */
function name(b: Build, f: Face, s: Shape, fr: Front, a: number, c: number, panes: Panes, wood: Brush, r: Rng, power: number) {
  const main = b.main, v0 = 3.42, v1 = 4.12; main.brush = wood; main.bar(f, a, c, 3.3, SHOP_H - 0.28, -0.12, 0.0, 'b');
  if (fr.name >= 0) panes.board(f, a + 0.09, c - 0.09, v0, v1, 0.06, fr.name, power); else main.flat(f, a + 0.09, c - 0.09, v0, v1, 0.05);
  s.brush = wood; s.block(f, a + 0.02, c - 0.02, v1, v1 + 0.075, 0, 0.12, 0.02); s.block(f, a + 0.02, c - 0.02, v0 - 0.075, v0, 0, 0.1, 0.02); s.block(f, a + 0.02, a + 0.1, v0, v1, 0, 0.1, 0.02); s.block(f, c - 0.1, c - 0.02, v0, v1, 0, 0.1, 0.02); s.mould(f, a, c, SMALL, v1 + 0.075);
  if (power > 0.5 && r.chance(0.5)) { const n = Math.max(2, Math.round((c - a) / 1.7)); for (let i = 0; i < n; i++) { const u = a + ((i + 0.5) / n) * (c - a); if (covered(b.m.lot.id, f.side, alongOf(f, u), v1 + 0.25, 0.3, 0.5)) continue; s.brush = { tint: [0.03, 0.03, 0.03], layer: L.metal, rough: 0.6, metal: 0.4 }; s.rod(at(f, u, v1 + 0.18, 0.05), at(f, u, v1 + 0.34, 0.2), 0.012, 4); s.rod(at(f, u, v1 + 0.34, 0.2), at(f, u, v1 + 0.24, 0.32), 0.012, 4); const [x, , z] = at(f, u, 0, 0.32); s.lathe(x, z, [[0.1, v1 + 0.12], [0.075, v1 + 0.2], [0.025, v1 + 0.25]], 8); s.glowing([1, 0.78, 0.48], 12, () => s.lathe(x, z, [[0.001, v1 + 0.125], [0.085, v1 + 0.13]], 8, false)); } }
}

/** Striped cloth over the pavement, high enough to walk under. */
function awning(s: Shape, f: Face, a: number, c: number, r: Rng) {
  const [p, q] = r.pick(CLOTH), out = r.range(0.95, 1.25), y1 = 3.36, y0 = 2.72, n = Math.max(4, Math.round((c - a) / 0.3)), step = (c - a) / n, cloth = (t: RGB): Brush => ({ tint: t, layer: L.stone, rough: 1 });
  for (let i = 0; i < n; i++) {
    const u0 = a + i * step, u1 = u0 + step, mid = (u0 + u1) / 2; s.brush = cloth(i % 2 ? p : q);
    s.quad(at(f, u0, y0, out), at(f, u1, y0, out), at(f, u1, y1, 0.02), at(f, u0, y1, 0.02)); s.quad(at(f, u0, y1 - 0.02, 0.02), at(f, u1, y1 - 0.02, 0.02), at(f, u1, y0 - 0.02, out), at(f, u0, y0 - 0.02, out), 0.75);
    s.quad(at(f, mid, y0 - 0.24, out + 0.01), at(f, u1, y0 - 0.17, out + 0.01), at(f, u1, y0, out), at(f, mid, y0, out)); s.quad(at(f, u0, y0 - 0.17, out + 0.01), at(f, mid, y0 - 0.24, out + 0.01), at(f, mid, y0, out), at(f, u0, y0, out));
    s.quad(at(f, u1, y0 - 0.17, out - 0.005), at(f, mid, y0 - 0.24, out - 0.005), at(f, mid, y0, out - 0.005), at(f, u1, y0, out - 0.005), 0.7); s.quad(at(f, mid, y0 - 0.24, out - 0.005), at(f, u0, y0 - 0.17, out - 0.005), at(f, u0, y0, out - 0.005), at(f, mid, y0, out - 0.005), 0.7);
  }
  s.brush = { tint: [0.25, 0.25, 0.25], layer: L.metal, rough: 0.6, metal: 0.8 }; for (const u of [a + 0.03, c - 0.03]) { s.rod(at(f, u, y0, out), at(f, u, y0 + 0.02, 0.02), 0.014, 4); s.rod(at(f, u, y0, out), at(f, u, y1, 0.02), 0.014, 4); } s.rod(at(f, a, y0, out), at(f, c, y0, out), 0.016, 4);
  s.brush = cloth(p); for (const [u, t] of [[a, -1], [c, 1]] as const) { const A = at(f, u, y0, 0.02), B = at(f, u, y0, out), C = at(f, u, y1, 0.02); if (t < 0) s.quad(A, B, C, C, 0.8); else s.quad(B, A, C, C, 0.8); }
}

/** A shop that has gone home: slatted steel down to the pavement, its name dark. */
function shutter(b: Build, f: Face, s: Shape, fr: Front, a: number, c: number, panes: Panes, r: Rng) {
  const n = c - a > 5 ? 2 : 1, w = (c - a) / n, tint = r.pick<RGB>([[0.23, 0.235, 0.24], [0.13, 0.15, 0.17], [0.07, 0.095, 0.08], [0.20, 0.17, 0.13], [0.16, 0.05, 0.04]]);
  b.main.brush = { tint, layer: L.ribs, rough: 1, metal: 0.45 }; b.main.flat(f, a, c, 0, 3.3, -0.13);
  s.brush = { tint: [0.10, 0.105, 0.11], layer: L.metal, rough: 0.7, metal: 0.6 }; for (let i = 0; i <= n; i++) { const u = a + i * w; s.block(f, Math.max(a, u - 0.05), Math.min(c, u + 0.05), KERB, 3.02, -0.13, -0.03, 0.012); } s.block(f, a, c, 3.0, 3.34, -0.13, 0.17, 0.03); s.block(f, a, c, KERB, KERB + 0.09, -0.13, -0.06, 0.015); for (let i = 0; i < n; i++) { s.brush = CHROME; s.block(f, a + (i + 0.5) * w - 0.045, a + (i + 0.5) * w + 0.045, KERB + 0.1, KERB + 0.2, -0.13, -0.05, 0.012); }
  name(b, f, s, fr, a, c, panes, { tint: r.pick(JOINERY), layer: L.metal, rough: 0.9 }, r, 0.05);
}

/** Back doors: plain wall, a steel door, a vent and one tired lamp. */
function service(b: Build, f: Face, s: Shape, a: number, c: number, shine: Shine, r: Rng) {
  const w = c - a, d = a + r.range(0.4, Math.max(0.45, w - 1.9)), m = b.main; m.brush = b.m.lot.style === 'brick' ? b.wall : { tint: [0.17, 0.155, 0.135], layer: L.brick, rough: 1 }; m.flat(f, a, c, 0, SHOP_H - 0.28, -0.1);
  s.brush = { tint: [0.06, 0.07, 0.075], layer: L.metal, rough: 0.9, metal: 0.2 }; s.block(f, d - 0.08, d + 1.18, KERB, 2.38, -0.1, -0.02, 0.02); s.block(f, d, d + 1.1, KERB + 0.03, 2.3, -0.1, 0.0, 0.02); s.brush = CHROME; s.block(f, d + 0.95, d + 1.0, 1.05, 1.25, 0, 0.05, 0.01);
  if (w > 3.4) { const v = d > a + w / 2 ? a + 0.4 : c - 1.7; s.brush = { tint: [0.16, 0.165, 0.17], layer: L.metal, rough: 0.8, metal: 0.5 }; s.block(f, v, v + 1.3, 2.1, 3.1, -0.1, 0.0, 0.03); s.brush = { tint: [0.09, 0.09, 0.09], layer: L.ribs, rough: 1, metal: 0.3 }; s.flat(f, v + 0.08, v + 1.22, 2.18, 3.02, 0.004); }
  const u = d + 0.55; s.brush = { tint: [0.05, 0.05, 0.05], layer: L.metal, rough: 0.7 }; s.block(f, u - 0.16, u + 0.16, 2.72, 2.92, -0.1, 0.1, 0.02); s.glowing([1, 0.62, 0.28], 10, () => s.bar(f, u - 0.12, u + 0.12, 2.69, 2.73, -0.02, 0.08, 'lrb'));
  shine.lamps.push({ at: at(f, u, 2.65, 0.45), color: '#ffab5e', power: 16, reach: 6.5, cone: { to: at(f, u, 0, 1.3), angle: 1.1, soft: 0.9 } });
}

/** The tall entrance of a tower: stone, warm light, slim bronze, a revolving door. */
function lobby(b: Build, f: Face, s: Shape, fr: Front, a: number, c: number, top: number, panes: Panes, shine: Shine, r: Rng) {
  const w = c - a, K = KERB, HEAD = 7.6, m = b.main, bronze: Brush = b.m.lot.style === 'glass' || b.m.lot.style === 'modern' ? { tint: [0.30, 0.30, 0.30], layer: L.metal, rough: 0.5, metal: 0.95 } : { tint: [0.30, 0.17, 0.065], layer: L.metal, rough: 0.5, metal: 0.95 };
  const room: Room = { left: a - 0.1, width: w + 0.2, floor: K, high: HEAD - K, deep: 8, interior: 14 + r.int(0, 1), seed: r(), power: r.range(1.25, 1.7) };
  panes.glass(f, a, c, K, HEAD, 0.25, room); m.brush = b.trim; m.bar(f, a, c, HEAD, top - 0.3, -0.3, 0, 'b');
  const n = Math.max(3, Math.round(w / 1.7)); s.brush = bronze; for (let i = 0; i <= n; i++) { const u = a + 0.05 + ((w - 0.1) * i) / n; s.block(f, u - 0.035, u + 0.035, K, HEAD, -0.25, -0.02, 0.012); } for (const y of [K, 2.75, 5.2, HEAD - 0.08]) s.block(f, a, c, y, y + 0.08, -0.25, -0.04, 0.012);
  // A slim roof over the door with light in its underside.
  const u0 = a + w * 0.5 - 1.7, u1 = u0 + 3.4; s.brush = bronze; s.block(f, u0, u1, 2.86, 3.1, -0.2, 0.34, 0.03); s.glowing([1, 0.74, 0.44], 3.5, () => s.quad(at(f, u0 + 0.1, 2.855, -0.1), at(f, u1 - 0.1, 2.855, -0.1), at(f, u1 - 0.1, 2.855, 0.28), at(f, u0 + 0.1, 2.855, 0.28)));
  for (const q of [-1.5, -0.02]) for (let i = 0; i < 2; i++) { const p = a + w / 2 + q + i * 0.76, e = p + 0.74; s.brush = bronze; s.block(f, p, p + 0.07, K, 2.75, -0.24, -0.1, 0.012); s.block(f, e - 0.07, e, K, 2.75, -0.24, -0.1, 0.012); s.block(f, p, e, K, K + 0.24, -0.24, -0.11, 0.012); s.brush = CHROME; const h = i ? p + 0.14 : e - 0.14; s.rod(at(f, h, 0.8, -0.02), at(f, h, 1.9, -0.02), 0.018, 6); }
  // Lamps beside the entrance.
  for (const u of [a - 0.18, c + 0.18]) { s.brush = bronze; s.block(f, u - 0.07, u + 0.07, 2.2, 3.5, 0, 0.12, 0.02); s.glowing([1, 0.70, 0.38], 2.6, () => s.block(f, u - 0.045, u + 0.045, 2.28, 3.42, 0.08, 0.17, 0.02)); }
  spill(f, a, c, 'lobby', shine, 6.2);
}

/** Side walls of houses with no shops: a low plinth. */
export function plinth(b: Build, f: Face, y0: number, y1: number) { const s = b.main; s.brush = b.trim; s.bar(f, 0, f.len, y0, y1, 0, 0.08, 't'); s.mould(f, 0, f.len, SMALL, y1); }
export { gridWall };
