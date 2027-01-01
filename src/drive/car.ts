import * as THREE from 'three/webgpu';
import { clamp, damp, smooth } from '../core/math';
import type { CarModel, CarState, Controls, Nature, Obstacle } from '../core/types';
import { type Bed, STREET } from './bed';
import { apart, footprint, hit, pointBox, type Box } from './shape';

/**
 * How two tonnes of 1959 Cadillac move: a lazy V8, a slipping automatic, springs like a sofa.
 * Everything runs in steps of 1/120 s and is blended between two of them, so it feels the same at any frame rate.
 */
const H = 1 / 120;
/** 60 km/h: this is a stroll, not a race. */
export const TOP = 60 / 3.6;
/** The Cadillac's; other cars name only what they do differently. */
export const NATURE: Nature = { pull: 1, brake: 1, soft: 1, idle: 470, full: 2700, loud: 1 };
const BACK = 3.4, LOCK = 0.55, SIDEWAYS = 3;
/** Full brakes and what the car dares to do by itself, m/s2. */
export const BRAKE = 5.4;
const GUARD = 7.2, GRAVITY = 9.81;

/** What the engine gives at full throttle, and what the car loses by itself, in m/s2. The film driver needs them too. */
export const pull = (v: number) => 3.55 * (1 - 0.36 * clamp(v / TOP, 0, 1));
export const drag = (v: number, throttle: number) => 0.16 + 0.028 * v + 0.0012 * v * v + (0.24 + 0.022 * v) * (1 - smooth(0, 0.08, throttle));
/** The most the wheels turn at a speed: full lock when parking, a finger's width when cruising. */
export const lockAt = (v: number, wheelbase: number) => Math.min(LOCK, Math.atan((SIDEWAYS * wheelbase) / Math.max(v * v, 0.01)));

const enum F { x, z, yaw, v, steer, spin, pitch, roll, heave, throttle, brake, rpm, count }

