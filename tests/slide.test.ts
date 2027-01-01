import { expect, it, vi } from 'vitest';
// A yard without end: nothing to hit, so that only the tyres decide.
vi.mock('../src/drive/solid', () => ({ deepest: () => 0, groundAt: () => 0, met: { box: null, what: 'wall' } }));
import { DESIGNS } from '../src/car';
import type { Controls } from '../src/core/types';
import { Drive } from '../src/drive/car';

const rest: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }, DT = 1 / 60;
const run = (d: Drive, seconds: number, c: Controls, each?: () => void) => { for (let i = 0; i < Math.round(seconds / DT); i++) { d.step(DT, c, [], []); each?.(); } };
for (const q of DESIGNS) {
  const roll = (v: number) => { const d = new Drive(q.size, q.nature); d.reset(0, 0, 0, v); return d; };
  it(`${q.id}: a tap of Space throws the tail out, and the car catches itself`, () => {
    for (const way of [-1, 1]) for (const [v, tap] of [[10, 0.5], [14, 0.3], [14, 0.5], [20, 0.4], [28, 0.3]]) {
      const d = roll(v), name = `${v} m/s, ${tap} s, ${way}`; let most = 0; run(d, tap, { ...rest, handbrake: true, steer: way }); run(d, 2, { ...rest, throttle: 0.5 }, () => { most = Math.max(most, Math.abs(d.state.slide!)); });
      expect(most, name).toBeGreaterThan(1.5); expect(way * d.state.yaw, name).toBeGreaterThan(0.15); expect(way * d.state.yaw, name).toBeLessThan(1.5); expect(Math.abs(d.state.slide!), name).toBeLessThan(2.5); expect(d.state.speed, name).toBeGreaterThan(4);
    }
  });
  it(`${q.id}: turns left exactly as it turns right`, () => { const a = roll(15), b = roll(15); for (const [d, way] of [[a, 1], [b, -1]] as const) { run(d, 0.6, { ...rest, handbrake: true, steer: way }); run(d, 1, { ...rest, throttle: 1, steer: -way }); } expect(a.state.yaw).toBeCloseTo(-b.state.yaw, 6); expect(a.state.slide!).toBeCloseTo(-b.state.slide!, 6); });
  it(`${q.id}: holds the road without Space, at any speed and full lock`, () => { for (const v of [5, 12, 20, q.nature?.top ?? 30]) { const d = roll(v); let slide = 0; run(d, 2, { ...rest, steer: 1, throttle: 0.6 }, () => { slide = Math.max(slide, Math.abs(d.state.slide!)); }); expect(slide, `${v}`).toBeLessThan(0.9); } });
  it(`${q.id}: draws circles with Space, the throttle and the wheel turned`, () => { const d = roll(0); let far = 0; run(d, 8, { ...rest, throttle: 1, handbrake: true, steer: 1 }, () => { far = Math.max(far, Math.hypot(d.state.position.x, d.state.position.z)); }); expect(d.state.yaw).toBeGreaterThan(Math.PI * 2); expect(far).toBeLessThan(14); expect(d.state.slip!).toBeGreaterThan(0.8); });
  it(`${q.id}: drives alike at 30, 60 and 180 frames a second, sliding too`, () => {
    const ends = [30, 60, 180].map((fps) => { const d = roll(14); for (let i = 0; i < 3 * fps; i++) d.step(1 / fps, i < 0.5 * fps ? { ...rest, handbrake: true, steer: 1 } : { ...rest, throttle: 0.7, steer: i < fps ? -1 : 0 }, [], []); return d.state; });
    for (const e of ends.slice(1)) { expect(Math.hypot(e.position.x - ends[0].position.x, e.position.z - ends[0].position.z)).toBeLessThan(0.05); expect(Math.abs(e.yaw - ends[0].yaw)).toBeLessThan(0.005); }
  });
  it(`${q.id}: comes to rest from any slide`, () => { const d = roll(20); run(d, 1, { ...rest, handbrake: true, steer: 1 }); run(d, 40, rest); expect(d.state.speed).toBe(0); expect(Math.abs(d.state.slide!)).toBeLessThan(1e-6); });
}
