import { clamp, lerp, smooth, turn } from '../core/math';

/**
 * Walking, as rules without graphics. A foot that is down stays exactly where it is until it leaves the ground:
 * the heel strikes, the foot rolls flat, the heel rises over the ball, the toes push off. Where a foot comes down is
 * worked out from how the body moves, so nobody slides when they speed up, turn or stop.
 */
export interface Foot {
  /** The spot on the ground under the ankle when the foot stands flat, and which way it points. */
  x: number; y: number; z: number; yaw: number;
  /** Heel up is more than 0 (it turns on the ball), toes up is less than 0 (it turns on the heel). */
  pitch: number;
  down: boolean;
  /** 0..1 through the swing, and how long the swing takes. */
  t: number; long: number;
  /** Seconds since it came down. */
  since: number;
  /** Where the ankle is while in the air, above the flat place. */
  ax: number; ay: number; az: number;
  from: { x: number; y: number; z: number; yaw: number; pitch: number };
}
export interface Gait { /** 0..1, the left foot leaves the ground at 0, the right at a half. */ phase: number; L: Foot; R: Foot; walking: boolean; /** Both feet have left the ground, and which one is ahead (-1 left). */ leaping: boolean; first: number; /** How much of a walk there is, 0..1, for hips and arms. */ go: number; /** Strides a second. */ rate: number }

/** Measures of one body: half the distance between the feet, length of a step against the average, size against 1.75 m, ankle height, how far heel and ball are from the ankle. */
export interface Legs { half: number; step: number; size: number; ankle: number; heel: number; ball: number; /** How far the toes point out. */ out: number }
export interface Going { x: number; z: number; yaw: number; vx: number; vz: number; /** Radians a second. */ spin: number; /** 0..1 through a leap; 0 or nothing on the ground. */ air?: number }

/** Share of a stride in which a foot is in the air. */
export const SWING = 0.39;
/** Metres from one foot to the next at a speed. */
export const stepLength = (v: number, l: Legs) => (0.35 + 0.255 * v) * l.size * l.step;
export const strides = (v: number, l: Legs) => v / (2 * stepLength(v, l));
/** Who runs has each foot in the air for longer: on the ground it may not stay further behind than a leg reaches. */
const swingAt = (v: number, l: Legs) => Math.max(SWING, 1 - l.size / (2 * stepLength(v, l)));
/** How high a leap is, metres, and the furthest a foot gets from the body on the ground. */
export const HOP = 0.17, REACH = 0.64;
/** Height of the body in a leap. */
export const hop = (air: number) => 4 * HOP * air * (1 - air);

const flat = (x: number, y: number, z: number, yaw: number): Foot => ({ x, y, z, yaw, pitch: 0, down: true, t: 0, long: 0.4, since: 1, ax: x, ay: y, az: z, from: { x, y, z, yaw, pitch: 0 } });
/** Where a foot belongs when somebody stands. Yaw 0 faces -z; the left foot is on the -x side. */
export function home(b: { x: number; z: number; yaw: number }, side: -1 | 1, l: Legs, ahead = 0) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), o = side * l.half; return { x: b.x + c * o - s * ahead, z: b.z - s * o - c * ahead, yaw: b.yaw - side * l.out }; }
export function stand(b: { x: number; z: number; yaw: number }, l: Legs, ground: (x: number, z: number) => number): Gait { const f = (s: -1 | 1) => { const h = home(b, s, l, s * 0.03); return flat(h.x, ground(h.x, h.z), h.z, h.yaw); }; return { phase: 0, L: f(-1), R: f(1), walking: false, leaping: false, first: 1, go: 0, rate: 0 }; }

/** Where the ankle is for a foot that touches the ground: turned about the ball or the heel, which stay put. */
export function ankleOf(f: Foot, l: Legs): [number, number, number] {
  if (!f.down) return [f.ax, f.ay, f.az];
  const p = f.pitch, arm = p > 0 ? l.ball : -l.heel, c = Math.cos(p), s = Math.sin(p);
  // The ankle sits `ankle` high, `arm` behind the point it turns on.
  const back = arm * c - l.ankle * s, up = l.ankle * c + arm * s, d = arm - back, dx = -Math.sin(f.yaw), dz = -Math.cos(f.yaw);
  return [f.x + dx * d, f.y + up, f.z + dz * d];
}
/** Pitch of a foot on the ground, by how far through its time on the ground it is. */
export const roll = (k: number, push: number) => (k < 0.13 ? -0.33 * (1 - smooth(0, 0.13, k)) * push : 0.98 * push * Math.pow(smooth(0.52, 1.06, k), 1.35));

