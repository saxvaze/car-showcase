import { describe, expect, it } from 'vitest';
import { DESIGNS } from '../src/car';
import type { Bang, CarState } from '../src/core/types';
import { blow, Blows, rasp, rub, rush, TAPES, type Rubber } from '../src/drive/sound';
import { ground, LOOPS, strike, TAKES, tread } from '../src/drive/takes';

describe('recorded engines', () => {
  const files = Object.keys(import.meta.glob('../public/sound/*.mp3')), tapes = DESIGNS.flatMap((d) => d.nature?.tape ?? []);
  it('every car that names a recording has one, with its three files', () => {
    for (const t of tapes) { expect(TAPES[t], t).toBeDefined(); for (const part of ['idle', 'cruise', 'load']) expect(files).toContain(`../public/sound/${t}-${part}.mp3`); }
  });
  it('no two cars sound the same', () => expect(new Set(tapes).size).toBe(tapes.length));
  it('the Cobra is deeper than the Cadillac, at rest and flat out', () => {
    const { cadillac, cobra } = TAPES, flat = (t: typeof cobra, turns: number) => turns ** t.pipe.stretch;
    expect(cobra.load.pitch).toBeLessThan(cadillac.load.pitch); expect(72 * flat(cobra, 4300 / 640)).toBeLessThan(91 * flat(cadillac, 2700 / 470));
  });
});

describe('wind and tyres over speed', () => {
  it('are what they were up to 60 km/h', () => { for (const v of [0, 5, 10, 16.7]) expect(rush(v)).toBeCloseTo(v / 16.7, 9); });
  it('go on growing without a step, but never drown the engine', () => {
    for (let v = 0.5; v < 45; v += 0.5) { expect(rush(v)).toBeGreaterThan(rush(v - 0.5)); expect(rush(v) - rush(v - 0.5)).toBeLessThan(0.031); }
    expect(rush(30)).toBeGreaterThan(1.2); expect(rush(39)).toBeLessThan(1.5);
  });
});

describe('tyres that let go', () => {
  const r = (slip: number, slide: number, v: number, over: number): Rubber => rub({ scrub: 0, howl: 0, spray: 0, fast: 0 }, slip, slide, v, over), loudest = (x: Rubber) => (['scrub', 'howl', 'spray'] as const).reduce((a, b) => (x[b] > x[a] ? b : a));
  it('say nothing while they hold', () => { for (const x of [r(0, 0, 15, 0), r(0, 0.3, 30, 0), r(1, 0, 0, 0)]) expect(x.scrub + x.howl + x.spray).toBe(0); });
  it('scrub when locked, howl when sliding, hiss when spinning', () => { expect(loudest(r(1, 0, 14, -14))).toBe('scrub'); expect(loudest(r(1, 6, 12, 0))).toBe('howl'); expect(loudest(r(1, 0, 1, 13))).toBe('spray'); });
  it('are the same to both sides, and louder the more they slip', () => { expect(r(1, -5, 10, 0)).toEqual(r(1, 5, 10, 0)); expect(r(1, 5, 10, 0).howl).toBeGreaterThan(r(0.4, 5, 10, 0).howl); });
  it('stay within 0..1 whatever comes in', () => { for (const x of [r(3, 40, 40, 80), r(1, 9, 0, -9), r(-1, 4, 4, 4)]) for (const k of ['scrub', 'howl', 'spray'] as const) { expect(x[k]).toBeGreaterThanOrEqual(0); expect(x[k]).toBeLessThanOrEqual(1); } });
  it('bodywork rasps only while it moves', () => { expect(rasp(1, 0)).toBe(0); expect(rasp(0, 20)).toBe(0); expect(rasp(1, 20)).toBeGreaterThan(rasp(1, 3)); expect(rasp(2, 60)).toBeLessThanOrEqual(1); });
});

