import { createStandin } from '../garage/standin';
import { createGarage } from '../garage';
import type { CarModel } from '../core/types';
import type { LabPage } from './lab';
import { Lab } from './lab';

/** The showroom. `?car=standin` keeps the stand-in, `?still` stops the table, `?paint=black` picks a paint. In the page: `garage`, `view(name)`. */
const page: LabPage = async (engine) => {
  const q = new URLSearchParams(location.search), lab = new Lab(engine, { sky: null }), garage = await createGarage(engine); (lab as { world: typeof garage.world }).world = garage.world;
  let car: CarModel | null = null;
  if (q.get('car') !== 'standin') try { const path = '../car/index.ts', mod = await import(/* @vite-ignore */ path); car = await mod.CARS[0].build(garage.world.kit); car!.setPaint(mod.CARS[0].paints[0].id); } catch (e) { console.info('stand-in: ' + e); }
  car ??= createStandin(garage.world.kit); if (q.get('paint')) car.setPaint(q.get('paint')!); garage.setCar(car);
  if (q.has('still')) garage.spin = false; garage.yaw = Number(q.get('yaw') ?? 0.6);
  lab.look([-5.6, 1.15, -6.2], [0.2, 0.75, 0], 30); lab.onFrame = (dt) => garage.update(dt);
  Object.assign(window, { garage, car, shown: async () => { for (let i = 0; i < 160; i++) lab.step(1 / 20); } });
  return lab;
};
export default page;
