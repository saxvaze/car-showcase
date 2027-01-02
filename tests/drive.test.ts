import { describe, expect, it } from 'vitest';
import { AVENUES, BLOCKS, BOUNDS, LOTS, PLAZA, SPOTS, START, STREETS, kerbAt } from '../src/city/plan';
import { FELLED, THINGS } from '../src/city/street/layout';
import { DESIGNS } from '../src/car';
import { rng, turn } from '../src/core/math';
import type { Controls, Frame, Obstacle } from '../src/core/types';
import * as THREE from 'three/webgpu';
import { PlayerCamera, type CameraMode } from '../src/drive/cameras';
import { Drive } from '../src/drive/car';
import { deepest, laneNear, POSTED } from '../src/drive/solid';
import { Input } from '../src/drive/input';
import { Sound } from '../src/drive/sound';
import { HERO, apart, boxKerb, footprint, hit, kerb, pointBox, type Box } from '../src/drive/shape';

const go: Controls = { throttle: 1, brake: 0, steer: 0, handbrake: false }, rest: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }, halt: Controls = { ...rest, brake: 1 }, hand: Controls = { ...rest, handbrake: true }, polite: Controls = { ...go, careful: true };
const box = (): Box => ({ x: 0, z: 0, yaw: 0, halfW: 1, halfL: 1 }), bodyOf = (d: Drive) => footprint(HERO, d.state.position.x, d.state.position.z, d.state.yaw, box());
const run = (d: Drive, seconds: number, c: Controls | ((t: number) => Controls), each?: (t: number) => void, dt = 1 / 60, cars: Obstacle[] = [], people: Obstacle[] = []) => { const n = Math.round(seconds / dt); for (let i = 0; i < n; i++) { d.step(dt, typeof c === 'function' ? c(i * dt) : c, cars, people); each?.((i + 1) * dt); } };
const fresh = (x = START.x, z = START.z, yaw = START.yaw) => { const d = new Drive(HERO); d.reset(x, z, yaw); return d; };
const KMH = 3.6, COBRA = DESIGNS.find((d) => d.id === 'cobra-427')!;
/** On a road without end, for what needs more room than the city has. */
const rolling = (speed: number, x = START.x, z = START.z) => { const d = new Drive(HERO); d.reset(x, z, 0, speed); return d; };

describe('footprints', () => {
  it('knows the kerb exactly like the plan does', () => {
    const r = rng(1);
    for (let i = 0; i < 6000; i++) { const x = r.range(BOUNDS.x0 - 3, BOUNDS.x1 + 3), z = r.range(BOUNDS.z0 - 3, BOUNDS.z1 + 3), k = kerbAt(x, z), d = kerb(x, z); expect(d).toBeCloseTo(k.d, 6); if (k.d > -4 && k.d < 4) expect(Math.abs(k.nx * hit.nx + k.nz * hit.nz)).toBeGreaterThan(0.6); }
  });
  it('measures a flank against a round corner, not only the corners of the body', () => {
    // A long body lying across the corner of a block: only its flank is near.
    const c = { x: AVENUES[1].at + AVENUES[1].half + 5, z: STREETS[2].at + STREETS[2].half + 5 }, out = Math.SQRT1_2, far = 5 + 1 + 0.4;
    const d = boxKerb({ x: c.x - out * far, z: c.z - out * far, yaw: -Math.PI / 4, halfW: 1, halfL: 3 });
    expect(d).toBeCloseTo(0.4, 5);
  });
  it('measures boxes against boxes and points', () => {
    const a = { x: 0, z: 0, yaw: 0.3, halfW: 1, halfL: 3 };
    expect(apart(a, { x: 0, z: 0, yaw: 0.3, halfW: 1, halfL: 3 })).toBeLessThan(-1.9);
    expect(apart(a, { ...a, x: Math.cos(0.3) * 2.5, z: -Math.sin(0.3) * 2.5 })).toBeCloseTo(0.5, 5);
    expect(pointBox(Math.cos(0.3) * 1.7, -Math.sin(0.3) * 1.7, a)).toBeCloseTo(0.7, 5);
    expect(pointBox(0, 0, a)).toBeLessThan(0);
  });
  it('puts the longer tail behind the axles', () => { const b = footprint(HERO, 0, 0, 0, box()); expect(-(b.z - b.halfL) - HERO.wheelbase / 2).toBeCloseTo(0.93, 2); expect(b.z + b.halfL - HERO.wheelbase / 2).toBeCloseTo(1.48, 2); });
});

