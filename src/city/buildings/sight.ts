import type { Rect } from '../plan';

/** The line a row of shop fronts stands on, and which way it looks. */
export interface Seen { x0: number; x1: number; z0: number; z1: number; nx: number; nz: number }

/** Does the straight way between two points run through a block? */
export function blocked(ax: number, az: number, bx: number, bz: number, r: Rect, shrink = 0.4): boolean {
  const x0 = r.x0 + shrink, x1 = r.x1 - shrink, z0 = r.z0 + shrink, z1 = r.z1 - shrink, dx = bx - ax, dz = bz - az; let a = 0, b = 1;
  for (const [o, d, lo, hi] of [[ax, dx, x0, x1], [az, dz, z0, z1]]) { if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue; } let p = (lo - o) / d, q = (hi - o) / d; if (p > q) [p, q] = [q, p]; a = Math.max(a, p); b = Math.min(b, q); if (a >= b) return false; }
  return true;
}

/**
 * Can a row of ground floors be left out? They are lower than every house, so from the street whatever stands behind a block
 * is truly hidden, however far one can see over the roofs.
 */
export function hidden(eye: { x: number; y: number; z: number }, s: Seen, reach: number, walls: Rect[]): boolean {
  const cx = Math.min(s.x1, Math.max(s.x0, eye.x)), cz = Math.min(s.z1, Math.max(s.z0, eye.z)); if (Math.hypot(cx - eye.x, cz - eye.z) > reach) return true;
  if (eye.y > 12) return false;
  // Seen from behind there is nothing to see.
  if ((eye.x - (s.nx > 0 ? s.x1 : s.nx < 0 ? s.x0 : eye.x)) * s.nx + (eye.z - (s.nz > 0 ? s.z1 : s.nz < 0 ? s.z0 : eye.z)) * s.nz < -0.5) return true;
  for (let i = 0; i <= 10; i++) { const q = i / 10, x = s.x0 + (s.x1 - s.x0) * q + s.nx * 1.2, z = s.z0 + (s.z1 - s.z0) * q + s.nz * 1.2; if (!walls.some((w) => blocked(eye.x, eye.z, x, z, w))) return false; }
  return true;
}
