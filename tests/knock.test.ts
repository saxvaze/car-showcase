import { describe, expect, it } from 'vitest';
import { LANES, NODES, WAY } from '../src/city/plan';
import { rng, turn as angle } from '../src/core/math';
import type { Fleet, Frame, Kit, Obstacle } from '../src/core/types';
import { HERO, apart, boxKerb, hit } from '../src/drive/shape';
import { DESIGNS } from '../src/car';
import { START, STREETS } from '../src/city/plan';
import { Drive } from '../src/drive/car';
import { createTraffic, parkedCars } from '../src/traffic';
import { Crash, PARKED, ROLLING, body, thing, type Body } from '../src/traffic/knock';
import { TURNS_FROM, beside } from '../src/traffic/network';
import { Traffic, hidden, type Car, type Kind, type Player } from '../src/traffic/sim';

const KINDS: Kind[] = [
  { id: 'cab', halfW: 0.94, halfL: 2.46, wheelbase: 2.85, weight: 4, parks: true }, { id: 'sedan', halfW: 0.93, halfL: 2.42, wheelbase: 2.83, weight: 4, parks: true },
  { id: 'suv', halfW: 0.98, halfL: 2.45, wheelbase: 2.88, weight: 3, parks: true }, { id: 'van', halfW: 1, halfL: 2.8, wheelbase: 3.4, weight: 1, parks: true },
];
const kerbside = (): Body[] => parkedCars(KINDS).map((c) => body(c.x, c.z, c.yaw, KINDS[c.kind].halfW, KINDS[c.kind].halfL, KINDS[c.kind].wheelbase));
const AV = 60, sedan = (x: number, z: number, yaw = 0) => body(x, z, yaw, 0.93, 2.42);
/** Lets a handful of cars slide out. Gives back the seconds until all stand. */
function settle(list: Body[], hold = ROLLING, dt = 1 / 60) { const crash = new Crash(list.map((b) => thing(b, hold))); let t = 0; crash.wake(); for (; t < 20 && crash.things.some((x) => x.free); t += dt) crash.step(dt, null); return t; }
const near = (a: Obstacle, b: Obstacle) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z) < 9;
const deepest = (list: Body[]) => { let d = 9; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (near(list[i], list[j])) d = Math.min(d, apart(list[i], list[j])); return d; };

