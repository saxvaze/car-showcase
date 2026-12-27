import type { CarEntry, CategoryEntry } from '../core/types';
import { entryOf, type Design } from './assemble';
import { cadillac59 } from './cadillac-59';
import { cobra427 } from './cobra-427';

/** Tabs in the garage. */
export const CATEGORIES: CategoryEntry[] = [{ id: 'american-classics', name: 'American Classics' }];

/** Every car, in the order of the garage. A new one is one more line here; docs/adding-a-car.md says how to make it. */
export const DESIGNS: Design[] = [cadillac59, cobra427];
export const CARS: CarEntry[] = DESIGNS.map(entryOf);
