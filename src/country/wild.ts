import * as THREE from 'three/webgpu';
import { clamp, rng, smooth } from '../core/math';
import type { Kit, Part, Quality } from '../core/types';
import { type Scene, share } from './course';
import { Crowd, type Kind, Spots } from './crowd';
import { farLevel, type Green, plantMaterial } from './foliage';
import { leafy, pine } from './grow';
import { cold, lakeAt, type Land, NORTH, ROAD_MAP, SIZE, wave, WEST } from './heights';
import { boulder, rockMaterial, rockShadow } from './rocks';
import { plantSheet } from './sheet';
import { plot } from './sites';
import type { Ground } from './terrain';

const SPRUCE: Green = { a: [0.62, 0.78, 0.8], b: [1.25, 1.1, 0.9], bark: ['#3c3129', '#857767'], through: 0.35, give: 1.1 }, BEECH: Green = { a: [0.9, 1.05, 0.8], b: [1.7, 1.35, 0.8], bark: ['#4a443c', '#a39c8f'], through: 0.95, give: 1.5 }, SHRUB: Green = { a: [0.7, 0.72, 0.7], b: [1.35, 0.85, 0.8], bark: ['#3e3026', '#6f5d4b'], through: 0.75, give: 0.35 };

/** Everything that stands in the open country: spruces, trees with leaves, shrubs and boulders, set out by rules and always the same way. */
export function createWild({ renderer, camera }: Kit & { camera: THREE.PerspectiveCamera }, land: Land, ground: Ground, quality: Quality): Part & { crowds: Crowd[] } {
  const sheet = plantSheet(), bark = ground.sheets.patch, r = rng(4711), reach = { low: 0.6, medium: 0.8, high: 1, ultra: 1.3 }[quality], spots: Record<string, Spots> = {}, into = (k: string) => (spots[k] ??= new Spots());
  const PINES = 3, TREES = 3, SHRUBS = 2, ROCKS = 3;
  /** What part of the road a place belongs to, and how far it is from it. */
  const look = (x: number, z: number) => { const n = ROAD_MAP.n, i = clamp(Math.floor(((x - WEST) / SIZE) * n), 0, n - 1), j = clamp(Math.floor(((z - NORTH) / SIZE) * n), 0, n - 1), s = ROAD_MAP.s[j * n + i], off = ROAD_MAP.off[j * n + i], near = 1 - smooth(260, 620, off); return { off, is: (id: Scene) => near * share(id, s) }; };
  const plant = (kind: string, n: number, x: number, z: number, k: number, sink: number) => into(`${kind}${r.int(0, n - 1)}`).add(x, land.y(x, z) - sink * k, z, k, r() * 6.283, r(), r(), 0);
  // Close to the road every few metres are looked at, far away only every thirty.
  const sow = (step: number, from: number, to: number) => {
    for (let gz = NORTH + 300; gz < NORTH + SIZE - 300; gz += step) for (let gx = WEST + 300; gx < WEST + SIZE - 300; gx += step) {
      const x = gx + r() * step, z = gz + r() * step, { off, is } = look(x, z); if (off < from || off >= to) continue; const a = r(), pick = r(); if (!land.open(x, z, 8.5)) { if (!land.open(x, z, 5.4) || lakeAt(x, z) < 1.12) continue; }
      const shore = lakeAt(x, z); if (shore < 1.05) continue; const y = land.y(x, z), steep = land.steep(x, z, 3), area = (step * step) / 49, grove = wave(x / 95, z / 95) * 0.6 + wave(x / 37 + 9, z / 37) * 0.4, room = Math.min(land.away(x, z), 200), plots = plot(x, z), mild = 1 - cold(x, z), tree = room > 9.5 && plots > 4 && steep < 0.75 && y > 1.5;
      const pines = is('pines'), leaves = is('leaves'), pass = is('pass'), lake = is('lake'), valley = is('valley'), far = smooth(240, 520, off), high = 1 - smooth(260, 420, y);
      const wood = Math.min(0.62, pines * (0.4 + 0.5 * smooth(-0.5, 0.3, grove)) + leaves * 0.12 * smooth(0.2, 0.6, grove) + pass * 0.035 * smooth(-0.1, 0.4, grove) + lake * 0.05 * smooth(0.15, 0.5, grove) + valley * 0.03 * smooth(0.35, 0.6, grove) + far * high * (0.3 * smooth(0.02, 0.3, grove + mild * 0.14)));
      const green = Math.min(0.5, leaves * (0.3 * smooth(-0.12, 0.25, grove) + 0.035) + pines * 0.05 + far * mild * high * 0.16 * smooth(0.1, 0.3, wave(x / 120 + 40, z / 120)));
      const shrub = (valley * (0.05 + 0.16 * smooth(0, 0.5, grove)) + lake * 0.09 + pass * 0.09 * smooth(-0.3, 0.3, grove) + leaves * 0.1 + pines * 0.14) * (1 - far), stone = (valley * (0.035 + 0.13 * smooth(0.25, 0.6, wave(x / 60 + 5, z / 60))) + pass * 0.15 + lake * 0.075 + pines * 0.03 + leaves * 0.02) * (1 - far) * (1 + steep * 1.5);
      const many = step > 20 ? 1 : area; if (a < wood * many) { if (tree) plant('pine', PINES, x, z, (pass > 0.4 ? 0.62 : 1) * r.range(0.62, 1.25), 0); } else if (a < (wood + green) * many) { if (tree && room > 11) plant('tree', TREES, x, z, r.range(0.68, 1.3), 0); }
      else if (step < 20 && plots > 1) { const b = pick / many; if (b < shrub) { if (room > 6.4 && y > 1) plant('shrub', SHRUBS, x, z, r.range(0.5, 1.35), 0.02); } else if (b < shrub + stone && room > 6.2) { const k = Math.pow(r(), 3) * (room > 14 ? 2.6 : 1.1) + 0.28; plant('rock', ROCKS, x, z, k, 0.1); for (let i = r.int(0, 3); i > 0; i--) { const q = r() * 6.283, d = k * r.range(0.9, 2.2), px = x + Math.cos(q) * d, pz = z + Math.sin(q) * d; if (land.away(px, pz) > 6) plant('rock', ROCKS, px, pz, k * r.range(0.15, 0.45), 0.1); } } }
    }
  };
  sow(7, 0, 380); sow(30, 380, 1e9);

  const object = new THREE.Group(), crowds: Crowd[] = []; object.name = 'wild';
  const add = (kind: Kind) => { const s = spots[kind.name]; if (!s?.count) return; const c = new Crowd(kind, s, camera, reach); crowds.push(c); object.add(c.object); };
  const plants = (name: string, near: THREE.BufferGeometry, mid: THREE.BufferGeometry, g: Green, at: [number, number, number], shade: number) => {
    const live = mats.get(g) ?? mats.set(g, [plantMaterial(sheet, bark, g), plantMaterial(sheet, bark, g, true)]).get(g)!, far = farLevel(renderer, near, sheet, bark, g); near.computeBoundingSphere(); const b = near.boundingSphere!;
    add({ name, levels: [{ geometry: near, material: live[0], until: at[0] }, { geometry: mid, material: live[0], until: at[1] }, { ...far, until: at[2] }], hull: mid, hullMaterial: live[1], shade, radius: b.radius * 1.05, middle: b.center.y });
  }, mats = new Map<Green, [THREE.Material, THREE.Material]>();
  [{ tall: 15, wide: 0.2, bare: 0.13, droop: 0.3, gaps: 0.05 }, { tall: 18, wide: 0.15, bare: 0.24, droop: 0.42, gaps: 0.12 }, { tall: 11, wide: 0.25, bare: 0.06, droop: 0.2, gaps: 0.03 }].forEach((h, i) => plants(`pine${i}`, pine(70 + i, h, 1), pine(70 + i, h, 0), SPRUCE, [30, 130, 5000], 210));
  [{ tall: 11, trunk: 0.5, open: 0.85, slim: 0.05 }, { tall: 13.5, trunk: 0.5, open: 0.6, slim: 0.3 }, { tall: 9, trunk: 0.5, open: 1.0, slim: 0 }].forEach((h, i) => plants(`tree${i}`, leafy(90 + i * 7, h, 1), leafy(90 + i * 7, h, 0), BEECH, [30, 120, 5000], 210));
  [{ tall: 1.5, trunk: 0, open: 0.9, slim: 0.1, small: true }, { tall: 1.9, trunk: 0, open: 0.7, slim: 0.2, small: true }].forEach((h, i) => plants(`shrub${i}`, leafy(130 + i * 7, h, 1), leafy(130 + i * 7, h, 0), SHRUB, [16, 60, 420], 62));
  const stone = rockMaterial(ground), dark = rockShadow(); for (let i = 0; i < ROCKS; i++) { const near = boulder(50 + i, 6), low = boulder(50 + i, 2); add({ name: `rock${i}`, levels: [{ geometry: near, material: stone, until: 30 }, { geometry: low, material: stone, until: 420 }], hull: low, hullMaterial: dark, shade: 120, radius: 1.1, middle: 0.2 }); }
  return { object, crowds, update: (f) => { for (const c of crowds) c.update(f); } };
}
