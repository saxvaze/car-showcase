import { clamp, lerp, smooth } from '../core/math';

/**
 * Two hands on a steering wheel, as rules without graphics. A hand holds one spot of the rim and goes round with it. Where the
 * arm would have to cross or twist, it lets go, reaches back to a better place and takes hold again, never both at once.
 * Angles run counter-clockwise as the driver sees the wheel, 0 is at his right.
 */
export class Grip {
  /** Where it holds, on the rim itself: the angle it would be at with the wheel straight. */
  on: number;
  /** 0..1 on its way to another place, 1 while it holds. */
  t = 1;
  /** Where it let go and where it is going, as the driver sees it. */
  from = 0; to = 0;
  private calm = 0;
  constructor(readonly home: number, readonly low: number, readonly high: number) { this.on = home; }
  /** Where the hand is, as the driver sees it. */
  at(turn: number) { return this.t < 1 ? lerp(this.from, this.to, smooth(0, 1, this.t)) : this.on + turn; }
  /** How far it is off the rim, 0..1. */
  get lift() { return this.t < 1 ? Math.sin(Math.PI * this.t) : 0; }
  private go(from: number, to: number) { this.from = from; this.to = to; this.t = 0; this.calm = 0; }
  put(turn: number) { this.t = 1; this.on = this.home - turn; this.calm = 0; }

  /** `rate` is how fast the wheel turns, radians a second. */
  move(turn: number, rate: number, dt: number, other: Grip) {
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / REACH); if (this.t === 1) this.on = this.to - turn; return; }
    const a = this.on + turn;
    if (other.t === 1 && (a < this.low || a > this.high)) { this.go(a, this.home + clamp(-rate * 0.22, -0.55, 0.55)); return; }
    // The other hand is still in the air: the rim slips through this one.
    if (a < this.low - SLIP) this.on = this.low - SLIP - turn; else if (a > this.high + SLIP) this.on = this.high + SLIP - turn;
    // Once the wheel is quiet, back to where one holds it for a long drive.
    this.calm = Math.abs(rate) < 0.35 && Math.abs(a - this.home) > 0.32 ? this.calm + dt : 0; if (this.calm > 0.7 && other.t === 1) this.go(a, this.home);
  }
}
/** Seconds from one place to the next, and how far past its limit a hand follows while it may not let go. */
const REACH = 0.26, SLIP = 0.4;
/** Left and right, a little below ten to two. A hand that goes down gives up sooner than one that goes over the top, so they never want to let go together. */
export const pair = (): [Grip, Grip] => [new Grip(Math.PI - 0.42, 1.5, 3.72), new Grip(0.42, -0.58, Math.PI - 1.5)];
