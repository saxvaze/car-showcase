import { AVENUES, BLOCKS, LANES, SPOTS, STREETS, WAY, lightsAt, type Lane } from '../city/plan';
import { clamp, lerp, rng, smooth, turn as angle } from '../core/math';
import type { Obstacle } from '../core/types';
import { apart, boxKerb, kerb, pointBox, type Box } from '../drive/shape';
import { Crash, PARKED, ROLLING, body, thing, type Body, type Thing } from './knock';
import { TURNS, TURNS_FROM, beside, type Point, type Turn } from './network';

/**
 * Who else is on the road, without any graphics. Every car follows a line: a lane, a bend over the crossing, the next lane.
 * Its front wheels are on the line and the back ones trail behind, which is all it takes to turn like a car.
 * A car that has been hit leaves its line (`knock.ts` moves it then), gets over it and drives back to a line: see "after a blow".
 */
export interface Kind { id: string; halfW: number; halfL: number; wheelbase: number; weight: number; parks: boolean }
/** The player's car as the others see it: its footprint and where its wheels point. */
export interface Player extends Obstacle { steer: number; wheelbase: number; /** Sideways speed in a slide, m/s, + is left. */ drift?: number }

/** Why a car is not moving, for tests and for the bench. */
export type Why = '' | 'car' | 'light' | 'player' | 'person' | 'crossing' | 'stop' | 'wreck';
/** After a blow: sliding, getting over it with both indicators on, driving back to a line. */
export type Daze = '' | 'slide' | 'wait' | 'home';
/** A place at the kerb where a cab may pull over: lane, metres along it, how far out of the lane. */
export interface Bay { lane: Lane; s: number; off: number }

export interface Car {
  id: number; kind: Kind; seed: number; cab: boolean; body: Body; thing: Thing;
  lane: Lane; turn: Turn; onTurn: boolean; /** Metres of the front axle along the lane or the turn. */ s: number; v: number; odo: number;
  /** Metres right of the line, and how that is changing: from, to, from which metre, over how many. */
  off: number; off0: number; off1: number; offAt: number; offLen: number;
  x: number; z: number; yaw: number; rx: number; rz: number; steer: number; spin: number;
  brake: boolean; left: boolean; right: boolean;
  mood: number; hold: boolean; idle: number; /** Seconds since it last rolled, whatever the reason. */ wait: number; bored: number; why: Why; over: boolean; /** Until where on its lane it needs the other side of the road. */ overTo: number; dodge: boolean;
  bay: Bay | null; stand: number; retry: number; a: number; far: number; /** Metres it still wants to back up, and how fast it does. */ back: number; backV: number;
  daze: Daze; /** Seconds until it tries to drive on. */ rest: number; /** Metres to back up before it drives back to its line. */ rear: number;
  /** How far its front axle is from its line. Fades with the metres it drives, so that nothing that stands ever slides. */ ox: number; oz: number; /** Who stands in its way, if somebody does. */ block: Obstacle | null;
}

const ACC = 1.35, DEC = 2, HEAD = 1.35, LINE = 0.45, LAT = (l: Lane) => (l.way === 'n' || l.way === 's' ? AVENUES[l.from.col] : STREETS[l.from.row]).lanes[l.index];
const lat = LANES.map(LAT), axis = (l: Lane) => (l.way === 'n' || l.way === 's' ? 'av' as const : 'st' as const), sameRoad = (a: Lane, b: Lane) => a.from === b.from && a.way === b.way, facing = (a: Lane, b: Lane) => a.from === b.to && a.to === b.from;
/** What stands at the kerb when nobody says so more exactly. */
const stand = (): Body[] => SPOTS.filter((s) => s.taken).map((s) => body(s.x, s.z, s.yaw, 1, 2.6)), parked = stand();
/** Metres within which half of what is left of the way to the line is gone; speed on the way back; how far round a car may have turned and still find back; hardest lock. */
const FADE = 4, HOME = 3, ROUND = 1.75, LOCK = 0.6;

/** Stretches of free kerb long enough to swing in and out of. */
export const BAYS: Bay[] = LANES.flatMap((lane) => {
  const road = lane.way === 'n' || lane.way === 's' ? AVENUES[lane.from.col] : STREETS[lane.from.row]; if (lane.index !== road.lanes.length - 1) return [];
  const off = road.half - 1.32 - lat[lane.id], w = WAY[lane.way], out: Bay[] = [];
  const taken = parked.map((p) => ({ s: (p.x - lane.x0) * w.x + (p.z - lane.z0) * w.z, o: -(p.x - lane.x0) * w.z + (p.z - lane.z0) * w.x })).filter((p) => p.o > 0 && p.o < 5 && p.s > -20 && p.s < lane.length + 20);
  for (let s = 22; s < lane.length - 24; s += 6) if (!taken.some((p) => p.s > s - 14 && p.s < s + 15)) out.push({ lane, s, off });
  return out;
});

const SOLID = BLOCKS.filter((b) => b.kind === 'lots').map((b) => ({ x0: b.inner.x0 + 0.5, x1: b.inner.x1 - 0.5, z0: b.inner.z0 + 0.5, z1: b.inner.z1 - 0.5 }));
/** Whether houses stand between two points. */
export function hidden(ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax, dz = bz - az;
  for (const r of SOLID) {
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-6) { if (ax < r.x0 || ax > r.x1) continue; } else { const a = (r.x0 - ax) / dx, b = (r.x1 - ax) / dx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (Math.abs(dz) < 1e-6) { if (az < r.z0 || az > r.z1) continue; } else { const a = (r.z0 - az) / dz, b = (r.z1 - az) / dz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (t1 > t0 + 1e-6) return true;
  }
  return false;
}

const p: Point = { x: 0, z: 0, dx: 0, dz: 0 }, probe: Box = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 }, ghost: Box = { ...probe }, q2: Point = { ...p };
/** A car on its way home, tried out in the mind: front axle, yaw, metres along its line. */
const w0 = { x: 0, z: 0, yaw: 0, s: 0, steer: 0 };

export class Traffic {
  readonly cars: Car[] = [];
  private r; private t = 0; private born = false; private moved = 0; private focus = { x: 0, z: 0 }; private folk: Obstacle[] = []; private him: Player | null = null; private gap = 0;
  /** Those that stood at the kerb, with what happened to them; what is in the way off its line now; who has been pushed from his place. */
  readonly parked: Thing[]; private odd: Body[] = []; private crash: Crash; private homes: { x: number; z: number; yaw: number }[]; private tidied = 0;
  constructor(readonly kinds: Kind[], readonly count = 14, seed = 59, readonly still: Body[] = stand()) {
    this.r = rng(seed); const total = kinds.reduce((s, k) => s + k.weight, 0), cabs = kinds.filter((k) => /cab|taxi/i.test(k.id));
    for (let i = 0; i < count; i++) {
      let x = this.r() * total, kind = kinds[0]; for (const k of kinds) { if ((x -= k.weight) <= 0) { kind = k; break; } } if (i < 3 && cabs.length) kind = this.r.pick(cabs);
      const lane = LANES[0], b = body(0, 0, 0, kind.halfW, kind.halfL, kind.wheelbase); this.cars.push({ id: i, kind, seed: this.r.int(1, 1e9), cab: cabs.includes(kind), body: b, thing: thing(b, ROLLING), lane, turn: TURNS_FROM[0][0], onTurn: false, s: 0, v: 0, odo: 0, off: 0, off0: 0, off1: 0, offAt: 0, offLen: 1, x: 0, z: 0, yaw: 0, rx: 0, rz: 0, steer: 0, spin: 0, brake: false, left: false, right: false, mood: this.r.range(0.84, 1.12), hold: false, idle: 0, wait: 0, bored: 0, why: '', over: false, overTo: 0, dodge: false, bay: null, stand: 0, retry: 0, a: 0, far: 0, back: 0, backV: 0, daze: '', rest: 0, rear: 0, ox: 0, oz: 0, block: null });
    }
    this.parked = still.map((b) => thing(b, PARKED)); this.homes = still.map(({ x, z, yaw }) => ({ x, z, yaw })); this.crash = new Crash([...this.cars.map((c) => c.thing), ...this.parked]);
  }

