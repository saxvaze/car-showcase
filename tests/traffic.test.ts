import { describe, expect, it } from 'vitest';
import { CROSSINGS, LANES, SPOTS, START, WAY, lightsAt } from '../src/city/plan';
import { rng } from '../src/core/math';
import type { Controls, Fleet, Frame, Kit, Obstacle } from '../src/core/types';
import { Drive } from '../src/drive/car';
import { HERO, apart, boxKerb, pointBox } from '../src/drive/shape';
import { blinks, createTraffic, parkedCars } from '../src/traffic';
import { body } from '../src/traffic/knock';
import { TURNS, TURNS_FROM, beside } from '../src/traffic/network';
import { BAYS, Traffic, hidden, type Car, type Kind, type Player } from '../src/traffic/sim';

export const KINDS: Kind[] = [
  { id: 'cab', halfW: 0.94, halfL: 2.46, wheelbase: 2.85, weight: 4, parks: true }, { id: 'sedan', halfW: 0.93, halfL: 2.42, wheelbase: 2.83, weight: 4, parks: true },
  { id: 'suv', halfW: 0.98, halfL: 2.45, wheelbase: 2.88, weight: 3, parks: true }, { id: 'van', halfW: 1, halfL: 2.8, wheelbase: 3.4, weight: 1, parks: true },
];
const parked: Obstacle[] = parkedCars(KINDS).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, halfW: KINDS[c.kind].halfW, halfL: KINDS[c.kind].halfL, speed: 0 }));
const near = (a: Obstacle, b: Obstacle, d = 9) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z) < d;

describe('the lanes joined up', () => {
  it('leads out of every lane, on the road, in bends a car can take', () => {
    for (const l of LANES) expect(TURNS_FROM[l.id].length, `lane ${l.id}`).toBeGreaterThan(0);
    for (const t of TURNS) { expect(t.radius).toBeGreaterThan(6.5); const c = t.curve, p = { x: 0, z: 0, dx: 0, dz: 0 }; for (let s = 0; s <= c.length; s += 0.5) { c.at(s, p); expect(boxKerb({ x: p.x, z: p.z, yaw: Math.atan2(-p.dx, -p.dz), halfW: 1, halfL: 0.5 })).toBeGreaterThan(0.6); } c.at(0, p); expect(p.x).toBeCloseTo(t.from.x1, 6); c.at(c.length, p); expect(p.z).toBeCloseTo(t.to.z0, 6); }
  });
  it('knows which ways over a crossing get in each other\'s way', () => {
    const at = TURNS.filter((t) => t.node.col === 1 && t.node.row === 2), find = (way: string, kind: string, index = 0) => at.find((t) => t.from.way === way && t.kind === kind && t.from.index === index)!;
    expect(find('n', 'straight').foes.has(find('e', 'straight').id)).toBe(true); expect(find('n', 'left').foes.has(find('s', 'straight').id)).toBe(true);
    expect(find('n', 'straight').foes.has(find('s', 'straight').id)).toBe(false); expect(find('n', 'left').foes.has(find('s', 'left').id)).toBe(false); expect(find('n', 'straight').foes.has(find('n', 'straight', 1).id)).toBe(false);
  });
  it('has places where a cab can pull over, some of them at the Square', () => { expect(BAYS.length).toBeGreaterThan(12); expect(BAYS.some((b) => b.lane.from.col === 1 && b.lane.way === 'n' && b.lane.from.row === 3)).toBe(true); });
  it('knows what houses hide', () => { expect(hidden(-60, 60, 60, -60)).toBe(true); expect(hidden(-60, 200, -60, -200)).toBe(false); /* across the Square */ expect(hidden(-58, 60, 58, 60)).toBe(false); });
});

describe('parked cars', () => {
  it('stand in the taken spots, off the kerb, clear of each other and of the lanes', () => {
    expect(parked.length).toBe(SPOTS.filter((s) => s.taken).length); expect(parkedCars(KINDS).filter((c) => c.kind === 0).length).toBeGreaterThan(20);
    for (let i = 0; i < parked.length; i++) { expect(boxKerb(parked[i])).toBeGreaterThan(0.05); for (let j = i + 1; j < parked.length; j++) if (near(parked[i], parked[j])) expect(apart(parked[i], parked[j])).toBeGreaterThan(0.3); }
  });
});

