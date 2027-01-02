import { expect, it } from 'vitest';
import { Beat, Pace } from '../src/core/pace';
const run = (p: Pace, s: number, frame: number, gpu: number | null) => { for (let t = 0; t < s; t += frame) p.update(frame, gpu); return p.ease; };
it('leaves a quick computer alone', () => expect(run(new Pace(), 60, 1 / 60, 8)).toBe(1));
it('draws less when the graphics chip is too slow, but not without end', () => { const p = new Pace(); expect(run(p, 5, 1 / 40, 22)).toBeLessThan(0.9); expect(run(p, 120, 1 / 40, 22)).toBeCloseTo(0.5, 5); });
it('comes back up when there is time to spare', () => { const p = new Pace(); run(p, 20, 1 / 40, 22); expect(run(p, 120, 1 / 60, 7)).toBe(1); });
it('keeps the picture sharp while frames are on time, however busy the chip claims to be', () => { for (const gpu of [15, 16.5, 20]) expect(run(new Pace(), 120, 1 / 60, gpu), `${gpu} ms`).toBe(1); }); // a chip that saves power clocks itself down until it just makes it, and the time counts waiting for the processor
it('does not draw less when that cannot help: the chip is idle and the processor is late', () => expect(run(new Pace(), 30, 1 / 40, 6)).toBe(1));
it('notices when every second frame is missed', () => { const p = new Pace(); for (let i = 0; i < 300; i++) p.update(i % 2 ? 1 / 30 : 1 / 60, 20); expect(p.ease).toBeLessThan(0.9); });
it('does not mind a single hitch', () => { const p = new Pace(); for (let i = 0; i < 900; i++) p.update(i % 180 === 90 ? 0.1 : 1 / 60, 15); expect(p.ease).toBe(1); });
it('is content with the rate of the screen', () => { const p = new Pace(); for (let t = 0; t < 30; t += 1 / 50) p.update(1 / 50, 17, 1 / 50); expect(p.ease).toBe(1); });
it('finds its way back up with a busy chip too, and stops trying where it was too much', () => {
  // This computer manages 0.8 of the pixels in time, no more.
  const p = new Pace(); p.ease = 0.5; let falls = 0, high = 0; for (let t = 0; t < 600; t += 1 / 60) { const was = p.ease; p.update(was > 0.8 ? 1 / 40 : 1 / 60, was > 0.8 ? 21 : 15); if (p.ease < was) falls++; if (t > 300 && p.ease >= 0.6) high += 1 / 60; }
  expect(high).toBeGreaterThan(280); expect(falls).toBeLessThan(9);
});
it('ignores a tab that was asleep', () => { const p = new Pace(); for (let i = 0; i < 50; i++) p.update(3, 30); expect(p.ease).toBe(1); });

/** Pictures a second on a screen of `hz`; `skip` says which beats the browser leaves out. */
const beats = (hz: number, skip: (i: number) => boolean = () => false) => { const b = new Beat(), drawn: number[] = []; for (let i = 0; i < hz * 4; i++) if (!skip(i) && b.due(5 + i / hz) && i >= hz * 2) drawn.push(i); return { rate: drawn.length / 2, gaps: new Set(drawn.slice(1).map((x, i) => x - drawn[i])) }; };
it('draws about sixty pictures a second on every screen, evenly spaced', () => { for (const [hz, rate] of [[30, 30], [60, 60], [75, 75], [100, 50], [120, 60], [144, 72], [165, 55], [180, 60], [240, 60]]) { const b = beats(hz); expect(Math.abs(b.rate - rate), `${hz} Hz`).toBeLessThanOrEqual(1); expect(b.gaps.size, `${hz} Hz`).toBe(1); } });
it('tells how long a picture is meant to last', () => { for (const [hz, gap] of [[60, 1 / 60], [50, 1 / 50], [120, 1 / 60], [144, 1 / 72]]) { const b = new Beat(); for (let i = 0; i < hz * 2; i++) b.due(5 + i / hz); expect(b.gap, `${hz} Hz`).toBeCloseTo(gap, 4); } });
it('a computer that is always late is not taken for a slow screen', () => { const b = new Beat(); for (let i = 0; i < 90; i++) b.due(5 + i / 30); expect(b.gap).toBeLessThan(1 / 45); });
it('keeps the rate when the browser leaves out a beat now and then', () => { const b = beats(180, (i) => i % 7 === 3); expect(b.rate).toBeGreaterThan(50); expect(b.rate).toBeLessThan(64); });
