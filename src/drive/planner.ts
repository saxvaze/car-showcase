import { LANES, WAY, type Lane } from '../city/plan';
import { clamp, turn } from '../core/math';
import type { Obstacle } from '../core/types';
import { Track, type Spot } from './route';
import { HERO, apart, boxKerb, footprint, type Box, type Size } from './shape';

/**
 * Finds a way for the car from any position, however awkward, onto a lane: forwards, backwards, in several moves if need be.
 * A search over short arcs. From every position it reaches, it tries whether simply steering onto a lane works from there.
 */
const BEND = 0.158, MOVE = 1.5, CELL = 0.7, TURNS = 20;
interface Node { x: number; z: number; yaw: number; dir: 1 | -1; k: number; cost: number; guess: number; room: number; from: Node | null; path: Spot[] }
export interface Plan { tracks: Track[]; lane: Lane; /** Metre of the lane where the last track ends (back axle). */ s: number }

const body: Box = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 };
export class Planner {
  done = false; plan: Plan | null = null; tried = 0;
  private open: Node[] = []; private best = new Map<number, number>(); private cars: Obstacle[];

  /** `x, z` is the back axle. */
  constructor(x: number, z: number, yaw: number, cars: Obstacle[], private size: Size = HERO) {
    this.cars = cars.filter((c) => Math.hypot(c.x - x, c.z - z) < 34 && Math.abs(c.speed) < 0.6); this.open.push({ x, z, yaw, dir: 1, k: 0, cost: 0, guess: 0, room: this.room(x, z, yaw), from: null, path: [] });
  }

  /** How much more space there is than there has to be. Kerbs may be approached closer than cars. */
  private room(x: number, z: number, yaw: number): number {
    const L = this.size.wheelbase; footprint(this.size, x - (Math.sin(yaw) * L) / 2, z - (Math.cos(yaw) * L) / 2, yaw, body); let d = boxKerb(body) - 0.16; for (const c of this.cars) if (Math.abs(c.x - body.x) + Math.abs(c.z - body.z) < 11) d = Math.min(d, apart(body, c) - 0.42); return d;
  }

  /** Works on it for a while. Call it again until `done`. */
  work(rounds: number) {
    while (!this.done && rounds-- > 0) {
      if (!this.open.length || this.tried > 9000) { this.done = true; return; }
      let i = 0; for (let j = 1; j < this.open.length; j++) if (this.open[j].cost + this.open[j].guess < this.open[i].cost + this.open[i].guess) i = j;
      const n = this.open[i]; this.open[i] = this.open[this.open.length - 1]; this.open.pop(); this.tried++; if (this.settle(n)) return;
      for (const dir of [1, -1] as const) for (const k of [-BEND, -BEND / 2, 0, BEND / 2, BEND]) {
        let { x, z, yaw, room } = n, ok = true; const path: Spot[] = [], step = 0.5;
        for (let s = 0; s < MOVE - 1e-6 && ok; s += step) { const t = k * step * dir, m = yaw + t / 2; x -= Math.sin(m) * step * dir; z -= Math.cos(m) * step * dir; yaw += t; const r = this.room(x, z, yaw); if (r < 0 && r < room + 0.004) ok = false; room = r; path.push({ x, z, yaw, k }); }
        if (!ok) continue; const cost = n.cost + MOVE * (dir > 0 ? 1 : 1.5) + (n.from && dir !== n.dir ? 4 : 0) + Math.abs(k - n.k) * 5 + (room < 0.2 ? 0.5 : 0), a = Math.round((((yaw / (Math.PI * 2)) % 1) + 1) * TURNS) % TURNS, key = ((Math.round(x / CELL) + 400) * 1000 + Math.round(z / CELL) + 500) * TURNS * 2 + a * 2 + (dir > 0 ? 1 : 0);
        if ((this.best.get(key) ?? Infinity) <= cost + 0.01) continue; this.best.set(key, cost); this.open.push({ x, z, yaw, dir, k, cost, guess: this.guess(x, z, yaw), room, from: n, path });
      }
    }
  }

  /** At least this much is still to do: the quarter turns to the nearest lane that goes our way. */
  private guess(x: number, z: number, yaw: number) { let best = 30; for (const l of LANES) { const w = WAY[l.way], s = (x - l.x0) * w.x + (z - l.z0) * w.z; if (s < -26 || s > l.length - 10) continue; const o = Math.abs(-(x - l.x0) * w.z + (z - l.z0) * w.x); if (o < 14) best = Math.min(best, Math.abs(turn(yaw, w.yaw)) * 4.2 + o * 0.6); } return best; }

  /** Can the car steer onto a lane from here, just like that? */
  private settle(n: Node): boolean {
    for (const l of LANES) {
      const w = WAY[l.way], s0 = (n.x - l.x0) * w.x + (n.z - l.z0) * w.z, o0 = -(n.x - l.x0) * w.z + (n.z - l.z0) * w.x; if (s0 < -24 || s0 > l.length - 16 || Math.abs(o0) > 9 || Math.abs(turn(w.yaw, n.yaw)) > 1.5) continue;
      let { x, z, yaw, room } = n, k = n.from && n.dir > 0 ? n.k : 0; const path: Spot[] = [];
      for (let i = 0; i < 76; i++) {
        const s = (x - l.x0) * w.x + (z - l.z0) * w.z, o = -(x - l.x0) * w.z + (z - l.z0) * w.x, e = turn(w.yaw, yaw); if (s > l.length - 9) break;
        if (Math.abs(o) < 0.12 && Math.abs(e) < 0.03 && s > 0.5) { this.finish(n, path, l, s); return true; }
        // Towards a point on the lane a little ahead. The wheel is wound, not thrown.
        const tx = l.x0 + w.x * (s + 5.2), tz = l.z0 + w.z * (s + 5.2), c = Math.cos(yaw), q = Math.sin(yaw), left = -(tx - x) * c + (tz - z) * q, d2 = (tx - x) ** 2 + (tz - z) ** 2, want = clamp((2 * left) / d2, -BEND, BEND); k += clamp(want - k, -0.045, 0.045);
        const t = k * 0.5, m = yaw + t / 2; x -= Math.sin(m) * 0.5; z -= Math.cos(m) * 0.5; yaw += t; const r = this.room(x, z, yaw); if (r < 0 && r < room + 0.004) break; room = r; path.push({ x, z, yaw, k });
      }
    }
    return false;
  }

  private finish(n: Node, tail: Spot[], lane: Lane, s: number) {
    const chain: Node[] = []; for (let m: Node | null = n; m; m = m.from) chain.unshift(m); const first = chain[0], tracks: Track[] = []; let spots: Spot[] = [{ x: first.x, z: first.z, yaw: first.yaw, k: chain[1]?.path[0].k ?? tail[0]?.k ?? 0 }], dir: 1 | -1 = chain[1]?.dir ?? 1;
    const add = (path: Spot[], d: 1 | -1) => { if (d !== dir) { if (spots.length > 1) tracks.push(new Track(spots, false, dir)); const e = spots[spots.length - 1]; spots = [{ ...e, k: path[0]?.k ?? 0 }]; dir = d; } spots.push(...path); };
    for (const m of chain.slice(1)) add(m.path, m.dir); add(tail, 1); if (spots.length > 1) tracks.push(new Track(spots, false, dir)); this.plan = { tracks, lane, s }; this.done = true;
  }
}