  step(dt: number, t: number, focus: { x: number; z: number }, eye: { x: number; z: number }, player: Player | null, walkers: Obstacle[]) {
    this.t = t; this.focus = focus; if (!this.born) { this.born = true; for (const c of this.cars) this.settle(c, focus, null); }
    this.folk = walkers; this.him = player; if (dt > 0) { this.crash.wake(); this.dazed(0); }
    const n = Math.max(1, Math.ceil(dt / (1 / 30) - 0.01)), h = dt / n;
    for (let i = 0; i < n && h > 0; i++) { for (const c of this.cars) this.think(c, h, focus, player, walkers); for (const c of this.cars) this.go(c, h); this.crash.step(h, player); this.dazed(h); }
    // Whoever is far away and behind houses comes back where he will be met soon, and so does whoever is stuck there. One at a time.
    this.moved -= dt; if (this.moved <= 0) { let worst: Car | null = null; for (const c of this.cars) { c.far = Math.hypot(c.x - focus.x, c.z - focus.z); if (c.wait > (c.daze === 'wait' ? 14 : 45) && c.stand === 0) c.far += 1000; if ((c.far > 1000 || (c.far > 150 && (c.daze === 'wait' || (!c.onTurn && !c.hold)))) && (!worst || c.far > worst.far) && this.unseen(c.x, c.z, c.yaw, eye)) worst = c; } if (worst && this.settle(worst, focus, eye)) this.moved = 0.8; else this.moved = 0.25; }
    if ((this.tidied -= dt) <= 0) { this.tidied = 1; this.tidy(eye); }
  }
  /** Shoved cars go back to their kerb as soon as nobody sees it, or they would stand in the road for good. Without an eye, behind a cut, all of them at once. */
  tidy(eye: { x: number; z: number } | null) {
    for (let i = 0; i < this.parked.length; i++) {
      const t = this.parked[i], b = t.body, o = this.homes[i]; if (!t.away || (eye && (t.free || Math.hypot(b.x - this.focus.x, b.z - this.focus.z) < 60 || !this.unseen(b.x, b.z, b.yaw, eye) || !this.unseen(o.x, o.z, o.yaw, eye)))) continue;
      probe.x = o.x; probe.z = o.z; probe.yaw = o.yaw; probe.halfW = b.halfW; probe.halfL = b.halfL; if (!this.empty(t)) continue;
      b.x = o.x; b.z = o.z; b.yaw = o.yaw; b.knock.x = b.knock.z = b.knock.spin = 0; t.free = t.tight = t.away = false; t.moved = true;
    }
  }
  /** Nobody else where `probe` is. */
  private empty(me: Thing): boolean {
    if (this.him && apart(probe, this.him) < 0.3) return false; for (const c of this.cars) if (Math.abs(c.x - probe.x) + Math.abs(c.z - probe.z) < 10 && apart(probe, c.body) < 0.3) return false;
    for (const o of this.parked) if (o !== me && Math.abs(o.body.x - probe.x) + Math.abs(o.body.z - probe.z) < 10 && apart(probe, o.body) < 0.1) return false; return true;
  }
  private unseen(x: number, z: number, yaw: number, eye: { x: number; z: number }) { const dx = Math.sin(yaw) * 4, dz = Math.cos(yaw) * 4; return hidden(eye.x, eye.z, x, z) && hidden(eye.x, eye.z, x + dx, z + dz) && hidden(eye.x, eye.z, x - dx, z - dz); }

  /** Puts a car on a free piece of lane near the focus, out of sight of `eye`. */
  private settle(c: Car, focus: { x: number; z: number }, eye: { x: number; z: number } | null): boolean {
    const { r } = this;
    for (let i = 0; i < 60; i++) {
      const lane = r.pick(LANES), s = r.range(8, lane.length - 18), w = WAY[lane.way], x = lane.x0 + w.x * s, z = lane.z0 + w.z * s, d = Math.hypot(x - focus.x, z - focus.z), near = eye ? 45 + (this.him ? Math.abs(this.him.speed) : 0) * 0.8 : 16;
      if (d < near || d > (i < 40 ? 190 : 280)) continue; // near, but never next to the player
      if ((focus.x - x) * w.x + (focus.z - z) * w.z < -20 && i < 30) continue; // rather coming than leaving
      if (eye && !this.unseen(x, z, w.yaw, eye)) continue;
      if (this.cars.some((o) => o !== c && (Math.hypot(o.x - x, o.z - z) < 17 || (o.over && facing(o.lane, lane)))) || this.odd.some((o) => Math.hypot(o.x - x, o.z - z) < 10)) continue;
      const k = c.body.knock; k.x = k.z = k.spin = 0; c.thing.free = c.thing.tight = false;
      Object.assign(c, { lane, onTurn: false, s, v: eye ? 6 : r.range(3, 7), off: 0, off0: 0, off1: 0, hold: false, idle: 0, wait: 0, bored: 0, over: false, dodge: false, bay: null, stand: 0, retry: 0, yaw: w.yaw, steer: 0, a: 0, back: 0, backV: 0, daze: '', rear: 0, ox: 0, oz: 0, block: null });
      this.choose(c, focus); this.at(c, 0, p); c.rx = p.x - p.dx * c.kind.wheelbase; c.rz = p.z - p.dz * c.kind.wheelbase; this.pose(c, 0); return true;
    }
    return false;
  }

  /** Picks the way over the next crossing: mostly straight on, and rather towards the player than away. */
  private choose(c: Car, focus: { x: number; z: number }, not?: (t: Turn) => boolean) {
    const list = TURNS_FROM[c.lane.id]; let sum = 0, best = Infinity; const far = (t: Turn) => Math.hypot((t.to.x0 + t.to.x1) / 2 - focus.x, (t.to.z0 + t.to.z1) / 2 - focus.z);
    for (const t of list) best = Math.min(best, far(t));
    const full = (t: Turn) => { let n = 0; for (const o of this.cars) if (o !== c && (o.onTurn ? o.turn.to : o.lane) === t.to) n++; return n; }, weigh = (t: Turn) => (not?.(t) ? 0 : ((t.kind === 'straight' ? 3 : 1.3) * Math.exp(-(far(t) - best) / 55)) / (1 + full(t)) ** 1.6); for (const t of list) sum += weigh(t); if (!sum) return;
    let x = this.r() * sum; for (const t of list) { x -= weigh(t); if (x <= 0) { c.turn = t; break; } }
    if (!not && c.cab && !c.bay && this.r.chance(0.3)) { const b = BAYS.filter((y) => y.lane === c.lane && y.s > c.s + 24); if (b.length) { const bay = this.r.pick(b); if (!this.cars.some((o) => o !== c && o.bay?.lane === c.lane)) c.bay = bay; } }
  }

