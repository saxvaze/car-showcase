import * as THREE from 'three/webgpu';
import { AVENUES, BLOCKS, CORNER, KERB, LAMPS, LOTS, START, STREETS, TOUR } from '../city/plan';
import { clamp, smooth } from '../core/math';
import type { Bang, CarState, Controls, Fleet, Frame, Obstacle } from '../core/types';
import { DESIGNS } from '../car';
import { PlayerCamera, type CameraMode } from '../drive/cameras';
import { Drive } from '../drive/car';
import { Input } from '../drive/input';
import { Pilot } from '../drive/pilot';
import { tourTrack } from '../drive/route';
import { HERO } from '../drive/shape';
import { Sound, type Heard } from '../drive/sound';
import { createTraffic } from '../traffic';
import type { LabPage } from './lab';
import { Lab } from './lab';

/** Driving without a city: grey houses, plain road, a red box with wheels, boxes for traffic, and the tour drawn on the ground. */
const std = (color: string, roughness = 0.7, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color, roughness, metalness }), glow = (color: string, k: number) => new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b; };

function place(): THREE.Group {
  const g = new THREE.Group(), m = new THREE.Matrix4(), road = new THREE.Mesh(new THREE.PlaneGeometry(440, 560).rotateX(-Math.PI / 2), std('#17181b', 0.45)); road.receiveShadow = true; g.add(road);
  for (const b of BLOCKS) { const { x0, x1, z0, z1 } = b.kerb, r = b.kind === 'lots' || b.kind === 'plaza' ? CORNER : 0.01, s = new THREE.Shape(); s.moveTo(x0 + r, -z0); s.lineTo(x1 - r, -z0); s.absarc(x1 - r, -z0 - r, r, Math.PI / 2, 0, true); s.lineTo(x1, -z1 + r); s.absarc(x1 - r, -z1 + r, r, 0, -Math.PI / 2, true); s.lineTo(x0 + r, -z1); s.absarc(x0 + r, -z1 + r, r, -Math.PI / 2, -Math.PI, true); s.lineTo(x0, -z0 - r); s.absarc(x0 + r, -z0 - r, r, Math.PI, Math.PI / 2, true); const p = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: KERB, bevelEnabled: false }).rotateX(-Math.PI / 2), std('#3a3a3c', 0.8)); p.receiveShadow = true; g.add(p); }
  const many = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, at: (i: number) => THREE.Matrix4) => { const i = new THREE.InstancedMesh(geo, mat, n); for (let k = 0; k < n; k++) i.setMatrixAt(k, at(k)); i.computeBoundingSphere(); g.add(i); return i; }, unit = new THREE.BoxGeometry(1, 1, 1);
  many(unit, std('#55565c', 0.85), LOTS.length, (i) => m.makeScale(LOTS[i].w, LOTS[i].h, LOTS[i].d).setPosition(LOTS[i].x, LOTS[i].h / 2, LOTS[i].z));
  const sill = LOTS.filter((l) => l.faces.length); many(unit, glow('#ffca8a', 0.9), sill.length, (i) => m.makeScale(sill[i].w + 0.1, 2.2, sill[i].d + 0.1).setPosition(sill[i].x, 2, sill[i].z));
  many(unit, std('#1b1c1e', 0.5), LAMPS.length, (i) => m.makeScale(0.16, 8, 0.16).setPosition(LAMPS[i].x, 4, LAMPS[i].z));
  const lines: THREE.Matrix4[] = []; for (const a of AVENUES) for (let z = -236; z < 236; z += 3) for (const o of [0, -3.6, 3.6]) if (!STREETS.some((s) => Math.abs(s.at - z) < 11) && (!o || (z + 236) % 9 === 0)) lines.push(new THREE.Matrix4().makeScale(0.12, 0.01, 3).setPosition(a.at + o, 0.012, z)); for (const s of STREETS) for (let x = -176; x < 176; x += 3) if (!AVENUES.some((a) => Math.abs(a.at - x) < 15)) lines.push(new THREE.Matrix4().makeScale(3, 0.01, 0.12).setPosition(x, 0.012, s.at));
  many(unit, glow('#c9c3a4', 0.35), lines.length, (i) => lines[i]);
  const t = tourTrack(TOUR), n = Math.floor(t.length / 2); many(unit, glow('#27c4ff', 0.5), n, (i) => { const p = t.at(i * 2); return m.makeRotationY(p.yaw).scale(new THREE.Vector3(0.09, 0.01, 0.9)).setPosition(p.x, 0.02, p.z); }).name = 'tour';
  return g;
}

