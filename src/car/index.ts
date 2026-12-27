import type { CarEntry, CategoryEntry } from '../core/types';
import { RECIPES } from './materials';
import { buildCar } from './model';

export const CATEGORIES: CategoryEntry[] = [{ id: 'american-classics', name: 'American Classics' }];

export const CARS: CarEntry[] = [
  {
    id: 'cadillac-59', name: 'Cadillac Coupe', year: 1959, category: 'american-classics',
    line: 'Two tons of optimism with the tallest fins Detroit ever signed off.\nIt was never in a hurry, and it never needed to be.',
    facts: [{ label: 'Engine', value: '390 cu in V8' }, { label: 'Power', value: '325 hp' }, { label: 'Length', value: '5.72 m' }, { label: 'Weight', value: '2.2 t' }],
    paints: RECIPES.map(({ id, name, swatch }) => ({ id, name, swatch })),
    build: buildCar,
  },
];
