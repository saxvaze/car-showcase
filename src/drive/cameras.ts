import * as THREE from 'three/webgpu';
import { clamp, damp, lerp, smooth, turn } from '../core/math';
import type { CarModel, CarState, Frame } from '../core/types';
import { type Bed, STREET } from './bed';
import { pointBox } from './shape';

export type CameraMode = 'chase' | 'low' | 'bonnet' | 'cabin';
const MODES: CameraMode[] = ['chase', 'low', 'bonnet', 'cabin'];
/** How far behind, how high, and where it looks: metres from the middle of the car. */
const CHASE = { back: 6.5, high: 1.75, aim: 1.02, ahead: 2.4 }, LOW = { side: -1.85, back: 5.6, high: 0.62, across: 1.45 };

/** Share of the way that is free of houses from a place, this far along an angle. */
const round = (bed: Bed, x: number, z: number, yaw: number, far: number) => bed.sight(x, z, x + Math.sin(yaw) * far, z + Math.cos(yaw) * far);

/** Flat out, m/s: there the lens is as wide and the camera as far back as they get. */
const FAST = 39;
/** How quickly the camera may swing round the car, radians a second: as a rule, and while the car spins. Then it rather stands still and watches. */
const SWING = { most: 2.2, spin: 0.5 };
/** A blow moves the camera by at most this many metres and radians, and is over after this many seconds. */
const SHAKE = { push: 0.05, lift: 0.03, tilt: 0.012, long: 0.4 };

/** From the driver's eyes: how far down he looks (the dials belong in the picture), how wide, and how far into a bend for each radian of the front wheels. */
const CABIN = { down: 0.13, fov: 58, bend: 0.3 };

/** The four views while driving. Heavy like a camera car: it follows a moment late and swings a little wide. */
export class PlayerCamera {
  constructor(private bed: Bed = STREET) {}
  mode: CameraMode = 'chase';
  /** Of the car being driven, when known: the bonnet view sits exactly there. */
  anchors: Partial<CarModel['anchors']> | null = null;
  private yaw = 0; private orbit = { yaw: 0, pitch: 0 }; private near = 1; private lens = 1; private free = 1; private lift = 0; private pull = 0; private lead = 0; private idle = 99; private last = new THREE.Vector3(NaN, 0, 0); private cut = true;
  /** The way the car really goes, m/s; how much it slides and how fast it spins, both smoothed; how fast the camera swings; the height of the ground. */
  private vx = 0; private vz = 0; private drift = 0; private spin = 0; private faced = 0; private swing = 0; private ground = 0;
  /** How steep the hill under the car is, metres up per metre ahead, a moment late. */
  private slope = 0;
  /** The last blow: its number, how hard, seconds ago, which way. And the trembling of speed. */
  private blow = 0; private hard = 0; private ago = 9; private nx = 0; private nz = 0; private buzz = 0; private time = 0;
  private at = new THREE.Vector3(); private to = new THREE.Vector3(); private up = new THREE.Vector3(); private turned = new THREE.Quaternion(); private euler = new THREE.Euler(0, 0, 0, 'YXZ');

  /** On the car itself rather than behind it. */
  private get aboard() { return this.mode === 'bonnet' || this.mode === 'cabin'; }
  private gaze = 0; private lean = new THREE.Quaternion();

