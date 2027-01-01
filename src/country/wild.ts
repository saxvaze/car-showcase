import * as THREE from 'three/webgpu';
import type { Kit, Part, Quality } from '../core/types';
import { Crowd, type Kind } from './crowd';
import { farLevel, type Green, plantMaterial } from './foliage';
import { leafy, pine } from './grow';
import type { Land } from './heights';
import { boulder, rockMaterial, rockShadow } from './rocks';
import { plantSheet } from './sheet';
import { ROCKS, rooted, sow } from './sow';
import type { Stand } from './stand';
import type { Ground } from './terrain';

const SPRUCE: Green = { a: [0.8, 0.9, 0.85], b: [1.4, 1.22, 0.95], bark: ['#3c3129', '#857767'], through: 0.6, give: 1.1 }, BEECH: Green = { a: [0.9, 1.05, 0.8], b: [1.7, 1.35, 0.8], bark: ['#4a443c', '#a39c8f'], through: 0.95, give: 1.5 }, SHRUB: Green = { a: [0.7, 0.72, 0.7], b: [1.35, 0.85, 0.8], bark: ['#3e3026', '#6f5d4b'], through: 0.75, give: 0.35 };

/** Everything that stands in the open country: spruces, trees with leaves, shrubs and boulders, set out by rules and always the same way. */
export function createWild({ renderer, camera }: Kit & { camera: THREE.PerspectiveCamera }, land: Land, ground: Ground, quality: Quality, stand: Stand): Part & { crowds: Crowd[] } {
  const sheet = plantSheet(), bark = ground.sheets.patch, reach = { low: 0.6, medium: 0.8, high: 1, ultra: 1.3 }[quality], spots = sow(land);
  const object = new THREE.Group(), crowds: Crowd[] = []; object.name = 'wild';
  const add = (kind: Kind) => { const s = spots[kind.name]; if (!s?.count) return; const c = new Crowd(kind, s, camera, reach); crowds.push(c); object.add(c.object); };
  const plants = (name: string, near: THREE.BufferGeometry, mid: THREE.BufferGeometry, g: Green, at: [number, number, number], shade: number) => {
    const live = mats.get(g) ?? mats.set(g, [plantMaterial(sheet, bark, g), plantMaterial(sheet, bark, g, true)]).get(g)!, far = farLevel(renderer, near, sheet, bark, g); near.computeBoundingSphere(); const b = near.boundingSphere!;
    add({ name, levels: [{ geometry: near, material: live[0], until: at[0] }, { geometry: mid, material: live[0], until: at[1] }, { ...far, until: at[2] }], hull: mid, hullMaterial: live[1], shade, radius: b.radius * 1.05, middle: b.center.y });
  }, mats = new Map<Green, [THREE.Material, THREE.Material]>();
  [{ tall: 15, wide: 0.2, bare: 0.13, droop: 0.3, gaps: 0.05 }, { tall: 18, wide: 0.15, bare: 0.24, droop: 0.42, gaps: 0.12 }, { tall: 11, wide: 0.25, bare: 0.06, droop: 0.2, gaps: 0.03 }].forEach((h, i) => plants(`pine${i}`, pine(70 + i, h, 1), pine(70 + i, h, 0), SPRUCE, [24, 110, 5000], 210));
  [{ tall: 11, trunk: 0.5, open: 0.85, slim: 0.05 }, { tall: 13.5, trunk: 0.5, open: 0.6, slim: 0.3 }, { tall: 9, trunk: 0.5, open: 1.0, slim: 0 }].forEach((h, i) => plants(`tree${i}`, leafy(90 + i * 7, h, 1), leafy(90 + i * 7, h, 0), BEECH, [30, 120, 5000], 210));
  [{ tall: 1.5, trunk: 0, open: 0.9, slim: 0.1, small: true }, { tall: 1.9, trunk: 0, open: 0.7, slim: 0.2, small: true }].forEach((h, i) => plants(`shrub${i}`, leafy(130 + i * 7, h, 1), leafy(130 + i * 7, h, 0), SHRUB, [16, 60, 420], 62));
  const stone = rockMaterial(ground), dark = rockShadow(); for (let i = 0; i < ROCKS; i++) { const near = boulder(50 + i, 6), low = boulder(50 + i, 2); add({ name: `rock${i}`, levels: [{ geometry: near, material: stone, until: 30 }, { geometry: low, material: stone, until: 420 }], hull: low, hullMaterial: dark, shade: 120, radius: 1.1, middle: 0.2 }); }
  // What has a trunk or is made of stone stops a car; a shrub is pressed flat.
  for (const c of crowds) { const { name } = c.kind, s = spots[name]; stand.posts.add(rooted(name, s)); if (name.startsWith('shrub')) stand.watch(name, (n) => c.press(n)); }
  return { object, crowds, update: (f) => { for (const c of crowds) c.update(f); } };
}
