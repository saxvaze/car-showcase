import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { Lamps } from '../src/core/lamps';
import type { Frame } from '../src/core/types';

const frame = (x: number, dt = 1 / 60) => ({ dt, focus: new THREE.Vector3(x, 0, 0) }) as unknown as Frame;
/** A street with a lamp every 20 m. */
const street = (shadows = 2) => { const l = new Lamps(shadows, 64), lamps = Array.from({ length: 8 }, (_, i) => l.add({ at: [i * 20, 8, 0], color: '#ffb46b', power: 300 + i, reach: 26, hero: true, cone: { to: [i * 20, 0, 0], angle: 1 } })), casts = l.group.children.filter((o): o is THREE.SpotLight => o instanceof THREE.SpotLight && o.castShadow); return { l, lamps, casts }; };

describe('street lamps that lend their light to a shadow', () => {
  it('never get brighter or darker by it: what one gives up, the other gives', () => {
    const { l, lamps, casts } = street(); let most = 0;
    for (let i = 0; i < 1500; i++) {
      l.update(frame(i * 0.1)); const all = lamps.reduce((s, p) => s + p.intensity, 0) + casts.reduce((s, c) => s + c.intensity, 0); expect(all).toBeCloseTo(8 * 300 + 28, 6);
      for (const c of casts) if (c.intensity > 0) { const own = lamps.find((p) => p.position.equals(c.position))!; expect(own.intensity + c.intensity).toBeCloseTo(300 + lamps.indexOf(own), 6); most = Math.max(most, c.intensity); }
    }
    expect(most).toBeGreaterThan(299);
  });
  it('are the nearest ones, and none far away', () => {
    const { l, casts } = street(); for (let i = 0; i < 240; i++) l.update(frame(62)); expect(casts.filter((c) => c.intensity > 1).map((c) => c.position.x).sort((a, b) => a - b)).toEqual([60, 80]);
    for (let i = 0; i < 240; i++) l.update(frame(900)); expect(casts.every((c) => c.intensity === 0)).toBe(true);
  });
  it('fade over instead of jumping', () => { const { l, casts } = street(); let was = casts.map(() => 0), jump = 0; for (let i = 0; i < 600; i++) { l.update(frame(i * 0.27)); casts.forEach((c, k) => { jump = Math.max(jump, Math.abs(c.intensity - was[k])); was[k] = c.intensity; }); } expect(jump).toBeLessThan(45); });
  it('only cast shadows if they are asked to, and answer to `power`', () => {
    const l = new Lamps(1, 64), shop = l.add({ at: [0, 2, 0], color: 'white', power: 60, reach: 9 }); l.update(frame(0)); expect(shop).toBeInstanceOf(THREE.PointLight); expect(shop.intensity).toBe(60); l.power(shop, 12); l.update(frame(0)); expect(shop.intensity).toBe(12);
    const { l: s, lamps, casts } = street(1); for (let i = 0; i < 240; i++) s.update(frame(0)); s.power(lamps[0], 90); for (let i = 0; i < 3; i++) s.update(frame(0)); expect(lamps[0].intensity + casts[0].intensity).toBeCloseTo(90, 6);
  });
});