/** Runs the traffic and keeps an eye on everything that may never happen. */
function watch(o: { minutes: number; seed: number; drive?: (d: Drive, dt: number, t: number, cars: Obstacle[], people: Obstacle[]) => void; people?: boolean; place?: [number, number, number]; look?: (sim: Traffic, t: number, d: Drive | null) => void }) {
  const parked = parkedCars(KINDS).map((c) => body(c.x, c.z, c.yaw, KINDS[c.kind].halfW, KINDS[c.kind].halfL)), sim = new Traffic(KINDS, 14, o.seed, parked), r = rng(o.seed), dt = 1 / 30, d = o.drive ? new Drive(HERO) : null, start = o.place ?? [START.x, START.z, START.yaw]; d?.reset(...start);
  const all: Obstacle[] = [...sim.cars.map((c) => c.body), ...parked], player: Player = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0, speed: 0, steer: 0, wheelbase: HERO.wheelbase }, eye = { x: START.x, z: START.z + 7 }, focus = { x: START.x, z: START.z };
  const seen = { cars: 9, parked: 9, player: 9, kerb: 9, person: 9, red: 0, popped: 0, moves: 0, idle: 0, km: 0, near: 0, hard: 0, bays: 0, passes: 0 }, last = sim.cars.map(() => ({ x: 0, z: 0, ahead: false, v: 0, stand: 0, dodge: false })), stuck = sim.cars.map(() => ({ x: 0, z: 0, t: 0 }));
  // People who cross on their own green, and stop for metal in front of them.
  const people: (Obstacle & { c: (typeof CROSSINGS)[number]; on: number; dir: number; wait: number })[] = o.people === false ? [] : Array.from({ length: 24 }, (_, i) => { const c = CROSSINGS[(i * 7) % CROSSINGS.length]; return { x: 0, z: 0, yaw: 0, halfW: 0.28, halfL: 0.28, speed: 0, c, on: r() * -20, dir: 1, wait: 0 }; });
  const N = Math.round((o.minutes * 60) / dt);
  for (let i = 0; i < N; i++) {
    const t = i * dt;
    for (const w of people) {
      const long = (w.c.walk === 'x' ? w.c.w : w.c.d) + 2;
      if (w.on <= 0) { w.on += dt; w.speed = 0; if (w.on > 0) { const l = lightsAt(w.c.node, t), mine = w.c.arm === 'n' || w.c.arm === 's' ? l.st : l.av; if (mine !== 'green' || l.left < 5) w.on = -0.2; else w.dir = r.chance(0.5) ? 1 : -1; } const s = -w.dir * (long / 2); w.x = w.c.x + (w.c.walk === 'x' ? s : r.range(-1, 1) * 0); w.z = w.c.z + (w.c.walk === 'z' ? s : 0); w.yaw = w.c.walk === 'x' ? (w.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : w.dir > 0 ? Math.PI : 0; if (w.on <= 0) continue; }
      const nx = w.x - Math.sin(w.yaw) * 1.3 * dt, nz = w.z - Math.cos(w.yaw) * 1.3 * dt, into = (c: Obstacle) => Math.hypot(c.x - nx, c.z - nz) < 5 && pointBox(nx, nz, c) < 0.75 && pointBox(nx, nz, c) < pointBox(w.x, w.z, c), blocked = all.some(into) || (d && into(d.body));
      if (blocked) { w.speed = 0; if ((w.wait += dt) > 9) { w.wait = 0; w.yaw += Math.PI; w.on = long - w.on; } } else { w.x = nx; w.z = nz; w.speed = 1.3; w.on += 1.3 * dt; } if (w.on > long) { w.on = r.range(-25, -4); w.dir = 1; }
    }
    if (d && o.drive) { o.drive(d, dt, t, all, people); const b = d.body; Object.assign(player, b, { steer: d.state.steer }); focus.x = b.x; focus.z = b.z; eye.x = b.x + Math.sin(b.yaw) * 7; eye.z = b.z + Math.cos(b.yaw) * 7; }
    sim.step(dt, t, focus, eye, d ? player : null, people); o.look?.(sim, t, d);
    sim.cars.forEach((c, k) => {
      const q = last[k], jump = Math.hypot(c.x - q.x, c.z - q.z); if (i && jump > 1.2) { seen.moves++; if (!hidden(eye.x, eye.z, c.x, c.z) || !hidden(eye.x, eye.z, q.x, q.z)) seen.popped++; q.ahead = false; stuck[k] = { x: c.x, z: c.z, t }; } else if (i) { seen.km += jump / 1000; if (q.v > 2.5) seen.hard = Math.max(seen.hard, (q.v - c.v) / dt); }
      const ahead = c.onTurn || c.s + c.kind.halfL - c.kind.wheelbase / 2 > c.lane.length; if (ahead && !q.ahead && jump < 1.2 && i && !c.daze) { const l = lightsAt((c.onTurn ? c.turn.from : c.lane).to, t), way = (c.onTurn ? c.turn.from : c.lane).way; if ((way === 'n' || way === 's' ? l.av : l.st) === 'red') seen.red++; }
      if (c.stand > 0 && !q.stand) seen.bays++; if (c.dodge && !q.dodge) seen.passes++; q.x = c.x; q.z = c.z; q.ahead = ahead; q.v = c.v; q.stand = c.stand; q.dodge = c.dodge;
      // Whoever waits for the player waits as long as he stands there.
      if (Math.hypot(c.x - stuck[k].x, c.z - stuck[k].z) > 3 || (d && sim.cars.some((o) => o.lane === c.lane && o.s >= c.s && Math.hypot(o.x - d.body.x, o.z - d.body.z) < 40))) stuck[k] = { x: c.x, z: c.z, t }; else seen.idle = Math.max(seen.idle, t - stuck[k].t);
      if (i % 3 === 0) {
        for (const e of sim.cars) if (e.id > c.id && near(c.body, e.body)) { const a = apart(c.body, e.body); if (a < seen.cars) seen.cars = a; }
        for (const e of parked) if (near(c.body, e)) seen.parked = Math.min(seen.parked, apart(c.body, e)); seen.kerb = Math.min(seen.kerb, boxKerb(c.body)); for (const w of people) if (w.on > 0 && near(c.body, w, 6)) seen.person = Math.min(seen.person, pointBox(w.x, w.z, c.body) - 0.28);
        if (d && near(c.body, d.body)) seen.player = Math.min(seen.player, apart(c.body, d.body)); if (Math.hypot(c.x - focus.x, c.z - focus.z) < 150) seen.near++;
      }
    });
  }
  seen.near /= N / 3; return seen;
}

