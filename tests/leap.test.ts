import { describe, expect, it } from 'vitest';
import { WATER_X, kerbAt } from '../src/city/plan';
import { clamp, rng, turn } from '../src/core/math';
import type { Obstacle } from '../src/core/types';
import { Drive } from '../src/drive/car';
import { HERO, footprint, pointBox } from '../src/drive/shape';
import { BONES } from '../src/people/bones';
import { CAST } from '../src/people/cast';
import { BODY, DASH, wall, type Wheels } from '../src/people/flee';
import { ankleOf } from '../src/people/gait';
import { Person, type Habit } from '../src/people/person';
import { Bones } from '../src/people/rig';
import { Crowd, PATHS, type Walker } from '../src/people/rules';
import { parked } from './help/tour';

/** A car without mercy: it steers at people, over kerbs and along house fronts, slides and spins, as hard as tyres allow. */
class Wild {
  readonly car = { x: -58, z: 100, yaw: 0, halfW: 1.02, halfL: 2.86, speed: 0, vx: 0, vz: 0 } satisfies Wheels;
  private r; private left = 0; private spin = 0; private way = 0; private top = 10; private slide = false; private prey: Walker | null = null; v = 8; private dir = 0; private stuck = 0;
  constructor(seed: number, readonly most: number) { this.r = rng(seed); }
  step(dt: number, all: readonly Walker[]) {
    const { car: c, r } = this; this.left -= dt;
    if (this.left < 0) { this.left = r.range(0.5, 3); this.top = r.chance(0.12) ? 0 : r.range(2, this.most); this.slide = r.chance(0.35); this.way = r.range(-2.5, 2.5); const near = all.filter((w) => Math.hypot(w.x - c.x, w.z - c.z) < 60); this.prey = near.length && r.chance(0.85) ? r.pick(near) : null; }
    this.v += clamp(this.top - this.v, -9 * dt, 7 * dt); const want = this.prey ? Math.atan2(-(this.prey.x - c.x), -(this.prey.z - c.z)) : this.dir + 0.3, most = Math.min(2, 10 / Math.max(this.v, 1)); this.dir += clamp(turn(this.dir, want) * 3, -most, most) * dt;
    const spin = this.slide && this.v > 3 ? this.way : clamp(turn(c.yaw, this.dir) * 4, -2.5, 2.5) * Math.min(1, this.v / 4); this.spin += clamp(spin - this.spin, -12 * dt, 12 * dt); c.yaw += this.spin * dt;
    c.vx = -Math.sin(this.dir) * this.v; c.vz = -Math.cos(this.dir) * this.v; c.x += c.vx * dt; c.z += c.vz * dt;
    // Out of the walls again, and along them.
    for (let round = 0; round < 6; round++) { let deep = 0, nx = 0, nz = 0; const co = Math.cos(c.yaw), s = Math.sin(c.yaw); for (let i = 0; i < 16; i++) { const k = (i % 4) / 4, e = i >> 2, [u, w] = [[-1 + 2 * k, -1], [1, -1 + 2 * k], [1 - 2 * k, 1], [-1, 1 - 2 * k]][e], x = c.x + u * c.halfW * co + w * c.halfL * s, z = c.z - u * c.halfW * s + w * c.halfL * co, d = wall(x, z); if (d < deep) { deep = d; nx = (wall(x + 0.01, z) - d) / 0.01; nz = (wall(x, z + 0.01) - d) / 0.01; } } if (!deep) break; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; c.x -= nx * deep; c.z -= nz * deep; const into = c.vx * nx + c.vz * nz; if (into < 0) { c.vx -= nx * into * 1.1; c.vz -= nz * into * 1.1; this.v = Math.hypot(c.vx, c.vz); if (this.v > 0.01) this.dir = Math.atan2(-c.vx, -c.vz); this.stuck++; } }
    c.speed = -Math.sin(c.yaw) * c.vx - Math.cos(c.yaw) * c.vz;
  }
}
/** Lets it loose on the crowd and counts what may not happen. */
function hunt(o: { seed: number; most: number; dt: number; minutes: number; vehicles?: Obstacle[] }) {
  const crowd = new Crowd(28, o.seed), wild = new Wild(o.seed * 7 + 1, o.most), { car } = wild, seen = { gap: 9, wall: 9, river: 9, fast: 0, pulled: 0, caught: 0, far: 0, steps: 0, leaps: 0, frights: 0, pave: 0, other: 9, bad: 0 }; const was = crowd.all.map(() => ({ x: 0, z: 0, air: 0, late: -9 }));
  for (let i = 0; i < (o.minutes * 60) / o.dt; i++) {
    wild.step(o.dt, crowd.all); crowd.all.forEach((w, k) => { was[k].x = w.x; was[k].z = w.z; was[k].air = w.air; }); if (kerbAt(car.x, car.z).d < 0) seen.pave++;
    crowd.step({ t: i * o.dt, dt: o.dt, focus: car, eye: { x: car.x + Math.sin(car.yaw) * 8, z: car.z + Math.cos(car.yaw) * 8 }, car, vehicles: o.vehicles ?? [] }); seen.steps++;
    crowd.all.forEach((w, k) => {
      if (![w.x, w.z, w.vx, w.vz, w.yaw, w.air].every(Number.isFinite)) seen.bad++; seen.gap = Math.min(seen.gap, pointBox(w.x, w.z, car) - BODY); seen.wall = Math.min(seen.wall, wall(w.x, w.z)); seen.river = Math.min(seen.river, WATER_X - w.x); for (const v of o.vehicles ?? []) if (Math.abs(v.x - w.x) < 5 && Math.abs(v.z - w.z) < 5) seen.other = Math.min(seen.other, pointBox(w.x, w.z, v));
      if (w.air > 0 && !was[k].air) seen.leaps++; if (w.moved) return; const m = Math.hypot(w.x - was[k].x, w.z - was[k].z); seen.far = Math.max(seen.far, m); seen.fast = Math.max(seen.fast, m / o.dt); if (m > DASH * 1.15 * o.dt) { seen.pulled++; if (i * o.dt - was[k].late > 1) seen.caught++; was[k].late = i * o.dt; }
    });
  }
  seen.frights = crowd.all.reduce((n, w) => n + w.frights, 0); return seen;
}

