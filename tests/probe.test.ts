import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { Probe } from '../src/core/probe';

it('the reflections follow the car, whatever number of sides a frame it changes to', () => {
  const renderer = { coordinateSystem: THREE.WebGPUCoordinateSystem, toneMapping: 0, getRenderTarget: () => null, setRenderTarget() {}, render() {} } as unknown as THREE.WebGPURenderer;
  for (let first = 1; first <= 6; first++) for (let frames = 0; frames < 6; frames++) for (let then = 1; then <= 6; then++) {
    const probe = new Probe(renderer, new THREE.Scene(), 8, first), at = new THREE.Vector3();
    for (let i = 0; i < frames; i++) probe.update(at);
    probe.facesPerFrame = then; at.set(100, 1, 50); for (let i = 0; i < 6; i++) probe.update(at);
    expect(probe.origin.value.x, `${first} sides, then ${then} after ${frames} frames`).toBe(100);
  }
});
