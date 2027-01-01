import { describe, expect, it } from 'vitest';
import { along, at, BEGINS, GAP, LENGTH, nearest, sceneAt, SCENES, share, START } from '../src/country/course';

const all = Array.from({ length: Math.floor(LENGTH) }, (_, s) => at(s));

describe('the country road', () => {
  it('is one long road that closes without a step', () => {
    expect(LENGTH).toBeGreaterThan(6500); expect(LENGTH).toBeLessThan(11000); const a = at(LENGTH - 0.01), b = at(0);
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.05); for (let i = 1; i < all.length; i++) expect(Math.hypot(all[i].x - all[i - 1].x, all[i].z - all[i - 1].z)).toBeCloseTo(1, 1);
  });
  it('has straights, light bends and hairpins the longest car gets round in one go', () => {
    const k = all.map((p) => Math.abs(p.k)); expect(Math.max(...k)).toBeLessThan(1 / 13); expect(k.filter((v) => v > 1 / 22).length).toBeGreaterThan(60); expect(k.filter((v) => v < 1 / 2000).length / k.length).toBeGreaterThan(0.2);
    for (let i = 1; i < all.length; i++) expect(Math.abs(all[i].k - all[i - 1].k)).toBeLessThan(0.006);
  });
  it('goes up and down, never steeper than a real mountain road', () => { const y = all.map((p) => p.y), up = all.map((p) => p.rise); expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(80); expect(Math.max(...up)).toBeGreaterThan(0.05); expect(Math.max(...up.map(Math.abs))).toBeLessThan(0.1); });
  it('never comes too close to itself', () => { for (let i = 0; i < all.length; i += 5) for (let j = i + 60; j < all.length; j += 5) if (LENGTH - j + i > 60) expect(Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z)).toBeGreaterThan(26); });
  it('finds the nearest place, with and without a hint', () => {
    const out = { s: 0, d: 0, off: 0 }; for (let s = 3.3; s < LENGTH; s += 41.7) for (const d of [-4, -1.75, 0, 3]) { const p = at(s), x = p.x + Math.cos(p.yaw) * d, z = p.z - Math.sin(p.yaw) * d; for (const hint of [NaN, s + 6]) { nearest(x, z, out, hint); expect(Math.abs(along(s, out.s))).toBeLessThan(0.3); expect(out.d).toBeCloseTo(d, 1); } }
    expect(nearest(5000, 5000, out).off).toBe(Infinity);
  });
  it('passes five scenes in order', () => { expect([...BEGINS].sort((a, b) => a - b)).toEqual([...BEGINS]); BEGINS.forEach((s, i) => { expect(sceneAt(s + 5)).toBe(i); expect(share(SCENES[i].id, s + 200)).toBe(1); }); expect(sceneAt(START.s)).toBe(0); expect(GAP).toBeCloseTo(1, 2); });
});
