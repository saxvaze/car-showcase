import { rng, smooth } from '../../core/math';
import { AVENUES, BLOCKS, BOUNDS, CORNER, CROSSINGS, EL, FURNITURE, KERB, LAMPS, NODES, PAVE_AV, PAVE_ST, PLAZA, SPOTS, STREETS, WATER_X, WAY, kerbAt, type LampPost, type Node, type Side } from '../plan';

/** Where everything on the street stands. Numbers only, no graphics: this is what the tests check. Yaw 0 faces -z; things at a kerb face the road. */

// ---- the kerb ----

/** One straight kerb between two crossings. `s` runs along it from a to b; `yaw` faces the road. */
export interface Edge { block: string; side: Side; along: 'x' | 'z'; a: number; b: number; at: number; yaw: number; avenue: boolean; /** Of the avenue or the street next to it. */ road: number; /** Which stretch of that road, 0 is the most northern or western. */ part: number; pave: number }
const YAW: Record<Side, number> = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 };
export const EDGES: Edge[] = [];
for (const b of BLOCKS) if (b.kind === 'lots' || b.kind === 'plaza') {
  const k = b.kerb;
  EDGES.push(
    { block: b.id, side: 'n', along: 'x', a: k.x0, b: k.x1, at: k.z0, yaw: YAW.n, avenue: false, road: b.row, part: b.col, pave: PAVE_ST }, { block: b.id, side: 's', along: 'x', a: k.x0, b: k.x1, at: k.z1, yaw: YAW.s, avenue: false, road: b.row + 1, part: b.col, pave: PAVE_ST },
    { block: b.id, side: 'w', along: 'z', a: k.z0, b: k.z1, at: k.x0, yaw: YAW.w, avenue: true, road: b.col, part: b.row, pave: PAVE_AV }, { block: b.id, side: 'e', along: 'z', a: k.z0, b: k.z1, at: k.x1, yaw: YAW.e, avenue: true, road: b.col + 1, part: b.row, pave: PAVE_AV });
}
for (let c = 0; c < 3; c++) for (const [side, z, row] of [['s', BOUNDS.z0, 0], ['n', BOUNDS.z1, 4]] as const) EDGES.push({ block: side === 's' ? 'edge-n' : 'edge-s', side, along: 'x', a: AVENUES[c].at + 10, b: AVENUES[c + 1].at - 10, at: z, yaw: YAW[side], avenue: false, road: row, part: c, pave: PAVE_ST });
for (let r = 0; r < 4; r++) for (const [side, x, col] of [['e', BOUNDS.x0, 0], ['w', BOUNDS.x1, 3]] as const) EDGES.push({ block: side === 'e' ? 'edge-w' : 'edge-e', side, along: 'z', a: STREETS[r].at + 6.5, b: STREETS[r + 1].at - 6.5, at: x, yaw: YAW[side], avenue: true, road: col, part: r, pave: PAVE_AV });

/** A place on the pavement: `s` along the kerb, `d` metres behind it. */
export const onPavement = (e: Edge, s: number, d: number) => { const x = -Math.sin(e.yaw), z = -Math.cos(e.yaw); return e.along === 'x' ? { x: s, z: e.at - z * d } : { x: e.at - x * d, z: s }; };