describe('the Cadillac on an open road', () => {
  it('is quick for its size: 50 km/h in a good three seconds, and no more than 110', () => {
    const d = fresh(AVENUES[1].at + 1.8, 300); let at50 = 0, top = 0; run(d, 20, go, (t) => { if (!at50 && d.state.speed * KMH >= 50) at50 = t; top = Math.max(top, d.state.speed * KMH); if (d.state.position.z < -200) d.reset(START.x, 300, 0, d.state.speed); });
    expect(at50).toBeGreaterThan(2.7); expect(at50).toBeLessThan(3.8); expect(top).toBeGreaterThan(103); expect(top).toBeLessThanOrEqual(110.5);
  });
  it('is left behind by the Cobra, which spins its wheels for a moment when it starts', () => {
    const a = fresh(), b = new Drive(COBRA.size, COBRA.nature); b.reset(START.x, START.z, 0); let spun = 0, calm = 0; run(a, 3, go, () => { calm = Math.max(calm, a.state.slip!); }); run(b, 3, go, () => { spun = Math.max(spun, b.state.slip!); });
    expect(b.state.speed).toBeGreaterThan(a.state.speed * 1.2); expect(spun).toBeGreaterThan(0.25); expect(calm).toBeLessThan(0.05); expect(b.state.slip!).toBeLessThan(0.1);
  });
  it('changes up through its four gears, softly', () => { const d = fresh(), gears = new Set<number>(); let last = 0, jerk = 0; run(d, 12, go, () => { gears.add(d.state.gear); jerk = Math.max(jerk, Math.abs(d.state.speed - last)); last = d.state.speed; }); expect([...gears]).toEqual([1, 2, 3, 4]); expect(jerk).toBeLessThan(6.5 / 60); });
  it('stops from 50 km/h in 12 to 17 metres', () => {
    const d = rolling(50 / KMH), from = d.state.position.z; while (d.state.speed > 0.02) d.step(1 / 60, halt, [], []);
    expect(from - d.state.position.z).toBeGreaterThan(12); expect(from - d.state.position.z).toBeLessThan(17);
  });
  it('lifts its nose under power, dips when braking and rocks back once', () => {
    const d = fresh(); let up = 0, down = 0; run(d, 3, go, () => { up = Math.max(up, d.state.pitch); }); expect(up).toBeGreaterThan(0.012); expect(up).toBeLessThan(0.05);
    while (d.state.speed > 0.01) { d.step(1 / 60, { ...halt, brake: 1 }, [], []); down = Math.min(down, d.state.pitch); } expect(down).toBeLessThan(-0.015); expect(down).toBeGreaterThan(-0.075);
    // After the stop: up past level once, clearly, and then calm.
    let back = 0; run(d, 1.2, { ...rest, brake: 0.4 }, () => { back = Math.max(back, d.state.pitch); }); expect(back).toBeGreaterThan(0.004);
    run(d, 1.5, { ...rest, brake: 0.4 }); let left = 0; run(d, 2, { ...rest, brake: 0.4 }, () => { left = Math.max(left, Math.abs(d.state.pitch)); }); expect(left).toBeLessThan(0.0035);
  });
  it('leans out of a bend and settles after', () => {
    const d = fresh(AVENUES[1].at + 1, 60, 0); let lean = 0; run(d, 2.2, go); run(d, 0.9, { ...go, throttle: 0.4, steer: 0.5 }, () => { lean = Math.max(lean, d.state.roll); });
    expect(d.state.yaw).toBeGreaterThan(0.05); expect(lean).toBeGreaterThan(0.02); expect(lean).toBeLessThan(0.09);
    run(d, 4, halt); expect(Math.abs(d.state.roll)).toBeLessThan(0.006);
  });
  it('floats over what lies in the road, but only while it moves', () => { const d = fresh(); let least = 0, most = 0; run(d, 9, { ...go, throttle: 0.5 }, () => { least = Math.min(least, d.state.heave); most = Math.max(most, d.state.heave); }); expect(most - least).toBeGreaterThan(0.008); expect(most - least).toBeLessThan(0.09); });
  it('turns in a circle of about fourteen metres', () => {
    // Between the middles of two crossings there is room for it only in a crossing: measured at walking pace.
    const d = fresh(AVENUES[1].at + 3, STREETS[2].at + 3, 0), xs: number[] = [], zs: number[] = [], w = HERO.track / 2, a = HERO.wheelbase / 2;
    run(d, 24, (t) => ({ ...rest, throttle: t < 1 ? 0.35 : d.state.speed < 1.4 ? 0.25 : 0, steer: 1 }), (t) => { if (t < 4) return; const { x, z } = d.state.position, c = Math.cos(d.state.yaw), s = Math.sin(d.state.yaw); xs.push(x + w * c - a * s); zs.push(z - w * s - a * c); });
    const wide = Math.max(...xs) - Math.min(...xs); expect(wide).toBeGreaterThan(13); expect(wide).toBeLessThan(15.2);
  });
  it('steers less the faster it goes, winds on gently and centres itself', () => {
    const slow = fresh(AVENUES[1].at, STREETS[2].at), fast = fresh(); run(slow, 1.6, { ...rest, steer: 1 }); expect(slow.state.steer).toBeGreaterThan(0.45);
    run(fast, 7, go); fast.step(1 / 60, { ...go, steer: 1 }, [], []); expect(fast.state.steer).toBeLessThan(0.02); run(fast, 0.8, { ...go, steer: 1 }); expect(fast.state.steer).toBeLessThan(0.09); run(fast, 0.9, go); expect(Math.abs(fast.state.steer)).toBeLessThan(0.006);
  });
  it('goes backwards after a stop, slowly, and only when asked firmly', () => {
    const d = fresh(); run(d, 2, go); run(d, 6, { ...rest, brake: 0.4 }); expect(d.state.speed).toBeCloseTo(0, 4); expect(d.state.reverse).toBe(false);
    run(d, 4, halt); expect(d.state.reverse).toBe(true); expect(d.state.speed).toBeLessThan(-1); expect(d.state.speed).toBeGreaterThan(-5.8);
    run(d, 4, go); expect(d.state.reverse).toBe(false); expect(d.state.speed).toBeGreaterThan(1);
  });
  it('comes to rest by itself and stays there', () => { const d = fresh(); run(d, 3, go); run(d, 40, rest); expect(d.state.speed).toBe(0); const z = d.state.position.z; run(d, 5, rest); expect(d.state.position.z).toBe(z); });
  it('drives alike at 30, 60 and 180 frames a second', () => {
    const at = (t: number, s: number) => t > s - 1e-6, plan = (t: number): Controls => ({ throttle: !at(t, 4) ? 1 : !at(t, 7) ? 0.3 : 0, brake: at(t, 8) ? 1 : 0, steer: at(t, 5) && !at(t, 6) ? 0.6 : 0, handbrake: false });
    const ends = [30, 60, 180].map((fps) => { const d = fresh(); run(d, 9, plan, undefined, 1 / fps); return d.state; });
    for (const e of ends.slice(1)) { expect(Math.hypot(e.position.x - ends[0].position.x, e.position.z - ends[0].position.z)).toBeLessThan(0.02); expect(Math.abs(turn(e.yaw, ends[0].yaw))).toBeLessThan(0.001); }
  });
  it('moves evenly between its inner steps', () => { const d = fresh(); run(d, 6, go); let last = d.state.position.z; const strides: number[] = []; run(d, 0.5, go, () => { strides.push(last - d.state.position.z); last = d.state.position.z; }, 1 / 144); for (let i = 1; i < strides.length; i++) expect(Math.abs(strides[i] / strides[i - 1] - 1)).toBeLessThan(0.004); });
});

