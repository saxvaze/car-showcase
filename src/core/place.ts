import type { Bed } from '../drive/bed';
import type { Heard } from '../drive/sound';
import type { Stage } from '../motion/cinema';
import type { CarEntry, CarLights, CarModel, CarState, Controls, Frame, Obstacle, Part } from './types';
import type { World } from './world';
import type * as THREE from 'three/webgpu';

/** Somebody who drives the car for the film. */
export interface Driver { controls(s: CarState, f: Frame): Controls; indicators(): { left: boolean; right: boolean } }

/** What a map tells the car, the cameras and the film about its roads. */
export interface Roads {
  start: { x: number; z: number; yaw: number };
  /** What the corner of the screen says here. */
  nameAt(x: number, z: number): string;
  driver(): Driver;
  /** The nearest place in a lane with room for a car, for somebody who has to be back on the road; facing about the way the car did where it can. */
  lane(x: number, z: number, yaw: number, cars: readonly Obstacle[]): { x: number; z: number; yaw: number };
  /** Left out: the city's. */
  bed?: Bed; stage?: Stage;
  /** Headlamps are on when the drive begins. */
  dark: boolean;
  /** What there is to hear besides the car. */
  heard?(s: CarState): Partial<Heard>;
}

/** A finished map with a car on it. */
export interface Place {
  world: World; car: CarModel;
  /** What is driving: its name, size and temper. */
  entry: CarEntry;
  /** Puts another car on the road, or only another colour on this one. */
  setCar(entry: CarEntry, paint: string): Promise<void>;
  /** What the lamps of the car throw on the road. */
  lights: { update(s: CarState, on: CarLights, eye?: THREE.Vector3): void };
  roads?: Roads;
  people?: Part & { onFlash?: (at: THREE.Vector3) => void };
  /** Puts cars that were shoved about back to their kerbs, for a cut. */
  tidy?(): void;
  train?: { z: number; on: boolean };
  /** Milliseconds each step of building took. */
  took: Record<string, number>;
}
