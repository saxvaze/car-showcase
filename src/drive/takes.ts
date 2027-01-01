import { clamp, smooth } from '../core/math';
import type { Bang } from '../core/types';

/**
 * Recorded sounds of everything lively: tyres that let go, the meadow under the floor, blows, changes of gear. Where they come from and
 * how they were cut: docs/sounds.md. What is decided here needs no loudspeaker, so it can be tested.
 */

/** Loops, in seconds. The files hold a quarter of a second more on both sides. */
export const LOOPS = { 'tyre-wet': 7.4391, 'tyre-dry': 7.5106, 'tyre-locked': 7.0375, 'tyre-spin': 6.8757, meadow: 6.7618, scrape: 4.4834 } as const;
export type Loop = keyof typeof LOOPS;
/** Short ones. Each was recorded twice (`-1`, `-2`), and they take turns, so that no two blows in a row are alike. */
export const TAKES = ['bump', 'crunch', 'smash', 'post', 'kerb', 'wood', 'bush', 'gear-soft', 'gear-hard', 'pops'] as const;
export type Take = (typeof TAKES)[number];

/** Which recordings a blow plays, and how loud. A nudge only bumps, at 4 m/s metal bends, from 9 on everything breaks. */
export function strike(what: Bang['what'], force: number): Partial<Record<Take, number>> {
  const loud = Math.pow(clamp(force / 12, 0, 1), 0.55), bent = smooth(1.2, 3.5, force), broken = smooth(5, 10, force);
  switch (what) {
    case 'kerb': return { kerb: loud };
    case 'earth': return { bush: loud, bump: 0.5 * loud * bent };
    case 'wood': return { bump: 0.8 * loud * (1 - bent), wood: loud * bent, smash: 0.35 * loud * broken };
    case 'post': return { post: 0.8 * loud, crunch: 0.3 * loud * bent };
    default: return { bump: loud * (1 - bent), crunch: loud * bent * (1 - 0.7 * broken), smash: loud * broken };
  }
}

/** How loud each loop is, 0..1, and how fast it runs. */
export interface Tread { loud: Record<Loop, number>; rate: Record<Loop, number> }
export const tread = (): Tread => ({ loud: { 'tyre-wet': 0, 'tyre-dry': 0, 'tyre-locked': 0, 'tyre-spin': 0, meadow: 0, scrape: 0 }, rate: { 'tyre-wet': 1, 'tyre-dry': 1, 'tyre-locked': 1, 'tyre-spin': 1, meadow: 1, scrape: 1 } });
/**
 * What the ground makes of tyres that have let go (`rub` in `sound.ts`): a wet street hisses, a dry road screeches, a meadow only rustles and
 * throws earth, also when the car just rolls over it. The faster the rubber rubs, the higher. `v` is the speed of the car, `pace` what
 * `rush` makes of it. Written into `out`: this runs every frame.
 */
export function ground(out: Tread, rubber: { scrub: number; howl: number; spray: number; fast: number }, v: number, pace: number, wet: number, loose: number, rasp: number, t: number): Tread {
  const { loud, rate } = out, hard = 1 - loose, fast = Math.min(rubber.fast, 18), waver = 1 + 0.025 * Math.sin(t * 5.3) + 0.018 * Math.sin(t * 8.9 + 1);
  const slides = Math.max(0, rubber.howl - 0.3 * rubber.spray) * hard; loud['tyre-wet'] = slides * wet; loud['tyre-dry'] = slides * (1 - wet); loud['tyre-locked'] = rubber.scrub * hard; loud['tyre-spin'] = rubber.spray * hard;
  loud.meadow = loose * Math.min(1, 0.55 * pace + 0.6 * Math.max(rubber.howl, rubber.spray, rubber.scrub)); loud.scrape = rasp;
  rate['tyre-wet'] = (0.8 + 0.022 * fast) * waver; rate['tyre-dry'] = (0.8 + 0.018 * fast) * waver; rate['tyre-locked'] = 0.75 + 0.022 * fast; rate['tyre-spin'] = (0.72 + 0.022 * fast) * waver; rate.meadow = 0.7 + 0.3 * pace; rate.scrape = 0.72 + 0.022 * Math.min(v, 22); return out;
}

export interface Shelf { loops: Record<Loop, AudioBuffer>; takes: Record<Take, { buffer: AudioBuffer; from: number }[]> }
/** Fetches all of them. An mp3 begins with a moment of silence, and a blow must not come late: `from` is where it really starts. */
export async function fetchTakes(c: BaseAudioContext): Promise<Shelf> {
  const get = async (name: string) => { const answer = await fetch(`${import.meta.env.BASE_URL}sound/${name}.mp3`); if (!answer.ok) throw new Error(`${name}: ${answer.status}`); return c.decodeAudioData(await answer.arrayBuffer()); };
  const start = (b: AudioBuffer) => { const a = b.getChannelData(0); let i = 0; while (i < a.length && Math.abs(a[i]) < 0.02) i++; return Math.max(0, i / b.sampleRate - 0.002); };
  const loops = Promise.all(Object.keys(LOOPS).map(async (n) => [n, await get(n)] as const)), takes = Promise.all(TAKES.map(async (n) => [n, await Promise.all([1, 2].map(async (i) => { const buffer = await get(`${n}-${i}`); return { buffer, from: start(buffer) }; }))] as const));
  return { loops: Object.fromEntries(await loops) as Shelf['loops'], takes: Object.fromEntries(await takes) as Shelf['takes'] };
}