describe('a blow', () => {
  it('pushes a car a few metres, less far across its wheels than along them, and it stops for good', () => {
    const across = sedan(AV, 50), along = sedan(AV, 50); across.knock.x = 5; along.knock.z = -5; const t = settle([across]); settle([along]);
    expect(t).toBeGreaterThan(0.6); expect(t).toBeLessThan(1.6); expect(across.x - AV).toBeGreaterThan(1.5); expect(across.x - AV).toBeLessThan(3); expect(50 - along.z).toBeGreaterThan(across.x - AV + 0.3); expect(across.knock).toEqual({ x: 0, z: 0, spin: 0 });
  });
  it('turns it the way the push says, and the turning dies down too', () => { const b = sedan(AV, 50); b.knock.spin = 2; b.knock.z = -4; settle([b]); expect(b.yaw).toBeGreaterThan(0.3); expect(b.yaw).toBeLessThan(2.5); });
  it('swallows a nudge, and is not impressed by nonsense', () => { const b = sedan(AV, 50), c = sedan(AV, 70); b.knock.x = 0.2; c.knock.x = NaN; settle([b, c]); expect([b.x, c.x]).toEqual([AV, AV]); expect(c.knock.x).toBe(0); });
  it('keeps the momentum of a rolling car and hands it on along a row', () => {
    // Nearly no friction, so that only the blows count.
    const a = sedan(AV, 60), b = sedan(AV, 50), c = sedan(AV, 44), ice = { along: 0.001, across: 0.001 }; a.speed = 8; a.knock.z = -2; const crash = new Crash([a, b, c].map((x) => thing(x, ice))); crash.wake(); expect(a.speed).toBe(0); expect(a.knock.z).toBeCloseTo(-10, 6);
    for (let i = 0; i < 180; i++) crash.step(1 / 60, null); expect(a.knock.z + b.knock.z + c.knock.z).toBeCloseTo(-10, 1); expect(c.knock.z).toBeLessThan(-2); expect(c.knock.z).toBeLessThanOrEqual(b.knock.z + 1e-6); expect(b.knock.z).toBeLessThanOrEqual(a.knock.z + 1e-6); expect(a.knock.z).toBeLessThan(0);
  });
  it('ends at the kerb', () => { const b = sedan(AV + 6, 50); b.knock.x = 9; b.knock.z = -3; settle([b]); expect(boxKerb(b)).toBeGreaterThan(-0.01); expect(boxKerb(b)).toBeLessThan(0.8); });
  it('makes a rammed row of parked cars shuffle', () => {
    const row = Array.from({ length: 5 }, (_, i) => sedan(AV + 8.9, 60 - i * 5.3)); row[0].knock.z = -9; settle(row, PARKED);
    for (const b of row) expect(boxKerb(b)).toBeGreaterThan(-0.01); expect(deepest(row)).toBeGreaterThan(-0.02); expect(60 - row[0].z).toBeGreaterThan(1); expect(60 - 5.3 - row[1].z).toBeGreaterThan(0.3); expect(row[4].z).toBeCloseTo(60 - 4 * 5.3, 1);
  });
  it('does not push into the player, who moves himself', () => { const b = sedan(AV, 50), him = sedan(AV, 44); b.knock.z = -8; const crash = new Crash([thing(b, ROLLING)]); crash.wake(); for (let i = 0; i < 200; i++) crash.step(1 / 60, him); expect(apart(b, him)).toBeGreaterThan(-0.01); expect(him.z).toBe(44); });
  it('ends alike at 30 and at 120 pictures a second', () => {
    const run = (hz: number) => { const list = [sedan(AV, 60, 0.3), sedan(AV + 1, 52), sedan(AV + 5, 50, 0.1)]; list[0].knock.z = -11; list[0].knock.spin = 1; settle(list, ROLLING, 1 / hz); return list; }, a = run(30), b = run(120);
    a.forEach((p, i) => { expect(Math.hypot(p.x - b[i].x, p.z - b[i].z)).toBeLessThan(0.05); expect(Math.abs(p.yaw - b[i].yaw)).toBeLessThan(0.02); });
  });
});

const lane = LANES.find((l) => l.way === 'n' && l.from.col === 2 && l.from.row === 3 && l.index === 0)!, street = LANES.find((l) => l.way === 'e' && l.from.row === 2 && l.from.col === 0)!;
/** Puts a car on a lane as if it had driven there. */
function put(c: Car, l: typeof lane, s: number, v: number) {
  const w = WAY[l.way], L = c.kind.wheelbase, x = l.x0 + w.x * s, z = l.z0 + w.z * s; Object.assign(c, { lane: l, turn: TURNS_FROM[l.id][0], onTurn: false, hold: false, s, v, off: 0, off0: 0, off1: 0, bay: null, stand: 0, daze: '', ox: 0, oz: 0, yaw: w.yaw, wait: 0, idle: 0 });
  c.rx = x - w.x * L; c.rz = z - w.z * L; c.x = x - (w.x * L) / 2; c.z = z - (w.z * L) / 2; Object.assign(c.body, { x: c.x, z: c.z, yaw: c.yaw, speed: v });
}
/** A few cars alone in the city, somebody watching from above the same place, so that nobody is taken away. */
function scene(n: number, still: Body[] = [], eye = { x: AV, z: 60 }) { const sim = new Traffic(KINDS, n, 3, still); let t = 0; sim.step(1 / 60, 0, eye, eye, null, []); return { sim, run(seconds: number, each?: (t: number, dt: number) => void, player: Player | null = null, walkers: Obstacle[] = [], hz = 60) { const end = t + seconds; while (t < end) { t += 1 / hz; sim.step(1 / hz, t, eye, eye, player, walkers); each?.(t, 1 / hz); } } }; }
/** How far a car stands from the middle of the nearest lane that goes its way. */
const astray = (c: Obstacle) => Math.min(...LANES.map((l) => { const w = WAY[l.way], s = (c.x - l.x0) * w.x + (c.z - l.z0) * w.z; return s < -30 || s > l.length + 30 || Math.abs(angle(c.yaw, w.yaw)) > 0.15 ? 99 : Math.abs((c.z - l.z0) * w.x - (c.x - l.x0) * w.z); }));