describe('a car without mercy', () => {
  for (const [name, o] of Object.entries({ 'at a stroll': { seed: 1, most: 12, dt: 1 / 60, minutes: 4 }, 'at full speed': { seed: 2, most: 40, dt: 1 / 60, minutes: 5 }, 'on a slow computer': { seed: 3, most: 40, dt: 1 / 20, minutes: 9 }, 'between parked cars': { seed: 4, most: 30, dt: 1 / 30, minutes: 5, vehicles: parked } })) it(name + ' hits nobody', () => {
    const s = hunt(o); expect(s.bad).toBe(0); expect(s.gap).toBeGreaterThanOrEqual(0); expect(s.wall).toBeGreaterThan(0.1); expect(s.river).toBeGreaterThan(0.5); expect(s.other).toBeGreaterThan(0.2);
    // It did try, on the pavement too, and they saw it coming.
    expect(s.pave).toBeGreaterThan(s.steps * 0.1); expect(s.frights).toBeGreaterThan(40); expect(s.leaps).toBeGreaterThan(20);
    // Hardly ever somebody has to be pulled out of the way, and never further than half the length of the car.
    expect(s.pulled / (s.steps * 28)).toBeLessThan(0.002); expect(s.far).toBeLessThan(3);
  });
});

/** One car and one crowd, with everybody where the test wants them. */
const scene = (place: (w: Walker, i: number) => { x: number; z: number } | null) => {
  const crowd = new Crowd(8, 3), car = { x: 0, z: 0, yaw: 0, halfW: 1.02, halfL: 2.86, speed: 0, vx: 0, vz: 0 } satisfies Wheels, q = { t: 0, dt: 1 / 60, focus: { x: -58, z: 60 }, eye: { x: -58, z: 70 }, car: null as Wheels | null, vehicles: [] as Obstacle[] };
  crowd.step(q); crowd.all.forEach((w, i) => { const p = place(w, i); if (p) Object.assign(w, p, { vx: 0, vz: 0, mate: null, state: 'stop', left: 99, act: 'none' }); }); q.car = car; return { crowd, car, q };
};

