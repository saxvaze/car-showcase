import { describe, expect, it } from 'vitest';
import { AVENUES, CROSSINGS, NODES, START, STREETS, TOUR, lightsAt } from '../src/city/plan';
import { rng, turn } from '../src/core/math';
import type { Frame, Obstacle } from '../src/core/types';
import { Drive } from '../src/drive/car';
import { Pilot } from '../src/drive/pilot';
import { tourTrack } from '../src/drive/route';
import { HERO, apart, boxKerb, kerb, pointBox } from '../src/drive/shape';
import { Crowd } from '../src/people/rules';
import { parkedCars } from '../src/traffic';
import { Traffic, type Kind, type Player } from '../src/traffic/sim';

const KINDS: Kind[] = [
  { id: 'cab', halfW: 0.94, halfL: 2.46, wheelbase: 2.85, weight: 4, parks: true }, { id: 'sedan', halfW: 0.93, halfL: 2.42, wheelbase: 2.83, weight: 4, parks: true },
  { id: 'suv', halfW: 0.98, halfL: 2.45, wheelbase: 2.88, weight: 3, parks: true }, { id: 'van', halfW: 1, halfL: 2.8, wheelbase: 3.4, weight: 1, parks: true },
];
const parked: Obstacle[] = parkedCars(KINDS).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, halfW: KINDS[c.kind].halfW, halfL: KINDS[c.kind].halfL, speed: 0 }));

/** A whole city around the pilot: lights, traffic, people who cross. Counts everything that may not happen. */
function tour(o: { minutes: number; start?: [number, number, number]; seed?: number; busy?: boolean; /** The people of the game itself instead of simple ones. */ real?: boolean; dt?: number; each?: (d: Drive, p: Pilot, t: number) => void }) {
  const d = new Drive(HERO), pilot = new Pilot(), dt = o.dt ?? 1 / 60, busy = o.busy !== false, r = rng(o.seed ?? 2), sim = new Traffic(KINDS, busy ? 14 : 0, o.seed ?? 2); d.reset(...(o.start ?? [START.x, START.z, START.yaw]));
  const vehicles: Obstacle[] = [...sim.cars.map((c) => c.body), ...parked], player: Player = { ...d.body, steer: 0, wheelbase: HERO.wheelbase }, eye = { x: 0, z: 0 };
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
    const n = NODES.reduce((a, e) => (Math.hypot(e.x - b.x, e.z - b.z) < Math.hypot(a.x - b.x, a.z - b.z) ? e : a)), ns = Math.abs(Math.sin(b.yaw)) < 0.5, k = HERO.wheelbase / 2 + HERO.frontOverhang, nose = { x: d.state.position.x - Math.sin(b.yaw) * k, z: d.state.position.z - Math.cos(b.yaw) * k }, over = Math.abs(nose.x - n.x) < 15.4 && Math.abs(nose.z - n.z) < 11.9;
    if (over && !last.over && b.speed > 0 && pilot.settled) { const l = lightsAt(n, t); if ((ns ? l.av : l.st) === 'red') seen.red++; seen.crossings.add(n.col + ',' + n.row); }
    if (Math.hypot(b.x - last.x, b.z - last.z) > 2) { seen.km += Math.hypot(b.x - last.x, b.z - last.z) / 1000; last.x = b.x; last.z = b.z; last.t = t; } else seen.still = Math.max(seen.still, t - last.t);
    last.over = over; seen.top = Math.max(seen.top, b.speed * 3.6); seen.roll = Math.max(seen.roll, Math.abs(d.state.roll)); if (b.speed < -0.2) seen.reversed += dt;
  }
  seen.mean = (seen.km / o.minutes) * 60; return seen;
}

describe('the tour as a line', () => {
  const t = tourTrack(TOUR);
  it('is closed, smooth and drivable', () => { expect(t.length).toBeGreaterThan(2400); for (let s = 0; s < t.length; s += 0.5) expect(Math.abs(t.at(s).k)).toBeLessThan(0.15); const a = t.at(0), b = t.at(t.length - 0.01); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.1); });
  it('stops being on the road nowhere, and indicates before it turns', () => { for (let s = 0; s < t.length; s += 1) { const p = t.at(s); expect(kerb(p.x, p.z)).toBeGreaterThan(2); } expect(t.marks.length).toBe(TOUR.length); expect(t.signs.some((s) => s.side === 'left')).toBe(true); for (const m of t.marks) if (m.kind !== 'straight') expect(t.signs.some((s) => s.side === m.kind && s.from < m.s - 20)).toBe(true); });
});

