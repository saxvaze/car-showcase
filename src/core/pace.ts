/** Below this the picture gets soft and hardly any cheaper. */
const FLOOR = 0.5;
/**
 * Keeps the picture smooth: when frames come late it draws fewer pixels, when there is time to spare it goes back up.
 * Slow to change its mind, because every change of size costs the picture its memory of the last frames.
 */
export class Pace {
  ease = 1; private late = 0; private spare = 0; private rest = 2;
  /** `frame` is seconds since the last frame, `gpu` milliseconds the graphics chip was busy (null when unknown). */
  update(frame: number, gpu: number | null): number {
    if (frame > 0.12) return this.ease; // a tab that was asleep, not a slow computer
    this.rest -= frame; const slow = gpu !== null ? gpu > 14.5 : frame > 1 / 50, quick = gpu !== null ? gpu < 11.5 : false; // one step up costs a tenth at most, so it does not fall straight back
    this.late = slow ? this.late + frame : Math.max(0, this.late - frame * 2); this.spare = quick ? this.spare + frame : 0;
    if (this.rest <= 0 && this.late > 0.7 && this.ease > FLOOR) { this.ease = Math.max(FLOOR, this.ease * 0.82); this.rest = 1.5; this.late = 0; this.spare = 0; }
    else if (this.rest <= 0 && this.spare > 6 && this.ease < 1) { this.ease = Math.min(1, this.ease * 1.12); this.rest = 4; this.spare = 0; }
    return this.ease;
  }
}

/** Pictures a second the game is made for. A faster screen shows each of them more than once. */
const AIM = 60;
/**
 * Which beats of the screen get a picture. A screen of 120 or 180 beats a second would otherwise have the city drawn two or three
 * times as often as it was made for: the graphics chip runs flat out, the computer gets hot, and `Pace` has to blur the picture
 * to keep up. Only every second, third ... beat is used, never an uneven mix, which would stutter.
 */
export class Beat {
  /** One picture every so many beats. */
  every = 1;
  private gaps = new Float32Array(40).fill(1 / 60); private sorted = new Float32Array(40); private i = 0; private last = 0; private drawn = -1;
  /** Call it on every beat with its time in seconds. Says whether this one gets a picture. */
  due(now: number): boolean {
    const gap = now - this.last; this.last = now; if (gap > 0 && gap < 0.1) { this.gaps[this.i++ % 40] = gap; if (this.i % 40 === 0) this.count(); }
    // By the clock rather than by counting, so that a beat the browser left out does not put off the picture any further.
    if (now >= this.drawn && now - this.drawn < (this.every - 0.5) * this.length) return false; this.drawn = now; return true;
  }
  /** Seconds between two beats. A beat that had a picture to draw may come late, so the quicker ones are right. */
  private length = 1 / 60;
  private count() { this.sorted.set(this.gaps); this.sorted.sort(); this.length = this.sorted[12]; this.every = Math.max(1, Math.floor(1 / (this.length * AIM) + 0.35)); }
}
