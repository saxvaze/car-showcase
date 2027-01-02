import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { bakeTexture, pfbm, type N } from '../core/bake';
import { clamp, rng, smooth } from '../core/math';
import { LAYER, type Bang, type CarState, type Frame, type Kit, type Part } from '../core/types';
import { HERO } from './shape';
const { attribute, cameraPosition, cameraWorldMatrix, cross, float, mix, mrt, positionGeometry, positionWorld, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } = TSL as any;

/**
 * What the car leaves behind: pale smoke and spray from the tyres, dark tracks where rubber wiped the water away, sparks.
 * The computer only writes down where and when something was born. Where it is now, the graphics card works out from
 * that, so a frame in which nothing is born costs next to nothing, and a clock that stands still stops all of it.
 */
export const MOST = { smoke: 192, marks: 512, sparks: 128 };
/** Puffs a second from one sliding tyre and from one wheel at full speed, seconds they live, how thick one is. */
const SMOKE = { rate: 26, life: 2.3, thick: 0.46 }, SPRAY = { rate: 24, life: 0.6, thick: 0.15 };
/** Tracks: metres of one piece, half the width, seconds until the water has closed over them again, how dark. */
const TRACK = { step: 0.45, half: 0.105, dry: 22, dark: 0.64 };
/** On a dry road rubber stays much longer. */
const LASTS = 150;
/** A car that moves further than this between two frames was put there. */
const JUMP = 6;
/** How quickly the air stops a puff, 1/s. */
const AIR = 2.2;

// ---- the rules, plain numbers ----

/** 0..1, how much a tyre smokes. */
export const smokes = (slip: number) => smooth(0.15, 0.95, slip);
/** 0..1, how much water a wheel throws up at a speed in m/s. */
export const sprays = (v: number) => smooth(60 / 3.6, 115 / 3.6, Math.abs(v));
/** 0..1, how dark a track a tyre leaves. */
export const rubs = (slip: number) => smooth(0.3, 0.75, slip);
/** How many sparks a blow gives. */
export const sparksOf = (force: number) => (force < 2 ? 0 : Math.min(44, Math.round(5 + force * 3.5)));
/** How fast smoke leaves the tyre along the way the car faces, m/s. The car drags it along, and the tread throws it: at the road that moves with the car, minus the turning of the wheel. */
export const thrown = (v: number, wheel: number) => v * 0.3 + clamp((v - wheel) * 0.35, -5.5, 5.5);

