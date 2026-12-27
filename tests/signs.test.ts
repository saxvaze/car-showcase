import { describe, expect, it } from 'vitest';
import { FURNITURE, LOTS, PAVE_AV, PAVE_ST, type Side } from '../src/city/plan';
import { SIGNS, covered, sideLength } from '../src/city/signs/plan';
import { area, centre, outline } from '../src/city/signs/trace';

const along = (s: Side) => (s === 'n' || s === 's' ? 'x' : 'z');

describe('where the signs hang', () => {
  it('keeps every sign on its own wall and below the roof', () => {
    for (const s of SIGNS) {
      const l = LOTS[s.lot]; expect(l, s.art).toBeTruthy();
      expect(Math.abs(s.along) + s.w / 2, s.art).toBeLessThanOrEqual(sideLength(s.lot, s.side) / 2 + 0.01);
      if (s.kind === 'roof') expect(s.y - s.h / 2, s.art).toBeGreaterThan(l.h); else expect(s.y + s.h / 2, s.art).toBeLessThan(l.h - 0.8);
    }
  });
  it('leaves the ground floors to the shops', () => { for (const s of SIGNS) expect(s.y - s.h / 2, s.art).toBeGreaterThanOrEqual(s.kind === 'marquee' ? 4.19 : 4.6); });
  it('stands clear of the relief of the wall, and stays over the pavement', () => {
    for (const s of SIGNS) {
      const street = LOTS[s.lot].faces.includes(s.side);
      if (!street) { expect(s.kind).toBe('poster'); continue; }
      if (s.kind === 'roof') continue;
      expect(s.out, s.art).toBeGreaterThanOrEqual(0.4);
      expect(s.out, s.art).toBeLessThanOrEqual((along(s.side) === 'z' ? PAVE_AV : PAVE_ST) - (s.kind === 'marquee' ? 0.9 : FURNITURE));
    }
  });
  it('has no two signs in the same place', () => {
    for (let i = 0; i < SIGNS.length; i++) for (let j = i + 1; j < SIGNS.length; j++) {
      const a = SIGNS[i], b = SIGNS[j]; if (a.lot !== b.lot || a.side !== b.side) continue;
      expect(Math.abs(a.along - b.along) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2, `${a.art} and ${b.art}`).toBe(false);
    }
  });
  it('knows what is behind a sign', () => { const s = SIGNS[0]; expect(covered(s.lot, s.side, s.along, s.y, 1, 1)).toBe(true); expect(covered(s.lot, s.side, s.along, 2, 1, 1)).toBe(false); });
  it('is rich on the avenues and quiet among the brownstones', () => {
    expect(SIGNS.filter((s) => LOTS[s.lot].district === 'stoops').length).toBeLessThan(3);
    expect(new Set(SIGNS.filter((s) => s.kind === 'screen').map((s) => s.art)).size).toBeGreaterThanOrEqual(12);
  });
});

const drawn = (w: number, h: number, f: (x: number, y: number) => boolean) => Uint8Array.from({ length: w * h }, (_, i) => (f(i % w, Math.floor(i / w)) ? 255 : 0));
describe('bending glass along lettering', () => {
  it('finds the middle of a thick bar as one line', () => {
    const lines = centre(drawn(60, 20, (x, y) => x > 5 && x < 54 && y > 6 && y < 13), 60, 20);
    expect(lines.length).toBe(1); expect(Math.abs(lines[0][0][1] - 9.5)).toBeLessThan(1.2); expect(Math.abs(lines[0][0][0] - lines[0][lines[0].length - 1][0])).toBeGreaterThan(38);
  });
  it('makes a ring of an O', () => {
    const lines = centre(drawn(60, 60, (x, y) => { const r = Math.hypot(x - 30, y - 30); return r > 16 && r < 23; }), 60, 60);
    expect(lines.length).toBe(1); const l = lines[0]; expect(Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1])).toBeLessThan(2);
    for (const [x, y] of l) expect(Math.abs(Math.hypot(x - 30, y - 30) - 19.5)).toBeLessThan(1.5);
  });
  it('goes straight on where strokes cross', () => { const lines = centre(drawn(60, 60, (x, y) => (x > 26 && x < 33 && y > 5 && y < 54) || (y > 26 && y < 33 && x > 5 && x < 54)), 60, 60); expect(lines.length).toBeLessThanOrEqual(3); expect(lines.some((l) => Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) > 38)).toBe(true); });
  it('cuts a letter with its hole', () => {
    const rings = outline(drawn(40, 40, (x, y) => x > 5 && x < 34 && y > 5 && y < 34 && !(x > 14 && x < 25 && y > 14 && y < 25)), 40, 40);
    expect(rings.length).toBe(2); expect(Math.sign(area(rings[0]))).toBe(-Math.sign(area(rings[1]))); expect(Math.max(...rings.map((r) => Math.abs(area(r))))).toBeCloseTo(28 * 28, -2);
  });
});