  /** The line a car follows, `ds` metres ahead of its front axle. */
  private at(c: Car, ds: number, out: Point): Point {
    let s = c.s + ds, l = c.lane; const w = WAY[l.way];
    if (!c.onTurn && s <= l.length) { out.x = l.x0 + w.x * s; out.z = l.z0 + w.z * s; out.dx = w.x; out.dz = w.z; }
    else { if (!c.onTurn) s -= l.length; if (s <= c.turn.curve.length) c.turn.curve.at(s, out); else { s -= c.turn.curve.length; l = c.turn.to; const q = WAY[l.way]; out.x = l.x0 + q.x * s; out.z = l.z0 + q.z * s; out.dx = q.x; out.dz = q.z; } }
    const o = this.offAt(c, c.odo + ds); if (o) { out.x -= out.dz * o; out.z += out.dx * o; } return out;
  }
  private offAt(c: Car, odo: number) { return c.off0 === c.off1 ? c.off1 : lerp(c.off0, c.off1, smooth(0, 1, (odo - c.offAt) / c.offLen)); }
  private shift(c: Car, to: number, len: number) { c.off0 = this.offAt(c, c.odo); c.off1 = to; c.offAt = c.odo; c.offLen = len; }
  private nose(c: Car) { return c.kind.halfL - c.kind.wheelbase / 2; }
  private tail(c: Car) { return c.kind.halfL + c.kind.wheelbase / 2; }

  // ---- deciding ----

  private think(c: Car, dt: number, focus: { x: number; z: number }, player: Player | null, walkers: Obstacle[]) {
    if (c.daze === 'slide' || c.daze === 'wait') { this.sit(c, dt); return; }
    const { lane, turn } = c, nose = this.nose(c), street = axis(c.onTurn ? turn.to : lane) === 'st', bendV = turn.kind === 'straight' ? 99 : Math.sqrt(2.1 * turn.radius); let want = (street ? 7.6 : 9.8) * c.mood, a = 0, why: Why = '';
    if (c.onTurn) want = Math.min(want, bendV); else want = Math.min(want, Math.sqrt(bendV * bendV + 3 * Math.max(0, lane.length - c.s)));
    if (c.dodge || c.off0 !== c.off1) want = Math.min(want, 5.5); if (c.daze) want = Math.min(want, HOME);
    a = ACC * (1 - (c.v / Math.max(want, 0.5)) ** 4);
    // One rule for everything ahead: keep a gap that grows with the speed and with how fast it closes.
    const heed = (gap: number, lead: number, stop: number, head: number, who: Why) => { const g = Math.max(gap, 0.05), s = stop + Math.max(0, c.v * head + (c.v * (c.v - lead)) / (2 * Math.sqrt(ACC * DEC))), x = ACC * (1 - (c.v / Math.max(want, 0.5)) ** 4 - (s / g) ** 2); if (x < a) { a = x; if (gap < stop + 1.2 || x < -0.5) why = who; } };

    let slow = Infinity;
    for (const o of this.cars) { if (o === c) continue; const g = this.gapTo(c, o); if (g < 70) { heed(g, o.over && facing(lane, o.lane) ? 0 : o.v, 2.2, HEAD, 'car'); if (g < 14) slow = Math.min(slow, o.v); } }

    // The crossing.
    if (!c.onTurn) {
      const line = lane.length - LINE - c.s - nose;
      if (line > 0.02 - LINE) {
        const light = lightsAt(lane.to, this.t)[axis(lane)], brakes = (c.v * c.v) / 6;
        if (c.hold && light !== 'green' && line > (light === 'red' ? brakes * 0.6 - LINE : brakes + 0.3)) c.hold = false;
        const near = line < (c.v * c.v) / 3 + 9;
        if (!c.hold && near && light === 'green') { if (this.free(c, player)) c.hold = true; else heed(line, 0, 0.3, 0.6, 'crossing'); }
        else if (!c.hold && (light === 'red' || light === 'amber') && near) heed(line, 0, 0.3, 0.6, 'light');
      }
    }

    // Pulling over: a cab stops at the kerb, waits, and merges again.
    if (c.bay) {
      const b = c.bay, d = b.s - c.s;
      if (c.stand >= 0 && c.off1 !== b.off && d < 13 && d > 9 && !c.onTurn) { if (this.clear(c, b.off, 12, 14, player)) this.shift(c, b.off, d); else c.bay = null; }
      if (c.bay && c.stand >= 0) { if (c.off1 === b.off) heed(Math.max(0.02, d), 0, 0.15, 0.5, 'stop'); else if (d < 9) c.bay = null; if (c.off1 === b.off && c.v < 0.12 && d < 0.6) { c.stand += dt; if (c.stand > 9 + (c.seed % 14)) c.stand = -1; } }
      else if (c.bay) { a = Math.min(a, 0); why = 'stop'; if ((c.retry -= dt) <= 0) { c.retry = 0.7; if (this.beside(c, lane, 0, player) && this.clear(c, 0, 12, 18, player)) { this.shift(c, 0, 12); c.bay = null; c.stand = 0; a = 0.8; } } }
    }

    // What has been pushed out of its place, and then the player himself. Only what stands nearest may be driven round.
    const look = clamp(c.v * 2.8 + 9, 12, 38); let first = look; c.block = null;
    for (const q of this.odd) { if (q === c.body) continue; const g = this.playerGap(c, q, look, c.idle > 7 ? 0.1 : 0.25); if (g >= look) continue; heed(g, 0, 2.6, 1.2, 'wreck'); if (g < 16) slow = 0; if (g < first) { first = g; c.block = q; } }
    if (player) {
      const g = this.playerGap(c, player, look, c.idle > 7 ? 0.1 : 0.38); if (g < first) c.block = player;
      if (g < look) { const along = -(Math.sin(player.yaw) * Math.sin(c.yaw) + Math.cos(player.yaw) * Math.cos(c.yaw)) * -1, mine = along > 0.7; heed(g, Math.max(0, player.speed * along), mine ? 5 : 2.6, mine ? 1.7 : 1.2, 'player'); if (g < 16) slow = Math.min(slow, Math.max(0, player.speed * along)); if (g < 0.35) a = Math.min(a, -6); }
      // He drives off beside us while we are on the wrong side of the road: let him go and tuck in behind.
      if (c.over && player.speed > 1.2 && along(c, player) > -this.tail(c) && Math.hypot(player.x - c.x, player.z - c.z) < 30) { a = Math.min(a, (player.speed * 0.5 - c.v) * 1.5); }
    }
    const g = this.personGap(c, walkers); if (g < 40) heed(g, 0, 1.7, 0.7, 'person');
    if (c.daze) { const d = this.homeGap(c); if (d < 20) heed(d, 0, 0.5, 0.8, 'wreck'); }

    const waits = (why as Why) === 'light' || (why as Why) === 'stop'; c.a = Math.max(a, -8); c.why = why; c.idle = c.v < 0.15 && c.stand === 0 && !waits ? c.idle + dt : c.v > 1 ? 0 : c.idle; c.wait = c.v < 0.3 ? c.wait + dt : c.v > 1 ? 0 : c.wait; c.bored = slow < want * 0.55 && !waits ? c.bored + dt : Math.max(0, c.bored - dt * 2);
    if (c.bay && c.stand === 0 && c.idle > 5) c.bay = null;
    if (c.daze) { if (c.idle > 6) { c.daze = 'wait'; c.rest = 0.5; } } else if ((c.retry -= dt) <= 0 && !c.bay && !c.back) { c.retry = 0.6; this.stir(c, player, focus); }

    const until = c.onTurn ? 0 : lane.length - c.s, tell = turn.kind !== 'straight' && (c.onTurn || until < 38);
    c.left = c.off1 < c.off0 - 0.5 || (c.stand < 0) || (tell && turn.kind === 'left'); c.right = c.off1 > c.off0 + 0.5 || (c.bay !== null && c.stand >= 0 && c.bay.s - c.s < 30) || (tell && turn.kind === 'right'); if (c.left && c.right) { if (c.off1 !== c.off0) { if (c.off1 < c.off0) c.right = false; else c.left = false; } else c.left = false; }
    if (c.daze) { c.left = c.steer > 0.1; c.right = c.steer < -0.1; }
    c.brake = c.brake ? c.a < -0.12 || c.v < 0.05 : c.a < -0.75 || (c.v < 0.05 && c.a < 0.1);
  }

