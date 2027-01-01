import { describe, expect, it } from 'vitest';
import { held, KNEE, TOP } from '../src/core/shine';

describe('shine of car paint', () => {
  it('leaves ordinary paint as it is', () => { for (const x of [0, 0.1, 0.3, KNEE]) expect(held(x)).toBe(x); });
  it('never makes a white patch, however strong the lamp', () => { for (const x of [5, 150, 40000]) expect(held(x)).toBeLessThanOrEqual(TOP); });
  it('keeps brighter things brighter, without a step', () => { for (let x = 0; x < 5; x += 0.01) { expect(held(x + 0.01)).toBeGreaterThan(held(x)); expect(held(x + 0.01) - held(x)).toBeLessThan(0.0101); } });
});
