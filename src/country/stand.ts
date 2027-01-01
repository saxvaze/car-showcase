import type { Bang } from '../core/types';
import type { Box } from '../drive/shape';
import { type Post, Posts } from '../drive/posts';
import { at, LENGTH, share, type Spot } from './course';
import { lakeAt, type Land } from './heights';
import { BRIDGES, MILL, type Site, SITES, WIDE } from './sites';

/** What stands in the way of a car that leaves the road. Numbers only: the same ones that the looks are built from. */

/** Beside the road: posts stand here, the guard rail a little nearer, the wire fence further out. Metres from the middle. */
export const POST = 4.95, RAIL = 4.85, FENCE = 9, POLE = -13.5;
/** Places of the poles that carry the power line, metres of road. */
export const POLES: readonly number[] = Array.from({ length: 18 }, (_, i) => 470 + i * 46);

/** Something one can drive over: the n-th of its kind. */
export interface Loose { down?: { x: number; z: number }; kind: string; n: number }
/** Share of its speed a car leaves behind in one of them. */
const COSTS: Record<string, number> = { post: 0.03, shrub: 0.09 };

const spot: Spot = { x: 0, y: 0, z: 0, yaw: 0, k: 0, rise: 0 };
/** The land 16 m out lies this much lower than the road. */
const low = (land: Land, s: number, side: number) => { at(s, spot); return spot.y - land.y(spot.x + Math.cos(spot.yaw) * side * 16, spot.z - Math.sin(spot.yaw) * side * 16); };
const shore = (s: number, side: number) => { at(s, spot); return lakeAt(spot.x + Math.cos(spot.yaw) * side * 42, spot.z - Math.sin(spot.yaw) * side * 42) < 1.06; };
/** A guard rail runs here: above the lake, and where the pass falls away. */
export const railed = (land: Land, s: number, side: number) => (share('lake', s) > 0.4 && shore(s, side)) || (share('pass', s) > 0.5 && low(land, s, side) > 3.4);
export const fenced = (s: number) => share('pines', s) > 0.55;
/** The marker posts, closer together in bends. */
export function markers(land: Land): { s: number; side: number }[] {
  const out: { s: number; side: number }[] = [], n = Math.round(LENGTH / 320); for (let i = 0; i < n; i++) for (let s = (i * LENGTH) / n; s < ((i + 1) * LENGTH) / n; s += 12.5) { const bend = Math.abs(at(s, spot).k) > 1 / 130; if (Math.round(s / 12.5) % (bend ? 2 : 4)) continue; for (const side of [-1, 1]) if (!railed(land, s, side)) out.push({ s, side }); } return out;
}

