import type { Rect } from '../plan';

/** The line a row of shop fronts stands on, and which way it looks. */
export interface Seen { x0: number; x1: number; z0: number; z1: number; nx: number; nz: number }

/** Does the straight way between two points run through a block? */
export function blocked(ax: number, az: number, bx: number, bz: number, r: Rect, shrink = 0.4): boolean {
  const x0 = r.x0 + shrink, x1 = r.x1 - shrink, z0 = r.z0 + shrink, z1 = r.z1 - shrink, dx = bx - ax, dz = bz - az; let a = 0, b = 1;
  // Written out for both directions: this runs thousands of times a frame and must leave nothing behind.
  if (Math.abs(dx) < 1e-9) { if (ax < x0 || ax > x1) return false; } else { const p = (x0 - ax) / dx, q = (x1 - ax) / dx; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); if (a >= b) return false; }
  if (Math.abs(dz) < 1e-9) { if (az < z0 || az > z1) return false; } else { const p = (z0 - az) / dz, q = (z1 - az) / dz; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); if (a >= b) return false; }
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
  next: for (let i = 0; i <= 10; i++) { const q = i / 10, x = s.x0 + (s.x1 - s.x0) * q + s.nx * 1.2, z = s.z0 + (s.z1 - s.z0) * q + s.nz * 1.2; for (const w of walls) if (blocked(eye.x, eye.z, x, z, w)) continue next; return false; }
  return true;
}
