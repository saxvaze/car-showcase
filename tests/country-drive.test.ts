import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import type { Roads } from '../src/core/place';
import type { Controls, Frame } from '../src/core/types';
import { at, LENGTH, nearest, type Place, START, along } from '../src/country/course';
import { createRoads } from '../src/country/drive';
import { Land } from '../src/country/heights';
import { RIVER, riverAt, SITES } from '../src/country/sites';
import { rooted, sow } from '../src/country/sow';
import { markers, POST, railed, Stand } from '../src/country/stand';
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
  it('may leave the road, and is never inside anything out there, nor in the water', () => {
    const r = rng(5), b = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 }; let out = 0, blows = 0; for (let n = 0; n < 60; n++) {
      const c = put(n * 137, 1.75, n % 2 > 0, 22), steer = r.range(-1, 1); for (let i = 0; i < 700; i++) { c.step(1 / 60, { ...none, throttle: 1, steer: i % 160 < 110 ? steer : -steer * 0.6, handbrake: i % 200 > 170 }, [], []); const s = c.state; expect(Number.isFinite(s.position.x + s.position.y + s.yaw + s.speed)).toBe(true); expect(Math.abs(s.speed)).toBeLessThan(40); expect(roads.bed!.deepest(footprint(HERO, s.position.x, s.position.z, s.yaw, b))).toBeGreaterThan(-0.06); }
      if (place(c.state.position.x, c.state.position.z).off > 8) out++; blows += c.state.bang!.n;
    } expect(out).toBeGreaterThan(15); expect(blows).toBeGreaterThan(20);
  }, 60000);
  it('is stopped by a house, a guard rail and the river, and lays a marker post flat', () => {
    const run = (x: number, z: number, yaw: number, v: number) => { const c = new Drive(HERO, {}, roads.bed); c.reset(x, z, yaw, v); for (let i = 0; i < 240; i++) c.step(1 / 60, { ...none, throttle: 0.6 }, [], []); return c.state; };
    const barn = SITES.find((s) => s.id === 'barn')!, h = run(barn.x + Math.sin(barn.yaw + Math.PI) * 16, barn.z + Math.cos(barn.yaw + Math.PI) * 16, barn.yaw + Math.PI, 14); expect(Math.hypot(h.position.x - barn.x, h.position.z - barn.z)).toBeGreaterThan(8); expect(h.bang!.what).toBe('wood');
    let s = 0; while (!(railed(land, s, 1) && railed(land, s + 40, 1))) s += 5; const p = at(s + 10), rail = run(p.x, p.z, p.yaw - 0.5, 16); expect(place(rail.position.x, rail.position.z).d).toBeLessThan(4.9); expect(rail.bang!.n).toBeGreaterThan(0);
    const i = Math.round(RIVER.length * 0.55), q = RIVER[i], w = RIVER[i + 1], yaw = Math.atan2(-(w.z - q.z), w.x - q.x), wet = run(q.x + Math.sin(yaw) * 22, q.z + Math.cos(yaw) * 22, yaw, 12); expect(riverAt(wet.position.x, wet.position.z).off).toBeGreaterThan(5); expect(wet.bang!.what).toBe('earth');
    const stand = new Stand(land), here = createRoads(land, stand); let fell = 0; stand.watch('post', () => { fell++; }); const m = markers(land).find((k) => k.s > 300 && k.side > 0)!, a = at(m.s - 14), c = new Drive(HERO, {}, here.bed); c.reset(a.x + Math.cos(a.yaw) * POST, a.z - Math.sin(a.yaw) * POST, a.yaw, 15); for (let k = 0; k < 90; k++) c.step(1 / 60, none, [], []); expect(fell).toBe(1); expect(c.state.speed).toBeGreaterThan(8);
  });
  it('holds less and rolls more heavily in the grass', () => {
    const far = at(900), yaw = far.yaw - Math.PI / 2, x = far.x + Math.cos(far.yaw) * 30, z = far.z - Math.sin(far.yaw) * 30, grass = new Drive(HERO, {}, { ...roads.bed!, deepest: () => 0 }), road = put(900, 1.75, false, 20); grass.reset(x, z, yaw, 20); for (let i = 0; i < 60; i++) { grass.step(1 / 60, none, [], []); road.step(1 / 60, none, [], []); } expect(grass.state.loose).toBeCloseTo(1); expect(road.state.loose).toBe(0); expect(grass.state.speed).toBeLessThan(road.state.speed - 1);
  });
  it('comes back to the nearest lane from anywhere, facing about the same way', () => {
    const r = rng(8), b = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 }; for (let n = 0; n < 200; n++) { const p = at(r() * LENGTH), x = p.x + r.range(-600, 600), z = p.z + r.range(-600, 600), yaw = r.range(-4, 4), to = roads.lane(x, z, yaw, []); expect(roads.bed!.boxKerb(footprint(HERO, to.x, to.z, to.yaw, b))).toBeGreaterThan(0.3); expect(roads.bed!.deepest(b)).toBe(0); expect(Math.cos(to.yaw - yaw)).toBeGreaterThan(-0.01); }
    const p = at(500); expect(roads.lane(p.x, p.z, p.yaw, [{ x: p.x, z: p.z, yaw: 0, halfW: 1, halfL: 2.5, speed: 0 }])).not.toMatchObject({ x: roads.lane(p.x, p.z, p.yaw, []).x });
  });
  it('knows what was sown: trunks and big stones stand, shrubs give way, and none of it is on the road', () => {
    const spots = sow(land); let solid = 0, soft = 0; for (const k in spots) for (const p of rooted(k, spots[k])) { if (p.thing) soft++; else solid++; expect(land.away(p.x, p.z)).toBeGreaterThan(4.9); } expect(solid).toBeGreaterThan(2000); expect(soft).toBeGreaterThan(500);
  });
  it('lies on the road as it climbs and leans', () => { for (let s = 0; s < LENGTH; s += 97) { const c = put(s, 1.75), p = at(s), q = c.state; expect(Math.abs(q.position.y - p.y)).toBeLessThan(0.25); expect(q.lie!.pitch).toBeCloseTo(Math.atan(p.rise), 1); } });
  it('is held on a hill, is slower uphill and quicker downhill, and always gets up', () => {
    let s = 0; for (let k = 0; k < LENGTH; k += 10) if (at(k).rise > at(s).rise && Math.abs(at(k).k) < 0.002) s = k; expect(at(s).rise).toBeGreaterThan(0.04);
    const rest = put(s, 1.75), from = rest.state.position.clone(); for (let i = 0; i < 300; i++) rest.step(1 / 60, none, [], []); expect(rest.state.position.distanceTo(from)).toBeLessThan(0.01);
    const go = (back: boolean) => { const c = put(s, back ? -1.75 : 1.75, back); for (let i = 0; i < 240; i++) c.step(1 / 60, { ...none, throttle: 0.7 }, [], []); return c.state.speed; }; expect(go(false)).toBeGreaterThan(3); expect(go(true)).toBeGreaterThan(go(false) + 1);
  });
});

