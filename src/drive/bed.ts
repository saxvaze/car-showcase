import { LOTS } from '../city/plan';
import { type Box, boxKerb, kerb } from './shape';

/** What a car drives on, as far as the car and the cameras behind it have to know. Each map has one. */
export interface Bed {
  /** How high the road lies, metres. */
  height(x: number, z: number): number;
  /** Metres to the edge, for a point and for a body; negative is over it. Both leave the way back in `hit`. */
  kerb(x: number, z: number): number;
  boxKerb(b: Box): number;
  /** Small unevenness, metres, that only the springs notice. */
  bumps(x: number, z: number): number;
  /** Share of the way from a to b with nothing in between, 0..1, for cameras. */
  sight(ax: number, az: number, bx: number, bz: number): number;
  /** The edge is grass and stones, no kerb: the car may run along it, loses a little speed there, and never brakes for it by itself. The road also goes up and down. */
  open?: boolean;
}

/** Metres a city street lies higher or lower here: long waves, patches, and now and then a manhole. */
export function bumps(x: number, z: number): number {
  let h = 0.005 * Math.sin(z * 0.62 + x * 0.3) + 0.004 * Math.sin(x * 0.71 - z * 0.27 + 2) + 0.0022 * Math.sin((x + z) * 1.7) * Math.sin(z * 0.9 - x * 1.3);
  const cx = Math.floor(x / 3.6), cz = Math.floor(z / 13), n = Math.sin(cx * 127.1 + cz * 311.7) * 43758.5453, r = n - Math.floor(n);
  if (r < 0.42) { const dx = x - (cx + 0.3 + r) * 3.6, dz = z - (cz + 0.25 + r * 1.2) * 13; h -= 0.02 * Math.exp(-(dx * dx + dz * dz) / 0.16); }
  return h;
}

/** Share of the way from a to b that is free of houses, 0..1. `wide` keeps the lens off the wall. */
export function sight(ax: number, az: number, bx: number, bz: number, wide = 0.45): number {
  const dx = bx - ax, dz = bz - az; let free = 1;
  for (const l of LOTS) {
    const hx = l.w / 2 + wide, hz = l.d / 2 + wide; if (Math.abs(l.x - ax) > hx + 16 || Math.abs(l.z - az) > hz + 16) continue; let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-6) { if (Math.abs(ax - l.x) > hx) continue; } else { const a = (l.x - hx - ax) / dx, b = (l.x + hx - ax) / dx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (Math.abs(dz) < 1e-6) { if (Math.abs(az - l.z) > hz) continue; } else { const a = (l.z - hz - az) / dz, b = (l.z + hz - az) / dz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (t1 >= t0) free = Math.min(free, t0);
  }
  return free;
}

/** The streets of the city: flat, with kerbs and houses. */
export const STREET: Bed = { height: () => 0, kerb, boxKerb, bumps, sight };
