import type * as THREE from 'three/webgpu';
import { clamp, damp, lerp, smooth, turn } from '../core/math';

/** Where the camera stands around a point of the car. Angles in degrees: 0 is behind the car, 90 its right side, 180 in front of the grille. */
export interface GarageShot {
  /** The point it looks at, in the car's space (x right, y up, z back). */ to: [number, number, number];
  angle: number; /** Degrees above the floor. */ up: number; /** Metres. */ far: number; /** Degrees, vertical. */ fov: number;
  /** How far a hand may turn it: degrees either side, lowest and highest `up`, nearest and farthest. */ limits: { side: number; up: [number, number]; far: [number, number] };
  /** Goes round with the table instead of watching the car turn. */ tied: boolean;
}
export type GarageView = 'title' | 'whole' | 'front' | 'side' | 'fins' | 'wheel' | 'cabin';
/** Everything is aimed a little low, so that the car stands above the lines of text at the foot of the screen. */
export const garageShots: Record<GarageView, GarageShot> = {
  /** Behind the name of the game, which stands at the foot of the screen. */
  title: { to: [0.05, 0.02, 0], angle: 221, up: 6.4, far: 8.7, fov: 32, tied: false, limits: { side: 180, up: [1, 32], far: [5.4, 9] } },
  whole: { to: [0.05, 0.3, 0], angle: 221, up: 5.2, far: 8.5, fov: 32, tied: false, limits: { side: 180, up: [1, 32], far: [5.4, 9] } },
  front: { to: [0, 0.52, -1.9], angle: 193, up: 3, far: 5.2, fov: 30, tied: true, limits: { side: 55, up: [0.5, 26], far: [3, 7] } },
  side: { to: [0, 0.42, 0.25], angle: 270, up: 2.6, far: 8.9, fov: 30, tied: true, limits: { side: 40, up: [0.5, 24], far: [5.5, 9.2] } },
  fins: { to: [-0.35, 0.72, 2.45], angle: -33, up: 6, far: 4, fov: 30, tied: true, limits: { side: 50, up: [0.5, 34], far: [2.2, 6] } },
  wheel: { to: [-0.95, 0.35, -1.5], angle: 247, up: 4, far: 2.7, fov: 30, tied: true, limits: { side: 34, up: [0.5, 24], far: [1.7, 4] } },
  cabin: { to: [-0.1, 0.98, -0.15], angle: 292, up: 16, far: 2.5, fov: 36, tied: true, limits: { side: 38, up: [6, 40], far: [1.7, 4] } },
};

