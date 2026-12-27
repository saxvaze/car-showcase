import * as THREE from 'three/webgpu';
import { LOTS } from '../city/plan';
import { clamp, damp, smooth, turn } from '../core/math';
import type { CarModel, CarState, Frame } from '../core/types';
import { pointBox } from './shape';

export type CameraMode = 'chase' | 'low' | 'bonnet';
const MODES: CameraMode[] = ['chase', 'low', 'bonnet'];
/** How far behind, how high, and where it looks: metres from the middle of the car. */
const CHASE = { back: 6.5, high: 1.75, aim: 1.02, ahead: 2.4 }, LOW = { side: -1.85, back: 5.6, high: 0.62, across: 1.45 };

/** Share of the way from a to b that is free of houses, 0..1. `wide` keeps the lens off the wall. */
export function sight(ax: number, az: number, bx: number, bz: number, wide = 0.45): number {
  const dx = bx - ax, dz = bz - az; let free = 1;
  for (const l of LOTS) {
    const hx = l.w / 2 + wide, hz = l.d / 2 + wide; if (Math.abs(l.x - ax) > hx + 16 || Math.abs(l.z - az) > hz + 16) continue; let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-6) { if (Math.abs(ax - l.x) > hx) continue; } else { const a = (l.x - hx - ax) / dx, b = (l.x + hx - ax) / dx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (Math.abs(dz) < 1e-6) { if (Math.abs(az - l.z) > hz) continue; } else { const a = (l.z - hz - az) / dz, b = (l.z + hz - az) / dz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (t1 >= t0) free = Math.min(free, t0);
  }
  return free;
}

/** The three views while driving. Heavy like a camera car: it follows a moment late and swings a little wide. */
export class PlayerCamera {
  mode: CameraMode = 'chase';
  /** Of the car being driven, when known: the bonnet view sits exactly there. */
  anchors: Partial<CarModel['anchors']> | null = null;
  private yaw = 0; private orbit = { yaw: 0, pitch: 0 }; private near = 1; private lens = 1; private free = 1; private lift = 0; private pull = 0; private lead = 0; private idle = 99; private last = new THREE.Vector3(NaN, 0, 0); private cut = true;
  private at = new THREE.Vector3(); private to = new THREE.Vector3(); private up = new THREE.Vector3(); private turned = new THREE.Quaternion(); private euler = new THREE.Euler(0, 0, 0, 'YXZ');

  next() { this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length]; this.orbit.yaw = this.orbit.pitch = 0; this.idle = 99; this.cut = true; }
  /** The mouse, in pixels. */
  drag(dx: number, dy: number) { const o = this.orbit, k = this.mode === 'bonnet' ? 0.0022 : 0.0045; o.yaw -= dx * k; o.pitch += dy * k * 0.75; if (this.mode === 'bonnet') { o.yaw = clamp(o.yaw, -2.5, 2.5); o.pitch = clamp(o.pitch, -0.5, 0.45); } this.idle = 0; }
  zoom(d: number) { if (this.mode === 'bonnet') this.lens = clamp(this.lens * Math.exp(d * 0.0006), 0.72, 1.25); else this.near = clamp(this.near * Math.exp(d * 0.0008), 0.72, 1.75); }

  update(dt: number, s: CarState, camera: THREE.PerspectiveCamera, f: Frame) {
    if (!(this.last.distanceTo(s.position) < 6)) this.cut = true; this.last.copy(s.position);
    const o = this.orbit, moving = Math.abs(s.speed), cut = this.cut; this.cut = false;
    if (cut) { this.yaw = s.yaw; this.free = 1; this.lift = this.pull = 0; this.lead = s.speed; }
    // After a look around it goes home by itself; sooner when driving on, late when parked for the view.
    this.idle += dt; if (this.idle > (moving > 1 ? 2.6 : 12)) { const w = smooth(0, 1.6, this.idle - (moving > 1 ? 2.6 : 12)), full = Math.round(o.yaw / (Math.PI * 2)) * Math.PI * 2; o.yaw = full + damp(o.yaw - full, 0, 1.1 / Math.max(w, 0.02), dt); o.pitch = damp(o.pitch, 0, 1.1 / Math.max(w, 0.02), dt); }
    this.yaw += turn(this.yaw, s.yaw) * (1 - Math.pow(0.5, dt / 0.27)); this.lead = damp(this.lead, s.speed, 0.42, dt); this.pull = clamp((s.speed - this.lead) * 0.2, -0.35, 0.55);
    let fov = 42;
    if (this.mode === 'bonnet') fov = this.inside(s, dt, camera); else { fov = this.mode === 'chase' ? 41 + smooth(2, 16, moving) * 4.5 : 42; this.outside(s, dt, camera, f, cut); }
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = cut ? fov : damp(camera.fov, fov, 0.25, dt); camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
  }

  private outside(s: CarState, dt: number, camera: THREE.PerspectiveCamera, f: Frame, cut: boolean) {
    const o = this.orbit, { at, to } = this, home = 1 - smooth(0.1, 0.9, Math.max(Math.abs(o.yaw - Math.round(o.yaw / 6.2832) * 6.2832), Math.abs(o.pitch) * 1.4)), chase = this.mode === 'chase', sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
    let far: number, rise: number, yaw: number;
    // The point it looks at slides back onto the car when it is turned, so that the car stays the middle of an orbit.
    if (chase) { const base = Math.atan2(CHASE.high - CHASE.aim, CHASE.back); far = CHASE.back * this.near + this.pull * home; rise = clamp(base + o.pitch, -0.1, 1.25); yaw = this.yaw + o.yaw; to.set(s.position.x - sin * CHASE.ahead * home, CHASE.aim - 0.2 * (1 - home) + s.heave * 0.5, s.position.z - cos * CHASE.ahead * home); }
    else { const side = LOW.side, back = LOW.back; far = Math.hypot(side, back) * (0.35 + 0.65 * this.near); rise = clamp(0.012 + o.pitch, -0.03, 1.2); yaw = s.yaw + turn(s.yaw, this.yaw) * 0.35 + Math.atan2(side, back) + o.yaw; const h = 0.55 + 0.45 * home; to.set(s.position.x - sin * 5.4 * home + cos * LOW.across * home, 0.78 * h + 0.12, s.position.z - cos * 5.4 * home - sin * LOW.across * home); }
    const flat = Math.cos(rise) * far; at.set(s.position.x + Math.sin(yaw) * flat, (chase ? CHASE.aim : LOW.high) + Math.sin(rise) * far, s.position.z + Math.cos(yaw) * flat);
    // Never through a house: in quickly, out again slowly.
    const free = Math.max(0.36, sight(s.position.x, s.position.z, at.x, at.z)); this.free = cut || free < this.free ? damp(this.free, free, cut ? 1e-4 : 0.05, dt) : damp(this.free, free, 0.7, dt); const k = Math.min(this.free, free < 0.99 ? free + 0.02 : 1); at.x = s.position.x + (at.x - s.position.x) * k; at.z = s.position.z + (at.z - s.position.z) * k; if (k < 1) at.y += (1 - k) * 0.9;
    // Over other cars rather than through them.
    let up = 0; if (at.y < 2.2) for (const v of f.vehicles) if (Math.abs(v.x - at.x) + Math.abs(v.z - at.z) < 7) up = Math.max(up, (2.15 - at.y) * (1 - smooth(0.15, 1.1, pointBox(at.x, at.z, v)))); this.lift = cut ? up : damp(this.lift, up, up > this.lift ? 0.14 : 0.6, dt); at.y = Math.max(0.3, at.y + this.lift);
    camera.up.set(0, 1, 0); camera.position.copy(at); camera.lookAt(to);
  }

  /** On the car itself: moves with the body, but the head stays calmer than the springs. */
  private inside(s: CarState, dt: number, camera: THREE.PerspectiveCamera): number {
    const o = this.orbit, a = this.anchors?.bonnet ?? this.anchors?.eye, { at, up } = this; if (a) up.copy(a); else up.set(0, 1.19, -0.62);
    this.turned.setFromEuler(this.euler.set(s.pitch, s.yaw, -s.roll)); at.copy(up).applyQuaternion(this.turned); camera.position.set(s.position.x + at.x, at.y + s.heave, s.position.z + at.z); void dt;
    // A little into the bend, as a driver looks.
    camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(this.euler.set(s.pitch * 0.55 - 0.05 - o.pitch, s.yaw + s.steer * 0.22 + o.yaw, -s.roll * 0.6)); return 50 * this.lens;
  }
}
