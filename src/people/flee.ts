import { BLOCKS, BOUNDS, PAVE_AV, PAVE_ST, STREETS, WATER_X, kerbAt, type Rect } from '../city/plan';
import { clamp, damp, smooth, turn } from '../core/math';
import type { Obstacle } from '../core/types';
import { hit, pointBox } from '../drive/shape';

/**
 * Getting out of the way. The player's car goes where it likes, so those on foot see to it that nobody is hit: they look at where
 * it will be within the next second, find the nearest spot that stays free, and go there as quickly as it takes.
 * Nothing in here makes garbage.
 */

/** Everybody keeps this much room for themselves, from the middle. */
export const BODY = 0.27;
/** Seconds they look ahead, the fastest leap, and how hard they push off (m/s2). */
export const AHEAD = 1.2, DASH = 6, PUSH = 22;
/** Seconds between two looks, and how many there are: at 40 m/s the car is 2 m further each time, as wide as it is. How fast somebody is pulled aside who was too slow, m/s. */
const SLICE = 0.05, PULL = 14, LOOKS = Math.round(AHEAD / SLICE) + 1;
/** Slower than this (m/s) a car frightens nobody. */
export const CALM = 3;

// ---- free ground ----

/** How far the steps of the brownstones leave the pavement free, and room between a body and a wall. */
const STEPS = 2.1, WALL = 0.2, FAR = 400;
const SOLID: Rect[] = [
  ...BLOCKS.filter((b) => b.kind === 'lots' || b.kind === 'plaza').map(({ inner: i, kerb: k, kind, row }) => ({ ...i, z1: kind === 'lots' && row === STREETS.length - 2 ? k.z1 - STEPS : i.z1 })),
  { x0: -FAR, x1: FAR, z0: -FAR, z1: BOUNDS.z0 - PAVE_ST }, { x0: -FAR, x1: FAR, z0: BOUNDS.z1 + STEPS, z1: FAR }, { x0: -FAR, x1: BOUNDS.x0 - PAVE_AV, z0: -FAR, z1: FAR }, { x0: WATER_X - 0.45, x1: FAR, z0: -FAR, z1: FAR },
];
/** Which way leads away from the wall that `wall` found. */
const off = { x: 0, z: 0 };
/** Metres to the nearest house or to the railing at the river, negative inside. */
export function wall(x: number, z: number): number {
  let best = Infinity;
  for (const r of SOLID) {
    const a = r.x0 - x, b = x - r.x1, c = r.z0 - z, d = z - r.z1, h = Math.max(a, b), v = Math.max(c, d), e = h > 0 && v > 0 ? Math.hypot(h, v) : Math.max(h, v); if (e >= best) continue; best = e;
    if (h > v) { off.x = a > b ? -1 : 1; off.z = 0; } else { off.x = 0; off.z = c > d ? -1 : 1; }
  }
  return best;
}

/** Whether the straight way from a to b leads through a box with some room around it. */
export function through(ax: number, az: number, bx: number, bz: number, o: Obstacle, room: number): boolean {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), x = ax - o.x, z = az - o.z, u = x * c - z * s, w = x * s + z * c, du = (bx - ax) * c - (bz - az) * s, dw = (bx - ax) * s + (bz - az) * c; let t0 = 0, t1 = 1;
  for (let i = 0; i < 2; i++) { const p = i ? w : u, d = i ? dw : du, h = (i ? o.halfL : o.halfW) + room; if (Math.abs(d) < 1e-9) { if (Math.abs(p) >= h) return false; continue; } const m = (-h - p) / d, n = (h - p) / d; t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n)); }
  return t1 - t0 > 1e-6;
}

// ---- what comes ----

/** Something on wheels that goes its own way. `vx`, `vz` is how it really moves over the ground; without them it goes where it points. */
export type Wheels = Obstacle & { vx?: number; vz?: number };

