import { expect, it } from 'vitest';
import { Pace } from '../src/core/pace';
const run = (p: Pace, s: number, frame: number, gpu: number | null) => { for (let t = 0; t < s; t += frame) p.update(frame, gpu); return p.ease; };
it('leaves a quick computer alone', () => expect(run(new Pace(), 60, 1 / 60, 8)).toBe(1));
it('draws less when the graphics chip is too slow, but not without end', () => { const p = new Pace(); expect(run(p, 5, 1 / 40, 22)).toBeLessThan(0.9); expect(run(p, 120, 1 / 40, 22)).toBeCloseTo(0.4, 5); });
it('comes back up when there is time to spare', () => { const p = new Pace(); run(p, 20, 1 / 40, 22); expect(run(p, 120, 1 / 60, 7)).toBe(1); });
it('ignores a tab that was asleep', () => { const p = new Pace(); for (let i = 0; i < 50; i++) p.update(3, 30); expect(p.ease).toBe(1); });
