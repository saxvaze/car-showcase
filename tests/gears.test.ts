import { describe, expect, it } from 'vitest';
// Changes of gear on a yard without end: they have to be felt, but the gearbox must never hunt.
import { DESIGNS } from '../src/car';
import type { Bed } from '../src/drive/bed';
import type { Controls } from '../src/core/types';
import { Drive } from '../src/drive/car';
import { HERO } from '../src/drive/shape';

const yard: Bed = { height: () => 0, bumps: () => 0, boxKerb: () => 50, deepest: () => 50, kerb: () => 50, thin: () => 0, fell: () => undefined, sight: () => 50 } as unknown as Bed;
const pedal = (throttle: number, careful = false): Controls => ({ throttle, brake: 0, steer: 0, handbrake: false, careful });
const fresh = (id: string, speed = 0) => { const d = DESIGNS.find((x) => x.id === id)!, car = new Drive(d.size ?? HERO, d.nature, yard); car.reset(0, 0, 0, speed); return car; };
const CADILLAC = 'cadillac-59', COBRA = 'cobra-427';
/** The weakest pull while a gear is changed, as a share of the pull just before it, and how deep the nose sinks. */
function change(id: string, throttle: number, careful = false) {
  const d = fresh(id); let v = 0, a = 0, before = 0, weakest = 9, high = -9, low = 9, seen = 0; for (let i = 0; i < 60 * 8 && seen < 40; i++) { d.step(1 / 60, pedal(throttle, careful), [], []); const now = (d.state.speed - v) * 60; v = d.state.speed; if (d.state.gear > 1) { if (!seen++) { before = a; high = d.state.pitch; } weakest = Math.min(weakest, now); low = Math.min(low, d.state.pitch); } a = now; }
  return { left: weakest / before, nod: high - low };
}

describe('changes of gear', () => {
  it('every car has gears that rise up to its top speed', () => { for (const d of DESIGNS) { const { gears, top } = new Drive(d.size ?? HERO, d.nature).nature; expect(gears.length, d.id).toBeGreaterThan(1); for (let i = 1; i < gears.length; i++) expect(gears[i]).toBeGreaterThan(gears[i - 1]); expect(gears.at(-1)!).toBeGreaterThanOrEqual(top); } });
  it('the Cobra loses all its pull for a moment, the Cadillac only some of it', () => { const a = change(CADILLAC, 1), b = change(COBRA, 1); expect(a.left).toBeGreaterThan(0.2); expect(a.left).toBeLessThan(0.6); expect(b.left).toBeLessThan(0.1); });
  it('both nod, and the film car is gentler', () => { expect(change(CADILLAC, 1).nod).toBeGreaterThan(0.01); expect(change(COBRA, 1).nod).toBeGreaterThan(0.01); expect(change(COBRA, 0.5, true).left).toBeGreaterThan(change(COBRA, 0.5).left); });
  it('the engine falls back by at least a tenth each time', () => { for (const id of [CADILLAC, COBRA]) { const d = fresh(id), rpm: number[] = []; let gear = 1, top = 0, low = 1; for (let i = 0; i < 600; i++) { d.step(1 / 60, pedal(1), [], []); if (d.state.gear !== gear) { if (gear > 1) rpm.push(top - low); gear = d.state.gear; top = d.state.rpm; low = 1; } low = Math.min(low, d.state.rpm); } rpm.push(top - low); expect(rpm.length).toBe(3); for (const r of rpm) expect(r).toBeGreaterThan(0.1); } });
  it('does not hunt, however far the pedal is down', () => { for (const id of [CADILLAC, COBRA]) for (const t of [0.15, 0.3, 0.5, 0.7, 0.85, 1]) { const d = fresh(id, 10); let gear = d.state.gear, late = 0; for (let i = 0; i < 60 * 40; i++) { d.step(1 / 60, pedal(t), [], []); if (d.state.gear !== gear) { gear = d.state.gear; if (i > 60 * 25) late++; } } expect(late, `${id} at ${t}`).toBe(0); } });
  it('a foot on the floor changes down', () => { for (const id of [CADILLAC, COBRA]) { const d = fresh(id, 60 / 3.6); for (let i = 0; i < 60; i++) d.step(1 / 60, pedal(0.2), [], []); const was = d.state.gear; for (let i = 0; i < 30; i++) d.step(1 / 60, pedal(1), [], []); expect(d.state.gear).toBeLessThan(was); } });
});