function swing(f: Foot, goal: { x: number; z: number; yaw: number }, ground: (x: number, z: number) => number, l: Legs, dt: number, stride: number, run = 0) {
  f.t = Math.min(1, f.t + dt / f.long); const t = f.t, a = f.from;
  // The goal may still change until shortly before the foot comes down.
  const k = t < 0.85 ? 1 : 0; if (k) { f.x = goal.x; f.z = goal.z; f.yaw = goal.yaw; f.y = ground(goal.x, goal.z); }
  const s = clamp(t - (Math.sin(t * Math.PI * 2) / (Math.PI * 2)) * 0.82, 0, 1), yaw = a.yaw + turn(a.yaw, f.yaw) * s, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
  const land = -0.33 * stride, up0 = a.pitch, pitch = t < 0.6 ? lerp(up0 + 0.22 * stride * Math.sin(Math.min(1, t / 0.22) * Math.PI), 0.06 * stride, smooth(0.06, 0.6, t)) : lerp(0.06 * stride, land, smooth(0.6, 0.93, t));
  // From the pose it left the ground in to the pose it will land in.
  const c0 = Math.cos(up0), s0 = Math.sin(up0), b0 = l.ball - (l.ball * c0 - l.ankle * s0), y0 = l.ankle * c0 + l.ball * s0, c1 = Math.cos(land), s1 = Math.sin(land), b1 = -l.heel - (-l.heel * c1 - l.ankle * s1), y1 = l.ankle * c1 - l.heel * s1;
  const x0 = a.x - Math.sin(a.yaw) * b0, z0 = a.z - Math.cos(a.yaw) * b0, x1 = f.x - Math.sin(f.yaw) * b1, z1 = f.z - Math.cos(f.yaw) * b1;
  f.ax = lerp(x0, x1, s); f.az = lerp(z0, z1, s); const floor = lerp(a.y, f.y, smooth(0.2, 0.7, t)) + Math.max(0, f.y - a.y) * 0.25 * Math.sin(Math.PI * t), lift = Math.sin(Math.PI * Math.min(1, t * 1.02)); f.ay = floor + lerp(y0, y1, s) + (0.012 + 0.026 * stride) * lift + 0.27 * run * l.size * Math.sqrt(Math.max(0, lift)); f.pitch = pitch;
  // Neither toe nor heel may scrape the ground on the way.
  const low = f.ay - l.ankle * Math.cos(pitch) - (pitch > 0 ? l.ball * 1.25 * Math.sin(pitch) : -l.heel * Math.sin(pitch)), clear = Math.max(ground(f.ax + dx * 0.1, f.az + dz * 0.1), floor) + 0.014 * lift; if (low < clear) f.ay += clear - low;
  if (t >= 1) { f.down = true; f.since = 0; f.pitch = land; }
}
function lift(f: Foot, long: number) { f.down = false; f.t = 0; f.long = long; f.from = { x: f.x, y: f.y, z: f.z, yaw: f.yaw, pitch: Math.max(0, f.pitch) }; const p = f.pitch; if (p < 0) f.from.pitch = 0; }

/** In a leap the feet hang under the body, knees drawn up, one ahead and one behind. `from` is then where they left the ground, seen from the body. */
function fly(g: Gait, b: Going, l: Legs, ground: (x: number, z: number) => number) {
  const s = b.air!, v = Math.hypot(b.vx, b.vz), k = smooth(0, 0.65, s), up = Math.sin(Math.PI * s), far = (Math.min(v, 5) / 5) * 0.2 * l.size * up, dx = v > 0.1 ? b.vx / v : 0, dz = v > 0.1 ? b.vz / v : 0; if (!g.leaping) g.first = (g.R.x - g.L.x) * dx + (g.R.z - g.L.z) * dz > 0 ? 1 : -1;
  for (let i = 0; i < 2; i++) {
    const f = i ? g.R : g.L, side = i ? 1 : -1, a = f.from, h = home(b, side, l), lead = side === g.first ? 1 : -1, y = ground(h.x, h.z);
    if (!g.leaping) { const q = ankleOf(f, l); a.x = q[0] - b.x; a.y = q[1] - f.y; a.z = q[2] - b.z; a.yaw = f.yaw; a.pitch = f.pitch; f.down = false; }
    f.ax = b.x + lerp(a.x, h.x - b.x, k) + dx * far * lead; f.az = b.z + lerp(a.z, h.z - b.z, k) + dz * far * lead; f.ay = y + lerp(a.y, l.ankle, k) + hop(s) + up * (lead > 0 ? 0.2 : 0.12) * l.size; f.yaw = a.yaw + turn(a.yaw, h.yaw) * k; f.pitch = lerp(a.pitch, 0, k) + (lead > 0 ? 0.25 : 0.7) * up; f.y = y; f.t = 0;
  }
  g.leaping = true;
}
/** Somebody who is pulled along faster than they can step takes their feet with them. */
function hold(f: Foot, b: Going, l: Legs) { const x = (f.down ? f.x : f.ax) - b.x, z = (f.down ? f.z : f.az) - b.z, d = Math.hypot(x, z), most = REACH * l.size; if (d <= most) return; const k = most / d - 1, mx = x * k, mz = z * k; f.x += mx; f.z += mz; f.ax += mx; f.az += mz; f.from.x += mx; f.from.z += mz; }

