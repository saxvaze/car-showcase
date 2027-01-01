import type { Bang } from '../core/types';
import { apart, hit, type Box } from './shape';

/** Something with a footprint that stands still: a lamp, a tree, a house. */
export interface Post extends Box {
  /** What a blow against it sounds like; a post when left out. */
  what?: Bang['what'];
  /** Only for what may be knocked over: which way it fell. From then on it is no longer in the way. */
  thing?: { down?: { x: number; z: number } };
}

/** What the last search found besides the place in `hit`: the thing itself (none for a round corner or a shore), which sort it is, and the way out. */
export const met: { box: Post | null; what: Bang['what']; nx: number; nz: number } = { box: null, what: 'wall', nx: 0, nz: 0 };

const CELL = 10, NONE: Post[] = [], key = (i: number, j: number) => (i + 2000) * 4096 + j + 2000;
/** Many things in squares of ten metres, so that a car only looks at what stands around it. */
export class Posts {
  private grid = new Map<number, Post[]>();
  constructor(list: Iterable<Post> = []) { this.add(list); }
  add(list: Iterable<Post>) { const { grid } = this; for (const b of list) { const r = Math.hypot(b.halfW, b.halfL); for (let i = Math.floor((b.x - r) / CELL); i <= Math.floor((b.x + r) / CELL); i++) for (let j = Math.floor((b.z - r) / CELL); j <= Math.floor((b.z + r) / CELL); j++) { const k = key(i, j), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); } } }
  /** How deep a body stands in the worst of them, if that is deeper than `best` already. Then `met` says in what, and the way out. */
  worst(b: Box, best: number): number {
    const reach = Math.hypot(b.halfW, b.halfL);
    for (let i = Math.floor((b.x - reach) / CELL); i <= Math.floor((b.x + reach) / CELL); i++) for (let j = Math.floor((b.z - reach) / CELL); j <= Math.floor((b.z + reach) / CELL); j++) for (const p of this.grid.get(key(i, j)) ?? NONE) { if (p.thing?.down) continue; const d = apart(b, p); if (d < best) { best = d; met.nx = hit.nx; met.nz = hit.nz; met.box = p; met.what = p.what ?? 'post'; } }
    return best;
  }
}
