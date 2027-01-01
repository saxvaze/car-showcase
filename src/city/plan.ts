import { rng } from '../core/math';

/**
 * The city as numbers. No graphics in here: the street, the buildings, the traffic, the people and the
 * light all read the same plan, so a lamp stands where its light is and nobody walks through a wall.
 * x is east, z is south, north is -z. Cars keep to the right.
 */

export interface Road { id: string; /** Where its middle line is: x of an avenue, z of a street. */ at: number; /** Kerb to middle line. */ half: number; /** Lane middles, metres right of the middle line. */ lanes: number[]; name: string }

export const AVENUES: Road[] = [
  { id: 'west', at: -180, half: 10, lanes: [1.8, 5.4], name: 'West Av' },
  { id: 'second', at: -60, half: 10, lanes: [1.8, 5.4], name: 'Second Av' },
  { id: 'grand', at: 60, half: 10, lanes: [1.8, 5.4], name: 'Grand Av' },
  { id: 'river', at: 180, half: 10, lanes: [1.8, 5.4], name: 'River Dr' },
];
export const STREETS: Road[] = [
  { id: 'n40', at: -240, half: 6.5, lanes: [2], name: 'W 40 St' },
  { id: 'theatre', at: -120, half: 6.5, lanes: [2], name: 'Theatre Row' },
  { id: 'n38', at: 0, half: 6.5, lanes: [2], name: 'W 38 St' },
  { id: 'n37', at: 120, half: 6.5, lanes: [2], name: 'W 37 St' },
  { id: 'stoop', at: 240, half: 6.5, lanes: [2], name: 'W 36 St' },
];
/** Pavement width beside avenues and beside streets. The first FURNITURE metres from the kerb hold lamps, trees and hydrants; people walk behind that. */
export const PAVE_AV = 5, PAVE_ST = 4, FURNITURE = 1.5, KERB = 0.15, CORNER = 5;
/** Parked cars stand in the outer PARKING metres of the road. */
export const PARKING = 2.5;
/** The waterside: pavement from the kerb to EDGE, then a railing, then water at WATER_Y. */
export const PROMENADE = 14, WATER_X = AVENUES[3].at + AVENUES[3].half + PROMENADE, WATER_Y = -3.2;
/** The elevated railway over West Avenue: height of the underside, and where its legs stand (from the middle line, on the pavement). */
export const EL = { x: AVENUES[0].at, under: 6.4, deck: 7.6, width: 9.5, legs: 10.7, bay: 15, from: -300, to: 300 };

export interface Rect { x0: number; z0: number; x1: number; z1: number }
export type Side = 'n' | 's' | 'e' | 'w';
export type District = 'towers' | 'midtown' | 'square' | 'theatre' | 'stoops' | 'underline' | 'edge';
/** Which look a building has. */
export type Style = 'glass' | 'deco' | 'limestone' | 'brick' | 'castiron' | 'brownstone' | 'modern';

/** One building plot. The middle, the size, how tall, and which sides look onto a pavement. */
export interface Lot { id: number; x: number; z: number; w: number; d: number; h: number; style: Style; district: District; faces: Side[]; seed: number; /** Something worth driving towards. */ landmark?: 'crown' | 'terminal' | 'wedge' }

/** Everything inside the kerbs of one block. `inner` is what is left behind the pavements. */
export interface Block { id: string; col: number; row: number; kerb: Rect; inner: Rect; kind: 'lots' | 'plaza' | 'promenade' | 'edge'; /** Sides with a road along them. */ roads: Side[] }