describe('the cameras on the country road', () => {
  it('follow the car over hills and never go under ground or jump', () => {
    const c = put(4200, 1.75), pilot = roads.driver(), f = frame(), cam = new PlayerCamera(roads.bed), lens = new THREE.PerspectiveCamera(), was = new THREE.Vector3(); for (const mode of ['chase', 'low', 'bonnet', 'cabin'] as const) { cam.mode = mode; cam.next(); for (let i = 0; i < 1500; i++) { c.step(1 / 60, pilot.controls(c.state, f), [], []); cam.update(1 / 60, c.state, lens, f); const p = lens.position; expect(p.y).toBeGreaterThan(roads.bed!.height(p.x, p.z) + 0.3); expect(Math.abs(p.y - c.state.position.y)).toBeLessThan(4); if (i > 5) expect(p.distanceTo(was)).toBeLessThan(0.6); was.copy(p); } }
  });
  it('find takes everywhere, and more than one kind', () => {
    const stage = roads.stage!, r = rng(3), seen = new Set<string>(); for (let s = 0; s < LENGTH; s += 120) { const c = put(s, 1.75, false, 10).state, car = { x: c.position.x, y: c.position.y, z: c.position.z, yaw: c.yaw, v: 10, pitch: 0, roll: 0, heave: 0, climb: c.lie!.pitch, bank: -c.lie!.roll }, a = stage.foresee(car.x, car.z, car.yaw, 10, 0), k = choose(car, a, [], 0, [], r, stage); seen.add(k.shot); } expect(seen.size).toBeGreaterThan(6); expect(seen.has('towers')).toBe(false);
  });
  it('keep the filmed car in the picture', () => {
    const c = put(START.s, 1.75), pilot = roads.driver(), f = frame(), lens = new THREE.PerspectiveCamera(40, 16 / 9), film = new Cinema({ camera: lens, view: { look: { motionBlur: 1, focus: { at: 1, range: 1, size: 0 } } as never } }, roads.stage), v = new THREE.Vector3(); film.start(c.state); let out = 0, n = 0;
    for (let i = 0; i < 60 * 240; i++) { f.t += 1 / 60; c.step(1 / 60, pilot.controls(c.state, f), [], []); film.update(1 / 60, c.state, f); if (film.take!.shot === 'bonnet' || film.take!.shot === 'towers') continue; n++; v.copy(c.state.position).setY(c.state.position.y + 0.7); lens.updateMatrixWorld(); v.project(lens); if (Math.abs(v.x) > 1.25 || Math.abs(v.y) > 1.1 || v.z > 1) out++; expect(lens.position.y).toBeGreaterThan(roads.bed!.height(lens.position.x, lens.position.z) + 0.15); } expect(out / n).toBeLessThan(0.05);
  }, 30000);
});
