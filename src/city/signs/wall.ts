import { LOTS, type Side } from '../plan';
import type { SignSpot } from './plan';

/** Way out of a wall, and the way that is right for somebody looking at it. */
export const OUT: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
export const RIGHT: Record<Side, [number, number]> = { n: [-1, 0], s: [1, 0], e: [0, -1], w: [0, 1] };
/** Turn around y that makes something built facing +z face out of this wall. */
export const FACING: Record<Side, number> = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };

/** The middle of a sign on its wall, seen from above, `out` metres in front of it. */
export function place(s: SignSpot, out = s.out): [number, number] {
  const l = LOTS[s.lot], [nx, nz] = OUT[s.side], ns = s.side === 'n' || s.side === 's';
  return [l.x + (ns ? s.along : nx * (l.w / 2 + out)), l.z + (ns ? nz * (l.d / 2 + out) : s.along)];
}

export interface Step { x: number; z: number; nx: number; nz: number; /** Metres from the left end. */ s: number }
/** The way a flat screen runs along its walls, left to right for whoever looks at it, with round corners. */
export function pathOf(spots: SignSpot[], round = 1.1): Step[] {
  const turnOf = (s: Side) => (s === 'w' && spots.some((x) => x.side === 'n') ? 4 : { w: 0, s: 1, e: 2, n: 3 }[s]), at = (s: SignSpot, k: number): [number, number] => { const [x, z] = place(s), [rx, rz] = RIGHT[s.side]; return [x + rx * k, z + rz * k]; };
  const list = [...spots].sort((a, b) => turnOf(a.side) - turnOf(b.side) || (() => { const [rx, rz] = RIGHT[a.side], [ax, az] = place(a), [bx, bz] = place(b); return ax * rx + az * rz - bx * rx - bz * rz; })());
  const out: Step[] = [], add = (x: number, z: number, nx: number, nz: number) => { const l = out[out.length - 1]; out.push({ x, z, nx, nz, s: l ? l.s + Math.hypot(x - l.x, z - l.z) : 0 }); };
  list.forEach((a, i) => {
    const b = list[i + 1], [nx, nz] = OUT[a.side], before = list[i - 1];
    if (!before) add(...at(a, -a.w / 2), nx, nz);
    if (!b) add(...at(a, a.w / 2), nx, nz);
    else if (b.side !== a.side) {
      // The corner of the two offset walls, rounded.
      const [ax, az] = place(a), [bx, bz] = place(b), cx = nx ? ax : bx, cz = nz ? az : bz, [rx, rz] = RIGHT[a.side], mx = cx - rx * round - nx * round, mz = cz - rz * round - nz * round;
      for (let k = 0; k <= 8; k++) { const t = (k / 8) * (Math.PI / 2), c = Math.cos(t), s = Math.sin(t), ox = nx * c + rx * s, oz = nz * c + rz * s; add(mx + ox * round, mz + oz * round, ox, oz); }
    }
  });
  return out;
}
