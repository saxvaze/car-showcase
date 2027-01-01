import { AVENUES, BLOCKS, BOUNDS, CROSSINGS, FURNITURE, NODES, PAVE_AV, PAVE_ST, PLAZA, STREETS, kerbAt, lightsAt, type Crossing, type Node } from '../city/plan';
import { clamp, damp, rng, smooth, turn, type Rng } from '../core/math';
import type { Obstacle } from '../core/types';
import { BODY, CALM, DASH, Danger, PUSH, through, type Wheels } from './flee';

export { BODY };

/** What people on foot do, without graphics: where they may walk, how they keep apart, when they cross, what they make of the car. */

// ---- where people walk ----

/** The middle of everything people walk on is this far behind the kerb: it runs straight into the zebras. */
export const MID = 2.6;

/** A street corner, a place where ways meet. */
export interface Corner { id: number; node: Node; sx: -1 | 1; sz: -1 | 1; x: number; z: number; paths: Path[] }
/** A straight way between two corners. `n` points away from the road, `lo`..`hi` is how far one may be off the middle that way. */
export interface Path { id: number; a: Corner; b: Corner; zebra: Crossing | null; nx: number; nz: number; lo: number; hi: number; long: number; /** There are shop windows to look into. */ shops: boolean }

export const CORNERS: Corner[] = NODES.flatMap((node, i) => ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([sx, sz], k) => ({ id: i * 4 + k, node, sx, sz, x: node.x + sx * (AVENUES[node.col].half + MID), z: node.z + sz * (STREETS[node.row].half + MID), paths: [] })));
export const PATHS: Path[] = [];
{
  const at = (col: number, row: number, sx: number, sz: number) => CORNERS[(col * STREETS.length + row) * 4 + (sz > 0 ? 2 : 0) + (sx > 0 ? 1 : 0)];
  const add = (a: Corner, b: Corner, nx: number, nz: number, lo: number, hi: number, shops: boolean, zebra: Crossing | null = null) => { const p: Path = { id: PATHS.length, a, b, zebra, nx, nz, lo, hi, long: Math.hypot(b.x - a.x, b.z - a.z), shops }; PATHS.push(p); a.paths.push(p); b.paths.push(p); };
  const near = FURNITURE + 0.35 - MID, st = PAVE_ST - 0.7 - MID, av = PAVE_AV - 0.7 - MID, last = STREETS.length - 1, end = AVENUES.length - 1;
  for (let row = 0; row <= last; row++) for (const sz of [-1, 1]) {
    // The steps of the brownstones leave half of the pavement.
    const steps = row === last, lo = steps ? 1.3 - MID : near, hi = steps ? 1.82 - MID : st, outer = (row === 0 && sz < 0) || (row === last && sz > 0);
    for (let c = 0; c < end; c++) { const square = c === PLAZA.col && ((row === PLAZA.row && sz > 0) || (row === PLAZA.row + 1 && sz < 0)); add(at(c, row, 1, sz), at(c + 1, row, -1, sz), 0, sz, lo, hi, !steps && !square); }
    if (outer) for (let c = 0; c <= end; c++) add(at(c, row, -1, sz), at(c, row, 1, sz), 0, sz, lo, hi, false);
  }
  for (let col = 0; col <= end; col++) for (const sx of [-1, 1]) {
    const water = col === end && sx > 0, outer = water || (col === 0 && sx < 0), hi = water ? 2.7 : av;
    for (let r = 0; r < last; r++) { const square = r === PLAZA.row && ((col === PLAZA.col && sx > 0) || (col === PLAZA.col + 1 && sx < 0)); add(at(col, r, sx, 1), at(col, r + 1, sx, -1), sx, 0, near, hi, !water && !square); }
    if (outer) for (let r = 0; r <= last; r++) add(at(col, r, sx, -1), at(col, r, sx, 1), sx, 0, near, hi, false);
  }
  for (const c of CROSSINGS) { const s = c.arm === 'n' || c.arm === 'w' ? -1 : 1, { col, row } = c.node; if (c.walk === 'x') add(at(col, row, -1, s), at(col, row, 1, s), 0, s, -1.15, 1.15, false, c); else add(at(col, row, s, -1), at(col, row, s, 1), s, 0, -1.15, 1.15, false, c); }
}
export const other = (p: Path, c: Corner) => (p.a === c ? p.b : p.a);
/** How far off the middle somebody walks who likes to be `pref` (0 at the kerb, 1 at the houses). */
export const laneOf = (p: Path, pref: number) => p.lo + (p.hi - p.lo) * pref;
/** Where somebody who walks at `pref` changes from one way to the next at a corner. */
export function joint(c: Corner, p: Path, q: Path, pref: number) { const u = laneOf(p, pref), v = laneOf(q, pref), along = p.nx !== 0 === (q.nx !== 0); return along ? { x: c.x + q.nx * v, z: c.z + q.nz * v } : { x: c.x + p.nx * u + q.nx * v, z: c.z + p.nz * u + q.nz * v }; }
/** Metres off the middle of a way, and along it from its start. */
export const on = (p: Path, x: number, z: number) => ({ off: (x - p.a.x) * p.nx + (z - p.a.z) * p.nz, s: ((x - p.a.x) * (p.b.x - p.a.x) + (z - p.a.z) * (p.b.z - p.a.z)) / p.long });

// ---- lights ----