describe('Space', () => {
  it('locks the back wheels: straight on it stays straight, and stops later than with the brakes', () => {
    const d = rolling(14), z = d.state.position.z; let slip = 0; const turned = () => d.state.spinRear!; run(d, 0.3, hand); const a = turned(); run(d, 0.5, hand, () => { slip = Math.max(slip, d.state.slip!); }); expect(turned() - a).toBeLessThan(0.3); expect(slip).toBeGreaterThan(0.7);
    run(d, 5, hand); expect(d.state.speed).toBe(0); expect(z - d.state.position.z).toBeGreaterThan(16); expect(z - d.state.position.z).toBeLessThan(26); expect(Math.abs(d.state.yaw)).toBeLessThan(0.001); const still = d.state.position.z; run(d, 2, hand); expect(d.state.position.z).toBe(still);
  });
  it('brings the tail round in a bend, and without it the tyres hold', () => {
    const a = rolling(14, 0, STREETS[2].at + 8), b = rolling(14, 0, STREETS[2].at + 8); let held = 0, slid = 0; run(a, 0.6, { ...rest, steer: 1 }, () => { held = Math.max(held, Math.abs(a.state.slide!)); }); run(b, 0.6, { ...hand, steer: 1 }, () => { slid = Math.max(slid, Math.abs(b.state.slide!)); });
    expect(held).toBeLessThan(0.6); expect(slid).toBeGreaterThan(2.5); expect(b.state.yaw).toBeGreaterThan(a.state.yaw * 1.4);
  });
  it('with the throttle it spins the wheels on the spot, smokes, and shoots off when let go', () => {
    const d = fresh(), e = fresh(), z = d.state.position.z; run(d, 2, { ...hand, throttle: 1 }); expect(z - d.state.position.z).toBeLessThan(5); expect(d.state.spinRear! - d.state.spin).toBeGreaterThan(40); expect(d.state.slip!).toBeGreaterThan(0.9); expect(d.state.rpm).toBeGreaterThan(0.6);
    run(d, 1, go); run(e, 1, go); expect(d.state.speed).toBeGreaterThan(e.state.speed * 1.15); run(d, 1, go); expect(d.state.slip!).toBeLessThan(0.1);
  });
  it('is a plain parking brake for the film car', () => { const d = rolling(6); let slide = 0; run(d, 4, { ...hand, careful: true, steer: 1 }, () => { slide = Math.max(slide, Math.abs(d.state.slide!)); }); expect(slide).toBeLessThan(0.3); expect(d.state.speed).toBe(0); });
});

