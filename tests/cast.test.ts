import { expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { hullOf, weld } from '../src/core/cast';
import { Lamps } from '../src/core/lamps';
import { LAYER } from '../src/core/types';

test('a shadow stand-in keeps the outline and drops what is smaller than the grain', () => {
  const post = new THREE.BoxGeometry(0.4, 3, 0.4), bolt = new THREE.BoxGeometry(0.004, 0.004, 0.004).translate(0.21, 1, 0), hull = hullOf([post, bolt], 0.025);
  hull.computeBoundingBox(); const { min, max } = hull.boundingBox!;
  expect(max.y - min.y).toBeCloseTo(3); expect(max.x - min.x).toBeGreaterThan(0.39); expect(hull.index!.count / 3).toBe(12); expect(hull.attributes.position.count).toBeLessThan(12);
});

test('corners in the same place become one', () => {
  const g = new THREE.BoxGeometry(1, 1, 1), h = weld(g.attributes.position.array, g.index!.array, 0.02); expect(h.pos.length / 3).toBe(8); expect(h.idx.length / 3).toBe(12);
});

test('shadow lamps see only what is meant to cast, and lamps that are moved are noticed', () => {
  const l = new Lamps(2, 64), lamp = l.add({ at: [1, 2, 3], color: '#fff', power: 5, reach: 9, cone: { to: [1, 0, 3], angle: 0.5 } }) as THREE.SpotLight, scene = new THREE.Scene(); scene.add(l.group); scene.updateMatrixWorld();
  for (const o of l.group.children as THREE.SpotLight[]) if (o.castShadow) expect(o.shadow.camera.layers.mask).toBe(1 << LAYER.CAST);
  expect(lamp.matrixWorld.elements[13]).toBe(2); expect(lamp.target.matrixWorld.elements[14]).toBe(3);
  lamp.position.y = 7; lamp.target.position.x = -4; scene.updateMatrixWorld(); expect(lamp.matrixWorld.elements[13]).toBe(7); expect(lamp.target.matrixWorld.elements[12]).toBe(-4);
});