/** Seconds for which cars on the road under this zebra still see red. 0 when they may drive. */
export function redFor(c: Crossing, t: number): number {
  const road = c.walk === 'x' ? 'av' : 'st'; let sum = 0;
  for (let i = 0; i < 5; i++) { const l = lightsAt(c.node, t + sum + 1e-3); if (l[road] !== 'red') return sum; sum += l.left + 2e-3; } return sum;
}
export const zebraLong = (c: Crossing) => (c.walk === 'x' ? c.w : c.d);
/** How fast one crosses: an avenue is wide and its red is short. */
export const crossPace = (c: Crossing, own: number) => (c.walk === 'x' ? Math.max(1.58, own) : Math.max(1.2, own));
export const mayCross = (c: Crossing, t: number, pace: number) => redFor(c, t) > (zebraLong(c) - 0.8) / pace + 0.3;

// ---- keeping apart ----

export interface Mover { x: number; z: number; vx: number; vz: number }
/** What to change of a velocity so as not to bump into the others: a step to the side in good time, to the right when it is a tie, and slower behind somebody slow. */
export function avoid(me: Mover, want: { x: number; z: number }, others: readonly Mover[], reach = 3.6): { x: number; z: number; slow: number } {
  const v = Math.hypot(want.x, want.z); let ox = 0, oz = 0, slow = 1; if (v < 0.05) return { x: 0, z: 0, slow };
  const fx = want.x / v, fz = want.z / v, rx = -fz, rz = fx;
  for (const o of others) {
    if (o === me) continue; const dx = o.x - me.x, dz = o.z - me.z, d2 = dx * dx + dz * dz; if (d2 > reach * reach || d2 < 1e-6) continue; const ahead = dx * fx + dz * fz; if (ahead < -0.15) continue;
    const wx = want.x - o.vx, wz = want.z - o.vz, w2 = wx * wx + wz * wz, when = w2 < 0.01 ? 3 : clamp((dx * wx + dz * wz) / w2, 0, 3); if (when >= 3) continue;
    const side = (dx - wx * when) * rx + (dz - wz * when) * rz, room = 0.8; const gap = Math.abs(side); if (gap > room) continue;
    // Both step to their own right when they walk straight at each other.
    const way = gap < 0.12 ? 1 : side > 0 ? -1 : 1, k = (1 - gap / room) * (1 - when / 3.2) * 1.15; ox += rx * way * k; oz += rz * way * k;
    const same = (o.vx * fx + o.vz * fz) / v; if (ahead < 1.15 && gap < 0.45 && same > 0.2) slow = Math.min(slow, clamp(same * 0.92, 0.15, 1)); else if (ahead < 0.8 && gap < 0.35) slow = Math.min(slow, 0.35);
  }
  const l = Math.hypot(ox, oz), most = 0.75; if (l > most) { ox *= most / l; oz *= most / l; } return { x: ox, z: oz, slow };
}
/** The shortest way out of a car's footprint, with some room around it. Null when clear of it. */
export function outOf(o: Obstacle, x: number, z: number, room: number): { x: number; z: number } | null {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = x - o.x, dz = z - o.z, u = dx * c - dz * s, w = dx * s + dz * c, hu = o.halfW + room, hw = o.halfL + room; if (Math.abs(u) >= hu || Math.abs(w) >= hw) return null;
  const a = hu - Math.abs(u), b = hw - Math.abs(w), pu = a <= b ? Math.sign(u || 1) * a : 0, pw = a <= b ? 0 : Math.sign(w || 1) * b; return { x: pu * c + pw * s, z: -pu * s + pw * c };
}
/** Somebody on the road and a car that comes: walk on, hurry, or step back. `dir` is the way over the road, `gone` and `left` the metres behind and ahead of them. */
export function dodge(o: Obstacle, x: number, z: number, dir: { x: number; z: number }, gone: number, left: number): 'on' | 'hurry' | 'back' {
  const v = Math.abs(o.speed); if (v < 0.5) return 'on'; const k = Math.sign(o.speed), fx = -Math.sin(o.yaw) * k, fz = -Math.cos(o.yaw) * k, dx = x - o.x, dz = z - o.z, ahead = dx * fx + dz * fz - o.halfL, side = dx * -fz + dz * fx, across = dir.x * -fz + dir.z * fx;
  if (ahead < -o.halfL * 2 - 0.4 || ahead > v * 3.2 + 1.5) return 'on'; const when = Math.max(0, ahead) / v, need = o.halfW + 0.75;
  // Where they will be when it is here.
  const then = side + across * 1.4 * when, inWay = Math.abs(then) < need || (Math.abs(side) < need && when < 0.8) || side * then < 0; if (!inWay) return 'on'; if (Math.abs(across) < 0.2) return left < gone ? 'hurry' : 'back';
  const clearOn = across > 0 ? need - side : need + side, clearBack = across > 0 ? need + side : need - side; if (clearOn <= 0) return 'on';
  return clearOn / 2.5 < when + 0.1 && clearOn < left + 1 ? 'hurry' : clearBack / 1.5 <= clearOn / 2.5 + 0.4 || gone < 1.6 ? 'back' : 'hurry';
}

// ---- what they make of the car ----