describe('a moving car that is hit', () => {
  it.each([[3, -2, 0.8], [-3, 1, -1.2], [1, -6, 0], [0, 5, 0.3], [4, 0, 2.2]])('carries on with its push (%f, %f, %f), blinks, and drives back without gliding sideways', (x, z, spin) => {
    const { sim, run } = scene(1), [c] = sim.cars; put(c, lane, 40, 7); run(0.3); const v = c.v; c.body.knock.x += x; c.body.knock.z += z; c.body.knock.spin += spin;
    run(1 / 60); expect(c.daze).toBe('slide'); expect(c.v).toBe(0); expect(c.body.speed).toBe(0); expect(c.body.knock.z).toBeCloseTo(z - v, 0); expect(c.left && c.right && c.brake).toBe(true);
    let waited = 0, glide = 0, edge = 9, jump = 0, q = { x: c.x, z: c.z, yaw: c.yaw, rx: c.rx, rz: c.rz, daze: c.daze };
    run(45, (_, dt) => {
      if (c.daze === 'wait') { waited += dt; expect(c.left && c.right).toBe(true); } edge = Math.min(edge, boxKerb(c.body)); const moved = Math.hypot(c.x - q.x, c.z - q.z);
      // The back axle only ever goes where the car points.
      if (c.daze === 'home' || (c.daze === '' && q.daze === '')) glide = Math.max(glide, Math.abs((c.rx - q.rx) * Math.cos(c.yaw) - (c.rz - q.rz) * Math.sin(c.yaw)) / dt); if (c.daze === 'wait' && q.daze === 'wait') expect(moved).toBe(0);
      jump = Math.max(jump, moved / dt); q = { x: c.x, z: c.z, yaw: c.yaw, rx: c.rx, rz: c.rz, daze: c.daze };
    });
    expect(waited).toBeGreaterThan(1.4); expect(waited).toBeLessThan(12); expect(c.daze).toBe(''); expect(glide).toBeLessThan(0.15); expect(edge).toBeGreaterThan(-0.02); expect(jump).toBeLessThan(14); expect(Math.abs(c.ox) + Math.abs(c.oz)).toBeLessThan(0.02); expect(c.v + c.wait).toBeGreaterThan(0.5); if (!c.onTurn) expect(astray(c.body)).toBeLessThan(0.3);
  });
  it('finds a way from wherever it was thrown, nearly always', () => {
    const r = rng(5); let lost = 0, slow = 0; const N = 60;
    for (let i = 0; i < N; i++) {
      const { sim, run } = scene(1, kerbside()), [c] = sim.cars; put(c, r.chance(0.5) ? lane : street, r.range(15, 75), r.range(0, 9)); c.body.knock.x = r.range(-9, 9); c.body.knock.z = r.range(-9, 9); c.body.knock.spin = r.range(-3, 3); let back = 0; run(30, (t) => { if (!back && c.daze === '') back = t; }); if (!back) lost++; else if (back > 15) slow++;
    }
    console.log('thrown', { lost, slow, of: N }); expect(lost).toBeLessThan(N * 0.2);
  });
  it('is gone round, and never holds up the others for ever', () => {
    for (const l of [lane, street]) {
      // Turned across the lane by a player who then stands in its way home.
      const { sim, run } = scene(2, [], { x: (l.x0 + l.x1) / 2, z: (l.z0 + l.z1) / 2 }), [a, b] = sim.cars; put(a, l, 50, 0); a.body.yaw += 1.5; a.body.knock.x = 0.3; put(b, l, 12, 7); const w = WAY[l.way]; let least = 9, past = 0; const hold = () => { a.rest = 2; };
      run(60, (t) => { if (a.daze === 'wait') hold(); least = Math.min(least, apart(a.body, b.body)); if (!past && ((b.x - a.x) * w.x + (b.z - a.z) * w.z > 8 || b.lane !== l)) past = t; }); expect(a.daze).toBe('wait'); expect(least).toBeGreaterThan(0.05); expect(past).toBeGreaterThan(0); expect(past).toBeLessThan(45);
    }
  });
  it('is put elsewhere once nobody sees it, when there is no way back', () => {
    const sim = new Traffic(KINDS, 1, 3, []), [c] = sim.cars, eye = { x: -178, z: -200 }; sim.step(1 / 60, 0, eye, eye, null, []); put(c, lane, 50, 0); const from = { x: c.x, z: c.z }; expect(hidden(eye.x, eye.z, c.x, c.z)).toBe(true); c.body.knock.x = 3; let t = 0, moved = 0;
    for (; t < 40; t += 1 / 60) { sim.step(1 / 60, t, from, eye, null, []); if (c.daze === 'wait') c.rest = 2; if (!moved && Math.hypot(c.x - from.x, c.z - from.z) > 20) moved = t; } expect(moved).toBeGreaterThan(10); expect(moved).toBeLessThan(30); expect(c.daze).toBe('');
  });
  it('comes to the same place at 30 and 120 pictures a second', () => {
    const run = (hz: number) => { const s = scene(1), [c] = s.sim.cars; put(c, lane, 40, 8); c.v = 8; c.body.knock.x = 3; c.body.knock.spin = 1.2; s.run(3, undefined, null, [], hz); return c; }, a = run(30), b = run(120); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.4); expect(Math.abs(a.yaw - b.yaw)).toBeLessThan(0.1);
  });
});

