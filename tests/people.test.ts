import { describe, expect, it } from 'vitest';
import { BLOCKS, CROSSINGS, KERB, WATER_X, kerbAt } from '../src/city/plan';
import { rng } from '../src/core/math';
import type { Obstacle } from '../src/core/types';
import { ankleOf, stand, walk, type Legs } from '../src/people/gait';
import { BONES } from '../src/people/bones';
import { CAST } from '../src/people/cast';
import { Person, type Habit } from '../src/people/person';
import { Bones } from '../src/people/rig';
import { Crowd, PATHS, avoid, dodge, laneOf, mayCross, outOf, reactTo, redFor, crossPace, zebraLong, type Reaction } from '../src/people/rules';

const inWall = (x: number, z: number) => BLOCKS.some((b) => b.kind === 'lots' && x > b.inner.x0 - 0.2 && x < b.inner.x1 + 0.2 && z > b.inner.z0 - 0.2 && z < b.inner.z1 + 0.2);
const onZebra = (x: number, z: number, m = 0.35) => CROSSINGS.some((c) => Math.abs(x - c.x) < c.w / 2 + (c.walk === 'x' ? 2.8 : m) && Math.abs(z - c.z) < c.d / 2 + (c.walk === 'z' ? 2.8 : m));

describe('ways', () => {
  it('keep to the pavement, clear of walls and lamp posts', () => {
    for (const p of PATHS) for (const pref of [0, 0.5, 1]) for (let k = 0.06; k < 0.95; k += 0.06) {
      const o = laneOf(p, pref), x = p.a.x + (p.b.x - p.a.x) * k + p.nx * o, z = p.a.z + (p.b.z - p.a.z) * k + p.nz * o; expect(inWall(x, z)).toBe(false); expect(x).toBeLessThan(WATER_X - 1);
      if (!p.zebra) expect(kerbAt(x, z).d).toBeLessThan(-1.2); else expect(onZebra(x, z)).toBe(true);
    }
  });
  it('lead on from every corner', () => { for (const p of PATHS) for (const c of [p.a, p.b]) expect(c.paths.filter((q) => q !== p && !(p.zebra && q.zebra)).length).toBeGreaterThan(0); });
});

describe('crossing', () => {
  it('starts only when there is time to get over', () => {
    for (const c of CROSSINGS.slice(0, 12)) { let chances = 0; const pace = crossPace(c, 1.1); for (let t = 0; t < 70; t += 0.25) if (mayCross(c, t, pace)) { chances++; expect(redFor(c, t + (zebraLong(c) - 0.8) / pace)).toBeGreaterThan(0); } expect(chances).toBeGreaterThan(2); }
  });
  const car = (z: number, speed: number): Obstacle => ({ x: 0, z, yaw: 0, halfW: 1.03, halfL: 2.86, speed });
  it('steps back from a car when it has just begun, hurries when nearly over', () => {
    expect(dodge(car(9, 5), -2.2, 0, { x: 1, z: 0 }, 1, 9)).toBe('back'); expect(dodge(car(14, 5), -1, 0, { x: 1, z: 0 }, 6, 4)).toBe('hurry'); expect(dodge(car(9, 0), -2.2, 0, { x: 1, z: 0 }, 1, 9)).toBe('on'); expect(dodge(car(60, 5), 0, 0, { x: 1, z: 0 }, 5, 5)).toBe('on'); expect(dodge(car(-9, 5), 0, 0, { x: 1, z: 0 }, 5, 5)).toBe('on');
  });
  it('knows the way out of a footprint', () => { const e = outOf(car(0, 0), 0.9, 0.4, 0.3)!; expect(e.x).toBeCloseTo(0.43); expect(e.z).toBeCloseTo(0); expect(outOf(car(0, 0), 1.4, 0, 0.3)).toBeNull(); const t = { ...car(0, 0), yaw: Math.PI / 2 }, f = outOf(t, 0, 0.9, 0.3)!; expect(Math.abs(f.z)).toBeCloseTo(0.43); });
});

