import type * as THREE from 'three/webgpu';

/** Yaw 0 faces -z (north), x is east, y is up. Metres and seconds everywhere. */

/** What a part of the world is told once a frame. */
export interface Frame {
  /** Seconds since the last frame, never more than 0.05. */
  dt: number;
  /** Seconds since the start. Stands still in photo mode. */
  t: number;
  /** Where the camera is. */
  eye: THREE.Vector3;
  /** Where the player's car is (the middle of the map when there is none). */
  focus: THREE.Vector3;
  /** The player's car, once there is one. */
  car: CarState | null;
  /** Footprints of everything else on the road, moving and parked. The traffic fills it every frame. */
  vehicles: Obstacle[];
  /** Everybody on foot who is on or near the road. The people fill it every frame. */
  walkers: Obstacle[];
  /** What the inside mirror shows while somebody looks out of the cabin: whoever leaves out what is behind the camera must not leave out this. */
  rear?: THREE.Frustum | null;
}

/** What a part gets to build itself with. */
export interface Kit {
  renderer: THREE.WebGPURenderer;
  quality: Quality;
  lamps: { add(spec: LampSpec): THREE.PointLight | THREE.SpotLight; power(light: THREE.PointLight | THREE.SpotLight, candela: number): void };
  /** The wet ground: a node with what the street reflects here. See `src/core/mirror.ts`. */
  mirror: { at(rough: any, normal: any): any };
  /** The live surroundings of the player's car, for `material.envNode`. It is taken from there; `env(true)` is for others near it. */
  probe: { env(other?: boolean): any; /** Shine taken off paint at flat angles, for the shader. */ filter?: any };
  /** The silvered face of the car's inside mirror, see `src/core/rear.ts`. */
  rear: { face(env: any): THREE.Material };
}

/** A plain box that stands in for something when bounced light is baked. Centre and full size. */
export interface Bounce {
  x: number; y: number; z: number; w: number; h: number; d: number;
  /** Linear albedo. */
  color: THREE.Color;
  /** Light it gives off, as linear radiance (a bright sign is about 2 to 6). */
  emissive?: THREE.Color;
}

/** Anything that is put into the world: buildings, the street, the people. */
export interface Part {
  object: THREE.Object3D;
  update?(f: Frame): void;
  /** Stand-ins for the light bake. Only big things and things that shine. */
  bounce?: Bounce[];
}

/**
 * Who sees what. A mesh is on layer ALL unless told otherwise.
 * - ALL: the camera and the wet road's mirror.
 * - FINE: the camera only. Small dressing nobody would miss in a reflection.
 * - PROBE: also drawn into the small live picture that the car's paint reflects, six times a frame.
 *   `mesh.layers.enable(LAYER.PROBE)` on big or shining things only, a handful of draw calls per part.
 * - CAST: what lamps see when they draw a shadow. `World.clear` puts everything with `castShadow` on it; something
 *   with many triangles should cast through a stand-in instead, see `cast.ts`.
 * - REAR: also seen in the car's inside mirror, which otherwise shows only what is on ALL. For wet ground, which reads the mirror of the street and so cannot be on ALL.
 * - BACK: nothing is on it. The camera that draws what the wet ground in the inside mirror reflects has it, so that the traffic knows it from others.
 */
export const LAYER = { ALL: 0, FINE: 1, PROBE: 3, CAST: 4, REAR: 5, BACK: 6 } as const;

/** A real lamp. Hundreds are fine: they are clustered, so a pixel pays only for those that reach it. */
export interface LampSpec {
  at: readonly [number, number, number];
  color: THREE.ColorRepresentation;
  /** Candela. A street lamp is about 350, a shop window 60, a small sign 15. */
  power: number;
  /** Metres after which it is gone. Keep it honest: it is what a lamp costs. */
  reach: number;
  /** Makes it a spot: where it points, half-angle in radians, softness of the edge 0..1. */
  cone?: { to: readonly [number, number, number]; angle: number; soft?: number };
  /** May be handed a real shadow when the car comes near. For street lamps. Needs `cone`. */
  hero?: boolean;
}