/** A fixed number of things in a ring; a new one takes the place of the oldest. Sixteen numbers each, read by the graphics card as `a`, `b`, `c`, `d`. */
export class Row {
  readonly data: Float32Array; readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private buffer: THREE.InstancedInterleavedBuffer; private next = 0;
  /** How many there ever were. */ born = 0;
  /** When the last of them will be gone. */ until = -1;
  constructor(readonly most: number, corners: number[], material: THREE.Material, name: string) {
    this.data = new Float32Array(most * 16); this.buffer = new THREE.InstancedInterleavedBuffer(this.data, 16, 1); this.buffer.setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = 0;
    ['a', 'b', 'c', 'd'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    // Visible, though empty, until the first live frame: only so are its shaders built together with all the others.
    this.mesh = new THREE.Mesh(g, material); this.mesh.name = name; this.mesh.frustumCulled = false;
  }
  /** Where the numbers of a new one begin. */
  take(until: number): number { const i = this.next; this.next = (i + 1) % this.most; this.born++; this.until = Math.max(this.until, until); this.sent(); return i * 16; }
  sent() { this.buffer.needsUpdate = true; }
  show(now: number) { this.mesh.visible = now < this.until; this.mesh.geometry.instanceCount = Math.min(this.born, this.most); }
}

/** The tracks of two tyres as pieces that share their ends. The newest piece of each grows with the tyre until it is long enough. */
export class Tracks {
  private open = [-1, -1]; private bare = [true, true];
  constructor(readonly row: Row, private dry = TRACK.dry) {}
  lift(tyre: number) { this.open[tyre] = -1; }
  /** The tyre is here now and leaves a track this dark. */
  press(tyre: number, x: number, y: number, z: number, dark: number, now: number) {
    if (dark <= 0) { this.lift(tyre); return; }
    const d = this.row.data, i = this.open[tyre]; if (i < 0) { this.begin(tyre, x, y, z, dark, now); return; }
    const dx = x - d[i], dz = z - d[i + 1], far = Math.hypot(dx, dz), sx = (-dz / far) * TRACK.half, sz = (dx / far) * TRACK.half;
    // Wheels that spin on the spot: the track begins when the car moves off.
    if (far < 0.12) { if (this.bare[tyre]) { d[i + 13] = now; d[i + 10] = dark; } return; }
    if (this.bare[tyre]) { d[i + 2] = sx; d[i + 3] = sz; this.bare[tyre] = false; }
    // Turned back sharply: a ribbon would twist, so a new one begins.
    else if (sx * d[i + 2] + sz * d[i + 3] < 0) { this.begin(tyre, x, y, z, dark, now); return; }
    d[i + 4] = x; d[i + 5] = z; d[i + 6] = sx; d[i + 7] = sz; d[i + 9] = y; d[i + 11] = dark; d[i + 14] = now; this.row.until = now + this.dry; this.row.sent();
    if (far >= TRACK.step) { const k = this.begin(tyre, x, y, z, dark, now); d[k + 2] = d[k + 6] = sx; d[k + 3] = d[k + 7] = sz; this.bare[tyre] = false; }
  }
  private begin(tyre: number, x: number, y: number, z: number, dark: number, now: number): number {
    const d = this.row.data, i = this.row.take(now + this.dry); d[i] = d[i + 4] = x; d[i + 1] = d[i + 5] = z; d[i + 2] = d[i + 3] = d[i + 6] = d[i + 7] = 0; d[i + 8] = d[i + 9] = y; d[i + 10] = d[i + 11] = dark; d[i + 12] = this.row.born; d[i + 13] = d[i + 14] = now; d[i + 15] = 0;
    this.open[tyre] = i; this.bare[tyre] = true; return i;
  }
}

// ---- the looks ----

/** All of it is air or a film of water, so it must not write itself into the pictures of normals and movement. */
const airy = (o: THREE.MeshBasicMaterialParameters = {}): N => { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o }) as N; m.mrtNode = mrt({ normal: vec4(0), velocity: vec4(0) }); return m; };
const four = (name: string): N => attribute(name, 'vec4');
const CARD = [-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0];

/** a: place, time of birth. b: speed, seconds it lives. c: size, thickness, chance 0..1, height of the ground. d: the light where it was born. */
function smokeLook(now: N, cloud: THREE.Texture, tails: THREE.Vector4[]) {
  const m = airy(), a = four('a'), b = four('b'), c = four('c'), q = positionGeometry.xy, age = now.sub(a.w).max(0), k = age.div(b.w.max(0.01)).clamp(0, 1), alive = k.lessThan(1).select(float(1), float(0));
  // Flat and low: it spreads more than it rises, and the wind leans it the way it leans the steam from the lids.
  const size = c.x.mul(mix(float(0.28), float(1), k.pow(0.6))).mul(alive), gone = age.mul(-AIR).exp().oneMinus().div(AIR), wind = age.mul(age);
  const centre = a.xyz.add(b.xyz.mul(gone)).add(vec3(wind.mul(0.2), size.mul(0.42).add(age.mul(0.1)), wind.mul(0.07)));
  m.positionNode = centre.add(cameraWorldMatrix.element(0).xyz.mul(q.x).add(cameraWorldMatrix.element(1).xyz.mul(q.y.mul(0.7))).mul(size));
  const at = varying(q), life = varying(k), own = varying(c), light = varying(four('d').xyz), inside = at.length().oneMinus().max(0), spin = own.z.mul(43).add(life.mul(own.z.sub(0.5)).mul(1.8)), sin = spin.sin(), cos = spin.cos();
  const torn = texture(cloud, vec2(at.x.mul(cos).sub(at.y.mul(sin)), at.x.mul(sin).add(at.y.mul(cos))).mul(0.2).add(vec2(own.z.mul(7.3), own.z.mul(3.1).sub(life.mul(0.07))))), body = torn.x.mul(0.62).add(torn.y.mul(0.38)).sub(0.5).mul(1.5).add(0.5);
  const dens = smoothstep(life.mul(0.2).add(0.3), float(0.92), body.mul(0.72).add(inside.mul(0.62))).mul(smoothstep(0, 0.62, inside));
  // The tail lamps shine into it from close by; the rest of the street was added up where it was born.
  const lamp = uniformArray(tails, 'vec4'), glow = (i: number): N => { const t = lamp.element(i), d = positionWorld.sub(t.xyz), d2 = d.dot(d); return t.w.mul(0.12).div(d2.add(0.3)).mul(d2.div(49).oneMinus().max(0).pow(2)); }, red = glow(0).add(glow(1));
  m.colorNode = vec4(light.mul(at.y.mul(0.3).add(body.sub(0.5).mul(0.7)).add(0.85).max(0.15)).add(vec3(1, 0.085, 0.04).mul(red.div(red.mul(0.85).add(1)))), 1);
  m.opacityNode = dens.mul(own.y).mul(smoothstep(0, 0.07, life)).mul(life.oneMinus().max(0).pow(1.4)).mul(smoothstep(0, 0.3, positionWorld.y.sub(own.w))).mul(smoothstep(0.6, 2.8, cameraPosition.sub(positionWorld).length()));
  return m;
}

