import { clamp, damp, smooth, turn } from '../core/math';
import type { Driver, Roads } from '../core/place';
import type { CarState, Controls, Frame } from '../core/types';
import type { Bed } from '../drive/bed';
import { BRAKE, drag, lockAt, NATURE, pull } from '../drive/car';
import { met } from '../drive/posts';
import { type Box, HERO, hit, pointBox } from '../drive/shape';
import type { Ahead, Car, Stage } from '../motion/cinema';
import { at, LAKE, LANE, lean, LIMIT, nearest, type Place, type Scene, SCENES, sceneAt, share, type Spot, START } from './course';
import { lakeAt, type Land, NORTH, SIZE, WEST } from './heights';
import { plot, RIVER, riverAt, WIDE } from './sites';
import { Stand } from './stand';

/** Finds places on the road. It remembers the last answer, because the next question is nearly always about a point beside it. */
class Finder {
  readonly place: Place = { s: 0, d: 0, off: Infinity }; readonly spot: Spot = { x: 0, y: 0, z: 0, yaw: 0, k: 0, rise: 0 }; private hint = NaN; private known = 0;
  /** Too far out to tell, it keeps the last answer. Two legs of a hairpin lie 35 m apart, so an answer closer than 6 m is always the right one. */
  find(x: number, z: number): Place { const { place } = this; if (this.hint === this.hint) nearest(x, z, place, this.hint); if (this.hint !== this.hint || place.off > 6) nearest(x, z, place); this.hint = place.off < 60 ? place.s : NaN; if (place.off === Infinity) place.s = this.known; else this.known = place.s; return place; }
  at(s: number): Spot { return at(s, this.spot); }
}