type Plan = readonly [x0: number, x1: number, z0: number, z1: number, what: Bang['what']];
const round = (x: number, z: number, r: number, what: Bang['what'] = 'post'): Plan => [x - r, x + r, z - r, z + r, what];
/** Ground plans, each in the space of its building: front towards -z. */
const PLANS: Record<Site['id'], readonly Plan[]> = {
  station: [[-5.6, 5.6, 2.9, 9.6, 'wood'], [-4, 3.6, 2.2, 3, 'wood'], [-3.2, 3.2, -5.25, -3.95, 'post'], round(-9.5, -9, 0.12), [4.5, 6, 1.5, 2.7, 'post'], [-7.2, -5.9, 3.3, 4.6, 'post']],
  farm: [[-4.9, 4.9, -5.75, 3.7, 'wood'], [4.9, 7.1, 0.6, 1.4, 'wood'], [-5.6, -4.9, -2.7, -2.1, 'wood'], [-9, -1.6, -11.07, -10.93, 'wood'], [1.6, 9, -11.07, -10.93, 'wood'], [-9.07, -8.93, -11, 7, 'wood'], [8.93, 9.07, -11, 7, 'wood']],
  barn: [[-4.6, 4.6, -6.7, 6.6, 'wood'], [5.4, 8.3, -4.7, 2.7, 'earth']],
  cabin: [[-3.6, 3.5, -4.3, 2.9, 'wood'], [-4.2, -3.2, -0.3, 0.7, 'wall'], [0.4, 3.6, 2.6, 3.6, 'wood']],
  hut: [[-1.9, 1.9, -1.5, 1.5, 'wood'], [1.9, 3.1, 0, 0.6, 'wood']],
  mill: [[-9.5, -6.3, -4.3, 4.3, 'wall'], [6.3, 9.5, -4.3, 4.3, 'wall'], [-12.8, -9.3, -0.75, 0.75, 'wood'], [9.3, 12.8, -0.75, 0.75, 'wood'], [7.3, 8.8, 4.3, 6.1, 'wood']],
  factory: [[-37.2, 5.2, -13.2, 13.2, 'wall'], [10.8, 35.2, -16.2, 4.2, 'wall'], [4.8, 35.2, 13.8, 30.2, 'wall'], round(2, 20, 3.6, 'wall'), round(11, 31, 3.1, 'wall'), round(-30, 22, 4, 'wall'), [38.6, 45.4, -17.5, 11.7, 'wall'], [-34.2, -3.2, -25.9, -22.1, 'wall'], [-9.2, 9.6, 14.8, 15.2, 'post']],
};
function* plans(): Generator<Post> {
  for (const s of [...SITES, MILL]) { const c = Math.cos(s.yaw), k = Math.sin(s.yaw); for (const [x0, x1, z0, z1, what] of PLANS[s.id]) { const x = (x0 + x1) / 2, z = (z0 + z1) / 2; yield { x: s.x + x * c + z * k, z: s.z - x * k + z * c, yaw: s.yaw, halfW: (x1 - x0) / 2, halfL: (z1 - z0) / 2, what }; } }
}
/** `long` metres of something that runs along the road, its middle `d` metres to the right. Pieces overlap, so that no corner sticks out. */
function strip(s: number, d: number, long: number, thick: number, what: Bang['what']): Post { at(s + long / 2, spot); return { x: spot.x + Math.cos(spot.yaw) * d, z: spot.z - Math.sin(spot.yaw) * d, yaw: spot.yaw, halfW: thick / 2, halfL: long / 2 + 0.12, what }; }
function* beside(land: Land): Generator<Post> {
  for (const side of [-1, 1]) {
    // The side towards the road is where the steel is, the rest of the thickness lies behind it.
    for (let s = 0; s < LENGTH; s += 2) if (railed(land, s, side) && railed(land, s + 2, side)) yield strip(s, side * (RAIL + 0.22), 2, 0.6, 'wall');
    for (let s = 0; s < LENGTH; s += 4) if (fenced(s) && fenced(s + 4)) yield strip(s, side * FENCE, 4, 0.24, 'wood');
    for (const b of BRIDGES) { const half = (WIDE + 2.2) * Math.min(3, Math.abs(1 / Math.sin(b.cross))) + 1.3; for (let s = -half; s < half; s += 2) yield strip(b.s + s, side * 4.85, Math.min(2, half - s), 0.6, 'wall'); }
  }
  for (const s of POLES) { at(s, spot); yield { x: spot.x + Math.cos(spot.yaw) * POLE, z: spot.z - Math.sin(spot.yaw) * POLE, yaw: 0, halfW: 0.15, halfL: 0.15, what: 'wood' }; }
  let n = 0; for (const { s, side } of markers(land)) { at(s, spot); yield { x: spot.x + Math.cos(spot.yaw) * side * POST, z: spot.z - Math.sin(spot.yaw) * side * POST, yaw: spot.yaw, halfW: 0.07, halfL: 0.04, what: 'post', thing: { kind: 'post', n: n++ } as Loose }; }
}

/** Everything solid in the country. What grows is added once it has been sown. */
export class Stand {
  readonly posts = new Posts(); /** Big enough to hide a car from the camera. */ readonly houses: Box[] = [];
  private tell = new Map<string, (n: number, x: number, z: number) => void>();
  constructor(land: Land) { const built = [...plans()]; this.posts.add(built); this.posts.add(beside(land)); for (const b of built) if (Math.min(b.halfW, b.halfL) > 1.2) this.houses.push(b); }
  /** Whoever draws things of a kind hears here which one falls, and which way. */
  watch(kind: string, fn: (n: number, x: number, z: number) => void) { this.tell.set(kind, fn); }
  costs(p: Post) { return p.thing ? COSTS[(p.thing as Loose).kind] ?? COSTS.shrub : 0; }
  fell(p: Post, x: number, z: number) { const t = p.thing as Loose; t.down = { x, z }; this.tell.get(t.kind)?.(t.n, x, z); }
}
