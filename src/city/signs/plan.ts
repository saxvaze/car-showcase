import type { Side } from '../plan';

/**
 * Where signs hang, as numbers, so the buildings leave room behind them (no fire escape through a screen).
 * `along` is metres from the middle of that side of the plot (+ is towards +x or +z), `y` the middle, sizes in metres,
 * `out` how far it stands off the wall.
 */
export interface SignSpot { lot: number; side: Side; along: number; y: number; w: number; h: number; out: number; kind: 'screen' | 'blade' | 'marquee' | 'neon' | 'poster' | 'roof' }

export const SIGNS: SignSpot[] = [];

/** Is this piece of wall behind a sign? */
export const covered = (lot: number, side: Side, along: number, y: number, w: number, h: number) => SIGNS.some((s) => s.lot === lot && s.side === side && s.kind !== 'roof' && Math.abs(s.along - along) < (s.w + w) / 2 && Math.abs(s.y - y) < (s.h + h) / 2);