/** The Cadillac as boxes, in its true sizes. Enough to see it lean, dip and steer. */
function boxCar() {
  const root = new THREE.Group(), body = new THREE.Group(), red = std('#8c0d14', 0.25, 0.6), chrome = std('#d8d8dc', 0.15, 1), black = std('#0c0c0d', 0.3), white = std('#cfcabd', 0.6), back = HERO.length / 2 - HERO.wheelbase / 2 - HERO.frontOverhang, W = HERO.width, len = HERO.length; root.add(body);
  body.add(box(W, 0.44, len, red, 0, 0.62, back), box(W - 0.12, 0.13, 2.0, red, 0, 0.9, -1.42), box(W - 0.2, 0.12, 1.5, red, 0, 0.9, 2.2), box(1.5, 0.4, 2.0, black, 0, 1.12, 0.45), box(1.44, 0.06, 1.75, red, 0, 1.34, 0.5), box(W - 0.04, 0.17, 0.16, chrome, 0, 0.45, back - len / 2 - 0.0), box(W - 0.04, 0.17, 0.16, chrome, 0, 0.45, back + len / 2 - 0.09));
  for (const s of [-1, 1]) { body.add(box(0.09, 0.05, 2.1, chrome, s * 0.62, 0.985, -1.4)); const fin = box(0.1, 0.34, 1.7, red, s * (W / 2 - 0.08), 0.98, 2.28); fin.rotation.x = -0.12; body.add(fin); body.add(box(0.07, 0.1, 0.08, glow('#ff2a1c', 4), s * (W / 2 - 0.08), 1.03, back + len / 2 - 0.02)); body.add(box(0.36, 0.13, 0.04, glow('#fff0d0', 5), s * 0.72, 0.7, back - len / 2 - 0.02)); }
  const stop = [-1, 1].map((s) => { const b = box(0.3, 0.12, 0.03, glow('#ff1a10', 0.3), s * 0.68, 0.6, back + len / 2 + 0.01); body.add(b); return b; });
  const wheels = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => { const turn = new THREE.Group(), roll = new THREE.Group(), tyre = new THREE.Mesh(new THREE.CylinderGeometry(HERO.wheelRadius, HERO.wheelRadius, 0.2, 28).rotateZ(Math.PI / 2), black); tyre.castShadow = true; roll.add(tyre, new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.21, 28).rotateZ(Math.PI / 2), white), box(0.22, 0.42, 0.06, chrome)); turn.add(roll); turn.position.set((x * HERO.track) / 2, HERO.wheelRadius, (z * HERO.wheelbase) / 2); root.add(turn); return { turn, roll, front: z < 0 }; });
  return { root, pose(d: Drive) { const s = d.state; root.position.copy(s.position); root.rotation.y = s.yaw; body.position.y = s.heave; body.rotation.set(s.pitch, 0, -s.roll); for (const w of wheels) { w.roll.rotation.x = -s.spin; if (w.front) w.turn.rotation.y = s.steer; } for (const b of stop) (b.material as THREE.MeshBasicNodeMaterial).color.set('#ff1a10').multiplyScalar(s.brake > 0.05 ? 6 : 0.3); } };
}

