import { clamp, damp, turn } from '../core/math';
import type { Driver, Roads } from '../core/place';
import type { CarState, Controls, Frame } from '../core/types';
import type { Bed } from '../drive/bed';
import { BRAKE, drag, lockAt, NATURE, pull } from '../drive/car';
import { HERO, hit } from '../drive/shape';
import type { Ahead, Car, Stage } from '../motion/cinema';
import { at, LANE, lean, LIMIT, nearest, type Place, type Scene, SCENES, sceneAt, share, type Spot, START } from './course';
import { lakeAt, type Land } from './heights';
import { riverAt } from './sites';

/** Finds places on the road. It remembers the last answer, because the next question is nearly always about a point beside it. */
class Finder {
  readonly place: Place = { s: 0, d: 0, off: Infinity }; readonly spot: Spot = { x: 0, y: 0, z: 0, yaw: 0, k: 0, rise: 0 }; private hint = NaN;
  /** Two legs of a hairpin lie 35 m apart, so an answer closer than 6 m is always the right one. */
  find(x: number, z: number): Place { const { place } = this; if (this.hint === this.hint) nearest(x, z, place, this.hint); if (this.hint !== this.hint || place.off > 6) nearest(x, z, place); this.hint = place.off < 60 ? place.s : NaN; return place; }
  at(s: number): Spot { return at(s, this.spot); }
}

/** The country road under the wheels: it climbs, leans into its bends, and ends in white stones and grass. */
export function createBed(land: Land): Bed {
  const f = new Finder();
  const kerb = (x: number, z: number) => { const p = f.find(x, z); if (p.off === Infinity) { hit.nx = 1; hit.nz = 0; return -99; } const q = f.at(p.s), side = p.d < 0 ? 1 : -1; hit.nx = Math.cos(q.yaw) * side; hit.nz = -Math.sin(q.yaw) * side; return LIMIT - p.off; };
  return {
    open: true, kerb,
    height(x, z) { const p = f.find(x, z); if (p.off > 7) return land.y(x, z); const q = f.at(p.s), y = q.y + clamp(p.d, -4.6, 4.6) * lean(q.k); return p.off < 5 ? y : y + (Math.max(land.y(x, z), y - 1) - y) * ((p.off - 5) / 2); },
    boxKerb(b) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw); let best = Infinity, nx = 0, nz = 0, x = 0, z = 0;
      for (let i = 0; i < 4; i++) { const u = i & 1 ? b.halfW : -b.halfW, w = i & 2 ? b.halfL : -b.halfL, px = b.x + u * c + w * s, pz = b.z - u * s + w * c, d = kerb(px, pz); if (d < best) { best = d; nx = hit.nx; nz = hit.nz; x = px; z = pz; } }
      hit.nx = nx; hit.nz = nz; hit.x = x; hit.z = z; return best;
    },
    // Good asphalt: one only feels that it is a road and not a table. The cracks are for the eye.
    bumps: (x, z) => 0.0026 * Math.sin(z * 0.33 + x * 0.21) + 0.0018 * Math.sin(x * 0.57 - z * 0.24 + 2), sight: () => 1,
  };
}

/** The film crew's road: it may bend and climb, so every distance is measured along it. */
export function createStage(land: Land, bed: Bed): Stage {
  const f = new Finder(), g: Spot = { x: 0, y: 0, z: 0, yaw: 0, k: 0, rise: 0 }, way = (yaw: number, s: number) => (Math.cos(turn(f.at(s).yaw, yaw)) >= 0 ? 1 : -1);
  return {
    half: () => 3.9, height: bed.height, without: ['towers'],
    foresee(x, z, yaw): Ahead {
      const p = f.find(x, z), { s } = p, dir = way(yaw, s), first = at(s, g).yaw, off = Math.abs(turn(first + (dir < 0 ? Math.PI : 0), yaw)); let run = 0, bend = 0;
      for (let m = 8; m <= 240; m += 8) { const t = turn(first, at(s + m * dir, g).yaw); if (Math.abs(t) > 0.34) { bend = Math.sign(t) * dir; break; } run = m; } return { way: 'n', straight: off < 0.2 && p.off < 4, run, bend, halt: Infinity, road: -1e4 };
    },
    free: (x, y, z) => { const { off } = f.find(x, z); return y > 0.25 && (off < 4.3 || (off > 5.7 && off < 8.5)); },
    open(p, c) { const a = bed.height(p.x, p.z) + p.y, b = (c.y ?? 0) + 0.8; for (let i = 1; i < 12; i++) { const t = i / 12; if (a + (b - a) * t < bed.height(p.x + (c.x - p.x) * t, p.z + (c.z - p.z) * t) + 0.25) return false; } return true; },
    spot(from, _a, across, on) { const { s } = f.find(from.x, from.z), dir = way(from.yaw, s), q = at(s + dir * on, g), d = across * dir; return [q.x + Math.cos(q.yaw) * d, q.z - Math.sin(q.yaw) * d]; },
    roll(c, go): Car { const { s, d } = f.find(c.x, c.z), dir = way(c.yaw, s), q = at(s + dir * go, g); return { ...c, x: q.x + Math.cos(q.yaw) * d, z: q.z - Math.sin(q.yaw) * d, yaw: q.yaw + (dir < 0 ? Math.PI : 0), y: q.y + d * lean(q.k), climb: Math.atan(q.rise * dir), bank: Math.atan(lean(q.k) * dir), pitch: 0, roll: 0, heave: 0 }; },
  };
}

