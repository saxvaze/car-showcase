import { describe, expect, it } from 'vitest';
import { AVENUES, BLOCKS, CROSSINGS, LAMPS, LANES, LOTS, NODES, SPOTS, START, STREETS, TOUR, kerbAt, lightsAt, nodeAt } from '../src/city/plan';

const overlap = (a: { x: number; z: number; w: number; d: number }, b: typeof a) => Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2) > 0.01 && Math.min(a.z + a.d / 2, b.z + b.d / 2) - Math.max(a.z - a.d / 2, b.z - b.d / 2) > 0.01;

describe('the plan of the city', () => {
  it('has no two buildings in the same place, and none on a road or pavement', () => {
    for (let i = 0; i < LOTS.length; i++) for (let j = i + 1; j < LOTS.length; j++) expect(overlap(LOTS[i], LOTS[j]), `${i} and ${j}`).toBe(false);
    for (const l of LOTS) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const k = kerbAt(l.x + (sx * l.w) / 2, l.z + (sz * l.d) / 2);
      expect(k.d).toBeLessThan(-3.9);
    }
  });
  it('gives every plot a sensible size', () => { for (const l of LOTS) { expect(l.w).toBeGreaterThan(6); expect(l.d).toBeGreaterThan(9); expect(l.h).toBeGreaterThan(12); } });
  it('keeps lanes and parked cars on the road, and lamps off it', () => {
    for (const l of LANES) for (const t of [0, 0.5, 1]) expect(kerbAt(l.x0 + (l.x1 - l.x0) * t, l.z0 + (l.z1 - l.z0) * t).d).toBeGreaterThan(3.5);
    for (const s of SPOTS) expect(kerbAt(s.x, s.z).d).toBeGreaterThan(1);
    for (const l of LAMPS) expect(kerbAt(l.x, l.z).d).toBeLessThan(-0.5);
  });
  it('drives on the right', () => {
    const north = LANES.find((l) => l.way === 'n')!, east = LANES.find((l) => l.way === 'e')!;
    expect(north.x0).toBeGreaterThan(AVENUES[north.from.col].at); expect(east.z0).toBeGreaterThan(STREETS[east.from.row].at);
    for (const l of LANES) expect(l.length).toBeCloseTo(Math.hypot(l.x1 - l.x0, l.z1 - l.z0), 5);
  });
  it('never shows green both ways', () => { for (const n of NODES) for (let t = 0; t < 120; t += 0.1) { const s = lightsAt(n, t); expect(s.av !== 'red' && s.st !== 'red').toBe(false); expect(s.left).toBeGreaterThan(0); } });
  it('has crossings between pavements', () => { for (const c of CROSSINGS) { const w = c.walk === 'x' ? [c.w / 2 + 0.5, 0] : [0, c.d / 2 + 0.5]; expect(kerbAt(c.x + w[0], c.z + w[1]).d).toBeLessThan(0.5); expect(kerbAt(c.x, c.z).d).toBeGreaterThan(3); } });
  it('starts on a lane, and the tour only uses roads that exist', () => {
    expect(kerbAt(START.x, START.z).d).toBeGreaterThan(5);
    TOUR.forEach(([c, r], i) => { const [c2, r2] = TOUR[(i + 1) % TOUR.length]; expect(Math.abs(c - c2) + Math.abs(r - r2)).toBe(1); expect(nodeAt(c, r)).toBeTruthy(); });
  });
  it('knows inside from outside', () => { const b = BLOCKS[0].kerb; expect(kerbAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2).d).toBeLessThan(-20); expect(kerbAt(AVENUES[1].at, 60).d).toBeCloseTo(10, 5); });
});