/** Moves the feet on. The body goes where it goes; the feet follow it. */
export function walk(g: Gait, b: Going, l: Legs, ground: (x: number, z: number) => number, dt: number) {
  const v = Math.hypot(b.vx, b.vz), was = g.walking; g.walking = v > (was ? 0.16 : 0.24); g.go += (clamp(v / 0.95, 0, 1) - g.go) * (1 - Math.pow(0.5, dt / 0.16));
  if (b.air) { fly(g, b, l, ground); g.walking = false; return; }
  if (g.leaping) { g.leaping = false; for (let i = 0; i < 2; i++) { const f = i ? g.R : g.L, h = home(b, i ? 1 : -1, l); f.x = h.x; f.z = h.z; f.yaw = h.yaw; f.y = ground(h.x, h.z); f.down = true; f.since = f.pitch = 0; } }
  const feet: [Foot, -1 | 1][] = [[g.L, -1], [g.R, 1]], stride = clamp(v / 1.05, 0.25, 1.15), share = swingAt(v, l);
  for (const [f] of feet) if (f.down) f.since += dt;
  if (g.walking) {
    if (!was) { // start with the foot that is further behind
      const back = (f: Foot) => (f.x - b.x) * b.vx + (f.z - b.z) * b.vz; g.phase = !g.L.down ? g.L.t * share : !g.R.down ? 0.5 + g.R.t * share : back(g.L) < back(g.R) ? 0.999 : 0.499;
    }
    g.rate = Math.max(0.6, strides(v, l)); const before = g.phase; g.phase = (g.phase + g.rate * dt) % 1;
    for (const [f, side] of feet) {
      const off = side < 0 ? 0 : 0.5, p = (g.phase - off + 1) % 1, p0 = (before - off + 1) % 1, long = share / g.rate, lag = f.down && v > 2.6 && (f.x - b.x) * b.vx + (f.z - b.z) * b.vz < -0.5 * l.size * v;
      if (f.down && (p < p0 || (p < share * 0.5 && f.since > (0.35 * (1 - share)) / g.rate) || lag)) lift(f, long);
      if (!f.down) {
        f.long = long; f.t = Math.max(f.t, 0); const left = (1 - f.t) * long, ahead = left + (0.385 * (1 - share)) / g.rate, yaw = b.yaw + clamp(b.spin * (left + 0.12), -0.7, 0.7), c = { x: b.x + b.vx * ahead, z: b.z + b.vz * ahead, yaw }, h = home(c, side, { ...l, half: l.half * 0.62 });
        swing(f, h, ground, l, dt, stride, smooth(2.4, 4.5, v));
      } else { const k = f.since / ((1 - share) / g.rate); f.pitch = roll(k, stride); }
    }
  } else {
    // Standing: a foot that is out of place is put right, one at a time.
    g.rate = 0; const air = feet.find(([f]) => !f.down);
    if (!air) { let worst: Foot | null = null, most = 1; for (const [f, side] of feet) { const h = home(b, side, l, side * 0.03), e = Math.hypot(f.x - h.x, f.z - h.z) / 0.11 + Math.abs(turn(f.yaw, h.yaw)) / 0.5; if (e > most && f.since > 0.08) { most = e; worst = f; } } if (worst) lift(worst, 0.42); }
    for (const [f, side] of feet) { if (!f.down) swing(f, home({ x: b.x + b.vx * 0.2, z: b.z + b.vz * 0.2, yaw: b.yaw }, side, l, side * 0.03), ground, l, dt, 0.3); else { f.pitch *= Math.pow(0.5, dt / 0.09); if (Math.abs(f.pitch) < 0.002) f.pitch = 0; } }
  }
  hold(g.L, b, l); hold(g.R, b, l);
}
