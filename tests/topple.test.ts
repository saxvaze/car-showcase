import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { KERB } from '../src/city/plan';
import { FELLED, THINGS } from '../src/city/street/layout';
import { Topple, tip } from '../src/city/street/topple';

it('tips over its edge: the top ends up ahead and low', () => { const o = { a: 0, up: 0 }; tip(-0.1, 2, Math.PI / 2, o); expect(o.a).toBeCloseTo(2); expect(o.up).toBeCloseTo(0.1); tip(0, 1, 0, o); expect(o).toEqual({ a: 0, up: 1 }); });
it('lays a meter down the way it was hit, leaves its neighbour alone, and is then done', () => {
  // Two poles of two corners each, foot and top, in one mesh.
  const [a, b] = THINGS.filter((t) => t.kind === 'meter'), P = new Float32Array([a.x, KERB, a.z, a.x, KERB + 1.4, a.z, b.x, KERB, b.z, b.x, KERB + 1.4, b.z]), N = new Float32Array([1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0]), g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(P, 3)).setAttribute('normal', new THREE.BufferAttribute(N, 3)), mesh = new THREE.Mesh(g), other = [...P.slice(6)], top = new Topple();
  top.add(a, { from: 0, n: 2, mesh: () => mesh }); top.add(b, { from: 2, n: 2, mesh: () => mesh }); top.update(0.1); expect(P[4]).toBeCloseTo(KERB + 1.4);
  a.down = { x: 0.6, z: 0.8 }; FELLED.push(a); for (let i = 0; i < 40; i++) top.update(1 / 60);
  expect(P[4]).toBeGreaterThan(KERB - 0.001); expect(P[4]).toBeLessThan(KERB + 0.1); expect(Math.hypot(P[3] - P[0], P[5] - P[2])).toBeCloseTo(1.4, 3); expect((P[3] - P[0]) / 1.4).toBeCloseTo(0.6, 3); expect([N[3], N[4], N[5]].map((v) => +v.toFixed(3) + 0)).toEqual([0.6, 0, 0.8]);
  expect([...P.slice(6)]).toEqual(other); const at = g.attributes.position as THREE.BufferAttribute, v = at.version; top.update(0.1); expect(at.version).toBe(v); delete a.down;
});
