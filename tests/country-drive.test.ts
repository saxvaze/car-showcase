import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import type { Roads } from '../src/core/place';
import type { Controls, Frame } from '../src/core/types';
import { at, LENGTH, LIMIT, nearest, type Place, START, along } from '../src/country/course';
import { createRoads } from '../src/country/drive';
import { Land } from '../src/country/heights';
import { PlayerCamera } from '../src/drive/cameras';
import { Drive } from '../src/drive/car';
import { footprint, HERO } from '../src/drive/shape';
import { Cinema, choose } from '../src/motion/cinema';
import { rng } from '../src/core/math';

let land: Land, roads: Roads; beforeAll(() => { land = Land.flat(); roads = createRoads(land); });
const frame = (): Frame => ({ dt: 1 / 60, t: 0, eye: new THREE.Vector3(), focus: new THREE.Vector3(), car: null, vehicles: [], walkers: [] }), none: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }, place = (x: number, z: number): Place => nearest(x, z, { s: 0, d: 0, off: 0 });
const put = (s: number, d: number, back = false, speed = 0) => { const c = new Drive(HERO, {}, roads.bed), p = at(s); c.reset(p.x + Math.cos(p.yaw) * d, p.z - Math.sin(p.yaw) * d, p.yaw + (back ? Math.PI : 0), speed); return c; };

describe('the film driver on the country road', () => {
  for (const back of [false, true]) it(`goes all the way round ${back ? 'against' : 'with'} the metres and keeps to its lane`, () => {
    const c = put(START.s, back ? -1.75 : 1.75, back), pilot = roads.driver(), f = frame(), side = back ? -1 : 1; let gone = 0, last = START.s, worst = 0, slowest = 99, top = 0, g = 0;
    for (let i = 0; i < 60 * 1100 && gone < LENGTH; i++) { c.step(1 / 60, pilot.controls(c.state, f), [], []); const p = place(c.state.position.x, c.state.position.z); gone += along(last, p.s) * side; last = p.s; if (i > 300) { worst = Math.max(worst, Math.abs(p.d * side - 1.75)); slowest = Math.min(slowest, c.state.speed); top = Math.max(top, c.state.speed); g = Math.max(g, c.state.speed ** 2 * Math.abs(at(p.s).k)); } }
    expect(gone).toBeGreaterThanOrEqual(LENGTH); expect(worst).toBeLessThan(0.75); expect(slowest).toBeGreaterThan(3); expect(top).toBeGreaterThan(11); expect(g).toBeLessThan(3);
  }, 60000);
  it('finds back to its lane when the player left the car across the road', () => { const c = put(900, 0); c.reset(c.state.position.x, c.state.position.z, c.state.yaw + 1.45); const pilot = roads.driver(), f = frame(); for (let i = 0; i < 60 * 30; i++) c.step(1 / 60, pilot.controls(c.state, f), [], []); const p = place(c.state.position.x, c.state.position.z); expect(Math.abs(Math.abs(p.d) - 1.75)).toBeLessThan(0.5); expect(c.state.speed).toBeGreaterThan(6); });
});

