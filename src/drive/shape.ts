import { AVENUES, BLOCKS, BOUNDS, CORNER, STREETS } from '../city/plan';
import type { CarModel } from '../core/types';
import { clamp } from '../core/math';

/** Footprints: boxes on the ground against kerbs, other boxes and people. Nothing in here makes garbage. */

export interface Box { x: number; z: number; yaw: number; halfW: number; halfL: number }
export type Size = CarModel['size'];

/** The hero car, for everybody who has to keep clear of it without having the model at hand. */
export const HERO: Size = { length: 5.71, width: 2.035, height: 1.37, wheelbase: 3.3, track: 1.55, wheelRadius: 0.36, frontOverhang: 0.93 };

/** The body around a point midway between the axles: the tail is longer than the nose, so its middle lies further back. */
export function footprint(size: Size, x: number, z: number, yaw: number, out: Box): Box {
  const back = size.length / 2 - size.wheelbase / 2 - size.frontOverhang;
  out.x = x + Math.sin(yaw) * back; out.z = z + Math.cos(yaw) * back; out.yaw = yaw; out.halfW = size.width / 2; out.halfL = size.length / 2; return out;
}

/** The last answer of `kerb` and `apart`: which way leads out, and where they touch. */
export const hit = { nx: 0, nz: 0, x: 0, z: 0 };

const COLS = AVENUES.length - 2, ROWS = STREETS.length - 2, SPAN_X = AVENUES[1].at - AVENUES[0].at, SPAN_Z = STREETS[1].at - STREETS[0].at;
const HX = SPAN_X / 2 - AVENUES[0].half - CORNER, HZ = SPAN_Z / 2 - STREETS[0].half - CORNER;

/** The same as `kerbAt` of the plan, but quick: only the block between the nearest roads can be the nearest one. Leaves the way out in `hit`. */
export function kerb(x: number, z: number): number {
  const c = clamp(Math.floor((x - AVENUES[0].at) / SPAN_X), 0, COLS), r = clamp(Math.floor((z - STREETS[0].at) / SPAN_Z), 0, ROWS);
  const dx = x - (AVENUES[c].at + SPAN_X / 2), dz = z - (STREETS[r].at + SPAN_Z / 2), qx = Math.abs(dx) - HX, qz = Math.abs(dz) - HZ, sx = dx < 0 ? -1 : 1, sz = dz < 0 ? -1 : 1;
  let d: number;
  if (qx > 0 && qz > 0) { const l = Math.hypot(qx, qz); d = l - CORNER; hit.nx = (sx * qx) / l; hit.nz = (sz * qz) / l; }
  else if (qx > qz) { d = qx - CORNER; hit.nx = sx; hit.nz = 0; } else { d = qz - CORNER; hit.nx = 0; hit.nz = sz; }
  if (x - BOUNDS.x0 < d) { d = x - BOUNDS.x0; hit.nx = 1; hit.nz = 0; }
  if (BOUNDS.x1 - x < d) { d = BOUNDS.x1 - x; hit.nx = -1; hit.nz = 0; }
  if (z - BOUNDS.z0 < d) { d = z - BOUNDS.z0; hit.nx = 0; hit.nz = 1; }
  if (BOUNDS.z1 - z < d) { d = BOUNDS.z1 - z; hit.nx = 0; hit.nz = -1; }
  return d;
}

/** Middles of the round corners of all blocks. */
const ROUND: { x: number; z: number }[] = BLOCKS.filter((b) => b.kind === 'lots' || b.kind === 'plaza').flatMap(({ kerb: k }) => [[k.x0 + CORNER, k.z0 + CORNER], [k.x1 - CORNER, k.z0 + CORNER], [k.x0 + CORNER, k.z1 - CORNER], [k.x1 - CORNER, k.z1 - CORNER]].map(([x, z]) => ({ x, z })));

/** How far a point is from a box (negative inside). `hit` points from the point into the open, away from the box. */
export function pointBox(px: number, pz: number, b: Box): number {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = px - b.x, dz = pz - b.z, u = dx * c - dz * s, w = dx * s + dz * c;
  const qu = Math.abs(u) - b.halfW, qw = Math.abs(w) - b.halfL, su = u < 0 ? -1 : 1, sw = w < 0 ? -1 : 1;
  let d: number, nu = 0, nw = 0;
  if (qu > 0 && qw > 0) { d = Math.hypot(qu, qw); nu = (su * qu) / d; nw = (sw * qw) / d; } else if (qu > qw) { d = qu; nu = su; } else { d = qw; nw = sw; }
  hit.nx = nu * c + nw * s; hit.nz = -nu * s + nw * c; return d;
}

/** How far a box is from the nearest kerb: exact, corners against straight kerbs and flanks against round ones. */
export function boxKerb(b: Box): number {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw); let best = Infinity, nx = 0, nz = 0, x = 0, z = 0;
  for (let i = 0; i < 4; i++) {
    const u = i & 1 ? b.halfW : -b.halfW, w = i & 2 ? b.halfL : -b.halfL, px = b.x + u * c + w * s, pz = b.z - u * s + w * c, d = kerb(px, pz);
    if (d < best) { best = d; nx = hit.nx; nz = hit.nz; x = px; z = pz; }
  }
  const reach = b.halfL + b.halfW + CORNER + 1;
  for (const p of ROUND) {
    if (Math.abs(p.x - b.x) > reach || Math.abs(p.z - b.z) > reach) continue;
    const d = pointBox(p.x, p.z, b) - CORNER;
    if (d < best) { best = d; nx = -hit.nx; nz = -hit.nz; x = p.x + nx * CORNER; z = p.z + nz * CORNER; }
  }
  hit.nx = nx; hit.nz = nz; hit.x = x; hit.z = z; return best;
}

/** Space between two boxes along the widest gap (negative: how deep they overlap). `hit` points from b towards a. */
export function apart(a: Box, b: Box): number {
  const ca = Math.cos(a.yaw), sa = Math.sin(a.yaw), cb = Math.cos(b.yaw), sb = Math.sin(b.yaw), dx = a.x - b.x, dz = a.z - b.z;
  const cc = Math.abs(ca * cb + sa * sb), ss = Math.abs(sa * cb - ca * sb); let best = -Infinity;
  // Across and along of a, then of b.
  let p = dx * ca - dz * sa, d = Math.abs(p) - a.halfW - b.halfW * cc - b.halfL * ss; if (d > best) { best = d; const k = p < 0 ? -1 : 1; hit.nx = ca * k; hit.nz = -sa * k; }
  p = dx * sa + dz * ca; d = Math.abs(p) - a.halfL - b.halfL * cc - b.halfW * ss; if (d > best) { best = d; const k = p < 0 ? -1 : 1; hit.nx = sa * k; hit.nz = ca * k; }
  p = dx * cb - dz * sb; d = Math.abs(p) - b.halfW - a.halfW * cc - a.halfL * ss; if (d > best + 1e-9) { best = d; const k = p < 0 ? -1 : 1; hit.nx = cb * k; hit.nz = -sb * k; }
  p = dx * sb + dz * cb; d = Math.abs(p) - b.halfL - a.halfL * cc - a.halfW * ss; if (d > best + 1e-9) { best = d; const k = p < 0 ? -1 : 1; hit.nx = sb * k; hit.nz = cb * k; }
  return best;
}