/** Dropped kerbs, one at each end of each zebra: a point on the kerb, and the way to the road. */
export interface Ramp { x: number; z: number; nx: number; nz: number }
export const RAMP = { half: 0.8, flare: 0.5, deep: 1.7, lip: 0.02 };
export const RAMPS: Ramp[] = CROSSINGS.flatMap((c) => [-1, 1].map((s) => {
  let x = c.x + (c.walk === 'x' ? s * (c.w / 2) : 0), z = c.z + (c.walk === 'z' ? s * (c.d / 2) : 0), k = kerbAt(x, z);
  for (let i = 0; i < 40 && Math.abs(k.d) > 0.002; i++) { if (c.walk === 'x') x += s * k.d; else z += s * k.d; k = kerbAt(x, z); }
  return { x, z, nx: k.nx, nz: k.nz };
}));
const rampGrid = new Map<number, Ramp[]>(), NO_RAMP: Ramp[] = [], rampKey = (i: number, j: number) => (i + 500) * 1000 + j + 500;
for (const r of RAMPS) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const k = rampKey(Math.floor(r.x / 8) + i, Math.floor(r.z / 8) + j); rampGrid.set(k, [...(rampGrid.get(k) ?? []), r]); }
/** Height of the pavement: flat, but it comes down to the road at the zebras. */
export function paveY(x: number, z: number): number {
  let drop = 0;
  for (const r of rampGrid.get(rampKey(Math.floor(x / 8), Math.floor(z / 8))) ?? NO_RAMP) {
    const dx = x - r.x, dz = z - r.z, inward = -(dx * r.nx + dz * r.nz), along = Math.abs(dx * r.nz - dz * r.nx);
    if (inward < -0.4 || inward > RAMP.deep) continue;
    drop = Math.max(drop, (1 - smooth(RAMP.half, RAMP.half + RAMP.flare, along)) * (1 - Math.max(0, inward) / RAMP.deep));
  }
  return KERB - (KERB - RAMP.lip) * drop;
}

/** The outline of a block at some distance behind its kerb. Every ring has the same number of points, so rings can be joined. `closed` blocks have round corners, the edges of the map are straight. */
export function ring(id: string, behind: number): { points: { x: number; z: number; nx: number; nz: number }[]; closed: boolean } {
  const b = BLOCKS.find((k) => k.id === id)!, out: { x: number; z: number; nx: number; nz: number }[] = [];
  const marks = (from: number, to: number, on: (r: Ramp) => number | null) => { const m = [from, to]; for (const r of RAMPS) { const s = on(r); if (s !== null) for (const o of [-1.35, -0.8, 0, 0.8, 1.35]) m.push(s + o); } return m.filter((s) => s >= Math.min(from, to) && s <= Math.max(from, to)).sort((p, q) => (to > from ? p - q : q - p)); };
  if (b.kind === 'lots' || b.kind === 'plaza') {
    const { x0, x1, z0, z1 } = b.kerb, n = 26, rad = Math.max(0, CORNER - behind);
    // Clockwise seen from above: north side going east, then south, west, north.
    const corners: [number, number, number][] = [[x1 - CORNER, z0 + CORNER, 0], [x1 - CORNER, z1 - CORNER, 1], [x0 + CORNER, z1 - CORNER, 2], [x0 + CORNER, z0 + CORNER, 3]];
    for (const [cx, cz, q] of corners) for (let i = 0; i <= n; i++) { const a = (q + i / n) * (Math.PI / 2), nx = Math.sin(a), nz = -Math.cos(a), over = Math.max(0, behind - CORNER), sx = Math.sign(cx - (x0 + x1) / 2), sz = Math.sign(cz - (z0 + z1) / 2); out.push({ x: cx + nx * rad - sx * over, z: cz + nz * rad - sz * over, nx, nz }); }
    return { points: out, closed: true };
  }
  const { x0, x1, z0, z1 } = b.kerb, ew = id === 'edge-w' || id === 'edge-e';
  if (!ew) { const z = id === 'edge-n' ? z1 : z0, nz = id === 'edge-n' ? 1 : -1; for (const x of marks(nz < 0 ? x0 : x1, nz < 0 ? x1 : x0, (r) => (Math.abs(r.z - z) < 0.05 ? r.x : null))) out.push({ x, z: z - nz * behind, nx: 0, nz }); }
  else { const x = id === 'edge-w' ? x1 : x0, nx = id === 'edge-w' ? 1 : -1; for (const z of marks(nx > 0 ? z0 : z1, nx > 0 ? z1 : z0, (r) => (Math.abs(r.x - x) < 0.05 ? r.z : null))) out.push({ x: x - nx * behind, z, nx, nz: 0 }); }
  return { points: out, closed: false };
}

// ---- the elevated railway ----