  /** Room to a car ahead on my line, Infinity when it is not on it. One that has left its line counts as a thing in the way instead (`odd`). */
  private gapTo(c: Car, o: Car): number {
    if (o.daze) return Infinity;
    const nose = this.nose(c), tail = this.tail(o), wide = c.kind.halfW + o.kind.halfW + 0.3;
    const clash = (base: number) => { const a0 = Math.min(c.off, c.off1), a1 = Math.max(c.off, c.off1), b0 = base + Math.min(o.off, o.off1), b1 = base + Math.max(o.off, o.off1); return a0 - wide < b1 && b0 < a1 + wide; };
    if (!c.onTurn) {
      if (!o.onTurn && sameRoad(o.lane, c.lane)) return o.s > c.s && clash(lat[o.lane.id] - lat[c.lane.id]) ? o.s - tail - c.s - nose : Infinity;
      if (o.onTurn && o.turn.from === c.lane && (o.turn === c.turn || o.s - tail < 11)) return c.lane.length - c.s + o.s - tail - nose;
      if (!o.onTurn && o.lane === c.turn.to && clash(0)) return c.lane.length - c.s + c.turn.curve.length + o.s - tail - nose;
      // Somebody comes towards us on our side of the road.
      if (o.over && !o.onTurn && facing(o.lane, c.lane)) { const d = c.lane.length - o.overTo - c.s - nose; return d > -1 ? Math.max(0.05, d) : Infinity; }
      return Infinity;
    }
    if (o.onTurn && o.turn.from === c.turn.from && o.s > c.s && (o.turn === c.turn || o.s - tail < 11)) return o.s - tail - c.s - nose;
    if (!o.onTurn && o.lane === c.turn.to && clash(0)) return c.turn.curve.length - c.s + o.s - tail - nose;
    return Infinity;
  }

  /** May this car drive onto the crossing now? */
  private free(c: Car, player: Player | null): boolean {
    const t = c.turn, out = t.to; let room = Infinity;
    for (const o of this.cars) {
      if (o === c || o.daze) continue;
      if (o.onTurn || o.hold) { const until = t.foes.get(o.turn.id); if (until !== undefined && !(o.onTurn && o.s - this.tail(o) > until)) return false; }
      // Never stop on the crossing: there must be room behind the last car over there.
      if (!o.onTurn && o.lane === out && Math.abs(o.off) < 2) room = Math.min(room, o.s - this.tail(o) + Math.min(o.v, 4) * 2.2);
    }
    for (const o of this.cars) if (o !== c && !o.daze && (o.onTurn || o.hold) && o.turn.to === out) room -= o.kind.halfL * 2 + 2.4;
    if (room < c.kind.halfL * 2 + 2.6) return false;
    // Turning left waits for whoever comes the other way.
    if (t.kind === 'left') for (const o of this.cars) {
      if (o === c || o.daze || o.onTurn || o.lane.to !== t.node || !facing2(o.lane, c.lane) || !t.foes.has(o.turn.id) || o.idle > 5) continue;
      const d = o.lane.length - o.s - this.nose(o); if (d / Math.max(o.v, 1.6) < 4.8 && !(o.bay && o.stand !== 0)) return false;
    }
    return !this.shut(t, c) && (!player || !this.claimed(t, player, c.idle > 14));
  }
  /** Does something that was pushed there stand in this way over the crossing? */
  private shut(t: Turn, c: Car): boolean {
    for (const q of this.odd) {
      if (q === c.body || Math.abs(q.x - t.node.x) > 24 || Math.abs(q.z - t.node.z) > 24) continue; ghost.x = q.x; ghost.z = q.z; ghost.yaw = q.yaw; ghost.halfW = q.halfW + c.kind.halfW + 0.1; ghost.halfL = q.halfL + c.kind.halfW + 0.1;
      for (let i = 0; i < t.curve.n; i++) if (pointBox(t.curve.xs[i], t.curve.zs[i], ghost) < 0) return true;
    }
    return false;
  }

  /** Is the player on this way over the crossing, or about to be? */
  private claimed(t: Turn, q: Player, patient: boolean): boolean {
    const near = Math.max(48, 20 + Math.abs(q.speed) * 3); if (Math.abs(q.x - t.node.x) > near || Math.abs(q.z - t.node.z) > near) return false;
    const ahead = patient || Math.abs(q.speed) < 0.6 ? 0 : 3;
    for (let u = 0; u <= ahead; u += 0.6) { arc(q, u, ghost); ghost.halfW += 1.35; ghost.halfL += 0.8; for (let i = 0; i < t.curve.n; i += 2) if (pointBox(t.curve.xs[i], t.curve.zs[i], ghost) < 0) return true; }
    // Waiting at a green light opposite: he goes first.
    if (!patient && t.kind === 'left' && Math.abs(q.speed) < 0.6) { const w = WAY[t.from.way], d = (q.x - t.node.x) * w.x + (q.z - t.node.z) * w.z, face = -Math.sin(q.yaw) * w.x - Math.cos(q.yaw) * w.z; if (face < -0.8 && d > 10 && d < 26 && Math.abs((q.x - t.node.x) * w.z - (q.z - t.node.z) * w.x) < 9) return true; }
    return false;
  }

