import * as THREE from 'three';
import { smooth } from '../core/math';
import { at, LENGTH, wrap } from './course';

/** A place somebody has built on. `s` is the metre of road it belongs to, `d` how far to the right of it (left: negative). */
export interface Site { id: 'station' | 'farm' | 'cabin' | 'barn' | 'hut' | 'mill' | 'factory'; s: number; d: number; /** Radius of level ground without trees, metres. */ r: number; /** Turned away from facing the road, radians. */ turn: number; x: number; z: number; yaw: number }
const site = (id: Site['id'], s: number, d: number, r: number, turn = 0): Site => { const p = at(s), yaw = p.yaw + (d > 0 ? Math.PI / 2 : -Math.PI / 2) + turn; return { id, s, d, r, turn, x: p.x + Math.cos(p.yaw) * d, z: p.z - Math.sin(p.yaw) * d, yaw }; };
/** Scattered without a pattern: a filling station after the first kilometre, wooden houses here and there, a mill on the river, a factory far out in the valley. The front of each faces the road. */
export const SITES: readonly Site[] = [
  site('farm', 690, -74, 26, 0.35), site('barn', 742, -112, 20, -0.5), site('station', 1135, 24, 27), site('hut', 2035, 46, 12, 0.7), site('cabin', 3330, 34, 15, -0.3),
  site('hut', 5060, -30, 12, -0.5), site('cabin', 5660, 31, 16, 0.25), site('farm', 7265, -52, 25, -0.3), site('barn', 7318, -88, 20, 0.4), site('cabin', 7790, 42, 16, 0.5), site('factory', 640, -415, 74, 0.25),
];

/** The river as it runs: east, south and height of the water. From the hills in the south-west under the road, through the valley, under the road again and into the lake. */
const BED: readonly (readonly [number, number, number])[] = [[-1180, 1390, 46], [-980, 1290, 37], [-800, 1205, 29.5], [-660, 1120, 24.4], [-588, 1052, 23.2], [-500, 985, 21.8], [-390, 905, 19], [-300, 760, 16], [-235, 600, 13.4], [-250, 430, 11.4], [-170, 270, 9.4], [-60, 110, 7.4], [-20, -80, 5.6], [-110, -260, 4.2], [-60, -430, 2.9], [20, -560, 1.9], [0, -690, 0.9], [-25, -800, 0.15], [-40, -900, 0]];
export const WIDE = 4.6; // half the width of the water, metres
const curve = new THREE.CatmullRomCurve3(BED.map(([x, z, y]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
/** The river every three metres or so. */
export const RIVER = curve.getSpacedPoints(Math.round(curve.getLength() / 3));
{ let low = Infinity; for (const p of RIVER) { low = Math.min(low, p.y); p.y = low; } } // water never climbs
const NET = 24, net = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / NET) * 4096 + Math.floor(z / NET);
RIVER.forEach((p, i) => { const k = key(p.x, p.z); (net.get(k) ?? net.set(k, []).get(k)!).push(i); });
/** Metres to the middle of the river and its level there; `off` is Infinity when further than 48 m. */
export function riverAt(x: number, z: number, out = { off: 0, y: 0, i: 0 }) { let best = Infinity, b = 0; for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const l = net.get(key(x + j * NET, z + k * NET)); if (l) for (const i of l) { const d = (RIVER[i].x - x) ** 2 + (RIVER[i].z - z) ** 2; if (d < best) { best = d; b = i; } } } out.off = Math.sqrt(best); out.y = RIVER[b].y; out.i = b; return out; }

/** Where the road crosses the river, metres of road. Bridges stand there. */
export const BRIDGES: readonly { s: number; i: number; /** Angle between road and river. */ cross: number; level: number }[] = (() => {
  const out: { s: number; i: number; cross: number; level: number }[] = [], o = { off: 0, y: 0, i: 0 }; let was = Infinity, falling = false; for (let s = 0; s < LENGTH; s += 1) { const p = at(s), d = riverAt(p.x, p.z, o).off; if (d < was) falling = true; else if (falling && was < 3 && !out.some((b) => Math.abs(b.s - s) < 40)) { const q = RIVER[Math.min(RIVER.length - 2, o.i)], n = RIVER[Math.min(RIVER.length - 1, o.i + 1)], a = at(s - 1); out.push({ s: wrap(s - 1), i: o.i, level: q.y, cross: Math.atan2(n.x - q.x, n.z - q.z) - Math.atan2(-Math.sin(a.yaw), -Math.cos(a.yaw)) }); falling = false; } else falling = false; was = d; } return out;
})();
/** The mill stands across the river, a little above the first bridge. */
export const MILL: Site = (() => { const b = BRIDGES.reduce((a, c) => (c.level > a.level ? c : a)), i = Math.max(1, b.i - 13), p = RIVER[i], n = RIVER[i + 1]; return { id: 'mill', s: b.s, d: 0, r: 17, turn: 0, x: p.x, z: p.z, yaw: Math.atan2(-(n.x - p.x), -(n.z - p.z)) }; })();

/** Metres to the edge of the nearest plot; negative inside one. */
export function plot(x: number, z: number, grow = 0): number { let d = Infinity; for (const s of SITES) d = Math.min(d, Math.hypot(x - s.x, z - s.z) - s.r - grow); return Math.min(d, Math.hypot(x - MILL.x, z - MILL.z) - MILL.r - grow); }
/** Ground with the river cut into it: a gravel bed, then banks that rise to the meadow. */
export function carveRiver(x: number, z: number, y: number, o = riverAt(x, z)): number {
  if (o.off > 46) return y; const a = Math.max(0, o.off - WIDE - 1); if (a === 0) return o.y - 1.1 * smooth(WIDE + 1, WIDE - 2.6, o.off) + 0.15 * smooth(WIDE, WIDE + 1, o.off);
  return Math.max(Math.min(y, o.y + 0.15 + a * 0.24 + a * a * 0.028), o.y + 0.45 * Math.min(1, a) - Math.max(0, a - 6) * 0.35);
}