describe('what the player hits', () => {
  const inside = (d: Drive) => deepest(footprint(d.size, d.state.position.x, d.state.position.z, d.state.yaw, box()));
  const loose = (x: number, z: number, yaw = 0, speed = 0): Obstacle => ({ x, z, yaw, halfW: 0.95, halfL: 2.4, speed, knock: { x: 0, z: 0, spin: 0 } });
  it('is not braked for anything: it goes into a car at full speed and pushes it away', () => {
    const o = loose(START.x + 0.3, START.z - 40), d = rolling(12); let before = 0; run(d, 4, go, () => { if (!d.state.bang!.n) { before = d.state.speed; expect(d.guarding).toBe(false); expect(d.state.brake).toBe(0); } if (d.state.bang!.n && o.knock!.z) { o.x += 1000; } }, 1 / 60, [o]);
    expect(before).toBeGreaterThan(13); expect(d.state.bang).toMatchObject({ n: 1, what: 'car' }); expect(d.state.bang!.force).toBeGreaterThan(4); expect(o.knock!.z).toBeLessThan(-5); expect(Math.hypot(d.state.bang!.x - START.x, 0)).toBeLessThan(1.3);
  });
  it('spins a car round that it catches at the corner', () => { const o = loose(START.x + 1.5, START.z - 12), d = rolling(12); while (!d.state.bang!.n) d.step(1 / 60, go, [o], []); run(d, 0.1, rest); expect(Math.abs(o.knock!.spin)).toBeGreaterThan(0.5); expect(Math.abs(d.state.yaw) + Math.abs(d.state.slide!)).toBeGreaterThan(0.05); });
  it('never gets more energy out of a crash than went in', () => {
    // Everything that moves and turns, ours and theirs, by the masses the blow reckons with. Places 3, 12 and 13 are the speeds ahead and of both axles.
    const r = rng(31), L = HERO.wheelbase, light = 1.2; let hits = 0;
    for (let i = 0; i < 400; i++) {
      const d = rolling(r.range(3, 30)), o = loose(START.x + r.range(-1.8, 1.8), START.z - r.range(6, 9), r.range(0, 7), r.range(-2, 9)), now = (d as unknown as { now: Float64Array }).now, k = o.knock!, turn = (o.halfL ** 2 + o.halfW ** 2) / 3;
      const all = () => now[3] ** 2 + ((now[12] + now[13]) / 2) ** 2 + ((now[12] - now[13]) / L) ** 2 * ((L * L) / 4) + ((k.x - Math.sin(o.yaw) * o.speed) ** 2 + (k.z - Math.cos(o.yaw) * o.speed) ** 2 + k.spin ** 2 * turn) / light; let before = all();
      for (let n = 0; n < 120 && !d.state.bang!.n; n++) { before = all(); d.step(1 / 120, rest, [o], []); } if (!d.state.bang!.n) continue; hits++; expect(all()).toBeLessThan(before * 1.01 + 0.05);
    } expect(hits).toBeGreaterThan(200);
  });
  it('stops dead at the wall of a house, and does not go in', () => {
    // Somewhere along the fronts nothing stands in between.
    let hits = 0; for (const q of DESIGNS) for (const b of BLOCKS.filter((k) => k.kind === 'lots')) for (let z = b.inner.z0 + 4; z < b.inner.z1 - 4 && hits < 6; z += 1) {
      if (POSTED.some((p) => p.x > b.kerb.x0 - 8 && p.x < b.inner.x0 + 1 && Math.abs(p.z - z) < 1.6)) continue; const d = new Drive(q.size, q.nature); d.reset(b.kerb.x0 - 8, z, -Math.PI / 2, 14); let worst = 0, kerbs = 0; run(d, 2, go, () => { worst = Math.min(worst, inside(d)); if (d.state.bang!.what === 'kerb') kerbs++; });
      hits++; expect(d.state.bang!.what).toBe('wall'); expect(kerbs).toBeGreaterThan(0); expect(worst).toBeGreaterThan(-0.01); expect(Math.abs(d.state.speed)).toBeLessThan(0.6); expect(d.state.position.y).toBeGreaterThan(0.1);
    } expect(hits).toBe(6);
  });
  it('knocks a parking meter over and drives on, but not at walking pace', () => {
    const t = THINGS.find((m) => m.kind === 'meter' && !m.down && POSTED.every((p) => p.thing === m || Math.abs(p.z - m.z) > 1.8 || Math.abs(p.x - m.x) > 6))!, along = Math.abs(Math.sin(t.yaw)) > 0.5, nx = -Math.sin(t.yaw), nz = -Math.cos(t.yaw); void along; const far = HERO.length / 2 + 3, d = new Drive(HERO), yaw = Math.atan2(nx, nz);
    d.reset(t.x + nx * (far - 2), t.z + nz * (far - 2), yaw); run(d, 4, { ...go, throttle: 0.05 }); if (!t.down) { expect(inside(d)).toBeGreaterThan(-0.01); } const n = FELLED.length; delete t.down;
    d.reset(t.x + nx * far, t.z + nz * far, yaw, 9); run(d, 0.5, rest); expect(FELLED.length).toBeGreaterThan(n); expect(t.down).toBeTruthy(); expect(t.down!.x * nx + t.down!.z * nz).toBeLessThan(-0.9); expect(d.state.speed).toBeGreaterThan(7.5);
  });
  it('keeps out of the Square', () => { const d = new Drive(HERO); d.reset(PLAZA.kerb.x0 - 9, (PLAZA.kerb.z0 + PLAZA.kerb.z1) / 2, -Math.PI / 2, 14); let least = 1; run(d, 3, go, () => { least = Math.min(least, boxKerb(bodyOf(d))); }); expect(least).toBeGreaterThan(-0.01); expect(d.state.bang!.what).toBe('wall'); });
  it('climbs a kerb with a jolt and lies on it as the ground does', () => {
    const b = BLOCKS.find((k) => k.kind === 'lots')!, d = new Drive(HERO); d.reset(b.kerb.x0 - 0.2, (b.kerb.z0 + b.kerb.z1) / 2, 0); let lean = 0; run(d, 0.5, rest, () => { lean = d.state.lie!.roll; }); expect(d.state.position.y).toBeGreaterThan(0.03); expect(d.state.position.y).toBeLessThan(0.12); expect(lean).toBeLessThan(-0.02);
  });
  // Crosswise between a lamp post and a house there is no way out but R; with this dice it happens once in a while.
  it('is never inside anything and next to never stuck, whatever is done to it', () => {
    for (const q of DESIGNS) {
      const r = rng(5), d = new Drive(q.size, q.nature), parked = SPOTS.filter((s) => s.taken).map((s) => loose(s.x, s.z, s.yaw)); for (const o of parked) delete o.knock; d.reset(START.x, START.z, 0); let c = { ...rest }, least = 0, still = 0, jump = 0; const p = { x: 0, z: 0 };
      for (let round = 0; round < 260; round++) {
        c = { throttle: r.chance(0.7) ? r.range(0.4, 1) : 0, brake: r.chance(0.2) ? 1 : 0, steer: r.chance(0.6) ? r.range(-1, 1) : 0, handbrake: r.chance(0.2) };
        for (let i = 0, n = r.int(20, 150); i < n; i++) { p.x = d.state.position.x; p.z = d.state.position.z; const v = Math.hypot(d.state.speed, d.state.slide!); d.step(1 / 60, c, parked, []); least = Math.min(least, inside(d)); jump = Math.max(jump, Math.hypot(d.state.position.x - p.x, d.state.position.z - p.z) - (v + 4) / 60); }
        if (round % 20 === 0) { const a = { x: d.state.position.x, z: d.state.position.z }; let far = 0; for (let k = 0; k < 16 && far < 3; k++) { const s = k % 4 < 2 ? 1 : -1, on = k % 2 ? go : halt; run(d, 2.2, { ...on, steer: on === go ? s : -s }, () => { far = Math.max(far, Math.hypot(d.state.position.x - a.x, d.state.position.z - a.z)); }, 1 / 60, parked); } if (far < 2) still++; }
      }
      expect(least, q.id).toBeGreaterThan(-0.06); expect(jump, q.id).toBeLessThan(0.2); expect(still, q.id).toBeLessThan(2); expect(Number.isFinite(d.state.yaw + d.state.speed + d.state.pitch)).toBe(true);
    }
  });
  it('finds a free lane for the film car', () => { const a = laneNear(AVENUES[1].at + 14, 60, []), b = footprint(HERO, a.x, a.z, a.yaw, box()); expect(Math.hypot(a.x - AVENUES[1].at - 14, a.z - 60)).toBeLessThan(20); expect(boxKerb(b)).toBeGreaterThan(0.5); const c = laneNear(AVENUES[1].at + 14, 60, [{ x: a.x, z: a.z, yaw: 0, halfW: 1, halfL: 2.4, speed: 0 }]); expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeGreaterThan(7); });
});

