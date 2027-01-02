import * as THREE from 'three/webgpu';
import type { Design, Parts } from '../assemble';
import { Shape, type V3 } from '../geo';
import type { Recipe } from '../materials';
import { art } from './art';
import { painted } from './body';
import { EYE, GAUGES, HELM, helm, interior, MIRROR, SEAT } from './cabin';
import { exhaust, fittings, HEAD, lights, PIPE, plates, REAR } from './details';
import { onTop, SIZE } from './shape';
import { wheel } from './wheels';

function parts(): Parts {
  const paint = new Shape(), chrome = new Shape(), dark = new Shape(), hide = new Shape(), glass = new Shape(), lamps = new Shape(), decal = new Shape(), steering = new Shape(), w = wheel(); helm(steering);
  painted(paint, chrome, dark, hide); lights(lamps, chrome, paint); exhaust(chrome, dark); fittings(chrome, dark, glass, decal); plates(chrome, dark, lamps, decal); interior(hide, dark, chrome, decal);
  return { paint: paint.geometry(), chrome: chrome.geometry(), dark: dark.geometry(), hide: hide.geometry(), glass: glass.geometry(), lamps: lamps.geometry(), decal: decal.geometry(), helm: steering.geometry(), tyre: w.rubber.geometry(), cover: w.bright.geometry() };
}

/** The first colour is the body, the second the pair of stripes. */
const PAINTS: Recipe[] = [
  { id: 'blue', name: 'Racing Blue & White', swatch: '#1746a8', face: '#1457d8', edge: '#0a2672', flake: '#8fc0ff', metal: 0.7, rough: 0.235, second: '#e9e9e4' },
  { id: 'red', name: 'Signal Red & White', swatch: '#b30d12', face: '#d4060c', edge: '#6a0205', flake: '#ff7a60', metal: 0.45, rough: 0.235, second: '#e9e9e4' },
  { id: 'silver', name: 'Silver & Ivory', swatch: '#9aa0a8', face: '#b4bac2', edge: '#4c525c', flake: '#ffffff', metal: 0.94, rough: 0.25, second: '#e3dcc4' },
  { id: 'black', name: 'Black & Gold', swatch: '#0b0b0d', face: '#0b0b0d', edge: '#050506', flake: '#8b93a3', metal: 0.4, rough: 0.25, second: '#d9920f' },
  { id: 'green', name: 'Racing Green & White', swatch: '#0b3d25', face: '#08562f', edge: '#02150b', flake: '#8dffc9', metal: 0.85, rough: 0.235, second: '#e9e9e4' },
];
const both = (p: V3) => [-1, 1].map((k) => new THREE.Vector3(p[0] * k, p[1], p[2]));

/** Figures: Wikipedia ("AC Cobra"), Conceptcarz and Dimensions.com, December 2026. Sources differ on the power (410 to 485 hp); 425 is the one given for the 427 as sold for the road. */
export const cobra427: Design = {
  id: 'cobra-427', name: 'Cobra 427', year: 1965, category: 'american-classics', line: 'A small English roadster with seven litres of Ford in it.\nThe pipes run past the doors, so mind your legs.',
  facts: [{ label: 'Engine', value: '427 cu in V8' }, { label: 'Power', value: '425 hp' }, { label: 'Length', value: '3.96 m' }, { label: 'Weight', value: '1.07 t' }],
  size: SIZE, paints: PAINTS, hide: [0.02, 0.0185, 0.0175], art, parts, rear: 1.2, helm: HELM, gauges: GAUGES, mirror: MIRROR, seat: SEAT,
  nature: { tape: 'cobra', pull: 1.45, brake: 1.15, top: 140 / 3.6, grip: 9, soft: 0.38, idle: 640, full: 4300, loud: 1.3, gears: [15.5, 22.3, 31.6, 43], shift: { time: 0.3, cut: 1, hard: 1 } },
  views: { labels: { fins: 'Rear' }, shots: { whole: { to: [0.05, 0.24, 0], far: 6.3 }, front: { to: [0, 0.45, -1.4], far: 4.3 }, fins: { to: [-0.15, 0.55, 1.5], up: 9, far: 4 }, wheel: { to: [-0.8, 0.33, -1.0], far: 2.5 }, cabin: { to: [-0.1, 0.78, 0.3] } } },
  // The city puts the red light a little behind these points. Here that has to be close to the tail, or it floods the white stripes.
  anchors: { headlamps: both([HEAD[0], HEAD[1], HEAD[2] - 0.04]), taillamps: both([REAR.p[0], REAR.p[1], REAR.p[2] - 0.18]), exhausts: both([PIPE[0], PIPE[1], PIPE[2] + 0.02]), eye: new THREE.Vector3(...EYE), bonnet: new THREE.Vector3(0, onTop(0.004, -0.62).p[1] + 0.21, -0.62) },
};
