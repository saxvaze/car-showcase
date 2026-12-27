import { describe, expect, it } from 'vitest';
import type * as THREE from 'three/webgpu';
import { CATEGORIES, DESIGNS } from '../src/car';
import { PARTS, type Design } from '../src/car/assemble';
import { LAMP } from '../src/car/geo';

/** What every car has to keep to. A new one in `DESIGNS` is checked without a line being written here. */
const read = (g: THREE.BufferGeometry, name: string) => g.getAttribute(name).array as Float32Array;
const box = (list: THREE.BufferGeometry[]) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const g of list) { const p = read(g, 'position'); for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); } } return { lo, hi }; };

it('every car has a name of its own and a tab to stand in', () => {
  expect(new Set(DESIGNS.map((d) => d.id)).size).toBe(DESIGNS.length); for (const d of DESIGNS) expect(CATEGORIES.map((c) => c.id), d.id).toContain(d.category);
});

describe.each(DESIGNS.map((d): [string, Design] => [d.id, d]))('%s', (_id, d) => {
  const g = d.parts(), { size, anchors } = d, front = -size.wheelbase / 2 - size.frontOverhang, back = front + size.length;

  it('says what the garage shows', () => {
    expect(d.line.split('\n')).toHaveLength(2); expect(d.facts).toHaveLength(4); expect(d.paints.length).toBeGreaterThan(1); expect(new Set(d.paints.map((p) => p.id)).size).toBe(d.paints.length);
  });
  it('has sound geometry in every part', () => {
    for (const name of PARTS) {
      const p = read(g[name], 'position'), n = read(g[name], 'normal'), tag = read(g[name], 'tag'), index = g[name].index!.array; expect(index.length, name).toBeGreaterThan(0); expect(tag.length / 4, name).toBe(p.length / 3);
      let bad = 0, inside = 0, area = 0; for (const a of [p, n, tag, read(g[name], 'uv')]) for (const v of a) if (!Number.isFinite(v)) bad++; expect(bad, `${name}: broken numbers`).toBe(0);
      for (let i = 0; i < n.length; i += 3) if (Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) > 0.02) bad++; expect(bad, `${name}: normals that are not 1 long`).toBe(0);
      for (const i of index) if (i >= p.length / 3) bad++; expect(bad, `${name}: corners that do not exist`).toBe(0); if (name === 'dark' || name === 'hide') continue;
      // The side a triangle shows is the side its normals point to; otherwise it is invisible or lit from behind.
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]), f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s = Math.hypot(...f);
        area += s; if (f[0] * (n[a] + n[b] + n[c]) + f[1] * (n[a + 1] + n[b + 1] + n[c + 1]) + f[2] * (n[a + 2] + n[b + 2] + n[c + 2]) < 0) inside += s;
      }
      expect(inside / area, `${name}: share that faces the wrong way`).toBeLessThan(0.01);
    }
  });
  it('turns its good side outwards everywhere', () => {
    // Looked at from all sides as a grid of points: whatever stands nearest has to show its front, or one looks through it into the car.
    const CELL = 0.02, solid = ['paint', 'chrome', 'lamps'], views: [string, number, number, number, number][] = [['front', 0, 1, 2, -1], ['rear', 0, 1, 2, 1], ['side', 2, 1, 0, 1], ['top', 0, 2, 1, 1]];
    for (const [name, U, V, W, to] of views) {
      const w = 400, h = 200, u0 = -4, v0 = V === 2 ? -4 : 0, H = V === 2 ? 400 : h, near = new Float32Array(w * H).fill(-1e9), wrong = new Uint8Array(w * H);
      for (const part of PARTS) {
        if (part === 'tyre' || part === 'cover' || part === 'decal') continue; const p = read(g[part], 'position'), index = g[part].index!.array, counts = solid.includes(part);
        for (let i = 0; i < index.length; i += 3) {
          const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], x = [a, b, c].map((k) => (p[k + U] - u0) / CELL), y = [a, b, c].map((k) => (p[k + V] - v0) / CELL), z = [a, b, c].map((k) => p[k + W] * to), area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]); if (Math.abs(area) < 1e-6) continue;
          // Turning order on the grid says which side one sees; the axes swap it from view to view.
          const away = area * to * ((V - U + 3) % 3 === 1 ? 1 : -1) < 0;
          for (let gy = Math.max(0, Math.ceil(Math.min(...y))); gy <= Math.min(H - 1, Math.max(...y)); gy++) for (let gx = Math.max(0, Math.ceil(Math.min(...x))); gx <= Math.min(w - 1, Math.max(...x)); gx++) {
            const s = ((gx - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (gy - y[0])) / area, t = ((x[1] - x[0]) * (gy - y[0]) - (gx - x[0]) * (y[1] - y[0])) / area; if (s < 0 || t < 0 || s + t > 1) continue;
            const d = z[0] + s * (z[1] - z[0]) + t * (z[2] - z[0]), k = gy * w + gx; if (d > near[k]) { near[k] = d; wrong[k] = counts && away ? 1 : 0; }
          }
        }
      }
      let seen = 0, bad = 0, sx = 0, sy = 0; for (let k = 0; k < near.length; k++) if (near[k] > -1e8) { seen++; if (wrong[k]) { bad++; sx += u0 + (k % w) * CELL; sy += v0 + Math.floor(k / w) * CELL; } }
      expect(bad / seen, `seen from the ${name}, ${bad} of ${seen} points show the back of a panel, around ${(sx / bad).toFixed(2)}, ${(sy / bad).toFixed(2)}; look with &back=1`).toBeLessThan(0.01);
    }
  });
  it('is as big as it says, stands on its wheels and is the same on both sides', () => {
    const { lo, hi } = box([g.paint, g.chrome, g.lamps]), tyre = box([g.tyre]), paint = box([g.paint]);
    expect(Math.abs(lo[2] - front), `front ${lo[2]}`).toBeLessThan(0.12); expect(Math.abs(hi[2] - back), `back ${hi[2]}`).toBeLessThan(0.12); expect(Math.abs(hi[0] - lo[0] - size.width), `width ${hi[0] - lo[0]}`).toBeLessThan(0.06); expect(Math.abs(hi[1] - size.height), `height ${hi[1]}`).toBeLessThan(0.06);
    expect(lo[1]).toBeGreaterThan(0.08); expect(box([g.dark, g.hide]).lo[1], 'underside and wells').toBeGreaterThan(0.08); expect(box([g.dark]).hi[0], 'wells inside the body').toBeLessThan(size.width / 2); expect(tyre.hi[1]).toBeCloseTo(size.wheelRadius, 2); expect(paint.lo[0]).toBeCloseTo(-paint.hi[0], 3); expect(size.track / 2 + tyre.hi[0]).toBeLessThan(size.width / 2 + 0.02);
  });
  it('stays inside its budget', () => { let n = 0; for (const name of PARTS) n += (g[name].index!.count / 3) * (name === 'tyre' || name === 'cover' ? 4 : 1); expect(n).toBeLessThan(450_000); });
  it('has its lamps where the light comes from', () => {
    const kinds = new Set(read(g.lamps, 'tag').filter((_, i) => i % 4 === 0)); for (const k of [LAMP.head, LAMP.park, LAMP.bullet, LAMP.reverse]) expect(kinds.has(k), `lamp ${k}`).toBe(true);
    for (const [list, z] of [[anchors.headlamps, front], [anchors.taillamps, back]] as const) { expect(list.length).toBeGreaterThan(1); expect(list.reduce((s, p) => s + p.x, 0)).toBeCloseTo(0, 5); for (const p of list) expect(Math.abs(p.z - z), `lamp at ${p.z}`).toBeLessThan(0.35); }
  });
  it('has room for the driver and a clear view for the camera on the bonnet', () => {
    expect(anchors.eye.y).toBeLessThan(size.height); expect(anchors.eye.y).toBeGreaterThan(size.height * 0.6); const p = read(g.paint, 'position'); let top = 0; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 0.3 && Math.abs(p[i + 2] - anchors.bonnet.z) < 0.15) top = Math.max(top, p[i + 1]);
    expect(anchors.bonnet.y - top, 'above the bonnet').toBeGreaterThan(0.08); expect(anchors.bonnet.z).toBeGreaterThan(front);
  });
});
