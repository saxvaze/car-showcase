import * as THREE from 'three/webgpu';
import { clamp, rng } from '../../core/math';
import { LAYER, type Fleet, type Frame, type Kit } from '../../core/types';
import { finishes } from './finish';
import { hullOf, KINDS } from './kinds';
import type { Model } from './model';
import { wheel } from './wheel';

/** Near cars are drawn whole; the rest, the wet road's mirror, the shadows and the paint's reflections get the simple shapes. */
const NEAR = 30, MOST = 14, SEEN = 260, CAP_WHEELS = MOST * 4 * 5;

interface Unit { kind: number; x: number; z: number; yaw: number; steer: number; spin: number; px: number; pz: number; pyaw: number; psteer: number; pspin: number; moves: boolean; seed: number; paint: number[]; look: number[]; stop: number; left: number; right: number; free: number; phase: number; far: number; fresh: boolean; wantStop: boolean; wantLeft: boolean; wantRight: boolean }

/** Greys, black and white first, as on any real street; a few deep colours, and red only now and then and never bright. */
const PAINTS: [string, number, number][] = [['#08090b', 0.35, 20], ['#c9cbcc', 0.12, 17], ['#5b6067', 0.78, 15], ['#8f949a', 0.8, 13], ['#2a2d32', 0.7, 14], ['#0a1a3a', 0.6, 8], ['#0c2a20', 0.55, 5], ['#3e4a55', 0.72, 6], ['#6d6558', 0.72, 4], ['#3a0b0d', 0.55, 3]];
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

type Pass = 'eye' | 'mirror' | 'shadow' | 'probe';
const passOf = (scene: THREE.Scene, camera: THREE.Camera): Pass => (scene.overrideMaterial ? 'shadow' : camera.layers.mask === 1 << LAYER.PROBE ? 'probe' : camera.layers.isEnabled(LAYER.FINE) ? 'eye' : 'mirror');
const CAR = ['iAt', 'iWas', 'iPaint', 'iLamp', 'iMisc'];