  /** Metres until the front bumper would reach the player, walking along the line. */
  private playerGap(c: Car, q: Player, look: number, pad: number): number {
    const dx = q.x - c.x, dz = q.z - c.z, reach = look + 9 + Math.abs(q.speed) * 2.2; if (dx * dx + dz * dz > reach * reach) return Infinity;
    const nose = this.nose(c); probe.halfW = c.kind.halfW + pad; probe.halfL = 0.7; const cross = Math.abs(Math.sin(q.yaw - c.yaw)) > 0.45 || Math.cos(q.yaw - c.yaw) < 0;
    for (let s = 0; s < look; s += 1.2) {
      this.at(c, s + nose - 0.6, p); probe.x = p.x; probe.z = p.z; probe.yaw = Math.atan2(-p.dx, -p.dz); if (apart(probe, q) < 0) return s;
      // Will he be there when I am?
      if (cross && Math.abs(q.speed) > 0.7) { const mine = s / Math.max(c.v, 2.5); for (let u = 0.6; u <= 2.4; u += 0.6) if (Math.abs(u - mine) < 1) { arc(q, u, ghost); if (apart(probe, ghost) < 0) return Math.max(0.3, s - 1); } }
    }
    return Infinity;
  }

  /** The same for people. Those on the pavement are nobody's business in a lane, whichever way they run; only who turns looks out for somebody about to step off. */
  private personGap(c: Car, walkers: Obstacle[]): number {
    const look = clamp(c.v * 2.4 + 6, 7, 26), nose = this.nose(c), reach = look + 6, cut = c.onTurn && c.turn.kind !== 'straight' ? 0.4 * (1 - smooth(2, 5, c.idle)) : 0; let best = Infinity; // the tail cuts the corner
    for (const w of walkers) {
      const dx = w.x - c.x, dz = w.z - c.z; if (dx * dx + dz * dz > reach * reach || -dx * Math.sin(c.yaw) - dz * Math.cos(c.yaw) < -1) continue;
      const road = kerb(w.x, w.z); if (road < 0 && (road < -1.5 || (!c.onTurn && !c.hold))) continue;
      // Two who wait for each other wait for ever: past somebody who stands still it squeezes by after a while.
      const wide = c.kind.halfW + w.halfW + cut + (w.speed < 0.3 ? lerp(0.55, 0.2, smooth(2, 5, c.idle)) : 0.55), vx = -Math.sin(w.yaw) * w.speed, vz = -Math.cos(w.yaw) * w.speed;
      for (let s = 0; s < Math.min(look, best); s += 0.9) { this.at(c, s + nose, p); const lx = w.x - p.x, lz = w.z - p.z; let near = lx * lx + lz * lz; for (let u = 0.7; u < 2.2 && w.speed; u += 0.7) near = Math.min(near, (lx + vx * u) ** 2 + (lz + vz * u) ** 2); if (near < wide * wide) { best = s; break; } }
    }
    return best;
  }

  // ---- changing lanes, going round things ----

  /** Is there room beside us at `off` metres from the line of `lane`: nobody next to us, nobody coming up fast? */
  private beside(c: Car, lane: Lane, off: number, player: Player | null): boolean {
    const base = lat[lane.id] + off, wide = c.kind.halfW + 0.3, nose = this.nose(c), tail = this.tail(c);
    for (const o of this.cars) {
      if (o === c || o.daze) continue;
      if (o.onTurn) { if (sameRoad(o.turn.to, lane) && c.s - tail - 2 < 26 - (o.turn.curve.length - o.s)) return false; continue; }
      if (!sameRoad(o.lane, lane)) continue; const at = lat[o.lane.id], lo = at + Math.min(o.off, o.off1) - o.kind.halfW, hi = at + Math.max(o.off, o.off1) + o.kind.halfW; if (hi < base - wide || lo > base + wide) continue;
      if (o.s > c.s ? o.s - this.tail(o) - c.s - nose < 2.5 + Math.max(0, c.v - o.v) * 1.6 : c.s - tail - o.s - this.nose(o) < 3 + o.v * 0.7 + Math.max(0, o.v - c.v) * 2.2) return false;
    }
    for (const q of this.odd) if (q !== c.body && this.next(c, lane, base, q)) return false;
    return !player || !this.next(c, lane, base, player);
  }
  /** Is this thing, wherever it came from, beside us in that lane, or coming up fast? */
  private next(c: Car, lane: Lane, base: number, player: Player): boolean {
    const wide = c.kind.halfW + 0.3, nose = this.nose(c), tail = this.tail(c), w = WAY[lane.way], s = (player.x - lane.x0) * w.x + (player.z - lane.z0) * w.z - c.s, o = -(player.x - lane.x0) * w.z + (player.z - lane.z0) * w.x + lat[lane.id], v = -(Math.sin(player.yaw) * w.x + Math.cos(player.yaw) * w.z) * player.speed;
    const k = Math.abs(Math.sin(player.yaw) * w.z - Math.cos(player.yaw) * w.x), halfAcross = k * player.halfL + (1 - k) * player.halfW, halfAlong = (1 - k) * player.halfL + k * player.halfW;
    return Math.abs(o - base) < wide + halfAcross && s + halfAlong > -tail - 3 - Math.max(0, v) * 0.8 - Math.max(0, v - c.v) * 2.4 && s - halfAlong < nose + 2;
  }

  /** Would the line be clear for `far` metres if we moved over to `off` within `len`? Nothing is changed. */
  private clear(c: Car, off: number, len: number, far: number, player: Player | null): boolean {
    const keep = [c.off0, c.off1, c.offAt, c.offLen] as const; this.shift(c, off, len); let ok = true; const wb = c.kind.wheelbase; probe.halfW = c.kind.halfW; probe.halfL = c.kind.halfL;
    for (let s = 0.6; s <= far && ok; s += 0.9) {
      this.at(c, s, p); const fx = p.x, fz = p.z; this.at(c, s - wb, p); probe.yaw = Math.atan2(p.x - fx, p.z - fz); probe.x = (p.x + fx) / 2; probe.z = (p.z + fz) / 2;
      if (boxKerb(probe) < 0.12 || (player && s > 1 && apart(probe, player) < 0.18)) ok = false;
      for (const q of this.still) if (ok && Math.abs(q.x - probe.x) + Math.abs(q.z - probe.z) < 9 && apart(probe, q) < 0.08) ok = false;
      for (const o of this.cars) if (ok && o !== c && (o.v < 1 || o.daze) && Math.abs(o.x - probe.x) + Math.abs(o.z - probe.z) < 10 && apart(probe, o.body) < 0.25) ok = false;
    }
    [c.off0, c.off1, c.offAt, c.offLen] = keep; return ok;
  }