/** Water this deep stops a car, metres; the last bit of shore it may roll into. */
const WADE = 0.25;
/** The country under the wheels: a road that climbs and leans into its bends, white stones, and then the meadow, as far as one likes. */
export function createBed(land: Land, stand: Stand): Bed {
  const f = new Finder(), water = { off: 0, y: 0, i: 0 };
  const kerb = (x: number, z: number) => { const p = f.find(x, z); if (p.off === Infinity) { hit.nx = 1; hit.nz = 0; return -99; } const q = f.at(p.s), side = p.d < 0 ? 1 : -1; hit.nx = Math.cos(q.yaw) * side; hit.nz = -Math.sin(q.yaw) * side; return LIMIT - p.off; };
  /** Metres from a point to where it gets too wet, negative in there; the way back to the dry in `hit`. */
  const dry = (x: number, z: number): number => {
    if (land.away(x, z) < 9 && f.find(x, z).off < 5.4) return 9; // on a bridge, or on the road along the lake
    if (lakeAt(x, z) < 1.2) { const gx = (land.y(x + 1.5, z) - land.y(x - 1.5, z)) / 3, gz = (land.y(x, z + 1.5) - land.y(x, z - 1.5)) / 3, steep = Math.hypot(gx, gz); if (steep > 0.005) { hit.nx = gx / steep; hit.nz = gz / steep; return (land.y(x, z) - LAKE.level + WADE) / Math.max(steep, 0.08); } }
    if (riverAt(x, z, water).off > 12) return 9; const p = RIVER[water.i], a = RIVER[Math.max(0, water.i - 1)], b = RIVER[Math.min(RIVER.length - 1, water.i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, d = (x - p.x) * nx + (z - p.z) * nz, side = d < 0 ? -1 : 1; hit.nx = nx * side; hit.nz = nz * side; return Math.abs(d) - (WIDE - 0.3);
  };
  /** Asks a question at the four corners of a body and keeps the worst answer, with its place and way out in `hit`. */
  const corners = (b: Box, ask: (x: number, z: number) => number) => {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw); let best = Infinity, nx = 0, nz = 0, x = 0, z = 0;
    for (let i = 0; i < 4; i++) { const u = i & 1 ? b.halfW : -b.halfW, w = i & 2 ? b.halfL : -b.halfL, px = b.x + u * c + w * s, pz = b.z - u * s + w * c, d = ask(px, pz); if (d < best) { best = d; nx = hit.nx; nz = hit.nz; x = px; z = pz; } }
    hit.nx = nx; hit.nz = nz; hit.x = x; hit.z = z; return best;
  };
  return {
    open: true, kerb, boxKerb: (b) => corners(b, kerb),
    height(x, z) { if (land.away(x, z) > 9) return land.y(x, z); const p = f.find(x, z); if (p.off > 7) return land.y(x, z); const q = f.at(p.s), y = q.y + clamp(p.d, -4.6, 4.6) * lean(q.k); return p.off < 5 ? y : y + (Math.max(land.y(x, z), y - 1) - y) * ((p.off - 5) / 2); },
    loose(x, z) { if (land.away(x, z) > 9) return plot(x, z) < 0 ? 0.6 : 1; return smooth(3.9, 5.2, f.find(x, z).off) * (plot(x, z) < 0 ? 0.6 : 1); },
    // Good asphalt: one only feels that it is a road and not a table. The cracks are for the eye. A meadow is another matter.
    bumps(x, z) { const rough = land.away(x, z) > 9 ? 1 : smooth(4, 5.6, f.find(x, z).off); return 0.0026 * Math.sin(z * 0.33 + x * 0.21) + 0.0018 * Math.sin(x * 0.57 - z * 0.24 + 2) + rough * (0.014 * Math.sin(x * 0.9 + z * 0.5) * Math.sin(z * 0.7 - x * 0.35) + 0.007 * Math.sin(x * 1.9 - z * 1.6)); },
    deepest(b) {
      met.box = null; let best = stand.posts.worst(b, 0), nx = met.nx, nz = met.nz;
      const wet = corners(b, dry); if (wet < best) { best = wet; nx = hit.nx; nz = hit.nz; met.box = null; met.what = 'earth'; }
      // Where the map ends. Hardly anybody gets that far.
      const over = Math.min(b.x - WEST, WEST + SIZE - b.x, b.z - NORTH, NORTH + SIZE - b.z) - 500; if (over < best) { best = over; const ex = b.x - WEST - SIZE / 2, ez = b.z - NORTH - SIZE / 2, ew = Math.abs(ex) > Math.abs(ez); nx = ew ? -Math.sign(ex) : 0; nz = ew ? 0 : -Math.sign(ez); hit.x = b.x; hit.z = b.z; met.box = null; met.what = 'earth'; }
      hit.nx = nx; hit.nz = nz; return best;
    },
    thin: (p) => stand.costs(p), fell: (p, x, z) => stand.fell(p, x, z),
    sight(ax, az, bx, bz) { for (let i = 1; i <= 12; i++) { const t = i / 12, x = ax + (bx - ax) * t, z = az + (bz - az) * t; for (const h of stand.houses) if (Math.abs(h.x - x) + Math.abs(h.z - z) < 60 && pointBox(x, z, h) < 0.45) return (i - 1) / 12; } return 1; },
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
  private f = new Finder(); private q: Spot = { x: 0, y: 0, z: 0, yaw: 0, k: 0, rise: 0 }; private out: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, careful: true }; private wish = 0; private stuck = 0; private back = 0;
  indicators() { return NONE; }
  controls(s: CarState, fr: Frame): Controls {
    const { out, q } = this, size = s.size ?? HERO, own = s.nature ?? NATURE, L = size.wheelbase, dt = fr.dt || 1 / 60, v = s.speed, w = Math.abs(v), place = this.f.find(s.position.x + (Math.sin(s.yaw) * L) / 2, s.position.z + (Math.cos(s.yaw) * L) / 2);
    const here = place.s, dir = Math.cos(turn(at(here, q).yaw, s.yaw)) >= 0 ? 1 : -1, flip = dir < 0 ? Math.PI : 0, err = turn(q.yaw + flip, s.yaw), off = LANE - place.d * dir;
    // The bend a moment ahead, because the wheel takes its time, and a gentle pull back to the lane.
    const k0 = at(here + dir * (w * 0.34 + 0.3), q).k * dir, lane = k0 / (1 + k0 * LANE), reach = 2.4 + 0.5 * w, k = lane + off * -1 / (reach * reach) - (1.7 * Math.sin(err)) / reach; out.steer = clamp(Math.atan(L * k) / lockAt(w, L), -1, 1);
    let want = 0; for (const c of SCENES) want += STROLL[c.id] * share(c.id, here); if (Math.abs(err) > 0.7) want = 2; for (let m = 2; m < 120; m += 4) { const b = Math.abs(at(here + dir * m, q).k); if (b > 0.006) want = Math.min(want, Math.sqrt(1.8 / b + 2 * 0.95 * Math.max(0, m - 4))); }
    const a = w < want ? 1.35 * (1 - (w / want) ** 4) : Math.max(-2.2, (want - w) * 1.1), hill = 9.81 * Math.sin(s.lie?.pitch ?? 0); this.wish = damp(this.wish, a, a < this.wish ? 0.1 : 0.25, dt);
    const need = this.wish + hill + drag(w, 1), ease = -(this.wish + hill + drag(w, 0)); out.throttle = need > 0 && ease < 0 ? clamp(need / (pull(w) * own.pull), 0, 0.9) : 0; out.brake = ease > 0.15 ? clamp(ease / (BRAKE * own.brake), 0, 1) : 0; out.handbrake = false; if (w < 0.4 && !out.brake) out.throttle = Math.max(out.throttle, 0.3);
    // Left across the road by the player, nose in the grass: back a little, then round.
    this.stuck = w < 0.15 ? this.stuck + dt : 0; if (this.stuck > 2.5) { this.back = 2.6; this.stuck = 0; } if (this.back > 0) { this.back -= dt; out.throttle = 0; out.brake = 0.7; out.steer = -out.steer; } return out;
  }
}
const NONE = { left: false, right: false };

/** All a map has to tell about its road. */
export function createRoads(land: Land, stand = new Stand(land)): Roads {
  const bed = createBed(land, stand), back: Place = { s: 0, d: 0, off: 0 }, f = new Finder(), water = { off: 0, y: 0, i: 0 }, heard = { wild: { trees: 0, water: 0, high: 0 } };
  return {
    start: START, bed, stage: createStage(land, bed), dark: false, driver: () => new RoadPilot(), nameAt: (x, z) => SCENES[sceneAt(f.find(x, z).s)].name,
    lane(x, z, yaw, cars) {
      nearest(x, z, back, NaN, 120); if (back.off === Infinity) nearest(x, z, back, NaN, SIZE); const dir = Math.cos(turn(at(back.s).yaw, yaw)) >= 0 ? 1 : -1;
      for (let m = 0; ; m += 6) { const p = at(back.s + m * dir), q = { x: p.x + Math.cos(p.yaw) * LANE * dir, z: p.z - Math.sin(p.yaw) * LANE * dir, yaw: p.yaw + (dir < 0 ? Math.PI : 0) }; if (m > 300 || !cars.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 8)) return q; }
    },
    heard(s) { const { x, z } = s.position, here = f.find(x, z).s, lake = lakeAt(x, z), { wild } = heard; riverAt(x, z, water); wild.trees = share('pines', here) + 0.7 * share('leaves', here); wild.high = share('pass', here); wild.water = Math.max(1 / (1 + (water.off / 16) ** 2), 0.35 * clamp(2.2 - lake, 0, 1)); return heard; },
  };
}