describe('the traffic', () => {
  it('runs for half an hour by itself: no touch, no red light, nobody stuck, nothing pops up in view', () => {
    const s = watch({ minutes: 30, seed: 3 }); console.log('alone', s);
    expect(s.cars).toBeGreaterThan(0.3); expect(s.parked).toBeGreaterThan(0.1); expect(s.kerb).toBeGreaterThan(0.1); expect(s.person).toBeGreaterThan(0.2); expect(s.red).toBe(0); expect(s.popped).toBe(0); expect(s.idle).toBeLessThan(75); expect(s.km).toBeGreaterThan(30); expect(s.bays).toBeGreaterThan(3); expect(s.hard).toBeLessThan(8.1); expect(s.near).toBeGreaterThan(10);
  });
  it('gets along for twenty minutes with a player who does whatever comes to mind', () => {
    const r = rng(21); let c: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }, until = 0;
    const s = watch({ minutes: 20, seed: 8, drive: (d, dt, t, cars, people) => {
      if (t > until) { const x = r(); c = x < 0.12 ? { throttle: 0, brake: 0.4, steer: 0, handbrake: true } : { throttle: r.chance(0.7) ? r.range(0.3, 1) : 0, brake: r.chance(0.2) ? 1 : 0, steer: r.chance(0.55) ? r.range(-1, 1) : 0, handbrake: false }; until = t + (x < 0.12 ? r.range(5, 40) : r.range(0.6, 4)); }
      d.step(dt, c, cars, people);
    } }); console.log('player', s);
    // He rams them, so they do touch each other and the kerb. But nobody may end up inside anybody.
    expect(s.player).toBeGreaterThan(-0.05); expect(s.parked).toBeGreaterThan(-0.05); expect(s.cars).toBeGreaterThan(-0.05); expect(s.kerb).toBeGreaterThan(-0.02); expect(s.red).toBe(0); expect(s.popped).toBe(0); expect(s.idle).toBeLessThan(110); expect(s.near).toBeGreaterThan(6);
  });
  it('waits for a player who stands in the only lane of a street, then goes round him', () => {
    let first = 0; const s = watch({ minutes: 6, seed: 4, people: false, place: [-10, 2, -Math.PI / 2], drive: (d, dt, _, cars) => d.step(dt, { throttle: 0, brake: 0.4, steer: 0, handbrake: true }, cars, []), look: (sim, t) => { if (!first && sim.cars.some((c: Car) => c.dodge)) first = t; } }); console.log('street', s, first);
    expect(s.passes).toBeGreaterThan(0); expect(s.player).toBeGreaterThan(0.1); expect(s.idle).toBeLessThan(110);
  });
  it('looks behind before it rolls back, into the next lane too', () => {
    const sim = new Traffic(KINDS, 2, 1), far = { x: 0, z: 0 }, [a, b] = sim.cars; sim.step(1 / 60, 0, far, far, null, []);
    const lane = LANES.find((l) => beside(l))!, next = beside(lane)!, w = WAY[lane.way], put = (c: typeof a, l: typeof lane, s: number, off: number) => { Object.assign(c, { lane: l, onTurn: false, hold: false, s, v: 0, off, off0: off, off1: off, bay: null, yaw: w.yaw }); const x = l.x0 + w.x * s - w.z * off, z = l.z0 + w.z * s + w.x * off; c.rx = x - w.x * c.kind.wheelbase; c.rz = z - w.z * c.kind.wheelbase; };
    // One is stuck half way between the lanes behind somebody on foot; the other backs up beside it.
    const side = ((lane.x0 - next.x0) * -w.z + (lane.z0 - next.z0) * w.x) * 0.6; put(a, lane, 60, 0); put(b, next, 53.4, side); const x = next.x0 + w.x * 55 - w.z * side, z = next.z0 + w.z * 55 + w.x * side, man: Obstacle[] = [{ x, z, yaw: 0, halfW: 0.25, halfL: 0.25, speed: 0 }];
    let least = 9; for (let i = 0; i < 60 * 5; i++) { if (i === 20) a.back = 4; if (i < 20) { a.v = 0; a.s = 60; } sim.step(1 / 60, i / 60, a, a, null, man); if (i > 2) least = Math.min(least, apart(a.body, b.body)); } expect(least).toBeGreaterThan(0.3);
  });
  it('never leaves a jam standing where nobody looks', () => {
    // Somebody lies down in the road round the corner and will not get up.
    const sim = new Traffic(KINDS, 14, 5), eye = { x: -58, z: 60 }, lying: Obstacle[] = [[0, -118], [0, -122], [-120, 118], [-120, 122]].map(([x, z]) => ({ x, z, yaw: 0, halfW: 0.3, halfL: 0.3, speed: 0 })); const wait = sim.cars.map(() => ({ x: 0, z: 0, t: 0 })); let worst = 0;
    for (let i = 0; i < 30 * 900; i++) { const t = i / 30; sim.step(1 / 30, t, eye, eye, null, lying); sim.cars.forEach((c, k) => { const q = wait[k]; if (Math.hypot(c.x - q.x, c.z - q.z) > 3) wait[k] = { x: c.x, z: c.z, t }; else if (hidden(eye.x, eye.z, c.x, c.z)) worst = Math.max(worst, t - q.t); }); }
    expect(worst).toBeGreaterThan(40); expect(worst).toBeLessThan(75);
  });
  it('stays behind a slow player and leaves him room', () => {
    let least = 99, behind = 0; const s = watch({ minutes: 5, seed: 6, people: false, place: [START.x, 200, 0], drive: (d, dt, _, cars) => { if (d.state.position.z < -200) d.reset(START.x, 200, 0); d.step(dt, { throttle: d.state.speed < 4 ? 0.4 : 0, brake: 0, steer: 0, handbrake: false }, cars, []); }, look: (sim, _, d) => { for (const c of sim.cars) { const o = c.x - d!.body.x, a = c.z - d!.body.z; if (Math.abs(o) < 1 && a > 0 && a < 25 && Math.abs(c.yaw) < 0.1) { behind++; least = Math.min(least, a - c.kind.halfL - d!.body.halfL); } } } }); void s;
    expect(behind).toBeGreaterThan(30); expect(least).toBeGreaterThan(3);
  });
});

