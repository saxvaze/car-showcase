import { describe, expect, it } from 'vitest';
import { CROSSINGS, FURNITURE, KERB, LAMPS, LANES, NODES, SPOTS, WAY, kerbAt, lightsAt } from '../src/city/plan';
import { cellsOf, EL_ENDS, headOf, LEGS, MARKS, paveY, POSTS, RAMPS, ring, SCAFFOLDS, THINGS, TILE, TRAIN, trainAt, VENTS } from '../src/city/street/layout';
import { lensOn } from '../src/city/street/signals';

const behind = (x: number, z: number) => -kerbAt(x, z).d;

describe('things on the pavement', () => {
  it('stand between the kerb and the people', () => {
    expect(THINGS.length).toBeGreaterThan(300);
    for (const t of THINGS) { const d = behind(t.x, t.z); expect(d, t.kind).toBeGreaterThan(0.2); expect(d, t.kind).toBeLessThan(FURNITURE); }
  });
  it('do not stand in each other, in lamps or in the legs of the L', () => {
    const all = [...THINGS.map((t) => ({ ...t, name: t.kind as string })), ...LAMPS.map((l) => ({ ...l, half: 0.3, name: 'lamp' })), ...LEGS.map((l) => ({ ...l, half: 0.3, name: 'leg' })), ...POSTS.map((p) => ({ ...p, half: 0.25, name: 'post' }))];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j]; if (Math.abs(a.x - b.x) > 6 || Math.abs(a.z - b.z) > 6) continue; expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.name} and ${b.name} at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`).toBeGreaterThan(Math.min(a.half + b.half, 3) * 0.95); }
  });
  it('leave the zebras free', () => { for (const t of [...THINGS, ...POSTS]) for (const c of CROSSINGS) expect(Math.abs(t.x - c.x) < c.w / 2 + 2 && Math.abs(t.z - c.z) < c.d / 2 + 2 && Math.abs(c.walk === 'x' ? t.z - c.z : t.x - c.x) < 0.8, `${t.x}, ${t.z}`).toBe(false); });
  it('scaffolding is long enough to be one', () => { expect(SCAFFOLDS.length).toBeGreaterThan(0); for (const s of SCAFFOLDS) expect(s.to - s.from).toBeGreaterThan(10); });
});

describe('pavement', () => {
  it('comes down at both ends of every zebra and is flat elsewhere', () => {
    expect(RAMPS.length).toBe(CROSSINGS.length * 2);
    for (const r of RAMPS) { expect(paveY(r.x, r.z)).toBeLessThan(0.03); expect(paveY(r.x - r.nx * 2, r.z - r.nz * 2)).toBeCloseTo(KERB, 3); }
    expect(paveY(-50 + 2, 60)).toBe(KERB);
  });
  it('rings of one block fit together and lie on the kerb', () => { for (const id of ['00', '12', 'edge-n', 'edge-e']) { const a = ring(id, 0).points, b = ring(id, 6).points; expect(a.length).toBe(b.length); for (const p of a) expect(Math.abs(kerbAt(p.x, p.z).d)).toBeLessThan(id.startsWith('edge') ? 40 : 0.01); } });
});

describe('crossings', () => {
  it('have a signal for everybody who arrives, on the far side on the right', () => {
    expect(POSTS.length).toBe(NODES.reduce((n, k) => n + k.arms.length, 0));
    for (const p of POSTS) { const w = WAY[p.serves], ahead = (p.x - p.node.x) * w.x + (p.z - p.node.z) * w.z, right = (p.x - p.node.x) * -w.z + (p.z - p.node.z) * w.x; expect(ahead).toBeGreaterThan(5); expect(right).toBeGreaterThan(5); expect(behind(p.x, p.z)).toBeCloseTo(0.8, 1); }
  });
  it('show one light at a time and let people walk only when the road is stopped', () => {
    for (const n of NODES) for (let t = 0; t < 60; t += 0.7) {
      const on = Array.from({ length: 10 }, (_, k) => lensOn(k, n, t)), s = lightsAt(n, t);
      expect(on[0] + on[1] + on[2]).toBe(1); expect(on[3] + on[4] + on[5]).toBe(1);
      if (on[7]) expect(s.av).toBe('red'); if (on[9]) expect(s.st).toBe('red'); // walkers over the avenue, over the street
      expect(on[7] && on[9]).toBeFalsy();
    }
  });
});

describe('the L', () => {
  it('has no leg in the road and none where a lamp stands', () => { for (const l of LEGS) { expect(behind(l.x, l.z)).toBeGreaterThan(0.4); for (const p of LAMPS) expect(Math.hypot(l.x - p.x, l.z - p.z)).toBeGreaterThan(1.2); } });
  it('sends a train every 40 seconds that runs through at a steady speed', () => {
    for (const s of [0, 40, 80]) { const a = trainAt(s + 5), b = trainAt(s + 6); expect(a.on).toBe(true); expect(Math.abs(b.z - a.z)).toBeCloseTo(TRAIN.speed, 5); expect(Math.sign(b.z - a.z)).toBe(a.dir); }
    expect(trainAt(0).dir).toBe(-trainAt(40).dir); expect(trainAt(39.9).on).toBe(false); expect(Math.abs(trainAt(0).z)).toBeGreaterThan(-EL_ENDS[0]);
  });
});

describe('marks in the road', () => {
  it('never share a square and lie on the tarmac', () => { const seen = new Set<string>(); for (const m of MARKS) { expect(kerbAt(m.x, m.z).d).toBeGreaterThan(0.1); for (const [i, j] of cellsOf(m)) { const k = i + ',' + j; expect(seen.has(k)).toBe(false); seen.add(k); } } });
  it('write BUS ONLY in lanes that exist, readable for those who drive there', () => {
    const bus = MARKS.filter((m) => m.tile === TILE.bus || m.tile === TILE.only || m.tile === TILE.ahead); expect(bus.length).toBeGreaterThan(20);
    for (const m of bus) expect(LANES.some((l) => l.x0 === l.x1 && Math.abs(l.x0 - m.x) < 0.1 && Math.abs(WAY[l.way].yaw - m.yaw) < 0.01), `${m.x}, ${m.z}`).toBe(true);
  });
  it('steam comes out of a lid or a chimney', () => { for (const v of VENTS) expect(v.y > 1 || MARKS.some((m) => (m.tile === TILE.lid || m.tile === TILE.lidB) && Math.hypot(m.x - v.x, m.z - v.z) < 0.01), `${v.x}, ${v.z}`).toBe(true); });
});

it('street lamps hang over the road, not over the people', () => { for (const l of LAMPS) { const h = headOf(l); expect(kerbAt(h.x, h.z).d).toBeGreaterThan(0.3); } expect(SPOTS.length).toBeGreaterThan(100); });
