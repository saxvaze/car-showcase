import * as THREE from 'three/webgpu';
import type { CarModel } from '../../core/types';
import type { Parts } from '../assemble';
import { PLATE } from './atlas';
import { painted } from './body';
import { EYE, helm, interior } from './cabin';
import { frontEnd, HEADLAMPS } from './front';
import { Shape, type V3 } from '../geo';
import { panes } from './panes';
import { BULLETS, rearEnd } from './rear';
import { windscreen } from './shape';
import { details, mouldings, wipers } from './trim';
import { underneath } from './under';
import { wheel } from './wheels';

export function parts(): Parts {
  const paint = new Shape(), chrome = new Shape(), dark = new Shape(), hide = new Shape(), glass = new Shape(), lamps = new Shape(), decal = new Shape(), steering = new Shape();
  const { arch } = painted(paint);
  underneath(dark, paint, arch); chrome.both(() => mouldings(chrome, arch)); details(chrome, dark); wipers(chrome, dark, windscreen);
  frontEnd(chrome, dark, lamps); rearEnd(chrome, dark, lamps, paint); interior(hide, dark, chrome, decal); panes(glass);
  const plate = (y: number, z: number, w: number, h: number, back: boolean) => decal.skin([1, 0].map((b) => [0, 1].map((a): V3 => [(back ? 1 : -1) * (a - 0.5) * w, y + (b - 0.5) * h, z])), { uv: (i, j) => [PLATE[0] + (PLATE[2] - PLATE[0]) * j, PLATE[1] + (PLATE[3] - PLATE[1]) * (1 - i)] });
  plate(0.318, -2.6055, 0.292, 0.146, false); plate(0.383, 3.1225, 0.272, 0.136, true);
  const w = wheel(); helm(steering);
  return { paint: paint.geometry(), chrome: chrome.geometry(), dark: dark.geometry(), hide: hide.geometry(), glass: glass.geometry(), lamps: lamps.geometry(), decal: decal.geometry(), helm: steering.geometry(), tyre: w.rubber.geometry(), cover: w.bright.geometry() };
}

export const ANCHORS: CarModel['anchors'] = (() => {
  const at = (p: V3, side: number) => new THREE.Vector3(p[0] * side, p[1], p[2]);
  return {
    headlamps: [-1, 1].flatMap((k) => HEADLAMPS.map((p) => at([p[0], p[1], p[2] - 0.04], k))),
    taillamps: [-1, 1].flatMap((k) => [at([(BULLETS[0][0] + BULLETS[1][0]) / 2, BULLETS[0][1], 3.12], k), at([0.838, 0.545, 3.16], k)]),
    exhausts: [-1, 1].map((k) => at([0.46, 0.24, 2.98], k)),
    eye: new THREE.Vector3(...EYE), bonnet: new THREE.Vector3(0, 1.12, -1.0),
  };
})();