describe('the part', () => {
  it('fills the list of vehicles once and moves the fleet every frame', () => {
    const placed = new Map<number, number>(); let parks = 0; const fleet = { object: {}, kinds: KINDS, park: (c: unknown[]) => { parks = c.length; }, add: (() => { let n = 0; return () => n++; })(), place: (id: number, _x: number, _z: number, _y: number, _s: number, spin: number) => placed.set(id, spin) } as unknown as Fleet;
    const part = createTraffic({} as Kit, fleet), at = { x: START.x, y: 0, z: START.z }, f = { dt: 1 / 60, t: 0, eye: at, focus: at, car: null, vehicles: [], walkers: [] } as unknown as Frame;
    part.update!(f); const list = f.vehicles, first = list[0], x = first.x + first.z; expect(list.length).toBe(parks + 14); expect(placed.size).toBe(14);
    const a = performance.now(); for (let i = 0; i < 1200; i++) { f.t += f.dt; part.update!(f); } console.log('traffic ms per frame', ((performance.now() - a) / 1200).toFixed(4)); expect(f.vehicles).toBe(list); expect(list[0]).toBe(first); expect(first.x + first.z).not.toBe(x); expect([...placed.values()].some((s) => s > 5)).toBe(true);
  });
  it('blinks like the player does', () => { expect(blinks(0.1)).toBe(true); expect(blinks(0.6)).toBe(false); });
});