describe('a wild player', () => {
  it('may ram whom he likes for ten minutes: nobody ends up inside another car or on the pavement, and the city gets over it', () => {
    const still = kerbside(), sim = new Traffic(KINDS, 14, 7, still), r = rng(11), dt = 1 / 30, all = [...sim.cars.map((c) => c.body), ...still], him: Player = { x: AV, z: 60, yaw: 0, halfW: HERO.width / 2, halfL: HERO.length / 2, speed: 0, steer: 0, wheelbase: HERO.wheelbase }, eye = { x: 0, z: 0 };
    let blows = 0, worst = 9, rested = 9, edge = 9, on = 0, seen = 0, drive = 0, count = 0; const first = still.map((b) => ({ ...b })), ever = new Set<number>(), lost = () => still.flatMap((b, i) => (Math.hypot(b.x - first[i].x, b.z - first[i].z) > 0.3 ? [i] : []));
    for (let i = 0; i < 30 * 600; i++) {
      // A player without any physics: he turns up next to somebody and drives through him, flat out.
      const t = i * dt; if (i % 150 === 0) { const near = all.filter((b) => Math.hypot(b.x - him.x, b.z - him.z) < 220), b = r.pick(near.length ? near : all), a = r() * 6.28, v = r.range(3, 38); him.x = b.x + Math.sin(a) * 12; him.z = b.z + Math.cos(a) * 12; him.yaw = a; him.speed = v; him.steer = r.range(-0.1, 0.1); }
      if (i % 150 > 75) him.speed = 0; else for (let k = 0; k < 4; k++) { him.x -= (Math.sin(him.yaw) * him.speed * dt) / 4; him.z -= (Math.cos(him.yaw) * him.speed * dt) / 4; for (const b of all) { if (!near(b, him)) continue; const d = apart(him, b); if (d < 0) { blows++; him.x -= hit.nx * d; him.z -= hit.nz * d; const px = -Math.sin(him.yaw) * him.speed, pz = -Math.cos(him.yaw) * him.speed; b.knock.x += px * 0.5; b.knock.z += pz * 0.5; b.knock.spin += r.range(-2, 2); him.speed *= 0.6; } } }
      if (him.speed === 0) { him.x = 1000; } eye.x = Math.min(him.x, 170); eye.z = him.z; const focus = him.x > 500 ? { x: AV, z: 0 } : him; sim.step(dt, t, focus, focus, him.x > 500 ? null : him, []);
      if (i % 75 === 70) for (const k of lost()) ever.add(k);
      if (i % 5 === 0) {
        for (const c of sim.cars) { count++; if (!c.daze) drive++; } for (let a = 0; a < all.length; a++) { const A = all[a]; if (!Number.isFinite(A.x + A.z + A.yaw + A.knock.x)) throw new Error('NaN'); edge = Math.min(edge, boxKerb(A)); for (let b = a + 1; b < all.length; b++) if (near(A, all[b])) { const d = apart(A, all[b]); worst = Math.min(worst, d); if (i % 150 >= 145) rested = Math.min(rested, d); } }
      }
      for (const c of sim.cars) { if (c.daze === 'home') seen++; if (c.daze) on++; }
    }
    const shoved = ever.size, left = lost().length; console.log('wild', { blows, worst, rested, edge, home: seen, dazed: on, shoved, left, driving: drive / count });
    expect(blows).toBeGreaterThan(80); expect(rested).toBeGreaterThan(-0.04); expect(worst).toBeGreaterThan(-0.25); expect(edge).toBeGreaterThan(-0.05); expect(shoved).toBeGreaterThan(5); expect(left).toBeLessThan(shoved / 2); expect(drive / count).toBeGreaterThan(0.4);
  });
  it('coming the wrong way at 140 is braked for, and nobody drives into him by himself', () => {
    const { sim, run } = scene(1), [c] = sim.cars; put(c, lane, 20, 9); const w = WAY[lane.way], him: Player = { x: lane.x0 + w.x * 200, z: lane.z0 + w.z * 200, yaw: w.yaw + Math.PI, halfW: HERO.width / 2, halfL: HERO.length / 2, speed: 38, steer: 0.5, wheelbase: HERO.wheelbase }; let v = 9, least = 99;
    run(4.1, (_, dt) => { him.x -= w.x * 38 * dt; him.z -= w.z * 38 * dt; const d = (him.x - c.x) * w.x + (him.z - c.z) * w.z; if (d > 6) { least = Math.min(least, d); v = c.v; } }, him); expect(least).toBeLessThan(40); expect(v).toBeLessThan(8);
    // He stays there, across the lane.
    him.speed = 0; him.yaw = w.yaw + 1.5; him.x = c.x + w.x * 14; him.z = c.z + w.z * 14; c.v = 9; let gap = 9; run(20, () => { gap = Math.min(gap, apart(c.body, him)); }, him); expect(gap).toBeGreaterThan(0.1);
  });
});

