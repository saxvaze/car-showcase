import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { AVENUES, BLOCKS, START, STREETS, kerbAt } from '../src/city/plan';
import { NIGHT } from '../src/core/engine';
import { DAY } from '../src/country/day';
import { rng } from '../src/core/math';
import type { Frame, Look, Obstacle } from '../src/core/types';
import { Drive } from '../src/drive/car';
import { Pilot } from '../src/drive/pilot';
import { HERO, pointBox } from '../src/drive/shape';
import { Cinema, SHOTS, choose, foresee, type Car, type ShotName, type Take } from '../src/motion/cinema';
import { GarageCamera, garageShots, type GarageView } from '../src/motion/garage';
import { parkedCars } from '../src/traffic';
import { Traffic, type Kind, type Player } from '../src/traffic/sim';

const KINDS: Kind[] = [{ id: 'cab', halfW: 0.94, halfL: 2.46, wheelbase: 2.85, weight: 4, parks: true }, { id: 'suv', halfW: 0.98, halfL: 2.45, wheelbase: 2.88, weight: 3, parks: true }];
const parked: Obstacle[] = parkedCars(KINDS).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, halfW: KINDS[c.kind].halfW, halfL: KINDS[c.kind].halfL, speed: 0 }));
const world = () => ({ camera: new THREE.PerspectiveCamera(42, 16 / 9, 0.15, 1500), view: { look: structuredClone(NIGHT) as Look } });
const car = (more: Partial<Car> = {}): Car => ({ x: START.x, z: 200, yaw: 0, v: 6.5, pitch: 0, roll: 0, heave: 0, ...more });

/** The crew on a real tour. */
function film(minutes: number, each: (c: Cinema, d: Drive, f: Frame, cut: boolean, before: { take: Take; age: number } | null) => void) {
  const d = new Drive(HERO), pilot = new Pilot(), sim = new Traffic(KINDS, 14, 5), dt = 1 / 30, vehicles = [...sim.cars.map((c) => c.body), ...parked], w = world(), c = new Cinema(w), player: Player = { ...d.body, steer: 0, wheelbase: HERO.wheelbase }; d.reset(START.x, START.z, 0);
  const f = { dt, t: 0, vehicles, walkers: [], car: d.state } as unknown as Frame; c.start(d.state); let last: Take | null = null, age = 0;
  for (let i = 0; i < (minutes * 60) / dt; i++) { f.t = i * dt; d.step(dt, pilot.controls(d.state, f), vehicles, []); Object.assign(player, d.body, { steer: d.state.steer }); sim.step(dt, f.t, d.body, w.camera.position, player, []); c.update(dt, d.state, f); each(c, d, f, c.take !== last, last && { take: last, age }); last = c.take; age = c.age; }
  return c;
}

describe('what the road does next', () => {
  it('sees the bend of the tour and the light before it', () => {
    const a = foresee(START.x, 205, 0, 6.5, 0); expect(a.way).toBe('n'); expect(a.straight).toBe(true); expect(a.run).toBeGreaterThan(170); expect(a.bend).toBe(-1); expect(a.road).toBe(AVENUES[1].at);
    const b = foresee(20, STREETS[2].at + 2, -Math.PI / 2, 6, 0); expect(b.way).toBe('e'); expect(b.bend).toBe(1); expect(b.run).toBeLessThan(40);
  });
  it('knows a red light and a green one', () => { const all = Array.from({ length: 30 }, (_, t) => foresee(START.x, 150, 0, 6, t).halt); expect(all.some((h) => h === Infinity)).toBe(true); expect(all.some((h) => h < 6)).toBe(true); });
});

