import * as THREE from 'three/webgpu';
import { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { LightProbeGridVoxelBaker } from 'three/addons/lighting/LightProbeGridVoxelBaker.js';
import type { Bounce, LampSpec } from './types';

export interface Volume { center: [number, number, number]; size: [number, number, number]; /** Metres between probes. */ step: [number, number]; voxel: number; priority: number; rays?: number; bounces?: number }

/** Square of how wide a lamp is, in metres: nearer than that its light grows no further. */
export const SIZE = 1.5;

/** Light a lamp throws on a point with this normal, before anything stands in the way. */
export function irradiance(l: LampSpec, x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
  const dx = l.at[0] - x, dy = l.at[1] - y, dz = l.at[2] - z, d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > l.reach * l.reach) return 0;
  const d = Math.sqrt(d2) + 1e-4, facing = (dx * nx + dy * ny + dz * nz) / d; if (facing <= 0) return 0;
  let e = (l.power * facing) / (d2 + SIZE) * Math.max(0, 1 - (d / l.reach) ** 4) ** 2;
  if (l.cone) { const tx = l.cone.to[0] - l.at[0], ty = l.cone.to[1] - l.at[1], tz = l.cone.to[2] - l.at[2], t = Math.hypot(tx, ty, tz), c = -(dx * tx + dy * ty + dz * tz) / (d * t), a = Math.cos(l.cone.angle), b = Math.cos(l.cone.angle * (1 - (l.cone.soft ?? 0.7))), s = Math.min(1, Math.max(0, (c - a) / (b - a || 1e-4))); e *= s * s * (3 - 2 * s); }
  return e;
}

/** Flat pieces of ground and wall that shine because lamps shine on them: what makes light bounce. */
export function litTiles(lamps: LampSpec[], tiles: { x: number; y: number; z: number; w: number; h: number; d: number; n: [number, number, number]; albedo: THREE.Color }[]): Bounce[] {
  const cell = 24, grid = new Map<string, LampSpec[]>();
  for (const l of lamps) for (let i = Math.floor((l.at[0] - l.reach) / cell); i <= Math.floor((l.at[0] + l.reach) / cell); i++) for (let j = Math.floor((l.at[2] - l.reach) / cell); j <= Math.floor((l.at[2] + l.reach) / cell); j++) { const k = i + ',' + j; let list = grid.get(k); if (!list) grid.set(k, (list = [])); list.push(l); }
  const out: Bounce[] = [], c = new THREE.Color(), colors = new Map(lamps.map((l) => [l, new THREE.Color(l.color)]));
  for (const t of tiles) {
    const near = grid.get(Math.floor(t.x / cell) + ',' + Math.floor(t.z / cell)); if (!near) continue;
    const sum = new THREE.Color(0, 0, 0);
    for (const l of near) { const e = irradiance(l, t.x + t.n[0] * 0.2, t.y + t.n[1] * 0.2, t.z + t.n[2] * 0.2, ...t.n) / Math.PI; if (e > 0) sum.add(c.copy(colors.get(l)!).multiplyScalar(e)); }
    sum.multiply(t.albedo); if (sum.r + sum.g + sum.b < 0.004) continue;
    out.push({ x: t.x, y: t.y, z: t.z, w: t.w, h: t.h, d: t.d, color: t.albedo, emissive: sum });
  }
  return out;
}

/**
 * Global illumination: a grid of probes over the place. Rays are traced through a block model of it, several bounces
 * deep, once while loading. After that every surface, walls and people alike, reads its soft light from the grid.
 */
export async function bakeBounce(renderer: THREE.WebGPURenderer, scene: THREE.Scene, boxes: Bounce[], volumes: Volume[], progress: (share: number) => void = () => {}): Promise<LightProbeGrid[]> {
  const grids: LightProbeGrid[] = [];
  for (const [i, v] of volumes.entries()) {
    const grid = new LightProbeGrid(...v.size, Math.round(v.size[0] / v.step[0]), Math.round(v.size[1] / v.step[1]), Math.round(v.size[2] / v.step[0]));
    grid.position.set(...v.center); (grid as unknown as { priority: number }).priority = v.priority; grid.updateMatrixWorld(true);
    const baker = new LightProbeGridVoxelBaker(grid, { voxelSize: v.voxel, rays: v.rays ?? 160, bounces: v.bounces ?? 3, layersPerFrame: 2 });
    baker.voxelizeBoxes(boxes as never); baker.updateProbeValidity(); baker.startBake(renderer, scene);
    const total = (grid.resolution.y / 2) * ((v.bounces ?? 3) + 1); let n = 0;
    while ((baker as unknown as { state: string }).state !== 'done') { baker.step(renderer); progress((i + Math.min(1, ++n / total)) / volumes.length); await new Promise((r) => setTimeout(r)); }
    baker.dispose(); scene.add(grid); grids.push(grid);
  }
  return grids;
}