export type Reaction = 'none' | 'glance' | 'stare' | 'point' | 'photo' | 'video' | 'wave';
/** An honest mix. `free` says whether one more telephone may go up. */
export function reactTo(r: Rng, keen: number, d: number, speed: number, free: boolean, busy: boolean): Reaction {
  const slow = smooth(9, 2, Math.abs(speed)), k = r(); if (busy) return k < 0.25 ? 'none' : k < 0.8 ? 'glance' : 'stare';
  const shoot = free && d < 17 && d > 3 ? (0.2 + 0.36 * keen) * (0.35 + 0.65 * slow) : 0; if (k < shoot) return r.chance(0.3) ? 'video' : 'photo';
  const rest = (k - shoot) / (1 - shoot); return rest < 0.1 ? 'none' : rest < 0.5 - 0.15 * keen ? 'glance' : rest < 0.84 ? 'stare' : rest < 0.95 ? 'point' : d < 12 ? 'wave' : 'stare';
}
/** Whether somebody could have seen it: in front of them, or near enough to hear. */
export const aware = (yaw: number, dx: number, dz: number) => { const d = Math.hypot(dx, dz); return d < 9 || (d < 26 && Math.abs(turn(yaw, Math.atan2(-dx, -dz))) < 1.75); };

/** True when houses stand between two points. */
export function hidden(ax: number, az: number, bx: number, bz: number): boolean {
  for (const b of BLOCKS) { if (b.kind === 'plaza' || b.kind === 'promenade') continue; const r = b.inner, dx = bx - ax, dz = bz - az; let t0 = 0, t1 = 1; if (Math.abs(dx) < 1e-9) { if (ax < r.x0 || ax > r.x1) continue; } else { const u = (r.x0 - ax) / dx, v = (r.x1 - ax) / dx; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); } if (Math.abs(dz) < 1e-9) { if (az < r.z0 || az > r.z1) continue; } else { const u = (r.z0 - az) / dz, v = (r.z1 - az) / dz; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); } if (t1 - t0 > 0.004) return true; } return false;
}

// ---- everybody ----

export type State = 'walk' | 'wait' | 'window' | 'talk' | 'stop';
export type Act = 'none' | 'point' | 'photo' | 'video' | 'talk' | 'listen' | 'wave';
export interface Walker extends Mover {
  id: number; yaw: number; spin: number; state: State; /** Seconds left of what they do. */ left: number; pace: number; pref: number; keen: number;
  path: Path; to: Corner; next: Path; /** Mate in a talk. */ mate: Walker | null; faceX: number; faceZ: number;
  /** What they look at: the car, a point, or nothing special. */ eyes: 'car' | 'mate' | 'spot' | 'road' | null; spot: { x: number; y: number; z: number }; turn: number; joy: number;
  act: Act; /** Goes up by one whenever a new act starts. */ acts: number; actLong: number; actLeft: number;
  react: Reaction; /** Until they react. */ delay: number; watching: number; bored: number; hurry: number; back: number; gazeIn: number; shopIn: number; /** Put somewhere else this step. */ moved: boolean; out: boolean;
  /** Getting out of the way: how fast (0 when not), and where to. */ dash: number; goX: number; goZ: number;
  /** 0..1 through a leap, 0 on the ground. */ air: number; /** Waits this long for the car to pass; was going round one that stands until so long ago. */ pause: number; round: number;
  /** Left their way, and is not back on it yet. */ astray: boolean; /** Goes up by one with every fright. */ frights: number;
}
export interface Sense { t: number; dt: number; focus: { x: number; z: number }; eye: { x: number; z: number }; /** The player's car, with its true speed over the ground when it is known. */ car: Wheels | null; vehicles: readonly Obstacle[] }

export const FAR_IN = 78, GONE = 88, MOST_PHONES = 2;
/** Seconds in the air, and the pace from which somebody leaps instead of stepping. */
const LEAP = 0.42, LEAPS = 3.5;
const ACT_LONG = { photo: [5.4, 7.2], video: [8, 10.5], point: [2.2, 3], wave: [1.8, 2.4] } as const;

export class Crowd {
  readonly all: Walker[] = []; /** Who took the last picture. */ lastShot = -1; private shotIn = 1.5; private r: Rng; private born = false; private way = { x: 0, z: -1 }; private was = { x: 0, z: 0 }; private near: Walker[] = []; private danger = new Danger(); /** Cars near enough to matter to anybody: the city is full of parked ones. */ private cars: Obstacle[] = [];
  /** `alike` says whether two of them would look like twins next to each other. */
  constructor(n: number, seed = 5, private alike: (a: number, b: number) => boolean = () => false) {
    const r = (this.r = rng(seed)), p = PATHS[0];
    for (let id = 0; id < n; id++) this.all.push({ id, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, spin: 0, state: 'walk', left: 0, pace: r.range(0.92, 1.3), pref: r(), keen: r(), path: p, to: p.b, next: p, mate: null, faceX: 0, faceZ: 0, eyes: null, spot: { x: 0, y: 1.5, z: 0 }, turn: 0.3, joy: 0, act: 'none', acts: 0, actLong: 0, actLeft: 0, react: 'none', delay: 0, watching: 0, bored: r.range(0, 4), hurry: 0, back: 0, gazeIn: r.range(1, 8), shopIn: r.range(8, 70), moved: true, out: false, dash: 0, goX: 0, goZ: 0, air: 0, pause: 0, round: 0, astray: false, frights: 0 });
  }

