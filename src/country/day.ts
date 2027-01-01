import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../core/bake';
import { DaySky, type DayLook } from '../core/daysky';
import type { Engine } from '../core/engine';
import type { Look } from '../core/types';
import { World } from '../core/world';
import { Land } from './heights';
import { Sun } from './sun';
import { lightMaps, type Maps, onMap } from './terrain';
const { texture } = TSL as any;

/** A clear afternoon: the sun stands in the south-west, a third of the way up. */
export const SUN = new THREE.Vector3(-0.66, 0.6, 0.46).normalize();
export const SKY: DayLook = { sun: SUN, sunColor: '#ffeedb', zenith: '#2a5fb4', horizon: '#a5c8e8', cover: 0.46, air: '#86acd6', haze: 0.00015 };
export const DAY: Look = {
  exposure: 1, bloom: { strength: 0.16, radius: 0.6, threshold: 1.5 }, saturation: 1.1, contrast: 1.1, shadows: '#01030a', lights: '#050301',
  vignette: 0.26, grain: 0.012, motionBlur: 0.75, fringe: 0.0007, focus: { at: 12, range: 40, size: 0 },
};

export interface Outdoors { world: World; land: Land; maps: Maps; sun: Sun; sky: DaySky }
/** The bare country: land, sun, sky and air, before anything grows or stands on it. */
export async function createOutdoors(engine: Engine, tell: (what: string) => void = () => {}): Promise<Outdoors> {
  let sky!: DaySky; const world = new World(engine, { look: structuredClone(DAY), heroes: 0, sky: (r, scene) => (sky = new DaySky(r, scene, SKY)) }); world.camera.near = 0.25; world.camera.far = 9000; world.camera.updateProjectionMatrix();
  tell('clouds'); await sky.paint(); tell('land'); const land = await Land.make(engine.renderer); tell('light'); const maps = lightMaps(engine.renderer, land, SUN), mask = (p: N) => texture(maps.light, onMap(p)).level(0).z;
  const sun = new Sun(world.scene, SUN, engine.quality, { color: '#fff0dc', power: 5.2, sky: '#8fb6ee', ground: '#8a7a55', soft: 1.75 }, mask); world.probe.gain.value = 0.62; world.probe.filter.value = 1; (world.probe.half.value as THREE.Vector3).set(400, 300, 400); return { world, land, maps, sun, sky };
}
