import { lightsAt, type Node } from '../plan';

/**
 * What each kind of signal lens shows. 0 to 2: red, amber, green for the avenue. 3 to 5: the same for the street.
 * 6 and 7: hand and walking man for people who cross the avenue, 8 and 9 for those who cross the street.
 */
export const LENS = { av: 0, st: 3, overAv: 6, overSt: 8 } as const, KINDS = 10;
/** Seconds before the end in which the hand blinks. */
const HURRY = 5;

export function lensOn(kind: number, n: Node, t: number): 0 | 1 {
  const s = lightsAt(n, t);
  if (kind < 6) return (kind < 3 ? s.av : s.st) === (['red', 'amber', 'green'] as const)[kind % 3] ? 1 : 0;
  // People cross the avenue while the street has green, and the other way round.
  const green = (kind < 8 ? s.st : s.av) === 'green', hurry = green && s.left < HURRY;
  if (kind % 2) return green && !hurry ? 1 : 0;
  return !green || (hurry && s.left % 1 < 0.55) ? 1 : 0;
}
