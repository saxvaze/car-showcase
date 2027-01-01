import type { Obstacle } from '../core/types';
import { clamp } from '../core/math';
import { apart, boxKerb, hit, pointBox, type Box } from '../drive/shape';

/**
 * What a blow does to cars, as plain numbers: they slide, turn, hit each other and the kerb, and come to rest.
 * Only what has been hit costs anything; everything else stands still or follows its lane until it is touched.
 */

/** A footprint that can be pushed. `steer` and `wheelbase` say where it is going while it rolls. */
export interface Body extends Obstacle { knock: { x: number; z: number; spin: number }; steer: number; wheelbase: number }
export interface Thing {
  body: Body; /** What its tyres hold against a push, m/s2, the way the wheels roll and across it. */ along: number; across: number;
  mass: number; /** How hard it is to turn: square of the radius its weight sits at. */ round: number;
  /** It slides, and nobody steers it. */ free: boolean; /** Still stuck in something: it may not come to rest. */ tight: boolean; /** Has been moved since somebody last looked. */ moved: boolean; /** Is no longer where it was put. */ away: boolean;
}

/** A weaker push than this, m/s, is swallowed by the tyres. */
const WAKE = 0.25;
/** Nothing flies: most m/s and radians a second. */
const FAST = 30, WILD = 5;
/** Metres from the middle to where the tyres hold, about the same for every car. */
const ARM = 1.55;
const STEP = 1 / 120, CLEAR = 0.004;

/** Brakes on but wheels still turning a little: what somebody does who has just been hit. */
export const ROLLING = { along: 4.3, across: 5.6 };
/** Handbrake on, nobody in it. */
export const PARKED = { along: 6.5, across: 6.5 };

export const body = (x: number, z: number, yaw: number, halfW: number, halfL: number, wheelbase = 2.8): Body => ({ x, z, yaw, halfW, halfL, speed: 0, knock: { x: 0, z: 0, spin: 0 }, steer: 0, wheelbase });
export const thing = (b: Body, hold: { along: number; across: number }): Thing => ({ body: b, along: hold.along, across: hold.across, mass: b.halfW * b.halfL, round: (b.halfW * b.halfW + b.halfL * b.halfL) / 3, free: false, tight: false, moved: false, away: false });

const at = { x: 0, z: 0 };
/** Where two boxes that overlap touch: the middle of all corners that are inside the other one. */
function touch(a: Box, b: Box) {
  let x = 0, z = 0, n = 0;
  for (let k = 0; k < 2; k++) {
    const p = k ? b : a, q = k ? a : b, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    for (let i = 0; i < 4; i++) { const u = i & 1 ? p.halfW : -p.halfW, w = i & 2 ? p.halfL : -p.halfL, px = p.x + u * c + w * s, pz = p.z - u * s + w * c; if (pointBox(px, pz, q) < 0.02) { x += px; z += pz; n++; } }
  }
  at.x = n ? x / n : (a.x + b.x) / 2; at.z = n ? z / n : (a.z + b.z) / 2;
}

export class Crash {
  constructor(readonly things: Thing[]) {}

  /** Looks for what somebody else has hit since the last step. */
  wake() {
    for (const t of this.things) {
      const k = t.body.knock; if (k.x === 0 && k.z === 0 && k.spin === 0) continue; if (!Number.isFinite(k.x + k.z + k.spin)) k.x = k.z = k.spin = 0;
      if (t.free) continue; if (Math.hypot(k.x, k.z) + Math.abs(k.spin) * ARM > WAKE) this.loosen(t); else k.x = k.z = k.spin = 0;
    }
  }

  /** From now on it slides, as fast as it was rolling. */
  private loosen(t: Thing) { const b = t.body; b.knock.x -= Math.sin(b.yaw) * b.speed; b.knock.z -= Math.cos(b.yaw) * b.speed; b.speed = 0; t.free = true; t.tight = false; }

  /** Always in the same small steps, so that it ends alike at every frame rate. `him` is the player's car: it moves itself and gives way to nobody here. */
  step(h: number, him: Box | null) {
    const n = Math.max(1, Math.ceil(h / STEP - 0.01)), { things } = this;
    for (let i = 0; i < n; i++) {
      let any = false; for (const t of things) if (t.free) { this.slide(t, h / n); any = true; } if (!any) return;
      for (let round = 0; round < 5; round++) {
        let deep = false;
        for (let a = 0; a < things.length; a++) {
          const t = things[a]; if (!t.free) continue; if (!round) t.tight = false; let worst = 0;
          for (let b = 0; b < things.length; b++) { const o = things[b]; if (b !== a && !(o.free && b < a)) worst = Math.min(worst, this.meet(t, o, round)); }
          if (him) worst = Math.min(worst, this.lean(t, him)); worst = Math.min(worst, this.kerb(t));
          if (worst < 0) deep = true; if (round === 4) t.tight = worst < -0.01;
        }
        if (!deep) break;
      }
    }
  }