/** a, b: place and half the width to one side, at the start and at the end. c: heights and darkness there. d: its number, and when the tyre was there. */
function trackLook(now: N, newest: N, cloud: THREE.Texture, dry: number) {
  const m = airy({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), a = four('a'), b = four('b'), c = four('c'), d = four('d'), q = positionGeometry, flat = mix(a.xy, b.xy, q.y).add(mix(a.zw, b.zw, q.y).mul(q.x));
  m.positionNode = vec3(flat.x, mix(c.x, c.y, q.y).add(0.008), flat.y);
  const across = varying(q.x), dark = varying(mix(c.z, c.w, q.y)), age = varying(now.sub(mix(d.y, d.z, q.y))), old = varying(newest.sub(d.x).div(MOST.marks)), torn = texture(cloud, positionWorld.xz.mul(0.6)).y;
  const edge = smoothstep(0.5, 1, across.abs()).oneMinus(), ribs = across.mul(11).cos().mul(0.1).add(0.9);
  m.colorNode = vec4(0.004, 0.0045, 0.0055, 1);
  m.opacityNode = dark.mul(edge).mul(ribs).mul(torn.mul(0.7).add(0.62)).mul(TRACK.dark).mul(smoothstep(dry * 0.4, dry, age).oneMinus()).mul(smoothstep(0.7, 0.98, old).oneMinus()).clamp(0, 0.85);
  return m;
}

/** a: place, time of birth. b: speed, seconds it lives. c: size, heat, height of the ground. */
function sparkLook(now: N) {
  // Laid over each other, not added up: forty of them in one place would burn a white hole.
  const m = airy(), a = four('a'), b = four('b'), c = four('c'), q = positionGeometry.xy, age = now.sub(a.w), k = age.div(b.w.max(0.01)), alive = age.greaterThanEqual(0).and(k.lessThan(1)).select(float(1), float(0)), t = age.clamp(0, 1);
  const fell = a.y.add(b.y.mul(t)).sub(t.mul(t).mul(4.9)).max(c.z.add(0.012)), at = vec3(a.x.add(b.x.mul(t)), fell, a.z.add(b.z.mul(t))), fast = vec3(b.x, b.y.sub(t.mul(9.8)).add(1e-3), b.z), speed = fast.length().max(1e-3), along = fast.div(speed), eye = cameraPosition.sub(at), side = cross(along, eye).add(vec3(1e-5, 0, 1e-5)).normalize();
  // A streak as long as the shutter is open, never thinner than about a pixel.
  const wide = eye.length().mul(0.0011).max(0.006).mul(c.x).mul(alive), long = speed.mul(0.02).add(0.014).mul(alive);
  m.positionNode = at.add(side.mul(q.x).mul(wide)).sub(along.mul(q.y.oneMinus().mul(0.5)).mul(long));
  const hot = varying(k).oneMinus().clamp(0, 1), heat = varying(c.y), on = varying(q);
  m.colorNode = vec4(mix(vec3(1, 0.17, 0.03), vec3(1, 0.56, 0.22), hot).mul(hot.mul(hot).mul(12).add(1)).mul(heat), 1); m.fog = false;
  m.opacityNode = smoothstep(0.35, 1, on.x.abs()).oneMinus().mul(on.y.add(1).mul(0.5)).mul(smoothstep(0, 0.35, hot));
  return m;
}

// ---- the light ----

type Lit = THREE.PointLight | THREE.SpotLight;
const gap = new THREE.Vector3(), aim = new THREE.Vector3();
/** What all lamps but `not` give a puff of smoke at a place. Like the steam from the lids, it goes paler next to a sign instead of brighter. */
export function lightAt(lamps: readonly THREE.Object3D[], not: readonly THREE.Object3D[], x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  out.set(0.005, 0.0056, 0.0075);
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i] as Lit; if (!(l.intensity > 0) || not.includes(l)) continue; gap.set(l.position.x - x, l.position.y - y, l.position.z - z); const d2 = gap.lengthSq(), far = l.distance || 40; if (d2 > far * far) continue;
    let k = (l.intensity / Math.max(d2, 1.2)) * (1 - (d2 / (far * far)) ** 2) ** 2 * 0.25;
    if ((l as THREE.SpotLight).isSpotLight) { const s = l as THREE.SpotLight; aim.copy(s.position).sub(s.target.position).normalize(); k *= THREE.MathUtils.smoothstep(aim.dot(gap.normalize()), Math.cos(s.angle), Math.cos(s.angle * (1 - s.penumbra))); }
    out.x += l.color.r * k; out.y += l.color.g * k; out.z += l.color.b * k;
  }
  const grey = out.x * 0.3 + out.y * 0.55 + out.z * 0.15, pale = Math.min(0.5, grey * 0.5), less = 1 / (1 + grey * 1.9);
  return out.set(out.x + (grey - out.x) * pale, out.y + (grey - out.y) * pale, out.z + (grey - out.z) * pale).multiplyScalar(less);
}

