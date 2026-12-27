import type { Form } from './body';
import type { Lod } from './build';
import { CAB, cab } from './cab';
import { CROSSOVER, crossover } from './crossover';
import type { Model } from './model';
import { SEDAN, sedan } from './sedan';
import { SUV, suv } from './suv';
import { VAN, van } from './van';

export interface Kind { id: string; form: Form; build(lod: Lod): { solid: Model; glass: Model }; /** How common it is. */ weight: number; /** May stand at the kerb. */ parks: boolean }
export const KINDS: Kind[] = [
  { id: 'cab', form: CAB, build: cab, weight: 3, parks: false },
  { id: 'sedan', form: SEDAN, build: sedan, weight: 3, parks: true },
  { id: 'suv', form: SUV, build: suv, weight: 2, parks: true },
  { id: 'crossover', form: CROSSOVER, build: crossover, weight: 3, parks: true },
  { id: 'van', form: VAN, build: van, weight: 1, parks: true },
];
/** Metres within which a car gets its full shape, at most how many do, and how many simple ones the eye, the wet road and each shadow see. */
export const LIMIT = { near: 30, most: 12, seen: 100, wet: 44, cast: 20 };
/** The footprint round the origin that covers the whole car. */
export const hullOf = (f: Form) => { const w = Math.max(...f.wide.map((p) => p[1])) + Math.max(...f.flare), front = Math.max(...f.front.map((p) => p[1])), rear = -Math.min(...f.rear.map((p) => p[1])); return { halfW: w + 0.02, halfL: Math.max(front, rear) + 0.02 }; };