/** How fast a stroll is in each scene, m/s. */
const STROLL: Record<Scene, number> = { valley: 14.2, lake: 12.5, pass: 11.5, pines: 12, leaves: 13.2 };

/** Drives the country road for the film cameras: keeps to its lane, eases off before a bend, and lets the car run out of it again. */
export class RoadPilot implements Driver {
  private f = new Finder(); private q: Spot = { x: 0, y: 0, z: 0, yaw: 0, k: 0, rise: 0 }; private out: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }; private wish = 0; private stuck = 0; private back = 0;
  indicators() { return NONE; }
  controls(s: CarState, fr: Frame): Controls {
    const { out, q } = this, size = s.size ?? HERO, own = s.nature ?? NATURE, L = size.wheelbase, dt = fr.dt || 1 / 60, v = s.speed, w = Math.abs(v), place = this.f.find(s.position.x + (Math.sin(s.yaw) * L) / 2, s.position.z + (Math.cos(s.yaw) * L) / 2);
    const here = place.s, dir = Math.cos(turn(at(here, q).yaw, s.yaw)) >= 0 ? 1 : -1, flip = dir < 0 ? Math.PI : 0, err = turn(q.yaw + flip, s.yaw), off = LANE - place.d * dir;
    // The bend a moment ahead, because the wheel takes its time, and a gentle pull back to the lane.
    const k0 = at(here + dir * (w * 0.34 + 0.3), q).k * dir, lane = k0 / (1 + k0 * LANE), reach = 2.4 + 0.5 * w, k = lane + off * -1 / (reach * reach) - (1.7 * Math.sin(err)) / reach; out.steer = clamp(Math.atan(L * k) / lockAt(w, L), -1, 1);
    let want = 0; for (const c of SCENES) want += STROLL[c.id] * share(c.id, here); if (Math.abs(err) > 0.7) want = 2; for (let m = 2; m < 120; m += 4) { const b = Math.abs(at(here + dir * m, q).k); if (b > 0.006) want = Math.min(want, Math.sqrt(1.8 / b + 2 * 0.95 * Math.max(0, m - 4))); }
    const a = w < want ? 1.35 * (1 - (w / want) ** 4) : Math.max(-2.2, (want - w) * 1.1), hill = 9.81 * Math.sin(s.climb ?? 0); this.wish = damp(this.wish, a, a < this.wish ? 0.1 : 0.25, dt);
    const need = this.wish + hill + drag(w, 1), ease = -(this.wish + hill + drag(w, 0)); out.throttle = need > 0 && ease < 0 ? clamp(need / (pull(w) * own.pull), 0, 0.9) : 0; out.brake = ease > 0.15 ? clamp(ease / (BRAKE * own.brake), 0, 1) : 0; out.handbrake = false; if (w < 0.4 && !out.brake) out.throttle = Math.max(out.throttle, 0.3);
    // Left across the road by the player, nose in the grass: back a little, then round.
    this.stuck = w < 0.15 ? this.stuck + dt : 0; if (this.stuck > 2.5) { this.back = 2.6; this.stuck = 0; } if (this.back > 0) { this.back -= dt; out.throttle = 0; out.brake = 0.7; out.steer = -out.steer; } return out;
  }
}
const NONE = { left: false, right: false };

/** All a map has to tell about its road. */
export function createRoads(land: Land): Roads {
  const bed = createBed(land), f = new Finder(), water = { off: 0, y: 0, i: 0 }, heard = { wild: { trees: 0, water: 0, high: 0 } };
  return {
    start: START, bed, stage: createStage(land, bed), dark: false, driver: () => new RoadPilot(), nameAt: (x, z) => SCENES[sceneAt(f.find(x, z).s)].name,
    heard(s) { const { x, z } = s.position, here = f.find(x, z).s, lake = lakeAt(x, z), { wild } = heard; riverAt(x, z, water); wild.trees = share('pines', here) + 0.7 * share('leaves', here); wild.high = share('pass', here); wild.water = Math.max(1 / (1 + (water.off / 16) ** 2), 0.35 * clamp(2.2 - lake, 0, 1)); return heard; },
  };
}