/** Where the legs of the L stand, metres north to south. Spaced about EL.bay, but never in a crossing and never where a street lamp is. */
export const LEG_ROWS: number[] = STREETS.slice(0, 4).flatMap((s) => [13, 29.5, 45, 57, 73, 89.5, 107].map((d) => s.at + d));
export const LEGS = LEG_ROWS.flatMap((z) => [-1, 1].map((side) => ({ x: EL.x + side * EL.legs, z, side })));
/** The L ends in the walls that close the map. */
export const EL_ENDS = [BOUNDS.z0 - PAVE_ST + 0.1, BOUNDS.z1 + PAVE_ST - 0.1] as const;
export const STATION = { from: STREETS[2].at + 20, to: STREETS[2].at + 84 };
/** Stairs from the pavement up to the platforms, between two legs. They go down towards the south. */
export const STAIRS = [{ side: -1, top: STREETS[2].at + 58.4, foot: STREETS[2].at + 71.6 }, { side: 1, top: STREETS[2].at + 74.4, foot: STREETS[2].at + 88 }] as const;
/** A train goes by every 40 seconds, northbound and southbound in turn. */
export const TRAIN = { every: 40, speed: 20, cars: 4, car: 15.2, gap: 0.7, track: 2.25 };
export const TRAIN_LENGTH = TRAIN.cars * TRAIN.car + (TRAIN.cars - 1) * TRAIN.gap;
/** The middle of the train at a moment, which way it goes (-1 is north), and whether any of it is on the map. */
export function trainAt(t: number): { z: number; dir: 1 | -1; on: boolean } {
  const n = Math.floor(t / TRAIN.every), s = t - n * TRAIN.every, dir = (((n % 2) + 2) % 2 === 0 ? -1 : 1) as 1 | -1, reach = -EL_ENDS[0] + TRAIN_LENGTH / 2, along = -reach + s * TRAIN.speed;
  return { z: dir * Math.min(along, reach), dir, on: along < reach };
}

// ---- crossings ----

/** A signal post at a corner. `serves` is the way the traffic drives that looks at its arm; `yaw` is where the arm points. */
export interface Post { node: Node; x: number; z: number; yaw: number; serves: Side; sx: number; sz: number }
export const POSTS: Post[] = NODES.flatMap((node) => {
  const back: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' }, out: Post[] = [];
  for (const way of ['n', 'e', 's', 'w'] as const) {
    if (!node.arms.includes(back[way])) continue; // nobody comes from there
    // Far side of the crossing, on the right.
    const d = WAY[way], rx = -d.z, rz = d.x, sx = Math.sign(d.x + rx), sz = Math.sign(d.z + rz);
    let x = node.x + sx * 12.05, z = node.z + sz * 8.55; const edge = kerbAt(x, z);
    // Where the map ends the kerb runs straight on, and the zebra comes down where a corner post would be.
    if (Math.abs(edge.nz) === 1) x = node.x + sx * 10.2; else if (Math.abs(edge.nx) === 1) z = node.z + sz * 6.6;
    for (let i = 0; i < 6; i++) { const k = kerbAt(x, z), by = -0.8 - k.d; x += k.nx * by; z += k.nz * by; }
    out.push({ node, x, z, yaw: Math.atan2(rx, rz), serves: way, sx, sz });
  }
  return out;
});

// ---- things on the pavement ----