/** One car and where it will be: it keeps turning, bending its way and braking as it does now. */
class Threat {
  /** Metres a second, and the circle that holds all it will touch. */
  fast = 0; x = 0; z = 0; reach = 0; hx = 0; hz = 0; /** Where its middle is now. */ x0 = 0; z0 = 0;
  private at = new Float64Array(LOOKS * 4); private halfW = 0; private halfL = 0; private was = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, on: false }; private spin = 0; private bend = 0; private gain = 0;
  forget() { this.was.on = false; }
  /** The player's car: how it turns and brakes is told from the last step. */
  follow(o: Wheels, dt: number) {
    const w = this.was, vx = o.vx ?? -Math.sin(o.yaw) * o.speed, vz = o.vz ?? -Math.cos(o.yaw) * o.speed, v = Math.hypot(vx, vz), v0 = Math.hypot(w.vx, w.vz);
    if (!w.on || Math.hypot(o.x - w.x, o.z - w.z) > (v + v0) * dt + 3) this.spin = this.bend = this.gain = 0;
    else {
      this.spin = damp(this.spin, clamp(turn(w.yaw, o.yaw) / dt, -5, 5), 0.03, dt); this.gain = damp(this.gain, clamp((v - v0) / dt, -9, 9), 0.08, dt);
      this.bend = damp(this.bend, v > 1 && v0 > 1 ? clamp(turn(Math.atan2(-w.vx, -w.vz), Math.atan2(-vx, -vz)) / dt, -14 / v, 14 / v) : 0, 0.06, dt);
    }
    w.on = true; w.x = o.x; w.z = o.z; w.yaw = o.yaw; w.vx = vx; w.vz = vz; this.cast(o, vx, vz, this.spin, this.bend, this.gain < 0 ? this.gain * 0.7 : this.gain * 0.5);
  }
  /** A car that somebody has pushed away: it slides and turns, and comes to rest. */
  shoved(o: Obstacle) { const k = o.knock!; this.cast(o, k.x - Math.sin(o.yaw) * o.speed, k.z - Math.cos(o.yaw) * o.speed, k.spin, 0, -3); }
  private cast(o: Obstacle, vx: number, vz: number, spin: number, bend: number, gain: number) {
    const { at } = this; let v = (this.fast = Math.hypot(vx, vz)), dx = v > 1e-6 ? vx / v : 0, dz = v > 1e-6 ? vz / v : 0, { x, z, yaw } = o; this.hx = dx; this.hz = dz; this.x0 = x; this.z0 = z; this.halfW = o.halfW; this.halfL = o.halfL;
    // Yaw grows to the left: a left turn takes -z to -x.
    const c = Math.cos(bend * SLICE), s = Math.sin(bend * SLICE);
    for (let i = 0; i < LOOKS; i++) { const n = i * 4; at[n] = x; at[n + 1] = z; at[n + 2] = Math.cos(yaw); at[n + 3] = Math.sin(yaw); x += dx * v * SLICE; z += dz * v * SLICE; yaw += spin * SLICE; v = Math.max(0, v + gain * SLICE); const q = dx * c + dz * s; dz = dz * c - dx * s; dx = q; }
    const end = (LOOKS - 1) * 4; this.x = (at[0] + at[end]) / 2; this.z = (at[1] + at[end + 1]) / 2; this.reach = 0; for (let i = 0; i < LOOKS; i++) this.reach = Math.max(this.reach, Math.hypot(at[i * 4] - this.x, at[i * 4 + 1] - this.z)); this.reach += Math.hypot(o.halfW, o.halfL);
  }
  /** Metres between a point and the car at look `i`. */
  gap(i: number, px: number, pz: number): number {
    const { at } = this, n = i * 4, x = px - at[n], z = pz - at[n + 1], c = at[n + 2], s = at[n + 3], u = Math.abs(x * c - z * s) - this.halfW, w = Math.abs(x * s + z * c) - this.halfL;
    return u > 0 && w > 0 ? Math.sqrt(u * u + w * w) : Math.max(u, w);
  }
  /** Room they want at look `i`: none to speak of beside a car that stands, more the faster it is and the further ahead they guess. */
  room(i: number) { return BODY + 0.04 + smooth(0.5, 4, this.fast) * (0.18 + 0.25 * i * SLICE); }
}