describe('the choice', () => {
  const green = { way: 'n' as const, straight: true, run: 160, bend: 0, halt: Infinity, road: AVENUES[1].at }, many = (a: typeof green, c: Car, line: number, recent: ShotName[] = []) => { const r = rng(4); return Array.from({ length: 300 }, () => choose(c, a, [], line, recent, r)); };
  it('puts nobody at the kerb when the car will stand', () => { for (const t of many({ ...green, halt: 3 }, car(), 0)) expect(SHOTS[t.shot].fixed ?? false).toBe(false); for (const t of many({ ...green, halt: 0 }, car({ v: 0 }), 0)) expect(SHOTS[t.shot].fixed ?? false).toBe(false); });
  it('uses every kind of shot on a long green road', () => { const seen = new Set(many(green, car(), 0).map((t) => t.shot)); for (const n of ['low', 'lead', 'wheel', 'bonnet', 'crane', 'kerb', 'tail', 'long', 'towers'] as ShotName[]) expect(seen.has(n), n).toBe(true); expect(seen.has('arc')).toBe(false); });
  it('does not repeat itself and does not cross the line', () => { for (const t of many(green, car(), -1, ['low', 'lead'])) { expect(['low', 'lead']).not.toContain(t.shot); if (!SHOTS[t.shot].neutral) expect(t.side).toBe(-1); expect(t.dur).toBeGreaterThanOrEqual(4.9); expect(t.dur).toBeLessThanOrEqual(9); } });
  it('does not drive a camera into the car beside us', () => { const beside: Obstacle = { x: START.x - 2.9, z: 200, yaw: 0, halfW: 1, halfL: 2.5, speed: 6.5 }; const r = rng(8); for (let i = 0; i < 200; i++) { const t = choose(car(), green, [beside], 0, [], r); if (t.shot === 'wheel') expect(t.side).toBe(1); } });
});

describe('twelve minutes of film', () => {
  it('is never inside anything, never jumps the line, and cuts like a film', () => {
    const used = new Map<string, number>(), lengths: number[] = [], bad = { wall: 0, kerb: 0, car: 0, own: 0, under: 0, lost: 0, line: 0, size: 0 }, r = new THREE.Vector3(), v = new THREE.Vector3(); let side = 0, stoodAtKerb = 0, worst = '';
    const ends: Record<string, number[]> = {}; let near = 0;
    film(12, (c, d, f, cut, before) => {
      if (cut && before && SHOTS[before.take.shot].fixed && before.age > 5) (ends[before.take.shot] ??= []).push(+near.toFixed(1)); near = c.world.camera.position.distanceTo(d.state.position);
      const p = c.world.camera.position, k = c.take!, s = d.state; if (cut) { used.set(k.shot, (used.get(k.shot) ?? 0) + 1); if (before) lengths.push(before.age); const now = SHOTS[k.shot].neutral ? 0 : k.side; if (side && now && now !== side) bad.line++; side = now; }
      if (BLOCKS.some((b) => b.kind !== 'promenade' && p.x > b.inner.x0 && p.x < b.inner.x1 && p.z > b.inner.z0 && p.z < b.inner.z1)) bad.wall++; if (kerbAt(p.x, p.z).d < 0.1 && k.shot !== 'bonnet') { bad.kerb++; worst = k.shot; } if (p.y < 0.2) bad.under++; if (!(c.world.view.look.focus.size > 0)) bad.size++;
      if (p.y < 1.7 && f.vehicles.some((o) => pointBox(p.x, p.z, o) < 0.05) && k.shot !== 'bonnet') { bad.car++; worst = k.shot; } if (k.shot !== 'bonnet' && p.y < 1.4 && pointBox(p.x, p.z, d.body) < 0.2) bad.own++;
      // Is the car in the picture?
      if (k.shot !== 'bonnet' && k.shot !== 'towers') { c.world.camera.getWorldDirection(r); v.set(d.body.x - p.x, 0.7 - p.y, d.body.z - p.z); const far = v.length(); if (far > 6 && r.dot(v.normalize()) < Math.cos(0.2)) { bad.lost++; worst = k.shot; } }
      if (SHOTS[k.shot].fixed && Math.abs(s.speed) < 0.3 && c.age > 3) stoodAtKerb++;
    });
    const early = lengths.filter((l) => l < 4.8).length; console.log('ends', JSON.stringify(ends)); console.log('film', bad, worst, Object.fromEntries(used), 'cuts', lengths.length, 'early', early, 'mean', (lengths.reduce((a, b) => a + b, 0) / lengths.length).toFixed(1), 'longest', Math.max(...lengths).toFixed(1));
    expect(bad).toEqual({ wall: 0, kerb: 0, car: 0, own: 0, under: 0, lost: 0, line: 0, size: 0 }); expect(used.size).toBe(10); expect(Math.max(...lengths)).toBeLessThan(9.2); expect(early / lengths.length).toBeLessThan(0.12); expect(stoodAtKerb).toBeLessThan(60); expect(Math.min(...ends.crane)).toBeGreaterThan(3); expect(Math.min(...ends.long)).toBeGreaterThan(6);
  }, 60000);
  it('films with a long shutter and hands the short one of the driver back', () => { const w = world(), c = new Cinema(w), d = new Drive(HERO), f = { dt: 1 / 60, t: 0, vehicles: [], walkers: [] } as unknown as Frame, mine = w.view.look.motionBlur; d.reset(START.x, START.z, 0); c.start(d.state); for (let i = 0; i < 5; i++) c.update(1 / 60, d.state, f); expect(w.view.look.motionBlur).toBeGreaterThan(0.6); c.stop(); expect(w.view.look.motionBlur).toBe(mine); });
  // At 140 km/h and 60 pictures a second, a thing 3 m beside the car crosses 267 of 1080 lines from one picture to the next.
  it('leaves the roadside readable for the driver at full speed', () => { for (const look of [NIGHT, DAY]) { expect(267 * look.motionBlur * 0.5).toBeLessThan(15); expect(look.motionBlur).toBeGreaterThan(0); } });
  it('leaves the lens as it found it', () => { const w = world(), c = new Cinema(w), d = new Drive(HERO), f = { dt: 1 / 60, t: 0, vehicles: [], walkers: [] } as unknown as Frame; d.reset(START.x, START.z, 0); c.start(d.state); for (let i = 0; i < 30; i++) c.update(1 / 60, d.state, f); expect(w.view.look.focus.size).toBeGreaterThan(0); c.stop(); expect(w.view.look.focus).toEqual(NIGHT.focus); expect(w.view.look.motionBlur).toBe(NIGHT.motionBlur); expect(w.camera.fov).toBe(42); });
});