  step(q: Sense) {
    const { r } = this, { dt } = q; for (const w of this.all) w.moved = false;
    if (!this.born) { this.born = true; this.was = { x: q.focus.x, z: q.focus.z }; for (const w of this.all) w.x = 1e6; for (const w of this.all) if (w.x > 1e5) this.settle(w, q, true); }
    if (dt <= 0) return; const mx = q.focus.x - this.was.x, mz = q.focus.z - this.was.z, m = Math.hypot(mx, mz); this.was.x = q.focus.x; this.was.z = q.focus.z; if (m / dt > 0.8 && m < 3) { this.way.x = damp(this.way.x, mx / m, 0.5, dt); this.way.z = damp(this.way.z, mz / m, 0.5, dt); }
    // One at a time is brought back into the neighbourhood.
    for (const w of this.all) { const d = Math.hypot(w.x - q.focus.x, w.z - q.focus.z); if (d > GONE || (d > 40 && !this.seen(w, q) && this.behind(w, q) && w.bored < 0 && r.chance(dt * 1.2))) { if ((this.seen(w, q) && d < 130) || (w.mate && this.seen(w.mate, q))) continue; this.settle(w, q, false); break; } }
    this.shotIn -= dt; this.cars.length = 0; for (const o of q.vehicles) if (Math.abs(o.x - q.focus.x) < 115 && Math.abs(o.z - q.focus.z) < 115) this.cars.push(o);
    this.danger.look(q.car, this.cars, dt); for (const w of this.all) { this.feel(w, q); this.mind(w, q); } for (const w of this.all) if (w.dash > 0) this.flee(w, dt); else this.go(w, q);
    this.part(q);
  }

  private behind(w: Mover, q: Sense) { return (w.x - q.focus.x) * this.way.x + (w.z - q.focus.z) * this.way.z < -12; }
  /** Whether the camera might see that place. */
  private seen(w: { x: number; z: number }, q: Sense) { const dx = w.x - q.eye.x, dz = w.z - q.eye.z, d = Math.hypot(dx, dz), vx = q.focus.x - q.eye.x, vz = q.focus.z - q.eye.z, v = Math.hypot(vx, vz); if (d > 95) return false; if (v > 0.5 && (dx * vx + dz * vz) / (d * v || 1) < 0.35 && d > 6) return false; return !hidden(q.eye.x, q.eye.z, w.x, w.z); }

  /** Finds a place for somebody, alone or with a mate to talk to. */
  private settle(w: Walker, q: Sense, first: boolean) {
    const { r } = this, ways = PATHS.filter((p) => { if (p.zebra) return false; const k = clamp(on(p, q.focus.x, q.focus.z).s / p.long, 0, 1); return Math.hypot(p.a.x + (p.b.x - p.a.x) * k - q.focus.x, p.a.z + (p.b.z - p.a.z) * k - q.focus.z) < FAR_IN - 6; }); let best = -1e9, bx = 0, bz = 0, bp = ways[0] ?? PATHS[0];
    for (let i = 0; i < 70; i++) {
      const p = ways.length ? r.pick(ways) : PATHS[r.int(0, PATHS.length - 1)], s = r.range(1, p.long - 1), o = laneOf(p, r()), k = s / p.long, x = p.a.x + (p.b.x - p.a.x) * k + p.nx * o, z = p.a.z + (p.b.z - p.a.z) * k + p.nz * o, dx = x - q.focus.x, dz = z - q.focus.z, d = Math.hypot(dx, dz), ahead = dx * this.way.x + dz * this.way.z, beside = Math.abs(dx * -this.way.z + dz * this.way.x);
      // Best where the car will come by soon, but not where the camera could see somebody appear.
      let score = r() * 3 - beside * 0.07 - Math.max(0, d - FAR_IN) * 2 + (first ? -Math.abs(ahead - 14) * 0.05 : Math.min(ahead, 30) * 0.12); if (!first && this.seen({ x, z }, q)) score -= d > 66 ? 1 : 80;
      for (const v of this.all) if (v !== w && v.x < 1e5) { const e = Math.hypot(v.x - x, v.z - z); if (e < 2.2) score -= 60; else if (e < 14) score -= 0.55; if (e < 22 && this.alike(v.id, w.id)) score -= 4; }
      if (score > best) { best = score; bx = x; bz = z; bp = p; }
    }
    if (!first && best < -30) return;
    const mate = w.mate; if (mate) { mate.mate = null; w.mate = null; mate.state = 'walk'; mate.eyes = null; mate.act = 'none'; }
    const fwd = r.chance(0.5); Object.assign(w, { x: bx, z: bz, path: bp, to: fwd ? bp.b : bp.a, pref: clamp((on(bp, bx, bz).off - bp.lo) / (bp.hi - bp.lo), 0, 1), state: 'walk', act: 'none', actLeft: 0, eyes: null, react: 'none', watching: 0, joy: 0, hurry: 0, back: 0, dash: 0, air: 0, astray: false, moved: true, mate: null, bored: r.range(0, 2) }); w.next = this.choose(w, w.path, w.to);
    const c = w.to, l = bp.long; w.yaw = Math.atan2(-(c.x - other(bp, c).x) / l, -(c.z - other(bp, c).z) / l); w.vx = -Math.sin(w.yaw) * w.pace; w.vz = -Math.cos(w.yaw) * w.pace; w.spin = 0;
    // Now and then two stand and talk, close to the houses.
    if (bp.hi - bp.lo > 1 && r.chance(0.3) && this.all.filter((v) => v.mate).length < this.all.length * 0.2) { const m = this.all.find((v) => v !== w && !v.mate && !this.alike(v.id, w.id) && (first ? v.x > 1e5 : v.state === 'walk' && !this.seen(v, q) && Math.hypot(v.x - q.focus.x, v.z - q.focus.z) > 40)); if (m) this.pair(w, m, bp); }
  }
  private pair(a: Walker, b: Walker, p: Path) {
    const { r } = this, o = p.hi - 0.15, at = on(p, a.x, a.z), dx = (p.b.x - p.a.x) / p.long, dz = (p.b.z - p.a.z) / p.long, s = clamp(at.s, 3, p.long - 3), x = p.a.x + dx * s + p.nx * o, z = p.a.z + dz * s + p.nz * o, g = 0.49, tilt = r.range(-0.25, 0.25); let i = 0; if (this.all.some((v) => v !== a && v !== b && Math.hypot(v.x - x, v.z - z) < 1.8)) return;
    for (const w of [a, b]) { const k = i++ ? 1 : -1; w.x = x + (dx * g - p.nx * tilt * (k > 0 ? 1 : 0)) * k; w.z = z + (dz * g - p.nz * tilt * (k > 0 ? 1 : 0)) * k; w.vx = w.vz = w.spin = 0; w.path = p; w.to = r.chance(0.5) ? p.a : p.b; w.next = this.choose(w, p, w.to); w.state = 'talk'; w.pref = 0.9; w.left = r.range(40, 120); w.mate = i === 1 ? b : a; w.moved = true; w.react = 'none'; w.dash = w.air = 0; w.astray = false; w.act = i === 1 ? 'talk' : 'listen'; w.acts++; w.actLong = w.actLeft = r.range(3, 7); w.eyes = 'mate'; w.turn = 0.2; w.watching = 0; w.joy = 0.25; }
    for (const w of [a, b]) w.yaw = Math.atan2(-(w.mate!.x - w.x), -(w.mate!.z - w.z));
  }
  private choose(w: Walker, p: Path, c: Corner): Path {
    const options = c.paths.filter((q) => q !== p && !(p.zebra && q.zebra)), zebra = options.filter((q) => q.zebra), plain = options.filter((q) => !q.zebra); void w;
    return (zebra.length && plain.length ? this.r.pick(this.r.chance(0.42) ? zebra : plain) : this.r.pick(options)) ?? p;
  }
  private start(w: Walker, act: Act) { const { r } = this; w.act = act; w.acts++; if (act === 'none') { w.actLeft = 0; return; } const l = act === 'talk' || act === 'listen' ? [3, 7] : ACT_LONG[act]; w.actLong = w.actLeft = r.range(l[0], l[1]); }