describe('the car of the game', () => {
  it('chases people with the pedal down and the handbrake, and gets nobody', () => {
    for (const seed of [1, 2]) {
      const dt = 1 / 60, r = rng(seed), d = new Drive(HERO, { top: 39, pull: 1.35 }), s = d.state, crowd = new Crowd(28, seed), car = { x: 0, z: 0, yaw: 0, halfW: 1, halfL: 2.8, speed: 0, vx: 0, vz: 0 } satisfies Wheels; d.reset(-58, 150, 0, 5); let left = 0, prey = crowd.all[0], gap = 9, pulled = 0, c = { throttle: 1, brake: 0, steer: 0, handbrake: false };
      for (let i = 0; i < 60 * 120; i++) {
        left -= dt; if (left < 0) { left = r.range(0.4, 2.5); const near = crowd.all.filter((w) => Math.hypot(w.x - s.position.x, w.z - s.position.z) < 50); if (near.length) prey = r.pick(near); const back = Math.abs(s.speed) < 1 && r.chance(0.4); c = { throttle: back || r.chance(0.15) ? 0 : 1, brake: back ? 1 : 0, steer: 0, handbrake: r.chance(0.2) }; }
        c.steer = clamp(turn(s.yaw, Math.atan2(-(prey.x - s.position.x), -(prey.z - s.position.z))) * 3, -1, 1); d.step(dt, c, [], []); const x = car.x, z = car.z; footprint(HERO, s.position.x, s.position.z, s.yaw, car); car.speed = s.speed; if (i) { car.vx = (car.x - x) / dt; car.vz = (car.z - z) / dt; }
        const was = crowd.all.map((w) => [w.x, w.z]); crowd.step({ t: i * dt, dt, focus: car, eye: { x: car.x, z: car.z + 8 }, car, vehicles: [] }); crowd.all.forEach((w, k) => { gap = Math.min(gap, pointBox(w.x, w.z, car) - BODY); if (!w.moved && Math.hypot(w.x - was[k][0], w.z - was[k][1]) > DASH * 1.15 * dt) pulled++; });
      }
      expect(gap).toBeGreaterThanOrEqual(0); expect(pulled).toBeLessThan(40); expect(crowd.all.reduce((n, w) => n + w.frights, 0)).toBeGreaterThan(10);
    }
  });
});

describe('manners in front of a car', () => {
  it('a calm car in its lane frightens nobody', () => {
    for (const v of [3, 8, 13]) { const crowd = new Crowd(28, 5), car = { x: -58.2, z: 225, yaw: 0, halfW: 1.03, halfL: 2.86, speed: v } as Obstacle; let fast = 0; const zebra = () => crowd.all.some((w) => w.path.zebra && kerbAt(w.x, w.z).d > -0.5 && Math.abs(w.z - car.z) < 60); for (let t = 0; t < 420 / v; t += 1 / 60) { if (v < 5 || !zebra()) car.z -= (car.speed = v) / 60; else car.speed = 0; crowd.step({ t, dt: 1 / 60, focus: car, eye: { x: car.x, z: car.z + 9 }, car, vehicles: [] }); fast = Math.max(fast, ...crowd.all.map((w) => Math.hypot(w.vx, w.vz))); } expect(crowd.all.reduce((n, w) => n + w.frights, 0), `${v} m/s`).toBe(0); expect(fast).toBeLessThan(3.6); }
  });
  it('who stands in its way drops everything, is out of it in time, looks after it and walks on', () => {
    const { crowd, car, q } = scene((_, i) => (i ? null : { x: -47.5, z: 60 })), w = crowd.all[0]; w.act = 'photo'; w.actLeft = 6; car.x = -47.4; car.z = 110; car.speed = 30; car.vz = -30; let close = 9, air = 0, quick = 0;
    for (let i = 0; i < 60 * 9; i++) { q.t += 1 / 60; car.z -= 0.5; const x = w.x, z = w.z; crowd.step(q); close = Math.min(close, pointBox(w.x, w.z, car) - BODY); quick = Math.max(quick, Math.hypot(w.x - x, w.z - z) * 60); if (w.air) air++; if (i === 110) { expect(w.act).toBe('none'); expect(w.eyes).toBe('car'); expect(w.state).toBe('stop'); } }
    expect(close).toBeGreaterThan(0.1); expect(air).toBeGreaterThan(15); expect(quick).toBeLessThan(DASH + 0.1); expect(w.state).toBe('walk'); expect(w.astray).toBe(false); expect(Math.hypot(w.vx, w.vz)).toBeGreaterThan(0.6);
  });
  it('one that crawls makes them step aside, no more', () => {
    const { crowd, car, q } = scene((_, i) => (i ? null : { x: -47.5, z: 60 })), w = crowd.all[0]; car.x = -47.4; car.z = 68; car.speed = 1; car.vz = -1; let quick = 0;
    for (let i = 0; i < 60 * 12; i++) { q.t += 1 / 60; car.z -= 1 / 60; crowd.step(q); quick = Math.max(quick, Math.hypot(w.vx, w.vz)); expect(pointBox(w.x, w.z, car)).toBeGreaterThanOrEqual(BODY); } expect(w.frights).toBe(0); expect(quick).toBeLessThan(2.6);
  });
  it('they walk round one that stands on the pavement', () => {
    for (const yaw of [0, 0.6, Math.PI / 2]) { const { crowd, car, q } = scene(() => null), w = crowd.all[0], p = PATHS.find((e) => !e.zebra && Math.abs(e.a.x + 47.4) < 0.3 && e.b.x === e.a.x && Math.min(e.a.z, e.b.z) < 40 && Math.max(e.a.z, e.b.z) > 80)!, north = p.a.z < p.b.z ? p.a : p.b; Object.assign(w, { x: -47.4, z: 75, vx: 0, vz: -1, yaw: 0, state: 'walk', path: p, to: north, mate: null, shopIn: 99, act: 'none', bored: 99 }); w.next = north.paths.find((e) => e !== p)!; car.x = -47.6; car.z = 62; car.yaw = yaw; let quick = 0;
      for (let i = 0; i < 60 * 30 && w.z > 54; i++) { q.t += 1 / 60; crowd.step(q); quick = Math.max(quick, Math.hypot(w.vx, w.vz)); } expect(w.z, `yaw ${yaw}`).toBeLessThan(54.1); expect(w.frights).toBe(0); expect(quick).toBeLessThan(2.6); }
  });
  it('a car that was pushed onto the pavement hits nobody either', () => {
    const { crowd, car, q } = scene((_, i) => ({ x: -47.5 + (i % 3) * 0.7, z: 52 + i * 1.5 })), cab: Obstacle = { x: -56, z: 60, yaw: 0.3, halfW: 0.94, halfL: 2.46, speed: 0, knock: { x: 11, z: -2, spin: 1.5 } }; car.x = -62; car.z = 60; q.vehicles = [cab]; const k = cab.knock!;
    for (let i = 0; i < 240; i++) { q.t += 1 / 60; cab.x += k.x / 60; cab.z += k.z / 60; cab.yaw += k.spin / 60; if (wall(cab.x + 2, cab.z) < 0) k.x = 0; for (const a of ['x', 'z', 'spin'] as const) k[a] *= 0.985; crowd.step(q); for (const w of crowd.all) if (!w.moved) expect(pointBox(w.x, w.z, cab)).toBeGreaterThanOrEqual(BODY - 1e-9); }
  });
});