describe('the showroom camera', () => {
  const outside = (c: THREE.PerspectiveCamera, yaw: number) => c.position.y > 1.6 || pointBox(c.position.x, c.position.z, { x: 0, z: 0, yaw, halfW: 1.03, halfL: 2.9 }) > 0.25;
  it('walks from every place to every other, outside the car and inside the hall', () => {
    for (const a of Object.keys(garageShots) as GarageView[]) for (const b of Object.keys(garageShots) as GarageView[]) { const cam = new THREE.PerspectiveCamera(), yaw = 0.7, g = new GarageCamera(cam, () => yaw), last = new THREE.Vector3(); g.goTo(a, 0.01); g.update(0.1); g.goTo(b, 2.2); last.copy(cam.position); let fast = 0; for (let i = 0; i < 150; i++) { g.update(1 / 60); fast = Math.max(fast, last.distanceTo(cam.position) * 60); last.copy(cam.position); expect(outside(cam, yaw), `${a} to ${b}`).toBe(true); expect(Math.abs(cam.position.x)).toBeLessThan(12.5); expect(cam.position.y).toBeLessThan(4.7); } expect(fast, `${a} to ${b}`).toBeLessThan(22); }
  });
  it('holds the hand within its limits and glides to rest', () => { const cam = new THREE.PerspectiveCamera(), g = new GarageCamera(cam); g.goTo('wheel', 0.01); g.update(0.1); for (let i = 0; i < 80; i++) { g.drag(60, -40); g.zoom(-100); g.update(1 / 60); } for (let i = 0; i < 60; i++) g.update(1 / 60); expect(cam.position.y).toBeGreaterThan(0.19); expect(outside(cam, 0)).toBe(true); const p = cam.position.clone(); g.update(1 / 60); expect(p.distanceTo(cam.position)).toBeLessThan(0.01); });
  it('puts "front" in front of the grille wherever the table stands', () => { for (const yaw of [0, 1, 2.5, -2]) { const cam = new THREE.PerspectiveCamera(), g = new GarageCamera(cam, () => yaw); g.goTo('front', 0.01); g.update(0.1); expect(-cam.position.x * Math.sin(yaw) - cam.position.z * Math.cos(yaw)).toBeGreaterThan(5); } });
});
