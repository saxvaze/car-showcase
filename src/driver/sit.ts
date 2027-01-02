import { clamp, damp, rng } from '../core/math';
import type { CarState } from '../core/types';
import { helmAngle, onRim, type Helm } from '../car/dash';
import { B } from '../people/bones';
import type { Foot, Legs } from '../people/gait';
import type { V3 } from '../people/geo';
import { EYE, place } from '../people/head';
import { Body, euler, pose, type Bones } from '../people/rig';
import { pair } from './grip';

/** Where somebody sits in a car, in the car's own space. */
export interface Seat {
  /** The hip joint, and how far the back leans from upright, radians. */ hip: V3; lean: number;
  /** Ankles of the left foot, of the right one on the accelerator, and on the brake. */ rest: V3; gas: V3; brake: V3;
  /** How far the soles lean back from flat, radians. */ sole: number;
}

const foot = (at: V3, sole: number): Foot => ({ x: at[0], y: at[1], z: at[2], yaw: 0, pitch: -sole, down: false, t: 0, long: 1, since: 0, ax: at[0], ay: at[1], az: at[2], from: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 } });
const LEGS: Legs = { half: 0.09, step: 1, size: 1, ankle: 0.085, heel: 0.06, ball: 0.12, out: 0.1 };
/** What is between a wrist and the middle of the rim it holds: along the hand, and through its palm. */
const HAND = 0.084, PALM = 0.017;

/** Somebody at the wheel: sits, steers with both hands, works the pedals, looks into the bend, breathes and blinks. Everything in the car's own space. */
export class Sitter extends Body {
  private readonly face = place(this.b.fr);
  readonly grips = pair(); private readonly p = pose(); private readonly left: Foot; private readonly right: Foot; private readonly r = rng(38);
  private turn = 0; private look = 0; private nod = 0; private sway = 0; private reach = 0; private press = 0; private back = 0; private t = 0; private wink = 2; private glance = 0; private next = 5; private first = true;
  private readonly rim: V3 = [0, 0, 0]; private readonly hub: V3 = [0, 0, 0];

  constructor(bones: Bones, readonly seat: Seat, readonly helm: Helm) { super(bones, 1, 'driver'); this.left = foot(seat.rest, seat.sole); this.left.yaw = 0.16; this.right = foot(seat.gas, seat.sole); this.right.yaw = -0.14; }

  /** One moment on. With `dt` 0 he takes his place at once. */
  sit(s: CarState, dt: number) {
    const { p, seat, helm } = this, turn = helmAngle(helm, s.steer), rate = dt > 0 ? (turn - this.turn) / dt : 0, [l, r] = this.grips; this.turn = turn;
    // A car that was put somewhere else, or the first picture: no hand is in the air.
    if (this.first || Math.abs(rate) > 40) { l.put(turn); r.put(turn); this.first = false; }
    if (dt > 0) { l.move(turn, rate, dt, r); r.move(turn, rate, dt, l); }
    this.mind(s, dt);
    this.hand(-1, l.at(turn), l.home, l.lift); this.hand(1, r.at(turn), r.home, r.lift);
    const k = this.reach, a = seat.gas, b = seat.brake, over = Math.sin(Math.PI * k) * 0.03, f = this.right; f.ax = a[0] + (b[0] - a[0]) * k; f.ay = a[1] + (b[1] - a[1]) * k + over; f.az = a[2] + (b[2] - a[2]) * k + over; f.pitch = -seat.sole + 0.16 * this.press; this.left.pitch = -seat.sole;
    this.place(p);
  }

  /** What he does without being told. */
  private mind(s: CarState, dt: number) {
    const { p } = this, v = s.speed, pull = v * v * Math.tan(s.steer) / (s.size?.wheelbase ?? 3), back = s.reverse && v < -0.4 ? 1 : 0; this.t += dt;
    // The bend pushes him outwards, and his head stays level.
    this.sway = damp(this.sway, clamp(pull * 0.011, -0.085, 0.085), 0.22, dt); this.nod = damp(this.nod, clamp(s.pitch * 1.3 - (s.cut ?? 0) * s.throttle * 0.02, -0.06, 0.06), 0.16, dt); this.back = damp(this.back, back, 0.22, dt);
    this.next -= dt; if (this.next < 0) { const away = this.glance === 0 && Math.abs(s.steer) < 0.05; this.glance = away ? this.r.pick([-0.34, 0.3, 0.42, 0.5]) : 0; this.next = away ? this.r.range(0.5, 1) : this.r.range(4, 10); }
    this.look = damp(this.look, clamp(s.steer * 1.25, -0.5, 0.5) + this.glance * (1 - this.back), 0.16, dt);
    this.wink -= dt; if (this.wink < -0.16) this.wink = this.r.range(2, 5.5); p.blink = this.wink < 0 ? Math.max(0.03, Math.sin((-this.wink / 0.16) * Math.PI)) : 0.03;
    p.breath = Math.sin(this.t * 1.5); p.twist = -0.3 * this.back; p.roll = this.sway; p.headRoll = -this.sway * 0.8; p.headYaw = this.look * 0.8 * (1 - this.back) - 1.05 * this.back; p.eyeYaw = clamp(this.look * 0.5, -0.4, 0.4) - 0.3 * this.back; p.headPitch = -0.03; p.eyePitch = -0.03; p.pitch = this.nod;
    const brake = s.brake > 0.04 ? 1 : 0; this.reach = damp(this.reach, brake, 0.07, dt); this.press = damp(this.press, brake ? s.brake : s.throttle, 0.08, dt);
  }