interface Place { x: number; y: number; z: number; /** Radians in the room. */ a: number; up: number; far: number; fov: number }
const RAD = Math.PI / 180, ease = (t: number) => { const x = clamp(t, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
/** The opening: low beside the headlamps, and then a long way back. */
const OPENING: Place = { x: 0.2, y: 0.62, z: -1.4, a: 196 * RAD, up: 1.5 * RAD, far: 4.6, fov: 28 };

/** The camera of the showroom. `facing` is how far the table has turned, so that "front" is where the grille is. */
export class GarageCamera {
  view: GarageView = 'title';
  private from: Place; private now: Place = { ...OPENING }; private t = 0; private long = 11; private clock = 0; private idle = 0;
  /** What the hand added, and how fast it still glides. */
  private side = 0; private up = 0; private zoomed = 1; private wish = 1; private vSide = 0; private vUp = 0; private drift = 0;
  constructor(readonly camera: THREE.PerspectiveCamera, private facing: () => number = () => 0) { const a = facing(); this.from = { ...OPENING, a: OPENING.a + a, x: OPENING.x * Math.cos(a) + OPENING.z * Math.sin(a), z: OPENING.z * Math.cos(a) - OPENING.x * Math.sin(a) }; this.now = { ...this.from }; this.apply(); }

  private shots: Record<GarageView, GarageShot> = garageShots;
  /** Some cars want to be looked at from elsewhere: what is given here replaces that part of the usual view. */
  use(own: Partial<Record<GarageView, Partial<GarageShot>>> = {}) { this.shots = Object.fromEntries(Object.entries(garageShots).map(([k, s]) => [k, { ...s, ...own[k as GarageView] }])) as Record<GarageView, GarageShot>; }

  goTo(name: GarageView, seconds = 2.2) { if (!this.shots[name]) return; this.view = name; this.from = { ...this.now }; this.t = 0; this.long = Math.max(0.001, seconds); this.side = this.up = this.vSide = this.vUp = this.drift = 0; this.zoomed = this.wish = 1; this.idle = 0; }
  /** Pixels a finger or the mouse moved. */
  drag(dx: number, dy: number) { const k = 0.0042 * clamp(this.camera.fov / 32, 0.6, 1.2); this.side -= dx * k; this.up += dy * k * 0.7; this.vSide = lerp(this.vSide, -dx * k * 60, 0.35); this.vUp = lerp(this.vUp, dy * k * 42, 0.35); this.idle = 0; this.hold(); }
  /** Wheel ticks, + is away. */
  zoom(d: number) { this.wish *= Math.exp(clamp(d, -120, 120) * 0.0011); this.idle = 0; this.hold(); }
  private hold() { const { limits: l, up, far } = this.shots[this.view]; if (l.side < 180) this.side = clamp(this.side, -l.side * RAD, l.side * RAD); this.up = clamp(this.up, (l.up[0] - up) * RAD, (l.up[1] - up) * RAD); this.wish = clamp(this.wish, l.far[0] / far, l.far[1] / far); }

  private goal(): Place {
    const s = this.shots[this.view], yaw = s.tied ? this.facing() : 0, k = Math.cos(yaw), n = Math.sin(yaw), breath = this.drift;
    return { x: s.to[0] * k + s.to[2] * n, y: s.to[1], z: s.to[2] * k - s.to[0] * n, a: s.angle * RAD + yaw + this.side + Math.sin(this.clock * 0.19) * 0.055 * breath, up: s.up * RAD + this.up + Math.sin(this.clock * 0.13 + 1) * 0.014 * breath, far: s.far * this.zoomed * (1 + Math.sin(this.clock * 0.11) * 0.022 * breath), fov: s.fov };
  }
  update(dt: number) {
    this.clock += dt; this.t += dt; this.idle += dt; this.drift = damp(this.drift, this.idle > 2.5 ? 1 : 0, 1.6, dt); this.zoomed = damp(this.zoomed, this.wish, 0.09, dt);
    // Let go, it glides on like something heavy.
    if (this.idle > 0.02) { this.side += this.vSide * dt; this.up += this.vUp * dt; this.vSide = damp(this.vSide, 0, 0.16, dt); this.vUp = damp(this.vUp, 0, 0.12, dt); this.hold(); }
    const g = this.goal(), f = this.from, n = this.now, long = this.long > 6, t = this.t / this.long, k = long ? 1 - Math.pow(1 - clamp(t, 0, 1), 3) : ease(t); n.x = lerp(f.x, g.x, k); n.y = lerp(f.y, g.y, k); n.z = lerp(f.z, g.z, k); n.a = f.a + turn(f.a, g.a) * k; n.up = lerp(f.up, g.up, k); n.far = Math.exp(lerp(Math.log(f.far), Math.log(g.far), k)); n.fov = lerp(f.fov, g.fov, k);
    // Halfway from one corner to another it steps back, as a person would walk round the car and not over it.
    if (!long) n.far += Math.sin(Math.PI * k) * Math.min(2.2, Math.abs(turn(f.a, g.a)) * 0.9 + Math.hypot(f.x - g.x, f.z - g.z) * 0.35) * (1.2 - smooth(4.5, 9, n.far));
    this.apply();
  }
  private apply() {
    const n = this.now, c = this.camera, flat = Math.cos(n.up) * n.far; let x = n.x + Math.sin(n.a) * flat, z = n.z + Math.cos(n.a) * flat, y = Math.max(0.2, n.y + Math.sin(n.up) * n.far);
    // Never inside the paint, whatever the way there.
    const yaw = this.facing(), k = Math.cos(yaw), s = Math.sin(yaw), px = x * k - z * s, pz = x * s + z * k, ox = 1.45 - Math.abs(px), oz = 3.4 - Math.abs(pz); if (ox > 0 && oz > 0 && y < 1.75) { const qx = ox < oz ? (Math.sign(px) || 1) * 1.45 : px, qz = ox < oz ? pz : (Math.sign(pz) || 1) * 3.4; x = qx * k + qz * s; z = qz * k - qx * s; }
    x = clamp(x, -12.2, 12.2); z = clamp(z, -16, 16); y = Math.min(y, 4.6); c.position.set(x, y, z); c.lookAt(n.x, n.y, n.z); if (Math.abs(c.fov - n.fov) > 1e-3) { c.fov = n.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
}