describe('a body in a leap', () => {
  it('keeps its feet under it, its legs whole and its numbers sane', () => {
    const habits: Habit[] = ['free', 'pockets', 'umbrella', 'strap'], out = new Float32Array(BONES * 12), crowd = new Crowd(28, 9), wild = new Wild(77, 30), { car } = wild, seen = { reach: 0, off: 0, step: 0, low: 9, high: 0, pelvis: 9 }; let pops = 0; const many = crowd.all.map((w, i) => new Person(CAST[i % 4], new Bones(CAST[i % 4].frame, CAST[i % 4].hang, CAST[i % 4].thigh), 1, habits[i % 4], i, w, () => 0)), was = crowd.all.map(() => null as number[] | null), fresh = crowd.all.map(() => 3);
    for (let i = 0; i < 60 * 50; i++) {
      wild.step(1 / 60, crowd.all); crowd.step({ t: i / 60, dt: 1 / 60, focus: car, eye: { x: car.x, z: car.z + 8 }, car, vehicles: [] });
      for (const w of crowd.all) {
        if (w.id > 11) continue; const p = many[w.id] as Person & { at: { x: number; z: number } }; p.at ??= { x: w.x, z: w.z }; if (w.moved) { p.put(w); fresh[w.id] = 3; } p.doing.look = w.eyes === 'car' ? [car.x, 0.8, car.z] : null; p.move(w, 1 / 60); p.body.write(out, 0); const pulled = Math.hypot(w.x - p.at.x, w.z - p.at.z) > 0.13; p.at.x = w.x; p.at.z = w.z; if (!out.every(Number.isFinite)) throw new Error('not a number');
        for (const [f, n] of [[p.gait.L, 'footL'], [p.gait.R, 'footR']] as const) { const a = ankleOf(f, p.legs), b = p.body.spot(n); seen.reach = Math.max(seen.reach, Math.hypot(a[0] - w.x, a[2] - w.z)); seen.off = Math.max(seen.off, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); seen.low = Math.min(seen.low, b[1]); }
        const y = p.body.spot('pelvis')[1]; seen.high = Math.max(seen.high, y); seen.pelvis = Math.min(seen.pelvis, y); const h = ['footL', 'footR', 'handL', 'handR'].flatMap((n) => { const s = p.body.spot(n as 'footL'); return [s[0] - w.x, s[1], s[2] - w.z]; }), o = was[w.id]; if (o && !pulled) for (let k = 0; k < 12; k += 3) { const d = Math.hypot(h[k] - o[k], h[k + 1] - o[k + 1], h[k + 2] - o[k + 2]); if (k < 6) seen.step = Math.max(seen.step, d); else if (d > 0.12) pops++; } was[w.id] = fresh[w.id]-- > 0 ? null : h;
      }
    }
    expect(seen.reach).toBeLessThan(0.85); expect(seen.off).toBeLessThan(0.06); expect(seen.step).toBeLessThan(0.3); expect(seen.low).toBeGreaterThan(0.05); expect(seen.high).toBeLessThan(1.3); expect(seen.pelvis).toBeGreaterThan(0.45); expect(pops).toBeLessThan(30);
  });
});
