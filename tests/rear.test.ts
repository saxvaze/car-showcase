import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { cadillac59 } from '../src/car/cadillac-59';
import { cobra427 } from '../src/car/cobra-427';
import { facing, pane } from '../src/car/dash';
import { createGround } from '../src/city/street/ground';
import { Mirror } from '../src/core/mirror';
import { Rear } from '../src/core/rear';
import { LAYER } from '../src/core/types';

/** The inside mirror, checked against the law of reflection: what the picture shows at a spot of the glass is what a ray from the eye finds there. */
const open = (design: typeof cadillac59, yaw = 0) => {
  const rear = new Rear({ coordinateSystem: THREE.WebGPUCoordinateSystem } as THREE.WebGPURenderer), car = new THREE.Group(), glass = new THREE.Mesh(pane(design.mirror)), { eye } = design.anchors, lens = new THREE.PerspectiveCamera(58, 16 / 9, 0.12, 900);
  glass.applyMatrix4(facing(design.mirror, [eye.x, eye.y, eye.z])); car.add(glass); car.position.set(40, 0, -25); car.rotation.y = yaw; car.updateMatrixWorld(true); lens.position.copy(eye).applyMatrix4(car.matrixWorld); rear.watch(glass); rear.aim(lens);
  /** Where on the glass (0..1, from the lower left as the driver sees it) the picture puts a point of the car's own space. */
  const shown = (p: THREE.Vector3) => { const q = p.clone().applyMatrix4(car.matrixWorld).project(rear.camera); return { u: 1 - (q.x + 1) / 2, v: (q.y + 1) / 2, in: Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && q.z > 0 && q.z < 1 }; };
  return { rear, car, glass, lens, shown };
};
const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe.each([['Cadillac', cadillac59], ['Cobra', cobra427]] as const)('the inside mirror of the %s', (_, design) => {
  it('shows the road behind the car, and nothing of the road ahead', () => {
    for (const yaw of [0, 1.1, -2.4]) { const { rear, car, shown } = open(design as typeof cadillac59, yaw); expect(shown(point(0, 0.8, 25)).in).toBe(true); expect(shown(point(0, 0, 40)).in).toBe(true); expect(shown(point(0, 0.8, -25)).in).toBe(false);
      const ball = new THREE.Sphere(point(0, 0.8, 30).applyMatrix4(car.matrixWorld), 1); expect(rear.seen.intersectsSphere(ball)).toBe(true); ball.center.copy(point(0, 0.8, -30).applyMatrix4(car.matrixWorld)); expect(rear.seen.intersectsSphere(ball)).toBe(false); }
  });
  it('keeps the sides as a mirror does: who comes up on the left is on the left in it, and the sky is above the road', () => {
    const { shown } = open(design as typeof cadillac59); expect(shown(point(-3, 0.8, 30)).u).toBeLessThan(shown(point(3, 0.8, 30)).u - 0.1); expect(shown(point(0, 3, 30)).v).toBeGreaterThan(shown(point(0, 0, 30)).v + 0.1);
  });
  it('obeys the law of reflection, but for the slight bend of the glass', () => {
    const { shown, glass, lens, car } = open(design as typeof cadillac59, 0.7), n = new THREE.Vector3().setFromMatrixColumn(glass.matrixWorld, 2), at = new THREE.Vector3().setFromMatrixPosition(glass.matrixWorld), box = glass.geometry.boundingBox!;
    for (const p of [point(-2, 0.5, 20), point(1, 1.4, 60), point(0.4, 0.2, 12)]) {
      // A ray from the eye to the glass, thrown back there, has to pass the point.
      const w = p.clone().applyMatrix4(car.matrixWorld), s = shown(p), bent = 1.3, hit = glass.localToWorld(new THREE.Vector3((s.u - 0.5) * bent * 2 * box.max.x, (s.v - 0.5) * bent * 2 * box.max.y, 0)), ray = hit.clone().sub(lens.position).normalize().reflect(n); expect(new THREE.Ray(hit, ray).distanceToPoint(w)).toBeLessThan(0.02);
    }
    expect(at.distanceTo(lens.position)).toBeGreaterThan(0.4);
  });
  it('moves with the head', () => { const { rear, lens, shown } = open(design as typeof cadillac59), was = shown(point(0, 0.8, 25)).u; lens.position.x += 0.06; rear.aim(lens); expect(Math.abs(shown(point(0, 0.8, 25)).u - was)).toBeGreaterThan(0.05); });
});

describe('the wet street in it', () => {
  it('is on the layer the inside mirror sees, and never in the picture the street itself reflects', () => {
    // The iron covers in the road are drawn on a canvas; here it stays empty.
    const pen: any = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' || k === 'createImageData' ? (...a: number[]) => { const [w, h] = a.slice(-2); return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; } : () => pen), set: () => true }); vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
    const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1), maps = new Proxy({}, { get: () => blank }), ground = createGround({ mirror: { at: () => (THREE as any).TSL.vec3(0) }, probe: { env: () => (THREE as any).TSL.vec3(0) } } as never, maps as never), eye = new THREE.PerspectiveCamera(); vi.unstubAllGlobals();
    const { camera } = new Rear({ coordinateSystem: THREE.WebGPUCoordinateSystem } as THREE.WebGPURenderer), mirror = new Mirror(new THREE.Scene(), 0, 0.5); mirror.see(camera, true); mirror.see(eye); const under = (c: THREE.Camera) => (mirror as any).node.reflector.getVirtualCamera(c) as THREE.Camera;
    for (const name of ['road', 'pavement', 'square', 'promenade']) { const o = ground.getObjectByName(name)!; expect(o.layers.test(camera.layers), name).toBe(true); for (const c of [camera, eye]) expect(o.layers.test(under(c).layers), name).toBe(false); }
    // The traffic tells the two apart by this.
    expect(under(camera).layers.isEnabled(LAYER.BACK)).toBe(true); expect(under(eye).layers.isEnabled(LAYER.BACK)).toBe(false);
  });
});

describe('what it costs', () => {
  it('draws nothing while nobody looks, every other frame while somebody does, and leaves the renderer as it was', () => {
    const drawn: THREE.Camera[] = [], renderer = { coordinateSystem: THREE.WebGPUCoordinateSystem, toneMapping: THREE.ACESFilmicToneMapping, target: null as unknown, getRenderTarget() { return this.target; }, setRenderTarget(t: unknown) { this.target = t; }, getDrawingBufferSize: (v: THREE.Vector2) => v.set(1600, 900), render(_: unknown, c: THREE.Camera) { drawn.push(c); expect(this.toneMapping).toBe(THREE.NoToneMapping); expect(mirror.scale).toBeCloseTo(0.2); } };
    const mirror = { scale: 0.5, see() {} }, rear = new Rear(renderer as never), scene = new THREE.Scene(); for (let i = 0; i < 6; i++) rear.render(scene, mirror as never); expect(drawn).toHaveLength(0); expect(rear.on).toBe(false);
    rear.watch(new THREE.Mesh(pane(cadillac59.mirror))); for (let i = 0; i < 6; i++) rear.render(scene, mirror as never); expect(drawn).toHaveLength(3); expect(mirror.scale).toBe(0.5); expect(renderer.target).toBe(null); expect(renderer.toneMapping).toBe(THREE.ACESFilmicToneMapping);
    expect(drawn[0].layers.isEnabled(LAYER.FINE)).toBe(false); expect(drawn[0].layers.isEnabled(LAYER.REAR)).toBe(true); rear.watch(null); rear.render(scene, mirror as never); expect(drawn).toHaveLength(3);
  });
});
