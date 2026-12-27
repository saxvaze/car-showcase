import * as THREE from 'three/webgpu';
import { Headlamps } from '../city/headlamps';
import { GROUND, tiles, VOLUMES } from '../city/light';
import { START } from '../city/plan';
import type { CarState, Fleet, Kit, Part } from '../core/types';
import { Lab, type LabPage } from './lab';

/** The real city, put together from whatever parts load. `&skip=people,traffic` leaves parts out, `&gi=0` skips the light bake, `&at=x,z,yaw` places the car. */
export default (async (engine) => {
  const lab = new Lab(engine), { world } = lab, { kit } = world, q = new URLSearchParams(location.search), skip = (q.get('skip') ?? '').split(','), times: Record<string, number> = {}, broken: Record<string, string> = {};
  const [x, z, yaw] = (q.get('at') ?? `${START.x},${START.z},${START.yaw}`).split(',').map(Number); world.frame.focus.set(x, 0, z);
  const part = async (name: string, make: (k: Kit) => Promise<Part | Part[]>) => { if (skip.includes(name)) return; const t = performance.now(); try { for (const p of [await make(kit)].flat()) world.add(p); } catch (e) { broken[name] = String((e as Error).stack ?? e).slice(0, 600); console.error(name, e); } times[name] = Math.round(performance.now() - t); };
  const at = (p: string) => import(/* @vite-ignore */ `${location.origin}/src/${p}/index.ts`);
  await part('street', async (k) => (await at('city/street')).createStreet(k));
  await part('buildings', async (k) => { const m = await at('city/buildings'); return [await m.createBuildings(k), m.createSkyline(k)]; });
  await part('signs', async (k) => (await at('city/signs')).createSigns(k));
  await part('traffic', async (k) => { const fleet: Fleet = (await at('traffic/models')).createFleet(k); return (await at('traffic')).createTraffic(k, fleet); });
  await part('people', async (k) => (await at('people')).createPeople(k));
  let t = performance.now();
  if (!skip.includes('car')) {
    const { CARS } = await at('car'), car = await (CARS as { id: string; paints: { id: string }[]; build: (k: unknown) => Promise<any> }[]).find((c) => c.id === (q.get('car') ?? CARS[0].id))!.build(kit); car.setPaint(q.get('paint') ?? CARS[0].paints[0].id); world.scene.add(car.root); world.probe.hide(car.root); world.probe.gain.value = 2.8; times.car = Math.round(performance.now() - t);
    const state = { position: new THREE.Vector3(x, 0, z), yaw, heave: 0, pitch: 0, roll: 0, speed: 0, steer: 0, brake: 0, throttle: 0, spin: 0, drop: [0, 0, 0, 0], reverse: false } as unknown as CarState, on = { head: true, brake: false, reverse: false, left: false, right: false }, lights = new Headlamps(world.scene, world.lamps, car, 2048);
    Object.assign(window, { car, state, on }); car.pose(state); car.setLights(on); world.frame.car = state; lab.onFrame = () => { world.frame.focus.copy(state.position); car.root.position.copy(state.position); car.root.rotation.y = state.yaw; car.pose(state); lights.update(state, on, world.camera.position); };
  }
  world.scene.updateMatrixWorld(true); t = performance.now(); if (q.get('gi') !== '0') await world.bake(VOLUMES, GROUND, tiles()); times.bake = Math.round(performance.now() - t); world.capture([START.x, 6, 168]);
  Object.assign(window, { info: () => JSON.stringify({ times, broken, lamps: world.specs.length }) });
  return lab;
}) satisfies LabPage;