  private stir(c: Car, player: Player | null, focus: { x: number; z: number }) {
    const { lane } = c, left = lane.length - c.s, q = c.block;
    // Back to our own line as soon as we are past.
    if (c.dodge && c.off1 !== 0) { if ((!player || this.past(c, player)) && this.odd.every((o) => o === c.body || this.past(c, o)) && this.clear(c, 0, 10, 16, player)) { this.shift(c, 0, 10); } return; }
    if (c.off0 !== c.off1) return; c.dodge = c.over = false;
    // The other lane is quicker.
    const other = beside(lane);
    if (other && !c.onTurn && !c.hold && c.bored > 3.5 && left > 34 && this.beside(c, other, 0, player)) {
      const d = lat[lane.id] - lat[other.id], len = c.v < 2 ? 9.5 : 18, was = c.lane; c.lane = other; c.off0 = c.off1 = d; if (this.clear(c, 0, len, len + 8, player)) { this.shift(c, 0, len); c.bored = 0; this.choose(c, focus); return; } c.lane = was; c.off0 = c.off1 = 0;
    }
    // Nose to nose with somebody on foot, and both too polite to move: roll back a step and let them pass.
    if (c.why === 'person' && c.idle > 6) { for (const far of [1.6, 0.9]) if (this.alone(c, far)) { c.back = far; c.idle = 2; break; } return; }
    if (c.idle < 5) return;
    // Blocked at the crossing: perhaps another way out is free.
    if (!c.onTurn && !c.hold && c.why === 'crossing' && c.idle > 8 && left < 14) { this.choose(c, focus, (t) => t === c.turn || this.shut(t, c) || (player !== null && this.claimed(t, player, true))); return; }
    // The player stands in the way and is in no hurry, or something that was hit does: go round it, on the other side of the road if nobody is there.
    if ((c.why !== 'player' && c.why !== 'wreck' && c.why !== '') || !q || Math.abs(q.speed) > 0.4 || (q.knock && Math.hypot(q.knock.x, q.knock.z) > 0.1)) return;
    for (const off of [-1.2, 1.2, -2, 2, -2.7, -3.3, 2.8, 3.6, -4.2]) {
      if (Math.abs(off) > 2.2 && !c.onTurn && !this.beside(c, lane, off, null)) continue;
      const over = !c.onTurn && lat[lane.id] + off - c.kind.halfW < 0.15, to = c.s + along(c, q) + q.halfL + 9;
      if (over && (to > lane.length - 12 || this.cars.some((o) => (!o.onTurn && facing(o.lane, lane) && lane.length - o.s > c.s + 1 && lane.length - o.s < to + this.nose(o) + 1 + o.v * 2.6) || ((o.onTurn || o.hold) && facing(o.turn.to, lane))))) continue;
      for (const len of [6.5, 8.5, 11]) if (this.clear(c, off, len, 17, player)) { this.shift(c, off, len); c.dodge = true; c.over = over; c.overTo = to; c.idle = 0; return; }
    }
    this.retreat(c, q);
  }
  /** Behind us, or so far off that it does not matter. */
  private past(c: Car, q: Obstacle) { const a = along(c, q); return a < -this.tail(c) - q.halfL || a > 14 || Math.hypot(q.x - c.x, q.z - c.z) > 16; }

  /** Nobody right behind? */
  private alone(c: Car, far: number): boolean {
    const x = c.x + Math.sin(c.yaw) * far, z = c.z + Math.cos(c.yaw) * far; probe.x = x; probe.z = z; probe.yaw = c.yaw; probe.halfW = c.kind.halfW; probe.halfL = c.kind.halfL;
    return !(this.him && apart(probe, this.him) < 0.5) && !this.cars.some((o) => o !== c && Math.abs(o.x - x) + Math.abs(o.z - z) < 9 && apart(probe, o.body) < 0.5) && !this.folk.some((w) => pointBox(w.x, w.z, probe) < 0.9 && pointBox(w.x, w.z, c.body) > 0.9);
  }

  /** Too close to get round him: back up a few metres, and so does everybody behind, if there is room. */
  private retreat(c: Car, player: Obstacle) {
    if (c.onTurn || c.hold || c.off !== 0 || Math.hypot(player.x - c.x, player.z - c.z) > 9.5) return; const row = [c]; let last = c;
    for (;;) { let next: Car | null = null; for (const o of this.cars) if (!o.daze && !o.onTurn && o.lane === c.lane && o.s < last.s && (!next || o.s > next.s)) next = o; if (!next || last.s - this.tail(last) - next.s - this.nose(next) > 7.5) break; if (next.off !== 0 || next.v > 0.1) return; row.push(next); last = next; }
    if (last.s - this.tail(last) < 6.5 || pointBox(player.x, player.z, last.body) < 4 && along(last, player) < 0) return;
    for (const o of row) o.back = 4;
  }

  // ---- moving ----

  private go(c: Car, dt: number) {
    if (c.daze) { if (c.daze === 'home') this.home(c, dt); return; }
    if (c.back > 0) { c.backV = Math.min(0.9, c.backV + 0.6 * dt, Math.sqrt(1.2 * c.back) + 0.02); const d = Math.min(c.back, c.backV * dt); c.v = 0; if (this.touches(c, -d) || this.backs(c, d) || c.s - d < 0.2 || this.cars.some((o) => !o.onTurn && o.lane === c.lane && o.s < c.s && !o.back && c.s - this.tail(c) - o.s - this.nose(o) < 1.3)) c.back = 0; else { c.back -= d; c.s -= d; c.odo -= d; c.offAt -= d; this.pose(c, -d); c.body.speed = -c.backV; } if (c.back < 0.01) c.back = c.backV = 0; return; }
    c.v = Math.max(0, c.v + c.a * dt); if (c.v < 0.03 && c.a <= 0.02) c.v = 0;
    // Asked after the pedal, not before: else it creeps a millimetre a step into whoever it waits for.
    if (c.v > 0 && this.touches(c, c.v * dt)) c.v = c.v > 1.5 && this.gap > 0.03 ? c.v - Math.min(c.v, 16 * dt) : 0; const ds = c.v * dt; c.s += ds; c.odo += ds; this.advance(c);
    c.off = this.offAt(c, c.odo); if (c.odo >= c.offAt + c.offLen) c.off0 = c.off1; this.pose(c, ds);
  }
  /** From the lane into the bend and out of it again. */
  private advance(c: Car) {
    if (!c.onTurn && c.s > c.lane.length) { c.s -= c.lane.length; c.onTurn = true; c.hold = true; }
    if (c.onTurn && c.s > c.turn.curve.length) { c.s -= c.turn.curve.length; c.lane = c.turn.to; c.onTurn = false; this.choose(c, this.focus); }
    // Its tail has to be off the crossing before somebody else may use it.
    if (c.hold && !c.onTurn && c.s > this.tail(c) - 3 && c.s < c.lane.length / 2) c.hold = false;
  }

