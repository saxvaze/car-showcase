import { SPOTS } from '../city/plan';
import { rng } from '../core/math';
import type { Fleet, Kit, Part } from '../core/types';
import { blinks } from '../drive/blink';
import { HERO, footprint } from '../drive/shape';
import { body } from './knock';
import { Traffic, type Kind, type Player } from './sim';

export { blinks } from '../drive/blink';
export { Traffic, type Car, type Kind, type Player } from './sim';

/** Which car stands at which kerb. Some are cabs having a break; long ones only where they fit. */
export function parkedCars(kinds: Kind[]) {
  const fit = kinds.map((k, i) => ({ k, i })).filter(({ k }) => k.parks && k.halfL * 2 < 6.1), sum = fit.reduce((s, { k }) => s + k.weight, 0); let last = -1;
  if (!fit.length) return [];
  return SPOTS.filter((s) => s.taken).map((s) => {
    const r = rng(s.seed), draw = () => { let x = r() * sum; for (const { k, i } of fit) if ((x -= k.weight) <= 0) return i; return fit[0].i; };
    let kind = draw(); if (kind === last) kind = draw(); last = kind; // two alike in a row happens, but rarely
    const k = kinds[kind], slack = Math.max(0, 3.05 - k.halfL), along = r.range(-slack, slack) * 0.7, out = r.range(-0.1, 0.06) + (0.95 - k.halfW) * 0.8;
    // Forwards along the kerb, then towards it (it is on the right).
    return { kind, x: s.x - Math.sin(s.yaw) * along + Math.cos(s.yaw) * out, z: s.z - Math.cos(s.yaw) * along - Math.sin(s.yaw) * out, yaw: s.yaw + r.range(-0.022, 0.022), seed: s.seed };
  });
}

/** Everybody else on the road. `fleet` is only the looks; it is updated and shown through this part. */
export function createTraffic(_kit: Kit, fleet: Fleet): Part & { /** Puts shoved cars back to their kerbs, seen or not: for a cut. */ tidy(): void } {
  const kinds: Kind[] = fleet.kinds, still = parkedCars(kinds); fleet.park(still);
  const parked = still.map((c) => body(c.x, c.z, c.yaw, kinds[c.kind].halfW, kinds[c.kind].halfL, kinds[c.kind].wheelbase));
  const sim = new Traffic(kinds, undefined, undefined, parked), ids = sim.cars.map((c) => fleet.add(kinds.indexOf(c.kind), c.seed)), player: Player = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0, speed: 0, steer: 0, wheelbase: HERO.wheelbase, drift: 0 }, lights = { brake: false, left: false, right: false };
  return {
    object: fleet.object, bounce: fleet.bounce, tidy: () => sim.tidy(null),
    update(f) {
      if (f.car) { const size = f.car.size ?? HERO; footprint(size, f.car.position.x, f.car.position.z, f.car.yaw, player); player.wheelbase = size.wheelbase; player.speed = f.car.speed; player.steer = f.car.steer; player.drift = f.car.slide ?? 0; }
      sim.step(f.dt, f.t, f.focus, f.eye, f.car ? player : null, f.walkers);
      if (f.vehicles.length !== parked.length + sim.cars.length) { f.vehicles.length = 0; for (const c of sim.cars) f.vehicles.push(c.body); for (const p of parked) f.vehicles.push(p); }
      const on = blinks(f.t); for (const c of sim.cars) { lights.brake = c.brake; lights.left = c.left && on; lights.right = c.right && on; fleet.place(ids[c.id], c.x, c.z, c.yaw, c.steer, c.spin, lights); }
      for (let i = 0; i < parked.length; i++) { const t = sim.parked[i], b = t.body; if (t.moved) { t.moved = false; fleet.move(i, b.x, b.z, b.yaw); } }
      fleet.update?.(f);
    },
  };
}