/** A stand-in for the real fleet: one box, one cabin and four lamps per car. */
function boxFleet(): Fleet {
  const MAX = 700, kinds = [{ id: 'cab', halfW: 0.94, halfL: 2.46, wheelbase: 2.85, weight: 4, parks: true, tint: '#c98a10' }, { id: 'sedan', halfW: 0.93, halfL: 2.42, wheelbase: 2.83, weight: 4, parks: true, tint: '#30353d' }, { id: 'suv', halfW: 0.98, halfL: 2.45, wheelbase: 2.88, weight: 3, parks: true, tint: '#8d9096' }, { id: 'van', halfW: 1, halfL: 2.8, wheelbase: 3.4, weight: 1, parks: true, tint: '#a9a498' }], unit = new THREE.BoxGeometry(1, 1, 1), object = new THREE.Group(), make = (m: THREE.Material, per = 1) => { const i = new THREE.InstancedMesh(unit, m, MAX * per); i.count = 0; i.frustumCulled = false; i.castShadow = i.receiveShadow = true; object.add(i); return i; };
  const low = make(std('#ffffff', 0.35, 0.3)), top = make(std('#0d0f12', 0.2)), lamps = make(new THREE.MeshBasicNodeMaterial({ color: '#ffffff' }), 4), m = new THREE.Matrix4(), p = new THREE.Matrix4(), c = new THREE.Color(), of: number[] = [], sent = () => { low.instanceMatrix.needsUpdate = top.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true; if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true; };
  const put = (i: number, x: number, z: number, yaw: number, on: { brake: boolean; left: boolean; right: boolean } | null) => { const k = kinds[of[i]], tall = k.id === 'van' ? 1.3 : k.id === 'suv' ? 0.75 : 0.55; m.makeRotationY(yaw).setPosition(x, 0, z); low.setMatrixAt(i, p.makeScale(k.halfW * 2, 0.6, k.halfL * 2).setPosition(0, 0.6, 0).premultiply(m)); top.setMatrixAt(i, p.makeScale(k.halfW * 1.7, tall, k.halfL * 1.15).setPosition(0, 0.9 + tall / 2, 0.2).premultiply(m)); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], j) => { lamps.setMatrixAt(i * 4 + j, p.makeScale(0.34, 0.12, 0.05).setPosition(sx * k.halfW * 0.72, 0.72, sz * k.halfL).premultiply(m)); const side = on && (sx < 0 ? on.left : on.right); c.set(side ? '#ff8a10' : sz < 0 ? '#fff2dc' : '#ff1c10').multiplyScalar(!on ? 0.03 : side ? 6 : sz < 0 ? 5 : on.brake ? 6 : 1.1); lamps.setColorAt(i * 4 + j, c); }); };
  const add = (kind: number) => { const i = of.push(kind) - 1; low.count = top.count = of.length; lamps.count = of.length * 4; low.setColorAt(i, c.set(kinds[kind].tint)); return i; };
  return { object, kinds, park(cars) { for (const q of cars) put(add(q.kind), q.x, q.z, q.yaw, null); }, move(i, x, z, yaw) { put(i, x, z, yaw, null); sent(); }, add: (k) => add(k), place(i, x, z, yaw, _s, _r, on) { put(i, x, z, yaw, on); sent(); } };
}

const page: LabPage = (engine) => {
  const lab = new Lab(engine), { world } = lab, f = world.frame; world.scene.add(place(), new THREE.HemisphereLight('#3a4460', '#2a2018', 1.1));
  for (const l of LAMPS) { const x = l.x + Math.sin(l.yaw) * (l.avenue ? 2.4 : 1.8), z = l.z + Math.cos(l.yaw) * (l.avenue ? 2.4 : 1.8); world.lamps.add({ at: [x, 8, z], color: '#ffb46b', power: 420, reach: 26, hero: true, cone: { to: [x, 0, z], angle: 1.15, soft: 0.9 } }); }
  const car = boxCar(), drive = new Drive(HERO), pilot = new Pilot(), cam = new PlayerCamera(), input = new Input(), people: Obstacle[] = []; world.scene.add(car.root); world.probe.hide(car.root); drive.reset(START.x, START.z, START.yaw, 5); f.walkers = people;
  f.focus.copy(drive.state.position); world.add(createTraffic(world.kit, boxFleet())); const post = box(0.5, 1.75, 0.35, glow('#35ff8a', 0.8)); post.visible = false; world.scene.add(post);
  const api = { lab, drive, pilot, cam, input, film: true, hands: null as Controls | null, free: false, reason: () => pilot.reason,
    person(x: number, z: number) { people.push({ x, z, yaw: 0, halfW: 0.28, halfL: 0.28, speed: 0 }); post.position.set(x, 0.88, z); post.visible = true; }, view(m: CameraMode) { while (cam.mode !== m) cam.next(); },
    /** Runs on without drawing, then draws a few frames so that the picture has settled. */
    async run(seconds: number, hands: Controls | 'pilot' | null = 'pilot', draw = 14) { lab.held = true; api.film = hands === 'pilot'; api.hands = hands === 'pilot' ? null : hands; for (let i = 0; i < Math.round(seconds * 60); i++) { turn(1 / 60); world.update(1 / 60); } for (let i = 0; i < draw; i++) { lab.step(1 / 60); await new Promise((r) => requestAnimationFrame(r)); } const s = drive.state; return { x: +s.position.x.toFixed(1), z: +s.position.z.toFixed(1), kmh: +(s.speed * 3.6).toFixed(1), steer: +s.steer.toFixed(2), pitch: +s.pitch.toFixed(4), roll: +s.roll.toFixed(4), why: pilot.reason }; },
    sound: (volume?: number, tape?: boolean, car?: string, takes?: boolean) => measure(volume, tape, car, takes) };
  const turn = (dt: number) => { drive.step(dt, api.hands ?? (api.film ? pilot.controls(drive.state, f) : input.controls()), f.vehicles, f.walkers); f.car = drive.state; f.focus.copy(drive.state.position); car.pose(drive); if (!api.free) cam.update(dt, drive.state, world.camera, f); };
  input.on('camera', () => cam.next()).on('cinema', () => { api.film = !api.film; }); lab.onFrame = (dt) => turn(dt);
  Object.assign(window, { D: api }); return lab;
};
export default page;

