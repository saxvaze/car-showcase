import { expect, it } from 'vitest';
import { tiles } from '../src/city/light';
import { LOTS } from '../src/city/plan';
it('cuts ground and lower walls into a sensible number of pieces for the light bake', () => {
  const t = tiles(), ground = t.filter((p) => p.n[1] === 1); expect(LOTS.length).toBeGreaterThan(20);
  expect(ground.length).toBeGreaterThan(5000); expect(t.length).toBeLessThan(40000); expect(t.every((p) => [p.x, p.y, p.z, p.w, p.h, p.d].every(Number.isFinite))).toBe(true);
}, 8000);
