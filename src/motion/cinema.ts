import type * as THREE from 'three/webgpu';
import { AVENUES, BLOCKS, EL, LAMPS, STOP_AV, STOP_ST, STREETS, TOUR, WAY, kerbAt, lightsAt, nodeAt, type Node, type Side } from '../city/plan';
import { clamp, damp, lerp, rng, turn } from '../core/math';
import type { CarModel, CarState, Frame, Look, Obstacle } from '../core/types';
import { HERO, pointBox, type Size } from '../drive/shape';

/** What the road does next, as far as a film crew has to know. */
export interface Ahead { way: Side; /** On its lane, not in a bend. */ straight: boolean; /** Metres until it leaves this line. */ run: number; /** 1 left, -1 right. */ bend: number; /** Seconds until it has to stand at a light. */ halt: number; /** x of the avenue or z of the street it is on. */ road: number }
const ORDER: Side[] = ['n', 'w', 's', 'e'];
const wayTo = (a: Node, b: Node): Side => (a.col === b.col ? (b.row < a.row ? 'n' : 's') : b.col > a.col ? 'e' : 'w');
/** The tour again as "coming from here to there, go on to". */
const NEXT = new Map(TOUR.map(([c, r], i) => { const a = TOUR[(i + 1) % TOUR.length], b = TOUR[(i + 2) % TOUR.length]; return [`${c}${r}${a}`, nodeAt(b[0], b[1])] as const; }));

export function foresee(x: number, z: number, yaw: number, speed: number, t: number, size: Size = HERO): Ahead {
  const NOSE = size.wheelbase / 2 + size.frontOverhang;
  const way = ORDER.reduce((a, b) => (Math.abs(turn(yaw, WAY[b].yaw)) < Math.abs(turn(yaw, WAY[a].yaw)) ? b : a)), step = WAY[way], ns = step.x === 0, near = (list: { at: number }[], v: number) => list.reduce((a, r, i) => (Math.abs(r.at - v) < Math.abs(list[a].at - v) ? i : a), 0);
  const line = ns ? near(AVENUES, x) : near(STREETS, z), rows = ns ? STREETS : AVENUES, along = ns ? z * step.z : x * step.x, sign = ns ? step.z : step.x, stop = ns ? STOP_AV : STOP_ST, road = ns ? AVENUES[line].at : STREETS[line].at;
  const node = (i: number) => (ns ? nodeAt(line, i) : nodeAt(i, line)), straight = Math.abs(turn(yaw, step.yaw)) < 0.05 && Math.abs((ns ? x : z) - road) < 9;
  let i = sign > 0 ? rows.findIndex((r) => r.at * sign > along - 2) : rows.length - 1 - [...rows].reverse().findIndex((r) => r.at * sign > along - 2), run = 0, halt = Infinity, bend = 0; const v = Math.max(speed, 3.5);
  if (i < 0 || i >= rows.length) return { way, straight, run: 0, bend: 0, halt, road };
  for (let k = 0; k < 4; k++) {
    const line = rows[i].at * sign - along - stop - NOSE; run = Math.max(0, line + 1);
    if (line > -1.5 && k < 2 && halt === Infinity) { const l = lightsAt(node(i), t + Math.max(0, line) / v); if ((ns ? l.av : l.st) !== 'green') halt = Math.max(0, line) / v; }
    const from = i - sign; if (from < 0 || from >= rows.length) break; const to = NEXT.get(`${node(from).col}${node(from).row}${[node(i).col, node(i).row]}`); if (!to) break;
    const then = wayTo(node(i), to); if (then !== way) { bend = turn(step.yaw, WAY[then].yaw) > 0 ? 1 : -1; break; } i += sign; if (i < 0 || i >= rows.length) break; run = Math.max(0, rows[i].at * sign - along - stop - NOSE);
  }
  return { way, straight, run, bend, halt, road };
}