describe('manners', () => {
  it('two who walk at each other both step right', () => { const a = { x: 0, z: 0, vx: 0, vz: -1.2 }, b = { x: 0, z: -3, vx: 0, vz: 1.2 }, da = avoid(a, { x: 0, z: -1.2 }, [b]), db = avoid(b, { x: 0, z: 1.2 }, [a]); expect(da.x).toBeGreaterThan(0.1); expect(db.x).toBeLessThan(-0.1); });
  it('react in different ways, and not with a telephone when none is free', () => {
    const r = rng(3), seen = new Map<Reaction, number>(); for (let i = 0; i < 600; i++) { const w = reactTo(r, r(), 9, 3, true, false); seen.set(w, (seen.get(w) ?? 0) + 1); } for (const k of ['none', 'glance', 'stare', 'point', 'photo', 'video'] as const) expect(seen.get(k) ?? 0).toBeGreaterThan(5); expect((seen.get('photo')! + seen.get('video')!) / 600).toBeLessThan(0.4);
    for (let i = 0; i < 200; i++) expect(['photo', 'video']).not.toContain(reactTo(r, 1, 9, 1, false, false));
  });
});

describe('a night in the street', () => {
  // The car rolls north on Second Avenue, stops at a crossing for a while, and goes on.
  const crowd = new Crowd(28, 5), seen = { apart: 9, wall: 0, road: 0, car: 0, shots: [] as number[], most: 0, stand: 0, fast: 0, far: 0, jumps: 0 }, acts = crowd.all.map((w) => w.acts); let z = 225, v = 3.4;
  for (let i = 0; i < 60 * 150; i++) {
    const t = i / 60, dt = 1 / 60; v += Math.max(-3 * dt, Math.min(2 * dt, (t > 14 && t < 34 ? 0 : 3.4) - v)); z -= v * dt; const car: Obstacle = { x: -58.2, z, yaw: 0, halfW: 1.03, halfL: 2.86, speed: v }, before = crowd.all.map((w) => [w.x, w.z]);
    crowd.step({ t, dt, focus: { x: car.x, z }, eye: { x: car.x, z: z + 9 }, car, vehicles: [] });
    let phones = 0; crowd.all.forEach((w, k) => {
      if (inWall(w.x, w.z)) seen.wall++; if (kerbAt(w.x, w.z).d > 0.05 && !onZebra(w.x, w.z, 0.6)) seen.road++; if (outOf(car, w.x, w.z, 0.12)) seen.car++; if (w.act === 'photo' || w.act === 'video') { phones++; if (w.acts !== acts[k]) seen.shots.push(w.id); } acts[k] = w.acts;
      const m = Math.hypot(w.x - before[k][0], w.z - before[k][1]) / dt; if (w.moved && i > 0) { seen.jumps++; const d = Math.hypot(before[k][0] - car.x, before[k][1] - z); seen.far = Math.max(seen.far, 1 / d); } else if (i > 0) seen.fast = Math.max(seen.fast, m); if (Math.hypot(w.vx, w.vz) < 0.1) seen.stand++;
      for (let j = k + 1; j < 28; j++) if (i > 60) seen.apart = Math.min(seen.apart, Math.hypot(w.x - crowd.all[j].x, w.z - crowd.all[j].z));
    }); seen.most = Math.max(seen.most, phones);
  }
  it('nobody walks into a wall, onto the open road or into the car', () => { expect(seen.wall).toBe(0); expect(seen.road).toBe(0); expect(seen.car).toBe(0); });
  it('nobody walks through anybody', () => expect(seen.apart).toBeGreaterThan(0.4));
  it('nobody runs without a reason', () => expect(seen.fast).toBeLessThan(3.6));
  it('some take pictures, never more than two at once, never the same one twice in a row', () => { expect(seen.shots.length).toBeGreaterThan(3); expect(seen.shots.length).toBeLessThan(40); expect(seen.most).toBeLessThan(3); seen.shots.forEach((id, i) => { if (i) expect(id).not.toBe(seen.shots[i - 1]); }); });
  it('most of them walk, some stand', () => { const share = seen.stand / (28 * 60 * 150); expect(share).toBeGreaterThan(0.08); expect(share).toBeLessThan(0.5); });
  it('they stay around the car, and are moved only from far behind', () => { expect(seen.jumps).toBeGreaterThan(5); expect(1 / seen.far).toBeGreaterThan(38); expect(crowd.all.filter((w) => Math.hypot(w.x + 58.2, w.z - z) < 92).length).toBeGreaterThan(22); });
});