  /** One hand on the rim at an angle, `up` 0..1 off it. The fingers go round behind the rim, the thumb lies along it. */
  private hand(side: -1 | 1, a: number, home: number, up: number) {
    const arm = side < 0 ? this.p.L : this.p.R, { rim, hub, helm } = this, [, y, z] = helm.axis, o = home + (a - home) * 0.72; onRim(helm, a, rim, 0.012 + 0.05 * up); onRim(helm, a, hub, 0, 0);
    // Outwards from the hub, and along the rim towards the top, for a hand that has not turned quite as far as the rim.
    const c = Math.cos(o), s = Math.sin(o), ox = c, oy = z * s, oz = -y * s, tx = -s * side, ty = z * c * side, tz = -y * c * side;
    // Fingers forward and a little up and inwards: the wrist hangs below and outside.
    const fx = -ox * 0.3 + tx * 0.34, fy = -y * 0.9 - oy * 0.3 + ty * 0.34, fz = -z * 0.9 - oz * 0.3 + tz * 0.34, fl = Math.hypot(fx, fy, fz), ax = fx / fl, ay = fy / fl, az = fz / fl;
    const d = tx * ax + ty * ay + tz * az, hx = tx - d * ax, hy = ty - d * ay, hz = tz - d * az, hl = Math.hypot(hx, hy, hz), bx = hx / hl, by = hy / hl, bz = hz / hl;
    // Out of the palm, towards the rim.
    const nx = -side * (ay * bz - az * by), ny = -side * (az * bx - ax * bz), nz = -side * (ax * by - ay * bx), deep = PALM + helm.thick + 0.035 * up;
    arm.reach = 1; arm.at[0] = rim[0] - ax * HAND - nx * deep; arm.at[1] = rim[1] - ay * HAND - ny * deep; arm.at[2] = rim[2] - az * HAND - nz * deep;
    arm.along[0] = ax; arm.along[1] = ay; arm.along[2] = az; arm.thumb[0] = bx; arm.thumb[1] = by; arm.thumb[2] = bz;
    arm.elbowTo[0] = side * 0.62; arm.elbowTo[1] = -1; arm.elbowTo[2] = 0.3; const open = 1 - 0.75 * up; arm.curl[0] = 0.42 * open; arm.curl[1] = 1.08 * open; arm.curl[2] = 1.16 * open;
  }

  /** From the hips up to the eyes and out to the fingers. */
  private place(p: ReturnType<typeof pose>) {
    const { R, P, seat } = this, lean = seat.lean + p.pitch * 0.4; P[0] = seat.hip[0]; P[1] = seat.hip[1]; P[2] = seat.hip[2];
    // The hips lie back further than the chest, as on any soft seat; neck and head come upright again.
    euler(R, 0, lean * 1.25, 0, 0); this.bend(B.spine, 0, -lean * 0.2, p.twist * 0.4, p.roll * 0.5); this.bend(B.chest, B.spine, -lean * 0.3 - 0.012 * p.breath + p.pitch * 0.3, p.twist * 0.6, p.roll * 0.5);
    this.bend(B.neck, B.chest, -lean * 0.3 + p.headPitch * 0.4 - p.pitch * 0.3, p.headYaw * 0.42, p.headRoll * 0.4); this.bend(B.head, B.neck, -lean * 0.45 + p.headPitch * 0.6 - p.pitch * 0.4, p.headYaw * 0.58, p.headRoll * 0.6);
    this.bend(B.eyeL, B.head, p.eyePitch, p.eyeYaw, 0); this.bend(B.eyeR, B.head, p.eyePitch, p.eyeYaw, 0); this.bend(B.lidL, B.head, p.eyePitch * 0.55 - p.blink * 0.78, 0, 0); this.bend(B.lidR, B.head, p.eyePitch * 0.55 - p.blink * 0.78, 0, 0);
    for (const b of FACE) this.same(b, B.head);
    this.leg('L', this.left, LEGS); this.leg('R', this.right, LEGS);
    // A reaching arm takes its shoulder along.
    this.bend(B.clavL, B.chest, 0, -0.16, -0.05 - 0.008 * p.breath); this.reachArm('L', -1, p.L, 0); this.bend(B.clavR, B.chest, 0, 0.16, 0.05 + 0.008 * p.breath); this.reachArm('R', 1, p.R, 0);
    this.size[B.phone] = 0; for (const b of LOOSE) this.same(b, B.chest);
  }
  /** Half way between his eyes. */
  eyes(): V3 { const { k, c } = this.face, h = this.b.fr.at.head; return this.spot('head', [c[0] - h[0], c[1] - h[1] + EYE.y * k, c[2] - h[2] - (EYE.f + EYE.r) * k]); }
}
const FACE = [B.jaw, B.brow, B.smileL, B.smileR, B.hair0, B.hair1, B.hair2], LOOSE = [B.phone, B.prop, B.pack, B.scarf0, B.scarf1, B.scarf2];