interface Body { x: number; z: number; vx: number; vz: number }
const RINGS = [0.35, 0.7, 1.1, 1.6, 2.2, 3, 4, 5.2], WAYS = 16, PACES = [1.8, 3, 4.4], LOOSE = [0.02, 0.4, 0.9, 1.7, 2.8];

/** All cars that somebody on foot has to get away from, and the way out. */
export class Danger {
  /** Where to go, and how fast. */
  readonly to = { x: 0, z: 0, pace: 0 };
  /** Of the last one somebody was warned of, m/s. */
  fast = 0;
  private list = Array.from({ length: 5 }, () => new Threat()); private n = 0; private near: Obstacle[] = []; private start = new Float64Array(5);

  look(car: Wheels | null, vehicles: readonly Obstacle[], dt: number) {
    this.n = 1; if (car) this.list[0].follow(car, dt); else { this.list[0].forget(); this.n = 0; return; }
    for (const o of vehicles) { if (this.n >= this.list.length) break; const k = o.knock; if (k && k.x * k.x + k.z * k.z > 1) this.list[this.n++].shoved(o); }
  }
  /** At which look somebody who goes on like this is touched; LOOKS when never. */
  private touched(x: number, z: number, vx: number, vz: number, extra: number): number {
    let first = LOOKS;
    for (let k = 0; k < this.n; k++) {
      const t = this.list[k], r = t.reach + 1 + extra + Math.hypot(vx, vz) * AHEAD; if ((x - t.x) ** 2 + (z - t.z) ** 2 > r * r) continue;
      for (let i = 0; i < first; i++) if (t.gap(i, x + vx * i * SLICE, z + vz * i * SLICE) < t.room(i) + extra) { first = i; this.fast = t.fast; break; }
    }
    return first;
  }
  /** Whether a car will come over that place, or over somebody who keeps walking like this. */
  meets(x: number, z: number, vx: number, vz: number, extra = 0) { return this.touched(x, z, vx, vz, extra) < LOOKS; }