// ---- the ears ----

/** What the car hits at the end of the story: when, what, how hard. The last ones are a car being pushed along. */
const BLOWS: [number, Bang['what'], number][] = [[71, 'car', 1], [72.5, 'car', 4], [74.5, 'wall', 12], [77, 'wall', 30], [79.5, 'post', 6], [81.5, 'kerb', 3], ...Array.from({ length: 30 }, (_, i): [number, Bang['what'], number] => [83 + i / 15, 'car', 1.2]), [100, 'wood', 6], [101.5, 'earth', 2]];
/** Flat out, sliding, locked, spinning, scraping, hitting: written by hand, so that the numbers can be compared while the physics is being tuned. */
function stunt(s: CarState, t: number, top: number, radius: number) {
  const during = (a: number, b: number) => smooth(a, a + 0.3, t) * (1 - smooth(b - 0.3, b, t)), flat = during(51, 54.5), slide = during(56, 59), lock = during(60, 62.5), burn = during(63.5, 66.5), along = during(67.5, 69.5), drift = during(88, 91), smoke = during(92, 94.5), meadow = during(96, 99);
  s.speed = flat * top + slide * 12 + lock * (14 - 4 * (t - 60)) + burn + along * 10 + drift * 12 + smoke + meadow * 14; s.throttle = flat + 0.6 * (slide + drift) + burn + smoke + 0.3 * meadow; s.brake = 0; s.rpm = 0.95 * flat + 0.5 * slide + 0.3 * lock + 0.85 * (burn + smoke) + 0.35 * along + 0.5 * drift + 0.45 * meadow; s.gear = 3; s.steer = 0; s.loose = meadow;
  s.slide = 5.5 * (slide + drift); s.slip = Math.max(0.9 * (slide + drift), lock, burn, smoke); s.scrape = 0.8 * along; s.spin += s.speed / 60 / radius; s.spinRear = (s.spinRear ?? 0) + (s.speed * (lock > 0 ? 0 : 1) + 13 * (burn + smoke)) / 60 / radius;
  const b = s.bang!; for (let i = b.n; i < BLOWS.length && t >= BLOWS[i][0]; i++) { b.n++; [, b.what, b.force] = BLOWS[i]; b.x = s.position.x - 1; b.z = s.position.z - 2.4; }
}

/**
 * Drives a little story into an offline context and measures what comes out, because nobody can listen here. Up to 50 s the car really drives, at 60 km/h;
 * then it does what it should not; from 87 s on out in the country, and from 104 s it really drives again, flat out through all its gears.
 */
