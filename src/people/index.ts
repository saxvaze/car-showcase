import * as THREE from 'three/webgpu';
import { kerbAt } from '../city/plan';
import { paveY } from '../city/street/layout';
import { clamp, rng, smooth, turn } from '../core/math';
import type { Frame, Kit, Obstacle, Part } from '../core/types';
import { HERO, boxKerb, footprint } from '../drive/shape';
import { CAST, WEARS, type Kind } from './cast';
import type { Wheels } from './flee';
import { Cut, type V3 } from './geo';
import { paintFace } from './head';
import { STRIDE, dress, dressing, type Dressing } from './look';
import { Person, clicks, type Habit } from './person';
import { Bones } from './rig';
import { Crowd, type Walker } from './rules';
import { Stage } from './stage';

export const COUNT = { low: 16, medium: 22, high: 28, ultra: 28 } as const;
/** How fine the figures are: next to the car, further off, as a shadow. */
const DETAIL = [0.7, 0.36, 0.2], CLOSE = 20, MOST_CLOSE = 8;

export interface Folk { d: Dressing; stage: Stage; bones: Bones[] }
/** The four figures with their clothes, sewn once. */
export async function sewFolk(renderer: THREE.WebGPURenderer, rows: number, detail: readonly number[] = DETAIL): Promise<Folk> {
  const S = 1024, c = document.createElement('canvas'); c.width = S * 4; c.height = S; const x = c.getContext('2d')!; CAST.forEach((k, i) => paintFace(x, S, i, k.face, k.paint)); const faces = new THREE.CanvasTexture(c); faces.anisotropy = 8;
  const d = dressing(renderer, faces, rows), cuts: Cut[][] = []; for (const k of CAST) { cuts.push(detail.map((f) => { const cut = new Cut(f); k.build(cut); cut.shade(); return cut; })); await new Promise((r) => setTimeout(r)); }
  return { d, stage: new Stage(d, cuts), bones: CAST.map((k) => new Bones(k.frame, k.hang, k.thigh)) };
}

export const height = (x: number, z: number) => (kerbAt(x, z).d > 0 ? 0 : paveY(x, z));
/** Which clothes and which kind somebody is: neighbours in the list never look alike. */
export const roleOf = (i: number) => ({ kind: i % CAST.length, look: (Math.floor(i / CAST.length) + (i % CAST.length)) % 3 });
const habitOf = (k: Kind, wears: number[], r: ReturnType<typeof rng>): Habit => { const has = wears.includes(WEARS.extra); return k.id === 'overcoat' ? (has ? 'umbrella' : r.pick(['pockets', 'free'])) : k.id === 'puffer' ? r.pick(['pockets', 'pockets', 'free', 'one']) : k.id === 'camel' ? r.pick(has ? ['one', 'free', 'free', 'pockets'] : ['pockets', 'free']) : r.pick(has ? ['strap', 'free', 'one'] : ['free', 'one']); };
export function hire(folk: Folk, i: number, ground: (x: number, z: number) => number, at = { x: 0, z: 0, yaw: 0 }, habit?: Habit): Person {
  const { kind, look } = roleOf(i), k = CAST[kind], L = k.looks[look], r = rng(400 + i * 31); dress(folk.d, i, kind, L.wears, L.stuff); return new Person(k, folk.bones[kind], r.range(0.955, 1.045), habit ?? habitOf(k, L.wears, r), i * 17 + 3, at, ground);
}