export const BLOCKS: Block[] = [];
for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) {
  const a = AVENUES[c], b = AVENUES[c + 1], n = STREETS[r], s = STREETS[r + 1];
  const kerb = { x0: a.at + a.half, x1: b.at - b.half, z0: n.at + n.half, z1: s.at - s.half };
  BLOCKS.push({ id: `${c}${r}`, col: c, row: r, kerb, inner: { x0: kerb.x0 + PAVE_AV, x1: kerb.x1 - PAVE_AV, z0: kerb.z0 + PAVE_ST, z1: kerb.z1 - PAVE_ST }, kind: c === 1 && r === 2 ? 'plaza' : 'lots', roads: ['n', 's', 'e', 'w'] });
}
export const PLAZA = BLOCKS.find((b) => b.kind === 'plaza')!;
/** What closes the map: rows of buildings north, south and west, the promenade east. */
const N = STREETS[0].at - STREETS[0].half, S = STREETS[4].at + STREETS[4].half, W = AVENUES[0].at - AVENUES[0].half, E = AVENUES[3].at + AVENUES[3].half, DEEP = 34;
export const BOUNDS: Rect = { x0: W, z0: N, x1: E, z1: S };
BLOCKS.push(
  { id: 'edge-n', col: -1, row: -1, kerb: { x0: W - PAVE_AV - DEEP, z0: N - PAVE_ST - DEEP, x1: WATER_X, z1: N }, inner: { x0: W - PAVE_AV - DEEP, z0: N - PAVE_ST - DEEP, x1: WATER_X - 4, z1: N - PAVE_ST }, kind: 'edge', roads: ['s'] },
  { id: 'edge-s', col: -1, row: 9, kerb: { x0: W - PAVE_AV - DEEP, z0: S, x1: WATER_X, z1: S + PAVE_ST + DEEP }, inner: { x0: W - PAVE_AV - DEEP, z0: S + PAVE_ST, x1: WATER_X - 4, z1: S + PAVE_ST + DEEP }, kind: 'edge', roads: ['n'] },
  { id: 'edge-w', col: -1, row: 0, kerb: { x0: W - PAVE_AV - DEEP, z0: N, x1: W, z1: S }, inner: { x0: W - PAVE_AV - DEEP, z0: N, x1: W - PAVE_AV, z1: S }, kind: 'edge', roads: ['e'] },
  { id: 'edge-e', col: 9, row: 0, kerb: { x0: E, z0: N, x1: WATER_X, z1: S }, inner: { x0: E, z0: N, x1: WATER_X, z1: S }, kind: 'promenade', roads: ['w'] },
);

function heightFor(d: District, r: ReturnType<typeof rng>): [number, Style] {
  switch (d) {
    case 'towers': return r.chance(0.72) ? [r.range(95, 205), r.pick(['glass', 'glass', 'deco', 'modern'])] : [r.range(45, 80), r.pick(['limestone', 'modern'])];
    case 'square': return [r.range(48, 125), r.pick(['modern', 'glass', 'deco', 'limestone'])];
    case 'theatre': return r.chance(0.6) ? [r.range(18, 32), r.pick(['limestone', 'brick', 'castiron'])] : [r.range(45, 95), r.pick(['deco', 'glass', 'brick'])];
    case 'stoops': return [r.range(13.5, 17.5), r.pick(['brownstone', 'brownstone', 'brick'])];
    case 'underline': return [r.range(17, 44), r.pick(['brick', 'castiron', 'brick', 'limestone'])];
    case 'edge': return [r.range(38, 110), r.pick(['brick', 'limestone', 'deco', 'glass'])];
    default: return r.chance(0.55) ? [r.range(26, 58), r.pick(['brick', 'limestone', 'castiron', 'brick'])] : [r.range(60, 130), r.pick(['deco', 'glass', 'limestone', 'modern'])];
  }
}

/** Cuts a length into pieces of about a..b metres that fill it exactly. */
function cut(from: number, to: number, a: number, b: number, r: ReturnType<typeof rng>): [number, number][] {
  const out: [number, number][] = [], n = Math.max(1, Math.round((to - from) / ((a + b) / 2))), parts = Array.from({ length: n }, () => r.range(a, b)), sum = parts.reduce((x, y) => x + y, 0);
  let at = from;
  for (const p of parts) { const size = (p / sum) * (to - from); out.push([at, at + size]); at += size; }
  return out;
}