describe('what stops the film car', () => {
  const parked: Obstacle[] = SPOTS.filter((s) => s.taken).map((s) => ({ x: s.x, z: s.z, yaw: s.yaw, halfW: 0.95, halfL: 2.4, speed: 0 }));
  it('is eased to a stop in front of a kerb, without a bounce', () => {
    const d = fresh(AVENUES[1].at + 2, STREETS[2].at + 20, -Math.PI / 2); let least = 1, back = 0, hard = 0, last = 0; d.reset(AVENUES[1].at - 4, 60, -Math.PI / 2);
    run(d, 8, polite, () => { least = Math.min(least, boxKerb(bodyOf(d))); back = Math.min(back, d.state.speed); hard = Math.max(hard, last - d.state.speed); last = d.state.speed; });
    expect(least).toBeGreaterThan(-0.005); expect(back).toBeGreaterThan(-0.08); expect(d.state.speed).toBeLessThan(0.05); expect(hard * 60).toBeLessThan(40);
  });
  it('does not tremble when it is held against a kerb', () => {
    const d = fresh(AVENUES[1].at - 4, 60, -Math.PI / 2); run(d, 8, polite); const { x, z } = d.state.position, yaw = d.state.yaw; let off = 0, twist = 0; run(d, 3, polite, () => { off = Math.max(off, Math.hypot(d.state.position.x - x, d.state.position.z - z)); twist = Math.max(twist, Math.abs(turn(yaw, d.state.yaw))); });
    expect(off).toBeLessThan(0.01); expect(twist).toBeLessThan(0.002);
  });
  it('slides along a kerb it meets at a shallow angle and keeps going', () => {
    const d = fresh(AVENUES[3].at + 4, 60, -0.12); let least = 1; run(d, 11, { ...polite, throttle: 0.5 }, () => { least = Math.min(least, boxKerb(bodyOf(d))); }); expect(least).toBeGreaterThan(-0.005); expect(d.state.speed).toBeGreaterThan(3); expect(Math.abs(d.state.yaw)).toBeLessThan(0.03);
  });
  it('never crosses a kerb or another car, whatever is done to it, and is never stuck for good', () => {
    const r = rng(5), d = fresh(); let c: Controls = { ...rest }, least = 1, touch = 1, still = 0, jump = 0; const p = { x: 0, z: 0, yaw: 0 };
    for (let round = 0; round < 420; round++) {
      c = { throttle: r.chance(0.65) ? r.range(0.4, 1) : 0, brake: r.chance(0.3) ? 1 : 0, steer: r.chance(0.6) ? r.range(-1, 1) : 0, handbrake: r.chance(0.06), careful: true };
      const n = r.int(20, 150);
      for (let i = 0; i < n; i++) {
        p.x = d.state.position.x; p.z = d.state.position.z; p.yaw = d.state.yaw; d.step(1 / 60, c, parked, []); const b = bodyOf(d);
        least = Math.min(least, boxKerb(b)); for (const o of parked) if (Math.abs(o.x - b.x) + Math.abs(o.z - b.z) < 9) touch = Math.min(touch, apart(b, o)); jump = Math.max(jump, Math.hypot(d.state.position.x - p.x, d.state.position.z - p.z) - Math.abs(d.state.speed) / 60);
      }
      // Whatever corner it is in: rocking to and fro must get it going.
      if (round % 20 === 0) { const a = { x: d.state.position.x, z: d.state.position.z }; let far = 0; for (let k = 0; k < 16 && far < 3; k++) { const s = k % 4 < 2 ? 1 : -1, on = k % 2 ? go : halt; run(d, 2.2, { ...on, careful: true, steer: on === go ? s : -s }, () => { far = Math.max(far, Math.hypot(d.state.position.x - a.x, d.state.position.z - a.z)); }, 1 / 60, parked); } if (far < 2) still++; }
    }
    expect(least).toBeGreaterThan(-0.012); expect(touch).toBeGreaterThan(-0.012); expect(jump).toBeLessThan(0.05); expect(still).toBe(0);
  });
  it('stops behind a car that stands in its lane', () => {
    const o: Obstacle = { x: START.x, z: START.z - 60, yaw: 0, halfW: 0.95, halfL: 2.4, speed: 0 }, d = fresh(); let hard = 0, last = 0, near = 9; run(d, 14, polite, () => { hard = Math.max(hard, last - d.state.speed); last = d.state.speed; near = Math.min(near, apart(bodyOf(d), o)); }, 1 / 60, [o]);
    expect(near).toBeGreaterThan(0); expect(near).toBeLessThan(0.8); expect(hard * 60).toBeLessThan(8.5);
  });
});