/** The car as the crew sees it. */
export interface Car { /** Height and lie of the road under it, where it is not flat. */ y?: number; climb?: number; bank?: number; x: number; z: number; yaw: number; v: number; pitch: number; roll: number; heave: number; size?: Size; /** Where a camera can be bolted on, in the car's own space. */ bonnet?: { y: number; z: number } }
/** Where the camera is and what it looks at, before the operator's hands. */
export interface Pose { x: number; y: number; z: number; tx: number; ty: number; tz: number; /** Metres to the sharp plane; 0 is the thing looked at. */ focus: number }
/** One take: chosen once, then only its age changes. */
export interface Take { shot: ShotName; side: number; dur: number; from: Car; ahead: Ahead; seed: number; stage?: Stage }
/** What the crew has to know of a map: where the road goes, where a camera can stand, and how high the ground is there. Heights of shots are always above the ground. */
export interface Stage {
  foresee(x: number, z: number, yaw: number, speed: number, t: number, size?: Size): Ahead;
  free(x: number, y: number, z: number, vehicles: readonly Obstacle[], later?: number): boolean;
  /** Nothing of the land between the lens and the car. */ open?(p: Pose, c: Car): boolean;
  /** A point further down the road: `across` metres to the right of its middle, `on` metres ahead of the car. */ spot(from: Car, ahead: Ahead, across: number, on: number): readonly [number, number];
  /** Middle of the road to where a camera stands beside it, metres. */ half(a: Ahead): number;
  /** Where the car is after that many metres. */ roll(c: Car, metres: number): Car;
  height?(x: number, z: number): number;
  /** Shots that make no sense here. */ without?: readonly ShotName[];
}
export type ShotName = 'low' | 'lead' | 'wheel' | 'bonnet' | 'crane' | 'kerb' | 'tail' | 'long' | 'towers' | 'arc';

