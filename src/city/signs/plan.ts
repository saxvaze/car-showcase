import { LOTS, type Side } from '../plan';

/**
 * Where signs hang, as numbers, so the buildings leave room behind them (no fire escape through a screen).
 * `along` is metres from the middle of that side of the plot (+ is towards +x or +z), `y` the middle, sizes in metres,
 * `out` how far it stands off the wall.
 * - screen: an LED wall. Two with the same `art` on two sides of a plot are one screen bent around the corner.
 * - blade: sticks out over the pavement. `w` is how thick it is, `out` how far it reaches.
 * - marquee: a theatre canopy, `out` is how far it reaches.
 * - roof: letters standing on the roof, `out` below 0 is how far behind the edge.
 * - poster on a side without a pavement (`out` nearly 0) is painted on the bare wall: leave that wall plain.
 */
export interface SignSpot { lot: number; side: Side; along: number; y: number; w: number; h: number; out: number; kind: 'screen' | 'blade' | 'marquee' | 'neon' | 'poster' | 'roof'; /** What is on it, for `src/city/signs`. */ art?: string }

export const SIGNS: SignSpot[] = [];

const put = (kind: SignSpot['kind'], art: string, lot: number, side: Side, along: number, bottom: number, w: number, h: number, out: number) => SIGNS.push({ lot, side, along, y: bottom + h / 2, w, h, out, kind, art });
/** Towards which end of `side` the corner with `other` lies: 1 or -1. */
const end = (other: Side) => (other === 'e' || other === 's' ? 1 : -1);
export const sideLength = (lot: number, side: Side) => (side === 'n' || side === 's' ? LOTS[lot].w : LOTS[lot].d);
/** Bent around a corner: `la` metres on side `a`, `lb` on side `b`. */
const wrap = (art: string, lot: number, a: Side, la: number, b: Side, lb: number, bottom: number, h: number, out: number) => {
  put('screen', art, lot, a, end(b) * (sideLength(lot, a) / 2 - la / 2), bottom, la, h, out);
  put('screen', art, lot, b, end(a) * (sideLength(lot, b) / 2 - lb / 2), bottom, lb, h, out);
};
const blade = (art: string, lot: number, side: Side, along: number, bottom: number, h: number, out = 2) => put('blade', art, lot, side, along, bottom, 0.46, h, out);
const neon = (art: string, lot: number, side: Side, along: number, bottom: number, w: number, h: number) => put('neon', art, lot, side, along, bottom, w, h, 0.5);
const poster = (art: string, lot: number, side: Side, along: number, bottom: number, w: number, h: number) => put('poster', art, lot, side, along, bottom, w, h, 0.5);

// The Square. North side, facing the plaza across the road.
wrap('nocturne', 73, 'w', 11, 's', 15, 9, 16, 0.9);
put('screen', 'halden', 74, 's', 3, 8, 11, 30, 0.8);
put('screen', 'meridian', 75, 's', 0, 9, 20, 10, 0.8);
put('screen', 'cinema', 75, 's', -3, 21.5, 13, 17, 0.7);
wrap('tonic', 76, 's', 16, 'e', 13, 9, 15, 0.9);
// South side.
wrap('phone', 81, 'n', 10, 'w', 10, 8, 26, 0.9);
put('screen', 'film', 82, 'n', 0, 9, 19, 10.7, 0.8);
put('screen', 'sneaker', 83, 'n', 1, 8.5, 14, 20, 0.8);
wrap('bank', 84, 'e', 11, 'n', 14, 9, 12, 0.9);
// West and east side.
put('screen', 'jazz', 35, 'e', 0, 8, 25, 13, 0.8);
put('screen', 'silk', 34, 'e', 0, 8, 13, 26, 0.8);
put('screen', 'gallery', 134, 'w', 0, 8, 20, 12, 0.8);
put('screen', 'rouge', 135, 'w', 2, 8, 11, 30, 0.8);
// The news runs under the screens of the north side and around the corner, and along the west side.
put('screen', 'ticker', 75, 's', 0, 5.4, sideLength(75, 's'), 1.5, 0.7);
put('screen', 'ticker', 76, 's', 0, 5.4, sideLength(76, 's'), 1.5, 0.7);
put('screen', 'ticker', 76, 'e', sideLength(76, 'e') / 2 - 8, 5.4, 16, 1.5, 0.7);
put('screen', 'ticker2', 35, 'e', 0, 5.3, 25, 1.3, 0.7);

// Theatre Row: a canopy, and the name of the house reading downwards above it.
const theatre = (art: string, lot: number, side: Side, along: number, w: number, tall: number) => { put('marquee', art, lot, side, along, 4.2, w, 1.9, 3); blade(art, lot, side, along, 7.4, tall, 2.2); };
theatre('halcyon', 5, 's', 1, 11, 11.5);
theatre('marlowe', 14, 'n', -2, 9.5, 14);
theatre('asteria', 62, 's', -2, 12, 17);
theatre('vesper', 63, 's', 1, 9, 13);
theatre('dorset', 70, 'n', 3, 11, 12.5);
theatre('corvane', 71, 'n', 0, 12, 15);
theatre('belmore', 107, 's', 0, 10, 16);
theatre('lucerne', 115, 'n', -1, 11, 18);

