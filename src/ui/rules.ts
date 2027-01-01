/** What the interface decides, without a page: which thing the arrows reach, when it falls silent, how the needle stands. */

export type Way = 'left' | 'right' | 'up' | 'down';
/** Something that can hold the focus. Of a group (the paints, the views) only the chosen one can be reached from outside. */
export interface Stop { x: number; y: number; w: number; h: number; group?: string; chosen?: boolean }

/** Where an arrow key leads from `from`. Stays put when there is nothing that way. */
export function nextStop(stops: Stop[], from: number, way: Way): number {
  const a = stops[from]; if (!a) return stops.length ? 0 : -1;
  const flat = way === 'left' || way === 'right', sign = way === 'left' || way === 'up' ? -1 : 1;
  const look = (inside: boolean) => {
    let best = -1, least = Infinity;
    stops.forEach((b, i) => {
      if (i === from || (!!b.group && b.group === a.group) !== inside || (!inside && b.group && !b.chosen && stops.some((c) => c.group === b.group && c.chosen))) return;
      const ahead = flat ? (sign > 0 ? b.x - (a.x + a.w) : a.x - (b.x + b.w)) : sign > 0 ? b.y - (a.y + a.h) : a.y - (b.y + b.h); if (ahead < -4) return;
      const aside = flat ? Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h)) : Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w)), middle = flat ? Math.abs(a.y + a.h / 2 - b.y - b.h / 2) : Math.abs(a.x + a.w / 2 - b.x - b.w / 2);
      // Sideways, a row is a row: what stands far above or below is not "to the right".
      const cost = Math.max(0, ahead) + aside * (flat ? 2.6 : 1.1) + middle * 0.12; if (cost < least) { least = cost; best = i; }
    });
    return best;
  };
  const near = a.group ? look(true) : -1; if (near >= 0) return near;
  const far = look(false); return far >= 0 ? far : from;
}

/** The dial goes a little further than the car does. */
export const DIAL = { from: 0, to: 160, every: 20, fine: 4 };
/** Where the needle stands on the ribbon, 0..1. */
export const needleAt = (kmh: number) => Math.min(1, Math.max(0, (Math.abs(kmh) - DIAL.from) / (DIAL.to - DIAL.from)));

export const GEARS = ['P', 'N', 'D', 'L', 'R'] as const;
/** The letter on the gear quadrant for whatever the car calls its gear: a letter, or a number with 0 for neutral and less for reverse. */
export function gearLetter(gear: string | number): (typeof GEARS)[number] {
  if (typeof gear === 'number') return gear < 0 ? 'R' : gear === 0 ? 'N' : 'D';
  const g = gear.toUpperCase().slice(0, 1); return (GEARS as readonly string[]).includes(g) ? (g as (typeof GEARS)[number]) : Number(g) > 0 ? 'D' : 'N';
}

/** What stands on the gear display: the quadrant of an automatic, or the gate of a car with `stick` gears to change by hand. */
export const gearRow = (stick = 0): string[] => (stick ? ['R', 'N', ...Array.from({ length: stick }, (_, i) => String(i + 1))] : [...GEARS]);
/** Which of them is lit. An automatic says D and, beside it, the gear it has chosen (`step`). */
export function gearShown(gear: string | number, stick = 0): { lit: string; step: string } {
  const letter = gearLetter(gear), n = typeof gear === 'number' && gear > 0 ? String(gear) : ''; return stick && n ? { lit: n, step: '' } : { lit: letter, step: letter === 'D' ? n : '' };
}

/** Decides when the dashboard has nothing new to say. Driving steadily is not news. */
export class Quiet {
  private left: number; private kmh = 0; private last = '';
  constructor(private readonly after = 5, private readonly change = 9) { this.left = after; }
  /** Somebody touched something. */
  stir(seconds = this.after) { this.left = Math.max(this.left, seconds); }
  /** True while the dashboard should be seen. `signs` is everything besides the speed that is news when it changes. */
  update(dt: number, kmh: number, signs: string): boolean {
    this.left -= dt; if (signs !== this.last) { this.last = signs; this.stir(); }
    if (Math.abs(kmh - this.kmh) >= this.change || (this.kmh > 2 && kmh < 1)) { this.kmh = kmh; this.stir(); }
    return this.left > 0;
  }
}

export interface Tip { keys: string[]; label: string; codes: string[] }
export const TIPS: Tip[] = [
  { keys: ['W', 'A', 'S', 'D'], label: 'Drive', codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] },
  { keys: ['Space'], label: 'Handbrake', codes: ['Space'] }, { keys: ['C'], label: 'Camera', codes: ['KeyC'] }, { keys: ['K'], label: 'Cinema', codes: ['KeyK'] }, { keys: ['P'], label: 'Photo', codes: ['KeyP'] },
  { keys: ['L'], label: 'Lights', codes: ['KeyL'] }, { keys: ['H'], label: 'Horn', codes: ['KeyH'] }, { keys: ['R'], label: 'Back on the road', codes: ['KeyR'] }, { keys: ['Esc'], label: 'Menu', codes: ['Escape'] },
];
/** The whole list, for the menu. */
export const KEYS: [keys: string[], label: string][] = [[['W', 'A', 'S', 'D'], 'Drive'], [['Space'], 'Handbrake, brings the tail round'], [['W', 'Space'], 'Spin the wheels'], [['C'], 'Next camera'], [['K'], 'Cinema, it drives itself'], [['P'], 'Photo'], [['L'], 'Lights'], [['H'], 'Horn'], [['R'], 'Back on the road'], [['Esc'], 'Menu']];

/** Key hints leave one by one: each after its first use, all of them after a while. */
export class Tips {
  private used = new Set<number>(); private age = 0;
  constructor(private readonly tips: Tip[] = TIPS, private readonly stay = 24) {}
  /** Returns whether that was a first use. */
  press(code: string): boolean { const i = this.tips.findIndex((t) => t.codes.includes(code)); if (i < 0 || this.used.has(i)) return false; this.used.add(i); return true; }
  update(dt: number) { this.age += dt; }
  get shown(): Tip[] { return this.age > this.stay ? [] : this.tips.filter((_, i) => !this.used.has(i)); }
}

/** Height of one film bar in pixels: as much as makes the picture wide, but never thick. */
export const filmBar = (w: number, h: number) => Math.round(Math.min(h * 0.085, Math.max(h * 0.045, (h - w / 2.39) / 2)));
