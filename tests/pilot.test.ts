import { describe, expect, it } from 'vitest';
import { AVENUES, START, TOUR } from '../src/city/plan';
import { turn } from '../src/core/math';
import type { Frame, Obstacle } from '../src/core/types';
import { Drive } from '../src/drive/car';
import { Pilot } from '../src/drive/pilot';
import { tourTrack } from '../src/drive/route';
import { HERO, kerb } from '../src/drive/shape';
import { parked, tour } from './help/tour';

describe('the tour as a line', () => {
  const t = tourTrack(TOUR);
  it('is closed, smooth and drivable', () => { expect(t.length).toBeGreaterThan(2400); for (let s = 0; s < t.length; s += 0.5) expect(Math.abs(t.at(s).k)).toBeLessThan(0.15); const a = t.at(0), b = t.at(t.length - 0.01); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.1); });
  it('stops being on the road nowhere, and indicates before it turns', () => { for (let s = 0; s < t.length; s += 1) { const p = t.at(s); expect(kerb(p.x, p.z)).toBeGreaterThan(2); } expect(t.marks.length).toBe(TOUR.length); expect(t.signs.some((s) => s.side === 'left')).toBe(true); for (const m of t.marks) if (m.kind !== 'straight') expect(t.signs.some((s) => s.side === m.kind && s.from < m.s - 20)).toBe(true); });
});

describe('the film driver', () => {
  it('keeps to its line, also in bends', () => {
    const track = tourTrack(TOUR); let off = 0; tour({ minutes: 7, busy: false, each: (d, p) => { if (!p.touring) return; const x = d.state.position.x + Math.sin(d.state.yaw) * HERO.wheelbase / 2, z = d.state.position.z + Math.cos(d.state.yaw) * HERO.wheelbase / 2; off = Math.max(off, Math.abs(track.aside(x, z, p.along))); } }); expect(off).toBeLessThan(0.35);
  });
  it('indicates right before a right turn and is quiet between crossings', () => {
    let right = 0, left = 0, none = 0, wrong = 0; tour({ minutes: 6, busy: false, each: (d, p) => { const i = p.indicators(); if (i.right) right++; else if (i.left) left++; else none++; if (Math.abs(d.state.steer) > 0.25 && p.touring && d.state.speed > 2 && (d.state.steer < 0 ? !i.right : !i.left)) wrong++; } });
    expect(right).toBeGreaterThan(60); expect(left).toBeGreaterThan(60); expect(none).toBeGreaterThan(right); expect(wrong).toBeLessThan(40);
  });
  it('rolls back a step from somebody who stands against the bonnet, but never into somebody behind', () => {
    const back = (behind: boolean) => { const d = new Drive(HERO), pilot = new Pilot(), z = 60, nose = HERO.wheelbase / 2 + HERO.frontOverhang, folk: Obstacle[] = [{ x: AVENUES[1].at + 1.8, z: z - nose - 0.65, yaw: 1.5, halfW: 0.3, halfL: 0.26, speed: 0.03 }]; if (behind) folk.push({ x: AVENUES[1].at + 1.8, z: z + HERO.length - nose + 0.7, yaw: 0, halfW: 0.3, halfL: 0.26, speed: 0 });
      const f = { dt: 1 / 60, t: 0, vehicles: parked, walkers: folk, car: d.state } as unknown as Frame; d.reset(AVENUES[1].at + 1.8, z, 0); let most = 0; for (let i = 0; i < 60 * 22; i++) { f.t += 1 / 60; d.step(1 / 60, pilot.controls(d.state, f), parked, folk); most = Math.max(most, d.state.position.z - z); } return most; };
    const free = back(false); expect(free).toBeGreaterThan(1.1); expect(free).toBeLessThan(3); expect(back(true)).toBeLessThan(0.45);
  });
  it('takes over from the player in the middle of a drive', () => {
    const d = new Drive(HERO), pilot = new Pilot(), f = { dt: 1 / 60, t: 0, vehicles: parked, walkers: [], car: d.state } as unknown as Frame; d.reset(START.x, START.z, 0);
    const go = (n: number) => { for (let i = 0; i < n; i++) { f.t += 1 / 60; d.step(1 / 60, pilot.controls(d.state, f), parked, []); } }; go(300); const v = d.state.speed; expect(v).toBeGreaterThan(4);
    d.reset(AVENUES[2].at - 5.4, -60, Math.PI + 0.06, 9); go(240); expect(d.state.speed).toBeGreaterThan(3); expect(Math.abs(turn(d.state.yaw, Math.PI))).toBeLessThan(0.2);
  });
});