describe('people always win against the film car', () => {
  const person = (x: number, z: number, yaw = 0, speed = 0): Obstacle => ({ x, z, yaw, halfW: 0.28, halfL: 0.28, speed }), clear = (d: Drive, p: Obstacle) => pointBox(p.x, p.z, bodyOf(d)) - 0.28;
  it('stops by itself in front of somebody, at full throttle, and waits', () => {
    const d = fresh(), p = person(START.x + 0.4, START.z - 70); let near = 9, hard = 0, last = 0; run(d, 14, polite, () => { near = Math.min(near, clear(d, p)); hard = Math.max(hard, last - d.state.speed); last = d.state.speed; }, 1 / 60, [], [p]);
    expect(near).toBeGreaterThan(0.5); expect(near).toBeLessThan(2.5); expect(d.state.speed).toBe(0); expect(hard * 60).toBeLessThan(8); expect(d.state.brake).toBeGreaterThan(0.2);
    p.x += 6; run(d, 3, polite, undefined, 1 / 60, [], [p]); expect(d.state.speed).toBeGreaterThan(2);
  });
  it('also stops when going backwards', () => { const d = fresh(), p = person(START.x, START.z + 9); let near = 9; run(d, 9, { ...halt, careful: true }, () => { near = Math.min(near, clear(d, p)); }, 1 / 60, [], [p]); expect(near).toBeGreaterThan(0.3); expect(d.state.position.z - START.z).toBeGreaterThan(1.5); });
  it('drives past somebody on the pavement', () => { const d = fresh(), p = person(AVENUES[1].at + 10.6, START.z - 40); run(d, 9, polite, undefined, 1 / 60, [], [p]); expect(d.state.speed * KMH).toBeGreaterThan(50); });
  it('never moves into anybody, however wildly people and driver behave', () => {
    const r = rng(9), d = fresh(); let c: Controls = { ...rest }, worst = 9;
    const crowd = Array.from({ length: 14 }, () => person(0, 0));
    const drop = (p: Obstacle) => { for (let i = 0; i < 40; i++) { const a = r.range(0, 7), l = r.range(5, 32); p.x = d.state.position.x + Math.sin(a) * l; p.z = d.state.position.z + Math.cos(a) * l; if (kerb(p.x, p.z) > -1 && clear(d, p) > 3.5) break; } p.yaw = r.range(0, 7); p.speed = r.chance(0.7) ? r.range(0.6, 1.6) : 0; };
    crowd.forEach(drop);
    for (let round = 0; round < 500; round++) {
      c = { throttle: r.chance(0.75) ? 1 : 0, brake: r.chance(0.25) ? 1 : 0, steer: r.chance(0.5) ? r.range(-1, 1) : 0, handbrake: false, careful: true };
      for (let i = 0, n = r.int(20, 90); i < n; i++) {
        // They walk where they like, but nobody walks into the metal: that would be their doing, not the car's.
        for (const p of crowd) { const x = p.x, z = p.z, was = clear(d, p); p.x -= (Math.sin(p.yaw) * p.speed) / 60; p.z -= (Math.cos(p.yaw) * p.speed) / 60; if (clear(d, p) < 0.45 && clear(d, p) < was) { p.x = x; p.z = z; p.yaw += 1.5; } if (Math.hypot(p.x - d.state.position.x, p.z - d.state.position.z) > 40) drop(p); }
        d.step(1 / 60, c, [], crowd); for (const p of crowd) worst = Math.min(worst, clear(d, p));
      }
    }
    expect(worst).toBeGreaterThan(0.05);
  });
});