export type Quality = 'low' | 'medium' | 'high' | 'ultra';

/** The lens and the film. All of it can be changed while running. */
export interface Look {
  exposure: number;
  bloom: { strength: number; radius: number; threshold: number };
  saturation: number;
  contrast: number;
  /** Added to the darks and the lights, linear, small numbers. */
  shadows: THREE.ColorRepresentation;
  lights: THREE.ColorRepresentation;
  vignette: number;
  grain: number;
  /** 0 off, 1 like a 180 degree shutter at 60 frames. */
  motionBlur: number;
  /** Colour fringe towards the corners. */
  fringe: number;
  /** Depth of field: metres to the sharp plane, metres until fully soft, size of the discs (0 is off). */
  focus: { at: number; range: number; size: number };
}

/** What the player asks of the car, each -1..1 or 0..1. */
export interface Controls {
  throttle: number; brake: number; steer: number; handbrake: boolean;
  /** Only for the film driver: the car also brakes by itself for people, cars and kerbs, and stays on the road. A player's car does what it is told. */
  careful?: boolean;
}

/** How a car drives and sounds. The defaults are the Cadillac (`NATURE` in `drive/car.ts`). */
export interface Nature {
  /** Pulls and brakes this many times as hard as the Cadillac. */ pull: number; brake: number;
  /** As fast as it goes, m/s. */ top: number;
  /** How hard the tyres hold sideways, m/s2. Less of it slides sooner. */ grip: number;
  /** How much the body squats, dips, leans and floats: 1 is a sofa, 0.3 a sports car. */ soft: number;
  /** Turns of the engine a minute at rest and flat out, and how loud it is (1 is the Cadillac). */ idle: number; full: number; loud: number;
  /** How fast each gear goes before the engine has given all, m/s. */ gears: readonly number[];
  /** A change of gear: how long it takes (s), how much of the pull is gone meanwhile, and how hard it goes in: 0 is an automatic in oil, 1 a lever that is slammed. */ shift: { time: number; cut: number; hard: number };
  /** Recordings of its engine, by name, see `TAPES` in `drive/sound.ts`. Without one, or until it is loaded, the engine is made up. */ tape?: string;
}

/** One blow the car got. Everything that shows or sounds it compares `n` with the last one it knew. */
export interface Bang {
  /** Goes up by one with every blow. */ n: number;
  /** How much speed it cost, m/s: 1 is a nudge, 4 hurts, 12 is a wall. */ force: number;
  /** Where on the ground, and which way the blow pushed the car. */ x: number; z: number; nx: number; nz: number;
  /** `wood` is a tree, a fence or a hut, `earth` a bush, a shore or a steep bank: neither throws sparks. */
  what: 'wall' | 'post' | 'car' | 'kerb' | 'wood' | 'earth';
}

/** How the car moves, read by everything that looks or listens. */
export interface CarState {
  /** On the ground, midway between the axles. */
  position: THREE.Vector3;
  yaw: number;
  /** Along the way it faces, m/s; negative is backwards. */
  speed: number;
  /** Radians, + is left. */
  steer: number;
  /** How far the wheels have turned, radians. */
  spin: number;
  /** The body on its springs: radians and metres. Nose up is +pitch, leaning to the right is +roll. */
  pitch: number; roll: number; heave: number;
  throttle: number; brake: number; reverse: boolean;
  /** 0..1 idle to full. */
  rpm: number; gear: number;
  /** 0..1, how much of the pull is gone because the gear is being changed. */
  cut?: number;
  // `Drive` always fills in what follows; a state written by hand (labs, tests) may leave it out and then nothing slides.
  /** Sideways speed of the back axle, m/s, + is left. More than about 1 is a slide. */
  slide?: number;
  /** 0..1, how much the back tyres have let go, sliding, locked or spinning. This is what smokes and squeals. */
  slip?: number;
  /** How far the back wheels have turned, radians: in a burnout more than `spin`, locked less. */
  spinRear?: number;
  /** 0..1, how hard the body scrapes along something right now. */
  scrape?: number;
  /** The last blow. */
  bang?: Bang;
  /** 0 on a road .. 1 on a meadow. */
  loose?: number;
  /** How the ground under the car lies, radians, same signs as `pitch` and `roll`: on a kerb or a hill. Its height is `position.y`. */
  lie?: { pitch: number; roll: number };
  /** Of the car this is; the Cadillac's when left out. `Drive` fills them in, so whoever sees the state knows the size and temper too. */
  size?: CarModel['size']; nature?: Nature;
}