export const LOTS: Lot[] = [];
{
  const r = rng(1976);
  const add = (x0: number, x1: number, z0: number, z1: number, district: District, faces: Side[], more: Partial<Lot> = {}) => {
    const [h, style] = heightFor(district, r);
    LOTS.push({ id: LOTS.length, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h, style, district, faces, seed: r.int(1, 1e9), ...more });
  };
  const at = (row: number, end: 'n' | 's' | 'mid', col: number): District => {
    if (row === 0) return end === 's' ? 'theatre' : 'towers';
    if (row === 1) return end === 'n' ? 'theatre' : col === 1 && end === 's' ? 'square' : 'midtown';
    if (row === 2) return col === 1 ? 'square' : 'midtown';
    return end === 's' ? 'stoops' : col === 1 && end === 'n' ? 'square' : 'midtown';
  };
  for (const b of BLOCKS) {
    if (b.kind !== 'lots') continue;
    const { x0, x1, z0, z1 } = b.inner, mid = (x0 + x1) / 2;
    // A row of plots on each street, then two columns on the avenues in between.
    for (const end of ['n', 's'] as const) {
      const district = at(b.row, end, b.col), small = district === 'stoops', deep = small ? 20 : 27, [za, zb] = end === 'n' ? [z0, z0 + deep] : [z1 - deep, z1];
      const cuts = small ? cut(x0, x1, 7, 9, r) : cut(x0, x1, 17, 30, r);
      cuts.forEach(([a, c], i) => add(a, c, za, zb, district, [end, ...(i === 0 ? ['w' as const] : []), ...(i === cuts.length - 1 ? ['e' as const] : [])]));
    }
    const top = z0 + 27, bottom = z1 - (at(b.row, 's', b.col) === 'stoops' ? 20 : 27);
    for (const side of ['w', 'e'] as const) {
      const face = side === 'w' ? b.col - 0 : b.col + 1, square = b.row === 2 && ((b.col === 0 && side === 'e') || (b.col === 2 && side === 'w'));
      const district: District = square ? 'square' : face === 0 ? 'underline' : at(b.row, 'mid', b.col);
      for (const [a, c] of cut(top, bottom, 15, 26, r)) add(side === 'w' ? x0 : mid, side === 'w' ? mid : x1, a, c, district, [side]);
    }
  }
  const [n, s, w] = ['edge-n', 'edge-s', 'edge-w'].map((id) => BLOCKS.find((b) => b.id === id)!.inner);
  for (const [a, c] of cut(n.x0, n.x1, 22, 34, r)) add(a, c, n.z0, n.z1, 'towers', ['s']);
  for (const [a, c] of cut(s.x0, s.x1, 7, 9.5, r)) add(a, c, s.z0, s.z0 + 18, 'stoops', ['n']);
  // Something tall behind the brownstones, so the south does not end in empty sky.
  for (const [a, c] of cut(s.x0, s.x1, 24, 40, r)) add(a, c, s.z0 + 24, s.z1 + 20, 'edge', []);
  for (const [a, c] of cut(w.z0, w.z1, 16, 28, r)) add(w.x0, w.x1, a, c, 'underline', ['e']);
  for (const [a, c] of cut(w.z0, w.z1, 30, 46, r)) add(w.x0 - 44, w.x0 - 4, a, c, 'edge', []);
  // Where the avenues end there stands something to drive towards.
  const nearest = (x: number, face: Side) => LOTS.filter((l) => l.faces.includes(face) && (face === 's' ? l.z < N : l.z > S)).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  Object.assign(nearest(AVENUES[1].at, 's'), { h: 232, style: 'deco', landmark: 'crown' });
  Object.assign(nearest(AVENUES[2].at, 's'), { h: 186, style: 'glass' });
}

// ---- driving ----

/** A crossing of an avenue (col) and a street (row), and which arms it has. */
export interface Node { col: number; row: number; x: number; z: number; arms: Side[] }
export const NODES: Node[] = AVENUES.flatMap((a, col) => STREETS.map((s, row) => ({ col, row, x: a.at, z: s.at, arms: [...(row > 0 ? ['n' as const] : []), ...(row < 4 ? ['s' as const] : []), ...(col > 0 ? ['w' as const] : []), ...(col < 3 ? ['e' as const] : [])] })));
export const nodeAt = (col: number, row: number) => NODES[col * STREETS.length + row];

/** Which way a lane goes, as a unit step and as a yaw. */
export const WAY: Record<Side, { x: number; z: number; yaw: number }> = { n: { x: 0, z: -1, yaw: 0 }, s: { x: 0, z: 1, yaw: Math.PI }, e: { x: 1, z: 0, yaw: -Math.PI / 2 }, w: { x: -1, z: 0, yaw: Math.PI / 2 } };