export async function measure(volume = 0.7, tape = true, car = 'cadillac-59', takes = true) {
  const own = { ...DESIGNS.find((d) => d.id === car)?.nature }; if (!tape) delete own.tape;
  const rate = 44100, long = 116, ctx = new OfflineAudioContext(2, rate * long, rate), sound = new Sound(ctx), d = new Drive(HERO, own); sound.volume = volume; if (own.tape) await sound.load(own.tape); if (takes) await sound.gather(); else Object.assign(sound, { asked: true }); d.reset(START.x, START.z, 0);
  const f = { dt: 1 / 60, t: 0, eye: new THREE.Vector3(), focus: new THREE.Vector3(), car: d.state, vehicles: [], walkers: [] } as unknown as Frame, off: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }, hand: CarState = { ...d.state, position: new THREE.Vector3(-178, 0, 0), spin: 0, spinRear: 0, bang: { n: 0, force: 0, x: 0, z: 0, nx: 0, nz: 1, what: 'car' } }, at = (t: number, v: number): Controls => (t < 5 ? { ...off, brake: 0.4 } : t < 20 ? { ...off, throttle: v < 16.3 ? 1 : clamp(0.3 + 1.5 * (16.7 - v), 0, 1) } : t < 26 ? off : t < 31 ? { ...off, brake: 0.45 } : { ...off, brake: 0.4 });
  const said = { horn: false, flash: 0 }, story: [string, number, number][] = [['idle', 2, 5], ['pulling away', 5.5, 8], ['cruise', 14, 20], ['overrun', 20.3, 23], ['braking', 26, 28], ['standing', 32, 34.8], ['horn', 35.2, 36.3], ['shutters', 38, 39.5], ['train', 42, 48], ['flat out', 52, 54], ['slide', 56.5, 58.5], ['locked', 60.5, 62], ['burnout', 64.2, 66], ['scraping', 68, 69], ['nudge', 71, 71.5], ['car at 4', 72.5, 73], ['wall at 12', 74.5, 75], ['wall at 30', 77, 77.5], ['post at 6', 79.5, 80], ['kerb at 3', 81.5, 82], ['pushing', 83, 85], ['dry slide', 88.5, 90.5], ['dry burnout', 92.5, 94], ['meadow', 96.5, 98.5], ['tree at 6', 100, 100.5], ['bush at 2', 101.5, 102], ['all gears', 105, 112], ['lifting', 113, 114.5]], shifts: string[] = []; let gear = 1;
  for (let i = 1; i < long * 60; i++) { const t = i / 60; void ctx.suspend(t).then(() => { f.t = t; const wild = t > 50 && t < 104, s = wild ? hand : d.state; if (Math.abs(t - 104) < 0.001) d.reset(START.x, 300, 0); if (wild) stunt(hand, t, d.nature.top, HERO.wheelRadius); else d.step(1 / 60, t > 104 ? { ...off, throttle: t > 105 && t < 113 ? 1 : 0 } : at(t, d.state.speed), [], []); if (t > 104 && d.state.gear !== gear) { gear = d.state.gear; shifts.push(`${gear} at ${(t - 105).toFixed(1)} s, ${(d.state.speed * 3.6).toFixed(0)} km/h`); } f.eye.copy(s.position).add(new THREE.Vector3(0, 1.7, 6.5)); if (t > 41 && t < 104) s.position.x = -178; const info: Heard = { train: { z: (45 - t) * 20 + s.position.z, on: t > 41 && !wild }, left: t > 32 && t < 34.5, wild: t > 87 ? { trees: 0.3, water: 0, high: 0.2 } : undefined }; sound.update(1 / 60, s, f, info);
    const h = t > 35 && t < 36.3; if (h !== said.horn) { said.horn = h; sound.horn(h); } if (t > 38 && t < 39.5 && t - said.flash > 0.23) { said.flash = t; sound.shutter({ x: d.state.position.x + 6, y: 1.5, z: d.state.position.z - 3 }); } void ctx.resume(); }); }
  const out = await ctx.startRendering(), L = out.getChannelData(0), R = out.getChannelData(1), db = (x: number) => +(20 * Math.log10(Math.max(x, 1e-9))).toFixed(1), N = 8192, table: Record<string, unknown>[] = [];
  let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  for (const [name, a, b] of story) {
    const i0 = Math.round(a * rate), i1 = Math.round(b * rate); let sum = 0, top = 0, step = 0; for (let i = i0; i < i1; i++) { const m = (L[i] + R[i]) / 2; sum += (L[i] * L[i] + R[i] * R[i]) / 2; top = Math.max(top, Math.abs(L[i]), Math.abs(R[i])); if (i > i0 + 1) step = Math.max(step, Math.abs(m - (L[i - 1] + R[i - 1]) + (L[i - 2] + R[i - 2]) / 2)); } const rms = Math.sqrt(sum / (i1 - i0));
    const pow = new Float64Array(N / 2); let n = 0; for (let s = i0; s + N < i1; s += N) { const p = spectrum(L, R, s, N); for (let k = 0; k < N / 2; k++) pow[k] += p[k]; n++; } let all = 0, mid = 0, high = 0, low = 0, best = 0; for (let k = 2; k < N / 2; k++) { const hz = (k * rate) / N; all += pow[k]; mid += pow[k] * hz; if (hz > 4000) high += pow[k]; if (hz < 60) low += pow[k]; if (pow[k] > pow[best]) best = k; }
    table.push({ name, loud: db(rms), peak: db(top), crest: +(db(top) - db(rms)).toFixed(1), centre: Math.round(mid / all), over4k: db(Math.sqrt(high / all)), under60: Math.round((low / all) * 100) + '%', strongest: Math.round((best * rate) / N), jump: +(step / rms).toFixed(2) });
  }
  draw(L, R, rate, long, story); return { peak: db(peak), clipped: peak >= 1, table, shifts, out };
}
function spectrum(L: Float32Array, R: Float32Array, at: number, n: number): Float64Array {
  const re = new Float64Array(n), im = new Float64Array(n); for (let i = 0; i < n; i++) re[i] = ((L[at + i] + R[at + i]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (let s = 2; s <= n; s <<= 1) { const a = (-2 * Math.PI) / s, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += s) { let cr = 1, ci = 0; for (let k = 0; k < s / 2; k++) { const u = i + k, v = u + s / 2, xr = re[v] * cr - im[v] * ci, xi = re[v] * ci + im[v] * cr; re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi; const q = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = q; } } }
  const p = new Float64Array(n / 2); for (let k = 0; k < n / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k]; return p;
}
/** The story as a picture: pitch upwards on a log scale, time to the right, the wave underneath. */
function draw(L: Float32Array, R: Float32Array, rate: number, long: number, story: [string, number, number][]) {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 900; c.style.cssText = 'position:fixed;inset:0;z-index:9'; document.body.append(c); const g = c.getContext('2d')!, H = 700; g.fillStyle = '#000'; g.fillRect(0, 0, 1600, 900); const im = g.createImageData(1600, H), N = 4096;
  for (let x = 0; x < 1600; x++) { const at = Math.min(L.length - N, Math.floor((x / 1600) * L.length)), p = spectrum(L, R, at, N); for (let y = 0; y < H; y++) { const hz = 25 * Math.pow(12000 / 25, 1 - y / H), k = (hz * N) / rate, i = Math.floor(k), v = Math.max(0, Math.min(1, (10 * Math.log10(p[i] + (p[i + 1] - p[i]) * (k - i) + 1e-12) + 40) / 85)), o = (y * 1600 + x) * 4; im.data[o] = 255 * Math.min(1, v * 1.8); im.data[o + 1] = 255 * Math.max(0, v * 1.7 - 0.6); im.data[o + 2] = 255 * Math.max(0, v < 0.5 ? v * 0.9 : v * 2 - 1); im.data[o + 3] = 255; } }
  g.putImageData(im, 0, 0); g.fillStyle = '#7fd3ff'; for (let x = 0; x < 1600; x++) { const a = Math.floor((x / 1600) * L.length), b = Math.floor(((x + 1) / 1600) * L.length); let t = 0; for (let i = a; i < b; i++) t = Math.max(t, Math.abs(L[i]), Math.abs(R[i])); g.fillRect(x, 800 - t * 95, 1, t * 190); }
  g.fillStyle = '#fff'; g.font = '15px sans-serif'; for (const [i, [n, a]] of story.entries()) g.fillText(n, (a / long) * 1600, 725 + 15 * (i % 4)); for (const hz of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) g.fillText(hz + ' Hz', 4, H * (1 - Math.log(hz / 25) / Math.log(480)));
}