/** The people of the city: about thirty around the car. They stroll, talk, wait for the lights, and some take pictures. */
export async function createPeople(kit: Kit): Promise<Part & { onFlash?: (at: THREE.Vector3) => void; crowd: Crowd; persons: Person[]; stage: Stage }> {
  const n = COUNT[kit.quality], folk = await sewFolk(kit.renderer, n), { d, stage } = folk, group = new THREE.Group(); group.add(stage.group);
  const crowd = new Crowd(n, 5, (a, b) => { const p = roleOf(a), q = roleOf(b); return p.kind === q.kind && p.look === q.look; }), persons = crowd.all.map((w) => hire(folk, w.id, height, w));
  // Flash light and screen glow: a few lamps that go where they are needed.
  const flashes = [0, 1].map(() => ({ lamp: kit.lamps.add({ at: [0, -30, 0], color: '#e6efff', power: 0, reach: 16 }), left: 0, at: new THREE.Vector3() })), glows = [0, 1].map(() => kit.lamps.add({ at: [0, -30, 0], color: '#bcd4ff', power: 0, reach: 1.6 }));
  const burst = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 12), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#e6efff').multiplyScalar(45) }), 2); burst.frustumCulled = false; burst.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(burst);
  const boxes: Obstacle[] = persons.map(() => ({ x: 0, z: 0, yaw: 0, halfW: 0.3, halfL: 0.26, speed: 0 })), car = { x: 0, z: 0, yaw: 0, halfW: 1.02, halfL: 2.86, speed: 0, vx: 0, vz: 0 } satisfies Wheels, acts = crowd.all.map(() => -1), mat = new THREE.Matrix4(), face = new THREE.Quaternion(), look = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), half = d.bones.length / 2, near: number[][] = CAST.map(() => []), far: number[][] = CAST.map(() => []);
  /** The true way of the car over the ground: along its nose and sideways. `slide` is that of the back axle, the middle of the body also moves when the car turns about it. */
  const roll = (c: NonNullable<Frame['car']>, dt: number) => {
    const size = c.size ?? HERO, spin = dt > 0 ? clamp(turn(car.yaw, c.yaw) / dt, -3, 3) : 0; footprint(size, c.position.x, c.position.z, c.yaw, car); car.speed = c.speed;
    const side = (c.slide ?? 0) + spin * (size.wheelbase + size.frontOverhang - car.halfL), s = Math.sin(c.yaw), o = Math.cos(c.yaw); car.vx = -s * c.speed - o * side; car.vz = -o * c.speed + s * side;
  };
  const order = crowd.all.map((w) => ({ id: w.id, r: 0 }));
  const eyesOf = (w: Walker, f: Frame): V3 | null => { if (w.eyes === 'car' && f.car) return [f.car.position.x, 0.85, f.car.position.z]; if (w.eyes === 'mate' && w.mate) return persons[w.mate.id].body.spot('head', [0, 0.08, -0.05]); if (w.eyes === 'spot') return [w.spot.x, w.spot.y, w.spot.z]; if (w.eyes === 'road') return w.path.zebra ? [w.to.x, 1.6, w.to.z] : null; return null; };
  const part: Awaited<ReturnType<typeof createPeople>> = {
    object: group, crowd, persons, stage,
    update(f) {
      const { dt } = f; d.bones.copyWithin(half, 0, half);
      if (f.car) roll(f.car, dt);
      crowd.step({ t: f.t, dt, focus: f.focus, eye: f.eye, car: f.car ? car : null, vehicles: f.vehicles });
      f.walkers.length = 0; let glow = 0;
      // On the road only those on or near it count: whoever strolls on the pavement must not hold up the film car or the traffic. A car on the pavement has to know of everybody.
      const offRoad = !!f.car && boxKerb(car) < 0;
      for (const w of crowd.all) {
        const p = persons[w.id], o = p.doing; if (w.moved) { p.put(w); acts[w.id] = -1; }
        if (acts[w.id] !== w.acts) { acts[w.id] = w.acts; p.begin(w.act, w.actLong); } else if (w.act === 'none' && o.act !== 'none' && o.t < o.long - 0.3) p.begin('none', 0);
        o.look = eyesOf(w, f); o.turn = w.turn; o.joy = w.joy; const was = o.t, act = o.act; p.move(w, w.moved ? Math.max(dt, 1e-3) : dt);
        // The moment of the picture.
        if (act === 'photo' && dt > 0) for (const c of clicks(o.long, false)) if (was < c && o.t >= c) { const s = flashes.find((q) => q.left <= 0); if (s && w.id % 3) { s.left = 0.11; s.at.set(...p.lens); part.onFlash?.(s.at); } else part.onFlash?.(new THREE.Vector3(...p.lens)); }
        if (p.pose.phone.on && glow < 2) { const l = glows[glow++]; l.position.set(...p.screen); kit.lamps.power(l, 0.22); }
        if (dt > 0 || w.moved) p.body.write(d.bones, w.id * STRIDE); if (w.moved) d.bones.copyWithin(half + w.id * STRIDE, w.id * STRIDE, (w.id + 1) * STRIDE);
        if (w.out || (offRoad && Math.hypot(w.x - car.x, w.z - car.z) < 45)) { const b = boxes[w.id]; b.x = w.x; b.z = w.z; b.yaw = w.yaw; b.speed = Math.hypot(w.vx, w.vz); f.walkers.push(b); }
      }
      for (; glow < 2; glow++) kit.lamps.power(glows[glow], 0);
      flashes.forEach((s, i) => {
        const k = s.left > 0 ? smooth(0, 0.05, s.left) : 0; kit.lamps.power(s.lamp, 420 * k); if (k > 0) { s.lamp.position.copy(s.at); face.setFromRotationMatrix(look.lookAt(f.eye, s.at, up)); } mat.compose(s.at, face, new THREE.Vector3().setScalar(0.028 * k)); burst.setMatrixAt(i, mat); s.left -= dt;
      }); burst.instanceMatrix.needsUpdate = true; d.boneTex.needsUpdate = true;
      // Who is drawn how finely.
      for (const o of order) { const w = crowd.all[o.id]; o.r = Math.hypot(w.x - f.eye.x, w.z - f.eye.z); } order.sort((a, b) => a.r - b.r); for (const l of near) l.length = 0; for (const l of far) l.length = 0;
      order.forEach((o, i) => (o.r < CLOSE && i < MOST_CLOSE ? near : far)[roleOf(o.id).kind].push(o.id)); for (let k = 0; k < CAST.length; k++) stage.show(k, near[k], far[k], (row) => Math.hypot(crowd.all[row].x - f.focus.x, crowd.all[row].z - f.focus.z) < 34);
    },
  };
  return part;
}
