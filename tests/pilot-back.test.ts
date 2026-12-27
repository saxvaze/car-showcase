import { describe, expect, it } from 'vitest';
import { AVENUES, STREETS } from '../src/city/plan';
import { rng } from '../src/core/math';
import { apart, boxKerb } from '../src/drive/shape';
import { parked, tour } from './help/tour';

describe('the film driver after the player', () => {
  it('finds its way back from wherever the player left the car', () => {
    const r = rng(31), slow: string[] = []; let worst = 0;
    const odd: [number, number, number][] = [[AVENUES[1].at - 1.8, 60, 0], [AVENUES[1].at, 60, Math.PI / 2], [AVENUES[1].at + 5.5, 70, -Math.PI / 2 + 0.2], [AVENUES[3].at + 8.6, -60, 0.1], [0, STREETS[2].at - 2, -Math.PI / 2], [AVENUES[2].at, STREETS[2].at, 2.4], [AVENUES[0].at - 5, -240, 0.4]];
    for (let i = 0; i < 40; i++) {
      let p = odd[i]; for (let k = 0; !p && k < 500; k++) { const q: [number, number, number] = [r.range(-189, 189), r.range(-245, 245), r.range(-3.1, 3.1)], b = { x: q[0], z: q[1], yaw: q[2], halfW: 1.05, halfL: 3.2 }; if (boxKerb(b) > 0.02 && parked.every((o) => apart(b, o) > 0.05)) p = q; }
      let back = 0; const s = tour({ minutes: 1.6, start: p, busy: false, seed: i, each: (_, pilot, t) => { if (!back && pilot.settled) back = t; } });
      expect(s.kerb, `kerb from ${p}`).toBeGreaterThan(-0.02); expect(s.car, `car from ${p}`).toBeGreaterThan(-0.02); expect(s.red, `red from ${p}`).toBe(0); if (!back || back > 55) slow.push(p.map((x) => x.toFixed(1)).join()); worst = Math.max(worst, back);
    }
    console.log('back on a lane after at most', worst.toFixed(1), 's'); expect(slow).toEqual([]);
  });
});
