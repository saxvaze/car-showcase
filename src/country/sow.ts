import { clamp, rng, smooth } from '../core/math';
import type { Post } from '../drive/posts';
import { type Scene, share } from './course';
import { Spots } from './spots';
import { cold, lakeAt, type Land, NORTH, ROAD_MAP, SIZE, wave, WEST } from './heights';
import { plot } from './sites';
import type { Loose } from './stand';

/** How many shapes there are of each kind. */
export const PINES = 3, TREES = 3, SHRUBS = 2, ROCKS = 3;

/** Sets out everything that grows or lies about, by rules and always the same way: a list of places for each shape (`pine0`, `rock2`...). */
export function sow(land: Land): Record<string, Spots> {
  const r = rng(4711), spots: Record<string, Spots> = {}, into = (k: string) => (spots[k] ??= new Spots());
  /** What part of the road a place belongs to, and how far it is from it. */
  const look = (x: number, z: number) => { const n = ROAD_MAP.n, i = clamp(Math.floor(((x - WEST) / SIZE) * n), 0, n - 1), j = clamp(Math.floor(((z - NORTH) / SIZE) * n), 0, n - 1), s = ROAD_MAP.s[j * n + i], off = ROAD_MAP.off[j * n + i], near = 1 - smooth(260, 620, off); return { off, is: (id: Scene) => near * share(id, s) }; };
  const plant = (kind: string, n: number, x: number, z: number, k: number, sink: number) => into(`${kind}${r.int(0, n - 1)}`).add(x, land.y(x, z) - sink * k, z, k, r() * 6.283, r(), r(), 0);
  // Close to the road every few metres are looked at, far away only every thirty.
  const field = (step: number, from: number, to: number) => {
    for (let gz = NORTH + 300; gz < NORTH + SIZE - 300; gz += step) for (let gx = WEST + 300; gx < WEST + SIZE - 300; gx += step) {
      const x = gx + r() * step, z = gz + r() * step, { off, is } = look(x, z); if (off < from || off >= to) continue; const a = r(), pick = r(); if (!land.open(x, z, 8.5)) { if (!land.open(x, z, 5.4) || lakeAt(x, z) < 1.12) continue; }
      const shore = lakeAt(x, z); if (shore < 1.05) continue; const y = land.y(x, z), steep = land.steep(x, z, 3), area = (step * step) / 49, grove = wave(x / 95, z / 95) * 0.6 + wave(x / 37 + 9, z / 37) * 0.4, room = Math.min(land.away(x, z), 200), plots = plot(x, z), mild = 1 - cold(x, z), tree = room > 9.5 && plots > 4 && steep < 0.75 && y > 1.5;
      const pines = is('pines'), leaves = is('leaves'), pass = is('pass'), lake = is('lake'), valley = is('valley'), far = smooth(240, 520, off), high = 1 - smooth(260, 420, y);
      const wood = Math.min(0.8, pines * (0.5 + 0.4 * smooth(-0.5, 0.3, grove)) + leaves * 0.12 * smooth(0.2, 0.6, grove) + pass * 0.035 * smooth(-0.1, 0.4, grove) + lake * 0.05 * smooth(0.15, 0.5, grove) + valley * 0.03 * smooth(0.35, 0.6, grove) + far * high * (0.3 * smooth(0.02, 0.3, grove + mild * 0.14)));
      const green = Math.min(0.5, leaves * (0.3 * smooth(-0.12, 0.25, grove) + 0.035) + far * mild * high * 0.16 * smooth(0.1, 0.3, wave(x / 120 + 40, z / 120)));
      const shrub = (valley * (0.07 + 0.2 * smooth(0, 0.5, grove)) + lake * 0.13 + pass * 0.16 * smooth(-0.3, 0.3, grove) + leaves * 0.16 + pines * 0.42) * (1 - far), stone = (valley * (0.035 + 0.13 * smooth(0.25, 0.6, wave(x / 60 + 5, z / 60))) + pass * 0.15 + lake * 0.075 + pines * 0.03 + leaves * 0.02) * (1 - far) * (1 + steep * 1.5);
      const many = step > 20 ? 1 : area; if (a < wood * many) { if (tree) plant('pine', PINES, x, z, (pass > 0.4 ? 0.62 : 1) * r.range(0.62, 1.25), 0); } else if (a < (wood + green) * many) { if (tree && room > 11) plant('tree', TREES, x, z, r.range(0.68, 1.3), 0); }
      else if (step < 20 && plots > 1) { const b = pick / many; if (b < shrub) { if (room > 6.4 && y > 1) plant('shrub', SHRUBS, x, z, r.range(0.5, 1.35), 0.02); } else if (b < shrub + stone && room > 6.2) { const k = Math.pow(r(), 3) * (room > 14 ? 2.6 : 1.1) + 0.28; plant('rock', ROCKS, x, z, k, 0.1); for (let i = r.int(0, 3); i > 0; i--) { const q = r() * 6.283, d = k * r.range(0.9, 2.2), px = x + Math.cos(q) * d, pz = z + Math.sin(q) * d; if (land.away(px, pz) > 6) plant('rock', ROCKS, px, pz, k * r.range(0.15, 0.45), 0.1); } } }
    }
  };
  field(7, 0, 380); field(30, 380, 1e9); return spots;
}

/** Half the thickness of a trunk or stone of size 1, metres. */
const THICK: Record<string, number> = { pine: 0.25, tree: 0.25, rock: 0.5, shrub: 0.4 };
/** The same things as a car meets them. Stones that fit under a car are left out. */
export function* rooted(name: string, spots: Spots): Generator<Post> {
  const sort = name.slice(0, -1), d = spots.data, thick = THICK[sort];
  for (let i = 0; i < d.length; i += 8) { const k = d[i + 3], half = thick * k; if (sort === 'rock' && k < 0.42) continue; yield { x: d[i], z: d[i + 2], yaw: d[i + 4], halfW: half, halfL: half, what: sort === 'rock' ? 'wall' : sort === 'shrub' ? 'earth' : 'wood', thing: sort === 'shrub' ? ({ kind: name, n: i / 8 } as Loose) : undefined }; }
}