/** The lamps of a car. */
export interface CarLights { head: boolean; brake: boolean; reverse: boolean; left: boolean; right: boolean }

/** Something with a footprint that cars and people keep clear of. */
export interface Obstacle {
  x: number; z: number; yaw: number; halfW: number; halfL: number; speed: number;
  /** What a crash did to it, for things that can be pushed away: m/s over the ground and radians a second, on top of `speed`. `Drive` adds to it when the player's car hits it; its owner (the traffic) moves it and lets it die down. Without it, it stands like a rock. */
  knock?: { x: number; z: number; spin: number };
}

/** A model of a car the player can drive. Origin on the ground, midway between the axles, facing -z. */
export interface CarModel {
  root: THREE.Object3D;
  /** Sizes the driving needs, metres. */
  size: { length: number; width: number; height: number; wheelbase: number; track: number; wheelRadius: number; frontOverhang: number };
  /** Moves wheels and body to match. */
  pose(state: CarState): void;
  setLights(lights: CarLights): void;
  setPaint(id: string): void;
  /** Points in the car's own space. `eye` is the driver's, `bonnet` a good place for a camera. */
  anchors: { headlamps: THREE.Vector3[]; taillamps: THREE.Vector3[]; exhausts: THREE.Vector3[]; eye: THREE.Vector3; bonnet: THREE.Vector3 };
  /** Puts a driver behind the wheel. The maps ask for it; in the showroom the car stands empty, so that one can look at it. */
  board?(): Promise<void>;
  /** The picture is now taken from the driver's own eyes, or no longer. */
  inside?(on: boolean): void;
  /** The glass of the inside mirror, for `World.rear`. */
  mirror?: THREE.Mesh;
  /** Once a frame, after `pose`. */
  update?(f: Frame): void;
}

export interface Paint { id: string; name: string; /** For swatches in the interface. */ swatch: string; /** The other colour of a two-tone car. */ second?: string }

export interface CarEntry {
  id: string; name: string; year: number; category: string;
  /** Two short lines for the garage. */
  line: string;
  facts: { label: string; value: string }[];
  paints: Paint[];
  size: CarModel['size'];
  /** Only what differs from the Cadillac. */
  nature?: Partial<Nature>;
  /** Garage views that this car needs elsewhere, and the name of the one called "Fins". */
  views?: { labels?: { fins?: string }; shots?: Partial<Record<'whole' | 'front' | 'fins' | 'wheel' | 'cabin', { to?: [number, number, number]; angle?: number; up?: number; far?: number; fov?: number }>> };
  build(kit: Kit): Promise<CarModel>;
}

export interface CategoryEntry { id: string; name: string }

export interface MapEntry { id: string; name: string; place: string; line: string }

/** The other cars. Drawn with instances, moved by the traffic. */
export interface Fleet extends Part {
  kinds: { id: string; halfW: number; halfL: number; wheelbase: number; /** How common it is. */ weight: number; /** May stand at the kerb. */ parks: boolean }[];
  /** Puts parked cars down, once. */
  park(cars: { kind: number; x: number; z: number; yaw: number; seed: number }[]): void;
  /** Moves a parked car that somebody has hit: its place in the list given to `park`, and where it stands now. */
  move(parked: number, x: number, z: number, yaw: number): void;
  /** A car that moves. Returns its number. */
  add(kind: number, seed: number): number;
  place(car: number, x: number, z: number, yaw: number, steer: number, spin: number, lights: { brake: boolean; left: boolean; right: boolean }): void;
}
