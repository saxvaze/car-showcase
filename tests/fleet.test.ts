import { describe, expect, it } from 'vitest';
import { paintFor } from '../src/traffic/models';
import { Body } from '../src/traffic/models/body';
import { FINE, THIN } from '../src/traffic/models/build';
import { hullOf, KINDS, LIMIT } from '../src/traffic/models/kinds';
import { M, type Model } from '../src/traffic/models/model';
import { cross, dot, normalOf, sub, unit, type V3 } from '../src/traffic/models/shell';
import { wheel } from '../src/traffic/models/wheel';

const built = KINDS.map((k) => ({ k, body: new Body(k.form), near: k.build('near'), low: k.build('low') }));
const reach = (m: Model) => { let x = 0, z = 0, low = 9, high = 0; for (let i = 0; i < m.pos.length; i += 3) { x = Math.max(x, Math.abs(m.pos[i])); z = Math.max(z, Math.abs(m.pos[i + 2])); low = Math.min(low, m.pos[i + 1]); high = Math.max(high, m.pos[i + 1]); } return { x, z, low, high }; };

/** Share of the painted area whose shading is more than 0.04 radians away from the shape. */
function dented(body: Body, { pos, nor, info, idx }: Model): number {
  let all = 0, bad = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const t = [idx[i], idx[i + 1], idx[i + 2]], m = info[t[0] * 4]; if (m !== M.Paint && m !== M.Livery) continue;
    const [a, b, c] = t.map((v): V3 => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]); if ([a, b, c].some((p) => Math.abs(body.g(...p)) > 0.001)) continue; // mirrors, handles, pressed panels
    const mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3) as V3, n = [0, 1, 2].map((k) => t.reduce((s, v) => s + nor[v * 3 + k], 0)) as V3, area = Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
    all += area; if (dot(unit(n), normalOf(body.g, mid)) < Math.cos(0.04)) bad += area;
  }
  return bad / all;
}

describe('fleet', () => {
  it('has the five kinds in the order the pictures on their sides rely on', () => {
    expect(KINDS.map((k) => k.id)).toEqual(['cab', 'sedan', 'suv', 'crossover', 'van']);
    expect(KINDS.every((k) => k.weight > 0)).toBe(true);
  });

  it.each(built)('$k.id has the size of a real car and fits its footprint', ({ k, near, low }) => {
    const h = hullOf(k.form), a = reach(near.solid), b = reach(low.solid);
    expect(h.halfL * 2).toBeGreaterThan(4.4); expect(h.halfL * 2).toBeLessThan(6);
    for (const r of [a, b]) { expect(r.x).toBeLessThan(h.halfL + 0.06); expect(r.low).toBeGreaterThan(-0.01); expect(r.high).toBeLessThan(2.5); }
    // Mirrors stand out further than the body, as they do on the street, but not by more than a hand and a half.
    expect(a.z).toBeLessThan(h.halfW + 0.32); expect(Math.abs(b.high - a.high)).toBeLessThan(0.08);
  });

  it.each(built)('$k.id is a clean mesh within its budget', ({ near, low }) => {
    for (const m of [near.solid, near.glass, low.solid]) {
      expect(m.pos.every(Number.isFinite)).toBe(true); expect(Math.max(...[0].concat(m.idx.slice(0, 1000)))).toBeLessThan(m.pos.length / 3);
      for (let i = 0; i < m.nor.length; i += 3) expect(Math.abs(Math.hypot(m.nor[i], m.nor[i + 1], m.nor[i + 2]) - 1)).toBeLessThan(0.02);
    }
    expect(near.solid.tris + near.glass.tris).toBeLessThan(24000); expect(low.solid.tris).toBeLessThan(2000);
  });

  // A door shows a bend of two degrees as a dent. Tiny triangles in corners may be off, so this counts area.
  it.each(built)('$k.id has paint that reflects like the shape and not like triangles', ({ body, near }) => { expect(dented(body, near.solid)).toBeLessThan(0.01); });
  it('would notice the dents of a coarser mesh', () => {
    const fine = { ...FINE.near }, thin = { ...THIN.near }; Object.assign(FINE.near, { turn: 9 }); Object.assign(THIN.near, { gloss: 0.075 });
    const rough = KINDS[1].build('near').solid; Object.assign(FINE.near, fine); Object.assign(THIN.near, thin); expect(dented(built[1].body, rough)).toBeGreaterThan(0.03);
  });

  it('gives every seed one paint, cabs yellow, reds rare and dull', () => {
    let red = 0; for (let i = 0; i < 2000; i++) { const [r, g, b, metal] = paintFor(i, 'sedan'); expect(paintFor(i, 'sedan')).toEqual([r, g, b, metal]); if (r > g * 2 && r > b * 2) { red++; expect(r).toBeLessThan(0.1); } }
    expect(red).toBeGreaterThan(10); expect(red).toBeLessThan(140);
    const [r, g, b] = paintFor(5, 'cab'); expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b * 5);
  });

  it('keeps the worst view inside 700,000 triangles', () => {
    const near = Math.max(...built.map((b) => b.near.solid.tris + b.near.glass.tris)) + 4 * wheel().tris, low = Math.max(...built.map((b) => b.low.solid.tris));
    expect(LIMIT.most * near + (LIMIT.seen + LIMIT.wet + 3 * LIMIT.cast) * low).toBeLessThan(700000);
  });
});