  /** Eyes and moods: what somebody looks at and does about it. */
  private feel(w: Walker, q: Sense) {
    const { r } = this, { dt, car } = q; w.bored -= dt; w.gazeIn -= dt;
    const dx = car ? car.x - w.x : 1e3, dz = car ? car.z - w.z : 0, d = Math.hypot(dx, dz), crossing = !!w.path.zebra || w.hurry > 0 || w.back > 0;
    if (w.act !== 'none') { w.actLeft -= dt; if (w.actLeft <= 0) { const was = w.act; w.act = 'none'; if (was === 'talk' || was === 'listen') { if (w.state === 'talk') this.start(w, was === 'talk' ? 'listen' : 'talk'); } else { w.watching = Math.min(w.watching, was === 'point' || was === 'wave' ? 3 : 0.2); if (w.state === 'stop') w.left = Math.min(w.left, was === 'point' ? r.range(0.4, 2.5) : 0.25); } } }
    // Noticing takes a moment.
    if (car && w.react === 'none' && w.watching <= 0 && w.bored < 0 && d < 24 && Math.abs(car.speed) < 11 && aware(w.yaw, dx, dz) && !hidden(w.x, w.z, car.x, car.z)) { w.react = 'glance'; w.delay = r.range(0.15, 1.3); }
    if (w.react !== 'none' && w.watching <= 0) { w.delay -= dt; if (w.delay <= 0 && car) this.answer(w, car, d, crossing); }
    if (w.watching > 0) { w.watching -= dt; if (w.watching <= 0 || d > (w.astray ? 80 : 34)) { w.watching = 0; w.react = 'none'; w.bored = r.range(9, 30); w.eyes = w.state === 'talk' ? 'mate' : null; w.joy = w.state === 'talk' ? 0.25 : 0; w.turn = 0.3; w.gazeIn = r.range(1, 5); if (w.act === 'point' || w.act === 'wave') w.act = 'none'; } return; }
    if (w.state === 'talk') { w.eyes = 'mate'; return; }
    // Other things to look at: windows and signs, whoever comes along.
    if (w.gazeIn < 0) { w.gazeIn = r.range(3, 11); if (w.state === 'walk' && !crossing && r.chance(0.45)) { const s = r.range(3, 7), k = Math.max(1, w.path.hi + 1.2); w.eyes = 'spot'; w.spot = { x: w.x - Math.sin(w.yaw) * s + w.path.nx * k, y: r.range(1, 3.6), z: w.z - Math.cos(w.yaw) * s + w.path.nz * k }; w.turn = 0.35; w.gazeIn = r.range(1.2, 2.8); } else if (w.eyes === 'spot' && w.state === 'walk') w.eyes = null; }
  }
  private answer(w: Walker, car: Obstacle, d: number, crossing: boolean) {
    const { r } = this, phones = this.all.reduce((n, v) => n + (v.act === 'photo' || v.act === 'video' ? 1 : 0), 0), free = phones < MOST_PHONES && this.shotIn < 0 && w.id !== this.lastShot, what = reactTo(r, w.keen, d, car.speed, free, crossing);
    w.react = what; w.eyes = 'car'; w.turn = 0.15; w.joy = 0;
    if (what === 'none') { w.watching = 0.35; return; } if (what === 'glance') { w.watching = r.range(1, 2.6); w.turn = r.range(0.05, 0.4); return; }
    w.joy = r.range(0.35, 1); w.turn = 1; w.watching = r.range(4, 9); if (what === 'stare') { if (!crossing && w.state === 'walk' && r.chance(0.3 + 0.3 * w.keen)) { w.state = 'stop'; w.left = r.range(2.5, 6); } return; }
    this.start(w, what); w.watching = w.actLeft + 0.6; if (w.state === 'walk' || w.state === 'window') { w.state = 'stop'; w.left = w.actLeft + r.range(0.2, 1.2); }
    if (what === 'photo' || what === 'video') { this.lastShot = w.id; this.shotIn = r.range(2.5, 6.5); }
    // The mate looks where the finger points.
    if (w.mate && w.mate.watching <= 0) { w.mate.react = 'stare'; w.mate.delay = 0.5; w.mate.eyes = 'car'; w.mate.watching = r.range(3, 6); w.mate.turn = 0.9; w.mate.joy = r.range(0.4, 1); }
  }