describe('feet', () => {
  const l: Legs = { half: 0.09, step: 1, size: 1, ankle: 0.085, heel: 0.052, ball: 0.13, out: 0.14 }, ground = () => KERB;
  /** Walks a path of speeds and turns, and watches what touches the ground. */
  const run = (speed: (t: number) => number, spin: (t: number) => number, long: number) => {
    const b = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, spin: 0 }, g = stand(b, l, ground), o = { slide: 0, low: 9, both: 0, jump: 0, reach: 0, steps: 0 }; let was = [g.L, g.R].map((f) => ({ ...f, a: ankleOf(f, l) }));
    for (let i = 0; i < long * 60; i++) { const t = i / 60, dt = 1 / 60, v = speed(t); b.spin = spin(t); b.yaw += b.spin * dt; b.vx = -Math.sin(b.yaw) * v; b.vz = -Math.cos(b.yaw) * v; b.x += b.vx * dt; b.z += b.vz * dt; walk(g, b, l, ground, dt);
      if (!g.L.down && !g.R.down) o.both++;
      [g.L, g.R].forEach((f, k) => { const w = was[k], a = ankleOf(f, l); if (f.down && w.down) o.slide = Math.max(o.slide, Math.hypot(f.x - w.x, f.z - w.z)); if (f.down && !w.down) o.steps++; const s = Math.sin(f.pitch), c = Math.cos(f.pitch), sole = a[1] - KERB - l.ankle * c - (f.pitch > 0 ? l.ball * s : -l.heel * s); o.low = Math.min(o.low, sole); if (i > 0) o.jump = Math.max(o.jump, Math.hypot(a[0] - w.a[0], a[1] - w.a[1], a[2] - w.a[2])); o.reach = Math.max(o.reach, Math.hypot(a[0] - b.x, a[2] - b.z)); was[k] = { ...f, a }; }); }
    return o;
  };
  it('stay where they are planted, and never both leave the ground', () => { const o = run((t) => Math.min(1.25, t), () => 0, 12); expect(o.slide).toBeLessThan(1e-9); expect(o.both).toBe(0); expect(o.steps).toBeGreaterThan(14); expect(o.steps).toBeLessThan(28); });
  it('never go through the ground, never jump, never get left behind', () => { const o = run((t) => Math.min(1.25, t), () => 0, 12); expect(o.low).toBeGreaterThan(-0.004); expect(o.jump).toBeLessThan(0.1); expect(o.reach).toBeLessThan(0.62); });
  it('hold through stopping, turning on the spot and starting again', () => { const o = run((t) => (t < 4 ? 1.1 : t < 8 ? Math.max(0, 1.1 - (t - 4) * 1.7) : Math.min(1, (t - 8) * 1.6)), (t) => (t > 5.5 && t < 6.5 ? 1.8 : 0), 13); expect(o.slide).toBeLessThan(1e-9); expect(o.both).toBe(0); expect(o.jump).toBeLessThan(0.12); expect(o.reach).toBeLessThan(0.62); });
  it('follow round a corner', () => { const o = run(() => 1.15, (t) => (t > 2 && t < 3.2 ? 1.3 : 0), 6); expect(o.slide).toBeLessThan(1e-9); expect(o.reach).toBeLessThan(0.62); });
});

