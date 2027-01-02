import * as THREE from 'three/webgpu';
import { clamp, rng } from '../../core/math';
import { LAYER, type Fleet, type Frame, type Kit } from '../../core/types';
import { blocked } from '../../city/buildings/sight';
import { BLOCKS } from '../../city/plan';
import { finishes } from './finish';
import { hullOf, KINDS, LIMIT } from './kinds';
import type { Model } from './model';
import { wheel } from './wheel';

/** Near cars are drawn whole; the rest, the wet road's mirror, the shadows and the paint's reflections get the simple shapes. */
const { near: NEAR, most: MOST, seen: SEEN, wet: WET, cast: CAST } = LIMIT;

const HOUSES = BLOCKS.filter((b) => b.kind === 'lots').map((b) => b.inner);
interface Unit { kind: number; x: number; z: number; yaw: number; steer: number; spin: number; px: number; pz: number; pyaw: number; psteer: number; pspin: number; moves: boolean; seed: number; paint: number[]; look: number[]; stop: number; left: number; right: number; free: number; far: number; fresh: boolean; placed: boolean; /** Parked, and hit a moment ago: one more picture until it has stopped for the motion blur too. */ pushed: boolean; close: boolean; /** False while houses stand in between. */ seen: boolean; wantStop: boolean; wantLeft: boolean; wantRight: boolean }

/** Greys, black and white first, as on any real street; a few deep colours, and red only now and then and never bright. */
const PAINTS: [string, number, number][] = [['#08090b', 0.35, 18], ['#c9cbcc', 0.12, 18], ['#666b72', 0.55, 15], ['#9a9fa5', 0.55, 15], ['#30343a', 0.55, 12], ['#0d2350', 0.5, 8], ['#0f3528', 0.45, 5], ['#46535f', 0.55, 6], ['#77705f', 0.55, 4], ['#470d10', 0.45, 3]];
export function paintFor(seed: number, kind: string): [number, number, number, number] {
  const r = rng(seed), c = new THREE.Color(); if (kind === 'cab') { c.set('#eeb000'); return [c.r, c.g, c.b, 0.05]; }
  let list = PAINTS; if (kind === 'suv') list = r.chance(0.75) ? [['#060708', 0.35, 1]] : PAINTS; if (kind === 'van') list = [['#d5d5d0', 0.05, 8], ['#c8cac9', 0.1, 3]];
  let n = r() * list.reduce((s, p) => s + p[2], 0); for (const p of list) { n -= p[2]; if (n <= 0) { c.set(p[0]).multiplyScalar(r.range(0.88, 1.12)); return [c.r, c.g, c.b, p[1]]; } } c.set(list[0][0]); return [c.r, c.g, c.b, list[0][1]];
}

/** Numbers per car that the graphics card reads, all in one block of memory. */
class Block {
  readonly buffer: THREE.InstancedInterleavedBuffer; readonly data: Float32Array; private per: number;
  constructor(names: string[], readonly cap: number, onto: THREE.BufferGeometry[]) { this.per = names.length * 4; this.data = new Float32Array(cap * this.per); this.buffer = new THREE.InstancedInterleavedBuffer(this.data, this.per, 1); this.buffer.setUsage(THREE.DynamicDrawUsage); names.forEach((n, i) => { const a = new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4); for (const g of onto) g.setAttribute(n, a); }); }
  put(i: number, ...v: number[]) { this.data.set(v, i * this.per); }
  sent() { this.buffer.needsUpdate = true; }
}

/** From the workshop's space (x forward, z right) into the world's (facing -z). */
function geometry(m: Model): THREE.BufferGeometry {
  const n = m.pos.length / 3, p = new Float32Array(n * 3), q = new Float32Array(n * 3), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { p[i * 3] = m.pos[i * 3 + 2]; p[i * 3 + 1] = m.pos[i * 3 + 1]; p[i * 3 + 2] = -m.pos[i * 3]; q[i * 3] = m.nor[i * 3 + 2]; q[i * 3 + 1] = m.nor[i * 3 + 1]; q[i * 3 + 2] = -m.nor[i * 3]; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('info', new THREE.BufferAttribute(new Float32Array(m.info), 4)); g.setAttribute('more', new THREE.BufferAttribute(new Float32Array(m.more), 4)); g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(m.idx), 1) : new THREE.BufferAttribute(new Uint16Array(m.idx), 1)); return g;
}