  // ---- out of the way ----

  /** Watches out for the car: who stands where it will be gets out of there, who would walk into it waits. */
  private mind(w: Walker, q: Sense) {
    const { danger } = this, { car } = q; w.pause -= q.dt; w.round -= q.dt;
    if (!danger.meets(w.x, w.z, 0, 0, w.dash > 0 ? 0.35 : 0)) {
      if (w.dash > 0) this.calmDown(w);
      else if (w.state === 'walk' && danger.meets(w.x, w.z, w.vx, w.vz) && danger.fast > CALM && (!w.path.zebra || danger.fast > 2 * CALM)) w.pause = 0.25;
      return;
    }
    // Already on their way out of it, as on a zebra.
    if (w.dash <= 0 && Math.hypot(w.vx, w.vz) > 0.5 && !danger.meets(w.x, w.z, w.vx, w.vz, 0.1)) return;
    const fast = danger.fast; danger.gather(w, car, this.cars); danger.way(w, w, car, this.all); const { to } = danger; if (fast > CALM || to.pace > 2.5) this.fright(w);
    if (w.air <= 0 && to.pace > LEAPS && w.dash < LEAPS) w.air = 1e-3; w.goX = to.x; w.goZ = to.z; w.dash = to.pace; w.astray = true;
  }
  /** They drop what they were doing and have eyes for the car only. */
  private fright(w: Walker) {
    if (w.dash <= 0 || w.state !== 'stop') w.frights++; const m = w.mate; if (m) { m.mate = null; w.mate = null; m.act = 'none'; m.state = 'stop'; m.left = this.r.range(1.5, 3); m.react = 'stare'; m.eyes = 'car'; m.turn = 0.9; m.joy = 0; m.watching = m.left + 0.4; }
    w.state = 'stop'; w.act = 'none'; w.react = 'stare'; w.eyes = 'car'; w.turn = 0.9; w.joy = 0; w.hurry = w.back = 0; w.left = this.r.range(1.2, 2.6); w.watching = w.left + 0.5;
  }
  /** Safe again. A talk goes on only when they still stand together. */
  private calmDown(w: Walker) { w.dash = 0; const m = w.mate; if (w.state === 'stop' && kerbAt(w.x, w.z).d > 0) { w.left = Math.min(w.left, 0.35); } if (m && Math.hypot(m.x - w.x, m.z - w.z) > 1.4) for (const v of [w, m]) { v.mate = null; v.state = 'walk'; v.eyes = null; v.act = 'none'; v.joy = 0; } }
  /** A few quick steps, or a leap. */
  private flee(w: Walker, dt: number) {
    const dx = w.goX - w.x, dz = w.goZ - w.z, l = Math.hypot(dx, dz) || 1e-6, v = Math.min(w.dash, Math.sqrt(28 * l)), ax = (dx / l) * v - w.vx, az = (dz / l) * v - w.vz, a = Math.hypot(ax, az), most = (w.dash > 2.5 ? PUSH : 8) * dt, k = a > most ? most / a : 1; w.vx += ax * k; w.vz += az * k; w.x += w.vx * dt; w.z += w.vz * dt; w.left -= dt;
    // In a hurry they turn to where they run; who only steps aside keeps looking where they looked.
    const aim = w.dash > 2.5 && l > 0.5 ? Math.atan2(-dx, -dz) : w.yaw; w.spin += clamp(clamp(turn(w.yaw, aim) * 6, -6, 6) - w.spin, -40 * dt, 40 * dt); w.yaw = turn(0, w.yaw + w.spin * dt);
  }