describe('bodies', () => {
  const still = () => ({ x: 0, z: 0, yaw: 0, vx: 0, vz: 0, spin: 0 }), out = new Float32Array(BONES * 12);
  it('hold together in every pose, with the feet where the walk puts them', () => {
    for (const k of CAST) { const bones = new Bones(k.frame, k.hang, k.thigh); for (const [i, habit] of (['free', 'pockets', 'one', 'strap', 'umbrella'] as Habit[]).entries()) for (const act of ['none', 'photo', 'video', 'point', 'wave', 'talk'] as const) {
      const b = still(), p = new Person(k, bones, 1, habit, 7 + i, b, () => KERB); let far = 0, low = 9, jump = 0, was: number[] | null = null;
      for (let t = 0; t < 7; t += 1 / 60) {
        const v = act === 'none' ? Math.min(1.2, t) : 0; b.vz = -v; b.z -= v / 60; if (Math.abs(t - 1) < 0.008 && act !== 'none') { p.doing.look = [2, 0.9, -8]; p.doing.turn = 1; p.begin(act, 5.4); } p.move(b, 1 / 60); p.body.write(out, 0); expect(out.every(Number.isFinite)).toBe(true);
        for (const [f, n] of [[p.gait.L, 'footL'], [p.gait.R, 'footR']] as const) { const a = ankleOf(f, p.legs), q = p.body.spot(n); far = Math.max(far, Math.hypot(a[0] - q[0], a[1] - q[1], a[2] - q[2])); }
        for (const n of ['handL', 'handR', 'chest'] as const) low = Math.min(low, p.body.spot(n)[1]); const h = [...p.body.spot('handR'), ...p.body.spot('handL')]; if (was && t > 0.1) jump = Math.max(jump, Math.hypot(h[0] - was[0], h[1] - was[1], h[2] - was[2]), Math.hypot(h[3] - was[3], h[4] - was[4], h[5] - was[5])); was = h;
      }
      expect(far, `${k.id} ${habit} ${act} feet`).toBeLessThan(0.02); expect(low).toBeGreaterThan(0.5); expect(jump, `${k.id} ${habit} ${act} hands`).toBeLessThan(0.09);
    } }
  });
  it('lift the telephone to the eyes and look at the car', () => { for (const k of CAST) { const b = still(), p = new Person(k, new Bones(k.frame, k.hang, k.thigh), 1, 'pockets', 9, b, () => KERB); p.doing.look = [0, 0.9, -8]; p.doing.turn = 1; p.begin('photo', 6); for (let t = 0; t < 2.3; t += 1 / 60) p.move(b, 1 / 60); const eye = p.body.spot('head', [0, 0.086, -0.07]), at = p.pose.phone.at; expect(p.pose.phone.on).toBe(1); expect(Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2])).toBeLessThan(0.45); expect(at[2]).toBeLessThan(eye[2] - 0.2); expect(p.phoneUp).toBeGreaterThan(0.95); const h = p.body.spot('handR'); expect(Math.hypot(h[0] - at[0], h[1] - at[1], h[2] - at[2])).toBeLessThan(0.14); } });
  it('have elbows beside them, not behind, with the hands in the pockets', () => { for (const k of CAST) { const b = still(), p = new Person(k, new Bones(k.frame, k.hang, k.thigh), 1, 'pockets', 9, b, () => KERB); for (let t = 0; t < 2; t += 1 / 60) p.move(b, 1 / 60); const e = p.body.spot('elbowR'), s = p.body.spot('armR'), h = p.body.spot('handR'); expect(e[2] - s[2]).toBeLessThan(0.23); expect(e[1]).toBeLessThan(s[1] - 0.1); expect(Math.abs(h[0] - p.body.spot('pelvis')[0])).toBeLessThan(0.24); } });
});