describe('people on the pavement', () => {
  it('do not make a car in its lane brake, whichever way they run', () => {
    const go = (walkers: Obstacle[]) => { const { sim, run } = scene(1), [c] = sim.cars; put(c, lane, 15, 9); let slow = 99; run(5, () => { slow = Math.min(slow, c.v); }, null, walkers); return slow; };
    const outer = beside(lane)!, at = (out: number, s: number): Obstacle => ({ x: outer.x0 + out, z: outer.z0 - s, yaw: Math.PI / 2, halfW: 0.28, halfL: 0.28, speed: 4 }), free = go([]); expect(go([at(4.9, 40), at(5.5, 45), at(6.5, 50)])).toBeCloseTo(free, 3);
    expect(go([{ ...at(0, 45), x: lane.x0, speed: 0 }])).toBeLessThan(1); expect(NODES.length).toBe(20);
  });
});

describe('the part', () => {
  it('tells the fleet where a parked car has gone, only while it moves, and keeps the same bodies', () => {
    const moved: number[] = [], at = new Map<number, [number, number, number]>(), fleet = { object: {}, kinds: KINDS, park() {}, move: (i: number, x: number, z: number, yaw: number) => { moved.push(i); at.set(i, [x, z, yaw]); }, add: () => 0, place() {} } as unknown as Fleet;
    const part = createTraffic({} as Kit, fleet), eye = { x: AV, y: 0, z: 60 }, f = { dt: 1 / 60, t: 0, eye, focus: eye, car: null, vehicles: [], walkers: [] } as unknown as Frame; part.update!(f); const b = f.vehicles[14 + 9]; expect(moved).toEqual([]); expect(b.knock).toBeDefined(); b.knock!.x = -3; b.knock!.spin = 1;
    for (let i = 0; i < 300; i++) { f.t += f.dt; part.update!(f); } expect(f.vehicles[14 + 9]).toBe(b); expect(moved.length).toBeGreaterThan(5); expect(moved.length).toBeLessThan(120); expect(new Set(moved).has(9)).toBe(true); expect(at.get(9)).toEqual([b.x, b.z, b.yaw]);
  });
});

