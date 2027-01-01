import * as THREE from 'three/webgpu';
import { at, LANE } from '../country/course';
import { createOutdoors } from '../country/day';
import { createEdge } from '../country/edge';
import { createRoad } from '../country/road';
import { createGround, createTerrain } from '../country/terrain';
import { Lab, type LabPage } from './lab';

/** The country road. `&s=1200` stands at that metre of the road; `road(s, d, up, ahead)` moves the camera there. */
export default (async (engine) => {
  const t0 = performance.now(), tell = (step: string) => { Object.assign(window, { step: `${step} ${Math.round(performance.now() - t0)} ms` }); console.warn('step', step, Math.round(performance.now() - t0)); }, { world, land, maps, sun } = await createOutdoors(engine, tell), lab = new Lab(engine, { world }), q = new URLSearchParams(location.search), times: Record<string, number> = { outdoors: performance.now() - t0 };
  tell('ground'); const ground = createGround(world.kit, maps); world.add(createTerrain(world.kit, land, ground)); tell('road'); world.add(createRoad(world.kit, ground)); world.add(createEdge(land));
  const road = (s: number, d = LANE, up = 1.75, ahead = 40, fov = 45) => { const a = at(s), b = at(s + ahead); lab.look([a.x + Math.cos(a.yaw) * d, a.y + up, a.z - Math.sin(a.yaw) * d], [b.x, b.y + 1, b.z], fov); world.frame.focus.set(a.x, a.y, a.z); world.frame.eye.copy(world.camera.position); sun.shade.follow(world.frame.focus, world.frame.eye, true); };
  tell('capture'); lab.onFrame = () => sun.update(world.frame); road(Number(q.get('s') ?? 150)); world.capture([at(150).x, 20, at(150).z], 1); Object.assign(window, { road, land, times, at, THREE_: THREE }); tell('done'); return lab;
}) satisfies LabPage;