export type Kind = 'hydrant' | 'bin' | 'postbox' | 'news' | 'rack' | 'shelter' | 'cart' | 'callbox' | 'meter' | 'tree' | 'stack' | 'cone' | 'barrier' | 'bench' | 'bollard' | 'regs' | 'bags' | 'cabinet' | 'guard';
export interface Thing { kind: Kind; x: number; z: number; yaw: number; seed: number; /** Metres along the kerb it needs to each side. */ half: number; /** Knocked over by the player's car, and which way it fell. */ down?: { x: number; z: number } }
/** What gives way when a car drives into it: how much of the car's speed that costs, and how far from its middle the edge is that it falls over. Everything else stands. */
export const THIN: Partial<Record<Kind, { costs: number; edge: number }>> = { cone: { costs: 0.01, edge: 0.15 }, regs: { costs: 0.04, edge: 0.03 }, meter: { costs: 0.05, edge: 0.06 }, bags: { costs: 0.05, edge: 0.3 }, bin: { costs: 0.08, edge: 0.26 }, callbox: { costs: 0.09, edge: 0.15 }, rack: { costs: 0.1, edge: 0.05 }, news: { costs: 0.13, edge: 0.22 } };
/** Everything that was knocked over, in order. It lies there until the page is loaded again. */
export const FELLED: Thing[] = [];
export const HALF: Record<Kind, number> = { hydrant: 0.45, bin: 0.4, postbox: 0.4, news: 1.05, rack: 1.1, shelter: 2.3, cart: 1.4, callbox: 0.35, meter: 0.25, tree: 1, stack: 0.8, cone: 0.25, barrier: 0.9, bench: 1, bollard: 0.12, regs: 0.2, bags: 0.8, cabinet: 0.5, guard: 0.7 };
/** Metres behind the kerb to the middle of it. */
const BACK: Record<Kind, number> = { hydrant: 0.55, bin: 0.62, postbox: 0.72, news: 0.68, rack: 0.85, shelter: 0.85, cart: 0.9, callbox: 0.6, meter: 0.42, tree: 0.85, stack: 0.8, cone: 0.7, barrier: 0.7, bench: 0.9, bollard: 0.45, regs: 0.45, bags: 0.65, cabinet: 0.75, guard: 0.85 };