  /** What stands or drives around somebody. To be called before `way` and `free`. */
  gather(w: Body, car: Obstacle | null, vehicles: readonly Obstacle[]) { const { near } = this; near.length = 0; if (car && Math.abs(car.x - w.x) < 11 && Math.abs(car.z - w.z) < 11) near.push(car); for (const o of vehicles) if (Math.abs(o.x - w.x) < 11 && Math.abs(o.z - w.z) < 11) near.push(o); }
  /** Another car stands there, or will drive there within a second. */
  private taken(x: number, z: number, car: Obstacle | null): boolean {
    for (const o of this.near) { if (o === car) continue; const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = x - o.x, dz = z - o.z, half = o.speed * 0.5, u = dx * c - dz * s, w = dx * s + dz * c + half; if (Math.abs(u) < o.halfW + BODY + 0.06 && Math.abs(w) < o.halfL + Math.abs(half) + BODY + 0.06) return true; }
    return false;
  }
  /** At which look a run to that place ends badly; LOOKS when it does not. */
  private run(w: Body, tx: number, tz: number, pace: number, extra: number, car: Obstacle | null): number {
    const dx = tx - w.x, dz = tz - w.z, long = Math.hypot(dx, dz) || 1e-6, fx = dx / long, fz = dz / long; let s = 0, v = Math.max(0, w.vx * fx + w.vz * fz);
    // Who touches it already may still get away from it.
    const least = this.start; for (let k = 0; k < this.n; k++) least[k] = Math.min(BODY + 0.03 + extra, this.list[k].gap(0, w.x, w.z) - 0.02);
    for (let i = 0; i < LOOKS; i++) {
      const x = w.x + fx * s, z = w.z + fz * s; for (let k = 0; k < this.n; k++) if (i && this.list[k].gap(i, x, z) < least[k]) return i;
      if (s < long - 0.01) { if (wall(x, z) < WALL - 0.01) return 0; for (const o of this.near) if (o !== car && pointBox(x, z, o) < BODY - 0.04) return 0; }
      v = Math.min(v + PUSH * 0.8 * SLICE, pace, Math.sqrt(28 * (long - s)) + 0.1); s = Math.min(long, s + v * SLICE);
    }
    return LOOKS;
  }
  /** Finds the way out for somebody who would be hit where they stand, and leaves it in `to`. `goal` is where they were running already. */
  way(w: Body, goal: { goX: number; goZ: number; dash: number }, car: Obstacle | null, others: readonly Body[]): void {
    const { to } = this; if (goal.dash > 0 && this.touched(goal.goX, goal.goZ, 0, 0, 0.3) === LOOKS && !this.taken(goal.goX, goal.goZ, car) && this.run(w, goal.goX, goal.goZ, goal.dash, 0, car) === LOOKS) { to.x = goal.goX; to.z = goal.goZ; to.pace = goal.dash; return; }
    // Well clear if there is time for that, for who drives may still change their mind; else just clear of it.
    if (!this.seek(w, car, others, 0.7)) this.seek(w, car, others, 0.08);
  }
  private seek(w: Body, car: Obstacle | null, others: readonly Body[], spare: number): boolean {
    const { to } = this;
    // Sideways to whatever comes nearest to them.
    let t = this.list[0], least = Infinity; for (let k = 0; k < this.n; k++) { const d = Math.hypot(this.list[k].x - w.x, this.list[k].z - w.z) - this.list[k].reach; if (d < least) { least = d; t = this.list[k]; } }
    const from = Math.atan2(t.hz, t.hx), road = kerbAt(w.x, w.z).d > 0, side = this.beside(t, w.x, w.z) < 0 ? -1 : 1; let best = Infinity, late = -Infinity, lx = w.x, lz = w.z; to.pace = 0;
    for (let i = 0; i < WAYS; i++) {
      const a = from + (i / WAYS) * Math.PI * 2, fx = Math.cos(a), fz = Math.sin(a), along = Math.max(0, fx * t.hx + fz * t.hz);
      for (const r of RINGS) {
        const x = w.x + fx * r, z = w.z + fz * r; if (wall(x, z) < WALL + 0.03) break; if (r + along >= best || this.taken(x, z, car)) continue;
        const stays = this.touched(x, z, 0, 0, spare) === LOOKS; if (!stays && r < 2.9) continue;
        let cost = r + along + (!road && kerbAt(x, z).d > -0.2 ? 0.7 : 0); for (const o of others) if (o !== w && Math.abs(o.x - x) < 0.55 && Math.abs(o.z - z) < 0.55) cost += 0.7; if (stays && cost >= best) continue;
        const end = this.run(w, x, z, DASH, 0, car); if (stays && end === LOOKS) { best = cost; to.x = x; to.z = z; to.pace = DASH; } else { const good = end - 6 * Math.abs(fx * t.hx + fz * t.hz) + 2 * side * (fz * t.hx - fx * t.hz); if (good > late) { late = good; lx = x; lz = z; } }
      }
    }
    // Too late for a clean escape: whatever keeps them out of it longest.
    if (!to.pace) { to.x = lx; to.z = lz; to.pace = DASH; return false; }
    for (const p of PACES) if (p >= t.fast * 0.3 && this.run(w, to.x, to.z, p, 0.25, car) === LOOKS) { to.pace = p; break; } return true;
  }
  /** How far to the side of a car's way somebody is, seen from its middle. */
  private beside(t: Threat, x: number, z: number) { return (z - t.z0) * t.hx - (x - t.x0) * t.hz; }

