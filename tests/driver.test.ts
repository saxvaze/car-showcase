import { describe, expect, it } from 'vitest';
import { DESIGNS } from '../src/car';
import { GAUGES as CADILLAC_GAUGES } from '../src/car/cadillac-59/cabin';
import { helmAngle, onRim, reading, standing } from '../src/car/dash';
import type { CarState } from '../src/core/types';
import { NATURE } from '../src/drive/car';
import { pair } from '../src/driver/grip';
import { FRAME } from '../src/driver/man';
import { Sitter } from '../src/driver/sit';
import { B } from '../src/people/bones';
import { Bones } from '../src/people/rig';

const DT = 1 / 60, CARS = DESIGNS, state = (o: Partial<CarState> = {}) => ({ steer: 0, speed: 0, throttle: 0, brake: 0, rpm: 0, pitch: 0, roll: 0, heave: 0, reverse: false, gear: 1, ...o }) as CarState;
const man = (c: (typeof CARS)[number]) => { const s = new Sitter(new Bones(FRAME, undefined, 0.09), c.seat, c.helm); s.sit(state(), 0); return s; };
const far = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Where the hand holds: between the roots of the fingers and the palm. */
const palm = (s: Sitter, q: 'L' | 'R') => s.spot(`index${q}1`);

describe.each(CARS)('the driver of the $id', (c) => {
  it('looks out where the camera of the cabin view is', () => { const e = c.anchors.eye; expect(far(man(c).eyes(), [e.x, e.y, e.z])).toBeLessThan(0.02); });
  it('fits under the roof', () => { if (c.id !== 'cadillac-59') return; expect(man(c).spot('head', [0, 0.205, 0])[1]).toBeLessThan(1.33); });
  it('keeps his hands at the rim, whatever the car does', () => {
    const s = man(c), st = state({ speed: 12 }), p = [0, 0, 0] as [number, number, number]; let worst = 0, air = 0;
    for (let i = 0; i < 1800; i++) {
      const t = i * DT; st.steer = t < 15 ? Math.sin(t * 1.9) * 0.55 : Math.sign(Math.sin(t * 1.1)) * 0.3; s.sit(st, DT); let held = 0;
      (['L', 'R'] as const).forEach((q, k) => { const g = s.grips[k]; if (g.t < 1) return; held++; onRim(c.helm, g.at(helmAngle(c.helm, st.steer)), p); worst = Math.max(worst, far(palm(s, q), p)); }); if (held === 0) air++;
    }
    expect(worst).toBeLessThan(0.075); expect(air).toBe(0);
  });
  it('bends his arms and legs like a human being', () => {
    const s = man(c), st = state({ speed: 9 }), P = s.P, at = (b: number) => P.subarray(b * 3, b * 3 + 3), long = FRAME.upper + FRAME.fore, leg = FRAME.thigh + FRAME.shin;
    for (let i = 0; i < 900; i++) { st.steer = Math.sin(i * DT * 1.4) * 0.5; st.brake = i % 200 > 120 ? 1 : 0; s.sit(st, DT); for (const [a, h] of [[B.armL, B.handL], [B.armR, B.handR]]) expect(far(at(a), at(h)) / long).toBeLessThan(0.9999); for (const [a, h] of [[B.thighL, B.footL], [B.thighR, B.footR]]) { const d = far(at(a), at(h)) / leg; expect(d).toBeGreaterThan(0.6); expect(d).toBeLessThan(0.999); } for (const v of P) expect(Number.isFinite(v)).toBe(true); }
  });
  it('has his feet above the floor', () => { const s = man(c); for (const q of ['toeL', 'toeR', 'footL', 'footR'] as const) expect(s.spot(q)[1]).toBeGreaterThan(0.29); });
});

describe('hands on a wheel', () => {
  it('follow it, and only one lets go at a time', () => { const [l, r] = pair(); let was = 0, moves = 0; for (let i = 0; i < 1200; i++) { const turn = Math.sin(i * DT * 2) * 3, rate = (turn - was) / DT, a = l.t, b = r.t; was = turn; l.move(turn, rate, DT, r); r.move(turn, rate, DT, l); expect(l.t < 1 && r.t < 1).toBe(false); if ((a === 1 && l.t < 1) || (b === 1 && r.t < 1)) moves++; } expect(moves).toBeGreaterThan(6); });
  it('stay where they are while the wheel moves only a little', () => { const [l, r] = pair(); for (let i = 0; i < 600; i++) { const turn = Math.sin(i * DT * 2) * 0.25; l.move(turn, 0.5, DT, r); r.move(turn, 0.5, DT, l); expect(l.t).toBe(1); expect(r.t).toBe(1); } });
  it('come back to their place on a straight road', () => { const [l, r] = pair(); for (let i = 0; i < 100; i++) { l.move(i * 0.014, 0.84, DT, r); r.move(i * 0.014, 0.84, DT, l); } for (let i = 0; i < 240; i++) { l.move(1.386, 0, DT, r); r.move(1.386, 0, DT, l); } for (const g of [l, r]) expect(Math.abs(g.at(1.386) - g.home)).toBeLessThan(0.33); });
});

describe('the dials', () => {
  it('show the speed in miles and the engine in turns', () => { expect(reading('mph', state({ speed: 26.8224 }))).toBeCloseTo(60, 2); expect(reading('mph', state({ speed: -4.4704 }))).toBeCloseTo(10, 2); expect(reading('rpm', state({ rpm: 0 }))).toBe(NATURE.idle); expect(reading('rpm', state({ rpm: 1 }))).toBe(NATURE.full); });
  it('have room for everything their car can do', () => { for (const c of CARS) { const n = { ...NATURE, ...c.nature }; for (const g of c.gauges) { const most = g.of === 'mph' ? n.top * 2.23694 : n.full; expect(most).toBeLessThan(g.to); expect(most).toBeGreaterThan(g.to * 0.45); } expect(c.gauges.map((g) => g.of).sort()).toEqual(['mph', 'rpm']); } });
  it('stop at their ends', () => { const g = CADILLAC_GAUGES[0]; expect(standing(g, -5)).toBe(g.sweep[0]); expect(standing(g, 500)).toBe(g.sweep[1]); });
});
