/** Below this the picture gets soft and hardly any cheaper. */
const FLOOR = 0.5;
/**
 * Keeps the picture smooth: when frames come late it draws fewer pixels, when there is time to spare it goes back up.
 * Slow to change its mind, because every change of size costs the picture its memory of the last frames.
 *
 * Only late frames count. The time of the graphics chip alone says little: it includes waiting for the processor, and a chip that
 * saves power slows its clock until it just makes it. Going by that time once drew a fifth of the pixels on computers that were never late.
 */
export class Pace {
  ease = 1; private mean = 0; private late = 0; private spare = 0; private rest = 2;
  /** Seconds on time before it dares a step up although the chip seems busy. Longer after every step that proved too much. */
  private dare = 12; private climbed = Infinity;
  /** `frame` is seconds since the last frame, `gpu` milliseconds the graphics chip needed (null when unknown), `due` seconds a frame is meant to last. */
  update(frame: number, gpu: number | null, due = 1 / 60): number {
    if (frame > 0.12) return this.ease; // a tab that was asleep, not a slow computer
    // A screen shows a late frame for two beats or more, so single frames jump between on time and far too late: the mean tells. One hitch counts little.
    this.mean = this.mean ? this.mean + (Math.min(frame, due * 2.5) - this.mean) * Math.min(1, frame / 0.5) : due;
    const busy = gpu === null ? 1 : gpu / (due * 1000), slow = this.mean > due * 1.1 && busy > 0.6, good = this.mean < due * 1.05; // an idle chip and late frames: the processor is behind, fewer pixels would not help it
    this.rest -= frame; this.climbed += frame; this.late = slow ? this.late + frame : Math.max(0, this.late - frame * 2); this.spare = good ? this.spare + frame : 0;
    if (this.rest <= 0 && this.late > 0.7 && this.ease > FLOOR) { if (this.climbed < 20) this.dare = Math.min(240, this.dare * 2.5); this.climbed = Infinity; this.ease = Math.max(FLOOR, this.ease * 0.82); this.rest = 1.5; this.late = 0; this.spare = 0; }
    else if (this.rest <= 0 && this.ease < 1 && this.spare > (gpu !== null && busy < 0.69 ? 6 : this.dare)) { this.ease = Math.min(1, this.ease * 1.12); this.rest = 4; this.spare = 0; this.climbed = 0; } // one step up costs a tenth at most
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
  /** Seconds a picture is meant to last. A computer that is late on every single beat looks like a slow screen, so no screen counts as slower than 48 beats a second. */
  get gap() { return Math.min(1 / 48, this.every * this.length); }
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
