import { CYCLE, PLAZA, TOUR, WAY, lightsAt } from '../city/plan';
import { clamp, damp, turn } from '../core/math';
import type { CarState, Controls, Frame, Nature, Obstacle } from '../core/types';
import { BRAKE, drag, lockAt, NATURE, pull } from './car';
import { Planner } from './planner';
import { Track, approach, tourTrack, type Mark, type Spot, type Tour } from './route';
import { HERO, apart, footprint, pointBox, type Box, type Size } from './shape';

/** How fast a stroll is, by place, m/s: 22 km/h past the screens of the Square, 32 along the river. */
function stroll(x: number, z: number): number {
  const { x0, x1, z0, z1 } = PLAZA.kerb, d = Math.max(x0 - x, x - x1, z0 - z, z - z1, 0); return x > 150 ? 8.7 : d < 26 || Math.abs(z + 120) < 9 ? 6.3 : 7.5;
}

/** Drives the car round the sights for the film cameras: calm, on its line, and polite to everybody. */
export class Pilot {
  readonly tour: Tour;
  private size: Size = HERO; private nature: Nature = NATURE;
  private get wheelbase() { return this.size.wheelbase; } /** Metres from the back axle to either end. */ private get nose() { return this.size.wheelbase + this.size.frontOverhang; } private get tail() { return this.size.length - this.nose; }
  /** Metres along the piece it is on; along the tour when `touring`. */
  along = 0;
  private tracks: Track[] = []; private joins = 0; /** Where to go on along the next piece after a step back. */ private resume = 0; private planner: Planner | null = null; private last = { x: NaN, z: NaN };
  private out: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, careful: true }; private lamps = { left: false, right: false };
  private wish = 0; private still = 0; private waited = 0; private go: Mark | null = null; private why = ''; private side: 'left' | 'right' | null = null;
  private near: Obstacle[] = []; private folk: Obstacle[] = []; private a: Box = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 }; private b: Box = { ...this.a };

  constructor(route: [number, number][] = TOUR) { this.tour = tourTrack(route); }

  /** On the round trip itself, not on the way there. */
  get touring() { return !this.planner && this.tracks.length === 0; }
  /** On a lane and going the right way. */
  get settled() { return !this.planner && (this.tracks.length === 0 || (this.tracks.length === 1 && this.tracks[0].marks.length > 0)); }
  /** What it is waiting for; for the bench. */
  get reason() { return this.why; }

  indicators(): { left: boolean; right: boolean } { return this.lamps; }

  controls(state: CarState, f: Frame): Controls {
    this.size = state.size ?? HERO; this.nature = state.nature ?? NATURE;
    const { out } = this, dt = f.dt || 1 / 60, x = state.position.x + (Math.sin(state.yaw) * this.wheelbase) / 2, z = state.position.z + (Math.cos(state.yaw) * this.wheelbase) / 2, v = state.speed;
    // Somebody else has been driving since the last time: look again where we are.
    if (!(Math.hypot(x - this.last.x, z - this.last.z) < 1.5)) this.start(x, z, state.yaw, f.vehicles); this.last.x = x; this.last.z = z;
    out.handbrake = false; if (this.planner) return this.think(v);

    let track = this.track; this.along = track.find(x, z, this.along, 1.5, 3 + Math.abs(v) * 0.2); let p = track.at(this.along); const off = track.aside(x, z, this.along);
    if (Math.abs(off) > 1.4 || Math.abs(turn(p.yaw, state.yaw)) > 0.9) { this.start(x, z, state.yaw, f.vehicles); return this.think(v); }
    if (track.closed) this.along = ((this.along % track.length) + track.length) % track.length;
    else if (this.along > track.length - (this.tracks[1]?.dir === track.dir || this.tracks.length === 1 ? 0.02 : 0.12) && (this.next()?.dir === track.dir || Math.abs(v) < 0.05)) { this.along = this.tracks.length === 1 ? this.joins + this.along - track.length : this.resume; this.resume = 0; this.tracks.shift(); track = this.track; p = track.at(this.along); }

    this.gather(state, f, x, z); const { dir } = track; this.steer(track, v, off, turn(p.yaw, state.yaw), dir);
    let a = dir > 0 ? this.pace(track, v, f) : this.shuffle(track, v);
    if (this.tracks.length && !track.marks.length && dir > 0) a = Math.min(a, this.reach(track, v)); // feeling its way out of a corner
    this.pedals(a, v, dir, dt); this.signal(track);

    // Somebody stands right in front and does not know where to go: roll back a step.
    if (this.why === 'person' && this.still > 9 && dir > 0) {
      const back: Spot[] = [], on = this.along - 1.5; for (let u = 0; u <= 1.8; u += 0.5) back.push({ ...p, x: x + Math.sin(state.yaw) * u, z: z + Math.cos(state.yaw) * u, yaw: state.yaw, k: 0 });
      if (this.tracks.length) this.resume = Math.max(0, on); else this.joins = on; this.tracks.unshift(new Track(back, false, -1)); this.along = 0; this.still = 0; this.go = null; return out;
    }
    // Nothing has moved for a while and no light explains it: look for another way round, taking everybody as they stand.
    this.still = Math.abs(v) < 0.08 && this.why !== 'light' ? this.still + dt : 0; if (this.still > (this.tracks.length && !track.marks.length ? 7 : this.why === 'person' ? 25 : 42)) { this.still = 0; this.start(x, z, state.yaw, [...f.vehicles, ...f.walkers], true); }
    return out;
  }
  private get track(): Track { return this.tracks[0] ?? this.tour; }
  private next(): Track | null { return this.tracks.length ? this.tracks[1] ?? this.tour : null; }

  // ---- finding the way ----

  private start(x: number, z: number, yaw: number, cars: Obstacle[], afresh = false) {
    this.tracks = []; this.resume = 0; this.go = null; this.waited = 0; this.still = 0; this.side = null; this.planner = null;
    if (!afresh) {
      // Already on the line, by luck or because the player is that good?
      let best = Infinity, at = -1; const t = this.tour; for (let s = 0; s < t.length; s += 0.5) { const p = t.at(s), d = Math.hypot(p.x - x, p.z - z) + Math.abs(turn(p.yaw, yaw)) * 6; if (d < best) { best = d; at = s; } }
      if (best < 1.1) { this.along = at; return; }
    }
    this.planner = new Planner(x, z, yaw, cars, this.size);
  }
  /** Holds the car while it thinks; that takes a frame or two. */
  private think(v: number): Controls {
    const { out } = this, p = this.planner!; this.wish = 0; out.throttle = 0; out.steer = 0; out.brake = Math.abs(v) > 1.2 ? 0.5 : 0.4; this.why = 'thinking'; this.lamps.left = this.lamps.right = false;
    if (Math.abs(v) > 3) { this.last.x = NaN; this.planner = null; return out; } // slow down first, then look
    p.work(90);
    if (p.done) {
      this.planner = null; if (!p.plan) { this.last.x = NaN; this.still = 0; return out; }
      const { track, joins } = approach(this.tour, p.plan.lane, p.plan.s); this.tracks = [...p.plan.tracks, ...(track ? [track] : [])]; this.joins = joins; this.along = 0; this.still = 0; if (!this.tracks.length) this.along = joins;
      // Which side it pulls out to, for the indicator.
      const first = p.plan.tracks[0], end = p.plan.tracks.at(-1); if (first && end) { const { x, z } = end.at(end.length), d = first.aside(x, z, 0); this.side = d > 1.2 ? 'left' : d < -1.2 ? 'right' : null; }
    }
    return out;
  }

  // ---- the wheel ----

  private steer(track: Track, v: number, off: number, err: number, dir: 1 | -1) {
    // The bend a moment ahead, because the wheel takes its time, and a gentle pull back to the line.
    const w = Math.abs(v), here = this.track === track && !track.closed && this.along + w * 0.34 > track.length && this.next()?.dir === dir ? this.next()!.at((this.tracks.length === 1 ? this.joins : 0) + this.along + w * 0.34 - track.length) : track.at(this.along + (w * 0.34 + (w < 0.1 ? 0.3 : 0)) * 1), reach = 2 + 0.42 * w;
    const k = here.k / clamp(1 - here.k * off, 0.6, 1.6) - off / (reach * reach) - (dir * 1.7 * Math.sin(err)) / reach; this.out.steer = clamp(Math.atan(this.wheelbase * k) / lockAt(w, this.wheelbase), -1, 1);
  }

  // ---- the pedals ----

  private pedals(a: number, v: number, dir: 1 | -1, dt: number) {
    const { out } = this, w = Math.abs(v); this.wish = a < this.wish ? damp(this.wish, a, 0.07, dt) : damp(this.wish, a, 0.22, dt); let go = 0, stop = 0;
    if (a <= 0.02 && w < 0.06) { stop = 0.4; this.wish = Math.min(this.wish, 0); }
    else { const need = this.wish + drag(w, this.wish > 0 ? 1 : 0); if (need > 0 && this.wish > -0.25) go = clamp(need / (pull(w) * this.nature.pull * (dir < 0 ? 0.45 : 1)), 0, 0.85); else stop = clamp(-(this.wish + drag(w, 0)) / (BRAKE * this.nature.brake), 0, 1); if (go && w < 0.4) go = Math.max(go, 0.3); }
    // Backwards the pedals change places, and the car wants to be asked firmly.
    if (dir < 0) { out.throttle = v < -0.02 ? stop : 0; out.brake = go > 0 ? (v > 0.05 ? 1 : Math.max(go, v > -0.1 ? 0.6 : 0.12)) : 0; if (!go && w < 0.06) { out.throttle = 0; out.brake = 0; out.handbrake = true; } }
    else { out.throttle = go; out.brake = v < -0.05 ? 0 : stop; if (v < -0.05) out.throttle = 0.5; }
  }
  /** Slowing down to stand at the end of a piece that is driven the other way next. */
  private reach(track: Track, v: number): number { const n = this.next(); if (!n || n.dir === track.dir) return Infinity; return this.stopIn(track.length - this.along, v, 1.9); }
  private shuffle(track: Track, v: number): number { this.why = 'turning'; const g = this.room(track, Math.abs(v), 5); return Math.min(this.stopIn(track.length - this.along, Math.abs(v), 1.3), g < 5 ? this.stopIn(g - 0.7, Math.abs(v), 1.3) : 9); }
  private stopIn(d: number, v: number, top: number): number { if (d < 0.05) return -2; const may = Math.min(top, Math.sqrt(2 * 0.8 * d)); return clamp((may - v) * 2.2, -3.5, 0.9); }

  private pace(track: Track, v: number, f: Frame): number {
    const m = this.along; let a = Infinity, why = ''; const w = Math.max(0, v);
    // As fast as the place and the bends ahead allow.
    const p = track.at(m); let want = this.tracks.length && !track.marks.length ? 2.1 : stroll(p.x, p.z);
    for (let s = 1; s < 34; s += 1.5) { const q = this.ahead(track, m + s); if (!q) break; const k = Math.abs(q.k); if (k > 0.012) want = Math.min(want, Math.sqrt(1.65 / k + 2 * 1.05 * Math.max(0, s - 1.5))); }
    a = w < want ? 1.25 * (1 - (w / want) ** 4) : Math.max(-2.2, (want - w) * 1.3);
    const heed = (gap: number, lead: number, stop: number, head: number, who: string) => { const g = Math.max(gap, 0.05), s = stop + Math.max(0, w * head + (w * (w - lead)) / (2 * Math.sqrt(1.25 * 1.7))), x = 1.25 * (1 - (w / Math.max(want, 0.5)) ** 4 - (s / g) ** 2); if (x < a) { a = x; if (gap < stop + 2 || x < -0.4) why = who; } };

    // The next stop line.
    for (const k of track.marks) {
      const d = track.ahead(m, k.s) - this.nose - 0.5; if (track.ahead(m, k.s) > 70) continue; if (d < -0.6) continue;
      const light = lightsAt(k.node, f.t), mine = light[k.axis], brakes = (w * w) / 5; if (this.go === k && mine !== 'green' && d > (mine === 'red' ? 0 : brakes + 0.2)) this.go = null;
      if (this.go !== k && d < (w * w) / 2.6 + 8) { if (mine === 'green') { if (this.clear(track, k, w, light.left)) { this.go = k; this.waited = 0; } else { heed(d, 0, 0.25, 0.7, 'crossing'); if (w < 0.1) this.waited += f.dt; } } else heed(d, 0, 0.25, 0.7, 'light'); }
    }
    // Whoever is on our line.
    const look = clamp(w * 3 + 8, 10, 34); for (const o of this.near) { const [g, lead] = this.gap(track, o, look, w); if (g < look) heed(g, lead, lead > 0.5 || g > 3 ? 2.6 : 1.4, 1.35, 'car'); }
    const g = this.people(track, look, w); if (g < look) heed(g, 0, 1.9, 0.8, 'person');
    this.why = why; return Math.max(a, -4.5);
  }

  /** The line further on, over the end of this piece into the next one. Null where the car will have to stop and turn round. */
  private ahead(track: Track, s: number): Spot | null {
    let i = this.tracks.length ? 0 : -1, t = track; while (i >= 0 && s > t.length) { const n = this.tracks[i + 1]; if (n && n.dir !== t.dir) return null; s -= t.length; if (n) { t = n; i++; } else { t = this.tour; s += this.joins; i = -1; } } return t.at(s);
  }
  private box(p: Spot, out: Box): Box { return footprint(this.size, p.x - (Math.sin(p.yaw) * this.wheelbase) / 2, p.z - (Math.cos(p.yaw) * this.wheelbase) / 2, p.yaw, out); }

  private gather(state: CarState, f: Frame, x: number, z: number) {
    const reach = 16 + Math.abs(state.speed) * 4; this.near.length = this.folk.length = 0; footprint(this.size, state.position.x, state.position.z, state.yaw, this.a);
    for (const o of f.vehicles) if (Math.abs(o.x - x) < reach && Math.abs(o.z - z) < reach) this.near.push(o); for (const o of f.walkers) if (Math.abs(o.x - x) < reach && Math.abs(o.z - z) < reach) this.folk.push(o);
  }
  /** Metres until the body, sliding along its line, would come too close to a car; and how fast that car moves along with us. */
  private gap(track: Track, o: Obstacle, look: number, v: number): [number, number] {
    const p = track.at(this.along), dx = o.x - p.x, dz = o.z - p.z, front = -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw); if (front < -4 || dx * dx + dz * dz > (look + 13) ** 2) return [Infinity, 0];
    const now = apart(this.box(p, this.a), o), pad = Math.min(0.28, now - 0.03);
    for (let s = 0.3; s < look; s += s < 4 ? 0.5 : 0.9) {
      const q = this.ahead(track, this.along + s); if (!q) break; this.box(q, this.a); const along = o.speed * (Math.sin(o.yaw) * Math.sin(q.yaw) + Math.cos(o.yaw) * Math.cos(q.yaw)); if (apart(this.a, o) < pad) return [Math.max(0, s - 0.3), Math.max(0, along)];
      // Crossing or coming towards us: will it be here when we are?
      if (Math.abs(o.speed) > 0.8 && along < 0.6 * Math.abs(o.speed)) { const t = s / Math.max(v, 2.5); if (t < 2.4) { this.b.x = o.x - Math.sin(o.yaw) * o.speed * t; this.b.z = o.z - Math.cos(o.yaw) * o.speed * t; this.b.yaw = o.yaw; this.b.halfW = o.halfW; this.b.halfL = o.halfL; if (apart(this.a, this.b) < 0.1) return [Math.max(0.2, s - 1.5), 0]; } }
    }
    return [Infinity, 0];
  }
  private people(track: Track, look: number, v: number): number {
    let best = Infinity; if (!this.folk.length) return best;
    for (let s = 0.3; s < look && best === Infinity; s += 0.8) { const q = this.ahead(track, this.along + s); if (!q) break; this.box(q, this.a); const t = Math.min(2.2, s / Math.max(v, 1.5));
      for (const w of this.folk) { const keep = w.speed > 0.1 ? 0.62 : this.still > 3 ? 0.32 : 0.55, near = (u: number) => pointBox(w.x - Math.sin(w.yaw) * w.speed * u, w.z - Math.cos(w.yaw) * w.speed * u, this.a) - w.halfW; if ((near(0) < keep || (w.speed > 0.1 && (near(t * 0.6) < 0.62 || near(t) < 0.62))) && this.inFront(w, track)) { best = s; break; } } }
    return best;
  }
  /** Not beside us or behind: driving on does not bring us closer to them. */
  private inFront(w: Obstacle, track: Track) { const p = track.at(this.along); return -(w.x - p.x) * Math.sin(p.yaw) - (w.z - p.z) * Math.cos(p.yaw) > this.wheelbase * 0.4; }
  /** Room along a piece driven backwards, for cars and people alike. Whoever is close already only counts if we come closer still. */
  private room(track: Track, v: number, look: number): number {
    const p = this.box(track.at(this.along), this.a); void v; const pads = this.near.map((o) => Math.min(0.24, apart(p, o) - 0.03)), feet = this.folk.map((w) => Math.min(0.7, pointBox(w.x, w.z, p) - w.halfW - 0.03));
    for (let s = 0.4; s < Math.min(look, track.length - this.along); s += 0.4) { this.box(track.at(this.along + s), this.a); for (let i = 0; i < this.near.length; i++) if (apart(this.a, this.near[i]) < pads[i]) return s; for (let i = 0; i < this.folk.length; i++) { const w = this.folk[i]; if (pointBox(w.x, w.z, this.a) - w.halfW < feet[i]) return s; } } return Infinity;
  }

  /** The light is green. Is the crossing free as well? */
  private clear(track: Track, k: Mark, v: number, left: number): boolean {
    const patient = this.waited > 16, w = WAY[k.way], { node: n } = k, green = (k.axis === 'av' ? CYCLE.av : CYCLE.st) - left;
    // Not enough green to get there.
    const far = track.ahead(this.along, k.s) - this.nose; if (far / Math.max(v, 3) > left + 1.6) return false;
    for (const o of this.near) {
      const ox = o.x - n.x, oz = o.z - n.z, inside = Math.abs(ox) < 12 && Math.abs(oz) < 12, my = -Math.sin(o.yaw) * w.x - Math.cos(o.yaw) * w.z;
      // Room to get off the crossing again on the other side.
      if (Math.abs(o.speed) < 1.2) for (const s of [2, this.nose + 1.2]) if (apart(this.box(track.at(k.end + s), this.a), o) < 0.25) return false;
      if (patient) continue;
      // Turning left: they have right of way, also when they are only just setting off.
      if (k.kind === 'left' && my < -0.75 && !inside) { const d = ox * w.x + oz * w.z; if (d > 8 && d < 58 && Math.abs(ox * w.z - oz * w.x) < 10 && (o.speed > 1 ? (d - 14) / o.speed < 4.6 : green < 3.2 && d < 26 && Math.abs(ox * w.z - oz * w.x) < 7)) return false; }
      // Still somebody on it who will cross our line?
      if (inside && o.speed > 0.4 && my < 0.8) for (let t = 0; t < 3.2; t += 0.4) { this.b.x = o.x - Math.sin(o.yaw) * o.speed * t; this.b.z = o.z - Math.cos(o.yaw) * o.speed * t; this.b.yaw = o.yaw; this.b.halfW = o.halfW; this.b.halfL = o.halfL; for (let s = k.s; s < k.end; s += 2.5) if (apart(this.box(track.at(s + this.tail), this.a), this.b) < 0.3) return false; }
    }
    return true;
  }

  private signal(track: Track) {
    const { lamps } = this; lamps.left = lamps.right = false; if (track.dir < 0) { lamps.left = lamps.right = true; return; }
    if (this.tracks.length && !track.marks.length && this.side) { lamps[this.side] = true; return; }
    let near = Infinity; for (const s of track.signs) { const span = s.to - s.from, gone = track.closed ? track.ahead(s.from, this.along) : this.along - s.from; if (gone < 0 || gone > span) continue; const d = span - gone; if (d < near) { near = d; lamps.left = s.side === 'left'; lamps.right = !lamps.left; } }
  }
}