export function createFleet(kit: Kit): Fleet {
  const object = new THREE.Group(); object.name = 'fleet';
  const near = KINDS.map((k) => k.build('near')), low = KINDS.map((k) => k.build('low')), hull = KINDS.map((k) => hullOf(k.form));
  // The simple shapes of all kinds, one after the other, each padded to the same length.
  const cap = Math.max(...low.map((l) => l.solid.idx.length)), A = new Float32Array(cap * KINDS.length * 4), B = new Float32Array(cap * KINDS.length * 4);
  low.forEach(({ solid: m }, k) => m.idx.forEach((v, i) => { const o = (k * cap + i) * 4; A.set([m.pos[v * 3 + 2], m.pos[v * 3 + 1], -m.pos[v * 3], m.info[v * 4]], o); B.set([m.nor[v * 3 + 2], m.nor[v * 3 + 1], -m.nor[v * 3], m.info[v * 4 + 1]], o); }));
  const mat = finishes(kit.renderer, { a: new THREE.StorageBufferAttribute(A, 4), b: new THREE.StorageBufferAttribute(B, 4), cap });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, only: (p: Pass) => number) => { const o = new THREE.Mesh(g, m) as THREE.Mesh & { count: number }; o.frustumCulled = false; o.count = 0; o.onBeforeRender = (_r, scene, camera) => { const p = passOf(scene as THREE.Scene, camera); if (p === 'eye') look(camera); o.count = only(p); }; object.add(o); return o; };

  const blocks: Block[] = [], nearCount: number[] = KINDS.map(() => 0);
  KINDS.forEach((_, k) => { const g = geometry(near[k].solid), h = geometry(near[k].glass); blocks.push(new Block(CAR, MOST, [g, h])); const m = mesh(g, mat.near, (p) => (p === 'eye' ? nearCount[k] : 0)); m.receiveShadow = true; const w = mesh(h, mat.glass, (p) => (p === 'eye' ? nearCount[k] : 0)); w.renderOrder = 2; });
  const wheels = geometry(wheel()), spun = new Block(['iAt', 'iWas', 'iHub', 'iRoll', 'iLook'], CAP_WHEELS, [wheels]); let wheelCount = 0; mesh(wheels, mat.wheel, (p) => (p === 'eye' ? wheelCount : 0)).receiveShadow = true;
  const list = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(cap * 3).fill(0.577), 3)); return g; };
  // One list for the eye and the mirror (far cars first, then the near ones), one for shadows and the probe (nearest to the player's car first).
  const farG = list(), farBlock = new Block(CAR, SEEN, [farG]); let farCount = 0, allCount = 0; const farMesh = mesh(farG, mat.low, (p) => (p === 'eye' ? farCount : p === 'mirror' ? allCount : 0)); farMesh.receiveShadow = true;
  const castG = list(), castBlock = new Block(CAR, 40, [castG]); let castCount = 0; const cast = mesh(castG, mat.low, (p) => (p === 'shadow' ? castCount : p === 'probe' ? Math.min(castCount, 12) : 0)); cast.castShadow = true; cast.layers.enable(LAYER.PROBE);
  const blobG = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), blobBlock = new Block(['iAt', 'iSize'], SEEN, [blobG]); let blobCount = 0; const blob = mesh(blobG, mat.blob, (p) => (p === 'eye' ? blobCount : 0)); blob.renderOrder = -1;

  const cars: Unit[] = [];
  const make = (kind: number, seed: number, moves: boolean): Unit => { const r = rng(seed ^ 0x51f3), id = KINDS[kind].id; const dark = r.chance(0.35), face = r.chance(0.45) ? 1 : 0, s = dark ? r.range(0.02, 0.05) : r.range(0.42, 0.6); return { kind, x: 0, z: 0, yaw: 0, steer: moves ? 0 : r.range(-0.12, 0.12), spin: r() * 6, px: 0, pz: 0, pyaw: 0, psteer: 0, pspin: 0, moves, seed: r(), paint: paintFor(seed, id), look: [s, s, s * 1.02, face], stop: 0, left: 0, right: 0, free: id === 'cab' && r.chance(moves ? 0.6 : 0.25) ? 1 : 0, phase: r(), far: 0, fresh: true, wantStop: false, wantLeft: false, wantRight: false }; };

  // Real light of the cars that move, handed to those nearest to the eye.
  const beams = Array.from({ length: 8 }, () => ({ light: kit.lamps.add({ at: [0, -40, 0], color: '#eef3ff', power: 0, reach: 24, cone: { to: [0, -40, -10], angle: 0.5, soft: 0.95 } }) as THREE.SpotLight, car: -1, on: 0 }));
  const tails = Array.from({ length: 8 }, () => ({ light: kit.lamps.add({ at: [0, -40, 0], color: '#ff2414', power: 0, reach: 7 }) as THREE.PointLight, car: -1, on: 0 }));

  const eye = new THREE.Vector3(), ahead = new THREE.Vector3(0, 0, -1), was = new THREE.Vector3(), dir = new THREE.Vector3(), focus = new THREE.Vector3(); let time = 0, tick = 0, order: Unit[] = [];
  /** The camera as it really is in this picture. If it has jumped, the lists are made again before anything is drawn. */
  function look(c: THREE.Camera) { c.getWorldDirection(dir); was.setFromMatrixPosition(c.matrixWorld); if (dir.dot(ahead) < 0.985 || was.distanceToSquared(eye) > 4) { ahead.copy(dir); eye.copy(was); sort(); fill(); } }

  const alive: Unit[] = [], shade: Unit[] = []; let nearSet: Unit[][] = KINDS.map(() => []);
  function sort() {
    alive.length = 0; for (const c of cars) { const x = c.x - eye.x, z = c.z - eye.z; c.far = Math.hypot(x, z); if (c.far < 9 || (x * ahead.x + z * ahead.z > -9 && c.far < 330)) alive.push(c); }
    alive.sort((a, b) => a.far - b.far); nearSet = KINDS.map(() => []); let n = 0; order = [];
    for (const c of alive) { if (c.far < NEAR && n < MOST) { nearSet[c.kind].push(c); n++; } else if (order.length < SEEN - MOST) order.push(c); }
    shade.length = 0; for (const c of cars) if (Math.hypot(c.x - focus.x, c.z - focus.z) < 32) shade.push(c); shade.sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z)); shade.length = Math.min(shade.length, 40);
  }
  const write = (b: Block, i: number, c: Unit) => { const blink = Math.sin((time * 1.45 + c.phase) * Math.PI * 2) > -0.15 ? 1 : 0; b.put(i, c.x, c.z, Math.cos(c.yaw), Math.sin(c.yaw), c.px, c.pz, Math.cos(c.pyaw), Math.sin(c.pyaw), c.paint[0], c.paint[1], c.paint[2], c.paint[3], c.moves ? 1 : 0, c.stop, c.left * blink, c.right * blink, c.moves ? 1 : 0, c.free, c.seed, c.kind); };
  function fill() {
    let w = 0; nearSet.forEach((set, k) => { set.forEach((c, i) => write(blocks[k], i, c)); nearCount[k] = set.length; if (set.length) blocks[k].sent();
      const f = KINDS[k].form; for (const c of set) for (const [ax, s] of [[f.axle, 1], [f.axle, -1], [-f.axle, 1], [-f.axle, -1]] as const) { const steer = ax > 0 ? c.steer : 0, old = ax > 0 ? c.psteer : 0; spun.put(w++, c.x, c.z, Math.cos(c.yaw), Math.sin(c.yaw), c.px, c.pz, Math.cos(c.pyaw), Math.sin(c.pyaw), (s * f.track) / 2, f.wheel, -ax, s, steer, c.spin, old, c.pspin, ...c.look); } });
    wheelCount = w; spun.sent();
    let i = 0; for (const c of order) write(farBlock, i++, c); farCount = i; for (const set of nearSet) for (const c of set) write(farBlock, i++, c); allCount = i; farBlock.sent();
    shade.forEach((c, j) => write(castBlock, j, c)); castCount = shade.length; castBlock.sent();
    let b = 0; for (const c of alive) { if (c.far > 90 || b >= SEEN) break; blobBlock.put(b++, c.x, c.z, Math.cos(c.yaw), Math.sin(c.yaw), hull[c.kind].halfW, hull[c.kind].halfL, 0, 0); } blobCount = b; blobBlock.sent();
  }

  function light(dt: number) {
    const moving = alive.filter((c) => c.moves && c.far < 75).slice(0, 8), ids = moving.map((c) => cars.indexOf(c));
    for (const [pool, tail] of [[beams, false], [tails, true]] as const) {
      for (const s of pool) if (s.car >= 0 && !ids.includes(s.car)) { s.on = Math.max(0, s.on - dt * 4); if (s.on === 0) s.car = -1; }
      for (const id of ids) if (!pool.some((s) => s.car === id)) { const s = pool.find((q) => q.car < 0); if (s) { s.car = id; s.on = 0; } }
      for (const s of pool) {
        if (s.car < 0) { kit.lamps.power(s.light, 0); s.light.position.y = -40; continue; } const c = cars[s.car], h = hull[c.kind].halfL, cx = -Math.sin(c.yaw), cz = -Math.cos(c.yaw); if (ids.includes(s.car)) s.on = Math.min(1, s.on + dt * 4);
        if (tail) { s.light.position.set(c.x - cx * (h + 0.35), 0.8, c.z - cz * (h + 0.35)); kit.lamps.power(s.light, (2.2 + 9 * c.stop) * s.on); }
        else { const l = s.light as THREE.SpotLight; l.position.set(c.x + cx * (h - 0.1), 0.68, c.z + cz * (h - 0.1)); l.target.position.set(c.x + cx * (h + 10), -0.35, c.z + cz * (h + 10)); l.target.updateMatrixWorld(); kit.lamps.power(l, 210 * s.on); }
      }
    }
  }

  return {
    object, kinds: KINDS.map((k, i) => ({ id: k.id, ...hull[i], wheelbase: k.form.axle * 2, weight: k.weight, parks: k.parks })),
    park(list) { for (const p of list) { const c = make(p.kind, p.seed, false); c.x = c.px = p.x; c.z = c.pz = p.z; c.yaw = c.pyaw = p.yaw; c.psteer = c.steer; c.pspin = c.spin; cars.push(c); } tick = 0; },
    add(kind, seed) { cars.push(make(kind, seed, true)); return cars.length - 1; },
    place(car, x, z, yaw, steer, spin, lights) { const c = cars[car]; if (c.fresh || Math.hypot(x - c.x, z - c.z) > 4) { c.px = x; c.pz = z; c.pyaw = yaw; c.psteer = steer; c.pspin = spin; c.fresh = true; } c.x = x; c.z = z; c.yaw = yaw; c.steer = steer; c.spin = spin; c.wantStop = lights.brake; c.wantLeft = lights.left; c.wantRight = lights.right; },
    update(f: Frame) {
      time = f.t; mat.time.value = f.t; eye.copy(f.eye); focus.copy(f.focus); const k = clamp(f.dt * 14, 0, 1);
      for (const c of cars) if (c.moves) { c.stop += ((c.wantStop ? 1 : 0) - c.stop) * k; c.left = c.wantLeft ? 1 : 0; c.right = c.wantRight ? 1 : 0; }
      if (tick++ % 6 === 0) sort(); fill(); light(f.dt);
      // What was drawn now is where they came from next time.
      for (const c of cars) if (c.moves) { c.px = c.x; c.pz = c.z; c.pyaw = c.yaw; c.psteer = c.steer; c.pspin = c.spin; c.fresh = false; }
    },
  };
}
