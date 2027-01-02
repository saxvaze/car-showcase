import * as THREE from 'three/webgpu';
import type { Engine } from '../core/engine';
import type { Place } from '../core/place';
import type { CarEntry } from '../core/types';
import { at, BEGINS, START } from './course';
import { createOutdoors, SUN } from './day';
import { createRoads } from './drive';
import { createTrail, type Daylight } from '../drive/trail';
import { createEdge } from './edge';
import { createGrass } from './grass';
import { createRoad } from './road';
import { createSettle } from './settle';
import { Stand } from './stand';
import { createGround, createTerrain } from './terrain';
import { createWater } from './water';
import { createWild } from './wild';
import { blow } from './wind';

/** Traces in the sun: pale smoke on dry asphalt, and the brown of the earth in a meadow. */
const DAY: Daylight = { smoke: [0.62, 0.62, 0.64], dust: [0.56, 0.46, 0.32] };

/** Builds the country road: one long round through a valley, along a lake, over a pass, through a forest and home over green hills. */
export async function createCountry(engine: Engine, entry: CarEntry, paint: string, tell: (share: number, label: string) => void): Promise<Place> {
  const took: Record<string, number> = {}, breathe = () => new Promise((r) => setTimeout(r)); let last = performance.now(), doing = 'Opening';
  const step = async (share: number, label: string) => { const now = performance.now(); took[doing] = Math.round(now - last); last = now; doing = label; tell(share, label); await breathe(); };
  await step(0.02, 'Folding the mountains'); const { world, land, maps, sun, sky } = await createOutdoors(engine, (what) => { if (what === 'light') tell(0.14, 'Letting the sun in'); }), { kit } = world, stand = new Stand(land), roads = createRoads(land, stand), put = new THREE.Vector3(START.x, at(START.s).y, START.z);
  world.frame.focus.copy(put); world.camera.position.copy(put).add(new THREE.Vector3(Math.sin(START.yaw) * 7, 1.8, Math.cos(START.yaw) * 7)); world.camera.lookAt(put.x - Math.sin(START.yaw) * 20, put.y + 1, put.z - Math.cos(START.yaw) * 20); world.camera.updateMatrixWorld();
  world.add({ object: new THREE.Group(), update: (f) => { blow(f.t); sun.update(f); } });
  await step(0.3, 'Rolling the asphalt'); const ground = createGround(kit, maps); world.add(createTerrain(kit, land, ground)); world.add(createRoad(kit, ground)); world.add(createEdge(land, stand));
  await step(0.42, 'Filling the lake'); world.add(createWater(kit, land, maps, sky));
  await step(0.5, 'Sowing the grass'); world.add(createGrass(land, ground, engine.quality));
  await step(0.58, 'Nailing the boards'); world.add(createSettle(land, ground, SUN));
  await step(0.66, 'Planting the trees'); world.add(createWild({ ...kit, camera: world.camera }, land, ground, engine.quality, stand)); world.add(createTrail(kit, DAY));
  await step(0.76, 'Bringing the car round'); const car = await entry.build(kit); await car.board?.(); car.setPaint(paint); world.scene.add(car.root); world.probe.hide(car.root); car.root.position.copy(put); car.root.rotation.set(0, START.yaw, 0, 'YXZ');
  sun.shade.follow(world.frame.focus, world.camera.position, true);
  await step(0.84, 'Polishing the glass'); const view = at(BEGINS[0] + 260); world.capture([view.x, view.y + 9, view.z], 1);
  await step(0.9, 'Warming the engine'); await world.prepare();
  await step(1, 'Ready');
  const built = new Map([[entry.id, car]]), place: Place = {
    world, car, entry, took, roads, lights: { update() { /* by day nobody sees what headlamps throw on the road */ } },
    async setCar(next, colour) {
      const model = built.get(next.id) ?? await next.build(kit); built.set(next.id, model); await model.board?.(); model.setPaint(colour); if (model === place.car) return;
      world.scene.remove(place.car.root); world.scene.add(model.root); world.probe.hide(model.root); world.clear(); place.car = model; place.entry = next; world.settle(); await engine.renderer.compileAsync(world.scene, world.camera);
    },
  };
  return place;
}