  /** The four tyres share what they can hold between sliding and turning, so that both end together. */
  private slide(t: Thing, h: number) {
    const b = t.body, k = b.knock, s = Math.sin(b.yaw), c = Math.cos(b.yaw); if (!Number.isFinite(k.x + k.z + k.spin)) k.x = k.z = k.spin = 0;
    const fast = Math.hypot(k.x, k.z), lid = fast > FAST ? FAST / fast : 1; let along = -(k.x * s + k.z * c) * lid, side = (k.x * c - k.z * s) * lid, spin = clamp(k.spin, -WILD, WILD);
    const u = Math.hypot(along, side, spin * ARM); if (u <= t.across * h) { k.x = k.z = k.spin = 0; if (!t.tight) t.free = false; return; }
    const g = h / u; along *= Math.max(0, 1 - g * t.along); side *= Math.max(0, 1 - g * t.across); spin *= Math.max(0, 1 - (g * t.across * ARM * ARM) / t.round);
    k.x = -along * s + side * c; k.z = -along * c - side * s; k.spin = spin; b.x += k.x * h; b.z += k.z * h; b.yaw += spin * h; t.moved = true;
  }

  /** Two cars: the push goes over to the other one as far as it takes it. Gives back how deep they were in each other, negative. */
  private meet(a: Thing, b: Thing, round: number): number {
    const A = a.body, B = b.body; if (Math.abs(A.x - B.x) + Math.abs(A.z - B.z) > 9) return 0; const d = apart(A, B); if (d >= 0) return 0;
    const { nx, nz } = hit; touch(A, B); this.blow(a, b, nx, nz, 0.12, 0.25);
    // Squeezed: then the other one has to make room as well, however gently it is pushed.
    if (!b.free && round > 2 && d < -0.015) this.loosen(b);
    const out = CLEAR - d, share = b.free ? b.mass / (a.mass + b.mass) : 1; A.x += nx * out * share; A.z += nz * out * share; a.moved = true; if (b.free) { B.x -= nx * out * (1 - share); B.z -= nz * out * (1 - share); b.moved = true; } return d;
  }
  private lean(t: Thing, him: Box): number {
    const b = t.body, k = b.knock; if (Math.abs(b.x - him.x) + Math.abs(b.z - him.z) > 9) return 0; const d = apart(b, him); if (d >= 0) return 0;
    const into = k.x * hit.nx + k.z * hit.nz; if (into < 0) { k.x -= hit.nx * into; k.z -= hit.nz * into; } b.x -= hit.nx * d; b.z -= hit.nz * d; t.moved = true; return d;
  }
  private kerb(t: Thing): number {
    const b = t.body, d = boxKerb(b); if (d >= 0) return 0; const { nx, nz } = hit; at.x = hit.x; at.z = hit.z; this.blow(t, null, nx, nz, 0.1, 0.35); b.x -= nx * d; b.z -= nz * d; t.moved = true; return d;
  }

  /** The blow at the place `at`, pushing `a` along n. Without `b` it is something that never moves. */
  private blow(a: Thing, b: Thing | null, nx: number, nz: number, bounce: number, rough: number) {
    const A = a.body, k = A.knock, ax = at.x - A.x, az = at.z - A.z, arm = az * nx - ax * nz, slip = -az * nz - ax * nx, B = b?.body, q = B?.knock, bx = B ? at.x - B.x : 0, bz = B ? at.z - B.z : 0, far = bz * nx - bx * nz, drag = -bz * nz - bx * nx;
    const vx = k.x - (B && q ? q.x - Math.sin(B.yaw) * B.speed : 0), vz = k.z - (B && q ? q.z - Math.cos(B.yaw) * B.speed : 0), ws = q?.spin ?? 0, into = vx * nx + vz * nz + k.spin * arm - ws * far; if (into >= 0) return;
    const ia = 1 / a.mass, ja = ia / a.round; let ib = b ? 1 / b.mass : 0, jb = b ? ib / b.round : 0;
    const push = -into * (1 + (into < -0.5 ? bounce : 0)); let p = push / (ia + ib + arm * arm * ja + far * far * jb);
    if (b && !b.free) { if (p * ib + Math.abs(p * far * jb) * ARM > WAKE) this.loosen(b); else { ib = jb = 0; p = push / (ia + arm * arm * ja); } }
    const along = -vx * nz + vz * nx + k.spin * slip - ws * drag, f = clamp(-along / (ia + ib + slip * slip * ja + drag * drag * jb), -p * rough, p * rough), px = nx * p - nz * f, pz = nz * p + nx * f;
    k.x += px * ia; k.z += pz * ia; k.spin += (arm * p + slip * f) * ja; if (q) { q.x -= px * ib; q.z -= pz * ib; q.spin -= (far * p + drag * f) * jb; }
  }
}