export const THINGS: Thing[] = [];
/** Pavements with builders' scaffolding over them: posts only at the edges, so people walk through. */
export const SCAFFOLDS: { edge: Edge; from: number; to: number }[] = [];
const taken = new Map<Edge, [number, number][]>();
const isFree = (e: Edge, s: number, half: number) => s - half > e.a + 8.6 && s + half < e.b - 8.6 && !(taken.get(e) ?? []).some(([a, b]) => s + half > a && s - half < b);
const hold = (e: Edge, s: number, half: number) => { const l = taken.get(e) ?? []; l.push([s - half, s + half]); taken.set(e, l); };
const nearestEdge = (x: number, z: number) => EDGES.find((e) => { const s = e.along === 'x' ? x : z, off = Math.abs((e.along === 'x' ? z : x) - e.at); return off < FURNITURE && s >= e.a && s <= e.b; });
for (const l of LAMPS) { const e = nearestEdge(l.x, l.z); if (e) hold(e, e.along === 'x' ? l.x : l.z, 0.5); }
for (const l of LEGS) { const e = nearestEdge(l.x, l.z); if (e) hold(e, l.z, 0.55); }
for (const t of STAIRS) { const x = EL.x + t.side * EL.legs, z = (t.top + t.foot) / 2, e = nearestEdge(x, z); if (e) hold(e, z, (t.foot - t.top) / 2 + 0.5); }
{
  const r = rng(5150), edge = (block: string, side: Side) => EDGES.find((e) => e.block === block && e.side === side)!;
  const put = (kind: Kind, e: Edge, s: number, room = 0.15, d = BACK[kind]): boolean => { const half = HALF[kind]; if (!isFree(e, s, half + room)) return false; hold(e, s, half + room); THINGS.push({ kind, ...onPavement(e, s, d), yaw: e.yaw, seed: r.int(1, 1e9), half }); return true; };
  /** Tries places near `s` until one is free. */
  const near = (kind: Kind, e: Edge, s: number, room?: number, d?: number) => { for (let i = 0; i < 24; i++) { const o = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.45; if (put(kind, e, s + o, room, d)) return s + o; } return null; };
  const at = (e: Edge, share: number) => e.a + (e.b - e.a) * share;

  // Scaffolding first, it needs the longest free stretch.
  for (const [b, side, from, len] of [['20', 'w', 0.3, 20], ['01', 'n', 0.36, 17], ['12', 'n', 2, 0]] as const) if (len) { const e = edge(b, side), a = at(e, from); SCAFFOLDS.push({ edge: e, from: a, to: a + len }); hold(e, a + len / 2, len / 2 + 0.6); }
  for (const [b, side, share] of [['13', 'w', 0.62], ['11', 'e', 0.4], ['21', 'w', 0.68], ['23', 'e', 0.35], ['00', 'e', 0.55]] as const) near('shelter', edge(b, side), at(edge(b, side), share), 0.4);
  for (const [b, side, share] of [['13', 'n', 0.8], ['02', 'e', 0.3], ['11', 's', 0.24], ['20', 's', 0.72]] as const) near('cart', edge(b, side), at(edge(b, side), share), 0.5);
  for (const [b, side, share] of [['03', 'e', 0.5], ['11', 'w', 0.2]] as const) { const e = edge(b, side), s = near('stack', e, at(e, share), 0.4); if (s !== null) { put('barrier', e, s + 2.1); put('barrier', e, s - 2.1); put('cone', e, s + 3.4); put('cone', e, s - 3.5); put('cone', e, s + 4.1); } }

  for (const e of EDGES) {
    const water = e.block === 'edge-e', square = e.block === PLAZA.id, stoops = !e.avenue && e.road === 4, len = e.b - e.a;
    // Trees: close on the brownstone street, now and then elsewhere, never under the L.
    const gap = stoops ? 7.6 : square ? 11 : e.avenue ? (e.road === 0 ? 0 : 15.5) : e.road === 1 ? 0 : 11.5, chance = stoops ? 0.96 : e.avenue ? 0.62 : 0.72;
    if (gap && !water) for (let s = e.a + 10; s < e.b - 9; s += gap) if (r.chance(chance)) near('tree', e, s + r.range(-0.8, 0.8), 0.35);
    if (square) { // a row of posts keeps cars off the Square
      for (let s = e.a + 9.4; s < e.b - 9.4; s += 1.55) if (e.avenue) put('bollard', e, s, 0.05); near('bin', e, e.a + 12); near('bin', e, e.b - 12); near('callbox', e, at(e, 0.4)); continue;
    }
    if (water) { for (let s = e.a + 14; s < e.b - 12; s += 30) near('bin', e, s); near('hydrant', e, at(e, 0.5)); near('regs', e, at(e, 0.3)); continue; }
    // Corners collect the useful things.
    for (const end of [e.a + 10, e.b - 10]) { if (r.chance(0.75)) near('bin', e, end); if (r.chance(0.5)) near('postbox', e, end + (end < at(e, 0.5) ? 1 : -1) * 1.2); if (r.chance(e.avenue ? 0.65 : 0.3)) near('news', e, end + (end < at(e, 0.5) ? 1 : -1) * 3); if (r.chance(0.3)) near('cabinet', e, end + (end < at(e, 0.5) ? 1 : -1) * 4.4); }
    near('hydrant', e, at(e, r.range(0.3, 0.7)), 0.5);
    if (r.chance(0.5)) near('callbox', e, at(e, r.range(0.2, 0.8)));
    for (let i = 0, n = r.int(1, 2); i < n; i++) if (r.chance(e.avenue ? 0.75 : 0.45)) { const s = near('rack', e, at(e, r.range(0.15, 0.85))); if (s !== null && r.chance(0.5)) near('rack', e, s + 2.6); }
    for (let i = 0, n = Math.floor(len / 26); i < n; i++) near('regs', e, e.a + 14 + i * 26 + r.range(-3, 3));
    if (r.chance(0.55)) near('bags', e, at(e, r.range(0.15, 0.85)));
    // Meters stand where cars park: one for every two places.
    const spots = SPOTS.filter((p) => { const s = e.along === 'x' ? p.x : p.z, off = (e.along === 'x' ? p.z : p.x) - e.at; return Math.abs(off) < 2 && s > e.a && s < e.b; }).map((p) => (e.along === 'x' ? p.x : p.z)).sort((p, q) => p - q);
    if (!stoops) for (let i = 0; i + 1 < spots.length; i += 2) near('meter', e, (spots[i] + spots[i + 1]) / 2, 0.05);
  }
}
export const TREES = THINGS.filter((t) => t.kind === 'tree');