describe('the film driver', () => {
  it('drives twenty minutes through the living city without a scratch', () => {
    const s = tour({ minutes: 20 }); console.log('tour', { ...s, crossings: s.crossings.size });
    expect(s.kerb).toBeGreaterThan(0.8); expect(s.car).toBeGreaterThan(0.3); expect(s.person).toBeGreaterThan(0.25); expect(s.red).toBe(0); expect(s.still).toBeLessThan(70); expect(s.km).toBeGreaterThan(4); expect(s.top).toBeLessThan(33); expect(s.crossings.size).toBeGreaterThan(14); expect(s.reversed).toBeLessThan(9); // a step back from somebody who stands in front takes 2.2 s
  }, 40000);
  it('never freezes in front of the people of the game', () => {
    // This very evening once ended on a zebra, nose to nose with somebody, for thirteen minutes.
    const s = tour({ minutes: 22, seed: 2, real: true }); expect(s.still).toBeLessThan(45); expect(s.person).toBeGreaterThan(0); expect(s.car).toBeGreaterThan(0.1); expect(s.red).toBe(0); expect(s.km).toBeGreaterThan(4.5);
  }, 40000);
  it('keeps to its line, also in bends', () => {
    const track = tourTrack(TOUR); let off = 0; tour({ minutes: 7, busy: false, each: (d, p) => { if (!p.touring) return; const x = d.state.position.x + Math.sin(d.state.yaw) * HERO.wheelbase / 2, z = d.state.position.z + Math.cos(d.state.yaw) * HERO.wheelbase / 2; off = Math.max(off, Math.abs(track.aside(x, z, p.along))); } }); expect(off).toBeLessThan(0.35);
  });
  it('finds its way back from wherever the player left the car', () => {
    const r = rng(31), slow: string[] = []; let worst = 0;
    const odd: [number, number, number][] = [[AVENUES[1].at - 1.8, 60, 0], [AVENUES[1].at, 60, Math.PI / 2], [AVENUES[1].at + 5.5, 70, -Math.PI / 2 + 0.2], [AVENUES[3].at + 8.6, -60, 0.1], [0, STREETS[2].at - 2, -Math.PI / 2], [AVENUES[2].at, STREETS[2].at, 2.4], [AVENUES[0].at - 5, -240, 0.4]];
    for (let i = 0; i < 40; i++) {
      let p = odd[i]; for (let k = 0; !p && k < 500; k++) { const q: [number, number, number] = [r.range(-189, 189), r.range(-245, 245), r.range(-3.1, 3.1)], b = { x: q[0], z: q[1], yaw: q[2], halfW: 1.05, halfL: 3.2 }; if (boxKerb(b) > 0.02 && parked.every((o) => apart(b, o) > 0.05)) p = q; }
      let back = 0; const s = tour({ minutes: 1.6, start: p, busy: false, seed: i, each: (_, pilot, t) => { if (!back && pilot.settled) back = t; } });
      expect(s.kerb, `kerb from ${p}`).toBeGreaterThan(-0.02); expect(s.car, `car from ${p}`).toBeGreaterThan(-0.02); expect(s.red, `red from ${p}`).toBe(0); if (!back || back > 55) slow.push(p.map((x) => x.toFixed(1)).join()); worst = Math.max(worst, back);
    }
    console.log('back on a lane after at most', worst.toFixed(1), 's'); expect(slow).toEqual([]);
  }, 40000);
  it('indicates right before a right turn and is quiet between crossings', () => {
    let right = 0, left = 0, none = 0, wrong = 0; tour({ minutes: 6, busy: false, each: (d, p) => { const i = p.indicators(); if (i.right) right++; else if (i.left) left++; else none++; if (Math.abs(d.state.steer) > 0.25 && p.touring && d.state.speed > 2 && (d.state.steer < 0 ? !i.right : !i.left)) wrong++; } });
    expect(right).toBeGreaterThan(60); expect(left).toBeGreaterThan(60); expect(none).toBeGreaterThan(right); expect(wrong).toBeLessThan(40);
  });
  it('rolls back a step from somebody who stands against the bonnet, but never into somebody behind', () => {
    const back = (behind: boolean) => { const d = new Drive(HERO), pilot = new Pilot(), z = 60, nose = HERO.wheelbase / 2 + HERO.frontOverhang, folk: Obstacle[] = [{ x: AVENUES[1].at + 1.8, z: z - nose - 0.65, yaw: 1.5, halfW: 0.3, halfL: 0.26, speed: 0.03 }]; if (behind) folk.push({ x: AVENUES[1].at + 1.8, z: z + HERO.length - nose + 0.7, yaw: 0, halfW: 0.3, halfL: 0.26, speed: 0 });
      const f = { dt: 1 / 60, t: 0, vehicles: parked, walkers: folk, car: d.state } as unknown as Frame; d.reset(AVENUES[1].at + 1.8, z, 0); let most = 0; for (let i = 0; i < 60 * 22; i++) { f.t += 1 / 60; d.step(1 / 60, pilot.controls(d.state, f), parked, folk); most = Math.max(most, d.state.position.z - z); } return most; };
    const free = back(false); expect(free).toBeGreaterThan(1.1); expect(free).toBeLessThan(3); expect(back(true)).toBeLessThan(0.45);
  });
  it('takes over from the player in the middle of a drive', () => {
    const d = new Drive(HERO), pilot = new Pilot(), f = { dt: 1 / 60, t: 0, vehicles: parked, walkers: [], car: d.state } as unknown as Frame; d.reset(START.x, START.z, 0);
    const go = (n: number) => { for (let i = 0; i < n; i++) { f.t += 1 / 60; d.step(1 / 60, pilot.controls(d.state, f), parked, []); } }; go(300); const v = d.state.speed; expect(v).toBeGreaterThan(4);
    d.reset(AVENUES[2].at - 5.4, -60, Math.PI + 0.06, 9); go(240); expect(d.state.speed).toBeGreaterThan(3); expect(Math.abs(turn(d.state.yaw, Math.PI))).toBeLessThan(0.2);
  });
});
