import { describe, expect, it } from 'vitest';
import { build, facades } from '../src/city/buildings/facade';
import { groundFloor } from '../src/city/buildings/ground';
import { FRONTS, MASSES, plotOf, roadOf, SHOPS } from '../src/city/buildings/massing';
import { NAMES } from '../src/city/buildings/names';
import { Panes } from '../src/city/buildings/panes';
import { Shape } from '../src/city/buildings/shape';
import { createSkyline } from '../src/city/buildings/skyline';
import { LAYER, type Kit } from '../src/core/types';
import type { Mesh } from 'three/webgpu';
import { blocked, hidden } from '../src/city/buildings/sight';
import { rowhouse } from '../src/city/buildings/stoops';
import { BLOCKS, LOTS, START } from '../src/city/plan';
import { SIGNS } from '../src/city/signs/plan';

describe('volumes', () => {
  it('stay on their plot, stand on each other without gaps and reach the planned height', () => {
    expect(MASSES).toHaveLength(LOTS.length);
    for (const m of MASSES) {
      const p = plotOf(m.lot); let y = 0;
      for (const t of m.tiers) { expect(t.x0).toBeGreaterThanOrEqual(p.x0 - 1e-6); expect(t.x1).toBeLessThanOrEqual(p.x1 + 1e-6); expect(t.z0).toBeGreaterThanOrEqual(p.z0 - 1e-6); expect(t.z1).toBeLessThanOrEqual(p.z1 + 1e-6); expect(t.y0).toBeCloseTo(y, 5); expect(t.y1).toBeGreaterThan(t.y0); expect(Math.min(t.x1 - t.x0, t.z1 - t.z0)).toBeGreaterThan(4.5); y = t.y1; }
      expect(y).toBeGreaterThan(m.lot.h * 0.8); expect(y).toBeLessThanOrEqual(m.lot.h + 1e-6);
    }
  });
});

