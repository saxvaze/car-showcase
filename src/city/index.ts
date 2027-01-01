import type * as THREE from 'three/webgpu';
import { QUALITY, type Engine } from '../core/engine';
import type { CarEntry, CarLights, CarModel, Part } from '../core/types';
import { World } from '../core/world';
import { createTrail } from '../drive/trail';
import { Headlamps } from './headlamps';
import { GROUND, tiles, VOLUMES } from './light';
import { START } from './plan';

export interface City { world: World; car: CarModel; /** What is driving: its name, size and temper. */ entry: CarEntry; /** Puts another car on the road, or only another colour on this one. */ setCar(entry: CarEntry, paint: string): Promise<void>; lights: Headlamps; people: Part & { onFlash?: (at: THREE.Vector3) => void }; train: { z: number; on: boolean }; /** Puts cars that were shoved about back to their kerbs, for a cut. */ tidy(): void; /** Milliseconds each step of building took. */ took: Record<string, number> }

/** Builds the whole place, one part after another, so the loading screen can show true progress. */
export async function createCity(engine: Engine, entry: CarEntry, paint: string, tell: (share: number, label: string) => void): Promise<City> {
  const world = new World(engine), { kit } = world, breathe = () => new Promise((r) => setTimeout(r)), took: Record<string, number> = {}; let at = performance.now(), doing = 'Opening';
  const step = async (share: number, label: string) => { const now = performance.now(); took[doing] = Math.round(now - at); at = now; doing = label; tell(share, label); await breathe(); };
  world.frame.focus.set(START.x, 0, START.z);
  await step(0.02, 'Laying the streets');
  const [{ createStreet, train }, { createBuildings, createSkyline }, { createSigns }, { createFleet }, { createTraffic }, { createPeople }] = await Promise.all([import('./street'), import('./buildings'), import('./signs'), import('../traffic/models'), import('../traffic'), import('../people')]);
  world.add(await createStreet(kit));
  await step(0.16, 'Raising the buildings'); world.add(await createBuildings(kit)); world.add(createSkyline(kit));
  await step(0.34, 'Hanging the signs'); world.add(await createSigns(kit));
  await step(0.42, 'Filling the kerbs'); const fleet = createFleet(kit), traffic = createTraffic(kit, fleet); world.add(traffic);
  await step(0.5, 'Waking the neighbours'); const people = await createPeople(kit); world.add(people);
  await step(0.58, 'Bringing the car round'); const car = await entry.build(kit); car.setPaint(paint); world.scene.add(car.root); world.probe.hide(car.root); world.probe.gain.value = 2.8;
  // The lamps added last are the red ones of the car: they colour the smoke behind it.
  const trail = createTrail(kit), before = world.lamps.all.length, lights = new Headlamps(world.scene, world.lamps, car, QUALITY[engine.quality].shadowSize); trail.tails = world.lamps.all.slice(before); world.add(trail);
  await step(0.64, 'Letting the light bounce'); world.scene.updateMatrixWorld(true);
  await world.bake(VOLUMES, GROUND, tiles(), (s) => tell(0.64 + s * 0.2, 'Letting the light bounce'));
  await step(0.85, 'Polishing the glass'); world.capture([START.x, 6, 168], 1);
  await step(0.88, 'Warming the engine'); await world.prepare();
  await step(1, 'Ready');
  const built = new Map([[entry.id, car]]), city: City = {
    world, car, entry, lights, people, train, took, tidy: traffic.tidy,
    async setCar(next, colour) {
      const model = built.get(next.id) ?? await next.build(kit); built.set(next.id, model); model.setPaint(colour); if (model === city.car) return;
      world.scene.remove(city.car.root); world.scene.add(model.root); world.probe.hide(model.root); world.clear(); lights.fit(model); city.car = model; city.entry = next;
      world.settle(); await engine.renderer.compileAsync(world.scene, world.camera);
    },
  };
  return city;
}

export const NO_LIGHTS: CarLights = { head: false, brake: false, reverse: false, left: false, right: false };
