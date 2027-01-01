import { expect, it } from 'vitest';
import { Beat, Pace } from '../src/core/pace';
const run = (p: Pace, s: number, frame: number, gpu: number | null) => { for (let t = 0; t < s; t += frame) p.update(frame, gpu); return p.ease; };
it('leaves a quick computer alone', () => expect(run(new Pace(), 60, 1 / 60, 8)).toBe(1));
it('draws less when the graphics chip is too slow, but not without end', () => { const p = new Pace(); expect(run(p, 5, 1 / 40, 22)).toBeLessThan(0.9); expect(run(p, 120, 1 / 40, 22)).toBeCloseTo(0.5, 5); });
it('comes back up when there is time to spare', () => { const p = new Pace(); run(p, 20, 1 / 40, 22); expect(run(p, 120, 1 / 60, 7)).toBe(1); });
it('ignores a tab that was asleep', () => { const p = new Pace(); for (let i = 0; i < 50; i++) p.update(3, 30); expect(p.ease).toBe(1); });

/** Pictures a second on a screen of `hz`; `skip` says which beats the browser leaves out. */
const beats = (hz: number, skip: (i: number) => boolean = () => false) => { const b = new Beat(), drawn: number[] = []; for (let i = 0; i < hz * 4; i++) if (!skip(i) && b.due(5 + i / hz) && i >= hz * 2) drawn.push(i); return { rate: drawn.length / 2, gaps: new Set(drawn.slice(1).map((x, i) => x - drawn[i])) }; };
it('draws about sixty pictures a second on every screen, evenly spaced', () => { for (const [hz, rate] of [[30, 30], [60, 60], [75, 75], [100, 50], [120, 60], [144, 72], [165, 55], [180, 60], [240, 60]]) { const b = beats(hz); expect(Math.abs(b.rate - rate), `${hz} Hz`).toBeLessThanOrEqual(1); expect(b.gaps.size, `${hz} Hz`).toBe(1); } });
it('keeps the rate when the browser leaves out a beat now and then', () => { const b = beats(180, (i) => i % 7 === 3); expect(b.rate).toBeGreaterThan(50); expect(b.rate).toBeLessThan(64); });