describe('blows', () => {
  const state = (n: number, force: number, what: Bang['what'] = 'car') => ({ bang: { n, force, what, x: 0, z: 0, nx: 0, nz: 1 } }) as unknown as CarState;
  const hit = (s: CarState, force: number) => { s.bang!.n++; s.bang!.force = force; return s; };
  it('a nudge is a thump, a wall brings metal and glass', () => {
    const soft = blow('car', 1), hard = blow('wall', 12); expect(soft.thump!).toBeGreaterThan(0.2); expect(soft.sheet!).toBeLessThan(0.05); expect(soft.glass).toBe(0); expect(hard.glass!).toBeGreaterThan(0.2); expect(hard.thump!).toBeGreaterThan(2 * soft.thump!);
    expect(blow('wall', 40)).toEqual(blow('wall', 12));
  });
  it('a kerb has no metal in it and a post rings', () => { expect(Object.keys(blow('kerb', 9))).toEqual(['kerb']); const p = blow('post', 5); expect(p.clonk!).toBeGreaterThan(p.thump!); expect(p.glass).toBeUndefined(); });
  it('what happened before the first look is not news, nor is that of another car', () => {
    const b = new Blows(), s = state(7, 9); expect(b.next(s, 0)).toBeNull(); expect(b.next(s, 0.1)).toBeNull(); expect(b.next(hit(s, 9), 1)).not.toBeNull(); expect(b.next(s, 3)).toBeNull();
    const other = state(0, 0); expect(b.next(other, 4)).toBeNull(); expect(b.next(hit(other, 5), 6)).not.toBeNull(); expect(b.next(state(20, 9), 9)).toBeNull();
  });
  it('the first blow of a car that had none yet is heard', () => { const b = new Blows(), s = {} as CarState; expect(b.next(s, 0)).toBeNull(); s.bang = state(1, 3).bang; expect(b.next(s, 1)).not.toBeNull(); });
  it('the counting of the same car may start again', () => { const b = new Blows(), s = state(5, 3); b.next(s, 0); s.bang!.n = 0; expect(b.next(s, 2)).toBeNull(); expect(b.next(hit(s, 3), 4)).not.toBeNull(); });
  it('a car pushed along knocks about twice a second, and a harder blow always comes through', () => {
    const b = new Blows(), s = state(0, 0); b.next(s, 0); let n = 0; for (let i = 1; i <= 120; i++) if (b.next(hit(s, 1), 10 + i / 60)) n++; expect(n).toBeGreaterThanOrEqual(3); expect(n).toBeLessThanOrEqual(5);
    expect(b.next(hit(s, 1), 20)).not.toBeNull(); expect(b.next(hit(s, 9), 20.1)).not.toBeNull(); expect(b.next(hit(s, 0.2), 30)).toBeNull();
  });
});

describe('recorded tyres and blows', () => {
  const files = Object.keys(import.meta.glob('../public/sound/*.mp3')), r = (slip: number, slide: number, v: number, over: number) => rub({ scrub: 0, howl: 0, spray: 0, fast: 0 }, slip, slide, v, over);
  const top = (x: Partial<Record<string, number>>) => Object.entries(x).reduce((a, b) => (b[1]! > a[1]! ? b : a))[0];
  it('every one has its files', () => { for (const n of Object.keys(LOOPS)) expect(files).toContain(`../public/sound/${n}.mp3`); for (const n of TAKES) for (const i of [1, 2]) expect(files).toContain(`../public/sound/${n}-${i}.mp3`); });
  it('the harder the blow, the worse it sounds', () => { expect(top(strike('car', 1))).toBe('bump'); expect(top(strike('car', 4))).toBe('crunch'); expect(top(strike('wall', 14))).toBe('smash'); expect(top(strike('post', 6))).toBe('post'); expect(top(strike('kerb', 3))).toBe('kerb'); expect(top(strike('wood', 6))).toBe('wood'); expect(top(strike('earth', 2))).toBe('bush'); });
  it('a wet street hisses, a dry road screeches, a meadow rustles', () => {
    const on = (wet: number, loose: number) => top(ground(tread(), r(0.9, 5, 12, 0), 12, 0.7, wet, loose, 0, 1).loud); expect(on(1, 0)).toBe('tyre-wet'); expect(on(0, 0)).toBe('tyre-dry'); expect(on(0, 1)).toBe('meadow');
    expect(top(ground(tread(), r(1, 0, 14, -14), 14, 0.8, 0, 0, 0, 1).loud)).toBe('tyre-locked'); expect(top(ground(tread(), r(1, 0, 1, 13), 1, 0.1, 0, 0, 0, 1).loud)).toBe('tyre-spin');
  });
  it('tyres that hold are silent, and nothing leaves 0..1', () => { expect(Object.values(ground(tread(), r(0, 0, 20, 0), 20, 1, 1, 0, 0, 1).loud).every((v) => v === 0)).toBe(true); for (const l of [0, 0.5, 1]) for (const v of Object.values(ground(tread(), r(1, 40, 40, 80), 40, 1.5, 0.5, l, 1, 3).loud)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); } });
});
