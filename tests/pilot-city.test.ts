import { describe, expect, it } from 'vitest';
import { DESIGNS } from '../src/car';
import { tour } from './help/tour';

describe('the film driver in the living city', () => {
  it('drives twenty minutes through the living city without a scratch', () => {
    const s = tour({ minutes: 20 }); console.log('tour', { ...s, crossings: s.crossings.size });
    expect(s.kerb).toBeGreaterThan(0.8); expect(s.car).toBeGreaterThan(0.3); expect(s.person).toBeGreaterThan(0.25); expect(s.red).toBe(0); expect(s.still).toBeLessThan(70); expect(s.km).toBeGreaterThan(4); expect(s.top).toBeLessThan(33); expect(s.crossings.size).toBeGreaterThan(14); expect(s.reversed).toBeLessThan(9); // a step back from somebody who stands in front takes 2.2 s
  });
  it.each(DESIGNS.slice(1).map((d) => [d.id, d] as const))('drives %s as safely', (_id, car) => {
    const s = tour({ minutes: 8, car }); expect(s.kerb).toBeGreaterThan(0.6); expect(s.car).toBeGreaterThan(0.2); expect(s.person).toBeGreaterThan(0.25); expect(s.red).toBe(0); expect(s.still).toBeLessThan(70); expect(s.km).toBeGreaterThan(1.2);
  });
});