interface Shot {
  /** Millimetres on a 24 x 36 film. */ lens: number;
  /** How deep the sharp zone is, as a share of its distance, and how big the discs behind it get. */ deep: number; blur: number;
  /** How restless the hands are, metres and radians. */ hand: [number, number];
  /** Shortest and longest take, seconds. */ long: [number, number];
  /** Stands in the street instead of going with the car. */ fixed?: boolean;
  /** Looks along the car's axis, so the next take may change sides. */ neutral?: boolean;
  /** Bolted to the body, so it nods with it. */ bolted?: boolean;
  /** 0: not now. Otherwise how much the moment asks for it. */ want(a: Ahead, v: number): number;
  place(take: Take, age: number, car: Car, out: Pose): void;
}
/** From the car's space (x right, y up, z back) into the street. */
const put = (c: Car, x: number, z: number): [number, number] => { const s = Math.sin(c.yaw), k = Math.cos(c.yaw); return [c.x + x * k + z * s, c.z - x * s + z * k]; };
const ride = (c: Car, o: Pose, x: number, y: number, z: number, tx: number, ty: number, tz: number, focus = 0) => { [o.x, o.z] = put(c, x, z); [o.tx, o.tz] = put(c, tx, tz); o.y = y; o.ty = ty; o.focus = focus; };
const ease = (t: number) => { const x = clamp(t, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
const moving = (a: Ahead, v: number, s: number) => v > 3 && a.halt > s;

export const SHOTS: Record<ShotName, Shot> = {
  low: { lens: 32, deep: 2.6, blur: 1.5, hand: [0.014, 0.0022], long: [5.5, 8], want: (a, v) => (moving(a, v, 2.5) ? 1.1 : 0), place: (k, s, c, o) => { const t = ease(s / k.dur); ride(c, o, k.side * lerp(2.15, 1.75, t), lerp(0.5, 0.74, t), lerp(7, 5.7, t), k.side * 0.2, 0.78, -1.2, 4.2); } },
  lead: { lens: 48, deep: 1.7, blur: 1.9, hand: [0.012, 0.0016], long: [5.5, 8], want: (a, v) => (moving(a, v, 3) ? 1.2 : 0), place: (k, s, c, o) => { const t = ease(s / k.dur); ride(c, o, k.side * lerp(2.5, 1.9, t), lerp(0.62, 0.86, t), -lerp(8.4, 7, t), k.side * -0.15, 0.68, -0.8, 5); } },
  wheel: { lens: 40, deep: 1.8, blur: 2, hand: [0.006, 0.0016], long: [5, 7], want: (a, v) => (v > 1.5 && a.halt > 4 ? 0.95 : 0.3), place: (k, s, c, o) => { // Half a circle around one hub: the front one from behind, or the back one from in front.
    const t = ease(s / k.dur), front = k.seed % 3 > 0, hub = ((front ? -1 : 1) * (c.size ?? HERO).wheelbase) / 2, z = front ? lerp(1.15, -1.5, t) : lerp(-1.3, 0.9, t); ride(c, o, k.side * lerp(2.75, 2.95, t), lerp(0.36, 0.5, t), hub + z, k.side * 0.9, 0.42, hub + z * 0.12); } },
  bonnet: { lens: 27, deep: 3, blur: 1.1, hand: [0.002, 0.001], long: [5, 7.5], neutral: true, bolted: true, want: (a, v) => (v > 3 ? 0.9 : 0), place: (k, s, c, o) => { const t = ease(s / k.dur), b = c.bonnet ?? { y: 1.12, z: -1 }; ride(c, o, k.side * 0.3, b.y + 0.08, b.z + 0.02 - t * 0.1, k.side * 0.12, lerp(0.72, 0.95, t), -8, 9); } },
  crane: { lens: 40, deep: 2.2, blur: 1.2, hand: [0.004, 0.0008], long: [6.5, 9], fixed: true, neutral: true, want: (a, v) => (moving(a, v, 9) && a.run > covers(v, 8) + 10 && Math.abs(a.road - EL.x) > 9 ? 1.5 : 0), place: (k, s, c, o) => { const t = ease(s / (k.dur * 0.94)); [o.x, o.z] = spot(k, 0.1, covers(k.from.v, k.dur) + lerp(4, 6.5, t)); o.y = lerp(15, 2.7, ease(s / (k.dur * 0.9))); follow(c, o, 0.75); } },
  kerb: { lens: 62, deep: 1.1, blur: 2, hand: [0.016, 0.0024], long: [5.5, 7.5], fixed: true, want: (a, v) => (moving(a, v, 9) && a.run > covers(v, 7) + 8 ? 1.7 : 0), place: (k, s, c, o) => { [o.x, o.z] = spot(k, k.side * (k.stage ?? STREETS_STAGE).half(k.ahead), covers(k.from.v, k.dur * 0.62) + 1.5); o.y = 0.92 + 0.05 * Math.sin(s * 0.7); follow(c, o, 0.72); } },
  tail: { lens: 70, deep: 1.3, blur: 2.2, hand: [0.007, 0.0012], long: [5, 6.5], want: (a, v) => (v < 2 || a.halt < 4 ? 1 : 0.6), place: (k, s, c, o) => { const t = ease(s / k.dur); ride(c, o, k.side * lerp(2.15, 1.75, t), lerp(0.84, 1, t), 5.55, k.side * lerp(0.96, 0.84, t), lerp(0.84, 0.92, t), 2.95); } },
  long: { lens: 135, deep: 0.5, blur: 2.4, hand: [0.01, 0.0007], long: [6, 9], fixed: true, neutral: true, want: (a, v) => (moving(a, v, 9) && a.run > covers(v, 8) + 22 ? 1.2 : 0), place: (k, s, c, o) => { [o.x, o.z] = spot(k, 0, covers(k.from.v, k.dur) + 18); o.y = 1.25; follow(c, o, 0.95); } },
  towers: { lens: 25, deep: 4, blur: 1, hand: [0.006, 0.0018], long: [5, 7], neutral: true, want: (a, v) => (v > 1 || a.halt < 3 ? 0.75 : 0.9), place: (k, s, c, o) => { const t = ease(s / k.dur); ride(c, o, k.side * 1.42, 1.08, 1.0, k.side * lerp(-0.9, 1.3, t), 1.08 + lerp(3.6, 5.2, t), -8, 26); } },
  arc: { lens: 38, deep: 1.9, blur: 1.8, hand: [0.012, 0.0018], long: [5, 8], want: (_a, v) => (v < 1.2 ? 1.4 : 0), place: (k, s, c, o) => { const t = ease(s / k.dur) * 0.75 + (s / k.dur) * 0.25, a = lerp(0.42, 1.12, t), far = lerp(6.3, 5.4, t); ride(c, o, k.side * Math.sin(a) * far, lerp(0.55, 1.05, t), -Math.cos(a) * far - 0.4, k.side * 0.1, 0.66, -0.35); } },
};
const spot = (k: Take, across: number, on: number) => (k.stage ?? STREETS_STAGE).spot(k.from, k.ahead, across, on);
/** Metres the middle line of a city street is to the right of the car. */
function middle({ x, z, yaw }: Car, a: Ahead) { return a.way === 'n' || a.way === 's' ? (a.road - x) * Math.cos(yaw) : -(a.road - z) * Math.sin(yaw); }
/** Looks at the car with some room in front of it. */
function follow(c: Car, o: Pose, y: number) { [o.tx, o.tz] = put(c, 0, -0.5); o.ty = y; o.focus = 0; }

const inside = (x: number, z: number) => BLOCKS.some((b) => x > b.inner.x0 && x < b.inner.x1 && z > b.inner.z0 && z < b.inner.z1 && b.kind !== 'promenade');
/** Whether a camera can be here: over the road, clear of kerbs, posts, the railway and everybody's paint. `later`: the others go on for that many seconds. */
export function free(x: number, y: number, z: number, vehicles: readonly Obstacle[], later = 0): boolean {
  if (!(y > 0.25) || inside(x, z) || kerbAt(x, z).d < 0.28) return false;
  if (Math.abs(x - EL.x) < EL.width / 2 + 1.5 && y > EL.under - 1.2 && y < EL.deck + 6) return false;
  if (LAMPS.some((l) => Math.abs(l.x - x) + Math.abs(l.z - z) < 6 && (Math.hypot(l.x - x, l.z - z) < 0.7 || (y > 6.5 && y < 10 && Math.hypot(l.x - Math.sin(l.yaw) * 1.4 - x, l.z - Math.cos(l.yaw) * 1.4 - z) < 2.2)))) return false;
  return y > 2.5 || vehicles.every((o) => Math.abs(o.x - x) + Math.abs(o.z - z) > 40 || pointBox(x + Math.sin(o.yaw) * o.speed * later, z + Math.cos(o.yaw) * o.speed * later, o) > 0.35);
}
/** Whether somebody else's car stands between the lens and ours. */
export function seen(p: Pose, c: Car, vehicles: readonly Obstacle[], later = 0): boolean {
  const n = 14; for (let i = 1; i < n; i++) { const t = i / n, x = lerp(p.x, c.x, t), z = lerp(p.z, c.z, t), y = lerp(p.y, 0.8, t); if (Math.hypot(x - c.x, z - c.z) < 3.4) break; if (y < 1.6 && vehicles.some((o) => Math.abs(o.x - x) + Math.abs(o.z - z) < 40 && pointBox(x + Math.sin(o.yaw) * o.speed * later, z + Math.cos(o.yaw) * o.speed * later, o) < 0.15)) return false; } return true;
}

/** Metres it covers in a time: a car that is slower than a stroll is about to pick up. */
const covers = (v: number, s: number) => { const more = clamp(7 - v, 0, 3.5), rise = 0.8; return v * s + (s * rise < more ? (rise * s * s) / 2 : more * (s - more / rise / 2)); };
/** Where the car will be if nothing special happens. Good up to the next bend. */
const later = (c: Car, s: number, halt: number, stage: Stage): Car => stage.roll(c, halt < s ? c.v * halt * 0.75 : covers(c.v, s));
/** The city: straight streets, and a camera just inside the kerb. */
export const STREETS_STAGE: Stage = {
  foresee, free, half: (a) => (a.way === 'n' || a.way === 's' ? 9.5 : 6), spot: (from, a, across, on) => put(from, middle(from, a) + across, -on),
  roll: (c, go) => ({ ...c, x: c.x - Math.sin(c.yaw) * go, z: c.z - Math.cos(c.yaw) * go, pitch: 0, roll: 0, heave: 0 }),
};
const at: Pose = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, focus: 0 };

/**
 * The next take: one that suits the coming seconds, was not seen lately, stays clear of everything for as long as it
 * lasts, and does not cross the line (the car must not suddenly drive the other way in the picture).
 */
export function choose(car: Car, ahead: Ahead, vehicles: readonly Obstacle[], line: number, recent: readonly ShotName[], r: () => number, stage: Stage = STREETS_STAGE): Take {
  let best: Take | null = null, most = -Infinity;
  for (const name of Object.keys(SHOTS) as ShotName[]) {
    const shot = SHOTS[name], want = shot.want(ahead, car.v); if (!want || stage.without?.includes(name) || recent.includes(name) || (shot.fixed && !ahead.straight)) continue;
    for (const side of line && !shot.neutral ? [line] : [-1, 1]) {
      const take: Take = { shot: name, side, dur: lerp(shot.long[0], shot.long[1], r()), from: { ...car }, ahead, seed: Math.floor(r() * 1e6), stage }; let ok = Infinity;
      if (!shot.bolted) for (let s = 0; s <= take.dur && ok === Infinity; s += 0.5) {
        const c = later(car, s, ahead.halt, stage); if (!shot.fixed && !ahead.straight ? s > 1 : car.v * s > ahead.run) break;
        shot.place(take, s, c, at); if (!stage.free(at.x, at.y, at.z, vehicles, s) || (name !== 'wheel' && name !== 'towers' && !(seen(at, c, vehicles, s) && (!stage.open || stage.open(at, c))))) ok = s;
      }
      // Beside the car there is less room on the inside of a bend.
      const bends = !ahead.straight || ahead.run < car.v * take.dur, tight = bends && !shot.neutral && ahead.bend === -side; if (ok !== Infinity) { if (shot.fixed || ok - 0.5 < 5) continue; take.dur = ok - 0.5; }
      // Picks in proportion to the weights, however many there are.
      const score = Math.log(r() + 1e-9) / (want * want * (tight ? 0.2 : 1)); if (score > most) { most = score; best = take; }
    }
  }
  // The bonnet is always free: nobody else can be there.
  return best ?? { shot: recent[0] !== 'bonnet' ? 'bonnet' : stage.without?.includes('towers') ? 'wheel' : 'towers', side: line || 1, dur: 5, from: { ...car }, ahead, seed: Math.floor(r() * 1e6), stage };
}

/** Height of the road's plane under the car, carried on to a point near it. */
const plane = (c: Car, x: number, z: number) => { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = x - c.x, dz = z - c.z; return (c.y ?? 0) - (dx * s + dz * k) * Math.tan(c.climb ?? 0) + (dx * k - dz * s) * Math.tan(c.bank ?? 0); };

/** A hand is never still: slow sway, breath, and a little nervousness. -1..1 */
const sway = (t: number, k: number) => Math.sin(t * 1.9 + k) * 0.5 + Math.sin(t * 3.7 + k * 2.3) * 0.26 + Math.sin(t * 7.9 + k * 4.1) * 0.13 + Math.sin(t * 13.3 + k * 7.7) * 0.06;
export const lensToFov = (mm: number) => (Math.atan(12 / mm) * 360) / Math.PI;

/** A film smears what rushes past, and that is half of its speed. Whoever drives wants to see where the road goes: the looks of the maps have far less. */
const SHUTTER = 0.7;
/** A film crew around the car. Call `update` every frame between `start` and `stop`. */
export class Cinema {
  /** What is running. */
  take: Take | null = null; age = 0;
  private recent: ShotName[] = []; private line = 0; private r = rng(1959); private kept: { focus: Look['focus']; fov: number; blur: number } | null = null; private stood = 0; private fresh = false;
  /** Of the car being filmed. */
  anchors: CarModel['anchors'] | null = null;
  private car: Car = { x: 0, z: 0, yaw: 0, v: 0, pitch: 0, roll: 0, heave: 0 }; private rig: Car = { ...this.car }; private pose: Pose = { ...at }; private aim = { x: 0, y: 0, z: 0, vx: 0, vz: 0, lx: 0, lz: 0 }; private slow = 0;
  constructor(readonly world: { camera: THREE.PerspectiveCamera; view: { look: Look } }, private stage: Stage = STREETS_STAGE) {}

  start(state: CarState) {
    const { camera, view: { look } } = this.world; this.kept ??= { focus: { ...look.focus }, fov: camera.fov, blur: look.motionBlur }; this.take = null; this.recent = []; this.line = 0; this.read(state);
    // The pipeline is rebuilt when the discs get a size, so it happens once, here.
    look.focus.size = 1.5;
  }
  stop() { const k = this.kept; if (!k) return; const { camera, view: { look } } = this.world; Object.assign(look.focus, k.focus); look.motionBlur = k.blur; camera.fov = k.fov; camera.updateProjectionMatrix(); this.kept = null; this.take = null; }

  private read(s: CarState) { const c = this.car; c.y = s.position.y; c.climb = s.lie?.pitch ?? 0; c.bank = -(s.lie?.roll ?? 0); c.x = s.position.x; c.z = s.position.z; c.yaw = s.yaw; c.v = s.speed; c.pitch = s.pitch; c.roll = s.roll; c.heave = s.heave; c.size = s.size; c.bonnet = this.anchors?.bonnet; }

  /** Development only: this shot now, whatever the moment asks for. */
  play(name: ShotName, side: number, state: CarState, f: Frame, dur = 7) { if (!this.kept) this.start(state); this.read(state); const ahead = this.stage.foresee(this.car.x, this.car.z, this.car.yaw, this.car.v, f.t, this.car.size); this.cut(f, ahead, { shot: name, side, dur, from: { ...this.car }, ahead, seed: 7, stage: this.stage }); }

  private cut(f: Frame, ahead: Ahead, take = choose(this.car, ahead, f.vehicles, this.line, this.recent, this.r, this.stage)) {
    const c = this.car, t = (this.take = take), shot = SHOTS[t.shot]; this.age = 0; this.stood = 0; this.fresh = true;
    this.recent = [t.shot, ...this.recent].slice(0, 4); this.line = shot.neutral ? 0 : t.side; Object.assign(this.rig, c); this.slow = c.v;
  }

  update(dt: number, state: CarState, f: Frame): void {
    if (!this.kept) this.start(state); const { camera, view: { look } } = this.world, c = this.car, { rig, pose, aim } = this; this.read(state); this.age += dt; this.stood = Math.abs(c.v) < 0.5 ? this.stood + dt : 0;
    let k = this.take, shot = k && SHOTS[k.shot]; const { stage } = this, ahead = stage.foresee(c.x, c.z, c.yaw, c.v, f.t, c.size);
    if (!k || !shot || this.age >= k.dur || (this.age > 3 && shot.fixed && this.stood > 1.2) || (this.age > 5 && k.shot === 'arc' && c.v > 3)) { this.cut(f, ahead); k = this.take!; shot = SHOTS[k.shot]; }
    // The crew has weight: it comes round a corner a moment after the car, and falls behind when the car pulls away.
    this.slow = damp(this.slow, c.v, 0.5, dt); rig.yaw += turn(rig.yaw, c.yaw) * (1 - Math.pow(0.5, dt / (shot.bolted ? 0.03 : 0.2))); rig.v = c.v; const trail = shot.bolted ? 0 : clamp((c.v - this.slow) * 0.45, -0.8, 0.8); rig.x = c.x + Math.sin(rig.yaw) * trail; rig.z = c.z + Math.cos(rig.yaw) * trail;
    shot.place(k, this.age, shot.fixed ? c : rig, pose);
    // Somebody comes into the way: a real crew would cut, so we do.
    if (!shot.bolted && this.age > 0.3 && !stage.free(pose.x, pose.y, pose.z, f.vehicles, 0.25)) { this.cut(f, ahead); k = this.take!; shot = SHOTS[k.shot]; shot.place(k, 0, c, pose); if (!shot.bolted && !stage.free(pose.x, pose.y, pose.z, f.vehicles, 0)) { this.take = k = { ...k, shot: 'bonnet', dur: 5 }; this.recent[0] = 'bonnet'; this.line = 0; shot = SHOTS.bonnet; shot.place(k, 0, c, pose); } }
    if (shot.bolted) pose.y += c.heave + 0.98 * Math.sin(c.pitch) - (pose.x - c.x) * Math.cos(c.yaw) * c.roll;
    if (stage.height) { if (shot.bolted) { pose.y += plane(c, pose.x, pose.z); pose.ty += plane(c, pose.tx, pose.tz); } else { pose.y += stage.height(pose.x, pose.z); pose.ty += Math.hypot(pose.tx - c.x, pose.tz - c.z) < 4 ? plane(c, pose.tx, pose.tz) : stage.height(pose.tx, pose.tz); } }
    // A pan has a beginning: the operator is a little late and a little smooth.
    if (this.fresh) { aim.x = aim.lx = pose.tx; aim.y = pose.ty; aim.z = aim.lz = pose.tz; aim.vx = -Math.sin(c.yaw) * c.v; aim.vz = -Math.cos(c.yaw) * c.v; }
    else if (shot.fixed && dt > 0) { const w = 6, wx = (pose.tx - aim.lx) / dt, wz = (pose.tz - aim.lz) / dt; aim.vx += (w * w * (pose.tx - aim.x) + 2 * w * (wx * 0.86 - aim.vx)) * dt; aim.vz += (w * w * (pose.tz - aim.z) + 2 * w * (wz * 0.86 - aim.vz)) * dt; aim.x += aim.vx * dt; aim.z += aim.vz * dt; aim.y = pose.ty; aim.lx = pose.tx; aim.lz = pose.tz; }
    else { aim.x = aim.lx = pose.tx; aim.y = pose.ty; aim.z = aim.lz = pose.tz; }
    const [slip, shake] = shot.hand, t = f.t, s = k.seed, rough = Math.min(1, Math.abs(c.v) / 9) * (shot.fixed ? 0 : 1), far = Math.hypot(aim.x - pose.x, aim.y - pose.y, aim.z - pose.z), tilt = far * shake * (1 + rough * 0.5);
    camera.position.set(pose.x + sway(t * 0.8, s) * slip, pose.y + sway(t * 0.9, s + 3) * slip * 0.7 + Math.sin(t * 47) * 0.0012 * rough, pose.z + sway(t * 0.8, s + 7) * slip);
    camera.lookAt(aim.x + sway(t, s + 1) * tilt, aim.y + sway(t * 1.1, s + 5) * tilt * 0.8, aim.z + sway(t, s + 9) * tilt); camera.rotateZ(sway(t * 0.6, s + 11) * 0.004);
    const fov = lensToFov(shot.lens * (shot.fixed ? 1 : 1 + 0.03 * ease(this.age / k.dur))); if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
    const sharp = pose.focus || far; look.focus.at = this.fresh ? sharp : damp(look.focus.at, sharp, 0.1, dt); look.focus.range = Math.max(1.6, look.focus.at * shot.deep); look.focus.size = shot.blur;
    // Between two takes nothing moves, so there is nothing to blur.
    look.motionBlur = this.fresh ? 0 : SHUTTER; this.fresh = false;
  }
}
