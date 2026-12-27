import { CROSSINGS, NODES, START, lightsAt } from '../../src/city/plan';
import type { Design } from '../../src/car/assemble';
import { rng } from '../../src/core/math';
import type { Frame, Obstacle } from '../../src/core/types';
import { Drive } from '../../src/drive/car';
import { Pilot } from '../../src/drive/pilot';
import { HERO, apart, boxKerb, pointBox } from '../../src/drive/shape';
import { Crowd } from '../../src/people/rules';
import { parkedCars } from '../../src/traffic';
import { Traffic, type Kind, type Player } from '../../src/traffic/sim';

export const KINDS: Kind[] = [
  { id: 'cab', halfW: 0.94, halfL: 2.46, wheelbase: 2.85, weight: 4, parks: true }, { id: 'sedan', halfW: 0.93, halfL: 2.42, wheelbase: 2.83, weight: 4, parks: true },
  { id: 'suv', halfW: 0.98, halfL: 2.45, wheelbase: 2.88, weight: 3, parks: true }, { id: 'van', halfW: 1, halfL: 2.8, wheelbase: 3.4, weight: 1, parks: true },
];
export const parked: Obstacle[] = parkedCars(KINDS).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, halfW: KINDS[c.kind].halfW, halfL: KINDS[c.kind].halfL, speed: 0 }));

/** A whole city around the pilot: lights, traffic, people who cross. Counts everything that may not happen. */
export function tour(o: { /** Another car than the Cadillac. */ car?: Pick<Design, 'size' | 'nature'>; minutes: number; start?: [number, number, number]; seed?: number; busy?: boolean; /** The people of the game itself instead of simple ones. */ real?: boolean; dt?: number; each?: (d: Drive, p: Pilot, t: number) => void }) {
  const size = o.car?.size ?? HERO, d = new Drive(size, o.car?.nature), pilot = new Pilot(), dt = o.dt ?? 1 / 60, busy = o.busy !== false, r = rng(o.seed ?? 2), sim = new Traffic(KINDS, busy ? 14 : 0, o.seed ?? 2); d.reset(...(o.start ?? [START.x, START.z, START.yaw]));
  const vehicles: Obstacle[] = [...sim.cars.map((c) => c.body), ...parked], player: Player = { ...d.body, steer: 0, wheelbase: size.wheelbase }, eye = { x: 0, z: 0 };
  const crowd = o.real ? new Crowd(28, o.seed ?? 2) : null, boxes = crowd?.all.map(() => ({ x: 0, z: 0, yaw: 0, halfW: 0.3, halfL: 0.26, speed: 0, c: CROSSINGS[0], on: 1, dir: 1, wait: 0 }));
  const people = !busy || crowd ? [] : Array.from({ length: 22 }, (_, i) => ({ x: 0, z: 0, yaw: 0, halfW: 0.28, halfL: 0.28, speed: 0, c: CROSSINGS[(i * 5) % CROSSINGS.length], on: r() * -20, dir: 1, wait: 0 }));
  const f = { dt, t: 0, vehicles, walkers: people, car: d.state } as unknown as Frame, seen = { kerb: 9, car: 9, person: 9, red: 0, still: 0, km: 0, top: 0, crossings: new Set<string>(), mean: 0, roll: 0, jerk: 0, reversed: 0 }; let last = { x: d.body.x, z: d.body.z, t: 0, over: true, v: 0, a: 0 };
  for (let i = 0; i < (o.minutes * 60) / dt; i++) {
    const t = (f.t = i * dt);
    if (crowd) { crowd.step({ t, dt, focus: d.state.position, eye, car: d.body, vehicles }); people.length = 0; for (const w of crowd.all) if (w.out) people.push(Object.assign(boxes![w.id], { x: w.x, z: w.z, yaw: w.yaw, speed: Math.hypot(w.vx, w.vz) })); }
    else for (const w of people) {
      const long = (w.c.walk === 'x' ? w.c.w : w.c.d) + 2;
      if (w.on <= 0) { w.on += dt; w.speed = 0; if (w.on > 0) { const l = lightsAt(w.c.node, t), mine = w.c.arm === 'n' || w.c.arm === 's' ? l.st : l.av; if (mine !== 'green' || l.left < 5) { w.on = -0.2; continue; } w.dir = r.chance(0.5) ? 1 : -1; const s = -w.dir * (long / 2); w.x = w.c.x + (w.c.walk === 'x' ? s : 0); w.z = w.c.z + (w.c.walk === 'z' ? s : 0); w.yaw = w.c.walk === 'x' ? (w.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : w.dir > 0 ? Math.PI : 0; } continue; }
      const nx = w.x - Math.sin(w.yaw) * 1.3 * dt, nz = w.z - Math.cos(w.yaw) * 1.3 * dt, into = (c: Obstacle) => Math.hypot(c.x - nx, c.z - nz) < 5 && pointBox(nx, nz, c) < 0.75 && pointBox(nx, nz, c) < pointBox(w.x, w.z, c);
      if (vehicles.some(into) || into(d.body)) { w.speed = 0; if ((w.wait += dt) > 20) { w.wait = 0; w.yaw += Math.PI; w.on = long - w.on; } } else { w.x = nx; w.z = nz; w.speed = 1.3; w.on += 1.3 * dt; } if (w.on > long) w.on = r.range(-25, -4);
    }
    d.step(dt, pilot.controls(d.state, f), vehicles, people); const b = d.body; Object.assign(player, b, { steer: d.state.steer }); eye.x = b.x; eye.z = b.z + 7; sim.step(dt, t, b, eye, player, people); o.each?.(d, pilot, t);
    seen.kerb = Math.min(seen.kerb, boxKerb(b)); for (const v of vehicles) if (Math.abs(v.x - b.x) + Math.abs(v.z - b.z) < 9) seen.car = Math.min(seen.car, apart(b, v)); for (const w of people) if (w.on > 0) seen.person = Math.min(seen.person, pointBox(w.x, w.z, b) - 0.28);
    // Did the nose go over a line on red?
    const n = NODES.reduce((a, e) => (Math.hypot(e.x - b.x, e.z - b.z) < Math.hypot(a.x - b.x, a.z - b.z) ? e : a)), ns = Math.abs(Math.sin(b.yaw)) < 0.5, k = size.wheelbase / 2 + size.frontOverhang, nose = { x: d.state.position.x - Math.sin(b.yaw) * k, z: d.state.position.z - Math.cos(b.yaw) * k }, over = Math.abs(nose.x - n.x) < 15.4 && Math.abs(nose.z - n.z) < 11.9;
    if (over && !last.over && b.speed > 0 && pilot.settled) { const l = lightsAt(n, t); if ((ns ? l.av : l.st) === 'red') seen.red++; seen.crossings.add(n.col + ',' + n.row); }
    if (Math.hypot(b.x - last.x, b.z - last.z) > 2) { seen.km += Math.hypot(b.x - last.x, b.z - last.z) / 1000; last.x = b.x; last.z = b.z; last.t = t; } else seen.still = Math.max(seen.still, t - last.t);
    last.over = over; seen.top = Math.max(seen.top, b.speed * 3.6); seen.roll = Math.max(seen.roll, Math.abs(d.state.roll)); if (b.speed < -0.2) seen.reversed += dt;
  }
  seen.mean = (seen.km / o.minutes) * 60; return seen;
}
