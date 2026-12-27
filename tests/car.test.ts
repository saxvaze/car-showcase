import { describe, expect, it } from 'vitest';
import { gapAt, lowerKeep, painted, upperKeep } from '../src/car/cadillac-59/body';
import { interior } from '../src/car/cadillac-59/cabin';
import { frontEnd, HEADLAMPS } from '../src/car/cadillac-59/front';
import { Shape } from '../src/car/geo';
import { panes } from '../src/car/cadillac-59/panes';
import { BULLETS, POD, rearEnd } from '../src/car/cadillac-59/rear';
import { AXLE, LINE, onRow, onSide, onTop, roof, SIZE, upper, windscreen } from '../src/car/cadillac-59/shape';
import { details, mouldings, wipers } from '../src/car/cadillac-59/trim';
import { underneath } from '../src/car/cadillac-59/under';
import { wheel } from '../src/car/cadillac-59/wheels';

/** Everything the car is made of, without a browser: only the dials and plates need one. */
const all = (() => {
  const t = performance.now(), s = () => new Shape(), p = { paint: s(), chrome: s(), dark: s(), hide: s(), glass: s(), lamps: s(), decal: s() }, { arch } = painted(p.paint);
  underneath(p.dark, p.paint, arch); p.chrome.both(() => mouldings(p.chrome, arch)); details(p.chrome, p.dark); wipers(p.chrome, p.dark, windscreen); frontEnd(p.chrome, p.dark, p.lamps); rearEnd(p.chrome, p.dark, p.lamps, p.paint); interior(p.hide, p.dark, p.chrome, p.decal); panes(p.glass);
  const w = wheel(); return { parts: p, wheel: w, arch, ms: performance.now() - t };
})();
const bounds = (shapes: Shape[]) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const s of shapes) for (let i = 0; i < s.p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], s.p[i]); hi[i % 3] = Math.max(hi[i % 3], s.p[i]); } return { lo, hi }; };

describe('the car', () => {
  it('has the size of a 1959 Cadillac coupe', () => {
    const { lo, hi } = bounds([all.parts.paint, all.parts.chrome, all.parts.lamps]);
    expect(hi[2] - lo[2]).toBeCloseTo(SIZE.length, 1); expect(hi[1]).toBeGreaterThan(1.33); expect(hi[1]).toBeLessThan(1.4); expect(hi[0]).toBeGreaterThan(0.98); expect(hi[0]).toBeLessThan(1.06); expect(lo[1]).toBeGreaterThan(0.12);
    expect(AXLE * 2).toBeCloseTo(3.302, 2);
  });
  it('stays inside its budget', () => {
    const wheels = 4 * (all.wheel.rubber.index.length + all.wheel.bright.index.length), triangles = (Object.values(all.parts).reduce((n, s) => n + s.index.length, 0) + wheels) / 3;
    expect(triangles).toBeLessThan(450_000); expect(all.ms).toBeLessThan(1500);
  });
  it('has sound geometry: no broken numbers, normals of length one, indices in range', () => {
    for (const [name, s] of [...Object.entries(all.parts), ['tyre', all.wheel.rubber], ['cover', all.wheel.bright]] as [string, Shape][]) {
      expect(s.index.length, name).toBeGreaterThan(0); expect(s.p.every(Number.isFinite) && s.n.every(Number.isFinite) && s.tag.every(Number.isFinite) && s.uv.every(Number.isFinite), name).toBe(true);
      expect(s.index.reduce((a, b) => Math.max(a, b), 0), name).toBeLessThan(s.count); let bad = 0; for (let i = 0; i < s.n.length; i += 3) if (Math.abs(Math.hypot(s.n[i], s.n[i + 1], s.n[i + 2]) - 1) > 0.02) bad++; expect(bad, name).toBe(0);
    }
  });
  it('is the same on both sides', () => { const { lo, hi } = bounds([all.parts.paint]); expect(lo[0]).toBeCloseTo(-hi[0], 5); });
  it('rises to a fin tip about a metre high, at the very back', () => {
    const tip = onRow(LINE, 3.0).p; expect(tip[1]).toBeGreaterThan(0.98); expect(tip[1]).toBeLessThan(1.12); expect(tip[1]).toBeGreaterThan(onRow(LINE, 1.4).p[1] + 0.08); for (const b of BULLETS) expect(b[1]).toBeLessThan(tip[1]);
  });
  it('is smooth: neighbouring spots on roof, bonnet and flank never turn by more than a few degrees', () => {
    const turn = (a: number[], b: number[]) => (Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / Math.PI;
    for (let z = -2.1; z < -1.3; z += 0.02) expect(turn(onTop(0.3, z).n, onTop(0.3, z + 0.02).n)).toBeLessThan(3); for (let z = -0.9; z < 2.3; z += 0.02) expect(turn(onSide(z, 0.65).n, onSide(z + 0.02, 0.65).n)).toBeLessThan(3);
    for (const u of [0.3, 0.5, 0.7]) for (let v = 0.05; v < 0.95; v += 0.05) expect(roof(u, v + 0.05)[1], 'the roof falls from the middle to the rail').toBeLessThan(roof(u, v)[1] + 1e-3);
    for (let u = 0.05; u < 0.9; u += 0.05) { const a = roof(u, 0.3), b = roof(u + 0.05, 0.3), c = roof(u + 0.1, 0.3); expect(Math.abs(a[1] - 2 * b[1] + c[1])).toBeLessThan(0.02); }
  });
  it('opens the wheel arch and the cabin and marks the gaps between panels', () => {
    expect(lowerKeep([1, 0.4, -AXLE])).toBeLessThan(0); expect(lowerKeep([1, 0.7, -AXLE])).toBeGreaterThan(0); expect(upperKeep([0, 1, 0.2])).toBeLessThan(0); expect(upperKeep([0, 0.9, 2.5])).toBeGreaterThan(0);
    expect(Math.abs(gapAt(onSide(-0.745, 0.6).p))).toBeLessThan(0.006); expect(Math.abs(gapAt(onSide(0, 0.6).p))).toBeGreaterThan(0.1); expect(all.arch.length).toBeGreaterThan(30);
  });
  it('carries its lamps on the skin, not inside or in front of it', () => {
    const { lo, hi } = bounds([all.parts.lamps]); expect(lo[2]).toBeGreaterThan(-SIZE.wheelbase / 2 - SIZE.frontOverhang - 0.04); expect(hi[2]).toBeLessThan(3.13); expect(HEADLAMPS).toHaveLength(2); expect(POD[0]).toBeLessThan(upper(upper.nu - 1, LINE)[0] + 0.05);
  });
});
