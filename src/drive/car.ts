import * as THREE from 'three/webgpu';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Bang, CarModel, CarState, Controls, Nature, Obstacle } from '../core/types';
import { type Bed, STREET } from './bed';
import { met, type Post } from './posts';
import { apart, footprint, hit, pointBox, type Box } from './shape';

/**
 * How two tonnes of 1959 Cadillac move: a big V8, a slipping automatic, springs like a sofa, and a tail that comes round when asked.
 * Everything runs in steps of 1/120 s and is blended between two of them, so it feels the same at any frame rate.
 *
 * Each axle has a sideways speed of its own (`front`, `rear`). With the weight spread as it is here (moment of inertia m(L/2)2) a push on one
 * axle does not move the other, so each needs only one limit: what its tyres hold. While they hold, the car runs exactly on its wheels.
 */
const H = 1 / 120;
/** The Cadillac's; other cars name only what they do differently. */
export const NATURE: Nature = { pull: 1, brake: 1, top: 110 / 3.6, grip: 8.2, soft: 1, idle: 470, full: 2700, loud: 1, gears: [9.5, 15.5, 23.5, 34], shift: { time: 0.42, cut: 0.6, hard: 0.25 } };
const FAST = NATURE.top, BACK = 5.5, LOCK = 0.55, SIDEWAYS = 5.4;
/** Full brakes, and what the film car dares to do by itself, m/s2. */
export const BRAKE = 7.4;
const GUARD = 7.2, GRAVITY = 9.81;
/** On a meadow: how much of their grip the tyres lose, and what the soft ground costs, m/s2 and more with speed. */
const MEADOW = { less: 0.4, heavy: 0.8, more: 0.1 };
/** Parts of the grip: what drives the back wheels before they spin, what locked or spinning rubber still does, and what a tail that is already sliding gets back with the pedal down. */
const BITE = 0.78, RUB = 0.5, LOOSE = 0.72;
/** The tail comes round no quicker than this, radians a second. */
const WHIRL = 2.5;
/** How much of the way into a slide the front wheels find by themselves. */
const CASTER = 0.6;

/** What the engine gives at full throttle, and what the car loses by itself, in m/s2. The film driver needs them too. */
export const pull = (v: number) => 5.9 * (1 - 0.5 * clamp(v / FAST, 0, 1));
export const drag = (v: number, throttle: number) => 0.16 + 0.028 * v + 0.0012 * v * v + (0.24 + 0.022 * v) * (1 - smooth(0, 0.08, throttle));
/** The most the wheels turn at a speed: full lock in a tight corner, a finger's width when cruising. */
export const lockAt = (v: number, wheelbase: number) => Math.min(LOCK, Math.atan((SIDEWAYS * wheelbase) / Math.max(v * v, 0.01)));

const enum F { x, z, yaw, v, steer, spin, pitch, roll, heave, throttle, brake, rpm, front, rear, back, y, tip, tilt, count }