  /** Legs: where somebody goes this step. */
  private go(w: Walker, q: Sense) {
    const { r } = this, { dt, car } = q, p = w.path, from = other(p, w.to), dir = { x: (w.to.x - from.x) / p.long, z: (w.to.z - from.z) / p.long }, gone = (w.x - from.x) * dir.x + (w.z - from.z) * dir.z, lane = laneOf(p, w.pref);
    let wantX = 0, wantZ = 0, face: number | null = null, haste = 1.7; w.left -= dt; w.shopIn -= dt;
    if (w.state === 'stop' && w.left <= 0) w.state = 'walk'; if (w.state === 'window' && w.left <= 0) { w.state = 'walk'; w.eyes = w.watching > 0 ? 'car' : null; }
    if (w.state === 'talk') { if (!w.mate) w.state = 'walk'; else { face = Math.atan2(-(w.mate.x - w.x), -(w.mate.z - w.z)); if (w.left <= 0 && w.mate.left <= 0 && w.act !== 'photo' && w.act !== 'video') { const m = w.mate; for (const v of [w, m]) { v.mate = null; v.state = 'walk'; v.eyes = null; v.act = 'none'; v.joy = 0; v.pref = r(); } } } }
    if (w.watching > 0 && car && w.state !== 'walk' && w.turn > 0.6) face = Math.atan2(-(car.x - w.x), -(car.z - w.z));
    if (w.state === 'window' && w.watching <= 0) { face = Math.atan2(-p.nx, -p.nz) + (w.id % 2 ? 0.25 : -0.25); w.eyes = 'spot'; w.turn = 0.4; w.spot = { x: w.x + p.nx * 2 + dir.x * Math.sin(q.t * 0.4 + w.id), y: 1.2 + 0.2 * Math.sin(q.t * 0.3 + w.id), z: w.z + p.nz * 2 + dir.z * Math.sin(q.t * 0.4 + w.id) }; }

    const onRoad = !!p.zebra && kerbAt(w.x, w.z).d > -0.25;
    if (w.state === 'walk' || w.state === 'wait' || onRoad) {
      if (onRoad && w.state !== 'walk') { w.state = 'walk'; if (w.act !== 'none') w.act = 'none'; }
      let pace = w.pace; const c = p.zebra; w.hurry -= dt; w.back -= dt;
      if (c) {
        const left = p.long - gone;
        if (!onRoad && left > p.long / 2) {
          // At the kerb: go only when there is time to get over, and nothing is still coming.
          const go = mayCross(c, q.t, crossPace(c, pace)) && ![car, ...this.cars].some((o) => o && Math.abs(o.speed) > 1.2 && this.coming(o, c)), edge = kerbAt(w.x + dir.x * 0.75, w.z + dir.z * 0.75).d > -0.12; if (go) { w.state = 'walk'; if (w.left < -900) w.left = 0; } else if (edge) { w.state = 'wait'; if (w.watching <= 0 && w.gazeIn < 0.5) { w.eyes = 'road'; } pace = 0; face = w.watching > 0 && car && w.turn > 0.6 ? Math.atan2(-(car.x - w.x), -(car.z - w.z)) : Math.atan2(-dir.x, -dir.z); } if (w.state === 'wait' && !go) pace = 0;
        } else {
          w.state = 'walk'; pace = crossPace(c, pace); const need = left - MID; if (need > 0 && redFor(c, q.t) < need / pace + 0.4) pace = Math.min(2.3, Math.max(pace, 2.1));
          for (const o of car ? [car, ...this.cars] : this.cars) { if (Math.abs(o.speed) < 0.5 || Math.hypot(o.x - w.x, o.z - w.z) > 26) continue; const what = dodge(o, w.x, w.z, dir, gone - 0.6, left - 0.6); if (what === 'hurry') w.hurry = 0.35; else if (what === 'back') w.back = 0.45; if (what !== 'on') { w.eyes = 'road'; w.spot = { x: o.x, y: 1, z: o.z }; } }
          if (w.back > 0) { pace = -1.35; haste = 5; face = Math.atan2(-dir.x, -dir.z); } else if (w.hurry > 0) { pace = 2.5; haste = 5; }
        }
      } else if (w.shopIn < 0 && w.state === 'walk') {
        if (!p.shops || gone < 12 || gone > p.long - 12) w.shopIn = r.range(3, 12); else { w.pref += clamp(1 - w.pref, -dt * 0.5, dt * 0.5); if (on(p, w.x, w.z).off > p.hi - 0.22) { w.shopIn = r.range(50, 160); if (w.watching <= 0) { w.state = 'window'; w.left = r.range(5, 13); pace = 0; } } }
      }
      if (w.watching > 0 && w.turn > 0.6 && !c) pace *= 0.78;
      if (w.astray && !c && kerbAt(w.x, w.z).d > 0) pace = Math.max(pace, 1.7); if (w.pause > 0 && pace > 0) { pace = 0; haste = 6; }
      // Follow the way, round the corner without a sharp turn.
      const J = joint(w.to, p, w.next, w.pref), rest = (J.x - w.x) * dir.x + (J.z - w.z) * dir.z; let tx = 0, tz = 0; const n = other(w.next, w.to), e = { x: (n.x - w.to.x) / w.next.long, z: (n.z - w.to.z) / w.next.long };
      const ahead = (look: number) => { if (rest > look) { const s = gone + look; tx = from.x + dir.x * s + p.nx * lane; tz = from.z + dir.z * s + p.nz * lane; } else { const s = look - Math.max(0, rest); tx = J.x + e.x * s; tz = J.z + e.z * s; } }, block = pace > 0 ? this.block(w, q, !c) : null;
      // A car that stands on the pavement: round it, or back where no way leads round.
      if (block) { ahead(8); if (outOf(block, tx, tz, BODY + 0.1)) ahead(13); if (!through(w.x, w.z, tx, tz, block, BODY + 0.08)) ahead(1.9); else { w.astray = true; w.round = 0.3; if (this.danger.round(w.x, w.z, tx, tz, block)) { tx = this.danger.to.x; tz = this.danger.to.z; } else { pace = 0; if (!c) { w.to = from; w.next = this.choose(w, p, from); } } } } else ahead(1.9);
      if (pace < 0) { wantX = dir.x * pace; wantZ = dir.z * pace; } else { const l = Math.hypot(tx - w.x, tz - w.z) || 1; wantX = ((tx - w.x) / l) * pace; wantZ = ((tz - w.z) / l) * pace; }
      if (rest < 0.55 && pace >= 0 && w.to !== from) { w.path = w.next; w.to = n; w.next = this.choose(w, w.path, w.to); }
      if (pace > 0) { const a = avoid(w, { x: wantX, z: wantZ }, this.around(w)); wantX = wantX * a.slow + a.x; wantZ = wantZ * a.slow + a.z; const l = Math.hypot(wantX, wantZ), most = pace * 1.15; if (l > most) { wantX *= most / l; wantZ *= most / l; } }
    }
    // Weight: nobody starts, stops or turns at once. Only after a run they stop as quickly as they can.
    if (Math.hypot(w.vx, w.vz) > 2.7) haste = Math.max(haste, 12);
    const ax = wantX - w.vx, az = wantZ - w.vz, a = Math.hypot(ax, az), k = a > haste * dt ? (haste * dt) / a : 1; w.vx += ax * k; w.vz += az * k; const v = Math.hypot(w.vx, w.vz), aim = face ?? (v > 0.3 ? Math.atan2(-w.vx, -w.vz) : w.yaw), err = turn(w.yaw, aim), lazy = face !== null && Math.abs(err) < 0.3 && Math.abs(w.spin) < 0.05 ? 0 : clamp(err * 3.2, -2.1, 2.1); w.spin += clamp(lazy - w.spin, -9 * dt, 9 * dt); w.yaw = turn(0, w.yaw + w.spin * dt);
    w.x += w.vx * dt; w.z += w.vz * dt;
  }
  private around(w: Walker) { const n = this.near; n.length = 0; for (const o of this.all) if (o !== w && Math.abs(o.x - w.x) < 4 && Math.abs(o.z - w.z) < 4) n.push(o); return n; }
  /** A car that will be on that zebra within moments. */
  private coming(o: Obstacle, c: Crossing) { const k = Math.sign(o.speed), fx = -Math.sin(o.yaw) * k, fz = -Math.cos(o.yaw) * k, dx = c.x - o.x, dz = c.z - o.z, ahead = dx * fx + dz * fz, side = Math.abs(dx * -fz + dz * fx); return ahead > -o.halfL - 1 && ahead < Math.abs(o.speed) * 2.4 + o.halfL + 2 && side < 11; }