  /** The least room somebody at that place has to cars and walls; negative means they are in one. */
  private slack(x: number, z: number): number { let d = wall(x, z) - WALL; for (const o of this.near) d = Math.min(d, pointBox(x, z, o) - BODY); return d; }
  /**
   * The promise itself: whoever is in a car or a wall all the same is put on the nearest free spot. Gives back how far that was.
   * Between a car and a wall it leads along the car and out at its end.
   */
  free(w: Body, others: readonly Body[], car: Obstacle | null, dt: number): number {
    if (this.slack(w.x, w.z) >= 0) return 0; const x0 = w.x, z0 = w.z, t = this.list[0]; let x = x0, z = z0;
    // In front of a fast car nobody is pushed along: off to the nearer side with them.
    if (car && t.fast > CALM && pointBox(x0, z0, car) < BODY) {
      const e = this.beside(t, x0, z0), c = Math.abs(Math.cos(car.yaw) * t.hz + Math.sin(car.yaw) * t.hx), s = Math.abs(Math.sin(car.yaw) * t.hz - Math.cos(car.yaw) * t.hx), wide = car.halfW * c + car.halfL * s + BODY + 0.01;
      for (let k = 0; k < 2; k++) { const way = (e < 0 ? -1 : 1) * (k ? -1 : 1), go = Math.min(PULL * dt, Math.max(0, wide - way * e)) * way, px = x0 - t.hz * go, pz = z0 + t.hx * go; if (wall(x0 - t.hz * (way * wide - e), z0 + t.hx * (way * wide - e)) < WALL) continue; x = px; z = pz; break; }
    }
    // Mostly a small push does.
    for (let k = 0; k < 4; k++) { const a = wall(x, z) - WALL; if (a < 0) { x += off.x * (1e-3 - a); z += off.z * (1e-3 - a); } for (const o of this.near) { const d = pointBox(x, z, o) - BODY; if (d < 0) { x += hit.nx * (1e-3 - d); z += hit.nz * (1e-3 - d); } } if (this.slack(x, z) >= 0) break; }
    let best = this.slack(x, z) >= 0 ? Math.hypot(x - x0, z - z0) : Infinity;
    if (best > 0.5) for (const room of LOOSE) {
      for (const o of this.near) {
        if (pointBox(x0, z0, o) > BODY + 1) continue; const c = Math.cos(o.yaw), s = Math.sin(o.yaw), hu = o.halfW + BODY + room, hw = o.halfL + BODY + room, round = 4 * (hu + hw), n = Math.ceil(round / 0.25);
        for (let i = 0; i < n; i++) {
          // Once around the car.
          let q = (i / n) * round, u = -hu, v = -hw; if (q < 2 * hu) u += q; else if ((q -= 2 * hu) < 2 * hw) { u = hu; v += q; } else if ((q -= 2 * hw) < 2 * hu) { u = hu - q; v = hw; } else v = hw - (q - 2 * hu);
          const px = o.x + u * c + v * s, pz = o.z - u * s + v * c; let d = Math.hypot(px - x0, pz - z0); if (d >= best) continue; for (const b of others) if (b !== w && Math.abs(b.x - px) < 0.4 && Math.abs(b.z - pz) < 0.4) d += 0.5;
          if (d < best && this.slack(px, pz) >= 0) { best = d; x = px; z = pz; }
        }
      }
      if (best < Infinity) break;
    }
    w.x = x; w.z = z; return Math.hypot(x - x0, z - z0);
  }

  /** The next corner to walk to on the way round something that stands in it, in `to`. False when there is no way round. */
  round(x: number, z: number, tx: number, tz: number, o: Obstacle): boolean {
    const c = Math.cos(o.yaw), s = Math.sin(o.yaw), hu = o.halfW + BODY + 0.2, hw = o.halfL + BODY + 0.2, { to } = this; let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const u = i === 1 || i === 2 ? hu : -hu, w = i > 1 ? hw : -hw, px = o.x + u * c + w * s, pz = o.z - u * s + w * c, d = Math.hypot(px - x, pz - z); if (wall(px, pz) < WALL || through(x, z, px, pz, o, BODY - 0.03)) continue;
      // From there straight on, or past one more corner.
      let rest = through(px, pz, tx, tz, o, BODY + 0.08) ? Infinity : Math.hypot(tx - px, tz - pz);
      for (let k = 1; k < 4; k += 2) { const j = (i + k) % 4, u2 = j === 1 || j === 2 ? hu : -hu, w2 = j > 1 ? hw : -hw, qx = o.x + u2 * c + w2 * s, qz = o.z - u2 * s + w2 * c; if (wall(qx, qz) >= WALL && !through(qx, qz, tx, tz, o, BODY + 0.08)) rest = Math.min(rest, Math.hypot(qx - px, qz - pz) + Math.hypot(tx - qx, tz - qz)); }
      if (d < 0.15) rest += 0.3; if (d + rest < best) { best = d + rest; to.x = px; to.z = pz; }
    }
    return best < Infinity;
  }
}
