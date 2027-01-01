import { describe, expect, it } from 'vitest';
import { DESIGNS } from '../src/car';
import { TAPES } from '../src/drive/sound';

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