describe('the car on the country road', () => {
  it('stays on the road whatever the player does, and never stops dead at its edge', () => {
    const r = rng(5), b = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 }; for (let n = 0; n < 24; n++) { const c = put(n * 337, 1.75, n % 2 > 0, 12), steer = r.range(-1, 1); for (let i = 0; i < 500; i++) { c.step(1 / 60, { ...none, throttle: 1, steer: i % 120 < 60 ? steer : -steer * 0.5 }, [], []); expect(roads.bed!.boxKerb(footprint(HERO, c.state.position.x, c.state.position.z, c.state.yaw, b))).toBeGreaterThan(-0.02); } expect(place(c.state.position.x, c.state.position.z).off).toBeLessThan(LIMIT); }
  });
  it('lies on the road as it climbs and leans', () => { for (let s = 0; s < LENGTH; s += 97) { const c = put(s, 1.75), p = at(s), q = c.state; expect(Math.abs(q.position.y - p.y)).toBeLessThan(0.25); expect(q.climb!).toBeCloseTo(Math.atan(p.rise), 1); } });
  it('is held on a hill, is slower uphill and quicker downhill, and always gets up', () => {
    let s = 0; for (let k = 0; k < LENGTH; k += 10) if (at(k).rise > at(s).rise && Math.abs(at(k).k) < 0.002) s = k; expect(at(s).rise).toBeGreaterThan(0.04);
    const rest = put(s, 1.75), from = rest.state.position.clone(); for (let i = 0; i < 300; i++) rest.step(1 / 60, none, [], []); expect(rest.state.position.distanceTo(from)).toBeLessThan(0.01);
    const go = (back: boolean) => { const c = put(s, back ? -1.75 : 1.75, back); for (let i = 0; i < 240; i++) c.step(1 / 60, { ...none, throttle: 0.7 }, [], []); return c.state.speed; }; expect(go(false)).toBeGreaterThan(3); expect(go(true)).toBeGreaterThan(go(false) + 1);
  });
});

describe('the cameras on the country road', () => {
  it('follow the car over hills and never go under ground or jump', () => {
    const c = put(4200, 1.75), pilot = roads.driver(), f = frame(), cam = new PlayerCamera(roads.bed), lens = new THREE.PerspectiveCamera(), was = new THREE.Vector3(); for (const mode of ['chase', 'low', 'bonnet'] as const) { cam.mode = mode; cam.next(); for (let i = 0; i < 1500; i++) { c.step(1 / 60, pilot.controls(c.state, f), [], []); cam.update(1 / 60, c.state, lens, f); const p = lens.position; expect(p.y).toBeGreaterThan(roads.bed!.height(p.x, p.z) + 0.3); expect(Math.abs(p.y - c.state.position.y)).toBeLessThan(4); if (i > 5) expect(p.distanceTo(was)).toBeLessThan(0.6); was.copy(p); } }
  });
  it('find takes everywhere, and more than one kind', () => {
    const stage = roads.stage!, r = rng(3), seen = new Set<string>(); for (let s = 0; s < LENGTH; s += 120) { const c = put(s, 1.75, false, 10).state, car = { x: c.position.x, y: c.position.y, z: c.position.z, yaw: c.yaw, v: 10, pitch: 0, roll: 0, heave: 0, climb: c.climb, bank: c.bank }, a = stage.foresee(car.x, car.z, car.yaw, 10, 0), k = choose(car, a, [], 0, [], r, stage); seen.add(k.shot); } expect(seen.size).toBeGreaterThan(6); expect(seen.has('towers')).toBe(false);
  });
  it('keep the filmed car in the picture', () => {
    const c = put(START.s, 1.75), pilot = roads.driver(), f = frame(), lens = new THREE.PerspectiveCamera(40, 16 / 9), film = new Cinema({ camera: lens, view: { look: { motionBlur: 1, focus: { at: 1, range: 1, size: 0 } } as never } }, roads.stage), v = new THREE.Vector3(); film.start(c.state); let out = 0, n = 0;
    for (let i = 0; i < 60 * 240; i++) { f.t += 1 / 60; c.step(1 / 60, pilot.controls(c.state, f), [], []); film.update(1 / 60, c.state, f); if (film.take!.shot === 'bonnet' || film.take!.shot === 'towers') continue; n++; v.copy(c.state.position).setY(c.state.position.y + 0.7); lens.updateMatrixWorld(); v.project(lens); if (Math.abs(v.x) > 1.25 || Math.abs(v.y) > 1.1 || v.z > 1) out++; expect(lens.position.y).toBeGreaterThan(roads.bed!.height(lens.position.x, lens.position.z) + 0.15); } expect(out / n).toBeLessThan(0.05);
  }, 30000);
});
