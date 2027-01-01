import { AVENUES, BLOCKS, BOUNDS, CORNER, EL, LAMPS, PAVE_AV, PAVE_ST, STREETS, WATER_X } from '../city/plan';
import { LEGS, paveY, POSTS, PROM_BENCHES, PROM_LAMPS, PROM_TREES, SCAFFOLDS, STAIRS, THIN, THINGS, type Kind, type Thing } from '../city/street/layout';
import type { Obstacle } from '../core/types';
import { apart, hit, kerb, pointBox, type Box } from './shape';

/** What a car runs into that leaves the road: house fronts, the railing at the river, and everything that stands on the pavement. Numbers only. */

const solid = (x0: number, x1: number, z0: number, z1: number): Box => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, yaw: 0, halfW: (x1 - x0) / 2, halfL: (z1 - z0) / 2 });
/** The steps of the brownstones reach this close to the kerb. */
const STEPS = 2.1, FAR = 400, LAST = STREETS.length - 1;

export const WALLS: Box[] = [
  solid(-FAR, FAR, -FAR, BOUNDS.z0 - PAVE_ST), solid(-FAR, FAR, BOUNDS.z1 + STEPS, FAR), solid(-FAR, BOUNDS.x0 - PAVE_AV, -FAR, FAR), solid(WATER_X - 0.45, FAR, -FAR, FAR),
];
/** The Square belongs to those on foot: its kerb is as solid as its bollards, with round corners. */
const ROUND: { x: number; z: number }[] = [];
for (const b of BLOCKS) {
  const i = b.inner, k = b.kerb;
  if (b.kind === 'lots') WALLS.push(solid(i.x0, i.x1, i.z0, b.row + 1 === LAST ? k.z1 - STEPS : i.z1));
  if (b.kind === 'plaza') { WALLS.push(solid(k.x0, k.x1, k.z0 + CORNER, k.z1 - CORNER), solid(k.x0 + CORNER, k.x1 - CORNER, k.z0, k.z1)); for (const x of [k.x0 + CORNER, k.x1 - CORNER]) for (const z of [k.z0 + CORNER, k.z1 - CORNER]) ROUND.push({ x, z }); }
}

/** Half sizes along and across the kerb. Cones, signs and meters are thin, but they stand. */
const THICK: Record<Kind, [number, number]> = { hydrant: [0.18, 0.18], bin: [0.28, 0.28], postbox: [0.3, 0.28], news: [1, 0.25], rack: [1, 0.25], shelter: [2.1, 0.6], cart: [1.2, 0.5], callbox: [0.25, 0.25], meter: [0.07, 0.07], tree: [0.2, 0.2], stack: [0.55, 0.55], cone: [0.15, 0.15], barrier: [0.85, 0.2], bench: [0.95, 0.3], bollard: [0.1, 0.1], regs: [0.05, 0.05], bags: [0.7, 0.35], cabinet: [0.45, 0.28], guard: [0.6, 0.3] };
export interface Post extends Box { /** Only for what may be knocked over, see `THIN`. */ thing?: Thing }
export const POSTED: Post[] = [
  ...THINGS.map((t) => ({ thing: THIN[t.kind] && t, x: t.x, z: t.z, yaw: t.yaw, halfW: THICK[t.kind][0], halfL: THICK[t.kind][1] })),
  ...[...LAMPS, ...POSTS, ...PROM_LAMPS].map((l) => ({ x: l.x, z: l.z, yaw: 0, halfW: 0.13, halfL: 0.13 })), ...LEGS.map((l) => ({ x: l.x, z: l.z, yaw: 0, halfW: 0.27, halfL: 0.27 })),
  ...PROM_TREES.map((t) => ({ x: t.x, z: t.z, yaw: 0, halfW: 0.2, halfL: 0.2 })), ...PROM_BENCHES.map((b) => ({ x: b.x, z: b.z, yaw: Math.PI / 2, halfW: 0.95, halfL: 0.35 })),
  ...STAIRS.map((s) => solid(EL.x + s.side * EL.legs - 0.75, EL.x + s.side * EL.legs + 0.75, s.top, s.foot)),
  ...SCAFFOLDS.flatMap(({ edge: e, from, to }) => { const n = Math.round((to - from) / 2.5), ns = e.along === 'x'; return Array.from({ length: n + 1 }, (_, i) => { const s = from + ((to - from) * i) / n; return { x: ns ? s : e.at + Math.sin(e.yaw) * 0.5, z: ns ? e.at + Math.cos(e.yaw) * 0.5 : s, yaw: 0, halfW: 0.1, halfL: 0.1 }; }); }),
];

