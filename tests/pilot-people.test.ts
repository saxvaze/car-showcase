import { describe, expect, it } from 'vitest';
import { tour } from './help/tour';

describe('the film driver among people', () => {
  it('never freezes in front of the people of the game', () => {
    // This very evening once ended on a zebra, nose to nose with somebody, for thirteen minutes.
    const s = tour({ minutes: 22, seed: 2, real: true }); expect(s.still).toBeLessThan(45); expect(s.person).toBeGreaterThan(0); expect(s.car).toBeGreaterThan(0.1); expect(s.red).toBe(0); expect(s.km).toBeGreaterThan(4.5);
  });
});