/** One lane between two neighbouring crossings, from stop line to the far side of the next crossing's stop line. */
export interface Lane { id: number; from: Node; to: Node; way: Side; index: number; x0: number; z0: number; x1: number; z1: number; length: number }
/** From the middle of a crossing to the stop line, along an avenue and along a street. */
export const STOP_AV = 6.5 + 5.5, STOP_ST = 10 + 5.5;
export const LANES: Lane[] = [];
for (const from of NODES) for (const way of from.arms) {
  const { x, z } = WAY[way], to = nodeAt(from.col + x, from.row + z), along = x !== 0, road = along ? STREETS[from.row] : AVENUES[from.col], gap = along ? STOP_ST : STOP_AV;
  road.lanes.forEach((off, index) => {
    // Right of the way it goes: turn the step a quarter clockwise seen from above.
    const ox = -z * off, oz = x * off;
    LANES.push({ id: LANES.length, from, to, way, index, x0: from.x + x * gap + ox, z0: from.z + z * gap + oz, x1: to.x - x * gap + ox, z1: to.z - z * gap + oz, length: 120 * 1 * (along ? 1 : 1) - 2 * gap });
  });
}

/** Zebra crossings: middle, size, and the way people walk over it. */
export interface Crossing { node: Node; arm: Side; x: number; z: number; w: number; d: number; walk: 'x' | 'z' }
export const CROSSINGS: Crossing[] = NODES.flatMap((n) => n.arms.map((arm) => {
  const { x, z } = WAY[arm], ns = arm === 'n' || arm === 's', half = ns ? AVENUES[n.col].half : STREETS[n.row].half, off = (ns ? STREETS[n.row].half : AVENUES[n.col].half) + 2.6;
  return { node: n, arm, x: n.x + x * off, z: n.z + z * off, w: ns ? half * 2 : 3.2, d: ns ? 3.2 : half * 2, walk: ns ? 'x' as const : 'z' as const };
}));

export type Light = 'green' | 'amber' | 'red';
/** Seconds of green for avenues and streets, of amber, and of everybody waiting. */
export const CYCLE = { av: 14, st: 9, amber: 2.5, all: 1.2 };
const ROUND = CYCLE.av + CYCLE.st + 2 * (CYCLE.amber + CYCLE.all);
/** The lights of a crossing at a moment. Along an avenue they turn green one after another, so a slow cruise rolls through. */
export function lightsAt(n: Node, t: number): { av: Light; st: Light; /** Seconds until this changes. */ left: number } {
  const s = (((t - n.row * 9.5 - n.col * 5) % ROUND) + ROUND) % ROUND, a = CYCLE.av, b = a + CYCLE.amber, c = b + CYCLE.all, d = c + CYCLE.st, e = d + CYCLE.amber;
  if (s < a) return { av: 'green', st: 'red', left: a - s };
  if (s < b) return { av: 'amber', st: 'red', left: b - s };
  if (s < c) return { av: 'red', st: 'red', left: c - s };
  if (s < d) return { av: 'red', st: 'green', left: d - s };
  if (s < e) return { av: 'red', st: 'amber', left: e - s };
  return { av: 'red', st: 'red', left: ROUND - s };
}

/** Places along the kerb where a car is parked. Yaw as for driving there. */
export interface Spot { x: number; z: number; yaw: number; taken: boolean; seed: number }
export const SPOTS: Spot[] = [];
{
  const r = rng(77);
  for (const l of LANES) {
    const { x, z, yaw } = WAY[l.way], along = x !== 0, road = along ? STREETS[l.from.row] : AVENUES[l.from.col];
    if (l.index !== road.lanes.length - 1) continue; // only beside the outer lane
    const off = road.half - PARKING / 2 + 0.1, from = (along ? STOP_ST : STOP_AV) + 5, n = Math.floor((120 - 2 * from) / 6.6), start = (120 - n * 6.6) / 2;
    const plaza = (l.from.row === 2 || l.to.row === 2 || l.from.row === 3) && !along && ((l.from.col === 1 && l.way === 'n') || (l.from.col === 2 && l.way === 's')) && Math.min(l.from.row, l.to.row) === 2;
    const plazaSt = along && Math.min(l.from.col, l.to.col) === 1 && ((l.from.row === 2 && l.way === 'e') || (l.from.row === 3 && l.way === 'w'));
    const water = l.from.col === 3 && l.way === 'n';
    if (plaza || plazaSt || water) continue; // kept clear for the view
    for (let i = 0; i < n; i++) { const s = start + (i + 0.5) * 6.6; SPOTS.push({ x: l.from.x + x * s - z * off, z: l.from.z + z * s + x * off, yaw, taken: r.chance(0.66), seed: r.int(1, 1e9) }); }
  }
}