/** The pavement in squares, so that a car only looks at what stands around it. */
const CELL = 10, NONE: Post[] = [], grid = new Map<number, Post[]>(), key = (i: number, j: number) => (i + 500) * 1000 + j + 500;
for (const b of POSTED) { const r = Math.hypot(b.halfW, b.halfL); for (let i = Math.floor((b.x - r) / CELL); i <= Math.floor((b.x + r) / CELL); i++) for (let j = Math.floor((b.z - r) / CELL); j <= Math.floor((b.z + r) / CELL); j++) { const k = key(i, j), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); } }

/** What `deepest` found besides the place in `hit`: the thing itself (none for a round corner) and which sort it is. */
export const met: { box: Post | null; what: 'wall' | 'post' } = { box: null, what: 'wall' };
/** How deep a body stands in the worst of it, negative; positive or zero when it is free. Way out in `hit`, what it was in `met`. */
export function deepest(b: Box): number {
  let best = 0, nx = 0, nz = 0; met.box = null;
  const reach = Math.hypot(b.halfW, b.halfL);
  for (const w of WALLS) { if (Math.abs(w.x - b.x) > w.halfW + reach || Math.abs(w.z - b.z) > w.halfL + reach) continue; const d = apart(b, w); if (d < best) { best = d; nx = hit.nx; nz = hit.nz; met.box = w; met.what = 'wall'; } }
  for (const p of ROUND) { if (Math.abs(p.x - b.x) > reach + CORNER || Math.abs(p.z - b.z) > reach + CORNER) continue; const d = pointBox(p.x, p.z, b) - CORNER; if (d < best) { best = d; nx = -hit.nx; nz = -hit.nz; met.box = null; met.what = 'wall'; hit.x = p.x + nx * CORNER; hit.z = p.z + nz * CORNER; } }
  for (let i = Math.floor((b.x - reach) / CELL); i <= Math.floor((b.x + reach) / CELL); i++) for (let j = Math.floor((b.z - reach) / CELL); j <= Math.floor((b.z + reach) / CELL); j++) for (const p of grid.get(key(i, j)) ?? NONE) { if (p.thing?.down) continue; const d = apart(b, p); if (d < best) { best = d; nx = hit.nx; nz = hit.nz; met.box = p; met.what = 'post'; } }
  hit.nx = nx; hit.nz = nz; return best;
}

/** How high the ground lies: the road at 0, the pavement a kerb higher, sloping down at the zebras. */
export const groundAt = (x: number, z: number) => (kerb(x, z) > 0 ? 0 : paveY(x, z));

/** The nearest place in a lane with room for a car, for somebody who has to be back on the road. */
export function laneNear(x: number, z: number, cars: readonly Obstacle[]): { x: number; z: number; yaw: number } {
  let best = Infinity, out = { x: AVENUES[1].at + 1.8, z: 60, yaw: 0 };
  const look = (px: number, pz: number, yaw: number) => { const d = Math.hypot(px - x, pz - z); if (d < best && !cars.some((c) => Math.hypot(c.x - px, c.z - pz) < 8)) { best = d; out = { x: px, z: pz, yaw }; } };
  for (const a of AVENUES) for (const s of [-1, 1]) for (let v = BOUNDS.z0 + 26; v < BOUNDS.z1 - 26; v += 4) if (STREETS.every((t) => Math.abs(t.at - v) > 20)) look(a.at + s * 1.8, v, s > 0 ? 0 : Math.PI);
  for (const t of STREETS) for (const s of [-1, 1]) for (let v = BOUNDS.x0 + 30; v < BOUNDS.x1 - 30; v += 4) if (AVENUES.every((a) => Math.abs(a.at - v) > 24)) look(v, t.at + s * 2, s > 0 ? -Math.PI / 2 : Math.PI / 2);
  return out;
}