export class Drive {
  readonly state: CarState = { position: new THREE.Vector3(), yaw: 0, speed: 0, steer: 0, spin: 0, pitch: 0, roll: 0, heave: 0, throttle: 0, brake: 0, reverse: false, rpm: 0, gear: 1, slide: 0, slip: 0, spinRear: 0, scrape: 0, bang: { n: 0, force: 0, x: 0, z: 0, nx: 0, nz: 0, what: 'wall' }, lie: { pitch: 0, roll: 0 } };
  /** The film car is braking by itself, for somebody or something. */
  guarding = false;
  readonly nature: Nature;
  /** Its own footprint, for traffic and people. */
  readonly body: Obstacle;
  private now = new Float64Array(F.count); private was = new Float64Array(F.count);
  private rest = 0; private wish = 0; private push = 0; private pedal = 0; private turbine = 0; private shift = 1; private gear = 1; private keen = 0; private cut = 0; private reverse = false; private stood = 0; private fresh = false; private held = 0;
  private need = 0; private needPeople = 0; private tick = 0; private surge = 0; private sway = 0;
  /** How fast the tread of the back wheels runs, m/s; how far the tyres have let go; how hard it scrapes; seconds since the last blow. */
  private roll = 0; private slip = 0; private scrape = 0; private calm = 9; private polite = false; private ground = [0, 0, 0, 0];
  /** How much of a meadow is under the wheels, 0..1, and how fast the ground rises under the car, m/s. */
  private loose = 0; private up = 0;
  private dPitch = 0; private dRoll = 0; private dHeave = 0; private lie = [0, 0, 0];
  /** Seconds since the frame began: that far the others have moved on by now, though they are only told at its end. */
  private late = 0;
  private near: Obstacle[] = []; private folk: Obstacle[] = [];
  private at: Box = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 }; private there: Box = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 };

  constructor(readonly size: CarModel['size'], own: Partial<Nature> = {}, readonly bed: Bed = STREET) { this.nature = { ...NATURE, ...own }; this.state.size = size; this.state.nature = this.nature; this.body = { x: 0, z: 0, yaw: 0, halfW: size.width / 2, halfL: size.length / 2, speed: 0 }; }

  /** Puts it down, at rest unless told to roll already. */
  reset(x: number, z: number, yaw: number, speed = 0) {
    const n = this.now; n.fill(0); n[F.x] = x; n[F.z] = z; n[F.yaw] = yaw; n[F.v] = speed; this.gear = 1; while (this.gear < this.nature.gears.length && speed > 0.42 * this.nature.gears[this.gear - 1]) this.gear++; n[F.rpm] = Math.min(1, speed / this.nature.gears[this.gear - 1]);
    this.roll = speed; this.slip = this.scrape = 0; this.calm = 9; this.ground.fill(0); this.rest = this.wish = this.push = this.pedal = this.stood = this.held = this.need = this.needPeople = this.surge = this.sway = this.dPitch = this.dRoll = this.dHeave = this.tick = 0; this.turbine = n[F.rpm]; this.shift = 1; this.keen = this.cut = 0; this.reverse = this.fresh = this.guarding = false; this.loose = this.up = 0; if (this.bed.open) { this.loose = this.bed.loose?.(x, z) ?? 0; this.lay(); } this.was.set(n); this.show(1);
  }

  step(dt: number, controls: Controls, obstacles: Obstacle[], walkers: Obstacle[]) {
    const n = this.now, reach = 14 + n[F.v] * n[F.v] * 0.22; this.near.length = this.folk.length = 0;
    for (const o of obstacles) if (Math.hypot(o.x - n[F.x], o.z - n[F.z]) < reach + Math.abs(o.speed) * 2) this.near.push(o);
    for (const p of walkers) if (Math.hypot(p.x - n[F.x], p.z - n[F.z]) < reach + 3) this.folk.push(p);
    this.late = -this.rest; this.rest += Math.min(dt, 0.1); while (this.rest > H - 1e-9) { this.rest -= H; this.was.set(n); this.advance(controls); }
    this.show(clamp(this.rest / H, 0, 1));
  }

  private show(k: number) {
    const a = this.was, b = this.now, s = this.state, lie = s.lie!, mix = (i: number) => a[i] + (b[i] - a[i]) * k;
    s.position.set(mix(F.x), mix(F.y), mix(F.z)); s.yaw = mix(F.yaw); s.speed = mix(F.v); s.steer = mix(F.steer); s.spin = mix(F.spin); s.pitch = mix(F.pitch); s.roll = mix(F.roll); s.heave = mix(F.heave); s.throttle = mix(F.throttle); s.brake = mix(F.brake); s.rpm = mix(F.rpm); s.slide = mix(F.rear); s.spinRear = mix(F.back); s.slip = this.slip; s.scrape = this.scrape; s.loose = this.loose; s.cut = this.cut; lie.pitch = mix(F.tip); lie.roll = mix(F.tilt);
    s.reverse = this.reverse; s.gear = this.reverse ? -1 : this.gear; footprint(this.size, s.position.x, s.position.z, s.yaw, this.body); this.body.speed = s.speed;
  }

  private advance(c: Controls) {
    this.late += H;
    const n = this.now, L = this.size.wheelbase, v0 = n[F.v], own = this.nature, polite = (this.polite = !!c.careful), still = Math.abs(v0) < 0.04 && Math.abs(n[F.rear]) < 0.3, { bed } = this;
    if (bed.loose) this.loose = damp(this.loose, bed.loose(n[F.x], n[F.z]), 0.05, H); const grip = own.grip * (1 - MEADOW.less * this.loose);
    // A slope pulls the car down sideways as well. While the tyres hold, they take it back in the same moment.
    if (bed.open && !still && !polite) { const g = GRAVITY * Math.sin(n[F.tilt]) * H; n[F.front] -= g; n[F.rear] -= g; }
    // Forwards or backwards. After stopping, the brake pedal has to be asked firmly before it means "go back".
    if (!c.brake) this.fresh = true;
    if (still && c.brake > 0.5 && c.throttle < 0.1 && !this.reverse) { this.stood += H; if (this.stood > (this.fresh ? 0.12 : 0.7)) { this.reverse = true; this.stood = 0; } } else if (!still || !c.brake) this.stood = 0;
    if (!still) this.fresh = false;
    if (this.reverse && still && c.throttle > 0.05) this.reverse = false;
    const go = clamp(this.reverse ? c.brake : c.throttle, 0, 1), stop = clamp(this.reverse ? c.throttle : c.brake, 0, 1), dir = this.reverse ? -1 : 1;

    // The wheel: wound on without haste, finds its own middle a little quicker. A tail that hangs out gets the whole lock, to catch it or to keep it there.
    const v = Math.abs(v0), yank = c.handbrake && !polite, loose = Math.max(smooth(0.8, 3.5, Math.abs(n[F.rear])), yank ? 0.6 * smooth(2, 7, v) : 0), lock = lerp(lockAt(v, L), LOCK, loose); this.wish = damp(this.wish, clamp(c.steer, -1, 1), polite ? 0.075 : 0.06, H);
    // In a slide the front wheels swing by themselves to where the car is really going, as a real steering does. That is what catches the tail once Space is let go.
    const swing = yank || polite ? 0 : CASTER * smooth(0.6, 3, Math.abs(n[F.rear])) * smooth(1, 4, v0) * Math.atan2(n[F.rear], v + 2), aim = clamp(this.wish * lock + swing, -LOCK, LOCK), home = Math.abs(aim) < Math.abs(n[F.steer]) || aim * n[F.steer] < 0, rate = (0.07 + 1.35 * lock) * (home ? 1.5 : 1) * (polite ? 1 : 1.5) * H;
    n[F.steer] += clamp(aim - n[F.steer], -rate, rate);

    // The film car looks where it goes, 30 times a second. Whoever drives by hand may hit what they like.
    if (!polite) this.need = this.needPeople = 0; else if (this.tick++ % 4 === 0) this.watch(aim, dir, go);
    const people = this.needPeople, hard = this.need; this.guarding = v > 0.02 ? people > (this.guarding ? 0.6 : 1.8) || hard > (this.guarding ? 1 : 2.4) : people > 50 || hard > 50;
    const guard = this.guarding ? Math.min(GUARD, Math.max(people, hard) * 1.06 + 0.1) : 0;

    // Engine. The converter lets it rev before the car follows. A foot flat on the floor changes down, and so does a hard driver who brakes; after that driver lifts, the gear stays in for a while.
    this.push = damp(this.push, guard > 0 ? 0 : go, (go > this.push ? 0.13 : 0.07) * (polite ? 1 : 0.65), H); n[F.throttle] = this.push;
    const { gears, shift: change } = own, firm = change.hard * this.pedal; this.keen = this.push > this.keen ? this.push : damp(this.keen, this.push, 0.05 + 1.6 * change.hard, H);
    if (this.shift >= 1 && !this.reverse) { const g = this.gear; if (g < gears.length && v > (0.42 + 0.46 * this.keen + 0.3 * firm) * gears[g - 1]) { this.gear++; this.shift = 0; } else if (g > 1 && v < (0.22 + 0.56 * this.push + 0.25 * firm) * gears[g - 2]) { this.gear--; this.shift = 0.25; } }
    // A change of gear: the pull is gone and the nose sinks, then the next gear bites with a shove and lifts it again.
    const before = this.shift, x = (this.shift = Math.min(1, before + H / change.time)), jolt = (0.5 + 0.5 * own.soft) * change.hard * this.push; if (before < 1 && !this.reverse) { if (before <= 0) this.dPitch -= 0.09 * jolt; else if (before < 0.7 && x >= 0.7) this.dPitch += 0.2 * jolt; }
    this.cut = this.reverse ? 0 : change.cut * (polite ? 0.6 : 1) * smooth(0, 0.15, x) * (1 - smooth(0.5, 0.8, x)); const bite = 1 - this.cut + 0.2 * change.hard * Math.sin(Math.PI * clamp((x - 0.75) / 0.25, 0, 1)), top = this.reverse ? BACK : own.top;
    const force = this.push * pull(v) * own.pull * (this.reverse ? 0.45 : bite) * clamp((top - v) / 1.1 + 0.22, 0, 1);

    // The back wheels: rolling, spinning or locked. More pull than the rubber can take spins them a little; the handbrake locks them, or lets them spin freely under a working engine.
    const rear = n[F.rear], burn = yank && this.push > 0.2 && !this.reverse, hold = grip * BITE, over = polite ? 0 : Math.max(0, force - hold);
    const tread = burn ? Math.max(v0, 5 + 15 * this.push) : yank ? 0 : v0 + over * 5 * dir; this.roll = burn || yank || Math.abs(this.roll - v0) > 0.05 ? damp(this.roll, tread, burn ? 0.16 : yank ? 0.035 : 0.13, H) : tread;
    const gap = this.roll - v0, free = Math.abs(gap), rub = grip * RUB, across = Math.hypot(gap, rear) || 1;
    let drive = Math.min(force, polite ? force : hold) * dir, lose = drag(v, this.push) + this.loose * (MEADOW.heavy + MEADOW.more * v);
    // Against the handbrake it only creeps, a little more with the wheel turned: that draws the circles.
    if (burn) drive = rub * (gap / across) * clamp(1 - v0 / (1.6 + 6.5 * Math.abs(this.wish)), 0, 1); else if (yank) { drive = 0; lose += (rub * v) / (Math.hypot(v, rear) || 1); } else if (c.handbrake) lose += 3.1;
    // Let go in a burnout, the wheels still spin for a moment and throw it forwards.
    if (!burn && !yank && gap * dir > 1.5 && this.push > 0.2) drive = Math.max(Math.abs(drive), hold * this.push) * dir;
    const wheel = Math.max(v, Math.abs(this.roll)) / (this.reverse ? 9 : gears[this.gear - 1]); this.turbine = damp(this.turbine, wheel, 0.09, H);
    n[F.rpm] = clamp(this.turbine + this.push * (1 - this.cut) * 0.5 * Math.pow(Math.max(0, 1 - this.turbine), 2.6), 0, 1);

    // Brakes.
    this.pedal = damp(this.pedal, stop, 0.055, H); const foot = Math.min(this.pedal * BRAKE * own.brake, grip);
    n[F.brake] = guard > 0 ? Math.max(this.pedal, clamp(guard / BRAKE, 0.3, 1)) : this.pedal; lose += Math.max(foot, guard);
    const s = v0 === 0 ? dir : Math.sign(v0); // Uphill costs, downhill gives. Standing still with no foot on any pedal the gearbox holds it.
    const hill = bed.open && (!still || go > 0) ? GRAVITY * Math.sin(n[F.tip]) : 0; let next = v0 + (drive - hill) * H; next = s > 0 ? Math.max(Math.min(next, 0), next - lose * H) : Math.min(Math.max(next, 0), next + lose * H);
    if (guard > 0 && v < 0.05) next = 0;

    // Sideways. The front goes where its wheels point, the back follows them, each as hard as its tyres can.
    const w = (n[F.front] - rear) / L, turning = w * v0, slide = Math.abs(rear), roll = Math.tan(n[F.steer]);
    const holds = burn ? (rub * slide) / across + 1 : yank ? (rub * slide) / (Math.hypot(v, rear) || 1) + 1.1 : grip * (slide > 0.6 ? lerp(1, LOOSE, this.push) : 1.08) * (1 - 0.35 * smooth(1, 6, free));
    // A front that bites fully would feed every slide until the car stands backwards. So it lets go of the way the tail swings, unless one steers into it.
    const into = clamp(this.wish * Math.sign(w), 0, 1), feed = yank || polite ? grip : grip * lerp(1, 0.1 + 0.62 * into, smooth(0.6, 2.5, slide)), af = clamp((next * roll - n[F.front]) / H + turning, w > 0 ? -grip : -feed, w > 0 ? feed : grip), ar = clamp(-rear / H + turning, -holds, holds);
    // What goes sideways is missing forwards, and the other way round.
    next += (w * (n[F.front] + rear) * 0.5 - af * roll * 0.5) * H * smooth(0.05, 0.4, slide); n[F.front] += (af - turning) * H; n[F.rear] += (ar - turning) * H;
    const most = WHIRL * L, spin = n[F.front] - n[F.rear]; if (Math.abs(spin) > most) { const cut = (spin - Math.sign(spin) * most) / 2; n[F.front] -= cut; n[F.rear] += cut; }
    this.slip = damp(this.slip, Math.max(smooth(0.9, 5, Math.abs(n[F.rear])), smooth(0.8, 8, free)), 0.04, H); this.scrape = damp(this.scrape, 0, 0.05, H); this.calm += H;
    this.move(next); this.sink(v0);
  }

  /** Rolls the pose on, then moves it out of whatever it touches. */
  private move(next: number) {
    const n = this.now, L = this.size.wheelbase, x0 = n[F.x], z0 = n[F.z], yaw0 = n[F.yaw], ds = next * H, side = n[F.rear] * H; n[F.v] = next;
    if (next !== 0 || n[F.front] !== 0 || n[F.rear] !== 0) {
      const yaw = yaw0 + ((n[F.front] - n[F.rear]) * H) / L, mid = (yaw0 + yaw) / 2, s = Math.sin(mid), c = Math.cos(mid);
      const rx = x0 + (Math.sin(yaw0) * L) / 2 - s * ds - c * side, rz = z0 + (Math.cos(yaw0) * L) / 2 - c * ds + s * side;
      n[F.x] = rx - (Math.sin(yaw) * L) / 2; n[F.z] = rz - (Math.cos(yaw) * L) / 2; n[F.yaw] = yaw;
    }
    this.free();
    // The film car never moves into anybody. Not even when a kerb or a car pushes from the other side. By hand, people see to that themselves.
    if (this.polite) for (const p of this.folk) {
      const r = Math.max(p.halfW, p.halfL), after = pointBox(p.x, p.z, footprint(this.size, n[F.x], n[F.z], n[F.yaw], this.at)) - r; if (after > 0.2) continue;
      if (after < pointBox(p.x, p.z, footprint(this.size, x0, z0, yaw0, this.there)) - r - 1e-7) { n[F.x] = x0; n[F.z] = z0; n[F.yaw] = yaw0; n[F.v] = n[F.front] = n[F.rear] = 0; return; }
    }
    n[F.spin] += (n[F.v] * H) / this.size.wheelRadius; n[F.back] += (this.roll * H) / this.size.wheelRadius;
  }

  /** Pushes the body out of what is solid and of other cars, turning it as a real push at that point would, and takes the speed that the blow costs. */
  private free() {
    const n = this.now, b = this.at;
    for (let round = 0; round < 8; round++) {
      let moved = false; footprint(this.size, n[F.x], n[F.z], n[F.yaw], b);
      if (this.polite) { const d = this.bed.boxKerb(b); if (d < 0) { this.meet(-d, null, 'kerb'); moved = true; } }
      else { const d = this.bed.deepest(b); if (d < 0) { const costs = met.box ? this.bed.thin(met.box) : 0; if (costs && this.fell(met.box!, costs)) continue; if (met.box) touch(b, met.box, hit.nx, hit.nz); this.meet(-d, null, met.what); moved = true; } }
      for (const o of this.near) {
        footprint(this.size, n[F.x], n[F.z], n[F.yaw], b); if (Math.abs(o.x - b.x) + Math.abs(o.z - b.z) > 9) continue;
        const g = this.polite ? o : later(o, Math.max(0, this.late)), e = apart(b, g); if (e < 0) { touch(b, g, hit.nx, hit.nz); this.meet(-e, o, 'car', g.x, g.z); moved = true; }
      }
      if (!moved) break;
    }
  }
  /** Drives a meter, a bin or a bush over, if it is fast enough for that. Otherwise it stands like everything else. */
  private fell(t: Post, costs: number): boolean {
    const n = this.now, s = Math.sin(n[F.yaw]), c = Math.cos(n[F.yaw]), mid = (n[F.front] + n[F.rear]) / 2, vx = -s * n[F.v] - c * mid, vz = -c * n[F.v] + s * mid, v = Math.hypot(vx, vz); if (-(vx * hit.nx + vz * hit.nz) < 1.2) return false;
    this.bed.fell(t, vx / v, vz / v); const k = 1 - costs; n[F.v] *= k; n[F.front] *= k; n[F.rear] *= k; this.bump(clamp(v * costs * 3, 0.6, 3.5), t.x, t.z, hit.nx, hit.nz, met.what, -n[F.v] * costs, 0); return true;
  }
  /** One touch: out of it by `deep`, and the blow. `hit` says where and which way. */
  private meet(deep: number, o: Obstacle | null, what: Bang['what'], at = 0, az = 0) {
    const { x, z, nx, nz } = hit, n = this.now, L = this.size.wheelbase, I = (L * L) / 4; this.shove(deep, x, z, nx, nz);
    // Speeds of the two at the place where they touch, in the street's own directions.
    const s = Math.sin(n[F.yaw]), c = Math.cos(n[F.yaw]), mid = (n[F.front] + n[F.rear]) / 2, w = (n[F.front] - n[F.rear]) / L, rx = x - n[F.x], rz = z - n[F.z], arm = rz * nx - rx * nz, slip = rz * -nz - rx * nx, k = o?.knock;
    let vx = -s * n[F.v] - c * mid, vz = -c * n[F.v] + s * mid, turn = w; const ox = o ? x - at : 0, oz = o ? z - az : 0, far = oz * nx - ox * nz, Io = o ? (o.halfL * o.halfL + o.halfW * o.halfW) / 3 : 1, light = k ? LIGHT : 0;
    const wx = o ? -Math.sin(o.yaw) * o.speed + (k?.x ?? 0) : 0, wz = o ? -Math.cos(o.yaw) * o.speed + (k?.z ?? 0) : 0, ws = k?.spin ?? 0;
    const into = (vx - wx) * nx + (vz - wz) * nz + turn * arm - ws * far; if (into >= 0) return;
    const blow = (-into * (1 + 0.14 * smooth(1, 5, -into))) / (1 + (arm * arm) / I + light * (1 + (far * far) / Io)), along = (vx - wx) * -nz + (vz - wz) * nx + turn * slip - ws * (oz * -nz - ox * nx), rough = clamp(-along / (1 + (slip * slip) / I + light), -blow * GRATE, blow * GRATE);
    const px = nx * blow - nz * rough, pz = nz * blow + nx * rough; vx += px; vz += pz; turn += (arm * blow + slip * rough) / I;
    if (k) { k.x -= px * light; k.z -= pz * light; k.spin -= ((far * blow + (oz * -nz - ox * nx) * rough) * light) / Io; }
    // Back into the car's own directions.
    const v = -s * vx - c * vz, m = -c * vx + s * vz; n[F.v] = v; n[F.front] = m + (turn * L) / 2; n[F.rear] = m - (turn * L) / 2;
    this.scrape = Math.max(this.scrape, smooth(0.8, 9, Math.abs(along)));
    if (blow > 0.8 && !this.polite) this.bump(blow, x, z, nx, nz, what, (px * -s + pz * -c), (px * c - pz * s));
  }
  /** Tells everybody of a blow and throws the body about on its springs: `ahead` and `right` are the ways it was pushed. A heavy blow right after a light one still counts. */
  private bump(force: number, x: number, z: number, nx: number, nz: number, what: Bang['what'], ahead: number, right: number) {
    const b = this.state.bang!, { soft } = this.nature; if (this.calm < 0.18 && force < b.force * 1.3) return;
    b.n++; b.force = force; b.x = x; b.z = z; b.nx = nx; b.nz = nz; b.what = what; this.calm = 0; const k = 0.5 + 0.5 * soft; this.dPitch += clamp(ahead * 0.03, -0.3, 0.3) * k; this.dRoll -= clamp(right * 0.05, -0.35, 0.35) * k;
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

  /** Where the four wheels stand in open country: height, nose up, left side up. */
  private lay() {
    const n = this.now, { wheelbase: L, track: T } = this.size, { bed } = this, c = Math.cos(n[F.yaw]), s = Math.sin(n[F.yaw]), at = (r: number, b: number) => bed.height(n[F.x] + r * c + b * s, n[F.z] - r * s + b * c);
    const fl = at(-T / 2, -L / 2), fr = at(T / 2, -L / 2), rl = at(-T / 2, L / 2), rr = at(T / 2, L / 2); n[F.y] = (fl + fr + rl + rr) / 4; n[F.tip] = Math.atan((fl + fr - rl - rr) / (2 * L)); n[F.tilt] = Math.atan((fl + rl - fr - rr) / (2 * T));
  }
  /** Over hills the wheels follow the ground at once and the body a moment later: it goes light over a crest and sinks in a dip. */
  private roam() {
    const n = this.now, y = n[F.y], tip = n[F.tip], tilt = n[F.tilt]; this.lay(); const up = (n[F.y] - y) / H;
    this.dHeave = clamp(this.dHeave - clamp(up - this.up, -0.3, 0.3) * 0.5, -0.6, 0.6); this.up = up; n[F.heave] = clamp(n[F.heave], -0.1, 0.1);
    n[F.pitch] = clamp(n[F.pitch] - (n[F.tip] - tip) * 0.7, -0.09, 0.09); n[F.roll] = clamp(n[F.roll] - (n[F.tilt] - tilt) * 0.7, -0.12, 0.12);
  }

  /** The ground under each wheel. Over a kerb the wheels go up first and the body follows on its springs. */
  private climb() {
    const n = this.now, { wheelbase: L, track: T } = this.size, g = this.ground, c = Math.cos(n[F.yaw]), s = Math.sin(n[F.yaw]), { bed } = this, high = this.polite ? 1 : bed.boxKerb(footprint(this.size, n[F.x], n[F.z], n[F.yaw], this.at));
    if (high > 0 && g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0) return; let up = 0;
    for (let i = 0; i < 4; i++) { const r = i & 1 ? T / 2 : -T / 2, b = i & 2 ? L / 2 : -L / 2, x = n[F.x] + r * c + b * s, z = n[F.z] - r * s + b * c, to = bed.height(x, z), step = to - g[i]; if (step > 0.06 && step > up) { up = step; hit.x = x; hit.z = z; } g[i] = Math.abs(step) < 5e-4 ? to : damp(g[i], to, 0.022, H); }
    const y = (g[0] + g[1] + g[2] + g[3]) / 4, tip = (g[0] + g[1] - g[2] - g[3]) / (2 * L), tilt = (g[0] + g[2] - g[1] - g[3]) / (2 * T); n[F.heave] = clamp(n[F.heave] - (y - n[F.y]) * 0.7, -0.09, 0.09); n[F.pitch] = clamp(n[F.pitch] - (tip - n[F.tip]) * 0.7, -0.09, 0.09); n[F.roll] = clamp(n[F.roll] - (tilt - n[F.tilt]) * 0.7, -0.12, 0.12);
    n[F.y] = y; n[F.tip] = tip; n[F.tilt] = tilt; const v = Math.hypot(n[F.v], n[F.rear]); if (up > 0.1 && v > 1.5 && this.calm > 0.18) { this.bump(clamp(v * 0.16, 0.5, 3.2), hit.x, hit.z, 0, 0, 'kerb', 0, 0); n[F.v] *= 0.97; }
  }

  /** The body on its springs: squats, dips, leans, and floats over the road a moment after the wheels. */
  private sink(v0: number) {
    const n = this.now, { wheelbase: L, track: T } = this.size, { soft } = this.nature, v = n[F.v], c = Math.cos(n[F.yaw]), s = Math.sin(n[F.yaw]), lie = this.lie;
    this.surge = damp(this.surge, clamp((v - v0) / H, -8, 5), 0.035, H); this.sway = damp(this.sway, clamp((v * (n[F.front] - n[F.rear])) / L, -9, 9), 0.05, H); if (this.bed.open) this.roam(); else this.climb();
    if (v !== 0) {
      const at = (r: number, b: number) => this.bed.bumps(n[F.x] + r * c + b * s, n[F.z] - r * s + b * c), fl = at(-T / 2, -L / 2), fr = at(T / 2, -L / 2), rl = at(-T / 2, L / 2), rr = at(T / 2, L / 2);
      lie[0] = (fl + fr + rl + rr) / 4; lie[1] = (fl + fr - rl - rr) / (2 * L); lie[2] = (fl + rl - fr - rr) / (2 * T);
    }
    const spring = (x: number, vx: number, to: number, w: number, z: number) => vx + (w * w * (to - x) - 2 * z * w * vx) * H;
    this.dPitch = spring(n[F.pitch], this.dPitch, clamp(this.surge * 0.0062, -0.036, 0.03) * soft + lie[1] * 0.8, 6, 0.34); n[F.pitch] += this.dPitch * H;
    this.dRoll = spring(n[F.roll], this.dRoll, clamp(this.sway * 0.0125, -0.05, 0.05) * soft + lie[2] * 0.7, 6.4, 0.36); n[F.roll] += this.dRoll * H;
    this.dHeave = spring(n[F.heave], this.dHeave, lie[0] - Math.abs(this.sway) * 0.002 * soft, 6.8, 0.32); n[F.heave] += this.dHeave * H;
  }
}

/** How much more a car of the traffic gives way than ours, and how rough metal is on metal and stone. */
const LIGHT = 1.2, GRATE = 0.22;
const ghost: Box = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 }, soon: Box = { ...ghost };
/** Where a car will be in `t` seconds. Without this a car that is being pushed would float a hand ahead of the bumper. */
function later(o: Obstacle, t: number): Box {
  const k = o.knock; soon.x = o.x + ((k?.x ?? 0) - Math.sin(o.yaw) * o.speed) * t; soon.z = o.z + ((k?.z ?? 0) - Math.cos(o.yaw) * o.speed) * t; soon.yaw = o.yaw + (k?.spin ?? 0) * t; soon.halfW = o.halfW; soon.halfL = o.halfL; return soon;
}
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
