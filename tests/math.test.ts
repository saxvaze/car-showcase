import { describe, expect, it } from 'vitest';
import { clamp, damp, lerp, rng, smooth, turn } from '../src/core/math';

describe('numbers that look random', () => {
  it('are the same on every visit, and others for another seed', () => {
    const list = (seed: number) => { const r = rng(seed); return Array.from({ length: 50 }, () => r()); };
    expect(list(1976)).toEqual(list(1976)); expect(list(1976)).not.toEqual(list(1977));
    // The city, its people and its signs hang on this very row. Whoever changes it rebuilds New York.
    expect(list(1976).slice(0, 3).map((v) => +v.toFixed(6))).toEqual([0.961511, 0.610074, 0.043873]);
  });
  it('fill 0..1 evenly and never reach 1', () => {
    const r = rng(3), tens = new Array(10).fill(0); for (let i = 0; i < 20000; i++) { const v = r(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); tens[Math.floor(v * 10)]++; }
    for (const n of tens) expect(Math.abs(n - 2000)).toBeLessThan(250);
  });
  it('keep to what they are asked for, both ends included', () => {
    const r = rng(8), ints = new Set<number>(), picks = new Set<string>(); let yes = 0;
    for (let i = 0; i < 4000; i++) { ints.add(r.int(-1, 3)); picks.add(r.pick(['a', 'b', 'c'])); const v = r.range(5, 6); expect(v).toBeGreaterThanOrEqual(5); expect(v).toBeLessThan(6); if (r.chance(0.25)) yes++; }
    expect([...ints].sort((a, b) => a - b)).toEqual([-1, 0, 1, 2, 3]); expect(picks.size).toBe(3); expect(yes / 4000).toBeGreaterThan(0.21); expect(yes / 4000).toBeLessThan(0.29); expect(r.chance(0)).toBe(false); expect(r.chance(1)).toBe(true);
  });
});

describe('ways from one value to another', () => {
  it('clamps, mixes and eases', () => {
    expect([clamp(-1, 0, 2), clamp(1, 0, 2), clamp(3, 0, 2)]).toEqual([0, 1, 2]); expect(lerp(2, 6, 0.25)).toBe(3);
    expect([smooth(1, 3, 0), smooth(1, 3, 2), smooth(1, 3, 9)]).toEqual([0, 0.5, 1]); expect(smooth(0, 1, 0.1)).toBeLessThan(0.05);
  });
  it('covers half the way in the time it is told, at any frame rate', () => {
    expect(damp(0, 10, 0.3, 0.3)).toBeCloseTo(5, 9);
    for (const fps of [24, 60, 144]) { let v = 0; for (let i = 0; i < fps; i++) v = damp(v, 10, 0.3, 1 / fps); expect(v).toBeCloseTo(damp(0, 10, 0.3, 1), 6); }
    expect(damp(4, 10, 0.3, 0)).toBe(4);
  });
  it('turns the short way round, however often it went round before', () => {
    expect(turn(0.1, 6.2)).toBeCloseTo(6.1 - Math.PI * 2, 9); expect(turn(3, -3)).toBeCloseTo(Math.PI * 2 - 6, 9);
    const r = rng(2); for (let i = 0; i < 2000; i++) { const a = r.range(-40, 40), b = r.range(-40, 40), d = turn(a, b); expect(Math.abs(d)).toBeLessThanOrEqual(Math.PI + 1e-9); expect(Math.cos(a + d)).toBeCloseTo(Math.cos(b), 6); expect(Math.sin(a + d)).toBeCloseTo(Math.sin(b), 6); }
  });
});