describe('the camera', () => {
  it('never enters a house, whatever the mouse does and wherever the car stands', () => {
    const f = { vehicles: [], walkers: [] } as unknown as Frame, eye = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 900), r = rng(8); let inside = 0, low = 9, far = 0;
    for (const mode of ['chase', 'low', 'bonnet', 'cabin'] as CameraMode[]) for (let k = 0; k < 40; k++) {
      const a = r.pick(AVENUES).at, s = r.pick(STREETS).at, d = fresh(a + r.range(-9, 9), s + r.range(-30, 30), r.range(-3, 3)), cam = new PlayerCamera(); cam.mode = mode; cam.zoom(900);
      for (let i = 0; i < 180; i++) { cam.drag(r.range(-40, 40), r.range(-18, 18)); d.step(1 / 60, { ...go, throttle: 0.4, steer: Math.sin(i / 40 + k) }, [], []); cam.update(1 / 60, d.state, eye, f); const p = eye.position; if (LOTS.some((l) => Math.abs(p.x - l.x) < l.w / 2 + 0.1 && Math.abs(p.z - l.z) < l.d / 2 + 0.1)) inside++; low = Math.min(low, p.y); far = Math.max(far, p.distanceTo(d.state.position)); }
    }
    expect(inside).toBe(0); expect(low).toBeGreaterThan(0.29); expect(far).toBeLessThan(13.5);
  });
  it('comes home after a look around, and never jumps while driving', () => {
    const f = { vehicles: [], walkers: [] } as unknown as Frame, eye = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 900), d = fresh(), cam = new PlayerCamera(), was = new THREE.Vector3(); let jump = 0; for (let i = 0; i < 60; i++) { d.step(1 / 60, go, [], []); cam.update(1 / 60, d.state, eye, f); } cam.drag(500, 0);
    for (let i = 0; i < 600; i++) { d.step(1 / 60, { ...go, throttle: 0.25 }, [], []); cam.update(1 / 60, d.state, eye, f); if (i) jump = Math.max(jump, was.distanceTo(eye.position)); was.copy(eye.position); }
    const back = new THREE.Vector3(Math.sin(d.state.yaw), 0, Math.cos(d.state.yaw)), off = eye.position.clone().sub(d.state.position).setY(0).normalize(); expect(off.dot(back)).toBeGreaterThan(0.99); expect(jump).toBeLessThan(0.45);
  });
});