export class Drive {
  readonly state: CarState = { position: new THREE.Vector3(), yaw: 0, speed: 0, steer: 0, spin: 0, pitch: 0, roll: 0, heave: 0, throttle: 0, brake: 0, reverse: false, rpm: 0, gear: 1 };
  /** It is braking by itself, for somebody or something. */
  guarding = false;
  readonly nature: Nature;
  /** Its own footprint, for traffic and people. */
  readonly body: Obstacle;
  private now = new Float64Array(F.count); private was = new Float64Array(F.count);
  private rest = 0; private wish = 0; private push = 0; private pedal = 0; private turbine = 0; private shift = 1; private gear = 1; private reverse = false; private stood = 0; private fresh = false; private held = 0;
  private need = 0; private needPeople = 0; private tick = 0; private surge = 0; private sway = 0;
  private dPitch = 0; private dRoll = 0; private dHeave = 0; private lie = [0, 0, 0];
  /** Metres up per metre ahead, where the road is not flat. */ private rise = 0;
  private near: Obstacle[] = []; private folk: Obstacle[] = [];
  private at: Box = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 }; private there: Box = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 };

  constructor(readonly size: CarModel['size'], own: Partial<Nature> = {}, readonly bed: Bed = STREET) { this.nature = { ...NATURE, ...own }; this.state.size = size; this.state.nature = this.nature; this.body = { x: 0, z: 0, yaw: 0, halfW: size.width / 2, halfL: size.length / 2, speed: 0 }; }

  /** Puts it down, at rest unless told to roll already. */
  reset(x: number, z: number, yaw: number, speed = 0) {
    const n = this.now; n.fill(0); n[F.x] = x; n[F.z] = z; n[F.yaw] = yaw; n[F.v] = speed; this.gear = speed > 6 ? 2 : 1; n[F.rpm] = speed / 9; this.was.set(n);
    this.rest = this.wish = this.push = this.pedal = this.stood = this.held = this.need = this.needPeople = this.surge = this.sway = this.dPitch = this.dRoll = this.dHeave = this.tick = 0; this.turbine = n[F.rpm]; this.shift = 1; if (this.bed.open) this.climb(); this.reverse = this.fresh = this.guarding = false; this.show(1);
  }

  step(dt: number, controls: Controls, obstacles: Obstacle[], walkers: Obstacle[]) {
    const n = this.now, reach = 14 + n[F.v] * n[F.v] * 0.22; this.near.length = this.folk.length = 0;
    for (const o of obstacles) if (Math.hypot(o.x - n[F.x], o.z - n[F.z]) < reach + Math.abs(o.speed) * 2) this.near.push(o);
    for (const p of walkers) if (Math.hypot(p.x - n[F.x], p.z - n[F.z]) < reach + 3) this.folk.push(p);
    this.rest += Math.min(dt, 0.1); while (this.rest > H - 1e-9) { this.rest -= H; this.was.set(n); this.advance(controls); }
    this.show(clamp(this.rest / H, 0, 1));
  }

  private show(k: number) {
    const a = this.was, b = this.now, s = this.state, mix = (i: number) => a[i] + (b[i] - a[i]) * k;
    s.position.set(mix(F.x), 0, mix(F.z)); s.yaw = mix(F.yaw); s.speed = mix(F.v); s.steer = mix(F.steer); s.spin = mix(F.spin); s.pitch = mix(F.pitch); s.roll = mix(F.roll); s.heave = mix(F.heave); s.throttle = mix(F.throttle); s.brake = mix(F.brake); s.rpm = mix(F.rpm);
    if (this.bed.open) this.lie3d(s); s.reverse = this.reverse; s.gear = this.reverse ? -1 : this.gear; footprint(this.size, s.position.x, s.position.z, s.yaw, this.body); this.body.speed = s.speed;
  }

  /** How steep the road is under the car, along its way. */
  private climb() { const n = this.now, L = this.size.wheelbase, dx = (Math.sin(n[F.yaw]) * L) / 2, dz = (Math.cos(n[F.yaw]) * L) / 2; this.rise = (this.bed.height(n[F.x] - dx, n[F.z] - dz) - this.bed.height(n[F.x] + dx, n[F.z] + dz)) / L; }
  /** Puts the car on its four wheels: height, nose up or down, one side higher. */
  private lie3d(s: CarState) {
    const { wheelbase: L, track: T } = this.size, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), { x, z } = s.position, at = (r: number, b: number) => this.bed.height(x + r * cos + b * sin, z - r * sin + b * cos);
    const fl = at(-T / 2, -L / 2), fr = at(T / 2, -L / 2), rl = at(-T / 2, L / 2), rr = at(T / 2, L / 2); s.position.y = (fl + fr + rl + rr) / 4; s.climb = Math.atan((fl + fr - rl - rr) / (2 * L)); s.bank = Math.atan((fr + rr - fl - rl) / (2 * T));
  }

  private advance(c: Controls) {
    const n = this.now, L = this.size.wheelbase, v0 = n[F.v], still = Math.abs(v0) < 0.04;
    // Forwards or backwards. After stopping, the brake pedal has to be asked firmly before it means "go back".
    if (!c.brake) this.fresh = true;
    if (still && c.brake > 0.5 && c.throttle < 0.1 && !this.reverse) { this.stood += H; if (this.stood > (this.fresh ? 0.12 : 0.7)) { this.reverse = true; this.stood = 0; } } else if (!still || !c.brake) this.stood = 0;
    if (!still) this.fresh = false;
    if (this.reverse && still && c.throttle > 0.05) this.reverse = false;
    const go = clamp(this.reverse ? c.brake : c.throttle, 0, 1), stop = clamp(this.reverse ? c.throttle : c.brake, 0, 1), dir = this.reverse ? -1 : 1;

    // The wheel: wound on without haste, finds its own middle a little quicker.
    const v = Math.abs(v0), lock = lockAt(v, L); this.wish = damp(this.wish, clamp(c.steer, -1, 1), 0.075, H);
    const aim = this.wish * lock, home = Math.abs(aim) < Math.abs(n[F.steer]) || aim * n[F.steer] < 0, rate = (0.07 + 1.35 * lock) * (home ? 1.5 : 1) * H;
    n[F.steer] += clamp(aim - n[F.steer], -rate, rate);

    // What is in the way? Looked at 30 times a second.
    if (this.tick++ % 4 === 0) { this.watch(aim, dir, go); if (this.bed.open) this.climb(); }
    const people = this.needPeople, hard = this.need; this.guarding = v > 0.02 ? people > (this.guarding ? 0.6 : 1.8) || hard > (this.guarding ? 1 : 2.4) : people > 50 || hard > 50;
    const guard = this.guarding ? Math.min(GUARD, Math.max(people, hard) * 1.06 + 0.1) : 0;

    // Engine. The converter lets it rev before the car follows, and every change of gear is a soft sigh.
    this.push = damp(this.push, guard > 0 ? 0 : go, go > this.push ? 0.13 : 0.07, H); n[F.throttle] = this.push;
    const up = this.gear === 1 ? 3.2 + 3.6 * this.push : 6.4 + 5 * this.push, down = this.gear === 3 ? 5 : 2;
    if (this.shift >= 1 && !this.reverse) { if (this.gear < 3 && v > up) { this.gear++; this.shift = 0; } else if (this.gear > 1 && v < down) { this.gear--; this.shift = 0.35; } }
    this.shift = Math.min(1, this.shift + H / 0.55); const slump = 1 - 0.4 * Math.sin(Math.PI * this.shift) ** 2, top = this.reverse ? BACK : TOP;
    const force = this.push * pull(v) * this.nature.pull * (this.reverse ? 0.45 : slump) * clamp((top - v) / 1.1 + 0.22, 0, 1);
    const wheel = v / (this.reverse ? 6 : [8.5, 14, 24][this.gear - 1]); this.turbine = damp(this.turbine, wheel, 0.09, H);
    n[F.rpm] = clamp(this.turbine + this.push * 0.5 * Math.pow(Math.max(0, 1 - this.turbine), 1.5), 0, 1);

    // Brakes.
    this.pedal = damp(this.pedal, stop, 0.055, H); const hand = c.handbrake ? 3.1 : 0, foot = this.pedal * BRAKE * this.nature.brake;
    n[F.brake] = guard > 0 ? Math.max(this.pedal, clamp(guard / BRAKE, 0.3, 1)) : this.pedal;
    const lose = Math.max(foot + hand, guard) + drag(v, this.push), s = v0 === 0 ? dir : Math.sign(v0);
    // Uphill costs, downhill gives. Standing still with no foot on any pedal the gearbox holds it.
    const hill = this.rise && (!still || go > 0) ? this.rise * GRAVITY * H : 0; let next = v0 + force * dir * H - hill; next = s > 0 ? Math.max(Math.min(next, 0), next - lose * H) : Math.min(Math.max(next, 0), next + lose * H);
    if (guard > 0 && v < 0.05) next = 0;
    this.move(next); this.sink(v0);
  }

  /** Rolls the pose on, then moves it out of whatever it touches. */
  private move(next: number) {
    const n = this.now, L = this.size.wheelbase, x0 = n[F.x], z0 = n[F.z], yaw0 = n[F.yaw], ds = next * H;
    if (next !== 0) {
      const yaw = yaw0 + (ds * Math.tan(n[F.steer])) / L, mid = (yaw0 + yaw) / 2;
      const rx = x0 + (Math.sin(yaw0) * L) / 2 - Math.sin(mid) * ds, rz = z0 + (Math.cos(yaw0) * L) / 2 - Math.cos(mid) * ds;
      n[F.x] = rx - (Math.sin(yaw) * L) / 2; n[F.z] = rz - (Math.cos(yaw) * L) / 2; n[F.yaw] = yaw;
    }
    const touched = this.free();
    // Nobody is ever moved into. Not even when a kerb or a car pushes from the other side.
    for (const p of this.folk) {
      const r = Math.max(p.halfW, p.halfL), after = pointBox(p.x, p.z, footprint(this.size, n[F.x], n[F.z], n[F.yaw], this.at)) - r; if (after > 0.2) continue;
      if (after < pointBox(p.x, p.z, footprint(this.size, x0, z0, yaw0, this.there)) - r - 1e-7) { n[F.x] = x0; n[F.z] = z0; n[F.yaw] = yaw0; n[F.v] = 0; return; }
    }
    if (touched && next !== 0) {
      // Only what is left of the way forward counts as speed, and scraping along costs a little.
      const got = (-(n[F.x] - x0) * Math.sin(yaw0) - (n[F.z] - z0) * Math.cos(yaw0)) / H, s = Math.sign(next); next = s * clamp(got * s, 0, Math.abs(next)); next -= Math.min(Math.abs(next), (this.bed.open ? 1.3 : 0.5) * H) * s;
    }
    n[F.v] = next; n[F.spin] += (next * H) / this.size.wheelRadius;
  }

  /** Pushes the body out of kerbs and cars, turning it as a real push at that point would. */
  private free(): boolean {
    const n = this.now, b = this.at; let any = false;
    for (let round = 0; round < 6; round++) {
      let moved = false; footprint(this.size, n[F.x], n[F.z], n[F.yaw], b);
      const d = this.bed.boxKerb(b); if (d < 0) { this.shove(-d, hit.x, hit.z, hit.nx, hit.nz); moved = true; }
      for (const o of this.near) {
        footprint(this.size, n[F.x], n[F.z], n[F.yaw], b); if (Math.abs(o.x - b.x) + Math.abs(o.z - b.z) > 9) continue;
        const e = apart(b, o); if (e < 0) { touch(b, o, hit.nx, hit.nz); this.shove(-e, hit.x, hit.z, hit.nx, hit.nz); moved = true; }
      }
      if (!moved) break; any = true;
    }
    return any;
  }
  private shove(deep: number, x: number, z: number, nx: number, nz: number) {
    const n = this.now, rx = x - n[F.x], rz = z - n[F.z], lever = rz * nx - rx * nz, k = deep / (1 + (lever * lever) / 2.7);
    n[F.x] += nx * k; n[F.z] += nz * k; n[F.yaw] += (lever * k) / 2.7;
  }

  /** Looks along the way it is about to go and works out how hard it has to brake by itself. */
  private watch(aim: number, dir: number, go: number) {
    const n = this.now, v = Math.abs(n[F.v]), way = v > 0.04 ? Math.sign(n[F.v]) : dir, reach = (v * v) / 4.6 + 2.2;
    this.needPeople = this.need = 0; if (this.bed.open && !this.near.length && !this.folk.length) return; const a = this.sweep(n[F.steer], way, reach, v, true); this.need = a;
    // About to steer clear of it? Then there is no reason to brake.
    if (a > 1 && Math.abs(aim - n[F.steer]) > 0.01) this.need = Math.min(a, this.sweep(aim, way, reach, v, false));
    // Boxed in at both ends with the pedal down: then it may creep until it really touches, so that nothing is ever a trap.
    if (v < 0.05 && this.need > 50 && go > 0.3) this.held += 4 * H; else if (v > 0.3 || go < 0.1) this.held = 0;
    if (this.held > 1.2 && v < 0.2 && this.sweep(n[F.steer], -way, 0.6, 0, false) > 50) this.need = 0;
  }
  private sweep(steer: number, way: number, reach: number, v: number, people: boolean): number {
    const n = this.now, { size, there: b } = this, L = size.wheelbase, bend = Math.tan(steer) / L, crowd = people && this.folk.length > 0; let need = 0, yaw = n[F.yaw], x = n[F.x] + (Math.sin(yaw) * L) / 2, z = n[F.z] + (Math.cos(yaw) * L) / 2;
    for (let s = 0, i = 0; s < reach && i < 90; i++) {
      footprint(size, x - (Math.sin(yaw) * L) / 2, z - (Math.cos(yaw) * L) / 2, yaw, b); let room = this.bed.open ? Infinity : this.bed.boxKerb(b);
      if (room < 0.07) need = Math.max(need, brakeFor(v, 0, s, square(b, way, bend, x, z), 0.2));
      for (const o of this.near) {
        const along = way * o.speed * (Math.sin(o.yaw) * Math.sin(yaw) + Math.cos(o.yaw) * Math.cos(yaw));
        // Going my way: keep behind it. Crossing or coming: where will it be when I get there?
        const t = along > 0.5 * Math.abs(o.speed) || Math.abs(o.speed) < 0.3 ? 0 : Math.min(2.2, s / Math.max(v, 2)); ghost.x = o.x - Math.sin(o.yaw) * o.speed * t; ghost.z = o.z - Math.cos(o.yaw) * o.speed * t; ghost.yaw = o.yaw; ghost.halfW = o.halfW; ghost.halfL = o.halfL;
        const d = apart(b, ghost); if (d < 0.35) { touch(b, ghost, hit.nx, hit.nz); const sq = square(b, way, bend, x, z); if (sq > 0.5 || d < 0.1) need = Math.max(need, brakeFor(v, t ? 0 : Math.max(0, along), s, sq, sq > 0.5 ? 0 : 0.15)); }
        if (d < room) room = d;
      }
      if (crowd) for (const p of this.folk) {
        // Where they are, and where they will be if they walk on.
        for (let k = 0; k < 3; k++) {
          const t = k * 0.5 * Math.min(2, s / Math.max(v, 1.5)); if (k && !p.speed) break;
          const c = pointBox(p.x - Math.sin(p.yaw) * p.speed * t, p.z - Math.cos(p.yaw) * p.speed * t, b) - Math.max(p.halfW, p.halfL); if (c < room) room = c;
          if (c < 0.4) { const g = s - 1.1; hit.x = p.x; hit.z = p.z; hit.nx = -hit.nx; hit.nz = -hit.nz; this.needPeople = Math.max(this.needPeople, g > 0.05 ? (v * v) / (2 * g) : square(b, way, bend, x, z) > 0.02 ? 99 : 0); }
          else if (c < 1.4 && s > 0.3) { const pass = 2.4 + (c - 0.4) * 9; if (v > pass && this.bed.kerb(p.x, p.z) > 0) this.needPeople = Math.max(this.needPeople, Math.min(4, (v * v - pass * pass) / (2 * s))); }
        }
      }
      const step = clamp(room / 1.7, crowd ? 0.16 : 0.22, crowd ? 0.45 : 2.5), turn = bend * step * way, m = yaw + turn / 2;
      x -= Math.sin(m) * step * way; z -= Math.cos(m) * step * way; yaw += turn; s += step;
    }
    return need;
  }

  /** The body on its springs: squats, dips, leans, and floats over the road a moment after the wheels. */
  private sink(v0: number) {
    const n = this.now, { wheelbase: L, track: T } = this.size, { soft } = this.nature, v = n[F.v], c = Math.cos(n[F.yaw]), s = Math.sin(n[F.yaw]), lie = this.lie;
    this.surge = damp(this.surge, clamp((v - v0) / H, -8, 5), 0.035, H); this.sway = damp(this.sway, (v * v * Math.tan(n[F.steer])) / L, 0.05, H);
    if (v !== 0) {
      const at = (r: number, b: number) => this.bed.bumps(n[F.x] + r * c + b * s, n[F.z] - r * s + b * c), fl = at(-T / 2, -L / 2), fr = at(T / 2, -L / 2), rl = at(-T / 2, L / 2), rr = at(T / 2, L / 2);
      lie[0] = (fl + fr + rl + rr) / 4; lie[1] = (fl + fr - rl - rr) / (2 * L); lie[2] = (fl + rl - fr - rr) / (2 * T);
    }
    const spring = (x: number, vx: number, to: number, w: number, z: number) => vx + (w * w * (to - x) - 2 * z * w * vx) * H;
    this.dPitch = spring(n[F.pitch], this.dPitch, clamp(this.surge * 0.0062, -0.042, 0.03) * soft + lie[1] * 0.8, 6, 0.34); n[F.pitch] += this.dPitch * H;
    this.dRoll = spring(n[F.roll], this.dRoll, clamp(this.sway * 0.0125, -0.06, 0.06) * soft + lie[2] * 0.7, 6.4, 0.36); n[F.roll] += this.dRoll * H;
    this.dHeave = spring(n[F.heave], this.dHeave, lie[0] - Math.abs(this.sway) * 0.002 * soft, 6.8, 0.32); n[F.heave] += this.dHeave * H;
  }
}