// Second Avenue, from the south, where every cruise starts.
blade('arden', 98, 'w', 3, 7.4, 15, 2.3);
neon('lunas', 97, 'w', 1, 5.3, 6.6, 3);
blade('bar', 96, 'w', -5, 5.4, 4.6, 1.7);
neon('cocktails', 96, 'w', 2.5, 5.3, 4.6, 3.4);
poster('posterAir', 56, 'e', -3.5, 7, 6.4, 9);
neon('liquors', 56, 'e', 4.6, 5.3, 5.6, 1.7);
blade('delaneys', 55, 'e', 2, 6.2, 9.5, 2.1);
neon('coffee', 54, 'e', -2, 5.4, 4.4, 3.4);
blade('park', 81, 'w', 9.5, 6, 8, 1.9);
blade('noodles', 39, 'e', 6, 5.8, 8.4, 1.9);
neon('records', 31, 'e', 4, 5.3, 6.4, 1.7);
neon('keys', 27, 'e', 0, 5.3, 6.6, 3);
blade('camera', 19, 'e', 4, 6, 8.6, 1.9);
blade('larkin', 22, 'e', -2, 8, 13, 2.2);
neon('chop', 77, 'w', 0, 5.3, 7.4, 1.7);
poster('posterJazz', 78, 'w', -6, 6.6, 6.4, 9);
blade('books', 78, 'w', 8, 5.6, 5.4, 1.7);
blade('pizza', 73, 'w', -9.5, 5.6, 5.6, 1.7);
blade('ballroom', 15, 'e', 5, 6.6, 11, 2.1);
neon('oysters', 69, 'w', 3, 5.3, 6.2, 2.6);

// Grand Avenue.
blade('cortland', 154, 'w', 2, 7.4, 15, 2.3);
neon('allnight', 155, 'w', -2, 5.3, 6.8, 2.6);
neon('pharmacy', 153, 'w', 1, 5.3, 6.4, 2.2);
blade('bowling', 138, 'w', 4, 6, 9.6, 2.1);
neon('flowers', 101, 'e', 2, 5.3, 5.4, 2.2);
blade('garage', 100, 'e', 0, 6, 8.2, 1.9);
neon('bluehour', 99, 'e', -1, 5.3, 7, 3);
blade('highball', 130, 'w', 7, 5.8, 7.6, 1.8);
poster('posterCoffee', 126, 'w', 4, 6.8, 7.6, 10);
blade('chophouse', 118, 'w', -3, 6, 10, 2.1);
neon('tailor', 123, 'w', 1, 5.3, 5.8, 1.8);
poster('posterFerry', 122, 'w', 3, 7, 6.4, 9);
blade('indigo', 114, 'w', 5, 6.2, 10, 2.1);
neon('lucky', 80, 'e', 3, 5.3, 6.4, 3);
poster('posterOpera', 79, 'e', 0, 7, 6.4, 9);

// Under the railway, by the river, and the side streets: here and there.
neon('laststop', 32, 'w', 1, 5.2, 6.4, 2.6);
blade('hardware', 21, 'w', -3, 5.6, 8, 1.7);
neon('billiards', 252, 'e', 0, 5.2, 6.8, 1.8);
neon('pawn', 245, 'e', 2, 5.2, 4.8, 2.6);
neon('harbor', 137, 'e', 0, 5.3, 6.6, 2.8);
blade('ferry', 125, 'e', 4, 5.8, 7.4, 1.8);
blade('deli', 131, 's', 7, 5.4, 4.6, 1.5);
blade('rooms', 29, 's', -5, 5.6, 6.4, 1.6);
blade('jazzcellar', 26, 'n', 6, 5.6, 6.4, 1.6);
neon('wine', 93, 's', 0, 5.2, 3.2, 1.3);

// Letters on the roofs, to be read from far down the avenue.
put('roof', 'aubrey', 31, 's', -0.5, LOTS[31].h + 1.6, 14.5, 7, -1.4);
put('roof', 'castellan', 126, 'n', -1, LOTS[126].h + 1.6, 20, 4.2, -1.4);
put('roof', 'palisade', 118, 's', 0, LOTS[118].h + 1.8, 17, 4.8, -1.4);

// Old adverts painted on the bare side of a building, above a lower neighbour and close to the avenue, where they can be seen.
put('poster', 'ghostSoap', 56, 's', 12.5, 26, 17, 15, 0.06);
put('poster', 'ghostPiano', 122, 'n', -13, 36, 17, 14, 0.06);
put('poster', 'ghostFlour', 155, 's', -13, 24, 16, 13, 0.06);

/** Is this piece of wall behind a sign? */
export const covered = (lot: number, side: Side, along: number, y: number, w: number, h: number) => SIGNS.some((s) => s.lot === lot && s.side === side && s.kind !== 'roof' && Math.abs(s.along - along) < (s.w + w) / 2 && Math.abs(s.y - y) < (s.h + h) / 2);