/** Street lamps: foot on the pavement, and the way the arm points (over the road). */
export interface LampPost { x: number; z: number; yaw: number; avenue: boolean }
export const LAMPS: LampPost[] = [];
for (const [col, a] of AVENUES.entries()) for (let i = 0; i < 4; i++) for (const side of [-1, 1]) for (const s of [27, 60, 93]) {
  // The two sides of the road take turns.
  LAMPS.push({ x: a.at + side * (a.half + 0.7), z: STREETS[i].at + s + (side > 0 ? 0 : -8), yaw: side > 0 ? Math.PI / 2 : -Math.PI / 2, avenue: true }); void col;
}
for (const st of STREETS) for (let i = 0; i < 3; i++) for (const side of [-1, 1]) for (const s of [34, 72]) LAMPS.push({ x: AVENUES[i].at + s + (side > 0 ? 12 : 0), z: st.at + side * (st.half + 0.7), yaw: side > 0 ? 0 : Math.PI, avenue: false });

// ---- where the tarmac ends ----

const KERBED = BLOCKS.filter((b) => b.kind === 'lots' || b.kind === 'plaza').map((b) => b.kerb);
/** Signed distance to a box with round corners. */
function gap(r: Rect, x: number, z: number, round: number) { const qx = Math.abs(x - (r.x0 + r.x1) / 2) - (r.x1 - r.x0) / 2 + round, qz = Math.abs(z - (r.z0 + r.z1) / 2) - (r.z1 - r.z0) / 2 + round; return (qx > 0 && qz > 0 ? Math.sqrt(qx * qx + qz * qz) : Math.max(qx, qz)) - round; }
/** The same, and which way is out. */
function away(r: Rect, x: number, z: number, round: number) {
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, hx = (r.x1 - r.x0) / 2 - round, hz = (r.z1 - r.z0) / 2 - round, dx = x - cx, dz = z - cz, qx = Math.abs(dx) - hx, qz = Math.abs(dz) - hz, sx = Math.sign(dx) || 1, sz = Math.sign(dz) || 1;
  if (qx > 0 && qz > 0) { const l = Math.hypot(qx, qz); return { d: l - round, nx: (sx * qx) / l, nz: (sz * qz) / l }; }
  return qx > qz ? { d: qx - round, nx: sx, nz: 0 } : { d: qz - round, nx: 0, nz: sz };
}
/**
 * How far a point on the road is from the nearest kerb (negative: on the pavement) and the way back
 * onto the road. Nothing drives past a kerb, which also keeps the car away from everybody walking.
 */
export function kerbAt(x: number, z: number): { d: number; nx: number; nz: number } {
  // People and cars ask this hundreds of times a frame: look for the nearest block first, and make one answer only.
  let near = KERBED[0], least = Infinity; for (const k of KERBED) { const d = gap(k, x, z, CORNER); if (d < least) { least = d; near = k; } }
  let best = away(near, x, z, CORNER);
  const { x0, x1, z0, z1 } = BOUNDS;
  if (x - x0 < best.d) best = { d: x - x0, nx: 1, nz: 0 };
  if (x1 - x < best.d) best = { d: x1 - x, nx: -1, nz: 0 };
  if (z - z0 < best.d) best = { d: z - z0, nx: 0, nz: 1 };
  if (z1 - z < best.d) best = { d: z1 - z, nx: 0, nz: -1 };
  return best;
}

/** Where a cruise starts: north on Second Avenue, with the Square ahead on the right. */
export const START = { x: AVENUES[1].at + 1.8, z: 205, yaw: 0 };
/** The round trip of the self-driving film car, as crossings. It passes every sight once. */
export const TOUR: [number, number][] = [[1, 4], [1, 3], [1, 2], [2, 2], [2, 1], [1, 1], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1], [1, 1], [2, 1], [2, 2], [2, 3], [2, 4]];