const ghost: Box = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 };
/** How squarely the body moves into what is in `hit`: 1 head-on, 0 along it, less when moving away. `rx, rz` is the rear axle, around which it turns. */
function square(b: Box, way: number, bend: number, rx: number, rz: number): number {
  const dx = hit.x - rx, dz = hit.z - rz; return -((-Math.sin(b.yaw) + bend * dz) * hit.nx + (-Math.cos(b.yaw) - bend * dx) * hit.nz) * way;
}
/** Braking needed to arrive at something `gap` away slowly enough. `slow` is how fast it may be met head-on (more at a glance); 0 means stop. 99 means do not even start. */
function brakeFor(v: number, lead: number, gap: number, sq: number, slow: number): number {
  if (sq < 0.03) return 0; const over = v - lead - (slow && slow + 0.3 * Math.max(0, 1 - sq)) / sq;
  if (slow === 0 && gap < 0.1 && lead < 0.1) return 99;
  return over < 0.01 ? 0 : gap < 0.04 ? 99 : (over * over) / (2 * gap);
}
interface Reach { x: number; z: number; x2: number; z2: number; flat: boolean }
const P: Reach = { x: 0, z: 0, x2: 0, z2: 0, flat: false }, Q: Reach = { ...P };
/** The corner of a box that reaches furthest one way, and whether a second one does as well: then it is a flat side. */
function furthest(o: Box, nx: number, nz: number, out: Reach): Reach {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw); let best = -Infinity, second = -Infinity;
  for (let i = 0; i < 4; i++) {
    const u = i & 1 ? o.halfW : -o.halfW, w = i & 2 ? o.halfL : -o.halfL, x = o.x + u * c + w * s, z = o.z - u * s + w * c, d = x * nx + z * nz;
    if (d > best) { second = best; out.x2 = out.x; out.z2 = out.z; best = d; out.x = x; out.z = z; } else if (d > second) { second = d; out.x2 = x; out.z2 = z; }
  }
  out.flat = best - second < 0.004; return out;
}
/** Where two overlapping (or nearly touching) boxes meet, given the way out of b. Written into `hit`. */
function touch(a: Box, b: Box, nx: number, nz: number) {
  const p = furthest(a, -nx, -nz, P), q = furthest(b, nx, nz, Q); hit.nx = nx; hit.nz = nz;
  if (!p.flat) { hit.x = p.x; hit.z = p.z; return; } if (!q.flat) { hit.x = q.x; hit.z = q.z; return; }
  const tx = -nz, tz = nx, a0 = p.x * tx + p.z * tz, a1 = p.x2 * tx + p.z2 * tz, b0 = q.x * tx + q.z * tz, b1 = q.x2 * tx + q.z2 * tz, mid = (Math.max(Math.min(a0, a1), Math.min(b0, b1)) + Math.min(Math.max(a0, a1), Math.max(b0, b1))) / 2, off = p.x * nx + p.z * nz;
  hit.x = nx * off + tx * mid; hit.z = nz * off + tz * mid;
}