  /** Rolling back `d`: would the tail come up to somebody who is not rolling back himself, whichever lane he belongs to? */
  private backs(c: Car, d: number): boolean {
    probe.x = c.x + Math.sin(c.yaw) * d; probe.z = c.z + Math.cos(c.yaw) * d; probe.yaw = c.yaw; probe.halfW = c.kind.halfW; probe.halfL = c.kind.halfL;
    return this.cars.some((o) => o !== c && !(o.back > 0 && o.lane === c.lane) && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 10 && apart(probe, o.body) < Math.min(0.5, apart(c.body, o.body)));
  }
  /** Would these few centimetres bring the body right up to somebody? The last word, whatever was decided before. */
  private touches(c: Car, ds: number): boolean {
    let near = this.him !== null && Math.abs(this.him.x - c.x) + Math.abs(this.him.z - c.z) < 9; if (!near) for (const w of this.folk) if (Math.abs(w.x - c.x) + Math.abs(w.z - c.z) < 5.5) { near = true; break; } if (!near) for (const o of this.cars) if (o !== c && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 8) { near = true; break; } if (!near) for (const o of this.odd) if (o !== c.body && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 8) { near = true; break; } if (!near) return false;
    this.at(c, ds, p); p.x += c.ox; p.z += c.oz; const L = c.kind.wheelbase, bx = p.x - c.rx, bz = p.z - c.rz, l = Math.hypot(bx, bz) || 1; probe.x = p.x - ((bx / l) * L) / 2; probe.z = p.z - ((bz / l) * L) / 2; probe.yaw = Math.atan2(-bx, -bz); probe.halfW = c.kind.halfW; probe.halfL = c.kind.halfL;
    if (this.him) { const d = (this.gap = apart(probe, this.him)); if (d < 0.12 && d < apart(c.body, this.him) - 1e-7) return true; }
    for (const o of this.odd) if (o !== c.body && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 8) { const d = (this.gap = apart(probe, o)); if (d < 0.06 && d < apart(c.body, o) - 1e-7) return true; }
    for (const o of this.cars) if (o !== c && !o.daze && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 8) { const d = (this.gap = apart(probe, o.body)); if (d < 0.3 && d < apart(c.body, o.body) - 1e-7) return true; }
    for (const w of this.folk) if (Math.abs(w.x - c.x) + Math.abs(w.z - c.z) < 5.5) { const d = (this.gap = pointBox(w.x, w.z, probe) - w.halfW); if (d < 0.16 && d < pointBox(w.x, w.z, c.body) - w.halfW - 1e-7) return true; }
    return false;
  }

  private pose(c: Car, ds: number) {
    this.at(c, 0, p); if (c.ox || c.oz) { if (!c.daze) { const k = 0.5 ** (Math.abs(ds) / FADE); c.ox *= k; c.oz *= k; if (Math.abs(c.ox) + Math.abs(c.oz) < 1e-4) c.ox = c.oz = 0; } p.x += c.ox; p.z += c.oz; }
    const L = c.kind.wheelbase, bx = p.x - c.rx, bz = p.z - c.rz, l = Math.hypot(bx, bz) || 1, fx = bx / l, fz = bz / l; c.rx = p.x - fx * L; c.rz = p.z - fz * L; c.yaw = Math.atan2(-fx, -fz);
    c.x = c.rx + (fx * L) / 2; c.z = c.rz + (fz * L) / 2; const o = this.offAt(c, c.odo + 0.6) - this.offAt(c, c.odo), hx = p.dx - (p.dz * o) / 0.6, hz = p.dz + (p.dx * o) / 0.6; c.steer = Math.atan2(fz * hx - fx * hz, fx * hx + fz * hz); c.spin += ds / 0.33;
    const b = c.body; b.x = c.x; b.z = c.z; b.yaw = c.yaw; b.speed = c.v; b.steer = c.steer;
  }

  // ---- after a blow ----

  /** Who has been hit belongs to `crash` until he comes to rest; then it is up to him again. Keeps `odd` up to date. */
  private dazed(h: number) {
    for (const c of this.cars) {
      if (!c.thing.free && c.daze !== 'slide') continue; const b = c.body, k = b.knock, L = c.kind.wheelbase / 2;
      if (c.daze !== 'slide') { c.daze = 'slide'; c.v = c.a = c.off = c.off0 = c.off1 = c.stand = c.back = c.backV = c.rear = c.ox = c.oz = c.idle = c.wait = 0; c.hold = c.over = c.dodge = false; c.bay = c.block = null; c.why = ''; }
      c.x = b.x; c.z = b.z; c.yaw = b.yaw; c.rx = b.x + Math.sin(b.yaw) * L; c.rz = b.z + Math.cos(b.yaw) * L; c.spin -= ((k.x * Math.sin(b.yaw) + k.z * Math.cos(b.yaw)) * h) / 0.33; c.wait += h;
      if (!c.thing.free) { c.daze = 'wait'; c.rest = this.r.range(1.5, 3); c.wait = 0; }
    }
    let n = 0; for (const c of this.cars) if (c.daze) this.odd[n++] = c.body; for (let i = 0; i < this.parked.length; i++) { const t = this.parked[i], o = this.homes[i]; if (t.free || t.body.x !== o.x || t.body.z !== o.z || t.body.yaw !== o.yaw) { t.away = true; this.odd[n++] = t.body; } } this.odd.length = n;
  }

  /** Gets over it, with both indicators on, and looks for a way back from time to time. Who finds none stays until nobody sees him and `settle` takes him away. */
  private sit(c: Car, dt: number) {
    c.left = c.right = c.brake = true; c.v = c.a = 0; if (c.daze === 'slide') return; c.body.speed = 0; c.wait += dt;
    if ((c.rest -= dt) > 0) return; if (this.plan(c)) { c.daze = 'home'; c.idle = c.wait = 0; } else c.rest = 1.2;
  }

  /** Looks for a lane, or a way over the crossing, that it can drive back to from where it stands, if need be after backing up. */
  private plan(c: Car): boolean {
    const L = c.kind.wheelbase, fx = c.rx - Math.sin(c.yaw) * L, fz = c.rz - Math.cos(c.yaw) * L, list: { lane: Lane; turn: Turn | null; s: number; cost: number }[] = [], own = c.lane;
    for (const lane of LANES) {
      const w = WAY[lane.way], s = (fx - lane.x0) * w.x + (fz - lane.z0) * w.z, o = Math.abs((fz - lane.z0) * w.x - (fx - lane.x0) * w.z), e = Math.abs(angle(c.yaw, w.yaw));
      if (s >= 0 && s <= lane.length && o < 9 && e < ROUND) list.push({ lane, turn: null, s, cost: o + 3 * e - (lane === own ? 1 : 0) });
    }
    for (const turn of TURNS) {
      if (Math.abs(turn.node.x - fx) > 20 || Math.abs(turn.node.z - fz) > 20) continue; const { xs, zs, ss, n } = turn.curve; let i = 0, o = Infinity; for (let k = 0; k < n; k++) { const d = Math.hypot(xs[k] - fx, zs[k] - fz); if (d < o) { o = d; i = k; } }
      turn.curve.at(ss[i], p); const e = Math.abs(angle(c.yaw, Math.atan2(-p.dx, -p.dz))); if (o < 7 && e < ROUND) list.push({ lane: turn.from, turn, s: ss[i], cost: o + 3 * e - (turn === c.turn && c.onTurn ? 1 : 0) });
    }
    list.sort((a, b) => a.cost - b.cost);
    for (const q of list.slice(0, 5)) {
      c.lane = q.lane; c.s = q.s; c.onTurn = c.hold = q.turn !== null; if (q.turn) c.turn = q.turn; else { this.choose(c, this.focus); c.bay = null; }
      for (const rear of [0, 2, 3.5, 5]) if (this.finds(c, rear)) { c.rear = rear; return true; }
    }
    c.onTurn = c.hold = false; return false;
  }