/** Under the platforms of the station the lamps are short and hang lower. */
export const isLow = (l: LampPost) => l.avenue && Math.abs(l.x - EL.x) < 12 && l.z > STATION.from - 2 && l.z < STATION.to + 2;
/** Where a lamp's light really is: the head hangs over the road. */
export function headOf(l: LampPost): { x: number; y: number; z: number } { const reach = l.avenue ? 3.3 : 1.25, y = l.avenue ? (isLow(l) ? 5.75 : 8.55) : 4.95; return { x: l.x - Math.sin(l.yaw) * reach, y, z: l.z - Math.cos(l.yaw) * reach }; }

// ---- the ground ----

/** Marks and iron in the tarmac. The numbers are their place on the sheet, see `textures.ts`. */
export const TILE = { lid: 0, lidB: 1, drain: 2, valve: 3, hatch: 4, patch: 5, trench: 6, oil: 7, crazed: 8, spray: 9, plate: 10, skid: 11, bus: 12, only: 13, ahead: 14, turn: 15 } as const;
export interface Mark { x: number; z: number; /** Turned so that the top of the picture points along `yaw`. */ yaw: number; tile: number; w: number; l: number; strength: number }
export const MARKS: Mark[] = [];
/** Side of a square in the map that says which mark is where; no two marks share a square. */
export const CELL = 1.5;
/** Steam: out of a lid in the road, or from a striped chimney. */
export interface Vent { x: number; y: number; z: number; strength: number; seed: number }
export const VENTS: Vent[] = [];
export const cellsOf = (m: Mark): [number, number][] => { const c = Math.abs(Math.cos(m.yaw)), s = Math.abs(Math.sin(m.yaw)), hx = (m.w * c + m.l * s) / 2, hz = (m.w * s + m.l * c) / 2, out: [number, number][] = []; for (let i = Math.floor((m.x - hx) / CELL); i <= Math.floor((m.x + hx) / CELL); i++) for (let j = Math.floor((m.z - hz) / CELL); j <= Math.floor((m.z + hz) / CELL); j++) out.push([i, j]); return out; };
{
  const r = rng(808), used = new Set<string>();
  const put = (tile: number, x: number, z: number, yaw: number, w: number, l = w, strength = 1): boolean => { const m = { x, z, yaw, tile, w, l, strength }, c = cellsOf(m).map(([i, j]) => i + ',' + j); if (c.some((k) => used.has(k)) || kerbAt(x, z).d < 0.2) return false; for (const k of c) used.add(k); MARKS.push(m); return true; };
  // Lids that steam stand where a slow drive passes them.
  for (const [x, z, k] of [[-56.4, 158, 1], [-61.8, 66, 0.8], [-58.2, -52, 1], [56.4, 92, 0.9], [61.8, -26, 0.7], [58.2, -168, 1], [-178.2, 48, 0.9], [-183.6, -78, 0.8], [181.8, 34, 0.7], [-24, 1.9, 0.9], [22, -121.8, 1], [-118, 122, 0.8], [6, 241.6, 0.8]] as const) { put(r.pick([TILE.lid, TILE.lidB]), x, z, r.range(0, 6.28), 0.86); VENTS.push({ x, y: 0, z, strength: k, seed: r.int(1, 1e6) }); }
  for (const t of THINGS) if (t.kind === 'stack') VENTS.push({ x: t.x, y: KERB + 2.75, z: t.z, strength: 1.5, seed: r.int(1, 1e6) });
  // Bus lanes: the outer lane of Second Avenue northbound and of Grand Avenue southbound.
  for (const [ax, dir] of [[AVENUES[1].at, 1], [AVENUES[2].at, -1]] as const) for (let i = 0; i < 4; i++) for (const s of [36, 84]) { const z = STREETS[i].at + s, yaw = dir > 0 ? 0 : Math.PI; put(TILE.bus, ax + dir * 5.4, z + dir * 0, yaw, 2.3, 2.9); put(TILE.only, ax + dir * 5.4, z - dir * 4.2, yaw, 2.3, 2.9); }
  // Arrows a little before the stop lines of the avenues.
  for (const n of NODES) for (const way of ['n', 's'] as const) { const from = way === 'n' ? 's' : 'n'; if (!n.arms.includes(from)) continue; const d = way === 'n' ? 1 : -1; for (const [off, tile] of [[1.8, TILE.ahead], [5.4, TILE.turn]] as const) put(tile, n.x + d * off, n.z + d * 19.5, way === 'n' ? 0 : Math.PI, 1.5, 3.1); }
  // Drains in the gutter, just before each corner.
  for (const e of EDGES) for (const s of [e.a + 7.4, e.b - 7.4]) { const p = onPavement(e, s, -0.36); put(TILE.drain, p.x, p.z, e.yaw, 1.05, 0.62); }
  for (const e of EDGES) if (r.chance(0.3)) { const p = onPavement(e, e.a + (e.b - e.a) * r.range(0.35, 0.65), -0.36); put(TILE.drain, p.x, p.z, e.yaw, 1.05, 0.62); }
  // Steel plates over open trenches.
  for (const [x, z, yaw] of [[-57.6, 188, 0.03], [63.4, 30, 1.6], [57, -96, 0.05], [24, 118.4, 1.55], [-90, -118, 1.5]] as const) put(TILE.plate, x, z, yaw, 2.35, 3);
  const scatter = (n: number, f: (x: number, z: number, along: number, r_: typeof r) => void) => { for (let i = 0; i < n; i++) { if (r.chance(0.62)) f(r.pick(AVENUES).at + r.range(-9, 9), r.range(BOUNDS.z0, BOUNDS.z1), 0, r); else f(r.range(BOUNDS.x0, BOUNDS.x1), r.pick(STREETS).at + r.range(-5.6, 5.6), Math.PI / 2, r); } };
  scatter(190, (x, z, a) => put(r.pick([TILE.lid, TILE.lid, TILE.lidB]), x, z, a + r.range(-0.5, 0.5), r.pick([0.78, 0.86, 0.86, 1.1])));
  scatter(110, (x, z) => put(TILE.valve, x, z, r.range(0, 6.28), r.range(0.24, 0.34)));
  scatter(34, (x, z, a) => put(TILE.hatch, x, z, a, 1.25, 0.95));
  scatter(130, (x, z, a) => put(TILE.patch, x, z, a + r.range(-0.05, 0.05), r.range(1.5, 3.1), r.range(1.6, 3.6)));
  scatter(120, (x, z, a) => put(TILE.trench, x, z, a + (r.chance(0.35) ? Math.PI / 2 : 0) + r.range(-0.04, 0.04), r.range(0.8, 1.3), r.range(4, 9)));
  scatter(230, (x, z, a) => put(TILE.crazed, x, z, a + r.pick([0, Math.PI]) + r.range(-0.3, 0.3), r.range(1.8, 3.2), r.range(2.4, 4.4), r.range(0.6, 1)));
  scatter(40, (x, z, a) => put(TILE.spray, x, z, a + r.pick([0, 1.57]), 2.2, 2.2, r.range(0.5, 1)));
  scatter(36, (x, z, a) => put(TILE.skid, x, z, a, 2, 6.5, r.range(0.4, 0.9)));
  // Old cars drip where they stand.
  for (const p of SPOTS) if (r.chance(0.5)) put(TILE.oil, p.x + r.range(-0.4, 0.4), p.z + r.range(-0.9, 0.9), r.range(0, 6.28), r.range(0.9, 1.7), undefined, r.range(0.4, 1));
  scatter(90, (x, z) => put(TILE.oil, x, z, r.range(0, 6.28), r.range(0.8, 1.6), undefined, r.range(0.3, 0.7)));
}

// ---- the river side ----

export const PROM_LAMPS = Array.from({ length: 19 }, (_, i) => ({ x: WATER_X - 1.9, z: -228 + i * 25.3 }));
export const PROM_BENCHES = Array.from({ length: 28 }, (_, i) => ({ x: WATER_X - 2.6, z: -232 + i * 17.1 + (i % 3) * 0.8 })).filter((b) => PROM_LAMPS.every((l) => Math.abs(l.z - b.z) > 1.8));
/** A row of trees between the pavement and the walk along the water. */
export const PROM_TREES = Array.from({ length: 34 }, (_, i) => ({ x: BOUNDS.x1 + 6.4, z: -236 + i * 14.3 }));
