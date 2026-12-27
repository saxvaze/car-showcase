import * as THREE from 'three/webgpu';
import type { Volume } from '../core/bounce';
import type { Bounce } from '../core/types';
import { BOUNDS, KERB, LOTS, PROMENADE, kerbAt } from './plan';

/** Where bounced light is stored: every 4 m up to the fifth floor or so, and coarsely up to the roofs. */
export const VOLUMES: Volume[] = [
  { center: [8, 20, 0], size: [416, 40, 528], step: [4, 4], voxel: 2, priority: 2, rays: 160, bounces: 3 },
  { center: [0, 120, 0], size: [512, 240, 608], step: [16, 16], voxel: 4, priority: 1, rays: 128, bounces: 2 },
];

const TAR = new THREE.Color(0.05, 0.05, 0.055), STONE = new THREE.Color(0.24, 0.23, 0.21), WALL = new THREE.Color(0.3, 0.26, 0.22);

/** The ground and the lower walls in pieces, for the lamps to shine on. */
export function tiles() {
  const out: { x: number; y: number; z: number; w: number; h: number; d: number; n: [number, number, number]; albedo: THREE.Color }[] = [], s = 3;
  for (let x = BOUNDS.x0 - 4.5; x < BOUNDS.x1 + PROMENADE; x += s) for (let z = BOUNDS.z0 - 3; z < BOUNDS.z1 + 3; z += s) { const k = kerbAt(x, z).d; if (k < -6 && x < BOUNDS.x1) continue; out.push({ x, y: -0.9, z, w: s, h: 2, d: s, n: [0, 1, 0], albedo: k > 0 ? TAR : STONE }); }
  for (const l of LOTS) for (const f of l.faces) {
    const ns = f === 'n' || f === 's', sign = f === 's' || f === 'e' ? 1 : -1, len = ns ? l.w : l.d, n = Math.max(1, Math.round(len / 4)), step = len / n;
    for (let i = 0; i < n; i++) for (let y = 2; y < Math.min(l.h, 26); y += 4) { const a = -len / 2 + (i + 0.5) * step, wall = (ns ? l.d : l.w) / 2 * sign; out.push({ x: l.x + (ns ? a : wall), y, z: l.z + (ns ? wall : a), w: ns ? step : 1.6, h: 4, d: ns ? 1.6 : step, n: ns ? [0, 0, sign] : [sign, 0, 0], albedo: WALL }); }
  }
  return out;
}

/** The ground itself, so that light has something to land on. */
export const GROUND: Bounce[] = [{ x: 0, y: -1 + KERB / 2, z: 0, w: 700, h: 2, d: 800, color: TAR }];