  next() { this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length]; this.orbit.yaw = this.orbit.pitch = 0; this.idle = 99; this.cut = true; }
  /** The mouse, in pixels. */
  drag(dx: number, dy: number) { const o = this.orbit, k = this.aboard ? 0.0022 : 0.0045; o.yaw -= dx * k; o.pitch += dy * k * 0.75; if (this.aboard) { const most = this.mode === 'cabin' ? 1.9 : 2.5; o.yaw = clamp(o.yaw, -most, most); o.pitch = clamp(o.pitch, -0.5, 0.45); } this.idle = 0; }
  zoom(d: number) { if (this.aboard) this.lens = clamp(this.lens * Math.exp(d * 0.0006), 0.72, 1.25); else this.near = clamp(this.near * Math.exp(d * 0.0008), 0.72, 1.75); }

  update(dt: number, s: CarState, camera: THREE.PerspectiveCamera, f: Frame) {
    const dx = s.position.x - this.last.x, dz = s.position.z - this.last.z; if (!(this.last.distanceTo(s.position) < 6)) this.cut = true; this.last.copy(s.position);
    const o = this.orbit, moving = Math.abs(s.speed), cut = this.cut; this.cut = false;
    if (cut) { this.yaw = this.faced = s.yaw; this.free = 1; this.lift = this.pull = this.drift = this.spin = this.swing = 0; this.lead = s.speed; this.vx = -Math.sin(s.yaw) * s.speed; this.vz = -Math.cos(s.yaw) * s.speed; this.ground = s.position.y; this.slope = Math.tan(s.lie?.pitch ?? 0); this.blow = s.bang?.n ?? 0; }
    else if (dt > 0) { this.vx = damp(this.vx, dx / dt, 0.06, dt); this.vz = damp(this.vz, dz / dt, 0.06, dt); }
    // After a look around it goes home by itself; sooner when driving on, late when parked for the view.
    this.idle += dt; if (this.idle > (moving > 1 ? 2.6 : 12)) { const w = smooth(0, 1.6, this.idle - (moving > 1 ? 2.6 : 12)), full = Math.round(o.yaw / (Math.PI * 2)) * Math.PI * 2; o.yaw = full + damp(o.yaw - full, 0, 1.1 / Math.max(w, 0.02), dt); o.pitch = damp(o.pitch, 0, 1.1 / Math.max(w, 0.02), dt); }
    // Pulling away leaves the camera behind, braking brings it closer.
    this.follow(s, dt); this.lead = damp(this.lead, s.speed, 0.42, dt); const give = (s.cut ?? 0) * s.throttle * (0.12 + 0.2 * (s.nature?.shift.hard ?? 0)), late = Math.tanh((s.speed - this.lead) * 0.22) - give; this.pull = damp(this.pull, late * (late > 0 ? 1 : 0.5), 0.06, dt); this.ground = damp(this.ground, s.position.y, 0.08, dt); if (this.bed.open) this.slope = damp(this.slope, Math.tan(s.lie?.pitch ?? 0), 0.35, dt);
    const fast = smooth(1, FAST, moving); let fov: number;
    if (this.mode === 'cabin') fov = this.cabin(s, dt, camera, cut) + fast * 4; else if (this.mode === 'bonnet') fov = this.inside(s, camera) + fast * 5; else { fov = this.mode === 'chase' ? 41 + fast * 13 : 42 + fast * 7; this.outside(s, dt, camera, f, cut); }
    this.shake(s, dt, camera); if (!this.aboard) camera.position.y = Math.max(this.floor(camera.position) + 0.3, camera.position.y);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = cut ? fov : damp(camera.fov, fov, 0.25, dt); camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
  }

  /** Turns after the car. In a slide it goes half by where the car is going, so that one sees its flank and the road ahead. */
  private follow(s: CarState, dt: number) {
    const v = Math.hypot(this.vx, this.vz), sliding = smooth(0.8, 3.5, Math.abs(s.slide ?? 0)) * smooth(2.5, 6, v), quick = dt > 0 ? Math.abs(turn(this.faced, s.yaw)) / dt : 0; this.faced = s.yaw;
    this.drift = damp(this.drift, sliding, sliding > this.drift ? 0.1 : 0.45, dt); this.spin = damp(this.spin, quick, quick > this.spin ? 0.12 : 0.4, dt);
    let goal = s.yaw; if (this.drift > 1e-3 && v > 0.5) { const course = Math.atan2(-this.vx, -this.vz), off = turn(course, s.yaw); goal = course + lerp(off, Math.sin(off) * 0.5, this.drift); } // the sine: a car that turns all the way round swings the view gently to and fro
    const most = lerp(SWING.most, SWING.spin, smooth(1.8, 3.4, this.spin)); this.swing = damp(this.swing, clamp(turn(this.yaw, goal) * 2.57, -most, most), 0.07, dt); this.yaw += this.swing * dt;
  }

  /** How high the ground is under the camera. In the city that is the road, or it would hop over every kerb. */
  private floor(p: THREE.Vector3) { return this.bed.open ? this.bed.height(p.x, p.z) : 0; }

  private outside(s: CarState, dt: number, camera: THREE.PerspectiveCamera, f: Frame, cut: boolean) {
    const o = this.orbit, { at, to, ground } = this, home = 1 - smooth(0.1, 0.9, Math.max(Math.abs(o.yaw - Math.round(o.yaw / 6.2832) * 6.2832), Math.abs(o.pitch) * 1.4)), chase = this.mode === 'chase', x = s.position.x, z = s.position.z;
    // It looks ahead of the nose; in a slide or a spin ahead of the camera instead, or the picture would be thrown about.
    const own = Math.max(this.drift, smooth(1.8, 3.4, this.spin)), sin = lerp(Math.sin(s.yaw), Math.sin(this.yaw), own), cos = lerp(Math.cos(s.yaw), Math.cos(this.yaw), own), fast = smooth(3, FAST, Math.abs(s.speed));
    let far: number, rise: number, yaw: number;
    // The point it looks at slides back onto the car when it is turned, so that the car stays the middle of an orbit.
    if (chase) { const base = Math.atan2(CHASE.high - CHASE.aim, CHASE.back); far = CHASE.back * this.near + (this.pull + fast * 0.9) * home; rise = clamp(base + o.pitch, -0.1, 1.25); yaw = this.yaw + o.yaw; to.set(x - sin * CHASE.ahead * home, ground + CHASE.aim - 0.2 * (1 - home) + s.heave * 0.5, z - cos * CHASE.ahead * home); }
    else { const side = LOW.side, back = LOW.back; far = Math.hypot(side, back) * (0.35 + 0.65 * this.near) + this.pull * 0.4 * home; rise = clamp(0.012 + o.pitch, -0.03, 1.2); yaw = this.yaw + Math.sin(turn(this.yaw, s.yaw)) * 0.65 * (1 - own) + Math.atan2(side, back) + o.yaw; const h = 0.55 + 0.45 * home; to.set(x - sin * 5.4 * home + cos * LOW.across * home, ground + 0.78 * h + 0.12, z - cos * 5.4 * home - sin * LOW.across * home); }
    // Never through a house: in quickly, out again slowly. It feels for walls to both sides, so that a corner does not come as a surprise.
    const flat = Math.cos(rise) * far, { bed } = this, free = round(bed, x, z, yaw, flat), soon = Math.min(free, round(bed, x, z, yaw + 0.2, flat) + 0.15, round(bed, x, z, yaw - 0.2, flat) + 0.15, round(bed, x, z, yaw + 0.45, flat) + 0.45, round(bed, x, z, yaw - 0.45, flat) + 0.45);
    this.free = cut ? soon : damp(this.free, soon, soon < this.free ? 0.06 : 0.7, dt); const k = Math.min(this.free, free), room = flat * k;
    // No room behind the car: up along the wall, and it looks down from there.
    const keep = Math.min(far, chase ? 5.6 : 4.8), low = Math.sin(rise) * far, high = lerp(keep * 0.96, low, smooth(0.1, 1, room / keep));
    at.set(x + Math.sin(yaw) * room, ground + (chase ? CHASE.aim : LOW.high) + lerp(low, high, smooth(0, 0.12, 1 - k)), z + Math.cos(yaw) * room);
    // On a hill the camera stands on the same slope as the car, and never in the ground behind a crest.
    if (bed.open) { const hx = Math.sin(s.yaw) * this.slope, hz = Math.cos(s.yaw) * this.slope; at.y += (x - at.x) * hx + (z - at.z) * hz; to.y += (x - to.x) * hx + (z - to.z) * hz; }
    const floor = this.floor(at);
    // Over other cars rather than through them.
    let up = 0; if (at.y - floor < 2.2) for (const v of f.vehicles) if (Math.abs(v.x - at.x) + Math.abs(v.z - at.z) < 7) up = Math.max(up, (floor + 2.15 - at.y) * (1 - smooth(0.15, 1.1, pointBox(at.x, at.z, v)))); this.lift = cut ? up : damp(this.lift, up, up > this.lift ? 0.14 : 0.6, dt); at.y = Math.max(floor + (bed.open ? 0.42 : 0.3), at.y + this.lift);
    camera.up.set(0, 1, 0); camera.position.copy(at); camera.lookAt(to);
  }

  /** How much the head follows the ground: a kerb half, a hill all the way. */
  private nod(s: CarState) { const p = s.lie?.pitch ?? 0; return this.bed.open ? p : p * 0.55; }
  /** On the car itself: moves with the body, but the head stays calmer than the springs. */
  private inside(s: CarState, camera: THREE.PerspectiveCamera): number {
    const o = this.orbit, a = this.anchors?.bonnet ?? this.anchors?.eye, { at, up } = this, pitch = s.pitch + (s.lie?.pitch ?? 0), roll = s.roll + (s.lie?.roll ?? 0); if (a) up.copy(a); else up.set(0, 1.19, -0.62);
    this.turned.setFromEuler(this.euler.set(pitch, s.yaw, -roll)); at.copy(up).applyQuaternion(this.turned); camera.position.set(s.position.x + at.x, s.position.y + at.y + s.heave, s.position.z + at.z);
    // A little into the bend, as a driver looks.
    camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(this.euler.set(s.pitch * 0.55 + this.nod(s) - 0.05 - o.pitch, s.yaw + s.steer * 0.22 + o.yaw, -roll * 0.6)); return 50 * this.lens;
  }

  /** The driver's own eyes. The cabin round them is in the picture, so they have to sit in the car exactly; only the head keeps itself a little more level than the body. */
  private cabin(s: CarState, dt: number, camera: THREE.PerspectiveCamera, cut: boolean): number {
    const o = this.orbit, a = this.anchors?.eye, { at, lean } = this, climb = s.lie?.pitch ?? 0, tip = s.lie?.roll ?? 0; if (a) at.copy(a); else at.set(-0.4, 1.18, 0.3);
    at.applyQuaternion(lean.setFromEuler(this.euler.set(s.pitch, 0, -s.roll))); at.x -= Math.sin(s.roll) * 0.18; at.y += s.heave; camera.position.copy(at.applyQuaternion(this.turned.setFromEuler(this.euler.set(climb, s.yaw, -tip)))).add(s.position);
    const bend = s.steer * CABIN.bend * (s.reverse ? 0 : 1); this.gaze = cut ? bend : damp(this.gaze, bend, 0.22, dt);
    camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(this.euler.set(s.pitch * 0.55 + climb * 0.9 - CABIN.down - o.pitch, s.yaw + this.gaze + o.yaw, -(s.roll * 0.6 + tip * 0.8))); return CABIN.fov * this.lens;
  }

  /** What is left of the last blow, 0..1. */
  private get left() { return Math.max(0, 1 - this.ago / SHAKE.long) ** 2 * this.hard; }
  /** A blow goes through the camera once and dies. Great speed and spinning wheels leave a tremble one feels more than sees. */
  private shake(s: CarState, dt: number, camera: THREE.PerspectiveCamera) {
    this.time = (this.time + dt) % 1000; this.ago += dt; const b = s.bang;
    if (b && b.n !== this.blow) { this.blow = b.n; if (b.force > 0.8) { this.hard = Math.max(this.left, Math.min(1, b.force / 9) ** 0.8); this.ago = 0; this.nx = b.nx; this.nz = b.nz; } }
    this.buzz = damp(this.buzz, Math.min(1, smooth(100 / 3.6, 140 / 3.6, Math.abs(s.speed)) * 0.7 + (s.slip ?? 0) * s.throttle * 0.8), 0.15, dt);
    const a = this.left, w = this.ago * Math.PI * 2, t = this.time, q = this.buzz * (this.aboard ? 0.6 : 1), push = -a * SHAKE.push * Math.sin(w * 6.5); if (a < 1e-4 && q < 1e-3) return;
    camera.position.x += this.nx * push + Math.sin(t * 57) * 0.003 * q; camera.position.z += this.nz * push; camera.position.y += a * SHAKE.lift * Math.sin(w * 9) + Math.sin(t * 71 + 1) * 0.003 * q;
    camera.rotateX(a * SHAKE.tilt * Math.sin(w * 6.5) + Math.sin(t * 83 + 2) * 0.0008 * q); camera.rotateZ(a * SHAKE.tilt * Math.sin(w * 8) + Math.sin(t * 49) * 0.0008 * q);
  }
}