describe('the real car and the real traffic together', () => {
  const go = { throttle: 1, brake: 0, steer: 0, handbrake: false }, kind: Kind = { id: 'sedan', halfW: 0.93, halfL: 2.42, wheelbase: 2.83, weight: 1, parks: true };
  /** The car behind a parked one in the middle of the avenue, both with their own rules, as in the game. */
  const pushing = (q: (typeof DESIGNS)[number], fps: number, seconds: number) => {
    const b = body(START.x, 60, 0, 0.93, 2.42), sim = new Traffic([kind], 0, 1, [b]), d = new Drive(q.size, q.nature), me: Player = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0, speed: 0, steer: 0, wheelbase: q.size.wheelbase, drift: 0 }, eye = { x: START.x, z: 80 }, gaps: number[] = []; d.reset(START.x, 60 + 2.42 + q.size.length, 0);
    for (let i = 0; i < seconds * fps; i++) { d.step(1 / fps, go, [b], []); Object.assign(me, d.body); sim.step(1 / fps, i / fps, d.body, eye, me, []); if (d.state.bang!.n && i > (seconds - 1) * fps) gaps.push(apart(d.body, b)); } return { b, d, sim, gaps };
  };
  it('pushes a parked car along with the bumper on it, at any frame rate', () => {
    for (const q of DESIGNS) for (const fps of [30, 60]) { const { b, d, gaps } = pushing(q, fps, 3.5), name = q.id + ' ' + fps; expect(b.z, name).toBeLessThan(54); expect(d.state.speed, name).toBeGreaterThan(3); expect(gaps.reduce((s, g) => s + g, 0) / gaps.length, name).toBeLessThan(0.12); expect(Math.min(...gaps), name).toBeGreaterThan(-0.05); }
  });
  it('puts it back to its kerb when nobody is there to see it, and at once behind a cut', () => {
    for (const cut of [true, false]) {
      const { b, sim } = pushing(DESIGNS[0], 60, 2), away = b.z; expect(away).toBeLessThan(59); const near = { x: START.x, z: 75 }, far = { x: 60, z: STREETS[0].at + 60 }, wait = (at: { x: number; z: number }, s: number) => { for (let i = 0; i < s * 60; i++) sim.step(1 / 60, 10 + i / 60, at, at, null, []); };
      wait(near, 6); const stays = b.z; expect(Math.abs(stays - 60)).toBeGreaterThan(1); if (cut) sim.tidy(null); else { expect(hidden(far.x, far.z, b.x, b.z)).toBe(true); wait(far, 2); } expect([b.x, b.z, b.yaw]).toEqual([START.x, 60, 0]); wait(near, 1); expect(b.z).toBe(60);
    }
  });
});