  /** Where it stands now, to be moved on by `roll`. */
  private here(c: Car) { const L = c.kind.wheelbase; w0.x = c.rx - Math.sin(c.yaw) * L; w0.z = c.rz - Math.cos(c.yaw) * L; w0.yaw = c.yaw; w0.s = c.s; }
  /** Moves the car in the mind `ds` metres on, its front wheels turned towards its line a little further ahead. Going back they are turned the other way, which brings the nose round. */
  private roll(c: Car, ds: number) {
    this.at(c, w0.s - c.s + 4.5, p); const e = angle(w0.yaw, Math.atan2(w0.x - p.x, w0.z - p.z)), st = clamp(ds < 0 ? -e : e, -LOCK, LOCK), m = w0.yaw + st;
    w0.x -= Math.sin(m) * ds; w0.z -= Math.cos(m) * ds; w0.yaw += (ds * Math.sin(st)) / c.kind.wheelbase; w0.steer = st;
    this.at(c, w0.s - c.s, p); w0.s += (w0.x - p.x) * p.dx + (w0.z - p.z) * p.dz;
    const half = c.kind.wheelbase / 2; probe.x = w0.x + Math.sin(w0.yaw) * half; probe.z = w0.z + Math.cos(w0.yaw) * half; probe.yaw = w0.yaw; probe.halfW = c.kind.halfW; probe.halfL = c.kind.halfL;
  }
  private joined(c: Car) { this.at(c, w0.s - c.s, p); return Math.hypot(w0.x - p.x, w0.z - p.z) < 0.12 && Math.abs(angle(w0.yaw, Math.atan2(-p.dx, -p.dz))) < 0.1; }

  /** Drives the whole way back in the mind: does it get there without touching anything? */
  private finds(c: Car, rear: number): boolean {
    this.here(c); const edge = boxKerb(c.body);
    for (let s = -rear; s < 34; s += 0.4) {
      this.roll(c, s < 0 ? -0.4 : 0.4); const d = boxKerb(probe); if ((d < 0.03 && d < edge - 0.01) || !this.fits(c, (s + rear) / 2.2)) return false;
      if (s >= 0 && this.joined(c)) return true;
    }
    return false;
  }
  /** Is there room at `probe`, `t` seconds from now? What stood close before may stay as close. Who has waited long enough trusts that the others brake. */
  private fits(c: Car, t: number): boolean {
    const { x, z } = probe, tight = (b: Box, room: number) => { if (Math.abs(b.x - x) + Math.abs(b.z - z) > 10) return false; const d = apart(probe, b); return d < room && d < apart(c.body, b) - 0.01; };
    if (this.him && tight(this.him, 0.2)) return false; for (const q of this.still) if (tight(q, 0.1)) return false;
    for (const o of this.cars) {
      if (o === c) continue; if (o.v < 1 || o.daze) { if (tight(o.body, 0.1)) return false; continue; } if (c.wait > 9 || t > 4) continue;
      this.at(o, o.v * t, q2); const half = o.kind.wheelbase / 2; ghost.x = q2.x - q2.dx * half; ghost.z = q2.z - q2.dz * half; ghost.yaw = Math.atan2(-q2.dx, -q2.dz); ghost.halfW = o.kind.halfW + 0.2; ghost.halfL = o.kind.halfL + o.v * 0.5;
      if (Math.abs(ghost.x - x) + Math.abs(ghost.z - z) < 20 && apart(probe, ghost) < 0) return false;
    }
    return true;
  }
  /** Metres it can go on its way back before it meets somebody. */
  private homeGap(c: Car): number { this.here(c); for (let s = 0; s < 3 + c.v * 2; s += 0.5) { this.roll(c, 0.5); if (this.strikes(c)) return s; } return Infinity; }
  /** Would it touch somebody at `probe` whom it does not touch yet? */
  private strikes(c: Car): boolean {
    const { x, z } = probe, near = (b: Box) => Math.abs(b.x - x) + Math.abs(b.z - z) < 9;
    if (this.him && near(this.him)) { const d = apart(probe, this.him); if (d < 0.15 && d < apart(c.body, this.him) - 1e-5) return true; }
    for (const t of this.crash.things) if (t.body !== c.body && near(t.body)) { const d = apart(probe, t.body); if (d < -0.01 && d < apart(c.body, t.body) - 1e-5) return true; }
    for (const w of this.folk) if (near(w)) { const d = pointBox(w.x, w.z, probe) - w.halfW; if (d < 0.3 && d < pointBox(w.x, w.z, c.body) - w.halfW - 1e-5) return true; }
    return false;
  }

  /** Back to its line like a real car: the front wheels steer there and the back ones follow, so it never moves sideways. */
  private home(c: Car, dt: number) {
    const back = c.rear > 0; if (back) { c.v = 0; c.backV = Math.min(1, c.backV + 0.8 * dt, Math.sqrt(1.6 * c.rear) + 0.03); } else { c.backV = 0; c.v = Math.max(0, c.v + c.a * dt); if (c.v < 0.03 && c.a <= 0.02) c.v = 0; }
    const ds = back ? -Math.min(c.rear, c.backV * dt) : c.v * dt; this.here(c); this.roll(c, ds); c.steer += clamp(w0.steer - c.steer, -1.6 * dt, 1.6 * dt);
    if (ds === 0 || this.strikes(c)) { c.v = c.rear = c.backV = 0; c.body.speed = 0; return; } const { steer } = c, done = !back && this.joined(c);
    c.odo += w0.s - c.s; c.s = w0.s; const { x, z } = w0; this.advance(c); c.bay = null; this.at(c, 0, p); c.ox = x - p.x; c.oz = z - p.z; this.pose(c, ds); c.steer = c.body.steer = steer;
    if (back) { c.rear = c.rear + ds < 0.02 ? 0 : c.rear + ds; c.body.speed = -c.backV; } else if (done) { c.daze = ''; c.idle = c.wait = 0; }
  }
}

/** How far ahead of a car somebody is, along the way it faces. */
const along = (c: Car, o: { x: number; z: number }) => -(o.x - c.x) * Math.sin(c.yaw) - (o.z - c.z) * Math.cos(c.yaw);
const facing2 = (a: Lane, b: Lane) => WAY[a.way].x === -WAY[b.way].x && WAY[a.way].z === -WAY[b.way].z;
/**
 * The player's footprint in `t` seconds if he holds the wheel as it is. No tyre turns a fast car on the spot, and a sideways slide soon ends.
 * At speed it is as long as the way until the next look, so that nobody slips through in between.
 */
function arc(q: Player, t: number, out: Box) {
  const v = q.speed, s = v * t, most = (10 * t) / Math.max(Math.abs(v), 1), turn = clamp((s * Math.tan(clamp(q.steer, -0.7, 0.7))) / q.wheelbase, -most, most), m = q.yaw + turn / 2, side = (q.drift ?? 0) * Math.min(t, 0.7);
  out.x = q.x - Math.sin(m) * s - Math.cos(q.yaw) * side; out.z = q.z - Math.cos(m) * s + Math.sin(q.yaw) * side; out.yaw = q.yaw + turn; out.halfW = q.halfW; out.halfL = q.halfL + (t > 0 ? Math.max(0, Math.abs(v) * 0.3 - q.halfL) : 0);
}