type Pass = 'eye' | 'mirror' | 'rear' | 'shadow' | 'probe';
const passOf = (scene: THREE.Scene, camera: THREE.Camera): Pass => (scene.overrideMaterial ? 'shadow' : camera.layers.mask === 1 << LAYER.PROBE ? 'probe' : camera.layers.isEnabled(LAYER.FINE) ? 'eye' : camera.layers.isEnabled(LAYER.REAR) || camera.layers.isEnabled(LAYER.BACK) ? 'rear' : 'mirror');
const CAR = ['iAt', 'iWas', 'iPaint', 'iLamp', 'iMisc'];

export function createFleet(kit: Kit): Fleet {
  const object = new THREE.Group(); object.name = 'fleet'; object.userData.near = NEAR;
  const near = KINDS.map((k) => k.build('near')), low = KINDS.map((k) => k.build('low')), hull = KINDS.map((k) => hullOf(k.form));
  // The simple shapes of all kinds, one after the other, each padded to the same length.
  const cap = Math.max(...low.map((l) => l.solid.idx.length)), A = new Float32Array(cap * KINDS.length * 4), B = new Float32Array(cap * KINDS.length * 4);
  low.forEach(({ solid: m }, k) => m.idx.forEach((v, i) => { const o = (k * cap + i) * 4; A.set([m.pos[v * 3 + 2], m.pos[v * 3 + 1], -m.pos[v * 3], m.info[v * 4]], o); B.set([m.nor[v * 3 + 2], m.nor[v * 3 + 1], -m.nor[v * 3], m.info[v * 4 + 1]], o); }));
  const mat = finishes(kit, { a: new THREE.StorageBufferAttribute(A, 4), b: new THREE.StorageBufferAttribute(B, 4), cap });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, only: (p: Pass) => number) => { const o = new THREE.Mesh(g, m) as THREE.Mesh & { count: number }; o.frustumCulled = false; o.count = 0; o.onBeforeRender = (_r, scene, camera) => { const p = passOf(scene as THREE.Scene, camera); if (p === 'eye') look(camera); o.count = only(p); }; object.add(o); return o; };

  const blocks: Block[] = [], nearCount: number[] = KINDS.map(() => 0);
  KINDS.forEach((_, k) => { const g = geometry(near[k].solid), h = geometry(near[k].glass); blocks.push(new Block(CAR, MOST, [g, h])); const m = mesh(g, mat.near, (p) => (p === 'eye' ? nearCount[k] : 0)); m.receiveShadow = true; const w = mesh(h, mat.glass, (p) => (p === 'eye' ? nearCount[k] : 0)); w.renderOrder = 2; });
  const wheels = geometry(wheel()), spun = new Block(['iAt', 'iWas', 'iHub', 'iRoll', 'iLook'], MOST * 4, [wheels]); let wheelCount = 0; mesh(wheels, mat.wheel, (p) => (p === 'eye' ? wheelCount : 0)).receiveShadow = true;
  const list = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(cap * 3).fill(0.577), 3)); return g; };
  // One list for the eye, one for the mirror (nearest first, near ones too), one for shadows and the probe (nearest to the player's car first).
  const farG = list(), farBlock = new Block(CAR, SEEN, [farG]); let farCount = 0; mesh(farG, mat.low, (p) => (p === 'eye' ? farCount : 0)).receiveShadow = true;
  const wetG = list(), wetBlock = new Block(CAR, WET, [wetG]); let wetCount = 0; mesh(wetG, mat.low, (p) => (p === 'mirror' ? wetCount : 0));
  // And one for the inside mirror of the car: whoever follows it.
  const rearG = list(), rearBlock = new Block(CAR, WET, [rearG]); let rearCount = 0, rear: THREE.Frustum | null = null; mesh(rearG, mat.low, (p) => (p === 'rear' ? rearCount : 0)); const ball = new THREE.Sphere(new THREE.Vector3(), 12);
  const castG = list(), castBlock = new Block(CAR, CAST, [castG]); let castCount = 0; const cast = mesh(castG, mat.low, (p) => (p === 'shadow' ? castCount : p === 'probe' ? Math.min(castCount, 12) : 0)); cast.castShadow = true; cast.layers.enable(LAYER.PROBE);
  const blobG = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), blobBlock = new Block(['iAt', 'iSize'], SEEN, [blobG]); let blobCount = 0; const blob = mesh(blobG, mat.blob, (p) => (p === 'eye' ? blobCount : 0)); blob.renderOrder = -1;

  const cars: Unit[] = []; /** Which of them is the first parked one. */ let kerb = 0;
  const make = (kind: number, seed: number, moves: boolean): Unit => { const r = rng(seed ^ 0x51f3), id = KINDS[kind].id; const dark = r.chance(0.35), face = r.chance(0.45) ? 1 : 0, s = dark ? r.range(0.02, 0.05) : r.range(0.42, 0.6); return { kind, x: 0, z: 0, yaw: 0, steer: moves ? 0 : r.range(-0.12, 0.12), spin: r() * 6, px: 0, pz: 0, pyaw: 0, psteer: 0, pspin: 0, moves, seed: r(), paint: paintFor(seed, id), look: [s, s, s * 1.02, face], stop: 0, left: 0, right: 0, free: id === 'cab' && r.chance(moves ? 0.6 : 0.25) ? 1 : 0, far: 0, fresh: true, placed: false, pushed: false, close: false, seen: true, wantStop: false, wantLeft: false, wantRight: false }; };

  // Real light of the cars that move, handed to those nearest to the eye.
  const beams = Array.from({ length: 8 }, () => ({ light: kit.lamps.add({ at: [0, -40, 0], color: '#eef3ff', power: 0, reach: 30, cone: { to: [0, -40, -10], angle: 0.27, soft: 1 } }) as THREE.SpotLight, car: -1, on: 0 }));
  const tails = Array.from({ length: 8 }, () => ({ light: kit.lamps.add({ at: [0, -40, 0], color: '#ff2414', power: 0, reach: 7 }) as THREE.PointLight, car: -1, on: 0 }));

  // Low beams throw most of their light far ahead. One cone cannot, so its light falls off more slowly than it should.
  for (const b of beams) b.light.decay = 1;

  const eye = new THREE.Vector3(), ahead = new THREE.Vector3(0, 0, -1), was = new THREE.Vector3(), dir = new THREE.Vector3(), focus = new THREE.Vector3(); let tick = 0, order: Unit[] = [];
  /** The camera as it really is in this picture. If it has jumped, the lists are made again before anything is drawn. */
  function look(c: THREE.Camera) { c.getWorldDirection(dir); was.setFromMatrixPosition(c.matrixWorld); if (dir.dot(ahead) < 0.985 || was.distanceToSquared(eye) > 4) { ahead.copy(dir); eye.copy(was); sort(); fill(); } }

  const alive: Unit[] = [], shade: Unit[] = [], after: Unit[] = []; let nearSet: Unit[][] = KINDS.map(() => []);
  /** Hidden from nose to tail, with room for what eye and car move until somebody looks again. */
  function behind(c: Unit) {
    for (let k = -1; k <= 1; k++) { const x = c.x - Math.sin(c.yaw) * 5 * k, z = c.z - Math.cos(c.yaw) * 5 * k; let shut = false; for (const w of HOUSES) if (blocked(eye.x, eye.z, x, z, w, 2)) { shut = true; break; } if (!shut) return false; }
    return true;
  }
  function sort() {
    alive.length = 0; for (const c of cars) { const x = c.x - eye.x, z = c.z - eye.z; c.far = Math.hypot(x, z); if (c.far < 9 || (x * ahead.x + z * ahead.z > -9 && c.far < 330)) alive.push(c); }
    alive.sort((a, b) => a.far - b.far); nearSet = KINDS.map(() => []); let n = 0; order = [];
    const reach = object.userData.near as number;
    // A car at the border keeps the shape it has, so that it does not flicker between the two.
    // From the street, houses hide most of the city's cars. They keep their lights, which shine round the corner.
    for (const c of alive) c.seen = eye.y > 12 || !behind(c);
    for (const c of alive) { if (!c.seen) { c.close = false; continue; } c.close = c.far < reach + (c.close ? 2 : 0) && n < MOST; if (c.close) { nearSet[c.kind].push(c); n++; } else if (order.length < SEEN) order.push(c); }
    after.length = 0; if (rear) { for (const c of cars) { ball.center.set(c.x, 0.8, c.z); if (c.far < 200 && rear.intersectsSphere(ball) && !behind(c)) after.push(c); } after.sort((a, b) => a.far - b.far); after.length = Math.min(after.length, WET); }
    shade.length = 0; for (const c of cars) if (Math.hypot(c.x - focus.x, c.z - focus.z) < 26) shade.push(c); shade.sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z)); shade.length = Math.min(shade.length, CAST);
  }
  const write = (b: Block, i: number, c: Unit) => { b.put(i, c.x, c.z, Math.cos(c.yaw), Math.sin(c.yaw), c.px, c.pz, Math.cos(c.pyaw), Math.sin(c.pyaw), c.paint[0], c.paint[1], c.paint[2], c.paint[3], c.moves ? 1 : 0, c.stop, c.left, c.right, c.moves ? 1 : 0, c.free, c.seed, c.kind); };
  function fill() {
    let w = 0; nearSet.forEach((set, k) => { set.forEach((c, i) => write(blocks[k], i, c)); nearCount[k] = set.length; if (set.length) blocks[k].sent();
      const f = KINDS[k].form; for (const c of set) for (const [ax, s] of [[f.axle, 1], [f.axle, -1], [-f.axle, 1], [-f.axle, -1]] as const) { const steer = ax > 0 ? c.steer : 0, old = ax > 0 ? c.psteer : 0; spun.put(w++, c.x, c.z, Math.cos(c.yaw), Math.sin(c.yaw), c.px, c.pz, Math.cos(c.pyaw), Math.sin(c.pyaw), (s * f.track) / 2, f.wheel, -ax, s, steer, c.spin, old, c.pspin, ...c.look); } });
    wheelCount = w; spun.sent();
    let i = 0; for (const c of order) write(farBlock, i++, c); farCount = i; farBlock.sent();
    wetCount = 0; for (const c of alive) { if (wetCount >= WET) break; if (c.seen) write(wetBlock, wetCount++, c); } wetBlock.sent();
    rearCount = rear ? after.length : 0; for (let j = 0; j < rearCount; j++) write(rearBlock, j, after[j]); if (rearCount) rearBlock.sent();
    shade.forEach((c, j) => write(castBlock, j, c)); castCount = shade.length; castBlock.sent();
    let b = 0; for (const c of alive) { if (c.far > 90 || b >= SEEN) break; if (c.seen) blobBlock.put(b++, c.x, c.z, Math.cos(c.yaw), Math.sin(c.yaw), hull[c.kind].halfW, hull[c.kind].halfL, 0, 0); } blobCount = b; blobBlock.sent();
  }

  function light(dt: number) {
    const moving = alive.filter((c) => c.moves && c.far < 75).slice(0, 8), ids = moving.map((c) => cars.indexOf(c));
    for (const [pool, tail] of [[beams, false], [tails, true]] as const) {
      for (const s of pool) if (s.car >= 0 && !ids.includes(s.car)) { s.on = Math.max(0, s.on - dt * 4); if (s.on === 0) s.car = -1; }
      for (const id of ids) if (!pool.some((s) => s.car === id)) { const s = pool.find((q) => q.car < 0); if (s) { s.car = id; s.on = 0; } }
      for (const s of pool) {
        if (s.car < 0) { kit.lamps.power(s.light, 0); s.light.position.y = -40; continue; } const c = cars[s.car], h = hull[c.kind].halfL, cx = -Math.sin(c.yaw), cz = -Math.cos(c.yaw); if (ids.includes(s.car)) s.on = Math.min(1, s.on + dt * 4);
        if (tail) { s.light.position.set(c.x - cx * (h + 1.3), 0.55, c.z - cz * (h + 1.3)); kit.lamps.power(s.light, (1.1 + 3.6 * c.stop) * s.on); }
        else { const l = s.light as THREE.SpotLight; l.position.set(c.x + cx * (h - 0.1), 0.68, c.z + cz * (h - 0.1)); l.target.position.set(c.x + cx * (h + 16), 0, c.z + cz * (h + 16)); l.target.updateMatrixWorld(); // A wet road throws the beam straight back at whoever stands in it, brighter than any picture can show.
          const ex = eye.x - l.position.x, ez = eye.z - l.position.z, face = Math.max(0, (ex * cx + ez * cz) / (Math.hypot(ex, ez) || 1)); kit.lamps.power(l, (7 - 6.6 * face * face) * s.on); }
      }
    }
  }

  /** Where a car is now is where it came from in the next picture. */
  const hold = (c: Unit) => { c.px = c.x; c.pz = c.z; c.pyaw = c.yaw; c.psteer = c.steer; c.pspin = c.spin; };

  return {
    object, kinds: KINDS.map((k, i) => ({ id: k.id, ...hull[i], wheelbase: k.form.axle * 2, weight: k.weight, parks: k.parks })),
    park(list) { kerb = cars.length; for (const p of list) { const c = make(p.kind, p.seed, false); c.x = c.px = p.x; c.z = c.pz = p.z; c.yaw = c.pyaw = p.yaw; c.psteer = c.steer; c.pspin = c.spin; cars.push(c); } tick = 0; },
    move(parked, x, z, yaw) { const c = cars[kerb + parked]; hold(c); c.placed = true; c.pushed = true; c.x = x; c.z = z; c.yaw = yaw; },
    add(kind, seed) { cars.push(make(kind, seed, true)); return cars.length - 1; },
    place(car, x, z, yaw, steer, spin, lights) { const c = cars[car]; // Nobody drives more than a metre in one picture: what does has been put somewhere else, and must not leave a streak.
      if (c.fresh || Math.hypot(x - c.x, z - c.z) > 1.2 || Math.cos(yaw - c.yaw) < 0.94) { c.px = x; c.pz = z; c.pyaw = yaw; c.psteer = steer; c.pspin = spin; c.fresh = false; } else hold(c); c.placed = true; c.x = x; c.z = z; c.yaw = yaw; c.steer = steer; c.spin = spin; c.wantStop = lights.brake; c.wantLeft = lights.left; c.wantRight = lights.right; },
    update(f: Frame) {
      eye.copy(f.eye); focus.copy(f.focus); const k = clamp(f.dt * 14, 0, 1);
      for (const c of cars) if (c.pushed && !c.moves) { if (!c.placed) { hold(c); c.pushed = false; } c.placed = false; } else if (c.moves) { if (!c.placed) hold(c); c.placed = false; c.stop += ((c.wantStop ? 1 : 0) - c.stop) * k; c.left += ((c.wantLeft ? 1 : 0) - c.left) * k; c.right += ((c.wantRight ? 1 : 0) - c.right) * k; }
      const was = rear; rear = f.rear ?? null; if (tick++ % 6 === 0 || !was !== !rear) sort(); fill(); light(f.dt);
    },
  };
}