describe('shops', () => {
  it('have well-formed names that are all different, and every trade has several', () => {
    expect(new Set(NAMES.map((n) => n.text.toLowerCase())).size).toBe(NAMES.length);
    for (const n of NAMES) { expect(n.text).toMatch(/^[A-Z][A-Za-z'&\- ]+$/); expect(n.text.length).toBeLessThan(25); if (n.sub) expect(n.sub).toMatch(/^[a-z0-9&\- ]+$/); }
    for (const k of SHOPS) expect(NAMES.filter((n) => n.shop === k).length).toBeGreaterThanOrEqual(8);
  });
  it('never use a name twice on a road or at a corner', () => {
    const seen = new Set<string>(); for (const f of FRONTS) if (f.name >= 0) for (const key of [roadOf(LOTS[f.lot], f.side) + f.name, 'lot' + f.lot + ' ' + f.name]) { expect(seen.has(key), `${NAMES[f.name].text} ${key}`).toBe(false); seen.add(key); }
  });
  it('do not repeat a trade next door and keep hotels and banks rare', () => {
    const sides = new Map<string, typeof FRONTS>(); for (const f of FRONTS) sides.set(f.lot + f.side, [...(sides.get(f.lot + f.side) ?? []), f]);
    let twins = 0, pairs = 0; for (const s of sides.values()) for (let i = 1; i < s.length; i++) if (s[i].lit && s[i - 1].lit && s[i].kind !== 'lobby') { pairs++; if (s[i].kind === s[i - 1].kind) twins++; } expect(twins / pairs).toBeLessThan(0.02);
    const rare = new Map<string, number>(); for (const f of FRONTS) if (f.kind === 'hotel' || f.kind === 'bank') { const k = roadOf(LOTS[f.lot], f.side) + f.kind; rare.set(k, (rare.get(k) ?? 0) + 1); } for (const n of rare.values()) expect(n).toBeLessThanOrEqual(3);
  });
  it('fill their side of the plot without overlap, and most are open', () => {
    const end = new Map<string, number>(); for (const f of FRONTS) { const l = LOTS[f.lot], len = f.side === 'n' || f.side === 's' ? l.w : l.d, k = f.lot + f.side; expect(f.u0).toBeGreaterThanOrEqual((end.get(k) ?? 0) - 1e-6); expect(f.u1).toBeLessThanOrEqual(len + 1e-6); expect(f.u1 - f.u0).toBeGreaterThan(3); end.set(k, f.u1); }
    expect(FRONTS.filter((f) => f.lit).length / FRONTS.length).toBeGreaterThan(0.65);
  });
});

describe('relief', () => {
  it('leaves the pavement free: awnings, stoops and cornices keep to their limits', () => {
    const worst = { low: 0, inSign: [] as string[], awning: 0, stoop: 0, high: 0 };
    for (const m of MASSES) {
      const l = m.lot, s = new Shape(), b = build(m, s, new Shape(), () => s), shine = { lamps: [], bounce: [] }, home = l.district === 'stoops', p = plotOf(l);
      if (home) { rowhouse(b, shine); facades(b, true); } else { facades(b); for (const side of l.faces) groundFloor(b, side, FRONTS.filter((f) => f.lot === l.id && f.side === side), new Panes(), shine); }
      const at = s.geometry()!.attributes.position, over = (i: number) => Math.max(p.x0 - at.getX(i), at.getX(i) - p.x1, p.z0 - at.getZ(i), at.getZ(i) - p.z1);
      // Whole triangles against every sign on this plot: a long cornice has its corners far away from what it crosses.
      const ids = s.geometry()!.index!, signs = SIGNS.filter((q) => q.lot === l.id && q.kind !== 'roof');
      for (const q of signs) for (let t = 0; t < ids.count; t += 3) {
        const v = [0, 1, 2].map((k) => ids.getX(t + k)), ns = q.side === 'n' || q.side === 's', out = Math.max(...v.map((i) => (q.side === 'n' ? p.z0 - at.getZ(i) : q.side === 's' ? at.getZ(i) - p.z1 : q.side === 'w' ? p.x0 - at.getX(i) : at.getX(i) - p.x1))); if (out < 0.4) continue;
        const a = v.map((i) => (ns ? at.getX(i) - l.x : at.getZ(i) - l.z)), y = v.map((i) => at.getY(i)), cross = (r: number[], mid: number, size: number) => Math.min(...r) < mid + size / 2 - 0.1 && Math.max(...r) > mid - size / 2 + 0.1; if (cross(a, q.along, q.w) && cross(y, q.y, q.h)) worst.inSign.push(`${q.art} ${q.kind} lot ${q.lot}${q.side} y ${Math.min(...y).toFixed(1)} out ${out.toFixed(2)}`);
      }
      for (let i = 0; i < at.count; i++) { const y = at.getY(i), o = over(i); if (!Number.isFinite(o + y)) worst.low = NaN; if (o <= 0) continue;
        if (y >= 5) worst.high = Math.max(worst.high, o); else if (home) worst.stoop = Math.max(worst.stoop, o); else if (y > 2.4) worst.awning = Math.max(worst.awning, o); else worst.low = Math.max(worst.low, o); }
    }
    expect([...new Set(worst.inSign)]).toEqual([]); expect(worst.low).toBeLessThanOrEqual(0.36); expect(worst.awning).toBeLessThanOrEqual(1.3); expect(worst.stoop).toBeLessThanOrEqual(1.85); expect(worst.high).toBeLessThanOrEqual(1.1);
  });
});

describe('cost', () => {
  it('gives the live reflections a light copy of the city', () => {
    const far = new Shape(), main = new Shape(); for (const m of MASSES) { const b = build(m, main, far, () => main); if (m.lot.district === 'stoops') { rowhouse(b, { lamps: [], bounce: [] }); facades(b, true); } else facades(b); }
    let sky = 0; createSkyline({} as Kit).object.traverse((o) => { const g = (o as Mesh).geometry; if (g && o.layers.isEnabled(LAYER.PROBE)) sky += g.index!.count / 3; });
    console.log('probe triangles', far.tris, 'far shore', sky); expect(far.tris).toBeLessThan(60000); expect(sky).toBeLessThan(160000);
  });
});

describe('sight', () => {
  const walls = BLOCKS.filter((b) => b.kind === 'lots').map((b) => b.inner), eye = { x: START.x, y: 1.6, z: START.z };
  it('sees through streets but not through blocks', () => { expect(blocked(-60, 200, -60, -200, walls[0])).toBe(false); const w = walls[5], cz = (w.z0 + w.z1) / 2; expect(blocked(w.x0 - 5, cz, w.x1 + 5, cz, w)).toBe(true); });
  it('keeps the row beside the car and drops the one behind the block', () => {
    expect(hidden(eye, { x0: -75, x1: -75, z0: 130, z1: 225, nx: 1, nz: 0 }, 1e9, walls)).toBe(false); expect(hidden(eye, { x0: 75, x1: 75, z0: 130, z1: 225, nx: -1, nz: 0 }, 1e9, walls)).toBe(true);
    expect(hidden({ ...eye, y: 40 }, { x0: 45, x1: 45, z0: 130, z1: 225, nx: 1, nz: 0 }, 1e9, walls)).toBe(false);
  });
});
