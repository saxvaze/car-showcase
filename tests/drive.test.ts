import { describe, expect, it } from 'vitest';
import { AVENUES, BOUNDS, LOTS, SPOTS, START, STREETS, kerbAt } from '../src/city/plan';
import { rng, turn } from '../src/core/math';
import type { Controls, Frame, Obstacle } from '../src/core/types';
import * as THREE from 'three/webgpu';
import { PlayerCamera, type CameraMode } from '../src/drive/cameras';
import { Drive } from '../src/drive/car';
import { Input } from '../src/drive/input';
import { Sound } from '../src/drive/sound';
import { HERO, apart, boxKerb, footprint, hit, kerb, pointBox, type Box } from '../src/drive/shape';

const go: Controls = { throttle: 1, brake: 0, steer: 0, handbrake: false }, rest: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }, halt: Controls = { ...rest, brake: 1 };
const box = (): Box => ({ x: 0, z: 0, yaw: 0, halfW: 1, halfL: 1 }), bodyOf = (d: Drive) => footprint(HERO, d.state.position.x, d.state.position.z, d.state.yaw, box());
const run = (d: Drive, seconds: number, c: Controls | ((t: number) => Controls), each?: (t: number) => void, dt = 1 / 60, cars: Obstacle[] = [], people: Obstacle[] = []) => { const n = Math.round(seconds / dt); for (let i = 0; i < n; i++) { d.step(dt, typeof c === 'function' ? c(i * dt) : c, cars, people); each?.((i + 1) * dt); } };
const fresh = (x = START.x, z = START.z, yaw = START.yaw) => { const d = new Drive(HERO); d.reset(x, z, yaw); return d; };
const KMH = 3.6;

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
  it('takes about six seconds to 50 km/h and never does more than 60', () => {
    const d = fresh(); let at50 = 0, top = 0; run(d, 24, go, (t) => { if (!at50 && d.state.speed * KMH >= 50) at50 = t; top = Math.max(top, d.state.speed); });
    expect(at50).toBeGreaterThan(5.2); expect(at50).toBeLessThan(6.8); expect(top * KMH).toBeGreaterThan(57); expect(top * KMH).toBeLessThanOrEqual(60.5);
    expect(d.state.position.x).toBeCloseTo(START.x, 3);
  });
  it('changes up twice, softly', () => { const d = fresh(), gears = new Set<number>(); let last = 0, jerk = 0; run(d, 12, go, () => { gears.add(d.state.gear); jerk = Math.max(jerk, Math.abs(d.state.speed - last)); last = d.state.speed; }); expect([...gears]).toEqual([1, 2, 3]); expect(jerk).toBeLessThan(4 / 60); });
  it('stops from 40 km/h in 12 to 18 metres', () => {
    const d = fresh(); while (d.state.speed * KMH < 40) d.step(1 / 60, go, [], []);
    const z = d.state.position.z; run(d, 6, { ...rest, brake: 0.5 }); void z;
    const e = fresh(); while (e.state.speed * KMH < 40) e.step(1 / 60, go, [], []); const from = e.state.position.z; while (e.state.speed > 0.02) e.step(1 / 60, halt, [], []);
    expect(from - e.state.position.z).toBeGreaterThan(11); expect(from - e.state.position.z).toBeLessThan(18); expect(d.state.speed).toBeCloseTo(0, 3);
  });
  it('lifts its nose under power, dips when braking and rocks back once', () => {
    const d = fresh(); let up = 0, down = 0; run(d, 3, go, () => { up = Math.max(up, d.state.pitch); }); expect(up).toBeGreaterThan(0.012); expect(up).toBeLessThan(0.05);
    while (d.state.speed > 0.01) { d.step(1 / 60, { ...halt, brake: 1 }, [], []); down = Math.min(down, d.state.pitch); } expect(down).toBeLessThan(-0.015); expect(down).toBeGreaterThan(-0.06);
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
    run(d, 4, halt); expect(d.state.reverse).toBe(true); expect(d.state.speed).toBeLessThan(-1); expect(d.state.speed).toBeGreaterThan(-4.2);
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

describe('what stops the Cadillac', () => {
  const parked: Obstacle[] = SPOTS.filter((s) => s.taken).map((s) => ({ x: s.x, z: s.z, yaw: s.yaw, halfW: 0.95, halfL: 2.4, speed: 0 }));
  it('is eased to a stop in front of a kerb, without a bounce', () => {
    const d = fresh(AVENUES[1].at + 2, STREETS[2].at + 20, -Math.PI / 2); let least = 1, back = 0, hard = 0, last = 0; d.reset(AVENUES[1].at - 4, 60, -Math.PI / 2);
    run(d, 8, go, () => { least = Math.min(least, boxKerb(bodyOf(d))); back = Math.min(back, d.state.speed); hard = Math.max(hard, last - d.state.speed); last = d.state.speed; });
    expect(least).toBeGreaterThan(-0.005); expect(back).toBeGreaterThan(-0.01); expect(d.state.speed).toBeLessThan(0.05); expect(hard * 60).toBeLessThan(26);
  });
  it('does not tremble when it is held against a kerb', () => {
    const d = fresh(AVENUES[1].at - 4, 60, -Math.PI / 2); run(d, 8, go); const { x, z } = d.state.position, yaw = d.state.yaw; let off = 0, twist = 0; run(d, 3, go, () => { off = Math.max(off, Math.hypot(d.state.position.x - x, d.state.position.z - z)); twist = Math.max(twist, Math.abs(turn(yaw, d.state.yaw))); });
    expect(off).toBeLessThan(0.01); expect(twist).toBeLessThan(0.002);
  });
  it('slides along a kerb it meets at a shallow angle and keeps going', () => {
    const d = fresh(AVENUES[3].at + 4, 60, -0.12); let least = 1; run(d, 11, { ...go, throttle: 0.5 }, () => { least = Math.min(least, boxKerb(bodyOf(d))); }); expect(least).toBeGreaterThan(-0.005); expect(d.state.speed).toBeGreaterThan(3); expect(Math.abs(d.state.yaw)).toBeLessThan(0.03);
  });
  it('never crosses a kerb or another car, whatever is done to it, and is never stuck for good', () => {
    const r = rng(5), d = fresh(); let c = { ...rest }, least = 1, touch = 1, still = 0, jump = 0; const p = { x: 0, z: 0, yaw: 0 };
    for (let round = 0; round < 420; round++) {
      c = { throttle: r.chance(0.65) ? r.range(0.4, 1) : 0, brake: r.chance(0.3) ? 1 : 0, steer: r.chance(0.6) ? r.range(-1, 1) : 0, handbrake: r.chance(0.06) };
      const n = r.int(20, 150);
      for (let i = 0; i < n; i++) {
        p.x = d.state.position.x; p.z = d.state.position.z; p.yaw = d.state.yaw; d.step(1 / 60, c, parked, []); const b = bodyOf(d);
        least = Math.min(least, boxKerb(b)); for (const o of parked) if (Math.abs(o.x - b.x) + Math.abs(o.z - b.z) < 9) touch = Math.min(touch, apart(b, o)); jump = Math.max(jump, Math.hypot(d.state.position.x - p.x, d.state.position.z - p.z) - Math.abs(d.state.speed) / 60);
      }
      // Whatever corner it is in: rocking to and fro must get it going.
      if (round % 20 === 0) { const a = { x: d.state.position.x, z: d.state.position.z }; let far = 0; for (let k = 0; k < 16 && far < 3; k++) { const s = k % 4 < 2 ? 1 : -1, on = k % 2 ? go : halt; run(d, 2.2, { ...on, steer: on === go ? s : -s }, () => { far = Math.max(far, Math.hypot(d.state.position.x - a.x, d.state.position.z - a.z)); }, 1 / 60, parked); } if (far < 2) still++; }
    }
    expect(least).toBeGreaterThan(-0.012); expect(touch).toBeGreaterThan(-0.012); expect(jump).toBeLessThan(0.05); expect(still).toBe(0);
  });
  it('stops behind a car that stands in its lane', () => {
    const o: Obstacle = { x: START.x, z: START.z - 60, yaw: 0, halfW: 0.95, halfL: 2.4, speed: 0 }, d = fresh(); let hard = 0, last = 0, near = 9; run(d, 14, go, () => { hard = Math.max(hard, last - d.state.speed); last = d.state.speed; near = Math.min(near, apart(bodyOf(d), o)); }, 1 / 60, [o]);
    expect(near).toBeGreaterThan(0); expect(near).toBeLessThan(0.8); expect(hard * 60).toBeLessThan(8.5);
  });
});

describe('people always win', () => {
  const person = (x: number, z: number, yaw = 0, speed = 0): Obstacle => ({ x, z, yaw, halfW: 0.28, halfL: 0.28, speed }), clear = (d: Drive, p: Obstacle) => pointBox(p.x, p.z, bodyOf(d)) - 0.28;
  it('stops by itself in front of somebody, at full throttle, and waits', () => {
    const d = fresh(), p = person(START.x + 0.4, START.z - 70); let near = 9, hard = 0, last = 0; run(d, 14, go, () => { near = Math.min(near, clear(d, p)); hard = Math.max(hard, last - d.state.speed); last = d.state.speed; }, 1 / 60, [], [p]);
    expect(near).toBeGreaterThan(0.5); expect(near).toBeLessThan(2.5); expect(d.state.speed).toBe(0); expect(hard * 60).toBeLessThan(8); expect(d.state.brake).toBeGreaterThan(0.2);
    p.x += 6; run(d, 3, go, undefined, 1 / 60, [], [p]); expect(d.state.speed).toBeGreaterThan(2);
  });
  it('also stops when going backwards', () => { const d = fresh(), p = person(START.x, START.z + 9); let near = 9; run(d, 9, halt, () => { near = Math.min(near, clear(d, p)); }, 1 / 60, [], [p]); expect(near).toBeGreaterThan(0.3); expect(d.state.position.z - START.z).toBeGreaterThan(1.5); });
  it('drives past somebody on the pavement', () => { const d = fresh(), p = person(AVENUES[1].at + 10.6, START.z - 40); run(d, 9, go, undefined, 1 / 60, [], [p]); expect(d.state.speed * KMH).toBeGreaterThan(50); });
  it('never moves into anybody, however wildly people and driver behave', () => {
    const r = rng(9), d = fresh(); let c = { ...rest }, worst = 9;
    const crowd = Array.from({ length: 14 }, () => person(0, 0));
    const drop = (p: Obstacle) => { for (let i = 0; i < 40; i++) { const a = r.range(0, 7), l = r.range(5, 32); p.x = d.state.position.x + Math.sin(a) * l; p.z = d.state.position.z + Math.cos(a) * l; if (kerb(p.x, p.z) > -1 && clear(d, p) > 3.5) break; } p.yaw = r.range(0, 7); p.speed = r.chance(0.7) ? r.range(0.6, 1.6) : 0; };
    crowd.forEach(drop);
    for (let round = 0; round < 500; round++) {
      c = { throttle: r.chance(0.75) ? 1 : 0, brake: r.chance(0.25) ? 1 : 0, steer: r.chance(0.5) ? r.range(-1, 1) : 0, handbrake: false };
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
    for (const mode of ['chase', 'low', 'bonnet'] as CameraMode[]) for (let k = 0; k < 40; k++) {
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