describe('the hands', () => {
  const press = (t: EventTarget, type: string, code: string, more = {}) => t.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, ...more }));
  it('drives with letters and arrows, and forgets held keys when a menu opens', () => {
    const t = new EventTarget(), i = new Input(t); press(t, 'keydown', 'KeyW'); press(t, 'keydown', 'ArrowLeft'); expect(i.controls()).toMatchObject({ throttle: 1, brake: 0, steer: 1 }); press(t, 'keyup', 'KeyW'); expect(i.controls().throttle).toBe(0);
    i.enabled = false; expect(i.controls().steer).toBe(0); i.enabled = true; expect(i.controls().steer).toBe(0); press(t, 'keydown', 'KeyS'); t.dispatchEvent(new Event('blur')); expect(i.controls().brake).toBe(0);
  });
  it('holds the horn, and presses everything else once', () => {
    const t = new EventTarget(), i = new Input(t), heard: string[] = []; i.on('horn', (d) => heard.push(d ? 'on' : 'off')).on('camera', () => heard.push('camera')); press(t, 'keydown', 'KeyH'); press(t, 'keydown', 'KeyH', { repeat: true }); press(t, 'keyup', 'KeyH'); press(t, 'keydown', 'KeyC'); press(t, 'keyup', 'KeyC'); press(t, 'keydown', 'KeyC', { metaKey: true }); press(t, 'keydown', 'KeyH'); i.enabled = false;
    expect(heard).toEqual(['on', 'off', 'camera', 'on', 'off']); i.dispose();
  });
});

it('the sound keeps quiet, and keeps calm, until somebody has clicked', () => {
  const s = new Sound(); s.volume = 0.4; s.update(0.016, fresh().state, { t: 0, vehicles: [], eye: new THREE.Vector3() } as unknown as Frame, { muted: false }); s.horn(true); s.horn(false); s.shutter(new THREE.Vector3()); expect(s.volume).toBe(0.4); s.dispose();
});