/** By day no lamp has to be asked: the colours of sunlit smoke and dust. And nothing is wet: no spray, and tracks that stay. */
export interface Daylight { smoke: [number, number, number]; dust: [number, number, number] }
/** Dust from a wheel that rolls over a meadow: puffs a second, seconds, how thick. */
const DUST = { rate: 20, life: 1.9, thick: 0.42 };

export interface Trail extends Part { /** The car's own red lamps, which colour the smoke behind it. */ tails: THREE.Object3D[]; smoke: Row; marks: Row; sparks: Row }

export function createTrail(kit: Kit, day?: Daylight): Trail {
  const r = rng(427), object = new THREE.Group(), now = uniform(0), newest = uniform(0), red = [new THREE.Vector4(), new THREE.Vector4()], at = uv(); object.name = 'trail';
  const cloud = bakeTexture(kit.renderer, 256, vec4(pfbm(at, 4, 5).mul(0.9).add(0.5), pfbm(at.add(0.37), 9, 4).mul(0.9).add(0.5), 0, 1).clamp(0, 1));
  const smoke = new Row(MOST.smoke, CARD, smokeLook(now, cloud, red), 'tyre smoke'), marks = new Row(MOST.marks, [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], trackLook(now, newest, cloud, day ? LASTS : TRACK.dry), 'tyre tracks'), sparks = new Row(MOST.sparks, CARD, sparkLook(now), 'sparks'), tracks = new Tracks(marks, day ? LASTS : TRACK.dry);
  // The tracks lie on the road, which the mirror does not show either.
  marks.mesh.renderOrder = 1; marks.mesh.layers.set(LAYER.FINE); marks.mesh.layers.enable(LAYER.REAR); smoke.mesh.renderOrder = 5; sparks.mesh.renderOrder = 6; object.add(marks.mesh, smoke.mesh, sparks.mesh);

  // The group and not the list: it also holds the lamps that stand in for the nearest ones to throw a shadow.
  const lamps = (kit.lamps as unknown as { group?: THREE.Group }).group?.children ?? [], glow = new THREE.Vector3(); let look = -1;
  /** The four wheels on the ground, now and a frame ago; the back ones are 2 and 3. */
  const wheel = Array.from({ length: 4 }, () => new THREE.Vector3()), before = wheel.map(() => new THREE.Vector3()), owed = [0, 0, 0, 0], last = new THREE.Vector3(NaN, 0, 0);
  let known: CarState | null = null, turned = 0, blow = 0, scraped = 0, hitX = 0, hitZ = 0, clock = 0;

  function puff(i: number, k: number, dt: number, vx: number, vz: number, wet: boolean, o = wet ? SPRAY : SMOKE) {
    const u = r(), life = o.life * r.range(0.75, 1.25), n = smoke.take(clock + life), d = smoke.data, p = wheel[i], q = before[i], wild = wet ? 0.5 : 0.8;
    // Born somewhere between the last frame and this one, or a fast car would smoke in lumps.
    d[n] = q.x + (p.x - q.x) * u + r.range(-0.09, 0.09); d[n + 1] = p.y + 0.03; d[n + 2] = q.z + (p.z - q.z) * u + r.range(-0.09, 0.09); d[n + 3] = clock - dt * (1 - u);
    d[n + 4] = vx + r.range(-wild, wild); d[n + 5] = wet ? r.range(0.5, 1.3) : r.range(0.05, 0.55); d[n + 6] = vz + r.range(-wild, wild); d[n + 7] = life;
    d[n + 8] = (wet ? 0.75 : 1.15) * r.range(0.75, 1.25) * (0.7 + 0.3 * k); d[n + 9] = o.thick * (0.3 + 0.7 * k) * r.range(0.75, 1.1); d[n + 10] = r(); d[n + 11] = p.y;
    d[n + 12] = glow.x; d[n + 13] = glow.y; d[n + 14] = glow.z; d[n + 15] = 0;
  }
  function spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, ground: number, late: number) {
    const life = r.range(0.22, 0.5), born = clock + late * r(), n = sparks.take(born + life), d = sparks.data;
    d[n] = x; d[n + 1] = y; d[n + 2] = z; d[n + 3] = born; d[n + 4] = vx; d[n + 5] = vy; d[n + 6] = vz; d[n + 7] = life; d[n + 8] = r.range(0.7, 1.25); d[n + 9] = r.range(0.5, 1); d[n + 10] = ground;
  }
  function burst(b: Bang, s: CarState, vx: number, vz: number) {
    // They spray out between the two, along the wall and up; straight back they would only fly into the car. What the car still has of its speed they keep, but not into the wall.
    if (b.what === 'wood' || b.what === 'earth') { if (day) { glow.fromArray(day.dust); for (let i = Math.min(12, 2 + Math.round(b.force * 1.5)); i > 0; i--) { const u = r.int(0, 1); puff(u, 1, 0, b.nx * 1.2 + vx * 0.3, b.nz * 1.2 + vz * 0.3, false, DUST); } } return; }
    const n = sparksOf(b.force), wild = 2.6 + Math.min(b.force, 12) * 0.3, high = b.what === 'kerb' ? 0.1 : 0.42, into = Math.min(0, vx * b.nx + vz * b.nz), kx = (vx - b.nx * into) * 0.4, kz = (vz - b.nz * into) * 0.4;
    for (let i = 0; i < n; i++) { const out = r.range(-0.5, 0.15), side = r.range(-wild, wild), along = r.range(-0.3, 0.3); spark(b.x - b.nz * along, s.position.y + high * r.range(0.7, 1.4), b.z + b.nx * along, b.nx * out - b.nz * side + kx, r.range(0.6, 3.6), b.nz * out + b.nx * side + kz, s.position.y, 0.07); }
  }

  const trail: Trail = {
    object, tails: [], smoke, marks, sparks,
    update(f: Frame) {
      const { dt, car: s } = f; if (!(dt > 0)) return; clock += dt; now.value = clock;
      if (s) {
        const z = s.size ?? HERO, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), bang = s.bang, rear = s.spinRear ?? s.spin, slip = s.slip ?? 0, slide = s.slide ?? 0, lie = s.lie;
        for (let i = 0; i < 4; i++) {
          const x = ((i % 2 ? 1 : -1) * z.track) / 2, back = ((i < 2 ? -1 : 1) * z.wheelbase) / 2; before[i].copy(wheel[i]);
          wheel[i].set(s.position.x + x * cos + back * sin, s.position.y - (lie ? lie.pitch * back + lie.roll * x : 0), s.position.z - x * sin + back * cos);
        }
        // Another car, or the same one put somewhere else: nothing may be drawn across the gap.
        if (s !== known || !(last.distanceTo(s.position) < JUMP)) { known = s; for (let i = 0; i < 4; i++) before[i].copy(wheel[i]); tracks.lift(0); tracks.lift(1); owed.fill(0); turned = rear - (s.speed * dt) / z.wheelRadius; blow = bang?.n ?? 0; look = -1; hitX = z.width / 2; hitZ = -z.length / 4; }
        last.copy(s.position);
        // Over the ground: the way it faces, and sideways at the back.
        const spun = clamp(((rear - turned) / dt) * z.wheelRadius, -70, 70), vx = -sin * s.speed - cos * slide, vz = -cos * s.speed + sin * slide, loose = s.loose ?? 0, grass = day !== undefined && loose > 0.35, k = smokes(slip), mist = grass ? loose * smooth(4, 16, Math.abs(s.speed)) : day ? 0 : sprays(s.speed); turned = rear;
        if (day) glow.fromArray(grass ? day.dust : day.smoke); else if ((k > 0 || mist > 0) && (look < 0 || clock - look > 0.12)) { look = clock; lightAt(lamps, trail.tails, s.position.x + sin * z.wheelbase * 0.6, s.position.y + 0.6, s.position.z + cos * z.wheelbase * 0.6, glow); }
        const go = thrown(s.speed, spun), gx = -sin * go - cos * slide * 0.4, gz = -cos * go + sin * slide * 0.4;
        for (let i = 0; i < 4; i++) {
          // A tyre that slides smokes, one that rolls sprays.
          const smoky = i > 1 && k > 0, rate = smoky ? SMOKE.rate * (0.25 + 0.75 * k) : (grass ? (i > 1 ? DUST.rate : 0) : SPRAY.rate) * mist; if (!rate) { owed[i] = 0; continue; }
          for (owed[i] += rate * dt; owed[i] >= 1; owed[i]--) if (smoky) puff(i, k, dt, gx, gz, false); else if (grass) puff(i, mist, dt, vx * 0.35, vz * 0.35, false, DUST); else puff(i, mist, dt, vx * 0.75, vz * 0.75, true);
        }
        const dark = grass ? 0 : rubs(slip); for (let i = 0; i < 2; i++) { const p = wheel[i + 2]; tracks.press(i, p.x, p.y, p.z, dark, clock); }
        if (bang && bang.n !== blow) { blow = bang.n; const dx = bang.x - s.position.x, dz = bang.z - s.position.z; hitX = dx * cos - dz * sin; hitZ = dx * sin + dz * cos; burst(bang, s, vx, vz); }
        // Scraping goes on where the last blow was.
        const rub = (bang?.what === 'wood' || bang?.what === 'earth' ? 0 : 1) * smooth(0.3, 1, s.scrape ?? 0) * smooth(1, 6, Math.hypot(vx, vz)); if (!(rub > 0)) scraped = 0;
        else for (scraped += (8 + 34 * rub) * dt; scraped >= 1; scraped--) spark(s.position.x + hitX * cos + hitZ * sin, s.position.y + r.range(0.3, 0.6), s.position.z - hitX * sin + hitZ * cos, vx * r.range(0.3, 0.7) + r.range(-1, 1), r.range(0.2, 2), vz * r.range(0.3, 0.7) + r.range(-1, 1), s.position.y, dt);
      }
      newest.value = marks.born; smoke.show(clock); marks.show(clock); sparks.show(clock);
      if (smoke.mesh.visible) for (let i = 0; i < 2; i++) { const l = trail.tails[i] as THREE.PointLight | undefined; if (l) red[i].set(l.position.x, l.position.y, l.position.z, l.intensity); else red[i].w = 0; }
    },
  };
  return trail;
}
