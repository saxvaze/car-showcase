import * as THREE from 'three/webgpu';
import type { CarModel, CarState, Kit } from '../core/types';
import { PLATE } from './atlas';
import { painted } from './body';
import { interior } from './cabin';
import { frontEnd, HEADLAMPS } from './front';
import { Shape, type V3 } from './geo';
import { materials } from './materials';
import { panes } from './panes';
import { BULLETS, rearEnd } from './rear';
import { AXLE, SIZE, windscreen } from './shape';
import { details, mouldings, wipers } from './trim';
import { underneath } from './under';
import { wheel } from './wheels';

const NAMES = ['paint', 'chrome', 'dark', 'hide', 'glass', 'lamps', 'decal', 'tyre', 'cover'] as const;
type Name = (typeof NAMES)[number];
let cache: Record<Name, THREE.BufferGeometry> | null = null;

/** Built once and shared: the garage and the city show the same car. */
export function geometries(): Record<Name, THREE.BufferGeometry> {
  if (cache) return cache;
  const paint = new Shape(), chrome = new Shape(), dark = new Shape(), hide = new Shape(), glass = new Shape(), lamps = new Shape(), decal = new Shape();
  const { arch } = painted(paint);
  underneath(dark, paint, arch); chrome.both(() => mouldings(chrome, arch)); details(chrome, dark); wipers(chrome, dark, windscreen);
  frontEnd(chrome, dark, lamps); rearEnd(chrome, dark, lamps, paint); interior(hide, dark, chrome, decal); panes(glass);
  const plate = (y: number, z: number, w: number, h: number, back: boolean) => decal.skin([1, 0].map((b) => [0, 1].map((a): V3 => [(back ? 1 : -1) * (a - 0.5) * w, y + (b - 0.5) * h, z])), { uv: (i, j) => [PLATE[0] + (PLATE[2] - PLATE[0]) * j, PLATE[1] + (PLATE[3] - PLATE[1]) * (1 - i)] });
  plate(0.318, -2.6055, 0.304, 0.152, false); plate(0.383, 3.1225, 0.304, 0.152, true);
  const w = wheel();
  cache = { paint: paint.geometry(), chrome: chrome.geometry(), dark: dark.geometry(), hide: hide.geometry(), glass: glass.geometry(), lamps: lamps.geometry(), decal: decal.geometry(), tyre: w.rubber.geometry(), cover: w.bright.geometry() };
  return cache;
}

export async function buildCar(kit: Kit): Promise<CarModel> {
  const g = geometries(), m = materials(kit), root = new THREE.Group(), body = new THREE.Group(); root.name = 'cadillac-59'; root.add(body);
  const put = (name: Name, material: THREE.Material, parent: THREE.Object3D, shadow = true) => { const mesh = new THREE.Mesh(g[name], material); mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  put('paint', m.paint, body); put('chrome', m.chrome, body); put('dark', m.dark, body); put('hide', m.hide, body); put('lamps', m.lamps, body, false); put('decal', m.decal, body, false);
  const glass = put('glass', m.glass, body, false); glass.receiveShadow = false; glass.renderOrder = 4;

  // Each wheel: a knee that steers, inside it the part that turns. The left ones are the same part, facing the other way.
  const wheels = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([side, end]) => {
    const knee = new THREE.Group(), hub = new THREE.Group(), face = new THREE.Group(); knee.position.set((side * SIZE.track) / 2, SIZE.wheelRadius, end * AXLE); if (side < 0) face.rotation.y = Math.PI; hub.add(face); knee.add(hub); root.add(knee);
    put('tyre', m.rubber, face); put('cover', m.chrome, face); return { knee, hub, side, front: end < 0 };
  });
  m.setPaint('ruby'); m.setLights({ head: false, brake: false, reverse: false, left: false, right: false });

  const at = (p: V3, side: number) => new THREE.Vector3(p[0] * side, p[1], p[2]);
  return {
    root, size: { ...SIZE },
    pose(s: CarState) {
      // The body leans about its roll centre, a little above the road; the wheels stay where they are.
      body.rotation.set(s.pitch, 0, -s.roll, 'YXZ'); body.position.set(-Math.sin(s.roll) * 0.18, s.heave, 0);
      for (const w of wheels) {
        // Front wheels: the inner one turns further, and both lean into the turn like a car of its time.
        const inner = w.side * s.steer < 0 ? 1.09 : 0.93; w.knee.rotation.set(0, w.front ? s.steer * inner : 0, 0); w.hub.rotation.x = -s.spin;
      }
    },
    setLights: m.setLights, setPaint: m.setPaint,
    anchors: {
      headlamps: [-1, 1].flatMap((k) => HEADLAMPS.map((p) => at([p[0], p[1], p[2] - 0.04], k))),
      taillamps: [-1, 1].flatMap((k) => [at([(BULLETS[0][0] + BULLETS[1][0]) / 2, BULLETS[0][1], 3.12], k), at([0.838, 0.545, 3.16], k)]),
      exhausts: [-1, 1].map((k) => at([0.46, 0.24, 2.98], k)),
      eye: new THREE.Vector3(-0.43, 1.12, 0.28), bonnet: new THREE.Vector3(0, 1.12, -1.0),
    },
  };
}