  /** A car that stands near somebody and may be in their way. Parked ones at the kerb never are. */
  private block(w: Walker, q: Sense, all: boolean): Obstacle | null { const close = (o: Obstacle) => Math.abs(o.speed) < 1.2 && Math.abs(o.x - w.x) < 7 && Math.abs(o.z - w.z) < 7; if (q.car && close(q.car)) return q.car; if (all) for (const o of this.cars) if (close(o) && kerbAt(o.x, o.z).d < 0.8) return o; return null; }

  /** Nobody stands in anybody, in a car or in a wall, whatever they had in mind. */
  private part(q: Sense) {
    const { dt, car } = q, { all, danger, cars: vehicles } = this;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), room = 0.58; if (d >= room || d < 1e-6) continue; const k = Math.min((room - d) * 0.5, 0.9 * dt), fixed = (w: Walker) => w.state === 'talk' || w.state === 'window' || w.act === 'photo' || w.act === 'video', ka = fixed(a) && !fixed(b) ? 0.1 : 1, kb = fixed(b) && !fixed(a) ? 0.1 : 1; this.shove(a, (-dx / d) * k * ka, (-dz / d) * k * ka, dt); this.shove(b, (dx / d) * k * kb, (dz / d) * k * kb, dt); }
    for (const w of all) {
      const at = on(w.path, w.x, w.z), l = w.path.zebra ? 0 : 0.02, off = clamp(at.off, w.path.lo - l, w.path.hi + l); if (w.astray && w.dash <= 0 && w.round <= 0 && w.state === 'walk' && Math.abs(off - at.off) < 0.05) w.astray = false; if (off !== at.off && !w.astray) { const k = clamp(off - at.off, -1.6 * dt, 1.6 * dt); w.x += w.path.nx * k; w.z += w.path.nz * k; }
      const road = kerbAt(w.x, w.z).d; w.out = road > -1.5; if (road > -1.2) for (const o of vehicles) { if (Math.abs(o.x - w.x) > 7 || Math.abs(o.z - w.z) > 7) continue; const e = outOf(o, w.x, w.z, BODY + 0.1); if (e) { const l1 = Math.hypot(e.x, e.z), k = Math.min(1, (3.2 * dt) / l1); w.x += e.x * k; w.z += e.z * k; w.vx += (e.x / l1) * dt * 6; w.vz += (e.z / l1) * dt * 6; } }
      w.x = clamp(w.x, BOUNDS.x0 - PAVE_AV + 0.4, BOUNDS.x1 + 12); w.z = clamp(w.z, BOUNDS.z0 - PAVE_ST + 0.4, BOUNDS.z1 + PAVE_ST - 0.4);
      // The last word: in no car and in no house. Who had to be pulled out of the way goes on in that direction.
      danger.gather(w, car, vehicles); const x = w.x, z = w.z, m = danger.free(w, all, car, dt);
      if (m > 0) { const nx = (w.x - x) / m, nz = (w.z - z) / m, v = w.vx * nx + w.vz * nz, to = Math.min(m / dt, DASH); if (v < to) { w.vx += nx * (to - v); w.vz += nz * (to - v); } if (to > 1.5 && car && Math.abs(car.speed) > 1) { this.fright(w); w.astray = true; } }
      if (w.air > 0) { w.air += dt / LEAP; if (w.air >= 1) w.air = 0; }
    }
  }
  private shove(w: Walker, x: number, z: number, dt: number) { w.x += x; w.z += z; void dt; }
}

